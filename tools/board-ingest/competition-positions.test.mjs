import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {produceCompetition} from './competition-producer.mjs';
import {loadCompetitionBundle} from './competition-source.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const scannerBytes=await readFile(new URL('../../scripts/data.js',import.meta.url));
const x=await produceCompetition({scannerBytes,expectedScannerSha256:sha(scannerBytes),config:{
 competitionId:'local-position-audit',from:'2026-10-01',to:'2026-12-04',symbols:['AAPL','MSFT'],
 participants:[{id:'test-ai',alias:'검증',strategy:'trend-v1'}],initialUsd:10000,feeBps:3,slippageBps:5,publicBoardApproved:true
}});
const fills=JSON.parse(x.fillBytes).fills;
const sale=fills.find(f=>f.side==='sell');
assert.ok(sale);
const originalBuy=fills.find(f=>f.side==='buy'&&f.symbol===sale.symbol&&f.marketDate<sale.marketDate);
assert.ok(originalBuy);
function verify(rows){
 const fillBytes=Buffer.from(JSON.stringify({...JSON.parse(x.fillBytes),fills:rows}));
 const manifestBytes=Buffer.from(JSON.stringify({...JSON.parse(x.manifestBytes),fillCount:rows.length,artifactSha256:sha(fillBytes)}));
 return loadCompetitionBundle({manifestBytes,fillBytes,scannerBytes,trustedManifestSha256:sha(manifestBytes)});
}
test('valid matched closes and open ending positions pass; receiver accepts file order independently',()=>{
 assert.equal(verify(fills).manifest.fillCount,x.fillCount);
 assert.equal(verify([...fills].reverse()).manifest.fillCount,x.fillCount);
});
test('reject missing buy even if sell price and net arithmetic are internally consistent',()=>{
 assert.throws(()=>verify(fills.filter(f=>f!==originalBuy)),/verified_matching_buy_required/);
});
test('reject altered cost basis with correspondingly altered reported realized pnl',()=>{
 assert.throws(()=>verify(fills.map(f=>f===sale?{...f,entryCostMicrosUsd:f.entryCostMicrosUsd+1000,realizedPnlMicrosUsd:f.realizedPnlMicrosUsd-1000}:f)),/verified_entry_cost_mismatch/);
});
test('reject one-micro realized difference and duplicate opening fill',()=>{
 assert.throws(()=>verify(fills.map(f=>f===sale?{...f,realizedPnlMicrosUsd:f.realizedPnlMicrosUsd+1}:f)),/verified_realized_pnl_mismatch/);
 assert.throws(()=>verify([...fills,{...originalBuy,executionId:'duplicate-test-execution'}]),/multiple_fills_same_open/);
});
