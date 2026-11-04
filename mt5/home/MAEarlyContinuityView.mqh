// Home-only observation continuity. No signal/EXIT formula, account or order API.
string earlyContinuityEpoch="",earlyContinuityJson="";
datetime earlyContinuityBaselineUTC=0,earlyContinuityInterruptedUTC=0,earlyContinuityPulseUTC=0;
ulong earlyContinuityPulse=0,earlyContinuityWritten=0;
bool earlyContinuityLive=false,earlyContinuityStoreOK=false;
void RefreshEarlyContinuity(const bool force=false) {
 if(MQLInfoInteger(MQL_TESTER)||earlyLease==INVALID_HANDLE) return;
 datetime utc=TimeGMT(),server=TimeTradeServer();ulong pulse=GetTickCount64();
 if(earlyContinuityEpoch=="") {
  earlyContinuityEpoch=IntegerToString((long)utc)+"-"+IntegerToString((long)pulse)+"-"+IntegerToString((long)GetMicrosecondCount());
  earlyContinuityBaselineUTC=earlyBaseline-server+utc;earlyContinuityInterruptedUTC=utc;
 }
 bool interrupted=earlyContinuityPulse>0&&(pulse-earlyContinuityPulse>15000||MathAbs((double)(utc-earlyContinuityPulseUTC)-(double)(pulse-earlyContinuityPulse)/1000.0)>3);
 MqlTick t;ZeroMemory(t);
 bool live=earlyReady&&earlyStoreOK&&earlyExitStoreOK&&TerminalInfoInteger(TERMINAL_CONNECTED)&&SessionOpen(server)&&SymbolInfoTick(_Symbol,t)&&t.time<=server&&server-t.time<120&&earlyProcessed>0&&earlyProcessed<=server&&server-earlyProcessed<=75;
 if(interrupted||!live) earlyContinuityInterruptedUTC=utc;
 bool changed=interrupted||live!=earlyContinuityLive;
 earlyContinuityPulse=pulse;earlyContinuityPulseUTC=utc;earlyContinuityLive=live;
 if(!force&&!changed&&earlyContinuityWritten>0&&pulse-earlyContinuityWritten<5000) return;
 earlyContinuityJson="{\"spec\":\"early-continuity-v1\",\"symbol\":\""+MAJsonEscape(_Symbol)+"\",\"frame\":\"M1\",\"scopeHash\":\""+EarlyHash(earlyScope)+"\",\"epoch\":\""+earlyContinuityEpoch+"\",\"baselineServer\":"+IntegerToString((long)earlyBaseline)+",\"baselineUTC\":"+IntegerToString((long)earlyContinuityBaselineUTC)+",\"observedServer\":"+IntegerToString((long)server)+",\"observedUTC\":"+IntegerToString((long)utc)+",\"sourceCutoffServer\":"+IntegerToString((long)earlyProcessed)+",\"lastInterruptionUTC\":"+IntegerToString((long)earlyContinuityInterruptedUTC)+",\"live\":"+JBool(live)+"}";
 string file="MultiAnalyzerGold/EarlyExits/"+MAFileSymbol(_Symbol)+"-"+EarlyHash(earlyScope)+".continuity",temp=file+".tmp";
 int f=FileOpen(temp,FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);earlyContinuityStoreOK=false;
 if(f==INVALID_HANDLE) return;
 string content="MA_EARLY_CONTINUITY_V1|"+MAFileSymbol(_Symbol)+"|M1|"+EarlyHash(earlyScope)+"\r\n"+EarlyHash(earlyContinuityJson)+"|"+earlyContinuityJson+"\r\n";
 ResetLastError();bool ok=FileWriteString(f,content)>0;FileFlush(f);if(GetLastError()!=0) ok=false;FileClose(f);
 if(ok) ok=FileMove(temp,0,file,FILE_REWRITE);
 earlyContinuityStoreOK=ok;if(ok) earlyContinuityWritten=pulse;
}
