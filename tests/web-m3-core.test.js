'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const {aggregate3,replay,load}=require('../mt5/tests/load-early-dual.cjs');
const View=require('../early-alert-view.js');
// Independent synthetic frames exercise both sides without writing price history.
const M3=require('../early-m3-core.js');
function sample(n=960,origin=Date.UTC(2026,1,3),seed=12){
 let now=origin+n*60000;
 const rng=()=> ((seed= Math.imul(1664525,seed)+1013904223>>>0)/2**32);
 function rates(minutes,count,scale){
  let p=100;
  const step=minutes*60000,end=Math.floor(now/step)*step;
  return Array.from({length:count},(_,i)=>{
   const open=p,close=p+=scale*(rng()-.5);
   return {time:end-(count-i)*step,open,high:Math.max(open,close)+.15*scale*rng(),low:Math.min(open,close)-.15*scale*rng(),close,volume:12+Math.floor(rng()*50)};
  });
 }
 return {m1:rates(1,n,.27),m5:rates(5,384,.7),m15:rates(15,192,.5),h1:rates(60,180,.7),h4:rates(240,90,1),now,point:.01};
}

const frames={m1:60,m5:300,m15:900,h1:3600,h4:14400};
const dir=path.resolve(__dirname,'..');
const origin=Date.UTC(2026,1,3);
test('browser M3 is reproducible from Home sources and works without Node bindings',()=>{
 execFileSync(process.execPath,[path.join(dir,'mt5/build-web-m3.cjs'),'--check']);
 const page=vm.createContext({MultiAnalyzerEarly:require('../early-alert-core.js'),
   MultiAnalyzerEarlyView:View,MultiAnalyzerFeed:require('../market-feed.js')});
 vm.runInContext(fs.readFileSync(path.join(dir,'early-m3-core.js'),'utf8'),page);
 const src=sample(),expected=M3.evaluate(src);
 assert(expected.available);
 const {now,point,...frames}=src;
 assert.deepEqual(M3.evaluate({now,point,frames}),expected);
 assert.deepEqual(structuredClone(page.MultiAnalyzerM3.evaluate(src)),expected);
});

test('matches Home.28 MQL replay on identical data, including episode ends and advisory obstacles',()=>{
 const seen=new Set();
 // Fixed cases exercise both directions, all five v5 setups and ancillary observations.
 for(const seed of [1,4,7,8,14,19,32,34,43]){
  const data=sample(960,origin,seed),original=structuredClone(data),x={point:data.point};
  for(const [k,s] of Object.entries(frames))x[k]=View.checked(data[k],s,data.now,'EXCHANGE_VOLUME');
  x.m3=aggregate3(x.m1);x.starts=x.m1.map(b=>b.time%86400===0);
  const native=replay(x),web=M3.evaluate(data);
  assert.deepEqual(data,original);
  assert.equal(web.available,true);assert.equal(web.through,data.now);
  assert.match(web.version,/^early-dual-v5-web\./);
  assert.equal(web.m3Bars,320);assert.equal(web.realDelivery,false);
  assert.equal(web.events.length,native.main.length);
  for(const [i,e] of web.events.entries()){
   const m=native.main[i],f=native.f3[i];
   assert.equal(e.sourceTime,m.source*1000);assert.equal(e.confirmedAt,m.closed*1000);
   assert.equal(e.confirmedAt-e.sourceTime,180000);assert.equal(e.confirmedAt%180000,0);
   assert.equal(e.episodeConfirmedAt,m.episode*1000);
   assert.equal(e.side,m.side>0?'BULL':'BEAR');assert.equal(e.rank,'CBAS'[m.grade]);
   assert.equal(e.price,m.price);assert.equal(e.withdrawalClose,m.boundary);
   assert.equal(e.type,['','SIGNAL','LEGACY_UPGRADE','INVALIDATED','OPPOSITE','EXPIRED','DATA_GAP','DIRECTIONAL_EXIT'][m.type]);
   assert.equal(e.trigger,{1:'RANGE_BREAK',3:'PULLBACK',4:'DISPLACEMENT',5:'M3_PULLBACK_HOLD',6:'PRICE_REVERSAL'}[f.setup]);
   assert.notEqual(e.trigger,undefined);
   assert.equal(e.zonePolicy,'CONTEXT_ONLY');
   assert.equal(e.insideOpposingBand,!!f.insideBand);
   assert.equal(e.obstacleSpaceR,m.spaceR>=0?m.spaceR:null);
   assert.equal(e.entryDayVWAP,f.vwap||null);assert.equal(e.drive,!!f.drive);
   assert.equal(e.counterReaction,!!f.counterReaction);assert.notEqual(e.rank,'S');
   if(e.type==='SIGNAL'){
    seen.add(e.trigger);
    if(e.drive)seen.add('drive');
    if(e.insideOpposingBand)seen.add(e.side+'_inside');
    if(e.obstacleSpaceR>0&&e.obstacleSpaceR<.75)seen.add('near');
    if(e.counterReaction)seen.add('counter');
   }
   seen.add(e.side);seen.add(e.type);seen.add(e.rank);
  }
  assert.deepEqual(web.structure.map(x=>x.confirmedAt),native.steps.filter(x=>x.change===2).map(x=>x.closed*1000));
  assert.deepEqual(web.warnings.map(x=>x.confirmedAt),native.warnings.map(x=>x.closed*1000));
  assert.deepEqual(web.holds.map(x=>x.confirmedAt),native.holds.map(x=>x.closed*1000));
  if(web.holds.length)seen.add('hold');
  if(web.warnings.length)seen.add('warning');
 }
 for(const key of ['BULL','BEAR','A','B','SIGNAL','DIRECTIONAL_EXIT','OPPOSITE','INVALIDATED','EXPIRED',
  'RANGE_BREAK','PULLBACK','DISPLACEMENT','M3_PULLBACK_HOLD','PRICE_REVERSAL',
  'BULL_inside','BEAR_inside','counter','near','hold','warning','drive'])assert(seen.has(key),key);
});

test('latest watch matches Home on its close only, including neutral compression and both stalls',()=>{
 const native=load();
 for(const [seed,minutes,kind,side] of [
   [1,723,'STALL','BULL'],[7,741,'STALL','BEAR'],
   [2,831,'SQUEEZE','FLAT'],[3,903,'SQUEEZE','BULL'],[7,948,'SQUEEZE','BEAR']
 ]){
  const d=sample(960,origin,seed),now=origin+minutes*60000;
  const bars=aggregate3(View.checked(d.m1,60,now,'EXCHANGE_VOLUME')),watches=[];
  native.MAM3Watches(bars,View.rows(bars),now/1000,watches);
  const last=watches.at(-1);
  assert.equal(last.closed*1000,now);
  assert.equal(last.kind===1?'STALL':'SQUEEZE',kind);
  assert.equal(['BEAR','FLAT','BULL'][last.side+1],side);
  const web=M3.evaluate({...d,now});
  assert.equal(web.available,true);
  assert.deepEqual(web.watch,{confirmedAt:now,kind,side,price:last.price,low:last.low,high:last.high});
  assert.equal(web.watch.low,Math.min(...bars.slice(-8).map(b=>b.low)));
  assert.equal(web.watch.high,Math.max(...bars.slice(-8).map(b=>b.high)));
  assert.deepEqual(M3.evaluate({...d,now:now+120000}).watch,web.watch);
  assert.notEqual(M3.evaluate({...d,now:now-1}).watch?.confirmedAt,now);
  assert.notEqual(M3.evaluate({...d,now:now+180000}).watch?.confirmedAt,now);
 }
});

test('only three closed aligned M1 candles create an M3 and later data cannot rewrite history',()=>{
 const data=sample(960,origin,1),full=M3.evaluate(data);
 const stamp=full.events.find(e=>e.type==='SIGNAL'&&e.confirmedAt>origin+700*60000).confirmedAt;
 const exact=M3.evaluate({...data,now:stamp});
 assert.equal(exact.available,true);
 assert.deepEqual(exact.events,full.events.filter(e=>e.confirmedAt<=stamp));
 assert.equal(exact.events.at(-1).type,'SIGNAL');
 for(const lag of [1,60000,120000]){
  const partial=M3.evaluate({...data,now:stamp-lag});
  assert.equal(partial.through,stamp-180000);
  assert.deepEqual(partial.events,full.events.filter(e=>e.confirmedAt<stamp));
 }
 const filtered=structuredClone(data);
 filtered.m1.find(b=>b.time===stamp-60000).confirmed=false;
 assert.deepEqual(M3.evaluate({...filtered,now:stamp}).events,full.events.filter(e=>e.confirmedAt<stamp));
 assert.equal(M3.evaluate(filtered).reason,'M1_GAP');
 data.m1.shift();
 assert.equal(M3.evaluate(data).vwap,null); // Missing UTC open cannot be synthesized.
});

test('reject stale or misaligned sources, in-session gaps, insufficient M3 warmup and stale parents',()=>{
 const check=(modify,reason)=>{
  const input=sample();modify(input);const result=M3.evaluate(input);
  assert.equal(result.available,false,reason);assert.equal(result.reason,reason);
  assert.deepEqual(result.events,[]);assert.deepEqual(result.warnings,[]);
 };
 check(x=>x.m1.splice(500,1),'M1_GAP');
 check(x=>x.m1[1].time++,'EARLY_BAR_ORDER');
 check(x=>x.m1.at(-1).high=0,'EARLY_BAR_OHLC');
 check(x=>x.m1.at(-2).volume=NaN,'M1_VOLUME');
 check(x=>x.now+=90001,'M1_STALE');
 check(x=>x.point=null,'POINT_REQUIRED');
 check(x=>x.m1=x.m1.slice(-659),'M3_HISTORY');
 check(x=>x.h1=x.h1.slice(-143),'H1_HISTORY');
 check(x=>x.m5.splice(-5,1),'M5_GAP');
 check(x=>x.m15.at(-1).confirmed=false,'M15_STALE');
 check(x=>x.h4.at(-1).time-=60000,'H4_ALIGNMENT');
});

test('NY maintenance creates a real break without merging M1 across the paused session',()=>{
 const data=sample(960,origin+8*3600000,2); // midnight UTC, 22:00–23:00 maintenance
 for(const [key,seconds] of Object.entries(frames)){
  if(seconds<14400)data[key]=data[key].filter(b=>b.time<data.now-7200000||b.time>=data.now-3600000);
 }
 const web=M3.evaluate(data);
 assert.equal(web.available,true,web.reason);
 assert.equal(web.m3Bars,300);
 assert.equal(web.vwap,null);
 assert(!web.events.some(e=>e.confirmedAt>data.now-7200000&&e.confirmedAt<=data.now-3600000));
});
