'use strict';
// One explicitly supplied local export, no terminal access. Offset is for the
// broker's wall clock on the observation date, including any DST adjustment.
const {readFileSync} = require('node:fs');
const {confirmedSwings, ema} = require('../strategy-core.js');
const {rangeEvidence} = require('../price-response.js');

const frames = {D1:86400, H4:14400, H1:3600, M15:900, M5:300, M1:60};
const groups = ['大局', '日中', '直近'];
const bands = [
  ['長期 H6〜W1', ['H6','H8','H12','D1','W1']],
  ['中期 M20〜H4', ['M20','M30','H1','H2','H3','H4']],
  ['短期 M1〜M15', ['M1','M2','M3','M4','M5','M6','M10','M12','M15']]
];
const side = x => [-1,0,1].includes(x);
const arrow = n => n === 1 ? '↑' : n === -1 ? '↓' : n === 0 ? '→' : '—';
const dayOf = t => t - t % 86400;
const weekday = day => (day / 86400 + 4) % 7;

// Bridge a known closure (e.g. Friday's D1 on Monday) but flag an absent close
// during scheduled trading. Do not infer holidays from missing prices.
function missingClose(end, cutoff, sessions) {
  if (end >= cutoff) return false;
  if (!sessions.length || cutoff - end > 7 * 86400) return true;
  for (let d = dayOf(end) - 86400; d < cutoff; d += 86400) {
    if (sessions.some(s => s.weekday === weekday(d)
      && d + s.startSeconds < cutoff && d + s.stopSeconds > end)) return true;
  }
  return false;
}

function fresh(data, end, sec) {
  const now = data.exportedServerTime;
  if (!Number.isSafeInteger(end) || end <= 0 || end > now || now-end > sec+(sec>=86400?259200:0)) return false;
  // W1 boundaries follow the broker's calendar, not the Unix epoch Thursday.
  const anchor = sec === 604800 ? end % sec : 0;
  if (end % Math.min(sec,86400)) return false;
  return !missingClose(end, now-(now-anchor)%sec, data.sessions ?? []);
}

function snapshotFrame(data, key) {
  const matches = data.frames.filter(f => f?.frame === key);
  const frame = matches[0];
  const sec = frames[key], now = data.exportedServerTime;
  if (matches.length !== 1 || frame.ready !== true || frame.seconds !== sec || !Array.isArray(frame.bars)) return null;
  const bars = frame.bars.filter(b => b.time + sec <= now);
  const bar = bars.at(-1);
  if (bar?.derivedAvailable !== true || bar.flowReady !== true || !side(bar.ribbon) || !side(bar.direction) || bars.some((b,i) =>
    !Number.isSafeInteger(b.time) || b.time <= 0 || (i && b.time < bars[i-1].time + sec)
    || ![b.open,b.high,b.low,b.close].every(Number.isFinite)
    || b.low <= 0 || b.high < Math.max(b.open,b.close) || Math.min(b.open,b.close) < b.low)) return null;
  if (!fresh(data, bar.time + sec, sec)) return null;

  // The same strict three-left, three-right confirmation as MAFlowCore.
  const {highs, lows} = confirmedSwings(bars.slice(frame.seedStartIndex ?? 0), 3, 3);
  const move = xs => xs.length < 2 ? null : Math.sign(xs.at(-1).price - xs.at(-2).price);
  return {bars, bar, end:bar.time + sec, high:move(highs), low:move(lows)};
}

function cloudCounts(data, rows) {
  if (!Array.isArray(data.extraContext) || !data.extraContext.length) return [];
  function cloud(key) {
    const matches = data.extraContext.filter(x => x?.frame === key);
    if (frames[key]) return matches.length ? null : rows[key]?.bar.ribbon;
    if (matches.length !== 1) return null;
    const x = matches[0], end = x.closedServerTime;
    const sec = {M:60,H:3600,W:604800}[key[0]] * Number(key.slice(1));
    if (x.ready !== true || x.seconds !== sec || !fresh(data,end,sec)
        || !side(x.ribbon) || !side(x.structure)) return null;
    return x.ribbon;
  }
  return ['', '**雲の内訳**', ...bands.map(([name,keys]) => {
    const values = keys.map(cloud);
    const count = n => values.filter(v => v === n).length;
    return `- ${name}　↑${count(1)} ↓${count(-1)} 横${count(0)} 未確認${values.filter(v => !side(v)).length}`;
  })];
}

function vwap(data, m1, through = m1?.end) {
  if (!m1) return null;
  const day = dayOf(data.exportedServerTime);
  const bars = m1.bars.filter(b => b.time >= day && b.time + 60 <= through);
  const starts = (data.sessions ?? []).filter(s => s.weekday === weekday(day)).map(s => s.startSeconds);
  if (!bars.length || bars.at(-1).time + 60 !== through || bars[0].time - day > (starts.length ? Math.min(...starts) : 0)) return null;
  let volume = 0, weighted = 0;
  for (const [i,b] of bars.entries()) {
    if (!Number.isSafeInteger(b.tickVolume) || b.tickVolume <= 0 || (i && b.time !== bars[i-1].time + 60)) return null;
    volume += b.tickVolume;
    weighted += b.tickVolume * (b.high + b.low + b.close) / 3;
  }
  return weighted / volume;
}

// A boundary test is price evidence, not a new signal. Both the web view and
// XM review measure the same displacement, each on its own native closed bars.
function rangeLines(bars, seconds, time, price) {
  if (!bars?.length) return [];
  const end = bars.at(-1).time + seconds, rows = [];
  const signed = n => (n > 0 ? '+' : '') + price(n);
  for (const i of [bars.length-2, bars.length-1]) {
    const r = rangeEvidence(bars,i,seconds,end);
    if (!r) continue;
    for (const key of ['high','low']) {
      const e = r[key];
      if (e.extremeDelta <= 0) continue;
      const level = (r.lookback===1 ? '前足の' : '直前8本の') + (key==='high' ? '高値' : '安値');
      const next = e.nextDelta===null ? '次足未確定' :
        '次足終値の外側幅' + signed(e.nextDelta) + (e.closeDelta<=0 ? '' : e.nextDelta>0 ? '（維持）' : '（維持失敗）');
      rows.push(`M${seconds/60} ${time(r.closedAt)} ${level}${price(e.reference)} ｜ 最大突破幅${price(e.extremeDelta)} 終値の外側幅${signed(e.closeDelta)}、${next}。直前8本の値幅中央値${price(r.medianRange)}`);
    }
  }
  return rows;
}

// Native, closed prices first. Compare each of the last eight closes only with
// levels known before it. A later return through that level is a separate fact.
function m3Prices(data, m1, time, price) {
  const early = data.earlyAlerts, dual = early?.dual;
  if (!dual) return []; // Legacy exports don't record native M3 candles.
  const end = dual.m3CutoffServerTime, unknown = ['', 'M3価格｜未確認（確定履歴・時刻を確認）'];
  if (early.available !== true || dual.m3Available !== true || !Array.isArray(dual.m3Candles)
      || !fresh(data,end,180) || data.exportedServerTime-end >= 180
      || !fresh(data,early.sourceCutoffServerTime,60) || early.sourceCutoffServerTime < end) return unknown;
  const bars = dual.m3Candles.filter(b => b?.time + 180 <= end);
  const n = bars.length;
  if (n < 16 || bars.at(-1).time+180 !== end || bars.some((b,i) =>
    !Number.isSafeInteger(b.time) || b.time <= 0 || b.time % 180 || b.confirmed === false
    || ![b.open,b.high,b.low,b.close].every(Number.isFinite)
    || b.low <= 0 || b.low > Math.min(b.open,b.close) || b.high < Math.max(b.open,b.close)
    || (i && b.time < bars[i-1].time+180)
    || (i > n-16 && b.time !== bars[i-1].time+180))) return unknown;

  const closes = bars.map(b => b.close), last = closes.at(-1);
  const [fast,mid,slow,base] = [5,13,21,144].map(p => ema(closes,p));
  // A session closure can precede the observation window. Don't interpolate
  // across a missing scheduled close when rebuilding the short-term averages.
  const gap = bars.some((b,i) => i && i > n-(144+7) && missingClose(bars[i-1].time+180,b.time,data.sessions ?? []));
  const cloud = i => gap || base[i] == null ? null : Math.sign(fast[i]-base[i]);
  const relative = (close,at) => at == null ? '未確認' : close>at ? '上' : close<at ? '下' : '同値';
  const high = xs => Math.max(...xs.map(b=>b.high)), low = xs => Math.min(...xs.map(b=>b.low));
  const prev = bars.slice(-6,-3), recent = bars.slice(-3);
  const avg = vwap(data,m1,end);
  const lines = ['', `M3価格｜${time(end)} 終値${price(last)}　雲${arrow(cloud(n-1))}　同時点VWAP${avg == null ? '未確認' : price(avg)+'（終値は'+relative(last,avg)+'）'}` +
    `　直近3本と前3本の高値${arrow(Math.sign(high(recent)-high(prev)))} 安値${arrow(Math.sign(low(recent)-low(prev)))}`];
  lines.push(...rangeLines(bars,180,time,price));
  const moves = [];
  for (let i=n-8;i<n;i++) {
    const range = bars.slice(i-8,i), back = range.slice(-3), close = closes[i];
    const up = close > high(back);
    if (!up && close >= low(back)) continue;
    const dir = up ? 1 : -1, extreme = up ? high : low;
    const beyond = level => dir*(close-level)>0;
    const breakout = beyond(extreme(range));
    const resumed = !gap && slow[i] != null && beyond(fast[i]) && dir*(fast[i]-mid[i])>0 && dir*(mid[i]-slow[i])>0
      && back.some((b,j) => b.low <= mid[i-3+j] && b.high >= mid[i-3+j]);
    if (!breakout && !resumed) continue;
    const level = extreme(breakout ? range : back), closed = bars[i].time+180;
    const at = vwap(data,m1,closed);
    const status = i===n-1 ? '今回' : (last-level)*dir<=0 ? '維持できず' :
      closes.slice(i+1).every(x => (x-level)*dir>0) ? '終値維持' : '再突破';
    moves.push({dir, text:`${time(closed)} ${price(close)} ${resumed ? (up?'押し後':'戻り後') : ''}${breakout?8:3}本${up?'高':'安'}${price(level)}${arrow(dir)}` +
      `（雲${arrow(cloud(i))} VWAP${relative(close,at)}・${status}）`});
  }
  for (const dir of [1,-1]) {
    const items = moves.filter(x=>x.dir===dir).slice(-2);
    if (items.length) lines.push(`- ${dir>0?'上':'下'}方向の終値突破（直近8本中、最新2件まで）　${items.map(x=>x.text).join(' ／ ')}`);
  }
  const obs=dual.m3Watch;
  if (obs?.spec==='m3-watch-v1' && obs.isEntry===false && Array.isArray(obs.recent)) {
    const list=obs.recent.filter(w=>{
      const i=n-1-(end-w?.confirmedServerTime)/180;
      if (!Number.isInteger(i) || i<n-10 || i>=n || w.current!==(i===n-1) ||
          (w.kind!=='SQUEEZE' && w.kind!=='STALL') || !['BULL','BEAR','FLAT'].includes(w.side) ||
          (w.kind==='STALL' && w.side==='FLAT') || w.price!==closes[i]) return false;
      const prior=bars.slice(i-7,i+1);
      return prior.length===8 && prior.at(-1).time-prior[0].time===7*180 &&
        w.low===Math.min(...prior.map(b=>b.low)) && w.high===Math.max(...prior.map(b=>b.high));
    }).sort((a,b)=>a.confirmedServerTime-b.confirmedServerTime);
    if(list.length) lines.push('M3観察｜'+list.slice(-2).map(w=>{
      const label=w.kind==='STALL'?(w.side==='BULL'?'売り失速':'買い失速'):
        '収束'+(w.side==='BULL'?'↑':w.side==='BEAR'?'↓':'');
      return time(w.confirmedServerTime)+' '+label+' '+price(w.low)+'〜'+price(w.high)+(w.current?'（今回）':'（過去）');
    }).join(' ／ ')+'　観察のみ');
  }
  return [...lines, ...m3Comparison(dual.m3Events,bars,end,time,price,cloud(n-1))];
}

// Compare only the latest still-open reconstructed episode. Do not include the
// signal candle's high/low or treat a quote, exit or receipt as another entry.
function m3Comparison(events, bars, end, time, price, ribbon) {
  if (!Array.isArray(events)) return [];
  const live = new Map();
  for (const e of events) {
    if (!Number.isSafeInteger(e?.confirmedServerTime) || e.confirmedServerTime>end) continue;
    const key = e.episodeConfirmedServerTime;
    if (e.event==='SIGNAL' && key===e.confirmedServerTime) live.set(key,e);
    else if (e.event!=='LEGACY_UPGRADE') live.delete(key);
  }
  const e = live.get(Math.max(...live.keys()));
  if (!e || !['BULL','BEAR'].includes(e.side) || !['C','B','A','S'].includes(e.rank)) return [];
  const entry = e.confirmedServerTime, dir = e.side==='BULL' ? 1 : -1;
  const i = bars.findIndex(b=>b.time+180===entry);
  if (i<0 || bars[i].close!==e.price || end-entry>3600) return ['M3履歴照合｜時刻・価格の整合を確認できず保留'];
  const label = `M3再構築履歴｜直近の未終了 ${time(entry)} ${e.side} ${e.rank} ${price(e.price)}` +
    (ribbon === -dir ? '（現在のM3雲と逆）' : '')+
    (e.alreadyRunning===true?'　既に3本以上進行・追随注意':e.reconsider===e.side ?
      (dir>0?'　戻り売りを再評価・押し目買い候補':'　押し目買いを再評価・戻り売り候補'):'');
  if (entry===end) return [label+'　点灯後の確定M3なし'];
  const after = bars.slice(i+1);
  if (after.length*180 !== end-entry) return ['M3履歴照合｜欠測のため保留'];
  const moves = after.flatMap(b=>[dir*(b.high-e.price),dir*(b.low-e.price)]);
  const net = dir*(after.at(-1).close-e.price);
  return [`${label}　以後${after.length}本の最大順行${price(Math.max(0,...moves))} 逆行${price(-Math.min(0,...moves))} 終値で${net===0?'同値':(net<0?'逆行':'順行')+price(Math.abs(net))}`];
}

function render(data, offset) {
  if (data.symbol !== 'GOLD' || data.clock !== 'BROKER_WALL_CLOCK_NOT_UTC'
      || !Number.isSafeInteger(data.exportedServerTime) || !Array.isArray(data.frames)) {
    throw Error('GOLDのMT5保存JSONを指定してください。');
  }
  if (!Number.isFinite(offset) || !Number.isInteger(offset*60) || offset < -12 || offset > 14) {
    throw Error('保存時の業者時刻のUTCオフセットを時間単位で指定してください。');
  }
  const now = data.exportedServerTime;
  const jst = t => new Date(1000*(t + (9-offset)*3600)).toISOString().slice(0,19).replace('T',' ');
  const time = t => jst(t).slice(dayOf(t+(9-offset)*3600) === dayOf(now+(9-offset)*3600) ? 11 : 5,16);
  const price = n => n.toFixed(Number.isInteger(data.digits) && data.digits >= 0 && data.digits <= 8 ? data.digits : 2);
  const keyList = Object.keys(frames);
  const rows = Object.fromEntries(keyList.map(k => [k,snapshotFrame(data,k)]));
  const quote = data.connected && Number.isFinite(data.bid) && data.bid > 0 &&
    Number.isSafeInteger(data.quoteTime) && data.quoteTime <= now && now - data.quoteTime < 60;
  const avg = vwap(data, rows.M1);
  const lines = [
    `**GOLD｜${jst(now)} JST 保存**　${quote ? 'Bid '+price(data.bid) : '気配未確認'}`,
    `当日VWAP（確定M1・ティック加重） ${avg == null ? '算出保留' : price(avg)}` +
      (avg != null && quote ? `（乖離 ${data.bid > avg ? '+' : ''}${price(data.bid-avg)}）` : ''),
    ...cloudCounts(data, rows), '',
    '| 区分 | 足 | 確定 JST | 雲 | 高値 | 安値 | P計算方向 |',
    '|---|---|---|:---:|:---:|:---:|:---:|'
  ];
  keyList.forEach((key,i) => {
    const r = rows[key];
    const prefix = `| ${i%2 ? '' : groups[i/2]} | **${key}** |`;
    if (!r) return lines.push(prefix+' 未確認 | — | — | — | — |');
    const closed = time(r.end);
    lines.push(`${prefix} ${closed} | ${arrow(r.bar.ribbon)} | ${arrow(r.high)} | ${arrow(r.low)} | ${r.bar.direction === 0 ? '未定' : arrow(r.bar.direction)} |`);
  });
  lines.push('', '高値・安値は直近2点の確定スイング比較。P計算方向は保存範囲での再計算値で、Pの発生とは別です。');
  const tests = [ ...rangeLines(rows.M15?.bars,900,time,price), ...rangeLines(rows.M5?.bars,300,time,price) ];
  if (tests.length) lines.push('', '確定足の突破幅（外側が正、内側が負）', ...tests);
  const h = data.heldDirection;
  if (h && keyList.includes(h.frame)) {
    const usable = h.ready === true && h.persisted === true && !h.faultBarServerTime && h.seconds === frames[h.frame]
      && rows[h.frame] && h.lastBarServerTime === rows[h.frame].bar.time && side(h.direction);
    const issue = h.faultBarServerTime ? '履歴不一致' : '未確定・更新状況を確認';
    const generation = Number.isSafeInteger(h.generation) && h.generation>0 ? '（復旧後の新系列 #'+h.generation+'）' : '';
    lines.push(`\n**${h.frame}保持方向**　${usable ? (h.direction === 0 ? '未定' : arrow(h.direction))+generation : '⚠ 保留（'+issue+'）'}`);
  }
  lines.push(...m3Prices(data,rows.M1,time,price));
  return lines.join('\n');
}

module.exports = {render};
if (require.main === module) {
  const [, , file, offset] = process.argv;
  if (!file || !offset) throw Error('node mt5/gold-context.cjs <GOLD.json> <broker UTC offset in hours>');
  console.log(render(JSON.parse(readFileSync(file,'utf8')), Number(offset)));
}
