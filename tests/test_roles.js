const assert = require('assert');
const stored = new Map();
let failGeocoding = false;
let failOpenMeteo = false;
let failMetNorway = false;
let geocodingRequests = 0;
let reverseGeocodingRequests = 0;
let locationRequests = 0;
let weatherRequests = 0;
let currentLocation = { latitude: 30.6, longitude: 114.1, accuracy: 30, provider: 'network' };
const weatherProviderRequests = [];
class MockDate { constructor(v) { this.v = v; } }
class MockSdf { constructor(fmt) { this.fmt = fmt; } format() { return this.fmt === 'HH:mm:ss' ? '12:00:00' : this.fmt === 'EEEE' ? '星期三' : this.fmt === 'yyyy-MM-dd' ? '2026-08-19' : '2026-08-19 12:00:00'; } }
const prefs = {
  getString: (key, fallback) => stored.has(key) ? stored.get(key) : fallback,
  edit: () => ({ putString: (key, value) => ({ apply: () => { stored.set(key, value); } }) }),
};
const context = { getSharedPreferences: () => prefs, registerReceiver: () => ({ getIntExtra: k => k === 1 ? 80 : k === 2 ? 100 : 3 }), getContentResolver: () => ({}) };
global.Java = {
  com: { ai: { assistance: { operit: { api: { chat: { EnhancedAIService: { getInstance: () => ({ setInputProcessingState: () => {} }), getChatInstance: () => ({ setInputProcessingState: () => {} }) } } } } } } },
  getApplicationContext: () => context,
  newInstance: () => ({}),
  type: name => ({
    'java.text.SimpleDateFormat': MockSdf,
    'java.util.Date': MockDate,
    'java.util.Locale': { getDefault: () => ({}) },
    'java.util.TimeZone': { getDefault: () => ({ getID: () => 'Asia/Shanghai' }) },
    'android.content.Intent': { ACTION_BATTERY_CHANGED: 'battery' },
    'android.content.IntentFilter': class {},
    'android.os.BatteryManager': { EXTRA_LEVEL: 1, EXTRA_SCALE: 2, EXTRA_STATUS: 3, BATTERY_STATUS_FULL: 5, BATTERY_STATUS_CHARGING: 2 },
    'android.os.Build': { MANUFACTURER: 'vivo', MODEL: 'V2505A', VERSION: { RELEASE: '16' } },
    'android.provider.Settings$Global': { getString: () => 'V2505A' },
  })[name],
};
global.getChatId = () => '';
global.getCallerCardId = () => '';
global.Tools = {
  Chat: { listCharacterCards: async () => ({ cards: [{ id: 'card-b', name: '乙' }, { id: 'card-a', name: '甲' }] }) },
  System: { getLocation: async () => { locationRequests += 1; return { ...currentLocation, timestamp: Date.now() }; } },
  Net: { http: async ({ url }) => {
    if (url.includes('date.nager.at')) {
      const year = Number((url.match(/PublicHolidays\/(\d{4})\//) || [])[1]);
      return { statusCode: 200, content: JSON.stringify(year === 2026
        ? [{ date: '2026-12-25', name: 'Christmas Day', localName: 'Christmas Day' }]
        : [{ date: '2027-01-01', name: 'New Year', localName: 'New Year' }]) };
    }
    if (url.includes('geocoding-api')) {
      geocodingRequests += 1;
      if (failGeocoding) throw new Error('mock geocoding failure');
      return { statusCode: 200, content: JSON.stringify({ results: [{ latitude: 30.6, longitude: 114.1, name: '武汉', admin1: '湖北', country: '中国' }] }) };
    }
    if (url.includes('api.open-meteo.com/v1/forecast')) {
      weatherRequests += 1;
      weatherProviderRequests.push('open-meteo');
      if (failOpenMeteo) return { statusCode: 503, content: '{}' };
      return { statusCode: 200, content: JSON.stringify({ current: { temperature_2m: 33, relative_humidity_2m: 61, apparent_temperature: 40, weather_code: 3, wind_speed_10m: 8, wind_direction_10m: 45 } }) };
    }
    if (url.includes('api.met.no/weatherapi')) {
      weatherRequests += 1;
      weatherProviderRequests.push('met-norway');
      if (failMetNorway) return { statusCode: 502, content: '{}' };
      return { statusCode: 200, content: JSON.stringify({ properties: { timeseries: [{ data: { instant: { details: { air_temperature: 31, relative_humidity: 58, wind_speed: 2, wind_from_direction: 90 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' } } } }] } }) };
    }
    if (url.includes('wttr.in')) {
      weatherRequests += 1;
      weatherProviderRequests.push('wttr.in');
      return { statusCode: 200, content: JSON.stringify({ current_condition: [{ temp_C: '29', FeelsLikeC: '31', humidity: '65', windspeedKmph: '9', winddir16Point: 'E', weatherCode: '116', weatherDesc: [{ value: 'Partly cloudy' }] }] }) };
    }
    if (url.includes('nominatim')) {
      reverseGeocodingRequests += 1;
      const moved = url.includes('lat=31.200000');
      return { statusCode: 200, content: JSON.stringify({ address: { city: moved ? '移动后地点' : '武汉', state: '湖北', country: '中国' } }) };
    }
    throw new Error(`unexpected URL ${url}`);
  } },
};
const registrations = { ui: [], input: [], finalize: [], menu: [] };
global.ToolPkg = {
  registerToolboxUiModule: x => registrations.ui.push(x),
  registerPromptInputHook: x => registrations.input.push(x),
  registerPromptFinalizeHook: x => registrations.finalize.push(x),
  registerInputMenuTogglePlugin: x => registrations.menu.push(x),
};
(async () => {
  const s = require('../dist/shared.js');
  const main = require('../dist/main.js');
  const key = 'environment_context_injector_settings';
  const card = (id, name = '同名') => ({ type: 'character_card', id, name });
  const legacy = { masterEnabled: true, characterName: '旧角色', characterBirthday: '08-21',
    cycleEnabled: true, characterCycleStartDate: '2026-08-01', characterCycleLength: 30,
    pregnancyEnabled: true, pregnancyOwner: 'character', pregnancyStartDate: '2026-06-01',
    userName: '用户甲', userBirthday: '08-20', userCycleStartDate: '2026-08-02',
    anniversaries: [{ id: 'old', name: '公共日', date: '08-22', type: 'anniversary' }],
    injectTime: false, injectDate: false, injectCalendar: false, injectWeather: false,
    injectLocation: false, injectBattery: false, injectDevice: false };
  const raw = JSON.stringify(legacy); stored.set(key, raw);
  let cfg = s.loadSettings();
  assert.equal(stored.get(key), raw, 'render/load must not persist migration');
  assert.equal(cfg.schemaVersion, 3); assert.equal(cfg.pendingLegacyCharacter.birthday, '08-21');
  assert.equal(cfg.userPregnancyStartDate, '');
  for (const prompt of [card('a'), card('b'), undefined, { type: 'character_group', id: 'a', name: '组' }]) {
    const result = s.resolveCharacterSettings(cfg, prompt);
    assert.equal(result.characterBirthday, ''); assert.equal(result.characterCycleStartDate, '');
    assert.equal(result.characterPregnancyStartDate, '');
  }
  s.saveSettings({ customDeviceName: '测试设备' });
  assert.equal(stored.get(key + '_pre_v3'), raw);
  cfg = s.importLegacyCharacter('a', '同名');
  assert.equal(cfg.pendingLegacyCharacter, null); assert.equal(cfg.characterProfiles.a.birthday, '08-21');
  s.saveSettings({ injectTime: true }); assert.equal(stored.get(key + '_pre_v3'), raw);
  assert.throws(() => s.importLegacyCharacter('b', '同名'));
  assert.equal(s.loadSettings().pendingLegacyCharacter, null);
  s.saveCharacterProfile('b', { birthday: '09-23', cycleEnabled: true, cycleStartDate: '2026-08-03',
    cycleLength: 29, showUserBirthday: false, showUserWellbeing: false,
    anniversaries: [{ id: 'b1', name: '乙独有日', date: '09-01', type: 'anniversary' }] });
  cfg = s.loadSettings();
  const a = await s.buildEnvironmentPreview(cfg, false, card('a', '改名甲'));
  const b = await s.buildEnvironmentPreview(cfg, false, card('b'));
  assert(a.includes('改名甲的生日') && a.includes('08-21') && a.includes('改名甲: 孕'));
  assert(!a.includes('乙独有日') && !a.includes('改名甲: 排'));
  assert(b.includes('同名的生日') && b.includes('09-23') && b.includes('乙独有日'));
  assert(!b.includes('用户甲的生日') && !b.includes('用户甲:') && !b.includes('08-21'));
  const plain = await s.buildEnvironmentPreview(cfg);
  assert(!plain.includes('同名') && !plain.includes('旧角色') && !plain.includes('08-21'));
  const unknown = s.resolveCharacterSettings(cfg, card('unknown', '改名甲'));
  assert.equal(unknown.characterBirthday, '', 'never match by name');
  s.saveSettings({ userPregnancyStartDate: '2026-05-01' });
  let dual = await s.buildEnvironmentPreview(s.loadSettings(), false, card('a', '甲'));
  assert(dual.includes('用户甲: 孕') && dual.includes('甲: 孕'));
  assert(!dual.includes('下次预计月经来潮'), 'pregnancy suppresses cycle per owner');
  s.saveSettings({ userPregnancyStartDate: '' });
  dual = await s.buildEnvironmentPreview(s.loadSettings(), false, card('a', '甲'));
  assert(dual.includes('用户甲:') && dual.includes('下次预计月经来潮') && dual.includes('甲: 孕'));
  const publicEvent = s.loadSettings().anniversaries[0];
  s.movePublicAnniversary('b', 0, publicEvent);
  assert.equal(s.loadSettings().anniversaries.length, 0);
  assert.equal(s.loadSettings().characterProfiles.b.anniversaries.length, 2);
  assert.throws(() => s.movePublicAnniversary('a', 0, publicEvent));
  assert(!(await s.buildEnvironmentPreview(s.loadSettings(), false, card('a'))).includes('公共日'));
  const prefsEdit = prefs.edit;
  prefs.edit = () => { throw new Error('mock save failure'); };
  const beforeFailure = stored.get(key);
  assert.throws(() => s.saveCharacterProfile('b', { birthday: '01-01' }));
  assert.equal(stored.get(key), beforeFailure); prefs.edit = prefsEdit;
  const bBeforeClear = JSON.stringify(s.loadSettings().characterProfiles.b);
  s.saveCharacterProfile('a', null);
  assert.equal(JSON.stringify(s.loadSettings().characterProfiles.b), bBeforeClear);
  assert.equal(s.resolveCharacterSettings(s.loadSettings(), card('a')).characterBirthday, '');
  s.saveCharacterProfile('a', { birthday: '08-21' });
  s.saveSettings({ boundCharacterCardIds: ['a'], persistInjectedContent: true });
  assert.equal(await s.buildEnvironmentPreview(s.loadSettings(), false, card('b')), '');
  const event = prompt => ({ eventName: 'before_process', eventPayload: { stage: 'before_process', processedInput: '消息', metadata: { activePrompt: prompt } } });
  let result = await main.onPromptInput(event(card('a', '活动甲')));
  assert(result.includes('活动甲的生日') && !result.includes('乙独有日'));
  assert.equal(await main.onPromptInput(event(card('b'))), null);
  assert.equal(await s.appendEnvironmentToMessage(result, card('a')), null, 'no duplicate attachment');
  s.saveSettings({ persistInjectedContent: false });
  assert.equal(await main.onPromptInput(event(card('a'))), null);
  result = await main.onPromptFinalize({ eventName: 'before_send_to_model', eventPayload: { stage: 'before_send_to_model', processedInput: '消息', metadata: { activePrompt: card('a', '临时甲') } } });
  assert(result.includes('临时甲的生日'));
  s.saveCharacterProfile('a', { injectionMode: 'off', birthday: '08-21' });
  assert.equal(await s.appendEnvironmentToMessage('消息', card('a')), null);
  s.saveCharacterProfile('a', { injectionMode: 'on', birthday: '08-21' });
  s.saveSettings({ masterEnabled: false });
  assert.equal(await s.appendEnvironmentToMessage('消息', card('a')), null, 'role cannot override master');
  s.saveSettings({ masterEnabled: true, boundCharacterCardIds: [] });
  // A fixed settings snapshot must survive a settings change during async collection.
  const snapshot = s.loadSettings();
  s.saveCharacterProfile('a', { birthday: '12-31' });
  result = await s.appendEnvironmentToMessage('消息', card('a'), snapshot);
  assert(result.includes('08-21') && !result.includes('12-31'));
  // Special IDs are not inherited from Object.prototype or truncated.
  s.saveCharacterProfile('__proto__', { birthday: '11-01' });
  assert.equal(s.resolveCharacterSettings(s.loadSettings(), card('__proto__')).characterBirthday, '11-01');
  assert.equal(s.resolveCharacterSettings(s.loadSettings(), card('constructor')).characterBirthday, '');
  const oldUser = { ...legacy, pregnancyOwner: 'user' };
  stored.set(key, JSON.stringify(oldUser));
  assert.equal(s.loadSettings().userPregnancyStartDate, '2026-06-01');
  assert.equal(s.loadSettings().pendingLegacyCharacter.pregnancyStartDate, '');
  s.saveCharacterProfile('a', { birthday: '01-01' });
  const pending = s.loadSettings().pendingLegacyCharacter;
  assert.throws(() => s.importLegacyCharacter('a', '已有档案'));
  assert.deepEqual(s.loadSettings().pendingLegacyCharacter, pending, 'conflict must retain pending data');
  // Shared and role lists each allow 100 events; the combined injection must retain both.
  const events = prefix => Array.from({ length: 100 }, (_, i) => ({ id: prefix + i, name: prefix + i, date: '08-22', type: 'anniversary' }));
  s.saveSettings({ anniversaries: events('公共'), masterEnabled: true, boundCharacterCardIds: [] });
  s.saveCharacterProfile('a', { anniversaries: events('角色') });
  const allEvents = await s.buildEnvironmentPreview(s.loadSettings(), false, card('a'));
  assert(allEvents.includes('公共99') && allEvents.includes('角色99'));
  assert.throws(() => s.movePublicAnniversary('a', 0, s.loadSettings().anniversaries[0]));
  s.saveSettings({ anniversaries: [], characterProfiles: {}, pendingLegacyCharacter: null });
  console.log('ROLE_MIGRATION_ISOLATION_HOOKS_PASS');

  main.registerToolPkg();
  const UI = new Proxy({}, { get: (_t, type) => (props, children) => ({ type, props: props || {}, children: children || [] }) });
  s.saveSettings({ boundCharacterCardIds: ['card-a', 'card-b'] });
  const states = new Map();
  const ctx = { UI, useState: (k, initial) => { if (!states.has(k)) states.set(k, initial); return [states.get(k), v => states.set(k, v)]; } };
  const screen = registrations.ui[0].screen;
  const render = () => screen(ctx);
  await render().props.onLoad();
  const nodes = (pred, root = render()) => { const found = []; const walk = n => { if (pred(n)) found.push(n); (n.children || []).forEach(walk); }; walk(root); return found; };
  const click = text => { const button = nodes(n => n.type === 'Button' && n.props.text === text)[0]; assert(button, text); assert.notEqual(button.props.enabled, false, text); return button.props.onClick(); };
  const choose = id => {
    const row = nodes(n => n.type === 'Row' && n.props.key === `role-card-${id}`)[0]; assert(row, id);
    return row.children.find(n => n.type === 'Button').props.onClick();
  };
  const edit = (label, value) => { const field = nodes(n => n.type === 'TextField' && n.props.label === label)[0]; assert(field, label); field.props.onValueChange(value); };
  const roleBirthday = '角色生日（MM-DD 或 YYYY-MM-DD，留空不注入）';
  await choose('card-a');
  edit(roleBirthday, '10-01');
  await choose('card-b'); assert.equal(states.get('selectedRole'), 'card-a');
  assert(states.get('status').includes('未保存'));
  await click('保存本角色档案');
  assert.equal(s.loadSettings().characterProfiles['card-a'].birthday, '10-01');
  await choose('card-b'); assert.equal(states.get('roleDraft').birthday, '');
  edit(roleBirthday, 'bad'); await click('保存本角色档案');
  assert(!s.loadSettings().characterProfiles['card-b']);
  await click('放弃角色修改');
  edit(roleBirthday, '11-02');
  prefs.edit = () => { throw new Error('mock ui save failure'); };
  await click('保存本角色档案'); assert(states.get('roleDirty')); assert(states.get('status').includes('保存失败'));
  prefs.edit = prefsEdit;
  await click('保存本角色档案');
  edit('新增角色纪念日名称', '乙草稿日'); edit('新增角色纪念日日期', '11-03');
  await choose('card-a'); assert.equal(states.get('selectedRole'), 'card-b');
  await click('添加到角色草稿'); await click('保存本角色档案');
  assert.equal(s.loadSettings().characterProfiles['card-b'].anniversaries.length, 1);
  await choose('card-a');
  await click('更新注入预览'); assert(states.get('preview').includes('甲的生日')); assert(!states.get('preview').includes('乙草稿日'));
  await click('清空本角色档案'); assert(s.loadSettings().characterProfiles['card-a']);
  await click('确认清空本角色档案'); assert(!s.loadSettings().characterProfiles['card-a']);
  assert.equal(s.loadSettings().characterProfiles['card-b'].birthday, '11-02');
  // Empty event date removes only that event after save/reload.
  await choose('card-b'); edit('角色纪念日日期', ''); await click('保存本角色档案');
  assert.equal(s.loadSettings().characterProfiles['card-b'].anniversaries.length, 0);
  s.saveSettings({ pendingLegacyCharacter: s.normalizeCharacterProfile({ birthday: '02-03' }),
    anniversaries: [{ id: 'move', name: '待移入', date: '03-04', type: 'anniversary' }] });
  states.set('initialized', false); await render().props.onLoad();
  await click('预览普通助手（无角色）'); await choose('card-a');
  await click('将旧角色资料导入所选角色');
  assert.equal(s.loadSettings().characterProfiles['card-a'].birthday, '02-03');
  await choose('card-b'); await click('移入所选角色');
  assert.equal(s.loadSettings().anniversaries.length, 0);
  assert.equal(s.loadSettings().characterProfiles['card-b'].anniversaries[0].name, '待移入');
  assert.equal(states.get('anniversaries').length, 0);
  // Compact list: only checked IDs, no raw identity in visible Text/Button labels.
  const labels = () => nodes(n => n.type === 'Text' || n.type === 'Button').map(n => n.props.text || '').join('\n');
  for (const id of Object.keys(s.loadSettings().characterProfiles)) assert(!labels().includes(id));
  const uncheck = id => {
    const row = nodes(n => n.type === 'Row' && n.props.key === `card-${id}`)[0]; assert(row, id);
    row.children.find(n => n.type === 'Checkbox').props.onCheckedChange(false);
  };
  edit(roleBirthday, '12-01'); uncheck('card-b');
  assert(s.loadSettings().boundCharacterCardIds.includes('card-b'), 'dirty role blocks uncheck');
  await click('放弃角色修改');
  const savedB = JSON.stringify(s.loadSettings().characterProfiles['card-b']);
  uncheck('card-b'); assert.equal(states.get('selectedRole'), '');
  assert(!nodes(n => n.props.key === 'role-card-card-b').length);
  assert(nodes(n => n.props.key === 'role-card-card-a').length);
  assert.equal(JSON.stringify(s.loadSettings().characterProfiles['card-b']), savedB);
  await click('清除角色卡限制');
  assert.equal(nodes(n => n.type === 'Row' && String(n.props.key || '').startsWith('role-card-')).length, 0);
  assert(labels().includes('尚未勾选角色'));
  assert.equal(s.loadSettings().boundCharacterCardIds.length, 0);
  assert.equal(JSON.stringify(s.loadSettings().characterProfiles['card-b']), savedB);
  // Same names show short ordinal labels but still select by ID.
  states.set('availableCharacterCards', [{ id: 'card-a', name: '同名' }, { id: 'card-b', name: '同名' }]);
  states.set('boundCharacterCardIds', ['card-a', 'card-b']);
  assert(labels().includes('同名（1）') && labels().includes('同名（2）'));
  await choose('card-b'); assert.equal(states.get('selectedRole'), 'card-b');
  console.log('ROLE_COMPACT_CHECKED_FILTER_PASS');
  // Same render helper must never touch native prefs or network.
  const realGet = prefs.getString; prefs.getString = () => { throw new Error('I/O in render'); };
  render(); prefs.getString = realGet;
  console.log('ROLE_UI_DRAFT_SAVE_PREVIEW_CLEAR_PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });