'use strict';
// Offline, user-supplied exports only. Report counts, never ticks, trades or file names.
const fs=require('node:fs');
const {load,replay,aggregate3}=require('./load-early-dual.cjs');
const {rows}=require('../../early-alert-view.js');
const {contexts}=require('../../early-alert-core.js');
const frames={m1:['sourceCandles',60],m5:['m5Candles',300],m15:['m15Candles',900],h1:['h1Candles',3600],h4:['h4Candles',14400]};
const byTime=(a,b)=>a.time-b.time;
const round=n=>Math.round(n*1000)/1000;
function history(exports,cutoff){
 const maps=Object.fromEntries(Object.keys(frames).map(k=>[k,new Map()]));
 const starts=new Map();
 let point=0,previous=0,duplicates=0,activityRevisions=0;
 for(const data of exports){
  const src=data.earlyAlerts;
  const stamp=data.exportedServerTime;
  if(!Number.isSafeInteger(stamp)||stamp<previous||data.symbol!=='GOLD'||data.chartPriceBasis!=='BID'||
     !data.volumeBasis?.includes('tick')||!src?.available||!Array.isArray(data.sessions)||
     !Number.isSafeInteger(src.sourceCutoffServerTime)||!(data.point>0)||point&&data.point!==point)
    throw Error('Use chronological compatible GOLD Bid exports with tick activity');
  previous=stamp;point=data.point;
  const end=Math.min(stamp,src.sourceCutoffServerTime,cutoff);
  for(const [frame,[name,sec]] of Object.entries(frames)){
   for(const b of src[name]||[]){
    if(b.time+sec>end)continue;
    if(!Number.isSafeInteger(b.time)||b.time%60||![b.open,b.high,b.low,b.close,b.tickVolume].every(Number.isFinite)||
       !(b.low>0&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)))throw Error('Invalid bar');
    const old=maps[frame].get(b.time);
    if(old){
     if(['open','high','low','close'].some(k=>old[k]!==b[k]))throw Error('Conflicting prices, resolve first');
     if(b.tickVolume!==old.tick_volume)activityRevisions++;
     if(frame==='m1')duplicates++;
     continue; // first saved observation only
    }
    maps[frame].set(b.time,{...b,spread:b.spreadPoints,tick_volume:b.tickVolume,real_volume:b.realVolume});
    if(frame==='m1'){
     const weekday=(Math.floor(b.time/86400)+4)%7;
     const open=Math.min(...data.sessions.filter(s=>s.weekday===weekday).map(s=>s.startSeconds));
     // EarlyHasSessionStart permits a quote before the first trade session.
     starts.set(b.time,b.time%86400<=(Number.isFinite(open)?open%86400:0));
    }
   }
  }
 }
 const input=Object.fromEntries(Object.entries(maps).map(([k,m])=>[k,[...m.values()].sort(byTime)]));
 if(Object.values(input).some(x=>x.length<60))throw Error('Insufficient frame history');
 input.point=point;
 input.starts=input.m1.map((b,i)=>(!i||Math.floor(input.m1[i-1].time/86400)!==Math.floor(b.time/86400))&&starts.get(b.time));
 input.m3=aggregate3(input.m1);
 if(input.m3.length<155)throw Error('Insufficient contiguous M3 history');
 return {input,duplicates,activityRevisions};
}
// All inputs to a candidate end at its own confirmed M3 close. Future prices
// are first read in evaluate(), after the lists of candidates have been frozen.
function streams(input){
 const {m1,m3,m5}=input;
 const {main,f3,vwap,warnings,steps}=replay(input);
 const r=rows(m3),parent=contexts(m5,rows(m5),300);
 const prices=new Map(m1.map((b,i)=>[b.time+60,vwap[i]]));
 const groups={visible:[],standard:[],noCounter:[],structure:[],cross:[],impulse:[],activity:[],aligned:[],recovery:[],
  tight:[],sweep:[],retest:[],earlyTurn:[],strongRecovery:[],fastTurn:[]};
 main.forEach((e,i)=>{
  if(e.type!==1||e.grade<1)return;
  groups.visible.push(e);
  if(e.grade>=2)groups.standard.push(e);
  if(!f3[i].counterReaction)groups.noCounter.push(e);
 });
 groups.standard.push(...warnings);groups.visible.push(...warnings);groups.noCounter.push(...warnings);
 let j=-1;
 for(let i=144;i<m3.length;i++){
  const b=m3[i],p=m3[i-1],x=r[i],atr=r[i-1].atr,closed=b.time+180;
  if(b.time-m3[i-10].time!==1800||!(atr>0&&b.high>b.low&&b.tick_volume>0))continue;
  while(j+1<parent.length&&parent[j+1].closed<=closed)j++;
  const side=Math.sign(b.close-b.open),sig={closed,side};
  if(!side)continue;
  if(steps[i]?.change===2)groups.structure.push(sig);
  const v=prices.get(closed),prev=prices.get(closed-180);
  const edge=n=>Math.max(...m3.slice(i-n,i).map(q=>side>0?q.high:-q.low));
  const body=Math.abs(b.close-b.open)/atr,position=(side>0?b.close-b.low:b.high-b.close)/(b.high-b.low);
  const back=Math.min(...m3.slice(i-8,i).map(q=>side>0?q.low:-q.high));
  const regained=side*b.close>edge(3)&&side*(b.close-x.e13)>0;
  if(position>=.7&&body>=.5){
   if((side>0?b.low:-b.high)<back&&side*b.close>edge(1))groups.sweep.push(sig);
   if(regained&&side*(p.close-r[i-1].e13)<=0&&side*(p.close-m3[i-10].close)<-atr){
    groups.earlyTurn.push(sig);
   }
   if(regained&&side*(x.e5-x.e13)>0&&side*(x.e13-x.e21)>0&&v>0&&side*(b.close-v)>0&&
    m3.slice(i-3,i).some((q,k)=>side*((side>0?q.low:q.high)-r[i-3+k].e13)<=0))groups.retest.push(sig);
   if(edge(8)-back<=3*atr&&side*b.close>edge(8)+.05*atr)groups.tight.push(sig);
  }
  if(steps[i]?.change===2&&body>=.8&&position>=.8)groups.fastTurn.push(sig);
  if(body<.8||position<.8||side*(b.close-x.e13)<=0)continue;
  const swing=side*b.close>edge(8)+.05*atr;
  const active=x.volumeRatio>=1.5;
  const supporting=j>=0&&closed-parent[j].closed<300&&parent[j].alignment===side;
  const cross=v>0&&prev>0&&side*(p.close-prev)<=0&&side*(b.close-v)>0;
  if(cross&&swing)groups.cross.push(sig);
  if(swing){
   groups.impulse.push(sig);
   if(active)groups.activity.push(sig);
   if(active&&supporting&&v>0&&side*(b.close-v)>0)groups.aligned.push(sig);
  }
  if(active&&side*b.close>edge(3)&&side*(b.close-x.e21)>0&&side*(p.close-r[i-1].e21)<=0)
   groups.recovery.push(sig);
 }
 // The shipped engine already gates its events. A fixed same-side cooldown
 // applies to each standalone exploratory detector before union, not after scoring.
 for(const [name,events] of Object.entries(groups)){
  events.sort((a,b)=>a.closed-b.closed);
  if(['standard','visible','noCounter','structure'].includes(name))continue;
  const last=new Map();
  groups[name]=events.filter(e=>{
   if(last.has(e.side)&&e.closed-last.get(e.side)<720)return false;
   last.set(e.side,e.closed);return true;
  });
 }
 // Run the same recovery body and cooldown as the indicator.
 load().MAM3Recoveries(m3,r,m3.at(-1).time+180,groups.strongRecovery);
 const merge=(base,extra)=>{
  const keys=new Set(base.map(e=>e.closed+':'+e.side));
  return base.concat(extra.filter(e=>!keys.has(e.closed+':'+e.side))).sort((a,b)=>a.closed-b.closed);
 };
 for(const key of ['structure','cross','aligned','recovery','tight','sweep','retest','earlyTurn','fastTurn','strongRecovery'])
  groups['plus_'+key]=merge(groups.standard,groups[key]);
 groups.combined=merge(groups.plus_fastTurn,groups.strongRecovery);
 groups.visibleWithWatch=merge(groups.visible,groups.strongRecovery);
 groups.onlyNew=groups.combined.filter(e=>!groups.visible.some(v=>v.closed===e.closed&&v.side===e.side));
 return {groups,r};
}
// First qualifying anchor per non-overlapping 30 min window. An early
// detection must precede the 2 ATR close. Crossing-bar alerts count as late.
// Same count, directions and intraday blocks. Rotate only WATCH labels within
// eligible closes of each four-hour block. Keep the existing detector fixed.
// This is a descriptive timing control, not an out-of-sample significance test.
function timingControl(windows,moves,base,watch){
 const blocks=new Map(),hits=new Map(),detected=new Set();
 for(const t of windows.keys()){
  const key=Math.floor(t/14400);
  if(!blocks.has(key))blocks.set(key,{times:[],signals:[]});
  blocks.get(key).times.push(t);
 }
 for(const [i,m] of moves.entries())
  for(let t=m.closed-180;t<m.threshold;t+=180)hits.set(t*m.side,i);
 for(const e of base){
  const k=hits.get(e.closed*e.side);
  if(k!==undefined)detected.add(k);
 }
 for(const e of watch){
  if(!windows.has(e.closed))continue;
  const b=blocks.get(Math.floor(e.closed/14400));
  b.signals.push([b.times.indexOf(e.closed),e.side]);
 }
 let seed=1;
 const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
 function one(actual){
  const extra=new Set();
  for(const {times,signals} of blocks.values()){
   const k=actual?0:Math.floor(random()*times.length);
   for(const [i,side] of signals){
    const h=hits.get(times[(i+k)%times.length]*side);
    if(h!==undefined&&!detected.has(h))extra.add(h);
   }
  }
  return {caught:extra.size,turns:[...extra].filter(i=>moves[i].turn).length};
 }
 const samples=1000;
 let caught=0,turns=0;
 for(let i=0;i<samples;i++){const x=one(false);caught+=x.caught;turns+=x.turns;}
 return {samples,extra:one(true),meanShifted:{caught:round(caught/samples),turns:round(turns/samples)}};
}
function evaluate(bars,r,groups,from,until){
 const windows=new Map(),moves=[];
 let next=-Infinity;
 for(let i=144;i<bars.length-10;i++){
  const b=bars[i],closed=b.time+180,atr=r[i-1].atr;
  if(closed-1800<from||closed+1800>=until||!(atr>0)||b.time-bars[i-10].time!==1800||
      bars[i+10].time-b.time!==1800)continue;
  const delta=k=>(bars[i+k].close-b.close)/atr;
  const side=Math.sign(delta(5));
  const hit=dir=>[1,2,3,4,5].find(k=>dir*delta(k)>=2);
  const first=hit(side);
  const isMove=!!first&&side*delta(5)>=1;
  const turn=isMove&&side*delta(-10)>=1.5&&side*delta(10)>=1;
  windows.set(closed,{side,isMove,turn,net:delta(5)});
  if(isMove&&closed>=next){
   moves.push({closed,side,turn,threshold:closed+first*180});
   next=closed+1800;
  }
 }
 function measure(list,dir=0){
  const all=list.filter(e=>e.closed>=from&&e.closed<until&&(!dir||e.side===dir));
  const usable=all.filter(e=>windows.has(e.closed));
  const relevant=moves.filter(m=>!dir||m.side===dir);
  let hit=0,late=0,reversed=0,lag=0,lead=0,turnLead=0;
  for(const m of relevant){
   // The movement has a complete window. An alert inside it can be timed even
   // if its own, later 30-minute horizon is not yet available for follow-up.
   const first=all.find(e=>e.side===m.side&&e.closed>=m.closed-180&&e.closed<=m.threshold);
   if(!first)continue;
   if(first.closed===m.threshold){late++;continue;}
   hit++;if(m.turn){reversed++;turnLead+=(m.threshold-first.closed)/60;}
   lag+=(first.closed-m.closed)/60;lead+=(m.threshold-first.closed)/60;
  }
  let large=0,opposite=0,sustained=0,reverseSignals=0;
  for(const e of usable){
   const w=windows.get(e.closed);
   if(w.net*e.side<=0)opposite++; // includes unchanged closes
   if(w.net*e.side>=1)sustained++;
   if(w.isMove&&w.side===e.side){large++;if(w.turn)reverseSignals++;}
  }
  return {n:usable.length,excluded:all.length-usable.length,large,reverseSignals,opposite,sustained,
   opportunities:relevant.length,caught:hit,missed:relevant.length-hit,late,
   turns:relevant.filter(m=>m.turn).length,caughtTurns:reversed,
   meanTurnLeadMin:reversed?round(turnLead/reversed):null,
   meanDelayMin:hit?round(lag/hit):null,meanLeadMin:hit?round(lead/hit):null};
 }
 const reports=Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{both:measure(v),bull:measure(v,1),bear:measure(v,-1)}]));
 const baseline=[1,-1].map(side=>{
  const all=[...windows.values()];
  return {side,n:all.length,large:all.filter(w=>w.isMove&&w.side===side).length,sustained:all.filter(w=>w.net*side>=1).length};
 });
 const control=groups.visible&&groups.strongRecovery?timingControl(windows,moves,groups.visible,groups.strongRecovery):null;
 return {eligible:windows.size,baseline,reports,control};
}
function research(exports,split,cutoff,phase='both'){
 if(!Number.isSafeInteger(split)||!Number.isSafeInteger(cutoff)||cutoff<=split)throw Error('Supply split and end in broker seconds');
 const {input,duplicates,activityRevisions}=history(exports,phase==='design'?split:cutoff);
 const {groups,r}=streams(input),m=input.m3;
 if(split<=m[0].time||phase!=='design'&&split>=m.at(-1).time)throw Error('Split outside data');
 const summary={m1:input.m1.length,syntheticM3:m.length,duplicates,activityRevisions,
  design:evaluate(m,r,groups,m[0].time,split)};
 if(phase!=='design')summary.later=evaluate(m,r,groups,split,cutoff);
 return summary;
}
if(require.main===module){
 const [split,cutoff,phase,...paths]=process.argv.slice(2);
 if(!paths.length||!['design','both'].includes(phase))throw Error('Supply split end design|both and ordered export paths');
 function* read(){for(const file of paths){
  try{yield JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
  catch{throw Error('Unreadable export');}
 }}
 console.log(JSON.stringify(research(read(),+split,+cutoff,phase),null,2));
}
module.exports={history,streams,evaluate,research,timingControl};
