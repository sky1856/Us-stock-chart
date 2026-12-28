// Actual prewarm budget/floor functions; deterministic CPU clock and scene fixtures.
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/dungeon/darkchoco_astra_mobile_opt_v93.mjs',import.meta.url),'utf8');
function run(source){
const grab=(s,re)=>{const m=s.match(re);if(!m)throw Error('missing '+re);return m[0]};
const budgetSource=grab(source,/function createPrewarmBudget\(checkCurrent\) \{[\s\S]*?\n  \}/);
const floorSource=grab(source,/function onFloorBuilt\(theme\) \{[\s\S]*?\n  \}/);
const mk=new Function('H','scene','T','const disposed=false, ctx={lost:false,losses:0}, flags={enabled:true,prewarm:true}, renderer={},gpu={epoch:1};const prewarm={runs:0,inflight:[],plannedByMaterial:new Map(),failedSigs:new Set(),seq:0,confirmed:0,skippedPlanned:0,skippedInflight:0,requested:0,planned:0,avoided:0,enqueued:0,rejected:0,retried:0,failed:0,errors:0};const reconcilePrewarm=()=>{},call=(n,f)=>n==="getScene"?scene:f,materialJob=(m,id)=>({id,_sig:id,priority:0}),planShaderPrewarm=({jobs})=>({requested:jobs.length,planned:jobs.length,avoided:0,unshared:0,groups:jobs.map(j=>({representative:j.id,members:[j.id],priority:0}))}),pushErr=()=>{},errText=String;'+budgetSource+'\n'+floorSource+';return {onFloorBuilt,createPrewarmBudget}');
const T={prewarmScanMs:4,prewarmMaxNodes:8,prewarmMaxMaterialRefs:8,prewarmMaxSignatureAttempts:5,prewarmMaxCandidates:3};
const obj=()=>({material:{isMaterial:true}});
let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
function run(nodes,clock,opts={}){let visits=0,enq=0;const scene={traverse(fn){for(const o of nodes){visits++;fn(o);}}};const h=mk({prewarmNow:clock,enqueuePrewarm:()=>{enq++;return {ok:true}}},scene,{...T,...opts});const result=h.onFloorBuilt('crypt');return {result,visits,enq};}
let x=run([obj(),obj()],()=>0);check('small complete',x.result.ok&&x.enq===2&&!x.result.truncated&&x.result.visitedNodes===2);
x=run(Array.from({length:30},obj),()=>0);check('node bound',!x.result.ok&&x.result.truncatedStage==='scan-limit'&&x.visits===9&&x.enq===0);
x=run([{material:Array.from({length:50},()=>({isMaterial:true}))}],()=>0);check('material bound',!x.result.ok&&x.result.truncatedStage==='material-limit'&&x.enq===0);
let tick=0;x=run(Array.from({length:7},obj),()=>tick++);check('time abort',!x.result.ok&&x.result.truncated&&x.enq===0&&x.visits<7);
x=run([obj()],()=>NaN);check('bad clock',!x.result.ok&&x.result.truncatedStage==='clock'&&x.enq===0);
tick=5;x=run([obj()],()=>tick--);check('clock reversal',!x.result.ok&&x.result.truncatedStage==='clock');
x=run(Array.from({length:5},obj),()=>0);check('candidate cap visible',x.result.ok&&x.result.candidateLimit&&x.enq===3);
x=run(Array.from({length:5},obj),()=>0,{prewarmMaxCandidates:10,prewarmMaxSignatureAttempts:2});check('signature bound preserves safe subset',x.result.ok&&x.result.signatureLimit&&x.enq===2&&x.result.retryPolicy==='no-auto-resume');
let enq=0;const scene={traverse(fn){fn(obj());fn(obj());}};const h=mk({prewarmNow:()=>enq?4:0,enqueuePrewarm:()=>{enq++;return {ok:true}}},scene,T);x=h.onFloorBuilt('crypt');check('enqueue partial explicit',x.ok&&x.truncatedStage==='enqueue-time'&&x.enqueued===1);
const bad=mk({prewarmNow:()=>0},{traverse(){throw Error('bad graph')}},T).onFloorBuilt('crypt');check('traverse failure skips',!bad.ok&&bad.truncatedStage==='traverse-error');

let ms=0;const one={traverse(fn){fn(obj());}};const single=mk({prewarmNow:()=>ms,enqueuePrewarm:()=>{ms+=9;return {ok:true}}},one,T).onFloorBuilt('crypt');check('DOT last enqueue elapsed',single.elapsedMs===9&&single.truncated&&single.truncatedStage==='finish-time'&&single.enqueued===1);

return n;

}
console.log('ASTRA prewarm budget: '+run(source)+' PASS');
