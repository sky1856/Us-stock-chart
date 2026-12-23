// Three.js r169 ShaderMaterial GLSL1 syntax via WebGL2 compatibility prefix; full-screen plane, no renderer ownership.
export const AO_VERTEX=`
void main(){gl_Position=vec4(position.xy,0.0,1.0);}
`;
export const AO_FRAGMENT=`
precision highp float;
uniform sampler2D uDepth;
uniform sampler2D uNormal;
uniform vec2 uInputSize;
uniform vec2 uOutputSize;
uniform mat4 uInverseProjection;
uniform float uRadius;
uniform float uPixelRadius;
uniform float uBias;
uniform float uStrength;
vec2 pixelUV(vec2 uv){return (floor(uv*uInputSize)+0.5)/uInputSize;}
bool inside(vec2 uv){return all(greaterThanEqual(uv,vec2(0.0)))&&all(lessThan(uv,vec2(1.0)));}
bool readPosition(vec2 uv,out vec3 p){
 if(!inside(uv))return false;
 vec2 q=pixelUV(uv);float z=texture2D(uDepth,q).r;
 if(!(z>=0.0&&z<1.0))return false;
 vec4 h=uInverseProjection*vec4(q*2.0-1.0,z*2.0-1.0,1.0);
 if(!(abs(h.w)>1.0e-8))return false;
 p=h.xyz/h.w;
 return all(lessThan(abs(p),vec3(1.0e6)))&&p.z<0.0;
}
void main(){
 vec2 uv=gl_FragCoord.xy/uOutputSize;
 vec3 p;vec4 normalSample=texture2D(uNormal,pixelUV(uv));
 vec3 n=normalSample.xyz*2.0-1.0;float nl=length(n);
 if(normalSample.a<0.5||!(nl>0.5&&nl<1.5)||!readPosition(uv,p)){
  gl_FragColor=vec4(1.0);return;
 }
 n/=nl;float sum=0.0;
 for(int i=0;i<ASTRA_AO_TAPS;i++){
  float a=float(i)*2.39996323;
  float r=sqrt((float(i)+0.5)/float(ASTRA_AO_TAPS));
  vec2 q=uv+vec2(cos(a),sin(a))*r*uPixelRadius/uInputSize;
  vec3 s;
  if(readPosition(q,s)){
   vec3 d=s-p;float l=length(d);
   if(l>1.0e-6&&l<uRadius){
    float w=1.0-l/uRadius;
    sum+=max(0.0,(clamp(dot(d,n)/l,-1.0,1.0)-uBias)/(1.0-uBias))*w*w;
   }
  }
 }
 float visibility=1.0-clamp(uStrength*sum/float(ASTRA_AO_TAPS),0.0,1.0);
 gl_FragColor=vec4(vec3(visibility),1.0);
}
`;
// Proposed ceilings, not measured timings. Host must account for depth/normal passes.
export const AO_TIERS=Object.freeze({
 mobile:Object.freeze({taps:4,scale:0.5,maxPixels:262144,maxPixelRadius:8}),
 pc:Object.freeze({taps:8,scale:0.5,maxPixels:524288,maxPixelRadius:16})
});
