import assert from 'node:assert/strict';
import {
  GODDESS_BLESSINGS, validateBlessing, validateCatalog, getBlessing, listBlessings,
  planPrayer, planActiveEffects,
} from '../src/rpg/act1_goddess_blessings_v48.js';

let pass = 0;
function check(name, fn) { fn(); pass++; console.log(`ok - ${name}`); }
const base = (over = {}) => ({
  blessingId: 'blessing_dawn_blade', eventId: 'prayer-001', playerLevel: 5, silver: 1000,
  progressStage: 'arrival', nowMin: 100, activeBlessings: [], claimedReceiptIds: [], ...over,
});

check('카탈로그 8종·범주/단계 커버', () => {
  assert.equal(validateCatalog().ok, true);
  assert.equal(GODDESS_BLESSINGS.length, 8);
  assert.equal(listBlessings({ category: 'combat' }).length, 2);
  assert.equal(listBlessings({ category: 'constructor' }).length, 0);
  assert.equal(getBlessing('constructor'), null);
});
check('정상 기도: 비용·만료·쿨다운·대사·영수증', () => {
  const r = planPrayer(base());
  assert.equal(r.ok, true); assert.equal(r.silverCost, 50); assert.equal(r.silverAfter, 950);
  assert.equal(r.blessing.expiresAtMin, 130); assert.equal(r.blessing.cooldownUntilMin, 160);
  assert.equal(r.receiptId, 'goddess_blessing:prayer-001');
  assert.ok(r.dialogueKo.length > 0);
});
check('같은 이벤트 재전송 duplicate·비용 0', () => {
  const r = planPrayer(base({ claimedReceiptIds: ['goddess_blessing:prayer-001', 'boss_defeat:blood_lord'] }));
  assert.equal(r.duplicate, true); assert.equal(r.silverCost, 0);
});
check('타 시스템 영수증만 있으면 정상', () => {
  assert.equal(planPrayer(base({ claimedReceiptIds: ['act3_snow:x', 'boss_defeat:blood_lord'] })).ok, true);
});
check('단계/레벨/은화 잠금', () => {
  assert.equal(planPrayer(base({ blessingId: 'blessing_final_dawn', playerLevel: 30 })).reason, 'stage-locked');
  assert.equal(planPrayer(base({ blessingId: 'blessing_warm_hearth', playerLevel: 2 })).reason, 'level-locked');
  const poor = planPrayer(base({ silver: 10 }));
  assert.equal(poor.reason, 'insufficient-silver'); assert.equal(poor.shortfall, 40);
});
check('활성 중 재기도·같은 축복 쿨다운 차단, 만료 후 다른 축복 가능', () => {
  const active = [{ id: 'blessing_dawn_blade', expiresAtMin: 130, cooldownUntilMin: 160 }];
  assert.equal(planPrayer(base({ activeBlessings: active, eventId: 'prayer-002' })).reason, 'blessing-active');
  assert.equal(planPrayer(base({ activeBlessings: active, nowMin: 140, eventId: 'prayer-003' })).reason, 'cooldown');
  assert.equal(planPrayer(base({ activeBlessings: active, nowMin: 140, eventId: 'prayer-004', blessingId: 'blessing_stone_skin' })).ok, true);
  assert.equal(planPrayer(base({ activeBlessings: active, nowMin: 160, eventId: 'prayer-005' })).ok, true);
});
check('활성 효과 조회와 만료', () => {
  const active = [{ id: 'blessing_dawn_blade', expiresAtMin: 130, cooldownUntilMin: 160 }];
  const on = planActiveEffects({ nowMin: 100, activeBlessings: active });
  assert.equal(on.activeId, 'blessing_dawn_blade'); assert.equal(on.remainingMin, 30);
  const off = planActiveEffects({ nowMin: 130, activeBlessings: active });
  assert.equal(off.activeId, null); assert.equal(off.effects.length, 0);
  assert.equal(planActiveEffects({ nowMin: 100, activeBlessings: [{ id: 'forged', expiresAtMin: 130, cooldownUntilMin: 160 }] }).ok, false);
});
check('던지는 getter 미실행', () => {
  let calls = 0;
  const evil = base();
  Object.defineProperty(evil, 'silver', { enumerable: true, get() { calls++; throw new Error('boom'); } });
  assert.equal(planPrayer(evil).ok, false); assert.equal(calls, 0);
  const evilBlessing = { ...GODDESS_BLESSINGS[0] };
  Object.defineProperty(evilBlessing, 'prayerSilver', { enumerable: false, get() { calls++; throw new Error('boom'); } });
  assert.equal(validateBlessing(evilBlessing).ok, false); assert.equal(calls, 0);
});
check('sparse·거대 수치·프로토타입 키 거부', () => {
  const sparse = []; sparse.length = 2; sparse[1] = 'x';
  assert.equal(planPrayer(base({ claimedReceiptIds: sparse })).ok, false);
  assert.equal(planPrayer(base({ silver: 1e250 })).ok, false);
  assert.equal(planPrayer(base({ nowMin: Number.MAX_VALUE })).ok, false);
  assert.equal(planPrayer(base({ blessingId: 'constructor' })).ok, false);
  assert.equal(planPrayer(base({ receiptId: 'goddess_blessing:free' })).ok, false); // 외부 영수증 주입 거부
});
check('축복 변조 거부: 상한 초과·숫자 이름·쿨다운<지속', () => {
  const b = GODDESS_BLESSINGS[0];
  assert.equal(validateBlessing({ ...b, effects: [{ stat: 'attack', pct: 21 }] }).ok, false);
  assert.equal(validateBlessing({ ...b, effects: [{ stat: 'attack', pct: 20 }, { stat: 'defense', pct: 11 }] }).ok, false);
  assert.equal(validateBlessing({ ...b, nameKo: '축복123' }).ok, false);
  assert.equal(validateBlessing({ ...b, cooldownMin: 10 }).ok, false);
  assert.equal(validateBlessing({ ...b, category: 'constructor' }).ok, false);
});
check('카탈로그 중복·개수 이탈 거부', () => {
  assert.equal(validateCatalog(GODDESS_BLESSINGS.slice(0, 7)).ok, false);
  const dup = [...GODDESS_BLESSINGS.slice(0, 7), GODDESS_BLESSINGS[0]];
  assert.equal(validateCatalog(dup).ok, false);
});
check('위조 활성 상태 거부', () => {
  assert.equal(planPrayer(base({ activeBlessings: [{ id: 'blessing_dawn_blade', expiresAtMin: 200, cooldownUntilMin: 100 }] })).ok, false);
  assert.equal(planPrayer(base({ activeBlessings: [
    { id: 'blessing_dawn_blade', expiresAtMin: 10, cooldownUntilMin: 20 },
    { id: 'blessing_stone_skin', expiresAtMin: 10, cooldownUntilMin: 20 },
  ] })).reason, 'active-count');
});

console.log(`\n${pass} pass, 0 fail`);
