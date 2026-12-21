// 다크뮤즈엔진 v1.5.0 — 저장·동기화·복구 레이어 (순수 로직, import 0)
// 세이브 봉투/체크섬, 스키마 마이그레이션 계획, 백업 로테이션,
// 충돌 병합(CRDT 연계), 오프라인 큐 멱등 재전송, 용량 예산, 손상 복구 계획.
// 실제 저장소(localStorage/서버) 접근은 호출자 몫이며, 이 모듈은 계획만 반환한다.
// 은화는 십진 문자열 정본으로 다루어 287.20896 같은 기존 정밀도를 보존하고,
// 중복 영수증 재실행은 paid "0"·잔액 불변 계약을 유지한다.

export const MODULE_ID = 'dark_muse_save_sync_v49';
export const MODULE_VERSION = '1.5.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([]),
});

export const SAVE_MAX_CHARS = 100000;
export const LEDGER_MAX_ENTRIES = 1000;
export const CURRENT_SCHEMA_VERSION = 5;
export const QUEUE_MAX_ATTEMPTS = 5;

const MAX_TEXT = 200000;
const MAX_ITEMS = 4096;
const SILVER_SCALE = 100000000n; // 1e8, 소수 8자리까지 정확 보존
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function fail(reason) { return { ok: false, reason }; }

// descriptor 스냅샷: getter를 실행하지 않고 데이터 프로퍼티만 읽는다.
function snapshotObject(input, allowedKeys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const out = {};
  for (const key of allowedKeys) {
    const desc = Object.getOwnPropertyDescriptor(input, key);
    if (!desc) continue;
    if (!('value' in desc)) return null; // accessor(getter) 거부, 실행 안 함
    out[key] = desc.value;
  }
  return out;
}

function snapshotArray(input) {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) return null;
  const out = new Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(input, String(i));
    if (!desc || !('value' in desc)) return null; // sparse/accessor 거부
    out[i] = desc.value;
  }
  return out;
}

function isSafeInt(v, min, max) {
  return Number.isSafeInteger(v) && v >= min && v <= max;
}

function isIdString(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 128 && !FORBIDDEN_KEYS.has(v);
}

// 은화 십진 문자열 → 1e8 스케일 BigInt. 형식 위반이면 null.
function silverToUnits(text) {
  if (typeof text !== 'string' || text.length > 32) return null;
  const m = /^(-?)(\d{1,15})(?:\.(\d{1,8}))?$/.exec(text);
  if (!m) return null;
  const frac = (m[3] || '').padEnd(8, '0');
  const units = BigInt(m[2]) * SILVER_SCALE + BigInt(frac || '0');
  return m[1] === '-' ? -units : units;
}

function unitsToSilver(units) {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const whole = abs / SILVER_SCALE;
  const frac = String(abs % SILVER_SCALE).padStart(8, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + String(whole) + (frac ? '.' + frac : '');
}

// FNV-1a 32bit 체크섬 (손상 감지용, 암호학적 MAC 아님)
export function checksumSave(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT) return fail('text-shape');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return { ok: true, checksum: hash.toString(16).padStart(8, '0'), chars: text.length };
}

export function planSaveEnvelope(input) {
  const s = snapshotObject(input, ['schemaVersion', 'payloadText', 'savedAtMs', 'slot']);
  if (!s) return fail('input-shape');
  if (!isSafeInt(s.schemaVersion, 1, CURRENT_SCHEMA_VERSION)) return fail('schema-version');
  if (typeof s.payloadText !== 'string' || s.payloadText.length > MAX_TEXT) return fail('payload-shape');
  if (!isSafeInt(s.savedAtMs, 0, Number.MAX_SAFE_INTEGER)) return fail('saved-at');
  if (!isIdString(s.slot)) return fail('slot-shape');
  if (s.payloadText.length > SAVE_MAX_CHARS) {
    return { ok: false, reason: 'save-capacity', chars: s.payloadText.length, limit: SAVE_MAX_CHARS };
  }
  const c = checksumSave(s.payloadText);
  return {
    ok: true,
    envelope: Object.freeze({
      schemaVersion: s.schemaVersion,
      slot: s.slot,
      savedAtMs: s.savedAtMs,
      chars: s.payloadText.length,
      checksum: c.checksum,
      payloadText: s.payloadText,
    }),
  };
}

export function verifySaveEnvelope(input) {
  const s = snapshotObject(input, ['schemaVersion', 'payloadText', 'savedAtMs', 'slot', 'checksum', 'chars']);
  if (!s) return fail('input-shape');
  if (!isSafeInt(s.schemaVersion, 1, CURRENT_SCHEMA_VERSION)) return fail('schema-version');
  if (typeof s.payloadText !== 'string' || s.payloadText.length > MAX_TEXT) return fail('payload-shape');
  if (!isSafeInt(s.savedAtMs, 0, Number.MAX_SAFE_INTEGER)) return fail('saved-at');
  if (!isIdString(s.slot)) return fail('slot-shape');
  if (typeof s.checksum !== 'string' || !/^[0-9a-f]{8}$/.test(s.checksum)) return fail('checksum-shape');
  if (s.payloadText.length > SAVE_MAX_CHARS) return fail('save-capacity');
  if (s.chars !== undefined && s.chars !== s.payloadText.length) return fail('chars-mismatch');
  const c = checksumSave(s.payloadText);
  if (c.checksum !== s.checksum) return fail('checksum-mismatch');
  return { ok: true, schemaVersion: s.schemaVersion, slot: s.slot, savedAtMs: s.savedAtMs, chars: s.payloadText.length };
}

// 스키마 마이그레이션 단계 카탈로그 (from → to, 한 단계씩만)
export const MIGRATION_STEPS = Object.freeze([
  Object.freeze({ from: 1, to: 2, name: 'ledger-receipts-split' }),
  Object.freeze({ from: 2, to: 3, name: 'silver-decimal-string' }),
  Object.freeze({ from: 3, to: 4, name: 'equipment-slot-map' }),
  Object.freeze({ from: 4, to: 5, name: 'version-vector-add' }),
]);

export function planMigration(input) {
  const s = snapshotObject(input, ['fromVersion', 'toVersion']);
  if (!s) return fail('input-shape');
  const to = s.toVersion === undefined ? CURRENT_SCHEMA_VERSION : s.toVersion;
  if (!isSafeInt(s.fromVersion, 1, CURRENT_SCHEMA_VERSION)) return fail('from-version');
  if (!isSafeInt(to, 1, CURRENT_SCHEMA_VERSION)) return fail('to-version');
  if (to < s.fromVersion) return fail('downgrade-unsupported');
  const steps = [];
  let cur = s.fromVersion;
  while (cur < to) {
    const step = MIGRATION_STEPS.find((m) => m.from === cur);
    if (!step) return fail('migration-path-missing');
    steps.push(step.name);
    cur = step.to;
  }
  return { ok: true, fromVersion: s.fromVersion, toVersion: to, steps, backupFirst: steps.length > 0 };
}

export function planBackupRotation(input) {
  const s = snapshotObject(input, ['backups', 'keep']);
  if (!s) return fail('input-shape');
  const backups = snapshotArray(s.backups);
  if (!backups) return fail('backups-shape');
  const keep = s.keep === undefined ? 3 : s.keep;
  if (!isSafeInt(keep, 1, 32)) return fail('keep-shape');
  const seen = new Set();
  const items = [];
  for (const b of backups) {
    const bs = snapshotObject(b, ['id', 'savedAtMs', 'checksumOk']);
    if (!bs || !isIdString(bs.id) || seen.has(bs.id)) return fail('backup-shape');
    if (!isSafeInt(bs.savedAtMs, 0, Number.MAX_SAFE_INTEGER)) return fail('backup-shape');
    if (typeof bs.checksumOk !== 'boolean') return fail('backup-shape');
    seen.add(bs.id);
    items.push(bs);
  }
  const sorted = items.slice().sort((a, b) => b.savedAtMs - a.savedAtMs || (a.id < b.id ? -1 : 1));
  const keepIds = [];
  const pruneIds = [];
  let validKept = 0;
  for (const item of sorted) {
    if (keepIds.length < keep) {
      keepIds.push(item.id);
      if (item.checksumOk) validKept++;
    } else {
      pruneIds.push(item.id);
    }
  }
  // 마지막 유효 백업은 절대 지우지 않는다: keep 범위 밖 유효본 1개는 살린다.
  if (validKept === 0) {
    const rescue = sorted.find((i) => i.checksumOk && pruneIds.includes(i.id));
    if (rescue) {
      pruneIds.splice(pruneIds.indexOf(rescue.id), 1);
      keepIds.push(rescue.id);
      validKept = 1;
    }
  }
  return { ok: true, keepIds, pruneIds, validKept, hasValidBackup: validKept > 0 };
}

// 버전 벡터 비교: 'local' | 'remote' | 'equal' | 'concurrent'
function compareVectors(a, b) {
  let aAhead = false;
  let bAhead = false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const av = a[k] || 0;
    const bv = b[k] || 0;
    if (av > bv) aAhead = true;
    if (bv > av) bAhead = true;
  }
  if (aAhead && bAhead) return 'concurrent';
  if (aAhead) return 'local';
  if (bAhead) return 'remote';
  return 'equal';
}

function snapshotVector(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const keys = Object.keys(input);
  if (keys.length > 64) return null;
  const out = {};
  for (const k of keys) {
    if (!isIdString(k)) return null;
    const desc = Object.getOwnPropertyDescriptor(input, k);
    if (!desc || !('value' in desc) || !isSafeInt(desc.value, 0, Number.MAX_SAFE_INTEGER)) return null;
    out[k] = desc.value;
  }
  return out;
}

function snapshotReceipts(input) {
  const arr = snapshotArray(input);
  if (!arr || arr.length > LEDGER_MAX_ENTRIES) return null;
  const seen = new Set();
  for (const id of arr) {
    if (!isIdString(id) || seen.has(id)) return null;
    seen.add(id);
  }
  return arr;
}

function snapshotSide(input) {
  const s = snapshotObject(input, ['versionVector', 'receiptIds', 'silverText']);
  if (!s) return null;
  const vv = snapshotVector(s.versionVector);
  const receipts = snapshotReceipts(s.receiptIds);
  const silver = silverToUnits(s.silverText);
  if (!vv || !receipts || silver === null || silver < 0n) return null;
  return { vv, receipts, silver, silverText: unitsToSilver(silver) };
}

export function planConflictMerge(input) {
  const s = snapshotObject(input, ['local', 'remote']);
  if (!s) return fail('input-shape');
  const local = snapshotSide(s.local);
  const remote = snapshotSide(s.remote);
  if (!local || !remote) return fail('side-shape');
  const relation = compareVectors(local.vv, remote.vv);
  const mergedReceipts = [...new Set([...local.receipts, ...remote.receipts])].sort();
  if (mergedReceipts.length > LEDGER_MAX_ENTRIES) return fail('ledger-capacity');
  const mergedVector = {};
  for (const k of new Set([...Object.keys(local.vv), ...Object.keys(remote.vv)])) {
    mergedVector[k] = Math.max(local.vv[k] || 0, remote.vv[k] || 0);
  }
  let winner;
  let silverUnits;
  let needsReview = false;
  if (relation === 'local' || relation === 'equal') {
    winner = relation === 'equal' && remote.silver > local.silver ? 'remote' : 'local';
    silverUnits = winner === 'local' ? local.silver : remote.silver;
  } else if (relation === 'remote') {
    winner = 'remote';
    silverUnits = remote.silver;
  } else {
    // 동시 변경: 영수증은 합집합(CRDT), 은화는 큰 쪽을 택하되 검토 플래그.
    // 양쪽 모두 지출했을 수 있어 자동 확정하지 않는다.
    winner = 'merged';
    silverUnits = local.silver > remote.silver ? local.silver : remote.silver;
    needsReview = local.silver !== remote.silver;
  }
  return {
    ok: true,
    relation,
    winner,
    needsReview,
    mergedVector,
    receiptIds: mergedReceipts,
    silverText: unitsToSilver(silverUnits),
    duplicateReceiptsIgnored: local.receipts.length + remote.receipts.length - mergedReceipts.length,
  };
}

export function planOfflineQueue(input) {
  const s = snapshotObject(input, ['queue', 'appliedReceiptIds', 'maxBatch']);
  if (!s) return fail('input-shape');
  const queue = snapshotArray(s.queue);
  if (!queue) return fail('queue-shape');
  const applied = snapshotReceipts(s.appliedReceiptIds === undefined ? [] : s.appliedReceiptIds);
  if (!applied) return fail('applied-shape');
  const maxBatch = s.maxBatch === undefined ? 20 : s.maxBatch;
  if (!isSafeInt(maxBatch, 1, 200)) return fail('batch-shape');
  const appliedSet = new Set(applied);
  const seen = new Set();
  const send = [];
  const alreadyApplied = [];
  const deadLetter = [];
  const deferred = [];
  for (const item of queue) {
    const qs = snapshotObject(item, ['id', 'kind', 'attempts']);
    if (!qs || !isIdString(qs.id) || !isIdString(qs.kind)) return fail('queue-item-shape');
    if (!isSafeInt(qs.attempts, 0, 1000)) return fail('queue-item-shape');
    if (seen.has(qs.id)) { alreadyApplied.push(qs.id); continue; } // 큐 내 중복은 1회만
    seen.add(qs.id);
    if (appliedSet.has(qs.id)) { alreadyApplied.push(qs.id); continue; } // 멱등: 재전송해도 paid 0
    if (qs.attempts >= QUEUE_MAX_ATTEMPTS) { deadLetter.push(qs.id); continue; }
    if (send.length < maxBatch) {
      send.push({ id: qs.id, kind: qs.kind, attempt: qs.attempts + 1, backoffMs: Math.min(30000, 1000 * 2 ** qs.attempts) });
    } else {
      deferred.push(qs.id);
    }
  }
  return { ok: true, send, alreadyApplied, deadLetter, deferred };
}

export function planCapacity(input) {
  const s = snapshotObject(input, ['payloadChars', 'ledgerCount']);
  if (!s) return fail('input-shape');
  if (!isSafeInt(s.payloadChars, 0, MAX_TEXT)) return fail('chars-shape');
  if (!isSafeInt(s.ledgerCount, 0, MAX_ITEMS)) return fail('ledger-shape');
  const charRatio = s.payloadChars / SAVE_MAX_CHARS;
  const ledgerRatio = s.ledgerCount / LEDGER_MAX_ENTRIES;
  const worst = Math.max(charRatio, ledgerRatio);
  const action = worst > 1 ? 'reject' : worst >= 0.9 ? 'warn' : 'ok';
  return {
    ok: action !== 'reject',
    action,
    reason: action === 'reject' ? 'save-capacity' : undefined,
    chars: s.payloadChars,
    charLimit: SAVE_MAX_CHARS,
    charHeadroom: SAVE_MAX_CHARS - s.payloadChars,
    ledgerCount: s.ledgerCount,
    ledgerLimit: LEDGER_MAX_ENTRIES,
    ledgerHeadroom: LEDGER_MAX_ENTRIES - s.ledgerCount,
  };
}

export function planRecovery(input) {
  const s = snapshotObject(input, ['primary', 'backups']);
  if (!s) return fail('input-shape');
  const backups = snapshotArray(s.backups === undefined ? [] : s.backups);
  if (!backups) return fail('backups-shape');
  const candidates = [];
  if (s.primary !== undefined && s.primary !== null) candidates.push({ source: 'primary', env: s.primary });
  for (const b of backups) candidates.push({ source: 'backup', env: b });
  const rejected = [];
  for (const cand of candidates) {
    const v = verifySaveEnvelope(cand.env);
    if (v.ok) {
      return {
        ok: true,
        source: cand.source,
        schemaVersion: v.schemaVersion,
        slot: v.slot,
        savedAtMs: v.savedAtMs,
        migration: planMigration({ fromVersion: v.schemaVersion }),
        rejected,
        steps: cand.source === 'primary'
          ? ['verify-primary', 'load']
          : ['preserve-corrupt-primary', 'restore-backup', 'verify-restored', 'load'],
      };
    }
    rejected.push({ source: cand.source, reason: v.reason });
  }
  // 유효본이 없으면 손상본을 덮어쓰지 않고 보존한 채 실패한다.
  return { ok: false, reason: 'no-valid-save', rejected, steps: ['preserve-corrupt', 'await-user'] };
}

// 보상 1회 커밋 계획: 중복 영수증이면 paid "0", 잔액 불변.
export function planRewardCommit(input) {
  const s = snapshotObject(input, ['receiptIds', 'receiptId', 'silverText', 'amountText']);
  if (!s) return fail('input-shape');
  const receipts = snapshotReceipts(s.receiptIds);
  if (!receipts) return fail('receipts-shape');
  if (!isIdString(s.receiptId)) return fail('receipt-shape');
  const silver = silverToUnits(s.silverText);
  const amount = silverToUnits(s.amountText);
  if (silver === null || silver < 0n) return fail('silver-shape');
  if (amount === null || amount <= 0n) return fail('amount-shape');
  if (receipts.includes(s.receiptId)) {
    return { ok: true, duplicate: true, paid: '0', requested: unitsToSilver(amount), silverText: unitsToSilver(silver), receiptIds: receipts.slice() };
  }
  if (receipts.length >= LEDGER_MAX_ENTRIES) return fail('ledger-capacity');
  return {
    ok: true,
    duplicate: false,
    paid: unitsToSilver(amount),
    requested: unitsToSilver(amount),
    silverText: unitsToSilver(silver + amount),
    receiptIds: [...receipts, s.receiptId],
  };
}
