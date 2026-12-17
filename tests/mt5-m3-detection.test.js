'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../mt5/tests/load-early-dual.cjs');
const {compare}=require('../mt5/tests/audit-early-m3.cjs');

test('comparison includes released repeats, lost successes and missing outcomes without mixing directions or windows',()=>{
 const bars=Array.from({length:50},(_,i)=>({time:60*i,close:100+i,spread:1}));
 const e={type:1,side:1,closed:180,grade:1};
 const v3=[e,{...e,closed:360,side:-1},{...e,closed:1800,grade:2}];
 const v4=[{...e,closed:360,side:-1},{...e,closed:540,side:-1},{...e,closed:1800,grade:2}];
 const {before,reserved}=compare({v3,v4},bars,.01,1800,3000);
 assert.equal(before.bull.removed.m5.positive,1);
 assert.equal(before.bear.added.m5.negative,1);
 assert.equal(before.bear.removed.events,0);
 assert.equal(reserved.bull.v4.aOrHigher,1);assert.equal(reserved.bull.added.events,0);
 const short=compare({v3,v4},bars,.01,480,3000);
 assert.equal(short.before.bull.v3.m5.missing,1);
 assert.equal(short.before.bull.v3.m5.positive,0);
});

// Coordinates in pre-decision ATR units. Mirror the entire market, not just the signal.
const start=1800000000,closed=start+11*180;
function market(side,atr=1){
 const p=x=>100+side*atr*x,front=side>0?'high':'low',back=side>0?'low':'high';
 const range=(lo,hi)=>({[front]:p(hi),[back]:p(lo)});
 const zone=(seconds,lo,hi,d=-side)=>({seconds,side:d,formed:start+900,retiredAt:0,...range(lo,hi)});
 const bars=Array.from({length:13},(_,i)=>({time:start+i*180,open:100,close:100,...range(-.5,.5),tick_volume:40,spread:1}));
 const rows=bars.map(()=>({ready:true,atr,e5:100,e13:100,e21:100,ribbon:side,volumeRatio:2}));
 Object.assign(bars[10],{...range(-.125,1.125),close:p(1)});
 Object.assign(rows[10],{e5:p(.75),e13:p(.5),e21:p(.25)});
 const ctx={alignment:side,cloud:side,...range(-10,10),bullSweep:0,bearSweep:0,cloudChanged:0};
 const m3=[{...ctx,closed,[front]:p(.625)}],m5=[{...ctx,closed:closed-180}],h1=[{...ctx,closed:start}];
 const steps=bars.map(b=>({closed:b.time+180,side,began:start,breached:false}));
 return {p,front,back,range,zone,bars,rows,m3,m5,h1,steps,m1:[{time:closed-60}],vwap:[100],
  zones:[zone(300,.75,1.25),zone(900,4,5)],parentsFrom:start};
}
function run(c,f,cutoff=closed){
 const events=[],facts=[],holds=[];
 c.MADualAnalyze(f.bars,f.rows,180,f.m1,f.vwap,f.m3,f.m5,f.h1,f.zones,[],.01,cutoff,events,facts,f.steps,holds,f.parentsFrom);
 return structuredClone({events,facts,holds});
}
function ordinary(side,atr=1){
 const f=market(side,atr);f.zones.shift();return f;
}
function reversal(side){
 const f=ordinary(side);
 f.zones.push(f.zone(300,-.25,.25,side));
 f.m3[0][f.front]=f.p(2);f.m3[0].cloud=-side;f.m5[0].alignment=-side;
 return f;
}

test('M3 M5-band drive is a B at the actual close for either breakout, with original obstacle and boundary intact',()=>{
 for(const side of [1,-1])for(const setup of [1,4]){
  const c=load(),f=market(side);
  if(setup===4)Object.assign(f.bars[2],{open:f.p(-2),[f.back]:f.p(-3)});
  assert.deepEqual(run(c,f,closed-1).events,[]);
  const before=structuredClone(f.zones),a=run(c,f);
  assert.equal(a.events.length,1);assert.equal(a.holds.length,0);
  const e=a.events[0],info=a.facts[0];
  assert.equal(info.setup,setup);assert.equal(info.drive,true);
  assert.equal(e.type,1);assert.equal(e.side,side);assert.equal(e.grade,1);
  assert.equal(e.source,closed-180);assert.equal(e.closed,closed);assert.equal(e.episode,closed);
  assert.equal(e.price,f.p(1));assert.equal(e.boundary,f.p(setup===4?-3:-.5));
  assert.equal(e.spaceR,0);assert.equal(e.opposingZone,true);
  const saved=JSON.parse(c.DualEventJson(e,info,180));
  assert.equal(saved.rank,'B');assert.equal(saved.m5OverlapBreak,true);
  assert.equal(saved.obstacleSpaceR,0);assert.equal(saved.opposingZone,true);assert.equal(saved.nextObstacleATR,3);
  assert.deepEqual(f.zones,before);
  c.dualClosed=closed;assert(c.DualEligible(a.events,0,180,closed+1));
  c.M3MinimumNoticeRank=2;assert(!c.DualEligible(a.events,0,180,closed+1));
  Object.assign(f.bars[11],{close:150,high:150,low:50});
  f.m5.push({...f.m5[0],closed:closed+120,alignment:-side});
  f.h1.push({...f.h1[0],closed:start+3600,[f.front]:f.p(1.25)});
  f.zones[0].retiredAt=closed+1;
  f.zones.push({...f.zone(900,.8,1.2),formed:closed+1});
  f.m1.push({time:closed});f.vwap.push(e.price);
  assert.deepEqual(run(c,f),a);
  f.bars[11].close=f.p(-4);
  const later=run(c,f,closed+180);
  assert.deepEqual(later.events.map(x=>x.type),[1,3]);
  assert.deepEqual(later.events[0],e);assert.equal(later.facts[1].drive,true);
  for(const key of ['episode','boundary','grade','opposingZone','spaceR'])assert.equal(later.events[1][key],e[key]);
 }
});

test('drive requires closed context, a structural break, momentum and direction on both sides',()=>{
 const c=load();
 for(const side of [1,-1]){
  const cases={
   unavailable:f=>f.parentsFrom=0,lateHistory:f=>f.parentsFrom=closed+1,
   missingStep:f=>f.steps.length=10,wrongStep:f=>f.steps[10].side=-side,
   wrongTime:f=>f.steps[10].closed++,unseeded:f=>f.steps[10].began=0,futureLeg:f=>f.steps[10].began=closed+1,
   breached:f=>f.steps[10].breached=true,
   noSwing:f=>f.m3[0][f.front]=f.p(1),wrongCloud:f=>f.m3[0].cloud=-side,
   unordered:f=>f.rows[10].e21=f.rows[10].e13,
   smallBody:f=>f.bars[10].open=f.p(.21),weakClose:f=>f.bars[10][f.front]=f.p(1.375),
   wrongVWAP:f=>f.vwap[0]=f.p(1.5),
   missingM3:f=>f.m3[0].closed++,againstM5:f=>f.m5[0].alignment=-side,
   futureM5:f=>f.m5[0].closed=closed+1,staleM5:f=>f.m5[0].closed=closed-300,
   futureH1:f=>f.h1[0].closed=closed+1,staleH1:f=>f.h1[0].closed=closed-3600,
   lateBand:f=>f.zones[0].formed=closed-179,exit:f=>f.rows[10][side>0?'exitLong':'exitShort']=true,
   noTicks:f=>f.bars[10].tick_volume=0,gap:f=>f.bars[9].time--
  };
  for(const [why,mutate] of Object.entries(cases)){
   const f=market(side);mutate(f);
   assert.deepEqual(run(c,f),{events:[],facts:[],holds:[]},why+' side '+side);
  }
 }
});

test('drive uses pre-bar ATR for independent M5, higher zone and pivot clearance, including exact thresholds',()=>{
 const c=load();
 for(const side of [1,-1]){
  const atLimit=()=>{
   const f=market(side,2);
   f.rows[10].atr=10;
   f.zones[0].formed=closed-180;
   f.zones[1]=f.zone(900,1.75,2);f.zones.push(f.zone(300,1.5,1.75));
   f.m5[0][f.front]=f.h1[0][f.front]=f.p(1.75);
   return f;
  };
  const accepted=run(c,atLimit()).facts[0];
  assert.equal(accepted?.drive,true);assert.equal(accepted.nextObstacleATR,.5);
  const cases={
   missing:f=>f.zones.splice(1,1),behind:f=>f.zones[1]=f.zone(900,-1,0),
   future:f=>f.zones[1].formed=closed+1,retired:f=>f.zones[1].retiredAt=closed,
   tightM15:f=>f.zones.push(f.zone(900,1.74,2)),tightH4:f=>f.zones.push(f.zone(14400,1.74,2)),
   insideH1:f=>f.zones.push(f.zone(3600,.5,1.25)),
   secondM5:f=>f.zones.push(f.zone(300,1.49,2)),
   m5Pivot:f=>f.m5[0][f.front]=f.p(1.74),h1Pivot:f=>f.h1[0][f.front]=f.p(1.74)
  };
  for(const [why,mutate] of Object.entries(cases)){
   const f=atLimit();mutate(f);
   assert.deepEqual(run(c,f).events,[],why+' side '+side);
  }
 }
});

test('the exception cannot bypass ordinary rank, turn non-breakouts into drives or treat a nearby M5 as occupied',()=>{
 const c=load();
 for(const side of [1,-1]){
  const f=market(side);f.zones[0].retiredAt=closed;f.parentsFrom=0;
  const a=run(c,f);assert.equal(a.events[0]?.grade,3);assert(!a.facts[0].drive);
  f.parentsFrom=start;f.zones[0]=f.zone(300,1.75,2);
  assert.deepEqual(run(c,f).events,[]);
  const g=market(side);
  g.bars[3][g.front]=g.p(1.5); // Cross the confirmed swing but not the full eight-bar range.
  for(const setup of [3,2]){
   if(setup===2)g.zones.push(g.zone(300,-.25,.25,side));
   assert.deepEqual(run(c,g).events,[]);
   const clean={...g,zones:g.zones.slice(1)};
   assert.equal(run(c,clean).facts[0]?.setup,setup);
  }
 }
});

test('a drive is limited to one per leg and a twelve-minute interval, without blocking a normal break',()=>{
 const c=load();
 for(const side of [1,-1]){
  function repeat(after,newLeg,retire){
   const f=market(side),end=closed+after*180;
   f.zones[0]={...f.zone(300,.75,2.25),retiredAt:retire?end:0};
   f.bars.length=f.rows.length=f.steps.length=11;
   for(let i=1;i<=after;i++){
    const time=closed+(i-1)*180;
    f.bars.push({...f.bars[10],time,open:f.p(1),close:f.p(i===after?2:1),...f.range(.875,i===after?2.125:1.125)});
    f.rows.push({...f.rows[10],e5:f.p(i===after?1.75:.75)});
    f.steps.push({...f.steps[10],closed:time+180,began:newLeg?closed+180:start});
   }
   f.m1.push({time:end-60});f.vwap.push(100);
   f.m3.push({...f.m3[0],closed:end});f.m5.push({...f.m5[0],closed:end-end%300});
   return run(c,f,end);
  }
  assert.equal(repeat(4,false,false).events.length,1);
  assert.equal(repeat(3,true,false).events.length,1);
  assert.deepEqual(repeat(4,true,false).events.map(e=>e.closed),[closed,closed+720]);
  assert.deepEqual(repeat(4,false,true).facts.map(x=>!!x.drive),[true,false]);
 }
});

test('a normal M1 comparison signal stays independent of the M3 quality rules',()=>{
 const c=load();
 for(const side of [1,-1]){
  const f=ordinary(side),base=run(c,f).events[0],events=[],facts=[];
  const entry={...base,source:closed-60},classic=[entry],before=structuredClone(classic);
  const bars=f.bars.map((b,i)=>({...b,time:closed+(i-11)*60}));
  c.MADualAnalyze(bars,f.rows,60,f.m1,[entry.price],f.m3,f.m5,f.h1,f.zones,classic,.01,closed,events,facts,f.steps,[],f.parentsFrom);
  assert.equal(events.length,1);assert.equal(events[0].grade,entry.grade);assert(!facts[0].drive);
  assert.deepEqual(classic,before);
 }
});

test('VWAP proximity cannot veto strong M3 breaks or reversals in either direction',()=>{
 const c=load();
 for(const side of [1,-1])for(const create of [ordinary,reversal]){
  const f=create(side);
  for(const delta of [-.25,0,.25]){
   f.vwap[0]=f.p(1+delta);assert.equal(run(c,f).events.length,1);
  }
  for(const value of [0,f.p(.74),f.p(1.26)]){
   f.vwap[0]=value;assert.equal(run(c,f).events.length,1);
  }
 }
 for(const side of [1,-1]){
  const f=market(side);f.vwap[0]=f.p(.98);
  assert.equal(run(c,f).facts[0]?.drive,true);
 }
});

test('unsupported single-bar signals need an 80% close regardless of VWAP distance or the M3 cloud alone',()=>{
 const c=load();
 for(const side of [1,-1]){
  const f=reversal(side);
  Object.assign(f.bars[10],f.range(0,1.25)); // 1 / 1.25 = 80%
  assert.equal(run(c,f).facts[0]?.setup,2);
  f.bars[10][f.front]=f.p(1.26);
  assert.deepEqual(run(c,f).events,[]);
  f.m3[0].cloud=side;assert.deepEqual(run(c,f).events,[]);
  f.m3[0].cloud=-side;f.m5[0].alignment=side;assert.equal(run(c,f).facts[0]?.setup,2);
  const g=ordinary(side);g.m5[0].alignment=g.m3[0].cloud=-side;
  Object.assign(g.bars[10],g.range(0,1.26));
  assert.equal(run(c,g).facts[0]?.setup,1);
  g.m3[0][g.front]=g.p(2);
  for(const value of [0,g.p(1),g.p(-1)]){
   g.vwap[0]=value;assert.deepEqual(run(c,g).events,[]);
  }
 }
});

test('a weak unsupported break does not consume the next valid same-direction opportunity',()=>{
 const c=load();
 for(const side of [1,-1]){
  const f=ordinary(side);
  f.m5[0].alignment=-side;f.m3[0][f.front]=f.p(2);
  Object.assign(f.bars[10],f.range(0,1.26));
  f.vwap[0]=f.p(1);f.m1.push({time:closed+120});f.vwap.push(100);
  Object.assign(f.bars[11],{open:f.p(1),close:f.p(1.5),...f.range(.875,1.625)});
  Object.assign(f.rows[11],{e5:f.p(1.125),e13:f.p(.875),e21:f.p(.625)});
  f.m3.push({...f.m3[0],closed:closed+180});
  f.m5.push({...f.m5[0],closed:closed+120});
  assert.deepEqual(run(c,f,closed+180).events.map(e=>e.closed),[closed+180]);
 }
});
