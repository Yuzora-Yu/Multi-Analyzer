const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'mt5/home');
const main=fs.readFileSync(path.join(dir,'MultiAnalyzerGoldHome.mq5'),'utf8');
const early=fs.readFileSync(path.join(dir,'MAEarlyWavePaint.mqh'),'utf8');
const priceAlert=fs.readFileSync(path.join(dir,'MAPriceAlert.mqh'),'utf8');
// Execute the native presentation functions with chart-object/API stubs.
// This checks behavior; native rendering is checked separately in MT5.
function body(source,name){const re=new RegExp('(?:void|int|string|bool|double) '+name+'\\([^\\n]*?\\) \\{'),m=re.exec(source);assert(m,name);let depth=1,end=m.index+m[0].length,start=end;while(depth&&end<source.length){if(source[end]==='{')depth++;if(source[end]==='}')depth--;end++;}assert.equal(depth,0);return source.slice(start,end-1);}
function js(s){return s.replace(/\b(?:string|int|double|bool|datetime|MAEarlyEvent) (\w+)\[\]=\{([^;]*?)\};/g,'let $1=[$2];').replace(/\b(?:string|int|double) (\w+)\[\];/g,'let $1=[];').replace(/\b(?:const\s+)?(?:int|string|double|bool|datetime|color|MAEarlyEvent|MAEarlyWaveLabel|MAFlowRow)\s+/g,'let ').replace(/\((?:int|double|ENUM_TIMEFRAMES)\)/g,'');}
function ui(width=828){const objects=new Map(),calls=[];const c=vm.createContext({objects,calls,prefix:'test_',settingsOpen:false,showDetails:false,showBands:true,showBB:true,showRibbon:true,showSignals:true,showCloud:true,showRetired:true,showAllZoneFrames:false,showZoneLabels:true,showPDisplayTrace:true,showSessionProfile:true,showMorning:true,showDayMap:false,showEarly:true,earlyNotify:true,earlyDirty:true,EarlyMinimumDisplayRank:1,EarlyDisplayCount:16,_Symbol:'GOLD',PERIOD_M1:1,OBJ_PERIOD_M1:1,_Period:1,MA_EARLY_WAVE_ACTIVE:0,_Point:.01,key:'same-settings',panelText:'',
 earlyWaveLabels:[{eventIndex:0,ending:0}],earlyCountertrend:[],showCountertrendEarly:false,PaintEarlyWithdrawal:()=>{},EarlyRangeTip:()=>'',EarlyWaveProgress:()=>'',
 earlyEvents:[{type:1,grade:2,side:1,episode:100,closed:160,source:100,price:4000,atrBefore:1}],
 showEnvironment:false,showWeakZones:false,zonePathText:'',homeLive:true,environmentFrames:[300,900,3600,14400,86400],environmentRows:Array.from({length:5},()=>({closedAt:0,cloud:0,structure:0})),
 priceAlertOpen:false,priceAlertNote:'',priceAlertLevel:0,priceAlertKey:'manual-price',liveQuote:3609.71,quoteFresh:true,_Digits:2,
 FrameName:seconds=>({300:'M5',900:'M15',3600:'H1',14400:'H4',86400:'D1'})[seconds],PeriodSeconds:seconds=>seconds,
 ANCHOR_LEFT_UPPER:'left',ANCHOR_UPPER:'upper',ANCHOR_LOWER:'lower',BuyColor:()=>'buy',SellColor:()=>'sell',
 MathMax:Math.max,MathMin:Math.min,MathFloor:Math.floor,MathCeil:Math.ceil,MathAbs:Math.abs,MathRound:Math.round,MathIsValidNumber:Number.isFinite,ArraySize:a=>a.length,ArrayResize:(a,n)=>a.length=n,
 ObjectDelete:(_,n)=>objects.delete(n),ObjectsDeleteAll:(_,p)=>{for(const n of objects.keys())if(n.startsWith(p))objects.delete(n);},
 Button:(name,text,slot,on,action)=>objects.set('test_'+name,{type:'button',slot,on,text,action}),
 ObjectFind:(_,n)=>objects.has(n)?0:-1,ObjectCreate:(_,n,type)=>objects.set(n,{type}),ObjectSetInteger:(_,n,k,value)=>{const o=objects.get(n);if(o)o[k]=value;},ObjectSetString:(_,n,k,value)=>{const o=objects.get(n);if(o)o[k]=value;},
 ObjectSetDouble:(_,n,k,value)=>{const o=objects.get(n);if(o)o[k]=value;},ObjectGetString:(_,n,k)=>objects.get(n)?.[k]||'',
 OBJPROP_TOOLTIP:'tooltip',OBJ_RECTANGLE_LABEL:'box',OBJ_LABEL:'label',OBJ_TEXT:'text-marker',OBJPROP_TEXT:'text',
 ChartGetInteger:(_,k)=>k==='width'?width:600,CHART_WIDTH_IN_PIXELS:'width',
 MorningText:()=> '朝ゾーン\n固定した帯',DayMapText:()=> '前日地図',EarlyStatusText:()=> 'M1 BULL A',LiveCostSummary:()=> '費用状態',
 StringLen:s=>s.length,StringGetCharacter:(s,i)=>s.charCodeAt(i),StringSubstr:(s,i,n)=>s.slice(i,i+n),StringReplace:()=>{},StringSplit:(s,sep,out)=>{out.push(...s.split(sep));return out.length;},
 LightChart:()=>true,SignalText:(...args)=>calls.push({signal:args[0]}),EarlyTip:()=> 'source tooltip',MAEarlyGradeName:()=> 'A',MAEarlyTypeName:()=> '撤回',TimeToString:()=> '12:00',IntegerToString:String,
 iBarShift:()=>0,iLow:()=>3999,iHigh:()=>4001,
 GlobalVariableSet:(...a)=>calls.push({persist:a}),Controls:null,SetPlots:()=>{},Refresh:()=>{},PaintSessionProfile:()=>{},ChartRedraw:()=>{},EarlyNotificationTest:()=>calls.push('test'),ExportAnalysis:()=>calls.push('export'),
 CHARTEVENT_CHART_CHANGE:1,CHARTEVENT_OBJECT_CLICK:2,ApplyPalette:()=>{},RenderCandidates:()=>0,BandCaption:()=>{},PaintSignals:()=>{},PaintProfile:()=>{},RefreshEarly:()=>{},
 ChartBasis:()=> 'BID',ChartQuote:t=>t.bid,SymbolInfoDouble:()=>.01,SYMBOL_TRADE_TICK_SIZE:1,NormalizeDouble:(p,d)=>Number(p.toFixed(d)),
 StringToDouble:Number,DoubleToString:(p,d)=>p.toFixed(d),GlobalVariablesFlush:()=>{},GlobalVariableGet:()=>false,
 Alert:(...a)=>calls.push({alert:a}),
});
 c.PriceAlertQuote=t=>{t.bid=c.liveQuote;t.time=160;return c.quoteFresh;};
 const stored=new Map();
 c.GlobalVariableSet=(k,value)=>{stored.set(k,value);calls.push({persist:[k,value]});return 1;};
 c.GlobalVariableSetOnCondition=(k,value,expected)=>{if(stored.get(k)!==expected)return false;stored.set(k,value);return true;};
 // Constants affect only styling and type checks in this harness.
 for(const n of (main+early+priceAlert).match(/\b(?:OBJPROP_[A-Z_]+|OBJ_[A-Z_]+|CORNER_LEFT_UPPER|clr[A-Za-z]+|TIME_[A-Z_]+|STYLE_[A-Z_]+)\b/g)||[])if(!(n in c))c[n]=n;
 let panel=js(body(main,'Panel')).replace(/C'[^']*'/g,'0');
 let paint=js(body(early,'PaintEarly')).replace(/C'([^']*)'/g,'"$1"');
 const pure=fs.readFileSync(path.join(dir,'MAHomeUiCore.mqh'),'utf8');
 for(const [name,args] of [['MAHomeColumns','width'],['MAHomeControlCount','expanded'],['MAHomePanelTop','width,expanded'],['MAHomeEnvironmentHeight','columns']])vm.runInContext(`function ${name}(${args}){${js(body(pure,name))}}`,c);
 for(const [name,args] of [['ControlColumns',''],['EnvironmentTop',''],['PriceAlertTop',''],['PanelTop',''],['RememberEnvironment','index,flow'],['EnvironmentArrow','direction'],['EnvironmentLabel','slot,text,ink,tip'],['PaintEnvironment','']])vm.runInContext(`function ${name}(${args}){${js(body(main,name)).replace(/C'[^']*'/g,'0')}}`,c);
 for(const [name,args] of [['MAPriceAlertPrice','text,step,digits'],['MAPriceAlertLevel','price,current,point'],['MAPriceAlertReached','level,quote'],['PriceAlertStatus',''],['PlacePriceAlertObject','name,kind,x,y,width,height'],['PaintPriceAlert',''],['StorePriceAlert','level'],['ArmPriceAlert','text'],['PriceAlertClick','name'],['WatchPriceAlert','']]){
  const code=js(body(priceAlert,name).replace('},labels[]={','};string labels[]={')).replace(/C'[^']*'/g,'0').replace(/MqlTick tick;/g,'let tick={};').replace(/StringTrimLeft\(text\);StringTrimRight\(text\);/g,'text=text.trim();');
  vm.runInContext(`function ${name}(${args}){${code}}`,c);
 }
 vm.runInContext(`function Controls(){${js(body(main,'Controls'))}};function Panel(text){${panel}};function PaintEarly(force=false){${paint}};function OnChartEvent(id,lparam,dparam,sparam){${js(body(main,'OnChartEvent'))}}`,c);
 return c;
}
test('closed info has no box while the seven controls and a compact green BULL marker remain',()=>{const c=ui();c.Controls();c.Panel('technical');c.PaintEarly(true);assert.deepEqual([...c.objects.values()].filter(x=>x.type==='button').map(x=>x.slot),[0,1,2,3,4,5,6]);assert.equal([...c.objects.values()].filter(x=>x.type==='box').length,0);const marker=c.objects.get('test_early.dot0');assert.equal(marker?.type,'text-marker');assert.equal(marker.text,'▲ A');assert.equal(marker.OBJPROP_COLOR,'0,115,65');assert.equal(marker.OBJPROP_FONTSIZE,9);assert.equal(c.calls.filter(x=>x.signal).length,0);assert(!c.objects.has('test_early.header'));});
test('one info button opens and closes all explanatory text without changing initial signals or notifications',()=>{const c=ui();c.Controls();c.OnChartEvent(2,0,0,'test_details');assert.equal([...c.objects.values()].filter(x=>x.type==='box').length,1);assert.equal(c.objects.get('test_panel0')?.text,'M1 BULL A');assert.equal(c.showEarly,true);assert.equal(c.earlyNotify,true);c.OnChartEvent(2,0,0,'test_details');assert.equal([...c.objects.values()].filter(x=>x.type==='box').length,0);assert.equal(c.showEarly,true);assert.equal(c.earlyNotify,true);});
test('settings expand and collapse actual secondary controls without toggling their features',()=>{const c=ui();c.Controls();c.OnChartEvent(2,0,0,'test_settings');assert.equal([...c.objects.values()].filter(x=>x.type==='button').length,20);assert(c.objects.has('test_earlyNotify'));c.OnChartEvent(2,0,0,'test_bb');assert.equal(c.showBB,false);c.OnChartEvent(2,0,0,'test_weakZones');assert.equal(c.showWeakZones,true);assert.deepEqual(c.calls.filter(x=>x.persist).at(-1).persist,['same-settings.weakz',1]);c.OnChartEvent(2,0,0,'test_settings');assert.equal([...c.objects.values()].filter(x=>x.type==='button').length,7);assert.equal(c.showBB,false);assert.equal(c.earlyNotify,true);assert.equal(c.showDetails,false);});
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
 const script="import zipfile,pathlib;z=zipfile.ZipFile('downloads/MultiAnalyzerGoldHome-1.0.0-home.7.zip');p=pathlib.Path('mt5/home');names=['MAFlowCore.mqh','MAZoneCore.mqh','MAHistoryCore.mqh','MAResponseCore.mqh','MABrokerCost.mqh','MAZoneImportance.mqh','MAPDisplayCore.mqh','MADayMapCore.mqh','MAMorningCore.mqh','MAMorningView.mqh','MAEarlyLedgerView.mqh','MAEarlyExitsView.mqh','MAEarlyContinuityView.mqh'];[(None if (p/n).read_bytes().replace(b'\\r\\n',b'\\n')==z.read(n).replace(b'\\r\\n',b'\\n') else (_ for _ in ()).throw(Exception(n))) for n in names];print('unchanged cores and acquisition/export verified')";
 const r=cp.spawnSync('python',['-c',script],{cwd:root,encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);
});
