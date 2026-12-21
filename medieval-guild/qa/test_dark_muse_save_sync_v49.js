// 다크뮤즈엔진 v1.5.0 저장·동기화·복구 레이어 독립 Node QA
import {
  BLOCK_META, MODULE_VERSION, SAVE_MAX_CHARS,
  checksumSave, planSaveEnvelope, verifySaveEnvelope, planMigration,
  planBackupRotation, planConflictMerge, planOfflineQueue, planCapacity,
  planRecovery, planRewardCommit,
} from '../src/rpg/dark_muse_save_sync_v49.js';

let pass = 0;
let total = 0;
function check(name, cond) {
  total++;
  if (cond) pass++;
  else console.error('FAIL:', name);
}

check('meta version', MODULE_VERSION === '1.5.0' && BLOCK_META.kind === 'pure' && Object.isFrozen(BLOCK_META));

// 체크섬 결정론
const c1 = checksumSave('{"silver":"287.20896"}');
const c2 = checksumSave('{"silver":"287.20896"}');
check('checksum deterministic', c1.ok && c1.checksum === c2.checksum);
check('checksum differs', checksumSave('{"silver":"287.20897"}').checksum !== c1.checksum);
check('checksum shape reject', checksumSave(123).ok === false);

// 봉투 생성/검증 왕복
const env = planSaveEnvelope({ schemaVersion: 5, payloadText: '{"silver":"287.20896"}', savedAtMs: 1000, slot: 'main' });
check('envelope ok', env.ok && env.envelope.checksum === c1.checksum);
check('envelope verify ok', verifySaveEnvelope(env.envelope).ok === true);
const tampered = { ...env.envelope, payloadText: '{"silver":"999.20896"}' };
check('tamper detected', verifySaveEnvelope(tampered).reason === 'checksum-mismatch');
check('capacity reject', planSaveEnvelope({ schemaVersion: 5, payloadText: 'x'.repeat(SAVE_MAX_CHARS + 1), savedAtMs: 1, slot: 'main' }).reason === 'save-capacity');
check('exact capacity ok', planSaveEnvelope({ schemaVersion: 5, payloadText: 'x'.repeat(SAVE_MAX_CHARS), savedAtMs: 1, slot: 'main' }).ok === true);
check('future schema reject', planSaveEnvelope({ schemaVersion: 99, payloadText: '{}', savedAtMs: 1, slot: 'main' }).ok === false);

// 마이그레이션
const mig = planMigration({ fromVersion: 2 });
check('migration chain', mig.ok && mig.steps.length === 3 && mig.toVersion === 5 && mig.backupFirst === true);
check('migration noop', planMigration({ fromVersion: 5 }).steps.length === 0);
check('downgrade reject', planMigration({ fromVersion: 5, toVersion: 3 }).reason === 'downgrade-unsupported');

// 백업 로테이션: 마지막 유효본 보존
const rot = planBackupRotation({
  keep: 2,
  backups: [
    { id: 'b1', savedAtMs: 100, checksumOk: true },
    { id: 'b2', savedAtMs: 300, checksumOk: false },
    { id: 'b3', savedAtMs: 200, checksumOk: false },
  ],
});
check('rotation rescues last valid', rot.ok && rot.keepIds.includes('b1') && rot.hasValidBackup === true);
const rot2 = planBackupRotation({ keep: 2, backups: [
  { id: 'a', savedAtMs: 3, checksumOk: true },
  { id: 'b', savedAtMs: 2, checksumOk: true },
  { id: 'c', savedAtMs: 1, checksumOk: true },
] });
check('rotation prunes oldest', rot2.pruneIds.length === 1 && rot2.pruneIds[0] === 'c');

// 충돌 병합
const mergeLocal = planConflictMerge({
  local: { versionVector: { phone: 3 }, receiptIds: ['r1'], silverText: '287.20896' },
  remote: { versionVector: { phone: 2 }, receiptIds: ['r1'], silverText: '280' },
});
check('merge local dominates', mergeLocal.ok && mergeLocal.winner === 'local' && mergeLocal.silverText === '287.20896');
const mergeConc = planConflictMerge({
  local: { versionVector: { phone: 3, pc: 1 }, receiptIds: ['r1', 'r2'], silverText: '287.20896' },
  remote: { versionVector: { phone: 2, pc: 2 }, receiptIds: ['r2', 'r3'], silverText: '290.5' },
});
check('merge concurrent union', mergeConc.ok && mergeConc.relation === 'concurrent'
  && mergeConc.receiptIds.join(',') === 'r1,r2,r3' && mergeConc.duplicateReceiptsIgnored === 1);
check('merge concurrent review flag', mergeConc.needsReview === true && mergeConc.silverText === '290.5');
check('merge vector max', mergeConc.mergedVector.phone === 3 && mergeConc.mergedVector.pc === 2);
check('merge proto key reject', planConflictMerge({
  local: { versionVector: JSON.parse('{"__proto__":1}'), receiptIds: [], silverText: '1' },
  remote: { versionVector: {}, receiptIds: [], silverText: '1' },
}).ok === false);

// 오프라인 큐 멱등
const queue = planOfflineQueue({
  queue: [
    { id: 'q1', kind: 'reward', attempts: 0 },
    { id: 'q1', kind: 'reward', attempts: 0 },
    { id: 'q2', kind: 'reward', attempts: 1 },
    { id: 'q3', kind: 'reward', attempts: 5 },
    { id: 'q4', kind: 'reward', attempts: 0 },
  ],
  appliedReceiptIds: ['q2'],
  maxBatch: 1,
});
check('queue dedupe+applied', queue.ok && queue.alreadyApplied.includes('q1') && queue.alreadyApplied.includes('q2'));
check('queue dead letter', queue.deadLetter.includes('q3'));
check('queue batch defer', queue.send.length === 1 && queue.deferred.includes('q4'));
check('queue backoff', planOfflineQueue({ queue: [{ id: 'x', kind: 'k', attempts: 2 }] }).send[0].backoffMs === 4000);

// 용량 예산
check('capacity ok', planCapacity({ payloadChars: 50000, ledgerCount: 10 }).action === 'ok');
check('capacity warn', planCapacity({ payloadChars: 95000, ledgerCount: 10 }).action === 'warn');
check('capacity reject', planCapacity({ payloadChars: SAVE_MAX_CHARS + 1, ledgerCount: 10 }).ok === false);
check('ledger reject', planCapacity({ payloadChars: 10, ledgerCount: 1001 }).ok === false);

// 복구: 손상 primary → 백업 롤백, 손상본 보존 단계 포함
const goodBackup = planSaveEnvelope({ schemaVersion: 4, payloadText: '{"a":1}', savedAtMs: 500, slot: 'backup' }).envelope;
const recovery = planRecovery({ primary: tampered, backups: [goodBackup] });
check('recovery from backup', recovery.ok && recovery.source === 'backup' && recovery.steps.includes('preserve-corrupt-primary'));
check('recovery migration plan', recovery.migration.ok && recovery.migration.steps.length === 1);
const noValid = planRecovery({ primary: tampered, backups: [] });
check('recovery none preserves', noValid.ok === false && noValid.reason === 'no-valid-save' && noValid.steps.includes('preserve-corrupt'));

// 보상 커밋: 정밀도 보존 + 중복 paid 0
const commit = planRewardCommit({ receiptIds: [], receiptId: 'boss:blood_lord', silverText: '287.20896', amountText: '9.75' });
check('reward precision', commit.ok && commit.paid === '9.75' && commit.silverText === '296.95896');
const dup = planRewardCommit({ receiptIds: commit.receiptIds, receiptId: 'boss:blood_lord', silverText: commit.silverText, amountText: '9.75' });
check('reward duplicate paid 0', dup.ok && dup.duplicate === true && dup.paid === '0' && dup.silverText === '296.95896' && dup.requested === '9.75');

// 입력 안전: 던지는 getter 미실행, sparse, 거대 수치
let getterRan = false;
const evil = {};
Object.defineProperty(evil, 'payloadText', { get() { getterRan = true; throw new Error('boom'); } });
evil.schemaVersion = 5; evil.savedAtMs = 1; evil.slot = 'main';
check('getter not executed', planSaveEnvelope(evil).ok === false && getterRan === false);
const sparse = [];
sparse[2] = { id: 'b', savedAtMs: 1, checksumOk: true };
check('sparse reject', planBackupRotation({ backups: sparse }).ok === false);
check('huge number reject', planCapacity({ payloadChars: Number.MAX_VALUE, ledgerCount: 0 }).ok === false);
check('null reject', planRecovery(null).ok === false);

console.log(`QA ${pass}/${total}`);
if (pass !== total) process.exit(1);
