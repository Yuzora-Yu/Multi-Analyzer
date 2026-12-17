#ifndef MA_EARLY_DUAL_VIEW
#define MA_EARLY_DUAL_VIEW
#include "MAM3Focus.mqh"
#include "MAM3Watch.mqh"
MAM3Watch dualWatch[];
// The old M1 lease still owns first EXIT and continuity. The dual journal
// uses separate v5 receipts. Do not reuse reservations from earlier versions.
MqlRates dualM3[];
MAM3Step dualSteps[];
MAM3Hold dualHolds[];
MAM3Recovery dualRecoveries[];
MAM3FocusEvent dualFocus[];
MAEarlyEvent dualMain[],dualFiltered[];
MADualEvidence dualFastFacts[],dualMainFacts[];
string dualScope="",dualDay="",dualFile="",dualIDs[],dualReceipts[],dualKnown[],dualHashes[];
int dualConflicts=0,dualFiles=0,dualCloud=0,dualAlignment=0;
datetime dualFastThrough=0,dualMainThrough=0,dualClosed=0;
bool dualWritable=false,dualReady=false;
ulong dualRetryAt=0;
string dualQuality="";
bool M3FocusActive() {
 return M3FocusOnly&&_Symbol=="GOLD"&&EarlyMode!=MA_EARLY_CLASSIC;
}
string M3FocusLabel(const int kind) {
 return kind==1?"反転候補":"初動突破";
}
string DualPrefix(const int seconds) {return seconds==180?"dual-v5:M3:":"dual-v5:M1:";}
string DualEventJson(const MAEarlyEvent &e,const MADualEvidence &info,const int seconds) {
 string extra=",\"spec\":\"early-dual-v5\",\"sourceFrame\":\""+(seconds==180?"M3":"M1")+
  "\",\"sourceSeconds\":"+IntegerToString(seconds)+",\"setup\":\""+MADualSetup(info.setup)+
  "\",\"entryM3ClosedServerTime\":"+(info.m3Closed>0?IntegerToString((long)info.m3Closed):"null")+
  ",\"entryM3Cloud\":"+(info.m3Closed>0?IntegerToString(info.cloud3):"null")+
  ",\"breakoutPriority\":"+JBool(info.breakoutPriority)+",\"counterRecoveryPending\":"+JBool(info.counterReaction)+
  ",\"reconsider\":"+(info.reconsider>0?"\"BULL\"":info.reconsider<0?"\"BEAR\"":"null")+
  ",\"counterReaction\":"+JBool(info.counterReaction)+
  ",\"alreadyRunning\":"+JBool(info.running)+",\"insideOpposingBand\":"+JBool(info.insideBand)+",\"zonePolicy\":\""+(seconds==180?"CONTEXT_ONLY":"M1_REACTION_CONTEXT")+"\""+
  ",\"m5OverlapBreak\":"+JBool(info.drive)+",\"nextObstacleATR\":"+(info.drive?JNumber(info.nextObstacleATR):"null")+
  ",\"pairMoveATR\":"+(info.setup==5?JNumber(info.pairMoveATR):"null")+
  ",\"entryDayVWAP\":"+(info.vwap>0?JNumber(info.vwap):"null");
 return EarlyEventJson(e,DualPrefix(seconds),extra,seconds==180?MADualSetup(info.setup):"");
}
bool DualPrepareDay() {
 string day=TimeToString(TimeGMT(),TIME_DATE);StringReplace(day,".","");
 if(day==dualDay) return dualWritable;
 dualDay=day;dualWritable=false;dualConflicts=0;dualFiles=0;
 ArrayResize(dualIDs,0);ArrayResize(dualReceipts,0);ArrayResize(dualKnown,0);ArrayResize(dualHashes,0);
 if(earlyLease==INVALID_HANDLE) return false;
 string dir="MultiAnalyzerGold/EarlyAlerts/",stem=MAFileSymbol(_Symbol)+"-"+EarlyHash(dualScope)+"-";
 string header="MA_DUAL_RECEIPTS_V1|"+dualScope+"|";
 dualFile=dir+stem+day+".log";
 if(!MAObservationReadAll(dir,stem,header,day,6,dualIDs,dualReceipts,dualKnown,dualHashes,dualConflicts,dualFiles)) return false;
 if(!FileIsExist(dualFile)) {
  int f=FileOpen(dualFile,FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);if(f==INVALID_HANDLE) return false;
  string line=header+day+"\r\n";uchar bytes[];int size=StringToCharArray(line,bytes,0,-1,CP_UTF8)-1;ResetLastError();
  bool ok=size>0&&FileWriteString(f,line)==(uint)size;
  FileFlush(f);if(GetLastError()!=0) ok=false;FileClose(f);if(!ok) return false;
 }
 dualWritable=true;return true;
}
void InitDual() {
 ArrayResize(dualFocus,0);ArrayResize(dualWatch,0);
 ArrayResize(dualRecoveries,0);
 ArrayResize(dualWarnings,0);
 dualReady=false;dualWritable=false;dualDay="";dualRetryAt=0;
 dualFastThrough=earlyBaseline;dualMainThrough=earlyBaseline;dualClosed=0;
 if(EarlyMode==MA_EARLY_CLASSIC||MQLInfoInteger(MQL_TESTER)) return;
 dualScope="early-dual-v5|"+earlyScope;DualPrepareDay();
}
bool DualRetryDue(const datetime closed) {
 return EarlyMode!=MA_EARLY_CLASSIC&&(!dualReady||closed-dualClosed>=180)&&GetTickCount64()>=dualRetryAt;
}
void RefreshDual(const MAFlowRow &rows[],const MAEarlyContext &c5[],const MAEarlyContext &ch[],const MAZone &zones[],const datetime parentsFrom) {
 datetime cutoff=earlyM1[ArraySize(earlyM1)-1].time+60;
 MAFlowRow r3[];MAEarlyContext c3[];
 dualRetryAt=GetTickCount64()+10000;dualClosed=0;dualCloud=0;dualAlignment=0;
 dualReady=false;ArrayResize(dualSteps,0);ArrayResize(dualMain,0);ArrayResize(dualMainFacts,0);
 ArrayResize(dualFocus,0);ArrayResize(dualWatch,0);
 ArrayResize(dualRecoveries,0);
 if(EarlyRates(PERIOD_M3,EarlyHistoryBars/3+220,dualM3,dualQuality)) {
  int n=ArraySize(dualM3);
  while(n>0&&dualM3[n-1].time+180>cutoff) n--;
  ArrayResize(dualM3,n);
  if(n>=220&&MAFlow(dualM3,VolumeBasis,r3)) {
   MAEarlyContexts(dualM3,r3,180,c3);
   if(ArraySize(c3)==n&&cutoff-c3[n-1].closed<180) {
    MAM3Structure(dualM3,r3,c3,cutoff,dualSteps);
    MAM3Watches(dualM3,r3,cutoff,dualWatch);
    MAM3Recoveries(dualM3,r3,cutoff,dualRecoveries);
    if(_Symbol=="GOLD") MAM3Focus(dualM3,r3,cutoff,dualFocus);
    dualReady=true;dualClosed=c3[n-1].closed;dualCloud=c3[n-1].cloud;dualAlignment=c3[n-1].alignment;
   } else dualQuality="確定M3の同期待ち";
  } else dualQuality="M3の履歴待ち";
 } else ArrayResize(dualM3,0);
 bool starts[];double vwap[];
 ArrayResize(starts,ArraySize(earlyM1));ArrayInitialize(starts,false);
 for(int i=0;i<ArraySize(earlyM1);i++)
  if(i==0||(long)earlyM1[i].time/86400!=(long)earlyM1[i-1].time/86400) starts[i]=EarlyHasSessionStart(earlyM1[i].time);
 MADualVwap(earlyM1,starts,vwap);
 MAM3Hold unused[];
 MADualAnalyze(earlyM1,rows,60,earlyM1,vwap,c3,c5,ch,zones,earlyClassic,_Point,cutoff,dualFiltered,dualFastFacts,dualSteps,unused);
 ArrayResize(dualHolds,0);ArrayResize(dualWarnings,0);
 if(dualReady) MADualAnalyze(dualM3,r3,180,earlyM1,vwap,c3,c5,ch,zones,earlyClassic,_Point,cutoff,dualMain,dualMainFacts,dualSteps,dualHolds,parentsFrom);
 if(dualReady) MADualReconsider(dualMain,dualMainFacts,dualWatch);
}
bool DualWasReserved(const MAEarlyEvent &e) {
 MAEarlyEvent entry=e;entry.closed=e.episode;entry.type=1;
 int index=MAObservationFind(DualPrefix(180)+EarlyID(entry),dualIDs);
 if(index<0) return false;
 string receipt=dualReceipts[index];
 return StringFind(receipt,"\"notificationReserved\":true,")>=0&&
   StringFind(receipt,"\"withdrawalClose\":"+JNumber(e.boundary)+",")>=0&&
   StringFind(receipt,"\"rank\":\""+MAEarlyGradeName(e.grade)+"\",")>=0;
}
bool DualEligible(const MAEarlyEvent &events[],const int i,const int seconds,const datetime now) {
 if(EarlyMode==MA_EARLY_CLASSIC||seconds!=180||!dualReady||events[i].closed!=dualClosed||
    !MAEarlyCanNotify(events[i],earlyBaseline,now,M3MinimumNoticeRank)) return false;
 if(events[i].type==1) return !M3FocusActive();
 if(!DualWasReserved(events[i])) return false;
 // Group only withdrawals of previously reserved M3 episodes.
 for(int k=i+1;k<ArraySize(events)&&events[k].closed==events[i].closed;k++)
  if(events[k].side==events[i].side&&(events[k].type==3||events[k].type==4)&&
    events[k].grade>=M3MinimumNoticeRank&&DualWasReserved(events[k])) return false;
 return true;
}
bool DualCommit(const string id,const string receipt) {
 int f=FileOpen(dualFile,FILE_READ|FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);
 if(f==INVALID_HANDLE) return false;
 string line=id+"|"+EarlyHash(receipt)+"|"+receipt+"\r\n";
 ResetLastError();
 bool ok=FileSeek(f,0,SEEK_END)&&FileWriteString(f,line)==(uint)StringLen(line);
 FileFlush(f);if(GetLastError()!=0) ok=false;FileClose(f);
 if(!ok) return false;
 return MAObservationRemember(id,receipt,dualIDs,dualReceipts,dualKnown,dualHashes)==1;
}
// Initial M3 context only. Ending events inherit these facts from the signal.
string DualContextTag(const MADualEvidence &info,const bool full=false) {
 string tag=info.counterReaction?(full?" 逆行・M3雲とM5に逆行":" 逆行"):"";
 if(info.reconsider>0) tag+=full?" 戻り売りを再評価・押し目買い候補":" 買い注目";
 if(info.reconsider<0) tag+=full?" 押し目買いを再評価・戻り売り候補":" 売り注目";
 if(info.running) tag+=full?" 既に3本以上進行・追随注意":" 継続";
 if(info.drive) tag+=full?" M5反対帯内":" M5帯内";
 else if(info.insideBand) tag+=full?" 反対帯内・参考":" 帯内";
 return tag;
}
bool RecordDualLane(const MAEarlyEvent &events[],const MADualEvidence &facts[],const int seconds,
 const datetime through,const datetime now,const MqlTick &t) {
 for(int i=0;i<ArraySize(events);i++) {
  MAEarlyEvent e=events[i];
  if(!MAObservationFreshAfter(e.closed,earlyBaseline,through,now)) continue;
  string id=DualPrefix(seconds)+EarlyID(e);
  if(MAObservationFind(id,dualKnown)>=0) continue;
  bool quiet=M3ReviewPopupsOnly&&seconds==180&&!M3FocusActive()&&e.type==1&&facts[i].reconsider!=e.side;
  bool reserved=earlyNotify&&!quiet&&DualEligible(events,i,seconds,now);
  string suppression=seconds==60?(EarlyMode==MA_EARLY_DUAL?"DISPLAY_ONLY":"COMPARISON_ONLY"):!earlyNotify?"OFF":
   reserved?"NONE":quiet?"REVIEW_ONLY":e.type==1&&M3FocusActive()?"FOCUS_ONLY":"RANK_AGE_OR_EVENT";
  string receipt="{\"event\":"+DualEventJson(e,facts[i],seconds)+",\"observedServerTime\":"+IntegerToString((long)now)+
   ",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+
   ",\"notificationReserved\":"+JBool(reserved)+",\"deliveryReceipt\":false,\"suppression\":\""+suppression+"\"}";
  if(!DualCommit(id,receipt)) return false;
  if(reserved) {
   string tag=DualContextTag(facts[i],true);
   if(e.type!=1&&tag!="") tag="（初回"+tag+"）";
   Alert(_Symbol," 確定M3 ",(e.side>0?"BULL ":"BEAR "),MAEarlyGradeName(e.grade),e.type==1?" 新規 ":" 撤回 ",
    MADualLabel(facts[i].setup),tag," | ",TimeToString(e.closed,TIME_DATE|TIME_MINUTES)," broker | ",
    DoubleToString(e.price,_Digits)," | M3終値境界 ",DoubleToString(e.boundary,_Digits),
    " | 元判定 ",TimeToString(e.episode,TIME_MINUTES));
   if(EarlySound) PlaySound("alert.wav");
  }
 }
 return true;
}
// Six fields for the existing journal, with an independent namespace.
// Neither the rank nor the identity can reserve a regular withdrawal.
string M3WarningID(const MAM3Warning &w) {
 return "m3-warning-v1:M3:"+IntegerToString((long)w.closed)+":"+IntegerToString(w.side)+":VWAP:WARNING";
}
string M3WarningLabel(const int side) {
 return side>0?"M3 BULL A!":"M3 BEAR A!";
}
string M3WarningJson(const MAM3Warning &w) {
 return "{\"id\":\""+M3WarningID(w)+"\",\"spec\":\"m3-warning-v1\",\"sourceFrame\":\"M3\",\"event\":\"WARNING\""+
  ",\"isEntry\":false,\"rank\":\"A!\",\"side\":\""+(w.side>0?"BULL":"BEAR")+"\",\"setup\":\""+MADualSetup(w.setup)+
  "\",\"confirmedServerTime\":"+IntegerToString((long)w.closed)+",\"price\":"+JNumber(w.price)+
  ",\"dayVWAP\":"+JNumber(w.vwap)+",\"previousClose\":"+JNumber(w.previousClose)+",\"previousM3VWAP\":"+JNumber(w.previousVWAP)+
  ",\"reference\":"+JNumber(w.reference)+",\"atrBefore\":"+JNumber(w.atrBefore)+",\"bodyATR\":"+JNumber(w.bodyATR)+
  ",\"directionalClosePosition\":"+JNumber(w.closePosition)+",\"activityRatio\":"+(w.volumeRatio>=0?JNumber(w.volumeRatio):"null")+
  ",\"obstacleSpaceR\":"+JNumber(w.spaceR)+",\"opposingZone\":true,\"confirmedStructure\":true,\"m5Aligned\":true,\"cloudContext\":true}";
}
bool M3WarningEligible(const MAM3Warning &w,const datetime now) {
 return EarlyMode!=MA_EARLY_CLASSIC&&!M3FocusActive()&&!M3ReviewPopupsOnly&&earlyNotify&&NotifyM3Warnings&&M3MinimumNoticeRank<=2&&
  dualReady&&w.closed==dualClosed&&earlyBaseline>0&&w.closed>earlyBaseline&&w.closed<=now&&now-w.closed<=90;
}
bool RecordM3Warnings(const datetime through,const datetime now,const MqlTick &t) {
 if(!dualReady||ArraySize(dualWarnings)==0) return true;
 MAM3Warning w=dualWarnings[ArraySize(dualWarnings)-1];
 if(w.closed!=dualClosed||!MAObservationFreshAfter(w.closed,earlyBaseline,through,now)) return true;
 string id=M3WarningID(w);
 if(MAObservationFind(id,dualKnown)>=0) return true;
 bool reserved=M3WarningEligible(w,now);
 string suppression=!earlyNotify||!NotifyM3Warnings?"OFF":reserved?"NONE":M3FocusActive()?"FOCUS_ONLY":M3ReviewPopupsOnly?"REVIEW_ONLY":"RANK_OR_AGE";
 string receipt="{\"event\":"+M3WarningJson(w)+",\"observedServerTime\":"+IntegerToString((long)now)+
  ",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+
  ",\"notificationReserved\":"+JBool(reserved)+",\"deliveryReceipt\":false,\"suppression\":\""+suppression+"\"}";
 if(!DualCommit(id,receipt)) return false;
 if(reserved) {
  Alert(_Symbol," ",M3WarningLabel(w.side)," 方向警戒のみ・反対帯内 | ",TimeToString(w.closed,TIME_DATE|TIME_MINUTES),
   " broker | 終値 ",DoubleToString(w.price,_Digits)," | VWAP ",DoubleToString(w.vwap,_Digits)," | 通常Aと別・新規推奨なし");
  if(EarlySound) PlaySound("alert.wav");
 }
 return true;
}
void ExportM3Warnings(const int file) {
 AiWrite(file,",\"m3Warnings\":{\"spec\":\"m3-warning-v1\",\"reconstructedHistory\":true,\"show\":"+JBool(ShowM3Warnings&&!M3FocusActive())+
  ",\"notify\":"+JBool(NotifyM3Warnings&&!M3FocusActive()&&!M3ReviewPopupsOnly)+",\"events\":[");
 bool first=true;
 if(earlyReady&&dualReady) for(int i=0;i<ArraySize(dualWarnings);i++) {
  MAM3Warning w=dualWarnings[i];if(w.closed>dualClosed||w.closed>earlyProcessed) continue;
  if(!first) AiWrite(file,",");first=false;
  AiWrite(file,M3WarningJson(w));
 }
 AiWrite(file,"]}");
}
string M3RecoveryID(const MAM3Recovery &s) {
 return "m3-recovery-v1:M3:"+IntegerToString((long)s.closed)+":"+IntegerToString(s.side)+":EMA13:WATCH";
}
string M3RecoveryJson(const MAM3Recovery &s) {
 return "{\"id\":\""+M3RecoveryID(s)+"\",\"spec\":\"m3-recovery-v1\",\"event\":\"WATCH\",\"sourceFrame\":\"M3\""+
  ",\"isEntry\":false,\"rank\":null,\"side\":\""+(s.side>0?"BULL":"BEAR")+"\",\"confirmedServerTime\":"+IntegerToString((long)s.closed)+
  ",\"price\":"+JNumber(s.price)+",\"bodyATR\":"+JNumber(s.bodyATR)+",\"directionalClosePosition\":"+JNumber(s.closePosition)+
  ",\"priorMoveATR\":"+JNumber(s.priorMoveATR)+",\"reference\":"+JNumber(s.reference)+",\"ema13\":"+JNumber(s.ema13)+"}";
}
// A regular notification or A! for the same close and side has priority.
bool M3RecoveryCovered(const MAM3Recovery &s) {
 for(int i=ArraySize(dualMain)-1;i>=0&&dualMain[i].closed>=s.closed;i--) {
  MAEarlyEvent e=dualMain[i];
  if(e.closed==s.closed&&e.side==s.side&&e.type==1&&DualWasReserved(e)) return true;
 }
 for(int k=ArraySize(dualWarnings)-1;k>=0&&dualWarnings[k].closed>=s.closed;k--) {
  if(dualWarnings[k].closed!=s.closed||dualWarnings[k].side!=s.side) continue;
  int pos=MAObservationFind(M3WarningID(dualWarnings[k]),dualIDs);
  if(pos>=0&&StringFind(dualReceipts[pos],"\"notificationReserved\":true,")>=0) return true;
 }
 return false;
}
bool RecordM3Recovery(const datetime through,const datetime now,const MqlTick &t) {
 int n=ArraySize(dualRecoveries);
 if(n==0||EarlyMode==MA_EARLY_CLASSIC||M3FocusActive()||M3ReviewPopupsOnly||!dualReady||!NotifyM3Recovery||!earlyNotify||
    M3MinimumNoticeRank>2||earlyBaseline<=0) return true;
 MAM3Recovery s=dualRecoveries[n-1];
 if(s.closed!=dualClosed||!MAObservationFreshAfter(s.closed,earlyBaseline,through,now)||now-s.closed>90) return true;
 string id=M3RecoveryID(s);
 if(MAObservationFind(id,dualKnown)>=0||M3RecoveryCovered(s)) return true;
 string receipt="{\"event\":"+M3RecoveryJson(s)+",\"observedServerTime\":"+IntegerToString((long)now)+
  ",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+
  ",\"notificationReserved\":true,\"deliveryReceipt\":false,\"suppression\":\"NONE\"}";
 if(!DualCommit(id,receipt)) return false;
 Alert(_Symbol," M3 反転候補",(s.side>0?"↑":"↓"),"（試験） ",TimeToString(s.closed,TIME_DATE|TIME_MINUTES),
  " broker | 終値 ",DoubleToString(s.price,_Digits)," | EMA13・直近3本を突破。反対帯と余地は未判定");
 if(EarlySound) PlaySound("alert.wav");
 return true;
}
void ExportM3Recoveries(const int file) {
 AiWrite(file,",\"m3Recoveries\":{\"spec\":\"m3-recovery-v1\",\"reconstructedHistory\":true,\"show\":"+JBool(ShowM3Recovery&&!M3FocusActive())+
  ",\"notify\":"+JBool(NotifyM3Recovery&&!M3FocusActive()&&!M3ReviewPopupsOnly)+",\"events\":[");
 bool first=true;
 if(earlyReady&&dualReady) for(int i=0;i<ArraySize(dualRecoveries);i++) {
  MAM3Recovery s=dualRecoveries[i];if(s.closed>dualClosed||s.closed>earlyProcessed) continue;
  if(!first) AiWrite(file,",");first=false;
  AiWrite(file,M3RecoveryJson(s));
 }
 AiWrite(file,"]}");
}
// An independent observation, never a ranked entry or an open episode.
// One receipt per close and side, even if a history correction changes kind.
string M3FocusID(const MAM3FocusEvent &s) {
 return "m3-focus-v1:M3:"+IntegerToString((long)s.closed)+":"+IntegerToString(s.side)+":MOVE:WATCH";
}
string M3FocusJson(const MAM3FocusEvent &s) {
 return "{\"id\":\""+M3FocusID(s)+"\",\"spec\":\"m3-focus-v1\",\"event\":\"WATCH\",\"sourceFrame\":\"M3\",\"sourceSeconds\":180"+
  ",\"isEntry\":false,\"rank\":null,\"side\":\""+(s.side>0?"BULL":"BEAR")+"\",\"kind\":"+IntegerToString(s.kind)+
  ",\"setup\":\""+(s.kind==1?"REVERSAL":"BREAKOUT")+"\",\"confirmedServerTime\":"+IntegerToString((long)s.closed)+
  ",\"price\":"+JNumber(s.price)+",\"reference\":"+JNumber(s.reference)+",\"extreme\":"+JNumber(s.extreme)+",\"atrBefore\":"+JNumber(s.atrBefore)+"}";
}
bool RecordM3Focus(const datetime through,const datetime now,const MqlTick &t) {
 if(!M3FocusActive()||!dualReady||earlyBaseline<=0||earlyLease==INVALID_HANDLE||!earlyStoreOK) return true;
 int n=ArraySize(dualFocus);if(n==0) return true;
 MAM3FocusEvent s=dualFocus[n-1];
 if(s.closed!=dualClosed||!MAObservationFreshAfter(s.closed,earlyBaseline,through,now)) return true;
 string id=M3FocusID(s);
 if(MAObservationFind(id,dualKnown)>=0) return true;
 bool popup=s.kind==1||(s.kind==2&&M3FocusBreakoutPopup);
 bool reserved=earlyNotify&&popup&&now-s.closed<=90;
 string suppression=!earlyNotify?"OFF":!popup?"DISPLAY_ONLY":reserved?"NONE":"AGE";
 string receipt="{\"event\":"+M3FocusJson(s)+",\"observedServerTime\":"+IntegerToString((long)now)+
  ",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+
  ",\"notificationReserved\":"+JBool(reserved)+",\"deliveryReceipt\":false,\"suppression\":\""+suppression+"\"}";
 if(!DualCommit(id,receipt)) return false;
 if(reserved) {
  Alert(_Symbol," 確定M3 厳選 ",(s.side>0?"BULL ":"BEAR "),M3FocusLabel(s.kind),"（試験） | ",TimeToString(s.closed,TIME_DATE|TIME_MINUTES),
   " broker | 終値 ",DoubleToString(s.price,_Digits)," | 発注・保有指示なし");
  if(EarlySound) PlaySound("alert.wav");
 }
 return true;
}
void ExportM3Focus(const int file) {
 if(_Symbol!="GOLD"||EarlyMode==MA_EARLY_CLASSIC) return;
 bool active=M3FocusActive(),ready=earlyReady&&dualReady;
 AiWrite(file,",\"m3Focus\":{\"spec\":\"m3-focus-v1\",\"sourceFrame\":\"M3\",\"reconstructedHistory\":true"+
  ",\"active\":"+JBool(active)+",\"ready\":"+JBool(ready)+",\"notificationEnabled\":"+JBool(active&&earlyNotify)+
  ",\"breakoutPopupEnabled\":"+JBool(active&&earlyNotify&&M3FocusBreakoutPopup)+
  ",\"regularNewPopupsSuppressed\":"+JBool(active)+",\"receiptSource\":\"earlyAlerts.dual.observedReceipts\",\"events\":[");
 bool first=true;
 if(ready) for(int i=0;i<ArraySize(dualFocus);i++) {
  MAM3FocusEvent s=dualFocus[i];if(s.closed>dualClosed||s.closed>earlyProcessed) continue;
  if(!first) AiWrite(file,",");first=false;
  AiWrite(file,M3FocusJson(s));
 }
 AiWrite(file,"]}");
}
void RecordDual() {
 if(EarlyMode==MA_EARLY_CLASSIC||MQLInfoInteger(MQL_TESTER)||!earlyStoreOK||!DualPrepareDay()||earlyBaseline<=0) return;
 datetime now=TimeTradeServer();MqlTick t;ZeroMemory(t);
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,t)||t.time>now||now-t.time>=120||!SessionOpen(TimeCurrent())) return;
 if(!RecordDualLane(dualFiltered,dualFastFacts,60,dualFastThrough,now,t)) {dualWritable=false;return;}
 if(earlyProcessed>dualFastThrough) dualFastThrough=earlyProcessed;
 if(!dualReady||t.time<dualClosed) return;
 if(!RecordDualLane(dualMain,dualMainFacts,180,dualMainThrough,now,t)) {dualWritable=false;return;}
 if(!RecordM3Warnings(dualMainThrough,now,t)) {dualWritable=false;return;}
 if(!RecordM3Recovery(dualMainThrough,now,t)) {dualWritable=false;return;}
 if(!RecordM3Focus(dualMainThrough,now,t)) {dualWritable=false;return;}
 if(dualClosed>dualMainThrough) dualMainThrough=dualClosed;
}
void ExportDualLane(const int file,const MAEarlyEvent &events[],const MADualEvidence &facts[],const int seconds) {
 AiWrite(file,"[");
 for(int i=0;i<ArraySize(events);i++) {if(i>0) AiWrite(file,",");AiWrite(file,DualEventJson(events[i],facts[i],seconds));}
 AiWrite(file,"]");
}
// Sidecar only. Existing early-v3 IDs and receipt bytes stay readable.
void ExportDualCautions(const int file) {
 AiWrite(file,",\"classicMarkerCautions\":[");
 bool first=true;
 if(EarlyMode==MA_EARLY_M3_KEEP&&CompactM1Cautions) for(int i=0;i<ArraySize(earlyClassic);i++) {
  int reason=MADualCaution(earlyClassic,i);if(reason==0) continue;
  if(!first) AiWrite(file,",");
  AiWrite(file,"{\"id\":\""+EarlyID(earlyClassic[i])+"\",\"reason\":\""+(reason==1?"OBSTACLE":"REPEAT")+"\"}");
  first=false;
 }
 AiWrite(file,"]");
}
// This is a reconstruction of a chart annotation, never a notification receipt.
string DualStepJson(const MAM3Step &s) {
 string kind=s.change==1?"SEED":s.change==2?"TURN":s.change==3?"TRAIL":"HELD";
 return "{\"event\":\""+kind+"\",\"confirmedServerTime\":"+IntegerToString((long)s.closed)+
  ",\"directionSinceServerTime\":"+IntegerToString((long)s.began)+",\"side\":"+IntegerToString(s.side)+
  ",\"price\":"+JNumber(s.price)+",\"brokenSwing\":"+JNumber(s.broken)+",\"turnLevel\":"+JNumber(s.level)+
  ",\"levelCrossed\":"+JBool(s.breached)+"}";
}
void ExportDualStructure(const int file) {
 int n=ArraySize(dualSteps);
 bool ready=earlyReady&&dualReady&&n>0&&dualSteps[n-1].closed==dualClosed&&dualSteps[n-1].side!=0;
 AiWrite(file,",\"structure\":{\"spec\":\"m3-structure-v1\",\"sourceFrame\":\"M3\",\"reconstructedHistory\":true,\"notificationEnabled\":false"+
   ",\"showStructure\":"+JBool(ShowM3Structure&&!M3FocusActive())+",\"latest\":"+(ready?DualStepJson(dualSteps[n-1]):"null")+",\"changes\":[");
 bool first=true;
 for(int i=0;i<n;i++) {
  if(dualSteps[i].change==0) continue;
  if(!first) AiWrite(file,",");
  AiWrite(file,DualStepJson(dualSteps[i]));first=false;
 }
 AiWrite(file,"]}");
}
// Only a separate, later observation. Never place this result in DualEventJson.
int DualNextIndex(const MAEarlyEvent &e) {
 if(!earlyReady||!dualReady||e.type!=1||e.closed+180>dualClosed||e.closed+180>earlyProcessed) return -1;
 int lo=0,hi=ArraySize(dualM3)-1;
 while(lo<=hi) {
  int mid=lo+(int)MathFloor((hi-lo)/2.0);
  if(dualM3[mid].time==e.closed) return dualM3[mid].tick_volume>0?mid:-1;
  if(dualM3[mid].time<e.closed) lo=mid+1;else hi=mid-1;
 }
 return -1;
}
void ExportDualContext(const int file) {
 AiWrite(file,",\"m3Context\":{\"spec\":\"m3-context-v1\",\"reconstructedHistory\":true,\"notificationEnabled\":false"+
  ",\"showDetails\":"+JBool(ShowM3Details&&!M3FocusActive())+",\"showHolds\":"+JBool(ShowM3Holds&&!M3FocusActive())+",\"reviews\":[");
 bool first=true;
 if(earlyReady&&dualReady) for(int i=0;i<ArraySize(dualMain);i++) {
  MAEarlyEvent e=dualMain[i];if(e.type!=1||e.closed>dualClosed||e.closed>earlyProcessed) continue;
  MADualEvidence info=dualMainFacts[i];
  int k=DualNextIndex(e);
  string next="null";
  if(k>=0) next="{\"confirmedServerTime\":"+IntegerToString((long)(e.closed+180))+
   ",\"directionalPriceChange\":"+JNumber(e.side*(dualM3[k].close-e.price))+"}";
  if(!first) AiWrite(file,",");first=false;
  AiWrite(file,"{\"id\":\""+DualPrefix(180)+EarlyID(e)+"\",\"nearVWAP\":"+
   (info.vwap>0&&e.atrBefore>0?JBool(MADualNearVWAP(e,info)):"null")+",\"nextM3\":"+next+"}");
 }
 AiWrite(file,"],\"holds\":[");
 first=true;
 if(earlyReady&&dualReady) for(int i=0;i<ArraySize(dualHolds);i++) {
  MAM3Hold h=dualHolds[i];if(h.closed>dualClosed||h.closed>earlyProcessed) continue;
  if(!first) AiWrite(file,",");first=false;
  AiWrite(file,"{\"confirmedServerTime\":"+IntegerToString((long)h.closed)+",\"side\":"+IntegerToString(h.side)+
   ",\"setup\":\"M3_PULLBACK_HOLD\",\"reason\":\""+(h.inside?"IN_OPPOSING_ZONE":"NEAR_OBSTACLE")+
   "\",\"price\":"+JNumber(h.price)+",\"pairMoveATR\":"+JNumber(h.pairMoveATR)+",\"obstacleSpaceR\":"+JNumber(h.spaceR)+"}");
 }
 AiWrite(file,"]}");
}
// Display selection never participates in the decision or receipt identity.
bool DualM1Markers() {
 return _Period==PERIOD_M1&&EarlyMode!=MA_EARLY_M3_ONLY;
}
void ExportM3Watch(const int file) {
 AiWrite(file,",\"m3Watch\":{\"spec\":\"m3-watch-v1\",\"isEntry\":false,\"notificationEnabled\":false,\"show\":"+JBool(ShowM3Watch&&!M3FocusActive())+",\"recent\":[");
 bool first=true;
 if(earlyReady&&dualReady) for(int i=0;i<ArraySize(dualWatch);i++) {
  if(dualWatch[i].closed>dualClosed||dualWatch[i].closed>earlyProcessed||dualWatch[i].closed<=dualClosed-1800) continue;
  if(!first) AiWrite(file,",");first=false;
  AiWrite(file,"{\"confirmedServerTime\":"+IntegerToString((long)dualWatch[i].closed)+",\"current\":"+JBool(dualWatch[i].closed==dualClosed)+
   ",\"kind\":\""+(dualWatch[i].kind==1?"STALL":"SQUEEZE")+"\",\"side\":\""+(dualWatch[i].side>0?"BULL":dualWatch[i].side<0?"BEAR":"FLAT")+
   "\",\"price\":"+JNumber(dualWatch[i].price)+",\"low\":"+JNumber(dualWatch[i].low)+",\"high\":"+JNumber(dualWatch[i].high)+"}");
 }
 AiWrite(file,"]}");
}
void ExportDual(const int file) {
 if(EarlyMode==MA_EARLY_CLASSIC) {AiWrite(file,",\"mode\":\"CLASSIC_M1\"");return;}
 AiWrite(file,",\"mode\":\""+(EarlyMode==MA_EARLY_DUAL?"DUAL_FILTERED":EarlyMode==MA_EARLY_M3_ONLY?"M3_ONLY":"M3_KEEP_M1")+"\",\"dual\":{\"spec\":\"early-dual-v5\",\"displaySpec\":\""+(DualM1Markers()&&EarlyMode==MA_EARLY_M3_KEEP?"early-v3":"early-dual-v5")+
  "\",\"displayFrame\":\""+FrameName(_Period)+"\",\"markerSources\":"+(DualM1Markers()?"[\"M1\",\"M3\"]":"[\"M3\"]")+
  ",\"reviewPopupsOnly\":"+JBool(M3ReviewPopupsOnly&&!M3FocusActive())+
  ",\"m3MarkerTime\":\"CONFIRMED_CLOSE\",\"noticeFrame\":\"M3\",\"reconstructedHistory\":true"+
  ",\"m3MarkerSpec\":\""+(M3FocusActive()?"m3-focus-v1":"early-dual-v5")+"\""+
  ",\"notificationEnabled\":"+JBool(earlyNotify)+",\"minimumNoticeRank\":\""+MAEarlyGradeName(M3MinimumNoticeRank)+
  "\",\"minimumDisplayRank\":\""+MAEarlyGradeName(EarlyMinimumDisplayRank)+"\",\"m1Available\":"+JBool(earlyReady)+
  ",\"m3Available\":"+JBool(earlyReady&&dualReady)+",\"m3Quality\":\""+MAJsonEscape(dualQuality)+"\",\"m3CutoffServerTime\":"+IntegerToString((long)dualClosed)+
  ",\"m3Cloud\":"+(earlyReady&&dualReady?IntegerToString(dualCloud):"null")+",\"m3Alignment\":"+(earlyReady&&dualReady?IntegerToString(dualAlignment):"null")+
  ",\"writerStatus\":\""+(earlyLease==INVALID_HANDLE?"LEASE_UNAVAILABLE":earlyStoreOK&&dualWritable?"READY":"LEDGER_UNAVAILABLE")+"\""+
  ",\"ledgerWritable\":"+JBool(earlyStoreOK&&dualWritable)+",\"duplicateReceiptConflicts\":"+IntegerToString(dualConflicts)+
  ",\"m1ObservationThrough\":"+IntegerToString((long)dualFastThrough)+",\"m3ObservationThrough\":"+IntegerToString((long)dualMainThrough)+",\"m1Events\":");
 ExportDualLane(file,dualFiltered,dualFastFacts,60);ExportDualCautions(file);ExportDualStructure(file);ExportDualContext(file);ExportM3Warnings(file);
 ExportM3Recoveries(file);
 ExportM3Focus(file);ExportM3Watch(file);
 AiWrite(file,",\"m3Events\":");ExportDualLane(file,dualMain,dualMainFacts,180);
 AiWrite(file,",\"observedReceipts\":[");
 for(int i=0;i<ArraySize(dualReceipts);i++) {if(i>0) AiWrite(file,",");AiWrite(file,dualReceipts[i]);}
 AiWrite(file,"],\"m3Candles\":");ExportEarlyCandles(file,dualM3);AiWrite(file,"}");
}
#endif
