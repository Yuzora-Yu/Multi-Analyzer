/* Read-only closed-candle context. Never a P/EXIT, order or demo input. */
(function(root,factory){const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./market-feed'):root.MultiAnalyzerFeed,node?require('./trend-context'):root.MultiAnalyzerTrendContext);
  if(node)module.exports=api;else root.MultiAnalyzerResponse=api;
})(globalThis,function(Feed,Trend){
  'use strict';
  const VERSION='closed-response-v2',EXPIRY=12,PAD=.15,RANGE_BARS=8;
  const phaseName=['基準待ち','突破・後続足待ち','後続足で再試し確認','奪回され撤回','観察期限終了','足の空白・経過不明'];
  const direction=n=>n>0?'上':n<0?'下':'混在';
  const validBar=b=>b&&b.confirmed!==false&&[b.time,b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);

  // Seconds throughout. Positive deltas are outside the original edge, including on the low side.
  function rangeEvidence(c,index,seconds,cutoff){
    if(!Array.isArray(c)||!Number.isInteger(index)||index<RANGE_BARS||index>=c.length||
      ![60,180,300,900].includes(seconds)||!Number.isFinite(cutoff))return null;
    const bar=c[index],time=bar?.time;
    if(!Number.isSafeInteger(time)||time<0||time%seconds||time+seconds>cutoff)return null;
    const closedAt=time+seconds,nextDue=closedAt+seconds<=cutoff;
    // Never inspect a forming candle. Once due, a missing next bar breaks the observation.
    for(let i=index-RANGE_BARS;i<=index+Number(nextDue);i++){
      if(!validBar(c[i])||c[i].time!==time+(i-index)*seconds)return null;
    }
    const prior=c.slice(index-RANGE_BARS,index),widths=prior.map(b=>b.high-b.low).sort((a,b)=>a-b);
    const medianRange=widths[3]/2+widths[4]/2,lookback=seconds===900?1:RANGE_BARS;
    const range=prior.slice(-lookback),nextClose=nextDue?c[index+1].close:null;
    function edge(key,extremeOf){
      const reference=extremeOf(...range.map(b=>b[key])),extreme=bar[key];
      const delta=value=>key==='high'?value-reference:reference-value;
      return {reference,extreme,close:bar.close,extremeDelta:delta(extreme),closeDelta:delta(bar.close),
        nextClose,nextDelta:nextDue?delta(nextClose):null};
    }
    return {closedAt,lookback,medianRange,open:bar.open,high:edge('high',Math.max),low:edge('low',Math.min)};
  }

  function analyze(c,rows,seconds){
    if(!Array.isArray(c)||!Array.isArray(rows)||c.length!==rows.length||rows.some(r=>!r||typeof r!=='object')||!Number.isFinite(seconds)||seconds<=0||c.some((b,i)=>!validBar(b)||(i&&b.time<=c[i-1].time)))return [];
    let hi=-1,lo=-1,usedHi=-1,usedLo=-1,start=0;
    let state={side:0,phase:0,reference:0,pad:0,brokenAt:0,changedAt:0,expiresAt:0,index:-1};const out=[];
    for(let i=0;i<c.length;i++){
      const b=c[i],r=rows[i],gap=i>0&&b.time-c[i-1].time!==seconds;
      if(gap){if(state.side&&state.phase<=2)state={...state,phase:5,changedAt:b.time+seconds};hi=lo=usedHi=usedLo=-1;start=i;}
      if(!gap&&state.side&&state.phase<=2&&i>state.index){
        const reclaimed=state.side>0?b.close<state.reference:b.close>state.reference;
        if(reclaimed)state={...state,phase:3,changedAt:b.time+seconds};
        else if(i-state.index>EXPIRY)state={...state,phase:4,changedAt:b.time+seconds};
        else if(state.phase===1&&(state.side>0?b.low<=state.reference+state.pad&&b.close>state.reference+state.pad:b.high>=state.reference-state.pad&&b.close<state.reference-state.pad))state={...state,phase:2,changedAt:b.time+seconds};
      }
      const bull=hi>=start&&usedHi!==hi&&i>0&&c[i-1].close<=c[hi].high&&b.close>c[hi].high;
      const bear=lo>=start&&usedLo!==lo&&i>0&&c[i-1].close>=c[lo].low&&b.close<c[lo].low;
      if((bull||bear)&&rows[i-1]?.atr>0){
        if(bull)usedHi=hi;else usedLo=lo;
        state={side:bull?1:-1,phase:1,reference:bull?c[hi].high:c[lo].low,pad:rows[i-1].atr*PAD,brokenAt:b.time+seconds,changedAt:b.time+seconds,expiresAt:b.time+seconds*(EXPIRY+1),index:i};
      }
      // A swing recognized by this close can only trigger on a LATER candle.
      const p=i-3;
      if(p>=start+3){let high=true,low=true;for(let j=p-3;j<=p+3;j++){if(j===p)continue;if(c[j].high>=c[p].high)high=false;if(c[j].low<=c[p].low)low=false;}if(high)hi=p;if(low)lo=p;}
      const usable=[r.ema13,r.ema21].every(Number.isFinite);
      const pressure=usable?(b.close>r.ema13&&r.ema13>r.ema21?1:b.close<r.ema13&&r.ema13<r.ema21?-1:0):0;
      out.push({...state,time:b.time,closedAt:b.time+seconds,pressure,held:r.direction||0,ribbon:r.ribbon||0});
    }
    return out;
  }
  const toSeconds=b=>({...b,time:Number.isFinite(b?.time)?b.time/1000:NaN});
  function recentEvidence(tf,basis,cutoff,now){
    const minutes=tf?.intervalMinutes,seconds=minutes*60;
    if(!(basis==='export'?[1,5]:[1,3,5,15]).includes(minutes)||tf.ready!==true||
      tf.quality?.stale!==false||tf.quality.gaps!==0||!Array.isArray(tf.candles))return [];
    // Keep unavailable bars in place. A session boundary cannot connect two separate tests.
    const c=Array.from(tf.candles.slice(-RANGE_BARS-2),b=>
      Number.isFinite(b?.time)&&b.time>0&&b.time/1000+seconds<=cutoff&&Feed.collectionPolicy('gold',b.time).allowed?toSeconds(b):null);
    const last=c.length-1,latest=rangeEvidence(c,last,seconds,cutoff);
    if(!latest||now>=latest.closedAt+seconds)return [];
    const prior=rangeEvidence(c,last-1,seconds,cutoff);
    const tested=[prior,latest].filter(r=>r&&(r.high.extremeDelta>0||r.low.extremeDelta>0));
    return (tested.length?tested:[latest]).map(r=>({minutes,basis,cutoff,...r}));
  }

  function describe(a,{asset='gold',now=Date.now(),mode='live',health=null,extraFrames=[]}={}){
    const out={version:VERSION,scope:'CURRENT_CLOSED_RESPONSE',available:false,frames:[],evidence:[],backdrop:[],observedAt:now,sourceGeneratedAt:a?.generatedAt??null,parameters:{pivotBars:3,padATR:PAD,expiryBars:EXPIRY}};
    if(asset!=='gold'||mode!=='live'||health?.blocked||health?.kind==='ARCHIVE'||!Number.isFinite(now)||!Number.isFinite(new Date(now).getTime())||!Number.isFinite(a?.generatedAt)||a.generatedAt>now||now-a.generatedAt>20*60000||!Feed.collectionPolicy('gold',now).allowed)return out;
    // Only use the source decision here; optional fresh export frames are evidence, not revisions.
    const clean={generatedAt:a.generatedAt};
    for(const [key,minutes] of [['h4',240],['h1',60],['m15',15]]){
      const tf=a[key],bar=tf?.candles?.at(-1),duration=minutes*60000;
      if(tf?.intervalMinutes===minutes&&tf.ready===true&&tf.quality?.stale===false&&tf.quality.gaps===0&&
        validBar(bar)&&bar.time%duration===0&&bar.time+duration<=a.generatedAt&&now<bar.time+2*duration)clean[key]=tf;
    }
    out.backdrop=(Trend?.describe(clean,{asset})?.frames||[]).map(({name,structure,ma,closedAt})=>({name,structure,ma,closedAt}));
    // The export may contain newer short frames. Never splice them into the decision history.
    for(const tf of [a.exec,a.m15]){
      if(!out.evidence.some(e=>e.minutes===tf?.intervalMinutes))out.evidence.push(...recentEvidence(tf,'source',a.generatedAt/1000,now/1000));
    }
    for(const tf of Array.isArray(extraFrames)?extraFrames:[]){
      if(!out.evidence.some(e=>e.minutes===tf?.intervalMinutes))out.evidence.push(...recentEvidence(tf,'export',now/1000,now/1000));
    }
    const seen=new Set();
    for(const tf of [a.exec,a.m15,a.h1,a.h4]){
      if(!tf?.ready||tf.quality?.stale||!Array.isArray(tf.candles)||!Array.isArray(tf.flow?.history)||!tf.flow.history.length||seen.has(tf.intervalMinutes))continue;
      const sec=tf.intervalMinutes*60,last=tf.candles?.at(-1);if(!Number.isFinite(sec)||!last||last.time+sec*1000>a.generatedAt)continue;
      seen.add(tf.intervalMinutes);
      const c=Array.from(tf.candles,toSeconds),rows=Array.from(tf.flow.history,(r,i)=>r&&({direction:r.direction,ribbon:r.ribbon,ema13:tf.flow.lines?.[13]?.[i],ema21:tf.flow.lines?.[21]?.[i],atr:tf.series?.atr14?.[i]}));
      const history=analyze(c,rows,sec);if(!history.length)continue;
      const current=history.at(-1),events=history.filter((r,i)=>r.side&&(i===0||r.changedAt!==history[i-1].changedAt)).slice(-6);
      out.frames.push({name:tf.intervalMinutes<60?tf.intervalMinutes+'m':tf.intervalMinutes/60+'H',minutes:tf.intervalMinutes,current,events,conflict:current.pressure!==0&&current.held!==0&&current.pressure!==current.held});
    }
    out.available=out.frames.length>0||out.evidence.length>0;return out;
  }
  const jst=seconds=>new Date(seconds*1000).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false});
  // The application's price formatter may add a broker offset, which must never be applied to distances.
  const width=n=>n>0&&n<.005?'0.01未満':n.toFixed(2);
  function evidenceLine(r,formatPrice,bodyOnly=false){
    const period=r.lookback===1?'前足':'直前8本',parts=[];
    for(const key of ['high','low']){
      const e=r[key],up=key==='high';
      if(e.extremeDelta<=0)continue;
      const relative=n=>n===0?'同値':width(Math.abs(n))+((n>0)===up?'上':'下');
      const wick=e.closeDelta<=0&&(up?r.open<=e.reference:r.open>=e.reference);
      const follow=e.closeDelta<=0?'':e.nextDelta<=0?'（維持できず）':e.nextDelta>e.closeDelta?'（抜け幅拡大）':'（維持）';
      const next=e.nextDelta===null?'次足未確定':`次足終値は${relative(e.nextDelta)}${follow}`;
      parts.push(`${period}の${up?'高値':'安値'} ${formatPrice(e.reference)}より最大${relative(e.extremeDelta)}、終値は${relative(e.closeDelta)}${wick?'（ヒゲのみ）':''} → ${next}`);
    }
    if(!parts.length)parts.push(`${period}の範囲 ${formatPrice(r.low.reference)}〜${formatPrice(r.high.reference)}内。終値 ${formatPrice(r.high.close)}`);
    const basis=r.basis==='export'?'保存時の追加足・元の判定とは別 ｜ ':'';
    const body=`${parts.join('。')}。直前8本の値幅中央値 ${width(r.medianRange)}。`;
    return bodyOnly?body:`${basis}${r.minutes}m ${jst(r.closedAt)} JST ｜ ${body}`;
  }
  const unavailable='確定足の圧力・支持抵抗の経過は、現在の足と鮮度を確認できるときに表示します。';
  const note='後続の同じ時間足だけで確認。観察幅は突破前ATR×0.15で固定、期限は12本。確定足からの再構築であり、当時の保存・入場成立・反転確率を示しません。P・EXIT・固定デモ条件は変更しません。';
  function sections(d,{formatPrice=p=>p.toFixed(2)}={}){
    const current=[],events=[],evidence=(d.evidence||[]).map(r=>evidenceLine(r,formatPrice));
    for(const f of d.frames){
      const r=f.current;
      current.push(`${f.name} 確定 ${jst(r.closedAt)} JST：短期圧力 ${direction(r.pressure)} / 保持方向 ${direction(r.held)} / リボン ${direction(r.ribbon)}${f.conflict?'。短期と保持方向が不一致':''}。`);
      if(r.side)events.push(`${f.name} 元の確定${r.side>0?'高値':'安値'} ${formatPrice(r.reference)}：${phaseName[r.phase]}${r.phase===2?(r.side>0?'（押し支え）':'（戻り失敗）'):''}。固定観察幅 ${formatPrice(r.reference-r.pad)}〜${formatPrice(r.reference+r.pad)}。`);
    }
    return {current,events,evidence};
  }
  function contextLine(d){
    if(!d.backdrop?.some(f=>f.closedAt))return '';
    return '確定足の構造 / 複合MA　'+d.backdrop.map(f=>f.name+' '+(f.closedAt?f.structure+' / '+f.ma:'未確認')).join('　');
  }
  function lines(d,options={}){
    if(!d?.available)return [unavailable];
    const {current,events,evidence}=sections(d,options);
    return [...(contextLine(d)?[contextLine(d)]:[]),'確定足の圧力と支持・抵抗の変化',...current,...evidence,...events,note];
  }
  function html(d,options={}){
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),p=s=>'<p>'+esc(s)+'</p>';
    if(!d?.available)return '<h3>短期圧力・支持抵抗の経過</h3>'+p(unavailable);
    const {current,events}=sections(d,options);
    const cards=(d.evidence||[]).map(r=>{
      const label=(r.basis==='export'?'保存時の追加足　':'')+r.minutes+'分足　'+jst(r.closedAt).slice(0,5)+' JST';
      const message=evidenceLine(r,options.formatPrice??(p=>p.toFixed(2)),true);
      return '<li><strong>'+esc(label)+'</strong>'+esc(message)+'</li>';
    });
    const tests=cards.length?'<h3>直近高安と終値の位置</h3><ul class="close-evidence">'+cards.join('')+'</ul>':'';
    const context=contextLine(d);
    return (context?p(context):'')+tests+'<h3>短期圧力・支持抵抗の経過</h3>'+current.map(p).join('')+'<details '+(options.expanded?'open':'')+'><summary>支持抵抗の経過・元水準（再構築）</summary>'+events.map(p).join('')+p(note)+'</details><small>雲はリボン方向、短期圧力は終値とEMA13/21。方向が食い違うことがあります。P・EXITとは別の観察表示です。</small>';
  }
  return {VERSION,analyze,rangeEvidence,describe,lines,html};
});
