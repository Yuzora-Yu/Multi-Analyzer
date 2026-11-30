/* Closed-M1 observations, separate from canonical P/EXIT and mail adoption. */
(function(root,factory){const node=typeof module==='object'&&module.exports,api=factory(node?require('./early-alert-core.js'):root.MultiAnalyzerEarly,node?require('./strategy-core.js'):root.MultiAnalyzerCore);
 if(node)module.exports=api;else root.MultiAnalyzerEarlyView=api;})(globalThis,function(Early,Core){
 'use strict';
 const VERSION='early-observation-view-v2',KINDS=Object.freeze({1:'SIGNAL',2:'LEGACY_UPGRADE',3:'INVALIDATED',4:'OPPOSITE',5:'EXPIRED',6:'GAPPED',7:'DIRECTIONAL_EXIT'}),
  keys=['source','closed','episode','side','grade','type','reason','price','boundary','reference','atrBefore','bodyATR','closePosition','volumeRatio','spaceR','sweep','structureBreak','m5Aligned','h1Aligned','cloudContext','cloudChanged','zoneContext','zoneFormed','zoneSeconds','zoneLow','zoneHigh','opposingZone','localSpaceR'];
 function checked(list,seconds,now,basis){
  if(!Array.isArray(list))throw Error('EARLY_FRAME_REQUIRED');const result=[];let last=0;
  for(const b of list){if(!Number.isSafeInteger(b.time)||b.time<=0||b.time<=last||b.time%60000!==0)throw Error('EARLY_BAR_ORDER');last=b.time;
   if(![b.open,b.high,b.low,b.close].every(Number.isFinite)||b.low<=0||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close))throw Error('EARLY_BAR_OHLC');
   if(b.confirmed===false||b.time+seconds*1000>now)continue;
   const volume=basis==='BROKER_TICK_ACTIVITY'?b.tickVolume:b.volume,spread=b.spreadPoints;
   result.push({time:b.time/1000,open:b.open,high:b.high,low:b.low,close:b.close,
    tick_volume:Number.isFinite(volume)&&volume>0?volume:0,real_volume:0,spread:Number.isSafeInteger(spread)&&spread>0?spread:0});
  }return result;
 }
 function rows(c){
  const close=c.map(b=>b.close),e5=Core.ema(close,5),e13=Core.ema(close,13),e21=Core.ema(close,21),e144=Core.ema(close,144),atr=Core.atr(c,14);let sum=0,zero=0;
  return c.map((b,i)=>{if(i){sum+=c[i-1].tick_volume;if(!c[i-1].tick_volume)zero++;}if(i>21){sum-=c[i-22].tick_volume;if(!c[i-22].tick_volume)zero--;}
   return {ready:i>=143&&atr[i]>0,e5:e5[i]??Early.empty,e13:e13[i]??Early.empty,e21:e21[i]??Early.empty,atr:atr[i]||0,ribbon:i>=143?(e5[i]>e144[i]?1:e5[i]<e144[i]?-1:0):0,exitLong:i>=143&&c[i-2].close>=e13[i-2]&&c[i-1].close<e13[i-1]&&b.close<e13[i],exitShort:i>=143&&c[i-2].close<=e13[i-2]&&c[i-1].close>e13[i-1]&&b.close>e13[i],
    volumeRatio:i>=21&&zero===0&&b.tick_volume>0&&sum>0?b.tick_volume/(sum/21):-1};});
 }
 function eventId(e){return `${e.episode}:${e.closed}:${e.side}:${e.type}`;}
 function boundaryAfterInitial(e,c){
  const start=c.findIndex(b=>b.time===e.source),deadline=e.closed+3600;
  if(start<0)return null;
  let through=e.closed;
  for(let i=start+1;i<c.length&&through<deadline;i++){
   const b=c[i];
   if(b.time!==through)return {status:'M1_GAP',through:through*1000};
   through=b.time+60;
   if(e.side*(b.close-e.boundary)<0)return {status:'BROKEN',through:through*1000,price:b.close};
  }
  return {status:'HELD',through:through*1000,windowComplete:through===deadline};
 }
 // Track independent A/S decisions, including further decisions before and after EXIT.
 function directionalExit(side,c,r,i){
  if(i<2||!r[i]?.ready)return false;
  return side>0
   ?c[i-2].close>=r[i-2].e13&&c[i-1].close<r[i-1].e13&&c[i].close<r[i].e13
   :c[i-2].close<=r[i-2].e13&&c[i-1].close>r[i-1].e13&&c[i].close>r[i].e13;
 }
 function waveTracking(events,c,r){
  let index=0,lastEnd=null;const active=[];
  const end=(offer,reason,closed,bar,known)=>{lastEnd={offer,reason,confirmedAt:known?closed*1000:null,checkedThrough:closed*1000,close:known?bar.close:null};};
  for(const [i,bar] of c.entries()){
   const closed=bar.time+60,gap=i>0&&bar.time!==c[i-1].time+60,known=!gap&&r[i]?.ready&&bar.tick_volume>0;
   for(let j=active.length-1;j>=0;j--){const e=active[j],exit=known&&directionalExit(e.side,c,r,i),breach=known&&e.side*(bar.close-e.boundary)<0;
    if(!known||exit||breach||closed-e.closed>3600){end(e,!known?(gap?'M1_GAP':'M1_UNAVAILABLE'):exit&&breach?'EXIT_AND_BOUNDARY':exit?'DIRECTIONAL_EXIT':breach?'ORIGINAL_BOUNDARY':'EXPIRED',known?closed:c[Math.max(0,i-1)].time+60,bar,known);active.splice(j,1);}
   }
   while(index<events.length&&events[index].closed<=closed){const e=events[index++];
    if(e.type>=3){for(let j=active.length-1;j>=0;j--)if(active[j].episode===e.episode&&active[j].side===e.side){end(active[j],({3:'ORIGINAL_BOUNDARY',4:'OPPOSITE',5:'EXPIRED',6:'M1_GAP',7:'DIRECTIONAL_EXIT'})[e.type],closed,bar,known);active.splice(j,1);}continue;}
    if(e.type!==1||e.grade<2||!known||e.closed!==closed||e.source!==bar.time||e.episode!==closed||e.side*(bar.close-e.boundary)<=0||directionalExit(e.side,c,r,i))continue;
    active.push(e);
   }
  }return {active:active.at(-1)??null,lastEnd};
 }
 function activeWave(events,c,r){
  return waveTracking(events,c,r).active;
 }
 function witnessedWithdrawal(result,observation,e){
  const receipt=e&&observation?.receipts?.[e.id],saved=receipt?.event;
  const proof=receipt?.providerFinality;
  if(!result?.ready||result.status!=='CURRENT_RECONSTRUCTION'||!e||!saved||
     proof?.policy!=='ws-source-confirm-v1'||!Number.isSafeInteger(receipt.firstObservedAt)||receipt.firstObservedAt<e.confirmedAt||
     proof.m1?.sourceTime!==e.sourceTime||proof.m1?.close!==e.price||
     saved.sourceKey!==result.sourceKey||saved.id!==e.id||saved.sideName!==e.sideName||saved.rank!==e.rank||
     saved.price!==e.price||saved.boundary!==e.boundary||saved.confirmedAt!==e.confirmedAt||
     !['BULL','BEAR'].includes(e.sideName)||!['A','S'].includes(e.rank)||!(e.boundary>0)||!Number.isFinite(e.boundary))return null;
  return receipt;
 }
 function withdrawalLine(result,observation){
  const e=result?.activeWithdrawal;
  if(!witnessedWithdrawal(result,observation,e))return null;
  const bull=e.sideName==='BULL',title='Web '+e.sideName+' '+e.rank+' 撤退';
  return {id:e.id,price:e.boundary,title,chartTitle:title+'・M1終値で'+(bull?'下抜け':'上抜け'),
   operator:bull?'未満':'超',color:bull?'#43d49d':'#ff7785'};
 }
 function firstExitAfterAS(as,c,r){
  const base={reconstructed:true,firstObservedAt:null,realDelivery:false};
  if(!as)return {...base,status:'AS_NOT_REACHED'};
  const i=c.findIndex(b=>b.time===as.source);
  if(i<2||c[i].close!==as.price||!r[i]?.ready)return {...base,status:'AS_SOURCE_UNAVAILABLE'};
  for(let j=i+1;j<c.length;j++){
   if(c[j].time!==c[j-1].time+60)return {...base,status:'M1_GAP',checkedThrough:(c[j-1].time+60)*1000};
   if(!r[j]?.ready)return {...base,status:'FLOW_UNAVAILABLE'};
   // The existing closed-M1 EMA13 exit rule; INITIAL/OPPOSITE are separate events.
   const hit=directionalExit(as.side,c,r,j);
   if(hit)return {...base,status:'FOUND',asId:as.id,asConfirmedAt:as.confirmedAt,sourceTime:c[j].time*1000,confirmedAt:(c[j].time+60)*1000,price:c[j].close};
  }return {...base,status:'NOT_YET',checkedThrough:(c.at(-1).time+60)*1000};
 }
 function compute({m1,m5,h1,m15=[],h4=[],point,now=Date.now(),volumeBasis,sourceKey,archived=false,offline=false,trackingFinality=null}){
  if(!Early||!Core)throw Error('EARLY_ENGINE_UNAVAILABLE');
  const base={version:VERSION,formula:Early.VERSION,sourceKey,volumeBasis,generatedAt:now,notificationAdopted:false,realDelivery:false,events:[],episodes:[],ready:false};
  if(!['BROKER_TICK_ACTIVITY','EXCHANGE_VOLUME'].includes(volumeBasis))return {...base,status:'VOLUME_BASIS_REQUIRED'};
  if(!(typeof sourceKey==='string'&&sourceKey.length>0))return {...base,status:'SOURCE_REQUIRED'};
  if(!(Number.isFinite(point)&&point>0))return {...base,status:'POINT_REQUIRED'};
  if(!(Number.isSafeInteger(now)&&now>0))throw Error('EARLY_CLOCK_REQUIRED');
  const c=checked(m1,60,now,volumeBasis),a=checked(m5,300,now,volumeBasis),h=checked(h1,3600,now,volumeBasis),q=checked(m15,900,now,volumeBasis),f=checked(h4,14400,now,volumeBasis);
  if(c.length<144)return {...base,status:'M1_HISTORY_INSUFFICIENT',m1Bars:c.length};
  const cutoff=(c.at(-1).time+60)*1000;
  if(!archived&&!offline&&now-cutoff>90000)return {...base,status:'M1_STALE',sourceClosedAt:cutoff};
  const tracking=trackingFinality&&!archived&&!offline?c.filter(bar=>
   (bar.time+60)*1000<=trackingFinality.sessionStartedAt||trackingFinality.m1.has(bar.time*1000)):c;
  const sourceRows=rows(c),native=Early.analyze(c,sourceRows,Early.contexts(a,rows(a),300),Early.contexts(h,rows(h),3600),point,Early.zones([[c,60,'M1'],[a,300,'M5'],[q,900,'M15'],[h,3600,'H1'],[f,14400,'H4']])),
   events=native.map(e=>({...Object.fromEntries(keys.map(k=>[k,e[k]])),id:eventId(e),kind:KINDS[e.type],sideName:e.side>0?'BULL':'BEAR',rank:['C','B','A','S'][e.grade],
    inputPoint:point,formulaVersion:Early.VERSION,formulaSources:Early.SOURCE_HASHES,
    sourceTime:e.source*1000,confirmedAt:e.closed*1000,episodeTime:e.episode*1000,rawBoundary:e.boundary,sourceKey,volumeBasis,
    reconstructed:true,firstObservedAt:null,realDelivery:false})),episodes=[];
  const trackingSources=tracking.length===c.length?null:new Set(tracking.map(bar=>bar.time));
  const trackingRows=trackingSources?rows(tracking):sourceRows;
  const lastTracked=tracking.at(-1);
  const trackingClosedAt=lastTracked?(lastTracked.time+60)*1000:0;
  const trackedProof=lastTracked&&!archived&&!offline?trackingFinality?.m1.get(lastTracked.time*1000):null;
  const trackingConfirmedClose=trackedProof?.bar?.close===lastTracked?.close&&trackedProof?.bar?.confirmed===true?
   {confirmedAt:trackingClosedAt,price:lastTracked.close}:null;
  for(const e of events){if(e.type!==1)continue;const later=events.filter(v=>v.episode===e.episode&&v.side===e.side&&v.closed>=e.closed),
   end=later.find(v=>v.type>=3&&(!trackingSources||trackingSources.has(v.source))),lastUpgrade=later.filter(v=>v.type===2).at(-1);
   const firstAS=later.find(v=>(v.type===1||v.type===2)&&v.grade>=2)??null;
   episodes.push({id:`${sourceKey}:${e.episode}:${e.side}`,side:e.sideName,initialRank:e.rank,initialPrice:e.price,confirmedAt:e.confirmedAt,boundary:e.boundary,
    firstAS,firstExit:firstExitAfterAS(firstAS,tracking,trackingRows),boundaryPath:boundaryAfterInitial(e,tracking),
    latestRank:lastUpgrade?.rank??e.rank,latestUpgrade:lastUpgrade??null,ending:end??null,active:!end,sourceKey,volumeBasis,reconstructed:true,firstObservedAt:null});
  }
  const {active,lastEnd}=waveTracking(events,tracking,trackingRows);
  return {...base,status:archived?'ARCHIVED_RECONSTRUCTION':offline?'OFFLINE_RECONSTRUCTION':'CURRENT_RECONSTRUCTION',ready:true,sourceClosedAt:cutoff,trackingClosedAt,m1Bars:c.length,
   m5Bars:a.length,h1Bars:h.length,m15Bars:q.length,h4Bars:f.length,m15Available:q.length>=60,h4Available:f.length>=60,m5Available:a.length>=144,h1Available:h.length>=144,events,episodes,latest:episodes.at(-1)??null,
   activeWithdrawal:active,lastWithdrawalEnd:lastEnd,trackingConfirmedClose,
   limitations:'Same formula is not equal signals across XM and Bybit. Rank is not a probability. Historical reconstruction is not actual observation or notification.'};
 }
 function observe(previous,result,now,{eligibleIds=null}={}){
  if(!result.ready||result.status!=='CURRENT_RECONSTRUCTION')return previous;
  if(!Number.isSafeInteger(now)||now<result.generatedAt)throw Error('EARLY_OBSERVATION_CLOCK');
  const state=previous?JSON.parse(JSON.stringify(previous)):{version:VERSION,sourceKey:result.sourceKey,baseline:now,receipts:{},reconstructionConflicts:{}};
  if(state.version!==VERSION||state.sourceKey!==result.sourceKey)throw Error('EARLY_OBSERVATION_SOURCE_CHANGED');
  if(!state.reconstructionConflicts)state.reconstructionConflicts={};
  for(const e of result.events){const old=state.receipts[e.id];if(old){
    if(JSON.stringify(old.event)!==JSON.stringify(e)){
      const changedFields=Object.keys(e).filter(k=>JSON.stringify(old.event[k])!==JSON.stringify(e[k])),
       numericRoundingOnly=changedFields.every(k=>['atrBefore','bodyATR','volumeRatio','spaceR'].includes(k)&&Number.isFinite(old.event[k])&&Number.isFinite(e[k])&&
        Math.abs(old.event[k]-e[k])<=64*Number.EPSILON*Math.max(1,Math.abs(old.event[k]),Math.abs(e[k])));
      if(!state.reconstructionConflicts[e.id])state.reconstructionConflicts[e.id]={
        firstDetectedAt:now,originalFirstObservedAt:old.firstObservedAt,recalculatedEvent:JSON.parse(JSON.stringify(e)),changedFields,numericRoundingOnly,originalPreserved:true};
      const conflict=state.reconstructionConflicts[e.id];
      if(!numericRoundingOnly&&!conflict.firstMaterialDifference)conflict.firstMaterialDifference={detectedAt:now,changedFields,recalculatedEvent:JSON.parse(JSON.stringify(e))};
    }
    continue;
   }
   if((eligibleIds&&!eligibleIds.has(e.id))||e.confirmedAt<=state.baseline||e.confirmedAt>now||now-e.confirmedAt>90000)continue;
   state.receipts[e.id]={event:JSON.parse(JSON.stringify(e)),firstObservedAt:now,notificationSent:false};
  }return state;
 }
 function trackingLabel(e){
  if(e.boundaryPath?.status==='M1_GAP'&&(e.active||e.ending?.kind==='GAPPED'))return 'M1空白のため追跡を保留';
  if(e.active)return '初動を追跡中';
  return ({INVALIDATED:'元境界の通過で追跡終了',OPPOSITE:'反対初動で追跡終了',EXPIRED:'期限で追跡終了',GAPPED:'M1空白で追跡終了',DIRECTIONAL_EXIT:'方向別M1 EXITで追跡終了'})[e.ending?.kind]||'初動の追跡終了';
 }
 function episodeForOffer(result,offer){
  if(!offer||offer.sourceKey!==result.sourceKey)return null;
  return (result.episodes||[]).find(e=>e.confirmedAt===offer.episodeTime&&e.side===offer.sideName&&e.boundary===offer.boundary&&
   e.firstAS?.id===offer.id&&e.firstAS?.rank===offer.rank&&e.firstAS?.price===offer.price&&e.firstAS?.confirmedAt===offer.confirmedAt)??null;
 }
 function activeEpisode(result){
  const offer=result.activeWithdrawal,episode=episodeForOffer(result,offer);
  if(!episode)return null;
  return {...episode,active:true,ending:null,latestRank:offer.rank,latestUpgrade:offer.type===2?offer:null};
 }
  function offerLevels(offer){
   if(!offer||!['A','S'].includes(offer.rank)||![1,-1].includes(offer.side)||
      ![offer.price,offer.boundary].every(v=>Number.isFinite(v)&&v>0))return null;
   const {side,price,boundary,spaceR,inputPoint}=offer;
   const risk=side*(price-boundary);
   if(!(risk>0))return null;
   let pivot=null;
   if(Number.isFinite(spaceR)&&spaceR>0&&Number.isFinite(inputPoint)&&inputPoint>0){
    const ticks=Math.round((price+side*risk*spaceR)/inputPoint);
    const level=ticks*inputPoint, distance=side*(level-price);
    if(Number.isSafeInteger(ticks)&&level>0&&distance>=inputPoint/2)pivot={level,distance,ratio:distance/risk};
   }
   return {risk,pivot};
  }
 function label(result){
  if(!result?.ready)return ({POINT_REQUIRED:'最小価格刻みの確認待ち',M1_HISTORY_INSUFFICIENT:'M1の確定履歴が不足しています',M1_STALE:'M1の更新停止・初動判定を保留',SOURCE_REQUIRED:'価格提供元の確認待ち',VOLUME_BASIS_REQUIRED:'出来高の種類を確認待ち'})[result?.status]||'M1・M5・H1の取得待ち';
  const active=activeEpisode(result),e=active??result.latest;
  if(!active&&result.status==='CURRENT_RECONSTRUCTION')return e?'A/S待機 / 最新の候補 '+e.side+' '+e.latestRank+'（再構築）':'A/S待機';
  if(!e)return '確定M1に新しい初動はありません';
  return `${e.side} ${e.latestRank}（再構築） / ${trackingLabel(e)} / 初回 ${e.initialRank} ${e.initialPrice} / 否定境界 ${e.boundary}`;
 }
 function html(result,observation,{formatPrice=v=>String(v),warning=null,confirmationPending=false,finalityWarning=null}={}){
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
   at=t=>Number.isSafeInteger(t)&&t>0?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(t)+' JST':'―',
   price=v=>esc(formatPrice(v)),head='<h3>M1初動 BULL / BEAR</h3>';
  if(!result?.ready)return head+'<p>'+esc(label(result))+'</p>';
  const withdrawal=withdrawalLine(result,observation),active=activeEpisode(result),e=active??result.latest;
  const lastEnd=result.activeWithdrawal?null:result.lastWithdrawalEnd;
  const endedReceipt=lastEnd&&witnessedWithdrawal(result,observation,lastEnd.offer);
  const endedLabel=endedReceipt?({
   DIRECTIONAL_EXIT:'方向別M1 EXIT',ORIGINAL_BOUNDARY:'M1終値が元の撤退ラインを通過',
   EXIT_AND_BOUNDARY:'方向別M1 EXITと元の撤退条件が同じ足で成立',
   OPPOSITE:'反対サイン',EXPIRED:'60分経過',M1_GAP:'確定M1に空白',M1_UNAVAILABLE:'確定M1の追跡条件を確認できず',
  })[lastEnd.reason]:null;
  const endedStatus=endedLabel?(lastEnd.confirmedAt?
   endedLabel+' '+at(lastEnd.confirmedAt)+' / 確定終値 '+formatPrice(lastEnd.close):
   endedLabel+' / 確認済み '+at(lastEnd.checkedThrough)+' まで'):null;
  const endedNote=endedStatus?'<p class="early-observation"><strong>直前のWeb '+esc(endedReceipt.event.sideName+' '+endedReceipt.event.rank)+
   (lastEnd.confirmedAt?' 追跡終了':' 追跡保留')+'</strong><br>'+esc(endedStatus)+
    ' / 元の撤退ライン '+price(endedReceipt.event.boundary)+'</p>':'';
  const trackingNote=result.trackingClosedAt<result.sourceClosedAt
   ?'<p class="early-warning">新しいM1の確定配信待ち。撤退・EXITの追跡は確認済みの足まで。</p>':'';
   const levelsText=offer=>{
    const levels=offerLevels(offer);
    if(!levels)return '';
    const p=levels.pivot;
    return '判定時の値幅（費用前） 撤退まで '+price(levels.risk)+
     (p?' / M5以上の帯・ピボットの最寄り障害 '+price(p.level)+'（'+price(p.distance)+' / '+esc(p.ratio.toFixed(2))+'R）':
      ' / M5以上の障害 未確認');
   };
   const decisionText=(offer,observed)=>{
    if(!offer||!['A','S'].includes(offer.rank))return '';
    const status=v=>v===true?'一致':v===false?'一致未確認':'未記録';
    const trigger=({1:'EMA13奪回＋直前3本突破',2:'8本レンジ突破＋変位',3:'雲転換後の順方向確認',4:'既存の帯からの反応＋直前足突破'})[offer.reason]||'未記録';
    const triggerText='発生条件 '+trigger+' / 判定ごとにB・A・Sを評価'+
     (offer.zoneContext?' / 帯 '+offer.zoneSeconds/60+'分足 '+formatPrice(offer.zoneLow)+'〜'+formatPrice(offer.zoneHigh):'')+
     (offer.opposingZone?' / 反対帯内':'');
    return ['方向条件（'+(observed?'Web観測':'再構築')+'） M5 '+status(offer.m5Aligned)+' / H1 '+status(offer.h1Aligned),
     levelsText(offer),triggerText].filter(Boolean).join('<br>');
   };
  const receipts=Object.values(observation?.receipts||{}).filter(r=>r?.event?.sourceKey===result.sourceKey),
   boundaryText=p=>p?.status==='BROKEN'?'M1終値が通過 '+at(p.through)+' / '+formatPrice(p.price):
    p?.status==='HELD'?at(p.through)+' までM1終値は未通過'+(p.windowComplete?'（初動から60分）':''):
    p?.status==='M1_GAP'?at(p.through)+' までM1終値は未通過・以降は足の空白で不明':'照合できるM1経過なし',
   exitText=x=>x?.status==='FOUND'?'再構築 '+at(x.confirmedAt)+' / '+formatPrice(x.price):({AS_NOT_REACHED:'B/C判定・対象なし',NOT_YET:'まだ出ていません',M1_GAP:'M1空白のため未確認',AS_SOURCE_UNAVAILABLE:'A/S時点の履歴不足',FLOW_UNAVAILABLE:'M1計算不足'})[x?.status]||'未確認',
   firstByEpisode=new Map();
  const asReceipts=receipts.filter(({event})=>(event.type===1||event.type===2)&&['A','S'].includes(event.rank));
  for(const r of asReceipts.sort((a,b)=>a.event.confirmedAt-b.event.confirmedAt||a.firstObservedAt-b.firstObservedAt)){
   const key=`${r.event.episodeTime}:${r.event.sideName}`;
   if(!firstByEpisode.has(key))firstByEpisode.set(key,r);
  }
  const latestAS=[...firstByEpisode.values()].at(-1);
  let observedHtml='';
  if(latestAS){
   const a=latestAS.event,storedEpisode=episodeForOffer(result,a);
   const matched=storedEpisode&&active?.firstAS.id===a.id?active:storedEpisode;
   const savedDecision=decisionText(a,true);
   const sameAsActive=withdrawal?.id===a.id;
   const observationTitle=sameAsActive?'<strong>このA/Sの観測・追跡</strong>':
    '<strong>Webで観測した直近のA/S判定 '+esc(a.sideName+' '+a.rank)+'</strong> '+price(a.price)+' / '+esc(at(a.confirmedAt));
   observedHtml='<p class="early-observation">'+observationTitle+
    '<br>初回観測 '+esc(at(latestAS.firstObservedAt))+(sameAsActive?'':' / 元の否定境界 '+price(a.boundary))+
    ((!e||withdrawal?.id!==a.id)&&savedDecision?'<br>'+savedDecision:'')+
    (matched?'<br>追跡（再構築） '+esc(endedStatus&&lastEnd.offer.id===a.id?(lastEnd.confirmedAt?'終了':'保留'):
      trackingLabel(matched)+(matched.ending?.confirmedAt?' '+at(matched.ending.confirmedAt):''))+
      '<br>元境界（再構築） '+esc(boundaryText(matched.boundaryPath))+'<br>最初の対応M1 EXIT '+esc(exitText(matched.firstExit)):
      '<br>同じ発報と元境界の再構築を照合できないため、追跡・元境界の経過・EXITは未確認')+'</p>';
  }
  const waiting=!active&&result.status==='CURRENT_RECONSTRUCTION';
  if(!e)return head+endedNote+trackingNote+'<p>'+esc(waiting?'A/S待機':'確定M1に新しい初動はありません。')+'</p>'+observedHtml;
  const raw=result.latest;
  const otherCandidate=active&&raw&&(raw.confirmedAt!==e.confirmedAt||raw.side!==e.side)
   ?'<p class="early-observation">最新の候補 '+esc(raw.side+' '+raw.latestRank)+'（再構築） '+esc(at(raw.confirmedAt))+'</p>':'';
  const receipt=receipts.find(r=>r.event.type===1&&r.event.episodeTime===e.confirmedAt&&r.event.sideName===e.side),
   original=receipt?.event,rank=original?.rank??e.initialRank,initialPrice=original?.price??e.initialPrice,
   boundary=active?e.boundary:original?.boundary??e.boundary,
   status=trackingLabel(e)+(e.ending?.confirmedAt?' '+at(e.ending.confirmedAt):''),
   upgrade=e.latestUpgrade,lag=upgrade?(upgrade.confirmedAt-e.confirmedAt)/60000:null,x=e.firstExit,
   previous=(result.episodes||[]).filter(v=>v.firstAS).slice(-3).reverse(),
   conflicts=Object.entries(observation?.reconstructionConflicts||{}).filter(([,v])=>v.firstMaterialDifference||v.numericRoundingOnly!==true),
   names={grade:'ランク番号',rank:'ランク',price:'価格',boundary:'元境界',atrBefore:'ATR',bodyATR:'実体/ATR',volumeRatio:'活動量比',spaceR:'余地/R',sweep:'掃い条件',structureBreak:'構造条件',m5Aligned:'M5方向一致',h1Aligned:'H1方向一致',reference:'参照水準'},
   conflictHtml=conflicts.length?'<details class="early-history" data-early-detail="conflicts"><summary>再計算差異の根拠（'+conflicts.length+'件）</summary>'+conflicts.map(([id,v])=>{
    const old=observation.receipts?.[id],diff=v.firstMaterialDifference??v,changed=diff.recalculatedEvent??v.recalculatedEvent,
     fields=(diff.changedFields||[]).filter(k=>k!=='grade'||!(diff.changedFields||[]).includes('rank'));
    return '<p>'+esc(at(old?.event.confirmedAt))+' / 差異確認 '+esc(at(diff.detectedAt??v.firstDetectedAt))+'<br>'+fields.map(k=>esc((names[k]||k)+': '+String(old?.event[k])+' → '+String(changed?.[k]))).join('<br>')+'</p>';
   }).join('')+'<small>元の初回観測は変更しません。表示中の再構築と実観測を区別してください。</small></details>':'';
  const signal=waiting
   ?'<div class="early-signal"><strong>A/S待機</strong><span>最新の候補 '+esc(e.side+' '+e.latestRank)+'（再構築）</span></div>'
   :'<div class="early-signal early-side-'+(e.side==='BULL'?'bull':'bear')+'"><strong>'+esc(e.side+' '+e.latestRank)+'（再構築）</strong><span>'+esc(status)+'</span></div>';
   const activeOffer=active?.firstAS;
   const savedActive=activeOffer&&receipts.find(r=>r.event.id===activeOffer.id)?.event;
   const observedActive=withdrawal?observation.receipts[withdrawal.id].event:null;
   const activeDecision=observedActive?decisionText(observedActive,true):
    activeOffer?.id!==latestAS?.event.id?decisionText(savedActive??activeOffer,Boolean(savedActive)):'';
   let trackedDistance='';
   const close=result.trackingConfirmedClose;
   if(observedActive&&close?.confirmedAt===result.trackingClosedAt&&close?.confirmedAt>=observedActive.confirmedAt&&
      Number.isFinite(close.price)&&close.price>0){
    const distance=(observedActive.sideName==='BULL'?1:-1)*(close.price-withdrawal.price);
    if(distance>=0)trackedDistance='追跡中の確定M1 '+esc(at(close.confirmedAt))+' / 終値 '+price(close.price)+
     (distance===0?' / 撤退線と同値':' / 撤退線まで '+price(distance));
   }
   const withdrawalLines=observedActive?[
    '<strong>'+esc(withdrawal.title)+'</strong> M1終値が '+price(withdrawal.price)+esc(withdrawal.operator),
    'このA/Sの確定 '+price(observedActive.price)+' / '+esc(at(observedActive.confirmedAt)),
    trackedDistance,
    activeDecision,
   ]:[activeDecision];
   const withdrawalNote=withdrawalLines.some(Boolean)?
    '<p class="early-withdrawal-note">'+withdrawalLines.filter(Boolean).join('<br>')+'</p>':'';
   return head+withdrawalNote+endedNote+trackingNote+signal+
   '<dl class="early-fields"><div><dt>初回 '+esc(rank)+'</dt><dd>'+price(initialPrice)+'</dd></div><div><dt>元の否定境界</dt><dd>'+price(boundary)+'</dd></div></dl>'+
   '<p>元境界（再構築） '+esc(boundaryText(boundary===e.boundary?e.boundaryPath:null))+'</p>'+
   '<p>初動確定 '+esc(at(original?.confirmedAt??e.confirmedAt))+'</p>'+
   '<p>各サインは独立判定。初報・続報とも同じB・A・S基準です。</p>'+
   '<p class="early-observation">'+esc(receipt?'初回観測 '+at(receipt.firstObservedAt)+'・元記録を保持'+(receipt.providerFinality?.policy==='ws-source-confirm-v1'?'（確定配信を受信）':'（確定配信の証拠なし）'):confirmationPending?'確定配信待ち・初回観測は未記録':'初回観測は未記録・過去足から再構築')+'</p>'+
   '<p class="early-first-exit"><strong>A/S後の最初のM1 EXIT</strong><br>'+(e.firstAS?'最初の'+esc(e.firstAS.rank)+' '+esc(at(e.firstAS.confirmedAt))+'<br>':'')+esc(exitText(x))+'</p>'+
   otherCandidate+observedHtml+(previous.length?'<details class="early-history" data-early-detail="history"><summary>直近のA/Sと最初のEXIT（再構築）</summary>'+previous.map(v=>'<p>'+esc(v.side+' '+v.firstAS.rank)+' '+price(v.firstAS.price)+' / '+esc(at(v.firstAS.confirmedAt))+
    '<br>追跡 '+esc(trackingLabel(v)+(v.ending?.confirmedAt?' '+at(v.ending.confirmedAt):''))+'<br>元境界 '+price(v.boundary)+' / '+esc(boundaryText(v.boundaryPath))+'<br>最初の対応M1 EXIT '+esc(exitText(v.firstExit))+'</p>').join('')+'</details>':'')+
   '<small>追跡確認 '+esc(at(result.trackingClosedAt??result.sourceClosedAt))+'。Bybit元価格・取引量／XMのメール通知とは別。ランクは勝率ではありません。EXITは反転入場の指示ではありません。</small>'+
   (warning?'<p class="early-warning">'+esc(warning)+'</p>':'')+(finalityWarning?'<p class="early-warning">'+esc(finalityWarning)+'</p>':'')+conflictHtml;
 }
  return Object.freeze({VERSION,checked,rows,eventId,firstExitAfterAS,activeWave,waveTracking,withdrawalLine,offerLevels,compute,observe,label,html});
});
