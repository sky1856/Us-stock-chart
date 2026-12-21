import assert from 'node:assert/strict';
import * as dm from '../src/rpg/dark_muse_3d_design_v49.js';
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('ok', name); };
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

t('version', () => assert.equal(dm.ENGINE_VERSION, '1.0.0'));
t('hex parse + reject', () => {
  assert.deepEqual([dm.parseHexColor('#ff8000').r, dm.parseHexColor('#ff8000').g], [255, 128]);
  assert.equal(dm.parseHexColor('red').ok, false);
  assert.equal(dm.parseHexColor('#fff').ok, false);
});
t('srgb linear endpoints', () => {
  assert.equal(dm.srgbToLinear(0).linear, 0);
  assert.ok(near(dm.srgbToLinear(1).linear, 1, 1e-9));
  assert.ok(dm.srgbToLinear(0.5).linear < 0.25); // gamma darkens midtones
});
t('contrast black/white 21', () => {
  const c = dm.contrastRatio('#000000', '#ffffff');
  assert.ok(near(c.ratio, 21, 0.1)); assert.equal(c.aaaText, true);
  assert.equal(dm.contrastRatio('#777777', '#888888').aaText, false);
});
t('palette schemes', () => {
  assert.equal(dm.planPalette('#c0392b', 'triadic').colors.length, 3);
  assert.equal(dm.planPalette('#c0392b', 'complementary').colors.length, 2);
  assert.equal(dm.planPalette('#c0392b', 'nope').ok, false);
  assert.equal(dm.planPalette('#808080', 'analogous').colors[1], '#808080');
});
t('kelvin warm vs cool', () => {
  const warm = dm.kelvinToRgb(2700), cool = dm.kelvinToRgb(9000);
  assert.ok(warm.r > warm.b); assert.ok(cool.b >= cool.r);
  assert.equal(dm.kelvinToRgb(500).ok, false);
});
t('material dielectric f0', () => {
  const m = dm.planMaterial({ baseColor: '#8a6d3b', roughness: 0.6, metalness: 0 });
  assert.ok(m.f0.every(v => near(v, 0.04, 1e-9)));
  const gold = dm.planMaterial({ baseColor: '#ffd700', roughness: 0.25, metalness: 1 });
  assert.ok(gold.f0[0] > gold.f0[2]); // metal tints reflection
  assert.equal(dm.planMaterial({ baseColor: '#fff000', roughness: 0, metalness: 0 }).ok, false);
  assert.ok(dm.planMaterial({ baseColor: '#ffffff', roughness: 0.04, metalness: 1 }).warnings.includes('mirror-metal-needs-envmap'));
});
t('lighting rig ratios + shadow budget', () => {
  const r = dm.planLightingRig({ quality: 'mobile', keyIntensity: 4 });
  assert.equal(r.fill.intensity, 2); assert.equal(r.rim.intensity, 6);
  assert.equal(dm.planLightingRig({ quality: 'mobile', shadowMapSize: 4096 }).ok, false);
  assert.equal(dm.planLightingRig({ quality: 'desktop', shadowMapSize: 4096 }).ok, true);
  assert.equal(dm.planLightingRig({ quality: 'mobile', shadowCasters: 3 }).ok, false);
});
t('camera depth precision guard', () => {
  assert.equal(dm.planCamera({ near: 0.01, far: 500 }).ok, false);
  const c = dm.planCamera({ fovY: 55, near: 0.1, far: 300, aspect: 16 / 9 });
  assert.ok(c.fovX > c.fovY);
  const portrait = dm.planCamera({ fovY: 55, aspect: 390 / 844 });
  assert.ok(portrait.portraitFovY > 55 && portrait.portraitFovY <= 100);
});
t('orbit clamp + position radius', () => {
  const o = dm.planOrbit({ yaw: 0, pitch: 3, distance: 10 });
  assert.equal(o.pitchClamped, true);
  const len = Math.hypot(...o.position);
  assert.ok(near(len, 10, 1e-6));
  assert.ok(o.position[1] > 0);
});
t('lod order + hysteresis pick', () => {
  const plan = dm.planLod({ quality: 'mobile', tiers: [
    { distance: 0, triangles: 50000 }, { distance: 30, triangles: 12000 }, { distance: 80, triangles: 2000 }] });
  assert.equal(plan.ok, true);
  assert.equal(dm.pickLodTier(plan, 10).tier, 0);
  assert.equal(dm.pickLodTier(plan, 50).tier, 1);
  assert.equal(dm.pickLodTier(plan, 200).tier, 2);
  // hysteresis: coming back from tier1, 28m still tier1 (switchOut=27)
  assert.equal(dm.pickLodTier(plan, 28, 1).tier, 1);
  assert.equal(dm.pickLodTier(plan, 26, 1).tier, 0);
  assert.equal(dm.planLod({ tiers: [{ distance: 0, triangles: 10 }, { distance: 5, triangles: 20 }] }).ok, false);
  assert.equal(dm.planLod({ quality: 'mobile', tiers: [{ distance: 0, triangles: 99999999 }] }).ok, false);
});
t('batching draw call savings', () => {
  const b = dm.planBatching([
    { geometryId: 'torch', materialId: 'wood', count: 40 },
    { geometryId: 'torch', materialId: 'wood', count: 10 },
    { geometryId: 'barrel', materialId: 'wood', count: 5 }]);
  assert.equal(b.drawCalls, 2); assert.equal(b.savedDrawCalls, 53);
  assert.equal(b.batches[0].instances, 50);
  assert.equal(dm.planBatching([{ geometryId: 'x', materialId: 'y', count: 0 }]).ok, false);
});
t('texture bytes + mip chain', () => {
  const noMip = dm.planTexture({ width: 1024, height: 1024, format: 'rgba8', mipmaps: false });
  assert.equal(noMip.bytes, 4 * 1024 * 1024);
  const mip = dm.planTexture({ width: 1024, height: 1024, format: 'rgba8', mipmaps: true });
  assert.ok(mip.bytes > noMip.bytes && mip.bytes < noMip.bytes * 1.34);
  assert.equal(dm.planTexture({ width: 1000, height: 512 }).powerOfTwo, false);
  assert.equal(dm.planTexture({ width: 1024, height: 1024, format: 'png' }).ok, false);
});
t('texture block rounding + mip minimum block (DOT 7916427609)', () => {
  // 5x5 ASTC 8x8 without mips is one whole 16B block, not ceil(25*0.25)=7B.
  const tiny = dm.planTexture({ width: 5, height: 5, format: 'astc8x8', mipmaps: false });
  assert.equal(tiny.bytes, 16); assert.equal(tiny.baseBytes, 16);
  assert.equal(tiny.blockWidth, 8); assert.equal(tiny.blockHeight, 8); assert.equal(tiny.blockBytes, 16);
  // Mip chain 5x5 -> 2x2 -> 1x1: every level costs at least one block.
  const tinyMip = dm.planTexture({ width: 5, height: 5, format: 'astc8x8', mipmaps: true });
  assert.equal(tinyMip.mipLevels, 3); assert.equal(tinyMip.bytes, 48);
  // Non-multiple sizes round up per axis: 10x6 BC7 = 3x2 blocks of 16B.
  assert.equal(dm.planTexture({ width: 10, height: 6, format: 'bc7', mipmaps: false }).bytes, 96);
  // 9x9 ASTC 4x4 mips: 3x3 + 2x2(4x4px) + 1x1(2x2px) + 1x1(1x1px) blocks.
  const odd = dm.planTexture({ width: 9, height: 9, format: 'astc4x4', mipmaps: true });
  assert.equal(odd.mipLevels, 4); assert.equal(odd.bytes, (9 + 1 + 1 + 1) * 16);
  // Exact multiples unchanged; uncompressed mip tail sums exactly.
  assert.equal(dm.planTexture({ width: 512, height: 512, format: 'astc4x4', mipmaps: false }).bytes, 512 * 512);
  const rgbaMip = dm.planTexture({ width: 4, height: 4, format: 'rgba8', mipmaps: true });
  assert.equal(rgbaMip.bytes, 64 + 16 + 4);
  assert.equal(dm.planTexture({ width: 0, height: 8 }).ok, false);
  assert.equal(dm.planTexture({ width: 8, height: 8, format: 'constructor' }).ok, false);
});
t('texture budget mobile cap', () => {
  const many = Array.from({ length: 40 }, () => ({ width: 2048, height: 2048, format: 'rgba8' }));
  assert.equal(dm.planTextureBudget(many, 'mobile').ok, false);
  assert.equal(dm.planTextureBudget([{ width: 512, height: 512, format: 'astc4x4' }], 'mobile').ok, true);
});
t('atlas shelf packing deterministic + overflow', () => {
  const items = [{ id: 'a', width: 512, height: 512 }, { id: 'b', width: 256, height: 256 }, { id: 'c', width: 128, height: 128 }];
  const p1 = dm.planAtlas(items, 1024), p2 = dm.planAtlas([...items].reverse(), 1024);
  assert.equal(p1.ok, true);
  assert.deepEqual(p1.placed.map(p => p.id), p2.placed.map(p => p.id));
  assert.ok(p1.occupancy > 0 && p1.occupancy < 1);
  assert.equal(dm.planAtlas([{ id: 'big', width: 1024, height: 1024 }, { id: 'big2', width: 1024, height: 1024 }], 1024).ok, false);
  assert.equal(dm.planAtlas([{ id: 'a', width: 10, height: 10 }, { id: 'a', width: 10, height: 10 }], 512).ok, false);
});
t('post chain order + budget', () => {
  const p = dm.planPostChain(['grain', 'bloom', 'tonemap', 'fxaa'], 'mobile');
  assert.deepEqual(p.ordered, ['bloom', 'tonemap', 'fxaa', 'grain']);
  assert.equal(dm.planPostChain(['ssao', 'dof', 'motionBlur', 'bloom'], 'mobile').ok, false);
  assert.equal(dm.planPostChain(['ssao', 'dof', 'motionBlur', 'bloom'], 'desktop').ok, true);
  assert.equal(dm.planPostChain(['bloom', 'bloom']).ok, false);
});
t('aces tonemap monotonic + exposure', () => {
  assert.ok(dm.acesTonemap(0).output === 0);
  assert.ok(dm.acesTonemap(0.5).output < dm.acesTonemap(2).output);
  assert.ok(dm.acesTonemap(100).output <= 1);
  assert.equal(dm.planExposure({ ev: 1 }).multiplier, 2);
  assert.equal(dm.planExposure({ ev: 99 }).ok, false);
});
t('scene graph world transform + cycle reject', () => {
  const s = dm.planSceneGraph([
    { id: 'root', position: [10, 0, 0] },
    { id: 'child', parent: 'root', position: [0, 2, 0] },
    { id: 'grand', parent: 'child', position: [1, 0, 0] }]);
  assert.equal(s.ok, true);
  assert.deepEqual(s.nodes.find(n => n.id === 'grand').worldPosition, [11, 2, 0]);
  assert.equal(dm.planSceneGraph([{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }]).ok, false);
  assert.equal(dm.planSceneGraph([{ id: 'a', parent: 'ghost' }]).ok, false);
  const scaled = dm.planSceneGraph([{ id: 'root', scale: [2, 2, 2] }, { id: 'c', parent: 'root', position: [1, 0, 0] }]);
  assert.deepEqual(scaled.nodes.find(n => n.id === 'c').worldPosition, [2, 0, 0]);
});
t('frustum cull identity vp', () => {
  const vp = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  assert.equal(dm.planFrustumCull(vp, { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] }).visible, true);
  assert.equal(dm.planFrustumCull(vp, { min: [2, 0, 0], max: [3, 1, 1] }).visible, false);
  assert.equal(dm.planFrustumCull(vp, { min: [1, 0, 0], max: [0, 1, 1] }).ok, false);
});
t('bezier easing endpoints + easeOut fast start', () => {
  const e = dm.EASINGS.easeOut;
  assert.ok(near(dm.cubicBezierEase(...e, 0).eased, 0, 0.001));
  assert.ok(near(dm.cubicBezierEase(...e, 1).eased, 1, 0.001));
  assert.ok(dm.cubicBezierEase(...e, 0.5).eased > 0.5);
  assert.equal(dm.cubicBezierEase(2, 0, 1, 1, 0.5).ok, false);
});
t('design tokens contrast gate + scales', () => {
  const okT = dm.planDesignTokens({ textColor: '#f5ead6', backgroundColor: '#14100c' });
  assert.equal(okT.ok, true);
  assert.ok(okT.typeScale[4] > okT.typeScale[0]);
  assert.equal(okT.cssVariables['--dm-space-2'], '8px');
  assert.equal(dm.planDesignTokens({ textColor: '#777777', backgroundColor: '#888888' }).reason, 'tokens-contrast');
});
t('silhouette rim recommendation', () => {
  const dark = dm.planSilhouette({ subjectColor: '#1a1a1a', backgroundColor: '#222222' });
  assert.equal(dark.readable, false); assert.ok(dark.recommendedRimIntensity > 1);
  const bright = dm.planSilhouette({ subjectColor: '#ffffff', backgroundColor: '#000000' });
  assert.equal(bright.readable, true); assert.equal(bright.recommendedRimIntensity, 0.5);
});
t('adapter contract fail-closed', () => {
  const full = dm.planDarkChocoAdapter({ engineVersion: '4.9.5', capabilities: [...dm.ADAPTER_CAPABILITIES], quality: 'mobile' });
  assert.equal(full.ok, true);
  assert.equal(full.budgets.drawCalls, dm.LIMITS.drawCallsMobile);
  const missing = dm.planDarkChocoAdapter({ engineVersion: '4.9.5', capabilities: ['pbr-material'] });
  assert.equal(missing.ok, false); assert.ok(missing.missing.includes('instancing'));
  assert.equal(dm.planDarkChocoAdapter({ engineVersion: 'v4', capabilities: [...dm.ADAPTER_CAPABILITIES] }).ok, false);
});
t('throwing getter not executed', () => {
  let called = 0; const bad = {};
  Object.defineProperty(bad, 'baseColor', { enumerable: true, get() { called++; throw new Error('x'); } });
  assert.equal(dm.planMaterial(bad).ok, false); assert.equal(called, 0);
});
t('sparse + prototype + huge rejected', () => {
  const s = []; s[1] = { geometryId: 'a', materialId: 'b', count: 1 };
  assert.equal(dm.planBatching(s).ok, false);
  assert.equal(dm.planMaterial(JSON.parse('{"baseColor":"#ffffff","roughness":0.5,"metalness":0,"__proto__":{}}')).ok, false);
  assert.equal(dm.planCamera({ far: Number.MAX_VALUE }).ok, false);
  assert.equal(dm.planOrbit({ distance: Infinity }).ok, false);
});

t('block meta per choco spec', () => {
  assert.equal(dm.BLOCK_META.kind, 'pure');
  assert.equal(dm.BLOCK_META.id, dm.MODULE_ID);
  assert.deepEqual(dm.BLOCK_META.deps, []);
  assert.ok(Object.isFrozen(dm.BLOCK_META));
});
t('darkchoco subsystem catalog 14 PRs', () => {
  assert.equal(dm.DARKCHOCO_SUBSYSTEMS.length, 14);
  assert.ok(dm.DARKCHOCO_SUBSYSTEMS.some(e => e.pr === 378 && e.topics.includes('pipeline-core')));
  assert.ok(dm.DARKCHOCO_SUBSYSTEMS.some(e => e.pr === 460 && e.version === '4.9.11'));
  assert.equal(new Set(dm.DARKCHOCO_SUBSYSTEMS.map(e => e.pr)).size, 14);
});
t('vram budget lite 96MB cap', () => {
  const items = [{ id: 'ual-atlas', category: 'texture', bytes: 8 * 1024 * 1024 },
    { id: 'shadow', category: 'render-target', bytes: 16 * 1024 * 1024 }];
  assert.equal(dm.planVramBudget(items, 'mobile-lite').ok, true);
  const over = dm.planVramBudget([{ id: 'big', category: 'texture', bytes: 100 * 1024 * 1024 }], 'mobile-lite');
  assert.equal(over.ok, false); assert.equal(over.reason, 'vram-cap-exceeded');
  assert.equal(dm.planVramBudget([{ id: 'big', category: 'texture', bytes: 100 * 1024 * 1024 }], 'mobile').ok, true);
  assert.equal(dm.planVramBudget(items, 'mobile-lite').largestCategory.category, 'render-target');
});
t('dpr scaler deadband + steps', () => {
  assert.equal(dm.planDprScaler({ fps: 40, currentDpr: 2 }).action, 'down');
  assert.equal(dm.planDprScaler({ fps: 40, currentDpr: 2 }).nextDpr, 1.75);
  assert.equal(dm.planDprScaler({ fps: 58, currentDpr: 2 }).action, 'hold');
  assert.equal(dm.planDprScaler({ fps: 120, currentDpr: 2 }).action, 'up');
  assert.equal(dm.planDprScaler({ fps: 20, currentDpr: 1 }).action, 'hold-min');
});
t('pipeline schedule waves + cycle', () => {
  const p = dm.planPipelineSchedule([
    { id: 'input', deps: [], costMs: 1 }, { id: 'physics', deps: ['input'], costMs: 3 },
    { id: 'ai', deps: ['input'], costMs: 2 }, { id: 'render', deps: ['physics', 'ai'], costMs: 6 }]);
  assert.equal(p.ok, true);
  assert.deepEqual([...p.waves[1]].sort(), ['ai', 'physics']);
  assert.equal(p.criticalPathMs, 10); assert.equal(p.withinBudget, true);
  assert.equal(dm.planPipelineSchedule([{ id: 'a', deps: ['b'], costMs: 1 }, { id: 'b', deps: ['a'], costMs: 1 }]).reason, 'pipeline-cycle');
  assert.equal(dm.planPipelineSchedule([{ id: 'a', deps: ['ghost'], costMs: 1 }]).ok, false);
});
t('dispose audit leak + idempotent', () => {
  const clean = dm.planDisposeAudit([
    { id: 'tex1', type: 'acquire' }, { id: 'tex1', type: 'use' },
    { id: 'tex1', type: 'dispose' }, { id: 'tex1', type: 'dispose' }]);
  assert.equal(clean.ok, true); assert.equal(clean.doubleDispose, 1); assert.equal(clean.leakFree, true);
  const leak = dm.planDisposeAudit([{ id: 'geo1', type: 'acquire' }]);
  assert.equal(leak.ok, false); assert.deepEqual(leak.leaks, ['geo1']);
  assert.equal(dm.planDisposeAudit([{ id: 'x', type: 'acquire' }, { id: 'x', type: 'dispose' }, { id: 'x', type: 'use' }]).reason, 'use-after-dispose');
});
t('lifecycle contract pure vs lifecycle', () => {
  assert.equal(dm.planLifecycleContract({ id: 'dark_muse_3d_design', version: '1.0.0', kind: 'pure' }).ok, true);
  assert.equal(dm.planLifecycleContract({ id: 'renderer', version: '4.9.0', kind: 'lifecycle', init: true, update: true, dispose: true, disposeIdempotent: true }).ok, true);
  assert.equal(dm.planLifecycleContract({ id: 'renderer', version: '4.9.0', kind: 'lifecycle', init: true, update: true, dispose: true }).reason, 'lifecycle-dispose-not-idempotent');
  assert.equal(dm.planLifecycleContract({ id: 'renderer', version: '4.9.0', kind: 'lifecycle', init: true }).ok, false);
});
t('adapter mobile-lite vram 96MB', () => {
  const a = dm.planDarkChocoAdapter({ engineVersion: '4.9.11', capabilities: [...dm.ADAPTER_CAPABILITIES], quality: 'mobile-lite' });
  assert.equal(a.budgets.textureBytes, 96 * 1024 * 1024);
});

console.log(`${pass} pass, 0 fail`);
