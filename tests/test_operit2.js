'use strict';
const assert = require('node:assert/strict');
const { screenContext, stored, bind, bindings, requests, device, callDependency } = require('./host');
const hooks = {};
const registrations = {};
global.ToolPkg = {
  callDependency, registerToolboxUiModule: x => hooks.screen = x.screen,
  registerUiRoute: x => registrations.route = x,
  registerNavigationEntry: x => registrations.navigation = x,
  registerPromptInputHook: x => hooks.input = x.function,
  registerPromptFinalizeHook: x => hooks.finalize = x.function,
  registerInputMenuTogglePlugin: x => hooks.menu = x.function,
  registerChatMessageHook: x => hooks.receipt = x.function,
};
let reads = 0;
global.Tools = { System: { getDeviceInfo: async () => { reads++; return device; } } };
const main = require('../dist/main');
const shared = require('../dist/shared');
const menu = action => hooks.menu({ eventPayload: { action } });
const chatId = 'real-chat';
const turn = bind({ id: 'card-1', name: '角色甲' }, chatId);
const input = (text, context = turn, eventName = 'before_process') =>
  hooks.input({ eventName, eventPayload: { ...context, rawInput: '用户原文', processedInput: text } });
const recall = '<attachment id="character_memory_recall" filename="相关记忆">宿主提供</attachment>';
const assertEnvironmentOnly = text => {
  assert.equal(text.match(/id="environment_context_bundle_/g)?.length, 1);
  assert(!text.includes('RelatedMemories') && !text.includes('query_memory'));
};
(async () => {
  main.registerToolPkg();
  assert.equal(Object.keys(hooks).length, 5);
  assert.equal(registrations.navigation.surface, 'main_sidebar_plugins');
  assert.equal(registrations.navigation.route, registrations.route.route);
  assert.equal(registrations.navigation.title.zh, '环境信息注入');
  assert.equal((await menu('create'))[0].isChecked, false);
  assert.equal(await input('默认关闭'), null);
  assert.equal(requests.length, 0);
  await menu('toggle');
  assert.equal((await menu('create'))[0].isChecked, true);
  await shared.saveSettings({ injectCalendar: false, injectLocation: false, injectWeather: false,
    userName: '用户甲', userBirthday: '03-01', relatedMemoryEnabled: true });
  assert(!stored.get('environment.settings').includes('relatedMemoryEnabled'));
  await Promise.all([shared.saveCharacterProfile('card-1', { birthday: '08-11', showUserBirthday: false }),
    shared.saveCharacterProfile('card-2', { birthday: '07-10' })]);
  assert.equal(Object.keys((await shared.loadSettings()).characterProfiles).length, 2);
  assert.equal(await input('   '), null);
  assert.equal(await input('正文', turn, 'after_process'), null);
  assert.equal(await input('冲突', { ...turn, chatId: 'different' }), null);
  assert.equal(await input('缺聊天', {}), null);
  assert.equal(requests.length, 0);
  const first = await input(`正文 ${recall}`);
  assertEnvironmentOnly(first);
  assert(first.startsWith(`正文 ${recall} `));
  assert(first.includes('角色甲的生日') && !first.includes('用户甲的生日') && !first.includes('07-10'));
  assert.equal(reads, 1, 'battery and device share a single sample');
  assert.equal(await input(first), null);
  await hooks.receipt({ eventName: 'message_persisted', eventPayload: { sender: 'user', chatId, timestamp: Date.now(), content: first } });
  assert.equal(await input('无记忆附件'), null);
  const second = await input('另一张卡', bind({ id: 'card-2', name: '角色甲' }, 'another'));
  assert(second.includes('07-10') && second.includes('用户甲的生日') && !second.includes('08-11'));
  bindings.set(chatId, { kind: 'card', participants: [{ id: 'other', name: '角色甲' }] });
  assert.equal(await input('同名但身份冲突'), null);
  bindings.set(chatId, { kind: 'group', participants: [{ id: 'card-1', name: '角色甲' }] });
  const group = await input('群聊');
  assert(!group.includes('用户甲的生日') && !group.includes('角色甲的生日') && !group.includes('08-11'));
  bindings.set(chatId, { kind: 'group', participants: [{ id: 'other', name: '角色甲' }] });
  assert.equal(await input('执行者已不在群内'), null);
  // The executor may still be the old card while the live binding reads model.
  bindings.set(chatId, { kind: 'model', participants: [] });
  const beforeMismatch = reads;
  assert.equal(await input('旧角色不可退回普通模型'), null);
  await shared.saveSettings({ persistInjectedContent: false });
  assert.equal(await hooks.finalize({ eventName: 'before_send_to_model', eventPayload: { ...turn, processedInput: '临时模式' } }), null);
  assert.equal(reads, beforeMismatch, 'no device sampling under a conflicting identity');
  await shared.saveSettings({ persistInjectedContent: true });
  const ordinary = { chatId, metadata: { executionContext: { chatId, participantId: 'model:chat' } } };
  assert.match(await input('普通模型', ordinary), /用户甲的生日/);
  assert.match(await input('无执行者的普通模型', {chatId}), /用户甲的生日/);
  bindings.set(chatId, { kind: 'group', participants: [{ id: 'card-1', name: '角色甲' }] });
  await shared.saveSettings({ boundCharacterCardIds: ['card-1'] });
  assert.equal(await input('限制角色时不发到群聊'), null);
  bindings.set(chatId, { kind: 'model', participants: [] });
  assert.equal(await input('限制角色时不发到模型'), null);
  bind({ id: 'card-1', name: '新名字' }, chatId);
  const byChat = await input('纯聊天 ID', { chatId });
  assert(byChat.includes('新名字的生日'));
  assert((await input('仅执行上下文', { metadata: turn.metadata })).includes('新名字的生日'));
  await shared.saveSettings({ persistInjectedContent: false });
  const transient = await hooks.finalize({ eventName: 'before_send_to_model', eventPayload: { ...turn, processedInput: recall } });
  assertEnvironmentOnly(transient);
  assert(transient.startsWith(recall) && !transient.includes('【环境快照】'));
  assert(requests.every(x => x.method === 'chat.presentation' && 'chatId' in x.payload));
  assert(!JSON.stringify(requests).includes('用户原文'));
  // A send must finish while the host location promise is still unresolved.
  await shared.saveSettings({ injectionTimeoutSeconds: 3, injectLocation: true, injectWeather: true });
  let release, fixes = 0;
  const pending = new Promise(resolve => { release = resolve; });
  Tools.System.getLocation = () => { fixes++; return pending; };
  const send = processedInput => hooks.finalize({ eventName: 'before_send_to_model', eventPayload: { ...turn, processedInput } });
  const stalled = send('定位未返回');
  let timer;
  try {
    const result = await Promise.race([stalled, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('send waited for location')), 800);
    })]);
    assert.match(result, /【当前电量】/);
    assert.doesNotMatch(result, /【当前位置】|【当前天气】|错误:|undefined/);
    assert.match(await send('采集中再次发送'), /【当前电量】/);
    assert.equal(fixes, 1);
  } finally {
    clearTimeout(timer);
    Tools.Net = { http({ url }) { throw new Error('HTTP failed ' + url); } };
    release({ latitude: 30.612345, longitude: 114.212345 });
  }
  await new Promise(resolve => setImmediate(resolve));
  const failed = await send('网络故障');
  assert.match(failed, /【当前电量】/);
  assert.doesNotMatch(failed, /30\.612|114\.212|https:|undefined/);
  const diagnostic = await shared.buildEnvironmentPreview(await shared.loadSettings(), true, { type:'character_card', id:'card-1', name:'甲' });
  assert.match(diagnostic, /错误:/);
  assert.doesNotMatch(diagnostic, /30\.612|114\.212|https:/);
  await shared.saveSettings({ injectLocation: false, injectWeather: false });
  await Promise.all([menu('toggle'), menu('toggle')]);
  assert.equal((await menu('create'))[0].isChecked, true);
  const previous = ToolPkg.callDependency;
  ToolPkg.callDependency = async () => { throw new Error('unavailable'); };
  await shared.saveSettings({ persistInjectedContent: true });
  assert.equal(await input('依赖不可用'), null);
  ToolPkg.callDependency = previous;
  await menu('toggle');
  assert.equal((await menu('create'))[0].isChecked, false);
  console.log('OPERIT2_DEPENDENCY_ISOLATION_MENU_HOST_ATTACHMENT_PASS');
  await testSettingsReadGuard();
})().catch(e => { console.error(e); process.exitCode = 1; });

async function testSettingsReadGuard() {
  const saved = await shared.saveSettings({
    userBirthday: '06-21', userCycleStartDate: '2026-02-10', userPregnancyStartDate: '2026-03-12',
    userCycleLength: 31, userPeriodDuration: 6, locationMode: 'manual', manualAddress: '测试地点',
    boundCharacterCardIds: ['card-a', 'card-b'], characterProfiles: { 'card-a': { birthday: '10-11' } },
  });
  const original = stored.get('environment.settings');
  const ctx = screenContext();
  const render = () => hooks.screen(ctx);
  const flatten = node => [node, ...node.children.flatMap(flatten)];
  const actions = ['更新注入预览', '手动测试'];
  const retry = '重试读取设置';
  const button = (tree, text) => flatten(tree).find(n => n.type === 'Button' && n.props.text === text).props;
  const { use, flush } = PluginConfig;
  const bridge = global.withContext;
  let rejectRead, calls = 0, flushes = 0;
  const modes = [];
  // Delay only the first read across the bridge. All writes would still succeed.
  global.withContext = (kind, env, fn) => {
    if (++calls === 1) return new Promise((_, reject) => { rejectRead = reject; });
    if ('force' in env) modes.push(env.force);
    return bridge(kind, env, fn);
  };
  PluginConfig.flush = config => { flushes++; return flush(config); };
  const assertLocked = async (tree, failed) => {
    const nodes = flatten(tree);
    assert(!nodes.some(n => ['TextField', 'Switch', 'RadioButton', 'Checkbox'].includes(n.type)));
    assert.deepEqual(nodes.filter(n => n.type === 'Button' && n.props.enabled !== false)
      .map(n => n.props.text), failed ? [retry] : []);
    for (const label of actions) {
      const action = button(tree, label);
      assert.equal(action.enabled, false);
      const before = calls;
      await action.onClick(); // Force dispatch despite disabled UI, including stale callbacks.
      assert.equal(calls, before, `${label} must not call the main runtime`);
      assert.equal(flushes, 0);
      assert.equal(stored.get('environment.settings'), original);
    }
  };
  try {
    const initial = render();
    assert.equal(calls, 0);
    const loading = initial.props.onLoad();
    await initial.props.onLoad();
    assert.equal(calls, 1);
    await assertLocked(initial, false);
    await assertLocked(render(), false);
    rejectRead(new Error('mock bridge error'));
    await loading;
    const failed = render();
    assert.match(JSON.stringify(failed), /设置读取失败/);
    await assertLocked(failed, true);

    // Also fail one actual storage read, then allow normal I/O before any clicks.
    PluginConfig.use = async () => { PluginConfig.use = use; throw new Error('mock storage error'); };
    await button(failed, retry).onClick();
    await assertLocked(render(), true);
    const reload = button(render(), retry).onClick;
    const pending = reload();
    const retrying = render();
    await Promise.all([pending, reload()]);
    assert.equal(calls, 4, 'only three reads and one character list request');
    // Dispatch events queued by the old renders even after a successful load.
    await assertLocked(retrying, false);
    await assertLocked(failed, true);
    const ready = render();
    assert.doesNotMatch(JSON.stringify(ready), /设置读取失败|重试读取设置/);
    for (const [label, expected] of [['用户生日', saved.userBirthday], ['手动地址', saved.manualAddress],
      ['任意一次已知经期起始日期（留空不注入）', saved.userCycleStartDate], ['怀孕时间', saved.userPregnancyStartDate]]) {
      assert.equal(flatten(ready).find(n => n.props.label === label).props.value, expected);
    }
    for (const label of actions) {
      const action = button(render(), label);
      assert.equal(action.enabled, true);
      await action.onClick();
      assert.equal(stored.get('environment.settings'), original);
    }
    assert.deepEqual(modes, [false, true]);
    assert.equal(flushes, 0, 'clean previews never save a stale form');
    flatten(render()).find(n => n.props.label === '用户生日').props.onValueChange('08-17');
    await button(render(), actions[0]).onClick();
    assert.equal(flushes, 1);
    assert.equal(JSON.parse(stored.get('environment.settings')).userBirthday, '08-17');
    console.log('SETTINGS_LOADING_FAILURE_ZERO_WRITES_RETRY_PASS');
  } finally {
    global.withContext = bridge;
    Object.assign(PluginConfig, { use, flush });
  }
}
