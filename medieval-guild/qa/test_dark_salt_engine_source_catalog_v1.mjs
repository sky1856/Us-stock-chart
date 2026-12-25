import {auditSourceCatalog} from '../src/dungeon/dark_salt_engine_source_catalog_v1.mjs';
export function runQA(){
 const build='1'.repeat(40),blob='2'.repeat(40),base='medieval-guild/src/dungeon/';
 const row=(name,source)=>({path:base+name,blob,source});
 const standard=(id='astra_base',version='1.0.0')=>"export const MODULE_ID='"+id+"';\nexport const MODULE_VERSION='"+version+"';\nexport const BLOCK_META=Object.freeze({id:MODULE_ID,version:MODULE_VERSION});";
 let n=0;const check=(k,v)=>{if(!v)throw Error(k);n++};
 const r=auditSourceCatalog({build,records:[row('astra_base.js',standard()),row('astra_legacy.mjs','export function create(){throw Error("not executed")}'),row('host.js',"import { create } from './astra_base.js';"),row('plain.js','const a=1;')]});
 check('selected candidates',r.sourceFiles===4&&r.rows.length===2);
 check('standard metadata',r.rows[0].id==='astra_base'&&r.rows[0].version==='1.0.0');
 check('static import hint',r.rows[0].importHints[0]===base+'host.js');
 check('host status remains unverified',r.rows.every(x=>x.hostStatus==='unverified'));
 check('legacy needs review',r.rows[1].identity==='metadata-review-required'&&r.rows[1].version===null);
 check('no automatic approval',r.rows.every(x=>x.activation==='hold'&&x.approvalStatus==='unapproved')&&!r.authorized&&!r.productionApplied);
 check('subset explicit',r.coverage==='provided-subset');
 const dup=auditSourceCatalog({build,records:[row('astra_a.js',standard()),row('astra_b.js',standard())]});
 check('duplicate id not registered',dup.summary.duplicate===2&&dup.summary.standard===0);
 const badVer=auditSourceCatalog({build,records:[row('astra_bad.js',standard('astra_bad','1'))]});
 check('invalid version hold',badVer.summary.review===1);
 const ambiguous=auditSourceCatalog({build,records:[row('astra_a.js',standard()+'\n'+standard())]});
 check('ambiguous metadata hold',ambiguous.summary.review===1);
 const dyn=auditSourceCatalog({build,records:[row('astra_base.js',standard()),row('host.js',"const x=import('./astra_base.js');")]});
 check('dynamic import not static proof',dyn.rows[0].importHints.length===0);
 for(const [k,records] of [['duplicate path',[row('astra_a.js',standard()),row('astra_a.js',standard())]],['traversal',[row('../astra_a.js',standard())]],['wrong blob',[{...row('astra_a.js',standard()),blob:'bad'}]],['accessor',[{get path(){throw Error('accessor')},blob,source:standard()}]]]){
  let rejected=false;try{auditSourceCatalog({build,records})}catch{rejected=true}check(k,rejected);
 }
 check('frozen result',Object.isFrozen(r.rows)&&Object.isFrozen(r.rows[0])&&Object.isFrozen(r.rows[0].importHints));
 return n;
}
console.log('Dark Salt source catalog QA: '+runQA()+' PASS');
