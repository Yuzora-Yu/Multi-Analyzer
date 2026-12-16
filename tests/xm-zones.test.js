const test = require('node:test');
const assert = require('node:assert/strict');
const native = require('../mt5/tests/load-response.cjs').load('home/MAVisualCore.mqh');
const XM = require('../xm-zones');
const now = Date.parse('2026-12-16T20:00Z'), minute = 60000;
function bars(minutes=15,n=72) {
  return Array.from({length:n}, (_,i)=> {
    const base = {time:now-(n-i)*minutes*minute,open:100,high:101,low:99,close:100,volume:100};
    if (i===54) return {...base,high:103};
    if (i===64) return {...base,open:100.8,low:99.3};
    if (i===65) return {...base,open:100.1,high:107,low:100,close:106,volume:300};
    if (i===66) return {...base,open:106,high:108,low:104,close:106};
    if (i>66) return {...base,open:107,high:108,low:105,close:107};
    return base;
  });
}


function prepare(frames, extra={}) {
  return XM.prepare({now,price:107,frames,...extra});
}
test('XM bands match Home formation scores, keep adjacent boundaries and group overlapping frames',()=>{
  const m15=bars(), saved=structuredClone(m15);
  const {bands:[fvg,ob]}=prepare({m15});
  assert.deepEqual(m15,saved);
  assert.equal(fvg.formedAt,m15[66].time+15*minute);
  assert.equal(fvg.formation,native.homeFormation(18,3,false,fvg.bodyATR,true,1));
  assert.equal(fvg.grade,'DCBAS'[native.homeGrade(fvg.formation)]);
  assert.equal(fvg.gap,0);
  assert.equal(fvg.low,ob.high);
  assert.equal(fvg.label,'買1 [A] M15 FVG 101.00–104.00');
  assert.equal(ob.label,'買2 [A] M15 OB 99.30–101.00');
  assert.ok(fvg.description.includes(fvg.label));
  const high=prepare({m15,m5:bars(5),h4:bars(240)});
  assert.deepEqual(high.bands.map(z=>[z.frame,z.grade,z.order,z.groups]),[['H4','S',1,3],['H4','S',2,3]]);
  const h4=high.bands[0];
  assert.equal(h4.matchedTime,true);
  assert.equal(h4.formation,native.homeFormation(38,3,true,h4.bodyATR,true,1));
  const mirrored=m15.map(b=>({...b,open:200-b.open,high:200-b.low,low:200-b.high,close:200-b.close}));
  assert.equal(prepare({m15:mirrored},{price:93}).bands[0].label,'売1 [A] M15 FVG 96.00–99.00');
});

test('Home grade stays fixed while visits, penetration and rebound change the fill',()=>{
  const m15=bars();
  m15[67].low=103; m15[68].low=103;
  const fresh=prepare({m15}).bands[0];
  assert.equal(fresh.visits,1);
  assert.equal(fresh.grade,'A');
  assert.equal(fresh.state,native.homeCondition(1,1/3,fresh.rebound));
  assert.equal(fresh.condition,'押し返し');
  m15[71].low=101.5;
  const worn=prepare({m15}).bands[0];
  assert.equal(worn.visits,2);
  assert.equal(worn.grade,fresh.grade);
  assert.equal(worn.condition,'消耗');
  assert.ok(worn.priority<fresh.priority);
  m15[71].low=101;
  const ended=prepare({m15});
  assert.ok(!ended.bands.some(z=>z.kind==='FVG'));
  assert.ok(ended.retired.some(z=>z.kind==='FVG' && z.retiredAt===now));
});

test('D bands are opt-in, frame scope hides lower frames and forming bars cannot consume a parent',()=>{
  const m5=bars(5);
  m5[54].high=101;
  m5[65].volume=100;
  assert.deepEqual(prepare({m5}).bands,[]);
  assert.equal(prepare({m5},{showWeak:true}).bands[0].grade,'D');
  assert.deepEqual(prepare({m5},{showWeak:true,intervalMinutes:15}).bands,[]);
  assert.equal(prepare({m5},{showWeak:true,intervalMinutes:15,allFrames:true}).bands[0].frame,'M5');
  const m15=bars();
  const next={...m15[71],time:now,low:97};
  const before=prepare({m15});
  assert.deepEqual(prepare({m15:[...m15,next]},{now:now+minute}),before);
  assert.equal(prepare({m15:[...m15,{...next,confirmed:false}]},{now:now+15*minute}).available,false);
  const missing=m15.filter((_,i)=>i!==70);
  assert.equal(prepare({m15:missing}).available,false);
  assert.equal(prepare({m15},{context:{available:false}}).available,false);
  assert.equal(prepare({m15},{context:{sourceGeneratedAt:now-21*minute}}).available,false);
  assert.equal(prepare({m15},{now:Date.parse('2026-12-19T16:00Z')}).available,false);
});

test('M1 post-close touches extend the parent visit history and full fills hide FVG only',()=>{
  const m15=bars();
  const m1=Array.from({length:72},(_,i)=>({...m15[71],time:now+(i-67)*minute}));
  const saved={now:now+5*minute};
  m1.at(-4).low=103; m1.at(-3).low=102;
  assert.equal(prepare({m1,m15},saved).bands[0].visits,1);
  m1.at(-1).low=99;
  const filled=prepare({m1,m15},saved);
  assert.deepEqual(filled.bands.map(z=>z.kind),['OB']);
  assert.equal(filled.bands[0].condition,'消耗');
});

test('full timeframe pools retain source-active OB/FVG and do not cap the count at three',()=>{
  const frames={};
  for (const [key,mins,shift] of [['m1',1,0],['m5',5,8],['m15',15,16],['h1',60,24],['h4',240,32]]) {
    frames[key]=bars(mins,1000).map(b=>({...b,open:b.open+shift,high:b.high+shift,
      low:b.low+shift,close:b.close+shift}));
  }
  const high=prepare(frames,{price:150,intervalMinutes:60,allFrames:true});
  assert.equal(high.bands.length,10);
  assert.deepEqual([...new Set(high.bands.map(z=>z.frame))],['H4','H1','M15','M5','M1']);
  assert.equal(high.bands.at(-1).order,10);
  assert.equal(prepare(frames,{price:150,intervalMinutes:60}).bands.length,4);
});

function pane(right) {
  const calls=[], ctx={
    save(){},restore(){},clearRect(){},beginPath(){},rect(){},clip(){},scale(){},
    fillRect(...params){calls.push(['fill',...params]);},
    strokeRect(...params){calls.push(['stroke',...params]);},
    measureText(s){return {width:s.length*6};},fillText(){},
    moveTo(){},lineTo(){},stroke(){},setLineDash(){}
  };
  const canvas={parentElement:{clientWidth:right+64,clientHeight:400},style:{},getContext:()=>ctx};
  const scale={width:()=>right,height:()=>30,timeToCoordinate:t=>right-160+(t-now/1000)/900*5,logicalToCoordinate:()=>right-160};
  return {canvas,chart:{timeScale:()=>scale},series:{priceToCoordinate:p=>130+(104-p)*5},calls};
}
test('XM light chart bands start at confirmation, stay outside axes, avoid VP and overlapping labels',()=>{
  const m15=bars(), data=prepare({m15},{intervalMinutes:15});
  for (const right of [250,910]) {
    const {canvas,chart,series,calls}=pane(right);
    const render=(options)=>XM.draw(canvas,chart,series,m15,data,true,{profileWidth:54,...options});
    const labels=render();
    assert.equal(labels.length,2);
    assert.ok(labels.every(b=>b.left>=0 && b.right<right-54 && b.top>=0 && b.bottom<370));
    assert.ok(labels[0].bottom<labels[1].top || labels[1].bottom<labels[0].top);
    assert.equal(calls[0][1],chart.timeScale().timeToCoordinate(data.bands[0].formedAt/1000));
    assert.equal(render({labels:false}).length,0);
    assert.equal(render({occupied:[{left:0,right,top:0,bottom:370}]}).length,0);
    assert.deepEqual(XM.draw(canvas,chart,series,m15,data,false),[]);
    const next=[...m15,{...m15[71],low:100,time:now}];
    const inactive=prepare({m15:next},{intervalMinutes:15,now:now+15*minute});
    calls.length=0;
    XM.draw(canvas,chart,series,next,inactive,true,{retired:true});
    const [type,x,,w]=calls[0];
    assert.equal(type,'stroke');
    assert.equal(x+w,chart.timeScale().logicalToCoordinate(next.length));
  }
});
