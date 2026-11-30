'use strict';
// Compile the public home sources with the existing MetaEditor. Never launch MT5.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {hash,page}=require('./release-tools.cjs');
const root=path.resolve(__dirname,'..'),sourceDir=path.join(__dirname,'home');
const version='1.0.0-home.11-preview.1',mqlVersion='1.162',baseVersion='1.1.0-preview.15';
const compiler=process.env.MT5_METAEDITOR||'C:\\Program Files\\XMTrading MT5\\MetaEditor64.exe';
const file=`MultiAnalyzerGoldHome-${version}.zip`,target=path.join(root,'downloads',file);
if(fs.existsSync(target))throw Error('RELEASE_ALREADY_EXISTS_USE_NEW_VERSION');
if(!fs.existsSync(compiler))throw Error('EXISTING_METAEDITOR_REQUIRED');
const stage=path.join(root,'.runtime','mt5-build',version,crypto.randomUUID());fs.mkdirSync(stage,{recursive:true});
const names=fs.readdirSync(sourceDir).filter(n=>/\.(mq5|mqh|md|txt)$/.test(n)).sort(),files={};
for(const name of names){const b=Buffer.from(fs.readFileSync(path.join(sourceDir,name),'utf8').replace(/\r\n/g,'\n'));fs.writeFileSync(path.join(stage,name),b,{flag:'wx'});files[name]=hash(b);}
const source=path.join(stage,'MultiAnalyzerGoldHome.mq5');
if(!fs.readFileSync(source,'utf8').includes(`#property version "${mqlVersion}"`))throw Error('MQL_VERSION_MISMATCH');
cp.spawnSync(compiler,[`/compile:${source}`,'/log'],{windowsHide:true,timeout:120000});
const logFile=path.join(stage,'MultiAnalyzerGoldHome.log');
if(!fs.existsSync(logFile)||!/Result: 0 errors, 0 warnings,/.test(fs.readFileSync(logFile).toString('utf16le')))throw Error('COMPILER_NOT_CLEAN_SEE_'+logFile);
const binary=fs.readFileSync(path.join(stage,'MultiAnalyzerGoldHome.ex5'));files['MultiAnalyzerGoldHome.ex5']=hash(binary);
const manifest={version,baseVersion,mqlVersion,compiler:{errors:0,warnings:0},files};
fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
const python=`import sys,zipfile,pathlib,json,hashlib\np=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2])\nwith zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED) as z:\n for name in sys.argv[3:]:\n  i=zipfile.ZipInfo(name,(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;z.writestr(i,(p/name).read_bytes())\nwith zipfile.ZipFile(out) as z:\n assert z.testzip() is None\n m=json.loads(z.read('manifest.json'))\n assert set(z.namelist())==set(m['files'])|{'manifest.json'}\n for name,digest in m['files'].items(): assert hashlib.sha256(z.read(name)).hexdigest()==digest\n`;
const result=cp.spawnSync('python',['-c',python,stage,target,...names,'MultiAnalyzerGoldHome.ex5','manifest.json'],{encoding:'utf8',windowsHide:true});if(result.status!==0)throw Error('ZIP_VERIFY_FAILED_'+result.stderr);
const bytes=fs.readFileSync(target),meta={version,baseVersion,mqlVersion,channel:'home',file,bytes:bytes.length,sha256:hash(bytes),compiledSha256:hash(binary),compiler:{errors:0,warnings:0},signalSpec:'early-v2',localAlerts:'Independent A/S by default; B/C preserved in AI export',runtimeVerification:'Compiled and regression tested; live chart attachment and future predictive accuracy not verified',emailBridgeIncluded:false,automaticTrading:false};
fs.writeFileSync(path.join(root,'downloads/mt5-home-latest.json'),JSON.stringify(meta,null,2)+'\n');
fs.writeFileSync(path.join(root,'downloads/mt5-home-preview.json'),JSON.stringify({...meta,channel:'home-preview'},null,2)+'\n');
const templatePath=path.join(__dirname,'download-page.html');let template=fs.readFileSync(templatePath,'utf8');
const previous=template.match(/<section id="home"[\s\S]*?<\/section>/)?.[0];if(!previous)throw Error('HOME_PAGE_SECTION_MISSING');
const short=version.slice(version.indexOf('home.'));
const section=`<section id="home" aria-label="独立BULL BEAR判定の家用版">
    <h2>家用 ${short} <small>独立 B / A / S 判定</small></h2>
    <p><strong>${version}</strong> は、初報・続報を同じ基準で判定します。最初からA/S、新しい条件でBの後にA、EXIT後のB/Aを表示できます。過去のサインのランク・価格・境界は保持します。</p>
    <a class="download" href="downloads/${file}" download>家用 ${short}をダウンロード（ZIP）</a>
    <p><small>Windows用MT5 / コンパイル済みex5・ソース・日本語説明 / ${bytes.length.toLocaleString('en-US')} bytes</small></p>
    <p>EMA13奪回・レンジ突破に加え、雲の方向転換後と既存OB/FVG等からの反応を評価。M1/M5/M15/H1/H4の帯を区別し、反対帯と進行先の余地をA/S判定へ反映します。</p>
    <h3>導入</h3>
    <ol>
      <li>ZIPを展開し、<code>MultiAnalyzerGoldHome.ex5</code> を取り出します。</li>
      <li>MT5のデータフォルダ内 <code>MQL5/Indicators/MultiAnalyzerGold/Home/${version}</code> へコピーします。</li>
      <li>ナビゲータを更新し、古いMulti-Analyzerを外して新しい版を装着します。同じチャートに重ねて装着しません。</li>
      <li>「情報 ON」で版を確認し、通常はOFFへ戻します。通常の6ボタンと、M1上の点・ラベルを維持しています。</li>
    </ol>
    <p>P・既存EXIT・保持方向・解消帯履歴は維持。端末内通知は初期A/S。外部メール中継は含めず、新形式の対応確認が必要です。旧版の台帳と過去の観測は残します。</p>
    <p><small>新条件の将来の予測精度と、各銘柄の実チャート装着は未確認です。仕様は同梱 <code>EARLY_ALERT_SPEC.md</code> を参照してください。</small></p>
    <details><summary>検証範囲・SHA256</summary><p>MetaEditor 0エラー・0警告。ZIP内manifestの全ファイルハッシュを照合済み。</p><code class="digest">${meta.sha256}</code></details>
  </section>`;
template=template.replace(previous,section).replace(/<section id="home-(?:wave-)?preview"[\s\S]*?<\/section>\s*/,'');fs.writeFileSync(templatePath,template);
fs.writeFileSync(path.join(root,'mt5.html'),page(JSON.parse(fs.readFileSync(path.join(root,'downloads/mt5-latest.json')))));
const indexPath=path.join(root,'index.html');fs.writeFileSync(indexPath,fs.readFileSync(indexPath,'utf8').replace('mt5.html#home-wave-preview','mt5.html#home').replace('家用・初動BULL/BEARの追跡と撤退ライン','家用'+short+'・雲と帯を使う独立B/A/S判定'));
console.log(JSON.stringify({compiled:true,...meta,stage}));
