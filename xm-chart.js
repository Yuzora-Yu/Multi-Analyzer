/* The Home view owns presentation only. Never send reconstructed events to the alert ledger. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./market-feed'):root.MultiAnalyzerFeed);
  if(node)module.exports=api;else root.MultiAnalyzerXmChart=api;
})(globalThis,function(Feed){
  'use strict';
  // Native 3m is chart-only. The versioned market feed and archived M15 snapshots stay unchanged.
  async function loadThree(limit,get){
    if(!Number.isInteger(limit)||limit<1||limit>1000)throw new RangeError('3m period');
    const check=()=>{if(!Feed.collectionPolicy('gold').allowed)throw new Error('GOLD_MARKET_CLOSED');};
    const rows=new Map();
    let end;
    for(let page=0;page<5;page++){
      check();
      const url=new URL(Feed.url('gold',1,Math.min(1000,Math.max(50,limit-rows.size+40)),end));
      url.searchParams.set('interval','3');
      const result=await get(url.href);
      check();
      const batch=Feed.parse(result);
      if(result.result.symbol&&result.result.symbol!=='XAUUSDT')throw new Error('Invalid GOLD series');
      if(!batch.length||batch[0].time>end)break;
      for(const b of batch){
        if(!Number.isSafeInteger(b.time)||b.time%180000!==0||b.time>Date.now()||
           ![b.open,b.high,b.low,b.close,b.volume].every(Number.isFinite)||b.volume<0||
           b.low<=0||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close))
          throw new Error('Invalid 3m candle');
        if(Feed.marketOpen('gold',b.time))rows.set(b.time,b);
      }
      if(rows.size>=limit)break;
      end=batch[0].time-1;
    }
    return [...rows.values()].sort((a,b)=>a.time-b.time).slice(-limit);
  }

  function create(state,panel,render){
    const $=id=>document.getElementById(id);
    const Signals=window.MultiAnalyzerXmSignals, Ribbon=window.MultiAnalyzerXmRibbon, Zones=window.MultiAnalyzerXmZones;
    const storageKey='multiAnalyzer.home.chart1';
    let raw;
    try{raw=JSON.parse(localStorage.getItem(storageKey));}catch{}
    const p=Signals.preferences(raw);
    let key=null,source=null,zones=null,zoneKey=null,markers=[],display=[],hits=[],canvas=null;
    const tip=$('xmTip'),settings=$('xmSettings'),container=$('chartContainer');
    const status=$('xmStatus'),details=$('xmEarlyDetails');
    const fmt=t=>Signals.stamp(t*1000);
    function theme(){
      if(!state.chart)return;
      const home=p.xm,grid=home?'#e4eaf2':'#141d27',borderColor=home?'#bdc9d7':'#263140';
      const upColor=home?'#00ae92':'#43d49d',downColor=home?'#ec4047':'#ff6b78';
      state.chart.applyOptions({
        layout:{background:{color:home?'#fff':'#0c1117'},textColor:home?'#243950':'#a5b5ca'},
        grid:{vertLines:{color:grid,style:home?1:0},horzLines:{color:grid,style:home?1:0}},
        localization:{timeFormatter:home?fmt:undefined},
        timeScale:{borderColor,tickMarkFormatter:home?(t,type)=>type<3?fmt(t).slice(0,5):fmt(t).slice(6,11):undefined},
        rightPriceScale:{borderColor}
      });
      state.candleSeries.applyOptions({upColor,downColor,wickUpColor:upColor,wickDownColor:downColor});
      state.ema20Series.applyOptions({visible:!home||p.showMA,color:home?'#3465aa':'#e6b85c'});
      state.ema50Series.applyOptions({visible:!home||p.showMA,color:home?'#b13f19':'#64a8ff'});
      state.bbSeries.forEach(({series},i)=>series.applyOptions({color:home?(i===1?'#62758a66':'#5b6b7eba'):(i===1?'#7297c699':'#64a8ffb3')}));
      state.vwapSeries.forEach((s,i)=>s.applyOptions({color:home?(i?'#a188da':'#753bdb'):'#a58cff',
        lineWidth:i?1:2,lastValueVisible:home&&!i}));
      if(canvas)canvas.hidden=!home;
      tip.hidden=true;
      hits=[];
    }
    function controls(){
      document.documentElement.classList.toggle('xm-home',p.xm);
      for(const el of settings.querySelectorAll('[data-xm-style]'))
        el.setAttribute('aria-pressed',String((el.dataset.xmStyle==='home')===p.xm));
      for(const el of settings.querySelectorAll('[data-xm]')){
        if(el.dataset.xm==='rank')el.value=p.rank;
        else el.checked=p[el.dataset.xm];
      }
      for(const [id,k] of [['xmEarly','early'],['xmPe','pe']])$(id).setAttribute('aria-pressed',String(p[k]));
    }
    function change(k,v){
      const resized=k==='xm'||k==='profile';
      p[k]=v;
      try{localStorage.setItem(storageKey,JSON.stringify(p));}catch{}
      controls();theme();
      if(resized)state.chartFitted=false;
      if(state.analysis?.exec?.series)render();
    }
    for(const el of settings.querySelectorAll('[data-xm-style]'))
      el.addEventListener('click',()=>change('xm',el.dataset.xmStyle==='home'));
    for(const el of settings.querySelectorAll('[data-xm]'))
      el.addEventListener('change',()=>change(el.dataset.xm,el.dataset.xm==='rank'?el.value:el.checked));
    $('xmEarly').addEventListener('click',()=>change('early',!p.early));
    $('xmPe').addEventListener('click',()=>change('pe',!p.pe));
    $('xmDone').addEventListener('click',()=>{settings.open=false;});
    document.addEventListener('pointerdown',e=>{if(!settings.contains(e.target))settings.open=false;});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){settings.open=false;tip.hidden=true;}});
    function locate(e){
      if(!p.xm||settings.open||!hits.length){tip.hidden=true;return;}
      const rect=container.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
      const match=hits.find(h=>x>=h.left&&x<=h.right&&y>=h.top&&y<=h.bottom);
      if(!match){tip.hidden=true;return;}
      tip.textContent=match.description;
      tip.style.top=y>rect.height/2?'6px':'auto';
      tip.style.bottom=y>rect.height/2?'auto':'34px';
      tip.hidden=false;
    }
    container.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='touch')tip.hidden=true;else locate(e);});
    container.addEventListener('pointerleave',()=>{tip.hidden=true;});
    container.addEventListener('click',locate);
    container.addEventListener('wheel',()=>{tip.hidden=true;},{passive:true});
    controls();

    function reset(message){
      source=key=zones=zoneKey=null;
      markers=[];display=[];hits=[];tip.hidden=true;
      details.textContent='M3初動 ｜ '+message;
      status.textContent='M3 '+message;
      status.dataset.side='';
      status.title=message;
      if(!state.chart||message==='取得中'||message==='保存の再生')$('xmVwap').textContent='';
      if(canvas)canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
    }
    function refresh(panelState,valid){
      const age=Date.now()-panelState?.result?.sourceClosedAt;
      const next=valid&&age>=0&&age<=90000?panel?.chartKey():null;
      if(next===key&&key!==null)return false;
      const input=next?panel.chartInput():null;
      if(!input){
        const changed=!!key;
        reset('確認待ち');
        return changed;
      }
      source=Signals.prepare(input,panelState.result);
      if(!source)return false;
      key=next;
      source.previous=Ribbon.previousProfile(input.frames.m5,input.now);
      const m3=source.m3=window.MultiAnalyzerM3.evaluate(input);
      const history=Signals.annotate(m3.events,input.now).reverse();
      const last=history[0];
      const headline=!m3.available?'M3 未確認':last?'M3 '+last.side+' '+last.rank+(last.end?' 終了':''):'M3 初動なし';
      status.title='最新のM3再計算（チャートの表示フィルター適用前）'+(last?' ｜ '+Signals.stamp(last.confirmedAt):'');
      status.textContent=headline;
      status.dataset.side=last&&!last.end?last.side:'';
      details.replaceChildren();
      function row(tag,content){
        const el=document.createElement(tag);el.textContent=content;details.appendChild(el);
      }
      row('h3',headline+' ｜ 確定M1から再計算');
      if(m3.available){
        row('small',Signals.stamp(m3.through)+' まで。判定用のM1日次VWAP '+(m3.vwap?.toFixed(2)??'未取得')+'。実通知の記録とは区別します。');
        for(const e of history.slice(0,5))row('p',Signals.note(e,'M3','M3 '+e.side+' '+e.rank));
      }else row('small','確定足の連続性・履歴・上位足を確認できるまで保留。'+(m3.reason||''));
      return true;
    }
    function build(candles,minutes,base){
      if(!p.xm)return;
      const early=Signals.signals({candles,minutes,source,prefs:p,now:source?.now});
      markers=Signals.markers(base,early,p);
      display=window.MultiAnalyzerEvidence.groupExitLabels(markers,state.analysis.exec);
      if(!source){zones=zoneKey=null;return;}
      const signature=[key,minutes,p.allFrames,p.weak].join(':');
      if(signature!==zoneKey){
        const frames={...source.frames};
        if(minutes===1440)frames.d1=state.analysis.exec.candles;
        zones=Zones.prepare({frames,now:source.now,price:frames.m1.at(-1)?.close,
          intervalMinutes:minutes,allFrames:p.allFrames,showWeak:p.weak});
        zoneKey=signature;
      }
    }
    function draw(candles){
      const {chart,candleSeries:series,analysis,flowCanvas,reversalCanvas}=state;
      const scale=chart.timeScale(),right=scale.width(),bottom=container.clientHeight-scale.height();
      const occupied=[],labels=!state.hideMarkerLabels;
      Ribbon.draw(flowCanvas,chart,series,analysis.exec.candles,analysis.exec.flow,
        {cloud:p.cloud,ribbon:p.ribbon,profile:p.profile,previous:source?.previous,labels:true});
      const signalHits=Signals.paint(canvas,chart,series,candles,display,{right,bottom,labels,occupied});
      const bands=Zones.draw(reversalCanvas,chart,series,candles,zones,
        state.showReversalBands&&!state.marketPaused&&!!zones?.available,
        {right,bottom,profileWidth:p.profile?Ribbon.profileWidth(right):0,labels:p.zoneLabels,occupied});
      hits=signalHits.concat(bands||[]);
    }
    return {
      get active(){return p.xm;},
      get useZones(){return p.xm&&!!source;},
      get previous(){return p.xm&&p.profile?source?.previous:null;},
      get showWithdrawal(){return p.early&&p.m1&&state.tf==='1m';},
      get markers(){return markers;},
      attach(el){
        canvas=document.createElement('canvas');canvas.className='xm-signals';canvas.setAttribute('aria-hidden','true');
        el.appendChild(canvas);theme();
      },
      detach(){canvas?.remove();canvas=null;reset('取得中');},
      vwap(mode,value,partial,minutes){
        const daily=mode==='day',el=$('xmVwap');
        el.textContent=mode==='off'||(daily&&minutes===1440)?'':
          (daily?'VWAP'+(partial?' (取得分)':''):'VWAP ロール')+' '+(Number.isFinite(value)?value.toFixed(2):'—');
      },
      padding(count){
        if(!p.xm)return 3;
        const w=state.chart.timeScale().width()||container.clientWidth-70;
        const px=Math.min(w*.32,(p.profile?Ribbon.profileWidth(w):0)+(w>=680?142:16));
        return Math.max(3,Math.round(count*px/Math.max(100,w-px)));
      },
      build,draw,reset,refresh
    };
  }
  return {create,loadThree};
});
