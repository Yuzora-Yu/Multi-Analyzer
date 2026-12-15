'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Execute the shipped store and scheduler with in-memory terminal APIs. The
// producer supplies synthetic JSON fragments and can reset the last error.
const read = file => fs.readFileSync(require.resolve('../mt5/home/'+file), 'utf8');
const helpers = [
  read('MAInstrumentCore.mqh').match(/^string MAFileSymbol\([\s\S]*?^\}/m)[0],
  read('MAEarlyView.mqh').match(/^string EarlyHash\([\s\S]*?^\}/m)[0]
].join('\n');
function translate(source) {
  return source
    .replace(/^#.*$/gm, '')
    .replace(/^(?:void|bool|int|string) (\w+)\(([^)]*)\) \{/gm, (_,name,args) =>
      'function '+name+'('+args.replace(/\b(?:const|string|int|datetime|bool)\s+/g,'')+') {')
    .replace(/(?:string|uchar) (\w+)\[\];/g, 'var $1=[];')
    .replace(/\b(?:int|uint|ulong|ushort|datetime|double|bool|string)\s+/g, 'var ')
    .replace(/\(long\)(\w+)\/(\d+)/g, 'Math.trunc($1/$2)')
    .replace(/\((?:int|uint|ulong|long|double|datetime)\)/g, '')
    .replace(/h=\(h\^(.*?)\)\*16777619;/, 'h=Math.imul(h^$1,16777619)>>>0;')
    .replace(/StringReplace\((\w+),/g, '$1=$1.replaceAll(')
    .replace(/StringTrimRight\((\w+)\)/g, '$1=$1.trimEnd()')
    .replace(/StringToUpper\((\w+)\)/g, '$1=$1.toUpperCase()')
    .replace(/StringAdd\((\w+),(\w+)\)/g, '(($1+=$2),true)')
    .replace(/GlobalVariableGet\(([^,]+),(\w+)\)/g, 'GlobalVariableGet($1,v=>$2=v)');
}
const script = new vm.Script(translate([helpers,read('MAExportCore.mqh'),read('MAExportStore.mqh')].join('\n')),
  {filename:'MAExportStore.mqh'});
const close = 1800000000;
function terminal() {
  const files = new Map(), handles = new Map(), globals = new Map();
  let id = 0, error = 0;
  const c = vm.createContext({
    files, handles, chart:31, _Symbol:'GOLD', InstanceName:'default', serial:1,
    homeLive:true, earlyReady:true, synced:true, connected:true,
    lastMinute:close-60, earlyProcessed:close, now:close+2, utc:close,
    fragments:['{"価格":100}'], attempts:[], writes:0,
    FILE_READ:1, FILE_WRITE:2, FILE_BIN:4, FILE_UNICODE:8, FILE_REWRITE:1, INVALID_HANDLE:-1,
    CP_UTF8:65001, MQL_TESTER:1, TIME_SECONDS:2, PERIOD_M1:1, TERMINAL_CONNECTED:1, SERIES_SYNCHRONIZED:1,
    ChartID:()=>c.chart, MQLInfoInteger:()=>!!c.tester, IsStopped:()=>!!c.stopped,
    TimeLocal:()=>c.now, TimeTradeServer:()=>c.now, TimeGMT:()=>c.utc, TimeToString:String,
    GetTickCount64:()=>1000, GetMicrosecondCount:()=>c.serial++,
    TerminalInfoInteger:()=>c.connected, SeriesInfoInteger:()=>c.synced, iTime:()=>c.finalMinute??c.lastMinute,
    GlobalVariablesFlush:()=>{},GlobalVariableSet:(key,value)=>globals.set(key,value),
    GlobalVariableGet:(key,out)=>{if(!globals.has(key)) return false;out(globals.get(key));return true;},
    Print:()=>{}, UpdateExportBadge:()=>{}, ResetLastError:()=>{error=0;}, GetLastError:()=>error,
    IntegerToString:String, StringLen:s=>s.length, StringGetCharacter:(s,i)=>s.charCodeAt(i),
    StringSubstr:(s,start,n)=>s.slice(start,n===undefined?undefined:start+n),
    StringFind:(s,part)=>s.indexOf(part), StringSplit:(s,ch,out)=>out.push(...s.split(String.fromCharCode(ch))),
    StringFormat:(format,n)=>n.toString(16).toUpperCase().padStart(parseInt(format.slice(1),10),'0'),
    StringToCharArray:(s,out,start,count,encoding)=>{
      assert.deepEqual([start,count,encoding],[0,-1,65001]);
      out.bytes=Buffer.from(s+'\0','utf8');
      return out.bytes.length;
    },
    FileIsExist:path=>files.has(path),
    FileOpen:(path,flags)=>{
      if(flags & c.FILE_WRITE) {
        assert.match(path,/\.part$/, 'never truncate the destination');
        if(c.fault==='open') return -1;
        files.set(path,Buffer.alloc(0));
      } else if(!files.has(path)) return -1;
      handles.set(++id,path);
      return id;
    },
    FileReadString:(h,n)=>files.get(handles.get(h)).subarray(0,n*2).toString('utf16le'),
    FileWriteString:(h,s)=>append(h,Buffer.from(s,'utf16le')),
    FileWriteArray:(h,out,offset,n)=>{c.writes++;return append(h,out.bytes.subarray(offset,offset+n));},
    FileSize:h=>files.get(handles.get(h)).length,
    FileFlush:()=>{if(c.fault==='flush') error=1;},
    FileClose:h=>{assert(handles.delete(h));if(c.fault==='close') error=1;},
    FileDelete:path=>{assert.match(path,/\.part$/);return files.delete(path);},
    FileMove:(tmp,common,name,flags)=>{
      assert.equal(common,0);
      assert(!handles.size && files.has(tmp));
      if(c.locked===name || (files.has(name) && !(flags & c.FILE_REWRITE))) return false;
      files.set(name,files.get(tmp));
      return files.delete(tmp);
    },
    WriteAiSnapshot:(h,expected)=>{
      c.attempts.push({automatic:c.aiAutomaticWrite,expected});
      for(const part of c.fragments) {c.AiWrite(h,part);c.ResetLastError();}
      return !c.incomplete;
    }
  });
  function append(h,bytes) {
    const path=handles.get(h);
    if(c.fault==='short') bytes=bytes.subarray(0,bytes.length-1);
    files.set(path,Buffer.concat([files.get(path),bytes]));
    return bytes.length;
  }
  script.runInContext(c);
  c.InitAiSettings();
  return c;
}
function at(c,time) {
  c.lastMinute=time-60;
  c.earlyProcessed=time;
  c.now=time+2;
}
function clean(c) {
  assert.equal(c.handles.size,0);
  assert(![...c.files.keys()].some(name=>name.endsWith('.part')));
  assert.equal(c.aiAutomaticWrite,false);
}
function preferences(c) {
  return [c.aiFolder,c.aiMinutes,c.aiEnabled,c.aiReplace,c.aiJst,c.aiManualReplace];
}
const defaults = ['MultiAnalyzerGold',5,false,true,false,true];

test('AI preferences round-trip in UTF-16 for only the same chart, symbol and instance', () => {
  const c=terminal();
  assert.deepEqual(preferences(c),defaults);
  c.CheckAiSchedule();
  assert.equal(c.attempts.length,0);
  assert.equal(c.ApplyAiSettings('日報\\金/','17',true,false,true,true),'');
  const original=c.aiConfig;
  assert.match(c.files.get(original).toString('utf16le'),/\|日報\/金\|/);
  for(const [field,value] of [['chart',32],['_Symbol','USDJPY'],['InstanceName','別の設定']]) {
    const saved=c[field];
    c[field]=value;
    c.InitAiSettings();
    assert.notEqual(c.aiConfig,original);
    assert.deepEqual(preferences(c),defaults);
    c.files.set(c.aiConfig,c.files.get(original));
    c.InitAiSettings();
    assert.deepEqual(preferences(c),defaults);
    c[field]=saved;
  }
  c.InitAiSettings();
  assert.deepEqual(preferences(c),['日報/金',17,true,false,true,true]);
  c.tester=true;
  c.InitAiSettings();
  assert.deepEqual(preferences(c),defaults);
  assert(c.ApplyAiSettings('test','1',true,true,false,true));
  clean(c);
});

test('invalid inputs and failed preference writes leave the valid file intact and a stop still pauses', () => {
  const c=terminal();
  assert.equal(c.ApplyAiSettings('日報','7',true,true,false,false),'');
  const valid=Buffer.from(c.files.get(c.aiConfig)), current=preferences(c);
  for(const [folder,minutes] of [['..','2'],['AUX','5'],['変更','0'],['変更','1.5']])
    assert(c.ApplyAiSettings(folder,minutes,true,false,true,true));
  c.fault='short';
  assert(c.ApplyAiSettings('変更','5',true,false,true,true));
  assert.deepEqual(preferences(c),current);
  c.fault='';
  c.locked=c.aiConfig;
  assert(c.ApplyAiSettings('日報','7',false,true,false,false));
  assert.equal(c.aiEnabled,false);
  c.CheckAiSchedule();
  assert.equal(c.attempts.length,0);
  assert.deepEqual(c.files.get(c.aiConfig),valid);
  c.InitAiSettings();
  assert.equal(c.aiEnabled,false, "a rejected settings write must not restore an old ON after restart");
  c.CheckAiSchedule();assert.equal(c.attempts.length,0);
  clean(c);
});

test('a corrupt, oversized or invalid setting never enables automatic export on reload', () => {
  const c=terminal();
  const good=c.AiSettingsText('記録',2,true,true,false,true);
  for(const data of [Buffer.alloc(0),Buffer.alloc(3),Buffer.alloc(1026),
    Buffer.from(good.replace('記録','破損'),'utf16le'),
    Buffer.from(c.AiSettingsText('../外',2,true,true,false,true),'utf16le'),
    Buffer.from(c.AiSettingsText('有効',0,true,true,false,true),'utf16le')]) {
    c.files.set(c.aiConfig,data);
    c.InitAiSettings();
    assert.deepEqual(preferences(c),defaults);
    assert.match(c.aiStatus,/失敗/);
    c.CheckAiSchedule();
  }
  assert.equal(c.attempts.length,0);
  clean(c);
});

test('manual and automatic replace/history preferences remain independent after reloading', () => {
  for(const manual of [false,true]) for(const auto of [false,true]) {
    const c=terminal();
    assert.equal(c.ApplyAiSettings('日本語/出力','1',true,auto,false,manual),'');
    c.InitAiSettings();
    const names=[];
    for(let i=0;i<2;i++) {
      at(c,close+i*60);
      c.fragments=[JSON.stringify({手動:i})];
      c.RunAiExport(false);
      names.push(c.aiLastFile);
      c.fragments=[JSON.stringify({自動:i})];
      c.CheckAiSchedule();
      names.push(c.aiLastFile);
    }
    assert.equal(names[0]===names[2],manual);
    assert.equal(names[1]===names[3],auto);
    assert.equal(new Set(names).size,4-Number(manual)-Number(auto));
    for(const name of names) assert(name.startsWith('日本語/出力/MT5-GOLD-'));
    assert.deepEqual(JSON.parse(c.files.get(names[0])),{手動:manual?1:0});
    assert.deepEqual(JSON.parse(c.files.get(names[1])),{自動:auto?1:0});
    assert.deepEqual(JSON.parse(c.files.get(names[2])),{手動:1});
    assert.deepEqual(JSON.parse(c.files.get(names[3])),{自動:1});
    clean(c);
  }
});

test('history mode refuses a duplicate filename and keeps the original bytes', () => {
  const c=terminal();
  assert.equal(c.ApplyAiSettings('日報','1',true,false,false,false),'');
  c.RunAiExport(false);
  const name=c.aiLastFile, valid=Buffer.from(c.files.get(name));
  c.serial=1;
  c.fragments=['{"別":1}'];
  c.RunAiExport(false);
  assert.match(c.aiStatus,/失敗/);
  assert.deepEqual(c.files.get(name),valid);
  clean(c);
});

test('large Japanese JSON is batched into UTF-8 writes without a BOM, separators or a trailing NUL', () => {
  const c=terminal();
  c.fragments=['{"記録":"', ...Array(2900).fill('ブローカーの確定足・価格と時間・方向を記録📈'), '"}\n'];
  c.RunAiExport(false);
  assert(c.writes>1 && c.writes<10);
  assert.deepEqual(c.files.get(c.aiLastFile),Buffer.from(c.fragments.join(''),'utf8'));
  clean(c);
});

test('failed writes, locked destination or interruption preserve the previous snapshot and allow recovery', () => {
  const c=terminal();
  c.RunAiExport(false);
  const name=c.aiLastFile, valid=Buffer.from(c.files.get(name));
  c.fragments=['{"内容":"','価格'.repeat(17000),'"}'];
  for(const failure of ['open','short','flush','close','locked','stopped','incomplete']) {
    c.fault=failure;
    c.locked=failure==='locked'?name:'';
    c.stopped=failure==='stopped';
    c.incomplete=failure==='incomplete';
    c.RunAiExport(false);
    assert.match(c.aiStatus,/失敗/,failure);
    assert.equal(c.aiLastFile,name);
    assert.deepEqual(c.files.get(name),valid,failure);
    clean(c);
  }
  c.fault='';
  c.incomplete=false;
  c.RunAiExport(false);
  assert.deepEqual(c.files.get(name),Buffer.from(c.fragments.join('')));
  clean(c);
});

test('only a live synchronized M1 close triggers an attempt, with no failure storm after reinit', () => {
  const c=terminal();
  assert.equal(c.ApplyAiSettings('自動','5',true,true,false,false),'');
  for(const [key,value] of [['tester',true],['homeLive',false],['earlyReady',false],['earlyProcessed',close-60],['synced',false]]) {
    const old=c[key];
    c[key]=value;
    c.CheckAiSchedule();
    c[key]=old;
  }
  assert.equal(c.attempts.length,0);
  c.CheckAiSchedule();
  const name=c.aiLastFile, valid=Buffer.from(c.files.get(name));
  c.fragments=['{"更新":2}'];
  at(c,close+300);
  c.locked=name;
  for(let i=0;i<20;i++) c.CheckAiSchedule();
  assert.equal(c.attempts.length,2);
  assert.match(c.aiStatus,/失敗/);
  assert.deepEqual(c.files.get(name),valid);
  c.locked='';
  c.InitAiSettings();
  assert.equal(c.aiAttempt,close+300);
  c.CheckAiSchedule();
  at(c,close+540);
  c.CheckAiSchedule();
  assert.equal(c.attempts.length,2);
  at(c,close+600);
  c.CheckAiSchedule();
  assert.deepEqual(c.attempts.map(a=>a.expected),[close,close+300,close+600]);
  assert.deepEqual(JSON.parse(c.files.get(name)),{更新:2});
  clean(c);
});

test('disconnect or a new M1 during export prevents publishing a mixed automatic snapshot', () => {
  const c=terminal();
  assert.equal(c.ApplyAiSettings('日報','1',true,true,false,true),'');
  c.CheckAiSchedule();
  const name=c.aiLastFile, valid=Buffer.from(c.files.get(name));
  c.fragments=['{"更新":2}'];
  at(c,close+60);
  c.connected=false;
  c.CheckAiSchedule();
  assert.deepEqual(c.files.get(name),valid);
  c.connected=true;
  at(c,close+120);
  c.finalMinute=c.lastMinute+60;
  c.CheckAiSchedule();
  assert.deepEqual(c.files.get(name),valid);
  assert.equal(c.attempts.length,3);
  clean(c);
});
