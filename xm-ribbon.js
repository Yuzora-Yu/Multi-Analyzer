/* Home-style presentation of the Web analyzer's closed bars. No market requests. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./flow-core.js'), require('./market-feed.js'));
  } else {
    root.MultiAnalyzerXmRibbon = factory(root.MultiAnalyzerFlow, root.MultiAnalyzerFeed);
  }
})(globalThis, function(Flow, Feed) {
  'use strict';
  const DAY = 86400000, M5 = 300000;
  // MultiAnalyzerGoldHome.ApplyPalette, light chart, EMA5 through EMA144.
  const INK = ['#006c80', '#006aa1', '#1355a6', '#2e459d', '#663a97', '#8d2e86', '#a45000', '#ae311c'];
  const profileWidth = width => Math.min(90, Math.max(52, Math.round(width * .135)));

  // The web chart uses UTC. Keep its day boundary explicit, and never substitute a
  // partial session or a Sunday fragment for the previous day's M5 distribution.
  function previousProfile(m5Bars, asOfMs) {
    if (!Array.isArray(m5Bars) || !Number.isSafeInteger(asOfMs) || asOfMs < DAY || asOfMs > 8640000000000000) return null;
    const cutoff = Math.floor(asOfMs / DAY) * DAY, start = cutoff - DAY;
    if ([0, 6].includes(new Date(start).getUTCDay())) return null;
    const bars = m5Bars.filter(b => b?.time >= start && b.time < cutoff);
    let i = 0;
    for (let hour = start; hour < cutoff; hour += 3600000) {
      // GOLD sessions in market-feed.js open and close on whole hours.
      if (!Feed.marketOpen('gold', hour)) continue;
      for (let time = hour; time < hour + 3600000; time += M5) {
        const b = bars[i++];
        if (!b || b.time !== time || b.confirmed === false ||
            ![b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite) ||
            b.volume <= 0 || b.low <= 0 || b.low > Math.min(b.open, b.close) ||
            b.high < Math.max(b.open, b.close)) return null;
      }
    }
    if (i !== bars.length) return null;
    const p = Flow.profile(bars, 48, bars.length);
    if (!p || p.high <= p.low || !Number.isFinite(p.total)) return null;
    return {...p, source: 'PREVIOUS_UTC_M5', cutoff, bars: i, anchor: bars.at(-1).close};
  }

  function lowerBound(rows, time) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].time < time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function paintRibbon(ctx, scale, series, candles, flow, range, cloud, ribbon) {
    if (!flow.lines || !flow.periods?.length || (!cloud && !ribbon)) return;
    const lines = flow.periods.map(period => flow.lines[period]);
    const from = Number.isFinite(range?.from) ? Math.max(0, lowerBound(candles, range.from * 1000) - 1) : 0;
    const to = Number.isFinite(range?.to) ? Math.min(candles.length, lowerBound(candles, range.to * 1000) + 2) : candles.length;
    const points = [];
    for (let i = from; i < to; i++) {
      const bar = candles[i], row = flow.history?.[i];
      const x = scale.timeToCoordinate(Math.floor(bar.time / 1000));
      if (!Number.isFinite(x) || bar.confirmed === false || row?.time !== bar.time) {
        points.push(null);
        continue;
      }
      const ys = lines.map(line => Number.isFinite(line?.[i]) ? series.priceToCoordinate(line[i]) : null);
      const side = ys.every(Number.isFinite) ? row.ribbon : 0;
      points.push({x, ys, side, top: side && Math.min(...ys), bottom: side && Math.max(...ys)});
    }

    if (cloud) {
      // Home's seven adjacent EMA fills share one colour. Paint their combined
      // envelope once so crossing lines do not darken a translucent overlay.
      for (let i = 0; i < points.length;) {
        const first = points[i];
        if (!first?.side) { i++; continue; }
        let end = i + 1;
        while (end < points.length && points[end]?.side === first.side) end++;
        const last = points[end - 1], prev = points[i - 1], next = points[end];
        ctx.beginPath();
        if (prev?.side) {
          ctx.moveTo((prev.x + first.x) / 2, (prev.top + first.top) / 2);
          ctx.lineTo(first.x, first.top);
        } else ctx.moveTo(first.x, first.top);
        for (let j = i + 1; j < end; j++) ctx.lineTo(points[j].x, points[j].top);
        if (next?.side) {
          ctx.lineTo((last.x + next.x) / 2, (last.top + next.top) / 2);
          ctx.lineTo((last.x + next.x) / 2, (last.bottom + next.bottom) / 2);
        }
        for (let j = end - 1; j >= i; j--) ctx.lineTo(points[j].x, points[j].bottom);
        if (prev?.side) ctx.lineTo((prev.x + first.x) / 2, (prev.bottom + first.bottom) / 2);
        ctx.closePath();
        ctx.fillStyle = first.side > 0 ? 'rgba(25,165,100,.20)' : 'rgba(220,80,95,.20)';
        ctx.fill();
        i = end;
      }
    }
    if (!ribbon) return;
    ctx.lineJoin = 'round';
    for (let k = 0; k < lines.length; k++) {
      ctx.beginPath();
      let joined = false;
      for (const point of points) {
        const y = point?.ys[k];
        if (!Number.isFinite(y)) { joined = false; continue; }
        if (joined) ctx.lineTo(point.x, y);
        else ctx.moveTo(point.x, y);
        joined = true;
      }
      ctx.strokeStyle = INK[k] + (k === 0 || k === lines.length - 1 ? 'd4' : 'af');
      ctx.lineWidth = .9;
      ctx.stroke();
    }
  }

  function paintProfile(ctx, series, p, anchor, right, bottom, labels, caption) {
    if (!p?.bins?.length || right < 120 || bottom < 100) return;
    const max = Math.max(...p.bins.map(bin => bin.volume));
    if (!Number.isFinite(max) || max <= 0) return;
    const span = profileWidth(right), start = right - span;
    const y = price => Number.isFinite(price) ? series.priceToCoordinate(price) : null;
    for (const [i, bin] of p.bins.entries()) {
      if (!(bin.volume > 0)) continue;
      const a = y(bin.high), b = y(bin.low);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const w = (span - 3) * bin.volume / max;
      ctx.fillStyle = i === p.pocIndex ? '#efa943cf' : (bin.high + bin.low) / 2 >= anchor ? '#aec5f5a6' : '#92dcb8a6';
      ctx.fillRect(right - w, Math.min(a, b), w, Math.max(1, Math.abs(a - b) - 1));
    }
    const levels = ['vah', 'poc', 'val'].map(key => ({
      name: key.toUpperCase(), price: p[key], y: y(p[key]), ink: key === 'poc' ? '#8a5700' : '#485d76'
    })).filter(v => Number.isFinite(v.y) && v.y >= 0 && v.y < bottom).sort((a, b) => a.y - b.y);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    for (const v of levels) {
      ctx.strokeStyle = v.ink + (v.name === 'POC' ? 'ae' : '72');
      ctx.beginPath(); ctx.moveTo(0, v.y); ctx.lineTo(right, v.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (!labels) return;
    // Position labels independently from their exact dotted levels. On phones
    // prices go on a second line rather than expanding over recent candles.
    const compact = span < 82, line = compact ? 24 : 15;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = '600 10px sans-serif';
    ctx.fillStyle = '#ffffffed'; ctx.fillRect(start, 2, span, 14);
    ctx.fillStyle = '#354a64'; ctx.fillText(caption, start + span / 2, 9, span - 2);
    let cursor = 18;
    for (const v of levels) {
      v.top = Math.max(cursor, v.y - line / 2);
      cursor = v.top + line + 1;
    }
    cursor = bottom - 1;
    for (let i = levels.length - 1; i >= 0; i--) {
      const v = levels[i], top = Math.min(v.top, cursor - line);
      cursor = top - 1;
      ctx.strokeStyle = v.ink;
      ctx.beginPath(); ctx.moveTo(start, v.y); ctx.lineTo(start + 4, top + line / 2); ctx.stroke();
      ctx.fillStyle = '#ffffffe0'; ctx.fillRect(start + 4, top, span - 5, line);
      ctx.fillStyle = v.ink;
      ctx.font = '600 10.5px "Segoe UI",sans-serif';
      const x = start + span / 2 + 1, value = v.price.toFixed(2);
      if (compact) {
        ctx.fillText(v.name, x, top + 6, span - 6);
        ctx.fillText(value, x, top + 18, span - 6);
      } else ctx.fillText(v.name + ' ' + value, x, top + line / 2, span - 6);
    }
  }

  function draw(canvas, chart, series, candles, flow, options = {}) {
    if (!canvas?.parentElement) return;
    const {clientWidth:w, clientHeight:h} = canvas.parentElement;
    const dpr = globalThis.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.save();
    try {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!w || !h || !chart || !series || !candles?.length || !flow) return;
      const scale = chart.timeScale(), range = scale.getVisibleRange?.();
      const right = Math.min(w, scale.width?.() ?? w - 72), bottom = h - (scale.height?.() ?? 30);
      if (right <= 0 || bottom <= 0) return;
      ctx.beginPath(); ctx.rect(0, 0, right, bottom); ctx.clip();
      const {cloud = true, ribbon = true, profile = true, labels = true, previous = null} = options;
      paintRibbon(ctx, scale, series, candles, flow, range, cloud, ribbon);
      if (!profile) return;
      const p = previous || flow.profile;
      // A D1/H4 timestamp is its open, so the latest visible candle can begin
      // before yesterday's last M5 bar. Hide the profile only on older views.
      if (!p || (Number.isFinite(range?.to) && range.to * 1000 < Math.min(p.end, candles.at(-1).time))) return;
      const caption = previous ? '前日VP UTC' : '直近' + Math.min(candles.length, 96) + '本';
      paintProfile(ctx, series, p, previous?.anchor ?? candles.at(-1).close, right, bottom, labels, caption);
    } finally {
      ctx.restore();
    }
  }
  return {draw, profileWidth, previousProfile};
});
