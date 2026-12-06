import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {release} from '../../supabase/functions/ckq-competition-round/release-config.ts';
import {produceCompetition} from './competition-producer.mjs';
import {connectCompetitionBundle} from './competition-source.mjs';
const src=file=>readFile(new URL(file,import.meta.url),'utf8');
test('real market replay publishes verified internal experiment roles/rules without disclosing private records',{skip:!process.env.CKQ_PINNED_SCANNER},async()=>{
 const scannerBytes=await readFile(process.env.CKQ_PINNED_SCANNER);
 const x=await produceCompetition({scannerBytes,expectedScannerSha256:release.scannerSha256,config:release.round});
 assert.equal(x.fillCount,155);
 const db=new PGlite();
 try{
  for(const f of ['./ledger-fixture.sql','./stage_board_append.sql','../../supabase/migrations/20261206013000_ckq_public_strategy_context.sql','../../supabase/migrations/20261206013200_ckq_public_room_pages.sql'])await db.exec(await src(f));
  await db.exec(`insert into ckq_room_paper_private.fills(id,market_date,origin,mode,role,source_hash,ticker,side,currency,price,units,fee)
     values ('00000000-0000-4000-a000-000000000001','2026-12-04','room_paper','room_live','guest',repeat('a',64),'TEST','buy','USD',11,1,0);`);
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from ckq_room_paper_private.public_strategy_categories'),/permission denied/);
  await assert.rejects(db.query("select public.ckq_import_verified_ai_historical_fills('00000000-0000-4000-a000-000000000001', repeat('a',64),'[]')"),/permission denied/);
  await db.exec('set role service_role');let attempted=0;
  const w={authorizeAdmin:async a=>a==='local-fixture',requestAuth:'local-fixture',includeContext:true,
   appendBatch:async ({p_run,p_hash,p_rows})=>{
    attempted++;
    const counts={};p_rows.forEach(r=>{counts[r.role]=(counts[r.role]??0)+1;assert.match(r.strategy_category,/^(trend|pullback|benchmark)$/)});
    assert.deepEqual(counts,{ai_crew:55,dot_sim:41,employee:59});
    return (await db.query('select public.ckq_import_verified_ai_historical_fills($1,$2,$3::jsonb) receipt',[p_run,p_hash,JSON.stringify(p_rows)])).rows[0].receipt;
   }};
  const b={...x,trustedManifestSha256:x.manifestSha256};
  const first=await connectCompetitionBundle(b,w), second=await connectCompetitionBundle(b,w);
  assert.equal(first.receipt.inserted,155);assert.equal(second.receipt.inserted,0);assert.equal(attempted,2);
  assert.match(first.csv,/개발팀장/);
  await db.exec('set role anon');
  const {rows:[{fills}]}=await db.query('select public.ckq_public_room_fills(60) fills');
  assert.equal(fills.length,60);
  assert.ok(fills.some(f=>f.role==='employee'&&f.strategy_label&&f.strategy_rule));
  assert.ok(fills.some(f=>f.role==='guest'&&f.strategy_category===null));
  assert.ok(fills.some(f=>f.side==='sell'&&Number.isFinite(Number(f.realized_pnl))));
  assert.ok(fills.some(f=>f.simulation_actor==='개발팀장'));
  assert.ok(fills.some(f=>f.role==='guest'&&f.simulation_actor===null));
  const pages=[];
  for(const offset of [0,60,120])pages.push((await db.query('select public.ckq_public_room_fills_page(60,$1) fills',[offset])).rows[0].fills);
  assert.deepEqual(pages.map(p=>p.length),[60,60,36]);
  assert.doesNotMatch(JSON.stringify(pages),/emp-development|ckq-recorded-internal-cohort|source_hash|run_id|decisionReason/);
 }finally{await db.close();}
});
