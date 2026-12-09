import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {makeCompetitionHandler} from '../../supabase/functions/ckq-competition-round/handler.mjs';
// Supabase fetch returns Uint8Array, not a Node Buffer.
const scannerBytes=new Uint8Array(await readFile(new URL('../../scripts/data.js',import.meta.url)));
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
 assert.equal(p.scorecard.kind,'same_run_usd_preview');
 assert.equal(p.scorecard.initial_usd,10000);
 assert.equal(p.scorecard.teams[0].team_name,'가상 검증');
 assert.equal(p.scorecard.teams[0].buys+p.scorecard.teams[0].sells,p.fill_count);
 assert.ok(!JSON.stringify(p.scorecard).includes('test-ai'));
 const payload={action:'publish',run_id:p.run_id,manifest_sha256:p.manifest_sha256};
 assert.equal((await h(http({...payload,manifest_sha256:'b'.repeat(64)}))).status,409);assert.equal(events.length,0);
 const good=await (await h(http(payload))).json();
 assert.equal(good.inserted,p.fill_count);assert.deepEqual(events,['archive','append']);
});

test('new six strategy cohort only publishes its own confirmed manifest',async()=>{
 const {release,crewRound,crewEngineSha256}=await import('../../supabase/functions/ckq-competition-round/release-config.ts');
 let count=0;
 const handler=makeCompetitionHandler({enabled:true,includeContext:true,verifyUser:async()=>owner,
  loadPinnedRound:async r=>({scannerBytes,expectedScannerSha256,config:r==='chart_crew'?crewRound:release.round,
   trustedEngineSha256:r==='chart_crew'?crewEngineSha256:release.engineSha256}),
  archive:async(x,csv)=>{assert.equal(x.fillCount,255);assert.match(csv,/VCP 압축 돌파가/);},
  appendBatch:async b=>{
   assert.equal(b.p_rows.length,255);
   assert.equal(new Set(b.p_rows.map(r=>r.actor_code)).size,6);
   assert.ok(b.p_rows.every(r=>r.role==='ai_crew'&&/^(short_|legend_)/.test(r.strategy_category)));
   return {inserted:count++?0:255};
  }});
 assert.equal((await handler(http({action:'preview',round:'user_supplied'}))).status,400);
 const p=await (await handler(http({action:'preview',round:'chart_crew'}))).json();
 assert.equal(p.fill_count,255);assert.equal(count,0);
 assert.equal(p.scorecard.teams.length,6);
 assert.equal(p.scorecard.teams.reduce((total,t)=>total+t.buys+t.sells,0),255);
 const req={action:'publish',run_id:p.run_id,manifest_sha256:p.manifest_sha256};
 assert.equal((await handler(http(req))).status,409);assert.equal(count,0);
 assert.equal((await (await handler(http({...req,round:'chart_crew'}))).json()).inserted,255);
 assert.equal((await (await handler(http({...req,round:'chart_crew'}))).json()).inserted,0);
});
