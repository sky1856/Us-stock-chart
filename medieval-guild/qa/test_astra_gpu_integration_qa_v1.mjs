import assert from 'node:assert/strict';
import {FIXTURES,gitBlobSHA,classify,processFailure,appendFixtureMarker} from './astra_gpu_integration_qa_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
const marker='0123456789abcdef0123456789abcdef';
eq(gitBlobSHA(Buffer.alloc(0)),'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
eq(FIXTURES.length,4);
for(const f of FIXTURES){
 const pass='PASS '+f.checks+' '+(f.pr===582?'WebGL ':'')+'checks; '+f.version+' (OpenGL ES)';
 const result=(body,status=0)=>({stdout:'<!DOCTYPE html><html><head></head><body data-astra-fixture="'+marker+'">'+body+'</body></html>',status});
 const run=r=>classify(r,f,marker).status;
 eq(run(result(pass)),'PASS');
 eq(run(result(pass,1)),'ERROR');
 eq(run({...result(pass),error:{code:'ETIMEDOUT'}}),'ERROR');
 eq(run({...result(pass),signal:'SIGTERM'}),'ERROR');
 eq(run(result(pass.replace('PASS','FAIL'))),'FAIL');
 eq(run(result(pass.replace(String(f.checks),String(f.checks-1)))),'FAIL');
 eq(run(result(pass.replace(f.version,'WebGL 9.0'))),'FAIL');
 eq(run(result('<script>const s="'+pass+'";</script>')),'FAIL');
 eq(run(result(pass+'</body><body>'+pass)),'FAIL');
 eq(run({status:0,stdout:pass}),'FAIL');
 eq(run({status:0,stdout:'<!-- '+result(pass).stdout+' -->'}),'FAIL');
 eq(run({status:0,stdout:'<script>var a='+JSON.stringify(result(pass).stdout)+';</script>'}),'FAIL');
 eq(run({...result(pass),stdout:result(pass).stdout.replace(marker,'f'.repeat(32))}),'FAIL');
 eq(run({...result(pass),stdout:result(pass).stdout.replace('<head>','<head><!-- fake -->')}),'FAIL');
 eq(run({...result(pass),stdout:result(pass).stdout.replace(' data-astra-fixture="'+marker+'"','')}),'FAIL');
 eq(classify(result(pass),f).status,'FAIL');
}
for(const stage of ['git','generator','browser']){
 eq(processFailure({error:{code:'ETIMEDOUT'},status:null},stage).reason,'timeout');
 eq(processFailure({error:{code:'ENOENT'},status:null},stage).code,'ENOENT');
 eq(processFailure({signal:'SIGTERM',status:null},stage).signal,'SIGTERM');
 eq(processFailure({status:3},stage).exitCode,3);
 eq(processFailure({status:3},stage).stage,stage);
 eq(processFailure({status:0},stage),null);
}
const html=appendFixtureMarker('<body><script>0</script>','file:///tmp/fixture.html',marker);
eq(html.includes('document.URL==="file:///tmp/fixture.html"'),true);
eq(html.includes('data-astra-fixture'),true);
eq(html.includes(marker),true);
assert.throws(()=>appendFixtureMarker('<body>fake','file:///tmp/f',marker));checks++;
console.log('PASS '+checks+' runner self-checks (no browser)');
