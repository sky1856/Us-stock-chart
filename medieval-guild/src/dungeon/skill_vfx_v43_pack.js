// KK2 — 4직업 스킬 3D VFX 프리셋 팩 v4.3 (순수 데이터 정의 모듈)
// 근거: 43_slash_vfx.js 규격 — VFX.CLASS_CFG 4속성(전사 화염·궁수 냉기·마법사 아케인·암살자 암흑),
// Weapon Trail(44열 리본·CatmullRomCurve3(0.5)·pow(s,2.15) 소멸), Slash Wave(72x10 3D 초승달 3겹·11샘플 정렬),
// Hit Sparks(128 gl_POINT), VFX 활성 시에만 가동하는 Lightweight Bloom(모바일 tier 1/6 해상도·1회 블러).
// 이 모듈은 데이터 정의만 한다. 실제 3D 궤적/파동/스파크 렌더, 판정 연동, 실기기 프레임은 미검증.
// 모든 숫자는 테스트 가설이며 엔진 통합 시 실측으로 교체해야 한다.

export const VERIFICATION_LEVELS = Object.freeze({
  dataDefinition: 'verified-by-qa',
  load: 'unverified',
  render: 'unverified',
  hitJudgement: 'unverified',
  realDevice: 'unverified',
  numbersAreHypotheses: true,
});

// 43_slash_vfx.js VFX.CLASS_CFG 속성 축(직업 -> 속성)
export const VFX_CLASSES = Object.freeze({
  warrior: Object.freeze({ ko: '화염', element: 'flame' }),
  archer: Object.freeze({ ko: '냉기', element: 'frost' }),
  mage: Object.freeze({ ko: '아케인', element: 'arcane' }),
  assassin: Object.freeze({ ko: '암흑', element: 'shadow' }),
});
export const CLASS_ORDER = Object.freeze(['warrior', 'archer', 'mage', 'assassin']);

// v4.3 엔진 VFX 구성 요소 상한(43_slash_vfx.js 기준값)
export const ENGINE_VFX = Object.freeze({
  trailColumns: 44,          // Weapon Trail 리본 열 수
  trailCurveTension: 0.5,    // CatmullRomCurve3 tension
  trailFadePow: 2.15,        // pow(s,2.15) 소멸
  waveSegX: 72,              // Slash Wave 세그먼트
  waveSegY: 10,
  waveLayers: 3,             // 3D 초승달 3겹
  waveAlignSamples: 11,      // 블레이드 팁 궤적 11샘플 평면 정렬
  sparkMax: 128,             // Hit Sparks gl_POINT 상한
  bloomMobileScale: 1 / 6,   // 모바일 tier 해상도 비율
  bloomBlurPasses: 1,        // 1회 블러
  bloomOnlyWhenVfxActive: true,
});

const freezeDeep = (v) => {
  if (v && typeof v === 'object') { for (const k of Object.keys(v)) freezeDeep(v[k]); Object.freeze(v); }
  return v;
};

// 스킬 프리셋: 직업별 4종, 총 16종.
// trail: 리본 궤적(열 수 ≤44, 수명, 폭), wave: 초승달 파동(겹 ≤3, 반경/속도),
// sparks: 히트 스파크(개수 ≤128), bloom: 블룸 강도(0~1 가설), timing: 시전/활성/회복(초),
// mobile: 모바일 축소 비율(파티클/해상도), budget: 삼각형·드로우콜 가설 예산.
const SKILL = (id, cls, ko, kind, trail, wave, sparks, bloom, timing, mobile, budget) =>
  ({ id, class: cls, ko, element: VFX_CLASSES[cls].element, kind, trail, wave, sparks, bloom, timing, mobile, budget });

export const SKILLS = freezeDeep([
  // 전사 — 화염
  SKILL('warrior_flame_slash', 'warrior', '화염 베기', 'trail',
    { columns: 44, lifeSec: 0.28, widthM: 0.42 }, { layers: 1, radiusM: 1.6, speedMps: 9 },
    { count: 48, lifeSec: 0.35, sizePx: 5 }, 0.55,
    { castSec: 0.12, activeSec: 0.22, recoverSec: 0.30 }, { particleScale: 0.6, resScale: 1 / 6 },
    { tris: 2400, drawCalls: 3 }),
  SKILL('warrior_crimson_wave', 'warrior', '진홍 파동', 'wave',
    { columns: 36, lifeSec: 0.34, widthM: 0.55 }, { layers: 3, radiusM: 2.8, speedMps: 11 },
    { count: 80, lifeSec: 0.45, sizePx: 6 }, 0.75,
    { castSec: 0.20, activeSec: 0.30, recoverSec: 0.42 }, { particleScale: 0.5, resScale: 1 / 6 },
    { tris: 4200, drawCalls: 4 }),
  SKILL('warrior_ember_guard', 'warrior', '잿불 수호', 'aura',
    { columns: 24, lifeSec: 0.60, widthM: 0.30 }, { layers: 1, radiusM: 1.1, speedMps: 4 },
    { count: 64, lifeSec: 0.80, sizePx: 4 }, 0.45,
    { castSec: 0.25, activeSec: 1.20, recoverSec: 0.35 }, { particleScale: 0.6, resScale: 1 / 6 },
    { tris: 1800, drawCalls: 2 }),
  SKILL('warrior_meteor_cleave', 'warrior', '운석 쪼개기', 'burst',
    { columns: 44, lifeSec: 0.42, widthM: 0.70 }, { layers: 3, radiusM: 3.6, speedMps: 13 },
    { count: 128, lifeSec: 0.60, sizePx: 7 }, 1.0,
    { castSec: 0.35, activeSec: 0.40, recoverSec: 0.60 }, { particleScale: 0.45, resScale: 1 / 6 },
    { tris: 6800, drawCalls: 5 }),
  // 궁수 — 냉기
  SKILL('archer_frost_shot', 'archer', '서리 사격', 'projectile',
    { columns: 32, lifeSec: 0.22, widthM: 0.16 }, { layers: 1, radiusM: 0.8, speedMps: 16 },
    { count: 36, lifeSec: 0.30, sizePx: 4 }, 0.45,
    { castSec: 0.10, activeSec: 0.18, recoverSec: 0.24 }, { particleScale: 0.65, resScale: 1 / 6 },
    { tris: 1500, drawCalls: 3 }),
  SKILL('archer_glacier_rain', 'archer', '빙하 비', 'rain',
    { columns: 28, lifeSec: 0.50, widthM: 0.22 }, { layers: 2, radiusM: 3.2, speedMps: 7 },
    { count: 112, lifeSec: 0.55, sizePx: 5 }, 0.65,
    { castSec: 0.30, activeSec: 0.90, recoverSec: 0.45 }, { particleScale: 0.5, resScale: 1 / 6 },
    { tris: 5200, drawCalls: 4 }),
  SKILL('archer_winter_step', 'archer', '겨울 발걸음', 'dash',
    { columns: 40, lifeSec: 0.30, widthM: 0.34 }, { layers: 1, radiusM: 1.2, speedMps: 10 },
    { count: 52, lifeSec: 0.40, sizePx: 4 }, 0.40,
    { castSec: 0.05, activeSec: 0.26, recoverSec: 0.28 }, { particleScale: 0.6, resScale: 1 / 6 },
    { tris: 2100, drawCalls: 3 }),
  SKILL('archer_absolute_zero', 'archer', '절대영도 화살', 'burst',
    { columns: 44, lifeSec: 0.38, widthM: 0.48 }, { layers: 3, radiusM: 3.0, speedMps: 18 },
    { count: 128, lifeSec: 0.70, sizePx: 6 }, 0.95,
    { castSec: 0.40, activeSec: 0.35, recoverSec: 0.55 }, { particleScale: 0.45, resScale: 1 / 6 },
    { tris: 6100, drawCalls: 5 }),
  // 마법사 — 아케인
  SKILL('mage_arcane_bolt', 'mage', '아케인 볼트', 'projectile',
    { columns: 36, lifeSec: 0.26, widthM: 0.24 }, { layers: 1, radiusM: 0.9, speedMps: 14 },
    { count: 44, lifeSec: 0.34, sizePx: 5 }, 0.60,
    { castSec: 0.14, activeSec: 0.20, recoverSec: 0.26 }, { particleScale: 0.65, resScale: 1 / 6 },
    { tris: 1700, drawCalls: 3 }),
  SKILL('mage_rune_nova', 'mage', '룬 노바', 'wave',
    { columns: 30, lifeSec: 0.44, widthM: 0.50 }, { layers: 3, radiusM: 3.4, speedMps: 9 },
    { count: 96, lifeSec: 0.58, sizePx: 6 }, 0.85,
    { castSec: 0.28, activeSec: 0.42, recoverSec: 0.50 }, { particleScale: 0.5, resScale: 1 / 6 },
    { tris: 5600, drawCalls: 4 }),
  SKILL('mage_starfall', 'mage', '별똥별', 'rain',
    { columns: 34, lifeSec: 0.55, widthM: 0.36 }, { layers: 2, radiusM: 3.8, speedMps: 8 },
    { count: 120, lifeSec: 0.65, sizePx: 6 }, 0.90,
    { castSec: 0.36, activeSec: 1.00, recoverSec: 0.52 }, { particleScale: 0.45, resScale: 1 / 6 },
    { tris: 6400, drawCalls: 5 }),
  SKILL('mage_void_rift', 'mage', '공허 균열', 'burst',
    { columns: 44, lifeSec: 0.65, widthM: 0.62 }, { layers: 3, radiusM: 2.6, speedMps: 6 },
    { count: 128, lifeSec: 0.85, sizePx: 7 }, 1.0,
    { castSec: 0.45, activeSec: 0.80, recoverSec: 0.60 }, { particleScale: 0.4, resScale: 1 / 6 },
    { tris: 7200, drawCalls: 5 }),
  // 암살자 — 암흑
  SKILL('assassin_shadow_cut', 'assassin', '그림자 베기', 'trail',
    { columns: 44, lifeSec: 0.20, widthM: 0.30 }, { layers: 1, radiusM: 1.4, speedMps: 12 },
    { count: 40, lifeSec: 0.28, sizePx: 4 }, 0.50,
    { castSec: 0.07, activeSec: 0.16, recoverSec: 0.22 }, { particleScale: 0.65, resScale: 1 / 6 },
    { tris: 1900, drawCalls: 3 }),
  SKILL('assassin_night_fan', 'assassin', '밤의 부채', 'wave',
    { columns: 40, lifeSec: 0.30, widthM: 0.46 }, { layers: 3, radiusM: 2.4, speedMps: 13 },
    { count: 72, lifeSec: 0.40, sizePx: 5 }, 0.70,
    { castSec: 0.16, activeSec: 0.26, recoverSec: 0.36 }, { particleScale: 0.55, resScale: 1 / 6 },
    { tris: 3900, drawCalls: 4 }),
  SKILL('assassin_smoke_veil', 'assassin', '연막 베일', 'aura',
    { columns: 22, lifeSec: 0.75, widthM: 0.80 }, { layers: 1, radiusM: 1.8, speedMps: 3 },
    { count: 88, lifeSec: 0.95, sizePx: 8 }, 0.35,
    { castSec: 0.18, activeSec: 1.40, recoverSec: 0.30 }, { particleScale: 0.55, resScale: 1 / 6 },
    { tris: 2600, drawCalls: 2 }),
  SKILL('assassin_death_mark', 'assassin', '죽음의 표식', 'burst',
    { columns: 44, lifeSec: 0.36, widthM: 0.52 }, { layers: 3, radiusM: 2.2, speedMps: 15 },
    { count: 128, lifeSec: 0.52, sizePx: 6 }, 0.92,
    { castSec: 0.30, activeSec: 0.32, recoverSec: 0.48 }, { particleScale: 0.45, resScale: 1 / 6 },
    { tris: 5900, drawCalls: 5 }),
]);

const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export function getSkill(id) {
  if (typeof id !== 'string') return null;
  return BY_ID.get(id) ?? null;
}
export function skillsOfClass(cls) {
  if (!CLASS_ORDER.includes(cls)) return Object.freeze([]);
  return Object.freeze(SKILLS.filter((s) => s.class === cls));
}

const isPos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNeg = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// 오염 입력 fail-closed: 구조가 조금이라도 어긋나면 ok:false, 부분 통과 없음.
export function validateSkill(s) {
  const errors = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, errors: ['not-object'] };
  if (typeof s.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(s.id)) errors.push('id');
  if (!CLASS_ORDER.includes(s.class)) errors.push('class');
  else if (s.element !== VFX_CLASSES[s.class].element) errors.push('element-mismatch');
  if (typeof s.ko !== 'string' || s.ko.length === 0) errors.push('ko');
  if (!['trail', 'wave', 'projectile', 'rain', 'aura', 'dash', 'burst'].includes(s.kind)) errors.push('kind');
  const t = s.trail ?? {};
  if (!isIntIn(t.columns, 1, ENGINE_VFX.trailColumns)) errors.push('trail.columns');
  if (!isPos(t.lifeSec) || t.lifeSec > 2) errors.push('trail.lifeSec');
  if (!isPos(t.widthM) || t.widthM > 2) errors.push('trail.widthM');
  const w = s.wave ?? {};
  if (!isIntIn(w.layers, 1, ENGINE_VFX.waveLayers)) errors.push('wave.layers');
  if (!isPos(w.radiusM) || w.radiusM > 6) errors.push('wave.radiusM');
  if (!isPos(w.speedMps) || w.speedMps > 30) errors.push('wave.speedMps');
  const sp = s.sparks ?? {};
  if (!isIntIn(sp.count, 0, ENGINE_VFX.sparkMax)) errors.push('sparks.count');
  if (!isPos(sp.lifeSec) || sp.lifeSec > 2) errors.push('sparks.lifeSec');
  if (!isPos(sp.sizePx) || sp.sizePx > 16) errors.push('sparks.sizePx');
  if (!isNonNeg(s.bloom) || s.bloom > 1) errors.push('bloom');
  const tm = s.timing ?? {};
  if (!isNonNeg(tm.castSec) || !isPos(tm.activeSec) || !isNonNeg(tm.recoverSec)) errors.push('timing');
  else if (tm.castSec + tm.activeSec + tm.recoverSec > 4) errors.push('timing.total');
  const m = s.mobile ?? {};
  if (!isPos(m.particleScale) || m.particleScale > 1) errors.push('mobile.particleScale');
  if (m.resScale !== ENGINE_VFX.bloomMobileScale) errors.push('mobile.resScale');
  const b = s.budget ?? {};
  if (!isIntIn(b.tris, 1, 20000)) errors.push('budget.tris');
  if (!isIntIn(b.drawCalls, 1, 8)) errors.push('budget.drawCalls');
  return { ok: errors.length === 0, errors };
}

export function validatePack() {
  const errors = [];
  if (SKILLS.length !== 16) errors.push('count!=16');
  const ids = new Set();
  for (const s of SKILLS) {
    if (ids.has(s.id)) errors.push(`dup:${s.id}`);
    ids.add(s.id);
    const v = validateSkill(s);
    if (!v.ok) errors.push(`${s.id}:${v.errors.join(',')}`);
  }
  for (const cls of CLASS_ORDER) {
    if (skillsOfClass(cls).length !== 4) errors.push(`${cls}!=4`);
  }
  return { ok: errors.length === 0, errors };
}

// 결정론 샘플: t(초) 시점 궤적 소멸 강도 — pow(s,2.15) 규격, 난수 없음.
export function trailIntensity(skill, ageSec) {
  const v = validateSkill(skill);
  if (!v.ok || !isNonNeg(ageSec)) return null;
  const s = 1 - ageSec / skill.trail.lifeSec;
  if (s <= 0) return 0;
  return Math.pow(Math.min(1, s), ENGINE_VFX.trailFadePow);
}

// 모바일 예산: 파티클 축소 적용 후 스파크 수(정수 내림, 상한 128 유지).
export function mobileSparkCount(skill) {
  const v = validateSkill(skill);
  if (!v.ok) return null;
  return Math.min(ENGINE_VFX.sparkMax, Math.floor(skill.sparks.count * skill.mobile.particleScale));
}
