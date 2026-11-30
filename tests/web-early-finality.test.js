'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Controller=require('../early-alert-controller.js'),View=require('../early-alert-view.js');
const start=1800000000000;
const metadata={retCode:0,result:{category:'linear',list:[{symbol:'XAUUSDT',status:'Trading',priceFilter:{tickSize:'0.01'}}]}};
function bars(minutes){return Array.from({length:180},(_,i)=>({time:start+(i-180)*minutes*60000,open:100,high:100.4,low:99.6,close:100,volume:100}));}
function impulse(time=start,close=101.1){return {time,open:100,high:close+.1,low:99.9,close,volume:140};}
function packet(interval,bar,confirm=true){return {topic:`kline.${interval}.XAUUSDT`,data:[{interval:String(interval),start:bar.time,open:String(bar.open),high:String(bar.high),low:String(bar.low),close:String(bar.close),volume:String(bar.volume),confirm}]};}
function setup({saved=null}={}){let time=start,stored=saved,writes=0;const rest={m1:bars(1),m5:bars(5),h1:bars(60)};
 const c=Controller.create({now:()=>time,allowed:()=>true,fetchJson:async()=>metadata,fetchKlines:async key=>structuredClone(rest[{'1m':'m1','5m':'m5','1h':'h1'}[key]]),read:()=>stored,write:v=>{stored=structuredClone(v);writes++;}});
 return {c,rest,at:v=>{time=v;},stored:()=>stored,writes:()=>writes};}
function receipts(h){return Object.values(h.c.inspect().observation.receipts);}
test('REST and an unconfirmed socket bar cannot create a first observation before the actual source confirmation',async()=>{
 const h=setup();await h.c.load();h.at(start+60001);h.rest.m1.push(impulse());await h.c.refresh();
 assert.equal(h.c.inspect().result.latest.initialPrice,101.1);assert.equal(receipts(h).length,0);assert.equal(h.c.inspect().confirmationPending,true);
 h.c.ingest(packet(1,impulse(),false));assert.equal(receipts(h).length,0);
 h.c.ingest(packet(1,impulse(start,101.2)));const r=receipts(h).find(r=>r.event.kind==='SIGNAL');
 assert(r);assert.equal(r.event.price,101.2);assert.equal(r.firstObservedAt,start+60001);assert.equal(r.providerFinality.policy,'ws-source-confirm-v1');
 assert.equal(r.providerFinality.m1.close,101.2);assert.equal(r.providerFinality.m1.receivedAt,start+60001);
 assert.equal(r.providerFinality.parents.m5.kind,'PRE_SESSION_REST_HISTORY');assert.equal(r.providerFinality.parents.h1.providerFinalityUnknown,true);
 assert.equal(h.c.inspect().confirmationPending,false);
});
test('later REST and corrected socket values preserve the first confirmed candle and its original observation',async()=>{
 const h=setup();await h.c.load();h.at(start+60001);h.c.ingest(packet(1,impulse(start,101.2)));const originals=structuredClone(h.stored().receipts);
 h.at(start+120001);h.rest.m1.push(impulse());await h.c.refresh();
 assert.equal(h.c.inspect().result.latest.initialPrice,101.2);assert.deepEqual(h.stored().receipts,originals);
 assert.equal(h.stored().inputRevisions.length,1);assert.equal(h.stored().inputRevisions[0].kind,'REST');assert.equal(h.stored().inputRevisions[0].incomingFinality,'REST_UNKNOWN');assert.equal(h.stored().inputRevisions[0].incoming.close,101.1);
 h.c.ingest(packet(1,impulse(start,101.3)));h.c.ingest(packet(1,impulse(start,101.3)));
 assert.equal(h.stored().inputRevisions.length,2);assert.equal(h.stored().inputRevisions[1].kind,'WS');assert.equal(h.stored().inputRevisions[1].incomingFinality,'WS_CONFIRM_TRUE');assert.equal(h.stored().inputRevisions[1].original.close,101.2);
 assert.equal(h.c.inspect().result.latest.initialPrice,101.2);assert.deepEqual(h.stored().receipts,originals);assert(h.c.inspect().finalityWarning);
});
test('the source M1 waits for a newly closed parent instead of recording a rank from its older or forming parent',async()=>{
 const h=setup();await h.c.load();for(let i=0;i<4;i++){h.at(start+(i+1)*60000+1);h.c.ingest(packet(1,{...bars(1).at(-1),time:start+i*60000}));}
 h.at(start+300001);h.c.ingest(packet(1,impulse(start+240000)));assert.equal(receipts(h).length,0);assert.equal(h.c.inspect().confirmationPending,true);
 const parent=impulse(start);h.c.ingest(packet(5,parent,false));assert.equal(receipts(h).length,0);
 h.c.ingest(packet(5,parent));const r=receipts(h).find(r=>r.event.kind==='SIGNAL');assert(r);
 assert.equal(r.providerFinality.parents.m5.kind,'WS_CONFIRM_TRUE');assert.equal(r.providerFinality.parents.m5.sourceTime,start);
 assert.equal(r.firstObservedAt,start+300001);assert.equal(h.c.inspect().confirmationPending,false);
});
test('reloading preserves legacy original observations without inventing confirmation evidence for them',async()=>{
 const seed=setup();await seed.c.load();seed.at(start+60001);seed.c.ingest(packet(1,impulse()));const saved=structuredClone(seed.stored());
 for(const r of Object.values(saved.receipts))delete r.providerFinality;
 const h=setup({saved});h.at(start+120001);h.rest.m1.push(impulse());await h.c.load();h.c.ingest(packet(1,impulse()));
 assert.deepEqual(h.c.inspect().observation.receipts,saved.receipts);for(const r of receipts(h))assert.equal(r.providerFinality,undefined);
 const html=View.html(h.c.inspect().result,h.c.inspect().observation);assert(html.includes('確定配信の証拠なし'));
});
test('confirmation arriving after the original 90-second observation window does not replay an old first alert',async()=>{
 const h=setup();await h.c.load();h.at(start+60001);h.rest.m1.push(impulse());await h.c.refresh();
 h.at(start+150001);h.c.ingest(packet(1,impulse()));assert.equal(receipts(h).length,0);
});
test('a full persisted input-revision audit holds new observations after reload instead of silently bypassing the limit',async()=>{
 const saved={version:View.VERSION,sourceKey:Controller.SOURCE,baseline:start,receipts:{},inputRevisions:Array.from({length:Controller.MAX_RECEIPTS},(_,i)=>({frame:'m1',time:start-(i+1)*60000,kind:'REST',original:{close:100},incoming:{close:101},originalRetained:true}))};
 const h=setup({saved});h.at(start+60001);await h.c.load();h.c.ingest(packet(1,impulse()));
 assert.equal(receipts(h).length,0);assert.deepEqual(h.c.inspect().observation.inputRevisions,saved.inputRevisions);assert(h.c.inspect().finalityWarning.includes('上限'));
});
test('misaligned M5 and H1 packets do not become provider confirmation',async()=>{
 const h=setup();await h.c.load();for(const interval of [5,60])assert.equal(h.c.ingest(packet(interval,impulse(start+60000))),false);
 assert.deepEqual(h.c.inspect().providerConfirmedCounts,{m1:0,m5:0,h1:0,m15:0,h4:0});
});
test('new-observation eligibility does not suppress auditing an already recorded event or mutate its original',()=>{
 const e={id:'source',confirmedAt:start+60000,price:101},base={ready:true,status:'CURRENT_RECONSTRUCTION',sourceKey:'test',generatedAt:start,events:[]};
 const initial=View.observe(null,base,start),first=View.observe(initial,{...base,generatedAt:start+60000,events:[e]},start+60000,{eligibleIds:new Set(['source'])});
 const changed=View.observe(first,{...base,generatedAt:start+60001,events:[{...e,price:102},{...e,id:'other'}]},start+60001,{eligibleIds:new Set()});
 assert.deepEqual(changed.receipts,first.receipts);assert.deepEqual(first.receipts.source.event,e);assert(changed.reconstructionConflicts.source);assert.equal(changed.receipts.other,undefined);
});
