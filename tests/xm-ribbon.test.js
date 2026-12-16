const test = require('node:test');
const assert = require('node:assert/strict');
const Feed = require('../market-feed.js');
const Flow = require('../flow-core.js');
const {draw, previousProfile, profileWidth} = require('../xm-ribbon.js');
const DAY = 86400000, M5 = 300000;

function day(start) {
  return Array.from({length: 288}, (_, i) => ({
    time: start + M5 * i, open: 3100, high: 3101 + i % 8, low: 3099 - i % 9,
    close: 3101, volume: i + 1
  })).filter(bar => Feed.marketOpen('gold', bar.time));
}

test('prior UTC M5 profile covers expected market hours and excludes the new UTC day', () => {
  for (const start of [Date.UTC(2026, 11, 16), Date.UTC(2026, 6, 8)]) {
    const bars = day(start);
    assert.equal(bars.length, 276);
    const expected = Flow.profile(bars, 48, bars.length);
    const result = previousProfile(bars.concat({...bars[0], time: start + DAY, volume: 1e9}), start + DAY + M5);
    assert.equal(result.bars, 276);
    assert.equal(result.cutoff, start + DAY);
    assert.equal(result.anchor, bars.at(-1).close);
    assert.equal(result.total, expected.total);
    assert.deepEqual(result.bins, expected.bins);
    assert.equal(result.source, 'PREVIOUS_UTC_M5');
  }
});

test('falls back for missing, duplicate, invalid, unconfirmed or partial Sunday data', () => {
  const start = Date.UTC(2026, 11, 16), bars = day(start);
  for (const x of [null, [], bars.slice(1), [...bars, bars.at(-1)], [...bars].reverse()]) {
    assert.equal(previousProfile(x, start + DAY), null);
  }
  for (const bad of [{confirmed: false}, {volume: 0}, {open: 3200}, {close: NaN}, {time: start + 1000}]) {
    assert.equal(previousProfile([{...bars[0], ...bad}, ...bars.slice(1)], start + DAY), null);
  }
  const sun = Date.UTC(2026, 11, 13);
  assert.equal(previousProfile(day(sun), sun + DAY), null);
});

function harness(width = 350, range = null, paint = draw) {
  const fills = [], strokes = [], labels = [], xs = [], rects = [], clears = [];
  let path;
  const ctx = {
    save() {}, restore() {}, setTransform() {}, clip() {}, closePath() {}, setLineDash() {},
    rect(...r) { rects.push(r); },
    clearRect(...r) { clears.push(r); },
    beginPath() { path = []; },
    moveTo(x,y) { path.push(['M',x,y]); },
    lineTo(x,y) { path.push(['L',x,y]); },
    fill() { fills.push({ink:this.fillStyle,path}); },
    stroke() { strokes.push({ink:this.strokeStyle,path}); },
    fillRect(x,y,w,h) { fills.push({ink:this.fillStyle,x,y,w,h}); },
    fillText(text,x,y,w) { labels.push({text,x,y,w}); }
  };
  const canvas = {
    parentElement: {clientWidth: width + 73, clientHeight: 420},
    style: {}, getContext: () => ctx
  };
  const scale = {
    width: () => width, height: () => 24, getVisibleRange: () => range,
    timeToCoordinate(t) { xs.push(t); return xs.length * 5; }
  };
  const series = {priceToCoordinate: p => (3110 - p) * 4};
  const render = (candles, flow, options) => paint(canvas, {timeScale: () => scale}, series, candles, flow, options);
  return {render, fills, strokes, labels, xs, rects, clears};
}

test('ribbon uses eight traces and a single fill per run, segmented around missing rows or forming candles', () => {
  const c = day(Date.UTC(2026, 11, 16)).slice(0, 8);
  c[7].confirmed = false;
  const lines = Object.fromEntries(Flow.PERIODS.map((p, i) => [p, c.map((_, j) => 3100 + (j < 4 ? 1 : -1) * i)]));
  const history = c.map((b,i) => ({time:b.time, ribbon:i < 4 ? -1 : 1}));
  lines[144][2] = null;
  const chart = harness();
  chart.render(c, {lines, history, periods:Flow.PERIODS});
  assert.equal(chart.strokes.length, 8);
  assert.equal(chart.strokes.at(-1).path.filter(([op]) => op === 'M').length, 2);
  assert.ok(!chart.strokes.at(-1).path.some(([, x]) => x === 15 || x === 40));
  assert.equal(chart.fills.length, 3);
  assert.ok(chart.fills[0].ink !== chart.fills.at(-1).ink);
  assert.deepEqual(chart.rects[0], [0,0,350,396]);
  assert.ok(chart.fills.every(f => f.path.every(([,x,y]) => Number.isFinite(x) && Number.isFinite(y))));
});

test('draws only visible candles plus neighbours and honors each overlay switch', () => {
  const bars = day(Date.UTC(2026, 11, 16));
  const range = {from:bars[190].time/1000, to:bars[200].time/1000};
  const lines = Object.fromEntries(Flow.PERIODS.map((p,i) => [p, bars.map(() => 3100 + i)]));
  const history = bars.map(b => ({time:b.time, ribbon:-1}));
  const flow = {lines, history, periods:Flow.PERIODS, profile:Flow.profile(bars)};
  const chart = harness(850, range);
  chart.render(bars, flow, {cloud:false});
  assert.equal(chart.xs.length, 13);
  assert.equal(chart.strokes.length, 8);
  assert.equal(chart.fills.length, 0); // Current profile hidden while panned back.
  const onlyFill = harness();
  onlyFill.render(bars, flow, {ribbon:false, profile:false});
  assert.equal(onlyFill.strokes.length, 0);
  assert.equal(onlyFill.fills.length, 1);
  onlyFill.render([], null);
  assert.equal(onlyFill.clears.length, 2);
});

test('mobile and desktop profile labels stay separate and within the reserved strip', () => {
  const start = Date.UTC(2026, 11, 16), bars = day(start), p = previousProfile(bars, start + DAY);
  for (const width of [280, 560, 1100]) {
    const chart = harness(width);
    chart.render(bars, {profile:null}, {previous:p});
    assert.match(chart.labels[0].text, /前日VP UTC/);
    for (const key of ['VAH', 'POC', 'VAL']) {
      assert.ok(chart.labels.some(l => l.text.includes(key)));
      assert.ok(chart.labels.some(l => l.text.includes(p[key.toLowerCase()].toFixed(2))));
    }
    const ys = chart.labels.map(l => l.y).sort((a,b) => a-b);
    assert.ok(ys.slice(1).every((y, i) => y - ys[i] >= 11));
    assert.ok(chart.labels.every(l => l.x - l.w / 2 >= width - profileWidth(width) && l.x + l.w / 2 <= width));
    assert.ok(chart.fills.every(b => b.x >= width - profileWidth(width) && b.x + b.w <= width));
  }
  const chart = harness();
  chart.render(bars, {profile:Flow.profile(bars)}, {labels:false});
  assert.equal(chart.labels.length, 0);
  chart.render(bars, {profile:Flow.profile(bars)});
  assert.equal(chart.labels[0].text, '直近96本');
});

test('browser global can draw the previous UTC M5 histogram on a higher timeframe', () => {
  const vm = require('node:vm'), fs = require('node:fs');
  const browser = {MultiAnalyzerFeed: Feed, MultiAnalyzerFlow: Flow};
  vm.runInNewContext(fs.readFileSync(require.resolve('../xm-ribbon.js'), 'utf8'), browser);
  const start = Date.UTC(2026, 11, 16);
  const previous = browser.MultiAnalyzerXmRibbon.previousProfile(day(start), start + DAY);
  assert.equal(previous.poc, previousProfile(day(start), start + DAY).poc);
  const chart = harness(950, {from:start/1000-86400, to:start/1000}, browser.MultiAnalyzerXmRibbon.draw);
  chart.render([{time:start, close:3100}], {}, {previous});
  assert.equal(chart.labels[0].text, '前日VP UTC');
});
