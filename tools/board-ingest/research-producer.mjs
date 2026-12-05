import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {collect,parseMarket} from '../../supabase/functions/_shared/ckq_strategy_research_engine.mjs';

const track='companion_rule_replay_v1', repo='sky1856/Us-stock-chart', path='scripts/data.js';
const engine=new URL('../../supabase/functions/_shared/ckq_strategy_research_engine.mjs',import.meta.url);
const sha=x=>createHash('sha256').update(x).digest('hex');
const fail=m=>{throw new Error(m);};
const csv=x=>typeof x==='number'?String(x):'"'+String(x??'').replaceAll('"','""')+'"';

async function pinned({scannerBytes,config,pins}) {
  const {commit,datasetSha256,engineSha256}=pins??{};
  if(!/^[a-f0-9]{40}$/.test(commit??'')||!/^[a-f0-9]{64}$/.test(datasetSha256??'')||
     !/^[a-f0-9]{64}$/.test(engineSha256??''))fail('independent_pins_required');
  if(!(scannerBytes instanceof Uint8Array)||scannerBytes.byteLength>18000000||
     sha(scannerBytes)!==datasetSha256)fail('scanner_digest_mismatch');
  if(sha(await readFile(engine))!==engineSha256)fail('engine_digest_mismatch');
  return collect(parseMarket(Buffer.from(scannerBytes)),config,{
    repository:repo,path,commit,sha256:datasetSha256,collectorSha256:engineSha256,track
  });
}

// Pins AND config belong to the private operator; never source them from the candidate artifact.
export async function produceResearchReplay(inputs) {
  return pinned(inputs);
}

// Verify the full forward replay, including no-fill decisions and actual P&L, not only schema/hash.
export async function validateResearchReplay(candidate,inputs) {
  if(candidate?.manifest?.mode!=='historical_paper'||candidate?.manifest?.provenance?.track!==track)
    fail('research_artifact_only');
  const expected=await pinned(inputs);
  if(!isDeepStrictEqual(candidate,expected))fail('research_replay_not_reproduced');
  const decisions=new Map(expected.decisions.map(x=>[x.id,x]));
  const data=[['유형','연구 ID','가상 팀원 ID','전략 버전','판단 ID','판단일','판단 근거','종목','매매',
    '체결 ID','체결일','관측 시가(USD)','모의 체결가(USD)','수량','수수료(USD)','실현손익(USD)','시세 해시']];
  for(const f of expected.fills){
    const d=decisions.get(f.decisionId);
    data.push(['전략연구용 모의 체결',expected.manifest.runId,f.participant,f.strategy,d.id,d.session,d.reason,
      f.symbol,f.side,f.executionId,f.session,f.rawOpenUsd,f.simulatedPriceUsd,f.quantity,f.feeUsd,
      f.realizedNetUsd,expected.manifest.provenance.sha256]);
  }
  // Keep this CSV visibly distinct from actual contest imports; it has no 대회 ID.
  return {artifact:expected,evidenceCsv:'\uFEFF'+data.map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n'};
}
