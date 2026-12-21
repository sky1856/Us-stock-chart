// FFF9 무기 궤적 QA — 로컬 node 실행 전용. 본편 통합·실기기 검증이 아니다.
import {
  WEAPON_TRAIL_PRESETS, validatePreset, validateCatalog, getPreset, listPresets,
  planTrail, sampleTrail,
} from '../src/rpg/act1_weapon_trail_v48.js';

let pass = 0, failCount = 0;
const check = (name, cond) => {
  if (cond) { pass++; } else { failCount++; console.log(`FAIL ${name}`); }
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const byId = (id) => WEAPON_TRAIL_PRESETS.find((p) => p.id === id);

// 카탈로그 기본
check('catalog 18', WEAPON_TRAIL_PRESETS.length === 18);
check('catalog valid', validateCatalog(WEAPON_TRAIL_PRESETS).ok === true);
check('all presets valid', WEAPON_TRAIL_PRESETS.every((p) => validatePreset(p).ok));
check('getPreset', getPreset('trail_sword_legendary').preset.glowPct === 60);
check('getPreset unknown', getPreset('trail_sword_mythic').ok === false);
check('getPreset non-string', getPreset(42).ok === false);
check('list all', listPresets().presets.length === 18);
check('list warrior', listPresets({ classId: 'warrior' }).presets.length === 9);
check('list bow legendary', listPresets({ weaponKind: 'bow', grade: 'legendary' }).presets.length === 1);
check('list archer rejected', listPresets({ classId: 'archer' }).ok === false);
check('list paladin rejected', listPresets({ classId: 'paladin' }).ok === false);
check('list bad key', listPresets({ rarity: 'rare' }).ok === false);

// 위조 프리셋 반례
const base = clone(byId('trail_sword_rare'));
check('class mismatch', validatePreset({ ...base, classId: 'mage' }).ok === false);
check('archer class', validatePreset({ ...clone(byId('trail_bow_rare')), classId: 'archer' }).ok === false);
check('label english', validatePreset({ ...base, labelKo: 'sword trail' }).ok === false);
check('label numeric', validatePreset({ ...base, labelKo: 123 }).ok === false);
check('color grade mismatch', validatePreset({ ...base, colorHex: '#FFB347' }).ok === false);
check('common glow forged', validatePreset({ ...clone(byId('trail_sword_common')), glowPct: 10 }).ok === false);
check('legendary glow low', validatePreset({ ...clone(byId('trail_sword_legendary')), glowPct: 40 }).ok === false);
check('mobile over desktop', validatePreset({ ...base, mobileSegmentCount: 19 }).ok === false);
check('mobile cap', validatePreset({ ...clone(byId('trail_dagger_legendary')), mobileSegmentCount: 17 }).ok === false);
check('segment grade range', validatePreset({ ...clone(byId('trail_sword_common')), segmentCount: 20, maxPoints: 21 }).ok === false);
check('huge lifetime', validatePreset({ ...base, lifetimeMs: 1e250 }).ok === false);
check('max value width', validatePreset({ ...base, widthM: Number.MAX_VALUE }).ok === false);
check('nan opacity', validatePreset({ ...base, opacityPct: NaN }).ok === false);
check('extra key', validatePreset({ ...base, receiptId: 'x' }).ok === false);
check('missing key', (() => { const c = { ...base }; delete c.glowPct; return validatePreset(c).ok === false; })());
check('additive mismatch', validatePreset({ ...clone(byId('trail_sword_common')), additive: true }).ok === false);
check('prototype kind', validatePreset({ ...base, weaponKind: 'constructor' }).ok === false);

// 던지는 getter 미실행
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'glowPct', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
check('getter rejected', validatePreset(evil).ok === false);
check('getter not executed', getterCalls === 0);
const evilHidden = { ...base };
Object.defineProperty(evilHidden, 'secret', { enumerable: false, get() { getterCalls++; throw new Error('boom'); } });
check('non-enumerable getter rejected', validatePreset(evilHidden).ok === false);
check('non-enumerable getter not executed', getterCalls === 0);

// 카탈로그 반례
check('catalog duplicate', validateCatalog([...WEAPON_TRAIL_PRESETS.slice(0, 17), WEAPON_TRAIL_PRESETS[0]]).ok === false);
check('catalog missing', validateCatalog(WEAPON_TRAIL_PRESETS.slice(0, 17)).ok === false);
const sparse = [...WEAPON_TRAIL_PRESETS]; delete sparse[3];
check('catalog sparse', validateCatalog(sparse).ok === false);
const nonMono = clone(WEAPON_TRAIL_PRESETS);
nonMono.find((p) => p.id === 'trail_sword_rare').lifetimeMs = 600;
check('catalog non-monotonic', validateCatalog(nonMono).ok === false);

// planTrail
const plan = (over = {}) => planTrail({
  presetId: 'trail_sword_legendary', quality: 'high', platform: 'desktop',
  bloomActive: true, reducedMotion: false, swingSpeedMps: 12, ...over,
});
check('plan high desktop', plan().segmentCount === 26 && plan().glowPct === 60 && plan().visible === true);
check('plan mobile cap', plan({ platform: 'mobile' }).segmentCount === 16);
check('plan low quality', plan({ quality: 'low' }).segmentCount === 13);
check('plan mobile low floor', plan({ platform: 'mobile', quality: 'low' }).segmentCount === 8);
check('plan bloom bypass glow 0', plan({ bloomActive: false }).glowPct === 0);
check('plan slow hidden', plan({ swingSpeedMps: 1 }).visible === false && plan({ swingSpeedMps: 1 }).opacityPct === 0);
check('plan speed opacity scale', plan({ swingSpeedMps: 4 }).opacityPct === 38);
check('plan reduced motion', plan({ reducedMotion: true }).lifetimeMs === 200 && plan({ reducedMotion: true }).opacityPct === 38);
check('plan huge speed', plan({ swingSpeedMps: 1e250 }).ok === false);
check('plan negative speed', plan({ swingSpeedMps: -1 }).ok === false);
check('plan bad quality', plan({ quality: 'ultra' }).ok === false);
check('plan bad platform', plan({ platform: 'ios' }).ok === false);
check('plan extra key', plan({ receiptId: 'x' }).ok === false);
let planGetter = 0;
const evilPlan = { presetId: 'trail_sword_rare', quality: 'high', platform: 'desktop', bloomActive: true, reducedMotion: false };
Object.defineProperty(evilPlan, 'swingSpeedMps', { enumerable: true, get() { planGetter++; throw new Error('boom'); } });
check('plan getter rejected', planTrail(evilPlan).ok === false && planGetter === 0);

// sampleTrail
const pts = (n, stepMs = 20, startMs = 0) =>
  Array.from({ length: n }, (_, i) => ({ x: i * 0.1, y: 1, z: 0, tMs: startMs + i * stepMs }));
const sample = (over = {}) => sampleTrail({ presetId: 'trail_sword_legendary', nowMs: 200, points: pts(11), ...over });
const s1 = sample();
check('sample ok', s1.ok === true && s1.samples.length === 11 && s1.droppedExpired === 0);
check('sample head alpha max', s1.samples[10].alphaPct === 75);
check('sample alpha monotonic', s1.samples.every((s, i, a) => i === 0 || s.alphaPct >= a[i - 1].alphaPct));
check('sample width taper head widest', s1.samples[10].widthM === 0.28 && s1.samples[0].widthM < 0.28);
const sExpired = sampleTrail({ presetId: 'trail_sword_legendary', nowMs: 1000, points: pts(11) });
check('sample expired dropped', sExpired.samples.length === 0 && sExpired.droppedExpired === 11);
const sMixed = sampleTrail({ presetId: 'trail_sword_legendary', nowMs: 500, points: pts(26) });
check('sample partial expiry', sMixed.droppedExpired > 0 && sMixed.samples.length > 0);
const sTrunc = sampleTrail({ presetId: 'trail_dagger_common', nowMs: 150, points: pts(20, 5, 50) });
check('sample truncated to maxPoints', sTrunc.samples.length === 15 && sTrunc.truncated === 5);
check('sample future point', sample({ points: [{ x: 0, y: 0, z: 0, tMs: 201 }] }).ok === false);
check('sample time order', sample({ points: [
  { x: 0, y: 0, z: 0, tMs: 100 }, { x: 0, y: 0, z: 0, tMs: 50 }] }).ok === false);
check('sample huge coord', sample({ points: [{ x: 1e250, y: 0, z: 0, tMs: 0 }] }).ok === false);
check('sample coord cap', sample({ points: [{ x: 1001, y: 0, z: 0, tMs: 0 }] }).ok === false);
check('sample too many points', sample({ points: pts(129, 1) }).ok === false);
const sparsePts = pts(5); delete sparsePts[2];
check('sample sparse points', sample({ points: sparsePts }).ok === false);
check('sample point extra key', sample({ points: [{ x: 0, y: 0, z: 0, tMs: 0, hp: 1 }] }).ok === false);
check('sample empty points', sample({ points: [] }).ok === true && sample({ points: [] }).samples.length === 0);
let sampleGetter = 0;
const evilPoint = { y: 0, z: 0, tMs: 0 };
Object.defineProperty(evilPoint, 'x', { enumerable: true, get() { sampleGetter++; throw new Error('boom'); } });
check('sample getter rejected', sample({ points: [evilPoint] }).ok === false && sampleGetter === 0);

console.log(`QA ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
