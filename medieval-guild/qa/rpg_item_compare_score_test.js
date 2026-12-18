// item_compare_score.js 단위 테스트 (MUSE, 블록 Z2) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_item_compare_score_test.js
import {
  CLASS_IDS, CLASS_WEIGHTS, normalizeClassId, normalizeSlot, normalizeItem,
  normalizeEquipment, aggregateEquipment, simulatePlayerStats, combatScore,
  itemRawScore, compareItem, rankCandidates, isTwoHanded,
} from '../src/rpg/item_compare_score.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => Math.abs(a - b) < 1e-9;

/* ── 직업/슬롯 정규화 ── */
check('4직업', CLASS_IDS.join(',') === 'warrior,mage,rogue,ranger');
check('레거시 별칭', normalizeClassId('ash_knight') === 'warrior'
  && normalizeClassId('flame_mage') === 'mage'
  && normalizeClassId('shadow_assassin') === 'rogue'
  && normalizeClassId('archer') === 'ranger');
check('알 수 없는 직업 null', normalizeClassId('paladin') === null
  && normalizeClassId(null) === null && normalizeClassId(42) === null);
check('슬롯 별칭', normalizeSlot('helm') === 'helmet' && normalizeSlot('shield') === 'offhand'
  && normalizeSlot('weapon') === 'weapon' && normalizeSlot('tail') === null);
check('직업 가중치 방향', CLASS_WEIGHTS.warrior.def > CLASS_WEIGHTS.mage.def
  && CLASS_WEIGHTS.warrior.hp > CLASS_WEIGHTS.rogue.hp
  && CLASS_WEIGHTS.mage.mp > CLASS_WEIGHTS.warrior.mp
  && CLASS_WEIGHTS.rogue.crit > CLASS_WEIGHTS.warrior.crit
  && CLASS_WEIGHTS.ranger.crit > CLASS_WEIGHTS.mage.crit);

/* ── playerStats 공식 재현 (본편 rules.js 수기 대조) ── */
const w1 = simulatePlayerStats({ classId: 'warrior', level: 1 }, {});
check('전사 Lv1 기본', w1.maxHp === 150 && w1.maxMp === 90 && w1.atk === 16
  && w1.def === 4 && eq(w1.crit, 0.08) && eq(w1.moveSpeed, 7.4));
const m1 = simulatePlayerStats({ classId: 'mage', level: 1 }, {});
check('마법사 Lv1 오프셋', m1.maxHp === 115 && m1.maxMp === 130 && m1.atk === 19
  && m1.def === 1 && eq(m1.crit, 0.11) && eq(m1.moveSpeed, 7.54));
const r1 = simulatePlayerStats({ classId: 'rogue', level: 1 }, {});
check('암살자 Lv1 오프셋', r1.maxHp === 125 && r1.maxMp === 105 && r1.atk === 18
  && r1.def === 2 && eq(r1.crit, 0.21) && eq(r1.moveSpeed, 8.38));
const a1 = simulatePlayerStats({ classId: 'ranger', level: 1 }, {});
check('궁수 Lv1 오프셋', a1.maxHp === 144 && a1.maxMp === 96 && a1.atk === 18
  && a1.def === 3 && eq(a1.crit, 0.125) && eq(a1.moveSpeed, 7.75));
const w10 = simulatePlayerStats({ classId: 'warrior', level: 10 }, {});
check('레벨 성장', w10.maxHp === 276 && w10.maxMp === 144 && w10.atk === 30 && w10.def === 11);
check('레벨 클램프', simulatePlayerStats({ classId: 'warrior', level: 0 }, {}).level === 1
  && simulatePlayerStats({ classId: 'warrior', level: 999 }, {}).level === 99
  && simulatePlayerStats({ classId: 'warrior', level: NaN }, {}).level === 1);
const trade = simulatePlayerStats(
  { classId: 'warrior', level: 1, trade: { atk: 10, def: 10 }, forge: { atk: 2, def: 1 } }, {});
check('무역/대장간 반영', trade.maxHp === 170 && trade.atk === 24 && trade.def === 10);
const buffed = simulatePlayerStats({
  classId: 'warrior', level: 1,
  shrine: { atkPct: 0.1, maxHpPct: 0.1 }, passive: { atkPct: 20, hpPct: 10 },
}, { atk: 10, hp: 50 });
check('배율은 합산 후 적용', buffed.atk === 34 && buffed.maxHp === 240);
const guarded = simulatePlayerStats({ classId: 'warrior', level: 1, guard: true }, { def: 6 });
check('수호 영약 guard 1.15', guarded.def === 12);
const cursed = simulatePlayerStats(
  { classId: 'warrior', level: 1, relic: { curseDefPct: 80, curseSpeedPct: 90 } }, { def: 6 });
check('저주 하한 0.5/0.6', cursed.def === 5 && eq(cursed.moveSpeed, 4.44));
const critCap = simulatePlayerStats({ classId: 'rogue', level: 1 }, { crit: 0.9 });
check('crit 상한 0.75', eq(critCap.crit, 0.75));
const spdCap = simulatePlayerStats({ classId: 'warrior', level: 1 }, { speed: 10 });
check('장비 속도 기여 상한 2.4', eq(spdCap.moveSpeed, 9.8));
check('전투력 점수 수기 대조', combatScore(w1, 'warrior') === 163.2);
check('알 수 없는 직업 warrior 폴백+표시',
  simulatePlayerStats({ classId: 'paladin', level: 1 }, {}).classFallback === true
  && simulatePlayerStats({ classId: 'ash_knight', level: 1 }, {}).classFallback === false);

/* ── 아이템 정규화: stats/effects/base+affixes/강화 ── */
check('stats 형태', normalizeItem({ slot: 'weapon', stats: { atk: 9 } }).stats.atk === 9);
check('effects 형태', normalizeItem({ slot: 'armor', effects: { def: 3 } }).stats.def === 3);
const affixItem = normalizeItem({
  slot: 'ring', base: { atk: 5 }, affixes: [{ stat: 'atk', value: 3 }, { stat: 'crit', value: 0.02 }],
  gemStats: { hp: 10 },
});
check('base+접사+보석 합산', affixItem.stats.atk === 8 && eq(affixItem.stats.crit, 0.02)
  && affixItem.stats.hp === 10);
const enhanced = normalizeItem({ slot: 'weapon', stats: { atk: 10, crit: 0.1 }, lv: 10 });
check('강화 배율 본편 동일', enhanced.stats.atk === 18 && eq(enhanced.stats.crit, 0.14));
check('강화 반영済 표식 존중', normalizeItem(
  { slot: 'weapon', stats: { atk: 10 }, lv: 10, enhanceApplied: true }).stats.atk === 10);
check('강화 단계 클램프', normalizeItem(
  { slot: 'weapon', stats: { atk: 10 }, lv: 99 }).stats.atk === 18);
check('양손 판정', isTwoHanded({ hands: 2 }) && isTwoHanded({ twoHanded: true })
  && !isTwoHanded({ hands: 1 }) && !isTwoHanded(null));
check('무기 아닌 양손 무시', normalizeItem({ slot: 'armor', twoHanded: true }).twoHanded === false);
check('알 수 없는 슬롯 null', normalizeItem({ slot: 'tail', stats: {} }) === null
  && normalizeItem(null) === null && normalizeItem('sword') === null);
check('원점수', itemRawScore({ slot: 'weapon', stats: { atk: 10 } }, 'warrior') === 30
  && itemRawScore(null, 'warrior') === null);

/* ── 기본 비교: 빈 슬롯/교체/동급/하급 ── */
const ctx = { classId: 'warrior', level: 1 };
const empty = compareItem(ctx, {}, { uid: 'c1', slot: 'weapon', stats: { atk: 10 } });
check('빈 슬롯 장착 delta', empty.ok && empty.deltaAtk === 10 && empty.deltaDef === 0
  && empty.deltaHp === 0 && empty.isUpgrade && empty.recommendation === 'upgrade');
check('자동 장착 아님', empty.autoEquip === false);
const swap = compareItem(ctx,
  { weapon: { uid: 'old', slot: 'weapon', stats: { atk: 6, crit: 0.03 } } },
  { uid: 'new', slot: 'weapon', stats: { atk: 9, crit: 0.05 } });
check('같은 부위 교체 delta', swap.deltaAtk === 3 && eq(swap.deltaCrit, 0.02)
  && swap.displaced.length === 1 && swap.displaced[0].uid === 'old'
  && swap.displaced[0].reason === 'same_slot');
const side = compareItem(ctx,
  { weapon: { uid: 'a', slot: 'weapon', stats: { atk: 10 } } },
  { uid: 'b', slot: 'weapon', stats: { atk: 10 } });
check('동급은 sidegrade·추천 아님', side.deltaScore === 0 && !side.isUpgrade
  && side.recommendation === 'sidegrade');
const down = compareItem(ctx,
  { weapon: { uid: 'a', slot: 'weapon', stats: { atk: 10 } } },
  { uid: 'b', slot: 'weapon', stats: { atk: 4 } });
check('하급은 downgrade', down.deltaAtk === -6 && !down.isUpgrade
  && down.recommendation === 'downgrade');
const already = compareItem(ctx,
  { weapon: { uid: 'same', slot: 'weapon', stats: { atk: 10 } } },
  { uid: 'same', slot: 'weapon', stats: { atk: 99 } });
check('이미 장착한 uid delta 0', already.ok && already.reason === 'already_equipped'
  && already.deltaAtk === 0 && already.recommendation === 'already_equipped');

/* ── 배율 context 에서 delta 증폭 (원스탯 차이와 다름) ── */
const amp = compareItem(
  { classId: 'warrior', level: 1, shrine: { atkPct: 0.1 }, passive: { atkPct: 20 } },
  {}, { uid: 'c', slot: 'weapon', stats: { atk: 10 } });
check('배율 반영 deltaAtk', amp.deltaGear.atk === 10 && amp.deltaAtk === 13);

/* ── 한 손/양손 동반 해제 ── */
const twoHand = compareItem(ctx, {
  weapon: { uid: 'w1', slot: 'weapon', hands: 1, stats: { atk: 10 } },
  offhand: { uid: 's1', slot: 'offhand', stats: { def: 8, hp: 40 } },
}, { uid: 'w2', slot: 'weapon', hands: 2, stats: { atk: 16 } });
check('양손 장착 시 보조손 해제 계산', twoHand.deltaAtk === 6 && twoHand.deltaDef === -8
  && twoHand.deltaHp === -40);
check('양손 displaced 명시', twoHand.displaced.length === 2
  && twoHand.displaced.some((d) => d.uid === 's1' && d.reason === 'two_handed_weapon')
  && twoHand.warnings.includes('offhand_displaced_by_two_handed'));
const shieldVsTwo = compareItem(ctx, {
  weapon: { uid: 'w2', slot: 'weapon', twoHanded: true, stats: { atk: 20 } },
}, { uid: 's2', slot: 'shield', stats: { def: 10 } });
check('보조손 장착 시 양손무기 해제 계산', shieldVsTwo.deltaAtk === -20
  && shieldVsTwo.deltaDef === 10
  && shieldVsTwo.displaced.some((d) => d.reason === 'offhand_equipped'));
const oneHandBack = compareItem(ctx, {
  weapon: { uid: 'w2', slot: 'weapon', hands: 2, stats: { atk: 20 } },
}, { uid: 'w1', slot: 'weapon', hands: 1, stats: { atk: 12 } });
check('양손→한손 보조손 빈칸 경고', oneHandBack.deltaAtk === -8
  && oneHandBack.warnings.includes('offhand_left_empty')
  && oneHandBack.displaced.length === 1);
const pollutedEquip = normalizeEquipment({
  weapon: { uid: 'w2', slot: 'weapon', hands: 2, stats: { atk: 20 } },
  offhand: { uid: 's1', slot: 'offhand', stats: { def: 8 } },
});
check('양손+보조손 오염 구성 정리', !pollutedEquip.equipment.offhand
  && pollutedEquip.dropped.some((d) => d.uid === 's1'));

/* ── 세트 해체/완성 동반 효과 ── */
const setPiece = (uid, slot) => ({ uid, slot, setId: 'ash_warden', stats: { def: 1, hp: 10 } });
const fullSet = {
  helmet: setPiece('h', 'helmet'), armor: setPiece('a', 'armor'),
  gloves: setPiece('g', 'gloves'), boots: setPiece('b', 'boots'),
};
const aggFull = aggregateEquipment(fullSet, ctx);
check('세트 4단계 합산', aggFull.gear.def === 26 && aggFull.gear.hp === 170
  && aggFull.sets.ash_warden.active.join(',') === '2,4');
const breakSet = compareItem(ctx, fullSet,
  { uid: 'nb', slot: 'boots', stats: { def: 5, hp: 30 } });
check('세트 해체 delta 에 보너스 상실 포함', breakSet.deltaGear.def === -10
  && breakSet.deltaHp === -70 && breakSet.deltaDef === -10);
check('세트 해체 명시', breakSet.setChanges.length === 1
  && breakSet.setChanges[0].countBefore === 4 && breakSet.setChanges[0].countAfter === 3
  && breakSet.setChanges[0].lostTiers.join(',') === '4'
  && breakSet.warnings.includes('set_tier_lost:ash_warden'));
check('세트 해체 시 더 좋은 단일템도 비추천 가능', !breakSet.isUpgrade);
const gainSet = compareItem(ctx,
  { helmet: setPiece('h', 'helmet') },
  { uid: 'a2', slot: 'armor', setId: 'ash_warden', stats: { def: 1, hp: 10 } });
check('세트 2단계 완성 보너스 포함', gainSet.deltaGear.def === 9 && gainSet.deltaHp === 50
  && gainSet.setChanges[0].gainedTiers.join(',') === '2');
const sameSlotSet = aggregateEquipment([
  setPiece('h1', 'helmet'), setPiece('h2', 'helmet'),
], ctx);
check('같은 부위 세트 중복 개수 제외', sameSlotSet.sets.ash_warden.count === 1);
const dupUid = aggregateEquipment([setPiece('x', 'helmet'), setPiece('x', 'armor')], ctx);
check('같은 uid 중복 장착 제외', dupUid.sets.ash_warden.count === 1);
const customSet = compareItem(
  { ...ctx, setDefinitions: { my_set: { bonus2: { atk: 7 } } } },
  { helmet: { uid: 'h', slot: 'helmet', setId: 'my_set', stats: {} } },
  { uid: 'a', slot: 'armor', setId: 'my_set', stats: {} });
check('커스텀 세트 정의', customSet.deltaAtk === 7);
const unknownSet = compareItem(ctx,
  { helmet: { uid: 'h', slot: 'helmet', setId: 'nope_set', stats: { def: 1 } } },
  { uid: 'a', slot: 'armor', setId: 'nope_set', stats: { def: 1 } });
check('알 수 없는 세트는 보너스 없음', unknownSet.ok && unknownSet.deltaDef === 1);

/* ── crit 상한 낭비 ── */
const critWaste = compareItem(ctx,
  { ring: { uid: 'r', slot: 'ring', stats: { crit: 0.7 } } },
  { uid: 'g', slot: 'gloves', stats: { crit: 0.1 } });
check('crit 상한 초과 delta 0+경고', eq(critWaste.deltaCrit, 0)
  && critWaste.warnings.includes('crit_cap_wasted') && !critWaste.isUpgrade);

/* ── 직업별 가중치 차이 ── */
const defItem = { uid: 'd', slot: 'armor', stats: { def: 20 } };
const defWarrior = compareItem({ classId: 'warrior', level: 1 }, {}, defItem);
const defMage = compareItem({ classId: 'mage', level: 1 }, {}, defItem);
check('방어템은 전사 점수 우위', defWarrior.deltaScore > defMage.deltaScore);
const critItem = { uid: 'c', slot: 'ring', stats: { crit: 0.1 } };
const critRogue = compareItem({ classId: 'rogue', level: 1 }, {}, critItem);
const critWarrior = compareItem({ classId: 'warrior', level: 1 }, {}, critItem);
check('치명템은 암살자 점수 우위', critRogue.deltaScore === 15
  && critWarrior.deltaScore === 9);
for (const classId of CLASS_IDS) {
  const res = compareItem({ classId, level: 5 }, {},
    { uid: 'x', slot: 'weapon', stats: { atk: 12, crit: 0.04 } });
  check(`${classId} 비교 동작`, res.ok && res.classId === classId && res.isUpgrade);
}

/* ── 랭킹 ── */
const ranked = rankCandidates(ctx,
  { weapon: { uid: 'old', slot: 'weapon', stats: { atk: 5 } } },
  [
    { uid: 'weak', slot: 'weapon', stats: { atk: 6 } },
    { uid: 'bad', slot: 'tail', stats: { atk: 99 } },
    { uid: 'strong', slot: 'weapon', stats: { atk: 20 } },
    { uid: 'mid', slot: 'weapon', stats: { atk: 10 } },
  ]);
check('랭킹 내림차순+무효 맨 뒤', ranked.map((r) => r.candidate && r.candidate.uid).join(',')
  === 'strong,mid,weak,' && ranked[3].ok === false);
check('랭킹도 자동 장착 아님', ranked.every((r) => r.autoEquip === false));
check('랭킹 오염 입력', rankCandidates(null, null, null).length === 0
  && rankCandidates(ctx, {}, 'nope').length === 0);

/* ── 오염 입력 무예외 + 입력 무변경 ── */
check('null 후보 거부', compareItem(ctx, {}, null).ok === false
  && compareItem(ctx, {}, null).reason === 'invalid_candidate');
check('알 수 없는 슬롯 후보 거부', compareItem(ctx, {}, { slot: 'tail' }).reason === 'unknown_slot');
check('전부 null 무예외', compareItem(null, null, null).ok === false
  && simulatePlayerStats(null, null).atk === 16
  && aggregateEquipment(null).gear.atk === 0);
const nanItem = compareItem(ctx, {}, { uid: 'n', slot: 'weapon', stats: { atk: NaN, def: Infinity, hp: '50' } });
check('NaN/Infinity/문자열 숫자 무시', nanItem.ok && nanItem.deltaAtk === 0
  && nanItem.deltaDef === 0 && nanItem.deltaHp === 0);
const protoEquip = JSON.parse('{"__proto__":{"slot":"weapon","stats":{"atk":999}},'
  + '"weapon":{"uid":"w","slot":"weapon","stats":{"atk":3}}}');
const protoRes = compareItem(ctx, protoEquip, { uid: 'c', slot: 'armor', stats: { def: 2 } });
check('__proto__ 오염 무시', protoRes.ok && protoRes.before.atk === 19
  && ({}).atk === undefined);
const evil = {};
Object.defineProperty(evil, 'slot', { get() { throw new Error('boom'); } });
check('던지는 getter 무예외', compareItem(ctx, {}, evil).ok === false);
const frozenEquipped = Object.freeze({
  weapon: Object.freeze({ uid: 'old', slot: 'weapon', stats: Object.freeze({ atk: 5 }) }),
});
const frozenCandidate = Object.freeze(
  { uid: 'new', slot: 'weapon', stats: Object.freeze({ atk: 9 }) });
const frozenRes = compareItem(Object.freeze({ classId: 'warrior', level: 1 }),
  frozenEquipped, frozenCandidate);
check('동결 입력 무변경', frozenRes.ok && frozenRes.deltaAtk === 4
  && frozenEquipped.weapon.stats.atk === 5);
const mutableEquipped = { weapon: { uid: 'old', slot: 'weapon', stats: { atk: 5 } } };
const snapshot = JSON.stringify(mutableEquipped);
compareItem(ctx, mutableEquipped, { uid: 'new', slot: 'weapon', hands: 2, stats: { atk: 9 } });
check('입력 객체 변경 없음', JSON.stringify(mutableEquipped) === snapshot);
check('거대 수치 폭주 방지', Number.isFinite(compareItem(ctx, {},
  { uid: 'big', slot: 'weapon', stats: { atk: 1e308 } }).deltaScore));
check('배열 형태 장착 입력', compareItem(ctx,
  [{ uid: 'old', slot: 'weapon', stats: { atk: 5 } }],
  { uid: 'new', slot: 'weapon', stats: { atk: 8 } }).deltaAtk === 3);
check('목걸이 슬롯 비교', compareItem(ctx, {},
  { uid: 'am', slot: 'amulet', stats: { hp: 30 } }).deltaHp === 30);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
