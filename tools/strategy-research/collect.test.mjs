import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {collect} from './collect.mjs';
const base={dates:Array.from({length:28},(_,i)=>'2026-01-'+String(i+1).padStart(2,'0')),asOf:'2026-01-28',
  tickers:[{t:'AAPL',r:1}],series:{AAPL:{off:0,lastReal:'2026-01-28',v:Array(28).fill(42),
    c:Array.from({length:28},(_,i)=>i<22?100+i:120-(i-22)*10),
    o:Array.from({length:28},(_,i)=>101+i)}}};
const cfg={simulationId:'test',from:'2026-01-20',to:'2026-01-28',symbols:['AAPL'],initialUsd:10000,feeBps:3,slippageBps:5,
  participants:[{id:'trial',strategy:'trend-v1'}]};
const prov={source:'test'};
test('uses next session open, records hold and realized net only on sell',()=>{
  const r=collect(base,cfg,prov);
  assert.equal(r.decisions.length,9);
  assert(r.decisions.some(x=>x.action==='hold'));
  const [a,b]=r.fills;
  assert.equal(a.side,'buy');
  assert.equal(a.session,'2026-01-21');
  assert.equal(a.rawOpenUsd,121);
  assert.equal(a.realizedNetUsd,null);
  assert.equal(b.side,'sell');
  assert.equal(b.quantity,a.quantity);
  assert.equal(r.summary[0].realizedNetUsd,b.realizedNetUsd);
  assert.equal(r.summary[0].unrealizedNetUsd,0);
  assert(Math.abs(b.realizedNetUsd-((b.simulatedPriceUsd-a.simulatedPriceUsd)*a.quantity-a.feeUsd-b.feeUsd))<1e-8);
});
test('future mutations do not affect previous decisions and fills',()=>{
  const changed=structuredClone(base);
  changed.series.AAPL.c[24]=1000;
  changed.series.AAPL.o[24]=1000;
  const before=r=>[r.decisions.filter(x=>x.session<'2026-01-25'),r.fills.filter(x=>x.session<'2026-01-25')];
  assert.deepEqual(before(collect(base,cfg,prov)),before(collect(changed,cfg,prov)));
});
test('missing bar is not filled, and missing close does not masquerade as observed',()=>{
  const changed=structuredClone(base);
  changed.series.AAPL.v[20]=0;
  const r=collect(changed,cfg,prov);
  assert(!r.fills.some(x=>x.session==='2026-01-21'));
  assert.equal(r.skipped[0].reason,'missing_next_open');
  assert.equal(r.decisions[1].features,null);
});
test('exact repeat stable and two runs never overwrite each other',()=>{
  const a=collect(base,cfg,prov);
  assert.deepEqual(a,collect(base,cfg,prov));
  assert.notEqual(a.manifest.runId,collect(base,{...cfg,simulationId:'next'},prov).manifest.runId);
});
test('bad date and unsupported instruments are rejected',()=>{
  assert.throws(()=>collect(base,{...cfg,to:'2026-02-30'},prov),/invalid_period/);
  assert.throws(()=>collect(base,{...cfg,symbols:['BTC-USD']},prov),/unsupported/);
});
test('scanner market snapshot sample', {skip:!process.env.CKQ_TEST_MARKET},()=>{
  const m=JSON.parse(readFileSync(process.env.CKQ_TEST_MARKET,'utf8'));
  const r=collect(m,{...cfg,from:m.dates.at(-60),to:m.dates.at(-1),symbols:['AAPL','MSFT','NVDA','QQQ'],
    participants:[...cfg.participants,{id:'p',strategy:'pullback-v1'},{id:'q',strategy:'benchmark-v1'}]},prov);
  const indexes=new Map(m.dates.map((d,i)=>[d,i]));
  assert.equal(r.decisions.length,720);
  assert(r.fills.length>12);
  const ids=new Map(r.decisions.map(d=>[d.id,d]));
  for(const f of r.fills){
    const index=indexes.get(f.session);
    assert.equal(indexes.get(ids.get(f.decisionId).session)+1,index);
    assert.equal(f.rawOpenUsd,m.series[f.symbol].o[index]);
  }
  console.log('scanner decisions/fills/skipped:',r.decisions.length,r.fills.length,r.skipped.length);
});

test('open positions report unrealized separately; missing final close stays null',()=>{
  const cfg2={...cfg,to:'2026-01-23',participants:[{id:'trial',strategy:'benchmark-v1'}]};
  const changed=structuredClone(base), r=collect(changed,cfg2,prov), buy=r.fills[0];
  assert.equal(r.summary[0].realizedNetUsd,0);
  assert(Math.abs(r.summary[0].unrealizedNetUsd-(buy.quantity*changed.series.AAPL.c[22]-buy.simulatedPriceUsd*buy.quantity-buy.feeUsd))<1e-8);
  changed.series.AAPL.c[22]=null;
  assert.equal(collect(changed,cfg2,prov).summary[0].unrealizedNetUsd,null);
});
