#ifndef MA_HOME_UI_CORE
#define MA_HOME_UI_CORE
// Presentation only. No market inputs or signal state.
int MAHomeColumns(const int width) {
 return (int)MathMax(1,MathMin(6,MathFloor((width-24)/100.0)));
}
int MAHomeControlCount(const bool expanded) {return expanded?18:6;}
int MAHomePanelTop(const int width,const bool expanded) {
 int columns=MAHomeColumns(width);
 return 28+(int)MathCeil((double)MAHomeControlCount(expanded)/columns)*30;
}
int MAHomeEnvironmentHeight(const int columns) {
 return 18*(int)MathCeil(6.0/columns)+4;
}
#endif
