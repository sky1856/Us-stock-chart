import assert from 'node:assert/strict';
import {
  planMigration, validateSaveV48, serializeSave, SLOTS_14,
} from '../src/rpg/act1_save_migration_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass++; };

const legacy = () => ({
  version: '4.6',
  player: { name: '지훈', class: 'archer', level: 12 },
  silver: 3450, xp: 8200, level: 12,
  equipment: { weapon: 'bow_rare_01', shield: 'quiver_01', head: 'hood_01', gloves: 'glove_01', boots: 'boot_01', cape: 'cape_01', ring: 'ring_01' },
  inventory: [{ uid: 'item_001' }, 'potion_01'],
  questProgress: { q_main_01: { done: true, progress: 1, target: 1 }, q_sub_01: { progress: 2, target: 5 } },
  completedQuests: ['q_main_01', 'q_old_01'],
  records: ['boss_defeat:azgorath', 'boss_defeat:blood_lord'],
  claimedReceiptIds: ['act1_quest:q_main_01'],
  guildName: '잿빛길드',
});

t('기본 이관 성공 + 14슬롯', () => {
  const r = planMigration(legacy());
  assert.equal(r.ok, true);
  assert.equal(r.migrated.version, '4.8');
  assert.deepEqual(Object.keys(r.migrated.equipment).sort(), [...SLOTS_14].sort());
  assert.equal(r.migrated.equipment.weaponR, 'bow_rare_01');
  assert.equal(r.migrated.equipment.offhandL, 'quiver_01');
  assert.equal(r.migrated.equipment.helm, 'hood_01');
  assert.equal(r.migrated.equipment.gauntletL, 'glove_01');
  assert.equal(r.migrated.equipment.gauntletR, null);
  assert.equal(r.migrated.player.classId, 'ranger');
});

t('무손실: 지갑/인벤토리/미지 키/미지 슬롯 보존', () => {
  const r = planMigration(legacy());
  assert.equal(r.migrated.silver, 3450);
  assert.equal(r.migrated.xp, 8200);
  assert.equal(r.migrated.inventory.length, 2);
  assert.equal(r.migrated.preserved.guildName, '잿빛길드');
  assert.equal(r.migrated.preserved.equipment.ring, 'ring_01');
});

t('보스 별칭 정규화 + 중복 기록 1개', () => {
  const r = planMigration(legacy());
  assert.deepEqual(r.migrated.records, ['boss_defeat:blood_lord']);
});

t('퀘스트 스키마 병합: 더 진행된 상태 유지', () => {
  const r = planMigration(legacy());
  const q = Object.fromEntries(r.migrated.quests.map((x) => [x.id, x]));
  assert.equal(q.q_main_01.state, 'completed');
  assert.equal(q.q_sub_01.state, 'active');
  assert.equal(q.q_sub_01.progress, 2);
  assert.equal(q.q_old_01.state, 'completed');
});

t('멱등: 이관 결과 재이관 시 alreadyCurrent + 동일', () => {
  const r1 = planMigration(legacy());
  const r2 = planMigration(r1.migrated);
  assert.equal(r2.ok, true);
  assert.equal(r2.alreadyCurrent, true);
  assert.deepEqual(r2.migrated, r1.migrated);
});

t('입력 무변경', () => {
  const s = legacy();
  const before = JSON.stringify(s);
  planMigration(s);
  assert.equal(JSON.stringify(s), before);
});

t('v4.5/v4.7 허용, 그 외 거부', () => {
  for (const v of ['4.5', '4.7']) assert.equal(planMigration({ ...legacy(), version: v }).ok, true);
  for (const v of ['4.4', '4.9', '5.0', 4.6, undefined]) {
    assert.equal(planMigration({ ...legacy(), version: v }).ok, false, String(v));
  }
});

t('슬롯 충돌 시 구값 preserved 보존', () => {
  const s = legacy();
  s.equipment = { weaponR: 'bow_new', weapon: 'bow_old' };
  const r = planMigration(s);
  assert.equal(r.ok, true);
  assert.equal(r.migrated.equipment.weaponR, 'bow_new');
  assert.equal(r.migrated.preserved.equipment.weapon, 'bow_old');
});

t('슬롯 충돌은 키 순서와 무관하게 정본 슬롯 우선', () => {
  for (const equipment of [
    { weapon: 'bow_old', weaponR: 'bow_new' },
    { weaponR: 'bow_new', weapon: 'bow_old' },
    { head: 'hood_old', helm: 'helm_new' },
  ]) {
    const s = legacy();
    s.equipment = equipment;
    const r = planMigration(s);
    assert.equal(r.ok, true);
    if ('weaponR' in equipment) {
      assert.equal(r.migrated.equipment.weaponR, 'bow_new');
      assert.equal(r.migrated.preserved.equipment.weapon, 'bow_old');
    } else {
      assert.equal(r.migrated.equipment.helm, 'helm_new');
      assert.equal(r.migrated.preserved.equipment.head, 'hood_old');
    }
  }
});

t('equipment와 equipped 동시 존재 시 병합·충돌 무손실', () => {
  const s = legacy();
  s.equipment = { weapon: 'bow_old', ring: 'ring_a' };
  s.equipped = { weaponR: 'bow_new', helm: 'helm_01', ring: 'ring_b' };
  const r = planMigration(s);
  assert.equal(r.ok, true);
  assert.equal(r.migrated.equipment.weaponR, 'bow_new');
  assert.equal(r.migrated.equipment.helm, 'helm_01');
  assert.equal(r.migrated.preserved.equipment.weapon, 'bow_old');
  assert.equal(r.migrated.preserved.equipment.ring, 'ring_a');
  assert.equal(r.migrated.preserved.equipment['equipped:ring'], 'ring_b');
});

t('같은 대상 별칭 충돌은 결정적이고 패배값 보존', () => {
  for (const equipment of [
    { armor: 'armor_01', body: 'body_01' },
    { body: 'body_01', armor: 'armor_01' },
  ]) {
    const s = legacy();
    s.equipment = equipment;
    const r = planMigration(s);
    assert.equal(r.ok, true);
    assert.equal(r.migrated.equipment.chest, 'body_01');
    assert.equal(r.migrated.preserved.equipment.armor, 'armor_01');
  }
});

t('기존 preserved.equipment와 충돌해도 덮지 않음', () => {
  const s = legacy();
  s.equipment = { weaponR: 'bow_new', weapon: 'bow_old' };
  s.preserved = { equipment: { weapon: 'already_preserved' } };
  const r = planMigration(s);
  assert.equal(r.ok, true);
  assert.equal(r.migrated.preserved.equipment.weapon, 'already_preserved');
  assert.equal(r.migrated.preserved.equipment['migration:weapon:1'], 'bow_old');
});

t('던지는 getter 미실행', () => {
  let calls = 0;
  const s = legacy();
  Object.defineProperty(s, 'silver', { enumerable: true, get() { calls++; throw new Error('x'); } });
  const r = planMigration(s);
  assert.equal(r.ok, false);
  assert.equal(calls, 0);
});

t('sparse/프로토타입 키/거대 수치 거부', () => {
  const sparse = legacy(); sparse.inventory = [, 'potion_01'];
  assert.equal(planMigration(sparse).ok, false);
  const proto = legacy(); proto.preserved = JSON.parse('{"__proto__":{"x":1}}');
  assert.equal(planMigration(proto).ok, false);
  assert.equal(planMigration({ ...legacy(), silver: 1e250 }).ok, false);
  assert.equal(planMigration({ ...legacy(), silver: Number.MAX_VALUE }).ok, false);
  assert.equal(planMigration({ ...legacy(), silver: -1 }).ok, false);
  assert.equal(planMigration({ ...legacy(), silver: 1.5 }).ok, false);
});

t('중복 인벤토리/영수증 거부, paladin 거부', () => {
  const dup = legacy(); dup.inventory = ['a_1', 'a_1'];
  assert.equal(planMigration(dup).ok, false);
  const dupR = legacy(); dupR.claimedReceiptIds = ['r_1', 'r_1'];
  assert.equal(planMigration(dupR).ok, false);
  const pal = legacy(); pal.player = { classId: 'paladin' };
  assert.equal(planMigration(pal).ok, false);
});

t('장부 상한 초과 거부', () => {
  const s = legacy();
  s.claimedReceiptIds = Array.from({ length: 1001 }, (_, i) => `r_${i}`);
  assert.equal(planMigration(s).ok, false);
});

t('직렬화 가능 + validate 통과', () => {
  const r = planMigration(legacy());
  assert.equal(validateSaveV48(r.migrated).ok, true);
  assert.equal(typeof serializeSave(r.migrated), 'string');
  assert.equal(serializeSave(legacy()), null);
});

t('최소 세이브 이관', () => {
  const r = planMigration({ version: '4.5', player: { classId: 'warrior' } });
  assert.equal(r.ok, true);
  assert.equal(r.migrated.silver, 0);
  assert.equal(r.migrated.level, 1);
  assert.equal(r.migrated.equipment.weaponR, null);
});

console.log(`EEE7 QA ${pass} pass, 0 fail`);
