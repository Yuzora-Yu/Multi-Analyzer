'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Controller=require('../early-alert-controller.js');
const now=1800000000000,metadata={retCode:0,result:{category:'linear',list:[{symbol:'XAUUSDT',status:'Trading',priceFilter:{tickSize:'0.01'}}]}};
function frame(seconds){return Array.from({length:180},(_,i)=>({time:Math.floor((now-seconds*180000)/60000)*60000+i*seconds*1000,open:100,high:100.4,low:99.6,close:100,volume:100}));}
function harness(options={}){let calls=[],stored=null,writes=0;const c=Controller.create({now:()=>now,allowed:()=>true,
 fetchKlines:async key=>{calls.push(key);return frame(({'1m':60,'5m':300,'1h':3600,'15m':900,'4h':14400})[key]);},
 fetchJson:async url=>{calls.push(url);return structuredClone(metadata);},read:()=>stored,write:v=>{stored=v;writes++;},...options});return {c,calls,stored:()=>stored,writes:()=>writes};}
test('point comes from the exact live contract metadata, never display digits or another instrument',()=>{
 assert.equal(Controller.pointFrom(metadata),.01);
 for(const change of [r=>r.retCode=1,r=>r.result.category='spot',r=>r.result.list[0].symbol='BTCUSDT',r=>r.result.list[0].status='PreLaunch',r=>r.result.list[0].priceFilter.tickSize='0']){
  const bad=structuredClone(metadata);change(bad);assert.throws(()=>Controller.pointFrom(bad),/EARLY_INSTRUMENT_SPEC_UNAVAILABLE/);
 }
});
test('live load reuses supplied M1/M5/H1 and adds no timer or delivery',async()=>{
 const h=harness();await h.c.load({m1:frame(60),m5:frame(300),h1:frame(3600),m15:frame(900),h4:frame(14400)});assert.deepEqual(h.calls,[Controller.META_URL]);
 assert(h.c.inspect().result.ready);assert.equal(h.c.inspect().result.sourceKey,'BYBIT:XAUUSDT:linear');assert.equal(h.writes(),1);
 h.c.evaluate();assert.equal(h.writes(),1);assert.equal(Object.keys(h.stored().receipts).length,0);
 const source=fs.readFileSync('early-alert-controller.js','utf8');assert(!/\b(?:setInterval|setTimeout|Notification|sendMail|WebSocket)\s*\(/.test(source));
});
test('archive, CSV, other market and closure make zero market requests',async()=>{
 for(const input of [{archived:true},{offline:true},{asset:'btc'}]){const h=harness();await h.c.load(input);assert.equal(h.calls.length,0);assert.equal(h.c.inspect().result,null);}
 const h=harness({allowed:()=>false});await h.c.load();assert.equal(h.calls.length,0);assert.equal(h.c.inspect().error,'MARKET_CLOSED');
});
test('a result from a previous page generation cannot replace the current one',async()=>{
 let complete;const pending=new Promise(r=>{complete=r;}),h=harness({fetchJson:()=>pending});const loading=h.c.load();h.c.reset();complete(metadata);await loading;
 assert.equal(h.c.inspect().point,null);assert.equal(h.c.inspect().result,null);
});
test('closure during a request discards the returned data and stops new WebSocket observations',async()=>{
 let open=true;const h=harness({allowed:()=>open,fetchJson:async()=>{open=false;return metadata;}});await h.c.load();assert.equal(h.c.inspect().error,'MARKET_CLOSED');assert.equal(h.c.inspect().result,null);
 assert.equal(h.c.ingest({topic:'kline.1.XAUUSDT',data:[{interval:'1',start:now}]}),false);
});
test('socket routing verifies symbol/interval and ignores unconfirmed future recognition candles',async()=>{
 const h=harness();await h.c.load();const before=h.c.inspect().result.events;
 const k={interval:'1',start:now,open:'100',high:'150',low:'99',close:'149',volume:'1000',confirm:false};
 assert(h.c.ingest({topic:'kline.1.XAUUSDT',data:[k]}));assert.deepEqual(h.c.inspect().result.events,before);
 assert.equal(h.c.ingest({topic:'kline.1.BTCUSDT',data:[k]}),false);assert.equal(h.c.ingest({topic:'kline.5.XAUUSDT',data:[k]}),false);
 assert.equal(h.c.ingest({topic:'kline.1.XAUUSDT',data:[{...k,low:'200'}]}),false);
});
test('unknown stored formats are preserved by blocking new writes while price reconstruction remains available',async()=>{
 let writes=0;const h=harness({read:()=>({version:'unknown'}),write:()=>{writes++;}});await h.c.load();assert(h.c.inspect().result.ready);assert(h.c.inspect().recordWarning);assert.equal(writes,0);
});
test('reused canonical frame arrays remain untouched by the additional socket topics',async()=>{
 const h=harness(),m1=frame(60),m5=frame(300),h1=frame(3600),original=structuredClone({m1,m5,h1});await h.c.load({m1,m5,h1});
 assert(h.c.ingest({topic:'kline.60.XAUUSDT',data:[{interval:'60',start:now,open:'100',high:'101',low:'99',close:'100.5',volume:'500',confirm:false}]}));
 assert.deepEqual({m1,m5,h1},original);
});
test('existing refresh opportunities retry a failed initial fetch and coalesce concurrent requests',async()=>{
 let failing=true,calls=0,release;const h=harness({fetchJson:async()=>{calls++;if(failing)throw Error('SYNTHETIC_FETCH_FAILURE');if(release)await release.promise;return metadata;}});
 await h.c.load();assert.equal(h.c.inspect().error,'EARLY_DATA_UNAVAILABLE');h.c.evaluate();assert.equal(h.c.inspect().error,'EARLY_DATA_UNAVAILABLE');failing=false;
 let resolve;release={promise:new Promise(r=>{resolve=r;})};const a=h.c.refresh(),b=h.c.refresh();resolve();await Promise.all([a,b]);
 assert.equal(calls,2);assert(h.c.inspect().result.ready);
});
test('the existing refresh callback fetches newly closed minutes without resetting the observation baseline',async()=>{
 let time=now;const calls=[],h=harness({now:()=>time,fetchKlines:async key=>{calls.push(key);const rows=frame(({'1m':60,'5m':300,'1h':3600,'15m':900,'4h':14400})[key]);
  if(key==='1m'&&time>now)rows.push({time:now,open:100,high:101,low:99,close:100.5,volume:100});return rows;}});
 await h.c.load();const baseline=h.c.inspect().observation.baseline;calls.length=0;time+=60000;await h.c.refresh();
 assert.deepEqual(calls,['1m']);assert.equal(h.c.inspect().result.sourceClosedAt,time);assert.equal(h.c.inspect().observation.baseline,baseline);
});
test('metadata expiry is refreshed through the existing callback and delayed responses cannot overwrite newer socket data',async()=>{
 let time=now,metadataCalls=0,release;const h=harness({now:()=>time,fetchJson:async()=>{metadataCalls++;return metadata;},fetchKlines:async key=>{
  const rows=frame(({'1m':60,'5m':300,'1h':3600,'15m':900,'4h':14400})[key]);if(release&&key==='1m')await release.promise;return rows;}});
 await h.c.load();time+=6*3600000;let resolve;release={promise:new Promise(r=>{resolve=r;})};const pending=h.c.refresh();
 h.c.ingest({topic:'kline.1.XAUUSDT',data:[{interval:'1',start:time-60000,open:'100',high:'102',low:'99',close:'101',volume:'150',confirm:true}]});
 resolve();await pending;assert.equal(metadataCalls,2);assert.equal(h.c.inspect().pointObservedAt,time);assert.equal(h.c.inspect().result.sourceClosedAt,time);
});
test('archive mode disables the refresh callback as well as its initial fetch and socket input',async()=>{
 const h=harness();await h.c.load({archived:true});await h.c.refresh();assert.equal(h.calls.length,0);
 assert.equal(h.c.ingest({topic:'kline.1.XAUUSDT',data:[{interval:'1',start:now}]}),false);
});
test('REST data cannot overwrite a newer socket revision of the same closed minute',async()=>{
 let time=now,release;const h=harness({now:()=>time,fetchKlines:async key=>{const rows=frame(({'1m':60,'5m':300,'1h':3600,'15m':900,'4h':14400})[key]);
  if(key==='1m'&&time>now){rows.push({time:now,open:100,high:100.4,low:99.6,close:100,volume:100});await release.promise;}return rows;}});
 await h.c.load();time+=60001;let resolve;release={promise:new Promise(r=>{resolve=r;})};const pending=h.c.refresh();
 h.c.ingest({topic:'kline.1.XAUUSDT',data:[{interval:'1',start:now,open:'100',high:'101.2',low:'99.9',close:'101.1',volume:'140',confirm:true}]});
 assert.equal(h.c.inspect().result.latest.initialPrice,101.1);resolve();await pending;assert.equal(h.c.inspect().result.latest.initialPrice,101.1);
});
test('page loads the engine before its controller and separates added topics from the canonical selected timeframe',()=>{
 const app=fs.readFileSync('app.js','utf8'),html=fs.readFileSync('index.html','utf8');assert(html.indexOf('early-alert-core.js')<html.indexOf('early-alert-controller.js'));
 assert(html.includes('id="earlyContext"'));assert(app.includes("'1','5','15','60','240'"));assert(app.includes('earlyPanel?.ingest(payload)'));
 assert(app.includes("if(String(k.interval)!==(currentTf().minutes===1440?'D':String(currentTf().minutes)))return;"));
 const socket=app.slice(app.indexOf('ws.onmessage = event =>'),app.indexOf('ws.onerror ='));
 assert(socket.indexOf('state.feedAt = Date.now()')>socket.indexOf('if(String(k.interval)!=='));
 assert(app.includes("archived:INITIAL_PARAMS.has('snapshot'),offline:state.offlineCsv"));
});
