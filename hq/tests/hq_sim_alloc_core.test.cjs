'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const corePath = require.resolve('../js/hq_sim_alloc_core.js');
const { preview } = require(corePath);

function plan(total, weights) {
  const teamCents = Object.entries(weights).map(([id,bps]) =>
    Object.freeze({id,bps,cents:Math.floor(total*bps/10000)}));
  return Object.freeze({teamCents:Object.freeze(teamCents),cashCents:total-teamCents.reduce((p,m)=>p+m.cents,0)});
}

const allocation = plan(101,{a:5000,b:3000});
const orders = Object.freeze([['a',100],['a',60],['b',25],['b',5],['unknown',1],['a',-1]].map(
  ([id,amountCents])=>Object.freeze({id,amountCents})));
const answer = preview({totalCents:101,allocation,orders,orderLimitCents:40});
assert.deepEqual(answer.orders.map(x=>x.filledCents),[40,10,25,5,0,0]);
assert.deepEqual(answer.orders.map(x=>x.status),['partial','partial','filled','filled','skipped','skipped']);
assert.equal(answer.spentCents,80);
assert.equal(answer.reservedCashCents,21);
assert.equal(answer.cashCents,21);
assert.deepEqual(answer.orders[0].limits,['order_cap','member_cap','cash_cap']);
assert.deepEqual(answer.orders[4].limits,['unknown_member']);
assert.deepEqual(answer.orders[5].limits,['invalid_order']);
assert.equal(preview({totalCents:101,allocation}).cashCents,101);
assert.equal(preview({totalCents:0,allocation:plan(0,{a:10000}),orders}).spentCents,0);
assert.equal(preview({totalCents:100,allocation:plan(100,{}),orders}).cashCents,100);
assert.equal(preview({totalCents:101,allocation,orders,orderLimitCents:0}).spentCents,0);
assert.equal(preview({totalCents:1e11,allocation:plan(1e11,{a:9999,b:1})}).cashCents,1e11);
assert.throws(()=>preview({totalCents:1e11+1,allocation}),/invalid_total/);
assert.throws(()=>preview({totalCents:100,allocation:{teamCents:[{id:'a',bps:5000,cents:51}],cashCents:49}}),/invalid_member/);
assert.throws(()=>preview({totalCents:100,allocation:{teamCents:[{id:'a',bps:0,cents:0},{id:'a',bps:0,cents:0}],cashCents:100}}),/invalid_member/);
assert.throws(()=>preview({totalCents:100,allocation:{teamCents:Array(2),cashCents:100}}),/invalid_member/);
assert.throws(()=>preview({totalCents:100,allocation:{teamCents:[{id:'a',bps:8000,cents:80},{id:'b',bps:5000,cents:50}],cashCents:0}}),/allocation_mismatch/);
assert.throws(()=>preview({totalCents:101,allocation:{...allocation,cashCents:0}}),/allocation_mismatch/);
assert.throws(()=>preview({totalCents:101,allocation,orderLimitCents:-1}),/invalid_order_limit/);
assert.throws(()=>preview({totalCents:101,allocation,orders:Array(10001)}),/invalid_orders/);

for (let i=1;i<=280;i++) {
  const total = 1000+i*754, cap=i*3;
  const a = plan(total,{x:i%19*220,y:i%17*210,z:17});
  const result=preview({totalCents:total,allocation:a,orders:Array.from({length:57},(_,j)=>({
    id:j%5===0?'z':j%2?'x':'y',amountCents:(43*i*j)%4000+1})),orderLimitCents:cap});
  assert.ok(result.cashCents>=a.cashCents);
  assert.equal(result.spentCents+result.cashCents,total);
  assert.equal(result.members.reduce((p,m)=>p+m.remainingCents,0),result.availableCents);
  for (const m of result.members) assert.equal(m.spentCents+m.remainingCents,m.budgetCents);
  for (const o of result.orders) assert.ok(o.filledCents<=Math.min(o.requestedCents,cap));
}

const deny = () => { throw Error('attempted side effect'); };
const browser = {window:{},fetch:deny};
for (const key of ['localStorage','sessionStorage','SHOP','LB','shopSave','lbPush']) {
  Object.defineProperty(browser,key,{get:deny,set:deny});
}
vm.runInNewContext(fs.readFileSync(corePath,'utf8'),browser);
const local = browser.window.ckqSimAllocation.preview({totalCents:101,allocation,orders});
assert.equal(local.cashCents,21);
console.log('HQ allocation preview: validation, 280 budget/property cases, and storage/network isolation passed.');
