#ifndef MA_EARLY_DISPLAY_CONTEXT
#define MA_EARLY_DISPLAY_CONTEXT

// Tag chart clutter at the signal's own close. Preserve the event and its lifecycle.
void MAEarlyCountertrendFlags(const MqlRates &bars[],const MAEarlyContext &m5[],const MAEarlyEvent &events[],
 const bool firstDayComplete,bool &flags[]) {
 int count=ArraySize(events);
 ArrayResize(flags,count);ArrayInitialize(flags,false);
 if(count==0) return;
 bool dayComplete=firstDayComplete;
 double weightedPrice=0,weight=0;
 int parent=-1,next=0;
 for(int i=0;i<ArraySize(bars)&&next<count;i++) {
  datetime closed=bars[i].time+60;
  if(i>0&&(long)bars[i].time/86400!=(long)bars[i-1].time/86400) {
   dayComplete=true;weightedPrice=0;weight=0;
  }
  double ticks=(double)bars[i].tick_volume;
  if(ticks>0) {
   weightedPrice+=(bars[i].high+bars[i].low+bars[i].close)/3.0*ticks;
   weight+=ticks;
  }
  while(parent+1<ArraySize(m5)&&m5[parent+1].closed<=closed) parent++;
  while(next<count&&events[next].closed<=closed) {
   int k=next++;
   MAEarlyEvent event=events[k];
   if(event.type!=1||event.grade>=2||event.source!=bars[i].time||event.closed!=closed||
      !dayComplete||weight<=0||parent<0||closed-m5[parent].closed>=600) continue;
   double vwap=weightedPrice/weight;
   flags[k]=(event.side==1||event.side==-1)&&m5[parent].cloud==-event.side&&event.side*(event.price-vwap)<0;
  }
 }
}

#endif
