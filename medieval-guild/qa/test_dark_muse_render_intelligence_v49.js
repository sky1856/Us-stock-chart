// Dark Muse Engine v2.4.1 rendering intelligence QA (independent Node).
import assert from 'node:assert/strict';
import {
  ENGINE_VERSION, BLOCK_META, BUDGET_META, DEGRADATION_LADDER,
  auditBudgetMeta, planAdaptiveQuality, planVisibilityCulling,
  planShaderVariantBudget, planTextureStreaming, planDegradation,
  planRenderIntelligence,
} from '../src/rpg/dark_muse_render_intelligence_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log(`ok ${pass} - ${name}`); };

t('version and meta contract', () => {
  assert.equal(ENGINE_VERSION, '2.4.1');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.ok(Object.isFrozen(BLOCK_META) && Object.isFrozen(BUDGET_META));
  const a = auditBudgetMeta({ blockMeta: BLOCK_META, budgetMeta: BUDGET_META });
  assert.equal(a.ok, true); assert.equal(a.budgetDeclared, true);
});

t('auditBudgetMeta: missing budget flagged, raw version rejected', () => {
  const a = auditBudgetMeta({ blockMeta: { id: 'darkchoco_x', version: '49.12.0', kind: 'lifecycle', deps: [] } });
  assert.equal(a.ok, true); assert.deepEqual(a.findings, ['budget-meta-missing']);
  assert.equal(auditBudgetMeta({ blockMeta: { id: 'x', version: 49, kind: 'pure', deps: [] } }).ok, false);
  const over = auditBudgetMeta({
    blockMeta: { id: 'darkchoco_y', version: '49.14.0', kind: 'lifecycle', deps: [] },
    budgetMeta: { vramMB: 200, drawCalls: 10, triangles: 1000 },
  });
  assert.ok(over.findings.includes('vram-over-mobile-cap'));
});

t('adaptive quality: downgrade under frame pressure', () => {
  const q = planAdaptiveQuality({ frameP95Ms: 25, vramUsedMB: 50, currentTier: 'high' });
  assert.equal(q.ok, true); assert.equal(q.action, 'downgrade-fast');
  assert.equal(q.nextTier, 'low'); assert.ok(q.degradeSteps.length === 4);
});

t('adaptive quality: VRAM pressure and thermal floor', () => {
  const q = planAdaptiveQuality({ frameP95Ms: 10, vramUsedMB: 90, vramCapMB: 96, currentTier: 'medium' });
  assert.equal(q.action, 'hold'); // 0.9375 pressure, no upgrade without stability
  const hot = planAdaptiveQuality({ frameP95Ms: 10, vramUsedMB: 10, thermal: 0.9, currentTier: 'ultra' });
  assert.equal(hot.action, 'downgrade-fast');
  const lowBat = planAdaptiveQuality({ frameP95Ms: 10, vramUsedMB: 10, batteryLevel: 0.1, currentTier: 'medium' });
  assert.equal(lowBat.action, 'downgrade');
});

t('adaptive quality: upgrade needs sustained headroom', () => {
  const no = planAdaptiveQuality({ frameP95Ms: 8, vramUsedMB: 20, currentTier: 'low', stableFrames: 30 });
  assert.equal(no.action, 'hold');
  const yes = planAdaptiveQuality({ frameP95Ms: 8, vramUsedMB: 20, currentTier: 'low', stableFrames: 240 });
  assert.equal(yes.action, 'upgrade'); assert.equal(yes.nextTier, 'medium');
  const floor = planAdaptiveQuality({ frameP95Ms: 100, vramUsedMB: 96, currentTier: 'minimal' });
  assert.equal(floor.nextTier, 'minimal'); assert.equal(floor.action, 'hold');
});

t('culling: occluded and zero-coverage culled, critical kept', () => {
  const c = planVisibilityCulling({
    drawBudget: 2,
    objects: [
      { id: 'boss', distance: 10, screenCoverage: 0.2, priority: 1, critical: true, occluded: true },
      { id: 'wall', distance: 5, screenCoverage: 0.3, occluded: true },
      { id: 'pebble', distance: 50, screenCoverage: 0 },
      { id: 'tree', distance: 20, screenCoverage: 0.1, priority: 0.8 },
      { id: 'rock', distance: 30, screenCoverage: 0.05, priority: 0.2 },
    ],
  });
  assert.equal(c.ok, true);
  assert.deepEqual(c.drawOrder, ['boss', 'tree']);
  assert.equal(c.culled.length, 3);
});

t('culling: transparent sorted back-to-front after opaque', () => {
  const c = planVisibilityCulling({
    drawBudget: 10,
    objects: [
      { id: 'glass-near', distance: 5, screenCoverage: 0.1, transparent: true },
      { id: 'hero', distance: 8, screenCoverage: 0.2 },
      { id: 'glass-far', distance: 40, screenCoverage: 0.1, transparent: true },
    ],
  });
  assert.deepEqual(c.drawOrder, ['hero', 'glass-far', 'glass-near']);
});

t('shader budget: dedupe signature, required over cap fails', () => {
  const s = planShaderVariantBudget({
    cap: 2,
    variants: [
      { id: 'a', features: ['fog', 'shadow'], compileCost: 2, value: 0.9, required: true },
      { id: 'a-dup', features: ['shadow', 'fog'], compileCost: 1, value: 0.9 },
      { id: 'b', features: ['fog'], compileCost: 1, value: 0.5 },
      { id: 'c', features: ['glow'], compileCost: 4, value: 0.4 },
    ],
  });
  assert.equal(s.ok, true);
  assert.deepEqual(s.compileOrder, ['a', 'b']);
  assert.ok(s.dropped.some((d) => d.reason === 'duplicate-signature'));
  const over = planShaderVariantBudget({
    cap: 1,
    variants: [
      { id: 'x', features: ['a'], required: true },
      { id: 'y', features: ['b'], required: true },
    ],
  });
  assert.equal(over.ok, false); assert.equal(over.reason, 'required-over-cap');
});

t('texture streaming: mip drop fits budget, rest deferred', () => {
  const tx = planTextureStreaming({
    budgetMB: 32,
    textures: [
      { id: 'hero', sizeMB: 32, priority: 1, distance: 0 },
      { id: 'bg', sizeMB: 64, priority: 0.2, distance: 200 },
    ],
  });
  assert.equal(tx.ok, true);
  assert.equal(tx.stream[0].id, 'hero'); assert.equal(tx.stream[0].mipDrop, 0);
  // bg at mip3 = 1MB fits in remaining 0? used=32, budget=32 -> deferred
  assert.equal(tx.deferred.length, 1);
  const tx2 = planTextureStreaming({
    budgetMB: 40,
    textures: [
      { id: 'hero', sizeMB: 32, priority: 1 },
      { id: 'bg', sizeMB: 64, priority: 0.2, distance: 200 },
    ],
  });
  assert.equal(tx2.stream[1].mipDrop, 2); // 64/16=4 <= 8 remaining
  assert.ok(tx2.usedMB <= 40);
});

t('degradation ladder order and reverse recovery', () => {
  const d = planDegradation({ steps: 3, applied: ['postfx-bloom-half'] });
  assert.deepEqual(d.degrade, ['shadow-map-half', 'fxaa-off', 'particle-cap-half']);
  assert.deepEqual(d.recoverOrder, ['particle-cap-half', 'fxaa-off', 'shadow-map-half', 'postfx-bloom-half']);
  assert.equal(planDegradation({ steps: 1, applied: ['nope'] }).ok, false);
  assert.equal(planDegradation({ steps: DEGRADATION_LADDER.length }).exhausted, false);
});

t('combined plan scales budgets by tier', () => {
  const r = planRenderIntelligence({
    quality: { frameP95Ms: 10, vramUsedMB: 30, currentTier: 'medium' },
    culling: { drawBudget: 100, objects: [{ id: 'a', distance: 1, screenCoverage: 0.5 }] },
    shaders: { cap: 10, variants: [{ id: 'v', features: ['fog'] }] },
    textures: { budgetMB: 96, textures: [{ id: 't', sizeMB: 16 }] },
  });
  assert.equal(r.ok, true); assert.equal(r.tier, 'medium'); assert.equal(r.budgetScale, 0.8);
  assert.equal(r.culling.drawBudget, 80);
  assert.equal(r.textures.budgetMB, 76.8);
});

t('combined plan fails closed on sub-plan failure', () => {
  const r = planRenderIntelligence({
    quality: { frameP95Ms: 10, vramUsedMB: 30 },
    shaders: { cap: 0, variants: [{ id: 'v', features: ['fog'], required: true }] },
  });
  assert.equal(r.ok, false); assert.ok(r.reason.startsWith('shaders:'));
});

t('hostile inputs rejected without executing getters', () => {
  let ran = false;
  const evil = {};
  Object.defineProperty(evil, 'frameP95Ms', { enumerable: true, get() { ran = true; return 10; } });
  assert.equal(planAdaptiveQuality(evil).ok, false); assert.equal(ran, false);
  const sparse = { objects: new Array(3), drawBudget: 1 };
  assert.equal(planVisibilityCulling(sparse).ok, false);
  assert.equal(planAdaptiveQuality({ frameP95Ms: Number.MAX_VALUE, vramUsedMB: 1 }).ok, false);
  assert.equal(planTextureStreaming({ textures: [{ id: 'constructor', sizeMB: 1 }] }).ok, false);
  assert.equal(planShaderVariantBudget({ cap: 1, variants: [{ id: 'v', features: ['__proto__'] }] }).ok, false);
});

t('determinism: same input same plan', () => {
  const input = {
    drawBudget: 3,
    objects: [
      { id: 'b', distance: 2, screenCoverage: 0.1, priority: 0.5 },
      { id: 'a', distance: 2, screenCoverage: 0.1, priority: 0.5 },
    ],
  };
  assert.deepEqual(planVisibilityCulling(input), planVisibilityCulling(input));
});

t('DOT 7917612651: critical textures never break VRAM hard cap', () => {
  const tx = planTextureStreaming({ budgetMB: 96, textures: [
    { id: 'a', sizeMB: 64, critical: true, priority: 1 },
    { id: 'b', sizeMB: 64, critical: true, priority: 1 },
  ] });
  assert.equal(tx.ok, true); assert.equal(tx.overBudget, false);
  assert.ok(tx.usedMB <= 96);
  assert.ok(!(tx.stream.length === 2 && tx.stream.every((x) => x.mipDrop === 0)));
  // No room even at mip3 and no approved fallback -> load hold, not stream.
  const hold = planTextureStreaming({ budgetMB: 96, textures: [
    { id: 'a', sizeMB: 96, critical: true, priority: 1 },
    { id: 'b', sizeMB: 64, critical: true, priority: 0.9 },
  ] });
  assert.equal(hold.stream.length, 1); assert.ok(hold.usedMB <= 96);
  assert.deepEqual(hold.deferred[0].reason, 'critical-load-hold');
  assert.equal(hold.deferred[0].loadHold, true);
  // Approved low-res substitute is used instead of holding.
  const sub = planTextureStreaming({ budgetMB: 96, textures: [
    { id: 'a', sizeMB: 90, critical: true, priority: 1 },
    { id: 'b', sizeMB: 64, critical: true, priority: 0.9, fallbackSizeMB: 4, fallbackApproved: true },
  ] });
  assert.equal(sub.stream.length, 2); assert.equal(sub.stream[1].substitute, true);
  assert.ok(sub.usedMB <= 96);
  // Unapproved fallback must not be used.
  const un = planTextureStreaming({ budgetMB: 96, textures: [
    { id: 'a', sizeMB: 96, critical: true, priority: 1 },
    { id: 'b', sizeMB: 64, critical: true, priority: 0.9, fallbackSizeMB: 0.5 },
  ] });
  assert.equal(un.stream.length, 1); assert.equal(un.deferred[0].loadHold, true);
});

t('integration regression: combined plan validated before renderer call', () => {
  const r = planRenderIntelligence({
    quality: { frameP95Ms: 10, vramUsedMB: 30, currentTier: 'high' },
    textures: { budgetMB: 96, textures: [
      { id: 'a', sizeMB: 64, critical: true, priority: 1 },
      { id: 'b', sizeMB: 64, critical: true, priority: 1 },
    ] },
  });
  assert.equal(r.ok, true);
  // Pre-render gate: every streamed texture fits the hard cap in total.
  const total = r.textures.stream.reduce((a, x) => a + x.sizeMB, 0);
  assert.ok(total <= r.textures.budgetMB + 1e-9);
  assert.equal(r.textures.overBudget, false);
  assert.ok(r.textures.stream.every((x) => x.loadHold === false));
});

console.log(`\n${pass}/${pass} PASS`);
