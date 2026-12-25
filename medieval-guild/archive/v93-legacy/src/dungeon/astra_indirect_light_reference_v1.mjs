// Diffuse indirect light reference. Six directional irradiance lobes: +X,-X,+Y,-Y,+Z,-Z.
// Host supplies baked or sampled irradiance; no light transport or probe generation.
const rgb=(v,max)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(x=>Number.isFinite(x)&&x>=0&&x<=max);
export function indirectDiffuse({normal,lobes,albedo,ao=1,metalness=0}){
 if(!Array.isArray(normal)||normal.length!==3||!Array.from(normal).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||!Array.isArray(lobes)||lobes.length!==6||!Array.from(lobes).every(c=>rgb(c,65504))||!rgb(albedo,1)||![ao,metalness].every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw TypeError('invalid indirect light');
 const length=Math.hypot(...normal);
 if(length<1e-12)throw TypeError('degenerate normal');
 const n=normal.map(x=>x/length),w=n.map(x=>x*x),sum=w.reduce((a,b)=>a+b,0);
 return albedo.map((a,c)=>a*ao*(1-metalness)/Math.PI*w.reduce((s,v,i)=>s+v/sum*lobes[2*i+(n[i]<0?1:0)][c],0));
}
