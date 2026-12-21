// qa_darkchoco_render_v48.mjs — 《다크 솔트》 다크초코 3D 엔진 v4.8 「렌더·그림자·대기·GPU 최적화 파이프라인」 Node 단위/계약 QA
// 실행: node --experimental-default-type=module medieval-guild/qa/qa_darkchoco_render_v48.mjs
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 로드 · 정적 규율 · 실패는 fail-closed
//  · ① PCFSoft 태양 그림자 텍셀 스냅(떨림 0)·티어(2048→1024→512→접지)·접지 그림자
//  · ② GPU 잎 바람(0 B/frame)·타이트 바운딩 스피어·프러스텀 컬링·기존 마을 잎 메쉬 흡수·547 벤치마크
//  · ③ 5종 대기 프리셋 보간(applyAtmospherePreset)·스카이돔·PBR 림라이트·ACES 패스
//  · ④ iOS/모바일 프로파일·HalfFloat FBO 우회 가드·pixelRatio 클램프·프레임 p95 동적 티어 가드
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import M, {
  MODULE_ID, MODULE_VERSION,
  ATMOSPHERE_ZONE_IDS, ATMOSPHERE_PRESETS, ATMOSPHERE_CHANNEL_KEYS,
  isAtmosphereZone, getAtmospherePreset, presetToChannels, getAtmosphereChannels, cloneChannels, blendChannels,
  sunDirectionFromAngles, channelsSunDirection, SKY_DOME_DEFAULTS, SKY_DOME_RANGES, SKY_SHADER, normalizeSkyDomeOptions, createSkyDome,
  createAtmosphereController, applyAtmospherePreset,
  RIM_DEFAULTS, RIM_RANGES, RIM_FRAGMENT_PARS, RIM_FRAGMENT_PATCH, normalizeRimOptions, createRimUniforms, patchRimLightMaterial,
  WIND_DEFAULTS, WIND_RANGES, GPU_WIND_VERTEX_PARS, GPU_WIND_VERTEX_PATCH, normalizeWindOptions, createLeafWindUniforms,
  patchLeafWindMaterial, computeTightBounds, createInstancedFoliageField, adoptLeafInstancedMesh, generateLeafInstances, benchmarkLeafWind,
  SHADOW_TIERS, SHADOW_TIER_IDS, SHADOW_DEFAULTS, SHADOW_RANGES, selectInitialShadowTier, createSunShadowSystem,
  CONTACT_SHADOW_DEFAULTS, CONTACT_SHADOW_RANGES, CONTACT_SHADOW_SHADER, createContactShadowSystem,
  detectDeviceProfile, createRenderSafetyGuard, POST_GRADE_SHADER, createPostGradePass,
  RENDER_TIER_IDS, RENDER_TIER_BUDGETS, FRAME_GUARD_DEFAULTS, FRAME_GUARD_LIMITS, percentile, percentile95, createFrameGuard,
} from '../src/dungeon/darkchoco_render_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throws(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
  if (!err) console.log('  → no throw');
}
const near = (a, b, eps = 1e-5) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_render_v48.js', import.meta.url), 'utf8');
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

function makeStubRenderer(opts) {
  const o = opts || {};
  const extHas = o.extHas === undefined ? (() => true) : o.extHas;
  return {
    calls: 0, rt: undefined, rtLog: [], toneMapping: 0, outputEncoding: 0, toneMappingExposure: 1,
    shadowMap: { enabled: false, type: 0 },
    capabilities: { isWebGL2: o.isWebGL2 === undefined ? true : o.isWebGL2 },
    extensions: { has: (n) => extHas(n) },
    setPixelRatio(p) { this._pr = p; }, getPixelRatio() { return this._pr; },
    setSize(w, h) { this._w = w; this._h = h; },
    setRenderTarget(t) { this.rt = t; this.rtLog.push(t === null ? null : 'RT'); },
    render() { this.calls += 1; },
  };
}

/* ════════════════ 1. 정적 규율 · 상수 ════════════════ */
check('r147 vendor (REVISION 147)', THREE.REVISION === '147');
check('소스: Math.random 없음', !SOURCE.includes('Math.random('));
check('소스: Date.now/performance.now 없음', !SOURCE.includes('Date.now') && !SOURCE.includes('performance.now'));
check('소스: window./document. 접근 없음', !SOURCE.includes('window.') && !SOURCE.includes('document.'));
check('소스: eval/new Function 없음', !/\beval\s*\(/.test(SOURCE) && !/new Function\s*\(/.test(SOURCE));
check('소스: import 문 없음', !/^\s*import\s/m.test(SOURCE));
check('소스: require 문 없음', !/\brequire\s*\(/.test(SOURCE));
check('MODULE_ID', MODULE_ID === 'darkchoco_render_v48');
check('MODULE_VERSION', MODULE_VERSION === '48.0.0');
check('default export 주요 API', !!M && M.createSunShadowSystem === createSunShadowSystem && M.createContactShadowSystem === createContactShadowSystem
  && M.createInstancedFoliageField === createInstancedFoliageField && M.adoptLeafInstancedMesh === adoptLeafInstancedMesh
  && M.createAtmosphereController === createAtmosphereController && M.applyAtmospherePreset === applyAtmospherePreset
  && M.createSkyDome === createSkyDome && M.createRimUniforms === createRimUniforms && M.patchRimLightMaterial === patchRimLightMaterial
  && M.createFrameGuard === createFrameGuard && M.benchmarkLeafWind === benchmarkLeafWind);

/* ════════════════ 2. 대기 프리셋 · 보간 ════════════════ */
check('5개 대기 존 ID', ATMOSPHERE_ZONE_IDS.length === 5 && ATMOSPHERE_ZONE_IDS.join(',') === 'arden_noon,arden_dusk,arden_rain,catacomb,azgorath_arena');
check('프리셋 5종 동결', Object.isFrozen(ATMOSPHERE_PRESETS) && ATMOSPHERE_ZONE_IDS.every((z) => Object.isFrozen(ATMOSPHERE_PRESETS[z])));
check('채널 키 25개(색 10+스칼라 15)', ATMOSPHERE_CHANNEL_KEYS.length === 25 && ATMOSPHERE_CHANNEL_KEYS.every((k) => k in ATMOSPHERE_PRESETS.arden_noon));
check('존 판정', isAtmosphereZone('arden_dusk') && !isAtmosphereZone('mars') && !isAtmosphereZone(null));
throws(() => getAtmospherePreset('mars'), RangeError, '알 수 없는 프리셋 RangeError');
throws(() => getAtmosphereChannels('__proto__'), RangeError, 'prototype 키 거부');
const noonCh = getAtmosphereChannels('arden_noon'), duskCh = getAtmosphereChannels('arden_dusk');
check('hex→선형 RGB 변환', near(noonCh.skyZenith[0], Math.pow(((0x2c / 255) + 0.055) / 1.055, 2.4), 1e-4) && noonCh.sunIntensity === 2.6);
check('cloneChannels 독립 복사', cloneChannels(noonCh).skyZenith !== noonCh.skyZenith);
const mid = blendChannels(noonCh, duskCh, 0.5);
check('blendChannels 0.5 중간값', near(mid.exposure, 1.05) && near(mid.sunIntensity, 2.4) && near(mid.skyHorizon[0], (noonCh.skyHorizon[0] + duskCh.skyHorizon[0]) / 2, 1e-6));
check('blendChannels t 클램프', blendChannels(noonCh, duskCh, -2).exposure === noonCh.exposure && blendChannels(noonCh, duskCh, 9).exposure === duskCh.exposure);
const sd = sunDirectionFromAngles(0.66, 0.92);
check('태양 방향 단위벡터', near(Math.hypot(sd[0], sd[1], sd[2]), 1, 1e-9) && sd[1] > 0.7);
check('채널 태양 방향', near(channelsSunDirection(noonCh)[1], sd[1], 1e-9));

/* ── 스카이돔 ── */
throws(() => createSkyDome(THREE, { radius: 5 }), RangeError, '스카이돔 radius 범위 밖');
throws(() => createSkyDome(THREE, { bogus: 1 }), TypeError, '스카이돔 알 수 없는 옵션');
const sky = createSkyDome(THREE, { radius: 190 });
check('스카이돔 생성', sky.mesh.isMesh && sky.material.isShaderMaterial && sky.mesh.renderOrder === -1000 && sky.material.depthTest === false && sky.material.depthWrite === false);
check('스카이돔 BackSide + r147 톤맵/인코딩 청크', sky.material.side === THREE.BackSide && SKY_SHADER.fragment.includes('#include <tonemapping_fragment>') && SKY_SHADER.fragment.includes('#include <encodings_fragment>'));
check('스카이돔 초기 유니폼 = arden_noon', near(sky.uniforms.uSunGlow.value, 0.9) && sky.uniforms.uVisibility.value === 1 && near(sky.uniforms.uZenith.value.r, noonCh.skyZenith[0], 1e-6));
sky.mesh.position.set(0, 0, 0);
sky.followCamera({ position: new THREE.Vector3(3, 4, 5) });
check('스카이돔 카메라 추적', sky.mesh.position.y === 4 && sky.mesh.position.z === 5);
sky.setVisible(false); check('스카이돔 setVisible', sky.mesh.visible === false);
const skyDisp1 = sky.dispose();
check('스카이돔 dispose 멱등 + 보고', skyDisp1.disposed === true && sky.dispose() === skyDisp1 && sky.isDisposed() === true);

/* ── 대기 컨트롤러 ── */
const sceneA = new THREE.Scene();
const rendererA = { toneMappingExposure: 1 };
const skyA = createSkyDome(THREE, {});
const hemiA = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
const rimA = createRimUniforms(THREE, {});
const shadowA = createSunShadowSystem(THREE, { scene: sceneA, mapSize: 1024 });
const contactA = createContactShadowSystem(THREE, { scene: sceneA });
let applyEvents = 0;
const ctrl = createAtmosphereController(THREE, { scene: sceneA, renderer: rendererA, sky: skyA, sunLight: shadowA.getLight(), hemiLight: hemiA, rimUniforms: rimA, sunShadow: shadowA, contactShadow: contactA, onApply: () => { applyEvents += 1; } });
let st = ctrl.getState();
check('컨트롤러 초기 arden_noon', st.zone === 'arden_noon' && st.blendT === 1 && near(st.channels.exposure, 1.02) && near(st.exposure, 1.02));
check('컨트롤러 scene.fog 자동 생성(Exp2)', sceneA.fog && sceneA.fog.isFogExp2 === true && near(sceneA.fog.density, 0.0062) && near(sceneA.fog.color.r, noonCh.fogColor[0], 1e-6));
check('컨트롤러 renderer 노출', near(rendererA.toneMappingExposure, 1.02));
check('컨트롤러 스카이돔·림라이트·반구광 동기', near(skyA.uniforms.uHorizon.value.r, noonCh.skyHorizon[0], 1e-6) && near(rimA.uRimIntensity.value, 0.5) && near(hemiA.intensity, 0.9));
check('컨트롤러 태양광/그림자 방향 동기', near(shadowA.getLight().intensity, 2.6) && near(hemiA.intensity, 0.9) && applyEvents >= 1);
// 보간 t=0.5
st = ctrl.applyAtmospherePreset('arden_dusk', 0.5);
check('applyAtmospherePreset(arden_dusk, 0.5) 중간 보간', st.zone === 'arden_dusk' && st.blendT === 0.5 && near(st.channels.exposure, 1.05) && near(st.channels.sunIntensity, 2.4) && near(st.channels.fogDensity, (0.0062 + 0.0095) / 2));
check('보간 중 scene/스카이 반영', near(rendererA.toneMappingExposure, 1.05) && near(skyA.uniforms.uSunGlow.value, (0.9 + 1.15) / 2) && near(sceneA.fog.density, (0.0062 + 0.0095) / 2));
check('보간 중 림라이트 색·세기·지수', near(rimA.uRimIntensity.value, (0.5 + 0.85) / 2) && near(rimA.uRimPower.value, 2.8));
// t=1
st = ctrl.applyAtmospherePreset('arden_dusk', 1);
check('applyAtmospherePreset(arden_dusk, 1) 즉시 전환', st.blendT === 1 && near(st.channels.exposure, 1.08) && near(st.channels.sunIntensity, 2.2) && near(st.channels.rimIntensity, 0.85));
check('즉시 전환 후 스카이/태양/안개 정확', near(skyA.uniforms.uSunGlow.value, 1.15) && near(shadowA.getLight().intensity, 2.2) && near(sceneA.fog.density, 0.0095) && near(sceneA.fog.color.r, duskCh.fogColor[0], 1e-6));
check('t 생략 = 1', ctrl.applyAtmospherePreset('arden_rain').blendT === 1);
throws(() => ctrl.applyAtmospherePreset('mars'), RangeError, 'applyAtmospherePreset 알 수 없는 존');
throws(() => ctrl.applyAtmospherePreset('arden_noon', NaN), TypeError, 'applyAtmospherePreset t NaN TypeError');
st = ctrl.applyAtmospherePreset('arden_noon', 0);
check('t=0 이면 상태 유지', near(st.channels.exposure, 0.98) && near(st.channels.sunIntensity, 0.95) && st.blendT === 0);
st = ctrl.applyAtmospherePreset('arden_noon', 99);
check('t>1 클램프', st.blendT === 1 && near(st.channels.exposure, 1.02));
// 시간 기반 전환
ctrl.applyAtmospherePreset('arden_noon', 1);
ctrl.transitionTo('catacomb', 2.0);
check('transitionTo 시작', ctrl.isTransitioning() === true);
const afterHalf = ctrl.update(1.0);
check('transitionTo 중간(이징 0.5)', near(afterHalf.blendT, 0.5) && near(afterHalf.channels.exposure, (1.02 + 1.12) / 2, 1e-6));
const afterEnd = ctrl.update(1.5);
check('transitionTo 완료', afterEnd.blendT === 1 && near(afterEnd.channels.exposure, 1.12) && near(afterEnd.channels.sunIntensity, 0.12) && ctrl.isTransitioning() === false);
check('transitionTo update NaN 무시', near(ctrl.update(NaN).channels.exposure, 1.12));
// 모듈 함수 applyAtmospherePreset
const viaFn = applyAtmospherePreset(ctrl, 'azgorath_arena', 1);
check('모듈 applyAtmospherePreset 위임', viaFn.zone === 'azgorath_arena' && near(viaFn.channels.rimIntensity, 1.05) && near(viaFn.channels.exposure, 1.15));
throws(() => applyAtmospherePreset({}, 'arden_noon', 1), TypeError, 'applyAtmospherePreset 잘못된 핸들');
// 5종 모두 적용
let allZonesOk = true;
for (const z of ATMOSPHERE_ZONE_IDS) {
  const s = ctrl.applyAtmospherePreset(z, 1);
  if (!(s.zone === z && near(s.channels.exposure, ATMOSPHERE_PRESETS[z].exposure))) allZonesOk = false;
}
check('5개 존 전부 전환', allZonesOk);
throws(() => createAtmosphereController(THREE, { initialZone: 'nope' }), RangeError, 'initialZone 오류 RangeError');
throws(() => createAtmosphereController(THREE, { bogus: 1 }), TypeError, '컨트롤러 알 수 없는 옵션');
const ctrlDisp = ctrl.dispose();
check('컨트롤러 dispose 멱등 + fog 제거', ctrlDisp.disposed === true && ctrlDisp.removedFog === true && sceneA.fog === null && ctrl.applyAtmospherePreset('arden_noon', 1) === null && ctrl.dispose() === ctrlDisp);
skyA.dispose(); contactA.dispose(); shadowA.dispose();

/* ════════════════ 3. PBR 림라이트 ════════════════ */
throws(() => normalizeRimOptions({ power: 0.1 }), RangeError, '림 power 범위');
throws(() => createRimUniforms(THREE, { color: 0x1000000 }), TypeError, '림 color 범위');
const rimU = createRimUniforms(THREE, { color: 0xcfe4ff, intensity: 0.5, power: 3 });
check('림 유니폼 생성', rimU.uRimIntensity.value === 0.5 && rimU.uRimPower.value === 3 && near(rimU.uRimColor.value.b, 1, 0.05));
check('림 셰이더 조각', RIM_FRAGMENT_PARS.includes('uRimColor') && RIM_FRAGMENT_PATCH.includes('pow(') && RIM_FRAGMENT_PATCH.includes('reflectedLight.directDiffuse'));
throws(() => patchRimLightMaterial(THREE, new THREE.MeshBasicMaterial(), rimU), TypeError, '림 MeshStandard 전용');
const rimMat = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.6 });
patchRimLightMaterial(THREE, rimMat, rimU);
check('림 패치 멱등', patchRimLightMaterial(THREE, rimMat, rimU) === rimMat && rimMat.userData.darkchocoRim === true);
const rimShader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
rimMat.onBeforeCompile(rimShader, null);
check('림 프래그먼트 주입 + 공유 유니폼', rimShader.fragmentShader.includes('uniform vec3 uRimColor;') && rimShader.fragmentShader.includes('reflectedLight.directDiffuse += uRimColor') && rimShader.uniforms.uRimColor === rimU.uRimColor && rimShader.uniforms.uRimIntensity === rimU.uRimIntensity);
check('림 프로그램 캐시 키', rimMat.customProgramCacheKey().includes('dc48-rim'));
// 림+바람 같은 재질 체인
const comboMat = new THREE.MeshStandardMaterial();
const windU = createLeafWindUniforms(THREE, { strength: 0.2, hz: 0.5, dir: [1, 0] });
patchLeafWindMaterial(THREE, comboMat, windU);
patchRimLightMaterial(THREE, comboMat, rimU);
const comboShader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
comboMat.onBeforeCompile(comboShader, null);
check('바람+림 한 재질 체인', comboShader.vertexShader.includes('aLeafWind') && comboShader.fragmentShader.includes('uRimColor') && comboShader.uniforms.uWindTime === windU.uWindTime && comboShader.uniforms.uRimIntensity === rimU.uRimIntensity);
check('체인 캐시 키', comboMat.customProgramCacheKey().includes('dc48-leafwind') && comboMat.customProgramCacheKey().includes('dc48-rim'));

/* ════════════════ 4. GPU 바람 · 프러스텀 컬링 ════════════════ */
throws(() => normalizeWindOptions({ dir: [0, 0] }), RangeError, '바람 영벡터');
throws(() => normalizeWindOptions({ strength: 99 }), RangeError, '바람 strength 범위');
check('바람 정규화', normalizeWindOptions({ dir: [3, 4] }).dir.join(',') === '0.6,0.8');
check('GPU 바람 셰이더 조각', GPU_WIND_VERTEX_PARS.includes('attribute vec2 aLeafWind;') && GPU_WIND_VERTEX_PATCH.includes('instanceMatrix') && GPU_WIND_VERTEX_PATCH.includes('transformed +=') && GPU_WIND_VERTEX_PATCH.includes('sin('));
throws(() => patchLeafWindMaterial(THREE, {}, windU), TypeError, '바람 잘못된 재질');
const windMat = new THREE.MeshStandardMaterial({ color: 0x77aa66 });
patchLeafWindMaterial(THREE, windMat, windU);
check('바람 패치 멱등', patchLeafWindMaterial(THREE, windMat, windU) === windMat);
const windShader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
windMat.onBeforeCompile(windShader, null);
check('바람 버텍스 주입 + 유니폼 공유', windShader.vertexShader.includes('attribute vec2 aLeafWind;') && windShader.vertexShader.includes('uWindStrength') && windShader.uniforms.uWindTime === windU.uWindTime && windShader.uniforms.uWindDir === windU.uWindDir);

throws(() => createInstancedFoliageField(THREE, { species: [] }), TypeError, 'species 빈 배열');
throws(() => createInstancedFoliageField(THREE, { species: [{ geometry: {}, material: {}, instances: [] }] }), TypeError, 'species geometry 검증');
const oakGeo = new THREE.PlaneGeometry(1, 1);
const oakMat = new THREE.MeshStandardMaterial({ color: 0x88aa77, side: THREE.DoubleSide });
const oakInstances = generateLeafInstances(330, { seed: 7, spread: 1.2 });
const pineGeo = new THREE.PlaneGeometry(1, 1);
const pineMat = new THREE.MeshStandardMaterial({ color: 0x668866, side: THREE.DoubleSide });
const pineInstances = generateLeafInstances(217, { seed: 99, spread: 0.9 });
const field = createInstancedFoliageField(THREE, {
  species: [
    { name: 'oak', geometry: oakGeo, material: oakMat, instances: oakInstances },
    { name: 'pine', geometry: pineGeo, material: pineMat, instances: pineInstances },
  ],
  wind: { strength: 0.17, hz: 0.34, dir: [0.94, 0.34] },
});
const fs0 = field.getStats();
check('547 인스턴스 2종 InstancedMesh', fs0.instances === 547 && fs0.meshes === 2 && field.meshes.every((m) => m.isInstancedMesh) && field.meshes[0].count === 330 && field.meshes[1].count === 217);
check('aLeafWind 인스턴스 속성 업로드', oakGeo.attributes.aLeafWind && oakGeo.attributes.aLeafWind.isInstancedBufferAttribute && oakGeo.attributes.aLeafWind.count === 330 && pineGeo.attributes.aLeafWind.count === 217);
check('frustumCulled=true 전부', fs0.allFrustumCulled === true && field.meshes.every((m) => m.frustumCulled === true));
check('종별 재질 onBeforeCompile 패치', oakMat.userData.darkchocoLeafWind === true && pineMat.userData.darkchocoLeafWind === true && typeof pineMat.onBeforeCompile === 'function');
// 타이트 바운딩 스피어 — 모든 인스턴스를 포함하고 과대하지 않음
{
  const s = oakGeo.boundingSphere;
  let contained = true, maxDist = 0;
  const base = oakGeo.boundingSphere, c0 = new THREE.Vector3(0, 0, 0);
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();
  const _v = new THREE.Vector3(), _qq = new THREE.Quaternion(), _ss = new THREE.Vector3();
  for (const it of oakInstances) {
    _p.set(it.x, it.y, it.z); _q.set(it.qx, it.qy, it.qz, it.qw).normalize(); _sc.set(it.scale, it.scale, it.scale);
    _m.compose(_p, _q, _sc); _m.decompose(_v, _qq, _ss);
    const d = _v.distanceTo(s.center) + 0.707 * Math.max(_ss.x, _ss.y, _ss.z);
    if (d > s.radius + 1e-4) contained = false;
    maxDist = Math.max(maxDist, d);
  }
  check('타이트 바운딩 스피어가 전 인스턴스 포함', contained && s.radius < maxDist + 3.0 && s.radius > maxDist * 0.95);
  check('boundingBox 동반 계산', !!oakGeo.boundingBox && oakGeo.boundingBox.intersectsSphere(s) === true && oakGeo.boundingBox.min.x <= s.center.x - 0 && oakGeo.boundingBox.max.y >= s.center.y);
}
// 프러스텀 컬링 실제
function frustumFrom(cam) { cam.updateMatrixWorld(true); cam.updateProjectionMatrix(); const f = new THREE.Frustum(); f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); return f; }
const camSees = new THREE.PerspectiveCamera(45, 1.5, 0.5, 300);
camSees.position.set(0, 8, 22); camSees.lookAt(0, 3, 0);
const camAway = new THREE.PerspectiveCamera(45, 1.5, 0.5, 300);
camAway.position.set(0, 8, -22); camAway.lookAt(0, 3, -40);
field.group.updateMatrixWorld(true);
const fSees = frustumFrom(camSees), fAway = frustumFrom(camAway);
check('프러스텀: 정면 카메라 안 보임 아님(교차)', fSees.intersectsObject(field.meshes[0]) === true && fSees.intersectsObject(field.meshes[1]) === true);
check('프러스텀: 등진 카메라 컬링', fAway.intersectsObject(field.meshes[0]) === false && fAway.intersectsObject(field.meshes[1]) === false);
// 0 B/frame — update 는 uniform 만, instanceMatrix.version 불변
const vers0 = field.meshes.map((m) => m.instanceMatrix.version);
for (let i = 0; i < 30; i += 1) field.update(i * 0.1);
const vers1 = field.meshes.map((m) => m.instanceMatrix.version);
check('update(t) 30회 — 행렬 버전 불변', vers0.join(',') === vers1.join(','));
check('update(t) — 행렬 쓰기 0 · 업로드 0 B/frame', field.getStats().matrixWrites === 0 && field.getStats().matrixUploadBytesPerFrame === 0 && field.getStats().uniformWrites === 30);
check('update(t) 유니폼 시간 갱신', near(field.uniforms.uWindTime.value, 2.9));
check('update(NaN/중복 t) 무시', field.update(NaN) === 0 && field.update(29 * 0.1) === 0);
check('setWind 부분 변경', near(field.setWind({ hz: 0.6 }).hz, 0.6) && near(field.uniforms.uWindHz.value, 0.6) && field.setWind({ strength: -1 }) === null);
check('setWind strength 시 바운딩 재계산', field.getBoundingSphere().radius > 0);
const fieldDisp = field.dispose();
check('필드 dispose 멱등 + aLeafWind 제거', fieldDisp.disposed === true && oakGeo.attributes.aLeafWind === undefined && field.dispose() === fieldDisp && field.update(1) === 0);
oakGeo.dispose(); pineGeo.dispose(); oakMat.dispose(); pineMat.dispose();

// 기존 마을 v4.8 잎 메쉬 흡수 어댑터 (547 클러스터 · DynamicDrawUsage · frustumCulled false 모사)
{
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const inst = new THREE.InstancedMesh(geo, mat, 547);
  const list = generateLeafInstances(547, { seed: 0x51e0 });
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  const ardenList = [];
  for (let i = 0; i < 547; i += 1) {
    const it = list[i];
    _p.set(it.x + 10, it.y + 2, it.z - 6); _q.set(it.qx, it.qy, it.qz, it.qw); _s.set(it.scale, it.scale, it.scale);
    _m.compose(_p, _q, _s); inst.setMatrixAt(i, _m);
    ardenList.push({ px: it.x + 10, py: it.y + 2, pz: it.z - 6, phase: it.phase, weight: it.weight });
  }
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.instanceMatrix.needsUpdate = true;
  inst.frustumCulled = false;
  inst.userData.ardenInstances = ardenList;
  inst.updateMatrixWorld(true);
  const v0 = inst.instanceMatrix.version;
  const adopted = adoptLeafInstancedMesh(THREE, inst, { wind: { strength: 0.17, hz: 0.34, dir: [0.94, 0.34] } });
  const a0 = adopted.getStats();
  check('흡수: 547 인스턴스·frustumCulled 전환', a0.instances === 547 && inst.frustumCulled === true && a0.frustumCulled === true);
  check('흡수: StaticDrawUsage 전환', inst.instanceMatrix.usage === THREE.StaticDrawUsage);
  check('흡수: aLeafWind 547개(ardenInstances phase/weight 사용)', geo.attributes.aLeafWind.count === 547 && near(geo.attributes.aLeafWind.getX(3), ardenList[3].phase, 1e-4) && near(geo.attributes.aLeafWind.getY(3), ardenList[3].weight, 1e-4));
  check('흡수: 메쉬 재질 패치', mat.userData.darkchocoLeafWind === true);
  for (let i = 0; i < 20; i += 1) adopted.update(i * 0.05);
  check('흡수: update 후 행렬 버전 불변(0 B/frame)', inst.instanceMatrix.version === v0 && adopted.getStats().matrixWrites === 0 && adopted.getStats().matrixUploadBytesPerFrame === 0);
  const bs = adopted.getBoundingSphere();
  check('흡수: 바운딩 스피어가 (10,2,-6) 중심 부근', bs.center.distanceTo(new THREE.Vector3(10, 3.5, -6)) < 4 && bs.radius > 3 && bs.radius < 12);
  const instDisp = adopted.dispose();
  check('흡수: dispose 멱등', instDisp.disposed === true && adopted.dispose() === instDisp && geo.attributes.aLeafWind === undefined);
  geo.dispose(); mat.dispose();
}
throws(() => adoptLeafInstancedMesh(THREE, new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())), TypeError, '어댑터 InstancedMesh 검증');

// 벤치마크
const bench = benchmarkLeafWind(THREE, { instances: 547, frames: 120 });
check('벤치마크 547 인스턴스', bench.instances === 547 && bench.frames === 120 && bench.cpu.matrixWritesPerFrame === 547);
check('벤치마크 CPU 35,008 B/frame', bench.cpu.matrixUploadBytesPerFrame === 35008 && bench.cpu.totalUploadBytes === 35008 * 120);
check('벤치마크 GPU 0 B/frame·행렬 쓰기 0·버전 불변', bench.gpu.matrixUploadBytesPerFrame === 0 && bench.gpu.matrixWritesPerFrame === 0 && bench.gpu.instanceMatrixVersionDelta === 0 && bench.gpu.totalUploadBytes === 0);
check('벤치마크 GPU 유니폼 1회/프레임', near(bench.gpu.uniformWritesPerFrame, 1, 1e-9));
check('벤치마크 GPU 프러스텀 컬링', bench.gpu.frustumCulled === true);
check('벤치마크 CPU ≥ GPU (실측)', bench.cpu.totalMs > 0 && bench.gpu.totalMs >= 0 && bench.cpu.avgMsPerFrame >= bench.gpu.avgMsPerFrame);
console.log('BENCHMARK ' + JSON.stringify({ cpuMs: bench.cpu.avgMsPerFrame, gpuMs: bench.gpu.avgMsPerFrame, cpuBytes: bench.cpu.matrixUploadBytesPerFrame, gpuBytes: bench.gpu.matrixUploadBytesPerFrame, speedup: bench.speedup }));

/* ════════════════ 5. PCFSoft 태양 그림자 텍셀 스냅 ════════════════ */
throws(() => createSunShadowSystem(THREE, { mapSize: 1000 }), RangeError, '그림자 mapSize 2의 거듭제곱');
throws(() => createSunShadowSystem(THREE, { tier: 'ULTRA' }), RangeError, '그림자 tier 검증');
throws(() => createSunShadowSystem(THREE, { bogus: 1 }), TypeError, '그림자 알 수 없는 옵션');
throws(() => createSunShadowSystem(THREE, { far: 0.6, near: 0.5 }), RangeError, '그림자 far>near 검증');
const scShader = new THREE.Scene();
const sh = createSunShadowSystem(THREE, { scene: scShader, mapSize: 1024, extent: 18, distance: 46, tier: 'MEDIUM' });
const light = sh.getLight();
check('DirectionalLight castShadow·PCFSoft', light.isDirectionalLight && light.castShadow === true && sh.getInfo().shadowType === THREE.PCFSoftShadowMap);
check('그림자 카메라 Ortho + 맵사이즈', light.shadow.camera.isOrthographicCamera && light.shadow.mapSize.x === 1024 && light.shadow.camera.left === -18 && light.shadow.camera.right === 18);
check('texel 월드 크기 = 2*extent/mapSize', near(sh.getTexelWorldSize(), 2 * 18 / 1024, 1e-12));
sh.setSunDirection({ x: 0.5, y: 0.75, z: 0.4 });
const tA = { x: 1.234, y: 2.0, z: 0.987 };
const snapA = sh.follow(tA);
const texel = sh.getTexelWorldSize();
check('텍셀 스냅 정수 좌표', Number.isInteger(snapA.texelX) && Number.isInteger(snapA.texelY) && near(snapA.texelX * texel, snapA.snapped[0] * 0 + snapA.texelX * texel));
check('스냅 이동량 ≤ texel 반지름', snapA.snapDistance <= texel * 0.7072);
// 텍셀 중심에서 미세 지터(≤0.4 texel) → 스냅 좌표·shadow.matrix 불변 (떨림 0)
const centerTarget = { x: snapA.snapped[0], y: snapA.snapped[1], z: snapA.snapped[2] };
const mat0 = light.shadow.matrix.clone();
let stable = true, sameTexel = true;
for (let i = 0; i < 90; i += 1) {
  const jx = Math.sin(i * 1.7) * 0.004, jy = Math.cos(i * 2.3) * 0.003, jz = Math.sin(i * 0.9) * 0.004;
  const s = sh.follow({ x: centerTarget.x + jx, y: centerTarget.y + jy, z: centerTarget.z + jz });
  if (s.texelX !== snapA.texelX || s.texelY !== snapA.texelY) sameTexel = false;
  if (!light.shadow.matrix.equals(mat0)) stable = false;
}
check('텍셀 스냅 그림자 떨림 0 (90회 미세 지터 → shadow.matrix 불변)', sameTexel && stable);
// 경계를 넘으면 정확히 정수 텍셀만 이동
let integerSteps = true;
for (let k = 0; k < 12; k += 1) {
  const s = sh.follow({ x: centerTarget.x + texel * k + texel * 0.2, y: centerTarget.y, z: centerTarget.z });
  const dx = s.texelX - snapA.texelX;
  if (!Number.isInteger(dx)) integerSteps = false;
}
check('텍셀 경계 이동은 정수 텍셀', integerSteps);
check('follow NaN 무시', sh.follow({ x: NaN, y: 0, z: 0 }) === null);
check('setSunDirection 영벡터/NaN 거부', sh.setSunDirection({ x: 0, y: 0, z: 0 }) === false && sh.setSunDirection({ x: NaN, y: 1, z: 1 }) === false);
// 티어 전환
sh.setTier('HIGH'); check('티어 HIGH=2048', sh.getInfo().mapSize === 2048 && light.shadow.mapSize.x === 2048 && near(sh.getTexelWorldSize(), 36 / 2048));
sh.setTier('MEDIUM'); check('티어 MEDIUM=1024', sh.getInfo().mapSize === 1024 && light.shadow.mapSize.x === 1024);
sh.setTier('LOW'); check('티어 LOW=512 · extent 확장', sh.getInfo().mapSize === 512 && near(sh.getTexelWorldSize(), 2 * 18 * 1.15 / 512));
sh.setTier('CONTACT_ONLY'); check('티어 CONTACT_ONLY → 접지 폴백', sh.getInfo().castShadow === false && sh.getInfo().mapSize === 0 && sh.isContactFallback() === true && light.castShadow === false);
sh.setTier('MEDIUM');
sh.setResolution(512); check('setResolution(512) → LOW', sh.getInfo().tier === 'LOW' && sh.getInfo().mapSize === 512);
sh.setResolution(2048); check('setResolution(2048) → HIGH', sh.getInfo().tier === 'HIGH' && sh.getInfo().mapSize === 2048);
throws(() => sh.setResolution(777), RangeError, 'setResolution 잘못된 값');
throws(() => sh.setTier('NOPE'), RangeError, 'setTier 알 수 없는 이름');
let tierEvents = [];
const sh2 = createSunShadowSystem(THREE, { tier: 'MEDIUM', onTierChange: (e) => tierEvents.push(e) });
sh2.setTier('LOW'); check('onTierChange 콜백', tierEvents.length >= 1 && tierEvents[tierEvents.length - 1].tier === 'LOW' && tierEvents[tierEvents.length - 1].prevTier === 'MEDIUM');
const sh2d = sh2.dispose();
check('그림자 dispose 멱등', sh2d.disposed === true && sh2.dispose() === sh2d && sh2.isDisposed() === true && sh2.follow({ x: 0, y: 0, z: 0 }) !== null);
const shDisp = sh.dispose();
check('그림자 dispose 씬 분리', shDisp.disposed === true && sh.isDisposed() === true && scShader.children.indexOf(light) < 0);
check('selectInitialShadowTier', selectInitialShadowTier({ isMobile: false, isIOS: false, lowEnd: false }) === 'HIGH' && selectInitialShadowTier({ isMobile: true, isIOS: true, lowEnd: false }) === 'MEDIUM' && selectInitialShadowTier({ isMobile: true, isIOS: true, lowEnd: true }) === 'LOW');

/* ── 접지 그림자 ── */
throws(() => createContactShadowSystem(THREE, { capacity: 0 }), RangeError, '접지 capacity 범위');
throws(() => createContactShadowSystem(THREE, { strength: 9 }), RangeError, '접지 strength 범위');
const csScene = new THREE.Scene();
const contact = createContactShadowSystem(THREE, { scene: csScene, capacity: 64, strength: 0.62 });
check('접지 그림자: 1 InstancedMesh 드로우콜·절차 셰이더', contact.mesh.isInstancedMesh && contact.mesh.count === 0 && contact.mesh.frustumCulled === false && contact.material.transparent === true && contact.material.depthWrite === false && CONTACT_SHADOW_SHADER.fragment.includes('smoothstep'));
const actorList = [];
for (let i = 0; i < 20; i += 1) actorList.push({ x: i * 0.7 - 5, y: 0, z: (i % 4) * 1.1 - 2, radius: 0.4 + (i % 3) * 0.12, height: 1.2 });
const csVersion0 = contact.mesh.instanceMatrix.version;
const nUp = contact.update(actorList);
check('접지 20개 인스턴스 기록', nUp === 20 && contact.mesh.count === 20 && contact.mesh.instanceMatrix.version > csVersion0);
{
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  contact.mesh.getMatrixAt(3, _m); _m.decompose(_p, _q, _s);
  check('접지 인스턴스 행렬 유한·크기', Number.isFinite(_p.x) && _s.x > 0.5 && _s.z > 0.5);
}
const csNormal = contact.getStats();
contact.setFallbackMode(true);
contact.update(actorList);
const csFallback = contact.getStats();
check('접지 fallback 모드 진해짐(1.25배)', csNormal.fallbackMode === false && csFallback.fallbackMode === true && csFallback.effectiveOpacityScale === 1.25);
contact.setFallbackMode(false); contact.setStrength(0.8);
check('접지 setStrength', contact.getStats().strength === 0.8 && contact.uniforms.uStrength.value === 0.8);
contact.update([{ x: NaN, z: 1 }]);
check('접지 NaN 항목 무시', contact.mesh.count === 1);
const csDisp = contact.dispose();
check('접지 dispose 멱등 + 씬 분리', csDisp.disposed === true && contact.dispose() === csDisp && csScene.children.indexOf(contact.mesh) < 0);

/* ════════════════ 6. 모바일/iOS 가드 ════════════════ */
const profDesktop = detectDeviceProfile({ userAgent: CHROME_UA, platform: 'Win32', maxTouchPoints: 0, hardwareConcurrency: 16, deviceMemory: 16, webgl2: true });
check('데스크톱 프로파일', profDesktop.isIOS === false && profDesktop.isMobile === false && profDesktop.pixelRatioCap === 2.0 && profDesktop.initialShadowTier === 'HIGH' && profDesktop.halfFloatFBO === true && profDesktop.postPath === 'halffloat-fbo');
const profIos = detectDeviceProfile({ userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5, hardwareConcurrency: 6, deviceMemory: 4, webgl2: true });
check('iPhone 프로파일: iOS·Safari·pixelRatio 1.5 상한', profIos.isIOS === true && profIos.isSafari === true && profIos.isMobile === true && profIos.pixelRatioCap === 1.5);
check('iPhone: HalfFloat FBO 우회·직접 ACES 경로', profIos.halfFloatFBO === false && profIos.postPath === 'direct-acES' && profIos.reasons.includes('ios-safari-webkit'));
const profIpad = detectDeviceProfile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5, webgl2: true });
check('iPadOS(MacIntel+터치) iOS 판정', profIpad.isIOS === true && profIpad.halfFloatFBO === false);
const profIosLow = detectDeviceProfile({ userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5, hardwareConcurrency: 4, deviceMemory: 3, webgl2: true });
check('저사양 iPhone: LOW(512)·lowEnd', profIosLow.lowEnd === true && profIosLow.initialShadowTier === 'LOW' && profIosLow.initialShadowMapSize === 512 && profIosLow.recommendedTier === 'LOW');
const profAndroidLow = detectDeviceProfile({ userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 5, hardwareConcurrency: 4, deviceMemory: 4, webgl2: true });
check('저사양 Android: 512·FBO 우회', profAndroidLow.lowEnd === true && profAndroidLow.initialShadowTier === 'LOW' && profAndroidLow.halfFloatFBO === false && profAndroidLow.pixelRatioCap === 1.75);
const profNoWebgl2 = detectDeviceProfile({ userAgent: CHROME_UA, platform: 'Win32', webgl2: false });
check('WebGL1: HalfFloat FBO 불가', profNoWebgl2.halfFloatFBO === false && profNoWebgl2.postPath === 'direct-acES');

const stubDesktop = makeStubRenderer();
const guardD = createRenderSafetyGuard(THREE, stubDesktop, { env: { userAgent: CHROME_UA, platform: 'Win32', maxTouchPoints: 0, devicePixelRatio: 3 } });
let infoD = guardD.getInfo();
check('가드 데스크톱: HalfFloat 허용·PCFSoft 설정', infoD.allowHalfFloatFBO === true && infoD.postPath === 'halffloat-fbo' && guardD.configureShadowRenderer() === THREE.PCFSoftShadowMap && stubDesktop.shadowMap.enabled === true && stubDesktop.shadowMap.type === THREE.PCFSoftShadowMap);
const prD = guardD.applyPixelRatio(3, 1920, 1080);
check('가드 pixelRatio 3 → 상한 2.0', prD === 2.0 && stubDesktop._pr === 2.0 && stubDesktop._w === 1920 && stubDesktop._h === 1080);
check('가드 tier factor 0.75 → 1.5', guardD.applyPixelRatio(3, 1920, 1080, 0.75) === 1.5);
const rtD = guardD.createHalfFloatTarget(1280, 720);
check('가드 HalfFloat 렌더타깃 생성', rtD && rtD.isWebGLRenderTarget && rtD.texture.type === THREE.HalfFloatType && rtD.width === 1280 && rtD.height === 720);
rtD.dispose();

const stubIos = makeStubRenderer();
const guardI = createRenderSafetyGuard(THREE, stubIos, { env: { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5, devicePixelRatio: 3 } });
const infoI = guardI.getInfo();
check('가드 iOS: HalfFloat FBO 자동 우회', infoI.isIOS === true && infoI.allowHalfFloatFBO === false && infoI.halfFloatBypassed === true && infoI.bypassReasons.includes('ios-safari') && infoI.postPath === 'direct-acES');
check('가드 iOS: pixelRatio 3 → 1.5 클램프', guardI.applyPixelRatio(3, 390, 844) === 1.5 && stubIos._pr === 1.5);
check('가드 iOS: HalfFloat 타깃 미생성(null)', guardI.createHalfFloatTarget(390, 844) === null);
const stubNoExt = makeStubRenderer({ extHas: () => false });
const guardNoExt = createRenderSafetyGuard(THREE, stubNoExt, { env: { userAgent: CHROME_UA } });
check('가드: HalfFloat 확장 없으면 우회', guardNoExt.getInfo().allowHalfFloatFBO === false && guardNoExt.getInfo().bypassReasons.includes('no-half-float-ext') && guardNoExt.getInfo().postPath === 'direct-acES');
const guardForced = createRenderSafetyGuard(THREE, makeStubRenderer(), { env: { userAgent: CHROME_UA }, forceBypass: true });
check('가드: forceBypass 우회', guardForced.getInfo().allowHalfFloatFBO === false && guardForced.getInfo().bypassReasons.includes('forced'));
check('가드 dispose', guardD.dispose().disposed === true && guardD.isDisposed() === true && guardD.applyPixelRatio(1) === null);

/* ── ACES 패스 (HalfFloat / 우회) ── */
check('POST_GRADE_SHADER ACES·sRGB 포함', POST_GRADE_SHADER.fragment.includes('dcACES') && POST_GRADE_SHADER.fragment.includes('dcLinearToSRGB') && POST_GRADE_SHADER.fragment.includes('uExposure'));
const stubR1 = makeStubRenderer();
const guardP1 = createRenderSafetyGuard(THREE, stubR1, { env: { userAgent: CHROME_UA } });
const scP = new THREE.Scene(); const camP = new THREE.PerspectiveCamera();
const postOn = createPostGradePass(THREE, stubR1, scP, camP, { guard: guardP1, width: 640, height: 360, exposure: 1.1, vignette: 0.3 });
check('ACES 패스: 데스크톱 HalfFloat FBO 활성', postOn.enabled === true && postOn.path === 'halffloat-fbo' && postOn.renderTarget && stubR1.toneMapping === THREE.NoToneMapping);
postOn.render();
check('ACES 패스 render: RT → 합성 2패스', stubR1.calls === 2 && stubR1.rtLog[0] === 'RT' && stubR1.rtLog[1] === null && postOn.getStats().composited === 1);
check('ACES 패스 setSize/setExposure/setVignette', postOn.setSize(800, 450) === true && postOn.renderTarget.width === 800 && postOn.setExposure(1.2) === true && postOn.setVignette(0.4) === true && postOn.getStats().exposure === 1.2 && postOn.getStats().vignette === 0.4);
const postOnDisp = postOn.dispose();
check('ACES 패스 dispose 멱등', postOnDisp.disposed === true && postOn.dispose() === postOnDisp && postOn.render() === false);
const stubR2 = makeStubRenderer();
const guardP2 = createRenderSafetyGuard(THREE, stubR2, { env: { userAgent: IPHONE_UA } });
const postIos = createPostGradePass(THREE, stubR2, scP, camP, { guard: guardP2, width: 390, height: 844, exposure: 1.05 });
check('ACES 패스: iPhone 가드 → 직접 ACES 우회', postIos.enabled === false && postIos.path === 'direct-acES' && postIos.renderTarget === null && stubR2.toneMapping === THREE.ACESFilmicToneMapping && stubR2.outputEncoding === THREE.sRGBEncoding && near(stubR2.toneMappingExposure, 1.05));
postIos.render();
check('ACES 패스 우회 render: renderer.render 1회·RT 미사용', stubR2.calls === 1 && stubR2.rtLog.length === 0);
postIos.setExposure(0.9);
check('ACES 우회 setExposure → renderer.toneMappingExposure', near(stubR2.toneMappingExposure, 0.9));
postIos.dispose();
guardP1.dispose(); guardP2.dispose();

/* ════════════════ 7. 프레임 타임 p95 동적 가드 ════════════════ */
const samples = Array.from({ length: 100 }, (_, i) => i + 1);
check('percentile95(1..100)=95', percentile95(samples) === 95 && percentile(samples, 0.5) === 50 && percentile([], 0.95) === 0 && percentile([7], 0.95) === 7);
check('RENDER_TIER_BUDGETS 4단계', RENDER_TIER_IDS.length === 4 && RENDER_TIER_BUDGETS.HIGH.shadowTier === 'HIGH' && RENDER_TIER_BUDGETS.MEDIUM.shadowMapSize === 1024 && RENDER_TIER_BUDGETS.LOW.shadowMapSize === 512 && RENDER_TIER_BUDGETS.MINIMAL.shadowTier === 'CONTACT_ONLY' && RENDER_TIER_BUDGETS.MINIMAL.particleDensity < RENDER_TIER_BUDGETS.HIGH.particleDensity);
throws(() => createFrameGuard(THREE, { p95BudgetMs: 15, recoverP95Ms: 16 }), RangeError, 'p95 recover < budget 검증');
throws(() => createFrameGuard(THREE, { warmupFrames: 100, windowSize: 16 }), RangeError, 'warmup ≤ window 검증');
throws(() => createFrameGuard(THREE, { initialTier: 'ULTRA' }), RangeError, 'frame guard tier 검증');
{
  const shadowLog = [], contactLog = [], particleLog = [], tierLog = [], prLog = [];
  const shadowStub = { setTier(t, r) { shadowLog.push(t + ':' + r); } };
  const contactStub = { setFallbackMode(b) { contactLog.push(b); } };
  const particleStub = { setDensity(d) { particleLog.push(d); } };
  const guardStub = { getInfo() { return { maxPixelRatio: 2.0 }; }, applyPixelRatio(dpr, w, h, f) { prLog.push(f); return f; } };
  const fg = createFrameGuard(THREE, {
    windowSize: 16, warmupFrames: 8, p95BudgetMs: 19.5, recoverP95Ms: 13.8, downgradeSustainMs: 300, upgradeSustainMs: 600, cooldownMs: 400,
    dpr: 2, width: 1280, height: 720, shadowSystem: shadowStub, contactShadow: contactStub, particleSystem: particleStub, guard: guardStub,
    onTierChange: (b, prev, reason) => tierLog.push(prev + '->' + b.tier + ':' + reason),
  });
  check('프레임 가드 초기 HIGH·연결 반영', fg.getTier() === 'HIGH' && shadowLog[0] === 'HIGH:frame-guard:init' && contactLog[0] === false && prLog.length === 1 && near(prLog[0], 1.0));
  let steps = 0;
  while (fg.getTier() === 'HIGH' && steps < 120) { fg.update(26); steps += 1; }
  check('p95 초과 지속 → MEDIUM 강등', fg.getTier() === 'MEDIUM' && steps <= 40 && shadowLog.includes('MEDIUM:frame-guard:downgrade-p95') && particleLog.includes(0.70) && fg.getP95() === 26);
  steps = 0;
  while (fg.getTier() === 'MEDIUM' && steps < 120) { fg.update(26); steps += 1; }
  check('계속 초과 → LOW 강등(512)', fg.getTier() === 'LOW' && shadowLog.includes('LOW:frame-guard:downgrade-p95') && fg.getBudget().shadowMapSize === 512 && particleLog.includes(0.45));
  steps = 0;
  while (fg.getTier() === 'LOW' && steps < 120) { fg.update(26); steps += 1; }
  check('계속 초과 → MINIMAL(접지 폴백)', fg.getTier() === 'MINIMAL' && shadowLog.includes('CONTACT_ONLY:frame-guard:downgrade-p95') && contactLog.includes(true) && particleLog.includes(0.25) && tierLog.length === 3);
  fg.update(26);
  check('MINIMAL 바닥 유지', fg.getTier() === 'MINIMAL' && fg.getStats().changes === 3);
  // 복구: 11ms 안정 → 쿨다운/지속 후 한 단계 복구
  steps = 0;
  while (fg.getTier() === 'MINIMAL' && steps < 400) { fg.update(11); steps += 1; }
  check('p95 안정 시 히스테리시스 복구(MINIMAL→LOW)', fg.getTier() === 'LOW' && steps > 10 && fg.getStats().changes === 4 && fg.getP95() === 11);
  check('복구 시 접지 폴백 해제', contactLog[contactLog.length - 1] === false && shadowLog[shadowLog.length - 1].startsWith('LOW:frame-guard:upgrade-p95'));
  const stFg = fg.getStats();
  check('프레임 가드 통계', stFg.tier === 'LOW' && stFg.transitions.length === 4 && stFg.callbackErrors === 0 && stFg.shadowErrors === 0 && Number.isFinite(stFg.p50Ms) && Number.isFinite(stFg.p95Ms));
  check('pixelRatio 티어 반영', prLog.length >= 5 && near(prLog[0], 1.0) && prLog.some((f) => near(f, 0.5)) && near(prLog[prLog.length - 1], 1.25 / 2));
  // 수동 setTier / reset / 무효 입력
  fg.setTier('HIGH', 'manual'); check('수동 setTier', fg.getTier() === 'HIGH' && shadowLog[shadowLog.length - 1] === 'HIGH:frame-guard:manual');
  check('update(NaN) 무시', fg.update(NaN) === 'HIGH' && fg.update(0) === 'HIGH');
  fg.reset(); check('reset', fg.getTier() === 'HIGH' && fg.getStats().frames === 0 && fg.getStats().changes === 0);
  const fgDisp = fg.dispose();
  check('프레임 가드 dispose 멱등', fgDisp.disposed === true && fg.dispose() === fgDisp && fg.update(16) === null && fg.isDisposed() === true);
  const fgProf = createFrameGuard(THREE, { profile: profIos });
  check('모바일 프로파일 초기 티어 MEDIUM', fgProf.getTier() === 'MEDIUM' && fgProf.getBudget().shadowTier === 'MEDIUM');
  fgProf.dispose();
  const fgLow = createFrameGuard(THREE, { profile: profIosLow });
  check('저사양 프로파일 초기 티어 LOW', fgLow.getTier() === 'LOW' && fgLow.getBudget().shadowMapSize === 512);
  fgLow.dispose();
}

console.log('QA_DARKCHOCO_RENDER_V48 ' + pass + '/' + (pass + fail) + ' PASS' + (fail > 0 ? ' — FAIL ' + fail : ''));
process.exit(fail > 0 ? 1 : 0);
