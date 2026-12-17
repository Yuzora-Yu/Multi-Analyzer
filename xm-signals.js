/* Browser-only presentation of existing Web signals and reconstructed Home events.
   Chart coordinates are seconds. All observation and input times are milliseconds. */
(function(root, factory) {
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./early-alert-view'):root.MultiAnalyzerEarlyView,
                    node?require('./market-feed'):root.MultiAnalyzerFeed);
  if(node)module.exports=api;else root.MultiAnalyzerXmSignals=api;
})(globalThis,function(View,Feed){
  'use strict';
  const UP='#067545', DOWN='#b52a31', EXIT='#365687', TURN='#1553ac';
  const stamp=t=>new Date(t+32400000).toISOString().slice(5,16).replace('T',' ')+' JST';
  const price=p=>Number.isFinite(p)?p.toFixed(2):'—';
  const triggers={PRICE_REVERSAL:'価格反転',PARENT_REVERSAL:'上位帯反転',RANGE_BREAK:'レンジ突破',RANGE_IMPULSE:'レンジ突破',
    EMA13_RECLAIM_LOCAL_BREAK:'EMA13奪回・高安突破',CLOUD_TURN_FOLLOWTHROUGH:'雲転換後の確認',
    ZONE_REACTION:'帯での反応',PULLBACK:'押し戻り',TWO_BAR_RESTART:'2本再始動',
    M3_PULLBACK_HOLD:'2本再始動',DISPLACEMENT:'構造突破'};
  const endings={DIRECTIONAL_EXIT:'方向別EXIT',OPPOSITE:'反対方向',EXPIRED:'期限切れ',INVALIDATED:'撤回',GAPPED:'欠測',DATA_GAP:'欠測'};
  const defaults=Object.freeze({xm:true,early:true,pe:true,cloud:true,ribbon:true,profile:true,
    zoneLabels:true,weak:false,allFrames:false,counter:false,rank:'B',m1:true,m3:true,
    structure:true,warnings:true,recovery:false,classicMarks:false,showMA:true});
  function preferences(raw){
    const p={...defaults};
    for(const k of Object.keys(p))if(typeof raw?.[k]==='boolean'&&k!=='rank')p[k]=raw[k];
    if(['S','A','B','C'].includes(raw?.rank))p.rank=raw.rank;
    return p;
  }
  // The M1 caution applies only at the original close. A missing parent or
  // incomplete UTC session leaves the event unfiltered.
  function counterFlags(frames,now){
    const m1=frames.m1||[],m5=View.checked(frames.m5||[],300,now,'EXCHANGE_VOLUME');
    const rows=View.rows(m5),flags=new Map();
    let day=-1,amount=0,volume=0,complete=false,previous=null,j=-1;
    for(const b of m1){
      const closed=b.time+60000,session=Math.floor(b.time/86400000);
      if(b.confirmed===false||closed>now)continue;
      if(day!==session){
        day=session;amount=volume=0;complete=b.time===day*86400000;
        previous=null;
      }
      if(previous!=null&&previous+60000!==b.time){
        for(let missing=previous+60000;complete&&missing<b.time;missing+=60000)
          if(Feed.marketOpen('gold',missing))complete=false;
      }
      previous=b.time;
      if(b.volume>0){amount+=(b.high+b.low+b.close)/3*b.volume;volume+=b.volume;}
      while(j+1<m5.length&&m5[j+1].time*1000+300000<=closed)j++;
      if(!complete||volume<=0||!rows[j]?.ready||closed-m5[j].time*1000>=900000)continue;
      if(rows[j].ribbon*(b.close-amount/volume)>0)flags.set(closed,-rows[j].ribbon);
    }
    return flags;
  }
  function normalizeM1(e){
    return {...e,side:e.sideName,type:e.kind,episodeConfirmedAt:e.episodeTime,
      trigger:['','EMA13_RECLAIM_LOCAL_BREAK','RANGE_IMPULSE','CLOUD_TURN_FOLLOWTHROUGH','ZONE_REACTION'][e.reason],
      withdrawalClose:e.boundary};
  }
  function annotate(events,now){
    const id=e=>e.side+'@'+(e.episodeConfirmedAt||e.confirmedAt);
    const ended=new Map();
    for(const e of events)if(e.confirmedAt<=now&&endings[e.type]&&!ended.has(id(e)))ended.set(id(e),e);
    return events.filter(e=>e.type==='SIGNAL'&&e.confirmedAt<=now).map(e=>({...e,end:ended.get(id(e))}));
  }
  function note(e,frame,label){
    const end=e.end;
    return [label,stamp(e.confirmedAt)+'  '+price(e.price),triggers[e.trigger]||e.trigger,
      e.counterReaction?(frame==='M3'?'M3の雲・M5の並びに逆行':'逆行'):null,
      e.reconsider==='BULL'?'戻り売りを再評価・押し目買い候補':e.reconsider==='BEAR'?'押し目買いを再評価・戻り売り候補':null,
      e.alreadyRunning?'直前3本以上が既に同方向・追随注意':null,e.insideOpposingBand?'反対帯内（参考）':null,e.drive?'M5帯内で構造突破（参考）':null,e.nearVWAP?'VWAP付近':null,
      e.withdrawalClose>0?frame+'終値の撤回境界 '+price(e.withdrawalClose):null,
      end?endings[end.type]+' '+stamp(end.confirmedAt)+' '+price(end.price):null].filter(Boolean).join(' ｜ ');
  }
  function signals({candles,minutes,source,prefs,now}){
    if(!source||!prefs.early||!candles.length||!(minutes>0))return [];
    const out=[],step=minutes*60000,groups=new Map();
    const byTime=new Map(candles.map(c=>[c.time,c]));
    function at(t){
      if(minutes<1440)return byTime.get(Math.floor(t/step)*step);
      return candles.find(c=>c.time<=t&&t<c.time+step);
    }
    function add(e,frame,kind){
      const up=e.side==='BULL',isSignal=kind==='initial',isM1=frame==='M1',isWatch=kind==='watch';
      const flat=isWatch&&e.kind==='SQUEEZE'&&e.side==='FLAT';
      if((!flat&&!['BULL','BEAR'].includes(e.side))||!Number.isSafeInteger(e.confirmedAt)||e.confirmedAt>now)return;
      // A watch describes just the current completed 3m bar, never a historical signal.
      if(isWatch&&(e.confirmedAt!==source.m3.through||e.confirmedAt%180000!==0||now-e.confirmedAt>=180000||
        !['STALL','SQUEEZE'].includes(e.kind)||![e.price,e.high,e.low].every(x=>Number.isFinite(x)&&x>0)||
        e.price<e.low||e.price>e.high))return;
      const bar=at(isM1?e.sourceTime:e.confirmedAt)||
        (!isM1&&e.confirmedAt===candles.at(-1).time+step?{time:e.confirmedAt}:null);
      if(!bar)return;
      const tag=(e.counterReaction?' 逆行':'')+(e.reconsider==='BULL'?' 買い注目':e.reconsider==='BEAR'?' 売り注目':'')+(e.alreadyRunning?' 継続':'');
      let label=frame+' '+e.side+' '+e.rank+tag,color=up?UP:DOWN;
      if(kind==='structure'){label='M3 転換'+(up?'↑':'↓');color=TURN;}
      if(kind==='warning'){label='M3 '+e.side+' A!';color='#ad5500';}
      if(kind==='recovery'){label='M3 反転候補'+(up?'↑':'↓');color='#7644aa';}
      if(isWatch){
        label='M3 '+(e.kind==='STALL'?(up?'売り失速':'買い失速'):flat?'収束':up?'収束↑':'収束↓');
        color='#53627d';
      }
      const detail=isWatch?[label,stamp(e.confirmedAt),'終値 '+price(e.price),'直近8本の高値 '+price(e.high)+' 安値 '+price(e.low),
        '観察のみ。売買サインではありません。'].join(' ｜ '):
        note(e,frame,label)+(kind==='warning'?' ｜ 反対帯内の警戒。通常のAとは別です。':'');
      const key=[bar.time,up,kind,tag,e.rank].join('/');
      if(minutes>3&&groups.has(key)){groups.get(key).observations.push(detail);return;}
      const m={time:bar.time/1000,position:up?'belowBar':'aboveBar',shape:isWatch?'circle':isM1?'triangle':'diamond',
        color,text:label,xmKind:kind,frame,confirmedAt:e.confirmedAt,observations:[detail],
        silent:isM1&&isSignal&&!['A','S'].includes(e.rank),priority:isWatch?0:isM1?4:kind==='structure'?6:7};
      // Stabilize the vertical anchor at the completed M3 high/low as on Home.
      // The horizontal coordinate remains the confirmation, never the earlier open.
      if(!isM1&&source.frames?.m1){
        const slice=source.frames.m1.filter(b=>b.time>=e.confirmedAt-180000&&b.time<e.confirmedAt);
        if(slice.length===3&&slice.every((b,i)=>b.time===e.confirmedAt-(3-i)*60000))
          m.anchor=up?Math.min(...slice.map(b=>b.low)):Math.max(...slice.map(b=>b.high));
      }
      groups.set(key,m);out.push(m);
    }
    const accepted=e=>'CBAS'.indexOf(e.rank)>='CBAS'.indexOf(prefs.rank);
    if(minutes===1&&prefs.m1){
      for(const e of annotate(source.m1,now).filter(e=>accepted(e)&&(prefs.counter||!e.counterReaction)).slice(-16).reverse())add(e,'M1','initial');
    }
    const m3=source.m3;
    if(prefs.m3&&m3?.available){
      for(const e of annotate(m3.events,now).filter(accepted).slice(-16).reverse())add(e,'M3','initial');
      if(m3.watch)add(m3.watch,'M3','watch');
      for(const [key,kind] of [['structure','structure'],['warnings','warning'],['recoveries','recovery']]){
        if(!prefs[key==='recoveries'?'recovery':key]||(key==='warnings'&&prefs.rank==='S'))continue;
        for(const e of (m3[key]||[]).filter(e=>e.confirmedAt<=now).slice(-6).reverse())add(e,'M3',kind);
      }
    }
    for(const m of out)if(m.observations.length>1)m.text+=' ×'+m.observations.length;
    return out.sort((a,b)=>a.confirmedAt-b.confirmedAt);
  }
  function prepare(input,view){
    if(!input||!view?.ready)return null;
    const {frames,now}=input,flags=counterFlags(frames,now);
    const m1=view.events.map(e=>({...normalizeM1(e),counterReaction:e.grade<2&&flags.get(e.confirmedAt)===e.side}));
    return {m1,frames,point:input.point,now};
  }
  function markers(base,early,prefs){
    const out=early.slice();
    for(const m of base){
      const upper=m.position==='aboveBar';
      const exit=m.text.includes('EXIT'),p=m.text.startsWith('P '),action=m.text.endsWith('候補');
      if(exit||p){if(!prefs.pe)continue;}
      else if(!action&&!prefs.classicMarks)continue;
      out.push({...m,priority:action?8:p?5:exit?3:1,
        shape:exit||action?'circle':p?'pill':'chevron',
        color:exit?EXIT:p?'#794ba4':action?'#945600':upper?DOWN:UP});
    }
    return out.sort((a,b)=>a.time-b.time);
  }
  function triangle(ctx,x,y,r,direction){
    ctx.moveTo(x,y-direction*r);ctx.lineTo(x+r,y+direction*r);ctx.lineTo(x-r,y+direction*r);ctx.closePath();
  }
  function paint(canvas,chart,series,candles,markers,{right,bottom,labels=true,occupied=[]}){
    const width=canvas.parentElement.clientWidth,height=canvas.parentElement.clientHeight,ratio=globalThis.devicePixelRatio||1;
    if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){
      canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
      canvas.style.width=width+'px';canvas.style.height=height+'px';
    }
    const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    if(!candles.length||!markers.length||right<20||bottom<20)return [];
    const bars=new Map(candles.map(b=>[b.time/1000,b])),scale=chart.timeScale();
    const points=[],hits=[],counts=new Map(),watches=[];
    ctx.save();ctx.beginPath();ctx.rect(0,0,right,bottom);ctx.clip();
    const size=right<500?10:11;
    ctx.font='600 '+size+'px "Segoe UI","Yu Gothic UI",sans-serif';ctx.textBaseline='middle';
    for(const m of [...markers].sort((a,b)=>b.priority-a.priority||b.time-a.time)){
      const next=m.frame==='M3'&&m.time>candles.at(-1).time/1000;
      const b=next?candles.at(-1):bars.get(m.time);
      const x=next?scale.logicalToCoordinate(candles.length):scale.timeToCoordinate(m.time);
      if(!b||!Number.isFinite(x)||x<0||x>right)continue;
      const up=m.position==='belowBar',sign=up?1:-1,base=series.priceToCoordinate(m.anchor??(up?b.low:b.high));
      if(!Number.isFinite(base))continue;
      const id=m.time+':'+up,index=counts.get(id)||0;counts.set(id,index+1);
      const y=base+sign*(9+index*11);
      if(y<2||y>bottom-2)continue;
      const r=m.shape==='circle'?3:m.shape==='pill'?6:4.5;
      const tip=m.observations?.join('\n')||m.text+' ｜ '+stamp(m.time*1000)+' 始値の足';
      const hit={left:x-r-3,right:x+r+3,top:y-r-3,bottom:y+r+3,description:tip};
      // Fit the watch around the real signal labels, never the reverse.
      if(m.xmKind==='watch'){
        if(labels){watches.push({m,x,y,sign,tip});continue;}
        if(occupied.some(a=>a.left<hit.right&&a.right>hit.left&&a.top<hit.bottom&&a.bottom>hit.top))continue;
      }
      occupied.push(hit);hits.push(hit);points.push({m,x,y,sign,tip,r});
    }
    for(const {m,x,y,sign,r} of [...points].reverse()){
      ctx.fillStyle=m.color;ctx.strokeStyle='white';ctx.lineWidth=1.1;ctx.beginPath();
      if(m.shape==='triangle'||m.shape==='chevron')triangle(ctx,x,y,r,sign);
      else if(m.shape==='diamond'){ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();}
      else ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fill();ctx.stroke();
      if(m.shape==='pill'&&labels){ctx.fillStyle='#fff';ctx.fillText('P',x-3.2,y+.3);}
    }
    if(labels)for(const {m,x,y,sign,tip} of points.concat(watches)){
      if(m.silent||!m.text||m.shape==='pill')continue;
      const text=m.text.replace(' EXIT注意','EXIT'),w=Math.ceil(ctx.measureText(text).width)+8;
      if(w>right-3)continue;
      const left=Math.max(1,Math.min(right-w-1,x-w/2));
      for(let lane=0;lane<(m.frame==='M3'?6:3);lane++){
        const mid=y+sign*(17+lane*17),top=mid-8;
        if(top<0||top+16>bottom)break;
        if(occupied.some(a=>a.left<left+w+2&&a.right>left-2&&a.top<top+16&&a.bottom>top))continue;
        const box={left,right:left+w,top,bottom:top+16,description:tip};occupied.push(box);hits.push(box);
        ctx.fillStyle=m.frame==='M3'?'rgba(255,255,255,.96)':'rgba(255,255,255,.85)';
        ctx.fillRect(left,top,w,16);
        if(m.frame==='M3'){ctx.fillStyle=m.color;ctx.fillRect(left,top,2,16);}
        ctx.fillStyle=m.color;ctx.fillText(text,left+4,mid+.25);break;
      }
    }
    ctx.restore();return hits;
  }
  return Object.freeze({preferences,prepare,counterFlags,signals,markers,paint,annotate,stamp,note});
});
