import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildCompetitionScorecard as score} from './competition-scorecard.mjs';
const config={participants:[{id:'private-team',alias:'시범 팀'}],symbols:['A','B','C'],initialUsd:100};
const row=(symbol,equity)=>({participant:'private-team',symbol,initialUsd:33.33,closingUnits:0,closingEquityUsd:equity,realizedNetUsd:0});
const replay=(summary,fills=[])=>({summary,fillCount:fills.length,fillBytes:new TextEncoder().encode(JSON.stringify({fills}))});
test('retains the unspent starting cent and provides zero-trade mark without inventing a fill',()=>{
 const x=score(replay([row('A',33.33),row('B',33.33),row('C',33.33)]),config);
 assert.deepEqual(x.teams,[{team_name:'시범 팀',buys:0,sells:0,realized_usd:0,ending_usd:100,return_pct:0}]);
});
test('never estimates missing close, unknown team, or missing symbol',()=>{
 assert.equal(score(replay([row('A',null),row('B',33.33),row('C',33.33)]),config).teams[0].return_pct,null);
 assert.throws(()=>score(replay([row('A',null),row('B',33.33)]),config),/incomplete_scorecard_symbol_scope/);
 assert.throws(()=>score(replay([row('A',33.33),row('B',33.33),row('C',33.33)],
  [{teamId:'other',symbol:'A',side:'buy'}]),config),/scorecard_fill_scope_mismatch/);
});
test('uses exact fill sums and rejects discrepancy between recorded sale and summary',()=>{
 const rows=[{...row('A',35.08),realizedNetUsd:1.75},row('B',33.33),row('C',33.33)];
 const fills=[{teamId:'private-team',symbol:'A',side:'buy'},{teamId:'private-team',symbol:'A',side:'sell',realizedPnlMicrosUsd:1750000}];
 assert.deepEqual(score(replay(rows,fills),config).teams[0],
  {team_name:'시범 팀',buys:1,sells:1,realized_usd:1.75,ending_usd:101.75,return_pct:1.75});
 fills[1].realizedPnlMicrosUsd=0;
 assert.throws(()=>score(replay(rows,fills),config),/scorecard_realized_mismatch/);
});
