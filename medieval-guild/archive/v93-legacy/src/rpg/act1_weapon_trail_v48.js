// FFF9 — 1막 무기 궤적(트레일) 프리셋·샘플링 순수 로직 팩
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 실제 리본 메시 생성·렌더는 본편이 담당하고, 이 모듈은 궤적 규격과 점별 알파·너비 계획만 반환한다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const GRADES = Object.freeze(['common', 'rare', 'legendary']);
export const FADE_CURVES = Object.freeze(['linear', 'smoothstep', 'ease_out']);
export const QUALITIES = Object.freeze(['low', 'medium', 'high']);
export const PLATFORMS = Object.freeze(['desktop', 'mobile']);
export const CAPS = Object.freeze({
  segmentCount: 32, mobileSegmentCount: 16, lifetimeMs: 600, widthM: 0.6,
  opacityPct: 90, glowPct: 80, maxPoints: 64, samplePoints: 128,
  swingSpeedMps: 30, coordM: 1000,
});
// 무기 종류별 정본 직업·한글 라벨. archer/paladin 같은 별칭·미래 직업은 거부한다.
export const WEAPON_KINDS = Object.freeze({
  sword: Object.freeze({ classId: 'warrior', labelKo: '검 궤적' }),
  axe: Object.freeze({ classId: 'warrior', labelKo: '도끼 궤적' }),
  mace: Object.freeze({ classId: 'warrior', labelKo: '철퇴 궤적' }),
  dagger: Object.freeze({ classId: 'rogue', labelKo: '단검 궤적' }),
  bow: Object.freeze({ classId: 'ranger', labelKo: '활 궤적' }),
  staff: Object.freeze({ classId: 'mage', labelKo: '지팡이 궤적' }),
});
// 등급별 정본 색. 다른 등급 색을 끼워 넣은 프리셋은 위조로 거부한다.
export const GRADE_COLORS = Object.freeze({
  common: '#C8CDD4', rare: '#5EA8FF', legendary: '#FFB347',
});
const KIND_SET = new Set(Object.keys(WEAPON_KINDS));
const GRADE_SET = new Set(GRADES), CURVE_SET = new Set(FADE_CURVES);
const QUALITY_SET = new Set(QUALITIES), PLATFORM_SET = new Set(PLATFORMS);
const GRADE_SEGMENTS = Object.freeze({
  common: Object.freeze([8, 16]), rare: Object.freeze([14, 24]), legendary: Object.freeze([20, 32]),
});
const GRADE_GLOW = Object.freeze({
  common: Object.freeze([0, 0]), rare: Object.freeze([1, 40]), legendary: Object.freeze([41, 80]),
});

// 오염 입력 fail-closed: descriptor 스냅샷만 읽고 접근자(getter)는 실행하지 않는다.
const INVALID = Symbol('invalid');
function snap(value, depth = 0) {
  if (depth > 6) return INVALID;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : INVALID;
  if (typeof value !== 'object') return INVALID;
  if (Array.isArray(value)) {
    if (value.length > 512) return INVALID;
    const desc = Object.getOwnPropertyDescriptors(value);
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = desc[String(i)];
      if (!d || !('value' in d)) return INVALID; // sparse·접근자 거부
      const v = snap(d.value, depth + 1);
      if (v === INVALID) return INVALID;
      out.push(v);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return INVALID;
  const desc = Object.getOwnPropertyDescriptors(value);
  const out = {};
  for (const key of Object.keys(desc)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return INVALID;
    const d = desc[key];
    if (!('value' in d)) return INVALID;
    const v = snap(d.value, depth + 1);
    if (v === INVALID) return INVALID;
    out[key] = v;
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
function exactKeys(obj, keys) {
  const got = Object.keys(obj).sort(), want = [...keys].sort();
  return got.length === want.length && got.every((k, i) => k === want[i]);
}
const fail = (reason) => Object.freeze({ ok: false, reason });

const P = (weaponKind, grade, segmentCount, mobileSegmentCount, lifetimeMs, widthM,
  opacityPct, glowPct, fadeCurve, taperPct, spawnIntervalMs) => Object.freeze({
  id: `trail_${weaponKind}_${grade}`, weaponKind, classId: WEAPON_KINDS[weaponKind].classId,
  grade, labelKo: WEAPON_KINDS[weaponKind].labelKo, colorHex: GRADE_COLORS[grade],
  segmentCount, mobileSegmentCount, lifetimeMs, widthM, opacityPct, glowPct,
  fadeCurve, taperPct, spawnIntervalMs, maxPoints: segmentCount + 1,
  additive: grade !== 'common',
});
// 무기 6종 × 등급 3종 = 18프리셋. 등급이 오를수록 세그먼트·수명·불투명도·글로우 단조 증가.
export const WEAPON_TRAIL_PRESETS = Object.freeze([
  P('sword', 'common', 12, 8, 220, 0.18, 45, 0, 'linear', 70, 16),
  P('sword', 'rare', 18, 12, 300, 0.22, 60, 25, 'smoothstep', 75, 14),
  P('sword', 'legendary', 26, 16, 420, 0.28, 75, 60, 'ease_out', 80, 12),
  P('axe', 'common', 10, 7, 260, 0.24, 45, 0, 'linear', 65, 18),
  P('axe', 'rare', 16, 11, 340, 0.28, 60, 25, 'smoothstep', 70, 16),
  P('axe', 'legendary', 24, 15, 460, 0.34, 75, 60, 'ease_out', 75, 14),
  P('mace', 'common', 10, 7, 240, 0.2, 45, 0, 'linear', 60, 18),
  P('mace', 'rare', 15, 10, 320, 0.24, 60, 20, 'smoothstep', 65, 16),
  P('mace', 'legendary', 22, 14, 440, 0.3, 75, 55, 'ease_out', 70, 14),
  P('dagger', 'common', 14, 9, 160, 0.1, 40, 0, 'linear', 80, 12),
  P('dagger', 'rare', 20, 13, 220, 0.12, 55, 30, 'smoothstep', 85, 10),
  P('dagger', 'legendary', 28, 16, 320, 0.15, 70, 70, 'ease_out', 90, 8),
  P('bow', 'common', 12, 8, 200, 0.08, 40, 0, 'linear', 75, 14),
  P('bow', 'rare', 18, 12, 280, 0.1, 55, 30, 'smoothstep', 80, 12),
  P('bow', 'legendary', 26, 16, 400, 0.13, 70, 65, 'ease_out', 85, 10),
  P('staff', 'common', 12, 8, 280, 0.16, 45, 0, 'linear', 70, 16),
  P('staff', 'rare', 18, 12, 380, 0.2, 60, 35, 'smoothstep', 75, 14),
  P('staff', 'legendary', 26, 16, 520, 0.25, 75, 75, 'ease_out', 80, 12),
]);
const PRESET_KEYS = ['id', 'weaponKind', 'classId', 'grade', 'labelKo', 'colorHex',
  'segmentCount', 'mobileSegmentCount', 'lifetimeMs', 'widthM', 'opacityPct', 'glowPct',
  'fadeCurve', 'taperPct', 'spawnIntervalMs', 'maxPoints', 'additive'];

export function validatePreset(input) {
  const p = snap(input);
  if (p === INVALID || p === null || typeof p !== 'object' || Array.isArray(p)) return fail('preset-shape');
  if (!exactKeys(p, PRESET_KEYS)) return fail('preset-keys');
  if (!KIND_SET.has(p.weaponKind)) return fail('weapon-kind');
  if (!GRADE_SET.has(p.grade)) return fail('grade');
  if (p.id !== `trail_${p.weaponKind}_${p.grade}`) return fail('preset-id');
  if (p.classId !== WEAPON_KINDS[p.weaponKind].classId) return fail('class-mismatch');
  if (p.labelKo !== WEAPON_KINDS[p.weaponKind].labelKo) return fail('label-mismatch');
  if (p.colorHex !== GRADE_COLORS[p.grade]) return fail('color-mismatch');
  const [segLo, segHi] = GRADE_SEGMENTS[p.grade];
  if (!isInt(p.segmentCount, segLo, segHi)) return fail('segment-range');
  if (!isInt(p.mobileSegmentCount, 4, CAPS.mobileSegmentCount)) return fail('mobile-segment-range');
  if (p.mobileSegmentCount > p.segmentCount) return fail('mobile-over-desktop');
  if (!isInt(p.lifetimeMs, 120, CAPS.lifetimeMs)) return fail('lifetime-range');
  if (!isNum(p.widthM, 0.05, CAPS.widthM)) return fail('width-range');
  if (!isInt(p.opacityPct, 10, CAPS.opacityPct)) return fail('opacity-range');
  const [glowLo, glowHi] = GRADE_GLOW[p.grade];
  if (!isInt(p.glowPct, glowLo, glowHi)) return fail('glow-range');
  if (!CURVE_SET.has(p.fadeCurve)) return fail('fade-curve');
  if (!isInt(p.taperPct, 50, 95)) return fail('taper-range');
  if (!isInt(p.spawnIntervalMs, 8, 50)) return fail('spawn-range');
  if (!isInt(p.maxPoints, p.segmentCount + 1, CAPS.maxPoints)) return fail('max-points-range');
  if (p.additive !== (p.grade !== 'common')) return fail('additive-mismatch');
  return Object.freeze({ ok: true, preset: Object.freeze(p) });
}

export function validateCatalog(input) {
  const list = snap(input);
  if (list === INVALID || !Array.isArray(list)) return fail('catalog-shape');
  const want = Object.keys(WEAPON_KINDS).length * GRADES.length;
  if (list.length !== want) return fail('catalog-count');
  const seen = new Set();
  const byKind = new Map();
  for (const item of list) {
    const r = validatePreset(item);
    if (!r.ok) return r;
    if (seen.has(r.preset.id)) return fail('catalog-duplicate');
    seen.add(r.preset.id);
    if (!byKind.has(r.preset.weaponKind)) byKind.set(r.preset.weaponKind, {});
    byKind.get(r.preset.weaponKind)[r.preset.grade] = r.preset;
  }
  for (const kind of Object.keys(WEAPON_KINDS)) {
    const g = byKind.get(kind);
    if (!g || !g.common || !g.rare || !g.legendary) return fail('catalog-missing');
    for (const field of ['segmentCount', 'lifetimeMs', 'opacityPct', 'glowPct', 'widthM']) {
      if (!(g.common[field] <= g.rare[field] && g.rare[field] <= g.legendary[field])) {
        return fail('grade-monotonic');
      }
    }
  }
  return Object.freeze({ ok: true, count: list.length });
}

export function getPreset(id) {
  if (typeof id !== 'string') return fail('preset-id');
  const preset = WEAPON_TRAIL_PRESETS.find((p) => p.id === id);
  return preset ? Object.freeze({ ok: true, preset }) : fail('preset-unknown');
}
export function listPresets(filter) {
  if (filter === undefined) return Object.freeze({ ok: true, presets: WEAPON_TRAIL_PRESETS });
  const f = snap(filter);
  if (f === INVALID || f === null || typeof f !== 'object' || Array.isArray(f)) return fail('filter-shape');
  if (!Object.keys(f).every((k) => k === 'weaponKind' || k === 'grade' || k === 'classId')) return fail('filter-keys');
  if (f.weaponKind !== undefined && !KIND_SET.has(f.weaponKind)) return fail('weapon-kind');
  if (f.grade !== undefined && !GRADE_SET.has(f.grade)) return fail('grade');
  if (f.classId !== undefined && !CLASSES.includes(f.classId)) return fail('class-unknown');
  return Object.freeze({
    ok: true,
    presets: Object.freeze(WEAPON_TRAIL_PRESETS.filter((p) =>
      (f.weaponKind === undefined || p.weaponKind === f.weaponKind) &&
      (f.grade === undefined || p.grade === f.grade) &&
      (f.classId === undefined || p.classId === f.classId))),
  });
}

const QUALITY_SCALE = Object.freeze({ low: 0.5, medium: 0.75, high: 1 });
// 품질·플랫폼·블룸·움직임 축소·휘두름 속도를 반영한 궤적 계획. 블룸 우회(iOS 등) 시 글로우 0.
export function planTrail(input) {
  const v = snap(input);
  if (v === INVALID || v === null || typeof v !== 'object' || Array.isArray(v)) return fail('plan-shape');
  if (!exactKeys(v, ['presetId', 'quality', 'platform', 'bloomActive', 'reducedMotion', 'swingSpeedMps'])) {
    return fail('plan-keys');
  }
  const found = getPreset(v.presetId);
  if (!found.ok) return found;
  if (!QUALITY_SET.has(v.quality)) return fail('quality');
  if (!PLATFORM_SET.has(v.platform)) return fail('platform');
  if (typeof v.bloomActive !== 'boolean' || typeof v.reducedMotion !== 'boolean') return fail('plan-flags');
  if (!isNum(v.swingSpeedMps, 0, CAPS.swingSpeedMps)) return fail('swing-speed-range');
  const p = found.preset;
  const baseSegments = v.platform === 'mobile' ? p.mobileSegmentCount : p.segmentCount;
  const segmentCount = Math.max(4, Math.round(baseSegments * QUALITY_SCALE[v.quality]));
  const visible = v.swingSpeedMps >= 1.5;
  const speedFactor = Math.min(1, v.swingSpeedMps / 8);
  let opacityPct = Math.round(p.opacityPct * speedFactor);
  if (v.reducedMotion) opacityPct = Math.round(opacityPct / 2);
  return Object.freeze({
    ok: true, visible, presetId: p.id, weaponKind: p.weaponKind, grade: p.grade,
    colorHex: p.colorHex, fadeCurve: p.fadeCurve, additive: p.additive,
    segmentCount, maxPoints: segmentCount + 1,
    lifetimeMs: v.reducedMotion ? Math.min(p.lifetimeMs, 200) : p.lifetimeMs,
    widthM: p.widthM, opacityPct: visible ? opacityPct : 0,
    glowPct: v.bloomActive && visible ? p.glowPct : 0,
    spawnIntervalMs: p.spawnIntervalMs, taperPct: p.taperPct,
  });
}

function fadeFactor(curve, remain) { // remain: 1(최신)→0(만료)
  if (curve === 'smoothstep') return remain * remain * (3 - 2 * remain);
  if (curve === 'ease_out') return 1 - (1 - remain) * (1 - remain);
  return remain;
}
// 시간 찍힌 무기 끝점들을 점별 알파·너비로 변환. 만료점은 버리고, 상한 초과 시 최신점만 남긴다.
export function sampleTrail(input) {
  const v = snap(input);
  if (v === INVALID || v === null || typeof v !== 'object' || Array.isArray(v)) return fail('sample-shape');
  if (!exactKeys(v, ['presetId', 'nowMs', 'points'])) return fail('sample-keys');
  const found = getPreset(v.presetId);
  if (!found.ok) return found;
  if (!isInt(v.nowMs, 0, Number.MAX_SAFE_INTEGER)) return fail('now-range');
  if (!Array.isArray(v.points) || v.points.length > CAPS.samplePoints) return fail('points-range');
  const p = found.preset;
  let prevTMs = -1;
  const live = [];
  let droppedExpired = 0;
  for (const point of v.points) {
    if (point === null || typeof point !== 'object' || Array.isArray(point)) return fail('point-shape');
    if (!exactKeys(point, ['x', 'y', 'z', 'tMs'])) return fail('point-keys');
    if (!isNum(point.x, -CAPS.coordM, CAPS.coordM) ||
        !isNum(point.y, -CAPS.coordM, CAPS.coordM) ||
        !isNum(point.z, -CAPS.coordM, CAPS.coordM)) return fail('point-coord-range');
    if (!isInt(point.tMs, 0, Number.MAX_SAFE_INTEGER)) return fail('point-time-range');
    if (point.tMs > v.nowMs) return fail('point-future');
    if (point.tMs < prevTMs) return fail('point-time-order');
    prevTMs = point.tMs;
    const ageMs = v.nowMs - point.tMs;
    if (ageMs > p.lifetimeMs) { droppedExpired++; continue; }
    live.push({ x: point.x, y: point.y, z: point.z, ageMs });
  }
  const truncated = Math.max(0, live.length - p.maxPoints);
  const kept = truncated > 0 ? live.slice(truncated) : live;
  const samples = kept.map((s, i) => {
    const remain = 1 - s.ageMs / p.lifetimeMs;
    const headFrac = kept.length <= 1 ? 1 : i / (kept.length - 1); // 0 꼬리 → 1 머리
    const widthScale = 1 - (p.taperPct / 100) * (1 - headFrac);
    return Object.freeze({
      x: s.x, y: s.y, z: s.z, ageMs: s.ageMs,
      alphaPct: Math.round(p.opacityPct * fadeFactor(p.fadeCurve, remain)),
      widthM: Math.round(p.widthM * widthScale * 1000) / 1000,
    });
  });
  return Object.freeze({
    ok: true, presetId: p.id, samples: Object.freeze(samples),
    droppedExpired, truncated,
  });
}
