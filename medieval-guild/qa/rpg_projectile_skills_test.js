// medieval-guild/qa/rpg_projectile_skills_test.js
// Q 블록 projectile_skills 테스트. 실행: node medieval-guild/qa/rpg_projectile_skills_test.js
// 종료 코드 0 = 전부 통과. 수치는 테스트 가설 검증용이다.

import {
  SKILLS, SKILL_BY_ID, CLASS_IDS, STATUS_TYPES,
  getSkill, listSkills, normalizeVector, rotateAroundAxis,
  fanAnglesDeg, computeFanDirections,
  createState, validateState, exportState, importState,
  cooldownRemainingMs, addMana, castSkill, stepProjectiles, listLiveProjectiles,
} from '../src/rpg/projectile_skills.js';

let checks = 0;
let failures = 0;
function check(name, cond) {
  checks += 1;
  if (!cond) {
    failures += 1;
    console.error(`FAIL: ${name}`);
  }
}
function approx(a, b, eps = 1e-9) { return Math.abs(a - b) <= eps; }
function deepEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function freshState(mana = 1000) {
  const r = createState({ mana });
  if (!r.ok) throw new Error('createState failed in test setup');
  return r.state;
}
const ORIGIN = { x: 0, y: 1, z: 0 };
const EAST = { x: 1, y: 0, z: 0 };
function cast(state, over = {}) {
  return castSkill(state, {
    castId: 'c1', skillId: 'archer_piercing_arrow',
    origin: ORIGIN, direction: EAST, nowMs: 0, ...over,
  });
}

// --- 데이터 규격 -----------------------------------------------------------
check('스킬 총 12종', SKILLS.length === 12);
check('직업 4종', CLASS_IDS.length === 4);
for (const classId of CLASS_IDS) {
  check(`${classId} 스킬 3종`, listSkills(classId).length === 3);
}
check('listSkills() 전체 12종', listSkills().length === 12);
check('스킬 ID 중복 없음', new Set(SKILLS.map((s) => s.id)).size === 12);
for (const s of SKILLS) {
  check(`${s.id}: 사거리/탄속 양수`, s.range > 0 && s.speed > 0);
  check(`${s.id}: 관통/부채 규격`, Number.isInteger(s.pierce) && s.pierce >= 0 &&
    Number.isInteger(s.fanCount) && s.fanCount >= 1 && s.fanSpreadDeg >= 0);
  check(`${s.id}: 마나/쿨타임/피해`, s.manaCost > 0 && s.cooldownMs > 0 && s.damage > 0);
  check(`${s.id}: 폭발 규격 일관성`,
    (s.explosionRadius === 0) === (s.explosionDamage === 0));
  check(`${s.id}: visualKey 존재`, typeof s.visualKey === 'string' && s.visualKey.length > 0);
  if (s.status) {
    check(`${s.id}: 상태이상 규격`, STATUS_TYPES.includes(s.status.type) &&
      s.status.durationMs > 0 && s.status.tickIntervalMs > 0 &&
      s.status.tickDamage >= 0 && s.status.maxStacks >= 1);
  }
}
const statusTypesUsed = new Set(SKILLS.filter((s) => s.status).map((s) => s.status.type));
for (const t of STATUS_TYPES) check(`상태이상 ${t} 사용 스킬 존재`, statusTypesUsed.has(t));
check('getSkill 정상', getSkill('fire_mage_fireball').nameKo === '화염구');
check('getSkill 미지 ID null', getSkill('nope') === null);
check('getSkill 비문자열 null', getSkill(42) === null);
check('SKILL_BY_ID 동결', Object.isFrozen(SKILL_BY_ID) && Object.isFrozen(SKILLS[0]));

// --- 벡터/부채꼴 결정론 ----------------------------------------------------
check('normalize 단위벡터', approx(Math.hypot(...Object.values(normalizeVector({ x: 3, y: 4, z: 0 }))), 1));
check('normalize 0벡터 null', normalizeVector({ x: 0, y: 0, z: 0 }) === null);
check('normalize NaN null', normalizeVector({ x: NaN, y: 0, z: 0 }) === null);
check('normalize Infinity null', normalizeVector({ x: Infinity, y: 0, z: 0 }) === null);
check('fanAngles 1개', deepEqual(fanAnglesDeg(1, 40), [0]));
check('fanAngles 5개 40도', deepEqual(fanAnglesDeg(5, 40), [-20, -10, 0, 10, 20]));
check('fanAngles 2개', deepEqual(fanAnglesDeg(2, 30), [-15, 15]));
check('fanAngles 무효 count', fanAnglesDeg(0, 10) === null && fanAnglesDeg(2.5, 10) === null);
check('fanAngles 무효 spread', fanAnglesDeg(3, -1) === null && fanAnglesDeg(3, NaN) === null);
{
  const dirs = computeFanDirections(EAST, 5, 40);
  check('부채 방향 5개', dirs.length === 5);
  check('부채 중앙은 정방향', approx(dirs[2].x, 1) && approx(dirs[2].z, 0));
  check('부채 대칭', approx(dirs[0].z, -dirs[4].z) && approx(dirs[0].x, dirs[4].x));
  check('부채 전부 단위벡터', dirs.every((d) => approx(Math.hypot(d.x, d.y, d.z), 1, 1e-12)));
  const again = computeFanDirections(EAST, 5, 40);
  check('부채 결정론 (재계산 동일)', deepEqual(dirs, again));
  const vertical = computeFanDirections({ x: 0, y: 1, z: 0 }, 3, 30);
  check('수직 방향 부채도 벌어짐', vertical.length === 3 &&
    Math.abs(vertical[0].z) > 0.1 && approx(vertical[1].y, 1));
  check('부채 무효 방향 null', computeFanDirections({ x: 0, y: 0, z: 0 }, 3, 30) === null);
}
check('rotate 90도', (() => {
  const r = rotateAroundAxis(EAST, { x: 0, y: 1, z: 0 }, 90);
  return approx(r.x, 0, 1e-12) && approx(Math.abs(r.z), 1, 1e-12);
})());
check('rotate 무효 입력 null', rotateAroundAxis(EAST, { x: 0, y: 0, z: 0 }, 10) === null);

// --- 상태 생성/검증/직렬화 -------------------------------------------------
check('createState 기본 마나 100', createState().state.mana === 100);
check('createState 음수 마나 거부', createState({ mana: -1 }).ok === false);
check('createState NaN 마나 거부', createState({ mana: NaN }).ok === false);
check('createState 오염 옵션 거부', createState('x').ok === false);
check('validateState 정상', validateState(freshState()));
check('validateState null 거부', !validateState(null));
check('validateState 여분 키 거부', !validateState({ ...freshState(), extra: 1 }));
check('validateState 음수 마나 거부', !validateState({ ...freshState(), mana: -5 }));
check('validateState 버전 불일치 거부', !validateState({ ...freshState(), version: 99 }));
{
  const s = cast(freshState()).state;
  const exp = exportState(s);
  check('exportState 성공', exp.ok && typeof exp.json === 'string');
  const imp = importState(exp.json);
  check('importState 왕복 동일', imp.ok && deepEqual(imp.state, s));
  check('importState 깨진 JSON 거부', importState('{oops').ok === false);
  check('importState 오염 상태 거부', importState('{"version":1}').ok === false);
  check('importState 비문자열 거부', importState(123).ok === false);
  check('exportState 오염 거부', exportState({}).ok === false);
}

// --- 발사 성공/소비 --------------------------------------------------------
{
  const s0 = freshState(100);
  const before = JSON.stringify(s0);
  const r = cast(s0);
  check('발사 성공', r.ok && r.duplicate === false);
  check('입력 상태 무변경', JSON.stringify(s0) === before);
  const def = getSkill('archer_piercing_arrow');
  check('마나 정확히 1회 소비', r.state.mana === 100 - def.manaCost && r.manaSpent === def.manaCost);
  check('쿨타임 설정', r.cooldownUntilMs === def.cooldownMs &&
    r.state.cooldownReadyAt[def.id] === def.cooldownMs);
  check('투사체 1개 생성', r.projectiles.length === 1);
  const p = r.projectiles[0];
  check('descriptor ID/키', p.projectileId === 'c1#0' && p.castId === 'c1' &&
    p.skillId === def.id && p.classId === 'archer' && p.visualKey === def.visualKey);
  check('descriptor 원점/방향 정규화', deepEqual(p.origin, ORIGIN) &&
    approx(p.direction.x, 1) && approx(p.direction.y, 0));
  check('descriptor 속도 벡터', approx(p.velocity.x, def.speed) && approx(p.velocity.y, 0));
  check('descriptor 수명/도달 거리', approx(p.maxDistance, def.range) &&
    approx(p.lifetimeMs, (def.range / def.speed) * 1000) &&
    approx(p.expiresAtMs, p.spawnAtMs + p.lifetimeMs));
  check('descriptor 관통/폭발/피해', p.pierce === def.pierce &&
    p.explosionRadius === def.explosionRadius && p.damage === def.damage);
  check('살아있는 투사체 목록', listLiveProjectiles(r.state).length === 1);
  const live = listLiveProjectiles(r.state)[0];
  check('live 스냅샷 벡터/잔여거리', approx(live.velocity.x, def.speed) &&
    approx(live.remainingDistance, def.range) && live.hitsRemaining === def.pierce + 1);
}
{
  // 비정규화 방향 입력도 정규화된다
  const r = cast(freshState(), { direction: { x: 10, y: 0, z: 0 } });
  check('방향 입력 정규화', r.ok && approx(r.projectiles[0].direction.x, 1));
  // 부채꼴 스킬: 개수/대칭
  const fan = cast(freshState(), { castId: 'fan1', skillId: 'shadow_fan_blades' });
  check('부채칼 7발', fan.ok && fan.projectiles.length === 7);
  check('부채칼 ID 연번', fan.projectiles[6].projectileId === 'fan1#6');
  check('부채칼 대칭 방향', approx(fan.projectiles[0].direction.z, -fan.projectiles[6].direction.z));
  check('부채칼 마나 1회만 소비', fan.manaSpent === getSkill('shadow_fan_blades').manaCost);
}

// --- 멱등성: castId 재전송/재로드 ------------------------------------------
{
  const r1 = cast(freshState(100));
  const r2 = cast(r1.state);
  check('같은 castId 재전송 duplicate', r2.ok && r2.duplicate === true);
  check('재전송 마나 재소비 없음', r2.manaSpent === 0 && r2.state.mana === r1.state.mana);
  check('재전송 투사체 재생성 없음', r2.projectiles.length === 0 &&
    listLiveProjectiles(r2.state).length === 1);
  check('재전송 상태 무변경', deepEqual(r2.state, r1.state));
  const r3 = cast(r1.state, { skillId: 'fire_mage_fireball' });
  check('같은 castId 다른 스킬도 차단+conflict', r3.duplicate === true && r3.conflict === true &&
    r3.state.mana === r1.state.mana);
  // 저장/재로드 후에도 멱등
  const reloaded = importState(exportState(r1.state).json).state;
  const r4 = cast(reloaded);
  check('재로드 후 재전송도 duplicate', r4.duplicate === true && r4.manaSpent === 0 &&
    deepEqual(r4.state, reloaded));
  // 쿨타임 중이어도 duplicate가 우선 (재소비/오류 아님)
  const r5 = cast(r1.state, { nowMs: 10 });
  check('쿨타임 중 재전송은 duplicate 성공', r5.ok && r5.duplicate === true);
}

// --- 쿨타임/마나 경계 ------------------------------------------------------
{
  const def = getSkill('archer_piercing_arrow');
  const r1 = cast(freshState());
  const early = cast(r1.state, { castId: 'c2', nowMs: def.cooldownMs - 1 });
  check('쿨타임 1ms 전 거부', early.ok === false && early.error === 'cooldown' &&
    early.cooldownRemainingMs === 1);
  check('쿨타임 거부 시 상태 무변경', deepEqual(early.state, r1.state));
  const exact = cast(r1.state, { castId: 'c2', nowMs: def.cooldownMs });
  check('쿨타임 경계 시각 발사 가능', exact.ok && exact.duplicate === false);
  check('cooldownRemainingMs 계산', cooldownRemainingMs(r1.state, def.id, 1000) === def.cooldownMs - 1000);
  check('cooldownRemainingMs 만료 후 0', cooldownRemainingMs(r1.state, def.id, 999999) === 0);
  check('cooldownRemainingMs 무효 입력 null', cooldownRemainingMs(r1.state, 'nope', 0) === null &&
    cooldownRemainingMs(null, def.id, 0) === null);
  // 다른 스킬은 쿨타임 독립
  const other = cast(r1.state, { castId: 'c3', skillId: 'shadow_poison_dart', nowMs: 0 });
  check('스킬별 쿨타임 독립', other.ok);
}
{
  const def = getSkill('fire_mage_meteor_shard');
  const poor = freshState(def.manaCost - 1);
  const r = cast(poor, { skillId: def.id });
  check('마나 부족 거부', r.ok === false && r.error === 'insufficient_mana');
  check('마나 부족 시 무변경', deepEqual(r.state, poor));
  const exactMana = cast(freshState(def.manaCost), { skillId: def.id });
  check('마나 정확히 일치하면 발사', exactMana.ok && exactMana.state.mana === 0);
  const added = addMana(exactMana.state, 50);
  check('addMana 성공', added.ok && added.state.mana === 50);
  check('addMana 입력 무변경', exactMana.state.mana === 0);
  check('addMana 음수/NaN 거부', addMana(exactMana.state, -1).ok === false &&
    addMana(exactMana.state, NaN).ok === false);
}

// --- 오염 입력 무예외 거부 + 원자성 -----------------------------------------
{
  const s = freshState();
  const badRequests = [
    ['null 요청', null],
    ['빈 castId', { castId: '', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: EAST, nowMs: 0 }],
    ['숫자 castId', { castId: 7, skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: EAST, nowMs: 0 }],
    ['미지 스킬', { castId: 'x', skillId: 'nope', origin: ORIGIN, direction: EAST, nowMs: 0 }],
    ['NaN 원점', { castId: 'x', skillId: 'archer_piercing_arrow', origin: { x: NaN, y: 0, z: 0 }, direction: EAST, nowMs: 0 }],
    ['Infinity 원점', { castId: 'x', skillId: 'archer_piercing_arrow', origin: { x: Infinity, y: 0, z: 0 }, direction: EAST, nowMs: 0 }],
    ['0 방향', { castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: { x: 0, y: 0, z: 0 }, nowMs: 0 }],
    ['NaN 방향', { castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: { x: NaN, y: 0, z: 0 }, nowMs: 0 }],
    ['방향 누락', { castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, nowMs: 0 }],
    ['음수 nowMs', { castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: EAST, nowMs: -1 }],
    ['NaN nowMs', { castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: EAST, nowMs: NaN }],
    ['문자열 rng', { castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: EAST, nowMs: 0, rng: 'rand' }],
  ];
  for (const [name, req] of badRequests) {
    let r;
    let threw = false;
    try { r = castSkill(s, req); } catch { threw = true; }
    check(`오염 거부 무예외: ${name}`, !threw && r.ok === false && deepEqual(r.state, s));
  }
  check('오염 상태 거부', castSkill({ junk: true }, {
    castId: 'x', skillId: 'archer_piercing_arrow', origin: ORIGIN, direction: EAST, nowMs: 0,
  }).ok === false);
  check('실패 후 원장에 castId 안 남음 (재시도 가능)', (() => {
    const fail = castSkill(s, { castId: 'retry', skillId: 'nope', origin: ORIGIN, direction: EAST, nowMs: 0 });
    const ok = cast(fail.state, { castId: 'retry' });
    return ok.ok && ok.duplicate === false;
  })());
}

// --- RNG: 함수형/{next()} 호환, 무효 거부 ----------------------------------
{
  const jitterSkill = 'fire_mage_meteor_shard';
  const noRng = cast(freshState(), { skillId: jitterSkill });
  check('rng 없으면 jitter 0 결정론', noRng.ok && approx(noRng.projectiles[0].direction.x, 1));
  const fnRng = cast(freshState(), { skillId: jitterSkill, rng: () => 1 - 1e-9 });
  check('함수형 rng 적용 (방향 틀어짐)', fnRng.ok && fnRng.projectiles[0].direction.z !== 0);
  const objRng = cast(freshState(), { skillId: jitterSkill, rng: { next: () => 0 } });
  check('{next()} rng 적용', objRng.ok && objRng.projectiles[0].direction.z !== 0);
  const sameSeed = cast(freshState(), { skillId: jitterSkill, rng: () => 0.25 });
  const sameSeed2 = cast(freshState(), { skillId: jitterSkill, rng: () => 0.25 });
  check('같은 rng 값이면 같은 방향', deepEqual(
    sameSeed.projectiles[0].direction, sameSeed2.projectiles[0].direction));
  for (const [name, rng] of [['NaN', () => NaN], ['1 이상', () => 1], ['음수', () => -0.1],
    ['문자열 반환', () => '0.5'], ['던지는 rng', () => { throw new Error('boom'); }]]) {
    const s = freshState(100);
    const r = cast(s, { skillId: jitterSkill, rng });
    check(`무효 rng 거부+무변경: ${name}`, r.ok === false && r.error === 'invalid_rng' &&
      deepEqual(r.state, s));
  }
  // 멀티샷 jitter: 두 번째 발에서 무효 rng면 전체 원자 거부
  let calls = 0;
  const s = freshState(100);
  const r = cast(s, {
    skillId: 'archer_multishot',
    rng: () => { calls += 1; return calls === 2 ? NaN : 0.5; },
  });
  check('멀티샷 중간 무효 rng 전체 거부', r.ok === false && deepEqual(r.state, s) &&
    listLiveProjectiles(r.state).length === 0);
}

// --- 진행/명중/관통 ---------------------------------------------------------
function enemy(id, x, y = 1, z = 0, radius = 0.5) {
  return { id, position: { x, y, z }, radius };
}
{
  // 관통 화살(pierce 5): 일렬 3명을 한 스텝에 관통 명중
  const r = cast(freshState());
  const step = stepProjectiles(r.state, {
    dtMs: 500, nowMs: 500,
    enemies: [enemy('e1', 5), enemy('e2', 10), enemy('e3', 15)],
  });
  check('관통 스텝 성공', step.ok);
  const hits = step.events.filter((e) => e.type === 'hit');
  check('관통 3명 명중', hits.length === 3);
  check('명중 순서 진행 방향순', deepEqual(hits.map((h) => h.enemyId), ['e1', 'e2', 'e3']));
  check('명중 피해량', hits.every((h) => h.damage === getSkill('archer_piercing_arrow').damage));
  check('관통 후에도 투사체 생존', listLiveProjectiles(step.state).length === 1);
  check('hitsRemaining 차감', listLiveProjectiles(step.state)[0].hitsRemaining === 3);
  // 같은 적 재접촉해도 중복 타격 없음 (원장)
  const step2 = stepProjectiles(step.state, {
    dtMs: 100, nowMs: 600, enemies: [enemy('e3', 19), enemy('e4', 21)],
  });
  const hits2 = step2.events.filter((e) => e.type === 'hit');
  check('이미 맞힌 적 중복 타격 없음', hits2.length === 1 && hits2[0].enemyId === 'e4');
  // JSON 재로드 후에도 원장 차단
  const reloaded = importState(exportState(step.state).json).state;
  const step3 = stepProjectiles(reloaded, {
    dtMs: 100, nowMs: 600, enemies: [enemy('e2', 19)],
  });
  check('재로드 후에도 중복 타격 차단', step3.events.filter((e) => e.type === 'hit').length === 0);
}
{
  // pierce 0: 첫 명중에서 소멸, 뒤 적은 안 맞음
  const r = cast(freshState(), { skillId: 'shadow_poison_dart' });
  const step = stepProjectiles(r.state, {
    dtMs: 1000, nowMs: 1000, enemies: [enemy('a', 4), enemy('b', 8)],
  });
  const hits = step.events.filter((e) => e.type === 'hit');
  check('pierce0 첫 적만 명중', hits.length === 1 && hits[0].enemyId === 'a');
  check('pierce0 명중 후 소멸', listLiveProjectiles(step.state).length === 0);
  // 상태이상 descriptor (틱 정산은 O 모듈 — Q는 규격만)
  check('상태이상 descriptor 1건', step.statusApplications.length === 1);
  const sd = step.statusApplications[0];
  check('descriptor 종류/대상/source', sd.type === 'poison' && sd.targetId === 'a' &&
    sd.sourceSkillId === 'shadow_poison_dart' && sd.sourceProjectileId === 'c1#0' &&
    sd.sourceCastId === 'c1' && sd.appliedAtMs === 1000);
  check('descriptor 틱 규격', sd.durationMs === 6000 && sd.tickIntervalMs === 1000 &&
    sd.tickDamage === 5 && sd.maxStacks === 5);
  check('descriptor에 정산 결과 없음', !('totalDamage' in sd) && !('ticksApplied' in sd));
}
{
  // 빗나감: 경로에서 멀면 명중 없음
  const r = cast(freshState(), { skillId: 'shadow_poison_dart' });
  const step = stepProjectiles(r.state, {
    dtMs: 250, nowMs: 250, enemies: [enemy('far', 4, 1, 5)],
  });
  check('빗나감 명중 없음', step.events.length === 0);
  check('이동 위치 반영', approx(listLiveProjectiles(step.state)[0].position.x, 8));
  check('traveled 반영', approx(listLiveProjectiles(step.state)[0].traveled, 8));
}

// --- 사거리 만료/폭발 -------------------------------------------------------
{
  const def = getSkill('shadow_poison_dart'); // range 16, 폭발 없음
  const r = cast(freshState(), { skillId: def.id });
  const step = stepProjectiles(r.state, { dtMs: 10000, nowMs: 10000, enemies: [] });
  const expired = step.events.filter((e) => e.type === 'expired');
  check('사거리 만료 이벤트', expired.length === 1);
  check('만료 지점 = 사거리 끝', approx(expired[0].position.x, def.range));
  check('만료 후 소멸', listLiveProjectiles(step.state).length === 0);
  check('폭발 없는 스킬은 폭발 이벤트 없음',
    step.events.filter((e) => e.type === 'explosion').length === 0);
  // 사거리 밖 적은 만료로도 안 맞음
  const r2 = cast(freshState(), { skillId: def.id });
  const step2 = stepProjectiles(r2.state, {
    dtMs: 10000, nowMs: 10000, enemies: [enemy('beyond', def.range + 3)],
  });
  check('사거리 밖 적 명중 없음', step2.events.filter((e) => e.type === 'hit').length === 0);
}
{
  // 화염구: 직접 명중 + 폭발. 직접 맞은 적은 폭발 이중 피해 없음.
  const def = getSkill('fire_mage_fireball');
  const r = cast(freshState(), { skillId: def.id });
  const step = stepProjectiles(r.state, {
    dtMs: 1000, nowMs: 1000,
    enemies: [enemy('main', 10), enemy('near', 11.5, 1, 1), enemy('faraway', 20)],
  });
  const hits = step.events.filter((e) => e.type === 'hit');
  const booms = step.events.filter((e) => e.type === 'explosion');
  check('화염구 직접 명중 1', hits.length === 1 && hits[0].enemyId === 'main');
  check('화염구 폭발 1회', booms.length === 1 && approx(booms[0].radius, def.explosionRadius));
  check('폭발 대상은 근처 적만', deepEqual(booms[0].targets.map((t) => t.enemyId), ['near']));
  check('폭발 피해량', booms[0].targets[0].damage === def.explosionDamage);
  check('직접 명중 적 폭발 이중 피해 없음',
    !booms[0].targets.some((t) => t.enemyId === 'main'));
  const burnTargets = step.statusApplications.map((s) => s.targetId).sort();
  check('화상 descriptor 직접+폭발 대상', deepEqual(burnTargets, ['main', 'near']) &&
    step.statusApplications.every((s) => s.type === 'burn'));
  check('폭발 후 투사체 소멸', listLiveProjectiles(step.state).length === 0);
}
{
  // 폭발 스킬 사거리 만료 시에도 폭발 (만료 지점 기준)
  const def = getSkill('fire_mage_fireball');
  const r = cast(freshState(), { skillId: def.id });
  const step = stepProjectiles(r.state, {
    dtMs: 10000, nowMs: 10000, enemies: [enemy('edge', def.range + 1)],
  });
  const booms = step.events.filter((e) => e.type === 'explosion');
  check('만료 폭발 발생', booms.length === 1);
  check('만료 폭발 반경 내 대상 명중',
    deepEqual(booms[0].targets.map((t) => t.enemyId), ['edge']));
  check('만료+폭발 이벤트 순서', step.events[0].type === 'expired' &&
    step.events[1].type === 'explosion');
}
{
  // 폭발 대상 정렬 결정론: 거리순
  const r = cast(freshState(), { skillId: 'fire_mage_fireball' });
  const step = stepProjectiles(r.state, {
    dtMs: 1000, nowMs: 1000,
    enemies: [enemy('main', 10), enemy('z_far', 13), enemy('a_near', 11)],
  });
  const boom = step.events.find((e) => e.type === 'explosion');
  check('폭발 대상 거리순 정렬', deepEqual(boom.targets.map((t) => t.enemyId), ['a_near', 'z_far']));
}

// --- step 오염 입력/원자성 --------------------------------------------------
{
  const r = cast(freshState());
  const s = r.state;
  const before = JSON.stringify(s);
  const badSteps = [
    ['음수 dt', { dtMs: -1, nowMs: 0, enemies: [] }],
    ['NaN dt', { dtMs: NaN, nowMs: 0, enemies: [] }],
    ['Infinity dt', { dtMs: Infinity, nowMs: 0, enemies: [] }],
    ['음수 nowMs', { dtMs: 16, nowMs: -1, enemies: [] }],
    ['적 목록 비배열', { dtMs: 16, nowMs: 0, enemies: {} }],
    ['적 ID 누락', { dtMs: 16, nowMs: 0, enemies: [{ position: { x: 1, y: 1, z: 0 } }] }],
    ['적 좌표 NaN', { dtMs: 16, nowMs: 0, enemies: [enemy('e', NaN)] }],
    ['적 반경 0', { dtMs: 16, nowMs: 0, enemies: [enemy('e', 1, 1, 0, 0)] }],
    ['적 ID 중복', { dtMs: 16, nowMs: 0, enemies: [enemy('e', 1), enemy('e', 2)] }],
    ['null 요청', null],
  ];
  for (const [name, req] of badSteps) {
    let out;
    let threw = false;
    try { out = stepProjectiles(s, req); } catch { threw = true; }
    check(`step 오염 거부 무예외: ${name}`, !threw && out.ok === false && deepEqual(out.state, s));
  }
  check('step 실패 후 입력 무변경', JSON.stringify(s) === before);
  const zero = stepProjectiles(s, { dtMs: 0, nowMs: 0, enemies: [enemy('e', 0)] });
  check('dt=0 이동 없음+워터마크 전진', zero.ok && zero.events.length === 0 &&
    zero.effectiveDtMs === 0 && zero.state.lastStepAtMs === 0 &&
    approx(listLiveProjectiles(zero.state)[0].position.x, 0));
  const noEnemies = stepProjectiles(s, { dtMs: 100, nowMs: 100 });
  check('enemies 생략 가능', noEnemies.ok && noEnemies.events.length === 0);
  check('step 오염 상태 거부', stepProjectiles({ junk: 1 }, { dtMs: 1, nowMs: 0 }).ok === false);
  check('listLiveProjectiles 오염 상태 null', listLiveProjectiles({}) === null);
}

// --- 복합 시나리오: 부채꼴 다중 명중 + 원장 분리 ---------------------------
{
  const r = cast(freshState(), { castId: 'fan', skillId: 'warrior_dagger_fan' });
  check('단검 부채 5발', r.projectiles.length === 5);
  // 중앙 단검 경로에 적 1명: 그 단검만 맞히고 소멸, 나머지는 계속 비행
  const step = stepProjectiles(r.state, {
    dtMs: 250, nowMs: 250, enemies: [enemy('mid', 4)],
  });
  const hits = step.events.filter((e) => e.type === 'hit');
  check('부채 중 1발만 명중', hits.length === 1 && hits[0].projectileId === 'fan#2');
  check('나머지 4발 생존', listLiveProjectiles(step.state).length === 4);
  check('출혈 descriptor 발급', step.statusApplications.length === 1 &&
    step.statusApplications[0].type === 'bleed');
  // 서로 다른 투사체는 같은 적을 각각 맞힐 수 있다 (원장은 투사체별)
  const r2 = cast(freshState(), { castId: 'two', skillId: 'archer_multishot' });
  const step2 = stepProjectiles(r2.state, {
    dtMs: 100, nowMs: 100, enemies: [enemy('big', 3, 1, 0, 2)],
  });
  const hitProjectiles = new Set(step2.events.filter((e) => e.type === 'hit')
    .map((e) => e.projectileId));
  check('투사체별 원장 분리 (복수 발 명중 가능)', hitProjectiles.size >= 2);
}

// --- 프레임 멱등성: 중복/역순 재전달 차단 (DOT 7843792721) ------------------
{
  // 재현 케이스: dtMs=100, nowMs=100 프레임 후 저장·재로드해 같은 프레임 재전달
  const r = cast(freshState());
  const step1 = stepProjectiles(r.state, { dtMs: 100, nowMs: 100, enemies: [] });
  check('첫 프레임 x=4', approx(listLiveProjectiles(step1.state)[0].position.x, 4) &&
    step1.duplicate === false && step1.effectiveDtMs === 100 &&
    step1.state.lastStepAtMs === 100);
  const reloaded = importState(exportState(step1.state).json).state;
  const redelivered = stepProjectiles(reloaded, { dtMs: 100, nowMs: 100, enemies: [] });
  check('재로드 후 같은 프레임 재전달 차단', redelivered.ok &&
    redelivered.duplicate === true && redelivered.effectiveDtMs === 0 &&
    redelivered.events.length === 0 && redelivered.statusApplications.length === 0);
  check('재전달에도 x=4 유지 (x=8 아님)',
    approx(listLiveProjectiles(redelivered.state)[0].position.x, 4));
  check('재전달 상태 무변경', deepEqual(redelivered.state, reloaded));
  const dupNoReload = stepProjectiles(step1.state, { dtMs: 100, nowMs: 100, enemies: [] });
  check('재로드 없이도 중복 프레임 차단', dupNoReload.duplicate === true &&
    approx(listLiveProjectiles(dupNoReload.state)[0].position.x, 4));
  const reverse = stepProjectiles(step1.state, { dtMs: 100, nowMs: 50, enemies: [] });
  check('역순 프레임 차단', reverse.ok && reverse.duplicate === true &&
    reverse.stale === true && deepEqual(reverse.state, step1.state));
  const nextFrame = stepProjectiles(redelivered.state, { dtMs: 100, nowMs: 200, enemies: [] });
  check('다음 프레임은 정상 진행 x=8', nextFrame.duplicate === false &&
    approx(listLiveProjectiles(nextFrame.state)[0].position.x, 8));
  // 겹치는 구간은 한 번만 증분: 워터마크 100에서 dt=100/now=150이면 새 구간 50ms만
  const overlap = stepProjectiles(step1.state, { dtMs: 100, nowMs: 150, enemies: [] });
  check('겹친 구간 한 번만 증분', overlap.effectiveDtMs === 50 &&
    approx(listLiveProjectiles(overlap.state)[0].position.x, 6));
  const overlapDup = stepProjectiles(overlap.state, { dtMs: 100, nowMs: 150, enemies: [] });
  check('겹친 프레임 재전달도 차단', overlapDup.duplicate === true &&
    approx(listLiveProjectiles(overlapDup.state)[0].position.x, 6));
  // dt가 델타 상한인 경우(일시정지 후 now 점프) dt를 넘겨 이동하지 않는다
  const capped = stepProjectiles(step1.state, { dtMs: 16, nowMs: 5000, enemies: [] });
  check('now 점프해도 dt 상한 유지', capped.effectiveDtMs === 16 &&
    approx(listLiveProjectiles(capped.state)[0].position.x, 4 + 40 * 0.016));
}
{
  // 명중/상태이상도 재전달로 재발행되지 않는다
  const r = cast(freshState(), { skillId: 'warrior_throwing_axe' });
  const step1 = stepProjectiles(r.state, {
    dtMs: 100, nowMs: 100, enemies: [enemy('e1', 1)],
  });
  check('첫 프레임 명중+출혈 1건', step1.events.filter((e) => e.type === 'hit').length === 1 &&
    step1.statusApplications.length === 1);
  const reloaded = importState(exportState(step1.state).json).state;
  const again = stepProjectiles(reloaded, {
    dtMs: 100, nowMs: 100, enemies: [enemy('e1', 1), enemy('e2', 2)],
  });
  check('재전달 시 명중/상태이상 재발행 없음', again.duplicate === true &&
    again.events.length === 0 && again.statusApplications.length === 0);
}
{
  // dt=0 프레임도 워터마크를 전진시켜 같은 시각의 뒤늦은 증분을 막는다
  const r = cast(freshState());
  const zero = stepProjectiles(r.state, { dtMs: 0, nowMs: 100, enemies: [] });
  check('dt=0 워터마크 전진', zero.ok && zero.state.lastStepAtMs === 100 &&
    approx(listLiveProjectiles(zero.state)[0].position.x, 0));
  const late = stepProjectiles(zero.state, { dtMs: 100, nowMs: 100, enemies: [] });
  check('dt=0과 같은 시각 증분 차단', late.duplicate === true &&
    approx(listLiveProjectiles(late.state)[0].position.x, 0));
  const resumed = stepProjectiles(zero.state, { dtMs: 100, nowMs: 200, enemies: [] });
  check('이후 프레임 정상 재개', resumed.duplicate === false &&
    approx(listLiveProjectiles(resumed.state)[0].position.x, 4));
}
{
  // 레거시 저장본(lastStepAtMs 없음) 호환 + 오염 워터마크 거부
  const r = cast(freshState());
  const legacy = JSON.parse(exportState(r.state).json);
  delete legacy.lastStepAtMs;
  check('레거시 상태 유효', validateState(legacy));
  const imported = importState(JSON.stringify(legacy));
  check('레거시 import 정규화', imported.ok && imported.state.lastStepAtMs === null);
  const stepped = stepProjectiles(imported.state, { dtMs: 100, nowMs: 100, enemies: [] });
  check('레거시 첫 step 후 워터마크 기록', stepped.ok &&
    stepped.state.lastStepAtMs === 100 &&
    approx(listLiveProjectiles(stepped.state)[0].position.x, 4));
  check('오염 워터마크 거부', !validateState({ ...freshState(), lastStepAtMs: -1 }) &&
    !validateState({ ...freshState(), lastStepAtMs: NaN }) &&
    !validateState({ ...freshState(), lastStepAtMs: '100' }));
  check('createState 워터마크 null', freshState().lastStepAtMs === null);
}

// --- 프로토타입 키 castId/enemyId (DOT 7843792721) ---------------------------
{
  for (const castId of ['toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__']) {
    const r = cast(freshState(100), { castId });
    check(`프로토타입 키 castId 첫 발사: ${castId}`, r.ok && r.duplicate === false &&
      r.projectiles.length === 1 && r.manaSpent > 0 &&
      Object.hasOwn(r.state.castLedger, castId));
    const again = cast(r.state, { castId });
    check(`프로토타입 키 castId 재전송은 중복: ${castId}`, again.ok &&
      again.duplicate === true && again.manaSpent === 0 &&
      again.projectiles.length === 0);
    const reloaded = importState(exportState(r.state).json);
    check(`프로토타입 키 castId 재로드 왕복: ${castId}`, reloaded.ok &&
      Object.hasOwn(reloaded.state.castLedger, castId) &&
      cast(reloaded.state, { castId }).duplicate === true);
  }
  check('__proto__ cast가 프로토타입 오염 없음',
    Object.getPrototypeOf(freshState().castLedger) === Object.prototype &&
    ({}).skillId === undefined);
}
{
  // enemyId도 프로토타입 키 가능: 첫 명중 기록 + 재로드 후 중복 타격 차단
  const r = cast(freshState());
  const step1 = stepProjectiles(r.state, {
    dtMs: 100, nowMs: 100,
    enemies: [enemy('toString', 2), enemy('__proto__', 3)],
  });
  const hitIds = step1.events.filter((e) => e.type === 'hit').map((e) => e.enemyId);
  check('프로토타입 키 enemyId 명중 기록', deepEqual(hitIds, ['toString', '__proto__']) &&
    Object.hasOwn(step1.state.hitLedger['c1#0'], '__proto__') &&
    step1.state.hitLedger['c1#0']['__proto__'] === true);
  const reloaded = importState(exportState(step1.state).json).state;
  const step2 = stepProjectiles(reloaded, {
    dtMs: 100, nowMs: 200,
    enemies: [enemy('toString', 6), enemy('__proto__', 7)],
  });
  check('프로토타입 키 enemyId 재로드 후 중복 타격 없음',
    step2.events.filter((e) => e.type === 'hit').length === 0);
}

// --- 결정론: 같은 입력 같은 결과 -------------------------------------------
{
  function scenario() {
    let s = freshState();
    s = cast(s, { castId: 'a', skillId: 'fire_mage_flame_lances' }).state;
    s = cast(s, { castId: 'b', skillId: 'archer_multishot', nowMs: 100 }).state;
    const out = stepProjectiles(s, {
      dtMs: 400, nowMs: 500,
      enemies: [enemy('e1', 6), enemy('e2', 9, 1, 2), enemy('e3', 12, 1, -2)],
    });
    return JSON.stringify(out);
  }
  check('전체 시나리오 결정론', scenario() === scenario());
}

console.log(`rpg_projectile_skills: ${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.error(`${failures} FAILURES`);
  process.exit(1);
}
