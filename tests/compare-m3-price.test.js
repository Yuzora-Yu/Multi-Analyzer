'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {audit,compare}=require('../mt5/tests/compare-m3-price.cjs');

const start=Date.UTC(2026,0,5,1)/1000;
const flat=(time,price=100)=>({time,open:price,high:price,low:price,close:price});
const event=(i=0,side=1,price=100,grade=1)=>({type:1,closed:start+i*180,side,price,grade});
function fixture(){
 return {m1:Array.from({length:120},(_,i)=>flat(start+i*60)),
  m3:Array.from({length:41},(_,i)=>flat(start+(i-1)*180))};
}
function report(input,v4,v5=[],end=start+7201){
 return compare(input,{v4,v5},start,end);
}

test('MFE, MAE and signed closes start after confirmation, mirror sells and retain post-EXIT travel',()=>{
 for(const side of [1,-1]){
  const d=fixture(),fav=side===1?'high':'low',adv=side===1?'low':'high';
  d.m1.unshift({...flat(start-60),high:180,low:20});
  d.m1[1][adv]=100-side*20;
  d.m1[15]=flat(start+14*60,100-side*2);
  d.m1[60][fav]=100+side*20;
  d.m1[90][fav]=100+side*24;
  d.m1[120]=flat(start+119*60,100+side*8);
  const original=event(0,side);
  const r=report(d,[original,{...event(1,side),type:7}]).v4;
  assert.equal(r.all.signals,1);
  assert.equal(r[side>0?'bull':'bear'].signals,1);
  assert.equal(r[side>0?'bear':'bull'].signals,0);
  const m=r.all.minutes;
  assert.equal(m[15].reached,0);
  assert.equal(m[15].medianSignedClose,-2);
  assert.equal(m[60].reached,1);
  assert.equal(m[60].firstTouch.adverse,1);
  assert.equal(m[60].medianMFE,20);
  assert.equal(m[120].medianMFE,24);
  assert.equal(m[120].medianMAE,20);
  assert.equal(m[120].positiveClose,1);
  assert.equal(m[120].medianSignedClose,8);
 }
});

test('same-minute thresholds are ambiguous and the first hit order is retained',()=>{
 const d=fixture(),score=()=>report(d,[event()]).v4.all.minutes[120];
 d.m1[0].high=120;
 d.m1[2].low=80;
 assert.deepEqual(score().firstTouch,{favorable:1,adverse:0,sameMinute:0,neither:0});
 d.m1[0].low=80;
 assert.deepEqual(score().firstTouch,{favorable:0,adverse:0,sameMinute:1,neither:0});
 assert.equal(score().reached,1);
});

test('each horizon censors gaps and the exact split boundary, including after a touch',()=>{
 const d=fixture();
 d.m1[1].high=125;
 const split=report(d,[event()],[],start+3600).v4.all.minutes;
 assert.equal(split[15].reached,1);
 assert.equal(split[60].censored,1);
 d.m1.splice(60,1);
 const gap=report(d,[event()]).v4.all.minutes;
 assert.equal(gap[60].reached,1);
 assert.equal(gap[120].censored,1);
 assert.equal(gap[120].reached,0);
 assert.equal(gap[120].medianMAE,null);
});

test('paired $20 opportunities use identical independent M3 legs, never count repeated or late calls',()=>{
 const d=fixture();
 d.m3=[100,101,104,120,119,100,101,120,100].map((p,i)=>flat(start+(i-1)*180,p));
 const old=[event(0),event(1,1,101),event(3,-1,120),event(7,1,120)];
 const now=[event(1,1,101,2),event(5,1),event(8,-1)];
 const r=report(d,old,now);
 assert.deepEqual(r.pairedRuns,{opportunities:4,both:1,v4Only:1,v5Only:1,neither:1,missedV4:2,missedV5:2});
 assert.deepEqual(r.confirmations,{common:1,added:2,removed:3,reranked:1});
 assert.deepEqual(r.v5.all.grades,{B:2,A:1,S:0});
 d.m3.splice(2,1);
 assert.equal(report(d,old,now).pairedRuns.opportunities,3);
});

test('clusters separate adjacent repeats, flips, long breaks and missing M3 bars',()=>{
 const d=fixture();
 const calls=[event(),event(2),event(7),event(8,-1),event(14,-1),event(16,-1)];
 const cluster=()=>report(d,calls).v4.clusters;
 assert.deepEqual(cluster(),{sequences:3,repeatsWithin15m:3,flipsWithin15m:1,longest:3});
 d.m3.splice(15,1);
 assert.deepEqual(cluster(),{sequences:4,repeatsWithin15m:2,flipsWithin15m:1,longest:3});
});

function native(spec){
 const seconds=220*180,end=start+seconds;
 function bars(period,n){
  return Array.from({length:n},(_,i)=>({...flat(end-(n-i)*period),
   high:101,low:99,tickVolume:10,realVolume:0,spreadPoints:1}));
 }
 return {symbol:'GOLD',chartPriceBasis:'BID',volumeBasis:'tick',point:.01,
  exportedServerTime:end,sessions:[{weekday:1,startSeconds:3720}],earlyAlerts:{
   available:true,sourceCutoffServerTime:end,sourceCandles:bars(60,660),
   m5Candles:bars(300,160),m15Candles:bars(900,160),h1Candles:bars(3600,160),h4Candles:bars(14400,160),
   dual:{spec,m3Available:true,m3CutoffServerTime:end,m3Candles:bars(180,220),m3Events:[]}}};
}

test('native replay checks the saved variant first and returns aggregates only',()=>{
 for(const version of ['v4','v5']){
  const data=native('early-dual-'+version);
  data.privateNote='not-for-output';
  const r=audit(data,start+180*180);
  assert.equal(r.source,version);
  assert.equal(r.matchedEvents,0);
  assert.equal(r.all.v4.all.signals,0);
  assert.equal(r.earlier.v5.all.signals,0);
  assert.equal(r.later.pairedRuns.opportunities,0);
  assert.doesNotMatch(JSON.stringify(r),/not-for-output|sourceCandles|m3Candles/);
 }
 const d=native('early-dual-v4');
 d.earlyAlerts.dual.m3Events.push({});
 assert.throws(()=>audit(d),/differs/);
 d.earlyAlerts.dual.m3Available=false;
 assert.throws(()=>audit(d),/Native/);
 assert.throws(()=>audit({...native('early-dual-v5'),symbol:'OTHER'}),/Native/);
});
