'use strict';
// Compile the public home sources with the existing MetaEditor. Never launch MT5.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const {hash,page}=require('./release-tools.cjs');
const root=path.resolve(__dirname,'..'),sourceDir=path.join(__dirname,'home');
const version='1.0.0-home.28-preview.1',mqlVersion='1.179',baseVersion='1.1.0-preview.15';
const compiler=process.env.MT5_METAEDITOR||'C:\\Program Files\\XMTrading MT5\\MetaEditor64.exe';
// --local must not update the public downloads, manifests or HTML page.
const local=process.argv.includes('--local');
const file=`MultiAnalyzerGoldHome-${version}.zip`;
const target=path.join(root,local?'.runtime/mt5-build/'+version:'downloads',file);
if(!local&&fs.existsSync(target))throw Error('RELEASE_ALREADY_EXISTS_USE_NEW_VERSION');
if(!fs.existsSync(compiler))throw Error('EXISTING_METAEDITOR_REQUIRED');
const stage=path.join(root,'.runtime','mt5-build',version,crypto.randomUUID());fs.mkdirSync(stage,{recursive:true});
const names=fs.readdirSync(sourceDir).filter(n=>/\.(mq5|mqh|md|txt)$/.test(n)).sort(),files={};
const guide='gold-ai-guide.txt';
names.push(guide);
for(const name of names){
 const b=Buffer.from(fs.readFileSync(path.join(name===guide?root:sourceDir,name),'utf8').replace(/\r\n/g,'\n'));
 fs.writeFileSync(path.join(stage,name),b,{flag:'wx'});files[name]=hash(b);
}
const source=path.join(stage,'MultiAnalyzerGoldHome.mq5');
if(!fs.readFileSync(source,'utf8').includes(`#property version "${mqlVersion}"`))throw Error('MQL_VERSION_MISMATCH');
cp.spawnSync(compiler,[`/compile:${source}`,'/log'],{windowsHide:true,timeout:120000});
const logFile=path.join(stage,'MultiAnalyzerGoldHome.log');
if(!fs.existsSync(logFile)||!/Result: 0 errors, 0 warnings,/.test(fs.readFileSync(logFile).toString('utf16le')))throw Error('COMPILER_NOT_CLEAN_SEE_'+logFile);
const binary=fs.readFileSync(path.join(stage,'MultiAnalyzerGoldHome.ex5'));files['MultiAnalyzerGoldHome.ex5']=hash(binary);
const manifest={version,baseVersion,mqlVersion,compiler:{errors:0,warnings:0},files};
fs.writeFileSync(path.join(stage,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
const python=`import sys,zipfile,pathlib,json,hashlib\np=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2])\nwith zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED) as z:\n for name in sys.argv[3:]:\n  i=zipfile.ZipInfo(name,(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;z.writestr(i,(p/name).read_bytes())\nwith zipfile.ZipFile(out) as z:\n assert z.testzip() is None\n m=json.loads(z.read('manifest.json'))\n assert set(z.namelist())==set(m['files'])|{'manifest.json'}\n for name,digest in m['files'].items(): assert hashlib.sha256(z.read(name)).hexdigest()==digest\n`;
const archive=local?path.join(stage,file):target;
const result=cp.spawnSync('python',['-c',python,stage,archive,...names,'MultiAnalyzerGoldHome.ex5','manifest.json'],{encoding:'utf8',windowsHide:true});if(result.status!==0)throw Error('ZIP_VERIFY_FAILED_'+result.stderr);
if(local)fs.renameSync(archive,target);
const bytes=fs.readFileSync(target),meta={version,baseVersion,mqlVersion,channel:'home',file,bytes:bytes.length,sha256:hash(bytes),compiledSha256:hash(binary),compiler:{errors:0,warnings:0},signalSpec:'early-v3',optionalSignalSpec:'early-dual-v5',warningSpec:'m3-warning-v1',localAlerts:'Closed M3 B/A/S terminal popups by default; M1 display only in M3 modes; legacy M1 mode optional',runtimeVerification:'Compiled and regression tested; live chart attachment and future predictive accuracy not verified',emailBridgeIncluded:false,automaticTrading:false};
meta.watchSpec='m3-watch-v1';
meta.watchDefaults={display:true,notify:false,reviewPopupsOnly:false};
meta.recoverySpec='m3-recovery-v1';
meta.recoveryDefaults={display:false,notify:false};
meta.focusSpec='m3-focus-v1';
meta.focusDefaults={enabled:false,symbol:'GOLD',experimental:true,includeBreakoutPopups:true};
if(local){
 console.log(JSON.stringify({compiled:true,local:true,stage,target,sha256:meta.sha256,compiledSha256:meta.compiledSha256}));
 process.exit(0);
}
fs.writeFileSync(path.join(root,'downloads/mt5-home-latest.json'),JSON.stringify(meta,null,2)+'\n');
fs.writeFileSync(path.join(root,'downloads/mt5-home-preview.json'),JSON.stringify({...meta,channel:'home-preview'},null,2)+'\n');
fs.writeFileSync(path.join(root,'mt5.html'),page(JSON.parse(fs.readFileSync(path.join(root,'downloads/mt5-latest.json')))));
console.log(JSON.stringify({compiled:true,...meta,stage}));
