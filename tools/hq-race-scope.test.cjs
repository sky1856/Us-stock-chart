const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');
const { readFileSync } = require('node:fs');
const root = require('node:path').resolve(__dirname, '..');
function fixture({ isAdmin = true } = {}) {
  const clone = structuredClone;
  const guest = { name: '게스트1', balance: 1000, pnl: 471, deposit: 23900, loan: 520, invest_val: 420, note:'게스트 메모', company:'회사', look:'fit1', office:'office1', crew_stats:{worker:{lv:5}} };
  const data = new Map([[guest.name,clone(guest)], ['게스트2',{name:'게스트2',balance:3000}]]);
  const ledger = { bank: { loan: 520, dep: 23900, hist: [{ loan: 520 }] }, owned: {fit1:1}, company:'회사', cookie:'opaque' };
  const writes = [], seen = [], attrs = new Map(), clicks = [], toasts = [];
  const btn = { getAttribute:k=>attrs.get(k), setAttribute:(k,v)=>attrs.set(k,v), removeAttribute:k=>attrs.delete(k), classList:{add(){},remove(){},toggle(){}} };
  let deny, c;
  const options = {
    window: {}, document: {
      querySelector(s) { return s === '[data-race-reset]' ? btn : null },
      querySelectorAll() { return []; },
      addEventListener(type, f) { if(type === 'click') clicks.push(f); }
    }, localStorage: {getItem(){return null;},setItem(){},removeItem(){throw Error('unexpected wallet mutation');}},
    SHOP: ledger, LB: {rows:[guest], allRows:[guest], busy:false}, HQ_STAFF: [], HQ_SIM_ORDER: ['직원'], LB_TABLE:'mock', SB_URL:'https://test.invalid', SB_KEY:'fake',
    hqNum: Number, esc:String, quizToday:()=> '2026-12-05', adminMode:()=>isAdmin,
    hqToast:m=>toasts.push(m), hqDisplayPersonName:String, isChairRow:()=>false, normName:String, lbRankRows:a=>a, lbName:()=>guest.name,
    rowNet:r=>r.balance+(r.deposit||0)-(r.loan||0)+(r.invest_val||0),
    setTimeout:()=>1, clearTimeout(){}, shopSave(){throw Error('unexpected wallet mutation');},
    async fetch(u, req) {
      const url=new URL(u), method=req?.method||'GET';
      seen.push(method);
      if (deny===method) return {ok:false};
      if(method === 'POST') {
        const patch=JSON.parse(req.body); writes.push(patch);
        // PostgREST bulk writes require identical keys.
        if (Array.isArray(patch)) {
          assert.ok(patch.every(row=>Object.keys(row).sort().join(',')===Object.keys(patch[0]).sort().join(',')));
          for(const row of patch) data.set(row.name,clone(row));
        }
        return {ok:true};
      }
      if(method === 'DELETE') { data.clear(); return {ok:true}; }
      return {ok:true, json:()=>clone(url.searchParams.has('name') ? [...data.values()].filter(x=>x.name==='__race__') : [...data.values()])};
    }
  };
  c=createContext(options);
  for(const f of ['hq_admin_wallet','hq_race_sim']) runInContext(readFileSync(root+'/hq/js/'+f+'.js','utf8'),c);
  const uiSource = readFileSync(root+'/hq/js/hq_race_sim.js','utf8');
  const bootStart = uiSource.indexOf("document.addEventListener('click', function (e) {", uiSource.indexOf('(window.__HQ_BOOT'));
  const bootEnd = uiSource.indexOf('  ADM_RACE = { pick: null };',bootStart);
  runInContext(uiSource.slice(bootStart,bootEnd),c);
  c.RACE_MARK='[대회 초기화]'; c.RACE_ROW='__race__'; c.ADM_SIM={months:3}; c.simPicked=()=>true; c.simRow=n=>({...c.raceMarkRow('simulated'),name:n,balance:9999});
  c.lbDelQuery=q=>c.fetch(c.SB_URL+'/rest/v1/mock'+q,{method:'DELETE'});
  c.lbPaint=()=>{};
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const original=clone(ledger);
  const denyMethod=method=>deny=method;
  function click(kind) {
    clicks.forEach(f=>f({target:{closest:s=>s===kind?btn:null},preventDefault(){},stopPropagation(){}}));
  }
  return {c,data,guest,ledger,original,writes,seen,toasts,flush,denyMethod,btn,click};
}
test('OFF changes only the shared control row; a fresh read keeps the saved guest visible outside ranking',async()=>{
  const f=fixture(), {c,data,guest,ledger,original,writes,flush}=f;
  assert.equal(await c.raceResetNow('rank'),true); await flush();
  assert.deepEqual(writes.flat().map(x=>x.name),['__race__']);
  assert.equal(c.lbCompetitionRows().length,0);
  assert.equal(c.LB.rows.length,2);
  assert.deepEqual(data.get(guest.name),guest);
  assert.deepEqual(ledger,original);
  c.LB.racePaused=false; c.lbLoad(); await flush();
  assert.equal(c.lbCompetitionRows().length,0);
  assert.equal(await c.runAdmSim(),true); await flush();
  assert.deepEqual(Array.from(c.lbCompetitionRows(),r=>r.name),['게스트1','직원','게스트2']);
  assert.deepEqual(writes.at(-1).map(r=>r.name),['직원','__race__']);
  assert.deepEqual(data.get(guest.name),guest);
  assert.deepEqual(ledger,original);
});
test('failed OFF write and rejected ON delete leave profiles and wallet intact',async()=>{
  const {c,data,guest,ledger,original,denyMethod}=fixture();
  denyMethod('POST');
  assert.equal(await c.raceResetNow('rank'),false);
  assert.deepEqual(data.get(guest.name),guest);
  assert.equal(c.lbCompetitionRows().length,1);
  denyMethod('DELETE');
  assert.equal(await c.raceResetNow('all'),false);
  assert.deepEqual(data.get(guest.name),guest);
  assert.deepEqual(ledger,original);
});
test('ON removes server rows, not browser storage; later simulation cannot restore deleted rows',async()=>{
  const {c,data,ledger,original,flush}=fixture();
  assert.equal(await c.raceResetNow('all'),true); await flush();
  assert.deepEqual([...data.keys()],['__race__']);
  assert.deepEqual(ledger,original);
  assert.equal(await c.runAdmSim(),true); await flush();
  assert.deepEqual(Array.from(c.lbCompetitionRows(),r=>r.name),['직원']);
});
test('unprivileged callers send no reset or simulation request',async()=>{
  const {c,seen}=fixture({isAdmin:false});
  await c.raceResetNow('all'); await c.runAdmSim();
  assert.equal(seen.length,0);
});
test('failed simulation leaves leaderboard paused and all preserved guest rows intact',async()=>{
  const {c,data,guest,denyMethod,flush}=fixture();
  assert.equal(await c.raceResetNow('rank'),true); await flush();
  denyMethod('POST');
  assert.equal(await c.runAdmSim(),false);
  assert.equal(c.lbCompetitionRows().length,0);
  assert.deepEqual(data.get(guest.name),guest);
});

test('switching OFF to ON disarms confirmation; first ON click cannot delete',async()=>{
  const {seen,btn,click,flush,data}=fixture();
  click('[data-race-reset]');
  assert.equal(btn.getAttribute('data-armed-scope'),'rank');
  click('[data-race-scope-tg]');
  assert.equal(btn.getAttribute('data-armed'),undefined);
  click('[data-race-reset]');
  assert.equal(btn.getAttribute('data-armed-scope'),'all');
  assert.equal(seen.includes('DELETE'),false);
  click('[data-race-reset]');
  await flush();
  assert.equal(seen.filter(x=>x==='DELETE').length,1);
  assert.deepEqual([...data.keys()],['__race__']);
});
