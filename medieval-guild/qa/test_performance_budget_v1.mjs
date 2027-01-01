import assert from 'node:assert';
import { evaluateBudget, bindEvidence, createPerformanceBudget, allocateFrameBudget, summarizeSeries, createTierController, VERSION } from '../modules/performance_budget_v1.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const ev = (o = {}) => ({ evidenceId: 'ev1', sceneId: 'village', revision: 1, tier: 'high',
  source: 'host-measured', sampleCount: 120, windowMs: 2000,
  measurements: { frameMsP95: 12, memoryMB: 700, drawCalls: 500, triangles: 1500000 }, ...o });

t('version', () => assert.equal(VERSION, '1.0.0'));
t('pass within budget, verified/applied false', () => {
  const r = evaluateBudget(ev()); assert.equal(r.status, 'pass');
  assert.equal(r.verified, false); assert.equal(r.applied, false); assert.equal(r.plan, null); });
t('pass-warn above 85%', () => assert.equal(
  evaluateBudget(ev({ measurements: { frameMsP95: 15, memoryMB: 700, drawCalls: 500, triangles: 1 } })).status, 'pass-warn'));
t('over frame -> plan one tier down, steps unapplied', () => {
  const r = evaluateBudget(ev({ measurements: { frameMsP95: 20, memoryMB: 700, drawCalls: 500, triangles: 1 } }));
  assert.equal(r.status, 'over-budget'); assert.equal(r.plan.targetTier, 'medium');
  assert.ok(r.plan.steps.length > 0); assert.ok(r.plan.steps.every(s => s.applied === false));
  assert.equal(r.plan.requiresHostApply, true); });
t('severe over -> minimal', () => assert.equal(evaluateBudget(ev({
  measurements: { frameMsP95: 90, memoryMB: 700, drawCalls: 500, triangles: 1 } })).plan.targetTier, 'minimal'));
t('missing metric holds unknown, never zero-pass', () => {
  const r = evaluateBudget(ev({ measurements: { frameMsP95: 1 } }));
  assert.equal(r.status, 'hold-unknown'); assert.deepEqual(r.missing, ['memoryMB', 'drawCalls', 'triangles']); });
t('insufficient samples holds', () => assert.equal(evaluateBudget(ev({ sampleCount: 5 })).status, 'hold-insufficient-evidence'));
t('short window holds', () => assert.equal(evaluateBudget(ev({ windowMs: 100 })).status, 'hold-insufficient-evidence'));
t('estimate never passes as measured', () => assert.equal(evaluateBudget(ev({ source: 'estimate' })).status, 'estimate-within'));
t('estimate over still plans but unverified', () => {
  const r = evaluateBudget(ev({ source: 'estimate', measurements: { frameMsP95: 99, memoryMB: 1, drawCalls: 1, triangles: 1 } }));
  assert.equal(r.status, 'estimate-over'); assert.equal(r.verified, false); });
t('self-claimed verified rejected', () => assert.equal(evaluateBudget(ev({ verified: true })).ok, false));
t('self-claimed applied rejected', () => assert.equal(evaluateBudget(ev({ applied: true })).ok, false));
t('NaN/Infinity/negative rejected', () => { for (const v of [NaN, Infinity, -1])
  assert.equal(evaluateBudget(ev({ measurements: { frameMsP95: v, memoryMB: 1, drawCalls: 1, triangles: 1 } })).ok, false); });
t('over hard cap rejected', () => assert.equal(evaluateBudget(ev({
  measurements: { frameMsP95: 1, memoryMB: 999999, drawCalls: 1, triangles: 1 } })).ok, false));
t('fractional drawCalls rejected', () => assert.equal(evaluateBudget(ev({
  measurements: { frameMsP95: 1, memoryMB: 1, drawCalls: 1.5, triangles: 1 } })).ok, false));
t('extra key rejected', () => assert.equal(evaluateBudget(ev({ evil: 1 })).ok, false));
t('getter never invoked', () => { let hit = false; const o = ev();
  Object.defineProperty(o, 'tier', { enumerable: true, get() { hit = true; return 'high'; } });
  assert.equal(evaluateBudget(o).ok, false); assert.equal(hit, false); });
t('proxy fails closed', () => assert.equal(evaluateBudget(new Proxy(ev(), {
  getOwnPropertyDescriptor() { throw new Error('trap'); } })).ok, false));
t('class instance rejected', () => { class E {} ; assert.equal(evaluateBudget(Object.assign(new E(), ev())).ok, false); });
t('bad tier/id/revision rejected', () => { assert.equal(evaluateBudget(ev({ tier: '__proto__' })).ok, false);
  assert.equal(evaluateBudget(ev({ evidenceId: '' })).ok, false);
  assert.equal(evaluateBudget(ev({ revision: 1.5 })).ok, false); });
t('digest binds measurements (swap changes digest)', () => {
  const a = evaluateBudget(ev()), b = evaluateBudget(ev({ measurements: { frameMsP95: 12, memoryMB: 701, drawCalls: 500, triangles: 1500000 } }));
  assert.notEqual(a.digest, b.digest); });
t('output deeply frozen', () => { const r = evaluateBudget(ev({ measurements: { frameMsP95: 99, memoryMB: 1, drawCalls: 1, triangles: 1 } }));
  assert.ok(Object.isFrozen(r) && Object.isFrozen(r.plan) && Object.isFrozen(r.plan.steps)); });
t('bind: exact host record matches, still unverified', () => {
  const r = evaluateBudget(ev());
  const b = bindEvidence(r, { evidenceId: r.evidenceId, sceneId: r.sceneId, revision: r.revision,
    tier: r.tier, digest: r.digest, authority: 'host-ledger' });
  assert.equal(b.status, 'host-record-matched'); assert.equal(b.verified, false); });
t('bind: omitted field is mismatch', () => { const r = evaluateBudget(ev());
  assert.equal(bindEvidence(r, { evidenceId: r.evidenceId, authority: 'host-ledger' }).ok, false); });
t('bind: forged authority rejected', () => { const r = evaluateBudget(ev());
  assert.equal(bindEvidence(r, { evidenceId: r.evidenceId, sceneId: r.sceneId, revision: r.revision,
    tier: r.tier, digest: r.digest, authority: 'self' }).ok, false); });
t('bind: digest mismatch rejected', () => { const r = evaluateBudget(ev());
  assert.equal(bindEvidence(r, { evidenceId: r.evidenceId, sceneId: r.sceneId, revision: r.revision,
    tier: r.tier, digest: '0000000000000000', authority: 'host-ledger' }).ok, false); });
t('ledger: exact replay flagged, no conflict', () => { const L = createPerformanceBudget();
  assert.equal(L.evaluate(ev()).replay, false); assert.equal(L.evaluate(ev()).replay, true); });
t('ledger: same revision different evidence conflicts', () => { const L = createPerformanceBudget();
  L.evaluate(ev()); assert.equal(L.evaluate(ev({ evidenceId: 'ev2' })).code, 'revision-conflict'); });
t('ledger: revision regression rejected', () => { const L = createPerformanceBudget();
  L.evaluate(ev({ revision: 5 })); assert.equal(L.evaluate(ev({ revision: 4 })).code, 'revision-regression'); });
t('ledger: serialize/restore roundtrip + restore regression rejected', () => {
  const L = createPerformanceBudget(); L.evaluate(ev({ revision: 3 }));
  const s = L.serialize(); const M = createPerformanceBudget();
  assert.equal(M.restore(s).ok, true); assert.equal(M.evaluate(ev({ revision: 3 })).replay, true);
  assert.equal(M.restore({ module: 'performance_budget_v1', version: '1.0.0', lastRevision: 1, lastDigest: '0123456789abcdef', lastEvidenceId: 'x' }).code, 'restore-regression'); });
t('ledger: forged snapshot rejected, state unchanged', () => { const L = createPerformanceBudget();
  L.evaluate(ev({ revision: 2 }));
  assert.equal(L.restore({ module: 'performance_budget_v1', version: '1.0.0', lastRevision: 9, lastDigest: null, lastEvidenceId: null }).ok, false);
  assert.equal(L.serialize().lastRevision, 2); });
t('ledger: dispose fences evaluate/restore', () => { const L = createPerformanceBudget(); L.dispose();
  assert.equal(L.evaluate(ev()).code, 'disposed'); });
t('boundary: exactly at budget passes (warn), +epsilon over', () => {
  const at = evaluateBudget(ev({ measurements: { frameMsP95: 16.7, memoryMB: 1024, drawCalls: 800, triangles: 2500000 } }));
  assert.equal(at.status, 'pass-warn');
  const over = evaluateBudget(ev({ measurements: { frameMsP95: 16.71, memoryMB: 1, drawCalls: 1, triangles: 1 } }));
  assert.equal(over.status, 'over-budget'); });

t('alloc: valid shares sum with headroom', () => { const r = allocateFrameBudget({tier:'high',shares:{simulation:.3,animation:.2,render:.35,ui:.05,reserve:.05}});
  assert.equal(r.ok,true); assert.equal(r.headroomShare,0.05); assert.ok(r.parts.render>0); });
t('alloc: over-allocated rejected', () => assert.equal(allocateFrameBudget({tier:'high',shares:{simulation:.5,animation:.5,render:.5,ui:0,reserve:0}}).code,'frame-over-allocated'));
t('alloc: omitted part rejected not zero', () => assert.equal(allocateFrameBudget({tier:'high',shares:{simulation:.3}}).ok,false));
t('alloc: NaN/negative/extra rejected', () => { for (const v of [NaN,-.1,2]) assert.equal(allocateFrameBudget({tier:'high',shares:{simulation:v,animation:0,render:0,ui:0,reserve:0}}).ok,false); });
t('series: counts and worst ratios', () => { const r = summarizeSeries([ev({revision:1}),ev({revision:2,measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}})]);
  assert.equal(r.ok,true); assert.equal(r.counts.pass,1); assert.equal(r.counts['over-budget'],1); assert.ok(r.worstRatios.frameMsP95>1); });
t('series: empty/hole/invalid row/order rejected', () => { assert.equal(summarizeSeries([]).ok,false);
  assert.equal(summarizeSeries([ev({revision:2}),ev({revision:2})]).ok,false);
  assert.equal(summarizeSeries([ev(),{bad:1}]).ok,false);
  const hole=[ev()]; hole.length=2; assert.equal(summarizeSeries(hole).ok,false); });
t('controller: downgrade only after streak, no flap on single over', () => {
  const c = createTierController({tier:'high',downAfter:3,upAfter:2});
  const over = r => ev({revision:r,evidenceId:'e'+r,measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  assert.equal(c.observe(over(1)).action,'keep'); assert.equal(c.observe(over(2)).action,'keep');
  const d=c.observe(over(3)); assert.equal(d.action,'downgrade-plan'); assert.equal(d.tier,'medium'); assert.equal(d.applied,false); });
t('controller: pass breaks over streak', () => { const c=createTierController({tier:'high',downAfter:2,upAfter:5});
  const over=r=>ev({revision:r,evidenceId:'e'+r,measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  c.observe(over(1)); c.observe(ev({revision:2,evidenceId:'e2'}));
  assert.equal(c.observe(over(3)).action,'keep'); });
t('controller: upgrade after sustained headroom only', () => { const c=createTierController({tier:'low',downAfter:3,upAfter:2});
  const easy=r=>ev({revision:r,evidenceId:'e'+r,tier:'low',measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}});
  assert.equal(c.observe(easy(1)).action,'keep'); const u=c.observe(easy(2));
  assert.equal(u.action,'upgrade-plan'); assert.equal(u.tier,'medium'); });
t('controller: replay does not advance streak', () => { const c=createTierController({tier:'high',downAfter:2});
  const o=ev({measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  c.observe(o); assert.equal(c.observe(o).status,'replay-no-change'); assert.equal(c.state().overStreak,1); });
t('controller: invalid config rejected', () => { assert.equal(createTierController({tier:'nope'}).ok,false);
  assert.equal(createTierController({downAfter:0}).ok,false); });
t('controller: dispose fences', () => { const c=createTierController({}); c.dispose(); assert.equal(c.observe(ev()).code,'disposed'); });

console.log(`QA ${n}/${n} PASS`);
