'use strict';
// Controlled providers, no network, device, chat history or real plugin settings.
const assert = require('node:assert/strict');
const { bind, stored, callDependency } = require('./host');
global.ToolPkg = { callDependency, registerChatMessageHook() {} };
const shared = require('../dist/shared');
const main = require('../dist/main');
const role = { type:'character_card', id:'card-a', name:'甲' };
const ctx = bind(role, 'geo-chat');
const settings = { masterEnabled:true, persistInjectedContent:false, injectTime:false, injectDate:false,
  injectBattery:false, injectDevice:false, injectCalendar:false, anniversariesEnabled:false,
  injectLocation:true, injectWeather:true, locationMode:'manual', manualAddress:'地点甲',
  weatherProvider:'open-meteo', reverseGeocodingProvider:'nominatim',
  locationRefreshIntervalMinutes:10, weatherRefreshIntervalMinutes:5, injectionTimeoutSeconds:3 };
let now = Date.UTC(2026, 0, 1, 12, 0);
Date.now = () => now;
const tick = () => new Promise(resolve => setImmediate(resolve));
const response = data => ({ statusCode:200, content:JSON.stringify(data) });
const place = (name, latitude = 30.612345) => response({ results:[{ name, latitude, longitude:114.212345 }] });
const weather = temperature_2m => response({ current:{ temperature_2m, weather_code:1 } });
const send = (persist = false) => (persist ? main.onPromptInput : main.onPromptFinalize)({
  eventName: persist ? 'before_process' : 'before_send_to_model', eventPayload:{ ...ctx, processedInput:'消息' }
});
const ack = content => main.onMessagePersisted({eventName:'message_persisted',
  eventPayload:{chatId:ctx.chatId, sender:'user', content, timestamp:++now}});
const geo = [], forecasts = [], fixes = [], reverse = [];
global.Tools = {
  System:{ getLocation:() => new Promise(resolve => fixes.push(resolve)) },
  Net:{http:({url}) => new Promise((resolve, reject) => {
    const queue = url.includes('geocoding-api.') ? geo : url.includes('nominatim.') ? reverse : forecasts;
    queue.push({resolve, reject, url});
  })},
};
async function delayedRole() {
  for (const persist of [true, false]) {
    await shared.saveSettings({ ...settings, persistInjectedContent:persist, locationMode:'auto',
      injectTime:true, injectCalendar:true, countryCode:'JP' });
    let release;
    ToolPkg.callDependency = () => new Promise(resolve => { release = resolve; });
    try {
      const old = send(persist);
      await tick(); assert(release);
      await shared.saveSettings({ masterEnabled:false });
      if (persist) await shared.saveSettings({ masterEnabled:true }); // A → B → A
      release({kind:'card',participants:[role]});
      assert.equal(await old,null);
      await tick();
      assert.equal(fixes.length + geo.length + reverse.length + forecasts.length,0);
    } finally { ToolPkg.callDependency = callDependency; }
  }
  console.log('ASYNC_DISABLED_DURING_ROLE_LOOKUP_BOTH_HOOKS_PASS');
}
async function coldAndWarm() {
  await shared.saveSettings(settings);
  assert.equal(await send(), null, 'no empty attachment while collecting');
  assert.deepEqual(await Promise.all([send(), send()]), [null,null]);
  assert.equal(geo.length, 1); assert.equal(forecasts.length, 0);
  geo.shift().resolve(place('地点甲')); await tick();
  const partial = await send();
  assert.match(partial, /地址: 地点甲/); assert.doesNotMatch(partial, /【当前天气】/);
  assert.equal(forecasts.length, 1);
  forecasts.shift().resolve(weather(18)); await tick();
  const warm = await send();
  assert.match(warm, /温度: 18°C[\s\S]*地址: 地点甲/);
  assert.doesNotMatch(warm, /30\.612|114\.212|undefined|【环境快照】/);
  assert.equal(geo.length + forecasts.length, 0);
  now += 5 * 60000;
  assert.doesNotMatch(await send(), /当前天气/);
  assert.equal(geo.length, 0); assert.equal(forecasts.length, 1);
  forecasts.shift().reject(new Error('private-location')); await tick();
  assert.doesNotMatch(await send(), /private-location|当前天气|错误:|https:/);
  assert.equal(forecasts.length, 1, 'late failure must release the job');
  forecasts.shift().resolve(weather(22)); await tick();
  assert.match(await send(), /温度: 22°C/);
  now += 5 * 60000;
  assert.equal(await send(), null, 'address and weather both expired');
  geo.shift().resolve(place('地点甲')); await tick(); forecasts.shift().resolve(weather(20)); await tick();
  console.log('ASYNC_GEO_COLD_PARTIAL_WARM_EXPIRY_RETRY_PASS');
}
async function changedSettings() {
  await shared.saveSettings({manualAddress:'地点乙'});
  assert.equal(await send(),null);
  const old = geo.shift();
  await shared.saveSettings({manualAddress:'地点甲'});
  assert.equal(await send(),null);
  geo.shift().resolve(place('新地点甲')); await tick(); forecasts.shift().resolve(weather(21)); await tick();
  old.resolve(place('旧地点乙',31.2)); await tick();
  assert.equal(forecasts.length,0,'orphaned request may not start weather');
  assert.match(await send(), /温度: 21°C[\s\S]*地址: 新地点甲/);
  await shared.saveSettings({masterEnabled:false}); assert.equal(await send(),null);
  await shared.saveSettings({masterEnabled:true}); assert.equal(await send(),null);
  geo.shift().resolve(place('慢地址')); await tick(); const slow = forecasts.shift();
  const test = shared.buildEnvironmentPreview(await shared.loadSettings(),true,role);
  await tick(); assert.equal(geo.length,1,'manual test must bypass the pending job');
  geo.shift().resolve(place('强制刷新')); await tick(); forecasts.shift().resolve(weather(25));
  assert.match(await test,/温度: 25°C/);
  slow.resolve(weather(99)); await tick();
  assert.match(await send(), /温度: 25°C[\s\S]*地址: 强制刷新/);
  console.log('ASYNC_GEO_INVALIDATE_LATE_RESPONSE_FORCE_PREVIEW_PASS');
}
async function autoAndReceipts() {
  await shared.saveSettings({locationMode:'auto', persistInjectedContent:true, injectTime:true});
  const cold = await send(true);
  assert.match(cold,/【环境快照】[\s\S]*【当前时间】/); assert.doesNotMatch(cold,/当前位置|当前天气/);
  await ack(cold); assert.equal(await send(true),null);
  assert.equal(fixes.length,1);
  const fix = latitude => ({latitude, longitude:114.212345, accuracy:5, provider:'test'});
  fixes.shift()(fix(30.612345)); await tick();
  reverse.shift().resolve(response({address:{city:'原地'}})); await tick();
  forecasts.shift().resolve(weather(19)); await tick();
  const warm = await send(true);
  assert.match(warm,/温度: 19°C[\s\S]*地址: 原地/); await ack(warm);
  assert.equal(await send(true),null,'ready snapshot deduplicates after receipt');
  assert.equal(fixes.length,1,'one asynchronous fix in flight');
  fixes.shift()(fix(31.234567)); await tick();
  assert.equal(reverse.length,1);
  const moving = await send(true); assert.doesNotMatch(moving,/原地|19°C/); await ack(moving);
  reverse.shift().resolve(response({address:{city:'新地点'}})); await tick();
  assert.match(forecasts[0].url,/31\.234567/); forecasts.shift().resolve(weather(12)); await tick();
  const moved = await send(true);
  assert.match(moved,/温度: 12°C[\s\S]*地址: 新地点/); assert.doesNotMatch(moved,/原地|31\.234|114\.212/);
  await ack(moved); assert.doesNotMatch(JSON.stringify(stored.get('snapshots.entries')), /新地点|31\.234|114\.212/);
  await shared.saveSettings({injectWeather:false,injectLocation:false});
  fixes.shift()(fix(30.612345)); await tick();
  assert.equal(reverse.length + forecasts.length,0,'no network follow-up after disabling');
  console.log('ASYNC_GEO_MOVEMENT_RECEIPT_DEDUP_PASS');
}
async function timeoutAndDisable() {
  await shared.saveSettings({ ...settings, injectLocation:false, weatherProvider:'auto' });
  assert.equal(await send(),null);
  const late = geo.shift();
  // Simulate a suspended runtime: the provider resolves after the deadline but
  // before the overdue JS timeout callback has run.
  now += 4000;
  late.resolve(place('过期地址')); await tick();
  assert.equal(forecasts.length,0);
  assert.equal(await send(),null);
  assert.equal(geo.length,1,'expired coordinates cannot be cached');
  geo.shift().resolve(place('地点甲')); await tick();
  const original = forecasts.shift();
  await shared.saveSettings({injectWeather:false});
  original.reject(new Error('provider failed')); await tick();
  assert.equal(forecasts.length,0,'do not start a fallback after disabling weather');
  assert.equal(await send(),null);
  await shared.saveSettings({injectWeather:true});
  assert.equal(await send(),null);
  geo.shift().resolve(place('地点甲')); await tick();
  forecasts.shift().resolve(weather(24)); await tick();
  const onlyWeather = await send();
  assert.match(onlyWeather,/温度: 24°C/); assert.doesNotMatch(onlyWeather,/【当前位置】/);
  await shared.saveSettings({injectWeather:false,injectLocation:true});
  assert.equal(await send(),null);
  geo.shift().resolve(place('地点甲')); await tick();
  const onlyLocation = await send();
  assert.match(onlyLocation,/地址: 地点甲/); assert.doesNotMatch(onlyLocation,/【当前天气】/);
  assert.equal(forecasts.length,0);
  console.log('ASYNC_GEO_LATE_TIMEOUT_DISABLE_FALLBACK_FLAGS_PASS');
}
async function suspendedJob() {
  await shared.saveSettings({ ...settings, manualAddress:'暂停后重试' });
  assert.equal(await send(), null);
  const late = geo.shift();
  now += 4000;
  assert.equal(await send(), null);
  assert.equal(geo.length,1,'a suspended timer must not leave a permanent pending entry');
  late.resolve(place('迟到的地址')); await tick();
  assert.equal(forecasts.length,0);
  assert.equal(await send(),null);
  assert.equal(geo.length,1,'old cleanup must not unlock the replacement');
  const preview = shared.buildEnvironmentPreview(await shared.loadSettings(),false,role);
  await tick(); assert.equal(geo.length,1,'ordinary preview joins an active request');
  geo.shift().resolve(place('恢复后地点')); await tick(); forecasts.shift().resolve(weather(14));
  assert.match(await preview,/温度: 14°C/);
  assert.match(await send(),/地址: 恢复后地点/);
  assert.equal(geo.length + forecasts.length + fixes.length + reverse.length,0);
  console.log('ASYNC_GEO_SUSPEND_RECOVERY_JOIN_PREVIEW_PASS');
}
(async () => {
  await delayedRole(); await coldAndWarm(); await changedSettings(); await autoAndReceipts(); await timeoutAndDisable(); await suspendedJob();
})().catch(e => {console.error(e);process.exitCode=1;});
