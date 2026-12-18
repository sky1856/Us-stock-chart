// boss_raids.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_boss_raids_test.js
import {
  BOSSES, PHASE_THRESHOLDS, getBoss, bossForFloor, phaseFor, partyScaling,
  createBossState, applyBossDamage, tickBoss, patternPool, nextPattern,
  patternDamage, legendaryDrop, validateBossData, drawRng,
} from '../src/rpg/boss_raids.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 데이터 무결성: 심연 1~3층 보스 3종
check('boss data valid', validateBossData().length === 0);
check('bosses 3', BOSSES.length === 3);
check('boss names', eq(BOSSES.map((b) => b.name),
  ['해골 대주교 말라카', '피의 백작 카르밀라', '심연의 군주 아즈고라스']));
check('floors 1-3', bossForFloor(1).id === 'malaka'
  && bossForFloor(2).id === 'carmilla' && bossForFloor(3).id === 'azgoras');
check('floor unknown null', bossForFloor(4) === null && getBoss('nope') === null);
check('weakness set', BOSSES.every((b) => !!b.weakness));
check('legendary unique', new Set(BOSSES.map((b) => b.legendaryId)).size === 3);
check('all patterns telegraphed',
  BOSSES.every((b) => b.patterns.every((p) => p.telegraphSec > 0 && p.shape && p.minPhase >= 1)));

// 페이즈 경계: 70%/40%/광폭화(15% 또는 시간), 경계값 포함
check('thresholds', eq(PHASE_THRESHOLDS, [0.7, 0.4, 0.15]));
check('phase full hp', phaseFor('malaka', 1) === 1);
check('phase just above 70', phaseFor('malaka', 0.7001) === 1);
check('phase exactly 70', phaseFor('malaka', 0.7) === 2);
check('phase exactly 40', phaseFor('malaka', 0.4) === 3);
check('phase exactly 15 enrage', phaseFor('malaka', 0.15) === 4);
check('phase dead 0', phaseFor('malaka', 0) === 0);
check('phase time enrage full hp', phaseFor('malaka', 1, 180) === 4);
check('phase before time enrage', phaseFor('malaka', 1, 179) === 1);
check('phase unknown null', phaseFor('nope', 1) === null);

// 닷 반례 1: 큰 피해로 체력 기준 2개 이상을 한 번에 넘길 때
// 100% -> 10% (70/40/15 전부 통과, 생존): 중간 페이즈를 건너뛰지 않는다.
{
  const s0 = createBossState('malaka');
  const r = applyBossDamage(s0, Math.floor(s0.maxHp * 0.9));
  check('big hit survives at 10%', !r.defeated && r.state.phase === 4);
  check('big hit crossed all phases in order', eq(r.crossedPhases, [2, 3, 4]));
  check('input state unchanged', s0.hp === s0.maxHp && s0.phase === 1);
}
// 100% -> 35% (70/40 두 기준 통과): crossed [2,3]
{
  const s0 = createBossState('carmilla');
  const r = applyBossDamage(s0, Math.floor(s0.maxHp * 0.65));
  check('cross two thresholds', r.state.phase === 3 && eq(r.crossedPhases, [2, 3]));
}
// 작은 피해는 전환 없음, 이미 지난 페이즈는 다시 기록하지 않음
{
  const s0 = createBossState('malaka');
  const r1 = applyBossDamage(s0, 100);
  check('small hit no crossing', r1.state.phase === 1 && eq(r1.crossedPhases, []));
  const r2 = applyBossDamage(r1.state, Math.floor(s0.maxHp * 0.35));
  check('cross to phase2 only', r2.state.phase === 2 && eq(r2.crossedPhases, [2]));
  const r3 = applyBossDamage(r2.state, 100);
  check('no re-cross', eq(r3.crossedPhases, []));
}
// 원샷 격파: defeated, 페이즈 전환 연출 없음. 격파 후 추가 피해 무효.
{
  const s0 = createBossState('azgoras');
  const r = applyBossDamage(s0, s0.maxHp * 10);
  check('one-shot kill', r.defeated && r.state.hp === 0 && r.state.phase === 0);
  check('one-shot no phase events', eq(r.crossedPhases, []));
  const r2 = applyBossDamage(r.state, 1000);
  check('damage after death ignored', r2.dealt === 0 && r2.defeated);
}
// 시간 광폭화: 피해 없이 tick만으로 4페이즈 전환 기록
{
  const s0 = createBossState('malaka');
  const r = tickBoss(s0, 180);
  check('tick enrage', r.state.phase === 4 && eq(r.crossedPhases, [2, 3, 4]));
  const r2 = tickBoss(r.state, 60);
  check('tick after enrage no re-cross', eq(r2.crossedPhases, []));
}

// 약점 배율
{
  const s0 = createBossState('malaka'); // weakness holy
  const weak = applyBossDamage(s0, 1000, { element: 'holy' });
  const plain = applyBossDamage(s0, 1000, { element: 'fire' });
  check('weakness hit flag', weak.weaknessHit && !plain.weaknessHit);
  check('weakness damage x1.35', weak.dealt === 1350 && plain.dealt === 1000);
  check('negative damage clamped', applyBossDamage(s0, -500).dealt === 0);
}

// 예고 장판 패턴 풀: 페이즈가 오를수록 해금, 광폭화는 전체+배율
check('pool phase1', patternPool('malaka', 1).length === 1);
check('pool phase2', patternPool('malaka', 2).length === 2);
check('pool phase3', patternPool('malaka', 3).length === 3);
check('pool enrage all', patternPool('malaka', 4).length === 3);
check('pool unknown empty', patternPool('nope', 1).length === 0);
{
  const p = nextPattern('azgoras', 1, 0);
  check('next pattern telegraph info', p.id === 'abyss_rift' && p.telegraphSec > 0 && p.shape === 'circle');
  const turnCycle = [0, 1, 2, 3].map((t) => nextPattern('azgoras', 3, t).id);
  check('turn cycle deterministic', eq(turnCycle,
    ['abyss_rift', 'salt_storm', 'lord_judgement', 'abyss_rift']));
  const enraged = nextPattern('azgoras', 4, 0);
  check('enrage coef scaled', enraged.enraged && enraged.coef > p.coef);
  check('pattern damage', patternDamage('azgoras', 'abyss_rift', 1) === Math.round(76 * 2.2));
  check('pattern damage enrage',
    patternDamage('azgoras', 'abyss_rift', 4) === Math.round(76 * 2.2 * 1.5));
  check('pattern damage unknown null', patternDamage('azgoras', 'nope') === null);
}

// RNG 양쪽 호환: 함수형 () => v, 엔진형 { next: () => v }
check('drawRng function', drawRng(() => 0.5) === 0.5);
check('drawRng engine object', drawRng({ next: () => 0.5 }) === 0.5);
check('drawRng missing null', drawRng(undefined) === null && drawRng({}) === null);
check('drawRng clamps', drawRng(() => 1) < 1 && drawRng(() => -1) === 0);
{
  const a = nextPattern('carmilla', 3, 0, () => 0.99);
  const b = nextPattern('carmilla', 3, 0, { next: () => 0.99 });
  check('nextPattern rng both forms same', a.id === b.id && a.id === 'bat_swarm');
}

// 닷 반례 2: 전설 확정 지급 — 첫 클리어/반복 구분
{
  // 첫 클리어: rng 없이도 확정, rng를 소비하지 않음
  let calls = 0;
  const counting = () => { calls += 1; return 0.99; };
  const first = legendaryDrop('malaka', { firstClear: true, rng: counting });
  check('first clear guaranteed', first.granted && first.guaranteed
    && first.itemId === 'leg_bishop_crozier');
  check('first clear does not consume rng', calls === 0);
  check('first clear via clearCount=1',
    legendaryDrop('carmilla', { clearCount: 1 }).granted);
  // 반복 클리어: 확정 아님, 확률 추첨 (함수형/엔진형 동일)
  const repWinFn = legendaryDrop('malaka', { firstClear: false, rng: () => 0.01 });
  const repWinObj = legendaryDrop('malaka', { clearCount: 5, rng: { next: () => 0.01 } });
  check('repeat roll win both rng forms',
    repWinFn.granted && repWinObj.granted && !repWinFn.guaranteed && !repWinObj.guaranteed);
  const repLose = legendaryDrop('malaka', { firstClear: false, rng: () => 0.99 });
  check('repeat roll lose', !repLose.granted && repLose.itemId === null);
  // 반복인데 rng 없음: 없는 난수를 성공으로 치지 않음
  const repNoRng = legendaryDrop('malaka', { firstClear: false });
  check('repeat without rng not granted', !repNoRng.granted && repNoRng.reason === 'rng_required');
  check('unknown boss drop', !legendaryDrop('nope', { firstClear: true }).granted);
  // 보스별 전설 id
  check('legendary per boss',
    legendaryDrop('carmilla', { firstClear: true }).itemId === 'leg_blood_chalice'
    && legendaryDrop('azgoras', { firstClear: true }).itemId === 'leg_abyss_crown');
}

// 파티 스케일링
check('party solo = base', partyScaling('malaka', 1).hp === 4200);
check('party scales hp/atk', partyScaling('malaka', 5).hp > 4200
  && partyScaling('malaka', 5).atk > 38);
check('party clamp', partyScaling('malaka', 99).partySize === 5
  && partyScaling('malaka', 0).partySize === 1);
check('create state party hp', createBossState('malaka', 3).maxHp === partyScaling('malaka', 3).hp);
check('create unknown null', createBossState('nope') === null);

console.log(`rpg_boss_raids_test: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
