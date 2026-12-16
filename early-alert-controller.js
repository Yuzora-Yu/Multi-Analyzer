/* Uses the existing page lifecycle/socket. No timer, mail or push is added. */
(function(root,factory){const node=typeof module==='object'&&module.exports,api=factory(node?require('./early-alert-view.js'):root.MultiAnalyzerEarlyView,node?require('./market-feed.js'):root.MultiAnalyzerFeed);
 if(node)module.exports=api;else root.MultiAnalyzerEarlyController=api;})(globalThis,function(View,Feed){
 'use strict';
 const SOURCE='BYBIT:XAUUSDT:linear',STORAGE_KEY='multiAnalyzerEarly.v2.BYBIT.XAUUSDT',MAX_RECEIPTS=512,
  META_URL='https://api.bybit.com/v5/market/instruments-info?category=linear&symbol=XAUUSDT';
 function pointFrom(raw){const list=raw?.result?.list,match=Array.isArray(list)?list.filter(x=>x.symbol==='XAUUSDT'):[],point=Number(match[0]?.priceFilter?.tickSize);
  if(raw?.retCode!==0||raw.result.category!=='linear'||match.length!==1||match[0].status!=='Trading'||!(point>0&&Number.isFinite(point)))throw Error('EARLY_INSTRUMENT_SPEC_UNAVAILABLE');return point;}
 function create({fetchKlines,fetchJson,read=()=>null,write=()=>{},now=()=>Date.now(),allowed=t=>Feed.collectionPolicy('gold',t).allowed}){
  let generation=0,mode='IDLE',frames={m1:[],m5:[],h1:[],m15:[],h4:[]},point=null,pointObservedAt=0,result=null,error=null,recordWarning=null,observed=null,storageBlocked=false,inFlight=null,socketRevision=0,
   receivedRevisions={m1:new Map(),m5:new Map(),h1:new Map(),m15:new Map(),h4:new Map()},confirmed={m1:new Map(),m5:new Map(),h1:new Map(),m15:new Map(),h4:new Map()},sessionStartedAt=0,
   inputRevisions=[],revisionCapacityBlocked=false,confirmationPending=false,finalityWarning=null;
  try{const saved=read();if(saved){if(saved.version!==View.VERSION||saved.sourceKey!==SOURCE||!Number.isSafeInteger(saved.baseline)||saved.baseline<=0||saved.baseline>now()||!saved.receipts||typeof saved.receipts!=='object'||Array.isArray(saved.receipts)||Object.keys(saved.receipts).length>MAX_RECEIPTS||
     (saved.reconstructionConflicts&&(!saved.reconstructionConflicts||typeof saved.reconstructionConflicts!=='object'||Array.isArray(saved.reconstructionConflicts)))||
     (saved.inputRevisions!==undefined&&(!Array.isArray(saved.inputRevisions)||saved.inputRevisions.length>MAX_RECEIPTS)))throw Error('EARLY_STORED_OBSERVATION_UNSUPPORTED');observed=JSON.parse(JSON.stringify(saved));inputRevisions=JSON.parse(JSON.stringify(saved.inputRevisions||[]));revisionCapacityBlocked=inputRevisions.length>=MAX_RECEIPTS;}}
  catch{storageBlocked=true;recordWarning='観測記録を読み込めないため、新しい初回観測の記録は保留しています。';}
  let chartRevision=0;
  const copy=list=>list.map(b=>({...b})),seconds={m1:60,m5:300,h1:3600,m15:900,h4:14400};
  const values=b=>Object.fromEntries(['time','open','high','low','close','volume'].map(k=>[k,b[k]])),same=(a,b)=>JSON.stringify(values(a))===JSON.stringify(values(b));
  function revision(key,old,incoming,kind){if(same(old,incoming))return;
   const next={frame:key,time:old.time,kind,incomingFinality:kind==='WS'?(incoming.confirmed===true?'WS_CONFIRM_TRUE':'WS_UNCONFIRMED'):'REST_UNKNOWN',original:values(old),incoming:values(incoming),originalRetained:true};
   if(inputRevisions.some(v=>v.frame===key&&v.time===old.time&&v.kind===kind&&JSON.stringify(v.incoming)===JSON.stringify(next.incoming)))return;
   if(inputRevisions.length>=MAX_RECEIPTS){revisionCapacityBlocked=true;return;}inputRevisions.push({...next,firstDetectedAt:now()});revisionCapacityBlocked=inputRevisions.length>=MAX_RECEIPTS;
  }
  function cutoff(list,step,time){return list.filter(b=>b.confirmed!==false&&b.time+step*1000<=time).at(-1)?.time+step*1000||0;}
  function merged(base,current,key,startedRevision){const map=new Map(copy(base).map(b=>{const proof=confirmed[key].get(b.time);if(proof){revision(key,proof.bar,b,'REST');return [b.time,{...proof.bar}];}return [b.time,b];}));
   for(const b of current)if(!map.has(b.time)||confirmed[key].has(b.time)||(receivedRevisions[key].get(b.time)||0)>startedRevision)map.set(b.time,{...b});
   return [...map.values()].sort((a,b)=>a.time-b.time).slice(-1000);}
  function reset(){generation++;mode='IDLE';inFlight=null;socketRevision=0;receivedRevisions={m1:new Map(),m5:new Map(),h1:new Map(),m15:new Map(),h4:new Map()};confirmed={m1:new Map(),m5:new Map(),h1:new Map(),m15:new Map(),h4:new Map()};sessionStartedAt=now();confirmationPending=false;frames={m1:[],m5:[],h1:[],m15:[],h4:[]};point=null;result=null;error=null;}
  function finality(e){const m1=confirmed.m1.get(e.sourceTime);if(!m1||m1.bar.close!==e.price)return null;const parents={};
   for(const key of ['m5','h1','m15','h4']){const step=seconds[key]*1000,list=frames[key].filter(b=>b.confirmed!==false&&b.time+step<=e.confirmedAt);
    if(list.length<(key==='m15'||key==='h4'?60:144)){parents[key]={kind:'PARENT_HISTORY_UNAVAILABLE'};continue;}
    const last=list.at(-1),closed=last.time+step,expected=Math.floor(e.confirmedAt/step)*step;if(closed!==expected)return null;
    const proof=confirmed[key].get(last.time);if(proof)parents[key]={kind:'WS_CONFIRM_TRUE',sourceTime:last.time,receivedAt:proof.receivedAt};
    else if(closed<=sessionStartedAt)parents[key]={kind:'PRE_SESSION_REST_HISTORY',sourceTime:last.time,providerFinalityUnknown:true};else return null;
   }return {policy:'ws-source-confirm-v1',m1:{sourceTime:e.sourceTime,receivedAt:m1.receivedAt,close:m1.bar.close},parents};
  }
  async function load({asset='gold',archived=false,offline=false,m1=[],m5=[],h1=[],m15=[],h4=[]}={}){
   reset();const token=generation;mode=asset!=='gold'?'UNSUPPORTED':archived?'ARCHIVED':offline?'OFFLINE':'LIVE';
   if(asset!=='gold'||mode!=='LIVE'||!allowed(now())){error=mode==='ARCHIVED'?'ARCHIVE_HAS_NO_M1_INPUT':mode==='OFFLINE'?'OFFLINE_HAS_NO_M1_INPUT':'MARKET_CLOSED';return;}
   const pending={token,promise:Promise.all([m1.length>=144?m1:fetchKlines('1m',1000),m5.length>=144?m5:fetchKlines('5m',1000),h1.length>=144?h1:fetchKlines('1h',1000),fetchJson(META_URL),m15.length>=60?m15:fetchKlines('15m',1000).then(v=>Array.isArray(v)?v:[]).catch(()=>[]),h4.length>=60?h4:fetchKlines('4h',1000).then(v=>Array.isArray(v)?v:[]).catch(()=>[])])};inFlight=pending;
   try{const loaded=await pending.promise;
    if(token!==generation)return;if(!allowed(now())){reset();error='MARKET_CLOSED';return;}
    point=pointFrom(loaded[3]);pointObservedAt=now();frames={m1:merged(loaded[0],frames.m1,'m1',0),m5:merged(loaded[1],frames.m5,'m5',0),h1:merged(loaded[2],frames.h1,'h1',0),m15:merged(loaded[4],frames.m15,'m15',0),h4:merged(loaded[5],frames.h4,'h4',0)};evaluate();
   }catch{if(token===generation){point=null;error='EARLY_DATA_UNAVAILABLE';}}
   finally{if(inFlight===pending)inFlight=null;}
  }
  async function refresh(){
   if(mode!=='LIVE')return;
   if(!allowed(now())){evaluate();return;}
   if(inFlight?.token===generation){await inFlight.promise.catch(()=>{});return;}
   const token=generation,time=now(),startedRevision=socketRevision,requests=[];
   for(const key of Object.keys(seconds))if((key==='m1'||key==='m5'||key==='h1'||frames[key].length>=60)&&cutoff(frames[key],seconds[key],time)<Math.floor(time/(seconds[key]*1000))*seconds[key]*1000)
    requests.push({key,promise:fetchKlines(({m1:'1m',m5:'5m',h1:'1h',m15:'15m',h4:'4h'})[key],1000)});
   if(!point||time-pointObservedAt>=6*3600000)requests.push({key:'point',promise:fetchJson(META_URL)});
   if(!requests.length){evaluate();return;}
   const pending={token,promise:Promise.all(requests.map(async r=>({key:r.key,value:await r.promise})))};inFlight=pending;
   try{const values=await pending.promise;if(token!==generation)return;if(!allowed(now())){reset();error='MARKET_CLOSED';return;}
    chartRevision++;
    for(const {key,value}of values){if(key==='point'){point=pointFrom(value);pointObservedAt=now();}
     else frames[key]=merged(value,frames[key],key,startedRevision);}evaluate();
   }catch{if(token===generation){result=null;error='EARLY_DATA_UNAVAILABLE';}}
   finally{if(inFlight===pending)inFlight=null;}
  }
  function evaluate(){
   if(mode!=='LIVE'||!allowed(now())){result=null;error=mode==='LIVE'?'MARKET_CLOSED':mode==='ARCHIVED'?'ARCHIVE_HAS_NO_M1_INPUT':'OFFLINE_HAS_NO_M1_INPUT';return null;}
   if(!point||now()-pointObservedAt>6*3600000){result=null;if(error!=='EARLY_DATA_UNAVAILABLE')error='EARLY_INSTRUMENT_SPEC_UNAVAILABLE';return null;}
   try{result=View.compute({...frames,point,now:now(),sourceKey:SOURCE,volumeBasis:'EXCHANGE_VOLUME',
     trackingFinality:{sessionStartedAt,m1:confirmed.m1}});error=null;
    if(result.ready&&!storageBlocked){try{const proofs=new Map(result.events.map(e=>[e.id,finality(e)]).filter(([,p])=>p)),eligibleIds=new Set(revisionCapacityBlocked?[]:proofs.keys()),
      next=View.observe(observed,result,now(),{eligibleIds});
      for(const [id,r]of Object.entries(next.receipts))if(!observed?.receipts[id])r.providerFinality=proofs.get(id);
      if(inputRevisions.length)next.inputRevisions=JSON.parse(JSON.stringify(inputRevisions));
      confirmationPending=result.events.some(e=>e.confirmedAt>(observed?.baseline??now())&&now()-e.confirmedAt<=90000&&!next.receipts[e.id]&&!proofs.has(e.id));
      if(Object.keys(next.receipts).length>MAX_RECEIPTS)throw Error('EARLY_OBSERVATION_CAPACITY');
      if(JSON.stringify(next)!==JSON.stringify(observed))write(next);observed=next;
      const conflicts=Object.values(next.reconstructionConflicts||{}).filter(v=>v.firstMaterialDifference||v.numericRoundingOnly!==true).length;
      recordWarning=conflicts?'過去の再計算との差異 '+conflicts+'件。元の初回観測を保持し、新しい観測は継続しています。':null;
      finalityWarning=revisionCapacityBlocked?'確定足の差異記録が上限のため、新しい初回観測は保留しています。':inputRevisions.length?'確定受信後の足の差異 '+inputRevisions.length+'件。最初の確定配信の足を保持しています。':null;
     }catch{recordWarning='初回観測の保存・再計算の照合を保留。元の観測記録は保持しています。';}}
   }catch{result=null;error='EARLY_CALCULATION_UNAVAILABLE';}return result;
  }
  function ingest(payload){
   if(mode!=='LIVE'||!allowed(now()))return false;
   const match=/^kline\.(1|5|15|60|240)\.XAUUSDT$/.exec(payload?.topic||''),k=payload?.data?.[0];if(!match||!k||String(k.interval)!==match[1])return false;
   const b={time:Number(k.start),open:Number(k.open),high:Number(k.high),low:Number(k.low),close:Number(k.close),volume:Number(k.volume),confirmed:k.confirm===true};
   if(!Number.isSafeInteger(b.time)||b.time%60000!==0||![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.low<=0||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||b.volume<0)return false;
   const key=({'1':'m1','5':'m5','60':'h1','15':'m15','240':'h4'})[match[1]],list=frames[key],i=list.findIndex(v=>v.time===b.time);
   if(b.time%(seconds[key]*1000)!==0)return false;
   const first=confirmed[key].get(b.time);if(first){revision(key,first.bar,b,'WS');evaluate();return true;}
   if(b.confirmed){chartRevision++;confirmed[key].set(b.time,{bar:{...b},receivedAt:now()});}
   receivedRevisions[key].set(b.time,++socketRevision);
   if(i>=0)list[i]=b;else{list.push(b);list.sort((a,b)=>a.time-b.time);}if(list.length>1000)list.splice(0,list.length-1000);
   const kept=new Set(list.map(b=>b.time));for(const t of receivedRevisions[key].keys())if(!kept.has(t))receivedRevisions[key].delete(t);
   for(const t of confirmed[key].keys())if(!kept.has(t))confirmed[key].delete(t);
   evaluate();return true;
  }
  function inspect(){return {sourceKey:SOURCE,mode,result,error,recordWarning,point,pointObservedAt,observation:observed,confirmationPending,finalityWarning,providerConfirmedCounts:Object.fromEntries(Object.entries(confirmed).map(([k,v])=>[k,v.size]))};}
  // Give the chart a separate, read-only snapshot of the closed bars used by
  // the observation panel. A late REST result must not replace a WS close.
  function chartInput(){
   const time=now();
   if(mode!=='LIVE'||!allowed(time)||!result?.ready||!point||error||time-result.sourceClosedAt>90000)return null;
   const closed={};
   for(const key of Object.keys(seconds)){
    const step=seconds[key]*1000;
    closed[key]=frames[key].filter(b=>b.confirmed!==false&&b.time+step<=time)
     .map(b=>({...b}));
   }
   return {frames:closed,point,now:time};
  }
  function chartKey(){
   if(mode!=='LIVE'||!result?.ready||error||!point)return null;
   const time=now();
   return [generation,chartRevision,point,result.sourceClosedAt,...Object.keys(seconds).map(key=>
    cutoff(frames[key],seconds[key],time))].join('/');
  }
  return Object.freeze({load,refresh,reset,evaluate,ingest,inspect,chartInput,chartKey});
 }
 return Object.freeze({SOURCE,STORAGE_KEY,MAX_RECEIPTS,META_URL,pointFrom,create});
});
