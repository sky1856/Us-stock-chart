import assert from 'node:assert/strict';
import {test} from 'node:test';
import {endpoint,requestResearch} from './run-admin-research.mjs';
const fake=role=>'header.'+Buffer.from(JSON.stringify({role})).toString('base64url')+'.signature';
const valid={session:fake('authenticated'),apiKey:'sb_publishable_test',requestId:'00000000-0000-4000-8000-000000000001',months:3,crew:['crew-2'],confirm:'연구 시뮬 실행'};
const runId='a'.repeat(64);
test('explicit administrator action targets one fixed research endpoint, retaining retry ID',async()=>{
  let calls=0;
  const stub=async(url,opts)=>{
    assert.equal(url,endpoint);assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,'Bearer '+valid.session);
    assert.deepEqual(JSON.parse(opts.body),{request_id:valid.requestId,months:3,crew:['crew-2']});
    return Response.json({status:++calls===1?'saved':'unchanged',run_id:runId,private:'must never echo'});
  };
  assert.deepEqual(await requestResearch(valid,stub),{track:'별도 전략 연구 시뮬',status:'saved',runId});
  assert.equal((await requestResearch(valid,stub)).status,'unchanged');
  assert.equal(calls,2);
});
test('no request without explicit scope, valid participant IDs, or operator session',async()=>{
  let calls=0;const stub=()=>{calls++;};
  await assert.rejects(()=>requestResearch({...valid,confirm:'시뮬레이션 반영'},stub),/explicit_research_confirmation/);
  await assert.rejects(()=>requestResearch({...valid,crew:['crew-1','crew-1']},stub),/invalid_research_request/);
  await assert.rejects(()=>requestResearch({...valid,session:null},stub),/research_session_required/);
  await assert.rejects(()=>requestResearch({...valid,apiKey:fake('service_role')},stub),/research_session_required/);
  assert.equal(calls,0);
});
test('never print a failed server payload or claim ambiguous receipt succeeded',async()=>{
  await assert.rejects(()=>requestResearch(valid,async()=>new Response('secret error',{status:403})),/^Error: research_admin_authorization_required$/);
  await assert.rejects(()=>requestResearch(valid,async()=>new Response('secret error',{status:409})),/^Error: research_request_conflict$/);
  await assert.rejects(()=>requestResearch(valid,async()=>Response.json({status:'saved',run_id:'unexpected'})),/invalid_research_receipt/);
  await assert.rejects(()=>requestResearch(valid,async()=>{throw Error('secret error')}),/^Error: research_request_unconfirmed_reuse_request_id$/);
});
