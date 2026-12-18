// pvp_arena.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_pvp_arena_test.js
import {
  TEAM_SIZE, START_RATING, TIERS, HONOR_MEDALS, RIVAL_TEAMS,
  tierForRating, nextTier, expectedScore, ratingDeltaFor,
  streakHonorBonus, honorPointsFor,
  createArenaProfile, sanitizeProfile, validateTeam, getRivalTeam, pickRival,
  simulateDuel, applyDuelResult, validateArenaData,
} from '../src/rpg/pvp_arena.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

// 결정론 rng(함수형): 시퀀스 순환
function seqRng(seq) {
  let i = 0;
  const rng = () => seq[i++ % seq.length];
  rng.draws = () => i;
  return rng;
}

// 데이터 무결성
check('arena data valid', validateArenaData().length === 0);
check('team size 3', TEAM_SIZE === 3);
check('tiers 6 ascending', TIERS.length === 6
  && TIERS.every((t, i) => i === 0 || t.min > TIERS[i - 1].min));
check('medals unique', new Set(HONOR_MEDALS.map((m) => m.id)).size === HONOR_MEDALS.length);
check('rivals all 3 members', RIVAL_TEAMS.every((r) => r.members.length === 3));
check('getRivalTeam unknown null', getRivalTeam('nope') === null);

// 티어 경계
check('tier bronze start', tierForRating(START_RATING).id === 'bronze');
check('tier silver boundary', tierForRating(1099).id === 'bronze' && tierForRating(1100).id === 'silver');
check('tier gold boundary', tierForRating(1299).id === 'silver' && tierForRating(1300).id === 'gold');
check('tier master', tierForRating(1900).id === 'master' && tierForRating(3000).id === 'master');
check('tier invalid rating -> start tier', tierForRating(NaN).id === 'bronze');
check('nextTier remaining', nextTier(1000).id === 'silver' && nextTier(1000).remaining === 100);
check('nextTier master null', nextTier(2000) === null);

// ELO
check('expected even 0.5', expectedScore(1000, 1000) === 0.5);
check('expected underdog < 0.5', expectedScore(1000, 1400) < 0.5);
check('expected favorite > 0.5', expectedScore(1400, 1000) > 0.5);
check('delta even win +16', ratingDeltaFor(1000, 1000, 'win') === 16);
check('delta even loss -16', ratingDeltaFor(1000, 1000, 'loss') === -16);
check('delta even draw 0', ratingDeltaFor(1000, 1000, 'draw') === 0);
check('delta upset win bigger', ratingDeltaFor(1000, 1400, 'win') > 16);
check('delta expected loss smaller', ratingDeltaFor(1000, 1400, 'loss') > -16);
check('delta favorite win min +1', ratingDeltaFor(3000, 100, 'win') >= 1);
check('delta underdog loss min -1', ratingDeltaFor(100, 3000, 'loss') <= -1);
check('delta invalid outcome null', ratingDeltaFor(1000, 1000, 'nope') === null);

// 연승/명예점수
check('streak bonus 0', streakHonorBonus(0) === 0 && streakHonorBonus(-3) === 0);
check('streak bonus cap', streakHonorBonus(3) === 6 && streakHonorBonus(99) === 20);
check('honor win/draw/loss', honorPointsFor('win', 1) === 12
  && honorPointsFor('draw', 5) === 5 && honorPointsFor('loss', 0) === 2);
check('honor invalid 0', honorPointsFor('nope', 3) === 0);

// 프로필 정규화
const fresh = createArenaProfile();
check('fresh profile', fresh.rating === START_RATING && fresh.wins === 0
  && fresh.medals.length === 0 && fresh.processedDuelIds.length === 0);
const dirty = sanitizeProfile({
  rating: 99999, wins: -2, streak: 3.9, bestStreak: 1, honorPoints: 'x',
  medals: ['first_win', 'first_win', 'nope'], processedDuelIds: ['a', 'a', '', 7],
});
check('sanitize clamp/dedupe', dirty.rating === 3000 && dirty.wins === 0
  && dirty.streak === 3 && dirty.bestStreak === 3 && dirty.honorPoints === 0
  && dirty.medals.length === 1 && dirty.processedDuelIds.length === 1);
check('sanitize null -> fresh', sanitizeProfile(null).rating === START_RATING);

// 팀 검증(반례 포함)
const hero = (id, hp = 120, atk = 22, def = 8, spd = 12) => ({ id, hp, atk, def, spd });
const myTeam = [hero('p1'), hero('p2', 100, 26, 5, 15), hero('p3', 140, 18, 12, 9)];
check('team ok', validateTeam(myTeam).ok === true);
check('team size 2 rejected', validateTeam(myTeam.slice(0, 2)).reason === 'team_size');
check('team size 4 rejected', validateTeam([...myTeam, hero('p4')]).reason === 'team_size');
check('team duplicate id rejected',
  validateTeam([hero('p1'), hero('p1'), hero('p3')]).reason === 'duplicate_member');
check('team bad stats rejected',
  validateTeam([hero('p1', 0), hero('p2'), hero('p3')]).reason === 'member_stats');
check('team not array rejected', validateTeam(null).ok === false);

// 매칭
check('pickRival near window', pickRival(950, seqRng([0])).id === 'salt_rats');
check('pickRival far -> closest', pickRival(3000, seqRng([0])).id === 'abyss_champions');
check('pickRival empty null', pickRival(1000, seqRng([0]), []) === null);
const singleRng = seqRng([0.5]);
check('pickRival single candidate no rng draw',
  pickRival(950, singleRng).id === 'salt_rats' && singleRng.draws() === 0);
const multi = [
  { id: 'a', rating: 1000 }, { id: 'b', rating: 1100 }, { id: 'c', rating: 2000 },
];
check('pickRival rng picks among near', pickRival(1000, seqRng([0.9]), multi).id === 'b'
  && pickRival(1000, { next: () => 0 }, multi).id === 'a');

// 결투 시뮬레이션: 결정론 + 양쪽 rng 형식 동일 결과
const duelInput = { duelId: 'duel-1', playerTeam: myTeam, rivalId: 'salt_rats' };
const sim1 = simulateDuel(duelInput, seqRng([0.1, 0.5, 0.9, 0.3, 0.7]));
const sim2 = simulateDuel(duelInput, seqRng([0.1, 0.5, 0.9, 0.3, 0.7]));
check('sim ok', sim1.ok === true && sim1.duelId === 'duel-1');
check('sim deterministic', JSON.stringify(sim1) === JSON.stringify(sim2));
let engineI = 0;
const engineSeq = [0.1, 0.5, 0.9, 0.3, 0.7];
const sim3 = simulateDuel(duelInput, { next: () => engineSeq[engineI++ % engineSeq.length] });
check('sim rng {next()} same as function', JSON.stringify(sim3) === JSON.stringify(sim1));
check('sim outcome valid', ['win', 'loss', 'draw'].includes(sim1.outcome));
check('sim log consistent', sim1.log.length > 0
  && sim1.log.every((e) => e.damage >= 1 && e.targetHpAfter >= 0));
check('sim allyDown matches alive', sim1.allyDown === 3 - sim1.playerAlive);
check('sim opponentRating from rival', sim1.opponentRating === 950);
check('sim input team unmutated', myTeam[0].hp === 120 && myTeam[1].hp === 100);

// 강한 팀 vs 약한 팀: 승리 + 무결점 가능 구조 확인
const strong = [hero('s1', 300, 60, 30, 20), hero('s2', 300, 60, 30, 19), hero('s3', 300, 60, 30, 18)];
const weak = [hero('w1', 30, 5, 1, 5), hero('w2', 30, 5, 1, 4), hero('w3', 30, 5, 1, 3)];
const stomp = simulateDuel(
  { duelId: 'stomp', playerTeam: strong, rivalTeam: weak, opponentRating: 1000 },
  seqRng([0, 0.5, 0.99]),
);
check('stomp win flawless', stomp.outcome === 'win' && stomp.flawless === true && stomp.allyDown === 0);
const crushed = simulateDuel(
  { duelId: 'crushed', playerTeam: weak, rivalTeam: strong, opponentRating: 1000 },
  seqRng([0, 0.5, 0.99]),
);
check('crushed loss', crushed.outcome === 'loss' && crushed.playerAlive === 0);

// 무승부: 서로 피해 최소(1)라 MAX_ROUNDS 안에 못 끝나는 경우
const tank = (id) => hero(id, 100000, 1, 100, 10);
const stalemate = simulateDuel(
  { duelId: 'draw-1', playerTeam: [tank('t1'), tank('t2'), tank('t3')],
    rivalTeam: [tank('u1'), tank('u2'), tank('u3')], opponentRating: 1000 },
  seqRng([0, 0, 0.99]),
);
check('stalemate draw at max rounds', stalemate.outcome === 'draw' && stalemate.rounds === 30);

// 결투 입력 반례: rng 미소비 + 거부
const badRng = seqRng([0.5]);
check('sim missing duelId rejected, no rng',
  simulateDuel({ playerTeam: myTeam, rivalId: 'salt_rats' }, badRng).reason === 'missing_duel_id'
  && badRng.draws() === 0);
check('sim blank duelId rejected',
  simulateDuel({ duelId: '  ', playerTeam: myTeam, rivalId: 'salt_rats' }, badRng).ok === false
  && badRng.draws() === 0);
check('sim unknown rival rejected, no rng',
  simulateDuel({ duelId: 'x', playerTeam: myTeam, rivalId: 'nope' }, badRng).reason === 'unknown_rival'
  && badRng.draws() === 0);
check('sim bad player team rejected, no rng',
  simulateDuel({ duelId: 'x', playerTeam: myTeam.slice(0, 2), rivalId: 'salt_rats' }, badRng).ok === false
  && badRng.draws() === 0);
check('sim invalid rng still deterministic',
  simulateDuel(duelInput, null).ok === true
  && JSON.stringify(simulateDuel(duelInput, null)) === JSON.stringify(simulateDuel(duelInput, undefined)));

// 결과 적용: ELO/연승/훈장/명예점수
const win1 = applyDuelResult(fresh, { duelId: 'd1', outcome: 'win', opponentRating: 1000, allyDown: 1 });
check('apply win ok', win1.ok === true && win1.applied === true && win1.duplicate === false);
check('apply win rating +16', win1.profile.rating === 1016 && win1.ratingDelta === 16);
check('apply win streak/honor', win1.profile.streak === 1 && win1.profile.bestStreak === 1
  && win1.honorGained === 12 && win1.profile.honorPoints === 12);
check('apply win first medal only', win1.newMedals.length === 1 && win1.newMedals[0] === 'first_win');
check('apply input profile unmutated', fresh.rating === START_RATING && fresh.wins === 0);

// 닷 ACK 멱등: 같은 결투 ID 재적용 시 등급·훈장·명예점수·전적 무변경
const dup = applyDuelResult(win1.profile, { duelId: 'd1', outcome: 'win', opponentRating: 1000, allyDown: 0 });
check('duplicate blocked', dup.ok === true && dup.applied === false && dup.duplicate === true);
check('duplicate no rating/honor/medal change', dup.ratingDelta === 0 && dup.honorGained === 0
  && dup.newMedals.length === 0
  && JSON.stringify(dup.profile) === JSON.stringify(win1.profile));
// 같은 ID로 결과만 바꿔 재적용해도 차단
const dupFlipped = applyDuelResult(win1.profile, { duelId: 'd1', outcome: 'loss', opponentRating: 2000 });
check('duplicate flipped outcome blocked', dupFlipped.duplicate === true
  && dupFlipped.profile.losses === 0 && dupFlipped.profile.rating === 1016);

// 결투 ID 없음/잘못된 outcome: 거부 + 무변경
const noId = applyDuelResult(fresh, { outcome: 'win', opponentRating: 1000 });
check('apply missing duelId rejected', noId.ok === false && noId.reason === 'missing_duel_id'
  && noId.profile.rating === START_RATING && noId.profile.wins === 0);
const badOutcome = applyDuelResult(fresh, { duelId: 'dX', outcome: 'nope', opponentRating: 1000 });
check('apply invalid outcome rejected', badOutcome.ok === false
  && badOutcome.reason === 'invalid_outcome' && badOutcome.profile.processedDuelIds.length === 0);

// 연승 누적 + 패배 초기화 + 무승부 유지
let p = createArenaProfile();
for (let i = 1; i <= 3; i += 1) {
  p = applyDuelResult(p, { duelId: `streak-${i}`, outcome: 'win', opponentRating: 1000, allyDown: 1 }).profile;
}
check('streak 3 + medal', p.streak === 3 && p.bestStreak === 3 && p.medals.includes('streak_3'));
check('first_win medal not duplicated', p.medals.filter((m) => m === 'first_win').length === 1);
const afterDraw = applyDuelResult(p, { duelId: 'draw-keep', outcome: 'draw', opponentRating: 1000 });
check('draw keeps streak', afterDraw.profile.streak === 3 && afterDraw.profile.draws === 1);
const afterLoss = applyDuelResult(afterDraw.profile, { duelId: 'loss-1', outcome: 'loss', opponentRating: 1000 });
check('loss resets streak, best kept', afterLoss.profile.streak === 0
  && afterLoss.profile.bestStreak === 3 && afterLoss.profile.losses === 1);

// 훈장 조건: 거인 사냥꾼 / 무결점 / 최후의 한 명 / 금빛 깃발
const giant = applyDuelResult(createArenaProfile({ rating: 1000 }),
  { duelId: 'g1', outcome: 'win', opponentRating: 1200, allyDown: 1 });
check('giant_slayer at +200', giant.newMedals.includes('giant_slayer'));
const notGiant = applyDuelResult(createArenaProfile({ rating: 1000 }),
  { duelId: 'g2', outcome: 'win', opponentRating: 1199, allyDown: 1 });
check('giant_slayer not at +199', !notGiant.newMedals.includes('giant_slayer'));
const flawlessWin = applyDuelResult(fresh,
  { duelId: 'f1', outcome: 'win', opponentRating: 1000, allyDown: 0 });
check('flawless medal', flawlessWin.newMedals.includes('flawless'));
const lastWin = applyDuelResult(fresh,
  { duelId: 'l1', outcome: 'win', opponentRating: 1000, allyDown: 2 });
check('last_standing medal', lastWin.newMedals.includes('last_standing')
  && !lastWin.newMedals.includes('flawless'));
const goldPush = applyDuelResult(createArenaProfile({ rating: 1290 }),
  { duelId: 'gold-1', outcome: 'win', opponentRating: 1290, allyDown: 1 });
check('golden_banner + promotion', goldPush.newMedals.includes('golden_banner')
  && goldPush.promoted === true && goldPush.tierAfter.id === 'gold');
const demote = applyDuelResult(createArenaProfile({ rating: 1105 }),
  { duelId: 'demote-1', outcome: 'loss', opponentRating: 1105 });
check('demotion flagged', demote.demoted === true && demote.tierAfter.id === 'bronze');

// 등급 하한/상한 클램프 시 실제 변화량 보고
const floorHit = applyDuelResult(createArenaProfile({ rating: 100 }),
  { duelId: 'floor-1', outcome: 'loss', opponentRating: 100 });
check('rating floor clamp', floorHit.profile.rating === 100 && floorHit.ratingDelta === 0);
const capHit = applyDuelResult(createArenaProfile({ rating: 3000 }),
  { duelId: 'cap-1', outcome: 'win', opponentRating: 3000, allyDown: 1 });
check('rating cap clamp', capHit.profile.rating === 3000 && capHit.ratingDelta === 0);

// 시뮬레이션 결과 그대로 적용 + 재적용 멱등(통합)
const settled = applyDuelResult(createArenaProfile(), stomp);
check('settle sim result', settled.applied === true && settled.profile.wins === 1
  && settled.newMedals.includes('flawless'));
const resettled = applyDuelResult(settled.profile, stomp);
check('resettle same duel idempotent', resettled.duplicate === true
  && resettled.profile.wins === 1
  && resettled.profile.honorPoints === settled.profile.honorPoints
  && resettled.profile.medals.length === settled.profile.medals.length);

console.log(`pvp_arena: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
