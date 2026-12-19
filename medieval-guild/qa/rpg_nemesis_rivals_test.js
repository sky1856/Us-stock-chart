/* rpg_nemesis_rivals_test.js — node medieval-guild/qa/rpg_nemesis_rivals_test.js (ESM) */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../src/rpg/nemesis_rivals.js';
import GuildNemesisRivals from '../src/rpg/nemesis_rivals.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

function register(state, id, archetypeId, day) {
  return N.registerDefeat(state, { id, archetypeId: archetypeId || 'bandit_captain', day: day || 1 });
}

/* 카탈로그·단계 불변식 */
check('원형 id 중복 없음, 진화 단계 단조 증가·보상 상한', () => {
  assert.strictEqual(new Set(N.ARCHETYPES.map(a => a.id)).size, N.ARCHETYPES.length);
  assert.strictEqual(N.MAX_ACTIVE, 3);
  let prev = null;
  N.EVOLUTION_TIERS.forEach(t => {
    assert.ok(t.dropRateBonus <= N.MAX_DROP_BONUS, t.title);
    if (prev) {
      assert.ok(t.minKills > prev.minKills);
      assert.ok(t.statMul > prev.statMul);
      assert.ok(t.silver > prev.silver);
    }
    prev = t;
  });
});

check('DOM/Math.random 미사용 (소스 검사)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'rpg', 'nemesis_rivals.js'), 'utf8');
  assert.ok(!/Math\.random/.test(src));
  assert.ok(!/\bdocument\b|\blocalStorage\b/.test(src));
});

/* 등록·칭호 진화 추적 */
check('첫 패배로 네메시스 생성, 1단계 칭호', () => {
  const r = register(N.createState(), 'nem_a');
  assert.strictEqual(r.created, true);
  assert.strictEqual(r.rejected, false);
  assert.strictEqual(r.nemesis.level, 1);
  assert.strictEqual(r.nemesis.title, N.EVOLUTION_TIERS[0].title);
  assert.strictEqual(r.nemesis.kills, 1);
  assert.strictEqual(N.summary(r.state).activeCount, 1);
});

check('같은 네메시스에게 다시 지면 kills 누적·단계/칭호 진화', () => {
  let s = register(N.createState(), 'nem_a').state;
  let r = register(s, 'nem_a', 'bandit_captain', 2);
  assert.strictEqual(r.created, false);
  assert.strictEqual(r.evolved, true); /* 1->2단계 */
  assert.strictEqual(r.nemesis.level, 2);
  s = r.state;
  r = register(s, 'nem_a', 'bandit_captain', 3);
  assert.strictEqual(r.nemesis.level, 3);
  assert.strictEqual(r.nemesis.title, '길드의 악몽');
  /* 4킬은 아직 3단계, 5킬에서 4단계 */
  s = register(r.state, 'nem_a', 'bandit_captain', 4).state;
  r = register(s, 'nem_a', 'bandit_captain', 5);
  assert.strictEqual(r.nemesis.level, 4);
  assert.strictEqual(r.evolved, true);
  /* 상한 단계에서 더 져도 단계는 MAX_LEVEL 에서 멈춘다 */
  s = r.state;
  for (let i = 0; i < 10; i++) s = register(s, 'nem_a', 'bandit_captain', 6 + i).state;
  const top = N.nemesisById(s, 'nem_a');
  assert.strictEqual(top.level, N.MAX_LEVEL);
  assert.strictEqual(top.nextLevelKills, null);
  assert.strictEqual(top.statMul, 2.0);
});

check('진화 단계는 kills 에서 파생 — 저장 level 부풀림 무시', () => {
  const forged = {
    nemeses: [{ id: 'nem_x', name: '조작', archetypeId: 'abyss_herald', kills: 1, level: 99, title: '가짜' }],
    avengedIds: [], rewards: []
  };
  const n = N.nemesisById(forged, 'nem_x');
  assert.strictEqual(n.level, 1);
  assert.strictEqual(n.title, N.EVOLUTION_TIERS[0].title);
  const r = N.avenge(forged, 'nem_x');
  assert.strictEqual(r.reward.silver, N.EVOLUTION_TIERS[0].silver);
});

/* 닷 반례 1: 최대 3 초과 */
check('활성 최대 3기 — 4번째 신규 등록 거부, 기존 추적 유지', () => {
  let s = N.createState();
  s = register(s, 'nem_1').state;
  s = register(s, 'nem_2', 'crypt_wight').state;
  s = register(s, 'nem_3', 'ember_alpha').state;
  assert.strictEqual(N.summary(s).slotsFree, 0);
  const r = register(s, 'nem_4', 'ash_assassin');
  assert.strictEqual(r.rejected, true);
  assert.strictEqual(r.reason, 'max_active');
  assert.deepStrictEqual(N.normalizeState(r.state), N.normalizeState(s));
  /* 상한 상태에서도 기존 네메시스 진화는 계속된다 */
  const r2 = register(s, 'nem_1', 'bandit_captain', 9);
  assert.strictEqual(r2.rejected, false);
  assert.strictEqual(r2.nemesis.kills, 2);
  /* 한 기 복수하면 슬롯이 비어 신규 등록 가능 */
  const av = N.avenge(r2.state, 'nem_2');
  assert.strictEqual(av.avenged, true);
  const r3 = register(av.state, 'nem_4', 'ash_assassin', 10);
  assert.strictEqual(r3.created, true);
  assert.strictEqual(N.summary(r3.state).activeCount, 3);
});

check('저장 기록에 3기 초과가 있어도 정규화가 kills 상위 3기만 유지', () => {
  const over = {
    nemeses: [1, 2, 3, 4, 5].map(i => ({
      id: 'nem_' + i, archetypeId: 'bandit_captain', kills: i, createdDay: i
    })),
    avengedIds: [], rewards: []
  };
  const list = N.activeNemeses(over);
  assert.strictEqual(list.length, 3);
  assert.deepStrictEqual(list.map(n => n.id).sort(), ['nem_3', 'nem_4', 'nem_5']);
});

/* 복수 보상·중복 차단 */
check('복수 시 단계 보상 pending 생성, 수령은 한 번만', () => {
  let s = register(N.createState(), 'nem_a').state;
  s = register(s, 'nem_a', 'bandit_captain', 2).state;
  s = register(s, 'nem_a', 'bandit_captain', 3).state; /* 3단계 */
  const av = N.avenge(s, 'nem_a'); /* RNG 없음 = 보너스 0 */
  assert.strictEqual(av.avenged, true);
  assert.strictEqual(av.reward.silver, 500);
  assert.strictEqual(av.reward.exp, 180);
  assert.strictEqual(av.reward.title, '길드의 악몽');
  assert.strictEqual(N.summary(av.state).activeCount, 0);
  assert.strictEqual(N.pendingRewards(av.state).length, 1);
  const claim = N.claimReward(av.state, av.reward.rewardId);
  assert.strictEqual(claim.claimed, true);
  assert.strictEqual(claim.reward.silver, 500);
  assert.strictEqual(N.pendingRewards(claim.state).length, 0);
  /* 재수령 차단 */
  const again = N.claimReward(claim.state, av.reward.rewardId);
  assert.strictEqual(again.claimed, false);
  assert.strictEqual(again.alreadyClaimed, true);
  assert.strictEqual(again.reward, null);
});

/* 닷 반례 2: 재처리 (같은 네메시스 다시 avenge / 다시 등록) */
check('복수 완료 네메시스 재처리 시 보상 중복 생성 없음', () => {
  const s = register(N.createState(), 'nem_a').state;
  const av = N.avenge(s, 'nem_a');
  const re = N.avenge(av.state, 'nem_a');
  assert.strictEqual(re.avenged, false);
  assert.strictEqual(re.alreadyAvenged, true);
  assert.strictEqual(re.reward, null);
  assert.strictEqual(N.normalizeState(re.state).rewards.length, 1);
  /* 같은 id 로 다시 네메시스가 되어 보상 파밍 불가 */
  const reReg = register(av.state, 'nem_a', 'bandit_captain', 20);
  assert.strictEqual(reReg.rejected, true);
  assert.strictEqual(reReg.reason, 'already_avenged');
  /* 복수 완료 id 가 활성 목록에 되살아난 비정상 기록도 정규화가 제거 */
  const zombie = {
    nemeses: [{ id: 'nem_a', archetypeId: 'bandit_captain', kills: 8 }],
    avengedIds: ['nem_a'], rewards: av.state.rewards
  };
  assert.strictEqual(N.activeNemeses(zombie).length, 0);
  assert.strictEqual(N.avenge(zombie, 'nem_a').reward, null);
});

check('중복 보상 기록 병합 — 수령 완료가 미수령으로 되돌아가지 않음', () => {
  const dup = {
    nemeses: [], avengedIds: ['nem_a'],
    rewards: [
      { rewardId: 'nemesis:nem_a', nemesisId: 'nem_a', silver: 100, exp: 40, claimed: true },
      { rewardId: 'nemesis:nem_a', nemesisId: 'nem_a', silver: 100, exp: 40, claimed: false }
    ]
  };
  assert.strictEqual(N.normalizeState(dup).rewards.length, 1);
  assert.strictEqual(N.pendingRewards(dup).length, 0);
  assert.strictEqual(N.claimReward(dup, 'nemesis:nem_a').alreadyClaimed, true);
});

check('중복 네메시스 기록은 합산이 아닌 최대값 병합 (재읽기 부풀림 방지)', () => {
  const dup = {
    nemeses: [
      { id: 'nem_a', archetypeId: 'bandit_captain', kills: 2, encounters: 3 },
      { id: 'nem_a', archetypeId: 'bandit_captain', kills: 2, encounters: 3 }
    ],
    avengedIds: [], rewards: []
  };
  const n = N.nemesisById(dup, 'nem_a');
  assert.strictEqual(n.kills, 2);
  assert.strictEqual(n.level, 2);
  assert.strictEqual(N.activeNemeses(dup).length, 1);
});

/* 닷 반례 3: 미지 id/원형 */
check('미지 원형·미지 id 는 거부/무시되고 state 불변', () => {
  const s = register(N.createState(), 'nem_a').state;
  const badArch = N.registerDefeat(s, { id: 'nem_b', archetypeId: 'no_such_elite', day: 2 });
  assert.strictEqual(badArch.rejected, true);
  assert.strictEqual(badArch.reason, 'unknown_archetype');
  assert.deepStrictEqual(N.normalizeState(badArch.state), N.normalizeState(s));
  assert.strictEqual(N.registerDefeat(s, { archetypeId: 'bandit_captain' }).reason, 'invalid_id');
  assert.strictEqual(N.registerDefeat(s, null).rejected, true);
  assert.strictEqual(N.avenge(s, 'ghost').reason, 'unknown_nemesis');
  assert.strictEqual(N.avenge(s, 'ghost').reward, null);
  assert.strictEqual(N.claimReward(s, 'nemesis:ghost').reason, 'unknown_reward');
  assert.strictEqual(N.recordEncounter(s, 'ghost').found, false);
  assert.strictEqual(N.recordEscape(s, 'ghost').found, false);
  assert.strictEqual(N.nemesisById(s, 'ghost'), null);
  assert.strictEqual(N.scaledStats(s, 'ghost'), null);
  /* 미지 원형이 섞인 저장 기록은 정규화에서 제거 */
  const mixed = {
    nemeses: [
      { id: 'nem_a', archetypeId: 'bandit_captain', kills: 1 },
      { id: 'nem_z', archetypeId: 'unknown_thing', kills: 9 }
    ],
    avengedIds: [], rewards: []
  };
  assert.deepStrictEqual(N.activeNemeses(mixed).map(n => n.id), ['nem_a']);
});

/* 닷 반례 4: 음수/NaN */
check('음수/NaN kills·day·보상은 클램프되어 단계·보상이 부풀지 않음', () => {
  const dirty = {
    nemeses: [{ id: 'nem_a', archetypeId: 'bandit_captain', kills: NaN, encounters: -5, escapes: -1, createdDay: -3, lastSeenDay: NaN }],
    avengedIds: [],
    rewards: [{ rewardId: 'nemesis:nem_old', nemesisId: 'nem_old', silver: -999, exp: NaN, dropRateBonus: 99, claimed: false }]
  };
  const n = N.nemesisById(dirty, 'nem_a');
  assert.strictEqual(n.kills, 1);
  assert.strictEqual(n.level, 1);
  assert.strictEqual(n.escapes, 0);
  const reward = N.normalizeState(dirty).rewards[0];
  assert.strictEqual(reward.silver, 0);
  assert.strictEqual(reward.exp, 0);
  assert.strictEqual(reward.dropRateBonus, N.MAX_DROP_BONUS);
  assert.strictEqual(N.evolutionFor(-10).level, 1);
  assert.strictEqual(N.evolutionFor(NaN).level, 1);
  assert.strictEqual(N.applyStatMul(-50, dirty, 'nem_a'), 0);
  assert.strictEqual(N.applyStatMul(NaN, dirty, 'nem_a'), 0);
  /* 음수 day 로 등록해도 lastSeenDay 가 뒤로 가지 않음 */
  const s = register(N.createState(), 'nem_b', 'crypt_wight', 10).state;
  const r = N.recordEncounter(s, 'nem_b', -100);
  assert.strictEqual(r.nemesis.lastSeenDay, 10);
});

/* 조우·도주 추적 */
check('조우/도주 기록은 encounters·escapes 만 쌓고 진화하지 않음', () => {
  let s = register(N.createState(), 'nem_a', 'ember_alpha', 1).state;
  s = N.recordEncounter(s, 'nem_a', 2).state;
  const r = N.recordEscape(s, 'nem_a', 3);
  assert.strictEqual(r.found, true);
  assert.strictEqual(r.nemesis.encounters, 3);
  assert.strictEqual(r.nemesis.escapes, 1);
  assert.strictEqual(r.nemesis.kills, 1);
  assert.strictEqual(r.nemesis.level, 1);
  assert.strictEqual(r.nemesis.lastSeenDay, 3);
});

/* 능력 배율 */
check('scaledStats 는 원형 기본값 x 진화 배율', () => {
  let s = register(N.createState(), 'nem_a', 'iron_executioner', 1).state;
  for (let i = 0; i < 4; i++) s = register(s, 'nem_a', 'iron_executioner', 2 + i).state;
  const stats = N.scaledStats(s, 'nem_a'); /* 5킬 = 4단계, 배율 1.70 */
  assert.strictEqual(stats.level, 4);
  assert.strictEqual(stats.atk, Math.floor(20 * 1.70));
  assert.strictEqual(stats.hp, Math.floor(140 * 1.70));
  assert.strictEqual(N.applyStatMul(100, s, 'nem_a'), 170);
  assert.strictEqual(N.applyStatMul(100, s, 'ghost'), 100);
});

/* RNG 양쪽 호환 */
check('복수 보상 RNG 보너스: 함수형 rng 와 {next()} 모두, 상한 +20%', () => {
  const s = register(N.createState(), 'nem_a').state; /* 1단계 은화 100 */
  const byFn = N.avenge(s, 'nem_a', () => 0.5);
  const byNext = N.avenge(s, 'nem_a', { next: () => 0.5 });
  assert.strictEqual(byFn.reward.silver, 110);
  assert.strictEqual(byNext.reward.silver, byFn.reward.silver);
  const maxRoll = N.avenge(s, 'nem_a', { next: () => 0.999999 });
  assert.ok(maxRoll.reward.silver <= 120);
  const noRng = N.avenge(s, 'nem_a');
  assert.strictEqual(noRng.reward.silver, 100);
  const badRng = N.avenge(s, 'nem_a', () => NaN);
  assert.strictEqual(badRng.reward.silver, 100);
});

check('이름 자동 생성 RNG 양쪽 호환, 없으면 결정적', () => {
  const a = N.registerDefeat(N.createState(), { id: 'n1', archetypeId: 'ash_assassin', day: 1 }, () => 0);
  const b = N.registerDefeat(N.createState(), { id: 'n1', archetypeId: 'ash_assassin', day: 1 }, { next: () => 0 });
  assert.strictEqual(a.nemesis.name, b.nemesis.name);
  const c = N.registerDefeat(N.createState(), { id: 'n1', archetypeId: 'ash_assassin', day: 1 });
  assert.strictEqual(c.nemesis.name, a.nemesis.name);
  const named = N.registerDefeat(N.createState(), { id: 'n1', name: '검은 칼날', archetypeId: 'ash_assassin', day: 1 });
  assert.strictEqual(named.nemesis.name, '검은 칼날');
});

check('pickEncounter 가중 선정 RNG 양쪽, 활성 없으면 null', () => {
  assert.strictEqual(N.pickEncounter(N.createState(), () => 0), null);
  let s = N.createState();
  s = register(s, 'nem_low', 'bandit_captain', 1).state;
  s = register(s, 'nem_high', 'abyss_herald', 1).state;
  for (let i = 0; i < 7; i++) s = register(s, 'nem_high', 'abyss_herald', 2 + i).state;
  /* RNG 없음: 최고 단계 */
  assert.strictEqual(N.pickEncounter(s).id, 'nem_high');
  /* 정규형은 kills 내림차순: roll 0 은 선두(고단계), roll 끝은 말미 */
  assert.strictEqual(N.pickEncounter(s, () => 0).id, 'nem_high');
  assert.strictEqual(N.pickEncounter(s, { next: () => 0.999999 }).id, 'nem_low');
  assert.strictEqual(N.pickEncounter(s, () => 0).id, N.pickEncounter(s, { next: () => 0 }).id);
});

check('rollFloat 경계값 클램프, 잘못된 RNG 는 null', () => {
  assert.strictEqual(N.rollFloat(() => -3), 0);
  assert.ok(N.rollFloat({ next: () => 7 }) < 1);
  assert.strictEqual(N.rollFloat(null), null);
  assert.strictEqual(N.rollFloat(() => NaN), null);
});

/* 순수성 */
check('입력 state 를 변형하지 않는다', () => {
  const s = register(N.createState(), 'nem_a').state;
  const snapshot = JSON.stringify(s);
  register(s, 'nem_a', 'bandit_captain', 5);
  N.recordEncounter(s, 'nem_a', 5);
  N.recordEscape(s, 'nem_a', 5);
  N.avenge(s, 'nem_a', () => 0.5);
  N.activeNemeses(s);
  N.summary(s);
  assert.strictEqual(JSON.stringify(s), snapshot);
});

check('summary 집계: 활성/복수/pending/최고 단계', () => {
  let s = N.createState();
  s = register(s, 'nem_1', 'bandit_captain', 1).state;
  s = register(s, 'nem_2', 'crypt_wight', 1).state;
  s = register(s, 'nem_2', 'crypt_wight', 2).state;
  s = N.avenge(s, 'nem_1').state;
  const sum = N.summary(s);
  assert.strictEqual(sum.activeCount, 1);
  assert.strictEqual(sum.totalAvenged, 1);
  assert.strictEqual(sum.pendingRewards, 1);
  assert.strictEqual(sum.highest.id, 'nem_2');
  assert.strictEqual(sum.highest.level, 2);
});


check('ES module named import, 전역 미생성', () => {
  assert.strictEqual(typeof N.registerDefeat, 'function');
  assert.strictEqual(typeof N.avenge, 'function');
  assert.strictEqual(GuildNemesisRivals, N.GuildNemesisRivals);
  assert.strictEqual(N.default, GuildNemesisRivals);
  assert.strictEqual(globalThis.GuildNemesisRivals, undefined);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'rpg', 'nemesis_rivals.js'), 'utf8');
  assert.ok(!/module\.exports/.test(src));
  assert.ok(!/window\./.test(src));
});

console.log('\n' + passed + ' checks passed');
