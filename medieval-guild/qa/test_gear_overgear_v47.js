// AAA8 QA — node medieval-guild/qa/test_gear_overgear_v47.js
import {
  VERIFICATION_LEVELS, ENHANCE_TABLE, REFINE_TABLE, AWAKEN_TABLE, CHECKPOINTS,
  validateCatalog, validateGear, statMultiplierPct, awakeningEffects, previewAttempt,
  planEnhance, planRefine, planAwaken,
} from '../src/rpg/gear_overgear_v47.js';

let pass = 0, fail = 0;
const t = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const gear = (over = {}) => ({
  equipmentUid: 'gear_001', slot: 'weapon', grade: 'epic', enhanceLevel: 10, refineLevel: 0,
  awakeningLevel: 0, enhancePity: 0, refinePity: 0, awakeningPity: 0, attemptSeq: 0, ...over,
});
const richInv = { steel_ingot: 999, mithril: 999, dragon_scale: 999, holy_relic_fragment: 999, refine_stone: 999, awakening_stone: 999, protection_scroll: 5 };
const base = (over = {}) => ({ gear: gear(), inventory: { ...richInv }, silver: 10000000, claimedSettlementKeys: [], rng: () => 0, ...over });

// 카탈로그/표 규격
t('catalog ok', validateCatalog().ok);
t('verification levels', VERIFICATION_LEVELS.data === 'module-qa-only' && VERIFICATION_LEVELS.integration === 'not-verified');
t('enhance 20 steps', ENHANCE_TABLE.length === 20 && ENHANCE_TABLE[19].successRatePct === 5);
t('rates monotonic', ENHANCE_TABLE.every((s, i) => i === 0 || s.successRatePct < ENHANCE_TABLE[i - 1].successRatePct));
t('checkpoints', CHECKPOINTS.join() === '10,15');
t('refine/awaken tables', REFINE_TABLE.length === 5 && AWAKEN_TABLE.length === 3);

// 기본 성공/실패
let r = planEnhance(base());
t('enhance success +11', r.ok && r.success && r.toLevel === 11 && r.nextGear.attemptSeq === 1);
t('cost grade mult epic x3', r.silverCost === ENHANCE_TABLE[10].silverCost * 3);
t('material consumed', r.nextInventory.dragon_scale === 999 - 11 * 3);
t('settlement key canonical', r.settlementKey === 'aaa8:gear_001:enhance:0');
t('atomic fields', r.atomicSaveWith.includes('gear') && r.atomicSaveWith.includes('claimedSettlementKeys'));
r = planEnhance(base({ rng: () => 0.99 }));
t('fail at 10 checkpoint keep', r.ok && !r.success && r.toLevel === 10 && !r.downgraded && r.pityAfter === 1);
r = planEnhance(base({ gear: gear({ enhanceLevel: 12 }), rng: () => 0.99 }));
t('fail at 12 downgrades to 11', r.ok && r.downgraded && r.toLevel === 11);
r = planEnhance(base({ gear: gear({ enhanceLevel: 12 }), rng: () => 0.99, useProtection: true }));
t('protection prevents downgrade + consumed', r.ok && !r.downgraded && r.toLevel === 12 && r.protectionConsumed && r.nextInventory.protection_scroll === 4);
r = planEnhance(base({ gear: gear({ enhanceLevel: 10 }), rng: () => 0.99, useProtection: true }));
t('protection not consumed when no downgrade risk', r.ok && !r.protectionConsumed && r.nextInventory.protection_scroll === 5);
r = planEnhance(base({ gear: gear({ enhanceLevel: 15 }), rng: () => 0.99 }));
t('fail at 15 checkpoint keep', r.ok && r.toLevel === 15 && !r.downgraded);
r = planEnhance(base({ gear: gear({ enhanceLevel: 16 }), rng: () => 0.99 }));
t('fail at 16 downgrades to 15 floor', r.ok && r.toLevel === 15);

// 천장 게이지
r = planEnhance(base({ gear: gear({ enhanceLevel: 18, enhancePity: 10 }), rng: () => { throw new Error('must not roll'); } }));
t('pity guarantee bypasses rng', r.ok && r.success && r.guaranteed && r.toLevel === 19 && r.pityAfter === 0);
r = planEnhance(base({ gear: gear({ enhanceLevel: 18, enhancePity: 9 }), rng: () => 0.99 }));
t('pity caps at threshold', r.ok && !r.success && r.pityAfter === 10);
const pv = previewAttempt(gear({ enhanceLevel: 18, enhancePity: 7 }), 'enhance');
t('preview failsToGuarantee', pv.ok && pv.failsToGuarantee === 3 && !pv.guaranteed && pv.baseRatePct === 10);
t('preview max level unavailable', previewAttempt(gear({ enhanceLevel: 20 }), 'enhance').ok === false);
t('preview bad op null', previewAttempt(gear(), 'constructor') === null);

// 등급 게이트
t('common cannot overgear', planEnhance(base({ gear: gear({ grade: 'common', enhanceLevel: 10 }) })).ok === false);
t('common can enhance to 10', planEnhance(base({ gear: gear({ grade: 'common', enhanceLevel: 9 }) })).ok === true);
t('rare refine ok', planRefine(base({ gear: gear({ grade: 'rare' }) })).ok === true);
t('uncommon refine blocked', planRefine(base({ gear: gear({ grade: 'uncommon' }) })).ok === false);
t('refine needs enhance10', planRefine(base({ gear: gear({ enhanceLevel: 9 }) })).ok === false);
t('awaken needs refine3', planAwaken(base({ gear: gear({ enhanceLevel: 15, refineLevel: 2 }) })).ok === false);
t('awaken rare blocked', planAwaken(base({ gear: gear({ grade: 'rare', enhanceLevel: 15, refineLevel: 3 }) })).ok === false);
r = planAwaken(base({ gear: gear({ enhanceLevel: 15, refineLevel: 3 }) }));
t('awaken success', r.ok && r.success && r.toLevel === 1);
t('awakening effects slice', awakeningEffects(gear({ enhanceLevel: 15, refineLevel: 3, awakeningLevel: 2 })).length === 2);
t('stat multiplier max', statMultiplierPct(gear({ grade: 'mythic', enhanceLevel: 20, refineLevel: 5, awakeningLevel: 3 })) === 250 + 15 + 24);
t('stat multiplier invalid null', statMultiplierPct(gear({ enhanceLevel: 99 })) === null);

// 자원 부족/무효 rng: 아무것도 소비 안 함
r = planEnhance(base({ silver: 1 }));
t('silver insufficient consumeNothing', !r.ok && r.consumeNothing && !('nextInventory' in r));
r = planEnhance(base({ inventory: { dragon_scale: 1 } }));
t('materials insufficient + missing', !r.ok && r.missing[0].need === 33 && r.missing[0].have === 1);
r = planEnhance(base({ gear: gear({ enhanceLevel: 12 }), useProtection: true, inventory: { dragon_scale: 999, protection_scroll: 0 } }));
t('protection insufficient blocked', !r.ok && r.errors.includes('protection-insufficient'));
for (const badRng of [undefined, null, () => 1, () => -0.1, () => NaN, () => '0', () => { throw new Error('x'); }, { next: 'x' }, 0.5]) {
  r = planEnhance(base({ rng: badRng }));
  t(`invalid rng ${String(badRng)}`, !r.ok && r.consumeNothing);
}
r = planEnhance(base({ rng: { next: () => 0 } }));
t('rng {next} format ok', r.ok && r.success);

// 멱등: 같은 시도 재전송 차단, 순번 바뀌면 새 키
r = planEnhance(base({ claimedSettlementKeys: ['aaa8:gear_001:enhance:0'] }));
t('already settled blocked', !r.ok && r.errors.includes('already-settled') && r.consumeNothing);
r = planEnhance(base({ gear: gear({ attemptSeq: 1 }), claimedSettlementKeys: ['aaa8:gear_001:enhance:0'] }));
t('next attempt new key ok', r.ok && r.settlementKey === 'aaa8:gear_001:enhance:1');
t('duplicate claimed keys rejected', planEnhance(base({ claimedSettlementKeys: ['aaa8:a:enhance:0', 'aaa8:a:enhance:0'] })).ok === false);
t('forged claimed key rejected', planEnhance(base({ claimedSettlementKeys: ['receipt-123'] })).ok === false);

// 위조/오염 입력 fail-closed
t('gear unknown key', validateGear(gear({ hacked: 1 })).ok === false);
t('gear prototype slot', validateGear(gear({ slot: 'constructor' })).ok === false);
t('gear numeric uid', validateGear(gear({ equipmentUid: 123 })).ok === false);
t('gear huge pity', validateGear(gear({ enhancePity: 1e250 })).ok === false);
t('gear MAX_VALUE silver-ish seq', validateGear(gear({ attemptSeq: Number.MAX_VALUE })).ok === false);
t('forged awakening without prereq', validateGear(gear({ enhanceLevel: 10, awakeningLevel: 1 })).ok === false);
t('forged refine low enhance', validateGear(gear({ enhanceLevel: 5, refineLevel: 1 })).ok === false);
t('forged overgear common', validateGear(gear({ grade: 'common', enhanceLevel: 11 })).ok === false);
t('pity at max forged', validateGear(gear({ enhanceLevel: 20, enhancePity: 1 })).ok === false);
t('plan unknown input key', planEnhance({ ...base(), receiptId: 'new-receipt' }).ok === false);
t('plan null input', planEnhance(null).ok === false);
t('plan array input', planEnhance([]).ok === false);
t('inventory unregistered material', planEnhance(base({ inventory: { ...richInv, constructor: 1 } })).ok === false);
t('inventory huge qty', planEnhance(base({ inventory: { ...richInv, dragon_scale: 1e250 } })).ok === false);
t('silver huge', planEnhance(base({ silver: Number.MAX_VALUE })).ok === false);
t('silver fractional', planEnhance(base({ silver: 100.5 })).ok === false);
t('useProtection non-boolean', planEnhance(base({ useProtection: 'yes' })).ok === false);
const sparse = []; sparse.length = 3;
t('sparse claimed rejected', planEnhance(base({ claimedSettlementKeys: sparse })).ok === false);

// 던지는 getter 미실행 (열거/비열거)
let calls = 0;
const evil = base();
Object.defineProperty(evil, 'silver', { enumerable: true, get() { calls++; throw new Error('boom'); } });
r = planEnhance(evil);
t('throwing getter not invoked', !r.ok && calls === 0);
const evilGear = gear();
Object.defineProperty(evilGear, 'enhanceLevel', { enumerable: false, get() { calls++; throw new Error('boom'); } });
r = planEnhance(base({ gear: evilGear }));
t('non-enumerable getter not invoked', !r.ok && calls === 0);
const evilRng = {};
Object.defineProperty(evilRng, 'next', { get() { calls++; throw new Error('boom'); } });
r = planEnhance(base({ rng: evilRng }));
t('rng getter not invoked', !r.ok && calls === 0);

// 제련/각성 실패 유지 + 천장
r = planRefine(base({ rng: () => 0.99 }));
t('refine fail keep + pity', r.ok && !r.success && r.toLevel === 0 && r.pityAfter === 1);
r = planRefine(base({ gear: gear({ refinePity: 4 }), rng: () => { throw new Error('no'); } }));
t('refine pity guarantee', r.ok && r.success && r.guaranteed);
r = planAwaken(base({ gear: gear({ enhanceLevel: 15, refineLevel: 3, awakeningPity: 3 }), rng: () => { throw new Error('no'); } }));
t('awaken pity guarantee', r.ok && r.success && r.guaranteed);
t('refine max blocked', planRefine(base({ gear: gear({ refineLevel: 5 }) })).ok === false);
t('awaken max blocked', planAwaken(base({ gear: gear({ enhanceLevel: 15, refineLevel: 3, awakeningLevel: 3 }) })).ok === false);
t('enhance max blocked', planEnhance(base({ gear: gear({ enhanceLevel: 20 }) })).ok === false);

console.log(`AAA8 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
