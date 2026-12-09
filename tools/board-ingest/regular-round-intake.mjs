// Private operator preflight for future regular rounds; no network, no wallet,
// no leaderboard writes, no conversion of rank totals into fills.
import {inspectPrivateCompetitionBundle} from './competition-source.mjs';
import {createHash} from 'node:crypto';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const validPeriod=/^\d{4}-\d{2}-\d{2}$/;

export function intakeRegularRound({bundle, approvedRound}) {
 const {manifest,fillBytes}=inspectPrivateCompetitionBundle(bundle);
 const {roundId,from,to,expectedTeamIds,snapshotSha,engineSha}=approvedRound??{};
 if(manifest.competitionId!==roundId||
    !validPeriod.test(from??'')||!validPeriod.test(to??'')||from>=to||
    manifest.periodStartUtc!==from+'T00:00:00.000Z'||
    manifest.periodEndUtc!==to+'T23:59:59.999Z'||
    !Array.isArray(expectedTeamIds)||new Set(expectedTeamIds).size!==manifest.teamIds.length||
    expectedTeamIds.length!==manifest.teamIds.length||manifest.teamIds.some(x=>!expectedTeamIds.includes(x))||
    manifest.datasetSha256!==snapshotSha||manifest.engineSha256!==engineSha)
  throw Error('regular_round_scope_mismatch');
 const fills=JSON.parse(new TextDecoder().decode(fillBytes)).fills;
 const byTeam=Object.fromEntries(manifest.teamIds.map(id=>[id,{buys:0,sells:0,realizedMicros:0}]));
 for(const fill of fills){
  if(fill.marketDate<from||fill.marketDate>to||fill.decisionDate<from||fill.decisionDate>=fill.marketDate)
   throw Error('regular_round_fill_out_of_period');
  const t=byTeam[fill.teamId];
  if(fill.side==='buy')t.buys++;
  else{
   t.sells++;
   t.realizedMicros+=fill.realizedPnlMicrosUsd;
   if(!Number.isSafeInteger(t.realizedMicros))throw Error('regular_round_realized_overflow');
  }
 }
 return {
  kind:'regular_round_private_intake_v1',round_id:roundId,run_id:manifest.runId,
  manifest_sha256:sha(bundle.manifestBytes),fill_sha256:sha(fillBytes),
  fill_count:fills.length,
  team_checks:manifest.teamIds.map(team=>({team_id:team,...byTeam[team]})),
  publishable:false,
 };
}
