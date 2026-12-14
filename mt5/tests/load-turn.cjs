'use strict';
// Execute the shipped MQL functions with deterministic MT5 API adapters.
// Binary structs use fixed-size JSON slots here; native ABI/readback is checked in MT5.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),zlib=require('node:zlib');
const clone=x=>structuredClone(x);
function state(){return {count:0,lastSwitch:-1000000,first:0,last:0,ema:Array(8).fill(0),sum:Array(8).fill(0),trSum:0,plusSum:0,minusSum:0,tw:0,pw:0,mw:0,dxSum:0,adx:0,hi:0,hiPrevious:0,lo:0,loPrevious:0,direction:0,votes:0,pending:0,recentCount:0,recent:Array.from({length:7},()=>({}))};}
function row(){return {bar:{},atr:0,adx:0,width:0,e5:0,e144:0,direction:0,structure:0,ribbon:0,ready:false,switched:false,bootstrap:false,observedServer:0,observedUTC:0,displayBar:0};}
function functions(source){const out=[];const re=/^(bool|void|string) (\w+)\(([^\n]*)\) \{/gm;let m;while((m=re.exec(source))){const start=re.lastIndex;let end=start,depth=1;while(depth&&end<source.length){if(source[end]==='{')depth++;if(source[end]==='}')depth--;end++;}if(depth)throw Error(m[2]);out.push({name:m[2],args:m[3].split(',').filter(Boolean).map(a=>a.match(/(\w+)(?:\[\])?$/)[1]),body:source.slice(start,end-1)});re.lastIndex=end;}return out;}
function translate(b){return b
 .replace(/MATurnState (\w+);/g,'let $1=makeState();').replace(/MATurnRow (\w+);/g,'let $1=makeRow();')
 .replace(/MATurnRow (\w+)=(rows\[i\]|turnRows\[i\]|turnRows\[j\]);/g,'let $1=clone($2);')
 .replace(/\b(?:int|uchar|double) (\w+)\[\]=\{([^;]+)\};/g,'let $1=[$2];')
 .replace(/\b(?:MqlRates|MATurnRow|uchar) (\w+)\[\]/g,'let $1=[]').replace(/,([a-zA-Z]+)\[\]/g,',$1=[]')
 .replace(/\b(?:const\s+)?(?:int|long|double|bool|string|datetime)\s+/g,'let ').replace(/\((?:int|uint|long|datetime)\)/g,'')
 .replace(/sizeof\(MATurnState\)/g,'4096').replace(/sizeof\(MATurnRow\)/g,'384')
 .replace(/FileReadStruct\(f,restored\)/g,'ReadStruct(f,restored,4096)').replace(/FileReadStruct\(f,rows\[i\]\)/g,'ReadStructAt(f,rows,i,384)')
 .replace(/r\.bar=b;/g,'r.bar=clone(b);').replace(/s\.recent\[j-1\]=s\.recent\[j\];/g,'s.recent[j-1]=clone(s.recent[j]);').replace(/s\.recent\[s\.recentCount\]=b;/g,'s.recent[s.recentCount]=clone(b);')
 .replace(/turnRows\[i-1\]=turnRows\[i\];/g,'turnRows[i-1]=clone(turnRows[i]);').replace(/turnRows\[n\]=r;/g,'turnRows[n]=clone(r);').replace(/turnState=restored;/g,'turnState=clone(restored);');}
function load({files=new Map(),locks=new Set(),symbol='GOLD',seconds=60}={}){
 const handles=new Map();let handle=0;const c={files,locks,feed:[],connected:true,synced:true,saveFailure:false,chartSignals:true,makeState:state,makeRow:row,clone,
  turnState:state(),turnRows:[],turnFile:'',turnScope:'',turnStatus:'waiting',turnLease:-1,turnFault:0,turnFaultTime:0,turnRenderBaseline:0,turnUsable:false,turnDirty:false,turnStoreOK:true,
  turnGeneration:0,turnParentLast:0,turnParentFault:0,turnCandidate:[],
  weeklySessions:[1],nativeGapChecks:0,showSignals:true,_Symbol:symbol,_Period:seconds,EMPTY_VALUE:Number.MAX_VALUE,INVALID_HANDLE:-1,
  FILE_READ:1,FILE_WRITE:2,FILE_BIN:4,FILE_ANSI:8,FILE_SHARE_READ:16,FILE_REWRITE:1,CP_UTF8:65001,WHOLE_ARRAY:-1,SEEK_SET:0,SEEK_END:2,CRYPT_HASH_SHA256:1,TERMINAL_CONNECTED:1,SERIES_SYNCHRONIZED:1,TIME_DATE:1,TIME_SECONDS:2,
  MathMax:Math.max,MathMin:Math.min,MathAbs:Math.abs,MathSin:Math.sin,MathCos:Math.cos,MathIsValidNumber:Number.isFinite,ArraySize:a=>a.length,
  ArrayResize:(a,n)=>{const old=a.length;a.length=n;for(let i=old;i<n;i++)a[i]=0;},ArraySetAsSeries:()=>{},ArraySwap:(a,b)=>{const old=clone(a);a.splice(0,a.length,...clone(b));b.splice(0,b.length,...old);},
  ZeroMemory:o=>{const fresh='ema' in o?state():row();for(const k of Object.keys(o))delete o[k];Object.assign(o,fresh);},
  PeriodSeconds:()=>seconds,FrameName:()=>seconds===60?'M1':seconds===300?'M5':String(seconds),Arrow:String,
  TimeCurrent:()=>c.feed.at(-1).time+seconds+2,TimeGMT:()=>c.TimeCurrent()-7200,iTime:(_,tf,shift)=>c.feed.at(-1).time+(shift===0?seconds:0),
  iBarShift:(_,tf,t)=>{const i=c.feed.findIndex(b=>b.time===t);return i<0?-1:c.feed.length-i;},TerminalInfoInteger:()=>c.connected,SeriesInfoInteger:()=>c.synced,
  CopyRates:(_,tf,shift,count,out)=>{const a=c.feed.slice(-count);out.splice(0,out.length,...clone(a));return a.length;},MAValid:a=>a.length>=60&&a.every((b,i)=>c.MATurnBarValid(b)&&(!i||b.time>a[i-1].time)),
  NativeHistoryStart:a=>{let start=0;for(let i=1;i<a.length;i++)if(a[i].time-a[i-1].time!==seconds)start=i;return start;},
  TimeToString:String,IntegerToString:String,StringLen:s=>s.length,MAJsonEscape:s=>JSON.stringify(s).slice(1,-1),JBool:x=>String(Boolean(x)),JNumber:x=>Number.isFinite(x)?String(x):'null',
  StringFormat:(f,v)=>v.toString(16).toUpperCase().padStart(2,'0'),StringToCharArray:(s,out)=>{out.push(...Buffer.from(s),0);return out.length;},
  CryptEncode:(method,bytes,key,out)=>{out.splice(0,out.length,...crypto.createHash('sha256').update(Buffer.from(bytes)).digest());return 32;},FolderCreate:()=>true,
  FileIsExist:p=>files.has(p),
  FileOpen:(p,flags)=>{if(c.saveFailure&&p.endsWith('.tmp'))return -1;if(p.endsWith('.lease')&&locks.has(p))return -1;if(!(flags&2)&&!files.has(p))return -1;if(flags&2&&!(flags&1)||!files.has(p))files.set(p,Buffer.alloc(0));if(p.endsWith('.lease'))locks.add(p);handles.set(++handle,{p,pos:0});return handle;},
  FileClose:h=>{const f=handles.get(h);if(f?.p.endsWith('.lease'))locks.delete(f.p);handles.delete(h);},FileFlush:()=>{},FileSize:h=>files.get(handles.get(h).p).length,
  FileSeek:(h,pos,from)=>{const f=handles.get(h);f.pos=from===2?files.get(f.p).length+pos:pos;return true;},
  FileMove:(a,_,b,flags)=>{if(files.has(b)&&!(flags&1))return false;files.set(b,Buffer.from(files.get(a)));files.delete(a);return true;},
  SignalText:()=>true,BuyColor:()=>1,SellColor:()=>2,turnBuy:[],turnSell:[],
 };
 function write(h,data){const f=handles.get(h);const old=files.get(f.p),end=f.pos+data.length,next=Buffer.alloc(Math.max(old.length,end));old.copy(next);data.copy(next,f.pos);files.set(f.p,next);f.pos=end;return data.length;}
 function read(h,n){const f=handles.get(h),b=files.get(f.p).subarray(f.pos,f.pos+n);f.pos+=b.length;return b;}
 Object.assign(c,{FileWriteInteger:(h,x)=>{const b=Buffer.alloc(4);b.writeInt32LE(x);return write(h,b);},FileReadInteger:h=>{const b=read(h,4);return b.length===4?b.readInt32LE():0;},FileWriteLong:(h,x)=>{const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(x));return write(h,b);},FileReadLong:h=>{const b=read(h,8);return b.length===8?Number(b.readBigInt64LE()):0;},FileWriteString:(h,s)=>write(h,Buffer.from(s)),FileReadString:(h,n)=>read(h,n).toString(),FileWriteArray:(h,a,start,count)=>write(h,Buffer.from(a.slice(start,start+count))),FileReadArray:(h,a,start,count)=>{const b=read(h,count);for(let i=0;i<b.length;i++)a[start+i]=b[i];return b.length;},
  FileWriteStruct:(h,o)=>{const n='ema' in o?4096:384,b=Buffer.alloc(n),s=zlib.deflateSync(Buffer.from(JSON.stringify(o)));if(s.length+4>=n)throw Error('Test ABI slot too short');b.writeUInt32LE(s.length);s.copy(b,4);return write(h,b);},ReadStruct:(h,o,n)=>{try{const b=read(h,n);Object.assign(o,JSON.parse(zlib.inflateSync(b.subarray(4,4+b.readUInt32LE())).toString()));return b.length;}catch{return 0;}},ReadStructAt:(h,a,i,n)=>{const o={};const size=c.ReadStruct(h,o,n);a[i]=o;return size;}});
 vm.createContext(c);
 for(const name of ['MATurnCore.mqh','MATurnView.mqh']){
  const src=fs.readFileSync(path.join(__dirname,'../home',name),'utf8');
  for(const f of functions(src).filter(f=>f.name!=='MATurnSelfTest'))vm.runInContext(`function ${f.name}(${f.args.join(',')}){${translate(f.body)}}`,c,{filename:name+':'+f.name});
 }
 return c;
}
module.exports={load,state,row};
