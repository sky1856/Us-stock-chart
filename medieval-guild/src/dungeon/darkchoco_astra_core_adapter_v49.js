// darkchoco_astra_core_adapter_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.18 (차기 20탄)
//   「ASTRA 공통 코어(#501 셰이더 레지스트리 · #506 씬 상태 소유권 · #507 프레임 작업 스케줄러) ↔ 다크초코 v4.9 실전 어댑터」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~19탄/모바일/astra 코어 파일 무수정 ·
// import 없는(Three.js · 레지스트리 · 스케줄러를 인자로 주입받는) 독립 어댑터 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(추가 0MB) · RenderTarget 0 · 라이트 추가 0 · 드로우콜 추가 0 · Math.random 없음 · DOM 없음 · 결정론.
//
//  이 모듈은 새 렌더러/이펙트가 아니라, main 에 병합된 ASTRA 코어 3종의 계약 위에서 v4.9 모듈들을
//  안전하게 연결하는 «접착제» 다.  코어 인스턴스는 호주가 하나씩 만들어 주입한다:
//    · #501 astra_shader_patch_registry_v49.js  → createShaderPatchRegistry(THREE)
//    · #506 astra_scene_state_ownership_v49.js  → createSceneStateOwnership()
//    · #507 astra_frame_work_scheduler_v49.js   → createFrameWorkScheduler({ now, ... })
//
//  ■ ① AstraShaderAdapter — createAstraShaderAdapter(THREE, registry, opts)
//    · #501 레지스트리에 v4.9 onBeforeCompile 이펙트(눈/모래/재 #499 · 커스틱스 #497 · 글린트 #490 · 버프 아우라 #476 등)를
//      «표준 슬롯 + 표준 우선순위(priority)» 로 등록(attach)/탈부착(detach/release) 한다.
//    · 표준 슬롯(SHADER_SLOT_PRESETS · 낮은 priority 가 먼저 적용):
//        slope    100 — 상향 법선 덮임(#499 SnowSandSlopeOverlay: 눈/모래/재) — injectSlopeVertex/Fragment · uSnow*
//        caustics 200 — 물 커스틱스(#497 WaterCausticsGround) — injectCausticsVertex/Fragment · uCaust*
//        glint    300 — 갑옷/보석 글린트(#490 HeroArmorGemGlint) — injectGlintVertex/Fragment · uGlint*
//        aura     400 — 캐릭터 버프 오라(#476 CharacterBuffAuraRim) — injectAuraRimFragment · uAura*
//        custom   500 — 기타(기본 슬롯)
//    · 이펙트 디스크립터 { id, slot?, priority?, programKey, injectVertex?, injectFragment?, uniforms?, uniformNames?, effect?, seek? }
//      또는 이미 정의한 effect id(문자열)로 attach(target, specOrId) → 재질/객체/배열 대상.  대상 전 재질에 부분 실패 없이(원자적) 등록.
//    · apply(shader) 는 주입 함수를 그대로 호출하고 uniform «객체 참조» 를 shader.uniforms 에 연결한다 →
//      이펙트 매니저(예: createSlopeOverlay().uniforms)가 값을 갱신하면 컴파일된 셰이더에도 즉시 반영된다.
//    · seek(t): 등록된 각 이펙트의 effect.seek(t)(또는 spec.seek(t))를 호출하고, 별도 uniform 백을 쓰는 경우
//      effect.uniforms → 어댑터 uniform 객체로 수치를 복사 동기화한다(uniformsSynced 반환).  결정론 타임라인/프리뷰용.
//    · detach(target, id?) · release(lease) · dispose() 는 #501 handle.release() 로 정확히 원복한다.
//      타 레지스트리 소유 훅 충돌/컴파일 중 release 거부(handle.release() === false)는 blocked 로 집계하고 상태를 보존한다.
//
//  ■ ② AstraSceneStateAdapter — createAstraSceneStateAdapter(ownershipRegistry, opts)
//    · #506 소유권 레지스트리 위에서 안개(Fog/FogExp2) · 하늘(background THREE.Color) · 키라이트(keyLight) «독점 등록» 을 관리한다.
//    · resolveAtmosphereTargets(target) 는 #504 BossPhaseAtmosphereV49.attach 와 같은 규칙으로 대상을 해석한다:
//        Object3D(Scene)  → scene.fog · scene.background(isColor) · (keyLight 없음)
//        { scene?, fog?, sky?, keyLight?|light? } → 지정 값 우선(없으면 scene 에서 해석)
//      대상 집합은 #506 atmosphereTargets 와 동일하게 fog, fog.color, sky, keyLight, keyLight.color 를 중복 제거해 나열한다.
//    · claimAtmosphere(ownerId, target) — 대상 해석 후 registry.claim(ownerId, targets) 원자적 1회 클레임.
//    · attachAtmosphere(ownerId, manager, target) — 클레임 성공 «후에만» manager.attach(target) 호출.
//        · 다른 관리자(예: 두 번째 BossPhaseAtmosphereV49 · 날씨)가 이미 소유 중이면 manager 를 건드리지 않고
//          { ok:false, reason:'busy', conflictOwnerId } 반환 → 다중 관리자 충돌을 원천 차단.
//        · attach 실패 시 manager.detach() 로 부분 변경을 원복하고 클레임을 반납한다. 원복 확인이 안 되면(#506 계약대로)
//          클레임을 격리(quarantined) 상태로 유지하고 성공으로 보지 않는다.
//    · lease.release() → registry handle.release(() => manager.detach() === true).  원복 확인 실패 시 restore-failed 로 격리.
//    · claimRaw / claim 의 일반 목표도 같은 lease 규칙(명시적 restore 콜백 필수)으로 다룬다.
//    · ownerOf · whoOwnsAtmosphere · inspect · dispose(모든 lease 해제 시도 후 registry.close()).
//
//  ■ ③ AstraFrameBudgetAdapter — createAstraFrameBudgetAdapter(scheduler, opts)
//    · #507 협력적 프레임 작업 스케줄러에 v4.9 셰이더 프리워밍(#476 createShaderPrewarm.tickFrame)과
//      백그라운드 작업 조각을 안전하게 등록한다.  작업은 한 프레임에 1조각/1잡으로 «순차» 실행되고,
//      호스트가 넘긴 예산에서 reserveMs 를 뺀 안전 예산 안에서만 돌아간다(초과 시 overrun 보고는 #507 그대로).
//    · submitPrewarm(prewarm, { id?, priority?, estimateMs?, deps? }) — prewarm.tickFrame() 1회/프레임.
//        · 프리워밍 오류(getStats().errors 증가)는 잡 실패로 전파 → 의존 잡들은 #507 이 blocked 처리.
//        · queues 완료(complete)일 때만 done:true.  dispose 된 프리워머는 실패 처리.
//        · 지원 스케줄러에서는 수락 응답의 isRetired()로 해당 등록 건의 슬롯 반환 여부를 조회할 수 있다.
//    · submitSlice(id, run, { estimateMs?, priority?, deps? }) — 스케줄러 run 계약({done, nextEstimateMs?}) 그대로.
//    · submitStep(id, fn, { estimateMs?, priority?, deps? }) — 한 조각씩 실행하는 백그라운드 작업 편의 래퍼
//        (fn(info) 가 true 반환 시 완료, {done} 객체 반환도 허용).
//    · runFrame({ budgetMs?, reserveMs?, maxSlices? }) — 안전 예산 = max(0, budgetMs - reserveMs) 로 scheduler.runFrame 호출.
//    · cancel · forget · pending · inspect · dispose(진행 중 잡 취소 — 스케줄러 자체는 닫지 않음).
//    · 잡 id 는 idPrefix(기본 'v49:') 를 붙여 공용 스케줄러의 다른 잡과 충돌하지 않게 한다(의존 id 도 같은 규칙으로 접두).
//
//  ■ ④ 통합 메타: BLOCK_META { kind:'lifecycle', deps: ADAPTER_DEPENDENCY_IDS(#501 셰이더 레지스트리 · #506 씬 소유권 · #507 프레임 스케줄러) } ·
//      BUDGET_META(추가 드로우콜/텍스처/라이트 0 등). dispose 이후 «동작» 메서드는 모두 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 를 반환한다
//      (MUSE REVIEW #7936312505 반영: deps 정합 · dispose 호출 규약 통일).
//
//  ■ 검증: qa/test_darkchoco_v49_part20.js (실제 r147 three.min.js + main 의 astra_*.js 코어 연동 계약 테스트) ·
//          qa/v49_part20_preview.html + qa/smoke_darkchoco_v49_part20.py (Playwright WebGL2 실렌더 스모크) ·
//          python3 qa/lint_modules.py.
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_astra_core_adapter_v49';
export const MODULE_VERSION = '49.18.0';

export const ASTRA_CORE_IDS = Object.freeze({
  shaderRegistry: 'astra_shader_patch_registry_v49',
  sceneStateOwnership: 'astra_scene_state_ownership_v49',
  frameWorkScheduler: 'astra_frame_work_scheduler_v49',
});
export const ADAPTER_DEPENDENCY_IDS = Object.freeze([
  ASTRA_CORE_IDS.shaderRegistry, ASTRA_CORE_IDS.sceneStateOwnership, ASTRA_CORE_IDS.frameWorkScheduler,
]);
/** dispose 이후 「동작」 메서드가 공통으로 반환하는 동결 결과(다크초코 아스트라 어댑터 5종 공통 규약). */
export const DISPOSED_RESULT = Object.freeze({ ok: false, reason: 'disposed' });

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸 (v4.9 모듈 규격과 동일 — fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const round4 = (v) => Math.round(v * 10000) / 10000;
const errMessage = (e) => String(e && e.message !== undefined ? e.message : e).slice(0, 240);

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
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
function readIdString(v, name, label) {
  if (typeof v !== 'string' || !v.trim().length || v.length > 96) throw new TypeError(label + ': ' + name + ' 는 1~96자 문자열이어야 합니다');
  return v;
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① AstraShaderAdapter — #501 셰이더 패치 레지스트리 위 v4.9 onBeforeCompile 이펙트 어댑터
   ════════════════════════════════════════════════════════════════════════ */
/** 표준 셰이더 슬롯 — 낮은 priority 가 먼저 적용된다(동일 priority 는 #501 이 id 사전순으로 정렬). */
export const SHADER_SLOT_PRESETS = Object.freeze({
  slope: Object.freeze({ slot: 'slope', priority: 100, note: '#499 SnowSandSlopeOverlayV49 — 눈/모래/재 덮임 (uSnow*)' }),
  caustics: Object.freeze({ slot: 'caustics', priority: 200, note: '#497 WaterCausticsGroundV49 — 물 커스틱스 (uCaust*)' }),
  glint: Object.freeze({ slot: 'glint', priority: 300, note: '#490 HeroArmorGemGlintV49 — 갑옷/보석 글린트 (uGlint*)' }),
  aura: Object.freeze({ slot: 'aura', priority: 400, note: '#476 CharacterBuffAuraRimV49 — 버프 아우라 (uAura*)' }),
  custom: Object.freeze({ slot: 'custom', priority: 500, note: '기타 이펙트 기본 슬롯' }),
});
export const SHADER_SLOT_NAMES = Object.freeze(Object.keys(SHADER_SLOT_PRESETS));
export const SHADER_PRIORITY_RANGE = Object.freeze([-1000, 1000]);
export const SHADER_SPEC_KEYS = Object.freeze([
  'id', 'slot', 'priority', 'programKey', 'injectVertex', 'injectFragment', 'uniforms', 'uniformNames', 'effect', 'seek', 'meta',
]);
export const SHADER_ADAPTER_OPTION_KEYS = Object.freeze(['name']);
/** 표준 슬롯 기본 priority 조회. 알 수 없는 슬롯은 null. */
export function shaderSlotPriority(slot) {
  if (typeof slot !== 'string' || !hasOwn(SHADER_SLOT_PRESETS, slot)) return null;
  return SHADER_SLOT_PRESETS[slot].priority;
}
/** uniform 값 동기화(수치 대입 · Vector4/Color 등은 copy, 그 외는 값 대입). */
function copyUniformValue(dst, src) {
  if (!dst || !src) return false;
  const sv = src.value;
  const dv = dst.value;
  if (sv && typeof sv === 'object' && dv && typeof dv === 'object' && typeof dv.copy === 'function' && typeof sv.clone === 'function') {
    dv.copy(sv);
    return true;
  }
  dst.value = sv && typeof sv === 'object' && typeof sv.clone === 'function' ? sv.clone() : sv;
  return true;
}
/** v4.9 이펙트 디스크립터 정규화 — fail-closed. */
export function normalizeShaderEffectSpec(spec, label) {
  const lbl = label || 'astraShaderAdapter.spec';
  const s = assertOptionKeys(spec, SHADER_SPEC_KEYS, lbl);
  if (!isPlainObject(s)) throw new TypeError(lbl + ': 이펙트 스펙 객체가 필요합니다');
  const id = readIdString(s.id, 'id', lbl);
  const slot = s.slot === undefined ? 'custom' : s.slot;
  if (typeof slot !== 'string' || !hasOwn(SHADER_SLOT_PRESETS, slot)) throw new TypeError(lbl + ': 알 수 없는 slot ' + String(slot));
  const priority = s.priority === undefined ? SHADER_SLOT_PRESETS[slot].priority : readIntRange(s.priority, SHADER_PRIORITY_RANGE, 'priority', lbl);
  const programKey = readIdString(s.programKey, 'programKey', lbl);
  if (s.injectVertex !== undefined && typeof s.injectVertex !== 'function') throw new TypeError(lbl + ': injectVertex 는 함수여야 합니다');
  if (s.injectFragment !== undefined && typeof s.injectFragment !== 'function') throw new TypeError(lbl + ': injectFragment 는 함수여야 합니다');
  if (typeof s.injectVertex !== 'function' && typeof s.injectFragment !== 'function') throw new TypeError(lbl + ': injectVertex 또는 injectFragment 가 필요합니다');
  if (s.effect !== undefined && (!s.effect || typeof s.effect !== 'object')) throw new TypeError(lbl + ': effect 는 매니저 객체여야 합니다');
  if (s.seek !== undefined && typeof s.seek !== 'function') throw new TypeError(lbl + ': seek 는 함수여야 합니다');
  const effect = s.effect || null;
  let uniforms = s.uniforms;
  if (uniforms === undefined && effect && effect.uniforms !== undefined) uniforms = effect.uniforms;
  if (uniforms !== undefined && (!isPlainObject(uniforms))) throw new TypeError(lbl + ': uniforms 는 객체여야 합니다');
  let uniformNames = s.uniformNames;
  if (uniformNames === undefined) uniformNames = uniforms ? Object.keys(uniforms) : [];
  if (!Array.isArray(uniformNames) || uniformNames.some((n) => typeof n !== 'string' || !n.length)) throw new TypeError(lbl + ': uniformNames 는 문자열 배열이어야 합니다');
  if (new Set(uniformNames).size !== uniformNames.length) throw new TypeError(lbl + ': uniformNames 중복');
  if (uniforms) {
    for (const n of uniformNames) {
      const u = uniforms[n];
      if (!u || typeof u !== 'object' || !hasOwn(u, 'value')) throw new TypeError(lbl + ': uniforms[' + n + '] 이 없거나 {value} 형태가 아닙니다');
    }
  } else if (uniformNames.length) {
    throw new TypeError(lbl + ': uniformNames 가 있는데 uniforms 가 없습니다');
  }
  if (s.meta !== undefined && !isPlainObject(s.meta)) throw new TypeError(lbl + ': meta 는 객체여야 합니다');
  return Object.freeze({
    id, slot, priority, programKey,
    injectVertex: s.injectVertex || null,
    injectFragment: s.injectFragment || null,
    uniforms: uniforms || null,
    uniformNames: Object.freeze(uniformNames.slice()),
    effect, seek: s.seek || null,
    meta: s.meta ? Object.freeze(Object.assign({}, s.meta)) : null,
  });
}
function collectTargetMaterials(target, out) {
  if (!target) return;
  if (Array.isArray(target)) { for (const t of target) collectTargetMaterials(t, out); return; }
  if (target.isMaterial === true) { out.push(target); return; }
  if (target.isObject3D === true && typeof target.traverse === 'function') {
    target.traverse((node) => {
      if (!node || !node.material) return;
      if (Array.isArray(node.material)) { for (const m of node.material) if (m) out.push(m); }
      else out.push(node.material);
    });
  }
}
function validateRegistry(registry, label) {
  if (!registry || typeof registry !== 'object') throw new TypeError(label + ': #501 레지스트리(createShaderPatchRegistry 결과)가 필요합니다');
  for (const k of ['register', 'inspect', 'stats']) {
    if (typeof registry[k] !== 'function') throw new TypeError(label + ': 레지스트리에 ' + k + '() 가 없습니다');
  }
  return registry;
}

/**
 * #501 셰이더 패치 레지스트리 위에서 v4.9 onBeforeCompile 이펙트를 표준 슬롯/우선순위로 등록·탈부착한다.
 * @param {object} THREE Three.js r147 (three.min.js) — 재질 판별에만 사용
 * @param {object} registry createShaderPatchRegistry(THREE) 인스턴스
 * @param {object} [opts] { name? }
 */
export function createAstraShaderAdapter(THREE, registry, opts) {
  const label = 'darkchoco_astra_core_adapter_v49.createAstraShaderAdapter';
  assertThree(THREE, ['Material'], label);
  if (!THREE.Material || typeof THREE.Material.prototype.customProgramCacheKey !== 'function') throw new TypeError(label + ': THREE.Material.customProgramCacheKey 가 필요합니다');
  validateRegistry(registry, label);
  const o = assertOptionKeys(opts, SHADER_ADAPTER_OPTION_KEYS, label);
  const state = { name: readName(o.name, 'v49_astra_shader_adapter', label), disposed: false };

  const definitions = new Map(); // effectId → normalized def(+ counters)
  const materialRecords = new Map(); // material → Map<effectId, entry>
  const leases = new Set(); // active lease records
  const reattachEpoch = new WeakMap(); // material → 탈부착 횟수(r147 캐시 프로그램의 스테일 uniformsList 회피)
  let registrations = 0, releases = 0, applies = 0, blocked = 0, seeks = 0, uniformsSynced = 0;
  let lastSeek = null;
  let report = null;

  function getOrDefine(specOrId) {
    if (typeof specOrId === 'string') {
      const def = definitions.get(specOrId);
      if (!def) throw new TypeError(label + '.attach: 정의되지 않은 이펙트 id "' + specOrId + '"');
      return def;
    }
    const norm = normalizeShaderEffectSpec(specOrId, label + '.attach');
    const existing = definitions.get(norm.id);
    if (existing) {
      if (existing.slot !== norm.slot || existing.priority !== norm.priority || existing.programKey !== norm.programKey) {
        throw new Error(label + ': 같은 id "' + norm.id + '" 의 정의가 다릅니다 (slot/priority/programKey)');
      }
      return existing;
    }
    const def = Object.assign({}, norm, { applies: 0, createdAt: registrations });
    definitions.set(def.id, def);
    return def;
  }

  function resolveUniformBag(def) {
    if (def.uniforms) return def.uniforms;
    if (def.effect && def.effect.uniforms && typeof def.effect.uniforms === 'object') return def.effect.uniforms;
    return null;
  }
  function makePatchSpec(def, material) {
    // r147 은 onBeforeCompile 이전에 컴파일된 프로그램 키가 다시 나오면 onBeforeCompile 을 건너뛰고
    // 그때의 uniformsList 를 재사용한다(→ 재부착 후 추가 uniform 이 업로드되지 않음).
    // 탈부착 이력이 있는 재질은 programKey 뒤에 epoch 를 붙여 새 programKey 로 재컴파일시킨다.
    const epoch = reattachEpoch.get(material) || 0;
    const programKey = epoch > 0 ? (def.programKey + '#r' + epoch) : def.programKey;
    return {
      id: def.id,
      programKey,
      priority: def.priority,
      apply(shader) {
        if (!shader || typeof shader !== 'object') return;
        if (def.injectVertex && typeof shader.vertexShader === 'string') shader.vertexShader = def.injectVertex(shader.vertexShader);
        if (def.injectFragment && typeof shader.fragmentShader === 'string') shader.fragmentShader = def.injectFragment(shader.fragmentShader);
        if (!shader.uniforms) shader.uniforms = {};
        const bag = resolveUniformBag(def);
        if (bag) {
          for (const n of def.uniformNames) if (bag[n]) shader.uniforms[n] = bag[n];
        }
        def.applies += 1;
        applies += 1;
      },
    };
  }
  function releaseEntry(entry) {
    if (!entry || entry.released) return true;
    const ok = entry.handle.release();
    if (!ok) { blocked += 1; return false; }
    entry.released = true;
    releases += 1;
    reattachEpoch.set(entry.material, (reattachEpoch.get(entry.material) || 0) + 1);
    const map = materialRecords.get(entry.material);
    if (map && map.get(entry.effectId) === entry) {
      map.delete(entry.effectId);
      if (!map.size) materialRecords.delete(entry.material);
    }
    if (entry.lease) {
      entry.lease.activeEntries -= 1;
      if (entry.lease.activeEntries <= 0 && !entry.lease.released) {
        entry.lease.released = true;
        leases.delete(entry.lease);
      }
    }
    return true;
  }
  function releaseLease(rec) {
    if (!rec || rec.released) return true;
    let all = true;
    for (const e of rec.entries.slice()) {
      if (!releaseEntry(e)) all = false;
    }
    if (all) { rec.released = true; leases.delete(rec); }
    return all;
  }
  function frozenLease(rec) {
    return Object.freeze({
      ok: true, id: rec.id, slot: rec.slot, priority: rec.priority, programKey: rec.programKey,
      get materialCount() { return rec.entries.filter((e) => !e.released).length; },
      get released() { return rec.released; },
      release() { return releaseLease(rec); },
    });
  }
  function syncUniforms(def) {
    const srcBag = (def.effect && def.effect.uniforms && typeof def.effect.uniforms === 'object') ? def.effect.uniforms : def.uniforms;
    if (!srcBag) return 0;
    let n = 0;
    for (const name of def.uniformNames) {
      if (def.uniforms && def.uniforms !== srcBag && def.uniforms[name] && srcBag[name]) {
        if (copyUniformValue(def.uniforms[name], srcBag[name])) { n += 1; uniformsSynced += 1; }
      } else if (srcBag[name]) {
        n += 1;
      }
    }
    return n;
  }

  /** 이펙트 디스크립터를 미리 정의(등록)한다. 중복 id 는 Error. */
  function define(spec) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed' });
    const norm = normalizeShaderEffectSpec(spec, label + '.define');
    if (definitions.has(norm.id)) throw new Error(label + '.define: 중복 이펙트 id ' + norm.id);
    const def = Object.assign({}, norm, { applies: 0 });
    definitions.set(def.id, def);
    return Object.freeze({ ok: true, id: def.id, slot: def.slot, priority: def.priority, programKey: def.programKey, uniformNames: def.uniformNames });
  }

  /**
   * 대상(재질 | 재질 배열 | Object3D | 배열)의 모든 재질에 이펙트를 원자적으로 등록한다.
   * @returns 동결된 lease({ ok, id, slot, priority, programKey, materialCount, release() }) 또는 { ok:false, reason }
   */
  function attach(target, specOrId) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', id: null });
    const def = getOrDefine(specOrId);
    const mats = [];
    collectTargetMaterials(target, mats);
    const uniqueMats = [...new Set(mats)].filter((m) => m && m.isMaterial === true);
    if (!uniqueMats.length) return Object.freeze({ ok: false, reason: 'no-materials', id: def.id });
    // 원자성 사전 점검 — 같은 재질에 같은 id 가 이미 있으면 아무것도 건드리지 않는다.
    for (let i = 0; i < uniqueMats.length; i++) {
      const m = uniqueMats[i];
      const own = materialRecords.get(m);
      if ((own && own.has(def.id)) || registry.inspect(m).ids.indexOf(def.id) >= 0) {
        blocked += 1;
        return Object.freeze({ ok: false, reason: 'duplicate', id: def.id, materialIndex: i });
      }
    }
    const rec = { id: def.id, slot: def.slot, priority: def.priority, programKey: def.programKey, entries: [], activeEntries: 0, released: false, def };
    const created = [];
    try {
      for (const m of uniqueMats) {
        const handle = registry.register(m, makePatchSpec(def, m));
        const entry = { effectId: def.id, material: m, handle, released: false, lease: rec };
        created.push(entry);
        let map = materialRecords.get(m);
        if (!map) { map = new Map(); materialRecords.set(m, map); }
        map.set(def.id, entry);
        registrations += 1;
      }
    } catch (e) {
      // 부분 등록 롤백 — 이미 건너온 재질의 패치는 정확히 반납한다.
      for (const entry of created) releaseEntry(entry);
      blocked += 1;
      return Object.freeze({ ok: false, reason: 'conflict', id: def.id, error: errMessage(e) });
    }
    rec.entries = created;
    rec.activeEntries = created.length;
    leases.add(rec);
    return frozenLease(rec);
  }

  /** 대상 재질에서 이펙트(없으면 어댑터가 건 모든 이펙트)를 탈부착한다. 반납 수를 반환. */
  function detach(target, effectId) {
    if (state.disposed) return DISPOSED_RESULT;
    const mats = [];
    collectTargetMaterials(target, mats);
    let removed = 0;
    for (const m of new Set(mats)) {
      const map = materialRecords.get(m);
      if (!map) continue;
      if (effectId === undefined) {
        for (const entry of Array.from(map.values())) if (releaseEntry(entry)) removed += 1;
      } else {
        const entry = map.get(effectId);
        if (entry && releaseEntry(entry)) removed += 1;
      }
    }
    return removed;
  }

  /** 등록된 lease 를 명시적으로 반납. */
  function release(lease) {
    if (!lease || typeof lease.release !== 'function') return false;
    return lease.release();
  }

  /**
   * 모든 등록 이펙트의 seek(t) 를 호출하고 uniform 을 동기화한다(결정론 타임라인).
   * @returns {{ ok:boolean, time:number, effects:number, uniformsSynced:number }}
   */
  function seek(t) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', time: null, effects: 0, uniformsSynced: 0, disposed: true });
    if (!isFiniteNum(t) || t < 0) return Object.freeze({ ok: false, time: null, effects: 0, uniformsSynced: 0 });
    let effects = 0, synced = 0;
    for (const def of definitions.values()) {
      let called = false;
      if (def.effect && typeof def.effect.seek === 'function') { def.effect.seek(t); called = true; }
      else if (def.seek) { def.seek(t); called = true; }
      // 별도 uniform 백을 쓰는 정의(effect.uniforms ↔ spec.uniforms)이면 수치를 복사 동기화한다.
      const n = syncUniforms(def);
      if (called) effects += 1;
      synced += n;
    }
    seeks += 1;
    lastSeek = round4(t);
    return Object.freeze({ ok: true, time: t, effects, uniformsSynced: synced });
  }

  /** 특정 이펙트(또는 전부)의 uniform 수치를 effect.uniforms → 어댑터 uniform 백으로 복사. */
  function syncUniformValues(effectId) {
    if (state.disposed) return DISPOSED_RESULT;
    let n = 0;
    for (const def of definitions.values()) {
      if (effectId !== undefined && def.id !== effectId) continue;
      n += syncUniforms(def);
    }
    return n;
  }

  function stats() {
    let attached = 0;
    for (const map of materialRecords.values()) attached += map.size;
    const reg = registry.stats();
    return Object.freeze({
      definitions: definitions.size, attachedPatches: attached, attachedMaterials: materialRecords.size, activeLeases: leases.size,
      registrations, releases, applies, blocked, seeks, lastSeek, uniformsSynced,
      registryMaterials: reg.materials, registryPatches: reg.patches, disposed: state.disposed,
    });
  }
  function inspect(material) {
    const base = Object.assign({ name: state.name }, stats());
    return Object.freeze(Object.assign(base, {
      slots: SHADER_SLOT_PRESETS,
      effects: Object.freeze([...definitions.values()].map((d) => Object.freeze({ id: d.id, slot: d.slot, priority: d.priority, programKey: d.programKey, uniformNames: d.uniformNames, applies: d.applies }))),
      material: material ? registry.inspect(material) : null,
    }));
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    let released = 0, failed = 0, errors = 0;
    for (const rec of Array.from(leases)) {
      if (releaseLease(rec)) released += 1; else failed += 1;
    }
    // lease 에 안 걸린 잔여 엔트리(방어) 정리
    for (const map of Array.from(materialRecords.values())) {
      for (const entry of Array.from(map.values())) {
        try { if (releaseEntry(entry)) released += 1; else failed += 1; } catch (e) { errors += 1; }
      }
    }
    const reg = registry.stats();
    report = Object.freeze({
      disposed: true, kind: 'astra_shader_adapter', released, failed, errors,
      definitions: definitions.size, remainingPatches: reg.patches, remainingMaterials: reg.materials,
      registrations, releases, applies, blocked, seeks,
    });
    return report;
  }

  return Object.freeze({
    kind: 'astra_shader_adapter', name: state.name,
    slots: SHADER_SLOT_PRESETS, define, attach, detach, release, seek, syncUniformValues,
    stats, inspect, dispose,
    get attachedMaterials() { return materialRecords.size; },
    get disposed() { return state.disposed; },
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② AstraSceneStateAdapter — #506 씬 상태 소유권 위 안개·하늘·키라이트 독점 관리자
   ════════════════════════════════════════════════════════════════════════ */
export const SCENE_ADAPTER_OPTION_KEYS = Object.freeze(['name']);

/** #504 attach 와 같은 규칙으로 대상을 해석하고 #506 atmosphereTargets 와 같은 목표 집합을 만든다. */
export function resolveAtmosphereTargets(target) {
  const label = 'resolveAtmosphereTargets';
  if (!target || typeof target !== 'object') throw new TypeError(label + ': Scene/Object3D 또는 { scene, fog, sky, keyLight } 가 필요합니다');
  let scene = null, fog = null, sky = null, keyLight = null;
  if (target.isObject3D === true) {
    scene = target;
    fog = target.fog || null;
    sky = (target.background && target.background.isColor === true) ? target.background : null;
  } else {
    scene = target.scene || null;
    fog = target.fog !== undefined ? target.fog : (scene ? scene.fog : null);
    sky = target.sky !== undefined ? target.sky : (scene && scene.background && scene.background.isColor === true ? scene.background : null);
    keyLight = target.keyLight || target.light || null;
  }
  if (fog !== null && fog !== undefined) {
    if (typeof fog !== 'object' || !fog.color || typeof fog.color !== 'object') throw new TypeError(label + ': fog 는 .color 를 가진 Fog/FogExp2 여야 합니다');
  } else fog = null;
  if (sky !== null && sky !== undefined) {
    if (typeof sky !== 'object' || sky.isColor !== true) throw new TypeError(label + ': sky 는 THREE.Color 여야 합니다');
  } else sky = null;
  if (keyLight !== null && keyLight !== undefined) {
    if (typeof keyLight !== 'object' || !keyLight.color || typeof keyLight.color !== 'object') throw new TypeError(label + ': keyLight 는 .color 를 가진 THREE.Light 여야 합니다');
  } else keyLight = null;
  const set = new Set();
  for (const [name, t, withColor] of [['fog', fog, true], ['sky', sky, false], ['keyLight', keyLight, true]]) {
    if (t === null) continue;
    set.add(t);
    if (withColor) set.add(t.color);
  }
  return Object.freeze({ scene, fog, sky, keyLight, targets: Object.freeze([...set]) });
}
function validateOwnershipRegistry(ownershipRegistry, label) {
  if (!ownershipRegistry || typeof ownershipRegistry !== 'object') throw new TypeError(label + ': #506 소유권 레지스트리(createSceneStateOwnership 결과)가 필요합니다');
  for (const k of ['claim', 'inspect', 'close', 'ownerOf']) {
    if (typeof ownershipRegistry[k] !== 'function') throw new TypeError(label + ': 소유권 레지스트리에 ' + k + '() 가 없습니다');
  }
  return ownershipRegistry;
}

/**
 * #506 씬 상태 소유권 위에서 안개(FogExp2)·하늘(background)·키라이트를 독점 클레임/반납한다.
 * @param {object} ownershipRegistry createSceneStateOwnership() 인스턴스
 * @param {object} [opts] { name? }
 */
export function createAstraSceneStateAdapter(ownershipRegistry, opts) {
  const label = 'darkchoco_astra_core_adapter_v49.createAstraSceneStateAdapter';
  validateOwnershipRegistry(ownershipRegistry, label);
  const o = assertOptionKeys(opts, SCENE_ADAPTER_OPTION_KEYS, label);
  const state = { name: readName(o.name, 'v49_astra_scene_state_adapter', label), disposed: false };
  const records = new Set(); // active lease records (incl. quarantined)
  let granted = 0, blocked = 0, attachFailures = 0, releases = 0, restoreFailed = 0, quarantined = 0;
  const conflicts = [];
  let report = null;

  function noteConflict(ownerId, res) {
    blocked += 1;
    conflicts.push(Object.freeze({ ownerId: String(ownerId).slice(0, 64), conflictingOwnerId: res && res.ownerId ? res.ownerId : null }));
    while (conflicts.length > 32) conflicts.shift();
  }
  function makeLease(rec) {
    const lease = {
      get ok() { return true; },
      ownerId: rec.ownerId,
      get targetCount() { return rec.targets.length; },
      get targets() { return rec.targets; },
      get released() { return rec.released; },
      get quarantined() { return rec.quarantined; },
      get hasManager() { return !!rec.manager; },
      owns(target) { return rec.handle.owns(target); },
      release(restoreFn) {
        if (rec.released) return Object.freeze({ ok: true, alreadyReleased: true });
        let fn = restoreFn;
        if (typeof fn !== 'function') {
          if (rec.manager && typeof rec.manager.detach === 'function') {
            fn = () => {
              try { return rec.manager.detach() === true; } catch (e) { return false; }
            };
          } else {
            throw new TypeError(label + ': 이 lease 는 restore 콜백(동기 · true 반환)이 필요합니다');
          }
        }
        const res = rec.handle.release(fn);
        if (res && res.ok) {
          rec.released = true;
          rec.quarantined = false;
          releases += 1;
          records.delete(rec);
          return Object.freeze({ ok: true, alreadyReleased: !!res.alreadyReleased, ownerId: rec.ownerId });
        }
        restoreFailed += 1;
        rec.quarantined = true;
        quarantined += 1;
        return Object.freeze({ ok: false, reason: (res && res.reason) || 'restore-failed', quarantined: true, ownerId: rec.ownerId });
      },
    };
    return Object.freeze(lease);
  }
  function rawLease(rec) {
    const base = makeLease(rec);
    return base;
  }

  /** 일반 목표 배열 클레임(대기열 없는 저수준 API). */
  function claimRaw(ownerId, targets) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', ownerId });
    const res = ownershipRegistry.claim(ownerId, targets);
    if (!res || !res.ok) {
      noteConflict(ownerId, res);
      return Object.freeze({ ok: false, reason: (res && res.reason) || 'busy', conflictOwnerId: res && res.ownerId ? res.ownerId : null, ownerId });
    }
    granted += 1;
    const rec = { ownerId, handle: res.handle, targets: Object.freeze([...new Set(targets)]), manager: null, released: false, quarantined: false };
    records.add(rec);
    return Object.freeze({ ok: true, ownerId, lease: rawLease(rec), targetCount: rec.targets.length });
  }

  /** 안개·하늘·키라이트 목표를 해석해 원자적으로 클레임한다. */
  function claimAtmosphere(ownerId, target) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', ownerId });
    if (typeof ownerId !== 'string' || !ownerId.trim()) throw new TypeError(label + '.claimAtmosphere: ownerId 문자열이 필요합니다');
    const resolved = resolveAtmosphereTargets(target);
    if (!resolved.targets.length) return Object.freeze({ ok: false, reason: 'no-targets', ownerId, targetCount: 0 });
    const res = ownershipRegistry.claim(ownerId, resolved.targets);
    if (!res || !res.ok) {
      noteConflict(ownerId, res);
      return Object.freeze({
        ok: false, reason: (res && res.reason) || 'busy', conflictOwnerId: res && res.ownerId ? res.ownerId : null,
        ownerId, targetCount: resolved.targets.length, resolved,
      });
    }
    granted += 1;
    const rec = { ownerId, handle: res.handle, targets: resolved.targets, resolved, manager: null, released: false, quarantined: false };
    records.add(rec);
    return Object.freeze({ ok: true, ownerId, lease: rawLease(rec), targetCount: rec.targets.length, resolved });
  }

  /**
   * 소유권을 먼저 클레임한 뒤에만 매니저(예: BossPhaseAtmosphereV49)를 attach 한다.
   * 충돌 시 매니저를 전혀 건드리지 않는다.
   */
  function attachAtmosphere(ownerId, manager, target) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', ownerId });
    if (!manager || typeof manager.attach !== 'function' || typeof manager.detach !== 'function') {
      throw new TypeError(label + '.attachAtmosphere: attach()/detach() 를 가진 매니저가 필요합니다');
    }
    if (typeof ownerId !== 'string' || !ownerId.trim()) throw new TypeError(label + '.attachAtmosphere: ownerId 문자열이 필요합니다');
    const resolved = resolveAtmosphereTargets(target);
    if (!resolved.targets.length) return Object.freeze({ ok: false, reason: 'no-targets', ownerId, targetCount: 0 });
    const res = ownershipRegistry.claim(ownerId, resolved.targets);
    if (!res || !res.ok) {
      noteConflict(ownerId, res);
      return Object.freeze({
        ok: false, reason: (res && res.reason) || 'busy', conflictOwnerId: res && res.ownerId ? res.ownerId : null,
        ownerId, targetCount: resolved.targets.length, attached: false,
      });
    }
    granted += 1;
    const rec = { ownerId, handle: res.handle, targets: resolved.targets, resolved, manager, released: false, quarantined: false };
    records.add(rec);
    let attached;
    let failure = null;
    try {
      attached = manager.attach(target);
      if (attached === null || attached === false) failure = 'attach returned ' + String(attached);
    } catch (e) {
      failure = errMessage(e);
    }
    if (failure !== null) {
      attachFailures += 1;
      // 부분 변경 원복 시도 — 확인되면 클레임 반납, 안 되면 #506 계약대로 클레임 유지(격리).
      let restored = false;
      try { restored = manager.detach() === true; } catch (e) { restored = false; }
      let leaseResult;
      if (restored) {
        leaseResult = rec.handle.release(() => true);
        if (leaseResult && leaseResult.ok) {
          rec.released = true;
          records.delete(rec);
          releases += 1;
        }
      } else {
        rec.quarantined = true;
        quarantined += 1;
      }
      return Object.freeze({
        ok: false, reason: 'attach-failed', ownerId, error: failure,
        restored, quarantined: !restored, lease: restored ? null : rawLease(rec),
      });
    }
    return Object.freeze({ ok: true, ownerId, lease: rawLease(rec), targetCount: rec.targets.length, attached, resolved });
  }

  function whoOwnsAtmosphere(target) {
    const resolved = target && (target.fog !== undefined || target.sky !== undefined || target.keyLight !== undefined || target.light !== undefined || target.isObject3D === true || target.scene !== undefined)
      ? resolveAtmosphereTargets(target) : null;
    if (!resolved) return Object.freeze({ fog: null, sky: null, keyLight: null });
    return Object.freeze({
      fog: resolved.fog ? ownershipRegistry.ownerOf(resolved.fog) : null,
      sky: resolved.sky ? ownershipRegistry.ownerOf(resolved.sky) : null,
      keyLight: resolved.keyLight ? ownershipRegistry.ownerOf(resolved.keyLight) : null,
    });
  }
  function isAvailable(target) {
    const resolved = resolveAtmosphereTargets(target);
    return resolved.targets.every((t) => ownershipRegistry.ownerOf(t) === null);
  }
  function stats() {
    return Object.freeze({
      granted, blocked, attachFailures, releases, restoreFailed, quarantined,
      activeLeases: records.size, conflicts: Object.freeze(conflicts.slice()), disposed: state.disposed,
    });
  }
  function inspect() {
    return Object.freeze({
      name: state.name, disposed: state.disposed, active: records.size,
      leases: Object.freeze([...records].map((r) => Object.freeze({
        ownerId: r.ownerId, targets: r.targets.length, manager: !!r.manager, quarantined: r.quarantined, released: r.released,
      }))),
      registry: ownershipRegistry.inspect(), stats: stats(),
    });
  }
  function close() {
    if (state.disposed) return report;
    state.disposed = true;
    let released = 0, failed = 0, errors = 0;
    for (const rec of Array.from(records)) {
      if (rec.released) continue;
      const fn = () => {
        if (!rec.manager || typeof rec.manager.detach !== 'function') return true;
        try { return rec.manager.detach() === true; } catch (e) { return false; }
      };
      try {
        const res = rec.handle.release(fn);
        if (res && res.ok) { rec.released = true; rec.quarantined = false; releases += 1; released += 1; records.delete(rec); }
        else { failed += 1; rec.quarantined = true; restoreFailed += 1; }
      } catch (e) { errors += 1; failed += 1; }
    }
    const closed = ownershipRegistry.close();
    report = Object.freeze({
      disposed: true, kind: 'astra_scene_state_adapter', released, failed, errors,
      complete: closed && closed.complete === true, outstanding: closed && typeof closed.active === 'number' ? closed.active : null,
      granted, blocked, attachFailures, releases, restoreFailed, quarantined,
    });
    return report;
  }
  return Object.freeze({
    kind: 'astra_scene_state_adapter', name: state.name,
    resolveAtmosphereTargets, claimRaw, claimAtmosphere, attachAtmosphere,
    ownerOf: (target) => ownershipRegistry.ownerOf(target),
    whoOwnsAtmosphere, isAvailable, stats, inspect, dispose: close, close,
    get disposed() { return state.disposed; },
    get activeLeases() { return records.size; },
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ③ AstraFrameBudgetAdapter — #507 협력적 프레임 스케줄러 위 프리워밍/백그라운드 슬라이스 어댑터
   ════════════════════════════════════════════════════════════════════════ */
export const FRAME_ADAPTER_OPTION_KEYS = Object.freeze([
  'name', 'idPrefix', 'maxSliceMs', 'reserveMs', 'defaultBudgetMs', 'defaultPrewarmMs', 'defaultSliceMs', 'maxSlices',
]);
export const FRAME_SLICE_SPEC_KEYS = Object.freeze(['estimateMs', 'priority', 'deps']);
const FRAME_SLICES_RANGE = Object.freeze([1, 4096]);
const FRAME_BUDGET_RANGE = Object.freeze([0, 1000]);
const FRAME_ESTIMATE_RANGE = Object.freeze([0.001, 2]);

function validateScheduler(scheduler, label) {
  if (!scheduler || typeof scheduler !== 'object') throw new TypeError(label + ': #507 스케줄러(createFrameWorkScheduler 결과)가 필요합니다');
  for (const k of ['submit', 'cancel', 'runFrame', 'inspect', 'forget', 'close']) {
    if (typeof scheduler[k] !== 'function') throw new TypeError(label + ': 스케줄러에 ' + k + '() 가 없습니다');
  }
  return scheduler;
}

/**
 * #507 프레임 작업 스케줄러에 셰이더 프리워밍(#476)과 백그라운드 작업 조각을 등록·구동한다.
 * @param {object} scheduler createFrameWorkScheduler({ now, ... }) 인스턴스
 * @param {object} [opts] { name?, idPrefix?, maxSliceMs?, reserveMs?, defaultBudgetMs?, defaultPrewarmMs?, defaultSliceMs?, maxSlices? }
 */
export function createAstraFrameBudgetAdapter(scheduler, opts) {
  const label = 'darkchoco_astra_core_adapter_v49.createAstraFrameBudgetAdapter';
  validateScheduler(scheduler, label);
  const o = assertOptionKeys(opts, FRAME_ADAPTER_OPTION_KEYS, label);
  const state = { name: readName(o.name, 'v49_astra_frame_budget_adapter', label), disposed: false };
  const idPrefix = o.idPrefix === undefined ? 'v49:' : o.idPrefix;
  if (typeof idPrefix !== 'string' || idPrefix.length > 24) throw new TypeError(label + ': idPrefix 는 24자 이하 문자열이어야 합니다');
  const maxSliceMs = o.maxSliceMs === undefined ? 2 : readNumRange(o.maxSliceMs, [0.001, 1000], 'maxSliceMs', label);
  const reserveMs = o.reserveMs === undefined ? 0 : readNumRange(o.reserveMs, FRAME_BUDGET_RANGE, 'reserveMs', label);
  const defaultBudgetMs = o.defaultBudgetMs === undefined ? maxSliceMs : readNumRange(o.defaultBudgetMs, FRAME_BUDGET_RANGE, 'defaultBudgetMs', label);
  const defaultPrewarmMs = o.defaultPrewarmMs === undefined ? maxSliceMs : readNumRange(o.defaultPrewarmMs, [0.001, maxSliceMs], 'defaultPrewarmMs', label);
  const defaultSliceMs = o.defaultSliceMs === undefined ? maxSliceMs : readNumRange(o.defaultSliceMs, [0.001, maxSliceMs], 'defaultSliceMs', label);
  const maxSlices = o.maxSlices === undefined ? undefined : readIntRange(o.maxSlices, FRAME_SLICES_RANGE, 'maxSlices', label);

  const tracked = new Map(); // resolvedId → record
  let frames = 0, submitted = 0, cancelled = 0, overrunFrames = 0, totalOverrunMs = 0, maxSliceOverruns = 0, lastSafeBudgetMs = null, lastFrame = null;
  let report = null;

  function resolveId(id) {
    if (typeof id !== 'string' || !id.trim().length || id.length > 80) throw new TypeError(label + ': 잡 id 는 1~80자 문자열이어야 합니다');
    return id.indexOf(idPrefix) === 0 ? id : idPrefix + id;
  }
  function resolveDeps(deps, selfId) {
    if (deps === undefined) return [];
    if (!Array.isArray(deps) || deps.some((d) => typeof d !== 'string' || !d.trim().length)) throw new TypeError(label + ': deps 는 문자열 배열이어야 합니다');
    const out = deps.map(resolveId);
    if (new Set(out).size !== out.length) throw new TypeError(label + ': deps 중복');
    if (selfId && out.indexOf(selfId) >= 0) throw new TypeError(label + ': 자기 자신을 deps 로 지정할 수 없습니다');
    return out;
  }
  function readEstimate(v, fallback) {
    const x = v === undefined ? fallback : v;
    return readNumRange(x, [0.001, maxSliceMs], 'estimateMs', label);
  }
  function readPriority(v) {
    const x = v === undefined ? 0 : v;
    return readIntRange(x, [-100, 100], 'priority', label);
  }
  function recordSubmit(res, rec) {
    if (!res || !res.ok) return Object.freeze({ ok: false, id: rec.id, reason: res && res.reason ? res.reason : 'rejected' });
    tracked.set(rec.id, rec);
    submitted += 1;
    const receipt = { ok: true, id: rec.id, kind: rec.kind, estimateMs: rec.estimateMs, priority: rec.priority, deps: Object.freeze(rec.deps.slice()) };
    if (rec.kind === 'prewarm' && typeof scheduler.jobGeneration === 'function') {
      let generation;
      try { generation = scheduler.jobGeneration(rec.id); } catch (e) { /* preserve the accepted receipt */ }
      if (Number.isSafeInteger(generation)) {
        receipt.isRetired = () => {
          const current = scheduler.jobGeneration(rec.id);
          if (current === generation) return false;
          if (current !== null && !Number.isSafeInteger(current)) throw new Error('scheduler generation unavailable');
          if (tracked.get(rec.id) === rec) tracked.delete(rec.id);
          return true;
        };
      }
    }
    return Object.freeze(receipt);
  }

  /** 백그라운드 작업 조각 — 스케줄러 run 계약({done, nextEstimateMs?}) 그대로 등록. */
  function submitSlice(id, run, spec) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', id: null });
    if (typeof run !== 'function') throw new TypeError(label + '.submitSlice: run 함수가 필요합니다');
    const s = assertOptionKeys(spec, FRAME_SLICE_SPEC_KEYS, label + '.submitSlice');
    const rid = resolveId(id);
    const estimateMs = readEstimate(s.estimateMs, defaultSliceMs);
    const priority = readPriority(s.priority);
    const deps = resolveDeps(s.deps, rid);
    const rec = { id: rid, kind: 'slice', estimateMs, priority, deps, submittedFrame: frames };
    const res = scheduler.submit({ id: rid, priority, estimateMs, deps, run });
    return recordSubmit(res, rec);
  }

  /** 백그라운드 작업 편의 래퍼 — fn(info) 가 true(또는 {done}) 반환할 때까지 한 조각씩 실행. */
  function submitStep(id, fn, spec) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', id: null });
    if (typeof fn !== 'function') throw new TypeError(label + '.submitStep: fn 함수가 필요합니다');
    const s = assertOptionKeys(spec, FRAME_SLICE_SPEC_KEYS, label + '.submitStep');
    const rid = resolveId(id);
    const estimateMs = readEstimate(s.estimateMs, defaultSliceMs);
    const priority = readPriority(s.priority);
    const deps = resolveDeps(s.deps, rid);
    const rec = { id: rid, kind: 'step', estimateMs, priority, deps, submittedFrame: frames };
    const res = scheduler.submit({
      id: rid, priority, estimateMs, deps,
      run(info) {
        const r = fn(info);
        if (r && typeof r === 'object' && typeof r.done === 'boolean') return r;
        return { done: r === true, nextEstimateMs: estimateMs };
      },
    });
    return recordSubmit(res, rec);
  }

  /**
   * #476 createShaderPrewarm 매니저를 프레임 예산 안에서 한 조각(1회 tickFrame)씩 실행한다.
   * 컴파일 오류(errors 증가)는 잡 실패로 전파 → #507 이 의존 잡을 blocked 처리한다.
   */
  function submitPrewarm(prewarm, spec) {
    if (state.disposed) return Object.freeze({ ok: false, reason: 'disposed', id: null });
    if (!prewarm || typeof prewarm !== 'object' || typeof prewarm.tickFrame !== 'function' || typeof prewarm.getStats !== 'function') {
      throw new TypeError(label + '.submitPrewarm: tickFrame()/getStats() 를 가진 프리워밍 매니저가 필요합니다');
    }
    const s = assertOptionKeys(spec, ['id'].concat(FRAME_SLICE_SPEC_KEYS), label + '.submitPrewarm');
    const rid = resolveId(s.id === undefined ? 'prewarm' : s.id);
    let fallback = defaultPrewarmMs;
    if (prewarm.options && isFiniteNum(prewarm.options.budgetMs)) fallback = clamp(prewarm.options.budgetMs, 0.001, maxSliceMs);
    const estimateMs = readEstimate(s.estimateMs, fallback);
    const priority = readPriority(s.priority);
    const deps = resolveDeps(s.deps, rid);
    const rec = { id: rid, kind: 'prewarm', estimateMs, priority, deps, submittedFrame: frames };
    const res = scheduler.submit({
      id: rid, priority, estimateMs, deps,
      run() {
        const before = prewarm.getStats();
        const rep = prewarm.tickFrame();
        const after = prewarm.getStats();
        if (after && after.disposed === true) throw new Error('prewarm disposed');
        if (before && after && isFiniteNum(before.errors) && isFiniteNum(after.errors) && after.errors > before.errors) {
          throw new Error('prewarm compile failed (' + (after.errors - before.errors) + ')');
        }
        if (!rep || typeof rep.complete !== 'boolean') throw new Error('prewarm tickFrame returned invalid report');
        return { done: rep.complete === true, nextEstimateMs: estimateMs };
      },
    });
    return recordSubmit(res, rec);
  }

  /** 안전 예산(max(0, budgetMs - reserveMs))으로 한 프레임 분만큼 순차 실행. */
  function runFrame(frameOpts) {
    if (state.disposed) {
      return Object.freeze({ ok: false, reason: 'disposed', frame: frames, ran: 0, elapsedMs: 0, overrunMs: 0, maxSliceOverruns: 0, clockError: null, closed: true, disposed: true, requestedBudgetMs: 0, reserveMs, safeBudgetMs: 0 });
    }
    const s = assertOptionKeys(frameOpts, ['budgetMs', 'reserveMs', 'maxSlices'], label + '.runFrame');
    const budgetMs = s.budgetMs === undefined ? defaultBudgetMs : readNumRange(s.budgetMs, FRAME_BUDGET_RANGE, 'budgetMs', label + '.runFrame');
    const reserve = s.reserveMs === undefined ? reserveMs : readNumRange(s.reserveMs, FRAME_BUDGET_RANGE, 'reserveMs', label + '.runFrame');
    const safeBudgetMs = Math.max(0, budgetMs - reserve);
    const limit = s.maxSlices === undefined ? maxSlices : readIntRange(s.maxSlices, FRAME_SLICES_RANGE, 'maxSlices', label + '.runFrame');
    const req = { budgetMs: safeBudgetMs };
    if (limit !== undefined) req.maxSlices = limit;
    const res = scheduler.runFrame(req);
    frames += 1;
    lastSafeBudgetMs = round4(safeBudgetMs);
    if (res.overrunMs > 0) { overrunFrames += 1; totalOverrunMs += res.overrunMs; }
    if (res.maxSliceOverruns > 0) maxSliceOverruns += res.maxSliceOverruns;
    lastFrame = Object.freeze(Object.assign({}, res, {
      requestedBudgetMs: budgetMs, reserveMs: reserve, safeBudgetMs: round4(safeBudgetMs),
      withinSafeBudget: res.elapsedMs === null ? false : res.elapsedMs <= safeBudgetMs + 1e-9,
    }));
    return lastFrame;
  }

  function cancel(id) {
    if (state.disposed) return DISPOSED_RESULT;
    const rid = resolveId(id);
    const ok = scheduler.cancel(rid);
    if (ok) cancelled += 1;
    return ok;
  }
  function forget(id) {
    if (state.disposed) return DISPOSED_RESULT;
    const rid = resolveId(id);
    const rec = tracked.get(rid);
    const ok = scheduler.forget(rid);
    if (ok && tracked.get(rid) === rec) tracked.delete(rid);
    return ok;
  }
  function pending() {
    const ins = scheduler.inspect();
    let n = 0;
    for (const j of ins.jobs) if (!['done', 'failed', 'cancelled', 'blocked'].includes(j.state)) n += 1;
    return n;
  }
  function stats() {
    const ins = scheduler.inspect();
    const names = tracked.keys();
    const trackedIds = new Set(names);
    let done = 0, failed = 0, blockedCount = 0, cancelledCount = 0, queued = 0;
    for (const j of ins.jobs) {
      if (!trackedIds.has(j.id)) continue;
      if (j.state === 'done') done += 1;
      else if (j.state === 'failed') failed += 1;
      else if (j.state === 'blocked') blockedCount += 1;
      else if (j.state === 'cancelled') cancelledCount += 1;
      else queued += 1;
    }
    return Object.freeze({
      frames, submitted, done, failed, blocked: blockedCount, cancelled: cancelledCount, queued,
      overrunFrames, totalOverrunMs: round4(totalOverrunMs), maxSliceOverruns,
      lastSafeBudgetMs, schedulerFrame: ins.frame, schedulerClosed: ins.closed, disposed: state.disposed,
    });
  }
  function inspect() {
    return Object.freeze({
      name: state.name, disposed: state.disposed, frames, pending: pending(),
      jobs: Object.freeze([...tracked.values()].map((r) => Object.freeze({ id: r.id, kind: r.kind, estimateMs: r.estimateMs, priority: r.priority, deps: r.deps }))),
      scheduler: scheduler.inspect(), stats: stats(), lastFrame,
    });
  }
  function dispose() {
    if (state.disposed) return report;
    state.disposed = true;
    let cancelledNow = 0, errors = 0;
    for (const id of tracked.keys()) {
      try { if (scheduler.cancel(id)) cancelledNow += 1; } catch (e) { errors += 1; }
    }
    cancelled += cancelledNow;
    report = Object.freeze({
      disposed: true, kind: 'astra_frame_budget_adapter', cancelled: cancelledNow, tracked: tracked.size,
      submitted, frames, overrunFrames, errors, totalOverrunMs: round4(totalOverrunMs),
    });
    return report;
  }

  return Object.freeze({
    kind: 'astra_frame_budget_adapter', name: state.name, idPrefix,
    submitSlice, submitStep, submitPrewarm, runFrame, cancel, forget, pending,
    stats, inspect, dispose,
    get disposed() { return state.disposed; },
    get frames() { return frames; },
  });
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const AstraShaderAdapterV49 = Object.freeze({
  id: 'AstraShaderAdapterV49', create: createAstraShaderAdapter,
  slots: SHADER_SLOT_PRESETS, slotNames: SHADER_SLOT_NAMES, priorityRange: SHADER_PRIORITY_RANGE,
  normalizeSpec: normalizeShaderEffectSpec, slotPriority: shaderSlotPriority,
});
export const AstraSceneStateAdapterV49 = Object.freeze({
  id: 'AstraSceneStateAdapterV49', create: createAstraSceneStateAdapter,
  resolveAtmosphereTargets,
});
export const AstraFrameBudgetAdapterV49 = Object.freeze({
  id: 'AstraFrameBudgetAdapterV49', create: createAstraFrameBudgetAdapter,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (다크뮤즈엔진 자동 검토 항목 반영 — export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'lifecycle', deps: ADAPTER_DEPENDENCY_IDS });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0, renderTargets: 0, extraLights: 0,
  drawCallsAddedPerShaderAdapter: 0, drawCallsAddedPerSceneStateAdapter: 0, drawCallsAddedPerFrameBudgetAdapter: 0,
  maxShaderSlots: SHADER_SLOT_NAMES.length, maxPatchesPerMaterialRecommended: 8,
  maxPrewarmJobsPerFrameRecommended: 1, defaultMaxSliceMs: 2, maxSchedulerJobsRecommended: 64,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  SHADER_SLOT_PRESETS, SHADER_SLOT_NAMES, SHADER_PRIORITY_RANGE, shaderSlotPriority, normalizeShaderEffectSpec,
  createAstraShaderAdapter, AstraShaderAdapterV49,
  resolveAtmosphereTargets, createAstraSceneStateAdapter, AstraSceneStateAdapterV49,
  createAstraFrameBudgetAdapter, AstraFrameBudgetAdapterV49,
});
export default DEFAULT_EXPORT;
