const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {load,state,row}=require('../mt5/tests/load-turn.cjs'),Core=require('../strategy-core.js');
const clone=x=>structuredClone(x);
function bars(n=1100,seconds=60){return Array.from({length:n},(_,i)=>{const price=4000+Math.sin(i*.071)*9+Math.cos(i*.019)*16;return {time:1700000100+i*seconds,open:price-.2,high:price+1,low:price-1,close:price,tick_volume:100,real_volume:0,spread:10};});}
function replay(b){return Core.analyzeTimeframe(b.map(x=>({...x,time:x.time*1000,volume:x.tick_volume})),1,(b.at(-1).time+60)*1000+1);}
test('shipped incremental MQL matches the frozen bulk oracle including pivots, smoothing, votes and cooldown',()=>{
 const c=load(),b=bars(2200),expected=replay(b),s=state(),r=row();let flips=0,bootstrap=0;
 b.forEach((bar,i)=>{const before=s.direction;assert(c.MATurnStep(s,bar,r));const e=expected.flow.history[i];assert.equal(r.direction,e.direction,'held '+i);assert.equal(r.structure,e.structure,'structure '+i);assert.equal(r.switched,e.switched&&before!==0,'switch '+i);assert.equal(r.bootstrap,e.switched&&before===0,'bootstrap '+i);if(i>=143){assert(Math.abs(r.e144-expected.flow.lines[144][i])<1e-9);assert(Math.abs(r.atr-expected.series.atr14[i])<1e-9);assert(Math.abs(r.adx-expected.series.dmi.adx[i])<1e-9);}flips+=r.switched;bootstrap+=r.bootstrap;});assert(flips>=8);assert.equal(bootstrap,1);
});
test('rolling display history and checkpoint restart preserve old signals and the full recurrence beyond the audit-tail limit',()=>{
 const feed=bars(3300),c=load();c.feed=feed.slice(0,1000);c.InitTurn();c.RefreshTurn();assert(c.turnUsable,c.turnStatus);const first=clone(c.turnRows);
 for(const n of [1079,2100,3300]){c.feed=feed.slice(0,n);c.RefreshTurn();assert(c.turnUsable,c.turnStatus);assert.equal(c.turnState.first,feed[0].time);}
 assert.equal(c.turnRows.length,2048);assert.equal(c.turnState.count,3300);assert.equal(c.turnRows[0].bar.time,feed[1252].time);
 const expected=replay(feed).flow.history;for(const r of c.turnRows)assert.equal(r.direction,expected[(r.bar.time-feed[0].time)/60].direction);
 c.FileClose(c.turnLease);const restarted=load({files:c.files,locks:c.locks});restarted.feed=feed;restarted.InitTurn();restarted.RefreshTurn();assert(restarted.turnUsable,restarted.turnStatus);assert.deepEqual(clone(restarted.turnState),clone(c.turnState));assert.deepEqual(clone(restarted.turnRows),clone(c.turnRows));assert.equal(first[999].bar.time,feed[999].time);
});
test('live first-render stamps are immutable, hide/show does not change signal and startup reconstruction stays unknown',()=>{
 const c=load(),b=bars(1500);c.feed=b.slice(0,1000);c.InitTurn();c.RefreshTurn();c.PaintTurnLabels();assert(c.turnRows.every(r=>!r.observedServer));
 c.feed=b;c.RefreshTurn();const i=c.turnRows.findIndex(r=>r.switched&&r.bar.time+60>c.turnRenderBaseline);assert(i>=0);c.showSignals=false;c.RememberTurn(i);assert.equal(c.turnRows[i].observedServer,0);c.showSignals=true;c.RememberTurn(i);const original=clone(c.turnRows[i]);assert(original.observedServer>0);assert(original.displayBar>=original.bar.time+60);c.SaveTurn();c.RememberTurn(i);assert.deepEqual(clone(c.turnRows[i]),original);
 c.FileClose(c.turnLease);const restart=load({files:c.files,locks:c.locks});restart.feed=b;restart.InitTurn();restart.RefreshTurn();assert.deepEqual(clone(restart.turnRows[i]),original);const j=JSON.parse(restart.TurnJson());assert.equal(j.frame,'M1');const record=j.records.find(r=>r.sourceBarServerTime===original.bar.time);assert.equal(record.firstRenderServerTime,original.observedServer);assert.equal(record.confirmedServerTime,original.bar.time+60);
});
test('broker OHLC changes hold new calculation without rewriting old records, including after restart',()=>{
 const c=load(),b=bars(1100);c.feed=b.slice(0,1000);c.InitTurn();c.RefreshTurn();const first=clone(c.turnRows),stateBefore=clone(c.turnState);c.feed=clone(b);c.feed[900].close+=.01;c.RefreshTurn();assert(!c.turnUsable);assert.equal(c.turnFault,1);assert.deepEqual(clone(c.turnRows),first);assert.deepEqual(clone(c.turnState),stateBefore);assert.equal(c.turnFaultTime,b[900].time);
 c.FileClose(c.turnLease);const restart=load({files:c.files,locks:c.locks});restart.feed=b;restart.InitTurn();restart.RefreshTurn();assert(!restart.turnUsable);assert.equal(restart.turnFault,1);assert.deepEqual(clone(restart.turnRows),first);
});
test('missing, inserted and out-of-order history cannot silently reseed or advance; repaired gap can resume',()=>{
 for(const kind of ['missing','inserted','gap','too-long']){
  const c=load(),b=bars(10000);c.feed=b.slice(0,1000);c.InitTurn();c.RefreshTurn();const old=clone(c.turnState);
  c.feed=kind==='missing'?b.slice(0,1000).filter((_,i)=>i!==900):kind==='inserted'?[...b.slice(0,901),{...b[900],time:b[900].time+30},...b.slice(901,1100)]:kind==='gap'?[...b.slice(0,1000),...b.slice(1001,1100)]:b;
  c.RefreshTurn();assert(!c.turnUsable,kind);assert.deepEqual(clone(c.turnState),old,kind);if(kind==='gap'){c.feed=b.slice(0,1100);c.RefreshTurn();assert(c.turnUsable,c.turnStatus);}
 }
 const c=load(),s=state(),r=row(),b=bars(2);assert(c.MATurnStep(s,b[0],r));const original=clone(s);for(const bad of [b[0],{...b[1],close:NaN},{...b[1],low:0}]){assert(!c.MATurnStep(s,bad,r));assert.deepEqual(clone(s),original);}
});
test('atomic checkpoint checksum, writer lease, scope isolation and failed writes fail closed and preserve original bytes',()=>{
 const c=load(),b=bars();c.feed=b.slice(0,1000);c.InitTurn();c.RefreshTurn();const file=c.turnFile,bytes=Buffer.from(c.files.get(file));
 const duplicate=load({files:c.files,locks:c.locks});duplicate.feed=c.feed;duplicate.InitTurn();duplicate.RefreshTurn();assert(!duplicate.turnUsable);assert.equal(duplicate.turnLease,-1);
 for(const config of [{symbol:'USDJPY'},{seconds:300}]){const isolated=load({files:c.files,locks:c.locks,...config});isolated.feed=bars(1000,config.seconds||60);isolated.InitTurn();isolated.RefreshTurn();assert(isolated.turnUsable,isolated.turnStatus);assert.notEqual(isolated.turnFile,file);}
 c.saveFailure=true;c.feed=b;c.RefreshTurn();assert(!c.turnUsable);assert.deepEqual(c.files.get(file),bytes);c.saveFailure=false;c.RefreshTurn();assert(c.turnUsable,c.turnStatus);
 c.FileClose(c.turnLease);const valid=Buffer.from(c.files.get(file));for(const bad of [valid.subarray(0,100),Buffer.concat([valid,Buffer.from('extra')]),Buffer.alloc(1048577),Buffer.from(valid)]){if(bad.length===valid.length)bad[200]^=1;const files=new Map([[file,bad]]),restart=load({files});restart.feed=b;restart.InitTurn();restart.RefreshTurn();assert(!restart.turnUsable);assert(!restart.turnStoreOK);assert.deepEqual(files.get(file),bad);}
});
function conflict(){
 const c=load({seconds:300}),b=bars(2400,300);
 c.feed=b.slice(0,1000);c.InitTurn();c.RefreshTurn();
 c.feed=clone(b.slice(0,1050));c.feed[900].close+=.1;c.RefreshTurn();
 assert.equal(c.turnFault,1);assert.equal(JSON.parse(c.TurnJson()).direction,null);
 return {c,b,root:c.turnFile,original:Buffer.from(c.files.get(c.turnFile))};
}
test('an archived M5 conflict forks only after two clean post-checkpoint reads, without fake live switches',()=>{
 const {c,b,root,original}=conflict();
 c.feed=b.slice(0,1143);c.RefreshTurn();c.RefreshTurn();assert(!c.turnUsable);assert.equal(c.turnCandidate.length,0);
 c.feed=b.slice(0,1300);c.RefreshTurn();assert(!c.turnUsable);
 c.feed[1100].close+=.12;c.RefreshTurn();assert(!c.turnUsable,'revised replacement must wait');
 c.feed[1100].tick_volume++;c.RefreshTurn();assert(c.turnUsable,c.turnStatus);
 assert.equal(c.turnState.first,b[1000].time);assert.equal(c.turnState.count,300);
 const next=c.turnFile;assert.notEqual(next,root);assert.deepEqual(c.files.get(root),original);
 const duplicate=load({files:c.files,locks:c.locks,seconds:300});duplicate.InitTurn();assert.equal(duplicate.turnLease,-1);
 c.PaintTurnLabels();const result=JSON.parse(c.TurnJson());
 assert.equal(result.generation,1);assert.equal(result.parentFaultBarServerTime,b[900].time);
 assert.equal(result.parentLastBarServerTime,b[999].time);assert.equal(result.faultBarServerTime,0);
 assert.equal(result.attachmentBaselineServerTime,b[1299].time+300);
 assert(result.records.length>0&&result.records.every(x=>x.firstRenderServerTime===null));
 c.FileClose(c.turnLease);
 const r=load({files:c.files,locks:c.locks,seconds:300});r.feed=b.slice(0,1400);r.InitTurn();r.RefreshTurn();
 assert(r.turnUsable,r.turnStatus);assert.equal(r.turnFile,next);assert.equal(r.turnState.count,400);
 assert.deepEqual(c.files.get(root),original);
 r.feed[1370].close+=.02;r.RefreshTurn();assert(!r.turnUsable);
 const archived=Buffer.from(c.files.get(next));r.feed=b.slice(0,1600);r.RefreshTurn();r.RefreshTurn();
 assert.equal(r.turnGeneration,2);assert(r.turnUsable);assert.deepEqual(c.files.get(next),archived);assert.deepEqual(c.files.get(root),original);
});
test('old M5 fault beyond the pending-bar cap recovers from a fresh full window and refuses corrupted child',()=>{
 const {c,root,original}=conflict();c.FileClose(c.turnLease);
 const run=load({files:c.files,locks:c.locks,seconds:300});run.feed=bars(10500,300);run.InitTurn();
 run.RefreshTurn();assert(!run.turnUsable);run.RefreshTurn();assert(run.turnUsable,run.turnStatus);
 assert.equal(run.turnState.count,1000);assert.equal(run.turnState.first,run.feed[9500].time);
 assert.deepEqual(c.files.get(root),original);run.FileClose(run.turnLease);
 const damaged=c.files.get(run.turnFile);damaged[350]^=1;
 const r=load({files:c.files,locks:c.locks,seconds:300});r.feed=run.feed;r.InitTurn();r.RefreshTurn();r.RefreshTurn();
 assert(!r.turnStoreOK);assert(!r.turnUsable);assert.deepEqual(c.files.get(root),original);
 assert.equal(c.files.get(run.turnFile),damaged);
});
test('partial, disconnected, moving, gapped or unwritable histories never replace the archived stream',()=>{
 const {c,b,root,original}=conflict();
 c.feed=b.slice(-999);c.RefreshTurn();c.RefreshTurn();assert(!c.turnCandidate.length);
 c.feed=b.filter((_,i)=>i!==2280);c.RefreshTurn();c.RefreshTurn();assert(!c.turnCandidate.length);
 c.feed=b.slice(0,2000);c.RefreshTurn();c.synced=false;c.RefreshTurn();assert(!c.turnCandidate.length);
 c.synced=true;c.RefreshTurn();c.connected=false;c.RefreshTurn();assert(!c.turnCandidate.length);
 c.connected=true;c.RefreshTurn();c.feed=b;c.RefreshTurn();assert(!c.turnUsable);
 c.saveFailure=true;c.RefreshTurn();assert(!c.turnUsable);assert.equal(c.turnFile,root);assert.deepEqual(c.files.get(root),original);
 c.saveFailure=false;c.RefreshTurn();c.RefreshTurn();assert(c.turnUsable,c.turnStatus);
 assert.deepEqual(c.files.get(root),original);
});
test('integration renders and exports the stable stream, with canonical P/EXIT and compact UI preserved',()=>{
 const main=fs.readFileSync(path.join(__dirname,'../mt5/home/MultiAnalyzerGoldHome.mq5'),'utf8');assert(!main.includes('if(r.switched)'));assert.match(main,/FillTurnPlots\(total,time\)/);assert.match(main,/PaintTurnLabels\(\)/);assert(main.includes('"保持方向 上 (表示足)"'));assert(main.includes('\\"heldDirection\\":'));assert.match(main,/MATurnSelfTest\(\)/);assert.match(main,/InitTurn\(\)/);assert.match(main,/SaveTurn\(\);if\(turnLease/);
});
