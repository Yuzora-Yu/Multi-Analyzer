const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

test('UI IDs are unique and all literal app.js references exist', () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate HTML id detected');

  const references = [...app.matchAll(/\$\('([^']+)'\)/g)].map(match => match[1]);
  const idSet = new Set(ids);
  const missing = [...new Set(references)].filter(id => !idSet.has(id));
  assert.deepEqual(missing, []);
});

test('chart viewport is bounded and cannot grow from chart children', () => {
  assert.match(css, /\.app-shell\s*\{[^}]*height:\s*100dvh/s);
  assert.match(css, /\.terminal-main\s*\{[^}]*min-height:\s*0/s);
  assert.match(css, /\.chart-stage\s*\{[^}]*height:\s*100%[^}]*min-height:\s*0/s);
  assert.match(css, /\.chart-container\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0[^}]*contain:\s*strict/s);
  assert.doesNotMatch(css, /chart-container[^}]*height:\s*calc\(100%\s*-\s*59px\)/s);
});

test('chart resize and fit operations are guarded', () => {
  assert.match(app, /state\.chartSize\.width === width && state\.chartSize\.height === height/);
  assert.match(app, /if \(!state\.chartFitted\)/);
  assert.match(app, /state\.chartResizeObserver\.disconnect\(\)/);
});

test('zone filters reuse the live nodes and never hide a tracked checkpoint', () => {
  const buttons = [...html.matchAll(/data-zone-view="(\w+)"/g)].map(([,zoneView])=>({
    dataset:{zoneView},setAttribute(name,value){this[name]=value;}
  }));
  const sections = [...html.matchAll(/id="(\w+)" data-zone-section="(\w+)"/g)]
    .map(([,id,zoneSection])=>({id,dataset:{zoneSection}}));
  assert.deepEqual(buttons.map(b=>b.dataset.zoneView),['all','early','reversal','trend']);
  assert(!sections.some(s=>s.id==='checkpointStatus'));
  const page={scrollTop:250};
  const filter=vm.runInNewContext(app.slice(app.indexOf('  function setZoneView('),app.indexOf('  function syncInsightLayout('))+';setZoneView',{
    qsa:s=>s==='[data-zone-view]'?buttons:sections,$:id=>id==='zonePage'?page:null
  });
  for(const [view,ids] of Object.entries({early:['earlyContext'],reversal:['reversalContext','priceResponse','marketMap'],trend:['trendContext'],all:sections.map(s=>s.id)})){
    filter(view);
    assert.equal(page.scrollTop,0);
    assert.deepEqual(sections.filter(s=>!s.hidden).map(s=>s.id),ids);
    assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.zoneView),[view]);
  }
});

test('marker text can be hidden and restored without losing any signal geometry or source explanations', () => {
  const original=[{time:4,position:'aboveBar',shape:'circle',text:'売 EXIT注意',color:'blue'}];
  const writes=[],state={chartMarkers:structuredClone(original),flowCanvas:{getContext:()=>({measureText:()=>({width:23})})},
    chart:{timeScale:()=>({width:()=>400,timeToCoordinate:()=>200})},candleSeries:{setMarkers:m=>writes.push(structuredClone(m))}};
  const redraw=vm.runInNewContext(app.slice(app.indexOf('  function renderChartMarkerLabels('),app.indexOf('  function renderChartBands('))+';renderChartMarkerLabels',{
    state,window:{MultiAnalyzerEvidence:require('../chart-evidence.js')}
  });
  redraw();state.hideMarkerLabels=true;redraw();redraw();state.hideMarkerLabels=false;redraw();
  assert.deepEqual(writes,[original,[{...original[0],text:''}],original]);
  assert.deepEqual(state.chartMarkers,original);
});
