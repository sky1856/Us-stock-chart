// title_buff_binder_v1.js
// 《다크 솔트》 칭호 패시브 순수 바인더 (Draft 전용, 본편 배선 아님).
//
// 출처: PR #770 act1_rank_titles.js 칭호 8종 정본 표를 그대로 복사했다.
// 의존은 BLOCK_META.deps 메타로만 선언하며, 이 모듈은 어떤 모듈도 불러오지 않는다.
// 순수 투영이다: 실제 전투/상점/여관 스탯 적용은 호스트가 수행한다.
// 그래서 성공 결과에도 applied:false, verified:false 를 명시한다.
// 표시용 반올림도 호스트 몫이다. 여기서는 소수 값을 그대로 보존한다.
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
export const MODULE_VERSION = '1.0.0';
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
  if (equippedTitleId === null) return { equippedTitleId: null, entry: null };
  if (!isTitleIdShape(equippedTitleId)) return { error: 'invalid-input' };
  const entry = TITLE_BY_ID.get(equippedTitleId);
  if (entry === undefined) return { error: 'unknown-title' };
  if (!unlocked.has(equippedTitleId)) return { error: 'title-not-unlocked' };
  return { equippedTitleId, entry };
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
    return Object.freeze({
      ok: true,
      equippedTitleId: resolved.equippedTitleId,
      passive,
      applicable,
      targetStat,
      baseValue,
      multiplier,
      computedValue: baseValue * multiplier,
      applied: false,
      verified: false,
      source: SOURCE,
    });
  } catch {
    return fail('invalid-input');
  }
}
