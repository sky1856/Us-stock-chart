import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {produceCompetition} from './competition-producer.mjs';
import {loadCompetitionBundle,connectCompetitionBundle} from './competition-source.mjs';
import {intakeRegularRound} from './regular-round-intake.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const scannerBytes=await readFile(new URL('../../scripts/data.js',import.meta.url));
const snapshotSha=sha(scannerBytes), engineSha='a'.repeat(64);
const config={competitionId:'regular-round-rehearsal-do-not-publish',from:'2026-09-04',to:'2026-12-04',
 participants:[{id:'sample1',alias:'검증 1',strategy:'trend-v1'},{id:'sample2',alias:'검증 2',strategy:'pullback-v1'}],
 symbols:['AAPL','MSFT','NVDA','QQQ'],initialUsd:10000,feeBps:3,slippageBps:5,publicBoardApproved:false};
const x=await produceCompetition({scannerBytes,expectedScannerSha256:snapshotSha,config,trustedEngineSha256:engineSha});
const bundle={...x,trustedManifestSha256:x.manifestSha256};
const approvedRound={roundId:config.competitionId,from:config.from,to:config.to,
 expectedTeamIds:['sample2','sample1'],snapshotSha,engineSha};
test('private intake ties actual simulated execution rows to one independently approved round',()=>{
 const a=intakeRegularRound({bundle,approvedRound});
 assert.ok(a.fill_count>0);
 assert.equal(a.team_checks.reduce((n,t)=>n+t.buys+t.sells,0),x.fillCount);
 assert.equal(a.publishable,false);
 assert.deepEqual(a,intakeRegularRound({bundle,approvedRound}));
});
test('different roster, time window, engine, or original snapshot are rejected',()=>{
 for(const edit of [{expectedTeamIds:['sample2','elsewhere']},{to:'2026-12-03'},{engineSha:'b'.repeat(64)},{snapshotSha:'b'.repeat(64)}])
  assert.throws(()=>intakeRegularRound({bundle,approvedRound:{...approvedRound,...edit}}),/regular_round_scope_mismatch/);
});
test('fails closed on digest mismatch and refuses to receive rank totals or pre-approve a public write',async()=>{
 assert.throws(()=>intakeRegularRound({bundle:{...bundle,fillBytes:Buffer.from('{"balance":250}')},approvedRound}),/competition_artifact_mismatch/);
 assert.throws(()=>loadCompetitionBundle(bundle),/competition_artifact_mismatch/);
 let writes=0;
 await assert.rejects(connectCompetitionBundle(bundle,{authorizeAdmin:async()=>true,appendBatch:async()=>{writes++;}}),/competition_artifact_mismatch/);
 assert.equal(writes,0);
});
test('same twelve-month-style cohort must not be substituted for this roster',()=>{
 assert.throws(()=>intakeRegularRound({bundle,approvedRound:{...approvedRound,roundId:'some-other-round'}}),/regular_round_scope_mismatch/);
});
console.log('dry_run_fill_count='+x.fillCount);
