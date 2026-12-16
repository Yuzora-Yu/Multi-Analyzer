/* Home.25 chart overlay for closed Bybit candles. Display only, no signal inputs. */
(function(root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./early-alert-core') : root.MultiAnalyzerEarly,
    node ? require('./zone-importance') : root.MultiAnalyzerZoneImportance,
    node ? require('./market-feed') : root.MultiAnalyzerFeed);
  if (node) module.exports = api;
  else root.MultiAnalyzerXmZones = api;
})(globalThis, function(Early, Importance, Feed) {
  'use strict';
  const MINUTE = 60000, DAY = 1440 * MINUTE;
  // Native pool order matters for equal priorities and distances. Only sweeps age out.
  const pools = [['m15',15,32],['h1',60,24],['h4',240,12],['m5',5,96],['d1',1440,12],['m1',1,480]];
  const states = ['消耗','反応待ち','押し返し','未接触'];
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const touch = (z, b) => b.low <= z.high && b.high >= z.low;
  const penetration = (z, b) => clamp((z.side > 0 ? z.high-b.low : b.high-z.low) / (z.high-z.low), 0, 1);
  const distance = (z, price) => Math.max(z.low-price, price-z.high, 0);

  // MAVisualCore.mqh. Keep the formation grade independent from later visits.
  function score(framePoints, activity, matchedTime, bodyATR, structure, kind) {
    const volume = Math.max(0, (activity ?? 0) - 1), body = Math.max(0, (bodyATR ?? 0) - .8);
    return .25 * framePoints + Math.min(matchedTime ? 8 : 5, volume * (matchedTime ? 5 : 3)) +
      Math.min(6, 4 * body) + (structure ? 10 : 0) - (kind === 'SWEEP' ? 4 : 0);
  }
  function grade(value) {
    return value >= 26 ? 'S' : value >= 20 ? 'A' : value >= 15 ? 'B' : value >= 10 ? 'C' : 'D';
  }
  function condition(visits, depth, rebound) {
    if (depth >= .8 || (visits >= 2 && depth >= .55 && rebound < .5)) return 0;
    if (rebound >= 1 && depth <= .7) return 2;
    return visits === 0 && depth <= 0 ? 3 : 1;
  }

  // Web time basis is UTC, volume is exchange volume. Never include the formation bar
  // or its successors in the baseline. Missing history falls back to the prior 21 bars.
  function sameTime(c, i, minutes) {
    if (minutes >= 1440 || !(c[i].volume > 0) || !Number.isFinite(c[i].volume)) return null;
    const weekend = t => [0,6].includes((Math.floor(t / DAY) + 4) % 7);
    const samples = [], t = c[i].time;
    for (let j = i-1; j >= 0 && samples.length < 20; j--) {
      const b = c[j];
      if (b.time % DAY === t % DAY && weekend(b.time) === weekend(t) &&
          Number.isFinite(b.volume) && b.volume > 0) samples.push(b.volume);
    }
    if (samples.length < 5) return null;
    samples.sort((a,b) => a-b);
    const m = samples.length >> 1;
    return c[i].volume / (samples.length % 2 ? samples[m] : (samples[m-1]+samples[m]) / 2);
  }

  // An unknown gap could contain a withdrawal. Rebuild from the complete suffix
  // in that case, without discarding independent, healthy parent timeframes.
  function source(rows, minutes, now) {
    if (!Array.isArray(rows)) return null;
    const step = minutes * MINUTE;
    const c = rows.filter(b => b && b.confirmed !== false && b.time + step <= now);
    if (c.length < 60) return null;
    let start = 0;
    for (let i = c.length-1; i >= 0; i--) {
      const stamp = c[i].time, end = i+1 < c.length ? c[i+1].time : now - step + 1;
      if (!Number.isSafeInteger(stamp) || stamp <= 0 || stamp % (minutes === 1440 ? 3600000 : step)) return null;
      if (i+1 < c.length && end <= stamp) return null;
      // Feed's D1 anchor shifts by an hour at the US DST weekend.
      for (let t = stamp+step; t < end - (minutes === 1440 ? 3600000 : 0); t += step) {
        if (Feed.barExpected('gold', t, minutes)) { start = i+1; break; }
      }
      if (start) break;
    }
    return c.length-start >= 60 ? Importance.prepare(c.slice(start), minutes) : null;
  }

  function assess(facts, raw, zone, tail) {
    const {candles:c, minutes, atr} = facts;
    const q = Importance.evaluate(facts, zone, raw.index);
    if (!q.available || q.retired) return null;
    const {relativeVolume, bodyATR, structureBreak} = q.formation;
    const matched = sameTime(c, zone.kind === 'FVG' ? raw.index-1 : raw.index, minutes);
    const activity = matched ?? relativeVolume;
    const formation = score(q.parts.timeframe, activity, matched != null, bodyATR, structureBreak, zone.kind);
    let depth = 0, rebound = 0, visited = -1, inside = false;
    for (let i = raw.index+1; i < c.length; i++) {
      const touched = touch(zone, c[i]);
      if (touched && !inside) visited = i;
      inside = touched;
      depth = Math.max(depth, penetration(zone, c[i]));
    }
    if (visited > 0 && atr[visited-1] > 0) {
      const edge = zone.side > 0 ? zone.high : zone.low;
      for (let i = visited; i < Math.min(visited+3, c.length); i++)
        rebound = Math.max(rebound, zone.side * (c[i].close-edge) / atr[visited-1]);
    }
    // On M1 only, continue counting distinct visits since the last parent close.
    // A minute wick can consume an FVG but cannot invalidate a parent OB at close.
    let visits = raw.visits;
    const through = q.current.observedThrough;
    for (const b of tail) {
      if (b.time + MINUTE === through) inside = b.time >= zone.formedAt && touch(zone,b);
      if (b.time < through) continue;
      const touched = touch(zone,b);
      if (touched && !inside) { visits++; rebound = 0; }
      inside = touched;
      depth = Math.max(depth, penetration(zone,b));
    }
    if (zone.kind === 'FVG' && depth >= 1) return null;
    const state = condition(visits, depth, rebound);
    return {...zone, formation, grade:grade(formation), state, condition:states[state],
      activity, matchedTime:matched != null, bodyATR, structureBreak, visits, depth, rebound,
      priority:formation + [-10,0,3,1][state]};
  }

  function describe(z) {
    const activity = z.activity == null ? '未取得' : z.activity.toFixed(2)+'倍（'+(z.matchedTime?'UTC同時刻中央値':'直前21本平均')+'比）';
    const invalidation = z.side > 0 ? z.low.toFixed(2)+'未満' : z.high.toFixed(2)+'超';
    return [
      z.label+'　'+z.condition+'・再訪'+z.visits+'回',
      '形成 '+new Date(z.formedAt+9*3600000).toISOString().slice(0,16).replace('T',' ')+' JST',
      '形成時出来高 '+activity+'・構造突破 '+(z.structureBreak?'あり':'未確認'),
      '最大侵入 '+Math.round(100*z.depth)+'%・押し返し '+z.rebound.toFixed(2)+' ATR',
      z.frame+'終値 '+invalidation+'で撤回'+(z.kind==='FVG'?'、全充足でも失効':''),
      z.groups > 1 ? '重なる'+z.groups+'帯の範囲 '+z.coverLow.toFixed(2)+'–'+z.coverHigh.toFixed(2) : '',
      z.gap == null ? '' : z.gap > 0 ? '次の帯まで '+z.gap.toFixed(2) : '次の帯まで空きなし'
    ].filter(Boolean).join('\n');
  }

  function select(candidates, price) {
    const result = [];
    for (const side of [-1, 1]) {
      const sorted = candidates.filter(z => z.side === side && (side > 0 ? z.low <= price : z.high >= price))
        .sort((a,b) => b.priority-a.priority || distance(a,price)-distance(b,price));
      const chosen = [];
      for (const z of sorted) {
        // Do not merge adjacent bands, opposite directions, or broaden the representative.
        const owner = chosen.find(b => z.low < b.high && z.high > b.low);
        if (owner) {
          owner.coverLow = Math.min(owner.coverLow, z.low);
          owner.coverHigh = Math.max(owner.coverHigh, z.high);
          owner.groups++;
        } else chosen.push({...z, coverLow:z.low, coverHigh:z.high, groups:1});
      }
      chosen.sort((a,b) => side > 0 ? b.high-a.high : a.low-b.low);
      let previous = side > 0 ? Infinity : -Infinity;
      for (const [i,z] of chosen.entries()) {
        z.order = i+1;
        z.title = (side > 0 ? '買' : '売')+z.order+' ['+z.grade+'] '+z.frame+' '+z.kind;
        z.label = z.title+' '+z.low.toFixed(2)+'–'+z.high.toFixed(2);
        previous = side > 0 ? Math.min(previous,z.coverLow) : Math.max(previous,z.coverHigh);
        const rest = chosen.slice(i+1);
        z.gap = !rest.length ? null : Math.max(0,side > 0
          ? previous-Math.max(...rest.map(b=>b.coverHigh)) : Math.min(...rest.map(b=>b.coverLow))-previous);
        z.description = describe(z);
        result.push(z);
      }
    }
    return result;
  }

  function prepare({frames={}, now=Date.now(), price, context, intervalMinutes=1, allFrames=false, showWeak=false}={}) {
    const empty = reason => ({available:false, reason, bands:[], retired:[]});
    if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(now) || now <= 0 || now > 8.64e15)
      return empty('基準価格待ち');
    if (!Feed.collectionPolicy('gold',now).allowed || context?.available === false ||
        (context?.sourceGeneratedAt != null && (now < context.sourceGeneratedAt || now-context.sourceGeneratedAt > 20*MINUTE)))
      return empty('休場または有効な判定待ち');
    const candidates = [], retired = [], used = [];
    const m15 = source(frames.m15,15,now);
    const m1 = intervalMinutes === 1 || allFrames ? source(frames.m1,1,now) : null;
    const tail = intervalMinutes === 1 ? m1 : null;
    for (const [key,minutes,age] of pools) {
      if ((!allFrames && minutes < intervalMinutes) || (minutes===1440 && intervalMinutes<60)) continue;
      const facts = key==='m15' ? m15 : key==='m1' ? m1 : source(frames[key],minutes,now);
      if (!facts) continue;
      const {candles:c, step} = facts, frame = key.toUpperCase(), ended = [];
      used.push(frame);
      // Reuse the existing generated MAAnalyze port, including the native retirement rules.
      const native = Early.zones([[c.map(b=>({...b,time:b.time/1000})), minutes*60, frame]]);
      for (const raw of native) {
        const z = {frame, minutes, side:raw.side, direction:raw.side>0?'LONG':'SHORT',
          low:raw.low, high:raw.high, kind:['OB','FVG','SWEEP'][raw.kind], formedAt:raw.formed*1000};
        if (!raw.active) {
          const retiredAt = raw.retiredAt*1000;
          if (retiredAt > z.formedAt && c.at(-1).time+step-retiredAt <= age*step)
            ended.push({...z, retiredAt, retiredReason:raw.retiredReason});
          continue;
        }
        if (z.kind === 'SWEEP' && (c.length-1-raw.index > age ||
          (m15 && distance(z, m15.candles.at(-1).close) > m15.atr.at(-1)*8))) continue;
        const candidate = assess(facts,raw,z,minutes>1 && tail ? tail.candles : []);
        if (candidate && (showWeak || candidate.grade !== 'D')) candidates.push(candidate);
      }
      retired.push(...ended.reverse().sort((a,b)=>b.retiredAt-a.retiredAt).slice(0,3));
    }
    if (!used.length) return empty('確定足の履歴待ち');
    return {available:true, intervalMinutes, price, frames:used, bands:select(candidates,price), retired};
  }

  // Use the pane's current coordinate system and clip above the price/time axes.
  // An earlier formation off the left of chart history is still an active zone.
  function mapTime(scale, bars, step, time) {
    if (time < bars[0].time) return 0;
    let lo = 0, hi = bars.length;
    while (lo < hi) {
      const mid = (lo+hi) >> 1;
      if (bars[mid].time < time) lo = mid+1;
      else hi = mid;
    }
    const at = i => scale.timeToCoordinate(Math.floor(bars[i].time / 1000));
    if (lo < bars.length && bars[lo].time === time) return at(lo);
    const prev = bars[lo-1], x = at(lo-1);
    if (!Number.isFinite(x)) return null;
    if (lo === bars.length) {
      if (time > prev.time+step) return null;
      const end = scale.logicalToCoordinate?.(lo);
      return Number.isFinite(end) ? x+(end-x)*(time-prev.time)/step : x;
    }
    const next = at(lo);
    if (!Number.isFinite(next)) return null;
    return x+(next-x)*Math.min(1,(time-prev.time)/step);
  }

  const ink = z => z.side > 0 ? '#00675c' : '#9b381d';
  function fill(z) {
    // Approximate Home.25's white-background swatches with transparency over candles.
    // Condition dominates shade, with a small adjustment for formation grade.
    const weight = ({D:.75,C:.9,B:1,A:1.05,S:1.1})[z.grade];
    return z.side > 0 ? 'rgba(64,162,206,'+[.088,.18,.39,.28][z.state]*weight+')'
      : 'rgba(225,122,76,'+[.09,.196,.436,.30][z.state]*weight+')';
  }
  function draw(canvas,chart,series,candles,prepared,visible=true,options={}) {
    if (!canvas?.parentElement) return [];
    const width=canvas.parentElement.clientWidth, height=canvas.parentElement.clientHeight;
    const dpr=globalThis.devicePixelRatio || 1;
    const w=Math.round(width*dpr), h=Math.round(height*dpr);
    if (canvas.width!==w || canvas.height!==h) { canvas.width=w; canvas.height=h; }
    canvas.style.width=width+'px'; canvas.style.height=height+'px';
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,w,h);
    if (!visible || !prepared?.available || !chart || !series || !candles?.length) return [];
    const scale=chart.timeScale(), step=prepared.intervalMinutes*MINUTE;
    const right=options.right ?? scale.width?.() ?? width-72;
    const bottom=options.bottom ?? (height-(scale.height?.() ?? 30));
    if (right<1 || bottom<1) return [];
    const profile=options.profileWidth ?? clamp(Math.round(right*.135),52,90);
    const edge=right-profile-5, labels=[], occupied=options.occupied || [], targets=[];
    ctx.save(); ctx.scale(dpr,dpr); ctx.beginPath(); ctx.rect(0,0,right,bottom); ctx.clip();

    function paint(z,historical) {
      const top=series.priceToCoordinate(z.high), low=series.priceToCoordinate(z.low);
      if (![top,low].every(Number.isFinite) || low<0 || top>bottom) return;
      const x=mapTime(scale,candles,step,z.formedAt);
      const end=historical ? mapTime(scale,candles,step,z.retiredAt) : right;
      if (![x,end].every(Number.isFinite) || x>=right || end<=0 || x>=end) return;
      const size=Math.max(1,low-top);
      if (historical) {
        ctx.lineWidth=1; ctx.strokeStyle=z.side>0?'#7e8b9a':'#9c847b';
        ctx.setLineDash([2,3]); ctx.strokeRect(x,top,end-x,size); ctx.setLineDash([]);
        return;
      }
      ctx.fillStyle=fill(z); ctx.fillRect(x,top,end-x,size);
      if ((z.grade==='A' || z.grade==='S') && z.state!==0) {
        ctx.lineWidth=z.grade==='S'?2:1; ctx.strokeStyle=ink(z); ctx.strokeRect(x,top,end-x,size);
      }
      targets.push({z,x,y:(Math.max(0,top)+Math.min(bottom,low))*.5});
    }
    if (options.retired) for (const z of prepared.retired) paint(z,true);
    for (const z of prepared.bands) paint(z,false);

    if (options.labels!==false && edge>48) {
      const latest=scale.timeToCoordinate(Math.floor(candles.at(-1).time/1000));
      const room=Number.isFinite(latest) ? edge-latest-6 : 0;
      const narrow=right<480, leftSide=room<80 && narrow;
      ctx.font='600 '+(narrow?'10':'11')+'px "Yu Gothic UI", Meiryo, sans-serif';
      ctx.textBaseline='middle';
      const collides=box=>occupied.some(b=>box.left<b.right+3 && box.right>b.left-3 &&
        box.top<b.bottom+2 && box.bottom>b.top-2);
      targets.sort((a,b)=>a.z.order-b.z.order || b.z.priority-a.z.priority);
      for (const {z,x,y} of targets) {
        const digits=options.digits ?? 2;
        const range=z.low.toFixed(digits)+'–'+z.high.toFixed(digits);
        const measure=s=>Math.ceil(ctx.measureText(s).width)+10;
        const full=z.title+' '+range;
        const lines=measure(full)<=room || (!narrow && room<80) ? [full] :
          measure(range)<=room ? [z.title,range] : [z.title];
        const boxWidth=Math.max(...lines.map(measure)), boxHeight=lines.length*14+4;
        if (boxWidth>edge-10) continue;
        const left=leftSide?5:edge-boxWidth-2, rightEdge=left+boxWidth;
        let box=null;
        for (const delta of [0,1,-1,2,-2,3,-3]) {
          const top=clamp(Math.round(y-boxHeight/2)+delta*(boxHeight+3),3,bottom-boxHeight-3);
          const attempt={left,right:rightEdge,top,bottom:top+boxHeight};
          if (top>=3 && !collides(attempt)) { box=attempt; break; }
        }
        if (!box) continue;
        const anchor=leftSide ? rightEdge : left;
        if (Math.abs(box.top+boxHeight/2-y)>3 && (!leftSide || x<=anchor+8)) {
          ctx.strokeStyle='#758da9b0'; ctx.lineWidth=1; ctx.beginPath();
          ctx.moveTo(anchor,box.top+boxHeight/2);
          ctx.lineTo(leftSide?Math.max(x,anchor+8):Math.max(x,anchor-8),y); ctx.stroke();
        }
        ctx.fillStyle='rgba(255,255,255,.91)'; ctx.fillRect(left,box.top,boxWidth,boxHeight);
        ctx.fillStyle=ink(z);
        ctx.fillRect(left,box.top+2,2,boxHeight-4);
        lines.forEach((line,i)=>ctx.fillText(line,left+5,box.top+9+i*14));
        labels.push({...box,label:z.label,description:z.description});
        occupied.push(box);
      }
    }
    ctx.restore();
    return labels;
  }
  return Object.freeze({prepare,draw});
});
