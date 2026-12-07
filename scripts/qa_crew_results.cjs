// Read-only regression for the company results source: node scripts/qa_crew_results.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = new Map();
const context = vm.createContext({localStorage:{
  getItem: key => data.get(key) ?? null,
  setItem: () => assert.fail('results must not write to storage')
}});
const script = fs.readFileSync(path.join(__dirname,'../hq/js/hq_crew_strategy_paper.js'),'utf8');
vm.runInContext(script,context);
const api = context.CKQ_CREW_PAPER;
const crew = 'sh_rebound', date = '2026-12-04', member = 'p1';
const key = [member,crew,date].join('|');
const sale = {symbol:'MSFT',side:'sell',fillDate:date,price:483.04,units:4,netPnl:-3.15};
const rec = {ok:true,personId:member,crewKey:crew,barDate:date,settlement:api.CONTRACT.settlement,
  gameBuffApplied:false,qqqFallbackUsed:false,fills:[sale,{...sale,side:'buy'},{...sale,fillDate:'2026-12-07'}]};
const otherDay = '2026-12-07';
const idleKey = [member,crew,otherDay].join('|');
const otherMember = ['p2',crew,date].join('|');
data.set(api.DAY_KEY,JSON.stringify({v:1,order:[key,key,idleKey,otherMember],days:{
  [key]:rec,[idleKey]:{...rec,barDate:otherDay,fills:[]},[otherMember]:{...rec,personId:'p2',gameBuffApplied:true}
}}));
const rows = api.settledSells(member,crew);
assert.equal(rows.length,1);
assert.equal(rows[0].netPnl,-3.15);
assert.equal(rows[0].date,date);
assert.equal(rows[0].symbol,'MSFT');
assert.equal(api.settledSells('p2',crew).length,0);
assert.equal(api.settledSells('p3',crew).length,0);
assert.equal(api.settledSells(member,'sh_breakout').length,0);
data.delete(api.DAY_KEY);
assert.equal(api.settledSells(member,crew).length,0);
console.log('Crew results: sell only, no double counting, correct account and strategy, read-only.');
