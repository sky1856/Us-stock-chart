// darkchoco_v49_bridge.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 (차기 13~24탄) 본편 통합 브리지 (?v=85 · 실배선)
// ════════════════════════════════════════════════════════════════════════════
// 목적: v4.9 독립 모듈 12종(#460·#471·#476·#490·#497·#499·#504·#511·#518·#527·#530·#531)과
//       main 에 병합된 ASTRA 공통 코어를 본편(dungeon3d.js)이 «하나의 import» 로만 만지도록 감싼다.
//       · 기능별 try/catch 격리 — 어느 하나가 초기화·갱신에 실패해도 그 기능만 null 로 두고
//         v8.3(기존 v4.8 엔진) 경로는 그대로 동작한다(graceful fallback). 실패는 debug().features 에 남는다.
//       · 게임 규칙(rules.js)·이동 속도·전투 판정은 건드리지 않는다(시각·연출·예산·검증 어댑터만 연결).
//       · 본 모듈은 THREE·renderer·훅(getHeroRoot 등)을 인자로 주입받는다(전역·DOM 없음).
//
// ?v=85 실배선 (v84에서 «생성만» 되던 어댑터 10개 + #497/#504 시각 모듈 6종을 실제 프레임/이벤트 훅에 연결)
//   ── 1순위 · 프레임/성능/가시성/자원 수명/메모리 ──────────────────────────────
//   · AstraShaderAdapter(#511)  — #497 WaterCausticsGroundV49 를 표준 'caustics' 슬롯으로 define→마을 분수대 물 재질에 attach
//                                  (층 전환 시 release, 공유 uniform 참조로 caustics.update 가 셰이더에 바로 반영).
//   · AstraSceneStateAdapter(#511) — #506 소유권으로 보스방 안개·하늘을 독점 클레임한 뒤 #504 BossPhaseAtmosphereV49 attach.
//                                  (키라이트는 CSM 몫 → 대상에서 제외해 충돌 0. lease.release() 로 원복.)
//   · AstraFrameBudgetAdapter(#511) — 기존 셰이더 프리워밍 1조각/프레임 (v84 그대로).
//   · #543 ImportanceRefresh — 프레임 예산 작업(프리워밍=required · 간접광/텍스처 캐시 갱신=visual-cache)을
//                              planImportanceRefresh 로 선별. required/deadline 은 overBudget 이어도 절대 누락하지 않는다.
//   · AstraResourceStreamAdapter(#527) — 프레임 계측(#512 profiler: recordFrame→frameReport) + UAL GLB 팩을
//                                  #515 스트림 코디네이터·#513 서킷 브레이커로 요청(실패는 격리, 게임 경로 불변).
//   · AstraVisibilityAdapter(#531) — 적 루트를 실제 camera 로 evaluate(보수적 절두체 컬링, occlusion off · visible 미변경).
//   · AstraIndirectLightAdapter(#531) — 장면 조명(ambient·hemi·sun·fill)에서 6로브 프로브를 만들어
//                                  영웅 재질에 작은 fill(emissive)로 등록·갱신, 재질 교체/퇴장 시 원복.
//   · AstraGpuFootprintAndBackendAdapter(#531) — 씬 텍스처를 budgetMB(모바일 150·데스크톱 512) 예산에 admit,
//                                  WebGPU 협상은 preferWebGPU:false 로 WebGL2 폴백만 확인.
//   · #549/#550 ControlCapArbiter — device-guard·frame-budget lease 를 arbitrateVisualCaps 로 교차.
//                                  fallback=true(v1.0.1 규약)이면 applied:[] 이며 cap 을 적용하지 않는다(진단만 기록).
//   ── 2순위 · 전투 타격·CCD ─────────────────────────────────────────────────────
//   · AstraCombatBroadphaseAdapter(#518) — 영웅·적 액터 등록 + 매 프레임 syncSnapshot, 적 투사체 이동 선분을
//                                  traceProjectile(아레나 bounds)로 스윕하고 commitHits 로 확정(게임 데미지는 기존 경로 유지).
//   · AstraCombatReplayAdapter(#518) — 실제 피격·처치 이벤트를 고정 스텝 입력으로 16개마다 record→verify(결정론 해시).
//   · AstraMeleeSweepAdapter(#530) — 근접 스킬 시전 순간(player facing·reach) 이동 캡슐을 만들어
//                                  sweepWeapon 으로 적(이동 구) 최초 접촉을 CCD 검증.
//   ── 3순위 · 환경/CSM 라이트 ─────────────────────────────────────────────────
//   · AstraCsmShadowAdapter(#527) — #527 DOT 유의사항 준수: cascadeLightMode 'active'(한 번에 1개 라이트만 intensity·castShadow,
//                                  총 intensity == 단일 태양), 카메라 깊이(focusDepth)로 캐스케이드 선택.
//                                  그림자 패스가 켜진 비-마을 테마에서만 attach 하며, 그때 기존 V48.sunShadow 라이트의
//                                  intensity 0·castShadow false 로 대체한다(중첩·중복 그림자 0, 테마 밝기와 동일 노출).
//   · #497 WaterCausticsGroundV49 · AmbientLeafAshDriftV49 · BossArenaBarrierV49
//     #504 CatacombLightShaftsV49 · WaterStepRippleV49 · BossPhaseAtmosphereV49
//                                  — 테마별 씬 배치·프레임 갱신·발걸음/보스 페이즈 이벤트 연결.
//   · TorchCandleFlickerV49(#490) 는 v4.8 등불과 충돌 방지 위해 flickerAttached 0 유지(생성만).
//
// ?v=85 DOT REVIEW #7956323595 보완 3건
//   ① cap fallback 상태 보존 + 주기 실행 & 히스테리시스 — fallback 시 applied:[] 규약은 유지하되 실제 효과는 «직전 유효 정책 그대로»
//      (최소 품질로 내려가거나 선택 연출이 켜지지 않게), 직전 유효가 없는 초기 실패만 최소 품질(CAP_MIN_QUALITY·선택 연출 off)로 안전 폴백.
//      arbitrateCap 은 층 진입(force) 외 update() 에서 24프레임 주기로 실행되며, 같은 판정이 2회 연속 유지돼야 적용, 선택 연출 on/off 는 25~35 대역 히스테리시스.
//   ② 프레임 계측 분리 — #512 프로파일러를 'hostFrame'(호스트 rAF 프레임 간격/p95, 훅 getHostFrameStats 우선)과
//      'bridgeCpu'(브리지 update 내부 CPU only) 라벨로 나눠 계측. frame-budget lease/cap 은 hostFrame p95 만 보고 판단한다.
//   ③ #543 lastRefresh 는 refreshIndirect()/rescanFootprint() 가 실제 성공({ok:true})했을 때만 갱신(실패 시 deadline 미연장 → 다음 주기 재시도).
//      footprint 64개 스캔에는 partialSample:true · sampleLimit:64 로 «부분 표본»임을 반환값·리포트에 명시.
//
// ?v=85 DOT RECHECK #7960158592 보완 2건
//   ① refreshIndirect(): updateAllMaterials() 의 throw·비정상 반환을 ok:false(reason='update-mats-throw:…' / 'update-mats-abnormal:…')로 전파.
//      정상 계약은 업데이트 레코드 배열(id·emissive 3수)이며 classifyIndirectUpdateAllResult() 로 검증한다. 실패 시 lastRefresh 미연장 → 다음 프레임 재시도.
//   ② footprint: budget() 의 withinBudget 은 admit 된 텍스처만 합산한 admitted-only 판정이므로,
//      표본 내 rejected 수와 별도로 sampleWithinBudget(rejected === 0) · withinBudgetScope:'admitted-only' 를 반환값·리포트에 분리 노출.
// ════════════════════════════════════════════════════════════════════════════

import * as LocoPuddleHaze from './darkchoco_locomotion_puddle_haze_v49.js';
import * as DustHitstop from './darkchoco_dust_hitstop_bridge_v49.js';
import * as WeatherAuraPrewarm from './darkchoco_weather_aura_prewarm_v49.js';
import * as FlickerGlintCast from './darkchoco_flicker_glint_cast_v49.js';
import * as CausticsEmbersBarrier from './darkchoco_caustics_embers_barrier_v49.js';
import * as SnowAfterimageVignette from './darkchoco_snow_afterimage_vignette_v49.js';
import * as ShaftsRipplesPhaseSky from './darkchoco_shafts_ripples_phasesky_v49.js';
import * as AstraCoreAdapter from './darkchoco_astra_core_adapter_v49.js';
import * as AstraCombatAdapter from './darkchoco_astra_combat_adapter_v49.js';
import * as AstraCsmStreamAdapter from './darkchoco_astra_csm_stream_adapter_v49.js';
import * as AstraMeleeCcdAdapter from './darkchoco_astra_melee_ccd_adapter_v49.js';
import * as AstraAdaptiveGfxAdapter from './darkchoco_astra_adaptive_gfx_adapter_v49.js';
// ASTRA 공통 코어(main 병합분) — #501/#506/#507
import { createShaderPatchRegistry } from './astra_shader_patch_registry_v49.js';
import { createSceneStateOwnership } from './astra_scene_state_ownership_v49.js';
import { createFrameWorkScheduler } from './astra_frame_work_scheduler_v49.js';
// #517/#515/#513/#512
import * as CsmCore from './astra_adaptive_shadow_planner_v1.mjs';
import * as StreamCore from './astra_stream_coordination_v1.mjs';
import * as RecoveryCore from './astra_runtime_recovery_core_v1.mjs';
import * as ProfilerCore from './astra_profiling_core_v1.mjs';
// #502/#508/#509
import * as PhysicsCcd from './astra_physics_ccd_v49.js';
import * as Broadphase from './astra_dynamic_ccd_broadphase_v49.js';
import * as ReplayCore from './astra_replay_core_v1.mjs';
// #514
import * as AdvCcd from './astra_advanced_ccd_v1.mjs';
// #522/#524/#525/#526
import * as VisCore from './astra_visibility_reference_v1.mjs';
import * as GICore from './astra_indirect_light_reference_v1.mjs';
import * as FpCore from './astra_gpu_texture_footprint_v1.mjs';
import * as WgCore from './astra_webgpu_negotiation_v1.mjs';
// #543 · #549/#550 — 순수 계획/중재 코어 (v85 배선)
import * as ImportanceRefresh from './astra_importance_refresh_v1.mjs';
import * as ControlCapArbiter from './astra_control_cap_arbiter_v1.mjs';
// #561~#564 — 순수 CPU 계획/참조 어댑터 (v87 배선 · GPU 패스 강제 활성화 없음)
import { createAstraCpuPlannersV87 } from './astra_cpu_planners_v87.js';

export const V49_BRIDGE_ID = 'darkchoco_v49_bridge';
export const V49_BRIDGE_VERSION = '85.0.0';
export const V49_BRIDGE_MODULES = Object.freeze([
  'darkchoco_locomotion_puddle_haze_v49', 'darkchoco_dust_hitstop_bridge_v49', 'darkchoco_weather_aura_prewarm_v49',
  'darkchoco_flicker_glint_cast_v49', 'darkchoco_caustics_embers_barrier_v49', 'darkchoco_snow_afterimage_vignette_v49',
  'darkchoco_shafts_ripples_phasesky_v49', 'darkchoco_astra_core_adapter_v49', 'darkchoco_astra_combat_adapter_v49',
  'darkchoco_astra_csm_stream_adapter_v49', 'darkchoco_astra_melee_ccd_adapter_v49', 'darkchoco_astra_adaptive_gfx_adapter_v49',
]);

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const isObj = (v) => !!v && typeof v === 'object';

/** 테마별 시각 모듈 프리셋 (v85 배선). */
const DRIFT_PRESET_BY_THEME = Object.freeze({ village: 'town', field: 'wasteland', crypt: 'abyss', corridor: 'abyss', abyss: 'abyss' });
const SHAFT_PRESET_BY_THEME = Object.freeze({ crypt: 'crypt', corridor: 'catacomb', abyss: 'catacomb' });
const DUSK_THEMES = Object.freeze({ village: true, field: true });

/* DOT REVIEW #7956323595 보완 3건 — 상수 */
/** #549/#550 cap arbitration 주기 실행 간격(프레임, ≈0.4s @60fps). 층 진입(applyV85Floor)은 즉시(force) 적용. */
const CAP_ARBITRATE_INTERVAL_FRAMES = 24;
/** 같은 판정이 연속 N회 유지되면 적용 — 순간 스파이크로 cap/선택 연출이 떨리지 않게(히스테리시스). */
const CAP_HYSTERESIS_SAMPLES = 2;
/** 선택 연출(drift/shafts) on/off 임계 대역 — 꺼진 뒤 켜지려면 cap≥35, 켜진 뒤 꺼지려면 cap<25(25~35 대역에서 유지). */
const CAP_OPTIONAL_ON_PCT = 35;
const CAP_OPTIONAL_OFF_PCT = 25;
/** 초기 실패(직전 유효 정책 없음) 시 안전 폴백 최소 품질 cap. */
const CAP_MIN_QUALITY = 0;
/** #531 GPU 텍스처 footprint 스캔 표본 상한 — 전체 VRAM 판정이 아닌 부분 표본. */
const FOOTPRINT_SAMPLE_LIMIT = 64;
/** #549 frame-budget lease 판단 최소 표본 수 — host frame p95 가 이만큼 쌓였을 때만 70 으로 낮춘다. */
const FRAME_BUDGET_MIN_SAMPLES = 12;
const HOST_FRAME_BUDGET_MS = 16.667;

/**
 * #543 DOT RECHECK #7960158592 — astra.indirect.updateAllMaterials() 반환 계약 검증.
 * 정상 계약: 업데이트 레코드 배열(등록 머티리얼 0개면 빈 배열)이고, 각 레코드는 id(string) · emissive(유한수 3배열)를 가진다.
 * 배열이 아니거나(예: dispose 후 DISPOSED_RESULT { ok:false, reason:'disposed' }) 원소가 비정상이면 ok:false 로 분류해
 * refreshIndirect() 가 ok:true 로 덮지 않게 한다. 실패는 reason 으로 전파된다.
 */
export function classifyIndirectUpdateAllResult(result) {
  if (!Array.isArray(result)) {
    const why = result && typeof result === 'object' && typeof result.reason === 'string' && result.reason
      ? String(result.reason).slice(0, 80)
      : 'non-array';
    return Object.freeze({ ok: false, count: 0, reason: ('update-mats-abnormal:' + why).slice(0, 120) });
  }
  for (let i = 0; i < result.length; i += 1) {
    const u = result[i];
    const emissiveOk = u && Array.isArray(u.emissive) && u.emissive.length === 3
      && u.emissive.every((v) => typeof v === 'number' && Number.isFinite(v));
    if (!u || typeof u !== 'object' || typeof u.id !== 'string' || !emissiveOk) {
      return Object.freeze({ ok: false, count: 0, reason: ('update-mats-abnormal:entry-' + i).slice(0, 120) });
    }
  }
  return Object.freeze({ ok: true, count: result.length, reason: null });
}

/**
 * @param {object} THREE three.js r147+ (본편 import 그대로)
 * @param {object} renderer 본편 WebGLRenderer
 * @param {object} hooks { now, getTheme, getFloorMaterial, getHeroRoot, getVillageLights, getPlayer, getHpRatio, getBossActive,
 *                         isMobile, getScene, getCamera, getSunLight, getSunDirection, getWorldScale, getArenaBounds,
 *                         getEnemies, getPlayerState, isBossFloor, getBossPhase, getSceneLights, isLowEnd, getUalLoader }
 */
export function createV49Bridge(THREE, renderer, hooks) {
  const H = hooks || {};
  const now = typeof H.now === 'function' ? H.now : () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const features = {};
  const errs = [];
  let lastErr = null;
  let disposed = false;
  let updates = 0;

  function mark(name, err) {
    if (err) {
      features[name] = Object.freeze({ ok: false, err: String((err && err.message) || err).slice(0, 200) });
      lastErr = name + ':' + features[name].err;
      if (errs.length < 24) errs.push(lastErr);
    } else {
      features[name] = Object.freeze({ ok: true, err: null });
    }
  }
  function attempt(name, fn) {
    try { const r = fn(); mark(name, null); return r; } catch (e) { mark(name, e); return null; }
  }

  /* ── 모듈 인스턴스(전부 try/catch 격리) ────────────────────────────── */
  const m = {
    flicker: null, glint: null, hitFeel: null, vignette: null, puddle: null,
    weather: null, loco: null, prewarm: null,
    caustics: null, drift: null, barrier: null, shafts: null, ripples: null, phaseAtm: null,
  };
  m.flicker = attempt('flicker', () => FlickerGlintCast.createTorchFlicker(THREE, { preset: 'torch' }));
  m.glint = attempt('glint', () => FlickerGlintCast.createGemArmorGlint(THREE, { preset: 'armor' }));
  m.hitFeel = attempt('hitFeel', () => DustHitstop.createCombatHitFeel(THREE, { preset: 'heavy' }));
  m.vignette = attempt('vignette', () => SnowAfterimageVignette.createCombatVignette(THREE, { preset: 'standard' }));
  m.puddle = attempt('puddle', () => LocoPuddleHaze.createStonePuddles(THREE, { preset: 'rainy' }));
  m.weather = attempt('weather', () => WeatherAuraPrewarm.createWeatherCycle(THREE, { state: 'day' }));
  m.loco = attempt('loco', () => LocoPuddleHaze.createLocomotionBlend(THREE, { preset: 'default' }));
  m.prewarm = attempt('prewarm', () => WeatherAuraPrewarm.createShaderPrewarm(THREE, renderer, { budgetMs: 1.5, defaultCostMs: 0.5, maxJobsPerFrame: 1, now }));
  /* #497/#504 시각 모듈 6종 — v85 에서 실제 씬/루프에 배치한다(실패 시 해당 모듈만 null). */
  m.caustics = attempt('caustics', () => CausticsEmbersBarrier.createWaterCaustics(THREE, { preset: 'fountain', name: 'v85_caustics' }));
  m.drift = attempt('drift', () => CausticsEmbersBarrier.createAmbientDrift(THREE, { preset: 'town', name: 'v85_drift' }));
  m.barrier = attempt('barrier', () => CausticsEmbersBarrier.createArenaBarrier(THREE, { preset: 'boss', name: 'v85_barrier' }));
  m.shafts = attempt('shafts', () => ShaftsRipplesPhaseSky.createLightShafts(THREE, { preset: 'catacomb', name: 'v85_shafts' }));
  m.ripples = attempt('ripples', () => ShaftsRipplesPhaseSky.createStepRipples(THREE, { preset: 'puddle', name: 'v85_ripples' }));
  // 보스방 안개·하늘은 기존 팔레트와 절제 블렌딩(키라이트는 CSM 몫 → 대상 제외).
  m.phaseAtm = attempt('phaseAtm', () => ShaftsRipplesPhaseSky.createPhaseAtmosphere(THREE, {
    preset: 'abyss', fogStrength: 0.65, skyStrength: 0.6, keyStrength: 0.35, name: 'v85_phase_atm',
  }));
  attempt('modules.load', () => {
    const nsList = [LocoPuddleHaze, DustHitstop, WeatherAuraPrewarm, FlickerGlintCast, CausticsEmbersBarrier, SnowAfterimageVignette, ShaftsRipplesPhaseSky,
      AstraCoreAdapter, AstraCombatAdapter, AstraCsmStreamAdapter, AstraMeleeCcdAdapter, AstraAdaptiveGfxAdapter];
    const ids = nsList.map((ns) => (ns && ns.MODULE_ID) || null);
    if (ids.some((id) => !id)) throw new Error('v49 module export missing');
    return ids;
  });

  /* ── ASTRA 공통 코어 + 어댑터 5종(#511/#518/#527/#530/#531) ───────────── */
  const astra = {
    shaderRegistry: null, shaderAdapter: null, ownership: null, sceneAdapter: null,
    scheduler: null, frameBudget: null,
    broadphase: null, replayAdapter: null,
    csm: null, stream: null,
    melee: null,
    visibility: null, indirect: null, gpuFootprint: null,
    profiler: null,
    v87: null,
    csmRecreated: 0,
  };
  astra.shaderRegistry = attempt('astra.core.registry', () => createShaderPatchRegistry(THREE));
  if (astra.shaderRegistry) astra.shaderAdapter = attempt('astra.core.shader', () => AstraCoreAdapter.createAstraShaderAdapter(THREE, astra.shaderRegistry, { name: 'v49_main_shader_adapter' }));
  astra.ownership = attempt('astra.core.ownership', () => createSceneStateOwnership());
  if (astra.ownership) astra.sceneAdapter = attempt('astra.core.scene', () => AstraCoreAdapter.createAstraSceneStateAdapter(astra.ownership, { name: 'v49_main_scene_adapter' }));
  astra.scheduler = attempt('astra.core.scheduler', () => createFrameWorkScheduler({ now, maxSliceMs: 2, maxSlices: 2, agingFrames: 8 }));
  if (astra.scheduler) {
    astra.frameBudget = attempt('astra.core.frameBudget', () => AstraCoreAdapter.createAstraFrameBudgetAdapter(astra.scheduler, {
      name: 'v49_main_frame_adapter', maxSliceMs: 2, reserveMs: 0.5, defaultBudgetMs: 2,
    }));
  }
  astra.broadphase = attempt('astra.combat.broadphase', () => AstraCombatAdapter.createAstraCombatBroadphaseAdapter(THREE, Broadphase, PhysicsCcd, { name: 'v49_main_combat_adapter' }));
  astra.replayAdapter = attempt('astra.combat.replay', () => AstraCombatAdapter.createAstraCombatReplayAdapter(ReplayCore, { name: 'v49_main_replay_adapter' }));
  astra.csm = attempt('astra.csm.shadow', () => AstraCsmStreamAdapter.createAstraCsmShadowAdapter(THREE, CsmCore, {
    name: 'v49_main_csm_adapter', mobile: !!H.isMobile,
  }));
  // #512 프로파일러 인스턴스를 브리지가 소유한다 — 'hostFrame'(호스트 프레임 간격/p95)과 'bridgeCpu'(브리지 update 내부 CPU)를
  //   서로 다른 라벨로 분리 계측한다(recordFrame 은 hostFrame 라벨). frame-budget/cap 제어는 hostFrame 만 본다.
  astra.profiler = attempt('astra.core.profiler', () => (ProfilerCore && typeof ProfilerCore.createProfiler === 'function'
    ? ProfilerCore.createProfiler({ capacity: 240, budgetMs: HOST_FRAME_BUDGET_MS, maxLabels: 64, clock: now }) : null));
  astra.stream = attempt('astra.csm.stream', () => AstraCsmStreamAdapter.createAstraResourceStreamAdapter(StreamCore, RecoveryCore, astra.profiler || ProfilerCore, { name: 'v49_main_stream_adapter', clock: now, frameLabel: 'hostFrame' }));
  astra.melee = attempt('astra.melee', () => AstraMeleeCcdAdapter.createAstraMeleeSweepAdapter(THREE, AdvCcd, { name: 'v49_main_melee_adapter' }));
  astra.visibility = attempt('astra.gfx.visibility', () => AstraAdaptiveGfxAdapter.createAstraVisibilityAdapter(THREE, VisCore, { name: 'v49_main_visibility_adapter' }));
  astra.indirect = attempt('astra.gfx.indirect', () => AstraAdaptiveGfxAdapter.createAstraIndirectLightAdapter(THREE, GICore, { name: 'v49_main_indirect_adapter' }));
  astra.gpuFootprint = attempt('astra.gfx.footprint', () => AstraAdaptiveGfxAdapter.createAstraGpuFootprintAndBackendAdapter(FpCore, WgCore, {
    name: 'v49_main_gpu_adapter', budgetMB: H.isMobile ? 150 : 512,
  }));
  /* ── v87 — ASTRA #561~#564 순수 CPU 계획/참조 어댑터(합성 표본 자가검사 통과 시에만 유지) ───────────── */
  astra.v87 = attempt('astra.v87.planners', () => {
    const h = createAstraCpuPlannersV87({ isMobile: !!H.isMobile });
    if (!h || !h.selfTest || h.selfTest.allOk !== true) throw new Error('v87 astra cpu planner selftest failed');
    return h;
  });

  /* ── 상태 ─────────────────────────────────────────────────────────────── */
  const _tmpVec3 = (THREE && typeof THREE.Vector3 === 'function') ? new THREE.Vector3() : null;
  const attached = { flickerLights: new WeakSet() };
  let floorState = { mat: null, puddleAttached: false };
  let lastHeroRoot = null;
  let locoMoved = false;
  let prewarmSeq = 0;
  let prewarmJobId = null;
  let prewarmQueueId = null;
  let prewarmJobPending = false;
  let prewarmDone = 0;
  let prewarmRuns = 0;
  let prewarmEnqueued = 0;
  let prewarmEnqueueRejects = 0;
  let prewarmLastEnqueue = null;
  let prewarmFloorTag = null;
  // ?v=93 — 모바일 최적화 어댑터가 중복 제거한 «대표 재질»만 넣는 프리워밍 잡(완료 시 스케줄러 기록 정리 · 완료/실패 결과는 verify 로 조회).
  let prewarmV93Enqueued = 0;
  let prewarmV93Rejected = 0;
  const prewarmV93Jobs = [];
  const prewarmV93Status = new Map(); // qid → 'done' | 'failed' (완료 레코드가 정리된 뒤에도 verify 결과 유지)
  let lastPlayer = null;
  let vignettePulses = 0;
  let hitCount = 0;
  let flickerAttached = 0;
  /* DOT 반례① — 재질 부착 수명 추적: 영웅 재질 교체 · 적 퇴장 · material.dispose() · bridge.dispose()
     때 glint/hitFeel 패치를 부착의 역순(hitFeel → glint)으로 해제해 강한 Map 참조·패치 누적을 막는다. */
  const matOwners = new Map(); // material → { glint, hitFeel, hero, enemyRoots:Set, order:[], seq, attachedAny }
  let matOwnerSeq = 0;
  let heroMats = new Set();
  const enemyRootMats = new Map(); // Object3D root → Set<material>
  const skippedDisposed = new WeakSet(); // material.dispose() 로 자동 해제된 재질 — 다시 패치하지 않는다
  const MAX_ENEMY_ROOTS = 32;
  let matAttachOps = 0;
  let matDetachOps = 0;
  let enemyReleases = 0;

  /* v85 실배선 상태 */
  const wire = {
    frameSeq: 0, floorSeq: 0, theme: null,
    caustics: { defined: false, leases: [], attached: 0, updates: 0, target: null },
    drift: { attached: false, preset: null, updates: 0 },
    shafts: { attached: false, preset: null, updates: 0 },
    barrier: { attached: false, raised: false, lowering: false, updates: 0, raises: 0 },
    ripples: { attached: false, spawns: 0, updates: 0 },
    footsteps: 0,
    phase: { lease: null, attached: false, phase: null, transitions: 0, updates: 0 },
    csm: { attached: false, updates: 0, prev: null, activeCascade: 0, lastTotalIntensity: null, lastIntensities: null, lastShadowCasting: null, attachCount: 0 },
    vis: { evaluated: 0, visible: 0, frustumCulled: 0, targets: new Set(), frames: 0 },
    combat: { snapshots: 0, traces: 0, traceHits: 0, commits: 0, committedHits: 0, actors: new Map(), actorReleases: 0, projectileSteps: 0 },
    melee: { swings: 0, sweeps: 0, hits: 0, targets: new Map(), poses: new Map(), weapon: false, lastBest: null, lastEvaluated: 0 },
    replay: { events: 0, records: 0, okVerifies: 0, inputs: [], state: { hits: 0, kills: 0, dmg: 0, score: 0 }, last: null },
    indirect: { probeSets: 0, materialUpdates: 0, materialRegs: 0, mats: new Map(), seq: 0, lastSample: null },
    footprint: {
      scans: 0, scanned: 0, admitted: 0, rejected: 0, usedMB: 0, withinBudget: null, negotiated: null,
      partialSample: false, sampleLimit: FOOTPRINT_SAMPLE_LIMIT, candidates: 0,
      // DOT RECHECK #7960158592 — withinBudget 는 admitted-only(어댑터 budget 합산)라 reject 가 있어도 true 가 될 수 있다.
      // 표본 전체가 예산 안이었는지는 sampleWithinBudget(rejected === 0)으로 따로 진단한다.
      sampleWithinBudget: null,
    },
    cap: {
      calls: 0, periodicCalls: 0, cap: 100, effectiveCap: 100, fallback: false, applied: false, fallbackCount: 0, last: null,
      optionalEnabled: true, lastValidCap: null, everValid: false, holds: 0, recoveries: 0, initialFallbacks: 0,
      initialFallbackApplied: false, capChanges: 0, optionalToggles: 0, pending: null, pendingCount: 0,
      lastPollFrame: 0, lastBasis: null,
    },
    importance: {
      runs: 0, overBudget: 0, overBudgetFrames: 0, requiredTicks: 0, lastSelected: [], lastDeferred: [],
      lastRefresh: { indirect: 0, footprint: 0 },
      attempts: { indirect: 0, footprint: 0 }, successes: { indirect: 0, footprint: 0 }, failures: { indirect: 0, footprint: 0 },
      lastFailure: { indirect: null, footprint: null },
    },
    // v87 — ASTRA #561~#564 순수 CPU 계획/참조(권고·미리보기 전용)
    v87: { postfxRuns: 0, terrainRuns: 0, lastPostfxFrame: -1, lastPostfx: null, lastTerrain: null, lastTerrainTheme: null },
    stream: {
      profilerFrames: 0, records: 0, ualRequests: 0, ualSettled: 0, ualFailed: 0, lastFrameMs: 0,
      bridgeCpuMs: 0, hostFrameMs: 0, hostFrameSource: null,
    },
  };
  let lastUpdateT0 = null;

  /* ── 훅 헬퍼 ─────────────────────────────────────────────────────────── */
  function getScene() { try { return typeof H.getScene === 'function' ? H.getScene() : null; } catch (e) { return null; } }
  function getCamera() { try { return typeof H.getCamera === 'function' ? H.getCamera() : null; } catch (e) { return null; } }
  function getWorldScale() {
    try {
      const s = typeof H.getWorldScale === 'function' ? H.getWorldScale() : 1;
      return (typeof s === 'number' && Number.isFinite(s) && s > 0) ? s : 1;
    } catch (e) { return 1; }
  }
  function getEnemies() { try { return typeof H.getEnemies === 'function' ? (H.getEnemies() || []) : []; } catch (e) { return []; } }
  function getSunLight() { try { return typeof H.getSunLight === 'function' ? H.getSunLight() : null; } catch (e) { return null; } }
  function getSunDirection() { try { return typeof H.getSunDirection === 'function' ? H.getSunDirection() : null; } catch (e) { return null; } }
  function isBossFloor() { try { return typeof H.isBossFloor === 'function' ? !!H.isBossFloor() : false; } catch (e) { return false; } }
  function getBossPhase() { try { return typeof H.getBossPhase === 'function' ? H.getBossPhase() : null; } catch (e) { return null; } }
  function getPlayerState() { try { return typeof H.getPlayerState === 'function' ? H.getPlayerState() : null; } catch (e) { return null; } }
  /** 호스트 프레임 통계(실제 rAF 프레임 간격 ms · p95 · 티어) — 브리지 내부 CPU 와 분리된 «게임 프레임» 계측. */
  function getHostFrameStats() { try { return typeof H.getHostFrameStats === 'function' ? (H.getHostFrameStats() || null) : null; } catch (e) { return null; } }
  function playerNow() {
    try { return (typeof H.getPlayer === 'function' ? (H.getPlayer() || {}) : {}) || {}; } catch (e) { return {}; }
  }

  function floorMaterial() {
    try { return (typeof H.getFloorMaterial === 'function' && H.getFloorMaterial()) || null; } catch (e) { return null; }
  }
  function themeNow() {
    try { return (typeof H.getTheme === 'function' && H.getTheme()) || null; } catch (e) { return null; }
  }
  function collectStandardMats(root, out) {
    if (!root || typeof root.traverse !== 'function') return;
    root.traverse((o) => {
      if (!o || !o.isMesh) return;
      const mat = o.material;
      if (Array.isArray(mat)) { for (const mm of mat) if (mm && mm.isMeshStandardMaterial) out.push(mm); }
      else if (mat && mat.isMeshStandardMaterial) out.push(mat);
    });
  }

  function removeOrderKind(st, kind) {
    const idx = st.order.indexOf(kind);
    if (idx >= 0) st.order.splice(idx, 1);
  }
  function ensureMatOwner(mat) {
    let st = matOwners.get(mat);
    if (!st) {
      st = { glint: false, hitFeel: false, hero: false, enemyRoots: new Set(), order: [], seq: ++matOwnerSeq, attachedAny: false };
      matOwners.set(mat, st);
    }
    return st;
  }
  function attachTrackedMaterial(mat, kind) {
    const st = ensureMatOwner(mat);
    const mod = kind === 'glint' ? m.glint : m.hitFeel;
    if (!mod || st[kind]) return st;
    try {
      const n = mod.attach(mat);
      if (n > 0) { st[kind] = true; st.order.push(kind); st.attachedAny = true; matAttachOps += 1; }
    } catch (e) { /* noop */ }
    return st;
  }
  function detachTrackedMaterial(mat) {
    const st = matOwners.get(mat);
    if (!st) return 0;
    let removed = 0;
    for (let i = st.order.length - 1; i >= 0; i -= 1) {
      const kind = st.order[i];
      if (kind === 'hitFeel' && m.hitFeel) { try { removed += m.hitFeel.detach(mat) || 0; } catch (e) { /* noop */ } }
      else if (kind === 'glint' && m.glint) { try { removed += m.glint.detach(mat) || 0; } catch (e) { /* noop */ } }
    }
    st.order.length = 0; st.glint = false; st.hitFeel = false;
    matOwners.delete(mat);
    matDetachOps += 1;
    return removed;
  }
  function releaseMatOwner(mat, kind, root) {
    const st = matOwners.get(mat);
    if (!st) return;
    if (kind === 'hero') st.hero = false;
    else if (kind === 'enemy' && root) st.enemyRoots.delete(root);
    if (!st.hero && st.enemyRoots.size === 0) detachTrackedMaterial(mat);
  }
  function releaseEnemyRoot(root) {
    const mats = enemyRootMats.get(root);
    if (!mats) return false;
    enemyRootMats.delete(root);
    for (const mat of mats) releaseMatOwner(mat, 'enemy', root);
    enemyReleases += 1;
    return true;
  }
  function syncHeroMaterials(hr) {
    const mats = [];
    if (hr) collectStandardMats(hr, mats);
    const cur = new Set();
    for (const mat of mats) if (!skippedDisposed.has(mat)) cur.add(mat);
    for (const old of heroMats) if (!cur.has(old)) releaseMatOwner(old, 'hero', null);
    for (const mat of cur) {
      const st = ensureMatOwner(mat);
      st.hero = true;
      if (m.glint && !st.glint) attachTrackedMaterial(mat, 'glint');
      if (m.hitFeel && !st.hitFeel) attachTrackedMaterial(mat, 'hitFeel');
    }
    heroMats = cur;
  }
  function isEnemyRootActive(root, activeSet) {
    if (activeSet) return activeSet.has(root);
    if (!root) return false;
    if (root.visible === false) return false;
    if (Object.prototype.hasOwnProperty.call(root, 'parent') && root.parent === null) return false;
    return true;
  }
  /** 적 퇴장(사망/씬 정리)과 외부 material.dispose() 로 어댑터에서 빠진 재질을 정리한다. */
  function reconcileTrackedMaterials() {
    if (enemyRootMats.size > 0) {
      let activeSet = null;
      if (typeof H.getActiveEnemyRoots === 'function') {
        try { activeSet = new Set(H.getActiveEnemyRoots() || []); } catch (e) { activeSet = null; }
      }
      for (const root of Array.from(enemyRootMats.keys())) {
        if (!isEnemyRootActive(root, activeSet)) releaseEnemyRoot(root);
      }
    }
    for (const [mat, st] of Array.from(matOwners.entries())) {
      if (!st.attachedAny) continue;
      if (st.glint && m.glint && typeof m.glint.hasMaterial === 'function' && !m.glint.hasMaterial(mat)) { st.glint = false; removeOrderKind(st, 'glint'); matDetachOps += 1; }
      if (st.hitFeel && m.hitFeel && typeof m.hitFeel.hasMaterial === 'function' && !m.hitFeel.hasMaterial(mat)) { st.hitFeel = false; removeOrderKind(st, 'hitFeel'); matDetachOps += 1; }
      if (!st.glint && !st.hitFeel) {
        // 어댑터가 모두 놓친 재질 = material.dispose() 등으로 자동 해제됨 → 추적·소유자 집합에서 제거(강한 참조 누수 방지)
        skippedDisposed.add(mat);
        heroMats.delete(mat);
        for (const root of st.enemyRoots) {
          const set = enemyRootMats.get(root);
          if (set) { set.delete(mat); if (set.size === 0) enemyRootMats.delete(root); }
        }
        matOwners.delete(mat);
      }
    }
  }
  function detachAllTracked() {
    const entries = Array.from(matOwners.entries()).sort((a, b) => b[1].seq - a[1].seq);
    for (const [mat] of entries) { try { detachTrackedMaterial(mat); } catch (e) { mark('dispose.mats', e); } }
    matOwners.clear(); heroMats.clear(); enemyRootMats.clear();
  }

  /* ══════════════════════════════════════════════════════════════════════
     v85 실배선 — #497/#504 시각 모듈 6종
     ══════════════════════════════════════════════════════════════════════ */
  /* ── ① WaterCausticsGroundV49 — AstraShaderAdapter(#511) 'caustics' 슬롯으로 분수대 물 재질에 패치 ── */
  function detachCaustics() {
    for (const lease of wire.caustics.leases) {
      try { if (lease && typeof lease.release === 'function') lease.release(); } catch (e) { mark('caustics.release', e); }
    }
    wire.caustics.leases = [];
    wire.caustics.target = null;
    wire.caustics.attached = 0;
  }
  function ensureCausticsDefined() {
    if (wire.caustics.defined || !astra.shaderAdapter || !m.caustics) return wire.caustics.defined;
    try {
      astra.shaderAdapter.define({
        id: 'v85_caustics', slot: 'caustics', programKey: CausticsEmbersBarrier.CAUSTICS_PROGRAM_KEY,
        injectVertex: CausticsEmbersBarrier.injectCausticsVertex, injectFragment: CausticsEmbersBarrier.injectCausticsFragment,
        uniforms: m.caustics.uniforms, uniformNames: CausticsEmbersBarrier.CAUSTICS_UNIFORM_NAMES, effect: m.caustics,
      });
      wire.caustics.defined = true;
      mark('caustics.define', null);
    } catch (e) { mark('caustics.define', e); }
    return wire.caustics.defined;
  }
  function wireCaustics(theme, scene) {
    if (!m.caustics || !scene || typeof scene.traverse !== 'function') return;
    if (theme !== 'village') return; // 물이 있는 아르덴 분수대(마을)에만 패치
    if (!ensureCausticsDefined()) return;
    const mats = [];
    scene.traverse((o) => {
      if (!o || !o.isMesh) return;
      const nm = String(o.name || '');
      if (!/FountainWater/i.test(nm)) return;
      const mat = o.material;
      if (mat && (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) && mats.indexOf(mat) < 0) mats.push(mat);
    });
    for (const mat of mats.slice(0, 4)) {
      try {
        const lease = astra.shaderAdapter.attach(mat, 'v85_caustics');
        if (lease && lease.ok) { wire.caustics.leases.push(lease); wire.caustics.target = mat; }
      } catch (e) { mark('caustics.attach', e); }
    }
    wire.caustics.attached = wire.caustics.leases.length;
    if (wire.caustics.attached > 0) mark('caustics.attach', null);
  }

  /* ── ② AmbientLeafAshDriftV49 — 필드·던전 재/불씨 드리프트(마을은 v84 빛 톤 보존을 위해 미부착) ── */
  function wireDrift(theme, scene) {
    if (!m.drift) return;
    // 마을(?v=84 아르덴 성 빛 톤)은 건드리지 않는다 — 부유 입자가 화면 전역에 과하게 보이는 것을 막는다.
    if (!scene || typeof scene.add !== 'function' || theme === 'village') {
      if (wire.drift.attached) { try { m.drift.detach(); } catch (e) { /* noop */ } wire.drift.attached = false; wire.drift.preset = null; }
      return;
    }
    const preset = DRIFT_PRESET_BY_THEME[theme] || 'abyss';
    if (wire.drift.preset !== preset) {
      try { m.drift.setPreset(preset); } catch (e) { mark('drift.preset', e); }
    }
    if (!wire.drift.attached) {
      try { m.drift.attach(scene); wire.drift.attached = true; } catch (e) { mark('drift.attach', e); }
    }
    wire.drift.preset = preset;
  }

  /* ── ③ CatacombLightShaftsV49 — 던전(지하묘지·회랑·심연) 창살 빛줄기+먼지 ── */
  function wireShafts(theme, scene) {
    if (!m.shafts) return;
    if (!scene || DUSK_THEMES[theme] || !SHAFT_PRESET_BY_THEME[theme]) {
      if (wire.shafts.attached) { try { m.shafts.detach(); } catch (e) { /* noop */ } wire.shafts.attached = false; wire.shafts.preset = null; }
      return;
    }
    const preset = SHAFT_PRESET_BY_THEME[theme];
    if (wire.shafts.preset !== preset) { try { m.shafts.setPreset(preset); } catch (e) { mark('shafts.preset', e); } }
    if (!wire.shafts.attached) {
      try { m.shafts.attach(scene); wire.shafts.attached = true; } catch (e) { mark('shafts.attach', e); }
    }
    try {
      const ws = getWorldScale(); const p = playerNow();
      if (m.shafts.group && typeof m.shafts.group.position.set === 'function') m.shafts.group.position.set(num(p.x) * ws, 0, num(p.z) * ws);
    } catch (e) { /* noop */ }
    wire.shafts.preset = preset;
  }

  /* ── ④ BossArenaBarrierV49 — 보스방 아레나 결계 벽 ── */
  function wireBarrier(theme, scene) {
    if (!m.barrier) return;
    const want = !!scene && isBossFloor() && !DUSK_THEMES[theme];
    if (!want) {
      if (wire.barrier.attached) {
        try { m.barrier.lower(0); m.barrier.detach(); } catch (e) { /* noop */ }
        wire.barrier.attached = false; wire.barrier.raised = false; wire.barrier.lowering = false;
      }
      return;
    }
    try {
      const ws = getWorldScale();
      const b = typeof H.getArenaBounds === 'function' ? H.getArenaBounds() : null;
      if (b && Number.isFinite(b.x) && Number.isFinite(b.z)) {
        const r = Math.min(num(b.x), num(b.z)) * ws * 0.9;
        m.barrier.setRadius(Math.max(1.5, Math.min(20, r)));
      }
      m.barrier.setPosition(0, 0, 0);
    } catch (e) { mark('barrier.place', e); }
    if (!wire.barrier.attached) {
      try { m.barrier.attach(scene); wire.barrier.attached = true; } catch (e) { mark('barrier.attach', e); }
    }
    try { if (m.barrier.raise(0.9)) { wire.barrier.raised = true; wire.barrier.lowering = false; wire.barrier.raises += 1; } } catch (e) { mark('barrier.raise', e); }
  }

  /* ── ⑤ WaterStepRippleV49 — 던전·필드 발밑 물결 링 (도보 이벤트 연결) ── */
  function wireRipples(theme, scene) {
    if (!m.ripples) return;
    const want = !!scene && !DUSK_THEMES[theme]; // 마을(잔디·석판)은 제외
    if (!want) {
      if (wire.ripples.attached) { try { m.ripples.detach(); } catch (e) { /* noop */ } wire.ripples.attached = false; }
      return;
    }
    if (!wire.ripples.attached) {
      try { m.ripples.attach(scene); wire.ripples.attached = true; } catch (e) { mark('ripples.attach', e); }
    }
    try { m.ripples.clear(); } catch (e) { /* noop */ }
  }
  function onFootstep(x, z) {
    if (disposed) return -1;
    wire.footsteps += 1;
    if (!m.ripples || !wire.ripples.attached) return -1;
    try {
      const ws = getWorldScale();
      const idx = m.ripples.spawn({ x: num(x) * ws, z: num(z) * ws }, 0.7 * clamp(wire.cap.cap / 100, 0.2, 1));
      if (idx >= 0) wire.ripples.spawns += 1;
      return idx;
    } catch (e) { mark('ripples.spawn', e); return -1; }
  }

  /* ── ⑥ BossPhaseAtmosphereV49 — #506 소유권(sceneAdapter)으로 안개·하늘 클레임 후 attach ── */
  function releasePhaseAtmo() {
    if (wire.phase.lease) {
      try { wire.phase.lease.release(); } catch (e) { mark('phase.release', e); }
      wire.phase.lease = null;
    }
    wire.phase.attached = false; wire.phase.phase = null;
  }
  function wirePhaseAtmo(theme, scene) {
    releasePhaseAtmo();
    if (!m.phaseAtm || !scene || !astra.sceneAdapter) return;
    if (DUSK_THEMES[theme] || !isBossFloor()) return;
    // 키라이트는 CSM 이 대체하므로 대상에서 제외(안개·하늘만 클레임).
    const target = {
      scene, fog: scene.fog || null,
      sky: (scene.background && scene.background.isColor === true) ? scene.background : null,
    };
    try {
      const res = astra.sceneAdapter.attachAtmosphere('v85_boss_phase', m.phaseAtm, target);
      if (res && res.ok && res.lease) {
        wire.phase.lease = res.lease; wire.phase.attached = true;
        try { m.phaseAtm.snap('phase1'); } catch (e) { /* noop */ }
        wire.phase.phase = 'phase1';
        mark('phase.attach', null);
      } else {
        mark('phase.attach', new Error((res && res.reason) || 'attach-rejected'));
      }
    } catch (e) { mark('phase.attach', e); }
  }

  /* ══════════════════════════════════════════════════════════════════════
     v85 실배선 — #527 AstraCsmShadowAdapter (DOT 유의사항: intensity 중첩·중복 그림자 금지)
     ══════════════════════════════════════════════════════════════════════ */
  function restoreCsmSwap() {
    if (wire.csm.prev && wire.csm.prev.light) {
      // 호스트(applyThemeEnvV48)가 테마 전환 때 이미 새 intensity 를 넣었다면 그대로 두고, 아직 0 일 때만 되돌린다.
      try { if (wire.csm.prev.light.intensity === 0) wire.csm.prev.light.intensity = wire.csm.prev.intensity; } catch (e) { /* noop */ }
      try { wire.csm.prev.light.castShadow = wire.csm.prev.castShadow; } catch (e) { /* noop */ }
    }
    wire.csm.prev = null;
    if (astra.csm && wire.csm.attached) { try { astra.csm.detach(); } catch (e) { /* noop */ } }
    wire.csm.attached = false;
  }
  function createCsmFor(sun) {
    const old = astra.csm;
    if (old) { try { old.dispose(); } catch (e) { mark('astra.csm.dispose', e); } }
    const opts = { name: 'v49_main_csm_adapter', mobile: !!H.isMobile };
    // 아이소메트릭 카메라의 «시선 깊이»(줌 9~30 → 대략 9~32)가 중간 캐스케이드 [~13.7, ~34.5] 안에 들어오도록
    //   near 0.5 · far 100 고정 + 중간 캐스케이드 해상도를 올려 기존 V48.sunShadow(1024/extent15)와 비슷한 텍셀을 유지한다.
    opts.near = 0.5; opts.far = 100;
    opts.cascadeResolutions = H.isMobile ? [512, 512, 256] : [1024, 1024, 512];
    if (sun && sun.isLight === true) {
      if (Number.isFinite(sun.intensity)) opts.intensity = clamp(sun.intensity, 0, 100);
      if (sun.color && typeof sun.color.getHex === 'function') {
        const hex = sun.color.getHex();
        if (Number.isInteger(hex) && hex >= 0 && hex <= 0xffffff) opts.color = hex;
      }
    }
    let dir = null;
    try { dir = getSunDirection(); } catch (e) { dir = null; }
    if (Array.isArray(dir) && dir.length === 3 && dir.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      // getSunDirection 은 «태양을 향하는» 방향 → CSM lightDirection 은 «빛이 진행하는» 방향(-dir).
      const tx = -num(dir[0]), ty = -num(dir[1]), tz = -num(dir[2]);
      if (Math.hypot(tx, ty, tz) > 1e-6) opts.lightDirection = [tx, ty, tz];
    }
    astra.csm = attempt('astra.csm.shadow', () => AstraCsmStreamAdapter.createAstraCsmShadowAdapter(THREE, CsmCore, opts));
    astra.csmRecreated += 1;
    return astra.csm;
  }
  function wireCsm(theme) {
    restoreCsmSwap();
    const sun = getSunLight();
    if (!sun || sun.isLight !== true) return;
    // 테마별 태양 밝기·색과 «같은 노출»로 어댑터를 다시 만든다(총 intensity == 단일 태양).
    const csm = createCsmFor(sun);
    if (!csm) return;
    try { csm.setCascadeLightMode('active'); } catch (e) { /* 기본값 active */ }
    const scene = getScene();
    const shadowOn = !!(renderer && renderer.shadowMap && renderer.shadowMap.enabled === true);
    if (!scene || DUSK_THEMES[theme] || !shadowOn) return; // 마을·iOS(그림자 패스 off)에서는 계획/업데이트만
    try {
      const prev = { light: sun, intensity: sun.intensity, castShadow: sun.castShadow };
      const group = csm.attachTo(scene);
      if (group && group.isObject3D) {
        wire.csm.prev = prev;
        wire.csm.attached = true;
        wire.csm.attachCount += 1;
        // 단일 태양 대체: 기존 V48.sunShadow 라이트는 끄고 CSM 활성 캐스케이드 1개만 같은 intensity 로 켠다.
        sun.intensity = 0;
        sun.castShadow = false;
        mark('csm.attach', null);
      }
    } catch (e) { mark('csm.attach', e); }
  }
  function computeFocusDepth(camera) {
    try {
      const p = playerNow(); const ws = getWorldScale();
      const px = num(p.x) * ws, py = 1.4 * ws, pz = num(p.z) * ws;
      const dx = camera.position.x - px, dy = camera.position.y - py, dz = camera.position.z - pz;
      const d = Math.hypot(dx, dy, dz);
      return Number.isFinite(d) && d > 0 ? d : 20;
    } catch (e) { return 20; }
  }

  /* ══════════════════════════════════════════════════════════════════════
     v85 실배선 — #518 전투 브로드페이즈·리플레이 · #530 근접 CCD
     ══════════════════════════════════════════════════════════════════════ */
  function arenaBoundsWorld(ws) {
    try {
      const b = typeof H.getArenaBounds === 'function' ? H.getArenaBounds() : null;
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.z)) return null;
      const bx = Math.max(1, num(b.x)) * ws, bz = Math.max(1, num(b.z)) * ws;
      return { min: [-bx, 0, -bz], max: [bx, 10 * ws, bz] };
    } catch (e) { return null; }
  }
  function reconcileCombatActors() {
    if (!astra.broadphase) return;
    const ws = getWorldScale();
    const want = new Map();
    const heroRoot = typeof H.getHeroRoot === 'function' ? (() => { try { return H.getHeroRoot(); } catch (e) { return null; } })() : null;
    if (heroRoot) want.set('hero', { root: heroRoot, radius: 0.5 * ws, height: 1.8 * ws, meta: { kind: 'hero' } });
    for (const en of getEnemies()) {
      if (!en || !en.root || en.id == null) continue;
      want.set('en:' + en.id, {
        root: en.root, radius: Math.max(0.2, num(en.radius) || 0.5) * ws, height: Math.max(0.5, num(en.height) || 1.8) * ws,
        meta: { kind: 'enemy', boss: !!en.boss },
      });
    }
    for (const [key, rec] of Array.from(wire.combat.actors.entries())) {
      if (!want.has(key)) {
        try { rec.handle.release(); } catch (e) { /* noop */ }
        wire.combat.actors.delete(key);
        wire.combat.actorReleases += 1;
      }
    }
    for (const [key, spec] of want.entries()) {
      if (wire.combat.actors.has(key)) continue;
      if (wire.combat.actors.size >= 48) break;
      try {
        const handle = astra.broadphase.registerActor(spec.root, { radius: spec.radius, height: spec.height, meta: spec.meta });
        if (handle && handle.kind === 'astra_combat_actor') wire.combat.actors.set(key, { handle, root: spec.root });
      } catch (e) { mark('combat.register', e); }
    }
  }
  function syncCombatSnapshot() {
    if (!astra.broadphase) return null;
    try {
      reconcileCombatActors();
      const info = astra.broadphase.syncSnapshot();
      if (info && info.frame) wire.combat.snapshots += 1;
      return info;
    } catch (e) { mark('combat.snapshot', e); return null; }
  }
  /** 적 투사체 1틱 이동 선분(p0→p1)을 실제 액터·아레나 경계로 스윕·커밋(검증용 · 게임 데미지는 기존 경로 유지). */
  function onProjectileStep(q) {
    if (disposed) return null;
    wire.combat.projectileSteps += 1;
    if (!astra.broadphase || !q) return null;
    try {
      const ws = getWorldScale();
      const p0 = [num(q.x0) * ws, 1.35 * ws, num(q.z0) * ws];
      const p1 = [num(q.x1) * ws, 1.35 * ws, num(q.z1) * ws];
      syncCombatSnapshot();
      const query = { p0, p1, radius: clamp(num(q.radius) || 0.12, 0.05, 2), pierce: 0 };
      const bounds = arenaBoundsWorld(ws);
      if (bounds) query.bounds = bounds;
      const res = astra.broadphase.traceProjectile(query);
      if (!res || res.ok !== true) return null;
      wire.combat.traces += 1;
      wire.combat.traceHits += res.hitCount || 0;
      if ((res.hitCount || 0) > 0) {
        const commit = astra.broadphase.commitHits(res, {});
        if (commit && commit.committedCount != null) {
          wire.combat.commits += 1;
          wire.combat.committedHits += commit.committedCount || 0;
        }
      }
      return res.hitCount > 0 ? { hitCount: res.hitCount, stopKind: res.stopKind } : null;
    } catch (e) { mark('combat.trace', e); return null; }
  }

  function reconcileMeleeTargets() {
    if (!astra.melee) return;
    const ws = getWorldScale();
    const want = new Map();
    for (const en of getEnemies()) {
      if (!en || !en.root || en.id == null) continue;
      want.set('en:' + en.id, en);
    }
    for (const [id, h] of Array.from(wire.melee.targets.entries())) {
      if (!want.has(id)) { try { h.release(); } catch (e) { /* noop */ } wire.melee.targets.delete(id); wire.melee.poses.delete(id); }
    }
    for (const [id, en] of want.entries()) {
      if (wire.melee.targets.has(id)) continue;
      if (wire.melee.targets.size >= 32) break;
      try {
        // object 대신 중신(몸통 중간 높이) 명시 포즈를 매 프레임 setTargetPose 로 넣는다.
        const h = astra.melee.registerTarget(id, { radius: Math.max(0.2, num(en.radius) || 0.5) * ws, priority: en.boss ? 2 : 1, active: true });
        if (h && h.kind === 'melee_target_handle') wire.melee.targets.set(id, h);
      } catch (e) { mark('melee.target', e); }
    }
  }
  function updateMeleeTargetPoses() {
    if (!astra.melee || wire.melee.targets.size === 0) return;
    const ws = getWorldScale();
    for (const en of getEnemies()) {
      if (!en || !en.root || en.id == null) continue;
      const id = 'en:' + en.id;
      if (!wire.melee.targets.has(id)) continue;
      try {
        let x = 0, y = 0, z = 0;
        if (typeof en.root.getWorldPosition === 'function' && _tmpVec3) {
          en.root.updateWorldMatrix(true, false);
          en.root.getWorldPosition(_tmpVec3);
          x = _tmpVec3.x; y = _tmpVec3.y; z = _tmpVec3.z;
        } else if (en.root.position) {
          x = num(en.root.position.x); y = num(en.root.position.y); z = num(en.root.position.z);
        }
        const mid = Math.max(0.5, num(en.height) || 1.8) * ws * 0.5;
        const p = [x, y + mid, z];
        const prev = wire.melee.poses.get(id) || p;
        astra.melee.setTargetPose(id, { p0: prev, p1: p });
        wire.melee.poses.set(id, p);
      } catch (e) { mark('melee.pose', e); }
    }
  }
  /** 근접 스킬 시전 순간 — 무기 캡슐(휘두르기 이동)을 만들어 적 최초 접촉을 CCD 로 검증. */
  function onMeleeSwing(spec) {
    if (disposed) return null;
    wire.melee.swings += 1;
    if (!astra.melee) return null;
    const s = spec || {};
    const sid = String(s.skillId || 'attack');
    if (sid.indexOf('potion') >= 0) return null;
    try {
      if (!wire.melee.weapon) {
        astra.melee.registerWeapon('hero_weapon', { bladeRadius: 0.22, meta: { kind: 'hero' } });
        wire.melee.weapon = true;
      }
      const ws = getWorldScale();
      const ps = getPlayerState();
      const px = num(ps && ps.x), pz = num(ps && ps.z);
      const fsrc = (s.facing && Number.isFinite(s.facing.x) && Number.isFinite(s.facing.z)) ? s.facing : (ps && ps.facing);
      let dx = num(fsrc && fsrc.x), dz = num(fsrc && fsrc.z);
      let len = Math.hypot(dx, dz);
      if (!(len > 1e-6)) { dx = 0; dz = -1; len = 1; }
      dx /= len; dz /= len;
      const reach = clamp(num(s.reach) || 2.4, 0.8, 6) * ws;
      const y = 1.05 * ws;
      const ax = px * ws, az = pz * ws;
      const ang = Math.atan2(dx, dz);
      const swing = 0.65 * clamp(num(s.cone) > 0 ? num(s.cone) / 0.6 : 1, 0.4, 1.4);
      const p0x = ax + Math.sin(ang - swing) * reach * 0.55, p0z = az + Math.cos(ang - swing) * reach * 0.55;
      const p1x = ax + Math.sin(ang) * reach * 0.55, p1z = az + Math.cos(ang) * reach * 0.55;
      astra.melee.setWeaponCapsule('hero_weapon', {
        a0: [ax, y, az], a1: [ax, y, az], b0: [p0x, y, p0z], b1: [p1x, y, p1z], bladeRadius: 0.22,
      });
      reconcileMeleeTargets();
      updateMeleeTargetPoses();
      const res = astra.melee.sweepWeapon('hero_weapon', undefined, {});
      if (res && res.kind === 'melee_sweep') {
        wire.melee.sweeps += 1;
        wire.melee.hits += res.hitCount || 0;
        wire.melee.lastEvaluated = res.evaluated || 0;
        wire.melee.lastBest = res.best ? Object.freeze({ targetId: res.best.targetId, t: res.best.t }) : null;
        return res.hitCount > 0 ? { hitCount: res.hitCount, best: wire.melee.lastBest } : null;
      }
      return null;
    } catch (e) { mark('melee.sweep', e); return null; }
  }

  /* ── #518 리플레이 — 실제 피격/처치 이벤트를 고정 스텝 테이프로 record→verify ── */
  function replayStep(state, input) {
    const st = { hits: state.hits, kills: state.kills, dmg: state.dmg, score: state.score };
    if (input && input.k === 1) {
      st.hits += 1; st.dmg += input.d;
      st.score = (st.score + input.d * (input.c ? 2 : 1)) % 1000003;
    } else if (input && input.k === 2) {
      st.kills += 1;
      st.score = (st.score + 17) % 1000003;
    }
    return st;
  }
  function flushReplay() {
    if (!astra.replayAdapter || wire.replay.inputs.length === 0) return null;
    try {
      const inputs = wire.replay.inputs.slice(0, 64);
      const tape = astra.replayAdapter.record({ initialState: wire.replay.state, seed: 85, stepMs: 16.667, inputs }, replayStep);
      wire.replay.inputs = wire.replay.inputs.slice(inputs.length);
      if (!tape || !Array.isArray(tape.frames)) return null;
      wire.replay.records += 1;
      const v = astra.replayAdapter.verify(tape, replayStep);
      if (v && v.ok === true) {
        wire.replay.okVerifies += 1;
        wire.replay.state = v.state;
        wire.replay.last = Object.freeze({ ok: true, ticks: v.ticks, lastHash: v.lastHash });
      } else {
        wire.replay.last = Object.freeze({ ok: false, kind: v && v.kind, tick: v && v.tick });
        // 검증 실패 시에도 기준 상태를 결정론적으로 전진시켜 다음 테이프가 이어지게 한다.
        let st = wire.replay.state;
        for (const inp of inputs) st = replayStep(st, inp);
        wire.replay.state = st;
      }
      return wire.replay.last;
    } catch (e) { mark('replay.flush', e); return null; }
  }
  function pushReplayEvent(kind, d, c) {
    if (!astra.replayAdapter) return;
    try {
      wire.replay.inputs.push({ k: kind === 'hit' ? 1 : 2, d: clamp(Math.round(num(d)), 0, 1000000), c: c ? 1 : 0 });
      wire.replay.events += 1;
      if (wire.replay.inputs.length >= 16) flushReplay();
    } catch (e) { mark('replay.push', e); }
  }

  /* ── #531 가시성 — 적 루트를 실제 카메라로 evaluate(절두체 컬링 · visible 미변경) ── */
  function reconcileVisibility() {
    if (!astra.visibility) return;
    const want = new Map();
    for (const en of getEnemies()) { if (en && en.root && en.id != null) want.set('en:' + en.id, en); }
    for (const id of Array.from(wire.vis.targets)) {
      if (!want.has(id)) { try { astra.visibility.unregisterTarget(id); } catch (e) { /* noop */ } wire.vis.targets.delete(id); }
    }
    for (const [id, en] of want.entries()) {
      if (wire.vis.targets.has(id)) continue;
      if (wire.vis.targets.size >= 32) break;
      try {
        const h = astra.visibility.registerTarget(id, { mesh: en.root, active: true, meta: { kind: 'enemy' } });
        if (h && h.kind === 'astra_visibility_target_handle') wire.vis.targets.add(id);
      } catch (e) { mark('vis.register', e); }
    }
  }
  function evaluateVisibility(camera) {
    if (!astra.visibility || !camera) return null;
    try {
      if ((wire.frameSeq & 1) === 1) return null; // 격프레임 평가(비용 절감)
      reconcileVisibility();
      const rep = astra.visibility.evaluate(camera, { occlusion: false });
      if (rep && rep.counts) {
        wire.vis.evaluated += 1; wire.vis.frames = rep.frame;
        wire.vis.visible = rep.counts.visible; wire.vis.frustumCulled = rep.counts.frustumCulled;
      }
      return rep;
    } catch (e) { mark('vis.evaluate', e); return null; }
  }

  /* ── #531 간접광 — 장면 조명에서 6로브 프로브 → 영웅 재질 fill(emissive) ── */
  const INDIRECT_PROBE_ID = 'v85_scene';
  const INDIRECT_SCALE = 0.02; // 영웅 재질 emissive fill — 관측 가능한 만큼만(과한 발광 금지)
  /** #543 간접광 갱신 — 실제 성공/실패를 결과 객체({ ok })로 반환한다(실패 시 lastRefresh 를 연장하지 않고 다음 주기 재시도). */
  function refreshIndirect() {
    if (!astra.indirect) return Object.freeze({ ok: false, reason: 'no-adapter' });
    let L = null;
    try { L = typeof H.getSceneLights === 'function' ? (H.getSceneLights() || null) : null; } catch (e) { mark('indirect.refresh', e); return Object.freeze({ ok: false, reason: 'lights-throw' }); }
    if (!L) return Object.freeze({ ok: false, reason: 'no-lights' });
    try {
      const amb = [0, 0, 0], hemiSky = [0, 0, 0], hemiGround = [0, 0, 0];
      if (L.ambient && L.ambient.color && L.ambient.color.isColor) {
        const i = num(L.ambient.intensity);
        amb[0] = num(L.ambient.color.r) * i; amb[1] = num(L.ambient.color.g) * i; amb[2] = num(L.ambient.color.b) * i;
      }
      if (L.hemi && L.hemi.color && L.hemi.groundColor) {
        const i = num(L.hemi.intensity);
        hemiSky[0] = num(L.hemi.color.r) * i; hemiSky[1] = num(L.hemi.color.g) * i; hemiSky[2] = num(L.hemi.color.b) * i;
        hemiGround[0] = num(L.hemi.groundColor.r) * i; hemiGround[1] = num(L.hemi.groundColor.g) * i; hemiGround[2] = num(L.hemi.groundColor.b) * i;
      }
      const dirLights = [];
      for (const lt of [L.sun, L.fill]) {
        if (lt && lt.isLight && lt.isDirectionalLight && lt.color) {
          const i = num(lt.intensity);
          const d = lt.position || { x: 0, y: 1, z: 0 };
          const len = Math.hypot(num(d.x), num(d.y), num(d.z)) || 1;
          dirLights.push({ r: num(lt.color.r) * i, g: num(lt.color.g) * i, b: num(lt.color.b) * i, x: num(d.x) / len, y: num(d.y) / len, z: num(d.z) / len });
        }
      }
      const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
      const PI = Math.PI;
      const lobes = AXES.map((ax) => {
        const up = ax[1] > 0 ? 1 : 0, down = ax[1] < 0 ? 1 : 0, side = 1 - up - down;
        const base = [
          amb[0] + (up ? hemiSky[0] : 0) + (down ? hemiGround[0] : 0) + (side ? (hemiSky[0] + hemiGround[0]) * 0.5 : 0),
          amb[1] + (up ? hemiSky[1] : 0) + (down ? hemiGround[1] : 0) + (side ? (hemiSky[1] + hemiGround[1]) * 0.5 : 0),
          amb[2] + (up ? hemiSky[2] : 0) + (down ? hemiGround[2] : 0) + (side ? (hemiSky[2] + hemiGround[2]) * 0.5 : 0),
        ];
        for (const dl of dirLights) {
          const nd = ax[0] * dl.x + ax[1] * dl.y + ax[2] * dl.z;
          if (nd > 0) { base[0] += dl.r * nd; base[1] += dl.g * nd; base[2] += dl.b * nd; }
        }
        return base.map((v) => clamp(Number.isFinite(v) ? v * PI : 0, 0, 65504));
      });
      astra.indirect.setProbe(INDIRECT_PROBE_ID, lobes);
      wire.indirect.probeSets += 1;
      try {
        const smp = astra.indirect.diffuse({ probe: INDIRECT_PROBE_ID, normal: [0, 1, 0], albedo: [1, 1, 1], ao: 1, metalness: 0 });
        if (smp && smp.rgb) wire.indirect.lastSample = smp.rgb.slice();
      } catch (e) { /* 진단용 샘플 실패는 무시 */ }
      // DOT RECHECK #7960158592 — updateAllMaterials() 의 throw·비정상 반환을 성공으로 덮지 않는다.
      //   ok:false 로 전파 → runImportanceFrame/applyV85Floor 가 lastRefresh 를 연장하지 않아 다음 프레임에 재시도한다.
      let matRes = null;
      try { matRes = astra.indirect.updateAllMaterials(); }
      catch (e) {
        mark('indirect.updateMats', e);
        mark('indirect.refresh', e);
        return Object.freeze({ ok: false, reason: ('update-mats-throw:' + String((e && e.message) || e)).slice(0, 120), lobes: lobes.length, probeSets: wire.indirect.probeSets });
      }
      const upd = classifyIndirectUpdateAllResult(matRes);
      if (!upd.ok) {
        const err = new Error(upd.reason);
        mark('indirect.updateMats', err);
        mark('indirect.refresh', err);
        return Object.freeze({ ok: false, reason: upd.reason, lobes: lobes.length, probeSets: wire.indirect.probeSets });
      }
      wire.indirect.materialUpdates += upd.count;
      mark('indirect.updateMats', null);
      mark('indirect.refresh', null);
      return Object.freeze({ ok: true, lobes: lobes.length, probeSets: wire.indirect.probeSets, updated: upd.count });
    } catch (e) { mark('indirect.refresh', e); return Object.freeze({ ok: false, reason: 'error:' + String((e && e.message) || e).slice(0, 120) }); }
  }
  function syncIndirectMaterials() {
    if (!astra.indirect || wire.indirect.probeSets === 0) return;
    for (const mat of heroMats) {
      if (wire.indirect.mats.has(mat)) continue;
      if (wire.indirect.mats.size >= 8) break;
      if (!mat || !mat.emissive) continue;
      try {
        const handle = astra.indirect.registerMaterial('v85_hero_' + (++wire.indirect.seq), {
          material: mat, probe: INDIRECT_PROBE_ID, rim: false, scale: INDIRECT_SCALE, meta: { kind: 'hero' },
        });
        if (handle && handle.kind === 'astra_indirect_material_handle') {
          wire.indirect.mats.set(mat, handle); wire.indirect.materialRegs += 1;
        }
      } catch (e) { mark('indirect.mat', e); }
    }
    for (const [mat, handle] of Array.from(wire.indirect.mats.entries())) {
      if (heroMats.has(mat)) continue;
      try { handle.release(); } catch (e) { /* noop */ }
      wire.indirect.mats.delete(mat);
    }
  }

  /* ── #531 GPU 텍스처 예산 + WebGPU 협상(폴백 확인) ── */
  /** 씬 텍스처 예산 재스캔 — 성공/실패 결과 객체를 반환하고, 64개 상한 도달 시 partialSample:true 로 표본임을 명시한다. */
  function rescanFootprint() {
    if (!astra.gpuFootprint) return Object.freeze({ ok: false, reason: 'no-adapter', partialSample: false, sampleLimit: FOOTPRINT_SAMPLE_LIMIT });
    try { astra.gpuFootprint.clear(); } catch (e) { /* noop */ }
    try {
      const scene = getScene();
      if (!scene || typeof scene.traverse !== 'function') {
        return Object.freeze({ ok: false, reason: 'no-scene', partialSample: false, sampleLimit: FOOTPRINT_SAMPLE_LIMIT });
      }
      let scanned = 0, admitted = 0, rejected = 0, candidates = 0, truncated = false;
      const seen = new Set();
      scene.traverse((o) => {
        if (!o || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of mats) {
          if (!mat) continue;
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
            const tex = mat[key];
            if (!tex || tex.isTexture !== true || !tex.uuid || seen.has(tex.uuid)) continue;
            const img = tex.image || (tex.source && tex.source.data) || null;
            const w = img && (img.width || img.videoWidth || 0);
            const h = img && (img.height || img.videoHeight || 0);
            if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1 || w > 32768 || h > 32768) continue;
            seen.add(tex.uuid);
            candidates += 1;
            if (scanned >= FOOTPRINT_SAMPLE_LIMIT) { truncated = true; continue; }
            scanned += 1;
            const fmt = tex.type === THREE.HalfFloatType ? 'rgba16f' : (tex.type === THREE.FloatType ? 'rgba32f' : 'rgba8');
            try {
              const r = astra.gpuFootprint.admit('tex:' + String(tex.uuid).slice(0, 8), { width: w, height: h, format: fmt, layers: 1, mips: 1, samples: 1 });
              if (r && r.admitted === true) admitted += 1; else rejected += 1;
            } catch (e) { rejected += 1; }
          }
        }
      });
      wire.footprint.scans += 1;
      wire.footprint.scanned = scanned; wire.footprint.admitted = admitted; wire.footprint.rejected = rejected;
      wire.footprint.candidates = candidates;
      wire.footprint.sampleLimit = FOOTPRINT_SAMPLE_LIMIT;
      wire.footprint.partialSample = truncated;
      // DOT RECHECK #7960158592 — withinBudget(admitted-only) 와 분리: 표본 내 reject 가 하나라도 있으면 sampleWithinBudget=false.
      const sampleWithinBudget = rejected === 0;
      wire.footprint.sampleWithinBudget = sampleWithinBudget;
      try {
        const b = astra.gpuFootprint.budget();
        if (b) { wire.footprint.usedMB = b.usedMB; wire.footprint.withinBudget = b.withinBudget; }
      } catch (e) { /* noop */ }
      mark('footprint.scan', null);
      return Object.freeze({
        ok: true, partialSample: truncated, sampleLimit: FOOTPRINT_SAMPLE_LIMIT, scanned, admitted, rejected, candidates,
        sampleWithinBudget, admittedWithinBudget: wire.footprint.withinBudget,
      });
    } catch (e) {
      mark('footprint.scan', e);
      return Object.freeze({ ok: false, reason: 'error:' + String((e && e.message) || e).slice(0, 120), partialSample: false, sampleLimit: FOOTPRINT_SAMPLE_LIMIT });
    }
  }
  let negotiateStarted = false;
  function startBackendNegotiation() {
    if (negotiateStarted || !astra.gpuFootprint) return;
    negotiateStarted = true;
    try {
      const gpu = (typeof navigator !== 'undefined' && navigator && navigator.gpu) ? navigator.gpu : null;
      const p = astra.gpuFootprint.negotiate({
        gpu, preferWebGPU: false,
        webgl: async () => (renderer && typeof renderer.getContext === 'function' ? renderer.getContext() : null),
      });
      if (p && typeof p.then === 'function') {
        p.then((res) => {
          wire.footprint.negotiated = res ? Object.freeze({ kind: res.kind || null, reason: res.reason || null, fallbackUsed: !!res.fallbackUsed, webgl2Fallback: !!res.webgl2Fallback }) : null;
          mark('footprint.negotiate', null);
        }).catch((e) => { mark('footprint.negotiate', e); });
      }
    } catch (e) { mark('footprint.negotiate', e); }
  }

  /* ── #543 ImportanceRefresh — 프레임 예산 작업 선별(required/deadline 은 overBudget 이어도 유지) ── */
  const IMPORTANCE_BUDGET = 5; // 0.5ms 단위 아님 — 추상 비용 단위(프리워밍 1 · 간접광 4 · 텍스처 6)
  const INDIRECT_DUE_FRAMES = 90;
  const FOOTPRINT_MAX_AGE = 240; // 프레임(≈4초) — 도래하지 않아도 deadline 이면 required 로 강제 선별
  function runImportanceFrame() {
    if (typeof ImportanceRefresh.planImportanceRefresh !== 'function') return null;
    try {
      const f = wire.frameSeq;
      const items = [{ id: 1, kind: 'required', cost: 1 }];
      const ageIndirect = f - wire.importance.lastRefresh.indirect;
      if (ageIndirect >= INDIRECT_DUE_FRAMES) {
        items.push({ id: 2, kind: 'visual-cache', importance: 70, lastRefresh: wire.importance.lastRefresh.indirect, maxAge: 600, cost: 4 });
      }
      const ageFoot = f - wire.importance.lastRefresh.footprint;
      if (ageFoot >= FOOTPRINT_MAX_AGE) {
        items.push({ id: 3, kind: 'visual-cache', importance: 45, lastRefresh: wire.importance.lastRefresh.footprint, maxAge: FOOTPRINT_MAX_AGE, cost: 6 });
      }
      const plan = ImportanceRefresh.planImportanceRefresh({ frame: f, budget: IMPORTANCE_BUDGET, items });
      wire.importance.runs += 1;
      wire.importance.overBudget = plan.overBudget;
      if (plan.overBudget > 0) wire.importance.overBudgetFrames += 1;
      wire.importance.lastSelected = plan.selected.map((x) => x.id);
      wire.importance.lastDeferred = plan.deferred.slice();
      for (const sel of plan.selected) {
        if (sel.id === 1) { wire.importance.requiredTicks += 1; continue; }
        if (sel.id === 2) {
          wire.importance.attempts.indirect += 1;
          const r = refreshIndirect();
          if (r && r.ok === true) { wire.importance.lastRefresh.indirect = f; wire.importance.successes.indirect += 1; }
          else {
            // 실패 시 lastRefresh 를 연장하지 않는다 → age 가 그대로라 다음 프레임에도 도래(재시도)한다.
            wire.importance.failures.indirect += 1;
            wire.importance.lastFailure.indirect = Object.freeze({ frame: f, reason: (r && r.reason) || 'failed' });
          }
        } else if (sel.id === 3) {
          wire.importance.attempts.footprint += 1;
          const r = rescanFootprint();
          if (r && r.ok === true) { wire.importance.lastRefresh.footprint = f; wire.importance.successes.footprint += 1; }
          else {
            wire.importance.failures.footprint += 1;
            wire.importance.lastFailure.footprint = Object.freeze({ frame: f, reason: (r && r.reason) || 'failed' });
          }
        }
      }
      return plan;
    } catch (e) { mark('importance', e); return null; }
  }

  /* ── v87 — ASTRA #561~#564 순수 CPU 계획/참조 배선 ──────────────────────────────────
     · #564 postfx_budget_plan   — 호스트 추정 패스 비용으로 «권고안»만 계산(applied:false · 실제 패스/품질 토글 없음).
     · #563 terrain_lod_edge_plan — 호스트 추정 타일 격자로 «미리보기 계획»만 계산(applied:false · 지형 메시 불변).
     · #561/#562 SSR·AO depth — GPU 패스가 없으므로 실행하지 않고 준비 상태·합성 자가검사만 debug 로 보고. */
  const V87_POSTFX_INTERVAL_FRAMES = 120;
  const V87_POSTFX_TEMPLATE = Object.freeze([
    Object.freeze({ id: 'bloom', required: false, levels: Object.freeze([
      Object.freeze({ id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, supported: true, off: true }),
      Object.freeze({ id: 'low', quality: 25, us: 420, bytes: 2 * 1024 * 1024, utility: 18, supported: true, off: false }),
      Object.freeze({ id: 'high', quality: 100, us: 900, bytes: 6 * 1024 * 1024, utility: 30, supported: true, off: false }),
    ]) }),
    Object.freeze({ id: 'fxaa', required: false, levels: Object.freeze([
      Object.freeze({ id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, supported: true, off: true }),
      Object.freeze({ id: 'on', quality: 50, us: 260, bytes: 1 * 1024 * 1024, utility: 22, supported: true, off: false }),
    ]) }),
    Object.freeze({ id: 'grade', required: false, levels: Object.freeze([
      Object.freeze({ id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, supported: true, off: true }),
      Object.freeze({ id: 'on', quality: 50, us: 180, bytes: 512 * 1024, utility: 12, supported: true, off: false }),
    ]) }),
  ]);

  function buildV87PostFxInput() {
    // #671 — num(...) || 100 은 effectiveCap=0(초기 안전 폴백)을 100 으로 덮어썼다 → 0 을 그대로 보존한다.
    const cap = clamp(Math.round(Number.isFinite(wire.cap.effectiveCap) ? wire.cap.effectiveCap : 100), 0, 100);
    const budgetUs = H.isMobile ? 6000 : 12000;
    const budgetBytes = (H.isMobile ? 64 : 192) * 1024 * 1024;
    const prev = (wire.v87.lastPostfx && Array.isArray(wire.v87.lastPostfx.selection)) ? wire.v87.lastPostfx.selection : [];
    const passes = V87_POSTFX_TEMPLATE.map((p) => {
      const item = { id: p.id, required: p.required, levels: p.levels.map((l) => Object.assign({}, l)) };
      const pv = prev.find((s) => s.id === p.id);
      if (pv && p.levels.some((l) => l.id === pv.level)) item.previous = pv.level;
      return item;
    });
    return { cap, budgetUs, budgetBytes, switchPenalty: 2, passes };
  }

  function runV87PostFxPlan() {
    if (!astra.v87) return null;
    const summary = astra.v87.planPostFxBudget(buildV87PostFxInput());
    if (summary) {
      wire.v87.postfxRuns += 1;
      wire.v87.lastPostfx = summary;
      wire.v87.lastPostfxFrame = wire.frameSeq;
    }
    return summary;
  }

  function runV87FloorPlans(theme) {
    if (!astra.v87) return;
    runV87PostFxPlan();
    const host = { playerX: 0, playerZ: 0, viewportHeight: 0, fovY: 0 };
    try {
      const st = typeof H.getPlayerState === 'function' ? H.getPlayerState() : null;
      if (st) { host.playerX = num(st.x); host.playerZ = num(st.z); }
    } catch (e) { /* noop */ }
    try {
      const vp = typeof H.getViewport === 'function' ? H.getViewport() : null;
      if (vp) { host.viewportHeight = num(vp.height); host.fovY = num(vp.fovY); }
    } catch (e) { /* noop */ }
    const plan = astra.v87.planTerrainLodPreview(host);
    if (plan) {
      wire.v87.terrainRuns += 1;
      wire.v87.lastTerrain = plan;
      wire.v87.lastTerrainTheme = theme || null;
    }
  }

  /* ── #549/#550 ControlCapArbiter — 시각 품질 cap 교차. fallback 이면 applied:[] 규약대로 cap 미적용 ── */
  function leaseSnapshot(leases) { return leases.map((l) => Object.assign({}, l)); }
  /** 선택 연출(drift·shafts) 실제 효과 on/off — cap 정책의 실제 집행 지점. */
  function setOptionalCapEffects(enabled) {
    try { if (m.drift) m.drift.setEnabled(enabled); } catch (e) { /* noop */ }
    try { if (m.shafts) m.shafts.setEnabled(enabled); } catch (e) { /* noop */ }
  }
  /** 유효 arbitration 결과를 실제 정책으로 확정한다. */
  function commitCapPolicy(cap, optionalEnabled) {
    const prevOpt = wire.cap.optionalEnabled;
    if (wire.cap.effectiveCap !== cap) wire.cap.capChanges += 1;
    wire.cap.cap = clamp(num(cap), 0, 100);
    wire.cap.effectiveCap = wire.cap.cap;
    wire.cap.lastValidCap = wire.cap.cap;
    wire.cap.everValid = true;
    wire.cap.applied = true;
    wire.cap.fallback = false;
    if (prevOpt !== optionalEnabled) wire.cap.optionalToggles += 1;
    wire.cap.optionalEnabled = optionalEnabled;
    setOptionalCapEffects(optionalEnabled);
  }
  /**
   * DOT REVIEW #7956323595 ① — cap 결과 반영(상태 보존 + 히스테리시스):
   *  · fallback(누락 lease): v1.0.1 규약대로 applied:[] 이며 cap 을 «적용하지 않는다».
   *      직전 유효 정책이 있으면 실제 효과도 그 정책 그대로 유지(최소 품질로 내려가거나 선택 연출이 켜지지 않게).
   *      초기 실패(직전 유효 없음)는 최소 품질(CAP_MIN_QUALITY·선택 연출 off)로 안전 폴백.
   *  · 정상 결과: force(층 진입)면 즉시, 주기(periodic) 실행이면 같은 판정이 CAP_HYSTERESIS_SAMPLES 회 연속 유지될 때만 적용.
   *      선택 연출 on/off 는 25~35 대역 히스테리시스(CAP_OPTIONAL_OFF_PCT / CAP_OPTIONAL_ON_PCT).
   */
  function applyArbitrationResult(res, source, force, basis) {
    const frame = wire.frameSeq;
    const base = basis || {};
    if (res.fallback === true) {
      wire.cap.fallback = true; wire.cap.fallbackCount += 1; wire.cap.applied = false;
      wire.cap.pending = null; wire.cap.pendingCount = 0;
      if (wire.cap.everValid === true) {
        // 직전 유효 cap 정책 유지 — 효과 변경 없음.
        wire.cap.holds += 1;
        wire.cap.effectiveCap = wire.cap.lastValidCap;
        setOptionalCapEffects(wire.cap.optionalEnabled);
      } else {
        // 초기 실패 — 최소 품질로 안전 폴백.
        if (wire.cap.initialFallbackApplied !== true) { wire.cap.initialFallbacks += 1; wire.cap.initialFallbackApplied = true; }
        if (wire.cap.optionalEnabled !== false) wire.cap.optionalToggles += 1;
        wire.cap.optionalEnabled = false;
        wire.cap.effectiveCap = CAP_MIN_QUALITY;
        setOptionalCapEffects(false);
      }
      wire.cap.last = Object.freeze({
        frame, source, cap: res.cap, fallback: true, applied: Object.freeze([]),
        missing: res.missing.slice(), ignored: res.ignored.slice(), issues: res.issues.slice(),
        effectiveCap: wire.cap.effectiveCap, optionalEnabled: wire.cap.optionalEnabled,
        hold: wire.cap.everValid === true, committed: false, pending: null, pendingCount: 0,
        frameBudgetCap: num(base.frameBudgetCap), hostFrameP95: base.hostFrameP95 == null ? null : base.hostFrameP95, basis: base.basis || 'hostFrame.p95',
      });
      return;
    }
    const rawCap = clamp(num(res.cap), 0, 100);
    // 선택 연출 히스테리시스 대역 — 꺼진 상태에선 on 임계(35) 이상이어야 켜고, 켜진 상태에선 off 임계(25) 미만이어야 끈다.
    const desiredOptional = wire.cap.optionalEnabled ? rawCap >= CAP_OPTIONAL_OFF_PCT : rawCap >= CAP_OPTIONAL_ON_PCT;
    const changed = rawCap !== wire.cap.effectiveCap || desiredOptional !== wire.cap.optionalEnabled
      || wire.cap.everValid !== true || wire.cap.fallback === true;
    let committed = false;
    if (force || !changed) {
      committed = true;
    } else if (wire.cap.pending && wire.cap.pending.cap === rawCap && wire.cap.pending.optional === desiredOptional) {
      wire.cap.pendingCount += 1;
      if (wire.cap.pendingCount >= CAP_HYSTERESIS_SAMPLES) committed = true;
    } else {
      wire.cap.pending = Object.freeze({ cap: rawCap, optional: desiredOptional });
      wire.cap.pendingCount = 1;
    }
    if (committed) {
      const wasFallback = wire.cap.fallback === true;
      commitCapPolicy(rawCap, desiredOptional);
      if (wasFallback) wire.cap.recoveries += 1;
      wire.cap.pending = null; wire.cap.pendingCount = 0;
    }
    wire.cap.last = Object.freeze({
      frame, source, cap: res.cap, fallback: false, applied: Object.freeze(res.applied.map((x) => x.id + ':' + x.cap)),
      missing: res.missing.slice(), ignored: res.ignored.slice(), issues: res.issues.slice(),
      effectiveCap: wire.cap.effectiveCap, optionalEnabled: wire.cap.optionalEnabled,
      hold: false, committed,
      pending: wire.cap.pending ? wire.cap.pending.cap : null, pendingCount: wire.cap.pendingCount,
      frameBudgetCap: num(base.frameBudgetCap), hostFrameP95: base.hostFrameP95 == null ? null : base.hostFrameP95, basis: base.basis || 'hostFrame.p95',
    });
  }
  function arbitrateCap(opts) {
    if (typeof ControlCapArbiter.arbitrateVisualCaps !== 'function') return null;
    const o = opts || {};
    const source = o.source || 'floor';
    const force = o.force === true || source === 'floor';
    try {
      const epoch = 1;
      const frame = wire.frameSeq;
      const lowEnd = typeof H.isLowEnd === 'function' ? (() => { try { return !!H.isLowEnd(); } catch (e) { return false; } })() : false;
      const controllers = (typeof H.getCapControllers === 'function' ? (H.getCapControllers() || null) : null) || [{ id: 'device-guard', required: true }, { id: 'frame-budget', required: false }];
      let leases = [{ id: 'device-guard', epoch, startFrame: 0, endFrame: 100000000, cap: H.isMobile ? (lowEnd ? 35 : 55) : 100 }];
      let fbCap = 100;
      let hostP95 = null, hostCount = 0, hostBudgetMs = HOST_FRAME_BUDGET_MS;
      try {
        const rep = astra.stream && typeof astra.stream.frameReport === 'function' ? astra.stream.frameReport() : null;
        const smp = rep && rep.sample ? rep.sample : null;
        if (rep && Number.isFinite(rep.budgetMs)) hostBudgetMs = rep.budgetMs;
        if (smp) { hostP95 = num(smp.p95); hostCount = smp.count || 0; }
        // frame-budget lease 는 «호스트 프레임 간격(hostFrame)» p95 로만 판단한다 — 브리지 내부 CPU(bridgeCpu) 로 오판하지 않는다.
        if (smp && hostCount >= FRAME_BUDGET_MIN_SAMPLES && smp.p95 > hostBudgetMs) fbCap = 70;
      } catch (e) { /* noop */ }
      leases.push({ id: 'frame-budget', epoch, startFrame: 0, endFrame: 100000000, cap: fbCap });
      if (typeof H.getCapLeases === 'function') { const ov = H.getCapLeases(leaseSnapshot(leases)); if (ov) leases = ov; }
      const res = ControlCapArbiter.arbitrateVisualCaps({ epoch, frame, requested: 100, controllers, leases });
      wire.cap.calls += 1;
      if (source === 'periodic') wire.cap.periodicCalls += 1;
      wire.cap.lastPollFrame = frame;
      const basis = Object.freeze({ frameBudgetCap: fbCap, hostFrameP95: hostP95, hostFrameCount: hostCount, hostFrameBudgetMs: hostBudgetMs, basis: 'hostFrame.p95' });
      wire.cap.lastBasis = basis;
      applyArbitrationResult(res, source, force, basis);
      mark('cap', null);
      return res;
    } catch (e) { mark('cap', e); return null; }
  }

  /* ── #527 ResourceStream — 프로파일러 frame 계측 + UAL GLB 팩 스트림 요청 ── */
  let ualRequested = false;
  function requestUalThroughStream(theme) {
    if (ualRequested || !astra.stream || DUSK_THEMES[theme]) return;
    const loader = typeof H.getUalLoader === 'function' ? (() => { try { return H.getUalLoader(); } catch (e) { return null; } })() : null;
    if (typeof loader !== 'function') return;
    ualRequested = true;
    try {
      const p = astra.stream.load('v85_ual_hero_pack', { kind: 'glb', loader, isolation: 'glb', priority: 100, meta: { source: 'dungeon3d' } });
      wire.stream.ualRequests += 1;
      if (p && typeof p.then === 'function') {
        p.then(() => { wire.stream.ualSettled += 1; }).catch((e) => { wire.stream.ualFailed += 1; mark('stream.ual', e); });
      }
    } catch (e) { mark('stream.ual', e); }
  }

  /* ── 바닥 구축 직후(v85) — 테마별 시각 모듈·CSM·간접광·텍스처 예산·cap·리플레이 ── */
  function applyV85Floor(theme) {
    if (disposed) return;
    wire.theme = theme || null;
    wire.floorSeq += 1;
    const scene = getScene();
    try { detachCaustics(); } catch (e) { mark('caustics.release', e); }
    try { wireCaustics(theme, scene); } catch (e) { mark('caustics.attach', e); }
    try { wireDrift(theme, scene); } catch (e) { mark('drift.attach', e); }
    try { wireShafts(theme, scene); } catch (e) { mark('shafts.attach', e); }
    try { wireBarrier(theme, scene); } catch (e) { mark('barrier.attach', e); }
    try { wireRipples(theme, scene); } catch (e) { mark('ripples.attach', e); }
    try { wirePhaseAtmo(theme, scene); } catch (e) { mark('phase.attach', e); }
    try { wireCsm(theme); } catch (e) { mark('csm.attach', e); }
    try {
      wire.importance.attempts.indirect += 1;
      const ri = refreshIndirect();
      if (ri && ri.ok === true) { wire.importance.lastRefresh.indirect = wire.frameSeq; wire.importance.successes.indirect += 1; }
      else {
        wire.importance.failures.indirect += 1;
        wire.importance.lastFailure.indirect = Object.freeze({ frame: wire.frameSeq, reason: (ri && ri.reason) || 'failed' });
      }
    } catch (e) { mark('indirect.refresh', e); }
    try {
      wire.importance.attempts.footprint += 1;
      const rf = rescanFootprint();
      if (rf && rf.ok === true) { wire.importance.lastRefresh.footprint = wire.frameSeq; wire.importance.successes.footprint += 1; }
      else {
        wire.importance.failures.footprint += 1;
        wire.importance.lastFailure.footprint = Object.freeze({ frame: wire.frameSeq, reason: (rf && rf.reason) || 'failed' });
      }
    } catch (e) { mark('footprint.scan', e); }
    try { arbitrateCap({ source: 'floor', force: true }); } catch (e) { mark('cap', e); }
    try { startBackendNegotiation(); } catch (e) { mark('footprint.negotiate', e); }
    try { requestUalThroughStream(theme); } catch (e) { mark('stream.ual', e); }
  }

  /** 층 구축 직후 — 바닥 재질 패치(물웅덩이) · 마을 등불 플리커 · 바닥 셰이더 프리워밍 등록. */
  function onFloorBuilt(theme) {
    if (disposed) return;
    try {
      const mat = floorMaterial();
      if (floorState.mat && floorState.mat !== mat) {
        try { if (m.puddle && floorState.puddleAttached) m.puddle.detach(floorState.mat); } catch (e) { /* noop */ }
        floorState.puddleAttached = false;
      }
      floorState.mat = mat;
      if (m.puddle && mat && theme === 'village' && !floorState.puddleAttached) {
        try {
          const n = m.puddle.attach(mat);
          m.puddle.clearPuddles();
          // 바닥 로컬 좌표 × WORLD_SCALE(1.5) = 월드 좌표(셰이더 v49PWorld 기준). 플라자 중앙 부근 3개.
          const spread = [[-2.2, 1.8, 1.7], [1.6, -0.6, 1.25], [-0.4, -2.9, 1.45]];
          for (let i = 0; i < spread.length; i += 1) m.puddle.addPuddle({ x: spread[i][0] * 1.5, z: spread[i][1] * 1.5, radius: spread[i][2], seed: 3 + i * 7 });
          floorState.puddleAttached = n > 0 || m.puddle.getPuddleCount() > 0;
          mark('puddle', null);
        } catch (e) { mark('puddle', e); }
      }
      // 마을 등불·모닥불은 town_v45.update() 가 이미 야간 계수(0.55+0.45·night)로 매 프레임 진동시키고,
      // 기존 torchLights 는 v4.8 이 매 프레임 진동시킨다 — 플리커를 덮어쓰면 v8.3 조명과 충돌하므로 부착하지 않는다(생성만 유지).
      // (정적 PointLight 를 호스트가 H.getVillageLights 로 넘길 때만 부착하도록 남기되, v45 타운 라이트는 kind 가 'lamp'/'campfire'/'portal' 로 표시된다.)
      if (m.flicker && theme === 'village' && typeof H.getVillageLights === 'function') {
        try {
          const list = H.getVillageLights() || [];
          let k = 0;
          for (const it of list) {
            if (it && typeof it.kind === 'string') continue; // town_v45.update() 가 구동(모든 타운 라이트 kind: lamp/lampCore/campfire/smithy/tavern/portal) — 건드리지 않음
            const light = it && it.light ? it.light : it;
            if (!light || light.isLight !== true) continue;
            if (attached.flickerLights.has(light)) continue;
            try { const n = m.flicker.attach(light, { seedOffset: 1.7 * (k + 1) }); if (n > 0) { attached.flickerLights.add(light); flickerAttached += 1; } } catch (e) { /* 개별 실패 무시 */ }
            k += 1;
            if (k >= 8) break;
          }
          mark('flicker.attach', null);
        } catch (e) { mark('flicker.attach', e); }
      }
      // 바닥 재질 셰이더 프리워밍 — ASTRA #507 스케줄러 + #511 프레임 예산 어댑터 경유(데스크톱만).
      // DOT 반례② — 층 전환 시 이전 층 프리워밍 잡 취소·완료 이력 정리 + enqueue 반환값 확인·기록.
      if (m.prewarm && astra.frameBudget && mat && !H.isMobile) {
        const tag = String(theme || 'floor') + ':' + (++prewarmSeq);
        try {
          if (prewarmJobId) {
            if (astra.frameBudget.cancel) { try { astra.frameBudget.cancel(prewarmJobId); } catch (e) { /* noop */ } }
            if (typeof astra.frameBudget.forget === 'function') { try { astra.frameBudget.forget(prewarmJobId); } catch (e) { /* noop */ } }
            prewarmJobId = null; prewarmJobPending = false;
          }
          if (prewarmQueueId && typeof m.prewarm.cancel === 'function') { try { m.prewarm.cancel(prewarmQueueId); } catch (e) { /* noop */ } }
          prewarmQueueId = null;
          if (typeof m.prewarm.pruneCompleted === 'function') { try { m.prewarm.pruneCompleted(0); } catch (e) { /* noop */ } }
          const qid = 'v49_floor_' + tag;
          const enq = m.prewarm.enqueueMaterial(qid, mat, { costMs: 0.5 });
          if (enq && enq.ok === true) {
            prewarmQueueId = qid;
            prewarmJobId = 'v49pre_' + tag;
            let sub, submitError;
            try {
              sub = astra.frameBudget.submitPrewarm(m.prewarm, { id: prewarmJobId, estimateMs: 0.5, priority: 0 });
            } catch (e) { submitError = e; }
            if (sub && sub.ok === true) {
              prewarmLastEnqueue = Object.freeze({ ok: true, reason: null, id: qid });
              prewarmEnqueued += 1;
              prewarmFloorTag = tag;
              prewarmJobPending = true;
              mark('prewarm.submit', null); mark('prewarm.enqueue', null);
            } else {
              // A later shared pump must never compile a rejected floor material.
              const reason = (sub && sub.reason) || (submitError ? 'submit-threw' : 'submit-rejected');
              prewarmLastEnqueue = Object.freeze({ ok: false, reason, id: qid });
              prewarmEnqueueRejects += 1;
              prewarmJobPending = false;
              if (sub && sub.ok === false) prewarmJobId = null;
              try { if (m.prewarm.cancel(qid) === true) prewarmQueueId = null; }
              catch (e) { mark('prewarm.cancel', e); }
              mark('prewarm.submit', submitError || new Error(reason));
            }
          } else {
            const reason = (enq && enq.reason) || 'rejected';
            prewarmLastEnqueue = Object.freeze({ ok: false, reason, id: qid });
            prewarmEnqueueRejects += 1;
            mark('prewarm.enqueue', new Error(reason));
          }
        } catch (e) { mark('prewarm.submit', e); }
      }
    } catch (e) { mark('onFloorBuilt', e); }
    // v85 — 어댑터 10개·시각 모듈 6종 실배선(기능별 try/catch)
    try { applyV85Floor(theme); } catch (e) { mark('onFloorBuilt.v85', e); }
    // v87 — ASTRA #561~#564 CPU 계획/참조: 층 진입마다 postFX 권고안 + 지형 LOD 미리보기 갱신
    try { runV87FloorPlans(theme); } catch (e) { mark('onFloorBuilt.v87', e); }
  }

  /** ?v=93 — 호스트 모바일 최적화 어댑터용 경량 cap 조회(무거운 debug() 대신 effectiveCap 만 읽는다). */
  function capState() {
    return Object.freeze({
      cap: wire.cap.cap, effectiveCap: wire.cap.effectiveCap, optionalEnabled: wire.cap.optionalEnabled,
      fallback: wire.cap.fallback, everValid: wire.cap.everValid,
    });
  }

  /** ?v=93 — 모바일 최적화 어댑터가 «중복 제거된 대표 재질»만 프리워밍 큐에 넣는다(프레임 예산 1조각 유지 · 실패 시 무해).
   *  반환의 verify() 는 예약 성공이 아니라 실제 컴파일 완료('done')/실패('failed')/소실('missing')/대기('pending')를 알려준다. */
  function prewarmV93Verify(qid) {
    try {
      if (prewarmV93Status.has(qid)) return prewarmV93Status.get(qid);
      if (disposed || !m.prewarm) return 'missing';
      if (typeof m.prewarm.isWarm === 'function' && m.prewarm.isWarm(qid)) {
        const errs = typeof m.prewarm.getErrors === 'function' ? m.prewarm.getErrors() : [];
        for (let i = 0; i < errs.length; i += 1) if (errs[i] && errs[i].id === qid) return 'failed';
        return 'done';
      }
      const st = typeof m.prewarm.getState === 'function' ? m.prewarm.getState() : null;
      if (st && st.remaining === 0) return 'missing';
      return 'pending';
    } catch (e) { return 'unknown'; }
  }
  // A submitPrewarm job pumps the shared queue, not just its own material.
  // Once empty, only the last slice is guaranteed to have reached a terminal
  // scheduler state. Retire the remaining pumps without touching other IDs.
  function retirePrewarmPump(id, isRetired) {
    const budget = astra.frameBudget;
    if (!budget || typeof budget.forget !== 'function') return false;
    // A lost response may hide a completed removal or a reused scheduler ID.
    const readback = typeof isRetired === 'function' ? isRetired : null;
    try {
      if (readback?.()) return true;
      const forgotten = budget.forget(id) === true;
      if (readback ? readback() : forgotten) return true;
      if (typeof budget.cancel !== 'function' || budget.cancel(id) !== true) return readback?.() === true;
      if (readback?.()) return true;
      const removed = budget.forget(id) === true;
      return readback ? readback() : removed;
    } catch (e) {
      mark('prewarm.retire', e);
      try { return readback?.() === true; } catch { return false; }
    }
  }
  // A pump can run a different material. Keep enough runnable pumps for
  // every remaining queue entry, including entries outside this bridge.
  function retireFinishedPrewarmJobs(remaining) {
    if (!astra.scheduler || prewarmV93Jobs.length <= remaining) return;
    // Avoid copying unrelated job metadata on every streaming frame.
    const scheduler = astra.scheduler;
    const legacy = typeof scheduler.isReady !== 'function'
      ? new Set(scheduler.inspect().jobs.filter(job => job.state === 'queued').map(job => job.id))
      : null;
    const runnable = entry => entry.isRetired?.() !== true
      && (legacy ? legacy.has(entry.schedulerId) : scheduler.isReady(entry.schedulerId));
    let spare = -remaining;
    for (const entry of prewarmV93Jobs) if (runnable(entry)) spare++;
    for (let i = prewarmV93Jobs.length - 1; i >= 0; i--) {
      const entry = prewarmV93Jobs[i];
      if (!entry.outcome || !entry.schedulerId) continue;
      const result = entry.outcome();
      if (result === 'pending') continue;
      const running = runnable(entry);
      if (running && spare <= 0) continue;
      if (retirePrewarmPump(entry.jid, entry.isRetired)) {
        if (running) spare--;
        prewarmV93Jobs.splice(i, 1);
      }
    }
  }
  function prewarmEnqueue(id, material, opts) {
    if (disposed) return Object.freeze({ ok: false, reason: 'disposed' });
    if (!m.prewarm || !material || material.isMaterial !== true) return Object.freeze({ ok: false, reason: m.prewarm ? 'no-material' : 'prewarm-unavailable' });
    try {
      const qid = String(id || ('v93pre_' + (++prewarmSeq)));
      const costMs = (opts && Number.isFinite(opts.costMs)) ? clamp(opts.costMs, 0.01, 50) : 0.5;
      // The bridge reserves 0.5 ms of its 2 ms slice. Even at equality
      // scheduler bookkeeping consumes part of the remaining budget.
      if (costMs >= 1.5) {
        prewarmV93Rejected += 1;
        prewarmLastEnqueue = Object.freeze({ ok: false, reason: 'over-frame-budget', id: qid });
        return prewarmLastEnqueue;
      }
      const beforeCompile = opts && opts.beforeCompile;
      const enq = m.prewarm.enqueueMaterial(qid, material, beforeCompile ? { costMs, beforeCompile } : { costMs });
      if (!enq || enq.ok !== true) {
        prewarmV93Rejected += 1;
        return Object.freeze({ ok: false, reason: (enq && enq.reason) || 'rejected', id: qid });
      }
      let scheduled = false;
      let jid = null;
      const budget = astra.frameBudget;
      const submit = budget && budget.submitPrewarm;
      let definitelyNotSubmitted = typeof submit !== 'function';
      if (!definitelyNotSubmitted) {
        try {
          jid = 'v93pre_' + qid;
          const sub = Reflect.apply(submit, budget, [m.prewarm, { id: jid, estimateMs: costMs, priority: 0 }]);
          const accepted = sub && sub.ok;
          definitelyNotSubmitted = accepted === false;
          if (accepted === true) {
            scheduled = true;
            prewarmV93Jobs.push({ jid, schedulerId: sub.id, qid, outcome: enq.verify, isRetired: sub.isRetired });
          }
        } catch (e) { mark('prewarm.v93.submit', e); }
      }
      if (!scheduled) {
        // Only release the adapter slot if both scheduler refusal and queue removal are certain.
        let cancelled = false;
        try { cancelled = m.prewarm.cancel(qid) === true; } catch (e) { /* keep unknown slot */ }
        const reason = definitelyNotSubmitted && cancelled ? 'cancelled-before-schedule' : 'not-scheduled';
        prewarmV93Rejected += 1;
        prewarmLastEnqueue = Object.freeze({ ok: false, reason, id: qid });
        return prewarmLastEnqueue;
      }
      prewarmV93Enqueued += 1;
      prewarmLastEnqueue = Object.freeze({ ok: true, reason: null, id: qid });
      const verify = () => prewarmV93Verify(qid);
      return Object.freeze({ ok: true, id: qid, jobId: jid, scheduled, verify: enq.verify || verify });
    } catch (e) { mark('prewarm.v93', e); return Object.freeze({ ok: false, reason: 'throw' }); }
  }

  /** 매 프레임 — 모든 연출 모듈 갱신(실패한 기능은 자동으로 건너뛴다). */
  function update(dt) {
    if (disposed) return;
    const d = clamp(num(dt) || 0.016, 0, 0.05);
    updates += 1;
    const t0 = now();
    wire.frameSeq += 1;
    const ws = getWorldScale();
    const pNow = playerNow();
    const pxw = num(pNow.x) * ws, pzw = num(pNow.z) * ws;
    // 영웅 재질(글린트·림 플래시) — 매 프레임 현재 영웅 재질과 대조해 교체·퇴장 재질을 역순 해제한다.
    try {
      const hr = typeof H.getHeroRoot === 'function' ? H.getHeroRoot() : null;
      if (hr !== lastHeroRoot) lastHeroRoot = hr;
      syncHeroMaterials(hr);
      reconcileTrackedMaterials();
      syncIndirectMaterials();
    } catch (e) { mark('hero.mats', e); }
    if (m.flicker) { try { m.flicker.update(d); } catch (e) { mark('flicker.update', e); } }
    if (m.glint) { try { m.glint.update(d); } catch (e) { mark('glint.update', e); } }
    if (m.hitFeel) { try { m.hitFeel.update(d); } catch (e) { mark('hitFeel.update', e); } }
    if (m.puddle) { try { m.puddle.update(d); } catch (e) { mark('puddle.update', e); } }
    if (m.weather) { try { m.weather.update(d); } catch (e) { mark('weather.update', e); } }
    // 이동 입력 상태머신(속도 미적용 · 상태만 기록) — 위치 변화로 입력 크기를 만든다.
    try {
      const p = typeof H.getPlayer === 'function' ? H.getPlayer() : null;
      if (p && m.loco) {
        let mag = 0;
        if (lastPlayer) mag = clamp(Math.hypot(num(p.x) - lastPlayer.x, num(p.z) - lastPlayer.z) / Math.max(0.001, d) / 4.2, 0, 1);
        lastPlayer = { x: num(p.x), z: num(p.z) };
        locoMoved = mag > 0.05;
        m.loco.update(d, mag);
      }
    } catch (e) { mark('loco.update', e); }
    // 비네트 — 체력·보스 상태를 매 프레임 반영
    if (m.vignette) {
      try {
        const hp = typeof H.getHpRatio === 'function' ? num(H.getHpRatio()) : 1;
        const bossOn = typeof H.getBossActive === 'function' ? !!H.getBossActive() : false;
        m.vignette.setHealth(clamp(hp, 0, 1));
        m.vignette.setBossMode(bossOn);
        m.vignette.update(d);
      } catch (e) { mark('vignette.update', e); }
    }
    /* ── v85 1순위: 프레임 예산(#543 선별 → #511 실행) ── */
    try { runImportanceFrame(); } catch (e) { mark('importance', e); }
    if (astra.frameBudget) {
      try {
        const rep = astra.frameBudget.runFrame({ budgetMs: 2, maxSlices: 1 });
        prewarmRuns += 1;
        if (rep && rep.ran > 0) prewarmDone += rep.ran;
        // 완료된 프리워밍 잡은 스케줄러 기록에서 제거(forget)해 고유 층 ID 가 누적되지 않게 한다.
        if (prewarmJobPending && prewarmJobId && m.prewarm) {
          const pst = m.prewarm.getState ? m.prewarm.getState() : null;
          if (pst && pst.remaining === 0 && retirePrewarmPump(prewarmJobId)) {
            prewarmJobId = null; prewarmQueueId = null; prewarmJobPending = false;
          }
        }
        // ?v=93 — 어댑터가 넣은 대표 재질 프리워밍 잡도 큐가 비면 스케줄러 기록에서 제거하고 결과(done/failed)를 남긴다.
        if (prewarmV93Jobs.length && m.prewarm) {
          const pst93 = m.prewarm.getState ? m.prewarm.getState() : null;
          if (pst93 && pst93.remaining > 0) {
            retireFinishedPrewarmJobs(pst93.remaining);
          } else if (pst93 && pst93.remaining === 0) {
            const errs93 = typeof m.prewarm.getErrors === 'function' ? m.prewarm.getErrors() : [];
            const failedIds = new Set();
            for (let i = 0; i < errs93.length; i += 1) if (errs93[i] && errs93[i].id) failedIds.add(errs93[i].id);
            for (const ent of prewarmV93Jobs.splice(0, prewarmV93Jobs.length)) {
              if (prewarmV93Status.size >= 64) prewarmV93Status.clear();
              prewarmV93Status.set(ent.qid, ent.outcome ? ent.outcome() : failedIds.has(ent.qid) ? 'failed' : 'done');
              if (!retirePrewarmPump(ent.jid, ent.isRetired)) prewarmV93Jobs.push(ent);
            }
          }
        }
      } catch (e) { mark('frameBudget.runFrame', e); }
    }
    /* ── v85 1순위: 가시성 평가(#531) ── */
    try { const cam = getCamera(); if (cam) evaluateVisibility(cam); } catch (e) { mark('vis.evaluate', e); }
    /* ── v85 1순위: 씬 텍스처 예산/간접광 갱신은 #543 선별 경로에서 수행(위 runImportanceFrame) ── */
    /* ── v85 2순위: 전투 브로드페이즈 스냅샷·근접 표적 캡처 ── */
    try { syncCombatSnapshot(); } catch (e) { mark('combat.snapshot', e); }
    try {
      if (astra.melee) {
        reconcileMeleeTargets();
        updateMeleeTargetPoses();
      }
    } catch (e) { mark('melee.capture', e); }
    /* ── v85 3순위: CSM 그림자(활성 캐스케이드 1개 · 카메라 깊이 선택) ── */
    try {
      const cam = getCamera();
      if (astra.csm && cam && astra.csm.update) {
        const rep = astra.csm.update(cam, { focusDepth: computeFocusDepth(cam) });
        if (rep && rep.ok !== false && rep.lightIntensities) {
          wire.csm.updates += 1;
          wire.csm.activeCascade = rep.activeCascade;
          wire.csm.lastTotalIntensity = rep.totalLightIntensity;
          wire.csm.lastIntensities = rep.lightIntensities;
          if (rep.shadowCasting) wire.csm.lastShadowCasting = rep.shadowCasting;
        }
      }
    } catch (e) { mark('csm.update', e); }
    /* ── v85 3순위: #497/#504 시각 모듈 6종 갱신 ── */
    if (m.caustics) { try { m.caustics.update(d); wire.caustics.updates += 1; } catch (e) { mark('caustics.update', e); } }
    if (m.drift) {
      try {
        m.drift.update(d); wire.drift.updates += 1;
        const pts = m.drift.points;
        if (wire.drift.attached && pts && pts.position) pts.position.set(pxw, 0, pzw);
      } catch (e) { mark('drift.update', e); }
    }
    if (m.shafts && wire.shafts.attached) { try { m.shafts.update(d); wire.shafts.updates += 1; } catch (e) { mark('shafts.update', e); } }
    if (m.ripples && wire.ripples.attached) { try { m.ripples.update(d); wire.ripples.updates += 1; } catch (e) { mark('ripples.update', e); } }
    if (m.barrier && wire.barrier.attached) {
      try {
        m.barrier.update(d); wire.barrier.updates += 1;
        const bossOn = typeof H.getBossActive === 'function' ? !!H.getBossActive() : true;
        if (bossOn) {
          m.barrier.setContact({ x: pxw, y: 1.2 * ws, z: pzw }, 0.75);
        } else if (!wire.barrier.lowering) {
          m.barrier.lower(0.8); wire.barrier.lowering = true;
        }
      } catch (e) { mark('barrier.update', e); }
    }
    if (m.phaseAtm) {
      try {
        if (wire.phase.attached) {
          m.phaseAtm.update(d); wire.phase.updates += 1;
          const ph = getBossPhase();
          if (ph && ph !== wire.phase.phase) {
            wire.phase.phase = ph;
            if (m.phaseAtm.setPhase(ph, 1.6)) wire.phase.transitions += 1;
          }
        }
      } catch (e) { mark('phase.update', e); }
    }
    /* ── v85 1순위: 프레임 계측 분리(#512 · #527 stream adapter) ──
       DOT REVIEW #7956323595 ② — recordFrame(now()-t0) 는 브리지 update 내부 CPU 뿐이므로 게임 프레임 표기/제어에 쓰지 않는다.
       · hostFrame 프로파일러 라벨: 호스트 rAF 프레임 간격(훅 getHostFrameStats.frameMs → 없으면 직전 update 간 t0 간격 → 없으면 dt)
       · bridgeCpu 프로파일러 라벨: 브리지 update 내부 CPU 시간(now()-t0)만 따로 계측
       · frame-budget lease/상한 판단은 hostFrame p95 만 본다(arbitrateCap). */
    const hookHost = getHostFrameStats();
    const hookHostMs = hookHost && Number.isFinite(hookHost.frameMs) && hookHost.frameMs > 0 ? hookHost.frameMs : null;
    const gapMs = lastUpdateT0 === null ? null : Math.max(0, t0 - lastUpdateT0);
    lastUpdateT0 = t0;
    const hostMs = hookHostMs !== null ? hookHostMs
      : (gapMs !== null && gapMs > 0 && gapMs < 5000 ? gapMs : Math.min(50, Math.max(1, d * 1000)));
    try {
      const cpuMs = Math.max(0, now() - t0);
      wire.stream.bridgeCpuMs = cpuMs;
      wire.stream.lastFrameMs = cpuMs;
      wire.stream.hostFrameMs = hostMs;
      wire.stream.hostFrameSource = hookHostMs !== null ? 'getHostFrameStats' : ((gapMs !== null && gapMs > 0 && gapMs < 5000) ? 'updateGap' : 'dt');
      if (astra.profiler) { try { astra.profiler.record('bridgeCpu', cpuMs); } catch (e) { /* noop */ } }
      if (astra.stream) {
        astra.stream.recordFrame(hostMs);
        wire.stream.profilerFrames += 1;
      }
    } catch (e) { mark('stream.recordFrame', e); }
    /* ── #549/#550 주기 cap arbitration + 히스테리시스 — 실행 중 프레임 부하 변화에 반응(층 진입만 즉시 force) ── */
    if (wire.frameSeq - wire.cap.lastPollFrame >= CAP_ARBITRATE_INTERVAL_FRAMES) {
      try { arbitrateCap({ source: 'periodic', force: false }); } catch (e) { mark('cap', e); }
    }
    /* ── v87 — #564 postFX 예산 권고안 주기 갱신(최초 1회 + 120프레임마다 · 조언만, 실제 적용 없음) ── */
    if (astra.v87 && (wire.v87.postfxRuns === 0 || (wire.frameSeq - wire.v87.lastPostfxFrame) >= V87_POSTFX_INTERVAL_FRAMES)) {
      try { runV87PostFxPlan(); } catch (e) { mark('v87.postfx', e); }
    }
  }

  /** 메인 렌더 직후 — 비네트 오버레이 1패스(활성 모드가 있을 때만). */
  function render(r) {
    if (disposed || !m.vignette) return false;
    try { return m.vignette.render(r || renderer) === true; } catch (e) { mark('vignette.render', e); return false; }
  }

  /** 피격 순간 — 림 플래시(영웅·대상 재질) + 비네트 맥동 + 림플래시 상태 갱신. 히트스톱은 게임 클록에 적용하지 않는다. */
  function onCombatHit(spec) {
    if (disposed) return null;
    const s = spec || {};
    const dir = s.dir && Number.isFinite(s.dir.x) && Number.isFinite(s.dir.z) ? { x: s.dir.x, z: s.dir.z } : { x: 0, z: -1 };
    let out = null;
    try {
      if (s.targetRoot && m.hitFeel) {
        let rootSet = enemyRootMats.get(s.targetRoot);
        if (!rootSet) {
          if (enemyRootMats.size >= MAX_ENEMY_ROOTS) {
            const oldest = enemyRootMats.keys().next().value;
            if (oldest !== undefined) releaseEnemyRoot(oldest);
          }
          rootSet = new Set();
          enemyRootMats.set(s.targetRoot, rootSet);
        }
        const mats = [];
        collectStandardMats(s.targetRoot, mats);
        for (const mat of mats) {
          if (skippedDisposed.has(mat)) continue;
          rootSet.add(mat);
          const st = ensureMatOwner(mat);
          st.enemyRoots.add(s.targetRoot);
          if (m.hitFeel && !st.hitFeel) attachTrackedMaterial(mat, 'hitFeel');
        }
      }
      if (m.hitFeel) {
        out = m.hitFeel.hit({ dir, power: clamp(num(s.power) || 0.5, 0, 1), heavy: !!s.heavy, targetId: s.targetId ? String(s.targetId).slice(0, 64) : undefined });
        hitCount += 1;
      }
    } catch (e) { mark('hitFeel.hit', e); }
    try { if (m.vignette && s.playerHurt) { m.vignette.pulse(clamp(num(s.pulse) || 0.8, 0, 1.5)); vignettePulses += 1; } } catch (e) { mark('vignette.pulse', e); }
    // v85 — 실제 피격 이벤트를 리플레이 테이프 입력으로 기록(#518 replay adapter).
    try { if (s.dmg != null) pushReplayEvent('hit', s.dmg, s.crit); } catch (e) { mark('replay.push', e); }
    return out;
  }

  function pulseVignette(strength, duration) {
    if (disposed || !m.vignette) return false;
    try { const ok = m.vignette.pulse(strength === undefined ? 0.8 : clamp(num(strength), 0, 1.5), duration); if (ok) vignettePulses += 1; return ok; } catch (e) { mark('vignette.pulse', e); return false; }
  }

  /** 적 모델 퇴장(사망/제거) 알림 — hitFeel 패치 해제 + 전투 액터/가시성/근접 표적 정리 + 리플레이 처치 입력. */
  function onEnemyRemoved(root, id) {
    if (disposed) return false;
    const key = id != null ? ('en:' + String(id)) : null;
    try {
      if (key) {
        const actor = wire.combat.actors.get(key);
        if (actor) { try { actor.handle.release(); } catch (e) { /* noop */ } wire.combat.actors.delete(key); wire.combat.actorReleases += 1; }
        const vt = wire.melee.targets.get(key);
        if (vt) { try { vt.release(); } catch (e) { /* noop */ } wire.melee.targets.delete(key); wire.melee.poses.delete(key); }
        if (wire.vis.targets.has(key)) { try { if (astra.visibility) astra.visibility.unregisterTarget(key); } catch (e) { /* noop */ } wire.vis.targets.delete(key); }
        pushReplayEvent('kill', 0, false);
      } else if (root) {
        for (const [k, rec] of Array.from(wire.combat.actors.entries())) {
          if (rec.root === root) { try { rec.handle.release(); } catch (e) { /* noop */ } wire.combat.actors.delete(k); }
        }
      }
    } catch (e) { mark('enemyRemoved', e); }
    return releaseEnemyRoot(root);
  }

  function astraSummary() {
    const info = (o) => (o ? Object.freeze({ id: o.id || o.kind || null, version: o.version || null, disposed: !!o.disposed }) : null);
    const shaderStats = astra.shaderAdapter ? (() => { try { return astra.shaderAdapter.stats(); } catch (e) { return null; } })() : null;
    const sceneStats = astra.sceneAdapter ? (() => { try { return astra.sceneAdapter.stats(); } catch (e) { return null; } })() : null;
    return Object.freeze({
      used: Object.freeze({
        frameBudget: !!astra.frameBudget,
        shader: wire.caustics.attached > 0 || wire.caustics.defined,
        sceneState: wire.phase.attached || !!(sceneStats && sceneStats.granted > 0),
        combatBroadphase: wire.combat.snapshots > 0 || wire.combat.traces > 0,
        combatReplay: wire.replay.records > 0,
        csmShadow: wire.csm.updates > 0,
        resourceStream: wire.stream.profilerFrames > 0 || wire.stream.ualRequests > 0,
        meleeCcd: wire.melee.sweeps > 0,
        visibility: wire.vis.evaluated > 0,
        indirectLight: wire.indirect.probeSets > 0,
        gpuFootprint: wire.footprint.scanned > 0,
        importanceRefresh: wire.importance.runs > 0,
        controlCap: wire.cap.calls > 0,
      }),
      created: Object.freeze({
        shaderAdapter: info(astra.shaderAdapter), sceneAdapter: info(astra.sceneAdapter), frameBudget: info(astra.frameBudget),
        combatBroadphase: info(astra.broadphase), combatReplay: info(astra.replayAdapter),
        csmShadow: info(astra.csm), resourceStream: info(astra.stream), meleeCcd: info(astra.melee),
        visibility: info(astra.visibility), indirectLight: info(astra.indirect), gpuFootprint: info(astra.gpuFootprint),
      }),
      stats: Object.freeze({
        shader: shaderStats, scene: sceneStats,
        frameBudget: astra.frameBudget && astra.frameBudget.stats ? (() => { try { return astra.frameBudget.stats(); } catch (e) { return null; } })() : null,
        broadphase: astra.broadphase ? (() => { try { return astra.broadphase.stats(); } catch (e) { return null; } })() : null,
        replay: astra.replayAdapter ? (() => { try { return astra.replayAdapter.stats(); } catch (e) { return null; } })() : null,
        csm: astra.csm ? (() => { try { return astra.csm.stats(); } catch (e) { return null; } })() : null,
        stream: astra.stream ? (() => { try { return astra.stream.stats(); } catch (e) { return null; } })() : null,
        melee: astra.melee ? (() => { try { return astra.melee.stats(); } catch (e) { return null; } })() : null,
        visibility: astra.visibility ? (() => { try { return astra.visibility.stats(); } catch (e) { return null; } })() : null,
        indirect: astra.indirect ? (() => { try { return astra.indirect.stats(); } catch (e) { return null; } })() : null,
        gpuFootprint: astra.gpuFootprint ? (() => { try { return astra.gpuFootprint.stats(); } catch (e) { return null; } })() : null,
      }),
    });
  }

  function debug() {
    let weatherState = null;
    try { weatherState = m.weather && m.weather.getState ? m.weather.getState() : null; } catch (e) { /* noop */ }
    let locoState = null;
    try { locoState = m.loco && m.loco.getState ? m.loco.getState() : null; } catch (e) { /* noop */ }
    let prewarmState = null;
    try { prewarmState = m.prewarm && m.prewarm.getState ? m.prewarm.getState() : null; } catch (e) { /* noop */ }
    let prewarmStats = null;
    try { prewarmStats = m.prewarm && m.prewarm.getStats ? m.prewarm.getStats() : null; } catch (e) { /* noop */ }
    let glintAttached = 0;
    let hitFeelAttached = 0;
    try { glintAttached = m.glint && m.glint.getStats ? m.glint.getStats().attachedMaterials : 0; } catch (e) { /* noop */ }
    try { hitFeelAttached = m.hitFeel && m.hitFeel.getStats ? m.hitFeel.getStats().attachedMaterials : 0; } catch (e) { /* noop */ }
    const puddleCount = (() => { try { return m.puddle ? m.puddle.getPuddleCount() : 0; } catch (e) { return 0; } })();
    let frameReport = null;
    try { frameReport = astra.stream && astra.stream.frameReport ? astra.stream.frameReport() : null; } catch (e) { /* noop */ }
    let cpuSample = null;
    let profilerLabels = 0;
    try {
      const snap = astra.profiler && astra.profiler.snapshot ? astra.profiler.snapshot() : [];
      profilerLabels = snap.length;
      for (const s of snap) if (s && s.label === 'bridgeCpu') cpuSample = s;
    } catch (e) { /* noop */ }
    const hostSample = frameReport && frameReport.sample ? Object.freeze({
      label: frameReport.label, budgetMs: frameReport.budgetMs, count: frameReport.sample.count,
      p50: frameReport.sample.p50, p95: frameReport.sample.p95, p99: frameReport.sample.p99,
      max: frameReport.sample.max, overBudget: frameReport.sample.overBudget,
    }) : null;
    const cpuSampleOut = cpuSample ? Object.freeze({
      count: cpuSample.count, p50: cpuSample.p50, p95: cpuSample.p95, p99: cpuSample.p99, max: cpuSample.max, overBudget: cpuSample.overBudget,
    }) : null;
    let driftEnabled = null, shaftsEnabled = null;
    try { driftEnabled = m.drift && m.drift.getState ? !!m.drift.getState().enabled : null; } catch (e) { driftEnabled = null; }
    try { shaftsEnabled = m.shafts && m.shafts.getState ? !!m.shafts.getState().enabled : null; } catch (e) { shaftsEnabled = null; }
    return Object.freeze({
      id: V49_BRIDGE_ID, version: V49_BRIDGE_VERSION, wiringVersion: 'v88', disposed, updates,
      features: Object.freeze({ ...features }),
      lastErr, errs: Object.freeze(errs.slice()),
      flickerAttached, puddleCount, prewarmDone, prewarmRuns, prewarmEnqueued, prewarmEnqueueRejects, vignettePulses, hitCount,
      prewarmLastEnqueue: prewarmLastEnqueue || null,
      locoMoving: locoMoved,
      weather: weatherState ? Object.freeze({ state: weatherState.state, time: weatherState.time }) : null,
      loco: locoState ? Object.freeze({ mode: locoState.mode, speed: locoState.speed, runBlend: locoState.runBlend }) : null,
      prewarm: prewarmState ? Object.freeze({
        pending: prewarmState.remaining, done: prewarmState.done, errors: prewarmStats ? prewarmStats.errors : 0,
        jobs: prewarmStats ? prewarmStats.jobs : 0, rejects: prewarmStats ? prewarmStats.rejects : 0,
        enqueued: prewarmEnqueued, enqueueRejects: prewarmEnqueueRejects,
        v93Enqueued: prewarmV93Enqueued, v93Rejected: prewarmV93Rejected, v93Pending: prewarmV93Jobs.length,
      }) : null,
      attachedMaterials: Object.freeze({ glint: glintAttached, hitFeel: hitFeelAttached }),
      mats: Object.freeze({ tracked: matOwners.size, hero: heroMats.size, enemyRoots: enemyRootMats.size, attachOps: matAttachOps, detachOps: matDetachOps, enemyReleases }),
      // v85 실배선 상태·호출 카운트
      wiring: Object.freeze({
        floorSeq: wire.floorSeq, frameSeq: wire.frameSeq, theme: wire.theme,
        caustics: Object.freeze({ defined: wire.caustics.defined, attached: wire.caustics.attached, updates: wire.caustics.updates }),
        drift: Object.freeze({ attached: wire.drift.attached, preset: wire.drift.preset, updates: wire.drift.updates, enabled: driftEnabled }),
        shafts: Object.freeze({ attached: wire.shafts.attached, preset: wire.shafts.preset, updates: wire.shafts.updates, enabled: shaftsEnabled }),
        barrier: Object.freeze({ attached: wire.barrier.attached, raised: wire.barrier.raised, raises: wire.barrier.raises, updates: wire.barrier.updates, phase: (() => { try { return m.barrier && m.barrier.getState ? m.barrier.getState().phase : null; } catch (e) { return null; } })() }),
        ripples: Object.freeze({ attached: wire.ripples.attached, spawns: wire.ripples.spawns, updates: wire.ripples.updates, footsteps: wire.footsteps }),
        phase: Object.freeze({ attached: wire.phase.attached, phase: wire.phase.phase, transitions: wire.phase.transitions, updates: wire.phase.updates }),
        csm: Object.freeze({
          attached: wire.csm.attached, updates: wire.csm.updates, activeCascade: wire.csm.activeCascade,
          lastTotalIntensity: wire.csm.lastTotalIntensity, lastIntensities: wire.csm.lastIntensities, lastShadowCasting: wire.csm.lastShadowCasting,
          recreated: astra.csmRecreated, attachCount: wire.csm.attachCount,
        }),
        visibility: Object.freeze({ evaluated: wire.vis.evaluated, visible: wire.vis.visible, frustumCulled: wire.vis.frustumCulled, targets: wire.vis.targets.size }),
        combat: Object.freeze({
          snapshots: wire.combat.snapshots, traces: wire.combat.traces, traceHits: wire.combat.traceHits,
          commits: wire.combat.commits, committedHits: wire.combat.committedHits, actors: wire.combat.actors.size,
          actorReleases: wire.combat.actorReleases, projectileSteps: wire.combat.projectileSteps,
        }),
        melee: Object.freeze({ swings: wire.melee.swings, sweeps: wire.melee.sweeps, hits: wire.melee.hits, targets: wire.melee.targets.size, lastEvaluated: wire.melee.lastEvaluated, lastBest: wire.melee.lastBest }),
        replay: Object.freeze({ events: wire.replay.events, records: wire.replay.records, okVerifies: wire.replay.okVerifies, pending: wire.replay.inputs.length, last: wire.replay.last }),
        indirect: Object.freeze({ probeSets: wire.indirect.probeSets, materialRegs: wire.indirect.materialRegs, materials: wire.indirect.mats.size, lastSample: wire.indirect.lastSample }),
        footprint: Object.freeze({
          scans: wire.footprint.scans, scanned: wire.footprint.scanned, admitted: wire.footprint.admitted, rejected: wire.footprint.rejected,
          usedMB: wire.footprint.usedMB, withinBudget: wire.footprint.withinBudget, negotiated: wire.footprint.negotiated,
          // DOT RECHECK #7960158592 — withinBudget 는 admit 된 텍스처만 합산한 어댑터 예산 판정(admitted-only)이다.
          // 표본 내 reject 수(rejected)와 표본 전체가 예산 안이었는지(sampleWithinBudget: rejected === 0)를 별도 진단으로 노출한다.
          withinBudgetScope: 'admitted-only', sampleWithinBudget: wire.footprint.sampleWithinBudget,
          // 64개 상한은 전체 VRAM 판정이 아닌 «부분 표본» — partialSample:true · sampleLimit:64 로 명시한다.
          partialSample: wire.footprint.partialSample === true, sampleLimit: wire.footprint.sampleLimit, candidates: wire.footprint.candidates,
          scope: wire.footprint.partialSample === true ? 'partial-sample' : 'full-scene-sample',
        }),
        cap: Object.freeze({
          calls: wire.cap.calls, periodicCalls: wire.cap.periodicCalls, cap: wire.cap.cap, effectiveCap: wire.cap.effectiveCap,
          fallback: wire.cap.fallback, applied: wire.cap.applied, fallbackCount: wire.cap.fallbackCount,
          optionalEnabled: wire.cap.optionalEnabled, lastValidCap: wire.cap.lastValidCap, everValid: wire.cap.everValid,
          holds: wire.cap.holds, recoveries: wire.cap.recoveries, initialFallbacks: wire.cap.initialFallbacks,
          capChanges: wire.cap.capChanges, optionalToggles: wire.cap.optionalToggles,
          pending: wire.cap.pending ? Object.freeze({ cap: wire.cap.pending.cap, optional: wire.cap.pending.optional }) : null,
          pendingCount: wire.cap.pendingCount, pollEvery: CAP_ARBITRATE_INTERVAL_FRAMES, hysteresis: CAP_HYSTERESIS_SAMPLES,
          band: Object.freeze({ on: CAP_OPTIONAL_ON_PCT, off: CAP_OPTIONAL_OFF_PCT }), lastBasis: wire.cap.lastBasis, last: wire.cap.last,
        }),
        importance: Object.freeze({
          runs: wire.importance.runs, overBudget: wire.importance.overBudget, overBudgetFrames: wire.importance.overBudgetFrames,
          requiredTicks: wire.importance.requiredTicks, lastSelected: Object.freeze(wire.importance.lastSelected.slice()),
          lastDeferred: Object.freeze(wire.importance.lastDeferred.slice()),
          lastRefresh: Object.freeze({ indirect: wire.importance.lastRefresh.indirect, footprint: wire.importance.lastRefresh.footprint }),
          attempts: Object.freeze({ indirect: wire.importance.attempts.indirect, footprint: wire.importance.attempts.footprint }),
          successes: Object.freeze({ indirect: wire.importance.successes.indirect, footprint: wire.importance.successes.footprint }),
          failures: Object.freeze({ indirect: wire.importance.failures.indirect, footprint: wire.importance.failures.footprint }),
          lastFailure: Object.freeze({ indirect: wire.importance.lastFailure.indirect, footprint: wire.importance.lastFailure.footprint }),
        }),
        stream: Object.freeze({
          profilerFrames: wire.stream.profilerFrames, lastFrameMs: +wire.stream.lastFrameMs.toFixed(4),
          // 계측 분리 — bridgeCpuMs: 브리지 update 내부 CPU · hostFrameMs/hostFrame: 호스트 프레임 간격·p95
          bridgeCpuMs: +wire.stream.bridgeCpuMs.toFixed(4), hostFrameMs: +wire.stream.hostFrameMs.toFixed(4), hostFrameSource: wire.stream.hostFrameSource,
          hostFrame: hostSample, bridgeCpu: cpuSampleOut, labels: profilerLabels,
          ualRequests: wire.stream.ualRequests, ualSettled: wire.stream.ualSettled, ualFailed: wire.stream.ualFailed,
          frame: hostSample, // 하위 호환 — frame 은 이제 hostFrame 표본을 가리킨다(브리지 내부 CPU 아님).
        }),
      }),
      astra: astraSummary(),
      // v87 — ASTRA #561~#564 순수 CPU 계획/참조 상태(권고·미리보기 전용 · GPU 패스 강제 활성화 없음)
      v87: astra.v87 ? (() => { try { return astra.v87.debug(wire.v87); } catch (e) { return null; } })() : null,
    });
  }

  function dispose() {
    if (disposed) return Object.freeze({ disposed: true, already: true });
    disposed = true;
    // 부착 재질 전량 역순 해제(글린트·림 플래시 패치 원복) — 모듈 dispose 전에 먼저 정리한다.
    try { detachAllTracked(); } catch (e) { mark('dispose.mats', e); }
    if (prewarmJobId && astra.frameBudget) {
      try { if (astra.frameBudget.cancel) astra.frameBudget.cancel(prewarmJobId); } catch (e) { /* noop */ }
      try { if (typeof astra.frameBudget.forget === 'function') astra.frameBudget.forget(prewarmJobId); } catch (e) { /* noop */ }
      prewarmJobId = null; prewarmJobPending = false;
    }
    for (const ent of prewarmV93Jobs.splice(0, prewarmV93Jobs.length)) {
      retirePrewarmPump(ent.jid, ent.isRetired);
    }
    prewarmV93Status.clear();
    // v85 실배선 정리 — 씬 소유권·재질·액터·라이트 스왑 원복
    try { releasePhaseAtmo(); } catch (e) { mark('dispose.phase', e); }
    try { detachCaustics(); } catch (e) { mark('dispose.caustics', e); }
    try { restoreCsmSwap(); } catch (e) { mark('dispose.csm', e); }
    try {
      for (const [, rec] of Array.from(wire.combat.actors.entries())) { try { rec.handle.release(); } catch (e) { /* noop */ } }
      wire.combat.actors.clear();
      for (const [, h] of Array.from(wire.melee.targets.entries())) { try { h.release(); } catch (e) { /* noop */ } }
      wire.melee.targets.clear(); wire.melee.poses.clear();
      wire.vis.targets.clear();
      wire.indirect.mats.clear();
    } catch (e) { mark('dispose.actors', e); }
    const done = [];
    const tryDispose = (name, fn) => { try { if (fn && typeof fn === 'function') fn(); done.push(name); } catch (e) { mark('dispose.' + name, e); } };
    for (const key of ['caustics', 'drift', 'barrier', 'shafts', 'ripples', 'phaseAtm',
      'flicker', 'glint', 'hitFeel', 'vignette', 'puddle', 'weather', 'loco', 'prewarm']) {
      tryDispose(key, m[key] && m[key].dispose ? () => m[key].dispose() : null);
    }
    for (const key of ['shaderAdapter', 'sceneAdapter', 'frameBudget', 'broadphase', 'replayAdapter', 'csm', 'stream', 'melee', 'visibility', 'indirect', 'gpuFootprint', 'v87']) {
      tryDispose('astra.' + key, astra[key] && astra[key].dispose ? () => astra[key].dispose() : null);
    }
    return Object.freeze({ disposed: true, disposedCount: done.length, features: Object.freeze({ ...features }) });
  }

  return Object.freeze({
    id: V49_BRIDGE_ID, version: V49_BRIDGE_VERSION,
    onFloorBuilt, update, render, onCombatHit, onEnemyRemoved, pulseVignette,
    onProjectileStep, onMeleeSwing, onFootstep,
    prewarmEnqueue, capState,
    debug, dispose,
    get disposed() { return disposed; },
    get modules() { return V49_BRIDGE_MODULES; },
  });
}
