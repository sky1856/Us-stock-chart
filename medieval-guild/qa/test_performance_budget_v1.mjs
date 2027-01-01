import assert from 'node:assert';
import { evaluateBudget, bindEvidence, createPerformanceBudget, allocateFrameBudget, summarizeSeries, createTierController, VERSION } from '../modules/performance_budget_v1.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const ev = (o = {}) => { const rev = o.revision ?? 1;
  return { evidenceId: 'ev1', sceneId: 'village', generation: 1, revision: rev, tier: 'high',
  source: 'host-measured', sampleCount: 120, windowMs: 2000,
  windowStartMs: (rev - 1) * 2000, windowEndMs: rev * 2000,
  measurements: { frameMsP95: 12, memoryMB: 700, drawCalls: 500, triangles: 1500000 }, ...o }; };
const ackFor = d => ({ decisionId: d.decisionId, sceneId: d.sceneId, generation: d.generation,
  fromTier: d.fromTier, toTier: d.toTier, authority: 'host-applied' });

t('version', () => assert.equal(VERSION, '1.1.0'));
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
t('short window holds', () => assert.equal(evaluateBudget(ev({ windowMs: 100, windowStartMs: 0, windowEndMs: 100 })).status, 'hold-insufficient-evidence'));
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
  const b = bindEvidence(r, { evidenceId: r.evidenceId, sceneId: r.sceneId, generation: r.generation,
    revision: r.revision, tier: r.tier, windowStartMs: r.windowStartMs, windowEndMs: r.windowEndMs,
    digest: r.digest, authority: 'host-ledger' });
  assert.equal(b.status, 'host-record-matched'); assert.equal(b.verified, false); });
t('bind: omitted field is mismatch', () => { const r = evaluateBudget(ev());
  assert.equal(bindEvidence(r, { evidenceId: r.evidenceId, authority: 'host-ledger' }).ok, false); });
t('bind: forged authority rejected', () => { const r = evaluateBudget(ev());
  assert.equal(bindEvidence(r, { evidenceId: r.evidenceId, sceneId: r.sceneId, generation: r.generation,
    revision: r.revision, tier: r.tier, windowStartMs: r.windowStartMs, windowEndMs: r.windowEndMs,
    digest: r.digest, authority: 'self' }).ok, false); });
t('bind: digest mismatch rejected', () => { const r = evaluateBudget(ev());
  assert.equal(bindEvidence(r, { evidenceId: r.evidenceId, sceneId: r.sceneId, generation: r.generation,
    revision: r.revision, tier: r.tier, windowStartMs: r.windowStartMs, windowEndMs: r.windowEndMs,
    digest: '0000000000000000', authority: 'host-ledger' }).ok, false); });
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
  assert.equal(M.restore({ module: 'performance_budget_v1', version: '1.1.0', lastRevision: 1, lastDigest: '0123456789abcdef', lastEvidenceId: 'x' }).code, 'restore-regression'); });
t('ledger: forged snapshot rejected, state unchanged', () => { const L = createPerformanceBudget();
  L.evaluate(ev({ revision: 2 }));
  assert.equal(L.restore({ module: 'performance_budget_v1', version: '1.1.0', lastRevision: 9, lastDigest: null, lastEvidenceId: null }).ok, false);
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
  const c = createTierController({tier:'high',sceneId:'village',generation:1,downAfter:3,upAfter:2});
  const over = r => ev({revision:r,evidenceId:'e'+r,measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  assert.equal(c.observe(over(1)).action,'keep'); assert.equal(c.observe(over(2)).action,'keep');
  const d=c.observe(over(3)); assert.equal(d.action,'downgrade-plan');
  assert.equal(d.tier,'high'); assert.equal(d.pending.toTier,'medium'); assert.equal(d.applied,false);
  assert.equal(c.acknowledgeApplied(ackFor(d.pending)).tier,'medium'); });
t('controller: pass breaks over streak', () => { const c=createTierController({tier:'high',sceneId:'village',generation:1,downAfter:2,upAfter:5});
  const over=r=>ev({revision:r,evidenceId:'e'+r,measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  c.observe(over(1)); c.observe(ev({revision:2,evidenceId:'e2'}));
  assert.equal(c.observe(over(3)).action,'keep'); });
t('controller: upgrade after sustained headroom only', () => { const c=createTierController({tier:'low',sceneId:'village',generation:1,downAfter:3,upAfter:2});
  const easy=r=>ev({revision:r,evidenceId:'e'+r,tier:'low',measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}});
  assert.equal(c.observe(easy(1)).action,'keep'); const u=c.observe(easy(2));
  assert.equal(u.action,'upgrade-plan'); assert.equal(u.tier,'low'); assert.equal(u.pending.toTier,'medium');
  assert.equal(c.acknowledgeApplied(ackFor(u.pending)).tier,'medium'); });
t('controller: replay does not advance streak', () => { const c=createTierController({tier:'high',sceneId:'village',generation:1,downAfter:2});
  const o=ev({measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  c.observe(o); assert.equal(c.observe(o).status,'replay-no-change'); assert.equal(c.state().overStreak,1); });
t('controller: invalid config rejected', () => { assert.equal(createTierController({tier:'nope',sceneId:'village',generation:1}).ok,false);
  assert.equal(createTierController({sceneId:'village',generation:1,downAfter:0}).ok,false);
  assert.equal(createTierController({tier:'low'}).ok,false); }); // scene/generation binding is mandatory
t('controller: dispose fences', () => { const c=createTierController({sceneId:'village',generation:1}); c.dispose();
  assert.equal(c.observe(ev()).code,'disposed'); assert.equal(c.acknowledgeApplied({}).code,'disposed'); });

// --- DOT HOLD 8282980779 regressions (v1.1.0) ---
t('HOLD: scene a/b ultra measurements cannot promote low controller', () => {
  const c = createTierController({tier:'low',sceneId:'a',generation:1,downAfter:3,upAfter:2});
  const easy=(scene,r)=>ev({evidenceId:'e'+r,sceneId:scene,revision:r,tier:'ultra',
    measurements:{frameMsP95:5,memoryMB:100,drawCalls:50,triangles:1000}});
  assert.equal(c.observe(easy('a',1)).status,'hold-binding-mismatch');
  const b=c.observe(easy('b',2)); assert.equal(b.action,'keep'); assert.equal(b.tier,'low');
  assert.equal(c.state().headroomStreak,0); assert.equal(c.state().pending,null); });
t('HOLD: same scene but wrong tier / generation never counts', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:2});
  const easy=(o,r)=>ev({evidenceId:'e'+r,revision:r,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000},...o});
  assert.equal(c.observe(easy({tier:'ultra'},1)).status,'hold-binding-mismatch');
  assert.equal(c.observe(easy({generation:2},2)).status,'hold-binding-mismatch');
  assert.equal(c.observe(easy({sceneId:'other'},3)).status,'hold-binding-mismatch');
  assert.equal(c.state().headroomStreak,0); assert.equal(c.state().tier,'low'); });
t('HOLD: mismatch resets an in-progress streak', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:2});
  const easy=(o,r)=>ev({evidenceId:'e'+r,revision:r,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000},...o});
  c.observe(easy({},1)); assert.equal(c.state().headroomStreak,1);
  c.observe(easy({sceneId:'other'},2)); assert.equal(c.state().headroomStreak,0);
  assert.equal(c.observe(easy({},3)).action,'keep'); // streak restarted, not promoted
  assert.equal(c.state().tier,'low'); });
t('HOLD: overlapping / stale-gap windows do not count', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:2});
  const easy=(o,r)=>ev({evidenceId:'e'+r,revision:r,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000},...o});
  c.observe(easy({},1));
  assert.equal(c.observe(easy({windowStartMs:1000,windowEndMs:3000},2)).status,'hold-window-discontinuity');
  assert.equal(c.observe(easy({windowStartMs:9000,windowEndMs:11000},3)).status,'hold-window-discontinuity');
  assert.equal(c.state().headroomStreak,0); assert.equal(c.state().tier,'low'); });
t('HOLD: tier unchanged until ack; pending blocks accumulation', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:2});
  const easy=r=>ev({evidenceId:'e'+r,revision:r,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}});
  c.observe(easy(1)); const u=c.observe(easy(2));
  assert.equal(u.action,'upgrade-plan'); assert.equal(u.tier,'low'); assert.equal(u.applied,false);
  assert.equal(c.observe(easy(3)).status,'hold-pending-apply');
  assert.equal(c.state().tier,'low'); assert.equal(c.state().headroomStreak,0); });
t('HOLD: forged/omitted/mismatched ack rejected, pending intact', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:1});
  const u=c.observe(ev({tier:'low',measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}}));
  const d=u.pending;
  assert.equal(c.acknowledgeApplied({...ackFor(d),authority:'self'}).code,'untrusted-authority');
  assert.equal(c.acknowledgeApplied({decisionId:d.decisionId,authority:'host-applied'}).code,'acknowledgement-mismatch');
  assert.equal(c.acknowledgeApplied({...ackFor(d),toTier:'ultra'}).code,'acknowledgement-mismatch');
  assert.equal(c.acknowledgeApplied({...ackFor(d),sceneId:'other'}).code,'acknowledgement-mismatch');
  assert.equal(c.acknowledgeApplied({...ackFor(d),generation:2}).code,'acknowledgement-mismatch');
  let hit=false; const g=ackFor(d);
  Object.defineProperty(g,'toTier',{enumerable:true,get(){hit=true;return d.toTier;}});
  assert.equal(c.acknowledgeApplied(g).ok,false); assert.equal(hit,false);
  assert.equal(c.state().tier,'low'); assert.equal(c.state().pending.decisionId,d.decisionId); });
t('HOLD: ack is exactly-once; replay ack rejected', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:1});
  const u=c.observe(ev({tier:'low',measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}}));
  const a=c.acknowledgeApplied(ackFor(u.pending));
  assert.equal(a.tier,'medium'); assert.equal(a.verified,false); assert.equal(a.applied,false);
  assert.equal(c.acknowledgeApplied(ackFor(u.pending)).code,'no-pending-decision');
  assert.equal(c.state().tier,'medium'); });
t('HOLD: decision binds whole streak window span', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:2});
  const easy=r=>ev({evidenceId:'e'+r,revision:r,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}});
  c.observe(easy(1)); const d=c.observe(easy(2)).pending;
  assert.equal(d.sceneId,'village'); assert.equal(d.generation,1);
  assert.equal(d.fromTier,'low'); assert.equal(d.toTier,'medium');
  assert.equal(d.windowStartMs,0); assert.equal(d.windowEndMs,4000);
  assert.equal(d.firstEvidenceId,'e1'); assert.equal(d.lastEvidenceId,'e2'); });
t('HOLD: post-ack evidence must match new tier, old-tier evidence holds', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:1,downAfter:1});
  const easy=(tier,r)=>ev({evidenceId:'e'+r,revision:r,tier,
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}});
  const u=c.observe(easy('low',1)); c.acknowledgeApplied(ackFor(u.pending));
  assert.equal(c.observe(easy('low',2)).status,'hold-binding-mismatch');
  assert.equal(c.state().tier,'medium'); });
t('HOLD: cancelPending clears without tier change, then re-decides', () => {
  const c = createTierController({tier:'high',sceneId:'village',generation:1,downAfter:1});
  const over=r=>ev({evidenceId:'e'+r,revision:r,measurements:{frameMsP95:20,memoryMB:1,drawCalls:1,triangles:1}});
  const d=c.observe(over(1)); assert.equal(d.pending.toTier,'medium'); assert.equal(d.tier,'high');
  assert.equal(c.cancelPending({...ackFor(d.pending),toTier:'low'}).code,'acknowledgement-mismatch');
  assert.equal(c.cancelPending(ackFor(d.pending)).status,'pending-cancelled');
  assert.equal(c.state().tier,'high'); assert.equal(c.state().pending,null);
  const d2=c.observe(over(2)); assert.equal(d2.action,'downgrade-plan');
  assert.notEqual(d2.pending.decisionId,d.pending.decisionId); });
t('HOLD: resetForScene needs newer generation, no pending, tier fixed', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:1});
  assert.equal(c.resetForScene({sceneId:'cave',generation:1}).code,'generation-regression');
  assert.equal(c.resetForScene({sceneId:'cave',generation:2,tier:'ultra'}).ok,false);
  const r=c.resetForScene({sceneId:'cave',generation:2});
  assert.equal(r.status,'scene-rebound'); assert.equal(r.tier,'low');
  const u=c.observe(ev({sceneId:'cave',generation:2,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000}}));
  assert.equal(u.action,'upgrade-plan');
  assert.equal(c.resetForScene({sceneId:'x',generation:3}).code,'pending-decision-open'); });
t('HOLD: evidence without generation/window rejected; relabelled window rejected', () => {
  const noGen=ev(); delete noGen.generation; assert.equal(evaluateBudget(noGen).ok,false);
  const noWin=ev(); delete noWin.windowStartMs; assert.equal(evaluateBudget(noWin).ok,false);
  assert.equal(evaluateBudget(ev({windowStartMs:0,windowEndMs:500})).ok,false); // duration mismatch
  assert.equal(evaluateBudget(ev({windowStartMs:2000,windowEndMs:2000})).ok,false);
  assert.equal(evaluateBudget(ev({generation:-1})).ok,false); });
t('HOLD: digest binds generation and window', () => {
  const a=evaluateBudget(ev());
  assert.notEqual(a.digest,evaluateBudget(ev({generation:2})).digest);
  assert.notEqual(a.digest,evaluateBudget(ev({windowStartMs:10000,windowEndMs:12000})).digest); });
t('HOLD: series mixing scene/generation/tier or overlapping windows rejected', () => {
  assert.equal(summarizeSeries([ev({revision:1}),ev({revision:2,sceneId:'other'})]).code,'series-binding-mismatch');
  assert.equal(summarizeSeries([ev({revision:1}),ev({revision:2,generation:2})]).code,'series-binding-mismatch');
  assert.equal(summarizeSeries([ev({revision:1}),ev({revision:2,tier:'low'})]).code,'series-binding-mismatch');
  assert.equal(summarizeSeries([ev({revision:1}),ev({revision:2,windowStartMs:1000,windowEndMs:3000})]).code,'series-window-overlap'); });
t('HOLD: bind omitting generation/window is mismatch', () => {
  const r=evaluateBudget(ev());
  assert.equal(bindEvidence(r,{evidenceId:r.evidenceId,sceneId:r.sceneId,revision:r.revision,
    tier:r.tier,digest:r.digest,authority:'host-ledger'}).ok,false); });


t('HOLD: window floor does not rewind after mismatch', () => {
  const c = createTierController({tier:'low',sceneId:'village',generation:1,upAfter:2});
  const easy=(o,r)=>ev({evidenceId:'e'+r,revision:r,tier:'low',
    measurements:{frameMsP95:10,memoryMB:100,drawCalls:50,triangles:1000},...o});
  c.observe(easy({},1)); c.observe(easy({sceneId:'other'},2));
  assert.equal(c.observe(easy({windowStartMs:0,windowEndMs:2000},3)).status,'hold-window-discontinuity');
  assert.equal(c.state().tier,'low'); });

console.log(`QA ${n}/${n} PASS`);
