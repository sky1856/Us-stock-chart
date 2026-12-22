import assert from 'node:assert/strict';
import {limitRagdollJoint} from '../src/dungeon/astra_ragdoll_joint_limit_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++};const near=(a,b,e=1e-10)=>{assert.ok(Math.abs(a-b)<=e,a+' != '+b);checks++};const throws=f=>{assert.throws(f);checks++};
const q=(s,t)=>[Math.cos(s/2)*Math.sin(t/2),Math.sin(s/2)*Math.cos(t/2),-Math.sin(s/2)*Math.sin(t/2),Math.cos(s/2)*Math.cos(t/2)];
const same=(a,b)=>near(Math.abs(a.reduce((s,x,i)=>s+x*b[i],0)),1);
let r=limitRagdollJoint({rotation:q(.8,.6),maxSwing:.4,minTwist:-.2,maxTwist:.3});
near(r.appliedSwing,.4);near(r.appliedTwist,.3);same(r.rotation,q(.4,.3));eq(r.limited,true);
r=limitRagdollJoint({rotation:[0,1,0,0],maxSwing:1});eq(r.singular,true);near(r.appliedSwing,1);near(r.appliedTwist,0);same(r.rotation,q(1,0));
r=limitRagdollJoint({rotation:[0,0,0,-2]});same(r.rotation,[0,0,0,1]);eq(r.limited,false);
for(const o of [{rotation:[0,0,0,0]},{rotation:[0,0,NaN,1]},{rotation:Array(4)},{rotation:[0,0,0,1],maxSwing:-1},{rotation:[0,0,0,1],minTwist:.1},{rotation:[0,0,0,1],maxTwist:-.1}])throws(()=>limitRagdollJoint(o));
for(let i=0;i<1000;i++){
 const s=(i%101)*.03,t=((i*17)%201-100)*.03;
 const input=q(s,t),opts={maxSwing:.9,minTwist:-.7,maxTwist:.5};
 const a=limitRagdollJoint({rotation:input,...opts}),b=limitRagdollJoint({rotation:input.map(x=>-x),...opts});
 near(a.swingAngle,s);near(a.twistAngle,t);near(a.appliedSwing,Math.min(s,.9));near(a.appliedTwist,Math.max(-.7,Math.min(.5,t)));
 same(a.rotation,q(a.appliedSwing,a.appliedTwist));same(a.rotation,b.rotation);near(Math.hypot(...a.rotation),1);
 const c=limitRagdollJoint({rotation:a.rotation,...opts});same(c.rotation,a.rotation);
}
console.log('ASTRA ragdoll joint checks: '+checks);
