#property copyright "Multi-Analyzer"
#property link "https://yuzora-yu.github.io/Multi-Analyzer/"
#property version "1.179"
#property description "Multi-Analyzer MT5 1.0.0-home.28-preview.1. Closed M3 alerts with optional GOLD reversal and breakout watch. No trading."
#property indicator_chart_window
#property indicator_buffers 33
#property indicator_plots 26
#property indicator_label1 "EMA20"
#property indicator_type1 DRAW_LINE
#property indicator_color1 clrDodgerBlue
#property indicator_label2 "EMA50"
#property indicator_type2 DRAW_LINE
#property indicator_color2 clrOrange
#property indicator_label3 "BB middle"
#property indicator_type3 DRAW_LINE
#property indicator_color3 clrSlateGray
#property indicator_label4 "BB upper"
#property indicator_type4 DRAW_LINE
#property indicator_color4 clrSlateGray
#property indicator_label5 "BB lower"
#property indicator_type5 DRAW_LINE
#property indicator_color5 clrSlateGray
#property indicator_type20 DRAW_FILLING
#property indicator_color20 C'209,237,224',C'248,220,223'
#property indicator_type21 DRAW_FILLING
#property indicator_color21 C'209,237,224',C'248,220,223'
#property indicator_type22 DRAW_FILLING
#property indicator_color22 C'209,237,224',C'248,220,223'
#property indicator_type23 DRAW_FILLING
#property indicator_color23 C'209,237,224',C'248,220,223'
#property indicator_type24 DRAW_FILLING
#property indicator_color24 C'209,237,224',C'248,220,223'
#property indicator_type25 DRAW_FILLING
#property indicator_color25 C'209,237,224',C'248,220,223'
#property indicator_type26 DRAW_FILLING
#property indicator_color26 C'209,237,224',C'248,220,223'
#include "MAFlowCore.mqh"
#include "MAHistoryCore.mqh"
#include "MAResponseCore.mqh"
#include "MAVisualCore.mqh"
#include "MAInstrumentCore.mqh"
#include "MABrokerCost.mqh"
#include "MAZoneImportance.mqh"
#include "MAPDisplayCore.mqh"
#include "MADayMapCore.mqh"
#include "MAMorningCore.mqh"
#include "MAEarlyCore.mqh"
#include "MAEarlyDualCore.mqh"
#include "MAHomeUiCore.mqh"
#include "MATurnCore.mqh"

input int HistoryBars=1000; // request 220..1500; price/SMC need60, EMA144 needs144, P still needs220
input bool InitialBands=true;
input bool InitialRetiredZones=true; // historical outlines, independently toggleable
input int RetiredZonesPerFrame=3; // 0..10 most recently retired zones per source timeframe
input bool InitialAllZoneFrames=false; // false: display timeframe and higher only
input bool InitialZoneLabels=true; // active callouts only; retired details remain in tooltips
input bool InitialBB=true;
input bool InitialRibbon=true;
input bool InitialCloud=true; // EMA5..144 fill, colored by the SAME ribbon as the Web chart
input bool InitialSignals=true;
input bool InitialPDisplayTrace=true; // second neutral P at the first render candle, not another signal
input int PDisplayTraceCount=20; // latest 1..40 recorded pairs; local ledger retains at most 256
input bool InitialMorningMap=true;
input bool InitialSessionProfile=true;
input bool InitialEarlySignals=true;
input bool InitialEarlyNotifications=true;
input bool EarlySound=true;
input int EarlyMinimumNoticeRank=2; // 従来M1のみの通知ランク 0=C 1=B 2=A 3=S
input int EarlyMinimumDisplayRank=1; // 0 includes C; default B keeps M5 charts readable
input int EarlyHistoryBars=7200; // separate M1 history; existing P history stays unchanged
input int EarlyDisplayCount=16;
input bool InitialDayMap=false; // compact previous-day map, separate from chart zone labels
input bool InitialDetails=false; // one information panel; starts closed unless explicitly requested
input MAVolumeMode VolumeBasis=MA_TICK_ACTIVITY; // tick counts are NOT exchange trade volume
input double AssumedRoundTripCostBps=7.0; // used only in legacy MA_FIXED_BPS mode
input MACostMode PCostMode=MA_BROKER_AUTO; // default: broker-recorded spread + commission rules; fixed bps is legacy only
input double MinimumNetRR=1.8;
input bool ManualBlackout=false; // no automatic economic calendar is available in this indicator
input bool ShowFrameDetails=false;
input string InstanceName="default";
input bool InitialEnvironment=false; // compact confirmed M5–D1 cloud and structure
input bool InitialWeakZones=false;
input bool InitialCountertrendEarly=false;
input MAEarlyMode EarlyMode=MA_EARLY_M3_KEEP; // 初動の表示足・通知足
input bool CompactM1Cautions=false; // 併記時にM1の同方向の反復を小点にする
input bool ShowM3Structure=true; // M3モードで方向転換を併記（通知なし）
input bool ShowM3Details=false; // M3の型を併記
input bool ShowM3Holds=false; // M3の価格条件未達の再始動を灰色で表示（通知なし）
input bool ShowM3Warnings=true; // 橙のM3 A! 反対帯内の方向警戒（通常Aとは別）
input bool NotifyM3Warnings=true; // 初動通知ON時にM3 A!を端末内で通知（S限定時を除く）
input bool ShowM3Recovery=false; // 試験・M3反転候補を表示（ランクなし）
input bool NotifyM3Recovery=false; // 試験・M3反転候補の端末内通知（初動通知ON、S限定時を除く）
input int M3MinimumNoticeRank=1; // 確定M3の通知ランク 1=B以上 2=A以上 3=Sのみ
input bool M3FocusOnly=false; // GOLD・M3モード限定：新規通知は厳選候補のみ（試験・ランク指定の対象外）
input bool M3FocusBreakoutPopup=true; // 厳選時は初動突破も通知（OFFで反転候補だけ通知、両方を表示）
input bool M3ReviewPopupsOnly=false; // 通常M3の新規ポップアップを買い注目・売り注目だけに絞る（表示は維持）
input bool ShowM3Watch=true; // 確定M3の収束・失速を表示（初動とは別・通知なし）
double e20[],e50[],bm[],bu[],bl[];
double r5[],r8[],r13[],r21[],r34[],r55[],r89[],r144[],exitBuy[],exitSell[],pBuy[],pSell[],turnBuy[],turnSell[];
double cloud0a[],cloud0b[],cloud1a[],cloud1b[],cloud2a[],cloud2b[],cloud3a[],cloud3b[],cloud4a[],cloud4b[],cloud5a[],cloud5b[],cloud6a[],cloud6b[];
MqlRates chartRates[],m15Rates[],hourRates[];
MAFlowRow chartFlow[],m15Flow[],hourFlow[];
string prefix,key;
bool showBands=true,showBB=true,showRibbon=true,showSignals=true,showDetails=false,chartAvailable=false;
bool showCloud=true,settingsOpen=false;
bool priceAlertOpen=false;
bool showEnvironment=false;
struct MAHomeEnvironmentRow {datetime closedAt;int cloud,structure;};
MAHomeEnvironmentRow environmentRows[5];
const ENUM_TIMEFRAMES environmentFrames[5]={PERIOD_M5,PERIOD_M15,PERIOD_H1,PERIOD_H4,PERIOD_D1};
bool showDayMap=false,dayMapReady=false;
datetime dayMapCutoff=0,dayMapPreviousStart=0;
double dayMapHigh=0,dayMapLow=0,dayMapMid=0;
string dayMapCoverage="";
MADayEntry dayMapEntries[];
bool showMorning=true,showSessionProfile=true,morningReady=false,homeLive=false;
datetime morningCutoff=0;
double morningAnchor=0;
string morningCoverage="",sessionProfileQuality="前日M5の同期待ち";
MADayEntry morningEntries[];
MAMorningProfile sessionProfile;
bool showEarly=true,earlyNotify=true;
bool showCountertrendEarly=false;
bool showRetired=true;
bool showAllZoneFrames=false,showZoneLabels=true,showWeakZones=false;
bool showPDisplayTrace=true,pDisplayDirty=false,pDisplayStoreOK=true,pDisplayStoreWritable=true,pDisplayNeedsPaint=false;
datetime pDisplayBaseline=0,pDisplayNextSave=0;
string pDisplayScope="",pDisplayFile="";
int pDisplayLease=INVALID_HANDLE;
MAPDisplayRecord pDisplayRecords[];
MALabelBox labelBoxes[];
struct MAExitGroup {int side,first,last,count;double firstPrice,atr;string times;};
int exitLabels=0,exitGroups=0;
string panelText="";
datetime lastM15=0,lastH1=0,lastH4=0,lastExec=0,lastMinute=0;
MAZone candidates[];
MAZone retiredCandidates[];
struct MAPriorityRecord {MAZone source;MAZonePriority importance;double activity,depth,rebound;bool matchedTime;};
MAPriorityRecord importanceRecords[];
string zonePathText="";
int zoneOffscreen=0;
double SameTimeActivity(const MqlRates &c[],const int index,const int seconds) {
 if(seconds>=86400||index<0||index>=ArraySize(c)||MAVolume(c[index],VolumeBasis)<=0) return EMPTY_VALUE;
 long time=(long)c[index].time;
 int day=(int)((time/86400+4)%7);
 bool weekend=day==0||day==6;
 double sample[];
 for(int i=index-1;i>=0&&ArraySize(sample)<20;i--) {
  long older=(long)c[i].time;
  if(older%86400!=time%86400) continue;
  int olderDay=(int)((older/86400+4)%7);
  if((olderDay==0||olderDay==6)!=weekend) continue;
  double volume=MAVolume(c[i],VolumeBasis);
  if(volume<=0) continue;
  int n=ArraySize(sample);ArrayResize(sample,n+1);sample[n]=volume;
 }
 int n=ArraySize(sample);
 if(n<5) return EMPTY_VALUE;
 ArraySort(sample);
 double median=n%2==1?sample[n/2]:(sample[n/2-1]+sample[n/2])*.5;
 return MAVolume(c[index],VolumeBasis)/median;
}
double ZonePenetration(const MAZone &z,const double candleLow,const double candleHigh) {
 double entered=z.side>0?z.high-candleLow:candleHigh-z.low;
 return MathMax(0,MathMin(1,entered/(z.high-z.low)));
}
bool ZoneTouched(const MAZone &z,const MqlRates &bar) {
 return bar.low<=z.high&&bar.high>=z.low;
}
void CacheFrameImportance(const MqlRates &c[],const MAZone &zones[]) {
 MAImportanceFact facts[];if(!MAImportancePrepare(c,VolumeBasis,facts)) return;
 int bars=ArraySize(c);double lows[],highs[],closes[],atr[];
 ArrayResize(lows,bars);ArrayResize(highs,bars);ArrayResize(closes,bars);MAATR(c,atr);
 for(int i=0;i<bars;i++) closes[i]=c[i].close;
 lows[bars-1]=c[bars-1].low;highs[bars-1]=c[bars-1].high;
 for(int i=bars-2;i>=0;i--) {lows[i]=MathMin(c[i].low,lows[i+1]);highs[i]=MathMax(c[i].high,highs[i+1]);}
 for(int i=0;i<ArraySize(zones);i++) {
  MAZone z=zones[i];if(!z.active) continue;
  MAPriorityRecord row;row.source=z;row.importance=MAImportanceEvaluate(c,facts,z);
  double matched=SameTimeActivity(c,z.kind==1?z.index-1:z.index,z.seconds);
  row.matchedTime=matched!=EMPTY_VALUE;
  row.activity=row.matchedTime?matched:row.importance.relativeVolume;
  row.depth=z.index+1<bars?ZonePenetration(z,lows[z.index+1],highs[z.index+1]):0;
  row.rebound=0;
  if(z.visits>0) {
   int touch=bars-1;
   while(touch>z.index&&!ZoneTouched(z,c[touch])) touch--;
   while(touch>z.index+1&&ZoneTouched(z,c[touch-1])) touch--;
   if(touch>z.index) row.rebound=MAHomeZoneRebound(z.side,z.side>0?z.high:z.low,atr[touch-1],closes,touch);
  }
  int n=ArraySize(importanceRecords);ArrayResize(importanceRecords,n+1);importanceRecords[n]=row;
 }
}
int ImportanceIndex(const MAZone &z) {
 for(int i=ArraySize(importanceRecords)-1;i>=0;i--) {
  MAZone original=importanceRecords[i].source;
  if(original.frame==z.frame&&original.formed==z.formed&&original.kind==z.kind&&original.side==z.side&&original.low==z.low&&original.high==z.high) return i;
 }
 return -1;
}
int retiredPainted=0;
string quality="履歴の同期を待っています";
MASession weeklySessions[];
MqlRates lastRawRates[];
int historySeedStart=0,historyCopied=0;
bool retryHistory=true;
int visibleBands=0;
string zoneDrawError="";
MqlCommission brokerCommissionRules[];
int brokerCommissionCount=-1,brokerCommissionError=0;
datetime brokerCommissionObservedAt=0;
ulong nextCommissionRead=0;
string brokerCommissionKey="";
MACostMemo costMemos[];
#include "MAExportStore.mqh"

void PruneCostMemos(const int seconds,const datetime oldest) {
 int write=0;
 for(int i=0;i<ArraySize(costMemos);i++) {
  if(costMemos[i].seconds==seconds&&costMemos[i].time<oldest) continue;
  if(write!=i) costMemos[write]=costMemos[i];write++;
 }
 ArrayResize(costMemos,write);
}

bool RefreshBrokerCommissions(const bool force=false) {
 if(PCostMode!=MA_BROKER_AUTO) return false;
 ulong now=GetTickCount64();if(!force&&now<nextCommissionRead) return false;
 int oldCount=brokerCommissionCount;string oldKey=brokerCommissionKey;
 ResetLastError();
 if(TerminalInfoInteger(TERMINAL_CONNECTED)) brokerCommissionCount=SymbolInfoCommissions(_Symbol,brokerCommissionRules);
 else {brokerCommissionCount=-1;ArrayResize(brokerCommissionRules,0);}
 brokerCommissionError=brokerCommissionCount<0?GetLastError():0;
 brokerCommissionObservedAt=TimeTradeServer();brokerCommissionKey=IntegerToString(brokerCommissionCount);
 for(int i=0;i<ArraySize(brokerCommissionRules);i++) {
  brokerCommissionKey+="|"+brokerCommissionRules[i].currency+":"+IntegerToString((int)brokerCommissionRules[i].mode_range)+":"+IntegerToString((int)brokerCommissionRules[i].mode_charge)+":"+IntegerToString((int)brokerCommissionRules[i].mode_entry)+":"+IntegerToString((int)brokerCommissionRules[i].mode_direction)+":"+IntegerToString((int)brokerCommissionRules[i].mode_profit);
  for(int j=0;j<ArraySize(brokerCommissionRules[i].tiers);j++) {
   MqlCommissionTier t=brokerCommissionRules[i].tiers[j];
   brokerCommissionKey+="/"+IntegerToString((int)t.mode)+":"+IntegerToString((int)t.volume_type)+":"+DoubleToString(t.value,12)+":"+DoubleToString(t.min_value,12)+":"+DoubleToString(t.max_value,12)+":"+DoubleToString(t.range_from,12)+":"+DoubleToString(t.range_to,12)+":"+t.currency;
  }
 }
 nextCommissionRead=now+(brokerCommissionCount<0?10000:60000);
 return oldCount!=brokerCommissionCount||oldKey!=brokerCommissionKey;
}
MACostRecord BrokerCost(const MqlRates &b,const int side,const bool live=false) {
 if(PCostMode==MA_FIXED_BPS) {MACostRecord fixed=MACostParts(b.close,b.close*AssumedRoundTripCostBps/10000,0,"MANUAL_FIXED_ROUND_TRIP_BPS");fixed.spreadPrice=EMPTY_VALUE;fixed.commissionPrice=EMPTY_VALUE;return fixed;}
 double spread=EMPTY_VALUE;
 if(live) {
  MqlTick t;
  if(SymbolInfoTick(_Symbol,t)&&TimeTradeServer()>=t.time&&TimeTradeServer()-t.time<120&&MASpreadBps(t.bid,t.ask)!=EMPTY_VALUE) spread=t.ask-t.bid;
 } else if(b.spread>0) spread=b.spread*_Point;
 MACostRecord cost=MABrokerRecord(b.close,spread,side,brokerCommissionCount,brokerCommissionRules,_Point,SymbolInfoDouble(_Symbol,SYMBOL_TRADE_CONTRACT_SIZE),SymbolInfoString(_Symbol,SYMBOL_CURRENCY_BASE),SymbolInfoString(_Symbol,SYMBOL_CURRENCY_PROFIT),MALinearProfitMode(SymbolInfoInteger(_Symbol,SYMBOL_TRADE_CALC_MODE)));
 cost.commissionObservedAt=brokerCommissionObservedAt;
 if(!MACostNumber(spread)) cost.reason=live?"現在のBid/Askが未取得・古いためP費用保留":"この確定足の記録spread未取得（0も不明扱い）";
 return cost;
}
MACostRecord SignalCost(const MqlRates &b,const int side,const int seconds,const bool latest) {
 int lo=0,hi=ArraySize(costMemos);
 while(lo<hi) {int mid=(lo+hi)/2;if(MACostMemoCompare(costMemos[mid],seconds,b.time,side)<0) lo=mid+1;else hi=mid;}
 bool found=lo<ArraySize(costMemos)&&MACostMemoCompare(costMemos[lo],seconds,b.time,side)==0;
 if(found&&costMemos[lo].close==b.close&&costMemos[lo].spread==b.spread&&costMemos[lo].point==_Point) return costMemos[lo].cost;
 MACostRecord cost=BrokerCost(b,side);
 datetime now=TimeTradeServer(),closed=b.time+seconds;
 if(!aiAutomaticWrite&&PCostMode==MA_BROKER_AUTO&&latest&&now>=closed&&now-closed<=120) {
  MACostRecord quote=BrokerCost(b,side,true);
  if(!quote.ready) return quote;
  // Capture the first observed quote after close; never resample this bar later.
  double spread=MACostNumber(cost.spreadPrice)?MathMax(cost.spreadPrice,quote.spreadPrice):quote.spreadPrice;
  cost=MACostParts(b.close,spread,quote.commissionPrice,"FIRST_SEEN_QUOTE_MAX_RECORDED_SPREAD");
  cost.commissionObservedAt=brokerCommissionObservedAt;cost.observedAt=now;
 }
 if(!cost.ready||aiAutomaticWrite) return cost;
 if(!found) {
  int n=ArraySize(costMemos);if(n>=24000) return cost;
  ArrayResize(costMemos,n+1);for(int i=n;i>lo;i--) costMemos[i]=costMemos[i-1];
 }
 MACostMemo memo;ZeroMemory(memo);memo.time=b.time;memo.seconds=seconds;memo.side=side;
 memo.close=b.close;memo.spread=b.spread;memo.point=_Point;memo.cost=cost;costMemos[lo]=memo;
 return cost;
}
MAPlan CostedPlan(const MqlRates &b,const MAFlowRow &r,const int seconds,const int bars,const bool blocked,MACostRecord &cost,const bool latest=false) {
 cost=SignalCost(b,r.direction,seconds,latest);
 MAPlan plan=MAMakePlan(b,r,seconds,bars,cost.ready?cost.bps:0,MinimumNetRR,blocked||!cost.ready,MAPlanDigits(_Digits));
 if(!cost.ready) {plan.totalCost=EMPTY_VALUE;plan.costRiskRatio=EMPTY_VALUE;plan.netRR=EMPTY_VALUE;plan.costOK=false;plan.pCandidate=false;}
 return plan;
}

double ChartQuote(const MqlTick &tick) {
 return SymbolInfoInteger(_Symbol,SYMBOL_CHART_MODE)==SYMBOL_CHART_MODE_LAST?tick.last:tick.bid;
}
string ChartBasis() {return SymbolInfoInteger(_Symbol,SYMBOL_CHART_MODE)==SYMBOL_CHART_MODE_LAST?"LAST":"BID";}
string LiveCostSummary() {
 if(PCostMode==MA_FIXED_BPS) return "P費用: 手動固定 "+DoubleToString(AssumedRoundTripCostBps,2)+"bps（旧方式）";
 int j=ArraySize(m15Rates)-1;if(j<0||j>=ArraySize(m15Flow)) return "P費用: 自動 / M15履歴待ち";
 MACostRecord cost=BrokerCost(m15Rates[j],m15Flow[j].direction,true);
 if(!cost.ready) return "P費用: 自動 / "+cost.reason+" / API error "+IntegerToString(brokerCommissionError);
 MAPlan now=MAMakePlan(m15Rates[j],m15Flow[j],900,j+1,cost.bps,MinimumNetRR,false,MAPlanDigits(_Digits));
 return "P費用 自動: 現在spread "+DoubleToString(cost.spreadPrice/_Point,1)+"pt + 手数料換算 "+DoubleToString(cost.commissionPrice,_Digits)+" = "+DoubleToString(cost.bps,2)+"bps\n元M15プランの現在費用条件 "+(now.costOK?"OK":"未達")+" / 将来の滑り・持越し未算入";
}
datetime witnessFrom[],witnessTo[];
int nativeGapChecks=0;

int NativeGapWitness(const datetime from,const datetime to,const int seconds) {
 for(int k=0;k<ArraySize(witnessFrom);k++) if(witnessFrom[k]==from&&witnessTo[k]==to) return 1;
 ENUM_TIMEFRAMES lower=seconds<=14400?PERIOD_M1:seconds<=86400?PERIOD_H1:PERIOD_D1;
 if(PeriodSeconds(lower)>=seconds) return 0;
 if(aiAutomaticWrite) {
  datetime first=(datetime)SeriesInfoInteger(_Symbol,lower,SERIES_FIRSTDATE);
  if(!SeriesInfoInteger(_Symbol,lower,SERIES_SYNCHRONIZED)||first<=0||first>from-seconds) return 0;
 }
 MqlRates w[];ArraySetAsSeries(w,false);ResetLastError();
 int copied=CopyRates(_Symbol,lower,(datetime)(from-seconds),(datetime)(to+seconds-1),w);
 if(copied<=0 || !SeriesInfoInteger(_Symbol,lower,SERIES_SYNCHRONIZED)) return 0;
 int status=MAHistoryWitnessStatus(w,from,to,seconds);
 if(status==1&&!aiAutomaticWrite) {
  int n=ArraySize(witnessFrom);if(n>=256) {ArrayResize(witnessFrom,0);ArrayResize(witnessTo,0);n=0;}
  ArrayResize(witnessFrom,n+1);ArrayResize(witnessTo,n+1);witnessFrom[n]=from;witnessTo[n]=to;
 }
 return status;
}
int NativeHistoryStart(const MqlRates &rates[],const int seconds) {
 int start=0;nativeGapChecks=0;
 for(int i=1;i<ArraySize(rates);i++) {
  if(rates[i].time-rates[i-1].time<seconds) return -1;
  datetime from=rates[i-1].time+seconds,to=rates[i].time;
  if(to<=from || !MAHistorySessionOverlap(from,to,weeklySessions)) continue;
  // Today's weekly trading hours cannot establish a historical quote calendar.
  // Reconcile disputed gaps against the terminal's actual lower-timeframe bars.
  if(NativeGapWitness(from,to,seconds)==1) nativeGapChecks++;
  else start=i; // unknown or contradictory gaps still require a fresh suffix
 }
 return start;
}

string FrameName(ENUM_TIMEFRAMES tf) {
 if(tf==PERIOD_M1) return "M1"; if(tf==PERIOD_M5) return "M5";
 if(tf==PERIOD_M15) return "M15"; if(tf==PERIOD_H1) return "H1";
 if(tf==PERIOD_H4) return "H4"; if(tf==PERIOD_D1) return "D1";return StringSubstr(EnumToString(tf),7);
}
bool LightChart() {
 long bg=ChartGetInteger(0,CHART_COLOR_BACKGROUND);
 return (bg&255)+((bg>>8)&255)+((bg>>16)&255)>384;
}
color ExitColor() {return LightChart()?C'58,78,118':C'155,190,235';}
color BuyColor() {return LightChart()?C'0,103,92':clrAqua;}
color SellColor() {return LightChart()?C'155,56,29':clrOrange;}
int ControlColumns() {return MAHomeColumns((int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS));}
int EnvironmentTop() {return MAHomePanelTop((int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS),settingsOpen);}
int PriceAlertTop() {return EnvironmentTop()+(showEnvironment?MAHomeEnvironmentHeight(ControlColumns()):0);}
int PanelTop() {return PriceAlertTop()+(priceAlertOpen?88:0)+ExportPanelHeight();}
int HomeContentTop() {return PanelTop();}
void ApplyPalette() {
 color light[]={C'19,85,166',C'166,79,0',C'91,107,126',C'91,107,126',C'91,107,126',
  C'0,108,128',C'0,106,161',C'19,85,166',C'46,69,157',C'102,58,151',C'141,46,134',C'164,80,0',C'174,49,28',
  C'138,87,0',C'138,87,0',C'0,103,60',C'170,42,42',C'0,105,113',C'160,31,102'};
 color dark[]={clrDodgerBlue,clrOrange,clrSlateGray,clrSlateGray,clrSlateGray,
  clrCyan,clrDeepSkyBlue,clrDodgerBlue,clrRoyalBlue,clrMediumPurple,clrViolet,clrOrange,clrOrangeRed,
  clrGold,clrGold,clrLimeGreen,clrTomato,clrAqua,clrDeepPink};
 for(int i=0;i<19;i++) PlotIndexSetInteger(i,PLOT_LINE_COLOR,LightChart()?light[i]:dark[i]);
 PlotIndexSetInteger(13,PLOT_LINE_COLOR,ExitColor());PlotIndexSetInteger(14,PLOT_LINE_COLOR,ExitColor());
 for(int i=19;i<26;i++) {
  // Reserve both DRAW_FILLING colors before assigning the downward color.
  PlotIndexSetInteger(i,PLOT_COLOR_INDEXES,2);
  PlotIndexSetInteger(i,PLOT_LINE_COLOR,0,LightChart()?C'209,237,224':C'24,67,53');
  PlotIndexSetInteger(i,PLOT_LINE_COLOR,1,LightChart()?C'248,220,223':C'80,34,46');
 }
}
void Button(const string name,const string text,const int slot,const bool on,const bool action=false) {
 string id=prefix+name;
 if(ObjectFind(0,id)<0) ObjectCreate(0,id,OBJ_BUTTON,0,0,0);
 int columns=ControlColumns();
 ObjectSetInteger(0,id,OBJPROP_XDISTANCE,12+(slot%columns)*100);ObjectSetInteger(0,id,OBJPROP_YDISTANCE,22+(slot/columns)*30);
 ObjectSetInteger(0,id,OBJPROP_XSIZE,96);ObjectSetInteger(0,id,OBJPROP_YSIZE,26);
 ObjectSetInteger(0,id,OBJPROP_CORNER,CORNER_LEFT_UPPER);
 ObjectSetInteger(0,id,OBJPROP_COLOR,LightChart()?(on?C'19,64,114':C'71,85,105'):(on?clrGold:clrSilver));
 ObjectSetInteger(0,id,OBJPROP_BGCOLOR,LightChart()?(on?C'225,237,250':C'245,247,250'):clrBlack);
 ObjectSetInteger(0,id,OBJPROP_BORDER_COLOR,LightChart()?C'148,163,184':clrSlateGray);ObjectSetInteger(0,id,OBJPROP_STATE,false);
 ObjectSetInteger(0,id,OBJPROP_ZORDER,10000);ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
 ObjectSetInteger(0,id,OBJPROP_FONTSIZE,9);ObjectSetString(0,id,OBJPROP_FONT,"Meiryo");
 ObjectSetString(0,id,OBJPROP_TEXT,text+(action?"":on?" ON":" OFF"));
}
#include "MAPriceAlert.mqh"
#include "MAExportPanel.mqh"
void Controls() {
 // Secondary controls stay hidden while display settings are collapsed.
 string hidden[]={"bb","ribbon","cloud","retired","frameScope","bandText","pDisplay","sessionVP","earlyNotify","earlyTest","environment","weakZones","counterEarly","morning","dayMap"};
 for(int i=0;i<ArraySize(hidden);i++) ObjectDelete(0,prefix+hidden[i]);
 Button("early",EarlyMode==MA_EARLY_CLASSIC?"初動":DualM1Markers()?"M1＋M3":"初動M3",0,showEarly);Button("signals","P/EXIT",1,showSignals);Button("toggle","反転帯",2,showBands);
 Button("details","情報",3,showDetails);Button("settings",settingsOpen?"表示設定 −":"表示設定 ＋",4,settingsOpen,true);Button("export","AI保存",5,true,true);
 Button("priceAlert","価格通知",6,priceAlertLevel!=0);
 if(settingsOpen) {
  Button("bb","BB",7,showBB);Button("ribbon","リボン",8,showRibbon);Button("cloud","雲",9,showCloud);
  Button("retired","解消帯",10,showRetired);Button("frameScope","下位足",11,showAllZoneFrames);Button("bandText","帯文字",12,showZoneLabels);
  Button("pDisplay","P表示足",13,showPDisplayTrace);Button("sessionVP","前日VP",14,showSessionProfile);
  Button("earlyNotify",EarlyMode==MA_EARLY_CLASSIC?"初動通知":"M3通知",15,earlyNotify);Button("earlyTest","通知試験",16,false,true);
  Button("environment","上位足",17,showEnvironment);
  Button("weakZones","D帯",18,showWeakZones);
  Button("counterEarly","逆行初動",19,showCountertrendEarly);
  ObjectSetString(0,prefix+"counterEarly",OBJPROP_TOOLTIP,"M5確定雲と当日VWAPの両方に逆らうB/Cの表示。初期OFF。");
  ObjectSetString(0,prefix+"weakZones",OBJPROP_TOOLTIP,"ON: 形成ランクDも表示候補に追加。通常はC〜S。");
  ObjectSetString(0,prefix+"environment",OBJPROP_TOOLTIP,"M5・M15・H1・H4・D1の確定した雲と高安構造をチャート上部に表示。");
  ObjectSetString(0,prefix+"sessionVP",OBJPROP_TOOLTIP,"前日D1区間のM5を按分した固定分布。情報OFFでも表示。実注文数量ではありません。");
  ObjectSetString(0,prefix+"pDisplay",OBJPROP_TOOLTIP,"元Pと初回描画処理時の足を接続。別サインではなく、未記録の過去時刻は推定しません。");
  ObjectSetString(0,prefix+"frameScope",OBJPROP_TOOLTIP,"OFF:表示足以上の帯 / ON:下位足も表示。判定・AI保存は不変。");
  ObjectSetString(0,prefix+"bandText",OBJPROP_TOOLTIP,"帯の説明文字だけを切替。矩形・解消履歴・ツールチップは保持。");
  ObjectSetString(0,prefix+"earlyNotify",OBJPROP_TOOLTIP,M3FocusActive()?"GOLDの確定M3厳選（試験・ランク不問）。新規は"+(M3FocusBreakoutPopup?"反転候補と初動突破":"反転候補のみ")+"。以前に通知した通常M3の撤回は継続。":
   EarlyMode!=MA_EARLY_CLASSIC?"確定M3の"+MAEarlyGradeName(M3MinimumNoticeRank)+"以上"+(M3ReviewPopupsOnly?"（新規は買い注目・売り注目のみ）":"")+"をMT5内にポップアップ。M1は表示のみ。":"従来M1の端末内通知を切替。初動表示とは独立。");
 }
 ObjectSetString(0,prefix+"details",OBJPROP_TOOLTIP,"朝ゾーン・前日地図・初動状態・判定詳細をまとめて開閉。初期OFF。サインの計算とAI保存は継続。");
 ObjectSetString(0,prefix+"settings",OBJPROP_TOOLTIP,"BB・リボン・雲・上位足・帯の表示範囲・前日VP・初動通知・AI保存設定を開閉。");
 PaintPriceAlert();PaintExportPanel();
}
void RememberEnvironment(const int index,const MAFlowRow &flow[]) {
 if(!showEnvironment || ArraySize(flow)==0) return;
 MAFlowRow last=flow[ArraySize(flow)-1];
 if(!last.ready) return;
 environmentRows[index].closedAt=last.time+PeriodSeconds(environmentFrames[index]);
 environmentRows[index].cloud=last.ribbon;
 environmentRows[index].structure=last.structure;
}
string EnvironmentArrow(const int direction) {
 return direction>0?"↑":direction<0?"↓":"－";
}
void EnvironmentLabel(const int slot,const string text,const color ink,const string tip) {
 string id=prefix+"env."+IntegerToString(slot);
 if(ObjectFind(0,id)<0 && !ObjectCreate(0,id,OBJ_LABEL,0,0,0)) return;
 int columns=ControlColumns();
 ObjectSetInteger(0,id,OBJPROP_CORNER,CORNER_LEFT_UPPER);
 ObjectSetInteger(0,id,OBJPROP_ANCHOR,ANCHOR_LEFT_UPPER);
 ObjectSetInteger(0,id,OBJPROP_XDISTANCE,16+(slot%columns)*100);
 ObjectSetInteger(0,id,OBJPROP_YDISTANCE,EnvironmentTop()+18*(int)MathFloor((double)slot/columns));
 ObjectSetInteger(0,id,OBJPROP_COLOR,ink);
 ObjectSetInteger(0,id,OBJPROP_FONTSIZE,9);
 ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
 ObjectSetInteger(0,id,OBJPROP_HIDDEN,true);
 ObjectSetString(0,id,OBJPROP_FONT,"Meiryo");
 ObjectSetString(0,id,OBJPROP_TEXT,text);
 ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
}
void PaintEnvironment() {
 if(!showEnvironment) {ObjectsDeleteAll(0,prefix+"env.");return;}
 color neutral=LightChart()?C'30,41,59':clrGainsboro;
 EnvironmentLabel(0,"雲 / 構造",neutral,"左: EMAリボンの向き（EMA5とEMA144） / 右: 確定した高値と安値の切上げ・切下げ。－は方向なし、？は未更新または履歴不足。");
 for(int i=0;i<ArraySize(environmentFrames);i++) {
  string frame=FrameName(environmentFrames[i]);
  bool ready=homeLive && environmentRows[i].closedAt>0;
  if(!ready) {
   EnvironmentLabel(i+1,frame+" ? / ?",neutral,homeLive?"同期または確定履歴待ち":"休場・未接続・価格更新待ち");
   continue;
  }
  int cloud=environmentRows[i].cloud,structure=environmentRows[i].structure;
  color ink=cloud==structure?(cloud>0?BuyColor():cloud<0?SellColor():neutral):neutral;
  string value=frame+" "+EnvironmentArrow(cloud)+" / "+EnvironmentArrow(structure);
  EnvironmentLabel(i+1,value,ink,value+" | 確定 "+TimeToString(environmentRows[i].closedAt,TIME_DATE|TIME_MINUTES)+" broker");
 }
}
void Panel(const string text) {
 panelText=text;PaintEnvironment();ObjectsDeleteAll(0,prefix+"panel");if(!showDetails) return;
 string display=EarlyStatusText();
 if(showBands&&homeLive&&StringLen(zonePathText)>0) display+="\n"+zonePathText;
 if(showMorning) display+="\n"+MorningText();
 if(showDayMap) display+=(StringLen(display)>0?"\n":"")+DayMapText();
 if(showDetails) display+=(StringLen(display)>0?"\n":"")+text;
 StringReplace(display,"{LIVE_COST}",LiveCostSummary());
 string source[];int count=StringSplit(display,'\n',source);string lines[];int n=0;
 int width=(int)MathMax(100,ChartGetInteger(0,CHART_WIDTH_IN_PIXELS)-40);
 for(int i=0;i<count;i++) {
  string line="";int used=0;
  for(int j=0;j<StringLen(source[i]);j++) {
   int pixels=StringGetCharacter(source[i],j)>255?12:7;
   if(used+pixels>width && StringLen(line)>0) {ArrayResize(lines,n+1);lines[n++]=line;line="";used=0;}
   line+=StringSubstr(source[i],j,1);used+=pixels;
  }
  ArrayResize(lines,n+1);lines[n++]=line;
 }
 int top=PanelTop();string box=prefix+"panel.background";ObjectCreate(0,box,OBJ_RECTANGLE_LABEL,0,0,0);
 ObjectSetInteger(0,box,OBJPROP_XDISTANCE,8);ObjectSetInteger(0,box,OBJPROP_YDISTANCE,top-4);
 ObjectSetInteger(0,box,OBJPROP_XSIZE,width+16);ObjectSetInteger(0,box,OBJPROP_YSIZE,n*17+8);
 ObjectSetInteger(0,box,OBJPROP_BGCOLOR,LightChart()?C'248,250,252':C'20,28,38');
 ObjectSetInteger(0,box,OBJPROP_BORDER_COLOR,LightChart()?C'203,213,225':clrSlateGray);
 ObjectSetInteger(0,box,OBJPROP_BACK,false);ObjectSetInteger(0,box,OBJPROP_SELECTABLE,false);
 for(int i=0;i<n;i++) {
  string id=prefix+"panel"+IntegerToString(i);ObjectCreate(0,id,OBJ_LABEL,0,0,0);
  ObjectSetInteger(0,id,OBJPROP_XDISTANCE,16); ObjectSetInteger(0,id,OBJPROP_YDISTANCE,top+i*17);
  ObjectSetInteger(0,id,OBJPROP_COLOR,LightChart()?C'30,41,59':clrGainsboro); ObjectSetInteger(0,id,OBJPROP_FONTSIZE,9);
  ObjectSetString(0,id,OBJPROP_FONT,"Meiryo"); ObjectSetString(0,id,OBJPROP_TEXT,lines[i]);
 }
}
bool ReadSessions() {
 ArrayResize(weeklySessions,0);
 for(int day=0;day<7;day++) for(uint n=0;n<16;n++) {
  datetime from,to;
  if(!SymbolInfoSessionTrade(_Symbol,(ENUM_DAY_OF_WEEK)day,n,from,to)) break;
  MAAppendSession(weeklySessions,day,from,to);
 }
 return ArraySize(weeklySessions)>0;
}
bool SessionOpen(const datetime t) {return MAHistorySessionOverlap(t,t+1,weeklySessions);}
// Auto saves only request already synchronized series and cap requests to
// closed bars present on this terminal. No history backfill loop.
int AiCachedBars(const ENUM_TIMEFRAMES tf,const int requested) {
 if(!SeriesInfoInteger(_Symbol,tf,SERIES_SYNCHRONIZED)) return 0;
 long available=SeriesInfoInteger(_Symbol,tf,SERIES_BARS_COUNT);
 if(available<=1) return 0;
 return (int)MathMin(available-1,requested);
}
bool FrameRates(ENUM_TIMEFRAMES tf,MqlRates &rates[],const int count,const int minimum=60) {
 quality="OK";historySeedStart=0;historyCopied=0;ArrayResize(lastRawRates,0);
 ArraySetAsSeries(rates,false);
 ResetLastError();
 int want=aiAutomaticWrite?AiCachedBars(tf,count):count;
 if(want<minimum) {quality="自動保存・同期済み履歴待ち";return false;}
 int n=CopyRates(_Symbol,tf,1,want,rates); // bar0 is NEVER a confirmed analysis input
 int copyError=GetLastError();historyCopied=MathMax(0,n);ArrayCopy(lastRawRates,rates);
 if(n<=0) {quality="取得待ち / CopyRates error "+IntegerToString(copyError);return false;}
 if(n<minimum) {quality="取得済 "+IntegerToString(n)+"本 / 価格計算に必要 "+IntegerToString(minimum)+"本";return false;}
 if(!SeriesInfoInteger(_Symbol,tf,SERIES_SYNCHRONIZED)) {quality="取得済 "+IntegerToString(n)+"本 / 同期確認中";return false;}
 if(!MAValid(rates)) {quality="取得済 / OHLC・時系列不整合";return false;}
 int seconds=PeriodSeconds(tf);if(!aiAutomaticWrite) PruneCostMemos(seconds,rates[0].time); datetime now=TimeCurrent();
 if(rates[n-1].time+seconds>now) {quality="取得済 / 足終了時刻が業者時計より未来";return false;}
 if(tf==PERIOD_M15 && now-rates[n-1].time-seconds>1200) {quality="取得済 / M15更新遅延";return false;}
 if(ArraySize(weeklySessions)==0) {quality="取得済 / 業者セッション未取得";return false;}
 historySeedStart=NativeHistoryStart(rates,seconds);
 if(historySeedStart<0) {historySeedStart=0;quality="取得済 / 足時刻の重複・重なり";return false;}
 if(historySeedStart>0) {
  int usable=n-historySeedStart;
  quality="空白後から再構築 "+IntegerToString(usable)+"/"+IntegerToString(n)+"本 / 起点 "+TimeToString(rates[historySeedStart].time,TIME_DATE|TIME_MINUTES);
  if(usable<minimum) {quality+=" / 必要 "+IntegerToString(minimum)+"本";return false;}
  // Do not infer historical holidays, ignore the gap, or fabricate replacement candles.
  MqlRates suffix[];ArrayCopy(suffix,rates,0,historySeedStart,usable);ArraySwap(rates,suffix);
 }
 if(nativeGapChecks>0) quality+=(quality=="OK"?" / ":" / ")+"下位の業者足と空白照合 "+IntegerToString(nativeGapChecks)+"件（休場理由未確認）";
 if(ArraySize(rates)<220) quality+=" / P準備に220本必要";
 return true;
}
bool DayMapPrefix(const ENUM_TIMEFRAMES tf,const datetime cutoff,MqlRates &c[]) {
 MqlRates raw[];ArraySetAsSeries(raw,false);int count=CopyRates(_Symbol,tf,cutoff-1,MA_DAY_MAP_HISTORY+1,raw);
 if(count<=0||!SeriesInfoInteger(_Symbol,tf,SERIES_SYNCHRONIZED)||!MAValid(raw)) return false;
 int seconds=PeriodSeconds(tf),closed=0;while(closed<count&&raw[closed].time+seconds<=cutoff) closed++;
 if(closed<MA_DAY_MAP_HISTORY) return false;
 ArrayCopy(c,raw,0,closed-MA_DAY_MAP_HISTORY,MA_DAY_MAP_HISTORY);
 return NativeHistoryStart(c,seconds)==0;
}
void RefreshDayMap() {
 datetime cutoff=iTime(_Symbol,PERIOD_D1,0);if(cutoff<=0||cutoff>TimeCurrent()) {dayMapReady=false;return;}
 if(cutoff!=dayMapCutoff||!dayMapReady) {
  dayMapCutoff=cutoff;dayMapReady=false;ArrayResize(dayMapEntries,0);dayMapCoverage="";
  MqlRates previous[];ArraySetAsSeries(previous,false);
  if(CopyRates(_Symbol,PERIOD_D1,1,1,previous)!=1||!SeriesInfoInteger(_Symbol,PERIOD_D1,SERIES_SYNCHRONIZED)||!MADayBarValid(previous[0])||previous[0].time>=cutoff) return;
  dayMapPreviousStart=previous[0].time;dayMapHigh=previous[0].high;dayMapLow=previous[0].low;dayMapMid=(dayMapHigh+dayMapLow)/2;
  MADayEntry all[];ENUM_TIMEFRAMES frames[]={PERIOD_M5,PERIOD_M15,PERIOD_H1,PERIOD_H4};
  for(int f=0;f<4;f++) {MqlRates c[];bool ready=DayMapPrefix(frames[f],cutoff,c);
   dayMapCoverage+=(f>0?" / ":"")+FrameName(frames[f])+(ready?" OK":" 不足");
   if(ready) MADayCollect(c,cutoff,PeriodSeconds(frames[f]),FrameName(frames[f]),dayMapMid,dayMapHigh-dayMapLow,VolumeBasis,all);
  }
  MADaySelect(all,dayMapEntries);dayMapReady=true;
 }
 for(int i=0;i<ArraySize(dayMapEntries);i++) {
  MqlRates c[];ArraySetAsSeries(c,false);int sec=dayMapEntries[i].zone.seconds;
  int copied=CopyRates(_Symbol,(ENUM_TIMEFRAMES)(sec==300?PERIOD_M5:sec==900?PERIOD_M15:sec==3600?PERIOD_H1:PERIOD_H4),cutoff-sec,TimeCurrent(),c);
  if(copied<=0) {dayMapEntries[i].status=3;continue;}
  MADayObserve(dayMapEntries[i],c,cutoff,TimeCurrent(),weeklySessions);
 }
}
string DayMapText() {
 if(!dayMapReady) return "前日地図: 業者D1・起点履歴の同期待ち";
 string text="前日地図 | 基準 "+TimeToString(dayMapCutoff,TIME_DATE|TIME_MINUTES)+" broker / "+ChartBasis()+" / 前日確定足から再構築";
 text+="\n前日 高 "+DoubleToString(dayMapHigh,_Digits)+" / 半値 "+DoubleToString(dayMapMid,_Digits)+" / 安 "+DoubleToString(dayMapLow,_Digits);
 for(int i=0;i<ArraySize(dayMapEntries);i++) {MADayEntry e=dayMapEntries[i];
  text+="\n"+e.zone.frame+" "+(e.zone.side>0?"買":"売")+MAKind(e.zone.kind)+" "+DoubleToString(e.zone.low,_Digits)+"–"+DoubleToString(e.zone.high,_Digits)+" / 当日"+MADayStatus(e.status)+" / "+MAImportanceLabel(e.importance);
 }
 return text+"\n"+dayMapCoverage+" | 各220確定足。元帯の合算・反発確率ではない。P/EXIT条件不変。";
}
string Arrow(const int direction) {return direction>0?"UP":direction<0?"DOWN":"WAIT";}
bool SignalText(const string kind,const datetime time,const double price,const string text,const color col,const string extra="",const bool m1Only=false) {
 int x,y;if(!ChartTimePriceToXY(0,0,time,price,x,y)) return false;
 int width=(int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS)-82,height=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS)-26;
 if(x<0||x>width||y<0||y>height) return false;
 int w=StringLen(text)*8+8,h=16,dx[]={0,36,-36,72,-72},dy[]={0,18,-18,36,-36,54,-54,72,-72};
 bool placed=false;int px=x,py=y;
 for(int a=0;a<ArraySize(dy)&&!placed;a++) for(int b=0;b<ArraySize(dx)&&!placed;b++) {
  int left=x+dx[b],bottom=y+dy[a];
  if(MALabelFits(left,bottom-h,w,h,width,height,showDetails?height:HomeContentTop(),labelBoxes)) {int n=ArraySize(labelBoxes);ArrayResize(labelBoxes,n+1);labelBoxes[n].left=left;labelBoxes[n].right=left+w;labelBoxes[n].top=bottom-h;labelBoxes[n].bottom=bottom;px=left;py=bottom;placed=true;}
 }
 if(!placed) return false; // Every original event dot and JSON row still remains.
 int window=0;datetime labelTime;double labelPrice;
 if(!ChartXYToTimePrice(0,px,py,window,labelTime,labelPrice)||window!=0) return false;
 string name=prefix+"mark."+kind+IntegerToString((long)time);
 if(!ObjectCreate(0,name,OBJ_TEXT,0,labelTime,labelPrice)||!ObjectSetString(0,name,OBJPROP_TEXT,text)) return false;
 if(m1Only) ObjectSetInteger(0,name,OBJPROP_TIMEFRAMES,OBJ_PERIOD_M1);
 ObjectSetInteger(0,name,OBJPROP_ANCHOR,ANCHOR_LEFT_LOWER);
 ObjectSetString(0,name,OBJPROP_FONT,"Meiryo");ObjectSetInteger(0,name,OBJPROP_FONTSIZE,8);
 ObjectSetInteger(0,name,OBJPROP_COLOR,col);ObjectSetInteger(0,name,OBJPROP_SELECTABLE,false);
 ObjectSetString(0,name,OBJPROP_TOOLTIP,text+" | confirmed "+TimeToString(time+PeriodSeconds())+" broker | "+extra+" | "+MAVolumeName(VolumeBasis)+(kind=="xb"||kind=="xs"?" | EXIT is NOT a reversal entry":""));
 if(px!=x||py!=y) {
  string lead=name+".leader";ObjectCreate(0,lead,OBJ_TREND,0,time,price,labelTime,labelPrice);
  if(m1Only) ObjectSetInteger(0,lead,OBJPROP_TIMEFRAMES,OBJ_PERIOD_M1);
  ObjectSetInteger(0,lead,OBJPROP_COLOR,LightChart()?C'148,163,184':clrSlateGray);ObjectSetInteger(0,lead,OBJPROP_RAY_RIGHT,false);ObjectSetInteger(0,lead,OBJPROP_RAY_LEFT,false);ObjectSetInteger(0,lead,OBJPROP_SELECTABLE,false);
 }
 return true;
}
// Only records future render passes after the first successful history baseline.
// Startup/recalculated history is NEVER stamped with the attachment time.
void EnsurePDisplayBaseline() {
 if(pDisplayBaseline>0||!chartAvailable||ArraySize(chartRates)==0) return;
 pDisplayBaseline=chartRates[ArraySize(chartRates)-1].time+PeriodSeconds();
}
string PDisplayLine(const MAPDisplayRecord &r) {
 return IntegerToString((long)r.source)+"|"+IntegerToString((long)r.confirmed)+"|"+IntegerToString((long)r.observedServer)+"|"+IntegerToString((long)r.observedUTC)+"|"+IntegerToString((long)r.displayBar)+"|"+IntegerToString(r.side)+"|"+DoubleToString(r.sourcePrice,12)+"|"+DoubleToString(r.displayPrice,12)+"|"+(r.delayed?"1":"0");
}
void LoadPDisplayTrace() {
 ArrayResize(pDisplayRecords,0);pDisplayBaseline=0;pDisplayDirty=false;pDisplayStoreOK=true;pDisplayStoreWritable=true;
 pDisplayScope="p-display-v1|"+IntegerToString(ChartID())+"|"+MAFileSymbol(InstanceName)+"|"+MAFileSymbol(_Symbol)+"|"+IntegerToString(PeriodSeconds())+"|"+IntegerToString(HistoryBars)+"|"+IntegerToString((int)VolumeBasis)+"|"+IntegerToString((int)PCostMode)+"|"+DoubleToString(AssumedRoundTripCostBps,8)+"|"+DoubleToString(MinimumNetRR,8)+"|"+(ManualBlackout?"1":"0");
 uint hash=2166136261;for(int i=0;i<StringLen(pDisplayScope);i++) hash=(hash^(uint)StringGetCharacter(pDisplayScope,i))*16777619;
 pDisplayFile="MultiAnalyzerGold/PDisplayTrace/"+IntegerToString(ChartID())+"-"+StringFormat("%08X",hash)+".txt";
 // A duplicate indicator with the same chart/input scope must not overwrite the first writer.
 pDisplayLease=FileOpen(pDisplayFile+".lease",FILE_READ|FILE_WRITE|FILE_BIN);
 if(pDisplayLease==INVALID_HANDLE) {pDisplayStoreOK=false;pDisplayStoreWritable=false;Print("P display ledger unavailable or another matching instance is writing; memory only.");}
 if(!FileIsExist(pDisplayFile)) return;
 int f=FileOpen(pDisplayFile,FILE_READ|FILE_TXT|FILE_ANSI,0,CP_UTF8);
 bool valid=f!=INVALID_HANDLE;MAPDisplayRecord loaded[];
 if(valid) {
  valid=FileSize(f)<131072&&FileReadString(f)==pDisplayScope;bool ended=false;
  while(valid&&!FileIsEnding(f)) {
   string line=FileReadString(f);if(line==""&&FileIsEnding(f)) break;
   if(line=="END|"+IntegerToString(ArraySize(loaded))) {ended=FileIsEnding(f);if(!ended) valid=false;break;}
   string v[];if(StringSplit(line,'|',v)!=9) {valid=false;break;}
   MAPDisplayRecord r;ZeroMemory(r);
   r.source=(datetime)StringToInteger(v[0]);r.confirmed=(datetime)StringToInteger(v[1]);r.observedServer=(datetime)StringToInteger(v[2]);r.observedUTC=(datetime)StringToInteger(v[3]);r.displayBar=(datetime)StringToInteger(v[4]);r.side=(int)StringToInteger(v[5]);r.sourcePrice=StringToDouble(v[6]);r.displayPrice=StringToDouble(v[7]);r.delayed=v[8]=="1";
   valid=ArraySize(loaded)<256&&PDisplayLine(r)==line&&MAPDisplayRemember(loaded,r,PeriodSeconds(),256);
  }
  valid=valid&&ended;FileClose(f);
 }
 if(valid) ArrayCopy(pDisplayRecords,loaded);
 else {pDisplayStoreOK=false;pDisplayStoreWritable=false;Print("P display ledger unreadable/scope mismatch. Preserved without overwrite; new observations remain in memory.");}
}
void SavePDisplayTrace() {
 if(!pDisplayDirty||!pDisplayStoreWritable||TimeLocal()<pDisplayNextSave) return;
 pDisplayNextSave=TimeLocal()+10;
 string temp=pDisplayFile+"."+IntegerToString((long)GetMicrosecondCount())+".tmp";
 int f=FileOpen(temp,FILE_WRITE|FILE_TXT|FILE_ANSI,0,CP_UTF8);bool ok=f!=INVALID_HANDLE;
 if(ok) {
  ok=FileWriteString(f,pDisplayScope+"\r\n")>0;
  for(int i=0;i<ArraySize(pDisplayRecords)&&ok;i++) ok=FileWriteString(f,PDisplayLine(pDisplayRecords[i])+"\r\n")>0;
  if(ok) ok=FileWriteString(f,"END|"+IntegerToString(ArraySize(pDisplayRecords))+"\r\n")>0;
  ResetLastError();FileFlush(f);if(GetLastError()!=0) ok=false;FileClose(f);
  if(ok) ok=FileMove(temp,0,pDisplayFile,FILE_REWRITE);
  if(!ok) FileDelete(temp);
 }
 if(ok) {pDisplayDirty=false;pDisplayStoreOK=true;}
 else {if(pDisplayStoreOK) Print("P display ledger save failed; will retry. In-memory observation retained.");pDisplayStoreOK=false;}
}
void RecordPDisplay(const MqlRates &b,const MAFlowRow &r) {
 if(!showSignals||!chartAvailable||MQLInfoInteger(MQL_TESTER)||MAPDisplayFind(pDisplayRecords,b.time,r.direction)>=0) return;
 datetime now=TimeTradeServer(),displayBar=iTime(_Symbol,_Period,0);int seconds=PeriodSeconds();
 MqlTick tick;ZeroMemory(tick);
 if(!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,tick)||tick.time>now||now-tick.time>120||
    !MAPDisplayEligible(b.time,seconds,pDisplayBaseline,now,displayBar,r.direction)) return;
 MAPDisplayRecord entry;ZeroMemory(entry);entry.source=b.time;entry.confirmed=b.time+seconds;
 entry.observedServer=now;entry.observedUTC=TimeGMT();entry.displayBar=displayBar;entry.side=r.direction;
 entry.sourcePrice=r.direction>0?b.low-r.atr*.2:b.high+r.atr*.2;
 entry.displayPrice=ChartQuote(tick)+(r.direction>0?-1:1)*r.atr*.35;entry.delayed=displayBar>entry.confirmed;
 if(MAPDisplayRemember(pDisplayRecords,entry,seconds,256)) {pDisplayDirty=true;pDisplayNeedsPaint=true;}
}
string PDisplayTip(const MAPDisplayRecord &r) {
 return "表示P（別の売買サインではありません）\n元足 "+TimeToString(r.source,TIME_DATE|TIME_MINUTES)+" / 確定 "+TimeToString(r.confirmed,TIME_DATE|TIME_MINUTES)+" broker\n初回描画処理 "+TimeToString(r.observedServer,TIME_DATE|TIME_SECONDS)+" broker\n"+
  TimeToString(r.observedUTC,TIME_DATE|TIME_SECONDS)+" UTC / "+TimeToString(r.observedUTC+9*3600,TIME_DATE|TIME_SECONDS)+" JST（PC時計由来・時計精度未検証）\n表示足 "+TimeToString(r.displayBar,TIME_DATE|TIME_MINUTES)+" broker"+(r.delayed?" / 遅れて初表示":"")+
  "\n元の描画位置と初回観測価格を保持。閲覧・配信・約定時刻の証明ではありません。"+(!pDisplayStoreOK||pDisplayDirty?"\n未保存の記録あり":"");
}
void PaintPDisplayTrace() {
 pDisplayNeedsPaint=false;ObjectsDeleteAll(0,prefix+"ptrace.");if(!showSignals||!showPDisplayTrace) return;
 int n=ArraySize(pDisplayRecords);color col=LightChart()?C'71,85,105':C'180,193,210';
 MALabelBox boxes[];ArrayCopy(boxes,labelBoxes);
 for(int i=MathMax(0,n-PDisplayTraceCount);i<n;i++) {
  MAPDisplayRecord r=pDisplayRecords[i];string id=prefix+"ptrace."+IntegerToString((long)r.source)+"."+IntegerToString(r.side),tip=PDisplayTip(r);
  // Preserve the first observed anchors even if historical re-calculation later changes P.
  ObjectCreate(0,id+".line",OBJ_TREND,0,r.source,r.sourcePrice,r.displayBar,r.displayPrice);
  ObjectSetInteger(0,id+".line",OBJPROP_COLOR,col);ObjectSetInteger(0,id+".line",OBJPROP_STYLE,STYLE_DOT);ObjectSetInteger(0,id+".line",OBJPROP_WIDTH,1);
  ObjectSetInteger(0,id+".line",OBJPROP_RAY_LEFT,false);ObjectSetInteger(0,id+".line",OBJPROP_RAY_RIGHT,false);
  ObjectSetInteger(0,id+".line",OBJPROP_SELECTABLE,false);ObjectSetString(0,id+".line",OBJPROP_TOOLTIP,tip);
  string dots[]={".source",".shown"};datetime times[]={r.source,r.displayBar};double prices[]={r.sourcePrice,r.displayPrice};
  for(int d=0;d<2;d++) {
   ObjectCreate(0,id+dots[d],OBJ_ARROW,0,times[d],prices[d]);ObjectSetInteger(0,id+dots[d],OBJPROP_ARROWCODE,159);
   ObjectSetInteger(0,id+dots[d],OBJPROP_COLOR,col);ObjectSetInteger(0,id+dots[d],OBJPROP_WIDTH,1);ObjectSetInteger(0,id+dots[d],OBJPROP_SELECTABLE,false);ObjectSetString(0,id+dots[d],OBJPROP_TOOLTIP,tip+"\nこの点は保存された初回描画位置。現在のP再成立を意味しません。");
  }
  int x,y,width=(int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS)-82,height=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS)-26;
  if(showDetails||!ChartTimePriceToXY(0,0,r.displayBar,r.displayPrice,x,y)) continue;
  int left=x+4;if(left+48>width) left=x-48;int top=0;bool placed=false;
  for(int step=0;step<9&&!placed;step++) {
   int dy=(step==0?0:((step+1)/2)*20*(step%2==1?1:-1)),candidate=y+(r.side>0?4:-20)+dy;
   if(MALabelFits(left,candidate,48,16,width,height,HomeContentTop(),boxes)) {top=candidate;placed=true;}
  }
  if(!placed) continue; // Both dots and the exact candle connector remain.
  int k=ArraySize(boxes);ArrayResize(boxes,k+1);boxes[k].left=left;boxes[k].right=left+48;boxes[k].top=top;boxes[k].bottom=top+16;
  ObjectCreate(0,id+".label",OBJ_LABEL,0,0,0);ObjectSetString(0,id+".label",OBJPROP_TEXT,"表示P");
  ObjectSetInteger(0,id+".label",OBJPROP_CORNER,CORNER_LEFT_UPPER);ObjectSetInteger(0,id+".label",OBJPROP_XDISTANCE,left);ObjectSetInteger(0,id+".label",OBJPROP_YDISTANCE,top);
  ObjectSetString(0,id+".label",OBJPROP_FONT,"Meiryo");ObjectSetInteger(0,id+".label",OBJPROP_FONTSIZE,8);ObjectSetInteger(0,id+".label",OBJPROP_COLOR,col);
  ObjectSetInteger(0,id+".label",OBJPROP_ANCHOR,ANCHOR_LEFT_UPPER);ObjectSetInteger(0,id+".label",OBJPROP_SELECTABLE,false);ObjectSetString(0,id+".label",OBJPROP_TOOLTIP,tip);
 }
}
string PDisplayJson() {
 string out="{\"version\":\"p-display-v1\",\"scope\":\"chart-symbol-timeframe-inputs\",\"frame\":\""+FrameName(_Period)+"\",\"baselineCloseServerTime\":"+IntegerToString((long)pDisplayBaseline)+",\"retentionLimit\":256,\"persisted\":"+JBool(pDisplayStoreOK&&!pDisplayDirty)+",\"utcClockBasis\":\"PC_TIMEGMT_NOT_INDEPENDENTLY_VERIFIED\",\"meaning\":\"FIRST_INDICATOR_RENDER_PASS_NOT_DELIVERY_OR_VIEWING_PROOF; HISTORICAL_UNKNOWN_TIMES_NOT_INFERRED; RECORDED_P_MAY_DIFFER_FROM_CURRENT_RECALCULATION\",\"records\":[";
 for(int i=0;i<ArraySize(pDisplayRecords);i++) {
  MAPDisplayRecord r=pDisplayRecords[i];if(i>0) out+=",";
  out+="{\"sourceBarServerTime\":"+IntegerToString((long)r.source)+",\"confirmedServerTime\":"+IntegerToString((long)r.confirmed)+",\"firstRenderServerTime\":"+IntegerToString((long)r.observedServer)+",\"firstRenderUTC\":"+IntegerToString((long)r.observedUTC)+",\"displayBarServerTime\":"+IntegerToString((long)r.displayBar)+",\"side\":"+IntegerToString(r.side)+",\"sourceMarkerPrice\":"+JNumber(r.sourcePrice)+",\"displayMarkerPrice\":"+JNumber(r.displayPrice)+",\"delayed\":"+JBool(r.delayed)+"}";
 }
 return out+"]}";
}
void PaintSignals() {
 ObjectsDeleteAll(0,prefix+"mark.");exitLabels=0;exitGroups=0;
 EnsurePDisplayBaseline();if(!showSignals||!chartAvailable) {PaintPDisplayTrace();return;}
 int n=ArraySize(chartFlow);
 MAExitGroup groups[];
 for(int i=MathMax(143,n-160);i<n;i++) {
  MAFlowRow r=chartFlow[i];MqlRates b=chartRates[i];double pad=r.atr*.45;
  MACostRecord cost;MAPlan p=CostedPlan(b,r,PeriodSeconds(),i+1,ManualBlackout&&i==n-1,cost,i==n-1);
  if(p.pCandidate) {
   int trace=MAPDisplayFind(pDisplayRecords,b.time,r.direction);
   string displayInfo=trace<0?"初回表示時刻は未記録（足終了時刻と表示時刻は別）":"初回描画 "+TimeToString(pDisplayRecords[trace].observedServer,TIME_DATE|TIME_SECONDS)+" broker / 表示Pへ接続";
   if(SignalText("p",b.time,r.direction>0?b.low-pad:b.high+pad,"P "+(VolumeBasis==MA_TICK_ACTIVITY?"tick ":"")+Arrow(r.direction),r.direction>0?(LightChart()?C'0,103,60':clrLimeGreen):(LightChart()?C'170,42,42':clrTomato),displayInfo)) RecordPDisplay(b,r);
  }
  if(r.exitLong||r.exitShort) {
   int side=r.exitLong?1:-1,g=-1;
   if(MAExitRange(r.adx,r.e13,r.e21,r.atr)) for(int k=ArraySize(groups)-1;k>=0;k--) {
    if(groups[k].side==side&&MAExitRange(chartFlow[groups[k].first].adx,chartFlow[groups[k].first].e13,chartFlow[groups[k].first].e21,groups[k].atr)&&MAExitGroupable(groups[k].first,groups[k].last,i,groups[k].firstPrice,b.close,groups[k].atr)) {g=k;break;}
   }
   if(g<0) {g=ArraySize(groups);ArrayResize(groups,g+1);groups[g].side=side;groups[g].first=i;groups[g].count=0;groups[g].firstPrice=b.close;groups[g].atr=r.atr;groups[g].times="";}
   groups[g].last=i;groups[g].count++;groups[g].times+=TimeToString(b.time+PeriodSeconds(),TIME_DATE|TIME_MINUTES)+" ";
  }
 }
 for(int k=ArraySize(groups)-1;k>=0;k--) {
  MAExitGroup g=groups[k];MqlRates b=chartRates[g.last];double pad=chartFlow[g.last].atr*.45;
  string text=(g.side>0?"買EXIT":"売EXIT")+(g.count>1?" ×"+IntegerToString(g.count):"");
  if(SignalText(g.side>0?"xb":"xs",b.time,g.side>0?b.high+pad:b.low-pad,text,ExitColor(),"元の確定時刻 "+g.times+" / 近接ラベルの表示集約のみ。各点・判定・保存は全件維持")) exitLabels++;
  if(g.count>1) exitGroups++;
 }
 PaintTurnLabels();PaintPDisplayTrace();SavePDisplayTrace();
}
void PaintProfile() {
 ObjectsDeleteAll(0,prefix+"profile");if(!showBands||!chartAvailable) return;
 MAProfile p=MAProfileLevels(chartRates,VolumeBasis);if(!p.available) return;
 double prices[]={p.poc,p.vah,p.val};string labels[]={"POC","VAH","VAL"};
 for(int i=0;i<3;i++) {
  string name=prefix+"profile"+labels[i];ObjectCreate(0,name,OBJ_HLINE,0,0,prices[i]);
  ObjectSetInteger(0,name,OBJPROP_COLOR,i==0?(LightChart()?C'138,87,0':clrGold):(LightChart()?C'91,107,126':clrSlateGray));ObjectSetInteger(0,name,OBJPROP_STYLE,STYLE_DOT);ObjectSetInteger(0,name,OBJPROP_SELECTABLE,false);
  ObjectSetString(0,name,OBJPROP_TOOLTIP,labels[i]+" "+DoubleToString(prices[i],_Digits)+" | last96 candles range-distribution APPROXIMATION | "+MAVolumeName(VolumeBasis)+" | not actual price-level executions");
 }
}
void BeginLabelLayout() {
 ArrayResize(labelBoxes,0);
 int x,y;MqlTick tick;
 if(SymbolInfoTick(_Symbol,tick)&&ChartTimePriceToXY(0,0,TimeCurrent(),ChartQuote(tick),x,y)) {
  ArrayResize(labelBoxes,1);labelBoxes[0].left=0;labelBoxes[0].right=(int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS);
  labelBoxes[0].top=y-10;labelBoxes[0].bottom=y+10;
 }
}
string ZoneGradeLabel(const int grade) {
 string labels[]={"D","C","B","A","S"};return labels[grade];
}
string ZoneConditionLabel(const int condition) {
 string labels[]={"消耗","反応待ち","押し返し","未接触"};return labels[condition];
}
string ZoneRangeLabel(const MAZone &z,const int grade) {
 return "["+ZoneGradeLabel(grade)+"] "+z.frame+" "+MAKind(z.kind)+" "+DoubleToString(z.low,_Digits)+"–"+DoubleToString(z.high,_Digits);
}
void ZoneCallout(const MAZone &z,const string id,const string info,const string label) {
 if(!showZoneLabels||showDetails) return;
 int width=(int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS)-82,height=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS,0)-20;
 double low=MathMax(z.low,ChartGetDouble(0,CHART_PRICE_MIN)),high=MathMin(z.high,ChartGetDouble(0,CHART_PRICE_MAX));
 if(low>high) return;
 double anchor=(low+high)*.5;
 int x,y;if(!ChartTimePriceToXY(0,0,TimeCurrent(),anchor,x,y)||y<0||y>height) return;
 int w=StringLen(label)*8+12,h=18,left=width-w-8,top=0;bool placed=false;
 for(int i=0;i<31&&!placed;i++) {
  int offset=i==0?0:((i+1)/2)*22*(i%2==1?1:-1),candidate=y-h/2+offset;
  if(MALabelFits(left,candidate,w,h,width,height,HomeContentTop(),labelBoxes)) {top=candidate;placed=true;}
 }
 if(!placed) return;
 int n=ArraySize(labelBoxes);ArrayResize(labelBoxes,n+1);labelBoxes[n].left=left;labelBoxes[n].right=left+w;labelBoxes[n].top=top;labelBoxes[n].bottom=top+h;
 ObjectCreate(0,id+"text",OBJ_LABEL,0,0,0);ObjectSetInteger(0,id+"text",OBJPROP_CORNER,CORNER_LEFT_UPPER);
 ObjectSetInteger(0,id+"text",OBJPROP_ANCHOR,ANCHOR_LEFT_UPPER);ObjectSetInteger(0,id+"text",OBJPROP_XDISTANCE,left);ObjectSetInteger(0,id+"text",OBJPROP_YDISTANCE,top);
 ObjectSetInteger(0,id+"text",OBJPROP_COLOR,z.side>0?BuyColor():SellColor());ObjectSetInteger(0,id+"text",OBJPROP_FONTSIZE,8);
 ObjectSetInteger(0,id+"text",OBJPROP_SELECTABLE,false);ObjectSetString(0,id+"text",OBJPROP_FONT,"Meiryo");ObjectSetString(0,id+"text",OBJPROP_TEXT,label);ObjectSetString(0,id+"text",OBJPROP_TOOLTIP,info);
 int window=0;datetime t1,t2;double p1,p2;
 if(ChartXYToTimePrice(0,width-4,y,window,t1,p1)&&window==0&&ChartXYToTimePrice(0,left+w,top+h/2,window,t2,p2)&&window==0&&t1>=z.formed) {
  ObjectCreate(0,id+"leader",OBJ_TREND,0,t1,anchor,t2,p2);
  ObjectSetInteger(0,id+"leader",OBJPROP_COLOR,LightChart()?C'148,163,184':clrSlateGray);ObjectSetInteger(0,id+"leader",OBJPROP_RAY_RIGHT,false);ObjectSetInteger(0,id+"leader",OBJPROP_RAY_LEFT,false);ObjectSetInteger(0,id+"leader",OBJPROP_SELECTABLE,false);
 }
}
color ZoneFill(const int side,const int condition) {
 color lightBuy[]={C'238,246,250',C'221,238,246',C'181,219,236',C'202,229,241'};
 color lightSell[]={C'252,243,239',C'249,229,220',C'241,197,177',C'246,215,200'};
 color darkBuy[]={C'22,36,44',C'28,52,65',C'38,80,99',C'34,66,83'};
 color darkSell[]={C'42,32,28',C'66,41,31',C'102,57,39',C'83,49,34'};
 if(LightChart()) return side>0?lightBuy[condition]:lightSell[condition];
 return side>0?darkBuy[condition]:darkSell[condition];
}
bool PaintZone(const MAZone &z,const int index,const string label,const int grade,const int condition,
 const MAPriorityRecord &record,const int visits,const double depth,const double rebound,const string pathTip) {
 string id=prefix+"zone"+IntegerToString(index);
 datetime end=TimeCurrent()+PeriodSeconds((ENUM_TIMEFRAMES)_Period)*5;
 ResetLastError();
 if(!ObjectCreate(0,id,OBJ_RECTANGLE,0,z.formed,z.low,end,z.high)) {zoneDrawError="帯オブジェクト作成失敗 "+IntegerToString(GetLastError());return false;}
 double bottom=ChartGetDouble(0,CHART_PRICE_MIN),top=ChartGetDouble(0,CHART_PRICE_MAX);
 if(z.high>=bottom&&z.low<=top) visibleBands++;
 ObjectSetInteger(0,id,OBJPROP_COLOR,ZoneFill(z.side,condition)); ObjectSetInteger(0,id,OBJPROP_FILL,true);
 ObjectSetInteger(0,id,OBJPROP_BACK,true); ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
  if(grade>=3&&condition>0) {
   ObjectCreate(0,id+"outline",OBJ_RECTANGLE,0,z.formed,z.low,end,z.high);
   ObjectSetInteger(0,id+"outline",OBJPROP_FILL,false);ObjectSetInteger(0,id+"outline",OBJPROP_WIDTH,grade==4?2:1);
   ObjectSetInteger(0,id+"outline",OBJPROP_COLOR,z.side>0?BuyColor():SellColor());
   ObjectSetInteger(0,id+"outline",OBJPROP_BACK,true);ObjectSetInteger(0,id+"outline",OBJPROP_SELECTABLE,false);
  }
 string info=label+" | "+ZoneConditionLabel(condition)+" | 形成 "+TimeToString(z.formed)+" (broker) | 再訪 "+IntegerToString(visits)+
  " | "+z.frame+"終値が "+DoubleToString(z.side>0?z.low:z.high,_Digits)+(z.side>0?"未満":"超")+"で撤回。反転成立・入場ではありません。";
 if(z.kind==1) info+=" FVGは全充足でも失効。";
 string activity=record.activity==EMPTY_VALUE?"未取得":DoubleToString(record.activity,2)+"倍"+(record.matchedTime?"（同時刻中央値比）":"（直前21本比）");
 info+=" | 形成量 "+activity+" / "+MAVolumeName(VolumeBasis)+" | 構造突破 "+(record.importance.structure?"あり":"未確認")+
  " | 変位 "+(record.importance.bodyATR==EMPTY_VALUE?"未取得":DoubleToString(record.importance.bodyATR,2)+" ATR")+
  " | 確定足の最大侵入 "+DoubleToString(depth*100,0)+"% | 直近訪問後の押し返し "+DoubleToString(rebound,2)+" ATR"+pathTip;
  if(ObjectFind(0,id+"outline")>=0) ObjectSetString(0,id+"outline",OBJPROP_TOOLTIP,info);
 ObjectSetString(0,id,OBJPROP_TOOLTIP,info);ZoneCallout(z,id,info,label);
 return true;
}
void AppendRetiredZones(const MAZone &zones[],const datetime asof,const int maxAge) {
 for(int i=0;i<ArraySize(zones);i++) {
  MAZone z=zones[i];
  if(!MARetiredEligible(z.active,z.low,z.high,z.formed,z.retiredAt,asof,z.seconds,maxAge)) continue;
  int n=ArraySize(retiredCandidates);ArrayResize(retiredCandidates,n+1);retiredCandidates[n]=z;
 }
}
bool PaintRetiredZone(const MAZone &z,const int index) {
 string id=prefix+"retired."+IntegerToString(index);
 // Stop at the recorded source-bar close; never project a retired band forward.
 if(!ObjectCreate(0,id,OBJ_RECTANGLE,0,z.formed,z.low,z.retiredAt,z.high)) {
  zoneDrawError="解消帯オブジェクト作成失敗 "+IntegerToString(GetLastError());return false;
 }
 color col=LightChart()?(z.side>0?C'126,139,154':C'156,132,123'):(z.side>0?C'122,145,166':C'174,143,130');
 ObjectSetInteger(0,id,OBJPROP_COLOR,col);ObjectSetInteger(0,id,OBJPROP_FILL,false);
 ObjectSetInteger(0,id,OBJPROP_STYLE,STYLE_DOT);ObjectSetInteger(0,id,OBJPROP_WIDTH,1);
 ObjectSetInteger(0,id,OBJPROP_BACK,true);ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);
 string label="解消 "+z.frame+" "+(z.side>0?"買":"売")+MAKind(z.kind);
 string reason=z.retiredReason==2?"FVG全充足":"形成元終値の撤回";
 string info=label+" "+DoubleToString(z.low,_Digits)+"–"+DoubleToString(z.high,_Digits)+
  " | 形成 "+TimeToString(z.formed)+" / 解消 "+TimeToString(z.retiredAt)+" (broker) | "+reason+
  " | 現在の有効帯ではありません。取得した確定履歴からの再構築です。";
 ObjectSetString(0,id,OBJPROP_TOOLTIP,info);
 return true; // Historical rectangles and their exact tooltips remain; no permanent text pile.
}
void RenderRetiredZones() {
 ObjectsDeleteAll(0,prefix+"retired.");retiredPainted=0;
 if(!showBands||!showRetired||RetiredZonesPerFrame==0) return;
 string frames[];
 for(int i=0;i<ArraySize(retiredCandidates);i++) {
  bool seen=false;for(int j=0;j<ArraySize(frames);j++) if(frames[j]==retiredCandidates[i].frame) {seen=true;break;}
  if(!seen) {int n=ArraySize(frames);ArrayResize(frames,n+1);frames[n]=retiredCandidates[i].frame;}
 }
 for(int f=0;f<ArraySize(frames);f++) {
  datetime before=LONG_MAX;int beforeIndex=INT_MAX;
  for(int slot=0;slot<RetiredZonesPerFrame;slot++) {
   int best=-1;
   for(int i=0;i<ArraySize(retiredCandidates);i++) {
    MAZone z=retiredCandidates[i];if(z.frame!=frames[f]||z.retiredAt>before||(z.retiredAt==before&&i>=beforeIndex)) continue;
    if(!MAZoneFrameVisible(z.seconds,PeriodSeconds(),showAllZoneFrames)) continue;
    if(best<0||z.retiredAt>retiredCandidates[best].retiredAt||(z.retiredAt==retiredCandidates[best].retiredAt&&i>best)) best=i;
   }
   if(best<0) break;
   if(PaintRetiredZone(retiredCandidates[best],retiredPainted)) retiredPainted++;
   before=retiredCandidates[best].retiredAt;beforeIndex=best;
  }
 }
}
int RenderCandidates() {
 ObjectsDeleteAll(0,prefix+"zone");
 BeginLabelLayout();
 visibleBands=0;zoneOffscreen=0;zonePathText="";zoneDrawError="";
 if(!homeLive) return 0;
 RenderRetiredZones();
 if(!showBands) return 0;
 MqlTick tick;if(!SymbolInfoTick(_Symbol,tick)) return 0;
 double price=ChartQuote(tick);if(price<=0) return 0;
 double bottom=ChartGetDouble(0,CHART_PRICE_MIN),top=ChartGetDouble(0,CHART_PRICE_MAX);
 int sides[],records[],grades[],conditions[],visits[];
 double lows[],highs[],priorities[],depths[],rebounds[];
 int size=ArraySize(candidates);
 ArrayResize(sides,size);ArrayResize(records,size);ArrayResize(lows,size);
 ArrayResize(highs,size);ArrayResize(priorities,size);ArrayResize(depths,size);
 ArrayResize(grades,size);ArrayResize(conditions,size);ArrayResize(visits,size);ArrayResize(rebounds,size);
 ArrayInitialize(priorities,EMPTY_VALUE);
 for(int i=0;i<size;i++) {
  MAZone z=candidates[i];
  if(!MAZoneFrameVisible(z.seconds,PeriodSeconds(),showAllZoneFrames)) continue;
  int p=ImportanceIndex(z);
  if(p<0||!importanceRecords[p].importance.available) continue;
  MAPriorityRecord record=importanceRecords[p];
  double formation=MAHomeZoneFormationScore(record.importance.tfPoints,record.activity,record.matchedTime,
   record.importance.bodyATR,record.importance.structure,z.kind);
  int grade=MAHomeZoneGrade(formation);
  if(grade==0&&!showWeakZones) continue;
  double depth=record.depth,rebound=record.rebound;
  int count=z.visits;
  // Continue the source visit count with closed M1 bars after the last source close.
  if(_Period==PERIOD_M1&&chartAvailable) {
   int end=ArraySize(chartRates),start=end;
   while(start>0&&chartRates[start-1].time>=record.importance.observedThrough) start--;
   bool inside=z.inside;
   if(start>0&&start<end&&chartRates[start-1].time+60==record.importance.observedThrough)
    inside=chartRates[start-1].time>=z.formed&&ZoneTouched(z,chartRates[start-1]);
   for(int j=start;j<end;j++) {
    bool touched=ZoneTouched(z,chartRates[j]);
    if(touched&&!inside) {count++;rebound=0;}
    inside=touched;
    depth=MathMax(depth,ZonePenetration(z,chartRates[j].low,chartRates[j].high));
   }
  }
  if(z.kind==1&&depth>=1) continue;
  int condition=MAHomeZoneCondition(count,depth,rebound);
  sides[i]=z.side;lows[i]=z.low;highs[i]=z.high;records[i]=p;depths[i]=depth;
  grades[i]=grade;conditions[i]=condition;visits[i]=count;rebounds[i]=rebound;
  priorities[i]=formation+(condition==0?-10:condition==2?3:condition==3?1:0);
 }
 int painted=0;
 for(int side=-1;side<=1;side+=2) {
  int selected[],owners[],groups[];
  MAHomeZoneSelect(side,price,sides,lows,highs,priorities,selected,owners);
  if(ArraySize(selected)==0) continue;
  double coverLow[],coverHigh[];
  ArrayCopy(coverLow,lows);ArrayCopy(coverHigh,highs);ArrayResize(groups,size);ArrayInitialize(groups,0);
  for(int j=0;j<size;j++) {
   int owner=owners[j];if(owner<0) continue;
   coverLow[owner]=MathMin(coverLow[owner],lows[j]);coverHigh[owner]=MathMax(coverHigh[owner],highs[j]);groups[owner]++;
  }
  if(StringLen(zonePathText)>0) zonePathText+="\n";
  zonePathText+=side>0?"買い帯 ↓":"売り帯 ↑";
  for(int j=0;j<ArraySize(selected);j++) {
   int i=selected[j];
   string label=(side>0?"買":"売")+IntegerToString(j+1)+" "+ZoneRangeLabel(candidates[i],grades[i]);
   string pathTip="";
   if(groups[i]>1) pathTip+=" | 重なる候補の範囲 "+DoubleToString(coverLow[i],_Digits)+"–"+DoubleToString(coverHigh[i],_Digits);
   if(j+1<ArraySize(selected)) {
    int next=selected[j+1];
    double beforeLow=coverLow[i],beforeHigh=coverHigh[i],afterLow=coverLow[next],afterHigh=coverHigh[next];
    for(int k=0;k<j;k++) {beforeLow=MathMin(beforeLow,coverLow[selected[k]]);beforeHigh=MathMax(beforeHigh,coverHigh[selected[k]]);}
    for(int k=j+2;k<ArraySize(selected);k++) {afterLow=MathMin(afterLow,coverLow[selected[k]]);afterHigh=MathMax(afterHigh,coverHigh[selected[k]]);}
    double distance=MAHomeZoneGap(side,beforeLow,beforeHigh,afterLow,afterHigh);
    pathTip+=distance>0?" | 次の帯まで "+DoubleToString(distance,_Digits):" | 次の帯まで空きなし";
   }
   bool onScreen=highs[i]>=bottom&&lows[i]<=top;
   zonePathText+="\n"+label+" "+ZoneConditionLabel(conditions[i])+(onScreen?"":"（画面外）")+pathTip;
   if(!onScreen) {zoneOffscreen++;continue;}
   if(PaintZone(candidates[i],painted,label,grades[i],conditions[i],importanceRecords[records[i]],visits[i],depths[i],rebounds[i],pathTip)) painted++;
  }
 }
 return painted;
}
void AppendActiveZones(const MAZone &zones[],const int bars,const int maxAge,const double atr,const double reference) {
 for(int z=0;z<ArraySize(zones);z++) {
  MAZone band=zones[z];
  if(!MAActiveZoneEligible(band.active,band.kind,bars-1-band.index,maxAge)) continue;
  if(band.kind==2&&atr>0&&MathMax(band.low-reference,MathMax(reference-band.high,0))>atr*8) continue;
  int size=ArraySize(candidates);ArrayResize(candidates,size+1);candidates[size]=band;
 }
}
void AppendFrameZones(const MqlRates &c[],const int seconds,const string frame,const int maxAge,const double atr,const double reference) {
 MAZone zs[];MAAnalyze(c,seconds,frame,zs);int n=ArraySize(c);
  CacheFrameImportance(c,zs);
 if(n>0) AppendRetiredZones(zs,c[n-1].time+seconds,maxAge);
 AppendActiveZones(zs,n,maxAge,atr,reference);
}
void BandCaption(const int painted) {
 ObjectDelete(0,prefix+"zone.caption");
 ObjectSetString(0,prefix+"toggle",OBJPROP_TOOLTIP,(showAllZoneFrames?"全足":FrameName((ENUM_TIMEFRAMES)_Period)+"以上")+
  " 画面内 "+IntegerToString(painted)+"帯 / 画面外 "+IntegerToString(zoneOffscreen)+"帯 / 解消 "+IntegerToString(retiredPainted)+"帯\n"+
  "D〜Sは形成ランク、塗りは現在の反応。画面外の有効帯と帯間の距離は「情報」。");
}
string ResponseLine(const MqlRates &c[],const MAFlowRow &rows[],const int seconds,const string frame) {
 MAResponseRow rs[];MAResponse(c,rows,seconds,rs);int n=ArraySize(rs);if(n==0) return frame+" 短期圧力・経過は保留";
 MAResponseRow r=rs[n-1];string line=frame+" 短期圧力 "+Arrow(r.pressure)+" / 保持 "+Arrow(r.held);
 if(r.pressure!=0&&r.held!=0&&r.pressure!=r.held) line+="（不一致）";
 if(r.side!=0) line+=" / 元水準 "+DoubleToString(r.reference,_Digits)+" "+MAResponsePhase(r);
 return line+" [同足の確定・観察用]";
}
#include "MAMorningView.mqh"
#include "MAEarlyView.mqh"
#include "MATurnView.mqh"
void Refresh(const bool force=false) {
 bool costChanged=RefreshBrokerCommissions();
 MqlTick tick;
 if(!ReadSessions()) {
  ArrayResize(turnCandidate,0);
  homeLive=false;dayMapReady=false;morningReady=false;sessionProfile.available=false;
  dayMapReady=false;ObjectsDeleteAll(0,prefix+"zone");ObjectsDeleteAll(0,prefix+"retired.");retiredPainted=0;retryHistory=true;
  Panel("MT5 1.0.0-home.28-preview.1 | "+_Symbol+" | 業者セッションを取得できず新規判定を保留\n接続・休場とは区別。セッション不明のまま営業中と推定しません。");return;
 }
 bool live=TerminalInfoInteger(TERMINAL_CONNECTED) && SymbolInfoTick(_Symbol,tick) && ChartQuote(tick)>0 && TimeTradeServer()>=tick.time && TimeTradeServer()-tick.time<120;
 homeLive=live&&SessionOpen(TimeCurrent());
 if(!live || !SessionOpen(TimeCurrent())) {
  ArrayResize(turnCandidate,0);
  ObjectsDeleteAll(0,prefix+"zone");ObjectsDeleteAll(0,prefix+"retired.");retiredPainted=0;lastM15=0;
  retryHistory=true;
  Panel("MT5 1.0.0-home.28-preview.1 | "+_Symbol+" | 休場・未接続・価格更新待ち\n新規判定停止。過去サインは確定履歴。EXITは反転エントリーではありません。"); return;
 }
 datetime m=iTime(_Symbol,PERIOD_M15,1),h=iTime(_Symbol,PERIOD_H1,1),q=iTime(_Symbol,PERIOD_H4,1);
 datetime x=iTime(_Symbol,(ENUM_TIMEFRAMES)_Period,1),minute=iTime(_Symbol,PERIOD_M1,1);
 if(!force && !costChanged && !retryHistory && m==lastM15 && h==lastH1 && q==lastH4 && x==lastExec && minute==lastMinute) return;
 retryHistory=false;
 RefreshDayMap();RefreshMorningMap();
 ZeroMemory(environmentRows);
 lastM15=m;lastH1=h;lastH4=q;lastExec=x;lastMinute=minute;ArrayResize(candidates,0);ArrayResize(retiredCandidates,0);ArrayResize(importanceRecords,0);
 ArrayResize(m15Flow,0);ArrayResize(hourFlow,0);ArrayResize(chartFlow,0);chartAvailable=false;
 ENUM_TIMEFRAMES frames[]={PERIOD_M15,PERIOD_H1,PERIOD_H4};
 string status="",holds="",historyNotes="";double nearATR=0,reference=0;
 for(int f=0;f<3;f++) {
  MqlRates c[]; ENUM_TIMEFRAMES tf=frames[f];
  if(!FrameRates(tf,c,HistoryBars)) {holds+=FrameName(tf)+" "+quality+"\n";retryHistory=true;continue;}
  if(quality!="OK") historyNotes+=FrameName(tf)+" "+quality+"\n";
  if(f==0) {ArrayCopy(m15Rates,c);MAFlow(c,VolumeBasis,m15Flow);RememberEnvironment(1,m15Flow);}
  if(f==1) {ArrayCopy(hourRates,c);MAFlow(c,VolumeBasis,hourFlow);RememberEnvironment(2,hourFlow);}
  if(f==2 && showEnvironment) {
   MAFlowRow h4Environment[];MAFlow(c,MA_NO_VOLUME,h4Environment);RememberEnvironment(3,h4Environment);
  }
  MAZone zs[]; MAAnalyze(c,PeriodSeconds(tf),FrameName(tf),zs);
  CacheFrameImportance(c,zs);
  int n=ArraySize(c),maxAge=f==0?32:f==1?24:12;
  AppendRetiredZones(zs,c[n-1].time+PeriodSeconds(tf),maxAge);
  if(f==0) {double atr[];MAATR(c,atr);nearATR=atr[n-1];reference=c[n-1].close;}
  AppendActiveZones(zs,n,maxAge,nearATR,reference);
  status+=FrameName(tf)+" 確定 "+TimeToString(c[n-1].time+PeriodSeconds(tf),TIME_DATE|TIME_MINUTES)+"  "+DoubleToString(c[n-1].close,_Digits)+"\n";
 }
 // A held frame never erases valid, independently calculated zones from another frame.
 MqlRates micro[];MAFlowRow microRows[];string response="";
 if(FrameRates(PERIOD_M5,micro,HistoryBars)) {
  AppendFrameZones(micro,300,"M5",96,nearATR,reference);MAFlow(micro,VolumeBasis,microRows);response=ResponseLine(micro,microRows,300,"M5");
  RememberEnvironment(0,microRows);
 } else {holds+="M5 "+quality+"\n";retryHistory=true;}
 if(showEnvironment) {
  MqlRates daily[];MAFlowRow dailyEnvironment[];
  if(FrameRates(PERIOD_D1,daily,HistoryBars,144) && MAFlow(daily,MA_NO_VOLUME,dailyEnvironment)) RememberEnvironment(4,dailyEnvironment);
 }
 ENUM_TIMEFRAMES extra[]={PERIOD_M1,PERIOD_M5,PERIOD_D1};
 for(int k=0;k<3;k++) {
  MqlRates r[];
  if(CopyRates(_Symbol,extra[k],1,1,r)==1) status+=FrameName(extra[k])+" 確定 "+TimeToString(r[0].time+PeriodSeconds(extra[k]),TIME_DATE|TIME_MINUTES)+"  "+DoubleToString(r[0].close,_Digits)+"\n";
  else status+=FrameName(extra[k])+" 履歴待ち\n";
 }
 // Additional higher-frame pools are presentation only, never P/EXIT inputs.
 if(PeriodSeconds()>=3600) {
  ENUM_TIMEFRAMES higher[]={PERIOD_D1,PERIOD_W1};
  for(int k=0;k<2;k++) if(PeriodSeconds(higher[k])>PeriodSeconds()) {
   MqlRates r[];
   if(FrameRates(higher[k],r,HistoryBars)) AppendFrameZones(r,PeriodSeconds(higher[k]),FrameName(higher[k]),12,nearATR,reference);
   else {holds+=FrameName(higher[k])+" 帯表示: "+quality+"\n";retryHistory=true;}
  }
 }
 if(ArraySize(hourFlow)>0) MAAlign(m15Flow,900,hourFlow);
 if(FrameRates((ENUM_TIMEFRAMES)_Period,chartRates,HistoryBars)) {
  chartAvailable=MAFlow(chartRates,VolumeBasis,chartFlow);MAAlign(chartFlow,PeriodSeconds(),hourFlow);
  if(_Period!=PERIOD_M5&&_Period!=PERIOD_M15&&_Period!=PERIOD_H1&&_Period!=PERIOD_H4) AppendFrameZones(chartRates,PeriodSeconds(),FrameName((ENUM_TIMEFRAMES)_Period),_Period==PERIOD_M1?480:12,nearATR,reference);
  if(_Period!=PERIOD_M5) response+="\n"+ResponseLine(chartRates,chartFlow,PeriodSeconds(),FrameName((ENUM_TIMEFRAMES)_Period));
 } else {holds+=FrameName((ENUM_TIMEFRAMES)_Period)+" 表示足: "+quality+"\n";retryHistory=true;}
 RefreshTurn();int painted=RenderCandidates();
 string current="表示足保留: "+quality,entry="M15 P: 履歴・品質の確認待ち",volume="出来高未確認";
 if(chartAvailable) {
  int i=ArraySize(chartFlow)-1;MAFlowRow r=chartFlow[i];
  current=FrameName((ENUM_TIMEFRAMES)_Period)+" 確定 "+TimeToString(r.time+PeriodSeconds(),TIME_DATE|TIME_MINUTES)+" | P計算方向 "+Arrow(r.direction)+" / リボン "+Arrow(r.ribbon)+" / ADX "+DoubleToString(r.adx,1);
  current+="\n"+turnStatus;
  current+="\nEXIT: "+(!r.ready?"再構築144本待ち":r.exitLong?"買い保有の警告":r.exitShort?"売り保有の警告":"この確定足なし")+" | EMA13 "+DoubleToString(r.e13,_Digits)+" | 反転入場とは別";
  if(quality!="OK") historyNotes+=FrameName((ENUM_TIMEFRAMES)_Period)+" 表示足: "+quality+"\n";
  volume=VolumeBasis==MA_TICK_ACTIVITY?"出来高: 業者ティック数（約定数量ではない）":VolumeBasis==MA_REAL_VOLUME?"出来高: broker real volume（0は未取得）":"出来高: 使用しない・Pは保留";
  volume+=" / 倍率 "+(r.volumeRatio>=0?DoubleToString(r.volumeRatio,2):"未取得");
 }
 int j=ArraySize(m15Flow)-1;
 if(j>=0) {
  MAFlowRow r=m15Flow[j];MACostRecord cost;MAPlan p=CostedPlan(m15Rates[j],r,900,j+1,ManualBlackout||ArraySize(hourFlow)<220,cost,true);
  entry="M15 P確定足: "+(j+1<220?"M15再構築220本待ち":ArraySize(hourFlow)<220?"H1再構築220本待ち":p.pCandidate?"条件成立 "+Arrow(p.direction):"WAIT")+" / H1一致 "+(r.hourlyAligned?"YES":"NO")+" / 費用後RR "+(cost.ready?DoubleToString(p.netRR,2):"未取得");
  if(!cost.ready) entry+=" / "+cost.reason;
  else {entry+=" / 判定費用 "+DoubleToString(cost.bps,2)+"bps";if(!p.costOK) entry+=" / 費用・RR条件未達";}
  if(p.pCandidate) entry+=" / SL "+DoubleToString(p.stop,_Digits)+" / TP2 "+DoubleToString(p.tp2,_Digits);
 }
 string quote="観測 "+TimeToString(tick.time,TIME_SECONDS)+" Bid "+DoubleToString(tick.bid,_Digits)+" / Ask "+DoubleToString(tick.ask,_Digits)+" / spread "+DoubleToString((tick.ask-tick.bid)/_Point,1)+"pt";
 string bandState=!showBands?"反転帯 OFF":"反転帯 "+IntegerToString(painted)+"件 / 価格範囲内 "+IntegerToString(visibleBands)+"件（形成元 M5/M15/H1/H4・表示足）";
 if(showBands && painted==0) bandState+=holds!=""?" / 取得・品質の保留あり":" / 画面内の表示候補なし";
 bandState+="\n解消帯 "+(!showBands||!showRetired?"OFF":IntegerToString(retiredPainted)+"件 / 各足直近最大"+IntegerToString(RetiredZonesPerFrame)+"件・点線は解消時刻まで");
 if(zoneDrawError!="") holds+=zoneDrawError+"\n";
 BandCaption(painted);PaintSignals();PaintProfile();PaintSessionProfile();RefreshEarly();PaintEarly(true);
 Panel("MT5 1.0.0-home.28-preview.1 | "+_Symbol+" | broker時刻 / 銘柄別独立版 "+ChartBasis()+"\n"+current+"\n"+response+"\n"+entry+"\n"+volume+"\n"+quote+"\n{LIVE_COST}\n"+bandState+"\nEXIT表示 "+IntegerToString(exitLabels)+"組 / 停滞中の集約 "+IntegerToString(exitGroups)+"組（点・保存は全件）\n"+holds+historyNotes+"ニュース自動判定なし / "+(ManualBlackout?"手動P停止中":"Pは研究条件・注文なし")+(ShowFrameDetails?"\n"+status:""));
 ChartRedraw();
}
void SetPlots() {
 for(int i=2;i<5;i++) PlotIndexSetInteger(i,PLOT_DRAW_TYPE,showBB?DRAW_LINE:DRAW_NONE);
 for(int i=5;i<13;i++) PlotIndexSetInteger(i,PLOT_DRAW_TYPE,showRibbon?DRAW_LINE:DRAW_NONE);
 for(int i=13;i<19;i++) PlotIndexSetInteger(i,PLOT_DRAW_TYPE,showSignals?DRAW_ARROW:DRAW_NONE);
}
void FillCloud() {
 int n=ArraySize(e20);
 for(int i=0;i<n;i++) {
  int side=showCloud&&r5[i]!=EMPTY_VALUE&&r144[i]!=EMPTY_VALUE?(r5[i]>r144[i]?1:r5[i]<r144[i]?-1:0):0;
  MACloudPair(r5[i],r8[i],side,cloud0a[i],cloud0b[i]);MACloudPair(r8[i],r13[i],side,cloud1a[i],cloud1b[i]);
  MACloudPair(r13[i],r21[i],side,cloud2a[i],cloud2b[i]);MACloudPair(r21[i],r34[i],side,cloud3a[i],cloud3b[i]);
  MACloudPair(r34[i],r55[i],side,cloud4a[i],cloud4b[i]);MACloudPair(r55[i],r89[i],side,cloud5a[i],cloud5b[i]);
  MACloudPair(r89[i],r144[i],side,cloud6a[i],cloud6b[i]);
 }
}
// Writes only this symbol's market data and derived calculations to local MQL5/Files.
// No account, position, login, external request or mail access.
string JNumber(const double v) {return v==EMPTY_VALUE||!MathIsValidNumber(v)?"null":DoubleToString(v,12);}
string JBool(const bool b) {return b?"true":"false";}
string CostJson(const MACostRecord &cost) {
 return "{\"available\":"+JBool(cost.ready)+",\"basis\":\""+cost.basis+"\",\"spreadPrice\":"+JNumber(cost.spreadPrice)+",\"commissionPrice\":"+JNumber(cost.commissionPrice)+",\"totalBps\":"+JNumber(cost.bps)+",\"observedServerTime\":"+IntegerToString((long)cost.observedAt)+",\"commissionObservedServerTime\":"+IntegerToString((long)cost.commissionObservedAt)+",\"reason\":\""+MAJsonEscape(cost.reason)+"\"}";
}
string ResponseJson(const MAResponseRow &r) {
 return "{\"version\":\"closed-response-v1\",\"pressure\":"+IntegerToString(r.pressure)+",\"heldDirection\":"+IntegerToString(r.held)+",\"ribbon\":"+IntegerToString(r.ribbon)+",\"side\":"+IntegerToString(r.side)+",\"phase\":"+IntegerToString(r.phase)+",\"reference\":"+(r.side!=0?JNumber(r.reference):"null")+",\"fixedPad\":"+(r.side!=0?JNumber(r.pad):"null")+",\"brokenServerTime\":"+IntegerToString((long)r.brokenAt)+",\"changedServerTime\":"+IntegerToString((long)r.changedAt)+",\"expiresServerTime\":"+IntegerToString((long)r.expiresAt)+",\"closedServerTime\":"+IntegerToString((long)r.closedAt)+",\"observationOnly\":true}";
}
string ImportanceJson(const MAZonePriority &q) {
 if(!q.available) return "{\"version\":\"zone-importance-v1\",\"available\":false}";
 return "{\"version\":\"zone-importance-v1\",\"available\":true,\"role\":{\"order\":"+IntegerToString(q.role)+",\"label\":\""+MAImportanceRoleLabel(q.role)+"\"},\"score\":"+IntegerToString(q.score)+",\"grade\":\""+(q.grade==2?"high":q.grade==1?"medium":"support")+"\",\"partial\":"+JBool(q.partial)+
  ",\"parts\":{\"timeframe\":"+IntegerToString(q.tfPoints)+",\"volume\":"+IntegerToString(q.volPoints)+",\"displacement\":"+IntegerToString(q.bodyPoints)+",\"structure\":"+IntegerToString(q.structurePoints)+",\"freshness\":"+IntegerToString(q.freshPoints)+"},\"formation\":{\"confirmedServerTime\":"+IntegerToString((long)q.formationAt)+",\"displacementClosedServerTime\":"+IntegerToString((long)q.displacementAt)+",\"relativeVolume\":"+JNumber(q.relativeVolume)+",\"volumeBasis\":\""+MAVolumeName(VolumeBasis)+"\",\"baselinePeriod\":21,\"baselineBars\":"+IntegerToString(q.baselineBars)+",\"bodyATR\":"+JNumber(q.bodyATR)+",\"structureBreak\":"+JBool(q.structure)+"},\"current\":{\"observedThroughServerTime\":"+IntegerToString((long)q.observedThrough)+",\"visits\":"+IntegerToString(q.visits)+"},\"observationOnly\":true,\"sessionNormalized\":false}";
}
string DayMapJson() {
 string json="{\"version\":\"previous-session-map-v1\",\"available\":"+JBool(dayMapReady)+",\"observationOnly\":true,\"reconstructed\":true,\"cutoffServerTime\":"+IntegerToString((long)dayMapCutoff)+",\"source\":\"BROKER_NATIVE_D1\",\"priceBasis\":\""+ChartBasis()+"\",\"historyBarsPerFrame\":220,\"coverage\":\""+MAJsonEscape(dayMapCoverage)+"\",\"previous\":{\"startServerTime\":"+IntegerToString((long)dayMapPreviousStart)+",\"high\":"+JNumber(dayMapHigh)+",\"low\":"+JNumber(dayMapLow)+",\"midpoint\":"+JNumber(dayMapMid)+"},\"entries\":[";
 for(int i=0;i<ArraySize(dayMapEntries)&&dayMapReady;i++) {MADayEntry e=dayMapEntries[i];if(i>0) json+=",";
  json+="{\"frame\":\""+e.zone.frame+"\",\"seconds\":"+IntegerToString(e.zone.seconds)+",\"kind\":\""+MAKind(e.zone.kind)+"\",\"side\":"+IntegerToString(e.zone.side)+",\"low\":"+JNumber(e.zone.low)+",\"high\":"+JNumber(e.zone.high)+",\"formedServerTime\":"+IntegerToString((long)e.zone.formed)+",\"importanceAtCutoff\":"+ImportanceJson(e.importance)+",\"current\":{\"status\":\""+MADayStatus(e.status)+"\",\"visits\":"+IntegerToString(e.visits)+",\"changedServerTime\":"+IntegerToString((long)e.changedAt)+",\"throughServerTime\":"+IntegerToString((long)e.through)+"}}";
 }
 return json+"]}";
}
void ExportFrameContext(const int file,const MqlRates &c[],const MAFlowRow &rows[],const bool ready,const ENUM_TIMEFRAMES tf) {
 MAResponseRow rs[];if(ready) MAResponse(c,rows,PeriodSeconds(tf),rs);int n=ArraySize(rs);
 AiWrite(file,",\"response\":"+(n>0?ResponseJson(rs[n-1]):"null")+",\"responseEvents\":[");
 int written=0;
 for(int i=0;i<n;i++) if(rs[i].side!=0&&(i==0||rs[i].changedAt!=rs[i-1].changedAt)) {if(written++>0) AiWrite(file,",");AiWrite(file,ResponseJson(rs[i]));}
 AiWrite(file,"],\"zones\":[");MAZone zs[];MAImportanceFact facts[];if(ready) {MAAnalyze(c,PeriodSeconds(tf),FrameName(tf),zs);MAImportancePrepare(c,VolumeBasis,facts);}
 for(int i=0;i<ArraySize(zs);i++) {
  MAZone z=zs[i];if(i>0) AiWrite(file,",");
  MAZonePriority priority=MAImportanceEvaluate(c,facts,z);
  string id=z.frame+":"+MAKind(z.kind)+":"+IntegerToString(z.side)+":"+IntegerToString((long)z.formed)+":"+DoubleToString(z.low,_Digits)+":"+DoubleToString(z.high,_Digits);
  AiWrite(file,"{\"id\":\""+id+"\",\"kind\":\""+MAKind(z.kind)+"\",\"side\":"+IntegerToString(z.side)+",\"frame\":\""+z.frame+"\",\"seconds\":"+IntegerToString(z.seconds)+",\"low\":"+JNumber(z.low)+",\"high\":"+JNumber(z.high)+",\"formedServerTime\":"+IntegerToString((long)z.formed)+",\"active\":"+JBool(z.active)+",\"visits\":"+IntegerToString(z.visits)+",\"retiredServerTime\":"+IntegerToString((long)z.retiredAt)+",\"retiredReason\":"+IntegerToString(z.retiredReason)+",\"withdrawalClose\":"+JNumber(z.side>0?z.low:z.high)+",\"importance\":"+ImportanceJson(priority)+"}");
 }
 AiWrite(file,"],\"contextBasis\":\"RECONSTRUCTED_FROM_THIS_EXPORT_CLOSED_BARS_NOT_A_CONTEMPORANEOUS_SIGNAL_LEDGER\"");
}
// Optional detail for AI saves. Never feeds display/trading state.
// Read native TFs directly; a missing/partial history is not a sideways vote.
string ExtraFrameJson(const ENUM_TIMEFRAMES tf,const datetime cutoff) {
 int sec=PeriodSeconds(tf),want=MathMin(HistoryBars,480);
 string head="{\"frame\":\""+FrameName(tf)+"\",\"seconds\":"+IntegerToString(sec);
 string missing=head+",\"ready\":false,\"closedServerTime\":null,\"ribbon\":null,\"structure\":null}";
 if(sec<=0||ArraySize(weeklySessions)==0||!TerminalInfoInteger(TERMINAL_CONNECTED)) return missing;
 MqlRates raw[];ArraySetAsSeries(raw,false);
 if(aiAutomaticWrite) {want=AiCachedBars(tf,want);if(want<144) return missing;}
 int n=CopyRates(_Symbol,tf,1,want,raw);
 if(n<144||!SeriesInfoInteger(_Symbol,tf,SERIES_SYNCHRONIZED)||!MAValid(raw)) return missing;
 datetime end=raw[n-1].time+sec;
 if(end>cutoff||cutoff-end>sec+(tf==PERIOD_W1?259200:0)||iTime(_Symbol,tf,1)!=raw[n-1].time) return missing;
 int priorChecks=nativeGapChecks,start=NativeHistoryStart(raw,sec);nativeGapChecks=priorChecks;
 if(start<0||n-start<144) return missing;
 MqlRates usable[];ArraySetAsSeries(usable,false);
 if(ArrayCopy(usable,raw,0,start,n-start)!=n-start) return missing;
 MAFlowRow rows[];
 if(!MAFlow(usable,MA_NO_VOLUME,rows)||ArraySize(rows)!=n-start) return missing;
 MAFlowRow last=rows[ArraySize(rows)-1];
 if(!last.ready||last.time+sec!=end) return missing;
 return head+",\"ready\":true,\"closedServerTime\":"+IntegerToString((long)end)+",\"calculationBars\":"+IntegerToString(n-start)+",\"ribbon\":"+IntegerToString(last.ribbon)+",\"structure\":"+IntegerToString(last.structure)+"}";
}
string ExtraContextJson(const datetime cutoff) {
 ENUM_TIMEFRAMES extra[]={PERIOD_M2,PERIOD_M3,PERIOD_M4,PERIOD_M6,PERIOD_M10,PERIOD_M12,PERIOD_M20,PERIOD_M30,PERIOD_H2,PERIOD_H3,PERIOD_H6,PERIOD_H8,PERIOD_H12,PERIOD_W1};
 string out="[";
 for(int i=0;i<ArraySize(extra);i++) {
  if(i>0) out+=",";
  out+=ExtraFrameJson(extra[i],cutoff);
 }
 return out+"]";
}
void ExportAnalysis() {RunAiExport(false);}

bool WriteAiSnapshot(const int file,const datetime expectedClose) {
 if(!aiAutomaticWrite) {RefreshBrokerCommissions();ReadSessions();RefreshDayMap();RefreshMorningMap();RefreshTurn();}
 string symbol=MAJsonEscape(_Symbol);
 MqlTick quote;ZeroMemory(quote);bool quoted=SymbolInfoTick(_Symbol,quote);
 datetime exportCutoff=TimeTradeServer();
 datetime barCutoff=aiAutomaticWrite?exportCutoff:TimeCurrent();
 AiWrite(file,"{\"version\":\"1.0.0-home.28-preview.1\",\"symbol\":\""+symbol+"\",\"clock\":\"BROKER_WALL_CLOCK_NOT_UTC\",\"exportedServerTime\":"+IntegerToString((long)exportCutoff)+",\"connected\":"+JBool((bool)TerminalInfoInteger(TERMINAL_CONNECTED))+",\"bid\":"+(quoted?JNumber(quote.bid):"null")+",\"ask\":"+(quoted?JNumber(quote.ask):"null")+",\"quoteTime\":"+(quoted?IntegerToString((long)quote.time):"null")+",\"assumedCostBps\":"+(PCostMode==MA_FIXED_BPS?JNumber(AssumedRoundTripCostBps):"null")+",\"volumeBasis\":\""+MAVolumeName(VolumeBasis)+"\",\"aggressorDelta\":null,\"cvd\":null,\"sessions\":[");
 for(int s=0;s<ArraySize(weeklySessions);s++) {
  if(s>0) AiWrite(file,",");
  AiWrite(file,"{\"weekday\":"+IntegerToString(weeklySessions[s].weekday)+",\"startSeconds\":"+IntegerToString(weeklySessions[s].start)+",\"stopSeconds\":"+IntegerToString(weeklySessions[s].stop)+"}");
 }
 AiWrite(file,"],\"digits\":"+IntegerToString(_Digits)+",\"point\":"+JNumber(_Point)+",\"tickSize\":"+JNumber(SymbolInfoDouble(_Symbol,SYMBOL_TRADE_TICK_SIZE))+",\"chartPriceBasis\":\""+ChartBasis()+"\",\"baseCurrency\":\""+MAJsonEscape(SymbolInfoString(_Symbol,SYMBOL_CURRENCY_BASE))+"\",\"profitCurrency\":\""+MAJsonEscape(SymbolInfoString(_Symbol,SYMBOL_CURRENCY_PROFIT))+"\",\"spreadBpsNow\":"+(quoted?JNumber(MASpreadBps(quote.bid,quote.ask)):"null")+",\"costModel\":\""+(PCostMode==MA_BROKER_AUTO?"broker-spread-v1":"manual-fixed-bps-v1")+"\",\"commissionRulesReported\":"+IntegerToString(brokerCommissionCount)+",\"commissionObservedServerTime\":"+IntegerToString((long)brokerCommissionObservedAt)+",\"commissionApiError\":"+IntegerToString(brokerCommissionError)+",\"commissionSchedule\":\""+MAJsonEscape(brokerCommissionKey)+"\",\"historicalCommissionScheduleKnown\":false,\"costLimitations\":\"Recorded bar spread for confirmed P; current commission schedule reconstructed, not historical proof. Future slippage, exit spread and swaps unknown.\",\"planPriceDigits\":"+IntegerToString(MAPlanDigits(_Digits))+",\"dayMap\":"+DayMapJson()+",\"morningMap\":"+MorningJson()+",\"earlyAlerts\":");
 if(!aiAutomaticWrite) RefreshEarly();
 ExportEarly(file);AiWrite(file,",\"frames\":[");
 ENUM_TIMEFRAMES frames[]={PERIOD_M1,PERIOD_M5,PERIOD_M15,PERIOD_H1,PERIOD_H4,PERIOD_D1};
 for(int f=0;f<6;f++) {
  if(!aiWriteOK||IsStopped()) return false;
  if(f>0) AiWrite(file,",");MqlRates c[];MAFlowRow rows[];
  bool ready=FrameRates(frames[f],c,HistoryBars,60);MqlRates raw[];ArrayCopy(raw,lastRawRates);int seed=historySeedStart;
  if(ready) {ready=MAFlow(c,VolumeBasis,rows);MAAlign(rows,PeriodSeconds(frames[f]),hourFlow);}
  if(aiAutomaticWrite&&(!ready||ArraySize(c)<1||c[ArraySize(c)-1].time+PeriodSeconds(frames[f])>exportCutoff||
     (frames[f]==PERIOD_M1&&c[ArraySize(c)-1].time+60!=expectedClose))) return false;
  MAProfile profile;ZeroMemory(profile);if(ready) profile=MAProfileLevels(c,VolumeBasis);
  AiWrite(file,"{\"frame\":\""+FrameName(frames[f])+"\",\"seconds\":"+IntegerToString(PeriodSeconds(frames[f]))+",\"ready\":"+JBool(ready)+",\"quality\":\""+quality+"\",\"requestedBars\":"+IntegerToString(HistoryBars)+",\"copiedBars\":"+IntegerToString(historyCopied)+",\"seedStartIndex\":"+IntegerToString(seed)+",\"calculationBars\":"+IntegerToString(ready?ArraySize(c):0)+",\"rangeProfileApproximation\":["+(profile.available?JNumber(profile.poc)+","+JNumber(profile.val)+","+JNumber(profile.vah):"null,null,null")+"],\"bars\":[");
  int written=0;
  for(int i=0;i<ArraySize(raw);i++) {
   if(!aiWriteOK||IsStopped()) return false;
   if(raw[i].time+PeriodSeconds(frames[f])>barCutoff) continue;
   if(written++>0) AiWrite(file,",");MAFlowRow r;ZeroMemory(r);r.e13=EMPTY_VALUE;r.e21=EMPTY_VALUE;
   int index=i-seed;bool derived=ready&&index>=0&&index<ArraySize(rows);
   if(derived) r=rows[index];MAPlan p;ZeroMemory(p);MACostRecord cost;ZeroMemory(cost);cost.bps=EMPTY_VALUE;cost.spreadPrice=EMPTY_VALUE;cost.commissionPrice=EMPTY_VALUE;if(derived) p=CostedPlan(raw[i],r,PeriodSeconds(frames[f]),index+1,ManualBlackout&&i==ArraySize(raw)-1,cost,i==ArraySize(raw)-1);
   AiWrite(file,"{\"cost\":"+CostJson(cost)+",");
   AiWrite(file,"\"time\":"+IntegerToString((long)raw[i].time)+",\"open\":"+JNumber(raw[i].open)+",\"high\":"+JNumber(raw[i].high)+",\"low\":"+JNumber(raw[i].low)+",\"close\":"+JNumber(raw[i].close)+",\"volume\":"+JNumber(MAVolume(raw[i],VolumeBasis))+",\"tickVolume\":"+IntegerToString(raw[i].tick_volume)+",\"realVolume\":"+IntegerToString(raw[i].real_volume)+",\"spreadPoints\":"+IntegerToString(raw[i].spread)+",\"derivedAvailable\":"+JBool(derived)+",\"flowReady\":"+(derived?JBool(r.ready):"null")+",\"ema13\":"+JNumber(r.e13)+",\"ema21\":"+JNumber(r.e21)+",\"atr\":"+(derived?JNumber(r.atr):"null")+",\"adx\":"+(derived?JNumber(r.adx):"null")+",\"direction\":"+(derived&&r.ready?IntegerToString(r.direction):"null")+",\"ribbon\":"+(derived&&r.ready?IntegerToString(r.ribbon):"null")+",\"exitLong\":"+(derived&&r.ready?JBool(r.exitLong):"null")+",\"exitShort\":"+(derived&&r.ready?JBool(r.exitShort):"null")+",\"pullbackConfirmed\":"+(derived&&r.ready?JBool(r.pullbackConfirmed):"null")+",\"pCandidate\":"+(derived&&r.ready?JBool(p.pCandidate):"null")+",\"plan\":"+(derived&&r.ready?"{\"stop\":"+JNumber(p.stop)+",\"tp2\":"+JNumber(p.tp2)+",\"netRR\":"+JNumber(p.netRR)+"}":"null")+"}");
  }
  AiWrite(file,"]");ExportFrameContext(file,c,rows,ready,frames[f]);AiWrite(file,"}");
 }
 if(!aiAutomaticWrite) {SaveTurn();SavePDisplayTrace();}
 AiWrite(file,"],\"pDisplayTrace\":"+PDisplayJson()+",\"heldDirection\":"+TurnJson()+",\"extraContext\":"+ExtraContextJson(exportCutoff)+"}\n");
 return aiWriteOK;
}
void FillPlots(const int total,const datetime &time[]) {
 ArrayInitialize(e20,EMPTY_VALUE);ArrayInitialize(e50,EMPTY_VALUE);ArrayInitialize(bm,EMPTY_VALUE);ArrayInitialize(bu,EMPTY_VALUE);ArrayInitialize(bl,EMPTY_VALUE);
 ArrayInitialize(r5,EMPTY_VALUE);ArrayInitialize(r8,EMPTY_VALUE);ArrayInitialize(r13,EMPTY_VALUE);ArrayInitialize(r21,EMPTY_VALUE);ArrayInitialize(r34,EMPTY_VALUE);ArrayInitialize(r55,EMPTY_VALUE);ArrayInitialize(r89,EMPTY_VALUE);ArrayInitialize(r144,EMPTY_VALUE);
 ArrayInitialize(exitBuy,EMPTY_VALUE);ArrayInitialize(exitSell,EMPTY_VALUE);ArrayInitialize(pBuy,EMPTY_VALUE);ArrayInitialize(pSell,EMPTY_VALUE);ArrayInitialize(turnBuy,EMPTY_VALUE);ArrayInitialize(turnSell,EMPTY_VALUE);
 FillCloud(); // all ribbon buffers were cleared, so gaps/forming bars remain zero/zero
 if(!chartAvailable) return;
 int j=0,n=ArraySize(chartFlow);
 for(int i=0;i<total;i++) {
  while(j<n&&chartFlow[j].time<time[i]) j++;if(j>=n) break;if(chartFlow[j].time!=time[i]) continue;
  MAFlowRow r=chartFlow[j];MqlRates b=chartRates[j];e20[i]=r.ema20;e50[i]=r.ema50;
  r5[i]=r.e5;r8[i]=r.e8;r13[i]=r.e13;r21[i]=r.e21;r34[i]=r.e34;r55[i]=r.e55;r89[i]=r.e89;r144[i]=r.e144;
  if(j>=19) {double sum=0,sd=0;for(int k=j-19;k<=j;k++) sum+=chartRates[k].close;double mean=sum/20;for(int k=j-19;k<=j;k++) sd+=MathPow(chartRates[k].close-mean,2);sd=MathSqrt(sd/20);bm[i]=mean;bu[i]=mean+2*sd;bl[i]=mean-2*sd;}
  if(r.exitLong) exitBuy[i]=b.high+r.atr*.2;if(r.exitShort) exitSell[i]=b.low-r.atr*.2;
  MACostRecord cost;MAPlan p=CostedPlan(b,r,PeriodSeconds(),j+1,ManualBlackout&&j==n-1,cost,j==n-1);
  if(p.pCandidate) {if(r.direction>0) pBuy[i]=b.low-r.atr*.2;else pSell[i]=b.high+r.atr*.2;RecordPDisplay(b,r);}
 }
 FillTurnPlots(total,time);FillCloud();
 SavePDisplayTrace();if(pDisplayNeedsPaint) PaintPDisplayTrace();
}
int OnInit() {
 ArrayResize(costMemos,0);nextCommissionRead=0;
 if(!MACoreSelfTest()||!MAFlowSelfTest()||!MAHistorySelfTest()||!MAMorningSelfTest()||!MAEarlySelfTest()||!MATurnSelfTest()) {Print("Multi-Analyzer core self-test failed");return INIT_FAILED;}
 if(_Point<=0 || _Digits<0 || _Digits>12) {Print("銘柄の価格仕様を取得できません");return INIT_FAILED;}
 if(EarlyMode!=MA_EARLY_CLASSIC&&EarlyMode!=MA_EARLY_M3_KEEP&&EarlyMode!=MA_EARLY_M3_ONLY&&EarlyMode!=MA_EARLY_DUAL) return INIT_PARAMETERS_INCORRECT;
 if(EarlyHistoryBars<1000||EarlyHistoryBars>14400||EarlyDisplayCount<1||EarlyDisplayCount>100||EarlyMinimumNoticeRank<0||EarlyMinimumNoticeRank>3||M3MinimumNoticeRank<1||M3MinimumNoticeRank>3||EarlyMinimumDisplayRank<0||EarlyMinimumDisplayRank>3) return INIT_PARAMETERS_INCORRECT;
 if(HistoryBars<220 || HistoryBars>1500 || RetiredZonesPerFrame<0 || RetiredZonesPerFrame>10 || PDisplayTraceCount<1 || PDisplayTraceCount>40 || StringLen(InstanceName)>24||AssumedRoundTripCostBps<0||AssumedRoundTripCostBps>100||MinimumNetRR<=0) return INIT_PARAMETERS_INCORRECT;
 // One Multi-Analyzer per chart: remove only this chart family's stale display objects.
 ObjectsDeleteAll(0,"MAGold_"+IntegerToString(ChartID())+"_");
 prefix="MAGold_"+IntegerToString(ChartID())+"_"+IntegerToString(GetMicrosecondCount())+"_";
 key="MAGold.1.1.preview."+IntegerToString(ChartID())+"."+InstanceName;
 InitPriceAlert();InitAiSettings();
 showBands=GlobalVariableCheck(key+".z")?GlobalVariableGet(key+".z")>0:InitialBands;
 showBB=GlobalVariableCheck(key+".b")?GlobalVariableGet(key+".b")>0:InitialBB;
 showRibbon=GlobalVariableCheck(key+".r")?GlobalVariableGet(key+".r")>0:InitialRibbon;
 showCloud=GlobalVariableCheck(key+".c")?GlobalVariableGet(key+".c")>0:InitialCloud;
 showRetired=GlobalVariableCheck(key+".h")?GlobalVariableGet(key+".h")>0:InitialRetiredZones;
 showSignals=GlobalVariableCheck(key+".s")?GlobalVariableGet(key+".s")>0:InitialSignals;
 // Do not reopen the old home.7 panel from its persisted flag.
 showDetails=InitialDetails;settingsOpen=false;
 showEnvironment=GlobalVariableCheck(key+".env")?GlobalVariableGet(key+".env")>0:InitialEnvironment;
 showWeakZones=GlobalVariableCheck(key+".weakz")?GlobalVariableGet(key+".weakz")>0:InitialWeakZones;
 showCountertrendEarly=GlobalVariableCheck(key+".ctEarly")?GlobalVariableGet(key+".ctEarly")>0:InitialCountertrendEarly;
 showAllZoneFrames=GlobalVariableCheck(key+".af")?GlobalVariableGet(key+".af")>0:InitialAllZoneFrames;
 showZoneLabels=GlobalVariableCheck(key+".zt")?GlobalVariableGet(key+".zt")>0:InitialZoneLabels;
 showMorning=InitialMorningMap; // old individual text-panel toggles do not gate the new information panel
 showSessionProfile=GlobalVariableCheck(key+".homeProfile")?GlobalVariableGet(key+".homeProfile")>0:InitialSessionProfile;
 showDayMap=InitialDayMap;
 showPDisplayTrace=GlobalVariableCheck(key+".pt")?GlobalVariableGet(key+".pt")>0:InitialPDisplayTrace;
 showEarly=GlobalVariableCheck(key+".early")?GlobalVariableGet(key+".early")>0:InitialEarlySignals;
 earlyNotify=GlobalVariableCheck(key+".earlyNotify")?GlobalVariableGet(key+".earlyNotify")>0:InitialEarlyNotifications;
 InitEarly();
 LoadPDisplayTrace();
 InitTurn();
 SetIndexBuffer(0,e20,INDICATOR_DATA);SetIndexBuffer(1,e50,INDICATOR_DATA);
 SetIndexBuffer(2,bm,INDICATOR_DATA);SetIndexBuffer(3,bu,INDICATOR_DATA);SetIndexBuffer(4,bl,INDICATOR_DATA);
 SetIndexBuffer(5,r5,INDICATOR_DATA);SetIndexBuffer(6,r8,INDICATOR_DATA);SetIndexBuffer(7,r13,INDICATOR_DATA);SetIndexBuffer(8,r21,INDICATOR_DATA);SetIndexBuffer(9,r34,INDICATOR_DATA);SetIndexBuffer(10,r55,INDICATOR_DATA);SetIndexBuffer(11,r89,INDICATOR_DATA);SetIndexBuffer(12,r144,INDICATOR_DATA);
 SetIndexBuffer(13,exitBuy,INDICATOR_DATA);SetIndexBuffer(14,exitSell,INDICATOR_DATA);SetIndexBuffer(15,pBuy,INDICATOR_DATA);SetIndexBuffer(16,pSell,INDICATOR_DATA);SetIndexBuffer(17,turnBuy,INDICATOR_DATA);SetIndexBuffer(18,turnSell,INDICATOR_DATA);
 SetIndexBuffer(19,cloud0a,INDICATOR_DATA);SetIndexBuffer(20,cloud0b,INDICATOR_DATA);SetIndexBuffer(21,cloud1a,INDICATOR_DATA);SetIndexBuffer(22,cloud1b,INDICATOR_DATA);
 SetIndexBuffer(23,cloud2a,INDICATOR_DATA);SetIndexBuffer(24,cloud2b,INDICATOR_DATA);SetIndexBuffer(25,cloud3a,INDICATOR_DATA);SetIndexBuffer(26,cloud3b,INDICATOR_DATA);
 SetIndexBuffer(27,cloud4a,INDICATOR_DATA);SetIndexBuffer(28,cloud4b,INDICATOR_DATA);SetIndexBuffer(29,cloud5a,INDICATOR_DATA);SetIndexBuffer(30,cloud5b,INDICATOR_DATA);SetIndexBuffer(31,cloud6a,INDICATOR_DATA);SetIndexBuffer(32,cloud6b,INDICATOR_DATA);
 for(int i=19;i<26;i++) {PlotIndexSetInteger(i,PLOT_DRAW_TYPE,DRAW_FILLING);PlotIndexSetDouble(i,PLOT_EMPTY_VALUE,EMPTY_VALUE);PlotIndexSetInteger(i,PLOT_SHOW_DATA,false);PlotIndexSetString(i,PLOT_LABEL,"EMA ribbon cloud");}
 string labels[]={"EMA5","EMA8","EMA13","EMA21","EMA34","EMA55","EMA89","EMA144","Buy holding EXIT","Sell holding EXIT","P buy (volume basis in panel)","P sell (volume basis in panel)","保持方向 上 (表示足)","保持方向 下 (表示足)"};
 color colors[]={clrCyan,clrDeepSkyBlue,clrDodgerBlue,clrRoyalBlue,clrMediumPurple,clrViolet,clrOrange,clrOrangeRed,clrGold,clrGold,clrLimeGreen,clrTomato,clrAqua,clrDeepPink};
 for(int i=0;i<19;i++) {PlotIndexSetDouble(i,PLOT_EMPTY_VALUE,EMPTY_VALUE);if(i>=5) {PlotIndexSetString(i,PLOT_LABEL,labels[i-5]);PlotIndexSetInteger(i,PLOT_LINE_COLOR,colors[i-5]);PlotIndexSetInteger(i,PLOT_LINE_WIDTH,i>=13?2:1);if(i>=13) PlotIndexSetInteger(i,PLOT_ARROW,i<=14?159:i==16||i==18?234:233);}}
 IndicatorSetInteger(INDICATOR_DIGITS,_Digits);
 IndicatorSetString(INDICATOR_SHORTNAME,"Multi-Analyzer 1.0.0-home.28-preview.1 "+_Symbol+" "+(VolumeBasis==MA_TICK_ACTIVITY?"tick":"real/off")+" [独立B/A/S判定]");
 ApplyPalette();Controls();SetPlots();
 EventSetTimer(2);Refresh(true);return INIT_SUCCEEDED;
}
int OnCalculate(const int rates_total,const int prev_calculated,const datetime &time[],const double &open[],const double &high[],const double &low[],const double &close[],const long &tick_volume[],const long &volume[],const int &spread[]) {
 WatchPriceAlert();ArraySetAsSeries(time,false);Refresh();FillPlots(rates_total,time);return rates_total;
}
void OnTimer() {WatchPriceAlert();Refresh(ArraySize(turnCandidate)>0);RefreshEarly();PaintEarly();SavePDisplayTrace();if(showDetails) Panel(panelText);CheckAiSchedule();}
void OnChartEvent(const int id,const long &lparam,const double &dparam,const string &sparam) {
 if(id==CHARTEVENT_CHART_CHANGE) {ApplyPalette();Controls();int painted=RenderCandidates();BandCaption(painted);PaintSignals();PaintProfile();PaintSessionProfile();RefreshEarly();PaintEarly(true);Panel(panelText);ChartRedraw();return;}
 if(id!=CHARTEVENT_OBJECT_CLICK) return;
 if(ExportPanelClick(sparam)||PriceAlertClick(sparam)) {
  Controls();int painted=RenderCandidates();BandCaption(painted);PaintSignals();Panel(panelText);ChartRedraw();return;
 }
 bool repaint=true;
 if(sparam==prefix+"toggle") {showBands=!showBands;GlobalVariableSet(key+".z",showBands?1:0);}
 else if(sparam==prefix+"bb") {showBB=!showBB;GlobalVariableSet(key+".b",showBB?1:0);}
 else if(sparam==prefix+"ribbon") {showRibbon=!showRibbon;GlobalVariableSet(key+".r",showRibbon?1:0);}
 else if(sparam==prefix+"cloud") {showCloud=!showCloud;GlobalVariableSet(key+".c",showCloud?1:0);}
 else if(sparam==prefix+"retired") {showRetired=!showRetired;GlobalVariableSet(key+".h",showRetired?1:0);}
 else if(sparam==prefix+"frameScope") {showAllZoneFrames=!showAllZoneFrames;GlobalVariableSet(key+".af",showAllZoneFrames?1:0);}
 else if(sparam==prefix+"bandText") {showZoneLabels=!showZoneLabels;GlobalVariableSet(key+".zt",showZoneLabels?1:0);}
 else if(sparam==prefix+"sessionVP") {showSessionProfile=!showSessionProfile;GlobalVariableSet(key+".homeProfile",showSessionProfile?1:0);}
 else if(sparam==prefix+"early") {showEarly=!showEarly;GlobalVariableSet(key+".early",showEarly?1:0);}
 else if(sparam==prefix+"earlyNotify") {earlyNotify=!earlyNotify;GlobalVariableSet(key+".earlyNotify",earlyNotify?1:0);}
 else if(sparam==prefix+"earlyTest") {EarlyNotificationTest();ObjectSetInteger(0,prefix+"earlyTest",OBJPROP_STATE,false);repaint=false;}
 else if(sparam==prefix+"pDisplay") {showPDisplayTrace=!showPDisplayTrace;GlobalVariableSet(key+".pt",showPDisplayTrace?1:0);}
 else if(sparam==prefix+"signals") {showSignals=!showSignals;GlobalVariableSet(key+".s",showSignals?1:0);}
 else if(sparam==prefix+"details") showDetails=!showDetails;
 else if(sparam==prefix+"environment") {showEnvironment=!showEnvironment;GlobalVariableSet(key+".env",showEnvironment?1:0);}
 else if(sparam==prefix+"weakZones") {showWeakZones=!showWeakZones;GlobalVariableSet(key+".weakz",showWeakZones?1:0);}
 else if(sparam==prefix+"counterEarly") {showCountertrendEarly=!showCountertrendEarly;GlobalVariableSet(key+".ctEarly",showCountertrendEarly?1:0);}
 else if(sparam==prefix+"settings") settingsOpen=!settingsOpen;
 else if(sparam==prefix+"export") {ExportAnalysis();ObjectSetInteger(0,prefix+"export",OBJPROP_STATE,false);repaint=false;}
 else return;
 if(repaint) {Controls();SetPlots();Refresh(true);PaintSessionProfile();PaintEarly(true);Panel(panelText);ChartRedraw();}
}
void OnDeinit(const int reason) {
 EventKillTimer();SaveTurn();if(turnLease!=INVALID_HANDLE) FileClose(turnLease);if(earlyLease!=INVALID_HANDLE) FileClose(earlyLease);pDisplayNextSave=0;SavePDisplayTrace();if(pDisplayLease!=INVALID_HANDLE) FileClose(pDisplayLease);if(StringLen(prefix)>0) ObjectsDeleteAll(0,prefix);
}
