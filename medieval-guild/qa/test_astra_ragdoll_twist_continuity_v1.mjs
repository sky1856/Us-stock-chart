import assert from 'node:assert/strict';
import {limitRagdollJoint} from '../src/dungeon/astra_ragdoll_joint_limit_v1.mjs';
import {limitRagdollJointContinuous as adapt} from '../src/dungeon/astra_ragdoll_twist_continuity_v1.mjs';
let checks=0;
const ok=(v,msg)=>{assert.ok(v,msg);checks++;};
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const angle=(a,b)=>2*Math.acos(Math.min(1,Math.abs(dot(a,b))));
const pose=(d,t,phi=0)=>[d*Math.sin(t/2),Math.sqrt(1-d*d)*Math.cos(phi),Math.sqrt(1-d*d)*Math.sin(phi),d*Math.cos(t/2)];
const limits={maxSwing:Math.PI/2,minTwist:-.2,maxTwist:.2};
const a=pose(1e-11,1),b=pose(1e-11,-1);
const old=angle(limitRagdollJoint({rotation:a,...limits}).rotation,limitRagdollJoint({rotation:b,...limits}).rotation);
const p=adapt({rotation:a,...limits}),q=adapt({rotation:b,...limits,previous:p.state});
const improved=angle(p.rotation,q.rotation);
ok(old>1,'reproduce DOT jump');ok(improved<1e-7,'hold near singular');
let seed=12345;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let i=0;i<2000;i++){
 const phi=rand()*2*Math.PI,t=(rand()*2-1)*Math.PI;
 const rotation=pose(.001+rand()*.999,t,phi);
 const ref=limitRagdollJoint({rotation,...limits}),result=adapt({rotation,...limits});
 ok(!result.ambiguous);ok(angle(ref.rotation,result.rotation)<1e-7);ok(Math.abs(result.appliedTwist-ref.appliedTwist)<1e-12);
 const near=pose(i%2?0:1e-11,t,phi),prev=adapt({rotation:pose(.01,t,phi),...limits}).state;
 const x=adapt({rotation:near,...limits,previous:prev}),y=adapt({rotation:near.map(v=>-v),...limits,previous:prev});
 ok(x.ambiguous);ok(angle(x.rotation,y.rotation)<1e-7);ok(Math.abs(x.twistAngle-prev.twist)<1e-12);ok(Math.abs(Math.hypot(...x.rotation)-1)<1e-12);ok(dot(x.rotation,prev.rotation)>=-1e-12);
 const check=limitRagdollJoint({rotation:x.rotation});
 ok(check.swingAngle<=limits.maxSwing+1e-10);ok(check.twistAngle>=limits.minTwist-1e-10&&check.twistAngle<=limits.maxTwist+1e-10);
 ok(Object.isFrozen(x.state)&&Object.isFrozen(x.rotation));
}
for(const args of [{threshold:0},{threshold:NaN},{previous:{rotation:[0,0,0,1],twist:4}},{rotation:[0,0,0,0]}]){assert.throws(()=>adapt({rotation:a,...args}),RangeError);checks++;}
console.log(`DOT counterexample: baseline=${old.toFixed(9)} rad, adapter=${improved.toFixed(9)} rad; PASS ${checks} checks`);

let state=adapt({rotation:pose(.01,1),...limits}).state;
state=adapt({rotation:pose(.999e-6,-1),...limits,previous:state}).state;
let peak=0;
for(let i=0;i<100;i++){
 const r=adapt({rotation:pose(1.001e-6,-1),...limits,previous:state});
 const step=angle(state.rotation,r.rotation);peak=Math.max(peak,step);
 ok(step<=.1000001,'bounded exit');
 ok(r.appliedSwing<=limits.maxSwing+1e-12&&Math.abs(r.appliedTwist)<=.200000000001);
 state=r.state;
}
ok(!state.transitioning,'converges');
ok(angle(state.rotation,limitRagdollJoint({rotation:pose(1.001e-6,-1),...limits}).rotation)<1e-7,'reaches reference');
for(let i=0;i<1000;i++){
 const d=(i%2?.999:1.001)*1e-6;
 const r=adapt({rotation:pose(d,i%3?1:-1),...limits,previous:state});
 ok(angle(state.rotation,r.rotation)<=.1000001,'bounded reentry');
 const ref=limitRagdollJoint({rotation:r.rotation});
 ok(ref.swingAngle<=limits.maxSwing+1e-10&&Math.abs(ref.twistAngle)<=.2000000001);
 state=r.state;
}
for(const maxStep of [0,NaN,4]){assert.throws(()=>adapt({rotation:a,maxStep}),RangeError);checks++;}
console.log('Handoff peak='+peak.toFixed(9)+' rad; total PASS '+checks+' checks');
