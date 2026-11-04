#ifndef MA_TURN_VIEW
#define MA_TURN_VIEW
// Local, bounded, atomic checkpoint. No network, account or trading API.
// The recurrence state is not evicted when the display/input audit tail rolls.
MATurnState turnState;
MATurnRow turnRows[];
string turnFile="",turnScope="",turnStatus="履歴待ち";
int turnLease=INVALID_HANDLE,turnFault=0;
datetime turnFaultTime=0,turnRenderBaseline=0;
bool turnUsable=false,turnDirty=false,turnStoreOK=true;
string TurnDigest(const uchar &bytes[]) {
 uchar keyBytes[],digest[];if(CryptEncode(CRYPT_HASH_SHA256,bytes,keyBytes,digest)!=32) return "";
 string out="";for(int i=0;i<32;i++) out+=StringFormat("%02X",digest[i]);return out;
}
bool TurnStateValid(const MATurnState &s,const MATurnRow &rows[]) {
 int n=ArraySize(rows);if(n<1||n>2048||s.count<n||s.count<144||s.first<=0||s.last!=rows[n-1].bar.time||s.first>rows[0].bar.time||s.recentCount!=7||MathAbs(s.direction)>1||s.votes<0||s.votes>1||MathAbs(s.pending)>1||s.lastSwitch>=s.count) return false;
 for(int i=0;i<8;i++) if(!MathIsValidNumber(s.ema[i])||s.ema[i]<=0||!MathIsValidNumber(s.sum[i])) return false;
 if(!MathIsValidNumber(s.tw)||s.tw<0||!MathIsValidNumber(s.adx)||s.adx<0||s.adx>100.000001) return false;
 for(int i=0;i<7;i++) if(!MATurnBarValid(s.recent[i])||(i>0&&s.recent[i].time<=s.recent[i-1].time)) return false;
 if(!MATurnSame(s.recent[6],rows[n-1].bar)||s.direction!=rows[n-1].direction) return false;
 for(int i=0;i<n;i++) {
  MATurnRow r=rows[i];if(!MATurnBarValid(r.bar)||(i>0&&r.bar.time<=rows[i-1].bar.time)||MathAbs(r.direction)>1||!MathIsValidNumber(r.atr)||r.atr<0||!MathIsValidNumber(r.adx)||r.adx<0||r.adx>100.000001||(r.switched&&r.bootstrap)||(r.switched&&r.direction==0)) return false;
  if(r.observedServer!=0) {if(!r.switched||r.observedServer<r.bar.time+PeriodSeconds()||r.observedUTC<=0||r.displayBar<r.bar.time+PeriodSeconds()||r.displayBar>r.observedServer||r.observedServer>=r.displayBar+PeriodSeconds()) return false;}
  else if(r.observedUTC!=0||r.displayBar!=0) return false;
 }
 return true;
}
bool LoadTurn() {
 if(!FileIsExist(turnFile)) return true;
 int f=FileOpen(turnFile,FILE_READ|FILE_BIN|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);if(f==INVALID_HANDLE) return false;
 long length=(long)FileSize(f);if(length<124||length>1048576) {FileClose(f);return false;}
 uchar bytes[];int size=(int)length-32;ArrayResize(bytes,size);
 bool ok=FileReadArray(f,bytes,0,size)==(uint)size;uchar expected[];ArrayResize(expected,32);ok=ok&&FileReadArray(f,expected,0,32)==32;
 string expectedHex="";for(int i=0;i<32;i++) expectedHex+=StringFormat("%02X",expected[i]);
 ok=ok&&TurnDigest(bytes)==expectedHex;FileSeek(f,0,SEEK_SET);
 int magic=FileReadInteger(f),ss=FileReadInteger(f),rs=FileReadInteger(f),n=FileReadInteger(f),fault=FileReadInteger(f);datetime faultAt=(datetime)FileReadLong(f);
 string scope=FileReadString(f,64);
 ok=ok&&magic==0x4D545531&&ss==sizeof(MATurnState)&&rs==sizeof(MATurnRow)&&n>=1&&n<=2048&&fault>=0&&fault<=1&&scope==turnScope&&length==124+ss+(long)n*rs;
 MATurnState restored;ZeroMemory(restored);MATurnRow rows[];
 if(ok) {
  ok=FileReadStruct(f,restored)==(uint)ss;ArrayResize(rows,n);
  for(int i=0;i<n&&ok;i++) ok=FileReadStruct(f,rows[i])==(uint)rs;
  ok=ok&&TurnStateValid(restored,rows)&&((fault==0&&faultAt==0)||(fault==1&&faultAt>0));
 }
 FileClose(f);if(!ok) return false;
 turnState=restored;ArraySwap(turnRows,rows);turnFault=fault;turnFaultTime=faultAt;return true;
}
bool SaveTurn() {
 if(!turnDirty) return turnStoreOK;
 if(turnLease==INVALID_HANDLE||ArraySize(turnRows)==0) return false;
 string temp=turnFile+".tmp";int f=FileOpen(temp,FILE_WRITE|FILE_BIN|FILE_ANSI,0,CP_UTF8);
 if(f==INVALID_HANDLE) {turnStoreOK=false;return false;}
 bool ok=FileWriteInteger(f,0x4D545531)==4&&FileWriteInteger(f,sizeof(MATurnState))==4&&FileWriteInteger(f,sizeof(MATurnRow))==4&&FileWriteInteger(f,ArraySize(turnRows))==4&&FileWriteInteger(f,turnFault)==4&&FileWriteLong(f,(long)turnFaultTime)==8&&FileWriteString(f,turnScope)==64;
 ok=ok&&FileWriteStruct(f,turnState)==sizeof(MATurnState);
 for(int i=0;i<ArraySize(turnRows)&&ok;i++) ok=FileWriteStruct(f,turnRows[i])==sizeof(MATurnRow);
 FileFlush(f);FileClose(f);
 if(ok) {
  f=FileOpen(temp,FILE_READ|FILE_BIN);ok=f!=INVALID_HANDLE;
  if(ok) {
   int size=(int)FileSize(f);uchar bytes[],keyBytes[],digest[];ArrayResize(bytes,size);ok=FileReadArray(f,bytes,0,size)==(uint)size;FileClose(f);
   ok=ok&&CryptEncode(CRYPT_HASH_SHA256,bytes,keyBytes,digest)==32;
   if(ok) {f=FileOpen(temp,FILE_READ|FILE_WRITE|FILE_BIN);ok=f!=INVALID_HANDLE;if(ok) {FileSeek(f,0,SEEK_END);ok=FileWriteArray(f,digest,0,32)==32;FileFlush(f);FileClose(f);}}
  }
 }
 if(ok) ok=FileMove(temp,0,turnFile,FILE_REWRITE);
 turnStoreOK=ok;if(ok) turnDirty=false;else turnUsable=false;return ok;
}
void InitTurn() {
 MATurnReset(turnState);ArrayResize(turnRows,0);turnUsable=false;turnDirty=false;turnStoreOK=true;turnFault=0;turnFaultTime=0;turnRenderBaseline=0;
 string identity="held-direction-v1|"+_Symbol+"|"+IntegerToString(PeriodSeconds());uchar bytes[];int n=StringToCharArray(identity,bytes,0,WHOLE_ARRAY,CP_UTF8);ArrayResize(bytes,MathMax(0,n-1));turnScope=TurnDigest(bytes);
 FolderCreate("MultiAnalyzerGold");FolderCreate("MultiAnalyzerGold/HeldDirection");
 if(StringLen(turnScope)!=64) {turnStoreOK=false;turnStatus="保持方向: 識別子生成失敗";return;}
 turnFile="MultiAnalyzerGold/HeldDirection/"+turnScope+".bin";
 turnLease=FileOpen(turnFile+".lease",FILE_READ|FILE_WRITE|FILE_BIN);
 if(turnLease==INVALID_HANDLE) {turnStoreOK=false;turnStatus="保持方向: 同一銘柄・時間足を別チャートが使用中";return;}
 if(!LoadTurn()) {turnStoreOK=false;turnStatus="保持方向: 保存状態の照合失敗（原本保持・自動再初期化なし）";}
}
void AppendTurn(const MATurnRow &r) {
 int n=ArraySize(turnRows);if(n==2048) {for(int i=1;i<n;i++) turnRows[i-1]=turnRows[i];n--;}
 ArrayResize(turnRows,n+1);turnRows[n]=r;turnDirty=true;
}
void RefreshTurn() {
 turnUsable=false;
 if(turnLease==INVALID_HANDLE||(!turnStoreOK&&!turnDirty)) return;
 if(turnDirty&&!SaveTurn()) {turnStatus="保持方向: 状態保存待ち";return;}
 if(turnFault!=0) {turnStatus="保持方向: 業者OHLC改訂を検知 "+TimeToString(turnFaultTime)+" / 元記録保持・新規切替保留";return;}
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||ArraySize(weeklySessions)==0||!SeriesInfoInteger(_Symbol,_Period,SERIES_SYNCHRONIZED)) {turnStatus="保持方向: 接続・履歴同期待ち";return;}
 datetime latest=iTime(_Symbol,_Period,1);if(latest<=0||latest+PeriodSeconds()>TimeCurrent()) return;
 if(turnRenderBaseline==0) turnRenderBaseline=latest+PeriodSeconds();
 int want=1000;
 if(turnState.count>0) {
  int shift=iBarShift(_Symbol,_Period,turnState.last,true);
  if(shift<1||shift>8192) {turnStatus="保持方向: 保存足との連続性確認待ち（安全読込上限8192本）";return;}
  want=MathMax(want,shift);
 }
 MqlRates c[];ArraySetAsSeries(c,false);int n=CopyRates(_Symbol,_Period,1,want,c);
 if(n<144||!MAValid(c)||c[n-1].time!=latest) {turnStatus="保持方向: 確定履歴待ち";return;}
 int savedChecks=nativeGapChecks,start=NativeHistoryStart(c,PeriodSeconds());nativeGapChecks=savedChecks;
 if(start<0) {turnStatus="保持方向: 足時刻の不整合";return;}
 int next=start;
 if(turnState.count>0) {
  int checkpoint=-1,old=0,retained=ArraySize(turnRows);
  for(int i=0;i<n;i++) {
   if(c[i].time==turnState.last) checkpoint=i;
   if(c[i].time<turnRows[0].bar.time||c[i].time>turnState.last) continue;
   while(old<retained&&turnRows[old].bar.time<c[i].time) {
    if(turnRows[old].bar.time>=c[0].time) {turnFault=1;turnFaultTime=turnRows[old].bar.time;break;}old++;
   }
   if(turnFault!=0) break;
   if(old>=retained||!MATurnSame(turnRows[old].bar,c[i])) {turnFault=1;turnFaultTime=c[i].time;break;}old++;
  }
  if(turnFault!=0) {turnDirty=true;SaveTurn();turnStatus="保持方向: 業者OHLC改訂検知・原本を保持して保留";return;}
  if(checkpoint<0||start>checkpoint) {turnStatus="保持方向: 履歴空白の解消待ち（自動起点変更なし）";return;}
  next=checkpoint+1;
 } else if(n-start<144) {turnStatus="保持方向: 空白後144本の準備待ち";return;}
 for(int i=next;i<n;i++) {MATurnRow r;if(!MATurnStep(turnState,c[i],r)) {turnStatus="保持方向: 逐次計算を保留";return;}AppendTurn(r);}
 if(!SaveTurn()) {turnStatus="保持方向: 状態保存待ち";return;}
 turnUsable=turnState.last==latest;turnStatus="保持方向 "+FrameName(_Period)+" "+Arrow(turnState.direction)+" / 起点固定 / 初動とは別";
}
void RememberTurn(const int index) {
 if(!turnUsable||!showSignals||index<0||index>=ArraySize(turnRows)) return;
 if(MATurnRemember(turnRows[index],PeriodSeconds(),turnRenderBaseline,TimeCurrent(),TimeGMT(),iTime(_Symbol,_Period,0))) turnDirty=true;
}
void PaintTurnLabels() {
 if(!showSignals||!turnUsable) return;
 int n=ArraySize(turnRows);
 for(int i=MathMax(0,n-160);i<n;i++) {
  MATurnRow r=turnRows[i];if(!r.switched) continue;
  string observed=r.observedServer>0?"初回描画 "+TimeToString(r.observedServer,TIME_DATE|TIME_SECONDS):"初回描画時刻は未記録（履歴再構築）";
  if(SignalText("held",r.bar.time,r.direction>0?r.bar.low-r.atr*.65:r.bar.high+r.atr*.65,r.direction>0?"保持方向 上":"保持方向 下",r.direction>0?BuyColor():SellColor(),FrameName(_Period)+"確定の保持方向切替。反転初動・エントリーではない。 "+observed)) RememberTurn(i);
 }
 SaveTurn();
}
void FillTurnPlots(const int total,const datetime &time[]) {
 if(!showSignals||!turnUsable) return;
 int j=0,n=ArraySize(turnRows);
 for(int i=0;i<total;i++) {
  while(j<n&&turnRows[j].bar.time<time[i]) j++;if(j>=n) break;
  if(turnRows[j].bar.time!=time[i]||!turnRows[j].switched) continue;
  MATurnRow r=turnRows[j];if(r.direction>0) turnBuy[i]=r.bar.low-r.atr*.65;else turnSell[i]=r.bar.high+r.atr*.65;RememberTurn(j);
 }
 SaveTurn();
}
string TurnJson() {
 string out="{\"version\":\"held-direction-v1\",\"frame\":\""+FrameName(_Period)+"\",\"seconds\":"+IntegerToString(PeriodSeconds())+",\"ready\":"+JBool(turnUsable)+",\"status\":\""+MAJsonEscape(turnStatus)+"\",\"persisted\":"+JBool(turnState.count>0&&turnStoreOK&&!turnDirty)+",\"seedBarServerTime\":"+IntegerToString((long)turnState.first)+",\"processedBars\":"+IntegerToString(turnState.count)+",\"lastBarServerTime\":"+IntegerToString((long)turnState.last)+",\"direction\":"+IntegerToString(turnState.direction)+",\"attachmentBaselineServerTime\":"+IntegerToString((long)turnRenderBaseline)+",\"retentionBars\":2048,\"faultBarServerTime\":"+IntegerToString((long)turnFaultTime)+",\"clock\":\"BROKER_WALL_CLOCK_NOT_UTC; UTC=PC_TIMEGMT_NOT_INDEPENDENTLY_VERIFIED\",\"meaning\":\"HELD_DIRECTION_NOT_INITIAL_REVERSAL; P_EXIT_RETAIN_LEGACY_ROLLING_CALCULATION; BOOTSTRAP_NOT_A_SWITCH; FIRST_RENDER_PASS_NOT_VIEWING_PROOF; NULL_OBSERVATION_IS_UNKNOWN\",\"records\":[";
 bool comma=false;
 for(int i=0;i<ArraySize(turnRows);i++) {
  MATurnRow r=turnRows[i];if(!r.switched&&!r.bootstrap) continue;if(comma) out+=",";comma=true;
  out+="{\"sourceBarServerTime\":"+IntegerToString((long)r.bar.time)+",\"confirmedServerTime\":"+IntegerToString((long)(r.bar.time+PeriodSeconds()))+",\"side\":"+IntegerToString(r.direction)+",\"bootstrap\":"+JBool(r.bootstrap)+",\"switch\":"+JBool(r.switched)+",\"sourceClose\":"+JNumber(r.bar.close)+",\"markerPrice\":"+JNumber(r.direction>0?r.bar.low-r.atr*.65:r.bar.high+r.atr*.65)+",\"firstRenderServerTime\":"+(r.observedServer>0?IntegerToString((long)r.observedServer):"null")+",\"firstRenderUTC\":"+(r.observedUTC>0?IntegerToString((long)r.observedUTC):"null")+",\"displayBarServerTime\":"+(r.displayBar>0?IntegerToString((long)r.displayBar):"null")+"}";
 }
 return out+"]}";
}
#endif
