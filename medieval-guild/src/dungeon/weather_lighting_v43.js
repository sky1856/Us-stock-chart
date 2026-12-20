// LL2 — 구역별 날씨·원화풍 환경 조명 프리셋 v4.3 (순수 데이터 정의 모듈)
// 근거: v4.3 STD 재질 코드 8종(10_textures.js STD.CODE_ORDER), 젖은 바닥 WET_COBBLE 연계(JJ2 pool),
// 화로/횃불 따뜻한 광원 대비(JJ3 프롭 발광 힌트, 블룸은 엔진 VFX.Bloom 담당),
// 모바일 tier 축소 규약(43_slash_vfx.js Lightweight Bloom 1/6 해상도·1회 블러).
// 구역: 아르덴 성 거점 · 야외 필드 · 지하묘지(crypt) · 피의 회랑(corridor) · 심연(abyss).
// 이 모듈은 데이터 정의만 한다. 실제 파티클/조명 렌더, 구역 전환 연출, 실기기 프레임은 미검증.
// 모든 숫자는 테스트 가설이며 엔진 통합 시 실측으로 교체해야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-qa',
  load: 'unverified',
  render: 'unverified',
  zoneTransition: 'unverified',
  realDevice: 'unverified',
  numbersAreHypotheses: true,
});

// v4.3 STD 재질 코드 8종 (10_textures.js STD.CODE_ORDER)
export const STD_CODES = Object.freeze([
  'STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE',
  'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS',
]);

export const ZONE_ORDER = Object.freeze(['arden_keep', 'field', 'crypt', 'corridor', 'abyss']);
export const ZONES = Object.freeze({
  arden_keep: Object.freeze({ ko: '아르덴 성 거점', kind: 'hub' }),
  field: Object.freeze({ ko: '야외 필드', kind: 'outdoor' }),
  crypt: Object.freeze({ ko: '지하묘지', kind: 'dungeon' }),
  corridor: Object.freeze({ ko: '피의 회랑', kind: 'dungeon' }),
  abyss: Object.freeze({ ko: '심연', kind: 'dungeon' }),
});

// 날씨 파티클 3종: 빗줄기 · 불티 · 낮은 안개
export const PARTICLE_KINDS = Object.freeze(['rain', 'embers', 'low_fog']);
export const PARTICLE_KO = Object.freeze({ rain: '빗줄기', embers: '불티', low_fog: '낮은 안개' });

// 모바일 예산 상한(가설): 구역당 총 파티클, 드로우콜
export const MOBILE_BUDGET = Object.freeze({
  maxParticlesPerZone: 900,
  maxDrawCallsPerZone: 6,
  bloomResScale: 1 / 6,   // v4.3 Lightweight Bloom 모바일 tier
  bloomBlurPasses: 1,
});

const freezeDeep = (v) => {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) freezeDeep(v[k]); Object.freeze(v); }
  return v;
};

// 프리셋 필드:
// particles: 종류별 {count(데스크톱), mobileScale(0~1), speedMps, sizeM, opacity(0~1), color #rrggbb}
// lighting: ambient/key/fill/rim {color, intensity}, exposure, hearthWarmth(따뜻한 화로 광원 비중 0~1)
// fog: {color, density, nearM, farM}  wetGround: {stdCode, reflectStrength, roughness, puddleCoverage}
// wind: {dirDeg, speedMps}  transitionSec: 구역 진입 시 프리셋 보간 시간(초, 가설)
// budget: {drawCalls}
const P = (id, particles, lighting, fog, wetGround, wind, transitionSec, budget) =>
  ({ id, ko: ZONES[id].ko, kind: ZONES[id].kind, particles, lighting, fog, wetGround, wind, transitionSec, budget });

export const PRESETS = freezeDeep([
  P('arden_keep',
    { rain: { count: 500, mobileScale: 0.5, speedMps: 9.5, sizeM: 0.55, opacity: 0.35, color: '#aebfd0' },
      embers: { count: 90, mobileScale: 0.6, speedMps: 0.45, sizeM: 0.035, opacity: 0.8, color: '#ffb35c' },
      low_fog: { count: 60, mobileScale: 0.5, speedMps: 0.18, sizeM: 3.2, opacity: 0.10, color: '#8d99a8' } },
    { ambient: { color: '#5a6675', intensity: 0.55 }, key: { color: '#cfd8e2', intensity: 0.85 },
      fill: { color: '#7a8698', intensity: 0.35 }, rim: { color: '#ffb35c', intensity: 0.6 },
      exposure: 1.0, hearthWarmth: 0.65 },
    { color: '#6d7987', density: 0.012, nearM: 18, farM: 95 },
    { stdCode: 'WET_COBBLE', reflectStrength: 0.55, roughness: 0.32, puddleCoverage: 0.4 },
    { dirDeg: 215, speedMps: 1.6 }, 2.5, { drawCalls: 5 }),
  P('field',
    { rain: { count: 900, mobileScale: 0.45, speedMps: 11, sizeM: 0.65, opacity: 0.42, color: '#b6c7d8' },
      embers: { count: 0, mobileScale: 0.5, speedMps: 0.4, sizeM: 0.03, opacity: 0.0, color: '#ffb35c' },
      low_fog: { count: 140, mobileScale: 0.5, speedMps: 0.3, sizeM: 4.5, opacity: 0.16, color: '#93a3ad' } },
    { ambient: { color: '#4e5a63', intensity: 0.6 }, key: { color: '#c3d2de', intensity: 0.95 },
      fill: { color: '#6d7f8c', intensity: 0.4 }, rim: { color: '#9fb6c6', intensity: 0.35 },
      exposure: 1.05, hearthWarmth: 0.1 },
    { color: '#75838e', density: 0.016, nearM: 14, farM: 80 },
    { stdCode: 'WET_COBBLE', reflectStrength: 0.45, roughness: 0.4, puddleCoverage: 0.55 },
    { dirDeg: 240, speedMps: 3.2 }, 3.0, { drawCalls: 4 }),
  P('crypt',
    { rain: { count: 0, mobileScale: 0.5, speedMps: 9, sizeM: 0.5, opacity: 0.0, color: '#aebfd0' },
      embers: { count: 40, mobileScale: 0.6, speedMps: 0.3, sizeM: 0.028, opacity: 0.65, color: '#ff9a3c' },
      low_fog: { count: 180, mobileScale: 0.55, speedMps: 0.12, sizeM: 2.6, opacity: 0.22, color: '#7e8b8a' } },
    { ambient: { color: '#33393d', intensity: 0.38 }, key: { color: '#9fb4b8', intensity: 0.5 },
      fill: { color: '#4a5452', intensity: 0.25 }, rim: { color: '#ff9a3c', intensity: 0.7 },
      exposure: 0.9, hearthWarmth: 0.55 },
    { color: '#454f4d', density: 0.03, nearM: 6, farM: 42 },
    { stdCode: 'ANCIENT_STONE', reflectStrength: 0.22, roughness: 0.58, puddleCoverage: 0.18 },
    { dirDeg: 0, speedMps: 0.2 }, 2.0, { drawCalls: 4 }),
  P('corridor',
    { rain: { count: 0, mobileScale: 0.5, speedMps: 9, sizeM: 0.5, opacity: 0.0, color: '#aebfd0' },
      embers: { count: 160, mobileScale: 0.55, speedMps: 0.55, sizeM: 0.04, opacity: 0.85, color: '#ff7a45' },
      low_fog: { count: 90, mobileScale: 0.5, speedMps: 0.2, sizeM: 2.2, opacity: 0.14, color: '#6e5a56' } },
    { ambient: { color: '#3d3232', intensity: 0.42 }, key: { color: '#c8a894', intensity: 0.62 },
      fill: { color: '#5c4a44', intensity: 0.3 }, rim: { color: '#ff6a3d', intensity: 0.9 },
      exposure: 0.95, hearthWarmth: 0.8 },
    { color: '#54423e', density: 0.026, nearM: 7, farM: 48 },
    { stdCode: 'WET_COBBLE', reflectStrength: 0.38, roughness: 0.36, puddleCoverage: 0.3 },
    { dirDeg: 90, speedMps: 0.5 }, 2.0, { drawCalls: 5 }),
  P('abyss',
    { rain: { count: 0, mobileScale: 0.5, speedMps: 9, sizeM: 0.5, opacity: 0.0, color: '#aebfd0' },
      embers: { count: 320, mobileScale: 0.5, speedMps: 0.85, sizeM: 0.05, opacity: 0.95, color: '#ff5a2a' },
      low_fog: { count: 70, mobileScale: 0.5, speedMps: 0.25, sizeM: 2.8, opacity: 0.12, color: '#5e4a44' } },
    { ambient: { color: '#2e2426', intensity: 0.35 }, key: { color: '#b08a78', intensity: 0.55 },
      fill: { color: '#4c3a36', intensity: 0.28 }, rim: { color: '#ff4d1f', intensity: 1.2 },
      exposure: 0.92, hearthWarmth: 0.95 },
    { color: '#453231', density: 0.022, nearM: 8, farM: 55 },
    { stdCode: 'ANCIENT_STONE', reflectStrength: 0.3, roughness: 0.48, puddleCoverage: 0.12 },
    { dirDeg: 180, speedMps: 0.9 }, 2.5, { drawCalls: 5 }),
]);

// ---- fail-closed 검증 유틸 ----
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => isFiniteNum(v) && v >= lo && v <= hi;
const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isDenseArray = (v) => {
  if (!Array.isArray(v)) return false;
  for (let i = 0; i < v.length; i++) if (!(i in v)) return false;
  return true;
};

export function getPreset(id) {
  if (typeof id !== 'string') return null;
  return PRESETS.find((p) => p.id === id) ?? null;
}

export function presetsOfKind(kind) {
  if (typeof kind !== 'string') return [];
  return PRESETS.filter((p) => p.kind === kind);
}

// 모바일 파티클 수: 오염 입력이면 null (대체 지급/추정 없음)
export function mobileParticleCount(preset, kind) {
  if (!isPlain(preset) || !isPlain(preset.particles)) return null;
  if (typeof kind !== 'string' || !PARTICLE_KINDS.includes(kind)) return null;
  const e = preset.particles[kind];
  if (!isPlain(e) || !inRange(e.count, 0, 100000) || !inRange(e.mobileScale, 0, 1)) return null;
  const n = Math.floor(e.count * e.mobileScale);
  return Number.isFinite(n) ? n : null;
}

export function mobileTotalParticles(preset) {
  let total = 0;
  for (const kind of PARTICLE_KINDS) {
    const n = mobileParticleCount(preset, kind);
    if (n === null) return null;
    total += n;
  }
  return Number.isFinite(total) ? total : null;
}

// 결정론 파티클 표본: 같은 (preset, kind, t, seed)면 같은 오프셋. 비유한 입력은 null.
export function sampleParticleOffset(preset, kind, t, seed = 0) {
  if (!isPlain(preset) || !isPlain(preset.particles) || !isPlain(preset.wind)) return null;
  if (typeof kind !== 'string' || !PARTICLE_KINDS.includes(kind)) return null;
  const e = preset.particles[kind];
  if (!isPlain(e) || !isFiniteNum(e.speedMps) || !isFiniteNum(preset.wind.speedMps)) return null;
  if (!isFiniteNum(t) || t < 0 || !isFiniteNum(seed)) return null;
  const phase = (seed % 1 + 1) % 1;
  const fall = kind === 'rain' ? -e.speedMps : kind === 'embers' ? e.speedMps : 0;
  const drift = preset.wind.speedMps * (kind === 'low_fog' ? 1 : 0.35);
  const y = fall * t + phase;
  const x = drift * t + Math.sin(t * 0.7 + phase * 6.283185307179586) * 0.15;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

// 구역 전환 보간: 수치 필드만 선형 보간한 새 객체. 오염 입력/범위 밖 alpha는 null.
export function blendPresets(a, b, alpha) {
  if (!isPlain(a) || !isPlain(b) || !inRange(alpha, 0, 1)) return null;
  if (validatePreset(a).ok !== true || validatePreset(b).ok !== true) return null;
  const lerp = (x, y) => x + (y - x) * alpha;
  const particles = {};
  for (const kind of PARTICLE_KINDS) {
    const count = Math.round(lerp(a.particles[kind].count, b.particles[kind].count));
    particles[kind] = {
      count,
      mobileScale: lerp(a.particles[kind].mobileScale, b.particles[kind].mobileScale),
      speedMps: lerp(a.particles[kind].speedMps, b.particles[kind].speedMps),
      sizeM: lerp(a.particles[kind].sizeM, b.particles[kind].sizeM),
      // 개수 0이면 불투명도 0 (validatePreset zero-count 규칙과 정합, 닷 반례)
      opacity: count === 0 ? 0 : lerp(a.particles[kind].opacity, b.particles[kind].opacity),
      color: alpha < 0.5 ? a.particles[kind].color : b.particles[kind].color,
    };
  }
  const light = (k) => ({
    color: alpha < 0.5 ? a.lighting[k].color : b.lighting[k].color,
    intensity: lerp(a.lighting[k].intensity, b.lighting[k].intensity),
  });
  const out = {
    id: alpha < 0.5 ? a.id : b.id,
    ko: alpha < 0.5 ? a.ko : b.ko,
    kind: alpha < 0.5 ? a.kind : b.kind,
    particles,
    lighting: {
      ambient: light('ambient'), key: light('key'), fill: light('fill'), rim: light('rim'),
      exposure: lerp(a.lighting.exposure, b.lighting.exposure),
      hearthWarmth: lerp(a.lighting.hearthWarmth, b.lighting.hearthWarmth),
    },
    fog: {
      color: alpha < 0.5 ? a.fog.color : b.fog.color,
      density: lerp(a.fog.density, b.fog.density),
      nearM: lerp(a.fog.nearM, b.fog.nearM),
      farM: lerp(a.fog.farM, b.fog.farM),
    },
    wetGround: {
      stdCode: alpha < 0.5 ? a.wetGround.stdCode : b.wetGround.stdCode,
      reflectStrength: lerp(a.wetGround.reflectStrength, b.wetGround.reflectStrength),
      roughness: lerp(a.wetGround.roughness, b.wetGround.roughness),
      puddleCoverage: lerp(a.wetGround.puddleCoverage, b.wetGround.puddleCoverage),
    },
    wind: {
      dirDeg: lerp(a.wind.dirDeg, b.wind.dirDeg),
      speedMps: lerp(a.wind.speedMps, b.wind.speedMps),
    },
    transitionSec: lerp(a.transitionSec, b.transitionSec),
    budget: { drawCalls: Math.max(a.budget.drawCalls, b.budget.drawCalls) },
  };
  return validatePreset(out).ok ? out : null;
}

export function validatePreset(p) {
  const errors = [];
  if (!isPlain(p)) return { ok: false, errors: ['preset:not-plain-object'] };
  if (typeof p.id !== 'string' || !ZONE_ORDER.includes(p.id)) errors.push('id:unknown-zone');
  if (typeof p.ko !== 'string' || p.ko.length === 0) errors.push('ko:missing');
  if (isPlain(p) && typeof p.id === 'string' && ZONES[p.id] && p.kind !== ZONES[p.id].kind) {
    errors.push('kind:mismatch');
  }

  if (!isPlain(p.particles)) {
    errors.push('particles:not-plain-object');
  } else {
    for (const kind of PARTICLE_KINDS) {
      const e = p.particles[kind];
      if (!isPlain(e)) { errors.push(`particles.${kind}:not-plain-object`); continue; }
      if (!Number.isInteger(e.count) || e.count < 0 || e.count > 100000) errors.push(`particles.${kind}.count`);
      if (!inRange(e.mobileScale, 0, 1)) errors.push(`particles.${kind}.mobileScale`);
      if (!inRange(e.speedMps, 0, 60)) errors.push(`particles.${kind}.speedMps`);
      if (!inRange(e.sizeM, 0, 20)) errors.push(`particles.${kind}.sizeM`);
      if (!inRange(e.opacity, 0, 1)) errors.push(`particles.${kind}.opacity`);
      if (!isHex(e.color)) errors.push(`particles.${kind}.color`);
      if (e.count === 0 && e.opacity !== 0) errors.push(`particles.${kind}:zero-count-nonzero-opacity`);
    }
    for (const k of Object.keys(p.particles)) {
      if (!PARTICLE_KINDS.includes(k)) errors.push(`particles:unknown-kind:${k}`);
    }
  }

  if (!isPlain(p.lighting)) {
    errors.push('lighting:not-plain-object');
  } else {
    for (const k of ['ambient', 'key', 'fill', 'rim']) {
      const l = p.lighting[k];
      if (!isPlain(l)) { errors.push(`lighting.${k}:not-plain-object`); continue; }
      if (!isHex(l.color)) errors.push(`lighting.${k}.color`);
      if (!inRange(l.intensity, 0, 3)) errors.push(`lighting.${k}.intensity`);
    }
    if (!inRange(p.lighting.exposure, 0.1, 3)) errors.push('lighting.exposure');
    if (!inRange(p.lighting.hearthWarmth, 0, 1)) errors.push('lighting.hearthWarmth');
  }

  if (!isPlain(p.fog)) {
    errors.push('fog:not-plain-object');
  } else {
    if (!isHex(p.fog.color)) errors.push('fog.color');
    if (!inRange(p.fog.density, 0, 0.5)) errors.push('fog.density');
    if (!inRange(p.fog.nearM, 0, 500) || !inRange(p.fog.farM, 0, 1000)) errors.push('fog.range');
    else if (p.fog.farM <= p.fog.nearM) errors.push('fog:far-not-after-near');
  }

  if (!isPlain(p.wetGround)) {
    errors.push('wetGround:not-plain-object');
  } else {
    if (typeof p.wetGround.stdCode !== 'string' || !STD_CODES.includes(p.wetGround.stdCode)) {
      errors.push('wetGround.stdCode');
    }
    if (!inRange(p.wetGround.reflectStrength, 0, 1)) errors.push('wetGround.reflectStrength');
    if (!inRange(p.wetGround.roughness, 0, 1)) errors.push('wetGround.roughness');
    if (!inRange(p.wetGround.puddleCoverage, 0, 1)) errors.push('wetGround.puddleCoverage');
    // 젖은 바닥 반사가 강하면 거칠기는 낮아야 한다(원화풍 대비 가설 규칙)
    if (isFiniteNum(p.wetGround.reflectStrength) && isFiniteNum(p.wetGround.roughness)
        && p.wetGround.reflectStrength > 0.5 && p.wetGround.roughness > 0.5) {
      errors.push('wetGround:reflect-roughness-conflict');
    }
  }

  if (!isPlain(p.wind)) {
    errors.push('wind:not-plain-object');
  } else {
    if (!inRange(p.wind.dirDeg, 0, 360)) errors.push('wind.dirDeg');
    if (!inRange(p.wind.speedMps, 0, 30)) errors.push('wind.speedMps');
  }

  if (!inRange(p.transitionSec, 0, 10)) errors.push('transitionSec');

  if (!isPlain(p.budget)) {
    errors.push('budget:not-plain-object');
  } else if (!Number.isInteger(p.budget.drawCalls) || p.budget.drawCalls < 0
      || p.budget.drawCalls > MOBILE_BUDGET.maxDrawCallsPerZone) {
    errors.push('budget.drawCalls');
  }

  const mobileTotal = mobileTotalParticles(p);
  if (mobileTotal === null) errors.push('mobileTotal:uncomputable');
  else if (mobileTotal > MOBILE_BUDGET.maxParticlesPerZone) errors.push('mobileTotal:over-budget');

  return { ok: errors.length === 0, errors };
}

export function validatePack(list = PRESETS) {
  const errors = [];
  if (!isDenseArray(list)) return { ok: false, errors: ['pack:not-dense-array'] };
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const r = validatePreset(p);
    if (!r.ok) errors.push(`pack[${i}]:${r.errors.join(',')}`);
    if (isPlain(p) && typeof p.id === 'string') {
      if (seen.has(p.id)) errors.push(`pack:duplicate-id:${p.id}`);
      seen.add(p.id);
    }
  }
  for (const id of ZONE_ORDER) {
    if (!seen.has(id)) errors.push(`pack:missing-zone:${id}`);
  }
  return { ok: errors.length === 0, errors };
}
