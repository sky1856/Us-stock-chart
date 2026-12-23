// QA-only runner. No production imports, no device or release attestation.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export const FIXTURES=Object.freeze([
 ['ao_webgl',582,'0ab41cf68246aa32532e3a8ec68ad628dec0d7ed',18,'WebGL 1.0','ff10d6f684dc088e035915138544ca3acd520550','654a20be0a6815ef1338d01fb974612cd824287b',[]],
 ['periodic_material_webgl',583,'ae4716c8799369b3f556a933cfe6af1cef5b390e',170,'WebGL 2.0','b07f8bebcfd514e099740f36ade7b1a2fd779f21','e9498ee33600afcdc15cde792948eb2713be65d9',[['astra_periodic_material_v1.mjs','68aa215911b1be506c0d92e0eb2275365d2848ab']]],
 ['ssr_webgl',584,'497fd87a350a6f678b80bccb3d5bc19a1eaac0d2',13,'WebGL 2.0','261fae09e1ad588db765135a7c723e5e6ea736c4','9f38ee3fedd1561bf90b24202918a0d3be704920',[]],
 ['volume_webgl',585,'68d9554651f82820a54b052849022cd4f4f76f40',65,'WebGL 2.0','a5a55f794a3efdabe62da2837521413f6b527db2','d1d4befa4ad7c9296c605b117da0cac3650d9f87',[['astra_volumetric_segment_v1.mjs','9df257761285b044b5bd0faf573dc26f797ece8f']]]
].map(([name,pr,head,checks,version,source,qa,deps])=>Object.freeze({name,pr,head,checks,version,files:Object.freeze([
 ['medieval-guild/src/dungeon/astra_'+name+'_v1.mjs',source],
 ['medieval-guild/qa/test_astra_'+name+'_v1.mjs',qa],
 ...deps.map(([file,hash])=>['medieval-guild/src/dungeon/'+file,hash])
].map(Object.freeze))})));
export function gitBlobSHA(bytes){return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');}
export function classify(result,fixture){
 if(result.error)return {status:'ERROR',reason:result.error.code||'spawn-error'};
 if(result.signal||result.status!==0)return {status:'ERROR',reason:result.signal||'exit-'+result.status};
 const bodies=[...String(result.stdout||'').matchAll(/<body(?:\s[^>]*)?>([\s\S]*?)<\/body>/gi)];
 if(bodies.length!==1)return {status:'FAIL',reason:'missing-single-body'};
 const body=bodies[0][1].trim();
 const match=/^PASS (\d+) (?:WebGL )?checks; (WebGL [12]\.0)(?:\s+\([^<>]*\))?$/.exec(body);
 if(!match||Number(match[1])!==fixture.checks||match[2]!==fixture.version)return {status:'FAIL',reason:'missing-exact-pass',body:body.slice(0,300)};
 return {status:'PASS',checks:Number(match[1]),version:match[2]};
}
export function runAll({repo,browser,timeoutMs=60000}){
 if(typeof repo!=='string'||!repo||typeof browser!=='string'||!browser||!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>180000)throw Error('configuration');
 const results=[];
 for(const fixture of FIXTURES){
  const dir=mkdtempSync(join(tmpdir(),'astra-gpu-'));let row={pr:fixture.pr,head:fixture.head,status:'ERROR',reason:'not-run'};
  try{
   for(const [file,hash] of fixture.files){
    const read=spawnSync('git',['-C',repo,'show',fixture.head+':'+file],{timeout:timeoutMs,maxBuffer:4*1024*1024});
    if(read.error||read.status!==0||read.signal)throw Error('git-read '+file);
    if(gitBlobSHA(read.stdout)!==hash)throw Error('blob-mismatch '+file);
    const target=join(dir,file);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,read.stdout);
   }
   const html=join(dir,'fixture.html');
   const qa=join(dir,fixture.files[1][0]);
   const gen=spawnSync(process.execPath,[qa,html],{timeout:timeoutMs,maxBuffer:4*1024*1024});
   if(gen.error||gen.status!==0||gen.signal)throw Error('generator failed');
   const output=spawnSync(browser,['--headless','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(html).href],{encoding:'utf8',timeout:timeoutMs,maxBuffer:4*1024*1024});
   row={pr:fixture.pr,head:fixture.head,...classify(output,fixture),stderr:String(output.stderr||'').slice(-1000)};
  }catch(e){row.reason=String(e.message||e);}
  finally{try{rmSync(dir,{recursive:true,force:true});}catch(e){row={...row,status:'ERROR',reason:'cleanup failed: '+e.message};}}
  results.push(row);
 }
 return {scope:'pinned raw WebGL fixtures / requested SwiftShader; no production wiring or physical GPU attestation',node:process.version,results,ok:results.every(r=>r.status==='PASS')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const result=runAll({repo:process.argv[2],browser:process.argv[3]});console.log(JSON.stringify(result,null,2));process.exitCode=result.ok?0:1;}
 catch(e){console.error(String(e.message||e));process.exitCode=1;}
}
