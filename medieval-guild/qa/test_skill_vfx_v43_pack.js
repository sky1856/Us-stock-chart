// KK2 QA — skill_vfx_v43_pack 데이터 정의 정합성만 검증한다.
// 실제 3D 궤적/파동/스파크 렌더·판정 연동·실기기 프레임은 범위 밖(미검증).
// 실행: node medieval-guild/qa/test_skill_vfx_v43_pack.js
import {
  SKILLS, CLASS_ORDER, VFX_CLASSES, ENGINE_VFX, VERIFICATION_LEVELS,
  getSkill, skillsOfClass, validateSkill, validatePack, trailIntensity, mobileSparkCount,
} from '../src/dungeon/skill_vfx_v43_pack.js';

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL', n); } };
const eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), `${n} (${JSON.stringify(a)} != ${JSON.stringify(b)})`);

eq(SKILLS.length, 16, '총 16종');
eq(CLASS_ORDER, ['warrior', 'archer', 'mage', 'assassin'], '4직업 순서');
eq(VFX_CLASSES.warrior.ko, '화염', '전사 화염');
eq(VFX_CLASSES.archer.ko, '냉기', '궁수 냉기');
eq(VFX_CLASSES.mage.ko, '아케인', '마법사 아케인');
eq(VFX_CLASSES.assassin.ko, '암흑', '암살자 암흑');
eq(ENGINE_VFX.trailColumns, 44, 'trail 44열');
eq(ENGINE_VFX.trailFadePow, 2.15, 'pow 2.15');
eq(ENGINE_VFX.waveLayers, 3, 'wave 3겹');
eq(ENGINE_VFX.sparkMax, 128, 'spark 128 상한');
eq(ENGINE_VFX.bloomMobileScale, 1 / 6, '모바일 블룸 1/6');
eq(VERIFICATION_LEVELS.dataDefinition, 'verified-by-qa', '검증 수준');
eq(VERIFICATION_LEVELS.render, 'unverified', '렌더 미검증');
eq(VERIFICATION_LEVELS.numbersAreHypotheses, true, '숫자 가설');

const pack = validatePack();
ok(pack.ok, `팩 검증 (${pack.errors.join(',')})`);

for (const cls of CLASS_ORDER) {
  const list = skillsOfClass(cls);
  eq(list.length, 4, `${cls} 4스킬`);
  ok(list.every((s) => s.element === VFX_CLASSES[cls].element), `${cls} 속성 일치`);
}
eq(skillsOfClass('nope').length, 0, '없는 직업 빈 배열');
eq(skillsOfClass(null).length, 0, 'null 직업 빈 배열');

for (const s of SKILLS) {
  ok(validateSkill(s).ok, `${s.id} 검증`);
  ok(s.trail.columns <= 44, `${s.id} trail 상한`);
  ok(s.wave.layers <= 3, `${s.id} wave 겹 상한`);
  ok(s.sparks.count <= 128, `${s.id} spark 상한`);
  ok(s.bloom >= 0 && s.bloom <= 1, `${s.id} bloom 범위`);
  eq(s.mobile.resScale, 1 / 6, `${s.id} 모바일 해상도`);
  ok(Object.isFrozen(s) && Object.isFrozen(s.trail), `${s.id} 동결`);
  eq(getSkill(s.id), s, `${s.id} 조회`);
  const mc = mobileSparkCount(s);
  ok(Number.isInteger(mc) && mc <= s.sparks.count && mc <= 128, `${s.id} 모바일 스파크`);
  eq(trailIntensity(s, 0), 1, `${s.id} 궤적 시작 강도 1`);
  eq(trailIntensity(s, s.trail.lifeSec), 0, `${s.id} 궤적 종료 강도 0`);
  const mid = trailIntensity(s, s.trail.lifeSec / 2);
  ok(mid > 0 && mid < 0.5, `${s.id} pow 소멸 중간값`);
}

// fail-closed 반례
const base = JSON.parse(JSON.stringify(SKILLS[0]));
const bad = (mut, name) => { const c = JSON.parse(JSON.stringify(base)); mut(c); ok(!validateSkill(c).ok, name); };
bad((c) => { c.trail.columns = 45; }, 'trail 45열 거부');
bad((c) => { c.wave.layers = 4; }, 'wave 4겹 거부');
bad((c) => { c.sparks.count = 129; }, 'spark 129 거부');
bad((c) => { c.bloom = 1.01; }, 'bloom>1 거부');
bad((c) => { c.element = 'frost'; }, '속성 불일치 거부');
bad((c) => { c.class = 'paladin'; }, '없는 직업 거부');
bad((c) => { c.mobile.resScale = 0.5; }, '모바일 해상도 규격 외 거부');
bad((c) => { c.timing.activeSec = 0; }, 'active 0 거부');
bad((c) => { c.trail.lifeSec = NaN; }, 'NaN 거부');
bad((c) => { delete c.sparks; }, 'sparks 누락 거부');
ok(!validateSkill(null).ok, 'null 거부');
ok(!validateSkill([]).ok, '배열 거부');
eq(getSkill('nope'), null, '없는 스킬 null');
eq(getSkill(42), null, '숫자 id null');
eq(trailIntensity(null, 0), null, '오염 스킬 강도 null');
eq(trailIntensity(SKILLS[0], -1), null, '음수 age null');
eq(mobileSparkCount({}), null, '오염 스킬 모바일 null');

console.log(`KK2 QA ${pass}/${pass + fail} PASS`);
if (fail) process.exit(1);
