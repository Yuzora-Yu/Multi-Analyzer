#ifndef MA_EARLY_WAVE_PAINT
#define MA_EARLY_WAVE_PAINT

string EarlyRangeTip(const MAEarlyEvent &entry) {
 double risk=entry.side*(entry.price-entry.boundary);
 if((entry.side!=1&&entry.side!=-1)||entry.grade<2||entry.price<=0||entry.boundary<=0||!MathIsValidNumber(risk)||risk<=0) return "";
 string text="\n判定時の値幅（費用前） 撤退まで "+DoubleToString(risk,_Digits);
 string unknown=" / M5以上の障害 未確認";
 if(!MathIsValidNumber(entry.spaceR)||entry.spaceR<=0) return text+unknown;
 double level=NormalizeDouble(entry.price+entry.side*risk*entry.spaceR,_Digits);
 double distance=entry.side*(level-entry.price);
 if(!MathIsValidNumber(level)||level<=0||distance<_Point/2) return text+unknown;
 return text+" / M5以上の帯・ピボットの最寄り障害 "+DoubleToString(level,_Digits)+
  "（"+DoubleToString(distance,_Digits)+" / "+DoubleToString(distance/risk,2)+"R）";
}

bool EarlySavedFieldEquals(const string eventJson,const string fieldName,const string value) {
 string token="\""+fieldName+"\":"+value;
 return StringFind(eventJson,token+",")>=0||StringFind(eventJson,token+"}")>=0;
}

int EarlySavedDecision(const MAEarlyEvent &entry,string &eventJson) {
 eventJson="";
 string id=EarlyID(entry);
 int index=MAObservationFind(id,earlyIDs);
 if(index<0) return EarlyReceiptExists(id)?-1:0;
 string outside="{\"event\":", header=outside+"{\"id\":\""+id+"\",";
 string receipt=earlyReceipts[index];
 int end=StringFind(receipt,"},\"observedServerTime\":");
 if(StringFind(receipt,header)!=0||end<StringLen(header)) return -1;
 eventJson=StringSubstr(receipt,StringLen(outside),end+1-StringLen(outside));
 if(!EarlySavedFieldEquals(eventJson,"rank","\""+MAEarlyGradeName(entry.grade)+"\"")||
    !EarlySavedFieldEquals(eventJson,"price",JNumber(entry.price))||
    !EarlySavedFieldEquals(eventJson,"withdrawalClose",JNumber(entry.boundary))) return -1;
 return 1;
}

string EarlyAlignmentLabel(const string eventJson,const string fieldName,const bool reconstructed) {
 if(eventJson=="") return reconstructed?"一致":"一致未確認";
 if(EarlySavedFieldEquals(eventJson,fieldName,"true")) return "一致";
 if(EarlySavedFieldEquals(eventJson,fieldName,"false")) return "一致未確認";
 return "未記録";
}

string EarlyDecisionTip(const MAEarlyEvent &entry,const int saved,const string eventJson) {
 if(entry.grade<2) return "";
 if(saved<0) return "\n初回観測と判定価格・ランク・撤退の照合ができません";
 MAEarlyEvent levels=entry;
 if(saved>0&&!EarlySavedFieldEquals(eventJson,"obstacleSpaceR",entry.spaceR>=0?JNumber(entry.spaceR):"null"))
  levels.spaceR=-1;
 int reason=entry.reason;
 if(saved>0) {
  reason=EarlySavedFieldEquals(eventJson,"trigger","\"EMA13_RECLAIM_LOCAL_BREAK\"")?1:
   EarlySavedFieldEquals(eventJson,"trigger","\"RANGE_IMPULSE\"")?2:EarlySavedFieldEquals(eventJson,"trigger","\"CLOUD_TURN_FOLLOWTHROUGH\"")?3:EarlySavedFieldEquals(eventJson,"trigger","\"ZONE_REACTION\"")?4:0;
 }
 return "\n方向条件（"+(saved>0?"初回観測":"再構築")+"） M5 "+
  EarlyAlignmentLabel(eventJson,"m5Aligned",entry.m5Aligned)+" / H1 "+
  EarlyAlignmentLabel(eventJson,"h1Aligned",entry.h1Aligned)+EarlyRangeTip(levels)+
  "\n"+EarlyTriggerTip(reason);
}

string EarlyWaveProgress(const MAEarlyWaveLabel &mark) {
 if(mark.ending==MA_EARLY_WAVE_ACTIVE) return "追跡中";
 string reason=mark.ending==MA_EARLY_WAVE_EXIT?"方向別EXIT":
  mark.ending==MA_EARLY_WAVE_BOUNDARY?"判定境界をM1終値で通過":mark.ending==MA_EARLY_WAVE_OPPOSITE?"反対サイン":mark.ending==MA_EARLY_WAVE_EXPIRED?"60分経過":"履歴の空白";
 return reason+" "+TimeToString(mark.endedAt,TIME_MINUTES)+" broker";
}

string EarlyStatusText() {
 string header="初動 M1 / "+(earlyReady?"A/S待機":earlyQuality);
 for(int i=ArraySize(earlyWaveLabels)-1;i>=0;i--) {
  MAEarlyWaveLabel mark=earlyWaveLabels[i];
  MAEarlyEvent entry=earlyEvents[mark.eventIndex];
  if(entry.grade<2) continue;
  header="M1 "+(entry.side>0?"BULL ":"BEAR ")+MAEarlyGradeName(entry.grade)+
   " / "+TimeToString(entry.closed,TIME_MINUTES)+" broker / "+EarlyWaveProgress(mark);
  string eventJson;
  if(EarlySavedDecision(entry,eventJson)<0) header+=" / 初回観測と未照合";
  if(!earlyReady) header+=" / 更新待ち";
  break;
 }
 header+=" / 通知"+(earlyNotify?MAEarlyGradeName(EarlyMinimumNoticeRank)+"以上":"OFF");
 if(!earlyStoreOK) header+=" / 保存待ち・通知保留";
 return header;
}

void PaintEarlyWithdrawal() {
 if(!earlyReady) return;
 int index=MAEarlyActiveWaveIndex(earlyWaveLabels,earlyEvents);
 if(index<0) return;
 MAEarlyEvent entry=earlyEvents[index];
 string eventJson;
 int saved=EarlySavedDecision(entry,eventJson);
 if(saved<0) return;
 bool bull=entry.side>0;
 color col=bull?(LightChart()?C'0,115,65':clrLimeGreen):(LightChart()?C'175,40,60':clrTomato);
 string level=DoubleToString(entry.boundary,_Digits);
 string text=(bull?"BULL ":"BEAR ")+MAEarlyGradeName(entry.grade)+" 撤退 "+level;
 long basis;
 string closeLabel="M1終値（価格種別未確認）";
 if(SymbolInfoInteger(_Symbol,SYMBOL_CHART_MODE,basis)) {
  if(basis==SYMBOL_CHART_MODE_BID) closeLabel="M1 Bid終値";
  else if(basis==SYMBOL_CHART_MODE_LAST) closeLabel="M1 Last終値";
 }
 string sourceLabel=saved>0?"初回観測":"再構築";
 string tip=text+" / "+sourceLabel+"\n"+closeLabel+"が"+level+(bull?"未満":"超")+"で元の判定を否定"+
  EarlyDecisionTip(entry,saved,eventJson);
 string line=prefix+"early.withdrawal";
 if(!ObjectCreate(0,line,OBJ_TREND,0,entry.closed,entry.boundary,entry.closed+60,entry.boundary)) return;
 ObjectSetInteger(0,line,OBJPROP_RAY_LEFT,false);
 ObjectSetInteger(0,line,OBJPROP_RAY_RIGHT,true);
 ObjectSetInteger(0,line,OBJPROP_STYLE,STYLE_DASH);
 ObjectSetInteger(0,line,OBJPROP_COLOR,col);
 ObjectSetInteger(0,line,OBJPROP_SELECTABLE,false);
 ObjectSetString(0,line,OBJPROP_TOOLTIP,tip);
 datetime labelTime=earlyProcessed>entry.closed?earlyProcessed:entry.closed;
 string label=line+".label";
 if(!ObjectCreate(0,label,OBJ_TEXT,0,labelTime,entry.boundary)) return;
 string lineLabel=text+(bull?" 未満":" 超")+"〈"+closeLabel+"・"+sourceLabel+"〉";
 ObjectSetString(0,label,OBJPROP_TEXT,lineLabel);
 ObjectSetString(0,label,OBJPROP_TOOLTIP,tip);
 ObjectSetInteger(0,label,OBJPROP_COLOR,col);
 ObjectSetInteger(0,label,OBJPROP_FONTSIZE,9);
 ObjectSetInteger(0,label,OBJPROP_ANCHOR,bull?ANCHOR_RIGHT_UPPER:ANCHOR_RIGHT_LOWER);
 ObjectSetInteger(0,label,OBJPROP_SELECTABLE,false);
}

void PaintEarly(const bool force=false) {
 if(!force&&!earlyDirty) return;
 earlyDirty=false;
 ObjectsDeleteAll(0,prefix+"early.");
 ObjectsDeleteAll(0,prefix+"mark.early");
 ObjectSetString(0,prefix+"early",OBJPROP_TOOLTIP,EarlyStatusText()+
  "\n緑▲ BULL / 赤▼ BEAR。逆行初動 "+(showCountertrendEarly?"表示中":"B/Cを省略中")+
  "（判定時のM5確定雲と当日VWAPの両方が逆向きの場合）。");
 if(!showEarly) return;
 PaintEarlyWithdrawal();
 if(_Period!=PERIOD_M1) return;

 int shown=0;
 for(int i=ArraySize(earlyWaveLabels)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAEarlyWaveLabel mark=earlyWaveLabels[i];
  MAEarlyEvent entry=earlyEvents[mark.eventIndex];
  if(entry.grade<EarlyMinimumDisplayRank) continue;
  bool countertrend=mark.eventIndex<ArraySize(earlyCountertrend)&&earlyCountertrend[mark.eventIndex];
  if(countertrend&&!showCountertrendEarly) continue;
  bool ranked=entry.grade>=2;
  bool bull=entry.side>0;
  bool muted=countertrend||!ranked||mark.ending!=MA_EARLY_WAVE_ACTIVE;
  string label=(bull?"▲":"▼")+(ranked?" "+MAEarlyGradeName(entry.grade):"");
  string tip=EarlyTip(entry)+EarlyRangeTip(entry)+"\n"+(ranked?EarlyWaveProgress(mark):"観察");
  if(countertrend) tip+="\n逆行：判定時のM5確定雲と当日VWAPの両方が反対側";
  color col=bull?(LightChart()?(muted?C'52,122,87':C'0,115,65'):(muted?C'103,175,120':clrLimeGreen)):
   (LightChart()?(muted?C'157,71,76':C'175,40,60'):(muted?C'218,124,128':clrTomato));

  double pad=MathMax(_Point*3,entry.atrBefore*.18);
  int bar=iBarShift(_Symbol,PERIOD_M1,entry.source,true);
  double price=entry.price;
  if(bar>=0) price=bull?iLow(_Symbol,PERIOD_M1,bar)-pad:iHigh(_Symbol,PERIOD_M1,bar)+pad;
  string id=prefix+"early.dot"+IntegerToString(mark.eventIndex);
  if(!ObjectCreate(0,id,OBJ_TEXT,0,entry.closed,price)) continue;
  ObjectSetInteger(0,id,OBJPROP_TIMEFRAMES,OBJ_PERIOD_M1);
  ObjectSetInteger(0,id,OBJPROP_ANCHOR,bull?ANCHOR_UPPER:ANCHOR_LOWER);
  ObjectSetInteger(0,id,OBJPROP_COLOR,col);
  ObjectSetInteger(0,id,OBJPROP_FONTSIZE,ranked?9:8);
  ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
  ObjectSetString(0,id,OBJPROP_FONT,"Segoe UI Symbol");
  ObjectSetString(0,id,OBJPROP_TEXT,label);
  ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
  shown++;
 }
}

#endif
