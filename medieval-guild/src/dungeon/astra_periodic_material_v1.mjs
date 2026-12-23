// Periodic scalar value noise in normalized UV space; analytic first derivatives.
export const MODULE_ID='astra_periodic_material_v1';
export const MODULE_VERSION='1.0.0';
export const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION,kind:'pure',deps:Object.freeze([])});
const fade=t=>t*t*t*(t*(t*6-15)+10);
const slope=t=>30*t*t*(t-1)*(t-1);
const mix=(a,b,t)=>a+(b-a)*t;
function hash(x,y,seed){
 let h=(Math.imul(x,374761393)^Math.imul(y,668265263)^seed)|0;
 h=Math.imul(h^(h>>>13),1274126177);
 return ((h^(h>>>16))>>>0)/4294967295;
}
export function periodicMaterial({u,v,cellsX=8,cellsY=8,seed=0}={}){
 if(![u,v].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||![cellsX,cellsY].every(x=>Number.isInteger(x)&&x>=1&&x<=1024)||!Number.isInteger(seed)||seed<0||seed>4294967295)throw new RangeError('invalid periodic noise input');
 const x=(u-Math.floor(u))*cellsX,y=(v-Math.floor(v))*cellsY;
 const ix=Math.floor(x),iy=Math.floor(y),tx=x-ix,ty=y-iy;
 const a=hash(ix%cellsX,iy%cellsY,seed),b=hash((ix+1)%cellsX,iy%cellsY,seed);
 const c=hash(ix%cellsX,(iy+1)%cellsY,seed),d=hash((ix+1)%cellsX,(iy+1)%cellsY,seed);
 const sx=fade(tx),sy=fade(ty);
 return Object.freeze({value:mix(mix(a,b,sx),mix(c,d,sx),sy),du:mix(b-a,d-c,sy)*slope(tx)*cellsX,dv:mix(c-a,d-b,sx)*slope(ty)*cellsY});
}
