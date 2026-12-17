'use strict';
// Exercise the shipped MQL bodies. Chart, clock and file I/O are supplied by
// tests. Only explicit pre-v5 replays use the frozen test fixture.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const core=require('../../early-alert-core.js'),{rows}=require('../../early-alert-view.js');
const read=name=>fs.readFileSync(path.join(__dirname,'../home',name+'.mqh'),'utf8').replace(/\r\n/g,'\n');
function bind(c,name,names,src=read(name)) {
 for(const m of src.matchAll(/^(?:bool|double|int|void|string) (\w+)\(([^)]*)\) \{([\s\S]*?)(?:^\}|(?<=;)\}(?=\n))/gm)) {
  const fn=m[1];if(!names.includes(fn))continue;
  let args=m[2].split(',').filter(Boolean).map(s=>s.match(/(\w+)(?:\[\])?(\s*=\s*[^,]*)?$/).slice(1).join('')).join(',');
  if(fn==='MADualAnalyze')args=args.replace('steps,holds,','steps=[],holds=[],');
  // All multi-line functions of interest end with a brace in the first column.
  const from=m.index+m[0].indexOf('{')+1;
  const to=src[from]==='\n'?src.indexOf('\n}',from):src.indexOf('}',from);
  const body=src.slice(from,to)
   .replace(/MAM3Step state;/g,'let state={};')
   .replace('out[i]=state;','out[i]={...state};')
   .replace(/MAEarlyEvent bull,bear;/g,'let bull={},bear={};')
   .replace(/\b(?:MADualEvidence|MAEarlyEvent|MAM3Hold|MAM3Warning|MAM3Recovery|MAM3FocusEvent|MAM3Watch|MqlTick) (\w+);/g,'let $1={};')
   .replace(/\b(?:const\s+)?(?:MAEarlyEvent|MAM3Hold|MAM3Warning|MAM3Recovery|MAM3FocusEvent) (\w+)=([^;]+);/g,'let $1={...($2)};')
   .replace('dualWarnings[w]=warning;', 'dualWarnings[w]={...warning};')
   .replace('e=classic[next++];','e={...classic[next++]};')
   // Test-only tap at the room measurement, before the decision. Context
   // is not a rejection reason in v5. Pass values, never a mutable event.
   .replace('e.spaceR=room>=0?room/risk:-1;', '$&if(mainLane&&typeof auditRoom==="function")auditRoom({closed,side,setup:info.setup,space:e.spaceR,inside});')
   .replace('parts[];','parts=[];')
   .replace(/int pending\[\];/g,'let pending=[];')
   .replace(/\b(?:const\s+)?(?:datetime|bool|string|double|int|MADualEvidence|MqlRates|MAFlowRow|MAEarlyEvent|MAM3Step)\s+/g,'let ')
   .replace(/\((?:long|uint|double|int)\)/g,'')
   .replace(/StringReplace\((\w+),/g,'$1=$1.replaceAll(')
   .replace('out[n]=e;', 'out[n]={...e};').replace('facts[n]=info;', 'facts[n]={...info};')
   .replace(/(bull|bear)=e;/g,'$1={...e};');
  vm.runInContext('function '+fn+'('+args+'){'+body+'}',c,{filename:name+':'+fn});
 }
 for(const fn of names)if(typeof c[fn]!=='function')throw Error('Missing '+fn);
}
const variants=['v3','vwap','quality','v4','v5'];
function load(variant='v5') {
 if(!variants.includes(variant))throw Error('Unknown M3 comparison');
 // ZeroMemory only initializes the event/evidence/structure types here.
 const keys=[...read('MAEarlyCore').concat(read('MAEarlyDualCore').replace(/struct MAM3(?:Hold|Warning|Recovery) \{[^}]+\};/g,''),read('MAM3Structure')).matchAll(/^ (?:int|datetime|double|bool) ([\w,]+);/gm)].flatMap(x=>x[1].split(','));
 const c=vm.createContext({
  ArraySize:a=>a.length,ArrayResize:(a,n)=>a.length=n,ArrayInitialize:(a,x)=>a.fill(x),
  ZeroMemory:o=>{for(const k of keys)o[k]=0;},MathMin:Math.min,MathMax:Math.max,MathAbs:Math.abs,MathFloor:Math.floor,
  MAEarlyGrade:core.grade,MAEarlyCanNotify:core.canNotify,
  IntegerToString:String,JNumber:String,JBool:x=>String(!!x),StringFind:(s,x,i)=>s.indexOf(x,i),StringSplit:(s,sep,out)=>out.push(...s.split(sep)),StringSubstr:(s,i,n)=>s.substr(i,n),StringLen:s=>s.length,
  TimeToString:String,TIME_DATE:1,TIME_MINUTES:2,DoubleToString:(n,d)=>n.toFixed(d),_Digits:2,
  MA_EARLY_CLASSIC:0,MA_EARLY_M3_KEEP:1,MA_EARLY_DUAL:2,MA_EARLY_M3_ONLY:3,CompactM1Cautions:false,ShowM3Structure:true,dualSteps:[],EarlyMode:2,earlyNotify:true,EarlyMinimumNoticeRank:2,M3MinimumNoticeRank:1,EarlyMinimumDisplayRank:1,
  earlyBaseline:1,earlyLease:1,INVALID_HANDLE:-1,earlyStoreOK:true,dualReady:true,dualIDs:[],dualReceipts:[],dualKnown:[],dualHashes:[],
  ShowM3Details:false,ShowM3Holds:false,dualHolds:[],earlyProcessed:0,ShowM3Watch:true,M3ReviewPopupsOnly:false,dualWatch:[],
  ShowM3Warnings:true,NotifyM3Warnings:true,dualWarnings:[],
  ShowM3Recovery:false,NotifyM3Recovery:false,dualRecoveries:[],dualMain:[],M3FocusOnly:false,M3FocusBreakoutPopup:true,dualFocus:[],
  _Symbol:'TEST',_Period:1,PERIOD_M1:1,FrameName:p=>({1:'M1',3:'M3',5:'M5',16385:'H1',49153:'MN1'})[p],
  EarlySound:true,TimeGMT:()=>1000,MAJsonEscape:s=>s
 });
 bind(c,'MAEarlyCore',['MAEarlyAppend','MAEarlyZoneKnown','MAEarlyObstacle','MAEarlyGradeName','MAEarlyTypeName','MAEarlyReasonName']);
 bind(c,'MAM3Structure',['MAM3Structure']);
 bind(c,'MAM3Focus',['MAM3Focus']);
 bind(c,'MAM3Watch',['MAM3Watches']);
 bind(c,'MAEarlyDualView',['ExportM3Watch']);
 bind(c,'MAEarlyDualView',['M3FocusActive','M3FocusLabel','M3FocusID','M3FocusJson','RecordM3Focus','ExportM3Focus']);
 bind(c,'MAEarlyDualCore',['MAM3Recoveries']);
 bind(c,'MAEarlyDualView',['M3RecoveryID','M3RecoveryJson','M3RecoveryCovered','RecordM3Recovery','ExportM3Recoveries']);
 bind(c,'MAEarlyDualCore',['MADualNearVWAP','MADualHoldOK','MADualDriveATR','MAM3WarningOK']);
 bind(c,'MAEarlyDualView',['DualNextIndex','ExportDualContext','M3WarningLabel','M3WarningID','M3WarningJson','M3WarningEligible','RecordM3Warnings','ExportM3Warnings']);
 bind(c,'MAEarlyDualCore',['MADualVwap','MADualLast','MADualFresh','MADualClassify','MADualReaction','MADualPivotRoom','MADualAppend','MADualEnd','MADualPair']);
 const lane=['MADualCaution','MADualSetup','MADualLabel','MADualAnalyze'];
 if(variant==='v5')bind(c,'MAEarlyDualCore',[...lane,'MADualEvidenceOK','MADualReconsider']);
 else {
  const frozen=fs.readFileSync(path.join(__dirname,'fixtures/early-dual-v4.mqh'),'utf8').replace(/\r\n/g,'\n');
  bind(c,'early-dual-v4',[...lane,'MAEarlyGrade','MADualM3Quality','MADualResolveM3','MADualRoomOK'],frozen);
  if(variant==='v3')c.MADualM3Quality=()=>true;
  if(variant==='vwap')c.MADualM3Quality=(e,info)=>!c.MADualNearVWAP(e,info);
  if(variant!=='v4')c.MADualDriveATR=()=>-1;
 }
 bind(c,'MAEarlyView',['RetryEarlyWriter','EarlyID','EarlyEventJson','ExportEarlyCandles']);
 bind(c,'MAEarlyLedgerView',['MAObservationFind','MAObservationRemember','MAObservationFreshAfter','MAObservationRead']);
 const dualView=read('MAEarlyDualView');
 const source=variant==='v5'?dualView:dualView.replaceAll('dual-v5',variant==='v3'?'dual-v3':'dual-v4').replaceAll('early-v3','early-v2');
 bind(c,'MAEarlyDualView',['DualM1Markers','DualStepJson','ExportDualStructure','DualPrefix','DualEventJson','DualWasReserved','DualEligible','DualCommit','DualContextTag','RecordDualLane','ExportDualLane','ExportDualCautions','ExportDual'],source);
 return c;
}
function aggregate3(m1) {
 const out=[];
 for(let i=2;i<m1.length;i++) {
  const a=m1[i-2],b=m1[i-1],d=m1[i];
  if(a.time%180||a.time+60!==b.time||b.time+60!==d.time)continue;
  out.push({...d,time:a.time,open:a.open,low:Math.min(a.low,b.low,d.low),high:Math.max(a.high,b.high,d.high),
    tick_volume:a.tick_volume+b.tick_volume+d.tick_volume,real_volume:a.real_volume+b.real_volume+d.real_volume});
 }
 return out;
}
// The M1 setup loop is shared. Substitute the original grader *before*
// running it so every ending inherits its opening grade. No live module
// state, saved event or cached export is modified by the comparison.
function classicAnalyzer(variant,grade) {
 if(variant==='v5')return core.analyze;
 const src=fs.readFileSync(path.join(__dirname,'../../early-alert-core.js'),'utf8');
 const decl='function MAEarlyGrade(';
 if(!src.includes(decl))throw Error('Legacy M1 replay requires the shared grade hook');
 const mod={exports:{}};
 vm.compileFunction(src.replace(decl,'function unusedGrade('),['module','MAEarlyGrade'])(mod,grade);
 if(mod.exports.grade!==grade)throw Error('Legacy M1 grade hook was not installed');
 return mod.exports.analyze;
}
function replay({m1,m3,m5,h1,m15,h4,point,starts},compareWithoutPair=false,auditRoom=null,variant='v5') {
 const vm=load(variant),cutoff=m1.at(-1).time+60;
 const zones=core.zones([[m1,60,'M1'],[m5,300,'M5'],[h1,3600,'H1'],[m15,900,'M15'],[h4,14400,'H4']]);
 const r1=rows(m1),r3=rows(m3),c3=core.contexts(m3,r3,180),c5=core.contexts(m5,rows(m5),300),ch=core.contexts(h1,rows(h1),3600);
 const analyze=classicAnalyzer(variant,vm.MAEarlyGrade);
 const classic=analyze(m1,r1,c5,ch,point,zones),fast=[],main=[],f1=[],f3=[],vwap=[];
 vm.MADualVwap(m1,starts,vwap);
 vm.MADualAnalyze(m1,r1,60,m1,vwap,c3,c5,ch,zones,classic,point,cutoff,fast,f1);
 const withoutPair=[],previousM3=[],steps=[],holds=[];
 vm.MAM3Structure(m3,r3,c3,cutoff,steps);
 const parentsFrom=m15.length>=60&&h4.length>=60?Math.max(m15[59].time+900,h4[59].time+14400):0;
 vm.auditRoom=auditRoom;
 vm.MADualAnalyze(m3,r3,180,m1,vwap,c3,c5,ch,zones,classic,point,cutoff,main,f3,steps,holds,parentsFrom);
 if(variant==='v5'){
  const watches=[];
  vm.MAM3Watches(m3,r3,cutoff,watches);
  vm.MADualReconsider(main,f3,watches);
 }
 // Snapshot the chosen version before comparing against Home.18/.19.
 const warnings=structuredClone(vm.dualWarnings);
 vm.auditRoom=null;
 if(compareWithoutPair){
  const previous=load('v3');
  // home.19 gives a simultaneous zone response precedence over the range break.
  previous.MADualResolveM3=setup=>setup;
  previous.MADualAnalyze(m3,r3,180,m1,vwap,c3,c5,ch,zones,classic,point,cutoff,previousM3,[]);
  // home.18 also lacks the two-bar recovery.
  previous.MADualPair=()=>false;
  previous.MADualAnalyze(m3,r3,180,m1,vwap,c3,c5,ch,zones,classic,point,cutoff,withoutPair,[]);
 }
 return {...structuredClone({classic,fast,main,f1,f3,vwap,withoutPair,previousM3,steps,holds}),warnings};
}
module.exports={load,replay,aggregate3,variants:Object.freeze(variants)};
