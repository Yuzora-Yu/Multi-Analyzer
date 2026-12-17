'use strict';
// On-demand comparison with a native M3 export. No directory discovery,
// network, output files, individual quotes or receipt data.
const {readFileSync}=require('node:fs');
const {load,replay,variants:replayVariants}=require('./load-early-dual.cjs');

function score(events,m1,point,until){
 const index=new Map(m1.map((b,i)=>[b.time+60,i]));
 function horizon(n){
  const out={n:0,positive:0,negative:0,flat:0,negativeAfterPositive:0,missing:0,mean:null};
  let sum=0;
  for(const e of events){
   const i=index.get(e.closed),a=m1[i];
   const bars=a&&m1.slice(i,i+n+1);
   if(!a||e.closed+n*60>=until||bars.length!==n+1||
      bars.some((b,k)=>b.time!==a.time+k*60||!Number.isFinite(b.close)||!Number.isFinite(b.spread)||b.spread<=0)){
    out.missing++;continue;
   }
   const diff=b=>+(e.side*(b.close-a.close)-point*(e.side>0?a:b).spread).toFixed(8);
   const net=diff(bars[n]);
   out.n++;sum+=net;
   if(net>0)out.positive++;
   else if(net<0){
    out.negative++;
    if(bars.slice(1,n).some(b=>diff(b)>0))out.negativeAfterPositive++;
   }else out.flat++;
  }
  if(out.n)out.mean=+(sum/out.n).toFixed(4);
  return out;
 }
 return {events:events.length,m5:horizon(5),m15:horizon(15)};
}

// Verify the saved edition first. All counterfactuals reuse this input but
// run their own full state machine, never the saved alert list.
function prepare(data){
 const src=data.earlyAlerts,d=src?.dual,point=data.point;
 if(data.symbol!=='GOLD'||data.chartPriceBasis!=='BID'||!data.volumeBasis?.includes('tick')||
    !Number.isFinite(point)||!(point>0)||!src?.available||!d?.m3Available||!['early-dual-v3','early-dual-v4','early-dual-v5'].includes(d.spec)||
    ![data.exportedServerTime,src.sourceCutoffServerTime,d.m3CutoffServerTime].every(Number.isSafeInteger)||
    !Array.isArray(d.m3Events)||!Array.isArray(data.sessions))
  throw Error('Native early-dual GOLD Bid history required');
 const cutoff=Math.min(data.exportedServerTime,src.sourceCutoffServerTime);
 function rates(arr,seconds){
  const end=seconds===180?Math.min(cutoff,d.m3CutoffServerTime):cutoff;
  if(!Array.isArray(arr)||arr.some(b=>!Number.isSafeInteger(b?.time)||b.time%60))
   throw Error('Missing or mistimed history');
  const bars=arr.filter(b=>b.time+seconds<=end).map(b=>({...b,spread:b.spreadPoints,tick_volume:b.tickVolume,real_volume:b.realVolume}));
  if(!bars.length||bars.some((b,i)=>(i>0&&b.time<=bars[i-1].time)||
     ![b.open,b.high,b.low,b.close,b.tick_volume].every(Number.isFinite)||b.tick_volume<0||
     b.low<=0||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)))
   throw Error('Missing, invalid or unordered history');
  return bars;
 }
 const m1=rates(src.sourceCandles,60),m3=rates(d.m3Candles,180);
 const begin=m1[0].time+60;
 const starts=m1.map(b=>{
  const day=Math.floor(b.time/86400),s=data.sessions.find(x=>x.weekday===(day+4)%7);
  return b.time%86400<=(s?s.startSeconds%86400:0);
 });
 const version=d.spec.slice('early-dual-'.length);
 const candidates=[],vm=load(version);
 const input={m1,m3,point,starts,m5:rates(src.m5Candles,300),m15:rates(src.m15Candles,900),
  h1:rates(src.h1Candles,3600),h4:rates(src.h4Candles,14400)};
 const result=replay(input,false,q=>candidates.push(q),version);
 const {main,f3}=result;
 const signals=main.flatMap((e,i)=>e.type===1&&e.grade>=1?[{...e,setup:f3[i].setup,near:vm.MADualNearVWAP(e,f3[i])}]:[]);
 const matched=main.length===d.m3Events.length&&main.every((e,i)=>{
  const x=d.m3Events[i];
  return x.id==='dual-'+version+':M3:'+vm.EarlyID(e)&&x.event===vm.MAEarlyTypeName(e.type)&&
   x.confirmedServerTime===e.closed&&x.setup===vm.MADualSetup(f3[i].setup)&&
   x.side===(e.side>0?'BULL':'BEAR')&&x.rank==='CBAS'[e.grade]&&Math.abs(e.boundary-x.withdrawalClose)<1e-7&&
   Number.isFinite(x.price)&&Math.abs(x.price-e.price)<1e-7;
 });
 if(!matched||signals.some(e=>!candidates.some(q=>q.closed===e.closed&&q.side===e.side)))
  throw Error('Replay differs from the saved events or lacks decision trace');
 return {input,version,result,matchedEvents:main.length,cutoff,begin,candidates,vm,signals};
}
function audit(data,split,compareVersions=false){
 const {input,version,result,matchedEvents,cutoff,begin,candidates,vm,signals}=prepare(data);
 const {m1,point}=input,{holds}=result;
 if(!Number.isSafeInteger(split)||split<=begin||split>cutoff)throw Error('Supply an in-range split as broker-wall-clock seconds');
 function period(from,until){
  function sideReport(side){
   const selected=e=>e.side===side&&e.closed>=from&&e.closed<until;
   const events=signals.filter(selected),watch=holds.filter(selected);
   const typed=candidates.filter(q=>selected(q)&&q.closed+900<until);
   const count=test=>typed.filter(test).length;
   const compare=list=>score(list,m1,point,until);
   const unselected=typed.filter(q=>(q.setup===1||q.setup===4)&&q.space>=0&&q.space<.75&&!events.some(e=>e.closed===q.closed));
   return {inside:count(q=>q.inside),
    near:count(q=>!q.inside&&q.space>=0&&q.space<.75),unknown:count(q=>q.space<0),
    bySetup:Object.fromEntries((version==='v5'?[1,2,3,4,5,6]:[1,2,3,4,5]).map(n=>[vm.MADualSetup(n),events.filter(e=>e.setup===n).length])),
    signals:compare(events),nearVWAP:compare(events.filter(e=>e.near)),holds:compare(watch),
    // Near an obstacle is descriptive, not evidence of a rejection by it.
    // Preserve the old report fields for original v3/v4 exports.
    ...(version==='v5'?{candidatesWith15mWindow:typed.length,unselectedNearBreakouts:compare(unselected)}
     :{beforeRoomWith15mWindow:typed.length,blockedBreakoutCandidates:compare(unselected)})};
  }
  return {bull:sideReport(1),bear:sideReport(-1)};
 }
 const summary={version,matchedEvents,before:period(begin,split),reserved:period(split,cutoff+1)};
 if(compareVersions){
  // Re-run the full state machine. Filtering the final list would conceal
  // newly eligible repeats, changed withdrawals and lost earlier signals.
  const variants={};
  for(const key of replayVariants){
   const r=key===version?result:replay(input,false,null,key);
   variants[key]=r.main.filter(e=>e.type===1&&e.grade>=1);
  }
  summary.comparison=compare(variants,m1,point,split,cutoff);
 }
 return summary;
}
function compare(variants,m1,point,split,cutoff){
 const diff=(a,b)=>a.filter(x=>!b.some(y=>x.closed===y.closed&&x.side===y.side));
 function period(from,until){
  function direction(side){
   const groups=Object.fromEntries(Object.entries(variants).map(([k,all])=>[k,all.filter(e=>e.closed>=from&&e.closed<until&&e.side===side)]));
   const measure=a=>({...score(a,m1,point,until),aOrHigher:a.filter(e=>e.grade>=2).length});
   // added/removed remain the historical v3 -> v4 comparison.
   const {v3,v4,v5}=groups;
   const delta=(a,b)=>({added:measure(diff(b,a)),removed:measure(diff(a,b))});
   const report=Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,measure(a)]));
   if(v3&&v4)Object.assign(report,delta(v3,v4));
   if(v4&&v5)report.v5VsV4={...delta(v4,v5),
    rankChanged:measure(v5.filter(e=>v4.some(p=>p.closed===e.closed&&p.grade!==e.grade)))};
   return report;
  }
  return {bull:direction(1),bear:direction(-1)};
 }
 return {before:period(m1[0].time+60,split),reserved:period(split,cutoff+1)};
}
if(require.main===module){
 let data;
 try{data=JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));}
 catch{throw Error('Cannot read the supplied local export');}
 console.log(JSON.stringify(audit(data,Number(process.argv[3]),process.argv.includes('--compare')),null,2));
}
module.exports={score,prepare,audit,compare};
