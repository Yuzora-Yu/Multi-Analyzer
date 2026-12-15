#ifndef MA_EARLY_DUAL_VIEW
#define MA_EARLY_DUAL_VIEW
// The old M1 lease still owns first EXIT and continuity. The dual journal
// has its own scope and six-part identities, never appended to a v2 file.
MqlRates dualM3[];
MAM3Step dualSteps[];
MAEarlyEvent dualMain[],dualFiltered[];
MADualEvidence dualFastFacts[],dualMainFacts[];
string dualScope="",dualDay="",dualFile="",dualIDs[],dualReceipts[],dualKnown[],dualHashes[];
int dualConflicts=0,dualFiles=0,dualCloud=0,dualAlignment=0;
datetime dualFastThrough=0,dualMainThrough=0,dualClosed=0;
bool dualWritable=false,dualReady=false;
ulong dualRetryAt=0;
string dualQuality="";
string DualPrefix(const int seconds) {return seconds==180?"dual-v3:M3:":"dual-v3:M1:";}
string DualEventJson(const MAEarlyEvent &e,const MADualEvidence &info,const int seconds) {
 string extra=",\"spec\":\"early-dual-v3\",\"sourceFrame\":\""+(seconds==180?"M3":"M1")+
  "\",\"sourceSeconds\":"+IntegerToString(seconds)+",\"setup\":\""+MADualSetup(info.setup)+
  "\",\"entryM3ClosedServerTime\":"+(info.m3Closed>0?IntegerToString((long)info.m3Closed):"null")+
  ",\"entryM3Cloud\":"+(info.m3Closed>0?IntegerToString(info.cloud3):"null")+
  ",\"breakoutPriority\":"+JBool(info.breakoutPriority)+",\"counterRecoveryPending\":"+JBool(info.counterReaction)+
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
 dualReady=false;dualWritable=false;dualDay="";dualRetryAt=0;
 dualFastThrough=earlyBaseline;dualMainThrough=earlyBaseline;dualClosed=0;
 if(EarlyMode==MA_EARLY_CLASSIC||MQLInfoInteger(MQL_TESTER)) return;
 dualScope="early-dual-v3|"+earlyScope;DualPrepareDay();
}
bool DualRetryDue(const datetime closed) {
 return EarlyMode!=MA_EARLY_CLASSIC&&(!dualReady||closed-dualClosed>=180)&&GetTickCount64()>=dualRetryAt;
}
void RefreshDual(const MAFlowRow &rows[],const MAEarlyContext &c5[],const MAEarlyContext &ch[],const MAZone &zones[]) {
 datetime cutoff=earlyM1[ArraySize(earlyM1)-1].time+60;
 MAFlowRow r3[];MAEarlyContext c3[];
 dualRetryAt=GetTickCount64()+10000;dualClosed=0;dualCloud=0;dualAlignment=0;
 dualReady=false;ArrayResize(dualSteps,0);ArrayResize(dualMain,0);ArrayResize(dualMainFacts,0);
 if(EarlyRates(PERIOD_M3,EarlyHistoryBars/3+220,dualM3,dualQuality)) {
  int n=ArraySize(dualM3);
  while(n>0&&dualM3[n-1].time+180>cutoff) n--;
  ArrayResize(dualM3,n);
  if(n>=220&&MAFlow(dualM3,VolumeBasis,r3)) {
   MAEarlyContexts(dualM3,r3,180,c3);
   if(ArraySize(c3)==n&&cutoff-c3[n-1].closed<180) {
    MAM3Structure(dualM3,r3,c3,cutoff,dualSteps);
    dualReady=true;dualClosed=c3[n-1].closed;dualCloud=c3[n-1].cloud;dualAlignment=c3[n-1].alignment;
   } else dualQuality="確定M3の同期待ち";
  } else dualQuality="M3の履歴待ち";
 } else ArrayResize(dualM3,0);
 bool starts[];double vwap[];
 ArrayResize(starts,ArraySize(earlyM1));ArrayInitialize(starts,false);
 for(int i=0;i<ArraySize(earlyM1);i++)
  if(i==0||(long)earlyM1[i].time/86400!=(long)earlyM1[i-1].time/86400) starts[i]=EarlyHasSessionStart(earlyM1[i].time);
 MADualVwap(earlyM1,starts,vwap);
 MADualAnalyze(earlyM1,rows,60,earlyM1,vwap,c3,c5,ch,zones,earlyClassic,_Point,cutoff,dualFiltered,dualFastFacts);
 if(dualReady) MADualAnalyze(dualM3,r3,180,earlyM1,vwap,c3,c5,ch,zones,earlyClassic,_Point,cutoff,dualMain,dualMainFacts);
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
 if(seconds!=180||!dualReady||events[i].closed!=dualClosed||
    !MAEarlyCanNotify(events[i],earlyBaseline,now,EarlyMinimumNoticeRank)) return false;
 if(events[i].type==1) return true;
 if(!DualWasReserved(events[i])) return false;
 // Group only withdrawals of previously reserved M3 episodes.
 for(int k=i+1;k<ArraySize(events)&&events[k].closed==events[i].closed;k++)
  if(events[k].side==events[i].side&&(events[k].type==3||events[k].type==4)&&
    events[k].grade>=EarlyMinimumNoticeRank&&DualWasReserved(events[k])) return false;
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
bool RecordDualLane(const MAEarlyEvent &events[],const MADualEvidence &facts[],const int seconds,
 const datetime through,const datetime now,const MqlTick &t) {
 for(int i=0;i<ArraySize(events);i++) {
  MAEarlyEvent e=events[i];
  if(!MAObservationFreshAfter(e.closed,earlyBaseline,through,now)) continue;
  string id=DualPrefix(seconds)+EarlyID(e);
  if(MAObservationFind(id,dualKnown)>=0) continue;
  bool reserved=earlyNotify&&DualEligible(events,i,seconds,now);
  string suppression=seconds==60?(EarlyMode==MA_EARLY_DUAL?"DISPLAY_ONLY":"COMPARISON_ONLY"):!earlyNotify?"OFF":reserved?"NONE":"RANK_AGE_OR_EVENT";
  string receipt="{\"event\":"+DualEventJson(e,facts[i],seconds)+",\"observedServerTime\":"+IntegerToString((long)now)+
   ",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+
   ",\"notificationReserved\":"+JBool(reserved)+",\"deliveryReceipt\":false,\"suppression\":\""+suppression+"\"}";
  if(!DualCommit(id,receipt)) return false;
  if(reserved) {
   Alert(_Symbol," 確定M3 ",(e.side>0?"BULL ":"BEAR "),MAEarlyGradeName(e.grade),e.type==1?" 新規 ":" 撤回 ",
    MADualLabel(facts[i].setup)," | ",TimeToString(e.closed,TIME_DATE|TIME_MINUTES)," broker | ",
    DoubleToString(e.price,_Digits)," | M3終値境界 ",DoubleToString(e.boundary,_Digits),
    " | 元判定 ",TimeToString(e.episode,TIME_MINUTES));
   if(EarlySound) PlaySound("alert.wav");
  }
 }
 return true;
}
void RecordDual() {
 if(EarlyMode==MA_EARLY_CLASSIC||MQLInfoInteger(MQL_TESTER)||!earlyStoreOK||!DualPrepareDay()||earlyBaseline<=0) return;
 datetime now=TimeTradeServer();MqlTick t;ZeroMemory(t);
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,t)||t.time>now||now-t.time>=120||!SessionOpen(TimeCurrent())) return;
 if(!RecordDualLane(dualFiltered,dualFastFacts,60,dualFastThrough,now,t)) {dualWritable=false;return;}
 if(earlyProcessed>dualFastThrough) dualFastThrough=earlyProcessed;
 if(!dualReady||t.time<dualClosed) return;
 if(!RecordDualLane(dualMain,dualMainFacts,180,dualMainThrough,now,t)) {dualWritable=false;return;}
 if(dualClosed>dualMainThrough) dualMainThrough=dualClosed;
}
void ExportDualLane(const int file,const MAEarlyEvent &events[],const MADualEvidence &facts[],const int seconds) {
 AiWrite(file,"[");
 for(int i=0;i<ArraySize(events);i++) {if(i>0) AiWrite(file,",");AiWrite(file,DualEventJson(events[i],facts[i],seconds));}
 AiWrite(file,"]");
}
// Sidecar only. Existing early-v2 IDs and receipt bytes stay readable.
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
   ",\"showStructure\":"+JBool(ShowM3Structure)+",\"latest\":"+(ready?DualStepJson(dualSteps[n-1]):"null")+",\"changes\":[");
 bool first=true;
 for(int i=0;i<n;i++) {
  if(dualSteps[i].change==0) continue;
  if(!first) AiWrite(file,",");
  AiWrite(file,DualStepJson(dualSteps[i]));first=false;
 }
 AiWrite(file,"]}");
}
// Display selection never participates in the decision or receipt identity.
bool DualM1Markers() {
 return _Period==PERIOD_M1&&EarlyMode!=MA_EARLY_M3_ONLY;
}
void ExportDual(const int file) {
 if(EarlyMode==MA_EARLY_CLASSIC) {AiWrite(file,",\"mode\":\"CLASSIC_M1\"");return;}
 AiWrite(file,",\"mode\":\""+(EarlyMode==MA_EARLY_DUAL?"DUAL_FILTERED":EarlyMode==MA_EARLY_M3_ONLY?"M3_ONLY":"M3_KEEP_M1")+"\",\"dual\":{\"spec\":\"early-dual-v3\",\"displaySpec\":\""+(DualM1Markers()&&EarlyMode==MA_EARLY_M3_KEEP?"early-v2":"early-dual-v3")+
  "\",\"displayFrame\":\""+FrameName(_Period)+"\",\"markerSources\":"+(DualM1Markers()?"[\"M1\",\"M3\"]":"[\"M3\"]")+
  ",\"m3MarkerTime\":\"CONFIRMED_CLOSE\",\"noticeFrame\":\"M3\",\"reconstructedHistory\":true"+
  ",\"notificationEnabled\":"+JBool(earlyNotify)+",\"minimumNoticeRank\":\""+MAEarlyGradeName(EarlyMinimumNoticeRank)+
  "\",\"minimumDisplayRank\":\""+MAEarlyGradeName(EarlyMinimumDisplayRank)+"\",\"m1Available\":"+JBool(earlyReady)+
  ",\"m3Available\":"+JBool(earlyReady&&dualReady)+",\"m3Quality\":\""+MAJsonEscape(dualQuality)+"\",\"m3CutoffServerTime\":"+IntegerToString((long)dualClosed)+
  ",\"m3Cloud\":"+(earlyReady&&dualReady?IntegerToString(dualCloud):"null")+",\"m3Alignment\":"+(earlyReady&&dualReady?IntegerToString(dualAlignment):"null")+
  ",\"ledgerWritable\":"+JBool(earlyStoreOK&&dualWritable)+",\"duplicateReceiptConflicts\":"+IntegerToString(dualConflicts)+
  ",\"m1ObservationThrough\":"+IntegerToString((long)dualFastThrough)+",\"m3ObservationThrough\":"+IntegerToString((long)dualMainThrough)+",\"m1Events\":");
 ExportDualLane(file,dualFiltered,dualFastFacts,60);ExportDualCautions(file);ExportDualStructure(file);AiWrite(file,",\"m3Events\":");ExportDualLane(file,dualMain,dualMainFacts,180);
 AiWrite(file,",\"observedReceipts\":[");
 for(int i=0;i<ArraySize(dualReceipts);i++) {if(i>0) AiWrite(file,",");AiWrite(file,dualReceipts[i]);}
 AiWrite(file,"],\"m3Candles\":");ExportEarlyCandles(file,dualM3);AiWrite(file,"}");
}
#endif
