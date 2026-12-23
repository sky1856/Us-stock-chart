import assert from 'node:assert/strict';
import {encodeResourceBlock as encode,decodeResourceBlock as decode} from '../src/dungeon/astra_resource_lossless_block_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const rejects=(fn)=>{assert.throws(fn);checks++;};
let seed=1401;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(const n of [0,1,2,3,4,127,128,129,130,131,255,256,257,4096]){
 for(const kind of [0,1,2,3]){
  const a=Uint8Array.from({length:n},(_,i)=>kind===0?0:kind===1?i%256:kind===2?Math.floor(i/130)%256:Math.floor(rand()*256));
  const packed=encode(a);ok(same(a,decode(packed)));ok(packed.length<=a.length+13);
  ok(same(packed,encode(a)),'deterministic');
  if(n>0){rejects(()=>decode(packed,n-1));const corrupt=packed.slice();corrupt[9]^=1;rejects(()=>decode(corrupt));}
 }
}
const standard=encode(Uint8Array.from([49,50,51,52,53,54,55,56,57]));
ok(new DataView(standard.buffer).getUint32(9,true)===0xcbf43926,'CRC32 known vector');
for(let k=0;k<3000;k++){
 const n=Math.floor(rand()*2048),a=new Uint8Array(n);
 for(let i=0;i<n;){const run=1+Math.floor(rand()*160),v=Math.floor(rand()*256);if(rand()<.5){a.fill(v,i,Math.min(n,i+run));i+=run;}else a[i++]=v;}
 const b=encode(a),c=decode(b);ok(same(a,c),'round trip');ok(b.length<=n+13);ok(same(b,encode(a)));
 if(b.length>13){const cut=b.slice(0,b.length-1);rejects(()=>decode(cut));}
 const corrupt=b.slice();corrupt[9]^=128;rejects(()=>decode(corrupt));
}
const view=new Uint8Array([99,1,2,3,88]).subarray(1,4);view[Symbol.iterator]=()=>{throw Error('iterator');};
Object.defineProperty(view,'length',{get(){throw Error('length getter');}});
ok(same(decode(encode(view)),new Uint8Array([1,2,3])));
rejects(()=>encode(new Uint16Array(2)));rejects(()=>encode(new Uint8Array(2),1));rejects(()=>decode(new Uint8Array(12)));
const forged=encode(new Uint8Array(1024));new DataView(forged.buffer).setUint32(5,0xffffffff,true);rejects(()=>decode(forged));
const appended=encode(new Uint8Array(1024));const extra=new Uint8Array(appended.length+1);extra.set(appended);rejects(()=>decode(extra));
if(typeof SharedArrayBuffer==='function')rejects(()=>encode(new Uint8Array(new SharedArrayBuffer(16))));
const demo=new Uint8Array(65536);for(let i=0;i<demo.length;i++)demo[i]=Math.floor(i/256)%256;
const packed=encode(demo);ok(same(demo,decode(packed)));console.log('PASS '+checks+' checks; 3000 randomized round trips; synthetic block '+demo.length+' -> '+packed.length+' bytes; reduction '+(100*(1-packed.length/demo.length)).toFixed(2)+'%');
