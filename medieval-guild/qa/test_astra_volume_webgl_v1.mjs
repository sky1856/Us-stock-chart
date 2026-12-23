import {writeFileSync} from 'node:fs';
import {VOLUME_FRAGMENT,VOLUME_TIERS} from '../src/dungeon/astra_volume_webgl_v1.mjs';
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
const html=`<!doctype html><body><canvas width="1" height="1"></canvas><script>
try{
 const gl=document.querySelector('canvas').getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,preserveDrawingBuffer:true});if(!gl)throw Error('WebGL2 unavailable');
 const fragment=${JSON.stringify(VOLUME_FRAGMENT)},cases=${JSON.stringify(cases)};
 let checks=0;const check=(v,m)=>{if(!v)throw Error(m);checks++;};
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);check(gl.getShaderParameter(s,gl.COMPILE_STATUS),gl.getShaderInfoLog(s));return s;};
 const vs=compile(gl.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0,1);}');
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.disable(gl.DITHER);
 for(const steps of [8,16]){
 const fs=compile(gl.FRAGMENT_SHADER,'#version 300 es\\n#define ASTRA_VOLUME_STEPS '+steps+'\\n'+fragment),p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.useProgram(p);
 const u=k=>gl.getUniformLocation(p,k);
 gl.uniformMatrix4fv(u('uInverseProjection'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,${1/B},0,0,-1,${A/B}]));
 gl.uniform2f(u('uInputSize'),1,1);gl.uniform2f(u('uOutputSize'),1,1);gl.uniform3f(u('uLightPosition'),0,0,-2);
 const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 for(const c of cases.filter(x=>x.steps===steps)){
 gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,1,1,0,gl.RED,gl.FLOAT,new Float32Array([c.z]));
 gl.uniform1f(u('uMaxDistance'),c.limit);gl.uniform1f(u('uExtinction'),c.extinction);gl.uniform3fv(u('uAmbientSource'),c.ambient);gl.uniform3fv(u('uLightSource'),c.light);gl.uniform1f(u('uLightRadius'),c.radius);
 gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);check(gl.getError()===gl.NO_ERROR,'GL error');
 for(let i=0;i<4;i++)check(Math.abs(pix[i]/255-c.expected[i])<=2/255,'oracle mismatch '+JSON.stringify({c,pix:[...pix],i}));
 }
 gl.deleteTexture(tex);gl.deleteProgram(p);gl.deleteShader(fs);
 }
 gl.deleteVertexArray(vao);gl.deleteShader(vs);document.body.textContent='PASS '+checks+' checks; '+gl.getParameter(gl.VERSION);
}catch(e){document.body.textContent='FAIL '+e.message;}
</script>`;writeFileSync(process.argv[2]||'astra-volume-webgl-test.html',html);
