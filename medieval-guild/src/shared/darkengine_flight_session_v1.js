import {createFlightCore} from './darkengine_planetary_flight_v1.js';
const finite=Number.isFinite;
const vec=v=>{if(!Array.isArray(v)||v.length!==3||!Array.from(v).every(finite))throw new RangeError('vector');return [...v];};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function createFlightSession(config,{position,velocity=[0,0,0]}){
 const settings=Object.freeze({radius:config?.radius,atmosphere:config?.atmosphere,groundBand:config?.groundBand,hysteresis:config?.hysteresis});
 const core=createFlightCore(settings);
 let p=vec(position),v=vec(velocity),phase=core.sample(p).phase;
 const snapshot=()=>Object.freeze({position:Object.freeze([...p]),velocity:Object.freeze([...v]),...core.sample(p,phase)});
 function step(dt,acceleration=[0,0,0]){
  if(!finite(dt)||dt<=0||dt>0.25)throw new RangeError('dt');
  const a=vec(acceleration),nextV=v.map((n,i)=>n+a[i]*dt);
  const nextP=p.map((n,i)=>n+(v[i]+nextV[i])*dt/2);
  vec(nextV);vec(nextP);
  const next=core.sample(nextP,phase);
  p=nextP;v=nextV;phase=next.phase;return snapshot();
 }
 function predict(seconds=5){
  if(!finite(seconds)||seconds<0||seconds>30)throw new RangeError('prediction');
  const future=core.sample(p.map((n,i)=>n+v[i]*seconds),phase);
  return Object.freeze({latitude:future.latitude,longitude:future.longitude,layer:future.layer,altitude:future.altitude});
 }
 function atmosphere(){
  const h=core.locate(p).altitude;
  const densityRatio=h>=settings.atmosphere?0:Math.exp(-Math.max(0,h)/(settings.atmosphere/12));
  return Object.freeze({densityRatio,entryVisual:clamp(densityRatio*Math.pow(Math.hypot(...v)/8000,2),0,1)});
 }
 function landingGate({terrainHeight,clearance=2,maxSpeed=3}={}){
  if(![terrainHeight,clearance,maxSpeed].every(finite)||clearance<0||maxSpeed<0)throw new RangeError('landing');
  const gap=core.locate(p).altitude-terrainHeight,speed=Math.hypot(...v);
  return Object.freeze({gap,speed,allowed:gap>=0&&gap<=clearance&&speed<=maxSpeed});
 }
 return Object.freeze({step,snapshot,predict,atmosphere,landingGate,
  vehiclePose(){return Object.freeze({position:Object.freeze([...p]),velocity:Object.freeze([...v]),phase});}});
}
