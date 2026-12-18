// 세트/유니크 모듈 테스트 — node medieval-guild/qa/rpg_set_uniques_test.js
import assert from 'node:assert/strict';
import {
  SET_UNIQUES_SOURCE, SU_STAT_CAPS, SU_STAT_KEYS, SU_SLOTS, SU_SETS, SU_SET_PIECES, SU_UNIQUES,
  getSuSet, getSuSetPiece, getSuUnique, isSuSlot,
  normalizeEquipped, countSuSetPieces, computeSuSetBonuses,
  computeSuUniqueEffects, computeSuBonuses, mergeSuTaggedBonuses,
  applySuBonuses, mergeSuBonusesIntoStats, applySuCaps, totalSuValueSilver,
  validateSuCatalog,
} from '../src/rpg/set_uniques.js';

let checks = 0;
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const ok = (v, msg) => { assert.ok(v, msg); checks++; };
const deepFreeze = (o) => {
  if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
  return o;
};

// 카탈로그 규모: 세트 6+, 각 2~4부위, 유니크 15+, 부위 7종
ok(SU_SETS.length >= 6, `세트 6+ (실제 ${SU_SETS.length})`);
ok(SU_UNIQUES.length >= 15, `유니크 15+ (실제 ${SU_UNIQUES.length})`);
eq(SU_SLOTS.length, 7, '부위 7종');
for (const s of SU_SETS) {
  ok(s.pieces.length >= 2 && s.pieces.length <= 4, `${s.id} 2~4부위`);
  eq(new Set(s.pieces.map((p) => p.slot)).size, s.pieces.length, `${s.id} 부위 중복 없음`);
  for (let t = 2; t <= s.pieces.length; t++) ok(s.tiers[t], `${s.id} ${t}단계 보너스 존재`);
  ok(s.aura && s.aura.unlockTier <= s.pieces.length, `${s.id} 오라 해금 단계 정상`);
}
for (const slot of SU_SLOTS) {
  ok(SU_UNIQUES.some((u) => u.slot === slot.id), `유니크 부위 ${slot.id} 존재`);
}
const allIds = [...SU_SETS.map((s) => s.id), ...SU_SET_PIECES.map((p) => p.id),
  ...SU_UNIQUES.map((u) => u.id)];
eq(new Set(allIds).size, allIds.length, 'id 전역 유일');
eq(validateSuCatalog().ok, true, `카탈로그 무결성 ${validateSuCatalog().errors}`);
eq(getSuSet('nope'), null, '없는 세트 null');
eq(getSuUnique('nope'), null, '없는 유니크 null');
eq(getSuSetPiece('nope'), null, '없는 세트 부위 null');
ok(isSuSlot('weapon') && !isSuSlot('shield'), '부위 판정');

// 캡 기준: 기존 합산 캡과 동일 (쿨감 0.40 / 흡혈 0.25 / 치명타 0.75)
eq(SU_STAT_CAPS, { crit: 0.75, cooldownReduction: 0.40, lifesteal: 0.25 }, '캡 기준 일치');
eq(applySuCaps({ cooldownReduction: 0.9, lifesteal: 0.9, crit: 2, atk: 10 }),
  { cooldownReduction: 0.40, lifesteal: 0.25, crit: 0.75, atk: 10 }, '캡 적용');
eq(applySuCaps({ atk: -5, def: NaN, hp: Infinity, mp: 'x', luck: 3 }),
  { luck: 3 }, '음수/NaN/무한/문자 스탯 제거');
eq(applySuCaps(null), {}, 'null 스탯 무예외');
eq(applySuCaps(JSON.parse('{"__proto__":{"atk":999},"atk":5}')), { atk: 5 },
  '오염 키 무시·프로토타입 무오염');
eq({}.atk, undefined, 'Object.prototype 무오염');

// 2/3/4 단계 경계: 4부위 세트 su_ashen_oath
const oath = getSuSet('su_ashen_oath').pieces.map((p) => p.id);
eq(countSuSetPieces(oath.slice(0, 1)), { su_ashen_oath: 1 }, '1부위 카운트');
eq(computeSuSetBonuses(oath.slice(0, 1)).sets.su_ashen_oath.activeTiers, [], '1부위 보너스 없음');
eq(computeSuSetBonuses(oath.slice(0, 1)).stats, {}, '1부위 스탯 없음');
eq(computeSuSetBonuses(oath.slice(0, 2)).sets.su_ashen_oath.activeTiers, [2], '2부위 경계');
eq(computeSuSetBonuses(oath.slice(0, 3)).sets.su_ashen_oath.activeTiers, [2, 3], '3부위 경계');
const full = computeSuSetBonuses(oath);
eq(full.sets.su_ashen_oath.activeTiers, [2, 3, 4], '4부위 경계');
eq(full.sets.su_ashen_oath.count, 4, '4부위 카운트');
eq(full.stats.def, 8 + 6 + 10 + 4, '단계 누적 + 오라 방어');
eq(full.stats.hp, 40 + 35 + 60, '단계 누적 체력');
eq(full.stats.cooldownReduction, 0.05, '4단계 쿨감');
eq(full.auras.length, 1, '4부위 오라 1개');
eq(full.auras[0].id, 'aura_ashen_guard', '오라 id');
eq(computeSuSetBonuses(oath.slice(0, 3)).auras.length, 0, '3부위 오라 미해금');
eq(full.source, SET_UNIQUES_SOURCE, '출처 태그');
ok(full.sourceKeys.every((k) => k.startsWith('set_uniques:')), 'sourceKey 전부 출처 태그');

// 2부위/3부위 세트: 총 부위까지만 단계, 오라 해금
const thorn = getSuSet('su_thorn_duelist').pieces.map((p) => p.id);
eq(computeSuSetBonuses(thorn).sets.su_thorn_duelist.activeTiers, [2], '2부위 세트 2단계만');
eq(computeSuSetBonuses(thorn).auras.length, 1, '2부위 세트 오라 해금');
const tide = getSuSet('su_tide_oracle').pieces.map((p) => p.id);
eq(computeSuSetBonuses(tide).sets.su_tide_oracle.activeTiers, [2, 3], '3부위 세트 2·3단계');
eq(computeSuSetBonuses(tide).auras.length, 1, '3부위 세트 오라 해금');
eq(computeSuSetBonuses(tide.slice(0, 2)).auras.length, 0, '3부위 세트 2부위 오라 없음');

// 중복 부위/중복 id 무증가
eq(countSuSetPieces([oath[0], oath[0], oath[0]]), { su_ashen_oath: 1 }, '같은 부위 중복 무증가');
eq(countSuSetPieces([{ id: oath[0] }, { id: oath[0], slot: 'helm' }]),
  { su_ashen_oath: 1 }, '같은 id 복사본 무증가');
// 다른 세트라도 같은 부위면 부위당 1개만 (먼저 온 장비가 차지)
const reaverHelmSlot = getSuSet('su_salt_reaver').pieces; // weapon/gloves/ring/amulet
eq(countSuSetPieces([oath[2], reaverHelmSlot[1].id]),
  { su_ashen_oath: 1 }, '같은 부위 다른 세트 무증가');
eq(normalizeEquipped([oath[2], reaverHelmSlot[1].id]).rejected[0].reason,
  'duplicate_slot', '중복 부위 거부 사유');
// 유니크와 세트 부위가 같은 부위면 하나만
eq(computeSuBonuses([oath[0], 'uq_gravekeeper_helm']).uniques.length, 0,
  '같은 부위 유니크 무증가');
eq(computeSuBonuses(['uq_gravekeeper_helm', oath[0]]).sets.su_ashen_oath, undefined,
  '유니크가 부위 차지 시 세트 무증가');

// 장비 맵 입력 / 객체 입력 / 빈 부위
eq(countSuSetPieces({ helm: oath[0], armor: oath[1], gloves: null, boots: undefined }),
  { su_ashen_oath: 2 }, '장비 맵 입력');
eq(countSuSetPieces([{ pieceId: oath[0] }, { templateId: oath[1], setId: 'su_ashen_oath' }]),
  { su_ashen_oath: 2 }, '객체 입력 별칭');
eq(normalizeEquipped([{ id: oath[0], slot: 'armor' }]).rejected[0].reason,
  'slot_mismatch', '부위 불일치 거부');
eq(normalizeEquipped([{ id: oath[0], setId: 'su_salt_reaver' }]).rejected[0].reason,
  'set_mismatch', '세트 불일치 거부');
eq(normalizeEquipped(['no_such_item']).rejected[0].reason, 'unknown_id', '미보유/없는 id 거부');
eq(normalizeEquipped([null, undefined, 42, '']).items.length, 0, '이상 항목 무예외 제외');

// 다른 모듈 출처 장비는 세지 않음 (items_legendary/codex_synergies 이중 가산 방지)
eq(countSuSetPieces([
  { id: oath[0], source: 'items_legendary' },
  { id: oath[1], source: 'codex_synergies' },
]), {}, '외부 출처 장비 제외');
eq(normalizeEquipped([{ id: oath[0], source: 'items_legendary' }]).rejected[0].reason,
  'foreign_source', '외부 출처 거부 사유');
eq(countSuSetPieces([{ id: oath[0], source: 'set_uniques' }, oath[1]]),
  { su_ashen_oath: 2 }, '자기 출처는 인정');

// 유니크 효과: 고정 스탯 + 특수 효과 + 오라, 중복 무증가
const uq = computeSuUniqueEffects(['uq_saltfang', 'uq_saltfang', 'uq_emberbrand']);
eq(uq.uniques.length, 1, '같은 유니크/같은 부위 중복 무증가');
eq(uq.stats.atk, 22, '유니크 고정 스탯');
eq(uq.uniques[0].effect.kind, 'bleed_on_crit', '유니크 특수 효과');
const uqAura = computeSuUniqueEffects(['uq_windwalker_boots', 'uq_heart_of_salt']);
eq(uqAura.auras.length, 2, '오라형 유니크 오라 2개');
eq(uqAura.stats.speed, 6 + 1, '유니크 오라 스탯 합산');
eq(uqAura.stats.hp, 90 + 20, '유니크 오라 체력 합산');

// 통합 보너스: 장비 스탯 분리 / includeItemStats
const combo = computeSuBonuses([...oath, 'uq_saltfang']);
eq(combo.stats.atk, 22, '기본은 유니크 고정 스탯만, 세트 부위 스탯 미포함');
eq(combo.uniques.length, 1, '통합 유니크 포함');
const comboItems = computeSuBonuses([...oath, 'uq_saltfang'], { includeItemStats: true });
eq(comboItems.stats.atk, 22 + 4, 'includeItemStats 시 세트 부위 스탯 합산·유니크 이중 없음');
ok(comboItems.sourceKeys.some((k) => k.includes(':item:uq_saltfang')), '장비 스탯도 출처 태그');

// 쿨감/흡혈 캡: 세트+유니크를 최대로 쌓아도 캡 이하
const maxed = computeSuBonuses(
  [...tide, 'uq_void_pendant', 'uq_leech_gloves', 'uq_blood_ring'],
  { includeItemStats: true });
ok(maxed.rawStats.cooldownReduction > SU_STAT_CAPS.cooldownReduction
  || maxed.stats.cooldownReduction <= SU_STAT_CAPS.cooldownReduction, '쿨감 원본 확인');
ok(maxed.stats.cooldownReduction <= 0.40, `쿨감 캡 이하 (${maxed.stats.cooldownReduction})`);
ok(maxed.stats.lifesteal <= 0.25, `흡혈 캡 이하 (${maxed.stats.lifesteal})`);
const cappedApply = applySuBonuses(
  { cooldownReduction: 0.38, lifesteal: 0.24 }, computeSuBonuses(tide));
eq(cappedApply.stats.cooldownReduction, 0.40, '외부 스탯 적용 시에도 쿨감 캡');
eq(cappedApply.stats.lifesteal, 0.24, '흡혈 캡 이하 유지');

// 이중 가산 방지: 같은 보너스 재적용/재병합 무증가
const bonus = computeSuBonuses([...oath, 'uq_saltfang']);
const once = applySuBonuses({ atk: 10 }, bonus);
eq(once.applied, true, '첫 적용');
const twice = applySuBonuses(once.stats, bonus, once.appliedSourceKeys);
eq(twice.applied, false, '같은 출처 재적용 차단');
eq(twice.stats, once.stats, '재적용 스탯 무증가');
eq(twice.skippedSourceKeys, bonus.sourceKeys, '건너뛴 출처 보고');
const merged = mergeSuTaggedBonuses([bonus, bonus, bonus]);
eq(merged.stats, bonus.stats, '같은 보너스 병합 1회만');
eq(merged.appliedSourceKeys, bonus.sourceKeys, '병합 적용 출처 1회분');
const mergedTwo = mergeSuTaggedBonuses([computeSuSetBonuses(oath), computeSuUniqueEffects(['uq_saltfang'])]);
ok(mergedTwo.stats.def === bonus.stats.def && mergedTwo.stats.atk === 22,
  '서로 다른 출처는 정상 합산');
eq(mergeSuTaggedBonuses([{ sourceKey: 'set_uniques:set:x:tier2', stats: { atk: 5 } },
  { sourceKey: 'set_uniques:set:x:tier2', stats: { atk: 5 } }]).stats.atk, 5,
  '단일 sourceKey 항목도 중복 차단');
eq(mergeSuTaggedBonuses([null, 42, {}, { stats: { atk: 9 } }]).stats, {},
  '출처 없는 보너스는 병합 제외');
eq(applySuBonuses({ atk: 3 }, null).stats, { atk: 3 }, 'null 보너스 무예외');
eq(applySuBonuses({ atk: 3 }, { stats: { atk: 9 } }).applied, false,
  '출처 없는 보너스 적용 거부');

// 소수 은화 보존
eq(totalSuValueSilver(['uq_signet_of_debt']), 2200.5, '소수 은화 보존');
eq(totalSuValueSilver([oath[0], oath[0]]), 820.5, '중복 부위 가치 무증가');
eq(totalSuValueSilver([oath[0], oath[1]]), 820.5 + 1640.25, '은화 합산 소수 유지');
eq(totalSuValueSilver([]), 0, '빈 장비 가치 0');
eq(totalSuValueSilver(null), 0, 'null 가치 0');

// 입력 무변경 (deep freeze 입력에도 예외 없이 동작, 원본 불변)
const frozenInput = deepFreeze([{ id: oath[0], slot: 'helm' }, { id: oath[1] }, 'uq_saltfang']);
const snapshot = JSON.stringify(frozenInput);
computeSuBonuses(frozenInput, { includeItemStats: true });
normalizeEquipped(frozenInput);
eq(JSON.stringify(frozenInput), snapshot, '입력 무변경');
const frozenMap = deepFreeze({ helm: { id: oath[0] }, armor: oath[1] });
eq(countSuSetPieces(frozenMap), { su_ashen_oath: 2 }, 'freeze 맵 입력 동작');
const frozenBase = deepFreeze({ atk: 10, cooldownReduction: 0.1 });
applySuBonuses(frozenBase, bonus);
eq(frozenBase, { atk: 10, cooldownReduction: 0.1 }, '기본 스탯 무변경');

// 오염 입력 무예외 거부
const polluted = JSON.parse('{"__proto__":{"polluted":1},"constructor":{"x":1},"helm":"'
  + oath[0] + '"}');
eq(countSuSetPieces(polluted), { su_ashen_oath: 1 }, '오염 맵에서 정상 부위만 인정');
eq({}.polluted, undefined, '프로토타입 오염 없음');
for (const bad of [null, undefined, 42, 'x', true, NaN]) {
  eq(computeSuBonuses(bad).stats, {}, `이상 입력 ${String(bad)} 무예외`);
  eq(countSuSetPieces(bad), {}, `이상 입력 ${String(bad)} 카운트 무예외`);
}
const evilGetter = {};
Object.defineProperty(evilGetter, 'id', { get() { throw new Error('boom'); } });
eq(normalizeEquipped([evilGetter]).items.length, 0, '던지는 getter 무예외 거부');
eq(computeSuBonuses([evilGetter, oath[0], oath[1]]).sets.su_ashen_oath.count, 2,
  '악성 항목이 있어도 정상 항목 처리');

// 결정성: 같은 입력 같은 출력
eq(computeSuBonuses([...oath, 'uq_saltfang']), computeSuBonuses([...oath, 'uq_saltfang']),
  '순수 함수 결정성');

// 닷 반례 (1): A(+5) 합산 후 [A,B] 합계(+12) — B(+7)만 부분 적용돼야 한다
const keyA = 'set_uniques:test:a';
const keyB = 'set_uniques:test:b';
const bonusA = { source: SET_UNIQUES_SOURCE, sourceKey: keyA, stats: { atk: 5 } };
const bundleAB = {
  source: SET_UNIQUES_SOURCE, sourceKeys: [keyA, keyB],
  stats: { atk: 12 }, rawStats: { atk: 12 },
  entries: [
    { sourceKey: keyA, stats: { atk: 5 }, rawStats: { atk: 5 } },
    { sourceKey: keyB, stats: { atk: 7 }, rawStats: { atk: 7 } },
  ],
};
const partialMerged = mergeSuTaggedBonuses([bonusA, bundleAB]);
eq(partialMerged.stats.atk, 12, '부분 중복 병합: A 중복 제외 + B 적용 = 12');
eq(partialMerged.appliedSourceKeys, [keyA, keyB], '부분 중복 병합 적용 출처');
eq(partialMerged.skippedSourceKeys, [keyA], '부분 중복 병합 건너뛴 출처는 A만');
eq(partialMerged.errors, [], '부분 중복 병합 오류 없음');
eq(partialMerged.ok, true, '부분 중복 병합 ok');
eq(mergeSuTaggedBonuses([bundleAB, bonusA]).stats.atk, 12,
  '역순 병합도 이중 가산 없음');
const partialFirst = applySuBonuses({ atk: 20 }, bonusA);
eq(partialFirst.stats.atk, 25, 'A 먼저 적용 20+5');
const partialSecond = applySuBonuses(
  partialFirst.stats, bundleAB, partialFirst.appliedSourceKeys);
eq(partialSecond.stats.atk, 32, '부분 중복 적용: B만 더해 20+5+7');
eq(partialSecond.applied, true, '부분 중복이어도 B 적용됨');
eq(partialSecond.skippedSourceKeys, [keyA], '부분 중복 적용 건너뛴 출처는 A만');
eq(partialSecond.appliedSourceKeys, [keyA, keyB], '부분 중복 적용 후 출처 누적');

// 실제 compute 결과 부분 중복: 세트만 먼저, 그다음 세트+유니크 묶음
eq(bonus.entries.map((e) => e.sourceKey), bonus.sourceKeys,
  'compute 결과 entries가 sourceKeys 전부를 덮음');
const setOnly = computeSuSetBonuses(oath);
const partialReal = mergeSuTaggedBonuses([setOnly, bonus]);
eq(partialReal.stats, bonus.stats, '세트 선합산 후 묶음 병합 = 묶음 단독 합산');
eq(partialReal.skippedSourceKeys, setOnly.sourceKeys, '세트 출처만 건너뜀');
eq(partialReal.appliedSourceKeys, bonus.sourceKeys, '유니크 출처까지 적용 누적');
const partialItems = mergeSuTaggedBonuses([combo, comboItems]);
eq(partialItems.stats, comboItems.stats,
  '기본 묶음 선합산 후 includeItemStats 묶음 = 장비 스탯만 추가 적용');
eq(partialItems.errors, [], 'includeItemStats 부분 중복 오류 없음');

// entries 없는 부분 중복 묶음은 조용히 버리지 않고 명시 오류
const opaqueAB = {
  source: SET_UNIQUES_SOURCE, sourceKeys: [keyA, keyB], stats: { atk: 12 },
};
const opaqueMerged = mergeSuTaggedBonuses([bonusA, opaqueAB]);
eq(opaqueMerged.stats.atk, 5, '쪼갤 수 없는 묶음은 임의 적용하지 않음');
eq(opaqueMerged.ok, false, '쪼갤 수 없는 부분 중복 ok=false');
ok(opaqueMerged.errors.some((e) => e.startsWith('partial_overlap_undecomposable:')),
  '쪼갤 수 없는 부분 중복 명시 오류');
const opaqueApplied = applySuBonuses(
  partialFirst.stats, opaqueAB, partialFirst.appliedSourceKeys);
eq(opaqueApplied.stats.atk, 25, '쪼갤 수 없는 묶음 적용 시 스탯 무변경');
eq(opaqueApplied.applied, false, '쪼갤 수 없는 묶음 applied=false');
ok(opaqueApplied.errors.length === 1 && opaqueApplied.ok === false,
  '쪼갤 수 없는 묶음 적용 명시 오류');

// 닷 지적 (2): applySuBonuses는 적용 대상 필드만 반환 (계약 명시)
const bodyStats = { maxHp: 300, maxMp: 60, atk: 20, level: 7 };
const targetOnly = applySuBonuses(bodyStats, bonus);
eq(targetOnly.targetStatKeys, SU_STAT_KEYS, '적용 대상 필드 계약 명시');
ok(!('maxHp' in targetOnly.stats) && !('maxMp' in targetOnly.stats),
  'apply 결과에 비대상 필드 없음 — 본체 전체로 치환 금지');
eq(targetOnly.stats.atk, 42, '대상 필드는 정상 합산 20+22');

// 병합 헬퍼: 기존 스탯(maxHp/maxMp 등) 보존 통합 테스트
const whole = mergeSuBonusesIntoStats(bodyStats, bonus);
eq(whole.stats.maxHp, 300, '병합 헬퍼 maxHp 보존');
eq(whole.stats.maxMp, 60, '병합 헬퍼 maxMp 보존');
eq(whole.stats.level, 7, '병합 헬퍼 비대상 필드 보존');
eq(whole.stats.atk, 42, '병합 헬퍼 대상 필드 합산 20+22');
eq(bodyStats, { maxHp: 300, maxMp: 60, atk: 20, level: 7 }, '병합 헬퍼 입력 무변경');
const wholeTwice = mergeSuBonusesIntoStats(
  whole.stats, bonus, whole.appliedSourceKeys);
eq(wholeTwice.stats, whole.stats, '병합 헬퍼 재적용 무증가·보존 유지');
eq(wholeTwice.applied, false, '병합 헬퍼 재적용 차단');
const wholePartial1 = mergeSuBonusesIntoStats(bodyStats, bonusA);
const wholePartial2 = mergeSuBonusesIntoStats(
  wholePartial1.stats, bundleAB, wholePartial1.appliedSourceKeys);
eq(wholePartial2.stats.atk, 32, '병합 헬퍼 부분 중복 B만 적용 20+5+7');
eq(wholePartial2.stats.maxHp, 300, '병합 헬퍼 부분 중복에도 maxHp 보존');
eq(wholePartial2.stats.maxMp, 60, '병합 헬퍼 부분 중복에도 maxMp 보존');
const frozenBody = deepFreeze({ maxHp: 300, maxMp: 60, atk: 20 });
eq(mergeSuBonusesIntoStats(frozenBody, bonus).stats.maxHp, 300,
  'freeze 본체 스탯 병합 동작·보존');
const pollutedBody = JSON.parse(
  '{"__proto__":{"polluted":1},"maxHp":300,"maxMp":60,"atk":20}');
const pollutedWhole = mergeSuBonusesIntoStats(pollutedBody, bonus);
eq(pollutedWhole.stats.maxHp, 300, '오염 본체에서도 maxHp 보존');
eq({}.polluted, undefined, '병합 헬퍼 프로토타입 오염 없음');

console.log(`rpg_set_uniques_test: ${checks} checks passed`);
