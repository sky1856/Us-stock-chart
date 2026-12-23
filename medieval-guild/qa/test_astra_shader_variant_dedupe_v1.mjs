import assert from 'node:assert/strict';
import {planShaderPrewarm as plan} from '../src/dungeon/astra_shader_variant_dedupe_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const variant={backend:'webgl2-r169',epoch:1,context:'lights:2;fog:1',programKey:'actual-key',vertex:'void main(){gl_Position=vec4(0.);}',fragment:'void main(){gl_FragColor=vec4(1.);}',shareable:true};
const job=(id,priority=0,changes={})=>({...variant,id,priority,...changes});
const base=[job('a'),job('b',3),job('c',3),job('d',0,{epoch:2}),job('e',0,{fragment:variant.fragment+' '}),{id:'bind',priority:0,shareable:false}];
const r=plan({jobs:base});
ok(r.planned===4&&r.avoided===2);ok(r.groups[0].representative==='b');ok(r.groups[0].members.join(',')==='a,b,c');
for(const k of ['backend','context','programKey','vertex','fragment'])ok(plan({jobs:[job('a'),job('b',0,{[k]:variant[k]+'x'})]}).planned===2);
ok(plan({jobs:[job('a'),job('b',0,{shareable:false})]}).planned===2);
ok(plan({jobs:[]}).planned===0);
let seed=135;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const fields=['backend','epoch','context','programKey','vertex','fragment'];
const eq=(a,b)=>a.id===b.id||(a.shareable&&b.shareable&&fields.every(k=>a[k]===b[k]));
for(let n=0;n<1800;n++){
 const jobs=Array.from({length:1+Math.floor(rand()*32)},(_,i)=>job('j'+i,Math.floor(rand()*9)-4,{shareable:rand()>.2,epoch:Math.floor(rand()*2),context:'c'+Math.floor(rand()*3),programKey:'p'+Math.floor(rand()*3),fragment:'f'+Math.floor(rand()*2)}));
 const out=plan({jobs}),by=new Map(jobs.map(j=>[j.id,j])),assigned=new Map();
 for(const g of out.groups){
  for(const id of g.members){ok(!assigned.has(id));assigned.set(id,g.representative);}
  const expected=g.members.map(id=>by.get(id)).sort((a,b)=>b.priority-a.priority||(a.id<b.id?-1:a.id>b.id?1:0))[0];
  ok(g.representative===expected.id&&g.priority===expected.priority);
 }
 ok(assigned.size===jobs.length);
 for(let i=0;i<jobs.length;i++)for(let j=i+1;j<jobs.length;j++)ok((assigned.get(jobs[i].id)===assigned.get(jobs[j].id))===eq(jobs[i],jobs[j]),'pairwise exact equivalence');
 ok(JSON.stringify(out)===JSON.stringify(plan({jobs:jobs.slice().reverse()})));
 ok(out.requested===out.planned+out.avoided);
}
let called=0;const evil=job('evil');Object.defineProperty(evil,'vertex',{get(){called++;return 'x';}});
assert.throws(()=>plan({jobs:[evil]}),RangeError);checks++;ok(called===0);
for(const jobs of [[job('a'),job('a')],[job('a',NaN)],[job('a',0,{epoch:-1})],new Array(1),Array.from({length:513},(_,i)=>job('j'+i))]){
 assert.throws(()=>plan({jobs}),RangeError);checks++;
}
const custom=[job('a'),job('b')];custom[Symbol.iterator]=()=>{throw Error('iterator invoked')};
ok(plan({jobs:custom}).avoided===1);
const big=Array.from({length:70},(_,i)=>job('x'+i,0,{vertex:'v'.repeat(131072)}));
assert.throws(()=>plan({jobs:big}),RangeError);checks++;
const demo=plan({jobs:Array.from({length:240},(_,i)=>job('m'+i,i%10,{context:'zone'+i%12,programKey:'key'+i%12}))});
ok(demo.planned===12&&demo.avoided===228);
console.log('PASS '+checks+' checks; 1800 randomized pairwise comparisons; modeled prewarm jobs '+demo.requested+' -> '+demo.planned);

let topReads=0;const top={get jobs(){topReads++;return []}};
assert.throws(()=>plan(top),RangeError);checks++;ok(topReads===0);
assert.throws(()=>plan(Object.create({jobs:[]})),RangeError);checks++;
ok(plan({jobs:[]}).planned===0);
console.log('Top-level descriptor PASS; total '+checks);
