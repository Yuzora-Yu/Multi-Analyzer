#ifndef MA_M3_WATCH
#define MA_M3_WATCH
#include "MAFlowCore.mqh"
// Context visible before a possible break. 1 = stalled extension, 2 = compression.
// Never an entry, receipt, stop, or a requirement for a subsequent signal.
struct MAM3Watch {
 datetime closed;
 int side,kind;
 double high,low,price;
};
void MAM3Watches(const MqlRates &bars[],const MAFlowRow &rows[],const datetime cutoff,MAM3Watch &out[]) {
 ArrayResize(out,0);
 if(ArraySize(rows)!=ArraySize(bars)) return;
 int first=0;
 for(int i=0;i<ArraySize(bars);i++) {
  MqlRates b=bars[i];
  if(b.time+180>cutoff) break;
  if(i>0&&b.time!=bars[i-1].time+180) first=i;
  if(!rows[i].ready||b.time%180!=0||b.tick_volume<=0||b.low<=0||b.high<MathMax(b.open,b.close)||b.low>MathMin(b.open,b.close)) {first=i+1;continue;}
  if(i-first<15||rows[i-1].atr<=0) continue;
  double atr=rows[i-1].atr;
  double oldHigh=bars[i-15].high,oldLow=bars[i-15].low;
  for(int k=i-14;k<=i-8;k++) {oldHigh=MathMax(oldHigh,bars[k].high);oldLow=MathMin(oldLow,bars[k].low);}
  double hi=b.high,lo=b.low,avg=0;
  double earlyHigh=bars[i-7].high,earlyLow=bars[i-7].low,lateHigh=b.high,lateLow=b.low;
  for(int k=i-7;k<=i;k++) {
   hi=MathMax(hi,bars[k].high);lo=MathMin(lo,bars[k].low);
   if(k<i-3) {earlyHigh=MathMax(earlyHigh,bars[k].high);earlyLow=MathMin(earlyLow,bars[k].low);}
   else {lateHigh=MathMax(lateHigh,bars[k].high);lateLow=MathMin(lateLow,bars[k].low);avg+=bars[k].high-bars[k].low;}
  }
  MAM3Watch w;
  w.closed=b.time+180;w.high=hi;w.low=lo;w.price=b.close;w.side=0;w.kind=0;
  double size=hi-lo;
  if(size<=0) continue;
  // Prior impulse, failure to extend, then reclaim two bars and the fast mean.
  int side=b.close>b.open?1:-1;
  double edge=side>0?MathMax(bars[i-1].high,bars[i-2].high):MathMin(bars[i-1].low,bars[i-2].low);
  bool stalled=side>0?earlyHigh-lateLow>=3*atr&&lateLow<earlyLow&&b.low>lateLow:
                      lateHigh-earlyLow>=3*atr&&lateHigh>earlyHigh&&b.high<lateHigh;
  if(stalled&&side*(b.close-b.open)>=.8*atr&&side*(b.close-edge)>0&&side*(b.close-rows[i].e5)>0&&
     side*(bars[i-1].close-rows[i-1].e5)<=0&&side*(b.close-rows[i].e21)<=0) {
   w.side=side;w.kind=1;
  } else if(size<=2.5*atr&&size<=.65*(oldHigh-oldLow)&&avg<=3.2*atr) {
   w.kind=2;
   double pos=(b.close-lo)/size;
   if(pos>=.75&&lateLow>earlyLow&&rows[i].e5>rows[i-1].e5) w.side=1;
   if(pos<=.25&&lateHigh<earlyHigh&&rows[i].e5<rows[i-1].e5) w.side=-1;
  }
  if(w.kind==0) continue;
  int n=ArraySize(out);if(ArrayResize(out,n+1)!=n+1) {ArrayResize(out,0);return;}
  out[n]=w;
 }
}
#endif
