'use strict';
// On-demand, local, price-only diagnostics. No filenames, quotes, signals or
// account identifiers in the report. Uses native M3 from a single export.
const {readFileSync}=require('node:fs');
const {prepare}=require('./audit-early-m3.cjs');
const {replay}=require('./load-early-dual.cjs');
const {evaluateFocus}=require('./m3-focus-metrics.cjs');

const MOVE=20,EPS=1e-8,HORIZONS=[15,60,120];
const round=n=>Math.round(n*10000)/10000;
function median(values){
 if(!values.length)return null;
 values.sort((a,b)=>a-b);
 return round((values[(values.length-1)>>1]+values[values.length>>1])/2);
}

// Broker-wall-clock seconds. The decision M3 CLOSE is the anchor. Begin
// with the first M1 OPEN at that timestamp. Censor a whole window on any
// gap, even if either threshold was reached before the missing minute.
// MFE and MAE cover the entire window, including travel after an EXIT.
function paths(m1,index,events,minutes,until){
 const mfe=[],mae=[],net=[];
 let reached=0,favorableFirst=0,adverseFirst=0,sameMinute=0;
 for(const e of events){
  const i=index.get(e.closed);
  if(i===undefined||e.closed+minutes*60>=until||i+minutes>m1.length)continue;
  let best=0,worst=0,fav=Infinity,adv=Infinity,k=0;
  for(;k<minutes;k++){
   const b=m1[i+k];
   if(b.time!==e.closed+60*k||![b.low,b.high,b.close].every(Number.isFinite))break;
   best=Math.max(best,e.side*((e.side>0?b.high:b.low)-e.price));
   worst=Math.max(worst,e.side*(e.price-(e.side>0?b.low:b.high)));
   if(best>=MOVE-EPS&&fav===Infinity)fav=k;
   if(worst>=MOVE-EPS&&adv===Infinity)adv=k;
  }
  if(k!==minutes)continue;
  mfe.push(best);mae.push(worst);net.push(e.side*(m1[i+k-1].close-e.price));
  if(fav!==Infinity)reached++;
  if(fav<adv)favorableFirst++;
  else if(adv<fav)adverseFirst++;
  else if(fav!==Infinity)sameMinute++;
 }
 const n=net.length;
 return {evaluable:n,censored:events.length-n,reached,
  firstTouch:{favorable:favorableFirst,adverse:adverseFirst,sameMinute,neither:n-favorableFirst-adverseFirst-sameMinute},
  medianMFE:median(mfe),medianMAE:median(mae),medianSignedClose:median(net),
  positiveClose:net.filter(x=>x>EPS).length};
}

// Runs use consecutive same-side confirmations at most 15 minutes apart.
// Count rapid flips separately. Do not connect alerts across an M3 gap.
function clusters(events,m3Index){
 let repeats=0,flips=0,length=0,longest=0,prev=null;
 for(const e of events){
  const adjacent=prev&&e.closed-prev.closed<=900&&
   (m3Index.get(e.closed)-m3Index.get(prev.closed))*180===e.closed-prev.closed;
  if(adjacent&&prev.side===e.side){repeats++;length++;}
  else {if(adjacent)flips++;length=1;}
  longest=Math.max(longest,length);
  prev=e;
 }
 return {sequences:events.length-repeats,repeatsWithin15m:repeats,flipsWithin15m:flips,longest};
}

// Use the existing price-defined, non-overlapping M3 close-to-close legs:
// first $20 crossing within 120m from the latest extreme, reset after
// crossing or gap. Only alerts from at most 10m before the extreme, BEFORE
// the crossing and with >=$10 still to go qualify. Evaluate the union on
// those identical legs to recover paired counts without multiplying runs
// that have several qualifying signals. No forward M1 horizon is needed
// for a completed leg. This is retrospective coverage, not a trade result.
function paired(a,b,union){
 if(a.opportunities!==union.opportunities||b.opportunities!==union.opportunities)
  throw Error('M3 comparison requires identical price legs');
 return {opportunities:union.opportunities,both:a.detected+b.detected-union.detected,
  v4Only:union.detected-b.detected,v5Only:union.detected-a.detected,neither:union.missed,
  missedV4:a.missed,missedV5:b.missed};
}

function compare(input,streams,from,until){
 const m1Index=new Map(input.m1.map((b,i)=>[b.time,i]));
 const m3Index=new Map(input.m3.map((b,i)=>[b.time+180,i]));
 const cohort=events=>events.filter(e=>e.type===1&&e.grade>=1&&e.closed>=from&&e.closed<until);
 const old=cohort(streams.v4),current=cohort(streams.v5);
 const legs=events=>evaluateFocus(input,events,from,until);
 const a=legs(old),b=legs(current);
 const union=legs([...old,...current].sort((x,y)=>x.closed-y.closed));
 function summarize(events,metrics){
  function side(list){
   const count=rank=>list.filter(e=>e.grade===rank).length;
   return {signals:list.length,grades:{B:count(1),A:count(2),S:count(3)},
    minutes:Object.fromEntries(HORIZONS.map(n=>[n,paths(input.m1,m1Index,list,n,until)]))};
  }
  const all=side(events),p=all.minutes[120];
  if(p.evaluable!==metrics.evaluable||p.reached!==metrics.hits||
     p.firstTouch.adverse!==metrics.oppositeFirst||p.firstTouch.sameMinute!==metrics.ties)
   throw Error('Inconsistent M1 comparison windows');
  return {all,bull:side(events.filter(e=>e.side===1)),bear:side(events.filter(e=>e.side===-1)),
   clusters:clusters(events,m3Index),fullBrokerDays:metrics.fullDays,meanPerFullDay:metrics.meanPerDay};
 }
 const key=e=>e.closed+'|'+e.side;
 const prior=new Map(old.map(e=>[key(e),e.grade]));
 const common=current.filter(e=>prior.has(key(e)));
 return {v4:summarize(old,a),v5:summarize(current,b),
  confirmations:{common:common.length,added:current.length-common.length,removed:old.length-common.length,
   reranked:common.filter(e=>e.grade!==prior.get(key(e))).length},
  pairedRuns:paired(a,b,union)};
}

function audit(data,split){
 if(!['early-dual-v4','early-dual-v5'].includes(data?.earlyAlerts?.dual?.spec))
  throw Error('Native GOLD v4 or v5 export required');
 const {input,version,result,matchedEvents,begin,cutoff}=prepare(data);
 if(input.m3.length<144)throw Error('Insufficient native M3 warm-up');
 // M3 history can predate the first exported minute. Both variants get
 // the full warm-up, but report only their shared observable interval.
 const from=Math.max(begin,input.m3[143].time+180),until=cutoff+1;
 if(from>=until||split!==undefined&&(!Number.isSafeInteger(split)||split<=from||split>=until))
  throw Error('Invalid broker-time comparison interval');
 const streams={};
 for(const variant of ['v4','v5']){
  const run=variant===version?result:replay(input,false,null,variant);
  streams[variant]=run.main;
 }
 const period=(start,end)=>compare(input,streams,start,end);
 return {spec:'m3-price-comparison-v1',source:version,matchedEvents,exploratory:true,
  basis:'GOLD BID, gross USD price movement, no fills or costs',moveUSD:MOVE,
  windowsMayOverlap:true,all:period(from,until),
  ...(split===undefined?{}:{earlier:period(from,split),later:period(split,until)})};
}

if(require.main===module){
 try{
  const [file,split,...args]=process.argv.slice(2);
  if(!file||args.length||split!==undefined&&!/^\d+$/.test(split))
   throw Error('Usage: node mt5/tests/compare-m3-price.cjs goldExport [splitBrokerSeconds]');
  let data;
  try{data=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
  catch{throw Error('Cannot read the supplied local GOLD export');}
  console.log(JSON.stringify(audit(data,split===undefined?undefined:Number(split)),null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={audit,compare};
