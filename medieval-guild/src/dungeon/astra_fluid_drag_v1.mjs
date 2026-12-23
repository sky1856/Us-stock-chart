// SI units; constant fluid velocity and drag coefficient over one step.
// Exact integration of dv/dt = -k |v| v in the fluid-relative frame.
export const MODULE_ID='astra_fluid_drag_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const valid=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
const vec=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>valid(v[i],-1e6,1e6));
export function stepFluidDrag({velocity,fluidVelocity,mass,density,area,coefficient,dt}={}){
 if(!vec(velocity)||!vec(fluidVelocity)||!valid(mass,1e-6,1e9)||!valid(density,0,1e6)||!valid(area,0,1e6)||!valid(coefficient,0,100)||!valid(dt,0,60))throw new RangeError('invalid drag input');
 const rel=velocity.map((v,i)=>v-fluidVelocity[i]);
 const speed=Math.hypot(...rel), k=0.5*density*area*coefficient/mass;
 const x=k*speed*dt, loss=x/(1+x);
 const next=Object.freeze(velocity.map((v,i)=>v-rel[i]*loss));
 const impulse=Object.freeze(rel.map(v=>-mass*v*loss));
 return Object.freeze({velocity:next,impulse,relativeSpeed:speed/(1+x),relativeEnergyLost:0.5*mass*speed*speed*loss*(2-loss)});
}
