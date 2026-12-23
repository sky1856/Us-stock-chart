import assert from 'node:assert/strict';
import {outsideFrustum,prepareFrustumCuller} from '../src/dungeon/astra_visibility_reference_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
let seed=1971;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const v=n=>rand()*n-n/2;
for(let i=0;i<200;i++){
 const scale=[.001,1,1000,1e8][i%4],planes=Array.from({length:6},()=>[v(scale),v(scale),v(scale),v(scale)]);
 const c=prepareFrustumCuller(planes,i);eq(c.valid,true);
 for(let j=0;j<250;j++){
  const min=Array.from({length:3},()=>v(scale)),max=min.map(x=>x+rand()*scale/4),box={min,max};
  eq(c.outside(box,i),outsideFrustum(box,planes));eq(c.outside(box,i+1),false);
 }
}
const planes=[[1,0,0,1],[-1,0,0,1],[0,1,0,1],[0,-1,0,1],[0,0,1,1],[0,0,-1,1]],c=prepareFrustumCuller(planes,42);
const far={min:[2,0,0],max:[3,1,1]};eq(c.outside(far,42),true);
planes[1][3]=100;eq(c.outside(far,42),true);eq(c.outside(far,43),false);
let reads=0;const accessor=[];Object.defineProperty(accessor,'0',{get(){reads++;return 2}});accessor.length=3;
for(const box of [null,{}, {min:accessor,max:[3,1,1]},{min:Array(3),max:[3,1,1]},{min:[NaN,0,0],max:[3,1,1]},{min:[3,0,0],max:[2,1,1]}])eq(c.outside(box,42),false);
for(const invalid of [null,[],Array(6),[[0,0,0,1],...planes.slice(1)]]){const bad=prepareFrustumCuller(invalid,42);eq(bad.valid,false);eq(bad.outside(far,42),false);}
eq(prepareFrustumCuller(planes,-1).valid,false);eq(reads,0);eq(Object.isFrozen(c),true);
const p=prepareFrustumCuller([[1,0,0,1],[-1,0,0,1],[0,1,0,1],[0,-1,0,1],[0,0,1,1],[0,0,-1,1]],9);
for(const x of [1,1+Number.EPSILON,1+1e-12,1-1e-12])eq(p.outside({min:[x,0,0],max:[x,0,0]},9),outsideFrustum({min:[x,0,0],max:[x,0,0]},[[1,0,0,1],[-1,0,0,1],[0,1,0,1],[0,-1,0,1],[0,0,1,1],[0,0,-1,1]]));
console.log('ASTRA prepared frustum QA '+checks+' PASS');
