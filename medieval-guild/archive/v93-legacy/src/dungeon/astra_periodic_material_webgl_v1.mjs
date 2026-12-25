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
// UV must be continuous and unwrapped at the derivative call.
float astraMaterialBand(vec2 footprint,uvec2 cells){
 vec2 span=footprint*vec2(cells);
 return 1.0-smoothstep(0.25,0.75,max(span.x,span.y));
}
float astraMaterialAlbedoFactor(vec2 uv,uvec2 cells,uint seed,float amount){
 vec2 footprint=fwidth(uv);
#if ASTRA_MATERIAL_OCTAVES == 2
 const uint maxCells=32u;
 const float maxAmount=0.2;
#else
 const uint maxCells=16u;
 const float maxAmount=0.12;
#endif
 if(!all(greaterThanEqual(cells,uvec2(1u)))||!all(lessThanEqual(cells,uvec2(maxCells)))||
    !all(lessThanEqual(abs(uv),vec2(64.0)))||
    !all(greaterThanEqual(footprint,vec2(0.0)))||
    !all(lessThanEqual(footprint,vec2(128.0)))||!(amount>0.0&&amount<=maxAmount))return 1.0;
 float w=astraMaterialBand(footprint,cells);
 float detail=0.0;
 if(w>0.0)detail=w*(2.0*astraMaterialNoise(uv,cells,seed).x-1.0);
#if ASTRA_MATERIAL_OCTAVES == 2
 uvec2 fine=cells*2u;
 float wf=astraMaterialBand(footprint,fine);
 detail*=0.65;
 if(wf>0.0)detail+=0.35*wf*(2.0*astraMaterialNoise(uv,fine,seed^2654435769u).x-1.0);
#endif
 return 1.0+amount*detail;
}
// Valid host reflectance is linear RGB in [0,1]. Neutral path is unchanged.
vec3 astraMaterialApplyAlbedo(vec3 base,vec2 uv,uvec2 cells,uint seed,float amount){
 float factor=astraMaterialAlbedoFactor(uv,cells,seed,amount);
 return factor==1.0?base:clamp(base*factor,vec3(0.0),vec3(1.0));
}
`;
export const MATERIAL_TIERS=Object.freeze({
 mobile:Object.freeze({octaves:1,maxCells:16,maxAmount:0.12}),
 pc:Object.freeze({octaves:2,maxCells:32,maxAmount:0.2})
});
