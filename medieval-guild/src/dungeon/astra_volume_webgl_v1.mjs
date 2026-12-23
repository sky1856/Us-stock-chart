import {VOLUME_STEP_GLSL} from './astra_volumetric_segment_v1.mjs';
// Signed highp int: (2*k+1)*fullSize <= 2147450880 for dimensions <=32768.
export const VOLUME_PIXEL_MAPPING_GLSL=`
bool astraVolumeValidSizes(ivec2 fullSize,ivec2 lowSize){
 return all(greaterThan(fullSize,ivec2(0)))&&all(greaterThan(lowSize,ivec2(0)))&&
  all(lessThanEqual(fullSize,ivec2(32768)))&&all(lessThanEqual(lowSize,fullSize));
}
ivec2 astraVolumeSourcePixel(ivec2 k,ivec2 fullSize,ivec2 lowSize){
 return ((2*k+ivec2(1))*fullSize)/(2*lowSize);
}
`;
// WebGL2 / r169 GLSL3. Linear RGB scattering and transmittance, no scene read.
export const VOLUME_FRAGMENT=`
precision highp float;
precision highp int;
uniform sampler2D uDepth;
uniform vec2 uInputSize;
uniform vec2 uOutputSize;
uniform mat4 uInverseProjection;
uniform float uMaxDistance;
uniform float uExtinction;
uniform vec3 uAmbientSource;
uniform vec3 uLightPosition;
uniform vec3 uLightSource;
uniform float uLightRadius;
out vec4 astraOutput;
`+VOLUME_STEP_GLSL+VOLUME_PIXEL_MAPPING_GLSL+`
bool astraUnproject(vec2 uv,float z,out vec3 p){
 vec4 h=uInverseProjection*vec4(uv*2.0-1.0,z*2.0-1.0,1.0);
 if(!(abs(h.w)>1.0e-8))return false;
 p=h.xyz/h.w;return all(lessThan(abs(p),vec3(1.0e6)))&&p.z<0.0;
}
void main(){
 ivec2 fullSize=textureSize(uDepth,0);
 if(!all(greaterThanEqual(uOutputSize,vec2(1.0)))||!all(lessThanEqual(uOutputSize,vec2(32768.0)))||
    !all(equal(uInputSize,vec2(fullSize)))){astraOutput=vec4(0,0,0,1);return;}
 ivec2 lowSize=ivec2(uOutputSize),k=ivec2(gl_FragCoord.xy);
 if(!astraVolumeValidSizes(fullSize,lowSize)||!all(equal(uOutputSize,vec2(lowSize)))||
    any(lessThan(k,ivec2(0)))||any(greaterThanEqual(k,lowSize))){astraOutput=vec4(0,0,0,1);return;}
 ivec2 src=astraVolumeSourcePixel(k,fullSize,lowSize);
 vec2 q=(vec2(src)+0.5)/vec2(fullSize);
 float z=texelFetch(uDepth,src,0).r;vec3 p;
 if(!(z>=0.0&&z<=1.0)||!astraUnproject(q,z,p)){
  astraOutput=vec4(0.0,0.0,0.0,1.0);return;
 }
 float len=length(p);
 if(!(len>1.0e-6&&len<1.0e6)||!(uMaxDistance>0.0&&uMaxDistance<=220.0)||!(uExtinction>=0.0&&uExtinction<=4.0)||
    !(uLightRadius>=0.0&&uLightRadius<=100.0)||!all(lessThanEqual(abs(uLightPosition),vec3(1000.0)))||
    !all(greaterThanEqual(uAmbientSource,vec3(0.0)))||!all(greaterThanEqual(uLightSource,vec3(0.0)))||
    !all(lessThanEqual(uAmbientSource+uLightSource,vec3(1.0)))){
  astraOutput=vec4(0.0,0.0,0.0,1.0);return;
 }
 vec3 ray=p/len;
 float ds=min(len,uMaxDistance)/float(ASTRA_VOLUME_STEPS);
 float tau=uExtinction*ds,T=1.0;vec3 scatter=vec3(0.0);
 for(int i=0;i<ASTRA_VOLUME_STEPS;i++){
  vec3 at=ray*(float(i)+0.5)*ds;
  float attenuation=0.0;
  if(uLightRadius>0.0){
   float d=length(at-uLightPosition)/uLightRadius;
   float w=max(0.0,1.0-d);attenuation=w*w;
  }
  astraVolumeStep(tau,uAmbientSource+uLightSource*attenuation,T,scatter);
 }
 astraOutput=vec4(scatter,clamp(T,0.0,1.0));
}
`;
export const VOLUME_TIERS=Object.freeze({
 mobile:Object.freeze({enabled:false,steps:8,scale:0.25,maxPixels:65536}),
 pc:Object.freeze({enabled:false,steps:16,scale:0.5,maxPixels:262144})
});

// Integrate this helper in the existing eligible linear scene composite.
// Four low-resolution taps; use the exact full-resolution depth texel that
// generated each tap. No additional intermediate target is required.
export const VOLUME_UPSAMPLE_GLSL=VOLUME_PIXEL_MAPPING_GLSL+`
uniform sampler2D uFullDepth;
uniform sampler2D uLowVolume;
uniform mat4 uUpsampleInverseProjection;
bool astraVolumeDepth(ivec2 pixel,ivec2 size,out float depth,out bool sky){
 float z=texelFetch(uFullDepth,pixel,0).r;
 if(!(z>=0.0&&z<=1.0))return false;
 sky=z==1.0;
 vec2 uv=(vec2(pixel)+0.5)/vec2(size);
 vec4 h=uUpsampleInverseProjection*vec4(uv*2.0-1.0,z*2.0-1.0,1.0);
 if(!(abs(h.w)>1.0e-8))return false;
 depth=-h.z/h.w;return depth>0.0&&depth<1.0e6;
}
vec4 astraVolumeUpsample(ivec2 pixel){
 const vec4 neutral=vec4(0.0,0.0,0.0,1.0);
 ivec2 fullSize=textureSize(uFullDepth,0),lowSize=textureSize(uLowVolume,0);
 if(!astraVolumeValidSizes(fullSize,lowSize)||any(lessThan(pixel,ivec2(0)))||any(greaterThanEqual(pixel,fullSize)))return neutral;
 float center;bool centerSky;
 if(!astraVolumeDepth(pixel,fullSize,center,centerSky))return neutral;
 vec2 p=(vec2(pixel)+0.5)*vec2(lowSize)/vec2(fullSize)-0.5;
 ivec2 base=ivec2(floor(p));vec2 f=fract(p);
 float total=0.0;vec4 accum=vec4(0.0);
 for(int y=0;y<2;y++)for(int x=0;x<2;x++){
  ivec2 k=base+ivec2(x,y);
  if(any(lessThan(k,ivec2(0)))||any(greaterThanEqual(k,lowSize)))continue;
  float w=(x==0?1.0-f.x:f.x)*(y==0?1.0-f.y:f.y);
  if(w<=0.0)continue;
  ivec2 tapPixel=astraVolumeSourcePixel(k,fullSize,lowSize);
  float tapDepth;bool tapSky;
  if(!astraVolumeDepth(tapPixel,fullSize,tapDepth,tapSky)||tapSky!=centerSky)continue;
  // Conservative hard rejection across depth edges, not exact surface identity.
  if(abs(tapDepth-center)>max(0.02,0.01*center))continue;
  vec4 v=texelFetch(uLowVolume,k,0);
  if(!all(greaterThanEqual(v,vec4(0.0)))||!all(lessThanEqual(v,vec4(1.0))))continue;
  accum+=w*v;total+=w;
 }
 return total>1.0e-6?clamp(accum/total,vec4(0.0),vec4(1.0)):neutral;
}
`;
