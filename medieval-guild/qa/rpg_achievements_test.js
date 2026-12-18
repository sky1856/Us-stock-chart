/* rpg_achievements_test.js — node medieval-guild/qa/rpg_achievements_test.js (ESM) */
import assert from 'node:assert';
import * as A from '../src/rpg/achievements.js';
import GuildAchievements from '../src/rpg/achievements.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

/* 카탈로그 기본 불변식 */
check('업적 30종 이상, id 중복 없음', () => {
  assert.ok(A.ACHIEVEMENTS.length >= 30, 'count=' + A.ACHIEVEMENTS.length);
  const ids = A.ACHIEVEMENTS.map(a => a.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  A.ACHIEVEMENTS.forEach(a => {
    assert.ok(a.threshold > 0, a.id);
    Object.keys(a.bonus).forEach(k => assert.ok(A.BONUS_KEYS.includes(k), a.id + ':' + k));
  });
});

check('도감 카탈로그 id 중복 없음', () => {
  assert.strictEqual(new Set(A.MONSTERS.map(m => m.id)).size, A.MONSTERS.length);
  assert.strictEqual(new Set(A.LEGENDS.map(l => l.id)).size, A.LEGENDS.length);
});

/* 해금 판정 */
check('stats 로 업적 해금, 미달은 해금 안 됨', () => {
  const r = A.evaluate(A.createState(), { kills: 1 });
  assert.deepStrictEqual(r.newlyUnlocked, ['first_blood']);
  const r2 = A.evaluate(A.createState(), { kills: 0 });
  assert.deepStrictEqual(r2.newlyUnlocked, []);
});

/* 닷 반례 1: 같은 기록 재읽기/재판정 시 영구 보너스 중복 없음 */
check('같은 stats 재evaluate 시 신규 해금 0, 보너스 동일 (멱등)', () => {
  const stats = { kills: 250, bossKills: 12, questsDone: 30, silverEarned: 60000 };
  const first = A.evaluate(A.createState(), stats);
  assert.ok(first.newlyUnlocked.length > 0);
  const bonus1 = A.passiveBonuses(first.state);
  const second = A.evaluate(first.state, stats);
  assert.deepStrictEqual(second.newlyUnlocked, []);
  assert.deepStrictEqual(A.passiveBonuses(second.state), bonus1);
  const third = A.evaluate(second.state, stats);
  assert.deepStrictEqual(A.passiveBonuses(third.state), bonus1);
});

check('저장 기록에 중복 id 가 있어도 보너스는 한 번만 합산', () => {
  const dup = { unlocked: ['first_blood', 'first_blood', 'first_blood'], monsters: {}, legends: [] };
  const once = { unlocked: ['first_blood'], monsters: {}, legends: [] };
  assert.deepStrictEqual(A.passiveBonuses(dup), A.passiveBonuses(once));
  assert.strictEqual(A.passiveBonuses(dup).atk, 1);
  const mapForm = { unlocked: { first_blood: true }, monsters: {}, legends: {} };
  assert.deepStrictEqual(A.passiveBonuses(mapForm), A.passiveBonuses(once));
});

check('알 수 없는 업적 id 는 무시된다', () => {
  const s = { unlocked: ['no_such_achievement', 'first_blood'], monsters: {}, legends: [] };
  assert.deepStrictEqual(A.normalizeState(s).unlocked, ['first_blood']);
});

/* 닷 반례 2: 드롭률/은화 보너스 합산 상한 */
check('전 업적 해금 시 드롭률/은화 보너스가 상한에서 멈춘다', () => {
  const all = { unlocked: A.ACHIEVEMENTS.map(a => a.id), monsters: {}, legends: [] };
  const b = A.passiveBonuses(all);
  assert.ok(b.raw.dropRate > A.BONUS_CAPS.dropRate, 'raw dropRate=' + b.raw.dropRate);
  assert.ok(b.raw.silverRate > A.BONUS_CAPS.silverRate, 'raw silverRate=' + b.raw.silverRate);
  assert.strictEqual(b.dropRate, A.BONUS_CAPS.dropRate);
  assert.strictEqual(b.silverRate, A.BONUS_CAPS.silverRate);
  A.BONUS_KEYS.forEach(k => assert.ok(b[k] <= A.BONUS_CAPS[k] + 1e-12, k));
});

check('applySilverBonus / applyDropRate 상한·클램프', () => {
  const all = A.passiveBonuses({ unlocked: A.ACHIEVEMENTS.map(a => a.id) });
  assert.strictEqual(A.applySilverBonus(1000, all), Math.floor(1000 * (1 + A.BONUS_CAPS.silverRate)));
  assert.strictEqual(A.applySilverBonus(1000, { silverRate: 99 }), Math.floor(1000 * (1 + A.BONUS_CAPS.silverRate)));
  assert.strictEqual(A.applySilverBonus(-50, all), 0);
  assert.strictEqual(A.applySilverBonus(NaN, all), 0);
  assert.ok(Math.abs(A.applyDropRate(0.10, all) - (0.10 + A.BONUS_CAPS.dropRate)) < 1e-12);
  assert.strictEqual(A.applyDropRate(0.99, all), 0.95);
  assert.strictEqual(A.applyDropRate(-1, null), 0);
});

/* 도감 수집률 */
check('몬스터/전설 도감 수집률, 중복 기록·미등록 id 처리', () => {
  let s = A.createState();
  assert.strictEqual(A.codexProgress(s).overall.rate, 0);
  s = A.recordMonster(s, A.MONSTERS[0].id);
  s = A.recordMonster(s, A.MONSTERS[0].id, 5); /* 같은 종 반복은 종류 수 불변 */
  s = A.recordMonster(s, 'unknown_monster');   /* 카탈로그 밖은 무시 */
  s = A.recordLegend(s, A.LEGENDS[0].id);
  s = A.recordLegend(s, A.LEGENDS[0].id);      /* 전설 중복 기록 무시 */
  const p = A.codexProgress(s);
  assert.strictEqual(p.monsters.seen, 1);
  assert.strictEqual(p.legends.seen, 1);
  assert.ok(Math.abs(p.monsters.rate - 1 / A.MONSTERS.length) < 1e-12);
  assert.ok(p.overall.rate > 0 && p.overall.rate < 1);
});

check('도감 완성 시 수집률 1, 도감 업적 해금', () => {
  let s = A.createState();
  A.MONSTERS.forEach(m => { s = A.recordMonster(s, m.id); });
  A.LEGENDS.forEach(l => { s = A.recordLegend(s, l.id); });
  assert.strictEqual(A.codexProgress(s).overall.rate, 1);
  const r = A.evaluate(s, {});
  ['codex_mon_5', 'codex_mon_12', 'codex_mon_all', 'codex_leg_1', 'codex_leg_5', 'codex_leg_all']
    .forEach(id => assert.ok(r.newlyUnlocked.includes(id), id));
});

/* 순수성: 입력 변형 없음 */
check('입력 state/stats 를 변형하지 않는다', () => {
  const s = { unlocked: ['first_blood'], monsters: { ash_rat: 2 }, legends: [] };
  const snapshot = JSON.stringify(s);
  A.evaluate(s, { kills: 9999 });
  A.recordMonster(s, 'sewer_slime');
  A.recordLegend(s, A.LEGENDS[0].id);
  A.passiveBonuses(s);
  assert.strictEqual(JSON.stringify(s), snapshot);
});

/* RNG 양쪽 호환 */
check('featuredAchievement: 함수형 rng 와 {next()} 엔진 형식 모두 동작', () => {
  const s = A.createState();
  const byFn = A.featuredAchievement(s, () => 0);
  const byNext = A.featuredAchievement(s, { next: () => 0 });
  assert.strictEqual(byFn.id, A.ACHIEVEMENTS[0].id);
  assert.strictEqual(byNext.id, byFn.id);
  const last = A.featuredAchievement(s, { next: () => 0.999999 });
  assert.strictEqual(last.id, A.ACHIEVEMENTS[A.ACHIEVEMENTS.length - 1].id);
  /* RNG 없으면 결정적으로 첫 번째 미해금 */
  assert.strictEqual(A.featuredAchievement(s).id, A.ACHIEVEMENTS[0].id);
  /* 전부 해금하면 null */
  const all = { unlocked: A.ACHIEVEMENTS.map(a => a.id), monsters: {}, legends: [] };
  assert.strictEqual(A.featuredAchievement(all, () => 0.5), null);
});

check('rollFloat 경계값 클램프, 잘못된 RNG 는 null', () => {
  assert.strictEqual(A.rollFloat(() => -3), 0);
  assert.ok(A.rollFloat({ next: () => 7 }) < 1);
  assert.strictEqual(A.rollFloat(null), null);
  assert.strictEqual(A.rollFloat(() => NaN), null);
});

/* 진행도 표시 */
check('achievementProgress rate 범위와 해금 표시', () => {
  const r = A.evaluate(A.createState(), { kills: 25 });
  const list = A.achievementProgress(r.state, { kills: 25 });
  assert.strictEqual(list.length, A.ACHIEVEMENTS.length);
  list.forEach(p => assert.ok(p.rate >= 0 && p.rate <= 1, p.id));
  const hunter = list.find(p => p.id === 'hunter_50');
  assert.strictEqual(hunter.current, 25);
  assert.strictEqual(hunter.unlocked, false);
  assert.strictEqual(list.find(p => p.id === 'first_blood').unlocked, true);
});

/* 메타 업적 연쇄 방지: 한 번의 evaluate 로 부풀지 않는다 */
check('메타 업적은 판정 시작 시점 해금 수 기준', () => {
  const nine = {
    unlocked: A.ACHIEVEMENTS.slice(0, 9).map(a => a.id),
    monsters: {}, legends: []
  };
  const r = A.evaluate(nine, { kills: 100000, bossKills: 100, questsDone: 1000 });
  assert.ok(!r.newlyUnlocked.includes('ach_10'));
  const r2 = A.evaluate(r.state, {});
  assert.ok(r2.newlyUnlocked.includes('ach_10'));
});

console.log('\n' + passed + ' checks passed');

check('ES module named import, 전역 미생성', () => {
  assert.strictEqual(typeof A.evaluate, 'function');
  assert.strictEqual(GuildAchievements, A.GuildAchievements);
  assert.strictEqual(globalThis.GuildAchievements, undefined);
  assert.strictEqual(A.getAchievement('first_blood').id, 'first_blood');
  const r = A.evaluateAchievements({ kills: 1 }, []);
  assert.deepStrictEqual(r.newly, ['first_blood']);
  assert.ok(r.unlockedIds.includes('first_blood'));
  assert.strictEqual(A.achievementBonus(['first_blood', 'first_blood']).atk, 1);
  assert.deepStrictEqual(A.collectionRate(['a', 'a', 'x'], ['a', 'b']), { pct: 50, collected: 1, total: 2 });
  assert.ok(A.combinedBonus({ dropRate: 99 }, []).dropRate <= A.BONUS_CAPS.dropRate);
});
console.log('achievements esm checks passed');
