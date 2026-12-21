// Execute: node medieval-guild/qa/test_astra_shared_cores_v49.mjs
import {createRequire} from 'node:module';
import {createShaderPatchRegistry} from '../src/dungeon/astra_shader_patch_registry_v49.js';
import {createLifecycleCore} from '../src/dungeon/astra_lifecycle_core_v49.js';
const require=createRequire(import.meta.url);
const THREE=require('../tools/darkchoco-v4/vendor/three.min.js');
let pass=0,fail=0;
const check=(name,cond)=>{if(cond)pass++;else{fail++;console.log('FAIL '+name);}};
const throws=fn=>{try{fn();return false;}catch{return true;}};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const perms=a=>a.length?a.flatMap((x,i)=>perms(a.filter((_,j)=>j!==i)).map(p=>[x,...p])):[[]];
const ids=['caustic','snow','glint'];
const spec=id=>({id,programKey:id+'-v1',apply(shader){shader.uniforms[id]={value:1};}});
const compile=m=>{const s={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};m.onBeforeCompile(s);return Object.keys(s.uniforms).sort();};
for(const attach of perms(ids))for(const detach of perms(ids)){
  const reg=createShaderPatchRegistry(THREE),m=new THREE.MeshStandardMaterial(),hooks=new Map();
  const original=m.onBeforeCompile,originalKey=m.customProgramCacheKey,version=m.version;
  for(const id of attach)hooks.set(id,reg.register(m,spec(id)));
  check('all patches',equal(compile(m),ids.slice().sort()));
  check('three tracked',reg.stats().patches===3);
  const active=new Set(ids);
  for(const id of detach){
    check('release '+id,hooks.get(id).release());active.delete(id);
    check('remaining '+id,equal(compile(m),[...active].sort()));
  }
  check('exact restore',m.onBeforeCompile===original&&m.customProgramCacheKey===originalKey);
  check('inherited restored',!Object.hasOwn(m,'onBeforeCompile')&&!Object.hasOwn(m,'customProgramCacheKey'));
  check('version bumped',m.version===version+6);
  check('empty registry',reg.stats().patches===0&&reg.stats().materials===0);
  check('idempotent',hooks.get(detach[0]).release());
}
{
  const r=createShaderPatchRegistry(THREE),m=new THREE.MeshStandardMaterial(),n=new THREE.MeshStandardMaterial();
  const orig=function(s){s.uniforms.base={value:1};};let key='base-a';
  m.onBeforeCompile=orig;m.customProgramCacheKey=()=>key;
  const a=r.register(m,spec('snow')),b=r.register(n,spec('snow'));
  check('base hook',equal(compile(m),['base','snow']));
  const k=m.customProgramCacheKey();key='base-b';check('dynamic custom key',k!==m.customProgramCacheKey());
  check('duplicate blocked',throws(()=>r.register(m,spec('snow'))));
  const dispatcher=m.onBeforeCompile;const external=()=>{};m.onBeforeCompile=external;
  check('external ownership protected',a.release()===false&&m.onBeforeCompile===external);
  m.onBeforeCompile=dispatcher;check('retry after repair',a.release());
  check('custom original restored',m.onBeforeCompile===orig&&m.customProgramCacheKey()==='base-b');
  check('other material independent',equal(compile(n),['snow'])&&b.release());
}
{
 const r=createShaderPatchRegistry(THREE),a=new THREE.MeshStandardMaterial(),b=new THREE.MeshStandardMaterial();
 const x=r.register(a,spec('snow')),y=r.register(a,spec('glint'));
 const z=r.register(b,spec('glint')),w=r.register(b,spec('snow'));
 check('cache order deterministic',a.customProgramCacheKey()===b.customProgramCacheKey());
 const k=a.customProgramCacheKey();x.release();check('cache changes on removal',k!==a.customProgramCacheKey());
 y.release();z.release();w.release();
}
function fixture(failStage){
 const c=createLifecycleCore(),events=[];
 const add=(id,deps)=>c.register({id,deps,
  init(){events.push('init:'+id);if(failStage==='init'&&id==='parent')throw Error('init');return{};},
  update(){events.push('update:'+id);if(failStage==='update'&&id==='parent')throw Error('update');},
  dispose(){events.push('dispose:'+id);if(failStage==='dispose'&&id==='child')throw Error('dispose');}});
 add('grandchild',['child']);add('child',['parent']);add('parent',[]);add('independent',[]);
 return{c,events};
}
{
 const {c,events}=fixture();c.start();check('topology',equal(events.slice(0,4),['init:parent','init:child','init:grandchild','init:independent']));
 c.setEnabled('parent',false);check('disabled transitive',equal(c.update(.016).ran,['independent']));
 c.setEnabled('parent',true);check('re-enable',equal(c.update(.016).ran,['parent','child','grandchild','independent']));
 const r=c.stop();check('reverse cleanup',equal(r.shutdown,['independent','grandchild','child','parent']));
 check('idempotent stop',r===c.stop());check('closed update',throws(()=>c.update(.016)));
}
{
 const {c,events}=fixture('init');c.start();
 check('failed parent blocks child init',!events.includes('init:child')&&!events.includes('init:grandchild'));
 check('independent runs',equal(c.update(.016).ran,['independent']));
 check('cleanup partial init',equal(c.stop().shutdown,['independent','parent']));
}
{
 const {c}=fixture('update');c.start();check('same frame failure propagation',equal(c.update(.016).ran,['independent']));
 check('persistent quarantine',equal(c.update(.016).ran,['independent']));
}
{
 const {c}=fixture('dispose');c.start();const r=c.stop();check('continue cleanup after throw',equal(r.shutdown,['independent','grandchild','child','parent'])&&r.errors.length===1);
}
for(const mode of ['missing','cycle']){
 const c=createLifecycleCore(),hook={init(){},update(){},dispose(){}};
 c.register({id:'a',deps:['b'],...hook});if(mode==='cycle')c.register({id:'b',deps:['a'],...hook});
 check(mode+' fails before start',throws(()=>c.start())&&c.inspect().phase==='register');
}
{
 const c=createLifecycleCore(),hook={init(){},update(){},dispose(){}};
 c.register({id:'root',...hook});let deps=['root'];
 for(let i=0;i<32;i++){const a='left'+i,b='right'+i;c.register({id:a,deps,...hook});c.register({id:b,deps,...hook});deps=[a,b];}
 c.start();check('65-block diamond graph',c.update(.016).ran.length===65);
 c.setEnabled('root',false);check('diamond transitive blocking',c.update(.016).ran.length===0);
 c.setEnabled('root',true);check('diamond resume',c.update(.016).ran.length===65);
 check('diamond shutdown',c.stop().shutdown.length===65);
}
console.log('ASTRA shared cores QA '+pass+'/'+(pass+fail)+' PASS');if(fail)throw Error('QA failed');
