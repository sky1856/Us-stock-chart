// LL2 QA — weather_lighting_v43 데이터 정의 정합성만 검증한다.
// 실제 파티클/조명 렌더·구역 전환·실기기 프레임은 범위 밖(미검증).
// 실행: node medieval-guild/qa/test_weather_lighting_v43.js
import {
  PRESETS, ZONE_ORDER, ZONES, PARTICLE_KINDS, STD_CODES, MOBILE_BUDGET,
  VERIFICATION_LEVELS, getPreset, presetsOfKind, mobileParticleCount,
  mobileTotalParticles, sampleParticleOffset, blendPresets,
  validatePreset, validatePack,
} from '../src/dungeon/weather_lighting_v43.js';

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL', n); } };
const eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), `${n} (${JSON.stringify(a)} != ${JSON.stringify(b)})`);
const clone = (v) => JSON.parse(JSON.stringify(v));

eq(PRESETS.length, 5, '구역 5종');
eq(ZONE_ORDER, ['arden_keep', 'field', 'crypt', 'corridor', 'abyss'], '구역 순서');
eq(PARTICLE_KINDS, ['rain', 'embers', 'low_fog'], '파티클 3종');
eq(STD_CODES.length, 8, 'STD 코드 8종');
ok(STD_CODES.includes('WET_COBBLE'), 'WET_COBBLE 포함');
eq(VERIFICATION_LEVELS.dataDefinition, 'verified-by-qa', '검증 수준');
eq(VERIFICATION_LEVELS.render, 'unverified', '렌더 미검증');
eq(VERIFICATION_LEVELS.numbersAreHypotheses, true, '숫자 가설');
eq(ZONES.arden_keep.ko, '아르덴 성 거점', '거점 이름');
eq(ZONES.corridor.ko, '피의 회랑', '회랑 이름');

const pack = validatePack();
ok(pack.ok, `팩 검증 (${pack.errors.join(',')})`);

for (const p of PRESETS) {
  ok(validatePreset(p).ok, `${p.id} 검증`);
  ok(getPreset(p.id) === p, `${p.id} 조회 동일 객체`);
  const total = mobileTotalParticles(p);
  ok(total !== null && total <= MOBILE_BUDGET.maxParticlesPerZone, `${p.id} 모바일 예산`);
  ok(p.budget.drawCalls <= MOBILE_BUDGET.maxDrawCallsPerZone, `${p.id} 드로우콜 예산`);
  ok(p.fog.farM > p.fog.nearM, `${p.id} 안개 거리`);
  for (const kind of PARTICLE_KINDS) {
    const n = mobileParticleCount(p, kind);
    ok(n !== null && n <= p.particles[kind].count, `${p.id}.${kind} 모바일 수`);
  }
}

// 구역 특성: 거점/필드는 비, 심연은 불티 최다·화로 비중 최대
ok(getPreset('arden_keep').particles.rain.count > 0, '거점 빗줄기');
ok(getPreset('field').particles.rain.count > getPreset('arden_keep').particles.rain.count, '필드 비 더 많음');
eq(getPreset('crypt').particles.rain.count, 0, '지하묘지 비 없음');
ok(getPreset('abyss').particles.embers.count > getPreset('corridor').particles.embers.count, '심연 불티 최다');
ok(getPreset('abyss').lighting.hearthWarmth > getPreset('field').lighting.hearthWarmth, '심연 화로 대비 최대');
eq(getPreset('arden_keep').wetGround.stdCode, 'WET_COBBLE', '거점 젖은 바닥');
eq(presetsOfKind('dungeon').length, 3, '던전 구역 3종');
eq(presetsOfKind('hub').length, 1, '거점 1종');

// 결정론 표본
const a1 = sampleParticleOffset(getPreset('field'), 'rain', 1.5, 0.25);
const a2 = sampleParticleOffset(getPreset('field'), 'rain', 1.5, 0.25);
eq(a1, a2, '결정론 동일 결과');
ok(a1.y < 0, '빗줄기 낙하');
ok(sampleParticleOffset(getPreset('abyss'), 'embers', 2, 0).y > 0, '불티 상승');
eq(sampleParticleOffset(getPreset('field'), 'low_fog', 0, 0).y, 0, '안개 수직 이동 없음');

// 보간
const blended = blendPresets(getPreset('arden_keep'), getPreset('field'), 0.5);
ok(blended !== null && validatePreset(blended).ok, '보간 결과 유효');
eq(blendPresets(getPreset('arden_keep'), getPreset('field'), 0).particles.rain.count,
  getPreset('arden_keep').particles.rain.count, 'alpha 0 시작점');
eq(blendPresets(getPreset('arden_keep'), getPreset('field'), 1).particles.rain.count,
  getPreset('field').particles.rain.count, 'alpha 1 끝점');

// 닷 반례 회귀: 유효 프리셋 보간에서 count가 0으로 반올림되면 opacity도 0이어야
// zero-count 규칙에 걸려 null이 되지 않는다 (양방향 경계 alpha).
const fc = blendPresets(getPreset('field'), getPreset('crypt'), 0.01);
ok(fc !== null, 'field→crypt 0.01 null 아님');
ok(fc !== null && validatePreset(fc).ok, 'field→crypt 0.01 유효');
eq(fc?.particles.embers.count, 0, 'field→crypt 0.01 embers count 0');
eq(fc?.particles.embers.opacity, 0, 'field→crypt 0.01 embers opacity 0');
const cf = blendPresets(getPreset('crypt'), getPreset('field'), 0.99);
ok(cf !== null, 'crypt→field 0.99 null 아님');
ok(cf !== null && validatePreset(cf).ok, 'crypt→field 0.99 유효');
eq(cf?.particles.embers.count, 0, 'crypt→field 0.99 embers count 0');
eq(cf?.particles.embers.opacity, 0, 'crypt→field 0.99 embers opacity 0');
// 전 구역 쌍 경계 alpha에서도 count 0인 종류는 opacity 0, 결과 유효
for (const a of PRESETS) for (const b of PRESETS) for (const alpha of [0.01, 0.5, 0.99]) {
  const r = blendPresets(a, b, alpha);
  ok(r !== null && validatePreset(r).ok, `보간 ${a.id}→${b.id} ${alpha} 유효`);
  for (const kind of PARTICLE_KINDS) {
    if (r?.particles[kind].count === 0) {
      eq(r.particles[kind].opacity, 0, `보간 ${a.id}→${b.id} ${alpha} ${kind} count0 opacity0`);
    }
  }
}

// ---- 오염 입력 fail-closed 반례 ----
eq(getPreset(null), null, 'null id');
eq(getPreset(undefined), null, 'undefined id');
eq(getPreset(42), null, '숫자 id');
eq(getPreset('nope'), null, '없는 구역');
eq(presetsOfKind(null).length, 0, 'null kind');
eq(mobileParticleCount(null, 'rain'), null, 'null 프리셋 모바일 수');
eq(mobileParticleCount(getPreset('field'), null), null, 'null 파티클 종류');
eq(mobileParticleCount(getPreset('field'), 'snow'), null, '없는 파티클 종류');
eq(mobileTotalParticles(null), null, 'null 총합');
eq(mobileTotalParticles({ particles: null }), null, 'particles null 총합');
eq(mobileTotalParticles({ particles: { rain: null, embers: null, low_fog: null } }), null, '종류 null 총합');

eq(sampleParticleOffset(null, 'rain', 1), null, 'null 프리셋 표본');
eq(sampleParticleOffset(getPreset('field'), 'rain', Number.MAX_VALUE), null, 'MAX_VALUE t 비유한 거부');
eq(sampleParticleOffset(getPreset('field'), 'rain', NaN), null, 'NaN t');
eq(sampleParticleOffset(getPreset('field'), 'rain', Infinity), null, 'Infinity t');
eq(sampleParticleOffset(getPreset('field'), 'rain', -1), null, '음수 t');
eq(sampleParticleOffset(getPreset('field'), 'rain', '1'), null, '문자열 t');
eq(sampleParticleOffset(getPreset('field'), 'rain', 1, NaN), null, 'NaN seed');
eq(sampleParticleOffset(getPreset('field'), null, 1), null, 'null 종류 표본');

eq(blendPresets(null, getPreset('field'), 0.5), null, 'null 보간 a');
eq(blendPresets(getPreset('field'), undefined, 0.5), null, 'undefined 보간 b');
eq(blendPresets(getPreset('field'), getPreset('abyss'), NaN), null, 'NaN alpha');
eq(blendPresets(getPreset('field'), getPreset('abyss'), -0.1), null, '범위 밖 alpha 하한');
eq(blendPresets(getPreset('field'), getPreset('abyss'), 1.1), null, '범위 밖 alpha 상한');
eq(blendPresets(getPreset('field'), getPreset('abyss'), '0.5'), null, '문자열 alpha');

ok(!validatePreset(null).ok, 'null 프리셋 거부');
ok(!validatePreset(undefined).ok, 'undefined 프리셋 거부');
ok(!validatePreset([]).ok, '배열 프리셋 거부');
ok(!validatePreset('field').ok, '문자열 프리셋 거부');
ok(!validatePreset({}).ok, '빈 객체 거부');

const bad1 = clone(getPreset('field')); bad1.particles = [null, null, null];
ok(!validatePreset(bad1).ok, 'particles 배열 거부');
const bad2 = clone(getPreset('field')); bad2.particles.rain = null;
ok(!validatePreset(bad2).ok, 'rain null 거부');
const bad3 = clone(getPreset('field')); bad3.particles.snow = { count: 1 };
ok(!validatePreset(bad3).ok, '알 수 없는 파티클 종류 거부');
const bad4 = clone(getPreset('field')); bad4.particles.rain.count = NaN;
ok(!validatePreset(bad4).ok, 'NaN count 거부');
const bad5 = clone(getPreset('field')); bad5.particles.rain.count = 1.5;
ok(!validatePreset(bad5).ok, '소수 count 거부');
const bad6 = clone(getPreset('field')); bad6.particles.rain.opacity = 2;
ok(!validatePreset(bad6).ok, '범위 밖 opacity 거부');
const bad7 = clone(getPreset('field')); bad7.particles.rain.color = 'red';
ok(!validatePreset(bad7).ok, '잘못된 색상 거부');
const bad8 = clone(getPreset('crypt')); bad8.particles.rain.opacity = 0.5;
ok(!validatePreset(bad8).ok, 'count 0인데 opacity 거부');
const bad9 = clone(getPreset('field')); bad9.lighting.key = null;
ok(!validatePreset(bad9).ok, 'key null 거부');
const bad10 = clone(getPreset('field')); bad10.lighting.hearthWarmth = Infinity;
ok(!validatePreset(bad10).ok, 'Infinity hearthWarmth 거부');
const bad11 = clone(getPreset('field')); bad11.fog.farM = bad11.fog.nearM;
ok(!validatePreset(bad11).ok, 'fog far<=near 거부');
const bad12 = clone(getPreset('field')); bad12.wetGround.stdCode = 'PLASTIC';
ok(!validatePreset(bad12).ok, '알 수 없는 STD 코드 거부');
const bad13 = clone(getPreset('field')); bad13.wetGround.reflectStrength = 0.9; bad13.wetGround.roughness = 0.9;
ok(!validatePreset(bad13).ok, '반사-거칠기 충돌 거부');
const bad14 = clone(getPreset('field')); bad14.wind.dirDeg = 720;
ok(!validatePreset(bad14).ok, '범위 밖 풍향 거부');
const bad15 = clone(getPreset('field')); bad15.budget.drawCalls = 99;
ok(!validatePreset(bad15).ok, '드로우콜 예산 초과 거부');
const bad16 = clone(getPreset('field')); bad16.particles.rain.count = 100000; bad16.particles.rain.mobileScale = 1;
ok(!validatePreset(bad16).ok, '모바일 파티클 예산 초과 거부');
const bad17 = clone(getPreset('field')); bad17.kind = 'hub';
ok(!validatePreset(bad17).ok, 'kind 불일치 거부');
const bad18 = clone(getPreset('field')); delete bad18.transitionSec;
ok(!validatePreset(bad18).ok, 'transitionSec 누락 거부');

// 팩 반례: sparse / 비배열 / 중복 / 누락 / null 원소
const sparse = clone(PRESETS); delete sparse[1];
ok(!validatePack(sparse).ok, 'sparse 팩 거부');
ok(!validatePack(null).ok, 'null 팩 거부');
ok(!validatePack('x').ok, '문자열 팩 거부');
ok(!validatePack({}).ok, '객체 팩 거부');
const dup = clone(PRESETS); dup[1] = clone(dup[0]);
ok(!validatePack(dup).ok, '중복 id 팩 거부');
ok(!validatePack(clone(PRESETS).slice(0, 4)).ok, '구역 누락 팩 거부');
const withNull = clone(PRESETS); withNull[2] = null;
ok(!validatePack(withNull).ok, 'null 원소 팩 거부');
const withUndef = clone(PRESETS); withUndef[0] = undefined;
ok(!validatePack(withUndef).ok, 'undefined 원소 팩 거부');

console.log(`LL2 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
