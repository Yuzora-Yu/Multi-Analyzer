#ifndef MA_TURN_CORE
#define MA_TURN_CORE
// Held-direction stream v1. Same MAFlow thresholds, independent persistent seed.
// Never used by P, EXIT, BULL/BEAR, costs or notification decisions.
struct MATurnState {
 long count,lastSwitch;
 datetime first,last;
 double ema[8],sum[8],trSum,plusSum,minusSum,tw,pw,mw,dxSum,adx;
 double hi,hiPrevious,lo,loPrevious;
 int direction,votes,pending,recentCount;
 MqlRates recent[7];
};
struct MATurnRow {
 MqlRates bar;
 double atr,adx,width,e5,e144;
 int direction,structure,ribbon;
 bool ready,switched,bootstrap;
 datetime observedServer,observedUTC,displayBar;
};
bool MATurnBarValid(const MqlRates &b) {
 return b.time>0&&MathIsValidNumber(b.open)&&MathIsValidNumber(b.high)&&MathIsValidNumber(b.low)&&MathIsValidNumber(b.close)&&b.low>0&&b.high>=MathMax(b.open,b.close)&&b.low<=MathMin(b.open,b.close);
}
bool MATurnSame(const MqlRates &a,const MqlRates &b) {
 // Volume and spread do not enter held-direction calculation.
 return a.time==b.time&&a.open==b.open&&a.high==b.high&&a.low==b.low&&a.close==b.close;
}
void MATurnReset(MATurnState &s) {ZeroMemory(s);s.lastSwitch=-1000000;}
bool MATurnStep(MATurnState &s,const MqlRates &b,MATurnRow &r) {
 if(!MATurnBarValid(b)||(s.count>0&&b.time<=s.last)) return false;
 ZeroMemory(r);r.bar=b;
 long i=s.count;int periods[]={5,8,13,21,34,55,89,144};
 for(int j=0;j<8;j++) {
  int period=periods[j];double k=2.0/(period+1);
  if(i<period) {s.sum[j]+=b.close;if(i==period-1) s.ema[j]=s.sum[j]/period;}
  else s.ema[j]=b.close*k+s.ema[j]*(1-k);
 }
 double prev=s.recentCount>0?s.recent[s.recentCount-1].close:b.close;
 double tr=MathMax(b.high-b.low,MathMax(MathAbs(b.high-prev),MathAbs(b.low-prev)));
 double up=s.recentCount>0?b.high-s.recent[s.recentCount-1].high:0;
 double down=s.recentCount>0?s.recent[s.recentCount-1].low-b.low:0;
 double pd=up>down&&up>0?up:0,md=down>up&&down>0?down:0,dx=0;
 if(i<14) {s.trSum+=tr;s.plusSum+=pd;s.minusSum+=md;if(i==13) {s.tw=s.trSum/14;s.pw=s.plusSum/14;s.mw=s.minusSum/14;}}
 else {s.tw=(s.tw*13+tr)/14;s.pw=(s.pw*13+pd)/14;s.mw=(s.mw*13+md)/14;}
 if(i>=13&&s.tw>0) {double plus=100*s.pw/s.tw,minus=100*s.mw/s.tw;dx=plus+minus>0?100*MathAbs(plus-minus)/(plus+minus):0;}
 if(i<14) {s.dxSum+=dx;if(i==13) s.adx=s.dxSum/14;}
 else s.adx=(s.adx*13+dx)/14;
 if(s.recentCount==7) {for(int j=1;j<7;j++) s.recent[j-1]=s.recent[j];s.recentCount=6;}
 s.recent[s.recentCount]=b;s.recentCount++;
 // The middle pivot becomes known only after its three right-hand bars close.
 if(s.recentCount==7) {
  bool high=true,low=true;
  for(int j=0;j<7;j++) if(j!=3) {if(s.recent[j].high>=s.recent[3].high) high=false;if(s.recent[j].low<=s.recent[3].low) low=false;}
  if(high) {s.hiPrevious=s.hi;s.hi=s.recent[3].high;}
  if(low) {s.loPrevious=s.lo;s.lo=s.recent[3].low;}
 }
 r.atr=i>=13?s.tw:0;r.adx=s.adx;r.e5=i>=4?s.ema[0]:EMPTY_VALUE;r.e144=i>=143?s.ema[7]:EMPTY_VALUE;r.ready=i>=143&&r.atr>0;
 if(s.hiPrevious>0&&s.loPrevious>0) r.structure=s.hi>s.hiPrevious&&s.lo>s.loPrevious?1:s.hi<s.hiPrevious&&s.lo<s.loPrevious?-1:0;
 if(r.ready) {
  r.ribbon=s.ema[0]>s.ema[7]?1:s.ema[0]<s.ema[7]?-1:0;
  double low=s.ema[0],high=s.ema[0];for(int j=1;j<8;j++) {low=MathMin(low,s.ema[j]);high=MathMax(high,s.ema[j]);}r.width=(high-low)/r.atr;
 }
 bool eligible=r.ready&&r.structure!=0&&r.structure==r.ribbon&&r.adx>=20&&r.width>=.25&&i-s.lastSwitch>=5;
 if(eligible&&r.structure!=s.direction) {s.votes=s.pending==r.structure?s.votes+1:1;s.pending=r.structure;}else {s.votes=0;s.pending=0;}
 if(s.votes>=2) {r.bootstrap=s.direction==0;r.switched=s.direction!=0;s.direction=r.structure;s.lastSwitch=i;s.votes=0;s.pending=0;}
 r.direction=s.direction;if(i==0) s.first=b.time;s.last=b.time;s.count++;
 return true;
}
bool MATurnRemember(MATurnRow &r,const int seconds,const datetime baseline,const datetime server,const datetime utc,const datetime display) {
 if(!r.switched||r.observedServer>0||baseline<=0||r.bar.time+seconds<=baseline||server<r.bar.time+seconds||utc<=0||display<r.bar.time+seconds||display>server||server>=display+seconds) return false;
 r.observedServer=server;r.observedUTC=utc;r.displayBar=display;return true;
}
// Native oracle regression: the new recurrence must match the unchanged MAFlow.
bool MATurnSelfTest() {
 MqlRates c[];ArrayResize(c,1100);MATurnState s;MATurnReset(s);MATurnRow r;
 for(int i=0;i<1100;i++) {ZeroMemory(c[i]);c[i].time=1700000100+i*60;double price=4000+MathSin(i*.071)*9+MathCos(i*.019)*16;c[i].open=price-.2;c[i].close=price;c[i].high=price+1;c[i].low=price-1;c[i].tick_volume=100;}
 MAFlowRow expected[];if(!MAFlow(c,MA_NO_VOLUME,expected)) return false;
 for(int i=0;i<1100;i++) {
  int before=s.direction;if(!MATurnStep(s,c[i],r)) return false;
  if(r.direction!=expected[i].direction||r.switched!=(expected[i].switched&&before!=0)||r.bootstrap!=(expected[i].switched&&before==0)) return false;
  if(i>=143&&(MathAbs(r.e144-expected[i].e144)>1e-9||MathAbs(r.atr-expected[i].atr)>1e-9||MathAbs(r.adx-expected[i].adx)>1e-9)) return false;
 }
 long count=s.count;if(MATurnStep(s,c[1099],r)||s.count!=count) return false;
 return true;
}
#endif
