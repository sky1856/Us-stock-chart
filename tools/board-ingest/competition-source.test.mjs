import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { loadCompetitionBundle, connectCompetitionBundle } from './competition-source.mjs';
import { collect, parseMarket } from '../../supabase/functions/_shared/ckq_strategy_research_engine.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=x=>Buffer.from(JSON.stringify(x));
const source='hq_ai_team_historical_market';
const dates=['2026-11-06','2026-11-09','2026-11-10','2026-11-11','2026-11-12'];
const opt={source,runId:'local-comp-check',competitionId:'test-round',engineSha256:'b'.repeat(64)};
const scanner=Buffer.from('window.MARKET='+JSON.stringify({dates,asOf:dates.at(-1),series:{AAPL:{off:0,lastReal:dates.at(-1),v:[1,1,1,1,1],o:[99,99,100,100,105],c:[99,99,100,100,105]}}})+';');
const fillDefaults={teamId:'test-ai',strategyVersion:'test-v1',symbol:'AAPL',orderStatus:'filled',instrumentKind:'market_equity',executionMode:'historical_simulation',quantityMicros:1e6, decisionReason:'test reference only'};
function sample() {
 return [
  {...fillDefaults,executionId:'test-one',side:'buy',decisionDate:dates[1],marketDate:dates[2],executedAtUtc:dates[2]+'T14:30:00.000Z',priceMicrosUsd:100e6,feeMicrosUsd:30000},
  {...fillDefaults,executionId:'test-two',side:'sell',decisionDate:dates[3],marketDate:dates[4],executedAtUtc:dates[4]+'T14:30:00.000Z',priceMicrosUsd:105e6,feeMicrosUsd:31500,entryCostMicrosUsd:100030000,realizedPnlMicrosUsd:4938500}
 ];
}
function bundle(inputScanner=scanner, fills=sample(), version='test-v1') {
 const data={...opt,datasetSha256:sha(inputScanner),fills};
 const manifest={...opt,datasetSha256:data.datasetSha256,artifactSha256:sha(bytes(data)),kind:'competition_replay_v1',
   verifiedMarketRun:true,publicBoardApproved:true,teamIds:['test-ai'],teams:[{id:'test-ai',teamName:'검증용 팀원',strategy:'검증 전용 규칙',strategyVersion:version,feeBps:3,slippageBps:0}],
   fillCount:fills.length,periodStartUtc:'2026-11-01T00:00:00.000Z',periodEndUtc:'2026-12-05T00:00:00.000Z'};
 return { manifestBytes:bytes(manifest), fillBytes:bytes(data), scannerBytes:inputScanner,trustedManifestSha256:sha(bytes(manifest)) };
}
test('independently pinned competition facts enrich the private strategy CSV',()=>{
 const b=bundle();
 const r=loadCompetitionBundle(b);
 assert.match(r.csv,/대회 ID.*팀원 이름.*전략 방법/);assert.match(r.csv,/검증용 팀원/);assert.match(r.csv,/4\.9385/);
 assert.throws(()=>loadCompetitionBundle({...b,trustedManifestSha256:'a'.repeat(64)}),/not_trusted/);
 assert.throws(()=>loadCompetitionBundle({...b,scannerBytes:Buffer.from('otherwise')}),/digest_mismatch/);
 assert.throws(()=>loadCompetitionBundle(bundle(scanner,sample(),'unmatched-v2')),/invalid_competition_fill/);
});
test('future signals, fabricated prices and conflicting order IDs fail closed',()=>{
 const badDate=sample();badDate[0].decisionDate=dates[2];
 assert.throws(()=>loadCompetitionBundle(bundle(scanner,badDate)),/invalid_executed_market_bar/);
 const badPrice=sample();badPrice[0].priceMicrosUsd++;
 assert.throws(()=>loadCompetitionBundle(bundle(scanner,badPrice)),/not_reproduced/);
 const madeUpProfit=sample();madeUpProfit[1].realizedPnlMicrosUsd+=100;
 assert.throws(()=>loadCompetitionBundle(bundle(scanner,madeUpProfit)),/cost_basis_required/);
 const duplicates=sample();duplicates[1].executionId=duplicates[0].executionId;
 assert.throws(()=>loadCompetitionBundle(bundle(scanner,duplicates)),/invalid_competition_fill/);
});
test('authorized handoff lands once and public projection does not expose the private file',async()=>{
 const db=new PGlite();
 try{
  for(const name of ['ledger-fixture.sql','stage_board_append.sql'])await db.exec(await readFile(new URL(name,import.meta.url),'utf8'));
  await db.exec('set role service_role');let attempted=0;
  const w={authorizeAdmin:async x=>x==='TEST_AUTH',requestAuth:'TEST_AUTH',appendBatch:async ({p_run,p_hash,p_rows})=>{
   attempted++;return (await db.query('select public.ckq_import_verified_ai_historical_fills($1,$2,$3::jsonb) receipt',[p_run,p_hash,JSON.stringify(p_rows)])).rows[0].receipt;
  }};
  await assert.rejects(connectCompetitionBundle(bundle(),{...w,requestAuth:null}),/not_authorized/);assert.equal(attempted,0);
  const a=await connectCompetitionBundle(bundle(),w),b=await connectCompetitionBundle(bundle(),w);
  assert.equal(a.receipt.inserted,2);assert.equal(b.receipt.inserted,0);assert.equal(a.csv,b.csv);
  await db.exec('set role anon');const rows=(await db.query('select public.ckq_public_room_fills(30) fills')).rows[0].fills;
  assert.equal(rows.length,2);assert.doesNotMatch(JSON.stringify(rows),/검증용 팀원|전용 규칙|test-round/);
 }finally{await db.close();}
});
test('new same-source replay test: verifies real scanner fills instead of aggregate ranking',{skip:!process.env.CKQ_TEST_SCANNER},async()=>{
 const marketBytes=await readFile(process.env.CKQ_TEST_SCANNER),m=parseMarket(marketBytes);
 const result=collect(m,{simulationId:'verification-only',from:'2026-11-09',to:'2026-12-04',symbols:['AAPL'],participants:[{id:'test-ai',strategy:'trend-v1'}],
   initialUsd:10000,feeBps:3,slippageBps:0},{datasetSha256:sha(marketBytes)});
 let entry=0;
 const fills=result.fills.map(x=>{
  const d=result.decisions.find(t=>t.id===x.decisionId), cost=entry;
  if(x.side==='buy')entry=Math.round((x.quantity*x.simulatedPriceUsd+x.feeUsd)*1e6);
  return {...fillDefaults,executionId:x.executionId,symbol:x.symbol,side:x.side,decisionDate:d.session,marketDate:x.session,executedAtUtc:x.session+'T14:30:00.000Z',
   quantityMicros:x.quantity*1e6,priceMicrosUsd:Math.round(x.simulatedPriceUsd*1e6),feeMicrosUsd:Math.round(x.feeUsd*1e6),
   ...(x.side==='sell'?{entryCostMicrosUsd:cost,realizedPnlMicrosUsd:Math.round(x.realizedNetUsd*1e6)}:{})};
 });
 const b=loadCompetitionBundle(bundle(marketBytes,fills));
 assert.ok(fills.length>=2);assert.match(b.csv,/351\.35/);
});
