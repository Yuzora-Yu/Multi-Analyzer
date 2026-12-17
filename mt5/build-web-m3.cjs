'use strict';
// Regenerate: node mt5/build-web-m3.cjs [--check]. Only pure calculation
// functions are selected. No MT5 file access, alerts or state are ported.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const target=path.join(__dirname,'../early-m3-core.js');
const native={
  MAEarlyCore:['MAEarlyAppend','MAEarlyZoneKnown','MAEarlyObstacle','MAEarlyTypeName'],
  MAM3Structure:['MAM3Structure'],
  MAM3Watch:['MAM3Watches'],
  MAEarlyDualCore:['MAM3Recoveries','MAM3WarningOK','MADualNearVWAP','MADualHoldOK','MADualSetup',
    'MADualVwap','MADualLast','MADualFresh','MADualClassify','MADualReaction','MADualPivotRoom',
    'MADualEvidenceOK','MADualReconsider','MADualDriveATR','MADualAppend','MADualEnd','MADualPair',
    'MADualAnalyze']
};
const hashes={}, fields=new Set(), functions=[];
// Follow the MQL value-copy rules used in tests/load-early-dual.cjs.
// Arrays are modified by reference; events and per-bar states are snapshots.
function translate(body){
  return body
    .replace('MAM3Step state;', 'let state={};')
    .replace('out[i]=state;', 'out[i]={...state};')
    .replace('MAEarlyEvent bull,bear;', 'let bull={},bear={};')
    .replace(/\b(?:MADualEvidence|MAEarlyEvent|MAM3Hold|MAM3Warning|MAM3Watch|MAM3Recovery) (\w+);/g,'let $1={};')
    .replace(/\bMAEarlyEvent (\w+)=([^;]+);/g,'let $1={...($2)};')
    .replace('e=classic[next++];','e={...classic[next++]};')
    .replace('int pending[];','let pending=[];')
    .replace(/\b(?:const\s+)?(?:datetime|bool|string|double|int|MADualEvidence|MqlRates|MAFlowRow|MAM3Step)\s+/g,'let ')
    .replace(/\((?:int|double)\)/g,'')
    .replace('out[n]=e;', 'out[n]={...e};')
    .replace('facts[n]=info;', 'facts[n]={...info};')
    .replace(/(bull|bear)=e;/g,'$1={...e};');
}
for(const [name,required] of Object.entries(native)){
  const src=fs.readFileSync(path.join(__dirname,'home',name+'.mqh'),'utf8').replace(/\r\n/g,'\n');
  hashes['mt5/home/'+name+'.mqh']=crypto.createHash('sha256').update(src).digest('hex');
  for(const [,block] of src.matchAll(/struct (?:MAEarlyEvent|MADualEvidence|MAM3Step) \{([^}]+)\};/g))
    for(const [,list] of block.matchAll(/\b(?:int|datetime|double|bool) ([\w,]+);/g))
      list.split(',').forEach(k=>fields.add(k));
  const selected=new Set();
  for(const m of src.matchAll(/^(?:void|bool|int|double|string) (\w+)\(([^)]*)\) \{/gm)){
    const fn=m[1];if(!required.includes(fn))continue;
    const start=m.index+m[0].length;
    let end=start,depth=1;
    while(depth&&end<src.length){if(src[end]==='{')depth++;if(src[end]==='}')depth--;end++;}
    if(depth)throw Error('Unbalanced '+fn);
    const args=m[2].split(',').map(p=>p.trim().match(/(\w+)(?:\[\])?(\s*=\s*\w+)?$/).slice(1).join('')).join(',');
    functions.push('function '+fn+'('+args+'){'+translate(src.slice(start,end-1))+'}');
    selected.add(fn);
  }
  for(const fn of required)if(!selected.has(fn))throw Error('Missing native function '+fn);
}

function webModule(Early,View,Feed){
  'use strict';
  /*NATIVE*/
  const VERSION='early-dual-v5-web.1', MIN_BARS=220;
  const MathMin=Math.min,MathMax=Math.max,MathAbs=Math.abs,MathFloor=Math.floor,
    ArraySize=a=>a.length,ArrayResize=(a,n)=>a.length=n,ArrayInitialize=(a,v)=>a.fill(v),
    MAEarlyGrade=Early?.grade,dualWarnings=[];
  function ZeroMemory(o){for(const k of fields)o[k]=0;}

  // Closed UTC 3-minute buckets. Never merge across an outage or use a
  // partial edge bucket. Activity is Bybit exchange volume, not XM ticks.
  function aggregate3(m1){
    const bars=[];
    for(let i=2;i<m1.length;i++){
      const a=m1[i-2],b=m1[i-1],c=m1[i];
      if(a.time%180||b.time!==a.time+60||c.time!==a.time+120)continue;
      bars.push({time:a.time,open:a.open,high:Math.max(a.high,b.high,c.high),
        low:Math.min(a.low,b.low,c.low),close:c.close,
        tick_volume:a.tick_volume+b.tick_volume+c.tick_volume,real_volume:0,spread:c.spread});
    }
    return bars;
  }

  // In a scheduled market break the native engine ends pending episodes
  // and resets local structure on the first subsequent bar. Missing
  // in-session bars are a data-quality issue, not a signal.
  function missed(from,to,seconds){
    if(to-from>7*86400)return true;
    for(let t=from;t<to;t+=seconds)if(Feed.barExpected('gold',t*1000,seconds/60))return true;
    return false;
  }
  function checked(input,key,seconds,cutoff,from=0){
    const name=key.toUpperCase();
    if(!Array.isArray(input[key]))throw Error(name+'_HISTORY');
    // A real zero-volume bar is distinct from missing volume data.
    if(input[key].some(b=>b.confirmed!==false&&b.time+seconds*1000<=cutoff&&
      (!Number.isFinite(b.volume)||b.volume<0)))throw Error(name+'_VOLUME');
    const bars=View.checked(input[key],seconds,cutoff,'EXCHANGE_VOLUME');
    for(let i=0;i<bars.length;i++){
      const t=bars[i].time;
      if(t%seconds)throw Error(name+'_ALIGNMENT');
      if(i&&t>=from&&missed(bars[i-1].time+seconds,t,seconds))throw Error(name+'_GAP');
    }
    if(!bars.length)throw Error(name+'_HISTORY');
    if(seconds>60&&missed(bars.at(-1).time+seconds,Math.floor(cutoff/(seconds*1000))*seconds,seconds))
      throw Error(name+'_STALE');
    return bars;
  }

  function run(input){
    const {point,now=Date.now()}=input;
    if(!Early||!View||!Feed)throw Error('ENGINE_UNAVAILABLE');
    if(!(Number.isFinite(point)&&point>0))throw Error('POINT_REQUIRED');
    if(!(Number.isSafeInteger(now)&&now>0))throw Error('CLOCK_REQUIRED');
    const m1=checked(input,'m1',60,now),cutoff=m1.at(-1).time+60;
    if(now-cutoff*1000>90000)throw Error('M1_STALE');
    const m3=aggregate3(m1),n=m3.length;
    if(n<MIN_BARS)throw Error('M3_HISTORY');
    const through=m3.at(-1).time+180;
    if(cutoff-through>=180)throw Error('M3_GAP');
    if(m3.at(-1).tick_volume<=0)throw Error('M3_ACTIVITY');
    const parents=[],contexts={};
    let safeFrom=0;
    for(const [key,seconds,min] of [['m5',300,144],['m15',900,60],['h1',3600,144],['h4',14400,60]]){
      const frame=checked(input,key,seconds,through*1000,m3[0].time);
      if(frame.length<min)throw Error(key.toUpperCase()+'_HISTORY');
      safeFrom=Math.max(safeFrom,frame[min-1].time+seconds);
      parents.push([frame,seconds,key.toUpperCase()]);
      if(key==='m5'||key==='h1')contexts[key]=Early.contexts(frame,View.rows(frame),seconds);
    }
    // M1 cannot provide an obstacle, setup or direction for the M3 lane.
    // It supplies the underlying trades and the UTC-day VWAP only. If
    // 00:00 UTC isn't covered, dependent setups remain unavailable.
    const zones=Early.zones(parents),rows=View.rows(m3),ctx=Early.contexts(m3,rows,180);
    const vwap=[],steps=[],recoveries=[],events=[],facts=[],holds=[];
    MADualVwap(m1,m1.map(b=>b.time%86400===0),vwap);
    MAM3Structure(m3,rows,ctx,through,steps);
    MAM3Recoveries(m3,rows,through,recoveries);
    MADualAnalyze(m3,rows,180,m1,vwap,ctx,contexts.m5,contexts.h1,zones,[],point,
      through,events,facts,steps,holds,Math.max(parents[1][0][59].time+900,parents[3][0][59].time+14400));
    const watches=[];
    MAM3Watches(m3,rows,through,watches);
    MADualReconsider(events,facts,watches);
    const w=watches.at(-1);
    const watch=w?.closed===through?{confirmedAt:w.closed*1000,side:w.side>0?'BULL':w.side<0?'BEAR':'FLAT',
      kind:w.kind===1?'STALL':'SQUEEZE',high:w.high,low:w.low,price:w.price}:null;
    const base=e=>({sourceTime:(e.closed-180)*1000,confirmedAt:e.closed*1000,
      side:e.side>0?'BULL':'BEAR',price:e.price});
    const closedVwap=vwap[m1.length-1-(cutoff-through)/60];
    return {available:true,reason:null,watch,through:through*1000,version:VERSION,reconstructed:true,
      basis:'BYBIT_VOLUME_M1_UTC',realDelivery:false,m3Bars:n,vwap:closedVwap||null,
      cloud:ctx.at(-1).cloud,alignment:ctx.at(-1).alignment,
      events:events.map((e,i)=>{
        const f=facts[i];
        return {...base(e),episodeConfirmedAt:e.episode*1000,type:MAEarlyTypeName(e.type),
          rank:'CBAS'[e.grade],trigger:MADualSetup(f.setup),withdrawalClose:e.boundary,
          reference:e.reference,activityRatio:e.volumeRatio>0?e.volumeRatio:null,
          reconsider:f.reconsider>0?"BULL":f.reconsider<0?"BEAR":null,alreadyRunning:!!f.running,insideOpposingBand:!!f.insideBand,zonePolicy:"CONTEXT_ONLY",obstacleSpaceR:e.spaceR>=0?e.spaceR:null,entryDayVWAP:f.vwap||null,
          nearVWAP:f.vwap>0?MADualNearVWAP(e,f):null,drive:!!f.drive,counterReaction:!!f.counterReaction,
          structureBreak:!!e.structureBreak,m5Aligned:!!e.m5Aligned,h1Aligned:!!e.h1Aligned,
          zone:e.zoneContext?{low:e.zoneLow,high:e.zoneHigh,seconds:e.zoneSeconds,formedAt:e.zoneFormed*1000}:null};
      }).filter(e=>e.episodeConfirmedAt>=safeFrom*1000),
      structure:steps.filter(e=>e.change===2).map(e=>({...base(e),level:e.level,broken:e.broken})),
      warnings:dualWarnings.filter(e=>e.closed>=safeFrom).map(e=>({...base(e),rank:'A!',trigger:MADualSetup(e.setup)})),
      recoveries:recoveries.map(e=>({...base(e),reference:e.reference})),
      holds:holds.filter(e=>e.closed>=safeFrom).map(e=>({...base(e),inside:!!e.inside,obstacleSpaceR:e.spaceR}))};
  }
  function evaluate(input={}){
    try{return run(input?.frames?{...input.frames,point:input.point,now:input.now}:input);}
    catch(error){
      const reason=/^[A-Z0-9_]+$/.test(error.message)?error.message:'M3_CALCULATION';
      return {available:false,reason,watch:null,through:null,version:VERSION,events:[],structure:[],warnings:[],holds:[],recoveries:[]};
    }
  }
  return Object.freeze({VERSION,MIN_BARS,SOURCE_HASHES,evaluate});
}

const output=`/* Generated by mt5/build-web-m3.cjs from Home.28 early-dual-v5. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=node?factory(require('./early-alert-core.js'),require('./early-alert-view.js'),require('./market-feed.js'))
    :factory(root.MultiAnalyzerEarly,root.MultiAnalyzerEarlyView,root.MultiAnalyzerFeed);
  if(node)module.exports=api;else root.MultiAnalyzerM3=api;
})(globalThis,${webModule.toString().replace(/\r\n/g,'\n').replace('/*NATIVE*/',()=>
  'const SOURCE_HASHES=Object.freeze('+JSON.stringify(hashes)+'),fields='+JSON.stringify([...fields])+';\n'+functions.join('\n'))});
`;
if(process.argv.includes('--check')){
  if(fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n')!==output)throw Error('M3_GENERATED_SOURCE_STALE');
}else fs.writeFileSync(target,output);
