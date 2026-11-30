#ifndef MA_EARLY_WAVE_VIEW
#define MA_EARLY_WAVE_VIEW

enum MAEarlyWaveEnd { MA_EARLY_WAVE_ACTIVE=0, MA_EARLY_WAVE_EXIT=1, MA_EARLY_WAVE_BOUNDARY=2, MA_EARLY_WAVE_GAP=3, MA_EARLY_WAVE_OPPOSITE=4, MA_EARLY_WAVE_EXPIRED=5 };

struct MAEarlyWaveLabel {
 int eventIndex;
 int ending;
 datetime endedAt;
};

void MABuildEarlyWaveView(const MqlRates &bars[],const MAFlowRow &flow[],const MAEarlyEvent &events[],MAEarlyWaveLabel &labels[]) {
 ArrayResize(labels,0);if(ArraySize(bars)!=ArraySize(flow)) return;
 int next=0;
 for(int i=0;i<ArraySize(bars);i++) {
  datetime closed=bars[i].time+60;
  bool gap=i>0&&bars[i].time!=bars[i-1].time+60;
  bool known=!gap&&flow[i].ready&&bars[i].tick_volume>0;
  for(int j=0;j<ArraySize(labels);j++) {
   if(labels[j].ending!=MA_EARLY_WAVE_ACTIVE) continue;
   MAEarlyEvent entry=events[labels[j].eventIndex];
   bool exit=entry.side>0?flow[i].exitLong:flow[i].exitShort;
   int ending=!known?MA_EARLY_WAVE_GAP:exit?MA_EARLY_WAVE_EXIT:entry.side*(bars[i].close-entry.boundary)<0?MA_EARLY_WAVE_BOUNDARY:closed-entry.closed>3600?MA_EARLY_WAVE_EXPIRED:0;
   if(ending!=0) {labels[j].ending=ending;labels[j].endedAt=closed;}
  }
  while(next<ArraySize(events)&&events[next].closed<=closed) {
   int index=next++;MAEarlyEvent event=events[index];
   if(event.type>=3) {
    for(int j=0;j<ArraySize(labels);j++) if(labels[j].ending==0&&events[labels[j].eventIndex].episode==event.episode&&events[labels[j].eventIndex].side==event.side) {
     labels[j].ending=event.type==7?MA_EARLY_WAVE_EXIT:event.type==3?MA_EARLY_WAVE_BOUNDARY:event.type==4?MA_EARLY_WAVE_OPPOSITE:event.type==5?MA_EARLY_WAVE_EXPIRED:MA_EARLY_WAVE_GAP;
     labels[j].endedAt=closed;
    }
    continue;
   }
   if(event.type!=1||!known||event.closed!=closed||event.source!=bars[i].time||event.episode!=closed||event.side*(bars[i].close-event.boundary)<=0) continue;
   if(event.side>0?flow[i].exitLong:flow[i].exitShort) continue;
   int n=ArraySize(labels);ArrayResize(labels,n+1);labels[n].eventIndex=index;labels[n].ending=0;labels[n].endedAt=0;
  }
 }
}

int MAEarlyActiveWaveIndex(const MAEarlyWaveLabel &labels[],const MAEarlyEvent &events[]) {
 for(int i=ArraySize(labels)-1;i>=0;i--) {
  int index=labels[i].eventIndex;
  if(labels[i].ending!=MA_EARLY_WAVE_ACTIVE||index<0||index>=ArraySize(events)) continue;
  if(events[index].grade>=2&&events[index].boundary>0) return index;
 }
 return -1;
}

#endif
