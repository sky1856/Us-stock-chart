// XX7 QA — passive_tree_xx7
import {
  PASSIVE_NODES, CLASS_IDS, validateNode, validateCatalog,
  getNode, listNodes, planAllocation, getPassiveIconSvg,
} from '../src/rpg/passive_tree_xx7.js';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL', label); } };
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
ok(PASSIVE_NODES.length === 24, '24 nodes');
ok(validateCatalog().ok, 'catalog valid: ' + validateCatalog().errors.join(','));
for (const c of CLASS_IDS) {
  ok(listNodes({ classId: c }).nodes.length === 6, `${c} 6 nodes`);
  for (let t = 1; t <= 3; t++) ok(listNodes({ classId: c, tier: t }).nodes.length === 2, `${c} tier${t} 2`);
}
ok(new Set(PASSIVE_NODES.map((n) => n.id)).size === 24, 'unique ids');
ok(new Set(PASSIVE_NODES.map((n) => n.motif)).size === 24, 'unique motifs');
for (const n of PASSIVE_NODES) ok(validateNode(clone(n)).ok, `node valid ${n.id}`);

// 아이콘: 24종 전부 상이, 인라인 ID 무중복, tiny size
const svgs = PASSIVE_NODES.map((n) => getPassiveIconSvg(n.id, { idPrefix: 'fix' }).svg);
ok(new Set(svgs).size === 24, '24 unique svgs');
const inline = [1, 2, 3].map(() => getPassiveIconSvg('war_iron_skin').svg).join('');
const gids = [...inline.matchAll(/linearGradient id="([^"]+)"/g)].map((m) => m[1]);
ok(gids.length === 3 && new Set(gids).size === 3, 'inline gradient ids unique');
ok(gids.every((g) => inline.includes(`url(#${g})`)), 'gradient refs resolve');
ok(getPassiveIconSvg('war_iron_skin', { size: 0.0001 }).svg.includes('width="0.0001"') ||
   !getPassiveIconSvg('war_iron_skin', { size: 0.0001 }).svg.includes('width="0"'), 'tiny size not zero');
ok(!getPassiveIconSvg('war_iron_skin', { size: 1e-9 }).svg.includes('width="0"'), '1e-9 size not zero');
ok(getPassiveIconSvg('constructor').ok === false, 'prototype key id rejected');
ok(getPassiveIconSvg('war_iron_skin', { idPrefix: 'x" onload="1' }).ok === false, 'bad idPrefix rejected');
ok(getPassiveIconSvg('war_iron_skin', { size: 0 }).ok === false, 'size 0 rejected');
ok(getPassiveIconSvg('war_iron_skin', { size: Number.MAX_VALUE }).ok === false, 'huge size rejected');
let getterRan = false;
const evilOpts = {}; Object.defineProperty(evilOpts, 'size', { get() { getterRan = true; return 64; } });
ok(getPassiveIconSvg('war_iron_skin', evilOpts).ok === false && !getterRan, 'throwing/accessor option not executed');

// 노드 반례
const base = clone(getNode('war_iron_skin'));
const mut = (fn) => { const c = clone(base); fn(c); return validateNode(c); };
ok(!mut((c) => { c.classId = 'archer'; }).ok, 'archer alias rejected');
ok(!mut((c) => { c.classId = 'paladin'; }).ok, 'paladin rejected');
ok(!mut((c) => { c.nameKo = 123; }).ok, 'numeric name rejected');
ok(!mut((c) => { c.nameKo = 'Iron Skin'; }).ok, 'non-hangul name rejected');
ok(!mut((c) => { c.effects = { atkPct: 1e250 }; }).ok, 'huge effect rejected');
ok(!mut((c) => { c.effects = { atkPct: NaN }; }).ok, 'NaN effect rejected');
ok(!mut((c) => { c.effects = { flyPct: 3 }; }).ok, 'unregistered effect rejected');
ok(!mut((c) => { c.effects = {}; }).ok, 'empty effects rejected');
ok(!mut((c) => { c.maxRank = 99; }).ok, 'maxRank cap');
ok(!mut((c) => { c.pointCost = 0; }).ok, 'pointCost floor');
ok(!mut((c) => { c.tier = 4; }).ok, 'tier cap');
ok(!mut((c) => { c.prereq = ['war_heavy_blow']; }).ok, 'tier1 prereq rejected');
ok(!mut((c) => { c.extra = 1; }).ok, 'unknown key rejected');
const t2 = clone(getNode('war_blood_vigor'));
ok(!validateNode({ ...t2, prereq: [] }).ok, 'tier2 prereq required');
ok(!validateNode({ ...t2, prereq: ['mag_arcane_well'] }).ok, 'cross-class prereq rejected');
ok(!validateNode({ ...t2, prereq: ['nope'] }).ok, 'unregistered prereq rejected');
ok(!validateNode({ ...t2, prereq: ['war_iron_skin', 'war_iron_skin'] }).ok, 'duplicate prereq rejected');
// sparse / getter 카탈로그
const sparse = [...PASSIVE_NODES]; delete sparse[3];
ok(!validateCatalog(sparse).ok, 'sparse catalog rejected');
ok(!validateCatalog(PASSIVE_NODES.slice(0, 23)).ok, 'missing node rejected');
ok(!validateCatalog([...PASSIVE_NODES, clone(PASSIVE_NODES[0])]).ok, 'extra/duplicate rejected');
let catGetterRan = false;
const evilCat = [...PASSIVE_NODES];
Object.defineProperty(evilCat, '0', { get() { catGetterRan = true; return PASSIVE_NODES[0]; } });
ok(!validateCatalog(evilCat).ok && !catGetterRan, 'catalog accessor not executed');

// 배분 계획
const good = planAllocation({ classId: 'warrior', pointBudget: 12, ranks: { war_iron_skin: 5, war_blood_vigor: 3, war_undying_wall: 2 } });
ok(good.ok && good.spent === 5 + 3 + 4, 'allocation spent: ' + JSON.stringify(good));
ok(good.totals.defPct === 15 + 10 && good.totals.hpPct === 15 + 12, 'allocation totals');
ok(!planAllocation({ classId: 'warrior', pointBudget: 10, ranks: { war_blood_vigor: 1 } }).ok, 'prereq unmet rejected');
ok(!planAllocation({ classId: 'warrior', pointBudget: 2, ranks: { war_iron_skin: 5 } }).ok, 'over budget rejected');
ok(!planAllocation({ classId: 'warrior', pointBudget: 10, ranks: { mag_arcane_well: 1 } }).ok, 'cross-class rank rejected');
ok(!planAllocation({ classId: 'archer', pointBudget: 10, ranks: {} }).ok, 'alias class allocation rejected');
ok(!planAllocation({ classId: 'warrior', pointBudget: 10, ranks: { war_iron_skin: 6 } }).ok, 'rank over max rejected');
ok(!planAllocation({ classId: 'warrior', pointBudget: 1e250, ranks: {} }).ok, 'huge budget rejected');
ok(!planAllocation({ classId: 'warrior', pointBudget: 10, ranks: { constructor: 1 } }).ok, 'prototype rank rejected');
const empty = planAllocation({ classId: 'mage', pointBudget: 0, ranks: {} });
ok(empty.ok && empty.spent === 0, 'empty allocation ok');
// 총합 클램프: 전사 def 최대 구성
const clampPlan = planAllocation({ classId: 'warrior', pointBudget: 30, ranks: { war_iron_skin: 5, war_blood_vigor: 3, war_undying_wall: 2, war_heavy_blow: 5, war_charge_mastery: 3, war_executioner: 2 } });
ok(clampPlan.ok, 'full tree ok: ' + clampPlan.errors.join(','));
ok(Object.values(clampPlan.totals).every((v) => v <= 36), 'totals within caps');
// 필터 반례
ok(!listNodes({ classId: 'constructor' }).ok, 'filter prototype rejected');
ok(!listNodes({ tier: 9 }).ok, 'filter tier rejected');
ok(getNode('nope') === null && getNode(42) === null, 'getNode misses');

console.log(`XX7 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
