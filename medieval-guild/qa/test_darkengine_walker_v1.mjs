import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as T from '../vendor/three/three.module.min.js';
import {createWalker,driveRatio,trackHeight,plateClearance,WALKER as C} from '../src/shared/darkengine_walker_v1.js';
import {createWalkerRig} from '../src/shared/darkengine_walker_rig_v1.js';

const rig={pilot:'p',partner:'q',base:1000,ready:true,hull:100,sync:96,power:960};
const run=(w,count,dt=1/120)=>{for(let i=0;i<count;i++)w.update(dt);};
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const close=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps, a+' != '+b);
function vertexRange(object,axis){
  const v=new T.Vector3();
  let min=Infinity,max=-Infinity;
  object.traverse(m=>{
    if(!m.isMesh)return;
    const a=m.geometry.attributes.position;
    for(let j=0;j<a.count;j++){
      const x=v.fromBufferAttribute(a,j).applyMatrix4(m.matrixWorld).dot(axis);
      min=Math.min(min,x);max=Math.max(max,x);
    }
  });
  assert.ok(min<max);
  return {min,max};
}
for(const kind of ['flat','ramp','stairs']){
  test(kind+' — 2,400 samples, planted feet, full rigid sole and actual plate vertices',()=>{
    const scene=new T.Scene(), model=createWalkerRig({THREE:T,scene});
    const heightAt=trackHeight(kind),w=createWalker({heightAt});
    w.command('walk');
    let previous=w.pose,slip=0,gap=Infinity,bend=0,penetration=0;
    for(let i=0;i<2400;i++){
      const p=w.update(1/120);
      assert.equal(w.status.fault,null);
      assert.ok(p.legs.some(l=>l.planted));
      const y=heightAt(0,p.z);
      model.apply(p,y);
      model.root.updateMatrixWorld(true);
      for(let j=0;j<2;j++){
        const leg=p.legs[j],foot=leg.foot,prior=previous.legs[j];
        const {thigh,shin,sole,upper,lower}=model.links[j];
        close(dist(leg.hip,leg.knee),C.thigh);
        close(dist(leg.knee,leg.ankle),C.shin);
        assert.ok(leg.bend>=C.minKnee&&leg.bend<=C.maxKnee);
        bend=Math.max(bend,leg.bend);
        if(leg.planted&&prior.planted)slip=Math.max(slip,Math.hypot(
          foot.x-prior.foot.x,foot.y-prior.foot.y,foot.z-prior.foot.z));
        for(let k=0;k<=32;k++){
          const d=-C.heel+(C.heel+C.toe)*k/32;
          const v=new T.Vector3(0,0,d).applyMatrix4(sole.matrixWorld);
          const error=heightAt(v.x,v.z+p.z)-y-v.y;
          penetration=Math.max(error,penetration);
          if(leg.planted)close(error,0);
        }
        // Independent world-space bisector, calculated from the rendered links.
        const dir=new T.Vector3(0,-1,0).transformDirection(upper.matrixWorld)
          .add(new T.Vector3(0,-1,0).transformDirection(lower.matrixWorld)).normalize();
        const delta=vertexRange(shin,dir).min-vertexRange(thigh,dir).max;
        gap=Math.min(gap,delta);
        assert.ok(delta>=leg.armor.gap-1e-6);
        const ankle=new T.Vector3(0,C.ankle,0).applyMatrix4(sole.matrixWorld);
        close(ankle.distanceTo(new T.Vector3(0,-C.shin,0).applyMatrix4(lower.matrixWorld)),0);
      }
      previous=p;
    }
    console.log('Walker',kind,JSON.stringify({steps:w.status.steps,slip,penetration,gap,
      maxKneeDeg:bend*180/Math.PI,error:w.status.peakError,...model.stats}));
    assert.ok(w.status.steps>=19);
    assert.ok(gap>=C.minGap-1e-6);
    assert.ok(penetration<1e-7);assert.equal(slip,0);
    model.dispose();
  });
}
test('fixed step trajectory agrees at 24, 30, 60, 120 Hz',()=>{
  let expected;
  for(const fps of [24,30,60,120]){
    const w=createWalker({rig,heightAt:trackHeight('stairs')});
    w.command('walk');run(w,12*fps,1/fps);
    if(expected)assert.deepEqual(w.pose,expected);
    expected=w.pose;
  }
});
test('single step settles without issuing extra strides, then stand closes the stance',()=>{
  const w=createWalker();w.command('single');run(w,600);
  assert.equal(w.status.steps,1);assert.equal(w.status.mode,'idle');
  close(w.pose.z,1.1);
  w.command('stand');run(w,500);
  assert.equal(w.status.steps,2);
  close(w.pose.legs[0].foot.z,w.pose.legs[1].foot.z);
  assert.equal(w.pose.support,'both');
});
test('power removal at different phases commits the swing and parks with two feet',()=>{
  for(const n of [0,1,31,56,108,132,215,247,468]){
    const w=createWalker({heightAt:trackHeight('stairs'),rig});
    w.command('walk');run(w,n);
    const before=w.pose;
    w.setRig(null);
    assert.equal(w.pose,before);
    assert.equal(w.command('walk'),false);
    run(w,500);
    assert.equal(w.status.mode,'offline');
    assert.equal(w.pose.support,'both');
    close(w.pose.legs[0].foot.z,w.pose.legs[1].foot.z);
    assert.ok(w.setRig(rig));assert.equal(w.status.mode,'idle');
  }
});
test('invalid crew, output or damage cannot energize a drive',()=>{
  close(driveRatio(rig),.96);
  for(const bad of [{partner:null},{pilot:'q'},{sync:NaN},{hull:0},{power:1001},{ready:false},{base:0}])
    assert.equal(driveRatio({...rig,...bad}),0);
  close(driveRatio({...rig,hull:50}),.48);
});
test('late speed adjustment does not teleport an active foot',()=>{
  const a=createWalker(),b=createWalker();
  for(const w of [a,b]){w.command('walk');run(w,61);}
  a.setSpeed(2);run(a,52);run(b,52);
  assert.deepEqual(a.pose,b.pose);
  run(a,400);run(b,400);assert.ok(a.status.steps>b.status.steps);
});
test('unsafe riser, missing height and terrain obstacle stop before the first lift',()=>{
  for(const fn of [(x,z)=>z>1?1.2:0,(x,z)=>z>1?NaN:0,
    (x,z)=>z>1&&z<1.44?1.5:0,(x,z)=>z>1.95?.23:0]){
    const w=createWalker({heightAt:fn}),before=w.pose;
    w.command('walk');run(w,150);
    assert.ok(w.status.fault);assert.equal(w.pose,before);
    assert.equal(w.status.steps,0);assert.equal(w.command('walk'),false);
  }
});
test('host solver faults retain the last valid pose',()=>{
  let fail=false;
  const w=createWalker({solveTwoBoneIK:(a,b,l1,l2)=>{
    if(fail)return null;
    const angle=Math.acos((l1*l1+4.51**2-l2*l2)/(2*l1*4.51));
    return {knee:[a[0],a[1]-l1*Math.cos(angle),l1*Math.sin(angle)]};
  }});
  const before=w.pose;fail=true;
  w.command('walk');w.update(.02);
  assert.match(w.status.fault,/host IK/);assert.equal(w.pose,before);
});
test('joint stops, invalid time and no implicit command on a fault',()=>{
  const w=createWalker();
  for(const n of [NaN,-1,1,Infinity])assert.throws(()=>w.update(n));
  assert.throws(()=>w.setSpeed(99));assert.throws(()=>w.command('bad'));
  assert.throws(()=>plateClearance(2.1));assert.throws(()=>trackHeight('unknown'));
  assert.throws(()=>createWalker({heightAt:()=>NaN}));
  assert.equal(w.status.mode,'idle');
});
test('diagnostics do not recreate GPU resources and removal preserves the host scene',()=>{
  const scene=new T.Scene(),sentinel=new T.Group();scene.add(sentinel);
  const m=createWalkerRig({THREE:T,scene}),w=createWalker();
  const all=new Set();
  function count(){m.root.traverse(o=>{if(o.geometry)all.add(o.geometry);if(o.material)all.add(o.material);});}
  count();const n=all.size;
  let released=0;
  for(const r of all)r.addEventListener('dispose',()=>++released);
  for(let k=0;k<80;++k){m.inspect(k%2);m.apply(w.pose);count();}
  assert.equal(all.size,n);assert.ok(m.stats.batches<48);
  assert.equal(m.dispose(),true);assert.equal(m.dispose(),false);
  assert.equal(m.apply(w.pose),false);assert.equal(released,n);
  assert.deepEqual(scene.children,[sentinel]);
  w.dispose();assert.equal(w.command('walk'),false);assert.equal(w.status.mode,'disposed');
});

const root=process.env.WALKER_COMPAT;
test('pinned #364 solver and #1026 world remain compatible',{skip:!root},async()=>{
  const file=p=>pathToFileURL(resolve(root,p));
  const {solveTwoBoneIK}=await import(file('ik/medieval-guild/src/dungeon/darkchoco_waterfoam_decals_ik_v49.js'));
  const {createStellarWorld}=await import(file('stellar/medieval-guild/src/shared/darkengine_stellar_world_v1.js'));
  const sample=JSON.parse(await readFile(file('stellar/medieval-guild/preview/arca-stellar-world.json'),'utf8'));
  const world=createStellarWorld(sample),status=day=>world.at(day).rigs[0];
  const w=createWalker({solveTwoBoneIK,rig:status(0),heightAt:trackHeight('stairs')});
  w.command('walk');run(w,360);
  assert.ok(w.status.steps>=2);close(w.status.power,.96);
  w.setRig(status(120));close(w.status.power,.643);
  w.setRig(status(360));run(w,600);
  assert.equal(w.status.mode,'offline');assert.equal(w.pose.support,'both');
  assert.ok(w.setRig(status(720)));assert.equal(w.status.mode,'idle');
  assert.equal(w.status.fault,null);
});

test('JSON restores a committed stride, double support and sub-tick time on each track',()=>{
  for(const kind of ['flat','ramp','stairs'])for(const n of [0,1,11,63,120,125,190,241,450]){
    const heightAt=trackHeight(kind),a=createWalker({heightAt}),b=createWalker({heightAt});
    a.command('walk');run(a,n);a.update(.00125);a.setSpeed(.74);
    const snapshot=JSON.parse(JSON.stringify(a.save()));
    assert.deepEqual(b.restore(snapshot),a.pose);
    assert.deepEqual(b.status,a.status);
    run(b,400);run(a,400);
    assert.deepEqual(b.pose,a.pose);assert.deepEqual(b.save(),a.save());
    assert.equal(b.status.fault,null);
  }
});
test('restore never replaces host power, accepts a braking stride and rejects invalid samples atomically',()=>{
  const a=createWalker({rig});
  a.command('walk');run(a,70);
  const saved=a.save();
  const changed=createWalker({rig,heightAt:trackHeight('stairs')});
  const initial=changed.pose;
  assert.throws(()=>changed.restore(saved),/terrain changed/);
  assert.equal(changed.pose,initial);
  const badSnapshots=[
    {...saved,version:2},{...saved,phase:.01},{...saved,progress:NaN},
    {...saved,step:{...saved.step,rate:-1}},{...saved,step:null},
    {...saved,feet:[saved.feet[0],{...saved.feet[1],z:22}]},
    {...saved,step:{...saved.step,to:{...saved.step.to,z:4.4}}}
  ];
  for(const invalid of badSnapshots){
    assert.throws(()=>a.restore(invalid));assert.deepEqual(a.save(),saved);
  }
  a.setRig(null);
  const b=createWalker({rig:null});
  assert.throws(()=>b.restore(saved),/incompatible drive/);
  b.restore(JSON.parse(JSON.stringify(a.save())));
  run(b,500);run(a,500);
  assert.deepEqual(b.save(),a.save());
  assert.equal(b.status.mode,'offline');assert.equal(b.pose.support,'both');
  b.dispose();assert.throws(()=>b.restore(saved));assert.throws(()=>b.save());
});
test('data-driven joint channels enforce stops and mirror arm motion without changing leg IK',()=>{
  const scene=new T.Scene(),w=createWalker();
  const opts=motion=>({THREE:T,scene,motion});
  for(const bad of [{badName:{}},{headYaw:{bias:NaN}},{headYaw:{min:-5}},
    {chestRoll:{max:-.01}},{shoulderPitch:{mirror:true}},{headPitch:{min:.1,max:-.1}}])
    assert.throws(()=>createWalkerRig(opts(bad)));
  assert.equal(scene.children.length,0);
  const def={chestRoll:{weight:2,min:-.04,max:.03},shoulderPitch:{stride:3},headYaw:{bias:.2,stride:0}};
  const m=createWalkerRig(opts(def));
  def.chestRoll.max=1;
  const part=name=>m.root.getObjectByName(name);
  assert.equal(Object.keys(m.profile).length,12);
  w.command('walk');run(w,80);
  const p=w.pose;
  m.apply(p);close(part('Chest').rotation.z,.03);close(part('Helmet').rotation.y,.2);
  close(part('Arm 1').rotation.x,.53);close(part('Arm -1').rotation.x,-.42);
  close(part('Arm 1').rotation.z,-part('Arm -1').rotation.z);
  close(m.links[0].shin.position.y,-p.legs[0].armor.trim);
  run(w,125);m.apply(w.pose);close(part('Chest').rotation.z,-.04);
  m.dispose();
});
