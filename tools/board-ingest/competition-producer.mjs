// Runs only in the operator environment, never in the public HQ browser.
import {createHash} from 'node:crypto';
import {readFile,mkdir,rename,rm,writeFile,mkdtemp} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {collect,parseMarket} from '../../supabase/functions/_shared/ckq_strategy_research_engine.mjs';
import {loadCompetitionBundle} from './competition-source.mjs';

const sha=v=>createHash('sha256').update(v).digest('hex');
const bytes=v=>Buffer.from(JSON.stringify(v));
const src='hq_ai_team_historical_market';
const validId=/^[A-Za-z0-9_-]{1,64}$/;
const engine=new URL('../../supabase/functions/_shared/ckq_strategy_research_engine.mjs',import.meta.url);
const et=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const micros=v=>Math.round(v*1e6);
const reasons={
 above_sma20:'종가가 20일 이동평균 위',below_sma20:'종가가 20일 이동평균 아래',
 pullback_above_sma20:'20일선 위에서 5일간 2% 초과 하락',trend_break_or_rebound:'20일선 이탈 또는 5일간 3% 초과 반등',
 benchmark_entry:'비교 기준 고정 보유 진입'
};
const labels={
 'trend-v1':'20일 이동평균 추세',
 'pullback-v1':'20일선과 5일 수익률을 이용한 눌림목',
 'benchmark-v1':'비교용 매수 후 보유'
};
function openUtc(day){
  const early=day+'T13:30:00.000Z', late=day+'T14:30:00.000Z';
  for(const t of [early,late])if(et.format(Date.parse(t))==='09:30')return t;
  throw Error('market_open_timezone_unresolved');
}

export async function produceCompetition({scannerBytes,expectedScannerSha256,config,trustedEngineSha256}){
  if(!(scannerBytes instanceof Uint8Array)||scannerBytes.length>18000000||
     sha(scannerBytes)!==expectedScannerSha256)throw Error('scanner_digest_mismatch');
  if(!validId.test(config?.competitionId??'')||!Array.isArray(config?.participants)||
     config.participants.some(p=>!Object.hasOwn(labels,p?.strategy)||typeof p?.alias!=='string'||
         !p.alias.trim()||p.alias.length>60||!['ai_crew','employee','dot_sim'].includes(p.role??'ai_crew')||/[\u0000-\u001f\u007f]/.test(p.alias)))
    throw Error('invalid_competition_roster');
  const components=[engine,import.meta.url].map(p=>()=>readFile(new URL(p)));
  const engineSha256=trustedEngineSha256 ?? sha(bytes((await Promise.all(components.map(read=>read()))).map(sha)));
  if(!/^[a-f0-9]{64}$/.test(engineSha256))throw Error("invalid_engine_digest");
  const datasetSha256=expectedScannerSha256;
  const {competitionId,participants,from,to,symbols,initialUsd,feeBps,slippageBps}=config;
  const teams=participants.map(({id,alias,strategy,role='ai_crew'})=>({id,role,teamName:alias.trim(),
    strategy:labels[strategy],strategyVersion:strategy,feeBps,slippageBps})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const run=collect(parseMarket(scannerBytes),{simulationId:competitionId,participants,from,to,
      symbols,initialUsd,feeBps,slippageBps},{engineSha256,datasetSha256,rosterSha256:sha(bytes(teams))});
  const decisions=new Map(run.decisions.map(d=>[d.id,d])), cost=new Map();
  const fills=run.fills.map(f=>{
    const d=decisions.get(f.decisionId), key=f.participant+':'+f.symbol;
    if(!d||!Object.hasOwn(reasons,d.reason))throw Error('missing_trade_decision');
    const priceMicrosUsd=micros(f.simulatedPriceUsd), quantityMicros=micros(f.quantity);
    const value=priceMicrosUsd*f.quantity,feeMicrosUsd=Math.round(value*feeBps/10000);
    if(!Number.isSafeInteger(value)||!Number.isSafeInteger(quantityMicros))throw Error('fill_quantity_overflow');
    const exit={};
    if(f.side==='buy'){
      if(cost.has(key))throw Error('position_not_closed');
      cost.set(key,{quantityMicros,cost:value+feeMicrosUsd});
    }else{
      const p=cost.get(key);
      if(!p||p.quantityMicros!==quantityMicros)throw Error('verified_buy_required');
      exit.entryCostMicrosUsd=p.cost;
      exit.realizedPnlMicrosUsd=value-feeMicrosUsd-p.cost;
      cost.delete(key);
    }
    return {executionId:f.executionId,teamId:f.participant,strategyVersion:f.strategy,
      symbol:f.symbol,side:f.side,orderStatus:'filled',instrumentKind:'market_equity',
      executionMode:'historical_simulation',decisionReason:reasons[d.reason],decisionDate:d.session,
      marketDate:f.session,executedAtUtc:openUtc(f.session),quantityMicros,priceMicrosUsd,feeMicrosUsd,...exit};
  });
  const meta={source:src,competitionId,runId:run.manifest.runId,engineSha256,datasetSha256};
  const fillBytes=bytes({...meta,fills});
  // Generate a candidate, not an approval. A separate trusted operator pins the manifest.
  const manifestBytes=bytes({...meta,kind:'competition_replay_v1',
    periodStartUtc:from+'T00:00:00.000Z',periodEndUtc:to+'T23:59:59.999Z',
    teams,teamIds:teams.map(t=>t.id),fillCount:fills.length,artifactSha256:sha(fillBytes),
    verifiedMarketRun:true,publicBoardApproved:config.publicBoardApproved===true});
  return {manifestBytes,fillBytes,scannerBytes,manifestSha256:sha(manifestBytes),
    runId:meta.runId,fillCount:fills.length,decisions:run.decisions,skipped:run.skipped,summary:run.summary};
}

async function main(){
  const [scanner,expectedScannerSha256,roster,dir]=process.argv.slice(2);
  if(!scanner||!roster||!dir||!/^[a-f0-9]{64}$/.test(expectedScannerSha256??''))
    throw Error('Usage: node competition-producer.mjs PINNED_SCANNER_JS SHA256 TRUSTED_ROUND_JSON PRIVATE_OUTPUT_DIR');
  const config=JSON.parse(await readFile(roster,'utf8'));
  const out=await produceCompetition({scannerBytes:await readFile(scanner),expectedScannerSha256,config});
  if(out.fillCount>0&&config.publicBoardApproved===true)loadCompetitionBundle({...out,trustedManifestSha256:out.manifestSha256});
  const base=resolve(dir);
  await mkdir(base,{recursive:true,mode:0o700});
  const staging=await mkdtemp(join(base,'.pending-'));
  const files={'manifest.json':out.manifestBytes,'fills.json':out.fillBytes,
    'analysis.json':bytes({decisions:out.decisions,skipped:out.skipped,summary:out.summary})};
  try{
    for(const [name,data] of Object.entries(files))await writeFile(join(staging,name),data,{flag:'wx',mode:0o600});
    const dest=join(base,out.runId);
    try{await rename(staging,dest);}
    catch(e){
      if(!['EEXIST','ENOTEMPTY'].includes(e.code))throw e;
      for(const [name,data] of Object.entries(files))if(!(await readFile(join(dest,name))).equals(data))
        throw Error('immutable_run_conflict');
    }
  }finally{await rm(staging,{force:true,recursive:true});}
  console.log(JSON.stringify({runId:out.runId,manifestSha256:out.manifestSha256,fillCount:out.fillCount,published:false}));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main();
