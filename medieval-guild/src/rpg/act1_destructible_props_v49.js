// act1_destructible_props_v49.js — 1막 파괴 가능 오브젝트(기둥·나무상자·항아리·통)
// 순수 ES module. DOM/Math.random 없음. 난수는 호출자가 rng로 주입한다.
// 본편 통합·실제 파괴/지급·실기기 동작은 이 모듈 범위 밖(미검증).

export const RECEIPT_SYSTEM = 'act1_destructible_props_v49';
export const LEDGER_LIMIT = 1000;

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module_qa_only',
  integration: 'not_verified',
  realDevice: 'not_verified',
});

// 숫자 가설(밸런스 확정 아님): 종류별 6개씩 총 24개 배치 기준 기대값.
export const NUMERIC_HYPOTHESIS = Object.freeze({
  kindCount: 4,
  zoneCount: 4,
  placementCount: 24,
  placementsPerKind: 6,
  expectedGoldTotal: 579, // 6*(40+19+15+22.5)
  expectedPotionTotal: 4.08, // 6*(0.10+0.18+0.25+0.15)
  note: 'hypothesis_not_balance_verified',
});

// 보상과 영수증은 하나의 저장 단위로 함께 써야 하며, 실패 시 둘 다 쓰지 않는다.
export const ATOMIC_SAVE_SPEC = Object.freeze({
  mode: 'single_transaction',
  writeRewardAndReceiptTogether: true,
  onFailure: 'write_neither',
  receiptKeyIsIdempotencyKey: true,
});

function deepFreeze(v) {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

export const PROP_KINDS = deepFreeze([
  { id: 'pillar', nameKo: '기둥', hp: 80, shardsDesktop: 24, shardsMobile: 12 },
  { id: 'crate', nameKo: '나무상자', hp: 30, shardsDesktop: 16, shardsMobile: 8 },
  { id: 'jar', nameKo: '항아리', hp: 15, shardsDesktop: 20, shardsMobile: 10 },
  { id: 'barrel', nameKo: '통', hp: 40, shardsDesktop: 18, shardsMobile: 9 },
]);

export const PROP_ZONES = deepFreeze([
  { id: 'ashen_gate', nameKo: '잿빛 관문' },
  { id: 'salt_cellar', nameKo: '소금 저장고' },
  { id: 'broken_chapel', nameKo: '무너진 예배당' },
  { id: 'flooded_vault', nameKo: '침수 금고' },
]);

// potionChance + noPotionChance = 1 을 항상 만족해야 한다(검증 대상).
export const DROP_TABLES = deepFreeze([
  { kindId: 'pillar', goldMin: 20, goldMax: 60, potionChance: 0.10, noPotionChance: 0.90 },
  { kindId: 'crate', goldMin: 8, goldMax: 30, potionChance: 0.18, noPotionChance: 0.82 },
  { kindId: 'jar', goldMin: 5, goldMax: 25, potionChance: 0.25, noPotionChance: 0.75 },
  { kindId: 'barrel', goldMin: 10, goldMax: 35, potionChance: 0.15, noPotionChance: 0.85 },
]);

const P = (id, zoneId, kindId, x, z) => ({ id, zoneId, kindId, x, z });
export const PROP_PLACEMENTS = deepFreeze([
  P('gate_pillar_01', 'ashen_gate', 'pillar', -6, 2),
  P('gate_pillar_02', 'ashen_gate', 'pillar', 6, 2),
  P('gate_crate_01', 'ashen_gate', 'crate', -4, 6),
  P('gate_jar_01', 'ashen_gate', 'jar', 4, 6),
  P('gate_barrel_01', 'ashen_gate', 'barrel', -8, 9),
  P('gate_crate_02', 'ashen_gate', 'crate', 8, 9),
  P('cellar_barrel_01', 'salt_cellar', 'barrel', -5, -3),
  P('cellar_barrel_02', 'salt_cellar', 'barrel', 5, -3),
  P('cellar_crate_01', 'salt_cellar', 'crate', 0, -6),
  P('cellar_jar_01', 'salt_cellar', 'jar', -7, -8),
  P('cellar_jar_02', 'salt_cellar', 'jar', 7, -8),
  P('cellar_pillar_01', 'salt_cellar', 'pillar', 0, -11),
  P('chapel_pillar_01', 'broken_chapel', 'pillar', -6, 14),
  P('chapel_pillar_02', 'broken_chapel', 'pillar', 6, 14),
  P('chapel_jar_01', 'broken_chapel', 'jar', -3, 18),
  P('chapel_crate_01', 'broken_chapel', 'crate', 3, 18),
  P('chapel_barrel_01', 'broken_chapel', 'barrel', -9, 20),
  P('chapel_jar_02', 'broken_chapel', 'jar', 9, 20),
  P('vault_crate_01', 'flooded_vault', 'crate', -5, -16),
  P('vault_crate_02', 'flooded_vault', 'crate', 5, -16),
  P('vault_barrel_01', 'flooded_vault', 'barrel', 0, -19),
  P('vault_jar_01', 'flooded_vault', 'jar', -8, -22),
  P('vault_pillar_01', 'flooded_vault', 'pillar', 8, -22),
  P('vault_barrel_02', 'flooded_vault', 'barrel', 0, -25),
]);

// ---- descriptor 스냅샷(fail-closed): getter를 실행하지 않고 데이터 디스크립터만 읽는다 ----
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const KO_RE = /^[가-힣]+(?: [가-힣]+)*$/;

function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// 허용 키만, 전부 enumerable 데이터 디스크립터일 때만 스냅샷. accessor/심볼/금지 키는 거부.
function snapshotObject(v, allowedKeys) {
  if (!isPlainObject(v)) return null;
  if (Object.getOwnPropertySymbols(v).length > 0) return null;
  const descs = Object.getOwnPropertyDescriptors(v);
  const out = {};
  for (const key of Object.keys(descs)) {
    if (FORBIDDEN_KEYS.has(key) || !allowedKeys.includes(key)) return null;
    const d = descs[key];
    if (!('value' in d) || d.enumerable !== true) return null;
    out[key] = d.value;
  }
  return out;
}

// sparse/추가 프로퍼티/거대 길이를 거부하는 배열 스냅샷.
function snapshotArray(v, maxLength) {
  if (!Array.isArray(v)) return null;
  if (Object.getOwnPropertySymbols(v).length > 0) return null;
  const descs = Object.getOwnPropertyDescriptors(v);
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLength) return null;
  const keys = Object.keys(descs);
  if (keys.length !== len + 1) return null; // length + 인덱스 전부 존재해야 함(sparse/추가 거부)
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    const d = descs[String(i)];
    if (!d || !('value' in d) || d.enumerable !== true) return null;
    out[i] = d.value;
  }
  return out;
}

function isBoundedInt(v, min, max) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
}
function isProb(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}
function isValidId(v) {
  return typeof v === 'string' && ID_RE.test(v) && !FORBIDDEN_KEYS.has(v);
}
function isKoreanName(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 32 && KO_RE.test(v);
}

// 외부에서 위조된 카탈로그도 같은 규칙으로 검사한다.
export function validateCatalog(kinds, zones, dropTables, placements) {
  const errors = [];
  const ks = snapshotArray(kinds, 64);
  const zs = snapshotArray(zones, 64);
  const ds = snapshotArray(dropTables, 64);
  const ps = snapshotArray(placements, 4096);
  if (!ks || !zs || !ds || !ps) return { ok: false, errors: ['invalid_array_shape'] };
  if (ks.length === 0 || zs.length === 0 || ps.length === 0) errors.push('empty_catalog');

  const kindIds = new Set();
  for (const raw of ks) {
    const k = snapshotObject(raw, ['id', 'nameKo', 'hp', 'shardsDesktop', 'shardsMobile']);
    if (!k || Object.keys(k).length !== 5) { errors.push('invalid_kind'); continue; }
    if (!isValidId(k.id) || kindIds.has(k.id)) errors.push('invalid_or_duplicate_kind_id');
    kindIds.add(k.id);
    if (!isKoreanName(k.nameKo)) errors.push('invalid_kind_name');
    if (!isBoundedInt(k.hp, 1, 100000)) errors.push('invalid_hp');
    if (!isBoundedInt(k.shardsDesktop, 0, 10000) || !isBoundedInt(k.shardsMobile, 0, 10000)) {
      errors.push('invalid_shards');
    } else if (k.shardsMobile > k.shardsDesktop) errors.push('mobile_shards_exceed_desktop');
  }

  const zoneIds = new Set();
  for (const raw of zs) {
    const z = snapshotObject(raw, ['id', 'nameKo']);
    if (!z || Object.keys(z).length !== 2) { errors.push('invalid_zone'); continue; }
    if (!isValidId(z.id) || zoneIds.has(z.id)) errors.push('invalid_or_duplicate_zone_id');
    zoneIds.add(z.id);
    if (!isKoreanName(z.nameKo)) errors.push('invalid_zone_name');
  }

  const dropKinds = new Set();
  for (const raw of ds) {
    const d = snapshotObject(raw, ['kindId', 'goldMin', 'goldMax', 'potionChance', 'noPotionChance']);
    if (!d || Object.keys(d).length !== 5) { errors.push('invalid_drop_table'); continue; }
    if (!isValidId(d.kindId) || !kindIds.has(d.kindId) || dropKinds.has(d.kindId)) {
      errors.push('invalid_or_duplicate_drop_kind');
    }
    dropKinds.add(d.kindId);
    if (!isBoundedInt(d.goldMin, 0, 1000000) || !isBoundedInt(d.goldMax, 0, 1000000) || d.goldMin > d.goldMax) {
      errors.push('invalid_gold_range');
    }
    if (!isProb(d.potionChance) || !isProb(d.noPotionChance) ||
        Math.abs(d.potionChance + d.noPotionChance - 1) > 1e-9) {
      errors.push('invalid_probability_sum');
    }
  }
  for (const id of kindIds) if (!dropKinds.has(id)) errors.push('missing_drop_table');

  const instIds = new Set();
  const coords = new Set();
  for (const raw of ps) {
    const p = snapshotObject(raw, ['id', 'zoneId', 'kindId', 'x', 'z']);
    if (!p || Object.keys(p).length !== 5) { errors.push('invalid_placement'); continue; }
    if (!isValidId(p.id) || instIds.has(p.id)) errors.push('invalid_or_duplicate_instance_id');
    instIds.add(p.id);
    if (!zoneIds.has(p.zoneId)) errors.push('unknown_zone');
    if (!kindIds.has(p.kindId)) errors.push('unknown_kind');
    if (!isBoundedInt(p.x, -1000, 1000) || !isBoundedInt(p.z, -1000, 1000)) {
      errors.push('invalid_coordinate');
    } else {
      const key = `${p.zoneId}:${p.x}:${p.z}`;
      if (coords.has(key)) errors.push('duplicate_coordinate');
      coords.add(key);
    }
  }
  return { ok: errors.length === 0, errors };
}

// 영수증 키는 인스턴스에 고정된다(runId를 포함하지 않아 새 runId로 우회 불가).
export function receiptKeyFor(instanceId) {
  if (!isValidId(instanceId)) return null;
  return `${RECEIPT_SYSTEM}:${instanceId}`;
}

const PLACEMENT_BY_ID = new Map(PROP_PLACEMENTS.map((p) => [p.id, p]));
const KIND_BY_ID = new Map(PROP_KINDS.map((k) => [k.id, k]));
const DROP_BY_KIND = new Map(DROP_TABLES.map((d) => [d.kindId, d]));

function rejected(reason) {
  return Object.freeze({
    ok: false, status: 'rejected', reason,
    reward: Object.freeze({ gold: 0, potions: 0 }),
    receipt: null, receiptKey: null,
  });
}

// rng: 함수 또는 {next()} . accessor getter는 실행하지 않고 거부한다.
function resolveRng(rng) {
  if (typeof rng === 'function') return rng;
  if (!rng || typeof rng !== 'object' || Array.isArray(rng)) return null;
  const d = Object.getOwnPropertyDescriptor(rng, 'next');
  if (!d || !('value' in d) || typeof d.value !== 'function') return null;
  const next = d.value;
  return () => next.call(rng);
}

function drawUnit(fn) {
  let v;
  try { v = fn(); } catch { return null; }
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v >= 1) return null;
  return v;
}

// 장부 검사: 타 시스템 영수증은 무시, 우리 시스템 영수증은 엄격 검증.
function scanLedger(ledger, targetKey) {
  const entries = snapshotArray(ledger, LEDGER_LIMIT + 1000);
  if (!entries) return { error: 'invalid_ledger' };
  let alreadyBroken = false;
  const seenKeys = new Set();
  for (const raw of entries) {
    if (!isPlainObject(raw) || Object.getOwnPropertySymbols(raw).length > 0) {
      return { error: 'invalid_ledger_entry' };
    }
    const descs = Object.getOwnPropertyDescriptors(raw);
    const sysDesc = descs.system;
    if (!sysDesc || !('value' in sysDesc) || typeof sysDesc.value !== 'string') {
      return { error: 'invalid_ledger_entry' };
    }
    if (sysDesc.value !== RECEIPT_SYSTEM) continue; // 타 시스템: 나머지 필드 미실행·무시
    const e = snapshotObject(raw, ['system', 'receiptKey', 'instanceId', 'gold', 'potions']);
    if (!e || Object.keys(e).length !== 5) return { error: 'invalid_receipt' };
    if (!isValidId(e.instanceId) || !PLACEMENT_BY_ID.has(e.instanceId)) return { error: 'invalid_receipt' };
    if (e.receiptKey !== receiptKeyFor(e.instanceId)) return { error: 'invalid_receipt_key' };
    if (!isBoundedInt(e.gold, 0, 1000000) || !isBoundedInt(e.potions, 0, 100)) {
      return { error: 'invalid_receipt_reward' };
    }
    if (seenKeys.has(e.receiptKey)) return { error: 'duplicate_receipt_in_ledger' };
    seenKeys.add(e.receiptKey);
    if (e.receiptKey === targetKey) alreadyBroken = true;
  }
  return { alreadyBroken, count: entries.length };
}

// 파괴 계획. 입력: {instanceId, runId?, ledger, rng}
// 외부 receiptId/receiptKey 주입 등 허용 외 필드는 거부한다.
export function planBreak(input) {
  const snap = snapshotObject(input, ['instanceId', 'runId', 'ledger', 'rng']);
  if (!snap || !('instanceId' in snap) || !('ledger' in snap) || !('rng' in snap)) {
    return rejected('invalid_input');
  }
  if ('runId' in snap && snap.runId !== undefined &&
      !(typeof snap.runId === 'string' && snap.runId.length >= 1 && snap.runId.length <= 128)) {
    return rejected('invalid_run_id');
  }
  if (!isValidId(snap.instanceId)) return rejected('invalid_instance_id');
  const placement = PLACEMENT_BY_ID.get(snap.instanceId);
  if (!placement) return rejected('unknown_instance');
  const receiptKey = receiptKeyFor(snap.instanceId);

  const scan = scanLedger(snap.ledger, receiptKey);
  if (scan.error) return rejected(scan.error);
  if (scan.alreadyBroken) {
    return Object.freeze({
      ok: true, status: 'already_broken', instanceId: snap.instanceId,
      kindId: placement.kindId, zoneId: placement.zoneId, receiptKey,
      reward: Object.freeze({ gold: 0, potions: 0 }), receipt: null,
    });
  }
  // 상한 선검사: rng를 소비하거나 보상을 만들기 전에 차단한다.
  if (scan.count >= LEDGER_LIMIT) return rejected('ledger_full');

  const fn = resolveRng(snap.rng);
  if (!fn) return rejected('invalid_rng');
  const drop = DROP_BY_KIND.get(placement.kindId);
  const goldRoll = drawUnit(fn);
  if (goldRoll === null) return rejected('invalid_rng_value'); // 대체 지급 없음
  const potionRoll = drawUnit(fn);
  if (potionRoll === null) return rejected('invalid_rng_value');

  const gold = drop.goldMin + Math.floor(goldRoll * (drop.goldMax - drop.goldMin + 1));
  const potions = potionRoll < drop.potionChance ? 1 : 0;
  const kind = KIND_BY_ID.get(placement.kindId);
  const reward = Object.freeze({ gold, potions });
  const receipt = Object.freeze({
    system: RECEIPT_SYSTEM, receiptKey, instanceId: snap.instanceId, gold, potions,
  });
  return Object.freeze({
    ok: true, status: 'planned', instanceId: snap.instanceId,
    kindId: placement.kindId, zoneId: placement.zoneId,
    nameKo: kind.nameKo, hp: kind.hp,
    shardsDesktop: kind.shardsDesktop, shardsMobile: kind.shardsMobile,
    receiptKey, reward, receipt,
    // 호출자는 이 단위를 한 트랜잭션으로 저장해야 한다(부분 저장 금지).
    atomicSaveUnit: Object.freeze({ receipt, reward, spec: ATOMIC_SAVE_SPEC }),
  });
}
