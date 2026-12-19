// 《다크 솔트》 — 세이브 마이그레이터 + 무결성 복구 순수 모듈 (MUSE, BB2)
// 규칙: DOM 접근 없음, 전역 난수 금지(결정적 복구만), 입력 원본 불변.
// 원칙:
//  1) 원본은 절대 수정하지 않는다. 깊은 복제본으로 새 후보(candidate)를 만들고,
//     후보가 validateSaveIntegrity를 통과할 때만 ok:true로 반환한다.
//  2) 데이터 무손실 우선: 깨진/소유불명 아이템은 삭제하지 않고 unknownOwnership에
//     별도 보관한다. 참조만 깨진 경우(실체 없는 uid)만 참조를 제거한다.
//  3) 한 아이템은 정확히 한 곳에만 존재한다: equipped > inventory > warehouse
//     우선순위로 장착/창고/가방 참조를 대조(reconcile)한다. 가방 실체를 가리키는
//     장착 참조처럼 더 강한 참조는 실체를 그 위치로 승격해 참조를 보존한다.
//  4) 같은 UID의 동일 내용 사본(예: 가방+창고)은 출처를 구분할 수 없으므로
//     새 UID를 줘 둘 다 사용 가능하게 만들지 않는다. 우선순위 높은 한 개만
//     사용 가능하게 두고 나머지는 unknownOwnership에 격리한다. 내용이 다른
//     UID 충돌은 서로 다른 아이템으로 보고 개명해 둘 다 보존한다.
//  5) 재마이그레이션 멱등: migrate(migrate(x).save).save === migrate(x).save (깊은 동등).
//
// 버전별 입력 형태(혼합/별칭 형태도 방어적으로 수용):
//  본편: {v:1, phase:'town'|{...중첩 저장...}, silver:소수, hero:{lv,...},
//         bag:[{uid,itemId,lv,...}], warehouse:[...], equipped:{slot:uid},
//         claimedRewardIds:[...]} — phase 문자열/중첩 루트, 은화 소수 잔액,
//         보상 기록, 장착/창고 참조를 보존해 정규형 후보로 검증한다.
//  v1: 평면 {version:1, gold, level, items:[{id,qty}]}            — items는 가방 취급
//  v2: {player:{level,xp}, gold, inventory:[아이템객체], equipped:{slot:아이템객체}}
//  v3: + warehouse:[아이템객체] (창고 도입)
//  v4: uid 도입 — items:[{uid,id}] 레지스트리 + inventory/warehouse/equipped는 uid 참조
//  v5: currencies:{gold,salt,gems}, unknownOwnership 도입
//  v6: 현재 정규형(아래 emptySave 참조). itemId 정규화, meta.migratedFrom 보존.

export const SAVE_VERSION_MIN = 1;
export const SAVE_VERSION_CURRENT = 6;
export const SUPPORTED_SAVE_VERSIONS = Object.freeze([1, 2, 3, 4, 5, 6]);
// 본편 로더의 저장 버전 필드는 version이 아니라 v:1이다.
export const MAIN_SAVE_VERSION = 1;

// 위치 우선순위: 숫자가 작을수록 강하다. 같은 uid가 여러 곳에 있으면 강한 쪽이 이긴다.
const LOCATION_PRIORITY = Object.freeze({ equipped: 0, inventory: 1, warehouse: 2, unknown: 3 });

// 음수가 될 수 없는 상태 필드(어디에 있든 클램프). 스탯 보너스 등 음수 허용 필드는 제외.
const NON_NEGATIVE_KEYS = new Set([
  'gold', 'silver', 'salt', 'gems', 'coins', 'level', 'lv', 'xp', 'exp', 'qty', 'quantity',
  'count', 'hp', 'maxHp', 'day', 'turn', 'playTime', 'playTimeSec',
]);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const INVENTORY_ALIASES = ['inventory', 'bag', 'backpack', 'bagItems', 'inventoryItems'];
const WAREHOUSE_ALIASES = ['warehouse', 'storage', 'vault', 'stash', 'storedItems', 'warehouseItems'];
const EQUIPPED_ALIASES = ['equipped', 'equipment', 'gear'];
const UNKNOWN_ALIASES = ['unknownOwnership', 'orphanedItems', 'orphans', 'quarantine', 'unclaimed'];
// 장비 인스턴스 레지스트리: 위치는 equipped/warehouse/inventory 참조가 정한다.
const REGISTRY_ALIASES = [
  'items', 'instances', 'gearInstances', 'equipmentInstances', 'ownedItems', 'ownedGear',
];
const PLAYER_ALIASES = ['player', 'hero', 'character'];
// phase/state 등 중첩 루트 후보와, 그 안에서 저장 본체로 볼 핵심 키.
const NESTED_ROOT_KEYS = ['phase', 'state', 'data', 'gameState', 'game', 'save'];
const CORE_SAVE_KEYS = [
  ...PLAYER_ALIASES, ...INVENTORY_ALIASES, ...WAREHOUSE_ALIASES, ...EQUIPPED_ALIASES,
  ...REGISTRY_ALIASES, 'currencies', 'silver', 'gold', 'claimedRewardIds', 'claimedEventIds',
];
// 보상 수령 기록: 후보에 그대로 보존하고 중복 기록만 제거한다(재지급 방지 근거).
const CLAIMED_REWARD_KEYS = [
  'claimedRewardIds', 'claimedEventIds', 'claimedRewards', 'rewardsClaimed',
  'processedRewardIds', 'rewardLedger',
];
const LOCATION_HINTS = {
  inventory: 'inventory', bag: 'inventory', backpack: 'inventory',
  warehouse: 'warehouse', storage: 'warehouse', vault: 'warehouse',
  equipped: 'equipped', equipment: 'equipped', gear: 'equipped',
  unknown: 'unknown', unknownOwnership: 'unknown',
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// 숫자 강제 변환: 유한 숫자 또는 숫자 문자열만 인정. 그 외 null.
function toFiniteNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function repair(report, code, path, detail) {
  report.repairs.push(detail === undefined ? { code, path } : { code, path, detail });
}

// 은화 잔액은 소수 그대로 보존한다(287.2089609를 버림/반올림/0으로 만들지 않음).
// 숫자 또는 십진 문자열만 인정하고, 문자열은 표기까지 그대로 둔다.
const DECIMAL_TEXT = /^-?\d+(\.\d+)?$/;
function parseSilverValue(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && DECIMAL_TEXT.test(v.trim())) return v.trim();
  return null;
}
const isValidSilver = (v) => {
  const parsed = parseSilverValue(v);
  return parsed !== null && Number(parsed) >= 0;
};

// 동일 사본 판정용 안정 키: 키 순서와 무관하게, 식별/위치 메타를 뺀 내용만 비교.
const COPY_IDENTITY_EXCLUDED = new Set([
  'uid', 'recoveryReason', 'slot', 'location', 'storedIn', 'owner',
]);
function stableContentKey(value, isItemRoot = false) {
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableContentKey(v)).join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value)
      .filter((k) => !(isItemRoot && COPY_IDENTITY_EXCLUDED.has(k)))
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableContentKey(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

// 깊은 복제 + 위생 처리: 비유한 숫자→null, -0→0, 위험 키 제거, 순환→null,
// 함수/심볼/undefined/bigint 제거(배열에선 null). 원본과 참조를 공유하지 않는다.
function sanitizeClone(value, path, report, seen) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      // null로 바꿔 '값 없음'으로 취급한다: 알려진 필드는 기본값으로 복구되고
      // (예: hp NaN -> maxHp), 모르는 필드는 null로 남는다.
      repair(report, 'numeric_sanitized', path, String(value));
      return null;
    }
    return value === 0 ? 0 : value; // -0 정규화
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    if (seen.has(value)) { repair(report, 'cycle_broken', path); return null; }
    seen.add(value);
    const out = value.map((v, i) => {
      const c = sanitizeClone(v, `${path}[${i}]`, report, seen);
      return c === undefined ? null : c;
    });
    seen.delete(value);
    return out;
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) { repair(report, 'cycle_broken', path); return null; }
    seen.add(value);
    const out = {};
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) {
        repair(report, 'dangerous_key_dropped', path ? `${path}.${key}` : key);
        continue;
      }
      const c = sanitizeClone(value[key], path ? `${path}.${key}` : key, report, seen);
      if (c === undefined) continue;
      if (typeof c === 'number' && c < 0 && NON_NEGATIVE_KEYS.has(key)) {
        repair(report, 'negative_clamped', path ? `${path}.${key}` : key, c);
        out[key] = 0;
      } else {
        out[key] = c;
      }
    }
    seen.delete(value);
    return out;
  }
  return undefined; // function / symbol / bigint / undefined
}

// 버전 판정: version > schemaVersion > saveVersion > v(본편 로더 v:1).
// 누락/무효는 레거시 v1로 간주. 미래 버전(>6)은 데이터 손실 방지를 위해
// 마이그레이션을 거부한다(ok:false).
export function detectSaveVersion(save) {
  if (!isPlainObject(save)) return null;
  for (const key of ['version', 'schemaVersion', 'saveVersion', 'v']) {
    if (has(save, key)) {
      const n = toFiniteNumber(save[key]);
      if (n !== null && Number.isInteger(n)) return n;
      return null; // 존재하지만 깨진 버전
    }
  }
  return null; // 버전 필드 없음
}

// 본편 저장 형태인지: v:1이거나 phase(문자열/중첩 객체)를 가진 형태.
export function isMainGameSave(save) {
  if (!isPlainObject(save)) return false;
  return toFiniteNumber(save.v) === MAIN_SAVE_VERSION || has(save, 'phase');
}

export function emptySave() {
  return {
    version: SAVE_VERSION_CURRENT,
    schemaVersion: SAVE_VERSION_CURRENT,
    player: { name: '', level: 1, xp: 0, hp: 100, maxHp: 100 },
    currencies: { gold: 0, salt: 0, gems: 0 },
    items: [],
    inventory: [],
    warehouse: [],
    equipped: {},
    unknownOwnership: [],
    meta: { migratedFrom: SAVE_VERSION_CURRENT },
  };
}

// ---------- 아이템 수집 ----------

// 참조 전용 객체인지: {uid} 또는 {uid, slot}만 있는 객체는 실체가 아니라 참조다.
function isRefObject(v) {
  if (!isPlainObject(v) || !has(v, 'uid')) return false;
  return Object.keys(v).every((k) => k === 'uid' || k === 'slot');
}

function normalizeUid(raw) {
  if (typeof raw === 'string' && raw.trim() !== '') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  return null;
}

// 컨테이너(배열 또는 uid→값 맵)를 [{value, slotHint}] 목록으로 펼친다.
function flattenContainer(container, isEquipped) {
  const out = [];
  if (Array.isArray(container)) {
    for (const entry of container) {
      if (entry === null || entry === undefined) continue;
      const slotHint = isEquipped && isPlainObject(entry) && typeof entry.slot === 'string'
        ? entry.slot : null;
      out.push({ value: entry, slotHint });
    }
  } else if (isPlainObject(container)) {
    for (const key of Object.keys(container)) {
      const v = container[key];
      if (v === null || v === undefined) continue;
      if (isEquipped) {
        out.push({ value: v, slotHint: key });
      } else if (typeof v === 'number' || typeof v === 'string') {
        // uid -> qty 맵 형태
        out.push({ value: { uid: key, qty: v }, slotHint: null, forceRef: true });
      } else if (isPlainObject(v)) {
        out.push({ value: has(v, 'uid') ? v : { ...v, uid: key }, slotHint: null });
      }
    }
  }
  return out;
}

function firstAlias(source, aliases) {
  for (const key of aliases) if (has(source, key)) return { key, value: source[key] };
  return { key: null, value: undefined };
}

// ---------- 후보 검증 ----------

// 정규형 v6 후보의 무결성 검증. 마이그레이터 내부 게이트이자 외부 QA용 공개 API.
export function validateSaveIntegrity(save) {
  const errors = [];
  const err = (code, path, detail) => errors.push(detail === undefined ? { code, path } : { code, path, detail });

  if (!isPlainObject(save)) {
    return { ok: false, errors: [{ code: 'not_an_object', path: '' }] };
  }
  if (save.version !== SAVE_VERSION_CURRENT) err('bad_version', 'version', save.version);

  // 비유한 숫자가 어디에도 없어야 한다.
  const seenObjs = new Set();
  (function walk(v, path) {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) err('non_finite_number', path, String(v));
      return;
    }
    if (v === null || typeof v !== 'object' || seenObjs.has(v)) return;
    seenObjs.add(v);
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else for (const k of Object.keys(v)) walk(v[k], path ? `${path}.${k}` : k);
  }(save, ''));

  const player = isPlainObject(save.player) ? save.player : null;
  if (!player) err('missing_player', 'player');
  else {
    if (!Number.isInteger(player.level) || player.level < 1) err('bad_level', 'player.level', player.level);
    if (!(typeof player.xp === 'number' && player.xp >= 0)) err('bad_xp', 'player.xp', player.xp);
    if (!(typeof player.maxHp === 'number' && player.maxHp >= 1)) err('bad_max_hp', 'player.maxHp', player.maxHp);
    if (!(typeof player.hp === 'number' && player.hp >= 0 && player.hp <= player.maxHp)) {
      err('bad_hp', 'player.hp', player.hp);
    }
  }
  const currencies = isPlainObject(save.currencies) ? save.currencies : null;
  if (!currencies) err('missing_currencies', 'currencies');
  else {
    for (const k of ['gold', 'salt', 'gems']) {
      if (!(typeof currencies[k] === 'number' && currencies[k] >= 0)) err('bad_currency', `currencies.${k}`, currencies[k]);
    }
  }
  // 본편 잔액: silver 소수는 그대로, 최상위/currencies 양쪽이면 서로 일치해야 한다.
  const silverValues = [];
  if (currencies && has(currencies, 'silver')) silverValues.push(['currencies.silver', currencies.silver]);
  if (has(save, 'silver')) silverValues.push(['silver', save.silver]);
  for (const [path, value] of silverValues) {
    if (!isValidSilver(value)) err('bad_silver', path, value);
  }
  if (silverValues.length === 2
    && Number(silverValues[0][1]) !== Number(silverValues[1][1])) {
    err('silver_mismatch', 'silver', `${silverValues[1][1]} vs ${silverValues[0][1]}`);
  }
  // 본편 phase 보존: 문자열/숫자/중첩 객체만 허용한다.
  if (has(save, 'phase')
    && !(typeof save.phase === 'string' || isPlainObject(save.phase)
      || (typeof save.phase === 'number' && Number.isFinite(save.phase)))) {
    err('bad_phase', 'phase', typeof save.phase);
  }
  // 보상 수령 기록: 배열이면 중복 기록이 없어야 한다(중복 지급 근거 오염 방지).
  for (const key of CLAIMED_REWARD_KEYS) {
    if (!has(save, key)) continue;
    const ledger = save[key];
    if (Array.isArray(ledger)) {
      const seen = new Set();
      ledger.forEach((entry, i) => {
        if (typeof entry !== 'string' && typeof entry !== 'number' && !isPlainObject(entry)) {
          err('bad_reward_record', `${key}[${i}]`, typeof entry);
        } else if (typeof entry !== 'object') {
          if (seen.has(entry)) err('duplicate_reward_record', `${key}[${i}]`, entry);
          seen.add(entry);
        }
      });
    } else if (!isPlainObject(ledger)) {
      err('bad_reward_ledger', key, typeof ledger);
    }
  }

  const items = Array.isArray(save.items) ? save.items : null;
  const unknown = Array.isArray(save.unknownOwnership) ? save.unknownOwnership : null;
  if (!items) err('missing_items', 'items');
  if (!unknown) err('missing_unknown_ownership', 'unknownOwnership');
  if (!Array.isArray(save.inventory)) err('missing_inventory', 'inventory');
  if (!Array.isArray(save.warehouse)) err('missing_warehouse', 'warehouse');
  if (!isPlainObject(save.equipped)) err('missing_equipped', 'equipped');
  if (!items || !unknown || !Array.isArray(save.inventory)
    || !Array.isArray(save.warehouse) || !isPlainObject(save.equipped)) {
    return { ok: false, errors };
  }

  const uidOwner = new Map(); // uid -> 'items' | 'unknownOwnership'
  const checkItem = (item, path, allowMissingId) => {
    if (!isPlainObject(item)) { err('item_not_object', path); return; }
    const uid = normalizeUid(item.uid);
    if (uid === null || uid !== item.uid) err('bad_uid', `${path}.uid`, item.uid);
    else if (uidOwner.has(uid)) err('duplicate_uid', `${path}.uid`, uid);
    else uidOwner.set(uid, path);
    if (!allowMissingId && (typeof item.itemId !== 'string' || item.itemId === '')) {
      err('missing_item_id', `${path}.itemId`, item.itemId);
    }
    if (!Number.isInteger(item.qty) || item.qty < 1) err('bad_qty', `${path}.qty`, item.qty);
  };
  items.forEach((it, i) => checkItem(it, `items[${i}]`, false));
  unknown.forEach((it, i) => checkItem(it, `unknownOwnership[${i}]`, true));

  // 참조 대조: 모든 소유 아이템은 정확히 한 곳, 참조는 실재하는 소유 아이템만.
  const located = new Map(); // uid -> location
  const checkRef = (uid, location, path) => {
    if (typeof uid !== 'string' || !uidOwner.has(uid)) {
      err('broken_reference', path, uid);
      return;
    }
    if (uidOwner.get(uid).startsWith('unknownOwnership')) {
      err('unknown_item_referenced', path, uid);
      return;
    }
    if (located.has(uid)) err('duplicate_location', path, `${uid} in ${located.get(uid)} and ${location}`);
    else located.set(uid, location);
  };
  for (const [slot, uid] of Object.entries(save.equipped)) {
    if (uid !== null) checkRef(uid, 'equipped', `equipped.${slot}`);
  }
  save.inventory.forEach((uid, i) => checkRef(uid, 'inventory', `inventory[${i}]`));
  save.warehouse.forEach((uid, i) => checkRef(uid, 'warehouse', `warehouse[${i}]`));
  for (const item of items) {
    if (isPlainObject(item) && typeof item.uid === 'string' && !located.has(item.uid)) {
      err('unlocated_owned_item', 'items', item.uid);
    }
  }
  return { ok: errors.length === 0, errors };
}

export const validateCandidateSave = validateSaveIntegrity;

// ---------- 마이그레이션 ----------

function pickNumber(sources, path, report) {
  // sources: [{value, label}] 우선순위 순. 첫 유효값을 쓰고, 다른 유효값과 다르면 기록.
  let chosen = null;
  for (const s of sources) {
    const n = toFiniteNumber(s.value);
    if (n === null) continue;
    if (chosen === null) chosen = { n, label: s.label };
    else if (n !== chosen.n) {
      repair(report, 'conflicting_value_discarded', path, `${s.label}=${n} vs ${chosen.label}=${chosen.n}`);
    }
  }
  return chosen ? chosen.n : null;
}

export function migrateSave(input) {
  const report = { fromVersion: null, toVersion: SAVE_VERSION_CURRENT, repairs: [], counts: {} };

  if (!isPlainObject(input)) {
    return { ok: false, save: null, reason: 'not_an_object', errors: [{ code: 'not_an_object', path: '' }], report };
  }
  const detected = detectSaveVersion(input);
  if (detected !== null && detected > SAVE_VERSION_CURRENT) {
    // 미래 버전은 다운그레이드하면 데이터가 깨지므로 거부. 원본은 그대로 둔다.
    report.fromVersion = detected;
    return {
      ok: false, save: null, reason: 'unsupported_future_version',
      errors: [{ code: 'unsupported_future_version', path: 'version', detail: detected }], report,
    };
  }
  if (detected !== null && detected < SAVE_VERSION_MIN) {
    report.fromVersion = detected;
    return {
      ok: false, save: null, reason: 'unsupported_version',
      errors: [{ code: 'unsupported_version', path: 'version', detail: detected }], report,
    };
  }
  const fromVersion = detected === null ? SAVE_VERSION_MIN : detected;
  report.fromVersion = fromVersion;
  if (detected === null) repair(report, 'version_missing_assumed_v1', 'version');
  if (fromVersion < SAVE_VERSION_CURRENT) {
    repair(report, 'version_upgraded', 'version', `${fromVersion}->${SAVE_VERSION_CURRENT}`);
  }

  // 1) 원본 불변: 위생 처리된 깊은 복제본에서만 작업한다.
  const src = sanitizeClone(input, '', report, new Set());

  // 1b) 본편 중첩 루트: phase/state 등 안에 저장 본체가 중첩돼 있으면 그쪽을
  // 루트로 삼는다. phase가 문자열이거나 핵심 키가 최상위에 있으면 최상위가 루트다.
  const coreCount = (obj) => (isPlainObject(obj)
    ? CORE_SAVE_KEYS.filter((k) => has(obj, k)).length : 0);
  let root = src;
  let rootKey = null;
  for (const key of NESTED_ROOT_KEYS) {
    const nested = src[key];
    if (isPlainObject(nested) && coreCount(nested) > 0
      && coreCount(nested) > coreCount(root === src ? src : root)) {
      root = nested;
      rootKey = key;
    }
  }
  if (rootKey) repair(report, 'nested_save_root_unwrapped', rootKey);

  // 2) 플레이어/재화 정규화 (별칭·평면 필드 흡수, 충돌 시 우선순위 적용)
  const rawPlayer = [root, src]
    .flatMap((obj) => PLAYER_ALIASES.map((k) => obj[k]))
    .find((v) => isPlainObject(v)) || {};
  const rawCurrencies = [root.currencies, src.currencies]
    .find((v) => isPlainObject(v)) || {};

  const levelRaw = pickNumber([
    { value: rawPlayer.level, label: 'player.level' }, { value: rawPlayer.lv, label: 'player.lv' },
    { value: root.level, label: 'level' }, { value: root.lv, label: 'lv' },
    { value: src.level, label: 'level' }, { value: src.lv, label: 'lv' },
  ], 'player.level', report);
  const xpRaw = pickNumber([
    { value: rawPlayer.xp, label: 'player.xp' }, { value: rawPlayer.exp, label: 'player.exp' },
    { value: root.xp, label: 'xp' }, { value: root.exp, label: 'exp' },
    { value: src.xp, label: 'xp' }, { value: src.exp, label: 'exp' },
  ], 'player.xp', report);
  const maxHpRaw = pickNumber([
    { value: rawPlayer.maxHp, label: 'player.maxHp' },
    { value: root.maxHp, label: 'maxHp' }, { value: src.maxHp, label: 'maxHp' },
  ], 'player.maxHp', report);
  const hpRaw = pickNumber([
    { value: rawPlayer.hp, label: 'player.hp' },
    { value: root.hp, label: 'hp' }, { value: src.hp, label: 'hp' },
  ], 'player.hp', report);

  const maxHp = Math.max(1, Math.floor(maxHpRaw === null ? 100 : maxHpRaw));
  let hp = hpRaw === null ? maxHp : Math.floor(hpRaw);
  if (hp < 0) { repair(report, 'negative_clamped', 'player.hp', hp); hp = 0; }
  if (hp > maxHp) { repair(report, 'hp_clamped_to_max', 'player.hp', hp); hp = maxHp; }
  let level = levelRaw === null ? 1 : Math.floor(levelRaw);
  if (level < 1) { repair(report, 'level_clamped', 'player.level', level); level = 1; }
  let xp = xpRaw === null ? 0 : Math.floor(xpRaw);
  if (xp < 0) { repair(report, 'negative_clamped', 'player.xp', xp); xp = 0; }

  const player = { ...rawPlayer };
  delete player.exp; delete player.gold; delete player.silver;
  delete player.salt; delete player.gems;
  player.name = typeof rawPlayer.name === 'string' ? rawPlayer.name
    : (typeof root.name === 'string' && root === src ? root.name
      : (typeof src.name === 'string' ? src.name : ''));
  player.level = level; player.xp = xp; player.hp = hp; player.maxHp = maxHp;
  if (has(rawPlayer, 'lv')) player.lv = level; // 본편 lv 표기와 동기화

  const currencies = { ...rawCurrencies };
  for (const k of ['gold', 'salt', 'gems']) {
    const v = pickNumber([
      { value: rawCurrencies[k], label: `currencies.${k}` },
      { value: rawPlayer[k], label: `player.${k}` },
      { value: root[k], label: k },
      { value: src[k], label: k },
    ], `currencies.${k}`, report);
    let amount = v === null ? 0 : Math.floor(v);
    if (amount < 0) { repair(report, 'negative_clamped', `currencies.${k}`, amount); amount = 0; }
    currencies[k] = amount;
  }
  // 은화(silver) 잔액: 소수 그대로 보존한다. 버림/반올림 금지.
  let silver = null;
  let silverLabel = null;
  let silverPresent = false;
  for (const s of [
    { value: rawCurrencies.silver, label: 'currencies.silver' },
    { value: rawPlayer.silver, label: 'player.silver' },
    { value: root.silver, label: 'silver' },
    { value: src.silver, label: 'silver' },
  ]) {
    if (s.value === undefined || s.value === null) continue;
    silverPresent = true;
    const parsed = parseSilverValue(s.value);
    if (parsed === null) {
      repair(report, 'numeric_sanitized', 'currencies.silver', `${s.label}=${String(s.value)}`);
      continue;
    }
    if (silver === null) { silver = parsed; silverLabel = s.label; }
    else if (Number(parsed) !== Number(silver)) {
      repair(report, 'conflicting_value_discarded', 'currencies.silver',
        `${s.label}=${parsed} vs ${silverLabel}=${silver}`);
    }
  }
  if (silverPresent) {
    if (silver === null) silver = 0;
    if (Number(silver) < 0) {
      repair(report, 'negative_clamped', 'currencies.silver', silver);
      silver = 0;
    }
    currencies.silver = silver;
  } else {
    delete currencies.silver;
  }

  // 3) 아이템 수집: 임베디드 객체는 실체, 문자열/{uid}는 참조.
  // 중첩 루트에 없으면 최상위 래퍼에서도 찾는다.
  const containerSource = (aliases) => {
    const fromRoot = firstAlias(root, aliases);
    return fromRoot.key !== null ? fromRoot : firstAlias(src, aliases);
  };
  const equippedSrc = containerSource(EQUIPPED_ALIASES);
  const inventorySrc = containerSource(INVENTORY_ALIASES);
  const warehouseSrc = containerSource(WAREHOUSE_ALIASES);
  const unknownSrc = containerSource(UNKNOWN_ALIASES);
  const registrySrc = containerSource(REGISTRY_ALIASES);
  const hasLocationFields = [equippedSrc, inventorySrc, warehouseSrc, unknownSrc]
    .some((s) => s.key !== null);
  // v1 평면 items(위치 필드 없음)는 가방, 그 외 레지스트리는 참조가 위치를 정한다.
  const registryIsInventory = !hasLocationFields && Array.isArray(registrySrc.value);

  const occurrences = []; // {item, uid, location, slot, order, fromUnknown}
  const references = []; // {uid, location, slot, path, order}
  let order = 0;

  const collect = (container, location, path) => {
    for (const entry of flattenContainer(container, location === 'equipped')) {
      order += 1;
      let { value, slotHint } = entry;
      if (isPlainObject(value) && isPlainObject(value.item)) {
        slotHint = slotHint || (typeof value.slot === 'string' ? value.slot : null);
        value = value.item;
      }
      if (typeof value === 'string' || typeof value === 'number') {
        const uid = normalizeUid(value);
        if (uid === null) repair(report, 'broken_reference_removed', path, String(value));
        else references.push({ uid, location, slot: slotHint, path, order });
      } else if (entry.forceRef || isRefObject(value)) {
        const uid = normalizeUid(value.uid);
        if (uid === null) repair(report, 'broken_reference_removed', path, 'ref without uid');
        else references.push({
          uid, location,
          slot: slotHint || (typeof value.slot === 'string' ? value.slot : null),
          path, order,
        });
      } else if (isPlainObject(value)) {
        occurrences.push({
          item: value, location, slot: slotHint, order, placeOrder: order,
          fromUnknown: location === 'unknown',
        });
      } else {
        repair(report, 'invalid_item_entry_quarantined', path, typeof value);
        occurrences.push({
          item: { itemId: null, qty: 1, recoveryReason: 'invalid_item_entry', rawType: typeof value },
          location: 'unknown', slot: null, order, placeOrder: order, fromUnknown: true,
        });
      }
    }
  };

  // 수집 순서 = 위치 우선순위. 중복 uid의 첫 실체가 참조의 대상이 된다.
  collect(equippedSrc.value, 'equipped', equippedSrc.key || 'equipped');
  collect(inventorySrc.value, 'inventory', inventorySrc.key || 'inventory');
  collect(warehouseSrc.value, 'warehouse', warehouseSrc.key || 'warehouse');
  if (registryIsInventory) collect(registrySrc.value, 'inventory', registrySrc.key || 'items');
  else collect(registrySrc.value, null, registrySrc.key || 'items'); // 레지스트리: 위치는 참조/힌트로 결정
  collect(unknownSrc.value, 'unknown', unknownSrc.key || 'unknownOwnership');

  // 4) uid 부여: 누락 시 결정적 생성, 중복 시 결정적 개명(실체는 모두 보존).
  const usedUids = new Set();
  for (const occ of occurrences) {
    const uid = normalizeUid(occ.item.uid);
    if (uid !== null && !usedUids.has(uid)) usedUids.add(uid);
  }
  let genCounter = 0;
  const freshUid = (base) => {
    if (base) {
      let n = 2;
      while (usedUids.has(`${base}#${n}`)) n += 1;
      const uid = `${base}#${n}`;
      usedUids.add(uid);
      return uid;
    }
    do { genCounter += 1; } while (usedUids.has(`item-${genCounter}`));
    const uid = `item-${genCounter}`;
    usedUids.add(uid);
    return uid;
  };
  const seenUids = new Set();
  for (const occ of occurrences) {
    const rawUid = normalizeUid(occ.item.uid);
    occ.rawUid = rawUid;
    occ.sourceLocation = occ.location;
    if (rawUid === null) {
      occ.uid = freshUid(null);
      repair(report, 'uid_generated', 'items', occ.uid);
    } else if (seenUids.has(rawUid)) {
      occ.uid = freshUid(rawUid);
      repair(report, 'duplicate_uid_renamed', 'items', `${rawUid} -> ${occ.uid}`);
    } else {
      occ.uid = rawUid;
    }
    seenUids.add(occ.uid);
    occ.item.uid = occ.uid;
  }
  const byUid = new Map(occurrences.map((o) => [o.uid, o]));

  // 5) 아이템 필드 정규화 + 격리 판정(식별 불가/수량 무효/타인 소유)
  for (const occ of occurrences) {
    const item = occ.item;
    const itemId = [item.itemId, item.id, item.templateId, item.type]
      .find((v) => typeof v === 'string' && v !== '') || null;
    item.itemId = itemId;
    delete item.id; delete item.templateId; delete item.type;

    const qtyRaw = toFiniteNumber(item.qty !== undefined ? item.qty
      : (item.quantity !== undefined ? item.quantity : item.count));
    delete item.quantity; delete item.count;
    let quarantineReason = null;
    if (qtyRaw === null) {
      if (has(item, 'qty')) repair(report, 'numeric_sanitized', `items.${occ.uid}.qty`, 'qty->1');
      item.qty = 1;
    } else if (Math.floor(qtyRaw) < 1) {
      quarantineReason = 'invalid_qty';
      repair(report, 'invalid_qty_quarantined', `items.${occ.uid}.qty`, qtyRaw);
      item.qty = 1;
    } else {
      item.qty = Math.floor(qtyRaw);
    }
    if (itemId === null) quarantineReason = quarantineReason || 'missing_item_id';

    // 위치 힌트/소유자 필드 해석
    const hintRaw = [item.location, item.storedIn, item.owner]
      .find((v) => typeof v === 'string' && v !== '');
    const hint = hintRaw ? LOCATION_HINTS[hintRaw] : undefined;
    if (hint) {
      delete item.location; delete item.storedIn;
      if (item.owner === hintRaw) delete item.owner;
      occ.hint = hint;
    } else if (typeof item.owner === 'string' && item.owner !== ''
      && item.owner !== 'player' && item.owner !== 'self') {
      quarantineReason = quarantineReason || 'foreign_owner';
    } else if (item.owner === 'player' || item.owner === 'self') {
      delete item.owner;
    }
    delete item.location; delete item.storedIn;

    if (quarantineReason) {
      // 최초 격리 사유를 보존한다(예: invalid_item_entry가 missing_item_id로 덮이지 않게).
      if (typeof item.recoveryReason === 'string' && item.recoveryReason !== '') {
        quarantineReason = item.recoveryReason;
      }
      if (!(occ.fromUnknown && item.recoveryReason === quarantineReason)) {
        repair(report, 'unknown_ownership_quarantined', `items.${occ.uid}`, quarantineReason);
      }
      item.recoveryReason = quarantineReason;
      occ.quarantined = true;
      occ.location = 'unknown';
      occ.slot = null;
    }
  }

  // 5b) 같은 UID + 동일 내용 사본 격리: 출처를 구분할 수 없는 사본에 새 UID를
  // 줘 둘 다 사용 가능하게 만들지 않는다. 수집 우선순위상 첫 실체만 남기고
  // 나머지는 unknownOwnership으로 격리한다(삭제 아님). 내용이 다른 UID 충돌은
  // 서로 다른 아이템으로 보고 개명된 채 둘 다 보존한다.
  const primaryByRawUid = new Map();
  for (const occ of occurrences) {
    if (occ.rawUid !== null && !occ.quarantined && !primaryByRawUid.has(occ.rawUid)) {
      primaryByRawUid.set(occ.rawUid, occ);
    }
  }
  for (const occ of occurrences) {
    if (occ.rawUid === null || occ.quarantined) continue;
    const primary = primaryByRawUid.get(occ.rawUid);
    if (!primary || primary === occ) continue;
    if (stableContentKey(occ.item, true) !== stableContentKey(primary.item, true)) continue;
    const from = occ.sourceLocation || 'registry';
    occ.quarantined = true;
    occ.location = 'unknown';
    occ.slot = null;
    occ.item.recoveryReason = 'duplicate_uid_copy';
    repair(report, 'duplicate_uid_copy_quarantined', `items.${occ.uid}`,
      `${occ.rawUid} copy in ${from} quarantined as ${occ.uid}; `
      + `kept ${primary.sourceLocation || 'registry'} copy`);
  }

  // 6) 참조 대조: 우선순위 순으로 위치 확정, 깨진/중복 참조 제거.
  references.sort((a, b) => (LOCATION_PRIORITY[a.location] - LOCATION_PRIORITY[b.location])
    || (a.order - b.order));
  const equippedSlots = new Map(); // slot -> occ
  const placeEquipped = (occ, slot, path) => {
    const finalSlot = slot || (typeof occ.item.slot === 'string' && occ.item.slot !== ''
      ? occ.item.slot : null);
    if (!finalSlot) {
      repair(report, 'equipped_without_slot_moved_to_inventory', path, occ.uid);
      occ.location = 'inventory';
      occ.slot = null;
      return;
    }
    if (equippedSlots.has(finalSlot)) {
      repair(report, 'slot_conflict_moved_to_inventory', path, `${finalSlot}: ${occ.uid}`);
      occ.location = 'inventory';
      occ.slot = null;
      return;
    }
    equippedSlots.set(finalSlot, occ);
    occ.location = 'equipped';
    occ.slot = finalSlot;
  };

  // 임베디드 장착 아이템 먼저 슬롯 확정
  for (const occ of occurrences) {
    if (occ.location === 'equipped' && !occ.quarantined) placeEquipped(occ, occ.slot, 'equipped');
  }
  // 참조로 위치 확정 (레지스트리/소유불명 실체 승격 포함)
  for (const ref of references) {
    const occ = byUid.get(ref.uid);
    if (!occ) {
      repair(report, 'broken_reference_removed', ref.path, ref.uid);
      continue;
    }
    if (occ.quarantined) {
      repair(report, 'reference_to_quarantined_removed', ref.path, ref.uid);
      continue;
    }
    if (occ.location !== null && occ.location !== 'unknown') {
      // 더 강한 참조(예: 가방 실체를 가리키는 본편 장착 참조)는 실체를 그
      // 위치로 승격해 참조를 보존한다. 약한/같은 참조는 중복으로 제거한다.
      if (LOCATION_PRIORITY[ref.location] < LOCATION_PRIORITY[occ.location]) {
        repair(report, 'location_promoted_by_reference', ref.path,
          `${ref.uid}: ${occ.location} -> ${ref.location}`);
        occ.placeOrder = ref.order;
        if (ref.location === 'equipped') placeEquipped(occ, ref.slot, ref.path);
        else { occ.location = ref.location; occ.slot = null; }
      } else if (occ.location !== ref.location
        || (ref.location === 'equipped' && occ.slot !== ref.slot)) {
        repair(report, 'duplicate_location_resolved', ref.path,
          `${ref.uid}: kept ${occ.location}, dropped ${ref.location}`);
      } else {
        repair(report, 'duplicate_reference_removed', ref.path, ref.uid);
      }
      continue;
    }
    if (occ.fromUnknown) repair(report, 'unknown_ownership_promoted', ref.path, ref.uid);
    occ.placeOrder = ref.order;
    if (ref.location === 'equipped') placeEquipped(occ, ref.slot, ref.path);
    else { occ.location = ref.location; occ.slot = null; }
  }
  // 위치 힌트로 복구 (참조가 없을 때만)
  for (const occ of occurrences) {
    if (occ.quarantined || (occ.location !== null && occ.location !== 'unknown')) continue;
    if (occ.hint && occ.hint !== 'unknown') {
      repair(report, 'location_recovered_from_hint', `items.${occ.uid}`, occ.hint);
      if (occ.hint === 'equipped') placeEquipped(occ, occ.slot, 'equipped');
      else { occ.location = occ.hint; occ.slot = null; }
    }
  }
  // 그래도 위치 불명인 소유 아이템 -> 소유불명 별도 보관 (삭제 금지)
  for (const occ of occurrences) {
    if (occ.location === null) {
      occ.location = 'unknown';
      if (!occ.item.recoveryReason) occ.item.recoveryReason = 'unlocated';
      repair(report, 'unknown_ownership_quarantined', `items.${occ.uid}`, 'unlocated');
    }
  }

  // 7) 후보 조립. 목록 순서는 수집 순서 유지 -> 재마이그레이션 시 동일 순서(멱등).
  const owned = occurrences.filter((o) => o.location !== 'unknown');
  const unknownItems = occurrences.filter((o) => o.location === 'unknown');
  for (const occ of owned) delete occ.item.recoveryReason;
  const byPlaceOrder = (a, b) => a.placeOrder - b.placeOrder;
  const inventory = owned.filter((o) => o.location === 'inventory').sort(byPlaceOrder).map((o) => o.uid);
  const warehouse = owned.filter((o) => o.location === 'warehouse').sort(byPlaceOrder).map((o) => o.uid);
  const equipped = {};
  for (const slot of [...equippedSlots.keys()].sort()) {
    equipped[slot] = equippedSlots.get(slot).uid;
  }

  const consumedTop = new Set([
    'version', 'schemaVersion', 'saveVersion', 'v', 'currencies', 'meta',
    'level', 'lv', 'xp', 'exp', 'hp', 'maxHp', 'gold', 'silver', 'salt', 'gems', 'name',
    ...PLAYER_ALIASES, ...REGISTRY_ALIASES,
    ...INVENTORY_ALIASES, ...WAREHOUSE_ALIASES, ...EQUIPPED_ALIASES, ...UNKNOWN_ALIASES,
  ]);
  const candidate = {
    version: SAVE_VERSION_CURRENT,
    schemaVersion: SAVE_VERSION_CURRENT,
    player,
    currencies,
    items: owned.map((o) => o.item),
    inventory,
    warehouse,
    equipped,
    unknownOwnership: unknownItems.map((o) => o.item),
  };
  if (silverPresent) candidate.silver = currencies.silver;
  // 그 외 필드(phase/보상 기록/퀘스트/플래그/진행도 등)는 위생 처리된 채
  // 보존한다. 중첩 루트였던 phase/state 자체는 다시 넣지 않고(낡은 사본 방지)
  // 그 안의 비소비 필드를 후보 최상위로 올린다. 충돌 시 루트 값이 이긴다.
  const applyExtras = (obj, isRoot) => {
    for (const key of Object.keys(obj)) {
      if (consumedTop.has(key)) continue;
      if (!isRoot && key === rootKey) continue;
      if (has(candidate, key)
        && stableContentKey(candidate[key]) !== stableContentKey(obj[key])) {
        repair(report, 'conflicting_value_discarded', key,
          `kept ${isRoot ? 'nested root' : 'candidate'} value`);
        if (!isRoot) continue;
      }
      candidate[key] = obj[key];
    }
  };
  applyExtras(src, false);
  if (root !== src) applyExtras(root, true);
  if (rootKey === 'phase' && !has(candidate, 'phase')) {
    const phaseName = [root.phase, root.current, root.phaseName]
      .find((v) => typeof v === 'string' && v !== '');
    candidate.phase = phaseName === undefined ? {} : phaseName;
  }
  // 보상 수령 기록 중복 제거(순서 보존): 기록 자체는 지우지 않는다.
  for (const key of CLAIMED_REWARD_KEYS) {
    if (!Array.isArray(candidate[key])) continue;
    const seen = new Set();
    const deduped = candidate[key].filter((entry) => {
      if (typeof entry !== 'string' && typeof entry !== 'number') return true;
      if (seen.has(entry)) return false;
      seen.add(entry);
      return true;
    });
    if (deduped.length !== candidate[key].length) {
      repair(report, 'duplicate_reward_record_removed', key,
        `${candidate[key].length - deduped.length} duplicate(s)`);
      candidate[key] = deduped;
    }
  }
  const rawMeta = [root.meta, src.meta].find((v) => isPlainObject(v)) || {};
  const prevFrom = toFiniteNumber(rawMeta.migratedFrom);
  candidate.meta = {
    ...rawMeta,
    migratedFrom: prevFrom !== null && Number.isInteger(prevFrom)
      && prevFrom >= SAVE_VERSION_MIN && prevFrom <= SAVE_VERSION_CURRENT
      ? prevFrom : fromVersion,
  };
  // 본편 출처 기록(재마이그레이션 시 기존 기록 유지 -> 멱등).
  if (!isPlainObject(candidate.meta.mainSave) && isMainGameSave(input)) {
    candidate.meta.mainSave = {
      v: MAIN_SAVE_VERSION,
      nestedRoot: rootKey,
      phase: typeof candidate.phase === 'string' ? candidate.phase : null,
    };
  }

  report.counts = {
    items: candidate.items.length,
    inventory: inventory.length,
    warehouse: warehouse.length,
    equipped: Object.keys(equipped).length,
    unknownOwnership: candidate.unknownOwnership.length,
    repairs: report.repairs.length,
  };

  // 8) 후보 검증 게이트: 통과 못 하면 후보를 버리고 실패를 보고한다(원본 무손상).
  const validation = validateSaveIntegrity(candidate);
  if (!validation.ok) {
    return { ok: false, save: null, reason: 'candidate_validation_failed', errors: validation.errors, report };
  }
  return { ok: true, save: candidate, errors: [], report };
}

export const migrateSaveToLatest = migrateSave;
export const repairSave = migrateSave;

export default {
  SAVE_VERSION_MIN,
  SAVE_VERSION_CURRENT,
  SUPPORTED_SAVE_VERSIONS,
  MAIN_SAVE_VERSION,
  detectSaveVersion,
  isMainGameSave,
  emptySave,
  migrateSave,
  migrateSaveToLatest,
  repairSave,
  validateSaveIntegrity,
  validateCandidateSave,
};
