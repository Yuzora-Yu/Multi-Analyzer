// early-v1: causal M1 observations, independent of the frozen P/EXIT engine.
#ifndef MA_EARLY_CORE
#define MA_EARLY_CORE
#include "MAFlowCore.mqh"
struct MAEarlyContext {
 datetime closed,bullSweep,bearSweep;
 double bullBoundary,bearBoundary,high,low;
 int alignment;
};
struct MAEarlyEvent {
 datetime source,closed,episode;
 int side,grade,type,reason;
 double price,boundary,reference,atrBefore,bodyATR,closePosition,volumeRatio,spaceR;
 bool sweep,structureBreak,m5Aligned,h1Aligned;
};
// type: 1 initial, 2 promotion, 3 close invalidation, 4 opposite trigger, 5 expiry, 6 gap.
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
  if(i>0&&c[i].time!=c[i-1].time+seconds) {hi=-1;lo=-1;start=i;state.bullSweep=0;state.bearSweep=0;}
  if(state.bullSweep>0&&c[i].close<state.bullBoundary) state.bullSweep=0;
  if(state.bearSweep>0&&c[i].close>state.bearBoundary) state.bearSweep=0;
  bool bull=lo>=start&&c[i].low<c[lo].low&&c[i].close>c[lo].low;
  bool bear=hi>=start&&c[i].high>c[hi].high&&c[i].close<c[hi].high;
  if(bull&&!bear) {state.bullSweep=c[i].time+seconds;state.bullBoundary=c[i].low;}
  if(bear&&!bull) {state.bearSweep=c[i].time+seconds;state.bearBoundary=c[i].high;}
  state.closed=c[i].time+seconds;state.alignment=MAEarlyAlignment(c[i],rows[i]);
  state.high=hi>=start?c[hi].high:0;state.low=lo>=start?c[lo].low:0;out[i]=state;
  int p=i-3;if(p>=start+3) {if(MAPivot(c,p,true)) hi=p;if(MAPivot(c,p,false)) lo=p;}
 }
}
int MAEarlyGrade(const bool structureBreak,const bool sweep,const bool fastAligned,const bool m5Aligned,const bool h1Aligned,const double volumeRatio,const double bodyATR,const double spaceR,const double costRisk) {
 int grade=structureBreak||sweep||volumeRatio>=1.3?1:0;
 if(grade>=1&&fastAligned&&m5Aligned&&(volumeRatio>=1.3||bodyATR>=.8)) grade=2;
 if(grade==2&&h1Aligned&&(structureBreak||sweep)&&volumeRatio>=1.8&&spaceR>=1.5&&costRisk>=0&&costRisk<=.1) grade=3;
 return grade;
}
bool MAEarlyCanNotify(const MAEarlyEvent &e,const datetime baseline,const datetime now,const int minimum) {
 return baseline>0&&e.closed>baseline&&e.closed<=now&&now-e.closed<=90&&e.grade>=minimum&&(e.type==1||e.type==2||e.type==3||e.type==4);
}
void MAEarlyAnalyze(const MqlRates &c[],const MAFlowRow &rows[],const MAEarlyContext &m5[],const MAEarlyContext &h1[],const double point,MAEarlyEvent &out[]) {
 ArrayResize(out,0);int n=ArraySize(c);if(n!=ArraySize(rows)||!MAValid(c)||point<=0) return;
 int start=0,hi=-1,lo=-1,j5=-1,jh=-1,lastSignal=-1000000,lastSide=0;
 datetime bullSweep=0,bearSweep=0;double bullBoundary=0,bearBoundary=0;
 MAEarlyEvent active;ZeroMemory(active);int activeIndex=-1;
 for(int i=0;i<n;i++) {
  datetime closed=c[i].time+60;
  while(j5+1<ArraySize(m5)&&m5[j5+1].closed<=closed) j5++;
  while(jh+1<ArraySize(h1)&&h1[jh+1].closed<=closed) jh++;
  bool gap=i>0&&c[i].time!=c[i-1].time+60;
  if(gap) {
   if(active.side!=0) {MAEarlyEvent ended=active;ended.type=6;ended.source=c[i].time;ended.closed=closed;ended.price=c[i].close;MAEarlyAppend(out,ended);}
   ZeroMemory(active);start=i;hi=-1;lo=-1;bullSweep=0;bearSweep=0;
  }
  if(active.side!=0) {
   bool invalid=active.side>0?c[i].close<active.boundary:c[i].close>active.boundary;
   if(invalid||i-activeIndex>60) {
    MAEarlyEvent ended=active;ended.type=invalid?3:5;ended.source=c[i].time;ended.closed=closed;ended.price=c[i].close;MAEarlyAppend(out,ended);ZeroMemory(active);
   }
  }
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
   int candidate=0,reason=0;
   double bodyATR=MathAbs(b.close-b.open)/atr,pos=range>0?(b.close-b.low)/range:.5;
   bool upCross=c[i-1].close<=prev.e13&&b.close>r.e13,downCross=c[i-1].close>=prev.e13&&b.close<r.e13;
   bool upBreak=b.close>high3&&b.close>b.open&&r.e5>prev.e5;
   bool downBreak=b.close<low3&&b.close<b.open&&r.e5<prev.e5;
   if(upBreak&&pos>=.65&&((upCross&&bodyATR>=.35)||(b.close>high8+.05*atr&&bodyATR>=.8&&b.close>r.e13))) {candidate=1;reason=upCross?1:2;}
   if(downBreak&&pos<=.35&&((downCross&&bodyATR>=.35)||(b.close<low8-.05*atr&&bodyATR>=.8&&b.close<r.e13))) {candidate=-1;reason=downCross?1:2;}
   int side=candidate!=0?candidate:active.side;
   if(side!=0) {
    bool m5Ready=j5>=0&&closed-m5[j5].closed<600,h1Ready=jh>=0&&closed-h1[jh].closed<7200;
    bool m5Aligned=m5Ready&&m5[j5].alignment==side,h1Aligned=h1Ready&&h1[jh].alignment==side;
    bool localSweep=side>0?bullSweep>0&&closed-bullSweep<=720:bearSweep>0&&closed-bearSweep<=720;
    bool parentSweep=m5Ready&&(side>0?m5[j5].bullSweep>0&&closed-m5[j5].bullSweep<=1200&&b.close>=m5[j5].bullBoundary:m5[j5].bearSweep>0&&closed-m5[j5].bearSweep<=1200&&b.close<=m5[j5].bearBoundary);
    bool structureBreak=side>0?hi>=start&&b.close>c[hi].high:lo>=start&&b.close<c[lo].low;
    bool fast=side>0?b.close>r.e5&&r.e5>r.e13&&r.e13>r.e21:b.close<r.e5&&r.e5<r.e13&&r.e13<r.e21;
    double boundary=side>0?MathMin(b.low,low8):MathMax(b.high,high8);
    if(active.side==side) boundary=active.boundary;
    double risk=MathAbs(b.close-boundary),obstacle=0;
    if(m5Ready) {double level=side>0?m5[j5].high:m5[j5].low;if(side>0?level>b.close:level>0&&level<b.close) obstacle=level;}
    if(h1Ready) {double level=side>0?h1[jh].high:h1[jh].low;if((side>0?level>b.close:level>0&&level<b.close)&&(obstacle==0||MathAbs(level-b.close)<MathAbs(obstacle-b.close))) obstacle=level;}
    double space=risk>0&&obstacle>0?MathAbs(obstacle-b.close)/risk:-1,costRisk=risk>0&&b.spread>0?b.spread*point/risk:-1;
    int grade=MAEarlyGrade(structureBreak,localSweep||parentSweep,fast,m5Aligned,h1Aligned,r.volumeRatio,bodyATR,space,costRisk);
    MAEarlyEvent e;ZeroMemory(e);e.source=b.time;e.closed=closed;e.side=side;e.grade=grade;e.price=b.close;e.boundary=boundary;e.reference=side>0?high3:low3;
    e.atrBefore=atr;e.bodyATR=bodyATR;e.closePosition=side>0?pos:1-pos;e.volumeRatio=r.volumeRatio;e.spaceR=space;e.sweep=localSweep||parentSweep;e.structureBreak=structureBreak;e.m5Aligned=m5Aligned;e.h1Aligned=h1Aligned;e.reason=reason>0?reason:active.reason;
    if(candidate!=0&&active.side!=0&&active.side!=candidate) {
     MAEarlyEvent ended=active;ended.type=4;ended.source=b.time;ended.closed=closed;ended.price=b.close;MAEarlyAppend(out,ended);ZeroMemory(active);
    }
    if(candidate!=0&&active.side==0&&(candidate!=lastSide||i-lastSignal>=5)) {
     e.type=1;e.episode=closed;active=e;activeIndex=i;lastSignal=i;lastSide=side;MAEarlyAppend(out,e);
    } else if(active.side==side&&grade>active.grade&&(side>0?b.close>b.open:b.close<b.open)&&e.closePosition>=.65) {
     e.type=2;e.episode=active.episode;e.boundary=active.boundary;active.grade=grade;MAEarlyAppend(out,e);
    }
   }
  }
  int p=i-3;if(p>=start+3) {if(MAPivot(c,p,true)) hi=p;if(MAPivot(c,p,false)) lo=p;}
 }
}
string MAEarlyGradeName(const int grade) {return grade>=3?"S":grade==2?"A":grade==1?"B":"C";}
string MAEarlyTypeName(const int type) {return type==1?"INITIAL":type==2?"UPGRADE":type==3?"INVALIDATED":type==4?"OPPOSITE":type==5?"EXPIRED":"DATA_GAP";}
bool MAEarlySelfTest() {
 if(MAEarlyGrade(false,true,false,false,false,1.1,.6,-1,-1)!=1) return false;
 if(MAEarlyGrade(true,true,true,true,true,2,1,2,.05)!=3) return false;
 if(MAEarlyGrade(true,true,true,true,true,2,1,2,-1)!=2) return false;
 MAEarlyEvent e;ZeroMemory(e);e.type=1;e.grade=1;e.closed=1000;
 return !MAEarlyCanNotify(e,1000,1001,0)&&MAEarlyCanNotify(e,999,1001,1)&&!MAEarlyCanNotify(e,999,1091,0);
}
#endif
