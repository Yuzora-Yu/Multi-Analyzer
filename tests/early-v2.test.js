'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process');
const E=require('../early-alert-core.js'),V=require('../early-alert-view.js');
const start=1800000000;
function fixture(n=181){
 const c=Array.from({length:n},(_,i)=>({time:start+i*60,open:100,high:100.4,low:99.6,close:100,tick_volume:100,spread:1}));
 const r=c.map(()=>({ready:true,e5:100,e13:100,e21:99.9,atr:1,volumeRatio:1.4,ribbon:-1,exitLong:false,exitShort:false}));
 c[160].high=100.8;
 const parent=side=>[{closed:start+180*60,alignment:side,high:110,low:90,cloud:side,cloudChanged:0,bullSweep:0,bearSweep:0}];
 return {c,r,m5:parent(1),h1:parent(1),zones:[]};
}
function move(f,i,close,extra={}){
 Object.assign(f.c[i],{open:close-1.2,high:close+.1,low:Math.min(close-1.3,99.8),close},extra);
 Object.assign(f.r[i],{e5:close-.2,e13:close-.5,e21:close-.7,volumeRatio:2,ribbon:1});
}
const run=f=>E.analyze(f.c,f.r,f.m5,f.h1,.01,f.zones),signals=f=>run(f).filter(e=>e.type===1);
test('browser engine is generated reproducibly from the actual native sources and self-tests pass',()=>{
 const p=cp.spawnSync(process.execPath,['mt5/build-web-early.cjs','--check'],{encoding:'utf8',windowsHide:true});assert.equal(p.status,0,p.stderr);assert(E.selfTest());
});
test('the first independent signal can be A or S without a preceding B',()=>{
 const f=fixture();move(f,180,101.2);let e=signals(f);assert.equal(e.length,1);assert.equal(e[0].grade,3);assert.equal(e[0].episode,e[0].closed);
 f.h1[0].alignment=-1;e=signals(f);assert.equal(e[0].grade,2);
});
test('B then a fresh stronger A is two immutable decisions with independent boundaries',()=>{
 const f=fixture(185);move(f,180,101.2);f.r[180].e21=102;f.r[180].volumeRatio=1;
 const before=run({...f,c:f.c.slice(0,181),r:f.r.slice(0,181)});assert.equal(before[0].grade,1);
 move(f,184,102.5,{low:98});f.h1[0].alignment=-1;
 const e=signals(f);assert.equal(e[0].grade,1);assert.equal(e.at(-1).grade,2);assert.notEqual(e[0].episode,e.at(-1).episode);assert.equal(e.at(-1).boundary,98);assert.equal(e[0].boundary,99.6);
 assert(!run(f).some(e=>e.type===2));
});
test('increased grade inputs alone cannot generate a followup or mutate the original rank',()=>{
 const f=fixture(185);move(f,180,101.2);f.r[180].volumeRatio=1;f.r[180].e21=102;
 for(let i=181;i<185;i++){f.c[i].open=101.2;f.c[i].close=101.2;f.c[i].high=101.3;f.c[i].low=101.1;f.r[i].volumeRatio=4;}
 assert.equal(signals(f).length,1);assert.equal(signals(f)[0].grade,1);
});
test('the existing matching EXIT ends tracking and a fresh B or A can follow',()=>{
 for(const rank of [1,2]){const f=fixture(184);move(f,180,101.2);f.r[181].exitLong=true;move(f,183,102.5);if(rank===1){f.r[183].e21=104;f.r[183].volumeRatio=1;}else f.h1[0].alignment=-1;
  const out=run(f),e=out.filter(e=>e.type===1);assert.equal(e.length,2);assert(out.some(v=>v.type===7&&v.episode===e[0].episode));assert.equal(e[1].grade,rank);assert.equal(e[1].episode,e[1].closed);
 }
});
test('a signal is suppressed on its own matching EXIT candle, not for the entire later wave',()=>{
 const f=fixture();move(f,180,101.2);f.r[180].exitLong=true;assert.equal(signals(f).length,0);
});
test('cloud followthrough uses the displayed EMA5/EMA144 cloud and a new directional break',()=>{
 const f=fixture();f.c[178].high=101;
 Object.assign(f.c[180],{open:100.1,low:100,high:100.8,close:100.7});Object.assign(f.r[180],{e5:100.6,e13:100.3,e21:100.2,ribbon:1});
 let e=signals(f);assert.equal(e.length,1);assert.equal(e[0].reason,3);assert(e[0].cloudContext);assert.equal(e[0].cloudChanged,f.c[180].time+60);
 f.r[180].ribbon=-1;assert.equal(signals(f).length,0);
});
test('a confirmed M5 cloud turn can provide the context without a local cloud flip',()=>{
 const f=fixture();f.c[178].high=101;Object.assign(f.c[180],{open:100.1,low:100,high:100.8,close:100.7});Object.assign(f.r[180],{e5:100.6,e13:100.3,e21:100.2,ribbon:-1});
 f.m5[0].cloudChanged=f.m5[0].closed;assert.equal(signals(f)[0].reason,3);
 f.m5[0].closed=f.c[180].time+61;assert.equal(signals(f).length,0);
});
function zone(f,seconds=3600){return {side:1,kind:1,low:99.8,high:100.2,formed:start+120*60,retiredAt:0,seconds,frame:'test',active:true,visits:1};}
test('an existing band reaction is a fresh trigger and the highest source frame wins',()=>{
 const f=fixture();f.c[178].high=101;Object.assign(f.c[180],{open:100.1,low:100,high:100.8,close:100.7});Object.assign(f.r[180],{e5:100.6,e13:100.3,e21:100.2,ribbon:-1});
 f.zones=[zone(f,60),zone(f,3600),zone(f,14400)];const e=signals(f);assert.equal(e.length,1);assert.equal(e[0].reason,4);assert.equal(e[0].zoneSeconds,14400);assert.equal(e[0].zoneFormed,f.zones[2].formed);
 f.c[180].high=100.15;f.c[180].close=100.1;assert.equal(signals(f).length,0);
});
test('a future, retired, or just-forming band cannot supply a reaction trigger',()=>{
 for(const change of [z=>z.formed=start+181*60,z=>z.retiredAt=start+181*60]){
  const f=fixture();f.c[178].high=101;Object.assign(f.c[180],{open:100.1,low:100,high:100.8,close:100.7});Object.assign(f.r[180],{e5:100.6,e13:100.3,e21:100.2});const z=zone(f);change(z);f.zones=[z];assert.equal(signals(f).length,0);
 }
});
test('present-day band active/visits flags do not rewrite a past decision',()=>{
 const f=fixture();move(f,180,101.2);f.zones=[zone(f)];const a=run(f);
 f.zones[0].active=false;f.zones[0].visits=100;f.zones[0].retiredAt=start+999*60;assert.deepEqual(run(f),a);
});
test('A/S cannot chase into an opposing band or lack known obstacle space',()=>{
 const f=fixture();move(f,180,101.2);f.zones=[{...zone(f),side:-1,low:101,high:102}];let e=signals(f)[0];assert.equal(e.grade,1);assert(e.opposingZone);assert.equal(e.spaceR,0);
 f.zones=[];f.m5[0].high=0;f.h1[0].high=0;e=signals(f)[0];assert.equal(e.spaceR,-1);assert.equal(e.grade,1);
});
test('a minor M1 obstacle is distinct from the M5/H1 obstacle, without pretending they have equal importance',()=>{
 const f=fixture();move(f,180,101.2);f.zones=[{...zone(f,60),side:-1,low:101.3,high:101.5}];const e=signals(f)[0];assert.equal(e.grade,3);assert(e.localSpaceR<e.spaceR);assert(!e.opposingZone);
});
test('more recent live prices and future parent candles cannot rewrite prefix signals',()=>{
 const f=fixture(195);move(f,180,101.2);move(f,188,104);const short={...f,c:f.c.slice(0,184),r:f.r.slice(0,184)},a=run(short);
 f.m5.push({closed:start+200*60,alignment:-1,high:104,low:98});f.zones.push({...zone(f),formed:start+196*60});
 assert.deepEqual(run(f).filter(e=>e.closed<=start+184*60),a);
});
test('grade changes alone do not defeat duplicate suppression, but fresh context and EXIT rearm do',()=>{
 const e={side:1,reason:2,zoneFormed:0,zoneSeconds:0,cloudChanged:0,price:100,atrBefore:1};
 assert(!E.fresh({...e,grade:3},e,10,false));assert(E.fresh({...e,grade:3},e,1,true));assert(E.fresh({...e,cloudChanged:100},e,3,false));assert(!E.fresh({...e,price:101},e,2,false));
});
test('all issue ranks use the same requirements and the strongest rank retains explicit spread-data requirements',()=>{
 assert.equal(E.grade(true,true,true,true,true,2,1,2,.05),3);assert.equal(E.grade(true,true,true,true,true,2,1,2,-1),2);
 assert.equal(E.grade(true,true,true,true,true,2,1,.5,.05),1);assert.equal(E.grade(true,true,true,true,true,2,1,2,.05,false,true),1);
});
test('native SMC generation is causal with respect to formation and retirement timestamps',()=>{
 const f=fixture(190);move(f,180,102);const a=E.zones([[f.c.slice(0,183),60,'M1']]);f.c[185].low=98;
 const b=E.zones([[f.c,60,'M1']]).filter(z=>z.formed<=start+183*60);
 const key=z=>[z.side,z.kind,z.low,z.high,z.formed];assert.deepEqual(b.map(key),a.map(key));
});
test('a new A does not disappear just because an older A remains active, including after EXIT',()=>{
 const c=[0,1,2,3].map(i=>({time:start+i*60,open:100,high:102,low:99,close:101,tick_volume:1}));
 const r=c.map(()=>({ready:true,e13:100})),make=i=>({type:1,grade:2,side:1,source:c[i].time,closed:c[i].time+60,episode:c[i].time+60,boundary:99,id:String(i)});
 const a=make(0),b=make(1);assert.equal(V.waveTracking([a,b],c.slice(0,2),r.slice(0,2)).active.id,'1');
 c[1].close=99.5;c[2].close=99.5;const d=make(3);assert.equal(V.waveTracking([a,d],c,r).active.id,'3');
});
test('current UI states independent judgments and never presents a promotion step',()=>{
 const f=fixture();move(f,180,101.2);const convert=c=>c.map(b=>({time:b.time*1000,open:b.open,high:b.high,low:b.low,close:b.close,volume:100}));
 const result=V.compute({m1:convert(f.c),m5:[],h1:[],point:.01,now:(start+181*60)*1000,sourceKey:'test',volumeBasis:'EXCHANGE_VOLUME'}),html=V.html(result,null);
 assert(!html.includes('昇格'));assert(html.includes('独立判定'));
});
test('native label builder preserves repeated same-direction decisions, EXIT endings and input events',()=>{
 const vm=require('node:vm'),source=fs.readFileSync('mt5/home/MAEarlyWaveView.mqh','utf8');
 const begin=source.indexOf('void MABuildEarlyWaveView('),open=source.indexOf('{',begin),end=source.indexOf('\nint MAEarlyActiveWaveIndex',open);
 const body=source.slice(open+1,source.lastIndexOf('}',end)-1+1)
  .replace(/\b(?:int|datetime|bool)\s+/g,'let ').replace(/MAEarlyEvent (\w+)=([^;]+);/g,'let $1={...$2};');
 const ctx=vm.createContext({ArraySize:a=>a.length,ArrayResize:(a,n)=>{while(a.length<n)a.push({});a.length=n;},MA_EARLY_WAVE_ACTIVE:0,MA_EARLY_WAVE_EXIT:1,MA_EARLY_WAVE_BOUNDARY:2,MA_EARLY_WAVE_GAP:3,MA_EARLY_WAVE_OPPOSITE:4,MA_EARLY_WAVE_EXPIRED:5});
 vm.runInContext('function build(bars,flow,events,labels){'+body+'}',ctx);
 const bars=[0,1,2,3].map(i=>({time:start+i*60,close:101,tick_volume:1})),flow=bars.map(()=>({ready:true,exitLong:false,exitShort:false}));flow[2].exitLong=true;
 const events=[0,1,3].map(i=>({type:1,grade:2,side:1,source:bars[i].time,closed:bars[i].time+60,episode:bars[i].time+60,boundary:99}));
 const original=JSON.stringify(events),out=[];ctx.build(bars,flow,events,out);assert.equal(JSON.stringify(events),original);
 assert.deepEqual(out.map(x=>x.eventIndex),[0,1,2]);assert.deepEqual(out.map(x=>x.ending),[1,1,0]);
});
test('simultaneous withdrawal records are all retained without cascading duplicate local alerts',()=>{
 const events=[1,2,3].map(grade=>({side:1,closed:100,type:3,grade}));
 assert.deepEqual(events.map((e,i)=>E.noticeRepresentative(events,i)),[false,false,true]);
 events.reverse();assert.deepEqual(events.map((e,i)=>E.noticeRepresentative(events,i)),[true,false,false]);
 assert(E.noticeRepresentative([{side:1,closed:100,type:1,grade:2},{side:1,closed:100,type:3,grade:2}],0));
});
test('native countertrend display uses only known session VWAP and M5 at the signal close',()=>{
 const vm=require('node:vm'),source=fs.readFileSync('mt5/home/MAEarlyDisplayContext.mqh','utf8');
 const open=source.indexOf('{'),end=source.lastIndexOf('}');
 const body=source.slice(open+1,end)
  .replace(/\b(?:bool|int|datetime|double|MAEarlyEvent)\s+/g,'let ')
  .replace(/\(double\)/g,'')
  .replace(/\(long\)(bars\[i(?:-1)?\]\.time)\/86400/g,'Math.floor($1/86400)');
 const ctx=vm.createContext({ArraySize:a=>a.length,ArrayResize:(a,n)=>{a.length=n;},ArrayInitialize:(a,x)=>a.fill(x)});
 vm.runInContext('function flags(bars,m5,events,firstDayComplete,flags){'+body+'}',ctx);
 const day=86400*10;
 const bar=(time,close)=>({time,close,high:close+1,low:close-1,tick_volume:100});
 const bars=[bar(day,100),bar(day+60,96),bar(day+120,94),bar(day+180,90),bar(day+960,91),
  bar(day+86400,85),bar(day+86460,90),bar(day+86520,93)];
 const m5=[{closed:day,cloud:-1},{closed:day+180,cloud:1},{closed:day+86400,cloud:1}];
 const signal=(i,side,grade=1,type=1)=>({type,grade,side,source:bars[i].time,closed:bars[i].time+60,price:bars[i].close});
 const events=[signal(1,1),signal(2,1),signal(3,1,2),signal(4,1),signal(6,-1,1,3),signal(7,-1)];
 const input=JSON.stringify(events),out=[];
 ctx.flags(bars,m5,events,true,out);
 assert.deepEqual(out,[true,false,false,false,false,true]);
 ctx.flags(bars,m5,events,false,out);
 assert.deepEqual(out,[false,false,false,false,false,true]);
 ctx.flags(bars,[],events,true,out);
 assert.deepEqual(out,events.map(()=>false));
 assert.equal(JSON.stringify(events),input);
});
