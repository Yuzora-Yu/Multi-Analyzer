'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Chart=require('../xm-chart'),Signals=require('../xm-signals'),Details=require('../marker-details');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const app=read('app.js'),html=read('index.html');
const base=Date.UTC(2026,11,16,12),minute=60000;
function rows(n,m=1){return Array.from({length:n},(_,i)=>({time:base+i*m*minute,open:100,high:102,low:99,close:101,volume:12}));}
test('3m default and explicit archived M15 link are independent and daily VWAP is the first option',()=>{
 const defaultTf=app.match(/^\s*tf: (.+),$/m)[1];
 for(const [query,tf] of [['','3m'],['tf=1m','1m'],['tf=3m','3m'],['snapshot=gold-a&tf=3m','15m'],['tf=bad','3m']])
   assert.equal(vm.runInNewContext(defaultTf,{TF:{'1m':{},'3m':{}},INITIAL_PARAMS:new URLSearchParams(query)}),tf);
 assert.match(html,/data-tf="3m" class="active"/);
 assert.match(html,/<select id="chartVwap"[^>]*>\s*<option value="day">/);
 for(const id of read('xm-chart.js').matchAll(/\$\('([^']+)'\)/g))assert(html.includes('id="'+id[1]+'"'),id[1]);
});
test('native 3m GET uses XAUUSDT only, returns chronological bars and refuses bad data and closures',async t=>{
 t.mock.method(Date,'now',()=>base+7*minute);
 const request=async url=>{
   const q=new URL(url).searchParams;
   assert.equal(q.get('interval'),'3');assert.equal(q.get('symbol'),'XAUUSDT');
   return {retCode:0,result:{symbol:'XAUUSDT',list:rows(3,3).reverse().map(Object.values)}};
 };
 assert.deepEqual(await Chart.loadThree(3,request),rows(3,3));
 await assert.rejects(Chart.loadThree(3,async u=>{const r=await request(u);r.result.list[0][0]++;return r;}),/Invalid/);
 await assert.rejects(Chart.loadThree(3,async u=>{const r=await request(u);r.result.symbol='other';return r;}),/Invalid/);
 Date.now.mock.mockImplementation(()=>Date.UTC(2026,11,19,12));
 await assert.rejects(Chart.loadThree(2,()=>assert.fail('closed session')),/CLOSED/);
});
const signal=(i,rank='B',side='BULL')=>({type:'SIGNAL',side,rank,price:101,confirmedAt:base+i*minute,
  episodeConfirmedAt:base+i*minute,sourceTime:base+(i-3)*minute,withdrawalClose:98});
function events(list,minutes=3,settings={},now=base+12*minute){
 const source={m3:{available:true,events:list},frames:{m1:rows(12)},m1:[]};
 return Signals.signals({candles:rows(4,minutes),minutes,source,prefs:Signals.preferences(settings),now});
}
test('M3 horizontal placement is the close, y anchor uses only completed bars, and no future endings leak',()=>{
 const e=signal(3),end={...e,confirmedAt:base+6*minute,type:'INVALIDATED'};
 const [m]=events([e,end,signal(9)],3,{},e.confirmedAt);
 assert.equal(m.time*1000,e.confirmedAt);
 assert.equal(m.anchor,99);assert.doesNotMatch(m.observations[0],/撤回 12/);
 const [after]=events([e,end]);
 assert.match(after.observations[0],/撤回 12-16 21:06/);
 assert.equal(events([signal(12)])[0].time*1000,base+12*minute);
 assert.equal(events([signal(15)]).length,0);
 const r=Details.describe({markers:[m],intervalMinutes:3,candles:rows(1,3),analysisAt:e.confirmedAt}).records[0];
 assert.equal(r.closeAt,e.confirmedAt);assert.match(r.meaning,/再計算/);
});
test('a shared larger candle never conflates A and B, nor BULL and BEAR',()=>{
 const list=[signal(3),signal(6,'A'),signal(9),signal(12,'B','BEAR')];
 const m=events(list,15);
 assert.equal(m.length,3);assert(m.some(x=>x.text==='M3 BULL B ×2'));
 assert(m.some(x=>x.text==='M3 BULL A'));assert(m.some(x=>x.text==='M3 BEAR B'));
 assert.equal(events(list,15,{rank:'A'}).length,1);
 assert.equal(events(list,15,{m3:false}).length,0);
});
test('M1 countertrend display and P/EXIT controls only filter display copies',()=>{
 const m1=[{...signal(3),sourceTime:base+2*minute,counterReaction:true}];
 const get=(minutes,counter)=>Signals.signals({candles:rows(6,minutes),minutes,source:{m1},prefs:Signals.preferences({counter}),now:base+8*minute});
 assert.equal(get(1,false).length,0);assert.equal(get(1,true)[0].shape,'triangle');assert.equal(get(3,true).length,0);
 const baseMarks=[{time:1,text:'P 押し目条件'},{time:2,text:'買 EXIT注意'},{time:3,text:'BOS'}],copy=structuredClone(baseMarks);
 assert.deepEqual(Signals.markers(baseMarks,[],Signals.preferences()).map(m=>m.shape),['pill','circle']);
 assert.equal(Signals.markers(baseMarks,[],Signals.preferences({pe:false})).length,0);
 assert.deepEqual(baseMarks,copy);
});
test('daily VWAP stays split at UTC midnight with no artificial joining segment',()=>{
 const st=app.slice(app.indexOf('  function renderChartVwap('),app.indexOf('  function renderChart()'));
 const values=[],control={value:'day',querySelector:()=>({})};
 const fn=vm.runInNewContext(st+';renderChartVwap',{$:()=>control,state:{vwapSeries:[0,1].map(i=>({setData:data=>values[i]=data,applyOptions(){}}))},
  lineData:(bars,vs)=>bars.map((b,i)=>({time:b.time/1000,value:vs[i]}))});
 const t=Date.UTC(2026,11,17);
 fn({candles:[{time:t-180000},{time:t},{time:t+180000}],series:{dayVwap:[30,25,27]},intervalMinutes:3});
 assert.deepEqual(structuredClone(values).map(v=>v.map(b=>b.value)),[[25,27],[30]]);
});
