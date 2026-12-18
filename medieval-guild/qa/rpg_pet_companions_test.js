// 펫 동행 모듈 단위 테스트 — node medieval-guild/qa/rpg_pet_companions_test.js
import {
  PETS, MAX_STARS, getPet, createPetState, normalizePetState, validatePetState,
  canRecruit, recruitPet, rollRecruitAttempt, evolveCost, evolvePet,
  equipPet, unequipPet, activePet, petPassive, lootRadius, autoLoot, ownedPets,
  protectedDropReason, isProtectedDrop, dropDistance,
} from '../src/rpg/pet_companions.js';

let pass = 0, fail = 0;
const results = [];
function check(name, cond) {
  results.push({ name, ok: !!cond });
  if (cond) pass++; else fail++;
}
const seqRng = (values) => { let i = 0; return () => values[i++ % values.length]; };
const seqRngObj = (values) => { let i = 0; return { next: () => values[i++ % values.length] }; };

// ── 카탈로그 ──────────────────────────────────────────────────────
check('펫 6종', PETS.length === 6);
check('펫 id 중복 없음', new Set(PETS.map((p) => p.id)).size === 6);
check('전 펫 반경·패시브·비용 양수', PETS.every((p) => p.lootRadius > 0
  && p.passivePerStar > 0 && p.recruitCost > 0 && p.evolveCost.length === MAX_STARS - 1));
check('getPet 미지 id는 null', getPet('pet_nope') === null && getPet() === null);

// ── 영입 ──────────────────────────────────────────────────────────
const s0 = createPetState();
const r1 = recruitPet(s0, 'pet_ash_fox', { level: 1, trust: 0, silver: 100 });
check('영입 성공 1성·비용 반환', r1.ok && r1.cost === 60 && r1.state.pets.pet_ash_fox.stars === 1);
check('영입은 입력 상태 무변경', Object.keys(s0.pets).length === 0);
check('영입해도 자동 장착 아님', r1.state.activePetId === null);

// 반례: 미해금 (레벨·신뢰 부족)
check('미해금 영입 차단(레벨)', recruitPet(s0, 'pet_abyss_jelly', { level: 3, trust: 99 }).reason === 'not_unlocked');
check('미해금 영입 차단(신뢰)', recruitPet(s0, 'pet_abyss_jelly', { level: 99, trust: 0 }).reason === 'not_unlocked');
check('해금 목록 방식 영입', recruitPet(s0, 'pet_abyss_jelly', { unlockedPetIds: ['pet_abyss_jelly'] }).ok);
check('해금 목록에 없으면 차단', recruitPet(s0, 'pet_ash_fox', { unlockedPetIds: [] }).reason === 'not_unlocked');
// 반례: 중복 영입
check('중복 영입 차단', recruitPet(r1.state, 'pet_ash_fox', { level: 9, trust: 9 }).reason === 'already_owned');
// 반례: 미지 펫
check('미지 펫 영입 차단', recruitPet(s0, 'pet_nope', { level: 99, trust: 99 }).reason === 'unknown_pet'
  && canRecruit(s0, 'pet_nope', {}).ok === false);
check('은화 부족 영입 차단', recruitPet(s0, 'pet_ash_fox', { level: 1, silver: 10 }).reason === 'insufficient_silver');
check('실패 시 상태 무변경', JSON.stringify(recruitPet(s0, 'pet_nope', {}).state) === JSON.stringify(normalizePetState(s0)));

// 영입 굴림: RNG 양쪽 형식, 같은 수열 = 같은 결과
const rollsFn = [0.1, 0.9, 0.5].map((v) => rollRecruitAttempt(seqRng([v]), 'pet_grave_owl').success);
const rollsObj = [0.1, 0.9, 0.5].map((v) => rollRecruitAttempt(seqRngObj([v]), 'pet_grave_owl').success);
check('영입 굴림 RNG 양쪽 동일', JSON.stringify(rollsFn) === JSON.stringify(rollsObj)
  && rollsFn[0] === true && rollsFn[1] === false);
check('영입 굴림 잘못된 rng 실패', rollRecruitAttempt(null, 'pet_ash_fox').reason === 'invalid_rng'
  && rollRecruitAttempt(() => NaN, 'pet_ash_fox').ok === false);
check('영입 굴림 미지 펫 차단', rollRecruitAttempt(seqRng([0]), 'pet_nope').reason === 'unknown_pet');

// ── 진화 1~3성 ────────────────────────────────────────────────────
const e2 = evolvePet(r1.state, 'pet_ash_fox', { silver: 500 });
check('진화 1→2성 비용', e2.ok && e2.stars === 2 && e2.cost === 80);
const e3 = evolvePet(e2.state, 'pet_ash_fox', { silver: 500 });
check('진화 2→3성 비용', e3.ok && e3.stars === 3 && e3.cost === 160);
// 반례: 성수 초과
check('3성 초과 진화 차단', evolvePet(e3.state, 'pet_ash_fox', { silver: 9999 }).reason === 'max_stars');
check('evolveCost 3성은 null', evolveCost('pet_ash_fox', 3) === null && evolveCost('pet_nope', 1) === null);
check('미보유 진화 차단', evolvePet(s0, 'pet_ash_fox', {}).reason === 'not_owned');
check('미지 펫 진화 차단', evolvePet(s0, 'pet_nope', {}).reason === 'unknown_pet');
check('은화 부족 진화 차단·무변경', (() => {
  const r = evolvePet(r1.state, 'pet_ash_fox', { silver: 1 });
  return r.reason === 'insufficient_silver' && r.state.pets.pet_ash_fox.stars === 1;
})());
// 위조 성수(99성)는 3으로 잘리고 패시브가 부풀지 않는다
const forged = { pets: { pet_ash_fox: { stars: 99 } }, activePetId: 'pet_ash_fox', lootedDropIds: [] };
check('위조 99성 정규화 3성', normalizePetState(forged).pets.pet_ash_fox.stars === 3
  && validatePetState(forged).includes('invalid_stars:pet_ash_fox'));
check('위조 성수 패시브 상한', petPassive(forged).goldFind === 12);

// ── 장착: 동시 1마리 ──────────────────────────────────────────────
const twoOwned = recruitPet(r1.state, 'pet_salt_crab', { level: 2, silver: 100 }).state;
const eq1 = equipPet(twoOwned, 'pet_ash_fox');
check('장착 성공', eq1.ok && eq1.state.activePetId === 'pet_ash_fox'
  && activePet(eq1.state).pet.id === 'pet_ash_fox');
const eq2 = equipPet(eq1.state, 'pet_salt_crab');
check('다른 펫 장착은 교체(동시 아님)', eq2.ok && eq2.state.activePetId === 'pet_salt_crab');
// 반례: 2마리 동시 장착 시도
check('2마리 동시 장착 차단', equipPet(twoOwned, ['pet_ash_fox', 'pet_salt_crab']).reason === 'only_one_pet');
check('빈 배열 장착 차단', equipPet(twoOwned, []).reason === 'only_one_pet');
check('미보유 장착 차단', equipPet(s0, 'pet_ash_fox').reason === 'not_owned');
check('미지 펫 장착 차단', equipPet(twoOwned, 'pet_nope').reason === 'unknown_pet');
// 위조 상태: activePetIds 2마리 → 첫 보유 펫만, 검증에서 사유 표시
const forgedTwo = { pets: { pet_ash_fox: { stars: 1 }, pet_salt_crab: { stars: 1 } },
  activePetIds: ['pet_ash_fox', 'pet_salt_crab'], lootedDropIds: [] };
check('위조 2마리 장착 정규화 1마리', normalizePetState(forgedTwo).activePetId === 'pet_ash_fox'
  && validatePetState(forgedTwo).includes('multiple_active_pets'));
check('미보유 펫 장착 위조 무효', normalizePetState(
  { pets: {}, activePetId: 'pet_ash_fox', lootedDropIds: [] }).activePetId === null);
check('해제 후 장착 없음', unequipPet(eq1.state).state.activePetId === null && activePet(s0) === null);
check('ownedPets 목록', ownedPets(twoOwned).length === 2);

// ── 패시브 · 반경 ─────────────────────────────────────────────────
check('미장착 패시브 0·반경 0', petPassive(twoOwned).goldFind === 0 && lootRadius(twoOwned) === 0);
check('1성 패시브·반경', petPassive(eq1.state).goldFind === 4 && lootRadius(eq1.state) === 3);
const eq3 = equipPet(e3.state, 'pet_ash_fox').state;
check('3성 패시브·반경 확장', petPassive(eq3).goldFind === 12 && lootRadius(eq3) === 5);
check('보유만 한 펫 패시브 미적용', petPassive(eq2.state).goldFind === 0
  && petPassive(eq2.state).maxHp === 12);

// ── 자동루팅 ──────────────────────────────────────────────────────
// eq1: 잿빛 여우 1성, 반경 3. 플레이어 (0,0)
const drops = [
  { dropId: 'd1', x: 1, y: 1, silver: 10 },              // 반경 안 → 수령
  { dropId: 'd2', x: 10, y: 0, silver: 10 },             // 반경 밖
  { dropId: 'd3', x: 1, y: 0, protected: true },         // 보호 전리품
  { dropId: 'd4', x: 0, y: 2, ownerId: 'other' },        // 타인 소유
  { dropId: 'd5', x: 0, y: 1, ownerId: 'me' },           // 본인 소유 → 수령
  { x: 0, y: 0, silver: 99 },                            // dropId 없음
];
const loot1 = autoLoot(eq1.state, drops, { x: 0, y: 0, playerId: 'me' });
check('자동루팅 반경 내 수령', loot1.collected.map((d) => d.dropId).join() === 'd1,d5');
check('반경 밖 제외', loot1.skipped.some((s) => s.dropId === 'd2' && s.reason === 'out_of_range'));
check('보호 전리품 제외', loot1.skipped.some((s) => s.dropId === 'd3' && s.reason === 'protected'));
check('타인 소유 제외', loot1.skipped.some((s) => s.dropId === 'd4' && s.reason === 'protected'));
check('dropId 없는 드롭 제외', loot1.skipped.some((s) => s.reason === 'missing_drop_id'));
check('수령 ID 기록', loot1.state.lootedDropIds.join() === 'd1,d5');
check('자동루팅 입력 상태 무변경', eq1.state.lootedDropIds.length === 0);

// 닷 반례: 처리 ID 재사용 — 같은 드롭 재제출 시 중복 수령 차단
const loot2 = autoLoot(loot1.state, [{ dropId: 'd1', x: 0, y: 0, silver: 10 }], { x: 0, y: 0, playerId: 'me' });
check('같은 드롭 재제출 중복 수령 차단', loot2.collected.length === 0
  && loot2.skipped[0].reason === 'already_looted');
// 닷 반례: 한 호출 안 같은 dropId 두 번 → 첫 번째만
const lootDup = autoLoot(eq1.state, [
  { dropId: 'dx', x: 0, y: 0 }, { dropId: 'dx', x: 0, y: 0 },
], { x: 0, y: 0 });
check('호출 내 중복 dropId 1회만 수령', lootDup.collected.length === 1
  && lootDup.skipped[0].reason === 'already_looted');
// 보호가 풀리면 수령 가능, 단 수령 후에는 보호 해제 재제출도 차단
const loot3 = autoLoot(loot1.state, [{ dropId: 'd3', x: 1, y: 0, protected: false }], { x: 0, y: 0 });
check('보호 해제 후 수령 가능', loot3.collected.length === 1);
const loot4 = autoLoot(loot3.state, [{ dropId: 'd3', x: 1, y: 0, protected: false }], { x: 0, y: 0 });
check('수령 후 재제출 차단', loot4.collected.length === 0);
// 미장착이면 반경 0이라 아무것도 못 줍는다
const lootNone = autoLoot(twoOwned, [{ dropId: 'd9', x: 0, y: 0 }], { x: 0, y: 0 });
check('미장착 자동루팅 없음', lootNone.collected.length === 0
  && lootNone.skipped[0].reason === 'no_active_pet');
// distance 직접 지정·경계값(반경과 같으면 수령)
check('distance 경계값 수령', autoLoot(eq1.state,
  [{ dropId: 'db', distance: 3 }], {}).collected.length === 1
  && autoLoot(eq1.state, [{ dropId: 'db', distance: 3.1 }], {}).collected.length === 0);
// 3성 반경 확장으로 더 먼 드롭 수령
check('3성 확장 반경 수령', autoLoot(eq3, [{ dropId: 'df', x: 5, y: 0 }], { x: 0, y: 0 }).collected.length === 1
  && autoLoot(eq1.state, [{ dropId: 'df', x: 5, y: 0 }], { x: 0, y: 0 }).collected.length === 0);
check('드롭 목록 비배열 안전', autoLoot(eq1.state, null, {}).collected.length === 0);
check('정상 상태 검증 통과', validatePetState(loot1.state).length === 0);
check('중복 looted ID 검증 표시', validatePetState(
  { pets: {}, activePetId: null, lootedDropIds: ['a', 'a'] }).includes('duplicate_looted_drop_id'));

// ── 닷 보완: 좌표·거리 없는 드롭은 (0,0) 처리 금지 ────────────────
const noPos = autoLoot(eq1.state, [{ dropId: 'np1', silver: 10 }], { x: 0, y: 0 });
check('좌표 없는 드롭 미수거·미기록', noPos.collected.length === 0
  && noPos.skipped[0].reason === 'missing_position'
  && !noPos.state.lootedDropIds.includes('np1')
  && !noPos.processedDropIds.includes('np1'));
check('좌표 생기면 나중에 수령 가능',
  autoLoot(noPos.state, [{ dropId: 'np1', x: 1, y: 0 }], { x: 0, y: 0 }).collected.length === 1);
for (const [name, drop, ctx] of [
  ['x만 있는 드롭', { dropId: 'np2', x: 0 }, { x: 0, y: 0 }],
  ['NaN 좌표', { dropId: 'np3', x: NaN, y: 0 }, { x: 0, y: 0 }],
  ['문자열 좌표', { dropId: 'np4', x: '0', y: '0' }, { x: 0, y: 0 }],
  ['플레이어 좌표 없음', { dropId: 'np5', x: 0, y: 0 }, {}],
  ['음수 distance', { dropId: 'np6', distance: -1 }, {}],
  ['NaN distance·좌표 없음', { dropId: 'np7', distance: NaN }, { x: 0, y: 0 }],
]) {
  const r = autoLoot(eq1.state, [drop], ctx);
  check(`${name} 미처리`, r.collected.length === 0
    && r.skipped[0].reason === 'missing_position' && r.state.lootedDropIds.length === 0);
}
check('dropDistance 확정 불가 null·실좌표 계산',
  dropDistance({ x: 3, y: 4 }, { x: 0, y: 0 }) === 5
  && dropDistance({}, { x: 0, y: 0 }) === null
  && dropDistance({ distance: 2 }, {}) === 2);
check('숫자 dropId 무효(#91 기준)',
  autoLoot(eq1.state, [{ dropId: 7, x: 0, y: 0 }], { x: 0, y: 0 }).skipped[0].reason === 'missing_drop_id');

// ── 닷 보완: #91 보호 판정 공유 ────────────────────────────────────
for (const [name, drop] of [
  ['잠금', { dropId: 'g1', x: 0, y: 0, locked: true }],
  ['전설 등급', { dropId: 'g2', x: 0, y: 0, grade: 'legendary' }],
  ['퀘스트', { dropId: 'g3', x: 0, y: 0, isQuest: true }],
  ['유물', { dropId: 'g4', x: 0, y: 0, grade: 'relic' }],
  ['세트', { dropId: 'g5', x: 0, y: 0, setId: 's1' }],
  ['보석 소켓', { dropId: 'g6', x: 0, y: 0, sockets: ['gem1'] }],
  ['미지 등급', { dropId: 'g7', x: 0, y: 0, grade: 'mythic?' }],
  ['장착 중', { dropId: 'g8', x: 0, y: 0, equipped: true }],
]) {
  const r = autoLoot(eq1.state, [drop], { x: 0, y: 0 });
  check(`보호(${name}) 펫 미수거·미기록`, r.collected.length === 0
    && r.skipped[0].reason === 'protected' && isProtectedDrop(drop, {}));
}
check('일반 등급·무등급 은화는 보호 아님',
  protectedDropReason({ grade: 'common' }, {}) === null
  && protectedDropReason({ silver: 10 }, {}) === null);

// ── 닷 보완: 수동·펫·자동분해 공용 processedDropIds 원장 ──────────
// 수동 줍기/분해가 먼저 소비한 ID는 펫이 다시 줍지 않는다.
const manualFirst = autoLoot(eq1.state, [{ dropId: 'm1', x: 0, y: 0 }],
  { x: 0, y: 0, processedDropIds: ['m1'] });
check('공용 원장 선소비 ID 펫 차단', manualFirst.collected.length === 0
  && manualFirst.skipped[0].reason === 'already_looted');
// 펫이 주운 ID는 반환 원장에 합쳐져 수동/분해 쪽 재소비를 막는다.
const petFirst = autoLoot(eq1.state, [{ dropId: 'm2', x: 0, y: 0 }],
  { x: 0, y: 0, processedDropIds: ['m1'] });
check('펫 수령 ID 공용 원장 합산', petFirst.collectedIds.join() === 'm2'
  && petFirst.processedDropIds.join() === 'm1,m2');
check('펫 수령 후 같은 원장으로 재제출 차단',
  autoLoot(petFirst.state, [{ dropId: 'm2', x: 0, y: 0 }],
    { x: 0, y: 0, processedDropIds: petFirst.processedDropIds }).collected.length === 0);


for (const r of results) if (!r.ok) console.log('FAIL:', r.name);
console.log(`pet_companions: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
