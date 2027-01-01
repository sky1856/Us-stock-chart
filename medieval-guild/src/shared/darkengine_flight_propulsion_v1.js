// Simplified game thruster. Mass kg, thrust N, burn kg/s, time s.
const finite=Number.isFinite,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const vec=v=>{if(!Array.isArray(v)||v.length!==3||![v[0],v[1],v[2]].every(finite))throw new TypeError('vector');return [...v];};
function limited(v){const n=Math.hypot(...v);if(!finite(n))throw new RangeError('command');return n>1?v.map(x=>x/n):v;}
export function createFlightPropulsion({dryMass=1200,fuelMass=200,maxThrust=7000,burnRate=2,spoolRate=4}={}){
 if(![dryMass,maxThrust,burnRate,spoolRate].every(x=>finite(x)&&x>0)||!finite(fuelMass)||fuelMass<0||
    !finite(dryMass+fuelMass)||!finite(maxThrust/dryMass))throw new RangeError('propulsion config');
 let fuel=fuelMass,actual=[0,0,0];
 function step(dt,command,{enabled=true}={}){
  if(!finite(dt)||dt<=0||dt>.25)throw new RangeError('dt');
  const target=limited(vec(command));
  if(enabled!==true||fuel===0){actual=[0,0,0];return result([0,0,0],0);}
  const gap=target.map((x,i)=>x-actual[i]),distance=Math.hypot(...gap);
  const delta=Math.min(1,distance===0?1:spoolRate*dt/distance);
  const next=limited(actual.map((x,i)=>x+gap[i]*delta));
  const demand=Math.hypot(...next)*burnRate*dt,used=Math.min(fuel,demand),fraction=demand>0?used/demand:1;
  const mass=dryMass+fuel-used/2;
  const acceleration=next.map(x=>x*(maxThrust/mass)*fraction);
  fuel=Math.max(0,fuel-used);actual=fuel===0?[0,0,0]:next;
  return result(acceleration,used);
 }
 function result(acceleration,burned){return Object.freeze({fuel,mass:dryMass+fuel,burned,throttle:Object.freeze([...actual]),acceleration:Object.freeze(acceleration)});}
 return Object.freeze({step,get fuel(){return fuel;}});
}
