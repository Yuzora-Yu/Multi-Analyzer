'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../zone-checkpoint'),Review=require('../review-pack');
const step=900000;
const bar=(n,close,high=close+1,low=close-1)=>({time:n*step,open:close,close,high,low});
const base={version:'test',generatedAt:step,marketMap:{valid:true,price:95,candidates:[]},
  m15:{ready:true,intervalMinutes:15,quality:{stale:false},candles:[bar(0,95)],swings:{lows:[{price:94}],highs:[{price:111}]}}};
function saved({long=false,price=long?110:95,now=step,basis}={}){
  const z={direction:long?'LONG':'SHORT',low:100,high:105,invalidationClose:long?100:105,protectiveStop:long?98:107};
  return C.create({...base,marketMap:{...base.marketMap,price}},z,{now,basis,asset:'gold',market:'futures',symbol:'XAUUSDT'});
}
function snapshot(rows){
  return {...base,generatedAt:Math.max(...rows.map(r=>r.time))+step,m15:{...base.m15,candles:rows}};
}
function observe(c,rows,options={}){
  const a=snapshot(rows);
  return C.advance(c,a,{now:a.generatedAt,...options});
}
const text=c=>C.describe(c).join('\n');

test('folded timeline keeps every observation in the same order as the AI review',()=>{
  const c=observe(saved(),[bar(1,101),bar(2,97),bar(3,100)]);
  const {heading,visible,detail}=C.describe(c,{grouped:true});
  assert.deepEqual([heading,...visible,...detail],C.describe(c));
  assert.ok(detail.length>0);
});

test('first excursion uses the touch candle close but the frozen rule needs a later strict close',()=>{
  const c=saved({basis:{enabled:true,offset:5,label:'保存した換算'}}),before=structuredClone(c);
  const touch=bar(1,93,103,75),r=observe(c,[touch,{...touch}]);
  assert.equal(r.observation.status,'TOUCHED');
  assert.equal(r.observation.confirmedAt,null);
  assert.match(text(r),/最も離れた15分終値 98.00［元 93.00］（帯下端より 7.00 下/);
  assert.match(text(r),/後続足での反応条件成立は未確認/);
  const equal=observe(r,[bar(2,94)]);
  assert.equal(equal.observation.confirmedAt,null);
  assert.deepEqual(equal.observation.timeline.firstExtreme,{close:93,closedAt:2*step});
  assert.equal(observe(equal,[bar(3,92)]).observation.confirmedAt,4*step);
  assert.deepEqual(c,before);
});

test('consecutive inside closes are one visit, a later wick after an outside close starts a revisit',()=>{
  const first=observe(saved(),[bar(1,102),bar(2,100),bar(3,105),bar(4,98)]);
  assert.equal(first.observation.timeline.firstRevisit,undefined);
  const next=observe(first,[bar(5,92,100,90),bar(6,89)]),t=next.observation.timeline;
  assert.equal(t.firstRevisit.closedAt,6*step);
  assert.deepEqual(t.firstRevisit.from,{close:98,closedAt:5*step});
  assert.deepEqual(t.firstExtreme,{close:98,closedAt:5*step});
  assert.equal(next.observation.confirmedAt,6*step);
  assert.match(text(next),/反応条件の成立は再訪足以降/);
  assert.match(text(next),/直近の15分終値 89.00（帯下端より 11.00 下）/);
});

test('a prior long response survives a revisit, stop and final withdrawal without any restart',()=>{
  const rows=[bar(1,105),bar(2,111),bar(3,113),bar(4,110),bar(5,103)];
  const r=observe(saved({long:true}),[...rows].reverse()),s=r.observation;
  assert.equal(s.status,'REACTION_CONFIRMED');
  assert.equal(s.confirmedAt,4*step);
  assert.match(text(r),/初回接触（再訪前）.*帯上端より 8.00 上/);
  assert.match(text(r),/直近の15分終値 103.00（帯内）.*満たしていません/);
  assert.match(text(r),/再訪前の反応条件成立/);
  const withdrawn=observe(r,[bar(6,97,104,95),bar(7,118)]);
  assert.equal(withdrawn.observation.status,'INVALIDATED');
  assert.equal(withdrawn.observation.stopTouchedAt,7*step);
  assert.equal(withdrawn.observation.invalidatedAt,7*step);
  assert.equal(withdrawn.observation.timeline.latest.close,97);
  assert.deepEqual(withdrawn.observation.confirmationEvidence,s.confirmationEvidence);
  assert.match(text(withdrawn),/反応条件の確定.*113.00/);
  assert.match(text(withdrawn),/見立て撤回の確定.*97.00/);
  assert.doesNotMatch(text(withdrawn),/直近の15分終値|118.00/);
  assert.deepEqual(observe(withdrawn,[bar(7,118)]),withdrawn);
});

test('the partial candle contributes only its post-save close, even for a saved-price touch',()=>{
  const partial=bar(1,93,108,71),now=step+1234;
  const outside=observe(saved({now}),[partial]);
  assert.equal(outside.observation.touched,false);
  assert.equal(outside.observation.timeline.firstExtreme,undefined);
  const inside=observe(saved({now,price:102}),[partial,bar(2,103)]);
  assert.equal(inside.observation.touchEvidence.kind,'saved-analysis-price');
  assert.equal(inside.observation.stopTouchedAt,null);
  assert.equal(inside.observation.timeline.firstExtreme.close,93);
  assert.equal(inside.observation.timeline.firstRevisit.closedAt,3*step);
  assert.doesNotMatch(text(inside),/108.00|71.00/);
});

test('a jump across the entire band is not an observed touch or revisit',()=>{
  const jump=bar(1,108,109,106);
  const r=observe(saved(),[jump]);
  assert.equal(r.observation.status,'INVALIDATED');
  assert.equal(r.observation.touched,false);
  assert.match(text(r),/帯への接触を確認できません/);
  const after=observe(saved({price:102}),[bar(1,92),bar(2,108,109,106)]);
  assert.equal(after.observation.timeline.firstRevisit,undefined);
  assert.equal(after.observation.confirmedAt,2*step);
  assert.match(text(after),/見立て撤回の確定/);
});

test('stop and band within a single candle cannot establish ordering or an excursion before the stop',()=>{
  const r=observe(saved(),[bar(1,92,108,87),bar(2,86)]);
  assert.equal(r.observation.status,'STOP_REFERENCE_REACHED');
  assert.equal(r.observation.confirmedAt,null);
  assert.equal(r.observation.timeline.firstExtreme,undefined);
  assert.match(text(r),/足内の到達順・時刻は不明/);
  assert.match(text(r),/約定の有無は不明/);
});

test('missing expected bars freeze the observed excursion and block revisit inference, closure gaps are excluded',()=>{
  const rows=[bar(1,98,102),bar(3,93),bar(4,102)];
  const gap=observe(saved(),rows),closed=observe(saved(),rows,{barExpected:()=>false});
  assert.equal(gap.observation.status,'COVERAGE_UNKNOWN');
  assert.equal(gap.observation.timeline.firstExtreme.close,98);
  assert.equal(gap.observation.timeline.firstRevisit,undefined);
  assert.match(text(gap),/欠損前まで/);
  assert.equal(closed.observation.confirmedAt,4*step);
  assert.equal(closed.observation.timeline.firstRevisit.closedAt,5*step);
  const missed=observe(saved(),[bar(2,102),bar(3,91)]);
  assert.match(text(missed),/欠損後に確認した到達/);
  assert.doesNotMatch(text(missed),/初回到達の記録|最も離れた/);
});

test('conflicting, malformed and forming candles do not supply evidence',()=>{
  for(const invalid of [[bar(1,102),bar(1,108)],[{...bar(1,102),high:100}],[{...bar(1,102),time:step+5}]]){
    const r=observe(saved(),[...invalid,bar(2,91)]);
    assert.equal(r.observation.status,'COVERAGE_UNKNOWN');
    assert.equal(r.observation.touched,false);
    assert.equal(r.observation.invalidatedAt,null);
  }
  const r=observe(saved(),[bar(1,102),bar(2,90)],{now:3*step-1});
  assert.equal(r.observation.timeline.latest.close,102);
  assert.equal(r.observation.confirmedAt,null);
});

test('paused data carries only historical observations and cannot apply fresh price evidence',()=>{
  const c=observe(saved(),[bar(1,102),bar(2,91)]),a=snapshot([bar(3,102)]);
  for(const signal of [{...a,health:{blocked:true}},{...a,m15:{...a.m15,intervalMinutes:5}},
    {...a,m15:{...a.m15,quality:{stale:true}}},{...a,m15:{...a.m15,candles:null}},{...a,m15:{...a.m15,candles:[bar(2,91)]}}]){
    const r=C.advance(c,signal,{now:a.generatedAt});
    assert.equal(r.observation.paused,true);
    assert.deepEqual(r.observation.timeline,c.observation.timeline);
    assert.match(text(r),/最終記録の15分終値 91.00/);
    assert.doesNotMatch(text(r),/直近の15分終値/);
  }
});

test('older records retain prior proof and never acquire an inferred first excursion from newer candles',()=>{
  const old=observe(saved(),[bar(1,102),bar(2,93)]),s=old.observation;
  delete s.timeline;
  const r=observe(old,[bar(3,88),bar(4,102)]);
  assert.deepEqual(r.observation.touchEvidence,s.touchEvidence);
  assert.deepEqual(r.observation.confirmationEvidence,s.confirmationEvidence);
  assert.match(text(r),/初回接触からの経過は記録不足/);
  assert.doesNotMatch(text(r),/初回の再訪|最も離れた/);
  assert.match(text(r),/確認した再訪/);
});

test('AI consultation uses the same concise evidence and no extra candle or account fields',t=>{
  const c=saved(),a=snapshot([bar(1,102),{...bar(2,92),privateField:'excluded'},bar(3,102)]);
  global.MultiAnalyzerCheckpoint={...C,read:()=>[c]};
  t.after(()=>delete global.MultiAnalyzerCheckpoint);
  const asset={asset:'gold',signal:a},q=Review.consultation(asset,a.generatedAt);
  assert.deepEqual(q.checkpointText,C.describe(C.advance(c,a,{now:a.generatedAt})));
  assert.match(q.checkpointText.join(' '),/初回の再訪/);
  assert.doesNotMatch(JSON.stringify(q.checkpoints),/privateField|excluded/);
  assert.deepEqual(Review.consultation(asset,a.generatedAt,{archived:true}).checkpointText,[]);
  assert.equal(c.observation.touched,false);
});
