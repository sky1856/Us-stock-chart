// dark_muse_engine_lite_v51.js — 다크뮤즈엔진 v0.6.1 lite,본편 미연결
// scope=module/block/impl/schema/kind/logicHash; 로직 변경 시 implVersion 상향,
// 버전 변경 시 해당 노드부터 재평가. 구 캐시 금지, lifecycle 항상 실행.
const MID='dark_muse_engine_lite_v51',MV='0.6.1',F=Object.freeze,O=Object;export const MODULE_ID=MID;export const MODULE_VERSION=MV;
export const BLOCK_META=F({moduleId:MID,moduleVersion:MV,cacheScopeVersion:1,
kinds:F(['pure','lifecycle']),
cacheScope:F(['moduleId','moduleVersion','blockId','implVersion','schemaVersion','kind','logicHash'])});
export const DARK_MUSE_LITE=F({name:'다크뮤즈엔진',version:MV,codename:'v51-lite',
features:F(['incremental-dag','memoization-cutoff','parallel-waves']),
excludedPacks:F(['archetype-soa','codegen-plan','automation']),sizeBudgetBytes:8192});
export const VERIFICATION_LEVELS=F({module:'단위 QA',integration:'통합 미검증',device:'실기기 미검증'});
export const LITE_LIMITS=F({maxNodes:256,maxEdges:1024,maxCacheEntries:256,maxDepth:16});const L=LITE_LIMITS;
const ID=/^[a-z][a-z0-9_]*$/,VER=/^[a-z0-9][a-z0-9._-]{0,31}$/i;const fail=(reason,x={})=>({ok:false,reason,...x});
const ip=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
&&(O.getPrototypeOf(v)===O.prototype||O.getPrototypeOf(v)===null);
const own=(o,k)=>{const d=o&&(typeof o==='object'||typeof o==='function')&&O.getOwnPropertyDescriptor(o,k);return d&&'value'in d?d.value:undefined;};
const nv=(v,fb)=>v===undefined?fb:Number.isSafeInteger(v)&&v>=0?String(v)
:typeof v==='string'&&VER.test(v)?v:null;
function nk(n){const e=n.effect===undefined?undefined:n.effect==='pure'?'pure':n.effect==='effect'?'lifecycle':null;
if(n.kind!==undefined&&!['pure','lifecycle'].includes(n.kind))return null;if(e===null||(n.kind&&e&&n.kind!==e))return null;return n.kind??e??'pure';}
function snap(v,seen=new Set(),depth=0){
if(depth>L.maxDepth)return null;if(v===null||typeof v==='boolean'||typeof v==='string')return v;
if(typeof v==='number')return Number.isFinite(v)?(O.is(v,-0)?0:v):null;if(!v||typeof v!=='object'||seen.has(v))return null;seen.add(v);try{
if(Array.isArray(v)){
if(O.keys(v).length!==v.length)return null;const out=[];for(let i=0;i<v.length;i+=1){const d=O.getOwnPropertyDescriptor(v,String(i));
if(!d||!('value'in d))return null;const c=snap(d.value,seen,depth+1);if(c===null&&d.value!==null)return null;out.push(c);}
return out;}
if(!ip(v))return null;const out={};for(const k of O.keys(v).sort()){
if(k==='__proto__'||k==='constructor'||k==='prototype')return null;const d=O.getOwnPropertyDescriptor(v,k);if(!d||!('value'in d))return null;
const c=snap(d.value,seen,depth+1);if(c===null&&d.value!==null)return null;out[k]=c;}
return out;}finally{seen.delete(v);}}
function lh(value){
const c=snap(value);if(c===null&&value!==null)return fail('hash-shape');const text=JSON.stringify(c);let h=0x811c9dc5;
for(let i=0;i<text.length;i+=1){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193);}
return{ok:true,hash:(h>>>0).toString(16).padStart(8,'0')};}
export function compileLite(rn){
const nodes=snap(rn);if(!Array.isArray(nodes)||!nodes.length||nodes.length>L.maxNodes)return fail('graph-shape');const byId=new Map();let edges=0;
const keys=['id','deps','kind','effect','blockId','implVersion','schemaVersion'];for(const n of nodes){
const deps=n&&(n.deps??[]),kind=ip(n)?nk(n):null;const bid=ip(n)?(n.blockId??n.id):null;const iv=ip(n)?nv(n.implVersion,'1'):null;
const sv=ip(n)?nv(n.schemaVersion,'1'):null;if(!ip(n)||!ID.test(n.id??'')||byId.has(n.id)||!Array.isArray(deps)
||O.keys(n).some(k=>!keys.includes(k))
||!deps.every(d=>ID.test(d))||new Set(deps).size!==deps.length
||!kind||!ID.test(bid??'')||!iv||!sv)return fail('graph-shape');edges+=deps.length;if(edges>L.maxEdges)return fail('budget-exceeded',{edges});
byId.set(n.id,F({id:n.id,deps:F([...deps]),kind,effect:kind==='pure'?'pure':'effect',blockId:bid,implVersion:iv,schemaVersion:sv}));}
const down=new Map([...byId.keys()].map(id=>[id,[]])),rem=new Map();for(const n of byId.values()){rem.set(n.id,n.deps.length);
for(const d of n.deps){if(!byId.has(d))return fail('unknown-dependency',{id:n.id,dep:d});down.get(d).push(n.id);}}
const waves=[],order=[];let fr=[...byId.keys()].filter(id=>!rem.get(id)).sort();while(fr.length){waves.push(F(fr));order.push(...fr);const next=[];
for(const id of fr)for(const d of down.get(id)){
rem.set(d,rem.get(d)-1);if(!rem.get(d))next.push(d);}
fr=next.sort();}
if(order.length!==byId.size)return fail('dependency-cycle');return{ok:true,graph:F({version:MV,nodes:F([...byId.values()]),
order:F(order),waves:F(waves),edges,
downstream:F(O.fromEntries([...down].map(([k,v])=>[k,F(v.sort())])))})};}
const go=raw=>{const g=own(raw,'graph')??raw;if(!g||!Array.isArray(own(g,'nodes')))return null;
const r=compileLite(own(g,'nodes'));return r.ok?r.graph:null;};export function planLiteIncremental(rg,rc){
const graph=go(rg),changed=snap(rc);if(!graph||!Array.isArray(changed)||!changed.every(id=>ID.test(id)))return fail('incremental-shape');
const known=new Set(graph.order);if(changed.some(id=>!known.has(id)))return fail('unknown-node');const dirty=new Set(changed);
for(const id of graph.order)if(dirty.has(id))for(const d of graph.downstream[id])dirty.add(d);
return{ok:true,dirty:graph.order.filter(i=>dirty.has(i)),reused:graph.order.filter(i=>!dirty.has(i))};}
function resolve(ex,node){
const raw=own(ex,node.id);if(raw===undefined)return fail('executor-missing',{id:node.id});let fn=raw,iv=node.implVersion,sv=node.schemaVersion;
if(typeof raw!=='function'){
const keys=['run','implVersion','schemaVersion','blockId','kind'];
if(!ip(raw)||O.keys(raw).some(k=>!keys.includes(k)))return fail('executor-shape',{id:node.id});fn=own(raw,'run');
iv=nv(own(raw,'implVersion'),node.implVersion);sv=nv(own(raw,'schemaVersion'),node.schemaVersion);
if((own(raw,'blockId')!==undefined&&own(raw,'blockId')!==node.blockId)
||(own(raw,'kind')!==undefined&&own(raw,'kind')!==node.kind))return fail('executor-mismatch',{id:node.id});
if(!iv||!sv)return fail('executor-shape',{id:node.id});}
if(typeof fn!=='function')return fail('executor-shape',{id:node.id});let source;
try{source=Function.prototype.toString.call(fn);}catch{return fail('executor-shape',{id:node.id});}
if(source.length>200000)return fail('executor-shape',{id:node.id});return{ok:true,fn,scope:F({moduleId:MID,moduleVersion:MV,
blockId:node.blockId,implVersion:iv,schemaVersion:sv,kind:node.kind,logicHash:lh(source).hash})};}
export function runLite(rg,ex,ri,rk={}){
const graph=go(rg),inputs=snap(ri??{}),cache=snap(rk??{});if(!graph||!ip(inputs)||!ip(cache))return fail('incremental-shape');
if(O.keys(cache).length>L.maxCacheEntries)return fail('budget-exceeded');const outputs={},nextCache={},computed=[],reused=[];
const byId=new Map(graph.nodes.map(n=>[n.id,n]));for(const id of graph.order){
const node=byId.get(id),r=resolve(ex,node);if(!r.ok)return r;const deps={};for(const d of node.deps)deps[d]=outputs[d];
const inputHash=lh({scope:r.scope,input:inputs[id]??null,deps}).hash,hit=cache[id];if(node.kind==='pure'&&ip(hit)&&hit.inputHash===inputHash
&&lh(hit.scope).hash===lh(r.scope).hash
&&lh(hit.output).hash===hit.outputHash){
outputs[id]=hit.output;nextCache[id]=hit;reused.push(id);continue;}
let output;try{output=r.fn(F({input:inputs[id]??null,deps:F(deps),
meta:F({nodeId:id,...r.scope})}));}
catch{return fail('executor-threw',{id});}
const clean=snap(output);if(clean===null&&output!==null)return fail('output-shape',{id});outputs[id]=clean;
nextCache[id]={scope:r.scope,inputHash,outputHash:lh(clean).hash,output:clean};computed.push(id);}
return{ok:true,outputs,cache:nextCache,computed,reused,waves:graph.waves};}
export function planLiteBudget(raw){
const s=snap(raw);if(!ip(s))return fail('budget-shape');const nodes=s.nodes??0,edges=s.edges??0,ce=s.cacheEntries??0;
if(![nodes,edges,ce].every(n=>Number.isSafeInteger(n)&&n>=0))return fail('budget-shape');const estBytes=nodes*96+edges*32+ce*128;
const within=nodes<=L.maxNodes&&edges<=L.maxEdges
&&ce<=L.maxCacheEntries;return{ok:true,tier:within?'lite':'full',estBytes,limits:L,
sizeBudgetBytes:DARK_MUSE_LITE.sizeBudgetBytes};}
export{lh as liteHash};
