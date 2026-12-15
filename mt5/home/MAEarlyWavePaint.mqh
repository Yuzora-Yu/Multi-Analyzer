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
 bool dual=EarlyMode==MA_EARLY_DUAL;
 string id=(dual?DualPrefix(60):"")+EarlyID(entry);
 int index=dual?MAObservationFind(id,dualIDs):MAObservationFind(id,earlyIDs);
 if(index<0) return (dual?MAObservationFind(id,dualKnown)>=0:EarlyReceiptExists(id))?-1:0;
 string outside="{\"event\":", header=outside+"{\"id\":\""+id+"\",";
 string receipt=dual?dualReceipts[index]:earlyReceipts[index];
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

string DualTrackingText(const int index) {
 for(int k=index+1;k<ArraySize(dualMain);k++) if(dualMain[k].episode==dualMain[index].episode&&dualMain[k].side==dualMain[index].side) {
  int reason=dualMain[k].type;
  return (reason==3?"境界通過":reason==4?"反対":reason==5?"期限":reason==6?"空白":"方向別EXIT")+" "+TimeToString(dualMain[k].closed,TIME_MINUTES);
 }
 return "追跡中";
}
string DualMarkerText(const MAEarlyEvent &e) {
 return (e.side>0?"M3 BULL ":"M3 BEAR ")+MAEarlyGradeName(e.grade);
}
string DualMarkerTip(const int index) {
 MAEarlyEvent e=dualMain[index];
 MADualEvidence info=dualMainFacts[index];
 string detail=info.breakoutPriority?"\n帯反応も成立 / 境界はM3の直前8本＋判定足":
  info.counterReaction?"\n逆行反応 / EMA21と直前3本の突破が未揃い":"";
 string pair=info.setup==5?" / 2本 "+DoubleToString(info.pairMoveATR,2)+" ATR":"";
 return DualMarkerText(e)+" / "+MADualLabel(info.setup)+pair+detail+
  "\n確定 "+TimeToString(e.closed,TIME_DATE|TIME_MINUTES)+" broker / "+ChartBasis()+" "+DoubleToString(e.price,_Digits)+
  "\nM3終値境界 "+DoubleToString(e.boundary,_Digits)+(e.side>0?" 未満":" 超")+" / "+DualTrackingText(index)+
  "\n雲 "+EnvironmentArrow(info.cloud3)+" / M5 "+(e.m5Aligned?"一致":"不一致・不明")+" / 上位余地 "+(e.spaceR>=0?DoubleToString(e.spaceR,2)+"R":"不明")+
  "\n再構築 / "+(!earlyNotify?"通知OFF":e.grade<EarlyMinimumNoticeRank?"通知ランク未満":"通知対象ランク")+" / 実観測はAI保存で確認";
}
string DualLevelText(const MAM3Step &s) {
 return "転換基準 "+DoubleToString(s.level,_Digits)+(s.side>0?" 割れ":" 超え")+"＋反対の構造条件";
}
string DualStructureStatus() {
 int last=ArraySize(dualSteps)-1;
 if(!ShowM3Structure||!earlyReady||!dualReady) return "";
 if(last<0||dualSteps[last].side==0||dualSteps[last].closed!=dualClosed) return "\nM3 構造待ち";
 MAM3Step s=dualSteps[last];
 return "\nM3 構造 "+(s.side>0?"上向き ":"下向き ")+TimeToString(s.began,TIME_DATE|TIME_MINUTES)+" broker から / "+
  DualLevelText(s)+(s.breached?"（基準通過・条件待ち）":"");
}
// Newest first. Only the caption is shared. Keep the latest exact M3 close
// as the object time, even when several decisions fit into one chart bar.
struct MADualCaption {
 datetime closed;
 int shift,count;
 bool up,turn;
 double price;
 string text,tip,others;
};
void DualCaptionAdd(MADualCaption &list[],const datetime closed,const double price,const bool up,const bool turn,const string text,const string tip) {
 int n=ArraySize(list);
 int shift=PeriodSeconds()>180?iBarShift(_Symbol,_Period,closed,false):-1;
 if(shift>=0) for(int j=n-1;j>=0;j--) {
  if(list[j].turn!=turn||list[j].up!=up||list[j].shift!=shift) continue;
  list[j].count++;
  list[j].others+="\n"+TimeToString(closed,TIME_DATE|TIME_MINUTES)+" "+text;
  return;
 }
 MADualCaption item;
 item.closed=closed;item.shift=shift;item.count=1;item.up=up;item.turn=turn;
 item.price=price;item.text=text;item.tip=tip;item.others="";
 if(ArrayResize(list,n+1)==n+1) list[n]=item;
}
// Offset only vertically. The chart scale is presentation data, never an
// input to the analysis. Leave M1 and the shared P/EXIT layout untouched.
double DualCaptionPrice(const MADualCaption &item,const double pixel,const int height,const int minTop,MALabelBox &boxes[]) {
 if(_Period==PERIOD_M1||pixel<=0) return item.price;
 int x,y;
 if(!ChartTimePriceToXY(0,0,item.closed,item.price,x,y)) return item.price;
 int w=item.count>1?112:84,h=17;
 int top=item.up?y:y-h;
 for(int k=0;k<14;k++) {
  int row=(k+1)/2;
  int delta=(k%2==1?1:-1)*(item.up?1:-1)*row*(h+4);
  int py=top+delta;
  if(!MALabelFits(x-w,py,w,h,x,height-12,minTop,boxes)) continue;
  int n=ArraySize(boxes);
  if(ArrayResize(boxes,n+1)!=n+1) break;
  boxes[n].left=x-w;boxes[n].right=x;boxes[n].top=py;boxes[n].bottom=py+h;
  return item.price-delta*pixel;
 }
 return item.price;
}
void PaintDualCaptions(const MADualCaption &list[],const double pixel,const int height) {
 MALabelBox boxes[];
 if(_Period!=PERIOD_M1) ArrayCopy(boxes,labelBoxes);
 int minTop=HomeContentTop();
 for(int i=0;i<ArraySize(list);i++) {
  MADualCaption item=list[i];
  string id=prefix+(item.turn?"early.turn3.":"early.m3.")+IntegerToString((long)item.closed);
  double price=DualCaptionPrice(item,pixel,height,minTop,boxes);
  if(!ObjectCreate(0,id,OBJ_TEXT,0,item.closed,price)) continue;
  color ink=item.up?(LightChart()?C'0,105,73':clrLimeGreen):(LightChart()?C'171,36,56':clrTomato);
  if(item.turn) ink=LightChart()?C'58,86,151':C'150,190,245';
  ObjectSetInteger(0,id,OBJPROP_TIMEFRAMES,OBJ_ALL_PERIODS);
  ObjectSetInteger(0,id,OBJPROP_ANCHOR,item.up?ANCHOR_RIGHT_UPPER:ANCHOR_RIGHT_LOWER);
  ObjectSetInteger(0,id,OBJPROP_COLOR,ink);
  ObjectSetInteger(0,id,OBJPROP_FONTSIZE,item.turn?8:9);
  ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
  ObjectSetString(0,id,OBJPROP_FONT,item.turn?"Meiryo":"Segoe UI Semibold");
  string suffix=item.count>1?" ×"+IntegerToString(item.count):"";
  string tip=item.count>1?"同じ表示足内の同方向（最新の詳細）\n"+item.tip+"\n同じ足の他の確定時刻 broker"+item.others:item.tip;
  ObjectSetString(0,id,OBJPROP_TEXT,item.text+suffix);
  ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
 }
}
void PaintDualTurns(const double pixel,MADualCaption &list[]) {
 int n=ArraySize(dualSteps),shown=0;
 if(!ShowM3Structure||n!=ArraySize(dualM3)) return;
 for(int i=n-1;i>=0&&shown<MathMin(6,EarlyDisplayCount);i--) {
  MAM3Step s=dualSteps[i];
  if(s.change!=2||s.closed>dualClosed||s.closed>earlyProcessed||dualM3[i].time+180!=s.closed) continue;
  bool up=s.side>0;
  double anchor=up?dualM3[i].low:dualM3[i].high;
  // Leave room for recent M3 and M1 marks without consulting later bars.
  for(int k=i-1;k>=MathMax(0,i-2);k--) anchor=up?MathMin(anchor,dualM3[k].low):MathMax(anchor,dualM3[k].high);
  double pad=MathMax(5*_Point,(dualM3[i].high-dualM3[i].low)*.2)+pixel*(DualM1Markers()?39:23);
  DualCaptionAdd(list,s.closed,up?anchor-pad:anchor+pad,up,true,up?"M3 転換↑":"M3 転換↓",
   "M3 構造の転換（表示のみ・再構築） "+TimeToString(s.closed,TIME_DATE|TIME_MINUTES)+
   " broker\n確定終値 "+DoubleToString(s.price,_Digits)+" / 突破した高安 "+DoubleToString(s.broken,_Digits)+
   "\n当時の"+DualLevelText(s)+"\nBULL/BEAR初動とEXITは別判定。方向の転換だけでは通知しません。");
  shown++;
 }
}
// The time anchor is the M3 decision close. Never backpaint at its open.
// Use the source candle's full range, outside the smaller M1 triangles.
void PaintDualMarkers() {
 if(!earlyReady||!dualReady) return;
 int bar=ArraySize(dualM3)-1,shown=0;
 int height=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS,0);
 double span=ChartGetDouble(0,CHART_PRICE_MAX)-ChartGetDouble(0,CHART_PRICE_MIN);
 double pixel=height>0&&span>0?span/height:0;
 MADualCaption list[];
 for(int i=ArraySize(dualMain)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAEarlyEvent e=dualMain[i];
  if(e.type!=1||e.grade<EarlyMinimumDisplayRank||e.closed>dualClosed||e.closed>earlyProcessed||
     e.closed!=e.source+180||e.episode!=e.closed) continue;
  while(bar>=0&&dualM3[bar].time>e.source) bar--;
  if(bar<0) break;
  if(dualM3[bar].time!=e.source) continue;
  bool bull=e.side>0;
  double pad=MathMax(4*_Point,.20*e.atrBefore)+pixel*(DualM1Markers()?18:4);
  double price=bull?dualM3[bar].low-pad:dualM3[bar].high+pad;
  DualCaptionAdd(list,e.closed,price,bull,false,DualMarkerText(e),DualMarkerTip(i));
  shown++;
 }
 PaintDualTurns(pixel,list);
 PaintDualCaptions(list,pixel,height);
}
string DualStatusText() {
 string text="確定M3 通知"+(earlyNotify?MAEarlyGradeName(EarlyMinimumNoticeRank)+"以上":"OFF");
 if(!dualWritable||!earlyStoreOK) text+=" / 保存待ち・通知保留";
 if(!earlyReady||!dualReady) return text+" / "+(earlyReady?dualQuality:earlyQuality);
 text+=" / "+TimeToString(dualClosed,TIME_MINUTES)+" broker 雲"+EnvironmentArrow(dualCloud)+" EMA13/21"+EnvironmentArrow(dualAlignment)+DualStructureStatus();
 for(int i=ArraySize(dualMain)-1;i>=0;i--) {
  MAEarlyEvent e=dualMain[i];
  if(e.type!=1||e.grade<EarlyMinimumDisplayRank) continue;
  string state=DualTrackingText(i);
  return text+"\nM3 再構築 "+TimeToString(e.closed,TIME_MINUTES)+(e.side>0?" BULL ":" BEAR ")+MAEarlyGradeName(e.grade)+
    " "+MADualLabel(dualMainFacts[i].setup)+" / M3終値境界 "+DoubleToString(e.boundary,_Digits)+" / "+state;
 }
 return text+" / 表示ランク待ち";
}
string EarlyStatusText() {
 if(EarlyMode!=MA_EARLY_CLASSIC&&!DualM1Markers()) return DualStatusText();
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
 if(EarlyMode!=MA_EARLY_CLASSIC) return (EarlyMode==MA_EARLY_DUAL?"絞込・表示専用 ":"従来・表示専用 ")+header+"\n"+DualStatusText();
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
 string text=(EarlyMode!=MA_EARLY_CLASSIC?"M1 ":"")+(bull?"BULL ":"BEAR ")+MAEarlyGradeName(entry.grade)+" 撤退 "+level;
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
 string legend=EarlyMode==MA_EARLY_CLASSIC?"":"\n全時間足でM3 BULL / BEAR はM3の確定時刻に表示。";
 if(EarlyMode!=MA_EARLY_CLASSIC&&PeriodSeconds()>180) legend+="\n×件数は同じ足・同方向。ランクは最新。";
 if(EarlyMode!=MA_EARLY_CLASSIC&&ShowM3Structure) legend+="\n青のM3転換は方向のみ・通知なし。";
 if(DualM1Markers()) legend+="\nM1 緑▲ BULL / 赤▼ BEAR。逆行初動 "+(showCountertrendEarly?"表示中":"B/Cを省略中")+
  "（判定時のM5確定雲と当日VWAPの両方が逆向きの場合）。"+
  (EarlyMode==MA_EARLY_M3_KEEP&&CompactM1Cautions?"\n小点は障害が近い、または同方向の反復。M1表示専用。":"");
 ObjectSetString(0,prefix+"early",OBJPROP_TOOLTIP,EarlyStatusText()+legend);
 if(!showEarly) return;
 if(EarlyMode!=MA_EARLY_CLASSIC) PaintDualMarkers();
 if(EarlyMode==MA_EARLY_M3_ONLY) return;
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
  int caution=0;
  if(EarlyMode==MA_EARLY_M3_KEEP) {
   if(CompactM1Cautions) caution=MADualCaution(earlyEvents,mark.eventIndex);
   if(caution!=0) label="●";
   tip="従来M1表示専用"+(caution==1?" / 反対帯内または上位余地不足":caution==2?" / 同方向の反復":"")+
    " / 上位余地 "+(entry.spaceR>=0?DoubleToString(entry.spaceR,2)+"R":"不明")+"\n"+tip;
   if(!ranked) tip+=" / "+EarlyWaveProgress(mark);
  }
  if(EarlyMode==MA_EARLY_DUAL) {
   MADualEvidence info=dualFastFacts[mark.eventIndex];
   tip="M1表示専用 / "+MADualLabel(info.setup)+" / 確定M3雲 "+(info.m3Closed>0?EnvironmentArrow(info.cloud3):"未確認")+
     " / 上位余地 "+(entry.spaceR>=0?DoubleToString(entry.spaceR,2)+"R":"不明")+"\n"+tip;
   if(!ranked) tip+=" / "+EarlyWaveProgress(mark);
  }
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
  ObjectSetInteger(0,id,OBJPROP_FONTSIZE,caution!=0?6:ranked?9:8);
  ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
  ObjectSetString(0,id,OBJPROP_FONT,"Segoe UI Symbol");
  ObjectSetString(0,id,OBJPROP_TEXT,label);
  ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
  shown++;
 }
}

#endif
