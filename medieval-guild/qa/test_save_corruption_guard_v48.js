import assert from 'node:assert/strict';
import { inspectSave, planRecovery, planBackupRotation, computeChecksum } from '../src/rpg/save_corruption_guard_v48.js';
let pass = 0; const t = (n, f) => { f(); pass++; };
const good = (o = {}) => ({ version: '4.8', player: { classId: 'warrior', level: 10 }, silver: 1000, xp: 500, records: [], claimedReceiptIds: [], ...o });

t('정상 저장 ok', () => assert.equal(inspectSave(good()).ok, true));
t('JSON 문자열 입력', () => assert.equal(inspectSave(JSON.stringify(good())).ok, true));
t('깨진 JSON 거부', () => assert.equal(inspectSave('{oops').usable, false));
t('NaN 잔액 복구: 백업 값 사용', () => {
  const r = planRecovery({ primary: good({ silver: NaN }), backup: good({ silver: 777 }) });
  assert.equal(r.ok, true); assert.equal(r.save.silver, 777); assert.ok(r.repaired.includes('silver'));
});
t('NaN 잔액 복구: 백업 없으면 0 (돈 생성 없음)', () => {
  const r = planRecovery({ primary: good({ silver: NaN, xp: Infinity }) });
  assert.equal(r.save.silver, 0); assert.equal(r.save.xp, 0);
});
t('음수/소수 잔액 복구', () => {
  const r = planRecovery({ primary: good({ silver: -5 }), backup: good({ silver: 10 }) });
  assert.equal(r.save.silver, 10);
});
t('버전 불일치(구버전)는 이관 필요 표시', () => {
  const r = planRecovery({ primary: good({ version: '4.6' }) });
  assert.equal(r.ok, true); assert.equal(r.save.needsMigration, true);
});
t('미지원 버전은 백업으로 폴백', () => {
  const r = planRecovery({ primary: good({ version: '9.9' }), backup: good() });
  assert.equal(r.ok, true); assert.equal(r.source, 'backup');
});
t('양쪽 손상 시 fail-closed + 원본 보존 지시', () => {
  const r = planRecovery({ primary: 'x', backup: null });
  assert.equal(r.ok, false); assert.equal(r.preserveOriginals, true); assert.equal(r.save, null);
});
t('체크섬 변조 탐지', () => {
  const s = good(); s.checksum = computeChecksum(s);
  assert.equal(inspectSave(s).ok, true);
  assert.equal(inspectSave({ ...s, silver: 99999 }).usable, false);
});
t('archer 별칭 정규화', () => {
  const r = planRecovery({ primary: good({ player: { class: 'archer', level: 3 } }) });
  assert.equal(r.save.player.classId, 'ranger');
});
t('paladin 등 미지 직업 거부', () => assert.equal(inspectSave(good({ player: { classId: 'paladin', level: 3 } })).usable, false));
t('장부 1000 초과 거부', () => assert.equal(inspectSave(good({ claimedReceiptIds: Array(1001).fill('a') })).usable, false));
t('거대 수치 거부', () => assert.equal(inspectSave(good({ silver: 1e250 })).ok, false));
t('던지는 getter 미실행', () => {
  let calls = 0; const s = good();
  Object.defineProperty(s, 'silver', { enumerable: true, get() { calls++; throw new Error('x'); } });
  assert.equal(inspectSave(s).usable, false); assert.equal(calls, 0);
});
t('sparse 배열 거부', () => { const a = []; a[2] = 'x'; assert.equal(inspectSave(good({ records: a })).usable, false); });
t('백업 회전: 유효본만 승격', () => {
  const r = planBackupRotation({ slots: { primary: good({ silver: 1 }), backup1: good({ silver: 2 }), backup2: good({ silver: 3 }) }, newSave: good({ silver: 9 }) });
  assert.equal(r.ok, true); assert.equal(r.slots.primary.silver, 9);
  assert.equal(r.slots.backup1.silver, 1); assert.equal(r.slots.backup2.silver, 2);
});
t('손상 새 저장은 회전 거부(기존 백업 보존)', () => {
  const r = planBackupRotation({ slots: { primary: good() }, newSave: good({ silver: NaN }) });
  assert.equal(r.ok, false);
});
console.log(`KKK1 QA ${pass} pass`);
