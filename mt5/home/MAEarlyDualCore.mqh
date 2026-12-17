#ifndef MA_EARLY_DUAL_CORE
#define MA_EARLY_DUAL_CORE
#include "MAEarlyCore.mqh"
#include "MAM3Structure.mqh"
#include "MAM3Watch.mqh"

// early-dual-v5. Native core, also compiled into the browser preview.
enum MAEarlyMode {
 MA_EARLY_CLASSIC=0, // 従来 M1表示・M1通知
 MA_EARLY_M3_KEEP=1, // 従来M1＋確定M3を表示・M3通知
 MA_EARLY_M3_ONLY=3, // 全時間足に確定M3のみ表示・M3通知
 MA_EARLY_DUAL=2     // 試験用 絞り込みM1＋確定M3を表示・M3通知
};
// Visual priority only. Never consume an original event, rewrite its grade,
// or suppress an A/S. Look only at earlier decisions, not at later EXITs.
int MADualCaution(const MAEarlyEvent &events[],const int index) {
 MAEarlyEvent e=events[index];
 if(e.grade>=2||e.type!=1) return 0;
 for(int k=index-1;k>=0&&e.closed-events[k].closed<720;k--) {
  MAEarlyEvent prev=events[k];if(prev.type!=1||prev.side!=e.side||prev.grade<1) continue;
  if(e.zoneSeconds>=300&&(e.zoneSeconds!=prev.zoneSeconds||e.zoneFormed!=prev.zoneFormed)) return 0;
  return e.side*(e.price-prev.price)<e.atrBefore?2:0;
 }
 return 0;
}
struct MADualEvidence {
 datetime m3Closed;
 int cloud3,setup,reconsider;
 double vwap,pairMoveATR,nextObstacleATR;
 bool breakoutPriority,counterReaction,drive,insideBand,running;
};
// Attach context to the original episode only. This pass cannot create, rank,
// cancel or postpone a signal. Ending records use the original decision time.
void MADualReconsider(const MAEarlyEvent &events[],MADualEvidence &facts[],const MAM3Watch &watches[]) {
 if(ArraySize(events)!=ArraySize(facts)) return;
 for(int i=0;i<ArraySize(events);i++) {
  facts[i].reconsider=0;
  if(facts[i].running) continue;
  if(facts[i].setup==6) {facts[i].reconsider=events[i].side;continue;}
  if(facts[i].setup!=1) continue;
  datetime prior=events[i].episode-180;
  int a=0,b=ArraySize(watches);
  while(a<b) {
   int mid=(int)MathFloor((a+b)*.5);
   if(watches[mid].closed<prior) a=mid+1;else b=mid;
  }
  if(a<ArraySize(watches)&&watches[a].closed==prior&&watches[a].kind==2)
   facts[i].reconsider=events[i].side;
 }
}
// A missed retest is context, never an MAEarlyEvent. It has no grade,
// episode, notification, pending lifetime or influence on a later decision.
struct MAM3Hold {
 datetime closed;
 int side;
 double price,spaceR,pairMoveATR;
 bool inside;
};
// Independent warning only. Not an episode, withdrawal, or entry grade.
struct MAM3Warning {
 datetime closed;
 int side,setup;
 double price,vwap,previousClose,previousVWAP,bodyATR,volumeRatio,closePosition,atrBefore,reference,boundary,spaceR;
};
MAM3Warning dualWarnings[];
// Separate observation. Never a SIGNAL, upgrade, entry or withdrawal.
struct MAM3Recovery {
 datetime closed;
 int side;
 double price,bodyATR,closePosition,priorMoveATR,reference,ema13;
};
void MAM3Recoveries(const MqlRates &bars[],const MAFlowRow &rows[],const datetime cutoff,MAM3Recovery &out[]) {
 ArrayResize(out,0);
 int n=ArraySize(bars);
 if(ArraySize(rows)!=n) return;
 datetime bullAt=0,bearAt=0;
 int start=0;
 for(int i=0;i<n;i++) {
  MqlRates b=bars[i];
  datetime closed=b.time+180;
  if(closed>cutoff) break;
  if(i>0&&b.time!=bars[i-1].time+180) start=i;
  if(b.tick_volume<=0) {start=i+1;continue;}
  if(i<144||i-start<10||!rows[i].ready||!rows[i-1].ready||rows[i-1].atr<=0||b.high<=b.low) continue;
  double atr=rows[i-1].atr;
  int side=b.close>b.open?1:-1;
  datetime prior=side>0?bullAt:bearAt;
  if(prior>0&&closed-prior<720) continue;
  double body=MathAbs(b.close-b.open)/atr;
  double position=(side>0?b.close-b.low:b.high-b.close)/(b.high-b.low);
  double drift=side*(bars[i-10].close-bars[i-1].close);
  if(body<.8||position<.8||drift<=atr||side*(bars[i-1].close-rows[i-1].e13)>0||
     side*(b.close-rows[i].e13)<=0) continue;
  double edge=side>0?bars[i-1].high:bars[i-1].low;
  for(int k=2;k<=3;k++) edge=side>0?MathMax(edge,bars[i-k].high):MathMin(edge,bars[i-k].low);
  if(side*(b.close-edge)<=0) continue;
  MAM3Recovery s;
  s.side=side;s.closed=closed;s.price=b.close;s.bodyATR=body;s.closePosition=position;
  s.priorMoveATR=drift/atr;s.reference=edge;s.ema13=rows[i].e13;
  int size=ArraySize(out);if(ArrayResize(out,size+1)!=size+1) {ArrayResize(out,0);return;}
  out[size]=s;
  if(side>0) bullAt=closed;else bearAt=closed;
 }
}
bool MAM3WarningOK(const MAEarlyEvent &e,const MADualEvidence &info,const bool fast,
 const MqlRates &m1[],const double &vwap[],const int j1,const double previousClose,
 const datetime lastWarning,const datetime lastSignal) {
 if((info.setup!=1&&info.setup!=4)||info.drive||!e.opposingZone||e.spaceR!=0||
    !fast||!e.structureBreak||!e.m5Aligned||!e.cloudContext||e.atrBefore<=0||
    e.bodyATR<.8||e.closePosition<.8||info.vwap<=0||previousClose<=0) return false;
 if((lastWarning>0&&e.closed-lastWarning<720)||(lastSignal>0&&e.closed-lastSignal<720)) return false;
 if(j1<3||j1>=ArraySize(m1)||ArraySize(vwap)!=ArraySize(m1)||vwap[j1-3]<=0||
    MathFloor((double)m1[j1-3].time/86400)!=MathFloor((double)m1[j1].time/86400)) return false;
 for(int k=0;k<=3;k++) if(m1[j1-k].time+60!=e.closed-60*k||m1[j1-k].tick_volume<=0) return false;
 return e.side*(previousClose-vwap[j1-3])<=0&&e.side*(e.price-info.vwap)>0;
}
bool MADualNearVWAP(const MAEarlyEvent &e,const MADualEvidence &info) {
 return info.vwap>0&&e.atrBefore>0&&MathAbs(e.price-info.vwap)<=.25*e.atrBefore;
}
bool MADualHoldOK(const MAEarlyEvent &e,const MAM3Step &s,const datetime lastSignal,const datetime lastHold) {
 return e.spaceR>=0&&e.spaceR<.75&&s.closed==e.closed&&s.side==e.side&&!s.breached&&
  (lastSignal==0||e.closed-lastSignal>=720)&&(lastHold==0||e.closed-lastHold>=720);
}
string MADualSetup(const int setup) {
 return setup==6?"PRICE_REVERSAL":setup==5?"M3_PULLBACK_HOLD":setup==1?"RANGE_BREAK":setup==2?"PARENT_REVERSAL":setup==3?"PULLBACK":"DISPLACEMENT";
}
string MADualLabel(const int setup) {
 return setup==6?"反転・高安奪回":setup==5?"押し戻りから再始動":setup==1?"レンジ突破":setup==2?"上位帯反転":setup==3?"押し戻り":"構造突破";
}
// Both lanes use the same broker-day M1 VWAP, through the decision close only.
void MADualVwap(const MqlRates &m1[],const bool &starts[],double &out[]) {
 int n=ArraySize(m1);ArrayResize(out,n);ArrayInitialize(out,0);
 if(ArraySize(starts)!=n) return;
 bool valid=false;double sum=0,ticks=0;
 for(int i=0;i<n;i++) {
  MqlRates b=m1[i];
  if(i==0||MathFloor((double)b.time/86400)!=MathFloor((double)m1[i-1].time/86400)) {
   valid=starts[i];sum=0;ticks=0;
  } else if(b.time!=m1[i-1].time+60) valid=false;
  if(b.tick_volume<=0) valid=false;
  if(!valid) continue;
  sum+=(b.high+b.low+b.close)/3.0*(double)b.tick_volume;ticks+=(double)b.tick_volume;out[i]=sum/ticks;
 }
}
int MADualLast(const MAEarlyContext &ctx[],int cursor,const datetime closed) {
 while(cursor+1<ArraySize(ctx)&&ctx[cursor+1].closed<=closed) cursor++;
 return cursor;
}
bool MADualFresh(const MAEarlyEvent &e,const MAEarlyEvent &prev,const int setup) {
 if(prev.side!=e.side||e.closed-prev.closed>=720) return true;
 if(e.closed-prev.closed<180) return false;
 if(setup==2) return e.zoneFormed!=prev.zoneFormed||e.zoneSeconds!=prev.zoneSeconds||
  e.zoneLow!=prev.zoneLow||e.zoneHigh!=prev.zoneHigh;
 return (setup==1||setup==4)&&e.side*(e.price-prev.price)>=e.atrBefore;
}
int MADualClassify(const bool reversal,const bool breakout,const bool compressed,const bool pullback,
 const double body,const double signedVWAP,const bool vwapKnown,const int signedCloud) {
 if(reversal) return 2;
 if(breakout) {
  if((!compressed||signedCloud<0||(vwapKnown&&MathAbs(signedVWAP)<=.25))&&body<.8) return 0;
  return compressed?1:4;
 }
 return pullback&&signedCloud>0&&vwapKnown&&signedVWAP>.25?3:0;
}
// A parent can be used as an obstacle immediately when confirmed, never as
// evidence of a reaction to a band which did not yet exist at the touch.
int MADualReaction(const MqlRates &bars[],const int i,const int side,const datetime closed,const MAZone &zones[]) {
 int best=-1;
 for(int z=0;z<ArraySize(zones);z++) {
  if(zones[z].seconds<300||zones[z].side!=side||!MAEarlyZoneKnown(zones[z],bars[i].time,closed)) continue;
  if(side>0?bars[i].close<=zones[z].high:bars[i].close>=zones[z].low) continue;
  for(int j=i;j>=i-2;j--) {
   if(zones[z].formed>bars[j].time||bars[j].high<zones[z].low||bars[j].low>zones[z].high) continue;
   if(best<0||zones[z].seconds>zones[best].seconds||
     (zones[z].seconds==zones[best].seconds&&zones[z].formed>zones[best].formed)) best=z;
   break;
  }
 }
 return best;
}
double MADualPivotRoom(const MAEarlyContext &ctx,const int side,const double price,const double room) {
 double level=side>0?ctx.high:ctx.low,d=side*(level-price);
 return level>0&&d>=0&&(room<0||d<room)?d:room;
}
// M3 price events. No zone, room, previous signal or cooldown is an input.
// Compare signed highs/lows so both directions use the same close-only rules.
// 1 expansion from balance, 4 structural break, 3/5 resumption, 6 reversal.
int MADualEvidenceOK(const MqlRates &bars[],const MAFlowRow &rows[],const int i,const int side,
 const double swing,const bool fast,const bool aligned,const bool pair,
 const double body,const double pos,const double atr,const double hi,const double lo,
 const double hi3,const double lo3,const bool touch) {
 if(i<8||atr<=0||pos<.75) return 0;
 MqlRates b=bars[i],p=bars[i-1];
 MAFlowRow r=rows[i];
 double x=side*b.close,edge=side>0?hi:-lo,local=side>0?hi3:-lo3;
 bool alignedTrend=fast&&aligned&&r.ribbon==side;
 bool crossed=swing>0&&x>side*swing&&side*(p.close-swing)<=0;
 bool outside=x>edge+.05*atr;
 if(pair) {
  double before=side>0?bars[i-2].high:-bars[i-2].low;
  for(int k=i-3;k>=i-4;k--) before=MathMax(before,side>0?bars[k].high:-bars[k].low);
  return alignedTrend&&crossed&&x>before&&side*(b.close-p.open)>=.8*atr?5:0;
 }
 if(body<.8||x<=(side>0?p.high:-p.low)) return 0;
 // A previously one-sided move loses its short-term extreme and both EMAs.
 double prior=side>0?bars[i-8].high:-bars[i-8].low;
 for(int k=i-7;k<=i-4;k++) prior=MathMax(prior,side>0?bars[k].high:-bars[k].low);
 double recent=side>0?lo3:-hi3;
 if(prior-recent>=3*atr&&pos>=.8&&side*(p.close-rows[i-1].e13)<=0&&
    x>local&&x>side*r.e13&&x>side*r.e21) return 6;
 // Activity confirms release from a compact range, including against the old cloud.
 if(outside&&hi-lo<=3*atr&&pos>=.8&&x>side*r.e21&&
    (r.volumeRatio>=1.3||(body>=1.5&&r.volumeRatio>=1))) return 1;
 // A close further along an already broken swing is not another crossing.
 if(!alignedTrend||!crossed) return 0;
 if(outside) return 4;
 return touch&&x>local?3:0;
}
// v4 overlap annotation retained for diagnostics only. Never gates rank or delivery.
double MADualDriveATR(const MAEarlyEvent &e,const MADualEvidence &info,const bool fast,
 const MAM3Step &s,const datetime lastLeg,const datetime prior,const MAEarlyContext &m5,
 const MAEarlyContext &h1,const MAZone &zones[]) {
 if((info.setup!=1&&info.setup!=4)||!fast||!e.structureBreak||!e.m5Aligned||!e.cloudContext||
    e.bodyATR<.8||e.closePosition<.8||e.atrBefore<=0||e.spaceR!=0||!e.opposingZone) return -1;
 if(s.closed!=e.closed||s.side!=e.side||s.breached||s.began<=0||s.began>e.closed||s.began==lastLeg||
    (prior>0&&e.closed-prior<720)||(info.vwap>0&&e.side*(e.price-info.vwap)<=0)) return -1;
 double hard=MAEarlyObstacle(zones,e.closed,e.closed,e.side,e.price,900);
 if(hard<.75*e.atrBefore) return -1;
 hard=MADualPivotRoom(m5,e.side,e.price,hard);
 hard=MADualPivotRoom(h1,e.side,e.price,hard);
 if(hard<.75*e.atrBefore) return -1;
 bool overlap=false;
 for(int z=0;z<ArraySize(zones);z++) {
  if(zones[z].seconds!=300||zones[z].side!=-e.side||!MAEarlyZoneKnown(zones[z],e.closed,e.closed)) continue;
  if(e.price>=zones[z].low&&e.price<=zones[z].high) {
   if(zones[z].formed>e.source) return -1;
   overlap=true;continue;
  }
  double ahead=e.side>0?zones[z].low-e.price:e.price-zones[z].high;
  if(ahead<0) continue;
  if(ahead<.5*e.atrBefore) return -1;
  hard=MathMin(hard,ahead);
 }
 return overlap?hard/e.atrBefore:-1;
}
void MADualAppend(MAEarlyEvent &out[],MADualEvidence &facts[],const MAEarlyEvent &e,const MADualEvidence &info) {
 int n=ArraySize(out);MAEarlyAppend(out,e);ArrayResize(facts,n+1);facts[n]=info;
}
void MADualEnd(const MqlRates &b,const datetime closed,const int reason,const int index,
 MAEarlyEvent &out[],MADualEvidence &facts[]) {
 MAEarlyEvent ended=out[index];ended.source=b.time;ended.closed=closed;ended.price=b.close;ended.type=reason;
 MADualEvidence info=facts[index];MADualAppend(out,facts,ended,info);
}
// A small second bar can hold a pullback even inside the prior wick.
// The M3 pair defines both the trigger and the invalidation level.
bool MADualPair(const MqlRates &b,const MqlRates &prev,const MAFlowRow &p,const int side,
 const bool fast,const bool parentAligned,const MADualEvidence &info,const double atr) {
 if(!fast||!parentAligned||p.ribbon!=side||info.cloud3!=side||info.vwap<=0||
    side*(b.close-info.vwap)<=.25*atr||side*(b.close-b.open)<=0||side*(b.close-prev.close)<=0) return false;
 bool held=side>0?prev.low<=p.e13&&b.low>prev.low:prev.high>=p.e13&&b.high<prev.high;
 return held&&side*(prev.close-prev.open)>0&&side*(prev.close-p.e13)>0&&side*(b.close-prev.open)>=.35*atr;
}
// For M1, only the candidate is inherited. Suppressed counter-signals cannot
// terminate a kept entry. For M3, both generation and lifecycle use native M3.
void MADualAnalyze(const MqlRates &bars[],const MAFlowRow &rows[],const int seconds,
 const MqlRates &m1[],const double &vwap[],const MAEarlyContext &m3[],const MAEarlyContext &m5[],
 const MAEarlyContext &h1[],const MAZone &zones[],const MAEarlyEvent &classic[],const double point,
 const datetime cutoff,MAEarlyEvent &out[],MADualEvidence &facts[],const MAM3Step &steps[],MAM3Hold &holds[],
 const datetime parentsFrom=0) {
 ArrayResize(out,0);ArrayResize(facts,0);ArrayResize(holds,0);
 datetime heldBull=0,heldBear=0,driveLeg=0;
 bool mainLane=seconds==180;
 datetime lastWarning=0;
 if(mainLane) ArrayResize(dualWarnings,0);
 if((!mainLane&&seconds!=60)||ArraySize(bars)!=ArraySize(rows)||ArraySize(m1)!=ArraySize(vwap)||point<=0) return;
 int j1=-1,j3=-1,j5=-1,jh=-1,next=0,start=0;
 int pending[];MAEarlyEvent bull,bear;ZeroMemory(bull);ZeroMemory(bear);
 for(int i=0;i<ArraySize(bars);i++) {
  MqlRates b=bars[i];MAFlowRow r=rows[i];datetime closed=b.time+seconds;
  if(closed>cutoff) break;
  bool gap=i>0&&b.time!=bars[i-1].time+seconds;
  bool known=r.ready&&b.tick_volume>0;
  int keep=0;
  for(int k=0;k<ArraySize(pending);k++) {
   int p=pending[k];MAEarlyEvent entry=out[p];
   bool exited=entry.side>0?r.exitLong:r.exitShort;
   int reason=gap||!known?6:exited?7:entry.side*(b.close-entry.boundary)<0?3:closed-entry.closed>3600?5:0;
   if(reason!=0) MADualEnd(b,closed,reason,p,out,facts);
   else pending[keep++]=p;
  }
  ArrayResize(pending,keep);
  if(gap||!known) {start=known?i:i+1;ZeroMemory(bull);ZeroMemory(bear);}
  if(!known||i-start<8||rows[i-1].atr<=0) continue;
  MAEarlyEvent e;ZeroMemory(e);
  if(!mainLane) {
   while(next<ArraySize(classic)&&(classic[next].closed<closed||classic[next].type!=1)) next++;
   if(next>=ArraySize(classic)||classic[next].closed!=closed||classic[next].source!=b.time) continue;
   e=classic[next++];
  }
  int side=b.close>b.open?1:-1;
  if((!mainLane&&e.side!=side)||(side>0?r.exitLong:r.exitShort)) continue;
  double atr=rows[i-1].atr,body=MathAbs(b.close-b.open)/atr;
  double pos=b.high>b.low?(side>0?b.close-b.low:b.high-b.close)/(b.high-b.low):0;
  if(pos<.65||side*(r.e5-rows[i-1].e5)<=0) continue;
  bool break1=side>0?b.close>bars[i-1].high:b.close<bars[i-1].low;
  bool direct=body>=.35&&break1;
  if(!direct&&!mainLane) continue;
  while(j1+1<ArraySize(m1)&&m1[j1+1].time+60<=closed) j1++;
  j3=MADualLast(m3,j3,closed);j5=MADualLast(m5,j5,closed);jh=MADualLast(h1,jh,closed);
  bool have3=j3>=0&&closed-m3[j3].closed<180,have5=j5>=0&&closed-m5[j5].closed<300;
  bool haveH=jh>=0&&closed-h1[jh].closed<3600;
  if(mainLane&&(!have3||m3[j3].closed!=closed)) continue;
  MADualEvidence info;ZeroMemory(info);
  if(j1>=0&&m1[j1].time+60==closed) info.vwap=vwap[j1];
  if(have3) {info.m3Closed=m3[j3].closed;info.cloud3=m3[j3].cloud;}
  int cloud=have3?info.cloud3:have5?m5[j5].cloud:0;
  double hi=bars[i-1].high,lo=bars[i-1].low,hi3=hi,lo3=lo;
  bool touch=false;
  for(int k=i-1;k>=i-8;k--) {
   hi=MathMax(hi,bars[k].high);lo=MathMin(lo,bars[k].low);
   if(k>=i-3) {
    hi3=hi;lo3=lo;
    if(side>0?bars[k].low<=rows[k].e13:bars[k].high>=rows[k].e13) touch=true;
   }
  }
  bool fast=side*(b.close-r.e5)>0&&side*(r.e5-r.e13)>0&&side*(r.e13-r.e21)>0;
  bool pair=!direct&&mainLane&&MADualPair(b,bars[i-1],rows[i-1],side,fast,have5&&m5[j5].alignment==side,info,atr);
  if(!direct&&!pair) continue;
  int zone=pair?-1:MADualReaction(bars,i,side,closed,zones);
  bool breakout=side*(b.close-r.e13)>0&&side*(b.close-(side>0?hi:lo))>.05*atr;
  bool compressed=hi-lo<=3*atr||MathAbs(bars[i-1].close-bars[i-8].open)<=atr;
  bool pullback=touch&&fast&&(side>0?b.close>hi3:b.close<lo3)&&(!mainLane||rows[i-1].ribbon==side);
  bool qualified=true;
  if(!mainLane) {
   info.setup=MADualClassify(zone>=0,breakout,compressed,pullback,body,side*(b.close-info.vwap)/atr,info.vwap>0,side*cloud);
   if(info.setup==0) continue;
  } else {
   double swing=side>0?m3[j3].high:m3[j3].low;
   e.structureBreak=swing>0&&side*(b.close-swing)>0;
   info.setup=MADualEvidenceOK(bars,rows,i,side,swing,fast,have5&&m5[j5].alignment==side,pair,
     body,pos,atr,hi,lo,hi3,lo3,touch);
   qualified=info.setup!=0;
   // Optional legacy observations are separate from ordinary ranked episodes.
   if(!qualified) {
    if(!pair&&!breakout) continue;
    info.setup=pair?5:compressed?1:4;
   }
   info.breakoutPriority=zone>=0&&(info.setup==1||info.setup==4);
   // Measure the entire uninterrupted run in the same prior 8-bar window.
   // A slowing final bar must not reset accumulated progress. Exclude the trigger.
   int origin=i-1;
   while(origin>i-8&&side*(bars[origin].close-bars[origin-1].close)>0) origin--;
   info.running=i-1-origin>=3&&side*(bars[i-1].close-bars[origin].close)>=1.5*atr;
   info.counterReaction=cloud==-side&&have5&&m5[j5].alignment==-side;
   e.source=b.time;e.closed=closed;e.episode=closed;e.side=side;e.type=1;e.price=b.close;
   e.atrBefore=atr;e.bodyATR=body;e.closePosition=pos;e.volumeRatio=r.volumeRatio;
   e.boundary=side>0?MathMin(b.low,lo):MathMax(b.high,hi);
   e.reference=side>0?hi:lo;e.localSpaceR=-1;
   if(info.setup==3||info.setup==6) e.reference=side>0?hi3:lo3;
   if(pair) {
    e.boundary=side>0?MathMin(b.low,bars[i-1].low):MathMax(b.high,bars[i-1].high);
    e.reference=bars[i-1].close;info.pairMoveATR=side*(b.close-bars[i-1].open)/atr;
   }
   e.reason=pair?5:info.setup==6?6:info.setup==3?1:2;
   e.m5Aligned=have5&&m5[j5].alignment==side;e.h1Aligned=haveH&&h1[jh].alignment==side;
   e.cloudContext=cloud==side;e.cloudChanged=m3[j3].cloudChanged;
   datetime sweep=side>0?m3[j3].bullSweep:m3[j3].bearSweep;
   e.sweep=sweep>0&&closed-sweep<=720;
  }
  if(!mainLane&&((e.grade>=2&&!have5)||(e.grade==3&&!haveH))) continue;
  if(zone>=0) {
   e.zoneContext=true;e.zoneFormed=zones[zone].formed;e.zoneSeconds=zones[zone].seconds;
   e.zoneLow=zones[zone].low;e.zoneHigh=zones[zone].high;
  }
  double risk=side*(b.close-e.boundary);if(risk<=0) continue;
  double room=MAEarlyObstacle(zones,closed,closed,side,b.close,300);
  bool inside=room==0;info.insideBand=inside;
  if(have5) room=MADualPivotRoom(m5[j5],side,b.close,room);
  if(haveH) room=MADualPivotRoom(h1[jh],side,b.close,room);
  e.spaceR=room>=0?room/risk:-1;
  if(!mainLane) {
   double local=MAEarlyObstacle(zones,closed,closed,side,b.close,60);
   e.localSpaceR=local>=0?local/risk:-1;
  }
  e.opposingZone=e.opposingZone||e.localSpaceR==0||inside;
  MAEarlyEvent previous=side>0?bull:bear;
  if(mainLane&&inside&&have5&&haveH&&parentsFrom>0&&parentsFrom<=closed&&i<ArraySize(steps)) {
   double distance=MADualDriveATR(e,info,fast,steps[i],driveLeg,previous.closed,m5[j5],h1[jh],zones);
   if(distance>0) {info.drive=true;info.nextObstacleATR=distance;}
  }
  if(mainLane&&!qualified) {
   // Require a real containing opposing band, never merely a nearby pivot.
   if(mainLane&&inside&&have5&&haveH&&parentsFrom>0&&parentsFrom<=closed&&
      MAM3WarningOK(e,info,fast,m1,vwap,j1,bars[i-1].close,lastWarning,previous.closed)) {
    MAM3Warning warning;
    warning.closed=closed;warning.side=side;warning.setup=info.setup;warning.price=e.price;
    warning.vwap=info.vwap;warning.previousClose=bars[i-1].close;warning.previousVWAP=vwap[j1-3];
    warning.atrBefore=atr;warning.bodyATR=body;warning.closePosition=pos;warning.volumeRatio=e.volumeRatio;
    warning.reference=e.reference;warning.boundary=e.boundary;warning.spaceR=e.spaceR;
    int w=ArraySize(dualWarnings);
    if(ArrayResize(dualWarnings,w+1)==w+1) {dualWarnings[w]=warning;lastWarning=closed;}
   }
   if(pair&&i<ArraySize(steps)&&MADualHoldOK(e,steps[i],side>0?bull.closed:bear.closed,side>0?heldBull:heldBear)) {
    MAM3Hold h;h.closed=closed;h.side=side;h.price=e.price;h.spaceR=e.spaceR;
    h.pairMoveATR=info.pairMoveATR;h.inside=inside;
    int n=ArraySize(holds);
    if(ArrayResize(holds,n+1)==n+1) {
     holds[n]=h;
     if(side>0) heldBull=closed;else heldBear=closed;
    }
   }
   continue;
  }
  if(mainLane) e.grade=MAEarlyGrade(e.structureBreak,e.sweep,fast,e.m5Aligned,e.h1Aligned,e.volumeRatio,
    body,e.spaceR,b.spread>0?b.spread*point/risk:-1,true,e.opposingZone);
  if(!mainLane&&!MADualFresh(e,previous,info.setup)) continue;
  if(info.drive) driveLeg=steps[i].began;
  keep=0;
  for(int k=0;k<ArraySize(pending);k++) {
   int p=pending[k];
   if(out[p].side==-side) MADualEnd(b,closed,4,p,out,facts);
   else pending[keep++]=p;
  }
  ArrayResize(pending,keep+1);pending[keep]=ArraySize(out);MADualAppend(out,facts,e,info);
  if(side>0) bull=e;else bear=e;
 }
}
#endif
