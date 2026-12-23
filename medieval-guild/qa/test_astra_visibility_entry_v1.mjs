import assert from 'node:assert/strict';
import {visibilityEntry} from '../src/dungeon/astra_visibility_entry_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++};
const base={bounds:[-3,0,-2,1],velocity:[1,0],certified:true};
eq(visibilityEntry(base),{status:'overlap',entry:2,exit:4});
eq(visibilityEntry({...base,certified:false}),{status:'unknown',entry:null,exit:null});
eq(visibilityEntry({...base,velocity:[0,0]}).status,'no-hint');
eq(visibilityEntry({...base,horizon:2}),{status:'overlap',entry:2,exit:2});
for(let i=0;i<1000;i++){
 const x=i%19-9,y=i%17-8,vx=i%7-3,vy=i%5-2;
 const p={bounds:[x,y,x+1,y+1],velocity:[vx,vy],certified:true,horizon:8};
 const a=visibilityEntry(p);
 for(let j=0;j<=32;j++){
  const t=j/4,hit=x+vx*t<=1&&x+1+vx*t>=0&&y+vy*t<=1&&y+1+vy*t>=0;
  eq(a.status==='overlap'&&t>=a.entry&&t<=a.exit,hit);
 }
}
console.log('PASS '+checks);
