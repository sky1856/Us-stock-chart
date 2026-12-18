// charm_bag_torches.js 단위 테스트 (MUSE, K 모듈) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_charm_bag_torches_test.js
import { readFileSync } from 'node:fs';
import {
  CHARM_BAG_CAPACITY_CELLS, CHARM_SIZE_CELLS, CHARM_BONUS_CAPS,
  UBER_TRIAL_BOSS_IDS, BOSS_CHARM_IDS, UNIQUE_CHARMS, TORCH_CHARM_ID,
  isBossCharmId,
  getBossCharmRewardId, getTorchRewardId, getUniqueCharm, isUniqueCharmId,
  drawRng, normalizeCharmInstance, makeCharmInstance, rollUniqueCharm,
  createCharmBagState, normalizeCharmBagState, migrateLegacyTorchGrant,
  serializeCharmBagState, deserializeCharmBagState,
  ownsCharm, charmBagUsedCells, addCharm, grantUniqueCharm,
  canPlaceCharm, placeCharmInBag, removeCharmFromBag, discardCharm,
  recordUberTrialBossKill, sumCharmBagBonuses, applyCharmBagBonuses,
} from '../src/rpg/charm_bag_torches.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const seqRng = (values) => { let i = 0; return () => values[i++]; };
const fresh = () => createCharmBagState({ silver: 123.4567891 });
const small = (n, stats = {}) => makeCharmInstance({
  instanceId: `inst-small-${n}`, charmId: `charm_small_${n}`, size: 'small', ...stats,
});
const grand = (n, stats = {}) => makeCharmInstance({
  instanceId: `inst-grand-${n}`, charmId: `charm_grand_${n}`, size: 'grand', ...stats,
});
const addAll = (state, instances) => instances.reduce(
  (s, inst) => addCharm(s, inst).state, state,
);
const placeAll = (state, ids) => ids.reduce(
  (s, id) => placeCharmInBag(s, id).state, state,
);
// 횃불은 3보스 완료 정산으로만 얻는다 (일반 경로 거부 검증용 헬퍼).
const completeTrial = (state, trialId, rngValues = [0, 0, 0]) => UBER_TRIAL_BOSS_IDS
  .reduce((st, bossId, i) => recordUberTrialBossKill(st,
    { trialId, bossId, killId: `${trialId}-kill-${i}` }, seqRng(rngValues)).state, state);

// 데이터 무결성
check('capacity 40', CHARM_BAG_CAPACITY_CELLS === 40);
check('size cells 1/2/3', eq(CHARM_SIZE_CELLS, { small: 1, large: 2, grand: 3 }));
check('unique charms 3', UNIQUE_CHARMS.length === 3
  && new Set(UNIQUE_CHARMS.map((u) => u.charmId)).size === 3);
check('unique sizes', getUniqueCharm(TORCH_CHARM_ID).size === 'grand'
  && getUniqueCharm('charm_annihilus').size === 'small'
  && getUniqueCharm('charm_gheeds_fortune').size === 'grand'
  && getUniqueCharm('nope') === null && getUniqueCharm(42) === null);
check('isUniqueCharmId', isUniqueCharmId(TORCH_CHARM_ID)
  && !isUniqueCharmId('charm_small_1') && !isUniqueCharmId(null));
check('resist cap explicit 75', CHARM_BONUS_CAPS.charmAllResist === 75);
check('caps all positive', Object.values(CHARM_BONUS_CAPS).every((v) => v > 0));
check('no Math.random in source',
  !readFileSync(new URL('../src/rpg/charm_bag_torches.js', import.meta.url), 'utf8')
    .includes('Math' + '.random'));

// 보상 ID 분리 (DOT: #129 보스별 참 vs 3보스 완료 횃불)
check('boss reward ids distinct', new Set(
  UBER_TRIAL_BOSS_IDS.map((b) => getBossCharmRewardId(b)),
).size === 3);
check('torch reward id separated', UBER_TRIAL_BOSS_IDS.every(
  (b) => getTorchRewardId('trial-1') !== getBossCharmRewardId(b),
) && getTorchRewardId('trial-1') === 'reward:trial-torch:trial-1');
check('reward id invalid null', getBossCharmRewardId('nope') === null
  && getTorchRewardId('') === null && getTorchRewardId(7) === null);

// 생성·소수 은화 보존 (반올림 적용 금지)
{
  const s = fresh();
  check('create ok silver exact', s !== null && s.silver === 123.4567891);
  check('create default', createCharmBagState().silver === 0);
  check('create invalid silver', createCharmBagState({ silver: NaN }) === null
    && createCharmBagState({ silver: -1 }) === null
    && createCharmBagState({ silver: Infinity }) === null
    && createCharmBagState({ silver: '1' }) === null);
  check('create extra key null', createCharmBagState({ owned: [] }) === null
    && createCharmBagState(null) === null && createCharmBagState([]) === null);
}

// 일반 부적 생성·범위 검증
{
  const c = small(1, { charmStrength: 2, charmAllResist: 5, charmLife: 20 });
  check('make small ok', c !== null && c.cells === 1 && !c.charmUnique
    && c.charmDexterity === 0);
  check('make large cells', makeCharmInstance({
    instanceId: 'i-l', charmId: 'charm_large_x', size: 'large',
  }).cells === 2);
  check('make grand skill', grand(1, { charmAllSkills: 1 }).charmAllSkills === 1);
  check('small skill rejected', small(2, { charmAllSkills: 1 }) === null);
  check('over range rejected', small(3, { charmStrength: 3 }) === null
    && grand(3, { charmAllResist: 16 }) === null);
  check('negative/NaN/float stat rejected', small(4, { charmLife: -1 }) === null
    && small(4, { charmLife: NaN }) === null
    && small(4, { charmLife: 1.5 }) === null
    && small(4, { charmLife: '5' }) === null);
  check('unique id via make rejected', makeCharmInstance({
    instanceId: 'i-u', charmId: TORCH_CHARM_ID, size: 'grand',
  }) === null);
  check('bad size/id rejected', makeCharmInstance({
    instanceId: 'i', charmId: 'c', size: 'huge',
  }) === null && makeCharmInstance({
    instanceId: '', charmId: 'c', size: 'small',
  }) === null && makeCharmInstance(null) === null);
  check('polluted spec rejected', makeCharmInstance(
    JSON.parse('{"instanceId":"i","charmId":"c","size":"small","__proto__":1}'),
  ) === null);
  check('unknown stat field rejected', small(5, { strength: 2 }) === null);
  // 인스턴스 정규화: cells/unique 위조 거부
  check('normalize cells forge rejected',
    normalizeCharmInstance({ ...c, cells: 3 }) === null);
  check('normalize unique flag forge rejected',
    normalizeCharmInstance({ ...c, charmUnique: true }) === null);
  check('normalize missing field rejected', (() => {
    const broken = { ...c }; delete broken.charmLife;
    return normalizeCharmInstance(broken) === null;
  })());
}

// RNG 양쪽 호환 + 비정상 거부
check('drawRng function', drawRng(() => 0.5) === 0.5);
check('drawRng engine object', drawRng({ next: () => 0.5 }) === 0.5);
check('drawRng abnormal null', drawRng(() => NaN) === null && drawRng(() => 1) === null
  && drawRng(() => -0.1) === null && drawRng(() => Infinity) === null
  && drawRng(() => '0.5') === null && drawRng(undefined) === null
  && drawRng({}) === null && drawRng(() => { throw new Error('x'); }) === null);

// 전용 부적 굴림 결정론
{
  const torchLow = rollUniqueCharm(TORCH_CHARM_ID, 'torch-a', seqRng([0, 0, 0]));
  check('torch roll min', torchLow.charmAllSkills === 3 && torchLow.charmStrength === 10
    && torchLow.charmDexterity === 10 && torchLow.charmVitality === 10
    && torchLow.charmEnergy === 10 && torchLow.charmAllResist === 10
    && torchLow.charmExperienceBonusPct === 5 && torchLow.cells === 3
    && torchLow.charmUnique);
  const torchHigh = rollUniqueCharm(TORCH_CHARM_ID, 'torch-b', seqRng([0.999, 0.999, 0.999]));
  check('torch roll max', torchHigh.charmStrength === 20
    && torchHigh.charmAllResist === 20 && torchHigh.charmExperienceBonusPct === 10);
  let i = 0; const vals = [0.5, 0.5, 0.5];
  const torchObj = rollUniqueCharm(TORCH_CHARM_ID, 'torch-c', { next: () => vals[i++] });
  const torchFn = rollUniqueCharm(TORCH_CHARM_ID, 'torch-c', seqRng([0.5, 0.5, 0.5]));
  check('torch rng forms same', eq(torchObj, torchFn) && torchFn.charmStrength === 15);
  const anni = rollUniqueCharm('charm_annihilus', 'anni-a', seqRng([0.999]));
  check('anni roll', anni.charmAllSkills === 1 && anni.charmExperienceBonusPct === 10
    && anni.cells === 1 && anni.charmStrength === 0);
  const gheed = rollUniqueCharm('charm_gheeds_fortune', 'gheed-a', seqRng([0, 0.999]));
  check('gheed roll', gheed.charmMagicFindPct === 20 && gheed.charmGoldFindPct === 160
    && gheed.cells === 3);
  check('roll abnormal rng null',
    rollUniqueCharm(TORCH_CHARM_ID, 't', seqRng([0.5, NaN, 0.5])) === null
    && rollUniqueCharm('charm_annihilus', 'a', () => 1) === null
    && rollUniqueCharm('charm_gheeds_fortune', 'g', undefined) === null
    && rollUniqueCharm('nope', 'x', () => 0) === null
    && rollUniqueCharm(TORCH_CHARM_ID, '', () => 0) === null);
  // 횃불 능력치 불일치 인스턴스 거부
  check('torch attr mismatch rejected',
    normalizeCharmInstance({ ...torchLow, charmDexterity: 11 }) === null);
  check('torch skill forge rejected',
    normalizeCharmInstance({ ...torchLow, charmAllSkills: 4 }) === null);
}

// 보유·배치·제거 기본 + 입력 무변경 + 은화 보존
{
  const s0 = fresh();
  const before = clone(s0);
  const c1 = small(10, { charmStrength: 2, charmLife: 10 });
  const rAdd = addCharm(s0, c1);
  check('add ok', rAdd.ok && rAdd.state.owned.length === 1);
  check('add input unchanged', eq(s0, before));
  check('add silver preserved', rAdd.state.silver === 123.4567891);
  check('ownsCharm', ownsCharm(rAdd.state, 'charm_small_10')
    && !ownsCharm(rAdd.state, TORCH_CHARM_ID) && !ownsCharm(null, 'x'));
  const dupInst = addCharm(rAdd.state, c1);
  check('duplicate instance add rejected', !dupInst.ok
    && dupInst.reason === 'duplicate_instance' && eq(dupInst.state, rAdd.state));
  check('invalid charm add rejected',
    addCharm(rAdd.state, { instanceId: 'x' }).reason === 'invalid_charm'
    && addCharm(rAdd.state, null).reason === 'invalid_charm');

  check('canPlace true', canPlaceCharm(rAdd.state, c1.instanceId));
  const rPlace = placeCharmInBag(rAdd.state, c1.instanceId);
  check('place ok used 1', rPlace.ok && rPlace.usedCells === 1
    && charmBagUsedCells(rPlace.state) === 1);
  check('place input unchanged', rAdd.state.placedInstanceIds.length === 0);
  const overlap = placeCharmInBag(rPlace.state, c1.instanceId);
  check('overlap same instance rejected', !overlap.ok
    && overlap.reason === 'already_placed' && eq(overlap.state, rPlace.state));
  check('canPlace placed false', !canPlaceCharm(rPlace.state, c1.instanceId));
  check('place unknown rejected',
    placeCharmInBag(rPlace.state, 'nope').reason === 'unknown_instance'
    && placeCharmInBag(rPlace.state, '').reason === 'invalid_instance_id'
    && placeCharmInBag(rPlace.state, 42).reason === 'invalid_instance_id');

  // 같은 charmId 다른 인스턴스 중복 배치 거부
  const c1b = makeCharmInstance({
    instanceId: 'inst-small-10b', charmId: 'charm_small_10', size: 'small',
    charmStrength: 1,
  });
  const s2 = addCharm(rPlace.state, c1b).state;
  const dupCharm = placeCharmInBag(s2, c1b.instanceId);
  check('duplicate charmId place rejected', !dupCharm.ok
    && dupCharm.reason === 'duplicate_charm_placed' && eq(dupCharm.state, s2));

  // 제거: 칸 반환 + 스탯 원복
  const sumBefore = sumCharmBagBonuses(rPlace.state);
  check('sum before remove', sumBefore.charmStrength === 2 && sumBefore.charmLife === 10
    && sumBefore.charmUsedCells === 1 && sumBefore.charmRemainingCells === 39);
  const rRemove = removeCharmFromBag(rPlace.state, c1.instanceId);
  check('remove ok cells returned', rRemove.ok && rRemove.usedCells === 0
    && charmBagUsedCells(rRemove.state) === 0
    && rRemove.state.owned.length === 1);
  const sumAfter = sumCharmBagBonuses(rRemove.state);
  check('sum reverted after remove', sumAfter.charmStrength === 0
    && sumAfter.charmLife === 0 && sumAfter.appliedInstanceIds.length === 0);
  check('remove not placed rejected',
    removeCharmFromBag(rRemove.state, c1.instanceId).reason === 'not_placed'
    && removeCharmFromBag(rRemove.state, 'nope').reason === 'unknown_instance');
  // 제거 후 재배치 가능
  check('re-place after remove', placeCharmInBag(rRemove.state, c1.instanceId).ok);
  // 버리기: 보유·배치 제거
  const rDiscard = discardCharm(rPlace.state, c1.instanceId);
  check('discard ok', rDiscard.ok && rDiscard.state.owned.length === 0
    && rDiscard.state.placedInstanceIds.length === 0);
  check('discard unknown rejected',
    discardCharm(rDiscard.state, c1.instanceId).reason === 'unknown_instance');
}

// 용량 경계: 40칸 허용 / 41칸 거부
{
  let s = fresh();
  const charms = [];
  for (let n = 0; n < 40; n += 1) charms.push(small(100 + n, { charmLife: 1 }));
  s = addAll(s, charms);
  s = placeAll(s, charms.map((c) => c.instanceId));
  check('40 cells placed ok', charmBagUsedCells(s) === 40
    && s.placedInstanceIds.length === 40);
  const extra = small(999, { charmLife: 1 });
  const sExtra = addCharm(s, extra).state;
  const over = placeCharmInBag(sExtra, extra.instanceId);
  check('41st cell rejected bag_full', !over.ok && over.reason === 'bag_full'
    && eq(over.state, sExtra) && !canPlaceCharm(sExtra, extra.instanceId));
  // 1칸 제거하면 다시 배치 가능
  const freed = removeCharmFromBag(sExtra, charms[0].instanceId).state;
  check('place after freeing cell', placeCharmInBag(freed, extra.instanceId).ok);
  // 거대(3칸)로 정확히 40 채우기: 37 소형 + 1 거대 = 40, 추가 거대 거부
  let s2 = fresh();
  const parts = [];
  for (let n = 0; n < 37; n += 1) parts.push(small(200 + n));
  parts.push(grand(200));
  s2 = placeAll(addAll(s2, parts), parts.map((c) => c.instanceId));
  check('37 small + grand = 40', charmBagUsedCells(s2) === 40);
  const g2 = grand(201);
  const s2b = addCharm(s2, g2).state;
  check('grand over capacity rejected',
    placeCharmInBag(s2b, g2.instanceId).reason === 'bag_full');
  // 39칸에서 거대(3칸)는 42라 거부, 소형은 허용
  let s3 = fresh();
  const p3 = [];
  for (let n = 0; n < 39; n += 1) p3.push(small(300 + n));
  s3 = placeAll(addAll(s3, p3), p3.map((c) => c.instanceId));
  const g3 = grand(300); const sm3 = small(399);
  s3 = addAll(s3, [g3, sm3]);
  check('grand at 39 rejected, small allowed',
    placeCharmInBag(s3, g3.instanceId).reason === 'bag_full'
    && placeCharmInBag(s3, sm3.instanceId).ok);
}

// 전용 부적 1개 한정 (중복 보유 거부, RNG 미소비)
{
  let s = fresh();
  const r1 = grantUniqueCharm(s, 'charm_annihilus', 'anni-1', seqRng([0.5]));
  check('grant anni ok', r1.ok && ownsCharm(r1.state, 'charm_annihilus'));
  let calls = 0;
  const r2 = grantUniqueCharm(r1.state, 'charm_annihilus', 'anni-2',
    () => { calls += 1; return 0; });
  check('second anni rejected no rng', !r2.ok && r2.reason === 'already_owns_unique'
    && eq(r2.state, r1.state) && calls === 0);
  const anniDirect = rollUniqueCharm('charm_annihilus', 'anni-3', seqRng([0]));
  check('direct add second anni rejected',
    addCharm(r1.state, anniDirect).reason === 'already_owns_unique');
  const g1 = grantUniqueCharm(r1.state, 'charm_gheeds_fortune', 'gheed-1', seqRng([0, 0]));
  check('grant gheed ok', g1.ok && g1.charm.charmMagicFindPct === 20);
  check('second gheed rejected',
    grantUniqueCharm(g1.state, 'charm_gheeds_fortune', 'gheed-2', () => 0)
      .reason === 'already_owns_unique');
  check('grant unknown rejected',
    grantUniqueCharm(s, 'nope', 'x', () => 0).reason === 'unknown_unique');
  // 횃불 일반 경로 거부: 유효한 instanceId/RNG여도, RNG 미소비·무변경
  let torchCalls = 0;
  const grantTorch = grantUniqueCharm(s, TORCH_CHARM_ID, 'torch-general',
    () => { torchCalls += 1; return 0.999; });
  check('grant torch general path rejected', !grantTorch.ok
    && grantTorch.reason === 'torch_trial_only' && eq(grantTorch.state, s)
    && torchCalls === 0 && !ownsCharm(grantTorch.state, TORCH_CHARM_ID));
  check('grant torch rejected regardless of instance/rng',
    grantUniqueCharm(s, TORCH_CHARM_ID, '', () => 0).reason === 'torch_trial_only'
    && grantUniqueCharm(s, TORCH_CHARM_ID, 't', () => NaN).reason === 'torch_trial_only'
    && eq(grantUniqueCharm(s, TORCH_CHARM_ID, 't', () => NaN).state, s));
  // addCharm 일반 경로도 횃불 거부 (굴림 인스턴스를 직접 넣어도)
  const torchDirect = rollUniqueCharm(TORCH_CHARM_ID, 'torch-direct', seqRng([0, 0, 0]));
  const addTorch = addCharm(s, torchDirect);
  check('add torch general path rejected', !addTorch.ok
    && addTorch.reason === 'torch_trial_only' && eq(addTorch.state, s)
    && !ownsCharm(addTorch.state, TORCH_CHARM_ID));
  // 이미 정산으로 횃불을 보유해도 일반 경로는 같은 사유로 거부
  const settled = completeTrial(s, 'trial-general-check');
  check('add second torch still trial only',
    addCharm(settled, torchDirect).reason === 'torch_trial_only'
    && grantUniqueCharm(settled, TORCH_CHARM_ID, 'torch-2', () => 0)
      .reason === 'torch_trial_only'
    && settled.owned.filter((c) => c.charmId === TORCH_CHARM_ID).length === 1);
  // 버리면 재획득 가능
  const dropped = discardCharm(r1.state, 'anni-1').state;
  check('re-grant after discard',
    grantUniqueCharm(dropped, 'charm_annihilus', 'anni-9', seqRng([0])).ok);
}

// 합산: 캡·중복 이중 가산 차단·독립 스키마
{
  // 서로 다른 부적 합산
  const a = grand(400, { charmAllSkills: 1, charmAllResist: 15, charmStrength: 7 });
  const b = small(400, { charmAllResist: 5, charmStrength: 2, charmMagicFindPct: 7 });
  const sum = sumCharmBagBonuses([a, b]);
  check('sum distinct charms', sum.charmAllSkills === 1 && sum.charmAllResist === 20
    && sum.charmStrength === 9 && sum.charmMagicFindPct === 7
    && sum.charmUsedCells === 4 && sum.appliedInstanceIds.length === 2);
  check('sum charm-prefixed schema only', Object.keys(sum).every(
    (k) => k.startsWith('charm') || ['appliedInstanceIds', 'ignoredInstanceIds', 'capsApplied'].includes(k),
  ));
  // 같은 instance 중복 입력: 한 번만 가산
  const dupInst = sumCharmBagBonuses([a, a, clone(a)]);
  check('duplicate instance counted once', dupInst.charmAllSkills === 1
    && dupInst.charmAllResist === 15 && dupInst.appliedInstanceIds.length === 1
    && dupInst.ignoredInstanceIds.length === 2);
  // 같은 charmId 다른 instance: 최고 1개만
  const weaker = makeCharmInstance({
    instanceId: 'inst-grand-400b', charmId: a.charmId, size: 'grand',
    charmAllSkills: 0, charmAllResist: 3,
  });
  const dupCharm = sumCharmBagBonuses([weaker, a]);
  check('duplicate charmId best one only', dupCharm.charmAllSkills === 1
    && dupCharm.charmAllResist === 15 && dupCharm.appliedInstanceIds.length === 1
    && eq(dupCharm.appliedInstanceIds, [a.instanceId]));
  const dupCharmRev = sumCharmBagBonuses([a, weaker]);
  check('duplicate charmId order independent', eq(dupCharmRev.appliedInstanceIds, [a.instanceId])
    && dupCharmRev.charmAllResist === 15);
  // 전용 부적 중복 배열도 1개만
  const torch1 = rollUniqueCharm(TORCH_CHARM_ID, 'torch-x', seqRng([0, 0, 0]));
  const torch2 = rollUniqueCharm(TORCH_CHARM_ID, 'torch-y', seqRng([0.999, 0.999, 0.999]));
  const torchSum = sumCharmBagBonuses([torch1, torch2]);
  check('duplicate torch counted once (best)', torchSum.charmAllSkills === 3
    && torchSum.charmStrength === 20 && torchSum.appliedInstanceIds.length === 1);
  // 캡: 저항 75, 올스킬 7, 매찬/금화/경험치 캡
  const many = [];
  for (let n = 0; n < 10; n += 1) {
    many.push(grand(500 + n, {
      charmAllSkills: 1, charmAllResist: 15, charmMagicFindPct: 15,
      charmGoldFindPct: 40, charmLife: 45,
    }));
  }
  const capped = sumCharmBagBonuses(many);
  check('sum caps applied', capped.charmAllSkills === CHARM_BONUS_CAPS.charmAllSkills
    && capped.charmAllResist === 75
    && capped.charmLife === CHARM_BONUS_CAPS.charmLife
    && capped.capsApplied.includes('charmAllResist')
    && capped.capsApplied.includes('charmAllSkills'));
  check('sum empty zero', sumCharmBagBonuses([]).charmAllSkills === 0
    && sumCharmBagBonuses(fresh()).charmUsedCells === 0);
  check('sum polluted null', sumCharmBagBonuses(null) === null
    && sumCharmBagBonuses([{ instanceId: 'x' }]) === null
    && sumCharmBagBonuses([a, null]) === null
    && sumCharmBagBonuses(42) === null);
  // 배치 안 된 보유 부적은 합산 제외
  let s = addAll(fresh(), [a, b]);
  check('unplaced not summed', sumCharmBagBonuses(s).charmAllSkills === 0);
  s = placeCharmInBag(s, a.instanceId).state;
  check('placed only summed', sumCharmBagBonuses(s).charmAllResist === 15
    && sumCharmBagBonuses(s).charmMagicFindPct === 0);
}

// 기본 스탯 적용: 저항 상한·입력 무변경·오염 거부
{
  let s = fresh();
  s = completeTrial(s, 'trial-apply', [0.999, 0.999, 0.999]);
  s = placeCharmInBag(s, 'torch:trial-apply').state;
  const base = {
    skills: { slash: 10, heal: 1 },
    attributes: { strength: 50, luck: 3 },
    resistances: { fire: 70, cold: -10, lightning: 90 },
    life: 100, experienceBonusPct: 0,
  };
  const applied = applyCharmBagBonuses(base, s);
  check('apply skills +3', applied.skills.slash === 13 && applied.skills.heal === 4);
  check('apply attributes', applied.attributes.strength === 70
    && applied.attributes.dexterity === 20 && applied.attributes.luck === 3);
  check('apply resist capped 75', applied.resistances.fire === 75
    && applied.resistances.cold === 10 && applied.resistances.lightning === 90);
  check('apply exp', applied.experienceBonusPct === 10 && applied.life === 100);
  check('apply input unchanged', base.skills.slash === 10 && base.resistances.fire === 70
    && base.attributes.strength === 50);
  check('apply polluted null',
    applyCharmBagBonuses({ skills: { a: NaN } }, s) === null
    && applyCharmBagBonuses({ skills: { a: -1 } }, s) === null
    && applyCharmBagBonuses({ resistances: { fire: Infinity } }, s) === null
    && applyCharmBagBonuses({ gearStrength: 5 }, s) === null
    && applyCharmBagBonuses(null, s) === null
    && applyCharmBagBonuses({}, null) === null);
  check('apply empty base ok', applyCharmBagBonuses({}, s).attributes.strength === 20);
  // 적용 결과(bonus 포함)를 다시 넣으면 거부돼 이중 가산되지 않는다
  check('re-apply applied result rejected', applyCharmBagBonuses(applied, s) === null);
}

// 우버 트라이얼: 3보스 완료 시에만 횃불 1회
{
  const [b1, b2, b3] = UBER_TRIAL_BOSS_IDS;
  let s = fresh();
  const before = clone(s);
  const k1 = recordUberTrialBossKill(s,
    { trialId: 'trial-1', bossId: b1, killId: 'kill-1' }, () => 0.999);
  check('first boss no torch', k1.ok && !k1.completed && !k1.torchGranted
    && k1.rewardId === null && !ownsCharm(k1.state, TORCH_CHARM_ID));
  check('kill input unchanged', eq(s, before));
  const k2 = recordUberTrialBossKill(k1.state,
    { trialId: 'trial-1', bossId: b2, killId: 'kill-2' }, () => 0.999);
  check('second boss no torch', k2.ok && !k2.completed
    && !ownsCharm(k2.state, TORCH_CHARM_ID));
  // 같은 보스 같은 trial 재처치(새 killId) 거부
  const dupBoss = recordUberTrialBossKill(k2.state,
    { trialId: 'trial-1', bossId: b1, killId: 'kill-1b' }, () => 0);
  check('duplicate boss in trial rejected', !dupBoss.ok
    && dupBoss.reason === 'duplicate_boss_in_trial' && eq(dupBoss.state, k2.state));
  // 같은 killId 재전송 멱등
  const replay1 = recordUberTrialBossKill(k2.state,
    { trialId: 'trial-1', bossId: b1, killId: 'kill-1' }, () => 0);
  check('same killId idempotent', replay1.ok && replay1.duplicate
    && eq(replay1.state, k2.state));
  // 같은 killId 다른 보스/trial 충돌
  check('killId conflict other boss',
    recordUberTrialBossKill(k2.state,
      { trialId: 'trial-1', bossId: b3, killId: 'kill-1' }, () => 0)
      .reason === 'kill_id_conflict');
  check('killId conflict other trial',
    recordUberTrialBossKill(k2.state,
      { trialId: 'trial-2', bossId: b1, killId: 'kill-1' }, () => 0)
      .reason === 'kill_id_conflict');
  // 다른 trial의 보스 처치는 trial-1 완료에 합산되지 않음
  const other = recordUberTrialBossKill(k2.state,
    { trialId: 'trial-2', bossId: b3, killId: 'kill-other' }, () => 0.999);
  check('other trial boss does not complete', other.ok && !other.completed
    && !ownsCharm(other.state, TORCH_CHARM_ID));
  // 3번째 보스 완료 → 횃불 지급
  const k3 = recordUberTrialBossKill(other.state,
    { trialId: 'trial-1', bossId: b3, killId: 'kill-3' }, seqRng([0.999, 0.999, 0.999]));
  check('third boss completes + torch', k3.ok && k3.completed && k3.torchGranted
    && k3.rewardId === getTorchRewardId('trial-1')
    && k3.torchInstance.charmAllSkills === 3
    && k3.torchInstance.charmStrength === 20
    && ownsCharm(k3.state, TORCH_CHARM_ID));
  check('torch ledger separated', k3.state.ledger.some(
    (e) => e.type === 'torch_reward' && e.rewardId === 'reward:trial-torch:trial-1',
  ) && k3.state.ledger.filter((e) => e.type === 'trial_boss_kill')
    .every((e) => e.rewardId === undefined));
  check('silver preserved after trial', k3.state.silver === 123.4567891);
  // 완료 kill 재전송: 멱등, 횃불 중복 없음
  let calls = 0;
  const replay3 = recordUberTrialBossKill(k3.state,
    { trialId: 'trial-1', bossId: b3, killId: 'kill-3' },
    () => { calls += 1; return 0; });
  check('completion replay idempotent', replay3.ok && replay3.duplicate
    && !replay3.torchGranted && eq(replay3.state, k3.state) && calls === 0
    && replay3.state.owned.filter((c) => c.charmId === TORCH_CHARM_ID).length === 1);
  // 완료된 trial에 새 killId로 재처치 거부
  check('completed trial new kill rejected',
    recordUberTrialBossKill(k3.state,
      { trialId: 'trial-1', bossId: b1, killId: 'kill-new' }, () => 0)
      .reason === 'duplicate_boss_in_trial');

  // JSON 저장·재로드 후에도 재전송 1회만
  const json = serializeCharmBagState(k3.state);
  check('serialize ok', typeof json === 'string');
  const loaded = deserializeCharmBagState(json);
  check('reload equal + silver decimal', eq(loaded, k3.state)
    && loaded.silver === 123.4567891);
  const replayLoaded = recordUberTrialBossKill(loaded,
    { trialId: 'trial-1', bossId: b3, killId: 'kill-3' }, () => 0);
  check('reload replay no duplicate torch', replayLoaded.ok && replayLoaded.duplicate
    && replayLoaded.state.owned.filter((c) => c.charmId === TORCH_CHARM_ID).length === 1);
  check('deserialize garbage null', deserializeCharmBagState('{bad') === null
    && deserializeCharmBagState('null') === null
    && deserializeCharmBagState(42) === null);
  check('serialize invalid null', serializeCharmBagState({ version: 9 }) === null);
}

// 이미 횃불 보유 중 완료: 지급 거부 + 원장 기록 + 재전송 멱등
{
  const [b1, b2, b3] = UBER_TRIAL_BOSS_IDS;
  let s = completeTrial(fresh(), 'trial-owned');
  s = recordUberTrialBossKill(s, { trialId: 'trial-x', bossId: b1, killId: 'x1' }, () => 0).state;
  s = recordUberTrialBossKill(s, { trialId: 'trial-x', bossId: b2, killId: 'x2' }, () => 0).state;
  let calls = 0;
  const done = recordUberTrialBossKill(s,
    { trialId: 'trial-x', bossId: b3, killId: 'x3' },
    () => { calls += 1; return 0.999; });
  check('owned torch grant denied', done.ok && done.completed && !done.torchGranted
    && done.torchDeniedReason === 'already_owns_unique' && calls === 0
    && done.state.owned.filter((c) => c.charmId === TORCH_CHARM_ID).length === 1
    && done.state.owned.find((c) => c.charmId === TORCH_CHARM_ID).instanceId === 'torch:trial-owned');
  check('denied ledger recorded', done.state.ledger.some(
    (e) => e.type === 'torch_reward_denied' && e.rewardId === getTorchRewardId('trial-x'),
  ) && done.state.trials['trial-x'].torchOutcome === 'denied_already_owned');
  const loaded = deserializeCharmBagState(serializeCharmBagState(done.state));
  const replay = recordUberTrialBossKill(loaded,
    { trialId: 'trial-x', bossId: b3, killId: 'x3' }, () => 0.999);
  check('denied replay after reload idempotent', replay.ok && replay.duplicate
    && eq(replay.state, loaded));
  // 횃불 버린 뒤 새 trial 완료하면 다시 지급
  let s2 = discardCharm(done.state, 'torch:trial-owned').state;
  for (const [i, bossId] of UBER_TRIAL_BOSS_IDS.entries()) {
    s2 = recordUberTrialBossKill(s2,
      { trialId: 'trial-y', bossId, killId: `y${i}` }, seqRng([0, 0, 0])).state;
  }
  check('new trial after discard grants torch', ownsCharm(s2, TORCH_CHARM_ID)
    && s2.trials['trial-y'].torchOutcome === 'granted');
}

// 완료 굴림 비정상 RNG: 처치까지 원자적 거부, 같은 killId 재시도 가능
{
  const [b1, b2, b3] = UBER_TRIAL_BOSS_IDS;
  let s = fresh();
  s = recordUberTrialBossKill(s, { trialId: 'trial-r', bossId: b1, killId: 'r1' }, () => 0).state;
  s = recordUberTrialBossKill(s, { trialId: 'trial-r', bossId: b2, killId: 'r2' }, () => 0).state;
  for (const bad of [() => NaN, () => 1, () => -1, undefined, {},
    () => { throw new Error('x'); }, seqRng([0.5, Infinity, 0.5])]) {
    const r = recordUberTrialBossKill(s,
      { trialId: 'trial-r', bossId: b3, killId: 'r3' }, bad);
    check('abnormal rng completion atomic reject', !r.ok
      && r.reason === 'invalid_rng' && eq(r.state, s));
  }
  const retry = recordUberTrialBossKill(s,
    { trialId: 'trial-r', bossId: b3, killId: 'r3' }, seqRng([0, 0, 0]));
  check('retry after bad rng granted', retry.ok && retry.torchGranted);
  // 비완료 처치는 RNG 미소비 (비정상 RNG여도 기록 가능)
  const noRng = recordUberTrialBossKill(fresh(),
    { trialId: 'trial-n', bossId: b1, killId: 'n1' }, () => NaN);
  check('non-completing kill ignores rng', noRng.ok && !noRng.completed);
  // 이벤트 오염 거부
  check('invalid event rejected',
    recordUberTrialBossKill(s, null, () => 0).reason === 'invalid_event'
    && recordUberTrialBossKill(s, { trialId: 't', bossId: b1 }, () => 0)
      .reason === 'invalid_event'
    && recordUberTrialBossKill(s,
      { trialId: 't', bossId: b1, killId: 'k', extra: 1 }, () => 0)
      .reason === 'invalid_event'
    && recordUberTrialBossKill(s,
      { trialId: '', bossId: b1, killId: 'k' }, () => 0).reason === 'invalid_event'
    && recordUberTrialBossKill(s,
      { trialId: 't', bossId: 'nope', killId: 'k' }, () => 0).reason === 'unknown_boss');
}

// 원장 위조 저장본 거부
{
  const [b1, b2, b3] = UBER_TRIAL_BOSS_IDS;
  let s = fresh();
  s = addCharm(s, small(700, { charmLife: 5 })).state;
  s = placeCharmInBag(s, 'inst-small-700').state;
  for (const [i, bossId] of [b1, b2, b3].entries()) {
    s = recordUberTrialBossKill(s,
      { trialId: 'trial-f', bossId, killId: `f${i}` }, seqRng([0, 0, 0])).state;
  }
  check('forge base valid', normalizeCharmBagState(s) !== null);
  const erased = clone(s);
  erased.ledger = erased.ledger.filter((e) => e.type !== 'torch_reward');
  erased.ledger.forEach((e, i) => { e.seq = i + 1; });
  check('erased torch ledger invalid', normalizeCharmBagState(erased) === null
    && deserializeCharmBagState(JSON.stringify(erased)) === null);
  const noLedger = clone(s); noLedger.ledger = [];
  check('owned without ledger invalid', normalizeCharmBagState(noLedger) === null);
  const placedForge = clone(s);
  placedForge.placedInstanceIds = [];
  check('placed mismatch ledger invalid', normalizeCharmBagState(placedForge) === null);
  const trialForge = clone(s);
  trialForge.trials['trial-f'].completed = false;
  check('trial flag mismatch invalid', normalizeCharmBagState(trialForge) === null);
  const dupTorch = clone(s);
  dupTorch.owned.push({ ...dupTorch.owned.find((c) => c.charmId === TORCH_CHARM_ID),
    instanceId: 'torch-forge' });
  check('two torches invalid', normalizeCharmBagState(dupTorch) === null);
  const overBag = clone(s);
  overBag.placedInstanceIds = Array.from({ length: 41 }, (_, i) => `inst-${i}`);
  check('placed over capacity invalid', normalizeCharmBagState(overBag) === null);
  const seqForge = clone(s);
  seqForge.ledger[0].seq = 99;
  check('ledger seq forge invalid', normalizeCharmBagState(seqForge) === null);
}

// 오염 입력 무예외 거부 (전 API)
{
  const s = placeCharmInBag(
    addCharm(fresh(), small(800)).state, 'inst-small-800',
  ).state;
  const cases = [
    null, undefined, 42, 'state', [], { version: 1 },
    { ...clone(s), silver: NaN }, { ...clone(s), silver: -0.5 },
    { ...clone(s), owned: 'x' }, { ...clone(s), placedInstanceIds: 'x' },
    { ...clone(s), trials: [] }, { ...clone(s), ledger: 'x' },
    { ...clone(s), extra: 1 },
    JSON.parse('{"version":1,"silver":0,"owned":[],"placedInstanceIds":[],'
      + '"trials":{},"ledger":[],"__proto__":{}}'),
  ];
  for (const bad of cases) {
    let threw = false; let results;
    try {
      results = [
        addCharm(bad, small(801)), placeCharmInBag(bad, 'inst-small-800'),
        removeCharmFromBag(bad, 'inst-small-800'), discardCharm(bad, 'inst-small-800'),
        recordUberTrialBossKill(bad,
          { trialId: 't', bossId: UBER_TRIAL_BOSS_IDS[0], killId: 'k' }, () => 0),
      ];
    } catch { threw = true; }
    check('polluted state rejected no throw', !threw
      && results.every((r) => !r.ok && r.reason === 'invalid_state'));
    // 빈 배열은 합산 함수의 유효한 인스턴스 배열 입력이라 제외한다.
    check('polluted sum/used null', (Array.isArray(bad)
      ? sumCharmBagBonuses(bad).charmUsedCells === 0
      : sumCharmBagBonuses(bad) === null)
      && charmBagUsedCells(bad) === null && !canPlaceCharm(bad, 'inst-small-800'));
  }
}

// #129 보스 참 이중 가산 차단: 패시브 전용이라 가방 장착 불가
{
  check('boss charm ids mirror 129', eq(BOSS_CHARM_IDS,
    ['charm_salt_warden', 'charm_moon_butcher', 'charm_abyss_herdsman'])
    && BOSS_CHARM_IDS.every((id) => isBossCharmId(id))
    && !isBossCharmId(TORCH_CHARM_ID) && !isBossCharmId('charm_small_1')
    && !isBossCharmId(null));
  for (const bossCharmId of BOSS_CHARM_IDS) {
    check('make boss charm rejected', makeCharmInstance({
      instanceId: 'boss-1', charmId: bossCharmId, size: 'grand', charmAllSkills: 1,
    }) === null);
    // 위조 인스턴스를 직접 넣어도 addCharm이 거부한다
    const forged = {
      ...grand(900, { charmAllSkills: 1, charmAllResist: 15 }), charmId: bossCharmId,
    };
    const r = addCharm(fresh(), forged);
    check('add boss charm rejected', !r.ok
      && r.reason === 'boss_charm_passive_only' && eq(r.state, fresh()));
    check('sum boss charm array null', sumCharmBagBonuses([forged]) === null);
    check('normalize boss charm instance null',
      normalizeCharmInstance(forged) === null);
  }
  // 횃불(가방)과 보스 참(패시브)은 서로 다른 charmId라 정산·배치는 정상
  let s = completeTrial(fresh(), 'trial-boss-check');
  s = placeCharmInBag(s, 'torch:trial-boss-check').state;
  check('torch bag sum unaffected by boss guard',
    sumCharmBagBonuses(s).charmAllSkills === 3);
}

// 레거시 일반 경로 횃불: 저장본 무효 + 검증 마이그레이션만 허용
{
  const legacyTorch = rollUniqueCharm(TORCH_CHARM_ID, 'torch-legacy', seqRng([0.5, 0.5, 0.5]));
  // 증거 없는 레거시: charm_acquired만 있는 저장본은 무효, 마이그레이션 거부
  const unverified = {
    version: 1, silver: 7.25, owned: [legacyTorch], placedInstanceIds: ['torch-legacy'],
    trials: {},
    ledger: [
      { seq: 1, type: 'charm_acquired', instanceId: 'torch-legacy', charmId: TORCH_CHARM_ID, cells: 3 },
      { seq: 2, type: 'charm_placed', instanceId: 'torch-legacy', charmId: TORCH_CHARM_ID, cells: 3 },
    ],
  };
  check('legacy torch save invalid', normalizeCharmBagState(unverified) === null
    && deserializeCharmBagState(JSON.stringify(unverified)) === null);
  const migBad = migrateLegacyTorchGrant(clone(unverified));
  check('unverified legacy migration rejected', !migBad.ok
    && migBad.reason === 'legacy_torch_unverified' && !migBad.migrated
    && eq(migBad.state, unverified));
  // 3보스 완료 증거(완료+보유 중 거부)가 있는 레거시만 정산으로 변환
  const [b1, b2, b3] = UBER_TRIAL_BOSS_IDS;
  const verifiedLegacy = {
    version: 1, silver: 7.25, owned: [legacyTorch], placedInstanceIds: ['torch-legacy'],
    trials: {
      'trial-legacy': {
        trialId: 'trial-legacy',
        bossKills: { [b1]: 'lk1', [b2]: 'lk2', [b3]: 'lk3' },
        completed: true, torchRewardId: getTorchRewardId('trial-legacy'),
        torchOutcome: 'denied_already_owned',
      },
    },
    ledger: [
      { seq: 1, type: 'charm_acquired', instanceId: 'torch-legacy', charmId: TORCH_CHARM_ID, cells: 3 },
      { seq: 2, type: 'charm_placed', instanceId: 'torch-legacy', charmId: TORCH_CHARM_ID, cells: 3 },
      { seq: 3, type: 'trial_boss_kill', trialId: 'trial-legacy', bossId: b1, killId: 'lk1' },
      { seq: 4, type: 'trial_boss_kill', trialId: 'trial-legacy', bossId: b2, killId: 'lk2' },
      { seq: 5, type: 'trial_boss_kill', trialId: 'trial-legacy', bossId: b3, killId: 'lk3' },
      { seq: 6, type: 'trial_completed', trialId: 'trial-legacy', rewardId: getTorchRewardId('trial-legacy') },
      { seq: 7, type: 'torch_reward_denied', trialId: 'trial-legacy', rewardId: getTorchRewardId('trial-legacy'), charmId: TORCH_CHARM_ID, reason: 'already_owns_unique' },
    ],
  };
  check('verified legacy still invalid before migration',
    normalizeCharmBagState(verifiedLegacy) === null);
  const mig = migrateLegacyTorchGrant(clone(verifiedLegacy));
  check('verified legacy migration ok', mig.ok && mig.migrated
    && normalizeCharmBagState(mig.state) !== null
    && mig.state.trials['trial-legacy'].torchOutcome === 'granted'
    && mig.state.ledger.some((e) => e.type === 'torch_reward'
      && e.rewardId === getTorchRewardId('trial-legacy'))
    && !mig.state.ledger.some((e) => e.type === 'charm_acquired'
      && e.charmId === TORCH_CHARM_ID));
  check('migration preserves torch stats/placed/silver',
    eq(mig.state.owned.find((c) => c.charmId === TORCH_CHARM_ID), legacyTorch)
    && eq(mig.state.placedInstanceIds, ['torch-legacy'])
    && mig.state.silver === 7.25
    && sumCharmBagBonuses(mig.state).charmAllSkills === 3);
  // 마이그레이션 후 완료 kill 재전송해도 횃불 중복 없음, 재마이그레이션 무변경
  const replay = recordUberTrialBossKill(mig.state,
    { trialId: 'trial-legacy', bossId: b3, killId: 'lk3' }, () => 0.999);
  check('migrated replay idempotent', replay.ok && replay.duplicate
    && replay.state.owned.filter((c) => c.charmId === TORCH_CHARM_ID).length === 1);
  const migAgain = migrateLegacyTorchGrant(mig.state);
  check('migration idempotent on valid state', migAgain.ok && !migAgain.migrated
    && eq(migAgain.state, mig.state));
  check('migration garbage rejected', !migrateLegacyTorchGrant(null).ok
    && migrateLegacyTorchGrant(null).reason === 'invalid_state'
    && !migrateLegacyTorchGrant({ version: 9 }).ok);
}

console.log(`charm_bag_torches: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
