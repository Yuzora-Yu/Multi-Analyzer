'use strict';
// One explicitly supplied local export, no terminal access. Offset is for the
// broker's wall clock on the observation date, including any DST adjustment.
const {readFileSync} = require('node:fs');
const {confirmedSwings} = require('../strategy-core.js');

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

function vwap(data, m1) {
  if (!m1) return null;
  const day = dayOf(data.exportedServerTime);
  const bars = m1.bars.filter(b => b.time >= day);
  const starts = (data.sessions ?? []).filter(s => s.weekday === weekday(day)).map(s => s.startSeconds);
  if (!bars.length || bars[0].time - day > (starts.length ? Math.min(...starts) : 0)) return null;
  let volume = 0, weighted = 0;
  for (const [i,b] of bars.entries()) {
    if (!Number.isSafeInteger(b.tickVolume) || b.tickVolume <= 0 || (i && b.time !== bars[i-1].time + 60)) return null;
    volume += b.tickVolume;
    weighted += b.tickVolume * (b.high + b.low + b.close) / 3;
  }
  return weighted / volume;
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
    const closed = jst(r.end).slice(dayOf(r.end+(9-offset)*3600) === dayOf(now+(9-offset)*3600) ? 11 : 5,16);
    lines.push(`${prefix} ${closed} | ${arrow(r.bar.ribbon)} | ${arrow(r.high)} | ${arrow(r.low)} | ${r.bar.direction === 0 ? '未定' : arrow(r.bar.direction)} |`);
  });
  lines.push('', '高値・安値は直近2点の確定スイング比較。P計算方向は保存範囲での再計算値で、Pの発生とは別です。');
  const h = data.heldDirection;
  if (h && keyList.includes(h.frame)) {
    const usable = h.ready === true && h.persisted === true && !h.faultBarServerTime && h.seconds === frames[h.frame]
      && rows[h.frame] && h.lastBarServerTime === rows[h.frame].bar.time && side(h.direction);
    const issue = h.faultBarServerTime ? '履歴不一致' : '未確定・更新状況を確認';
    const generation = Number.isSafeInteger(h.generation) && h.generation>0 ? '（復旧後の新系列 #'+h.generation+'）' : '';
    lines.push(`\n**${h.frame}保持方向**　${usable ? (h.direction === 0 ? '未定' : arrow(h.direction))+generation : '⚠ 保留（'+issue+'）'}`);
  }
  return lines.join('\n');
}

module.exports = {render};
if (require.main === module) {
  const [, , file, offset] = process.argv;
  if (!file || !offset) throw Error('node mt5/gold-context.cjs <GOLD.json> <broker UTC offset in hours>');
  console.log(render(JSON.parse(readFileSync(file,'utf8')), Number(offset)));
}
