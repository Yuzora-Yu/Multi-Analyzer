// Included by the generated home entry point after the ordinary chart helpers.
void RefreshSessionProfile() {
 if(sessionProfile.available&&sessionProfile.cutoff==dayMapCutoff) return;
 ZeroMemory(sessionProfile);sessionProfileQuality="前日M5の同期待ち";
 if(!dayMapReady) return;
 MqlRates c[];ArraySetAsSeries(c,false);
 int n=CopyRates(_Symbol,PERIOD_M5,dayMapPreviousStart,dayMapCutoff-1,c);
 if(n<2||!SeriesInfoInteger(_Symbol,PERIOD_M5,SERIES_SYNCHRONIZED)||!MAValid(c)) return;
 if(NativeHistoryStart(c,300)!=0||MAHistorySessionOverlap(dayMapPreviousStart,c[0].time,weeklySessions)||MAHistorySessionOverlap(c[n-1].time+300,dayMapCutoff,weeklySessions)) {sessionProfileQuality="前日M5の範囲・空白確認待ち";return;}
 if(!MAMorningProfileBuild(c,dayMapPreviousStart,dayMapCutoff,VolumeBasis,sessionProfile)) {sessionProfileQuality="前日出来高・確定足不足（置換なし）";return;}
 if(MathAbs(sessionProfile.high-dayMapHigh)>2*_Point||MathAbs(sessionProfile.low-dayMapLow)>2*_Point) {sessionProfile.available=false;sessionProfileQuality="前日D1とM5の高安不一致";return;}
 sessionProfileQuality="前日M5 "+IntegerToString(n)+"本 / レンジ按分近似";
}
void RefreshMorningMap() {
 if(!dayMapReady) {morningReady=false;sessionProfile.available=false;return;}
 if(morningCutoff!=dayMapCutoff||!morningReady) {
  morningReady=false;morningCutoff=dayMapCutoff;ArrayResize(morningEntries,0);morningCoverage="";
  MqlRates previous[];if(CopyRates(_Symbol,PERIOD_D1,1,1,previous)!=1) return;
  morningAnchor=previous[0].close;
  MADayEntry all[];ENUM_TIMEFRAMES frames[]={PERIOD_M5,PERIOD_M15,PERIOD_H1,PERIOD_H4};bool complete=true;
  for(int f=0;f<4;f++) {
   MqlRates c[];bool ready=DayMapPrefix(frames[f],morningCutoff,c);
   morningCoverage+=(f>0?" / ":"")+FrameName(frames[f])+(ready?" OK":" 不足");
   if(ready) MADayCollect(c,morningCutoff,PeriodSeconds(frames[f]),FrameName(frames[f]),dayMapMid,dayMapHigh-dayMapLow,VolumeBasis,all);else complete=false;
  }
  if(complete) {MAMorningSelect(all,morningAnchor,morningEntries);morningReady=true;}
 }
 for(int i=0;i<ArraySize(morningEntries)&&morningReady;i++) {
  MqlRates c[];ArraySetAsSeries(c,false);int sec=morningEntries[i].zone.seconds;
  ENUM_TIMEFRAMES tf=sec==900?PERIOD_M15:sec==3600?PERIOD_H1:PERIOD_H4;
  if(CopyRates(_Symbol,tf,morningCutoff-sec,TimeCurrent(),c)<=0) {morningEntries[i].status=3;continue;}
  MADayObserve(morningEntries[i],c,morningCutoff,TimeCurrent(),weeklySessions);
 }
 RefreshSessionProfile();
}
string MorningText() {
 if(!morningReady) return "朝ゾーン: 前日確定履歴の確認待ち\n"+morningCoverage;
 string s="朝ゾーン "+TimeToString(morningCutoff,TIME_DATE)+" broker / "+ChartBasis()+(homeLive?"":" / 休場・更新待ち");
 s+="\n前日 高 "+DoubleToString(dayMapHigh,_Digits)+" / 半 "+DoubleToString(dayMapMid,_Digits)+" / 安 "+DoubleToString(dayMapLow,_Digits);
 for(int i=0;i<ArraySize(morningEntries);i++) {
  MADayEntry e=morningEntries[i];
  s+="\n"+(e.zone.side>0?"下 買":"上 売")+e.zone.frame+" "+MAKind(e.zone.kind)+" "+DoubleToString(e.zone.low,_Digits)+"–"+DoubleToString(e.zone.high,_Digits)+" / "+MADayStatus(e.status)+" / 元再訪"+IntegerToString(e.zone.visits);
 }
 if(ArraySize(morningEntries)==0) s+="\n該当する前日候補なし";
 if(sessionProfile.available) s+="\n前日VP POC "+DoubleToString(sessionProfile.poc,_Digits)+" / VA "+DoubleToString(sessionProfile.val,_Digits)+"–"+DoubleToString(sessionProfile.vah,_Digits);
 else s+="\n前日VP: "+sessionProfileQuality;
 return s+"\n固定した観察帯／当日の解消を追跡。反転成立ではない。";
}
void PaintSessionProfile() {
 ObjectsDeleteAll(0,prefix+"homeVP.");
 if(!showSessionProfile||!sessionProfile.available) return;
 int width=(int)ChartGetInteger(0,CHART_WIDTH_IN_PIXELS),height=(int)ChartGetInteger(0,CHART_HEIGHT_IN_PIXELS,0),right=width-76;
 if(right<100||height<160) return;
 double maximum=0;for(int j=0;j<MA_MORNING_BINS;j++) maximum=MathMax(maximum,sessionProfile.bins[j]);if(maximum<=0) return;
 datetime t=iTime(_Symbol,(ENUM_TIMEFRAMES)_Period,0);
 for(int j=0;j<MA_MORNING_BINS;j++) {
  int x,y1,y2;if(!ChartTimePriceToXY(0,0,t,sessionProfile.low+j*sessionProfile.step,x,y1)||!ChartTimePriceToXY(0,0,t,sessionProfile.low+(j+1)*sessionProfile.step,x,y2)) continue;
  int top=(int)MathMax(PanelTop(),MathMin(y1,y2)),bottom=(int)MathMin(height-18,MathMax(y1,y2));if(bottom<=top) continue;
  int w=(int)MathMax(1,80*sessionProfile.bins[j]/maximum);
  string id=prefix+"homeVP.bin"+IntegerToString(j);ObjectCreate(0,id,OBJ_RECTANGLE_LABEL,0,0,0);
  color col=j==sessionProfile.pocIndex?(LightChart()?C'239,169,67':C'183,112,28'):(sessionProfile.low+(j+.5)*sessionProfile.step>=morningAnchor?(LightChart()?C'197,213,245':C'42,64,107'):(LightChart()?C'177,228,201':C'28,88,64'));
  ObjectSetInteger(0,id,OBJPROP_XDISTANCE,right-w);ObjectSetInteger(0,id,OBJPROP_YDISTANCE,top);
  ObjectSetInteger(0,id,OBJPROP_XSIZE,w);ObjectSetInteger(0,id,OBJPROP_YSIZE,bottom-top);
  ObjectSetInteger(0,id,OBJPROP_BGCOLOR,col);ObjectSetInteger(0,id,OBJPROP_BORDER_COLOR,col);
  ObjectSetInteger(0,id,OBJPROP_BACK,true);ObjectSetInteger(0,id,OBJPROP_SELECTABLE,false);ObjectSetInteger(0,id,OBJPROP_ZORDER,0);
  ObjectSetString(0,id,OBJPROP_TOOLTIP,"前日VP "+DoubleToString(sessionProfile.low+j*sessionProfile.step,_Digits)+"–"+DoubleToString(sessionProfile.low+(j+1)*sessionProfile.step,_Digits)+" | "+DoubleToString(sessionProfile.bins[j],1)+" activity / "+MAVolumeName(VolumeBasis)+" | 前日M5レンジへ按分・実注文ではない");
 }
}
string MorningJson() {
 string s="{\"version\":\"home-morning-map-v1\",\"available\":"+JBool(morningReady)+",\"observationOnly\":true,\"reconstructed\":true,\"cutoffServerTime\":"+IntegerToString((long)morningCutoff)+",\"anchorPreviousClose\":"+JNumber(morningAnchor)+",\"coverage\":\""+MAJsonEscape(morningCoverage)+"\",\"entries\":[";
 for(int i=0;i<ArraySize(morningEntries)&&morningReady;i++) {
  MADayEntry e=morningEntries[i];if(i>0) s+=",";
  s+="{\"frame\":\""+e.zone.frame+"\",\"seconds\":"+IntegerToString(e.zone.seconds)+",\"kind\":\""+MAKind(e.zone.kind)+"\",\"side\":"+IntegerToString(e.zone.side)+",\"low\":"+JNumber(e.zone.low)+",\"high\":"+JNumber(e.zone.high)+",\"formedServerTime\":"+IntegerToString((long)e.zone.formed)+",\"visitsAtCutoff\":"+IntegerToString(e.zone.visits)+",\"importanceAtCutoff\":"+ImportanceJson(e.importance)+",\"current\":{\"status\":\""+MADayStatus(e.status)+"\",\"visits\":"+IntegerToString(e.visits)+",\"throughServerTime\":"+IntegerToString((long)e.through)+",\"changedServerTime\":"+IntegerToString((long)e.changedAt)+"}}";
 }
 s+="],\"previousSessionProfile\":{\"available\":"+JBool(sessionProfile.available)+",\"source\":\"BROKER_NATIVE_M5_RANGE_ALLOCATION\",\"volumeBasis\":\""+MAVolumeName(VolumeBasis)+"\",\"quality\":\""+MAJsonEscape(sessionProfileQuality)+"\",\"startServerTime\":"+IntegerToString((long)sessionProfile.start)+",\"cutoffServerTime\":"+IntegerToString((long)sessionProfile.cutoff)+",\"bars\":"+IntegerToString(sessionProfile.bars)+",\"poc\":"+(sessionProfile.available?JNumber(sessionProfile.poc):"null")+",\"val\":"+(sessionProfile.available?JNumber(sessionProfile.val):"null")+",\"vah\":"+(sessionProfile.available?JNumber(sessionProfile.vah):"null")+",\"low\":"+JNumber(sessionProfile.low)+",\"step\":"+JNumber(sessionProfile.step)+",\"totalActivity\":"+JNumber(sessionProfile.total)+",\"bins\":[";
 for(int j=0;j<MA_MORNING_BINS&&sessionProfile.available;j++) {if(j>0) s+=",";s+=JNumber(sessionProfile.bins[j]);}
 return s+"]}}";
}
