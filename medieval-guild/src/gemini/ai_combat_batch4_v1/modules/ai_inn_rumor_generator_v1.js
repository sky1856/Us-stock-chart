export const MODULE_ID = 'ai_inn_rumor_generator_v1';
export const VERSION = '1.1.0';

const DEFAULT_INN_ID = 'inn_ashboar';
// Receipt / inn identifiers are opaque host-issued ids: bounded, no whitespace.
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const RUMOR_POOL = Object.freeze([
  Object.freeze({ id: 'rumor_ash_fang', act: 1, category: 'field_boss', textKo: '동쪽 들판에 잿빛 송곳니가 다시 모습을 드러냈다고 하오.' }),
  Object.freeze({ id: 'rumor_crypt', act: 1, category: 'dungeon', textKo: '잊혀진 지하 묘지 입구의 등불이 밤마다 흔들린다더군.' }),
  Object.freeze({ id: 'rumor_vein_giant', act: 2, category: 'field_boss', textKo: '숨겨진 광맥 굴 근처에서 녹슨 곡괭이 거인이 포효했소.' }),
  Object.freeze({ id: 'rumor_swamp_knight', act: 3, category: 'field_boss', textKo: '안개 낀 늪에 흑기사가 출몰하니 밤길은 피하는 게 좋겠소.' }),
  Object.freeze({ id: 'rumor_ash_commander', act: 4, category: 'field_boss', textKo: '잿빛 사령관이 외곽 성채로 병력을 모으는 중이라오.' }),
  Object.freeze({ id: 'rumor_arden_siege', act: 5, category: 'story', textKo: '아르덴 왕성 앞마당에 검은 소금 결정이 솟아올랐다는 소문이오.' }),
]);

const MERCHANT_ROTATION = Object.freeze([
  Object.freeze({ id: 'herb_peddler', labelKo: '약초 행상인', specialty: 'potion' }),
  Object.freeze({ id: 'lantern_smith', labelKo: '등불 장인', specialty: 'lantern_oil' }),
  Object.freeze({ id: 'relic_broker', labelKo: '고물 유품상', specialty: 'salvage_gem' }),
]);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Descriptor snapshot read: never invokes a getter, and a throwing Proxy
// trap fails closed instead of leaking a partially-read value.
function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

function isPlainObject(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return false;
  let proto;
  try {
    proto = Object.getPrototypeOf(obj);
  } catch {
    return false;
  }
  return proto === Object.prototype || proto === null;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

// Every failure path is explicitly non-settling: a caller can never mistake
// an error (or a bare `morning: true` call) for an approved rest settlement.
function fail(reason) {
  return deepFreeze({
    ok: false,
    reason,
    previewOnly: true,
    settlementEligible: false,
    verified: false,
    applied: false,
    hostLedgerRequired: true,
  });
}

// Structural validation only. This module is stateless and cannot know
// whether receiptId was really issued, or already spent: the host ledger
// must verify existence + single use and apply the settlement idempotently.
// That is why even a structurally valid receipt yields verified/applied
// false and merely makes the brief settlement-eligible.
function snapshotRestReceipt(receipt, expectedDay, expectedInnId) {
  if (!isPlainObject(receipt)) return { ok: false, reason: 'INVALID_REST_RECEIPT' };
  const rId = readOwnValue(receipt, 'receiptId');
  const rDay = readOwnValue(receipt, 'day');
  const rInn = readOwnValue(receipt, 'innId');
  if (!rId.ok || !rDay.ok || !rInn.ok) {
    return { ok: false, reason: 'ACCESSOR_OR_PROXY_FORBIDDEN' };
  }
  if (!rId.exists || typeof rId.value !== 'string' || !ID_PATTERN.test(rId.value)) {
    return { ok: false, reason: 'INVALID_REST_RECEIPT' };
  }
  if (!rDay.exists || !Number.isInteger(rDay.value)
    || !rInn.exists || typeof rInn.value !== 'string' || !ID_PATTERN.test(rInn.value)) {
    return { ok: false, reason: 'INVALID_REST_RECEIPT' };
  }
  if (rDay.value !== expectedDay || rInn.value !== expectedInnId) {
    return { ok: false, reason: 'REST_RECEIPT_MISMATCH' };
  }
  // Copy the snapshot: later mutation of the caller's object cannot change
  // what was validated here.
  return {
    ok: true,
    receipt: { receiptId: rId.value, day: rDay.value, innId: rInn.value },
  };
}

export function generateInnMorningBrief(input) {
  if (!input || typeof input !== 'object') {
    return fail('INVALID_INPUT');
  }
  const rMorning = readOwnValue(input, 'morning');
  const rAct = readOwnValue(input, 'act');
  const rDay = readOwnValue(input, 'day');
  const rSeed = readOwnValue(input, 'seed');
  const rInn = readOwnValue(input, 'innId');
  const rReceipt = readOwnValue(input, 'restReceipt');
  if (!rMorning.ok || !rAct.ok || !rDay.ok || !rSeed.ok || !rInn.ok || !rReceipt.ok) {
    return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  }
  if (rMorning.value !== true) {
    return fail('NOT_MORNING_REST');
  }
  const act = rAct.exists ? rAct.value : 1;
  const day = rDay.exists ? rDay.value : 1;
  const seed = rSeed.exists ? rSeed.value : 6201;
  const innId = rInn.exists ? rInn.value : DEFAULT_INN_ID;
  if (!Number.isInteger(act) || act < 1 || act > 5) {
    return fail('INVALID_ACT');
  }
  if (!Number.isInteger(day) || day < 1 || day > 99999) {
    return fail('INVALID_DAY');
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return fail('INVALID_SEED');
  }
  if (typeof innId !== 'string' || !ID_PATTERN.test(innId)) {
    return fail('INVALID_INN_ID');
  }

  // `morning: true` alone is an arbitrary caller assertion, never proof of
  // a paid rest: without a receipt this is a preview only. A receipt that
  // is present but malformed/mismatched fails closed rather than silently
  // downgrading, so a forged settlement attempt is visible to the host.
  const hasReceipt = rReceipt.exists
    && rReceipt.value !== undefined && rReceipt.value !== null;
  let receiptSnapshot = null;
  if (hasReceipt) {
    const checked = snapshotRestReceipt(rReceipt.value, day, innId);
    if (!checked.ok) return fail(checked.reason);
    receiptSnapshot = checked.receipt;
  }
  const settlementEligible = receiptSnapshot !== null;

  const eligible = RUMOR_POOL.filter((r) => r.act <= act);
  const rng = mulberry32((seed + day * 53 + act * 19) >>> 0);
  const rumor = eligible[Math.floor(rng() * eligible.length)];
  const merchant = MERCHANT_ROTATION[(day - 1) % MERCHANT_ROTATION.length];

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    innId,
    day,
    act,
    rumor,
    wanderingMerchant: merchant,
    previewOnly: !settlementEligible,
    settlementEligible,
    receiptStructureValid: settlementEligible,
    // Never true here: only the host ledger can verify/apply a receipt.
    verified: false,
    applied: false,
    hostLedgerRequired: true,
    verificationStatus: settlementEligible ? 'PENDING_HOST_LEDGER' : 'UNVERIFIED_PREVIEW',
    restReceipt: receiptSnapshot,
    settlement: {
      status: settlementEligible ? 'PENDING_HOST_LEDGER' : 'PREVIEW_ONLY',
      previewOnly: !settlementEligible,
      eligible: settlementEligible,
      verified: false,
      applied: false,
      hostLedgerRequired: true,
      receiptId: settlementEligible ? receiptSnapshot.receiptId : null,
      day,
      innId,
    },
  });
}
