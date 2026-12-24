// Actual host functions + real iOS setter extraction; CPU-only transaction regression.
import {readFileSync} from 'node:fs';
const host=readFileSync(new URL('../src/dungeon3d.js',import.meta.url),'utf8');
const iosSource=readFileSync(new URL('../src/dungeon/town_art_polish_v48.js',import.meta.url),'utf8');
function run(host,iosSource){
const grab=(s,re)=>{const m=s.match(re);if(!m)throw Error("source pattern: "+re);return m[0]};
const makeHost=new Function("o", "const IS_IOS=!!o.ios, MOBILE_TIER=false, basicFallback=false, composer={}, bloom=o.bloom, fxaaPass=o.fx, iosFxaa=o.iosFx; let astraOptBloomScale=1, qualityBloomMult=1,bloomBaseStrength=.46,postGrade=.42; const astraPostFxSel={bloom:'high',fxaa:true,grade:true};"+grab(host,/function applyBloomStrength\(\)[^\n]+/)+"\n"+(host.includes("function getAstraPostFxInfo()")?grab(host,/function getAstraPostFxInfo\(\) \{[\s\S]*?\n  \}/):"")+"\n"+grab(host,/function applyAstraPostFxState\(\) \{[\s\S]*?\n  \}/)+"\nreturn {apply:({"+grab(host,/applyPostFx: \(selection\) => \{[\s\S]*?\n      \},/)+"}).applyPostFx,sel:astraPostFxSel,scale:()=>astraOptBloomScale};");
const mk=()=>({bloom:{enabled:true,strength:.46},fx:{enabled:true,uniforms:{uFxaa:{value:1},uGrade:{value:.42}}}});
const sel=(b='off',f='off',g='off')=>[{id:'bloom',level:b},{id:'fxaa',level:f},{id:'grade',level:g}];
let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
const snapshot=(o,h)=>JSON.stringify([o.bloom,o.fx,h.sel,h.scale()]);
for(const [label,s] of [['null tail',[{id:'bloom',level:'off'},null]],['duplicate', [...sel(),{id:'grade',level:'on'}]],['invalid fxaa',sel('off','bad')],['unknown',[...sel(),{id:'extra',level:'off'}]],['empty',[]],['partial',[{id:'bloom',level:'low'}]],['throw getter',[{id:'bloom',level:'off'},{get id(){throw Error('x')}}]]]){
 const o=mk(),h=makeHost(o),before=snapshot(o,h);check(label+' rejected',!h.apply(s).applied);check(label+' untouched',snapshot(o,h)===before);
}
{const o=mk(),h=makeHost(o);check('low apply',h.apply(sel('low','on','off')).applied);check('low actual',o.bloom.enabled&&o.bloom.strength===.46*.55&&o.fx.uniforms.uFxaa.value===1&&o.fx.uniforms.uGrade.value===0);check('all off',h.apply(sel()).applied&&!o.bloom.enabled&&!o.fx.enabled);}
{const o=mk();delete o.fx;const h=makeHost(o),before=snapshot(o,h);check('missing FXAA rejects',!h.apply(sel('off','on')).applied);check('missing unchanged',snapshot(o,h)===before);check('unsupported off accepted with bloom',h.apply(sel('low')).applied);}
{const o=mk();delete o.fx.uniforms.uGrade;const h=makeHost(o);check('missing grade rejects',!h.apply(sel('off','off','on')).applied);check('missing grade off supported',h.apply(sel('low','on','off')).applied);}
{const o=mk();let value=.42;Object.defineProperty(o.fx.uniforms.uGrade,'value',{get:()=>value,set:v=>{if(v===0)throw Error('fault');value=v;},enumerable:true});const h=makeHost(o),before=snapshot(o,h);const r=h.apply(sel('off','off','off'));check('desktop fault rejects',!r.applied&&r.reason==='verify-failed');check('desktop actual restored',snapshot(o,h)===before);}
{const o=mk();Object.defineProperty(o.fx.uniforms.uGrade,'value',{get:()=>.42,set:()=>{},enumerable:true});const h=makeHost(o),before=snapshot(o,h);check('silent setter rejected',!h.apply(sel()).applied);check('silent setter restored',snapshot(o,h)===before);}
{const o=mk();let current=1;Object.defineProperty(o.fx.uniforms.uFxaa,'value',{get:()=>current,set:v=>{if(v===1&&current===0)throw Error('restore blocked');current=v;},enumerable:true});Object.defineProperty(o.fx.uniforms.uGrade,'value',{get:()=>.42,set:()=>{throw Error('blocked')},enumerable:true});const h=makeHost(o);check('rollback failure explicit',h.apply(sel()).reason==='rollback-failed');check('desired restored',h.sel.fxaa===true);}
{let a=true,g=.42;const o={ios:true,iosFx:{active:true,getPostFxState:()=>({fxaa:a,grade:g}),setFxaa:v=>{a=v;return true},setGrade:v=>{if(v===0)return false;g=v;return true}}};const h=makeHost(o);check('ios failure rejects',!h.apply(sel()).applied);check('ios rollback',a===true&&g===.42&&h.sel.fxaa===true);}
{let a=true,g=.42;const o={ios:true,iosFx:{active:true,getPostFxState:()=>({fxaa:a,grade:g}),setFxaa:v=>{a=v;return true},setGrade:v=>{g=v;return true}}};const h=makeHost(o);check('ios actual applied',h.apply(sel()).applied&&a===false&&g===0);check('ios unsupported bloom',!h.apply(sel('high')).applied);}
const iosMethods=grab(iosSource,/getPostFxState\(\) \{[\s\S]*?\n    setFxaa\(v\) \{[\s\S]*?\n    \},/);
const iosHandle=new Function("mat","active","const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));const handle={active,"+iosMethods+"};return handle;");
{const mat={uniforms:{uFxaa:{value:1},uGrade:{value:.42}}};const h=iosHandle(mat,true);check('real iOS setter ack',h.setFxaa(false)===true&&h.setGrade(.7)===true);check('real iOS readback',h.getPostFxState().fxaa===false&&h.getPostFxState().grade===.7);const inactive=iosHandle(mat,false);check('inactive iOS rejects',inactive.setFxaa(true)===false&&inactive.setGrade(0)===false&&inactive.getPostFxState()===null);}

{const o=mk();let grade=.42;Object.defineProperty(o.fx.uniforms.uGrade,'value',{get:()=>grade,set:v=>{grade=v;if(v===0){o.bloom.enabled=true;o.fx.uniforms.uFxaa.value=1;}},enumerable:true});const h=makeHost(o),before=snapshot(o,h);const r=h.apply(sel());check('DOT cross setter rejects',!r.applied&&r.reason==='verify-failed');check('DOT full rollback',snapshot(o,h)===before);}
{const o=mk();let grade=.42;Object.defineProperty(o.fx.uniforms.uGrade,'value',{get:()=>grade,set:v=>{grade=v;o.bloom.enabled=v===0?true:false;},enumerable:true});const h=makeHost(o);const r=h.apply(sel());check('cross rollback detected',!r.applied&&r.reason==='rollback-failed');}
{let a=true,g=.42;const o={ios:true,iosFx:{active:true,getPostFxState:()=>({fxaa:a,grade:g}),setFxaa:v=>{a=v;return true},setGrade:v=>{g=v;if(v===0)a=true;return true}}};const h=makeHost(o);check('ios cross setter',!h.apply(sel()).applied&&a===true&&g===.42);}

return n;

}
const adapter=readFileSync(new URL('../src/dungeon/darkchoco_astra_mobile_opt_v93.mjs',import.meta.url),'utf8');
function runAdapter(source){
const m=source.match(/function planPostFxNow\(\) \{[\s\S]*?\n  \}/);if(!m)throw Error('planner missing');
const make=new Function("H","let frameSeq=1;const gpu={pressureBasis:'none'},postfx={runs:0,applied:0,appliedCount:0,skipped:0,fails:0,lastSignature:'',cache:{plan:()=>({ok:true,selection:[{id:'bloom',level:H.level,off:false}]})}};const call=(k,d)=>d,readCap=()=>100,budgetFor=()=>({}),buildPostFxInput=()=>({}),applyActiveNow=()=>true,errText=String,pushErr=()=>{};"+m[0]+";return {postfx,run:planPostFxNow}");
let count=0;const check=(name,v)=>{if(!v)throw Error(name);count++};let calls=0;const H={level:'high',result:true,applyPostFx(){calls++;return this.result}};const x=make(H);x.run();check('initial high',x.postfx.lastSignature==='bloom:high');H.level='low';H.result={applied:false,reason:'rollback-failed'};x.run();check('failed invalidates signature',x.postfx.lastSignature===''&&x.postfx.lastApplied===null);H.level='high';H.result=true;x.run();check('old signature reapplied',calls===3&&x.postfx.lastSignature==='bloom:high');x.run();check('successful repeat dedupe',calls===3);return count;}
console.log('ASTRA postfx transaction: '+(run(host,iosSource)+runAdapter(adapter))+' PASS');
