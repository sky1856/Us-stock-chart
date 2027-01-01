// A10: ordered world transitions, movement, pilot view, save and lifecycle.
// The renderer/world/scene coordinator remain injected and authoritative.
const layers=['cluster','planet','city','ground','hangar'];
const freeze=Object.freeze;
export function createArcaIntegration({stream,motion,hangar,site,release=[]}={}){
 if(!stream?.go||!stream?.save||!stream?.restore||!stream?.dispose||!motion?.step||!motion?.save||!motion?.restore||!hangar?.enter||typeof site!=='string'||!Array.isArray(release)||!release.every(f=>typeof f==='function'))throw TypeError('integration');
 const owned=[...release];let pending=false,closed=false;
 const snapshot=()=>freeze({layer:stream.state?.layer??null,busy:pending,closed,motion:motion.snapshot(),pilot:hangar.state});
 async function go(layer){
  if(closed||pending||!layers.includes(layer)||hangar.state==='aboard')return false;
  const active=stream.state?.layer;
  if(active?Math.abs(layers.indexOf(active)-layers.indexOf(layer))>1:layer!=='cluster')return false;
  pending=true;try{return await stream.go({site,layer})===true&&!closed&&stream.state?.site===site&&stream.state?.layer===layer;}finally{pending=false;}
 }
 function step(dt,input){
  if(closed||pending||stream.state?.layer!=='ground')return snapshot();
  const before=motion.save(),s=motion.step(dt,input);if(!stream.setView(undefined,[s.position[0],s.y,s.position[1]])){motion.restore(before);throw Error('world motion commit');}
  return snapshot();
 }
 function enter(o){return !closed&&!pending&&stream.state?.layer==='hangar'&&hangar.enter(o);}
 function exit(o){return !closed&&!pending&&stream.state?.layer==='hangar'?hangar.exit(o):null;}
 function save(){
  if(closed||pending||!stream.state||hangar.state!=='outside')throw Error('save unavailable');
  if(stream.state.layer==='ground'){const m=motion.snapshot();if(!stream.setView(undefined,[m.position[0],m.y,m.position[1]]))throw Error('motion save');}
  return freeze({version:1,site,world:stream.save(),motion:motion.save()});
 }
 async function restore(s){
  if(closed||pending||hangar.state!=='outside'||s?.version!==1||s.site!==site||s.world?.site!==site||!layers.includes(s.world?.layer))return false;
  if(s.world.layer==='ground'&&(!Array.isArray(s.world.position)||!Array.isArray(s.motion?.position)||s.world.position[0]!==s.motion.position[0]||s.world.position[2]!==s.motion.position[1]))return false;
  const before=motion.save();pending=true;
  try{const restored=motion.restore(s.motion);if(s.world.layer==='ground'&&s.world.position[1]!==restored.y){motion.restore(before);return false;}const ok=await stream.restore(s.world);
   if(!ok||closed){motion.restore(before);return false;}return true;
  }catch(e){motion.restore(before);throw e;}finally{pending=false;}
 }
 function dispose(){
  if(closed)return false;closed=true;let errors=0;try{stream.dispose();}catch{errors++;}
  while(owned.length)try{owned.pop()();}catch{errors++;}
  return freeze({disposed:true,errors});
 }
 return freeze({go,step,enter,exit,snapshot,save,restore,dispose});
}
