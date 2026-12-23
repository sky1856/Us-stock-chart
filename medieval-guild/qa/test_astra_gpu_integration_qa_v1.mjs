import assert from 'node:assert/strict';
import {FIXTURES,gitBlobSHA,classify} from './astra_gpu_integration_qa_v1.mjs';
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++;};
eq(gitBlobSHA(Buffer.alloc(0)),'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
eq(FIXTURES.length,4);
for(const f of FIXTURES){
 const pass='PASS '+f.checks+' '+(f.pr===582?'WebGL ':'')+'checks; '+f.version+' (OpenGL ES)';
 const result=(body,status=0)=>({stdout:'<!DOCTYPE html><html><head></head><body>'+body+'</body></html>',status});
 eq(classify(result(pass),f).status,'PASS');
 eq(classify(result(pass,1),f).status,'ERROR');
 eq(classify({...result(pass),error:{code:'ETIMEDOUT'}},f).status,'ERROR');
 eq(classify({...result(pass),signal:'SIGTERM'},f).status,'ERROR');
 eq(classify(result(pass.replace('PASS','FAIL')),f).status,'FAIL');
 eq(classify(result(pass.replace(String(f.checks),String(f.checks-1))),f).status,'FAIL');
 eq(classify(result(pass.replace(f.version,'WebGL 9.0')),f).status,'FAIL');
 eq(classify(result('<script>const s="'+pass+'";</script>'),f).status,'FAIL');
 eq(classify(result(pass+'</body><body>'+pass),f).status,'FAIL');
 eq(classify({status:0,stdout:pass},f).status,'FAIL');
}
console.log('PASS '+checks+' runner self-checks (no browser)');
