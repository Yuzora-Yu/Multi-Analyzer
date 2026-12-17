'use strict';
// Offline, broker-wall-clock seconds, GOLD Bid prices. The caller supplies an
// already frozen stream (one row per alert, never inferred from later bars).
// These are price paths, not fills, realized returns or delivery receipts.
const MINUTE=60,M3=180,H4=14400,DAY=86400,MOVE=20,EPS=1e-8;
const round=x=>Math.round(x*10000)/10000;
function median(a){
 if(!a.length)return null;
 a.sort((x,y)=>x-y);
 return round((a[(a.length-1)>>1]+a[a.length>>1])/2);
}

// Search only the last six consecutive completed H4 bars known at the signal.
// No use of the forming H4 or stale levels across missing bars. Past context
// may precede the reporting period. This is a level proxy, not an OB/FVG.
function levelDistance(h4,last,e){
 if(last<5||e.closed-h4[last].time>=2*H4)return Infinity;
 let nearest=Infinity;
 for(let j=last;j>last-6;j--){
  if(h4[j].time!==h4[last].time-(last-j)*H4)return Infinity;
  const distance=e.side*((e.side>0?h4[j].high:h4[j].low)-e.price);
  if(distance>=10-EPS&&distance<=MOVE+EPS)nearest=Math.min(nearest,distance);
 }
 return nearest;
}

function outcomes({m1,h4=[]},events,until){
 const index=new Map(m1.map((b,i)=>[b.time,i]));
 const result={total:events.length,excluded:0,evaluable:0,hits:0,hits60:0,oppositeFirst:0,ties:0,
  againstAt10:0,hitsAfterAgainstAt10:0,hitsAfterDirectionalExit:0,
  medianMaeToHit:null,hitsAfterAdverse5:0,positive120:0,meanSigned120:null,h4Eligible:0,h4Hits:0};
 const adverse=[];
 let last=-1,sum=0;
 for(const e of events){
  const i=index.get(e.closed);
  // Omit even early hits if the identical 120-minute follow-up is missing.
  // The decision candle finishes at e.closed. Start with the NEXT M1.
  if(i===undefined||e.closed+120*MINUTE>=until||i+120>m1.length){result.excluded++;continue;}
  let hit=Infinity,opposite=Infinity,firstFive=Infinity,mae=0,best=0,covered=true;
  for(let k=0;k<120;k++){
   const b=m1[i+k];
   if(b.time!==e.closed+k*MINUTE||![b.high,b.low,b.close].every(Number.isFinite)){
    covered=false;break;
   }
   const favorable=e.side*((e.side>0?b.high:b.low)-e.price);
   const against=e.side*(e.price-(e.side>0?b.low:b.high));
   best=Math.max(best,favorable);
   if(hit===Infinity){
    // Conservatively include the whole crossing minute for MAE. Its high/low
    // ordering is unknown, so only EARLIER adverse moves count as "after 5".
    mae=Math.max(mae,against);
    if(favorable>=MOVE-EPS)hit=k;
   }
   if(against>=5-EPS)firstFive=Math.min(firstFive,k);
   if(against>=MOVE-EPS)opposite=Math.min(opposite,k);
  }
  if(!covered){result.excluded++;continue;}
  result.evaluable++;
  // A retracement or a legacy directional exit can precede the larger move.
  // These labels belong to the evaluation only, never to candidate selection.
  const againstAt10=e.side*(m1[i+9].close-e.price)<-EPS;
  if(againstAt10)result.againstAt10++;
  if(hit!==Infinity){
   result.hits++;
   if(againstAt10&&hit>=10)result.hitsAfterAgainstAt10++;
   if(e.directionalExit>e.closed&&e.directionalExit<=e.closed+hit*MINUTE)result.hitsAfterDirectionalExit++;
   if(hit<60)result.hits60++;
   if(firstFive<hit)result.hitsAfterAdverse5++;
   adverse.push(mae);
  }
  // A favorable touch still counts if the adverse side hit first. Surface
  // that risk separately, including adverse-only paths and same-minute ties.
  if(opposite<hit)result.oppositeFirst++;
  else if(opposite!==Infinity&&opposite===hit)result.ties++;
  const net=e.side*(m1[i+119].close-e.price);
  if(net>EPS)result.positive120++;
  sum+=net;
  while(last+1<h4.length&&h4[last+1].time+H4<=e.closed)last++;
  const distance=levelDistance(h4,last,e);
  if(distance!==Infinity){
   result.h4Eligible++;
   if(best>=distance-EPS)result.h4Hits++;
  }
 }
 result.medianMaeToHit=median(adverse);
 if(result.evaluable)result.meanSigned120=round(sum/result.evaluable);
 return result;
}

// Count alert timestamps, including those whose outcomes are censored. Only
// broker dates represented by M3 bars are counted (no manufactured weekends).
// A full day has >=450 completed M3 bars opening on it within the cohort.
function frequency(m3,events,from,until){
 const days=new Map(),counts=new Map();
 for(const b of m3){
  if(b.time<from||b.time+M3>until)continue;
  const day=Math.floor(b.time/DAY);
  days.set(day,(days.get(day)||0)+1);
 }
 for(const e of events){
  const day=Math.floor(e.closed/DAY);
  counts.set(day,(counts.get(day)||0)+1);
 }
 const daily=[];
 for(const [day,n] of days)if(n>=450)daily.push(counts.get(day)||0);
 return {fullDays:daily.length,excludedDays:days.size-daily.length,
  meanPerDay:daily.length?round(daily.reduce((s,n)=>s+n,0)/daily.length):null,
  minPerDay:daily.length?Math.min(...daily):null,maxPerDay:daily.length?Math.max(...daily):null,
  zeroDays:daily.filter(n=>!n).length,oneToFiveDays:daily.filter(n=>n>=1&&n<=5).length};
}

// Independent opportunity denominator from M3 closes, never from alerts.
// First passage from the LAST extreme in up to 120 continuous minutes. A gap
// restarts the series. A crossing becomes the first close of the next leg.
// Detection is retrospective matching only: a signal need not itself have
// two hours of future data if this price opportunity has already completed.
function coverage(m3,events,from,until){
 const bars=m3.filter(b=>b.time+M3>=from&&b.time+M3<until);
 let segment=0,leg=0,cursor=0,opportunities=0,detected=0,reversals=0,detectedReversals=0;
 for(let i=1;i<bars.length;i++){
  if(bars[i].time!==bars[i-1].time+M3){segment=leg=i;continue;}
  const begin=Math.max(leg,i-40);
  let low=begin,high=begin;
  for(let j=begin+1;j<i;j++){
   if(bars[j].close<=bars[low].close)low=j;
   if(bars[j].close>=bars[high].close)high=j;
  }
  const side=bars[i].close-bars[low].close>=MOVE-EPS?1:
   bars[high].close-bars[i].close>=MOVE-EPS?-1:0;
  if(!side)continue;
  const anchor=side>0?low:high,threshold=bars[anchor].close+side*MOVE;
  const start=Math.max(bars[leg].time+M3,bars[anchor].time+M3-10*MINUTE);
  const crossing=bars[i].time+M3;
  let found=false,turn=false;
  // Retain early alerts, even >10 minutes before the crossing. A notification
  // on the crossing close is late. Price room is measured to the threshold,
  // not to any overshoot. No alert can detect two consecutive legs.
  for(;cursor<events.length&&events[cursor].closed<crossing;cursor++){
   const e=events[cursor];
   if(e.closed>=start&&e.side===side&&side*(threshold-e.price)>=10-EPS)found=true;
  }
  // A reversal needs a full contiguous prior hour and a move of >=10 in
  // the other direction from a close in that hour to the extreme.
  if(anchor-segment>=20){
   for(let j=anchor-20;j<anchor;j++){
    if(side*(bars[j].close-bars[anchor].close)>=10-EPS){turn=true;break;}
   }
  }
  opportunities++;
  if(found)detected++;
  if(turn){reversals++;if(found)detectedReversals++;}
  leg=i;
 }
 return {opportunities,detected,missed:opportunities-detected,reversals,detectedReversals};
}

// from and until bound the confirmation cohort [from, until). Complete M1
// horizons must also close strictly before until. The three denominators
// (evaluable alerts, full dates, completed price legs) are intentionally distinct.
function evaluateFocus(input,events,from,until){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(until)||until<=from)throw Error('Invalid broker-time cohort');
 if(events.some((e,i)=>!Number.isSafeInteger(e.closed)||(i&&events[i-1].closed>e.closed)||
    ![1,-1].includes(e.side)||!Number.isFinite(e.price)))throw Error('Expected ordered, priced directional events');
 const list=events.filter(e=>e.closed>=from&&e.closed<until);
 return {...outcomes(input,list,until),...frequency(input.m3,list,from,until),...coverage(input.m3,list,from,until)};
}
module.exports={evaluateFocus};
