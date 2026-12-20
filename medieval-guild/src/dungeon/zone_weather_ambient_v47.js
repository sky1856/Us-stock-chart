// VV1 — 구역별 날씨·환경음 프리셋 (engine v4.7 데이터 스탠다드)
// 순수 ES module: DOM/Math.random 없음, 입력→반환, 오염 입력 fail-closed.
// 숫자는 테스트 가설이며 실제 렌더/사운드/실기기 성능은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA: 'data-only',
  INTEGRATION: 'integration-unverified',
  DEVICE: 'device-unverified',
});

export const REQUIRED_ZONE_IDS = Object.freeze([
  'arden_town', 'blood_wastes', 'cursed_forest', 'catacombs', 'act2_harbor',
]);

export const WEATHER_KINDS = Object.freeze(['clear', 'light_fog', 'rain', 'swamp_fog', 'drip', 'sea_breeze']);
export const PRECIPITATION_KINDS = Object.freeze(['none', 'rain', 'drip']);
export const PARTICLE_KINDS = Object.freeze(['none', 'fog_motes', 'rain_streaks', 'spores', 'dust_drips', 'sea_spray']);
export const AMBIENT_SOUND_IDS = Object.freeze([
  'campfire_crackle', 'village_murmur', 'rain_heavy', 'puddle_ripple', 'wind_gusts',
  'swamp_frogs', 'water_droplets', 'distant_chains', 'harbor_waves', 'gull_cries', 'rigging_creak',
]);
export const EFFECT_IDS = Object.freeze([
  'ground_fog_layer', 'rain_ripple_decals', 'swamp_mist_banks', 'drip_splash_rings', 'wave_foam_edge',
]);

export const WEATHER_LIMITS = Object.freeze({
  fogDensityMax: 0.85,
  windMpsMax: 18,
  visibilityMMin: 8,
  visibilityMMax: 400,
  transitionSecMax: 12,
  ambientVolumeMax: 0.8,
  ambientVolumeSumMax: 1.2,
  ambientLayersMax: 4,
  particlesDesktopMax: 4000,
  particlesMobileMax: 1500,
});

// 구역별 필수 구성: 날씨 종류·환경음·효과가 스펙과 정확히 맞아야 한다.
export const EXPECTED_ZONE_WEATHER = Object.freeze({
  arden_town: Object.freeze({ act: 1, weatherKind: 'light_fog', precipitation: 'none', particleKind: 'fog_motes', sounds: Object.freeze(['campfire_crackle', 'village_murmur']), effects: Object.freeze(['ground_fog_layer']) }),
  blood_wastes: Object.freeze({ act: 1, weatherKind: 'rain', precipitation: 'rain', particleKind: 'rain_streaks', sounds: Object.freeze(['rain_heavy', 'puddle_ripple']), effects: Object.freeze(['rain_ripple_decals']) }),
  cursed_forest: Object.freeze({ act: 1, weatherKind: 'swamp_fog', precipitation: 'none', particleKind: 'spores', sounds: Object.freeze(['wind_gusts', 'swamp_frogs']), effects: Object.freeze(['swamp_mist_banks']) }),
  catacombs: Object.freeze({ act: 1, weatherKind: 'drip', precipitation: 'drip', particleKind: 'dust_drips', sounds: Object.freeze(['water_droplets', 'distant_chains']), effects: Object.freeze(['drip_splash_rings']) }),
  act2_harbor: Object.freeze({ act: 2, weatherKind: 'sea_breeze', precipitation: 'none', particleKind: 'sea_spray', sounds: Object.freeze(['harbor_waves', 'gull_cries', 'rigging_creak']), effects: Object.freeze(['wave_foam_edge']) }),
});

const ZONE_SET = new Set(REQUIRED_ZONE_IDS);
const WEATHER_SET = new Set(WEATHER_KINDS);
const PRECIP_SET = new Set(PRECIPITATION_KINDS);
const PARTICLE_SET = new Set(PARTICLE_KINDS);
const SOUND_SET = new Set(AMBIENT_SOUND_IDS);
const EFFECT_SET = new Set(EFFECT_IDS);
const HEX_RE = /^#[0-9a-f]{6}$/;

function preset(id, zoneId, nameKo, weather, ambient, particles, effects) {
  return Object.freeze({
    id, zoneId, nameKo,
    act: EXPECTED_ZONE_WEATHER[zoneId].act,
    weather: Object.freeze(weather),
    ambient: Object.freeze(ambient.map((a) => Object.freeze(a))),
    particles: Object.freeze(particles),
    effects: Object.freeze([...effects]),
    verification: VERIFICATION_LEVELS.DATA,
  });
}

export const ZONE_WEATHER_PRESETS = Object.freeze([
  preset('wx_arden_town', 'arden_town', '아르덴 마을 맑음·약한 안개', {
    kind: 'light_fog', precipitation: 'none', fogDensity: 0.18, fogColor: '#c8cfd6',
    windMps: 1.2, windDirDeg: 90, visibilityM: 220, transitionSec: 4,
  }, [
    { soundId: 'campfire_crackle', volume: 0.45, loop: true },
    { soundId: 'village_murmur', volume: 0.3, loop: true },
  ], { kind: 'fog_motes', desktop: 600, mobile: 250 }, ['ground_fog_layer']),
  preset('wx_blood_wastes', 'blood_wastes', '피의 황야 비', {
    kind: 'rain', precipitation: 'rain', fogDensity: 0.42, fogColor: '#6b5a5e',
    windMps: 5.5, windDirDeg: 210, visibilityM: 90, transitionSec: 5,
  }, [
    { soundId: 'rain_heavy', volume: 0.6, loop: true },
    { soundId: 'puddle_ripple', volume: 0.35, loop: true },
  ], { kind: 'rain_streaks', desktop: 3200, mobile: 1300 }, ['rain_ripple_decals']),
  preset('wx_cursed_forest', 'cursed_forest', '저주받은 숲 늪 안개', {
    kind: 'swamp_fog', precipitation: 'none', fogDensity: 0.72, fogColor: '#5e6e5a',
    windMps: 3.4, windDirDeg: 160, visibilityM: 35, transitionSec: 6,
  }, [
    { soundId: 'wind_gusts', volume: 0.5, loop: true },
    { soundId: 'swamp_frogs', volume: 0.28, loop: true },
  ], { kind: 'spores', desktop: 1400, mobile: 600 }, ['swamp_mist_banks']),
  preset('wx_catacombs', 'catacombs', '카타콤 물방울', {
    kind: 'drip', precipitation: 'drip', fogDensity: 0.3, fogColor: '#3a3f4a',
    windMps: 0.2, windDirDeg: 0, visibilityM: 55, transitionSec: 3,
  }, [
    { soundId: 'water_droplets', volume: 0.5, loop: true },
    { soundId: 'distant_chains', volume: 0.18, loop: true },
  ], { kind: 'dust_drips', desktop: 500, mobile: 220 }, ['drip_splash_rings']),
  preset('wx_act2_harbor', 'act2_harbor', '2막 항구 파도', {
    kind: 'sea_breeze', precipitation: 'none', fogDensity: 0.22, fogColor: '#b9c9d4',
    windMps: 7.8, windDirDeg: 250, visibilityM: 260, transitionSec: 5,
  }, [
    { soundId: 'harbor_waves', volume: 0.55, loop: true },
    { soundId: 'gull_cries', volume: 0.25, loop: true },
    { soundId: 'rigging_creak', volume: 0.2, loop: true },
  ], { kind: 'sea_spray', desktop: 1100, mobile: 480 }, ['wave_foam_edge']),
]);

// --- fail-closed 스냅샷: 접근자(getter)는 실행하지 않고 거부, sparse 거부 ---
function snapshot(value, path, errors, depth = 0) {
  if (depth > 6) { errors.push(`${path}:too-deep`); return undefined; }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d) { errors.push(`${path}[${i}]:sparse`); return undefined; }
      if (!('value' in d)) { errors.push(`${path}[${i}]:accessor`); return undefined; }
      out.push(snapshot(d.value, `${path}[${i}]`, errors, depth + 1));
    }
    return out;
  }
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) { errors.push(`${path}.${key}:accessor`); return undefined; }
    out[key] = snapshot(d.value, `${path}.${key}`, errors, depth + 1);
  }
  return out;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};
const sameSet = (a, b) => a.length === b.length && b.every((x) => a.includes(x));

export function validatePreset(input) {
  const errors = [];
  const p = snapshot(input, 'preset', errors);
  if (errors.length || !p || typeof p !== 'object' || Array.isArray(p)) {
    return { ok: false, errors: errors.length ? errors : ['preset:not-object'] };
  }
  if (!exactKeys(p, ['id', 'zoneId', 'nameKo', 'act', 'weather', 'ambient', 'particles', 'effects', 'verification'])) {
    errors.push('preset:keys');
  }
  if (!isStr(p.id) || !/^wx_[a-z0-9_]+$/.test(p.id)) errors.push('id:invalid');
  if (!ZONE_SET.has(p.zoneId)) { errors.push('zoneId:unregistered'); return { ok: false, errors }; }
  const exp = EXPECTED_ZONE_WEATHER[p.zoneId];
  if (p.id !== `wx_${p.zoneId}`) errors.push('id:zone-mismatch');
  if (!isStr(p.nameKo)) errors.push('nameKo:invalid');
  if (p.act !== exp.act) errors.push('act:mismatch');
  if (p.verification !== VERIFICATION_LEVELS.DATA) errors.push('verification:invalid');

  const w = p.weather;
  if (!w || typeof w !== 'object' || Array.isArray(w)
    || !exactKeys(w, ['kind', 'precipitation', 'fogDensity', 'fogColor', 'windMps', 'windDirDeg', 'visibilityM', 'transitionSec'])) {
    errors.push('weather:keys');
  } else {
    if (!WEATHER_SET.has(w.kind)) errors.push('weather.kind:unregistered');
    else if (w.kind !== exp.weatherKind) errors.push('weather.kind:zone-mismatch');
    if (!PRECIP_SET.has(w.precipitation)) errors.push('weather.precipitation:unregistered');
    else if (w.precipitation !== exp.precipitation) errors.push('weather.precipitation:zone-mismatch');
    if (!isNum(w.fogDensity) || w.fogDensity < 0 || w.fogDensity > WEATHER_LIMITS.fogDensityMax) errors.push('weather.fogDensity:range');
    if (!isStr(w.fogColor) || !HEX_RE.test(w.fogColor)) errors.push('weather.fogColor:invalid');
    if (!isNum(w.windMps) || w.windMps < 0 || w.windMps > WEATHER_LIMITS.windMpsMax) errors.push('weather.windMps:range');
    if (!isNum(w.windDirDeg) || w.windDirDeg < 0 || w.windDirDeg >= 360) errors.push('weather.windDirDeg:range');
    if (!isNum(w.visibilityM) || w.visibilityM < WEATHER_LIMITS.visibilityMMin || w.visibilityM > WEATHER_LIMITS.visibilityMMax) errors.push('weather.visibilityM:range');
    if (!isNum(w.transitionSec) || w.transitionSec <= 0 || w.transitionSec > WEATHER_LIMITS.transitionSecMax) errors.push('weather.transitionSec:range');
    // 안개가 짙을수록 가시거리 상한이 낮아져야 한다 (모순 프리셋 차단)
    if (isNum(w.fogDensity) && isNum(w.visibilityM) && w.visibilityM > 400 * (1 - w.fogDensity) + 40) {
      errors.push('weather:fog-visibility-inconsistent');
    }
  }

  if (!Array.isArray(p.ambient) || p.ambient.length === 0 || p.ambient.length > WEATHER_LIMITS.ambientLayersMax) {
    errors.push('ambient:empty-or-too-many');
  } else {
    const seen = new Set();
    let sum = 0;
    for (const a of p.ambient) {
      if (!a || typeof a !== 'object' || Array.isArray(a) || !exactKeys(a, ['soundId', 'volume', 'loop'])) {
        errors.push('ambient:keys'); continue;
      }
      if (!SOUND_SET.has(a.soundId)) errors.push(`ambient.soundId:unregistered:${String(a.soundId)}`);
      if (seen.has(a.soundId)) errors.push(`ambient.soundId:duplicate:${String(a.soundId)}`);
      seen.add(a.soundId);
      if (!isNum(a.volume) || a.volume <= 0 || a.volume > WEATHER_LIMITS.ambientVolumeMax) errors.push('ambient.volume:range');
      else sum += a.volume;
      if (a.loop !== true) errors.push('ambient.loop:must-be-true');
    }
    if (sum > WEATHER_LIMITS.ambientVolumeSumMax) errors.push('ambient.volume:sum-too-high');
    if (!sameSet([...seen], [...exp.sounds])) errors.push('ambient:zone-sounds-mismatch');
  }

  const pt = p.particles;
  if (!pt || typeof pt !== 'object' || Array.isArray(pt) || !exactKeys(pt, ['kind', 'desktop', 'mobile'])) {
    errors.push('particles:keys');
  } else {
    if (!PARTICLE_SET.has(pt.kind)) errors.push('particles.kind:unregistered');
    else if (pt.kind !== exp.particleKind) errors.push('particles.kind:zone-mismatch');
    for (const axis of ['desktop', 'mobile']) {
      if (!Number.isInteger(pt[axis]) || pt[axis] < 0) errors.push(`particles.${axis}:invalid`);
    }
    if (Number.isInteger(pt.desktop) && pt.desktop > WEATHER_LIMITS.particlesDesktopMax) errors.push('particles.desktop:over-cap');
    if (Number.isInteger(pt.mobile) && pt.mobile > WEATHER_LIMITS.particlesMobileMax) errors.push('particles.mobile:over-cap');
    if (Number.isInteger(pt.desktop) && Number.isInteger(pt.mobile) && pt.mobile > pt.desktop) errors.push('particles:mobile-over-desktop');
  }

  if (!Array.isArray(p.effects) || p.effects.length === 0) {
    errors.push('effects:empty');
  } else {
    for (const e of p.effects) if (!EFFECT_SET.has(e)) errors.push(`effects:unregistered:${String(e)}`);
    if (new Set(p.effects).size !== p.effects.length) errors.push('effects:duplicate');
    if (!sameSet(p.effects, [...exp.effects])) errors.push('effects:zone-mismatch');
  }

  return { ok: errors.length === 0, errors };
}

export function validateCatalog(input = ZONE_WEATHER_PRESETS) {
  const errors = [];
  const list = snapshot(input, 'catalog', errors);
  if (errors.length || !Array.isArray(list)) {
    return { ok: false, errors: errors.length ? errors : ['catalog:not-array'] };
  }
  if (list.length === 0) errors.push('catalog:empty');
  const zones = new Set();
  const ids = new Set();
  for (const p of list) {
    const r = validatePreset(p);
    if (!r.ok) errors.push(...r.errors);
    if (p && typeof p === 'object') {
      if (zones.has(p.zoneId)) errors.push(`catalog:duplicate-zone:${String(p.zoneId)}`);
      zones.add(p.zoneId);
      if (ids.has(p.id)) errors.push(`catalog:duplicate-id:${String(p.id)}`);
      ids.add(p.id);
    }
  }
  for (const z of REQUIRED_ZONE_IDS) if (!zones.has(z)) errors.push(`catalog:missing-required:${z}`);
  if (list.length !== REQUIRED_ZONE_IDS.length) errors.push('catalog:count-mismatch');
  return { ok: errors.length === 0, errors };
}

export function getPreset(zoneId) {
  if (!ZONE_SET.has(zoneId)) return null;
  return ZONE_WEATHER_PRESETS.find((p) => p.zoneId === zoneId) ?? null;
}

export function listPresets(act) {
  if (act === undefined) return [...ZONE_WEATHER_PRESETS];
  if (act !== 1 && act !== 2) return null;
  return ZONE_WEATHER_PRESETS.filter((p) => p.act === act);
}

const lerp = (a, b, t) => a + (b - a) * t;
const round4 = (v) => Math.round(v * 10000) / 10000;

// 구역 전환 계획: t(0..1) 보간 + 환경음 크로스페이드. 무효 입력은 null (fail-closed).
export function planTransition(fromZoneId, toZoneId, t) {
  const from = getPreset(fromZoneId);
  const to = getPreset(toZoneId);
  if (!from || !to || !isNum(t) || t < 0 || t > 1) return null;
  const gains = new Map();
  for (const a of from.ambient) gains.set(a.soundId, (gains.get(a.soundId) ?? 0) + a.volume * (1 - t));
  for (const a of to.ambient) gains.set(a.soundId, (gains.get(a.soundId) ?? 0) + a.volume * t);
  return Object.freeze({
    fromZoneId, toZoneId, t,
    fogDensity: round4(lerp(from.weather.fogDensity, to.weather.fogDensity, t)),
    windMps: round4(lerp(from.weather.windMps, to.weather.windMps, t)),
    visibilityM: round4(lerp(from.weather.visibilityM, to.weather.visibilityM, t)),
    particlesDesktop: Math.round(lerp(from.particles.desktop, to.particles.desktop, t)),
    particlesMobile: Math.round(lerp(from.particles.mobile, to.particles.mobile, t)),
    ambientGains: Object.freeze([...gains.entries()]
      .filter(([, v]) => v > 0)
      .map(([soundId, volume]) => Object.freeze({ soundId, volume: round4(volume) }))),
    verification: VERIFICATION_LEVELS.DATA,
  });
}
