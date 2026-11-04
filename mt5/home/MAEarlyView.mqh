// Home-only M1 acquisition, chart presentation and local alert receipts.
MqlRates earlyM1[],earlyM5[],earlyH1[];
MAEarlyEvent earlyEvents[];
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
string EarlyEventJson(const MAEarlyEvent &e) {
 return "{\"id\":\""+EarlyID(e)+"\",\"episodeConfirmedServerTime\":"+IntegerToString((long)e.episode)+",\"sourceServerTime\":"+IntegerToString((long)e.source)+",\"confirmedServerTime\":"+IntegerToString((long)e.closed)+",\"side\":\""+(e.side>0?"BULL":"BEAR")+"\",\"rank\":\""+MAEarlyGradeName(e.grade)+"\",\"event\":\""+MAEarlyTypeName(e.type)+"\",\"price\":"+JNumber(e.price)+",\"withdrawalClose\":"+JNumber(e.boundary)+",\"reference\":"+JNumber(e.reference)+",\"trigger\":\""+(e.reason==1?"EMA13_RECLAIM_LOCAL_BREAK":"RANGE_IMPULSE")+"\",\"atrBefore\":"+JNumber(e.atrBefore)+",\"bodyATR\":"+JNumber(e.bodyATR)+",\"directionalClosePosition\":"+JNumber(e.closePosition)+",\"activityRatio\":"+(e.volumeRatio>=0?JNumber(e.volumeRatio):"null")+",\"sweepContext\":"+JBool(e.sweep)+",\"confirmedStructure\":"+JBool(e.structureBreak)+",\"m5Aligned\":"+JBool(e.m5Aligned)+",\"h1Aligned\":"+JBool(e.h1Aligned)+",\"obstacleSpaceR\":"+(e.spaceR>=0?JNumber(e.spaceR):"null")+"}";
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
 earlyScope="early-v1|"+MAFileSymbol(_Symbol)+"|M1|"+IntegerToString((int)VolumeBasis)+"|"+IntegerToString(EarlyHistoryBars)+"|"+DoubleToString(_Point,12);
 earlyLease=FileOpen("MultiAnalyzerGold/EarlyAlerts/"+MAFileSymbol(_Symbol)+"-"+EarlyHash(earlyScope)+".lease",FILE_READ|FILE_WRITE|FILE_BIN);
 EarlyPrepareDay();EarlyExitPrepareDay();RefreshEarlyContinuity(true);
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
void RecordEarlyEvents() {
 if(MQLInfoInteger(MQL_TESTER)||!EarlyPrepareDay()) return;
 datetime now=TimeTradeServer();MqlTick t;ZeroMemory(t);
 bool live=TerminalInfoInteger(TERMINAL_CONNECTED)&&SymbolInfoTick(_Symbol,t)&&t.time<=now&&now-t.time<120&&SessionOpen(TimeCurrent());
 if(!live||earlyBaseline<=0) return;
 for(int i=0;i<ArraySize(earlyEvents);i++) {
  MAEarlyEvent e=earlyEvents[i];if(!MAObservationFreshAfter(e.closed,earlyBaseline,earlyObservationThrough,now)) continue;
  string id=EarlyID(e);if(EarlyReceiptExists(id)) continue;
  bool eligible=MAEarlyCanNotify(e,earlyBaseline,now,EarlyMinimumNoticeRank),reserved=earlyNotify&&eligible;
  string receipt="{\"event\":"+EarlyEventJson(e)+",\"observedServerTime\":"+IntegerToString((long)now)+",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+",\"notificationReserved\":"+JBool(reserved)+",\"deliveryReceipt\":false,\"suppression\":\""+(!earlyNotify?"OFF":!eligible?"RANK_AGE_OR_EVENT":"NONE")+"\"}";
  int f=FileOpen(earlyLedger,FILE_READ|FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);
  if(f==INVALID_HANDLE) {earlyStoreOK=false;return;}
  FileSeek(f,0,SEEK_END);ResetLastError();bool saved=FileWriteString(f,id+"|"+EarlyHash(receipt)+"|"+receipt+"\r\n")>0;
  FileFlush(f);if(GetLastError()!=0) saved=false;FileClose(f);
  if(!saved) {earlyStoreOK=false;return;}
  EarlyReceiptRemember(id,receipt);
  if(!earlyStoreOK) return;
  if(reserved) {
   string label=(e.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(e.grade);
   string phase=e.type==1?"初動":e.type==2?"ランク更新":"撤回";
   Alert(_Symbol," M1 ",label," ",phase," | ",DoubleToString(e.price,_Digits)," | ",TimeToString(e.closed,TIME_DATE|TIME_MINUTES)," broker | 判定境界 ",DoubleToString(e.boundary,_Digits));
   if(EarlySound) PlaySound("alert.wav");
  }
 }
 earlyObservationThrough=MathMax(earlyObservationThrough,earlyProcessed);
}
void RefreshEarly(const bool force=false) {
 RefreshEarlyContinuity();
 if(GetTickCount64()<earlyRetryAt&&!force) return;
 MqlTick t;datetime now=TimeTradeServer();
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,t)||t.time>now||now-t.time>120||!SessionOpen(TimeCurrent())) {earlyReady=false;earlyQuality="休場・価格更新待ち";earlyDirty=true;return;}
 datetime closed=iTime(_Symbol,PERIOD_M1,1)+60;if(!force&&earlyReady&&earlyProcessed==closed) return;
 earlyRetryAt=GetTickCount64()+2000;if(earlyBaseline<=0) earlyBaseline=now;
 string note1,note5,noteH;
 if(!EarlyRates(PERIOD_M1,EarlyHistoryBars,earlyM1,note1)) {earlyReady=false;earlyQuality=note1;earlyDirty=true;return;}
 MAFlowRow rows[],earlyRows5[],earlyRowsH[];MAEarlyContext c5[],ch[];
 if(!MAFlow(earlyM1,VolumeBasis,rows)) {earlyReady=false;earlyQuality="M1計算待ち";return;}
 bool ready5=EarlyRates(PERIOD_M5,EarlyHistoryBars/5+220,earlyM5,note5),readyH=EarlyRates(PERIOD_H1,EarlyHistoryBars/60+220,earlyH1,noteH);
 if(ready5&&MAFlow(earlyM5,VolumeBasis,earlyRows5)) MAEarlyContexts(earlyM5,earlyRows5,300,c5);
 if(readyH&&MAFlow(earlyH1,VolumeBasis,earlyRowsH)) MAEarlyContexts(earlyH1,earlyRowsH,3600,ch);
 MAEarlyAnalyze(earlyM1,rows,c5,ch,_Point,earlyEvents);
 earlyReady=true;earlyProcessed=earlyM1[ArraySize(earlyM1)-1].time+60;earlyCopied=ArraySize(earlyM1);
 earlyQuality=note1+" / "+note5+" / "+noteH;earlyDirty=true;RecordEarlyEvents();RecordEarlyExits(rows);RefreshEarlyContinuity(true);
}
string EarlyTip(const MAEarlyEvent &e) {
 return (e.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(e.grade)+" / M1 "+MAEarlyTypeName(e.type)+"\n判定 "+TimeToString(e.closed,TIME_DATE|TIME_SECONDS)+" broker / "+ChartBasis()+" "+DoubleToString(e.price,_Digits)+"\n元初動 "+TimeToString(e.episode,TIME_DATE|TIME_MINUTES)+" / 元境界 "+DoubleToString(e.boundary,_Digits)+"\n"+(e.reason==1?"EMA13奪回＋直前3本突破":"8本レンジ突破＋変位")+" / 実体 "+DoubleToString(e.bodyATR,2)+" ATR / 活動量 "+(e.volumeRatio>=0?DoubleToString(e.volumeRatio,2)+"倍":"不明")+"\nM5 "+(e.m5Aligned?"一致":"不一致/不明")+" / H1 "+(e.h1Aligned?"一致":"不一致/不明")+" / sweep "+(e.sweep?"あり":"なし")+"\n履歴は現在の確定足からの再構築。実発報はAI保存のobservedReceiptsで区別。ランクは勝率ではない。";
}
string EarlyStatusText() {
 string header="初動 M1: "+(!earlyReady?earlyQuality:"待機 / 通知"+(earlyNotify?MAEarlyGradeName(EarlyMinimumNoticeRank)+"以上":"OFF"));
 for(int i=ArraySize(earlyEvents)-1;i>=0;i--) if(earlyEvents[i].type<=2) {
  MAEarlyEvent e=earlyEvents[i];header="M1 "+(e.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(e.grade)+" / "+TimeToString(e.closed,TIME_MINUTES)+" broker";
  MAEarlyEvent last=earlyEvents[ArraySize(earlyEvents)-1];if(last.type>=3) header+=" / "+(last.type==3||last.type==4?"撤回":last.type==5?"期限終了":"空白");
  header+=" / 通知"+(earlyNotify?MAEarlyGradeName(EarlyMinimumNoticeRank)+"以上":"OFF");if(!earlyReady) header+=" / 更新待ち";break;
 }
 if(!earlyStoreOK) header+=" / 保存待ち・通知保留";
 return header;
}
void PaintEarly(const bool force=false) {
 if(!force&&!earlyDirty) return;earlyDirty=false;ObjectsDeleteAll(0,prefix+"early.");ObjectsDeleteAll(0,prefix+"mark.early");
 ObjectSetString(0,prefix+"early",OBJPROP_TOOLTIP,EarlyStatusText()+"\n点・BULL/BEAR表示は情報パネルとは独立。詳細根拠は各点のツールチップ。");
 if(!showEarly) return;
 int shown=0;
 for(int i=ArraySize(earlyEvents)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAEarlyEvent e=earlyEvents[i];if(e.type>2||e.grade<EarlyMinimumDisplayRank) continue;
  int ending=0;datetime endedAt=0;
  for(int j=i+1;j<ArraySize(earlyEvents);j++) if(earlyEvents[j].episode==e.episode&&earlyEvents[j].type>=3) {ending=earlyEvents[j].type;endedAt=earlyEvents[j].closed;break;}
  string text=(e.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(e.grade)+(e.type==2?" ↑":"")+(ending==3||ending==4?" ×":"");
  color col=ending==3||ending==4?(LightChart()?C'100,116,139':clrSilver):e.side>0?(LightChart()?C'0,115,65':clrLimeGreen):(LightChart()?C'175,40,60':clrTomato);
  double pad=MathMax(_Point*3,e.atrBefore*.35);int k=iBarShift(_Symbol,PERIOD_M1,e.source,true);
  double marker=e.price;if(k>=0) marker=e.side>0?iLow(_Symbol,PERIOD_M1,k)-pad:iHigh(_Symbol,PERIOD_M1,k)+pad;
  string tip=EarlyTip(e)+(ending>=3?"\n現在の経過 "+MAEarlyTypeName(ending)+" / "+TimeToString(endedAt,TIME_DATE|TIME_MINUTES)+" broker（元の判定は保持）":"");
  string id=prefix+"early.dot"+IntegerToString(i);ObjectCreate(0,id,OBJ_ARROW,0,e.closed,marker);ObjectSetInteger(0,id,OBJPROP_ARROWCODE,e.type==1?159:108);ObjectSetInteger(0,id,OBJPROP_COLOR,col);ObjectSetInteger(0,id,OBJPROP_WIDTH,e.type==1?3:1);ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
  SignalText("early"+IntegerToString(i),e.closed,marker,text,col,tip);shown++;
 }
}
void EarlyNotificationTest() {
 Alert(_Symbol," 初動アラート動作テスト / 相場サインではありません / ",TimeToString(TimeTradeServer(),TIME_SECONDS));
 if(EarlySound) PlaySound("alert.wav");
}
void ExportEarlyCandles(const int file,const MqlRates &c[]) {
 FileWriteString(file,"[");for(int i=0;i<ArraySize(c);i++) {if(i>0) FileWriteString(file,",");
  MqlRates b=c[i];FileWriteString(file,"{\"time\":"+IntegerToString((long)b.time)+",\"open\":"+JNumber(b.open)+",\"high\":"+JNumber(b.high)+",\"low\":"+JNumber(b.low)+",\"close\":"+JNumber(b.close)+",\"tickVolume\":"+IntegerToString(b.tick_volume)+",\"realVolume\":"+IntegerToString(b.real_volume)+",\"spreadPoints\":"+IntegerToString(b.spread)+"}");
 }FileWriteString(file,"]");
}
void ExportEarly(const int file) {
 FileWriteString(file,"{\"spec\":\"early-v1\",\"available\":"+JBool(earlyReady)+",\"sourceFrame\":\"M1\",\"sourceSeconds\":60,\"reconstructedHistory\":true,\"quality\":\""+MAJsonEscape(earlyQuality)+"\",\"copiedBars\":"+IntegerToString(earlyCopied)+",\"observedAfterServerTime\":"+IntegerToString((long)earlyBaseline)+",\"sourceCutoffServerTime\":"+IntegerToString((long)earlyProcessed)+",\"notificationEnabled\":"+JBool(earlyNotify)+",\"minimumNoticeRank\":\""+MAEarlyGradeName(EarlyMinimumNoticeRank)+"\",\"ledgerWritable\":"+JBool(earlyStoreOK)+",\"events\":[");
 for(int i=0;i<ArraySize(earlyEvents);i++) {if(i>0) FileWriteString(file,",");FileWriteString(file,EarlyEventJson(earlyEvents[i]));}
 FileWriteString(file,"],\"observedReceipts\":[");for(int i=0;i<ArraySize(earlyReceipts);i++) {if(i>0) FileWriteString(file,",");FileWriteString(file,earlyReceipts[i]);}
 FileWriteString(file,"],\"observationLedgerPolicy\":\"all-scope-first-v2\",\"observationLedgerFilesRead\":"+IntegerToString(earlyLedgerFilesRead)+",\"duplicateReceiptConflicts\":"+IntegerToString(earlyReceiptConflicts)+",\"observationThroughServerTime\":"+IntegerToString((long)earlyObservationThrough)+",\"firstExits\":");ExportEarlyExits(file);
 FileWriteString(file,",\"sourceCandles\":");ExportEarlyCandles(file,earlyM1);FileWriteString(file,",\"m5Candles\":");ExportEarlyCandles(file,earlyM5);FileWriteString(file,",\"h1Candles\":");ExportEarlyCandles(file,earlyH1);FileWriteString(file,"}");
}
