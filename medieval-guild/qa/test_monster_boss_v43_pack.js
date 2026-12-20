// JJ1 QA — monster_boss_v43_pack 데이터 정의 정합성만 검증한다.
// 실제 GLB 로드·렌더·히트 판정·실기기는 이 QA 범위 밖(미검증).
// 실행: node medieval-guild/qa/test_monster_boss_v43_pack.js
import {
  ARCHETYPES, ENEMY_ORDER_V43, JOINTS_23, SOCKETS_5, STD_CODES, SMOOTH_TAGS,
  VFX_CLASSES, VERIFICATION_LEVELS, getArchetype, validateArchetype,
  validatePack, bossPhaseHint, lodBudget,
} from '../src/dungeon/monster_boss_v43_pack.js';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.error('FAIL', name); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), `${name} (${JSON.stringify(a)} != ${JSON.stringify(b)})`);

// rules.js ENEMIES 대조값(2026-12-20 main a82e042에서 확인한 radius/range/atkCd/keepDist/ranged)
const RULES = {
  skeleton_warrior: { radius: 0.55, range: 1.9, atkCd: 1.45, ranged: false },
  skeleton_archer: { radius: 0.5, range: 9, atkCd: 2.1, keepDist: 6, ranged: true },
  skeleton_champion: { radius: 0.8, range: 2.6, atkCd: 1.8, ranged: false },
  corrupted_demon: { radius: 0.65, range: 2.2, atkCd: 1.35, ranged: false },
  azgorath: { radius: 1.9, range: 4.8, atkCd: 2.3, ranged: false },
};

eq(ENEMY_ORDER_V43, Object.keys(RULES), 'ENEMY_ORDER 5종 순서');
eq(JOINTS_23.length, 23, '23관절');
eq(new Set(JOINTS_23).size, 23, '23관절 중복 없음');
eq(SOCKETS_5.length, 5, '5소켓');
eq(STD_CODES.length, 8, 'STD 8종');
ok(SMOOTH_TAGS.includes('helmetDome') && SMOOTH_TAGS.includes('pauldron'), '스무딩 태그');
eq(Object.keys(VFX_CLASSES).sort(), ['archer', 'assassin', 'mage', 'warrior'], 'VFX 4속성');
eq(VERIFICATION_LEVELS.dataDefinition, 'verified-by-qa', '검증 수준 표기');
eq(VERIFICATION_LEVELS.render, 'unverified', '렌더 미검증 표기');
eq(VERIFICATION_LEVELS.numbersAreHypotheses, true, '숫자 가설 표기');

const pack = validatePack(RULES);
ok(pack.ok, `팩 전체 검증 (${pack.errors.join(',')})`);
ok(validatePack().ok, 'rules 없이 내부 정합성');

for (const id of ENEMY_ORDER_V43) {
  const a = getArchetype(id);
  ok(!!a, `${id} 존재`);
  eq(a.groundY, 0, `${id} 발바닥 y=0`);
  eq(a.jointMapping.aligned.length + a.jointMapping.unmapped.length, 23, `${id} 관절 커버리지 23`);
  eq(a.socketMapping.used.length + a.socketMapping.unused.length, 5, `${id} 소켓 커버리지 5`);
  ok(a.parts.every((p) => STD_CODES.includes(p.stdCode)), `${id} 파츠 STD 코드`);
  ok(a.parts.every((p) => p.smoothTag === null || SMOOTH_TAGS.includes(p.smoothTag)), `${id} 파츠 스무딩 태그`);
  ok(a.parts.every((p) => JOINTS_23.includes(p.joint)), `${id} 파츠 관절`);
  eq(a.lod.full, a.parts.reduce((s, p) => s + p.tris, 0), `${id} LOD full=파츠 합`);
  ok(a.lod.mobile < a.lod.lod0 && a.lod.lod0 < a.lod.full, `${id} LOD 순서(모바일 포함)`);
  const at = a.motion.attack;
  ok(at.hitAtSec >= at.windupSec && at.hitAtSec <= at.windupSec + at.activeSec, `${id} hitAt 활성 구간`);
  ok(at.windupSec + at.activeSec + at.recoverSec <= a.hitbox.atkCdSec, `${id} 공격 모션 ≤ atkCd`);
  eq(a.hitbox.radius, RULES[id].radius, `${id} radius=rules`);
  eq(a.hitbox.range, RULES[id].range, `${id} range=rules`);
  eq(a.hitbox.atkCdSec, RULES[id].atkCd, `${id} atkCd=rules`);
  ok(Object.isFrozen(a) && Object.isFrozen(a.parts), `${id} 동결`);
}
eq(getArchetype('azgorath').vfxClass, 'warrior', '아즈고라스 화염(warrior)');
eq(VFX_CLASSES[getArchetype('azgorath').vfxClass].ko, '화염', '아즈고라스 화염 표기');
eq(getArchetype('skeleton_archer').vfxClass, 'archer', '궁수 냉기');
eq(getArchetype('corrupted_demon').vfxClass, 'assassin', '악마 암흑');
ok(getArchetype('corrupted_demon').extraParts.some((e) => e.part.startsWith('wing')), '악마 날개 미매핑 표기');
eq(getArchetype('azgorath').bossPhases.map((p) => p.hpPctAtOrBelow), [70, 40, 15], '보스 페이즈 70/40/15');
eq(bossPhaseHint(100), null, '페이즈 100% 없음');
eq(bossPhaseHint(70).hpPctAtOrBelow, 70, '페이즈 70 경계');
eq(bossPhaseHint(39).hpPctAtOrBelow, 40, '페이즈 39→40');
eq(bossPhaseHint(15).hpPctAtOrBelow, 15, '페이즈 15 경계');
eq(bossPhaseHint(0).hpPctAtOrBelow, 15, '페이즈 0');
ok(lodBudget('azgorath', 'mobile') < lodBudget('azgorath', 'full'), 'lodBudget 모바일<full');

// 오염 입력 fail-closed
for (const bad of [null, undefined, 42, 'x', [], NaN]) {
  ok(validateArchetype(bad).ok === false, `오염 아키타입 거부 ${String(bad)}`);
  eq(getArchetype(bad), null, `오염 id 거부 ${String(bad)}`);
  if (bad !== 42) eq(bossPhaseHint(bad), null, `오염 hpPct 거부 ${String(bad)}`);
}
eq(bossPhaseHint(42).hpPctAtOrBelow, 70, 'hpPct 42는 유효(70 페이즈)');
eq(bossPhaseHint(-1), null, 'hpPct 음수 거부');
eq(bossPhaseHint(101), null, 'hpPct 초과 거부');
eq(lodBudget('nope', 'full'), null, 'lodBudget 미지 id');
eq(lodBudget('azgorath', 'ultra'), null, 'lodBudget 미지 tier');
const broken = JSON.parse(JSON.stringify(getArchetype('skeleton_warrior')));
broken.parts[0].stdCode = 'BONE_FAKE';
ok(validateArchetype(broken).errors.some((e) => e.includes('std-unknown')), '가짜 STD 코드 거부');
const broken2 = JSON.parse(JSON.stringify(getArchetype('skeleton_warrior')));
broken2.hitbox.radius = 9.99;
ok(validateArchetype(broken2, RULES.skeleton_warrior).errors.includes('radius-mismatch-rules'), 'radius 불일치 거부');
ok(validatePack({ skeleton_warrior: null }).ok === false, '오염 rules 거부');
// 닷 반례 회귀: parts=[null]이어도 LOD 합계에서 던지지 않고 ok:false (fail-closed)
const nullPart = JSON.parse(JSON.stringify(getArchetype('skeleton_warrior')));
nullPart.parts = [null];
let nullPartResult = null;
try { nullPartResult = validateArchetype(nullPart); } catch (e) { nullPartResult = { ok: true, errors: [`threw:${e.message}`] }; }
ok(nullPartResult.ok === false, 'parts=[null] 던지지 않고 ok:false');
ok(nullPartResult.errors.includes('bad-or-duplicate-part'), 'parts=[null] bad-or-duplicate-part 표기');
const mixedNullPart = JSON.parse(JSON.stringify(getArchetype('skeleton_warrior')));
mixedNullPart.parts = [...mixedNullPart.parts, null];
ok(validateArchetype(mixedNullPart).ok === false, 'parts 말미 null도 ok:false');
ok(!('__proto__' in ARCHETYPES) || ARCHETYPES.__proto__ === Object.prototype, '프로토타입 오염 없음');

console.log(`JJ1 QA: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
