import assert from 'node:assert/strict';
import {integrateVolumeSegments as integrate,VOLUME_STEP_GLSL} from '../src/dungeon/astra_volumetric_segment_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const near=(a,b,t=1e-10)=>Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b));
function reference(cells,depth,bg){
 let T=1,left=depth,color=[0,0,0];
 for(const c of cells){
  const l=Math.min(left,c.length);left-=l;
  const tr=Math.exp(-c.extinction*l),alpha=-Math.expm1(-c.extinction*l);
  color=color.map((x,i)=>x+T*alpha*c.source[i]);T*=tr;
 }
 return {T,color:color.map((x,i)=>x+T*bg[i])};
}
const cell=(length,extinction,source=[1,.5,.25])=>({length,extinction,source});
let x=integrate({segments:[cell(10,.2)],depth:3,background:[.2,.3,.4]});
ok(near(x.transmittance,Math.exp(-.6)));ok(x.clippedLength===3);
ok(near(x.color[0],1-Math.exp(-.6)+.2*Math.exp(-.6)));
x=integrate({segments:[cell(2,0,[999,999,999])],background:[.1,.2,.3]});
ok(x.transmittance===1&&x.color[2]===.3&&x.evaluatedRuns===0);
const homogeneous=Array.from({length:512},()=>cell(.02,.4));
x=integrate({segments:homogeneous});ok(x.mergedRuns===1&&x.evaluatedRuns===1);ok(near(x.transmittance,Math.exp(-4.096)));
const dense=Array.from({length:512},(_,i)=>cell(1,1,[1+(i%2),.2,.3]));
const exact=integrate({segments:dense,background:[1,2,3]});
const fast=integrate({segments:dense,background:[1,2,3],tolerance:1e-6});
ok(fast.earlyTerminated&&fast.evaluatedRuns<20);ok(fast.transmittance===exact.transmittance);
ok(fast.color.every((v,i)=>Math.abs(v-exact.color[i])<=fast.errorBound+1e-12));
let seed=301;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let i=0;i<2000;i++){
 const cells=Array.from({length:1+Math.floor(rand()*32)},()=>cell(rand()*4,rand()*2,[rand()*4,rand()*4,rand()*4]));
 const bg=[rand()*8,rand()*8,rand()*8],depth=rand()*70,tolerance=rand()*.001;
 const a=integrate({segments:cells,depth,background:bg}),b=reference(cells,depth,bg),c=integrate({segments:cells,depth,background:bg,tolerance});
 ok(near(a.transmittance,b.T));ok(a.color.every((v,j)=>near(v,b.color[j])));
 ok(c.transmittance===a.transmittance);ok(c.errorBound<=tolerance+1e-15);
 ok(c.color.every((v,j)=>Math.abs(v-a.color[j])<=c.errorBound+1e-11));
 ok(c.evaluatedRuns<=a.evaluatedRuns);ok(a.transmittance>=0&&a.transmittance<=1);
 const split=cells.flatMap(v=>[cell(v.length*.5,v.extinction,v.source),cell(v.length*.5,v.extinction,v.source)]);
 const d=integrate({segments:split,depth,background:bg});
 ok(d.color.every((v,j)=>near(v,a.color[j])));ok(near(d.transmittance,a.transmittance));
}
for(let i=0;i<1000;i++){
 const t=i*1e-6;
 const a=t*(1-t*(.5-t/6));
 ok(Math.abs(a+Math.expm1(-t))<1e-12);
}
for(const args of [{segments:[cell(-1,1)]},{segments:[cell(1,-1)]},{segments:[cell(1,1,[0,NaN,1])]},{segments:[cell(1,1,[0,,1])]},{segments:[,]},{segments:[],depth:-1},{segments:[],tolerance:NaN}]){
 let failed=false;try{integrate(args)}catch(e){failed=e instanceof RangeError}ok(failed);
}
ok(VOLUME_STEP_GLSL.includes('astraVolumeStep'));
console.log('PASS '+checks+' checks; homogeneous 512->1 run; dense 512->'+fast.evaluatedRuns+' runs, error bound '+fast.errorBound);
