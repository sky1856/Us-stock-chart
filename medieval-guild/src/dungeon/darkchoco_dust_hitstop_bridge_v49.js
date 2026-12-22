// darkchoco_dust_hitstop_bridge_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.12 (차기 14탄)
//   「성소 빛줄기 + 부유 먼지 입자 · 히트스탑+방향성 넉백+림 플래시 · 다크뮤즈 블록 브리지」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~13탄/모바일 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(텍스처 메모리 추가 0MB) · Math.random 없음 · DOM 없음 · 결정론.
//  · ① 은 ShaderMaterial 팩토리 2종(빛줄기 빌보드 쿼드 · 먼지 입자 Points) — 매니저가 쓰지 않는 한 드로우콜 0 · 라이트 0 · RenderTarget 0
//  · ② 은 순수 상태 머신(히트스탑 · 스프링-댐퍼 넉백) + MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치 1드로우콜 림 플래시
//  · ③ 은 의존성 0 의 순수 어댑터 — 다크초코 3D 와 다크뮤즈 블록 공장을 한 결정론적 프레임 루프에 꽂고 빼는 경량 브리지
//
//  ■ ① DungeonDustMotesLightV49 — createDustMotesLight(THREE, opts) — 성소 창문·던전 횃불·천장 틈 빛줄기 + 부유 먼지
//    · 지훈님이 싫어하신 «뭉툭한 안개등 글로우» 금지 — 동심원 가우시안/원형 글로우 없이
//      좌우(uv.x) smoothstep 엣지 페이드 + 상단(topFade)/하단(bottomFade) 세로 페이드만으로 빛줄기(光柱)를 만든다.
//    · 위에서 아래로 흐르는 절차 FBM(fbm 3옥타브) 세로 «먼지 결»(streak) + 느린 흐름(flowSpeed) · 가산 합성(AdditiveBlending).
//    · 부유 먼지 입자(Dust Motes): THREE.Points 용 ShaderMaterial — 정점 속성 aSeed(vec2) + position(빛줄기 안 기준 위치).
//      수명(cyc = fract(t*0.045*moteSpeed + seed.x))마다 아주 느리게 상승/좌우 표류(드리프트) + 미세 난류,
//      수명 게이트(0→1→0 소프트 페이드), 반짝임(moteTwinkle), `gl_PointCoord` 코어^2 핀포인트(후광 없음) + 바깥 discard.
//      점 크기는 원근 감쇠(5.0/max(1,-mv.z)) · 1~24px 클램프.
//    · 두 머티리얼은 매니저의 같은 시간 uniform 객체를 공유한다(uDustTime).
//    · 배치 헬퍼(THREE 객체 생성 없이 순수 데이터): makeShaftPlacement({ x,y,z,width,height,yaw,pitch,roll }) ·
//      buildMoteField({ top, bottom, width, count, seed }) → { positions, seeds } (결정론 분포 · typed array).
//    · 프리셋: sanctuary(성소 창문 · 넓고 부드러운 성광 · 기본) · dungeonTorch(던전 횃불 · 좁고 짧은 따뜻한 빛) ·
//      ceilingCrack(천장 틈 · 가늘고 긴 달빛 빛줄기).
//    · 옵션(fail-closed · 22종): preset · shaftWidth · shaftLength · edgeFeather · topFade · bottomFade · shaftOpacity ·
//      streakStrength · streakFreq · streakSpeed · flowSpeed · shaftColor · moteSize · moteSpeed · moteDrift ·
//      moteTurbulence · moteTwinkle · moteTwinkleSpeed · moteOpacity · moteColor · seed · name.
//      불변식: shaftWidth ≤ shaftLength*2 · topFade < bottomFade.
//    · uniform 8: uDustTime · uDustShaftA(opacity, edgeFeather, streakStrength, enabled) ·
//      uDustShaftB(streakFreq, streakSpeed, flowSpeed, seed) · uDustShaftC(topFade, bottomFade, 0, 0) ·
//      uDustShaftColor(linear rgb) · uDustMoteA(size, speed, drift, turbulence) ·
//      uDustMoteB(twinkle, twinkleSpeed, opacity, enabled) · uDustMoteColor(linear rgb).
//    · 런타임: createShaftMaterial · createMoteMaterial · makeShaftPlacement · buildMoteField · setPreset · setShaftWidth ·
//      setShaftLength · setEdgeFeather · setTopFade · setBottomFade · setShaftOpacity · setStreakStrength · setStreakFreq ·
//      setStreakSpeed · setFlowSpeed · setShaftColor · setMoteSize · setMoteSpeed · setMoteDrift · setMoteTurbulence ·
//      setMoteTwinkle · setMoteTwinkleSpeed · setMoteOpacity · setMoteColor · setSeed · setEnabled · update(dt≤0.25) ·
//      seek(t) · getState · getStats · stats · dispose(멱등).
//    · 순수 함수(CPU 미러): normalizeDustOptions · dustHashCPU · dustNoiseCPU · dustFbmCPU · dustShaftAlphaCPU ·
//      dustMoteSeedCPU · dustMoteCPU · normalizeShaftPlacementSpec · normalizeMoteFieldSpec.
//
//  ■ ② CombatHitStopKnockbackV49 — createCombatHitFeel(THREE, opts) — 타격/피격 미세 히트스탑 + 방향성 넉백 + 림 플래시
//    · hit({ dir:[x,z]|{x,z}, power?, heavy?, targetId? }) 한 번으로 세 박자가 동시에 터진다:
//        (a) 히트스탑 — 경미 0.06s ~ 강타 0.12s 범위로 clamp 한 미세 정지(ms). 프레임률 무관(ms 기준 잔여 감쇠),
//            겹치면 더 긴 쪽 채택(연타 재시작 최소화). update(dt) 가 돌려주는 hitStopScale(0..1) 로 표현 dt 를 얼려쓴다.
//        (b) 방향성 넉백 — knockbackNormalizeDir 로 정규화한 dir 쪽으로 displacement(경미 knockbackPower ~ 강타
//            knockbackHeavyPower, knockbackMax 상한) 만큼 밀려났다가 스프링-댐퍼(강성 knockbackStiffness · 감쇄
//            knockbackDamping · 반암시적 오일러 0.02s 서브스텝)로 원위치로 되돌아온다. targetId 별 독립 상태.
//            히트스탑이 표현 dt 를 0 으로 얼리는 동안은 넉백도 멈췄다가, 얼음이 풀리면 그때 튕겨 나간다(ARPG 정석).
//        (c) 1드로우콜 림 플래시 — MeshStandard/PhysicalMaterial onBeforeCompile 인플레이스 패치(재질 복제 0 · 드로우콜 0 ·
//            라이트 0 · 텍스처 0). `#include <common>` 뒤 uniform 2(uRimFlashA · uRimFlashColor) 선언,
//            `#include <emissivemap_fragment>` 뒤 프레넬 림(pow(1-nDotV, flashPower))을 totalEmissiveRadiance 에 가산.
//            uniform y(세기)는 flashSec 동안 (remaining/flashSec)^1.6 로 식는다. 훅 체이닝 · 이전 onBeforeCompile 보존 ·
//            detach/dispose 시 원복. MeshBasic/ShaderMaterial 등은 스킵.
//    · 프리셋: light(경쾌 · 70→100ms) · default(기본 · 70→110ms) · heavy(중타격 · 85→120ms).
//    · 옵션(fail-closed · 13종): preset · hitStopLightMs · hitStopHeavyMs · knockbackPower · knockbackHeavyPower ·
//      knockbackStiffness · knockbackDamping · knockbackMax · flashPower · flashSec · flashIntensity · flashColor · name.
//      불변식: hitStopLightMs ≤ hitStopHeavyMs · knockbackPower ≤ knockbackHeavyPower.
//      hit() 결과 hitStopMs 는 옵션과 무관하게 항상 60~120ms 로 clamp 된다(미세 히트스탑 계약).
//    · uniform 2: uRimFlashA(rimPower, intensity, enabled, 0) · uRimFlashColor(linear rgb, 1).
//      캐시 키 v49_rim_flash_v1 · programKey v49-rim-flash-1.
//    · 런타임: hit · update(dt≤0.25) · knockbackOf · clearKnockback · clearKnockbacks · attach(material|mesh|group|scene) ·
//      detach(target) · setPreset · setHitStopLightMs · setHitStopHeavyMs · setKnockbackPower · setKnockbackHeavyPower ·
//      setKnockbackStiffness · setKnockbackDamping · setKnockbackMax · setFlashPower · setFlashSec · setFlashIntensity ·
//      setFlashColor · setEnabled · reset · seek · getState · getStats · stats · dispose(멱등·원복).
//    · 순수 함수(CPU 미러): normalizeHitFeelOptions · hitStopResolveMsCPU · hitStopRequestCPU · hitStopStepCPU ·
//      knockbackNormalizeDir · knockbackImpulseCPU · knockbackStepCPU · injectRimFragment.
//
//  ■ ③ DarkMuseEngineBridgeV49 — createMuseBlockBridge(opts) — 다크솔트 엔진(다크초코 3D + 다크뮤즈 블록 공장) 통합 어댑터
//    · 블록 규약: { MODULE_ID, MODULE_VERSION, kind:'pure'|'lifecycle', init(ctx), update(dt, state), dispose(), deps? }.
//      validateModuleContract / defineBridgeBlock 로 검증·동결한다(MODULE_ID ^[a-z][a-z0-9_]*$ · prototype 키 금지 ·
//      MODULE_VERSION ^\d+\.\d+\.\d+$ · 다섯 필드 전부 필수 · 선택 deps: 의존 모듈 ID 배열(중복·자기 참조·형식 위반 TypeError)).
//      - deps 는 등록 시점에 반드시 이미 등록돼 있어야 한다(미등록 의존성은 fail-closed Error).
//      - 초기화 순서는 deps 를 위상 정렬(resolveBlockInitOrder)로 고정한다 — 의존 부모가 항상 자식보다 먼저 init/update.
//      - dispose()/unregister 는 초기화 순서의 정확한 역순(자식 먼저 → 부모 나중)으로 dispose() 를 1회씩 호출한다(멱등).
//      - 부모 선해제·중복·누락은 validateInitShutdownOrder 로 fail-closed 검증한다.
//      - kind 'pure'      : 무상태 결정론 블록. 브리지가 매 프레임 동결(freeze)한 입력 스냅샷
//                           { frame, time, dt, seed, input } 을 update(dt, snapshot) 로 넘기고 반환값(plain data)을 결과로 수집.
//                           입력을 건드리면(동결 객체 변조) 예외 → fail-closed 격리.
//      - kind 'lifecycle' : 상태 보유 블록. init(ctx) 로 상태를 만들고(반환값이 상태), 매 프레임 update(dt, state) 로 갱신한다.
//                           unregister/bridge.dispose 시 dispose() 를 정확히 1회 호출(브리지 dispose 는 멱등).
//    · createMuseBlockBridge(opts?) — 옵션(fail-closed): id · maxBlocks(기본 32 · 1~128) · dtClamp(0.25 · 0.01~0.5) ·
//      maxErrors(16 · 1~64) · seed(0) · name. 시간은 외부에서 주는 dt 로만 흘러 결정론적이다(벽시계/Math.random 없음).
//    · 결정론적 프레임 루프: 위상 정렬로 고정된 초기화 순서(order)대로 블록을 실행한다(동순위는 등록 순서).
//      register(def) / registerBlock(def) → 검증·중복(MODULE_ID)·상한(maxBlocks)·미등록 의존성·순환 거부(fail-closed) ·
//      이미 init 된 브리지면 즉시 initBlock.
//      init(ctx?) → 아직 초기화 안 된 블록들의 init(ctx) 를 1회 호출(멱등 · ctx 는 동결 스냅샷).
//      update(dt, state?) → dt 검증(비유한·음수 → fail-closed { ok:false, reason:'invalid-dt' } · 프레임 미증가) ·
//        dt > dtClamp 면 잘라쓰고 dtClamped:true 기록 · 블록별 try/catch 로 오류 시 해당 블록만 격리(quarantined)하고
//        나머지 블록은 계속 실행. 결과: { ok:true, frame, time, dt, dtClamped, results:{ moduleId: snapshot }, ran, errors }.
//      unregister(id) → dispose() 1회 호출 후 제거(자식 의존 블록이 남아 있으면 fail-closed 거부) · setEnabled(id, bool) ·
//      has(id) · list() · getInitOrder() · getShutdownOrder() · getBlock(id) · getErrors() · getState() · getStats() ·
//      dispose() → 초기화 순서의 정확한 역순으로 해제 후 멱등 리포트(initOrder · shutdownOrder · orderValid 포함).
//    · 브리지 자신도 같은 규약을 구현한다: MODULE_ID='dark_muse_engine_bridge_v49' · MODULE_VERSION='49.12.0' ·
//      kind:'lifecycle' · init(ctx) · update(dt, state) · dispose(). 오류 fail-closed · dispose 멱등.
//    · 런타임: register · registerBlock · unregister · init · update · dispose · has · list · getInitOrder · getShutdownOrder ·
//      setEnabled · getBlock · getErrors · getState · getStats · stats.
//    · 순수 함수: validateModuleContract · defineBridgeBlock · resolveBlockInitOrder · validateInitShutdownOrder ·
//      normalizeBridgeOptions · snapshotPlain · deepFreeze.
//
//  · 검증: qa/test_darkchoco_v49_part14.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part14_preview.html + qa/smoke_darkchoco_v49_part14.py (Playwright WebGL2 실렌더)
//  · 렌더 화면: ① 성소 창문 빛줄기+먼지 입자(왼 대조군 vs 오른 V49) ② 히트스탑·넉백·림 플래시(전/후 + 타임라인 차트)
//              ③ 다크뮤즈 블록 브리지 결정론 프레임 루프(두 엔진 블록이 한 루프에서 도는 3D 스테이지) ④ 통합 성소 회랑
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_dust_hitstop_bridge_v49';
export const MODULE_VERSION = '49.12.0';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fract = (x) => x - Math.floor(x);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const FORBIDDEN_KEYS = Object.freeze(['constructor', 'prototype', '__proto__']);

/** a→b 구간 smoothstep(x). a === b 이면 계단. */
function sstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexToLinear(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ];
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 생성자/상수가 필요합니다');
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
function readHexColor(v, name, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) throw new TypeError(label + ': ' + name + ' 는 #RRGGBB 문자열이어야 합니다');
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
const DUST_MATERIAL_PARAM_KEYS = Object.freeze(['side', 'depthWrite', 'depthTest', 'transparent', 'blending', 'toneMapped', 'name']);

/* ════════════════════════════════════════════════════════════════════════
   공용 onBeforeCompile 패치 키트 — 머티리얼 인플레이스 패치 (part13 규격과 동일 계약)
   ════════════════════════════════════════════════════════════════════════ */
function collectTargetMaterials(target, out) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectTargetMaterials(t, out); return; }
  if (target.isMaterial) { out.push(target); return; }
  if (target.isObject3D && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node || !node.material) return;
      if (Array.isArray(node.material)) { for (const m of node.material) out.push(m); } else out.push(node.material);
    });
  }
}
function isSupportedStandardMaterial(mat) {
  return !!mat && !Array.isArray(mat) && (mat.isMeshStandardMaterial === true || mat.isMeshPhysicalMaterial === true) && typeof mat.onBeforeCompile === 'function';
}
/* ── 공유 재질 패치 스택 — glint · hitFeel 등 여러 패치 키트가 같은 재질에 겹쳐 붙어도
   붙인 순서와 무관하게 안전하게 해제(역순 detach 포함)하고, material.dispose() 이벤트에서 자동 해제한다.
   모듈 간 공유는 Symbol.for 키를 재질 객체에 두고, 원본 onBeforeCompile/customProgramCacheKey 는 첫 패치 시 보관한다. */
const PATCH_STACK_KEY = typeof Symbol === 'function' && typeof Symbol.for === 'function'
  ? Symbol.for('v49.material.patchStack')
  : '__v49MaterialPatchStack';
const patchStackFallback = new WeakMap();
function readPatchStack(mat) {
  const own = mat[PATCH_STACK_KEY];
  if (own) return own;
  return patchStackFallback.get(mat) || null;
}
function clearPatchStackKey(mat) {
  try { delete mat[PATCH_STACK_KEY]; } catch (e) { try { mat[PATCH_STACK_KEY] = undefined; } catch (e2) { /* noop */ } }
  patchStackFallback.delete(mat);
}
function restoreMaterialHook(mat, key, value, hadOwn) {
  try {
    if (hadOwn) mat[key] = value;
    else delete mat[key];
  } catch (e) { try { mat[key] = value; } catch (e2) { /* noop */ } }
  if (!hadOwn && mat[key] !== value) { try { mat[key] = value; } catch (e) { /* noop */ } }
}
function createPatchKit(cfg) {
  const records = new Map(); // material → { patchId, entry }
  const isSupported = typeof cfg.isSupported === 'function' ? cfg.isSupported : isSupportedStandardMaterial;
  let patchSeq = 0;
  let compileCount = 0;
  let autoDetached = 0;

  function releaseStack(mat, st) {
    if (st.disposeHandler && typeof mat.removeEventListener === 'function') {
      try { mat.removeEventListener('dispose', st.disposeHandler); } catch (e) { /* noop */ }
    }
    st.disposeHandler = null;
    restoreMaterialHook(mat, 'onBeforeCompile', st.baseOB, st.hadOwnOB);
    restoreMaterialHook(mat, 'customProgramCacheKey', st.baseKey, st.hadOwnKey);
    clearPatchStackKey(mat);
  }
  function installStack(mat) {
    const st = {
      baseOB: mat.onBeforeCompile, baseKey: mat.customProgramCacheKey,
      hadOwnOB: Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile'),
      hadOwnKey: Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey'),
      entries: [], disposeHandler: null, wrapperOB: null, wrapperKey: null,
    };
    st.wrapperOB = function v49PatchStackOnBeforeCompile(shader) {
      if (typeof st.baseOB === 'function') st.baseOB.call(this, shader);
      if (!shader) return;
      for (let i = 0; i < st.entries.length; i += 1) {
        const entry = st.entries[i];
        if (!entry || shader[entry.shaderFlag] === entry.patchId) continue;
        shader[entry.shaderFlag] = entry.patchId;
        entry.inject(shader);
      }
    };
    st.wrapperKey = function v49PatchStackCacheKey() {
      const base = typeof st.baseKey === 'function' ? String(st.baseKey.call(this) || '') : '';
      let out = base;
      for (let i = 0; i < st.entries.length; i += 1) out += '|' + st.entries[i].patchKey;
      return out;
    };
    st.disposeHandler = function v49PatchStackMaterialDisposed() {
      const list = st.entries.slice();
      st.entries.length = 0;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const entry = list[i];
        if (entry && typeof entry.onDetach === 'function') { try { entry.onDetach(true); } catch (e) { /* noop */ } }
      }
      releaseStack(mat, st);
    };
    if (typeof mat.addEventListener === 'function') {
      try { mat.addEventListener('dispose', st.disposeHandler); } catch (e) { st.disposeHandler = null; }
    }
    try {
      Object.defineProperty(mat, PATCH_STACK_KEY, { value: st, configurable: true, writable: true, enumerable: false });
    } catch (e) {
      try { mat[PATCH_STACK_KEY] = st; } catch (e2) { patchStackFallback.set(mat, st); }
    }
    mat.onBeforeCompile = st.wrapperOB;
    mat.customProgramCacheKey = st.wrapperKey;
    return st;
  }
  function patchMaterial(mat) {
    if (records.has(mat)) return false;
    if (!isSupported(mat)) return false;
    let st = readPatchStack(mat);
    if (!st) st = installStack(mat);
    const patchId = ++patchSeq;
    const rec = { patchId, entry: null };
    const entry = {
      patchId, patchKey: cfg.patchKey, shaderFlag: cfg.shaderFlag,
      inject(shader) {
        if (typeof cfg.injectVertex === 'function' && typeof shader.vertexShader === 'string') shader.vertexShader = cfg.injectVertex(shader.vertexShader);
        if (typeof cfg.injectFragment === 'function' && typeof shader.fragmentShader === 'string') shader.fragmentShader = cfg.injectFragment(shader.fragmentShader);
        if (!shader.uniforms) shader.uniforms = {};
        for (const n of cfg.uniformNames) shader.uniforms[n] = cfg.uniforms[n];
        compileCount += 1;
      },
      onDetach(auto) {
        if (records.get(mat) === rec) {
          records.delete(mat);
          if (auto) autoDetached += 1;
        }
      },
    };
    rec.entry = entry;
    records.set(mat, rec);
    st.entries.push(entry);
    mat.needsUpdate = true;
    return true;
  }
  function unpatchMaterial(mat) {
    const rec = records.get(mat);
    if (!rec) return false;
    const st = readPatchStack(mat);
    if (st) {
      const idx = st.entries.indexOf(rec.entry);
      if (idx >= 0) st.entries.splice(idx, 1);
      records.delete(mat);
      if (st.entries.length === 0) releaseStack(mat, st);
    } else {
      records.delete(mat);
    }
    mat.needsUpdate = true;
    return true;
  }
  function attach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let added = 0;
    for (const m of mats) if (patchMaterial(m)) added += 1;
    return added;
  }
  function detach(target) {
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of mats) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  function removeAll() {
    let removed = 0;
    for (const m of Array.from(records.keys())) if (unpatchMaterial(m)) removed += 1;
    return removed;
  }
  return {
    attach, detach, patchMaterial, unpatchMaterial, removeAll, records,
    hasMaterial(mat) { return records.has(mat); },
    get attachedCount() { return records.size; },
    get compiledCount() { return compileCount; },
    get autoDetachedCount() { return autoDetached; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① DungeonDustMotesLightV49 — 성소 창문·던전 횃불·천장 틈 빛줄기 + 부유 먼지
   ════════════════════════════════════════════════════════════════════════ */
const RAW_DUST_PRESETS = {
  sanctuary: {
    shaftWidth: 2.2, shaftLength: 5.2, edgeFeather: 0.36, topFade: 0.12, bottomFade: 0.58,
    shaftOpacity: 0.2, streakStrength: 0.45, streakFreq: 2.6, streakSpeed: 0.55, flowSpeed: 0.32, shaftColor: '#ffe3b0',
    moteSize: 10, moteSpeed: 1.0, moteDrift: 0.38, moteTurbulence: 0.16, moteTwinkle: 0.55, moteTwinkleSpeed: 1.7,
    moteOpacity: 0.75, moteColor: '#fff1cf',
  },
  dungeonTorch: {
    shaftWidth: 1.1, shaftLength: 2.8, edgeFeather: 0.34, topFade: 0.1, bottomFade: 0.5,
    shaftOpacity: 0.15, streakStrength: 0.36, streakFreq: 3.2, streakSpeed: 0.8, flowSpeed: 0.5, shaftColor: '#ffb974',
    moteSize: 8, moteSpeed: 1.35, moteDrift: 0.24, moteTurbulence: 0.12, moteTwinkle: 0.7, moteTwinkleSpeed: 2.4,
    moteOpacity: 0.85, moteColor: '#ffd9a2',
  },
  ceilingCrack: {
    shaftWidth: 0.8, shaftLength: 6.4, edgeFeather: 0.3, topFade: 0.08, bottomFade: 0.62,
    shaftOpacity: 0.13, streakStrength: 0.4, streakFreq: 2.2, streakSpeed: 0.4, flowSpeed: 0.22, shaftColor: '#bfd6ff',
    moteSize: 7, moteSpeed: 0.7, moteDrift: 0.3, moteTurbulence: 0.1, moteTwinkle: 0.45, moteTwinkleSpeed: 1.3,
    moteOpacity: 0.6, moteColor: '#dbe7ff',
  },
};
/** 프리셋 — sanctuary(성소 창문 · 기본) · dungeonTorch(던전 횃불) · ceilingCrack(천장 틈). */
export const DUST_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_DUST_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const DUST_DEFAULTS = Object.freeze(Object.assign({ preset: 'sanctuary', seed: 0.0, name: 'v49_dust_motes_light' }, DUST_PRESETS.sanctuary));
export const DUST_RANGES = Object.freeze({
  shaftWidth: Object.freeze([0.4, 6]), shaftLength: Object.freeze([1, 10]), edgeFeather: Object.freeze([0.05, 0.49]),
  topFade: Object.freeze([0.02, 0.4]), bottomFade: Object.freeze([0.2, 0.95]), shaftOpacity: Object.freeze([0, 0.5]),
  streakStrength: Object.freeze([0, 1]), streakFreq: Object.freeze([0.5, 8]), streakSpeed: Object.freeze([0, 4]),
  flowSpeed: Object.freeze([0, 2]), moteSize: Object.freeze([2, 32]), moteSpeed: Object.freeze([0, 4]),
  moteDrift: Object.freeze([0, 1]), moteTurbulence: Object.freeze([0, 1]), moteTwinkle: Object.freeze([0, 1]),
  moteTwinkleSpeed: Object.freeze([0, 6]), moteOpacity: Object.freeze([0, 2]), seed: Object.freeze([-100, 100]),
});
const DUST_OPTION_KEYS = Object.freeze([
  'preset', 'shaftWidth', 'shaftLength', 'edgeFeather', 'topFade', 'bottomFade', 'shaftOpacity', 'streakStrength',
  'streakFreq', 'streakSpeed', 'flowSpeed', 'shaftColor', 'moteSize', 'moteSpeed', 'moteDrift', 'moteTurbulence',
  'moteTwinkle', 'moteTwinkleSpeed', 'moteOpacity', 'moteColor', 'seed', 'name',
]);
export const DUST_UNIFORM_NAMES = Object.freeze(['uDustTime', 'uDustShaftA', 'uDustShaftB', 'uDustShaftC', 'uDustShaftColor']);
export const DUST_MOTE_UNIFORM_NAMES = Object.freeze(['uDustTime', 'uDustMoteA', 'uDustMoteB', 'uDustMoteColor']);
export const DUST_ALL_UNIFORM_NAMES = Object.freeze([
  'uDustTime', 'uDustShaftA', 'uDustShaftB', 'uDustShaftC', 'uDustShaftColor', 'uDustMoteA', 'uDustMoteB', 'uDustMoteColor',
]);

export const DUST_SHAFT_VERTEX_SHADER = [
  'varying vec2 vDustUv;',
  'void main() {',
  '  vDustUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );',
  '}',
].join('\n');
export const DUST_SHAFT_FRAGMENT_SHADER = [
  'uniform float uDustTime;',
  'uniform vec4 uDustShaftA;', // (opacity, edgeFeather, streakStrength, enabled)
  'uniform vec4 uDustShaftB;', // (streakFreq, streakSpeed, flowSpeed, seed)
  'uniform vec4 uDustShaftC;', // (topFade, bottomFade, 0, 0)
  'uniform vec4 uDustShaftColor;', // (linear rgb, 0)
  'varying vec2 vDustUv;',
  'float v49Dfract( float x ) { return x - floor( x ); }',
  'float v49Dhash( vec2 p ) { return v49Dfract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }',
  'float v49Dnoise( vec2 p ) {',
  '  vec2 i = floor( p );',
  '  vec2 f = p - i;',
  '  vec2 u = f * f * ( 3.0 - 2.0 * f );',
  '  float a = v49Dhash( i );',
  '  float b = v49Dhash( i + vec2( 1.0, 0.0 ) );',
  '  float c = v49Dhash( i + vec2( 0.0, 1.0 ) );',
  '  float d = v49Dhash( i + vec2( 1.0, 1.0 ) );',
  '  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );',
  '}',
  'float v49Dfbm( vec2 p ) {',
  '  return 0.58 * v49Dnoise( p ) + 0.28 * v49Dnoise( p * 2.03 + vec2( 13.1, 7.7 ) ) + 0.14 * v49Dnoise( p * 4.01 + vec2( 31.3, 5.9 ) );',
  '}',
  'void main() {',
  '  float u = clamp( vDustUv.x, 0.0, 1.0 );',
  '  float v = clamp( vDustUv.y, 0.0, 1.0 );',
  '  float ef = max( uDustShaftA.y, 0.001 );',
  '  float edge = smoothstep( 0.0, ef, u ) * smoothstep( 0.0, ef, 1.0 - u );',
  '  float fadeTop = smoothstep( 0.0, max( uDustShaftC.x, 0.001 ), v );',
  '  float fadeBot = 1.0 - smoothstep( uDustShaftC.y, 1.0, v );',
  '  float beam = edge * fadeTop * fadeBot;',
  '  float seed = uDustShaftB.w;',
  '  float t = uDustTime;',
  '  float n1 = v49Dfbm( vec2( u * uDustShaftB.x * 0.9 + seed * 3.1, v * 1.8 - t * uDustShaftB.z + seed ) );',
  '  float n2 = v49Dfbm( vec2( u * uDustShaftB.x * 1.9 + 5.3, v * 2.6 - t * uDustShaftB.z * 1.4 + seed * 2.3 ) );',
  '  float streak = smoothstep( 0.42, 0.86, n1 ) * ( 0.55 + 0.45 * n2 );',
  '  float flow = 0.86 + 0.14 * sin( v * 7.0 - t * uDustShaftB.y + n1 * 3.0 );',
  '  float shaft = beam * mix( 1.0, 0.5 + 0.75 * streak, uDustShaftA.z ) * flow;',
  '  float act = uDustShaftA.w > 0.5 ? 1.0 : 0.0;',
  '  float alpha = clamp( shaft * uDustShaftA.x * act, 0.0, 1.0 );',
  '  gl_FragColor = vec4( uDustShaftColor.rgb, alpha );',
  '}',
].join('\n');
export const DUST_MOTE_VERTEX_SHADER = [
  'attribute vec2 aSeed;',
  'uniform float uDustTime;',
  'uniform vec4 uDustMoteA;', // (size, speed, drift, turbulence)
  'uniform vec4 uDustMoteB;', // (twinkle, twinkleSpeed, opacity, enabled)
  'uniform vec4 uDustMoteColor;', // (linear rgb, seed)
  'varying float vDustMoteAlpha;',
  'void main() {',
  '  float t = uDustTime;',
  '  float s0 = aSeed.x;',
  '  float s1 = aSeed.y;',
  '  float sp = uDustMoteA.y;',
  '  vec3 p = position;',
  '  float cyc = fract( t * 0.045 * sp + s0 );',
  '  p.y += ( cyc - 0.5 ) * 1.4 * uDustMoteA.z;',
  '  p.x += sin( t * 0.36 * sp + s0 * 6.2831853 ) * uDustMoteA.z * 0.42;',
  '  p.z += cos( t * 0.31 * sp + s1 * 6.2831853 ) * uDustMoteA.z * 0.30;',
  '  p.x += sin( t * 0.95 * sp + s1 * 7.0 ) * uDustMoteA.w * 0.55;',
  '  p.y += sin( t * 0.71 * sp + s0 * 5.0 ) * uDustMoteA.w * 0.35;',
  '  vec4 mv = modelViewMatrix * vec4( p, 1.0 );',
  '  gl_Position = projectionMatrix * mv;',
  '  float tw = 1.0 - uDustMoteB.x + uDustMoteB.x * ( 0.5 + 0.5 * sin( t * uDustMoteB.y + s0 * 31.0 + s1 * 17.0 ) );',
  '  float gate = smoothstep( 0.0, 0.14, cyc ) * ( 1.0 - smoothstep( 0.80, 1.0, cyc ) );',
  '  float size = uDustMoteA.x * ( 0.55 + 0.85 * s1 ) * gate;',
  '  gl_PointSize = clamp( size * ( 5.0 / max( 1.0, -mv.z ) ), 1.0, 24.0 );',
  '  vDustMoteAlpha = tw * gate * uDustMoteB.z * ( uDustMoteB.w > 0.5 ? 1.0 : 0.0 );',
  '}',
].join('\n');
export const DUST_MOTE_FRAGMENT_SHADER = [
  'uniform vec4 uDustMoteColor;',
  'varying float vDustMoteAlpha;',
  'void main() {',
  '  vec2 c = gl_PointCoord - 0.5;',
  '  float d = length( c );',
  '  if ( d > 0.5 ) discard;',
  '  float core = 1.0 - smoothstep( 0.0, 0.5, d );',
  '  float a = core * core * clamp( vDustMoteAlpha, 0.0, 1.0 );',
  '  if ( a < 0.003 ) discard;',
  '  gl_FragColor = vec4( uDustMoteColor.rgb, a );',
  '}',
].join('\n');
export const DUST_SHADER_SOURCES = Object.freeze({
  shaftVertex: DUST_SHAFT_VERTEX_SHADER, shaftFragment: DUST_SHAFT_FRAGMENT_SHADER,
  moteVertex: DUST_MOTE_VERTEX_SHADER, moteFragment: DUST_MOTE_FRAGMENT_SHADER,
  programKey: 'v49-dust-motes-light-1',
});

/** ① 옵션 정규화 — fail-closed. */
export function normalizeDustOptions(opts) {
  const label = 'dust';
  const input = assertOptionKeys(opts, DUST_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? DUST_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(DUST_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = DUST_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(DUST_RANGES)) {
    const base = preset[k] === undefined ? DUST_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, DUST_RANGES[k], k, label);
  }
  o.shaftColor = input.shaftColor === undefined ? preset.shaftColor : readHexColor(input.shaftColor, 'shaftColor', label);
  o.moteColor = input.moteColor === undefined ? preset.moteColor : readHexColor(input.moteColor, 'moteColor', label);
  o.name = readName(input.name, DUST_DEFAULTS.name, label);
  if (!(o.shaftWidth <= o.shaftLength * 2)) throw new RangeError(label + ': shaftWidth 는 shaftLength*2 이하여야 합니다');
  if (!(o.topFade < o.bottomFade)) throw new RangeError(label + ': topFade 는 bottomFade 미만이어야 합니다');
  return Object.freeze(o);
}

/* ── ① CPU 미러 (GLSL v49D* · dust mote vertex 와 동일 수식) ── */
export function dustHashCPU(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}
export function dustNoiseCPU(x, y) {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy);
  const a = dustHashCPU(ix, iy);
  const b = dustHashCPU(ix + 1, iy);
  const c = dustHashCPU(ix, iy + 1);
  const d = dustHashCPU(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function dustFbmCPU(x, y) {
  return 0.58 * dustNoiseCPU(x, y) + 0.28 * dustNoiseCPU(x * 2.03 + 13.1, y * 2.03 + 7.7) + 0.14 * dustNoiseCPU(x * 4.01 + 31.3, y * 4.01 + 5.9);
}
/** 빛줄기 쿼드 알파 CPU 미러 — u,v∈[0,1], time(초), opt(normalizeDustOptions 또는 동일 필드). */
export function dustShaftAlphaCPU(u, v, time, opt) {
  const uu = clamp(u, 0, 1); const vv = clamp(v, 0, 1);
  const ef = Math.max(opt.edgeFeather, 0.001);
  const edge = sstep(0, ef, uu) * sstep(0, ef, 1 - uu);
  const fadeTop = sstep(0, Math.max(opt.topFade, 0.001), vv);
  const fadeBot = 1 - sstep(opt.bottomFade, 1, vv);
  const beam = edge * fadeTop * fadeBot;
  const seed = opt.seed || 0;
  const t = time;
  const n1 = dustFbmCPU(uu * opt.streakFreq * 0.9 + seed * 3.1, vv * 1.8 - t * opt.flowSpeed + seed);
  const n2 = dustFbmCPU(uu * opt.streakFreq * 1.9 + 5.3, vv * 2.6 - t * opt.flowSpeed * 1.4 + seed *2.3);
  const streak = sstep(0.42, 0.86, n1) * (0.55 + 0.45 * n2);
  const flow = 0.86 + 0.14 * Math.sin(vv * 7.0 - t * opt.streakSpeed + n1 * 3.0);
  const shaft = beam * lerp(1, 0.5 + 0.75 * streak, opt.streakStrength) * flow;
  const alpha = clamp(shaft * opt.shaftOpacity, 0, 1);
  return Object.freeze({ alpha, edge, fadeTop, fadeBot, beam, streak, flow, n1, n2 });
}
/** 결정론 먼지 입자 시드 i → [seedA, seedB] ∈ [0,1). */
export function dustMoteSeedCPU(i) {
  const a = fract(Math.sin((i + 1) * 12.9898 + 4.1) * 43758.5453);
  const b = fract(Math.sin((i + 1) * 78.233 + 9.7) * 24634.6345);
  return Object.freeze([a, b]);
}
/** 먼지 입자 정점 CPU 미러 — position(빛줄기 기준 위치), seedA·seedB, time, opt → { x,y,z, cyc, gate, twinkle, size, alpha }. */
export function dustMoteCPU(position, seedA, seedB, time, opt) {
  const sp = opt.moteSpeed;
  const cyc = fract(time * 0.045 * sp + seedA);
  let x = position[0]; let y = position[1]; let z = position[2];
  y += (cyc - 0.5) * 1.4 * opt.moteDrift;
  x += Math.sin(time * 0.36 * sp + seedA * TAU) * opt.moteDrift * 0.42;
  z += Math.cos(time * 0.31 * sp + seedB * TAU) * opt.moteDrift * 0.30;
  x += Math.sin(time * 0.95 * sp + seedB * 7.0) * opt.moteTurbulence * 0.55;
  y += Math.sin(time * 0.71 * sp + seedA * 5.0) * opt.moteTurbulence * 0.35;
  const twinkle = 1 - opt.moteTwinkle + opt.moteTwinkle * (0.5 + 0.5 * Math.sin(time * opt.moteTwinkleSpeed + seedA * 31.0 + seedB * 17.0));
  const gate = sstep(0, 0.14, cyc) * (1 - sstep(0.80, 1.0, cyc));
  const size = opt.moteSize * (0.55 + 0.85 * seedB) * gate;
  const alpha = twinkle * gate * opt.moteOpacity;
  return Object.freeze({ x, y, z, cyc, gate, twinkle, size, alpha });
}

const SHAFT_PLACEMENT_KEYS = Object.freeze(['x', 'y', 'z', 'width', 'height', 'yaw', 'pitch', 'roll']);
/** 빛줄기 쿼드 배치 순수 데이터 — 단위 PlaneGeometry(1,1) 에 position/rotation/scale 로 적용한다(THREE 객체 생성 0). */
export function normalizeShaftPlacementSpec(spec) {
  const label = 'makeShaftPlacement';
  const input = assertOptionKeys(spec, SHAFT_PLACEMENT_KEYS, label);
  const num = (k, def, lo, hi) => {
    const v = input[k] === undefined ? def : input[k];
    return readNumRange(v, [lo, hi], k, label);
  };
  const x = readNumRange(input.x === undefined ? 0 : input.x, [-1000, 1000], 'x', label);
  const y = readNumRange(input.y === undefined ? 0 : input.y, [-1000, 1000], 'y', label);
  const z = readNumRange(input.z === undefined ? 0 : input.z, [-1000, 1000], 'z', label);
  const width = num('width', 2, 0.1, 20);
  const height = num('height', 4, 0.1, 20);
  const yaw = num('yaw', 0, -Math.PI * 4, Math.PI * 4);
  const pitch = num('pitch', 0, -Math.PI * 4, Math.PI * 4);
  const roll = num('roll', 0, -Math.PI * 4, Math.PI * 4);
  return Object.freeze({
    position: Object.freeze([x, y, z]),
    rotation: Object.freeze([pitch, yaw, roll]),
    scale: Object.freeze([width, height, 1]),
  });
}

const MOTE_FIELD_KEYS = Object.freeze(['top', 'bottom', 'width', 'count', 'seed']);
function readPoint3Loose(v, name, label) {
  if (Array.isArray(v) && v.length === 3 && v.every(isFiniteNum)) return [v[0], v[1], v[2]];
  if (isPlainObject(v) && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z)) return [v.x, v.y, v.z];
  throw new TypeError(label + ': ' + name + ' 는 유한한 수 3개([x,y,z]) 여야 합니다');
}
/** 먼지 입자 분포 스펙 정규화 — { top, bottom, width(0.1~12), count(1~4096), seed(-100~100) }. */
export function normalizeMoteFieldSpec(spec) {
  const label = 'buildMoteField';
  if (!isPlainObject(spec)) throw new TypeError(label + ': spec 객체가 필요합니다');
  const input = assertOptionKeys(spec, MOTE_FIELD_KEYS, label);
  if (input.top === undefined || input.bottom === undefined) throw new TypeError(label + ': top · bottom 이 필요합니다');
  const top = Object.freeze(readPoint3Loose(input.top, 'top', label));
  const bottom = Object.freeze(readPoint3Loose(input.bottom, 'bottom', label));
  const width = readNumRange(input.width === undefined ? 2 : input.width, [0.1, 12], 'width', label);
  const count = input.count === undefined ? 64 : input.count;
  if (!isInt(count)) throw new TypeError(label + ': count 는 정수여야 합니다');
  if (count < 1 || count > 4096) throw new RangeError(label + ': count 범위 1~4096');
  const seed = readNumRange(input.seed === undefined ? 0 : input.seed, [-100, 100], 'seed', label);
  return Object.freeze({ top, bottom, width, count, seed });
}
/** 결정론 먼지 입자 분포 — top(빛줄기 입구) → bottom(바닥 끝) 사이 원통/원뿔대 부피에 seed 로 균등 분포. */
export function buildMoteField(spec) {
  const s = normalizeMoteFieldSpec(spec);
  const positions = new Float32Array(s.count * 3);
  const seeds = new Float32Array(s.count * 2);
  for (let i = 0; i < s.count; i += 1) {
    const a = fract(Math.sin((i + 1) * 12.9898 + s.seed * 3.1) * 43758.5453);
    const b = fract(Math.sin((i + 1) * 78.233 + s.seed * 7.7) * 24634.6345);
    const c = fract(Math.sin((i + 1) * 39.3467 + s.seed * 11.3) * 31337.1971);
    const t = a;
    const cx = lerp(s.top[0], s.bottom[0], t);
    const cy = lerp(s.top[1], s.bottom[1], t);
    const cz = lerp(s.top[2], s.bottom[2], t);
    const ang = b * TAU;
    const rad = s.width * (0.10 + 0.34 * c) * (0.60 + 0.40 * t);
    positions[i * 3] = cx + Math.cos(ang) * rad;
    positions[i * 3 + 1] = cy + (c - 0.5) * 0.06;
    positions[i * 3 + 2] = cz + Math.sin(ang) * rad;
    seeds[i * 2] = a;
    seeds[i * 2 + 1] = b;
  }
  return Object.freeze({ count: s.count, positions, seeds, spec: s });
}

/* ════════════════════════════════════════════════════════════════════════
   ① 생성기 — createDustMotesLight(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createDustMotesLight(THREE, opts) {
  const label = 'darkchoco_dust_hitstop_bridge_v49.createDustMotesLight';
  assertThree(THREE, ['Vector4', 'ShaderMaterial', 'AdditiveBlending'], label);
  const o = normalizeDustOptions(opts);
  const cur = Object.assign({}, o);
  const uTime = { value: 0 };
  const U = {
    uDustTime: uTime,
    uDustShaftA: { value: new THREE.Vector4(cur.shaftOpacity, cur.edgeFeather, cur.streakStrength, 1) },
    uDustShaftB: { value: new THREE.Vector4(cur.streakFreq, cur.streakSpeed, cur.flowSpeed, cur.seed) },
    uDustShaftC: { value: new THREE.Vector4(cur.topFade, cur.bottomFade, 0, 0) },
    uDustShaftColor: { value: new THREE.Vector4(...hexToLinear(cur.shaftColor), 0) },
    uDustMoteA: { value: new THREE.Vector4(cur.moteSize, cur.moteSpeed, cur.moteDrift, cur.moteTurbulence) },
    uDustMoteB: { value: new THREE.Vector4(cur.moteTwinkle, cur.moteTwinkleSpeed, cur.moteOpacity, 1) },
    uDustMoteColor: { value: new THREE.Vector4(...hexToLinear(cur.moteColor), cur.seed) },
  };
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name };
  const materials = [];
  let disposed = false;
  let updateCount = 0;
  let report = null;

  function makeMaterial(params, uniformNames, vertexShader, fragmentShader, kind) {
    const pin = params === undefined || params === null ? {} : params;
    if (!isPlainObject(pin)) throw new TypeError(label + ': 머티리얼 params 는 객체여야 합니다');
    for (const k of Object.keys(pin)) {
      if (DUST_MATERIAL_PARAM_KEYS.indexOf(k) < 0) throw new TypeError(label + ': 머티리얼 알 수 없는 파라미터 ' + k);
    }
    const uniforms = {};
    for (const n of uniformNames) uniforms[n] = U[n];
    const mat = new THREE.ShaderMaterial(Object.assign({
      uniforms, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }, pin));
    mat.userData = Object.assign({}, mat.userData || {}, { v49DustKind: kind });
    materials.push(mat);
    return mat;
  }
  function createShaftMaterial(params) { return makeMaterial(params, DUST_UNIFORM_NAMES, DUST_SHAFT_VERTEX_SHADER, DUST_SHAFT_FRAGMENT_SHADER, 'shaft'); }
  function createMoteMaterial(params) { return makeMaterial(params, DUST_MOTE_UNIFORM_NAMES, DUST_MOTE_VERTEX_SHADER, DUST_MOTE_FRAGMENT_SHADER, 'mote'); }

  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(DUST_PRESETS, name)) return false;
    const next = normalizeDustOptions(Object.assign({}, DUST_PRESETS[name], { seed: U.uDustShaftB.value.w, name: state.name }));
    Object.assign(cur, next);
    U.uDustShaftA.value.set(next.shaftOpacity, next.edgeFeather, next.streakStrength, U.uDustShaftA.value.w);
    U.uDustShaftB.value.set(next.streakFreq, next.streakSpeed, next.flowSpeed, next.seed);
    U.uDustShaftC.value.set(next.topFade, next.bottomFade, 0, 0);
    U.uDustShaftColor.value.set(...hexToLinear(next.shaftColor), 0);
    U.uDustMoteA.value.set(next.moteSize, next.moteSpeed, next.moteDrift, next.moteTurbulence);
    U.uDustMoteB.value.set(next.moteTwinkle, next.moteTwinkleSpeed, next.moteOpacity, U.uDustMoteB.value.w);
    U.uDustMoteColor.value.set(...hexToLinear(next.moteColor), next.seed);
    state.preset = name;
    return true;
  }
  const setters = {
    setShaftWidth(v) { if (!isFiniteNum(v)) return false; cur.shaftWidth = clamp(v, DUST_RANGES.shaftWidth[0], DUST_RANGES.shaftWidth[1]); return cur.shaftWidth <= cur.shaftLength * 2; },
    setShaftLength(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, DUST_RANGES.shaftLength[0], DUST_RANGES.shaftLength[1]); if (cur.shaftWidth > n * 2) return false; cur.shaftLength = n; return true; },
    setEdgeFeather(v) { if (!isFiniteNum(v)) return false; cur.edgeFeather = clamp(v, DUST_RANGES.edgeFeather[0], DUST_RANGES.edgeFeather[1]); U.uDustShaftA.value.y = cur.edgeFeather; return true; },
    setTopFade(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, DUST_RANGES.topFade[0], DUST_RANGES.topFade[1]); if (!(n < cur.bottomFade)) return false; cur.topFade = n; U.uDustShaftC.value.x = n; return true; },
    setBottomFade(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, DUST_RANGES.bottomFade[0], DUST_RANGES.bottomFade[1]); if (!(cur.topFade < n)) return false; cur.bottomFade = n; U.uDustShaftC.value.y = n; return true; },
    setShaftOpacity(v) { if (!isFiniteNum(v)) return false; cur.shaftOpacity = clamp(v, DUST_RANGES.shaftOpacity[0], DUST_RANGES.shaftOpacity[1]); U.uDustShaftA.value.x = cur.shaftOpacity; return true; },
    setStreakStrength(v) { if (!isFiniteNum(v)) return false; cur.streakStrength = clamp(v, DUST_RANGES.streakStrength[0], DUST_RANGES.streakStrength[1]); U.uDustShaftA.value.z = cur.streakStrength; return true; },
    setStreakFreq(v) { if (!isFiniteNum(v)) return false; cur.streakFreq = clamp(v, DUST_RANGES.streakFreq[0], DUST_RANGES.streakFreq[1]); U.uDustShaftB.value.x = cur.streakFreq; return true; },
    setStreakSpeed(v) { if (!isFiniteNum(v)) return false; cur.streakSpeed = clamp(v, DUST_RANGES.streakSpeed[0], DUST_RANGES.streakSpeed[1]); U.uDustShaftB.value.y = cur.streakSpeed; return true; },
    setFlowSpeed(v) { if (!isFiniteNum(v)) return false; cur.flowSpeed = clamp(v, DUST_RANGES.flowSpeed[0], DUST_RANGES.flowSpeed[1]); U.uDustShaftB.value.z = cur.flowSpeed; return true; },
    setShaftColor(hex) {
      if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
      cur.shaftColor = hex;
      U.uDustShaftColor.value.set(...hexToLinear(hex), 0);
      return true;
    },
    setMoteSize(v) { if (!isFiniteNum(v)) return false; cur.moteSize = clamp(v, DUST_RANGES.moteSize[0], DUST_RANGES.moteSize[1]); U.uDustMoteA.value.x = cur.moteSize; return true; },
    setMoteSpeed(v) { if (!isFiniteNum(v)) return false; cur.moteSpeed = clamp(v, DUST_RANGES.moteSpeed[0], DUST_RANGES.moteSpeed[1]); U.uDustMoteA.value.y = cur.moteSpeed; return true; },
    setMoteDrift(v) { if (!isFiniteNum(v)) return false; cur.moteDrift = clamp(v, DUST_RANGES.moteDrift[0], DUST_RANGES.moteDrift[1]); U.uDustMoteA.value.z = cur.moteDrift; return true; },
    setMoteTurbulence(v) { if (!isFiniteNum(v)) return false; cur.moteTurbulence = clamp(v, DUST_RANGES.moteTurbulence[0], DUST_RANGES.moteTurbulence[1]); U.uDustMoteA.value.w = cur.moteTurbulence; return true; },
    setMoteTwinkle(v) { if (!isFiniteNum(v)) return false; cur.moteTwinkle = clamp(v, DUST_RANGES.moteTwinkle[0], DUST_RANGES.moteTwinkle[1]); U.uDustMoteB.value.x = cur.moteTwinkle; return true; },
    setMoteTwinkleSpeed(v) { if (!isFiniteNum(v)) return false; cur.moteTwinkleSpeed = clamp(v, DUST_RANGES.moteTwinkleSpeed[0], DUST_RANGES.moteTwinkleSpeed[1]); U.uDustMoteB.value.y = cur.moteTwinkleSpeed; return true; },
    setMoteOpacity(v) { if (!isFiniteNum(v)) return false; cur.moteOpacity = clamp(v, DUST_RANGES.moteOpacity[0], DUST_RANGES.moteOpacity[1]); U.uDustMoteB.value.z = cur.moteOpacity; return true; },
    setMoteColor(hex) {
      if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
      cur.moteColor = hex;
      U.uDustMoteColor.value.set(...hexToLinear(hex), U.uDustMoteColor.value.w);
      return true;
    },
    setSeed(v) {
      if (!isFiniteNum(v)) return false;
      cur.seed = clamp(v, DUST_RANGES.seed[0], DUST_RANGES.seed[1]);
      U.uDustShaftB.value.w = cur.seed;
      U.uDustMoteColor.value.w = cur.seed;
      return true;
    },
    setEnabled(flag) {
      if (typeof flag !== 'boolean') return false;
      state.enabled = flag;
      U.uDustShaftA.value.w = flag ? 1 : 0;
      U.uDustMoteB.value.w = flag ? 1 : 0;
      return true;
    },
  };
  function makeShaftPlacement(spec) {
    const p = normalizeShaftPlacementSpec(Object.assign({ width: cur.shaftWidth, height: cur.shaftLength }, spec === undefined || spec === null ? {} : spec));
    return p;
  }
  function update(dt) {
    if (disposed) return;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (state.enabled) { state.time += step; updateCount += 1; }
    uTime.value = state.time;
  }
  function seek(t) {
    if (!isFiniteNum(t)) return false;
    state.time = Math.max(0, t);
    uTime.value = state.time;
    return true;
  }
  function getState() {
    return Object.freeze({
      preset: state.preset, enabled: state.enabled, name: state.name, time: state.time,
      shaftWidth: cur.shaftWidth, shaftLength: cur.shaftLength, edgeFeather: U.uDustShaftA.value.y,
      topFade: U.uDustShaftC.value.x, bottomFade: U.uDustShaftC.value.y, shaftOpacity: U.uDustShaftA.value.x,
      streakStrength: U.uDustShaftA.value.z, streakFreq: U.uDustShaftB.value.x, streakSpeed: U.uDustShaftB.value.y,
      flowSpeed: U.uDustShaftB.value.z, shaftColor: cur.shaftColor, seed: U.uDustShaftB.value.w,
      moteSize: U.uDustMoteA.value.x, moteSpeed: U.uDustMoteA.value.y, moteDrift: U.uDustMoteA.value.z,
      moteTurbulence: U.uDustMoteA.value.w, moteTwinkle: U.uDustMoteB.value.x, moteTwinkleSpeed: U.uDustMoteB.value.y,
      moteOpacity: U.uDustMoteB.value.z, moteColor: cur.moteColor, materials: materials.length,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, geometries: 0, textureMemoryMB: 0,
      mappedUniforms: DUST_ALL_UNIFORM_NAMES.length, shaftUniforms: DUST_UNIFORM_NAMES.length, moteUniforms: DUST_MOTE_UNIFORM_NAMES.length,
      materials: materials.length, updates: updateCount, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let disposedMats = 0; let errors = 0;
    try {
      for (const m of materials) { if (m && typeof m.dispose === 'function') m.dispose(); disposedMats += 1; }
      materials.length = 0;
    } catch (e) { errors += 1; }
    state.enabled = false; U.uDustShaftA.value.w = 0; U.uDustMoteB.value.w = 0;
    report = Object.freeze({ disposed: true, kind: 'dust_motes_light', materials: disposedMats, textures: 0, textureMemoryMB: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'dust_motes_light', name: o.name, uniforms: U, uTime,
    createShaftMaterial, createMoteMaterial, makeShaftPlacement, buildMoteField,
    setPreset: applyPreset,
    ...setters,
    update, seek, getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② CombatHitStopKnockbackV49 — 히트스탑 + 방향성 스프링-댐퍼 넉백 + 1드로우콜 림 플래시
   ════════════════════════════════════════════════════════════════════════ */
const RAW_HITFEEL_PRESETS = {
  light: {
    hitStopLightMs: 60, hitStopHeavyMs: 90, knockbackPower: 0.32, knockbackHeavyPower: 0.62,
    knockbackStiffness: 38, knockbackDamping: 12, knockbackMax: 1.6,
    flashPower: 2.2, flashSec: 0.12, flashIntensity: 0.9, flashColor: '#ffe2b8',
  },
  default: {
    hitStopLightMs: 70, hitStopHeavyMs: 110, knockbackPower: 0.46, knockbackHeavyPower: 0.92,
    knockbackStiffness: 38, knockbackDamping: 12, knockbackMax: 1.8,
    flashPower: 2.6, flashSec: 0.14, flashIntensity: 1.0, flashColor: '#ffe8c8',
  },
  heavy: {
    hitStopLightMs: 85, hitStopHeavyMs: 120, knockbackPower: 0.7, knockbackHeavyPower: 1.3,
    knockbackStiffness: 34, knockbackDamping: 11, knockbackMax: 2.2,
    flashPower: 3.0, flashSec: 0.18, flashIntensity: 1.1, flashColor: '#fff0d4',
  },
};
/** 프리셋 — light(경쾌) · default(기본) · heavy(중타격). */
export const HITFEEL_PRESETS = Object.freeze(Object.fromEntries(Object.entries(RAW_HITFEEL_PRESETS).map(([k, v]) => [k, Object.freeze(Object.assign({}, v))])));
export const HITFEEL_DEFAULTS = Object.freeze(Object.assign({ preset: 'default', name: 'v49_combat_hit_feel' }, HITFEEL_PRESETS.default));
export const HITFEEL_RANGES = Object.freeze({
  hitStopLightMs: Object.freeze([40, 100]), hitStopHeavyMs: Object.freeze([60, 160]),
  knockbackPower: Object.freeze([0, 2]), knockbackHeavyPower: Object.freeze([0, 4]),
  knockbackStiffness: Object.freeze([20, 400]), knockbackDamping: Object.freeze([2, 60]), knockbackMax: Object.freeze([0.2, 4]),
  flashPower: Object.freeze([1, 5]), flashSec: Object.freeze([0.04, 0.5]), flashIntensity: Object.freeze([0, 2]),
});
const HITFEEL_OPTION_KEYS = Object.freeze([
  'preset', 'hitStopLightMs', 'hitStopHeavyMs', 'knockbackPower', 'knockbackHeavyPower', 'knockbackStiffness',
  'knockbackDamping', 'knockbackMax', 'flashPower', 'flashSec', 'flashIntensity', 'flashColor', 'name',
]);
const HIT_SPEC_KEYS = Object.freeze(['dir', 'power', 'heavy', 'targetId']);
export const HITSTOP_MIN_MS = 60;
export const HITSTOP_MAX_MS = 120;
export const RIM_UNIFORM_NAMES = Object.freeze(['uRimFlashA', 'uRimFlashColor']);
export const RIM_PATCH_KEY = 'v49_rim_flash_v1';
export const RIM_PROGRAM_KEY = 'v49-rim-flash-1';
const RIM_PARS = [
  'uniform vec4 uRimFlashA;', // (rimPower, intensity, enabled, 0)
  'uniform vec4 uRimFlashColor;', // (linear rgb, 1)
].join('\n');
const RIM_BODY = [
  '{',
  '  float v49RimNdv = clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 );',
  '  float v49RimRim = pow( 1.0 - v49RimNdv, max( uRimFlashA.x, 0.1 ) );',
  '  totalEmissiveRadiance += uRimFlashColor.rgb * ( v49RimRim * uRimFlashA.y * uRimFlashA.z );',
  '}',
].join('\n');
export const RIM_SHADER_SOURCES = Object.freeze({
  pars: RIM_PARS, body: RIM_BODY,
  anchorPars: '#include <common>', anchorBody: '#include <emissivemap_fragment>',
  patchKey: RIM_PATCH_KEY, programKey: RIM_PROGRAM_KEY,
});

/** ② 옵션 정규화 — fail-closed. */
export function normalizeHitFeelOptions(opts) {
  const label = 'hitfeel';
  const input = assertOptionKeys(opts, HITFEEL_OPTION_KEYS, label);
  const presetName = input.preset === undefined ? HITFEEL_DEFAULTS.preset : input.preset;
  if (typeof presetName !== 'string' || !hasOwn(HITFEEL_PRESETS, presetName)) throw new TypeError(label + ': 알 수 없는 preset ' + String(presetName));
  const preset = HITFEEL_PRESETS[presetName];
  const o = { preset: presetName };
  for (const k of Object.keys(HITFEEL_RANGES)) {
    const base = preset[k] === undefined ? HITFEEL_DEFAULTS[k] : preset[k];
    const v = input[k] === undefined ? base : input[k];
    o[k] = readNumRange(v, HITFEEL_RANGES[k], k, label);
  }
  o.flashColor = input.flashColor === undefined ? preset.flashColor : readHexColor(input.flashColor, 'flashColor', label);
  o.name = readName(input.name, HITFEEL_DEFAULTS.name, label);
  if (!(o.hitStopLightMs <= o.hitStopHeavyMs)) throw new RangeError(label + ': hitStopLightMs 는 hitStopHeavyMs 이하여야 합니다');
  if (!(o.knockbackPower <= o.knockbackHeavyPower)) throw new RangeError(label + ': knockbackPower 는 knockbackHeavyPower 이하여야 합니다');
  return Object.freeze(o);
}

/** `#include <common>` 뒤 uniform 선언 · `#include <emissivemap_fragment>` 뒤 프레넬 림 가산 주입(멱등 · 앵커 정확히 1개). */
export function injectRimFragment(src) {
  if (typeof src !== 'string' || !src.length) throw new TypeError('injectRimFragment: fragment shader 문자열이 필요합니다');
  if (src.indexOf('uRimFlashA') >= 0) return src;
  const anchorPars = '#include <common>';
  const anchorBody = '#include <emissivemap_fragment>';
  if (src.split(anchorPars).length - 1 !== 1) throw new Error('injectRimFragment: ' + anchorPars + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorPars).length - 1) + ')');
  if (src.split(anchorBody).length - 1 !== 1) throw new Error('injectRimFragment: ' + anchorBody + ' 앵커를 정확히 1개 찾지 못했습니다 (count=' + (src.split(anchorBody).length - 1) + ')');
  let out = src.replace(anchorPars, anchorPars + '\n' + RIM_PARS);
  out = out.replace(anchorBody, anchorBody + '\n' + RIM_BODY);
  return out;
}

/* ── ② CPU 미러 ── */
/** 타격 스펙 → 미세 히트스탑 ms (항상 60~120ms 로 clamp). */
export function hitStopResolveMsCPU(opt, spec) {
  const s = spec === undefined || spec === null ? {} : spec;
  const heavy = s.heavy === true;
  const power = isFiniteNum(s.power) ? clamp(s.power, 0, 1) : 0.5;
  const t = heavy ? 1 : power;
  const raw = lerp(opt.hitStopLightMs, opt.hitStopHeavyMs, t);
  return clamp(Math.round(raw), HITSTOP_MIN_MS, HITSTOP_MAX_MS);
}
/** 새 히트스탑 요청과 기존 잔여 중 더 긴 쪽(연타 재시작 최소화). */
export function hitStopRequestCPU(currentMs, newMs) {
  const a = isFiniteNum(currentMs) ? Math.max(0, currentMs) : 0;
  const b = isFiniteNum(newMs) ? Math.max(0, newMs) : 0;
  return Math.max(a, b);
}
/** 히트스탑 잔여(ms)를 rawDt(≤0.25s) 만큼 감쇠 → 이번 프레임 표현 dt 배율 scale(0..1). 프레임률 무관. */
export function hitStopStepCPU(remainingMs, rawDt) {
  const before = isFiniteNum(remainingMs) ? Math.max(0, remainingMs) : 0;
  const step = clamp(isFiniteNum(rawDt) ? rawDt : 0, 0, 0.25);
  const dtMs = step * 1000;
  if (before <= 0 || dtMs <= 0) return Object.freeze({ remainingMs: before, scale: 1, active: before > 0 });
  const frozenMs = Math.min(before, dtMs);
  const after = before - frozenMs;
  return Object.freeze({ remainingMs: after, scale: 1 - frozenMs / dtMs, active: after > 0 });
}
/** 넉백 방향 정규화 — [x,z] | {x,z}. 0 벡터 → RangeError. */
export function knockbackNormalizeDir(dir) {
  let x; let z;
  if (Array.isArray(dir) && dir.length === 2 && isFiniteNum(dir[0]) && isFiniteNum(dir[1])) { x = dir[0]; z = dir[1]; }
  else if (isPlainObject(dir) && Object.keys(dir).length === 2 && isFiniteNum(dir.x) && isFiniteNum(dir.z)) { x = dir.x; z = dir.z; }
  else throw new TypeError('knockback: dir 은 유한한 수 2개([x,z] 또는 {x,z}) 여야 합니다');
  const len = Math.hypot(x, z);
  if (!(len > 1e-8)) throw new RangeError('knockback: dir 은 0 벡터일 수 없습니다');
  return Object.freeze([x / len, z / len]);
}
/** 방향성 넉백 임펄스 — 스프링-댐퍼 피크 변위가 displacement 가 되도록 초속 v0 = displacement·ω·e 를 더한다. */
export function knockbackImpulseCPU(st, dir, displacement, opt) {
  const d = knockbackNormalizeDir(dir);
  const disp = clamp(isFiniteNum(displacement) ? displacement : 0, 0, opt.knockbackMax);
  const omega = Math.sqrt(Math.max(opt.knockbackStiffness, 1e-6));
  const v0 = disp * omega * Math.E;
  const s = st || { x: 0, z: 0, vx: 0, vz: 0 };
  return Object.freeze({
    x: isFiniteNum(s.x) ? s.x : 0, z: isFiniteNum(s.z) ? s.z : 0,
    vx: (isFiniteNum(s.vx) ? s.vx : 0) + d[0] * v0, vz: (isFiniteNum(s.vz) ? s.vz : 0) + d[1] * v0,
  });
}
/** 스프링-댐퍼(반암시적 오일러 · 0.02s 서브스텝) 넉백 1스텝. 결정론 · 최대 변위 knockbackMax 클램프. */
export function knockbackStepCPU(st, dt, opt) {
  let x = isFiniteNum(st && st.x) ? st.x : 0;
  let z = isFiniteNum(st && st.z) ? st.z : 0;
  let vx = isFiniteNum(st && st.vx) ? st.vx : 0;
  let vz = isFiniteNum(st && st.vz) ? st.vz : 0;
  let rem = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
  const k = opt.knockbackStiffness; const c = opt.knockbackDamping; const max = opt.knockbackMax;
  while (rem > 1e-9) {
    const h = Math.min(rem, 0.02);
    vx += (-k * x - c * vx) * h;
    vz += (-k * z - c * vz) * h;
    x += vx * h;
    z += vz * h;
    rem -= h;
  }
  const len = Math.hypot(x, z);
  if (len > max) { const sc = max / len; x *= sc; z *= sc; }
  let speed = Math.hypot(vx, vz);
  if (Math.hypot(x, z) < 1e-4 && speed < 1e-3) { x = 0; z = 0; vx = 0; vz = 0; speed = 0; }
  return Object.freeze({ x, z, vx, vz, speed, active: speed > 0 || Math.hypot(x, z) > 0 });
}

/* ════════════════════════════════════════════════════════════════════════
   ② 생성기 — createCombatHitFeel(THREE, opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createCombatHitFeel(THREE, opts) {
  const label = 'darkchoco_dust_hitstop_bridge_v49.createCombatHitFeel';
  assertThree(THREE, ['Vector4', 'MeshStandardMaterial'], label);
  const o = normalizeHitFeelOptions(opts);
  const cur = Object.assign({}, o);
  const U = {
    uRimFlashA: { value: new THREE.Vector4(cur.flashPower, 0, 1, 0) },
    uRimFlashColor: { value: new THREE.Vector4(...hexToLinear(cur.flashColor), 1) },
  };
  const state = { preset: cur.preset, enabled: true, time: 0, name: cur.name };
  const kb = new Map(); // targetId → { x, z, vx, vz }
  let hitStopRemainingMs = 0;
  let flashRemainingSec = 0;
  let updates = 0;
  let hits = 0;
  let flashTriggers = 0;
  let disposed = false;
  let report = null;
  const kit = createPatchKit({
    shaderFlag: '__v49RimFlashPatch', patchKey: RIM_PATCH_KEY, uniformNames: RIM_UNIFORM_NAMES, uniforms: U,
    injectVertex: (src) => src, injectFragment: injectRimFragment,
  });

  function currentFlashIntensity() {
    if (!state.enabled || !(cur.flashSec > 0)) return 0;
    const k = clamp(flashRemainingSec / cur.flashSec, 0, 1);
    return cur.flashIntensity * Math.pow(k, 1.6);
  }
  function syncUniforms() {
    U.uRimFlashA.value.x = cur.flashPower;
    U.uRimFlashA.value.y = currentFlashIntensity();
    U.uRimFlashA.value.z = state.enabled ? 1 : 0;
  }

  function hit(spec) {
    if (disposed) return Object.freeze({ ok: false, reason: 'disposed', hitStopMs: 0, hitStopRemainingMs: 0, flashTriggered: false, flashSec: 0, targetId: null, knockback: null });
    if (!state.enabled) return Object.freeze({ ok: false, reason: 'disabled', hitStopMs: 0, hitStopRemainingMs: 0, flashTriggered: false, flashSec: 0, targetId: null, knockback: null });
    const input = assertOptionKeys(spec, HIT_SPEC_KEYS, label + '.hit');
    if (input.dir === undefined) throw new TypeError(label + '.hit: dir 이 필요합니다');
    const dir = knockbackNormalizeDir(input.dir);
    const power = input.power === undefined ? 0.5 : readNumRange(input.power, [0, 1], 'power', label + '.hit');
    const heavy = input.heavy === undefined ? false : readBool(input.heavy, 'heavy', label + '.hit');
    let targetId = 'default';
    if (input.targetId !== undefined) {
      if (typeof input.targetId !== 'string' || !input.targetId.length || input.targetId.length > 64 || FORBIDDEN_KEYS.indexOf(input.targetId) >= 0) {
        throw new TypeError(label + '.hit: targetId 는 1~64자 문자열이어야 합니다');
      }
      targetId = input.targetId;
    }
    const hitStopMs = hitStopResolveMsCPU(cur, { power, heavy });
    hitStopRemainingMs = hitStopRequestCPU(hitStopRemainingMs, hitStopMs);
    const disp = clamp(heavy ? cur.knockbackHeavyPower : lerp(cur.knockbackPower, cur.knockbackHeavyPower, power), 0, cur.knockbackMax);
    const prev = kb.get(targetId) || { x: 0, z: 0, vx: 0, vz: 0 };
    const next = knockbackImpulseCPU(prev, dir, disp, cur);
    kb.set(targetId, { x: next.x, z: next.z, vx: next.vx, vz: next.vz });
    flashRemainingSec = Math.max(flashRemainingSec, cur.flashSec);
    flashTriggers += 1; hits += 1;
    syncUniforms();
    return Object.freeze({
      ok: true, hitStopMs, hitStopRemainingMs, flashTriggered: true, flashSec: cur.flashSec, targetId,
      knockback: Object.freeze({ id: targetId, dir, displacement: disp, vx: next.vx, vz: next.vz }),
    });
  }

  function update(dt) {
    if (disposed) return null;
    const step = clamp(isFiniteNum(dt) ? dt : 0, 0, 0.25);
    if (step > 0) updates += 1;
    let scale = 1;
    let presDt = step;
    if (state.enabled) {
      if (hitStopRemainingMs > 0) {
        const hs = hitStopStepCPU(hitStopRemainingMs, step);
        hitStopRemainingMs = hs.remainingMs;
        scale = hs.scale;
        presDt = step * scale;
      }
      if (presDt > 0) {
        for (const [id, st] of kb) {
          const nx = knockbackStepCPU(st, presDt, cur);
          kb.set(id, { x: nx.x, z: nx.z, vx: nx.vx, vz: nx.vz });
        }
      }
      if (flashRemainingSec > 0) flashRemainingSec = Math.max(0, flashRemainingSec - step);
      state.time += step;
    } else {
      presDt = step;
    }
    syncUniforms();
    const kbs = {};
    let activeCount = 0;
    for (const [id, st] of kb) {
      const sp = Math.hypot(st.vx, st.vz);
      const len = Math.hypot(st.x, st.z);
      const active = len > 1e-4 || sp > 1e-3;
      if (active) activeCount += 1;
      kbs[id] = Object.freeze({ x: st.x, z: st.z, vx: st.vx, vz: st.vz, speed: sp, distance: len, active });
    }
    return Object.freeze({
      time: state.time, dt: step, enabled: state.enabled,
      hitStopScale: scale, hitStopRemainingMs, hitStopActive: hitStopRemainingMs > 0, presentationDt: presDt,
      flashRemainingSec, flashIntensity: currentFlashIntensity(), flashActive: flashRemainingSec > 0,
      knockbacks: Object.freeze(kbs), activeKnockbacks: activeCount,
    });
  }

  function knockbackOf(id) {
    const st = kb.get(id);
    if (!st) return null;
    return Object.freeze({ id, x: st.x, z: st.z, vx: st.vx, vz: st.vz, speed: Math.hypot(st.vx, st.vz), distance: Math.hypot(st.x, st.z) });
  }
  function clearKnockback(id) { return kb.delete(id); }
  function clearKnockbacks() { const n = kb.size; kb.clear(); return n; }
  function reset() {
    hitStopRemainingMs = 0; flashRemainingSec = 0; kb.clear(); state.time = 0;
    syncUniforms();
    return true;
  }
  function seek(t) {
    if (!isFiniteNum(t)) return false;
    state.time = Math.max(0, t);
    return true;
  }
  function applyPreset(name) {
    if (typeof name !== 'string' || !hasOwn(HITFEEL_PRESETS, name)) return false;
    const next = normalizeHitFeelOptions(Object.assign({}, HITFEEL_PRESETS[name], { name: state.name }));
    Object.assign(cur, next);
    U.uRimFlashColor.value.set(...hexToLinear(next.flashColor), 1);
    state.preset = name;
    syncUniforms();
    return true;
  }
  const setters = {
    setHitStopLightMs(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, HITFEEL_RANGES.hitStopLightMs[0], HITFEEL_RANGES.hitStopLightMs[1]); if (n > cur.hitStopHeavyMs) return false; cur.hitStopLightMs = n; return true; },
    setHitStopHeavyMs(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, HITFEEL_RANGES.hitStopHeavyMs[0], HITFEEL_RANGES.hitStopHeavyMs[1]); if (n < cur.hitStopLightMs) return false; cur.hitStopHeavyMs = n; return true; },
    setKnockbackPower(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, HITFEEL_RANGES.knockbackPower[0], HITFEEL_RANGES.knockbackPower[1]); if (n > cur.knockbackHeavyPower) return false; cur.knockbackPower = n; return true; },
    setKnockbackHeavyPower(v) { if (!isFiniteNum(v)) return false; const n = clamp(v, HITFEEL_RANGES.knockbackHeavyPower[0], HITFEEL_RANGES.knockbackHeavyPower[1]); if (n < cur.knockbackPower) return false; cur.knockbackHeavyPower = n; return true; },
    setKnockbackStiffness(v) { if (!isFiniteNum(v)) return false; cur.knockbackStiffness = clamp(v, HITFEEL_RANGES.knockbackStiffness[0], HITFEEL_RANGES.knockbackStiffness[1]); return true; },
    setKnockbackDamping(v) { if (!isFiniteNum(v)) return false; cur.knockbackDamping = clamp(v, HITFEEL_RANGES.knockbackDamping[0], HITFEEL_RANGES.knockbackDamping[1]); return true; },
    setKnockbackMax(v) { if (!isFiniteNum(v)) return false; cur.knockbackMax = clamp(v, HITFEEL_RANGES.knockbackMax[0], HITFEEL_RANGES.knockbackMax[1]); return true; },
    setFlashPower(v) { if (!isFiniteNum(v)) return false; cur.flashPower = clamp(v, HITFEEL_RANGES.flashPower[0], HITFEEL_RANGES.flashPower[1]); syncUniforms(); return true; },
    setFlashSec(v) { if (!isFiniteNum(v)) return false; cur.flashSec = clamp(v, HITFEEL_RANGES.flashSec[0], HITFEEL_RANGES.flashSec[1]); syncUniforms(); return true; },
    setFlashIntensity(v) { if (!isFiniteNum(v)) return false; cur.flashIntensity = clamp(v, HITFEEL_RANGES.flashIntensity[0], HITFEEL_RANGES.flashIntensity[1]); syncUniforms(); return true; },
    setFlashColor(hex) {
      if (typeof hex !== 'string' || !HEX_RE.test(hex)) return false;
      cur.flashColor = hex;
      U.uRimFlashColor.value.set(...hexToLinear(hex), 1);
      return true;
    },
    setEnabled(flag) {
      if (typeof flag !== 'boolean') return false;
      state.enabled = flag;
      if (!flag) { hitStopRemainingMs = 0; flashRemainingSec = 0; }
      syncUniforms();
      return true;
    },
  };
  function getState() {
    return Object.freeze({
      preset: state.preset, enabled: state.enabled, name: state.name, time: state.time,
      hitStopLightMs: cur.hitStopLightMs, hitStopHeavyMs: cur.hitStopHeavyMs,
      knockbackPower: cur.knockbackPower, knockbackHeavyPower: cur.knockbackHeavyPower,
      knockbackStiffness: cur.knockbackStiffness, knockbackDamping: cur.knockbackDamping, knockbackMax: cur.knockbackMax,
      flashPower: cur.flashPower, flashSec: cur.flashSec, flashIntensity: cur.flashIntensity, flashColor: cur.flashColor,
      hitStopRemainingMs, flashRemainingSec, targets: kb.size, attachedMaterials: kit.attachedCount, materials: kit.attachedCount,
    });
  }
  function getStats() {
    return Object.freeze({
      drawCallsAdded: 0, lightsAdded: 0, textures: 0, geometries: 0, textureMemoryMB: 0,
      mappedUniforms: RIM_UNIFORM_NAMES.length, attachedMaterials: kit.attachedCount, compiled: kit.compiledCount, autoDetached: kit.autoDetachedCount,
      updates, hits, flashTriggers, knockbackTargets: kb.size, disposed,
    });
  }
  function dispose() {
    if (disposed) return report;
    disposed = true;
    let errors = 0;
    const mats = kit.attachedCount;
    try { kit.removeAll(); } catch (e) { errors += 1; }
    hitStopRemainingMs = 0; flashRemainingSec = 0; kb.clear();
    state.enabled = false; U.uRimFlashA.value.y = 0; U.uRimFlashA.value.z = 0;
    report = Object.freeze({ disposed: true, kind: 'combat_hit_feel', materials: mats, textures: 0, drawCallsAdded: 0, lightsAdded: 0, errors });
    return report;
  }

  return {
    kind: 'combat_hit_feel', name: o.name, uniforms: U,
    hit, update, reset, seek, knockbackOf, clearKnockback, clearKnockbacks,
    attach(target) { if (disposed) return 0; return kit.attach(target); },
    detach(target) { if (disposed) return 0; return kit.detach(target); },
    hasMaterial(mat) { return kit.hasMaterial(mat); },
    setPreset: applyPreset, ...setters,
    getState, getStats, stats: getStats(), dispose,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ DarkMuseEngineBridgeV49 — 다크솔트 엔진(다크초코 3D + 다크뮤즈 블록 공장) 통합 어댑터
   ════════════════════════════════════════════════════════════════════════ */
export const BRIDGE_ID = 'dark_muse_engine_bridge_v49';
export const BRIDGE_VERSION = MODULE_VERSION;
export const BRIDGE_KINDS = Object.freeze(['pure', 'lifecycle']);
export const BRIDGE_CONTRACT_KEYS = Object.freeze(['MODULE_ID', 'MODULE_VERSION', 'kind', 'init', 'update', 'dispose']);
const BRIDGE_ID_RE = /^[a-z][a-z0-9_]*$/;
const BRIDGE_VERSION_RE = /^\d+\.\d+\.\d+$/;
const BRIDGE_OPTION_KEYS = Object.freeze(['id', 'maxBlocks', 'dtClamp', 'maxErrors', 'seed', 'name']);
export const BRIDGE_RANGES = Object.freeze({
  maxBlocks: Object.freeze([1, 128]), dtClamp: Object.freeze([0.01, 0.5]), maxErrors: Object.freeze([1, 64]), seed: Object.freeze([-100, 100]),
});
const SNAPSHOT_LIMITS = Object.freeze({ depth: 6, keys: 256, items: 1000, string: 10000 });

/** 평문 데이터 스냅샷 — 원시값·배열·plain object 만 허용(fail-closed · 던지는 getter 미실행 · 순환/함수/symbol/비유한 수 거부). */
export function snapshotPlain(value, label, depth) {
  const d = depth || 0;
  const tag = label || 'snapshot';
  if (d > SNAPSHOT_LIMITS.depth) throw new TypeError(tag + ': 스냅샷 깊이 초과');
  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(tag + ': 비유한 수는 허용되지 않습니다');
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > SNAPSHOT_LIMITS.string) throw new TypeError(tag + ': 문자열 길이 초과');
    return value;
  }
  if (typeof value !== 'object') throw new TypeError(tag + ': 함수·symbol 등은 허용되지 않습니다');
  const proto = Object.getPrototypeOf(value);
  if (Array.isArray(value)) {
    if (proto !== Array.prototype) throw new TypeError(tag + ': 배열 프로토타입이 아닙니다');
    if (value.length > SNAPSHOT_LIMITS.items) throw new TypeError(tag + ': 배열 길이 초과');
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      if (!hasOwn(value, i)) throw new TypeError(tag + ': sparse 배열은 허용되지 않습니다');
      const desc = Object.getOwnPropertyDescriptor(value, i);
      if (!desc || !hasOwn(desc, 'value')) throw new TypeError(tag + ': 접근자 프로퍼티는 허용되지 않습니다');
      out.push(snapshotPlain(desc.value, tag, d + 1));
    }
    return out;
  }
  if (proto !== Object.prototype && proto !== null) throw new TypeError(tag + ': plain object 만 허용됩니다');
  const keys = Object.keys(value);
  if (keys.length > SNAPSHOT_LIMITS.keys) throw new TypeError(tag + ': 키 개수 초과');
  const out = {};
  for (const k of keys) {
    if (FORBIDDEN_KEYS.indexOf(k) >= 0) throw new TypeError(tag + ': 금지된 키 ' + k);
    const desc = Object.getOwnPropertyDescriptor(value, k);
    if (!desc || !hasOwn(desc, 'value')) throw new TypeError(tag + ': 접근자 프로퍼티는 허용되지 않습니다');
    out[k] = snapshotPlain(desc.value, tag, d + 1);
  }
  return out;
}

/** 깊은 동결 — 스냅샷을 재귀 Object.freeze. */
export function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const k of Object.keys(value)) deepFreeze(value[k]);
  }
  return value;
}

const BRIDGE_EMPTY_DEPS = Object.freeze([]);

/** 블록 의존 목록 deps 정규화 — 배열 · ^[a-z][a-z0-9_]*$ · 중복 금지 · 자기 참조 금지(fail-closed TypeError). */
function normalizeBlockDeps(raw, selfId, label) {
  if (raw === undefined) return BRIDGE_EMPTY_DEPS;
  if (!Array.isArray(raw)) throw new TypeError(label + ': deps 는 배열이어야 합니다');
  if (raw.length > 64) throw new TypeError(label + ': deps 길이 초과');
  const out = [];
  for (const dep of raw) {
    if (typeof dep !== 'string' || dep.length > 64 || !BRIDGE_ID_RE.test(dep) || FORBIDDEN_KEYS.indexOf(dep) >= 0) {
      throw new TypeError(label + ': deps 항목은 ^[a-z][a-z0-9_]*$ MODULE_ID 문자열이어야 합니다');
    }
    if (selfId !== undefined && dep === selfId) throw new TypeError(label + ': 자기 자신을 deps 에 넣을 수 없습니다 ' + dep);
    if (out.indexOf(dep) >= 0) throw new TypeError(label + ': deps 중복 ' + dep);
    out.push(dep);
  }
  return Object.freeze(out);
}

/** 블록 규약 검증 — { MODULE_ID, MODULE_VERSION, kind, init, update, dispose, deps? }. 위반 시 TypeError. 메타 키는 허용. */
export function validateModuleContract(def) {
  const label = 'DarkMuseEngineBridgeV49';
  if (!isPlainObject(def)) throw new TypeError(label + ': 모듈 정의는 객체여야 합니다');
  if (Array.isArray(def)) throw new TypeError(label + ': 모듈 정의는 배열일 수 없습니다');
  for (const k of BRIDGE_CONTRACT_KEYS) {
    if (!hasOwn(def, k)) throw new TypeError(label + ': 모듈 계약 필드 누락 ' + k);
  }
  if (typeof def.MODULE_ID !== 'string' || def.MODULE_ID.length > 64 || !BRIDGE_ID_RE.test(def.MODULE_ID) || FORBIDDEN_KEYS.indexOf(def.MODULE_ID) >= 0) {
    throw new TypeError(label + ': MODULE_ID 는 ^[a-z][a-z0-9_]*$ 문자열이어야 합니다');
  }
  if (typeof def.MODULE_VERSION !== 'string' || !BRIDGE_VERSION_RE.test(def.MODULE_VERSION)) {
    throw new TypeError(label + ': MODULE_VERSION 은 "major.minor.patch" 형식이어야 합니다');
  }
  if (def.kind !== 'pure' && def.kind !== 'lifecycle') throw new TypeError(label + ': kind 는 "pure" 또는 "lifecycle" 이어야 합니다');
  for (const fn of ['init', 'update', 'dispose']) {
    if (typeof def[fn] !== 'function') throw new TypeError(label + ': ' + fn + ' 는 함수여야 합니다');
  }
  const deps = normalizeBlockDeps(def.deps, def.MODULE_ID, label);
  return Object.freeze({ MODULE_ID: def.MODULE_ID, MODULE_VERSION: def.MODULE_VERSION, kind: def.kind, deps });
}

/** 블록 정의를 검증하고 동결 사본으로 반환한다(deps 도 정규화·동결 복사). */
export function defineBridgeBlock(def) {
  const c = validateModuleContract(def);
  const copy = Object.assign({}, def);
  copy.deps = c.deps;
  return Object.freeze(copy);
}

/**
 * 의존 목록 deps 로 초기화 순서를 위상 정렬한다(동순위는 입력/등록 순서로 결정론 고정).
 * 순환 의존성·미등록 의존성·중복 MODULE_ID 는 fail-closed Error.
 * @param {Array<{MODULE_ID:string, deps?:string[]}>} defs
 * @returns {ReadonlyArray<string>} 초기화 순서(부모 → 자식)
 */
export function resolveBlockInitOrder(defs) {
  const label = 'DarkMuseEngineBridgeV49.resolveBlockInitOrder';
  if (!Array.isArray(defs)) throw new TypeError(label + ': 정의 배열이어야 합니다');
  const ids = [];
  const indexOfId = new Map();
  const depsOf = new Map();
  for (const d of defs) {
    if (!isPlainObject(d) || Array.isArray(d)) throw new TypeError(label + ': 각 정의는 객체여야 합니다');
    const id = d.MODULE_ID;
    if (typeof id !== 'string' || id.length > 64 || !BRIDGE_ID_RE.test(id) || FORBIDDEN_KEYS.indexOf(id) >= 0) {
      throw new TypeError(label + ': MODULE_ID 는 ^[a-z][a-z0-9_]*$ 문자열이어야 합니다');
    }
    if (indexOfId.has(id)) throw new Error(label + ': 중복 MODULE_ID ' + id);
    depsOf.set(id, normalizeBlockDeps(d.deps, id, label));
    indexOfId.set(id, ids.length);
    ids.push(id);
  }
  for (const id of ids) {
    for (const dep of depsOf.get(id)) {
      if (!indexOfId.has(dep)) throw new Error(label + ': 미등록 의존성 ' + dep + ' (← ' + id + ')');
    }
  }
  const indeg = new Map();
  const dependents = new Map();
  for (const id of ids) { indeg.set(id, depsOf.get(id).length); dependents.set(id, []); }
  for (const id of ids) {
    for (const dep of depsOf.get(id)) dependents.get(dep).push(id);
  }
  const ready = ids.filter((id) => indeg.get(id) === 0);
  const out = [];
  while (ready.length > 0) {
    ready.sort((a, b) => indexOfId.get(a) - indexOfId.get(b));
    const id = ready.shift();
    out.push(id);
    for (const child of dependents.get(id)) {
      indeg.set(child, indeg.get(child) - 1);
      if (indeg.get(child) === 0) ready.push(child);
    }
  }
  if (out.length !== ids.length) throw new Error(label + ': 순환 의존성 감지 (fail-closed)');
  return Object.freeze(out);
}

/**
 * 초기화 순서·종료 순서 검증 — 부모 선해제·중복·누락을 fail-closed 로 판정한다.
 *   initOrder     : 고정된 초기화 순서(의존성 부모 → 자식)
 *   shutdownOrder : 실제 dispose() 호출 순서(initOrder 의 정확한 역순: 자식 → 부모)
 *   depsById?     : 모듈별 의존 목록(Map 또는 plain object) — 주어지면 의존 순서 위반도 판정
 * 반환: { ok, errors:[{ code, moduleId, message }], initOrder, shutdownOrder, expectedShutdownOrder } (모두 동결)
 */
export function validateInitShutdownOrder(initOrder, shutdownOrder, depsById) {
  const label = 'DarkMuseEngineBridgeV49.validateInitShutdownOrder';
  if (!Array.isArray(initOrder)) throw new TypeError(label + ': initOrder 는 배열이어야 합니다');
  if (!Array.isArray(shutdownOrder)) throw new TypeError(label + ': shutdownOrder 는 배열이어야 합니다');
  const validId = (id) => typeof id === 'string' && id.length <= 64 && BRIDGE_ID_RE.test(id) && FORBIDDEN_KEYS.indexOf(id) < 0;
  for (const id of initOrder) {
    if (!validId(id)) throw new TypeError(label + ': initOrder 항목은 ^[a-z][a-z0-9_]*$ 문자열이어야 합니다');
  }
  for (const id of shutdownOrder) {
    if (!validId(id)) throw new TypeError(label + ': shutdownOrder 항목은 ^[a-z][a-z0-9_]*$ 문자열이어야 합니다');
  }
  const errs = [];
  const addErr = (code, moduleId, message) => { errs.push(Object.freeze({ code, moduleId: moduleId === undefined || moduleId === null ? null : moduleId, message })); };
  const initIndex = new Map();
  const initSeen = new Map();
  for (let i = 0; i < initOrder.length; i += 1) {
    const id = initOrder[i];
    if (initSeen.has(id)) addErr('duplicate-init', id, label + ': initOrder 중복 ' + id);
    else initIndex.set(id, i);
    initSeen.set(id, (initSeen.get(id) || 0) + 1);
  }
  const shutIndex = new Map();
  const shutSeen = new Map();
  for (let i = 0; i < shutdownOrder.length; i += 1) {
    const id = shutdownOrder[i];
    if (shutSeen.has(id)) addErr('duplicate-shutdown', id, label + ': shutdownOrder 중복 ' + id);
    else shutIndex.set(id, i);
    shutSeen.set(id, (shutSeen.get(id) || 0) + 1);
  }
  for (const id of initOrder) {
    if (!shutSeen.has(id)) addErr('missing-shutdown', id, label + ': shutdownOrder 누락 ' + id);
  }
  for (const id of shutdownOrder) {
    if (!initSeen.has(id)) addErr('unknown-shutdown', id, label + ': initOrder 에 없는 모듈 ' + id);
  }
  let exactReverse = initOrder.length === shutdownOrder.length;
  if (exactReverse) {
    for (let i = 0; i < initOrder.length; i += 1) {
      if (shutdownOrder[i] !== initOrder[initOrder.length - 1 - i]) { exactReverse = false; break; }
    }
  }
  if (!exactReverse && errs.length === 0) {
    addErr('not-reverse', null, label + ': shutdownOrder 가 initOrder 의 정확한 역순이 아닙니다');
  }
  if (depsById !== undefined && depsById !== null) {
    let getDeps;
    if (depsById instanceof Map) getDeps = (id) => depsById.get(id);
    else if (isPlainObject(depsById)) getDeps = (id) => (hasOwn(depsById, id) ? depsById[id] : undefined);
    else throw new TypeError(label + ': depsById 는 Map 또는 plain object 여야 합니다');
    for (const id of initOrder) {
      const raw = getDeps(id);
      if (raw === undefined) continue;
      const deps = normalizeBlockDeps(raw, id, label);
      for (const dep of deps) {
        if (!initIndex.has(dep)) {
          addErr('missing-dep', id, label + ': 미등록 의존성 ' + dep + ' (← ' + id + ')');
          continue;
        }
        if (initIndex.get(dep) > initIndex.get(id)) addErr('init-order-violation', id, label + ': ' + id + ' 이(가) 의존 ' + dep + ' 보다 먼저 초기화됐습니다');
        if (shutIndex.has(id) && shutIndex.has(dep) && shutIndex.get(id) > shutIndex.get(dep)) {
          addErr('shutdown-order-violation', id, label + ': 부모 선해제 — ' + dep + ' 이(가) ' + id + ' 보다 먼저 dispose 됐습니다');
        }
      }
    }
  }
  return Object.freeze({
    ok: errs.length === 0,
    errors: Object.freeze(errs.slice()),
    initOrder: Object.freeze(initOrder.slice()),
    shutdownOrder: Object.freeze(shutdownOrder.slice()),
    expectedShutdownOrder: Object.freeze(initOrder.slice().reverse()),
  });
}

/** 브리지 옵션 정규화 — fail-closed. */
export function normalizeBridgeOptions(opts) {
  const label = 'DarkMuseEngineBridgeV49';
  const input = assertOptionKeys(opts, BRIDGE_OPTION_KEYS, label);
  const id = input.id === undefined ? BRIDGE_ID : input.id;
  if (typeof id !== 'string' || id.length > 64 || !BRIDGE_ID_RE.test(id) || FORBIDDEN_KEYS.indexOf(id) >= 0) throw new TypeError(label + ': id 는 ^[a-z][a-z0-9_]*$ 문자열이어야 합니다');
  const maxBlocks = input.maxBlocks === undefined ? 32 : input.maxBlocks;
  if (!isInt(maxBlocks)) throw new TypeError(label + ': maxBlocks 는 정수여야 합니다');
  readNumRange(maxBlocks, BRIDGE_RANGES.maxBlocks, 'maxBlocks', label);
  const maxErrors = input.maxErrors === undefined ? 16 : input.maxErrors;
  if (!isInt(maxErrors)) throw new TypeError(label + ': maxErrors 는 정수여야 합니다');
  readNumRange(maxErrors, BRIDGE_RANGES.maxErrors, 'maxErrors', label);
  const dtClamp = readNumRange(input.dtClamp === undefined ? 0.25 : input.dtClamp, BRIDGE_RANGES.dtClamp, 'dtClamp', label);
  const seed = readNumRange(input.seed === undefined ? 0 : input.seed, BRIDGE_RANGES.seed, 'seed', label);
  const name = readName(input.name, 'v49_muse_block_bridge', label);
  return Object.freeze({ id, maxBlocks, maxErrors, dtClamp, seed, name });
}

/* ════════════════════════════════════════════════════════════════════════
   ③ 생성기 — createMuseBlockBridge(opts)
   ════════════════════════════════════════════════════════════════════════ */
export function createMuseBlockBridge(opts) {
  const label = 'DarkMuseEngineBridgeV49';
  const o = normalizeBridgeOptions(opts);
  const blocks = new Map(); // MODULE_ID → rec (Map 삽입 순서 = 등록 순서 · 위상 정렬 동순위 기준)
  let order = []; // 위상 정렬로 고정된 초기화 순서(부모 → 자식)
  let initialized = false;
  let disposed = false;
  let frame = 0;
  let time = 0;
  let updatesTotal = 0;
  let registrations = 0;
  let rejects = 0;
  let report = null;
  const errors = []; // 최근 maxErrors 건 { frame, moduleId, phase, message }
  let userCtx = Object.freeze({});

  function recordError(rec, phase, e) {
    const message = String((e && e.message) || e).slice(0, 240);
    errors.push(Object.freeze({ frame, moduleId: rec ? rec.id : null, phase, message }));
    while (errors.length > o.maxErrors) errors.shift();
  }
  function quarantine(rec, phase, e) {
    rec.quarantined = true;
    rec.enabled = false;
    rec.errors += 1;
    recordError(rec, phase, e);
  }
  function initBlock(rec) {
    if (rec.initialized || rec.quarantined || rec.disposed) return;
    const blockCtx = Object.freeze({
      bridgeId: o.id, moduleId: rec.id, version: rec.version, kind: rec.kind,
      frame, time, seed: o.seed, deterministic: true, input: userCtx,
    });
    try {
      const st = rec.def.init(blockCtx);
      if (rec.kind === 'lifecycle') {
        const initial = st === undefined ? {} : st;
        snapshotPlain(initial, label + '.init', 0);
        rec.state = initial;
      }
      rec.initialized = true;
      rec.lastResult = rec.kind === 'lifecycle' ? deepFreeze(snapshotPlain(rec.state, label + '.state', 0)) : null;
    } catch (e) {
      quarantine(rec, 'init', e);
    }
  }
  function init(ctx) {
    if (disposed) return Object.freeze({ ok: false, reason: 'disposed', initialized: false, blocks: 0, failed: 0, errors: errors.length });
    if (!initialized) {
      try {
        const snap = ctx === undefined || ctx === null ? {} : snapshotPlain(ctx, label + '.init(ctx)', 0);
        userCtx = deepFreeze(snap);
        initialized = true;
      } catch (e) {
        rejects += 1;
        return Object.freeze({ ok: false, reason: 'invalid-ctx', initialized: false, blocks: blocks.size, failed: 0, errors: errors.length });
      }
    }
    let failed = 0;
    for (const id of order) {
      const rec = blocks.get(id);
      if (!rec) continue;
      const wasInit = rec.initialized;
      initBlock(rec);
      if (!wasInit && rec.quarantined) failed += 1;
    }
    return Object.freeze({ ok: failed === 0, initialized: true, blocks: blocks.size, failed, errors: errors.length });
  }
  function register(def) {
    if (disposed) throw new Error(label + ': dispose 된 브리지에는 등록할 수 없습니다');
    let c;
    try { c = validateModuleContract(def); } catch (e) { rejects += 1; throw e; }
    if (blocks.has(c.MODULE_ID)) { rejects += 1; throw new Error(label + ': 중복 MODULE_ID ' + c.MODULE_ID); }
    if (blocks.size >= o.maxBlocks) { rejects += 1; throw new RangeError(label + ': 최대 블록 수 ' + o.maxBlocks + ' 초과'); }
    for (const dep of c.deps) {
      if (!blocks.has(dep)) { rejects += 1; throw new Error(label + ': 미등록 의존성 ' + dep + ' (← ' + c.MODULE_ID + ')'); }
    }
    const entries = [];
    for (const r of blocks.values()) entries.push({ MODULE_ID: r.id, deps: r.deps });
    entries.push({ MODULE_ID: c.MODULE_ID, deps: c.deps });
    let nextOrder;
    try { nextOrder = resolveBlockInitOrder(entries); } catch (e) { rejects += 1; throw e; }
    const rec = {
      id: c.MODULE_ID, version: c.MODULE_VERSION, kind: c.kind, def, deps: c.deps,
      initialized: false, enabled: true, quarantined: false, disposed: false,
      state: undefined, lastResult: null, updates: 0, errors: 0,
    };
    blocks.set(rec.id, rec);
    order = Array.from(nextOrder);
    registrations += 1;
    if (initialized) initBlock(rec);
    return Object.freeze({ ok: !rec.quarantined, moduleId: rec.id, kind: rec.kind, version: rec.version, deps: rec.deps });
  }
  function disposeBlock(rec) {
    if (rec.disposed) return true;
    rec.disposed = true;
    try {
      rec.def.dispose();
      return true;
    } catch (e) {
      rec.errors += 1;
      recordError(rec, 'dispose', e);
      return false;
    }
  }
  function unregister(id) {
    if (disposed) return false;
    const rec = blocks.get(id);
    if (!rec) return false;
    for (const r of blocks.values()) {
      if (r.id !== id && r.deps.indexOf(id) >= 0) {
        rejects += 1;
        recordError(rec, 'unregister', new Error(label + ': 의존 블록 ' + r.id + ' 이(가) 남아 있어 ' + id + ' 을(를) 해제할 수 없습니다'));
        return false;
      }
    }
    disposeBlock(rec);
    blocks.delete(id);
    const remaining = [];
    for (const r of blocks.values()) remaining.push({ MODULE_ID: r.id, deps: r.deps });
    order = Array.from(resolveBlockInitOrder(remaining));
    return true;
  }
  function update(dt, state) {
    if (disposed) return Object.freeze({ ok: false, reason: 'disposed', frame, time, dt: 0, dtClamped: false, results: Object.freeze({}), ran: 0, errors: errors.length });
    if (!initialized) init();
    if (!isFiniteNum(dt) || dt < 0) {
      rejects += 1;
      return Object.freeze({ ok: false, reason: 'invalid-dt', frame, time, dt: 0, dtClamped: false, results: Object.freeze({}), ran: 0, errors: errors.length });
    }
    const dtClamped = dt > o.dtClamp;
    const step = Math.min(dt, o.dtClamp);
    let inputSnap = null;
    if (state !== undefined) {
      try { inputSnap = deepFreeze(snapshotPlain(state, label + '.update(state)', 0)); }
      catch (e) {
        rejects += 1;
        return Object.freeze({ ok: false, reason: 'invalid-state', frame, time, dt: 0, dtClamped: false, results: Object.freeze({}), ran: 0, errors: errors.length });
      }
    }
    const nextFrame = frame + 1;
    const nextTime = time + step;
    const results = {};
    let ran = 0;
    for (const id of order) {
      const rec = blocks.get(id);
      if (!rec || rec.disposed || rec.quarantined || !rec.enabled) continue;
      if (!rec.initialized) { initBlock(rec); if (rec.quarantined) continue; }
      try {
        if (rec.kind === 'pure') {
          const frameSnapshot = deepFreeze({ frame: nextFrame, time: nextTime, dt: step, seed: o.seed, input: inputSnap });
          const out = rec.def.update(step, frameSnapshot);
          if (out === undefined) throw new TypeError('pure 블록은 결과 스냅샷을 반환해야 합니다');
          const snap = deepFreeze(snapshotPlain(out, label + '.pure', 0));
          rec.lastResult = snap;
          results[id] = snap;
        } else {
          const out = rec.def.update(step, rec.state);
          if (out !== undefined) {
            snapshotPlain(out, label + '.lifecycle', 0);
            rec.state = out;
          }
          const snap = deepFreeze(snapshotPlain(rec.state === undefined ? {} : rec.state, label + '.state', 0));
          rec.lastResult = snap;
          results[id] = snap;
        }
        rec.updates += 1;
        ran += 1;
        updatesTotal += 1;
      } catch (e) {
        quarantine(rec, 'update', e);
      }
    }
    frame = nextFrame;
    time = nextTime;
    return Object.freeze({ ok: true, frame, time, dt: step, dtClamped, results: deepFreeze(results), ran, errors: errors.length });
  }
  function has(id) { return blocks.has(id); }
  function list() { return Object.freeze(order.slice()); }
  function getInitOrder() { return Object.freeze(order.slice()); }
  function getShutdownOrder() { return Object.freeze(order.slice().reverse()); }
  function setEnabled(id, flag) {
    if (disposed || typeof flag !== 'boolean') return false;
    const rec = blocks.get(id);
    if (!rec || rec.quarantined || rec.disposed) return false;
    rec.enabled = flag;
    return true;
  }
  function getBlock(id) {
    const rec = blocks.get(id);
    if (!rec) return null;
    return Object.freeze({
      moduleId: rec.id, version: rec.version, kind: rec.kind, deps: rec.deps, initialized: rec.initialized, enabled: rec.enabled,
      quarantined: rec.quarantined, disposed: rec.disposed, updates: rec.updates, errors: rec.errors, lastResult: rec.lastResult,
    });
  }
  function getErrors() { return Object.freeze(errors.slice()); }
  function getState() {
    const quarantined = [];
    let active = 0;
    for (const id of order) {
      const rec = blocks.get(id);
      if (!rec) continue;
      if (rec.quarantined) quarantined.push(id);
      else if (rec.enabled && !rec.disposed) active += 1;
    }
    return Object.freeze({
      id: o.id, name: o.name, initialized, disposed, frame, time, blocks: blocks.size, active,
      quarantined: Object.freeze(quarantined), errors: errors.length, maxBlocks: o.maxBlocks, dtClamp: o.dtClamp,
    });
  }
  function getStats() {
    return Object.freeze({
      frames: frame, updates: updatesTotal, registrations, rejects, errors: errors.length, maxErrors: o.maxErrors,
      blocks: blocks.size, maxBlocks: o.maxBlocks, dtClamp: o.dtClamp, seed: o.seed, disposed,
    });
  }
  function dispose() {
    if (report) return report;
    const initOrder = order.slice();
    const planned = initOrder.slice().reverse();
    const depsById = new Map();
    for (const id of initOrder) {
      const r = blocks.get(id);
      if (r) depsById.set(id, r.deps);
    }
    const check = validateInitShutdownOrder(initOrder, planned, depsById);
    if (!check.ok) {
      for (const e of check.errors) {
        errors.push(Object.freeze({ frame, moduleId: e.moduleId, phase: 'dispose-order', message: String(e.message).slice(0, 240) }));
      }
      while (errors.length > o.maxErrors) errors.shift();
      disposed = true;
      report = Object.freeze({
        disposed: true, kind: 'dark_muse_engine_bridge', id: o.id, blocks: 0, errors: check.errors.length,
        frames: frame, updates: updatesTotal, initOrder: Object.freeze(initOrder), shutdownOrder: Object.freeze([]), orderValid: false,
      });
      return report;
    }
    let disposedBlocks = 0;
    let disposeErrors = 0;
    const executed = [];
    for (const id of planned) {
      const rec = blocks.get(id);
      if (!rec) continue;
      executed.push(id);
      if (!rec.disposed) {
        if (disposeBlock(rec)) disposedBlocks += 1;
        else disposeErrors += 1;
      }
    }
    disposed = true;
    report = Object.freeze({
      disposed: true, kind: 'dark_muse_engine_bridge', id: o.id, blocks: disposedBlocks,
      errors: disposeErrors, frames: frame, updates: updatesTotal,
      initOrder: Object.freeze(initOrder), shutdownOrder: Object.freeze(executed), orderValid: true,
    });
    return report;
  }

  return {
    MODULE_ID: BRIDGE_ID, MODULE_VERSION: BRIDGE_VERSION, kind: 'lifecycle',
    name: o.name, options: o,
    init, update, dispose, register, registerBlock: register, unregister, has, list, getInitOrder, getShutdownOrder,
    setEnabled, getBlock, getErrors, getState, getStats,
    get stats() { return getStats(); },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const DungeonDustMotesLightV49 = Object.freeze({
  id: 'DungeonDustMotesLightV49', create: createDustMotesLight,
  defaults: DUST_DEFAULTS, ranges: DUST_RANGES, presets: DUST_PRESETS,
  uniformNames: DUST_UNIFORM_NAMES, moteUniformNames: DUST_MOTE_UNIFORM_NAMES, allUniformNames: DUST_ALL_UNIFORM_NAMES,
  shaderSources: DUST_SHADER_SOURCES, programKey: 'v49-dust-motes-light-1',
});
export const CombatHitStopKnockbackV49 = Object.freeze({
  id: 'CombatHitStopKnockbackV49', create: createCombatHitFeel,
  defaults: HITFEEL_DEFAULTS, ranges: HITFEEL_RANGES, presets: HITFEEL_PRESETS,
  uniformNames: RIM_UNIFORM_NAMES, shaderSources: RIM_SHADER_SOURCES,
  patchKey: RIM_PATCH_KEY, programKey: RIM_PROGRAM_KEY, hitStopMinMs: HITSTOP_MIN_MS, hitStopMaxMs: HITSTOP_MAX_MS,
});
export const DarkMuseEngineBridgeV49 = Object.freeze({
  id: 'DarkMuseEngineBridgeV49', create: createMuseBlockBridge, bridgeId: BRIDGE_ID, bridgeVersion: BRIDGE_VERSION,
  kinds: BRIDGE_KINDS, ranges: BRIDGE_RANGES, contractKeys: BRIDGE_CONTRACT_KEYS,
  resolveBlockInitOrder, validateInitShutdownOrder,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION,
  DUST_PRESETS, DUST_DEFAULTS, DUST_RANGES, DUST_UNIFORM_NAMES, DUST_MOTE_UNIFORM_NAMES, DUST_ALL_UNIFORM_NAMES, DUST_SHADER_SOURCES,
  DUST_SHAFT_VERTEX_SHADER, DUST_SHAFT_FRAGMENT_SHADER, DUST_MOTE_VERTEX_SHADER, DUST_MOTE_FRAGMENT_SHADER,
  HITFEEL_PRESETS, HITFEEL_DEFAULTS, HITFEEL_RANGES, RIM_UNIFORM_NAMES, RIM_SHADER_SOURCES, RIM_PATCH_KEY, RIM_PROGRAM_KEY,
  HITSTOP_MIN_MS, HITSTOP_MAX_MS,
  BRIDGE_ID, BRIDGE_VERSION, BRIDGE_KINDS, BRIDGE_RANGES, BRIDGE_CONTRACT_KEYS,
  DungeonDustMotesLightV49, CombatHitStopKnockbackV49, DarkMuseEngineBridgeV49,
  createDustMotesLight, createCombatHitFeel, createMuseBlockBridge,
  normalizeDustOptions, normalizeHitFeelOptions, normalizeBridgeOptions,
  normalizeShaftPlacementSpec, normalizeMoteFieldSpec,
  dustHashCPU, dustNoiseCPU, dustFbmCPU, dustShaftAlphaCPU, dustMoteSeedCPU, dustMoteCPU, buildMoteField,
  hitStopResolveMsCPU, hitStopRequestCPU, hitStopStepCPU, knockbackNormalizeDir, knockbackImpulseCPU, knockbackStepCPU, injectRimFragment,
  validateModuleContract, defineBridgeBlock, snapshotPlain, deepFreeze,
  resolveBlockInitOrder, validateInitShutdownOrder,
});
export default DEFAULT_EXPORT;
