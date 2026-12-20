// YY2 QA — act3_snow_dungeons_yy2
import {
  CATALOG, MONSTERS, STAGES, MAIN_ACT3_BOSS_ID, VERIFICATION_LEVELS,
  validateCatalog, getMonster, getStage, listStages, planEntry, planClearReward,
} from '../src/dungeon/act3_snow_dungeons_yy2.js';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL', label); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// 기본 카탈로그
ok(validateCatalog().ok, 'catalog ok');
ok(validateCatalog(clone(CATALOG)).ok, 'catalog clone ok');
ok(MONSTERS.length === 12 && STAGES.length === 7, 'counts 12/7');
ok(VERIFICATION_LEVELS.integration === 'unverified', 'verification levels');
ok(getMonster(MAIN_ACT3_BOSS_ID)?.rank === 'boss', 'boss lookup');
ok(getMonster('constructor') === null && getMonster(42) === null, 'lookup guards');
ok(getStage('fortress_4_throne')?.bossId === MAIN_ACT3_BOSS_ID, 'final stage boss');
ok(listStages().map((s) => s.order).join() === '1,2,3,4,5,6,7', 'stage order');

// 카탈로그 반례
const mut = (fn, label) => { const c = clone(CATALOG); fn(c); ok(!validateCatalog(c).ok, label); };
mut((c) => { c.monsters = []; }, 'empty monsters');
mut((c) => { c.stages = []; }, 'empty stages');
mut((c) => { c.act = 2; }, 'act mismatch');
mut((c) => { c.monsters[0].id = c.monsters[1].id; }, 'dup monster id');
mut((c) => { c.monsters[11].id = 'snow_king'; c.stages[6].bossId = 'snow_king'; }, 'boss id not main');
mut((c) => { c.monsters[11].phasePcts = [70, 40]; }, 'boss phases short');
mut((c) => { c.monsters[11].phasePcts = [40, 70, 15]; }, 'boss phases order');
mut((c) => { c.monsters[0].hp = 1e250; }, 'huge hp');
mut((c) => { c.monsters[0].hp = Number.MAX_VALUE; }, 'max hp');
mut((c) => { c.monsters[0].nameKo = 123; }, 'numeric name');
mut((c) => { c.monsters[0].nameKo = 'Frost Wolf'; }, 'english name');
mut((c) => { c.monsters[0].rank = 'constructor'; }, 'prototype rank');
mut((c) => { c.monsters[0].habitat = 'harbor'; }, 'unregistered habitat');
mut((c) => { c.monsters[0].lod.mobile.meshes = 500; }, 'mobile meshes 500');
mut((c) => { c.monsters[0].lod.mobile.tris = c.monsters[0].lod.desktop.tris + 1; }, 'mobile tris > desktop');
mut((c) => { c.monsters[0].lod.mobile.verts = c.monsters[0].lod.desktop.verts + 1; }, 'mobile verts > desktop');
mut((c) => { c.monsters[6].hp = 100; }, 'elite hp order');
mut((c) => { c.stages[0].packs[0].monsterId = 'glacier_brute'; }, 'pack elite not normal');
mut((c) => { c.stages[0].packs[0].monsterId = 'frost_archer'; }, 'pack habitat mismatch');
mut((c) => { c.stages[0].packs[0].monsterId = 'nope'; }, 'pack unregistered');
mut((c) => { c.stages[0].packs[0].count = 99; }, 'pack count cap');
mut((c) => { c.stages[0].packs.push({ monsterId: 'frost_wolf', count: 1 }); }, 'pack dup');
mut((c) => { c.stages[0].eliteId = 'frost_wolf'; }, 'elite slot normal');
mut((c) => { c.stages[2].bossId = 'glacier_brute'; }, 'boss slot elite');
mut((c) => { c.stages[3].habitat = 'glacier_cave'; }, 'fortress gate habitat');
mut((c) => { c.stages[1].recommendedLevel = 10; }, 'level monotonic');
mut((c) => { c.stages[6].bossId = 'fortress_captain'; }, 'final boss wrong');
mut((c) => { c.stages[5].bossId = MAIN_ACT3_BOSS_ID; }, 'boss two stages');
mut((c) => { c.stages[0].clearReward.silver = 999999; }, 'reward cap');
mut((c) => { delete c.stages[0].eliteId; }, 'stage missing key');
mut((c) => { c.monsters[0].extra = 1; }, 'monster extra key');

// 던지는 getter 미실행 / sparse
let getterRan = false;
const evil = clone(CATALOG);
Object.defineProperty(evil.monsters, '0', { get() { getterRan = true; throw new Error('boom'); } });
ok(!validateCatalog(evil).ok && !getterRan, 'throwing getter not run');
const sparse = clone(CATALOG); delete sparse.monsters[3];
ok(!validateCatalog(sparse).ok, 'sparse monsters');

// planEntry
const ids = listStages().map((s) => s.id);
ok(planEntry({ stageId: ids[0], clearedStageIds: [], level: 32 }).ok, 'entry first');
ok(!planEntry({ stageId: ids[3], clearedStageIds: ids.slice(0, 2), level: 40 }).ok, 'entry locked fortress');
ok(planEntry({ stageId: ids[3], clearedStageIds: ids.slice(0, 3), level: 40 }).ok, 'entry fortress after cave');
ok(!planEntry({ stageId: ids[1], clearedStageIds: [ids[1]], level: 40 }).ok, 'entry forged prefix');
ok(!planEntry({ stageId: 'nope', clearedStageIds: [], level: 40 }).ok, 'entry unregistered');
ok(!planEntry({ stageId: ids[0], clearedStageIds: [], level: 1e250 }).ok, 'entry huge level');
ok(planEntry({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), level: 32 }).alreadyCleared === true, 'entry already cleared');
let g2 = false;
const evilIn = { stageId: ids[0], level: 32 };
Object.defineProperty(evilIn, 'clearedStageIds', { enumerable: true, get() { g2 = true; return []; } });
ok(!planEntry(evilIn).ok && !g2, 'entry getter not run');

// planClearReward
const r1 = planClearReward({ stageId: ids[2], clearedStageIds: ids.slice(0, 3), claimedReceiptIds: [] });
ok(r1.ok && r1.silver === 900 && r1.xp === 3800 && r1.receiptId === `act3_snow_clear:${ids[2]}`, 'reward pay once');
const r2 = planClearReward({ stageId: ids[2], clearedStageIds: ids.slice(0, 3), claimedReceiptIds: [r1.receiptId] });
ok(r2.ok && r2.silver === 0 && r2.alreadyClaimed, 'reward duplicate zero');
ok(!planClearReward({ stageId: ids[2], clearedStageIds: ids.slice(0, 2), claimedReceiptIds: [] }).ok, 'reward not cleared');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: [ids[1]], claimedReceiptIds: [] }).ok, 'reward forged cleared');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: ['act3_snow_clear:nope'] }).ok, 'receipt unregistered');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: [42] }).ok, 'receipt forged type');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: [`act3_snow_clear:${ids[1]}`, `act3_snow_clear:${ids[1]}`] }).ok, 'receipt duplicate list');
ok(Array.isArray(r1.atomicSaveWith) && r1.atomicSaveWith.includes('claimedReceiptIds'), 'atomic save spec');
// 타 시스템 영수증이 공유 장부에 있어도 forged 오판 없이 정상 지급 (닷 반례)
const rOther = planClearReward({ stageId: ids[2], clearedStageIds: ids.slice(0, 3), claimedReceiptIds: ['boss_defeat:abyss_avatar', 'quest:act3_intro', 'bounty:2026-12-21'] });
ok(rOther.ok && rOther.silver === 900 && rOther.xp === 3800 && !rOther.alreadyClaimed, 'other receipts ignored, pay');
const rOtherDup = planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: ['boss_defeat:blood_lord', 'boss_defeat:blood_lord'] });
ok(rOtherDup.ok && rOtherDup.silver > 0, 'other receipt duplicates ignored');
const rOtherOwn = planClearReward({ stageId: ids[2], clearedStageIds: ids.slice(0, 3), claimedReceiptIds: ['boss_defeat:abyss_avatar', r1.receiptId] });
ok(rOtherOwn.ok && rOtherOwn.silver === 0 && rOtherOwn.alreadyClaimed, 'other + own receipt already claimed');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: ['act3_snow_clear:'] }).ok, 'own receipt malformed empty');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: ['act3_snow_clear:CAVE_1'] }).ok, 'own receipt malformed case');
ok(!planClearReward({ stageId: ids[0], clearedStageIds: ids.slice(0, 1), claimedReceiptIds: [''] }).ok, 'receipt empty string forged');

console.log(`YY2 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
