// item_compare_score.js 단위 테스트 (MUSE, 블록 Z2) — node 실행 전용.
// 실행: node medieval-guild/qa/rpg_item_compare_score_test.js
import {
  CLASS_IDS, CLASS_WEIGHTS, normalizeClassId, normalizeSlot, normalizeItem,
  normalizeEquipment, aggregateEquipment, simulatePlayerStats, combatScore,
  itemRawScore, compareItem, rankCandidates, isTwoHanded,
  simulateMainEquip, compareItemWithMainState, COMPARE_REASONS,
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

/* ── 본편 어댑터: equipped 슬롯→UID + 인스턴스 + 주입 계산 (DOT 보완) ── */
// 가짜 본편: 템플릿이 슬롯/기본 스탯/세트를 소유하고, 인스턴스는
// lv·전설 접사·소켓 보석·오브를 가진다. calcStats(=본편 playerStats 대역)가
// 룬/오브/접사/보석/세트 규칙을 전부 소유한다 — 모듈은 규칙을 모른다.
const TEMPLATES = {
  sword: { slot: 'weapon', stats: { atk: 10 } },
  socket_sword: { slot: 'weapon', stats: { atk: 10 } },
  greatsword: { slot: 'weapon', twoHanded: true, stats: { atk: 25 } },
  shield: { slot: 'offhand', stats: { def: 8, hp: 40 } },
  helm_set: { slot: 'helmet', setId: 'ash_warden', stats: { def: 1, hp: 10 } },
  armor_set: { slot: 'armor', setId: 'ash_warden', stats: { def: 1, hp: 10 } },
  gloves_set: { slot: 'gloves', setId: 'ash_warden', stats: { def: 1, hp: 10 } },
  boots_set: { slot: 'boots', setId: 'ash_warden', stats: { def: 1, hp: 10 } },
  boots_plain: { slot: 'boots', stats: { def: 5, hp: 30 } },
  tail_charm: { slot: 'tail', stats: { atk: 999 } },
};
let calcCalls = 0;
function fakePlayerStats(state) {
  calcCalls += 1;
  const byUid = new Map((state.instances || []).map((i) => [String(i.uid), i]));
  const gear = { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, speed: 0 };
  const setSlots = new Map();
  for (const [slot, uid] of Object.entries(state.equipped || {})) {
    const inst = byUid.get(String(uid));
    if (!inst) continue;
    const tpl = TEMPLATES[inst.itemId];
    if (!tpl) continue;
    const add = (s) => { for (const k of Object.keys(gear)) gear[k] += (s && s[k]) || 0; };
    add(tpl.stats);
    for (const a of inst.affixes || []) gear[a.stat] = (gear[a.stat] || 0) + a.value;
    for (const g of inst.sockets || []) add(g.gemStats); // 소켓 보석
    if (inst.orb) add(inst.orb.stats); // 오브
    if (inst.rune) add(inst.rune.stats); // 룬
    if (tpl.setId) {
      if (!setSlots.has(tpl.setId)) setSlots.set(tpl.setId, new Set());
      setSlots.get(tpl.setId).add(slot);
    }
  }
  for (const slots of setSlots.values()) { // 세트 2/4단계 (본편 규칙 대역)
    if (slots.size >= 2) { gear.def += 8; gear.hp += 40; }
    if (slots.size >= 4) { gear.def += 14; gear.hp += 90; }
  }
  return {
    maxHp: 150 + gear.hp, maxMp: 90 + gear.mp, atk: 16 + gear.atk,
    def: 4 + gear.def, crit: 0.08 + gear.crit, moveSpeed: 7.4 + gear.speed, gear,
  };
}
const mainOpts = { templates: TEMPLATES, classId: 'warrior' };
const mainState = () => ({
  classId: 'warrior', level: 1,
  equipped: { weapon: 'w1', offhand: 's1' },
  instances: [
    { uid: 'w1', itemId: 'sword', lv: 0 },
    { uid: 's1', itemId: 'shield', lv: 0 },
    { uid: 'w2', itemId: 'socket_sword', lv: 3,
      affixes: [{ stat: 'atk', value: 4 }, { stat: 'crit', value: 0.02 }],
      sockets: [{ gemStats: { atk: 3, hp: 20 } }],
      orb: { stats: { atk: 2 } }, rune: { stats: { def: 1 } } },
    { uid: 'gw', itemId: 'greatsword', lv: 0 },
    { uid: 'tail1', itemId: 'tail_charm', lv: 0 },
  ],
});

// 계산 함수 미주입: 표시용 공식으로 대체하지 않고 명시 거부.
const noCalc = compareItemWithMainState(mainState(), 'w2', null, mainOpts);
check('본편: calc 미주입 거부', !noCalc.ok
  && noCalc.reason === COMPARE_REASONS.MISSING_CALC_STATS
  && noCalc.before === null && noCalc.deltaAtk === 0 && noCalc.autoEquip === false);
check('본편: calc 비함수 거부',
  compareItemWithMainState(mainState(), 'w2', 'playerStats', mainOpts).reason
  === 'missing_calc_stats');
check('본편: options 객체로 calc 주입 가능',
  compareItemWithMainState(mainState(), 'w2',
    { ...mainOpts, calcStats: fakePlayerStats }).ok);

// 소켓/오브/룬/전설 접사 포함 후보: 증감이 주입 계산 결과와 동일해야 한다.
const socketRes = compareItemWithMainState(mainState(), 'w2', fakePlayerStats, mainOpts);
check('본편: 소켓·오브·룬·접사 증감 반영', socketRes.ok
  && socketRes.deltaAtk === 9 && eq(socketRes.deltaCrit, 0.02)
  && socketRes.deltaHp === 20 && socketRes.deltaDef === 1);
check('본편: source·자동장착 아님·displaced', socketRes.source === 'injected_calc'
  && socketRes.autoEquip === false
  && socketRes.displaced.length === 1 && socketRes.displaced[0].uid === 'w1'
  && socketRes.simulatedEquipped.after.weapon === 'w2'
  && socketRes.simulatedEquipped.after.offhand === 's1');
// 교차 검증: 수동으로 실제 장착한 상태에 같은 계산 함수를 적용한 값과 일치.
{
  const manual = mainState();
  const beforeManual = fakePlayerStats(manual);
  manual.equipped.weapon = 'w2';
  const afterManual = fakePlayerStats(manual);
  check('본편: 실제 장착 후 계산과 동일성', socketRes.before.atk === beforeManual.atk
    && socketRes.after.atk === afterManual.atk
    && socketRes.after.maxHp === afterManual.maxHp
    && socketRes.deltaAtk === afterManual.atk - beforeManual.atk
    && socketRes.deltaGear.atk === afterManual.gear.atk - beforeManual.gear.atk);
}

// 양손 후보 → 보조손 동반 해제까지 주입 계산에 반영.
const twoHandMain = compareItemWithMainState(mainState(), 'gw', fakePlayerStats, mainOpts);
check('본편: 양손 장착 시 보조손 해제 증감', twoHandMain.ok
  && twoHandMain.deltaAtk === 15 && twoHandMain.deltaDef === -8
  && twoHandMain.deltaHp === -40
  && twoHandMain.displaced.some((d) => d.uid === 's1' && d.reason === 'two_handed_weapon')
  && !('offhand' in twoHandMain.simulatedEquipped.after));
// 보조손 후보 → 양손 무기 동반 해제.
{
  const st = mainState();
  st.equipped = { weapon: 'gw' };
  st.instances.push({ uid: 's2', itemId: 'shield', lv: 0 });
  const res = compareItemWithMainState(st, 's2', fakePlayerStats, mainOpts);
  check('본편: 보조손 장착 시 양손무기 해제 증감', res.ok && res.deltaAtk === -25
    && res.deltaDef === 8
    && res.displaced.some((d) => d.uid === 'gw' && d.reason === 'offhand_equipped'));
}

// 세트 해체: 단일템이 좋아도 세트 4단계 상실이 주입 계산 증감에 포함.
{
  const st = {
    classId: 'warrior',
    equipped: { helmet: 'h', armor: 'a', gloves: 'g', boots: 'b' },
    instances: [
      { uid: 'h', itemId: 'helm_set' }, { uid: 'a', itemId: 'armor_set' },
      { uid: 'g', itemId: 'gloves_set' }, { uid: 'b', itemId: 'boots_set' },
      { uid: 'nb', itemId: 'boots_plain' },
    ],
  };
  const res = compareItemWithMainState(st, 'nb', fakePlayerStats, mainOpts);
  check('본편: 세트 해체 보너스 상실 포함', res.ok && res.deltaDef === -10
    && res.deltaHp === -70 && !res.isUpgrade);
  check('본편: 세트 해체 명시', res.setChanges.length === 1
    && res.setChanges[0].lostTiers.join(',') === '4'
    && res.warnings.includes('set_tier_lost:ash_warden'));
}

// unknown slot 후보: 실제 장착 판정과 동일하게 거부, 계산 함수 호출 없음.
{
  calcCalls = 0;
  const res = compareItemWithMainState(mainState(), 'tail1', fakePlayerStats, mainOpts);
  check('본편: unknown slot 거부+계산 미호출', !res.ok
    && res.reason === 'unknown_slot' && calcCalls === 0 && res.autoEquip === false);
  const noTpl = compareItemWithMainState(mainState(),
    { uid: 'x1', itemId: 'no_such_item' }, fakePlayerStats, mainOpts);
  check('본편: 템플릿 없는 후보 unknown slot', !noTpl.ok && noTpl.reason === 'unknown_slot');
}

// 이미 장착 / 없는 후보 / 잘못된 상태 형태.
check('본편: 이미 장착한 UID delta 0', (() => {
  const r = compareItemWithMainState(mainState(), 'w1', fakePlayerStats, mainOpts);
  return r.ok && r.reason === 'already_equipped' && r.deltaAtk === 0
    && r.recommendation === 'already_equipped';
})());
check('본편: 없는 후보 UID 거부',
  compareItemWithMainState(mainState(), 'ghost', fakePlayerStats, mainOpts).reason
  === 'unknown_candidate');
check('본편: equipped에 아이템 객체 직접 투입 거부', (() => {
  const r = compareItemWithMainState(
    { equipped: { weapon: { uid: 'w1', slot: 'weapon', stats: { atk: 10 } } },
      instances: [{ uid: 'w2', itemId: 'sword' }] },
    'w2', fakePlayerStats, mainOpts);
  return !r.ok && r.reason === 'invalid_state';
})());
check('본편: 오염 상태 무예외 거부',
  compareItemWithMainState(null, 'w2', fakePlayerStats, mainOpts).reason === 'invalid_state'
  && compareItemWithMainState(mainState(), null, fakePlayerStats, mainOpts).reason
  === 'invalid_candidate'
  && compareItemWithMainState(mainState(), { itemId: 'sword' }, fakePlayerStats, mainOpts)
    .reason === 'invalid_candidate');

// 계산 함수가 던지거나 쓰레기를 반환해도 예외 없이 calc_failed.
check('본편: calc 예외 무예외 거부', (() => {
  const r = compareItemWithMainState(mainState(), 'w2',
    () => { throw new Error('boom'); }, mainOpts);
  return !r.ok && r.reason === 'calc_failed' && r.warnings.includes('calc_failed:before');
})());
check('본편: calc 쓰레기 반환 거부',
  compareItemWithMainState(mainState(), 'w2', () => ({}), mainOpts).reason === 'calc_failed'
  && compareItemWithMainState(mainState(), 'w2', () => null, mainOpts).reason === 'calc_failed');

// 입력 무변경: 동결 상태 + 복제본을 망가뜨리는 계산 함수에서도 원본 유지.
{
  const st = mainState();
  const snapshot = JSON.stringify(st);
  const evilCalc = (s) => {
    const out = fakePlayerStats(s);
    s.equipped.weapon = 'hacked';
    s.instances.length = 0;
    return out;
  };
  const res = compareItemWithMainState(st, 'w2', evilCalc, mainOpts);
  check('본편: calc가 복제본을 바꿔도 입력 무변경·결과 정상', res.ok
    && res.deltaAtk === 9 && JSON.stringify(st) === snapshot);
  const frozen = Object.freeze({
    classId: 'warrior',
    equipped: Object.freeze({ weapon: 'w1' }),
    instances: Object.freeze([
      Object.freeze({ uid: 'w1', itemId: 'sword' }),
      Object.freeze({ uid: 'w2', itemId: 'socket_sword',
        sockets: Object.freeze([Object.freeze({ gemStats: Object.freeze({ atk: 3 }) })]) }),
    ]),
  });
  const fres = compareItemWithMainState(frozen, 'w2', fakePlayerStats, mainOpts);
  check('본편: 동결 입력 동작', fres.ok && fres.deltaAtk === 3);
}

// 후보가 인벤토리에 없는 인스턴스 객체면 복제본에만 넣고 원본은 그대로.
{
  const st = mainState();
  const beforeLen = st.instances.length;
  const cand = { uid: 'new1', itemId: 'socket_sword',
    sockets: [{ gemStats: { atk: 5 } }] };
  const res = compareItemWithMainState(st, cand, fakePlayerStats, mainOpts);
  check('본편: 미보유 후보 객체 복제본에만 삽입', res.ok && res.deltaAtk === 5
    && st.instances.length === beforeLen && !('new1' in st.equipped));
}

// simulateMainEquip: 전/후 상태 복제본 반환, 복제본 수정이 원본에 안 닿음.
{
  const st = mainState();
  const sim = simulateMainEquip(st, 'gw', mainOpts);
  check('본편: 시뮬레이션 전/후 상태', sim.ok && sim.autoEquip === false
    && sim.beforeState.equipped.weapon === 'w1'
    && sim.afterState.equipped.weapon === 'gw'
    && !('offhand' in sim.afterState.equipped));
  sim.afterState.equipped.weapon = 'mutated';
  sim.afterState.instances[0].itemId = 'mutated';
  check('본편: 복제본 수정이 원본 무영향', st.equipped.weapon === 'w1'
    && st.instances[0].itemId === 'sword');
  check('본편: 시뮬레이션 unknown slot은 상태 미반환', (() => {
    const bad = simulateMainEquip(st, 'tail1', mainOpts);
    return !bad.ok && bad.reason === 'unknown_slot' && bad.afterState === null;
  })());
}

// 인스턴스 맵 형태 + 별칭 슬롯 키(helm/shield) 표기 보존.
{
  const st = {
    classId: 'warrior',
    equipped: { helm: 'h', shield: 's1' },
    instances: {
      h: { uid: 'h', itemId: 'helm_set' },
      s1: { uid: 's1', itemId: 'shield' },
      h2: { uid: 'h2', itemId: 'helm_set' },
    },
  };
  const sim = simulateMainEquip(st, 'h2', mainOpts);
  check('본편: 맵 형태·별칭 키 보존', sim.ok
    && sim.afterState.equipped.helm === 'h2'
    && !('helmet' in sim.afterState.equipped)
    && sim.displaced[0].uid === 'h');
}

// resolveSlot 주입 판정이 템플릿보다 우선하고, 던져도 무예외.
{
  const res = compareItemWithMainState(mainState(), 'tail1', fakePlayerStats,
    { ...mainOpts, resolveSlot: () => 'ring' });
  check('본편: resolveSlot 주입 판정 우선', res.ok && res.candidate.slot === 'ring');
  const res2 = compareItemWithMainState(mainState(), 'w2', fakePlayerStats,
    { ...mainOpts, resolveSlot: () => { throw new Error('x'); } });
  check('본편: resolveSlot 예외 시 템플릿 폴백', res2.ok && res2.candidate.slot === 'weapon');
}

// 댕글링 equipped UID 경고 + 프로토타입 오염 무해.
{
  const st = mainState();
  st.equipped.ring = 'ghost_uid';
  const res = compareItemWithMainState(st, 'w2', fakePlayerStats, mainOpts);
  check('본편: 댕글링 UID 경고+계산 계속', res.ok
    && res.warnings.includes('equipped_uid_not_found:ring'));
  const polluted = JSON.parse('{"classId":"warrior","__proto__":{"atk":999},'
    + '"equipped":{"__proto__":"w2","weapon":"w1"},'
    + '"instances":[{"uid":"w1","itemId":"sword"},{"uid":"w2","itemId":"socket_sword"}]}');
  const pres = compareItemWithMainState(polluted, 'w2', fakePlayerStats, mainOpts);
  check('본편: __proto__ 오염 무시', pres.ok && pres.deltaAtk === 0
    && ({}).atk === undefined);
}

// 표시용 경로와 본편 경로의 source 분리 명시.
check('source 분리 표시', compareItem(ctx, {}, { uid: 'c', slot: 'weapon', stats: { atk: 1 } })
  .source === 'display_simulation' && socketRes.source === 'injected_calc');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
