import assert from 'node:assert/strict';
import {planPostFX as plan} from '../src/dungeon/astra_postfx_budget_plan_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const off={id:'off',quality:0,us:0,bytes:0,utility:0,supported:true,off:true};
const level=(id,quality,us,bytes,utility,supported=true)=>({id,quality,us,bytes,utility,supported,off:false});
const passes=[{id:'grade',required:true,levels:[level('safe',0,200,1000,10),level('high',100,400,2000,12)]},{id:'bloom',required:false,previous:'off',levels:[off,level('low',25,300,4000,8),level('high',100,700,8000,20,false)]},{id:'ao',required:false,levels:[off,level('low',25,350,2000,10)]}];
const opts={cap:25,budgetUs:800,budgetBytes:5000,switchPenalty:1,passes};
const r=plan(opts);ok(r.ok);ok(r.selection.find(x=>x.id==='grade').off===false);ok(r.selection.find(x=>x.id==='bloom').level!=='high');
ok(!plan({...opts,budgetUs:0}).ok);ok(plan({...opts,budgetUs:0}).selection.length===0);
ok(plan({...opts,cap:0}).selection.filter(x=>x.id!=='grade').every(x=>x.off));
let seed=91;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
// Independent Cartesian product enumeration, sorted score comparison.
function oracle(o){
 let states=[{selection:[],us:0,bytes:0,utility:0,switches:0}];
 const sorted=o.passes.slice().sort((a,b)=>a.id.localeCompare(b.id));
 for(const p of sorted){
  const choices=p.levels.filter(l=>l.supported&&(p.required?!l.off:l.quality<=o.cap));
  states=states.flatMap(s=>choices.map(l=>({selection:s.selection.concat(l.id),us:s.us+l.us,bytes:s.bytes+l.bytes,utility:s.utility+l.utility,switches:s.switches+(p.previous!==undefined&&p.previous!==l.id?1:0)})));
 }
 states=states.filter(s=>s.us<=o.budgetUs&&s.bytes<=o.budgetBytes).map(s=>({...s,score:s.utility-o.switchPenalty*s.switches}));
 states.sort((a,b)=>b.score-a.score||a.switches-b.switches||a.us-b.us||a.bytes-b.bytes||a.selection.join(',').localeCompare(b.selection.join(',')));
 return states[0];
}
for(let i=0;i<2500;i++){
 const passes=Array.from({length:1+Math.floor(rand()*5)},(_,j)=>{
  const required=rand()<.25,levels=[off,...[25,50,100].map((q,k)=>level('q'+k,q,Math.floor(rand()*1000),Math.floor(rand()*8000),Math.floor(rand()*100),rand()>.15))];
  return {id:'p'+j,required,previous:levels[Math.floor(rand()*4)].id,levels};
 });
 const o={passes,cap:[0,25,50,100][Math.floor(rand()*4)],budgetUs:Math.floor(rand()*4000),budgetBytes:Math.floor(rand()*24000),switchPenalty:Math.floor(rand()*20)};
 const a=plan(o),b=oracle(o);ok(a.ok===!!b,'feasibility');
 if(b){ok(a.score===b.score);ok(a.us===b.us&&a.bytes===b.bytes);ok(a.selection.map(v=>v.level).join(',')===b.selection.join(','));ok(a.us<=o.budgetUs&&a.bytes<=o.budgetBytes);}
 else ok(a.selection.length===0);
 const reversed=plan({...o,passes:o.passes.slice().reverse().map(p=>({...p,levels:p.levels.slice().reverse()}))});
 ok(JSON.stringify(a)===JSON.stringify(reversed),'input order');
}
let invoked=0;const malicious={...passes[0]};Object.defineProperty(malicious,'required',{get(){invoked++;return true;}});
assert.throws(()=>plan({...opts,passes:[malicious]}),RangeError);checks++;ok(invoked===0);
assert.throws(()=>plan({...opts,passes:[passes[0],passes[0]]}),RangeError);checks++;
assert.throws(()=>plan({...opts,passes:[{...passes[1],levels:[level('low',25,1,1,1)]}]}),RangeError);checks++;
console.log('PASS '+checks+' checks; 2500 randomized exhaustive comparisons; example cost '+r.us+' us / '+r.bytes+' bytes; score '+r.score);
