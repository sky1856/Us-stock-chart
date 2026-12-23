import {writeFileSync} from 'node:fs';
import {PERIODIC_MATERIAL_GLSL,MATERIAL_TIERS} from '../src/dungeon/astra_periodic_material_webgl_v1.mjs';
import {periodicMaterial} from '../src/dungeon/astra_periodic_material_v1.mjs';
const cases=[];
for(const tier of Object.values(MATERIAL_TIERS)){
 for(const [u,v] of [[0,0],[.125,.25],[.3125,.8125],[-.25,.75],[1.125,-.75],[.999,0],[.001,0]]){
  for(const seed of [0,4294967295,123456789]){
   const cellsX=tier.maxCells,cellsY=7;
   const a=periodicMaterial({u,v,cellsX,cellsY,seed});
   const b=tier.octaves===2?periodicMaterial({u,v,cellsX:cellsX*2,cellsY:cellsY*2,seed:(seed^2654435769)>>>0}):a;
   const values=['value','du','dv'].map(k=>tier.octaves===2?.65*a[k]+.35*b[k]:a[k]);
   cases.push({u,v,seed,cellsX,cellsY,octaves:tier.octaves,values});
  }
 }
}
const filtered=[];
const weight=x=>{const t=Math.max(0,Math.min(1,(x-.25)/.5));return 1-t*t*(3-2*t);};
for(const tier of Object.values(MATERIAL_TIERS)){
 const u=.3125,v=.8125,seed=123456789,cellsX=tier.maxCells,cellsY=7;
 const a=periodicMaterial({u,v,cellsX,cellsY,seed}).value;
 const b=tier.octaves===2?periodicMaterial({u,v,cellsX:cellsX*2,cellsY:cellsY*2,seed:(seed^2654435769)>>>0}).value:0;
 for(const span of [0,.125,.375,.75,1]){
  const coarse=weight(span)*(2*a-1),fine=weight(2*span)*(2*b-1);
  const factor=1+tier.maxAmount*(tier.octaves===2?.65*coarse+.35*fine:coarse);
  filtered.push({u,v,seed,cellsX,cellsY,octaves:tier.octaves,step:span/cellsX,amount:tier.maxAmount,factor});
 }
 filtered.push({u,v,seed,cellsX:0,cellsY,octaves:tier.octaves,step:0,amount:tier.maxAmount,factor:1});
}
const html=`<!doctype html><body><canvas width="4" height="4"></canvas><script>
try{
 const gl=document.querySelector('canvas').getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});if(!gl)throw Error('WebGL2 unavailable');
 const code=${JSON.stringify(PERIODIC_MATERIAL_GLSL)},cases=${JSON.stringify(cases)},filtered=${JSON.stringify(filtered)};
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
 let checks=0;
 const check=(x,m)=>{if(!x)throw Error(m);checks++;};
 for(const octaves of [1,2]){
 const vs=compile(gl.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0,1);}');
 const fs=compile(gl.FRAGMENT_SHADER,'#version 300 es\\nprecision highp float;precision highp int;\\n#define ASTRA_MATERIAL_OCTAVES '+octaves+'\\n'+code+'\\nuniform vec2 uv;uniform uvec2 cells;uniform uint seed;uniform int mode;uniform float stepUV;uniform float amount;out vec4 result;void main(){if(mode==0){vec3 n=astraMaterialDetail(uv,cells,seed);result=vec4(n.x,0.5+n.y/256.0,0.5+n.z/256.0,1.0);}else{vec2 p=uv+(gl_FragCoord.xy-vec2(2.5))*stepUV;vec3 a=astraMaterialApplyAlbedo(vec3(.99,.5,0),p,cells,seed,amount);result=vec4(a,1.0);}}');
 const p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.useProgram(p);
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.disable(gl.DITHER);
 for(const c of cases.filter(x=>x.octaves===octaves)){
 gl.uniform2f(gl.getUniformLocation(p,'uv'),c.u,c.v);gl.uniform2ui(gl.getUniformLocation(p,'cells'),c.cellsX,c.cellsY);gl.uniform1ui(gl.getUniformLocation(p,'seed'),c.seed);
 gl.drawArrays(gl.TRIANGLES,0,3);const out=new Uint8Array(4);gl.readPixels(2,2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);
 const expected=[c.values[0],.5+c.values[1]/256,.5+c.values[2]/256];
 check(gl.getError()===gl.NO_ERROR,'GL error');
 for(let k=0;k<3;k++)check(Math.abs(out[k]/255-expected[k])<=2/255,'oracle mismatch '+JSON.stringify({c,k,out:[...out],expected}));
 }
 gl.uniform1i(gl.getUniformLocation(p,'mode'),1);
 for(const c of filtered.filter(x=>x.octaves===octaves)){
 gl.uniform2f(gl.getUniformLocation(p,'uv'),c.u,c.v);gl.uniform2ui(gl.getUniformLocation(p,'cells'),c.cellsX,c.cellsY);gl.uniform1ui(gl.getUniformLocation(p,'seed'),c.seed);
 gl.uniform1f(gl.getUniformLocation(p,'stepUV'),c.step);gl.uniform1f(gl.getUniformLocation(p,'amount'),c.amount);
 gl.drawArrays(gl.TRIANGLES,0,3);const out=new Uint8Array(4);gl.readPixels(2,2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);
 const expected=[Math.min(1,.99*c.factor),Math.min(1,.5*c.factor),0];
 check(gl.getError()===gl.NO_ERROR,'filtered GL error');
 for(let k=0;k<3;k++)check(Math.abs(out[k]/255-expected[k])<=2/255,'filtered mismatch '+JSON.stringify({c,k,out:[...out],expected}));
 }
 gl.deleteVertexArray(vao);gl.deleteProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
 }
 document.body.textContent='PASS '+checks+' checks; '+gl.getParameter(gl.VERSION);
}catch(e){document.body.textContent='FAIL '+e.message;}
</script>`;writeFileSync(process.argv[2]||'astra-material-webgl-test.html',html);
