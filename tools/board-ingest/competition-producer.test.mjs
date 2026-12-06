import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {produceCompetition} from './competition-producer.mjs';
import {connectCompetitionBundle,loadCompetitionBundle} from './competition-source.mjs';
const scannerBytes=await readFile(new URL('../../scripts/data.js',import.meta.url));
const expectedScannerSha256=createHash('sha256').update(scannerBytes).digest('hex');
const config={competitionId:'local-not-for-publication',from:'2026-10-01',to:'2026-12-04',symbols:['AAPL','MSFT','QQQ'],
 participants:[{id:'fixture-trend',alias:'검증용 팀원 A',strategy:'trend-v1'},
  {id:'fixture-pullback',alias:'검증용 팀원 B',strategy:'pullback-v1'}],
 initialUsd:10000,feeBps:3,slippageBps:5,publicBoardApproved:true};
const input={scannerBytes,expectedScannerSha256,config};
test('matched true opens, NY clock, costs and deterministic fills on real recorded quotes',async()=>{
 const a=await produceCompetition(input),b=await produceCompetition(input);
 assert.deepEqual(a.fillBytes,b.fillBytes);assert.equal(a.manifestSha256,b.manifestSha256);
 const {fills}=JSON.parse(a.fillBytes);
 assert.ok(fills.some(f=>f.side==='sell'));
 assert.ok(fills.some(f=>f.executedAtUtc.endsWith('T13:30:00.000Z')));
 assert.ok(fills.some(f=>f.executedAtUtc.endsWith('T14:30:00.000Z')));
 assert.ok(fills.filter(f=>f.side==='sell').every(f=>f.realizedPnlMicrosUsd===f.priceMicrosUsd*f.quantityMicros/1e6-f.feeMicrosUsd-f.entryCostMicrosUsd));
 assert.match(loadCompetitionBundle({...a,trustedManifestSha256:a.manifestSha256}).csv,/검증용 팀원 A/);
 const denied=await produceCompetition({...input,config:{...config,publicBoardApproved:false}});
 assert.throws(()=>loadCompetitionBundle({...denied,trustedManifestSha256:denied.manifestSha256}),/artifact_mismatch/);
 await assert.rejects(produceCompetition({...input,expectedScannerSha256:'a'.repeat(64)}),/digest_mismatch/);
});
test('new runner through board receiver in disposable database, exact duplicate rejected',async()=>{
 const a=await produceCompetition(input), db=new PGlite();
 try{
  for(const name of ['ledger-fixture.sql','stage_board_append.sql'])await db.exec(await readFile(new URL(name,import.meta.url),'utf8'));
  await db.exec('set role service_role');
  const w={authorizeAdmin:async x=>x==='TEST',requestAuth:'TEST',appendBatch:async ({p_run,p_hash,p_rows})=>
    (await db.query('select public.ckq_import_verified_ai_historical_fills($1,$2,$3::jsonb) receipt',[p_run,p_hash,JSON.stringify(p_rows)])).rows[0].receipt};
  const bundle={...a,trustedManifestSha256:a.manifestSha256};
  await assert.rejects(connectCompetitionBundle(bundle,{...w,requestAuth:''}),/not_authorized/);
  assert.equal((await connectCompetitionBundle(bundle,w)).receipt.inserted,a.fillCount);
  assert.equal((await connectCompetitionBundle(bundle,w)).receipt.inserted,0);
  await db.exec('set role anon');
  const list=(await db.query('select public.ckq_public_room_fills(100) fills')).rows[0].fills;
  assert.equal(list.length,Math.min(a.fillCount,60));
  assert.doesNotMatch(JSON.stringify(list),/검증용 팀원|fixture-trend/);
  console.log('Verified fills:',a.fillCount);
 }finally{await db.close();}
});

test('operator does not publish on check, bad approval, or archive error',async()=>{
 const {receiveRound}=await import('./competition-operator.mjs');
 const a=await produceCompetition(input), bundle={...a,trustedManifestSha256:a.manifestSha256};
 let posts=0, archived=0;
 const opts={approvedRunId:a.runId,serviceKey:'local-mock-only',
   archive:async csv=>{assert.match(csv,/검증용 팀원 A/);archived++;},
   fetcher:async (url,request)=>{
     assert.match(url,/ysetufmhcimqtpwvewmw.supabase.co\/rest\/v1\/rpc\/ckq_import_verified_ai_historical_fills$/);
     assert.equal(request.redirect,'error');assert.equal(archived,1);
     const data=JSON.parse(request.body);assert.equal(data.p_rows.length,a.fillCount);
     assert.doesNotMatch(request.body,/검증용 팀원/);posts++;
     return Response.json({inserted:a.fillCount});
   }};
 assert.equal((await receiveRound(bundle,opts)).published,false);
 await assert.rejects(receiveRound(bundle,{...opts,publish:true,approvedRunId:'f'.repeat(64)}),/approved_run_id_required/);
 await assert.rejects(receiveRound(bundle,{...opts,publish:true,archive:async()=>{throw Error('disk_full')}}),/disk_full/);
 assert.equal(posts,0);
 assert.equal((await receiveRound(bundle,{...opts,publish:true})).inserted,a.fillCount);
 assert.equal(posts,1);
});
