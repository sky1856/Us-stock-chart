import assert from 'node:assert/strict';
import {chooseVisualPrecision as choose,decodeBinary16 as decode} from '../src/dungeon/astra_dynamic_visual_precision_v1.mjs';
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const opts={domain:'visual',allowBinary16:true,allowBinary32:true,absoluteTolerance:.001,relativeTolerance:.001};
const read=(r,i)=>r.format==='binary16'?decode(r.data[i]):r.data[i];
ok(choose({...opts,values:[0,-0,1,-2,.5]}).format==='binary16');
ok(Object.is(read(choose({...opts,values:[-0]}),0),-0));
ok(choose({...opts,values:[65505]}).format==='binary32');
ok(choose({...opts,values:[1/3],absoluteTolerance:0,relativeTolerance:0}).format==='binary64');
ok(choose({...opts,values:[1/3],allowBinary16:false}).format==='binary32');
ok(choose({...opts,values:[1],allowBinary16:false,allowBinary32:false}).format==='binary64');
ok(choose({...opts,values:[1],domain:'authoritative'}).format==='binary64');
ok(Object.is(decode(32768),-0));ok(decode(31743)===65504);ok(decode(1)===2**-24);ok(decode(31744)===Infinity);ok(Number.isNaN(decode(31745)));
// Independent exact half bit-pattern oracle; exhaustive finite encodings.
for(let bits=0;bits<65536;bits++){
 const e=(bits>>>10)&31,m=bits&1023;if(e===31)continue;
 const v=(bits&32768?-1:1)*(e===0?m*2**-24:(1024+m)*2**(e-25));
 ok(Object.is(decode(bits),v));
 const r=choose({...opts,values:[v],absoluteTolerance:0,relativeTolerance:0});
 ok(r.format==='binary16'&&r.data[0]===bits,'exact half roundtrip');
}
for(let b=0;b<31743;b+=7){
 const mid=(decode(b)+decode(b+1))/2;
 const r=choose({...opts,values:[mid,-mid],absoluteTolerance:100,relativeTolerance:0});
 const expected=b%2?b+1:b;ok(r.data[0]===expected&&r.data[1]===(expected|32768),'ties to even');
}
let seed=550;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
for(let j=0;j<4000;j++){
 const values=Array.from({length:1+Math.floor(rand()*32)},()=> (rand()*2-1)*10**(rand()*28-14));
 const o={...opts,values,domain:j%5?'visual':'authoritative',allowBinary16:j%7!==0,allowBinary32:j%11!==0,absoluteTolerance:10**(rand()*8-10),relativeTolerance:10**(rand()*5-7)};
 const r=choose(o);ok(r.bytes===values.length*(r.format==='binary16'?2:r.format==='binary32'?4:8));
 let max=0;
 for(let i=0;i<values.length;i++){const error=Math.abs(values[i]-read(r,i));ok(error<=o.absoluteTolerance+o.relativeTolerance*Math.abs(values[i]));max=Math.max(max,error);if(o.domain==='authoritative')ok(Object.is(values[i],read(r,i)));}
 ok(r.maxError===max);ok(o.domain!=='authoritative'||r.format==='binary64');
}
const getter=[1];let called=0;Object.defineProperty(getter,'0',{get(){called++;return 1;}});
assert.throws(()=>choose({...opts,values:getter}),RangeError);checks++;ok(called===0);
for(const values of [[NaN],[Infinity],[1e31],new Array(1)]){assert.throws(()=>choose({...opts,values}),RangeError);checks++;}
const custom=[1];custom[Symbol.iterator]=()=>{throw Error('iterator');};ok(choose({...opts,values:custom}).format==='binary16');
const demo=choose({...opts,values:Array.from({length:4096},(_,i)=>Math.sin(i)*.5)});
ok(demo.format==='binary16'&&demo.bytes===8192);
console.log('PASS '+checks+' checks; exhaustive 63488 finite binary16 patterns; 4000 randomized blocks; synthetic visual buffer 32768 -> '+demo.bytes+' bytes; max error '+demo.maxError);
