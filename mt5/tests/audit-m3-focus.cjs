'use strict';
// Local only. Pass compatible GOLD exports oldest first. No file paths or
// individual prices are emitted. Reporting splits are not a blind test.
const fs=require('node:fs');
const {history}=require('./m3-opportunities.cjs');
const {load,replay}=require('./load-early-dual.cjs');
const {rows}=require('../../early-alert-view.js');
const {evaluateFocus}=require('./m3-focus-metrics.cjs');

function audit(exports,split,until){
 const {input,duplicates,activityRevisions}=history(exports,until);
 const {m3}=input,first=m3[144].time+180;
 if(!(first<split&&split<until&&until<=input.m1.at(-1).time+61))
  throw Error('Split and end must lie within available broker history');
 const focus=[];
 load().MAM3Focus(m3,rows(m3),until,focus);
 const {main,warnings}=replay(input);
 const exits=new Map(main.filter(e=>e.type===7).map(e=>[e.episode+'|'+e.side,e.closed]));
 const standard=main.filter(s=>s.type===1&&s.grade>=1)
  .map(e=>({...e,directionalExit:exits.get(e.episode+'|'+e.side)}));
 const classic=[...new Map([...warnings,...standard]
  .map(s=>[s.closed+'|'+s.side,s])).values()].sort((a,b)=>a.closed-b.closed);
 const report=(start,end)=>({
  classic:evaluateFocus(input,classic,start,end),
  focus:evaluateFocus(input,focus,start,end),
  reversal:evaluateFocus(input,focus.filter(e=>e.kind===1),start,end),
  breakout:evaluateFocus(input,focus.filter(e=>e.kind===2),start,end)
 });
 return {spec:'m3-focus-v1',exploratory:true,nativeM3:false,split,until,first,
  m1:input.m1.length,m3:m3.length,duplicates,activityRevisions,
  all:report(first,until),earlier:report(first,split),later:report(split,until)};
}
if(require.main===module){
 const [split,until,...files]=process.argv.slice(2);
 if(!files.length||![split,until].every(x=>/^\d+$/.test(x)))throw Error('Usage: node mt5/tests/audit-m3-focus.cjs splitSeconds endSeconds goldExport1 [goldExport2 ...]');
 function* inputs(){
  for(const file of files)yield JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
 }
 console.log(JSON.stringify(audit(inputs(),Number(split),Number(until)),null,2));
}
module.exports={audit};
