#ifndef MA_EXPORT_PANEL
#define MA_EXPORT_PANEL

// Draft controls are independent of the running schedule until Apply succeeds.
bool exportPanelOpen=false,exportDraftEnabled=false,exportDraftReplace=true,exportDraftJst=false,exportDraftManualReplace=true;
string exportPanelError="";

int ExportPanelWidth() {
 return (int)MathMax(180,MathMin(350,ChartGetInteger(0,CHART_WIDTH_IN_PIXELS)-16));
}
int ExportPanelHeight() {
 if(!settingsOpen||!exportPanelOpen||priceAlertOpen) return 0;
 int width=ExportPanelWidth();
 return width<228?210:width<328?182:164;
}

// Also called after a save. Never recreate controls or replace text being edited.
void UpdateExportBadge() {
 string id=prefix+"export";
 string tip="手動保存 "+(aiManualReplace?"上書き":"履歴")+" / 自動とは別ファイル。外部送信なし。";
 if(aiStatus!="") tip+="\n"+aiStatus;
 if(aiLastFile!="") tip+="\n前回 MQL5/Files/"+aiLastFile;
 tip+="\n保存先 MQL5/Files/"+aiFolder;
 tip+="\n自動保存 "+(aiEnabled?IntegerToString(aiMinutes)+"分ごと":"OFF")+" / "+(aiReplace?"上書き":"履歴")+" / "+(aiJst?"日本時間 7時〜翌2時":"全取引時間");
 tip+="\n表示設定 → AI保存設定";
 ObjectSetString(0,id,OBJPROP_TEXT,aiEnabled?"AI保存 自動":"AI保存");
 ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
 if(!exportPanelOpen) return;
 string note=exportPanelError!=""?exportPanelError:(aiStatus!=""?aiStatus:"手動と自動は別ファイルに保存");
 int width=ExportPanelWidth(),count=(int)MathFloor((width-16)/13.0);
 string status=prefix+"ai.status";
 ObjectSetString(0,status,OBJPROP_TEXT,StringSubstr(note,0,count));
 ObjectSetString(0,status,OBJPROP_TOOLTIP,note);
 if(width<328) {
  ObjectSetString(0,status+"2",OBJPROP_TEXT,StringLen(note)>count?StringSubstr(note,count,count):"");
  ObjectSetString(0,status+"2",OBJPROP_TOOLTIP,note);
 }
}

void ExportEdit(const string id,const int x,const int y,const int width,const string value,const string tip) {
 bool fresh=ObjectFind(0,id)<0;
 PlacePriceAlertObject(id,OBJ_EDIT,x,y,width,22);
 ObjectSetInteger(0,id,OBJPROP_READONLY,false);
 if(fresh) ObjectSetString(0,id,OBJPROP_TEXT,value);
 ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
}
void ExportButton(const string id,const int x,const int y,const int width,const string label,const string tip) {
 PlacePriceAlertObject(id,OBJ_BUTTON,x,y,width,23);
 ObjectSetInteger(0,id,OBJPROP_STATE,false);
 ObjectSetString(0,id,OBJPROP_TEXT,label);
 ObjectSetString(0,id,OBJPROP_TOOLTIP,tip);
}

void PaintExportPanel() {
 string field=prefix+"ai.";
 if(!settingsOpen||priceAlertOpen) exportPanelOpen=false;
 if(settingsOpen) {
  Button("exportSetup",exportPanelOpen?"AI保存設定 −":"AI保存設定 ＋",20,exportPanelOpen,true);
  ObjectSetString(0,prefix+"exportSetup",OBJPROP_TOOLTIP,"保存先と手動・自動の保存方法を設定。「適用」で変更を反映します。");
 } else ObjectDelete(0,prefix+"exportSetup");
 if(!exportPanelOpen) {ObjectsDeleteAll(0,field);UpdateExportBadge();return;}
 int y=PriceAlertTop(),width=ExportPanelWidth(),height=ExportPanelHeight(),inner=width-16;
 int left=(int)MathFloor((inner-6)/2.0),right=inner-left-6,x=16+left+6;
 PlacePriceAlertObject(field+"box",OBJ_RECTANGLE_LABEL,8,y,width,height-8);
 PlacePriceAlertObject(field+"path",OBJ_LABEL,16,y+2,inner,18);
 ObjectSetString(0,field+"path",OBJPROP_TEXT,"保存先  MQL5/Files/ 以下");
 ExportEdit(field+"folder",16,y+22,inner,aiFolder,"MQL5/Files/ 以下の相対フォルダ。手動と自動で共通です。");
 ExportButton(field+"manual",16,y+49,left,exportDraftManualReplace?"手動：上書き":"手動：履歴","AI保存ボタンの保存方法。上書きは手動の最新1件を更新し、履歴は毎回別ファイルを残します。");
 ExportButton(field+"replace",x,y+49,right,exportDraftReplace?"自動：上書き":"自動：履歴","自動保存の上書きは最新1件を更新し、履歴は毎回別ファイルを残します。");
 bool narrow=width<228;
 int row=y+77+(narrow?28:0),autoWidth=narrow?left:(int)MathFloor(inner*0.30);
 int windowX=narrow?16:16+autoWidth+6,windowWidth=narrow?inner:(int)MathFloor(inner*0.38);
 ExportButton(field+"auto",16,row,autoWidth,exportDraftEnabled?"自動 ON":"自動 OFF","利用先のデータ保存条件を確認してからONにしてください。手動保存は独立しています。");
 ExportButton(field+"jst",windowX,y+77,windowWidth,exportDraftJst?"JST 07〜26時":"全取引時間","自動保存の対象を全取引時間と日本時間の7時〜翌2時で切り替えます。");
 int minutesX=narrow?x:windowX+windowWidth+6,unit=width>=316?40:16;
 ExportEdit(field+"minutes",minutesX,row,16+inner-unit-3-minutesX,IntegerToString(aiMinutes),"自動保存の間隔を1〜1440分の整数で入力します。");
 PlacePriceAlertObject(field+"interval",OBJ_LABEL,16+inner-unit,row+3,unit,18);
 ObjectSetString(0,field+"interval",OBJPROP_TEXT,unit==40?"分間隔":"分");
 PlacePriceAlertObject(field+"status",OBJ_LABEL,16,row+26,inner,18);
 if(width<328) PlacePriceAlertObject(field+"status2",OBJ_LABEL,16,row+44,inner,18);
 else ObjectDelete(0,field+"status2");
 ExportButton(field+"apply",16,y+height-37,left,"適用","入力を確認して保存設定を反映します。");
 ExportButton(field+"cancel",x,y+height-37,right,"取消","変更を破棄して閉じます。");
 UpdateExportBadge();
}

bool ExportPanelClick(const string name) {
 if(!settingsOpen) return false;
 string field=prefix+"ai.";
 if(name==prefix+"exportSetup") {
  exportPanelOpen=!exportPanelOpen;
  if(exportPanelOpen) {
   priceAlertOpen=false;exportPanelError="";
   exportDraftEnabled=aiEnabled;exportDraftReplace=aiReplace;exportDraftJst=aiJst;exportDraftManualReplace=aiManualReplace;
  }
 } else if(!exportPanelOpen) return false;
 else if(name==field+"auto") exportDraftEnabled=!exportDraftEnabled;
 else if(name==field+"manual") exportDraftManualReplace=!exportDraftManualReplace;
 else if(name==field+"replace") exportDraftReplace=!exportDraftReplace;
 else if(name==field+"jst") exportDraftJst=!exportDraftJst;
 else if(name==field+"cancel") exportPanelOpen=false;
 else if(name==field+"apply") {
  string folder=ObjectGetString(0,field+"folder",OBJPROP_TEXT),minutes=ObjectGetString(0,field+"minutes",OBJPROP_TEXT);
  exportPanelError=ApplyAiSettings(folder,minutes,exportDraftEnabled,exportDraftReplace,exportDraftJst,exportDraftManualReplace);
  if(exportPanelError=="") exportPanelOpen=false;
 } else return false;
 return true;
}

#endif
