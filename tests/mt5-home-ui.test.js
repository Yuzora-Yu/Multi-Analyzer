const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'mt5/home');
const main=fs.readFileSync(path.join(dir,'MultiAnalyzerGoldHome.mq5'),'utf8');
const early=fs.readFileSync(path.join(dir,'MAEarlyWavePaint.mqh'),'utf8');
const dualView=fs.readFileSync(path.join(dir,'MAEarlyDualView.mqh'),'utf8');
const visualCore=fs.readFileSync(path.join(dir,'MAVisualCore.mqh'),'utf8');
const priceAlert=fs.readFileSync(path.join(dir,'MAPriceAlert.mqh'),'utf8');
const exportPanel=fs.readFileSync(path.join(dir,'MAExportPanel.mqh'),'utf8');
// Execute the native presentation functions with chart-object/API stubs.
// This checks behavior; native rendering is checked separately in MT5.
function body(source,name){const re=new RegExp('(?:void|int|string|bool|double) '+name+'\\([^\\n]*?\\) \\{'),m=re.exec(source);assert(m,name);let depth=1,end=m.index+m[0].length,start=end;while(depth&&end<source.length){if(source[end]==='{')depth++;if(source[end]==='}')depth--;end++;}assert.equal(depth,0);return source.slice(start,end-1);}
function js(s){return s.replace(/\b(?:string|int|double|bool|datetime|MAEarlyEvent) (\w+)\[\]=\{([^;]*?)\};/g,'let $1=[$2];').replace(/\b(?:string|int|double) (\w+)\[\];/g,'let $1=[];').replace(/\b(?:const\s+)?(?:int|string|double|bool|datetime|color|MAEarlyEvent|MAEarlyWaveLabel|MAFlowRow)\s+/g,'let ').replace(/\((?:int|double|ENUM_TIMEFRAMES)\)/g,'');}
function ui(width=828){const objects=new Map(),calls=[];const c=vm.createContext({objects,calls,prefix:'test_',settingsOpen:false,showDetails:false,showBands:true,showBB:true,showRibbon:true,showSignals:true,showCloud:true,showRetired:true,showAllZoneFrames:false,showZoneLabels:true,showPDisplayTrace:true,showSessionProfile:true,showMorning:true,showDayMap:false,showEarly:true,earlyNotify:true,earlyDirty:true,EarlyMinimumDisplayRank:1,EarlyDisplayCount:16,_Symbol:'GOLD',PERIOD_M1:1,OBJ_PERIOD_M1:1,_Period:1,MA_EARLY_WAVE_ACTIVE:0,_Point:.01,key:'same-settings',panelText:'',
 EarlyMode:0,MA_EARLY_CLASSIC:0,MA_EARLY_M3_KEEP:1,MA_EARLY_DUAL:2,MA_EARLY_M3_ONLY:3,CompactM1Cautions:false,ShowM3Structure:true,dualSteps:[],
 ShowM3Watch:true,M3ReviewPopupsOnly:false,dualWatch:[],ShowM3Details:false,ShowM3Holds:false,dualHolds:[],
 ShowM3Warnings:true,dualWarnings:[],M3WarningLabel:side=>side>0?'M3 BULL A!':'M3 BEAR A!',
 ShowM3Recovery:false,NotifyM3Recovery:false,dualRecoveries:[],
 M3FocusOnly:false,M3FocusBreakoutPopup:true,dualFocus:[],
 dualWritable:true,earlyStoreOK:true,earlyLease:1,INVALID_HANDLE:-1,dualCloud:0,dualAlignment:0,earlyQuality:'M1 pending',dualQuality:'M3 pending',
 earlyReady:true,dualReady:true,dualClosed:360,earlyProcessed:360,EarlyMinimumNoticeRank:2,M3MinimumNoticeRank:1,dualMain:[],dualMainFacts:[],dualM3:[],MADualCaution:()=>0,dualFastFacts:[],MADualLabel:x=>x===5?"押し戻りから再始動":"上位帯反転",earlyWaveLabels:[{eventIndex:0,ending:0}],earlyCountertrend:[],showCountertrendEarly:false,PaintEarlyWithdrawal:()=>{},EarlyRangeTip:()=>'',EarlyWaveProgress:()=>'',
 earlyEvents:[{type:1,grade:2,side:1,episode:100,closed:160,source:100,price:4000,atrBefore:1}],
 showEnvironment:false,showWeakZones:false,zonePathText:'',homeLive:true,environmentFrames:[300,900,3600,14400,86400],environmentRows:Array.from({length:5},()=>({closedAt:0,cloud:0,structure:0})),
 priceAlertOpen:false,priceAlertNote:'',priceAlertLevel:0,priceAlertKey:'manual-price',liveQuote:3609.71,quoteFresh:true,_Digits:2,
 aiFolder:'MultiAnalyzerGold',aiStatus:'',aiLastFile:'',aiMinutes:5,aiEnabled:false,aiReplace:true,aiJst:false,aiManualReplace:true,
 exportPanelOpen:false,exportPanelError:'',exportDraftEnabled:false,exportDraftReplace:true,exportDraftJst:false,exportDraftManualReplace:true,
 FrameName:seconds=>({300:'M5',900:'M15',3600:'H1',14400:'H4',86400:'D1'})[seconds],
 PeriodSeconds:seconds=>seconds??(c._Period<16384?c._Period*60:(c._Period-16384)*3600),
 labelBoxes:[],ArrayCopy:(dst,src)=>dst.push(...structuredClone(src)),HomeContentTop:()=>48,
 chartXY:(_time,price)=>[600,Math.round((4010-price)*30)],
 ANCHOR_RIGHT_LOWER:'rightBelow',ANCHOR_RIGHT_UPPER:'rightAbove',ANCHOR_LEFT_UPPER:'left',ANCHOR_UPPER:'upper',ANCHOR_LOWER:'lower',BuyColor:()=>'buy',SellColor:()=>'sell',
 MathMax:Math.max,MathMin:Math.min,MathFloor:Math.floor,MathCeil:Math.ceil,MathAbs:Math.abs,MathRound:Math.round,MathIsValidNumber:Number.isFinite,ArraySize:a=>a.length,ArrayResize:(a,n)=>a.length=n,
 ObjectDelete:(_,n)=>objects.delete(n),ObjectsDeleteAll:(_,p)=>{for(const n of objects.keys())if(n.startsWith(p))objects.delete(n);},
 Button:(name,text,slot,on,action)=>objects.set('test_'+name,{type:'button',slot,on,text,action}),
 ObjectFind:(_,n)=>objects.has(n)?0:-1,ObjectCreate:(_,n,type,window,time,price)=>objects.set(n,{type,time,price}),ObjectSetInteger:(_,n,k,value)=>{const o=objects.get(n);if(o)o[k]=value;},ObjectSetString:(_,n,k,value)=>{const o=objects.get(n);if(o)o[k]=value;},
 ObjectSetDouble:(_,n,k,value)=>{const o=objects.get(n);if(o)o[k]=value;},ObjectGetString:(_,n,k)=>objects.get(n)?.[k]||'',
 OBJPROP_TOOLTIP:'tooltip',OBJ_RECTANGLE_LABEL:'box',OBJ_LABEL:'label',OBJ_TEXT:'text-marker',OBJPROP_TEXT:'text',
 ChartGetInteger:(_,k)=>k==='width'?width:600,CHART_WIDTH_IN_PIXELS:'width',
 CHART_HEIGHT_IN_PIXELS:'height',CHART_PRICE_MAX:'max',CHART_PRICE_MIN:'min',ChartGetDouble:(_,k)=>k==='max'?4010:3990,
 MorningText:()=> '朝ゾーン\n固定した帯',DayMapText:()=> '前日地図',EarlyStatusText:()=> 'M1 BULL A',LiveCostSummary:()=> '費用状態',
 StringLen:s=>s.length,StringGetCharacter:(s,i)=>s.charCodeAt(i),StringSubstr:(s,i,n)=>s.slice(i,i+n),StringReplace:()=>{},StringSplit:(s,sep,out)=>{out.push(...s.split(sep));return out.length;},
 LightChart:()=>true,SignalText:(...args)=>calls.push({signal:args[0]}),EarlyTip:()=> 'source tooltip',MAEarlyGradeName:x=>'CBAS'[x],MAEarlyTypeName:()=> '撤回',TimeToString:()=> '12:00',IntegerToString:String,
 iBarShift:()=>0,iLow:()=>3999,iHigh:()=>4001,
 GlobalVariableSet:(...a)=>calls.push({persist:a}),Controls:null,SetPlots:()=>{},Refresh:()=>{},PaintSessionProfile:()=>{},ChartRedraw:()=>{},EarlyNotificationTest:()=>calls.push('test'),ExportAnalysis:()=>calls.push('export'),
 CHARTEVENT_CHART_CHANGE:1,CHARTEVENT_OBJECT_CLICK:2,ApplyPalette:()=>{},RenderCandidates:()=>0,BandCaption:()=>{},PaintSignals:()=>{},PaintProfile:()=>{},RefreshEarly:()=>{},
 ChartBasis:()=> 'BID',ChartQuote:t=>t.bid,SymbolInfoDouble:()=>.01,SYMBOL_TRADE_TICK_SIZE:1,NormalizeDouble:(p,d)=>Number(p.toFixed(d)),
 StringToDouble:Number,DoubleToString:(p,d)=>p.toFixed(d),GlobalVariablesFlush:()=>{},GlobalVariableGet:()=>false,
 Alert:(...a)=>calls.push({alert:a}),
});
 c.PriceAlertQuote=t=>{t.bid=c.liveQuote;t.time=160;return c.quoteFresh;};
 c.ApplyAiSettings=(folder,minutes,enabled,overwrite,jst,manualOverwrite)=>{
  calls.push({apply:[folder,minutes,enabled,overwrite,jst,manualOverwrite]});
  if(folder.includes('..'))return '保存先を確認してください';
  if(!/^\d+$/.test(minutes)||+minutes<1||+minutes>1440)return '間隔は1〜1440分です';
  Object.assign(c,{aiFolder:folder,aiMinutes:+minutes,aiEnabled:enabled,aiReplace:overwrite,aiJst:jst,aiManualReplace:manualOverwrite});
  return '';
 };
 const stored=new Map();
 c.GlobalVariableSet=(k,value)=>{stored.set(k,value);calls.push({persist:[k,value]});return 1;};
 c.GlobalVariableSetOnCondition=(k,value,expected)=>{if(stored.get(k)!==expected)return false;stored.set(k,value);return true;};
 // Constants affect only styling and type checks in this harness.
 for(const n of (main+early+priceAlert+exportPanel).match(/\b(?:OBJPROP_[A-Z_]+|OBJ_[A-Z_]+|CORNER_LEFT_UPPER|clr[A-Za-z]+|TIME_[A-Z_]+|STYLE_[A-Z_]+)\b/g)||[])if(!(n in c))c[n]=n;
 let panel=js(body(main,'Panel')).replace(/C'[^']*'/g,'0');
 let paint=js(body(early,'PaintEarly')).replace(/MADualEvidence /g,"let ").replace(/C'([^']*)'/g,'"$1"');
 vm.runInContext('function DualM1Markers(){'+js(body(dualView,'DualM1Markers'))+'}',c);
 vm.runInContext('function DualNextIndex(e){'+js(body(dualView,'DualNextIndex'))+'}',c);
 vm.runInContext('function DualContextTag(info,full=false){'+js(body(dualView,'DualContextTag'))+'}',c);
 vm.runInContext('function M3FocusActive(){'+js(body(dualView,'M3FocusActive'))+'}',c);
 vm.runInContext('function M3FocusLabel(kind){'+js(body(dualView,'M3FocusLabel'))+'}',c);
 const dualCore=fs.readFileSync(path.join(dir,'MAEarlyDualCore.mqh'),'utf8');
 vm.runInContext('function MADualNearVWAP(e,info){'+js(body(dualCore,'MADualNearVWAP'))+'}',c);
 vm.runInContext('function MALabelFits(left,top,w,h,width,height,minTop,boxes){'+js(body(visualCore,'MALabelFits'))+'}',c);
 for(const [name,args] of [['DualLevelText','s'],['DualStructureStatus',''],['DualStatusText',''],['DualCaptionAdd','list,closed,price,up,turn,text,tip,hold=false,warning=false,tag="",recovery=false'],['DualCaptionPrice','item,pixel,height,minTop,boxes'],['PaintDualTriangle','item,boxes'],['PaintDualCaptions','list,pixel,height,boxes'],['PaintDualTurns','pixel,list'],['DualTrackingText','index'],['DualMarkerText','e'],['DualMarkerTip','index'],['PaintDualDecision','bar,bull,atr,pixel,label,tip,tag,list,boxes'],['DualFocusBar','f,bar'],['PaintDualFocus','pixel,list,boxes'],['PaintDualMarkers',''],['PaintDualHolds','pixel,list'],['PaintDualWarnings','pixel,list'],['PaintDualRecoveries','pixel,list'],['DualCaptionText','e,info'],['DualNextText','e']]){
  const code=js(body(early,name)).replace(/(?:MADualEvidence|MAM3Step|MAM3Hold|MAM3Warning|MAM3Recovery|MAM3FocusEvent) /g,'let ').replace(/\(long\)/g,'').replace(/C'([^']*)'/g,'"$1"')
   .replace('MADualCaption item;','let item={};').replace('MADualCaption item=','let item=')
   .replace('MADualCaption list[];','let list=[];').replace('MALabelBox boxes[];','let boxes=[];')
   .replace('boxes[n].left=', 'boxes[n]={};boxes[n].left=').replace('(k+1)/2','Math.floor((k+1)/2)')
   .replace('ChartTimePriceToXY(0,0,item.closed,item.price,x,y)','([x,y]=chartXY(item.closed,item.price))');
  vm.runInContext('function '+name+'('+args+'){'+code+'}',c);
 }
 const pure=fs.readFileSync(path.join(dir,'MAHomeUiCore.mqh'),'utf8');
 for(const [name,args] of [['MAHomeColumns','width'],['MAHomeControlCount','expanded'],['MAHomePanelTop','width,expanded'],['MAHomeEnvironmentHeight','columns']])vm.runInContext(`function ${name}(${args}){${js(body(pure,name))}}`,c);
 for(const [name,args] of [['ControlColumns',''],['EnvironmentTop',''],['PriceAlertTop',''],['PanelTop',''],['RememberEnvironment','index,flow'],['EnvironmentArrow','direction'],['EnvironmentLabel','slot,text,ink,tip'],['PaintEnvironment','']])vm.runInContext(`function ${name}(${args}){${js(body(main,name)).replace(/C'[^']*'/g,'0')}}`,c);
 for(const [name,args] of [['MAPriceAlertPrice','text,step,digits'],['MAPriceAlertLevel','price,current,point'],['MAPriceAlertReached','level,quote'],['PriceAlertStatus',''],['PlacePriceAlertObject','name,kind,x,y,width,height'],['PaintPriceAlert',''],['StorePriceAlert','level'],['ArmPriceAlert','text'],['PriceAlertClick','name'],['WatchPriceAlert','']]){
  const code=js(body(priceAlert,name).replace('},labels[]={','};string labels[]={')).replace(/C'[^']*'/g,'0').replace(/MqlTick tick;/g,'let tick={};').replace(/StringTrimLeft\(text\);StringTrimRight\(text\);/g,'text=text.trim();');
  vm.runInContext(`function ${name}(${args}){${code}}`,c);
 }
 for(const [name,args] of [['ExportPanelWidth',''],['ExportPanelHeight',''],['UpdateExportBadge',''],['ExportEdit','id,x,y,width,value,tip'],['ExportButton','id,x,y,width,label,tip'],['PaintExportPanel',''],['ExportPanelClick','name']]){
  vm.runInContext(`function ${name}(${args}){${js(body(exportPanel,name))}}`,c);
 }
 vm.runInContext(`function Controls(){${js(body(main,'Controls'))}};function Panel(text){${panel}};function PaintEarly(force=false){${paint}};function OnChartEvent(id,lparam,dparam,sparam){${js(body(main,'OnChartEvent'))}}`,c);
 return c;
}
test('closed info has no box while the seven controls and a compact green BULL marker remain',()=>{const c=ui();c.Controls();c.Panel('technical');c.PaintEarly(true);assert.deepEqual([...c.objects.values()].filter(x=>x.type==='button').map(x=>x.slot),[0,1,2,3,4,5,6]);assert.equal([...c.objects.values()].filter(x=>x.type==='box').length,0);const marker=c.objects.get('test_early.dot0');assert.equal(marker?.type,'text-marker');assert.equal(marker.text,'▲ A');assert.equal(marker.OBJPROP_COLOR,'0,115,65');assert.equal(marker.OBJPROP_FONTSIZE,9);assert.equal(c.calls.filter(x=>x.signal).length,0);assert(!c.objects.has('test_early.header'));});
test('dual keeps a single M1 marker and identifies its role and closed M3 environment',()=>{
 const c=ui();c.EarlyMode=2;c.dualFastFacts=[{setup:2,m3Closed:120,cloud3:1}];
 c.earlyEvents[0].spaceR=.75;c.PaintEarly(true);
 const m=c.objects.get('test_early.dot0');
 assert.equal(m.text,'▲ A');assert.match(m.tooltip,/M1表示専用.*上位帯反転.*確定M3雲.*0.75R/);
 assert.equal([...c.objects.values()].filter(x=>x.type==='text-marker').length,1);
 c._Period=3;c.PaintEarly(true);assert(!c.objects.has('test_early.dot0'));
});
test('M1 obstacles do not mute a signal, including with compact repeat display',()=>{
 const c=ui();c.EarlyMode=1;c.CompactM1Cautions=true;c.settingsOpen=true;c.Controls();
 assert.equal(c.objects.get('test_early').text,'M1＋M3');assert.equal(c.objects.get('test_earlyNotify').text,'M3通知');
 Object.assign(c.earlyEvents[0],{grade:1,spaceR:.2});
 const original=JSON.stringify(c.earlyEvents);c.PaintEarly(true);
 const m=c.objects.get('test_early.dot0');
 assert.equal(m.text,'▲');assert.equal(m.OBJPROP_FONTSIZE,8);assert.match(m.tooltip,/従来M1表示専用.*上位余地 0.20R/);
 assert.equal(JSON.stringify(c.earlyEvents),original);
});
function m3Ui(side=1) {
 const c=ui();c.EarlyMode=1;
 Object.assign(c.earlyEvents[0],{source:300,closed:360,episode:360,side,spaceR:.94,grade:1});
 c.dualMain=[{...c.earlyEvents[0],source:180,boundary:3998,atrBefore:1.5}];
 c.dualMainFacts=[{setup:5,pairMoveATR:.5,cloud3:side}];
 c.dualM3=[{time:180,low:3998.5,high:4001.5}];
 return c;
}
test('GOLD focus replaces only the M3 overlays, leaving M1 and the normal mode intact',()=>{
 assert.match(main,/input bool M3FocusOnly=false;/);
 for(const side of [1,-1])for(const mode of [1,2,3]){
  const c=m3Ui(side),root='test_early.',mark=id=>c.objects.get(root+id);
  Object.assign(c,{EarlyMode:mode,TimeToString:String,ShowM3Details:true,ShowM3Holds:true,ShowM3Recovery:true,
   EarlyStatusText:c.DualStatusText,dualFastFacts:[{setup:2,m3Closed:360,cloud3:side}]});
  const entry={side,closed:360,price:4000,atrBefore:1.5};
  c.dualWarnings=[{...entry,vwap:4000,bodyATR:1.2}];
  c.dualHolds=[{...entry,pairMoveATR:.81,spaceR:0,inside:true}];
  c.dualRecoveries=[{...entry,priorMoveATR:1.43,bodyATR:.88,closePosition:.91,reference:4000,ema13:4000}];
  c.dualSteps=[{...entry,change:2,began:360,level:4000,broken:3999}];
  c.dualFocus=[{...entry,kind:1,reference:4000-.5*side,extreme:4000-1.5*side}];
  c.PaintEarly(true);
  const before=structuredClone([...c.objects]),m1=mark('dot0'),ordinary=mark('tri3.360');
  const secondary=['turn3.360','hold3.360','warn3.360','r3.360'];
  assert(secondary.every(id=>mark(id)));assert.equal(!!m1,mode!==3);
  c.M3FocusOnly=true;c.PaintEarly(true);
  assert.deepEqual(mark('dot0'),m1);assert(secondary.every(id=>!mark(id)));
  const tri=mark('tri3.360'),caption=mark('m3.360'),status=c.objects.get('test_early').tooltip;
  assert.equal(caption.text,'M3 反転候補');assert.equal(caption.time,360);
  assert.equal(tri.text,side>0?'▲':'▼');assert.equal(tri.time,360);
  assert.equal(tri.price,ordinary.price);assert.equal(tri.OBJPROP_COLOR,ordinary.OBJPROP_COLOR);
  assert.equal(caption.tooltip,tri.tooltip);assert.match(tri.tooltip,/確定 360 broker .*4000\.00/);
  assert.match(tri.tooltip,side>0?/上端 3999\.50 .*安値 3998\.50/:/下端 4000\.50 .*高値 4001\.50/);
  assert.match(tri.tooltip,/観察用/);assert.match(status,/M3厳選 通知ON.*ランク不使用/);
  assert(status.includes('直近 反転候補'+(side>0?'↑':'↓')+' 360 broker 4000.00'));
  assert.doesNotMatch(status,/方向警戒|M3 構造|M3転換|紫の|保留は|橙の|通知B/);
  c._Symbol='GOLDmicro';c.PaintEarly(true);assert.deepEqual([...c.objects],before);
  c._Symbol='GOLD';c.M3FocusOnly=false;c.PaintEarly(true);assert.deepEqual([...c.objects],before);
  c.M3FocusOnly=true;c.EarlyMode=0;c.PaintEarly(true);assert(!mark('tri3.360'));assert(mark('dot0'));
  assert.deepEqual(c.calls,[]);
 }
});
test('focus shows only synchronized observations regardless of rank and groups by side and kind',()=>{
 const c=m3Ui(),mark=id=>c.objects.get('test_early.'+id);
 Object.assign(c,{M3FocusOnly:true,TimeToString:String,EarlyMinimumDisplayRank:3,M3MinimumNoticeRank:3,
  earlyNotify:false,earlyProcessed:720,dualClosed:720});
 c.dualFocus=[180,360,540,720].map(closed=>({closed,kind:closed===360?1:2,side:closed===540?-1:1,
  price:4000,reference:3999,extreme:3998,atrBefore:1}));
 c.dualM3=c.dualFocus.map(f=>({...c.dualM3[0],time:f.closed-180}));
 const original=JSON.stringify(c.dualFocus);
 for(const period of [1,3,15,16385]){
  c._Period=period;c.PaintEarly(true);
  for(const f of c.dualFocus)assert.equal(mark('tri3.'+f.closed).time,f.closed);
  assert.equal(mark('m3.720').text,'M3 初動突破'+(period>3?' ×2':''));
  assert.equal(!!mark('m3.180'),period<=3);
  assert.equal(mark('m3.360').text,'M3 反転候補');assert.equal(mark('m3.540').text,'M3 初動突破');
  assert.match(c.DualStatusText(),/M3厳選 通知OFF.*\n直近 初動突破↑ 720/);
 }
 c.earlyNotify=true;c.dualWritable=false;assert.match(c.DualStatusText(),/通知ON.*通知保留/);
 c.EarlyDisplayCount=1;c.PaintEarly(true);assert(!mark('tri3.540'));assert(mark('tri3.720'));
 for(const key of ['earlyProcessed','dualClosed','earlyReady','dualReady','showEarly']){
  const prev=c[key];c[key]=prev===720?719:false;c.PaintEarly(true);assert(!mark('tri3.720'),key);
  if(prev===720){assert(mark('tri3.540'));assert.match(c.DualStatusText(),/初動突破↓ 540/);}
  c[key]=prev;
 }
 assert.equal(JSON.stringify(c.dualFocus),original);assert.deepEqual(c.calls,[]);
 c.EarlyMinimumDisplayRank=1;
 for(const change of [{closed:359},{kind:0},{side:0},null]){
  c.dualFocus=change?[{...JSON.parse(original)[1],...change}]:[];c.PaintEarly(true);
  assert.match(c.DualStatusText(),/候補待ち/);assert(![...c.objects.keys()].some(k=>/\.(tri3|m3)\./.test(k)));
 }
});
test('M3 setup and next close are distinct, holds are opt-in and never merge with entries on higher frames',()=>{
 assert.match(main,/input bool ShowM3Details=false;/);assert.match(main,/input bool ShowM3Holds=false;/);
 for(const side of [1,-1]){
  const c=m3Ui(side),root='test_early.',s=side>0?'BULL':'BEAR';
  c.ShowM3Details=true;c.TimeToString=String;c.dualMainFacts[0].vwap=4000;
  c.dualHolds=[{side,closed:180,price:4000,pairMoveATR:.81,spaceR:0,inside:true}];
  c.dualM3.unshift({time:0,low:3999,high:4000});
  c.dualM3.push({time:360,close:4000-side,tick_volume:8});
  const draw=()=>{c.PaintEarly(true);return c.objects.get(root+'m3.360');};
  const hold=()=>c.objects.get(root+'hold3.180');
  for(const [setup,tag] of [[2,'反'],[1,'抜'],[4,'抜'],[3,'押'],[5,'再']]){
   c.dualMainFacts[0].setup=setup;
   assert.equal(draw().text,'M3 '+s+' B '+tag+' V');assert(!hold());
  }
  const mark=draw();assert.match(mark.tooltip,/次のM3確定待ち/);
  c.ShowM3Holds=true;c.earlyProcessed=c.dualClosed=540;
  for(const p of [1,3,15,16385]){
   c._Period=p;const later=draw();assert.equal(later.text,mark.text);assert.equal(later.time,360);
   assert.match(later.tooltip,/次のM3 540 broker 逆行 1.00/);
   assert.equal(hold().text,side>0?'M3 保留↑':'M3 保留↓');assert.equal(hold().time,180);
   assert.match(hold().tooltip,/上位の反対帯内/);assert.notEqual(hold().OBJPROP_COLOR,later.OBJPROP_COLOR);
  }
  c.ShowM3Holds=false;c.ShowM3Details=false;assert.equal(draw().text,'M3 '+s+' B');assert(!hold());
  assert.deepEqual(c.calls,[]);
 }
});
test('M3 counter reactions and M5 overlaps remain distinct in compact, detailed and grouped views',()=>{
 for(const side of [1,-1]){
  const c=m3Ui(side),base=side>0?'M3 BULL B':'M3 BEAR B',times=[180,1080,1980,2880];
  c.TimeToString=String;c.earlyProcessed=c.dualClosed=times.at(-1);
  c.dualMain=times.map((closed,i)=>({...c.dualMain[0],closed,source:closed-180,episode:closed,spaceR:i%2?0:1}));
  c.dualM3=times.map(t=>({...c.dualM3[0],time:t-180}));
  const overlap={setup:1,drive:true,nextObstacleATR:1.5,cloud3:side};
  c.dualMainFacts=[{setup:1,cloud3:side},overlap,{setup:2,counterReaction:true,cloud3:-side},overlap];
  const mark=t=>c.objects.get('test_early.m3.'+t);
  const before=JSON.stringify([c.dualMain,c.dualMainFacts]);
  c.PaintEarly(true);
  assert.equal(mark(180).text,base);assert.equal(mark(1980).text,base+' 逆行');
  assert.match(mark(1980).tooltip,/逆行・M3雲とM5に逆行/);
  assert.match(mark(1980).tooltip,/確定M3雲とM5 EMAの両方に逆行/);
  assert.equal(mark(2880).text,base+' M5帯内');assert.match(mark(2880).tooltip,/M5反対帯内/);
  assert.match(mark(2880).tooltip,/次の障害 1.50 ATR.*参考/);assert.match(c.DualStatusText(),/B M5帯内/);
  assert.equal(c.objects.get('test_early.dot0').text,side>0?'▲':'▼');
  c.ShowM3Details=true;c.PaintEarly(true);
  assert.equal(mark(1980).text,base+' 逆行 反');assert.equal(mark(2880).text,base+' M5帯内 抜');
  c._Period=16385;c.ShowM3Details=false;c.PaintEarly(true);
  assert.equal(mark(180).text,base);assert.equal(mark(1980).text,base+' 逆行');
  assert.equal(mark(2880).text,base+' M5帯内 ×2');assert(!mark(1080));
  assert(mark(2880).tooltip.includes('1080 '+base+' M5帯内'));assert(!mark(2880).tooltip.includes('1980'));
  assert.equal(new Set([180,1980,2880].map(t=>mark(t).price)).size,3);
  assert.equal(JSON.stringify([c.dualMain,c.dualMainFacts]),before);assert.deepEqual(c.calls,[]);
 }
});
test('M3 A! warnings keep their own history, controls and latest status apart from regular A signals',()=>{
 assert.match(main,/input bool ShowM3Warnings=true;/);
 for(const side of [1,-1])for(const mode of [1,2,3]){
  const c=m3Ui(side),label=side>0?'M3 BULL A':'M3 BEAR A';
  c.EarlyMode=mode;c.EarlyMinimumDisplayRank=2;c.TimeToString=String;c.earlyNotify=false;
  c.dualFastFacts=[{setup:2,m3Closed:360,cloud3:side}];c.dualMain[0].grade=2;
  c.dualM3=[0,180,360].map(time=>({...c.dualM3[0],time}));
  c.dualClosed=c.earlyProcessed=540;
  c.dualWarnings=[180,540].map(closed=>({closed,side,price:4000+side,vwap:4000,bodyATR:1.2,atrBefore:1,spaceR:0}));
  const before=JSON.stringify([c.dualMain,c.dualWarnings]);
  const draw=()=>{c.PaintEarly(true);return c.objects.get('test_early.warn3.540');};
  const ordinary=()=>c.objects.get('test_early.m3.360');
  for(const period of [1,3,15,16385]){
   c._Period=period;const mark=draw(),grouped=period>3;
   assert.equal(mark.time,540);assert.equal(mark.text,label+'!'+(grouped?' ×2':''));
   assert.equal(c.objects.has('test_early.warn3.180'),!grouped);
   assert.match(mark.tooltip,/反対帯内.*\n確定 540/);assert.match(mark.tooltip,/VWAP 4000\.00.*スイング/);
   assert.match(mark.tooltip,/通常A.*エントリー.*SL/);assert.equal(ordinary().text,label);
   assert.notEqual(mark.OBJPROP_COLOR,ordinary().OBJPROP_COLOR);
   assert(c.DualStatusText().includes(label+'! 540 broker'));
  }
  c.EarlyDisplayCount=1;assert.equal(draw().text,label+'!');assert(ordinary());
  for(const [key,value] of [['ShowM3Warnings',false],['EarlyMinimumDisplayRank',3],['showEarly',false],['EarlyMode',0],['earlyReady',false],['dualReady',false],['earlyProcessed',539],['dualClosed',539]]){
   const prior=c[key];c[key]=value;assert(!draw(),key);
   if(key==='ShowM3Warnings')assert(ordinary());
   if(key!=='EarlyMode')assert(!c.DualStatusText().includes(label+'! 540 broker'));
   c[key]=prior;assert(draw());
  }
  assert.equal(JSON.stringify([c.dualMain,c.dualWarnings]),before);assert.deepEqual(c.calls,[]);
 }
});
test('unranked M3 recovery candidates are opt-in, anchored at the close, and grouped separately from all other markers',()=>{
 assert.match(main,/input bool ShowM3Recovery=false;/);assert.match(main,/input bool NotifyM3Recovery=false;/);
 for(const side of [1,-1])for(const mode of [1,2,3]){
  const c=m3Ui(side),root='test_early.',label=side>0?'M3 反転候補↑':'M3 反転候補↓';
  c.EarlyMode=mode;c.TimeToString=String;c.ShowM3Holds=true;
  c.dualFastFacts=[{setup:2,m3Closed:360,cloud3:side}];
  c.dualM3=[0,180,360,540,720].map(time=>({...c.dualM3[0],time}));
  c.dualSteps=c.dualM3.map(b=>({closed:b.time+180,side,change:b.time===720?2:0,began:900,level:4000,price:4001,broken:3999}));
  c.dualWarnings=[{side,closed:900,price:4000+side,vwap:4000,bodyATR:1.2,atrBefore:1}];
  c.dualHolds=[{side,closed:900,price:4000,pairMoveATR:.81,spaceR:0,inside:true}];
  c.dualRecoveries=[180,540,900].map(closed=>({side:closed===540?-side:side,closed,price:4000,priorMoveATR:1.43,
   bodyATR:.88,closePosition:.91,reference:4000-.5*side,ema13:4000-.7*side}));
  c.dualClosed=c.earlyProcessed=900;
  const rec=t=>c.objects.get(root+'r3.'+t),draw=()=>{c.PaintEarly(true);return rec(900);};
  const existing=()=>[...c.objects.entries()].filter(([k])=>k.startsWith(root)&&!k.includes('.r3.'));
  const original=JSON.stringify([c.dualRecoveries,c.dualMain,c.dualWarnings,c.dualHolds,c.dualSteps]);
  assert(!draw());assert(!c.objects.get('test_early').tooltip.includes('反転候補'));
  c.NotifyM3Recovery=true;assert(!draw());c.NotifyM3Recovery=false;
  for(const period of [1,3,16385]){
   c._Period=period;c.ShowM3Recovery=false;assert(!draw());
   const before=structuredClone(existing());
   c.ShowM3Recovery=true;const marker=draw();
   assert.deepEqual(existing(),before);assert.equal(marker.time,900);
   assert.equal(marker.text,label+(period>3?' ×2':''));
   assert.equal(marker.OBJPROP_FONT,'Meiryo');assert.equal(marker.OBJPROP_TIMEFRAMES,c.OBJ_ALL_PERIODS);
   assert.match(marker.tooltip,/試験・ランクなし・再構築.*\n確定 900 broker/);
   assert.match(marker.tooltip,side>0?/直前9本で 1.43 ATR 下落.*0.88 ATR/:/直前9本で 1.43 ATR 上昇.*0.88 ATR/);
   assert.match(marker.tooltip,side>0?/高値から値幅の 9.0%/:/安値から値幅の 9.0%/);
   assert.match(marker.tooltip,side>0?/EMA13 3999\.30.*直前3本の高値 3999\.50.*上抜け/:/EMA13 4000\.70.*直前3本の安値 4000\.50.*下抜け/);
   assert.match(marker.tooltip,/先の帯・利幅は未判定.*注文や撤回はありません/);
   assert(!marker.text.includes('A!'));assert.equal(Boolean(rec(180)),period<=3);
   assert.equal(rec(540).text,side>0?'M3 反転候補↓':'M3 反転候補↑');
   assert.match(c.objects.get('test_early').tooltip,/紫のM3反転候補/);
   if(period>3)assert(marker.tooltip.includes('180 '+label));
   for(const key of ['m3.360','warn3.900','turn3.900','hold3.900']){
    const other=c.objects.get(root+key);assert(other,key);
    assert.notEqual(marker.OBJPROP_COLOR,other.OBJPROP_COLOR);
    assert.notEqual(marker.price,other.price);
   }
  }
  c.EarlyMinimumDisplayRank=3;c.EarlyDisplayCount=1;c.earlyNotify=false;
  assert.equal(draw().text,label);assert(!rec(540));assert(!rec(180));
  for(const [key,value] of [['ShowM3Recovery',false],['showEarly',false],['EarlyMode',0],['earlyReady',false],
   ['dualReady',false],['earlyProcessed',899],['dualClosed',899]]){
   const prior=c[key];c[key]=value;assert(!draw(),key);c[key]=prior;assert(draw());
  }
  c.dualM3[4].time++;assert(!draw());
  assert.equal(JSON.stringify([c.dualRecoveries,c.dualMain,c.dualWarnings,c.dualHolds,c.dualSteps]),original);
  assert.deepEqual(c.calls,[]);
 }
});
test('M1 shows native M3 at the decision close with independent rank, space and timing, without moving the original M1 arrow',()=>{
 for(const side of [1,-1]) {
  const c=m3Ui(side);c.Controls();c.PaintEarly(true);
  const orig=c.objects.get('test_early.dot0'),m=c.objects.get('test_early.m3.360');
  assert.equal(orig.text,side>0?'▲':'▼');assert.equal(orig.time,360);
  assert.equal(m.text,side>0?'M3 BULL B':'M3 BEAR B');assert.equal(m.time,360);
  assert.equal(m.OBJPROP_TIMEFRAMES,c.OBJ_ALL_PERIODS);assert((orig.price-m.price)*side>.5);
  assert.match(m.tooltip,/押し戻りから再始動.*2本 0.50 ATR/);assert.match(m.tooltip,/M3終値境界/);
  const tri=c.objects.get('test_early.tri3.360');
  assert.equal(tri.text,orig.text);assert.equal(tri.time,360);assert.equal(tri.tooltip,m.tooltip);
  assert.equal(tri.OBJPROP_ANCHOR,side>0?c.ANCHOR_UPPER:c.ANCHOR_LOWER);
  assert.equal(tri.OBJPROP_COLOR,side>0?'0,105,73':'171,36,56');
  assert.equal(tri.OBJPROP_FONTSIZE,11);assert(tri.OBJPROP_FONTSIZE>orig.OBJPROP_FONTSIZE);
  assert((orig.price-tri.price)*side>0);assert((tri.price-m.price)*side>0);
  assert.match(m.tooltip,/通知対象ランク/);assert.equal(c.calls.length,0);
  c.M3MinimumNoticeRank=2;c.PaintEarly(true);
  assert.match(c.objects.get('test_early.tri3.360').tooltip,/通知ランク未満/);
  c.EarlyMode=3;c.Controls();c.PaintEarly(true);
  assert.equal(c.objects.get('test_early').text,'初動M3');assert(!c.objects.has('test_early.dot0'));
  assert.equal(c.objects.get('test_early.m3.360').text,m.text);
  c.EarlyMode=0;c.PaintEarly(true);assert(!c.objects.has('test_early.m3.360'));
  const classic=c.objects.get('test_early.dot0');
  assert.match(orig.tooltip,/従来M1表示専用/);assert(!classic.tooltip.includes('表示専用'));
  assert.deepEqual({...classic,tooltip:orig.tooltip},orig);
 }
});
test('native M3 signals and turns keep their exact confirmation time on all 21 periods, without adding notices',()=>{
 const periods=[1,2,3,4,5,6,10,12,15,20,30,16385,16386,16387,16388,16390,16392,16396,16408,32769,49153];
 for(const side of [1,-1])for(const mode of [1,2,3]){
  const c=m3Ui(side);c.EarlyMode=mode;c.dualFastFacts=[{setup:2,m3Closed:360,cloud3:side}];
  c.dualSteps=[{side,change:2,level:3995,broken:3999,closed:360,began:360,price:4000}];
  c.dualWritable=false;c.earlyStoreOK=false;
  const original=JSON.stringify([c.dualMain,c.dualSteps,c.dualM3]);
  for(const p of [...periods,1]){
   c._Period=p;c.Controls();c.PaintEarly(true);
   const mark=c.objects.get('test_early.m3.360'),turn=c.objects.get('test_early.turn3.360');
   assert.equal(mark.text,side===1?'M3 BULL B':'M3 BEAR B');assert.equal(mark.time,360);
   assert.equal(c.objects.get('test_early.tri3.360').time,360);
   assert.equal(turn.text,side===1?'M3 転換↑':'M3 転換↓');assert.equal(turn.time,360);
   assert.equal(mark.OBJPROP_TIMEFRAMES,c.OBJ_ALL_PERIODS);assert.equal(turn.OBJPROP_TIMEFRAMES,c.OBJ_ALL_PERIODS);
   const m1=p===1&&mode!==3;
   assert.equal(c.objects.has('test_early.dot0'),m1);
   assert.equal(c.objects.get('test_early').text,m1?'M1＋M3 !':'初動M3 !');
   assert.equal(c.objects.get('test_early').tooltip.includes('緑▲'),m1);
   assert.equal(c.calls.length,0);
  }
  assert.equal(JSON.stringify([c.dualMain,c.dualSteps,c.dualM3]),original);
 }
});
test('long charts group only the same display bar, event kind and direction; ranks and closes survive a period change',()=>{
 const c=m3Ui();c._Period=15;c.TimeToString=String;
 c.iBarShift=(_symbol,period,time,exact)=>{assert.equal(period,15);assert.equal(exact,false);return 1-Math.floor(time/900);};
 const entry=c.dualMain[0],fact=c.dualMainFacts[0],source=c.dualM3[0];
 const times=[180,360,540,720,900,1080];
 c.dualMain=times.map((closed,i)=>({...entry,source:closed-180,closed,episode:closed,grade:i===0?3:1,side:i===2?-1:1}));
 c.dualM3=times.map(t=>({...source,time:t-180}));
 c.dualMainFacts=times.map(()=>({...fact}));
 c.dualSteps=times.map(closed=>({closed,side:1,change:closed===720?2:0,price:4000,broken:3999,level:3995}));
 c.dualClosed=c.earlyProcessed=900;
 c.labelBoxes=[{left:450,right:650,top:330,bottom:360}];
 const labels=()=>[...c.objects.keys()].filter(k=>k.includes('early.m3.')).sort();
 c.PaintEarly(true);
 const triangles=()=>[...c.objects.keys()].filter(k=>k.includes('early.tri3.')).sort();
 assert.deepEqual(triangles(),times.slice(0,-1).map(t=>'test_early.tri3.'+t));
 assert.deepEqual(labels(),[540,720,900].map(t=>'test_early.m3.'+t));
 assert.equal(c.objects.get('test_early.m3.540').text,'M3 BEAR B');
 const latest=c.objects.get('test_early.m3.720');
 assert.equal(latest.text,'M3 BULL B ×3');assert.equal(latest.time,720);
 assert.match(latest.tooltip,/確定 720 broker/);assert.match(latest.tooltip,/360 M3 BULL B\n180 M3 BULL S/);
 assert.equal(c.objects.get('test_early.turn3.720').text,'M3 転換↑');
 assert.equal(c.objects.get('test_early.m3.900').text,'M3 BULL B');
 const prices=['m3.720','turn3.720','m3.900'].map(n=>c.objects.get('test_early.'+n).price);
 assert.equal(new Set(prices).size,3);assert.equal(c.labelBoxes.length,1);
 c.EarlyDisplayCount=3;c.PaintEarly(true);assert.equal(c.objects.get('test_early.m3.720').text,'M3 BULL B');
 c.EarlyDisplayCount=16;c._Period=3;c.PaintEarly(true);
 assert.deepEqual(labels(),times.slice(0,-1).map(t=>'test_early.m3.'+t));assert.equal(c.objects.get('test_early.m3.180').text,'M3 BULL S');
 assert.equal(c.objects.get('test_early.m3.720').text,'M3 BULL B');
 c.showEarly=false;c.PaintEarly(true);assert.deepEqual(triangles(),[]);assert.deepEqual(labels(),[]);assert(!c.objects.has('test_early.turn3.720'));
});
test('M3 overlay never requires an M1 marker or a live notice, never draws a forming bar, and clears on toggle',()=>{
 const c=m3Ui();c.earlyWaveLabels=[];c.earlyNotify=false;
 const mark=()=>{c.PaintEarly(true);return c.objects.get('test_early.m3.360');};
 assert.match(mark().tooltip,/通知OFF/);
 for(const [k,v] of [['dualClosed',359],['earlyProcessed',359],['dualReady',false],['earlyReady',false],['showEarly',false],['EarlyMinimumDisplayRank',2]]){
  const prev=c[k];c[k]=v;assert(!mark());c[k]=prev;assert(mark());
 }
 c.dualMain.push({...c.dualMain[0],source:360,closed:540,type:3});c.dualClosed=540;c.earlyProcessed=540;
 assert.match(mark().tooltip,/境界通過/);assert(!c.objects.has('test_early.m3.540'));
 c.dualM3=[];assert(!mark());
});
test('one info button opens and closes all explanatory text without changing initial signals or notifications',()=>{const c=ui();c.Controls();c.OnChartEvent(2,0,0,'test_details');assert.equal([...c.objects.values()].filter(x=>x.type==='box').length,1);assert.equal(c.objects.get('test_panel0')?.text,'M1 BULL A');assert.equal(c.showEarly,true);assert.equal(c.earlyNotify,true);c.OnChartEvent(2,0,0,'test_details');assert.equal([...c.objects.values()].filter(x=>x.type==='box').length,0);assert.equal(c.showEarly,true);assert.equal(c.earlyNotify,true);});
test('settings expand and collapse actual secondary controls without toggling their features',()=>{const c=ui();c.Controls();c.OnChartEvent(2,0,0,'test_settings');assert.equal([...c.objects.values()].filter(x=>x.type==='button').length,21);assert.equal(c.objects.get('test_exportSetup').slot,20);assert(c.objects.has('test_earlyNotify'));c.OnChartEvent(2,0,0,'test_bb');assert.equal(c.showBB,false);c.OnChartEvent(2,0,0,'test_weakZones');assert.equal(c.showWeakZones,true);assert.deepEqual(c.calls.filter(x=>x.persist).at(-1).persist,['same-settings.weakz',1]);c.OnChartEvent(2,0,0,'test_settings');assert.equal([...c.objects.values()].filter(x=>x.type==='button').length,7);assert.equal(c.showBB,false);assert.equal(c.earlyNotify,true);assert.equal(c.showDetails,false);});
test('AI settings preserve the draft through redraws, saves and rejected applies; the manual button stays independent',()=>{
 const c=ui(260),click=name=>c.OnChartEvent(2,0,0,'test_'+name),get=name=>c.objects.get('test_'+name);
 c.Controls();
 assert.equal(get('export').text,'AI保存');
 assert.match(get('export').tooltip,/表示設定/);
 click('settings');click('exportSetup');
 assert.equal(get('ai.folder').text,'MultiAnalyzerGold');
 assert.equal(get('ai.minutes').text,'5');
 assert.equal(get('ai.auto').text,'自動 OFF');
 assert.equal(get('ai.replace').text,'自動：上書き');
 assert.equal(get('ai.manual').text,'手動：上書き');
 assert.match(get('export').tooltip,/手動保存 上書き.*別ファイル/);
 assert.equal(get('ai.jst').text,'全取引時間');
 get('ai.folder').text='../Gold';
 get('ai.minutes').text='1441';
 click('ai.auto');click('ai.replace');click('ai.jst');
 c.OnChartEvent(1,0,0,'');
 click('export');
 assert.equal(c.calls.filter(x=>x==='export').length,1);
 assert.equal(c.aiEnabled,false);
 assert.equal(get('ai.auto').text,'自動 ON');
 assert.equal(get('ai.replace').text,'自動：履歴');
 assert.equal(get('ai.manual').text,'手動：上書き');
 assert.match(get('ai.jst').text,/JST/);
 click('ai.apply');
 assert.match(get('ai.status').text,/保存先/);
 assert.equal(c.aiFolder,'MultiAnalyzerGold');
 get('ai.folder').text='Review/Gold';
 click('ai.apply');
 assert.match(get('ai.status').text,/1440/);
 get('ai.minutes').text='15';
 const editor=get('ai.minutes');
 c.aiStatus='手動保存済み';c.aiLastFile='MultiAnalyzerGold/MT5-GOLD-001.json';c.UpdateExportBadge();
 assert.equal(get('ai.minutes'),editor);
 assert.equal(editor.text,'15');
 assert.match(get('ai.status').text,/1440/);
 assert(get('export').tooltip.includes(c.aiLastFile));
 click('ai.apply');
 assert.deepEqual(c.calls.filter(x=>x.apply).at(-1).apply,['Review/Gold','15',true,false,true,true]);
 assert(!get('ai.box'));
 assert.equal(get('export').text,'AI保存 自動');
 assert.match(get('export').tooltip,/Review\/Gold/);
 assert.match(get('export').tooltip,/15分ごと.*履歴.*翌2時/);
 click('exportSetup');
 assert.equal(get('ai.minutes').text,'15');
 assert.equal(get('ai.folder').text,'Review/Gold');
 click('ai.auto');click('ai.cancel');
 assert.equal(c.aiEnabled,true);
 click('exportSetup');click('ai.auto');click('ai.apply');
 assert.equal(c.aiEnabled,false);
 assert.equal(get('export').text,'AI保存');
 click('export');
 assert.equal(c.calls.filter(x=>x==='export').length,2);
});
test('manual and scheduled overwrite modes commit independently and cancel discards the manual draft',()=>{
 const c=ui(),click=name=>c.OnChartEvent(2,0,0,'test_'+name),get=name=>c.objects.get('test_'+name);
 c.Controls();click('settings');click('exportSetup');
 click('ai.manual');c.OnChartEvent(1,0,0,'');
 assert.equal(get('ai.manual').text,'手動：履歴');
 assert.equal(get('ai.replace').text,'自動：上書き');
 assert.equal(c.aiManualReplace,true);
 click('ai.apply');
 assert.deepEqual(c.calls.filter(x=>x.apply).at(-1).apply,['MultiAnalyzerGold','5',false,true,false,false]);
 assert.match(get('export').tooltip,/手動保存 履歴/);
 assert.match(get('export').tooltip,/自動保存 OFF.*上書き/);
 click('exportSetup');click('ai.manual');click('ai.cancel');
 assert.equal(c.aiManualReplace,false);
 click('exportSetup');assert.equal(get('ai.manual').text,'手動：履歴');
 click('ai.auto');click('ai.replace');click('ai.apply');
 assert.equal(c.aiEnabled,true);assert.equal(c.aiReplace,false);assert.equal(c.aiManualReplace,false);
 click('exportSetup');click('ai.manual');click('ai.apply');
 assert.equal(c.aiManualReplace,true);assert.equal(c.aiReplace,false);assert.equal(c.aiEnabled,true);
});
test('AI settings fit the chart, report save status and yield to price alerts or collapsed settings',()=>{
 for(const width of [220,243,244,260,331,332,343,344,440,828,1838]){
  const c=ui(width),click=name=>c.OnChartEvent(2,0,0,'test_'+name),get=name=>c.objects.get('test_'+name);
  c.Controls();click('settings');click('environment');
  const top=c.PanelTop();
  click('priceAlert');assert(get('priceForm.input'));
  click('exportSetup');assert(!get('priceForm.input'));
  assert.equal(get('ai.box').OBJPROP_YDISTANCE,top);
  assert.equal(c.PanelTop(),top+c.ExportPanelHeight());
  assert(get('ai.minutes').OBJPROP_XSIZE>=36);
  const controls=[...c.objects].filter(([id])=>id.startsWith('test_ai.')&&id!=='test_ai.box');
  for(const [id,a] of controls)for(const [other,b] of controls)if(id!==other){
   const apart=(p,q)=>p.OBJPROP_XDISTANCE+p.OBJPROP_XSIZE<=q.OBJPROP_XDISTANCE||p.OBJPROP_YDISTANCE+p.OBJPROP_YSIZE<=q.OBJPROP_YDISTANCE;
   assert(apart(a,b)||apart(b,a),width+' '+id+' '+other);
  }
  for(const [id,obj] of c.objects)if(id.startsWith('test_ai.')){
   assert(obj.OBJPROP_XSIZE>0 && obj.OBJPROP_XDISTANCE+obj.OBJPROP_XSIZE<=width,id);
   assert(obj.OBJPROP_YDISTANCE+obj.OBJPROP_YSIZE<c.PanelTop(),id);
  }
  c.aiStatus='あいうえおかきくけこさしすせそたちつてとなにぬね';
  c.UpdateExportBadge();
  assert.equal(get('ai.status').text+(get('ai.status2')?.text||''),c.aiStatus);
  assert.equal(get('ai.status').tooltip,c.aiStatus);
  get('ai.minutes').text='90';
  click('priceAlert');assert(!get('ai.box'));assert(get('priceForm.input'));
  click('exportSetup');assert.equal(get('ai.minutes').text,'5');
  click('settings');assert(!get('ai.box'));assert(!get('exportSetup'));
  click('settings');assert.equal(c.PanelTop(),top);
  assert(!c.calls.some(x=>x.apply));
 }
});
test('price alert validates the tick grid, arms from either side and triggers once on a fresh crossing',()=>{
 const c=ui(260);
 c.Controls();
 const click=name=>c.OnChartEvent(2,0,0,'test_'+name);
 const editor=()=>c.objects.get('test_priceForm.input');
 const alerts=()=>c.calls.filter(x=>x.alert);
 assert(!editor());
 click('priceAlert');
 editor().text='1e3';
 click('priceForm.set');
 assert.equal(c.priceAlertNote,'有効な価格を入力');
 assert.equal(c.priceAlertLevel,0);
 assert.equal(c.MAPriceAlertPrice(' 104.25 ',.25,2),104.25);
 assert.equal(c.MAPriceAlertPrice(' 104.24 ',.25,2),0);
 editor().text='3605.70';
 c.Controls();
 assert.equal(editor().text,'3605.70');
 click('priceForm.set');
 assert.equal(c.priceAlertLevel,-3605.70);
 assert(!editor());
 assert.equal(c.objects.get('test_priceLevel').OBJPROP_PRICE,3605.70);
 c.WatchPriceAlert();
 c.quoteFresh=false;c.liveQuote=3604;c.WatchPriceAlert();
 assert.equal(alerts().length,0);
 c.quoteFresh=true;c.WatchPriceAlert();c.WatchPriceAlert();
 assert.equal(alerts().length,1);
 assert.equal(c.priceAlertLevel,0);
 assert(!c.objects.has('test_priceLevel'));
 click('priceAlert');editor().text='3614.50';click('priceForm.set');
 assert.equal(c.priceAlertLevel,3614.50);
 click('priceAlert');click('priceForm.clear');
 c.liveQuote=3614.50;c.WatchPriceAlert();
 assert.equal(alerts().length,1);
 assert.equal(c.priceAlertLevel,0);
 assert.equal(c.MAPriceAlertReached(3614.50,3614.50),true);
});
test('countertrend display hides weak signals only, restores both directions and leaves events intact',()=>{
 const c=ui();
 c.earlyEvents.push({...c.earlyEvents[0],grade:1},{...c.earlyEvents[0],side:-1,grade:1});
 c.earlyWaveLabels.push({eventIndex:1,ending:0},{eventIndex:2,ending:1});
 c.earlyCountertrend=[false,true,false];
 const before=JSON.stringify(c.earlyEvents);
 c.PaintEarly(true);
 assert(!c.objects.has('test_early.dot1'));
 assert.equal(c.objects.get('test_early.dot2').text,'▼');
 assert.equal(c.objects.get('test_early.dot2').OBJPROP_COLOR,'157,71,76');
 assert.equal(c.objects.get('test_early.dot2').OBJPROP_FONTSIZE,8);
 c.OnChartEvent(2,0,0,'test_settings');
 c.OnChartEvent(2,0,0,'test_counterEarly');
 assert.deepEqual(c.calls.filter(x=>x.persist).at(-1).persist,['same-settings.ctEarly',1]);
 assert.equal(c.objects.get('test_early.dot1').text,'▲');
 assert.match(c.objects.get('test_early.dot1').tooltip,/逆行/);
 assert.equal(c.earlyNotify,true);
 assert.equal(JSON.stringify(c.earlyEvents),before);
});
test('info displays offscreen path only while connected and the reversal bands are enabled',()=>{
 const c=ui();
 c.zonePathText='売り帯 ↑\n売1 [S] H4 FVG 120–130（画面外）';
 c.OnChartEvent(2,0,0,'test_details');
 assert.equal(c.objects.get('test_panel2')?.text,'売1 [S] H4 FVG 120–130（画面外）');
 c.homeLive=false;c.Panel('offline');
 assert(![...c.objects.values()].some(x=>x.text?.includes('画面外')));
 c.homeLive=true;c.showBands=false;c.Panel('bands off');
 assert(![...c.objects.values()].some(x=>x.text?.includes('画面外')));
});
test('optional environment preserves divergent cloud and structure and withholds a stale reading',()=>{
 const c=ui(260);
 c.Controls();
 c.Panel('technical');
 assert(!c.objects.has('test_env.0'));
 c.OnChartEvent(2,0,0,'test_settings');
 c.OnChartEvent(2,0,0,'test_environment');
 c.RememberEnvironment(2,[{ready:true,time:7200,ribbon:-1,structure:1}]);
 c.RememberEnvironment(3,[{ready:false,time:7200,ribbon:1,structure:1}]);
 c.RememberEnvironment(4,[{ready:true,time:86400,ribbon:-1,structure:-1}]);
 c.OnChartEvent(2,0,0,'test_settings');
 assert.deepEqual(c.calls.filter(x=>x.persist).at(-1).persist,['same-settings.env',1]);
 assert.equal(c.objects.get('test_env.3')?.text,'H1 ↓ / ↑');
 assert.equal(c.objects.get('test_env.4')?.text,'H4 ? / ?');
 assert.equal(c.objects.get('test_env.5')?.OBJPROP_COLOR,'sell');
 assert(c.objects.get('test_env.5').OBJPROP_YDISTANCE+18<c.PanelTop());
 assert(![...c.objects.values()].some(x=>x.type==='box'));
 c.homeLive=false;
 c.Panel('offline');
 assert.equal(c.objects.get('test_env.3')?.text,'H1 ? / ?');
 c.OnChartEvent(2,0,0,'test_settings');
 c.OnChartEvent(2,0,0,'test_environment');
 assert(![...c.objects.keys()].some(k=>k.startsWith('test_env.')));
});
test('responsive slots stay on the chart and release the unused explanation height',()=>{for(const width of [260,440,648,828,1838]){const c=ui(width);for(const expanded of [false,true]){const columns=c.MAHomeColumns(width),count=c.MAHomeControlCount(expanded);for(let slot=0;slot<count;slot++){assert(12+(slot%columns)*100+96<=width);assert(22+Math.floor(slot/columns)*30+26<c.MAHomePanelTop(width,expanded));}}assert(c.MAHomePanelTop(width,false)<=c.MAHomePanelTop(width,true));}assert.equal(ui().MAHomePanelTop(828,false),58);});
test('presentation never consumes or rewrites source events and frozen P/EXIT and ledger cores remain home.7 bytes',()=>{const c=ui();const events=JSON.stringify(c.earlyEvents);for(const name of ['details','settings','early','early','details','settings'])c.OnChartEvent(2,0,0,'test_'+name);assert.equal(JSON.stringify(c.earlyEvents),events);assert.match(main,/showDetails=InitialDetails;settingsOpen=false;/);assert(!main.includes('showDetails=GlobalVariableCheck'));assert(main.includes('ObjectsDeleteAll(0,"MAGold_"+IntegerToString(ChartID())+"_");'));assert(main.includes('showMorning=InitialMorningMap;'));assert(main.includes('earlyNotify=GlobalVariableCheck(key+".earlyNotify")'));
 // Only the JSON export writer changed. All ledger writes and bytes around it must still match home.7.
 const script="import zipfile,pathlib;z=zipfile.ZipFile('downloads/MultiAnalyzerGoldHome-1.0.0-home.7.zip');p=pathlib.Path('mt5/home');names=['MAFlowCore.mqh','MAZoneCore.mqh','MAHistoryCore.mqh','MAResponseCore.mqh','MABrokerCost.mqh','MAZoneImportance.mqh','MAPDisplayCore.mqh','MADayMapCore.mqh','MAMorningCore.mqh','MAMorningView.mqh','MAEarlyLedgerView.mqh','MAEarlyExitsView.mqh','MAEarlyContinuityView.mqh']\ndef checked(n):\n data=(p/n).read_bytes()\n if n=='MAEarlyExitsView.mqh':\n  assert data.count(b'AiWrite(file,')==z.read(n).count(b'FileWriteString(file,')\n  data=data.replace(b'AiWrite(file,',b'FileWriteString(file,')\n return data\n[(None if checked(n).replace(b'\\r\\n',b'\\n')==z.read(n).replace(b'\\r\\n',b'\\n') else (_ for _ in ()).throw(Exception(n))) for n in names];print('unchanged cores and acquisition/export verified')";
 const r=cp.spawnSync('python',['-c',script],{cwd:root,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);
});

test('M3 structure turns have their own muted marker at confirmation, independent of M1, B grades and notifications',()=>{
 const c=m3Ui();c.earlyWaveLabels=[];c.EarlyMinimumDisplayRank=2;
 c.dualSteps=[{side:-1,change:2,level:4100,broken:4001,closed:360,began:360,price:4000}];
 const mark=()=>{c.PaintEarly(true);return c.objects.get('test_early.turn3.360');};
 assert.equal(mark().text,'M3 転換↓');assert.equal(mark().time,360);
 assert.match(mark().tooltip,/表示のみ.*再構築/);assert.match(c.DualStructureStatus(),/下向き.*4100.00/);
 assert(!c.objects.has('test_early.m3.360'));assert.equal(c.calls.length,0);
 c.dualSteps[0].change=1;assert(!mark());c.dualSteps[0].change=3;assert(!mark());
 c.dualSteps[0].change=2;c.dualSteps[0].side=1;assert.equal(mark().text,'M3 転換↑');
 c.dualClosed=359;assert(!mark());c.dualClosed=360;
 c.EarlyMinimumDisplayRank=1;c.dualMainFacts[0].breakoutPriority=true;
 c.ShowM3Structure=false;assert(!mark());assert.equal(c.DualStructureStatus(),'');
 assert.match(c.objects.get('test_early.m3.360').tooltip,/境界はM3の直前8本/);
 c.dualMainFacts[0].breakoutPriority=false;c.dualMainFacts[0].counterReaction=true;
 mark();assert.match(c.objects.get('test_early.m3.360').tooltip,/M5 EMAの両方に逆行/);
});

test('notice lock and recovery stay visible with collapsed info, without toggling alerts or hiding markers',()=>{
 const c=m3Ui();c.settingsOpen=true;c.earlyLease=-1;c.earlyStoreOK=false;c.dualWritable=false;
 c.Controls();c.PaintEarly(true);
 const tag=()=>c.objects.get('test_early'),btn=()=>c.objects.get('test_earlyNotify');
 assert.match(tag().text,/ !$/);assert.match(tag().tooltip,/排他権待ち/);assert.equal(btn().text,'通知保留');
 assert(c.objects.get('test_early.m3.360'));assert.equal(c.earlyNotify,true);
 c.earlyLease=2;c.earlyStoreOK=true;c.PaintEarly(true);
 assert.match(tag().tooltip,/記録用ファイル/);assert.equal(btn().text,'通知保留');
 c.dualWritable=true;c.PaintEarly(true);assert(!tag().text.includes('!'));assert.equal(btn().text,'M3通知');
 c.earlyNotify=false;c.earlyLease=-1;c.earlyStoreOK=false;c.PaintEarly(true);
 assert(!tag().text.includes('!'));assert.equal(btn().on,false);assert(!c.calls.length);
});

test('M3 watch is a separate caption and clears on the next non-watch close, focus mode or hide',()=>{
 for(const [kind,side,label] of [[1,1,'売り失速'],[1,-1,'買い失速'],[2,1,'収束↑'],[2,-1,'収束↓'],[2,0,'収束']]){
  const c=m3Ui(),id='test_early.watch3.360';
  c.dualWatch=[{closed:360,price:4000,low:3997,high:4002,kind,side}];
  c.PaintEarly(true);assert(!c.objects.has(id));assert(c.objects.has('test_early.m3.360'));
  c.dualMain=[];c.dualMainFacts=[];
  c.PaintEarly(true);assert.equal(c.objects.get(id).text,'M3 '+label);
  assert.match(c.objects.get(id).tooltip,/観察のみ.*通知なし/);
  c.ShowM3Watch=false;c.PaintEarly(true);assert(!c.objects.has(id));
  c.ShowM3Watch=true;c.M3FocusOnly=true;c.PaintEarly(true);assert(!c.objects.has(id));
  c.M3FocusOnly=false;c.dualClosed=540;c.PaintEarly(true);assert(!c.objects.has(id));
 }
});
