// test_darkchoco_v49_part20.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.18 (차기 20탄)
//   「ASTRA 공통 코어(#501 셰이더 레지스트리 · #506 씬 상태 소유권 · #507 프레임 작업 스케줄러) ↔ 다크초코 v4.9 실전 어댑터」 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_darkchoco_v49_part20.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 리얼 THREE 로 검증
//  · main 에 병합된 실제 astra 코어 3종(#501/#506/#507)을 import 해 연동 계약을 그대로 검증
//    - astra_shader_patch_registry_v49.js (createShaderPatchRegistry)
//    - astra_scene_state_ownership_v49.js (createSceneStateOwnership · atmosphereTargets)
//    - astra_frame_work_scheduler_v49.js (createFrameWorkScheduler)
//  · 정적 규율(no Math.random · import 0 · no window/document/eval · no bare require · RenderTarget/Texture 0)
//  · ① AstraShaderAdapter — 표준 슬롯/우선순위 · 스펙 fail-closed · 등록/탈부착 원자성 · 실제 r147 ShaderLib 표준 셰이더 주입 ·
//       uniform 객체 참조 연결 · seek() uniform 동기화(별도 백 복사 포함) · 훅 충돌 보호/롤백 · 캐시키 결정성 · dispose 멱등
//  · ② AstraSceneStateAdapter — atmosphereTargets 해석(#504 규칙) · #506 목표 집합 일치 · 독점 클레임/충돌 차단(busy) ·
//       attach 실패 원복/격리 · detach 원복 확인 · 재시도 · 이전 lease 보호 · dispose/close
//  · ③ AstraFrameBudgetAdapter — 안전 예산(budget-reserve) · submitSlice/submitStep/submitPrewarm(#476 모의) ·
//       프레임당 1조각 순차 · 의존성 대기/차단 · 오류 전파 · 예산 초과 보고 · maxSlices · cancel/forget · dispose
//  · 통합: 세 어댑터를 한 장면에서 함께 구동 후 전부 원복
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createShaderPatchRegistry } from '../src/dungeon/astra_shader_patch_registry_v49.js';
import { createSceneStateOwnership, atmosphereTargets } from '../src/dungeon/astra_scene_state_ownership_v49.js';
import { createFrameWorkScheduler } from '../src/dungeon/astra_frame_work_scheduler_v49.js';
import ADAPTER, {
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  SHADER_SLOT_PRESETS, SHADER_SLOT_NAMES, SHADER_PRIORITY_RANGE, shaderSlotPriority, normalizeShaderEffectSpec,
  createAstraShaderAdapter, AstraShaderAdapterV49,
  resolveAtmosphereTargets, createAstraSceneStateAdapter, AstraSceneStateAdapterV49,
  createAstraFrameBudgetAdapter, AstraFrameBudgetAdapterV49,
} from '../src/dungeon/darkchoco_astra_core_adapter_v49.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
function throwsType(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (ctor ? err instanceof ctor : true));
  if (err && ctor && !(err instanceof ctor)) console.log('  → got ' + err.constructor.name + ': ' + err.message);
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const SRC = readFileSync(new URL('../src/dungeon/darkchoco_astra_core_adapter_v49.js', import.meta.url), 'utf8');

/* ════════════════════ 1. 정적 규율 · 모듈 규격 · 메타 ════════════════════ */
check('r147 vendor 로드 (REVISION 147)', THREE.REVISION === '147');
check('no Math.random', !/Math\.random\s*\(/.test(SRC));
check('no window/document/eval/new Function', !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/\beval\s*\(/.test(SRC) && !/new Function\s*\(/.test(SRC));
check('zero imports / zero require (pure injected module)', !/^\s*import\s/m.test(SRC) && !/\brequire\s*\(/.test(SRC));
check('zero RenderTarget / Texture / HalfFloat (texture memory 0MB)', !/WebGLRenderTarget/.test(SRC) && !/DataTexture/.test(SRC) && !/CanvasTexture/.test(SRC) && !/new THREE\.Texture\s*\(/.test(SRC) && !/HalfFloatType/.test(SRC));
check('no addEventListener / rAF / setTimeout / Date.now / performance.now', !/addEventListener\s*\(/.test(SRC) && !/requestAnimationFrame\s*\(/.test(SRC) && !/setTimeout\s*\(/.test(SRC) && !/Date\.now\s*\(/.test(SRC) && !/performance\.now\s*\(/.test(SRC));
check('module id/version 49.18.0', MODULE_ID === 'darkchoco_astra_core_adapter_v49' && MODULE_VERSION === '49.18.0');
check('ASTRA_CORE_IDS 3종', ASTRA_CORE_IDS.shaderRegistry === 'astra_shader_patch_registry_v49' && ASTRA_CORE_IDS.sceneStateOwnership === 'astra_scene_state_ownership_v49' && ASTRA_CORE_IDS.frameWorkScheduler === 'astra_frame_work_scheduler_v49' && ADAPTER_DEPENDENCY_IDS.length === 3);
check('BLOCK_META lifecycle deps = ADAPTER_DEPENDENCY_IDS(3종)', BLOCK_META.id === MODULE_ID && BLOCK_META.version === MODULE_VERSION && BLOCK_META.kind === 'lifecycle' && Array.isArray(BLOCK_META.deps) && BLOCK_META.deps === ADAPTER_DEPENDENCY_IDS && BLOCK_META.deps.length === 3 && BLOCK_META.deps.join() === ASTRA_CORE_IDS.shaderRegistry + ',' + ASTRA_CORE_IDS.sceneStateOwnership + ',' + ASTRA_CORE_IDS.frameWorkScheduler && Object.isFrozen(BLOCK_META) && Object.isFrozen(BLOCK_META.deps));
check('DISPOSED_RESULT 공통 규약(동결 · ok:false · reason disposed)', Object.isFrozen(DISPOSED_RESULT) && DISPOSED_RESULT.ok === false && DISPOSED_RESULT.reason === 'disposed' && ADAPTER.DISPOSED_RESULT === DISPOSED_RESULT);
check('BUDGET_META 추가 부하 0', BUDGET_META.textureMemoryMB === 0 && BUDGET_META.renderTargets === 0 && BUDGET_META.extraLights === 0 && BUDGET_META.drawCallsAddedPerShaderAdapter === 0 && BUDGET_META.drawCallsAddedPerSceneStateAdapter === 0 && BUDGET_META.drawCallsAddedPerFrameBudgetAdapter === 0 && BUDGET_META.defaultMaxSliceMs === 2 && Object.isFrozen(BUDGET_META));
check('표준 슬롯 5종 · priority 단조(slope 100 < caustics 200 < glint 300 < aura 400 < custom 500)',
  SHADER_SLOT_NAMES.length === 5 && SHADER_SLOT_PRESETS.slope.priority === 100 && SHADER_SLOT_PRESETS.caustics.priority === 200
  && SHADER_SLOT_PRESETS.glint.priority === 300 && SHADER_SLOT_PRESETS.aura.priority === 400 && SHADER_SLOT_PRESETS.custom.priority === 500
  && Object.isFrozen(SHADER_SLOT_PRESETS) && Object.isFrozen(SHADER_SLOT_NAMES) && Object.isFrozen(SHADER_PRIORITY_RANGE));
check('shaderSlotPriority 조회/미지 슬롯 null', shaderSlotPriority('slope') === 100 && shaderSlotPriority('nope') === null && shaderSlotPriority(null) === null);
check('default export 배선', ADAPTER && ADAPTER.createAstraShaderAdapter === createAstraShaderAdapter && ADAPTER.createAstraSceneStateAdapter === createAstraSceneStateAdapter
  && ADAPTER.createAstraFrameBudgetAdapter === createAstraFrameBudgetAdapter && ADAPTER.createAstraShaderAdapter === createAstraShaderAdapter
  && ADAPTER.AstraShaderAdapterV49 === AstraShaderAdapterV49 && ADAPTER.AstraSceneStateAdapterV49 === AstraSceneStateAdapterV49 && ADAPTER.AstraFrameBudgetAdapterV49 === AstraFrameBudgetAdapterV49
  && ADAPTER.BLOCK_META === BLOCK_META && ADAPTER.BUDGET_META === BUDGET_META && ADAPTER.SHADER_SLOT_PRESETS === SHADER_SLOT_PRESETS
  && ADAPTER.resolveAtmosphereTargets === resolveAtmosphereTargets && ADAPTER.normalizeShaderEffectSpec === normalizeShaderEffectSpec);
check('brief 핸들 3종 동결·create 배선', ['AstraShaderAdapterV49', 'AstraSceneStateAdapterV49', 'AstraFrameBudgetAdapterV49'].every((k) => ADAPTER[k] && Object.isFrozen(ADAPTER[k]) && ADAPTER[k].id === k && typeof ADAPTER[k].create === 'function'));
check('AstraShaderAdapterV49 슬롯/규격 핸들', AstraShaderAdapterV49.slots === SHADER_SLOT_PRESETS && AstraShaderAdapterV49.slotNames === SHADER_SLOT_NAMES && AstraShaderAdapterV49.priorityRange === SHADER_PRIORITY_RANGE && AstraShaderAdapterV49.normalizeSpec === normalizeShaderEffectSpec && AstraShaderAdapterV49.slotPriority === shaderSlotPriority);

/* ════════════════════ 2. ① AstraShaderAdapter ════════════════════ */
// v4.9 이펙트(#499/#497/#490)의 주입 앵커 규격을 축약한 미니 주입기 — 실제 r147 ShaderLib.standard 소스에 주입한다.
function miniSlopeVertex(src) {
  if (src.indexOf('v49SnowWorld') >= 0) return src;
  return src.replace('#include <common>', '#include <common>\nvarying vec3 v49SnowWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nv49SnowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
}
function miniSlopeFragment(src) {
  if (src.indexOf('v49SnowCover') >= 0) return src;
  return src.replace('#include <common>', '#include <common>\nuniform float uSnowTime;\nuniform vec4 uSnowA;\nvarying vec3 v49SnowWorld;')
    .replace('#include <map_fragment>', '#include <map_fragment>\nfloat v49SnowCover = clamp( uSnowA.x, 0.0, 1.0 ); // v49SnowCover')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( v49SnowCover ) * 0.01;');
}
function miniCausticsVertex(src) {
  if (src.indexOf('v49CaustWorld') >= 0) return src;
  return src.replace('#include <common>', '#include <common>\nvarying vec3 v49CaustWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nv49CaustWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
}
function miniCausticsFragment(src) {
  if (src.indexOf('uCaustTime') >= 0) return src;
  return src.replace('#include <common>', '#include <common>\nuniform float uCaustTime;\nuniform vec4 uCaustA;\nvarying vec3 v49CaustWorld;')
    .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb += vec3( 0.02 ) * uCaustA.x * sin( uCaustTime + v49CaustWorld.x ); // v49Caustics');
}
function miniGlintVertex(src) {
  if (src.indexOf('v49GlintWorld') >= 0) return src;
  return src.replace('#include <common>', '#include <common>\nvarying vec3 v49GlintWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nv49GlintWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
}
function miniGlintFragment(src) {
  if (src.indexOf('uGlintTime') >= 0) return src;
  return src.replace('#include <common>', '#include <common>\nuniform float uGlintTime;\nuniform vec4 uGlintA;\nvarying vec3 v49GlintWorld;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( 0.03 ) * uGlintA.x * pow( max( 0.0, sin( uGlintTime + v49GlintWorld.x ) ), 6.0 ); // v49Glint');
}
// v4.9 매니저 규격( uniforms + seek(t) ) 을 흉내낸 미니 이펙트 매니저.
function makeFx(kind) {
  const mk = (uniforms, timeName) => ({
    kind,
    uniforms,
    time: 0,
    seek(t) {
      if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) return false;
      this.time = t;
      uniforms[timeName].value = t;
      return true;
    },
  });
  if (kind === 'slope') return mk({ uSnowTime: { value: 0 }, uSnowA: { value: new THREE.Vector4(0.82, 0.16, 0.92, 0.55) } }, 'uSnowTime');
  if (kind === 'caustics') return mk({ uCaustTime: { value: 0 }, uCaustA: { value: new THREE.Vector4(0.55, 0.13, 1.7, 0.9) } }, 'uCaustTime');
  return mk({ uGlintTime: { value: 0 }, uGlintA: { value: new THREE.Vector4(0.85, 0.3, 2.2, 0.8) } }, 'uGlintTime');
}
const SLOPE_PROGRAM_KEY = 'v49-snow-slope-overlay-1';
const CAUSTICS_PROGRAM_KEY = 'v49-water-caustics-1';
const GLINT_PROGRAM_KEY = 'v49-gem-armor-glint-1';
const slopeFx = makeFx('slope'), caustFx = makeFx('caustics'), glintFx = makeFx('glint');
const SLOPE_SPEC = { id: 'v49_slope_overlay_v1', slot: 'slope', programKey: SLOPE_PROGRAM_KEY, injectVertex: miniSlopeVertex, injectFragment: miniSlopeFragment, effect: slopeFx };
const CAUSTICS_SPEC = { id: 'v49_water_caustics_v1', slot: 'caustics', programKey: CAUSTICS_PROGRAM_KEY, injectVertex: miniCausticsVertex, injectFragment: miniCausticsFragment, effect: caustFx };
const GLINT_SPEC = { id: 'v49_gem_glint_v1', slot: 'glint', programKey: GLINT_PROGRAM_KEY, injectVertex: miniGlintVertex, injectFragment: miniGlintFragment, effect: glintFx };

function compileWithStandard(material) {
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

/* ── 2-1. 스펙 정규화 fail-closed ── */
{
  const base = { id: 'fx_a', slot: 'slope', programKey: 'pk-a', injectFragment: (s) => s };
  const n = normalizeShaderEffectSpec(base);
  check('spec 정규화: slot 기본 priority 100 · injectFragment만 있어도 허용 · frozen', n.slot === 'slope' && n.priority === 100 && n.injectVertex === null && n.uniforms === null && n.uniformNames.length === 0 && Object.isFrozen(n) && Object.isFrozen(n.uniformNames));
  const n2 = normalizeShaderEffectSpec({ id: 'fx_b', programKey: 'pk-b', injectVertex: (s) => s });
  check('spec 정규화: slot 생략 → custom 500', n2.slot === 'custom' && n2.priority === 500);
  const n3 = normalizeShaderEffectSpec({ id: 'fx_c', slot: 'glint', priority: 250, programKey: 'pk-c', injectFragment: (s) => s });
  check('spec 정규화: 명시 priority 우선', n3.priority === 250);
  const n4 = normalizeShaderEffectSpec({ id: 'fx_d', slot: 'aura', programKey: 'pk-d', injectFragment: (s) => s, uniforms: { uX: { value: 1 } } });
  check('spec 정규화: uniformNames 생략 → Object.keys(uniforms)', n4.uniformNames.length === 1 && n4.uniformNames[0] === 'uX');
  throwsType(() => normalizeShaderEffectSpec(null), TypeError, 'spec null → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ programKey: 'pk', injectFragment: (s) => s }), TypeError, 'id 누락 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: '   ', programKey: 'pk', injectFragment: (s) => s }), TypeError, '공백 id → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', slot: 'nope', programKey: 'pk', injectFragment: (s) => s }), TypeError, '알 수 없는 slot → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', priority: 1.5, programKey: 'pk', injectFragment: (s) => s }), TypeError, '소수 priority → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', priority: 1001, programKey: 'pk', injectFragment: (s) => s }), RangeError, 'priority 범위 초과 → RangeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', injectFragment: (s) => s }), TypeError, 'programKey 누락 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk' }), TypeError, '주입 함수 없음 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk', injectVertex: 'nope' }), TypeError, 'injectVertex 비함수 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk', injectFragment: (s) => s, bogus: 1 }), TypeError, '알 수 없는 옵션 키 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk', injectFragment: (s) => s, uniforms: { uX: { value: 1 } }, uniformNames: ['uY'] }), TypeError, 'uniformNames 누락 이름 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk', injectFragment: (s) => s, uniforms: { uX: 5 } }), TypeError, '{value} 아닌 uniform → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk', injectFragment: (s) => s, effect: 5 }), TypeError, 'effect 비객체 → TypeError');
  throwsType(() => normalizeShaderEffectSpec({ id: 'x', programKey: 'pk', injectFragment: (s) => s, seek: 5 }), TypeError, 'seek 비함수 → TypeError');
}

/* ── 2-2. 생성자 검증 ── */
throwsType(() => createAstraShaderAdapter(null, createShaderPatchRegistry(THREE)), TypeError, 'adapter: THREE null → TypeError');
throwsType(() => createAstraShaderAdapter(THREE, null), TypeError, 'adapter: registry null → TypeError');
throwsType(() => createAstraShaderAdapter(THREE, { register() {} }), TypeError, 'adapter: 불완전 registry → TypeError');
throwsType(() => createAstraShaderAdapter(THREE, createShaderPatchRegistry(THREE), { bogus: 1 }), TypeError, 'adapter: 알 수 없는 옵션 → TypeError');
throwsType(() => createAstraShaderAdapter(THREE, createShaderPatchRegistry(THREE), { name: '' }), TypeError, 'adapter: 빈 name → TypeError');

/* ── 2-3. 표준 슬롯/우선순위 등록 · 실제 r147 표준 셰이더 주입 · uniform 참조 ── */
{
  const registry = createShaderPatchRegistry(THREE);
  const adapter = createAstraShaderAdapter(THREE, registry, { name: 'shader_test' });
  check('adapter kind/name/disposed', adapter.kind === 'astra_shader_adapter' && adapter.name === 'shader_test' && adapter.disposed === false && adapter.attachedMaterials === 0);
  const def = adapter.define(SLOPE_SPEC);
  check('define ok · priority 100 · uniformNames', def.ok === true && def.id === 'v49_slope_overlay_v1' && def.slot === 'slope' && def.priority === 100 && def.programKey === SLOPE_PROGRAM_KEY && def.uniformNames.length === 2);
  throwsType(() => adapter.define(SLOPE_SPEC), Error, 'define 중복 id → Error');

  const mat = new THREE.MeshStandardMaterial();
  const origHook = mat.onBeforeCompile, origKey = mat.customProgramCacheKey, origVersion = mat.version;
  // 역순(glint → caustics → slope) 으로 붙여도 priority 순서(slope 100 → caustics 200 → glint 300)로 주입되어야 한다.
  const leaseG = adapter.attach(mat, GLINT_SPEC);
  const leaseC = adapter.attach(mat, CAUSTICS_SPEC);
  const leaseS = adapter.attach(mat, 'v49_slope_overlay_v1');
  check('attach 3종 ok (inline · inline · 정의 id)', leaseG.ok && leaseC.ok && leaseS.ok && leaseS.priority === 100 && leaseC.priority === 200 && leaseG.priority === 300);
  check('attach 후 material.needsUpdate(version+3)', mat.version === origVersion + 3);
  check('registry.inspect ids 3종', registry.inspect(mat).ids.join(',') === 'v49_slope_overlay_v1,v49_water_caustics_v1,v49_gem_glint_v1');

  const shader = compileWithStandard(mat);
  const v = shader.vertexShader, f = shader.fragmentShader;
  check('vertex 주입 마커 3종', v.includes('v49SnowWorld') && v.includes('v49CaustWorld') && v.includes('v49GlintWorld'));
  check('fragment 주입 마커 3종', f.includes('v49SnowCover') && f.includes('v49Caustics') && f.includes('v49Glint'));
  check('uniform 객체 참조 연결(같은 객체)', shader.uniforms.uSnowTime === slopeFx.uniforms.uSnowTime && shader.uniforms.uSnowA === slopeFx.uniforms.uSnowA
    && shader.uniforms.uCaustTime === caustFx.uniforms.uCaustTime && shader.uniforms.uGlintTime === glintFx.uniforms.uGlintTime);
  check('uniform 참조 공유 — effect 변경이 컴파일 셰이더에 즉시 반영', (() => { slopeFx.seek(1.5); return shader.uniforms.uSnowTime.value === 1.5; })());
  slopeFx.seek(0);

  // seek() uniform 동기화 — 모든 이펙트 시간 일괄 갱신
  const seekRes = adapter.seek(2.25);
  check('seek(2.25): ok · effects 3 · uniformsSynced 6', seekRes.ok === true && seekRes.time === 2.25 && seekRes.effects === 3 && seekRes.uniformsSynced === 6);
  check('seek 후 uniform 값 3종 2.25 · effect.time 동기화', shader.uniforms.uSnowTime.value === 2.25 && shader.uniforms.uCaustTime.value === 2.25 && shader.uniforms.uGlintTime.value === 2.25
    && slopeFx.time === 2.25 && caustFx.time === 2.25 && glintFx.time === 2.25);
  check('seek 음수/finite 아님 → ok false', adapter.seek(-1).ok === false && adapter.seek(NaN).ok === false && adapter.seek(Infinity).ok === false);
  check('stats: seeks 1 · lastSeek 2.25 · applies 3(패치 3종×컴파일 1회) · registryPatches 3', adapter.stats().seeks === 1 && adapter.stats().lastSeek === 2.25 && adapter.stats().applies === 3 && adapter.stats().registryPatches === 3);

  // 중복 attach 차단(원자성)
  const dup = adapter.attach(mat, GLINT_SPEC);
  check('같은 재질 같은 이펙트 중복 attach → duplicate', dup.ok === false && dup.reason === 'duplicate' && dup.materialIndex === 0);

  // 캐시 키: 이펙트 구성/순서와 무관하게 결정적
  const mat2 = new THREE.MeshStandardMaterial();
  adapter.attach(mat2, SLOPE_SPEC); adapter.attach(mat2, CAUSTICS_SPEC); adapter.attach(mat2, GLINT_SPEC);
  check('customProgramCacheKey 결정성(등록 순서 무관)', mat.customProgramCacheKey() === mat2.customProgramCacheKey());
  const keyBefore = mat.customProgramCacheKey();
  check('partial detach: glint 만 제거 → 1 · 키 변경', adapter.detach(mat, 'v49_gem_glint_v1') === 1 && mat.customProgramCacheKey() !== keyBefore);
  const shader2 = compileWithStandard(mat);
  check('partial detach 후 glint 마커만 사라짐', !shader2.fragmentShader.includes('v49Glint') && shader2.fragmentShader.includes('v49SnowCover') && shader2.fragmentShader.includes('v49Caustics'));
  check('leaseS/leaseC 유효 · glint lease released(마지막 엔트리 반납)', leaseG.released === true && leaseS.released === false && leaseC.released === false);

  // 나머지 detach → 원훅 정확 복원
  check('남은 2종 detach → 2', adapter.detach(mat) === 2);
  check('정확 원복: onBeforeCompile === 원본 · own hook 제거 · 캐시키 원본', mat.onBeforeCompile === origHook && mat.customProgramCacheKey === origKey && !Object.hasOwn(mat, 'onBeforeCompile') && !Object.hasOwn(mat, 'customProgramCacheKey'));
  check('lease 재반납 멱등 true', leaseS.release() === true && leaseC.release() === true && leaseG.release() === true);
  check('registry 통계: mat2 3패치만 남음 · patches 3 materials 1', registry.stats().patches === 3 && registry.stats().materials === 1 && adapter.attachedMaterials === 1);

  // 남은 mat2 lease 정리
  adapter.detach(mat2);
  check('전부 반납 후 registry 0/0', registry.stats().patches === 0 && registry.stats().materials === 0 && adapter.attachedMaterials === 0);
  const rep = adapter.dispose();
  check('dispose 보고: disposed · released 0 · errors 0 · remaining 0', rep.disposed === true && rep.kind === 'astra_shader_adapter' && rep.errors === 0 && rep.remainingPatches === 0 && rep.remainingMaterials === 0);
  check('dispose 멱등(같은 보고 참조)', adapter.dispose() === rep);
  check('dispose 후 attach/seek/detach/syncUniformValues 차단 — DISPOSED_RESULT 규약', adapter.attach(mat, GLINT_SPEC).reason === 'disposed' && adapter.seek(1).ok === false && adapter.seek(1).reason === 'disposed' && adapter.detach(mat) === DISPOSED_RESULT && adapter.syncUniformValues() === DISPOSED_RESULT);
}

/* ── 2-3b. 실행 순서 priority 준수 — 역순 attach 무관 (별도 registry/adapter 로 추적 주입) ── */
{
  const registry = createShaderPatchRegistry(THREE);
  const adapter = createAstraShaderAdapter(THREE, registry);
  const order = [];
  const track = (id, fn) => (src) => { order.push(id); return fn(src); };
  const mat = new THREE.MeshStandardMaterial();
  // 역순(glint → caustics → slope) 으로 attach 해도 priority(100 → 200 → 300) 순서로 apply 되어야 한다.
  adapter.attach(mat, { id: 'ord_glint', slot: 'glint', programKey: 'pk-ord-glint', injectFragment: track('glint', miniGlintFragment) });
  adapter.attach(mat, { id: 'ord_caustics', slot: 'caustics', programKey: 'pk-ord-caustics', injectFragment: track('caustics', miniCausticsFragment) });
  adapter.attach(mat, { id: 'ord_slope', slot: 'slope', programKey: 'pk-ord-slope', injectFragment: track('slope', miniSlopeFragment) });
  compileWithStandard(mat);
  check('apply 실행 순서: slope(100) → caustics(200) → glint(300)', order.join(',') === 'slope,caustics,glint');
  // 같은 priority 는 #501 이 id 사전순으로 정렬한다.
  const reg2 = createShaderPatchRegistry(THREE);
  const ad2 = createAstraShaderAdapter(THREE, reg2);
  const order2 = [];
  const mat2 = new THREE.MeshStandardMaterial();
  ad2.attach(mat2, { id: 'tie_b', slot: 'custom', priority: 500, programKey: 'pk-b', injectFragment: (s) => { order2.push('b'); return s; } });
  ad2.attach(mat2, { id: 'tie_a', slot: 'custom', priority: 500, programKey: 'pk-a', injectFragment: (s) => { order2.push('a'); return s; } });
  compileWithStandard(mat2);
  check('동일 priority 는 id 사전순(a → b)', order2.join(',') === 'a,b');
  const rep = adapter.dispose();
  check('순서 테스트 정리: dispose 후 훅 원복·registry 0', rep.remainingPatches === 0 && mat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && registry.stats().patches === 0);
  ad2.dispose();
}

/* ── 2-4. 별도 uniform 백 동기화(seek 복사) · MeshPhysicalMaterial · Object3D 대상 ── */
{
  const registry = createShaderPatchRegistry(THREE);
  const adapter = createAstraShaderAdapter(THREE, registry);
  const fx = makeFx('slope');
  const sepBag = { uSnowTime: { value: 0 }, uSnowA: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const spec = { id: 'v49_slope_sep_v1', slot: 'slope', programKey: SLOPE_PROGRAM_KEY + '-sep', injectVertex: miniSlopeVertex, injectFragment: miniSlopeFragment, effect: fx, uniforms: sepBag };
  const mat = new THREE.MeshPhysicalMaterial();
  const lease = adapter.attach(mat, spec);
  check('별도 uniform 백 attach ok', lease.ok === true && lease.materialCount === 1);
  const shader = compileWithStandard(mat);
  check('별도 백은 spec.uniforms 객체 참조 연결', shader.uniforms.uSnowTime === sepBag.uSnowTime && shader.uniforms.uSnowTime !== fx.uniforms.uSnowTime);
  const res = adapter.seek(3.5);
  check('seek(3.5) → effect.uniforms → 어댑터 uniform 백 복사 동기화', res.ok === true && sepBag.uSnowTime.value === 3.5 && fx.uniforms.uSnowTime.value === 3.5);
  check('Vector4 수치 복사 동기화', sepBag.uSnowA.value.x === fx.uniforms.uSnowA.value.x && sepBag.uSnowA.value.w === fx.uniforms.uSnowA.value.w && sepBag.uSnowA.value !== fx.uniforms.uSnowA.value);
  check('syncUniformValues(단건) 반환', adapter.syncUniformValues('v49_slope_sep_v1') === 2);
  check('MeshPhysicalMaterial 원복', lease.release() === true && mat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey);

  // Object3D(그룹) 대상 — 공유 재질 1 + 고유 재질 1 → materialCount 2
  const shared = new THREE.MeshStandardMaterial();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared));
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
  const gl = adapter.attach(group, GLINT_SPEC);
  check('Object3D 그룹 attach → 고유 재질 2개', gl.ok === true && gl.materialCount === 2 && adapter.attachedMaterials === 2);
  check('그룹 detach → 2 반납', adapter.detach(group, 'v49_gem_glint_v1') === 2 && registry.stats().patches === 0);
  check('재질 아닌 대상 → no-materials', adapter.attach({}, GLINT_SPEC).reason === 'no-materials' && adapter.attach([], GLINT_SPEC).reason === 'no-materials');
  throwsType(() => adapter.attach(shared, 'unknown_effect_id'), TypeError, '미정의 effect id → TypeError');
  // 같은 id 다른 programKey 정의 모순
  adapter.define({ id: 'fx_conflict', slot: 'custom', programKey: 'pk-1', injectFragment: (s) => s });
  throwsType(() => adapter.attach(shared, { id: 'fx_conflict', slot: 'custom', programKey: 'pk-2', injectFragment: (s) => s }), Error, '같은 id 다른 스펙 → Error');
  check('실패한 attach 가 registry 를 오염시키지 않음', registry.stats().patches === 0 && registry.stats().materials === 0);
  adapter.dispose();
}

/* ── 2-5. 훅 충돌 원자적 롤백 · release 거부(blocked) 후 재시도 ── */
{
  const registry = createShaderPatchRegistry(THREE);
  const adapter = createAstraShaderAdapter(THREE, registry);
  const good = new THREE.MeshStandardMaterial(), bad = new THREE.MeshStandardMaterial();
  const goodHook = good.onBeforeCompile;
  registry.register(bad, { id: 'foreign', programKey: 'foreign-v1', apply() {} });
  bad.onBeforeCompile = function externalHook() {}; // 타 소유 훅 탈취 → #501 이 충돌로 거부
  const res = adapter.attach([good, bad], SLOPE_SPEC);
  check('부분 충돌 시 실패 반환(conflict)', res.ok === false && res.reason === 'conflict' && res.id === 'v49_slope_overlay_v1');
  check('원자적 롤백: good 패치 원복·훅 원본', registry.inspect(good).ids.length === 0 && good.onBeforeCompile === goodHook && !Object.hasOwn(good, 'onBeforeCompile'));
  check('registry: bad 의 foreign 1건만 남음', registry.stats().patches === 1 && registry.stats().materials === 1 && adapter.stats().blocked === 1);

  // release 거부(컴파일 중/외부 훅) → blocked · 상태 보존 → 복구 후 재시도 성공
  const reg2 = createShaderPatchRegistry(THREE);
  const ad2 = createAstraShaderAdapter(THREE, reg2);
  const m = new THREE.MeshStandardMaterial();
  const origHook = m.onBeforeCompile;
  const lease = ad2.attach(m, GLINT_SPEC);
  check('lease ok', lease.ok === true);
  const dispatcher = m.onBeforeCompile;
  m.onBeforeCompile = function external() {};
  check('외부 훅 탈취 중 release → false(상태 보존)', lease.release() === false && lease.released === false && ad2.stats().blocked === 1);
  m.onBeforeCompile = dispatcher;
  check('복구 후 release 재시도 → true · 원훅 정확 원복', lease.release() === true && lease.released === true && m.onBeforeCompile === origHook && !Object.hasOwn(m, 'onBeforeCompile') && reg2.stats().patches === 0);
  ad2.dispose();

  // 공유 재질 2개 중 하나만 충돌해도 부분 등록 없음 + dispose 정리
  const reg3 = createShaderPatchRegistry(THREE);
  const ad3 = createAstraShaderAdapter(THREE, reg3);
  const matA = new THREE.MeshStandardMaterial();
  ad3.attach(matA, SLOPE_SPEC); ad3.attach(matA, CAUSTICS_SPEC);
  const rep3 = ad3.dispose();
  check('dispose 다중 lease: released 2 · remaining 0 · errors 0', rep3.released === 2 && rep3.remainingPatches === 0 && rep3.remainingMaterials === 0 && rep3.errors === 0 && matA.onBeforeCompile === THREE.Material.prototype.onBeforeCompile);

  // 탈부착 후 재부착 — r147 캐시 프로그램의 스테일 uniformsList 회피(programKey epoch)
  const reg4 = createShaderPatchRegistry(THREE);
  const ad4 = createAstraShaderAdapter(THREE, reg4);
  const m4 = new THREE.MeshStandardMaterial();
  const hook4 = m4.onBeforeCompile;
  const l4a = ad4.attach(m4, GLINT_SPEC);
  const keyA = m4.customProgramCacheKey();
  const shaderA = compileWithStandard(m4);
  check('재부착 테스트: 1차 attach 컴파일 uniform 연결', l4a.ok === true && shaderA.uniforms.uGlintTime === glintFx.uniforms.uGlintTime && keyA.includes(GLINT_PROGRAM_KEY));
  ad4.detach(m4);
  const l4b = ad4.attach(m4, GLINT_SPEC);
  const keyB = m4.customProgramCacheKey();
  const shaderB = compileWithStandard(m4);
  check('재부착 시 epoch programKey 로 캐시 키 변경(#r)', l4b.ok === true && keyB !== keyA && keyB.includes(GLINT_PROGRAM_KEY + '#r'));
  check('재부착 후에도 uniform 참조 연결·seek 동기화', shaderB.uniforms.uGlintTime === glintFx.uniforms.uGlintTime && ad4.seek(4.5).ok === true && shaderB.uniforms.uGlintTime.value === 4.5);
  check('재부착 후 detach → 원훅 정확 원복', ad4.detach(m4) === 1 && m4.onBeforeCompile === hook4 && m4.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey && reg4.stats().patches === 0);
  ad4.dispose();
}

/* ════════════════════ 3. ② AstraSceneStateAdapter (#506) ════════════════════ */
function snapshotAtmo(fog, sky, light) {
  return [fog.color.r, fog.color.g, fog.color.b, fog.density, sky.r, sky.g, sky.b, light.color.r, light.color.g, light.color.b, light.intensity];
}
function sameArr(a, b, eps = 1e-12) { return a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < eps); }
function makePhaseManager(THREE, opts = {}) {
  const log = { attaches: 0, detaches: 0, snaps: 0, failAttach: !!opts.failAttach, failDetach: !!opts.failDetach, returnNull: !!opts.returnNull };
  let target = null, orig = null, phase = 'phase1';
  const palettes = {
    phase1: ['#16202e', '#0d1420', '#dfe8ff', 1.3],
    phase2: ['#2a1d1c', '#1a1010', '#ffd9b0', 1.222],
    enrage: ['#3a1212', '#240a0a', '#ff8a6a', 1.495],
  };
  function apply(name) {
    const p = palettes[name];
    if (target.fog) target.fog.color.set(p[0]);
    if (target.sky) target.sky.set(p[1]);
    if (target.keyLight) { target.keyLight.color.set(p[2]); target.keyLight.intensity = p[3]; }
  }
  function save() {
    orig = {
      fog: target.fog ? target.fog.color.clone() : null, density: target.fog ? target.fog.density : null,
      sky: target.sky ? target.sky.clone() : null,
      key: target.keyLight ? target.keyLight.color.clone() : null, intensity: target.keyLight ? target.keyLight.intensity : null,
    };
  }
  function restore() {
    if (target.fog && orig.fog) { target.fog.color.copy(orig.fog); target.fog.density = orig.density; }
    if (target.sky && orig.sky) target.sky.copy(orig.sky);
    if (target.keyLight && orig.key) { target.keyLight.color.copy(orig.key); target.keyLight.intensity = orig.intensity; }
  }
  return {
    log,
    attach(t) {
      log.attaches += 1;
      target = t.isObject3D === true
        ? { fog: t.fog || null, sky: (t.background && t.background.isColor === true) ? t.background : null, keyLight: null, empty: !(t.fog || t.background) }
        : { fog: t.fog || null, sky: t.sky || null, keyLight: t.keyLight || t.light || null, empty: !(t.fog || t.sky || t.keyLight || t.light) };
      if (target.empty) throw new Error('mock attach: no atmosphere targets');
      save();
      if (log.failAttach) {
        if (opts.partialBeforeFail) apply('phase1');
        throw new Error('mock attach failure');
      }
      if (log.returnNull) return null;
      apply('phase1');
      return { fog: true, sky: true, keyLight: true };
    },
    detach() {
      log.detaches += 1;
      if (log.failDetach) return false;
      if (target && orig) { restore(); target = null; orig = null; }
      return true;
    },
    snap(name) { phase = name; log.snaps += 1; if (target) apply(name); return true; },
    setPhase(name) { phase = name; if (target) apply(name); return true; },
    getPhase() { return phase; },
  };
}

/* ── 3-1. 대상 해석 · core atmosphereTargets 일치 · fail-closed ── */
{
  const fog = new THREE.FogExp2(0x334455, 0.015), sky = new THREE.Color(0x123456), light = new THREE.DirectionalLight(0xffeedd, 1.2);
  const scene = new THREE.Scene(); scene.fog = fog; scene.background = sky;
  const rScene = resolveAtmosphereTargets(scene);
  check('Scene 해석: fog/background(sky)/keyLight null', rScene.scene === scene && rScene.fog === fog && rScene.sky === sky && rScene.keyLight === null && rScene.targets.length === 3);
  check('Scene 목표 집합 = #506 atmosphereTargets({fog, sky})', (() => {
    const core = atmosphereTargets({ fog, sky });
    return core.length === rScene.targets.length && core.every((t) => rScene.targets.includes(t));
  })());
  const rFull = resolveAtmosphereTargets({ scene, fog, sky, keyLight: light });
  const coreFull = atmosphereTargets({ fog, sky, keyLight: light });
  check('{scene,fog,sky,keyLight} 해석: 목표 5개 = fog·fog.color·sky·keyLight·keyLight.color', rFull.targets.length === 5 && rFull.targets.includes(fog) && rFull.targets.includes(fog.color) && rFull.targets.includes(sky)
    && rFull.targets.includes(light) && rFull.targets.includes(light.color));
  check('#506 atmosphereTargets 와 동일 집합·순서', coreFull.length === rFull.targets.length && coreFull.every((t, i) => t === rFull.targets[i]));
  const rLightAlias = resolveAtmosphereTargets({ fog, sky, light });
  check('light 별칭 허용 · 없으면 scene 에서 해석', rLightAlias.keyLight === light);
  const scene2 = new THREE.Scene(); scene2.fog = fog; scene2.background = sky;
  const rFromScene = resolveAtmosphereTargets({ scene: scene2, keyLight: light });
  check('scene 만 주고 fog/sky 생략 → scene 에서 해석', rFromScene.fog === fog && rFromScene.sky === sky && rFromScene.keyLight === light);
  throwsType(() => resolveAtmosphereTargets(null), TypeError, '해석 null → TypeError');
  throwsType(() => resolveAtmosphereTargets({ fog: {} }), TypeError, 'fog.color 없음 → TypeError');
  throwsType(() => resolveAtmosphereTargets({ sky: { isColor: false } }), TypeError, 'sky 비 Color → TypeError');
  throwsType(() => resolveAtmosphereTargets({ keyLight: { color: null } }), TypeError, 'keyLight.color 없음 → TypeError');
  throwsType(() => createAstraSceneStateAdapter(null), TypeError, 'scene adapter: registry null → TypeError');
  throwsType(() => createAstraSceneStateAdapter({ claim() {} }), TypeError, 'scene adapter: 불완전 registry → TypeError');
  throwsType(() => createAstraSceneStateAdapter(createSceneStateOwnership(), { bogus: 1 }), TypeError, 'scene adapter: 알 수 없는 옵션 → TypeError');
  const emptyScene = new THREE.Scene();
  const reg = createSceneStateOwnership();
  const ad = createAstraSceneStateAdapter(reg);
  check('목표 없는 장면 claimAtmosphere → no-targets (클레임 없음)', ad.claimAtmosphere('x', emptyScene).reason === 'no-targets' && reg.inspect().active === 0);
  ad.dispose();
}

/* ── 3-2. 독점 클레임 · 충돌 차단 · 순서 A/B · 이전 lease 보호 (실제 #506) ── */
for (const order of [['A', 'B'], ['B', 'A']]) {
  const fog = new THREE.FogExp2(0x334455, 0.015), sky = new THREE.Color(0x123456), light = new THREE.DirectionalLight(0xffeedd, 1.2);
  const original = snapshotAtmo(fog, sky, light);
  const reg = createSceneStateOwnership();
  const ad = createAstraSceneStateAdapter(reg, { name: 'scene_' + order.join('') });
  const managers = { A: makePhaseManager(THREE), B: makePhaseManager(THREE) };
  const target = { fog, sky, keyLight: light };
  const firstId = order[0], secondId = order[1];

  check(order.join('') + ': 초기 isAvailable true · whoOwns null', ad.isAvailable(target) === true && ad.whoOwnsAtmosphere(target).fog === null);
  const first = ad.attachAtmosphere(firstId, managers[firstId], target);
  check(order.join('') + ': 첫 클레임 attach 성공', first.ok === true && first.ownerId === firstId && first.targetCount === 5 && first.lease.ok === true && first.lease.hasManager === true);
  check(order.join('') + ': manager.attach 1회 · boss 가 fog 소유', managers[firstId].log.attaches === 1 && ad.ownerOf(fog) === firstId && ad.whoOwnsAtmosphere(target).fog === firstId && ad.ownerOf(fog.color) === firstId && ad.ownerOf(sky) === firstId && ad.ownerOf(light) === firstId && ad.ownerOf(light.color) === firstId);
  check(order.join('') + ': isAvailable false', ad.isAvailable(target) === false);
  managers[firstId].snap('enrage');
  const activeSnap = snapshotAtmo(fog, sky, light);
  check(order.join('') + ': 보스 enrage 적용(원본과 다름)', !sameArr(activeSnap, original));

  // 두 번째 관리자 충돌 → 매니저 attach 호출 0 · 상태 불변
  const second = ad.attachAtmosphere(secondId, managers[secondId], target);
  check(order.join('') + ': 두 번째 관리자 → busy · conflictOwnerId 첫 소유자', second.ok === false && second.reason === 'busy' && second.conflictOwnerId === firstId && second.attached === false);
  check(order.join('') + ': 충돌 시 두 번째 매니저 attach 미호출 · 장면 불변', managers[secondId].log.attaches === 0 && sameArr(snapshotAtmo(fog, sky, light), activeSnap));
  check(order.join('') + ': stats blocked 1 · conflicts 기록', ad.stats().blocked === 1 && ad.stats().conflicts.length === 1 && ad.stats().conflicts[0].conflictingOwnerId === firstId);

  // 첫 소유자 반납 → 원본 정확 복원
  const rel1 = first.lease.release();
  check(order.join('') + ': 첫 lease release → ok · detach 1회', rel1.ok === true && rel1.alreadyReleased === false && managers[firstId].log.detaches === 1);
  check(order.join('') + ': 원본 정확 복원', sameArr(snapshotAtmo(fog, sky, light), original) && ad.ownerOf(fog) === null && ad.ownerOf(fog.color) === null && ad.ownerOf(sky) === null && ad.ownerOf(light) === null && ad.ownerOf(light.color) === null);
  check(order.join('') + ': release 후 lease.released true · isAvailable true', first.lease.released === true && ad.isAvailable(target) === true);

  // 반납 후 두 번째 클레임 인계 성공
  const handoff = ad.attachAtmosphere(secondId, managers[secondId], target);
  check(order.join('') + ': 인계 성공 · 두 번째 소유', handoff.ok === true && ad.ownerOf(fog) === secondId && managers[secondId].log.attaches === 1);
  managers[secondId].snap('phase2');
  const active2 = snapshotAtmo(fog, sky, light);
  check(order.join('') + ': 두 번째 phase2 적용', !sameArr(active2, original));

  // 이전 lease 재사용 차단 — 새 소유 상태를 덮어쓰지 않는다
  const stale = first.lease.release();
  check(order.join('') + ': 이전 lease 재반납 → alreadyReleased · 장면 불변', stale.ok === true && stale.alreadyReleased === true && sameArr(snapshotAtmo(fog, sky, light), active2) && ad.ownerOf(fog) === secondId);

  const rel2 = handoff.lease.release();
  check(order.join('') + ': 두 번째 lease 반납 → 원본 복원', rel2.ok === true && sameArr(snapshotAtmo(fog, sky, light), original) && reg.inspect().active === 0);

  const rep = ad.dispose();
  check(order.join('') + ': dispose(활성 0) complete · releases 2 · 멱등', rep.disposed === true && rep.complete === true && rep.released === 0 && rep.releases === 2 && rep.failed === 0 && ad.dispose() === rep);
  check(order.join('') + ': dispose 후 클레임 차단', ad.attachAtmosphere('C', makePhaseManager(THREE), target).reason === 'disposed' && ad.claimAtmosphere('C', target).reason === 'disposed');
}

/* ── 3-3. attach 실패 원복 · 격리 · release 원복 실패 재시도 ── */
{
  const mkTarget = () => {
    const fog = new THREE.FogExp2(0x223344, 0.02), sky = new THREE.Color(0x101822), light = new THREE.DirectionalLight(0xffeecc, 1.1);
    return { fog, sky, keyLight: light, original: snapshotAtmo(fog, sky, light) };
  };
  // (a) attach 부분 변경 후 throw + detach 원복 true → 클레임 반납
  {
    const { fog, sky, keyLight, original } = mkTarget();
    const reg = createSceneStateOwnership();
    const ad = createAstraSceneStateAdapter(reg);
    const mgr = makePhaseManager(THREE, { failAttach: true, partialBeforeFail: true });
    const res = ad.attachAtmosphere('bossA', mgr, { fog, sky, keyLight });
    check('attach 실패(부분 변경) → fail · restored true · 격리 아님', res.ok === false && res.reason === 'attach-failed' && res.restored === true && res.quarantined === false && res.lease === null);
    check('attach 실패 원복: 원본 복원 · 클레임 반납 · 매니저 detach 1회', sameArr(snapshotAtmo(fog, sky, keyLight), original) && ad.ownerOf(fog) === null && reg.inspect().active === 0 && mgr.log.detaches === 1);
    check('stats: granted 1(클레임은 성공) · attachFailures 1 · activeLeases 0', ad.stats().granted === 1 && ad.stats().attachFailures === 1 && ad.activeLeases === 0);
    // 실패 후 다른 관리자는 정상 인계
    const okMgr = makePhaseManager(THREE);
    const ok2 = ad.attachAtmosphere('bossB', okMgr, { fog, sky, keyLight });
    check('실패 뒤 다른 관리자 정상 attach', ok2.ok === true && ad.ownerOf(fog) === 'bossB' && ok2.lease.release().ok === true && sameArr(snapshotAtmo(fog, sky, keyLight), original));
    ad.dispose();
  }
  // (b) attach 실패 + detach 실패 → 클레임 격리 유지 · 복구 후 lease.release 로 반납
  {
    const { fog, sky, keyLight, original } = mkTarget();
    const reg = createSceneStateOwnership();
    const ad = createAstraSceneStateAdapter(reg);
    const mgr = makePhaseManager(THREE, { failAttach: true, partialBeforeFail: true, failDetach: true });
    const res = ad.attachAtmosphere('bossQ', mgr, { fog, sky, keyLight });
    check('attach 실패+원복 실패 → quarantined true · lease 제공 · 클레임 유지', res.ok === false && res.reason === 'attach-failed' && res.restored === false && res.quarantined === true && res.lease && ad.ownerOf(fog) === 'bossQ' && reg.inspect().active === 1);
    check('stats quarantined 1 · activeLeases 1', ad.stats().quarantined === 1 && ad.activeLeases === 1);
    check('격리 중 다른 관리자 차단(busy)', ad.attachAtmosphere('bossB', makePhaseManager(THREE), { fog, sky, keyLight }).reason === 'busy');
    mgr.log.failDetach = false;
    const rr = res.lease.release();
    check('원복 복구 후 lease.release → ok · 원본 복원 · 클레임 해제', rr.ok === true && sameArr(snapshotAtmo(fog, sky, keyLight), original) && ad.ownerOf(fog) === null && reg.inspect().active === 0);
    ad.dispose();
  }
  // (c) attach 가 null 반환 → 실패 처리
  {
    const { fog, sky, keyLight } = mkTarget();
    const reg = createSceneStateOwnership();
    const ad = createAstraSceneStateAdapter(reg);
    const mgr = makePhaseManager(THREE, { returnNull: true });
    const res = ad.attachAtmosphere('bossN', mgr, { fog, sky, keyLight });
    check('attach null 반환 → 실패·원복·클레임 반납', res.ok === false && res.reason === 'attach-failed' && res.restored === true && ad.ownerOf(fog) === null && reg.inspect().active === 0);
    ad.dispose();
  }
  // (d) release 시 원복 확인 실패 → restore-failed 격리 → 재시도 성공
  {
    const { fog, sky, keyLight, original } = mkTarget();
    const reg = createSceneStateOwnership();
    const ad = createAstraSceneStateAdapter(reg);
    const mgr = makePhaseManager(THREE);
    const res = ad.attachAtmosphere('bossR', mgr, { fog, sky, keyLight });
    check('attach ok', res.ok === true);
    mgr.snap('phase2');
    mgr.log.failDetach = true;
    const bad = res.lease.release();
    check('detach false → restore-failed 격리 · 클레임 유지 · 소유자 그대로', bad.ok === false && bad.reason === 'restore-failed' && bad.quarantined === true && res.lease.quarantined === true && ad.ownerOf(fog) === 'bossR' && res.lease.released === false);
    check('stats restoreFailed 1 · 격리 중 타 관리자 busy', ad.stats().restoreFailed === 1 && ad.attachAtmosphere('bossX', makePhaseManager(THREE), { fog, sky, keyLight }).reason === 'busy');
    mgr.log.failDetach = false;
    const retry = res.lease.release();
    check('원복 복구 후 재시도 release → ok · 원본 복원 · 격리 해제', retry.ok === true && sameArr(snapshotAtmo(fog, sky, keyLight), original) && ad.ownerOf(fog) === null && res.lease.released === true && res.lease.quarantined === false && reg.inspect().active === 0);
    ad.dispose();
  }
  // (e) claimAtmosphere 원시 lease — restore 콜백 필수 · false 시 격리
  {
    const { fog, sky, keyLight, original } = mkTarget();
    const reg = createSceneStateOwnership();
    const ad = createAstraSceneStateAdapter(reg);
    const claim = ad.claimAtmosphere('rawOwner', { fog, sky, keyLight });
    check('claimAtmosphere ok · 소유 5목표', claim.ok === true && claim.targetCount === 5 && ad.ownerOf(fog) === 'rawOwner');
    throwsType(() => claim.lease.release(), TypeError, '매니저 없는 lease 는 restore 콜백 없이 release → TypeError');
    const badFn = claim.lease.release(() => false);
    check('restore 콜백 false → restore-failed 격리', badFn.ok === false && badFn.reason === 'restore-failed' && ad.ownerOf(fog) === 'rawOwner');
    const good = claim.lease.release(() => true); // 대상은 콜백이 원복했다고 확인
    check('restore 콜백 true → 반납 확인', good.ok === true && ad.ownerOf(fog) === null && reg.inspect().active === 0);
    // claimRaw 일반 목표
    const obj = { id: 'shared-state' };
    const raw = ad.claimRaw('objOwner', [obj, obj]);
    check('claimRaw 중복 목표 1개로 클레임', raw.ok === true && raw.targetCount === 1 && reg.ownerOf(obj) === 'objOwner');
    check('claimRaw 충돌 busy', ad.claimRaw('other', [obj]).reason === 'busy' && ad.claimRaw('other', [obj]).conflictOwnerId === 'objOwner');
    check('claimRaw lease 반납', raw.lease.release(() => true).ok === true && reg.ownerOf(obj) === null);
    check('ownerOf 임의 객체', ad.ownerOf(obj) === null && ad.ownerOfAtmosphere === undefined);
    ad.dispose();
    check('dispose 후 registry closed', reg.inspect().closed === true);
  }
  // (f) dispose 가 활성 lease 를 매니저 detach 로 정리
  {
    const { fog, sky, keyLight, original } = mkTarget();
    const reg = createSceneStateOwnership();
    const ad = createAstraSceneStateAdapter(reg);
    const mgr = makePhaseManager(THREE);
    const res = ad.attachAtmosphere('bossD', mgr, { fog, sky, keyLight });
    mgr.snap('enrage');
    const rep = ad.dispose();
    check('dispose 활성 lease 원복 후 close complete', res.ok === true && rep.disposed === true && rep.released === 1 && rep.failed === 0 && rep.complete === true && rep.outstanding === 0 && sameArr(snapshotAtmo(fog, sky, keyLight), original) && mgr.log.detaches === 1);
    check('dispose 멱등', ad.dispose() === rep);
  }
}

/* ════════════════════ 4. ③ AstraFrameBudgetAdapter (#507) ════════════════════ */
function makePrewarm(advance, opts = {}) {
  const jobs = opts.jobs === undefined ? 3 : opts.jobs;
  const costMs = opts.costMs === undefined ? 0.6 : opts.costMs;
  const maxJobsPerFrame = opts.maxJobsPerFrame === undefined ? 1 : opts.maxJobsPerFrame;
  let remaining = jobs, done = 0, frames = 0, errors = 0, disposed = false, paused = false;
  const history = [];
  return {
    options: { budgetMs: opts.budgetMs === undefined ? 2 : opts.budgetMs, maxJobsPerFrame },
    tickFrame() {
      frames += 1;
      let ran = 0;
      if (!disposed && !paused) {
        while (remaining > 0 && ran < maxJobsPerFrame) {
          advance(costMs);
          if (opts.failOn && done + 1 === opts.failOn) { errors += 1; remaining -= 1; ran += 1; continue; }
          remaining -= 1; done += 1; ran += 1;
        }
      }
      const rep = Object.freeze({ frame: frames, ran, done, total: jobs, remaining, complete: remaining === 0 });
      history.push(rep);
      return rep;
    },
    getStats() { return { frames, jobs, done, remaining, errors, disposed }; },
    pending() { return remaining; },
    getHistory() { return Object.freeze(history.slice()); },
    dispose() { disposed = true; return Object.freeze({ disposed: true, errors }); },
    setDisposed() { disposed = true; },
  };
}

/* ── 4-1. 생성자/옵션 fail-closed ── */
{
  let t = 0; const sched = createFrameWorkScheduler({ now: () => t });
  throwsType(() => createAstraFrameBudgetAdapter(null), TypeError, 'frame adapter: scheduler null → TypeError');
  throwsType(() => createAstraFrameBudgetAdapter({ submit() {} }), TypeError, 'frame adapter: 불완전 scheduler → TypeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { bogus: 1 }), TypeError, 'frame adapter: 알 수 없는 옵션 → TypeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { maxSliceMs: 0 }), RangeError, 'frame adapter: maxSliceMs 0 → RangeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { maxSliceMs: 2000 }), RangeError, 'frame adapter: maxSliceMs 2000 범위 초과 → RangeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { maxSliceMs: '2' }), TypeError, 'frame adapter: maxSliceMs 문자열 → TypeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { reserveMs: 1001 }), RangeError, 'frame adapter: reserveMs 초과 → RangeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { defaultPrewarmMs: 3 }), RangeError, 'frame adapter: defaultPrewarmMs > maxSliceMs → RangeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { maxSlices: 0 }), RangeError, 'frame adapter: maxSlices 0 → RangeError');
  throwsType(() => createAstraFrameBudgetAdapter(sched, { name: '' }), TypeError, 'frame adapter: 빈 name → TypeError');
  const fb = createAstraFrameBudgetAdapter(sched, { name: 'fb_v49', idPrefix: 'v49:' });
  check('frame adapter 기본값', fb.kind === 'astra_frame_budget_adapter' && fb.name === 'fb_v49' && fb.idPrefix === 'v49:' && fb.frames === 0 && fb.disposed === false);
  throwsType(() => fb.submitSlice('', () => ({ done: true })), TypeError, 'submitSlice: 빈 id → TypeError');
  throwsType(() => fb.submitSlice('a', null), TypeError, 'submitSlice: run 비함수 → TypeError');
  throwsType(() => fb.submitSlice('a', () => ({ done: true }), { estimateMs: 5 }), RangeError, 'submitSlice: estimateMs > maxSliceMs → RangeError');
  throwsType(() => fb.submitSlice('a', () => ({ done: true }), { estimateMs: 0 }), RangeError, 'submitSlice: estimateMs 0 → RangeError');
  throwsType(() => fb.submitSlice('a', () => ({ done: true }), { priority: 200 }), RangeError, 'submitSlice: priority 범위 밖 → RangeError');
  throwsType(() => fb.submitSlice('a', () => ({ done: true }), { deps: 'b' }), TypeError, 'submitSlice: deps 비배열 → TypeError');
  throwsType(() => fb.submitSlice('a', () => ({ done: true }), { deps: ['a'] }), TypeError, 'submitSlice: 자기 의존 → TypeError');
  throwsType(() => fb.submitSlice('a', () => ({ done: true }), { bogus: 1 }), TypeError, 'submitSlice: 알 수 없는 옵션 → TypeError');
  throwsType(() => fb.submitPrewarm(null), TypeError, 'submitPrewarm: null → TypeError');
  throwsType(() => fb.submitPrewarm({}), TypeError, 'submitPrewarm: 불완전 매니저 → TypeError');
  throwsType(() => fb.runFrame({ budgetMs: 2000 }), RangeError, 'runFrame: budgetMs 범위 초과 → RangeError');
  throwsType(() => fb.runFrame({ bogus: 1 }), TypeError, 'runFrame: 알 수 없는 옵션 → TypeError');
  const miss = fb.submitSlice('miss', () => ({ done: true }), { deps: ['nope'] });
  check('존재하지 않는 의존 → ok false · missing-dependency', miss.ok === false && miss.reason === 'missing-dependency');
  fb.dispose();
  sched.close();
}

/* ── 4-2. 예산 안 순차 실행 · submitSlice/submitStep/submitPrewarm · 의존성 ── */
{
  let t = 0;
  const advance = (ms) => { t += ms; };
  const scheduler = createFrameWorkScheduler({ now: () => t, maxSliceMs: 2, maxSlices: 4, agingFrames: 8 });
  const fb = createAstraFrameBudgetAdapter(scheduler, { maxSliceMs: 2, reserveMs: 0.2, defaultBudgetMs: 2 });

  // 프리워밍 3잡 × 0.6ms (프레임당 1잡) — #476 계약 모의
  const pre = makePrewarm(advance, { jobs: 3, costMs: 0.6, maxJobsPerFrame: 1 });
  const rp = fb.submitPrewarm(pre, { id: 'pre', estimateMs: 0.6, priority: 10 });
  check('submitPrewarm ok · 접두 id v49:pre · kind prewarm', rp.ok === true && rp.id === 'v49:pre' && rp.kind === 'prewarm' && near(rp.estimateMs, 0.6) && rp.priority === 10);
  const rReady = fb.submitStep('ready', () => true, { deps: ['pre'], estimateMs: 0.1 });
  check('submitStep 의존 잡 ok · deps 접두 변환', rReady.ok === true && rReady.id === 'v49:ready' && rReady.deps.length === 1 && rReady.deps[0] === 'v49:pre');
  // 독립 슬라이스 잡 — 3조각 필요
  let sliceCount = 0;
  const rSlice = fb.submitSlice('chunk', () => { advance(0.5); sliceCount += 1; return { done: sliceCount === 3, nextEstimateMs: 0.5 }; }, { estimateMs: 0.5 });
  check('submitSlice ok · kind slice', rSlice.ok === true && rSlice.id === 'v49:chunk' && rSlice.kind === 'slice');

  // Frame 1 — safeBudget 1.8: pre(.6) 1조각 + chunk(.5) 1조각 = 1.1 (한 프레임 1조각/1잡 규칙); ready 는 의존 미완
  const f1 = fb.runFrame({ budgetMs: 2 });
  check('frame1: requested 2 · reserve 0.2 · safeBudget 1.8 · withinSafeBudget true', f1.requestedBudgetMs === 2 && f1.reserveMs === 0.2 && near(f1.safeBudgetMs, 1.8) && f1.withinSafeBudget === true && f1.overrunMs === 0 && f1.clockError === null);
  check('frame1: ran 2 (pre 1회 + chunk 1회) · elapsed 1.1', f1.ran === 2 && near(f1.elapsedMs, 1.1) && pre.getStats().done === 1 && sliceCount === 1);
  const jobsAfter1 = Object.fromEntries(fb.inspect().scheduler.jobs.map((j) => [j.id, j]));
  check('frame1 후: prewarm queued · ready queued · chunk queued', jobsAfter1['v49:pre'].state === 'queued' && jobsAfter1['v49:ready'].state === 'queued' && jobsAfter1['v49:chunk'].state === 'queued');

  // Frame 2 — pre 2번째 조각(.6) + chunk 2번째 조각(.5) = 1.1
  const f2 = fb.runFrame({ budgetMs: 2 });
  check('frame2: ran 2 · pre done 2 · chunk 2/3', f2.ran === 2 && near(f2.elapsedMs, 1.1) && pre.getStats().done === 2 && sliceCount === 2);
  check('frame2: pre/chunk 아직 queued', fb.inspect().scheduler.jobs.find((j) => j.id === 'v49:pre').state === 'queued' && fb.inspect().scheduler.jobs.find((j) => j.id === 'v49:chunk').state === 'queued');

  // Frame 3 — pre 완료(3/3) + chunk 완료(3/3) → ready 는 새로 unblock 되지만 #507 규칙상 다음 프레임
  const f3 = fb.runFrame({ budgetMs: 2 });
  check('frame3: ran 2 · pre complete · chunk 3/3 done', f3.ran === 2 && near(f3.elapsedMs, 1.1) && pre.getStats().done === 3 && sliceCount === 3
    && fb.inspect().scheduler.jobs.find((j) => j.id === 'v49:pre').state === 'done' && fb.inspect().scheduler.jobs.find((j) => j.id === 'v49:chunk').state === 'done');
  check('frame3: 새로 풀린 의존 잡 ready 는 아직 queued (다음 프레임 규칙)', fb.inspect().scheduler.jobs.find((j) => j.id === 'v49:ready').state === 'queued');

  // Frame 4 — ready 실행 완료
  const f4 = fb.runFrame({ budgetMs: 2 });
  check('frame4: ready done · ran 1', f4.ran === 1 && near(f4.elapsedMs, 0) && fb.inspect().scheduler.jobs.find((j) => j.id === 'v49:ready').state === 'done');
  check('프리워밍 오류 0 · 총 4프레임 · overrun 0 · safeBudget 1.8', pre.getStats().errors === 0 && fb.frames === 4 && fb.stats().overrunFrames === 0 && fb.stats().done === 3 && near(fb.stats().lastSafeBudgetMs, 1.8));
  check('프레임 순차 규칙: 각 프레임 1슬라이스/잡 · elapsed <= safeBudget', f1.elapsedMs <= 1.8 + 1e-9 && f2.elapsedMs <= 1.8 + 1e-9 && f3.elapsedMs <= 1.8 + 1e-9 && f4.elapsedMs <= 1.8 + 1e-9 && f1.ran === 2 && f2.ran === 2 && f3.ran === 2 && f4.ran === 1);
  check('pending 0 · stats done 3/3', fb.pending() === 0 && fb.stats().submitted === 3 && fb.stats().done === 3 && fb.stats().failed === 0 && fb.stats().queued === 0);

  // reserve 만으로 예산이 0 이 되면 아무것도 실행하지 않는다
  let guard = 0;
  fb.submitStep('g', () => { guard += 1; return false; }, { estimateMs: 0.2 });
  const zero = fb.runFrame({ budgetMs: 0.2, reserveMs: 0.2 });
  check('예산 전액 예약 → safeBudget 0 · ran 0', zero.safeBudgetMs === 0 && zero.ran === 0 && guard === 0);
  fb.cancel('g');
  check('cancel → cancelled 1 · pending 0', fb.stats().cancelled === 1 && fb.pending() === 0);
  fb.dispose();
  scheduler.close();
}

/* ── 4-3. 의존성 실패 전파 · 프리워밍 오류 · dispose 프리워머 ── */
{
  let t = 0; const advance = (ms) => { t += ms; };
  const scheduler = createFrameWorkScheduler({ now: () => t, maxSliceMs: 2, maxSlices: 4 });
  const fb = createAstraFrameBudgetAdapter(scheduler, { maxSliceMs: 2 });
  const pre = makePrewarm(advance, { jobs: 3, costMs: 0.6, failOn: 2 });
  fb.submitPrewarm(pre, { id: 'pre', estimateMs: 0.6 });
  let readyRan = 0, indRan = 0;
  fb.submitStep('after', () => { readyRan += 1; return true; }, { deps: ['pre'], estimateMs: 0.1 });
  fb.submitStep('ind', () => { indRan += 1; return indRan === 2; }, { estimateMs: 0.1 });
  const f1 = fb.runFrame({ budgetMs: 2 });
  check('오류 테스트 frame1: pre 1잡 성공 · after 대기 · ind 1회', f1.ran === 2 && pre.getStats().done === 1 && pre.getStats().errors === 0 && readyRan === 0 && indRan === 1);
  const f2 = fb.runFrame({ budgetMs: 2 });
  const st = Object.fromEntries(fb.inspect().scheduler.jobs.map((j) => [j.id, j]));
  check('frame2: 프리워밍 compile 오류(errors 증가) → 잡 failed', true === (st['v49:pre'].state === 'failed') && st['v49:pre'].error !== null && pre.getStats().errors === 1);
  check('실패 전파: 의존 잡 after blocked · 독립 잡 ind 계속 완료', st['v49:after'].state === 'blocked' && readyRan === 0 && st['v49:ind'].state === 'done' && indRan === 2);
  check('stats: failed 1 · blocked 1 · done 1', fb.stats().failed === 1 && fb.stats().blocked === 1 && fb.stats().done === 1);
  fb.dispose();

  // dispose 된 프리워머 → 잡 실패
  let t2 = 0; const advance2 = (ms) => { t2 += ms; };
  const s2 = createFrameWorkScheduler({ now: () => t2, maxSliceMs: 2 });
  const fb2 = createAstraFrameBudgetAdapter(s2, { maxSliceMs: 2 });
  const preD = makePrewarm(advance2, { jobs: 2, costMs: 0.4 });
  preD.setDisposed();
  fb2.submitPrewarm(preD, { id: 'preD', estimateMs: 0.4 });
  fb2.runFrame({ budgetMs: 1 });
  const j = fb2.inspect().scheduler.jobs.find((x) => x.id === 'v49:preD');
  check('dispose 된 프리워머 잡 → failed · error 기록', j.state === 'failed' && typeof j.error === 'string' && j.error.includes('prewarm'));
  fb2.dispose(); s2.close();
}

/* ── 4-4. 예산 초과 보고 · maxSlices · forget · dispose ── */
{
  let t = 0; const advance = (ms) => { t += ms; };
  const scheduler = createFrameWorkScheduler({ now: () => t, maxSliceMs: 2, maxSlices: 4 });
  const fb = createAstraFrameBudgetAdapter(scheduler, { maxSliceMs: 2, defaultBudgetMs: 2 });
  // 예상(0.5)을 크게 초과하는 실제 비용(2.0) — 동기 콜백은 선점 불가, overrun 보고
  fb.submitSlice('liar', () => { advance(2.0); return { done: true }; }, { estimateMs: 0.5 });
  const fOver = fb.runFrame({ budgetMs: 1.5 });
  check('예산 초과 실제 실행 → overrunMs 0.5 · withinSafeBudget false', near(fOver.elapsedMs, 2.0) && near(fOver.overrunMs, 0.5) && fOver.withinSafeBudget === false);
  check('stats overrunFrames 1 · totalOverrunMs 0.5', fb.stats().overrunFrames === 1 && near(fb.stats().totalOverrunMs, 0.5));
  fb.dispose();

  // maxSlices 제한: 한 프레임 최대 1조각
  let t2 = 0;
  const s2 = createFrameWorkScheduler({ now: () => t2, maxSliceMs: 2, maxSlices: 4 });
  const fb2 = createAstraFrameBudgetAdapter(s2, { maxSliceMs: 2, maxSlices: 1, defaultBudgetMs: 2 });
  let a = 0, b = 0;
  fb2.submitSlice('a', () => { t2 += 0.2; a += 1; return { done: a === 3, nextEstimateMs: 0.2 }; }, { estimateMs: 0.2 });
  fb2.submitSlice('b', () => { t2 += 0.2; b += 1; return { done: b === 2, nextEstimateMs: 0.2 }; }, { estimateMs: 0.2 });
  const fm = fb2.runFrame({ budgetMs: 2 });
  check('maxSlices 1 → 프레임당 1조각만 실행', fm.ran === 1 && a + b === 1 && near(fm.elapsedMs, 0.2));
  fb2.runFrame({ budgetMs: 2 }); fb2.runFrame({ budgetMs: 2 }); fb2.runFrame({ budgetMs: 2 }); fb2.runFrame({ budgetMs: 2 });
  check('총 5조각 → 5프레임에 a 3 + b 2 완료', fb2.frames === 5 && a === 3 && b === 2 && fb2.pending() === 0);

  // forget — terminal 잎 제거
  check('forget 완료 잡 → true · tracked 에서 제거', fb2.forget('a') === true && fb2.inspect().jobs.every((j) => j.id !== 'v49:a'));
  check('forget 미지 잡 → false', fb2.forget('nope') === false);

  // dispose — 진행 중 잡 취소 · 멱등 · 이후 차단
  let c = 0;
  fb2.submitStep('still', () => { c += 1; return false; }, { estimateMs: 0.2 });
  fb2.runFrame({ budgetMs: 2 });
  check('still 1회 실행 후 queued', c === 1 && fb2.pending() === 1);
  const rep = fb2.dispose();
  check('dispose: 진행 중 잡 취소 · 보고', rep.disposed === true && rep.kind === 'astra_frame_budget_adapter' && rep.cancelled === 1 && rep.errors === 0 && fb2.disposed === true);
  check('dispose 후 pending 0 · runFrame disposed · submit 차단 · cancel/forget DISPOSED_RESULT', fb2.pending() === 0 && fb2.runFrame({ budgetMs: 2 }).disposed === true && fb2.runFrame({ budgetMs: 2 }).reason === 'disposed' && fb2.runFrame({ budgetMs: 2 }).ok === false && fb2.submitStep('z', () => true).reason === 'disposed' && fb2.cancel('still') === DISPOSED_RESULT && fb2.forget('a') === DISPOSED_RESULT);
  check('dispose 멱등(같은 보고 참조)', fb2.dispose() === rep);
  s2.close();
  check('스케줄러 close 후 closed 표시', fb2.inspect().scheduler.closed === true);
}

/* ════════════════════ 5. 통합 — 세 어댑터 동시 구동 ════════════════════ */
{
  let t = 0; const advance = (ms) => { t += ms; };
  const registry = createShaderPatchRegistry(THREE);
  const ownership = createSceneStateOwnership();
  const scheduler = createFrameWorkScheduler({ now: () => t, maxSliceMs: 2, maxSlices: 4 });
  const shaderAd = createAstraShaderAdapter(THREE, registry);
  const sceneAd = createAstraSceneStateAdapter(ownership);
  const frameAd = createAstraFrameBudgetAdapter(scheduler, { maxSliceMs: 2, reserveMs: 0.1, defaultBudgetMs: 2 });

  const fog = new THREE.FogExp2(0x334455, 0.015), sky = new THREE.Color(0x123456), light = new THREE.DirectionalLight(0xffeedd, 1.2);
  const original = snapshotAtmo(fog, sky, light);
  const scene = new THREE.Scene(); scene.fog = fog; scene.background = sky;
  const meshMat = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), meshMat); scene.add(mesh);
  const meshHook = meshMat.onBeforeCompile;

  const leaseFx = shaderAd.attach(mesh, GLINT_SPEC);
  shaderAd.attach(mesh, CAUSTICS_SPEC); shaderAd.attach(mesh, SLOPE_SPEC);
  check('통합: 셰이더 패치 3종 부착', leaseFx.ok === true && registry.stats().patches === 3);
  const sh = compileWithStandard(meshMat);
  check('통합: 주입·uniform 연결', sh.vertexShader.includes('v49SnowWorld') && sh.vertexShader.includes('v49CaustWorld') && sh.vertexShader.includes('v49GlintWorld') && sh.uniforms.uGlintTime === glintFx.uniforms.uGlintTime);
  const sk = shaderAd.seek(1.25);
  check('통합: seek(1.25) → 셰이더 uniform 3종 동기화', sk.ok === true && sh.uniforms.uSnowTime.value === 1.25 && sh.uniforms.uCaustTime.value === 1.25 && sh.uniforms.uGlintTime.value === 1.25);

  const boss = makePhaseManager(THREE);
  const atmoTarget = { scene, fog, sky, keyLight: light };
  const atmo = sceneAd.attachAtmosphere('boss_integ', boss, atmoTarget);
  check('통합: 안개·하늘·키라이트 독점 클레임(fog+color+sky+light+color 5목표)', atmo.ok === true && atmo.targetCount === 5 && sceneAd.ownerOf(fog) === 'boss_integ' && sceneAd.ownerOf(sky) === 'boss_integ' && sceneAd.ownerOf(light) === 'boss_integ');
  const boss2 = sceneAd.attachAtmosphere('boss_second', makePhaseManager(THREE), atmoTarget);
  check('통합: 두 번째 보스 분위기 관리자 차단', boss2.ok === false && boss2.reason === 'busy' && boss2.conflictOwnerId === 'boss_integ');
  boss.snap('phase2');

  const pre = makePrewarm(advance, { jobs: 2, costMs: 0.5, maxJobsPerFrame: 1 });
  frameAd.submitPrewarm(pre, { id: 'pre', estimateMs: 0.5 });
  let bg = 0;
  frameAd.submitStep('bg', () => { advance(0.3); bg += 1; return bg === 2; }, { estimateMs: 0.3, deps: ['pre'] });
  const fr1 = frameAd.runFrame({ budgetMs: 2 });
  const fr2 = frameAd.runFrame({ budgetMs: 2 });
  const fr3 = frameAd.runFrame({ budgetMs: 2 });
  const fr4 = frameAd.runFrame({ budgetMs: 2 });
  check('통합: 프레임 예산 내 프리워밍+백그라운드 완료(4프레임)', fr1.withinSafeBudget && fr2.withinSafeBudget && fr3.withinSafeBudget && fr4.withinSafeBudget && pre.getStats().done === 2 && pre.getStats().errors === 0 && bg === 2 && frameAd.pending() === 0);

  // 정리 — 원복 확인
  check('통합 정리: 보스 lease 반납 → 원본 복원', atmo.lease.release().ok === true && sameArr(snapshotAtmo(fog, sky, light), original) && sceneAd.ownerOf(fog) === null);
  const repFx = shaderAd.dispose();
  check('통합 정리: 셰이더 어댑터 dispose → 훅 원복·레지스트리 0', repFx.remainingPatches === 0 && repFx.remainingMaterials === 0 && meshMat.onBeforeCompile === meshHook && !Object.hasOwn(meshMat, 'onBeforeCompile'));
  const repSc = sceneAd.dispose();
  check('통합 정리: 씬 어댑터 dispose complete', repSc.complete === true && repSc.outstanding === 0);
  const repFr = frameAd.dispose();
  check('통합 정리: 프레임 어댑터 dispose', repFr.disposed === true && repFr.errors === 0);
  const closed = scheduler.close();
  check('통합 정리: 스케줄러 close · 전 잡 terminal · ownership closed', closed.closed === true && closed.jobs.every((j) => ['done', 'failed', 'cancelled', 'blocked'].includes(j.state)) && ownership.inspect().closed === true);
}

/* ════════════════════ 9. 공유 레지스트리 dispose 소유권 (DOT #7936529041) ════════════════════ */
{
  // (a) 같은 공유 레지스트리·같은 재질에 «다른 소유자(foreign)» 패치가 있어도 어댑터 dispose 는 자기 패치만 반납한다.
  const registry = createShaderPatchRegistry(THREE);
  const adapter = createAstraShaderAdapter(THREE, registry, { name: 'own_a' });
  const mat = new THREE.MeshStandardMaterial();
  const origHook = mat.onBeforeCompile;
  let foreignApplies = 0;
  const foreign = registry.register(mat, { id: 'foreign_owner_patch', programKey: 'foreign-pk', priority: 900, apply() { foreignApplies += 1; } });
  check('소유권 ①: 외부 패치 등록됨 · 레지스트리 1패치', registry.stats().patches === 1 && registry.inspect(mat).ids.join() === 'foreign_owner_patch');
  const lease = adapter.attach(mat, GLINT_SPEC);
  check('소유권 ②: 어댑터 패치 추가(총 2패치) · 같은 재질 공유', lease.ok === true && registry.stats().patches === 2 && registry.inspect(mat).ids.includes('foreign_owner_patch') && registry.inspect(mat).ids.includes('v49_gem_glint_v1'));
  const rep = adapter.dispose();
  check('소유권 ③: 어댑터 dispose → 자기 패치 1건만 반납 · 외부 패치 존장(재질 훅 유지)', rep.released === 1 && rep.remainingPatches === 1 && rep.remainingMaterials === 1 && registry.stats().patches === 1 && registry.stats().materials === 1 && registry.inspect(mat).ids.join() === 'foreign_owner_patch' && registry.inspect(mat).owned === true && Object.hasOwn(mat, 'onBeforeCompile') && mat.onBeforeCompile !== origHook);
  const sh = compileWithStandard(mat);
  check('소유권 ④: 외부 패치의 apply 여전히 실행 · 어댑터 이펙트는 미주입', foreignApplies === 1 && !sh.fragmentShader.includes('v49Glint') && sh.uniforms.uGlintTime === undefined);
  check('소유권 ⑤: 외부 소유자 release → 훅 원본 복원', foreign.release() === true && registry.stats().patches === 0 && registry.stats().materials === 0 && mat.onBeforeCompile === origHook && !Object.hasOwn(mat, 'onBeforeCompile'));

  // (b) 두 어댑터가 같은 레지스트리·같은 재질을 공유해도 각자 dispose 는 자기 패치만 반납한다.
  const reg2 = createShaderPatchRegistry(THREE);
  const a1 = createAstraShaderAdapter(THREE, reg2, { name: 'iso_1' });
  const a2 = createAstraShaderAdapter(THREE, reg2, { name: 'iso_2' });
  const m2 = new THREE.MeshStandardMaterial();
  a1.attach(m2, SLOPE_SPEC);
  a2.attach(m2, GLINT_SPEC);
  check('소유권 ⑥: 두 어댑터가 한 재질에 2패치', reg2.stats().patches === 2 && reg2.inspect(m2).ids.join() === 'v49_slope_overlay_v1,v49_gem_glint_v1');
  const r1 = a1.dispose();
  check('소유권 ⑦: a1 dispose → 자기 패치만 반납 · a2 패치 젂존(총 1패치)', r1.released === 1 && r1.remainingPatches === 1 && reg2.stats().patches === 1 && reg2.inspect(m2).ids.join() === 'v49_gem_glint_v1' && a2.stats().attachedPatches === 1 && a2.disposed === false);
  const sh2 = compileWithStandard(m2);
  check('소유권 ⑧: 남은 a2 이펙트는 정상 주입 · a1 이펙트 없음', sh2.fragmentShader.includes('v49Glint') && !sh2.fragmentShader.includes('v49SnowCover'));
  const r2 = a2.dispose();
  check('소유권 ⑨: a2 dispose → 훅 원본 복원 · 레지스트리 0', r2.released === 1 && r2.remainingPatches === 0 && reg2.stats().patches === 0 && reg2.stats().materials === 0 && m2.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && !Object.hasOwn(m2, 'onBeforeCompile'));
}

/* ════════════════════ 결과 ════════════════════ */
console.log('\n=== v4.9.18 (20탄) 아스트라 코어 실전 어댑터 계약 테스트: ' + pass + ' PASS · ' + fail + ' FAIL ===');
if (fail) process.exit(1);
