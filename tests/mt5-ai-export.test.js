'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Run the indicator's pure MQL functions with UTF-16 string operations and
// integer time division. No terminal, chart, clock or export files are used.
const core = vm.createContext({
  StringLen: s => s.length,
  StringGetCharacter: (s, i) => s.charCodeAt(i),
  StringSubstr: (s, start, count) => s.slice(start, count === undefined ? undefined : start+count),
  StringFind: (s, part) => s.indexOf(part),
  StringFormat: (format, n) => {
    assert.equal(format, '%04X');
    return n.toString(16).toUpperCase().padStart(4, '0');
  }
});
function load(file, names) {
  const source = fs.readFileSync(require.resolve('../mt5/home/'+file), 'utf8');
  const functions = source.matchAll(/^(?:bool|int|string) (\w+)\(([^)]*)\) \{\r?\n([\s\S]*?)^\}/gm);
  for (const [,name,args,body] of functions) {
    if (!names.includes(name)) continue;
    const params = args.replace(/\b(?:const|bool|int|string|datetime)\s+/g, '');
    const code = body
      .replace(/\b(?:int|string|ushort)\s+/g, 'let ')
      .replace(/StringReplace\((\w+),/g, '$1=$1.replaceAll(')
      .replace(/StringTrimRight\((\w+)\)/g, '$1=$1.trimEnd()')
      .replace(/StringToUpper\((\w+)\)/g, '$1=$1.toUpperCase()')
      .replace(/\(long\)(\w+)\/(\d+)/g, 'Math.trunc($1/$2)')
      .replace(/\(int\)/g, '');
    vm.runInContext('function '+name+'('+params+') {'+code+'}', core, {filename:file});
  }
  for (const name of names) assert.equal(typeof core[name], 'function', name);
}
load('MAInstrumentCore.mqh', ['MAFileSymbol']);
load('MAExportCore.mqh', ['AiFolderPart','AiFolderPath','AiInterval','AiInWindow','AiDue','AiExportName']);

test('AI export accepts relative folders, normalizes separators and preserves Japanese names', () => {
  for (const [input,expected] of [
    ['MultiAnalyzerGold','MultiAnalyzerGold'],
    ['日報\\金 CFD/東京\\','日報/金 CFD/東京'],
    ['A/B/','A/B'], ['COM10/AUXiliary/part.v1','COM10/AUXiliary/part.v1'],
    ['a'.repeat(96),'a'.repeat(96)]
  ]) assert.equal(core.AiFolderPath(input), expected, input);
});

test('AI export rejects rooted, relative traversal, empty, malformed and device paths', () => {
  const invalid = [
    '', '/', '/outside', '\\outside', '\\\\server\\share', '\\\\?\\C:\\tmp', 'C:\\tmp', 'C:tmp',
    '.', '..', '../file', 'A\\..\\B', 'A/./B', 'A//B', 'A//', 'A/../', 'A/ .', 'A/B.',
    ' A', 'A ', 'A/ B', 'A /B', 'a'.repeat(97), 'A/B:stream', 'A/\tB', 'A\nB',
    'CON', 'A/nul.json', 'A/pRn /B', 'aUx', 'CONIN$', 'conout$.txt', 'A/CoM1 /B',
    'A/COM1 .log', 'com9', 'lpt0', 'A/lpt2.txt/B', 'LPT³', 'COM¹.log',
    ...Array.from(':*?"<>|', ch => 'A/B'+ch+'C')
  ];
  for (const input of invalid) assert.equal(core.AiFolderPath(input), '', JSON.stringify(input));
});

test('AI export interval is a whole number of minutes between one minute and one day', () => {
  for (const s of ['1','05','0010','30','60','1439','1440']) assert.equal(core.AiInterval(s), Number(s), s);
  for (const s of ['', '0','0000','1441','9999','10000','-1','+5','1.5','1e2',' 5','5 ','５','30分'])
    assert.equal(core.AiInterval(s), 0, JSON.stringify(s));
});

test('optional JST window includes 07:00 through 01:59 across midnight and excludes 02:00', () => {
  for (const [clock,allowed] of [
    ['06:59:59',false], ['07:00:00',true], ['23:59:59',true],
    ['00:00:00',true], ['01:59:59',true], ['02:00:00',false], ['04:30:00',false]
  ]) {
    const utc = Date.parse('2026-12-15T'+clock+'+09:00')/1000;
    assert.equal(core.AiInWindow(utc, true), allowed, clock);
    assert.equal(core.AiInWindow(utc, false), true, clock);
  }
});

test('AI export is due on the first fresh close, then once per configured interval', () => {
  const t = 1800000000;
  assert(core.AiDue(t, t, 0, 1440));
  assert(core.AiDue(t, t+59, 0, 5));
  assert(!core.AiDue(t, t+59, t, 1));
  assert(!core.AiDue(t+240, t+299, t, 5));
  assert(core.AiDue(t+300, t+302, t, 5));
  assert(core.AiDue(t+86400, t+86400, t, 1440));
  for (const minutes of [-1,0,1441]) assert(!core.AiDue(t, t, 0, minutes));
});

test('AI export skips invalid, future, stale and duplicate closes and never backfills after a gap', () => {
  const t = 1800000000;
  assert(!core.AiDue(0, 1, 0, 1));
  assert(!core.AiDue(t, t-1, 0, 1));
  assert(!core.AiDue(t, t+60, 0, 1));
  assert(!core.AiDue(t, t+2, t+60, 1));
  let previous = t;
  const saved = [];
  for (const elapsed of [300,600,900,1200,1500,1800,1800]) {
    if (core.AiDue(t+elapsed, t+1804, previous, 5)) {
      previous = t+elapsed;
      saved.push(elapsed);
    }
  }
  assert.deepEqual(saved, [1800]);
  assert(!core.AiDue(t+1860, t+1861, previous, 5));
});

test('manual and automatic exports have independent overwrite modes with distinct filenames', () => {
  const name = (stamp, auto, overwrite) => core.AiExportName('日報/金', 'GOLD', 'M5', stamp, auto, overwrite);
  const files = new Set();
  for (const [auto,overwrite,expected] of [
    [false,false,'MT5-GOLD-123-456.json'],
    [false,true,'MT5-GOLD-manual-M5-latest.json'],
    [true,false,'MT5-GOLD-auto-M5-123-456.json'],
    [true,true,'MT5-GOLD-auto-M5-latest.json']
  ]) {
    const first = name('123-456', auto, overwrite);
    assert.equal(first, '日報/金/'+expected);
    assert.equal(first === name('123-457', auto, overwrite), overwrite);
    files.add(first);
  }
  assert.equal(files.size, 4);
});

test('manual and automatic overwrite files are isolated by folder, encoded broker symbol and export scope', () => {
  for (const auto of [false,true]) {
    const name = (folder, symbol, scope) =>
      core.AiExportName(core.AiFolderPath(folder), core.MAFileSymbol(symbol), scope, '123-456', auto, true);
    const first = name('A\\日報', 'XAU/USD', 'M1');
    assert.equal(first, 'A/日報/MT5-XAU~002FUSD-'+(auto?'auto':'manual')+'-M1-latest.json');
    assert.notEqual(first, name('B/日報', 'XAU/USD', 'M1'));
    assert.notEqual(first, name('A/日報', 'XAU/USD', 'M5'));
    assert.notEqual(first, name('A/日報', 'XAU~002FUSD', 'M1'));
    assert.notEqual(first, name('A/日報', 'XAU\\USD', 'M1'));
    assert.match(name('A', '../GOLD\\#', 'M1'), /^A\/MT5-[A-Za-z0-9~]+-(?:auto|manual)-M1-latest\.json$/);
  }
});
