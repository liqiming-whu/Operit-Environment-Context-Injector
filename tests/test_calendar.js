'use strict';
const assert = require('node:assert/strict');
const { bind, callDependency } = require('./host');
global.ToolPkg = { callDependency, registerChatMessageHook() {} };
const { getCalendarContext } = require('../dist/calendar');
const shared = require('../dist/shared');
const main = require('../dist/main');
process.env.TZ = 'Asia/Shanghai';
let now = Date.UTC(2026, 11, 23, 1);
Date.now = () => now;
const tick = () => new Promise(resolve => setImmediate(resolve));
const role = { type:'character_card', id:'card-a', name:'甲' };
const ctx = bind(role);
const calls = [];
global.Tools = { Net:{ http:({url}) => new Promise((resolve, reject) => {
  const [,year,region] = url.match(/\/PublicHolidays\/(\d{4})\/([A-Z]{2})$/);
  calls.push({year,region,reject,reply: list => resolve({statusCode:200,content:JSON.stringify(list)})});
}) } };
const send = persist => (persist ? main.onPromptInput : main.onPromptFinalize)({
  eventName:persist ? 'before_process':'before_send_to_model',eventPayload:{...ctx,processedInput:'消息'}
});
const confirm = content => main.onMessagePersisted({eventName:'message_persisted',
  eventPayload:{sender:'user',chatId:ctx.chatId,timestamp:++now,content}});
async function immediate(promise) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('send waited for calendar')),800);
    })]);
  } finally { clearTimeout(timer); }
}

async function china() {
  // 国办发明电〔2026〕10号, https://www.forestry.gov.cn/lyj/1/szxx/20261105/695102.html
  const periods = [[1,1,3,'元旦'],[2,5,13,'春节'],[4,3,5,'清明'],[5,1,5,'劳动节'],
    [6,9,9,'端午'],[9,15,15,'中秋'],[10,1,7,'国庆']];
  const working = new Set(['01-31','02-14','05-08','09-26','10-09']);
  const local = day => getCalendarContext(day,'CN',()=>assert.fail('CN must be offline'));
  for (let i=0; i<365; ++i) {
    const date = new Date(Date.UTC(2027,0,1+i));
    const day = date.toISOString().slice(0,10);
    const entry = await local(day);
    const period = periods.find(([month,first,last])=>month === date.getUTCMonth()+1 &&
      date.getUTCDate()>=first && date.getUTCDate()<=last);
    const ordinary = [0,6].includes(date.getUTCDay()) ? '周末' : '工作日';
    assert.equal(entry.dayType,period ? '节假日' : working.has(day.slice(5)) ? '调休工作日' : ordinary,day);
    if (period) assert(entry.holidayName.startsWith(period[3]), day);
  }
  assert.match((await local('2027-02-06')).lunarDate,/正月初一/);
  const future = await local('2035-01-01');
  assert.match(future.dayType,/尚未收录/);
  assert(future.lunarDate && !future.isWorkday && !future.isHoliday);
  assert.deepEqual((await local('2026-12-23')).nextHoliday,{date:'2027-01-01',name:'元旦',daysUntil:9});
  console.log('CN_2027_FULL_YEAR_OFFLINE_HOLIDAYS_AND_WORKDAYS_PASS');
}

async function international() {
  await shared.saveSettings({masterEnabled:true, injectCalendar:true, countryCode:'JP',injectWeather:false,
    injectLocation:false,injectTime:true,injectDate:false,injectBattery:false,injectDevice:false,
    injectionTimeoutSeconds:10,persistInjectedContent:true});
  const cold = await immediate(send(true));
  assert.match(cold,/当前时间/); assert.doesNotMatch(cold,/日历/); await confirm(cold);
  assert.equal(await immediate(send(true)),null);
  assert.deepEqual(calls.map(c=>[c.year,c.region]),[['2026','JP'],['2027','JP']]);
  const [current,next] = calls.splice(0);
  current.reply([{date:'2026-12-23',name:'Current'}]); await tick();
  const partial = await immediate(send(true));
  assert.match(partial,/今日节假日: Current/); assert.doesNotMatch(partial,/下个节假日/);
  await confirm(partial);
  next.reply([{date:'2027-01-01',localName:'Next'}]); await tick();
  const warm = await immediate(send(true));
  assert.match(warm,/下个节假日: Next 2027-01-01（还有9天）/); await confirm(warm);
  assert.equal(await immediate(send(true)),null);
  assert.equal(calls.length,0);

  now += 12*3600000+100;
  await shared.saveSettings({persistInjectedContent:false,injectTime:false});
  assert.equal(await immediate(send(false)),null);
  assert.equal(await immediate(send(false)),null);
  assert.equal(calls.length,2);
  const [expired,expiredNext] = calls.splice(0);
  await shared.saveSettings({countryCode:'US'});
  assert.equal(await immediate(send(false)),null);
  expired.reply([{date:'2026-12-23',name:'Wrong region'}]); expiredNext.reply([]); await tick();
  const [us,usNext] = calls.splice(0);
  assert.equal(us.region,'US');
  const preview = main.previewRole(false,role);
  await tick(); assert.equal(calls.length,0);
  us.reply([{date:'2026-12-25',localName:'Winter'}]); usNext.reject(new Error('unavailable'));
  assert.match((await preview).content,/Winter/);
  const refreshed = main.previewRole(true,role); await tick();
  assert.equal(calls.length,2);
  calls.shift().reply([{date:'2026-12-25',localName:'Changed'}]); calls.shift().reply([]);
  assert.match((await refreshed).content,/Changed/);
  const temporary = await immediate(send(false));
  assert.match(temporary,/Changed/); assert.doesNotMatch(temporary,/Wrong region|Winter/);

  await shared.saveSettings({countryCode:'JP'});
  assert.equal(await immediate(send(false)),null);
  now += 11000; // Android may resume after a deadline, before JS timers run.
  assert.equal(await immediate(send(false)),null);
  assert.equal(calls.length,4);
  const [late,lateNext,retry,retryNext] = calls.splice(0);
  late.reply([{date:'2026-12-23',name:'Late'}]); lateNext.reply([]); await tick();
  assert.equal(await immediate(send(false)),null);
  retry.reject(new Error('failure')); retryNext.reply([]); await tick();
  assert.equal(await immediate(send(false)),null);
  assert.equal(calls.length,1);
  calls.shift().reply([{date:'2026-12-23',name:'Recovered'}]); await tick();
  assert.match(await immediate(send(false)),/Recovered/);
  console.log('NAGER_NONBLOCKING_BOTH_HOOKS_JOIN_RETRY_EXPIRY_PREVIEW_PASS');
}
(async()=>{await china();await international();})().catch(e=>{console.error(e);process.exitCode=1;});
