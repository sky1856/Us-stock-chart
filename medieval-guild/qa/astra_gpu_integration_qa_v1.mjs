// QA-only runner. No production imports, no device or release attestation.
import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export const FIXTURES=Object.freeze([
 ['ao_webgl',582,'a45187f27db84d4fc06c2eb28980e2fbbffdea87',63,'WebGL 2.0','a7746685952e9f8f12e7294f146340cf4eba054b','5dd19c6726db68c3a94f2b18c41c4c7b95194bc0',[]],
 ['periodic_material_webgl',583,'e8f62eb17e886905dd192d4388eee3425e3daa32',218,'WebGL 2.0','8738ece340c43745ddd65d769ffa8586c7c736cc','037d44f6c56279e19a9b78c3b1419308eab58d5e',[['astra_periodic_material_v1.mjs','68aa215911b1be506c0d92e0eb2275365d2848ab']]],
 ['ssr_webgl',584,'14f1af70ee3d19964960626f6ce191e66af91118',29,'WebGL 2.0','afc9faec4c4d97a72c553a3cc67f07971133c591','7fe4d96d8e692a10e958926b7f37ff7326ca615a',[]],
 ['volume_webgl',585,'075d6df8c0d9557d82c41ca5e1c6dab8566767f9',125,'WebGL 2.0','961237789c4bc95a749c6284a56901addb691451','82a7205cb7b05a32b3deb7d03cc9888ac85bbe3f',[['astra_volumetric_segment_v1.mjs','9df257761285b044b5bd0faf573dc26f797ece8f']]]
].map(([name,pr,head,checks,version,source,qa,deps])=>Object.freeze({name,pr,head,checks,version,files:Object.freeze([
 ['medieval-guild/src/dungeon/astra_'+name+'_v1.mjs',source],
 ['medieval-guild/qa/test_astra_'+name+'_v1.mjs',qa],
 ...deps.map(([file,hash])=>['medieval-guild/src/dungeon/'+file,hash])
].map(Object.freeze))})));
export function gitBlobSHA(bytes){return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');}
export function processFailure(result,stage){
 if(result.error)return {status:'ERROR',stage,reason:result.error.code==='ETIMEDOUT'?'timeout':'spawn-error',code:result.error.code||null};
 if(result.signal)return {status:'ERROR',stage,reason:'signal',signal:result.signal};
 if(result.status!==0)return {status:'ERROR',stage,reason:'exit',exitCode:result.status};
 return null;
}
// Only the exact serialized DOM grammar produced by our trusted fixtures is
// accepted. No comments, script tags, additional nodes or substring matching.
export function classify(result,fixture,marker){
 const failure=processFailure(result,'browser');if(failure)return failure;
 if(typeof marker!=='string'||!/^[a-f0-9]{32}$/.test(marker))return {status:'FAIL',reason:'missing-marker'};
 const html=String(result.stdout||'').trim();
 const doc=/^(?:<!DOCTYPE html>\s*)?<html><head><\/head><body data-astra-fixture="([a-f0-9]{32})">([^<>]*)<\/body><\/html>$/i.exec(html);
 if(!doc||doc[1]!==marker)return {status:'FAIL',reason:'invalid-document-or-marker'};
 const match=/^PASS (\d+) (?:WebGL )?checks; (WebGL [12]\.0)(?:\s+\([^<>]*\))?$/.exec(doc[2].trim());
 if(!match||Number(match[1])!==fixture.checks||match[2]!==fixture.version)return {status:'FAIL',reason:'missing-exact-pass',body:doc[2].slice(0,300)};
 return {status:'PASS',checks:Number(match[1]),version:match[2]};
}
export function appendFixtureMarker(html,url,marker){
 if(typeof html!=='string'||typeof url!=='string'||typeof marker!=='string'||!/^[a-f0-9]{32}$/.test(marker)||!/<\/script>\s*$/.test(html))throw Error('invalid generated fixture');
 // Both values are trusted runner data, not browser output. Escape '<' for script context.
 const literal=x=>JSON.stringify(x).replace(/</g,'\\u003c');
 return html+'\n<script>(function(){var s=document.currentScript;s.remove();if(document.URL==='+literal(url)+'&&document.body&&document.body.childNodes.length===1&&document.body.firstChild.nodeType===3){document.body.setAttribute("data-astra-fixture",'+literal(marker)+');}})();</script>';
}
export function runAll({repo,browser,timeoutMs=60000}){
 if(typeof repo!=='string'||!repo||typeof browser!=='string'||!browser||!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>180000)throw Error('configuration');
 const results=[];
 for(const fixture of FIXTURES){
  const dir=mkdtempSync(join(tmpdir(),'astra-gpu-'));let row={pr:fixture.pr,head:fixture.head,status:'ERROR',reason:'not-run'};
  try{
   for(const [file,hash] of fixture.files){
    const read=spawnSync('git',['-C',repo,'show',fixture.head+':'+file],{timeout:timeoutMs,maxBuffer:4*1024*1024});
    const readFailure=processFailure(read,'git');if(readFailure){row={...row,...readFailure,file};break;}
    if(gitBlobSHA(read.stdout)!==hash)throw Error('blob-mismatch '+file);
    const target=join(dir,file);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,read.stdout);
   }
   if(row.stage==='git')throw Error('stage failure');
   const html=join(dir,'fixture.html');
   const qa=join(dir,fixture.files[1][0]);
   const gen=spawnSync(process.execPath,[qa,html],{timeout:timeoutMs,maxBuffer:4*1024*1024});
   const genFailure=processFailure(gen,'generator');if(genFailure){row={...row,...genFailure,stderr:String(gen.stderr||'').slice(-1000)};throw Error('stage failure');}
   const marker=randomBytes(16).toString('hex'),url=pathToFileURL(html).href;
   writeFileSync(html,appendFixtureMarker(readFileSync(html,'utf8'),url,marker));
   const output=spawnSync(browser,['--headless','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir='+join(dir,'profile'),'--dump-dom',url],{encoding:'utf8',timeout:timeoutMs,maxBuffer:4*1024*1024});
   row={pr:fixture.pr,head:fixture.head,...classify(output,fixture,marker),stderr:String(output.stderr||'').slice(-1000)};
  }catch(e){if(!row.stage)row.reason=String(e.message||e);}
  finally{try{rmSync(dir,{recursive:true,force:true});}catch(e){row={...row,status:'ERROR',reason:'cleanup failed: '+e.message};}}
  results.push(row);
 }
 return {scope:'pinned raw WebGL fixtures / requested SwiftShader; no production wiring or physical GPU attestation',node:process.version,results,ok:results.every(r=>r.status==='PASS')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const result=runAll({repo:process.argv[2],browser:process.argv[3]});console.log(JSON.stringify(result,null,2));process.exitCode=result.ok?0:1;}
 catch(e){console.error(String(e.message||e));process.exitCode=1;}
}
