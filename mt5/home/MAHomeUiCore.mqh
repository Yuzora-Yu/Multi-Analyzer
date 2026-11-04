#ifndef MA_HOME_UI_CORE
#define MA_HOME_UI_CORE
// Presentation only. No market inputs or signal state.
int MAHomeColumns(const int width) {
 return (int)MathMax(1,MathMin(6,MathFloor((width-24)/100.0)));
}
int MAHomeControlCount(const bool expanded) {return expanded?16:6;}
int MAHomePanelTop(const int width,const bool expanded) {
 int columns=MAHomeColumns(width);
 return 28+(int)MathCeil((double)MAHomeControlCount(expanded)/columns)*30;
}
#endif
