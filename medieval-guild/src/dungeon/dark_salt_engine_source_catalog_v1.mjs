// Read-only source catalog. Declaration/import hints are not runtime wiring evidence.
export const MODULE_ID='dark_salt_engine_source_catalog_v1';
export const MODULE_VERSION='1.0.0';
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{1,63}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const ver=x=>typeof x==='string'&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(x)&&x.length<=32;
const own=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value'))throw Error('field:'+k);return d.value;};
const pathOk=p=>typeof p==='string'&&p.length<=512&&/^medieval-guild\/src\/[a-zA-Z0-9_./-]+\.(?:m?js)$/.test(p)&&!p.split('/').some(x=>!x||x==='.'||x==='..');
function literal(s,name){
 const re=new RegExp("^export\\s+const\\s+"+name+"\\s*=\\s*(['\"])([^'\"\\r\\n]+)\\1\\s*;","gm");
 const a=[...s.matchAll(re)];return a.length===1?a[0][2]:null;
}
function relative(path,spec){
 if(!spec.startsWith('./')&&!spec.startsWith('../'))return null;
 const parts=path.split('/');parts.pop();
 for(const p of spec.split('/')){if(p==='.'||!p)continue;if(p==='..')parts.pop();else parts.push(p);}
 const target=parts.join('/');return pathOk(target)?target:null;
}
export function auditSourceCatalog({build,records,coverage='provided-subset'}={}){
 if(!sha(build)||!Array.isArray(records)||records.length>10000||!['provided-subset','git-src-tree'].includes(coverage))throw Error('catalog input');
 const files=new Map(),importers=new Map(),rows=[];let bytes=0;
 for(let i=0;i<records.length;i++){
  const r=own(records,String(i)),path=own(r,'path'),blob=own(r,'blob'),source=own(r,'source');
  if(!pathOk(path)||!sha(blob)||typeof source!=='string'||source.length>4*1024*1024||files.has(path))throw Error('source record');
  bytes+=source.length;if(bytes>64*1024*1024)throw Error('catalog size');files.set(path,{path,blob,source});
 }
 for(const {path,source} of files.values()){
  // Deliberately narrow source hints, not a JS parser; no evaluation/import.
  const specs=[...source.matchAll(/^\s*import\s+(?:[^'";]*?\s+from\s+)?['"]([^'"\r\n]+)['"]\s*;?/gm)];
  for(const m of specs){const to=relative(path,m[1]);if(!to)continue;if(!importers.has(to))importers.set(to,new Set());importers.get(to).add(path);}
 }
 for(const {path,blob,source} of files.values()){
  const stem=path.split('/').pop().replace(/\.(?:m?js)$/,'');
  const moduleId=literal(source,'MODULE_ID'),moduleVersion=literal(source,'MODULE_VERSION');
  const block=/^export\s+const\s+BLOCK_META\s*=/m.test(source);
  if(!block&&!moduleId&&!/^(?:astra_|darkchoco_|darkmuse_|dark_salt_|gemini_)/.test(stem))continue;
  const named=block&&id(moduleId)&&ver(moduleVersion);
  const links=Object.freeze([...(importers.get(path)||[])].sort());
  rows.push({path,blob,id:named?moduleId:null,version:named?moduleVersion:null,
   identity:named?'standard-declaration':'metadata-review-required',blockMetaDeclared:block,
   importHints:links,hostStatus:'unverified',dependencyStatus:'unverified',approvalStatus:'unapproved',activation:'hold'});
 }
 const count=new Map();for(const r of rows)if(r.id)count.set(r.id,(count.get(r.id)||0)+1);
 for(const r of rows)if(r.id&&count.get(r.id)>1)r.identity='duplicate-id';
 rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const frozen=Object.freeze(rows.map(Object.freeze));
 return Object.freeze({schema:'darksalt.source-catalog.v1',build,coverage,sourceFiles:files.size,rows:frozen,
  summary:Object.freeze({candidates:rows.length,standard:rows.filter(r=>r.identity==='standard-declaration').length,review:rows.filter(r=>r.identity==='metadata-review-required').length,duplicate:rows.filter(r=>r.identity==='duplicate-id').length}),
  attested:false,authorized:false,productionApplied:false});
}
