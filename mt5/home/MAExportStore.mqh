#ifndef MA_EXPORT_STORE
#define MA_EXPORT_STORE
#include "MAExportCore.mqh"

// Scope the preferences and the rotating file to the chart, symbol and instance.
// A symbol switch must not implicitly opt a different market into auto export.
string aiFolder="MultiAnalyzerGold",aiStatus="",aiLastFile="",aiScope="",aiConfig="";
int aiMinutes=5;
bool aiEnabled=false,aiReplace=true,aiManualReplace=true,aiJst=false,aiAutomaticWrite=false;
datetime aiAttempt=0;

string AiSettingsText(const string folder,const int minutes,const bool enabled,const bool overwrite,const bool jst,const bool manualOverwrite) {
 string body="AI1|"+aiScope+"|"+IntegerToString(minutes)+"|"+(enabled?"1":"0")+"|"+(overwrite?"1":"0")+"|"+(jst?"1":"0")+"|"+(manualOverwrite?"1":"0")+"|"+folder;
 return body+"|"+EarlyHash(body);
}
bool AiLoadSettings(const string value) {
 string items[];
 if(StringSplit(value,124,items)!=9) return false;
 string folder=AiFolderPath(items[7]);
 int minutes=AiInterval(items[2]);
 bool enabled=items[3]=="1",overwrite=items[4]=="1",jst=items[5]=="1",manualOverwrite=items[6]=="1";
 if(minutes==0||folder==""||value!=AiSettingsText(folder,minutes,enabled,overwrite,jst,manualOverwrite)) return false;
 aiFolder=folder;aiMinutes=minutes;aiEnabled=enabled;aiReplace=overwrite;aiJst=jst;aiManualReplace=manualOverwrite;
 return true;
}
void InitAiSettings() {
 aiFolder="MultiAnalyzerGold";aiEnabled=false;aiReplace=true;aiManualReplace=true;aiJst=false;aiMinutes=5;
 aiAttempt=0;aiAutomaticWrite=false;aiStatus="";aiLastFile="";
 aiScope=IntegerToString(ChartID())+"-"+EarlyHash(_Symbol+"|"+InstanceName);
 aiConfig="MultiAnalyzerGold/AISettings/"+aiScope+".cfg";
 if(MQLInfoInteger(MQL_TESTER)||!FileIsExist(aiConfig)) return;
 int f=FileOpen(aiConfig,FILE_READ|FILE_BIN|FILE_UNICODE);
 string text="";
 if(f!=INVALID_HANDLE) {
  ulong size=FileSize(f);
  if(size>0&&size<=1024&&size%2==0) text=FileReadString(f,(int)(size/2));
  FileClose(f);
 }
 if(!AiLoadSettings(text)) {aiStatus="設定読込失敗・自動OFF";return;}
 if(aiEnabled) {
  double previous=0;
  if(!GlobalVariableGet("MA.AI."+aiScope,previous)||previous<0) {
   aiEnabled=false;aiStatus="自動停止・設定を再確認";return;
  }
  aiAttempt=(datetime)previous;
  aiStatus="自動・確定足待ち";
 }
}
bool AiSaveSettings(const string text) {
 string tmp=aiConfig+".part";
 int f=FileOpen(tmp,FILE_WRITE|FILE_BIN|FILE_UNICODE);
 if(f==INVALID_HANDLE) return false;
 ResetLastError();
 uint size=FileWriteString(f,text);
 FileFlush(f);
 bool ok=(size==(uint)(StringLen(text)*2)&&FileSize(f)==size&&GetLastError()==0);
 FileClose(f);
 if(ok&&GetLastError()==0&&FileMove(tmp,0,aiConfig,FILE_REWRITE)) return true;
 FileDelete(tmp);
 return false;
}
string ApplyAiSettings(string folder,string minutes,bool enabled,bool overwrite,bool jst,bool manualOverwrite) {
 if(MQLInfoInteger(MQL_TESTER)) return "テスターでは設定できません";
 folder=AiFolderPath(folder);
 int interval=AiInterval(minutes);
 if(folder=="") return "相対フォルダを指定（最大96字）";
 if(interval==0) return "間隔は1〜1440分の整数";
 if(!AiSaveSettings(AiSettingsText(folder,interval,enabled,overwrite,jst,manualOverwrite))) {
  if(!enabled) {
   aiEnabled=false;aiStatus="自動停止・設定保存失敗";
   GlobalVariableSet("MA.AI."+aiScope,-1);
   GlobalVariablesFlush();
  }
  return "設定保存失敗・空き容量等を確認";
 }
 if(folder!=aiFolder) aiLastFile="";
 if(!aiEnabled||!enabled||folder!=aiFolder||overwrite!=aiReplace||jst!=aiJst) {
  aiAttempt=0;
  GlobalVariableSet("MA.AI."+aiScope,0);
 }
 aiFolder=folder;aiMinutes=interval;aiEnabled=enabled;aiReplace=overwrite;aiJst=jst;aiManualReplace=manualOverwrite;
 aiStatus=enabled?"自動・確定足待ち":"自動OFF";
 return "";
}

// Batch the many small JSON fragments. Check the byte count of each UTF-8
// write, including the early-signal and exit ledgers. Keep the failure sticky
// through unrelated platform calls that reset the terminal's last error.
string aiBuffer="";
bool aiWriteOK=false;
ulong aiWritten=0;
void AiDrain(const int file) {
 if(!aiWriteOK||StringLen(aiBuffer)==0) return;
 uchar bytes[];
 ResetLastError();
 int n=StringToCharArray(aiBuffer,bytes,0,-1,CP_UTF8)-1;
 if(n<=0||GetLastError()!=0||FileWriteArray(file,bytes,0,n)!=(uint)n||GetLastError()!=0) aiWriteOK=false;
 else aiWritten+=(ulong)n;
 aiBuffer="";
}
void AiWrite(const int file,const string text) {
 if(!aiWriteOK) return;
 if(!StringAdd(aiBuffer,text)) {aiWriteOK=false;return;}
 if(StringLen(aiBuffer)>=32768) AiDrain(file);
}
bool AiFinish(const int file,const string tmp,const string name,const bool overwrite,const bool complete) {
 if(complete) AiDrain(file);
 aiBuffer="";
 ResetLastError();
 FileFlush(file);
 bool ok=complete&&aiWriteOK&&aiWritten>0&&FileSize(file)==aiWritten&&GetLastError()==0;
 FileClose(file);
 aiWriteOK=false;
 if(ok&&GetLastError()==0&&!IsStopped()&&FileMove(tmp,0,name,overwrite?FILE_REWRITE:0)) return true;
 // Never delete, truncate or fall back to direct writes on the final filename.
 FileDelete(tmp);
 return false;
}
void RunAiExport(const bool automatic) {
 ulong started=GetTickCount64();
 string stamp=IntegerToString((long)TimeLocal())+"-"+IntegerToString((long)GetMicrosecondCount());
 bool overwrite=automatic?aiReplace:aiManualReplace;
 string name=AiExportName(aiFolder,MAFileSymbol(_Symbol),aiScope,stamp,automatic,overwrite);
 string tmp=aiFolder+"/.ai-"+aiScope+"-"+stamp+".part";
 bool saved=false;
 int file=FileOpen(tmp,FILE_WRITE|FILE_BIN);
 if(file!=INVALID_HANDLE) {
  aiBuffer="";aiWritten=0;aiWriteOK=true;
  aiAutomaticWrite=automatic;
  bool complete=WriteAiSnapshot(file,aiAttempt);
  aiAutomaticWrite=false;
  if(automatic&&(!TerminalInfoInteger(TERMINAL_CONNECTED)||iTime(_Symbol,PERIOD_M1,1)+60!=aiAttempt)) complete=false;
  saved=AiFinish(file,tmp,name,overwrite,complete);
 }
 string kind=automatic?"自動":"手動";
 if(saved) {
  aiLastFile=name;
  aiStatus=kind+" "+TimeToString(TimeLocal(),TIME_SECONDS)+" / "+IntegerToString((long)(GetTickCount64()-started))+" ms";
  if(!automatic) Print("Market local analysis export: MQL5/Files/",name);
 } else {
  aiStatus=kind+"保存失敗・履歴や保存先を確認";
  Print("AI保存失敗: MQL5/Files/",name," / 履歴、保存先、空き容量、ファイルの使用状況を確認");
 }
 UpdateExportBadge();
}

void CheckAiSchedule() {
 if(!aiEnabled||MQLInfoInteger(MQL_TESTER)||!homeLive||lastMinute<=0) return;
 datetime closed=lastMinute+60;
 if(!AiDue(closed,TimeTradeServer(),aiAttempt,aiMinutes)||!AiInWindow(TimeGMT(),aiJst)) return;
 // Refresh() and RefreshEarly() have already run in this timer event.
 if(!earlyReady||earlyProcessed!=closed||!SeriesInfoInteger(_Symbol,PERIOD_M1,SERIES_SYNCHRONIZED)) return;
 // Reserve this attempt before any full export, including a failed one.
 aiAttempt=closed;GlobalVariableSet("MA.AI."+aiScope,(double)closed);
 RunAiExport(true);
}
#endif
