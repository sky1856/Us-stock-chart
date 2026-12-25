// SI units; constant fluid velocity and drag coefficient over one step.
// Exact integration of dv/dt = -k |v| v in the fluid-relative frame.
export const MODULE_ID='astra_fluid_drag_v1';
export const MODULE_VERSION='1.0.1';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const valid=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
const vec=v=>Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>valid(v[i],-1e6,1e6));
// Data-only records; ordinary objects, not a security sandbox for Proxy objects.
function record(o){if(o===null||typeof o!=='object'||(Object.getPrototypeOf(o)!==Object.prototype&&Object.getPrototypeOf(o)!==null))throw new RangeError('invalid record');return o;}
function own(o,k){const d=Object.getOwnPropertyDescriptor(o,k);if(!d){if(k in o)throw new RangeError('inherited field');return undefined;}if(!Object.hasOwn(d,'value'))throw new RangeError('accessor field');return d.value;}
function snapshot(o,keys){record(o);const out=Object.create(null);for(const k of keys)out[k]=own(o,k);return out;}
function vectorData(a,n){if(!Array.isArray(a)||own(a,'length')!==n)throw new RangeError('invalid vector');const out=[];for(let i=0;i<n;i++){const v=own(a,String(i));if(!Number.isFinite(v))throw new RangeError('invalid vector data');out.push(v);}return out;}
export function stepFluidDrag(input={}){
 const {velocity:rawV,fluidVelocity:rawF,mass,density,area,coefficient,dt}=snapshot(input,['velocity','fluidVelocity','mass','density','area','coefficient','dt']);
 const velocity=vectorData(rawV,3),fluidVelocity=vectorData(rawF,3);
 if(!vec(velocity)||!vec(fluidVelocity)||!valid(mass,1e-6,1e9)||!valid(density,0,1e6)||!valid(area,0,1e6)||!valid(coefficient,0,100)||!valid(dt,0,60))throw new RangeError('invalid drag input');
 const rel=velocity.map((v,i)=>v-fluidVelocity[i]);
 const speed=Math.hypot(...rel), k=0.5*density*area*coefficient/mass;
 const x=k*speed*dt, loss=x/(1+x);
 const next=Object.freeze(velocity.map((v,i)=>v-rel[i]*loss));
 const impulse=Object.freeze(rel.map(v=>-mass*v*loss));
 return Object.freeze({velocity:next,impulse,relativeSpeed:speed/(1+x),relativeEnergyLost:0.5*mass*speed*speed*loss*(2-loss)});
}
