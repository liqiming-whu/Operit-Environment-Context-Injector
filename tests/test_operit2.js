'use strict';
const assert = require('node:assert/strict');
const { stored, bind, bindings, requests, device, callDependency } = require('./host');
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
  // A stalled provider may consume its budget, but must not swallow the other fields.
  await shared.saveSettings({ injectionTimeoutSeconds: 3, injectLocation: true, injectWeather: true });
  Tools.System.getLocation = () => new Promise(() => {});
  const started = Date.now();
  const stalled = await hooks.finalize({ eventName: 'before_send_to_model', eventPayload: { ...turn, processedInput: '超时测试' } });
  assert(stalled.includes('错误:') && stalled.includes('【当前电量】'));
  assert(Date.now() - started < 3400);
  Tools.System.getLocation = async () => ({ latitude: 30.612345, longitude: 114.212345 });
  Tools.Net = { http({ url }) { throw new Error('HTTP failed ' + url); } };
  const failed = await hooks.finalize({ eventName: 'before_send_to_model', eventPayload: { ...turn, processedInput: '网络故障' } });
  assert(failed.includes('错误:') && !/30\.612|114\.212|https:/.test(failed));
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
})().catch(e => { console.error(e); process.exitCode = 1; });
