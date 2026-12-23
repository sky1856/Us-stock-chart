import {VOLUME_STEP_GLSL} from './astra_volumetric_segment_v1.mjs';
// WebGL2 / r169 GLSL3. Linear RGB scattering and transmittance, no scene read.
export const VOLUME_FRAGMENT=`
precision highp float;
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
`+VOLUME_STEP_GLSL+`
bool astraUnproject(vec2 uv,float z,out vec3 p){
 vec4 h=uInverseProjection*vec4(uv*2.0-1.0,z*2.0-1.0,1.0);
 if(!(abs(h.w)>1.0e-8))return false;
 p=h.xyz/h.w;return all(lessThan(abs(p),vec3(1.0e6)))&&p.z<0.0;
}
void main(){
 vec2 uv=gl_FragCoord.xy/uOutputSize;
 vec2 q=(floor(uv*uInputSize)+0.5)/uInputSize;
 float z=texture(uDepth,q).r;vec3 p;
 if(!(z>=0.0&&z<=1.0)||!astraUnproject(q,z,p)){
  astraOutput=vec4(0.0,0.0,0.0,1.0);return;
 }
 float len=length(p);
 if(!(len>1.0e-6&&len<1.0e6)||!(uMaxDistance>0.0)||!(uExtinction>=0.0)){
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
