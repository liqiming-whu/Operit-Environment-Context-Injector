'use strict';
// No external I/O. Leave real timers in place to exercise composed deadlines.
const assert = require('node:assert/strict');
const { bind, callDependency, stored } = require('./host');
global.ToolPkg = { callDependency, registerChatMessageHook() {} };
const main = require('../dist/main');
const shared = require('../dist/shared');
const {use, flush} = PluginConfig;
// Preserve elapsed time while keeping this test away from a 15-minute boundary.
const realNow = Date.now, start = realNow();
Date.now = () => Date.UTC(2026,11,23,12,1) + realNow() - start;
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const tick = () => new Promise(resolve=>setImmediate(resolve));
function gate() {
  let release;
  const promise = new Promise(resolve=>{release=resolve;});
  return {promise,release};
}
async function bounded(promise, ms=700) {
  let timeout;
  try {
    return await Promise.race([promise,new Promise((_,reject)=>{
      timeout = setTimeout(()=>reject(new Error('operation exceeded '+ms+' ms')),ms);
    })]);
  } finally { clearTimeout(timeout); }
}
const menu = () => main.onInputMenuToggle({eventPayload:{action:'create'}});
const send = (chatId,persist=true) => (persist ? main.onPromptInput : main.onPromptFinalize)({
  eventName:persist ? 'before_process' : 'before_send_to_model',
  eventPayload:{...bind({id:'card-a',name:'甲'},chatId),processedInput:'消息'},
});
const ack = (chatId,content) => main.onMessagePersisted({eventName:'message_persisted',
  eventPayload:{sender:'user',timestamp:Date.now(),chatId,content}});
const state = () => JSON.parse(stored.get('environment.settings'));

async function settingsStall() {
  const hold = gate(); let writes = 0;
  PluginConfig.flush = async cfg => { writes++; await hold.promise; return flush(cfg); };
  try {
    const saving = shared.saveSettings({ userName:'first' });
    await tick();
    const queued = shared.saveSettings({ userName:'late' });
    await bounded(Promise.all([assert.rejects(saving),assert.rejects(queued)]),3000);
    assert.deepEqual(await bounded(menu()),[]);
    await bounded(assert.rejects(shared.saveSettings({userName:'no race'})));
    assert.equal(await bounded(send('stalled')),null);
    assert.equal(writes,1);
  } finally { PluginConfig.flush = flush; hold.release(); await tick(); }
  assert.equal(state().userName,'first');
  assert.equal((await menu())[0].isChecked,true);
  await shared.saveSettings({userName:'next'});
  assert.equal(state().userName,'next');
  console.log('STORAGE_SETTINGS_TIMEOUT_MENU_LATE_FLUSH_NO_QUEUED_WRITE_PASS');
}

async function indexStall() {
  // A late read must never overwrite an unrelated chat after a timeout.
  const read = gate();
  PluginConfig.use = async (name,defaults) => {
    const value = await use(name,defaults);
    if (name === 'snapshots') await read.promise;
    return value;
  };
  try {
    assert.match(await bounded(send('A'),3000),/环境快照/);
    PluginConfig.use = use;
    await tick();
    const b = await bounded(send('B'));
    assert.match(b,/环境快照/);
    await bounded(ack('B',b));
    assert.equal(await bounded(send('B')),null);
  } finally { PluginConfig.use = use; read.release(); await tick(); }
  assert.deepEqual(stored.get('snapshots.entries').map(e=>e.chat),['B']);

  const write = gate(); let writes = 0;
  PluginConfig.flush = async cfg => {
    if (cfg.entries) { writes++; await write.promise; }
    return flush(cfg);
  };
  try {
    assert.match(await bounded(send('C'),3000),/环境快照/);
    assert.match(await bounded(send('D')),/环境快照/);
    assert.equal(writes,1);
    assert.equal((await bounded(menu()))[0].isChecked,true);
  } finally { PluginConfig.flush = flush; write.release(); await tick(); }
  const d = await bounded(send('D'));
  await ack('D',d);
  assert.equal(await send('D'),null);
  assert.equal(await send('B'),null);
  console.log('STORAGE_INDEX_HUNG_READ_AND_FLUSH_CROSS_CHAT_RECOVERY_PASS');
}

async function combinedBudget() {
  await shared.saveSettings({injectBattery:true,persistInjectedContent:false,injectionTimeoutSeconds:60});
  ToolPkg.callDependency = async (...args) => { await delay(1500); return callDependency(...args); };
  global.Tools = {System:{getDeviceInfo:()=>new Promise(()=>{})}};
  try {
    const text = await bounded(send('budget',false),3300);
    assert.match(text,/当前时间/);
    assert.match(text,/电池状态不可用/);
  } finally { ToolPkg.callDependency = callDependency; }
  console.log('DEFAULT_HOST_BUDGET_INCLUDES_ROLE_AND_DEVICE_PASS');
}
(async()=>{
  await shared.saveSettings({ masterEnabled:true,injectTime:true,injectDate:false,injectBattery:false,
    injectLocation:false,injectWeather:false,injectCalendar:false,injectDevice:false });
  await settingsStall();
  await indexStall();
  await combinedBudget();
})().catch(e=>{console.error(e);process.exitCode=1;});
