import assert from 'node:assert/strict';
import {solveNormalConstraints} from '../src/dungeon/astra_constraint_solver_v1.mjs';
let checks=0;
const eq=(a,b)=>{assert.equal(a,b);checks++};const near=(a,b,t=1e-6)=>{assert.ok(Math.abs(a-b)<=t, a+' != '+b);checks++};const deep=(a,b)=>{assert.deepEqual(a,b);checks++};const throws=f=>{assert.throws(f);checks++};
const body=(id,v,w=1)=>({id,invMass:w,velocity:[v,0,0]});
const contact=(id,a,b,targetSpeed=0,warmImpulse=0)=>({id,a,b,normal:[1,0,0],targetSpeed,warmImpulse});
const solve=(bodies,contacts,opts={})=>solveNormalConstraints({bodies,contacts,...opts});
const vel=(r,i)=>r.velocities.find(x=>x.id===i).velocity[0];
let r=solve([body(0,3),body(1,-1)],[contact(0,0,1)]);
eq(r.converged,true);near(vel(r,0),1);near(vel(r,1),1);near(r.impulses[0].impulse,2);
r=solve([body(0,3,0),body(1,-1)],[contact(0,0,1,2)]);
eq(r.converged,true);near(vel(r,0),3);near(vel(r,1),5);near(r.impulses[0].impulse,6);
r=solve([body(0,-1),body(1,1)],[contact(0,0,1,0,10)]);
eq(r.converged,true);near(vel(r,0),-1);near(vel(r,1),1);near(r.impulses[0].impulse,0);
r=solve([body(0,3,0),body(1,-1,0)],[contact(0,0,1)]);
eq(r.converged,false);near(r.residual,4);near(r.impulses[0].impulse,0);
r=solve([body(0,3),body(1,-1)],[contact(0,0,1)],{maxImpulse:1});
eq(r.converged,false);near(r.residual,2);near(r.impulses[0].impulse,1);
const bs=[body(0,3),body(1,0),body(2,-3)],cs=[contact(0,0,1),contact(1,1,2)];
r=solve(bs,cs,{iterations:64});eq(r.converged,true);for(let i=0;i<3;i++)near(vel(r,i),0);
deep(solve([...bs].reverse(),[...cs].reverse(),{iterations:64}),r);
eq(bs[0].velocity[0],3);eq(cs[0].warmImpulse,0);eq(solve(bs,[]).iterations,0);
for(const bodies of [[body(0,0),body(0,0)],[body(0,NaN)],[body(0,0,-1)],[body(0,0,1e-12)],Array(1)])throws(()=>solve(bodies,[]));
for(const contacts of [[contact(0,0,9)],[contact(0,0,0)],[contact(0,0,1),contact(0,1,2)],[{...contact(0,0,1),normal:[2,0,0]}],[contact(0,0,1,-1)],[contact(0,0,1,0,-1)],Array(1)])throws(()=>solve(bs,contacts));
for(const opts of [{iterations:0},{iterations:65},{tolerance:NaN},{maxImpulse:-1}])throws(()=>solve(bs,cs,opts));
for(let seed=0;seed<200;seed++){
 const a=(seed%11)-5,b=((seed*7)%13)-6,wa=1+seed%4,wb=1+seed%3,target=(seed%5)/2;
 const expected=Math.max(0,(target-(b-a))/(wa+wb));
 const bodies=[body(3,a,wa),body(9,b,wb)],contacts=[contact(4,3,9,target,seed%8)];
 const result=solve(bodies,contacts,{iterations:64,tolerance:1e-9});
 eq(result.converged,true);near(result.impulses[0].impulse,expected,1e-9);
 near(vel(result,3),a-wa*expected,1e-9);near(vel(result,9),b+wb*expected,1e-9);
 near(vel(result,3)/wa+vel(result,9)/wb,a/wa+b/wb,1e-9);
 deep(solve([...bodies].reverse(),contacts,{iterations:64,tolerance:1e-9}),result);
}

const tiny=[body(0,1e-5,1e6),body(1,2e-5,1e6)];
const cold=solve(tiny,[contact(0,0,1)]);
const huge=solve(tiny,[contact(0,0,1,0,1e6)]);
eq(huge.converged,true);eq(huge.rejectedWarm,1);deep(huge.velocities,cold.velocities);eq(huge.impulses[0].impulse,0);
const warm=solve([body(0,3),body(1,-1)],[contact(0,0,1,0,2)]);
eq(warm.rejectedWarm,0);eq(warm.converged,true);near(warm.impulses[0].impulse,2);
for(let i=0;i<100;i++){const v=10**(-9+i%8);const w=10**(i%7);const bodies=[body(0,v,w),body(1,2*v,w)];const r=solve(bodies,[contact(0,0,1,0,1e6)],{tolerance:0});eq(r.converged,true);deep(r.velocities,solve(bodies,[contact(0,0,1)],{tolerance:0}).velocities);eq(r.impulses[0].impulse,0);}

console.log('ASTRA constraint solver checks: '+checks);
