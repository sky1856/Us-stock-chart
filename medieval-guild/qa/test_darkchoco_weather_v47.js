// test_darkchoco_weather_v47.js — 《다크 솔트》 다크초코 3D 엔진 v4.7 「날씨(높이 안개·비/파문·눈) · 환경음」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_weather_v47.js
//
//  · 실제 THREE r147(three.min.js) 로 createWeatherSystem 을 검증
//    - 높이 안개 레이어 6장 · y < 3.2m 하드 상한 · fbm 도메인 워프 셰이더 소스
//    - 비 1드로우콜 InstancedBufferGeometry 대각선 빗줄기(aBase/aParams·슬랜트·낙하 애니메이션)
//    - 바닥 빗물 파문 1드로우콜 InstancedMesh(원형 링·팽창/페이드·사이클 재배치)
//    - 눈 1드로우콜 InstancedBufferGeometry 회전/선회 눈송이(sin/cos 횡풍·뷰공간 스핀) + 찬 공기 틴트
//    - 프리셋 5종(clear/mist/rain/storm/snow) · setWeather 크로스페이드 · setFog · setWetCallback · setCenter
//    - update(dt, cameraTargetXZ) 유효성 가드 · dt 클램프 · 결정론 · dispose 멱등
//  · createAmbientSoundscape — Web Audio 미지원(Node) 안전 폴백 + mock AudioContext 로
//    unlock/AudioContext 생성·resume · 레이어 게인 크로스페이드 · 빗방울/천둥 버스트 · 제스처 1회 unlock · dispose 멱등
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  MODULE_ID, MODULE_VERSION, WEATHER_KEYS, WEATHER_PRESETS, DEFAULT_WEATHER, WEATHER_DEFAULTS,
  FOG_HEIGHT_MAX, FOG_LAYER_MAX_Y, FADE_DEFAULT, FADE_RANGE, MAX_DT, RIPPLE_RATE_SCALE, WET_EPS,
  AUDIO_LAYER_KEYS, AUDIO_DEFAULTS, MAX_AUDIO_DT, SHADER_SOURCES,
  fogLayerHeights, resolveWeatherMix, blendWeatherMix, cloneWeatherMix,
  normalizeWeatherOptions, createWeatherSystem,
  resolveAudioMix, blendAudioMix, normalizeAudioOptions,
  createAmbientSoundscape, bindAmbientGestureUnlock,
} from '../src/dungeon/darkchoco_weather_v47.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const allFinite = (obj, depth = 0) => {
  if (typeof obj === 'number') return Number.isFinite(obj);
  if (obj === null || typeof obj !== 'object' || depth > 5) return true;
  for (const k of Object.keys(obj)) if (!allFinite(obj[k], depth + 1)) return false;
  return true;
};
const throws = (fn, Type) => { try { fn(); return false; } catch (e) { return !Type || e instanceof Type; } };

/* ════════════════ 1. 정적 규율 · 상수 ════════════════ */
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_weather_v47.js', import.meta.url), 'utf8');
check('r147 vendor 로드(REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 직접 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: 상대경로 밖 import 없음', !/from\s+['"][^.'"]/.test(SOURCE));
check('소스: 외부 리소스(fetch/XHR/Image/Audio 파일) 없음', !/fetch\(|XMLHttpRequest|new Audio\(|\.mp3|\.ogg|\.wav|\.png|\.jpg/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_weather_v47');
check('MODULE_VERSION', MODULE_VERSION === '47.0.0');
check('WEATHER_KEYS 5종', WEATHER_KEYS.length === 5 && WEATHER_KEYS.join(',') === 'clear,mist,rain,storm,snow' && Object.isFrozen(WEATHER_KEYS));
check('DEFAULT_WEATHER clear', DEFAULT_WEATHER === 'clear');
check('프리셋 전부 동결 + audio 동결', WEATHER_KEYS.every((k) => Object.isFrozen(WEATHER_PRESETS[k]) && Object.isFrozen(WEATHER_PRESETS[k].audio))
  && Object.isFrozen(WEATHER_PRESETS));
check('FOG_HEIGHT_MAX 3.2 · FOG_LAYER_MAX_Y < 3.2', FOG_HEIGHT_MAX === 3.2 && FOG_LAYER_MAX_Y < FOG_HEIGHT_MAX);
check('WEATHER_DEFAULTS 동결', Object.isFrozen(WEATHER_DEFAULTS) && WEATHER_DEFAULTS.fogLayers === 6 && WEATHER_DEFAULTS.seed === 4707);
check('FADE_DEFAULT 2.5 · FADE_RANGE 0..30 · MAX_DT 0.25', FADE_DEFAULT === 2.5 && FADE_RANGE[0] === 0 && FADE_RANGE[1] === 30 && MAX_DT === 0.25);
check('AUDIO_LAYER_KEYS 5종', AUDIO_LAYER_KEYS.join(',') === 'rain,wind,fire,water,thunder' && Object.isFrozen(AUDIO_LAYER_KEYS));
check('AUDIO_DEFAULTS', AUDIO_DEFAULTS.masterVolume === 0.7 && AUDIO_DEFAULTS.fadeSec === 2.5 && AUDIO_DEFAULTS.autoUnlock === true);
check('SHADER_SOURCES 8종 동결', Object.isFrozen(SHADER_SOURCES) && Object.keys(SHADER_SOURCES).length === 8
  && Object.values(SHADER_SOURCES).every((s) => typeof s === 'string' && s.length > 50));
check('셰이더: tonemapping/encodings include 4개 프래그먼트', ['fogFragment', 'rainFragment', 'rippleFragment', 'snowFragment']
  .every((k) => SHADER_SOURCES[k].includes('#include <tonemapping_fragment>') && SHADER_SOURCES[k].includes('#include <encodings_fragment>')));
check('셰이더: 안개 높이 상한 3.15 smoothstep(하드 3.2m 이하)', SHADER_SOURCES.fogFragment.includes('smoothstep(2.65, 3.15, vLayerY)'));
check('셰이더: 파문 instanceMatrix 사용', SHADER_SOURCES.rippleVertex.includes('instanceMatrix'));
check('셰이더: 눈 회전(sin/cos 스핀) · 횡풍(sin/cos)', SHADER_SOURCES.snowVertex.includes('cos(rot)') && SHADER_SOURCES.snowVertex.includes('sin(uTime * sw + ph)'));
check('셰이더: 빗줄기 대각선 슬랜트(uWind * uSlant)', SHADER_SOURCES.rainVertex.includes('uWind.x * uSlant'));

/* ════════════════ 2. 프리셋 · resolve · blend (순수) ════════════════ */
{
  for (const k of WEATHER_KEYS) {
    const P = WEATHER_PRESETS[k];
    check('프리셋 ' + k + ': 필수 필드', typeof P.ko === 'string' && /^#[0-9a-f]{6}$/i.test(P.fogColor) && /^#[0-9a-f]{6}$/i.test(P.key)
      && P.fogHeight > 0 && P.fogHeight <= FOG_HEIGHT_MAX && P.fogDensity >= 0 && P.wetness >= 0 && P.wetness <= 1);
    const m = resolveWeatherMix(k);
    check('resolveWeatherMix(' + k + ') 유한 · 동결', !!m && Object.isFrozen(m) && allFinite(m));
  }
  check('clear: 비/눈/파문 0 · fogDensity 낮음', resolveWeatherMix('clear').rainOpacity === 0 && resolveWeatherMix('clear').snowOpacity === 0
    && resolveWeatherMix('clear').rippleOpacity === 0 && resolveWeatherMix('clear').fogDensity < 0.2);
  check('mist: 짙은 안개 fogDensity 0.95 · fogHeight 2.7 · 비/눈 0', resolveWeatherMix('mist').fogDensity === 0.95
    && resolveWeatherMix('mist').fogHeight === 2.7 && resolveWeatherMix('mist').rainOpacity === 0 && resolveWeatherMix('mist').snowOpacity === 0);
  check('rain: 비·파문 켜짐 · 눈 0 · 젖은 지면 0.86', resolveWeatherMix('rain').rainOpacity > 0.5
    && resolveWeatherMix('rain').rippleOpacity > 0.5 && resolveWeatherMix('rain').snowOpacity === 0 && resolveWeatherMix('rain').wetness > 0.8);
  check('storm: 최대 비·파문·바람·틴트 · 천둥', resolveWeatherMix('storm').rainOpacity === 1 && resolveWeatherMix('storm').windStrength === 1
    && resolveWeatherMix('storm').audioThunder > 0.5 && resolveWeatherMix('storm').puddle > resolveWeatherMix('rain').puddle);
  check('snow: 눈 켜짐 · 비/파문 0 · 찬 공기 틴트 높음', resolveWeatherMix('snow').snowOpacity > 0.9
    && resolveWeatherMix('snow').rainOpacity === 0 && resolveWeatherMix('snow').tintStrength > 0.6);
  check('resolveWeatherMix 알 수 없음 → null', resolveWeatherMix('hail') === null && resolveWeatherMix(null) === null && resolveWeatherMix('__proto__') === null);
  check('fogHeight 프리셋 전부 ≤ 3.2', WEATHER_KEYS.every((k) => WEATHER_PRESETS[k].fogHeight <= FOG_HEIGHT_MAX));

  const a = resolveWeatherMix('clear');
  const b = resolveWeatherMix('storm');
  const mid = blendWeatherMix(a, b, 0.5);
  check('blendWeatherMix 0.5 중간값', !!mid && near(mid.rainOpacity, 0.5) && near(mid.wetness, 0.52) && near(mid.fogHeight, (1.1 + 2.95) / 2));
  check('blendWeatherMix t=0/1 양 끝', near(blendWeatherMix(a, b, 0).rainOpacity, a.rainOpacity) && near(blendWeatherMix(a, b, 1).rainOpacity, b.rainOpacity));
  check('blendWeatherMix 색 보간(배열 3)', Array.isArray(mid.fogColor) && mid.fogColor.length === 3 && allFinite(mid.fogColor));
  check('blendWeatherMix 범위 밖/오염 → null', blendWeatherMix(a, b, -0.01) === null && blendWeatherMix(a, b, 1.01) === null
    && blendWeatherMix(a, b, NaN) === null && blendWeatherMix(a, null, 0.5) === null);
  const cloned = cloneWeatherMix(a);
  cloned.fogColor[0] = 99;
  check('cloneWeatherMix 색 배열 분리 복사', a.fogColor[0] !== 99);
}

/* ════════════════ 3. fogLayerHeights ════════════════ */
{
  const h6 = fogLayerHeights(6);
  check('fogLayerHeights(6): 6장 · 단조 증가 · 0.14 < y < 3.2', h6.length === 6 && h6.every((y, i) => i === 0 || y > h6[i - 1])
    && h6[0] > 0.14 && h6[5] < FOG_HEIGHT_MAX && h6[5] <= FOG_LAYER_MAX_Y + 1e-9);
  for (const n of [2, 3, 10]) {
    const h = fogLayerHeights(n);
    check('fogLayerHeights(' + n + ') 상한 이내', h.length === n && h.every((y) => y > 0 && y < FOG_HEIGHT_MAX));
  }
}

/* ════════════════ 4. normalizeWeatherOptions (fail-closed) ════════════════ */
{
  const d = normalizeWeatherOptions();
  check('기본 옵션', d.preset === 'clear' && d.seed === 4707 && d.area === 17 && d.ceiling === 16 && d.fogSize === 46
    && d.fogLayers === 6 && d.rainCount === 1400 && d.rippleCount === 260 && d.snowCount === 900 && d.autoAdd === true && d.onWetGround === null);
  const c = normalizeWeatherOptions({ preset: 'snow', center: { x: 3, z: -4 }, fogHeight: 3.2, fogDensity: 1.4, autoAdd: false });
  check('커스텀 옵션 정규화', c.preset === 'snow' && c.center[0] === 3 && c.center[1] === -4 && c.fogHeight === 3.2 && c.fogDensity === 1.4 && c.autoAdd === false);
  check('알 수 없는 preset → RangeError', throws(() => normalizeWeatherOptions({ preset: 'hail' }), RangeError));
  check('알 수 없는 옵션 → TypeError', throws(() => normalizeWeatherOptions({ foo: 1 }), TypeError));
  check('fogHeight > 3.2 → RangeError', throws(() => normalizeWeatherOptions({ fogHeight: 3.21 }), RangeError));
  check('fogHeight < 0.2 → RangeError', throws(() => normalizeWeatherOptions({ fogHeight: 0.1 }), RangeError));
  check('fogDensity > 2 → RangeError', throws(() => normalizeWeatherOptions({ fogDensity: 2.5 }), RangeError));
  check('음수 rainCount → RangeError', throws(() => normalizeWeatherOptions({ rainCount: -1 }), RangeError));
  check('비정수 fogLayers → RangeError', throws(() => normalizeWeatherOptions({ fogLayers: 2.5 }), RangeError));
  check('fogLayers 범위 1/11 → RangeError', throws(() => normalizeWeatherOptions({ fogLayers: 1 }), RangeError)
    && throws(() => normalizeWeatherOptions({ fogLayers: 11 }), RangeError));
  check('잘못된 fogColor → TypeError', throws(() => normalizeWeatherOptions({ fogColor: 'red' }), TypeError));
  check('center 길이 1 → TypeError', throws(() => normalizeWeatherOptions({ center: [1] }), TypeError));
  check('중심 비유한 → TypeError', throws(() => normalizeWeatherOptions({ center: [NaN, 0] }), TypeError));
  check('onWetGround 비함수 → TypeError', throws(() => normalizeWeatherOptions({ onWetGround: 1 }), TypeError));
  check('null 옵션 → TypeError', throws(() => normalizeWeatherOptions(null), TypeError));
}

/* ════════════════ 5. createWeatherSystem (실제 THREE r147) ════════════════ */
{
  check('THREE 없이 호출 → TypeError', throws(() => createWeatherSystem(null, new THREE.Scene()), TypeError));
  const scene0 = new THREE.Scene();
  check('scene 없이 호출 → TypeError', throws(() => createWeatherSystem(THREE, null), TypeError));
  check('기존 group 없는 scene — 자동 add 안 함(throw 아님)', (() => {
    try { createWeatherSystem(THREE, scene0, { autoAdd: false, rainCount: 4, rippleCount: 4, snowCount: 4, fogLayers: 2 }); return scene0.children.length === 0; }
    catch (e) { return false; }
  })());
}

const sceneMist = new THREE.Scene();
const wetEvents = [];
let w = null;
{
  w = createWeatherSystem(THREE, sceneMist, {
    preset: 'mist', seed: 123, center: [2, -3],
    onWetGround: (p) => wetEvents.push(p),
  });
  check('handle kind/id/version/preset', w.kind === 'weather' && w.moduleId === MODULE_ID && w.moduleVersion === MODULE_VERSION && w.preset === 'mist');
  check('scene 에 group 추가', sceneMist.children.includes(w.group) && w.group.name === 'v47_weather_mist');
  check('stats: fog 6 · rain 1400 · ripple 260 · snow 900', w.stats.fogLayers === 6 && w.stats.rainInstances === 1400
    && w.stats.rippleInstances === 260 && w.stats.snowInstances === 900);
  check('stats: drawCalls = 6+1+1+1 = 9', w.stats.drawCalls === 9);
  check('stats: fogMaxLayerY < 3.2', w.stats.fogMaxLayerY > 2.5 && w.stats.fogMaxLayerY < FOG_HEIGHT_MAX);
  check('stats 동결', Object.isFrozen(w.stats));

  // 높이 안개
  check('안개 레이어 6장 · Mesh · 공유 ShaderMaterial', w.meshes.fog.length === 6 && w.meshes.fog.every((m) => m.isMesh && m.material === w.meshes.fog[0].material));
  check('안개 레이어 전부 y < 3.2m · 지면 근처', w.meshes.fog.every((m) => m.position.y > 0.1 && m.position.y < FOG_HEIGHT_MAX)
    && w.meshes.fog[0].position.y < 0.5 && w.meshes.fog[5].position.y > 2.0);
  check('안개 머티리얼 transparent · depthWrite false · DoubleSide', w.meshes.fog[0].material.transparent === true
    && w.meshes.fog[0].material.depthWrite === false && w.meshes.fog[0].material.side === THREE.DoubleSide);
  check('안개 유니폼: mist fogDensity 0.95 · fogHeight 2.7', near(w.uniforms.fog.uFogDensity.value, 0.95) && near(w.uniforms.fog.uFogHeight.value, 2.7));

  // 비
  const rain = w.meshes.rain;
  check('비: 1드로우콜 InstancedBufferGeometry · instanceCount 1400', rain && rain.isMesh && rain.geometry.isInstancedBufferGeometry === true && rain.geometry.instanceCount === 1400);
  check('비: aBase(3)/aParams(4) InstancedBufferAttribute', rain.geometry.attributes.aBase.isInstancedBufferAttribute === true
    && rain.geometry.attributes.aBase.itemSize === 3 && rain.geometry.attributes.aBase.count === 1400
    && rain.geometry.attributes.aParams.isInstancedBufferAttribute === true && rain.geometry.attributes.aParams.itemSize === 4);
  check('비: aBase 범위 area(17) 안', (() => {
    const arr = rain.geometry.attributes.aBase.array;
    for (let i = 0; i < 1400; i += 1) {
      if (Math.abs(arr[i * 3]) > 17.0001 || Math.abs(arr[i * 3 + 1]) > 17.0001) return false;
      if (arr[i * 3 + 2] < 0 || arr[i * 3 + 2] > 1) return false;
    }
    return true;
  })());
  check('비: transparent · depthWrite false · frustumCulled false', rain.material.transparent === true && rain.material.depthWrite === false && rain.frustumCulled === false);
  check('비: mist 에서 숨김(opacity 0)', rain.visible === false && near(w.uniforms.rain.uOpacity.value, 0));

  // 파문
  const rip = w.meshes.ripple;
  check('파문: THREE.InstancedMesh · count 260', rip && rip.isInstancedMesh === true && rip.count === 260);
  check('파문: aRand(4) InstancedBufferAttribute', rip.geometry.attributes.aRand.isInstancedBufferAttribute === true && rip.geometry.attributes.aRand.itemSize === 4
    && rip.geometry.attributes.aRand.count === 260);
  check('파문: 지면 위(y=0.03) · transparent · frustumCulled false', near(rip.position.y, 0.03) && rip.material.transparent === true && rip.material.depthWrite === false && rip.frustumCulled === false);
  check('파문: mist 에서 숨김', rip.visible === false);
  check('파문: instanceMatrix 260개', rip.instanceMatrix.count === 260);

  // 눈
  const snow = w.meshes.snow;
  check('눈: 1드로우콜 InstancedBufferGeometry · instanceCount 900', snow && snow.geometry.isInstancedBufferGeometry === true && snow.geometry.instanceCount === 900);
  check('눈: aBase/aParams InstancedBufferAttribute', snow.geometry.attributes.aBase.isInstancedBufferAttribute === true && snow.geometry.attributes.aParams.isInstancedBufferAttribute === true);
  check('눈: mist 에서 숨김', snow.visible === false && near(w.uniforms.snow.uOpacity.value, 0));
  check('찬 공기 틴트 유니폼(mist 0.25)', near(w.uniforms.fog.uTintStrength.value, 0.25));

  // 초기 콜백
  check('onWetGround 초기 1회 발화 · payload 동결 · mist wetness 0.34', wetEvents.length >= 1 && Object.isFrozen(wetEvents[0])
    && near(wetEvents[0].wetness, 0.34) && near(wetEvents[0].puddle, 0.08) && near(wetEvents[0].gloss, 0.30) && wetEvents[0].preset === 'mist');
  check('getWetGround() mist', near(w.getWetGround().wetness, 0.34) && w.getWetGround().preset === 'mist');

  // 중심 반영
  check('초기 중심 [2,-3] → fogGroup 위치 · rain uCenter', near(w.fogGroup.position.x, 2) && near(w.fogGroup.position.z, -3)
    && near(w.uniforms.rain.uCenter.value[0], 2) && near(w.uniforms.rain.uCenter.value[2], -3) && near(w.uniforms.snow.uCenter.value[1], 0));

  // update 유효성 가드
  const t0 = w.getTime();
  check('update(NaN) / update(-1) / update(Infinity) 무시', w.update(NaN) === t0 && w.update(-1) === t0 && w.update(Infinity) === t0 && w.getTime() === t0);
  check('update(0) 시간 변화 없음', w.update(0) === t0);
  check('update(100) dt 0.25 클램프', near(w.update(100), MAX_DT));
  check('update(0.05, [5,-6]) 중심 이동', near(w.update(0.05, [5, -6]), MAX_DT + 0.05) && near(w.fogGroup.position.x, 5) && near(w.fogGroup.position.z, -6)
    && near(w.uniforms.rain.uCenter.value[0], 5) && near(w.getState().center[1], -6));
  check('update(0.05, {x:-1, z:2}) 객체 중심 이동', near(w.update(0.05, { x: -1, z: 2 }), MAX_DT + 0.1) && near(w.getState().center[0], -1) && near(w.getState().center[1], 2));
  check('update(0.05, [NaN, 3]) 잘못된 중심 무시', near(w.update(0.05, [NaN, 3]), MAX_DT + 0.15) && near(w.getState().center[0], -1));
  check('setCenter(4, 4) / setCenter(NaN) false', w.setCenter(4, 4) === true && near(w.getState().center[0], 4) && w.setCenter(NaN, 0) === false && near(w.getState().center[0], 4));
  w.setCenter(0, 0);
}

/* ════════════════ 6. setWeather 크로스페이드 · 파문 재배치 · 콜백 ════════════════ */
{
  // 비 프리셋으로 크로스페이드
  wetEvents.length = 0;
  check('setWeather 알 수 없음 → false', w.setWeather('hail') === false && w.getWeather() === 'mist');
  check('setWeather 음수/NaN fade → false', w.setWeather('rain', -1) === false && w.setWeather('rain', NaN) === false && w.getWeather() === 'mist');
  check('setWeather(null) → false', w.setWeather(null) === false);
  check('setWeather("rain", 1) → true · 전이 시작', w.setWeather('rain', 1) === true && w.getWeather() === 'rain' && w.getState().transitioning === true);
  w.update(0.25);
  const half = w.getState();
  check('전이 0.25/1: rainOpacity 0 < 값 < 0.85 (smoothstep)', half.transitioning === true && half.mix.rainOpacity > 0 && half.mix.rainOpacity < 0.85);
  check('전이 중 비 메시 표시 · snow 숨김', w.meshes.rain.visible === true && w.meshes.snow.visible === false);
  check('전이 중 파문 표시 · uRate = rippleRate * RIPPLE_RATE_SCALE', w.meshes.ripple.visible === true && w.uniforms.ripple.uRate.value > 0
    && w.uniforms.ripple.uRate.value <= 1.3 * RIPPLE_RATE_SCALE);
  check('전이 중 젖은 지면 콜백 발화(증가)', wetEvents.length >= 1 && wetEvents[wetEvents.length - 1].transitioning === true
    && wetEvents[wetEvents.length - 1].wetness > 0.34);
  // 파문 인스턴스가 초기 update 로 배치됨
  const mArr = w.meshes.ripple.instanceMatrix.array;
  let nonZero = 0;
  for (let i = 0; i < 260; i += 1) if (Math.abs(mArr[i * 16 + 12]) + Math.abs(mArr[i * 16 + 14]) > 0.001) nonZero += 1;
  check('파문 인스턴스 260개 위치 배치(초기 사이클)', nonZero > 240);
  // 전이 완료까지
  for (let i = 0; i < 8; i += 1) w.update(0.1);
  const done = w.getState();
  check('전이 완료: transitioning false · rainOpacity 0.85 · preset rain', done.transitioning === false && near(done.mix.rainOpacity, 0.85) && done.preset === 'rain');
  check('비 유니폼 반영: uOpacity 0.85 · uSlant > 0 · uFallSpeed 19', near(w.uniforms.rain.uOpacity.value, 0.85) && near(w.uniforms.rain.uFallSpeed.value, 19) && w.uniforms.rain.uSlant.value > 0.1);
  check('파문 유니폼 반영: uRate 0.85 · uMaxRadius 0.62 · uOpacity 0.88', near(w.uniforms.ripple.uRate.value, 1.0 * RIPPLE_RATE_SCALE)
    && near(w.uniforms.ripple.uMaxRadius.value, 0.62) && near(w.uniforms.ripple.uOpacity.value, 0.88));
  check('전이 완료 콜백 wetness 0.86', near(w.getWetGround().wetness, 0.86) && near(w.getWetGround().puddle, 0.56) && near(w.getWetGround().gloss, 0.72));
  check('getState() mix 색은 복사본', (() => { const s = w.getState(); s.mix.fogColor[0] = 99; return w.getState().mix.fogColor[0] !== 99; })());

  // 파문 사이클 재배치 — 시간이 지나면 일부 인스턴스 위치가 바뀐다
  const before = Array.from(w.meshes.ripple.instanceMatrix.array);
  for (let i = 0; i < 20; i += 1) w.update(0.1);
  const after = Array.from(w.meshes.ripple.instanceMatrix.array);
  let changed = 0;
  for (let i = 0; i < 260; i += 1) if (before[i * 16 + 12] !== after[i * 16 + 12] || before[i * 16 + 14] !== after[i * 16 + 14]) changed += 1;
  check('파문 사이클 재배치(2초 후 위치 변경 인스턴스 존재)', changed > 50 && changed <= 260);

  // 같은 프리셋 재호출 no-op
  check('같은 프리셋 setWeather("rain", 2) → true · 전이 없음', w.setWeather('rain', 2) === true && w.getState().transitioning === false);

  // fade 0 즉시 전환 — 눈
  check('setWeather("snow", 0) 즉시', w.setWeather('snow', 0) === true && w.getState().transitioning === false && near(w.getState().mix.snowOpacity, 0.96));
  w.update(0.016);
  check('snow: snowMesh 표시 · rain/ripple 숨김 · uColor/opacity', w.meshes.snow.visible === true && w.meshes.rain.visible === false
    && w.meshes.ripple.visible === false && near(w.uniforms.snow.uOpacity.value, 0.96) && near(w.uniforms.snow.uFallSpeed.value, 1.45));
  check('snow: 찬 공기 틴트 0.72 · uTintColor 반영', near(w.uniforms.fog.uTintStrength.value, 0.72) && allFinite(w.getState().tint.color));
  check('snow: onWetGround wetness 0.42 호출', near(w.getWetGround().wetness, 0.42) && near(w.getWetGround().snow, 0.96));

  // 폭풍우 — 최대
  w.setWeather('storm', 0);
  w.update(0.016);
  check('storm: 비 1.0 · 파문 1.0 · 바람 1.0 · 틴트 0.6', near(w.uniforms.rain.uOpacity.value, 1.0) && near(w.uniforms.ripple.uOpacity.value, 1.0)
    && near(w.getState().mix.windStrength, 1.0) && near(w.uniforms.fog.uTintStrength.value, 0.6));
  check('storm: uSlant 가 rain 보다 큼(더 기울어진 빗줄기)', w.uniforms.rain.uSlant.value > 0.4);

  // clear — 비/눈/파문 모두 숨김
  w.setWeather('clear', 0);
  w.update(0.016);
  check('clear: rain/ripple/snow 모두 숨김 · fogDensity 0.10', w.meshes.rain.visible === false && w.meshes.ripple.visible === false
    && w.meshes.snow.visible === false && near(w.uniforms.fog.uFogDensity.value, 0.10));

  // setFog 오버라이드
  check('setFog 유효값 적용', w.setFog({ fogColor: '#334455', fogHeight: 3.2, fogDensity: 1.5 }) === true);
  check('setFog 반영(유니폼)', near(w.uniforms.fog.uFogDensity.value, 1.5) && near(w.uniforms.fog.uFogHeight.value, 3.2) && near(w.uniforms.fog.uFogColor.value[0], 0.0331, 0.01));
  check('setFog 잘못된 값 → false · 상태 불변', w.setFog({ fogHeight: 3.3 }) === false && w.setFog({ fogColor: 'nope' }) === false
    && w.setFog({ bogus: 1 }) === false && w.setFog(null) === false && near(w.uniforms.fog.uFogHeight.value, 3.2));
  check('setFog(null 리셋) → 프리셋 값 복원', w.setFog({ fogColor: null, fogHeight: null, fogDensity: null }) === true && near(w.uniforms.fog.uFogDensity.value, 0.10) && near(w.uniforms.fog.uFogHeight.value, 1.1));

  // 콜백 교체 · 예외 격리
  let cbCount = 0;
  check('setWetCallback(함수)', w.setWetCallback((p) => { cbCount += 1; if (p.wetness > 0) throw new Error('host'); }) === true && cbCount >= 1);
  check('호스트 콜백 예외가 update 를 깨지 않음', (() => { try { w.update(0.05); return true; } catch (e) { return false; } })());
  check('setWetCallback(null) 해제', w.setWetCallback(null) === true && w.setWetCallback(123) === false);
}

/* ════════════════ 7. 결정론 (같은 시드 = 같은 인스턴스) ════════════════ */
{
  const sA = new THREE.Scene();
  const sB = new THREE.Scene();
  const opts = { preset: 'rain', seed: 777, autoAdd: false, rainCount: 200, rippleCount: 60, snowCount: 120, fogLayers: 3 };
  const a = createWeatherSystem(THREE, sA, opts);
  const b = createWeatherSystem(THREE, sB, opts);
  const sameArr = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  check('결정론: 같은 시드 → 비 aBase/aParams 동일', sameArr(Array.from(a.meshes.rain.geometry.attributes.aBase.array), Array.from(b.meshes.rain.geometry.attributes.aBase.array))
    && sameArr(Array.from(a.meshes.rain.geometry.attributes.aParams.array), Array.from(b.meshes.rain.geometry.attributes.aParams.array)));
  check('결정론: 눈 aBase 동일 · 파문 aRand 동일', sameArr(Array.from(a.meshes.snow.geometry.attributes.aBase.array), Array.from(b.meshes.snow.geometry.attributes.aBase.array))
    && sameArr(Array.from(a.meshes.ripple.geometry.attributes.aRand.array), Array.from(b.meshes.ripple.geometry.attributes.aRand.array)));
  for (let i = 0; i < 30; i += 1) { a.update(0.1, [1, 2]); b.update(0.1, [1, 2]); }
  check('결정론: 같은 update 열 → 파문 instanceMatrix 동일', sameArr(Array.from(a.meshes.ripple.instanceMatrix.array), Array.from(b.meshes.ripple.instanceMatrix.array)));
  const sC = new THREE.Scene();
  const c = createWeatherSystem(THREE, sC, { ...opts, seed: 778 });
  check('다른 시드 → 다른 인스턴스 배치', !sameArr(Array.from(a.meshes.rain.geometry.attributes.aBase.array), Array.from(c.meshes.rain.geometry.attributes.aBase.array)));
  a.dispose(); b.dispose(); c.dispose();
  check('dispose 후 scene 자식 비었음(autoAdd false 는 원래 0)', sA.children.length === 0 && sB.children.length === 0 && sC.children.length === 0);
}

/* ════════════════ 8. 카운트 0 옵션 · dispose 멱등 ════════════════ */
{
  const s0 = new THREE.Scene();
  const z = createWeatherSystem(THREE, s0, { preset: 'rain', rainCount: 0, rippleCount: 0, snowCount: 0, fogLayers: 2, autoAdd: true });
  check('카운트 0: mesh null 처리 · drawCalls = 2(안개만)', z.meshes.rain === null && z.meshes.ripple === null && z.meshes.snow === null && z.stats.drawCalls === 2);
  check('카운트 0에서도 setWeather/update 안전', z.setWeather('snow', 0.2) === true && z.update(0.1) > 0 && z.update(0.2) > 0);
  const r1 = z.dispose();
  check('dispose 보고서 동결 · removedFromScene', Object.isFrozen(r1) && r1.disposed === true && r1.removedFromScene === true && r1.geometries >= 1 && r1.materials >= 1);
  check('dispose 후 scene 제거 · group 비움 · isDisposed', s0.children.length === 0 && z.group.children.length === 0 && z.isDisposed() === true && z.dispose() === r1);
  check('dispose 후 update/setWeather/setFog 무해', z.update(0.1) === z.getTime() && z.setWeather('rain', 1) === false && z.setFog({ fogDensity: 1 }) === false && z.setWetCallback(null) === false);

  // 본 시스템 dispose
  const tBefore = w.getTime();
  const rep = w.dispose();
  check('본 시스템 dispose: scene 제거 · InstancedMesh dispose 카운트', !sceneMist.children.includes(w.group) && rep.instancedMeshes === 1 && rep.materials >= 4 && rep.geometries >= 4);
  check('본 시스템 dispose 후 update 무시', w.update(0.1) === tBefore && w.isDisposed() === true && w.dispose() === rep);
}

/* ════════════════ 9. 환경음 — 순수 함수 · 옵션 ════════════════ */
{
  const a = resolveAudioMix('clear');
  const b = resolveAudioMix('storm');
  check('resolveAudioMix(clear/storm) 동결', Object.isFrozen(a) && a.rain === 0 && b.rain === 1 && b.thunder === 0.85 && b.wind === 0.66);
  check('resolveAudioMix 알 수 없음 → null', resolveAudioMix('nope') === null && resolveAudioMix(undefined) === null);
  const mid = blendAudioMix(a, b, 0.5);
  check('blendAudioMix 0.5', !!mid && near(mid.rain, 0.5) && near(mid.thunder, 0.425) && near(mid.wind, 0.4));
  check('blendAudioMix 범위 밖/오염 → null', blendAudioMix(a, b, -0.1) === null && blendAudioMix(a, b, 2) === null && blendAudioMix(a, null, 0.5) === null);
  const d = normalizeAudioOptions();
  check('normalizeAudioOptions 기본', d.preset === 'clear' && d.masterVolume === 0.7 && d.fireLevel === 0.35 && d.waterLevel === 0.3
    && d.fadeSec === 2.5 && d.seed === 4708 && d.autoUnlock === true && d.gestureTarget === null && d.contextFactory === null);
  check('normalizeAudioOptions 범위/타입 가드', throws(() => normalizeAudioOptions({ masterVolume: 1.5 }), RangeError)
    && throws(() => normalizeAudioOptions({ preset: 'hail' }), RangeError)
    && throws(() => normalizeAudioOptions({ autoUnlock: 'yes' }), TypeError)
    && throws(() => normalizeAudioOptions({ gestureTarget: 1 }), TypeError)
    && throws(() => normalizeAudioOptions({ contextFactory: 1 }), TypeError)
    && throws(() => normalizeAudioOptions({ nope: 1 }), TypeError));
}

/* ════════════════ 10. 환경음 — Node 미지원 안전 폴백 ════════════════ */
{
  check('Node 환경에 AudioContext 없음(전제)', typeof globalThis.AudioContext === 'undefined');
  const sc = createAmbientSoundscape({ preset: 'clear', autoUnlock: false });
  check('미지원 환경: supported false · unlocked false', sc.isSupported() === false && sc.isUnlocked() === false && sc.getState().built === false);
  check('미지원 환경: unlock() false (예외 없음)', (() => { try { return sc.unlock() === false; } catch (e) { return false; } })());
  check('미지원 환경: setWeather 유효/무효', sc.setWeather('rain', 1) === true && sc.setWeather('hail') === false && sc.setWeather('snow', -2) === false);
  const t0 = sc.update(0.25);
  check('미지원 환경: update 시간 · 전이 진행', near(t0, 0.25) && sc.getState().transitioning === true && sc.getState().mix.rain > 0);
  check('미지원 환경: update 유효성 가드 · dt 클램프', sc.update(NaN) === t0 && sc.update(-1) === t0 && near(sc.update(100), 0.25 + MAX_AUDIO_DT));
  for (let i = 0; i < 10; i += 1) sc.update(0.2);
  check('미지원 환경: 전이 완료 rain 0.82', sc.getState().transitioning === false && near(sc.getState().mix.rain, 0.82));
  check('미지원 환경: setMasterVolume', sc.setMasterVolume(0.5) === true && sc.getState().masterVolume === 0.5 && sc.setMasterVolume(2) === false);
  check('미지원 환경: 버스트 0(컨텍스트 없음)', sc.getState().bursts.crackle === 0 && sc.getState().bursts.thunder === 0);
  const rep = sc.dispose();
  check('미지원 환경: dispose 멱등', Object.isFrozen(rep) && rep.disposed === true && rep.closed === false && sc.dispose() === rep && sc.isDisposed() === true);
  check('미지원 환경: dispose 후 무해', sc.update(0.1) === sc.getState().time && sc.setWeather('rain', 1) === false && sc.unlock() === false);
}

/* ════════════════ 11. 환경음 — mock AudioContext 로 실그래프 검증 ════════════════ */
function makeFakeAudio() {
  const log = { resume: 0, close: 0, started: 0, stopped: 0, buffers: [], gains: [], filters: [], sources: [], scheduled: 0 };
  class Param {
    constructor(v = 0) { this.value = v; }
    setValueAtTime(v) { this.value = v; log.scheduled += 1; return this; }
    linearRampToValueAtTime(v) { this.value = v; log.scheduled += 1; return this; }
    exponentialRampToValueAtTime(v) { this.value = v; log.scheduled += 1; return this; }
  }
  class Node { constructor(kind) { this.kind = kind; this.connected = []; this.disconnected = false; } connect(d) { this.connected.push(d); return d; } disconnect() { this.disconnected = true; } }
  class Gain extends Node { constructor() { super('gain'); this.gain = new Param(1); log.gains.push(this); } }
  class Filter extends Node { constructor() { super('filter'); this.type = 'lowpass'; this.frequency = new Param(350); this.Q = new Param(1); log.filters.push(this); } }
  class Src extends Node { constructor() { super('source'); this.buffer = null; this.loop = false; log.sources.push(this); } start() { log.started += 1; } stop() { log.stopped += 1; } }
  class Ctx {
    constructor() { this.state = 'suspended'; this.sampleRate = 8000; this.currentTime = 0; this.destination = new Node('dest'); }
    createGain() { return new Gain(); }
    createBiquadFilter() { return new Filter(); }
    createBufferSource() { return new Src(); }
    createBuffer(ch, len, sr) { const data = new Float32Array(len); const buf = { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: () => data }; log.buffers.push(data); return buf; }
    resume() { log.resume += 1; this.state = 'running'; return Promise.resolve(); }
    close() { log.close += 1; this.state = 'closed'; return Promise.resolve(); }
  }
  return { Ctx, log };
}
{
  const fake = makeFakeAudio();
  const sc = createAmbientSoundscape({
    preset: 'clear', contextFactory: () => new fake.Ctx(), seed: 99,
    fadeSec: 1, fireLevel: 0.4, waterLevel: 0.3, autoUnlock: false,
  });
  check('mock: unlock 전 supported false', sc.isSupported() === false && sc.getState().built === false && fake.log.resume === 0);
  check('mock: unlock() → ctx 생성 · resume 1회 · unlocked', sc.unlock() === true && sc.isSupported() === true && sc.isUnlocked() === true
    && fake.log.resume === 1 && sc.getState().built === true);
  // 노드 구성: 레이어 4(레인2필터+윈드1+파이어1+워터2 = 6필터) · 소스 4(+버스트 0)
  check('mock: 레이어 4소스 + 필터 6개 + 마스터/레이어 게인', fake.log.sources.length === 4 && fake.log.filters.length === 6 && fake.log.gains.length === 5 && fake.log.started === 4);
  check('mock: 노이즈 버퍼 6개(white/pink/brown/crackle/thunder) 비무음', fake.log.buffers.length === 6
    && fake.log.buffers.every((b) => { for (let i = 0; i < b.length; i += 1) if (Math.abs(b[i]) > 0.01) return true; return false; }));
  check('mock: 마스터 게인 0.7', near(fake.log.gains[0].gain.value, 0.7));
  check('mock: 이미 running 이면 재-unlock 은 no-op(그래프 재생성 없음)', sc.unlock() === true && fake.log.resume === 1 && fake.log.sources.length === 4);

  // 크로스페이드 clear → storm
  check('mock: setWeather("storm", 1)', sc.setWeather('storm', 1) === true && sc.getState().transitioning === true);
  sc.update(0.5);
  const mid = sc.getState();
  check('mock: 전이 0.5/1 → mix.rain 0.5 · 레이어 게인 반영', mid.transitioning === true && near(mid.mix.rain, 0.5)
    && fake.log.gains[1].gain.value > 0.3 && fake.log.gains[1].gain.value < 0.6);
  // 크래클: fire 타이머 0.2 → 0.5초 경과 시 1회 이상
  check('mock: 모닥불 크래클 버스트 발화', mid.bursts.crackle >= 1 && fake.log.sources.length >= 5);
  for (let i = 0; i < 8; i += 1) sc.update(0.1);
  const done = sc.getState();
  check('mock: 전이 완료 storm rain 1.0 · wind 0.66 · thunder 0.85', done.transitioning === false && near(done.mix.rain, 1.0) && near(done.mix.wind, 0.66) && near(done.mix.thunder, 0.85));
  // 천둥: thunderTimer 1.4 → 전이 완료까지 1.3초 경과, 이후 1.5초 추가 경과 시 발화
  for (let i = 0; i < 15; i += 1) sc.update(0.1);
  check('mock: 폭풍 천둥 버스트 발화', sc.getState().bursts.thunder >= 1 && fake.log.scheduled > 10);
  check('mock: 레이어 gain 이 mix.wind 를 따라감', fake.log.gains[2].gain.value > 0.2 && fake.log.gains[2].gain.value < 0.8);
  check('mock: 바람 밴드패스 주파수 LFO 변조', fake.log.filters[2].frequency.value !== 420);
  const rep = sc.dispose();
  check('mock: dispose → stop 4 · close · disconnect', rep.disposed === true && rep.closed === true && fake.log.stopped === 4 && fake.log.close === 1 && rep.nodes >= 6);
  check('mock: dispose 멱등 · 이후 unlock/update 무해', sc.dispose() === rep && sc.unlock() === false && sc.isDisposed() === true);
  check('mock: dispose 후 source/gain disconnect', fake.log.gains[0].disconnected === true && fake.log.sources[0].disconnected === true);

  // 제스처 1회 자동 unlock
  const fake2 = makeFakeAudio();
  const listeners = {};
  const target = {
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); },
  };
  const sc2 = createAmbientSoundscape({ preset: 'rain', contextFactory: () => new fake2.Ctx(), gestureTarget: target, autoUnlock: true, seed: 5 });
  check('제스처 바인딩 4종', ['pointerdown', 'touchstart', 'keydown', 'click'].every((ev) => (listeners[ev] || []).length === 1));
  check('제스처 전 미생성', sc2.isSupported() === false && fake2.log.resume === 0);
  listeners.pointerdown[0]();
  check('첫 제스처 → unlock · resume 1회', sc2.isUnlocked() === true && fake2.log.resume === 1 && sc2.isSupported() === true);
  check('첫 제스처 후 리스너 해제(1회성)', ['pointerdown', 'touchstart', 'keydown', 'click'].every((ev) => (listeners[ev] || []).length === 0));
  sc2.dispose();

  // bindAmbientGestureUnlock 직접
  const fake3 = makeFakeAudio();
  const sc3 = createAmbientSoundscape({ contextFactory: () => new fake3.Ctx(), autoUnlock: false, fadeSec: 0 });
  const l2 = {};
  const t2 = { addEventListener(ev, fn) { (l2[ev] = l2[ev] || []).push(fn); }, removeEventListener(ev, fn) { l2[ev] = l2[ev].filter((f) => f !== fn); } };
  const binding = bindAmbientGestureUnlock(sc3, t2, { events: ['touchstart'] });
  check('bindAmbientGestureUnlock 사용자 이벤트', !!binding && binding.bound === 1 && binding.events.join() === 'touchstart' && binding.isBound() === true);
  l2.touchstart[0]();
  check('제스처 후 unlock + unbind', sc3.isUnlocked() === true && binding.isBound() === false && (l2.touchstart || []).length === 0);
  check('bindAmbientGestureUnlock 잘못된 인자 → null', bindAmbientGestureUnlock(null, t2) === null && bindAmbientGestureUnlock(sc3, null) === null);
  sc3.dispose();
}

/* ════════════════ 12. DOT 리뷰 반영 회귀 — 오디오 예외 3건 (#239) ════════════════ */
function makeAudioClass(opts = {}) {
  const log = { resume: 0, close: 0, started: 0, stopped: 0, sources: [], nodes: [], gains: [], filters: [] };
  class Param {
    constructor(v = 0) { this.value = v; }
    setValueAtTime(v) { this.value = v; return this; }
    linearRampToValueAtTime(v) { this.value = v; return this; }
    exponentialRampToValueAtTime(v) { this.value = v; return this; }
  }
  class Node {
    constructor(kind) { this.kind = kind; this.disconnected = false; log.nodes.push(this); }
    connect(d) { return d; }
    disconnect() { this.disconnected = true; }
  }
  class Gain extends Node { constructor() { super('gain'); this.gain = new Param(1); log.gains.push(this); } }
  class Filter extends Node {
    constructor() { super('filter'); this.type = 'lowpass'; this.frequency = new Param(350); this.Q = new Param(1); log.filters.push(this); }
  }
  class Src extends Node {
    constructor() { super('source'); this.buffer = null; this.loop = false; log.sources.push(this); }
    start() { log.started += 1; }
    stop() { log.stopped += 1; }
  }
  class Ctx {
    constructor() {
      this.state = opts.initialState || 'suspended';
      this.sampleRate = 8000;
      this.currentTime = 0;
      this.destination = { kind: 'dest' };
      this._sourceCreates = 0;
    }
    createGain() { return new Gain(); }
    createBiquadFilter() { return new Filter(); }
    createBufferSource() {
      this._sourceCreates += 1;
      if (opts.failSourceAt && this._sourceCreates === opts.failSourceAt) throw new Error('source fail');
      return new Src();
    }
    createBuffer(ch, len, sr) {
      const data = new Float32Array(len);
      return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: () => data };
    }
    resume() {
      log.resume += 1;
      if (opts.resumeImpl) return opts.resumeImpl(this, log);
      this.state = 'running';
      return Promise.resolve();
    }
    close() { log.close += 1; this.state = 'closed'; return Promise.resolve(); }
  }
  return { Ctx, log };
}

{
  // ① 첫 resume() 실패(거부) 시 제스처 리스너 유지 → 두 번째 제스처로 재시도 성공
  const fake = makeAudioClass({
    resumeImpl: (ctx, log) => {
      if (log.resume === 1) return Promise.reject(new Error('gesture required'));
      ctx.state = 'running';
      return Promise.resolve();
    },
  });
  const listeners = {};
  const target = {
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) { listeners[ev] = (listeners[ev] || []).filter((f) => f !== fn); },
  };
  const sc = createAmbientSoundscape({ preset: 'rain', contextFactory: () => new fake.Ctx(), gestureTarget: target, autoUnlock: true, seed: 7 });
  const allBound = () => ['pointerdown', 'touchstart', 'keydown', 'click'].every((ev) => (listeners[ev] || []).length === 1);
  const allReleased = () => ['pointerdown', 'touchstart', 'keydown', 'click'].every((ev) => (listeners[ev] || []).length === 0);
  listeners.pointerdown[0]();
  check('① 첫 resume 실패 — unlocked false · resumePending 해제 · 리스너 유지', sc.isUnlocked() === false && fake.log.resume === 1 && sc.getState().resumePending === true && allBound());
  await Promise.resolve(); await Promise.resolve();
  check('① 첫 resume 거부 후 — resumeErrors 1 · 리스너 그대로(재시도 가능)', sc.isUnlocked() === false && sc.getState().resumeErrors === 1 && sc.getState().resumePending === false && allBound());
  listeners.touchstart[0]();
  check('① 두 번째 제스처 재시도 성공 → running 확인 후 해제', fake.log.resume === 2 && sc.isUnlocked() === true && allReleased());
  sc.dispose();
  check('① dispose 후 지연 promise 콜백 무해', allReleased());
}

{
  // ② interrupted 상태에서도 resume() 호출 · 지연 결과 반영
  let finish = null;
  const fake = makeAudioClass({
    initialState: 'interrupted',
    resumeImpl: (ctx) => new Promise((resolve) => { finish = () => { ctx.state = 'running'; resolve(); }; }),
  });
  const sc = createAmbientSoundscape({ contextFactory: () => new fake.Ctx(), autoUnlock: false, seed: 11 });
  check('② interrupted unlock() → resume 1회 호출 · 아직 running 이라 false', sc.unlock() === false && fake.log.resume === 1 && sc.isUnlocked() === false && sc.getState().resumePending === true);
  finish();
  await Promise.resolve(); await Promise.resolve();
  check('② interrupted resume 완료 → unlocked · pending 해제', sc.isUnlocked() === true && sc.getState().resumePending === false && sc.pendingUnlock() === null && sc.getState().resumeErrors === 0);
  sc.dispose();
}

{
  // ② 지연 결과 무효화 — dispose 후 늦게 끝난 resume 결과는 무시
  let finish = null;
  const fake = makeAudioClass({
    initialState: 'interrupted',
    resumeImpl: (ctx) => new Promise((resolve) => { finish = () => { ctx.state = 'running'; resolve(); }; }),
  });
  const sc = createAmbientSoundscape({ contextFactory: () => new fake.Ctx(), autoUnlock: false, seed: 13 });
  sc.unlock();
  check('② 지연 pending 상태', sc.getState().resumePending === true);
  sc.dispose();
  finish();
  await Promise.resolve(); await Promise.resolve();
  check('② dispose 후 지연 결과 무효화 — unlocked false 유지', sc.isUnlocked() === false && sc.getState().resumePending === false && sc.getState().resumeErrors === 0);
}

{
  // ② interrupted resume 거부 → resumeErrors · unlocked false 유지 후 재시도
  const fake = makeAudioClass({ initialState: 'interrupted', resumeImpl: (ctx, log) => {
    if (log.resume === 1) return Promise.reject(new Error('interrupted fail'));
    ctx.state = 'running';
    return Promise.resolve();
  } });
  const sc = createAmbientSoundscape({ contextFactory: () => new fake.Ctx(), autoUnlock: false, seed: 15 });
  sc.unlock();
  await Promise.resolve(); await Promise.resolve();
  check('② interrupted resume 거부 → resumeErrors 1 · unlocked false', sc.isUnlocked() === false && sc.getState().resumeErrors === 1 && sc.getState().resumePending === false);
  check('② interrupted 재시도 성공 → resume 2회 · unlocked', sc.unlock() === true && fake.log.resume === 2 && sc.isUnlocked() === true);
  sc.dispose();
}

{
  // ③ 그래프 생성 중 두 번째 소스 생성 실패 → 소스/노드 롤백 + 소유 컨텍스트 close
  const bad = makeAudioClass({ failSourceAt: 2 });
  const good = makeAudioClass();
  let made = 0;
  const sc = createAmbientSoundscape({
    contextFactory: () => { made += 1; return made === 1 ? new bad.Ctx() : new good.Ctx(); },
    autoUnlock: false, seed: 17,
  });
  check('③ 두 번째 소스 생성 실패 → unlock false · buildError · supported true', sc.unlock() === false && sc.isSupported() === true && sc.getState().built === false && /source fail/.test(sc.getState().buildError));
  check('③ 롤백 — 이미 만든 소스 stop/disconnect · 생성 노드 disconnect · 컨텍스트 close', bad.log.stopped >= 1 && bad.log.sources.length === 1 && bad.log.sources[0].disconnected === true && bad.log.nodes.length > 0 && bad.log.nodes.every((n) => n.disconnected === true) && bad.log.close === 1);
  check('③ 롤백 후 상태 — unlocked false · resume 0회 · graph 잔존 없음', sc.isUnlocked() === false && bad.log.resume === 0 && sc.getState().resumeErrors === 0);
  check('③ 실패 후 재-unlock → 새 컨텍스트로 정상 구축', sc.unlock() === true && made === 2 && sc.getState().built === true && sc.getState().buildError === null && good.log.started === 4 && good.log.resume === 1);
  sc.dispose();
}

/* ════════════════ 결과 ════════════════ */
console.log('PASS ' + pass + ' / FAIL ' + fail + ' (총 ' + (pass + fail) + ')');
if (fail > 0) process.exit(1);
