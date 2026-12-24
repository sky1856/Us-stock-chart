// Extract actual composer function with mock renderer/targets; CPU only.
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/dungeon/darkchoco_astra_gpu_passes_v92.mjs',import.meta.url),'utf8');
function run(source){
const m=source.match(/function createComposerPass\(\) \{[\s\S]*?\n  \}/);if(!m)throw Error('missing composer');
const build=new Function('o', "let disposed=false,activeNow=true,passList=[],failures=0; const renderer=o.renderer,res={compositeMat:{uniforms:{tDiffuse:{}}},copyMat:{uniforms:{tDiffuse:{}}},quadMesh:{},quadScene:{},quadCam:{}};const stats={compositeRenders:0,compositeCopies:0};const releasePeriodic=()=>{},suspend=()=>{},beginShaderDiagnostics=()=>{},endShaderDiagnostics=()=>null;"+m[0]+";return {createComposerPass,stats,stop:()=>{activeNow=false},dispose:()=>{disposed=true}}");
let count=0;const check=(name,v)=>{if(!v)throw Error(name);count++};
function fixture(){const calls=[];let mode='ok';const h=build({renderer:{setRenderTarget(t){calls.push(t)},render(){if(mode==='all'||(mode==='one'&&calls.length===1))throw Error('render');}}});const pass=h.createComposerPass();return {h,pass,calls,mode:v=>mode=v};}
const read={texture:{}},write={texture:{}};
let f=fixture();check('initial no ack',f.pass.needsSwap===false);f.pass.render(null,write,read);check('written ack',f.pass.needsSwap===true&&f.h.stats.compositeRenders===1);f.pass.render(null,null,read);check('missing after success',f.pass.needsSwap===false&&f.calls.length===1);
for(const [name,w,r] of [['missing read',write,null],['missing read texture',write,{}],['missing write texture',{},read],['same target',read,read],['same texture',{texture:read.texture},read]]){f=fixture();f.pass.needsSwap=true;f.pass.render(null,w,r);check(name,!f.pass.needsSwap&&f.calls.length===0&&!f.pass.enabled);}
f=fixture();f.pass.needsSwap=true;f.h.stop();f.pass.render(null,write,read);check('inactive no swap',!f.pass.needsSwap&&f.calls.length===0);
f=fixture();f.pass.needsSwap=true;f.h.dispose();f.pass.render(null,write,read);check('disposed no swap',!f.pass.needsSwap&&f.calls.length===0);
f=fixture();f.pass.needsSwap=true;f.h.createComposerPass();f.pass.render(null,write,read);check('stale pass no swap',!f.pass.needsSwap&&f.calls.length===0);
f=fixture();f.mode('one');f.pass.render(null,write,read);check('copy ack',f.pass.needsSwap&&f.h.stats.compositeCopies===1);
f=fixture();f.mode('all');f.pass.render(null,write,read);check('both failed no swap',!f.pass.needsSwap&&f.h.stats.compositeCopies===0);
return count;

}
console.log('ASTRA composer write ACK: '+run(source)+' PASS');
