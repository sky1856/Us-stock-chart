import {AO_VERTEX,AO_FRAGMENT,AO_TIERS,AO_UPSAMPLE_GLSL} from '../src/dungeon/astra_ao_webgl_v1.mjs';
import {writeFileSync} from 'node:fs';
const near=1,far=220,A=-(far+near)/(far-near),B=-2*far*near/(far-near);
const html=`<!doctype html><body><canvas width="16" height="8"></canvas><script>
try{
 const gl=document.querySelector('canvas').getContext('webgl2',{antialias:false,preserveDrawingBuffer:true});if(!gl)throw Error('WebGL2 unavailable');
 const v=${JSON.stringify(AO_VERTEX)},f=${JSON.stringify(AO_FRAGMENT)},up=${JSON.stringify(AO_UPSAMPLE_GLSL)};
 const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);check(gl.getShaderParameter(s,gl.COMPILE_STATUS),gl.getShaderInfoLog(s));return s;};
 let checks=0;const check=(v,label)=>{if(!v)throw Error(label);checks++;};
 const vs=compile(gl.VERTEX_SHADER,'#version 300 es\\nin vec3 position;\\n'+v);
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.disable(gl.DITHER);gl.disable(gl.BLEND);
 const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),gl.STATIC_DRAW);
 const program=src=>{const fs=compile(gl.FRAGMENT_SHADER,src),p=gl.createProgram();gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);check(gl.getProgramParameter(p,gl.LINK_STATUS),gl.getProgramInfoLog(p));gl.deleteShader(fs);gl.useProgram(p);const a=gl.getAttribLocation(p,'position');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);return p;};
 const z=d=>(-d*${A}+${B})/d*.5+.5,inv=aspect=>new Float32Array([aspect,0,0,0,0,1,0,0,0,0,0,${1/B},0,0,-1,${A/B}]);
 const tex=unit=>{gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);return t;};
 const depth=tex(0),normal=tex(1),low=tex(2);
 const uploadDepth=(w,h,data)=>{gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,depth);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,w,h,0,gl.RED,gl.FLOAT,data);};
 const uploadNormal=(w,h,data)=>{gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,normal);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,data);};
 const normalData=(w,h,n)=>{const a=new Float32Array(w*h*4);for(let i=0;i<w*h;i++)a.set(n,4*i);return a;};
 const draw=(x,y)=>{gl.drawArrays(gl.TRIANGLES,0,3);const pix=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pix);check(gl.getError()===gl.NO_ERROR,'GL error');return pix[0];};
 for(const taps of [${AO_TIERS.mobile.taps},${AO_TIERS.pc.taps}]){
 const p=program('#version 300 es\\n#define ASTRA_AO_TAPS '+taps+'\\n'+f),u=k=>gl.getUniformLocation(p,k);
 const w=33,h=17,lw=16,lh=8,kx=8,ky=4,sx=Math.floor((2*kx+1)*w/(2*lw)),sy=Math.floor((2*ky+1)*h/(2*lh));
 gl.viewport(0,0,lw,lh);gl.uniform2f(u('uInputSize'),w,h);gl.uniform2f(u('uOutputSize'),lw,lh);gl.uniformMatrix4fv(u('uInverseProjection'),false,inv(w/h));
 gl.uniform1i(u('uDepth'),0);gl.uniform1i(u('uNormal'),1);gl.uniform1f(u('uRadius'),3);gl.uniform1f(u('uPixelRadius'),5);gl.uniform1f(u('uBias'),.05);gl.uniform1f(u('uStrength'),1);
 uploadNormal(w,h,normalData(w,h,[.5,.5,1,1]));uploadDepth(w,h,new Float32Array(w*h).fill(z(4)));check(draw(kx,ky)>=254,'perspective flat neutral');
 const oc=new Float32Array(w*h).fill(z(3));oc[sy*w+sx]=z(4);uploadDepth(w,h,oc);check(draw(kx,ky)<250,'perspective occlusion');
 uploadNormal(w,h,normalData(w,h,[.5,.5,1,0]));check(draw(kx,ky)===255,'invalid alpha');
 uploadNormal(w,h,normalData(w,h,[.5,.5,1,NaN]));check(draw(kx,ky)===255,'NaN alpha');
 uploadNormal(w,h,normalData(w,h,[NaN,.5,1,1]));check(draw(kx,ky)===255,'NaN normal');
 uploadNormal(w,h,normalData(w,h,[.5,.5,1,1]));gl.uniform1f(u('uStrength'),0);check(draw(kx,ky)===255,'zero strength');
 gl.uniform1f(u('uStrength'),NaN);check(draw(kx,ky)===255,'NaN strength');gl.uniform1f(u('uStrength'),1);
 gl.uniform2f(u('uInputSize'),w-1,h);check(draw(kx,ky)===255,'mismatched size');gl.uniform2f(u('uInputSize'),w,h);
 uploadDepth(w,h,new Float32Array(w*h).fill(1));check(draw(kx,ky)===255,'sky neutral');
 uploadDepth(w,h,new Float32Array(w*h).fill(z(1.01)));check(draw(kx,ky)>=254,'near plane flat');
 uploadDepth(w,h,new Float32Array(w*h).fill(z(219)));check(draw(kx,ky)>=254,'far plane flat');
 gl.deleteProgram(p);
 }
 // Non-square edge reconstruction using depth and normal rejection.
 const p=program('#version 300 es\\nprecision highp float;precision highp int;\\n'+up+'\\nout vec4 result;void main(){float a=astraAOUpsample(ivec2(gl_FragCoord.xy));result=vec4(vec3(a),1.0);}'),u=k=>gl.getUniformLocation(p,k);
 gl.viewport(0,0,5,3);gl.uniform1i(u('uAOFullDepth'),0);gl.uniform1i(u('uAOFullNormal'),1);gl.uniform1i(u('uLowAO'),2);gl.uniformMatrix4fv(u('uAOInverseProjection'),false,inv(5/3));
 const cases=[{d:[2,2,8],n:false,expected:.25},{d:[2,8,8],n:false,expected:.75},{d:[2,5,8],n:false,expected:1},{d:[2,2,2],n:false,expected:.5},{d:[2,2,2],n:true,expected:.25},{d:[2,2,8],n:false,bad:true,expected:1}];
 for(const c of cases){
 const dd=new Float32Array(15),nn=normalData(5,3,[.5,.5,1,1]);for(let y=0;y<3;y++)for(let x=0;x<5;x++){dd[y*5+x]=z(c.d[x<2?0:x===2?1:2]);if(c.n&&x>=3)nn.set([.5,.5,0,1],4*(y*5+x));}
 uploadDepth(5,3,dd);uploadNormal(5,3,nn);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,low);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,2,1,0,gl.RED,gl.FLOAT,new Float32Array([c.bad?NaN:.25,.75]));check(Math.abs(draw(2,1)/255-c.expected)<=2/255,'edge reconstruction '+JSON.stringify(c));
 }
 gl.deleteTexture(depth);gl.deleteTexture(normal);gl.deleteTexture(low);gl.deleteProgram(p);gl.deleteBuffer(b);gl.deleteVertexArray(vao);gl.deleteShader(vs);
 document.body.textContent='PASS '+checks+' checks; '+gl.getParameter(gl.VERSION);
}catch(e){document.body.textContent='FAIL '+e.message;}
</script>`;writeFileSync(process.argv[2]||'astra-ao-webgl-test.html',html);
