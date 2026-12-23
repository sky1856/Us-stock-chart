// Selected integration regression suite, not a full game certification.
export const SUITES=Object.freeze([
 {id:'bottleneck',head:'362ac2d61259485a239e30bc3ecabbcac00c722b',path:'medieval-guild/qa/astra_bottleneck_integration_qa_v1.mjs',blob:'fbc8ba5fa20d67f300741e63e50c28bcd2495cb3',expected:7300},
 {id:'resource-gpu-worker',head:'8874e3adcc2370391e94909de6b29d485c468ba6',path:'medieval-guild/qa/astra_resource_gpu_worker_rehearsal_v1.mjs',blob:'3566ec4ce4739c9aa4d0b1526b2ec5b1851ef1f4',expected:2500},
 {id:'session-recovery',head:'1b6b60f586e495953a904df03dd779bb675d7f04',path:'medieval-guild/qa/astra_session_recovery_rehearsal_v1.mjs',blob:'0bd37f31e321bd53873d144edfd732993d8dc92e',expected:127700}
].map(Object.freeze));
export const STREAM=Object.freeze({head:'6ff76bcb421a6fb0ba60c38af881704c2b4cfb44',path:'medieval-guild/src/dungeon/astra_stream_coordination_v1.mjs',blob:'0814c575e29b844a8be49901707db00c71d50cb9',name:'createStreamCoordinator'});
export async function runRegression(fetchVerified){
 const read=async p=>{const a=await fetchVerified(p);if(a.sha!==p.blob||typeof a.content!=='string')throw Error('blob mismatch '+p.path);return a.content.replace(/^export /gm,'');};
 const rows=[];
 for(const s of SUITES){
  const {PINS,rehearse}=new Function(await read(s)+'\nreturn {PINS,rehearse}')();
  const apis=[];for(const p of PINS)apis.push(new Function(await read(p)+'\nreturn '+p.name)());
  const count=await rehearse(...apis);if(count!==s.expected)throw Error('assertion count mismatch '+s.id);rows.push(Object.freeze({id:s.id,count}));
 }
 const create=new Function(await read(STREAM)+'\nreturn createStreamCoordinator')();
 let count=0;const eq=(a,b)=>{if(!Object.is(a,b))throw Error('stream mismatch');count++;};
 for(let i=0;i<100;i++){
  let resolve;const c=create({concurrency:1,load:()=>new Promise(r=>resolve=r),dispose:()=>false});
  const p=c.request('old').catch(()=>null);await Promise.resolve();eq(c.cancel('old'),true);eq(await p,null);resolve({});for(let j=0;j<20;j++)await Promise.resolve();eq(c.diagnostics().disposalFailures,1);eq(c.snapshot().pending,0);c.close();
 }
 rows.push(Object.freeze({id:'stream',count}));return Object.freeze({rows:Object.freeze(rows),total:rows.reduce((a,b)=>a+b.count,0)});
}
