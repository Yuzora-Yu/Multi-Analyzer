const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {load}=require('../mt5/tests/load-response.cjs');const V=load();
test('higher-frame view hides intraday clutter and all-frames restores every source',()=>{
 const frames=[60,300,900,3600,14400,86400,604800];
 assert.deepEqual(frames.filter(s=>V.frameVisible(s,14400,false)),[14400,86400,604800]);
 assert.deepEqual(frames.filter(s=>V.frameVisible(s,86400,false)),[86400,604800]);
 assert.deepEqual(frames.filter(s=>V.frameVisible(s,14400,true)),frames);
 assert.equal(V.frameVisible(0,14400,true),false);
});
test('an offscreen H4 OB cannot consume the slot of its on-screen adjacent FVG',()=>{
 const bands=[
  {seconds:14400,kind:0,side:1,low:3988.85,high:4011.78,formed:100},
  {seconds:14400,kind:1,side:1,low:4011.78,high:4024.45,formed:100},
  {seconds:300,kind:1,side:-1,low:4033.99,high:4035.04,formed:200}
 ];
 assert.deepEqual(V.contextZones(bands,4032.58,4018.22,4044.09),[1]);
 // With both visible, the shared edge is not overlap-based suppression.
 assert.deepEqual(V.contextZones(bands,4032.58,3980,4044.09),[0,1]);
});
test('native higher-frame OB/FVG ranges and sides have independent bounded context slots',()=>{
 const band=(seconds,kind,side,low,high,formed=100)=>({seconds,kind,side,low,high,formed});
 const bands=[band(3600,0,1,3998,4018),band(3600,1,1,4014,4021),band(14400,1,1,4012,4024),
  band(3600,0,-1,4036,4069),band(3600,1,-1,4037,4040),band(14400,1,-1,4040,4050),
  band(3600,1,1,4000,4010),band(3600,1,1,4014,4021,200),band(3600,2,1,4019,4023)];
 assert.deepEqual(V.contextZones(bands,4032,4018,4044),[0,7,2,3,4,5]);
 assert.equal(V.contextZones(bands,4032,4018,4044).length,6);
 // A viewport change reselects relevant context; the old offscreen winner has no slot.
 assert.deepEqual(V.contextZones(bands,4032,4000,4011),[0,6]);
});
test('context selection rejects malformed ranges and a missing or reversed viewport',()=>{
 const band={seconds:3600,kind:1,side:1,low:4010,high:4020,formed:100};
 for(const patch of [{low:NaN},{high:Infinity},{low:4020},{low:-1},{side:0},{kind:2},{seconds:300}])
  assert.deepEqual(V.contextZones([{...band,...patch}],4032,4000,4040),[]);
 for(const bounds of [[0,4040],[4040,4000],[4000,Infinity]])assert.deepEqual(V.contextZones([band],4032,...bounds),[]);
 assert.deepEqual(V.contextZones([],4032,4000,4040),[]);
});
test('source-active OB/FVG do not expire by display age and withdrawn zones never revive',()=>{
 for(const kind of [0,1]){
  assert.equal(V.activeEligible(true,kind,40,24),true);
  assert.equal(V.activeEligible(true,kind,500,12),true);
  assert.equal(V.activeEligible(false,kind,1,24),false);
 }
 assert.equal(V.activeEligible(true,2,24,24),true);
 assert.equal(V.activeEligible(true,2,25,24),false);
 assert.equal(V.activeEligible(true,1,-1,24),false);
 assert.equal(V.activeEligible(true,3,1,24),false);
});
test('Home formation rank depends on timeframe, displacement, structure and the volume baseline',()=>{
 const home=load('home/MAVisualCore.mqh');
 const score=home.homeFormation;
 assert.equal(home.homeGrade(score(28,1,true,2,true,1)),3);
 assert.equal(home.homeGrade(score(38,2,true,2,true,1)),4);
 assert.equal(home.homeGrade(score(18,1.02,true,1.8,false,1)),0);
 assert(score(28,2,true,2,true,1)>score(28,2,false,2,true,1));
 assert(score(38,1,true,2,true,1)>score(28,1,true,2,true,1));
 assert.equal(score(28,home.empty,false,home.empty,false,1),7);
 assert.deepEqual([9.99,10,15,20,26].map(home.homeGrade),[0,1,2,3,4]);
});
test('Home filling changes with the latest observed response and maximum depth',()=>{
 const home=load('home/MAVisualCore.mqh');
 assert.equal(home.homeCondition(0,0,0),3);
 assert.equal(home.homeCondition(1,.35,0),1);
 const rebound=home.homeRebound(1,100,2,[109,99,103,101,115],1);
 assert.equal(rebound,1.5);
 assert.equal(home.homeCondition(2,.60,rebound),2);
 assert.equal(home.homeCondition(2,.60,0),0);
 assert.equal(home.homeCondition(1,.80,2),0);
 assert.equal(home.homeRebound(-1,100,2,[90,101,102,104,88],1),0);
});
test('Home keeps distant distinct candidates and adjacent boundaries on both sides',()=>{
 const home=load('home/MAVisualCore.mqh');
 const sell=(low,high,priority)=>({side:-1,low,high,priority});
 const zones=[sell(100,101,90),sell(106,110,23),sell(107,111,12),
  sell(129,130,17),sell(112,114,16),sell(104,106,15),sell(160,175,26),
  sell(180,190,home.empty),{side:1,low:95,high:98,priority:20},{side:1,low:90,high:95,priority:26}];
 assert.deepEqual(home.homeSelect(zones,-1,103),{
  selected:[5,1,4,3,6],owners:[-1,1,1,3,4,5,6,-1,-1,-1]
 });
 assert.deepEqual(home.homeSelect(zones,1,103).selected,[8,9]);
 assert.equal(home.homeGap(-1,104,106,106,111),0);
 assert.equal(home.homeGap(-1,106,111,112,114),1);
 assert.equal(home.homeGap(1,95,98,90,95),0);
 assert.deepEqual(home.homeSelect(zones,1,NaN),{selected:[],owners:[]});
});
test('Home supplies both acquisition paths to the active-zone renderer',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../mt5/home/MultiAnalyzerGoldHome.mq5'),'utf8');
 assert.equal((source.match(/AppendActiveZones\(zs,n,/g)||[]).length,2);
 assert.match(source,/MAActiveZoneEligible\(band\.active,band\.kind,bars-1-band\.index,maxAge\)/);
 assert.match(source,/MAHomeZoneSelect\(side,price,sides,lows,highs,priorities,selected,owners\)/);
 assert.match(source,/if\(z\.kind==1&&depth>=1\) continue/);
 assert.match(source,/if\(!onScreen\) \{zoneOffscreen\+\+;continue;\}/);
 assert.match(source,/PaintZone\(candidates\[i\],painted,label,grades\[i\],conditions\[i\]/);
});
test('renderer reserves context separately, deduplicates it, and recalculates it on viewport changes',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../mt5/MultiAnalyzerGold.mq5'),'utf8');
 assert.equal((source.match(/if\(MAActiveZoneEligible\(zs\[z\]\.active/g)||[]).length,2);
 assert.match(source,/int i=picked\[contextPicks\[j\]\];/);
 assert.match(source,/!drawn\[active\]&&PaintZone/);
 assert.match(source,/!drawn\[second\]&&PaintZone/);
 assert.match(source,/CHARTEVENT_CHART_CHANGE\)[^\n]+RenderCandidates\(\)/);
});
test('crowded callouts reject collisions, chart controls, price line and offscreen space at narrow and wide sizes',()=>{
 for(const width of [440,648,1838])for(const minTop of [80,144]){
  const height=600,boxes=[{left:0,right:width,top:390,bottom:410}],w=260,h=18,left=width-w-8;
  for(const target of [400,400,401,402]){
   let top;
   for(let i=0;i<31;i++){const offset=i===0?0:Math.floor((i+1)/2)*22*(i%2===1?1:-1),y=target-h/2+offset;
    if(V.labelFits(left,y,w,h,width,height,minTop,boxes)){top=y;break;}}
   assert.notEqual(top,undefined);assert(top>=minTop&&top+h<=height);
   for(const b of boxes)assert(left>=b.right+5||left+w<=b.left-5||top>=b.bottom+3||top+h<=b.top-3);
   boxes.push({left,right:left+w,top,bottom:top+h});
  }
  assert.equal(V.labelFits(-1,200,w,h,width,height,minTop,[]),false);
  assert.equal(V.labelFits(left,20,w,h,width,height,minTop,[]),false);
  assert.equal(V.labelFits(left,200,w,h,width,height,height,[]),false);
 }
});
test('zone, response, history and P/EXIT rules retain their released implementation',()=>{
 const expected={'MAZoneCore.mqh':'878b328cc1e0f8fe1f39b8e5c72b8a17af93f13d7a50213ebc004b9089d1f464','MAFlowCore.mqh':'306ada4dc5297e406f9f443e2bc2153e06b7f321e5ffecb063fda8a3205ed2b5','MAHistoryCore.mqh':'46bff12e6dde4c851d9d6ec8479f318731f40962a86cb9a204ee487b777a02f0','MAResponseCore.mqh':'7d4d35274c485caaf5e2d65230bdd58896732c5626c59a32da3761f66e622d29'};
 for(const [file,hash] of Object.entries(expected)){
  let bytes=fs.readFileSync(path.join(__dirname,'../mt5',file),'utf8').replace(/\r\n/g,'\n');
  // The sole Flow changes are the broker label and optional price rounding precision.
  // Undo only those exact additions: the original rules must still hash identically.
  if(file==='MAFlowCore.mqh')bytes=bytes.replace('broker tick activity','XM tick activity')
   .replace(',const int priceDigits=6','').replaceAll(',priceDigits)',',6)');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),hash,file);
 }
});
