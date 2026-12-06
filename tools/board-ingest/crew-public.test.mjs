import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {release,crewRound,crewEngineSha256} from '../../supabase/functions/ckq-competition-round/release-config.ts';
import {produceCompetition} from './competition-producer.mjs';
import {connectCompetitionBundle} from './competition-source.mjs';
const src=f=>readFile(new URL(f,import.meta.url),'utf8');
test('read-only public projection after replay of six independent verified strategies',{skip:!process.env.CKQ_PINNED_SCANNER},async()=>{
 const bytes=await readFile(process.env.CKQ_PINNED_SCANNER);
 const x=await produceCompetition({scannerBytes:bytes,expectedScannerSha256:release.scannerSha256,config:crewRound,trustedEngineSha256:crewEngineSha256});
 assert.equal(x.fillCount,255);
 const raw=JSON.parse(x.fillBytes);
 assert.equal(new Set(raw.fills.map(r=>r.teamId)).size,6);
 assert.ok(raw.fills.every(r=>r.decisionDate<r.marketDate));
 assert.ok(raw.fills.some(r=>r.side==='sell'&&r.realizedPnlMicrosUsd<0));
 const db=new PGlite();
 try{
  for(const f of ['./ledger-fixture.sql','./stage_board_append.sql','../../supabase/migrations/20261206013000_ckq_public_strategy_context.sql','../../supabase/migrations/20261206013200_ckq_public_room_pages.sql','../../supabase/migrations/20261206043500_ckq_crew_board_categories.sql'])await db.exec(await src(f));
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from ckq_room_paper_private.public_strategy_categories'),/permission denied/);
  await assert.rejects(db.query("select public.ckq_import_verified_ai_historical_fills('00000000-0000-4000-a000-000000000001',repeat('a',64),'[]')"),/permission denied/);
  await db.exec('set role service_role');
  const b={...x,trustedManifestSha256:x.manifestSha256};
  const args={authorizeAdmin:async a=>a==='local-only',requestAuth:'local-only',includeContext:true,
   appendBatch:async ({p_run,p_hash,p_rows})=>(await db.query('select public.ckq_import_verified_ai_historical_fills($1,$2,$3::jsonb) receipt',[p_run,p_hash,JSON.stringify(p_rows)])).rows[0].receipt};
  assert.equal((await connectCompetitionBundle(b,args)).receipt.inserted,255);
  assert.equal((await connectCompetitionBundle(b,args)).receipt.inserted,0);
  await db.exec('set role anon');
  const pages=[];
  for(const offset of [0,60,120,180,240,300])pages.push((await db.query('select public.ckq_public_room_fills_page(60,$1) fills',[offset])).rows[0].fills);
  assert.deepEqual(pages.map(p=>p.length),[60,60,60,60,15,0]);
  assert.equal(new Set(pages.flat().map(f=>f.simulation_actor)).size,6);
  assert.ok(pages.flat().every(f=>f.role==='ai_crew'&&f.strategy_rule&&f.strategy_label));
  assert.doesNotMatch(JSON.stringify(pages),/sh_rebound|lg_vcp|source_hash|run_id|decisionReason|support/);
 }finally{await db.close();}
});
