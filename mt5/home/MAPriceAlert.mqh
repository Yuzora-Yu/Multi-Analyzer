#ifndef MA_PRICE_ALERT
#define MA_PRICE_ALERT

string priceAlertKey="",priceAlertNote="";
double priceAlertLevel=0; // Positive watches an upward reach. Negative watches a downward reach.

double MAPriceAlertPrice(string text,const double step,const int digits) {
 StringTrimLeft(text);StringTrimRight(text);
 if(StringLen(text)==0||StringLen(text)>32||step<=0) return 0;
 bool dot=false,number=false;
 for(int i=0;i<StringLen(text);i++) {
  int ch=StringGetCharacter(text,i);
  if(ch==46&&!dot) {dot=true;continue;}
  if(ch<48||ch>57) return 0;
  number=true;
 }
 if(!number) return 0;
 double value=StringToDouble(text);
 if(value<=0||!MathIsValidNumber(value)||!MathIsValidNumber(value/step)) return 0;
 double aligned=NormalizeDouble(MathRound(value/step)*step,digits);
 return aligned>0&&MathAbs(aligned-value)<=MathMax(1e-10,step*1e-6)?aligned:0;
}

double MAPriceAlertLevel(const double price,const double current,const double point) {
 if(price<=0||current<=0||point<=0||MathAbs(price-current)<point*.5) return 0;
 return price>current?price:-price;
}

bool MAPriceAlertReached(const double level,const double quote) {
 return quote>0&&(level>0?quote>=level:level<0&&quote<=-level);
}

void InitPriceAlert() {
 priceAlertOpen=false;priceAlertNote="";priceAlertLevel=0;
 priceAlertKey="MA.Price.v1."+IntegerToString(ChartID())+"."+EarlyHash(_Symbol+"|"+InstanceName+"|"+ChartBasis());
 double stored;
 if(GlobalVariableGet(priceAlertKey,stored)&&MathIsValidNumber(stored)) priceAlertLevel=stored;
}

bool StorePriceAlert(const double level) {
 if(GlobalVariableSet(priceAlertKey,level)==0) return false;
 GlobalVariablesFlush();
 priceAlertLevel=level;
 return true;
}

bool PriceAlertQuote(MqlTick &tick) {
 if(MQLInfoInteger(MQL_TESTER)||!TerminalInfoInteger(TERMINAL_CONNECTED)||!SymbolInfoTick(_Symbol,tick)) return false;
 datetime now=TimeTradeServer();
 return tick.time>0&&tick.time<=now&&now-tick.time<120&&ChartQuote(tick)>0&&SessionOpen(now);
}

string PriceAlertStatus() {
 if(priceAlertLevel==0) return priceAlertNote!=""?priceAlertNote:"価格を入力 ("+ChartBasis()+")";
 return (priceAlertLevel>0?"↑ ":"↓ ")+DoubleToString(MathAbs(priceAlertLevel),_Digits)+" "+ChartBasis()+" 待機中";
}

void PlacePriceAlertObject(const string name,const ENUM_OBJECT kind,const int x,const int y,const int width,const int height) {
 if(ObjectFind(0,name)<0) ObjectCreate(0,name,kind,0,0,0);
 ObjectSetInteger(0,name,OBJPROP_CORNER,CORNER_LEFT_UPPER);
 ObjectSetInteger(0,name,OBJPROP_XDISTANCE,x);ObjectSetInteger(0,name,OBJPROP_YDISTANCE,y);
 ObjectSetInteger(0,name,OBJPROP_XSIZE,width);ObjectSetInteger(0,name,OBJPROP_YSIZE,height);
 ObjectSetInteger(0,name,OBJPROP_COLOR,LightChart()?C'30,41,59':clrWhite);
 ObjectSetInteger(0,name,OBJPROP_BGCOLOR,LightChart()?C'245,248,252':C'30,41,59');
 ObjectSetInteger(0,name,OBJPROP_BORDER_COLOR,LightChart()?C'148,163,184':clrSlateGray);
 ObjectSetInteger(0,name,OBJPROP_FONTSIZE,9);ObjectSetString(0,name,OBJPROP_FONT,"Meiryo");
 ObjectSetInteger(0,name,OBJPROP_SELECTABLE,false);ObjectSetInteger(0,name,OBJPROP_ZORDER,kind==OBJ_RECTANGLE_LABEL?9999:10010);
}

void PaintPriceAlert() {
 string field=prefix+"priceForm.",line=prefix+"priceLevel";
 if(priceAlertLevel==0) ObjectDelete(0,line);
 else {
  if(ObjectFind(0,line)<0) ObjectCreate(0,line,OBJ_HLINE,0,0,MathAbs(priceAlertLevel));
  ObjectSetDouble(0,line,OBJPROP_PRICE,MathAbs(priceAlertLevel));
  ObjectSetInteger(0,line,OBJPROP_COLOR,LightChart()?C'98,78,156':C'188,166,235');
  ObjectSetInteger(0,line,OBJPROP_STYLE,STYLE_DOT);ObjectSetInteger(0,line,OBJPROP_SELECTABLE,false);
  ObjectSetString(0,line,OBJPROP_TOOLTIP,"価格通知 "+PriceAlertStatus());
 }
 ObjectSetString(0,prefix+"priceAlert",OBJPROP_TOOLTIP,PriceAlertStatus());
 if(!priceAlertOpen) {ObjectsDeleteAll(0,field);return;}
 int width=(int)MathMin(300,ChartGetInteger(0,CHART_WIDTH_IN_PIXELS)-16),y=PriceAlertTop();
 if(width<174) {ObjectsDeleteAll(0,field);return;}
 PlacePriceAlertObject(field+"box",OBJ_RECTANGLE_LABEL,8,y,width,80);
 PlacePriceAlertObject(field+"status",OBJ_LABEL,16,y+3,width-16,20);
 ObjectSetString(0,field+"status",OBJPROP_TEXT,priceAlertNote!=""?priceAlertNote:PriceAlertStatus());
 string edit=field+"input";
 bool newInput=ObjectFind(0,edit)<0;
 PlacePriceAlertObject(edit,OBJ_EDIT,16,y+24,width-16,22);
 ObjectSetInteger(0,edit,OBJPROP_READONLY,false);
 if(newInput) ObjectSetString(0,edit,OBJPROP_TEXT,priceAlertLevel!=0?DoubleToString(MathAbs(priceAlertLevel),_Digits):"");
 string names[]={"set","clear","close"},labels[]={"設定","解除","閉じる"};
 int w=(width-28)/3;
 for(int i=0;i<3;i++) {
  string id=field+names[i];
  PlacePriceAlertObject(id,OBJ_BUTTON,16+i*(w+6),y+52,w,22);
  ObjectSetInteger(0,id,OBJPROP_STATE,false);ObjectSetString(0,id,OBJPROP_TEXT,labels[i]);
 }
}

void ArmPriceAlert(const string text) {
 double step=SymbolInfoDouble(_Symbol,SYMBOL_TRADE_TICK_SIZE);
 double price=MAPriceAlertPrice(text,step>0?step:_Point,_Digits);
 if(price==0) {priceAlertNote="有効な価格を入力";return;}
 MqlTick tick;
 if(!PriceAlertQuote(tick)) {priceAlertNote="現在値を取得できません";return;}
 double level=MAPriceAlertLevel(price,ChartQuote(tick),_Point);
 if(level==0) {priceAlertNote="現在値と別の価格を入力";return;}
 if(!StorePriceAlert(level)) {priceAlertNote="設定を保存できません";return;}
 priceAlertNote="";
 priceAlertOpen=false;
}

bool PriceAlertClick(const string name) {
 string field=prefix+"priceForm.";
 if(name==prefix+"priceAlert") {priceAlertOpen=!priceAlertOpen;priceAlertNote="";}
 else if(name==field+"close"&&priceAlertOpen) {priceAlertOpen=false;priceAlertNote="";}
 else if(name==field+"set"&&priceAlertOpen) ArmPriceAlert(ObjectGetString(0,field+"input",OBJPROP_TEXT));
 else if(name==field+"clear"&&priceAlertOpen) {
  if(StorePriceAlert(0)) {priceAlertOpen=false;priceAlertNote="解除済み";}
  else priceAlertNote="解除を保存できません";
 } else return false;
 return true;
}

void WatchPriceAlert() {
 if(priceAlertLevel==0) return;
 MqlTick tick;
 if(!PriceAlertQuote(tick)||!MAPriceAlertReached(priceAlertLevel,ChartQuote(tick))) return;
 double level=priceAlertLevel;
 if(!GlobalVariableSetOnCondition(priceAlertKey,0,level)) {
  double stored=0;
  if(GlobalVariableGet(priceAlertKey,stored)&&MathIsValidNumber(stored)&&stored!=level) {
   priceAlertLevel=stored;Controls();ChartRedraw();
  }
  return;
 }
 GlobalVariablesFlush();priceAlertLevel=0;
 priceAlertNote="到達 "+DoubleToString(MathAbs(level),_Digits)+" "+ChartBasis();
 Controls();ChartRedraw();
 Alert(_Symbol," 価格通知 ",level>0?"↑ ":"↓ ",DoubleToString(MathAbs(level),_Digits)," ",ChartBasis(),
  " / 観測値 ",DoubleToString(ChartQuote(tick),_Digits)," / ",TimeToString(tick.time,TIME_SECONDS)," broker");
}

#endif
