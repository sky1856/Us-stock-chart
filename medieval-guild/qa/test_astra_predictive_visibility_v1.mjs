import assert from 'node:assert/strict';
import {planPredictiveVisibility} from '../src/dungeon/astra_predictive_visibility_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const deep=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const item=(id,bounds,velocity=[0,0],errorPerFrame=[0,0],certified=true)=>({id,bounds,velocity,errorPerFrame,certified});
const plan=(items,opts={})=>planPredictiveVisibility({items,...opts});
deep(plan([item(3,[2,.2,3,.4],[-1,0]),item(2,[.2,.2,.3,.3]),item(1,[2,2,3,3]),item(0,[2,2,3,3],[0,0],[0,0],false)]),{visible:[2],prewarm:[3],noHint:[1],unknown:[0]});
deep(plan([item(1,[2,.2,3,.4],[0,0],[.5,0])]).prewarm,[1]);
deep(plan([item(1,[2,.2,3,.4],[-2,0])],{horizon:0}).noHint,[1]);
deep(plan([item(1,[1,0,2,1])]).visible,[1]);
for(const items of [[item(1,[0,0,1,1]),item(1,[0,0,1,1])],[item(1,[1,0,0,1])],[item(1,[2,2,3,3],[NaN,0])],[item(1,[2,2,3,3],[0,0],[-1,0])],Array(1)])throws(()=>plan(items));
throws(()=>plan([],{horizon:9}));
for(let seed=0;seed<100;seed++){
 const items=Array.from({length:40},(_,i)=>{const x=((seed*17+i*7)%31-15)/5,y=((seed*13+i*11)%29-14)/5;return item(i,[x,y,x+.2,y+.3],[(i%7-3)/4,(i%5-2)/4],[.2,.15]);});
 const result=plan(items,{horizon:3});
 deep(plan([...items].reverse(),{horizon:3}),result);
 eq(new Set([...result.visible,...result.prewarm,...result.noHint,...result.unknown]).size,items.length);
 const selected=new Set([...result.visible,...result.prewarm]);
 for(const a of items)for(let t=0;t<=3;t+=.25)for(const sign of [-1,1]){
  const dx=t*(a.velocity[0]+sign*a.errorPerFrame[0]),dy=t*(a.velocity[1]-sign*a.errorPerFrame[1]);
  const [x0,y0,x1,y1]=a.bounds;
  if(x0+dx<=1&&x1+dx>=0&&y0+dy<=1&&y1+dy>=0)eq(selected.has(a.id),true);
 }
}
console.log('ASTRA predictive visibility checks: '+checks);
