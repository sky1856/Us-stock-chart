import assert from 'node:assert/strict';
import {
  ENEMY_PRESETS, UAL_SLOTS, validatePreset, validateCatalog,
  getPreset, listPresets, planAssembly, planSwap,
} from '../src/rpg/ual_enemy_presets_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log('ok', name); };
const clone = (v) => JSON.parse(JSON.stringify(v));

t('catalog 6종 등급 2/2/2', () => {
  const v = validateCatalog();
  assert.equal(v.ok, true); assert.equal(v.count, 6);
  assert.deepEqual(v.grades, { common: 2, rare: 2, legendary: 2 });
});
t('전 프리셋 14슬롯', () => {
  for (const p of ENEMY_PRESETS) assert.deepEqual(Object.keys(p.slots).sort(), [...UAL_SLOTS].sort());
});
t('get/list', () => {
  assert.equal(getPreset('fallen_knight').nameKo, '타락기사');
  assert.equal(getPreset('constructor'), null);
  assert.equal(getPreset(123), null);
  assert.equal(listPresets({ grade: 'rare' }).length, 2);
  assert.equal(listPresets({ zone: 'catacombs' }).length, 1);
  assert.deepEqual(listPresets({ grade: 'epic' }), []);
  assert.deepEqual(listPresets({ bogus: 1 }), []);
});
t('mobile<desktop 전 슬롯', () => {
  for (const p of ENEMY_PRESETS) for (const s of UAL_SLOTS) assert.ok(p.slots[s].trisMobile < p.slots[s].trisDesktop);
});
t('cape cosmeticOnly', () => {
  for (const p of ENEMY_PRESETS) {
    assert.equal(p.slots.cape.cosmeticOnly, true);
    assert.equal(p.slots.chest.cosmeticOnly, false);
  }
});
t('planAssembly 기본 채움 명시', () => {
  const plan = planAssembly({ enemyId: 'bandit', overrides: {} });
  assert.equal(plan.ok, true);
  assert.equal(plan.filledFromBase.length, 14);
  assert.ok(plan.trisMobile < plan.trisDesktop);
  assert.deepEqual(plan.saveSpec.cosmeticSlotsExcludedFromGearSave, ['cape']);
});
t('planSwap 거울 쌍 동기화', () => {
  const base = clone(getPreset('guardian'));
  const block = { ...base.slots.shoulderL, trisDesktop: 700, trisMobile: 380 };
  const plan = planSwap({ enemyId: 'guardian', slot: 'shoulderL', block });
  assert.equal(plan.ok, true);
  assert.equal(plan.mirrorSynced, true);
  assert.equal(plan.preset.slots.shoulderR.trisDesktop, 700);
});
t('미등록 적/슬롯/직업형 키 거부', () => {
  assert.equal(planAssembly({ enemyId: 'archer', overrides: {} }).ok, false);
  assert.equal(planAssembly({ enemyId: 'constructor', overrides: {} }).ok, false);
  assert.equal(planAssembly({ enemyId: 'bandit', overrides: { tail: {} } }).ok, false);
  assert.equal(planSwap({ enemyId: 'bandit', slot: '__proto__', block: {} }).ok, false);
});
t('위조 blockId/joint/material 거부', () => {
  const p = clone(getPreset('bandit'));
  p.slots.helm.blockId = 'bandit_helm_legendary';
  assert.equal(validatePreset(p).ok, false);
  const q = clone(getPreset('bandit')); q.slots.chest.joint = 'head';
  assert.equal(validatePreset(q).ok, false);
  const r = clone(getPreset('cultist')); r.slots.weaponR.material = 'darksteel';
  assert.equal(validatePreset(r).ok, true); // darksteel은 무기 허용 재질
  const r2 = clone(getPreset('cultist')); r2.slots.face.material = 'iron';
  assert.equal(validatePreset(r2).ok, false);
});
t('등급 글로우 상한/일반 글로우 거부', () => {
  const p = clone(getPreset('bandit')); p.slots.chest.glow = 0.1;
  assert.equal(validatePreset(p).ok, false);
  const q = clone(getPreset('assassin')); q.slots.chest.glow = 0.9;
  assert.equal(validatePreset(q).ok, false);
});
t('거대 수치/mobile>desktop 거부', () => {
  const p = clone(getPreset('bandit')); p.slots.chest.trisDesktop = 1e250;
  assert.equal(validatePreset(p).ok, false);
  const q = clone(getPreset('bandit')); q.slots.chest.trisMobile = Number.MAX_VALUE;
  assert.equal(validatePreset(q).ok, false);
  const r = clone(getPreset('bandit')); r.slots.chest.trisMobile = r.slots.chest.trisDesktop;
  assert.equal(validatePreset(r).ok, false);
});
t('숫자/영어 이름·팔레트 위조 거부', () => {
  const p = clone(getPreset('bandit')); p.nameKo = 123;
  assert.equal(validatePreset(p).ok, false);
  const q = clone(getPreset('bandit')); q.nameKo = 'Bandit';
  assert.equal(validatePreset(q).ok, false);
  const r = clone(getPreset('bandit')); r.palette = 'red';
  assert.equal(validatePreset(r).ok, false);
});
t('중복/누락 카탈로그 거부', () => {
  const list = clone(ENEMY_PRESETS); list[1] = clone(list[0]);
  assert.equal(validateCatalog(list).ok, false);
  assert.equal(validateCatalog(clone(ENEMY_PRESETS).slice(0, 5)).ok, false);
});
t('sparse 거부', () => {
  const list = clone(ENEMY_PRESETS); delete list[2];
  assert.equal(validateCatalog(list).ok, false);
});
t('던지는 getter 미실행', () => {
  let calls = 0;
  const p = clone(getPreset('bandit'));
  Object.defineProperty(p, 'grade', { enumerable: true, get() { calls += 1; throw new Error('x'); } });
  assert.equal(validatePreset(p).ok, false);
  assert.equal(calls, 0);
  const q = clone(getPreset('bandit'));
  Object.defineProperty(q.slots.chest, 'glow', { enumerable: false, get() { calls += 1; throw new Error('x'); } });
  assert.equal(validatePreset(q).ok, false);
  assert.equal(calls, 0);
});
t('거울 쌍 불일치 거부', () => {
  const p = clone(getPreset('guardian'));
  p.slots.shoulderR.trisDesktop += 10;
  assert.equal(validatePreset(p).ok, false);
});
t('무기/보조 불일치 거부', () => {
  const p = clone(getPreset('fallen_knight')); p.weapon = 'staff';
  assert.equal(validatePreset(p).ok, false);
  const q = clone(getPreset('bandit')); q.offhand = 'shield';
  assert.equal(validatePreset(q).ok, false);
});

console.log(`QA ${pass} pass, 0 fail`);
