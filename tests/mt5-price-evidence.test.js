'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../mt5/tests/load-early-dual.cjs');
const start=1800000000,at=i=>start+180*(i+1);

// Mirror the entire candle (including both wicks), means and pivots in ATR units.
function fixture(side){
 const p=x=>100+side*x;
 const range=(a,b)=>({low:Math.min(p(a),p(b)),high:Math.max(p(a),p(b))});
 const bars=Array.from({length:16},(_,i)=>({time:start+180*i,open:100,close:100,...range(-.5,.5),tick_volume:40,spread:1}));
 const rows=bars.map(()=>({ready:true,atr:1,e5:100,e13:100,e21:100,ribbon:side,volumeRatio:2}));
 function set(i,o,c,lo,hi){Object.assign(bars[i],{open:p(o),close:p(c),...range(lo,hi)});}
 return {bars,rows,set,p,range,side};
}

function signals(c,f,zones=[],cutoff=at(15)){
 const {bars,rows,side,range}=f;
 const ctx={alignment:side,cloud:side,cloudChanged:0,bullSweep:0,bearSweep:0};
 const m3=bars.map((b,i)=>({...ctx,closed:at(i),...range(-4,i<13?.625:1.125)}));
 const m5=Array.from({length:10},(_,i)=>({...ctx,closed:start+300*i,...range(-10,10)}));
 const events=[],facts=[];
 c.MADualAnalyze(bars,rows,180,[],[],m3,m5,[m5[0]],zones,[],.01,cutoff,events,facts,[],[]);
 return structuredClone({events,facts});
}

function watch(c,f,cutoff=at(15)){
 const out=[{closed:-1}];
 c.MAM3Watches(f.bars,f.rows,cutoff,out);
 return structuredClone(out);
}

for(const side of [1,-1]){
 test('v5 repeats a fresh swing cross within nine minutes and one ATR, even inside an opposing band, side '+side,()=>{
  const c=load('v5'),f=fixture(side),{p,range,rows,set}=f;
  // A broad eight-bar range excludes the compact-range exception on either cross.
  set(8,0,0,-3,.5);
  set(12,0,1,-.1,1.125);
  Object.assign(rows[12],{e5:p(.75),e13:p(.5),e21:p(.25)});
  set(13,1,.875,.625,1.0625);
  set(14,.875,.75,.625,1);
  Object.assign(rows[14],{e5:p(.775),e13:p(.5),e21:p(.25)});
  set(15,.75,1.75,.625,1.875);
  Object.assign(rows[15],{e5:p(1.25),e13:p(.875),e21:p(.5)});
  const plain=signals(c,f);
  assert.deepEqual(plain.events.map(e=>[e.type,e.side,e.closed,e.episode,e.price,e.grade]),
   [[1,side,at(12),at(12),p(1),3],[1,side,at(15),at(15),p(1.75),3]]);
  assert.deepEqual(plain.facts.map(x=>x.setup),[4,4]);
  assert.deepEqual(signals(c,f,[],at(15)-1).events,[plain.events[0]]);
  const zone={side:-side,seconds:3600,formed:start,retiredAt:0,...range(.9,2)};
  const inside=signals(c,f,[zone]);
  assert.deepEqual(inside.events,plain.events.map(e=>({...e,opposingZone:true,spaceR:0})));
  assert.deepEqual(inside.facts,plain.facts.map(x=>({...x,insideBand:true})));
  // Without a newly crossed pivot the later candle no longer qualifies.
  set(14,.875,1.25,.625,1.375);
  assert.deepEqual(signals(c,f,[zone]).events,[inside.events[0]]);
 });

 test('three prior advancing closes label the initial M3 event without changing its rank, side '+side,()=>{
  const c=load(),f=fixture(side),{set,p,rows}=f;
  set(11,-1,-1,-1.125,-.875);
  set(12,-1,-.5,-1.125,-.375);
  set(13,-.5,0,-.625,.125);
  set(14,0,.5,-.125,.625);
  set(15,.5,1.5,.375,1.625);
  Object.assign(rows[15],{e5:p(1),e13:p(.75),e21:p(.5)});
  const {facts,events}=signals(c,f);
  assert.equal(events.length,1);assert.equal(events[0].grade,3);
  assert.equal(facts[0].running,true);
  assert.equal(c.DualContextTag(facts[0]),' 継続');
  assert.match(c.DualContextTag(facts[0],true),/既に3本以上進行・追随注意/);
  assert.equal(JSON.parse(c.DualEventJson(events[0],facts[0],180)).alreadyRunning,true);
  // A run of 5 steps, with less than 1.5 ATR in the last 3, is not a new onset.
  set(9,-1.5,-1.5,-1.625,-1.375);
  set(10,-1.5,-1.25,-1.625,-1.125);
  set(11,-1.25,-.75,-1.375,-.625);
  assert.equal(signals(c,f).facts.at(-1).running,true);
  set(9,0,0,-.5,.5);set(10,0,0,-.5,.5);set(11,-1,-1,-1.125,-.875);
  // Same net distance but a flat close, then an uninterrupted move just below 1.5 ATR.
  for(const [k,x] of [[13,-.5],[11,-.99]]){
   const before=f.bars[k].close;
   f.bars[k].close=p(x);
   const result=signals(c,f);
   assert.deepEqual(result.events,events);
   assert.equal(result.facts[0].running,false);
   assert.equal(c.DualContextTag(result.facts[0]),'');
   f.bars[k].close=before;
  }
 });

 test('M3 compression keeps its range while distinguishing bias from neutral, side '+side,()=>{
  const c=load(),f=fixture(side),{set,p,range,rows}=f;
  set(1,0,0,-2,2);
  set(8,0,0,-1,1);
  for(let i=12;i<15;i++)set(i,0,0,-.25,.25);
  set(15,0,.625,-.125,.75);
  rows[15].e5=p(.25);
  const box={kind:2,closed:at(15),...range(-1,1),price:p(.625)};
  assert.deepEqual(watch(c,f),[{...box,side}]);
  rows[15].e5=100;
  assert.deepEqual(watch(c,f),[{...box,side:0}]);
  rows[15].e5=p(.25);
  set(15,0,.25,-.125,.75);
  assert.deepEqual(watch(c,f),[{...box,price:p(.25),side:0}]);
  set(1,0,0,-1.5,1.5);
  assert.deepEqual(watch(c,f),[]);
 });

 test('M3 stall requires prior impulse, failed extension and two-bar reclaim at a confirmed close, side '+side,()=>{
  const c=load(),f=fixture(side),{bars,rows,set,p,range}=f;
  set(9,0,0,-.5,2);
  set(12,0,-.25,-1,.25);
  set(15,0,1,-.25,1.125);
  Object.assign(rows[15],{e5:p(.375),e21:p(1.25),atr:5});
  const expected=[{closed:at(15),kind:1,side,...range(-1,2),price:p(1)}];
  assert.deepEqual(watch(c,f,at(15)-1),[]);
  assert.deepEqual(watch(c,f),expected);
  for(const mutate of [
   g=>g.rows.pop(),g=>g.rows[14].atr=0,g=>g.rows[3].ready=false,g=>g.bars[12].tick_volume=0,
   g=>g.bars[6].time-=180,g=>g.bars[12].low=0,g=>g.rows[15].e21=p(.75),
   g=>Object.assign(g.bars[9],range(-.5,1.99)),g=>Object.assign(g.bars[15],range(-1,1.125)),
   g=>Object.assign(g.bars[13],range(-.5,1))
  ]){
   const g=structuredClone({bars,rows});mutate(g);
   assert.deepEqual(watch(c,g),[],String(mutate));
  }
  bars.push({...bars[15],time:at(15),...range(-40,40)});rows.push({...rows[15]});
  assert.deepEqual(watch(c,f),expected);
 });
}

test('strategy review tags require a fresh reversal or immediately preceding squeeze, never a future observation',()=>{
  const c=load();
  for(const side of [1,-1]){
   const watches=[{closed:at(0),kind:1},{closed:at(2),kind:2,side:-side},{closed:at(6),kind:2}];
   const events=[1,2,3,4,5,6,7,8,3].map((index,i)=>({episode:at(index),side,type:i===8?7:1}));
   const facts=[1,1,1,1,6,6,4,3,1].map((setup,i)=>({setup,running:i===5}));
   const before=structuredClone(events);
   c.MADualReconsider(events,facts,watches);
   assert.deepEqual(facts.map(f=>f.reconsider),[0,0,side,0,side,0,0,0,side]);
   assert.deepEqual(events,before);
   assert.match(c.DualContextTag(facts[2],true),side===1?/戻り売りを再評価/:/押し目買いを再評価/);
  }
});
