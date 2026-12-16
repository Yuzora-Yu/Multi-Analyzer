'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {history,streams,evaluate,research,timingControl}=require('../mt5/tests/m3-opportunities.cjs');

// Synthetic broker seconds. The first minute precedes the published open by two minutes.
const start=Date.UTC(2026,0,5,1)/1000,end=start+600*60;
function fixture(){
 const candle=(time,open=100,close=100,tickVolume=10)=>({
  time,open,close,high:Math.max(open,close)+.1,low:Math.min(open,close)-.1,
  tickVolume,realVolume:0,spreadPoints:1
 });
 const price=i=>i<450?100:i<510?103:i<564?95:110;
 const sourceCandles=Array.from({length:600},(_,i)=>
  candle(start+60*i,price(i-1),price(i),price(i-1)===price(i)?10:100));
 const parents=sec=>Array.from({length:160},(_,i)=>candle(Math.floor(start/sec)*sec+(i-160)*sec));
 return {symbol:'GOLD',chartPriceBasis:'BID',volumeBasis:'tick',point:.01,exportedServerTime:end,
  sessions:[{weekday:1,startSeconds:3720}],earlyAlerts:{available:true,sourceCutoffServerTime:end,
   sourceCandles,m5Candles:parents(300),m15Candles:parents(900),h1Candles:parents(3600),h4Candles:parents(14400)}};
}

test('overlapping saves preserve the first activity observation and reject conflicting OHLC',()=>{
 const first=fixture(),second=fixture();
 second.earlyAlerts.sourceCandles[1].tickVolume=99;
 const h=history([first,second],end);
 assert.equal(h.duplicates,600);
 assert.equal(h.activityRevisions,1);
 assert.equal(h.input.m1.length,600);
 assert.equal(h.input.m3[0].tick_volume,30);
 assert.equal(second.earlyAlerts.sourceCandles[1].tickVolume,99);
 for(const name of ['sourceCandles','h4Candles']){
  const conflict=fixture();
  conflict.earlyAlerts[name][1].high+=1;
  assert.throws(()=>history([first,conflict],end),/Conflicting prices/);
 }
});

test('session coverage, missing minutes and each close-time cutoff constrain synthetic M3',()=>{
 const sparse=fixture();
 sparse.earlyAlerts.sourceCandles=sparse.earlyAlerts.sourceCandles.filter((_,i)=>i%3!==2);
 assert.throws(()=>history([sparse],end),/Insufficient contiguous M3/);
 const gap=fixture();
 gap.earlyAlerts.sourceCandles.splice(4,1);
 const {input}=history([gap],end);
 assert.equal(input.starts[0],true);
 assert.equal(input.starts.filter(Boolean).length,1);
 assert.equal(input.m3.length,199);
 assert.equal(input.m3[1].time,start+360);
 const partial=fixture();
 partial.earlyAlerts.sourceCandles.splice(0,3);
 assert.equal(history([partial],end).input.starts[0],false);
 for(const limit of ['source','export','analysis']){
  const d=fixture();
  if(limit==='source')d.earlyAlerts.sourceCutoffServerTime=end-1;
  if(limit==='export')d.exportedServerTime=end-1;
  const {input}=history([d],limit==='analysis'?end-1:end);
  assert.equal(input.m1.length,599);
  assert.equal(input.m3.length,199);
 }
});

test('appending future impulses leaves every candidate stream prefix and the design report unchanged',()=>{
 const data=fixture(),cut=start+513*60,split=start+522*60;
 const before=streams(history([data],cut).input).groups,after=streams(history([data],end).input).groups;
 assert.ok(before.impulse.some(e=>e.closed===cut&&e.side===-1));
 assert.ok(after.impulse.some(e=>e.closed>cut&&e.side===1));
 for(const name of Object.keys(after))assert.deepEqual(after[name].filter(e=>e.closed<=cut),before[name],name);
 const design=research([data],split,end,'design'),combined=research([data],split,end,'both');
 assert.equal(design.later,undefined);
 assert.deepEqual(combined.design,design.design);
 assert.ok(combined.later.eligible>0);
});

// Prices relative to the anchor close, measured in units of the PREVIOUS ATR.
// The first 2 ATR close occurs at +6 min. Retain 1 ATR at +15 and +30 min.
const at=160,closed=start+(at+1)*180;
const event=(offset,side=1)=>({closed:closed+offset*180,side});
function path(side=1){
 const bars=Array.from({length:185},(_,i)=>({time:start+180*i,close:100}));
 const r=bars.map((_,i)=>({atr:i===at?3:1}));
 function set(offset,value){bars[at+offset].close=100+side*value;}
 set(-10,1.5);set(-1,1);
 for(let k=1;k<=10;k++)set(k,k===2?2:1);
 const run=(groups,from=closed-1980,until=closed+2161)=>evaluate(bars,r,groups,from,until);
 return {bars,run,set};
}

test('only early detections count, simultaneous arrival is late, opposite and flat moves are adverse',()=>{
 for(const side of [1,-1]){
  const {run}=path(side),e=k=>event(k,side),lane=side>0?'bull':'bear';
  const {reports}=run({early:[e(-1),e(0),e(1)],onTime:[e(0)],late:[e(2)],after:[e(3)],wrong:[event(0,-side)],flat:[e(1)]});
  const early=reports.early[lane],onTime=reports.onTime[lane],late=reports.late[lane];
  assert.equal(early.opportunities,1);
  assert.equal(early.caught,1);
  assert.equal(early.meanDelayMin,-3);
  assert.equal(early.meanLeadMin,9);
  assert.equal(onTime.caughtTurns,1);
  assert.equal(onTime.reverseSignals,1);
  assert.equal(onTime.sustained,1);
  assert.equal(onTime.meanLeadMin,6);
  assert.equal(late.caught,0);
  assert.equal(late.late,1);
  assert.equal(late.missed,1);
  assert.equal(late.meanLeadMin,null);
  assert.equal(reports.after.both.excluded,1);
  assert.equal(reports.wrong.both.caught,0);
  assert.equal(reports.wrong.both.opposite,1);
  assert.equal(reports.flat.both.opposite,1);
 }
});

test('a reversal needs the prior opposite move and a persistent close, with no overlapping opportunities',()=>{
 const faded=path();
 faded.set(5,.99);
 assert.equal(faded.run({signals:[event(0)]},closed-1800,closed+1801).reports.signals.both.opportunities,0);
 for(const [offset,value] of [[-10,1.49],[10,.99]]){
  const {run,set}=path();
  set(offset,value);
  const out=run({signals:[event(0)]}).reports.signals.both;
  assert.equal(out.large,1);
  assert.equal(out.turns,0);
  assert.equal(out.reverseSignals,0);
 }
 const {run,set}=path();
 set(7,-1);set(10,0);set(12,2);set(15,1);
 const out=run({signals:[event(0),event(5,-1),event(10)]},closed-1800,closed+3601).reports.signals;
 assert.equal(out.both.large,3);
 assert.equal(out.both.opportunities,2);
 assert.equal(out.both.caught,2);
 assert.equal(out.bear.opportunities,0);
});

test('timing control preserves direction and block, credits each extra move once and excludes existing hits',()=>{
 const times=new Map(Array.from({length:8},(_,i)=>[(i+1)*180,true]));
 const moves=[{closed:360,side:1,turn:true,threshold:540}];
 const entry={side:1,closed:360};
 const run=(base=[],watch=[entry])=>timingControl(times,moves,base,watch);
 assert.deepEqual(run(),run());
 assert.deepEqual(run().extra,{caught:1,turns:1});
 assert.ok(run().meanShifted.turns>.19&&run().meanShifted.turns<.31);
 assert.deepEqual(run([entry]).extra,{caught:0,turns:0});
 assert.deepEqual(run([],[entry,{side:1,closed:180}]).extra,{caught:1,turns:1});
 assert.equal(run([],[{...entry,side:-1}]).meanShifted.caught,0);
 assert.equal(run([],[{...entry,closed:14400}]).meanShifted.caught,0);
});

test('only gap-free windows fully inside [from, until) count, including for signal denominators',()=>{
 const from=closed-1800,until=closed+1801,signals=[event(-10),event(0),event(10)];
 const {run}=path();
 const included=run({signals},from,until);
 assert.equal(included.eligible,1);
 assert.equal(included.reports.signals.both.n,1);
 assert.equal(included.reports.signals.both.excluded,2);
 assert.equal(run({signals},from+1,until).eligible,0);
 const atEnd=run({signals},from,until-1);
 assert.equal(atEnd.eligible,0);
 assert.equal(atEnd.reports.signals.both.excluded,2); // event at the exclusive end is outside the sample
 for(const gap of [-3,3]){
  const {bars,run}=path();
  bars.splice(at+gap,1);
  const out=run({signals:[event(0)]},from,until);
  assert.equal(out.eligible,0);
  assert.equal(out.reports.signals.both.excluded,1);
 }
});
