// WW5 postfx_presets_ww5.js — 지역별 빛내림·보스전/위기 비네팅·카메라 줌 연출 프리셋
// 순수 ES module, DOM/Math.random 없음. 숫자는 테스트 가설이며 실제 렌더/실기기 미검증.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  render: 'unverified',
  device: 'unverified',
  integration: 'not-integrated',
});
export const PRESET_KINDS = Object.freeze(['region', 'boss', 'crisis', 'victory']);
export const REGION_IDS = Object.freeze([
  'arden_town', 'blood_waste', 'cursed_forest', 'catacomb', 'harbor_fortress',
]);
export const EASINGS = Object.freeze(['linear', 'easeOut', 'easeInOut']);
export const POSTFX_LIMITS = Object.freeze({
  godRayIntensityMax: 0.85, godRaySamplesDesktopMax: 64, godRaySamplesMobileMax: 24,
  vignetteStrengthMax: 0.9, bloomStrengthMax: 0.6, chromaticMax: 0.01,
  fovMin: 35, fovMax: 75, zoomScaleMin: 0.7, zoomScaleMax: 1.6,
  durationSecMax: 4, pulseHzMax: 2,
});
const HEX = /^#[0-9a-f]{6}$/;
const HANGUL = /[가-힣]/;
const LATIN = /[A-Za-z]/;

function snap(v, depth = 0) {
  if (depth > 6) throw new Error('too-deep');
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, String(i));
      if (!d || !('value' in d)) throw new Error('sparse-or-accessor');
      out[i] = snap(d.value, depth + 1);
    }
    return out;
  }
  const out = {};
  for (const k of Object.keys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !('value' in d)) throw new Error('accessor');
    out[k] = snap(d.value, depth + 1);
  }
  return out;
}
function safeSnap(v) { try { return { ok: true, value: snap(v) }; } catch { return { ok: false, value: null }; } }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
function exactKeys(o, keys, errs, path) {
  if (!isObj(o)) { errs.push(`${path}:not-object`); return false; }
  const ks = Object.keys(o).sort(), want = [...keys].sort();
  if (ks.length !== want.length || ks.some((k, i) => k !== want[i])) errs.push(`${path}:keys`);
  return true;
}

const P = (id, regionId, kind, labelKo, godRays, vignette, camera, bloom, chromatic) =>
  ({ id, regionId, kind, labelKo, godRays, vignette, camera, bloom, chromaticAberration: chromatic });
const GR = (enabled, intensity, angleDeg, colorHex, samplesDesktop, samplesMobile) =>
  ({ enabled, intensity, angleDeg, colorHex, samplesDesktop, samplesMobile });
const VG = (strength, radius, softness, colorHex, pulseHz) => ({ strength, radius, softness, colorHex, pulseHz });
const CAM = (fovDeg, zoomScale, durationSec, easing) => ({ fovDeg, zoomScale, durationSec, easing });

export const POSTFX_PRESETS = Object.freeze([
  P('arden_town_day', 'arden_town', 'region', '아르덴 성 낮 빛내림',
    GR(true, 0.45, 35, '#ffe8b0', 48, 16), VG(0.18, 0.85, 0.45, '#1a1208', 0), CAM(55, 1.0, 1.2, 'easeInOut'), 0.25, 0.001),
  P('blood_waste_dusk', 'blood_waste', 'region', '피의 황야 황혼',
    GR(true, 0.6, 12, '#ff9a5c', 48, 16), VG(0.32, 0.75, 0.4, '#200a06', 0), CAM(58, 0.95, 1.5, 'easeInOut'), 0.3, 0.002),
  P('cursed_forest_canopy', 'cursed_forest', 'region', '저주받은 숲 나뭇잎 빛줄기',
    GR(true, 0.7, 48, '#b8ffb0', 64, 24), VG(0.38, 0.7, 0.5, '#061206', 0), CAM(52, 1.05, 1.4, 'easeInOut'), 0.2, 0.001),
  P('catacomb_gloom', 'catacomb', 'region', '카타콤 어둠',
    GR(false, 0, 0, '#000000', 0, 0), VG(0.55, 0.6, 0.35, '#000000', 0), CAM(48, 1.1, 1.0, 'easeOut'), 0.12, 0.003),
  P('harbor_fortress_morning', 'harbor_fortress', 'region', '항구 요새 아침 바다 빛',
    GR(true, 0.5, 28, '#cfe8ff', 48, 16), VG(0.2, 0.85, 0.45, '#081018', 0), CAM(56, 0.98, 1.2, 'easeInOut'), 0.28, 0.001),
  P('boss_arena_focus', 'catacomb', 'boss', '보스전 집중 비네팅',
    GR(true, 0.35, 60, '#ffd0d0', 32, 12), VG(0.65, 0.55, 0.3, '#140404', 0.5), CAM(44, 1.25, 0.8, 'easeOut'), 0.4, 0.004),
  P('crisis_low_hp', 'blood_waste', 'crisis', '위기 체력 붉은 비네팅',
    GR(false, 0, 0, '#000000', 0, 0), VG(0.8, 0.5, 0.25, '#300000', 1.2), CAM(42, 1.15, 0.4, 'easeOut'), 0.1, 0.008),
  P('victory_release', 'arden_town', 'victory', '승리 빛 풀림',
    GR(true, 0.8, 40, '#fff3c0', 64, 24), VG(0.08, 0.95, 0.6, '#201808', 0), CAM(60, 0.85, 2.0, 'easeInOut'), 0.5, 0),
].map((p) => Object.freeze(p)));
export const PRESET_IDS = Object.freeze(POSTFX_PRESETS.map((p) => p.id));

export function validatePreset(input) {
  const s = safeSnap(input);
  if (!s.ok) return { ok: false, errors: ['unsafe-input'] };
  const p = s.value, errs = [];
  if (!exactKeys(p, ['id', 'regionId', 'kind', 'labelKo', 'godRays', 'vignette', 'camera', 'bloom', 'chromaticAberration'], errs, 'preset'))
    return { ok: false, errors: errs };
  if (!PRESET_IDS.includes(p.id)) errs.push('id:unregistered');
  if (!REGION_IDS.includes(p.regionId)) errs.push('regionId:unregistered');
  if (!PRESET_KINDS.includes(p.kind)) errs.push('kind:unregistered');
  if (typeof p.labelKo !== 'string' || !HANGUL.test(p.labelKo) || LATIN.test(p.labelKo) || p.labelKo.length > 40)
    errs.push('labelKo:must-be-korean-only');
  // catalog identity: id/kind/region must match registered row (no relabeling)
  const row = POSTFX_PRESETS.find((r) => r.id === p.id);
  if (row && (row.kind !== p.kind || row.regionId !== p.regionId)) errs.push('identity:mismatch');

  if (exactKeys(p.godRays, ['enabled', 'intensity', 'angleDeg', 'colorHex', 'samplesDesktop', 'samplesMobile'], errs, 'godRays')) {
    const g = p.godRays;
    if (typeof g.enabled !== 'boolean') errs.push('godRays.enabled');
    if (!num(g.intensity, 0, POSTFX_LIMITS.godRayIntensityMax)) errs.push('godRays.intensity');
    if (!num(g.angleDeg, -90, 90)) errs.push('godRays.angleDeg');
    if (typeof g.colorHex !== 'string' || !HEX.test(g.colorHex)) errs.push('godRays.colorHex');
    if (!Number.isInteger(g.samplesDesktop) || g.samplesDesktop < 0 || g.samplesDesktop > POSTFX_LIMITS.godRaySamplesDesktopMax) errs.push('godRays.samplesDesktop');
    if (!Number.isInteger(g.samplesMobile) || g.samplesMobile < 0 || g.samplesMobile > POSTFX_LIMITS.godRaySamplesMobileMax) errs.push('godRays.samplesMobile');
    if (Number.isInteger(g.samplesDesktop) && Number.isInteger(g.samplesMobile) && g.samplesMobile > g.samplesDesktop)
      errs.push('godRays.mobile>desktop');
    if (g.enabled === false && (g.intensity !== 0 || g.samplesDesktop !== 0 || g.samplesMobile !== 0)) errs.push('godRays:disabled-must-be-zero');
    if (g.enabled === true && (g.intensity <= 0 || g.samplesDesktop <= 0)) errs.push('godRays:enabled-must-be-positive');
  }
  if (exactKeys(p.vignette, ['strength', 'radius', 'softness', 'colorHex', 'pulseHz'], errs, 'vignette')) {
    const v = p.vignette;
    if (!num(v.strength, 0, POSTFX_LIMITS.vignetteStrengthMax)) errs.push('vignette.strength');
    if (!num(v.radius, 0.3, 1)) errs.push('vignette.radius');
    if (!num(v.softness, 0, 1)) errs.push('vignette.softness');
    if (typeof v.colorHex !== 'string' || !HEX.test(v.colorHex)) errs.push('vignette.colorHex');
    if (!num(v.pulseHz, 0, POSTFX_LIMITS.pulseHzMax)) errs.push('vignette.pulseHz');
    if (p.kind === 'region' && v.pulseHz !== 0) errs.push('vignette:region-no-pulse');
    if ((p.kind === 'boss' || p.kind === 'crisis') && v.strength < 0.5) errs.push('vignette:boss-crisis-strong');
    if (p.kind === 'crisis' && v.pulseHz <= 0) errs.push('vignette:crisis-must-pulse');
  }
  if (exactKeys(p.camera, ['fovDeg', 'zoomScale', 'durationSec', 'easing'], errs, 'camera')) {
    const c = p.camera;
    if (!num(c.fovDeg, POSTFX_LIMITS.fovMin, POSTFX_LIMITS.fovMax)) errs.push('camera.fovDeg');
    if (!num(c.zoomScale, POSTFX_LIMITS.zoomScaleMin, POSTFX_LIMITS.zoomScaleMax)) errs.push('camera.zoomScale');
    if (!num(c.durationSec, 0, POSTFX_LIMITS.durationSecMax) || c.durationSec <= 0) errs.push('camera.durationSec');
    if (!EASINGS.includes(c.easing)) errs.push('camera.easing');
    if (p.kind === 'boss' && c.zoomScale <= 1) errs.push('camera:boss-zoom-in');
  }
  if (!num(p.bloom, 0, POSTFX_LIMITS.bloomStrengthMax)) errs.push('bloom');
  if (!num(p.chromaticAberration, 0, POSTFX_LIMITS.chromaticMax)) errs.push('chromaticAberration');
  return { ok: errs.length === 0, errors: errs };
}

export function validateCatalog(input = POSTFX_PRESETS) {
  const s = safeSnap(input);
  if (!s.ok || !Array.isArray(s.value)) return { ok: false, errors: ['catalog:not-array'] };
  const errs = [], seen = new Set();
  if (s.value.length !== POSTFX_PRESETS.length) errs.push('catalog:size');
  for (const p of s.value) {
    const r = validatePreset(p);
    if (!r.ok) errs.push(...r.errors.map((e) => `${p && p.id}:${e}`));
    if (isObj(p)) { if (seen.has(p.id)) errs.push(`dup:${p.id}`); seen.add(p.id); }
  }
  for (const id of PRESET_IDS) if (!seen.has(id)) errs.push(`missing:${id}`);
  for (const r of REGION_IDS)
    if (!s.value.some((p) => isObj(p) && p.regionId === r && p.kind === 'region')) errs.push(`region-missing:${r}`);
  return { ok: errs.length === 0, errors: errs };
}

export function getPreset(id) {
  if (typeof id !== 'string' || !PRESET_IDS.includes(id)) return null;
  return POSTFX_PRESETS.find((p) => p.id === id);
}
export function listPresets(kind = null) {
  if (kind !== null && !PRESET_KINDS.includes(kind)) return null;
  return POSTFX_PRESETS.filter((p) => kind === null || p.kind === kind);
}

// 위기(체력 25% 미만) > 보스전 > 지역 순으로 프리셋 선택. 잘못된 입력은 null(fail-closed).
export function planPostFx(input) {
  const s = safeSnap(input);
  if (!s.ok || !isObj(s.value)) return null;
  const o = s.value, errs = [];
  exactKeys(o, ['regionId', 'hpRatio', 'inBossFight', 'device'], errs, 'plan');
  if (errs.length || !REGION_IDS.includes(o.regionId)) return null;
  if (!num(o.hpRatio, 0, 1) || typeof o.inBossFight !== 'boolean') return null;
  if (o.device !== 'desktop' && o.device !== 'mobile') return null;
  let preset;
  if (o.hpRatio < 0.25) preset = getPreset('crisis_low_hp');
  else if (o.inBossFight) preset = getPreset('boss_arena_focus');
  else preset = POSTFX_PRESETS.find((p) => p.regionId === o.regionId && p.kind === 'region');
  const samples = o.device === 'mobile' ? preset.godRays.samplesMobile : preset.godRays.samplesDesktop;
  return Object.freeze({
    presetId: preset.id, labelKo: preset.labelKo, kind: preset.kind,
    godRaySamples: samples, vignetteStrength: preset.vignette.strength,
    pulseHz: preset.vignette.pulseHz, fovDeg: preset.camera.fovDeg,
    zoomScale: preset.camera.zoomScale, durationSec: preset.camera.durationSec,
    easing: preset.camera.easing, verification: VERIFICATION_LEVELS,
  });
}

const lerp = (a, b, t) => a + (b - a) * t;
export function planTransition(fromId, toId, t) {
  const a = getPreset(fromId), b = getPreset(toId);
  if (!a || !b || !num(t, 0, 1)) return null;
  return Object.freeze({
    fromId, toId, t,
    godRayIntensity: lerp(a.godRays.intensity, b.godRays.intensity, t),
    vignetteStrength: lerp(a.vignette.strength, b.vignette.strength, t),
    fovDeg: lerp(a.camera.fovDeg, b.camera.fovDeg, t),
    zoomScale: lerp(a.camera.zoomScale, b.camera.zoomScale, t),
    bloom: lerp(a.bloom, b.bloom, t),
  });
}
