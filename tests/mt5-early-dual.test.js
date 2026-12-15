'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,aggregate3,replay}=require('../mt5/tests/load-early-dual.cjs');
const start=1800000000;
function fixture(seconds=60,n=20,side=1) {
 const bars=Array.from({length:n},(_,i)=>({time:start+i*seconds,open:100,high:100.4,low:99.6,close:100,tick_volume:10,real_volume:0,spread:1}));
 const r=bars.map(()=>({ready:true,e5:100,e13:100,e21:100,atr:1,ribbon:side,volumeRatio:1.5}));
 const classic=[],m3=[],m5=[],h1=[],zones=[];
 const move=(i=10,d=side,p=101)=>{
  const close=100+d*(p-100),b=bars[i],closed=b.time+seconds;
  Object.assign(b,{open:100,close,high:Math.max(100.1,close+.1),low:Math.min(99.9,close-.1)});
  Object.assign(r[i],{e5:100+d*.6,e13:100+d*.4,e21:100+d*.2,ribbon:d});
  classic.push({type:1,side:d,source:b.time,closed,episode:closed,grade:2,reason:2,price:close,boundary:100-d*.4,atrBefore:1,m5Aligned:true,h1Aligned:true});
  return closed;
 };
 const closed=move(),parent={closed,alignment:side,high:110,low:90,cloud:side,bullSweep:0,bearSweep:0,cloudChanged:0};
 m5.push({...parent});h1.push({...parent});if(seconds===180)m3.push({...parent});
 return {bars,r,seconds,classic,m3,m5,h1,zones,move,closed,parent};
}
function run(f,cutoff=f.bars.at(-1).time+f.seconds) {
 const c=load(),events=[],facts=[],{bars,r,seconds,m3,m5,h1,zones,classic}=f;
 c.MADualAnalyze(bars,r,seconds,bars,bars.map(()=>100),m3,m5,h1,zones,classic,.01,cutoff,events,facts);
 return structuredClone({events,facts});
}
test('closed M1 can precede M3, and an unavailable or future M3 never becomes a prerequisite',()=>{
 const f=fixture(),original=structuredClone(f.classic),a=run(f,f.closed);
 assert.equal(a.events.length,1);assert.equal(a.facts[0].m3Closed,0);assert.equal(a.facts[0].setup,1);
 f.m3.push({...f.parent,closed:f.closed+1,cloud:-1});assert.deepEqual(run(f),a);
 f.m3[0].closed=f.closed;assert.equal(run(f).facts[0].cloud3,-1);
 f.m3[0].closed=f.closed-180;assert.equal(run(f).facts[0].m3Closed,0);
 assert.deepEqual(f.classic,original);
});
test('native M3 both ways is independent of an M1 signal, requires its own final close, rejects stale parents for A',()=>{
 for(const side of [1,-1]){
  const f=fixture(180,20,side);f.classic=[];
  assert.equal(run(f,f.closed-1).events.length,0);
  const a=run(f,f.closed);assert.equal(a.events[0].side,side);assert.equal(a.events[0].grade,2);
  assert.equal(a.events[0].closed-a.events[0].source,180);
  f.m5[0].closed+=1;assert.equal(run(f).events[0].grade,1);
  f.m5[0].closed=f.closed-300;assert.equal(run(f).events[0].grade,1);
  f.m3[0].closed++;assert.equal(run(f).events.length,0);
 }
});
test('VWAP, cloud, range, reaction and pullback are distinct with symmetric signed inputs',()=>{
 const c=load(),decide=c.MADualClassify;
 assert.equal(decide(false,false,true,true,.5,.25,true,1),0);
 assert.equal(decide(false,false,true,true,.5,1,false,1),0);
 assert.equal(decide(false,false,true,true,.5,1,true,1),3);
 assert.equal(decide(false,true,true,false,.5,.2,true,1),0);
 assert.equal(decide(false,true,true,false,.5,.5,true,-1),0);
 assert.equal(decide(false,true,true,false,.8,.1,true,-1),1);
 assert.equal(decide(false,true,false,false,.8,.1,true,-1),4);
 assert.equal(decide(true,false,false,false,.4,-1,true,-1),2);
 assert.equal(decide(false,false,false,false,2,1,true,1),0);
});
test('only a previously formed surviving parent band can supply a reversal',()=>{
 const f=fixture(180),z={side:1,seconds:900,formed:f.closed-180,retiredAt:0,low:99.2,high:100.2};
 f.zones.push(z);let a=run(f);assert.equal(a.facts[0].setup,2);assert.equal(a.events[0].boundary,99.2);
 z.retiredAt=f.closed+1;assert.deepEqual(run(f),a);
 z.retiredAt=f.closed;assert.equal(run(f).facts[0].setup,1);
 z.retiredAt=0;z.formed++;assert.equal(run(f).facts[0].setup,1);
 z.formed--;z.seconds=60;assert.equal(run(f).facts[0].setup,1);
});
test('fresh blocking band, close pivot and unknown headroom do not pass as ample space',()=>{
 const f=fixture();f.zones.push({side:-1,seconds:300,low:101.5,high:102,formed:f.closed,retiredAt:0});
 assert.equal(run(f).events.length,0);f.zones[0].formed++;assert.equal(run(f).events.length,1);
 f.m5[0].high=101;assert.equal(run(f).events.length,0);
 const c=load();assert(!c.MADualRoomOK(-1,false,2));assert(c.MADualRoomOK(-1,false,1));
 assert(!c.MADualRoomOK(.7499,false,1));assert(c.MADualRoomOK(.75,false,1));assert(!c.MADualRoomOK(2,true,1));
});
test('VWAP resets only with covered day start and stays unknown after a missing minute',()=>{
 const c=load(),bars=fixture().bars.slice(0,5),result=[];
 const midnight=Math.floor(start/86400)*86400;
 bars.forEach((b,i)=>b.time=midnight+60*(i-1));bars[2].high=103;bars[2].low=100;bars[3].time+=60;bars[4].time+=60;
 c.MADualVwap(bars,[false,true,false,false,false],result);assert.deepEqual(result,[0,100,100.5,0,0]);
 bars[2].tick_volume=0;c.MADualVwap(bars,[false,true,false,false,false],result);assert.equal(result[2],0);
});
test('same-direction churn is blocked even after EXIT, with fresh progress and distinct reversal exceptions',()=>{
 const f=fixture();f.r[11].exitLong=true;f.move(14,1,101.3);
 const a=run(f);assert.deepEqual(a.events.map(e=>e.type),[1,7]);
 const c=load(),old=a.events[0],e={...old,closed:old.closed+180,grade:3};
 assert(!c.MADualFresh(e,old,1));assert(!c.MADualFresh({...e,price:102},old,3));
 assert(c.MADualFresh({...e,price:102},old,1));assert(c.MADualFresh({...e,zoneSeconds:900},old,2));
 assert(c.MADualFresh({...e,closed:old.closed+720},old,3));
});
test('independent withdrawal, opposite, expiry and gap keep immutable IDs, rank and boundaries',()=>{
 for(const seconds of [60,180])for(const reason of [3,4,5,6,7]){
  const f=fixture(seconds,80),b=f.bars[11];
  if(reason===3){b.low=99;b.close=99;}
  if(reason===4){
   const end=f.move(11,-1);b.close=99.2;b.low=99.1;
   // Stay within the original boundary. Use a parent reaction for the opposing signal.
   f.bars[9].low=98;f.classic[0].boundary=98;
   f.zones.push({side:-1,seconds:300,formed:b.time,low:100,high:100.3,retiredAt:0});
   for(const arr of [f.m3,f.m5,f.h1])arr.push({...f.parent,alignment:-1,closed:end});
  }
  if(reason===6)for(const bar of f.bars.slice(11))bar.time+=seconds;
  if(reason===7)f.r[11].exitLong=true;
  const {events}=run(f);assert.equal(events[1]?.type,reason,JSON.stringify([seconds,reason,events]));
  for(const key of ['episode','boundary','grade'])assert.equal(events[1][key],events[0][key]);
  assert(!events.some(e=>e.type===2));
 }
});
test('aligned triples only, no forming M3 or gap fill, replay only uses the prefix',()=>{
 const m1=fixture(60,750).bars;m1[600].high=104;m1[600].close=103;
 const m3=aggregate3(m1);assert.equal(m3.length,250);assert.equal(m3[0].tick_volume,30);
 assert.equal(aggregate3(m1.slice(0,-1)).length,249);
 assert.equal(aggregate3(m1.filter((_,i)=>i!==1)).length,249);
 const args={m1,m3,m5:[],h1:[],m15:[],h4:[],point:.01,starts:m1.map(()=>true)};
 const before=replay({...args,m1:m1.slice(0,601),m3:aggregate3(m1.slice(0,601)),starts:args.starts.slice(0,601)});
 assert(before.fast.length>0);
 for(const lane of ['fast','main'])assert.deepEqual(before[lane],replay(args)[lane].filter(e=>e.closed<=m1[600].time+60));
});
function journal(lines=['header']) {
 const c=load(),alerts=[];
 let pos=0;
 Object.assign(c,{alerts,lines,dualFile:'fixture',FILE_READ:1,FILE_WRITE:2,FILE_ANSI:4,FILE_TXT:8,FILE_SHARE_READ:16,CP_UTF8:65001,
  INVALID_HANDLE:-1,SEEK_END:2,ResetLastError:()=>{},GetLastError:()=>0,
  EarlyHash:x=>require('node:crypto').createHash('sha256').update(x).digest('hex').slice(0,8),
  FileIsExist:()=>true,FileOpen:()=>{pos=0;return 1;},FileSeek:()=>true,FileSize:()=>lines.join('').length,
  FileWriteString:(_,line)=>{lines.push(line.trimEnd());return line.length;},FileFlush:()=>{},FileClose:()=>{},
  FileReadString:()=>lines[pos++],FileIsEnding:()=>pos===lines.length,
  Alert:(...args)=>alerts.push(args.join('')),PlaySound:()=>alerts.push('sound')});
 c.restore=()=>c.MAObservationRead('fixture','header',6,c.dualIDs,c.dualReceipts,c.dualKnown,c.dualHashes,0);
 return c;
}
function record(c,a,seconds,now) {
 c.dualClosed=now;
 return c.RecordDualLane(a.events,a.facts,seconds,1,now+1,{bid:100,ask:100.1});
}
test('separate identities for M1/M3, commit before sound, single alert across a real ledger parser restart',()=>{
 const c=journal(),f=fixture(180),a=run(f),now=f.closed;
 assert(record(c,a,60,now));assert.equal(c.alerts.length,0);
 assert(record(c,a,180,now));assert.equal(c.alerts.length,2);assert.match(c.alerts[0],/確定M3/);
 assert.equal(c.dualIDs.length,2);assert.notEqual(...c.dualIDs);
 const receipts=c.dualReceipts.map(JSON.parse);
 assert.equal(receipts[0].suppression,'DISPLAY_ONLY');assert.equal(receipts[1].notificationReserved,true);
 assert.equal(receipts[1].deliveryReceipt,false);assert.equal(receipts[1].event.setup,'RANGE_BREAK');
 for(const period of [1,3,5,16385,49153,1]){
  const restarted=journal(c.lines);restarted._Period=period;
  assert(restarted.restore());assert(record(restarted,a,180,now));assert.equal(restarted.alerts.length,0);
 }
 assert.equal(c.lines.length,3);assert(!journal([...c.lines,'bad']).restore());
});
test('no M1 fallback, no B at default A, no old, disabled or unjournaled alerts',()=>{
 const f=fixture(180),a=run(f);
 for(const state of [{earlyNotify:false},{dualReady:false},{earlyBaseline:f.closed},{EarlyMinimumNoticeRank:3},{FileOpen:()=>-1},{FileWriteString:()=>2}]){
  const c=journal();Object.assign(c,state);record(c,a,180,f.closed);assert.equal(c.alerts.length,0);
 }
 const c=journal();assert(record(c,a,180,f.closed+180));assert.equal(c.alerts.length,0);
 a.events[0].grade=1;const d=journal();assert(record(d,a,180,f.closed));assert.equal(d.alerts.length,0);
});
test('withdraw only the prior reserved M3 episode with the same boundary and rank',()=>{
 const f=fixture(180);f.bars[11].low=99;f.bars[11].close=99;
 const a=run(f),now=f.closed,c=journal();assert(record(c,a,180,now+180));assert.equal(c.alerts.length,0);
 for(const mismatch of [true,false]){
  const d=journal();assert(record(d,run(f,now),180,now));const later=structuredClone(a);
  if(mismatch)later.events[1].boundary-=.1;
  assert(record(d,later,180,now+180));assert.equal(d.alerts.length,mismatch?2:4);
  if(!mismatch)assert.match(d.alerts[2],/撤回/);
 }
});
test('AI JSON separates actual reserved observations and reconstructed events, including when M3 is missing',()=>{
 const c=journal(),f=fixture(180),a=run(f);
 let out='';
 Object.assign(c,{AiWrite:(_,s)=>out+=s,dualCloud:1,dualAlignment:1,earlyReady:true,dualQuality:'OK',dualClosed:f.closed,
  earlyStoreOK:true,dualWritable:true,dualConflicts:0,dualFastThrough:1,dualMainThrough:1,
  dualFiltered:[],dualFastFacts:[],dualMain:a.events,dualMainFacts:a.facts,dualM3:f.bars});
 assert(record(c,a,180,f.closed));c.ExportDual(1);
 const obj=JSON.parse('{'+out.slice(1)+'}');
 assert.equal(obj.mode,'DUAL_FILTERED');assert.equal(obj.dual.m3Events[0].sourceFrame,'M3');
 assert.equal(obj.dual.m3Events[0].spec,'early-dual-v3');assert.equal(obj.dual.m3Events[0].entryM3ClosedServerTime,f.closed);
 assert.equal(obj.dual.observedReceipts[0].event.id,obj.dual.m3Events[0].id);assert.equal(obj.dual.m3Candles.length,20);
 out='';c.dualReady=false;c.ExportDual(1);assert.equal(JSON.parse('{'+out.slice(1)+'}').dual.m3Cloud,null);
 out='';c.EarlyMode=1;c.CompactM1Cautions=true;c.earlyClassic=[{...a.events[0],grade:1,spaceR:.3}];c.ExportDual(1);
 const keep=JSON.parse('{'+out.slice(1)+'}');
 assert.equal(keep.mode,'M3_KEEP_M1');assert.equal(keep.dual.displaySpec,'early-v2');
 assert.equal(keep.dual.classicMarkerCautions[0].reason,'OBSTACLE');
 for(const [p,frame] of [[3,'M3'],[5,'M5'],[16385,'H1'],[49153,'MN1'],[1,'M1']]){
  c._Period=p;out='';c.ExportDual(1);
  const saved=JSON.parse('{'+out.slice(1)+'}');
  assert.equal(saved.mode,'M3_KEEP_M1');assert.equal(saved.dual.displayFrame,frame);
  assert.deepEqual(saved.dual.markerSources,p===1?['M1','M3']:['M3']);
  assert.equal(saved.dual.displaySpec,p===1?'early-v2':'early-dual-v3');
  assert.equal(saved.dual.noticeFrame,'M3');assert.deepEqual(saved.dual.m3Events,keep.dual.m3Events);
  assert.deepEqual(saved.dual.observedReceipts,keep.dual.observedReceipts);
 }
 out='';c.EarlyMode=0;c.ExportDual(1);assert.deepEqual(JSON.parse('{'+out.slice(1)+'}'),{mode:'CLASSIC_M1'});
});
test('classic remains default, M3 comes from closed native history, old IDs and AI settings stay separate',()=>{
 const read=n=>fs.readFileSync('mt5/home/'+n,'utf8');
 assert.match(read('MultiAnalyzerGoldHome.mq5'),/input MAEarlyMode EarlyMode=MA_EARLY_CLASSIC/);
 const source=read('MAEarlyView.mqh');
 assert.match(source,/CopyRates\(_Symbol,tf,1,count,c\)/);
 assert.match(source,/reserved=EarlyMode==MA_EARLY_CLASSIC&&earlyNotify&&eligible/);
 assert.match(source,/earlyScope="early-v2\|"/);
 assert.match(read('MAEarlyDualView.mqh'),/EarlyRates\(PERIOD_M3,/);
 assert.doesNotMatch(read('MAEarlyDualView.mqh'),/ApplyAiSettings|OrderSend|SendMail|SendNotification|WebRequest/);
});
test('original M1 cautions only use prior entries and never erase A/S or change grade',()=>{
 const c=load(),first={type:1,closed:1000,side:1,price:100,atrBefore:1,grade:1,zoneSeconds:0,spaceR:.5};
 const entries=[first,{...first,closed:1240,spaceR:.75},{...first,closed:1420,spaceR:.8},{...first,grade:2,closed:1600}];
 const input=JSON.stringify(entries);
 assert.deepEqual(entries.map((_,i)=>c.MADualCaution(entries,i)),[1,0,2,0]);
 assert.equal(JSON.stringify(entries),input);assert.equal(c.MADualCaution(entries.slice(0,3),2),2);
 assert.equal(c.MADualCaution([...entries,{...first,closed:2320,spaceR:.8}],4),0);
 assert.equal(c.MADualCaution([...entries,{...first,closed:1780,spaceR:1,zoneSeconds:300,zoneFormed:1300}],4),0);
});
test('a suppressed opposite is never used to cancel a kept M1 and an EXIT alone cannot generate a new signal',()=>{
 const f=fixture();const t=f.move(11,-1);f.bars[9].low=98;f.classic[0].boundary=98;
 f.zones.push({side:1,seconds:300,low:98,high:99.1,formed:t,retiredAt:0});
 f.r[12].exitLong=true;
 const result=run(f);assert.deepEqual(result.events.map(e=>e.type),[1,7]);
 assert.equal(result.events[1].closed,t+60);
});
test('an actual M3 pullback requires a covered VWAP, prior cloud and prior EMA touch',()=>{
 const f=fixture(180),c=load();
 f.bars[6].high=102;f.bars[10].close=100.7;f.bars[10].high=100.75;f.r[10].e5=100.5;
 const m1=[{time:f.closed-60}],out=[],facts=[];
 const attempt=value=>c.MADualAnalyze(f.bars,f.r,180,m1,[value],f.m3,f.m5,f.h1,[],[],.01,f.closed,out,facts);
 attempt(100);assert.equal(facts[0]?.setup,3);
 attempt(0);assert.equal(out.length,0);
 f.r[9].ribbon=-1;attempt(100);assert.equal(out.length,0);
 f.r[9].ribbon=1;for(let i=7;i<=9;i++)f.r[i].e13=99;
 attempt(100);assert.equal(out.length,0);
});

// A small M3 closes inside the first bar's wick. No M1 signal or
// M1 high/low/close can provide the second decision.
function pairFixture(side=1) {
 const f=fixture(180,16,side),first=f.bars[9],next=f.bars[10];
 const toPrice=x=>100+side*x;
 function paint(b,o,h,l,p){
  Object.assign(b,{open:toPrice(o),high:toPrice(side>0?h:l),low:toPrice(side>0?l:h),close:toPrice(p)});
 }
 paint(first,-.2,.42,-.54,.18);paint(next,.18,.34,-.37,.31);
 Object.assign(f.r[9],{e5:toPrice(.03),e13:toPrice(.05),e21:100});
 Object.assign(f.r[10],{e5:toPrice(.13),e13:toPrice(.09),e21:toPrice(.02),volumeRatio:1});
 f.classic=[];
 const c=load(),m1=[{time:f.closed-60}],prior=toPrice(-.42);
 f.check=(cutoff=f.closed,vwap=prior)=>{
  const events=[],facts=[];
  c.MADualAnalyze(f.bars,f.r,180,m1,[vwap],f.m3,f.m5,f.h1,f.zones,f.classic,.01,cutoff,events,facts);
  return structuredClone({events,facts});
 };
 return f;
}
test('M3 second close can trigger both directions without a prior-high break, backfill or grade promotion',()=>{
 for(const side of [1,-1]){
  const f=pairFixture(side);
  assert.equal(f.check(f.closed-1).events.length,0);
  const a=f.check(),x=a.events[0],info=a.facts[0];
  assert.equal(a.events.length,1);assert.equal(x.side,side);assert.equal(x.type,1);assert.equal(x.grade,1);
  assert.equal(x.closed,f.closed);assert.equal(x.source,f.closed-180);
  assert.equal(x.boundary,side>0?f.bars[9].low:f.bars[9].high);
  assert.equal(x.reference,f.bars[9].close);assert.equal(info.setup,5);assert(info.pairMoveATR>.35&&x.bodyATR<.35);
  f.bars[11].high=140;f.bars[11].low=60;f.bars[11].close=140;f.m5.push({...f.parent,closed:f.closed+1,alignment:-side});
  assert.deepEqual(f.check(),a);
  const c=load(),saved=JSON.parse(c.DualEventJson(x,info,180));
  assert.equal(saved.trigger,'M3_PULLBACK_HOLD');assert.equal(saved.pairMoveATR,info.pairMoveATR);
  assert.match(saved.id,/^dual-v3:M3:/);assert.equal(saved.rank,'B');
  c.dualClosed=f.closed;assert(!c.DualEligible(a.events,0,180,f.closed+1));
  c.EarlyMinimumNoticeRank=1;assert(c.DualEligible(a.events,0,180,f.closed+1));
 }
});
test('the pair needs a real retest, higher low, direction, space, closed parent and fresh activity',()=>{
 const variants=[
  f=>f.bars[10].low=f.bars[9].low,
  f=>f.r[9].e13=98,
  f=>f.r[9].e13=100.2,
  f=>f.r[9].ribbon=-1,
  f=>f.m3[0].cloud=-1,
  f=>f.bars[9].open=100,
  f=>f.bars[9].tick_volume=0,
  f=>f.r[10].exitLong=true,
  f=>f.bars[10].high=101,
  f=>f.m5[0].alignment=0,
  f=>f.m5[0].closed++,
  f=>f.m5[0].closed-=300,
  f=>f.m5[0].high=100.7,
  f=>f.h1[0].high=f.m5[0].high=0,
  f=>f.zones.push({side:-1,formed:f.closed,retiredAt:0,seconds:900,low:100.29,high:101})
 ];
 for(const change of variants){const f=pairFixture();change(f);assert.equal(f.check().events.length,0,String(change));}
 const f=pairFixture();assert.equal(f.check(f.closed,0).events.length,0);assert.equal(f.check(f.closed,100.25).events.length,0);
 f.zones.push({side:-1,formed:f.closed+1,retiredAt:0,seconds:900,low:100.29,high:101});
 assert.equal(f.check().events.length,1);
});
test('M3-only mode exports its precise marker source and does not mark the comparison M1 as displayed',()=>{
 const c=journal(),f=pairFixture(),a=f.check();
 let out='';
 Object.assign(c,{EarlyMode:3,AiWrite:(_,s)=>out+=s,dualCloud:1,dualAlignment:1,earlyReady:true,dualQuality:'OK',dualClosed:f.closed,
  earlyStoreOK:true,dualWritable:true,dualConflicts:0,dualFastThrough:1,dualMainThrough:1,
  dualFiltered:[],dualFastFacts:[],dualMain:a.events,dualMainFacts:a.facts,dualM3:f.bars});
 assert(record(c,a,60,f.closed));assert.equal(c.alerts.length,0);
 c.ExportDual(1);
 const x=JSON.parse('{'+out.slice(1)+'}');
 assert.equal(x.mode,'M3_ONLY');assert.deepEqual(x.dual.markerSources,['M3']);assert.equal(x.dual.displayFrame,'M1');
 assert.equal(x.dual.noticeFrame,'M3');assert.equal(x.dual.observedReceipts[0].suppression,'COMPARISON_ONLY');
 assert.equal(x.dual.m3MarkerTime,'CONFIRMED_CLOSE');
});

function structuralSeries(sign=1) {
 const bars=[],flow=[],ctx=[];
 function add(price,trend=0,hi=101,lo=99){
  const side=trend*sign,close=100+(price-100)*sign,open=close-side;
  const time=start+bars.length*180;
  bars.push({time,open,close,low:Math.min(close,open)-.1,high:Math.max(close,open)+.1,tick_volume:50});
  flow.push({ready:true,atr:1,e5:close-.2*side,e13:close-.4*side,e21:close-.6*side,ribbon:-side});
  ctx.push({closed:time+180,high:sign>0?hi:200-lo,low:sign>0?lo:200-hi});
 }
 for(let i=0;i<8;i++)add(100);
 add(102,1); // seed only
 for(let i=0;i<8;i++)add(102);
 add(104,1); // price extension tightens the level
 add(103);flow.at(-1).exitLong=flow.at(-1).exitShort=true;
 add(102.5,-1,104,103); // no structural break
 add(100,-1,104,101);
 for(let i=0;i<8;i++)add(100);
 add(98,-1,104,99);
 const run=(stop=ctx.at(-1).closed)=>{
  const out=[];load().MAM3Structure(bars,flow,ctx,stop,out);return structuredClone(out);
 };
 return {bars,flow,ctx,run};
}
test('M3 direction seeds once, trails on progress, ignores EXIT and repeats, then switches symmetrically',()=>{
 for(const sign of [-1,1]){
  const f=structuralSeries(sign),out=f.run();
  assert.deepEqual(out.filter(s=>s.change!==0).map(s=>s.change),[1,3,2,3]);
  assert.equal(out[8].side,sign);assert.equal(out[18].side,sign);assert.equal(out[20].side,-sign);
  assert.equal(out[18].began,out[8].closed);assert.equal(out[20].began,out[20].closed);
  assert(sign*(out[17].level-out[8].level)>0);
  assert.equal(out[20].change,2);assert.equal(out.at(-1).side,-sign);
  const prefix=f.run(out[20].closed-1);assert.deepEqual(prefix,out.slice(0,20));
  f.bars.at(-1).high+=400;assert.deepEqual(f.run(out[20].closed),out.slice(0,21));
 }
});
test('a local counter-break cannot reverse an unbroken M3 level, nor can a gap become a turn',()=>{
 const f=structuralSeries();
 // Only the last eight bars and the local pivot are broken, not the original level.
 for(let i=0;i<9;i++){
  const b=f.bars[18+i],r=f.flow[18+i];
  Object.assign(b,{open:104,high:104.1,low:103.9,close:104});Object.assign(r,{e5:104,e13:104,e21:104});
 }
 Object.assign(f.bars[27],{open:104,high:104.1,low:102.9,close:103});
 Object.assign(f.flow[27],{e5:103.2,e13:103.4,e21:103.6});
 Object.assign(f.ctx[27],{low:103.5,high:105});
 const held=f.run()[27];assert.equal(held.side,1);assert.equal(held.change,0);assert(held.level<103);
 for(const fault of ['gap','unsynced','missing']){
  const g=structuralSeries();
  if(fault==='gap')for(let i=20;i<g.bars.length;i++){g.bars[i].time+=180;g.ctx[i].closed+=180;}
  if(fault==='unsynced')g.ctx[20].closed+=180;
  if(fault==='missing')g.bars[20].tick_volume=0;
  const rows=g.run();assert.equal(rows[20].side,0);assert(!rows.some(s=>s.change===2));
 }
});
test('a confirmed structural breakout owns its local boundary even when leaving a broad higher-frame band',()=>{
 for(const side of [-1,1]){
  const f=fixture(180,20,side);
  const zone={side,seconds:14400,formed:start,retiredAt:0,low:side>0?70:99.8,high:side>0?100.2:130};
  f.zones.push(zone);
  // With a swing still ahead the zone remains the primary setup.
  assert.equal(run(f).events.length,0);
  const key=side>0?'high':'low';f.m3[0][key]=100+side*.5;
  const a=run(f);assert.equal(a.events.length,1);assert(a.facts[0].breakoutPriority);
  assert.equal(a.facts[0].setup,1);assert.equal(a.events[0].boundary,100-side*.4);
  assert.equal(a.events[0].zoneSeconds,14400);assert.equal(a.events[0].zoneFormed,start);
  f.zones.push({side:-side,seconds:300,formed:f.closed,retiredAt:0,low:100+side-.05,high:100+side+.05});
  assert.equal(run(f).events.length,0);
 }
});
test('a countertrend zone reaction is tagged without suppressing the original rank or risking an automatic upgrade',()=>{
 const f=fixture(180);f.zones.push({side:1,seconds:900,formed:start,retiredAt:0,low:99,high:100.2});
 f.m3[0].cloud=-1;f.m5[0].alignment=-1;f.r[10].e21=102;
 const out=[],facts=[],c=load();
 c.MADualAnalyze(f.bars,f.r,180,[{time:f.closed-60}],[103],f.m3,f.m5,f.h1,f.zones,[],.01,f.closed,out,facts);
 assert.equal(out.length,1);assert.equal(out[0].grade,1);assert.equal(facts[0].setup,2);
 assert.equal(facts[0].counterReaction,true);assert.equal(facts[0].breakoutPriority,false);
 assert.equal(JSON.parse(c.DualEventJson(out[0],facts[0],180)).counterRecoveryPending,true);
});

test('M3 structure export is labelled reconstructed and does not write signal receipts or an unavailable live value',()=>{
 const c=journal(),dualSteps=structuralSeries().run();
 let out='';
 Object.assign(c,{dualSteps,dualClosed:dualSteps.at(-1).closed,earlyReady:true,AiWrite:(_f,s)=>out+=s});
 const read=()=>{out='';c.ExportDualStructure(1);return JSON.parse('{'+out.slice(1)+'}').structure;};
 const a=read();assert.equal(a.reconstructedHistory,true);assert.equal(a.notificationEnabled,false);
 assert.deepEqual(a.changes.map(x=>x.event),['SEED','TRAIL','TURN','TRAIL']);
 assert.equal(a.latest.side,-1);assert.equal(a.latest.turnLevel,dualSteps.at(-1).level);
 c.dualReady=false;assert.equal(read().latest,null);assert.equal(c.dualReceipts.length,0);assert.equal(c.alerts.length,0);
});
