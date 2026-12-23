// Three.js r169 / WebGL2 GLSL ES 3.00 material helper. No render targets.
export const PERIODIC_MATERIAL_GLSL=`
uint astraMaterialHash(uvec2 p,uint seed){
 uint h=(p.x*374761393u)^(p.y*668265263u)^seed;
 h=(h^(h>>13u))*1274126177u;
 return h^(h>>16u);
}
float astraMaterialCorner(uvec2 p,uint seed){
 return float(astraMaterialHash(p,seed))*(1.0/4294967295.0);
}
vec3 astraMaterialNoise(vec2 uv,uvec2 cells,uint seed){
 vec2 x=fract(uv)*vec2(cells);
 uvec2 i=uvec2(floor(x))%cells;
 vec2 t=fract(x);
 uvec2 j=(i+uvec2(1u))%cells;
 float a=astraMaterialCorner(i,seed);
 float b=astraMaterialCorner(uvec2(j.x,i.y),seed);
 float c=astraMaterialCorner(uvec2(i.x,j.y),seed);
 float d=astraMaterialCorner(j,seed);
 vec2 f=t*t*t*(t*(t*6.0-15.0)+10.0);
 vec2 df=30.0*t*t*(t-1.0)*(t-1.0);
 return vec3(clamp(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),0.0,1.0),
   mix(b-a,d-c,f.y)*df.x*float(cells.x),
   mix(c-a,d-b,f.x)*df.y*float(cells.y));
}
vec3 astraMaterialDetail(vec2 uv,uvec2 cells,uint seed){
 vec3 a=astraMaterialNoise(uv,cells,seed);
#if ASTRA_MATERIAL_OCTAVES == 2
 return 0.65*a+0.35*astraMaterialNoise(uv,cells*2u,seed^2654435769u);
#else
 return a;
#endif
}
float astraMaterialAlbedoFactor(vec2 uv,uvec2 cells,uint seed,float amount){
 return 1.0+clamp(amount,0.0,0.2)*(2.0*astraMaterialDetail(uv,cells,seed).x-1.0);
}
`;
export const MATERIAL_TIERS=Object.freeze({
 mobile:Object.freeze({octaves:1,maxCells:16,maxAmount:0.12}),
 pc:Object.freeze({octaves:2,maxCells:32,maxAmount:0.2})
});
