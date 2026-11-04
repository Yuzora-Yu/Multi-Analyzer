// Observation bookkeeping only. Original source/receipt files are never rewritten.
int MAObservationFind(const string id,const string &known[]) {
 for(int i=ArraySize(known)-1;i>=0;i--) if(known[i]==id) return i;
 return -1;
}
// 1=new, 0=identical duplicate, 2=conflicting later copy (first kept), -1=limit.
int MAObservationRemember(const string id,const string json,string &ids[],string &receipts[],string &known[],string &hashes[]) {
 string h=EarlyHash(json);int found=MAObservationFind(id,known);
 if(found>=0) return hashes[found]==h?0:2;
 int k=ArraySize(known);if(k>=50000) return -1;
 ArrayResize(known,k+1);ArrayResize(hashes,k+1);known[k]=id;hashes[k]=h;
 int n=ArraySize(ids);if(n>=512) {for(int i=1;i<n;i++) {ids[i-1]=ids[i];receipts[i-1]=receipts[i];}n--;ArrayResize(ids,n);ArrayResize(receipts,n);}
 ArrayResize(ids,n+1);ArrayResize(receipts,n+1);ids[n]=id;receipts[n]=json;return 1;
}
bool MAObservationFreshAfter(const datetime closed,const datetime baseline,const datetime through,const datetime now) {
 return closed>baseline&&closed>through&&closed<=now;
}
bool MAObservationRead(const string file,const string header,const int fieldsExpected,string &ids[],string &receipts[],string &known[],string &hashes[],int &conflicts) {
 if(!FileIsExist(file)) return true;
 int f=FileOpen(file,FILE_READ|FILE_TXT|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);if(f==INVALID_HANDLE) return false;
 bool ok=FileSize(f)<20000000&&FileReadString(f)==header;
 while(ok&&!FileIsEnding(f)) {
  string line=FileReadString(f);if(line==""&&FileIsEnding(f)) break;
  int a=StringFind(line,"|"),b=StringFind(line,"|",a+1);if(a<=0||b<=a+1) {ok=false;break;}
  string id=StringSubstr(line,0,a),h=StringSubstr(line,a+1,b-a-1),json=StringSubstr(line,b+1),parts[];
  if(StringSplit(id,':',parts)!=fieldsExpected||(fieldsExpected==3&&parts[0]!="EXIT")||StringLen(json)<2||StringSubstr(json,0,1)!="{"||StringSubstr(json,StringLen(json)-1)!="}"||EarlyHash(json)!=h) {ok=false;break;}
  int result=MAObservationRemember(id,json,ids,receipts,known,hashes);if(result<0) ok=false;else if(result==2) conflicts++;
 }
 FileClose(f);return ok;
}
string MAObservationLedgerDay(const string name,const string filePrefix) {
 int n=StringLen(filePrefix);if(StringLen(name)!=n+12||StringSubstr(name,0,n)!=filePrefix||StringSubstr(name,n+8)!=".log") return "";
 string day=StringSubstr(name,n,8);for(int i=0;i<8;i++) if(StringFind("0123456789",StringSubstr(day,i,1))<0) return "";
 return day;
}
bool MAObservationReadAll(const string folder,const string filePrefix,const string headerPrefix,const string throughDay,const int fieldsExpected,string &ids[],string &receipts[],string &known[],string &hashes[],int &conflicts,int &filesRead) {
 string found="",names[];long scan=FileFindFirst(folder+filePrefix+"*.log",found);if(scan==INVALID_HANDLE) return true;
 bool ok=true;int seen=0;
 do {
  if(++seen>2000) {ok=false;break;}string day=MAObservationLedgerDay(found,filePrefix);if(day=="") {ok=false;break;}
  if(StringCompare(day,throughDay)>0) continue;
  int n=ArraySize(names);ArrayResize(names,n+1);names[n]=found;
 } while(FileFindNext(scan,found));
 FileFindClose(scan);if(!ok) return false;
 // Never depend on filesystem enumeration order for first-observation identity.
 for(int i=1;i<ArraySize(names);i++) {string value=names[i];int j=i-1;while(j>=0&&StringCompare(names[j],value)>0) {names[j+1]=names[j];j--;}names[j+1]=value;}
 long total=0;
 for(int i=0;i<ArraySize(names);i++) {
  int f=FileOpen(folder+names[i],FILE_READ|FILE_TXT|FILE_ANSI|FILE_SHARE_READ,0,CP_UTF8);if(f==INVALID_HANDLE) return false;
  long size=(long)FileSize(f);FileClose(f);total+=size;if(size>=20000000||total>67108864) return false;
 }
 for(int i=0;i<ArraySize(names);i++) {
  string day=MAObservationLedgerDay(names[i],filePrefix);
  if(!MAObservationRead(folder+names[i],headerPrefix+day,fieldsExpected,ids,receipts,known,hashes,conflicts)) return false;
  filesRead++;
 }return true;
}
