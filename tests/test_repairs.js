'use strict';
// UI actions on independent Compose surfaces; all configuration and I/O stay in memory.
const assert = require('node:assert/strict');
const { screenContext, stored, callDependency } = require('./host');
global.ToolPkg = { callDependency, registerChatMessageHook() {} };
const shared = require('../dist/shared');
require('../dist/main'); // register main-runtime callbacks
const screen = require('../dist/ui/index.ui').default;
const storedSettings = () => JSON.parse(stored.get('environment.settings'));
const base = { masterEnabled:true, injectWeather:false, injectLocation:false, injectDevice:false,
  injectCalendar:false, injectBattery:false, locationMode:'manual', manualAddress:'地点甲',
  userBirthday:'05-10', userCycleStartDate:'2026-02-01', userPregnancyStartDate:'2026-03-01' };
const reset = async (settings = {}) => { stored.clear(); await shared.saveSettings({ ...base, ...settings }); };
const flatten = n => [n, ...n.children.flatMap(flatten)];
function page() {
  const states = new Map(), ctx = screenContext(states);
  const render = () => screen(ctx);
  const find = (type, prop, name, i = 0) => {
    const n = flatten(render()).filter(n => n.type === type && n.props[prop] === name)[i];
    assert(n, `${type} ${name}`); return n;
  };
  const button = (label, i) => find('Button', 'text', label, i).props;
  const rowAction = (key, type) => find('Row', 'key', key).children.find(n => n.type === type).props;
  return { states, render, button, open: () => render().props.onLoad(),
    edit: (label, value, i) => find('TextField', 'label', label, i).props.onValueChange(value),
    click: (label, i) => button(label, i).onClick(),
    check: (id, checked) => rowAction(`card-${id}`, 'Checkbox').onCheckedChange(checked),
    choose: id => rowAction(`role-card-${id}`, 'Button').onClick() };
}
const preview = '更新注入预览', test = '手动测试', save = '保存名称、地区和生日';
const cycle = '任意一次已知经期起始日期（留空不注入）';
async function fields() {
  await reset();
  const a = page(), b = page(); await a.open(); await b.open();
  const earlier = b.button(preview).onClick;
  b.edit('用户生日', '12-01'); b.edit(cycle, '2026-05-01'); b.edit('怀孕时间','2026-06-01'); b.edit('手动地址','地点乙');
  await b.click(preview);
  const saved = stored.get('environment.settings');
  assert.equal(storedSettings().userBirthday,'12-01');
  await earlier(); await a.click(test);
  assert.equal(stored.get('environment.settings'), saved);
  a.edit('用户名称','新名称'); await a.click(save);
  assert.equal(storedSettings().userBirthday,'12-01');
  assert.equal(storedSettings().userName,'新名称');
  a.edit('用户生日','08-20'); await a.click(save);
  assert.match(a.states.get('status'), /保存失败/); assert.equal(storedSettings().userBirthday,'12-01');
  b.edit('用户生日','10-10'); await flatten(b.render()).find(n => n.type === 'Switch').props.onCheckedChange(false);
  assert.equal(b.states.get('userBirthday'),'10-10');
  b.edit('天气刷新间隔（分钟，5–180）','42'); b.edit('定位刷新间隔（分钟，5–60）','24'); await b.click(test);
  const updated = storedSettings(); assert.equal(updated.weatherRefreshIntervalMinutes,42);
  assert.equal(updated.locationRefreshIntervalMinutes,24); assert.equal(updated.userBirthday,'10-10');
  b.edit('用户生日','11-01'); const saving = b.click(save); b.edit('用户生日','11-02'); await saving;
  assert.equal(storedSettings().userBirthday,'11-01'); assert.equal(b.states.get('userBirthday'),'11-02');
  await b.click(save); assert.equal(storedSettings().userBirthday,'11-02');
  console.log('FIELD_DIRTY_CONFLICT_PARTIAL_SYNC_PASS');
}
async function concurrency() {
  await reset({ characterProfiles:{ 'card-a': { birthday:'04-05' } } });
  const p = page(); await p.open();
  await Promise.all([p.check('card-a', true), p.check('card-b', true)]);
  assert.deepEqual(storedSettings().boundCharacterCardIds, ['card-a','card-b']);
  assert.deepEqual(p.states.get('boundCharacterCardIds'), ['card-a','card-b']);
  await p.choose('card-a');
  const birthday = '角色生日（MM-DD 或 YYYY-MM-DD，留空不注入）';
  const switching = p.choose('card-b'); p.edit(birthday, '08-03'); await switching;
  assert.equal(p.states.get('selectedRole'),'card-a'); assert.equal(p.states.get('roleDraft').birthday,'08-03');
  assert(p.states.get('roleDirty'));
  await p.click('保存本角色档案');
  assert.equal(storedSettings().characterProfiles['card-a'].birthday,'08-03');
  const use = PluginConfig.use;
  try {
    PluginConfig.use = async () => { throw new Error('simulated'); };
    await p.choose('card-b'); assert.match(p.states.get('status'), /读取失败/);
    assert.equal(p.states.get('selectedRole'),'card-a');
    let reads = 0;
    PluginConfig.use = (...args) => { if (++reads > 1) throw new Error('extra read'); return use(...args); };
    await p.check('card-a', false);
    assert.equal(reads,1); assert.equal(p.states.get('selectedRole'),'');
    assert.deepEqual(storedSettings().boundCharacterCardIds, ['card-b']);
  } finally { PluginConfig.use = use; }
  const bridge = global.withContext; let saves = 0, previews = 0;
  try {
    global.withContext = (k, env, fn) => {
      if (env.changes) saves++; if ('force' in env) previews++;
      return bridge(k, env, fn);
    };
    p.edit('用户生日','07-06');
    const click = p.button(preview).onClick, click2 = p.button(test).onClick;
    await Promise.all([click(), click2()]);
    assert.equal(saves,1); assert.equal(previews,1);
    p.edit('用户生日','bad'); await p.click(test);
    assert(p.button(test).enabled); assert.equal(previews,1);
  } finally { global.withContext = bridge; }
  console.log('BINDING_TRANSACTION_ROLE_RACE_PREVIEW_LOCK_PASS');
}
async function roleCallbacks() {
  const event = (name, date) => ({ id:'legacy', name, date, type:'anniversary' });
  await reset({ boundCharacterCardIds:['card-a','card-b'],
    characterProfiles:{'card-a':{anniversaries:[event('甲','01-01'),event('乙','02-02')]}} });
  const p = page(); await p.open(); await p.choose('card-a');
  // All these callbacks were mounted together. Do not render again until save.
  const tree = flatten(p.render());
  const field = (label, index=0) => tree.filter(n => n.type === 'TextField' && n.props.label.startsWith(label))[index].props.onValueChange;
  const click = text => tree.find(n => n.type === 'Button' && n.props.text === text).props.onClick();
  const privacy = text => tree.find(n => n.type === 'Row' && n.children.some(c => c.type === 'Switch') &&
    flatten(n).some(c => c.props.text === text)).children.find(c => c.type === 'Switch').props.onCheckedChange;
  const hideBirthday = privacy('向本角色注入用户生日');
  hideBirthday(false); privacy('向本角色注入用户生理状态')(false);
  field('角色生日')('02-12'); field('角色周期天数')('29');
  field('角色纪念日名称',1)('新乙'); field('角色纪念日日期',1)('03-03');
  click('移除本角色纪念日');
  field('角色纪念日日期',0)('04-04'); // stale row must not modify the surviving entry
  field('新增角色纪念日名称')('丙'); field('新增角色纪念日日期')('05-05');
  click('添加到角色草稿');
  await click('保存本角色档案');
  const saved = storedSettings().characterProfiles['card-a'];
  assert.equal(saved.showUserBirthday,false); assert.equal(saved.showUserWellbeing,false);
  assert.equal(saved.birthday,'02-12'); assert.equal(saved.cycleLength,29);
  assert.deepEqual(saved.anniversaries.map(e=>[e.name,e.date]),[['新乙','03-03'],['丙','05-05']]);
  await p.choose('card-b'); hideBirthday(false); await click('保存本角色档案');
  assert.equal(p.states.get('roleDirty'),false);
  assert.equal(p.states.get('roleDraft').showUserBirthday,true);
  assert(!storedSettings().characterProfiles['card-b']);
  console.log('ROLE_SAME_RENDER_PRIVACY_FIELDS_AND_STALE_ROWS_PASS');
}
async function dates() {
  const make = (name, date = '01-01') => ({ id:'legacy', type:'anniversary', name, date });
  await reset({anniversaries:[make('甲'),make('乙','02-01'),make('丙')]});
  const p = page(); await p.open();
  const label = '已保存的纪念日日期（留空不注入）';
  const keys = flatten(p.render()).map(n => n.props.key).filter(k => k?.startsWith('event-'));
  assert.equal(new Set(keys).size,3);
  p.edit(label, '04-12', 2); p.edit(label, '02-29', 1); await p.click('保存纪念日日期',1);
  assert.deepEqual(storedSettings().anniversaries,[make('甲'),make('乙','02-29'),make('丙')]);
  await p.click('删除',0); await p.click('保存纪念日日期',1);
  assert.deepEqual(storedSettings().anniversaries,[make('乙','02-29'),make('丙','04-12')]);
  p.edit(label,'',0); await p.click('保存纪念日日期',0);
  assert.deepEqual(storedSettings().anniversaries,[make('丙','04-12')]);
  const original = stored.get('environment.settings');
  for (const invalid of ['02-31','2025-02-29','13-01','00-10']) {
    p.edit('用户生日', invalid); await p.click(save);
    p.edit(label, invalid); await p.click('保存纪念日日期');
    p.edit('纪念日名称','无效'); p.edit('纪念日日期',invalid); await p.click('添加纪念日');
    assert.equal(stored.get('environment.settings'),original);
  }
  p.edit(cycle,'2026-02-31'); await p.click('保存经期和孕期');
  assert.equal(stored.get('environment.settings'),original);
  await assert.rejects(shared.saveCharacterProfile('card-a', { birthday:'02-31' }), /日期/);
  await assert.rejects(shared.saveSettings({ anniversaries:[make('无效','04-31')] }), /日期/);
  assert.equal(stored.get('environment.settings'),original);
  stored.set('environment.settings', JSON.stringify({ ...storedSettings(), anniversaries:[make('坏甲','02-31'),make('坏乙','11-31')] }));
  const legacy = page(); await legacy.open(); await legacy.click('删除',0);
  assert.deepEqual(storedSettings().anniversaries,[make('坏乙','11-31')]);
  legacy.edit(label,'11-30'); await legacy.click('保存纪念日日期');
  assert.deepEqual(storedSettings().anniversaries,[make('坏乙','11-30')]);
  await reset({anniversaries:Array.from({length:100}, (_,i)=>make('旧'+i))});
  const full = page(); await full.open(); full.edit('纪念日名称','新'); full.edit('纪念日日期','01-01');
  await full.click('添加纪念日');
  assert.equal(full.states.get('anniversaryName'),'新'); assert.match(full.states.get('status'),/100/);
  const { collectAnniversaries } = require('../dist/wellbeing');
  const events = [make('未来','2030-09-30'),make('闰日','02-29'),make('无效','02-31')];
  assert.deepEqual(collectAnniversaries({anniversaries:events},'2026-01-01','U','C').map(e=>e.nextDate),['2030-09-30','2026-02-28']);
  console.log('DUPLICATE_ID_DRAFT_CAP_CALENDAR_VALIDATION_PASS');
}
async function publicEventRaces() {
  const rows = ['甲','乙','丙','丁'].map((name, i) => ({ id:'legacy', name, date:`0${i + 1}-01`, type:'anniversary' }));
  const [a, b, c, d] = rows;
  const label = '已保存的纪念日日期（留空不注入）', saveDate = '保存纪念日日期', move = '移入所选角色';
  const fields = p => flatten(p.render()).filter(n => n.props.label === label).map(n => n.props);
  const shown = p => fields(p).map(f => f.value);
  await reset({ anniversaries:rows, boundCharacterCardIds:['card-a'] });
  const left = page(), right = page(); await left.open(); await right.open();
  right.edit(label,'08-18',2);
  await left.click('删除',1);
  // Even a fresh role read must not substitute its list for the rows still on screen.
  await right.choose('card-a');
  const afterDelete = stored.get('environment.settings');
  await right.click(move,0);
  assert.match(right.states.get('status'), /移动失败.*公共纪念日已变化/);
  assert.equal(stored.get('environment.settings'), afterDelete);
  assert.deepEqual(right.states.get('anniversaries'), rows);
  assert.deepEqual(shown(right), [a.date,b.date,'08-18',d.date]);
  await right.click(saveDate,2);
  assert.equal(stored.get('environment.settings'), afterDelete);
  // Same length, same first row, all IDs identical: compare every row in order.
  for (const stale of [[a,d,c], [a,c,{ ...d, date:'12-12' }]]) {
    await assert.rejects(shared.movePublicAnniversary('card-a',0,stale), /公共纪念日已变化/);
  }
  await assert.rejects(shared.saveSettings({anniversaries:[a,c,d]}, {anniversaries:rows}), /公共纪念日已变化/);
  assert.equal(stored.get('environment.settings'), afterDelete);

  await left.choose('card-a'); left.edit(label,'08-18',1);
  await shared.saveSettings({ userName:'另一页修改' });
  await left.click(move,0);
  assert.deepEqual(shown(left), ['08-18',d.date]);
  assert.equal(storedSettings().characterProfiles['card-a'].anniversaries[0].name, a.name);
  await left.click(saveDate,0);
  assert.deepEqual(storedSettings().anniversaries, [{ ...c, date:'08-18' },d]);
  assert.equal(storedSettings().userName,'另一页修改');
  console.log('PUBLIC_EVENT_FULL_LIST_MOVE_CONFLICT_PASS');

  for (const action of ['删除', saveDate]) {
    await reset({anniversaries:rows});
    const p = page(); await p.open();
    p.edit(label,'08-18',2);
    if (action === saveDate) p.edit(label,'',0);
    const remove = p.button(action,0).onClick, oldEdit = fields(p)[2].onValueChange;
    const bridge = global.withContext; let requests = 0;
    try {
      global.withContext = (kind, env, fn) => {
        if (env.changes?.anniversaries) requests++;
        return bridge(kind, env, fn);
      };
      await Promise.all([remove(), remove()]);
      await remove(); // same button dispatched again after the response
      oldEdit('09-19'); // stale input at index 2 must not reach 丁
      assert.equal(requests,1);
    } finally { global.withContext = bridge; }
    assert.deepEqual(storedSettings().anniversaries, [b,c,d]);
    assert.deepEqual(shown(p), [b.date,'08-18',d.date]);
    await p.click(saveDate,1);
    assert.deepEqual(storedSettings().anniversaries, [b,{ ...c, date:'08-18' },d]);
  }
  console.log('PUBLIC_EVENT_DELETE_CLEAR_REPLAY_PASS');
}
async function failures() {
  stored.clear(); const fresh = page(); await fresh.open();
  assert(fresh.button(test).enabled); assert(!stored.has('environment.settings'));
  await fresh.click(test); assert.match(fresh.states.get('status'), /无结果/);
  assert(!fresh.states.get('status').includes('测试通过'));
  await reset();
  const key = 'environment.settings', original = stored.get(key), use = PluginConfig.use;
  const retry = '重试读取设置';
  const p = page();
  try {
    for (const value of ['', 'null', '[]', '42', '{}', undefined, null, '{"schemaVersion":3,"masterEnabled":true}']) {
      PluginConfig.use = async () => ({settings:value,preV3:''});
      const bad = page(); await bad.open(); assert(bad.button(retry));
      PluginConfig.use = use;
      await bad.click(test); await bad.click(preview);
      assert.equal(stored.get(key), original);
    }
    PluginConfig.use = () => new Promise(() => {});
    await p.open(); assert.match(p.states.get('settingsLoadState'),/failed/);
    PluginConfig.use = use; await p.click(retry); assert.equal(p.states.get('userBirthday'), base.userBirthday);
    assert.equal((await shared.loadSettings()).userBirthday, base.userBirthday, 'hung read must release serial queue');
  } finally { PluginConfig.use = use; }
  const bridge = global.withContext; let resolveLate;
  try {
    const q = page();
    global.withContext = () => new Promise(resolve => { resolveLate = resolve; });
    await q.open(); assert(q.button(retry));
    global.withContext = async () => ({});
    await q.click(retry); assert(q.button(retry));
    global.withContext = bridge; await q.click(retry);
    q.edit('用户生日','11-10'); resolveLate(shared.DEFAULT_SETTINGS); await new Promise(r => setImmediate(r));
    assert.equal(q.states.get('userBirthday'),'11-10'); assert.equal(stored.get(key), original);
    await q.click(test); assert.match(q.states.get('status'),/测试通过/);
  } finally { global.withContext = bridge; }
  console.log('FIRST_RUN_BAD_DATA_TIMEOUT_RETRY_EMPTY_PREVIEW_PASS');
}
async function run() {
  await fields(); await concurrency(); await roleCallbacks(); await dates(); await publicEventRaces(); await failures();
}
run().catch(e => { console.error(e); process.exitCode = 1; });
