/* Closed-M1 observations, separate from canonical P/EXIT and mail adoption. */
(function(root,factory){const node=typeof module==='object'&&module.exports,api=factory(node?require('./early-alert-core.js'):root.MultiAnalyzerEarly,node?require('./strategy-core.js'):root.MultiAnalyzerCore);
 if(node)module.exports=api;else root.MultiAnalyzerEarlyView=api;})(globalThis,function(Early,Core){
 'use strict';
 const VERSION='early-observation-view-v1',KINDS=Object.freeze({1:'INITIAL',2:'UPGRADE',3:'INVALIDATED',4:'OPPOSITE',5:'EXPIRED',6:'GAPPED'}),
  keys=['source','closed','episode','side','grade','type','reason','price','boundary','reference','atrBefore','bodyATR','closePosition','volumeRatio','spaceR','sweep','structureBreak','m5Aligned','h1Aligned'];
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
  const close=c.map(b=>b.close),e5=Core.ema(close,5),e13=Core.ema(close,13),e21=Core.ema(close,21),atr=Core.atr(c,14);let sum=0,zero=0;
  return c.map((b,i)=>{if(i){sum+=c[i-1].tick_volume;if(!c[i-1].tick_volume)zero++;}if(i>21){sum-=c[i-22].tick_volume;if(!c[i-22].tick_volume)zero--;}
   return {ready:i>=143&&atr[i]>0,e5:e5[i]??Early.empty,e13:e13[i]??Early.empty,e21:e21[i]??Early.empty,atr:atr[i]||0,
    volumeRatio:i>=21&&zero===0&&b.tick_volume>0&&sum>0?b.tick_volume/(sum/21):-1};});
 }
 function eventId(e){return `${e.episode}:${e.closed}:${e.side}:${e.type}`;}
 function firstExitAfterAS(as,c,r){
  const base={reconstructed:true,firstObservedAt:null,realDelivery:false};
  if(!as)return {...base,status:'AS_NOT_REACHED'};
  const i=c.findIndex(b=>b.time===as.source);
  if(i<2||c[i].close!==as.price||!r[i]?.ready)return {...base,status:'AS_SOURCE_UNAVAILABLE'};
  for(let j=i+1;j<c.length;j++){
   if(c[j].time!==c[j-1].time+60)return {...base,status:'M1_GAP',checkedThrough:(c[j-1].time+60)*1000};
   if(!r[j]?.ready)return {...base,status:'FLOW_UNAVAILABLE'};
   // The existing closed-M1 EMA13 exit rule; INITIAL/OPPOSITE are separate events.
   const hit=as.side>0?c[j-2].close>=r[j-2].e13&&c[j-1].close<r[j-1].e13&&c[j].close<r[j].e13:
    c[j-2].close<=r[j-2].e13&&c[j-1].close>r[j-1].e13&&c[j].close>r[j].e13;
   if(hit)return {...base,status:'FOUND',asId:as.id,asConfirmedAt:as.confirmedAt,sourceTime:c[j].time*1000,confirmedAt:(c[j].time+60)*1000,price:c[j].close};
  }return {...base,status:'NOT_YET',checkedThrough:(c.at(-1).time+60)*1000};
 }
 function compute({m1,m5,h1,point,now=Date.now(),volumeBasis,sourceKey,archived=false,offline=false}){
  if(!Early||!Core)throw Error('EARLY_ENGINE_UNAVAILABLE');
  const base={version:VERSION,formula:Early.VERSION,sourceKey,volumeBasis,generatedAt:now,notificationAdopted:false,realDelivery:false,events:[],episodes:[],ready:false};
  if(!['BROKER_TICK_ACTIVITY','EXCHANGE_VOLUME'].includes(volumeBasis))return {...base,status:'VOLUME_BASIS_REQUIRED'};
  if(!(typeof sourceKey==='string'&&sourceKey.length>0))return {...base,status:'SOURCE_REQUIRED'};
  if(!(Number.isFinite(point)&&point>0))return {...base,status:'POINT_REQUIRED'};
  if(!(Number.isSafeInteger(now)&&now>0))throw Error('EARLY_CLOCK_REQUIRED');
  const c=checked(m1,60,now,volumeBasis),a=checked(m5,300,now,volumeBasis),h=checked(h1,3600,now,volumeBasis);
  if(c.length<144)return {...base,status:'M1_HISTORY_INSUFFICIENT',m1Bars:c.length};
  const cutoff=(c.at(-1).time+60)*1000;
  if(!archived&&!offline&&now-cutoff>90000)return {...base,status:'M1_STALE',sourceClosedAt:cutoff};
  const sourceRows=rows(c),native=Early.analyze(c,sourceRows,Early.contexts(a,rows(a),300),Early.contexts(h,rows(h),3600),point),
   events=native.map(e=>({...Object.fromEntries(keys.map(k=>[k,e[k]])),id:eventId(e),kind:KINDS[e.type],sideName:e.side>0?'BULL':'BEAR',rank:['C','B','A','S'][e.grade],
    inputPoint:point,formulaVersion:Early.VERSION,formulaSources:Early.SOURCE_HASHES,
    sourceTime:e.source*1000,confirmedAt:e.closed*1000,episodeTime:e.episode*1000,rawBoundary:e.boundary,sourceKey,volumeBasis,
    reconstructed:true,firstObservedAt:null,realDelivery:false})),episodes=[];
  for(const e of events){if(e.type!==1)continue;const later=events.filter(v=>v.episode===e.episode&&v.side===e.side&&v.closed>=e.closed),end=later.find(v=>v.type>=3),lastUpgrade=later.filter(v=>v.type===2).at(-1);
   const firstAS=later.find(v=>(v.type===1||v.type===2)&&v.grade>=2)??null;
   episodes.push({id:`${sourceKey}:${e.episode}:${e.side}`,side:e.sideName,initialRank:e.rank,initialPrice:e.price,confirmedAt:e.confirmedAt,boundary:e.boundary,
    firstAS,firstExit:firstExitAfterAS(firstAS,c,sourceRows),
    latestRank:lastUpgrade?.rank??e.rank,latestUpgrade:lastUpgrade??null,ending:end??null,active:!end,sourceKey,volumeBasis,reconstructed:true,firstObservedAt:null});
  }
  return {...base,status:archived?'ARCHIVED_RECONSTRUCTION':offline?'OFFLINE_RECONSTRUCTION':'CURRENT_RECONSTRUCTION',ready:true,sourceClosedAt:cutoff,m1Bars:c.length,
   m5Bars:a.length,h1Bars:h.length,m5Available:a.length>=144,h1Available:h.length>=144,events,episodes,latest:episodes.at(-1)??null,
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
 function label(result){
  if(!result?.ready)return ({POINT_REQUIRED:'最小価格刻みの確認待ち',M1_HISTORY_INSUFFICIENT:'M1の確定履歴が不足しています',M1_STALE:'M1の更新停止・初動判定を保留',SOURCE_REQUIRED:'価格提供元の確認待ち',VOLUME_BASIS_REQUIRED:'出来高の種類を確認待ち'})[result?.status]||'M1・M5・H1の取得待ち';
  const e=result.latest;if(!e)return '確定M1に新しい初動はありません';
  return `${e.side} ${e.latestRank}${e.active?' 継続':' 終了'} / 初回 ${e.initialRank} ${e.initialPrice} / 否定境界 ${e.boundary}`;
 }
 function html(result,observation,{formatPrice=v=>String(v),warning=null,confirmationPending=false,finalityWarning=null}={}){
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
   at=t=>Number.isSafeInteger(t)&&t>0?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(t)+' JST':'―',
   price=v=>esc(formatPrice(v)),head='<h3>M1初動 BULL / BEAR</h3>';
  if(!result?.ready)return head+'<p>'+esc(label(result))+'</p>';
  const e=result.latest;if(!e)return head+'<p>確定M1に新しい初動はありません。</p>';
  const receipt=Object.values(observation?.receipts||{}).find(r=>r.event.type===1&&r.event.sourceKey===result.sourceKey&&r.event.episodeTime===e.confirmedAt&&r.event.sideName===e.side),
   original=receipt?.event,rank=original?.rank??e.initialRank,initialPrice=original?.price??e.initialPrice,boundary=original?.boundary??e.boundary,
   status=e.active?'有効（元境界基準）':({INVALIDATED:'元境界で否定',OPPOSITE:'反対サインで終了',EXPIRED:'期限で終了',GAPPED:'データ中断で終了'})[e.ending?.kind]||'終了',
   upgrade=e.latestUpgrade,lag=upgrade?(upgrade.confirmedAt-e.confirmedAt)/60000:null,x=e.firstExit,
   exitText=x=>x?.status==='FOUND'?'再構築 '+at(x.confirmedAt)+' / '+formatPrice(x.price):({AS_NOT_REACHED:'A/S未到達・対象なし',NOT_YET:'まだ出ていません',M1_GAP:'M1空白のため未確認',AS_SOURCE_UNAVAILABLE:'A/S時点の履歴不足',FLOW_UNAVAILABLE:'M1計算不足'})[x?.status]||'未確認',
   previous=(result.episodes||[]).filter(v=>v.firstAS).slice(-3).reverse(),
   conflicts=Object.entries(observation?.reconstructionConflicts||{}).filter(([,v])=>v.firstMaterialDifference||v.numericRoundingOnly!==true),
   names={grade:'ランク番号',rank:'ランク',price:'価格',boundary:'元境界',atrBefore:'ATR',bodyATR:'実体/ATR',volumeRatio:'活動量比',spaceR:'余地/R',sweep:'掃い条件',structureBreak:'構造条件',m5Aligned:'M5方向一致',h1Aligned:'H1方向一致',reference:'参照水準'},
   conflictHtml=conflicts.length?'<details class="early-history" data-early-detail="conflicts"><summary>再計算差異の根拠（'+conflicts.length+'件）</summary>'+conflicts.map(([id,v])=>{
    const old=observation.receipts?.[id],diff=v.firstMaterialDifference??v,changed=diff.recalculatedEvent??v.recalculatedEvent,
     fields=(diff.changedFields||[]).filter(k=>k!=='grade'||!(diff.changedFields||[]).includes('rank'));
    return '<p>'+esc(at(old?.event.confirmedAt))+' / 差異確認 '+esc(at(diff.detectedAt??v.firstDetectedAt))+'<br>'+fields.map(k=>esc((names[k]||k)+': '+String(old?.event[k])+' → '+String(changed?.[k]))).join('<br>')+'</p>';
   }).join('')+'<small>元の初回観測は変更しません。表示中の再構築と実観測を区別してください。</small></details>':'';
  return head+'<div class="early-signal early-side-'+(e.side==='BULL'?'bull':'bear')+'"><strong>'+esc(e.side+' '+e.latestRank)+'</strong><span>'+esc(status)+'</span></div>'+
   '<dl class="early-fields"><div><dt>初回 '+esc(rank)+'</dt><dd>'+price(initialPrice)+'</dd></div><div><dt>元の否定境界</dt><dd>'+price(boundary)+'</dd></div></dl>'+
   '<p>初動確定 '+esc(at(original?.confirmedAt??e.confirmedAt))+'</p>'+
   (upgrade?'<p>昇格 '+esc(upgrade.rank)+' '+price(upgrade.price)+' / '+esc(at(upgrade.confirmedAt))+'（初動から'+esc(lag)+'分）</p>':'<p>初動後のランク昇格なし</p>')+
   '<p class="early-observation">'+esc(receipt?'初回観測 '+at(receipt.firstObservedAt)+'・元記録を保持'+(receipt.providerFinality?.policy==='ws-source-confirm-v1'?'（確定配信を受信）':'（確定配信の証拠なし）'):confirmationPending?'確定配信待ち・初回観測は未記録':'初回観測は未記録・過去足から再構築')+'</p>'+
   '<p class="early-first-exit"><strong>A/S後の最初のM1 EXIT</strong><br>'+(e.firstAS?'最初の'+esc(e.firstAS.rank)+' '+esc(at(e.firstAS.confirmedAt))+'<br>':'')+esc(exitText(x))+'</p>'+
   (previous.length?'<details class="early-history" data-early-detail="history"><summary>直近のA/Sと最初のEXIT（再構築）</summary>'+previous.map(v=>'<p>'+esc(v.side+' '+v.firstAS.rank)+' '+price(v.firstAS.price)+' / '+esc(at(v.firstAS.confirmedAt))+'<br>'+esc(exitText(v.firstExit))+'</p>').join('')+'</details>':'')+
   '<small>確定 '+esc(at(result.sourceClosedAt))+'。Bybit元価格・取引量／XMのメール通知とは別。ランクは勝率ではありません。EXITは反転入場の指示ではありません。</small>'+
   (warning?'<p class="early-warning">'+esc(warning)+'</p>':'')+(finalityWarning?'<p class="early-warning">'+esc(finalityWarning)+'</p>':'')+conflictHtml;
 }
 return Object.freeze({VERSION,checked,rows,eventId,firstExitAfterAS,compute,observe,label,html});
});
