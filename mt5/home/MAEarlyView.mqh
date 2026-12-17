// Home-only M1 acquisition, chart presentation and local alert receipts.
MqlRates earlyM1[],earlyM5[],earlyM15[],earlyH1[],earlyH4[];
MAEarlyEvent earlyEvents[],earlyClassic[]; // rendered M1 and immutable v3 comparison
#include "MAEarlyWaveView.mqh"
#include "MAEarlyDisplayContext.mqh"
MAEarlyWaveLabel earlyWaveLabels[];
bool earlyCountertrend[];
bool earlyReady=false,earlyDirty=true,earlyStoreOK=false;
datetime earlyProcessed=0,earlyBaseline=0;
int earlyLease=INVALID_HANDLE,earlyCopied=0;
string earlyQuality="M1履歴待ち",earlyScope="",earlyLedger="",earlyDay="";
string earlyIDs[],earlyReceipts[];
string earlyKnownIDs[],earlyKnownHashes[];
int earlyReceiptConflicts=0;
int earlyLedgerFilesRead=0;
datetime earlyObservationThrough=0;
ulong earlyRetryAt=0;
#include "MAEarlyLedgerView.mqh"
#include "MAEarlyExitsView.mqh"
#include "MAEarlyContinuityView.mqh"

string EarlyID(const MAEarlyEvent &e) {
 return IntegerToString((long)e.episode)+":"+IntegerToString((long)e.closed)+":"+IntegerToString(e.side)+":"+IntegerToString(e.type);
}
string EarlyHash(const string s) {
 uint h=2166136261;for(int i=0;i<StringLen(s);i++) h=(h^(uint)StringGetCharacter(s,i))*16777619;return StringFormat("%08X",h);
}
string EarlyEventJson(const MAEarlyEvent &e,const string idPrefix="",const string extra="",const string trigger="") {
 return "{\"id\":\""+idPrefix+EarlyID(e)+"\",\"episodeConfirmedServerTime\":"+IntegerToString((long)e.episode)+",\"sourceServerTime\":"+IntegerToString((long)e.source)+",\"confirmedServerTime\":"+IntegerToString((long)e.closed)+",\"side\":\""+(e.side>0?"BULL":"BEAR")+"\",\"rank\":\""+MAEarlyGradeName(e.grade)+"\",\"event\":\""+MAEarlyTypeName(e.type)+"\",\"price\":"+JNumber(e.price)+",\"withdrawalClose\":"+JNumber(e.boundary)+",\"reference\":"+JNumber(e.reference)+",\"trigger\":\""+(trigger==""?MAEarlyReasonName(e.reason):trigger)+"\",\"atrBefore\":"+JNumber(e.atrBefore)+",\"bodyATR\":"+JNumber(e.bodyATR)+",\"directionalClosePosition\":"+JNumber(e.closePosition)+",\"activityRatio\":"+(e.volumeRatio>=0?JNumber(e.volumeRatio):"null")+",\"sweepContext\":"+JBool(e.sweep)+",\"confirmedStructure\":"+JBool(e.structureBreak)+",\"m5Aligned\":"+JBool(e.m5Aligned)+",\"h1Aligned\":"+JBool(e.h1Aligned)+",\"obstacleSpaceR\":"+(e.spaceR>=0?JNumber(e.spaceR):"null")+",\"localObstacleSpaceR\":"+(e.localSpaceR>=0?JNumber(e.localSpaceR):"null")+",\"cloudContext\":"+JBool(e.cloudContext)+",\"cloudChangedServerTime\":"+IntegerToString((long)e.cloudChanged)+",\"zoneContext\":"+JBool(e.zoneContext)+",\"zoneFormedServerTime\":"+IntegerToString((long)e.zoneFormed)+",\"zoneSeconds\":"+IntegerToString(e.zoneSeconds)+",\"zoneLow\":"+JNumber(e.zoneLow)+",\"zoneHigh\":"+JNumber(e.zoneHigh)+",\"opposingZone\":"+JBool(e.opposingZone)+extra+"}";
}
#include "MAEarlyDualView.mqh"
// Share the original lease across versions, but never the changed grade/EXIT journals.
// Retry an unavailable writer only. Never bypass exclusivity, steal the lease,
// or replay the unobserved interval. Failed integrity checks remain fail-closed.
ulong earlyWriterRetryAt=0;
bool EarlyPrepareDay();
void RetryEarlyWriter() {
 if(earlyLease!=INVALID_HANDLE||MQLInfoInteger(MQL_TESTER)||GetTickCount64()<earlyWriterRetryAt) return;
 earlyWriterRetryAt=GetTickCount64()+30000;
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||TimeTradeServer()<=0) return;
 earlyLease=FileOpen("MultiAnalyzerGold/EarlyAlerts/"+MAFileSymbol(_Symbol)+"-"+EarlyHash("early-v2"+StringSubstr(earlyScope,8))+".lease",FILE_READ|FILE_WRITE|FILE_BIN);
 if(earlyLease==INVALID_HANDLE) return;
 earlyDay="";earlyExitDay="";dualDay="";
 EarlyPrepareDay();EarlyExitPrepareDay();
 if(EarlyMode!=MA_EARLY_CLASSIC) DualPrepareDay();
 earlyBaseline=TimeTradeServer();earlyObservationThrough=earlyBaseline;earlyExitObservationThrough=earlyBaseline;
 dualFastThrough=earlyBaseline;dualMainThrough=earlyBaseline;earlyDirty=true;
}
void EarlyReceiptRemember(const string id,const string json) {
 int result=MAObservationRemember(id,json,earlyIDs,earlyReceipts,earlyKnownIDs,earlyKnownHashes);
 if(result<0) earlyStoreOK=false;else if(result==2) earlyReceiptConflicts++;
}
bool EarlyReceiptExists(const string id) {return MAObservationFind(id,earlyKnownIDs)>=0;}
bool EarlyPrepareDay() {
 string day=TimeToString(TimeGMT(),TIME_DATE);StringReplace(day,".","");
 if(day==earlyDay) return earlyStoreOK;
 earlyDay=day;ArrayResize(earlyIDs,0);ArrayResize(earlyReceipts,0);earlyStoreOK=earlyLease!=INVALID_HANDLE;
 ArrayResize(earlyKnownIDs,0);ArrayResize(earlyKnownHashes,0);earlyReceiptConflicts=0;
 earlyLedger="MultiAnalyzerGold/EarlyAlerts/"+MAFileSymbol(_Symbol)+"-"+EarlyHash(earlyScope)+"-"+day+".log";
 if(!earlyStoreOK) return false;
 earlyLedgerFilesRead=0;
 if(!MAObservationReadAll("MultiAnalyzerGold/EarlyAlerts/",MAFileSymbol(_Symbol)+"-"+EarlyHash(earlyScope)+"-","MA_EARLY_RECEIPTS_V1|"+earlyScope+"|",day,4,earlyIDs,earlyReceipts,earlyKnownIDs,earlyKnownHashes,earlyReceiptConflicts,earlyLedgerFilesRead)) {earlyStoreOK=false;return false;}
 string header="MA_EARLY_RECEIPTS_V1|"+earlyScope+"|"+day;
 if(!FileIsExist(earlyLedger)) {
  int f=FileOpen(earlyLedger,FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);
  if(f==INVALID_HANDLE) {earlyStoreOK=false;return false;}
  ResetLastError();bool ok=FileWriteString(f,header+"\r\n")>0;FileFlush(f);if(GetLastError()!=0) ok=false;FileClose(f);earlyStoreOK=ok;
 }
 return earlyStoreOK;
}
void InitEarly() {
 earlyBaseline=TimeTradeServer();earlyObservationThrough=earlyBaseline;earlyExitObservationThrough=earlyBaseline;earlyProcessed=0;earlyReady=false;earlyDirty=true;
 earlyScope="early-v3|"+MAFileSymbol(_Symbol)+"|M1|"+IntegerToString((int)VolumeBasis)+"|"+IntegerToString(EarlyHistoryBars)+"|"+DoubleToString(_Point,12);
 earlyLease=FileOpen("MultiAnalyzerGold/EarlyAlerts/"+MAFileSymbol(_Symbol)+"-"+EarlyHash("early-v2"+StringSubstr(earlyScope,8))+".lease",FILE_READ|FILE_WRITE|FILE_BIN);
 earlyWriterRetryAt=GetTickCount64()+30000;
 EarlyPrepareDay();EarlyExitPrepareDay();InitDual();RefreshEarlyContinuity(true);
}
bool EarlyRates(const ENUM_TIMEFRAMES tf,const int count,MqlRates &c[],string &note) {
 ArrayResize(c,0);ArraySetAsSeries(c,false);int n=CopyRates(_Symbol,tf,1,count,c);
 if(n<220||!SeriesInfoInteger(_Symbol,tf,SERIES_SYNCHRONIZED)||!MAValid(c)) {note=FrameName(tf)+"の同期・220本待ち";return false;}
 if(c[n-1].time+PeriodSeconds(tf)>TimeTradeServer()) {note="未確定足は保留";return false;}
 int seed=NativeHistoryStart(c,PeriodSeconds(tf));
 if(seed<0||n-seed<220) {note=FrameName(tf)+"の空白後の履歴待ち";return false;}
 if(seed>0) {MqlRates suffix[];ArrayCopy(suffix,c,0,seed,n-seed);ArraySwap(c,suffix);}
 note=FrameName(tf)+" "+IntegerToString(ArraySize(c))+"本"+(seed>0?"・空白後再構築":"");return true;
}
bool EarlyHasSessionStart(const datetime first) {
 MqlDateTime day;
 if(!TimeToStruct(first,day)) return false;
 long minute=(long)first%86400;
 datetime from,to;
 if(!SymbolInfoSessionTrade(_Symbol,(ENUM_DAY_OF_WEEK)day.day_of_week,0,from,to)) return minute==0;
 return minute<=(long)from%86400;
}
void RecordEarlyEvents() {
 if(MQLInfoInteger(MQL_TESTER)||!EarlyPrepareDay()) return;
 datetime now=TimeTradeServer();MqlTick t;ZeroMemory(t);
 bool live=TerminalInfoInteger(TERMINAL_CONNECTED)&&SymbolInfoTick(_Symbol,t)&&t.time<=now&&now-t.time<120&&SessionOpen(TimeCurrent());
 if(!live||earlyBaseline<=0) return;
 for(int i=0;i<ArraySize(earlyClassic);i++) {
  MAEarlyEvent e=earlyClassic[i];if(!MAObservationFreshAfter(e.closed,earlyBaseline,earlyObservationThrough,now)) continue;
  string id=EarlyID(e);if(EarlyReceiptExists(id)) continue;
  bool eligible=MAEarlyCanNotify(e,earlyBaseline,now,EarlyMinimumNoticeRank)&&MAEarlyNoticeRepresentative(earlyClassic,i),reserved=EarlyMode==MA_EARLY_CLASSIC&&earlyNotify&&eligible;
  string receipt="{\"event\":"+EarlyEventJson(e)+",\"observedServerTime\":"+IntegerToString((long)now)+",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+",\"notificationReserved\":"+JBool(reserved)+",\"deliveryReceipt\":false,\"suppression\":\""+((EarlyMode==MA_EARLY_DUAL||EarlyMode==MA_EARLY_M3_ONLY)?"COMPARISON_ONLY":EarlyMode==MA_EARLY_M3_KEEP?"DISPLAY_ONLY":!earlyNotify?"OFF":!eligible?"RANK_AGE_OR_EVENT":"NONE")+"\"}";
  int f=FileOpen(earlyLedger,FILE_READ|FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);
  if(f==INVALID_HANDLE) {earlyStoreOK=false;return;}
  FileSeek(f,0,SEEK_END);ResetLastError();bool saved=FileWriteString(f,id+"|"+EarlyHash(receipt)+"|"+receipt+"\r\n")>0;
  FileFlush(f);if(GetLastError()!=0) saved=false;FileClose(f);
  if(!saved) {earlyStoreOK=false;return;}
  EarlyReceiptRemember(id,receipt);
  if(!earlyStoreOK) return;
  if(reserved) {
   string label=(e.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(e.grade);
   string phase=e.type==1?"新規判定":"撤回";
   Alert(_Symbol," M1 ",label," ",phase," | ",DoubleToString(e.price,_Digits)," | ",TimeToString(e.closed,TIME_DATE|TIME_MINUTES)," broker | 判定境界 ",DoubleToString(e.boundary,_Digits));
   if(EarlySound) PlaySound("alert.wav");
  }
 }
 earlyObservationThrough=MathMax(earlyObservationThrough,earlyProcessed);
}
void RefreshEarly(const bool force=false) {
 RetryEarlyWriter();
 RefreshEarlyContinuity();
 if(GetTickCount64()<earlyRetryAt&&!force) return;
 MqlTick t;datetime now=TimeTradeServer();
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,t)||t.time>now||now-t.time>120||!SessionOpen(TimeCurrent())) {earlyReady=false;earlyQuality="休場・価格更新待ち";earlyDirty=true;return;}
 datetime closed=iTime(_Symbol,PERIOD_M1,1)+60;if(!force&&earlyReady&&earlyProcessed==closed&&!DualRetryDue(closed)) return;
 earlyRetryAt=GetTickCount64()+2000;if(earlyBaseline<=0) earlyBaseline=now;
 string note1,note5,note15,noteH,note4;
 if(!EarlyRates(PERIOD_M1,EarlyHistoryBars,earlyM1,note1)) {earlyReady=false;earlyQuality=note1;earlyDirty=true;return;}
 MAFlowRow rows[],earlyRows5[],earlyRowsH[];MAEarlyContext c5[],ch[];
 if(!MAFlow(earlyM1,VolumeBasis,rows)) {earlyReady=false;earlyQuality="M1計算待ち";return;}
 bool ready5=EarlyRates(PERIOD_M5,EarlyHistoryBars/5+220,earlyM5,note5),readyH=EarlyRates(PERIOD_H1,EarlyHistoryBars/60+220,earlyH1,noteH);
 if(ready5&&MAFlow(earlyM5,VolumeBasis,earlyRows5)) MAEarlyContexts(earlyM5,earlyRows5,300,c5);
 if(readyH&&MAFlow(earlyH1,VolumeBasis,earlyRowsH)) MAEarlyContexts(earlyH1,earlyRowsH,3600,ch);
 MAZone zones[];
 MAEarlyAddZones(earlyM1,60,"M1",zones);
 if(ready5) MAEarlyAddZones(earlyM5,300,"M5",zones);
 if(readyH) MAEarlyAddZones(earlyH1,3600,"H1",zones);
 bool ready15=EarlyRates(PERIOD_M15,EarlyHistoryBars/15+220,earlyM15,note15),ready4=EarlyRates(PERIOD_H4,EarlyHistoryBars/240+220,earlyH4,note4);
 if(ready15) MAEarlyAddZones(earlyM15,900,"M15",zones);
 if(ready4) MAEarlyAddZones(earlyH4,14400,"H4",zones);
 MAEarlyAnalyze(earlyM1,rows,c5,ch,_Point,earlyClassic,zones);
 if(EarlyMode!=MA_EARLY_CLASSIC) {
  datetime parentsFrom=0;
  if(ready15&&ready4) parentsFrom=(datetime)MathMax(earlyM15[59].time+900,earlyH4[59].time+14400);
  RefreshDual(rows,c5,ch,zones,parentsFrom);
 }
 ArrayResize(earlyEvents,0);
 if(EarlyMode==MA_EARLY_DUAL) ArrayCopy(earlyEvents,dualFiltered);
 else if(EarlyMode!=MA_EARLY_M3_ONLY) ArrayCopy(earlyEvents,earlyClassic);
 MABuildEarlyWaveView(earlyM1,rows,earlyEvents,earlyWaveLabels);
 MAEarlyCountertrendFlags(earlyM1,c5,earlyEvents,EarlyHasSessionStart(earlyM1[0].time),earlyCountertrend);
 earlyReady=true;earlyProcessed=earlyM1[ArraySize(earlyM1)-1].time+60;earlyCopied=ArraySize(earlyM1);
 earlyQuality=note1+" / "+note5+" / "+note15+" / "+noteH+" / "+note4;earlyDirty=true;RecordEarlyEvents();RecordEarlyExits(rows);RecordDual();RefreshEarlyContinuity(true);
}
string EarlyTriggerTip(const int reason) {
 return "発生条件 "+(reason==1?"EMA13奪回＋直前3本突破":reason==2?"8本レンジ突破＋変位":reason==3?"雲転換後の順方向確認":"既存の帯からの反応＋直前足突破");
}
string EarlyTip(const MAEarlyEvent &e) {
 return (e.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(e.grade)+" / M1 "+MAEarlyTypeName(e.type)+"\n判定 "+TimeToString(e.closed,TIME_DATE|TIME_SECONDS)+" broker / "+ChartBasis()+" "+DoubleToString(e.price,_Digits)+"\n独立判定 "+TimeToString(e.episode,TIME_DATE|TIME_MINUTES)+" / 判定境界 "+DoubleToString(e.boundary,_Digits)+"\n"+EarlyTriggerTip(e.reason)+" / 実体 "+DoubleToString(e.bodyATR,2)+" ATR / 活動量 "+(e.volumeRatio>=0?DoubleToString(e.volumeRatio,2)+"倍":"不明")+"\nM5 "+(e.m5Aligned?"一致":"不一致/不明")+" / H1 "+(e.h1Aligned?"一致":"不一致/不明")+" / sweep "+(e.sweep?"あり":"なし")+"\n雲転換 "+(e.cloudContext?"あり":"なし")+" / 帯反応 "+(e.zoneContext?IntegerToString(e.zoneSeconds/60)+"分足":"なし")+" / 反対帯内 "+(e.opposingZone?"はい":"いいえ")+"\n履歴は現在の確定足からの再構築。実発報はAI保存のobservedReceiptsで区別。ランクは勝率ではない。";
}
#include "MAEarlyWavePaint.mqh"
void EarlyNotificationTest() {
 Alert(_Symbol," 初動アラート動作テスト / 相場サインではありません / ",TimeToString(TimeTradeServer(),TIME_SECONDS));
 if(EarlySound) PlaySound("alert.wav");
}
void ExportEarlyCandles(const int file,const MqlRates &c[]) {
 AiWrite(file,"[");for(int i=0;i<ArraySize(c);i++) {if(i>0) AiWrite(file,",");
  MqlRates b=c[i];AiWrite(file,"{\"time\":"+IntegerToString((long)b.time)+",\"open\":"+JNumber(b.open)+",\"high\":"+JNumber(b.high)+",\"low\":"+JNumber(b.low)+",\"close\":"+JNumber(b.close)+",\"tickVolume\":"+IntegerToString(b.tick_volume)+",\"realVolume\":"+IntegerToString(b.real_volume)+",\"spreadPoints\":"+IntegerToString(b.spread)+"}");
 }AiWrite(file,"]");
}
void ExportEarly(const int file) {
 AiWrite(file,"{\"spec\":\"early-v3\",\"available\":"+JBool(earlyReady)+",\"sourceFrame\":\"M1\",\"sourceSeconds\":60,\"reconstructedHistory\":true,\"quality\":\""+MAJsonEscape(earlyQuality)+"\",\"copiedBars\":"+IntegerToString(earlyCopied)+",\"observedAfterServerTime\":"+IntegerToString((long)earlyBaseline)+",\"sourceCutoffServerTime\":"+IntegerToString((long)earlyProcessed)+",\"notificationEnabled\":"+JBool(earlyNotify&&EarlyMode==MA_EARLY_CLASSIC)+",\"minimumNoticeRank\":\""+MAEarlyGradeName(EarlyMinimumNoticeRank)+"\",\"ledgerWritable\":"+JBool(earlyStoreOK)+",\"events\":[");
 for(int i=0;i<ArraySize(earlyClassic);i++) {if(i>0) AiWrite(file,",");AiWrite(file,EarlyEventJson(earlyClassic[i]));}
 AiWrite(file,"],\"observedReceipts\":[");for(int i=0;i<ArraySize(earlyReceipts);i++) {if(i>0) AiWrite(file,",");AiWrite(file,earlyReceipts[i]);}
 AiWrite(file,"],\"observationLedgerPolicy\":\"all-scope-first-v2\",\"observationLedgerFilesRead\":"+IntegerToString(earlyLedgerFilesRead)+",\"duplicateReceiptConflicts\":"+IntegerToString(earlyReceiptConflicts)+",\"observationThroughServerTime\":"+IntegerToString((long)earlyObservationThrough)+",\"firstExits\":");ExportEarlyExits(file);
 AiWrite(file,",\"sourceCandles\":");ExportEarlyCandles(file,earlyM1);AiWrite(file,",\"m5Candles\":");ExportEarlyCandles(file,earlyM5);AiWrite(file,",\"h1Candles\":");ExportEarlyCandles(file,earlyH1);AiWrite(file,",\"m15Candles\":");ExportEarlyCandles(file,earlyM15);AiWrite(file,",\"h4Candles\":");ExportEarlyCandles(file,earlyH4);ExportDual(file);AiWrite(file,"}");
}
