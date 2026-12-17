// early-v3: independent closed-M1 decisions, separate from frozen P/EXIT.
#ifndef MA_EARLY_CORE
#define MA_EARLY_CORE
#include "MAFlowCore.mqh"
struct MAEarlyContext {
 datetime closed,bullSweep,bearSweep,cloudChanged;
 double bullBoundary,bearBoundary,high,low;
 int alignment,cloud;
};
struct MAEarlyEvent {
 datetime source,closed,episode,cloudChanged,zoneFormed;
 int side,grade,type,reason,zoneSeconds;
 double price,boundary,reference,atrBefore,bodyATR,closePosition,volumeRatio,spaceR,localSpaceR,zoneLow,zoneHigh;
 bool sweep,structureBreak,m5Aligned,h1Aligned,cloudContext,zoneContext,opposingZone;
};
// 1 independent SIGNAL; 2 legacy only (never emitted); 3 invalidation; 4 opposite; 5 expiry; 6 gap; 7 EXIT.
void MAEarlyAppend(MAEarlyEvent &out[],const MAEarlyEvent &e) {
 int n=ArraySize(out);ArrayResize(out,n+1);out[n]=e;
}
int MAEarlyAlignment(const MqlRates &b,const MAFlowRow &r) {
 if(r.e13==EMPTY_VALUE||r.e21==EMPTY_VALUE||!MathIsValidNumber(r.e13)||!MathIsValidNumber(r.e21)) return 0;
 return b.close>r.e13&&r.e13>r.e21?1:b.close<r.e13&&r.e13<r.e21?-1:0;
}
void MAEarlyContexts(const MqlRates &c[],const MAFlowRow &rows[],const int seconds,MAEarlyContext &out[]) {
 ArrayResize(out,0);int n=ArraySize(c);if(n!=ArraySize(rows)||!MAValid(c)) return;
 ArrayResize(out,n);int hi=-1,lo=-1,start=0;MAEarlyContext state;ZeroMemory(state);
 for(int i=0;i<n;i++) {
  if(i>0&&c[i].time!=c[i-1].time+seconds) {hi=-1;lo=-1;start=i;ZeroMemory(state);}
  if(state.bullSweep>0&&c[i].close<state.bullBoundary) state.bullSweep=0;
  if(state.bearSweep>0&&c[i].close>state.bearBoundary) state.bearSweep=0;
  bool bull=lo>=start&&c[i].low<c[lo].low&&c[i].close>c[lo].low;
  bool bear=hi>=start&&c[i].high>c[hi].high&&c[i].close<c[hi].high;
  if(bull&&!bear) {state.bullSweep=c[i].time+seconds;state.bullBoundary=c[i].low;}
  if(bear&&!bull) {state.bearSweep=c[i].time+seconds;state.bearBoundary=c[i].high;}
  if(i>start&&rows[i].ribbon!=0&&rows[i-1].ribbon!=0&&rows[i].ribbon!=rows[i-1].ribbon) state.cloudChanged=c[i].time+seconds;
  state.closed=c[i].time+seconds;state.alignment=MAEarlyAlignment(c[i],rows[i]);state.cloud=rows[i].ribbon;
  state.high=hi>=start?c[hi].high:0;state.low=lo>=start?c[lo].low:0;out[i]=state;
  int p=i-3;if(p>=start+3) {if(MAPivot(c,p,true)) hi=p;if(MAPivot(c,p,false)) lo=p;}
 }
}
void MAEarlyAddZones(const MqlRates &c[],const int seconds,const string frame,MAZone &out[]) {
 MAZone zones[];MAAnalyze(c,seconds,frame,zones);
 for(int i=0;i<ArraySize(zones);i++) {int n=ArraySize(out);ArrayResize(out,n+1);out[n]=zones[i];}
}
bool MAEarlyZoneKnown(const MAZone &z,const datetime opened,const datetime closed) {
 return z.formed<=opened&&(z.retiredAt==0||z.retiredAt>closed);
}
int MAEarlyReaction(const MqlRates &c[],const int i,const int side,const MAZone &zones[]) {
 int found=-1;
 for(int z=0;z<ArraySize(zones);z++) {
  if(zones[z].side!=side||!MAEarlyZoneKnown(zones[z],c[i].time,c[i].time+60)) continue;
  bool touch=false;
  for(int k=i;k>=MathMax(0,i-2);k--) if(zones[z].formed<=c[k].time&&c[k].low<=zones[z].high&&c[k].high>=zones[z].low) touch=true;
  bool away=side>0?c[i].close>zones[z].high:c[i].close<zones[z].low;
  if(touch&&away&&(found<0||zones[z].seconds>zones[found].seconds||(zones[z].seconds==zones[found].seconds&&zones[z].formed>zones[found].formed))) found=z;
 }
 return found;
}
double MAEarlyObstacle(const MAZone &zones[],const datetime opened,const datetime closed,const int side,const double price,const int minimumSeconds) {
 double distance=-1;
 for(int z=0;z<ArraySize(zones);z++) {
  if(zones[z].side==side||zones[z].seconds<minimumSeconds||!MAEarlyZoneKnown(zones[z],opened,closed)) continue;
  if(side>0?zones[z].high<price:zones[z].low>price) continue;
  double d=side>0?MathMax(0,zones[z].low-price):MathMax(0,price-zones[z].high);
  if(distance<0||d<distance) distance=d;
 }
 return distance;
}
// Legacy parameters spaceR/opposingZone are positional API compatibility only.
// Neither missing space, a nearby pivot nor overlap can change signal strength.
int MAEarlyGrade(const bool structureBreak,const bool sweep,const bool fastAligned,const bool m5Aligned,const bool h1Aligned,const double volumeRatio,const double bodyATR,const double spaceR,const double costRisk,const bool contextual=false,const bool opposingZone=false) {
 int grade=structureBreak||sweep||contextual||volumeRatio>=1.3?1:0;
 if(grade>=1&&fastAligned&&m5Aligned&&(volumeRatio>=1.3||bodyATR>=.8)) grade=2;
 if(grade==2&&h1Aligned&&(structureBreak||sweep)&&volumeRatio>=1.8&&costRisk>=0&&costRisk<=.1) grade=3;
 return grade;
}
bool MAEarlyCanNotify(const MAEarlyEvent &e,const datetime baseline,const datetime now,const int minimum) {
 return baseline>0&&e.closed>baseline&&e.closed<=now&&now-e.closed<=90&&e.grade>=minimum&&(e.type==1||e.type==3||e.type==4);
}
bool MAEarlyNoticeRepresentative(const MAEarlyEvent &events[],const int index) {
 if(events[index].type==1) return true;
 for(int j=0;j<ArraySize(events)&&events[j].closed<=events[index].closed;j++)
  if(events[j].closed==events[index].closed&&events[j].side==events[index].side&&(events[j].type==3||events[j].type==4)&&
     (events[j].grade>events[index].grade||(events[j].grade==events[index].grade&&j>index))) return false;
 return true;
}
bool MAEarlyFresh(const MAEarlyEvent &e,const MAEarlyEvent &previous,const int elapsed,const bool exited) {
 if(previous.side!=e.side||exited) return true;
 if(elapsed<3) return false;
 return e.reason!=previous.reason||e.zoneFormed!=previous.zoneFormed||e.zoneSeconds!=previous.zoneSeconds||e.cloudChanged!=previous.cloudChanged||e.side*(e.price-previous.price)>=.25*e.atrBefore;
}
void MAEarlyAnalyze(const MqlRates &c[],const MAFlowRow &rows[],const MAEarlyContext &m5[],const MAEarlyContext &h1[],const double point,MAEarlyEvent &out[],const MAZone &zones[]) {
 ArrayResize(out,0);int n=ArraySize(c);if(n!=ArraySize(rows)||!MAValid(c)||point<=0) return;
 int start=0,hi=-1,lo=-1,j5=-1,jh=-1,lastBull=-1000000,lastBear=-1000000;
 datetime bullSweep=0,bearSweep=0,cloudChanged=0;double bullBoundary=0,bearBoundary=0;
 MAEarlyEvent pending[],previousBull,previousBear;ZeroMemory(previousBull);ZeroMemory(previousBear);
 bool bullExited=false,bearExited=false;
 for(int i=0;i<n;i++) {
  datetime closed=c[i].time+60;
  while(j5+1<ArraySize(m5)&&m5[j5+1].closed<=closed) j5++;
  while(jh+1<ArraySize(h1)&&h1[jh+1].closed<=closed) jh++;
  bool gap=i>0&&c[i].time!=c[i-1].time+60;
  for(int p=0;p<ArraySize(pending);p++) {
   if(pending[p].side==0) continue;
   bool invalid=pending[p].side*(c[i].close-pending[p].boundary)<0;
   bool exited=pending[p].side>0?rows[i].exitLong:rows[i].exitShort;
   int ending=gap?6:invalid?3:exited?7:closed-pending[p].episode>3600?5:0;
   if(ending==0) continue;
   MAEarlyEvent ended=pending[p];ended.type=ending;ended.source=c[i].time;ended.closed=closed;ended.price=c[i].close;MAEarlyAppend(out,ended);pending[p].side=0;
  }
  if(gap) {ArrayResize(pending,0);start=i;hi=-1;lo=-1;bullSweep=0;bearSweep=0;cloudChanged=0;ZeroMemory(previousBull);ZeroMemory(previousBear);}
  if(rows[i].exitLong) bullExited=true;
  if(rows[i].exitShort) bearExited=true;
  if(i>start&&rows[i].ribbon!=0&&rows[i-1].ribbon!=0&&rows[i].ribbon!=rows[i-1].ribbon) cloudChanged=closed;
  if(bullSweep>0&&c[i].close<bullBoundary) bullSweep=0;
  if(bearSweep>0&&c[i].close>bearBoundary) bearSweep=0;
  bool sweptUp=lo>=start&&c[i].low<c[lo].low&&c[i].close>c[lo].low;
  bool sweptDown=hi>=start&&c[i].high>c[hi].high&&c[i].close<c[hi].high;
  if(sweptUp&&!sweptDown) {bullSweep=closed;bullBoundary=c[i].low;}
  if(sweptDown&&!sweptUp) {bearSweep=closed;bearBoundary=c[i].high;}
  if(i>=143&&i-start>=8&&rows[i].ready&&rows[i-1].atr>0) {
   MAFlowRow r=rows[i],prev=rows[i-1];MqlRates b=c[i];double atr=prev.atr,range=b.high-b.low;
   double high3=c[i-1].high,low3=c[i-1].low,high8=high3,low8=low3;
   for(int k=1;k<=8;k++) {high8=MathMax(high8,c[i-k].high);low8=MathMin(low8,c[i-k].low);if(k<=3) {high3=MathMax(high3,c[i-k].high);low3=MathMin(low3,c[i-k].low);}}
   double bodyATR=MathAbs(b.close-b.open)/atr,pos=range>0?(b.close-b.low)/range:.5;
   bool m5Ready=j5>=0&&closed-m5[j5].closed<600,h1Ready=jh>=0&&closed-h1[jh].closed<7200;
   for(int side=-1;side<=1;side+=2) {
    if(side>0?r.exitLong:r.exitShort) continue;
    bool directional=side*(b.close-b.open)>0&&(side>0?pos>=.65:pos<=.35)&&side*(r.e5-prev.e5)>0;
    if(!directional) continue;
    bool crossed=side>0?c[i-1].close<=prev.e13&&b.close>r.e13:c[i-1].close>=prev.e13&&b.close<r.e13;
    bool break3=side>0?b.close>high3:b.close<low3;
    bool impulse=side>0?b.close>high8+.05*atr&&b.close>r.e13:b.close<low8-.05*atr&&b.close<r.e13;
    bool fast=side>0?b.close>r.e5&&r.e5>r.e13&&r.e13>r.e21:b.close<r.e5&&r.e5<r.e13&&r.e13<r.e21;
    bool localCloud=cloudChanged>0&&closed-cloudChanged<=720&&r.ribbon==side;
    bool parentCloud=m5Ready&&m5[j5].cloud==side&&m5[j5].cloudChanged>0&&closed-m5[j5].cloudChanged<=1800;
    bool cloud=(localCloud||parentCloud)&&fast;
    int zone=MAEarlyReaction(c,i,side,zones);
    bool reaction=zone>=0&&fast;
    bool break1=side>0?b.close>c[i-1].high:b.close<c[i-1].low;
    int reason=reaction&&break1&&bodyATR>=.35?4:cloud&&break1&&bodyATR>=.35?3:break3&&crossed&&bodyATR>=.35?1:break3&&impulse&&bodyATR>=.8?2:0;
    if(reason==0) continue;
    bool m5Aligned=m5Ready&&m5[j5].alignment==side,h1Aligned=h1Ready&&h1[jh].alignment==side;
    bool localSweep=side>0?bullSweep>0&&closed-bullSweep<=720:bearSweep>0&&closed-bearSweep<=720;
    bool parentSweep=m5Ready&&(side>0?m5[j5].bullSweep>0&&closed-m5[j5].bullSweep<=1200&&b.close>=m5[j5].bullBoundary:m5[j5].bearSweep>0&&closed-m5[j5].bearSweep<=1200&&b.close<=m5[j5].bearBoundary);
    bool structureBreak=side>0?hi>=start&&b.close>c[hi].high:lo>=start&&b.close<c[lo].low;
    double boundary=side>0?MathMin(b.low,low8):MathMax(b.high,high8);
    if(reason==4) boundary=side>0?MathMin(boundary,zones[zone].low):MathMax(boundary,zones[zone].high);
    double risk=side*(b.close-boundary);if(risk<=0) continue;
    double distance=MAEarlyObstacle(zones,b.time,closed,side,b.close,300);
    double localDistance=MAEarlyObstacle(zones,b.time,closed,side,b.close,60);
    if(m5Ready) {double level=side>0?m5[j5].high:m5[j5].low;double d=side*(level-b.close);if(level>0&&d>0&&(distance<0||d<distance)) distance=d;}
    if(h1Ready) {double level=side>0?h1[jh].high:h1[jh].low;double d=side*(level-b.close);if(level>0&&d>0&&(distance<0||d<distance)) distance=d;}
    // M1 obstacles remain distinct from parent-frame obstacles; both are annotations only.
    bool occupied=localDistance==0;
    double space=distance>=0?distance/risk:-1,costRisk=b.spread>0?b.spread*point/risk:-1;
    int grade=MAEarlyGrade(structureBreak,localSweep||parentSweep,fast,m5Aligned,h1Aligned,r.volumeRatio,bodyATR,space,costRisk,reason==3||reason==4,occupied);
    MAEarlyEvent e;ZeroMemory(e);e.type=1;e.episode=closed;e.source=b.time;e.closed=closed;e.side=side;e.grade=grade;e.reason=reason;e.price=b.close;e.boundary=boundary;e.reference=side>0?high3:low3;
    e.atrBefore=atr;e.bodyATR=bodyATR;e.closePosition=side>0?pos:1-pos;e.volumeRatio=r.volumeRatio;e.spaceR=space;e.localSpaceR=localDistance>=0?localDistance/risk:-1;
    e.sweep=localSweep||parentSweep;e.structureBreak=structureBreak;e.m5Aligned=m5Aligned;e.h1Aligned=h1Aligned;e.cloudContext=cloud;e.cloudChanged=parentCloud?m5[j5].cloudChanged:localCloud?cloudChanged:0;e.zoneContext=reaction;e.opposingZone=occupied;
    if(reaction) {e.zoneFormed=zones[zone].formed;e.zoneSeconds=zones[zone].seconds;e.zoneLow=zones[zone].low;e.zoneHigh=zones[zone].high;}
    MAEarlyEvent previous=side>0?previousBull:previousBear;
    if(!MAEarlyFresh(e,previous,i-(side>0?lastBull:lastBear),side>0?bullExited:bearExited)) continue;
    for(int p=0;p<ArraySize(pending);p++) if(pending[p].side==-side) {
     MAEarlyEvent ended=pending[p];ended.type=4;ended.source=b.time;ended.closed=closed;ended.price=b.close;MAEarlyAppend(out,ended);pending[p].side=0;
    }
    MAEarlyAppend(out,e);MAEarlyAppend(pending,e);
    if(side>0) {previousBull=e;lastBull=i;bullExited=false;} else {previousBear=e;lastBear=i;bearExited=false;}
   }
  }
  int p=i-3;if(p>=start+3) {if(MAPivot(c,p,true)) hi=p;if(MAPivot(c,p,false)) lo=p;}
 }
}
string MAEarlyGradeName(const int grade) {return grade>=3?"S":grade==2?"A":grade==1?"B":"C";}
string MAEarlyTypeName(const int type) {return type==1?"SIGNAL":type==2?"LEGACY_UPGRADE":type==3?"INVALIDATED":type==4?"OPPOSITE":type==5?"EXPIRED":type==7?"DIRECTIONAL_EXIT":"DATA_GAP";}
string MAEarlyReasonName(const int reason) {return reason==1?"EMA13_RECLAIM_LOCAL_BREAK":reason==2?"RANGE_IMPULSE":reason==3?"CLOUD_TURN_FOLLOWTHROUGH":"ZONE_REACTION";}
bool MAEarlySelfTest() {
 if(MAEarlyGrade(false,true,false,false,false,1.1,.6,-1,-1)!=1) return false;
 if(MAEarlyGrade(true,true,true,true,true,2,1,2,.05)!=3) return false;
 if(MAEarlyGrade(true,true,true,true,true,2,1,2,-1)!=2) return false;
 if(MAEarlyGrade(true,true,true,true,true,2,1,.5,.05,false,true)!=3) return false;
 MAEarlyEvent e;ZeroMemory(e);e.type=1;e.grade=1;e.closed=1000;
 return !MAEarlyCanNotify(e,1000,1001,0)&&MAEarlyCanNotify(e,999,1001,1)&&!MAEarlyCanNotify(e,999,1091,0);
}
#endif
