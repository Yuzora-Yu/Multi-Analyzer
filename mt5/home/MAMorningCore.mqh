// Home context only. Fixed source bounds and prior-session range distribution.
#ifndef MA_MORNING_CORE
#define MA_MORNING_CORE
#include "MADayMapCore.mqh"
#define MA_MORNING_BINS 48
struct MAMorningProfile {
 bool available;int bars,pocIndex;datetime start,cutoff;
 double low,high,step,total,poc,val,vah,bins[MA_MORNING_BINS];
};
bool MAMorningOverlap(const MAZone &a,const MAZone &b) {
 double overlap=MathMin(a.high,b.high)-MathMax(a.low,b.low);
 return a.side==b.side&&overlap>0&&overlap>=.5*MathMin(a.high-a.low,b.high-b.low);
}
bool MAMorningStronger(const MADayEntry &a,const MADayEntry &b) {
 if(a.zone.seconds!=b.zone.seconds) return a.zone.seconds>b.zone.seconds;
 if(a.importance.score!=b.importance.score) return a.importance.score>b.importance.score;
 return a.zone.formed>b.zone.formed;
}
void MAMorningSelect(const MADayEntry &all[],const double anchor,MADayEntry &selected[]) {
 ArrayResize(selected,0);
 // One original representative for overlapping bands; never merge or widen bounds.
 for(int side=-1;side<=1;side+=2) for(int slot=0;slot<2;slot++) {
  int best=-1;double distance=0;
  for(int i=0;i<ArraySize(all);i++) {
   MAZone z=all[i].zone;
   if(!z.active||z.side!=side||z.kind==2||z.seconds<900||z.high<=z.low) continue;
   if(side>0?z.low>anchor:z.high<anchor) continue;
   bool skip=false;
   for(int j=0;j<ArraySize(all)&&!skip;j++)
    if(j!=i&&all[j].zone.active&&all[j].zone.kind!=2&&(side>0?all[j].zone.low<=anchor:all[j].zone.high>=anchor)&&MAMorningOverlap(z,all[j].zone)&&MAMorningStronger(all[j],all[i])) skip=true;
   for(int j=0;j<ArraySize(selected)&&!skip;j++)
    if(MAMorningOverlap(z,selected[j].zone)) skip=true;
   if(skip) continue;
   double d=MADayDistance(z.low,z.high,anchor);
   if(best<0||d<distance||(d==distance&&MAMorningStronger(all[i],all[best]))) {best=i;distance=d;}
  }
  if(best>=0) {int n=ArraySize(selected);ArrayResize(selected,n+1);selected[n]=all[best];}
 }
}
bool MAMorningProfileBuild(const MqlRates &c[],const datetime start,const datetime cutoff,const MAVolumeMode mode,MAMorningProfile &p) {
 ZeroMemory(p);p.start=start;p.cutoff=cutoff;int n=ArraySize(c);
 if(n<2||cutoff<=start||mode==MA_NO_VOLUME) return false;
 p.low=c[0].low;p.high=c[0].high;
 for(int i=0;i<n;i++) {
  if(!MADayBarValid(c[i])||c[i].time<start||c[i].time+300>cutoff||(i>0&&c[i].time<c[i-1].time+300)||MAVolume(c[i],mode)<=0) return false;
  p.low=MathMin(p.low,c[i].low);p.high=MathMax(p.high,c[i].high);
 }
 if(p.high<=p.low) return false;
 p.step=(p.high-p.low)/MA_MORNING_BINS;
 for(int i=0;i<n;i++) {
  double v=MAVolume(c[i],mode);p.total+=v;
  if(c[i].high==c[i].low) {int j=(int)MathMax(0,MathMin(MA_MORNING_BINS-1,MathFloor((c[i].close-p.low)/p.step)));p.bins[j]+=v;continue;}
  for(int j=0;j<MA_MORNING_BINS;j++) p.bins[j]+=v*MathMax(0,MathMin(c[i].high,p.low+(j+1)*p.step)-MathMax(c[i].low,p.low+j*p.step))/(c[i].high-c[i].low);
 }
 int k=0;for(int j=1;j<MA_MORNING_BINS;j++) if(p.bins[j]>p.bins[k]) k=j;
 int left=k,right=k;double area=p.bins[k];
 while(area<p.total*.7&&(left>0||right<MA_MORNING_BINS-1)) {
  if(right<MA_MORNING_BINS-1&&(left==0||p.bins[right+1]>=p.bins[left-1])) area+=p.bins[++right];
  else area+=p.bins[--left];
 }
 p.bars=n;p.pocIndex=k;p.poc=p.low+(k+.5)*p.step;p.val=p.low+left*p.step;p.vah=p.low+(right+1)*p.step;p.available=true;return true;
}
bool MAMorningSelfTest() {
 MqlRates c[];ArrayResize(c,2);
 for(int i=0;i<2;i++) {ZeroMemory(c[i]);c[i].time=300*(i+1);c[i].open=100;c[i].close=100;c[i].low=99;c[i].high=101;c[i].tick_volume=48;}
 c[0].low=100;c[0].high=100;c[0].tick_volume=480;
 MAMorningProfile p;
 if(!MAMorningProfileBuild(c,300,900,MA_TICK_ACTIVITY,p)||p.total!=528||p.bars!=2||p.pocIndex!=24) return false;
 double sum=0;for(int j=0;j<MA_MORNING_BINS;j++) sum+=p.bins[j];
 if(MathAbs(sum-p.total)>.000001) return false;
 if(MAMorningProfileBuild(c,300,899,MA_TICK_ACTIVITY,p)||MAMorningProfileBuild(c,300,900,MA_REAL_VOLUME,p)) return false;
 return true;
}
#endif
