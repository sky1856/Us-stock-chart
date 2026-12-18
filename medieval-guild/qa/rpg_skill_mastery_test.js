// skill_mastery.js 단위 테스트 (MUSE, 블록21) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_skill_mastery_test.js
import { readFileSync } from 'node:fs';
import {
  WEAPON_FAMILIES, MAX_MASTERY_LEVEL, AWAKEN_LEVEL, LEVEL_THRESHOLDS, MAX_XP,
  getWeaponFamily, levelForXp, xpToNextLevel, createMasteryState,
  normalizeMasteryState, drawRng, gainMastery, awakenMastery,
  applyMasteryEvent, masteryBonus,
} from '../src/rpg/skill_mastery.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 데이터 무결성: 무기군 4종(대검/지팡이/쌍단검/방패), 각성 변형 2종씩
check('families 4', WEAPON_FAMILIES.length === 4);
check('family names', ['대검', '지팡이', '쌍단검', '방패']
  .every((n) => WEAPON_FAMILIES.some((f) => f.name === n)));
check('variants 2 each', WEAPON_FAMILIES.every((f) => f.variants.length === 2));
check('variant ids unique', new Set(
  WEAPON_FAMILIES.flatMap((f) => f.variants.map((v) => v.id)),
).size === 8);
check('variant stronger than base', WEAPON_FAMILIES.every(
  (f) => f.variants.every((v) => v.power > f.skill.power && v.effect),
));
check('thresholds ascending', LEVEL_THRESHOLDS.every(
  (v, i) => i === 0 || v > LEVEL_THRESHOLDS[i - 1],
) && LEVEL_THRESHOLDS.length === MAX_MASTERY_LEVEL);
check('awaken level within range', AWAKEN_LEVEL > 1
  && AWAKEN_LEVEL <= MAX_MASTERY_LEVEL);
check('unknown family null', getWeaponFamily('bow') === null
  && getWeaponFamily(undefined) === null);

// 레벨 계산 경계
check('level 0xp=1', levelForXp(0) === 1);
check('level just below threshold', levelForXp(LEVEL_THRESHOLDS[1] - 1) === 1);
check('level at threshold', levelForXp(LEVEL_THRESHOLDS[1]) === 2);
check('level max xp', levelForXp(MAX_XP) === MAX_MASTERY_LEVEL);
check('level over max clamped', levelForXp(MAX_XP + 99999) === MAX_MASTERY_LEVEL);
check('level NaN/negative safe', levelForXp(NaN) === 1 && levelForXp(-50) === 1
  && levelForXp('x') === 1);
check('xpToNext', xpToNextLevel(0) === LEVEL_THRESHOLDS[1]
  && xpToNextLevel(MAX_XP) === 0);

// 누적·레벨업·순수성(입력 불변)
const s0 = createMasteryState();
const s0snapshot = JSON.stringify(s0);
const g1 = gainMastery(s0, { eventId: 'e1', family: 'greatsword', amount: 60 });
check('gain ok', g1.ok && g1.gained === 60 && !g1.duplicate && !g1.capped);
check('gain level up', g1.levelBefore === 1 && g1.levelAfter === 2 && g1.leveledUp);
check('input not mutated', JSON.stringify(s0) === s0snapshot);
check('other families untouched', g1.state.families.staff.xp === 0
  && g1.state.families.shield.level === 1);

// 멱등(닷): 같은 이벤트 재처리 — xp/레벨 무변화, duplicate 표시
const g1again = gainMastery(g1.state,
  { eventId: 'e1', family: 'greatsword', amount: 60 });
check('replay duplicate', g1again.ok && g1again.duplicate && g1again.gained === 0);
check('replay state unchanged', eq(g1again.state, g1.state));
// 같은 eventId를 다른 무기군/다른 금액으로 재사용해도 적용 안 됨
const g1reuse = gainMastery(g1.state,
  { eventId: 'e1', family: 'staff', amount: 500 });
check('eventId reuse across family blocked', g1reuse.duplicate
  && g1reuse.state.families.staff.xp === 0);
// 종류를 가로지르는 재사용: gain에 쓴 eventId로 각성 시도 -> duplicate, 각성 안 됨
let sHigh = gainMastery(createMasteryState(),
  { eventId: 'big', family: 'shield', amount: MAX_XP }).state;
const crossType = applyMasteryEvent(sHigh,
  { type: 'awaken', eventId: 'big', family: 'shield' });
check('eventId reuse across type blocked', crossType.duplicate
  && !crossType.state.families.shield.awakened);

// 반례: 미지 무기군 / 음수·0·NaN·Infinity·문자열 amount / 잘못된 eventId
for (const [name, ev, err] of [
  ['unknown family', { eventId: 'x1', family: 'bow', amount: 10 }, 'unknown_family'],
  ['negative amount', { eventId: 'x2', family: 'staff', amount: -10 }, 'invalid_amount'],
  ['zero amount', { eventId: 'x3', family: 'staff', amount: 0 }, 'invalid_amount'],
  ['NaN amount', { eventId: 'x4', family: 'staff', amount: NaN }, 'invalid_amount'],
  ['Infinity amount', { eventId: 'x5', family: 'staff', amount: Infinity }, 'invalid_amount'],
  ['string amount', { eventId: 'x6', family: 'staff', amount: '10' }, 'invalid_amount'],
  ['missing eventId', { family: 'staff', amount: 10 }, 'invalid_event_id'],
  ['empty eventId', { eventId: '', family: 'staff', amount: 10 }, 'invalid_event_id'],
]) {
  const r = gainMastery(g1.state, ev);
  check(`reject ${name}`, !r.ok && r.error === err && eq(r.state, g1.state));
}
// 실패한 이벤트는 기록되지 않아 고쳐서 같은 eventId로 재시도 가능
const retry = gainMastery(g1.state,
  { eventId: 'x2', family: 'staff', amount: 10 });
check('failed event retryable', retry.ok && !retry.duplicate
  && retry.state.families.staff.xp === 10);
check('unknown event type', applyMasteryEvent(s0, { type: 'boom', eventId: 'u1' }).error
  === 'unknown_event_type');
check('null state/event safe', gainMastery(null, null).ok === false
  && createMasteryState().families.greatsword.level === 1);

// 최대 초과: 상한에서 자르고 초과분 버림, 이후 누적은 gained 0이지만 이벤트는 기록
const over = gainMastery(createMasteryState(),
  { eventId: 'over1', family: 'twin_daggers', amount: MAX_XP + 5000 });
check('over max capped', over.ok && over.capped && over.gained === MAX_XP
  && over.state.families.twin_daggers.xp === MAX_XP
  && over.levelAfter === MAX_MASTERY_LEVEL);
const atMax = gainMastery(over.state,
  { eventId: 'over2', family: 'twin_daggers', amount: 100 });
check('gain at max zero', atMax.ok && atMax.gained === 0 && atMax.capped
  && atMax.state.families.twin_daggers.xp === MAX_XP);
check('gain at max replay duplicate', gainMastery(atMax.state,
  { eventId: 'over2', family: 'twin_daggers', amount: 100 }).duplicate);

// 각성: 자격 미달 거부 -> 자격 도달 -> 변형 명시 각성 -> 스킬 교체
const early = awakenMastery(g1.state, { eventId: 'a0', family: 'greatsword' });
check('awaken too early rejected', !early.ok && early.error === 'not_eligible'
  && eq(early.state, g1.state));
let sGs = gainMastery(createMasteryState(), {
  eventId: 'gs-big', family: 'greatsword',
  amount: LEVEL_THRESHOLDS[AWAKEN_LEVEL - 1],
}).state;
check('canAwaken at threshold', masteryBonus(sGs, 'greatsword').canAwaken === true
  && masteryBonus(sGs, 'greatsword').level === AWAKEN_LEVEL);
const badVariant = awakenMastery(sGs,
  { eventId: 'a1', family: 'greatsword', variantId: 'st_salt_storm' });
check('variant of other family rejected', !badVariant.ok
  && badVariant.error === 'unknown_variant' && eq(badVariant.state, sGs));
const awk = awakenMastery(sGs,
  { eventId: 'a2', family: 'greatsword', variantId: 'gs_grave_breaker' });
check('awaken ok', awk.ok && awk.variantId === 'gs_grave_breaker'
  && awk.state.families.greatsword.awakened);
check('awakened skill swapped', masteryBonus(awk.state, 'greatsword').skill.id
  === 'gs_grave_breaker' && masteryBonus(awk.state, 'greatsword').skill.awakened);
check('base skill before awaken', masteryBonus(sGs, 'greatsword').skill.id
  === 'gs_ash_cleave');
// 재각성 반례: 다른 eventId·다른 변형으로 재각성 거부, 상태 무변화
const reAwk = awakenMastery(awk.state,
  { eventId: 'a3', family: 'greatsword', variantId: 'gs_ember_arc' });
check('re-awaken rejected', !reAwk.ok && reAwk.error === 'already_awakened'
  && eq(reAwk.state, awk.state));
// 같은 각성 이벤트 재처리: 멱등 duplicate (에러 아님), 변형 유지
const awkReplay = awakenMastery(awk.state,
  { eventId: 'a2', family: 'greatsword', variantId: 'gs_ember_arc' });
check('awaken replay idempotent', awkReplay.ok && awkReplay.duplicate
  && awkReplay.variantId === 'gs_grave_breaker' && eq(awkReplay.state, awk.state));

// rng 변형 선택: 함수형과 {next()}형 동일 결과, 범위 밖/NaN 안전
const sStaff = gainMastery(createMasteryState(),
  { eventId: 'st-big', family: 'staff', amount: MAX_XP }).state;
const byFn = awakenMastery(sStaff, { eventId: 'r1', family: 'staff' }, () => 0.9);
const byNext = awakenMastery(sStaff, { eventId: 'r1', family: 'staff' },
  { next: () => 0.9 });
check('rng fn and {next()} agree', byFn.variantId === 'st_echo_mend'
  && byNext.variantId === byFn.variantId);
check('rng low picks first', awakenMastery(sStaff,
  { eventId: 'r2', family: 'staff' }, () => 0).variantId === 'st_salt_storm');
check('rng NaN safe', awakenMastery(sStaff,
  { eventId: 'r3', family: 'staff' }, () => NaN).variantId === 'st_salt_storm');
check('no rng deterministic first', awakenMastery(sStaff,
  { eventId: 'r4', family: 'staff' }).variantId === 'st_salt_storm');
check('drawRng folds range', drawRng(() => 1.25) === 0.25
  && drawRng({ next: () => -0.25 }) === 0.75 && drawRng(null) === 0);

// 보너스: 무기군별 특성, 레벨 비례, 미지 무기군 null
const bShield = masteryBonus(sHigh, 'shield');
check('shield bonus def/block', bShield.bonus.def > 0 && bShield.bonus.block > 0
  && bShield.level === MAX_MASTERY_LEVEL && bShield.xpToNext === 0);
check('bonus scales with level',
  masteryBonus(over.state, 'twin_daggers').bonus.crit
  > masteryBonus(gainMastery(createMasteryState(),
    { eventId: 'td1', family: 'twin_daggers', amount: 60 }).state,
  'twin_daggers').bonus.crit);
check('bonus unknown family null', masteryBonus(s0, 'bow') === null);

// 상태 정규화: 오염된 저장 상태 방어 (미지 무기군 제거, NaN xp, 상한 초과, 가짜 각성)
const dirty = normalizeMasteryState({
  families: {
    greatsword: { xp: NaN, level: 99, awakened: true, variantId: 'nope' },
    staff: { xp: MAX_XP + 999, level: 1, awakened: false, variantId: null },
    bow: { xp: 500 },
  },
  processedEventIds: ['keep', 'keep', 42, ''],
});
check('normalize drops unknown family', !('bow' in dirty.families));
check('normalize NaN xp and fake awaken', dirty.families.greatsword.xp === 0
  && dirty.families.greatsword.level === 1
  && !dirty.families.greatsword.awakened);
check('normalize clamps xp, recomputes level', dirty.families.staff.xp === MAX_XP
  && dirty.families.staff.level === MAX_MASTERY_LEVEL);
check('normalize dedupes event ids', eq(dirty.processedEventIds, ['keep']));

// 소스 규칙: 화면 접근·내장 무작위 직접 호출 없음
const src = readFileSync(new URL('../src/rpg/skill_mastery.js', import.meta.url), 'utf8');
check('no DOM access', !/document\.|window\./.test(src));
check('no builtin random', !src.includes('Math' + '.random'));

console.log(`skill_mastery: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
