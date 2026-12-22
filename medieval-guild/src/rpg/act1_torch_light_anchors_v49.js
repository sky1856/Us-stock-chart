// HHH1 — 1막 횃불·화로·마법 수정 3D 광원 앵커 + 깜빡임 프리셋 (v4.9 동적 포인트 라이트 풀 연동용)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 렌더 검증을 대체하지 않는다.
// 실제 PointLight 생성·풀 재사용·그림자는 본편이 담당하고, 이 모듈은 앵커 데이터와
// 카메라 기준 풀 슬롯 배정·결정론적 깜빡임 강도 계획만 반환한다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const ZONES = Object.freeze(['arden_town', 'catacombs', 'goddess_sanctuary']);
export const KINDS = Object.freeze(['torch', 'brazier', 'magic_crystal']);
export const QUALITIES = Object.freeze(['low', 'medium', 'high']);
// 품질별 동적 포인트 라이트 풀 상한과 활성 거리(m). 모바일(low)은 4개까지만 실제 광원을 켠다.
export const POOL_CAPS = Object.freeze({
  low: Object.freeze({ maxLights: 4, viewDistanceM: 30, maxShadowLights: 0 }),
  medium: Object.freeze({ maxLights: 8, viewDistanceM: 45, maxShadowLights: 1 }),
  high: Object.freeze({ maxLights: 12, viewDistanceM: 60, maxShadowLights: 2 }),
});
export const CAPS = Object.freeze({
  intensityPct: 260, radiusM: 16, priority: 100, phaseOffset: 999, timeMs: 86400000,
});
// 구역별 좌표 경계(m). 앵커가 구역 밖으로 나가면 위조로 거부한다.
export const ZONE_BOUNDS = Object.freeze({
  arden_town: Object.freeze({ minX: -60, maxX: 60, minZ: -60, maxZ: 60 }),
  catacombs: Object.freeze({ minX: -45, maxX: 45, minZ: -90, maxZ: 10 }),
  goddess_sanctuary: Object.freeze({ minX: -25, maxX: 25, minZ: -25, maxZ: 25 }),
});
// 종류별 규격: 높이·강도·반경·깜빡임 프리셋이 종류와 어긋나면 거부한다.
export const KIND_SPECS = Object.freeze({
  torch: Object.freeze({
    flickerId: 'torch_flicker', minY: 2.2, maxY: 3.4, minIntensityPct: 70, maxIntensityPct: 160,
    minRadiusM: 6, maxRadiusM: 10, castShadowAllowed: false,
  }),
  brazier: Object.freeze({
    flickerId: 'brazier_flicker', minY: 0.8, maxY: 1.5, minIntensityPct: 140, maxIntensityPct: 260,
    minRadiusM: 9, maxRadiusM: 16, castShadowAllowed: true,
  }),
  magic_crystal: Object.freeze({
    flickerId: 'crystal_pulse', minY: 1.5, maxY: 3.6, minIntensityPct: 60, maxIntensityPct: 140,
    minRadiusM: 7, maxRadiusM: 12, castShadowAllowed: false,
  }),
});
// 깜빡임 프리셋: 진폭(% )과 기본 주파수(Hz×100). 수정은 잔잔한 맥동, 횃불·화로는 불꽃 흔들림.
export const FLICKER_PRESETS = Object.freeze([
  Object.freeze({ id: 'torch_flicker', kind: 'torch', amplitudePct: 18, freqHzX100: 620, waveform: 'flame_noise' }),
  Object.freeze({ id: 'brazier_flicker', kind: 'brazier', amplitudePct: 12, freqHzX100: 380, waveform: 'flame_noise' }),
  Object.freeze({ id: 'crystal_pulse', kind: 'magic_crystal', amplitudePct: 7, freqHzX100: 90, waveform: 'sine_pulse' }),
]);
const FLICKER_BY_ID = new Map(FLICKER_PRESETS.map((f) => [f.id, f]));
const ZONE_SET = new Set(ZONES), KIND_SET = new Set(KINDS), QUALITY_SET = new Set(QUALITIES);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣 ]{0,23}$/;

const A = (id, zone, kind, labelKo, x, y, z, colorHex, intensityPct, radiusM, priority, castShadow, phaseOffset) =>
  Object.freeze({
    id, zone, kind, labelKo,
    position: Object.freeze({ x, y, z }),
    colorHex, intensityPct, radiusM, decayPct: 200,
    flickerId: KIND_SPECS[kind].flickerId, priority, castShadow, phaseOffset,
  });
// 아르덴 성 6 · 카타콤 7 · 여신 성소 5 = 18개. 좌표는 구역 로컬(m), y는 바닥 기준 높이.
export const LIGHT_ANCHORS = Object.freeze([
  A('town_gate_torch_l', 'arden_town', 'torch', '성문 왼쪽 횃불', -4, 3.0, 38, 0xff9a3c, 120, 8, 70, false, 101),
  A('town_gate_torch_r', 'arden_town', 'torch', '성문 오른쪽 횃불', 4, 3.0, 38, 0xff9a3c, 120, 8, 70, false, 517),
  A('town_market_brazier', 'arden_town', 'brazier', '시장 광장 화로', 0, 1.1, 8, 0xff7a26, 210, 13, 85, true, 233),
  A('town_smithy_brazier', 'arden_town', 'brazier', '대장간 화로', -18, 1.2, -6, 0xff842e, 230, 12, 80, true, 641),
  A('town_inn_torch', 'arden_town', 'torch', '여관 입구 횃불', 14, 2.6, -2, 0xffa64d, 105, 7, 55, false, 389),
  A('town_shrine_crystal', 'arden_town', 'magic_crystal', '성소 길목 수정', 10, 2.4, -20, 0x7fd4ff, 95, 9, 75, false, 773),
  A('cata_entrance_torch_l', 'catacombs', 'torch', '카타콤 입구 왼쪽 횃불', -3.5, 2.8, 2, 0xff8f33, 110, 8, 65, false, 149),
  A('cata_entrance_torch_r', 'catacombs', 'torch', '카타콤 입구 오른쪽 횃불', 3.5, 2.8, 2, 0xff8f33, 110, 8, 65, false, 859),
  A('cata_corridor_torch', 'catacombs', 'torch', '지하 회랑 횃불', -6, 2.6, -24, 0xff9438, 100, 7, 50, false, 307),
  A('cata_blood_brazier', 'catacombs', 'brazier', '피의 회랑 화로', 0, 1.1, -48, 0xff6a1f, 240, 14, 90, false, 461),
  A('cata_altar_brazier_l', 'catacombs', 'brazier', '심연 제단 왼쪽 화로', -7, 1.3, -72, 0xff7224, 250, 15, 95, true, 587),
  A('cata_altar_brazier_r', 'catacombs', 'brazier', '심연 제단 오른쪽 화로', 7, 1.3, -72, 0xff7224, 250, 15, 95, true, 911),
  A('cata_boss_gate_crystal', 'catacombs', 'magic_crystal', '보스 문 봉인 수정', 0, 3.2, -84, 0xb78cff, 130, 11, 100, false, 67),
  A('sanc_entrance_crystal_l', 'goddess_sanctuary', 'magic_crystal', '성소 입구 왼쪽 수정', -5, 2.2, 14, 0x8fe3ff, 100, 9, 70, false, 197),
  A('sanc_entrance_crystal_r', 'goddess_sanctuary', 'magic_crystal', '성소 입구 오른쪽 수정', 5, 2.2, 14, 0x8fe3ff, 100, 9, 70, false, 701),
  A('sanc_altar_crystal', 'goddess_sanctuary', 'magic_crystal', '여신 제단 수정', 0, 3.4, -8, 0xa8ecff, 135, 12, 100, false, 431),
  A('sanc_offering_brazier', 'goddess_sanctuary', 'brazier', '봉헌 화로', -8, 1.0, -2, 0xffa64d, 170, 10, 60, false, 823),
  A('sanc_prayer_torch', 'goddess_sanctuary', 'torch', '기도실 횃불', 8, 2.5, 2, 0xffb35c, 90, 7, 45, false, 271),
]);
const BY_ID = new Map(LIGHT_ANCHORS.map((a) => [a.id, a]));

// --- descriptor 전용 스냅샷 (getter 미실행, sparse/접근자 fail-closed) ---
function snapshotObject(input, allowedKeys) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowedKeys.includes(key)) return null;
    const d = Object.getOwnPropertyDescriptor(input, key);
    if (!d || !('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}
function snapshotArray(input, maxLen) {
  if (!Array.isArray(input) || input.length > maxLen) return null;
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const d = Object.getOwnPropertyDescriptor(input, String(i));
    if (!d || !('value' in d)) return null;
    out.push(d.value);
  }
  for (const key of Reflect.ownKeys(input)) {
    if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(String(key))) return null;
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// 좌표는 0.1m 단위 양자화만 허용한다(부동소수 잡음·거대 수치 차단).
const isCoord = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
  && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9;
const fail = (reason) => Object.freeze({ ok: false, reason });
const ANCHOR_KEYS = ['id', 'zone', 'kind', 'labelKo', 'position', 'colorHex', 'intensityPct',
  'radiusM', 'decayPct', 'flickerId', 'priority', 'castShadow', 'phaseOffset'];

export function validateAnchor(input) {
  const a = snapshotObject(input, ANCHOR_KEYS);
  if (!a) return fail('anchor-shape');
  if (typeof a.id !== 'string' || !ID_RE.test(a.id)) return fail('anchor-id');
  if (!ZONE_SET.has(a.zone)) return fail('anchor-zone');
  if (!KIND_SET.has(a.kind)) return fail('anchor-kind');
  if (typeof a.labelKo !== 'string' || !KO_RE.test(a.labelKo)) return fail('anchor-label');
  const spec = KIND_SPECS[a.kind], bounds = ZONE_BOUNDS[a.zone];
  const pos = snapshotObject(a.position, ['x', 'y', 'z']);
  if (!pos || !isCoord(pos.x, bounds.minX, bounds.maxX)
    || !isCoord(pos.z, bounds.minZ, bounds.maxZ)
    || !isCoord(pos.y, spec.minY, spec.maxY)) return fail('anchor-position');
  if (!isInt(a.colorHex, 0, 0xffffff)) return fail('anchor-color');
  const r = (a.colorHex >> 16) & 0xff, g = (a.colorHex >> 8) & 0xff, b = a.colorHex & 0xff;
  // 불꽃 계열은 따뜻한 색(r>g>b), 수정은 차가운 색(b·g 우세)만 허용한다.
  if (a.kind === 'magic_crystal') {
    if (!(b >= 180 && g >= 120 && b > r)) return fail('anchor-color-family');
  } else if (!(r >= 200 && r > g && g > b)) return fail('anchor-color-family');
  if (!isInt(a.intensityPct, spec.minIntensityPct, spec.maxIntensityPct)) return fail('anchor-intensity');
  if (!isInt(a.radiusM, spec.minRadiusM, spec.maxRadiusM)) return fail('anchor-radius');
  if (a.decayPct !== 200) return fail('anchor-decay');
  if (a.flickerId !== spec.flickerId || !FLICKER_BY_ID.has(a.flickerId)) return fail('anchor-flicker');
  if (!isInt(a.priority, 0, CAPS.priority)) return fail('anchor-priority');
  if (typeof a.castShadow !== 'boolean') return fail('anchor-shadow');
  if (a.castShadow && !spec.castShadowAllowed) return fail('anchor-shadow-kind');
  if (!isInt(a.phaseOffset, 0, CAPS.phaseOffset)) return fail('anchor-phase');
  return Object.freeze({ ok: true, reason: null });
}

export function validateCatalog(input = LIGHT_ANCHORS) {
  const list = snapshotArray(input, 64);
  if (!list || list.length !== LIGHT_ANCHORS.length) return fail('catalog-size');
  const ids = new Set(), labels = new Set(), phases = new Set();
  const zoneCounts = new Map(), kindCounts = new Map(), shadowCounts = new Map();
  const placed = [];
  for (const item of list) {
    const v = validateAnchor(item);
    if (!v.ok) return v;
    const a = snapshotObject(item, ANCHOR_KEYS);
    const pos = snapshotObject(a.position, ['x', 'y', 'z']);
    if (ids.has(a.id) || labels.has(a.labelKo) || phases.has(a.phaseOffset)) return fail('catalog-duplicate');
    ids.add(a.id); labels.add(a.labelKo); phases.add(a.phaseOffset);
    zoneCounts.set(a.zone, (zoneCounts.get(a.zone) || 0) + 1);
    kindCounts.set(a.kind, (kindCounts.get(a.kind) || 0) + 1);
    if (a.castShadow) shadowCounts.set(a.zone, (shadowCounts.get(a.zone) || 0) + 1);
    // 같은 구역 앵커끼리는 3m 이상 떨어져야 한다(겹친 광원 낭비 방지).
    for (const other of placed) {
      if (other.zone !== a.zone) continue;
      const dx = pos.x - other.x, dz = pos.z - other.z;
      if (dx * dx + dz * dz < 9) return fail('catalog-too-close');
    }
    placed.push({ zone: a.zone, x: pos.x, z: pos.z });
  }
  if (zoneCounts.get('arden_town') !== 6 || zoneCounts.get('catacombs') !== 7
    || zoneCounts.get('goddess_sanctuary') !== 5) return fail('catalog-zone-coverage');
  if (KINDS.some((k) => (kindCounts.get(k) || 0) < 3)) return fail('catalog-kind-coverage');
  for (const zone of ZONES) {
    if ((shadowCounts.get(zone) || 0) > POOL_CAPS.high.maxShadowLights) return fail('catalog-shadow-cap');
  }
  return Object.freeze({ ok: true, reason: null, count: list.length });
}

export function getAnchor(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}
export function listAnchors(zone) {
  if (zone === undefined) return Object.freeze(LIGHT_ANCHORS.slice());
  if (!ZONE_SET.has(zone)) return null;
  return Object.freeze(LIGHT_ANCHORS.filter((a) => a.zone === zone));
}
export function getFlickerPreset(id) {
  return typeof id === 'string' && FLICKER_BY_ID.has(id) ? FLICKER_BY_ID.get(id) : null;
}

// 결정론적 깜빡임 샘플. 같은 앵커·같은 시각은 항상 같은 강도를 낸다(재접속·리플레이 일치).
export function sampleFlicker(input) {
  const req = snapshotObject(input, ['anchorId', 'timeMs', 'reducedMotion']);
  if (!req) return fail('flicker-shape');
  const anchor = getAnchor(req.anchorId);
  if (!anchor) return fail('flicker-anchor');
  if (!isInt(req.timeMs, 0, CAPS.timeMs)) return fail('flicker-time');
  if (req.reducedMotion !== undefined && typeof req.reducedMotion !== 'boolean') return fail('flicker-flag');
  const preset = FLICKER_BY_ID.get(anchor.flickerId);
  const amplitude = req.reducedMotion ? Math.floor(preset.amplitudePct / 3) : preset.amplitudePct;
  const t = req.timeMs / 1000;
  const phase = anchor.phaseOffset / 1000 * Math.PI * 2;
  const w = 2 * Math.PI * (preset.freqHzX100 / 100);
  let wave;
  if (preset.waveform === 'sine_pulse') {
    wave = Math.sin(w * t + phase);
  } else {
    // 서로 다른 주파수 사인 3개의 합을 [-1,1]로 정규화한 불꽃 흔들림.
    wave = (Math.sin(w * t + phase) * 0.55
      + Math.sin(w * 2.37 * t + phase * 1.7) * 0.3
      + Math.sin(w * 5.11 * t + phase * 2.9) * 0.15) / 1.0;
  }
  const clamped = Math.max(-1, Math.min(1, wave));
  const multiplierPct = Math.round(100 + clamped * amplitude);
  const intensityPct = Math.round(anchor.intensityPct * multiplierPct / 100);
  return Object.freeze({
    ok: true, reason: null, anchorId: anchor.id, flickerId: preset.id,
    multiplierPct, intensityPct, radiusM: anchor.radiusM, colorHex: anchor.colorHex,
  });
}

// 동적 포인트 라이트 풀 배정. 활성 거리 안 앵커를 우선순위 가중 거리 순으로 슬롯에 넣고,
// 나머지는 emissive 전용(실제 광원 없음)으로 떨어뜨린다. 그림자 광원은 품질 상한까지만.
export function planLightPool(input) {
  const req = snapshotObject(input, ['zone', 'camera', 'quality', 'maxLights', 'timeMs', 'reducedMotion']);
  if (!req || !ZONE_SET.has(req.zone)) return fail('pool-zone');
  const quality = req.quality === undefined ? 'medium' : req.quality;
  if (!QUALITY_SET.has(quality)) return fail('pool-quality');
  const cam = snapshotObject(req.camera, ['x', 'y', 'z']);
  // 실제 카메라는 연속 좌표로 움직인다: 앵커 좌표의 0.1 양자화를 카메라에 강제하지 않는다(닷 검수).
  const isCameraCoord = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (!cam || !isCameraCoord(cam.x, -500, 500) || !isCameraCoord(cam.z, -500, 500)
    || !isCameraCoord(cam.y, 0, 100)) return fail('pool-camera');
  const cap = POOL_CAPS[quality];
  const requested = req.maxLights === undefined ? cap.maxLights : req.maxLights;
  if (!isInt(requested, 1, POOL_CAPS.high.maxLights)) return fail('pool-max-lights');
  const maxLights = Math.min(requested, cap.maxLights);
  const timeMs = req.timeMs === undefined ? 0 : req.timeMs;
  if (!isInt(timeMs, 0, CAPS.timeMs)) return fail('pool-time');
  if (req.reducedMotion !== undefined && typeof req.reducedMotion !== 'boolean') return fail('pool-flag');

  const scored = LIGHT_ANCHORS.filter((a) => a.zone === req.zone).map((a) => {
    const dx = a.position.x - cam.x, dy = a.position.y - cam.y, dz = a.position.z - cam.z;
    const distanceM = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // 우선순위가 높을수록 조금 더 멀어도 슬롯을 먼저 받는다.
    const score = distanceM / (1 + a.priority / 200);
    return { anchor: a, distanceM, score };
  }).sort((p, q) => (p.score - q.score)
    || (q.anchor.priority - p.anchor.priority)
    || (p.anchor.id < q.anchor.id ? -1 : 1));

  const slots = [], emissiveOnly = [];
  let shadowUsed = 0;
  for (const entry of scored) {
    const a = entry.anchor;
    if (entry.distanceM <= cap.viewDistanceM && slots.length < maxLights) {
      const flicker = sampleFlicker({ anchorId: a.id, timeMs, reducedMotion: req.reducedMotion });
      const castShadow = a.castShadow && shadowUsed < cap.maxShadowLights;
      if (castShadow) shadowUsed++;
      slots.push(Object.freeze({
        slot: slots.length, anchorId: a.id, kind: a.kind,
        position: a.position, colorHex: a.colorHex,
        intensityPct: flicker.intensityPct, multiplierPct: flicker.multiplierPct,
        radiusM: a.radiusM, decayPct: a.decayPct, castShadow,
        distanceM: Math.round(entry.distanceM * 10) / 10,
      }));
    } else {
      emissiveOnly.push(a.id);
    }
  }
  return Object.freeze({
    ok: true, reason: null, zone: req.zone, quality, maxLights,
    viewDistanceM: cap.viewDistanceM, shadowLights: shadowUsed,
    slots: Object.freeze(slots), emissiveOnly: Object.freeze(emissiveOnly),
    poolContract: 'reuse-slot-lights-by-index-no-new-light-per-anchor',
  });
}
