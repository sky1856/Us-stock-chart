import {createCockpitCamera} from './darkengine_flight_camera_v1.js';
// A02/A04/A08. M02 supplies a read-only sweep (from,to,radius,{dt}) -> first hit or null.
// dt=0 is occupancy only; movement dt is the actual simulation interval.
const F=Number.isFinite,freeze=Object.freeze;
const vec=(p,n)=>Array.isArray(p)&&p.length===n&&Array.from(p).every(F);
const check=(ok,e)=>{if(!ok)throw RangeError(e);};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const pass=s=>s&&s.kind!=='water';
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
export function createArcaMotion({surface,sweep,position,yaw=0,speed=4,turnRate=2,radius=.5,routeRevision,maxSlopeRad=Math.PI/4,maxStep=.45}={}){
 check(typeof surface?.sample==='function'&&typeof surface?.trace==='function'&&typeof sweep==='function'&&vec(position,2)&&[yaw,speed,turnRate,radius,maxSlopeRad,maxStep].every(F)&&speed>0&&speed<=100&&turnRate>0&&radius>0&&typeof routeRevision==='string'&&routeRevision.length>0,'motion config');
 let p=[...position],angle=wrap(yaw),motion='idle',revision=0,reason=null,velocity=[0,0];
 const spawn=surface.sample(...p);check(pass(spawn)&&F(spawn.y),'spawn');
 const start=[p[0],spawn.y,p[1]];check(sweep(start,start,radius,{dt:0})===null,'occupied spawn');
 function snapshot(){const h=surface.sample(...p);return freeze({version:2,routeRevision,revision,position:freeze([...p]),y:h?.y??null,yaw:angle,motion,reason,velocity:freeze([...velocity])});}
 function step(dt,input={}){
  check(F(dt)&&dt>0&&dt<=.25,'dt');
  const {forward=0,strafe=0,turn=0,enabled=true}=input;check([forward,strafe,turn].every(x=>F(x)&&Math.abs(x)<=1),'input');
  const nextAngle=enabled===true?wrap(angle+turn*turnRate*dt):angle;
  if(enabled!==true||(!forward&&!strafe)){angle=nextAngle;motion='idle';reason=enabled===true?null:'power';velocity=[0,0];revision++;return snapshot();}
  const scale=speed*dt/Math.max(1,Math.hypot(forward,strafe)),dx=(Math.sin(nextAngle)*forward+Math.cos(nextAngle)*strafe)*scale,dz=(Math.cos(nextAngle)*forward-Math.sin(nextAngle)*strafe)*scale;
  const dest=[p[0]+dx,p[1]+dz],ground=surface.trace(p,dest,{maxSlopeRad,maxStep});
  check(ground&&typeof ground.ok==='boolean'&&F(ground.t)&&ground.t>=0&&ground.t<=1,'surface response');
  const startY=surface.sample(...p).y,endY=surface.sample(...dest)?.y??startY;
  const hit=sweep(freeze([p[0],startY,p[1]]),freeze([dest[0],endY,dest[1]]),radius,{dt});
  if(hit!==null)check(hit&&F(hit.t)&&hit.t>=0&&hit.t<=1&&vec(hit.normal,3)&&typeof hit.id==='string','collision response');
  const groundedT=ground.ok?1:ground.t,collision=hit!==null&&hit.t<=groundedT,blocked=collision||!ground.ok;
  const t=collision?hit.t:groundedT;
  const safe=blocked?Math.max(0,t-1e-5/Math.max(1e-5,Math.hypot(dx,dz))):1;
  const candidate=mix(p,dest,safe);if(!pass(surface.sample(...candidate))){reason='unsafe';motion='blocked';velocity=[0,0];revision++;return snapshot();}
  p=candidate;angle=nextAngle;motion=blocked?'blocked':'moving';reason=collision?'collision:'+hit.id:ground.reason;velocity=blocked?[0,0]:[dx/dt,dz/dt];revision++;
  return snapshot();
 }
 function save(){const s=snapshot();return freeze({version:2,routeRevision,revision:s.revision,position:s.position,yaw:s.yaw,motion:s.motion});}
 function restore(s,{allowLegacy=false}={}){
  // Intentional gameplay restore, not authority over online world revisions.
  if(s?.version===1&&allowLegacy===true)s={version:2,routeRevision,revision:0,position:s.position.length===3?[s.position[0],s.position[2]]:s.position,yaw:0,motion:'idle'};
  check(s?.version===2&&s.routeRevision===routeRevision&&Number.isSafeInteger(s.revision)&&s.revision>=0&&vec(s.position,2)&&F(s.yaw)&&Math.abs(s.yaw)<=Math.PI&&['idle','moving','blocked'].includes(s.motion)&&pass(surface.sample(...s.position)),'incompatible motion save');
  const h=surface.sample(...s.position),hit=sweep([s.position[0],h.y,s.position[1]],[s.position[0],h.y,s.position[1]],radius,{dt:0});check(hit===null,'occupied restore');
  p=[...s.position];angle=s.yaw;revision=s.revision;motion='idle';reason=null;velocity=[0,0];return snapshot();
 }
 function replay(records,{cancel=()=>false}={}){
  check(Array.isArray(records)&&records.length<=100000&&typeof cancel==='function','replay');
  const before={p:[...p],angle,motion,reason,velocity:[...velocity],revision};
  const rollback=()=>{({p,angle,motion,reason,velocity,revision}=before);};
  try{for(let i=0;i<records.length;i++){if(cancel(i)){rollback();return freeze({ok:false,reason:'cancelled',state:snapshot()});}step(records[i].dt,records[i].input);}
   return freeze({ok:true,state:snapshot()});
  }catch(error){rollback();throw error;}
 }
 return freeze({step,snapshot,save,restore,replay});
}
// A04: actual physical units, no scaling of world or player transform.
export function createHangarScale({floorAt,clearance,shipHeight=17,pilotHeights=[1.78,1.65]}={}){
 check(typeof floorAt==='function'&&typeof clearance==='function'&&F(shipHeight)&&shipHeight>0&&Array.isArray(pilotHeights)&&pilotHeights.length===2&&pilotHeights.every(h=>F(h)&&h>0&&h<shipHeight),'scale');
 const heights=[...pilotHeights],camera=createCockpitCamera({chaseDistance:shipHeight*1.4,chaseHeight:shipHeight*.6,cockpitOffset:[0,shipHeight*.66,0]});
 let state='outside',saved=null,pilot=0;
 function enter({position,pilotIndex=0,shipPosition,doorOpen,stationary}={}){
  if(state!=='outside'||!vec(position,3)||!vec(shipPosition,3)||![0,1].includes(pilotIndex)||doorOpen!==true||stationary!==true||Math.hypot(...position.map((x,i)=>x-shipPosition[i]))>shipHeight||clearance(position,heights[pilotIndex])!==true)return false;
  const y=floorAt(position[0],position[2]);if(!F(y)||Math.abs(y-position[1])>.1)return false;
  saved=[position[0],y,position[2]];pilot=pilotIndex;state='aboard';camera.setMode('cockpit');return true;
 }
 function exit({doorOpen,stationary}={}){
  if(state!=='aboard'||doorOpen!==true||stationary!==true||!saved)return null;
  const y=floorAt(saved[0],saved[2]);if(!F(y)||Math.abs(y-saved[1])>.1||clearance(saved,heights[pilot])!==true)return null;
  const result=freeze([...saved]);state='outside';saved=null;camera.setMode('chase');return result;
 }
 function view(dt,pose,cast=null){
  if(state==='aboard')return camera.step(dt,pose,cast);
  check(vec(pose?.position,3),'pose');const p=pose.position,h=heights[pilot];return freeze({mode:'pilot',eye:freeze([p[0],p[1]+h*.92,p[2]]),near:.025,bodyHeight:h});
 }
 return freeze({enter,exit,view,get state(){return state;}});
}
