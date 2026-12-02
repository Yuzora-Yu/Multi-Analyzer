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
// Formation rank is fixed at the origin. It is not a probability or a trade trigger.
double MAHomeZoneFormationScore(const int framePoints,const double activity,const bool matchedTime,const double bodyATR,const bool structure,const int kind) {
 double volume=activity!=EMPTY_VALUE&&MathIsValidNumber(activity)?MathMax(0.0,activity-1.0):0.0;
 double body=bodyATR!=EMPTY_VALUE&&MathIsValidNumber(bodyATR)?MathMax(0.0,bodyATR-.8):0.0;
 return .25*framePoints+MathMin(matchedTime?8:5,volume*(matchedTime?5:3))+
  MathMin(6,4*body)+(structure?10:0)-(kind==2?4:0);
}
int MAHomeZoneGrade(const double score) {
 return score>=26?4:score>=20?3:score>=15?2:score>=10?1:0;
}
double MAHomeZoneRebound(const int side,const double edge,const double atr,const double &closes[],const int touch) {
 if(atr<=0||touch<0||touch>=ArraySize(closes)) return 0;
 double distance=0;
 for(int i=touch;i<ArraySize(closes)&&i<touch+3;i++) distance=MathMax(distance,side*(closes[i]-edge));
 return distance/atr;
}
// 0 worn, 1 touched without a measured response, 2 defended, 3 untouched.
int MAHomeZoneCondition(const int visits,const double depth,const double rebound) {
 if(depth>=.8||(visits>=2&&depth>=.55&&rebound<.5)) return 0;
 if(rebound>=1&&depth<=.7) return 2;
 return visits==0&&depth<=0?3:1;
}
bool MAHomeZoneOverlap(const double low,const double high,const double otherLow,const double otherHigh) {
 return low<otherHigh&&high>otherLow; // adjacent edges remain distinct decisions
}
double MAHomeZoneGap(const int side,const double low,const double high,const double nextLow,const double nextHigh) {
 return MathMax(0,side>0?low-nextHigh:nextLow-high);
}
void MAHomeZoneSelect(const int side,const double price,const int &sides[],const double &lows[],const double &highs[],const double &priorities[],int &selected[],int &owners[]) {
 ArrayResize(selected,0);ArrayResize(owners,0);
 int n=ArraySize(sides);
 if(n!=ArraySize(lows)||n!=ArraySize(highs)||n!=ArraySize(priorities)||!MathIsValidNumber(price)||price<=0) return;
 ArrayResize(owners,n);ArrayInitialize(owners,-1);
 int eligible[];
 for(int i=0;i<n;i++) {
  if(sides[i]!=side||priorities[i]==EMPTY_VALUE||!MathIsValidNumber(priorities[i])) continue;
  if(!MathIsValidNumber(lows[i])||!MathIsValidNumber(highs[i])||lows[i]<=0||highs[i]<=lows[i]) continue;
  if(side>0?lows[i]>price:highs[i]<price) continue;
  int count=ArraySize(eligible);ArrayResize(eligible,count+1);eligible[count]=i;
 }
 while(true) {
  int best=-1;double bestDistance=0;
  for(int k=0;k<ArraySize(eligible);k++) {
   int i=eligible[k];if(owners[i]>=0) continue;
   double distance=MathMax(lows[i]-price,MathMax(price-highs[i],0));
   if(best<0||priorities[i]>priorities[best]||(priorities[i]==priorities[best]&&distance<bestDistance)) {
    best=i;bestDistance=distance;
   }
  }
  if(best<0) break;
  owners[best]=best;
  for(int k=0;k<ArraySize(eligible);k++) {
   int i=eligible[k];
   if(owners[i]<0&&MAHomeZoneOverlap(lows[i],highs[i],lows[best],highs[best])) owners[i]=best;
  }
  int position=ArraySize(selected);ArrayResize(selected,position+1);
  while(position>0) {
   int prior=selected[position-1];
   if(side>0?highs[prior]>=highs[best]:lows[prior]<=lows[best]) break;
   selected[position]=prior;position--;
  }
  selected[position]=best;
 }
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
