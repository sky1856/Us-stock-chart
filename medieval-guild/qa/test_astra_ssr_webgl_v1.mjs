import {writeFileSync} from 'node:fs';
import {SSR_TRACE_GLSL,SSR_FRAGMENT,SSR_TIERS} from '../src/dungeon/astra_ssr_webgl_v1.mjs';
const html=`<!doctype html><body><canvas width="1" height="1"></canvas><script>
try{
 const gl=document.querySelector('canvas').getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});if(!gl)throw Error('no WebGL2');
 const trace=${JSON.stringify(SSR_TRACE_GLSL)},full=${JSON.stringify(SSR_FRAGMENT)};
 const pre='#version 300 es\\nprecision highp float;precision highp int;\\n#define ASTRA_SSR_STEPS ${SSR_TIERS.pc.steps}\\n';
 let checks=0;const check=(ok,m)=>{if(!ok)throw Error(m);checks++;};
 const compile=(type,s)=>{const h=gl.createShader(type);gl.shaderSource(h,s);gl.compileShader(h);check(gl.getShaderParameter(h,gl.COMPILE_STATUS),gl.getShaderInfoLog(h));return h;};
 const vs=compile(gl.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0,1);}');
 const program=src=>{const f=compile(gl.FRAGMENT_SHADER,src),p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,f);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.deleteShader(f);return p;};
 const fullP=program(pre+full);gl.deleteProgram(fullP);
 const p=program(pre+trace+'\\nuniform vec3 origin;uniform vec3 ray;out vec4 outColor;void main(){outColor=vec4(astraSSRTrace(origin,ray),1.0);}');gl.useProgram(p);
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.disable(gl.DITHER);
 const u=k=>gl.getUniformLocation(p,k),near=1,far=220,A=-(far+near)/(far-near),B=-2*far*near/(far-near);
 gl.uniformMatrix4fv(u('uProjection'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,A,-1,0,0,B,0]));
 gl.uniformMatrix4fv(u('uInverseProjection'),false,new Float32Array([1,0,0,0,0,1,0,0,0,0,0,1/B,0,0,-1,A/B]));
 gl.uniform2f(u('uInputSize'),32,32);gl.uniform1f(u('uStep'),.25);gl.uniform1f(u('uThickness'),.3);gl.uniform1f(u('uSurfaceJump'),.1);gl.uniform1f(u('uMaxDistance'),4);gl.uniform3f(u('origin'),0,0,-2);gl.uniform3f(u('ray'),.6,0,-.8);
 const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 const fill=z=>{gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,32,32,0,gl.RED,gl.FLOAT,new Float32Array(1024).fill(z));};
 const draw=()=>{gl.drawArrays(gl.TRIANGLES,0,3);const v=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,v);check(gl.getError()===gl.NO_ERROR,'GL error');return [...v];};
 fill(((-4*A+B)/4+1)/2);const hit=draw();check(hit[2]>0&&Math.abs(hit[0]/255-.6875)<.04,'known plane hit '+hit);
 fill(1);check(draw()[2]===0,'background miss');fill(((-1.5*A+B)/1.5+1)/2);check(draw()[2]===0,'already behind miss');
 fill(((-4*A+B)/4+1)/2);gl.uniform1f(u('uMaxDistance'),1);check(draw()[2]===0,'bounded distance miss');
 gl.deleteTexture(tex);gl.deleteVertexArray(vao);gl.deleteProgram(p);gl.deleteShader(vs);
 document.body.textContent='PASS '+checks+' checks; '+gl.getParameter(gl.VERSION);
}catch(e){document.body.textContent='FAIL '+e.message;}
</script>`;writeFileSync(process.argv[2]||'astra-ssr-webgl-test.html',html);
