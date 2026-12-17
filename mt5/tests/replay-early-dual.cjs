'use strict';
// Explicit offline input only. No discovery, collection, raw quotes or receipts in output.
const {readFileSync}=require('node:fs');
const {aggregate3,replay}=require('./load-early-dual.cjs');
const core=require('../../early-alert-core.js'),view=require('../../early-alert-view.js');
const ranks='CBAS';
const avg=a=>a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(4):null;
const count=a=>({n:a.length,positive:a.filter(x=>x>0).length,negative:a.filter(x=>x<0).length,zero:a.filter(x=>x===0).length,mean:avg(a)});
function compare(data,variant='v5') {
 const src=data.earlyAlerts;
 if(data.symbol!=='GOLD'||data.chartPriceBasis!=='BID'||!src?.available||!(data.point>0)||!data.volumeBasis?.includes('tick'))throw Error('Expected a tick-based GOLD Bid export with available early history');
 const receipts=src.observedReceipts.filter(r=>r.observedServerTime>0&&r.observedUTC>0);
 const offsets=receipts.map(r=>Math.round((r.observedServerTime-r.observedUTC)/3600)).sort((a,b)=>a-b);
 const hours=offsets[Math.floor(offsets.length/2)];
 if(!Number.isInteger(hours)||Math.abs(hours)>14)throw Error('No observed server/UTC pair');
 const jst=t=>new Date((t+(9-hours)*3600)*1000).toISOString().slice(0,16).replace('T',' ');
 const day='2026-12-15',before=t=>jst(t).slice(0,10)<day,known=t=>jst(t)>=day+' 10:30'&&jst(t)<=day+' 11:24';
 const cutoff=Math.min(data.exportedServerTime,src.sourceCutoffServerTime);
 const load=(key,sec)=>src[key].filter(b=>b.time+sec<=cutoff).map(b=>({...b,tick_volume:b.tickVolume,real_volume:b.realVolume,spread:b.spreadPoints}));
 const m1=load('sourceCandles',60),m5=load('m5Candles',300),m15=load('m15Candles',900),h1=load('h1Candles',3600),h4=load('h4Candles',14400);
 const m3=aggregate3(m1);
 const starts=m1.map(b=>{
  const days=Math.floor(b.time/86400),s=data.sessions.filter(x=>x.weekday===(days+4)%7);
  return b.time%86400<=(s.length?Math.min(...s.map(x=>x.startSeconds)):0);
 });
 const {classic,fast,main,f1,f3,vwap,withoutPair,previousM3,steps}=replay({m1,m3,m5,h1,m15,h4,point:data.point,starts},true,null,variant);
 const start=Math.max(m1[151].time+60,m3[151].time+180),bars=new Map(m1.map((b,i)=>[b.time+60,i]));
 const byId=new Map(src.events.map(e=>[e.id,e]));
 const matched=classic.filter(e=>{
  const other=byId.get(view.eventId(e));
  return other&&other.rank===ranks[e.grade]&&Math.abs(other.withdrawalClose-e.boundary)<1e-7;
 }).length;
 const m5c=core.contexts(m5,view.rows(m5),300);
 function visible(e) {
  const idx=bars.get(e.closed),ctx=m5c.findLast(c=>c.closed<=e.closed);
  return !(e.grade<2&&ctx&&e.closed-ctx.closed<600&&ctx.cloud===-e.side&&vwap[idx]>0&&e.side*(e.price-vwap[idx])<0);
 }
 function outcomes(e,ask) {
  const i=bars.get(e.closed),end=m1[i+5],b=m1[i];
  if(!b||!end||end.time!==b.time+300)return null;
  if(ask!=null)return end.close-ask;
  const spread=e.side>0?b.spread:end.spread;
  return spread>0?+(e.side*(end.close-b.close)-spread*data.point).toFixed(8):null;
 }
 const sig=(a,window,rank=1)=>a.filter(e=>e.type===1&&e.closed>=start&&window(e.closed)&&e.grade>=rank);
 const old=sig(classic,before),filtered=sig(fast,before),three=sig(main,before);
 const keptIds=new Set(filtered.map(view.eventId)),kept=e=>keptIds.has(view.eventId(e));
 const compact=e=>[jst(e.closed),e.side>0?'BULL':'BEAR',ranks[e.grade],outcomes(e)];
 function stats(events) {
  const values=events.map(e=>outcomes(e)).filter(x=>x!==null),last=new Map();
  let repeats=0;
  for(const e of events){if(e.closed-last.get(e.side)<720)repeats++;last.set(e.side,e.closed);}
  return {signals:events.length,repeats,...count(values)};
 }
 function delay(old,next) {
  const minutes=old.map(e=>next.find(x=>x.side===e.side&&x.closed>=e.closed&&x.closed<=e.closed+360)?.closed-e.closed)
   .filter(Number.isFinite).map(s=>s/60);
  return {matched:minutes.length,meanMin:avg(minutes)};
 }
 function compareRank(rank) {
  const select=a=>a.filter(e=>e.grade>=rank),base=select(old),m1new=select(filtered),m3new=select(three);
  return {classic:stats(base),fast:stats(m1new),removed:stats(base.filter(e=>!kept(e))),m3:stats(m3new),delay:delay(base,m3new)};
 }
 const at=e=>jst(e.closed).slice(11);
 const sample=sig(classic,known).filter(e=>e.side>0&&e.grade===1);
 const saved=sample.map(e=>{
  const r=receipts.find(x=>x.event.id===view.eventId(e)&&x.event.event==='SIGNAL');
  const a=r?.ask>0?outcomes(e,r.ask):null;
  return [at(e),sig(fast,known).some(x=>view.eventId(e)===view.eventId(x)),a==null?null:Math.sign(a),r?.notificationReserved??null];
 });
 const days=[...new Set(old.map(e=>jst(e.closed).slice(0,10)))];
 const byDay=days.map(d=>{
  const events=a=>a.filter(e=>jst(e.closed).startsWith(d));
  return [d,...[old,filtered,three].map(a=>{const x=stats(events(a));return [x.signals,x.repeats,x.positive,x.negative,x.mean];})];
 });
 const setup=(events,facts)=>(variant==='v5'?[1,2,3,4,5,6]:[1,2,3,4,5]).map(s=>events.filter((e,i)=>e.type===1&&e.grade>=1&&e.closed>=start&&before(e.closed)&&facts[i].setup===s).length);
 const separate=t=>jst(t).startsWith(day)&&(jst(t)<=day+' 10:24'||jst(t)>=day+' 11:30');
 function effect(window,prior=withoutPair,current=previousM3,minimum=1) {
  const baseline=sig(prior,window,minimum),updated=sig(current,window,minimum);
  const diff=(a,b)=>a.filter(x=>!b.some(y=>y.closed===x.closed&&y.side===x.side)).map(compact);
  return {original:stats(baseline),updated:stats(updated),added:diff(updated,baseline),removed:diff(baseline,updated)};
 }
 return {
  variant,syntheticM3:true,sourceM1:src.spec,replayM1:variant==='v5'?'early-v3':'early-v2',
  m3Pair:{earlier:effect(before),example:effect(known),separate:effect(separate)},
  m3Structure:['earlier','reference','example','separate'].map((name,i)=>{
   const window=[t=>jst(t).slice(0,10)<'2026-12-14',t=>jst(t).startsWith('2026-12-14'),known,separate][i];
   const turns=steps.filter(s=>s.change===2&&window(s.closed));
   return {name,changes:turns.length,referenceTimes:i===1?turns.map(s=>[jst(s.closed),s.side]):undefined,
    B:effect(window,previousM3,main),A:effect(window,previousM3,main,2)};
  }),
  source:{offset:hours,consistent:offsets.filter(x=>x===hours).length,totalPairs:offsets.length,from:jst(start),until:jst(cutoff),m1:m1.length,m3:m3.length,matched,classic:classic.length,saved:src.events.length},
  example:{sample:saved,fast:sig(fast,known).map(e=>[at(e),e.side,ranks[e.grade]]),m3:sig(main,known).map(e=>[at(e),e.side,ranks[e.grade]])},
  B:compareRank(1),A:compareRank(2),byDay,visible:[stats(old.filter(visible)),stats(filtered.filter(visible))],
  bySetup:[setup(fast,f1),setup(main,f3)],
  examples:{retainedFailure:filtered.filter(e=>outcomes(e)<0).slice(0,2).map(compact),
   missedPositive:old.filter(e=>!kept(e)&&outcomes(e)>0).slice(0,2).map(compact),
   m3Failure:three.filter(e=>outcomes(e)<0).slice(0,2).map(compact)}
 };
}
if(require.main===module){
 let data;
 try {data=JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));}
 catch {throw Error('Cannot read the supplied local export');}
 // --variant=v3 reproduces the original Dec 15 comparison.
 const variant=process.argv.find(x=>x.startsWith('--variant='))?.slice(10)??'v5';
 const report=compare(data,variant);for(const [k,v] of Object.entries(report))console.log(k,JSON.stringify(v));
}
module.exports={compare};
