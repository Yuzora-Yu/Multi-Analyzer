/* Device-local observation checkpoints. No engine, order or notification changes. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.MultiAnalyzerCheckpoint=api;})(globalThis,function(root){
  'use strict';const STEP=900000,KEY='multiAnalyzer.checkpoints.v1';
  const valid=b=>b&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.time>=0&&b.time%STEP===0&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
  const inBand=(z,price)=>price>=z.low&&price<=z.high;
  const pastBoth=(z,pivot,price)=>Number.isFinite(pivot)&&(z.direction==='SHORT'?price<z.low&&price<pivot:price>z.high&&price>pivot);
  const usable=tf=>tf?.ready&&!tf.quality?.stale&&(tf.intervalMinutes==null||tf.intervalMinutes===15)&&Array.isArray(tf.candles)&&tf.candles.length;
  function create(a,z,{asset,market,symbol,snapshotId,basis,now=Date.now()}={}){
    const tf=a?.m15,last=usable(tf)&&tf.candles.at(-1),pivot=(z?.direction==='SHORT'?tf?.swings?.lows:tf?.swings?.highs)?.at(-1);
    if(!a?.marketMap?.valid||a.health?.blocked||!valid(last)||last.time+STEP>Math.min(now,a.generatedAt)||!['LONG','SHORT'].includes(z?.direction)||![z.low,z.high,z.invalidationClose,z.protectiveStop,now,a.generatedAt,a.marketMap.price].every(Number.isFinite)||now-a.generatedAt>20*60000||a.generatedAt>now+60000||z.high<z.low||!asset||!market||!symbol)throw Error('新鮮な15分確定足と候補帯が必要です');
    const after=Math.max(now,a.generatedAt,last.time+STEP),inside=inBand(z,a.marketMap.price);
    return {schema:1,id:asset+':'+now+':'+z.id,asset,market,symbol,savedAt:now,observeAfter:after,
      source:{snapshotId:snapshotId||null,engineVersion:a.version||null,generatedAt:a.generatedAt,closedAt:last.time+STEP,price:a.marketMap.price},
      zone:structuredClone(z),basis:structuredClone(basis||{enabled:false,offset:0,label:'元市場価格'}),focus:root.MultiAnalyzerZoneFocus?.describe(a,z)||null,
      rule:{minutes:15,pivot:Number.isFinite(pivot?.price)?pivot.price:null,pivotTime:pivot?.time??null,
        text:z.direction==='SHORT'?'帯への接触確認後、後続15分終値が帯の下端と保存時の確定安値をともに下回る':'帯への接触確認後、後続15分終値が帯の上端と保存時の確定高値をともに上回る'},
      observation:{status:inside?'TOUCHED':'WAIT',touched:inside,touchedAt:inside?after:null,touchSource:inside?'保存時の分析価格':'未到達',touchEvidence:inside?{kind:'saved-analysis-price',observedAt:now,sourceClosedAt:last.time+STEP,price:a.marketMap.price}:null,through:after,lastClosedAt:last.time+STEP,stopTouchedAt:null,stopEvidence:null,confirmedAt:null,confirmationEvidence:null,invalidatedAt:null,coverageIncomplete:false,updatedAt:now,timeline:{}},
      note:'15分確定足による端末内の観察用記録。ライブ価格の監視・注文・Pサインとは別。元の帯・確定スイング・撤回条件・SL参考を固定します。'};
  }
  function closedBars(candles,through,cutoff){
    // A duplicate cannot be the required later bar. Conflicting OHLC leave a gap.
    const byTime=new Map();
    for(const b of candles){
      if(!valid(b)||b.time+STEP<=through||b.time+STEP>cutoff)continue;
      const prior=byTime.get(b.time);
      if(prior===undefined)byTime.set(b.time,b);
      else if(prior&&['open','high','low','close'].some(k=>prior[k]!==b[k]))byTime.set(b.time,null);
    }
    return [...byTime.values()].filter(Boolean).sort((x,y)=>x.time-y.time);
  }
  function recordTimeline(c,b,hit,touchedBefore,invalid){
    const s=c.observation,z=c.zone,trace=s.timeline,previous=trace.latest;
    const point={closedAt:b.time+STEP,close:b.close};
    trace.latest=point;
    if(!s.touched||s.coverageIncomplete)return;
    // A later observed range must touch the band after an outside close.
    // Neither adjacent in-band closes nor a jump across the band prove a return.
    if(!trace.firstRevisit&&touchedBefore&&previous&&!inBand(z,previous.close)&&hit&&b.time>=c.observeAfter){
      trace.firstRevisit={...point,high:b.high,low:b.low,from:previous};
    }
    if(trace.firstRevisit||trace.missingStart||s.stopTouchedAt||invalid)return;
    const extreme=trace.firstExtreme?.close;
    if(z.direction==='SHORT'?b.close<(extreme??z.low):b.close>(extreme??z.high))trace.firstExtreme=point;
  }
  function advance(original,a,{now=Date.now(),allowed=true,barExpected=(asset,t)=>root.MultiAnalyzerFeed?.barExpected(asset,t,15)??true}={}){
    const c=structuredClone(original),s=c.observation,tf=a?.m15;
    if(s.invalidatedAt){s.status='INVALIDATED';return c;}
    if(!allowed||a?.health?.blocked||!usable(tf)||!Number.isFinite(now)||!Number.isFinite(a.generatedAt)||a.generatedAt>now+60000||now-a.generatedAt>20*60000||a.version!==c.source.engineVersion){s.paused=true;s.message='更新停止・休場・判定版不一致。保存した条件を維持して確認待ち';return c;}
    s.paused=false;delete s.message;
    const bars=closedBars(tf.candles,s.through,Math.min(a.generatedAt,now));
    // Older records may lack the path since first touch. Do not backfill from a later visit.
    if(!s.timeline)s.timeline=s.touched?{missingStart:'legacy'}:{};
    if(bars.length>1)s.reconstructed=true;
    for(const b of bars){
      for(let t=Math.floor(s.through/STEP)*STEP;!s.coverageIncomplete&&t<b.time;t+=STEP)if(barExpected(c.asset,t))s.coverageIncomplete=true;
      const closeAt=b.time+STEP,short=c.zone.direction==='SHORT';
      const invalid=short?b.close>c.zone.invalidationClose:b.close<c.zone.invalidationClose;
      s.through=closeAt;s.lastClosedAt=closeAt;s.updatedAt=now;
      // A partially pre-save bar's wick cannot prove a post-save touch/stop.
      const full=b.time>=c.observeAfter,hit=(full&&b.high>=c.zone.low&&b.low<=c.zone.high)||inBand(c.zone,b.close),touchedBefore=s.touched;
      if(!s.touched&&hit){
        if(s.coverageIncomplete)s.timeline.missingStart='gap';
        s.touched=true;s.touchedAt=closeAt;s.touchSource='保存後の15分確定足';
        s.touchEvidence={kind:full?'full-bar-range':'post-save-close',observedAt:now,closedAt:closeAt,barOpenAt:b.time,close:b.close,...(full?{high:b.high,low:b.low}:{})};
      }
      if(!s.stopTouchedAt&&((full&&(short?b.high>=c.zone.protectiveStop:b.low<=c.zone.protectiveStop))||(short?b.close>=c.zone.protectiveStop:b.close<=c.zone.protectiveStop))){
        s.stopTouchedAt=closeAt;s.stopEvidence={kind:full?'full-bar-range':'post-save-close',observedAt:now,closedAt:closeAt,barOpenAt:b.time,close:b.close,...(full?{high:b.high,low:b.low}:{})};
      }
      recordTimeline(c,b,hit,touchedBefore,invalid);
      if(invalid){s.status='INVALIDATED';s.invalidatedAt=closeAt;s.invalidationPrice=b.close;break;}
      const reaction=touchedBefore&&!s.stopTouchedAt&&!s.coverageIncomplete&&pastBoth(c.zone,c.rule.pivot,b.close);
      if(reaction&&!s.confirmedAt){s.confirmedAt=closeAt;s.confirmationEvidence={kind:'closed-reaction',observedAt:now,closedAt:closeAt,barOpenAt:b.time,close:b.close};}
      s.status=s.stopTouchedAt?'STOP_REFERENCE_REACHED':s.confirmedAt?'REACTION_CONFIRMED':s.touched?'TOUCHED':'WAIT';
    }
    if(s.coverageIncomplete&&!s.invalidatedAt)s.status='COVERAGE_UNKNOWN';
    if(!s.invalidatedAt&&(s.lastClosedAt+STEP<=now||s.lastClosedAt>a.generatedAt)){
      s.paused=true;s.message='最新の15分確定足を確認できず、前回までの記録を表示';
    }
    return c;
  }
  function read(){try{const list=JSON.parse(root.localStorage?.getItem(KEY)||'[]');return Array.isArray(list)?list.filter(c=>c.schema===1&&c.zone&&c.rule&&c.observation):[];}catch{return[];}}
  function write(list){root.localStorage.setItem(KEY,JSON.stringify(list));}
  function track(a,z,options){const list=read(),c=create(a,z,options);if(list.filter(r=>r.asset===c.asset).length>=4)throw Error('同じ銘柄の追跡は4件まで。不要な記録を解除してください');write([...list,c]);return c;}
  function refresh(a,asset,options){const before=read(),after=before.map(c=>c.asset===asset?advance(c,a,options):c);if(JSON.stringify(before)!==JSON.stringify(after))write(after);return after.filter(c=>c.asset===asset);}
  function remove(id){write(read().filter(c=>c.id!==id));}
  function timelineText(c,p,date){
    const s=c.observation,z=c.zone,t=s.timeline,latest=t?.latest,visit=t?.firstRevisit,extreme=t?.firstExtreme;
    const short=z.direction==='SHORT',missingStart=!t||t.missingStart;
    const position=v=>inBand(z,v)?'帯内':v<z.low?'帯下端より '+(z.low-v).toFixed(2)+' 下':'帯上端より '+(v-z.high).toFixed(2)+' 上';
    const lines=[];
    if(latest&&!s.invalidatedAt){
      const historical=s.paused||s.coverageIncomplete;
      const compare=!historical&&s.confirmedAt&&s.confirmedAt<latest.closedAt&&!s.stopTouchedAt?
        (pastBoth(z,c.rule.pivot,latest.close)?'固定した2水準をともに'+(short?'下回る':'上回る')+'位置。':'この終値は保存した価格条件を満たしていません。'):'';
      lines.push(`${historical?'最終記録':'直近'}の15分終値 ${p(latest.close)}（${position(latest.close)}）。${compare}`);
    }
    if(!s.touched){
      if(s.invalidatedAt)lines.push('撤回までに帯への接触を確認できませんでした。');
      return lines;
    }
    if(missingStart){
      lines.push('初回接触からの経過は記録不足のため不明です。');
    }else{
      const end=Math.min(visit?.closedAt??Infinity,s.stopTouchedAt??Infinity,s.invalidatedAt??Infinity);
      const limit=end===visit?.closedAt?'再訪前':end===s.stopTouchedAt?'SL参考到達前':end===s.invalidatedAt?'撤回前':'再訪未確認';
      const move=extreme?`${short?'売り':'買い'}方向に最も離れた15分終値 ${p(extreme.close)}（${position(extreme.close)}、${date(extreme.closedAt)}）`:
        `帯${short?'下端を下回る':'上端を上回る'}終値は未確認`;
      const verdict=s.confirmedAt&&s.confirmedAt<end?'後続足で反応条件成立':s.confirmedAt&&visit?'反応条件の成立は再訪足以降':'後続足での反応条件成立は未確認';
      lines.push(`初回接触（${limit}${s.coverageIncomplete?'・欠損前まで':''}） ${move}。${verdict}。`);
    }
    if(visit)lines.push(`${missingStart?'確認した再訪':'初回の再訪'}　帯外終値 ${p(visit.from.close)} の後、${date(visit.closedAt)} 確定の足が帯に接触（${p(visit.low)}～${p(visit.high)}）。`);
    if(s.confirmedAt&&visit&&s.confirmedAt<visit.closedAt)lines.push('再訪前の反応条件成立は、再訪時の新たな成立を示しません。');
    return lines;
  }
  function describe(c,{grouped=false}={}){const s=c.observation,z=c.zone,b=c.basis,p=v=>Number.isFinite(v)?(v+(b.enabled?b.offset:0)).toFixed(2)+(b.enabled?'［元 '+v.toFixed(2)+'］':''):'未取得';
    const label={WAIT:'未到達',TOUCHED:'到達・反応待ち',REACTION_CONFIRMED:'反応条件の成立履歴あり（Pと別）',INVALIDATED:'見立て撤回',COVERAGE_UNKNOWN:'足の欠損・経過不明',STOP_REFERENCE_REACHED:'元のSL参考値に到達'};
    const date=t=>new Date(t).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false})+' JST';
    const evidence=(name,at,e)=>{
      if(!at)return null;
      const detail=!e?'旧記録は根拠価格を保存していません':e.kind==='saved-analysis-price'?`保存時の分析価格 ${p(e.price)} / 元の足確定 ${date(e.sourceClosedAt)}`:e.kind==='post-save-close'?`保存後の終値 ${p(e.close)}。保存前を含むヒゲは根拠にしません`:e.kind==='closed-reaction'?`終値 ${p(e.close)} / 保存した帯とスイングを通過`:`足の範囲 ${p(e.low)}～${p(e.high)} / 終値 ${p(e.close)}。足内の到達順・時刻は不明`;
      return `${name} ${date(at)}：${detail}。${Number.isFinite(e?.observedAt)?`この端末での確認 ${date(e.observedAt)}。`:''}`;
    };
    const heading=`保存した${z.direction==='SHORT'?'売り':'買い'}帯 ${p(z.low)}～${p(z.high)} / ${s.paused?'更新待ち':label[s.status]}（15分確定足で確認）`;
    const visible=[
      ...timelineText(c,p,date),
      evidence('SL参考値の到達記録',s.stopTouchedAt,s.stopEvidence),
      s.invalidatedAt?`見立て撤回の確定 ${date(s.invalidatedAt)}：終値 ${p(s.invalidationPrice)}。撤回後は同じ記録を復活させません。`:null,
      s.coverageIncomplete?'欠損中の接触・反応・撤回の経過は不明です。':null,
      s.paused?s.message:null
    ].filter(Boolean);
    const detail=[
      `基準 ${c.symbol} ${c.market} / ${b.label}（保存時の換算）。15分足、保存 ${date(c.savedAt)}。`,
      `${c.rule.text}。固定スイング ${p(c.rule.pivot)}。基準未取得なら成立とは判定しません。`,
      `15分終値 ${p(z.invalidationClose)}${z.direction==='SHORT'?'超':'未満'}で撤回。保護SL参考 ${p(z.protectiveStop)}${s.stopTouchedAt?'：到達を確認':''}。元条件を変更しません。`,
      evidence(s.timeline?.missingStart==='gap'?'欠損後に確認した到達':'初回到達の記録',s.touchedAt,s.touchEvidence),
      evidence('反応条件の確定',s.confirmedAt,s.confirmationEvidence),
      `判定確定足 ${date(s.lastClosedAt??c.source.closedAt)}${s.reconstructed?' / 複数の過去足をまとめて再確認':''}。${c.note}約定の有無は不明です。`].filter(Boolean);
    return grouped?{heading,visible,detail}:[heading,...visible,...detail];
  }
  return {create,advance,read,write,track,refresh,remove,describe};
});
