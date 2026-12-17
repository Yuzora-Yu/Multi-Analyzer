'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('../mt5/tests/load-early-dual.cjs');
const {MAM3Focus}=load();
function setup(size=151){
 const bars=Array.from({length:size},(_,i)=>({time:(i+1)*180,open:100,high:100.4,low:99.6,close:100,tick_volume:100}));
 const rows=bars.map(()=>({ready:true,atr:1,e21:100}));
 return {bars,rows};
}
function impulse(bars,i,side=1){
 Object.assign(bars[i],side===1?{low:99.9,high:101.4,close:101.3}:{low:98.6,high:100.1,close:98.7});
}
function query({bars,rows},cutoff=bars.at(-1).time+180){
 const out=[{stale:true}];MAM3Focus(bars,rows,cutoff,out);return out;
}
for(const side of [1,-1]){
 test('m3-focus-v1 measures the prior boundary and never backpaints, side '+side,()=>{
  const f=setup(),i=150;impulse(f.bars,i,side);
  const end=f.bars[i].time+180;
  assert.deepEqual(query(f,end-1),[]);
  const result=query(f);
  assert.equal(result.length,1);
  assert.deepEqual({...result[0]},{closed:end,side,price:100+1.3*side,reference:100+.4*side,
   extreme:100-.4*side,atrBefore:1,kind:2});
  f.bars.push({...f.bars[i],time:end,high:500,low:10});f.rows.push({...f.rows[i],atr:99});
  assert.deepEqual(query(f,end),result);
  if(side===1)f.bars[i-14].high=104;else f.bars[i-14].low=96;
  assert.equal(query(f,end)[0].kind,1);
  f.rows[i-1].e21=100-side;assert.equal(query(f,end)[0].kind,2);
 });
 test('late continuation, price gaps, no warmup, weak activity and failed closes are silent, side '+side,()=>{
  for(const change of [
   (b,r)=>r.pop(),(b,r)=>r[149].ready=false,(b,r)=>r[150].e21=100+side*2,
   b=>b[150].tick_volume=99,b=>b[134].tick_volume=0,b=>b[135].time-=180,
   b=>b[150].close=100+side*.8,b=>b[150][side>0?'high':'low']=100+side*2,
   b=>b[133][side>0?'low':'high']=100-side*4,b=>b[96][side>0?'low':'high']=100-side*19,
   b=>b[146][side>0?'high':'low']=100+side*1.29,
   (b,r)=>{b[148][side>0?'low':'high']=100-side*3;r[149].e21=100-side;}
  ]){
   const f=setup();impulse(f.bars,150,side);change(f.bars,f.rows);
   assert.deepEqual(query(f),[],String(change));
  }
  const f=setup(144);impulse(f.bars,143,side);assert.deepEqual(query(f),[]);
 });
}
test('same side cools down for one hour, opposite side can trigger earlier',()=>{
 for(const [delta,side,expected] of [[19,1,1],[20,1,2],[11,-1,2]]){
  const f=setup(171);impulse(f.bars,150);impulse(f.bars,150+delta,side);
  assert.equal(query(f).length,expected);
 }
});
test('signals use a previous ATR and a closed, positive tick history after a gap',()=>{
 const f=setup();impulse(f.bars,150);f.rows[150].atr=40;
 for(let i=0;i<129;i++)f.bars[i].time-=180;
 assert.equal(query(f)[0].atrBefore,1);
 f.bars[129].time-=180;
 assert.deepEqual(query(f),[]);
});
