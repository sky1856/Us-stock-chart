import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {makeCompetitionHandler} from '../../supabase/functions/ckq-competition-round/handler.mjs';
import {release,crewRound,crewLongRounds,crewEngineSha256,crewLongEngineSha256} from '../../supabase/functions/ckq-competition-round/release-config.ts';
test('independent 1/2/3/5-year scopes, verified matches, net returns and publication authorization',{skip:!process.env.CKQ_PINNED_SCANNER},async()=>{
const scannerBytes=readFileSync(process.env.CKQ_PINNED_SCANNER);
const expectedScannerSha256=release.scannerSha256;
const db=new PGlite();
try{
 const q=async(sql,args)=>(await db.query(sql,args)).rows[0]?.v;
 for(const f of ['ledger-fixture.sql','stage_board_append.sql'])await db.exec(readFileSync(new URL(f,import.meta.url),'utf8'));
 for(const fn of ['20261206013000_ckq_public_strategy_context.sql','20261206013200_ckq_public_room_pages.sql','20261206043500_ckq_crew_board_categories.sql','20261206052000_ckq_board_verified_entry_legs.sql','20261206063200_ckq_board_sell_return.sql','20261206063400_ckq_recorded_replay_years.sql'])await db.exec(readFileSync(new URL('../../supabase/migrations/'+fn,import.meta.url),'utf8'));
 let writes=0;
 const modes={chart_crew:crewRound,...crewLongRounds};
 const handler=makeCompetitionHandler({enabled:true,includeContext:true,verifyUser:async()=>({is_anonymous:false,app_metadata:{ckq_game_competition_admin:true}}),
 loadPinnedRound:async r=>({scannerBytes,expectedScannerSha256,config:modes[r],trustedEngineSha256:r==='chart_crew'?crewEngineSha256:crewLongEngineSha256}),
 archive:async()=>{},
 appendBatch:async ({p_run,p_hash,p_rows},round)=>{
  writes++;
  const year=round==='chart_crew'?0:Number(round.at(-2));
  const args=[p_run,p_hash,JSON.stringify(p_rows)];
  return year?await q('select public.ckq_import_verified_ai_historical_fills_years($1,$2,$3::jsonb,$4) v',[...args,year]):
    await q('select public.ckq_import_verified_ai_historical_fills($1,$2,$3::jsonb) v',args);
 }});
 const http=(p)=>handler(new Request('https://example.test',{method:'POST',headers:{authorization:'Bearer a.b.c'},body:JSON.stringify(p)}));
 const specs=[[0,'chart_crew',255,127],[2,'chart_crew_2y',545,272],[3,'chart_crew_3y',839,419],[5,'chart_crew_5y',1391,695]];
 const prev=new Map();
 for(const [year,round,count] of specs){const p=await (await http({action:'preview',round})).json();assert.equal(p.fill_count,count);prev.set(round,p);}
 assert.equal(writes,0);assert.equal((await http({action:'preview',round:'chart_crew_4y'})).status,400);
 const pub=(round,p)=>http({action:'publish',round,run_id:p.run_id,manifest_sha256:p.manifest_sha256});
 assert.equal((await pub('chart_crew_5y',prev.get('chart_crew_2y'))).status,409);
 for(const [year,round,count] of specs){const p=prev.get(round);assert.equal((await (await pub(round,p)).json()).inserted,count);}
 assert.equal((await (await pub('chart_crew_5y',prev.get('chart_crew_5y'))).json()).inserted,0);
 await db.exec('set role anon');
 await assert.rejects(q('select count(*) v from ckq_room_paper_private.replay_durations'),/permission denied/);
 await assert.rejects(q("select public.ckq_import_verified_ai_historical_fills_years(null,null,'[]',5) v"),/permission denied/);
 for(const [year,round,count,sells] of specs){
  const all=[];
  for(let o=0;o<count+60;o+=60)all.push(...await (year?q('select public.ckq_public_room_fills_years($1,60,$2) v',[year,o]):q('select public.ckq_public_room_fills_page(60,$1) v',[o])));
  assert.equal(all.length,count);
  assert.equal(all.filter(r=>r.entry_market_date!=null).length,sells);
  assert.equal(all.filter(r=>r.realized_return!=null).length,sells);
  assert.equal(new Set(all.map(r=>r.simulation_actor)).size,6);
  assert.ok(all.every(r=>r.market_date>=modes[round].from&&r.market_date<=modes[round].to));
  assert.doesNotMatch(JSON.stringify(all),/run_id|source_hash|actor_code|sh_rebound|lg_vcp/);
 }
}finally{await db.close();}
});
