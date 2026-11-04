'use strict';
// Compile the public home sources with the existing MetaEditor. Never launch MT5.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {hash,page}=require('./release-tools.cjs');
const root=path.resolve(__dirname,'..'),sourceDir=path.join(__dirname,'home');
const version='1.0.0-home.9',mqlVersion='1.159',baseVersion='1.1.0-preview.15';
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
const bytes=fs.readFileSync(target),meta={version,baseVersion,mqlVersion,channel:'home',file,bytes:bytes.length,sha256:hash(bytes),compiledSha256:hash(binary),compiler:{errors:0,warnings:0},localAlerts:'A/S by default; B/C preserved in AI export',emailBridgeIncluded:false,automaticTrading:false};
fs.writeFileSync(path.join(root,'downloads/mt5-home-latest.json'),JSON.stringify(meta,null,2)+'\n');
const templatePath=path.join(__dirname,'download-page.html');let template=fs.readFileSync(templatePath,'utf8');
const previous=template.match(/<section id="home"[\s\S]*?<\/section>/)?.[0];if(!previous)throw Error('HOME_PAGE_SECTION_MISSING');
const short=version.slice(version.indexOf('home.'));
const section=`<section id="home" aria-label="BULL BEAR対応の家用版">
    <h2>家用 ${short} <small>BULL / BEAR 対応</small></h2>
    <p><strong>${version}</strong> は、保持方向の計算起点を固定し、再起動後も状態を引き継ぐ版です。従来のTURN表示は「保持方向 上／下」へ変更し、初回の方向確立を切替サインから除きました。BULL/BEAR・P・EXITの条件は変更していません。</p>
    <a class="download" href="downloads/${file}" download>家用 ${short}をダウンロード（ZIP）</a>
    <p><small>Windows用MT5 / コンパイル済みex5・ソース・日本語説明 / ${bytes.length.toLocaleString('en-US')} bytes</small></p>
    <h3>別のPCへの導入</h3>
    <ol>
      <li>ZIPを展開し、<code>MultiAnalyzerGoldHome.ex5</code> を取り出します。</li>
      <li>MT5の「ファイル → データフォルダを開く」から、<code>MQL5 → Indicators → MultiAnalyzerGold → Home → ${version}</code> フォルダを作り、ex5をコピーします。</li>
      <li>ナビゲータの「インディケータ」を右クリックして「更新」し、<code>MultiAnalyzerGoldHome</code> を使用するチャートへ装着します。既存版は外し、同じチャートに重ねて入れません。旧ファイルと入力設定は残せます。</li>
      <li>「情報 ON」で <code>${version}</code> を確認し、通常はOFFへ戻します。通常は6ボタン。BB・リボン・前日VP・初動通知などは「表示設定」で開きます。</li>
    </ol>
    <p>BULL/BEARの判定元は確定M1、保持方向は表示中の時間足です。保持方向は初動や反転エントリーを意味しません。計算状態と装着後の初回描画時刻をローカル保存し、AI保存の <code>heldDirection</code> へ出力します。過去の初回描画時刻は推定しません。履歴改訂・復元不能時は原記録を保持して新規切替を保留します。</p>
    <p>説明は「情報」ひとつにまとめて初期OFF。初動の点とBULL/BEARは情報OFFでも表示されます。端末内の初動通知は初期A/Sのみです。<strong>本人宛てメールと、通知後の最初のEXITメールには、別途そのPC側の中継設定が必要です。</strong>認証情報や保存済みデータは同梱していません。</p>
    <p><small>ランク・保持方向の予測精度を保証する修正ではありません。仕様は <code>README_HOME_JA.txt</code>・<code>HELD_DIRECTION_SPEC.md</code>、初回EXITの条件は <code>FIRST_EXIT_SPEC.md</code> を参照してください。</small></p>
    <details><summary>検証範囲・SHA256</summary><p>MetaEditor 0エラー・0警告。ZIP内manifestの全ファイルハッシュを照合しています。</p><code class="digest">${meta.sha256}</code></details>
  </section>`;
template=template.replace(previous,section);fs.writeFileSync(templatePath,template);
fs.writeFileSync(path.join(root,'mt5.html'),page(JSON.parse(fs.readFileSync(path.join(root,'downloads/mt5-latest.json')))));
const indexPath=path.join(root,'index.html');fs.writeFileSync(indexPath,fs.readFileSync(indexPath,'utf8').replace(/家用home\.\d+・[^"<>]+/,'家用'+short+'・初動BULL/BEARと保持方向の記録'));
console.log(JSON.stringify({compiled:true,...meta,stage}));
