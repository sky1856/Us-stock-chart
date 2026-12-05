import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {makeBoardImporter} from './adapter.mjs';
const source='hq_ai_team_historical_market';
const cleanFill={executionId:'open-1',teamId:'AI_TEAM',symbol:'AAPL',side:'buy',orderStatus:'filled',
  instrumentKind:'market_equity',executionMode:'historical_simulation',executedAtUtc:'2026-01-02T14:30:00.000Z',
  marketDate:'2026-01-02',quantityMicros:2_000_000,priceMicrosUsd:24_000_001,feeMicrosUsd:1234};
const sell={...cleanFill,executionId:'close-1',side:'sell',priceMicrosUsd:23_000_001,realizedPnlMicrosUsd:-2_100_000};
const clean={source,runId:'run-a',datasetSha256:'5'.repeat(64),engineSha256:'a'.repeat(64),fills:[sell,cleanFill]};
const digest=b=>createHash('sha256').update(b).digest('hex');
function setup(artifact=clean, changes={}) {
  const bytes=Buffer.from(JSON.stringify(artifact));
  const manifest={source,runId:'run-a',datasetSha256:clean.datasetSha256,engineSha256:clean.engineSha256,
    periodStartUtc:'2026-01-01T00:00:00.000Z',periodEndUtc:'2026-01-03T00:00:00.000Z',verifiedMarketRun:true,
    publicBoardApproved:true,fillCount:artifact.fills?.length,teamIds:['AI_TEAM'],artifactSha256:digest(bytes),...changes};
  const writes=[]; let reads=0;
  const run=makeBoardImporter({authorizeAdmin:async x=>x==='actual-signed-admin-token',
    loadPrivateArtifact:async()=>{reads++;return {bytes,manifest};},
    appendBatch:async x=>{writes.push(x);return {inserted:writes.length===1?x.p_rows.length:0};}});
  return {ok:x=>run(x??{runId:'run-a'},'actual-signed-admin-token'),run,writes,reads:()=>reads};
}
test('private import, exact stable retry, retained verified P&L only',async()=>{
  const t=setup(); assert.deepEqual(await t.ok(),{recordCount:2,inserted:2}); assert.deepEqual(await t.ok(),{recordCount:2,inserted:0});
  assert.deepEqual(t.writes[0],t.writes[1]);
  const {p_rows}=t.writes[0]; const retained=p_rows.find(x=>x.side==='sell');
  assert.equal(retained.realized_pnl,-2.1); assert.equal(p_rows.find(x=>x.side==='buy').realized_pnl,null);
  assert.ok(!('teamId' in retained) && !('email' in retained) && !('executionId' in retained));
});
test('raw browser fields or caller identity impostor rejected without loading/writes',async()=>{
  const t=setup(); await assert.rejects(t.ok({runId:'run-a',fills:[]}),/invalid_import_request/);
  await assert.rejects(t.run({runId:'run-a'},{role:'admin'}),/not_authorized/); assert.equal(t.reads(),0); assert.equal(t.writes.length,0);
});
test('disabled, digest mismatch, incomplete, unsupported source fail closed',async()=>{
  for(const [v,ed,reason] of [[clean,{publicBoardApproved:false},/unavailable/],[clean,{artifactSha256:'0'.repeat(64)},/digest/],
    [clean,{fillCount:99},/missing_or_unexpected/],[{...clean,source:'game_replay'}, {}, /unverified_manifest/],
    [{...clean,fills:[{...sell,executionMode:'real_account'}]}, {}, /invalid_fill/]]) {
      const t=setup(v,ed); await assert.rejects(t.ok(),reason); assert.equal(t.writes.length,0);
  }
});
test('bad market date, buy P&L, noninteger P&L, and unfilled orders rejected',async()=>{
  for(const [changes,pattern] of [[{marketDate:'2026-02-30'},/market_session_date/],
    [{side:'buy'},/invalid_realized_pnl/],[{realizedPnlMicrosUsd:1.234},/invalid_realized_pnl/],
    [{orderStatus:'cancelled'},/invalid_fill/]]) {const t=setup({...clean,fills:[{...sell,...changes}]});
    await assert.rejects(t.ok(),pattern); assert.equal(t.writes.length,0);}
});
test('verified empty artifact records a zero-count immutable run with no fills',async()=>{
  const t=setup({...clean,fills:[]}); assert.deepEqual(await t.ok(),{recordCount:0,inserted:0}); assert.deepEqual(t.writes[0].p_rows,[]);
});
export { setup };
