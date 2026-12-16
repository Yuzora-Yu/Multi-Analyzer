'use strict';
// On-demand comparison with a native M3 export. No directory discovery,
// network, output files, individual quotes or receipt data.
const {readFileSync}=require('node:fs');
const {load,replay}=require('./load-early-dual.cjs');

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

function audit(data,split,compareVersions=false){
 const src=data.earlyAlerts,d=src?.dual,point=data.point;
 if(data.symbol!=='GOLD'||data.chartPriceBasis!=='BID'||!data.volumeBasis?.includes('tick')||
    !(point>0)||!src?.available||!d?.m3Available||!['early-dual-v3','early-dual-v4'].includes(d.spec))
  throw Error('Native early-dual GOLD Bid history required');
 const cutoff=Math.min(data.exportedServerTime,src.sourceCutoffServerTime);
 function rates(arr,seconds){
  const end=seconds===180?Math.min(cutoff,d.m3CutoffServerTime):cutoff;
  const bars=arr.filter(b=>b.time+seconds<=end).map(b=>({...b,spread:b.spreadPoints,tick_volume:b.tickVolume,real_volume:b.realVolume}));
  if(!bars.length||bars.some((b,i)=>!Number.isSafeInteger(b.time)||(i>0&&b.time<=bars[i-1].time)))throw Error('Missing or unordered history');
  return bars;
 }
 const m1=rates(src.sourceCandles,60),m3=rates(d.m3Candles,180);
 const begin=m1[0].time+60;
 if(!Number.isSafeInteger(split)||split<=begin||split>cutoff)throw Error('Supply an in-range split as broker-wall-clock seconds');
 const starts=m1.map(b=>{
  const day=Math.floor(b.time/86400),s=data.sessions.find(x=>x.weekday===(day+4)%7);
  return b.time%86400<=(s?s.startSeconds%86400:0);
 });
 const candidates=[],vm=load();
 const version=d.spec==='early-dual-v3'?'v3':'v4';
 const input={m1,m3,point,starts,m5:rates(src.m5Candles,300),m15:rates(src.m15Candles,900),
  h1:rates(src.h1Candles,3600),h4:rates(src.h4Candles,14400)};
 const result=replay(input,false,q=>candidates.push(q),version);
 const {main,f3,holds}=result;
 const signals=main.flatMap((e,i)=>e.type===1&&e.grade>=1?[{...e,setup:f3[i].setup,near:vm.MADualNearVWAP(e,f3[i])}]:[]);
 const matched=main.length===d.m3Events.length&&main.every((e,i)=>{
  const x=d.m3Events[i];
  return x.id==='dual-'+version+':M3:'+vm.EarlyID(e)&&x.event===vm.MAEarlyTypeName(e.type)&&
   x.confirmedServerTime===e.closed&&x.setup===vm.MADualSetup(f3[i].setup)&&
   x.side===(e.side>0?'BULL':'BEAR')&&x.rank==='CBAS'[e.grade]&&Math.abs(e.boundary-x.withdrawalClose)<1e-7;
 });
 if(!matched||signals.some(e=>!candidates.some(q=>q.closed===e.closed&&q.side===e.side)))
  throw Error('Replay differs from the saved events or lacks decision trace');
 function period(from,until){
  function sideReport(side){
   const selected=e=>e.side===side&&e.closed>=from&&e.closed<until;
   const events=signals.filter(selected),watch=holds.filter(selected);
   const typed=candidates.filter(q=>selected(q)&&q.closed+900<until);
   const count=test=>typed.filter(test).length;
   const compare=list=>score(list,m1,point,until);
   const blockedBreaks=typed.filter(q=>(q.setup===1||q.setup===4)&&q.space>=0&&q.space<.75&&!events.some(e=>e.closed===q.closed));
   return {beforeRoomWith15mWindow:typed.length,inside:count(q=>q.inside),
    near:count(q=>!q.inside&&q.space>=0&&q.space<.75),unknown:count(q=>q.space<0),
    bySetup:Object.fromEntries([1,2,3,4,5].map(n=>[vm.MADualSetup(n),events.filter(e=>e.setup===n).length])),
    signals:compare(events),nearVWAP:compare(events.filter(e=>e.near)),holds:compare(watch),
    // Overlapping candidates are diagnostic counts, not independent trades.
    blockedBreakoutCandidates:compare(blockedBreaks)};
  }
  return {bull:sideReport(1),bear:sideReport(-1)};
 }
 const summary={version,matchedEvents:main.length,before:period(begin,split),reserved:period(split,cutoff+1)};
 if(compareVersions){
  // Re-run the full state machine. Filtering the final list would conceal
  // newly eligible repeats, changed withdrawals and lost earlier signals.
  const variants={};
  for(const key of ['v3','vwap','quality','v4']){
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
   const {v3,v4}=groups;
   return Object.fromEntries(Object.entries({...groups,added:diff(v4,v3),removed:diff(v3,v4)}).map(([k,a])=>[k,measure(a)]));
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
module.exports={score,audit,compare};
