import assert from 'node:assert/strict';
import {
  ELITE_AFFIXES, validateAffix, validateCatalog, getAffix, listAffixes,
  scaledPowerPct, planEliteSpawn, validateSpawn, validateAffixInstance,
  planAffixTrigger, planSpawnAffixTrigger,
} from '../src/act1_elites_affixes_v48.js';

let pass = 0;
const t = (name, fn) => { fn(); pass++; };

t('catalog 8 valid', () => {
  assert.equal(ELITE_AFFIXES.length, 8);
  assert.deepEqual(validateCatalog(), { ok: true, count: 8 });
  assert.deepEqual(ELITE_AFFIXES.map((a) => a.nameKo), ['용암', '냉기', '번개', '흡혈', '분열', '결계', '광폭', '침묵']);
});

t('list/get copies, prototype keys', () => {
  const l = listAffixes(); l[0].nameKo = 'x'; l[0].incompatibleWith.push('x');
  assert.notEqual(ELITE_AFFIXES[0].nameKo, 'x');
  assert.equal(getAffix('molten').nameKo, '용암');
  assert.equal(getAffix('constructor'), null);
  assert.equal(getAffix('__proto__'), null);
  assert.equal(getAffix(42), null);
});

t('tampered affix rejected', () => {
  assert.equal(validateAffix({ ...ELITE_AFFIXES[0], basePowerPct: 999 }).ok, false);
  assert.equal(validateAffix({ ...ELITE_AFFIXES[0], nameKo: 'Molten' }).ok, false);
  assert.equal(validateAffix({ ...ELITE_AFFIXES[0], extra: 1 }).ok, false);
  assert.equal(validateAffix(null).ok, false);
});

t('duplicate/missing/sparse catalog', () => {
  const dup = listAffixes(); dup[1] = dup[0]; assert.equal(validateCatalog(dup).ok, false);
  assert.equal(validateCatalog(listAffixes().slice(0, 7)).ok, false);
  const sparse = listAffixes(); delete sparse[3]; assert.equal(validateCatalog(sparse).ok, false);
});

t('scaling 정본: 용암 Lv16 = 42, 게이트/상한', () => {
  assert.equal(scaledPowerPct('molten', 6), 35);
  assert.equal(scaledPowerPct('molten', 16), 42); // 35 * 1.20
  assert.equal(scaledPowerPct('molten', 5), null);
  assert.equal(scaledPowerPct('molten', 30), Math.min(70, Math.round(35 * 1.48)));
  assert.equal(scaledPowerPct('nope', 16), null);
  assert.equal(scaledPowerPct('molten', 1e250), null);
});

// 닷 반례 회귀: 생성 42% → 발동도 42% (기본값 35%로 복귀 금지)
t('생성→발동 위력 일관 (Lv16 용암 42% 유지)', () => {
  const spawn = planEliteSpawn({ tier: 'rare', level: 16, affixIds: ['molten', 'lightning', 'silence'] });
  assert.equal(spawn.ok, true);
  assert.equal(spawn.affixes[0].powerPct, 42);
  const trig = planSpawnAffixTrigger({ spawn, affixId: 'molten', nowSec: 100, lastTriggerSec: null, distanceM: 2, targetAlive: true, casterAlive: true });
  assert.equal(trig.ok, true);
  assert.equal(trig.powerPct, 42);
  assert.notEqual(trig.powerPct, 35);
  // 인스턴스 직접 발동 경로도 동일
  const direct = planAffixTrigger({ instance: spawn.affixes[0], nowSec: 100, distanceM: 2, targetAlive: true, casterAlive: true });
  assert.equal(direct.powerPct, 42);
});

t('전 접두사·전 레벨 생성→발동 위력 일치', () => {
  for (const a of ELITE_AFFIXES) {
    for (let level = a.minLevel; level <= 30; level++) {
      const spawn = planEliteSpawn({ tier: 'elite', level, affixIds: [a.id] });
      assert.equal(spawn.ok, true);
      const trig = planSpawnAffixTrigger({
        spawn, affixId: a.id, nowSec: 0, lastTriggerSec: null,
        distanceM: 0, targetAlive: true, casterAlive: true, hpPct: 10,
      });
      assert.equal(trig.ok, true, `${a.id} Lv${level}`);
      assert.equal(trig.powerPct, spawn.affixes[0].powerPct);
      assert.equal(trig.powerPct, scaledPowerPct(a.id, level));
    }
  }
});

t('확정 위력 누락/기본값 대체/위조 거부 (폴백 없음)', () => {
  const spawn = planEliteSpawn({ tier: 'elite', level: 16, affixIds: ['molten'] });
  const inst = spawn.affixes[0];
  const { powerPct, ...missing } = inst;
  assert.equal(validateAffixInstance(missing).ok, false);
  assert.equal(planAffixTrigger({ instance: missing, nowSec: 0, distanceM: 1, targetAlive: true, casterAlive: true }).ok, false);
  // 기본값 35로 되돌린 인스턴스도 거부
  assert.equal(validateAffixInstance({ ...inst, powerPct: 35 }).reason, 'power-mismatch');
  assert.equal(validateAffixInstance({ ...inst, powerPct: 999 }).ok, false);
  assert.equal(validateAffixInstance({ ...inst, level: 20 }).reason, 'power-mismatch');
  assert.equal(validateAffixInstance({ ...inst, cooldownSec: 0 }).ok, false);
  assert.equal(validateAffixInstance({ ...inst, contractVersion: 'old' }).ok, false);
  assert.equal(validateAffixInstance({ ...inst, extra: 1 }).ok, false);
});

t('spawn 변조 거부', () => {
  const spawn = planEliteSpawn({ tier: 'champion', level: 16, affixIds: ['molten', 'berserk'] });
  assert.equal(validateSpawn(spawn).ok, true);
  const forged = { ...spawn, affixes: [{ ...spawn.affixes[0], powerPct: 35 }, spawn.affixes[1]] };
  assert.equal(validateSpawn(forged).ok, false);
  assert.equal(planSpawnAffixTrigger({ spawn: forged, affixId: 'molten', nowSec: 0, distanceM: 1, targetAlive: true, casterAlive: true }).ok, false);
  assert.equal(planSpawnAffixTrigger({ spawn, affixId: 'frost', nowSec: 0, distanceM: 1, targetAlive: true, casterAlive: true }).reason, 'affix-not-spawned');
});

t('tier cap / level gate / duplicate / incompatible / unknown', () => {
  assert.equal(planEliteSpawn({ tier: 'elite', level: 20, affixIds: ['molten', 'lightning'] }).reason, 'affix-count');
  assert.equal(planEliteSpawn({ tier: 'rare', level: 20, affixIds: [] }).ok, false);
  const gate = planEliteSpawn({ tier: 'elite', level: 5, affixIds: ['molten'] });
  assert.equal(gate.reason, 'affix-level-gate'); assert.equal(gate.minLevel, 6);
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['molten', 'molten'] }).reason, 'affix-duplicate');
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['molten', 'frost'] }).reason, 'affix-incompatible');
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['splitting', 'barrier'] }).ok, false);
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: ['__proto__'] }).ok, false);
  assert.equal(planEliteSpawn({ tier: 'boss', level: 20, affixIds: ['molten'] }).ok, false);
  assert.equal(planEliteSpawn({ tier: 'constructor', level: 20, affixIds: ['molten'] }).ok, false);
});

t('huge/non-finite/sparse/getter 입력 거부, getter 미실행', () => {
  assert.equal(planEliteSpawn({ tier: 'elite', level: 1e250, affixIds: ['molten'] }).ok, false);
  assert.equal(planEliteSpawn({ tier: 'elite', level: Number.MAX_VALUE, affixIds: ['molten'] }).ok, false);
  assert.equal(planEliteSpawn(null).ok, false);
  const sparse = ['molten']; sparse.length = 2;
  assert.equal(planEliteSpawn({ tier: 'champion', level: 20, affixIds: sparse }).ok, false);
  let calls = 0;
  const evil = { tier: 'elite', affixIds: ['molten'] };
  Object.defineProperty(evil, 'level', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planEliteSpawn(evil).ok, false);
  assert.equal(calls, 0);
  const spawn = planEliteSpawn({ tier: 'elite', level: 16, affixIds: ['molten'] });
  const evilInst = { ...spawn.affixes[0] };
  Object.defineProperty(evilInst, 'powerPct', { enumerable: false, get() { calls++; throw new Error('boom'); } });
  assert.equal(validateAffixInstance(evilInst).ok, false);
  assert.equal(calls, 0);
});

t('trigger cooldown/range/dead 경계', () => {
  const spawn = planEliteSpawn({ tier: 'elite', level: 16, affixIds: ['frost'] });
  const inst = spawn.affixes[0];
  const ok = planAffixTrigger({ instance: inst, nowSec: 100, lastTriggerSec: null, distanceM: 5, targetAlive: true, casterAlive: true });
  assert.equal(ok.ok, true); assert.equal(ok.nextAvailableSec, 108);
  const cd = planAffixTrigger({ instance: inst, nowSec: 105, lastTriggerSec: 100, distanceM: 3, targetAlive: true, casterAlive: true });
  assert.equal(cd.reason, 'cooldown'); assert.equal(cd.remainingSec, 3);
  assert.equal(planAffixTrigger({ instance: inst, nowSec: 108, lastTriggerSec: 100, distanceM: 3, targetAlive: true, casterAlive: true }).ok, true);
  assert.equal(planAffixTrigger({ instance: inst, nowSec: 100, distanceM: 5.1, targetAlive: true, casterAlive: true }).reason, 'out-of-range');
  assert.equal(planAffixTrigger({ instance: inst, nowSec: 100, distanceM: 3, targetAlive: false, casterAlive: true }).reason, 'target-dead');
  assert.equal(planAffixTrigger({ instance: inst, nowSec: 100, distanceM: 3, targetAlive: true, casterAlive: false }).reason, 'caster-dead');
  assert.equal(planAffixTrigger({ instance: inst, nowSec: 50, lastTriggerSec: 100, distanceM: 3, targetAlive: true, casterAlive: true }).reason, 'time-order');
});

t('threshold 접두사: 광폭/분열 체력 임계', () => {
  const berserk = planEliteSpawn({ tier: 'elite', level: 20, affixIds: ['berserk'] }).affixes[0];
  assert.equal(planAffixTrigger({ instance: berserk, nowSec: 0, casterAlive: true, hpPct: 31 }).reason, 'hp-threshold');
  assert.equal(planAffixTrigger({ instance: berserk, nowSec: 0, casterAlive: true, hpPct: 30 }).ok, true);
  assert.equal(planAffixTrigger({ instance: berserk, nowSec: 0, casterAlive: true }).ok, false);
  const barrier = planEliteSpawn({ tier: 'elite', level: 20, affixIds: ['barrier'] }).affixes[0];
  assert.equal(planAffixTrigger({ instance: barrier, nowSec: 0, casterAlive: true }).ok, true); // 자기 주기: 거리/대상 무관
});

console.log(`GGG4 QA ${pass} pass, 0 fail`);
