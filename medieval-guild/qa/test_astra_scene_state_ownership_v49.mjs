// node medieval-guild/qa/test_astra_scene_state_ownership_v49.mjs
import {createSceneStateOwnership,atmosphereTargets} from '../src/dungeon/astra_scene_state_ownership_v49.js';
let pass=0,fail=0;const check=(n,c)=>{if(c)pass++;else{fail++;console.log('FAIL '+n);}};
const throws=f=>{try{f();return false;}catch{return true;}};
{
 const reg=createSceneStateOwnership(),fog={color:{}},light={color:{}},sky={};
 const a=reg.claim('A',atmosphereTargets({fog,sky,keyLight:light}));
 check('five targets',a.ok&&reg.inspect().claims[0].targets===5);
 const b=reg.claim('B',[fog,{}]);check('atomic group conflict',!b.ok&&b.ownerId==='A'&&reg.inspect().active===1);
 check('alias color conflict',!reg.claim('B',[fog.color]).ok);
 const c=reg.claim('C',[{}]);check('independent claim',c.ok);
 check('require restore',throws(()=>a.handle.release()));
 check('restore failure retained',!a.handle.release(()=>false).ok&&reg.ownerOf(sky)==='A');
 check('quarantine blocks new owner',!reg.claim('B',[sky]).ok);
 check('retry succeeds',a.handle.release(()=>true).ok&&reg.ownerOf(sky)===null);
 check('idempotent release',a.handle.release(()=>{throw Error('must not run');}).alreadyReleased);
 const d=reg.claim('D',[fog]);check('handoff',d.ok);
 check('old handle no authority',!a.handle.owns(fog)&&d.handle.owns(fog));
 check('old release cannot remove new',a.handle.release(()=>true).ok&&reg.ownerOf(fog)==='D');
 check('close holds live owners',!reg.close().complete&&reg.claim('E',[{}]).reason==='closed');
 d.handle.release(()=>true);c.handle.release(()=>true);check('close drained',reg.close().complete);
}
{
 const reg=createSceneStateOwnership(),color={},fog={color},light={color};
 check('alias deduplicated',atmosphereTargets({fog,sky:color,keyLight:light}).length===3);
 const a=reg.claim('same',[fog]),b=reg.claim('same',[light]);
 check('owner label not token',a.ok&&b.ok&&!reg.claim('same',[fog]).ok);
 check('reentrant restore blocked',!a.handle.release(()=>{reg.claim('x',[{}]);return true;}).ok);
 check('failure retains only own lock',a.handle.owns(fog)&&b.handle.owns(light));
 a.handle.release(()=>true);b.handle.release(()=>true);
 check('invalid input no claims',throws(()=>reg.claim('x',[{},null]))&&reg.inspect().active===0);
 check('missing color invalid',throws(()=>atmosphereTargets({fog:{}})));
}
let seed=504;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
{
 const reg=createSceneStateOwnership(),objects=Array.from({length:32},()=>({})),active=[];let seq=0;
 for(let i=0;i<1200;i++){
  if(rnd()<.65){
   const targets=[...new Set(Array.from({length:1+Math.floor(rnd()*4)},()=>objects[Math.floor(rnd()*objects.length)]))],id='o'+(++seq);
   const expected=targets.every(t=>reg.ownerOf(t)===null),r=reg.claim(id,targets);
   check('atomic claim '+i,r.ok===expected);
   if(r.ok)active.push({id,targets,h:r.handle});
   else check('no partial claim '+i,targets.every(t=>reg.ownerOf(t)!==id));
  }else if(active.length){
   const j=Math.floor(rnd()*active.length),a=active[j];
   if(rnd()<.2){check('failure locks '+i,!a.h.release(()=>false).ok&&a.targets.every(t=>reg.ownerOf(t)===a.id));}
   else{check('release '+i,a.h.release(()=>true).ok&&a.targets.every(t=>reg.ownerOf(t)===null));active.splice(j,1);}
  }
  check('ownership invariant '+i,reg.inspect().active===active.length&&active.every(a=>a.targets.every(t=>reg.ownerOf(t)===a.id)));
 }
 for(const a of active)a.h.release(()=>true);check('stress drained',reg.close().complete);
}
console.log('ASTRA state ownership QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
