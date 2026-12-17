#ifndef MA_M3_FOCUS
#define MA_M3_FOCUS
// m3-focus-v1. A closed-bar observation, independent of the classic ranked episodes.
// Use only on GOLD quoted in dollars. No future outcome or chart object is an input.
struct MAM3FocusEvent {
 datetime closed;
 int side,kind;
 double price,reference,extreme,atrBefore;
};
void MAM3Focus(const MqlRates &bars[],const MAFlowRow &rows[],const datetime cutoff,MAM3FocusEvent &out[]) {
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
  if(b.tick_volume<=0||b.time%180!=0||b.low<=0||b.low>MathMin(b.open,b.close)||b.high<MathMax(b.open,b.close)) {
   start=i+1;continue;
  }
  if(i<144||i-start<21||!rows[i].ready||!rows[i-1].ready||b.high<=b.low) continue;
  double atr=rows[i-1].atr;
  int side=b.close>b.open?1:-1;
  datetime previous=side>0?bullAt:bearAt;
  if(previous>0&&closed-previous<3600) continue;
  // Compare with prior activity. Use native ticks even if the chart's volume setting differs.
  if(atr<=0||MathAbs(b.close-b.open)<.85*atr||side*(b.close-rows[i].e21)<=0) continue;
  if((side>0?b.close-b.low:b.high-b.close)<.8*(b.high-b.low)) continue;
  double volume=0;
  for(int k=1;k<=21;k++) volume+=(double)bars[i-k].tick_volume;
  if((double)b.tick_volume*21<volume) continue;
  // Signed coordinates: high/low swap for BEAR. The reference excludes the signal bar.
  double edge=side>0?bars[i-1].high:-bars[i-1].low;
  double base=side>0?bars[i-1].low:-bars[i-1].high;
  double extreme=side>0?b.low:-b.high;
  double prior=side>0?bars[i-11].high:-bars[i-11].low;
  bool extended=false;
  double x=side*b.close;
  for(int k=1;k<=60&&i-k>=start;k++) {
   MqlRates q=bars[i-k];
   double hi=side>0?q.high:-q.low,lo=side>0?q.low:-q.high;
   if(k<=10) {edge=MathMax(edge,hi);base=MathMin(base,lo);}
   if(k>=11&&k<=20) prior=MathMax(prior,hi);
   if(k<=20) extreme=MathMin(extreme,lo);
   if(x-lo>=20.0) {extended=true;break;}
  }
  // Avoid repeating an extended leg. Neither the extreme nor the 20 USD budget is a stop.
  if(extended||x-extreme>=20.0||x-extreme>5*atr||x<edge+.05*atr) continue;
  bool turn=prior-base>=3*atr&&side*(bars[i-1].close-rows[i-1].e21)<=.35*atr;
  if(!turn&&edge-base>3*atr) continue;
  MAM3FocusEvent s;
  s.closed=closed;s.side=side;s.kind=turn?1:2;s.price=b.close;
  s.reference=side*edge;s.extreme=side*extreme;s.atrBefore=atr;
  int size=ArraySize(out);
  if(ArrayResize(out,size+1)!=size+1) {ArrayResize(out,0);return;}
  out[size]=s;
  if(side>0) bullAt=closed;else bearAt=closed;
 }
}
#endif
