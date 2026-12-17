'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,aggregate3,replay}=require('../mt5/tests/load-early-dual.cjs');
const {score,audit}=require('../mt5/tests/audit-early-m3.cjs');
test('local audit keeps the two spread endpoints separate, excludes gaps and never scores across the split',()=>{
 const bars=Array.from({length:16},(_,i)=>({time:60*i,close:i===1?98:i===2?102:100,spread:i===0?2:5}));
 const run=(side,until=1000)=>score([{side,closed:60}],bars,.1,until);
 assert.deepEqual(run(1).m5,{n:1,positive:0,negative:1,flat:0,negativeAfterPositive:1,missing:0,mean:-.2});
 assert.equal(run(-1).m5.mean,-.5);assert.equal(run(-1).m5.negativeAfterPositive,1);
 assert.equal(run(1,360).m5.missing,1);assert.equal(run(1,361).m5.n,1);
 assert.equal(run(-1,960).m15.n,0);assert.equal(run(-1,961).m15.n,1);
 bars[6].spread=0;assert.equal(run(1).m15.missing,1);assert.equal(run(1).m5.n,1);
 bars[2].time++;assert.equal(run(-1).m5.n,0);
 assert.throws(()=>audit({symbol:'GOLD'},360),/history/);
});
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
function run(f,cutoff=f.bars.at(-1).time+f.seconds,variant='v5') {
 const c=load(variant),events=[],facts=[],{bars,r,seconds,m3,m5,h1,zones,classic}=f;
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
test('only a previously formed surviving parent band supplies context; v4 alone treats it as the reversal',()=>{
 const f=fixture(180),z={side:1,seconds:900,formed:f.closed-180,retiredAt:0,low:99.2,high:100.2};
 f.zones.push(z);const old=run(f,f.closed,'v4');assert.equal(old.facts[0].setup,2);assert.equal(old.events[0].boundary,99.2);
 const a=run(f);assert.equal(a.facts[0].setup,1);assert.equal(a.events[0].boundary,99.6);assert.equal(a.events[0].zoneSeconds,900);
 z.retiredAt=f.closed+1;assert.deepEqual(run(f),a);
 const absent=()=>{assert.equal(run(f).events[0].zoneSeconds,0);assert.equal(run(f,f.closed,'v4').facts[0].setup,1);};
 z.retiredAt=f.closed;absent();
 z.retiredAt=0;z.formed++;absent();
 z.formed--;z.seconds=60;absent();
});
test('M1 comparison retains near, zero and unknown space without repeating the v4 veto',()=>{
 const f=fixture();f.zones.push({side:-1,seconds:300,low:101.5,high:102,formed:f.closed,retiredAt:0});
 const old=()=>run(f,f.closed,'v4'),current=()=>run(f).events[0];
 assert.equal(old().events.length,0);assert(current().spaceR>0&&current().spaceR<.75);
 f.zones[0].formed++;assert.equal(old().events.length,1);assert(current().spaceR>.75);
 f.m5[0].high=101;assert.equal(old().events.length,0);assert.equal(current().spaceR,0);
 assert(!current().opposingZone);
 f.m5[0].high=f.h1[0].high=0;assert.equal(current().spaceR,-1);assert.equal(current().grade,2);
 const c=load('v4');assert(!c.MADualRoomOK(-1,false,2));assert(c.MADualRoomOK(-1,false,1));
 assert(!c.MADualRoomOK(.7499,false,1));assert(c.MADualRoomOK(.75,false,1));assert(!c.MADualRoomOK(2,true,1));
});
test('VWAP resets only with covered day start and stays unknown after a missing minute',()=>{
 const c=load(),bars=fixture().bars.slice(0,5),result=[];
 const midnight=Math.floor(start/86400)*86400;
 bars.forEach((b,i)=>b.time=midnight+60*(i-1));bars[2].high=103;bars[2].low=100;bars[3].time+=60;bars[4].time+=60;
 c.MADualVwap(bars,[false,true,false,false,false],result);assert.deepEqual(result,[0,100,100.5,0,0]);
 bars[2].tick_volume=0;c.MADualVwap(bars,[false,true,false,false,false],result);assert.equal(result[2],0);
});
test('filtered M1 same-direction churn is blocked even after EXIT, with fresh progress and distinct reversal exceptions',()=>{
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
   // Stay within the original boundary. The M3 opposing close crosses a
   // fresh low with ordered averages, independently of the parent zone.
   b.open=b.high=100.5;
   f.bars[5].low=98;f.classic[0].boundary=98;
   f.zones.push({side:-1,seconds:300,formed:b.time,low:100,high:100.3,retiredAt:0});
   for(const arr of [f.m3,f.m5,f.h1])arr.push({...f.parent,alignment:-1,closed:end,low:99.5,cloud:-1});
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
test('normal M3 B/A/S popup fires once in both directions, same-close M1 stays silent even at S',()=>{
 for(const side of [1,-1]) for(const mode of [1,2,3]) for(const grade of [1,2,3]){
  const c=journal(),f=fixture(180,12,side),a=run(f,f.closed);
  Object.assign(c,{EarlyMode:mode,EarlyMinimumNoticeRank:2,EarlySound:false});
  const m1=structuredClone(a);m1.events[0].grade=3;
  assert(record(c,m1,60,f.closed));assert.deepEqual(c.alerts,[]);
  a.events[0].grade=grade;
  assert(record(c,a,180,f.closed));assert(record(c,a,180,f.closed));
  assert.equal(c.alerts.length,1);
  assert(c.alerts[0].includes('確定M3 '+(side>0?'BULL ':'BEAR ')+'CBAS'[grade]+' 新規 '));
  assert.deepEqual(Array.from(c.dualReceipts,x=>JSON.parse(x).notificationReserved),[false,true]);
  const restarted=journal(c.lines);restarted.EarlyMode=mode;
  assert(restarted.restore());assert(record(restarted,a,180,f.closed));assert.deepEqual(restarted.alerts,[]);
 }
});
test('M3 notices describe the initial context without changing rank, reservations, withdrawals or M1',()=>{
 for(const side of [1,-1])for(const counter of [true,false]){
  const c=journal(),f=fixture(180,12,side),events=[],facts=[],price=100+side;
  const steps=f.bars.map(b=>({closed:b.time+180,side,began:start,breached:false}));
  if(counter){
   f.zones.push({side,seconds:900,formed:start,retiredAt:0,low:99.8,high:100.2});
   f.m3[0].cloud=f.m5[0].alignment=-side;
   f.bars[5][side>0?'high':'low']=100+3*side;
  }else{
   f.m3[0][side>0?'high':'low']=100+side*.5;
   for(const [seconds,center] of [[300,price],[900,100+4*side]])
    f.zones.push({side:-side,seconds,formed:start,retiredAt:0,low:center-.25,high:center+.25});
  }
  Object.assign(f.bars[11],{close:100-2*side,high:102,low:98});
  c.MADualAnalyze(f.bars,f.r,180,[{time:f.closed-60}],[counter?100+3*side:100],f.m3,f.m5,f.h1,f.zones,[],.01,f.closed+180,events,facts,steps,[],start);
  const grade=counter?1:2,rank='CBAS'[grade];
  assert.deepEqual(events.map(e=>[e.type,e.grade]),[[1,grade],[3,grade]]);
  const tag=counter?'逆行・M3雲とM5に逆行':'M5反対帯内',before=JSON.stringify([events,facts]);
  const signal={events:events.slice(0,1),facts:facts.slice(0,1)};
  const muted=journal();muted.M3MinimumNoticeRank=grade+1;assert(record(muted,signal,180,f.closed));assert.equal(muted.alerts.length,0);
  assert(record(c,signal,60,f.closed));assert.equal(c.alerts.length,0);
  assert(record(c,signal,180,f.closed));assert(record(c,{events,facts},180,f.closed+180));
  assert.deepEqual(c.alerts.filter(x=>x==='sound'),['sound','sound']);
  assert(c.alerts[0].includes((side>0?'BULL':'BEAR')+' '+rank+' 新規 '));assert(c.alerts[0].includes(tag));
  assert(c.alerts[2].includes(rank+' 撤回'));assert(c.alerts[2].includes('（初回 '+tag+'）'));
  assert.equal(c.dualReceipts.length,3);
  for(const receipt of c.dualReceipts.slice(1)){
   const {event,notificationReserved}=JSON.parse(receipt);
   assert(notificationReserved);assert.equal(event.rank,rank);
   assert.equal(event.counterRecoveryPending,counter);assert.equal(event.m5OverlapBreak,!counter);
   assert(!receipt.includes(tag));
  }
  assert.equal(JSON.stringify([events,facts]),before);
 }
});
test('v5 uses a new ledger and never replays pre-attachment signals or withdraws an older reservation',()=>{
 const c=journal(),now=1800000000;
 const source=fs.readFileSync('mt5/home/MAEarlyDualView.mqh','utf8');
 assert.match(source,/dualScope="early-dual-v5\|"\+earlyScope/);
 assert.equal(c.DualPrefix(60),'dual-v5:M1:');assert.equal(c.DualPrefix(180),'dual-v5:M3:');
 const e={source:now-180,closed:now,episode:now,side:-1,type:1,grade:2,boundary:101};
 c.earlyBaseline=now;
 assert(record(c,{events:[e],facts:[{setup:1}]},180,now));
 assert.equal(c.lines.length,1);assert.equal(c.alerts.length,0);
 c.dualIDs.push('dual-v3:M3:'+c.EarlyID(e));
 c.dualReceipts.push('{"notificationReserved":true,"withdrawalClose":101,"rank":"A","deliveryReceipt":false}');
 const end={...e,source:now,closed:now+180,type:3};
 c.dualClosed=end.closed;
 assert(!c.DualEligible([end],0,180,end.closed+1));
 c.dualIDs[0]='dual-v4:M3:'+c.EarlyID(e);
 assert(!c.DualEligible([end],0,180,end.closed+1));
 c.dualIDs[0]=c.DualPrefix(180)+c.EarlyID(e);
 assert(c.DualEligible([end],0,180,end.closed+1));
});
test('no M1 fallback, no B at optional A, no old, disabled or unjournaled alerts',()=>{
 const f=fixture(180),a=run(f);
 for(const state of [{earlyNotify:false},{dualReady:false},{earlyBaseline:f.closed},{M3MinimumNoticeRank:3},{FileOpen:()=>-1},{FileWriteString:()=>2}]){
  const c=journal();Object.assign(c,state);record(c,a,180,f.closed);assert.equal(c.alerts.length,0);
 }
 const c=journal();assert(record(c,a,180,f.closed+180));assert.equal(c.alerts.length,0);
 a.events[0].grade=1;const d=journal();d.M3MinimumNoticeRank=2;assert(record(d,a,180,f.closed));assert.equal(d.alerts.length,0);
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
 assert.equal(obj.dual.spec,'early-dual-v5');
 assert.equal(obj.dual.m3Events[0].spec,'early-dual-v5');assert.equal(obj.dual.m3Events[0].entryM3ClosedServerTime,f.closed);
 assert.equal(obj.dual.m3Events[0].zonePolicy,'CONTEXT_ONLY');
 assert.equal(obj.dual.observedReceipts[0].event.id,obj.dual.m3Events[0].id);assert.equal(obj.dual.m3Candles.length,20);
 out='';c.dualReady=false;c.ExportDual(1);assert.equal(JSON.parse('{'+out.slice(1)+'}').dual.m3Cloud,null);
 out='';c.EarlyMode=1;c.CompactM1Cautions=true;c.earlyClassic=[{...a.events[0],grade:1,spaceR:.3}];c.ExportDual(1);
 const keep=JSON.parse('{'+out.slice(1)+'}');
 assert.equal(keep.mode,'M3_KEEP_M1');assert.equal(keep.dual.minimumNoticeRank,'B');assert.equal(keep.dual.displaySpec,'early-v3');
 assert.deepEqual(keep.dual.classicMarkerCautions,[]);
 c.earlyClassic.push({...c.earlyClassic[0],closed:f.closed+180});
 out='';c.ExportDual(1);assert.equal(JSON.parse('{'+out.slice(1)+'}').dual.classicMarkerCautions[0].reason,'REPEAT');
 for(const [p,frame] of [[3,'M3'],[5,'M5'],[16385,'H1'],[49153,'MN1'],[1,'M1']]){
  c._Period=p;out='';c.ExportDual(1);
  const saved=JSON.parse('{'+out.slice(1)+'}');
  assert.equal(saved.mode,'M3_KEEP_M1');assert.equal(saved.dual.displayFrame,frame);
  assert.deepEqual(saved.dual.markerSources,p===1?['M1','M3']:['M3']);
  assert.equal(saved.dual.displaySpec,p===1?'early-v3':'early-dual-v5');
  assert.equal(saved.dual.noticeFrame,'M3');assert.deepEqual(saved.dual.m3Events,keep.dual.m3Events);
  assert.deepEqual(saved.dual.observedReceipts,keep.dual.observedReceipts);
 }
 out='';c.EarlyMode=0;c.ExportDual(1);assert.deepEqual(JSON.parse('{'+out.slice(1)+'}'),{mode:'CLASSIC_M1'});
});
test('M1 display with M3 notifications by default, M3 comes from closed native history, old IDs and AI settings stay separate',()=>{
 const read=n=>fs.readFileSync('mt5/home/'+n,'utf8');
 assert.match(read('MultiAnalyzerGoldHome.mq5'),/input MAEarlyMode EarlyMode=MA_EARLY_M3_KEEP;/);
 assert.match(read('MultiAnalyzerGoldHome.mq5'),/input int M3MinimumNoticeRank=1;/);
 assert.match(read('MultiAnalyzerGoldHome.mq5'),/input int EarlyMinimumNoticeRank=2;/);
 assert.match(read('MultiAnalyzerGoldHome.mq5'),/input bool InitialEarlyNotifications=true;/);
 const source=read('MAEarlyView.mqh');
 assert.match(source,/CopyRates\(_Symbol,tf,1,count,c\)/);
 assert.match(source,/reserved=EarlyMode==MA_EARLY_CLASSIC&&earlyNotify&&eligible/);
 assert.match(source,/earlyScope="early-v3\|"/);
 assert.equal((source.match(/EarlyHash\("early-v2"\+StringSubstr\(earlyScope,8\)\)\+"\.lease"/g)||[]).length,2);
 assert.match(read('MAEarlyDualView.mqh'),/EarlyRates\(PERIOD_M3,/);
 assert.doesNotMatch(read('MAEarlyDualView.mqh'),/ApplyAiSettings|OrderSend|SendMail|SendNotification|WebRequest/);
});
test('original M1 cautions only use prior entries and never erase A/S or change grade',()=>{
 const c=load(),first={type:1,closed:1000,side:1,price:100,atrBefore:1,grade:1,zoneSeconds:0,spaceR:.5};
 const entries=[first,{...first,closed:1240,spaceR:.75},{...first,closed:1420,spaceR:.8},{...first,grade:2,closed:1600}];
 const input=JSON.stringify(entries);
 const legacy=load('v4');
 assert.deepEqual(entries.map((_,i)=>legacy.MADualCaution(entries,i)),[1,0,2,0]);
 assert.deepEqual(entries.map((_,i)=>c.MADualCaution(entries,i)),[0,2,2,0]);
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
test('v4 M3 pullback required a covered VWAP, prior cloud and prior EMA touch',()=>{
 const f=fixture(180),c=load('v4');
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
function pairFixture(side=1,variant='v5') {
 const f=fixture(180,16,side),first=f.bars[9],next=f.bars[10];
 const toPrice=x=>100+side*x;
 function paint(b,o,h,l,p){
  Object.assign(b,{open:toPrice(o),high:toPrice(side>0?h:l),low:toPrice(side>0?l:h),close:toPrice(p)});
 }
 if(variant==='v4'){
  paint(first,-.2,.42,-.54,.18);paint(next,.18,.34,-.37,.31);
 }else{
  // Combined progress >0.8 ATR and a fresh swing crossing, while the
  // second close stays inside the wick and has <0.35 ATR body.
  paint(first,-.5,.65,-.59,.18);paint(next,.18,.57,-.37,.51);
  f.m3[0][side>0?'high':'low']=toPrice(.48);
 }
 Object.assign(f.r[9],{e5:toPrice(.03),e13:toPrice(.05),e21:100});
 Object.assign(f.r[10],{e5:toPrice(.13),e13:toPrice(.09),e21:toPrice(.02),volumeRatio:1});
 f.classic=[];
 const c=load(variant),m1=[{time:f.closed-60}],prior=toPrice(-.42);
 f.check=(cutoff=f.closed,vwap=prior,steps=[])=>{
  const events=[],facts=[],holds=[];
  c.MADualAnalyze(f.bars,f.r,180,m1,[vwap],f.m3,f.m5,f.h1,f.zones,f.classic,.01,cutoff,events,facts,steps,holds);
  return structuredClone({events,facts,holds});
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
  assert.equal(x.reference,f.bars[9].close);assert.equal(info.setup,5);assert(info.pairMoveATR>.8&&x.bodyATR<.35);
  f.bars[11].high=140;f.bars[11].low=60;f.bars[11].close=140;f.m5.push({...f.parent,closed:f.closed+1,alignment:-side});
  assert.deepEqual(f.check(),a);
  const c=load(),saved=JSON.parse(c.DualEventJson(x,info,180));
  assert.equal(saved.trigger,'M3_PULLBACK_HOLD');assert.equal(saved.pairMoveATR,info.pairMoveATR);
  assert.match(saved.id,/^dual-v5:M3:/);assert.equal(saved.rank,'B');
  c.dualClosed=f.closed;assert(c.DualEligible(a.events,0,180,f.closed+1));
  c.M3MinimumNoticeRank=2;assert(!c.DualEligible(a.events,0,180,f.closed+1));
 }
});
test('the pair needs a real retest, higher low, fresh crossing, closed parent and fresh activity, not free space',()=>{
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
  f=>f.m3[0].high=100.52,
  f=>f.m3[0].high=100.15
 ];
 for(const change of variants){const f=pairFixture();change(f);assert.equal(f.check().events.length,0,String(change));}
 const roomChanges=[
  f=>f.m5[0].high=100.7,
  f=>f.h1[0].high=f.m5[0].high=0,
  f=>f.zones.push({side:-1,formed:f.closed,retiredAt:0,seconds:900,low:100.29,high:101})
 ];
 for(const change of roomChanges){
  const f=pairFixture(),old=pairFixture(1,'v4');change(f);change(old);
  assert.equal(old.check().events.length,0,String(change));
  const current=f.check();assert.deepEqual(current.events.map(e=>[e.type,e.grade]),[[1,1]]);
  assert.deepEqual(current.holds,[]);
 }
 const f=pairFixture();assert.equal(f.check(f.closed,0).events.length,0);assert.equal(f.check(f.closed,100.26).events.length,0);
 f.zones.push({side:-1,formed:f.closed+1,retiredAt:0,seconds:900,low:100.29,high:101});
 assert.equal(f.check().events.length,1);
});
test('v4 room holds and v5 non-signal holds require exact confirmed structure on both sides',()=>{
 for(const side of [1,-1]){
  const f=pairFixture(side,'v4'),steps=f.bars.map(b=>({closed:b.time+180,side,breached:false}));
  const seen=(cutoff=f.closed)=>f.check(cutoff,undefined,steps);
  const regular=seen();assert.equal(regular.events.length,1);assert.deepEqual(regular.holds,[]);
  const zone={side:-side,formed:f.closed,retiredAt:0,seconds:900,low:99.5,high:100.5};
  f.zones.push(zone);
  const blocked=seen();assert.deepEqual(blocked.events,[]);assert.deepEqual(blocked.facts,[]);
  const current=pairFixture(side);
  current.zones.push({...zone,low:99,high:101});
  const atBand=()=>current.check(current.closed,undefined,steps);
  assert.equal(atBand().events.length,1);assert.deepEqual(atBand().holds,[]);
  current.m3[0][side>0?'high':'low']=100+side*.7;
  assert.deepEqual(atBand().events,[]);assert.equal(atBand().holds.length,1);
  steps[10].breached=true;assert.deepEqual(atBand().holds,[]);steps[10].breached=false;
  assert.equal(blocked.holds.length,1);
  const h=blocked.holds[0];assert.equal(h.closed,f.closed);assert.equal(h.side,side);assert(h.inside);
  assert.equal(h.spaceR,0);assert(!('grade' in h));assert(!('type' in h));
  assert.deepEqual(seen(f.closed-1).holds,[]);assert.deepEqual(f.check().holds,[]);
  for(const change of [{breached:true},{side:-side},{side:0},{closed:f.closed+180}]){
   const copy=structuredClone(steps);Object.assign(copy[10],change);
   assert.deepEqual(f.check(f.closed,undefined,copy).holds,[]);
  }
  zone.formed++;assert.deepEqual(seen(),regular);
  const key=side>0?'high':'low';f.m5[0][key]=100+side*.6;
  const near=seen();assert.equal(near.events.length,0);assert.equal(near.holds.length,1);
  assert(!near.holds[0].inside);assert(near.holds[0].spaceR>0&&near.holds[0].spaceR<.75);
  f.h1[0][key]=f.m5[0][key]=0;assert.deepEqual(seen().holds,[]);
  const c=load(),s=steps[10];
  assert(c.MADualHoldOK(h,s,f.closed-720,f.closed-720));
  assert(!c.MADualHoldOK(h,s,f.closed-719,0));assert(!c.MADualHoldOK(h,s,0,f.closed-719));
  assert(!c.MADualHoldOK({...h,spaceR:.75},s,0,0));
  assert(!c.MADualHoldOK({...h,spaceR:-1},s,0,0));
 }
});
test('M3 context exports only later, contiguous evidence without rewriting the event or reserving a notification',()=>{
 for(const side of [1,-1]){
  const c=load(),f=pairFixture(side),{events,facts}=f.check(),e=events[0],next=f.bars[11];
  let out='';
  Object.assign(c,{AiWrite:(_,s)=>out+=s,earlyReady:true,dualMain:events,dualMainFacts:facts,
   dualClosed:f.closed,earlyProcessed:f.closed+180,dualM3:f.bars,
   dualHolds:[{side,closed:f.closed-720,spaceR:0,price:100,pairMoveATR:.5,inside:true}]});
  const read=()=>{out='';c.ExportDualContext(1);return JSON.parse('{'+out.slice(1)+'}').m3Context;};
  const initial=c.DualEventJson(e,facts[0],180);
  assert.equal(read().reviews[0].nextM3,null);assert(!read().notificationEnabled);assert(!read().showHolds);
  assert.equal(read().holds[0].reason,'IN_OPPOSING_ZONE');assert(!('rank' in read().holds[0]));
  c.dualClosed+=180;next.close=e.price+side*2;
  assert.deepEqual(read().reviews[0].nextM3,{confirmedServerTime:f.closed+180,directionalPriceChange:2});
  c.earlyProcessed--;assert.equal(read().reviews[0].nextM3,null);c.earlyProcessed++;
  next.time++;assert.equal(read().reviews[0].nextM3,null);next.time--;
  next.tick_volume=0;assert.equal(read().reviews[0].nextM3,null);
  assert.equal(c.DualEventJson(e,facts[0],180),initial);assert.deepEqual(c.dualIDs,[]);
  facts[0].vwap=e.price+side*.25;assert.equal(read().reviews[0].nearVWAP,true);
  facts[0].vwap=e.price+side*.26;assert.equal(read().reviews[0].nearVWAP,false);
  facts[0].vwap=0;assert.equal(read().reviews[0].nearVWAP,null);
  c.dualReady=false;assert.deepEqual(read().reviews,[]);assert.deepEqual(read().holds,[]);
 }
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
  // v4 blocked this range exit based on the broad zone's far edge.
  assert.equal(run(f,f.closed,'v4').events.length,0);
  const range=run(f);assert.equal(range.facts[0].setup,1);assert(!range.events[0].structureBreak);
  assert.equal(range.events[0].boundary,100-side*.4);
  const key=side>0?'high':'low';f.m3[0][key]=100+side*.5;
  const a=run(f);assert.equal(a.events.length,1);assert(a.facts[0].breakoutPriority);
  assert.equal(a.facts[0].setup,1);assert.equal(a.events[0].boundary,100-side*.4);
  assert.equal(a.events[0].zoneSeconds,14400);assert.equal(a.events[0].zoneFormed,start);
  f.zones.push({side:-side,seconds:300,formed:f.closed,retiredAt:0,low:100+side-.05,high:100+side+.05});
  assert.equal(run(f,f.closed,'v4').events.length,0);
  const overlap=run(f);assert.equal(overlap.events[0].grade,a.events[0].grade);
  assert.equal(overlap.events[0].boundary,a.events[0].boundary);assert(overlap.facts[0].insideBand);
 }
});
test('a countertrend reaction requires price evidence and keeps its original rank and tag',()=>{
 const f=fixture(180);f.zones.push({side:1,seconds:900,formed:start,retiredAt:0,low:99,high:100.2});
 f.m3[0].cloud=-1;f.m5[0].alignment=-1;f.r[10].e21=102;
 const out=[],facts=[],c=load();
 const check=ctx=>ctx.MADualAnalyze(f.bars,f.r,180,[{time:f.closed-60}],[103],f.m3,f.m5,f.h1,f.zones,[],.01,f.closed,out,facts);
 check(load('v4'));assert.equal(facts[0].setup,2);
 check(c);assert.deepEqual(out,[]);
 f.bars[5].high=103;f.r[10].e21=100.2;
 check(c);assert.equal(out.length,1);assert.equal(out[0].grade,1);assert.equal(facts[0].setup,6);
 assert.equal(JSON.parse(c.DualEventJson(out[0],facts[0],180)).trigger,'PRICE_REVERSAL');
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

function warningFixture(side) {
 const f=fixture(180,12,side),price=f.bars[10].close;
 // Structure already crossed on the last close, no fresh crossing or
 // activity expansion. A genuine v5 signal must take priority over A!.
 f.m3[0][side>0?'high':'low']=100-side*.05;
 f.r[10].volumeRatio=1.1;
 f.zones.push({side:-side,seconds:900,formed:start,retiredAt:0,low:price-.25,high:price+.25});
 const m1=fixture(60).bars.slice(0,7),vwap=m1.map(()=>100);
 m1.forEach((b,i)=>b.time=f.closed+(i-4)*60);
 function check(c,cutoff=f.closed,parentsFrom=start) {
  const events=[],facts=[],holds=[];
  c.MADualAnalyze(f.bars,f.r,180,m1,vwap,f.m3,f.m5,f.h1,f.zones,[],.01,cutoff,events,facts,[],holds,parentsFrom);
  return structuredClone({events,facts,holds,warnings:c.dualWarnings});
 }
 return {...f,m1,vwap,check};
}
test('M3 warning requires a directional VWAP cross, confirmed break, full evidence and 12-minute spacing on either side',()=>{
 const c=load();
 for(const side of [-1,1]){
  const {closed,m1,vwap}=warningFixture(side);
  const e={side,closed,price:100+side,opposingZone:true,spaceR:0,structureBreak:true,m5Aligned:true,
   cloudContext:true,atrBefore:1,bodyATR:.8,closePosition:.8};
  const ok=({event={},info={},fast=true,minutes=m1,values=vwap,j=3,prev=100,warning=0,signal=0}={})=>
   c.MAM3WarningOK({...e,...event},{setup:1,vwap:100,...info},fast,minutes,values,j,prev,warning,signal);
  assert(ok());assert(ok({info:{setup:4},prev:100-side,warning:closed-720,signal:closed-720}));
  for(const event of [{bodyATR:.799},{closePosition:.799},{atrBefore:0},{price:100},{price:100-side},
   {structureBreak:false},{m5Aligned:false},{cloudContext:false},{spaceR:.1},{opposingZone:false}])assert(!ok({event}));
  for(const info of [{setup:2},{setup:3},{setup:5},{drive:true},{vwap:0}])assert(!ok({info}));
  for(const args of [{prev:0},{prev:100+side*.1},{fast:false},{signal:closed-719},{warning:closed-719},
   {j:2},{j:m1.length},{values:vwap.slice(1)},{values:[0,...vwap.slice(1)]}])assert(!ok(args));
  // The prior close belongs to the prior VWAP, even when the two VWAPs move apart.
  assert(ok({prev:100+side*.1,values:[100+side*.2,...vwap.slice(1)]}));
  for(let k=0;k<4;k++)for(const field of ['time','tick_volume']){
   const minutes=structuredClone(m1);minutes[k][field]=0;assert(!ok({minutes}));
  }
  const midnight=Math.floor(start/86400)*86400;
  const minutes=m1.map((b,i)=>({...b,time:midnight+60*(i-1)}));
  assert(!ok({minutes,event:{closed:midnight+180}}));
 }
});
test('M3 context warnings stay separate from entries and cannot suppress the next valid regular signal',()=>{
 for(const side of [-1,1]){
  const f=warningFixture(side),c=load();
  const expanded=warningFixture(side);expanded.r[10].volumeRatio=1.5;
  const qualified=expanded.check(c);assert.equal(qualified.events.length,1);assert.deepEqual(qualified.warnings,[]);
  const {warnings,...empty}=f.check(c);
  assert.deepEqual(empty,{events:[],facts:[],holds:[]});assert.equal(warnings.length,1);
  const w=warnings[0];assert.equal(w.closed,f.closed);assert.equal(w.side,side);assert.equal(w.price,100+side);
  assert.equal(w.previousVWAP,100);assert.equal(w.previousClose,100);assert.equal(w.spaceR,0);
  assert.deepEqual(f.check(c,f.closed-1).warnings,[]); // clears the previous pass
  for(const parent of [0,f.closed+1])assert.deepEqual(f.check(c,f.closed,parent).warnings,[]);
  const late=f.move(11,side,101.75);f.r[11].e5=100+side*1.2;
  f.m3.push({...f.m3[0],closed:late});
  const {warnings:again,...normal}=f.check(c,late);assert.deepEqual(again,warnings);
  assert.deepEqual(normal.events.map(e=>[e.type,e.closed,e.side]),[[1,late,side]]);
  c.MAM3WarningOK=()=>false;
  assert.deepEqual(f.check(c,late),{...normal,warnings:[]});
  const pivot=warningFixture(side);pivot.zones.length=0;
  pivot.m5[0][side>0?'high':'low']=w.price;
  assert.deepEqual(pivot.check(load()),{...empty,warnings:[]});
 }
});
test('M3 warning notifications require a current post-baseline close and a successful journal commit',()=>{
 for(const side of [1,-1]){
  const f=warningFixture(side),c=journal(),{closed}=f,w=f.check(c).warnings[0];
  c.dualClosed=closed;
  for(const age of [0,90])assert(c.M3WarningEligible(w,closed+age));
  for(const age of [-1,91])assert(!c.M3WarningEligible(w,closed+age));
  for(const config of [{EarlyMode:0},{NotifyM3Warnings:false},{earlyNotify:false},{M3MinimumNoticeRank:3},
   {dualReady:false},{earlyBaseline:closed},{earlyBaseline:0},{dualClosed:closed+180}]){
   const x=Object.assign(journal(),{dualClosed:closed,dualWarnings:[w]},config);
   assert(!x.M3WarningEligible(w,closed));assert(x.RecordM3Warnings(1,closed,{bid:100,ask:100.1}));
   assert.deepEqual(x.alerts,[]);assert(!x.dualReceipts.some(r=>JSON.parse(r).notificationReserved));
  }
  assert(c.RecordM3Warnings(closed,closed,{}));assert.equal(c.lines.length,1);
  c.FileWriteString=()=>0;assert(!c.RecordM3Warnings(1,closed,{bid:100,ask:100.1}));
  assert.deepEqual(c.alerts,[]);assert.deepEqual(c.dualIDs,[]);
 }
});
test('M3 warning receipt survives ledger restore once, stays distinct from regular entries and exports as a separate event',()=>{
 for(const side of [-1,1]){
  const c=journal(),f=warningFixture(side),w=f.check(c).warnings[0],label=side>0?'BULL':'BEAR';
  const observe=x=>x.RecordM3Warnings(1,f.closed+1,{bid:100,ask:100.1});
  c.dualClosed=f.closed;
  assert(observe(c));assert(observe(c));assert.equal(c.alerts.length,2);assert(c.alerts[0].includes('M3 '+label+' A!'));
  const receipt=JSON.parse(c.dualReceipts[0]),e=receipt.event;
  assert.equal(e.id,c.M3WarningID(w));assert.equal(e.event,'WARNING');assert.equal(e.rank,'A!');
  assert.equal(e.side,label);assert.equal(e.isEntry,false);assert.equal(e.confirmedServerTime,f.closed);
  assert.equal(receipt.notificationReserved,true);assert.equal(receipt.deliveryReceipt,false);
  const x=journal(c.lines);assert(x.restore());x.dualClosed=f.closed;x.dualWarnings=[w];
  assert(observe(x));assert.deepEqual(x.alerts,[]);assert.equal(x.lines.length,2);
  const regular=run(fixture(180,12,side),f.closed);
  assert(!x.DualWasReserved(regular.events[0]));
  let out='';
  Object.assign(x,{AiWrite:(_,s)=>out+=s,earlyReady:true,earlyProcessed:f.closed,dualCloud:side,dualAlignment:side,
   dualQuality:'OK',earlyStoreOK:true,dualWritable:true,dualConflicts:0,dualFastThrough:1,dualMainThrough:f.closed,
   dualFiltered:[],dualFastFacts:[],dualMain:[],dualMainFacts:[],dualM3:f.bars.slice(0,11)});
  const read=()=>{out='';x.ExportDual(1);return JSON.parse('{'+out.slice(1)+'}').dual;};
  const saved=read();assert.deepEqual(saved.m3Events,[]);assert.deepEqual(saved.observedReceipts,[receipt]);
  assert.deepEqual(saved.m3Warnings,{spec:'m3-warning-v1',reconstructedHistory:true,show:true,notify:true,events:[e]});
  assert.equal(saved.writerStatus,'READY');assert(saved.ledgerWritable);
  x.dualWritable=false;assert.equal(read().writerStatus,'LEDGER_UNAVAILABLE');
  x.earlyLease=x.INVALID_HANDLE;x.earlyStoreOK=false;
  const noLease=read();assert.equal(noLease.writerStatus,'LEASE_UNAVAILABLE');assert(!noLease.ledgerWritable);
  assert.deepEqual(noLease.m3Warnings.events,[e]);assert.deepEqual(x.alerts,[]);
  x.earlyProcessed--;assert.deepEqual(read().m3Warnings.events,[]);x.earlyProcessed++;
  x.dualReady=false;assert.deepEqual(read().m3Warnings.events,[]);assert.deepEqual(read().observedReceipts,[receipt]);
 }
});

test('M3 WATCH uses only closed, consecutive bars, prior ATR, fresh EMA and three-bar reclaim in both directions',()=>{
 for(const side of [1,-1]){
  const c=load(),n=154,end=180*n;
  const bars=Array.from({length:n},(_,i)=>({time:180*i,tick_volume:1,open:100,close:100,high:100.2,low:99.8}));
  const rows=bars.map(()=>({e13:100,ready:true,atr:1}));
  const set=(i,a,b)=>Object.assign(bars[i],{open:100+side*a,close:100+side*b,
   high:Math.max(100+side*a,100+side*b)+.05,low:Math.min(100+side*a,100+side*b)-.05});
  set(134,2,2);set(136,2,2);set(138,2,2);
  set(144,0,1);set(146,0,2);set(148,0,3);
  rows[144].atr=10;
  const get=(until=end)=>{const out=[];c.MAM3Recoveries(bars,rows,until,out);return out;};
  const first=145*180;
  assert.equal(get(first-1).length,0);
  const x=get(first)[0];
  assert.equal(x.side,side);assert.equal(x.closed,first);assert.equal(x.bodyATR,1);assert.equal(x.priorMoveATR,2);
  assert.equal(x.reference,100+side*.2);
  assert.deepEqual(get().map(s=>s.closed),[first,first+720]);
  for(const [obj,k,v] of [[bars[134],'close',100+side],[bars[142],'tick_volume',0],
    [bars[139],'time',1],[bars[143],side>0?'high':'low',100+side],[rows[143],'e13',100-side],
    [rows[144],'e13',100+side],[rows[143],'atr',2],[bars[144],side>0?'high':'low',100+side*2]]){
   const old=obj[k];obj[k]=v;assert.equal(get(first).length,0,k);obj[k]=old;
  }
  let json='';Object.assign(c,{earlyReady:true,earlyProcessed:first,dualClosed:end,dualRecoveries:get(),AiWrite:(_,t)=>json+=t});
  c.ExportM3Recoveries(1);
  const block=JSON.parse('{"ok":true'+json+'}').m3Recoveries;
  assert.equal(block.show,false);assert.equal(block.notify,false);assert.equal(block.events.length,1);
  assert.equal(block.events[0].event,'WATCH');assert.equal(block.events[0].isEntry,false);
  assert.equal(block.events[0].rank,null);assert.equal(block.events[0].confirmedServerTime,first);
 }
});
test('M3 WATCH is opt-in, fresh, journalled once and suppressed when another same-side notification wins',()=>{
 const f=fixture(180),a=run(f),e=a.events[0],now=f.closed,t={bid:100,ask:101};
 const s={closed:now,side:e.side,price:101,bodyATR:1,priorMoveATR:2,closePosition:.9,reference:100,ema13:100};
 const prepare=(overrides={})=>Object.assign(journal(),{dualClosed:now,dualRecoveries:[s],NotifyM3Recovery:true},overrides);
 for(const overrides of [{EarlyMode:0},{dualReady:false},{earlyBaseline:now},{earlyNotify:false},{NotifyM3Recovery:false},
   {M3MinimumNoticeRank:3},{dualClosed:now-180}]){
  const c=prepare(overrides);assert(c.RecordM3Recovery(1,now,t));assert.equal(c.lines.length,1);assert.equal(c.alerts.length,0);
 }
 const c=prepare();
 for(const [through,time] of [[1,now-1],[1,now+91],[now,now]])assert(c.RecordM3Recovery(through,time,t));
 assert.equal(c.alerts.length,0);
 c.FileSeek=()=>false;assert.equal(c.RecordM3Recovery(1,now,t),false);assert.equal(c.alerts.length,0);
 c.FileSeek=()=>true;assert(c.RecordM3Recovery(1,now+90,t));assert(c.RecordM3Recovery(1,now+90,t));
 assert.equal(c.alerts.length,2);assert.match(c.alerts[0],/M3 反転候補/);
 const restored=journal(c.lines);Object.assign(restored,{dualClosed:now,dualRecoveries:[s],NotifyM3Recovery:true});
 assert(restored.restore());assert(restored.RecordM3Recovery(1,now,t));assert.equal(restored.alerts.length,0);
 const normal=prepare({dualMain:a.events});assert(record(normal,a,180,now));assert.equal(normal.alerts.length,2);
 assert(normal.RecordM3Recovery(1,now,t));assert.equal(normal.alerts.length,2);
 const warning=prepare({dualWarnings:[{...s,vwap:100,previousVWAP:100,previousClose:99,setup:1,atrBefore:1,volumeRatio:1,spaceR:0}]});assert(warning.RecordM3Warnings(1,now,t));
 assert(warning.RecordM3Recovery(1,now,t));assert.equal(warning.alerts.length,2);
});
function focusJournal(side=1,options={},lines) {
 const closed=start+11*180;
 const s={closed,side,kind:side>0?1:2,price:100+side,reference:100+side*.5,extreme:100-side,atrBefore:.75};
 return Object.assign(journal(lines),{_Symbol:'GOLD',earlyReady:true,earlyProcessed:closed,dualClosed:closed,
  M3FocusOnly:true,dualFocus:[s],M3MinimumNoticeRank:3},options);
}
test('GOLD focus accepts only a fresh current observation with an available lease and records OFF or AGE without sending',()=>{
 const t={bid:100,ask:100.1},closed=start+11*180;
 for(const options of [{M3FocusOnly:false},{_Symbol:'GOLD#'},{_Symbol:'EURUSD'},{EarlyMode:0},{dualReady:false},
  {dualClosed:closed+180},{earlyBaseline:closed},{earlyBaseline:0},{earlyLease:-1},{earlyStoreOK:false},{dualFocus:[]}]){
  const c=focusJournal(1,options);
  assert(c.RecordM3Focus(1,closed,t));assert.deepEqual(c.alerts,[]);assert.equal(c.lines.length,1);
 }
 const c=focusJournal();
 assert(c.RecordM3Focus(1,closed-1,t));assert(c.RecordM3Focus(closed,closed,t));assert.equal(c.lines.length,1);
 for(const [earlyNotify,age,reason] of [[false,0,'OFF'],[true,91,'AGE']]){
  const x=focusJournal(1,{earlyNotify});assert(x.RecordM3Focus(1,closed+age,t));
  const receipt=JSON.parse(x.dualReceipts[0]);assert.equal(receipt.suppression,reason);
  assert(!receipt.notificationReserved);assert.deepEqual(x.alerts,[]);
 }
});
test('focus can keep breakouts visible while reserving popups only for reversals of either direction',()=>{
 for(const side of [1,-1])for(const kind of [1,2]){
  const c=focusJournal(side,{M3FocusBreakoutPopup:false});
  c.dualFocus[0].kind=kind;
  assert(c.RecordM3Focus(1,c.dualClosed,{bid:99,ask:100}));
  const r=JSON.parse(c.dualReceipts[0]);
  assert.equal(r.suppression,kind===1?'NONE':'DISPLAY_ONLY');
  assert.equal(r.notificationReserved,kind===1);
  assert.equal(c.alerts.length,kind===1?2:0);
  c.M3FocusBreakoutPopup=true;
  assert(c.RecordM3Focus(1,c.dualClosed,{bid:99,ask:100}));
  assert.equal(c.alerts.length,kind===1?2:0);
 }
});
test('focus WATCH ignores regular rank, commits before popup and is deduplicated across history changes and restarts',()=>{
 for(const side of [1,-1]){
  const c=focusJournal(side),s=c.dualFocus[0],t={bid:100,ask:100.1},label=side>0?'BULL':'BEAR';
  const observe=x=>x.RecordM3Focus(1,s.closed+90,t);
  c.FileSeek=()=>false;assert(!observe(c));assert.deepEqual(c.alerts,[]);assert.equal(c.lines.length,1);
  c.FileSeek=()=>true;assert(observe(c));assert(observe(c));
  assert.equal(c.alerts.length,2);assert.equal(c.alerts[1],'sound');assert.equal(c.dualReceipts.length,1);
  assert(c.alerts[0].includes('GOLD 確定M3 厳選 '+label+(side>0?' 反転候補':' 初動突破')));
  assert(c.alerts[0].includes('発注・保有指示なし'));
  const r=JSON.parse(c.dualReceipts[0]),e=r.event;
  assert.equal(e.id,'m3-focus-v1:M3:'+s.closed+':'+side+':MOVE:WATCH');
  assert.equal(e.side,label);assert.equal(e.rank,null);assert.equal(e.event,'WATCH');assert.equal(e.isEntry,false);
  assert.equal(e.setup,side>0?'REVERSAL':'BREAKOUT');assert.equal(e.confirmedServerTime,s.closed);
  assert.equal(r.observedServerTime,s.closed+90);assert.equal(r.bid,t.bid);assert.equal(r.ask,t.ask);
  assert(r.notificationReserved);assert(!r.deliveryReceipt);
  const restored=focusJournal(side,{},c.lines);assert(restored.restore());
  restored.dualFocus[0].kind=3-s.kind;assert(observe(restored));assert.deepEqual(restored.alerts,[]);
  assert.deepEqual(restored.dualReceipts.map(JSON.parse),[r]);
  assert(!restored.DualWasReserved(run(fixture(180,12,side)).events[0]));
 }
});
test('focus suppresses regular entries, warnings and recovery while preserving withdrawals of formerly reserved entries only',()=>{
 for(const side of [-1,1]){
  const f=fixture(180,20,side),t={bid:100,ask:100.1};
  Object.assign(f.bars[11],{close:100-side,high:101,low:99});
  const a=run(f),[e,end]=a.events;assert.equal(end.type,3);
  const w=warningFixture(side).check(load()).warnings[0];
  const c=focusJournal(side,{M3MinimumNoticeRank:1,NotifyM3Recovery:true,dualWarnings:[w],dualRecoveries:[{closed:e.closed,side}]});
  assert(record(c,a,180,e.closed));assert(c.RecordM3Warnings(1,e.closed,t));assert(c.RecordM3Recovery(1,e.closed,t));
  assert.deepEqual(c.alerts,[]);assert.deepEqual(c.dualReceipts.map(x=>JSON.parse(x).suppression),['FOCUS_ONLY','FOCUS_ONLY']);
  assert(c.RecordM3Focus(1,e.closed,t));assert.equal(c.alerts.length,2);
  c.dualClosed=end.closed;assert(!c.DualEligible(a.events,1,180,end.closed));
  const existing=focusJournal(side,{M3FocusOnly:false,M3MinimumNoticeRank:1});
  assert(record(existing,a,180,e.closed));assert.equal(existing.alerts.length,2);
  existing.M3FocusOnly=true;existing.dualClosed=end.closed;
  assert(existing.DualEligible(a.events,1,180,end.closed));
  assert(existing.RecordDualLane(a.events,a.facts,180,e.closed,end.closed,t));
  assert.equal(existing.alerts.length,4);assert.match(existing.alerts[2],/撤回/);
 }
});
test('GOLD focus exports reconstructed events even when opted out, separately from real observations',()=>{
 let text='';
 const c=focusJournal(1,{M3FocusOnly:false,AiWrite:(_,s)=>text+=s,dualCloud:1,dualAlignment:1,dualQuality:'OK',
  dualWritable:true,dualConflicts:0,dualFastThrough:1,dualMainThrough:1,dualFiltered:[],dualFastFacts:[],dualMainFacts:[],dualM3:[]});
 const read=()=>{text='';c.ExportDual(1);return JSON.parse('{'+text.slice(1)+'}').dual;};
 const saved=read(),focus=saved.m3Focus;
 assert.equal(focus.spec,'m3-focus-v1');assert(focus.ready&&focus.reconstructedHistory);
 assert(!focus.active&&!focus.notificationEnabled);assert.equal(focus.events.length,1);
 assert.deepEqual(saved.observedReceipts,[]);assert.deepEqual(saved.m3Events,[]);
 c.M3FocusOnly=true;assert(c.RecordM3Focus(1,c.dualClosed,{bid:100,ask:100.1}));
 const active=read();assert(active.m3Focus.active&&active.m3Focus.notificationEnabled&&active.m3Focus.regularNewPopupsSuppressed);
 assert.equal(active.m3MarkerSpec,'m3-focus-v1');assert(active.m3Focus.breakoutPopupEnabled);
 assert(!active.m3Warnings.show&&!active.m3Warnings.notify&&!active.structure.showStructure);
 c.M3FocusBreakoutPopup=false;assert(!read().m3Focus.breakoutPopupEnabled);
 assert.deepEqual(active.observedReceipts[0].event,focus.events[0]);
 c.earlyProcessed--;assert.deepEqual(read().m3Focus.events,[]);c.earlyProcessed++;
 c.dualReady=false;assert(!read().m3Focus.ready);assert.deepEqual(read().m3Focus.events,[]);
 assert.deepEqual(read().observedReceipts,active.observedReceipts);
 c._Symbol='GOLD#';assert.equal(read().m3Focus,undefined);
});
test('busy writer backs off, restores all journals and restarts after the gap without retroactive M3 alerts',()=>{
 for(const mode of [0,1,2,3]){
  const c=journal(),calls=[];let available=false,time=1,tester=true,online=false;
  const reopen=key=>()=>{assert.equal(c[key],'');calls.push(key);return true;};
  Object.assign(c,{earlyLease:-1,EarlyMode:mode,earlyWriterRetryAt:0,earlyDirty:false,
   earlyDay:'d',earlyExitDay:'d',dualDay:'d',earlyScope:'scope',FILE_BIN:32,MAFileSymbol:x=>x,
   earlyBaseline:10,earlyObservationThrough:10,earlyExitObservationThrough:10,dualMainThrough:10,dualFastThrough:10,
   MQLInfoInteger:()=>tester,MQL_TESTER:3,TERMINAL_CONNECTED:7,TerminalInfoInteger:()=>online,
   TimeTradeServer:()=>1001,GetTickCount64:()=>time,
   FileOpen:p=>{assert.match(p,/TEST-.*\.lease$/);calls.push('try');return available?8:-1;},
   EarlyPrepareDay:reopen('earlyDay'),EarlyExitPrepareDay:reopen('earlyExitDay'),DualPrepareDay:reopen('dualDay')});
  c.RetryEarlyWriter();tester=false;c.RetryEarlyWriter();assert.deepEqual(calls,[]);
  online=true;time=30001;c.RetryEarlyWriter();assert.deepEqual(calls,['try']);assert.equal(c.earlyBaseline,10);
  time+=29999;available=true;c.RetryEarlyWriter();assert.equal(c.earlyLease,-1);
  time++;c.RetryEarlyWriter();assert.equal(c.earlyLease,8);assert(c.earlyDirty);
  time+=30000;c.RetryEarlyWriter();
  assert.deepEqual(calls,['try','try','earlyDay','earlyExitDay',...(mode?['dualDay']:[])]);
  for(const k of ['earlyBaseline','earlyObservationThrough','earlyExitObservationThrough','dualMainThrough','dualFastThrough'])assert.equal(c[k],1001);
  c.dualClosed=1000;c.dualWarnings=[{closed:1000,side:1}];
  assert(c.RecordM3Warnings(c.dualMainThrough,1002,{}));assert(!c.alerts.length);assert(!c.dualReceipts.length);
 }
});

test('review-only popup preference preserves the full journal, markers and the original notice rank',()=>{
 for(const side of [1,-1])for(const review of [true,false])for(const minimum of [1,2]){
  const c=journal(),f=fixture(180,12,side),a=run(f,f.closed);
  Object.assign(c,{EarlyMode:1,EarlySound:false,M3ReviewPopupsOnly:true,M3MinimumNoticeRank:minimum});
  a.events[0].grade=1;a.facts[0].reconsider=review?side:0;
  const before=structuredClone(a);
  assert(record(c,a,180,f.closed));assert.deepEqual(a,before);
  assert.equal(c.dualReceipts.length,1);
  const receipt=JSON.parse(c.dualReceipts[0]);
  assert.equal(receipt.notificationReserved,review&&minimum===1);
  if(!review)assert.equal(receipt.suppression,'REVIEW_ONLY');
  assert.equal(c.alerts.length,Number(review&&minimum===1));
  if(c.alerts.length)assert.match(c.alerts[0],side===1?/押し目買い候補/:/戻り売り候補/);
 }
});
