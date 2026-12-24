import {planIntegrationWaves} from '../src/dungeon/dark_salt_parallel_plan_v1.mjs';
export function runQA(){
 const build='1'.repeat(40),id='pilot_manifest';
 const m=(id,dependsOn=[],conflicts=[],extra={})=>({id,version:'1.0.0',dependsOn,conflicts,approved:true,defaultOff:false,requiresDevice:false,...extra});
 const manifest=modules=>({build,id,modules});
 const plan=(modules,states={})=>({build,manifestId:id,scope:'isolated',authorized:false,productionApplied:false,rows:modules.map(x=>({id:x.id,version:x.version,status:states[x.id]??'candidate'}))});
 const part=(id,domain,locks)=>({id,domain,locks});
 let n=0;const check=(name,v)=>{if(!v)throw Error(name);n++};
 const modules=[m('child',['base']),m('base'),m('peer')],p=plan(modules),mf=manifest(modules);
 const parts=[part('base','domain_a',['lock_a']),part('peer','domain_b',['lock_b']),part('child','domain_c',['lock_c'])];
 let r=planIntegrationWaves(mf,p,parts);
 check('parallel independent',r.waves[0].ids.join(',')==='base,peer'&&r.waves[0].mode==='parallel-candidate');
 check('dependency next wave',r.waves[1].ids[0]==='child');
 check('not executable',!r.authorized&&!r.hostIsolationVerified&&r.requiresReplanOnFailure&&r.execution==='advisory-only');
 check('serial default',planIntegrationWaves(mf,p).waves.every(w=>w.ids.length===1));
 check('width limit',planIntegrationWaves(mf,p,parts,1).waves.length===3);
 check('same lock serial',planIntegrationWaves(mf,p,[parts[0],part('peer','domain_b',['lock_a']),parts[2]]).waves[0].ids.length===1);
 check('same domain serial',planIntegrationWaves(mf,p,[parts[0],part('peer','domain_a',['lock_b']),parts[2]]).waves[0].ids.length===1);
 check('missing partition serial',planIntegrationWaves(mf,p,[parts[1]]).waves[0].ids.length===1);
 r=planIntegrationWaves(mf,plan(modules,{base:'already-applied'}),parts);check('installed dependency',r.waves[0].ids.join(',')==='child,peer');
 r=planIntegrationWaves(mf,plan(modules,{base:'hold',child:'hold',peer:'not-requested'}),parts);check('hold excluded',r.waves.length===0);
 const bads=[
 ['cycle',[m('base',['peer']),m('peer',['base'])],{}],
 ['missing',[m('base',['missing'])],{}],
 ['conflict',[m('base',[],['peer']),m('peer')],{}],
 ['held parent',modules,{base:'hold'}],
 ['installed child',modules,{child:'already-applied'}],
 ['default off',[m('base',[],[],{defaultOff:true})],{}],
 ['unapproved',[m('base',[],[],{approved:false})],{}],
 ['device',[m('base',[],[],{requiresDevice:true})],{}]];
 for(const [name,ms,st] of bads){let bad=false;try{planIntegrationWaves(manifest(ms),plan(ms,st))}catch{bad=true}check(name,bad);}
 for(const [name,pp,ps] of [['wrong build',{...p,build:'2'.repeat(40)},parts],['missing row',{...p,rows:p.rows.slice(1)},parts],['duplicate partition',p,[parts[0],parts[0]]],['wrong version',{...p,rows:p.rows.map(x=>({...x,version:'2.0.0'}))},parts]]){let bad=false;try{planIntegrationWaves(mf,pp,ps)}catch{bad=true}check(name,bad);}
 // Dense acyclic graph, deterministic order and every dependency earlier.
 for(let seed=0;seed<80;seed++){
  const ms=Array.from({length:24},(_,i)=>m('node_'+i,Array.from({length:i},(_,j)=>j).filter(j=>(i*17+j*13+seed)%11===0).map(j=>'node_'+j)));
  const ps=ms.map((x,i)=>part(x.id,'domain_'+i,['lock_'+(i%5)]));
  const a=planIntegrationWaves(manifest(ms),plan(ms),ps,4),b=planIntegrationWaves(manifest([...ms].reverse()),plan([...ms].reverse()),ps,4);
  check('determinism '+seed,JSON.stringify(a.waves)===JSON.stringify(b.waves));
  const seen=new Set();for(const w of a.waves){const locks=new Set();for(const k of w.ids){const x=ms.find(x=>x.id===k);check('dependencies '+seed,x.dependsOn.every(d=>seen.has(d)));const lock=ps.find(x=>x.id===k).locks[0];check('lock separation '+seed,!locks.has(lock));locks.add(lock);}for(const k of w.ids)seen.add(k);}
  check('coverage '+seed,seen.size===24);
 }
 return n;
}
console.log('Dark Salt parallel plan QA: '+runQA()+' PASS');
