import assert from 'node:assert';
import {
  ACHIEVEMENTS, CATEGORIES, CATEGORY_COUNTS, CODEX_TARGETS, REWARD_CAPS,
  validateCatalog, validateAchievement, getAchievement, listAchievements, planClaim, VERIFICATION_LEVELS,
} from '../src/rpg/codex_achievements_xx8.js';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, e.message); } };
const clone = () => JSON.parse(JSON.stringify(ACHIEVEMENTS));

t('기본 카탈로그 통과', () => assert.equal(validateCatalog().ok, true, validateCatalog().errors.join(',')));
t('총 30종', () => assert.equal(ACHIEVEMENTS.length, 30));
t('카테고리별 개수', () => { for (const c of CATEGORIES) assert.equal(listAchievements({ category: c }).length, CATEGORY_COUNTS[c]); });
t('막별 조회', () => { assert.ok(listAchievements({ act: 1 }).length > 0); assert.ok(listAchievements({ act: 2 }).length > 0); assert.equal(listAchievements({ act: 1 }).length + listAchievements({ act: 2 }).length, 30); });
t('ID 유일', () => assert.equal(new Set(ACHIEVEMENTS.map((e) => e.id)).size, 30));
t('보스 blood_lord 단일 ID', () => assert.ok(ACHIEVEMENTS.some((e) => e.targetId === 'blood_lord')));
t('조회/미등록 null', () => { assert.ok(getAchievement('ach_boss_blood_lord_1')); assert.equal(getAchievement('constructor'), null); assert.equal(getAchievement(123), null); });
t('잘못된 필터 null', () => { assert.equal(listAchievements({ category: 'fly' }), null); assert.equal(listAchievements({ act: 3 }), null); assert.equal(listAchievements({ x: 1 }), null); });
t('VERIFICATION_LEVELS 미검증 구분', () => assert.equal(VERIFICATION_LEVELS.rewardPayment, 'unverified'));

t('빈 카탈로그 거부', () => assert.equal(validateCatalog([]).ok, false));
t('29종 거부', () => { const c = clone(); c.pop(); assert.equal(validateCatalog(c).ok, false); });
t('중복 ID 거부', () => { const c = clone(); c[1].id = c[0].id; assert.equal(validateCatalog(c).ok, false); });
t('중복 대상+임계 거부', () => { const c = clone(); c[1].threshold = c[0].threshold; assert.equal(validateCatalog(c).ok, false); });
t('미등록 대상 거부', () => { const c = clone(); c[0].targetId = 'fly'; assert.equal(validateCatalog(c).ok, false); });
t('프로토타입 키 대상 거부', () => { const c = clone(); c[0].targetId = 'constructor'; assert.equal(validateCatalog(c).ok, false); });
t('대상 카테고리 교체 거부', () => { const c = clone(); c[0].targetId = 'blood_lord'; assert.equal(validateCatalog(c).ok, false); });
t('막 불일치 거부', () => { const c = clone(); c[0].act = 2; assert.equal(validateCatalog(c).ok, false); });
t('미등록 카테고리 거부', () => { const c = clone(); c[0].category = 'quest'; assert.equal(validateCatalog(c).ok, false); });
t('숫자 이름 거부', () => { const c = clone(); c[0].nameKo = 123; assert.equal(validateCatalog(c).ok, false); });
t('영어만 이름 거부', () => { const c = clone(); c[0].nameKo = 'Hunter'; assert.equal(validateCatalog(c).ok, false); });
t('거대 보상 거부', () => { const c = clone(); c[0].reward.silver = 1e250; assert.equal(validateCatalog(c).ok, false); });
t('상한 초과 보상 거부', () => { const c = clone(); c[0].reward.silver = REWARD_CAPS.monster.silver + 1; assert.equal(validateCatalog(c).ok, false); });
t('음수/소수 보상 거부', () => { const c = clone(); c[0].reward.xp = -1; assert.equal(validateCatalog(c).ok, false); const d = clone(); d[0].reward.xp = 1.5; assert.equal(validateCatalog(d).ok, false); });
t('빈 보상 거부', () => { const c = clone(); c[0].reward = { silver: 0, xp: 0, points: 0 }; assert.equal(validateCatalog(c).ok, false); });
t('임계 0/거대 거부', () => { const c = clone(); c[0].threshold = 0; assert.equal(validateCatalog(c).ok, false); const d = clone(); d[0].threshold = Number.MAX_VALUE; assert.equal(validateCatalog(d).ok, false); });
t('여분 키 거부', () => { const c = clone(); c[0].extra = 1; assert.equal(validateCatalog(c).ok, false); });
t('sparse 거부', () => { const c = clone(); delete c[3]; assert.equal(validateCatalog(c).ok, false); });
t('던지는 getter 미실행 거부', () => {
  const c = clone(); let ran = false;
  Object.defineProperty(c[0], 'threshold', { get() { ran = true; throw new Error('boom'); } });
  assert.equal(validateCatalog(c).ok, false); assert.equal(ran, false);
});
t('단일 검증', () => { assert.equal(validateAchievement(ACHIEVEMENTS[0]).ok, true); assert.equal(validateAchievement(null).ok, false); });

t('달성 시 보상 계획', () => {
  const p = planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: 1, claimedIds: [] });
  assert.equal(p.payable, true); assert.equal(p.reward.silver, 500); assert.ok(p.idempotencyKey); assert.ok(p.atomicSaveWith.includes('claimedAchievementIds'));
});
t('미달성 0 지급', () => { const p = planClaim({ achievementId: 'ach_mon_hound_50', progress: 49, claimedIds: [] }); assert.equal(p.payable, false); assert.equal(p.remaining, 1); assert.equal(p.reward.silver, 0); });
t('중복 수령 0 지급', () => { const p = planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: 9, claimedIds: ['ach_boss_blood_lord_1'] }); assert.equal(p.payable, false); assert.equal(p.reason, 'already-claimed'); });
t('위조 진행도 거부', () => {
  assert.equal(planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: 1e250, claimedIds: [] }), null);
  assert.equal(planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: NaN, claimedIds: [] }), null);
  assert.equal(planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: -1, claimedIds: [] }), null);
});
t('위조 수령 목록 거부', () => {
  assert.equal(planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: 1, claimedIds: ['fly'] }), null);
  assert.equal(planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: 1, claimedIds: ['ach_mon_hound_10', 'ach_mon_hound_10'] }), null);
  const sparse = []; sparse.length = 2;
  assert.equal(planClaim({ achievementId: 'ach_boss_blood_lord_1', progress: 1, claimedIds: sparse }), null);
});
t('미등록 업적 거부', () => assert.equal(planClaim({ achievementId: 'constructor', progress: 1, claimedIds: [] }), null));
t('던지는 getter 입력 거부', () => {
  let ran = false; const input = { achievementId: 'ach_boss_blood_lord_1', claimedIds: [] };
  Object.defineProperty(input, 'progress', { get() { ran = true; return 1; } });
  assert.equal(planClaim(input), null); assert.equal(ran, false);
});

console.log(`XX8 QA: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
