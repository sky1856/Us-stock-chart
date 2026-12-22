import assert from 'node:assert/strict';
import {sphereBuoyancy} from '../src/dungeon/astra_sphere_buoyancy_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const near=(a,b,e=1e-10)=>{assert.ok(Math.abs(a-b)<=e*Math.max(1,Math.abs(b)),a+' != '+b);checks++};const throws=f=>{assert.throws(f);checks++};
const calc=(surfaceY,opts={})=>sphereBuoyancy({center:[0,0,0],radius:1,surfaceY,...opts});
let r=calc(-1);eq(r.volume,0);eq(r.centerOfBuoyancy,null);eq(r.force[1],0);
r=calc(0);near(r.volume,2*Math.PI/3);near(r.verticalOffset,-3/8);near(r.force[1],1000*9.81*2*Math.PI/3);
r=calc(1);near(r.volume,4*Math.PI/3);near(r.verticalOffset,0);eq(r.fraction,1);
eq(calc(-2).fraction,0);eq(calc(2).fraction,1);eq(calc(0,{density:0}).force[1],0);eq(calc(0,{gravity:0}).force[1],0);
r=calc(5,{center:[2,5,3],radius:2});near(r.centerOfBuoyancy[0],2);near(r.centerOfBuoyancy[1],4.25);near(r.centerOfBuoyancy[2],3);
for(const opts of [{radius:0},{radius:Infinity},{center:Array(3)},{center:[0,NaN,0]},{density:-1},{gravity:-1},{surfaceY:Infinity}])throws(()=>calc(0,opts));
let prev=0;
for(let i=0;i<=1000;i++){
 const y=-1+2*i/1000,a=calc(y),b=calc(-y);
 near(a.fraction+b.fraction,1);near(a.volume+b.volume,4*Math.PI/3);
 eq(a.fraction>=prev,true);prev=a.fraction;
 if(i>0){eq(a.verticalOffset<=0&&a.verticalOffset>=-1,true);eq(a.centerOfBuoyancy[1]<=y+1e-12,true);}
}
 // Independent numerical integration of horizontal circular slices.
for(let i=1;i<=20;i++){
 const y=-1+i/10,step=(y+1)/10000;let v=0,m=0;
 for(let j=0;j<10000;j++){const z=-1+(j+.5)*step,area=Math.PI*(1-z*z);v+=area*step;m+=z*area*step;}
 const a=calc(y);near(a.volume,v,1e-7);near(a.verticalOffset,m/v,1e-7);
}
console.log('ASTRA buoyancy checks: '+checks);
