#ifndef MA_EXPORT_CORE
#define MA_EXPORT_CORE

// Paths are relative to this terminal's MQL5/Files. No absolute, device or parent paths.
bool AiFolderPart(string part) {
 int n=StringLen(part);
 if(n==0||StringSubstr(part,0,1)==" "||StringSubstr(part,n-1)==" "||StringSubstr(part,n-1)==".") return false;
 int dot=StringFind(part,".");
 if(dot>=0) part=StringSubstr(part,0,dot);
 StringTrimRight(part);StringToUpper(part);
 if(part=="CON"||part=="NUL"||part=="PRN"||part=="AUX"||part=="CONIN$"||part=="CONOUT$") return false;
 if(StringLen(part)==4&&(StringSubstr(part,0,3)=="COM"||StringSubstr(part,0,3)=="LPT"))
  return StringFind("0123456789¹²³",StringSubstr(part,3))<0;
 return true;
}
string AiFolderPath(string path) {
 StringReplace(path,"\\","/");
 int n=StringLen(path);
 if(n<1||n>96) return "";
 int start=0;
 for(int i=0;i<n;i++) {
  int ch=StringGetCharacter(path,i);
  if(ch<32||StringFind(":*?\"<>|",StringSubstr(path,i,1))>=0) return "";
  if(ch==47) {
   if(i==start||!AiFolderPart(StringSubstr(path,start,i-start))) return "";
   start=i+1;
  }
 }
 if(start==n) return StringSubstr(path,0,n-1);
 return AiFolderPart(StringSubstr(path,start))?path:"";
}
int AiInterval(const string text) {
 int value=0,n=StringLen(text);
 if(n<1||n>4) return 0;
 for(int i=0;i<n;i++) {
  int digit=StringGetCharacter(text,i)-48;
  if(digit<0||digit>9) return 0;
  value=value*10+digit;
 }
 return value>=1&&value<=1440?value:0;
}
bool AiInWindow(const datetime utc,const bool jst) {
 if(!jst) return true;
 int hour=(int)(((long)utc/3600+9)%24);
 return hour>=7||hour<2;
}
// The first eligible closed M1 is saved immediately. After an outage only the
// current bar is eligible. Timer jitter never creates catch-up exports.
bool AiDue(const datetime closed,const datetime now,const datetime previous,const int minutes) {
 if(closed<=0||closed>now||now-closed>=60||minutes<1||minutes>1440) return false;
 return previous<=0||closed-previous>=minutes*60;
}
string AiExportName(const string folder,const string symbol,const string scope,const string stamp,
                    const bool automatic,const bool overwrite) {
 string stem=folder+"/MT5-"+symbol+"-";
 if(!automatic) return stem+(overwrite?"manual-"+scope+"-latest":stamp)+".json";
 return stem+"auto-"+scope+"-"+(overwrite?"latest":stamp)+".json";
}

#endif
