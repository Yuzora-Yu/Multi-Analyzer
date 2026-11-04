// Existing closed-M1 MAFlow EXIT observations only. No new EXIT formula or orders.
string earlyExitDay="",earlyExitLedger="",earlyExitIDs[],earlyExitReceipts[];
string earlyExitKnownIDs[],earlyExitKnownHashes[];
int earlyExitReceiptConflicts=0;
int earlyExitLedgerFilesRead=0;
datetime earlyExitObservationThrough=0;
bool earlyExitStoreOK=false;
bool EarlyExitExists(const string id) {return MAObservationFind(id,earlyExitKnownIDs)>=0;}
void EarlyExitRemember(const string id,const string json) {
 int result=MAObservationRemember(id,json,earlyExitIDs,earlyExitReceipts,earlyExitKnownIDs,earlyExitKnownHashes);
 if(result<0) earlyExitStoreOK=false;else if(result==2) earlyExitReceiptConflicts++;
}
bool EarlyExitPrepareDay() {
 string day=TimeToString(TimeGMT(),TIME_DATE);StringReplace(day,".","");if(day==earlyExitDay) return earlyExitStoreOK;
 earlyExitDay=day;ArrayResize(earlyExitIDs,0);ArrayResize(earlyExitReceipts,0);earlyExitStoreOK=earlyLease!=INVALID_HANDLE;
 ArrayResize(earlyExitKnownIDs,0);ArrayResize(earlyExitKnownHashes,0);earlyExitReceiptConflicts=0;
 earlyExitLedger="MultiAnalyzerGold/EarlyExits/"+MAFileSymbol(_Symbol)+"-"+EarlyHash(earlyScope)+"-"+day+".log";
 if(!earlyExitStoreOK) return false;
 earlyExitLedgerFilesRead=0;
 if(!MAObservationReadAll("MultiAnalyzerGold/EarlyExits/",MAFileSymbol(_Symbol)+"-"+EarlyHash(earlyScope)+"-","MA_EARLY_EXITS_V1|"+MAFileSymbol(_Symbol)+"|M1|"+EarlyHash(earlyScope)+"|",day,3,earlyExitIDs,earlyExitReceipts,earlyExitKnownIDs,earlyExitKnownHashes,earlyExitReceiptConflicts,earlyExitLedgerFilesRead)) {earlyExitStoreOK=false;return false;}
 string header="MA_EARLY_EXITS_V1|"+MAFileSymbol(_Symbol)+"|M1|"+EarlyHash(earlyScope)+"|"+day;
 if(!FileIsExist(earlyExitLedger)) {
  int f=FileOpen(earlyExitLedger,FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);if(f==INVALID_HANDLE) {earlyExitStoreOK=false;return false;}
  ResetLastError();bool ok=FileWriteString(f,header+"\r\n")>0;FileFlush(f);if(GetLastError()!=0) ok=false;FileClose(f);earlyExitStoreOK=ok;
 }return earlyExitStoreOK;
}
void RecordEarlyExits(const MAFlowRow &rows[]) {
 if(MQLInfoInteger(MQL_TESTER)||!EarlyExitPrepareDay()||!earlyStoreOK||ArraySize(rows)!=ArraySize(earlyM1)||ArraySize(rows)<220) return;
 int i=ArraySize(rows)-1;MqlRates b=earlyM1[i];MAFlowRow r=rows[i];datetime closed=b.time+60,now=TimeTradeServer();MqlTick t;ZeroMemory(t);
 if(!r.ready||!MAObservationFreshAfter(closed,earlyBaseline,earlyExitObservationThrough,now)||now-closed>90||!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,t)||t.time>now||now-t.time>=120||!SessionOpen(TimeCurrent())) return;
 for(int side=-1;side<=1;side+=2) {
  if(!(side>0?r.exitLong:r.exitShort)) continue;
  string id="EXIT:"+IntegerToString((long)closed)+":"+IntegerToString(side);if(EarlyExitExists(id)) continue;
  string event="{\"id\":\""+id+"\",\"spec\":\"flow-exit-v1\",\"symbol\":\""+MAJsonEscape(_Symbol)+"\",\"frame\":\"M1\",\"sourceServerTime\":"+IntegerToString((long)b.time)+",\"confirmedServerTime\":"+IntegerToString((long)closed)+",\"side\":\""+(side>0?"BULL":"BEAR")+"\",\"price\":"+JNumber(b.close)+"}";
  string receipt="{\"event\":"+event+",\"observedServerTime\":"+IntegerToString((long)now)+",\"observedUTC\":"+IntegerToString((long)TimeGMT())+",\"bid\":"+JNumber(t.bid)+",\"ask\":"+JNumber(t.ask)+",\"deliveryReceipt\":false}";
  int f=FileOpen(earlyExitLedger,FILE_READ|FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);if(f==INVALID_HANDLE) {earlyExitStoreOK=false;return;}
  FileSeek(f,0,SEEK_END);ResetLastError();bool saved=FileWriteString(f,id+"|"+EarlyHash(receipt)+"|"+receipt+"\r\n")>0;FileFlush(f);if(GetLastError()!=0) saved=false;FileClose(f);
  if(!saved) {earlyExitStoreOK=false;return;}EarlyExitRemember(id,receipt);
  if(!earlyExitStoreOK) return;
 }
 earlyExitObservationThrough=MathMax(earlyExitObservationThrough,closed);
}
void ExportEarlyExits(const int file) {
 FileWriteString(file,"{\"spec\":\"flow-exit-v1\",\"sourceFrame\":\"M1\",\"ledgerWritable\":"+JBool(earlyExitStoreOK)+",\"observedAfterServerTime\":"+IntegerToString((long)earlyBaseline)+",\"observedReceipts\":[");
 for(int i=0;i<ArraySize(earlyExitReceipts);i++) {if(i>0) FileWriteString(file,",");FileWriteString(file,earlyExitReceipts[i]);}FileWriteString(file,"]}");
}
