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
string DualCaptionText(const MAEarlyEvent &e,const MADualEvidence &info) {
 string text=DualMarkerText(e)+DualContextTag(info);
 if(!ShowM3Details) return text;
 string kind=info.setup==5?"再":(info.setup==6||info.setup==2)?"反":info.setup==3?"押":"抜";
 return text+" "+kind+(MADualNearVWAP(e,info)?" V":"");
}
string DualNextText(const MAEarlyEvent &e) {
 int k=DualNextIndex(e);
 if(k<0) return dualClosed<e.closed+180?"次のM3確定待ち":"次のM3不明";
 double move=e.side*(dualM3[k].close-e.price);
 return "次のM3 "+TimeToString(e.closed+180,TIME_MINUTES)+" broker "+
  (move>0?"順行 ":move<0?"逆行 ":"同値 ")+DoubleToString(MathAbs(move),_Digits)+"（終値差）";
}
string DualMarkerTip(const int index) {
 MAEarlyEvent e=dualMain[index];
 MADualEvidence info=dualMainFacts[index];
 string detail=info.breakoutPriority?"\n帯反応も成立 / 境界はM3の直前8本＋判定足":"";
 if(info.counterReaction) detail+="\n確定M3雲とM5 EMAの両方に逆行。上位方向は別に確認";
 if(info.insideBand) detail+="\n反対帯内は参考情報。ランク・発報条件には不使用";
 string pair=info.setup==5?" / 2本 "+DoubleToString(info.pairMoveATR,2)+" ATR":"";
 if(info.drive) detail+="\n判定時は帯内でM3構造を突破 / 帯を除く次の障害 "+DoubleToString(info.nextObstacleATR,2)+" ATR / 参考";
 string vwap=info.vwap>0?(MADualNearVWAP(e,info)?"V 当日VWAP近接":"当日VWAP")+" "+DoubleToString(info.vwap,_Digits):"当日VWAP不明";
 return DualMarkerText(e)+DualContextTag(info,true)+" / "+MADualLabel(info.setup)+pair+detail+
  "\n確定 "+TimeToString(e.closed,TIME_DATE|TIME_MINUTES)+" broker / "+ChartBasis()+" "+DoubleToString(e.price,_Digits)+
  "\nM3終値境界 "+DoubleToString(e.boundary,_Digits)+(e.side>0?" 未満":" 超")+" / "+DualTrackingText(index)+
  "\n雲 "+EnvironmentArrow(info.cloud3)+" / M5 "+(e.m5Aligned?"一致":"不一致・不明")+" / 上位余地 "+(e.spaceR>=0?DoubleToString(e.spaceR,2)+"R":"不明")+
  "\n"+vwap+" / "+DualNextText(e)+
  "\n再構築 / "+(!earlyNotify?"通知OFF":e.grade<M3MinimumNoticeRank?"通知ランク未満":M3ReviewPopupsOnly&&info.reconsider!=e.side?"注目限定のため表示のみ":"通知対象ランク")+" / 実観測はAI保存で確認";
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
 bool up,turn,hold,warning,recovery;
 double price;
 string text,tip,others,tag;
};
void DualCaptionAdd(MADualCaption &list[],const datetime closed,const double price,const bool up,const bool turn,const string text,const string tip,const bool hold=false,const bool warning=false,const string tag="",const bool recovery=false) {
 int n=ArraySize(list);
 int shift=PeriodSeconds()>180?iBarShift(_Symbol,_Period,closed,false):-1;
 if(shift>=0) for(int j=n-1;j>=0;j--) {
  if(list[j].turn!=turn||list[j].hold!=hold||list[j].warning!=warning||list[j].recovery!=recovery||
     list[j].up!=up||list[j].shift!=shift||list[j].tag!=tag) continue;
  list[j].count++;
  list[j].others+="\n"+TimeToString(closed,TIME_DATE|TIME_MINUTES)+" "+text;
  return;
 }
 MADualCaption item;
 item.closed=closed;item.shift=shift;item.count=1;item.up=up;item.turn=turn;item.hold=hold;item.warning=warning;
 item.price=price;item.text=text;item.tip=tip;item.others="";item.tag=tag;item.recovery=recovery;
 if(ArrayResize(list,n+1)==n+1) list[n]=item;
}
// Keep a separate point at each confirmed close, even when a longer chart
// shares a caption. Reserve the point before moving any text out of the way.
void PaintDualTriangle(const MADualCaption &item,MALabelBox &boxes[]) {
 string id=prefix+"early.tri3."+IntegerToString((long)item.closed);
 if(!ObjectCreate(0,id,OBJ_TEXT,0,item.closed,item.price)) return;
 color ink=item.up?(LightChart()?C'0,105,73':clrLimeGreen):(LightChart()?C'171,36,56':clrTomato);
 ObjectSetInteger(0,id,OBJPROP_TIMEFRAMES,OBJ_ALL_PERIODS);
 ObjectSetInteger(0,id,OBJPROP_ANCHOR,item.up?ANCHOR_UPPER:ANCHOR_LOWER);
 ObjectSetInteger(0,id,OBJPROP_COLOR,ink);
 ObjectSetInteger(0,id,OBJPROP_FONTSIZE,11);
 ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
 ObjectSetString(0,id,OBJPROP_FONT,"Segoe UI Symbol");
 ObjectSetString(0,id,OBJPROP_TEXT,item.up?"▲":"▼");
 ObjectSetString(0,id,OBJPROP_TOOLTIP,item.tip);
 int x,y;
 if(!ChartTimePriceToXY(0,0,item.closed,item.price,x,y)) return;
 int n=ArraySize(boxes);
 if(ArrayResize(boxes,n+1)!=n+1) return;
 boxes[n].left=x-10;boxes[n].right=x+10;
 boxes[n].top=item.up?y:y-20;boxes[n].bottom=boxes[n].top+20;
}
// Offset only vertically. The chart scale is presentation data, never an
// input to the analysis. Leave M1 and the shared P/EXIT layout untouched.
double DualCaptionPrice(const MADualCaption &item,const double pixel,const int height,const int minTop,MALabelBox &boxes[]) {
 if(pixel<=0) return item.price;
 int x,y;
 if(!ChartTimePriceToXY(0,0,item.closed,item.price,x,y)) return item.price;
 int w=item.count>1?112:84,h=17;
 if(item.recovery) w+=20;
 else if(item.warning) w+=8;
 else if(ShowM3Details&&!item.turn&&!item.hold) w+=32;
 if(item.tag!="") w+=StringLen(item.tag)*12;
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
void PaintDualCaptions(const MADualCaption &list[],const double pixel,const int height,MALabelBox &boxes[]) {
 int minTop=HomeContentTop();
 for(int i=0;i<ArraySize(list);i++) {
  MADualCaption item=list[i];
  string id=prefix+(item.tag=="watch"?"early.watch3.":item.recovery?"early.r3.":item.warning?"early.warn3.":item.hold?"early.hold3.":item.turn?"early.turn3.":"early.m3.")+IntegerToString((long)item.closed);
  double price=DualCaptionPrice(item,pixel,height,minTop,boxes);
  if(!ObjectCreate(0,id,OBJ_TEXT,0,item.closed,price)) continue;
  color ink=item.up?(LightChart()?C'0,105,73':clrLimeGreen):(LightChart()?C'171,36,56':clrTomato);
  if(item.turn) ink=LightChart()?C'58,86,151':C'150,190,245';
  if(item.hold) ink=LightChart()?C'92,98,108':C'180,187,197';
  if(item.warning) ink=LightChart()?C'155,77,0':C'255,185,70';
  if(item.recovery) ink=LightChart()?C'105,49,164':C'212,163,255';
  ObjectSetInteger(0,id,OBJPROP_TIMEFRAMES,OBJ_ALL_PERIODS);
  ObjectSetInteger(0,id,OBJPROP_ANCHOR,item.up?ANCHOR_RIGHT_UPPER:ANCHOR_RIGHT_LOWER);
  ObjectSetInteger(0,id,OBJPROP_COLOR,ink);
  ObjectSetInteger(0,id,OBJPROP_FONTSIZE,item.turn||item.hold?8:9);
  ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
  ObjectSetString(0,id,OBJPROP_FONT,item.turn||item.hold||item.recovery||item.tag!=""||ShowM3Details?"Meiryo":"Segoe UI Semibold");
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
void PaintDualHolds(const double pixel,MADualCaption &list[]) {
 if(!ShowM3Holds) return;
 int bar=ArraySize(dualM3)-1,shown=0;
 for(int i=ArraySize(dualHolds)-1;i>=0&&shown<MathMin(6,EarlyDisplayCount);i--) {
  MAM3Hold h=dualHolds[i];
  if(h.closed>dualClosed||h.closed>earlyProcessed) continue;
  while(bar>=0&&dualM3[bar].time+180>h.closed) bar--;
  if(bar<0) break;
  if(dualM3[bar].time+180!=h.closed) continue;
  bool up=h.side>0;
  double pad=MathMax(5*_Point,.2*(dualM3[bar].high-dualM3[bar].low))+pixel*(DualM1Markers()?59:43);
  string tip="M3 再始動を見送り（再構築・ランクと通知なし）\n"+TimeToString(h.closed,TIME_DATE|TIME_MINUTES)+
   " broker / 終値 "+DoubleToString(h.price,_Digits)+"\nM3構造は同方向 / 2本 "+DoubleToString(h.pairMoveATR,2)+
   " ATR\n"+(h.inside?"上位の反対帯内":"上位の障害が近い")+" / 余地 "+DoubleToString(h.spaceR,2)+"R（0.75R未満）";
  DualCaptionAdd(list,h.closed,up?dualM3[bar].low-pad:dualM3[bar].high+pad,up,false,up?"M3 保留↑":"M3 保留↓",tip,true);
  shown++;
 }
}
// Independent warning history. Never consume a regular marker or use an entry boundary.
void PaintDualWarnings(const double pixel,MADualCaption &list[]) {
 if(!ShowM3Warnings||EarlyMinimumDisplayRank>2) return;
 int bar=ArraySize(dualM3)-1,shown=0;
 for(int i=ArraySize(dualWarnings)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAM3Warning w=dualWarnings[i];
  if(w.closed>dualClosed||w.closed>earlyProcessed) continue;
  while(bar>=0&&dualM3[bar].time+180>w.closed) bar--;
  if(bar<0) break;
  if(dualM3[bar].time+180!=w.closed) continue;
  bool up=w.side>0;
  double pad=MathMax(4*_Point,.2*w.atrBefore)+pixel*(DualM1Markers()?18:4);
  string label=M3WarningLabel(w.side);
  string tip=label+" / 反対帯内の方向警戒（再構築）\n確定 "+TimeToString(w.closed,TIME_DATE|TIME_MINUTES)+
   " broker / "+ChartBasis()+" "+DoubleToString(w.price,_Digits)+
   "\n当日VWAP "+DoubleToString(w.vwap,_Digits)+(up?" を上抜けた最初のM3終値でスイング高値を突破":" を下抜けた最初のM3終値でスイング安値を突破")+
   "\n実体 "+DoubleToString(w.bodyATR,2)+" ATR / 反対帯までの余地 0R"+
   "\n通常Aとは別の警戒表示です。エントリーやSLを示しません。";
  DualCaptionAdd(list,w.closed,up?dualM3[bar].low-pad:dualM3[bar].high+pad,up,false,label,tip,false,true);
  shown++;
 }
}
// Independent, unranked observations. The regular, warning and hold quotas stay intact.
void PaintDualRecoveries(const double pixel,MADualCaption &list[]) {
 if(!ShowM3Recovery) return;
 int bar=ArraySize(dualM3)-1,shown=0;
 for(int i=ArraySize(dualRecoveries)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAM3Recovery r=dualRecoveries[i];
  if(r.closed>dualClosed||r.closed>earlyProcessed||(r.side!=1&&r.side!=-1)) continue;
  while(bar>=0&&dualM3[bar].time+180>r.closed) bar--;
  if(bar<0) break;
  if(dualM3[bar].time+180!=r.closed) continue;
  bool up=r.side>0;
  double pad=MathMax(5*_Point,.2*(dualM3[bar].high-dualM3[bar].low))+pixel*(DualM1Markers()?18:4);
  string label=up?"M3 反転候補↑":"M3 反転候補↓";
  string tip=label+"（試験・ランクなし・再構築）\n確定 "+TimeToString(r.closed,TIME_DATE|TIME_MINUTES)+
   " broker / "+ChartBasis()+" "+DoubleToString(r.price,_Digits)+
   "\n直前9本で "+DoubleToString(MathAbs(r.priorMoveATR),2)+" ATR"+(up?" 下落":" 上昇")+
   " / 反転実体 "+DoubleToString(r.bodyATR,2)+" ATR"+
   "\n終値は"+(up?"高値":"安値")+"から値幅の "+DoubleToString((1-r.closePosition)*100,1)+"%"+
   "\nEMA13 "+DoubleToString(r.ema13,_Digits)+" と直前3本の"+(up?"高値 ":"安値 ")+
   DoubleToString(r.reference,_Digits)+(up?" を終値で上抜け":" を終値で下抜け")+
   "\n同方向は12分以上の間隔。先の帯・利幅は未判定。注文や撤回はありません。";
  DualCaptionAdd(list,r.closed,up?dualM3[bar].low-pad:dualM3[bar].high+pad,up,false,label,tip,false,false,"",true);
  shown++;
 }
}
// The time anchor is the M3 decision close. Never backpaint at its open.
// Use the source candle's full range, outside the smaller M1 triangles.
void PaintDualDecision(const int bar,const bool bull,const double atr,const double pixel,const string label,const string tip,const string tag,MADualCaption &list[],MALabelBox &boxes[]) {
 double pad=MathMax(4*_Point,.20*atr)+pixel*(DualM1Markers()?18:4);
 MADualCaption item;
 item.closed=dualM3[bar].time+180;item.up=bull;item.tip=tip;
 item.price=bull?dualM3[bar].low-pad:dualM3[bar].high+pad;
 PaintDualTriangle(item,boxes);
 double gap=pixel>0?23*pixel:pad;
 double price=bull?item.price-gap:item.price+gap;
 DualCaptionAdd(list,item.closed,price,bull,false,label,tip,false,false,tag);
}
// Validate both cutoffs and the actual source bar for the chart and its status.
int DualFocusBar(const MAM3FocusEvent &f,int bar) {
 if(f.closed<=0||f.closed>dualClosed||f.closed>earlyProcessed||
    (f.kind!=1&&f.kind!=2)||(f.side!=1&&f.side!=-1)) return -1;
 while(bar>=0&&dualM3[bar].time+180>f.closed) bar--;
 return bar>=0&&dualM3[bar].time+180==f.closed?bar:-1;
}
void PaintDualFocus(const double pixel,MADualCaption &list[],MALabelBox &boxes[]) {
 int bar=ArraySize(dualM3)-1,shown=0;
 for(int i=ArraySize(dualFocus)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAM3FocusEvent f=dualFocus[i];
  int source=DualFocusBar(f,bar);
  if(source<0) continue;
  bar=source;
  bool up=f.side>0;
  string kind=M3FocusLabel(f.kind);
  string tip="M3厳選 "+kind+(up?"↑":"↓")+"（再構築・ランクなし）\n確定 "+TimeToString(f.closed,TIME_DATE|TIME_MINUTES)+
   " broker / "+ChartBasis()+" "+DoubleToString(f.price,_Digits)+
   "\n直前レンジ"+(up?"上端 ":"下端 ")+DoubleToString(f.reference,_Digits)+
   " / 直近"+(up?"安値 ":"高値 ")+DoubleToString(f.extreme,_Digits)+
   "\n観察用。売買や保有継続の指示ではありません。";
  PaintDualDecision(bar,up,f.atrBefore,pixel,"M3 "+kind,tip,kind,list,boxes);
  shown++;
 }
}
void PaintDualMarkers() {
 if(!earlyReady||!dualReady) return;
 int bar=ArraySize(dualM3)-1,shown=0;
 int height=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS,0);
 double span=ChartGetDouble(0,CHART_PRICE_MAX)-ChartGetDouble(0,CHART_PRICE_MIN);
 double pixel=height>0&&span>0?span/height:0;
 MADualCaption list[];
 MALabelBox boxes[];
 ArrayCopy(boxes,labelBoxes);
 if(M3FocusActive()) {
  PaintDualFocus(pixel,list,boxes);
  PaintDualCaptions(list,pixel,height,boxes);
  return;
 }
 bool currentSignal=false;
 for(int i=ArraySize(dualMain)-1;i>=0&&shown<EarlyDisplayCount;i--) {
  MAEarlyEvent e=dualMain[i];
  if(e.type!=1||e.grade<EarlyMinimumDisplayRank||e.closed>dualClosed||e.closed>earlyProcessed||
     e.closed!=e.source+180||e.episode!=e.closed) continue;
  while(bar>=0&&dualM3[bar].time>e.source) bar--;
  if(bar<0) break;
  if(dualM3[bar].time!=e.source) continue;
  if(e.closed==dualClosed) currentSignal=true;
  PaintDualDecision(bar,e.side>0,e.atrBefore,pixel,DualCaptionText(e,dualMainFacts[i]),DualMarkerTip(i),DualContextTag(dualMainFacts[i]),list,boxes);
  shown++;
 }
 // Latest completed M3 only. A watch never uses a ranked marker slot.
 int w=ArraySize(dualWatch)-1;
 if(ShowM3Watch&&!currentSignal&&w>=0&&dualWatch[w].closed==dualClosed&&dualClosed<=earlyProcessed) {
  int bias=dualWatch[w].side;
  string label=dualWatch[w].kind==1?(bias>0?"売り失速":"買い失速"):(bias>0?"収束↑":bias<0?"収束↓":"収束");
  string tip="M3 "+label+" / 観察のみ・通知なし\n確定 "+TimeToString(dualClosed,TIME_DATE|TIME_MINUTES)+
   " broker / 8本 "+DoubleToString(dualWatch[w].low,_Digits)+"〜"+DoubleToString(dualWatch[w].high,_Digits)+
   (bias>0?"\n売り継続を再評価。買い転換は未確認":bias<0?"\n買い継続を再評価。売り転換は未確認":"\n方向未定。上限と下限を監視");
  double y=dualWatch[w].price+(bias>0?-1:1)*MathMax(5*_Point,pixel*46);
  DualCaptionAdd(list,dualClosed,y,bias>0,false,"M3 "+label,tip,true,false,"watch");
 }
 PaintDualWarnings(pixel,list);
 PaintDualTurns(pixel,list);
 PaintDualHolds(pixel,list);
 PaintDualRecoveries(pixel,list);
 PaintDualCaptions(list,pixel,height,boxes);
}
string DualStatusText() {
 bool focus=M3FocusActive();
 string text=focus?"M3厳選 通知"+(earlyNotify?"ON":"OFF")+"（"+(M3FocusBreakoutPopup?"反転・突破":"反転のみ")+" / ランク不使用）":
  "確定M3 通知"+(earlyNotify?MAEarlyGradeName(M3MinimumNoticeRank)+"以上":"OFF");
 if(M3ReviewPopupsOnly&&!focus) text+=" / 新規は注目のみ";
 if(!dualWritable||!earlyStoreOK) text+=" / 保存待ち・通知保留";
 if(!earlyReady||!dualReady) return text+" / "+(earlyReady?dualQuality:earlyQuality);
 if(focus) {
  for(int i=ArraySize(dualFocus)-1;i>=0;i--) {
   MAM3FocusEvent f=dualFocus[i];
   if(DualFocusBar(f,ArraySize(dualM3)-1)<0) continue;
   return text+"\n直近 "+M3FocusLabel(f.kind)+(f.side>0?"↑ ":"↓ ")+TimeToString(f.closed,TIME_DATE|TIME_MINUTES)+
    " broker "+DoubleToString(f.price,_Digits)+"（再構築）";
  }
  return text+" / 候補待ち";
 }
 text+=" / "+TimeToString(dualClosed,TIME_MINUTES)+" broker 雲"+EnvironmentArrow(dualCloud)+" EMA13/21"+EnvironmentArrow(dualAlignment)+DualStructureStatus();
 string warningStatus="";
 if(showEarly&&ShowM3Warnings&&EarlyMinimumDisplayRank<=2) {
  for(int i=ArraySize(dualWarnings)-1;i>=0;i--) {
   MAM3Warning w=dualWarnings[i];
   if(w.closed>dualClosed||w.closed>earlyProcessed) continue;
   warningStatus="\n直近の方向警戒 "+M3WarningLabel(w.side)+" "+TimeToString(w.closed,TIME_DATE|TIME_MINUTES)+
    " broker "+DoubleToString(w.price,_Digits)+" / 反対帯内";
   break;
  }
 }
 for(int i=ArraySize(dualMain)-1;i>=0;i--) {
  MAEarlyEvent e=dualMain[i];
  if(e.type!=1||e.grade<EarlyMinimumDisplayRank) continue;
  string state=DualTrackingText(i);
  return text+warningStatus+"\nM3 再構築 "+TimeToString(e.closed,TIME_MINUTES)+(e.side>0?" BULL ":" BEAR ")+MAEarlyGradeName(e.grade)+DualContextTag(dualMainFacts[i])+
    " "+MADualLabel(dualMainFacts[i].setup)+" / M3終値境界 "+DoubleToString(e.boundary,_Digits)+" / "+state+"\n"+DualNextText(e);
 }
 return text+" / 表示ランク待ち"+warningStatus;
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
 string legend="";
 if(M3FocusActive()) {
  legend="\nM3確定時の反転候補・初動突破のみ。緑▲ 上向き / 赤▼ 下向き。";
  if(PeriodSeconds()>180) legend+="\n×件数は同じ足・同方向・同種の候補。";
 } else if(EarlyMode!=MA_EARLY_CLASSIC) {
  legend="\n全時間足でM3の確定時刻に大きめの三角を表示。▲（緑）BULL / ▼（赤）BEAR。";
  if(PeriodSeconds()>180) legend+="\n×件数は同じ足・同方向。ランクは最新。";
  if(ShowM3Watch) legend+="\n灰の収束・失速は直近M3の予兆。方向確定や注文の合図ではありません。";
  if(ShowM3Structure) legend+="\n青のM3転換は方向のみ・通知なし。";
  if(ShowM3Details) legend+="\n反 反転 / 抜 突破 / 押 押し戻り / 再 再始動 / V 当日VWAP近接";
  if(ShowM3Holds) legend+="\n灰の保留は価格条件が未成立の再始動。通知なし。";
  if(ShowM3Warnings&&EarlyMinimumDisplayRank<=2) legend+="\n橙のA!はVWAPとスイングを突破した方向への警戒。通常Aとは別。";
  if(ShowM3Recovery&&showEarly) legend+="\n紫のM3反転候補は試験表示・ランクなし。先の帯と利幅は未判定。";
 }
 if(DualM1Markers()) legend+="\nM1 緑▲ BULL / 赤▼ BEAR。逆行初動 "+(showCountertrendEarly?"表示中":"B/Cを省略中")+
  "（判定時のM5確定雲と当日VWAPの両方が逆向きの場合）。"+
  (EarlyMode==MA_EARLY_M3_KEEP&&CompactM1Cautions?"\n小点は同方向の反復。M1表示専用。":"");
 bool blocked=earlyNotify&&(!earlyStoreOK||(EarlyMode!=MA_EARLY_CLASSIC&&!dualWritable));
 if(blocked) legend+="\n通知保留 "+(earlyLease==INVALID_HANDLE?"記録の排他権待ち。他の同銘柄インジと保存権限を確認してください。":"記録用ファイルを確認してください。");
 string title=EarlyMode==MA_EARLY_CLASSIC?"初動":DualM1Markers()?"M1＋M3":"初動M3";
 Button("early",blocked?title+" !":title,0,showEarly);
 if(settingsOpen) Button("earlyNotify",blocked?"通知保留":EarlyMode==MA_EARLY_CLASSIC?"初動通知":"M3通知",15,earlyNotify,blocked);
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
   tip="従来M1表示専用"+(caution==2?" / 同方向の反復":"")+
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
