// PPP3 bag_bulk_salvage_v49.js — 하급 장비 원클릭 일괄 분해·판매 순수 로직 (신규, 본편 미연결)
// 일반/고급(옵션으로 희귀까지) 장비만 대상. 잠금·장착·전설은 보호 가드로 항상 제외.
// 숫자는 테스트 가설. DOM/Math.random 없음. 오염 입력 fail-closed(descriptor 스냅샷, getter 미실행).
// 은화는 소수점 2자리까지 허용하되 내부 계산은 전부 정수 센트(1은화=100)로 해 부동소수 오차를 없앤다.
export const VERIFICATION_LEVELS = Object.freeze(['module-qa', 'main-integration', 'real-device']);
export const RECEIPT_LEDGER_CAP = 1000;
export const MAX_ITEMS = 200;
export const GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);
export const GRADE_LABELS_KO = Object.freeze({ common: '일반', rare: '고급', epic: '희귀', legendary: '전설' });
export const MODES = Object.freeze(['salvage', 'sell']);
export const EQUIPMENT_CATEGORIES = Object.freeze(['weapon', 'armor', 'accessory']);
// 분해 은화 환급률(bps): 판매가의 일부만 은화로, 나머지는 재료로 환원.
export const SALVAGE_SILVER_BPS = Object.freeze({ common: 2000, rare: 3000, epic: 4000 });
// 분해 재료 기본표(개당). 레벨 21/41 구간마다 고철 +1.
export const SALVAGE_MATERIALS = Object.freeze({
  common: Object.freeze({ iron_scrap: 1 }),
  rare: Object.freeze({ iron_scrap: 2, magic_dust: 1 }),
  epic: Object.freeze({ magic_dust: 2, star_shard: 1 }),
});
const GRADE_RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
const ID = /^[a-z][a-z0-9_]{0,47}$/, EVENT = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
const MAX_SELL_CENTS = 1000000000; // 개당 판매가 상한 1,000만 은화
const MAX_COUNT = 99;

function snap(v, d = 0, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'object' || d > 9 || seen.has(v)) return undefined;
  seen.add(v);
  let out;
  if (Array.isArray(v)) {
    if (Object.keys(v).length !== v.length) { seen.delete(v); return undefined; }
    out = [];
    for (let i = 0; i < v.length; i++) {
      const ds = Object.getOwnPropertyDescriptor(v, i);
      if (!ds || !('value' in ds)) { seen.delete(v); return undefined; }
      const x = snap(ds.value, d + 1, seen);
      if (x === undefined) { seen.delete(v); return undefined; }
      out.push(x);
    }
  } else {
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) { seen.delete(v); return undefined; }
    out = {};
    for (const k of Object.keys(v)) {
      const ds = Object.getOwnPropertyDescriptor(v, k);
      if (!ds || !('value' in ds)) { seen.delete(v); return undefined; }
      const x = snap(ds.value, d + 1, seen);
      if (x === undefined) { seen.delete(v); return undefined; }
      out[k] = x;
    }
  }
  seen.delete(v);
  return out;
}
const isInt = (v, a, b) => Number.isSafeInteger(v) && v >= a && v <= b;
const isKo = v => typeof v === 'string' && /[가-힣]/.test(v) && !/\d/.test(v) && v.length <= 40;

// 소수 은화 -> 정수 센트. 소수점 3자리 이상·비유한·안전정수 초과는 거부(null).
function silverToCents(v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
  const scaled = v * 100;
  const cents = Math.round(scaled);
  if (Math.abs(scaled - cents) > 1e-6) return null; // 1.005 같은 3자리 소수 거부
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}
const centsToSilver = c => c / 100;

// 타시스템 영수증은 무시하고, 자기 접두사 영수증만 수집. 장부 자체 오염(중복·비문자열·초과)은 거부.
function ledger(raw, prefix) {
  if (!Array.isArray(raw) || raw.length > RECEIPT_LEDGER_CAP) return null;
  if (new Set(raw).size !== raw.length) return null;
  const own = [];
  for (const r of raw) {
    if (typeof r !== 'string' || r.length > 180) return null;
    if (r.startsWith(prefix)) own.push(r);
  }
  return own;
}

const fail = (reason, extra = {}) => ({ ok: false, reason, silverGainCents: 0, silverGain: 0, ...extra });

function validateItem(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  if (!ID.test(x.itemId || '') || !isKo(x.name)) return null;
  if (!GRADES.includes(x.grade)) return null;
  if (typeof x.category !== 'string' || !x.category) return null;
  if (!isInt(x.level, 1, 60)) return null;
  const count = x.count === undefined ? 1 : x.count;
  if (!isInt(count, 1, MAX_COUNT)) return null;
  if (x.locked !== undefined && typeof x.locked !== 'boolean') return null;
  if (x.equipped !== undefined && typeof x.equipped !== 'boolean') return null;
  const sellCents = silverToCents(x.sellSilver);
  if (sellCents === null || sellCents < 1 || sellCents > MAX_SELL_CENTS) return null;
  return {
    itemId: x.itemId, name: x.name, grade: x.grade, category: x.category,
    level: x.level, count, locked: x.locked === true, equipped: x.equipped === true, sellCents,
  };
}

// 보호 가드 판정. null이면 일괄 대상. 우선순위: 전설 > 잠금 > 장착 > 비장비 > 등급 상한 초과.
function guardReason(it, maxGrade) {
  if (it.grade === 'legendary') return 'legendary-protected';
  if (it.locked) return 'locked';
  if (it.equipped) return 'equipped';
  if (!EQUIPMENT_CATEGORIES.includes(it.category)) return 'not-equipment';
  if (GRADE_RANK[it.grade] > GRADE_RANK[maxGrade]) return 'above-max-grade';
  return null;
}

function itemYield(it, mode) {
  if (mode === 'sell') return { silverCents: it.sellCents * it.count, materials: {} };
  const per = Math.floor(it.sellCents * SALVAGE_SILVER_BPS[it.grade] / 10000);
  const materials = {};
  for (const [mid, n] of Object.entries(SALVAGE_MATERIALS[it.grade])) materials[mid] = n * it.count;
  const tierBonus = Math.floor((it.level - 1) / 20);
  if (tierBonus > 0) materials.iron_scrap = (materials.iron_scrap || 0) + tierBonus * it.count;
  return { silverCents: per * it.count, materials };
}

// 공통 선검사: 입력 형태·중복 itemId·안전정수 총합을 실행 전에 모두 검증한다.
function planCore(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return fail('invalid-input');
  const mode = x.mode === undefined ? 'salvage' : x.mode;
  const maxGrade = x.maxGrade === undefined ? 'rare' : x.maxGrade;
  if (!MODES.includes(mode)) return fail('invalid-mode');
  if (!GRADES.includes(maxGrade)) return fail('invalid-max-grade');
  if (maxGrade === 'legendary') return fail('legendary-protected'); // 전설은 상한으로 열 수 없음
  if (!Array.isArray(x.items) || x.items.length > MAX_ITEMS) return fail('invalid-items');
  const seen = new Set(), eligible = [], protectedItems = [];
  let totalCents = 0;
  const totalMaterials = {};
  for (const raw of x.items) {
    const it = validateItem(raw);
    if (!it) return fail('invalid-item');
    if (seen.has(it.itemId)) return fail('duplicate-item-id', { itemId: it.itemId });
    seen.add(it.itemId);
    const guard = guardReason(it, maxGrade);
    if (guard) { protectedItems.push({ itemId: it.itemId, grade: it.grade, reason: guard }); continue; }
    const y = itemYield(it, mode);
    if (!Number.isSafeInteger(y.silverCents) || !Number.isSafeInteger(totalCents + y.silverCents)) return fail('overflow');
    totalCents += y.silverCents;
    for (const [mid, n] of Object.entries(y.materials)) {
      const next = (totalMaterials[mid] || 0) + n;
      if (!Number.isSafeInteger(next)) return fail('overflow');
      totalMaterials[mid] = next;
    }
    eligible.push({
      itemId: it.itemId, name: it.name, grade: it.grade, level: it.level, count: it.count,
      silverCents: y.silverCents, silver: centsToSilver(y.silverCents), materials: y.materials,
    });
  }
  return {
    ok: true, mode, maxGrade, eligible, protectedItems,
    totals: {
      itemCount: eligible.length,
      unitCount: eligible.reduce((a, e) => a + e.count, 0),
      protectedCount: protectedItems.length,
      silverCents: totalCents, silver: centsToSilver(totalCents), materials: totalMaterials,
    },
  };
}

// 예상 획득 미리보기: 영수증·이벤트 없이 대상/보호/합계만 계산.
export function planBulkPreview(raw) {
  const x = snap(raw);
  if (x === undefined) return fail('invalid-input');
  if (x && typeof x === 'object' && 'receiptId' in x) return fail('external-receipt');
  const core = planCore(x);
  if (!core.ok) return core;
  return { ...core, silverGainCents: core.totals.silverCents, silverGain: core.totals.silver };
}

// 결정적 지문(FNV-1a 32bit x2 시드). 영수증 길이를 장부 상한 안에 묶기 위함.
function fingerprint(s) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function planBulkExecute(raw) {
  const x = snap(raw);
  if (x === undefined || !x || typeof x !== 'object' || Array.isArray(x)) return fail('invalid-input');
  if ('receiptId' in x) return fail('external-receipt'); // 외부 영수증 주입 거부
  if (!EVENT.test(x.eventId || '')) return fail('invalid-event');
  const balanceCents = silverToCents(x.silver);
  if (balanceCents === null) return fail('invalid-silver');
  const own = ledger(x.receipts, 'bag_bulk:');
  if (!own) return fail('receipt-ledger');
  const core = planCore(x);
  if (!core.ok) return core;
  if (core.eligible.length === 0) return fail('no-eligible-items', { protectedItems: core.protectedItems });
  // 잔액 합산 안전정수 선검사(적용 전 거부).
  const nextCents = balanceCents + core.totals.silverCents;
  if (!Number.isSafeInteger(nextCents)) return fail('overflow');
  const matKey = Object.entries(core.totals.materials).sort().map(([k, v]) => `${k}=${v}`).join(',');
  const fp = fingerprint([core.mode, core.maxGrade,
    ...core.eligible.map(e => `${e.itemId}x${e.count}`).sort(),
    core.totals.silverCents, matKey].join('|'));
  const receiptId = `bag_bulk:${x.eventId}:${core.mode}:${fp}:${core.totals.silverCents}:${core.totals.unitCount}`;
  for (const r of own) {
    const m = /^bag_bulk:([A-Za-z0-9_-]+):(salvage|sell):([0-9a-f]{16}):(\d+):(\d+)$/.exec(r);
    if (!m) return fail('receipt-forged');
    if (m[1] === x.eventId) {
      return r === receiptId
        ? { ok: true, duplicate: true, mode: core.mode, removedItemIds: [], silverGainCents: 0, silverGain: 0, materials: {}, nextSilverCents: balanceCents, nextSilver: centsToSilver(balanceCents), receiptId }
        : fail('event-reuse');
    }
  }
  if (x.receipts.length >= RECEIPT_LEDGER_CAP) return fail('save-capacity');
  return {
    ok: true, duplicate: false, mode: core.mode, maxGrade: core.maxGrade,
    removedItemIds: core.eligible.map(e => e.itemId),
    protectedItems: core.protectedItems,
    silverGainCents: core.totals.silverCents, silverGain: core.totals.silver,
    materials: core.totals.materials,
    nextSilverCents: nextCents, nextSilver: centsToSilver(nextCents),
    receiptId,
    atomicSave: 'item removal, silver/material gain and receipt must be saved atomically',
  };
}
