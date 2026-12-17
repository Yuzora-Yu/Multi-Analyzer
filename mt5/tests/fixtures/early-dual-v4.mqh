// Offline replay only. Frozen Home.27 decision loop and changed gates,
// extracted from MAEarlyCore.mqh and MAEarlyDualCore.mqh at 7293734.
// Reuse the unchanged price, structure, session and setup helpers.
int MAEarlyGrade(const bool structureBreak,const bool sweep,const bool fastAligned,const bool m5Aligned,const bool h1Aligned,const double volumeRatio,const double bodyATR,const double spaceR,const double costRisk,const bool contextual=false,const bool opposingZone=false) {
 int grade=structureBreak||sweep||contextual||volumeRatio>=1.3?1:0;
 if(grade>=1&&fastAligned&&m5Aligned&&(volumeRatio>=1.3||bodyATR>=.8)&&spaceR>=.75&&!opposingZone) grade=2;
 if(grade==2&&h1Aligned&&(structureBreak||sweep)&&volumeRatio>=1.8&&spaceR>=1.5&&costRisk>=0&&costRisk<=.1) grade=3;
 return grade;
}
int MADualCaution(const MAEarlyEvent &events[],const int index) {
 MAEarlyEvent e=events[index];
 if(e.grade>=2||e.type!=1) return 0;
 if(e.opposingZone||(e.spaceR>=0&&e.spaceR<.75)) return 1;
 for(int k=index-1;k>=0&&e.closed-events[k].closed<720;k--) {
  MAEarlyEvent prev=events[k];if(prev.type!=1||prev.side!=e.side||prev.grade<1) continue;
  if(e.zoneSeconds>=300&&(e.zoneSeconds!=prev.zoneSeconds||e.zoneFormed!=prev.zoneFormed)) return 0;
  if(e.spaceR>=.75&&(prev.spaceR<.75||prev.opposingZone)) return 0;
  return e.side*(e.price-prev.price)<e.atrBefore?2:0;
 }
 return 0;
}
string MADualSetup(const int setup) {
 return setup==5?"M3_PULLBACK_HOLD":setup==1?"RANGE_BREAK":setup==2?"PARENT_REVERSAL":setup==3?"PULLBACK":"DISPLACEMENT";
}
string MADualLabel(const int setup) {
 return setup==5?"押し戻りから再始動":setup==1?"停滞突破":setup==2?"上位帯反転":setup==3?"押し戻り":"変位突破";
}
bool MADualM3Quality(const MAEarlyEvent &e,const MADualEvidence &info) {
 // A VWAP touch alone says nothing about acceptance. For unsupported
 // one-bar triggers require the close to retain most of the move.
 if(info.setup==3||info.setup==5) return true;
 return e.structureBreak||e.m5Aligned||e.closePosition>=.8;
}
int MADualResolveM3(const int setup,const int independent,const bool beyondSwing) {
 if(setup==2&&beyondSwing&&(independent==1||independent==4)) return independent;
 return setup;
}
bool MADualRoomOK(const double space,const bool occupied,const int grade) {
 return !occupied&&(space<0?grade<2:space>=.75);
}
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
  info.setup=pair?5:MADualClassify(zone>=0,breakout,compressed,pullback,body,side*(b.close-info.vwap)/atr,info.vwap>0,side*cloud);
  if(info.setup==0) continue;
  if(mainLane) {
   double swing=side>0?m3[j3].high:m3[j3].low;
   e.structureBreak=swing>0&&side*(b.close-swing)>0;
   if(info.setup==2) {
    int independent=MADualClassify(false,breakout,compressed,false,body,side*(b.close-info.vwap)/atr,info.vwap>0,side*cloud);
    bool counter=cloud==-side&&have5&&m5[j5].alignment==-side&&info.vwap>0&&side*(b.close-info.vwap)<0;
    bool recovered=side*(b.close-r.e21)>0&&side*(b.close-(side>0?hi3:lo3))>0;
    info.setup=MADualResolveM3(info.setup,independent,e.structureBreak);
    info.breakoutPriority=info.setup!=2;info.counterReaction=counter&&!recovered&&info.setup==2;
   }
   e.source=b.time;e.closed=closed;e.episode=closed;e.side=side;e.type=1;e.price=b.close;
   e.atrBefore=atr;e.bodyATR=body;e.closePosition=pos;e.volumeRatio=r.volumeRatio;
   e.boundary=side>0?MathMin(b.low,lo):MathMax(b.high,hi);
   e.reference=side>0?hi:lo;e.localSpaceR=-1;
   if(info.setup==3) e.reference=side>0?hi3:lo3;
   if(pair) {
    e.boundary=side>0?MathMin(b.low,bars[i-1].low):MathMax(b.high,bars[i-1].high);
    e.reference=bars[i-1].close;info.pairMoveATR=side*(b.close-bars[i-1].open)/atr;
   }
   e.reason=pair?5:info.setup==2?4:info.setup==3?1:2;
   e.m5Aligned=have5&&m5[j5].alignment==side;e.h1Aligned=haveH&&h1[jh].alignment==side;
   e.cloudContext=cloud==side;e.cloudChanged=m3[j3].cloudChanged;
   datetime sweep=side>0?m3[j3].bullSweep:m3[j3].bearSweep;
   e.sweep=sweep>0&&closed-sweep<=720;
  } else if((e.grade>=2&&!have5)||(e.grade==3&&!haveH)) continue;
  if(zone>=0) {
   e.zoneContext=true;e.zoneFormed=zones[zone].formed;e.zoneSeconds=zones[zone].seconds;
   e.zoneLow=zones[zone].low;e.zoneHigh=zones[zone].high;
   if(mainLane&&info.setup==2) {
    e.boundary=side>0?MathMin(e.boundary,e.zoneLow):MathMax(e.boundary,e.zoneHigh);
    e.reference=side>0?e.zoneHigh:e.zoneLow;
   }
  }
  double risk=side*(b.close-e.boundary);if(risk<=0) continue;
  double room=MAEarlyObstacle(zones,closed,closed,side,b.close,300);
  bool inside=room==0;
  if(have5) room=MADualPivotRoom(m5[j5],side,b.close,room);
  if(haveH) room=MADualPivotRoom(h1[jh],side,b.close,room);
  e.spaceR=room>=0?room/risk:-1;
  if(!mainLane) {
   double local=MAEarlyObstacle(zones,closed,closed,side,b.close,60);
   e.localSpaceR=local>=0?local/risk:-1;
  }
  e.opposingZone=e.opposingZone||e.localSpaceR==0||room==0;
  if(mainLane&&!MADualM3Quality(e,info)) continue;
  MAEarlyEvent previous=side>0?bull:bear;
  if(mainLane&&inside&&have5&&haveH&&parentsFrom>0&&parentsFrom<=closed&&i<ArraySize(steps)) {
   double distance=MADualDriveATR(e,info,fast,steps[i],driveLeg,previous.closed,m5[j5],h1[jh],zones);
   if(distance>0) {info.drive=true;info.nextObstacleATR=distance;}
  }
  if(!info.drive&&((pair&&e.spaceR<0)||!MADualRoomOK(e.spaceR,e.opposingZone,e.grade))) {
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
  if(info.drive) e.grade=1;
  else if(mainLane) e.grade=MAEarlyGrade(e.structureBreak,e.sweep,fast,e.m5Aligned,e.h1Aligned,e.volumeRatio,
    body,e.spaceR,b.spread>0?b.spread*point/risk:-1,true,e.opposingZone);
  if(!MADualFresh(e,previous,info.setup)) continue;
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
