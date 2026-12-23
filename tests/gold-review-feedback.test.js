'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {render}=require('../mt5/gold-context.cjs');
const P=require('../price-response'),Review=require('../review-pack');
const cut=Date.UTC(2026,9,23,4);
const rows=(step,end=cut/1000)=>Array.from({length:16},(_,i)=>({
  time:end-(16-i)*step,open:100,high:101,low:99,close:100,tickVolume:1,
  derivedAvailable:true,flowReady:true,ribbon:1,direction:1
}));
const tf=intervalMinutes=>({intervalMinutes,ready:true,quality:{stale:false,gaps:0},candles:rows(intervalMinutes*60000,cut)});
test('XM saved assessment and Web distinguish a marginal close from later loss of the level in both directions',()=>{
  for (const dir of [1,-1]) {
    const end=cut/1000, m3Candles=rows(180), bars=rows(900);
    const breaking=(width)=>({close:100+dir*(1+width),[dir>0?'high':'low']:100+2*dir});
    Object.assign(m3Candles.at(-2),breaking(.06));
    Object.assign(bars.at(-1),breaking(.04));
    const data={symbol:'GOLD',clock:'BROKER_WALL_CLOCK_NOT_UTC',exportedServerTime:end+1,quoteTime:end,bid:100,
      connected:true, frames:[{frame:'M15',seconds:900,ready:true,bars}],
      earlyAlerts:{available:true,sourceCutoffServerTime:end,dual:{m3Available:true,m3CutoffServerTime:end,m3Candles,m3Events:[]}}};
    const text=render(data,2);
    assert.match(text,/M3 .*終値の外側幅\+0\.06、次足終値の外側幅-1\.00（維持失敗）/);
    assert.match(text,/M15 .*終値の外側幅\+0\.04、次足未確定/);
    const exec=tf(3),m15=tf(15);
    Object.assign(exec.candles.at(-2),breaking(.06));Object.assign(m15.candles.at(-1),breaking(.04));
    const html=P.html(P.describe({generatedAt:cut,exec,m15},{now:cut}));
    assert.match(html,/0\.06[上下].*維持できず/);
    assert.match(html,/0\.04[上下].*次足未確定/);
  }
});
test('higher timeframe structure and moving averages precede a contrary short breakout, without filling stale data',()=>{
  const h4=tf(240),h1=tf(60),m15=tf(15),exec=tf(3);
  Object.assign(h4,{trend:'bear',structure:{trend:'bear'}});
  Object.assign(h1,{trend:'bull',structure:{trend:'bear'}});
  Object.assign(m15,{trend:'bull',structure:{trend:'bull'}});
  Object.assign(exec.candles.at(-1),{high:102,close:101.4});
  const describe=()=>P.describe({generatedAt:cut,exec,h4,h1,m15},{now:cut});
  const html=P.html(describe());
  assert.match(html,/4H 下向き \/ 下向き.*1H 下向き \/ 上向き.*15m 上向き \/ 上向き.*直近高安と終値/);
  assert.match(P.lines(describe())[0],/4H 下向き/);
  h4.quality.stale=true;assert.match(P.html(describe()),/4H 未確認/);
  h4.quality.stale=false;h4.candles.at(-1).confirmed=false;
  assert.match(P.html(describe()),/4H 未確認/);
});
test('AI export retains the original decision time, separates extra frames and never invents a 3m assessment',()=>{
  globalThis.MultiAnalyzerResponse=P;
  try {
    const src={asset:'gold',snapshot:{id:'test'},signal:{generatedAt:cut-1000,exec:tf(15),m15:tf(15),marketMap:{candidates:[]}}};
    for (const frame of [src.signal.exec,src.signal.m15])for(const c of frame.candles)c.time-=900000;
    const extraFrames=[1,3,5,15].map(tf);
    // At a 15 minute boundary the older source frame must not be reported as current.
    const view=Review.consultation(src,cut,{extraFrames}).priceResponse;
    assert.deepEqual(view.evidence.map(r=>[r.minutes,r.basis]),[[1,'export'],[5,'export']]);
    const fresh=Review.consultation({...src,signal:{...src.signal,generatedAt:cut,m15:tf(15)}},cut,{extraFrames}).priceResponse;
    assert.deepEqual(fresh.evidence.map(r=>[r.minutes,r.basis]),[[15,'source'],[1,'export'],[5,'export']]);
    assert.deepEqual(Review.consultation(src,cut,{extraFrames,archived:true}).priceResponse.evidence,[]);
  } finally {delete globalThis.MultiAnalyzerResponse;}
});
