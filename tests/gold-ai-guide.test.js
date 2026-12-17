'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../review-pack');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n').trim();
const guide = read('gold-ai-guide.txt');
const url = 'https://yuzora-yu.github.io/Multi-Analyzer/gold-ai-guide.txt';
const end = '〔GOLD分析ガイド 終了〕';

function fixture(mode = 'latest', asset = 'gold') {
  const capturedAt = Date.UTC(2026, 0, 5, 3);
  return {
    capturedAt, mode, errors: [{asset, tf: '4h', error: 'HTTP 503'}],
    assets: [{asset, snapshot: {id: 'synthetic-id', settings: {now: capturedAt}},
      signal: {state: 'NO_TRADE', actionable: false, vetoes: ['synthetic veto']}}]
  };
}

test('Web, MT5 and the AI index point at the same reusable public guide', () => {
  assert.ok(read('llms.txt').includes(url));
  for (const name of ['index.html', 'mt5.html']) {
    assert.match(read(name), /<a\b[^>]*href="gold-ai-guide\.txt"/);
  }
  // The public instructions should contain neither a dated market call nor private export details.
  assert.doesNotMatch(guide, /https?:\/\/|[\w.+-]+@[\w.-]+\.\w+|[A-Z]:\\|\.runtime\b|MT5-GOLD-(?:auto|manual)|[a-f0-9]{32}\b/i);
  assert.doesNotMatch(guide, /\b\d{4}\.\d{1,3}\b|口座番号|チケット番号|約定番号|(?:ロット|lots?)\s*[\d.]+/i);
});

test('the guide teaches independent top-down review and gives a two-stage response template', () => {
  assert.ok(guide.endsWith(end));
  assert.match(guide, /利用者の希望方向.*結論を決めない/);
  assert.match(guide, /最も強い反証/);
  assert.match(guide, /D1・H4.*起点/);
  assert.match(guide, /H4・H1.*支持・抵抗/);
  assert.match(guide, /M15.*レンジ/);
  assert.match(guide, /M5.*M3・M1.*時機/);
  assert.match(guide, /当日VWAP.*欠測/);
  assert.match(guide, /m3Available.*m3Events.*confirmedServerTime/);
  assert.match(guide, /m3Focus.*active.*ready.*WATCH.*breakoutPopupEnabled/);
  assert.match(guide, /M1の反発単独では失敗扱いにしない.*60分・120分.*逆行幅/);
  assert.match(guide, /後付けしない/);
  assert.match(guide, /最初の重要な壁.*SL幅/);
  assert.match(guide, /既存SLを広げない/);
  const template = guide.split('## AI回答テンプレート')[1];
  assert.match(template, /【速報】.*【詳細】.*M3未確認.*M1｜補助.*前案の照合.*# 現在の方針.*見送り.*保有分/s);
  assert.deepEqual([...template.matchAll(/^\| ([DHM]\d+) \|/gm)].map(m => m[1]),
    ['D1', 'H4', 'H1', 'M15', 'M5', 'M3', 'M1']);
});

test('fetches only the static guide without snapshot or credentials and accepts CRLF', async () => {
  const calls = [];
  const result = await R.loadGoldGuide(async (file, init) => {
    calls.push({file, init});
    return new Response(guide.replace(/\n/g, '\r\n') + '\r\n');
  });
  assert.equal(result, guide);
  assert.equal(calls.length, 1);
  const [{file, init}] = calls;
  assert.equal(file, 'gold-ai-guide.txt');
  assert.equal(init.method ?? 'GET', 'GET');
  assert.equal(init.body, undefined);
  assert.equal(init.credentials, 'omit');
  assert.equal(init.mode, 'same-origin');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.redirect, 'error');
});

test('full guide precedes the unmodified Web evidence, with distinct latest and archive context', () => {
  for (const mode of ['latest', 'archived']) {
    const pack = fixture(mode);
    const original = structuredClone(pack);
    const result = R.prompt(pack, guide);
    assert.ok(result.startsWith(guide + '\n'));
    assert.equal(result.split(end).length, 2);
    assert.ok(result.includes(url));
    const data = result.slice(guide.length);
    assert.match(data, mode === 'archived' ? /過去保存。保存当時/ : /固定した比較データ/);
    assert.match(data, /Web標準の6足にM3サインは含まれません/);
    assert.match(data, /未取得 gold\/4h HTTP 503/);
    assert.match(data, /synthetic veto/);
    assert.match(data, /snapshot=synthetic-id/);
    assert.deepEqual(pack, original);
  }
  assert.doesNotMatch(R.prompt(fixture('archived', 'other'), guide), /gold-ai-guide\.txt|GOLD分析ガイド/);
});

test('failed, redirected-to-HTML and incomplete guides fall back to local instructions and retain evidence', async () => {
  const pack = fixture();
  const fallback = R.prompt(pack);
  assert.ok(fallback.includes(url));
  assert.match(fallback, /要約.*独立判断.*【速報】.*【詳細】.*M3欠測.*# 現在の方針/s);
  assert.match(fallback, /未取得 gold\/4h HTTP 503/);
  for (const fetcher of [
    async () => { throw new Error('offline'); },
    async () => new Response(guide, {status: 503}),
    async () => new Response('<html>index</html>'),
    async () => new Response(guide.replace('## AI回答テンプレート', '')),
    async () => new Response(guide.slice(0, -end.length)),
    async () => new Response(guide + '\nextra payload')
  ]) {
    const loaded = await R.loadGoldGuide(fetcher);
    assert.equal(loaded, '');
    assert.equal(R.prompt(pack, loaded), fallback);
  }
});
