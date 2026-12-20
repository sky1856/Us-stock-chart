// WW4 QA — act2_harbor_dungeons_ww4
import {
  validateCatalog, planEntry, planClearReward, getStage, getMonster, listStages,
  DEFAULT_CATALOG, STAGE_IDS, MONSTER_IDS, MAIN_ACT2_BOSS_ID,
} from '../src/dungeon/act2_harbor_dungeons_ww4.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(DEFAULT_CATALOG));
const bad = (name, mutate) => { const c = clone(); mutate(c); t(name, validateCatalog(c).ok === false); };

// 기본 카탈로그
const v = validateCatalog();
t('default ok', v.ok === true);
t('default errors empty', v.errors.length === 0);
t('stages 7', STAGE_IDS.length === 7);
t('monsters 12', MONSTER_IDS.length === 12);
t('boss id', MAIN_ACT2_BOSS_ID === 'fallen_archbishop');
t('getStage', getStage('cc1_tide_mouth')?.dungeonId === 'coastal_cave');
t('getStage unregistered', getStage('constructor') === null);
t('getStage numeric', getStage(123) === null);
t('getMonster', getMonster('harbor_warden')?.tier === 'miniboss');
t('listStages cave', listStages('coastal_cave').length === 3);
t('listStages fortress', listStages('harbor_fortress').length === 4);
t('listStages bad', listStages('fly') === null);

// 필수 구성 / 빈 팩
bad('empty dungeons', (c) => { c.dungeons = []; });
bad('empty stages', (c) => { c.stages = []; });
bad('empty monsters', (c) => { c.monsters = []; });
bad('missing stage', (c) => { c.stages.pop(); });
bad('missing monster', (c) => { c.monsters.pop(); });
bad('extra monster', (c) => { c.monsters.push({ ...c.monsters[0], id: 'rogue_mon' }); });
bad('dup monster id', (c) => { c.monsters[1].id = c.monsters[0].id; });
bad('catalog extra key', (c) => { c.extra = 1; });
t('catalog null', validateCatalog(null).ok === false);
t('catalog array', validateCatalog([]).ok === false);

// 몬스터 반례
bad('numeric name', (c) => { c.monsters[0].nameKo = '123'; });
bad('empty name', (c) => { c.monsters[0].nameKo = ' '; });
bad('unregistered tier', (c) => { c.monsters[0].tier = 'legendary'; });
bad('prototype tier', (c) => { c.monsters[0].tier = 'constructor'; });
bad('habitat unregistered', (c) => { c.monsters[0].habitats = ['sky']; });
bad('habitat empty', (c) => { c.monsters[0].habitats = []; });
bad('habitat dup', (c) => { c.monsters[0].habitats = ['coastal_cave', 'coastal_cave']; });
bad('hp huge', (c) => { c.monsters[0].hp = 1e250; });
bad('hp NaN', (c) => { c.monsters[0].hp = NaN; });
bad('atk Infinity', (c) => { c.monsters[0].atk = Infinity; });
bad('level 0', (c) => { c.monsters[0].level = 0; });
bad('silver inverted', (c) => { c.monsters[0].silverMin = c.monsters[0].silverMax + 1; });
bad('part socket unregistered', (c) => { c.monsters[0].parts[0].socket = 'TailSocket'; });
bad('part std unregistered', (c) => { c.monsters[0].parts[0].stdCode = 'STD_GOLD'; });
bad('part smoothing unregistered', (c) => { c.monsters[0].parts[0].smoothing = 'rough'; });
bad('part dup socket', (c) => { c.monsters[0].parts[1].socket = c.monsters[0].parts[0].socket; });
bad('parts empty', (c) => { c.monsters[0].parts = []; });
bad('mobile meshes 500', (c) => { c.monsters[0].lod.mobile.meshes = 500; });
bad('mobile tris gt desktop', (c) => { c.monsters[0].lod.mobile.tris = c.monsters[0].lod.desktop.tris + 1; });
bad('mobile verts gt desktop', (c) => { c.monsters[0].lod.mobile.verts = c.monsters[0].lod.desktop.verts + 1; });
bad('mobile meshes gt desktop', (c) => { c.monsters[0].lod.mobile.meshes = c.monsters[0].lod.desktop.meshes + 1; });
bad('desktop tris over cap', (c) => { c.monsters[0].lod.desktop.tris = 60001; c.monsters[0].lod.mobile.tris = 1; });
bad('second boss', (c) => { c.monsters[0].tier = 'boss'; });
bad('boss phases wrong', (c) => { c.bossPhases[0].hpPct = 80; });
bad('boss phases missing', (c) => { c.bossPhases = []; });

// 스테이지 반례
bad('stage dungeon unregistered', (c) => { c.stages[0].dungeonId = 'sky_fortress'; });
bad('stage order gap', (c) => { c.stages[1].order = 3; });
bad('unlock chain broken', (c) => { c.stages[1].unlockAfter = null; });
bad('unlock self', (c) => { c.stages[1].unlockAfter = c.stages[1].id; });
bad('unlock unregistered', (c) => { c.stages[1].unlockAfter = 'nowhere'; });
bad('first stage locked', (c) => { c.stages[0].unlockAfter = 'cc2_barnacle_deep'; });
bad('fortress gate broken', (c) => { c.stages[3].unlockAfter = null; });
bad('recLevel decrease', (c) => { c.stages[2].recLevel = 12; c.stages[2].minLevel = 12; });
bad('min gt rec', (c) => { c.stages[0].minLevel = 20; });
bad('pack unregistered monster', (c) => { c.stages[0].packs[0].monsterId = 'dragon'; });
bad('pack elite in normal pack', (c) => { c.stages[0].packs[0].monsterId = 'tidebound_brute'; });
bad('pack habitat mismatch', (c) => { c.stages[0].packs[0].monsterId = 'drowned_acolyte'; });
bad('pack count 0', (c) => { c.stages[0].packs[0].count = 0; });
bad('pack count huge', (c) => { c.stages[0].packs[0].count = 999; });
bad('pack dup', (c) => { c.stages[0].packs[1].monsterId = c.stages[0].packs[0].monsterId; });
bad('packs empty', (c) => { c.stages[0].packs = []; });
bad('elite slot normal', (c) => { c.stages[1].eliteId = 'tide_crab'; });
bad('elite habitat mismatch', (c) => { c.stages[1].eliteId = 'fortress_executioner'; });
bad('boss slot elite', (c) => { c.stages[2].bossId = 'coral_witch'; });
bad('main boss misplaced', (c) => { c.stages[2].bossId = 'fallen_archbishop'; c.stages[6].bossId = 'harbor_warden'; });
bad('reward silver over cap', (c) => { c.stages[0].reward.silver = 20001; });
bad('reward receipt forged', (c) => { c.stages[0].reward.receiptId = 'free_money'; });
bad('clearRecord forged', (c) => { c.stages[0].clearRecord = 'stage_clear:other'; });
bad('dungeon stage mismatch', (c) => { c.dungeons[0].stageIds[0] = 'hf1_outer_wall'; });
bad('dungeon act wrong', (c) => { c.dungeons[0].act = 1; });

// 오염 입력: sparse / 던지는 getter (미실행)
{
  const c = clone(); const sparse = []; sparse.length = 3; c.monsters = sparse;
  t('sparse monsters', validateCatalog(c).ok === false);
}
{
  const c = clone(); let ran = false;
  Object.defineProperty(c.monsters[0], 'hp', { enumerable: true, get() { ran = true; throw new Error('boom'); } });
  t('throwing getter rejected', validateCatalog(c).ok === false);
  t('throwing getter not run', ran === false);
}
{
  const c = clone(); c.stages[0].packs = new Array(2);
  t('sparse packs', validateCatalog(c).ok === false);
}

// planEntry
t('entry first ok', planEntry({ stageId: 'cc1_tide_mouth', level: 12, clearedStageIds: [] }).ok === true);
t('entry level low', planEntry({ stageId: 'cc1_tide_mouth', level: 11, clearedStageIds: [] }).ok === false);
t('entry locked', planEntry({ stageId: 'cc2_barnacle_deep', level: 20, clearedStageIds: [] }).ok === false);
t('entry chain skip forged', planEntry({ stageId: 'cc3_mother_nest', level: 20, clearedStageIds: ['cc2_barnacle_deep'] }).ok === false);
t('entry chain ok', planEntry({ stageId: 'cc3_mother_nest', level: 16, clearedStageIds: ['cc1_tide_mouth', 'cc2_barnacle_deep'] }).ok === true);
t('entry fortress gate', planEntry({ stageId: 'hf1_outer_wall', level: 20, clearedStageIds: ['cc1_tide_mouth', 'cc2_barnacle_deep'] }).ok === false);
t('entry fortress ok', planEntry({ stageId: 'hf1_outer_wall', level: 16, clearedStageIds: ['cc1_tide_mouth', 'cc2_barnacle_deep', 'cc3_mother_nest'] }).ok === true);
t('entry forged cleared', planEntry({ stageId: 'cc1_tide_mouth', level: 12, clearedStageIds: ['admin'] }).ok === false);
t('entry dup cleared', planEntry({ stageId: 'cc2_barnacle_deep', level: 14, clearedStageIds: ['cc1_tide_mouth', 'cc1_tide_mouth'] }).ok === false);
t('entry unregistered stage', planEntry({ stageId: 'constructor', level: 20, clearedStageIds: [] }).ok === false);
t('entry extra key', planEntry({ stageId: 'cc1_tide_mouth', level: 12, clearedStageIds: [], cheat: true }).ok === false);
t('entry underRecommended', planEntry({ stageId: 'cc2_barnacle_deep', level: 13, clearedStageIds: ['cc1_tide_mouth'] }).underRecommended === true);
{
  let ran = false; const inp = { stageId: 'cc1_tide_mouth', clearedStageIds: [] };
  Object.defineProperty(inp, 'level', { enumerable: true, get() { ran = true; return 99; } });
  t('entry getter rejected', planEntry(inp).ok === false);
  t('entry getter not run', ran === false);
}

// planClearReward
{
  const r = planClearReward({ stageId: 'cc1_tide_mouth', clearRecord: 'stage_clear:cc1_tide_mouth', claimedReceiptIds: [] });
  t('reward pay', r.ok && r.pay.silver === 400 && r.pay.xp === 900);
  t('reward atomic', Array.isArray(r.atomicSaveWith) && r.atomicSaveWith.includes('claimedReceiptIds'));
  const dup = planClearReward({ stageId: 'cc1_tide_mouth', clearRecord: 'stage_clear:cc1_tide_mouth', claimedReceiptIds: [r.receiptId] });
  t('reward duplicate blocked', dup.ok && dup.pay === null && dup.alreadyClaimed === true);
}
t('reward forged record', planClearReward({ stageId: 'cc1_tide_mouth', clearRecord: 'stage_clear:hf4_archbishop_chapel', claimedReceiptIds: [] }).ok === false);
t('reward forged claimed', planClearReward({ stageId: 'cc1_tide_mouth', clearRecord: 'stage_clear:cc1_tide_mouth', claimedReceiptIds: ['free'] }).ok === false);
t('reward unregistered', planClearReward({ stageId: 'nowhere', clearRecord: 'x', claimedReceiptIds: [] }).ok === false);
t('reward boss stage', planClearReward({ stageId: 'hf4_archbishop_chapel', clearRecord: 'stage_clear:hf4_archbishop_chapel', claimedReceiptIds: [] }).pay.silver === 8000);

console.log(`WW4 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
