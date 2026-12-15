'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {render} = require('../mt5/gold-context.cjs');

const day = Date.UTC(2024,0,8)/1000; // Monday, synthetic broker wall clock
const now = day+20*60+7;
const bar = time => ({time,open:10,high:11,low:9,close:10,tickVolume:1,derivedAvailable:true,flowReady:true,ribbon:-1,direction:1});
function sample() {
  const bars = Array.from({length:20},(_,i) => bar(day+i*60));
  return {
    symbol:'GOLD', clock:'BROKER_WALL_CLOCK_NOT_UTC', connected:true,
    exportedServerTime:now, quoteTime:now, bid:11, digits:2,
    sessions:[1,2,3,4,5].map(weekday=>({weekday,startSeconds:0,stopSeconds:86400})),
    frames:[
      {frame:'M1',ready:true,seconds:60,bars,seedStartIndex:0},
      {frame:'D1',ready:true,seconds:86400,bars:[bar(day-3*86400)]}
    ],
    heldDirection:{frame:'M1',seconds:60,ready:true,persisted:true,direction:-1,lastBarServerTime:bars.at(-1).time}
  };
}

test('GOLD context separates native ribbon, confirmed swings, rolling and persistent direction',()=>{
  const data = sample(), b = data.frames[0].bars;
  b[3].high = 13; b[10].high = 14; b[6].low = 7; b[13].low = 6;
  b[17].high = 12; // Only two right-hand bars at snapshot time.
  b.push({...bar(day+1200),close:100,high:101,ribbon:1});
  const result = render(data,2);
  assert.match(result,/2024-01-08 07:20:07 JST/);
  assert.match(result,/D1\*\* \| 01-06 07:00/);
  assert.match(result,/M1\*\* \| 07:20 \| ↓ \| ↑ \| ↓ \| ↑/);
  assert.match(result,/M1保持方向\*\*　↓/);
  data.heldDirection.generation=1;
  assert.match(render(data,2),/新系列 #1/);
  assert.doesNotMatch(result,/H6〜W1/);
  data.frames[0].seedStartIndex = 4;
  assert.match(render(data,3),/M1\*\* \| 06:20 \| ↓ \| — \| — \| ↑/);
  assert.throws(()=>render(data),/オフセット/);
  assert.throws(()=>render({...data,symbol:'EURUSD'},2),/GOLD/);
});

test('GOLD context withholds revised, unpersisted, unavailable and stale states independently',()=>{
  for (const state of [{ready:false},{faultBarServerTime:day},{persisted:false},{lastBarServerTime:day}]) {
    const data = sample();
    Object.assign(data.heldDirection,state);
    assert.match(render(data,2),/M1保持方向\*\*　⚠ 保留/);
  }
  const data = sample();
  data.frames[0].bars.pop();
  data.quoteTime -= 90;
  const result = render(data,2);
  assert.match(result,/気配未確認/);
  assert.match(result,/M1\*\* \| 未確認/);
  assert.match(result,/M1保持方向\*\*　⚠ 保留/);
});

test('GOLD context shows day VWAP only with complete closed M1 tick coverage',()=>{
  const data = sample(), bars = data.frames[0].bars;
  Object.assign(bars[0],{open:14,high:16,close:14,low:12,tickVolume:19});
  assert.match(render(data,2),/12\.00（乖離 -1\.00）/);
  for (const broken of [bars.slice(1),bars.filter((_,i)=>i!==8),[{...bars[0],tickVolume:0},...bars.slice(1)]]) {
    data.frames[0].bars = broken;
    assert.match(render(data,2),/算出保留/);
  }
});

test('20-frame cloud counts withhold missing, duplicate, future, stale and malformed rows',()=>{
  const data = sample();
  function extra(frame, seconds, ribbon, closedServerTime=now-now%seconds) {
    return {frame,seconds,ribbon,structure:0,ready:true,closedServerTime};
  }
  data.extraContext = [
    extra('W1',604800,-1,day-86400), extra('H6',21600,1), extra('H8',28800,0),
    extra('M20',1200,1), extra('M30',1800,-1), extra('H2',7200,0),
    extra('M2',120,1), extra('M3',180,-1), extra('M3',180,-1), extra('M4',240,99),
    extra('M6',360,-1,day+1440), extra('M10',600,-1,day), {...extra('M12',720,1),ready:false}
  ];
  const result = render(data,2);
  assert.match(result,/長期 H6〜W1　↑1 ↓2 横1 未確認1/);
  assert.match(result,/中期 M20〜H4　↑1 ↓1 横1 未確認3/);
  assert.match(result,/短期 M1〜M15　↑1 ↓1 横0 未確認7/);
  data.frames.push(data.frames[0]);
  assert.match(render(data,2),/短期 M1〜M15　↑1 ↓0 横0 未確認8/);
});

test('manual MQL export adds exactly 14 native closed frames and rejects incomplete, stale and gapped reads',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const source=fs.readFileSync(require.resolve('../mt5/home/MultiAnalyzerGoldHome.mq5'),'utf8');
  const start=source.indexOf('string ExtraFrameJson('), stop=source.indexOf('void ExportAnalysis()');
  assert(start>0 && stop>start);
  assert.equal(source.match(/ExtraContextJson\(exportCutoff\)/g).length,1);
  const script=source.slice(start,stop)
    .replace(/string (Extra\w+)\((.*?)\) \{/g,'function $1($2) {')
    .replace(/const (?:ENUM_TIMEFRAMES|datetime) /g,'')
    .replace(/ENUM_TIMEFRAMES extra\[\]=\{(.*?)\};/,'let extra=[$1];')
    .replace(/PERIOD_(\w+)/g,"'$1'")
    .replace(/(?:MqlRates|MAFlowRow) (\w+)\[\];/g,'let $1=[];')
    .replace(/\b(?:int|string|datetime|MAFlowRow)\s+/g,'let ')
    .replaceAll('(long)','');
  const seconds=k=>({M:60,H:3600,W:604800}[k[0]]*Number(k.slice(1)));
  const offset=2, cutoff=day+7, ctx={
    aiAutomaticWrite:false,HistoryBars:1000,nativeGapChecks:7,weeklySessions:[{}],_Symbol:'GOLD',TERMINAL_CONNECTED:1,SERIES_SYNCHRONIZED:2,
    PeriodSeconds:seconds,MathMin:Math.min,ArraySize:a=>a.length,FrameName:String,IntegerToString:String,
    TerminalInfoInteger:()=>true,SeriesInfoInteger:()=>true,MAValid:()=>true,ArraySetAsSeries:()=>{},
    iTime:(s,k,shift)=>{assert.equal(shift,1);return cutoff-7-seconds(k);},
    CopyRates:(s,k,shift,count,out)=>{
      assert.equal(shift,1);assert.equal(count,480);
      const n=k===ctx.partial?143:count;
      for(let i=0;i<n;i++) out.push({time:ctx.iTime(s,k,1)-(n-i-1)*seconds(k)});
      return n;
    },
    NativeHistoryStart:()=>{ctx.nativeGapChecks=900;return ctx.gap??0;},
    ArrayCopy:(dest,src,to,from,n)=>{dest.push(...src.slice(from,from+n));return n;},
    MA_NO_VOLUME:0,MAFlow:(a,mode,out)=>{out.push(...a.map(b=>({...b,ready:true,ribbon:1,structure:-1})));return true;}
  };
  vm.runInNewContext(script,ctx);
  const all=JSON.parse(ctx.ExtraContextJson(cutoff));
  assert.deepEqual(all.map(x=>x.frame),'M2 M3 M4 M6 M10 M12 M20 M30 H2 H3 H6 H8 H12 W1'.split(' '));
  assert(all.every(x=>x.ready && x.closedServerTime===day && x.ribbon===1 && x.structure===-1));
  const data={...sample(),extraContext:all,exportedServerTime:cutoff,quoteTime:cutoff};
  assert.match(render(data,offset),/長期 H6〜W1　↑4 ↓1 横0 未確認0/);
  ctx.partial='H2';
  assert.equal(JSON.parse(ctx.ExtraFrameJson('H2',cutoff)).ribbon,null);
  assert.equal(JSON.parse(ctx.ExtraFrameJson('M2',day-1)).ready,false);
  assert.equal(JSON.parse(ctx.ExtraFrameJson('M2',day+121)).ready,false);
  ctx.gap=337;
  assert.equal(JSON.parse(ctx.ExtraFrameJson('M4',cutoff)).ready,false);
  assert.equal(ctx.nativeGapChecks,7);
  ctx.gap=0;ctx.SeriesInfoInteger=()=>false;
  assert.equal(JSON.parse(ctx.ExtraFrameJson('W1',cutoff)).ready,false);
  ctx.aiAutomaticWrite=true;ctx.AiCachedBars=()=>143;
  ctx.CopyRates=()=>assert.fail('must not request uncached history for an automatic save');
  assert.equal(JSON.parse(ctx.ExtraFrameJson('W1',cutoff)).ready,false);
});
