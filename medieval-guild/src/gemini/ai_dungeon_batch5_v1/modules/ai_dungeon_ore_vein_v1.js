// ai_dungeon_ore_vein_v1 v1.6.0 — 반복 던전 순수 모듈 (본편 미배선)
// v1.6.0 (#780 P0): durableStore.write()가 false/예외인데 blob은 이미
//   저장돼 readback revision 1이 잔존하고, 호출자는 실패로 알아 재시도가
//   영구 conflict가 되던 경로를 차단한다. write/CAS 반환값만으로 확정하지
//   않고 커밋 직후 readback 증거로 세 가지를 구분한다:
//   confirmed(readback이 쓴 payload/receipt를 증명 -> 복원 동기화 후
//   정확히 1회 지급), not_committed(readback이 커밋 전 상태임을 증명 ->
//   안전 재시도 가능), indeterminate(readback이 어느 쪽도 증명 못 함 ->
//   무조건 재시도/재지급 금지, 원장 잠금 후 readback 해소 시에만 정확히
//   같은 요청의 복원 또는 recoverOreVeinRewardState로 동기화).
//   다중 writer 원자성은 durableStore.compareAndWrite(expected,next)
//   원자 CAS가 있을 때만 보장되며, legacy read/write는 단일 writer 전용이다.
//   실제 durable host CAS와 오두막 소비+save 원자 연동은 별도 미검증이며
//   가짜 PASS로 치지 않는다. 지급 확률(35%)·정본 정책 무변경,
//   verified/applied=false 유지.
export const MODULE_ID = 'ai_dungeon_ore_vein_v1';
export const VERSION = '1.6.0';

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
  readback: 'ports.rewardLedger.readback({accountId,dungeonId}) -> '
    + '{ ok:true, accountId, dungeonId, revision, savedRevision, receiptIds, dayKeys, inventory } '
    + 'canonical requery after commit/restart; mismatch or missing = recovery HOLD, never re-grant',
  // 커밋 결과는 세 가지뿐이며 반환값이 아니라 readback 증거가 결정한다.
  commitOutcomes: Object.freeze(['confirmed', 'not_committed', 'indeterminate']),
  // 참조 원장의 durableStore 명시 계약: read()는 string|null(빈 저장소)만,
  // write(string)는 동기 성공 시 정확히 true만 반환해야 한다. 다만
  // false/undefined/예외인데 blob이 이미 저장된 모호한 결과는 실패로
  // 단정하지 않는다: 직후 readback이 쓴 payload(또는 receipt/day/
  // inventory 증거)를 보이면 confirmed로 복원 동기화하고, 커밋 전
  // payload를 보이면 not_committed(안전 재시도), 손상/읽기 실패/제3의
  // 상태라 어느 쪽도 증명 못 하면 indeterminate로 잠근다. Promise 등
  // 비동기 반환은 동기 계약 위반이며, 호스트는 지연 착지를 보장 없이
  // 남겨선 안 된다 (그럴 수 있으면 원자 CAS/트랜잭션이 필수다).
  durableStore: 'synchronous {read()->string|null, write(string)->true}; '
    + 'ambiguous write return is decided by immediate readback proof: '
    + 'landed payload = confirmed+recovered sync, pre-commit payload = '
    + 'not_committed (safe retry), unprovable = indeterminate (locked, '
    + 'never unconditional retry or re-grant)',
  // 다중 writer 원자성: compareAndWrite(expectedRaw, nextPayload)는
  // 현재 blob이 expectedRaw와 같을 때만 한 원자 연산으로 교체하고
  // 정확히 true, 다르면 아무것도 쓰지 않고 정확히 false를 반환해야
  // 한다. false인데 저장된 경우도 readback 증거가 우선한다. CAS가 없는
  // legacy read/write 참조 원장은 단일 writer 전용이며, 동시 writer의
  // lost-update를 막지 못한다.
  atomicCas: 'durableStore.compareAndWrite(expectedRaw, nextPayload)->true|false '
    + 'atomic swap required for multi-writer; legacy read/write is single-writer only',
  // 미확정 복원: indeterminate 뒤에는 같은 요청을 무조건 재전송해
  // 재지급받지 않는다. readback이 해소되면 정확히 같은 요청 1회만
  // recovered로 확정되거나, 재시작 후에는 recoverOreVeinRewardState가
  // readback 증거(revision+1, receipt/day prefix, inventory)로 state를
  // 동기화한다 (DROP 이벤트 재발행 없음, 이미 복원된 state는 재지급 불가).
  recovery: 'indeterminate -> readback reconciliation first; exact-request '
    + 'recovered confirm once, or recoverOreVeinRewardState(state, {hostReceipt}, ports) '
    + 'with readback proof; no DROP re-emission, no unconditional re-grant',
  // 미검증 범위 명시: 참조 원장 통과는 실제 호스트 영속 CAS나 오두막
  // 소비+save 원자 연동의 검증이 아니다.
  unverified: Object.freeze([
    'real durable host CAS (DB unique/transaction)',
    'legacy read/write multi-writer atomicity (compareAndWrite CAS required)',
    'cabin receipt consumption + save atomic integration',
    'real-device / main wiring',
  ]),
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

function fail(reason, ledgerReason = undefined, extras = undefined) {
  return deepFreeze({
    ok: false, moduleId: MODULE_ID, version: VERSION, reason,
    ...(typeof ledgerReason === 'string' && ledgerReason ? { ledgerReason } : {}),
    ...(extras && typeof extras === 'object' ? extras : {}),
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
export function createOreVeinRewardLedgerReference(durableStore = undefined) {
  // durableStore: 동기 {read()->string|null, write(string)->true} 또는
  // 원자 {read(), compareAndWrite(expectedRaw,next)->true|false} 주입 시
  // 커밋마다 영속화하고 새 인스턴스가 복원한다 (재시작/재접속 시뮬레이션).
  // 없으면 메모리 전용 계약 테스트용이다. 손상된 영속 데이터는 빈 원장으로
  // 시작하지 않고 corrupt로 표시돼 커밋/readback 모두 fail-closed다.
  let accounts = new Map(); // `${accountId}|${dungeonId}` -> record
  let corrupt = false;
  let lastRaw = null; // 마지막으로 검증한 durable blob 원문 (CAS expected)
  // 미확정 커밋: write 결과가 모호하고 readback이 착지/미착지를 증명하지
  // 못한 상태. 해소될 때까지 모든 커밋을 잠가 덮어쓰기·재지급을 막는다.
  let pending = null; // {payload, previousPayload, info}
  // 착지가 readback으로 증명됐지만 호출자에게 아직 확정 응답을 주지 못한
  // 커밋. 정확히 같은 요청의 재시도 1회만 recovered로 확정되고, 다른
  // 커밋은 복원 완료 전까지 LEDGER_RECOVERY_REQUIRED로 잠긴다.
  let unacknowledged = null; // info
  let inFlight = false; // store 콜백 재진입 가드
  const cloneAccounts = (src) => new Map([...src.entries()].map(([k, r]) => [k, {
    revision: r.revision, savedRevision: r.savedRevision,
    receiptIds: new Set(r.receiptIds), dayKeys: new Set(r.dayKeys),
    inventory: [...r.inventory],
  }]));
  const serialize = (src) => JSON.stringify([...src.entries()].map(([k, r]) => [k, {
    revision: r.revision, savedRevision: r.savedRevision,
    receiptIds: [...r.receiptIds], dayKeys: [...r.dayKeys], inventory: [...r.inventory],
  }]));
  // 영속 payload 엄격 검증: 구조가 조금이라도 어긋나면 null(손상).
  const parseStore = (raw) => {
    if (raw === null) return new Map();
    if (typeof raw !== 'string' || !raw) return null;
    let rows;
    try { rows = JSON.parse(raw); } catch { return null; }
    if (!Array.isArray(rows)) return null;
    const out = new Map();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2) return null;
      const [key, r] = row;
      if (typeof key !== 'string' || out.has(key)) return null;
      const sep = key.lastIndexOf('|');
      if (sep <= 0 || key.slice(sep + 1) !== DUNGEON_ID
        || !isValidAccountId(key.slice(0, sep))) return null;
      if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
      if (!Number.isSafeInteger(r.revision) || r.revision < 0
        || r.savedRevision !== r.revision) return null;
      if (!Array.isArray(r.receiptIds) || !Array.isArray(r.dayKeys)
        || !Array.isArray(r.inventory)) return null;
      if (r.receiptIds.length !== r.revision || r.dayKeys.length !== r.revision) return null;
      if (r.receiptIds.some((x) => typeof x !== 'string' || !x || x.length > 128)
        || new Set(r.receiptIds).size !== r.receiptIds.length) return null;
      let prevDay = 0;
      for (const d of r.dayKeys) {
        const day = canonicalDayOf(d);
        if (day === null || day <= prevDay) return null;
        prevDay = day;
      }
      if (r.inventory.length > 1
        || r.inventory.some((x) => x !== UNIQUE_DROP_ID)) return null;
      out.set(key, {
        revision: r.revision, savedRevision: r.savedRevision,
        receiptIds: new Set(r.receiptIds), dayKeys: new Set(r.dayKeys),
        inventory: [...r.inventory],
      });
    }
    return out;
  };
  const getStoreFn = (method) => {
    try {
      if (!durableStore || (typeof durableStore !== 'object' && typeof durableStore !== 'function')) {
        return { ok: false, fn: null };
      }
      const fn = durableStore[method];
      return { ok: true, fn: typeof fn === 'function' ? fn : null, present: fn !== undefined };
    } catch { return { ok: false, fn: null }; }
  };
  const callStoreFn = (fn, args) => {
    try {
      const out = fn.apply(durableStore, args);
      if (out !== null && (typeof out === 'object' || typeof out === 'function')) {
        const thenDesc = Object.getOwnPropertyDescriptor(out, 'then');
        if (thenDesc && !('value' in thenDesc)) return { ok: false };
        if (typeof out.then === 'function') return { ok: false }; // 비동기 금지
      }
      return { ok: true, value: out };
    } catch { return { ok: false }; }
  };
  const callStore = (method, args = []) => {
    const got = getStoreFn(method);
    if (!got.ok || !got.fn) return { ok: false };
    return callStoreFn(got.fn, args);
  };
  // 정본 재조회 1회: raw + 엄격 검증된 parsed + canonical 직렬화.
  const readParsed = () => {
    const read = callStore('read');
    if (!read.ok) return { ok: false };
    const parsed = parseStore(read.value);
    if (!parsed) return { ok: false, raw: read.value };
    return { ok: true, raw: read.value, parsed, canonical: serialize(parsed) };
  };
  // 이 커밋이 원장에 착지했다는 증거: expected 위치에 정확히 이
  // receipt/day가 있고 revision이 그 이상이며 inventory가 일치한다.
  const commitProof = (parsed, info) => {
    const record = parsed.get(`${info.accountId}|${DUNGEON_ID}`);
    if (!record || record.revision < info.nextSaveRevision) return false;
    if ([...record.receiptIds][info.expectedSaveRevision] !== info.receiptId) return false;
    if ([...record.dayKeys][info.expectedSaveRevision] !== info.dayKey) return false;
    if (info.grantedDropId !== null
      && record.inventory.filter((x) => x === info.grantedDropId).length !== 1) return false;
    return true;
  };
  const sameCommit = (req, info) => req.accountId === info.accountId
    && req.dayKey === info.dayKey && req.receiptId === info.receiptId
    && req.expectedSaveRevision === info.expectedSaveRevision
    && req.nextSaveRevision === info.nextSaveRevision
    && req.grantedDropId === info.grantedDropId;
  // 정본 재조회: durableStore가 있으면 매 커밋/readback 전에 다시 읽어
  // 검증된 상태만 채택한다. 손상이면 corrupt로 잠근다.
  const refresh = () => {
    if (!durableStore) return !corrupt;
    const read = readParsed();
    if (!read.ok) { corrupt = true; return false; }
    accounts = read.parsed;
    lastRaw = read.raw;
    corrupt = false;
    return true;
  };
  // 미확정 커밋 해소 시도. readback 증거로만 판정한다:
  // 착지 증명 -> unacknowledged로 동기화, 미착지 증명 -> 잠금 해제,
  // 그 외(손상/읽기 실패/제3의 상태) -> indeterminate 유지.
  const resolvePending = () => {
    if (!pending) return 'none';
    const read = readParsed();
    if (!read.ok) return 'indeterminate';
    if (read.canonical === pending.payload || commitProof(read.parsed, pending.info)) {
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      unacknowledged = pending.info;
      pending = null;
      return 'landed';
    }
    if (read.canonical === pending.previousPayload) {
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      pending = null;
      return 'not_committed';
    }
    return 'indeterminate';
  };
  const notCommitted = (reason, retryable) => deepFreeze({
    ok: false, reason, outcome: 'not_committed', commitOutcome: 'not_committed',
    retryable, recoveryRequired: false, recovered: false,
  });
  const indeterminate = (info) => deepFreeze({
    ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE',
    outcome: 'indeterminate', commitOutcome: 'indeterminate',
    retryable: false, recoveryRequired: true, recovered: false,
    accountId: info.accountId, dungeonId: DUNGEON_ID, dayKey: info.dayKey,
    receiptId: info.receiptId, previousRevision: info.expectedSaveRevision,
    pendingRevision: info.nextSaveRevision,
  });
  const confirmed = (req, recovered) => deepFreeze({
    ok: true,
    committed: true,
    inventoryCommitted: true,
    saveCommitted: true,
    outcome: 'confirmed',
    commitOutcome: 'confirmed',
    recovered,
    retryable: false,
    recoveryRequired: false,
    grantedDropId: req.grantedDropId,
    accountId: req.accountId,
    dungeonId: req.dungeonId,
    dayKey: req.dayKey,
    receiptId: req.receiptId,
    previousRevision: req.expectedSaveRevision,
    committedRevision: req.nextSaveRevision,
  });
  // 영속화 + 확정 판정. write/CAS 반환값은 증거가 아니다:
  // - readback이 쓴 payload/착지 증거를 보이면 confirmed (false/예외인데
  //   저장된 경우도 복원 동기화해 정확히 1회만 확정한다)
  // - readback이 커밋 전 payload를 보이면 not_committed (안전 재시도)
  // - 원자 CAS가 false이고 readback이 제3의(동시 writer) 상태면
  //   not_committed CAS 충돌로 최신 상태에 동기화한다 (lost-update 금지)
  // - 그 외에는 indeterminate로 잠그고 덮어쓰지 않는다
  const persist = (snapshot, info) => {
    if (!durableStore) return { outcome: 'confirmed', recovered: false };
    const payload = serialize(accounts);
    const previousPayload = serialize(snapshot);
    const cas = getStoreFn('compareAndWrite');
    if (!cas.ok) {
      accounts = snapshot;
      return { outcome: 'not_committed', reason: 'LEDGER_PERSIST_FAILED', retryable: true };
    }
    let mode;
    let written;
    if (cas.present) {
      if (!cas.fn) {
        accounts = snapshot;
        return { outcome: 'not_committed', reason: 'LEDGER_PERSIST_FAILED', retryable: true };
      }
      mode = 'cas';
      written = callStoreFn(cas.fn, [lastRaw, payload]);
    } else {
      mode = 'write';
      written = callStore('write', [payload]);
    }
    const cleanReturn = written.ok && written.value === true;
    const read = readParsed();
    if (read.ok && (read.canonical === payload || commitProof(read.parsed, info))) {
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      return { outcome: 'confirmed', recovered: !cleanReturn || read.canonical !== payload };
    }
    if (read.ok && read.canonical === previousPayload) {
      accounts = snapshot;
      lastRaw = read.raw;
      return { outcome: 'not_committed', reason: 'LEDGER_PERSIST_FAILED', retryable: true };
    }
    if (mode === 'cas' && written.ok && written.value === false && read.ok) {
      // 원자 CAS 불일치: 동시 writer의 상태를 덮지 않고 그쪽에 동기화한다.
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      return { outcome: 'not_committed', reason: 'LEDGER_CAS_CONFLICT', retryable: false };
    }
    pending = { payload, previousPayload, info };
    accounts = snapshot;
    return { outcome: 'indeterminate' };
  };
  if (durableStore) refresh();
  const commitInner = (req) => {
    // 미확정/미확인 커밋이 있으면 새 커밋보다 복원이 먼저다.
    if (pending && resolvePending() === 'indeterminate') {
      return indeterminate(pending.info);
    }
    if (unacknowledged) {
      if (!sameCommit(req, unacknowledged)) {
        return deepFreeze({
          ok: false, reason: 'LEDGER_RECOVERY_REQUIRED',
          outcome: 'indeterminate', commitOutcome: 'indeterminate',
          retryable: false, recoveryRequired: true, recovered: false,
          pendingReceiptId: unacknowledged.receiptId,
        });
      }
      // 정확히 같은 요청: 착지 증거를 다시 확인한 뒤 1회만 확정한다.
      if (durableStore) {
        const read = readParsed();
        if (!read.ok || !commitProof(read.parsed, unacknowledged)) {
          return indeterminate(unacknowledged);
        }
        accounts = read.parsed;
        lastRaw = read.raw;
        corrupt = false;
      }
      unacknowledged = null;
      return confirmed(req, true);
    }
    // 손상된 영속 기록 위에서는 어떤 기록도 하지 않는다 (fail-closed).
    if (!refresh()) return notCommitted('LEDGER_STORE_CORRUPT', false);
    const key = `${req.accountId}|${req.dungeonId}`;
    const existing = accounts.get(key);
    const record = existing
      ? cloneAccounts(new Map([[key, existing]])).get(key)
      : { revision: 0, receiptIds: new Set(), dayKeys: new Set(), inventory: [], savedRevision: 0 };
    // compare: 복제 save의 stale revision, 이미 커밋된 receiptId/day는
    // 전부 여기서 막힌다. 아래 기록까지 동기 구간이라 원자적이다.
    if (req.expectedSaveRevision !== record.revision) {
      return notCommitted('SAVE_REVISION_CONFLICT', false);
    }
    if (record.receiptIds.has(req.receiptId)) {
      return notCommitted('RECEIPT_ALREADY_COMMITTED', false);
    }
    if (record.dayKeys.has(req.dayKey)) {
      return notCommitted('DAY_ALREADY_COMMITTED', false);
    }
    if (req.inventoryGrant !== req.grantedDropId
      || req.saveCommit !== req.nextSaveRevision) {
      return notCommitted('TRANSACTION_FIELDS_MISMATCH', false);
    }
    // 커밋 전 스냅샷: 미착지가 증명되면 기존 inventory 포함 전체가
    // 그대로다 (부분 기록·기존 아이템 삭제 금지).
    const snapshot = cloneAccounts(accounts);
    record.receiptIds.add(req.receiptId);
    record.dayKeys.add(req.dayKey);
    if (req.grantedDropId && !record.inventory.includes(req.grantedDropId)) {
      record.inventory.push(req.grantedDropId);
    }
    record.revision = req.nextSaveRevision;
    record.savedRevision = req.nextSaveRevision;
    accounts.set(key, record);
    const info = {
      accountId: req.accountId, dayKey: req.dayKey, receiptId: req.receiptId,
      expectedSaveRevision: req.expectedSaveRevision,
      nextSaveRevision: req.nextSaveRevision, grantedDropId: req.grantedDropId,
    };
    const result = persist(snapshot, info);
    if (result.outcome === 'confirmed') return confirmed(req, result.recovered);
    if (result.outcome === 'indeterminate') return indeterminate(info);
    return notCommitted(result.reason, result.retryable);
  };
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
        return notCommitted('LEDGER_REQUEST_INVALID', false);
      }
      // store 콜백이 같은 원장으로 재진입하면 stale 상태로 커밋하지 않는다.
      if (inFlight) return notCommitted('LEDGER_COMMIT_IN_PROGRESS', true);
      inFlight = true;
      try {
        return commitInner(req);
      } finally {
        inFlight = false;
      }
    },
    readback(query) {
      const q = snapshotFields(query, ['accountId', 'dungeonId']);
      if (!q || !isValidAccountId(q.accountId) || q.dungeonId !== DUNGEON_ID) {
        return deepFreeze({ ok: false, reason: 'READBACK_QUERY_INVALID',
          outcome: 'not_committed', commitOutcome: 'not_committed' });
      }
      if (inFlight) {
        return deepFreeze({ ok: false, reason: 'LEDGER_COMMIT_IN_PROGRESS',
          outcome: 'indeterminate', commitOutcome: 'indeterminate',
          recoveryRequired: true });
      }
      // 미확정 커밋은 readback으로 먼저 해소한다. 해소 전에는 revision을
      // 확정값처럼 보여주지 않는다.
      if (pending && resolvePending() === 'indeterminate') {
        return indeterminate(pending.info);
      }
      if (!pending && !refresh()) {
        return deepFreeze({ ok: false, reason: 'LEDGER_STORE_CORRUPT',
          outcome: 'indeterminate', commitOutcome: 'indeterminate',
          recoveryRequired: true });
      }
      const record = accounts.get(`${q.accountId}|${q.dungeonId}`);
      const recovery = unacknowledged
        ? { outcome: 'indeterminate', commitOutcome: 'indeterminate',
          recoveryRequired: true, pendingReceiptId: unacknowledged.receiptId }
        : { outcome: 'confirmed', commitOutcome: 'confirmed', recoveryRequired: false };
      if (!record) {
        return deepFreeze({ ok: true, accountId: q.accountId, dungeonId: q.dungeonId,
          revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [],
          ...recovery });
      }
      return deepFreeze({ ok: true, accountId: q.accountId, dungeonId: q.dungeonId,
        revision: record.revision, savedRevision: record.savedRevision,
        receiptIds: [...record.receiptIds], dayKeys: [...record.dayKeys],
        inventory: [...record.inventory], ...recovery });
    },
  });
}

// 호스트 receipt 검증 (defeat/recovery 공용). state snapshot 기준으로만
// 대조하며, replay 여부는 호출자가 구분한다.
function validateHostReceipt(snap, rawHostReceipt) {
  if (rawHostReceipt === undefined || rawHostReceipt === null) {
    return { reason: 'HOST_RECEIPT_REQUIRED' };
  }
  const host = snapshotFields(
    rawHostReceipt,
    ['receiptId', 'accountId', 'dungeonId', 'bossId', 'dayKey', 'expectedSaveRevision'],
  );
  if (!host || typeof host.receiptId !== 'string' || !host.receiptId || host.receiptId.length > 128) {
    return { reason: 'INVALID_HOST_RECEIPT' };
  }
  if (snap.accountId === null || host.accountId !== snap.accountId) {
    return { reason: 'HOST_RECEIPT_ACCOUNT_MISMATCH' };
  }
  if (host.expectedSaveRevision !== snap.saveRevision) {
    return { reason: 'SAVE_REVISION_CONFLICT' };
  }
  if (host.dayKey !== snap.dayKey) return { reason: 'HOST_RECEIPT_DAY_MISMATCH' };
  if (host.dungeonId !== DUNGEON_ID) return { reason: 'HOST_RECEIPT_DUNGEON_MISMATCH' };
  if (host.bossId !== BOSS_ID) return { reason: 'HOST_RECEIPT_BOSS_MISMATCH' };
  return { host };
}

function ledgerFromPorts(ports) {
  const portsSnap = snapshotFields(ports, ['rewardLedger'], { requireAll: false });
  const ledger = portsSnap?.rewardLedger;
  if (!ledger || (typeof ledger !== 'object' && typeof ledger !== 'function')) return null;
  return ledger;
}

// 원장 readback 1회 호출 + 엄격 검증. 실패는 확정/미확정을 구분해
// 돌려준다: 원장이 indeterminate라고 명시하면 그 사유를 그대로 살리고,
// 그 외 손상/불일치는 증거가 없으므로 indeterminate HOLD다.
function callLedgerReadback(ledger, accountId) {
  let fn;
  try { fn = ledger.readback; } catch {
    return { ok: false, reason: 'LEDGER_READBACK_FAILED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  if (typeof fn !== 'function') {
    return { ok: false, reason: 'LEDGER_READBACK_REQUIRED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  let result;
  try { result = fn.call(ledger, deepFreeze({ accountId, dungeonId: DUNGEON_ID })); }
  catch {
    return { ok: false, reason: 'LEDGER_READBACK_FAILED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  if (isThenable(result)) {
    return { ok: false, reason: 'LEDGER_READBACK_FAILED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  const parsed = parseReadbackResult(result, accountId);
  if (parsed) return { ok: true, parsed };
  const res = snapshotFields(result, ['ok', 'reason', 'outcome', 'commitOutcome'],
    { requireAll: false });
  const ledgerReason = res && typeof res.reason === 'string'
    && /^[A-Z][A-Z0-9_]*$/.test(res.reason) ? res.reason : undefined;
  return {
    ok: false,
    reason: ledgerReason ?? 'LEDGER_READBACK_MISMATCH',
    ledgerReason,
    commitOutcome: 'indeterminate',
    recoveryRequired: true,
  };
}

// 정본 재조회: 커밋 직후/재시작 후 호스트 원장 readback을 대조한다.
// then getter 예외·비동기·필드 불일치는 전부 HOLD(ok:false)로 격리하고,
// 미확정 커밋이 남아 있으면 recoveryRequired로 구분해 보여준다.
export function readOreVeinLedgerState(ports, accountId) {
  if (!isValidAccountId(accountId)) return fail('INVALID_ACCOUNT_ID');
  const ledger = ledgerFromPorts(ports);
  if (!ledger) return fail('REWARD_LEDGER_REQUIRED');
  const read = callLedgerReadback(ledger, accountId);
  if (!read.ok) {
    return fail(read.reason, read.ledgerReason, {
      commitOutcome: read.commitOutcome, recoveryRequired: true, retryable: false,
    });
  }
  const { parsed } = read;
  return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION,
    accountId, dungeonId: DUNGEON_ID, revision: parsed.revision,
    receiptIds: parsed.receiptIds, dayKeys: parsed.dayKeys,
    inventory: parsed.inventory,
    commitOutcome: parsed.recoveryRequired ? 'indeterminate' : 'confirmed',
    recoveryRequired: parsed.recoveryRequired,
    ...(parsed.pendingReceiptId ? { pendingReceiptId: parsed.pendingReceiptId } : {}),
    verified: false, applied: false });
}

// 재시작/응답 유실 후 readback 복원 동기화. 무조건 재지급이 아니다:
// readback이 revision+1, 기존 receipt/day prefix, 이번 receipt/day,
// inventory까지 정확히 증명할 때만 state를 그 커밋으로 동기화하며
// DROP 이벤트를 재발행하지 않는다 (inventory는 원장에 이미 1회 커밋됨).
// readback이 미착지를 증명하면 not_committed(안전 재시도), 그 외에는
// indeterminate HOLD로 어떤 지급도 하지 않는다.
export function recoverOreVeinRewardState(state, input, ports = undefined) {
  const snap = snapshotState(state);
  if (!snap) return fail('INVALID_STATE');
  const inputSnap = snapshotFields(input, ['hostReceipt'], { requireAll: false });
  if (!inputSnap) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const { host, reason } = validateHostReceipt(snap, inputSnap.hostReceipt);
  if (!host) return fail(reason);
  if (snap.rewardReceipts.some((r) => r.receiptId === host.receiptId)) {
    return fail('REWARD_ALREADY_RECOVERED', undefined, {
      commitOutcome: 'confirmed', recovered: false, retryable: false,
      recoveryRequired: false,
    });
  }
  if (snap.dailyCompleted || snap.bossDefeated) return fail('DAILY_LIMIT_REACHED');
  const ledger = ledgerFromPorts(ports);
  if (!ledger) return fail('REWARD_LEDGER_REQUIRED');
  const read = callLedgerReadback(ledger, snap.accountId);
  if (!read.ok) {
    return fail(read.reason, read.ledgerReason, {
      commitOutcome: 'indeterminate', recoveryRequired: true, retryable: false,
      recovered: false,
    });
  }
  const rb = read.parsed;
  const prefixReceipts = snap.rewardReceipts.map((r) => r.receiptId);
  const prefixDays = snap.rewardReceipts.map((r) => r.dayKey);
  const prefixMatches = (count) => rb.receiptIds.slice(0, count).join('\n') === prefixReceipts.join('\n')
    && rb.dayKeys.slice(0, count).join('\n') === prefixDays.join('\n');
  // 미착지 증명: revision 그대로 + prefix 일치 + 이번 receipt/day 없음.
  if (rb.revision === snap.saveRevision && prefixMatches(snap.saveRevision)
    && !rb.receiptIds.includes(host.receiptId) && !rb.dayKeys.includes(snap.dayKey)) {
    return fail('LEDGER_COMMIT_NOT_COMMITTED', undefined, {
      commitOutcome: 'not_committed', recovered: false, retryable: true,
      recoveryRequired: false,
    });
  }
  const roll = uniqueDropRoll(snap.seed, snap.dayKey);
  const grantedDropId = roll < UNIQUE_DROP_RATE && !snap.uniqueDropGranted
    ? UNIQUE_DROP_ID : null;
  const uniqueAfter = snap.uniqueDropGranted || grantedDropId !== null;
  const landed = rb.revision === snap.saveRevision + 1
    && prefixMatches(snap.saveRevision)
    && rb.receiptIds[snap.saveRevision] === host.receiptId
    && rb.dayKeys[snap.saveRevision] === snap.dayKey
    && rb.inventory.length === (uniqueAfter ? 1 : 0)
    && (!uniqueAfter || rb.inventory[0] === UNIQUE_DROP_ID);
  if (!landed) {
    return fail('LEDGER_RECOVERY_HOLD', undefined, {
      commitOutcome: 'indeterminate', recovered: false, retryable: false,
      recoveryRequired: true,
    });
  }
  const receipt = {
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
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    commitOutcome: 'confirmed',
    recovered: true,
    inventoryAlreadyCommitted: true,
    events: ['ORE_VEIN_REWARD_RECOVERED'],
    receipt,
    state: {
      ...snap,
      saveRevision: snap.saveRevision + 1,
      bossDefeated: true,
      dailyCompleted: true,
      bossPattern: 'defeated',
      drops: grantedDropId ? [grantedDropId] : [],
      rewardReceipts: [...snap.rewardReceipts.map((r) => ({ ...r })), receipt],
      uniqueDropGranted: uniqueAfter,
    },
  });
}

// readback 반환값 엄격 검증. 손상/불일치면 null (fail-closed).
function parseReadbackResult(result, accountId) {
  if (isThenable(result)) return null;
  const res = snapshotFields(result, ['ok', 'accountId', 'dungeonId', 'revision',
    'savedRevision', 'receiptIds', 'dayKeys', 'inventory',
    'recoveryRequired', 'pendingReceiptId'], { requireAll: false });
  if (!res || res.ok !== true || res.accountId !== accountId || res.dungeonId !== DUNGEON_ID
    || !Number.isSafeInteger(res.revision) || res.revision < 0
    || res.savedRevision !== res.revision) return null;
  if (res.recoveryRequired !== undefined && typeof res.recoveryRequired !== 'boolean') return null;
  if (res.pendingReceiptId !== undefined
    && (typeof res.pendingReceiptId !== 'string' || !res.pendingReceiptId
      || res.pendingReceiptId.length > 128)) return null;
  const receiptIds = snapshotArray(res.receiptIds, 100000);
  const dayKeys = snapshotArray(res.dayKeys, 100000);
  const inventory = snapshotArray(res.inventory, 1000);
  if (!receiptIds || !dayKeys || !inventory
    || receiptIds.length !== res.revision || dayKeys.length !== res.revision
    || new Set(receiptIds).size !== receiptIds.length
    || receiptIds.some((x) => typeof x !== 'string' || !x || x.length > 128)
    || dayKeys.some((x) => canonicalDayOf(x) === null)
    || new Set(dayKeys).size !== dayKeys.length
    || inventory.length > 1 || inventory.some((x) => x !== UNIQUE_DROP_ID)) {
    return null;
  }
  return {
    revision: res.revision, receiptIds, dayKeys, inventory,
    recoveryRequired: res.recoveryRequired === true,
    pendingReceiptId: res.pendingReceiptId,
  };
}

// then getter가 throw하는 반환 객체도 step 밖으로 전파되지 않게 격리한다.
function isThenable(value) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return false;
  try {
    const desc = Object.getOwnPropertyDescriptor(value, 'then');
    if (desc && !('value' in desc)) return true; // accessor then = 비동기 취급 거부
    return typeof value.then === 'function';
  } catch { return true; }
}

// readback이 이 커밋의 착지를 증명하는가 (expected 위치의 receipt/day +
// inventory). 응답이 모호해도 이 증거가 있으면 confirmed로 복원한다.
function readbackProvesCommit(ledger, request) {
  const read = callLedgerReadback(ledger, request.accountId);
  if (!read.ok) return false;
  const rb = read.parsed;
  return rb.revision >= request.nextSaveRevision
    && rb.receiptIds[request.expectedSaveRevision] === request.receiptId
    && rb.dayKeys[request.expectedSaveRevision] === request.dayKey
    && (request.grantedDropId === null
      || rb.inventory.filter((x) => x === request.grantedDropId).length === 1);
}

// 호스트 원장 포트 호출 + 결과 대조. 확정/미확정을 구분한다:
// - 원장이 명시적으로 거절(not_committed)하면 무지급, retryable은 원장
//   판정(미착지 증명 시에만 true)을 그대로 따른다.
// - 예외/비동기/결과 불일치/readback 불일치는 착지 여부를 알 수 없으므로
//   indeterminate이며, readback 증거가 있을 때만 confirmed로 복원한다.
//   증거가 없으면 무조건 재시도/재지급을 허용하지 않는다.
// 포트는 호스트 코드이므로 메서드는 한 번만 읽어 한 번만 부른다.
function commitRewardToLedger(ports, request) {
  const ledger = ledgerFromPorts(ports);
  if (!ledger) {
    return { ok: false, reason: 'REWARD_LEDGER_REQUIRED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
  }
  const indeterminate = (reason, ledgerReason) => (readbackProvesCommit(ledger, request)
    ? { ok: true, recovered: true }
    : { ok: false, reason, ledgerReason, commitOutcome: 'indeterminate',
      retryable: false, recoveryRequired: true });
  let commit;
  try {
    commit = ledger.compareAndCommit;
  } catch {
    return { ok: false, reason: 'LEDGER_COMMIT_FAILED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
  }
  if (typeof commit !== 'function') {
    return { ok: false, reason: 'REWARD_LEDGER_REQUIRED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
  }
  let result;
  try {
    result = commit.call(ledger, deepFreeze({ ...request }));
  } catch {
    return indeterminate('LEDGER_COMMIT_INDETERMINATE', 'LEDGER_COMMIT_FAILED');
  }
  // 비동기 반환/then getter 예외는 atomic 계약 위반: 착지 증거가 있을
  // 때만 확정하고, 없으면 미확정으로 격리한다.
  if (isThenable(result)) {
    return indeterminate('LEDGER_COMMIT_INDETERMINATE', 'LEDGER_COMMIT_FAILED');
  }
  const res = snapshotFields(result, [
    'ok', 'committed', 'inventoryCommitted', 'saveCommitted', 'grantedDropId', 'accountId', 'dungeonId', 'dayKey', 'receiptId',
    'previousRevision', 'committedRevision', 'reason', 'outcome', 'commitOutcome',
    'retryable', 'recovered', 'recoveryRequired',
  ], { requireAll: false });
  if (!res) return indeterminate('LEDGER_COMMIT_INDETERMINATE', 'LEDGER_COMMIT_FAILED');
  if (res.ok !== true) {
    const ledgerReason = typeof res.reason === 'string' && res.reason
      ? res.reason : undefined;
    const outcome = res.commitOutcome ?? res.outcome;
    if (outcome === 'indeterminate' || res.recoveryRequired === true
      || ledgerReason === 'LEDGER_COMMIT_INDETERMINATE'
      || ledgerReason === 'LEDGER_RECOVERY_REQUIRED') {
      return indeterminate(ledgerReason ?? 'LEDGER_COMMIT_INDETERMINATE', ledgerReason);
    }
    return {
      ok: false,
      reason: ledgerReason ? 'LEDGER_COMMIT_REJECTED' : 'LEDGER_COMMIT_FAILED',
      ledgerReason,
      commitOutcome: 'not_committed',
      retryable: res.retryable === true,
      recoveryRequired: false,
    };
  }
  if (res.committed !== true || res.inventoryCommitted !== true
    || res.saveCommitted !== true || res.grantedDropId !== request.grantedDropId
    || res.accountId !== request.accountId
    || res.dungeonId !== request.dungeonId || res.dayKey !== request.dayKey
    || res.receiptId !== request.receiptId
    || res.previousRevision !== request.expectedSaveRevision
    || res.committedRevision !== request.nextSaveRevision) {
    return indeterminate('LEDGER_COMMIT_MISMATCH', undefined);
  }
  // 커밋 응답만 믿지 않는다: 정본 readback이 receipt/day/inventory까지
  // 증명해야 지급을 확정한다. 증명 못 하면 실패로 단정하지 않고
  // indeterminate HOLD이며, 재지급은 readback 복원 경로로만 가능하다.
  if (!readbackProvesCommit(ledger, request)) {
    return { ok: false, reason: 'LEDGER_READBACK_MISMATCH',
      commitOutcome: 'indeterminate', retryable: false, recoveryRequired: true };
  }
  return { ok: true, recovered: res.recovered === true };
}

export function stepOreVein(state, input, ports = undefined) {
  const snap = snapshotState(state);
  if (!snap) return fail('INVALID_STATE');
  const inputSnap = snapshotFields(input, ['action', 'dayKey', 'hostReceipt'], { requireAll: false });
  if (!inputSnap) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const { action } = inputSnap;
  const events = [];
  let receipt = null;
  let commitRecovered = false;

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
    const { host, reason: hostReason } = validateHostReceipt(snap, inputSnap.hostReceipt);
    if (!host) return fail(hostReason);
    if (snap.rewardReceipts.some((r) => r.receiptId === host.receiptId)) {
      return fail('HOST_RECEIPT_REPLAYED');
    }

    const roll = uniqueDropRoll(snap.seed, snap.dayKey);
    const rolledDrop = roll < UNIQUE_DROP_RATE;
    const grantedDropId = rolledDrop && !snap.uniqueDropGranted ? UNIQUE_DROP_ID : null;
    // 지급 확정 전 영속 원장 atomic compare-and-commit. 복제된 초기 save가
    // 같은 receiptId로 다시 와도 원장의 revision/receipt/day 검사가 막는다.
    // not_committed면 무지급·state 무변경이고, indeterminate면 역시
    // 무지급이되 무조건 재시도를 금지하고 readback 복원을 요구한다.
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
    if (!commit.ok) {
      return fail(commit.reason, commit.ledgerReason, {
        commitOutcome: commit.commitOutcome,
        retryable: commit.retryable === true,
        recoveryRequired: commit.recoveryRequired === true,
        recovered: false,
      });
    }
    commitRecovered = commit.recovered === true;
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
    // 모호한 write가 readback 증거로 확정된 경우: 지급은 이번 1회뿐이며
    // 복원 확정임을 이벤트로 구분한다.
    if (commitRecovered) events.push('ORE_VEIN_REWARD_RECOVERED');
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
    commitOutcome: receipt ? 'confirmed' : null,
    recovered: commitRecovered,
    events,
    receipt,
    state: next,
  });
}
