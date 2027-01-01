import {createFlightAnimation} from './darkengine_flight_animation_v1.js';
import {createCockpitCamera} from './darkengine_flight_camera_v1.js';
import {createFlightPropulsion} from './darkengine_flight_propulsion_v1.js';
import {createPlanetaryRoutes} from './darkengine_flight_routes_v1.js';
import {createDockingSession} from './darkengine_flight_docking_v1.js';
// Isolated simulated berth; authoritative game physics remains external.
const route=createPlanetaryRoutes({nodes:[{id:'iris'},{id:'rill'},{id:'haven'}],edges:[
 {id:'direct',from:'iris',to:'haven',seconds:420,fuel:160},
 {id:'leg1',from:'iris',to:'rill',seconds:240,fuel:40},
 {id:'leg2',from:'rill',to:'haven',seconds:280,fuel:45}
]});
export function createFlightDemo(){
 const animation=createFlightAnimation(),camera=createCockpitCamera({chaseDistance:7,chaseHeight:3});
 const propulsion=createFlightPropulsion({maxThrust:18000,burnRate:.6,spoolRate:12});
 const docking=createDockingSession({vehicleId:'demo-ship',portId:'demo-port'});
 let position=[.8,0,8],velocity=[0,0,0],frame=0,time=0,opened=false,automatic=false,pose=animation.snapshot(),phase='hold';
 let cam=camera.step(0,{position,forward:[0,0,-1],up:[0,1,0]});
 function snapshot(){return Object.freeze({position:Object.freeze([...position]),velocity:Object.freeze([...velocity]),fuel:propulsion.fuel,
  animation:pose,camera:cam,docking:docking.state,phase,automatic,opened});}
 function step(dt,manual=[0,0,0]){
  if(!Number.isFinite(dt)||dt<=0||dt>.1||!Array.isArray(manual)||manual.length!==3||![manual[0],manual[1],manual[2]].every(Number.isFinite))throw new RangeError('demo step');
  frame++;time+=dt;
  const previous=pose;
  const active=docking.state!=='docked'&&docking.state!=='aborted';
  const result=active&&automatic?docking.step({vehicleId:'demo-ship',portId:'demo-port',frame,time,position,velocity,
   attitudeError:0,angularSpeed:0,clearance:opened&&previous.doorOpen}):null;
  phase=result?.phase??docking.state;
  // In the demo, the door plane is at z=1.5; do not close it around the ship.
  pose=animation.step(dt,{openDoor:opened,passageClear:Math.abs(position[2]-1.5)>.8,
   captureRequest:result?.request,docked:docking.state==='docked'});
  if(result?.request&&pose.visualCaptureReady&&docking.confirm({...result.request,latched:true})){
   position=[0,0,0];velocity=[0,0,0];phase='docked';automatic=false;
  }
  if(docking.state!=='docked'&&docking.state!=='aborted'){
   const desired=automatic?(result?.desiredVelocity??[0,0,0]):manual.map(x=>Math.max(-1,Math.min(1,x)));
   const command=desired.map((x,i)=>(x-velocity[i])*.45);
   const thrust=propulsion.step(dt,command);
   velocity=velocity.map((x,i)=>x+thrust.acceleration[i]*dt);
   const next=position.map((x,i)=>x+velocity[i]*dt);
   if(!pose.doorOpen&&position[2]>=2&&next[2]<2){next[2]=2;velocity[2]=0;}
   position=next.map((x,i)=>Math.max(i===2?-.2:-5,Math.min(i===2?30:5,x)));
  }
  cam=camera.step(dt,{position,forward:[0,0,-1],up:[0,1,0]});
  return snapshot();
 }
 return Object.freeze({step,snapshot,setDoor(value){opened=value===true;},setAutomatic(value){automatic=value===true;},
  setCamera(mode){camera.setMode(mode);},planRoute(budget){return route.plan('iris','haven',{fuelBudget:budget});}});
}
