// DDD5: 1막 초코 여신 성소 축복·기도 버프·대사 8종 순수 로직 팩.
// 신규 파일 전용. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.
// 통합 조건: 정본 은화/레벨/진행 단계 대조, 축복 활성 상태와 영수증을 원자 저장,
// 재접속·재전송 시 같은 기도 이벤트는 1회만 정산한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'pure-logic-tested',
  integration: 'unverified',
  device: 'unverified',
});

export const PROGRESS_STAGES = Object.freeze(['arrival', 'wasteland', 'catacombs', 'finale']);
export const BLESSING_CATEGORIES = Object.freeze(['combat', 'defense', 'recovery', 'exploration', 'fortune']);
export const BLESSING_STATS = Object.freeze([
  'attack', 'defense', 'max_hp', 'crit_rate', 'move_speed', 'xp_gain', 'silver_gain', 'drop_rate',
]);
export const MAX_TOTAL_PCT = 30;
export const MAX_EFFECT_PCT = 20;
export const MAX_ACTIVE_BLESSINGS = 1;

const STAGE_INDEX = new Map(PROGRESS_STAGES.map((s, i) => [s, i]));
const ID_RE = /^[a-z][a-z0-9_]{2,47}$/;
const EVENT_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,95}$/;
const KO_RE = /^[가-힣][가-힣\s·,.'!?…-]*$/;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

// descriptor 전용 스냅샷: getter를 실행하지 않고, 접근자/심볼/미등록 키는 거부한다.
function snapObject(value, allowedKeys) {
  if (!isPlainObject(value)) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !allowed.has(key)) return null;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return null;
    out[key] = d.value;
  }
  return out;
}

function snapArray(value, maxLen) {
  if (!Array.isArray(value) || value.length > maxLen) return null;
  // 배열 자체의 접근자/추가 속성 거부 (length 제외)
  for (const key of Reflect.ownKeys(value)) {
    if (key === 'length') continue;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return null;
    if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length) return null;
  }
  const out = new Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !('value' in d)) return null; // hole/accessor
    out[i] = d.value;
  }
  return out;
}

function isIntIn(v, lo, hi) {
  return Number.isSafeInteger(v) && v >= lo && v <= hi;
}
function isKoText(v, maxLen) {
  return typeof v === 'string' && v.length >= 2 && v.length <= maxLen && KO_RE.test(v) && !/\d/.test(v);
}

const BLESSING_KEYS = ['id', 'nameKo', 'category', 'unlockStage', 'minLevel', 'prayerSilver',
  'durationMin', 'cooldownMin', 'effects', 'dialogueKo'];
const EFFECT_KEYS = ['stat', 'pct'];

export function validateBlessing(raw) {
  const b = snapObject(raw, BLESSING_KEYS);
  if (!b) return { ok: false, reason: 'shape' };
  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return { ok: false, reason: 'id' };
  if (!isKoText(b.nameKo, 20)) return { ok: false, reason: 'nameKo' };
  if (!BLESSING_CATEGORIES.includes(b.category)) return { ok: false, reason: 'category' };
  if (!STAGE_INDEX.has(b.unlockStage)) return { ok: false, reason: 'unlockStage' };
  if (!isIntIn(b.minLevel, 1, 30)) return { ok: false, reason: 'minLevel' };
  if (!isIntIn(b.prayerSilver, 0, 100000)) return { ok: false, reason: 'prayerSilver' };
  if (!isIntIn(b.durationMin, 10, 120)) return { ok: false, reason: 'durationMin' };
  if (!isIntIn(b.cooldownMin, 0, 1440) || b.cooldownMin < b.durationMin) return { ok: false, reason: 'cooldownMin' };
  if (!isKoText(b.dialogueKo, 90)) return { ok: false, reason: 'dialogueKo' };
  const effects = snapArray(b.effects, 3);
  if (!effects || effects.length < 1) return { ok: false, reason: 'effects' };
  const seenStats = new Set();
  let total = 0;
  const cleanEffects = [];
  for (const rawEffect of effects) {
    const e = snapObject(rawEffect, EFFECT_KEYS);
    if (!e || !BLESSING_STATS.includes(e.stat) || seenStats.has(e.stat)) return { ok: false, reason: 'effect-stat' };
    if (!isIntIn(e.pct, 1, MAX_EFFECT_PCT)) return { ok: false, reason: 'effect-pct' };
    seenStats.add(e.stat);
    total += e.pct;
    cleanEffects.push(Object.freeze({ stat: e.stat, pct: e.pct }));
  }
  if (total > MAX_TOTAL_PCT) return { ok: false, reason: 'effect-total' };
  // 단계가 늦을수록 요구 레벨이 낮아지지 않는지는 카탈로그에서 검사한다.
  return {
    ok: true,
    blessing: Object.freeze({
      id: b.id, nameKo: b.nameKo, category: b.category, unlockStage: b.unlockStage,
      minLevel: b.minLevel, prayerSilver: b.prayerSilver, durationMin: b.durationMin,
      cooldownMin: b.cooldownMin, effects: Object.freeze(cleanEffects), dialogueKo: b.dialogueKo,
      totalPct: total,
    }),
  };
}

export const GODDESS_BLESSINGS = Object.freeze([
  { id: 'blessing_dawn_blade', nameKo: '새벽 검의 축복', category: 'combat', unlockStage: 'arrival', minLevel: 1, prayerSilver: 50, durationMin: 30, cooldownMin: 60, effects: [{ stat: 'attack', pct: 8 }], dialogueKo: '작은 검에도 새벽은 깃드는 법이란다.' },
  { id: 'blessing_stone_skin', nameKo: '돌가죽의 축복', category: 'defense', unlockStage: 'arrival', minLevel: 2, prayerSilver: 60, durationMin: 30, cooldownMin: 60, effects: [{ stat: 'defense', pct: 10 }], dialogueKo: '흔들리지 마라, 성벽은 너의 편이다.' },
  { id: 'blessing_warm_hearth', nameKo: '따뜻한 화로의 축복', category: 'recovery', unlockStage: 'arrival', minLevel: 3, prayerSilver: 80, durationMin: 45, cooldownMin: 90, effects: [{ stat: 'max_hp', pct: 12 }], dialogueKo: '차가운 밤에도 심장은 따뜻하게 뛰어야지.' },
  { id: 'blessing_swift_wind', nameKo: '빠른 바람의 축복', category: 'exploration', unlockStage: 'wasteland', minLevel: 6, prayerSilver: 120, durationMin: 30, cooldownMin: 60, effects: [{ stat: 'move_speed', pct: 10 }], dialogueKo: '황무지의 바람이 네 발걸음을 밀어줄 거야.' },
  { id: 'blessing_golden_luck', nameKo: '황금 행운의 축복', category: 'fortune', unlockStage: 'wasteland', minLevel: 8, prayerSilver: 200, durationMin: 30, cooldownMin: 120, effects: [{ stat: 'silver_gain', pct: 10 }, { stat: 'drop_rate', pct: 5 }], dialogueKo: '욕심은 적당히, 행운은 넉넉히 가져가렴.' },
  { id: 'blessing_scholar_light', nameKo: '학자의 빛 축복', category: 'exploration', unlockStage: 'catacombs', minLevel: 12, prayerSilver: 250, durationMin: 60, cooldownMin: 120, effects: [{ stat: 'xp_gain', pct: 15 }], dialogueKo: '어둠 속에서도 배움의 빛은 꺼지지 않는다.' },
  { id: 'blessing_crimson_fury', nameKo: '진홍 분노의 축복', category: 'combat', unlockStage: 'catacombs', minLevel: 14, prayerSilver: 400, durationMin: 20, cooldownMin: 120, effects: [{ stat: 'attack', pct: 12 }, { stat: 'crit_rate', pct: 8 }], dialogueKo: '분노를 다스려라, 그러면 칼끝이 흔들리지 않는다.' },
  { id: 'blessing_final_dawn', nameKo: '마지막 새벽의 축복', category: 'defense', unlockStage: 'finale', minLevel: 18, prayerSilver: 800, durationMin: 60, cooldownMin: 240, effects: [{ stat: 'defense', pct: 12 }, { stat: 'max_hp', pct: 12 }], dialogueKo: '심연 앞에서도 새벽은 반드시 온단다.' },
].map((b) => Object.freeze({ ...b, effects: Object.freeze(b.effects.map((e) => Object.freeze({ ...e }))) })));

export function validateCatalog(rawList = GODDESS_BLESSINGS) {
  const list = snapArray(rawList, 64);
  if (!list || list.length !== 8) return { ok: false, reason: 'count' };
  const ids = new Set(); const names = new Set(); const dialogues = new Set();
  const categories = new Set(); const stages = new Set();
  const clean = [];
  for (const raw of list) {
    const r = validateBlessing(raw);
    if (!r.ok) return r;
    const b = r.blessing;
    if (ids.has(b.id) || names.has(b.nameKo) || dialogues.has(b.dialogueKo)) return { ok: false, reason: 'duplicate' };
    ids.add(b.id); names.add(b.nameKo); dialogues.add(b.dialogueKo);
    categories.add(b.category); stages.add(b.unlockStage);
    clean.push(b);
  }
  for (const c of BLESSING_CATEGORIES) if (!categories.has(c)) return { ok: false, reason: 'category-coverage' };
  for (const s of PROGRESS_STAGES) if (!stages.has(s)) return { ok: false, reason: 'stage-coverage' };
  // 늦은 단계 축복의 최소 레벨은 이른 단계 최대치보다 낮아지지 않는다.
  let prevMaxLevel = 0;
  for (const stage of PROGRESS_STAGES) {
    const inStage = clean.filter((b) => b.unlockStage === stage);
    const minLevel = Math.min(...inStage.map((b) => b.minLevel));
    if (minLevel < prevMaxLevel) return { ok: false, reason: 'level-order' };
    prevMaxLevel = Math.max(prevMaxLevel, ...inStage.map((b) => b.minLevel));
  }
  return { ok: true, blessings: Object.freeze(clean) };
}

const CATALOG = validateCatalog();
if (!CATALOG.ok) throw new Error(`goddess blessings catalog invalid: ${CATALOG.reason}`);
const BY_ID = new Map(CATALOG.blessings.map((b) => [b.id, b]));

export function getBlessing(id) {
  return typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null;
}

export function listBlessings(filter = {}) {
  const f = snapObject(filter, ['category', 'unlockStage']);
  if (!f) return Object.freeze([]);
  if (f.category !== undefined && !BLESSING_CATEGORIES.includes(f.category)) return Object.freeze([]);
  if (f.unlockStage !== undefined && !STAGE_INDEX.has(f.unlockStage)) return Object.freeze([]);
  return Object.freeze(CATALOG.blessings.filter((b) =>
    (f.category === undefined || b.category === f.category) &&
    (f.unlockStage === undefined || b.unlockStage === f.unlockStage)));
}

const PRAYER_KEYS = ['blessingId', 'eventId', 'playerLevel', 'silver', 'progressStage',
  'nowMin', 'activeBlessings', 'claimedReceiptIds'];
const ACTIVE_KEYS = ['id', 'expiresAtMin', 'cooldownUntilMin'];

// 기도 계획: 외부 receiptId는 받지 않고 eventId로 정본 영수증 키를 내부 생성한다.
export function planPrayer(rawInput) {
  const input = snapObject(rawInput, PRAYER_KEYS);
  if (!input) return { ok: false, reason: 'shape', silverCost: 0 };
  const blessing = getBlessing(input.blessingId);
  if (!blessing) return { ok: false, reason: 'unknown-blessing', silverCost: 0 };
  if (typeof input.eventId !== 'string' || !EVENT_RE.test(input.eventId)) return { ok: false, reason: 'event-id', silverCost: 0 };
  if (!isIntIn(input.playerLevel, 1, 100)) return { ok: false, reason: 'player-level', silverCost: 0 };
  if (!isIntIn(input.silver, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: 'silver', silverCost: 0 };
  if (!STAGE_INDEX.has(input.progressStage)) return { ok: false, reason: 'progress-stage', silverCost: 0 };
  if (!isIntIn(input.nowMin, 0, Number.MAX_SAFE_INTEGER - 10000)) return { ok: false, reason: 'now', silverCost: 0 };

  const claimedRaw = snapArray(input.claimedReceiptIds ?? [], 1000);
  if (!claimedRaw) return { ok: false, reason: 'receipts', silverCost: 0 };
  const receiptId = `goddess_blessing:${input.eventId}`;
  const claimed = new Set();
  for (const r of claimedRaw) {
    if (typeof r !== 'string' || r.length === 0 || r.length > 200) return { ok: false, reason: 'receipts', silverCost: 0 };
    if (r.startsWith('goddess_blessing:')) {
      if (claimed.has(r)) return { ok: false, reason: 'receipt-duplicate', silverCost: 0 };
      claimed.add(r);
    }
    // 타 시스템 영수증은 공통 장부에서 무시한다.
  }
  if (claimed.has(receiptId)) {
    return { ok: true, duplicate: true, receiptId, silverCost: 0, blessing: null, dialogueKo: null };
  }

  const activeRaw = snapArray(input.activeBlessings ?? [], 16);
  if (!activeRaw) return { ok: false, reason: 'active', silverCost: 0 };
  const actives = [];
  for (const rawActive of activeRaw) {
    const a = snapObject(rawActive, ACTIVE_KEYS);
    if (!a || !getBlessing(a.id)) return { ok: false, reason: 'active', silverCost: 0 };
    if (!isIntIn(a.expiresAtMin, 0, Number.MAX_SAFE_INTEGER) ||
        !isIntIn(a.cooldownUntilMin, 0, Number.MAX_SAFE_INTEGER) ||
        a.cooldownUntilMin < a.expiresAtMin) return { ok: false, reason: 'active-time', silverCost: 0 };
    actives.push(a);
  }
  if (actives.length > MAX_ACTIVE_BLESSINGS) return { ok: false, reason: 'active-count', silverCost: 0 };

  if (STAGE_INDEX.get(input.progressStage) < STAGE_INDEX.get(blessing.unlockStage)) {
    return { ok: false, reason: 'stage-locked', silverCost: 0 };
  }
  if (input.playerLevel < blessing.minLevel) return { ok: false, reason: 'level-locked', silverCost: 0 };
  if (input.silver < blessing.prayerSilver) {
    return { ok: false, reason: 'insufficient-silver', silverCost: 0, shortfall: blessing.prayerSilver - input.silver };
  }
  const current = actives[0] ?? null;
  if (current && input.nowMin < current.expiresAtMin) {
    return { ok: false, reason: 'blessing-active', silverCost: 0, activeId: current.id, retryAfterMin: current.expiresAtMin - input.nowMin };
  }
  if (current && current.id === blessing.id && input.nowMin < current.cooldownUntilMin) {
    return { ok: false, reason: 'cooldown', silverCost: 0, retryAfterMin: current.cooldownUntilMin - input.nowMin };
  }

  const expiresAtMin = input.nowMin + blessing.durationMin;
  const cooldownUntilMin = input.nowMin + blessing.cooldownMin;
  return {
    ok: true,
    duplicate: false,
    receiptId,
    silverCost: blessing.prayerSilver,
    silverAfter: input.silver - blessing.prayerSilver,
    blessing: Object.freeze({ id: blessing.id, expiresAtMin, cooldownUntilMin }),
    effects: blessing.effects,
    dialogueKo: blessing.dialogueKo,
    atomicSave: Object.freeze(['silver', 'activeBlessings', 'claimedReceiptIds']),
  };
}

// 활성 축복 조회: 만료된 축복은 효과 0, 위조 항목은 전체 거부.
export function planActiveEffects(rawInput) {
  const input = snapObject(rawInput, ['nowMin', 'activeBlessings']);
  if (!input || !isIntIn(input.nowMin, 0, Number.MAX_SAFE_INTEGER)) return { ok: false, reason: 'shape', effects: Object.freeze([]) };
  const activeRaw = snapArray(input.activeBlessings ?? [], 16);
  if (!activeRaw || activeRaw.length > MAX_ACTIVE_BLESSINGS) return { ok: false, reason: 'active', effects: Object.freeze([]) };
  if (activeRaw.length === 0) return { ok: true, activeId: null, effects: Object.freeze([]), remainingMin: 0 };
  const a = snapObject(activeRaw[0], ACTIVE_KEYS);
  const blessing = a ? getBlessing(a.id) : null;
  if (!a || !blessing || !isIntIn(a.expiresAtMin, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntIn(a.cooldownUntilMin, 0, Number.MAX_SAFE_INTEGER) || a.cooldownUntilMin < a.expiresAtMin) {
    return { ok: false, reason: 'active', effects: Object.freeze([]) };
  }
  if (input.nowMin >= a.expiresAtMin) {
    return { ok: true, activeId: null, effects: Object.freeze([]), remainingMin: 0, expiredId: a.id };
  }
  return { ok: true, activeId: a.id, effects: blessing.effects, remainingMin: a.expiresAtMin - input.nowMin };
}
