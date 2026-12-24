import {writeFileSync} from 'node:fs';
import {VOLUME_FRAGMENT,VOLUME_TIERS,VOLUME_UPSAMPLE_GLSL} from '../src/dungeon/astra_volume_webgl_v1.mjs';
import {integrateVolumeSegments} from '../src/dungeon/astra_volumetric_segment_v1.mjs';
const near=1,far=220,A=-(far+near)/(far-near),B=-2*far*near/(far-near);
const cases=[];
for(const tier of Object.values(VOLUME_TIERS))for(const c of [
 {depth:4,extinction:0,limit:10,ambient:[.2,.4,.6],light:[0,0,0],radius:0},
 {depth:4,extinction:.2,limit:10,ambient:[.2,.4,.6],light:[0,0,0],radius:0},
 {depth:4,extinction:.2,limit:2,ambient:[.2,.4,.6],light:[0,0,0],radius:0},
 {depth:220,extinction:.2,limit:3,ambient:[.2,.4,.6],light:[0,0,0],radius:0},
 {depth:4,extinction:.2,limit:4,ambient:[.1,.1,.1],light:[.5,.3,.1],radius:2},
 {depth:4,extinction:.00001,limit:4,ambient:[.2,.4,.6],light:[0,0,0],radius:0}
]){
 const ds=Math.min(c.depth,c.limit)/tier.steps;
 const segments=Array.from({length:tier.steps},(_,i)=>{
  const w=c.radius>0?Math.max(0,1-Math.abs((i+.5)*ds-2)/c.radius)**2:0;
  return {length:ds,extinction:c.extinction,source:c.ambient.map((a,j)=>a+c.light[j]*w)};
 });
 const v=integrateVolumeSegments({segments});cases.push({...c,steps:tier.steps,z:c.depth===220?1:((-c.depth*A+B)/c.depth+1)/2,expected:[...v.scatter,v.transmittance]});
}
const html=`<!doctype html><body><canvas width="5" height="3"></canvas><script>
try{
 const gl=document.querySelector('canvas').getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,preserveDrawingBuffer:true});if(!gl)throw Error('WebGL2 unavailable');
 const fragment=${JSON.stringify(VOLUME_FRAGMENT)},cases=${JSON.stringify(cases)},upsample=${JSON.stringify(VOLUME_UPSAMPLE_GLSL)};
 let checks=0;const check=(v,m)=>{if(!v)throw Error(m);checks++;};
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);check(gl.getShaderParameter(s,gl.COMPILE_STATUS),gl.getShaderInfoLog(s));return s;};
 const vs=compile(gl.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0,1);}');
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.disable(gl.DITHER);gl.disable(gl.BLEND);gl.viewport(0,0,1,1);
 for(const steps of [8,16]){
 const fs=compile(gl.FRAGMENT_SHADER,'#version 300 es\\n#define ASTRA_VOLUME_STEPS '+steps+'\\n'+fragment),p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.useProgram(p);
 const u=k=>gl.getUniformLocation(p,k);
 gl.uniformMatrix4fv(u('uInverseProjection'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,0,${1/B},0,0,-1,${A/B}]));
 gl.uniform2f(u('uInputSize'),1,1);gl.uniform2f(u('uOutputSize'),1,1);gl.uniform3f(u('uLightPosition'),0,0,-2);
 const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 for(const c of cases.filter(x=>x.steps===steps)){
 gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,1,1,0,gl.RED,gl.FLOAT,new Float32Array([c.z]));
 gl.uniform1f(u('uMaxDistance'),c.limit);gl.uniform1f(u('uExtinction'),c.extinction);gl.uniform3fv(u('uAmbientSource'),c.ambient);gl.uniform3fv(u('uLightSource'),c.light);gl.uniform1f(u('uLightRadius'),c.radius);
 gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);check(gl.getError()===gl.NO_ERROR,'GL error');
 for(let i=0;i<4;i++)check(Math.abs(pix[i]/255-c.expected[i])<=2/255,'oracle mismatch '+JSON.stringify({c,pix:[...pix],i}));
 }
 const neutral=()=>{gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);return gl.getError()===gl.NO_ERROR&&pix[0]===0&&pix[1]===0&&pix[2]===0&&pix[3]===255;};
 gl.uniform3f(u('uAmbientSource'),NaN,0,0);check(neutral(),'NaN ambient neutral');
 gl.uniform3f(u('uAmbientSource'),.2,.4,.6);gl.uniform3f(u('uLightSource'),NaN,0,0);check(neutral(),'NaN light neutral');
 gl.uniform3f(u('uLightSource'),0,0,0);gl.uniform1f(u('uLightRadius'),-1);check(neutral(),'invalid radius neutral');
 gl.deleteTexture(tex);gl.deleteProgram(p);gl.deleteShader(fs);
 }
 const fs=compile(gl.FRAGMENT_SHADER,'#version 300 es\\nprecision highp float;precision highp int;\\n'+upsample+'\\nout vec4 result;void main(){result=astraVolumeUpsample(ivec2(gl_FragCoord.xy));}');
 const p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.useProgram(p);
 const u=k=>gl.getUniformLocation(p,k);
 gl.uniformMatrix4fv(u('uUpsampleInverseProjection'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,0,${1/B},0,0,-1,${A/B}]));
 gl.uniform1i(u('uFullDepth'),0);gl.uniform1i(u('uLowVolume'),1);gl.viewport(0,0,5,3);
 const texture=(unit)=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);return t;};
 const depthTex=texture(0),lowTex=texture(1),z=d=>d===220?1:((-d*${A}+${B})/d+1)/2;
 const left=[.1,.2,.3,.8],right=[.6,.5,.4,.2],neutral=[0,0,0,1];
 const upCases=[
  {d:[2,2,8],v:[...left,...right],expected:left},
  {d:[2,8,8],v:[...left,...right],expected:right},
  {d:[2,5,8],v:[...left,...right],expected:neutral},
  {d:[2,2,2],v:[...left,...right],expected:left.map((v,i)=>(v+right[i])/2)},
  {d:[2,220,220],v:[...left,...right],expected:right},
  {d:[2,2,8],v:[NaN,.2,.3,.8,...right],expected:neutral}
 ];
 for(const c of upCases){
 const depth=new Float32Array(15);for(let y=0;y<3;y++)for(let x=0;x<5;x++)depth[y*5+x]=z(c.d[x<2?0:x===2?1:2]);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,depthTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,5,3,0,gl.RED,gl.FLOAT,depth);
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,lowTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,2,1,0,gl.RGBA,gl.FLOAT,new Float32Array(c.v));
 gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(2,1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);check(gl.getError()===gl.NO_ERROR,'upsample GL error');
 for(let i=0;i<4;i++)check(Math.abs(pix[i]/255-c.expected[i])<=2/255,'edge upsample '+JSON.stringify({c,pix:[...pix],i}));
 }
 // Actual generation -> upsample round trip at real dimensions; neighboring x texel differs.
 const genFS=compile(gl.FRAGMENT_SHADER,'#version 300 es\\n#define ASTRA_VOLUME_STEPS 8\\n'+fragment),genP=gl.createProgram();gl.attachShader(genP,vs);gl.attachShader(genP,genFS);gl.linkProgram(genP);check(gl.getProgramParameter(genP,gl.LINK_STATUS),gl.getProgramInfoLog(genP));
 const ug=k=>gl.getUniformLocation(genP,k),fbo=gl.createFramebuffer();
 for(const [w,h,lw,lh,kx] of [[1440,900,720,450,56],[1440,900,360,225,56],[844,390,422,195,26],[844,390,211,97,26],[843,389,421,194,56]]){
  const ky=Math.floor(lh/2),sx=Math.floor((2*kx+1)*w/(2*lw)),sy=Math.floor((2*ky+1)*h/(2*lh)),aspect=w/h;
  const inverse=new Float32Array([aspect,0,0,0,0,1,0,0,0,0,0,${1/B},0,0,-1,${A/B}]);
  const depth=new Float32Array(w*h).fill(z(8));for(let y=0;y<h;y++)depth[y*w+sx]=z(2);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,depthTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,w,h,0,gl.RED,gl.FLOAT,depth);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,lowTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,lw,lh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,lowTex,0);check(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE,'generation FBO');
  gl.useProgram(genP);gl.uniform1i(ug('uDepth'),0);gl.uniform2f(ug('uInputSize'),w,h);gl.uniform2f(ug('uOutputSize'),lw,lh);gl.uniformMatrix4fv(ug('uInverseProjection'),false,inverse);
  gl.uniform1f(ug('uMaxDistance'),20);gl.uniform1f(ug('uExtinction'),.2);gl.uniform3f(ug('uAmbientSource'),.2,.4,.6);gl.uniform3f(ug('uLightSource'),0,0,0);gl.uniform3f(ug('uLightPosition'),0,0,0);gl.uniform1f(ug('uLightRadius'),0);
  gl.viewport(0,0,lw,lh);gl.drawArrays(gl.TRIANGLES,0,3);const lowPix=new Uint8Array(4);gl.readPixels(kx,ky,1,1,gl.RGBA,gl.UNSIGNED_BYTE,lowPix);
  const len=2*Math.hypot((2*(sx+.5)/w-1)*aspect,2*(sy+.5)/h-1,1),T=Math.exp(-.2*len);
  check(Math.abs(lowPix[3]/255-T)<=2/255,'exact generating depth texel '+w+' '+lw);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.canvas.width=w;gl.canvas.height=h;gl.viewport(0,0,w,h);gl.useProgram(p);gl.uniformMatrix4fv(u('uUpsampleInverseProjection'),false,inverse);
  gl.drawArrays(gl.TRIANGLES,0,3);const fullPix=new Uint8Array(4);gl.readPixels(sx,sy,1,1,gl.RGBA,gl.UNSIGNED_BYTE,fullPix);
  check(gl.getError()===gl.NO_ERROR,'roundtrip GL error');
  check(Math.abs(fullPix[3]/255-T)<=2/255&&Math.abs(fullPix[0]/255-.2*(1-T))<=2/255,'generation to upsample same depth '+w+' '+lw);
 }
 gl.deleteFramebuffer(fbo);gl.deleteProgram(genP);gl.deleteShader(genFS);
 gl.deleteTexture(depthTex);gl.deleteTexture(lowTex);gl.deleteProgram(p);gl.deleteShader(fs);
 gl.deleteVertexArray(vao);gl.deleteShader(vs);document.body.textContent='PASS '+checks+' checks; '+gl.getParameter(gl.VERSION);
}catch(e){document.body.textContent='FAIL '+e.message;}
</script>`;writeFileSync(process.argv[2]||'astra-volume-webgl-test.html',html);
