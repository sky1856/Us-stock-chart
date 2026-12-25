// ai_dungeon_ore_vein_v1 v1.2.0 — 반복 던전 순수 모듈 (본편 미배선)
// v1.2.0 (닷 HOLD 8070749446): 초기 save 복제본 두 개에 같은 host receiptId를
//   각각 전달해 DROP을 두 번 받는 경로를 차단한다. 순수 모듈만으로는 복제본을
//   구분할 수 없으므로, 보상 지급은 호스트 영속 원장의 atomic
//   compare-and-commit(CAS) 성공 후에만 일어난다. 원장 포트/실패 시 무지급
//   계약은 ORE_VEIN_LEDGER_CONTRACT 참조. 지급 확률(35%)·정본 정책은 무변경,
//   verified/applied=false 유지.
export const MODULE_ID = 'ai_dungeon_ore_vein_v1';
export const VERSION = '1.3.0';

// Canonical IDs (main DUNGEON_META.ore_vein). Legacy aliases
// ('hidden_ore_vein' / 'rusty_pickaxe_giant' / 'wind_ripper_boots')
// are rejected fail-closed instead of being silently mapped.
export const DUNGEON_ID = 'ore_vein';
export const BOSS_ID = 'boss_rustpick';
export const UNIQUE_DROP_ID = 'wind_boots';
export const MAX_BLUE_ORE_NODES = 3;
export const UNIQUE_DROP_RATE = 0.35;

// 공통 영속 원장 계약 (호스트 구현 의무). 순수 모듈은 원장을 소유하지 않으며,
// defeat_boss는 아래 포트의 atomic compare-and-commit이 성공한 뒤에만
// DROP/보상 receipt를 확정한다. 복제된 초기 save 두 개가 같은 receiptId를
// 들고 와도, 먼저 커밋한 쪽만 지급되고 나머지는 revision 충돌 또는
// receipt/day 중복으로 무지급이다.
export const ORE_VEIN_LEDGER_CONTRACT = Object.freeze({
  contractId: 'ore-vein-reward-ledger-cas-v2',
  // 원장 레코드의 유일 키. 같은 계정·던전·day 또는 같은 receiptId의
  // 두 번째 커밋은 반드시 실패해야 한다 (DB unique 제약/트랜잭션 등).
  keyFields: Object.freeze(['accountId', 'dungeonId', 'dayKey', 'receiptId']),
  // compare 조건: 원장의 현재 saveRevision이 expectedSaveRevision과 같을
  // 때만, 같은 원자 연산 안에서 receipt/day 기록과 revision 증가
  // (expected -> expected+1)가 함께 커밋돼야 한다. 검사와 기록 사이에
  // await/콜백 등 끼어들 지점이 있으면 계약 위반이다.
  compareFields: Object.freeze(['accountId', 'dungeonId', 'expectedSaveRevision']),
  port: 'ports.rewardLedger.compareAndCommit(request) -> '
    + '{ ok:true, committed:true, inventoryCommitted:true, saveCommitted:true, '
    + 'accountId, dungeonId, dayKey, receiptId, grantedDropId, '
    + 'previousRevision, committedRevision } | { ok:false, reason } (동기 반환)',
  transaction: 'CAS+inventory grant+save revision are one atomic commit; '
    + 'interrupt/refresh after commit replays receipt, never re-grants or loses drop',
  // 실패/롤백/예외/비동기(Promise) 반환/결과 불일치는 전부 무지급이며
  // 모듈 state는 바뀌지 않는다. 호스트는 실패한 커밋의 부분 기록을
  // 롤백해야 하고, 원장은 save 복제·프로세스 재시작에도 살아남는
  // 영속 저장소여야 한다 (메모리 전용 원장은 계약 테스트용일 뿐이다).
  onFailure: 'no-reward, state unchanged, host rolls back partial writes',
  persistence: 'host durable store required; in-memory reference is contract-test only',
  verified: false,
  applied: false,
});

const BOSS_PATTERNS = new Set(['idle', 'pickaxe_slam_telegraph', 'defeated']);
const RECEIPT_FIELDS = [
  'receiptId', 'accountId', 'dungeonId', 'bossId', 'dayKey', 'canonicalDay',
  'seed', 'roll', 'grantedDropId', 'saveRevision',
];
const STATE_FIELDS = [
  'moduleId', 'version', 'accountId', 'saveRevision', 'dungeonId', 'dayKey',
  'canonicalDay', 'highestCanonicalDay', 'seed', 'blueOreMined', 'bossId',
  'bossPattern', 'bossDefeated', 'drops', 'dailyCompleted', 'rewardReceipts',
  'uniqueDropGranted',
];
const ACCOUNT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

function isValidAccountId(accountId) {
  return typeof accountId === 'string' && ACCOUNT_ID_RE.test(accountId);
}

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

// Canonical day keys are exactly `day_<positive integer>` with no leading
// zeros, so one calendar day has exactly one key and days compare
// monotonically by their integer. Aliases such as `day_01` are invalid,
// which closes the alias-reset re-grant path.
export function canonicalDayOf(dayKey) {
  if (typeof dayKey !== 'string') return null;
  const match = /^day_([1-9]\d*)$/.exec(dayKey);
  if (!match) return null;
  const day = Number(match[1]);
  return Number.isSafeInteger(day) ? day : null;
}

function isValidSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
}

// Content-based drop roll: FNV-1a over the full dungeon/boss/seed/dayKey
// string, so same-length day keys (day_1 vs day_2) roll independently
// instead of sharing the old length-only seed. Deterministic in [0, 1);
// a drop is rolled when roll < UNIQUE_DROP_RATE (0.35).
export function uniqueDropRoll(seed, dayKey) {
  if (!isValidSeed(seed) || canonicalDayOf(dayKey) === null) return null;
  const text = `${DUNGEON_ID}:${BOSS_ID}:${seed}:${dayKey}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return mulberry32(hash >>> 0)();
}

// Reads one own data property exactly once via its descriptor. Accessors
// are never invoked, inherited properties are ignored, and throwing or
// revoked Proxies fail closed. Callers must use only the returned snapshot
// value, never re-read the source object, so a Proxy cannot present one
// value during validation and another during use.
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

// Snapshots the named own data fields of a plain (non-array) object once.
// Returns null on any accessor, Proxy trap, or missing required field.
function snapshotFields(obj, fields, { requireAll = true } = {}) {
  if (obj === null || typeof obj !== 'object') return null;
  let isArray;
  try {
    isArray = Array.isArray(obj);
  } catch {
    return null;
  }
  if (isArray) return null;
  const snapshot = {};
  for (const field of fields) {
    const read = readOwnValue(obj, field);
    if (!read.ok || (requireAll && !read.exists)) return null;
    snapshot[field] = read.value;
  }
  return snapshot;
}

// Snapshots an array's elements once via descriptors; holes, accessors,
// and Proxy traps fail closed. Returns fresh plain values only.
function snapshotArray(value, maxLength) {
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch {
    return null;
  }
  if (!isArray) return null;
  const lengthRead = readOwnValue(value, 'length');
  if (!lengthRead.ok || !lengthRead.exists) return null;
  const length = lengthRead.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
  const items = [];
  for (let i = 0; i < length; i += 1) {
    const read = readOwnValue(value, String(i));
    if (!read.ok || !read.exists) return null;
    items.push(read.value);
  }
  return items;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason, ledgerReason = undefined) {
  return deepFreeze({
    ok: false, moduleId: MODULE_ID, version: VERSION, reason,
    ...(typeof ledgerReason === 'string' && ledgerReason ? { ledgerReason } : {}),
    verified: false, applied: false,
  });
}

// Validates one persisted reward receipt against the state seed and the
// unique grants that precede it. The roll is recomputed from content, so a
// forged or edited receipt (wrong roll, duplicate unique, wrong day) is
// inconsistent with the snapshot and rejected.
function snapshotReceipt(raw, stateSeed, uniqueAlreadyGranted, accountId, expectedRevision) {
  const receipt = snapshotFields(raw, RECEIPT_FIELDS);
  if (!receipt) return null;
  const {
    receiptId, dungeonId, bossId, dayKey, canonicalDay, seed, roll, grantedDropId,
    saveRevision,
  } = receipt;
  if (typeof receiptId !== 'string' || !receiptId || receiptId.length > 128) return null;
  // 영속 원장 바인딩: receipt는 이 계정의 것이어야 하고, 커밋 revision이
  // 1부터 순서대로 이어져야 한다 (복제/편집된 이력은 여기서 탈락).
  if (!isValidAccountId(accountId) || receipt.accountId !== accountId) return null;
  if (saveRevision !== expectedRevision) return null;
  if (dungeonId !== DUNGEON_ID || bossId !== BOSS_ID) return null;
  if (canonicalDayOf(dayKey) === null || canonicalDayOf(dayKey) !== canonicalDay) return null;
  if (seed !== stateSeed) return null;
  if (roll !== uniqueDropRoll(seed, dayKey)) return null;
  const expectedGrant = roll < UNIQUE_DROP_RATE && !uniqueAlreadyGranted
    ? UNIQUE_DROP_ID
    : null;
  if (grantedDropId !== expectedGrant) return null;
  return {
    receiptId, accountId, dungeonId, bossId, dayKey, canonicalDay, seed, roll,
    grantedDropId, saveRevision,
  };
}

// Takes one consistent, fully validated snapshot of `state`. Every field
// is read exactly once through its descriptor and all cross-field
// invariants are checked on that snapshot; anything else fails closed
// with INVALID_STATE. Returns fresh plain objects, so freezing the output
// never freezes (or aliases) caller-owned state.
function snapshotState(state) {
  const snap = snapshotFields(state, STATE_FIELDS);
  if (!snap) return null;
  const {
    moduleId, version, accountId, saveRevision, dungeonId, dayKey, canonicalDay,
    highestCanonicalDay, seed, blueOreMined, bossId, bossPattern, bossDefeated,
    dailyCompleted, uniqueDropGranted,
  } = snap;
  if (moduleId !== MODULE_ID || version !== VERSION) return null;
  if (accountId !== null && !isValidAccountId(accountId)) return null;
  if (!Number.isSafeInteger(saveRevision) || saveRevision < 0) return null;
  if (dungeonId !== DUNGEON_ID || bossId !== BOSS_ID) return null;
  if (canonicalDayOf(dayKey) === null || canonicalDayOf(dayKey) !== canonicalDay) return null;
  // The monotonic watermark only ever advances together with the current
  // day (daily_reset is the sole day transition), so they must agree.
  if (highestCanonicalDay !== canonicalDay) return null;
  if (!isValidSeed(seed)) return null;
  if (!Number.isInteger(blueOreMined) || blueOreMined < 0 || blueOreMined > MAX_BLUE_ORE_NODES) {
    return null;
  }
  if (!BOSS_PATTERNS.has(bossPattern)) return null;
  if (typeof bossDefeated !== 'boolean' || typeof dailyCompleted !== 'boolean') return null;
  if (dailyCompleted !== bossDefeated) return null;
  if ((bossPattern === 'defeated') !== bossDefeated) return null;
  if (typeof uniqueDropGranted !== 'boolean') return null;

  const rawReceipts = snapshotArray(snap.rewardReceipts, 100000);
  if (!rawReceipts) return null;
  const rewardReceipts = [];
  const seenReceiptIds = new Set();
  let uniqueGranted = false;
  let previousDay = 0;
  for (const raw of rawReceipts) {
    const receipt = snapshotReceipt(
      raw, seed, uniqueGranted, accountId, rewardReceipts.length + 1,
    );
    if (!receipt) return null;
    if (seenReceiptIds.has(receipt.receiptId)) return null;
    seenReceiptIds.add(receipt.receiptId);
    if (receipt.canonicalDay <= previousDay || receipt.canonicalDay > canonicalDay) return null;
    previousDay = receipt.canonicalDay;
    if (receipt.grantedDropId === UNIQUE_DROP_ID) uniqueGranted = true;
    rewardReceipts.push(receipt);
  }
  if (uniqueGranted !== uniqueDropGranted) return null;
  // saveRevision은 원장 커밋 횟수와 1:1이다. 보상 이력이 있는데 revision이
  // 어긋나거나 계정이 바인딩되지 않은 save는 인정하지 않는다.
  if (saveRevision !== rewardReceipts.length) return null;
  if (rewardReceipts.length > 0 && accountId === null) return null;

  const todayReceipt = rewardReceipts.find((r) => r.canonicalDay === canonicalDay) ?? null;
  if (bossDefeated !== (todayReceipt !== null)) return null;

  const drops = snapshotArray(snap.drops, 1);
  if (!drops) return null;
  const expectedDrops = todayReceipt?.grantedDropId ? [todayReceipt.grantedDropId] : [];
  if (drops.length !== expectedDrops.length || drops[0] !== expectedDrops[0]) return null;

  return {
    moduleId,
    version,
    accountId,
    saveRevision,
    dungeonId,
    dayKey,
    canonicalDay,
    highestCanonicalDay,
    seed,
    blueOreMined,
    bossId,
    bossPattern,
    bossDefeated,
    drops,
    dailyCompleted,
    rewardReceipts,
    uniqueDropGranted,
  };
}

export function createOreVeinState(dayKey = 'day_1', seed = 7201, options = undefined) {
  const canonicalDay = canonicalDayOf(dayKey);
  if (canonicalDay === null) return fail('INVALID_DAY_KEY');
  if (!isValidSeed(seed)) return fail('INVALID_SEED');
  // 계정 바인딩: 보상 커밋의 원장 키에 쓰인다. 바인딩 없는 state는
  // 채굴/리셋만 가능하고 defeat 보상은 fail-closed로 막힌다.
  let accountId = null;
  if (options !== undefined) {
    const opts = snapshotFields(options, ['accountId']);
    if (!opts || !isValidAccountId(opts.accountId)) return fail('INVALID_ACCOUNT_ID');
    accountId = opts.accountId;
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    state: {
      moduleId: MODULE_ID,
      version: VERSION,
      accountId,
      saveRevision: 0,
      dungeonId: DUNGEON_ID,
      dayKey,
      canonicalDay,
      highestCanonicalDay: canonicalDay,
      seed,
      blueOreMined: 0,
      bossId: BOSS_ID,
      bossPattern: 'idle',
      bossDefeated: false,
      drops: [],
      dailyCompleted: false,
      rewardReceipts: [],
      uniqueDropGranted: false,
    },
  });
}

// 계약 테스트용 참조 구현. 동기 실행이라 검사-기록 사이가 원자적이지만
// 메모리에만 있어 영속성이 없다 — 실제 호스트는 같은 compare-and-commit
// 의미를 영속 저장소(유일 제약 + 트랜잭션 등)로 구현해야 하며, 이 참조
// 구현을 본편 원장으로 쓰면 안 된다 (verified/applied=false).
export function createOreVeinRewardLedgerReference() {
  const accounts = new Map(); // `${accountId}|${dungeonId}` -> record
  return Object.freeze({
    compareAndCommit(request) {
      const req = snapshotFields(request, [
        'contractId', 'accountId', 'dungeonId', 'bossId', 'dayKey',
        'canonicalDay', 'receiptId', 'expectedSaveRevision',
        'nextSaveRevision', 'grantedDropId', 'roll', 'inventoryGrant', 'saveCommit',
      ]);
      if (!req || req.contractId !== ORE_VEIN_LEDGER_CONTRACT.contractId
        || !isValidAccountId(req.accountId) || req.dungeonId !== DUNGEON_ID
        || req.bossId !== BOSS_ID || canonicalDayOf(req.dayKey) !== req.canonicalDay
        || typeof req.receiptId !== 'string' || !req.receiptId || req.receiptId.length > 128
        || !Number.isSafeInteger(req.expectedSaveRevision) || req.expectedSaveRevision < 0
        || req.nextSaveRevision !== req.expectedSaveRevision + 1) {
        return deepFreeze({ ok: false, reason: 'LEDGER_REQUEST_INVALID' });
      }
      const key = `${req.accountId}|${req.dungeonId}`;
      const record = accounts.get(key)
        ?? { revision: 0, receiptIds: new Set(), dayKeys: new Set(), inventory: [], savedRevision: 0 };
      // compare: 복제 save의 stale revision, 이미 커밋된 receiptId/day는
      // 전부 여기서 막힌다. 아래 기록까지 동기 구간이라 원자적이다.
      if (req.expectedSaveRevision !== record.revision) {
        return deepFreeze({ ok: false, reason: 'SAVE_REVISION_CONFLICT' });
      }
      if (record.receiptIds.has(req.receiptId)) {
        return deepFreeze({ ok: false, reason: 'RECEIPT_ALREADY_COMMITTED' });
      }
      if (record.dayKeys.has(req.dayKey)) {
        return deepFreeze({ ok: false, reason: 'DAY_ALREADY_COMMITTED' });
      }
      // inventory/save 반영까지 같은 동기 구간에서 함께 커밋한다.
      if (req.inventoryGrant !== req.grantedDropId
        || req.saveCommit !== req.nextSaveRevision) {
        return deepFreeze({ ok: false, reason: 'TRANSACTION_FIELDS_MISMATCH' });
      }
      record.receiptIds.add(req.receiptId);
      record.dayKeys.add(req.dayKey);
      if (req.grantedDropId && !record.inventory.includes(req.grantedDropId)) {
        record.inventory.push(req.grantedDropId);
      }
      record.revision = req.nextSaveRevision;
      record.savedRevision = req.nextSaveRevision;
      accounts.set(key, record);
      return deepFreeze({
        ok: true,
        committed: true,
        inventoryCommitted: true,
        saveCommitted: true,
        grantedDropId: req.grantedDropId,
        accountId: req.accountId,
        dungeonId: req.dungeonId,
        dayKey: req.dayKey,
        receiptId: req.receiptId,
        previousRevision: req.expectedSaveRevision,
        committedRevision: req.nextSaveRevision,
      });
    },
  });
}

// 호스트 원장 포트 호출 + 결과 대조. 어떤 실패든 null을 반환해 무지급으로
// 이어진다. 포트는 호스트 코드이므로 메서드는 한 번만 읽어 한 번만 부른다.
function commitRewardToLedger(ports, request) {
  const portsSnap = snapshotFields(ports, ['rewardLedger'], { requireAll: false });
  if (!portsSnap || portsSnap.rewardLedger === undefined || portsSnap.rewardLedger === null) {
    return { ok: false, reason: 'REWARD_LEDGER_REQUIRED' };
  }
  const ledger = portsSnap.rewardLedger;
  if (typeof ledger !== 'object' && typeof ledger !== 'function') {
    return { ok: false, reason: 'REWARD_LEDGER_REQUIRED' };
  }
  let commit;
  try {
    commit = ledger.compareAndCommit;
  } catch {
    return { ok: false, reason: 'LEDGER_COMMIT_FAILED' };
  }
  if (typeof commit !== 'function') return { ok: false, reason: 'REWARD_LEDGER_REQUIRED' };
  let result;
  try {
    result = commit.call(ledger, deepFreeze({ ...request }));
  } catch {
    return { ok: false, reason: 'LEDGER_COMMIT_FAILED' };
  }
  // 비동기 반환은 atomic 계약 위반: 커밋 여부를 알 수 없으므로 무지급.
  if (result !== null && (typeof result === 'object' || typeof result === 'function')
    && typeof result.then === 'function') {
    return { ok: false, reason: 'LEDGER_COMMIT_FAILED' };
  }
  const res = snapshotFields(result, [
    'ok', 'committed', 'inventoryCommitted', 'saveCommitted', 'grantedDropId', 'accountId', 'dungeonId', 'dayKey', 'receiptId',
    'previousRevision', 'committedRevision', 'reason',
  ], { requireAll: false });
  if (!res || res.ok !== true) {
    const reason = res && typeof res.reason === 'string' && res.reason
      ? 'LEDGER_COMMIT_REJECTED' : 'LEDGER_COMMIT_FAILED';
    return { ok: false, reason, ledgerReason: res?.reason };
  }
  if (res.committed !== true || res.inventoryCommitted !== true
    || res.saveCommitted !== true || res.grantedDropId !== request.grantedDropId
    || res.accountId !== request.accountId
    || res.dungeonId !== request.dungeonId || res.dayKey !== request.dayKey
    || res.receiptId !== request.receiptId
    || res.previousRevision !== request.expectedSaveRevision
    || res.committedRevision !== request.nextSaveRevision) {
    return { ok: false, reason: 'LEDGER_COMMIT_MISMATCH' };
  }
  return { ok: true };
}

export function stepOreVein(state, input, ports = undefined) {
  const snap = snapshotState(state);
  if (!snap) return fail('INVALID_STATE');
  const inputSnap = snapshotFields(input, ['action', 'dayKey', 'hostReceipt'], { requireAll: false });
  if (!inputSnap) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const { action } = inputSnap;
  const events = [];
  let receipt = null;

  const next = {
    ...snap,
    drops: [...snap.drops],
    rewardReceipts: snap.rewardReceipts.map((r) => ({ ...r })),
  };

  if (action === 'daily_reset') {
    const newDay = canonicalDayOf(inputSnap.dayKey);
    if (newDay === null) return fail('INVALID_DAY_KEY');
    if (newDay === snap.canonicalDay) return fail('ALREADY_RESET_TODAY');
    // Monotonic canonical day: resetting backwards (e.g. day_2 -> day_1)
    // can never reopen an already-rewarded day.
    if (newDay < snap.highestCanonicalDay) return fail('DAY_REGRESSION_BLOCKED');
    next.dayKey = inputSnap.dayKey;
    next.canonicalDay = newDay;
    next.highestCanonicalDay = newDay;
    next.blueOreMined = 0;
    next.bossPattern = 'idle';
    next.bossDefeated = false;
    next.drops = [];
    next.dailyCompleted = false;
    // rewardReceipts and uniqueDropGranted persist across resets: they are
    // the durable record that blocks re-grants and duplicate uniques.
    events.push(`ORE_VEIN_RESET:${next.dayKey}`);
  } else if (action === 'mine_blue_ore') {
    if (snap.blueOreMined >= MAX_BLUE_ORE_NODES) return fail('ORE_NODES_DEPLETED');
    next.blueOreMined = snap.blueOreMined + 1;
    events.push(`BLUE_ORE_MINED:${next.blueOreMined}`);
  } else if (action === 'boss_slam_telegraph') {
    if (snap.bossDefeated) return fail('BOSS_ALREADY_DEFEATED');
    next.bossPattern = 'pickaxe_slam_telegraph';
    events.push('PICKAXE_SLAM_TELEGRAPH');
  } else if (action === 'defeat_boss') {
    if (snap.dailyCompleted || snap.bossDefeated) return fail('DAILY_LIMIT_REACHED');
    // The host must present its defeat receipt for this exact day and
    // canonical dungeon/boss; a stale-day or replayed receipt grants
    // nothing.
    if (inputSnap.hostReceipt === undefined || inputSnap.hostReceipt === null) {
      return fail('HOST_RECEIPT_REQUIRED');
    }
    const host = snapshotFields(
      inputSnap.hostReceipt,
      ['receiptId', 'accountId', 'dungeonId', 'bossId', 'dayKey', 'expectedSaveRevision'],
    );
    if (!host || typeof host.receiptId !== 'string' || !host.receiptId || host.receiptId.length > 128) {
      return fail('INVALID_HOST_RECEIPT');
    }
    if (snap.accountId === null || host.accountId !== snap.accountId) {
      return fail('HOST_RECEIPT_ACCOUNT_MISMATCH');
    }
    if (host.expectedSaveRevision !== snap.saveRevision) {
      return fail('SAVE_REVISION_CONFLICT');
    }
    if (host.dayKey !== snap.dayKey) return fail('HOST_RECEIPT_DAY_MISMATCH');
    if (host.dungeonId !== DUNGEON_ID) return fail('HOST_RECEIPT_DUNGEON_MISMATCH');
    if (host.bossId !== BOSS_ID) return fail('HOST_RECEIPT_BOSS_MISMATCH');
    if (snap.rewardReceipts.some((r) => r.receiptId === host.receiptId)) {
      return fail('HOST_RECEIPT_REPLAYED');
    }

    const roll = uniqueDropRoll(snap.seed, snap.dayKey);
    const rolledDrop = roll < UNIQUE_DROP_RATE;
    const grantedDropId = rolledDrop && !snap.uniqueDropGranted ? UNIQUE_DROP_ID : null;
    // 지급 확정 전 영속 원장 atomic compare-and-commit. 복제된 초기 save가
    // 같은 receiptId로 다시 와도 원장의 revision/receipt/day 검사가 막고,
    // 실패/롤백이면 여기서 무지급으로 끝난다 (state 무변경, DROP 없음).
    const commit = commitRewardToLedger(ports, {
      contractId: ORE_VEIN_LEDGER_CONTRACT.contractId,
      accountId: snap.accountId,
      dungeonId: DUNGEON_ID,
      bossId: BOSS_ID,
      dayKey: snap.dayKey,
      canonicalDay: snap.canonicalDay,
      receiptId: host.receiptId,
      expectedSaveRevision: snap.saveRevision,
      nextSaveRevision: snap.saveRevision + 1,
      grantedDropId,
      roll,
      inventoryGrant: grantedDropId,
      saveCommit: snap.saveRevision + 1,
    });
    if (!commit.ok) return fail(commit.reason, commit.ledgerReason);
    receipt = {
      receiptId: host.receiptId,
      accountId: snap.accountId,
      dungeonId: DUNGEON_ID,
      bossId: BOSS_ID,
      dayKey: snap.dayKey,
      canonicalDay: snap.canonicalDay,
      seed: snap.seed,
      roll,
      grantedDropId,
      saveRevision: snap.saveRevision + 1,
    };
    next.saveRevision = snap.saveRevision + 1;
    next.bossDefeated = true;
    next.dailyCompleted = true;
    next.bossPattern = 'defeated';
    next.drops = grantedDropId ? [grantedDropId] : [];
    next.rewardReceipts = [...next.rewardReceipts, receipt];
    next.uniqueDropGranted = snap.uniqueDropGranted || grantedDropId !== null;
    events.push('ORE_VEIN_BOSS_DEFEATED');
    if (grantedDropId) {
      events.push(`DROP:${grantedDropId}`);
    } else if (rolledDrop) {
      // Rolled the unique again on a later day: already owned, never a
      // second copy.
      events.push(`UNIQUE_DROP_ALREADY_GRANTED:${UNIQUE_DROP_ID}`);
    }
  } else {
    return fail('INVALID_ACTION');
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    events,
    receipt,
    state: next,
  });
}
