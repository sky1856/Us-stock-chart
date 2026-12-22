// OO3 QA — node medieval-guild/tests/test_oo3_act2_harbor.mjs
import {
  HARBOR, HARBOR_ZONES, HARBOR_NPCS, HARBOR_SHOPS, HARBOR_QUESTS, HARBOR_DATA,
  VERIFICATION_LEVELS, MODULE_VERIFICATION, validateHarborData,
  getZone, getNpc, getShop, getQuest, canStartQuest, shopTotalSilver, isNpcOnDuty,
  REQUIRED_ZONE_IDS, REQUIRED_NPC_IDS, REQUIRED_SHOP_IDS, REQUIRED_QUEST_IDS,
  OBJECTIVE_TYPES, HARBOR_ITEM_IDS, HARBOR_ENEMY_IDS,
} from '../src/rpg/act2_harbor_data.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(HARBOR_DATA));

// 기본 데이터
ok(HARBOR.act === 2 && HARBOR.currency === 'silver', 'harbor meta');
ok(HARBOR_ZONES.length >= 4, 'zones>=4');
ok(HARBOR_NPCS.length === 4, 'npc exactly 4');
ok(HARBOR_SHOPS.length >= 1 && HARBOR_QUESTS.length >= 3, 'shops/quests');
ok(validateHarborData().ok, 'default valid: ' + validateHarborData().errors.join(','));
ok(MODULE_VERIFICATION.level === VERIFICATION_LEVELS.DATA_DEFINITION
  && !MODULE_VERIFICATION.loadVerified && !MODULE_VERIFICATION.renderVerified
  && !MODULE_VERIFICATION.judgmentVerified && MODULE_VERIFICATION.numbersAreTestHypotheses, 'verification levels');
ok(Object.isFrozen(HARBOR_NPCS) && Object.isFrozen(HARBOR_QUESTS[0].rewards), 'frozen');
ok(REQUIRED_ZONE_IDS.every((id) => HARBOR_ZONES.some((z) => z.id === id))
  && REQUIRED_NPC_IDS.every((id) => HARBOR_NPCS.some((n) => n.id === id))
  && REQUIRED_SHOP_IDS.every((id) => HARBOR_SHOPS.some((s) => s.id === id))
  && REQUIRED_QUEST_IDS.every((id) => HARBOR_QUESTS.some((q) => q.id === id)), 'required composition registered');
ok(HARBOR_QUESTS.every((q) => q.objectives.every((o) => o.type in OBJECTIVE_TYPES)), 'objective types registered');
ok(HARBOR_ITEM_IDS.includes('storm_lantern_oil') && HARBOR_ENEMY_IDS.includes('drowned_bellkeeper'), 'item/enemy registries');

// 조회 fail-closed
ok(getNpc('salt_merchant_ila')?.role === 'shopkeeper', 'getNpc');
ok(getZone(null) === null && getShop(42) === null && getQuest('nope') === null && getNpc('__proto__') === null, 'lookup fail-closed');

// 퀘스트 게이트
ok(canStartQuest('harbor_arrival', { level: 12, completedQuestIds: [] }).ok, 'quest start ok');
ok(!canStartQuest('bell_beyond_light', { level: 99, completedQuestIds: ['harbor_arrival'] }).ok, 'missing prereq');
ok(canStartQuest('bell_beyond_light', { level: 15, completedQuestIds: ['harbor_arrival', 'dim_lighthouse', 'salt_for_the_fleet'] }).ok, 'chain complete');
ok(!canStartQuest('harbor_arrival', { level: 11, completedQuestIds: [] }).ok, 'level gate');
ok(!canStartQuest('harbor_arrival', { level: 12, completedQuestIds: ['harbor_arrival'] }).ok, 'already done');
for (const bad of [null, [], { level: '12', completedQuestIds: [] }, { level: 12 }, { level: 12, completedQuestIds: [null] }, { level: NaN, completedQuestIds: [] }, { level: 12.5, completedQuestIds: [] }]) {
  ok(!canStartQuest('harbor_arrival', bad).ok, 'bad player ' + JSON.stringify(bad));
}
ok(!canStartQuest(null, { level: 99, completedQuestIds: [] }).ok, 'bad quest id');

// 상점 총액
ok(shopTotalSilver('salt_exchange', 'gray_salt_pouch', 3) === 135, 'shop total');
ok(shopTotalSilver('salt_exchange', 'gray_salt_pouch', 100000) === 4500000, 'unlimited stock');
ok(shopTotalSilver('ship_chandlery', 'storm_lantern', 5) === null, 'over stock');
for (const q of [0, -1, 1.5, NaN, Infinity, '2', null, Number.MAX_SAFE_INTEGER]) {
  ok(shopTotalSilver('salt_exchange', 'gray_salt_pouch', q) === null, 'bad qty ' + q);
}
ok(shopTotalSilver('nope', 'x', 1) === null && shopTotalSilver('salt_exchange', null, 1) === null, 'bad shop/item');

// 근무 시간 경계
ok(isNpcOnDuty('salt_merchant_ila', 7) && isNpcOnDuty('salt_merchant_ila', 20) && !isNpcOnDuty('salt_merchant_ila', 21) && !isNpcOnDuty('salt_merchant_ila', 6), 'duty bounds');
ok(isNpcOnDuty('lighthouse_keeper_mara', 0) && isNpcOnDuty('lighthouse_keeper_mara', 23), 'duty 24h');
for (const h of [-1, 24, 7.5, NaN, '7', null]) ok(!isNpcOnDuty('salt_merchant_ila', h), 'bad hour ' + h);

// 검증기 반례 (선제)
const badCases = [
  ['null data', () => null],
  ['array data', () => []],
  ['zones not array', (d) => { d.zones = {}; return d; }],
  ['npc null entry', (d) => { d.npcs[1] = null; return d; }],
  ['npc sparse', (d) => { d.npcs = new Array(4); d.npcs[0] = clone().npcs[0]; return d; }],
  ['duplicate zone id', (d) => { d.zones[1].id = d.zones[0].id; return d; }],
  ['zone overlap', (d) => { d.zones[1].rect = { ...d.zones[0].rect }; return d; }],
  ['zone bad rect NaN', (d) => { d.zones[0].rect.w = NaN; return d; }],
  ['zone unknown connection', (d) => { d.zones[0].connections = ['nowhere']; return d; }],
  ['zone one-way connection', (d) => { d.zones[0].connections = ['lighthouse']; return d; }],
  ['npc outside zone', (d) => { d.npcs[0].position = { x: 9999, z: 0 }; return d; }],
  ['npc bad schedule', (d) => { d.npcs[0].schedule = { fromHour: 22, toHour: 6 }; return d; }],
  ['npc empty dialogue', (d) => { d.npcs[0].dialogue = []; return d; }],
  ['shop unknown npc', (d) => { d.shops[0].npcId = 'ghost'; return d; }],
  ['shop npc zone mismatch', (d) => { d.shops[0].zoneId = 'dock'; return d; }],
  ['shop zero price', (d) => { d.shops[0].items[0].priceSilver = 0; return d; }],
  ['shop fractional price', (d) => { d.shops[0].items[0].priceSilver = 4.5; return d; }],
  ['shop null item', (d) => { d.shops[0].items[0] = null; return d; }],
  ['quest cycle', (d) => { d.quests[0].prerequisites = ['bell_beyond_light']; return d; }],
  ['quest self prereq', (d) => { d.quests[0].prerequisites = ['harbor_arrival']; return d; }],
  ['quest unknown prereq', (d) => { d.quests[1].prerequisites = ['ghost_quest']; return d; }],
  ['quest bad objective count', (d) => { d.quests[0].objectives[0].count = 0; return d; }],
  ['quest negative reward', (d) => { d.quests[0].rewards.silver = -5; return d; }],
  ['quest sparse prereq', (d) => { const a = new Array(2); a[1] = 'harbor_arrival'; d.quests[1].prerequisites = a; return d; }],
  // 닷 반례: 빈 배열 팩·필수 구성 누락
  ['empty pack all arrays', (d) => { d.zones = []; d.npcs = []; d.shops = []; d.quests = []; return d; }],
  ['empty zones', (d) => { d.zones = []; return d; }],
  ['empty npcs', (d) => { d.npcs = []; return d; }],
  ['empty shops', (d) => { d.shops = []; return d; }],
  ['empty quests', (d) => { d.quests = []; return d; }],
  ['missing required zone', (d) => { d.zones = d.zones.filter((z) => z.id !== 'lighthouse'); return d; }],
  ['missing required npc', (d) => { d.npcs = d.npcs.filter((n) => n.id !== 'lighthouse_keeper_mara'); return d; }],
  ['missing required shop', (d) => { d.shops = d.shops.filter((s) => s.id !== 'ship_chandlery'); return d; }],
  ['missing required quest', (d) => { d.quests = d.quests.filter((q) => q.id !== 'bell_beyond_light'); return d; }],
  ['missing harbor meta', (d) => { delete d.harbor; return d; }],
  ['zone no connections', (d) => { d.zones[0].connections = []; return d; }],
  ['npc no services', (d) => { d.npcs[0].services = []; return d; }],
  ['npc unregistered role', (d) => { d.npcs[0].role = 'king'; return d; }],
  ['npc unregistered service', (d) => { d.npcs[0].services = ['teleport']; return d; }],
  // 닷 반례: 미등록 목표 유형·유형별 대상 불일치
  ['quest unregistered objective type', (d) => { d.quests[0].objectives[0].type = 'fly'; return d; }],
  ['quest objective type constructor', (d) => { d.quests[0].objectives[0].type = 'constructor'; return d; }],
  ['quest talk target not npc', (d) => { d.quests[0].objectives[0].targetId = 'gray_salt_pouch'; return d; }],
  ['quest collect target unknown item', (d) => { d.quests[1].objectives[0].targetId = 'mystery_gem'; return d; }],
  ['quest deliver target is npc', (d) => { d.quests[2].objectives[0].targetId = 'salt_merchant_ila'; return d; }],
  ['quest defeat target not enemy', (d) => { d.quests[3].objectives[0].targetId = 'harbormaster_bren'; return d; }],
  ['shop unregistered item', (d) => { d.shops[0].items[0].itemId = 'mystery_gem'; return d; }],
  ['quest unregistered reward item', (d) => { d.quests[0].rewards.itemIds = ['mystery_gem']; return d; }],
];
for (const [name, make] of badCases) {
  let r; try { r = validateHarborData(make(clone())); } catch (e) { r = null; }
  ok(r && r.ok === false && r.errors.length > 0, 'counterexample: ' + name);
}

console.log(`OO3 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
