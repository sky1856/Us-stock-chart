// CCC4 — 1막 드롭 밸런스(출처별 확률·등급 가중치·천장·기대값) 순수 로직 팩
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 추첨은 주입된 rng(함수 또는 {next()})만 사용하고, 잘못된 rng 출력에서는 대체 지급하지 않는다.
// 영수증 키는 외부 receiptId를 받지 않고, 전투 시스템이 발급한 처치 이벤트 ID(defeatEventId)+출처로
// 내부 생성한다. 같은 회차·같은 출처의 두 번째 처치도 이벤트가 다르면 정상 지급하고,
// 같은 처치 이벤트의 재전송만 중복으로 막는다. 발급 이벤트 ID가 없으면 지급하지 않는다(fail-closed).
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const GRADES = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'legendary']);
export const ZONES = Object.freeze(['blood_wasteland', 'cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar']);
export const SOURCE_TYPES = Object.freeze(['normal', 'elite', 'miniboss', 'boss', 'chest', 'field_event']);
// 1막 보스 단일 정본 ID. 표시 이름(아즈고라스)과 별개로 기록·영수증은 이 ID만 쓴다.
export const ACT1_BOSS_ID = 'blood_lord';
export const CAPS = Object.freeze({
  level: 30, magicFindPct: 200, partySize: 4, pityCount: 200,
  gearChancePct: 100, silver: 100000, xp: 100000, weight: 10000,
});
const GRADE_SET = new Set(GRADES), ZONE_SET = new Set(ZONES), TYPE_SET = new Set(SOURCE_TYPES);
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const KO_RE = /^[가-힣][가-힣 ]{0,23}$/;

// P(id, 이름, 유형, 구역목록, 최소레벨, 최대레벨, 장비확률%, 등급가중치, 은화[min,max], 경험치[min,max], 천장)
const P = (id, nameKo, sourceType, zones, minLevel, maxLevel, gearChancePct, weights, silver, xp, pityThreshold) => Object.freeze({
  id, nameKo, sourceType, zones: Object.freeze(zones.slice()), minLevel, maxLevel, gearChancePct,
  weights: Object.freeze({ ...weights }),
  silver: Object.freeze({ min: silver[0], max: silver[1] }),
  xp: Object.freeze({ min: xp[0], max: xp[1] }),
  pityThreshold,
});
export const DROP_PROFILES = Object.freeze([
  P('wasteland_normal', '피의 황무지 일반', 'normal', ['blood_wasteland'], 1, 10, 18,
    { common: 700, uncommon: 240, rare: 55, epic: 5, legendary: 0 }, [4, 18], [12, 30], 40),
  P('forest_normal', '저주받은 숲 일반', 'normal', ['cursed_forest'], 4, 14, 20,
    { common: 660, uncommon: 270, rare: 62, epic: 8, legendary: 0 }, [7, 26], [20, 44], 40),
  P('catacomb_normal', '카타콤 일반', 'normal', ['catacombs', 'blood_corridor'], 8, 18, 22,
    { common: 620, uncommon: 290, rare: 78, epic: 12, legendary: 0 }, [11, 38], [32, 66], 36),
  P('altar_normal', '심연 제단 일반', 'normal', ['abyss_altar'], 12, 20, 24,
    { common: 580, uncommon: 310, rare: 92, epic: 18, legendary: 0 }, [16, 52], [48, 92], 36),
  P('wasteland_elite', '황무지 정예', 'elite', ['blood_wasteland', 'cursed_forest'], 5, 15, 55,
    { common: 380, uncommon: 400, rare: 180, epic: 40, legendary: 0 }, [30, 80], [90, 160], 20),
  P('catacomb_elite', '카타콤 정예', 'elite', ['catacombs', 'blood_corridor', 'abyss_altar'], 10, 20, 60,
    { common: 320, uncommon: 410, rare: 210, epic: 58, legendary: 2 }, [55, 140], [150, 260], 18),
  P('act1_miniboss', '중간 정예', 'miniboss', ['cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar'], 8, 20, 85,
    { common: 120, uncommon: 380, rare: 360, epic: 132, legendary: 8 }, [120, 300], [320, 560], 10),
  P('blood_lord', '피의 군주', 'boss', ['abyss_altar'], 15, 20, 100,
    { common: 0, uncommon: 180, rare: 470, epic: 300, legendary: 50 }, [800, 1500], [1800, 2600], 3),
  P('act1_chest', '보물 상자', 'chest', ZONES.slice(), 1, 20, 70,
    { common: 420, uncommon: 380, rare: 165, epic: 35, legendary: 0 }, [25, 120], [0, 0], 15),
  P('act1_field_event', '필드 사건', 'field_event', ['blood_wasteland', 'cursed_forest'], 3, 16, 45,
    { common: 450, uncommon: 380, rare: 145, epic: 25, legendary: 0 }, [20, 90], [60, 140], 24),
]);
const BY_ID = new Map(DROP_PROFILES.map((p) => [p.id, p]));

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
    if (!d || !('value' in d)) return null; // 구멍(sparse)·접근자 거부
    out.push(d.value);
  }
  for (const key of Reflect.ownKeys(input)) {
    if (key !== 'length' && !/^(0|[1-9]\d*)$/.test(String(key))) return null;
  }
  return out;
}
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const fail = (reason) => Object.freeze({ ok: false, reason, gear: null, silver: 0, xp: 0, duplicate: false });

export function validateProfile(input) {
  const p = snapshotObject(input, ['id', 'nameKo', 'sourceType', 'zones', 'minLevel', 'maxLevel',
    'gearChancePct', 'weights', 'silver', 'xp', 'pityThreshold']);
  if (!p) return fail('profile-shape');
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) return fail('profile-id');
  if (typeof p.nameKo !== 'string' || !KO_RE.test(p.nameKo)) return fail('profile-name');
  if (!TYPE_SET.has(p.sourceType)) return fail('profile-type');
  const zones = snapshotArray(p.zones, ZONES.length);
  if (!zones || zones.length === 0 || zones.some((z) => !ZONE_SET.has(z))
    || new Set(zones).size !== zones.length) return fail('profile-zones');
  if (!isInt(p.minLevel, 1, CAPS.level) || !isInt(p.maxLevel, 1, CAPS.level)
    || p.minLevel > p.maxLevel) return fail('profile-level');
  if (!isNum(p.gearChancePct, 0, CAPS.gearChancePct)) return fail('profile-chance');
  const w = snapshotObject(p.weights, GRADES.slice());
  if (!w || GRADES.some((g) => !isInt(w[g], 0, CAPS.weight))) return fail('profile-weights');
  const total = GRADES.reduce((s, g) => s + w[g], 0);
  if (total <= 0) return fail('profile-weights-empty');
  // 전설은 보스/중간 정예/카타콤 정예에서만, 보스는 전설 가중치 필수·일반 등급 없음
  if (w.legendary > 0 && !['boss', 'miniboss', 'elite'].includes(p.sourceType)) return fail('legendary-source');
  if (p.sourceType === 'boss' && (p.id !== ACT1_BOSS_ID || w.legendary <= 0 || w.common !== 0
    || p.gearChancePct !== 100)) return fail('boss-profile');
  if (p.id === ACT1_BOSS_ID && p.sourceType !== 'boss') return fail('boss-id-type');
  for (const [range, cap] of [[p.silver, CAPS.silver], [p.xp, CAPS.xp]]) {
    const r = snapshotObject(range, ['min', 'max']);
    if (!r || !isInt(r.min, 0, cap) || !isInt(r.max, 0, cap) || r.min > r.max) return fail('profile-range');
  }
  if (!isInt(p.pityThreshold, 1, CAPS.pityCount)) return fail('profile-pity');
  return Object.freeze({ ok: true, reason: null, totalWeight: total });
}

export function validateCatalog(input = DROP_PROFILES) {
  const list = snapshotArray(input, 64);
  if (!list || list.length === 0) return fail('catalog-shape');
  const ids = new Set(), names = new Set(), types = new Set();
  let prevGearByType = {};
  for (const item of list) {
    const v = validateProfile(item);
    if (!v.ok) return v;
    const p = snapshotObject(item, ['id', 'nameKo', 'sourceType', 'zones', 'minLevel', 'maxLevel',
      'gearChancePct', 'weights', 'silver', 'xp', 'pityThreshold']);
    if (ids.has(p.id) || names.has(p.nameKo)) return fail('catalog-duplicate');
    ids.add(p.id); names.add(p.nameKo); types.add(p.sourceType);
    prevGearByType[p.sourceType] = p.gearChancePct;
  }
  for (const t of SOURCE_TYPES) if (!types.has(t)) return fail('catalog-type-missing');
  if (!ids.has(ACT1_BOSS_ID)) return fail('catalog-boss-missing');
  return Object.freeze({ ok: true, reason: null, count: list.length });
}

export function getProfile(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}
export function listProfiles(sourceType) {
  if (sourceType === undefined) return DROP_PROFILES.slice();
  if (!TYPE_SET.has(sourceType)) return Object.freeze([]);
  return DROP_PROFILES.filter((p) => p.sourceType === sourceType);
}

// 마법 발견·파티 보정을 적용한 등급 확률(%) — 합계 100, 전설 가중치 0이면 어떤 보정으로도 생기지 않는다.
function gradeProbabilities(profile, magicFindPct, partySize) {
  const boost = 1 + magicFindPct / 100 + (partySize - 1) * 0.05;
  const adjusted = GRADES.map((g, i) => {
    const base = profile.weights[g];
    if (base === 0) return 0;
    // 높은 등급일수록 보정을 더 받되(지수 0.5/등급), 낮은 등급은 상대적으로 줄어든다.
    return base * Math.pow(boost, i * 0.5);
  });
  const total = adjusted.reduce((s, v) => s + v, 0);
  return GRADES.map((g, i) => ({ grade: g, pct: (adjusted[i] / total) * 100 }));
}

export function expectedValue(input) {
  const req = snapshotObject(input, ['sourceId', 'magicFindPct', 'partySize']);
  if (!req) return fail('request-shape');
  const profile = getProfile(req.sourceId);
  if (!profile) return fail('source-unknown');
  const mf = req.magicFindPct === undefined ? 0 : req.magicFindPct;
  const party = req.partySize === undefined ? 1 : req.partySize;
  if (!isNum(mf, 0, CAPS.magicFindPct) || !isInt(party, 1, CAPS.partySize)) return fail('request-range');
  const gearChancePct = Math.min(100, profile.gearChancePct * (1 + mf / 400 + (party - 1) * 0.03));
  const grades = gradeProbabilities(profile, mf, party)
    .map(({ grade, pct }) => Object.freeze({ grade, pct, unconditionalPct: (gearChancePct * pct) / 100 }));
  return Object.freeze({
    ok: true, reason: null, sourceId: profile.id, gearChancePct,
    grades: Object.freeze(grades),
    expectedSilver: (profile.silver.min + profile.silver.max) / 2,
    expectedXp: (profile.xp.min + profile.xp.max) / 2,
    pityThreshold: profile.pityThreshold,
  });
}

function readRng(rng) {
  // rng 자체는 descriptor로 이미 취득된 값만 받는다. {next} 접근자는 호출하지 않고 거부한다.
  if (typeof rng === 'function') return rng;
  if (rng && typeof rng === 'object' && !Array.isArray(rng)) {
    const d = Object.getOwnPropertyDescriptor(rng, 'next');
    if (d && 'value' in d && typeof d.value === 'function') return () => d.value.call(rng);
  }
  return null;
}
function roll(next) {
  let v;
  try { v = next(); } catch { return null; }
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1 ? v : null;
}

const EVENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;
const OWN_RECEIPT_RE = /^act1_drop:([A-Za-z0-9][A-Za-z0-9_-]{2,79}):([a-z][a-z0-9_]{2,47})$/;
// 정본 영수증 키: 발급된 처치 이벤트 1건당 정확히 1개. runId는 키에 넣지 않는다
// (재접속으로 회차가 바뀌어도 같은 처치 이벤트는 같은 키로 중복 차단되어야 한다).
export function receiptIdFor(defeatEventId, sourceId) {
  if (typeof defeatEventId !== 'string' || !EVENT_ID_RE.test(defeatEventId)) return null;
  if (!getProfile(sourceId)) return null;
  return `act1_drop:${defeatEventId}:${sourceId}`;
}

export function planDrop(input) {
  const req = snapshotObject(input, ['sourceId', 'zoneId', 'playerLevel', 'enemyLevel',
    'magicFindPct', 'partySize', 'pityCount', 'runId', 'defeatEventId', 'claimedReceiptIds', 'rng']);
  if (!req) return fail('request-shape');
  const profile = getProfile(req.sourceId);
  if (!profile) return fail('source-unknown');
  if (!ZONE_SET.has(req.zoneId) || !profile.zones.includes(req.zoneId)) return fail('zone-mismatch');
  if (!isInt(req.playerLevel, 1, CAPS.level) || !isInt(req.enemyLevel, 1, CAPS.level)) return fail('level-range');
  if (req.enemyLevel < profile.minLevel || req.enemyLevel > profile.maxLevel) return fail('enemy-level-band');
  const mf = req.magicFindPct === undefined ? 0 : req.magicFindPct;
  const party = req.partySize === undefined ? 1 : req.partySize;
  const pity = req.pityCount === undefined ? 0 : req.pityCount;
  if (!isNum(mf, 0, CAPS.magicFindPct) || !isInt(party, 1, CAPS.partySize)
    || !isInt(pity, 0, CAPS.pityCount)) return fail('request-range');
  if (typeof req.runId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(req.runId)) return fail('run-id');
  // 발급된 처치 이벤트 ID가 없거나 형식이 틀리면 중복 여부를 판정할 수 없으므로 지급하지 않는다.
  const receiptId = receiptIdFor(req.defeatEventId, profile.id);
  if (!receiptId) return fail('defeat-event-id');
  const claimed = req.claimedReceiptIds === undefined ? [] : snapshotArray(req.claimedReceiptIds, 10000);
  if (!claimed) return fail('claimed-shape');
  const own = claimed.filter((c) => typeof c === 'string' && c.startsWith('act1_drop:'));
  if (claimed.some((c) => typeof c !== 'string' || c.length === 0)) return fail('claimed-entry');
  if (own.some((c) => !OWN_RECEIPT_RE.test(c))) return fail('claimed-forged');
  if (new Set(own).size !== own.length) return fail('claimed-duplicate');
  // 같은 처치 이벤트가 다른 출처로 이미 정산됐으면 이벤트 재사용이므로 지급하지 않는다.
  const sameEvent = own.filter((c) => OWN_RECEIPT_RE.exec(c)[1] === req.defeatEventId);
  if (sameEvent.some((c) => c !== receiptId)) return fail('defeat-event-source-mismatch');
  if (own.includes(receiptId)) {
    return Object.freeze({ ok: true, reason: 'already-claimed', duplicate: true, gear: null,
      silver: 0, xp: 0, receiptId, defeatEventId: req.defeatEventId, pityCount: pity });
  }
  const next = readRng(req.rng);
  if (!next) return fail('rng-shape');
  // 레벨 차이 패널티: 플레이어가 5레벨 이상 높으면 장비 확률 절반, 10레벨 이상이면 1/4 (보스 제외)
  const over = req.playerLevel - req.enemyLevel;
  const levelFactor = profile.sourceType === 'boss' ? 1 : over >= 10 ? 0.25 : over >= 5 ? 0.5 : 1;
  const ev = expectedValue({ sourceId: profile.id, magicFindPct: mf, partySize: party });
  const gearChancePct = Math.min(100, ev.gearChancePct * levelFactor);
  const pityReady = pity >= profile.pityThreshold;

  const r1 = roll(next); if (r1 === null) return fail('rng-invalid');
  let gear = null;
  if (pityReady || r1 * 100 < gearChancePct) {
    const r2 = roll(next); if (r2 === null) return fail('rng-invalid');
    let grades = gradeProbabilities(profile, mf, party);
    if (pityReady) { // 천장: 희귀 이상만 남겨 재정규화
      const kept = grades.filter((g) => GRADES.indexOf(g.grade) >= GRADES.indexOf('rare') && g.pct > 0);
      const sum = kept.reduce((s, g) => s + g.pct, 0);
      grades = kept.map((g) => ({ grade: g.grade, pct: (g.pct / sum) * 100 }));
    }
    let acc = 0, picked = grades[grades.length - 1].grade;
    for (const g of grades) { acc += g.pct; if (r2 * 100 < acc) { picked = g.grade; break; } }
    gear = Object.freeze({ grade: picked, sourceId: profile.id, zoneId: req.zoneId, pity: pityReady });
  }
  const r3 = roll(next); if (r3 === null) return fail('rng-invalid');
  const r4 = roll(next); if (r4 === null) return fail('rng-invalid');
  const silver = profile.silver.min + Math.floor(r3 * (profile.silver.max - profile.silver.min + 1));
  const xp = profile.xp.min + Math.floor(r4 * (profile.xp.max - profile.xp.min + 1));
  const rarePlus = gear && GRADES.indexOf(gear.grade) >= GRADES.indexOf('rare');
  return Object.freeze({
    ok: true, reason: null, duplicate: false, gear, silver, xp, receiptId,
    defeatEventId: req.defeatEventId,
    gearChancePct, pityCount: rarePlus ? 0 : pity + 1,
    // 통합 조건: 장비·은화·경험치·영수증(처치 이벤트 키)·천장 카운터를 한 번에 저장해야 한다.
    atomicSave: Object.freeze(['gear', 'silver', 'xp', 'receiptId', 'defeatEventId', 'pityCount']),
  });
}
