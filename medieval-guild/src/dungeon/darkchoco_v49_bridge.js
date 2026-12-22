// darkchoco_v49_bridge.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 (차기 13~24탄) 본편 안전 통합 브리지 (?v=84)
// ════════════════════════════════════════════════════════════════════════════
// 목적: v4.9 독립 모듈 12종(#460·#471·#476·#490·#497·#499·#504·#511·#518·#527·#530·#531)과
//       main 에 병합된 ASTRA 공통 코어를 본편(dungeon3d.js)이 «하나의 import» 로만 만지도록 감싼다.
//       · 기능별 try/catch 격리 — 어느 하나가 초기화·갱신에 실패해도 그 기능만 null 로 두고
//         v8.3(기존 v4.8 엔진) 경로는 그대로 동작한다(graceful fallback). 실패는 debug().features 에 남는다.
//       · 게임 규칙(rules.js)·이동 속도·전투 판정은 건드리지 않는다(시각·연출·예산 어댑터만 연결).
//       · 본 모듈은 THREE·renderer·훅(getHeroRoot 등)을 인자로 주입받는다(전역·DOM 없음).
//
// 연결 범위(?v=84 · 정직 목록)
//   · TorchCandleFlickerV49(#490)   — 마을 등불·모닥불 PointLight 깜빡임(기존 torchLights 는 v4.8 이 이미 구동 → 제외)
//   · HeroArmorGemGlintV49(#490)    — 영웅 장비 MeshStandardMaterial 글린트(onBeforeCompile 1드로우콜)
//   · CombatHitStopKnockbackV49(#471) — 영웅·피격 대상 재질 림 플래시 패치 + hit() 상태(히트스톱 시계는 게임 클록에 미적용)
//   · CombatPulseVignetteV49(#499)  — 피격 맥동·저체력·보스전 비네트 오버레이(메인 렌더 뒤 1패스)
//   · StonePuddleMicroV49(#460)     — 마을 돌바닥 물웅덩이 3개(onBeforeCompile 1드로우콜 · 월드 XZ)
//   · DarkChocoWeatherCycleV49(#476) — 날씨 순환 상태머신 구동(환경 적용은 호스트 몫 — 미적용)
//   · LocomotionAccelBlendV49(#460) — 이동 입력 상태머신 구동(속도 미적용 — 상태만 기록)
//   · MobileShaderPrewarmV49(#476)  — ASTRA #507 프레임 스케줄러 + #511 프레임 예산 어댑터로 바닥 재질 셰이더 1조각/프레임 프리워밍
//   · ASTRA 어댑터 5종(#511/#518/#527/#530/#531) — main 코어로 인스턴스 생성·소유·dispose. (프레임 예산 어댑터만 실제 구동)
//     나머지 어댑터(전투 CCD·리플레이 / CSM·스트림 / 근접 CCD / 가시성·간접광·텍스처 예산·WebGPU 협상)는
//     생성만 하고 씬·전투에는 연결하지 않는다(debug().astra.used 로 정직 표기 — 본편 배선은 후속 작업).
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

export const V49_BRIDGE_ID = 'darkchoco_v49_bridge';
export const V49_BRIDGE_VERSION = '84.0.0';
export const V49_BRIDGE_MODULES = Object.freeze([
  'darkchoco_locomotion_puddle_haze_v49', 'darkchoco_dust_hitstop_bridge_v49', 'darkchoco_weather_aura_prewarm_v49',
  'darkchoco_flicker_glint_cast_v49', 'darkchoco_caustics_embers_barrier_v49', 'darkchoco_snow_afterimage_vignette_v49',
  'darkchoco_shafts_ripples_phasesky_v49', 'darkchoco_astra_core_adapter_v49', 'darkchoco_astra_combat_adapter_v49',
  'darkchoco_astra_csm_stream_adapter_v49', 'darkchoco_astra_melee_ccd_adapter_v49', 'darkchoco_astra_adaptive_gfx_adapter_v49',
]);

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * @param {object} THREE three.js r147 (본편 import 그대로)
 * @param {object} renderer 본편 WebGLRenderer
 * @param {object} hooks { now, getTheme, getFloorMaterial, getHeroRoot, getVillageLights, getPlayer, getHpRatio, getBossActive, isMobile }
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
  };
  m.flicker = attempt('flicker', () => FlickerGlintCast.createTorchFlicker(THREE, { preset: 'torch' }));
  m.glint = attempt('glint', () => FlickerGlintCast.createGemArmorGlint(THREE, { preset: 'armor' }));
  m.hitFeel = attempt('hitFeel', () => DustHitstop.createCombatHitFeel(THREE, { preset: 'heavy' }));
  m.vignette = attempt('vignette', () => SnowAfterimageVignette.createCombatVignette(THREE, { preset: 'standard' }));
  m.puddle = attempt('puddle', () => LocoPuddleHaze.createStonePuddles(THREE, { preset: 'rainy' }));
  m.weather = attempt('weather', () => WeatherAuraPrewarm.createWeatherCycle(THREE, { state: 'day' }));
  m.loco = attempt('loco', () => LocoPuddleHaze.createLocomotionBlend(THREE, { preset: 'default' }));
  m.prewarm = attempt('prewarm', () => WeatherAuraPrewarm.createShaderPrewarm(THREE, renderer, { budgetMs: 1.5, defaultCostMs: 0.5, maxJobsPerFrame: 1, now }));
  // #497/#504(커스틱스·드리프트·결계·빛줄기·물결·페이즈 하늘)는 본편 씬 배치(위치·발광·보스 페이즈)가 호스트 결정이라
  //   ?v=84 에서는 모듈 로드만 확인하고 씬에는 붙이지 않는다(후속 배선). 12개 모듈 id 전부 확인한다.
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
  astra.stream = attempt('astra.csm.stream', () => AstraCsmStreamAdapter.createAstraResourceStreamAdapter(StreamCore, RecoveryCore, ProfilerCore, { name: 'v49_main_stream_adapter' }));
  astra.melee = attempt('astra.melee', () => AstraMeleeCcdAdapter.createAstraMeleeSweepAdapter(THREE, AdvCcd, { name: 'v49_main_melee_adapter' }));
  astra.visibility = attempt('astra.gfx.visibility', () => AstraAdaptiveGfxAdapter.createAstraVisibilityAdapter(THREE, VisCore, { name: 'v49_main_visibility_adapter' }));
  astra.indirect = attempt('astra.gfx.indirect', () => AstraAdaptiveGfxAdapter.createAstraIndirectLightAdapter(THREE, GICore, { name: 'v49_main_indirect_adapter' }));
  astra.gpuFootprint = attempt('astra.gfx.footprint', () => AstraAdaptiveGfxAdapter.createAstraGpuFootprintAndBackendAdapter(FpCore, WgCore, { name: 'v49_main_gpu_adapter' }));

  /* ── 상태 ─────────────────────────────────────────────────────────────── */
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
            prewarmLastEnqueue = Object.freeze({ ok: true, reason: null, id: qid });
            prewarmEnqueued += 1;
            prewarmQueueId = qid;
            prewarmJobId = 'v49pre_' + tag;
            prewarmFloorTag = tag;
            const sub = astra.frameBudget.submitPrewarm(m.prewarm, { id: prewarmJobId, estimateMs: 0.5, priority: 0 });
            if (sub && sub.ok) { prewarmJobPending = true; mark('prewarm.submit', null); mark('prewarm.enqueue', null); }
            else { prewarmJobId = null; prewarmQueueId = null; mark('prewarm.submit', new Error(sub && sub.reason ? sub.reason : 'submit-rejected')); }
          } else {
            const reason = (enq && enq.reason) || 'rejected';
            prewarmLastEnqueue = Object.freeze({ ok: false, reason, id: qid });
            prewarmEnqueueRejects += 1;
            mark('prewarm.enqueue', new Error(reason));
          }
        } catch (e) { mark('prewarm.submit', e); }
      }
    } catch (e) { mark('onFloorBuilt', e); }
  }

  /** 매 프레임 — 모든 연출 모듈 갱신(실패한 기능은 자동으로 건너뛴다). */
  function update(dt) {
    if (disposed) return;
    const d = clamp(num(dt) || 0.016, 0, 0.05);
    updates += 1;
    // 영웅 재질(글린트·림 플래시) — 매 프레임 현재 영웅 재질과 대조해 교체·퇴장 재질을 역순 해제한다.
    try {
      const hr = typeof H.getHeroRoot === 'function' ? H.getHeroRoot() : null;
      if (hr !== lastHeroRoot) lastHeroRoot = hr;
      syncHeroMaterials(hr);
      reconcileTrackedMaterials();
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
    // ASTRA #511 프레임 예산 어댑터 — 프리워밍 1조각/프레임
    if (astra.frameBudget) {
      try {
        const rep = astra.frameBudget.runFrame({ budgetMs: 2, maxSlices: 1 });
        prewarmRuns += 1;
        if (rep && rep.ran > 0) prewarmDone += rep.ran;
        // 완료된 프리워밍 잡은 스케줄러 기록에서 제거(forget)해 고유 층 ID 가 누적되지 않게 한다.
        if (prewarmJobPending && prewarmJobId && m.prewarm) {
          const pst = m.prewarm.getState ? m.prewarm.getState() : null;
          if (pst && pst.remaining === 0) {
            if (typeof astra.frameBudget.forget === 'function') { try { astra.frameBudget.forget(prewarmJobId); } catch (e) { /* noop */ } }
            prewarmJobId = null; prewarmQueueId = null; prewarmJobPending = false;
          }
        }
      } catch (e) { mark('frameBudget.runFrame', e); }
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
    return out;
  }

  function pulseVignette(strength, duration) {
    if (disposed || !m.vignette) return false;
    try { const ok = m.vignette.pulse(strength === undefined ? 0.8 : clamp(num(strength), 0, 1.5), duration); if (ok) vignettePulses += 1; return ok; } catch (e) { mark('vignette.pulse', e); return false; }
  }

  /** 적 모델 퇴장(사망/제거) 알림 — 해당 루트에 붙인 hitFeel 재질 패치를 해제한다. */
  function onEnemyRemoved(root) {
    if (disposed) return false;
    return releaseEnemyRoot(root);
  }

  function astraSummary() {
    const info = (o) => (o ? Object.freeze({ id: o.id || o.kind || null, version: o.version || null, disposed: !!o.disposed }) : null);
    return Object.freeze({
      used: Object.freeze({ frameBudget: !!astra.frameBudget }),
      created: Object.freeze({
        shaderAdapter: info(astra.shaderAdapter), sceneAdapter: info(astra.sceneAdapter), frameBudget: info(astra.frameBudget),
        combatBroadphase: info(astra.broadphase), combatReplay: info(astra.replayAdapter),
        csmShadow: info(astra.csm), resourceStream: info(astra.stream), meleeCcd: info(astra.melee),
        visibility: info(astra.visibility), indirectLight: info(astra.indirect), gpuFootprint: info(astra.gpuFootprint),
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
    return Object.freeze({
      id: V49_BRIDGE_ID, version: V49_BRIDGE_VERSION, disposed, updates,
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
      }) : null,
      attachedMaterials: Object.freeze({ glint: glintAttached, hitFeel: hitFeelAttached }),
      mats: Object.freeze({ tracked: matOwners.size, hero: heroMats.size, enemyRoots: enemyRootMats.size, attachOps: matAttachOps, detachOps: matDetachOps, enemyReleases }),
      astra: astraSummary(),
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
    const done = [];
    const tryDispose = (name, fn) => { try { if (fn && typeof fn === 'function') fn(); done.push(name); } catch (e) { mark('dispose.' + name, e); } };
    for (const key of ['flicker', 'glint', 'hitFeel', 'vignette', 'puddle', 'weather', 'loco', 'prewarm']) {
      tryDispose(key, m[key] && m[key].dispose ? () => m[key].dispose() : null);
    }
    for (const key of ['shaderAdapter', 'sceneAdapter', 'frameBudget', 'broadphase', 'replayAdapter', 'csm', 'stream', 'melee', 'visibility', 'indirect', 'gpuFootprint']) {
      tryDispose('astra.' + key, astra[key] && astra[key].dispose ? () => astra[key].dispose() : null);
    }
    return Object.freeze({ disposed: true, disposedCount: done.length, features: Object.freeze({ ...features }) });
  }

  return Object.freeze({
    id: V49_BRIDGE_ID, version: V49_BRIDGE_VERSION,
    onFloorBuilt, update, render, onCombatHit, onEnemyRemoved, pulseVignette, debug, dispose,
    get disposed() { return disposed; },
    get modules() { return V49_BRIDGE_MODULES; },
  });
}
