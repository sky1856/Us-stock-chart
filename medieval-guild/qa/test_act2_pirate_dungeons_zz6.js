// ZZ6 QA: node medieval-guild/qa/test_act2_pirate_dungeons_zz6.js
import {
  MONSTERS, STAGES, ACT2_BOSS_ID, validateCatalog, validateMonster, validateStage,
  getMonster, getStage, listMonsters, listStages, planEntry, planClearReward,
} from '../src/dungeon/act2_pirate_dungeons_zz6.js';

let pass = 0, fail = 0;
function t(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const ids = STAGES.map((s) => s.id);

// 카탈로그 기본
const cat = validateCatalog();
t('catalog ok', cat.ok === true);
t('monsters 12', cat.monsters === 12);
t('stages 7', cat.stages === 7);
t('grade counts', cat.counts.normal === 6 && cat.counts.elite === 3 && cat.counts.miniboss === 2 && cat.counts.boss === 1);
t('boss id single', MONSTERS.filter((m) => m.grade === 'boss')[0].id === ACT2_BOSS_ID);
t('list/get', listStages().length === 7 && listMonsters().length === 12 && getStage(ids[0]).order === 1 && getMonster('constructor') === null && getStage(123) === null);

// 몬스터 반례
const base = clone(MONSTERS[0]);
t('monster ok', validateMonster(base).ok);
t('huge hp', !validateMonster({ ...base, hp: 1e250 }).ok);
t('max atk', !validateMonster({ ...base, atk: Number.MAX_VALUE }).ok);
t('numeric name', !validateMonster({ ...base, nameKo: 123 }).ok);
t('english name', !validateMonster({ ...base, nameKo: 'Acolyte' }).ok);
t('proto grade', !validateMonster({ ...base, grade: 'constructor' }).ok);
t('bad habitat', !validateMonster({ ...base, habitat: 'snow' }).ok);
t('mobile verts>desktop', !validateMonster({ ...base, vertsMobile: base.vertsDesktop + 1 }).ok);
t('mobile meshes 500', !validateMonster({ ...base, meshesDesktop: 600, meshesMobile: 500 }).ok);
t('mobile tris>desktop', !validateMonster({ ...base, trisMobile: base.trisDesktop + 1 }).ok);
t('nonboss phases', !validateMonster({ ...base, phases: [50] }).ok);
const boss = clone(MONSTERS[11]);
t('boss ok', validateMonster(boss).ok);
t('boss wrong id', !validateMonster({ ...boss, id: 'pirate_king' }).ok);
t('boss phases ascending', !validateMonster({ ...boss, phases: [15, 40, 70] }).ok);
t('boss phases 100', !validateMonster({ ...boss, phases: [100, 40] }).ok);
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'hp', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
t('throwing getter rejected', !validateMonster(evil).ok && getterCalls === 0);
const evilHidden = { ...base };
Object.defineProperty(evilHidden, 'atk', { enumerable: false, get() { getterCalls++; return 1; } });
t('non-enumerable getter rejected', !validateMonster(evilHidden).ok && getterCalls === 0);

// 스테이지 반례
const byId = new Map(MONSTERS.map((m) => [m.id, m]));
const s1 = clone(STAGES[0]);
t('stage ok', validateStage(s1, byId).ok);
t('empty pack', !validateStage({ ...s1, pack: [] }, byId).ok);
const sparsePack = []; sparsePack.length = 2; sparsePack[1] = { monsterId: 'coral_golem', count: 1 };
t('sparse pack', !validateStage({ ...s1, pack: sparsePack }, byId).ok);
t('unregistered monster', !validateStage({ ...s1, pack: [{ monsterId: 'constructor', count: 1 }] }, byId).ok);
t('habitat mismatch', !validateStage({ ...s1, pack: [{ monsterId: 'deck_rat_pirate', count: 1 }] }, byId).ok);
t('dup pack entry', !validateStage({ ...s1, pack: [{ monsterId: 'coral_golem', count: 1 }, { monsterId: 'coral_golem', count: 2 }] }, byId).ok);
t('huge reward', !validateStage({ ...s1, rewardSilver: 1e250 }, byId).ok);
t('elite count cap', !validateStage({ ...clone(STAGES[1]), pack: [{ monsterId: 'tide_wraith', count: 9 }] }, byId).ok);

// 카탈로그 반례
const dupMons = clone(MONSTERS); dupMons.push(clone(MONSTERS[0]));
t('dup monster catalog', !validateCatalog(dupMons, STAGES).ok);
const lvlBack = clone(STAGES); lvlBack[5].recommendedLevel = 10;
t('level regression', !validateCatalog(MONSTERS, lvlBack).ok);
const gateDrop2 = clone(STAGES); gateDrop2[3].recommendedLevel = 19;
t('gate drop >1', !validateCatalog(MONSTERS, gateDrop2).ok);
const zoneSwap = clone(STAGES); zoneSwap[0].zone = 'pirate_ship';
t('zone order', !validateCatalog(MONSTERS, zoneSwap).ok);
const bossEarly = clone(STAGES);
bossEarly[5].pack = [{ monsterId: ACT2_BOSS_ID, count: 1 }];
t('boss not final', !validateCatalog(MONSTERS, bossEarly).ok);

// planEntry
t('entry first', planEntry({ stageId: ids[0], clearedStageIds: [], level: 18 }).ok);
t('entry locked skip', !planEntry({ stageId: ids[2], clearedStageIds: [], level: 30 }).ok);
t('entry forged cleared', !planEntry({ stageId: ids[3], clearedStageIds: [ids[0], ids[2]], level: 30 }).ok);
t('entry gate crossing', planEntry({ stageId: ids[3], clearedStageIds: ids.slice(0, 3), level: 21 }).gateCrossing === true);
t('entry replay cleared', planEntry({ stageId: ids[0], clearedStageIds: ids.slice(0, 3), level: 30 }).ok);
t('entry under level flag', planEntry({ stageId: ids[0], clearedStageIds: [], level: 5 }).underLevel === true);
t('entry bad level', !planEntry({ stageId: ids[0], clearedStageIds: [], level: 1e250 }).ok);
const evilEntry = { stageId: ids[0], clearedStageIds: [] };
Object.defineProperty(evilEntry, 'level', { enumerable: true, get() { getterCalls++; return 20; } });
t('entry getter not called', !planEntry(evilEntry).ok && getterCalls === 0);
const sparseCleared = []; sparseCleared.length = 1;
t('entry sparse cleared', !planEntry({ stageId: ids[1], clearedStageIds: sparseCleared, level: 20 }).ok);

// planClearReward
const r1 = planClearReward({ stageId: ids[0], runId: 'run1', clearedStageIds: [ids[0]], claimedReceiptIds: [] });
t('reward pay', r1.ok && !r1.duplicate && r1.silver === 120 && r1.atomicSave === true);
t('reward duplicate zero', (() => {
  const r = planClearReward({ stageId: ids[0], runId: 'run1', clearedStageIds: [ids[0]], claimedReceiptIds: [r1.receiptId] });
  return r.ok && r.duplicate && r.silver === 0 && r.exp === 0;
})());
t('reward other-ledger receipts ignored', (() => {
  const r = planClearReward({ stageId: ids[0], runId: 'run2', clearedStageIds: [ids[0]],
    claimedReceiptIds: ['act3_snow:s1_glacier:run2', 'receipt:forged', 'bounty:daily:2026-12-21'] });
  return r.ok && !r.duplicate && r.silver === 120;
})());
t('reward missing clear', !planClearReward({ stageId: ids[1], runId: 'r', clearedStageIds: [ids[0]], claimedReceiptIds: [] }).ok);
t('reward forged clear', !planClearReward({ stageId: ids[1], runId: 'r', clearedStageIds: [ids[1]], claimedReceiptIds: [] }).ok);
t('reward bad runId', !planClearReward({ stageId: ids[0], runId: '../etc', clearedStageIds: [ids[0]], claimedReceiptIds: [] }).ok);
t('reward claimed non-string', !planClearReward({ stageId: ids[0], runId: 'r', clearedStageIds: [ids[0]], claimedReceiptIds: [42] }).ok);
const bossReward = planClearReward({ stageId: ids[6], runId: 'final1', clearedStageIds: ids, claimedReceiptIds: [] });
t('boss reward record', bossReward.ok && bossReward.bossDefeatRecord === 'boss_defeat:fallen_archbishop');
const evilReward = { stageId: ids[0], clearedStageIds: [ids[0]], claimedReceiptIds: [] };
Object.defineProperty(evilReward, 'runId', { enumerable: true, get() { getterCalls++; return 'x'; } });
t('reward getter not called', !planClearReward(evilReward).ok && getterCalls === 0);

console.log(`ZZ6 QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
