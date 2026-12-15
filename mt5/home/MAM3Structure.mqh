#ifndef MA_M3_STRUCTURE
#define MA_M3_STRUCTURE
#include "MAEarlyCore.mqh"

// M3 observation only. No order, alert, grade, held-direction or EXIT input.
struct MAM3Step {
 datetime closed,began;
 int side,change; // 0 unchanged, 1 seeded, 2 reversed, 3 advanced
 double level,broken,price;
 bool breached;
};
void MAM3Structure(const MqlRates &bars[],const MAFlowRow &rows[],const MAEarlyContext &ctx[],
 const datetime cutoff,MAM3Step &out[]) {
 ArrayResize(out,0);
 int n=ArraySize(bars);
 if(n!=ArraySize(rows)||n!=ArraySize(ctx)) return;
 ArrayResize(out,n);
 MAM3Step state;ZeroMemory(state);
 double extreme=0;
 int start=0;
 for(int i=0;i<n;i++) {
  MqlRates b=bars[i];MAFlowRow r=rows[i];datetime closed=b.time+180;
  if(closed>cutoff) {ArrayResize(out,i);return;}
  bool gap=i>0&&b.time!=bars[i-1].time+180;
  bool valid=r.ready&&b.tick_volume>0&&ctx[i].closed==closed;
  if(gap||!valid) {
   ZeroMemory(state);extreme=0;start=valid?i:i+1;
  }
  state.closed=closed;state.price=b.close;state.change=0;
  if(valid&&i-start>=8&&rows[i-1].atr>0&&b.high>b.low) {
   double atr=rows[i-1].atr;
   int side=b.close>b.open?1:-1;
   double swing=side>0?ctx[i].high:ctx[i].low;
   double pos=(side>0?b.close-b.low:b.high-b.close)/(b.high-b.low);
   bool ordered=side*(b.close-r.e5)>0&&side*(r.e5-r.e13)>0&&side*(r.e13-r.e21)>0;
   if(ordered&&swing>0&&side*(b.close-swing)>0&&pos>=.65&&MathAbs(b.close-b.open)>=.35*atr) {
    double hi=bars[i-1].high,lo=bars[i-1].low;
    for(int k=i-2;k>=i-8;k--) {hi=MathMax(hi,bars[k].high);lo=MathMin(lo,bars[k].low);}
    double edge=side>0?hi:lo;
    double next=side>0?MathMin(lo,b.low):MathMax(hi,b.high);
    if(side*(b.close-edge)>.05*atr) {
     if(state.side==0||(state.side==-side&&side*(b.close-state.level)>0)) {
      state.change=state.side==0?1:2;
      state.began=closed;state.side=side;state.level=next;state.broken=swing;
      extreme=side>0?b.high:b.low;
     } else if(state.side==side&&side*(b.close-extreme)>0&&side*(next-state.level)>0) {
      state.change=3;state.level=next;state.broken=swing;
     }
    }
   }
  }
  if(state.side>0) extreme=MathMax(extreme,b.high);
  if(state.side<0) extreme=MathMin(extreme,b.low);
  state.breached=state.side!=0&&state.side*(b.close-state.level)<0;
  out[i]=state;
 }
}
#endif
