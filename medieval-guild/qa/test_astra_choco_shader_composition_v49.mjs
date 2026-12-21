// Run after the three CHOCO modules are available in the same tree.
// node medieval-guild/qa/test_astra_choco_shader_composition_v49.mjs
import {createRequire} from 'node:module';
import {createShaderPatchRegistry} from '../src/dungeon/astra_shader_patch_registry_v49.js';
import * as snow from '../src/dungeon/darkchoco_snow_afterimage_vignette_v49.js';
import * as caust from '../src/dungeon/darkchoco_caustics_embers_barrier_v49.js';
import * as glint from '../src/dungeon/darkchoco_flicker_glint_cast_v49.js';
const require=createRequire(import.meta.url);
const T=require('../tools/darkchoco-v4/vendor/three.min.js');
const patches=[
 {id:'snow',programKey:snow.SLOPE_PROGRAM_KEY,v:snow.injectSlopeVertex,f:snow.injectSlopeFragment,marker:'v49SnowWorld'},
 {id:'caustic',programKey:caust.CAUSTICS_PROGRAM_KEY,v:caust.injectCausticsVertex,f:caust.injectCausticsFragment,marker:'v49CaustWorld'},
 {id:'glint',programKey:glint.GLINT_PROGRAM_KEY,v:glint.injectGlintVertex,f:glint.injectGlintFragment,marker:'v49Glint'}
];
const perms=a=>a.length?a.flatMap((x,i)=>perms(a.filter((_,j)=>j!==i)).map(p=>[x,...p])):[[]];
let pass=0,fail=0;const check=x=>x?pass++:fail++;
for(const ctor of [T.MeshStandardMaterial,T.MeshPhysicalMaterial])
 for(const attach of perms(patches))for(const detach of perms(patches)){
 const m=new ctor(),reg=createShaderPatchRegistry(T),original=m.onBeforeCompile,handles=new Map();
 const shader=()=>{const s={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};m.onBeforeCompile(s);return s;};
 for(const p of attach)handles.set(p.id,reg.register(m,{id:p.id,programKey:p.programKey,apply(s){s.vertexShader=p.v(s.vertexShader);s.fragmentShader=p.f(s.fragmentShader);}}));
 const active=new Set(patches.map(p=>p.id));
 for(const p of [null,...detach]){
  if(p){check(handles.get(p.id).release());active.delete(p.id);}
  const s=shader();for(const d of patches)check((s.vertexShader+s.fragmentShader).includes(d.marker)===active.has(d.id));
 }
 check(m.onBeforeCompile===original);
}
console.log('ASTRA CHOCO shader source composition '+pass+'/'+(pass+fail)+' PASS');
if(fail)throw Error('shader composition failed');
// This tests GLSL source composition, not actual shader compile, uniforms or pixels.
