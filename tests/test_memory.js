'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const db = new Map(), calls = [];
let results = [], queryError = false, lateQuery, pendingWriteFails = false;
global.CryptoJS = { MD5: s => crypto.createHash('md5').update(s).digest('hex') };
const prefs = { getString: (k,f)=>db.get(k) ?? f, edit: ()=>({putString: (k,v)=>({apply:()=>{
  if (pendingWriteFails && k.startsWith('recall1.pending.')) throw Error('synthetic write failure'); db.set(k,v);
}})}) };
const context = {getSharedPreferences:()=>prefs};
const service = {getInstance:()=>({setInputProcessingState(){}}),getChatInstance:()=>({setInputProcessingState(){}})};
global.Java = { com:{ai:{assistance:{operit:{api:{chat:{EnhancedAIService:service}}}}}}, getApplicationContext:()=>context,newInstance:()=>({}),type:k=>({
  'java.util.Date':Date,'java.util.Locale':{getDefault:()=>''},'java.util.UUID':{randomUUID:crypto.randomUUID},
  'java.text.SimpleDateFormat':class { format(){return '2000-01-01';} }
})[k] };
global.getChatId = global.getCallerCardId = ()=>'';
global.ToolPkg = {registerChatMessageHook(){}};
global.toolCall = async (name,args)=>{assert.equal(name,'query_memory');calls.push(args);if(queryError)throw Error('fake error');if(lateQuery)return lateQuery;return {memories:results};};
const shared = require('../dist/shared'), memory = require('../dist/related-memory'), main = require('../dist/main');
const base={masterEnabled:true,injectTime:false,injectDate:true,injectWeather:false,injectLocation:false,injectBattery:false,injectDevice:false,injectCalendar:false,anniversariesEnabled:false,pregnancyEnabled:false,cycleEnabled:false};
const A='abcdef-111',B='abcdef-222',r1={type:'character_card',id:'card-1',name:'same'},r2={...r1,id:'card-2'};
const row=(t,c)=>({title:t,content:c,source:'synthetic',createdAt:'2000-01-01 00:00'});
function send(chat=A,role=r1,raw='关键词',temp=false,processed='当前消息') {
 const stage=temp?'before_send_to_model':'before_process';return main[temp?'onPromptFinalize':'onPromptInput']({eventName:stage,eventPayload:{chatId:chat,rawInput:raw,processedInput:processed,metadata:{activePrompt:role}}});
}
function ack(content, chat=A, sender='user') {main.onMessagePersisted({eventName:'message_persisted',eventPayload:{chatId:chat,sender,timestamp:Date.now(),content}});}
const memo=s=>assert.match(s,/【相关记忆】/), env=s=>assert.match(s,/【环境快照】/);
(async()=>{
 const q=memory.currentQuery; assert.equal(q('甲<reply_to>隐私</reply_to><attachment a="x>y"><nested/>秘密</attachment><workspace_attachment>路径</workspace_attachment>[From somebody]乙'), '甲 乙');
 assert.equal(q('x<!--private--> ![图](file:///secret) <![CDATA[hidden]]> y'),'x 图 y');assert.equal(q('<attachment>only'),'');assert.equal(q('hello<tool_result>bad</tool_result> | world'), 'hello world');assert.equal(q('* | **'),'');assert.equal(q('前<attachment bad="'),'前');assert.equal(q('v'.repeat(400)).length,320);
 shared.saveSettings(base);assert.equal(shared.loadSettings().relatedMemoryEnabled,false);
 const m0=await send();env(m0);assert.match(m0,/15 分钟/);assert.equal(calls.length,0);ack(m0);
 shared.saveSettings({relatedMemoryEnabled:true});assert.equal(await send(),null);assert.equal(calls.length,1);
 results=[row('记忆一','<tag> & 合成片段'),row('记忆一','<tag> & 合成片段')];
 const first=await send(A,r1,'问题 | 一 <workspace_attachment>不检索</workspace_attachment>',false,'处理后的文本含有额外内容');memo(first);assert(!first.includes('【环境快照】'));
 assert.deepEqual(calls.at(-1),{query:'问题 一',caller_card_id:r1.id,limit:3});assert(first.includes('&lt;tag&gt; &amp;'));assert.equal(first.split('记忆一').length,2);
 const retry=await send();memo(retry);assert.notEqual(first,retry);ack(first,B);ack(first,A,'ai');ack(first.replace('记忆一','被修改'));memo(await send());
 ack('before '+retry+' <workspace_attachment/>');assert.equal(await send(),null);
 results=[row('记忆一','相同记录换排序'),{...row('文档','第一个片段'),chunkIndices:[1,0]}];
 const some=await send();memo(some);assert(!some.includes('记忆一'));ack(some);results[1].chunkIndices=[0,1];assert.equal(await send(),null);
 results[1].chunkIndices=[2];memo(await send());
 const both=await send(B);env(both);memo(both);assert(both.indexOf('【环境快照】')<both.indexOf('【相关记忆】'));ack(both,B);assert.equal(await send(B),null);
 const newRole=await send(A,r2);env(newRole);memo(newRole);assert.equal(calls.at(-1).caller_card_id,r2.id);
 const counted=calls.length;await send(A,{type:'character_group',id:'g'});await send(A,{type:'character_card',id:''});await send('',r1);await send(A,r1,'<reply_to>not mine</reply_to>');await send(A,r1,'',false,'not raw');await main.onPromptInput({eventName:'before_process',eventPayload:{chatId:A,processedInput:'not raw',metadata:{activePrompt:r1}}});assert.equal(calls.length,counted);
 shared.saveSettings({boundCharacterCardIds:['other']});assert.equal(await send(),null);shared.saveSettings({boundCharacterCardIds:[]});
 shared.saveCharacterProfile(r1.id,{injectionMode:'off'});assert.equal(await send(),null);shared.saveCharacterProfile(r1.id,null);assert.equal(calls.length,counted);
 shared.saveSettings({persistInjectedContent:false});const memoIndex=()=>JSON.stringify([...db].filter(([k])=>k.startsWith('recall1.')));const saved=memoIndex();
 for(let i=0;i<2;i++){const t=await send(A,r1,'临时',true);memo(t);assert(t.includes('【当前日期】'));ack(t);}assert.equal(memoIndex(),saved);
 results=Array.from({length:12},(_,i)=>row('m'+i,'z'.repeat(5000)));const sized=await send(A,r1,'临时',true);assert(!sized.includes('m3：'));assert(!sized.includes('z'.repeat(241)));
 queryError=true;const failed=await send(A,r1,'临时',true);assert(!failed.includes('【相关记忆】') && failed.includes('【当前日期】'));queryError=false;
 shared.saveSettings({persistInjectedContent:true});pendingWriteFails=true;const noIndex=await send('fresh');env(noIndex);assert(!noIndex.includes('【相关记忆】'));pendingWriteFails=false;
 let finish;lateQuery=new Promise(resolve=>{finish=resolve;});const before=memoIndex();const start=Date.now();assert.equal(await memory.memoryAttachment('测试',A,r1,true,start+30),null);assert(Date.now()-start<1000);finish({memories:results});await new Promise(r=>setTimeout(r,15));assert.equal(memoIndex(),before);
 assert(!memoIndex().includes('合成片段'));assert(!memoIndex().includes('关键词'));assert(!memoIndex().includes('记忆一'));
 shared.saveSettings({relatedMemoryEnabled:false});const count=calls.length;await send();assert.equal(calls.length,count);
 console.log('MEMORY_DEFAULT_OFF_CLEAN_ROLE_LIMIT_ESCAPE_RECEIPT_CANCEL_PARTIAL_DEDUP_TEMP_TIMEOUT_PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
