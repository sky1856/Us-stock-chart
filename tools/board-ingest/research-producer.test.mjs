import {test} from 'node:test';
import {createHash} from 'node:crypto';
const sha256=x=>createHash('sha256').update(x).digest('hex');
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {produceResearchReplay,validateResearchReplay} from './research-producer.mjs';
import {loadCompetitionBundle} from './competition-source.mjs';

const pins={
  commit:'a4229f0aa8ceee1e83d66224ff93998d3115b5b9',
  datasetSha256:'193ad906a186d510b282fbe4f4192497ed3b98d9856d61151864a06edeaa69e8',
  engineSha256:'dc85dff8ecbd19b62a7c3ba949b3a58c12296df9a353890e368e733dda27ee71'
};
const scanner=process.env.CKQ_TEST_SCANNER;
test('pinned actual scanner → forward-only research CSV → disposable private archive', {skip:!scanner},async()=>{
  const scannerBytes=await readFile(scanner);
  const config={simulationId:'research-evidence-v1',from:'2026-06-01',to:'2026-11-20',
    symbols:['AAPL','MSFT','NVDA','QQQ'],initialUsd:10000,feeBps:3,slippageBps:5,
    participants:[{id:'research-trend',strategy:'trend-v1'},{id:'research-baseline',strategy:'benchmark-v1'}]};
  const inputs={scannerBytes,config,pins};
  const candidate=await produceResearchReplay(inputs);
  assert(candidate.fills.some(f=>f.side==='sell'));
  const market=JSON.parse(scannerBytes.toString().trim().slice(14).replace(/;$/,''));
  const decisionById=new Map(candidate.decisions.map(d=>[d.id,d]));
  for(const f of candidate.fills){
    const sequence=market.dates.indexOf(f.session);
    assert.equal(decisionById.get(f.decisionId).session,market.dates[sequence-1]);
    const series=market.series[f.symbol];
    assert.equal(f.rawOpenUsd,series.o[sequence-series.off]);
    assert(series.v[sequence-series.off]>0);
    assert.equal(f.simulatedPriceUsd,f.rawOpenUsd*(1+(f.side==='buy'?1:-1)*config.slippageBps/10000));
    assert.equal(f.feeUsd,f.quantity*f.simulatedPriceUsd*config.feeBps/10000);
  }
  const checked=await validateResearchReplay(candidate,inputs);
  assert.match(checked.evidenceCsv,/전략연구용 모의 체결/);
  assert.doesNotMatch(checked.evidenceCsv,/대회 ID/);
  const changed=structuredClone(candidate);
  changed.fills[0].rawOpenUsd+=1;
  await assert.rejects(()=>validateResearchReplay(changed,inputs),/research_replay_not_reproduced/);
  await assert.rejects(()=>produceResearchReplay({...inputs,pins:{...pins,datasetSha256:'0'.repeat(64)}}),/scanner_digest_mismatch/);
  await assert.rejects(()=>produceResearchReplay({...inputs,pins:{...pins,engineSha256:'0'.repeat(64)}}),/engine_digest_mismatch/);
  const wrong=structuredClone(candidate);wrong.manifest.provenance.track='competition_replay_v1';
  await assert.rejects(()=>validateResearchReplay(wrong,inputs),/research_artifact_only/);
  const researchManifest=Buffer.from(JSON.stringify(candidate.manifest));
  assert.throws(()=>loadCompetitionBundle({manifestBytes:researchManifest,fillBytes:Buffer.from(JSON.stringify(candidate)),
    scannerBytes,trustedManifestSha256:sha256(researchManifest)}), /competition_artifact_mismatch/);
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role;');
    await db.exec(await readFile(new URL('../../supabase/migrations/20261205161500_ckq_strategy_research_archive.sql',import.meta.url),'utf8'));
    const query="select public.ckq_append_strategy_replay($1::jsonb) as status";
    assert.equal((await db.query(query,[JSON.stringify(checked.artifact)])).rows[0].status,'saved');
    assert.equal((await db.query(query,[JSON.stringify(checked.artifact)])).rows[0].status,'unchanged');
    assert.equal((await db.query("select count(*)::int n from ckq_research_private.runs")).rows[0].n,1);
    const {summary}=(await db.query('select public.ckq_latest_strategy_replay() summary')).rows[0];
    assert.equal(summary.fills,candidate.fills.length);
    assert(!JSON.stringify(summary).includes('research-trend'));
    assert(!JSON.stringify(summary).includes('executionId'));
    const {allowed}=(await db.query("select has_function_privilege('anon','public.ckq_append_strategy_replay(jsonb)','execute') allowed")).rows[0];
    assert.equal(allowed,false);
    console.log(JSON.stringify({researchFills:candidate.fills.length,decisions:candidate.decisions.length,archivedRuns:1}));
  } finally {await db.close();}
});
