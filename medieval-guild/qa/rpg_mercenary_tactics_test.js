// 파티 전술·합동 콤보 순수 모듈 테스트 — node qa/rpg_mercenary_tactics_test.js (ESM)
// 닷 ACK 핵심: 같은 전투 이벤트(eventId)에 추가 피해는 정확히 1회만.
// 재요청·스킬/피해 바꿔치기·저장→복원 후 재처리·실패 후 재굴림 전부 차단.
import { readFileSync } from 'node:fs';
import {
  STANCES, AI_ACTIONS, getStance, stanceWeights, adjustedWeights, chooseAiAction,
  SKILL_TAGS, normalizeTag, COMBOS, getCombo, normalizeSkill, findCombo,
  comboBonusPreview, createTacticsState, normalizeTacticsState,
  validateTacticsState, setStance, resolveCombo, drawRng,
} from '../src/rpg/mercenary_tactics.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const deepFreeze = o => {
  Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
};
// 순서대로 값을 내는 결정론 RNG 스텁(소비 횟수 추적).
const seqRng = values => {
  let i = 0;
  const fn = () => values[Math.min(i++, values.length - 1)];
  fn.calls = () => i;
  return fn;
};
const objRng = values => {
  let i = 0;
  return { next: () => values[Math.min(i++, values.length - 1)], calls: () => i };
};
const sum = w => AI_ACTIONS.reduce((s, a) => s + w[a], 0);

// 소스 가드: 화면 접근·전역 난수 없음
{
  const src = readFileSync(new URL('../src/rpg/mercenary_tactics.js', import.meta.url), 'utf8');
  check('no global random / screen access in source',
    !src.includes('Math' + '.random') && !src.includes('document' + '.')
    && !src.includes('window' + '.'));
}

// 스탠스 4종 구성·가중치
check('4 stances with korean names', STANCES.length === 4
  && eq(STANCES.map(s => s.name), ['선봉 돌격', '후위 호위', '보스 집중', '생존 우선']));
check('weights sum to 1, all actions present', STANCES.every(s =>
  Math.abs(sum(s.weights) - 1) < 1e-9
  && AI_ACTIONS.every(a => s.weights[a] >= 0)));
check('stance character: vanguard attacks most',
  stanceWeights('vanguard').attack > stanceWeights('boss_focus').attack
  && stanceWeights('boss_focus').attack > stanceWeights('rearguard').attack
  && stanceWeights('rearguard').attack > stanceWeights('survival').attack);
check('stance character: survival flees/heals most',
  stanceWeights('survival').flee > stanceWeights('vanguard').flee
  && stanceWeights('survival').heal >= stanceWeights('rearguard').heal
  && stanceWeights('rearguard').defense >= stanceWeights('vanguard').defense);
check('lookup by id and korean name, unknown null',
  getStance('vanguard') === getStance('선봉 돌격')
  && getStance('nope') === null && stanceWeights(null) === null);
check('stanceWeights returns copy', (() => {
  const w = stanceWeights('vanguard'); w.attack = 99;
  return stanceWeights('vanguard').attack === 0.65;
})());

// 상황 보정 가중치
check('full ally hp -> heal weight 0, sum still 1', (() => {
  const w = adjustedWeights('rearguard', { allyHpRatio: 1 });
  return w.heal === 0 && Math.abs(sum(w) - 1) < 1e-9 && w.attack > 0.30;
})());
check('hurt ally -> heal boosted', adjustedWeights('vanguard', { allyHpRatio: 0.2 }).heal
  > stanceWeights('vanguard').heal);
check('low own hp -> flee boosted, attack cut', (() => {
  const w = adjustedWeights('vanguard', { hpRatio: 0.1, allyHpRatio: 0.5 });
  return w.flee > stanceWeights('vanguard').flee && w.attack < stanceWeights('vanguard').attack
    && Math.abs(sum(w) - 1) < 1e-9;
})());
check('adjustedWeights unknown stance / bad context',
  adjustedWeights('nope') === null
  && Math.abs(sum(adjustedWeights('vanguard', null))) - 1 < 1e-9
  && Math.abs(sum(adjustedWeights('vanguard', { hpRatio: NaN, allyHpRatio: 'x' }))) - 1 < 1e-9);

// AI 행동 추첨: 경계·양쪽 RNG·미지 스탠스 무소비
check('chooseAiAction rng 0 -> attack (vanguard)',
  chooseAiAction('vanguard', () => 0) === 'attack');
check('chooseAiAction rng near 1 -> flee (survival)',
  chooseAiAction('survival', () => 0.999) === 'flee');
check('chooseAiAction function/object rng agree',
  chooseAiAction('rearguard', seqRng([0.5])) === chooseAiAction('rearguard', objRng([0.5])));
check('chooseAiAction unknown stance -> null, rng untouched', (() => {
  const r = seqRng([0.1]);
  return chooseAiAction('nope', r) === null && r.calls() === 0;
})());
check('drawRng both forms + invalid fallback',
  drawRng(() => 0.5) === 0.5 && drawRng({ next: () => 0.5 }) === 0.5
  && drawRng(null) === 0 && drawRng(() => NaN) === 0 && drawRng(() => 5) < 1);

// 스킬 태그·콤보 테이블
check('tag aliases korean/english, unknown null',
  normalizeTag('화염') === 'fire' && normalizeTag('fire') === 'fire'
  && normalizeTag('plasma') === null && normalizeTag(3) === null
  && SKILL_TAGS.length === 12);
check('combo table sane', COMBOS.length >= 8 && COMBOS.every(c =>
  c.tags.length === 2 && c.tags[0] !== c.tags[1]
  && c.bonusPct > 0 && c.bonusPct <= 0.6
  && c.successRate > 0 && c.successRate <= 1 && c.cooldownTurns >= 1));
check('assign examples: fire+explosion, stun+pierce',
  findCombo('화염', '폭발').name === '화염 폭풍'
  && findCombo('기절', '관통').name === '방어 파쇄');
check('findCombo order independent + skill object forms',
  findCombo({ element: 'explosion' }, { tags: ['fire', 'wind'] }).id === 'firestorm'
  && findCombo({ status: 'stun' }, { tag: 'pierce' }).id === 'armor_break');
check('findCombo no pair / unknown / single skill both tags',
  findCombo('fire', 'ice') === null
  && findCombo('plasma', 'fire') === null
  && findCombo({ tags: ['fire', 'explosion'] }, 'ice') === null
  && findCombo(null, 'fire') === null);
check('normalizeSkill strict on unknown tag',
  normalizeSkill({ tags: ['fire', 'plasma'] }) === null
  && normalizeSkill({}) === null && normalizeSkill('') === null
  && eq(normalizeSkill({ id: 's1', tags: ['화염', 'fire'] }), { id: 's1', tags: ['fire'] }));
check('comboBonusPreview', comboBonusPreview('firestorm', 200) === 100
  && comboBonusPreview('nope', 200) === 0 && comboBonusPreview('firestorm', NaN) === 0
  && comboBonusPreview('firestorm', -5) === 0 && getCombo('nope') === null);

// 상태 생성/정규화/검증/스탠스 변경
check('createTacticsState defaults + korean stance',
  eq(createTacticsState(), { stance: 'vanguard', processedEventIds: [], cooldowns: {} })
  && createTacticsState('생존 우선').stance === 'survival'
  && createTacticsState('nope').stance === 'vanguard');
check('normalize dedupes ids, drops bad cooldowns', eq(
  normalizeTacticsState({
    stance: 'survival', processedEventIds: ['e1', 'e1', 7, '7', '', null],
    cooldowns: { firestorm: 5.9, nope: 3, armor_break: NaN },
  }),
  { stance: 'survival', processedEventIds: ['e1', '7'], cooldowns: { firestorm: 5 } }));
check('validateTacticsState', validateTacticsState(createTacticsState()).ok
  && !validateTacticsState(null).ok
  && !validateTacticsState({ stance: 'x', processedEventIds: [], cooldowns: {} }).ok
  && !validateTacticsState({ stance: 'vanguard', processedEventIds: ['a', 'a'], cooldowns: {} }).ok
  && !validateTacticsState({ stance: 'vanguard', processedEventIds: [], cooldowns: { nope: 1 } }).ok);
check('setStance: change / same ref on unknown or same', (() => {
  const s = createTacticsState();
  return setStance(s, '보스 집중').stance === 'boss_focus'
    && setStance(s, 'nope') === s && setStance(s, 'vanguard') === s
    && s.stance === 'vanguard';
})());

// 콤보 정산 성공: 정확한 추가 피해, 쿨다운, 입력 불변
const fireEvent = (eventId, turn = 1, baseDamage = 200) => ({
  eventId, skillA: 'fire', skillB: 'explosion', baseDamage, turn,
});
{
  const s0 = deepFreeze(createTacticsState());
  const r = seqRng([0.1, 0.5]); // 성공 굴림 + 피해 굴림 1.0배
  const res = resolveCombo(s0, fireEvent('evt-1'), r);
  check('combo triggered exact bonus', res.ok && res.reason === 'combo_triggered'
    && res.combo.id === 'firestorm' && res.bonusDamage === 100 && r.calls() === 2);
  check('state records event + cooldown, input untouched',
    eq(res.state.processedEventIds, ['evt-1']) && res.state.cooldowns.firestorm === 4
    && s0.processedEventIds.length === 0 && validateTacticsState(res.state).ok);

  // 닷 ACK: 같은 이벤트 재요청 -> 추가 피해 0, 무변경, 난수 미소비
  const r2 = seqRng([0, 0]);
  const again = resolveCombo(res.state, fireEvent('evt-1'), r2);
  check('same eventId blocked (idempotent)', !again.ok && again.alreadyProcessed
    && again.bonusDamage === 0 && again.state === res.state && r2.calls() === 0);
  // 스킬/피해를 바꿔 같은 이벤트 재전송해도 차단
  const swapped = resolveCombo(res.state,
    { eventId: 'evt-1', skillA: 'stun', skillB: 'pierce', baseDamage: 9999, turn: 99 }, seqRng([0, 0]));
  check('same eventId with different payload blocked',
    swapped.alreadyProcessed && swapped.bonusDamage === 0 && swapped.state === res.state);
  // 저장 -> 복원 후 재처리해도 차단
  const restored = JSON.parse(JSON.stringify(res.state));
  const afterRestore = resolveCombo(restored, fireEvent('evt-1'), seqRng([0, 0]));
  check('same eventId blocked after save/restore',
    afterRestore.alreadyProcessed && afterRestore.bonusDamage === 0);
  // 숫자/문자 eventId 동일 취급
  const numeric = resolveCombo(createTacticsState(), fireEvent(7), seqRng([0.1, 0.5]));
  check('numeric and string eventId are same event',
    resolveCombo(numeric.state, fireEvent('7'), seqRng([0, 0])).alreadyProcessed);
}

// 쿨다운: 경계 턴 정확히 도달하면 허용, 그 전은 차단(단 이벤트는 소비)
{
  const first = resolveCombo(createTacticsState(), fireEvent('c1', 1), seqRng([0.1, 0.5]));
  const during = resolveCombo(first.state, fireEvent('c2', 3), seqRng([0, 0]));
  check('on cooldown blocked, bonus 0', during.ok && during.onCooldown
    && during.bonusDamage === 0 && during.reason === 'on_cooldown');
  check('cooldown evaluation still consumes its eventId',
    resolveCombo(during.state, fireEvent('c2', 99), seqRng([0, 0])).alreadyProcessed);
  const ready = resolveCombo(first.state, fireEvent('c3', 4), seqRng([0.1, 0.5]));
  check('exactly at ready turn allowed', ready.reason === 'combo_triggered'
    && ready.bonusDamage === 100);
}

// 발동 실패 굴림: 이벤트 소비되어 재굴림 불가, 쿨다운 설정
{
  const failed = resolveCombo(createTacticsState(), fireEvent('f1', 1), seqRng([0.99]));
  check('failed roll: bonus 0, cooldown set', failed.ok && failed.reason === 'combo_failed'
    && failed.bonusDamage === 0 && failed.state.cooldowns.firestorm === 4);
  const reroll = resolveCombo(failed.state, fireEvent('f1', 1), seqRng([0, 0]));
  check('failed event cannot be re-rolled', reroll.alreadyProcessed && reroll.bonusDamage === 0);
  // 성공률 경계: roll == successRate면 실패
  const edge = resolveCombo(createTacticsState(), fireEvent('f2', 1), seqRng([0.85]));
  check('roll exactly at successRate fails', edge.reason === 'combo_failed');
}

// 콤보 없음: 보너스 0, 이벤트 소비(다른 조합으로 바꿔치기 차단)
{
  const none = resolveCombo(createTacticsState(),
    { eventId: 'n1', skillA: 'fire', skillB: 'ice', baseDamage: 200, turn: 1 }, seqRng([0]));
  check('no combo pair: bonus 0', none.ok && none.reason === 'no_combo' && none.bonusDamage === 0);
  const fish = resolveCombo(none.state, fireEvent('n1', 1), seqRng([0, 0]));
  check('no-combo event cannot be swapped into combo', fish.alreadyProcessed && fish.bonusDamage === 0);
}

// 잘못된 입력: 무변경(같은 참조)·난수 미소비·eventId 미소비(정정 후 재시도 가능)
{
  const s = createTacticsState();
  const cases = [
    ['missing eventId', { skillA: 'fire', skillB: 'explosion', baseDamage: 200, turn: 1 }],
    ['blank eventId', fireEvent('   ')],
    ['unknown skill', { eventId: 'x1', skillA: 'plasma', skillB: 'fire', baseDamage: 200, turn: 1 }],
    ['same skill id', {
      eventId: 'x2', skillA: { id: 's1', tags: ['fire'] },
      skillB: { id: 's1', tags: ['explosion'] }, baseDamage: 200, turn: 1,
    }],
    ['NaN damage', fireEvent('x3', 1, NaN)],
    ['zero damage', fireEvent('x4', 1, 0)],
    ['negative turn', fireEvent('x5', -1)],
    ['NaN turn', fireEvent('x6', NaN)],
  ];
  for (const [name, ev] of cases) {
    const r = seqRng([0, 0]);
    const res = resolveCombo(s, ev, r);
    check(`invalid: ${name}`, !res.ok && res.bonusDamage === 0
      && res.state === s && r.calls() === 0);
  }
  check('invalid: null state/event', !resolveCombo(null, fireEvent('y1'), seqRng([0])).ok
    && !resolveCombo(s, null, seqRng([0])).ok);
  const fixed = resolveCombo(s, fireEvent('x1', 1), seqRng([0.1, 0.5]));
  check('eventId not burned by invalid input', fixed.reason === 'combo_triggered');
}

// RNG 양쪽 호환 + 피해 굴림 범위
{
  const a = resolveCombo(createTacticsState(), fireEvent('r1'), seqRng([0.1, 0]));
  const b = resolveCombo(createTacticsState(), fireEvent('r1'), objRng([0.1, 0]));
  check('function/object rng same result', a.bonusDamage === b.bonusDamage && a.bonusDamage === 90);
  const hi = resolveCombo(createTacticsState(), fireEvent('r2'), seqRng([0.1, 0.999]));
  check('damage variance capped at 1.1x', hi.bonusDamage === 110);
}

// 서로 다른 이벤트는 각각 1회씩 정상 발동(쿨다운 지난 뒤)
{
  let s = createTacticsState('boss_focus');
  let total = 0;
  for (let i = 0; i < 3; i++) {
    const res = resolveCombo(s, fireEvent(`multi-${i}`, 1 + i * 3), seqRng([0.1, 0.5]));
    total += res.bonusDamage;
    s = res.state;
  }
  check('distinct events each trigger once', total === 300 && s.processedEventIds.length === 3);
}

console.log(`\nmercenary_tactics: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
