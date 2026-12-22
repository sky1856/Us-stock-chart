// AAA9 QA — skill_rune_tree_v47 독립 검증 (node 실행)
import {
  RUNE_NODES, CLASS_IDS, CLASS_SKILLS, CLASS_BRANCHES, TIER_TABLE, EFFECT_CAPS,
  validateNode, validateCatalog, getNode, listNodes, computeEffects, planAllocate, planReset,
} from '../src/rpg/skill_rune_tree_v47.js';

let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.log('FAIL', label); } }
function cloneNode(id) { const n = getNode(id); return { ...n, prereq: [...n.prereq], effects: { ...n.effects } }; }

// 카탈로그 기본
ok(RUNE_NODES.length === 48, '48 nodes');
ok(validateCatalog().ok, 'catalog valid: ' + validateCatalog().errors.join(','));
for (const c of CLASS_IDS) {
  ok(listNodes(c).length === 12, `${c} 12 nodes`);
  for (let t = 1; t <= 4; t++) ok(listNodes(c).filter((n) => n.tier === t).length === 3, `${c} tier${t} 3`);
  for (const b of CLASS_BRANCHES[c]) ok(listNodes(c).filter((n) => n.branch === b).length === 4, `${c}/${b} 4`);
  for (const s of CLASS_SKILLS[c]) ok(listNodes(c).some((n) => n.skillId === s), `${c} skill ${s} covered`);
  ok(listNodes(c).filter((n) => n.kind === 'keystone').length === 3, `${c} 3 keystone candidates`);
}
ok(listNodes('archer').length === 0 && listNodes('paladin').length === 0, 'alias classes rejected');
ok(getNode('constructor') === null && getNode('__proto__') === null && getNode(123) === null, 'prototype keys safe');
ok(new Set(RUNE_NODES.map((n) => n.id)).size === 48, 'unique ids');
ok(new Set(RUNE_NODES.map((n) => n.nameKo)).size === 48, 'unique names');

// validateNode 반례
const base = cloneNode('war_might_heavy_grip');
ok(validateNode(base).ok, 'base node valid');
ok(!validateNode({ ...base, classId: 'archer' }).ok, 'archer rejected');
ok(!validateNode({ ...base, classId: 'constructor' }).ok, 'constructor class rejected');
ok(!validateNode({ ...base, branch: 'flame' }).ok, 'other class branch rejected');
ok(!validateNode({ ...base, skillId: 'fireball' }).ok, 'other class skill rejected');
ok(!validateNode({ ...base, skillId: 'constructor' }).ok, 'constructor skill rejected');
ok(!validateNode({ ...base, nameKo: 'Heavy Grip' }).ok, 'english name rejected');
ok(!validateNode({ ...base, nameKo: 123 }).ok, 'numeric name rejected');
ok(!validateNode({ ...base, tier: 5 }).ok, 'tier 5 rejected');
ok(!validateNode({ ...base, maxRank: 99 }).ok, 'maxRank off-table rejected');
ok(!validateNode({ ...base, pointCost: 0 }).ok, 'pointCost off-table rejected');
ok(!validateNode({ ...base, levelReq: 1e250 }).ok, 'huge levelReq rejected');
ok(!validateNode({ ...base, effects: { skillDmgPct: 1e250 } }).ok, 'huge effect rejected');
ok(!validateNode({ ...base, effects: { skillDmgPct: Number.MAX_VALUE } }).ok, 'MAX_VALUE effect rejected');
ok(!validateNode({ ...base, effects: { skillDmgPct: EFFECT_CAPS.skillDmgPct.perRank + 1 } }).ok, 'effect over perRank cap');
ok(!validateNode({ ...base, effects: { unknownPct: 1 } }).ok, 'unknown effect key rejected');
ok(!validateNode({ ...base, effects: {} }).ok, 'empty effects rejected');
ok(!validateNode({ ...base, prereq: ['war_might_heavy_grip'] }).ok, 'tier1 prereq rejected');
const t2 = cloneNode('war_might_sundering');
ok(!validateNode({ ...t2, prereq: [] }).ok, 'tier2 empty prereq rejected');
ok(!validateNode({ ...t2, prereq: ['war_might_sundering'] }).ok, 'self prereq rejected');
const sparsePrereq = []; sparsePrereq.length = 1;
ok(!validateNode({ ...t2, prereq: sparsePrereq }).ok, 'sparse prereq rejected');
ok(!validateNode({ ...base, extra: 1 }).ok, 'unknown key rejected');
ok(!validateNode(null).ok && !validateNode([]).ok && !validateNode('x').ok, 'non-object node rejected');

// 던지는 getter 미실행
let getterCalls = 0;
const evilNode = { ...base };
Object.defineProperty(evilNode, 'nameKo', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!validateNode(evilNode).ok && getterCalls === 0, 'node getter not executed');
const evilEffects = {};
Object.defineProperty(evilEffects, 'skillDmgPct', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!validateNode({ ...base, effects: evilEffects }).ok && getterCalls === 0, 'effects getter not executed');

// validateCatalog 반례
ok(!validateCatalog(RUNE_NODES.slice(0, 47)).ok, '47 nodes rejected');
const dup = [...RUNE_NODES.slice(0, 47), RUNE_NODES[0]];
ok(!validateCatalog(dup).ok, 'duplicate catalog rejected');
const sparseCatalog = [...RUNE_NODES]; delete sparseCatalog[3];
ok(!validateCatalog(sparseCatalog).ok, 'sparse catalog rejected');
const wrongPrereq = RUNE_NODES.map((n) => n.id === 'war_might_sundering'
  ? { ...cloneNode(n.id), prereq: ['war_guard_iron_stance'] } : n);
ok(!validateCatalog(wrongPrereq).ok, 'cross-branch prereq rejected');

// planAllocate 정상 흐름: might 갈래를 티어 게이트까지 채운다
function alloc(state, nodeId, level = 60, points = 60) {
  return planAllocate({ classId: 'warrior', level, availablePoints: points, allocated: state, nodeId });
}
let state = {};
let r = alloc(state, 'war_might_heavy_grip');
ok(r.ok && r.newRank === 1 && r.spentPoints === 1 && r.remainingPoints === 59, 'allocate tier1');
state = r.allocated;
// 티어2는 하위 3포인트 게이트: 현재 1포인트라 거부
ok(!alloc(state, 'war_might_sundering').ok, 'tier2 gate blocks at 1pt');
state = alloc(state, 'war_might_heavy_grip').allocated;
state = alloc(state, 'war_might_heavy_grip').allocated; // 하위 3포인트
r = alloc(state, 'war_might_sundering');
ok(r.ok, 'tier2 after gate');
state = r.allocated;
// 최대 랭크
let full = { war_might_heavy_grip: 5 };
ok(!alloc(full, 'war_might_heavy_grip').ok, 'max rank blocked');
// 선행 미충족
ok(!alloc({}, 'war_might_sundering').ok, 'prereq unmet blocked');
// 레벨 요구
ok(!planAllocate({ classId: 'warrior', level: 5, availablePoints: 10, allocated: { war_might_heavy_grip: 3 }, nodeId: 'war_might_sundering' }).ok, 'level req blocked');
// 포인트 부족 / 총량 상한(레벨 초과 투자)
ok(!planAllocate({ classId: 'warrior', level: 60, availablePoints: 0, allocated: {}, nodeId: 'war_might_heavy_grip' }).ok, 'no points blocked');
ok(!planAllocate({ classId: 'warrior', level: 1, availablePoints: 60, allocated: { war_might_heavy_grip: 1 }, nodeId: 'war_guard_iron_stance' }).ok, 'spent over level blocked');
// 다른 직업 노드/별칭/미등록
ok(!planAllocate({ classId: 'mage', level: 60, availablePoints: 10, allocated: {}, nodeId: 'war_might_heavy_grip' }).ok, 'other class node blocked');
ok(!planAllocate({ classId: 'archer', level: 60, availablePoints: 10, allocated: {}, nodeId: 'war_might_heavy_grip' }).ok, 'archer allocate blocked');
ok(!alloc({}, 'constructor').ok, 'constructor node blocked');
// 위조 allocated
ok(!alloc({ war_might_heavy_grip: 99 }, 'war_guard_iron_stance').ok, 'forged rank blocked');
ok(!alloc({ mag_flame_ember: 1 }, 'war_might_heavy_grip').ok, 'other class allocated blocked');
ok(!alloc({ unknown_node: 1 }, 'war_might_heavy_grip').ok, 'unknown allocated blocked');
ok(!alloc({ war_might_sundering: 1 }, 'war_might_heavy_grip').ok, 'prereq-less allocated blocked');
ok(!alloc({ war_might_heavy_grip: 1.5 }, 'war_guard_iron_stance').ok, 'fractional rank blocked');
ok(!alloc({ war_might_heavy_grip: 0 }, 'war_guard_iron_stance').ok, 'zero rank blocked');
// 거대 수치
ok(!planAllocate({ classId: 'warrior', level: 1e250, availablePoints: 10, allocated: {}, nodeId: 'war_might_heavy_grip' }).ok, 'huge level blocked');
ok(!planAllocate({ classId: 'warrior', level: 60, availablePoints: Number.MAX_VALUE, allocated: {}, nodeId: 'war_might_heavy_grip' }).ok, 'huge points blocked');
// 외부 receiptId 주입 거부(정본 키 내부 생성)
ok(!planAllocate({ classId: 'warrior', level: 60, availablePoints: 10, allocated: {}, nodeId: 'war_might_heavy_grip', receiptId: 'x' }).ok, 'external receiptId rejected');
// 정산 키 중복(재전송) 차단
const first = alloc({}, 'war_might_heavy_grip');
ok(first.ok && typeof first.settlementKey === 'string' && first.saveSpec.atomic === true, 'settlement key + atomic spec');
ok(!planAllocate({ classId: 'warrior', level: 60, availablePoints: 60, allocated: {}, nodeId: 'war_might_heavy_grip', processedKeys: [first.settlementKey] }).ok, 'duplicate settlement blocked');
// getter 미실행: 요청/allocated/processedKeys
getterCalls = 0;
const evilReq = { classId: 'warrior', level: 60, availablePoints: 10, allocated: {} };
Object.defineProperty(evilReq, 'nodeId', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!planAllocate(evilReq).ok && getterCalls === 0, 'request getter not executed');
const evilAlloc = {};
Object.defineProperty(evilAlloc, 'war_might_heavy_grip', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!alloc(evilAlloc, 'war_guard_iron_stance').ok && getterCalls === 0, 'allocated getter not executed');
const sparseKeys = []; sparseKeys.length = 1;
ok(!planAllocate({ classId: 'warrior', level: 60, availablePoints: 10, allocated: {}, nodeId: 'war_might_heavy_grip', processedKeys: sparseKeys }).ok, 'sparse processedKeys rejected');

// 핵심 룬: might 만렙 경로 + 타 갈래 1포인트로 게이트 15 충족
const nearKeystone = {
  war_might_heavy_grip: 5, war_might_sundering: 3, war_might_colossus: 3, war_guard_iron_stance: 1,
}; // 하위 포인트 5+3+6+1=15
r = alloc(nearKeystone, 'war_might_world_splitter');
ok(r.ok && r.pointCost === 3, 'keystone allocate');
const withKeystone = r.allocated;
// 두 번째 핵심 룬 차단 (guard 갈래도 게이트 충족 상태로 위조 구성)
const twoKeystoneState = {
  ...withKeystone,
  war_guard_iron_stance: 5, war_guard_bulwark: 3, war_guard_aegis: 3,
};
ok(!alloc(twoKeystoneState, 'war_guard_undying').ok, 'second keystone blocked');
ok(!computeEffects('warrior', { ...twoKeystoneState, war_guard_undying: 1 }).ok, 'two keystones in state rejected');

// computeEffects
const fx = computeEffects('warrior', withKeystone);
ok(fx.ok && fx.keystoneId === 'war_might_world_splitter', 'effects keystone id');
ok(fx.totals.skillDmgPct === Math.min(fx.rawTotals.skillDmgPct, EFFECT_CAPS.skillDmgPct.total), 'effects total capped');
ok(fx.spentPoints === 15 + 3, 'effects spent points');
ok(computeEffects('warrior', {}).ok && computeEffects('warrior', {}).spentPoints === 0, 'empty effects ok');
ok(!computeEffects('archer', {}).ok, 'archer effects rejected');
ok(!computeEffects('warrior', { war_might_heavy_grip: 6 }).ok, 'over-rank effects rejected');
// 총합 상한 클램프 확인: crit 계열 몰빵 상태
const critState = {
  war_fury_battle_heat: 5, war_fury_blood_rush: 3, war_fury_berserk: 3,
  war_might_heavy_grip: 5, war_might_sundering: 3,
};
const critFx = computeEffects('warrior', critState);
ok(critFx.ok && critFx.totals.critPct <= EFFECT_CAPS.critPct.total, 'crit total within cap');

// planReset
const resetState = { war_might_heavy_grip: 5, war_might_sundering: 3 }; // 8포인트
r = planReset({ classId: 'warrior', allocated: resetState, silver: 1000 });
ok(r.ok && r.refundPoints === 8 && r.silverCost === 160 && r.remainingSilver === 840, 'reset plan');
ok(r.saveSpec.atomic === true && Object.keys(r.allocated).length === 0, 'reset atomic + cleared');
ok(!planReset({ classId: 'warrior', allocated: resetState, silver: 159 }).ok, 'reset silver short');
ok(!planReset({ classId: 'warrior', allocated: {}, silver: 1000 }).ok, 'reset empty blocked');
ok(!planReset({ classId: 'warrior', allocated: resetState, silver: 1e250 }).ok, 'reset huge silver blocked');
ok(!planReset({ classId: 'warrior', allocated: resetState, silver: 1000, receiptId: 'lst_001' }).ok, 'reset external receipt rejected');
const resetFirst = planReset({ classId: 'warrior', allocated: resetState, silver: 1000 });
ok(!planReset({ classId: 'warrior', allocated: resetState, silver: 1000, processedKeys: [resetFirst.settlementKey] }).ok, 'reset duplicate settlement blocked');
getterCalls = 0;
const evilReset = { classId: 'warrior', allocated: resetState };
Object.defineProperty(evilReset, 'silver', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
ok(!planReset(evilReset).ok && getterCalls === 0, 'reset getter not executed');

// 티어 표 정합
for (let t = 1; t <= 4; t++) {
  ok(RUNE_NODES.filter((n) => n.tier === t).every((n) => n.levelReq === TIER_TABLE[t].levelReq
    && n.pointCost === TIER_TABLE[t].pointCost && n.maxRank === TIER_TABLE[t].maxRank), `tier${t} table match`);
}

console.log(`AAA9 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
