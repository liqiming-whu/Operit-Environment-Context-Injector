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
  const shared = require('../dist/shared.js');
  const main = require('../dist/main.js');
  const testPreview = (s, force = false) => shared.buildEnvironmentPreview(s, force, { type: 'character_card', id: 'card-a', name: '甲' });
  const settingsKey = 'environment_context_injector_settings';
  for (const enabled of [false, true]) {
    stored.set(settingsKey, JSON.stringify({ injectTime: enabled }));
    assert.equal(shared.loadSettings().injectDate, enabled);
    shared.saveSettings({ injectTime: !enabled });
    assert.equal(shared.loadSettings().injectDate, enabled);
  }
  stored.clear();
  assert.equal(shared.loadSettings().injectDate, true);
  for (const injectTime of [false, true]) for (const injectDate of [false, true]) {
    const settings = shared.saveSettings({ masterEnabled: true, injectTime, injectDate,
      injectCalendar: false, injectWeather: false, injectLocation: false,
      injectBattery: false, injectDevice: false, anniversariesEnabled: false });
    const content = await testPreview(settings);
    assert.equal(content.includes('【当前时间】'), injectTime);
    assert.equal(content.includes('12:00:00'), injectTime);
    assert.equal(content.includes('时区: Asia/Shanghai'), injectTime);
    assert.equal(content.includes('【当前日期】'), injectDate);
    assert.equal(content.includes('2026-08-19'), injectDate);
    assert.equal(content.includes('星期: 星期三'), injectDate);
    assert.equal(shared.loadSettings().injectDate, injectDate);
    assert.equal(shared.loadSettings().injectTime, injectTime);
    if (!injectTime && !injectDate) assert.equal(content, '');
  }
  stored.clear();
  console.log('TIME_DATE_SPLIT_AND_MIGRATION_PASS');

  const settings = shared.saveSettings({
    masterEnabled: true,
    locationMode: 'manual',
    manualAddress: '武汉',
    customDeviceName: '启明的手机',
    boundCharacterCardIds: ['card-a', 'card-b', 'card-a'],
    injectCalendar: false,
  });
  assert.deepEqual(settings.boundCharacterCardIds, ['card-a', 'card-b']);
  assert.equal(settings.weatherRefreshIntervalMinutes, 30);
  assert.equal(settings.locationRefreshIntervalMinutes, 10);
  const preview = await testPreview(settings);
  assert(preview.includes('设备名称: 启明的手机'));
  assert(!preview.includes('设备名称: V2505A'));
  const headings = ['【当前时间】', '【当前日期】', '【当前天气】', '【当前位置】', '【当前电量】', '【设备信息】'];
  const positions = headings.map(heading => preview.indexOf(heading));
  assert(positions.every(position => position >= 0));
  assert(positions.every((position, index) => index === 0 || position > positions[index - 1]));
  const locationSection = preview.slice(positions[3], positions[4]);
  assert(!locationSection.includes('坐标:'));
  assert(!locationSection.includes('时间:'));
  assert.equal(geocodingRequests, 1);
  assert.equal(weatherRequests, 1);
  failGeocoding = true;
  const cachedPreview = await testPreview(settings);
  assert(cachedPreview.includes('天气: 阴'));
  assert.equal(geocodingRequests, 1);
  assert.equal(weatherRequests, 1);
  const failedPreview = await testPreview(settings, true);
  failGeocoding = false;
  assert.equal(geocodingRequests, 2);
  assert.equal(weatherRequests, 1);
  const failedPositions = headings.map(heading => failedPreview.indexOf(heading));
  assert(failedPositions.every(position => position >= 0));
  assert(failedPositions.every((position, index) => index === 0 || position > failedPositions[index - 1]));
  assert(failedPreview.slice(failedPositions[2], failedPositions[3]).includes('错误:'));
  assert(failedPreview.slice(failedPositions[3], failedPositions[4]).includes('错误:'));
  const refreshedPreview = await testPreview(settings, true);
  assert(refreshedPreview.includes('天气: 阴'));
  assert.equal(geocodingRequests, 3);
  assert.equal(weatherRequests, 2);
  failOpenMeteo = true;
  const autoPreview = await testPreview({ ...settings, weatherProvider: 'auto' }, true);
  failOpenMeteo = false;
  assert(autoPreview.includes('来源: MET Norway'));
  assert(autoPreview.includes('天气容错: open-meteo: HTTP 503; 已使用 MET Norway'));
  assert.deepEqual(weatherProviderRequests.slice(-2), ['open-meteo', 'met-norway']);
  assert.equal(geocodingRequests, 4);
  assert.equal(weatherRequests, 4);
  const cachedAutoPreview = await testPreview({ ...settings, weatherProvider: 'auto' });
  assert(cachedAutoPreview.includes('来源: MET Norway'));
  assert.equal(geocodingRequests, 4);
  assert.equal(weatherRequests, 4);
  failOpenMeteo = true;
  failMetNorway = true;
  const finalFallbackPreview = await testPreview({ ...settings, weatherProvider: 'auto' }, true);
  failOpenMeteo = false;
  failMetNorway = false;
  assert(finalFallbackPreview.includes('来源: wttr.in'));
  assert(finalFallbackPreview.includes('open-meteo: HTTP 503'));
  assert(finalFallbackPreview.includes('met-norway: HTTP 502'));
  assert(finalFallbackPreview.includes('已使用 wttr.in'));
  assert.deepEqual(weatherProviderRequests.slice(-3), ['open-meteo', 'met-norway', 'wttr.in']);
  assert.equal(geocodingRequests, 5);
  assert.equal(weatherRequests, 7);

  const automaticSettings = {
    ...settings,
    locationMode: 'auto',
    reverseGeocodingProvider: 'nominatim',
    weatherProvider: 'wttr.in',
    injectWeather: true,
  };
  const firstAutomaticPreview = await testPreview(automaticSettings);
  assert(firstAutomaticPreview.includes('地址: 武汉 / 湖北 / 中国'));
  assert(firstAutomaticPreview.includes('来源: wttr.in'));
  assert.equal(locationRequests, 1);
  assert.equal(reverseGeocodingRequests, 1);
  assert.equal(weatherRequests, 8);
  const cachedAutomaticPreview = await testPreview(automaticSettings);
  assert(cachedAutomaticPreview.includes('地址: 武汉 / 湖北 / 中国'));
  assert.equal(locationRequests, 2);
  assert.equal(reverseGeocodingRequests, 1);
  assert.equal(weatherRequests, 8);
  currentLocation = { latitude: 31.2, longitude: 121.5, accuracy: 20, provider: 'gps' };
  const movedAutomaticPreview = await testPreview(automaticSettings);
  assert(movedAutomaticPreview.includes('地址: 移动后地点 / 湖北 / 中国'));
  assert(!movedAutomaticPreview.includes('武汉 / 湖北 / 中国'));
  assert(movedAutomaticPreview.includes('来源: wttr.in'));
  assert.equal(locationRequests, 3);
  assert.equal(reverseGeocodingRequests, 2);
  assert.equal(weatherRequests, 9);

  const wellbeingSettings = {
    ...settings,
    injectTime: false, injectDate: false, injectWeather: false, injectLocation: false, injectBattery: false, injectDevice: false,
    injectCalendar: true, countryCode: 'CN', anniversariesEnabled: true,
    userName: '启明', characterName: '手动角色', userBirthday: '1997-08-20', characterBirthday: '08-21',
    anniversaries: [{ id: 'met', name: '相识日', date: '2020-08-22', type: 'anniversary' }],
    cycleEnabled: true,
    userCycleStartDate: '2026-08-01', userCycleLength: 28, userPeriodDuration: 5,
    characterCycleStartDate: '2026-08-03', characterCycleLength: 30, characterPeriodDuration: 6,
    pregnancyEnabled: true, characterPregnancyStartDate: '2026-06-01',
  };
  const wellbeingPreview = await shared.buildEnvironmentContent(wellbeingSettings, false, '活动角色');
  for (const text of ['【现实环境信息】', '日历来源: chinese-days', '农历:', '【生日和纪念日】', '启明的生日', '活动角色的生日', '相识日', '【角色生理状态】', '启明:', '下次预计月经来潮', '活动角色: 孕']) assert(wellbeingPreview.includes(text), text);
  assert(!wellbeingPreview.includes('手动角色'));
  assert(!wellbeingPreview.includes('{{user}}'));
  assert(!wellbeingPreview.includes('{{char}}'));
  const internationalPreview = await shared.buildEnvironmentContent({
    ...wellbeingSettings, countryCode: 'US', anniversariesEnabled: false, cycleEnabled: false, pregnancyEnabled: false,
  });
  assert(internationalPreview.includes('日历来源: Nager.Date'));
  assert(internationalPreview.includes('下个节假日: Christmas Day 2026-12-25'));
  const normalizedWellbeing = shared.saveSettings({
    userName: '  启明  ', characterName: '  角色甲  ', countryCode: 'us', userBirthday: 'invalid', characterBirthday: '08-21',
    userCycleLength: 100, characterPeriodDuration: 0, pregnancyOwner: 'character',
    anniversaries: [{ id: 'x', name: '纪念', date: '08-22', type: 'anniversary' }, { id: 'y', name: '', date: '08-23', type: 'anniversary' }],
  });
  assert.equal(normalizedWellbeing.userName, '启明');
  assert.equal(normalizedWellbeing.characterName, '角色甲');
  assert.equal(normalizedWellbeing.countryCode, 'US');
  assert.equal(normalizedWellbeing.userBirthday, '');
  assert.equal(normalizedWellbeing.userCycleLength, 60);
  assert.equal(normalizedWellbeing.characterPeriodDuration, 1);
  assert.equal(normalizedWellbeing.pregnancyOwner, 'character');
  assert.equal(normalizedWellbeing.anniversaries.length, 1);

  const compiledSharedSource = require('fs').readFileSync(require.resolve('../dist/shared.js'), 'utf8');
  assert(!compiledSharedSource.includes('formatCoordinates'));
  assert(!compiledSharedSource.includes('location.label || formatCoordinates'));
  assert.equal(shared.matchesBoundCharacterCard(settings, { type: 'character_card', id: 'card-a', name: '甲' }), true);
  assert.equal(shared.matchesBoundCharacterCard(settings, { type: 'character_card', id: 'other', name: '其他' }), false);
  assert.equal(await shared.appendEnvironmentToMessage('测试', { type: 'character_card', id: 'other', name: '其他' }), null);
  shared.saveCharacterProfile('card-a', { birthday: '08-21', displayName: '角色甲' });
  const matched = await shared.appendEnvironmentToMessage('测试', { type: 'character_card', id: 'card-a', name: '甲' });
  assert(matched.includes('Environment:'));
  assert(matched.includes('甲的生日'));
  assert(!matched.includes('{{user}}'));
  assert(!matched.includes('{{char}}'));
  shared.saveSettings({ boundCharacterCardIds: [] });
  const nonCharacterPrompt = await shared.appendEnvironmentToMessage('测试', { type: 'system_prompt', id: 'system-a', name: '系统提示名称' });
  assert(!nonCharacterPrompt.includes('角色甲的生日'));
  assert(!nonCharacterPrompt.includes('系统提示名称'));
  shared.saveSettings({ boundCharacterCardIds: settings.boundCharacterCardIds });
  const cards = await shared.listCharacterCards();
  assert.deepEqual(cards.map(x => x.id).sort(), ['card-a', 'card-b']);
  assert.equal(main.registerToolPkg(), true);
  const inputResult = await main.onPromptInput({ eventName: 'before_process', eventPayload: { stage: 'before_process', processedInput: '测试', metadata: { activePrompt: { type: 'character_card', id: 'card-a', name: '甲' } } } });
  assert(inputResult.includes('Environment:'));
  const blocked = await main.onPromptInput({ eventName: 'before_process', eventPayload: { stage: 'before_process', processedInput: '测试', metadata: { activePrompt: { type: 'character_card', id: 'other', name: '其他' } } } });
  assert.equal(blocked, null);
  const states = new Map();
  const UI = new Proxy({}, { get: (_t, type) => (props, children) => ({ type, props: props || {}, children: children || [] }) });
  const ctx = { UI, useState: (key, initial) => { if (!states.has(key)) states.set(key, initial); return [states.get(key), value => states.set(key, value)]; } };
  const tree = registrations.ui[0].screen(ctx);
  let text = JSON.stringify(tree);
  for (const label of ['自定义设备名称', '绑定角色卡', '清除角色卡限制', '用户名称', '国家/地区代码', '用户生日', '自定义纪念日', '添加纪念日', '用户经期', '怀孕时间', '下次预计月经来潮和结束日期', '按 Open-Meteo → MET Norway → wttr.in 顺序容错', 'OpenStreetMap 反向地址服务(支持简体中文，无代理可能失败)', '免密钥反向地址服务（支持繁体中文）', '基于 OpenStreetMap的反向地址服务(不支持中文)']) assert(text.includes(label), label);
  await tree.props.onLoad();
  const loadedTree = registrations.ui[0].screen(ctx);
  text = JSON.stringify(loadedTree);
  for (const cardName of ['甲', '乙']) assert(text.includes(cardName), cardName);
  assert(text.includes('天气刷新间隔（分钟，5–180）'));
  assert(text.includes('定位刷新间隔（分钟，5–60）'));
  assert(text.indexOf('刷新间隔') < text.indexOf('预览与测试'));
  assert.equal((text.match(/保存设置/g) || []).length, 4);
  const saveButtons = [];
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'Button' && node.props?.text === '保存设置') saveButtons.push(node);
    if (Array.isArray(node.children)) node.children.forEach(visit);
  };
  visit(loadedTree);
  assert.equal(saveButtons.length, 4);
  for (const button of saveButtons) await button.props.onClick();
  const savedAfterButtons = shared.loadSettings();
  assert.equal(savedAfterButtons.customDeviceName, '启明的手机');
  assert.equal(savedAfterButtons.manualAddress, '武汉');
  assert.equal(savedAfterButtons.injectionTimeoutSeconds, 10);
  assert.equal(savedAfterButtons.weatherRefreshIntervalMinutes, 30);
  assert.equal(savedAfterButtons.locationRefreshIntervalMinutes, 10);
  assert(!text.includes('保存文本设置'));
  assert(!text.includes('保存超时和地址'));
  assert(!text.includes('修改后点击'));
  assert.equal(states.get('characterCardsLoading'), false);
  // UI actions re-render after each edit, matching Compose's state closure lifecycle.
  const render = () => registrations.ui[0].screen(ctx);
  const findNodes = (tree, predicate) => {
    const found = [];
    const walk = n => { if (!n || typeof n !== 'object') return; if (predicate(n)) found.push(n); (n.children || []).forEach(walk); };
    walk(tree); return found;
  };
  const flip = (label, value) => {
    const row = findNodes(render(), n => n.type === 'Row' &&
      (n.children || []).some(c => c.type === 'Switch') &&
      findNodes(n, c => c.type === 'Text' && c.props.text === label).length)[0];
    assert(row, label);
    row.children.find(c => c.type === 'Switch').props.onCheckedChange(value);
  };
  assert(text.includes('15 分钟') && text.includes('提示缓存命中率') && text.includes('不保证每轮命中'));
  assert(text.includes('关闭只停止新增'));
  assert.equal(states.get('relatedMemoryEnabled'),false);
  for (const v of [true,false]) { flip('注入相关记忆',v); assert.equal(shared.loadSettings().relatedMemoryEnabled,v); assert.equal(states.get('relatedMemoryEnabled'),v); }
  for (const time of [false, true]) for (const date of [false, true]) {
    flip('时间', time); flip('日期', date);
    assert.equal(shared.loadSettings().injectTime, time);
    assert.equal(shared.loadSettings().injectDate, date);
    assert.equal(states.get('injectTime'), time);
    assert.equal(states.get('injectDate'), date);
  }
  console.log('TIME_DATE_UI_SWITCHES_PASS');
  const buttons = label => findNodes(render(), n => n.type === 'Button' && n.props.text === label);
  const edit = (label, value, index = 0) => {
    const fields = findNodes(render(), n => n.type === 'TextField' && n.props.label === label);
    assert(fields[index], label); fields[index].props.onValueChange(value);
  };
  const assertFeedbackBefore = (label, index = 0) => {
    const tree = render();
    const button = findNodes(tree, n => n.type === 'Button' && n.props.text === label)[index];
    const parent = findNodes(tree, n => (n.children || []).includes(button))[0];
    const previous = parent.children[parent.children.indexOf(button) - 1];
    assert.equal(previous?.props?.text, states.get('status'), `feedback before ${label}`);
    assert.equal(findNodes(tree, n => n.type === 'Text' && n.props.text === states.get('status')).length, 1, 'no duplicated global feedback');
  };
  assert(JSON.stringify(render()).includes('例如：小明'));
  assert(!JSON.stringify(render()).includes('例如：启明'));
  const cycleLabel = '任意一次已知经期起始日期（留空不注入）';
  assert.equal(findNodes(render(), n => n.type === 'TextField' && n.props.label === cycleLabel).length, 1);

  // Each saving action, including old settings buttons, has local success and validation feedback.
  for (let i = 0; i < 4; i++) {
    await buttons('保存设置')[i].props.onClick();
    assertFeedbackBefore('保存设置', i);
  }
  for (const [label, value, index] of [['注入总超时（秒）', '0', 0], ['手动地址', '', 2], ['天气刷新间隔（分钟，5–180）', '0', 3]]) {
    const old = findNodes(render(), n => n.type === 'TextField' && n.props.label === label)[0].props.value;
    edit(label, value); await buttons('保存设置')[index].props.onClick();
    assertFeedbackBefore('保存设置', index); assert(!states.get('status').includes('已保存'));
    edit(label, old);
  }
  edit('用户生日', 'bad'); await buttons('保存名称、地区和生日')[0].props.onClick();
  assertFeedbackBefore('保存名称、地区和生日');
  edit('用户生日', '2000-08-19');
  await buttons('保存名称、地区和生日')[0].props.onClick(); assertFeedbackBefore('保存名称、地区和生日');
  assert.equal(shared.loadSettings().userBirthday, '2000-08-19');
  edit('用户生日', '   ');
  await buttons('保存名称、地区和生日')[0].props.onClick();
  assert.equal(shared.loadSettings().userBirthday, '');

  edit(cycleLabel, '2026-08-01', 0); edit('怀孕时间', '2026-06-01');
  await buttons('保存经期和孕期')[0].props.onClick(); assertFeedbackBefore('保存经期和孕期');
  assert.equal(shared.loadSettings().userCycleStartDate, '2026-08-01');
  edit(cycleLabel, 'bad', 0); await buttons('保存经期和孕期')[0].props.onClick();
  assertFeedbackBefore('保存经期和孕期'); assert.equal(shared.loadSettings().userCycleStartDate, '2026-08-01');
  edit(cycleLabel, '', 0); edit('怀孕时间', '');
  await buttons('保存经期和孕期')[0].props.onClick();
  for (const key of ['userCycleStartDate', 'userPregnancyStartDate']) assert.equal(shared.loadSettings()[key], '');

  // Collision regressions: real UI callbacks, production JSON settings path, mocked host only.
  const settingsBeforeIdTests = shared.loadSettings();
  const realDateNow = Date.now;
  const collisionTime = 1792022400000;
  let collisionNow = collisionTime;
  const anniversaryDateLabel = '已保存的纪念日日期（留空不注入）';
  const openAnniversaryUi = () => {
    const localStates = new Map();
    const localCtx = { UI, useState: (key, initial) => {
      if (!localStates.has(key)) localStates.set(key, initial);
      return [localStates.get(key), value => localStates.set(key, value)];
    } };
    const draw = () => registrations.ui[0].screen(localCtx);
    const fields = label => findNodes(draw(), n => n.type === 'TextField' && n.props.label === label);
    return {
      draw,
      edit(label, value, index = 0) { assert(fields(label)[index], label); fields(label)[index].props.onValueChange(value); },
      async click(label, index = 0) {
        const node = findNodes(draw(), n => n.type === 'Button' && n.props.text === label)[index];
        assert(node, label); await node.props.onClick();
      },
      async add(name, date = '01-01') {
        this.edit('纪念日名称', name); this.edit('纪念日日期', date);
        await this.click('添加纪念日');
      },
    };
  };
  const resetAnniversaries = async (events = []) => {
    shared.saveSettings({ anniversaries: events });
    const ui = openAnniversaryUi();
    await ui.draw().props.onLoad();
    return ui;
  };
  const reopenAnniversaries = async () => {
    // Round-trip the mock SharedPreferences bytes, then recreate all Compose state.
    stored.set(settingsKey, JSON.stringify(JSON.parse(stored.get(settingsKey))));
    const ui = openAnniversaryUi();
    await ui.draw().props.onLoad();
    return ui;
  };
  Date.now = () => collisionNow;
  try {
    let ui = await resetAnniversaries();
    await ui.add('第一条', '01-01'); await ui.add('第二条', '02-02');
    const pair = shared.loadSettings().anniversaries;
    assert.equal(pair.length, 2);
    assert.notEqual(pair[0].id, pair[1].id, 'same-millisecond additions must have distinct IDs');
    const rowKeys = findNodes(ui.draw(), n => n.type === 'Column' && String(n.props.key || '').startsWith('event-')).map(n => n.props.key);
    assert.equal(new Set(rowKeys).size, 2, 'Compose row keys must be distinct');
    const savedPairBytes = stored.get(settingsKey);
    ui = await reopenAnniversaries();
    assert.deepEqual(shared.loadSettings().anniversaries, pair);
    await ui.click('删除', 1);
    assert.deepEqual(shared.loadSettings().anniversaries, [pair[0]]);
    await reopenAnniversaries();
    assert.deepEqual(shared.loadSettings().anniversaries, [pair[0]]);
    assert.deepEqual(JSON.parse(savedPairBytes).anniversaries, pair, 'previous snapshot must not be mutated');
    console.log('ANNIVERSARY_ID_UNIQUE_DELETE_RELOAD_PASS');

    ui = await resetAnniversaries();
    await ui.add('日期甲', '01-01'); await ui.add('日期乙', '02-02');
    const originalPair = shared.loadSettings().anniversaries;
    ui.edit(anniversaryDateLabel, '03-03', 0); await ui.click('保存纪念日日期', 0);
    assert.deepEqual(shared.loadSettings().anniversaries, [{ ...originalPair[0], date: '03-03' }, originalPair[1]]);
    ui = await reopenAnniversaries();
    ui.edit(anniversaryDateLabel, '', 0); await ui.click('保存纪念日日期', 0);
    assert.deepEqual(shared.loadSettings().anniversaries, [originalPair[1]]);
    ui = await reopenAnniversaries();
    assert.deepEqual(shared.loadSettings().anniversaries, [originalPair[1]]);
    console.log('ANNIVERSARY_EDIT_CLEAR_ISOLATION_PASS');

    ui = await resetAnniversaries();
    for (let index = 0; index < 50; index++) {
      await ui.add(`连续新增${index}`);
      ui = await reopenAnniversaries();
    }
    const fifty = shared.loadSettings().anniversaries;
    assert.equal(fifty.length, 50);
    assert.equal(new Set(fifty.map(event => event.id)).size, 50);
    await ui.click('删除', 24);
    await reopenAnniversaries();
    assert.deepEqual(shared.loadSettings().anniversaries, fifty.filter((_, index) => index !== 24));
    console.log('ANNIVERSARY_FIFTY_FIXED_CLOCK_RELOAD_PASS');

    const base = `event-${collisionTime}`;
    const legacyInput = [base, `${base}-1`, `${base}-2`, `${base}-4`, 'custom-legacy', base]
      .map((id, index) => ({ id, name: `历史${index}`, date: '01-01', type: 'anniversary' }));
    legacyInput.push({ name: '无编号历史', date: '02-02', type: 'birthday' });
    const legacyBytes = JSON.stringify(legacyInput);
    ui = await resetAnniversaries(legacyInput);
    const normalizedLegacy = shared.loadSettings().anniversaries;
    await ui.add('新记录');
    const withNew = shared.loadSettings().anniversaries;
    assert.deepEqual(withNew.slice(0, normalizedLegacy.length), normalizedLegacy, 'do not rewrite historical IDs');
    assert(!normalizedLegacy.some(event => event.id === withNew.at(-1).id));
    assert.equal(normalizedLegacy[0].id, normalizedLegacy[5].id, 'existing duplicates remain unchanged');
    assert.equal(normalizedLegacy[6].id, 'event-6', 'retain legacy missing-ID fallback');
    assert.equal(JSON.stringify(legacyInput), legacyBytes);
    ui = await reopenAnniversaries();
    await ui.click('删除', withNew.length - 1);
    assert.deepEqual(shared.loadSettings().anniversaries, normalizedLegacy);
    console.log('ANNIVERSARY_EXISTING_IDS_AND_LEGACY_COMPAT_PASS');

    ui = await resetAnniversaries();
    await ui.add('回退前甲'); collisionNow++;
    await ui.add('回退前乙'); collisionNow = collisionTime;
    await ui.add('回退后');
    const rollback = shared.loadSettings().anniversaries;
    assert.equal(new Set(rollback.map(event => event.id)).size, 3);
    await ui.click('删除', 0);
    assert.deepEqual(shared.loadSettings().anniversaries, rollback.slice(1));
    console.log('ANNIVERSARY_CLOCK_ROLLBACK_PASS');

    ui = await resetAnniversaries([{ id: 'keep', name: '保留', date: '01-01', type: 'anniversary' }]);
    const beforeInvalid = stored.get(settingsKey);
    await ui.add('', '01-01'); await ui.add('无效', 'bad');
    assert.equal(stored.get(settingsKey), beforeInvalid);
    const savedEdit = prefs.edit;
    prefs.edit = () => { throw new Error('mock anniversary write failure'); };
    try {
      await ui.add('写入失败', '03-03');
      assert.equal(stored.get(settingsKey), beforeInvalid);
      assert(findNodes(ui.draw(), n => n.type === 'Text' && String(n.props.text).includes('保存失败')).length);
    } finally { prefs.edit = savedEdit; }
    await ui.click('添加纪念日');
    assert.deepEqual(shared.loadSettings().anniversaries.map(event => event.name), ['保留', '写入失败']);
    console.log('ANNIVERSARY_INVALID_AND_FAILED_SAVE_PASS');
  } finally {
    Date.now = realDateNow;
    shared.saveSettings(settingsBeforeIdTests);
  }

  // Existing custom anniversaries can now be cleared individually; other entries survive.
  shared.saveSettings({ anniversaries: [] }); states.set('anniversaries', []);
  edit('纪念日名称', '清空测试'); edit('纪念日日期', '08-19');
  await buttons('添加纪念日')[0].props.onClick(); assertFeedbackBefore('添加纪念日');
  // Consecutive user clicks must not depend on a clock delay.
  edit('纪念日名称', '保留测试'); edit('纪念日日期', '08-20');
  await buttons('添加纪念日')[0].props.onClick();
  edit('已保存的纪念日日期（留空不注入）', 'bad');
  await buttons('保存纪念日日期')[0].props.onClick(); assertFeedbackBefore('保存纪念日日期');
  assert.equal(shared.loadSettings().anniversaries.length, 2);
  edit('已保存的纪念日日期（留空不注入）', '08-21');
  await buttons('保存纪念日日期')[0].props.onClick(); assertFeedbackBefore('保存纪念日日期');
  assert.equal(shared.loadSettings().anniversaries[0].date, '08-21');
  edit('已保存的纪念日日期（留空不注入）', ''); await buttons('保存纪念日日期')[0].props.onClick();
  assertFeedbackBefore('添加纪念日'); assert.deepEqual(shared.loadSettings().anniversaries.map(e => e.name), ['保留测试']);
  edit('已保存的纪念日日期（留空不注入）', '   '); await buttons('保存纪念日日期')[0].props.onClick();
  assert.equal(shared.loadSettings().anniversaries.length, 0);

  // Storage failure must not be overwritten by a success message or discard typed text.
  const realEdit = prefs.edit;
  prefs.edit = () => { throw new Error('mock write failure'); };
  edit('用户生日', '08-22'); await buttons('保存名称、地区和生日')[0].props.onClick();
  assertFeedbackBefore('保存名称、地区和生日'); assert(states.get('status').includes('保存失败'));
  assert.equal(states.get('userBirthday'), '08-22'); assert.equal(shared.loadSettings().userBirthday, '');
  await buttons('保存设置')[1].props.onClick(); assertFeedbackBefore('保存设置', 1);
  assert(states.get('status').includes('保存失败')); prefs.edit = realEdit;
  edit('用户生日', '');

  // With switches still enabled, cleared dates remain empty after reopening and emit no blocks.
  shared.saveSettings({ masterEnabled: true, boundCharacterCardIds: [], anniversariesEnabled: true, cycleEnabled: true, pregnancyEnabled: true,
    injectTime: false, injectDate: false, injectCalendar: false, injectWeather: false, injectLocation: false, injectBattery: false, injectDevice: false });
  shared.saveCharacterProfile('card-a', null);
  const reopenedStates = new Map();
  const reopenedCtx = { UI, useState: (key, initial) => { if (!reopenedStates.has(key)) reopenedStates.set(key, initial); return [reopenedStates.get(key), value => reopenedStates.set(key, value)]; } };
  await registrations.ui[0].screen(reopenedCtx).props.onLoad();
  for (const key of ['userBirthday', 'userCycleStartDate', 'pregnancyStartDate']) assert.equal(reopenedStates.get(key), '');
  assert.equal(await testPreview(shared.loadSettings()), '');
  assert.equal(await shared.appendEnvironmentToMessage('空日期测试', { type: 'character_card', id: 'card-a', name: '甲' }), null);
  console.log('UI_CLEAR_DATES_AND_LOCAL_FEEDBACK_PASS');

  console.log('ENV_INJECTOR_TEST_PASS', { states: states.size, contentLength: preview.length, cardsLoaded: 2, geocodingRequests, reverseGeocodingRequests, locationRequests, weatherRequests });
})().catch(error => { console.error(error); process.exitCode = 1; });