import {AO_VERTEX,AO_FRAGMENT,AO_TIERS} from '../src/dungeon/astra_ao_webgl_v1.mjs';
import {writeFileSync} from 'node:fs';
const html=`<!doctype html><body><canvas width="16" height="16"></canvas><script>
try{
const gl=document.querySelector('canvas').getContext('webgl',{preserveDrawingBuffer:true});if(!gl)throw Error('no WebGL');
const v=${JSON.stringify(AO_VERTEX)},f=${JSON.stringify(AO_FRAGMENT)};
const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
let checks=0;const check=(v,label)=>{if(!v)throw Error(label);checks++;};
for(const taps of [${AO_TIERS.mobile.taps},${AO_TIERS.pc.taps}]){
const p=gl.createProgram(),vs=compile(gl.VERTEX_SHADER,'attribute vec3 position;\\n'+v),fs=compile(gl.FRAGMENT_SHADER,'#define ASTRA_AO_TAPS '+taps+'\\n'+f);gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.useProgram(p);
const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),gl.STATIC_DRAW);const a=gl.getAttribLocation(p,'position');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);
const u=k=>gl.getUniformLocation(p,k);gl.uniform2f(u('uInputSize'),16,16);gl.uniform2f(u('uOutputSize'),16,16);
// Orthographic inverse: z in [-3,-1] for NDC [-1,+1] (near=-1, far=-3).
gl.uniformMatrix4fv(u('uInverseProjection'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,-1,0,0,0,-2,1]));
gl.uniform1f(u('uRadius'),1.5);gl.uniform1f(u('uPixelRadius'),5);gl.uniform1f(u('uBias'),.05);gl.uniform1f(u('uStrength'),1);
const tex=(unit,data)=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,16,16,0,gl.RGBA,gl.UNSIGNED_BYTE,data);return t;};
const data=(z,normal=false)=>{const a=new Uint8Array(1024);for(let i=0;i<256;i++)a.set(normal?[128,128,255,255]:[z,z,z,255],i*4);return a;};
let depth=tex(0,data(128)),normal=tex(1,data(0,true));gl.uniform1i(u('uDepth'),0);gl.uniform1i(u('uNormal'),1);
const draw=()=>{gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(8,8,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);check(gl.getError()===gl.NO_ERROR,'GL error');return pix[0];};
check(draw()>=254,'flat plane neutral');
const oc=data(64);oc.set([128,128,128,255],(8*16+8)*4);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,depth);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,16,16,gl.RGBA,gl.UNSIGNED_BYTE,oc);const shadow=draw();check(shadow<250,'occluder darkens');
gl.uniform1f(u('uStrength'),0);check(draw()===255,'zero strength neutral');gl.uniform1f(u('uStrength'),1);
gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,16,16,gl.RGBA,gl.UNSIGNED_BYTE,data(255));check(draw()===255,'background neutral');
gl.deleteTexture(depth);gl.deleteTexture(normal);gl.deleteBuffer(b);gl.deleteProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
}document.body.textContent='PASS '+checks+' WebGL checks; '+gl.getParameter(gl.VERSION);
}catch(e){document.body.textContent='FAIL '+e.message;}
</script>`;writeFileSync(process.argv[2]||'astra-ao-webgl-test.html',html);
