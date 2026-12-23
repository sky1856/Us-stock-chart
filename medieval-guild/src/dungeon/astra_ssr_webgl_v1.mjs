// WebGL2 / Three.js r169 GLSL3 candidate SSR pass. No scene-color sampling.
export const SSR_TRACE_GLSL=`
uniform sampler2D uDepth;
uniform vec2 uInputSize;
uniform mat4 uProjection;
uniform mat4 uInverseProjection;
uniform float uStep;
uniform float uThickness;
uniform float uSurfaceJump;
uniform float uMaxDistance;
bool astraSSRInside(vec2 uv){
 return all(greaterThanEqual(uv,vec2(0.0)))&&all(lessThan(uv,vec2(1.0)));
}
bool astraSSRDepth(vec2 uv,out float depth){
 if(!astraSSRInside(uv))return false;
 vec2 q=(floor(uv*uInputSize)+0.5)/uInputSize;
 float z=texture(uDepth,q).r;
 if(!(z>=0.0&&z<1.0))return false;
 vec4 h=uInverseProjection*vec4(q*2.0-1.0,z*2.0-1.0,1.0);
 if(!(abs(h.w)>1.0e-8))return false;
 depth=-h.z/h.w;
 return depth>0.0&&depth<1.0e6;
}
bool astraSSRProject(vec3 p,out vec2 uv){
 vec4 h=uProjection*vec4(p,1.0);
 if(!(h.w>1.0e-6)||p.z>=0.0)return false;
 vec3 q=h.xyz/h.w;
 if(!(q.z>=-1.0&&q.z<1.0))return false;
 uv=q.xy*0.5+0.5;return astraSSRInside(uv);
}
// Output (hit UV.x, UV.y, confidence). Miss = (0,0,0).
vec3 astraSSRTrace(vec3 origin,vec3 ray){
 float horizon=min(uMaxDistance,float(ASTRA_SSR_STEPS)*uStep);
 if(!(horizon>0.0)||!(uStep>0.0))return vec3(0.0);
 float prevGap=0.0,prevDepth=0.0;bool prevValid=false;
 for(int i=0;i<ASTRA_SSR_STEPS;i++){
  float t=(float(i)+1.0)*uStep;
  if(t>horizon)break;
  vec3 p=origin+t*ray;vec2 uv;
  if(!astraSSRProject(p,uv))break;
  float depth;
  if(!astraSSRDepth(uv,depth)){prevValid=false;continue;}
  float gap=-p.z-depth;
  if(prevValid&&prevGap<0.0&&gap>=0.0&&gap<=uThickness&&abs(depth-prevDepth)<=uSurfaceJump){
   float edge=min(min(uv.x,1.0-uv.x),min(uv.y,1.0-uv.y));
   float conf=clamp(edge*10.0,0.0,1.0)*clamp(1.0-t/horizon,0.0,1.0);
   return vec3(uv,conf);
  }
  prevGap=gap;prevDepth=depth;prevValid=true;
 }
 return vec3(0.0);
}
`;
export const SSR_FRAGMENT=`
precision highp float;
uniform sampler2D uNormal;
uniform vec2 uOutputSize;
uniform float uOriginBias;
out vec4 astraOutput;
`+SSR_TRACE_GLSL+`
void main(){
 vec2 uv=gl_FragCoord.xy/uOutputSize;
 float depth;
 if(!astraSSRDepth(uv,depth)){astraOutput=vec4(0.0);return;}
 vec2 q=(floor(uv*uInputSize)+0.5)/uInputSize;
 vec4 n4=texture(uNormal,q);
 vec3 n=n4.xyz*2.0-1.0;float nl=length(n);
 if(!(n4.a>=0.5&&n4.a<=1.0)||!(nl>0.5&&nl<1.5)){astraOutput=vec4(0.0);return;}
 n/=nl;
 vec4 h=uInverseProjection*vec4(q*2.0-1.0,texture(uDepth,q).r*2.0-1.0,1.0);
 vec3 p=h.xyz/h.w;float pl=length(p);
 if(!(pl>1.0e-6&&pl<1.0e6)||dot(p/pl,n)>=0.0){astraOutput=vec4(0.0);return;}
 vec3 hit=astraSSRTrace(p+n*uOriginBias,reflect(p/pl,n));
 astraOutput=vec4(hit,hit.z>0.0?1.0:0.0);
}
`;
export const SSR_TIERS=Object.freeze({
 mobile:Object.freeze({enabled:false,steps:0}),
 pc:Object.freeze({enabled:false,steps:16,scale:0.5,maxPixels:262144,targetFormat:'rgba32f',bytesPerPixel:16})
});
