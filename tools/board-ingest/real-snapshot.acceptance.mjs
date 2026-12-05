// Local acceptance only: this uses a disposable DB and never contacts the deployed game or Supabase.
// The research strategy replay is a test input, NOT trade data from the competition.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {collect,parseMarket} from '../../supabase/functions/_shared/ckq_strategy_research_engine.mjs';
import {makeBoardImporter} from './adapter.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
if (!process.argv[2]) throw new Error('Usage: node tools/board-ingest/real-snapshot.acceptance.mjs <scanner-snapshot.js> [test-export.csv] [test-decisions.csv]');
const scanner=await readFile(process.argv[2]);
const engine=await readFile(new URL('../../supabase/functions/_shared/ckq_strategy_research_engine.mjs',import.meta.url));
const market=parseMarket(scanner);
const provenance={datasetSha256:digest(scanner),engineSha256:digest(engine)};
const run=collect(market,{simulationId:'local-acceptance-not-competition',from:'2026-11-09',to:market.asOf,symbols:['AAPL','MSFT','QQQ'],participants:[{id:'LOCAL_TEST',strategy:'trend-v1'}],initialUsd:10000,feeBps:3,slippageBps:0},provenance);
assert.ok(run.fills.length>0);assert.ok(run.fills.some(f=>f.side==='sell'));
const testFill=run.fills[0],idx=market.dates.indexOf(testFill.session),ser=market.series[testFill.symbol];
assert.equal(testFill.rawOpenUsd,ser.o[idx-ser.off]);
const source='hq_ai_team_historical_market',runId='local-test-do-not-publish';
const f={executionId:testFill.executionId,teamId:'LOCAL_TEST',symbol:testFill.symbol,side:testFill.side,orderStatus:'filled',instrumentKind:'market_equity',executionMode:'historical_simulation',marketDate:testFill.session,executedAtUtc:testFill.session+'T14:30:00.000Z',quantityMicros:Math.round(testFill.quantity*1e6),priceMicrosUsd:Math.round(testFill.simulatedPriceUsd*1e6),feeMicrosUsd:Math.round(testFill.feeUsd*1e6)};
if(testFill.realizedNetUsd!==null)f.realizedPnlMicrosUsd=Math.round(testFill.realizedNetUsd*1e6);
const payload={source,runId,...provenance,fills:[f]},bytes=Buffer.from(JSON.stringify(payload));
const manifest={source,runId,...provenance,periodStartUtc:'2026-11-09T00:00:00.000Z',periodEndUtc:market.asOf+'T23:59:59.000Z',verifiedMarketRun:true,publicBoardApproved:true,fillCount:1,teamIds:['LOCAL_TEST'],artifactSha256:digest(bytes)};
const db=new PGlite();
for(const file of ['ledger-fixture.sql','stage_board_append.sql'])await db.exec(await readFile(new URL(file,import.meta.url),'utf8'));
await db.exec('set role service_role');
const signedTestContext=Object.freeze({});
const importer=makeBoardImporter({authorizeAdmin:async ctx=>ctx===signedTestContext,loadPrivateArtifact:async id=>id===runId?{bytes,manifest}:undefined,
 appendBatch:async ({p_run,p_hash,p_rows})=>(await db.query('select public.ckq_import_verified_ai_historical_fills($1,$2,$3::jsonb) receipt',[p_run,p_hash,JSON.stringify(p_rows)])).rows[0].receipt});
await assert.rejects(importer({runId},{}),/not_authorized/);
assert.deepEqual(await importer({runId},signedTestContext),{recordCount:1,inserted:1});
assert.deepEqual(await importer({runId},signedTestContext),{recordCount:1,inserted:0});
await db.exec('set role anon');
const rows=(await db.query('select public.ckq_public_room_fills(30) a')).rows[0].a;
assert.equal(rows.length,1);assert.equal(rows[0].ticker,testFill.symbol);assert.equal(rows[0].price,testFill.rawOpenUsd);
assert.deepEqual(Object.keys(rows[0]).sort(),['currency','market_date','mode','price','role','side','ticker'].sort());
console.log(JSON.stringify({verifiedSourceAsOf:market.asOf,testOnly:true,testFill,row:rows[0],totalReplayFills:run.fills.length},null,2));
// Report only research-replay fills and inputs available on the decision date.
const signalText={above_sma20:'종가가 20일 이동평균 위',below_sma20:'종가가 20일 이동평균 아래'};
const decisions=new Map(run.decisions.map(d=>[d.id,d]));
const positions=new Map();
const centralIndex=new Map(market.dates.map((d,i)=>[d,i]));
const display=(n,d=4)=>Number.isFinite(n)?n.toFixed(d):'';
function actualOpen(symbol,i) {
 const s=market.series[symbol], j=i-s.off;
 return market.dates[i]<=s.lastReal && s.v[j]>0 && s.o[j]>0?s.o[j]:null;
}
const csv=['구분,팀원 이름,전략 방법,전략 버전,판단 사유,판단일,판단 종가,판단 20일 이동평균,판단 시 5일 등락률(%),체결일,종목,매매,체결가(USD),수량,수수료(USD),실현손익(USD),실현수익률(%),보유 거래일,같은 기간 QQQ 등락률(%),손익 상태,시세 기준일',
  ...run.fills.map(w=>{
    const d=decisions.get(w.decisionId);
    assert.ok(d&&signalText[d.reason]);
    const i=centralIndex.get(w.session), posKey=w.participant+':'+w.symbol;
    let held=null, bench=null;
    if(w.side==='buy') positions.set(posKey,i);
    if(w.side==='sell'){
      const entry=positions.get(posKey);
      assert.ok(Number.isInteger(entry)&&i>entry);
      held=i-entry;
      const q0=actualOpen('QQQ',entry),q1=actualOpen('QQQ',i);
      if(q0&&q1)bench=100*(q1/q0-1);
      positions.delete(posKey);
    }
    return ['검증용 과거 시세 재생','테스트 팀원 A','20일 이동평균 추세 · 다음 거래일 시가 체결',w.strategy,signalText[d.reason],d.session,display(d.features.close),display(d.features.sma20),display(100*d.features.change5),w.session,w.symbol,w.side==='buy'?'매수':'매도',display(w.simulatedPriceUsd,6),w.quantity,display(w.feeUsd,6),display(w.realizedNetUsd,6),w.realizedNetReturn===null?'':display(100*w.realizedNetReturn),held??'',display(bench),w.side==='sell'?'매도 확정':'매수 체결 · 손익 미확정',market.asOf].join(',');
  })].join('\r\n');
if (process.argv[3]) await writeFile(process.argv[3],'\uFEFF'+csv,{flag:'wx'});
await db.close();

if (process.argv[4]) {
 const fillsByDecision=new Map(run.fills.map(w=>[w.decisionId,w]));
 const skippedByDecision=new Map(run.skipped.map(w=>[w.decisionId,w.reason]));
 const explanations={...signalText,no_trend_change:'진입 또는 청산 조건 변화 없음',missing_or_unwarmed_history:'판단 지표 없음 또는 준비 기간'};
 const outcome={missing_next_open:'다음 거래일 관측 시가 없음',insufficient_units_or_cash:'매수 수량 또는 현금 부족',next_session_out_of_scope:'다음 거래일이 테스트 범위 밖'};
 const dCsv=['구분,팀원 이름,전략 버전,판단일,종목,판단,판단 사유,당시 종가,당시 20일평균,당시 5일 등락률(%),판단 당시 보유 중,실행 상태,체결일,시세 기준일',
   ...run.decisions.map(d=>{
     const w=fillsByDecision.get(d.id), skipped=skippedByDecision.get(d.id), x=d.features;
     return ['검증용 과거 시세 재생','테스트 팀원 A',d.strategy,d.session,d.symbol,({buy:'매수',sell:'매도',hold:'관망·유지'})[d.action],
       explanations[d.reason]||d.reason,display(x?.close),display(x?.sma20),display(x?100*x.change5:null),x?x.held?'예':'아니오':'',
       w?'다음 거래일 시가 체결':skipped?(outcome[skipped]||skipped):'주문 없음',w?.session||'',market.asOf].join(',');
   })].join('\r\n');
 await writeFile(process.argv[4],'\uFEFF'+dCsv,{flag:'wx'});
}
