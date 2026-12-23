import assert from 'node:assert/strict';
import {planPostFX,createPostFXPlanCache} from '../src/dungeon/astra_postfx_budget_plan_v1.mjs';
let checks=0;
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const equal=(a,b)=>ok(JSON.stringify(a)===JSON.stringify(b),'exact legacy output');
const off=()=>({id:'off',quality:0,us:0,bytes:0,utility:0,supported:true,off:true});
const level=(id,quality,us,bytes,utility,supported=true)=>({id,quality,us,bytes,utility,supported,off:false});
const clone=x=>JSON.parse(JSON.stringify(x));
const cache=createPostFXPlanCache();
const sample={cap:100,budgetUs:400,budgetBytes:2000,switchPenalty:1,passes:[
 {id:'bloom',required:false,previous:'off',levels:[off(),level('low',25,150,200,8),level('high',100,300,300,12)]},
 {id:'grade',required:true,levels:[level('safe',0,100,100,5)]}
]};
const a=cache.plan(sample);equal(a,planPostFX(sample));
ok(cache.plan(clone(sample))===a,'same data hit');
const reversed={...sample,passes:sample.passes.slice().reverse().map(p=>({...p,levels:p.levels.slice().reverse()}))};
ok(cache.plan(reversed)===a,'canonical order hit');
ok(Object.isFrozen(a)&&Object.isFrozen(a.selection)&&a.selection.every(Object.isFrozen));
for(const mutate of [
 x=>x.cap=25,x=>x.budgetUs=0,x=>x.budgetBytes=0,x=>x.switchPenalty=100,
 x=>x.passes[0].previous='high',x=>x.passes[0].levels[2].supported=false,
 x=>x.passes[0].levels[2].us=100,x=>x.passes[0].levels[2].bytes=10,
 x=>x.passes[0].levels[2].utility=50,x=>x.passes[0].levels[2].quality=90,
 x=>x.passes[0].levels[2].id='ultra',x=>x.passes[0].id='other',
 x=>x.passes[0].required=true
]){
 const base=cache.plan(sample),changed=clone(sample);mutate(changed);
 const b=cache.plan(changed);equal(b,planPostFX(changed));ok(b!==base,'changed key misses');
 ok(cache.plan(clone(changed))===b);
}
const mutable=clone(sample),before=cache.plan(mutable);mutable.passes[0].levels[2].utility=0;
equal(cache.plan(mutable),planPostFX(mutable));ok(cache.plan(mutable)!==before);
const fail={...sample,budgetUs:0},fr=cache.plan(fail);ok(!fr.ok);ok(cache.plan(clone(fail))===fr);ok(fr.selection.length===0);
const b=cache.plan(sample);cache.clear();const c=cache.plan(sample);equal(b,c);ok(b!==c);
const other=createPostFXPlanCache();ok(other.plan(sample)!==c);
let invoked=0;const bad=clone(sample);Object.defineProperty(bad.passes[0].levels[2],'us',{get(){invoked++;return 300;}});
assert.throws(()=>cache.plan(bad),RangeError);checks++;ok(invoked===0);ok(cache.plan(sample)===c);
const invalid=clone(sample);invalid.passes[0].levels.push(invalid.passes[0].levels[2]);assert.throws(()=>cache.plan(invalid),RangeError);checks++;
const hidden=clone(sample);hidden.passes[0].levels[2].supported=false;cache.plan(hidden);hidden.passes[0].levels[2].us=-1;assert.throws(()=>cache.plan(hidden),RangeError);checks++;
let seed=65421;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const n=k=>Math.floor(rand()*k);
for(let i=0;i<3000;i++){
 const input={cap:n(101),budgetUs:n(2500),budgetBytes:n(10000),switchPenalty:n(30),passes:Array.from({length:n(6)},(_,j)=>({id:'p'+j,required:rand()<.25,previous:'off',levels:[off(),...Array.from({length:3},(_,k)=>level('q'+k,n(101),n(600),n(4000),n(100),rand()>.2))]}))};
 const expected=planPostFX(input),got=cache.plan(input);equal(got,expected);
 ok(cache.plan(clone(input))===got,'repeat hit');
 const reordered={...input,passes:input.passes.slice().reverse().map(p=>({...p,levels:p.levels.slice().reverse()}))};
 ok(cache.plan(reordered)===got,'reordered hit');
 const altered={...input,budgetUs:input.budgetUs+1};equal(cache.plan(altered),planPostFX(altered));ok(cache.plan(input)!==got,'one-entry eviction');
}
const max={cap:100,budgetUs:1e6,budgetBytes:1e8,passes:Array.from({length:8},(_,i)=>({id:'p'+i,required:false,levels:[off(),level('q1',25,1,1,1),level('q2',50,2,2,2),level('q3',100,3,3,3)]}))};
const full=cache.plan(max);ok(full.visited===65536);equal(full,planPostFX(max));
for(let i=0;i<100;i++)ok(cache.plan(clone(max))===full,'max case cached');
console.log('PASS '+checks+' cache checks; 3000 randomized plans; 65536 feasible combinations retained; 100 repeated max-case hits');
