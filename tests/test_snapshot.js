'use strict';
// Synthetic Hook integration. No Android preferences, chat history, weather or model calls.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const saved = new Map();
let level = 80, status = 3, writingFails = false;
let now = Date.UTC(2026, 0, 1, 12, 0);
const clock = Date.now;
Date.now = () => now;
const prefs = { getString: (k, v) => saved.get(k) ?? v, edit: () => ({ putString: (k, v) => ({ apply() {
  if (writingFails) throw new Error('test write failure'); saved.set(k, v);
} }) }) };
const ctx = { getSharedPreferences: () => prefs, registerReceiver: () => ({ getIntExtra: k => [0, level, 100, status][k] }) };
global.CryptoJS = { MD5: s => crypto.createHash('md5').update(s).digest('hex') };
const javaTypes = {
  'java.util.UUID': { randomUUID: crypto.randomUUID }, 'java.util.Date': Date,
  'java.util.Locale': { getDefault: () => 'test' }, 'java.util.TimeZone': { getDefault: () => ({ getID: () => 'UTC' }) },
  'java.text.SimpleDateFormat': class { constructor(f) { this.f = f; } format(d) { const iso = d.toISOString();
    if (this.f === 'HH:mm:ss') return iso.slice(11,19); if (this.f === 'EEEE') return 'weekday';
    return this.f === 'yyyy-MM-dd' ? iso.slice(0,10) : iso.slice(0,19);
  } }, 'android.content.IntentFilter': class {}, 'android.content.Intent': { ACTION_BATTERY_CHANGED: 'battery' },
  'android.os.BatteryManager': { EXTRA_LEVEL:1, EXTRA_SCALE:2, EXTRA_STATUS:3, BATTERY_STATUS_CHARGING:2, BATTERY_STATUS_FULL:5 },
};
const service = { setInputProcessingState() {} };
global.Java = { type: k => javaTypes[k], newInstance: () => ({}), getApplicationContext: () => ctx,
  com: { ai: { assistance: { operit: { api: { chat: { EnhancedAIService: { getChatInstance: () => service, getInstance: () => service } } } } } } } };
global.getChatId = global.getCallerCardId = () => '';
const hooks = {};
global.ToolPkg = { registerToolboxUiModule() {}, registerInputMenuTogglePlugin() {}, registerPromptInputHook: x => hooks.input = x.function,
  registerPromptFinalizeHook: x => hooks.finalize = x.function, registerChatMessageHook: x => hooks.receipt = x.function };
function reload() {
  for (const f of ['main', 'shared', 'snapshot']) delete require.cache[require.resolve('../dist/' + f)];
  require('../dist/main').registerToolPkg();
  return require('../dist/shared');
}
let shared = reload();
const A = 'abcdef-common-prefix-chat-A', B = 'abcdef-common-prefix-chat-B';
function send(chat = A, role = 'r1', temporary = false, text = '合成消息') {
  const name = temporary ? 'before_send_to_model' : 'before_process';
  return hooks[temporary ? 'finalize' : 'input']({ eventName: name, eventPayload: { chatId: chat, processedInput: text,
    metadata: { activePrompt: { type:'character_card', id:role, name:'角色' } } } });
}
const receipt = (content, chat = A, sender = 'user', timestamp = now, eventName = 'message_persisted') =>
  hooks.receipt({ eventName, eventPayload: { chatId: chat, sender, timestamp, content } });
const snap = s => { assert.equal(typeof s,'string'); assert.match(s,/【环境快照】/); assert.equal((s.match(/<attachment /g)||[]).length,1); return s; };
(async () => {
  shared.saveSettings({ masterEnabled:true, persistInjectedContent:true, injectTime:true, injectDate:true, injectBattery:true,
    injectDevice:false, injectLocation:false, injectWeather:false, injectCalendar:false, anniversariesEnabled:false,
    cycleEnabled:false, pregnancyEnabled:false });
  const first = snap(await send());
  const retry = snap(await send()); // same millisecond, no receipt (cancelled)
  assert.notEqual(first,retry);
  receipt(first,B); receipt(first,A,'ai'); receipt(first.replace('电量: 80%','电量: 79%')); receipt(first,A,'user',now,'submitted');
  snap(await send());
  receipt('<reply_to/> '+retry+' <workspace_attachment/>');
  assert.equal(await send(),null);
  shared = reload();
  now += 899000; level = 78; assert.equal(await send(),null);
  level = 76; assert.equal(await send(),null);
  level = 75; const battery = snap(await send()); receipt(battery);
  level = 79; assert.equal(await send(),null);
  status = 2; const charging = snap(await send()); receipt(charging,A,'user',++now);
  receipt(battery,A,'user',now-1); assert.equal(await send(),null);
  now += 1000; const nextBucket = snap(await send()); receipt(nextBucket); assert.equal(await send(),null);
  snap(await send(B)); const changedRole = snap(await send(A,'r2')); receipt(changedRole); assert.equal(await send(A,'r2'),null);
  snap(await send(A,'r1')); assert.equal(await send(A,'r2',false,changedRole),null);
  // With time disabled, the date (not the minute) drives a new snapshot.
  now++; shared.saveSettings({ injectTime:false }); receipt(snap(await send())); now += 3600000; assert.equal(await send(),null);
  now += 86400000; const day = snap(await send()); receipt(day); assert.equal(await send(),null);
  // A newer confirmed message must survive a delayed receipt for an older candidate.
  now++; level = 55; const older = snap(await send()); const oldAt = now;
  now++; level = 45; receipt(snap(await send())); receipt(older,A,'user',oldAt); assert.equal(await send(),null);
  const indexRecords = () => JSON.stringify([...saved].filter(([k]) => k.startsWith('snapshot1.')));
  for (const forbidden of ['合成消息','【当前时间】','【当前日期】','【当前电量】','<attachment']) assert(!indexRecords().includes(forbidden));
  const before = indexRecords(); shared.saveSettings({ persistInjectedContent:false });
  assert.equal(await send(),null); for (let i=0;i<2;i++) { const t = await send(A,'r1',true); assert(t.includes('【当前电量】')); assert(!t.includes('【环境快照】')); receipt(t); }
  assert.equal(indexRecords(),before);
  shared.saveSettings({ persistInjectedContent:true }); assert.equal(await send(A,'r1',true),null);
  assert(!(await send('')).includes('【环境快照】')); assert.equal(indexRecords(),before);
  saved.set('snapshot1.confirmed.'+A,'{broken'); writingFails=true; const fallback = await send();
  assert(fallback.includes('【当前电量】')); writingFails=false; const restored = snap(await send()); receipt(restored); assert.equal(await send(),null);
  shared.saveSettings({ masterEnabled:false }); assert.equal(await send(B),null);
  console.log('SNAPSHOT_RECEIPT_CANCEL_RELOAD_BUCKET_DAY_BATTERY_CHAT_ROLE_FALLBACK_FINALIZE_PASS');
})().finally(() => { Date.now=clock; }).catch(e => { console.error(e); process.exitCode=1; });
