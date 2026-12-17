'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateFocus}=require('../mt5/tests/m3-focus-metrics.cjs');

const start=Date.UTC(2026,0,5)/1000,end=start+7201;
const alert=(closed=start,side=1,price=100)=>({closed,side,price,kind:'synthetic'});
const flat=(time,close=100)=>({time,open:close,low:close,high:close,close});
function path(){
 const m1=Array.from({length:121},(_,i)=>flat(start+60*i));
 const h4=Array.from({length:6},(_,i)=>flat(start+(i-6)*14400));
 return {m1,m3:[],h4};
}

test('120m price paths allow delayed moves after adverse travel, mirror sells, and stop MAE at the hit',()=>{
 for(const side of [1,-1]){
  const data=path(),up=side>0?'high':'low',down=side>0?'low':'high';
  data.m1[9][down]=100-side*5;
  data.m1[59][up]=100+side*20;
  data.m1[59][down]=100-side*7;
  data.m1[60][down]=100-side*25;
  data.m1[119]=flat(start+119*60,100+side*2.5);
  const r=evaluateFocus(data,[alert(start,side)],start,end);
  assert.equal(r.total,1);
  assert.equal(r.evaluable,1);
  assert.equal(r.hits,1);
  assert.equal(r.hits60,1);
  assert.equal(r.oppositeFirst,0);
  assert.equal(r.hitsAfterAdverse5,1);
  assert.equal(r.medianMaeToHit,7);
  assert.equal(r.positive120,1);
  assert.equal(r.meanSigned120,2.5);
 }
});

test('a reversal in minute ten and an earlier directional exit do not cancel subsequent price travel',()=>{
 for(const side of [1,-1]){
  const d=path(),e={...alert(start,side),directionalExit:start+6*60};
  const up=side===1?'high':'low';
  d.m1[9]=flat(start+540,100-side*2);
  d.m1[10][up]=100+side*20;
  const r=evaluateFocus(d,[e],start,end);
  assert.equal(r.againstAt10,1);
  assert.equal(r.hitsAfterAgainstAt10,1);
  assert.equal(r.hitsAfterDirectionalExit,1);
  assert.equal(r.hits,1);
  d.m1[5][up]=100+side*20;
  const early=evaluateFocus(d,[e],start,end);
  assert.equal(early.hitsAfterDirectionalExit,0);
  assert.equal(early.hitsAfterAgainstAt10,0);
 }
});
test('a 61st-minute target, adverse-only hit and ambiguous bar are counted separately',()=>{
 const d=path(),score=()=>evaluateFocus(d,[alert()],start,end);
 d.m1[59].low=80;
 assert.equal(score().oppositeFirst,1);
 assert.equal(score().medianMaeToHit,null);
 d.m1[60].high=120;
 const r=score();
 assert.equal(r.hits,1);
 assert.equal(r.hits60,0);
 assert.equal(r.oppositeFirst,1);
 assert.equal(r.ties,0);
 d.m1[59].low=100;
 d.m1[60].low=80;
 const tie=score();
 assert.equal(tie.ties,1);
 assert.equal(tie.oppositeFirst,0);
 assert.equal(tie.hitsAfterAdverse5,0);
 assert.equal(tie.medianMaeToHit,20);
});

test('the decision candle and future tail are excluded, gaps and split-edge hits are censored even after an early touch',()=>{
 const data=path();
 data.m1.unshift({...flat(start-60),high:150});
 data.m1.at(-1).high=150;
 const events=[alert(start-180),alert(),alert(end)];
 const clean=evaluateFocus(data,events,start,end);
 assert.equal(clean.total,1);
 assert.equal(clean.evaluable,1);
 assert.equal(clean.hits,0);
 data.m1[1].high=120;
 assert.equal(evaluateFocus(data,events,start,end-1).excluded,1);
 data.m1.splice(15,1);
 const gap=evaluateFocus(data,events,start,end);
 assert.equal(gap.excluded,1);
 assert.equal(gap.meanSigned120,null);
 assert.equal(gap.hits,0);
});

test('nearest qualifying H4 level is known by alert time and never taken from a forming, stale or gapped H4',()=>{
 for(const side of [1,-1]){
  const d=path(),dir=side>0?'high':'low',score=()=>evaluateFocus(d,[alert(start,side)],start,end);
  d.h4[5][dir]=100+side*18;
  d.h4[0][dir]=100+side*12;
  d.h4.push({...flat(start),[dir]:100+side*10});
  d.m1[7][dir]=100+side*11;
  assert.equal(score().h4Eligible,1);
  assert.equal(score().h4Hits,0);
  d.m1[7][dir]=100+side*12;
  assert.equal(score().h4Hits,1);
  assert.equal(score().hits,0);
  d.h4[0].time-=14400;
  assert.equal(score().h4Eligible,0);
  d.h4.forEach((b,i)=>{b.time=start+(i-8)*14400;});
  assert.equal(score().h4Eligible,0);
 }
});

test('frequency includes zero-alert days and censored alerts, not partial days or missing dates',()=>{
 const m3=[],events=[];
 for(const [day,bars,n] of [[0,450,0],[1,451,3],[2,449,5],[5,460,6]]){
  for(let i=0;i<bars;i++)m3.push(flat(start+day*86400+180*i));
  for(let i=1;i<=n;i++)events.push(alert(start+day*86400+180*i));
 }
 const r=evaluateFocus({m1:[],m3},events,start,start+6*86400);
 assert.equal(r.total,14);
 assert.equal(r.evaluable,0);
 assert.equal(r.fullDays,3);
 assert.equal(r.excludedDays,1);
 assert.equal(r.meanPerDay,3);
 assert.equal(r.minPerDay,0);
 assert.equal(r.maxPerDay,6);
 assert.equal(r.zeroDays,1);
 assert.equal(r.oneToFiveDays,1);
});

const at=i=>start+i*180;
function movement(values,events=[],gap=-1,until=at(values.length)){
 const m3=values.map((x,i)=>flat(at(i-1),x)).filter((_,i)=>i!==gap);
 return evaluateFocus({m1:[],m3},events,start,until);
}

test('independent first passage accepts early alerts, excludes late, wrong-way, stale and overshoot-only matches',()=>{
 for(const side of [1,-1]){
  const prices=[2,1,2,2,0,4,10,11,12,13,18,19,27].map(x=>100+side*x);
  const detect=(i,direction=side)=>movement(prices,[alert(at(i),direction,prices[i])]).detected;
  assert.equal(movement(prices).opportunities,1);
  assert.equal(detect(0),0); // 12 minutes before anchor
  assert.equal(detect(1),1); // 9 minutes before anchor and 33 before crossing
  assert.equal(detect(6),1); // exactly 10 remains
  assert.equal(detect(7),0); // 9 remains to threshold despite 16 to overshoot
  assert.equal(detect(12),0);
  assert.equal(detect(1,-side),0);
  assert.equal(movement(prices,[],7).opportunities,0);
  assert.equal(movement(prices,[],-1,at(12)).opportunities,0);
 }
});

test('last extreme wins, first-passage legs reset, and no signal is counted twice',()=>{
 const p=[100,101,102,102,100,120,129,140,119];
 const r=movement(p,[alert(at(0)),alert(at(3),1,102),alert(at(4)),alert(at(7),-1,140)]);
 assert.equal(movement(p,[alert(at(0))]).detected,0);
 assert.equal(r.opportunities,3);
 assert.equal(r.detected,2);
 assert.equal(r.missed,1);
 assert.equal(r.reversals,0);
 const long=[100,...Array(39).fill(101)];
 assert.equal(movement([...long,120]).opportunities,1);
 assert.equal(movement([...long,101,120]).opportunities,0);
});

test('reversals require a full continuous prior hour, opposite travel and an independently matched alert',()=>{
 for(const side of [1,-1]){
  const prices=[10,...Array(19).fill(4),0,4,20].map(n=>100+n*side);
  const r=movement(prices,[alert(at(19),side,prices[19])]);
  assert.equal(r.reversals,1);
  assert.equal(r.detectedReversals,1);
  assert.equal(movement(prices).detectedReversals,0);
  assert.equal(movement(prices,[],10).reversals,0);
  prices[0]-=side;
  assert.equal(movement(prices).reversals,0);
 }
});
