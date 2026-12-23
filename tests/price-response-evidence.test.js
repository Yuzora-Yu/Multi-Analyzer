'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../price-response');
const now=Date.parse('2026-10-23T04:00:00Z');

function frame(minutes=3,through=now){
  const candles=Array.from({length:10},(_,i)=>({
    time:through-(10-i)*minutes*60000,open:100,high:101,low:99,close:100
  }));
  return {ready:true,intervalMinutes:minutes,quality:{stale:false,gaps:0},candles};
}
const bars=tf=>tf.candles.map(b=>({...b,time:b.time/1000}));
const view=tf=>P.describe({generatedAt:now,exec:tf},{now});

test('short frames compare against the preceding eight extremes, M15 the preceding bar, both use the preceding eight widths',()=>{
  for(const minutes of [1,3,5,15]){
    const tf=frame(minutes);
    for(const [i,w] of [8,2,5,3,1,7,6,4].entries()){
      tf.candles[i].low=100-w/2;
      tf.candles[i].high=100+w/2;
    }
    Object.assign(tf.candles[8],{high:120,low:90,close:105});
    const c=bars(tf),before=structuredClone(c),r=P.rangeEvidence(c,8,minutes*60,now/1000);
    assert.equal(r.lookback,minutes===15?1:8);
    assert.equal(r.medianRange,4.5);
    assert.equal(r.high.reference,minutes===15?102:104);
    assert.equal(r.low.reference,minutes===15?98:96);
    assert.equal(r.high.extremeDelta,minutes===15?18:16);
    assert.equal(r.low.extremeDelta,minutes===15?8:6);
    assert.equal(r.high.closeDelta,minutes===15?3:1);
    assert.equal(r.low.closeDelta,minutes===15?-7:-9);
    assert.equal(r.high.nextDelta,minutes===15?-2:-4);
    assert.deepEqual(c,before);
  }
});

test('the next candle never revises the original level or width and stays unread until its own close',()=>{
  const c=bars(frame()),through=c[8].time+180;
  Object.assign(c[8],{high:102,close:101.01});
  const first=P.rangeEvidence(c.slice(0,9),8,180,through);
  assert.equal(first.high.nextClose,null);
  assert.equal(first.high.nextDelta,null);
  assert.equal(P.rangeEvidence(c,8,180,through-1),null);
  const guarded=c.slice(0,9);
  Object.defineProperty(guarded,9,{get(){throw Error('read forming candle');}});
  assert.deepEqual(P.rangeEvidence(guarded,8,180,through+179.999),first);
  Object.assign(c[9],{low:10,high:200,close:100.5});
  const later=P.rangeEvidence(c,8,180,through+180);
  assert.equal(later.high.reference,101);
  assert.equal(later.medianRange,2);
  assert.equal(later.high.nextDelta,-.5);
  assert.equal(later.low.nextDelta,-1.5);
  c.push(null);
  assert.deepEqual(P.rangeEvidence(c,8,180,through+720),later);
});

test('missing, invalid or off-grid bars and unsupported durations cannot confirm a test',()=>{
  for(const change of [
    c=>c[0].time-=180,c=>c[8].time++,c=>c[4].high=98,c=>c[9].close=NaN,
    c=>c[2].open=Infinity,c=>c[2].low=0,c=>c[3]=null,c=>c.pop(),
    c=>c.forEach(b=>b.time++),c=>c[9].confirmed=false,c=>c[8].confirmed=false
  ]){
    const c=bars(frame());
    change(c);
    assert.equal(P.rangeEvidence(c,8,180,now/1000),null,String(change));
  }
  const c=bars(frame());
  assert.equal(P.rangeEvidence(c,7,180,now/1000),null);
  assert.equal(P.rangeEvidence(c,8,180,NaN),null);
  assert.equal(P.rangeEvidence(c,8,3600,now/1000),null);
});

test('M3 evidence shows both wicks, next close and still unconfirmed tests without a price offset on distances',()=>{
  const tf=frame();
  Object.assign(tf.candles[8],{high:101.25,low:98.75,close:100.75});
  Object.assign(tf.candles[9],{high:101.75,close:101.26});
  const before=structuredClone(tf),d=view(tf);
  assert.deepEqual(tf,before);
  assert.deepEqual(d.evidence.map(r=>r.closedAt),[now/1000-180,now/1000]);
  const formatPrice=n=>`<${(n+10).toFixed(2)}>`;
  const text=P.lines(d,{formatPrice}).join('\n');
  assert.match(text,/3m 12:57:00 JST .*直前8本の高値 <111.00>より最大0.25上、終値は0.25下（ヒゲのみ） → 次足終値は0.26上/);
  assert.match(text,/直前8本の安値 <109.00>より最大0.25下、終値は1.75上（ヒゲのみ） → 次足終値は2.26上/);
  assert.match(text,/3m 13:00:00 JST .*高値 <111.25>より最大0.50上、終値は0.01上 → 次足未確定。直前8本の値幅中央値 2.00/);
  const html=P.html(d,{formatPrice,expanded:true});
  assert.match(html.split('<details')[0],/&lt;111.00&gt;.*ヒゲのみ/);
  assert.match(html,/<details open>/);
  assert.ok(!html.includes('<111.00>'));
});

test('only a second close beyond the same level retains the break, for either direction',()=>{
  for(const side of [1,-1])for(const delta of [-.25,0,.25,.75]){
    const tf=frame(15),key=side===1?'high':'low';
    Object.assign(tf.candles[8],{[key]:100+side*2,close:100+side*1.5});
    Object.assign(tf.candles[9],{[key]:100+side*1.75,close:100+side*(1+delta)});
    const d=view(tf);
    assert.equal(d.evidence.length,1);
    assert.equal(d.evidence[0][key].nextDelta,delta);
    const text=P.lines(d).join('\n');
    assert.match(text,side>0?/前足の高値 101.00より最大1.00上、終値は0.50上/:/前足の安値 99.00より最大1.00下、終値は0.50下/);
    assert.match(text,delta<=0?/維持できず/:delta>.5?/抜け幅拡大/:/（維持）/);
    if(delta===0)assert.match(text,/次足終値は同値/);
    assert.doesNotMatch(text,/ヒゲのみ|次足未確定/);
  }
});

test('a touch stays within range and an open outside the level is not labelled a wick',()=>{
  const tf=frame(5);
  assert.match(P.lines(view(tf)).join('\n'),/直前8本の範囲 99.00〜101.00内/);
  Object.assign(tf.candles[9],{open:101.25,high:102,close:100.5});
  assert.doesNotMatch(P.lines(view(tf)).join('\n'),/ヒゲのみ/);
});

test('the source and newer exported frames keep separate cutoffs without adding M3 to the export',()=>{
  const generatedAt=now-5*60000,exec=frame(15,now-15*60000);
  const source={generatedAt,exec,m15:exec},extraFrames=[frame(1),frame(3),frame(5),frame(15)];
  const before=structuredClone({source,extraFrames});
  const d=P.describe(source,{now:now-60000,extraFrames});
  assert.deepEqual(d.evidence.map(e=>e.minutes),[15]);
  const through=now+30000,fresh=P.describe({generatedAt:now,exec:frame(15)},{now:through,extraFrames});
  assert.deepEqual(fresh.evidence.map(e=>[e.minutes,e.basis,e.cutoff]),[
    [15,'source',now/1000],[1,'export',through/1000],[5,'export',through/1000]
  ]);
  const later=P.describe(source,{now,extraFrames});
  assert.deepEqual(later.evidence.map(e=>e.minutes),[1,5]);
  assert.match(P.lines(later).join('\n'),/保存時の追加足・元の判定とは別 .*1m 13:00:00 JST/);
  assert.deepEqual({source,extraFrames},before);
});

test('live evidence is withheld for stale, blocked, archived, closed or malformed frames',()=>{
  for(const change of [
    f=>f.ready=false,f=>f.quality.stale=true,f=>f.quality.gaps=1,f=>delete f.quality,
    f=>f.candles[9]=null,f=>f.candles[9].time+=180000,f=>f.candles[6].time-=180000,
    f=>f.candles[9].confirmed=false,f=>f.candles[2].confirmed=false,
    f=>f.candles[4].time=String(f.candles[4].time),f=>f.candles[3].close=102,
    f=>f.candles.forEach(b=>b.time-=180000)
  ]){
    const f=frame();
    change(f);
    assert.deepEqual(view(f).evidence,[],String(change));
  }
  for(const options of [{asset:'btc'},{mode:'archive'},{mode:'csv'},{health:{kind:'ARCHIVE'}},{health:{blocked:true}},
    {now:NaN},{now:now+21*60000},{now:now-1},{now:now+86400000}]){
    assert.deepEqual(P.describe({generatedAt:now,exec:frame()},{now,extraFrames:[frame(1)],...options}).evidence,[]);
  }
  const weekend=now+86400000;
  assert.deepEqual(P.describe({generatedAt:weekend,exec:frame(3,weekend)},{now:weekend}).evidence,[]);
});

test('after the daily NY break only entirely in-session tests can be shown, even if candles fill the pause',()=>{
  const reopen=Date.parse('2026-10-22T22:00:00Z');
  for(const count of [8,9,10]){
    const through=reopen+count*180000,exec=frame(3,through);
    exec.candles[8].high=102;
    const {evidence}=P.describe({generatedAt:through,exec},{now:through});
    assert.deepEqual(evidence.map(e=>e.closedAt),count===8?[]:[through/1000-(count===9?0:180)]);
  }
});
