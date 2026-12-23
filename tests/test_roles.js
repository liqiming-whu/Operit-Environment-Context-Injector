const assert = require('assert');
const { screenContext, stored, io, bind, callDependency, device } = require('./host');
process.env.TZ = 'Asia/Shanghai';
Date.now = () => new Date('2026-08-19T12:00:00+08:00').getTime();
let failGeocoding = false;
let failOpenMeteo = false;
let failMetNorway = false;
let geocodingRequests = 0;
let reverseGeocodingRequests = 0;
let locationRequests = 0;
let weatherRequests = 0;
let currentLocation = { latitude: 30.6, longitude: 114.1, accuracy: 30, provider: 'network' };
const weatherProviderRequests = [];
global.Tools = {
  System: { getDeviceInfo: async () => device, getLocation: async () => { locationRequests += 1; return { ...currentLocation, timestamp: Date.now() }; } },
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
const registrations = { ui: [], routes: [], navigation: [], input: [], finalize: [], menu: [] };
global.ToolPkg = {
  callDependency, registerChatMessageHook() {},
  registerToolboxUiModule: x => registrations.ui.push(x),
  registerUiRoute: x => registrations.routes.push(x),
  registerNavigationEntry: x => registrations.navigation.push(x),
  registerPromptInputHook: x => registrations.input.push(x),
  registerPromptFinalizeHook: x => registrations.finalize.push(x),
  registerInputMenuTogglePlugin: x => registrations.menu.push(x),
};
(async () => {
  const s = require('../dist/shared.js');
  const main = require('../dist/main.js');
  const key = 'environment.settings';
  const card = (id, name = '同名') => ({ type: 'character_card', id, name });
  const legacy = { masterEnabled: true, characterName: '旧角色', characterBirthday: '08-21',
    cycleEnabled: true, characterCycleStartDate: '2026-08-01', characterCycleLength: 30,
    pregnancyEnabled: true, pregnancyOwner: 'character', pregnancyStartDate: '2026-06-01',
    userName: '用户甲', userBirthday: '08-20', userCycleStartDate: '2026-08-02',
    anniversaries: [{ id: 'old', name: '公共日', date: '08-22', type: 'anniversary' }],
    injectTime: false, injectDate: false, injectCalendar: false, injectWeather: false,
    injectLocation: false, injectBattery: false, injectDevice: false };
  const raw = JSON.stringify(legacy); stored.set(key, raw);
  let cfg = (await s.loadSettings());
  assert.equal(stored.get(key), raw, 'render/load must not persist migration');
  assert.equal(cfg.schemaVersion, 3); assert.equal(cfg.pendingLegacyCharacter.birthday, '08-21');
  assert.equal(cfg.userPregnancyStartDate, '');
  for (const prompt of [card('a'), card('b'), undefined, { type: 'character_group', id: 'a', name: '组' }]) {
    const result = s.resolveCharacterSettings(cfg, prompt);
    assert.equal(result.characterBirthday, ''); assert.equal(result.characterCycleStartDate, '');
    assert.equal(result.characterPregnancyStartDate, '');
  }
  await s.saveSettings({ customDeviceName: '测试设备' });
  assert.equal(stored.get('environment.preV3'), raw);
  cfg = await s.importLegacyCharacter('a', '同名');
  assert.equal(cfg.pendingLegacyCharacter, null); assert.equal(cfg.characterProfiles.a.birthday, '08-21');
  await s.saveSettings({ injectTime: true }); assert.equal(stored.get('environment.preV3'), raw);
  await assert.rejects(async () => s.importLegacyCharacter('b', '同名'));
  assert.equal((await s.loadSettings()).pendingLegacyCharacter, null);
  await s.saveCharacterProfile('b', { birthday: '09-23', cycleEnabled: true, cycleStartDate: '2026-08-03',
    cycleLength: 29, showUserBirthday: false, showUserWellbeing: false,
    anniversaries: [{ id: 'b1', name: '乙独有日', date: '09-01', type: 'anniversary' }] });
  cfg = (await s.loadSettings());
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
  await s.saveSettings({ userPregnancyStartDate: '2026-05-01' });
  let dual = await s.buildEnvironmentPreview((await s.loadSettings()), false, card('a', '甲'));
  assert(dual.includes('用户甲: 孕') && dual.includes('甲: 孕'));
  assert(!dual.includes('下次预计月经来潮'), 'pregnancy suppresses cycle per owner');
  await s.saveSettings({ userPregnancyStartDate: '' });
  dual = await s.buildEnvironmentPreview((await s.loadSettings()), false, card('a', '甲'));
  assert(dual.includes('用户甲:') && dual.includes('下次预计月经来潮') && dual.includes('甲: 孕'));
  const publicEvents = (await s.loadSettings()).anniversaries;
  await assert.rejects(s.movePublicAnniversary('b', 0, publicEvents[0]), /公共纪念日已变化/, 'a single row is not a list snapshot');
  await s.movePublicAnniversary('b', 0, publicEvents);
  assert.equal((await s.loadSettings()).anniversaries.length, 0);
  assert.equal((await s.loadSettings()).characterProfiles.b.anniversaries.length, 2);
  await assert.rejects(s.movePublicAnniversary('a', 0, publicEvents), /公共纪念日已变化/);
  assert(!(await s.buildEnvironmentPreview((await s.loadSettings()), false, card('a'))).includes('公共日'));
  const prefsEdit = io.write;
  io.write = () => { throw new Error('mock save failure'); };
  const beforeFailure = stored.get(key);
  await assert.rejects(async () => s.saveCharacterProfile('b', { birthday: '01-01' }));
  assert.equal(stored.get(key), beforeFailure); io.write = prefsEdit;
  const bBeforeClear = JSON.stringify((await s.loadSettings()).characterProfiles.b);
  await s.saveCharacterProfile('a', null);
  assert.equal(JSON.stringify((await s.loadSettings()).characterProfiles.b), bBeforeClear);
  assert.equal(s.resolveCharacterSettings((await s.loadSettings()), card('a')).characterBirthday, '');
  await s.saveCharacterProfile('a', { birthday: '08-21' });
  await s.saveSettings({ boundCharacterCardIds: ['a'], persistInjectedContent: true });
  assert.equal(await s.buildEnvironmentPreview((await s.loadSettings()), false, card('b')), '');
  const event = prompt => ({ eventName: 'before_process', eventPayload: { stage: 'before_process', processedInput: '消息', ...bind(prompt) } });
  let result = await main.onPromptInput(event(card('a', '活动甲')));
  assert(result.includes('活动甲的生日') && !result.includes('乙独有日'));
  assert.equal(await main.onPromptInput(event(card('b'))), null);
  assert.equal(await s.appendEnvironmentToMessage(result, card('a')), null, 'no duplicate attachment');
  await s.saveSettings({ persistInjectedContent: false });
  assert.equal(await main.onPromptInput(event(card('a'))), null);
  result = await main.onPromptFinalize({ eventName: 'before_send_to_model', eventPayload: { stage: 'before_send_to_model', processedInput: '消息', ...bind(card('a', '临时甲')) } });
  assert(result.includes('临时甲的生日'));
  await s.saveCharacterProfile('a', { injectionMode: 'off', birthday: '08-21' });
  assert.equal(await s.appendEnvironmentToMessage('消息', card('a')), null);
  await s.saveCharacterProfile('a', { injectionMode: 'on', birthday: '08-21' });
  await s.saveSettings({ masterEnabled: false });
  assert.equal(await s.appendEnvironmentToMessage('消息', card('a')), null, 'role cannot override master');
  await s.saveSettings({ masterEnabled: true, boundCharacterCardIds: [] });
  // A fixed settings snapshot must survive a settings change during async collection.
  const snapshot = (await s.loadSettings());
  await s.saveCharacterProfile('a', { birthday: '12-31' });
  result = await s.appendEnvironmentToMessage('消息', card('a'), snapshot);
  assert(result.includes('08-21') && !result.includes('12-31'));
  // Special IDs are not inherited from Object.prototype or truncated.
  await s.saveCharacterProfile('__proto__', { birthday: '11-01' });
  assert.equal(s.resolveCharacterSettings((await s.loadSettings()), card('__proto__')).characterBirthday, '11-01');
  assert.equal(s.resolveCharacterSettings((await s.loadSettings()), card('constructor')).characterBirthday, '');
  const oldUser = { ...legacy, pregnancyOwner: 'user' };
  stored.set(key, JSON.stringify(oldUser));
  assert.equal((await s.loadSettings()).userPregnancyStartDate, '2026-06-01');
  assert.equal((await s.loadSettings()).pendingLegacyCharacter.pregnancyStartDate, '');
  await s.saveCharacterProfile('a', { birthday: '01-01' });
  const pending = (await s.loadSettings()).pendingLegacyCharacter;
  await assert.rejects(async () => s.importLegacyCharacter('a', '已有档案'));
  assert.deepEqual((await s.loadSettings()).pendingLegacyCharacter, pending, 'conflict must retain pending data');
  // Shared and role lists each allow 100 events; the combined injection must retain both.
  const events = prefix => Array.from({ length: 100 }, (_, i) => ({ id: prefix + i, name: prefix + i, date: '08-22', type: 'anniversary' }));
  await s.saveSettings({ anniversaries: events('公共'), masterEnabled: true, boundCharacterCardIds: [] });
  await s.saveCharacterProfile('a', { anniversaries: events('角色') });
  const allEvents = await s.buildEnvironmentPreview((await s.loadSettings()), false, card('a'));
  assert(allEvents.includes('公共99') && allEvents.includes('角色99'));
  await assert.rejects(s.movePublicAnniversary('a', 0, (await s.loadSettings()).anniversaries), /100 条上限/);
  await s.saveSettings({ anniversaries: [], characterProfiles: {}, pendingLegacyCharacter: null });
  console.log('ROLE_MIGRATION_ISOLATION_HOOKS_PASS');

  main.registerToolPkg();
  assert.equal(registrations.routes.length, 1);
  assert.equal(registrations.navigation.length, 1);
  assert.equal(registrations.navigation[0].surface, 'main_sidebar_plugins');
  assert.equal(registrations.navigation[0].route, registrations.routes[0].route);
  await s.saveSettings({ boundCharacterCardIds: ['card-a', 'card-b'] });
  const states = new Map();
  const ctx = screenContext(states);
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
  const roleButtons = () => nodes(n => n.type === 'Button').filter(n =>
    ['编辑并预览','已选中','退出编辑','预览普通助手（无角色）'].includes(n.props.text));
  assert.deepEqual(roleButtons().map(n => n.props.text), ['编辑并预览','编辑并预览','退出编辑']);
  assert.equal(roleButtons()[2].props.enabled, false);
  const beforeEdit = stored.get(key);
  await click('编辑并预览');
  assert.equal(states.get('selectedRole'), 'card-a');
  assert.deepEqual(roleButtons().map(n => n.props.text), ['已选中','编辑并预览','退出编辑']);
  await click('退出编辑');
  assert.equal(states.get('selectedRole'), '');
  assert.equal(nodes(n => n.props.label === roleBirthday).length, 0);
  assert.equal(stored.get(key), beforeEdit, 'entering and exiting do not modify the profile or its binding');
  await choose('card-a');
  edit(roleBirthday, '10-01');
  await click('退出编辑');
  assert.equal(states.get('selectedRole'), 'card-a');
  assert.equal(states.get('roleDraft').birthday, '10-01');
  assert.match(states.get('status'), /未保存.*退出编辑/);
  console.log('ROLE_EDIT_PREVIEW_EXIT_ORDER_DRAFT_PASS');
  await choose('card-b'); assert.equal(states.get('selectedRole'), 'card-a');
  assert(states.get('status').includes('未保存'));
  await click('保存本角色档案');
  assert.equal((await s.loadSettings()).characterProfiles['card-a'].birthday, '10-01');
  await choose('card-b'); assert.equal(states.get('roleDraft').birthday, '');
  edit(roleBirthday, 'bad'); await click('保存本角色档案');
  assert(!(await s.loadSettings()).characterProfiles['card-b']);
  await click('放弃角色修改');
  edit(roleBirthday, '11-02');
  io.write = () => { throw new Error('mock ui save failure'); };
  await click('保存本角色档案'); assert(states.get('roleDirty')); assert(states.get('status').includes('保存失败'));
  io.write = prefsEdit;
  await click('保存本角色档案');
  edit('新增角色纪念日名称', '乙草稿日'); edit('新增角色纪念日日期', '11-03');
  await choose('card-a'); assert.equal(states.get('selectedRole'), 'card-b');
  await click('添加到角色草稿'); await click('保存本角色档案');
  assert.equal((await s.loadSettings()).characterProfiles['card-b'].anniversaries.length, 1);
  await choose('card-a');
  await click('更新注入预览'); assert(states.get('preview').includes('甲的生日')); assert(!states.get('preview').includes('乙草稿日'));
  await click('清空本角色档案'); assert((await s.loadSettings()).characterProfiles['card-a']);
  await click('确认清空本角色档案'); assert(!(await s.loadSettings()).characterProfiles['card-a']);
  assert.equal((await s.loadSettings()).characterProfiles['card-b'].birthday, '11-02');
  // Empty event date removes only that event after save/reload.
  await choose('card-b'); edit('角色纪念日日期', ''); await click('保存本角色档案');
  assert.equal((await s.loadSettings()).characterProfiles['card-b'].anniversaries.length, 0);
  await s.saveSettings({ pendingLegacyCharacter: s.normalizeCharacterProfile({ birthday: '02-03' }),
    anniversaries: [{ id: 'move', name: '待移入', date: '03-04', type: 'anniversary' }] });
  states.clear(); // Reopen the page with the newly saved legacy data.
  await render().props.onLoad();
  await choose('card-a');
  await click('将旧角色资料导入所选角色');
  assert.equal((await s.loadSettings()).characterProfiles['card-a'].birthday, '02-03');
  await choose('card-b'); await click('移入所选角色');
  assert.equal((await s.loadSettings()).anniversaries.length, 0);
  assert.equal((await s.loadSettings()).characterProfiles['card-b'].anniversaries[0].name, '待移入');
  assert.equal(states.get('anniversaries').length, 0);
  // Compact list: only checked IDs, no raw identity in visible Text/Button labels.
  const labels = () => nodes(n => n.type === 'Text' || n.type === 'Button').map(n => n.props.text || '').join('\n');
  for (const id of Object.keys((await s.loadSettings()).characterProfiles)) assert(!labels().includes(id));
  const uncheck = id => {
    const row = nodes(n => n.type === 'Row' && n.props.key === `card-${id}`)[0]; assert(row, id);
    return row.children.find(n => n.type === 'Checkbox').props.onCheckedChange(false);
  };
  edit(roleBirthday, '12-01'); await uncheck('card-b');
  assert((await s.loadSettings()).boundCharacterCardIds.includes('card-b'), 'dirty role blocks uncheck');
  await click('放弃角色修改');
  const savedB = JSON.stringify((await s.loadSettings()).characterProfiles['card-b']);
  await uncheck('card-b'); assert.equal(states.get('selectedRole'), '');
  assert(!nodes(n => n.props.key === 'role-card-card-b').length);
  assert(nodes(n => n.props.key === 'role-card-card-a').length);
  assert.equal(JSON.stringify((await s.loadSettings()).characterProfiles['card-b']), savedB);
  await click('清除角色卡限制');
  assert.equal(nodes(n => n.type === 'Row' && String(n.props.key || '').startsWith('role-card-')).length, 0);
  assert(labels().includes('尚未勾选角色'));
  assert.equal((await s.loadSettings()).boundCharacterCardIds.length, 0);
  assert.equal(JSON.stringify((await s.loadSettings()).characterProfiles['card-b']), savedB);
  // Same names show short ordinal labels but still select by ID.
  states.set('availableCharacterCards', [{ id: 'card-a', name: '同名' }, { id: 'card-b', name: '同名' }]);
  states.set('boundCharacterCardIds', ['card-a', 'card-b']);
  assert(labels().includes('同名（1）') && labels().includes('同名（2）'));
  await choose('card-b'); assert.equal(states.get('selectedRole'), 'card-b');
  console.log('ROLE_COMPACT_CHECKED_FILTER_PASS');
  // Same render helper must never touch configuration or network.
  const realGet = io.read; io.read = () => { throw new Error('I/O in render'); };
  render(); io.read = realGet;
  console.log('ROLE_UI_DRAFT_SAVE_PREVIEW_CLEAR_PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });