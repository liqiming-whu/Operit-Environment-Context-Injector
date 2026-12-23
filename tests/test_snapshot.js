'use strict';
// Synthetic Hook integration. No Android preferences, chat history, weather or model calls.
const assert = require('node:assert/strict');
const { stored: saved, io, bind, callDependency } = require('./host');
let level = 80, status = 3, writingFails = false;
let now = Date.UTC(2026, 0, 1, 12, 0);
const clock = Date.now;
Date.now = () => now;
const write = io.write;
io.write = (k, v) => {
  if (writingFails) throw new Error('test write failure');
  write(k, v);
};
global.Tools = { System: { getDeviceInfo: async () => ({ batteryLevel: level, batteryCharging: status === 2 }) } };
const hooks = {};
global.ToolPkg = { callDependency, registerToolboxUiModule() {}, registerUiRoute() {}, registerNavigationEntry() {}, registerInputMenuTogglePlugin() {}, registerPromptInputHook: x => hooks.input = x.function,
  registerPromptFinalizeHook: x => hooks.finalize = x.function, registerChatMessageHook: x => hooks.receipt = x.function };
function reload() {
  for (const f of ['main', 'shared', 'snapshot']) delete require.cache[require.resolve('../dist/' + f)];
  require('../dist/main').registerToolPkg();
  return require('../dist/shared');
}
// Isolate the old queue at snapshot module initialization, not the settings queue.
// The fault matches both archived builds' symptoms, not a claim about the real host.
async function droppedDispatch() {
  const host = require('../dist/host');
  const queue = host.serialQueue;
  const mod = require.resolve('../dist/snapshot');
  const cached = require.cache[mod];
  let isolated;
  try {
    delete require.cache[mod];
    host.serialQueue = () => async () => undefined;
    isolated = require(mod);
  } finally { host.serialQueue = queue; require.cache[mod] = cached; }
  const id = n => isolated.SNAPSHOT_PREFIX + String(n).padStart(32, '0');
  const tag = n => `<attachment id="${id(n)}">synthetic</attachment>`;
  const prepare = n => isolated.prepareSnapshot('queue-test', 'scope', 'synthetic', now, 'day', id(n), tag(n));
  const ack = n => isolated.acknowledgeSnapshot('queue-test', tag(n), now);
  try {
    // Both operations start before either read resolves. Neither can lose the other's write.
    assert.deepEqual(await Promise.all([prepare(1), prepare(2)]), ['pending', 'pending']);
    const entry = () => saved.get('snapshots.entries')[0];
    assert.deepEqual(entry().pending.map(c => c.sequence), [1, 2]);
    assert(!entry().confirmed);
    assert.deepEqual(await Promise.all([ack(2), ack(2), ack(1)]), [true, false, false]);
    assert.equal(entry().confirmed.id, id(2));
    assert.equal(await prepare(3), 'unchanged');
    console.log('SNAPSHOT_DISPATCH_CONCURRENT_DOUBLE_RECEIPT_PASS');
  } finally { saved.delete('snapshots.entries'); }
}
let shared = reload();
const A = 'abcdef-common-prefix-chat-A', B = 'abcdef-common-prefix-chat-B';
function send(chat = A, role = 'r1', temporary = false, text = '合成消息') {
  const name = temporary ? 'before_send_to_model' : 'before_process';
  return hooks[temporary ? 'finalize' : 'input']({ eventName: name, eventPayload: { chatId: chat, processedInput: text,
    ...bind({ id: role, name: '角色' }, chat) } });
}
const receipt = (content, chat = A, sender = 'user', timestamp = now, eventName = 'message_persisted') =>
  hooks.receipt({ eventName, eventPayload: { chatId: chat, sender, timestamp, content } });
const snap = s => { assert.equal(typeof s,'string'); assert.match(s,/【环境快照】/); assert.equal((s.match(/<attachment /g)||[]).length,1); return s; };
(async () => {
  await shared.saveSettings({ masterEnabled:true, persistInjectedContent:true, injectTime:true, injectDate:true, injectBattery:true,
    injectDevice:false, injectLocation:false, injectWeather:false, injectCalendar:false, anniversariesEnabled:false,
    cycleEnabled:false, pregnancyEnabled:false });
  // Reproduce the on-device symptom with a missing async result. The real
  // trigger is not assumed: also cover wrong types, a thrown error and no ID.
  const snapshot = require('../dist/snapshot');
  const original = snapshot.prepareSnapshot;
  const message = '本轮输入 <attachment id="character_memory_recall">synthetic</attachment>';
  const checkFallback = async () => {
    const text = await send(A, 'r1', false, message);
    assert.equal(typeof text, 'string');
    assert(text.startsWith(message + ' <attachment id="environment_context_bundle_'), 'never append undefined');
    assert(text.endsWith('</attachment>') && text.includes('【当前电量】') && !text.includes('undefined'));
    assert.equal((text.match(/<attachment /g) || []).length, 2);
    assert(!saved.has('snapshots.entries'), 'a fallback is not a confirmed baseline');
  };
  try {
    for (const invalid of [undefined, 'undefined', null, '', false, {}]) {
      snapshot.prepareSnapshot = async () => invalid;
      await checkFallback();
    }
    snapshot.prepareSnapshot = async () => { throw new Error('index error'); };
    await checkFallback();
  } finally { snapshot.prepareSnapshot = original; }
  const api = global.CryptoJS;
  try {
    global.CryptoJS = undefined;
    await checkFallback();
  } finally { global.CryptoJS = api; }
  console.log('SNAPSHOT_MISSING_RESULT_PRESERVE_HOST_ATTACHMENT_PASS');
  await droppedDispatch();
  // Only fixed stage codes, never exception payloads or IDs, may reach logs.
  const originalUse = PluginConfig.use, md5 = api.MD5;
  const warn = console.warn, verbose = console.verbose;
  const logs = [];
  const secret = 'private-marker';
  const fail = () => { throw new TypeError(secret); };
  const intercept = handler => async (name, defaults) => {
    const cfg = await originalUse(name, defaults);
    return name === 'snapshots' ? handler(cfg) : cfg;
  };
  const checkStage = async stage => {
    logs.length = 0;
    await checkFallback();
    assert(logs.some(l => l.includes('stage=' + stage + ' ')), JSON.stringify(logs));
    assert(!logs.join(' ').includes(secret));
  };
  try {
    console.warn = text => logs.push(text);
    console.verbose = (_, text) => logs.push(text);
    api.MD5 = fail;
    await checkStage('state.md5');
    api.MD5 = () => ({ toString: () => secret });
    await checkStage('state.format');
    api.MD5 = text => text.startsWith('<attachment') ? fail() : md5(text);
    await checkStage('tag.md5');
    api.MD5 = text => text.startsWith('<attachment') ? { toString: () => secret } : md5(text);
    await checkStage('tag.format');
    assert(!logs.some(l => l.includes('snapshot tx ')), 'bad attachment digest must stop before the transaction');
    api.MD5 = md5;
    const txLog = () => logs.filter(l => l.startsWith('environment: snapshot tx '))
      .map(l => l.slice('environment: snapshot tx '.length));
    PluginConfig.use = intercept(fail);
    await checkStage('config.open');
    assert.deepEqual(txLog(), ['prepare call', 'prepare enter'], 'open failed inside the transaction');
    PluginConfig.use = intercept(() => ({ get entries() { return fail(); } }));
    await checkStage('config.read');
    PluginConfig.use = intercept(cfg => Object.freeze(cfg));
    await checkStage('config.assign');
    PluginConfig.use = originalUse;
    writingFails = true;
    await checkStage('config.flush');
    writingFails = false;
    // Wait budget expires while a read is outstanding. No stale confirmation,
    // no second writer racing the unfinished operation and no lost attachment.
    let resume;
    const waiting = new Promise(resolve => { resume = resolve; });
    PluginConfig.use = intercept(async cfg => { await waiting; return cfg; });
    const partial = await shared.appendEnvironmentToMessage(message, undefined, await shared.loadSettings(), A, now + 90);
    assert(partial.includes('【环境快照】') && partial.startsWith(message));
    assert(logs.some(l => l.includes('stage=config.open ')));
    assert(!saved.has('snapshots.entries'));
    PluginConfig.use = originalUse;
    const confirming = receipt(partial);
    resume(); await confirming;
    assert(logs.includes('environment: snapshot confirmed'));
    await receipt(partial);
    assert(logs.some(l => l.includes('stage=receipt.duplicate')));
    saved.delete('snapshots.entries');
    logs.length = 0;
    const t = snap(await send());
    assert.deepEqual(txLog(), ['prepare call', 'prepare enter', 'prepare return ok']);
    await receipt(t.replace('电量: 80%', '电量: 79%'));
    assert(logs.some(l => l.includes('stage=receipt.tag-mismatch')));
    api.MD5 = fail;
    await receipt(t);
    assert(logs.some(l => l.includes('stage=receipt.md5 kind=TypeError')));
    api.MD5 = md5;
    writingFails = true; await receipt(t); writingFails = false;
    assert(!saved.get('snapshots.entries')[0].confirmed);
    const beforeSuccess = txLog().length;
    await receipt(t);
    assert.equal(await send(), null);
    assert.deepEqual(txLog().slice(beforeSuccess), ['receipt call', 'receipt enter', 'receipt return ok',
      'prepare call', 'prepare enter', 'prepare return ok']);
    // Simulate a missing invocation, an interrupted body, or a replaced result.
    // A bare status, even a plausible one, is not evidence of a completed operation.
    for (const [side, value] of [['prepare', 'unchanged'], ['receipt', 'confirmed']]) {
      const trace = new snapshot.SnapshotTrace();
      trace.beginTransaction(side);
      assert.throws(() => trace.verifyReturn(value));
      assert.equal(trace.stage, 'tx.not-entered');
      trace.beginTransaction(side);
      trace.enterTransaction();
      assert.throws(() => trace.verifyReturn(value));
      assert.equal(trace.stage, 'tx.incomplete');
      trace.beginTransaction(side);
      trace.enterTransaction();
      trace.completeTransaction(side === 'prepare' ? 'pending' : 'ignored');
      assert.throws(() => trace.verifyReturn(value));
      assert.equal(trace.stage, 'tx.mismatch');
    }
    console.log('SNAPSHOT_CALL_ENTRY_RETURN_GUARD_PASS');
    for (const value of [secret, A, '合成消息', '<attachment', '【当前电量】']) assert(!logs.join(' ').includes(value));
    console.log('SNAPSHOT_DIAGNOSTIC_REDACTION_TIMEOUT_ORDER_ROLLBACK_PASS');
  } finally {
    PluginConfig.use = originalUse; api.MD5 = md5; writingFails = false;
    console.warn = warn; console.verbose = verbose; saved.delete('snapshots.entries');
  }
  // Synthetic A -> B -> A. The first return to A may itself be cancelled.
  const race = 'snapshot-race';
  const atLevel = async value => { level = value; return send(race); };
  const confirm = (text, offset) => receipt(text, race, 'user', now + offset);
  await confirm(snap(await atLevel(80)), 0);
  assert.equal(await atLevel(80), null);
  const pendingB = snap(await atLevel(70));
  const backA = await atLevel(80);
  assert.ok(backA, 'A must be injected while B awaits persistence');
  snap(backA);
  const retryA = snap(await atLevel(80)); // B still matters behind an unconfirmed A
  assert.notEqual(backA, retryA);
  await confirm(pendingB, 1);
  await confirm(retryA, 2);
  await confirm(retryA, 2);
  assert.equal(await atLevel(80), null);

  // A cancelled B must stop forcing injection after a newer A is confirmed.
  const lateB = snap(await atLevel(70));
  const latestA = snap(await atLevel(80));
  await confirm(latestA, 4);
  assert.equal(await atLevel(80), null);
  await confirm(lateB, 3);
  assert.equal(await atLevel(80), null);
  // Keep older tokens eligible if the host actually persists them later.
  const slowB = snap(await atLevel(70));
  await confirm(snap(await atLevel(80)), 5);
  await confirm(slowB, 6);
  assert.equal(await atLevel(70), null);
  await confirm(snap(await atLevel(80)), 7);
  assert.equal(await atLevel(80), null);
  console.log('SNAPSHOT_ABA_CANCEL_RETRY_RECEIPT_ORDER_PASS');

  // An unindexed fallback can still land in history. Persist invalidation on
  // receipt; do not let an old A or a delayed pre-failure token suppress new A.
  const recovery = 'snapshot-recovery';
  level = 80;
  await receipt(snap(await send(recovery)), recovery);
  level = 60;
  const preFailure = snap(await send(recovery));
  level = 70;
  writingFails = true;
  const fallbackB = snap(await send(recovery));
  writingFails = false;
  await receipt(fallbackB, recovery, 'user', now + 1);
  shared = reload();
  await receipt(preFailure, recovery, 'user', now);
  level = 80;
  snap(await send(recovery));
  const recovered = snap(await send(recovery));
  await receipt(recovered, recovery, 'user', now + 2);
  assert.equal(await send(recovery), null);
  assert.equal(await send(race), null, 'other chats remain deduplicated');
  level = 70;
  writingFails = true;
  snap(await send(recovery)); // No callback: force the next candidate anyway.
  writingFails = false;
  level = 80;
  const newA = snap(await send(recovery));
  await receipt(newA, recovery, 'user', now + 3);
  assert.equal(await send(recovery), null);
  console.log('SNAPSHOT_FAILED_PREPARE_REBASE_AND_RESTART_PASS');

  // An ordinary attachment has no token. Even without a receipt, restart
  // must not resurrect A once the unindexed B may be in the conversation.
  const noToken = 'no-token';
  level = 80;
  await receipt(snap(await send(noToken)), noToken);
  level = 65;
  const outstanding = snap(await send(noToken));
  level = 70;
  const random = api.binary.randomHex;
  try {
    api.binary.randomHex = () => { throw new Error('no token'); };
    const plain = snap(await send(noToken));
    assert.match(plain,/70%/);
    assert.doesNotMatch(plain,/snapshot1_/);
  } finally { api.binary.randomHex = random; }
  const cleared = saved.get('snapshots.entries').find(e => e.chat === noToken);
  assert(!cleared?.confirmed && !cleared?.pending.length);
  shared = reload();
  await receipt(outstanding, noToken, 'user', now+1);
  level = 80;
  const replacement = snap(await send(noToken));
  await receipt(replacement, noToken, 'user', now+2);
  assert.equal(await send(noToken), null);
  assert.equal(await send(race), null);
  console.log('SNAPSHOT_RANDOM_ID_FAILURE_DURABLE_INVALIDATION_PASS');

  const first = snap(await send());
  const retry = snap(await send()); // same millisecond, no receipt (cancelled)
  assert.notEqual(first,retry);
  await receipt(first,B); await receipt(first,A,'ai'); await receipt(first.replace('电量: 80%','电量: 79%')); await receipt(first,A,'user',now,'submitted');
  snap(await send());
  await receipt('<reply_to/> '+retry+' <workspace_attachment/>');
  assert.equal(await send(),null);
  shared = reload();
  now += 899000; level = 78; assert.equal(await send(),null);
  level = 76; assert.equal(await send(),null);
  level = 75; const battery = snap(await send()); await receipt(battery);
  level = 79; assert.equal(await send(),null);
  status = 2; const charging = snap(await send()); await receipt(charging,A,'user',++now);
  await receipt(battery,A,'user',now-1); assert.equal(await send(),null);
  now += 1000; const nextBucket = snap(await send()); await receipt(nextBucket); assert.equal(await send(),null);
  snap(await send(B)); const changedRole = snap(await send(A,'r2')); await receipt(changedRole); assert.equal(await send(A,'r2'),null);
  snap(await send(A,'r1')); assert.equal(await send(A,'r2',false,changedRole),null);
  // With time disabled, the date (not the minute) drives a new snapshot.
  now++; await shared.saveSettings({ injectTime:false }); await receipt(snap(await send())); now += 3600000; assert.equal(await send(),null);
  now += 86400000; const day = snap(await send()); await receipt(day); assert.equal(await send(),null);
  // A newer confirmed message must survive a delayed receipt for an older candidate.
  now++; level = 55; const older = snap(await send()); const oldAt = now;
  now++; level = 45; await receipt(snap(await send())); await receipt(older,A,'user',oldAt); assert.equal(await send(),null);
  const indexRecords = () => JSON.stringify([...saved].filter(([k]) => k.startsWith('snapshots.')));
  for (const forbidden of ['合成消息','【当前时间】','【当前日期】','【当前电量】','<attachment']) assert(!indexRecords().includes(forbidden));
  const before = indexRecords(); await shared.saveSettings({ persistInjectedContent:false });
  assert.equal(await send(),null); for (let i=0;i<2;i++) { const t = await send(A,'r1',true); assert(t.includes('【当前电量】')); assert(!t.includes('【环境快照】')); await receipt(t); }
  assert.equal(indexRecords(),before);
  await shared.saveSettings({ persistInjectedContent:true }); assert.equal(await send(A,'r1',true),null);
  assert(!(await send('')).includes('【环境快照】')); assert.equal(indexRecords(),before);
  saved.set('snapshots.entries','{broken'); writingFails=true; const fallback = await send();
  assert(fallback.includes('【当前电量】')); writingFails=false; const restored = snap(await send()); await receipt(restored); assert.equal(await send(),null);
  await shared.saveSettings({ masterEnabled:false }); assert.equal(await send(B),null);
  console.log('SNAPSHOT_RECEIPT_CANCEL_RELOAD_BUCKET_DAY_BATTERY_CHAT_ROLE_FALLBACK_FINALIZE_PASS');
})().finally(() => { Date.now=clock; }).catch(e => { console.error(e); process.exitCode=1; });
