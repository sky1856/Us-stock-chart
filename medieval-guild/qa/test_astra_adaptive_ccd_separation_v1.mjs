import assert from 'node:assert/strict';
import {sweepMovingCapsule as ref} from '../src/dungeon/astra_advanced_ccd_v1.mjs';
import {adaptiveCapsuleSweep as sweep} from '../src/dungeon/astra_adaptive_ccd_separation_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
let seed=821;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const zero=[0,0,0],lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),point=()=>[rand()*20-10,rand()*20-10,rand()*20-10];
const clear={p0:zero,p1:[1,0,0],a0:[3,3,0],a1:[4,3,0],b0:[3,3,1],b1:[4,3,1],radius:1};
ok(sweep(clear).mode==='separation');
const tangent={p0:zero,p1:zero,a0:[1,0,0],a1:[1,0,0],b0:[1,0,0],b1:[1,0,0],radius:1};
ok(sweep(tangent).kind!=='clear');
let gated=0,reference=0;
for(let i=0;i<5000;i++){
 const s={p0:point(),p1:point(),a0:point(),a1:point(),b0:point(),b1:point(),radius:rand()*2,tolerance:1e-4,maxNodes:512};
 const a=sweep(s);
 if(a.mode==='separation'){
  gated++;
  // Independent dense contact witness check, not proof of global accuracy.
  for(let j=0;j<=64;j++){
   const p=lerp(s.p0,s.p1,j/64),u=lerp(s.a0,s.a1,j/64),v=lerp(s.b0,s.b1,j/64);
   const d=v.map((x,k)=>x-u[k]),w=p.map((x,k)=>x-u[k]),den=d.reduce((z,x)=>z+x*x,0),t=den?Math.max(0,Math.min(1,w.reduce((z,x,k)=>z+x*d[k],0)/den)):0;
   const dist=Math.hypot(...w.map((x,k)=>x-t*d[k]));
   ok(dist>s.radius,'separation cannot overlap sampled contact');
  }
 }else{
  reference++;
  const b=ref(s);ok(a.kind===b.kind&&a.lo===b.lo&&a.hi===b.hi,'fallback exact result');
 }
 // Construct a known contact at an arbitrary continuous time, even with maxNodes=1.
 const t=rand(),u=rand(),a0=point(),a1=point(),b0=point(),b1=point(),center=lerp(lerp(a0,a1,t),lerp(b0,b1,t),u),vel=point();
 const contact={p0:center.map((v,k)=>v-t*vel[k]),p1:center.map((v,k)=>v+(1-t)*vel[k]),a0,a1,b0,b1,radius:.001,maxNodes:i%2?1:4096};
 ok(sweep(contact).kind!=='clear','known continuous contact');
}
let reads=0;const bad={...clear};Object.defineProperty(bad,'p0',{get(){reads++;return zero;}});
assert.throws(()=>sweep(bad),RangeError);checks++;ok(reads===0);
const custom=[0,0,0];custom.map=()=>{throw Error('custom map')};custom[Symbol.iterator]=()=>{throw Error('custom iterator')};
ok(sweep({...clear,p0:custom}).kind==='clear');
for(const change of [{radius:-1},{tolerance:0},{maxNodes:0},{p0:[0,,0]}]){assert.throws(()=>sweep({...clear,...change}),RangeError);checks++;}
console.log('PASS '+checks+' checks; 5000 randomized sweeps + 5000 constructed continuous contacts; early separation '+gated+' / 5000; unchanged reference fallback '+reference);
