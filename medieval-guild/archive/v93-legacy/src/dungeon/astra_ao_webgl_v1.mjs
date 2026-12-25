// Three.js r169 ShaderMaterial with glslVersion=THREE.GLSL3. No renderer ownership.
export const AO_VERTEX=`
void main(){gl_Position=vec4(position.xy,0.0,1.0);}
`;
// Both passes use the same exact generating depth/normal texel.
export const AO_PIXEL_GLSL=`
bool astraAOValidSizes(ivec2 fullSize,ivec2 lowSize){
 return all(greaterThan(fullSize,ivec2(0)))&&all(greaterThan(lowSize,ivec2(0)))&&
  all(lessThanEqual(fullSize,ivec2(32768)))&&all(lessThanEqual(lowSize,fullSize));
}
ivec2 astraAOSourcePixel(ivec2 k,ivec2 fullSize,ivec2 lowSize){
 return ((2*k+ivec2(1))*fullSize)/(2*lowSize);
}
bool astraAOInside(ivec2 k,ivec2 size){return all(greaterThanEqual(k,ivec2(0)))&&all(lessThan(k,size));}
bool astraAONormal(vec4 v,out vec3 n){
 if(!(v.a>=0.5&&v.a<=1.0)||!all(greaterThanEqual(v.rgb,vec3(0)))||!all(lessThanEqual(v.rgb,vec3(1))))return false;
 n=v.rgb*2.0-1.0;float l=length(n);
 if(!(l>0.5&&l<1.5))return false;
 n/=l;return true;
}
bool astraAOPosition(float z,ivec2 k,ivec2 size,mat4 inverseProjection,out vec3 p){
 if(!(z>=0.0&&z<1.0))return false;
 vec2 uv=(vec2(k)+0.5)/vec2(size);
 vec4 h=inverseProjection*vec4(uv*2.0-1.0,z*2.0-1.0,1.0);
 if(!(abs(h.w)>1.0e-8))return false;
 p=h.xyz/h.w;return all(lessThan(abs(p),vec3(1.0e6)))&&p.z<0.0;
}
`;
export const AO_FRAGMENT=`
precision highp float;
precision highp int;
uniform sampler2D uDepth;
uniform sampler2D uNormal;
uniform vec2 uInputSize;
uniform vec2 uOutputSize;
uniform mat4 uInverseProjection;
uniform float uRadius;
uniform float uPixelRadius;
uniform float uBias;
uniform float uStrength;
out vec4 astraOutput;
`+AO_PIXEL_GLSL+`
void main(){
 astraOutput=vec4(1.0);
 ivec2 fullSize=textureSize(uDepth,0);
 if(!all(equal(uInputSize,vec2(fullSize)))||any(notEqual(fullSize,textureSize(uNormal,0)))||
    !all(greaterThanEqual(uOutputSize,vec2(1)))||!all(lessThanEqual(uOutputSize,vec2(32768)))||
    !(uRadius>0.0&&uRadius<=1000.0)||!(uBias>=0.0&&uBias<=0.95)||!(uStrength>0.0&&uStrength<=4.0))return;
#if ASTRA_AO_TAPS == 4
 if(!(uPixelRadius>0.0&&uPixelRadius<=8.0))return;
#else
 if(!(uPixelRadius>0.0&&uPixelRadius<=16.0))return;
#endif
 ivec2 lowSize=ivec2(uOutputSize),k=ivec2(gl_FragCoord.xy);
 if(!astraAOValidSizes(fullSize,lowSize)||!all(equal(uOutputSize,vec2(lowSize)))||!astraAOInside(k,lowSize))return;
 ivec2 center=astraAOSourcePixel(k,fullSize,lowSize);
 vec3 p,n;
 if(!astraAONormal(texelFetch(uNormal,center,0),n)||
    !astraAOPosition(texelFetch(uDepth,center,0).r,center,fullSize,uInverseProjection,p))return;
 float sum=0.0;
 for(int i=0;i<ASTRA_AO_TAPS;i++){
  float a=float(i)*2.39996323,r=sqrt((float(i)+0.5)/float(ASTRA_AO_TAPS));
  ivec2 q=ivec2(floor(vec2(center)+0.5+vec2(cos(a),sin(a))*r*uPixelRadius));
  if(!astraAOInside(q,fullSize))continue;
  vec3 sp;
  if(astraAOPosition(texelFetch(uDepth,q,0).r,q,fullSize,uInverseProjection,sp)){
   vec3 d=sp-p;float l=length(d);
   if(l>1.0e-6&&l<uRadius){
    float w=1.0-l/uRadius;
    sum+=max(0.0,(clamp(dot(d,n)/l,-1.0,1.0)-uBias)/(1.0-uBias))*w*w;
   }
  }
 }
 float visibility=1.0-clamp(uStrength*sum/float(ASTRA_AO_TAPS),0.0,1.0);
 astraOutput=vec4(vec3(visibility),1.0);
}
`;
// Full-resolution indirect-diffuse consumer only; four low-resolution taps.
export const AO_UPSAMPLE_GLSL=AO_PIXEL_GLSL+`
uniform sampler2D uAOFullDepth;
uniform sampler2D uAOFullNormal;
uniform sampler2D uLowAO;
uniform mat4 uAOInverseProjection;
float astraAOUpsample(ivec2 k){
 ivec2 fullSize=textureSize(uAOFullDepth,0),lowSize=textureSize(uLowAO,0);
 if(!astraAOValidSizes(fullSize,lowSize)||any(notEqual(fullSize,textureSize(uAOFullNormal,0)))||!astraAOInside(k,fullSize))return 1.0;
 vec3 p,n;
 if(!astraAOPosition(texelFetch(uAOFullDepth,k,0).r,k,fullSize,uAOInverseProjection,p)||
    !astraAONormal(texelFetch(uAOFullNormal,k,0),n))return 1.0;
 vec2 x=(vec2(k)+0.5)*vec2(lowSize)/vec2(fullSize)-0.5;
 ivec2 b=ivec2(floor(x));vec2 f=fract(x);float sum=0.0,total=0.0;
 for(int j=0;j<2;j++)for(int i=0;i<2;i++){
  ivec2 q=b+ivec2(i,j);
  if(!astraAOInside(q,lowSize))continue;
  float w=(i==0?1.0-f.x:f.x)*(j==0?1.0-f.y:f.y);if(w<=0.0)continue;
  ivec2 src=astraAOSourcePixel(q,fullSize,lowSize);vec3 sp,sn;
  if(!astraAOPosition(texelFetch(uAOFullDepth,src,0).r,src,fullSize,uAOInverseProjection,sp)||
     !astraAONormal(texelFetch(uAOFullNormal,src,0),sn))continue;
  if(abs(sp.z-p.z)>max(0.02,0.01*abs(p.z))||dot(n,sn)<0.85)continue;
  float v=texelFetch(uLowAO,q,0).r;if(!(v>=0.0&&v<=1.0))continue;
  sum+=w*v;total+=w;
 }
 return total>1.0e-6?clamp(sum/total,0.0,1.0):1.0;
}
`;
export const AO_TIERS=Object.freeze({
 mobile:Object.freeze({enabled:false,taps:4,scale:0.5,maxPixels:262144,maxPixelRadius:8}),
 pc:Object.freeze({enabled:false,taps:8,scale:0.5,maxPixels:524288,maxPixelRadius:16})
});
