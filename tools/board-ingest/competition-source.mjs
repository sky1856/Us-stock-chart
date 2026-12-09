/* Trusted competition artifact connection. Never load files from a public browser. */
import { createHash } from 'node:crypto';
import { makeBoardImporter } from './adapter.mjs';
import { parseMarket } from '../../supabase/functions/_shared/ckq_strategy_research_engine.mjs';

const HASH=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9_.-]{1,80}$/;
const TICKER=/^[A-Z0-9.-]{1,15}$/;
const SOURCE='hq_ai_team_historical_market';
const decoder=new TextDecoder('utf-8',{fatal:true});
const digest=x=>createHash('sha256').update(x).digest('hex');
const fail=m=>{throw new TypeError(m);};
function day(x) {
  return typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
}
function json(bytes,limit){
  if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>limit)fail('invalid_source_size');
  const x=JSON.parse(decoder.decode(bytes));if(!x||typeof x!=='object'||Array.isArray(x))fail('invalid_source');
  return x;
}
function label(x,limit){
  if(typeof x!=='string'||!x.trim()||x.length>limit||/[\u0000-\u001f\u007f]/.test(x))fail('invalid_public_label');
  return x;
}
function csv(value){
  if(typeof value==='number')return Number.isFinite(value)?String(value):'';
  return '"'+String(value??'').replace(/^[\s]*[=+\-@]/,x=>"'"+x).replaceAll('"','""')+'"';
}
function scopedScanner(scanner,sha){
  if(!(scanner instanceof Uint8Array)||scanner.length<1||scanner.length>18000000||digest(scanner)!==sha)fail('scanner_digest_mismatch');
  const m=parseMarket(decoder.decode(scanner));
  if(!Array.isArray(m?.dates)||!m.dates.length||m.dates.length>20000||m.asOf!==m.dates.at(-1)||
     m.dates.some((d,i)=>!day(d)||(i>0&&d<=m.dates[i-1])))fail('scanner_calendar_invalid');
  return {m,index:new Map(m.dates.map((x,i)=>[x,i]))};
}

// The current round contract is long-only: one position per team and ticker,
// sold in full. Rebuild fee-inclusive cost from the preceding verified buy.
function verifyRoundPositions(fills) {
  const holding=new Map(), latestDay=new Map();
  const ordered=[...fills].sort((a,b)=>a.marketDate.localeCompare(b.marketDate));
  for(const fill of ordered){
    const key=JSON.stringify([fill.teamId,fill.symbol]), p=holding.get(key);
    if(latestDay.get(key)===fill.marketDate)fail('multiple_fills_same_open');
    latestDay.set(key,fill.marketDate);
    const gross=Math.round(fill.priceMicrosUsd*(fill.quantityMicros/1e6));
    if(!Number.isSafeInteger(gross))fail('invalid_fill_notional');
    if(fill.side==='buy'){
      if(p||!Number.isSafeInteger(gross+fill.feeMicrosUsd))fail('verified_position_already_open');
      holding.set(key,{units:fill.quantityMicros,cost:gross+fill.feeMicrosUsd});
    }else{
      if(!p||p.units!==fill.quantityMicros)fail('verified_matching_buy_required');
      if(fill.entryCostMicrosUsd!==p.cost)fail('verified_entry_cost_mismatch');
      if(fill.realizedPnlMicrosUsd!==gross-fill.feeMicrosUsd-p.cost)fail('verified_realized_pnl_mismatch');
      holding.delete(key);
    }
  }
}

/*
 trustedManifestSha256 is set independently by the trusted publisher/operator; it
 is not accepted from the browser or derived from the submitted artifact.
*/
function verifyCompetitionBundle({manifestBytes,fillBytes,scannerBytes,trustedManifestSha256}, expectedPublication){
  if(!HASH.test(trustedManifestSha256??'')||!(manifestBytes instanceof Uint8Array)||
     manifestBytes.length>262144||digest(manifestBytes)!==trustedManifestSha256)fail('competition_manifest_not_trusted');
  const manifest=json(manifestBytes,262144),input=json(fillBytes,16777216);
  if(manifest.source!==SOURCE||manifest.kind!=='competition_replay_v1'||manifest.verifiedMarketRun!==true||
     manifest.publicBoardApproved!==expectedPublication||!ID.test(manifest.competitionId??'')||
     !HASH.test(manifest.datasetSha256??'')||!HASH.test(manifest.engineSha256??'')||
     !HASH.test(manifest.artifactSha256??'')||digest(fillBytes)!==manifest.artifactSha256||
     !ID.test(manifest.runId??'')||input.runId!==manifest.runId||input.competitionId!==manifest.competitionId||
     !Array.isArray(manifest.teams)||!manifest.teams.length||manifest.teams.length>50||
     !Array.isArray(input.fills)||!input.fills.length||input.fills.length!==manifest.fillCount)
    fail('competition_artifact_mismatch');
  const {m,index}=scopedScanner(scannerBytes,manifest.datasetSha256);
  const teams=new Map();
  manifest.teams.forEach(team=>{
    if(!team||!ID.test(team.id??'')||teams.has(team.id)||!ID.test(team.strategyVersion??'')||!['ai_crew','employee','dot_sim'].includes(team.role??'ai_crew')||
       !Number.isInteger(team.feeBps)||team.feeBps<0||team.feeBps>100||
       !Number.isInteger(team.slippageBps)||team.slippageBps<0||team.slippageBps>100)fail('invalid_team_rules');
    teams.set(team.id,{...team,teamName:label(team.teamName,60),strategy:label(team.strategy,140)});
  });
  if(!Array.isArray(manifest.teamIds)||manifest.teamIds.length!==teams.size||new Set(manifest.teamIds).size!==teams.size||
     manifest.teamIds.some(x=>!teams.has(x)))fail('team_provenance_mismatch');
  const ids=new Set();
  const enriched=input.fills.map(f=>{
    const t=teams.get(f?.teamId);
    if(!t||!ID.test(f.executionId??'')||ids.has(f.executionId)||f.strategyVersion!==t.strategyVersion||
       !['buy','sell'].includes(f.side)||!day(f.decisionDate)||!day(f.marketDate)||!TICKER.test(f.symbol??'')||
       typeof f.executedAtUtc!=='string'||f.executedAtUtc.slice(0,10)!==f.marketDate||f.marketDate>m.asOf)
      fail('invalid_competition_fill');
    ids.add(f.executionId);
    const i=index.get(f.marketDate),d=index.get(f.decisionDate),series=m.series?.[f.symbol];
    if(!Number.isInteger(i)||!Number.isInteger(d)||i!==d+1||series?.cal==='crypto'||!Number.isInteger(series?.off)||
       !day(series?.lastReal)||f.marketDate>series.lastReal||!(series.v?.[i-series.off]>0)||!(series.o?.[i-series.off]>0))
      fail('invalid_executed_market_bar');
    const open=series.o[i-series.off],expected=Math.round(open*(1+(f.side==='buy'?1:-1)*t.slippageBps/10000)*1e6);
    if(f.priceMicrosUsd!==expected||!Number.isSafeInteger(f.quantityMicros)||f.quantityMicros<1||
       f.feeMicrosUsd!==Math.round(expected*(f.quantityMicros/1e6)*t.feeBps/10000))fail('not_reproduced_from_verified_prices');
    if(f.side==='sell'){
      const value=Math.round(expected*(f.quantityMicros/1e6));
      if(!Number.isSafeInteger(value)||!Number.isSafeInteger(f.realizedPnlMicrosUsd)||
         !Number.isSafeInteger(f.entryCostMicrosUsd)||f.entryCostMicrosUsd<=0||
         Math.abs(value-f.feeMicrosUsd-f.entryCostMicrosUsd-f.realizedPnlMicrosUsd)>1)
        fail('verified_closed_trade_cost_basis_required');
    }
    let sma20=null,change5=null,close=null;
    if(f.decisionDate<=series.lastReal&&series.v?.[d-series.off]>0&&series.c?.[d-series.off]>0)close=series.c[d-series.off];
    const h=Array.from({length:20},(_,j)=>{const k=d-series.off-19+j;return series.v?.[k]>0?series.c?.[k]:null;});
    if(h.every(x=>Number.isFinite(x)&&x>0)){sma20=h.reduce((a,b)=>a+b,0)/20;change5=(close/h[14]-1)*100;}
    return [manifest.competitionId,t.teamName,t.strategy,t.strategyVersion,label(f.decisionReason,200),
      f.decisionDate,close,sma20,change5,f.marketDate,f.symbol,f.side==='buy'?'매수':'매도',expected/1e6,
      f.quantityMicros/1e6,f.feeMicrosUsd/1e6,f.side==='sell'?f.realizedPnlMicrosUsd/1e6:null,
      f.side==='sell'?f.realizedPnlMicrosUsd/f.entryCostMicrosUsd*100:null,t.feeBps,t.slippageBps,
      manifest.datasetSha256,m.asOf];
  });
  verifyRoundPositions(input.fills);
  const fields=['대회 ID','팀원 이름','전략 방법','전략 버전','판단 사유','판단일','판단 종가','판단 20일 이동평균','판단 시 5일 등락률(%)',
    '체결일','종목','매매','체결가(USD)','수량','수수료(USD)','실현손익(USD)','실현수익률(%)','수수료율(bp)','슬리피지(bp)','시세 해시','시세 기준일'];
  return {manifest,fillBytes,csv:'\uFEFF'+[fields,...enriched].map(r=>r.map(csv).join(',')).join('\r\n')};
}

// Operator validation before publication. This path has no write dependency and
// does not convert an unapproved manifest into an approved/importable one.
export function inspectPrivateCompetitionBundle(bundle) {
  return verifyCompetitionBundle(bundle, false);
}

export function loadCompetitionBundle(bundle) {
  return verifyCompetitionBundle(bundle, true);
}

/* The production operator injects the same independently authorized server
 * receiver as before. No browser route, untrusted balance, or tournament reset. */
export async function connectCompetitionBundle(bundle, { authorizeAdmin, requestAuth, appendBatch, includeContext=false }) {
  // Never trust a caller-supplied verified bundle object: verify the signed files again.
  const checked=loadCompetitionBundle(bundle);
  const run=makeBoardImporter({authorizeAdmin,loadPrivateArtifact:async id=>id===checked.manifest.runId?
     {bytes:checked.fillBytes,manifest:checked.manifest}:undefined,appendBatch,includeContext});
  const receipt=await run({runId:checked.manifest.runId},requestAuth);
  return {receipt,csv:checked.csv,competitionId:checked.manifest.competitionId};
}
