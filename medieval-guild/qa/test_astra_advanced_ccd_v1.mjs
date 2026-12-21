import assert from 'node:assert/strict';
import {sweepMovingCapsule as sweep} from '../src/dungeon/astra_advanced_ccd_v1.mjs';
const base={p0:[0,0,0],p1:[0,0,0],a0:[-2,1,0],a1:[-2,-1,0],b0:[2,1,0],b1:[2,-1,0],radius:.1};
const hit=sweep(base);
assert.equal(hit.kind,'possible');
assert.equal(hit.lo<=.45&&hit.hi>=.44998,true);
assert.equal(sweep({...base,a1:base.a0,b1:base.b0}).kind,'clear');
assert.equal(sweep({...base,radius:2}).lo,0);
assert.equal(sweep({...base,maxNodes:1}).kind,'budget');
assert.equal(sweep({...base,a0:[-2,0,0],a1:[-2,0,0],b0:[2,0,0],b1:[2,0,0]}).lo,0);
assert.equal(sweep({...base,a0:[0,1,0],a1:[0,-1,0],b0:[0,1,0],b1:[0,-1,0]}).kind,'possible');
assert.throws(()=>sweep({...base,radius:-1}),TypeError);
assert.throws(()=>sweep({...base,p0:[NaN,0,0]}),TypeError);
let seed=19;
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
for(let i=0;i<200;i++){
  const v=()=>[rand()*4-2,rand()*4-2,rand()*4-2];
  const a0=v(),a1=v(),b0=v(),b1=v(),t=rand(),u=rand();
  const p=a0.map((x,j)=>(1-u)*(x+(a1[j]-x)*t)+u*(b0[j]+(b1[j]-b0[j])*t));
  const r=sweep({p0:p,p1:p,a0,a1,b0,b1,radius:.01});
  assert.equal(r.kind!=='clear'&&r.lo<=t,true);
}
for(const key of ['p0','p1','a0','a1','b0','b1']){
  for(let i=0;i<3;i++){
    const v=[0,0,0];delete v[i];
    assert.throws(()=>sweep({...base,[key]:v}),TypeError);
  }
}
console.log('227 assertions passed');
