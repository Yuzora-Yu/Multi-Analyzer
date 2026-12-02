#ifndef MA_VISUAL_CORE
#define MA_VISUAL_CORE
struct MALabelBox {int left,right,top,bottom;};
bool MAZoneFrameVisible(const int seconds,const int displaySeconds,const bool allFrames) {
 return seconds>0&&displaySeconds>0&&(allFrames||seconds>=displaySeconds);
}
// Like the standard MT5 view, preserve source-active OB/FVG until their own withdrawal.
bool MAActiveZoneEligible(const bool active,const int kind,const int age,const int maxAge) {
 return active&&age>=0&&maxAge>=0&&(kind==0||kind==1||(kind==2&&age<=maxAge));
}
// Display ranking only. These weights and cutoffs are heuristics, not probabilities.
double MAHomeZoneScore(const int framePoints,const double activity,const bool matchedTime,const double bodyATR,const bool structure,const int visits,const double depth,const int kind) {
 if(!MathIsValidNumber(depth)||depth<0||(kind==1&&depth>=1)) return -100.0;
 double volume=activity!=EMPTY_VALUE&&MathIsValidNumber(activity)?MathMax(0.0,activity-1.0):0.0;
 double body=bodyATR!=EMPTY_VALUE&&MathIsValidNumber(bodyATR)?MathMax(0.0,bodyATR-.8):0.0;
 return .25*MathMin(32,framePoints)+MathMin(matchedTime?8:5,volume*(matchedTime?5:3))+
  MathMin(6,4*body)+(structure?10:0)+(visits==0?3:0)-2*MathMin(4,visits)-10*MathMin(1,depth)-(kind==2?4:0);
}
int MAHomeZonePick(const int side,const double price,const double atr,const double bottom,const double top,const int after,const int &sides[],const double &lows[],const double &highs[],const double &scores[]) {
 int n=ArraySize(sides),best=-1;
 if(n!=ArraySize(lows)||n!=ArraySize(highs)||n!=ArraySize(scores)||after>=n||after< -1) return -1;
 if(!MathIsValidNumber(price)||!MathIsValidNumber(bottom)||!MathIsValidNumber(top)||price<=0||bottom<=0||top<=bottom) return -1;
 double bestRank=0,bestDistance=0;
 for(int i=0;i<n;i++) {
  if(sides[i]!=side||!MathIsValidNumber(scores[i])||scores[i]<10) continue;
  if(!MathIsValidNumber(lows[i])||!MathIsValidNumber(highs[i])||lows[i]<=0||highs[i]<=lows[i]||highs[i]<bottom||lows[i]>top) continue;
  if(side>0?lows[i]>price:highs[i]<price) continue;
  // A second zone must add a farther level; overlapping evidence is not counted twice.
  if(after>=0&&(side>0?highs[i]>lows[after]:lows[i]<highs[after])) continue;
  double distance=MathMax(lows[i]-price,MathMax(price-highs[i],0));
  if(distance>0&&(!MathIsValidNumber(atr)||atr<=0||distance>3*atr)) continue;
  double rank=scores[i]-(distance>0?3*distance/atr:0);
  bool touches=distance==0,bestTouches=bestDistance==0;
  if(best<0||(touches&&!bestTouches)||(touches==bestTouches&&(rank>bestRank||(rank==bestRank&&distance<bestDistance)))) {
   best=i;bestRank=rank;bestDistance=distance;
  }
 }
 return best;
}
bool MALabelFits(const int left,const int top,const int w,const int h,const int width,const int height,const int minTop,const MALabelBox &boxes[]) {
 if(left<4||top<minTop||w<=0||h<=0||left+w>width||top+h>height) return false;
 for(int i=0;i<ArraySize(boxes);i++)
  if(left<boxes[i].right+5&&left+w>boxes[i].left-5&&top<boxes[i].bottom+3&&top+h>boxes[i].top-3) return false;
 return true;
}
// DRAW_FILLING must use zero/zero at missing bars: EMPTY_VALUE joins gaps.
void MACloudPair(const double a,const double b,const int side,double &first,double &second) {
 first=0;second=0;
 if(side==0||a==EMPTY_VALUE||b==EMPTY_VALUE||!MathIsValidNumber(a)||!MathIsValidNumber(b)) return;
 first=side>0?MathMax(a,b):MathMin(a,b);second=side>0?MathMin(a,b):MathMax(a,b);
}
bool MAExitRange(const double adx,const double fast,const double slow,const double atr) {
 return atr>0&&(adx<20||MathAbs(fast-slow)<atr*.15);
}
bool MAExitGroupable(const int first,const int last,const int index,const double firstPrice,const double price,const double atr) {
 return index-first<=12&&index-last<=8&&atr>0&&MathAbs(firstPrice-price)<=atr;
}
// Presentation only: age is measured from retirement, never from formation.
bool MARetiredEligible(const bool active,const double low,const double high,const datetime formed,const datetime retired,const datetime asof,const int seconds,const int maxAge) {
 return !active&&MathIsValidNumber(low)&&MathIsValidNumber(high)&&low>0&&high>low&&
  formed>0&&retired>formed&&retired<=asof&&seconds>0&&maxAge>=0&&
  (double)(asof-retired)/(double)seconds<=maxAge;
}
#endif
