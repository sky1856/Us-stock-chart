// DDD10 QA — 로컬 node 실행: node medieval-guild/qa/test_act1_full_balance_sim.js
import {
  STAGES, CLASSES, validateStage, validateCatalog, getStage, listStages,
  xpForLevel, levelForXp, canonicalBossId, simulateRun, simulateMany, balanceReport,
} from '../src/rpg/act1_full_balance_sim_test.js';

let pass = 0; let fail = 0;
const eq = (name, cond) => { if (cond) { pass += 1; } else { fail += 1; console.log('FAIL', name); } };

// 카탈로그/단계
eq('catalog ok', validateCatalog(STAGES).ok === true);
eq('stages 7', listStages().length === 7);
eq('boss last', STAGES[STAGES.length - 1].id === 'blood_lord');
eq('getStage boss', getStage('blood_lord')?.nameKo === '아즈고라스');
eq('getStage unknown null', getStage('constructor') === null);
eq('alias azgorath', canonicalBossId('azgorath') === 'blood_lord');
eq('alias unknown', canonicalBossId('fallen_archbishop') === null);
eq('level monotonic', STAGES.every((s, i) => i === 0 || s.recLevel >= STAGES[i - 1].recLevel));

// XP 곡선
eq('xp L1=0', xpForLevel(1) === 0);
eq('xp invalid', xpForLevel(0) === null && xpForLevel(1e250) === null);
eq('levelForXp 0', levelForXp(0) === 1);
eq('level roundtrip', levelForXp(xpForLevel(16)) === 16);
eq('levelForXp huge rejected', levelForXp(Number.MAX_VALUE) === null);
eq('levelForXp NaN rejected', levelForXp(NaN) === null);

// 시뮬레이션 결정론/범위
for (const classId of CLASSES) {
  const a = simulateRun({ classId, seed: 42, skill: 'normal' });
  const b = simulateRun({ classId, seed: 42, skill: 'normal' });
  eq(`${classId} ok`, a.ok === true);
  eq(`${classId} deterministic`, JSON.stringify(a) === JSON.stringify(b));
  eq(`${classId} boss level 14-20`, a.bossLevel >= 14 && a.bossLevel <= 20);
  eq(`${classId} net silver >=0`, a.netSilver >= 0);
  eq(`${classId} boss record canonical`, a.bossRecord === 'boss_defeat:blood_lord');
  eq(`${classId} stages rows`, a.stages.length === 7);
  eq(`${classId} level grows`, a.finalLevel > a.stages[0].levelBefore);
}
const low = simulateRun({ classId: 'warrior', seed: 7, skill: 'low' });
const high = simulateRun({ classId: 'warrior', seed: 7, skill: 'high' });
eq('skill affects damage', low.bossDamagePct > high.bossDamagePct);
eq('skill affects time', low.totalMinutes > high.totalMinutes);
const seedA = simulateRun({ seed: 1 }); const seedB = simulateRun({ seed: 999 });
eq('seed variance bounded', Math.abs(seedA.totalMinutes - seedB.totalMinutes) / seedA.totalMinutes < 0.25);

// 밸런스 리포트
const report = balanceReport({ skill: 'normal' });
eq('balance normal ok', report.ok === true && report.failures.length === 0);
eq('balance bad skill', balanceReport({ skill: 'god' }).ok === false);

// 다회 요약
const many = simulateMany({ classId: 'mage', runs: 50, baseSeed: 100 });
eq('many ok', many.ok === true && many.runs === 50);
eq('many median in range', many.totalMinutes.median >= many.totalMinutes.min && many.totalMinutes.median <= many.totalMinutes.max);
eq('many runs cap', simulateMany({ runs: 100000 }).ok === false);

// 오염 입력 fail-closed
eq('archer rejected', simulateRun({ classId: 'archer' }).ok === false);
eq('paladin rejected', simulateRun({ classId: 'paladin' }).ok === false);
eq('huge seed rejected', simulateRun({ seed: 1e250 }).ok === false);
eq('extra key rejected', simulateRun({ seed: 1, receiptId: 'x' }).ok === false);
let getterCalls = 0;
const evil = {}; Object.defineProperty(evil, 'seed', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
eq('getter not executed', simulateRun(evil).ok === false && getterCalls === 0);
const evilStage = { ...STAGES[0] };
Object.defineProperty(evilStage, 'kills', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
eq('stage getter not executed', validateStage(evilStage).ok === false && getterCalls === 0);
const sparse = STAGES.slice(); delete sparse[2];
eq('sparse catalog rejected', validateCatalog(sparse).ok === false);
eq('duplicate catalog rejected', validateCatalog([...STAGES, STAGES[0]]).ok === false);
eq('huge enemyHp rejected', validateStage({ ...STAGES[0], enemyHp: Number.MAX_VALUE }).ok === false);
eq('numeric name rejected', validateStage({ ...STAGES[0], nameKo: 123 }).ok === false);
eq('english name rejected', validateStage({ ...STAGES[0], nameKo: 'Tutorial' }).ok === false);
eq('boss kills>1 rejected', validateStage({ ...STAGES[6], kills: 2 }).ok === false);
eq('level regression rejected', validateCatalog([STAGES[1], STAGES[0], STAGES[6]]).ok === false);

console.log(`QA ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
