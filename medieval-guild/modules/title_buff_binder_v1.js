// title_buff_binder_v1.js
// 《다크 솔트》 칭호 패시브 순수 바인더 (Draft 전용, 본편 배선 아님).
//
// 출처: PR #770 act1_rank_titles.js 칭호 8종 정본 표를 그대로 복사했다.
// 의존은 BLOCK_META.deps 메타로만 선언하며, 이 모듈은 어떤 모듈도 불러오지 않는다.
// 순수 투영이다: 실제 전투/상점/여관 스탯 적용은 호스트가 수행한다.
// 그래서 성공 결과에도 applied:false, verified:false 를 명시한다.
// 소수 투영(computedValue)은 그대로 보존하되, 호스트 원장에 넣기 전
// 정수 정산 규칙은 settleTitleCost / TITLE_COST_SETTLEMENT_RULE 로 확정한다:
//   비용(inn_cost/rumor_cost)은 ceil(올림) 정수 은화, canonical base>0 이면
//   최소 1은화, base 0 이면 0. 예: 여관 base 1 -> 투영 0.9 -> 정산 1
//   (1은화에서는 할인이 소멸한다. floor/반올림으로 0은화 무료가 되지 않는다).
//   base 10 -> 9, base 11 -> ceil(9.9)=10.
// 반복 계산/복리 방지: 정산 입력은 칭호 적용 전 canonical base 만 받으며
// (canonicalBaseStat === targetStat 필수), settlementId 영수증을 돌려준다.
// 같은 영수증으로 재진입하면 duplicate:true 로 같은 settledValue 를 돌려줄
// 뿐 다시 곱하지 않고, 다른 영수증/장착/해금/base 로 같은 id 를 재사용하면
// receipt-conflict 로 거부한다. 호스트는 영수증을 저장해 재진입 시 넘긴다.
//
// 데이터 표 #770 일치: 외부 파일이 이 모듈에 없으므로 자동 대조를 주장하지
// 않는다. 대신 표를 canonical JSON 스냅샷 + FNV-1a 해시 상수로 고정해,
// 표가 바뀌면 테스트가 깨져 #770 정본 재확인을 강제한다.
//
// 실패 사유(reason):
//   'invalid-input'            입력 형태/키/배열 구조가 규격 밖
//   'duplicate-unlocked-title' unlockedTitleIds 중복
//   'unknown-title'            정본 8종에 없는 칭호 id
//   'title-not-unlocked'       장착 칭호가 unlockedTitleIds 에 없음
//   'invalid-base-value'       baseValue 가 유한·0 이상·1e9 이하가 아님
//   'invalid-context'          context 형태 또는 enum 값이 규격 밖
//
// context enum:
//   targetKind: beast | humanoid | undead | demon | construct | spirit | other
//   weaponKind: heirloom | sword | axe | spear | mace | dagger | bow | staff | other

export const MODULE_ID = 'title_buff_binder_v1';
export const MODULE_VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze(['act1_rank_titles']),
});

// 정본: act1_rank_titles.js (PR #770). 전부 unit 'pct', 장착 1슬롯.
export const TITLE_PASSIVES = Object.freeze([
  Object.freeze({ id: 'dog_hunter', nameKo: '들개 사냥꾼', stat: 'damage_vs_beasts', value: 0.05, unit: 'pct' }),
  Object.freeze({ id: 'lantern_lighter', nameKo: '등불을 밝힌 자', stat: 'lantern_vision', value: 0.10, unit: 'pct' }),
  Object.freeze({ id: 'ash_inn_regular', nameKo: '잿빛 여관의 단골', stat: 'inn_cost', value: -0.10, unit: 'pct' }),
  Object.freeze({ id: 'in_fathers_name', nameKo: '아버지의 이름으로', stat: 'heirloom_attack', value: 0.03, unit: 'pct' }),
  Object.freeze({ id: 'wall_guardian', nameKo: '성벽의 수호자', stat: 'wall_durability', value: 0.05, unit: 'pct' }),
  Object.freeze({ id: 'dawn_knight', nameKo: '여명의 기사', stat: 'holy_damage', value: 0.05, unit: 'pct' }),
  Object.freeze({ id: 'campfire_friend', nameKo: '모닥불의 벗', stat: 'dog_treasure_range', value: 0.15, unit: 'pct' }),
  Object.freeze({ id: 'chain_breaker', nameKo: '사슬을 끊은 자', stat: 'all_damage', value: 0.02, unit: 'pct' }),
]);

// #770 표 고정 스냅샷/해시. 표를 고치면 이 해시가 어긋나 테스트가 실패한다.
// 해시 재계산은 #770 정본을 다시 확인한 뒤에만 허용한다(자동 일치 주장 아님).
export const TITLE_PASSIVES_SNAPSHOT = JSON.stringify(TITLE_PASSIVES);
export const TITLE_PASSIVES_SNAPSHOT_HASH = 'fnv1a32:d95db96b';
export const TITLE_TABLE_SOURCE = Object.freeze({
  module: 'act1_rank_titles',
  pr: 770,
  check: 'pinned-snapshot-hash',
  externalFileChecked: false,
});

function fnv1a32Hex(text) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function verifyTitleTableSnapshot() {
  const snapshot = JSON.stringify(TITLE_PASSIVES);
  const hash = `fnv1a32:${fnv1a32Hex(snapshot)}`;
  return Object.freeze({
    ok: true,
    hash,
    expectedHash: TITLE_PASSIVES_SNAPSHOT_HASH,
    snapshotMatches: snapshot === TITLE_PASSIVES_SNAPSHOT
      && hash === TITLE_PASSIVES_SNAPSHOT_HASH,
    entryCount: TITLE_PASSIVES.length,
    source: TITLE_TABLE_SOURCE,
    // 외부 #770 파일을 읽은 것이 아니므로 verified 는 계속 false 다.
    applied: false,
    verified: false,
  });
}

// 호스트 원장 전 정수 비용 정산 규칙(확정).
export const TITLE_COST_SETTLEMENT_RULE = Object.freeze({
  rounding: 'ceil',
  currencyUnit: 'silver',
  minimumCost: 1,
  zeroBaseCost: 0,
  targetStats: Object.freeze(['inn_cost', 'rumor_cost']),
  baseKind: 'canonical-pre-title',
  compounding: 'forbidden',
  idempotency: 'settlementId-receipt',
  example: Object.freeze({ canonicalBaseValue: 1, computedValue: 0.9, settledValue: 1 }),
});

const TITLE_BY_ID = new Map(TITLE_PASSIVES.map((entry) => [entry.id, entry]));
const SOURCE = 'act1_rank_titles';
const MAX_BASE_VALUE = 1e9;
const MAX_UNLOCKED = 64;
const MAX_ID_LENGTH = 64;
const TARGET_KINDS = new Set(['beast', 'humanoid', 'undead', 'demon', 'construct', 'spirit', 'other']);
const WEAPON_KINDS = new Set(['heirloom', 'sword', 'axe', 'spear', 'mace', 'dagger', 'bow', 'staff', 'other']);
const TARGET_STAT_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

function fail(reason) {
  return Object.freeze({ ok: false, reason });
}

function isDataDescriptor(descriptor) {
  return descriptor !== undefined
    && Object.prototype.hasOwnProperty.call(descriptor, 'value')
    && descriptor.enumerable === true;
}

// 입력 객체를 descriptor 스냅샷으로만 읽는다.
// accessor(getter/setter)는 실행하지 않고 거부하고, 추가 키/심볼 키도 거부한다.
// Proxy 트랩이 던지면 호출부 try/catch 가 fail-closed 로 바꾼다.
function snapshotObject(input, allowedKeys, requiredKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const snapshot = Object.create(null);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== 'string' || !allowedKeys.has(key)) return null;
    const descriptor = descriptors[key];
    if (!isDataDescriptor(descriptor)) return null;
    snapshot[key] = descriptor.value;
  }
  for (const key of requiredKeys) {
    if (!Object.prototype.hasOwnProperty.call(snapshot, key)) return null;
  }
  return snapshot;
}

// 배열도 descriptor 스냅샷으로만 읽는다. sparse(구멍), accessor 원소,
// 추가 키/심볼 키는 실행 없이 거부한다.
function snapshotArray(input, maxLength) {
  if (!Array.isArray(input)) return null;
  if (Object.getPrototypeOf(input) !== Array.prototype) return null;
  const descriptors = Object.getOwnPropertyDescriptors(input);
  const lengthDescriptor = descriptors.length;
  if (lengthDescriptor === undefined
    || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')) return null;
  const length = lengthDescriptor.value;
  if (!Number.isInteger(length) || length < 0 || length > maxLength) return null;
  const values = new Array(length);
  let seen = 0;
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    if (typeof key !== 'string') return null;
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= length || String(index) !== key) return null;
    const descriptor = descriptors[key];
    if (!isDataDescriptor(descriptor)) return null;
    values[index] = descriptor.value;
    seen += 1;
  }
  if (seen !== length) return null; // sparse 배열 거부
  return values;
}

function isTitleIdShape(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID_LENGTH;
}

// 장착/해금 검증을 공통으로 수행한다.
// 성공: { equippedTitleId, entry|null } / 실패: { error: reason }
function resolveEquipped(snapshot) {
  const unlockedRaw = snapshotArray(snapshot.unlockedTitleIds, MAX_UNLOCKED);
  if (unlockedRaw === null) return { error: 'invalid-input' };
  const unlocked = new Set();
  for (const id of unlockedRaw) {
    if (!isTitleIdShape(id)) return { error: 'invalid-input' };
    if (unlocked.has(id)) return { error: 'duplicate-unlocked-title' };
    if (!TITLE_BY_ID.has(id)) return { error: 'unknown-title' };
    unlocked.add(id);
  }
  const equippedTitleId = snapshot.equippedTitleId;
  const unlockedTitleIds = [...unlocked].sort();
  if (equippedTitleId === null) return { equippedTitleId: null, entry: null, unlockedTitleIds };
  if (!isTitleIdShape(equippedTitleId)) return { error: 'invalid-input' };
  const entry = TITLE_BY_ID.get(equippedTitleId);
  if (entry === undefined) return { error: 'unknown-title' };
  if (!unlocked.has(equippedTitleId)) return { error: 'title-not-unlocked' };
  return { equippedTitleId, entry, unlockedTitleIds };
}

// ceil 정산. 부동소수 오차(예: 90.00000000000001)로 1은화가 더 붙지 않게
// 상대 epsilon 을 빼고 올림한다. base>0 이면 최소 1, base 0 이면 0.
function settleCostValue(canonicalBaseValue, computedValue) {
  if (canonicalBaseValue === 0) return 0;
  const epsilon = 1e-9 * Math.max(1, Math.abs(computedValue));
  return Math.max(
    TITLE_COST_SETTLEMENT_RULE.minimumCost,
    Math.ceil(computedValue - epsilon),
  );
}

function passiveProjection(entry) {
  if (entry === null) return null;
  return Object.freeze({ stat: entry.stat, value: entry.value, unit: entry.unit });
}

const BIND_KEYS = new Set(['equippedTitleId', 'unlockedTitleIds']);

export function bindTitlePassive(input) {
  try {
    const snapshot = snapshotObject(input, BIND_KEYS, BIND_KEYS);
    if (snapshot === null) return fail('invalid-input');
    const resolved = resolveEquipped(snapshot);
    if (resolved.error !== undefined) return fail(resolved.error);
    const passive = passiveProjection(resolved.entry);
    return Object.freeze({
      ok: true,
      equippedTitleId: resolved.equippedTitleId,
      passive,
      multiplier: passive === null ? 1 : 1 + passive.value,
      applied: false,
      verified: false,
      source: SOURCE,
    });
  } catch {
    return fail('invalid-input');
  }
}

function snapshotContext(rawContext) {
  if (rawContext === undefined || rawContext === null) return Object.create(null);
  let snapshot;
  try {
    snapshot = snapshotObject(
      rawContext,
      new Set(['targetKind', 'weaponKind']),
      new Set(),
    );
  } catch {
    return null;
  }
  if (snapshot === null) return null;
  if (Object.prototype.hasOwnProperty.call(snapshot, 'targetKind')
    && !TARGET_KINDS.has(snapshot.targetKind)) return null;
  if (Object.prototype.hasOwnProperty.call(snapshot, 'weaponKind')
    && !WEAPON_KINDS.has(snapshot.weaponKind)) return null;
  return snapshot;
}

function isApplicable(stat, targetStat, context) {
  switch (stat) {
    case 'damage_vs_beasts':
      return targetStat === 'damage' && context.targetKind === 'beast';
    case 'lantern_vision':
      return targetStat === 'lantern_vision';
    case 'inn_cost':
      return targetStat === 'inn_cost' || targetStat === 'rumor_cost';
    case 'heirloom_attack':
      return targetStat === 'heirloom_attack'
        || (targetStat === 'attack' && context.weaponKind === 'heirloom');
    case 'wall_durability':
      return targetStat === 'wall_durability';
    case 'holy_damage':
      return targetStat === 'holy_damage';
    case 'dog_treasure_range':
      return targetStat === 'dog_treasure_range';
    case 'all_damage':
      return targetStat === 'damage' || targetStat === 'holy_damage';
    default:
      return false;
  }
}

const APPLY_KEYS = new Set(['equippedTitleId', 'unlockedTitleIds', 'targetStat', 'baseValue', 'context']);
const APPLY_REQUIRED = new Set(['equippedTitleId', 'unlockedTitleIds', 'targetStat', 'baseValue']);

export function applyTitlePassive(input) {
  try {
    const snapshot = snapshotObject(input, APPLY_KEYS, APPLY_REQUIRED);
    if (snapshot === null) return fail('invalid-input');
    const resolved = resolveEquipped(snapshot);
    if (resolved.error !== undefined) return fail(resolved.error);
    const targetStat = snapshot.targetStat;
    if (typeof targetStat !== 'string' || !TARGET_STAT_PATTERN.test(targetStat)) {
      return fail('invalid-input');
    }
    const baseValue = snapshot.baseValue;
    if (typeof baseValue !== 'number'
      || !Number.isFinite(baseValue)
      || baseValue < 0
      || baseValue > MAX_BASE_VALUE) {
      return fail('invalid-base-value');
    }
    const context = snapshotContext(snapshot.context);
    if (context === null) return fail('invalid-context');
    const passive = passiveProjection(resolved.entry);
    const applicable = passive !== null && isApplicable(passive.stat, targetStat, context);
    const multiplier = applicable ? 1 + passive.value : 1;
    const computedValue = baseValue * multiplier;
    // 비용 스탯이면 원장 정산 미리보기를 함께 준다(투영값 자체는 보존).
    const costSettlement = TITLE_COST_SETTLEMENT_RULE.targetStats.includes(targetStat)
      ? Object.freeze({
        rounding: TITLE_COST_SETTLEMENT_RULE.rounding,
        minimumCost: TITLE_COST_SETTLEMENT_RULE.minimumCost,
        settledValue: settleCostValue(baseValue, computedValue),
      })
      : null;
    return Object.freeze({
      ok: true,
      equippedTitleId: resolved.equippedTitleId,
      passive,
      applicable,
      targetStat,
      baseValue,
      multiplier,
      computedValue,
      costSettlement,
      applied: false,
      verified: false,
      source: SOURCE,
    });
  } catch {
    return fail('invalid-input');
  }
}

// --- 정수 비용 정산 + 영수증(멱등/복리 방지) ---------------------------------
// 입력:
//   equippedTitleId, unlockedTitleIds  bind 와 동일 검증
//   targetStat                         'inn_cost' | 'rumor_cost' 만
//   canonicalBaseStat                  targetStat 과 동일해야 함(canonical 연결)
//   canonicalBaseValue                 칭호 적용 전 정수 은화 base (0..1e9)
//   settlementId                       호스트 멱등 키 [A-Za-z0-9:_-]{1,128}
//   priorReceipt (선택)                저장해 둔 이전 영수증. 있으면 재계산하지
//                                      않고 동일 건인지 대조만 한다.
// 실패 reason 추가: 'settlement-target-not-cost',
//   'canonical-base-stat-mismatch', 'invalid-canonical-base-value',
//   'invalid-settlement-id', 'receipt-conflict', 'already-settled'
const SETTLE_KEYS = new Set([
  'equippedTitleId', 'unlockedTitleIds', 'targetStat',
  'canonicalBaseStat', 'canonicalBaseValue', 'settlementId', 'priorReceipt',
]);
const SETTLE_REQUIRED = new Set([
  'equippedTitleId', 'unlockedTitleIds', 'targetStat',
  'canonicalBaseStat', 'canonicalBaseValue', 'settlementId',
]);
const RECEIPT_KEYS = new Set([
  'settlementId', 'equippedTitleId', 'unlockedTitleIds', 'targetStat',
  'canonicalBaseStat', 'canonicalBaseValue', 'multiplier', 'computedValue',
  'settledValue', 'rounding', 'minimumCost', 'source',
]);
const SETTLEMENT_ID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;

export function settleTitleCost(input) {
  try {
    const snapshot = snapshotObject(input, SETTLE_KEYS, SETTLE_REQUIRED);
    if (snapshot === null) return fail('invalid-input');
    const resolved = resolveEquipped(snapshot);
    if (resolved.error !== undefined) return fail(resolved.error);
    const targetStat = snapshot.targetStat;
    if (!TITLE_COST_SETTLEMENT_RULE.targetStats.includes(targetStat)) {
      return fail('settlement-target-not-cost');
    }
    if (snapshot.canonicalBaseStat !== targetStat) {
      return fail('canonical-base-stat-mismatch');
    }
    const canonicalBaseValue = snapshot.canonicalBaseValue;
    if (!Number.isInteger(canonicalBaseValue)
      || canonicalBaseValue < 0
      || canonicalBaseValue > MAX_BASE_VALUE) {
      return fail('invalid-canonical-base-value');
    }
    const settlementId = snapshot.settlementId;
    if (typeof settlementId !== 'string' || !SETTLEMENT_ID_PATTERN.test(settlementId)) {
      return fail('invalid-settlement-id');
    }
    const passive = passiveProjection(resolved.entry);
    const applicable = passive !== null && isApplicable(passive.stat, targetStat, {});
    const multiplier = applicable ? 1 + passive.value : 1;
    const computedValue = canonicalBaseValue * multiplier;
    const settledValue = settleCostValue(canonicalBaseValue, computedValue);
    const receipt = Object.freeze({
      settlementId,
      equippedTitleId: resolved.equippedTitleId,
      unlockedTitleIds: Object.freeze([...resolved.unlockedTitleIds]),
      targetStat,
      canonicalBaseStat: targetStat,
      canonicalBaseValue,
      multiplier,
      computedValue,
      settledValue,
      rounding: TITLE_COST_SETTLEMENT_RULE.rounding,
      minimumCost: TITLE_COST_SETTLEMENT_RULE.minimumCost,
      source: SOURCE,
    });

    let duplicate = false;
    if (Object.prototype.hasOwnProperty.call(snapshot, 'priorReceipt')) {
      const prior = snapshotObject(snapshot.priorReceipt, RECEIPT_KEYS, RECEIPT_KEYS);
      if (prior === null) return fail('receipt-conflict');
      const priorUnlocked = snapshotArray(prior.unlockedTitleIds, MAX_UNLOCKED);
      if (priorUnlocked === null) return fail('receipt-conflict');
      if (prior.settlementId !== settlementId) return fail('already-settled');
      const sameUnlocked = priorUnlocked.length === resolved.unlockedTitleIds.length
        && [...priorUnlocked].sort().every((id, i) => id === resolved.unlockedTitleIds[i]);
      // 같은 id 인데 장착/해금/canonical base/정산값이 다르면 복리·변조로 본다.
      // settledValue 를 영수증에서 그대로 믿지 않고 재계산값과 대조한다.
      if (!sameUnlocked
        || prior.equippedTitleId !== resolved.equippedTitleId
        || prior.targetStat !== targetStat
        || prior.canonicalBaseStat !== targetStat
        || prior.canonicalBaseValue !== canonicalBaseValue
        || prior.multiplier !== multiplier
        || prior.computedValue !== computedValue
        || prior.settledValue !== settledValue
        || prior.rounding !== TITLE_COST_SETTLEMENT_RULE.rounding
        || prior.minimumCost !== TITLE_COST_SETTLEMENT_RULE.minimumCost
        || prior.source !== SOURCE) {
        return fail('receipt-conflict');
      }
      duplicate = true; // 재진입: 같은 값 반환, 다시 곱하지 않음
    }

    return Object.freeze({
      ok: true,
      equippedTitleId: resolved.equippedTitleId,
      unlockedTitleIds: receipt.unlockedTitleIds,
      passive,
      applicable,
      targetStat,
      canonicalBaseStat: targetStat,
      canonicalBaseValue,
      multiplier,
      computedValue,
      settledValue,
      discountValue: canonicalBaseValue - settledValue,
      rounding: TITLE_COST_SETTLEMENT_RULE.rounding,
      minimumCost: TITLE_COST_SETTLEMENT_RULE.minimumCost,
      duplicate,
      compoundingPrevented: true,
      receipt,
      applied: false,
      verified: false,
      source: SOURCE,
    });
  } catch {
    return fail('invalid-input');
  }
}
