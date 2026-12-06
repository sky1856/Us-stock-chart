import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {makeCompetitionHandler} from '../../supabase/functions/ckq-competition-round/handler.mjs';
const scannerBytes=await readFile(new URL('../../scripts/data.js',import.meta.url));
const expectedScannerSha256=createHash('sha256').update(scannerBytes).digest('hex');
const config={competitionId:'http-check-test-only',from:'2026-10-01',to:'2026-12-04',symbols:['AAPL','MSFT'],
 participants:[{id:'test-ai',alias:'가상 검증',strategy:'trend-v1'}],initialUsd:10000,feeBps:3,slippageBps:5,publicBoardApproved:true};
const owner={is_anonymous:false,app_metadata:{ckq_game_competition_admin:true}};
const http=(action,auth)=>new Request('https://example.test/ckq-competition-round',{method:'POST',
 headers:{authorization:auth??'Bearer a.b.c',origin:'https://sky1856.github.io'},body:JSON.stringify(action)});
test('only dedicated admin can preview or publish a pinned run; archive comes first',async()=>{
 const events=[];
 let who={is_anonymous:false,app_metadata:{ckq_strategy_research_admin:true},user_metadata:{ckq_game_competition_admin:true}};
 const h=makeCompetitionHandler({enabled:true,verifyUser:async()=>who,
  loadPinnedRound:async()=>({scannerBytes,expectedScannerSha256,config,trustedEngineSha256:'a'.repeat(64)}),
  archive:async(_,csv)=>{assert.match(csv,/가상 검증/);events.push('archive');},
  appendBatch:async b=>{events.push('append');return {inserted:b.p_rows.length};}});
 assert.equal((await h(http({action:'preview'},''))).status,401);
 assert.equal((await h(http({action:'preview'}))).status,403);assert.equal(events.length,0);
 who=owner;
 assert.equal((await h(http({action:'preview',price:100}))).status,400);
 const p=await (await h(http({action:'preview'}))).json();
 assert.equal(p.status,'preview');assert.ok(p.fill_count>0);assert.equal(events.length,0);
 const payload={action:'publish',run_id:p.run_id,manifest_sha256:p.manifest_sha256};
 assert.equal((await h(http({...payload,manifest_sha256:'b'.repeat(64)}))).status,409);assert.equal(events.length,0);
 const good=await (await h(http(payload))).json();
 assert.equal(good.inserted,p.fill_count);assert.deepEqual(events,['archive','append']);
});
