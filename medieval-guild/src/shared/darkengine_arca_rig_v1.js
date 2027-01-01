// A03/A06/A07/A09: adapters around pinned CHOCO IK and cloth cores.
const F=Number.isFinite,freeze=Object.freeze;
const vec=(p,n)=>Array.isArray(p)&&p.length===n&&Array.from(p).every(F);
const check=(ok,e)=>{if(!ok)throw RangeError(e);};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>Math.hypot(...a);
const unit=a=>{check(vec(a,3)&&norm(a)>1e-8,'direction');return a.map(x=>x/norm(a));};
// #1028 owns gait, sole shape, joint travel and actual solver application.
export function createArcaWalker({surface,createWalker,solveTwoBoneIK,walkerSpec,origin=[0,0],maxSlip=.035,maxPenetration=.025}={}){
 check(typeof createWalker==='function'&&typeof solveTwoBoneIK==='function'&&typeof surface?.sample==='function'&&vec(origin,2)&&F(maxSlip)&&maxSlip>=0&&F(maxPenetration)&&maxPenetration>=0,'walker adapter');
 const offset=[...origin],heightAt=(x,z)=>{const s=surface.sample(x+offset[0],z+offset[1]);return s&&s.kind!=='water'?s.y:NaN;};
 const walker=createWalker({...(walkerSpec??{}),heightAt,solveTwoBoneIK});
 let previous=[null,null],lastSafe=null;
 function inspect(signals){
  check(signals&&typeof signals.left_foot_grounded==='boolean'&&typeof signals.right_foot_grounded==='boolean','contact signals');
  const legs=walker.pose.legs,contacts=[signals.left_foot_grounded,signals.right_foot_grounded];
  const feet=legs.map((l,i)=>{
   const foot=l.foot,s=surface.sample(foot.x+offset[0],foot.z+offset[1]),point=[foot.x,foot.y,foot.z],planted=contacts[i];
   const slip=planted&&previous[i]?Math.hypot(point[0]-previous[i][0],point[2]-previous[i][2]):0;
   const penetration=s?Math.max(0,s.y-foot.y):Infinity;
   const valid=!!s&&s.kind!=='water'&&planted===l.planted&&F(l.error)&&l.error<1e-6&&penetration<=maxPenetration&&(!planted||slip<=maxSlip);
   return freeze({planted,point:freeze(point),normal:s?.normal??null,slip,penetration,error:l.error,valid});
  });
  const ok=!walker.status.fault&&feet.every(f=>f.valid);
  if(ok){previous=feet.map((f,i)=>f.planted?(previous[i]??f.point):null);lastSafe=walker.pose;}
  else walker.command('stand');
  return freeze({ok,feet:freeze(feet),fault:walker.status.fault??null,pose:ok?walker.pose:lastSafe});
 }
 return freeze({walker,inspect,resetContacts(){previous=[null,null];lastSafe=null;}});
}
// Material mask mapping follows the explicit host table, defaults are a trial palette.
const DEFAULTS=freeze([
 freeze({name:'ceramic',base:freeze([.84,.82,.76]),roughness:.26,metalness:0,opacity:1,emissive:0}),
 freeze({name:'metal',base:freeze([.55,.58,.63]),roughness:.36,metalness:1,opacity:1,emissive:0}),
 freeze({name:'rubber',base:freeze([.08,.09,.10]),roughness:.86,metalness:0,opacity:1,emissive:0}),
 freeze({name:'emissive',base:freeze([.18,.65,.9]),roughness:.4,metalness:0,opacity:1,emissive:1.4}),
 freeze({name:'silk',base:freeze([.75,.79,.86]),roughness:.48,metalness:0,opacity:.68,emissive:0})
]);
export function arcaMaterial(maskId,{quality='high',viewCos=1,table=DEFAULTS,baseTint=null}={}){
 check(['high','low'].includes(quality)&&F(viewCos)&&viewCos>=0&&viewCos<=1&&Array.isArray(table)&&table.length===5,'material input');
 const missing=!Number.isInteger(maskId)||maskId<0||maskId>4,source=table[missing?0:maskId];
 check(source&&vec(source.base,3)&&source.base.every(x=>x>=0&&x<=1)&&[source.roughness,source.metalness,source.opacity,source.emissive].every(F)&&source.roughness>=0&&source.roughness<=1&&source.metalness>=0&&source.metalness<=1&&source.opacity>=0&&source.opacity<=1&&source.emissive>=0,'material table');
 const base=baseTint===null?[...source.base]:(check(vec(baseTint,3)&&baseTint.every(x=>x>=0&&x<=1),'tint'),source.base.map((x,i)=>x*baseTint[i]));
 const fresnel=.04+.96*Math.pow(1-viewCos,5),metalness=source.metalness,roughness=quality==='low'?Math.max(.3,source.roughness):source.roughness;
 return freeze({name:source.name,id:missing?0:maskId,fallback:missing,base:freeze(base),metalness,roughness,opacity:source.opacity,emissive:source.emissive,
  fresnel:quality==='low'?.04:fresnel,clearcoat:quality==='high'&&source.name==='ceramic'?.65:0,transmission:quality==='high'&&source.name==='silk'?.25:0});
}
// Optional renderer adapter; creates and owns exactly one material instance.
export function createArcaRenderMaterial(THREE,maskId,options={}){
 const d=arcaMaterial(maskId,options),Material=options.quality==='low'?THREE?.MeshStandardMaterial:(THREE?.MeshPhysicalMaterial??THREE?.MeshStandardMaterial);
 check(typeof Material==='function'&&typeof THREE?.Color==='function','renderer material adapter');
 const color=new THREE.Color().setRGB(...d.base),emissive=new THREE.Color().setRGB(...(d.emissive>0?d.base:[0,0,0]));
 const params={color,emissive,emissiveIntensity:d.emissive,roughness:d.roughness,metalness:d.metalness,opacity:d.opacity,transparent:d.opacity<1,depthWrite:d.opacity===1};
 if(Material===THREE.MeshPhysicalMaterial){params.clearcoat=d.clearcoat;params.transmission=d.transmission;}
 const material=new Material(params);let disposed=false;
 return freeze({material,descriptor:d,dispose(){if(disposed)return false;disposed=true;material.dispose();return true;}});
}
// Reuse #365 simulation. One anchor is authoritative; optional pinned rows are
// validated at import, and armor penetrations with no feasible solve reject the pose.
export function createArcaVeil({core,segments=4,segmentLength=.17,pinWeights,release=()=>{},upload=()=>{},setVisible=()=>{}}={}){
 check(Number.isInteger(segments)&&segments>=3&&segments<=5&&F(segmentLength)&&segmentLength>0&&Array.isArray(pinWeights)&&pinWeights.length===segments+1&&pinWeights[0]===1&&pinWeights.slice(1).every(x=>x===0)&&typeof core?.createClothSimV49==='function'&&typeof core?.stepClothSimV49==='function'&&typeof core?.resetClothSimV49==='function'&&typeof release==='function'&&typeof upload==='function'&&typeof setVisible==='function','veil config');
 const sim=core.createClothSimV49({segments,segmentLength,bodyRadius:0,maxDt:.05});
 let disposed=false,last=null;
 function advance(dt,{anchor,quaternion=[0,0,0,1],wind=[0,0,0],groundY=null,armor=[]}={}){
  if(disposed)return freeze({ok:false,reason:'disposed'});
  check(F(dt)&&dt>0&&dt<=.05&&vec(anchor,3)&&vec(quaternion,4)&&Math.abs(norm(quaternion)-1)<1e-5&&vec(wind,3)&&(groundY===null||F(groundY))&&Array.isArray(armor),'veil frame');
  for(const a of armor)check(vec(a.center,3)&&F(a.radius)&&a.radius>=0,'armor');
  const backup={pos:sim.pos.slice(),prev:sim.prev.slice(),lastJoint:sim.lastJoint.slice(),time:sim.time,initialized:sim.initialized,stats:{...sim.stats}};
  const [jx,jy,jz]=anchor,[qx,qy,qz,qw]=quaternion,[windX,windY,windZ]=wind;
  const m={jx,jy,jz,qx,qy,qz,qw,windX,windY,windZ,groundY:groundY??NaN};
  core.stepClothSimV49(sim,dt,m);
  const rows=Array.from({length:segments+1},(_,i)=>Array.from(sim.pos.slice(i*3,i*3+3)));
  const collides=(a,b,s)=>{const d=sub(b,a),den=dot(d,d),t=den?clamp(dot(sub(s.center,a),d)/den,0,1):0;return norm(sub(a.map((x,i)=>x+d[i]*t),s.center))<s.radius-1e-6;};
  const unsafe=!rows.every(p=>vec(p,3))||norm(sub(rows[0],anchor))>1e-4||rows.slice(1).some((p,i)=>Math.abs(norm(sub(p,rows[i]))-segmentLength)>1e-4||(groundY!==null&&p[1]<groundY-1e-4)||armor.some(s=>collides(rows[i],p,s)));
  function rollback(){sim.pos.set(backup.pos);sim.prev.set(backup.prev);sim.lastJoint.set(backup.lastJoint);sim.time=backup.time;sim.initialized=backup.initialized;Object.assign(sim.stats,backup.stats);}
  if(unsafe){rollback();setVisible(false);return freeze({ok:false,reason:'interference',positions:null,visible:false});}
  const next=freeze(rows.map(freeze));try{upload(next);setVisible(true);}catch(e){rollback();setVisible(false);throw e;}last=next;return freeze({ok:true,positions:last,visible:true,stats:freeze({...sim.stats})});
 }
 return freeze({advance,dispose(){if(disposed)return false;disposed=true;last=null;try{setVisible(false);}finally{release();}return true;},get disposed(){return disposed;}});
}
// A09 rendering policy only. The authoritative pose is not modified or skipped.
export function createArcaRigLod({near=45,far=120,hysteresis=.15}={}){
 check([near,far,hysteresis].every(F)&&near>0&&far>near&&hysteresis>=0&&hysteresis<.4,'lod config');
 let level=0,exposure=1;
 function update({distance,quality='high',frame,light=1}={}){
  check(F(distance)&&distance>=0&&['high','low'].includes(quality)&&Number.isSafeInteger(frame)&&frame>=0&&F(light)&&light>0,'lod sample');
  const d=distance*(quality==='low'?1.5:1),up=1+hysteresis,down=1-hysteresis;
  if(level===0&&d>near*up)level=d>far*up?2:1;
  else if(level===1){if(d>far*up)level=2;else if(d<near*down)level=0;}
  else if(level===2&&d<far*down)level=d<near*down?0:1;
  exposure+=(clamp(1/Math.sqrt(light),.55,1.7)-exposure)*.12;
  const every=[1,2,4][level];
  return freeze({level,updateVisualBones:frame%every===0,shadow:level===0&&quality==='high'?'full':level<2?'proxy':'none',outline:true,exposure});
 }
 return freeze({update});
}
