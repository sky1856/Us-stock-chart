import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as short from '../js/hq_crew_short_paper.mjs';
import * as legend from '../js/hq_crew_chart_legend.mjs';
const root={}; root.window=root;vm.createContext(root);
vm.runInContext(fs.readFileSync(new URL('../ckq_market.js',import.meta.url),'utf8'),root);
vm.runInContext(fs.readFileSync(new URL('../js/hq_crew_strategy_paper.js',import.meta.url),'utf8'),root);
const engine=root.CKQ_CREW_PAPER,bars=root.CKQ_CREW_BARS;
assert.equal(engine.install({short,legend}).ok,true);
test('existing analyst grades keep their card but use identical causal 20/60 rules',()=>{
 for(const ticker of ['AAPL','MSFT','NVDA','QQQ']){
  const x=bars.symbols[ticker];
  const rows=bars.dates.map((date,i)=>({date,open:x.o[i],close:x.c[i],high:x.h[i],low:x.l[i],volume:x.v[i]}));
  const opt={from:rows[59].date,to:rows.at(-1).date,capital:10000};
  const base=engine.run('analyst',ticker,rows,opt);
  assert.ok(base.fills.length>0);
  const mean=(a,b)=>rows.slice(a,b).reduce((s,r)=>s+r.close,0)/(b-a);
  for(const f of base.fills){
   const i=f.decisionBar;
   assert.equal(f.fillBar,i+1);
   assert.equal(f.observedOpen,rows[i+1].open);
   assert.equal(f.price,rows[i+1].open*(f.side==='buy'?1.0005:.9995));
   if(f.side==='buy')assert.ok(rows[i].close>mean(i-19,i+1)&&rows[i].close>mean(i-59,i+1));
   else assert.ok(rows[i].close<mean(i-19,i+1));
  }
  for(const k of ['hl_analyst3','hl_analyst5','hl_analyst7']){
   const other=engine.run(k,ticker,rows,opt);
   assert.equal(JSON.stringify(other.fills),JSON.stringify(base.fills));
  }
  const prefix=engine.run('analyst',ticker,rows.slice(0,-10),{...opt,to:rows.at(-11).date});
  assert.equal(JSON.stringify(prefix.fills),JSON.stringify(base.fills.filter(f=>f.fillDate<=rows.at(-11).date)));
 }
 assert.equal(engine.roster().length,12);
});
test('analyst settlement never pays for a session preceding hire or rollout',()=>{
 const head=bars.dates.at(-1);
 const off=engine.settleDay('new','analyst',{capital:10000,barDate:head,analystAfter:head,record:false});
 assert.equal(off.ok,true);assert.equal(off.fills.length,0);assert.equal(off.realized,0);
 const old=engine.settleDay('isolated-only','analyst',{capital:10000,barDate:head,analystAfter:bars.dates[62]});
 assert.equal(old.ok,true);
 assert.equal(engine.settleDay('isolated-only','analyst',{capital:10000,barDate:head,analystAfter:bars.dates[62]}).duplicate,true);
});
