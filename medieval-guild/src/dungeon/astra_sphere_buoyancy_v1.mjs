// Hydrostatic reference for a spherical proxy in a flat, stationary fluid (Y up).
// SI units. No wave simulation, drag, torque integration, or actual rigid-body mutation.
export const MODULE_ID='astra_sphere_buoyancy_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const bounded=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
export function sphereBuoyancy({center,radius,surfaceY,density=1000,gravity=9.81}={}){
 if(!Array.isArray(center)||center.length!==3||![0,1,2].every(i=>bounded(center[i],-1e6,1e6))||
 !bounded(radius,1e-6,1e4)||!bounded(surfaceY,-1e6,1e6)||!bounded(density,0,1e6)||!bounded(gravity,0,100))throw new RangeError('invalid hydrostatic input');
 const depth=Math.max(0,Math.min(2,1+(surfaceY-center[1])/radius));
 const fraction=depth*depth*(3-depth)/4;
 const volume=4*Math.PI/3*radius**3*fraction;
 const offset=depth===0?null:-3*radius*(2-depth)**2/(4*(3-depth));
 const centerOfBuoyancy=offset===null?null:Object.freeze([center[0],center[1]+offset,center[2]]);
 return Object.freeze({fraction,volume,centerOfBuoyancy,verticalOffset:offset,force:Object.freeze([0,density*gravity*volume,0])});
}
