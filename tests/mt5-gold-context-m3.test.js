'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {render} = require('../mt5/gold-context.cjs');

// Synthetic Monday. The snapshot includes two closed M1 bars after the M3 close.
const day = Date.UTC(2024,0,8)/1000, end = day+8*3600;
const candle = time => ({time, open:100, high:101, low:99, close:100, tickVolume:1});
function sample() {
  const bars = Array.from({length:482}, (_,i)=>({...candle(day+i*60),
    derivedAvailable:true, flowReady:true, ribbon:1, direction:1}));
  const m3Candles = Array.from({length:160}, (_,i)=>candle(day+i*180));
  return {
    symbol:'GOLD', clock:'BROKER_WALL_CLOCK_NOT_UTC', exportedServerTime:end+125,
    connected:true, quoteTime:end+124, bid:100,
    frames:[{frame:'M1',ready:true,seconds:60,bars}],
    earlyAlerts:{available:true, sourceCutoffServerTime:end+120,
      dual:{m3Available:true, m3CutoffServerTime:end, m3Candles, m3Events:[]}}
  };
}
const text = data => render(data,2).split('M3価格｜').at(-1);
const signal = (confirmedServerTime,side,price) => ({
  confirmedServerTime, episodeConfirmedServerTime:confirmedServerTime, event:'SIGNAL', side, rank:'B', price
});

test('both directions are visible inside an opposing zone without an M3 event',()=>{
  for (const dir of [1,-1]) {
    const data=sample(), dual=data.earlyAlerts.dual;
    const last=dual.m3Candles.at(-1);
    last.close=100+2*dir;
    if(dir>0) last.high=103; else last.low=97;
    const result=text(data);
    assert.match(result, dir>0 ? /15:00 102\.00 押し後8本高101\.00↑（雲↑ VWAP上・今回）/ :
      /15:00 98\.00 戻り後8本安99\.00↓（雲↓ VWAP下・今回）/);
    assert.doesNotMatch(result,/BEAR|BULL|売買|未終了/);
    dual.m3Warnings={events:[{side:'BEAR',price:100}]};
    data.zones=[{low:95,high:105,side:-dir}];
    assert.equal(text(data),result);
    assert.deepEqual(dual.m3Events,[]);
  }
});

test('a three-bar resumption is separate from an eight-bar break and a wick is neither',()=>{
  const data=sample(), bars=data.earlyAlerts.dual.m3Candles;
  bars.at(-5).high=120;
  Object.assign(bars.at(-1),{high:121,close:101});
  assert.doesNotMatch(text(data),/方向の終値突破/);
  bars.at(-1).close=102;
  assert.match(text(data),/押し後3本高101\.00↑/);
  assert.doesNotMatch(text(data),/8本高/);
});

test('retention and recapture use subsequent closes, without rewriting the original cloud or VWAP',()=>{
  const data=sample(), bars=data.earlyAlerts.dual.m3Candles;
  Object.assign(bars.at(-3),{high:103,close:102});
  Object.assign(bars.at(-2),{high:103,close:102});
  Object.assign(bars.at(-1),{high:103,close:102});
  const expected=/14:54 102\.00 押し後8本高101\.00↑（雲↑ VWAP上・終値維持）/;
  assert.match(text(data),expected);
  Object.assign(data.frames[0].bars.at(-8),{open:200,high:200,low:200,close:200,tickVolume:2000});
  assert.match(text(data),expected);
  assert.match(text(data),/同時点VWAP[\d.]+（終値は下）/);
  bars.at(-2).close=100;
  assert.match(text(data),/14:54 .*再突破/);
  bars.at(-1).close=100;
  assert.match(text(data),/14:54 .*維持できず/);
});

test('unfinished bars, later M1 prices and future events cannot change the closed M3 evidence',()=>{
  const data=sample(), dual=data.earlyAlerts.dual, before=text(data);
  dual.m3Candles.push({...candle(end),high:250,close:250});
  dual.m3Events.push(signal(end+180,'BULL',250));
  Object.assign(data.frames[0].bars.at(-1),{open:200,high:200,low:200,close:200,tickVolume:5000});
  assert.equal(text(data),before);
  assert.match(before,/同時点VWAP100\.00（終値は同値）/);
  data.frames[0].bars.splice(33,1);
  assert.match(text(data),/同時点VWAP未確認/);
});

test('M3 reconstruction compares only bars after the open signal and respects the matching termination',()=>{
  const data=sample(), dual=data.earlyAlerts.dual, bars=dual.m3Candles;
  Object.assign(bars.at(-3),{high:120,low:70});
  Object.assign(bars.at(-2),{low:98});
  Object.assign(bars.at(-1),{high:105,close:104});
  const e=signal(end-360,'BEAR',100);
  dual.m3Events.push(e,{...e,event:'INVALIDATED',confirmedServerTime:end+180});
  assert.match(text(data),/14:54 BEAR B 100\.00（現在のM3雲と逆）　以後2本の最大順行2\.00 逆行5\.00 終値で逆行4\.00/);
  dual.m3Events.push({...e,confirmedServerTime:end,event:'DIRECTIONAL_EXIT'});
  assert.doesNotMatch(text(data),/直近の未終了/);
  dual.m3Events.push(signal(end,'BULL',104));
  assert.match(text(data),/15:00 BULL B 104\.00　点灯後の確定M3なし/);
});

test('unavailable, mismatched, malformed and gapped native M3 data never fall back to synthetic bars',()=>{
  for(const change of [
    d=>{d.m3Available=false;}, d=>{d.m3CutoffServerTime-=180;}, d=>{d.m3CutoffServerTime+=180;},
    d=>{d.m3Candles.splice(-3,1);}, d=>{d.m3Candles.pop();}, d=>{d.m3Candles.at(-1).low=102;},
    d=>{d.m3Candles.at(-1).time--;}, d=>{d.m3Candles.at(-2).confirmed=false;}
  ]) {
    const data=sample();
    change(data.earlyAlerts.dual);
    assert.match(text(data),/^未確認/);
  }
  const legacy=sample();
  delete legacy.earlyAlerts.dual;
  assert.doesNotMatch(render(legacy,2),/M3価格/);
});

test('watch context uses the explicit native close and range and cannot become an entry',()=>{
  const d=sample(),dual=d.earlyAlerts.dual,end=dual.m3CutoffServerTime;
  const item={kind:'SQUEEZE',side:'FLAT',confirmedServerTime:end,current:true,low:99,high:101,price:100};
  dual.m3Watch={spec:'m3-watch-v1',isEntry:false,recent:[
    {...item,current:false,confirmedServerTime:end-180,kind:'STALL',side:'BULL'},item]};
  assert.match(text(d),/売り失速.*過去.*収束 99.00〜101.00（今回）.*観察のみ/);
  dual.m3Watch.recent=[{...item,high:105},{...item,current:false},{...item,confirmedServerTime:end+180}];
  assert.doesNotMatch(text(d),/M3観察/);
  dual.m3Events=[{...signal(end,'BULL',100),reconsider:'BULL'}];
  assert.match(text(d),/戻り売りを再評価・押し目買い候補/);
  dual.m3Events[0].alreadyRunning=true;
  assert.match(text(d),/追随注意/);
  assert.doesNotMatch(text(d),/買い候補/);
});
