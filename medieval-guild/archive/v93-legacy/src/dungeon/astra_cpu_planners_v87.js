// astra_cpu_planners_v87.js — 《다크 솔트》 ?v=87 — ASTRA #561~#564 순수 CPU 계획·참조 어댑터
// ════════════════════════════════════════════════════════════════════════════
// 배선 범위 (?v=87 · 본편 부팅·디버그 리포트 연결):
//   · #564 astra_postfx_budget_plan_v1  — 호스트가 추정한 패스 비용으로 «권고안»만 계산한다.
//                                          applied:false · 실제 합성 패스/품질 토글 없음(조언용 CPU 계획).
//   · #563 astra_terrain_lod_edge_plan_v1 — 호스트 추정 타일 격자(3×3 모바일 · 5×5 데스크톱)로 «미리보기 계획»만
//                                          계산한다. applied:false · 지형 메시/정점은 바꾸지 않는다.
//   · #561 astra_ssr_depth_trace_v1     — GPU 불투명 depth 패스가 필요하므로 실행하지 않는다.
//                                          「CPU 참조 API 준비 상태 + 합성 표본 자가검사 결과」만 보고(active:false).
//   · #562 astra_ao_depth_normal_v1     — GPU view-space depth/normal 패스가 필요하므로 실행하지 않는다.
//                                          「CPU 참조 API 준비 상태 + 합성 표본 자가검사 결과」만 보고(active:false · 강제 활성화 없음).
//   · 자가검사는 2×2 합성 depth·소수 합성 표본으로 API 가 실제 계산되는지만 확인한다 — GPU 패스 결과가 아니다.
// ════════════════════════════════════════════════════════════════════════════
import * as SsrDepthTrace from './astra_ssr_depth_trace_v1.mjs';
import * as AoDepthNormal from './astra_ao_depth_normal_v1.mjs';
import * as TerrainLodEdgePlan from './astra_terrain_lod_edge_plan_v1.mjs';
import * as PostfxBudgetPlan from './astra_postfx_budget_plan_v1.mjs';

export const MODULE_ID = 'astra_cpu_planners_v87';
export const MODULE_VERSION = '87.1.0';

export const ASTRA_V87_ADAPTERS = Object.freeze([
  Object.freeze({ pr: 561, module: 'astra_ssr_depth_trace_v1', mode: 'cpu-reference', gpuPassRequired: true, active: false }),
  Object.freeze({ pr: 562, module: 'astra_ao_depth_normal_v1', mode: 'cpu-reference', gpuPassRequired: true, active: false }),
  Object.freeze({ pr: 563, module: 'astra_terrain_lod_edge_plan_v1', mode: 'cpu-plan-preview', gpuPassRequired: false, active: false }),
  Object.freeze({ pr: 564, module: 'astra_postfx_budget_plan_v1', mode: 'cpu-plan-advisory', gpuPassRequired: false, active: false }),
]);

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const errText = (e) => String((e && e.message) || e).slice(0, 180);

/** 미리보기용 호스트 추정 기하 오차(m) — 실제 지형 메시의 LOD 를 구동하지 않는다. */
const PREVIEW_TERRAIN_ERRORS = Object.freeze([0, 0.05, 0.2, 0.8, 3.2, 12.8, 51.2]);
const PREVIEW_TILE_SIZE_M = 24;

/**
 * @param {object} opts { isMobile?: boolean }
 */
export function createAstraCpuPlannersV87(opts) {
  const o = opts || {};
  const isMobile = !!o.isMobile;
  const state = {
    disposed: false,
    postFxRuns: 0,
    terrainRuns: 0,
    postFxSeq: 0,
    terrainSeq: 0,
    lastPostFx: null,
    lastTerrain: null,
    lastErr: null,
    selfTest: null,
  };
  /** 미리보기 히스테리시스용 직전 레벨(타일 키 → level). */
  const prevLevels = new Map();

  const sources = Object.freeze({
    ssrDepthTrace: Object.freeze({
      id: SsrDepthTrace.MODULE_ID || null, version: SsrDepthTrace.MODULE_VERSION || null,
      api: typeof SsrDepthTrace.buildSSRDepthHierarchy === 'function' && typeof SsrDepthTrace.traceSSRDepth === 'function',
    }),
    aoDepthNormal: Object.freeze({
      id: AoDepthNormal.MODULE_ID || null, version: AoDepthNormal.MODULE_VERSION || null,
      api: typeof AoDepthNormal.estimateLocalAO === 'function' && typeof AoDepthNormal.filterAO === 'function',
    }),
    terrainLodEdgePlan: Object.freeze({
      id: TerrainLodEdgePlan.MODULE_ID || null, version: TerrainLodEdgePlan.MODULE_VERSION || null,
      api: typeof TerrainLodEdgePlan.planTerrainLOD === 'function' && typeof TerrainLodEdgePlan.terrainEdgeSamples === 'function',
    }),
    postfxBudgetPlan: Object.freeze({
      id: PostfxBudgetPlan.MODULE_ID || null, version: PostfxBudgetPlan.MODULE_VERSION || null,
      api: typeof PostfxBudgetPlan.planPostFX === 'function',
    }),
  });

  /* ── 부팅 자가검사 — 합성 표본으로 API 가 실제 계산되는지만 확인한다(GPU 패스 아님). ── */
  function runSelfTest() {
    const out = { ssrDepthTrace: null, aoDepthNormal: null, terrainLodEdgePlan: null, postfxBudgetPlan: null };
    try {
      const h = SsrDepthTrace.buildSSRDepthHierarchy({ width: 2, height: 2, depth: [0, 1, 2, 3] });
      const tr = SsrDepthTrace.traceSSRDepth(h, { from: [0, 0, 2], to: [1, 1, 2], thickness: 0.25, minT: 0, maxT: 1 });
      out.ssrDepthTrace = Object.freeze({ ok: !!tr && typeof tr.hit === 'boolean', hit: !!(tr && tr.hit), nodesVisited: tr ? num(tr.nodesVisited) : 0 });
    } catch (e) { out.ssrDepthTrace = Object.freeze({ ok: false, err: errText(e) }); }
    try {
      const ao = AoDepthNormal.estimateLocalAO({ position: [0, 0, 0], normal: [0, 0, 1], samples: [[0.1, 0, 0.1], [0, 0.2, 0.2]], radius: 1 });
      const f = AoDepthNormal.filterAO({ center: { visibility: ao.visibility, depth: 1, normal: [0, 0, 1] }, samples: [{ visibility: 0.6, depth: 1.05, normal: [0, 0, 1], distance: 1 }] });
      out.aoDepthNormal = Object.freeze({
        ok: Number.isFinite(ao.visibility) && ao.visibility >= 0 && ao.visibility <= 1 && Number.isFinite(f.visibility),
        visibility: Number.isFinite(ao.visibility) ? +ao.visibility.toFixed(4) : null,
        filtered: Number.isFinite(f.visibility) ? +f.visibility.toFixed(4) : null,
      });
    } catch (e) { out.aoDepthNormal = Object.freeze({ ok: false, err: errText(e) }); }
    try {
      const plan = TerrainLodEdgePlan.planTerrainLOD({
        baseSegments: 64, viewportHeight: 1080, fovY: Math.PI / 3, targetPixels: 2, hysteresis: 0.15,
        tiles: [
          { x: 0, y: 0, distance: 1, errors: [0, 0.05, 0.2, 0.8] },
          { x: 1, y: 0, distance: 1e4, errors: [0, 0.05, 0.2, 0.8] },
        ],
      });
      out.terrainLodEdgePlan = Object.freeze({
        ok: plan.tiles.length === 2, levels: plan.tiles.map((t) => t.level), triangles: plan.triangles,
      });
    } catch (e) { out.terrainLodEdgePlan = Object.freeze({ ok: false, err: errText(e) }); }
    try {
      const r = PostfxBudgetPlan.planPostFX({
        cap: 50, budgetUs: 1000, budgetBytes: 4096, switchPenalty: 1,
        passes: [
          { id: 'grade', required: true, levels: [{ id: 'safe', quality: 0, us: 100, bytes: 1000, utility: 5, supported: true, off: false }] },
          { id: 'bloom', required: false, levels: [
            { id: 'off', quality: 0, us: 0, bytes: 0, utility: 0, supported: true, off: true },
            { id: 'low', quality: 25, us: 300, bytes: 2000, utility: 4, supported: true, off: false },
          ] },
        ],
      });
      out.postfxBudgetPlan = Object.freeze({ ok: r.ok === true && r.selection.length === 2, us: r.us, bytes: r.bytes });
    } catch (e) { out.postfxBudgetPlan = Object.freeze({ ok: false, err: errText(e) }); }
    out.allOk = !!(out.ssrDepthTrace && out.ssrDepthTrace.ok && out.aoDepthNormal && out.aoDepthNormal.ok
      && out.terrainLodEdgePlan && out.terrainLodEdgePlan.ok && out.postfxBudgetPlan && out.postfxBudgetPlan.ok);
    out.allApiPresent = !!(sources.ssrDepthTrace.api && sources.aoDepthNormal.api && sources.terrainLodEdgePlan.api && sources.postfxBudgetPlan.api);
    return Object.freeze(out);
  }
  state.selfTest = runSelfTest();

  /** #564 — postFX 예산 «권고안». applied:false · 이 함수는 어떤 패스도 켜고 끄지 않는다. */
  function planPostFxBudget(input) {
    if (state.disposed) return null;
    try {
      const r = PostfxBudgetPlan.planPostFX(input);
      state.postFxRuns += 1;
      state.postFxSeq += 1;
      const summary = Object.freeze({
        seq: state.postFxSeq,
        ok: !!r.ok, reason: r.reason || null,
        us: r.ok ? r.us : null, bytes: r.ok ? r.bytes : null,
        score: r.ok ? r.score : null, switches: r.ok ? r.switches : null, visited: r.visited,
        selection: Object.freeze((r.selection || []).map((s) => Object.freeze({ id: s.id, level: s.level, off: !!s.off }))),
        advisory: true, applied: false,
      });
      state.lastPostFx = summary;
      return summary;
    } catch (e) {
      state.lastErr = 'postfx:' + errText(e);
      return null;
    }
  }

  /** #563 — 지형 LOD «미리보기 계획». applied:false · 지형 메시/정점을 바꾸지 않는다. */
  function planTerrainLodPreview(host) {
    if (state.disposed) return null;
    const h = host || {};
    try {
      const span = isMobile ? 1 : 2; // 모바일 3×3 · 데스크톱 5×5
      const px = num(h.playerX), pz = num(h.playerZ);
      const tiles = [];
      for (let gy = -span; gy <= span; gy += 1) {
        for (let gx = -span; gx <= span; gx += 1) {
          const cx = (gx + 0.5) * PREVIEW_TILE_SIZE_M;
          const cz = (gy + 0.5) * PREVIEW_TILE_SIZE_M;
          // 보수적 시선 깊이 하한(수평 거리 + 1m) — 미리보기용 호스트 추정.
          const dist = Math.max(1, Math.hypot(cx - px, cz - pz) + 1);
          const tile = { x: gx, y: gy, distance: dist, errors: PREVIEW_TERRAIN_ERRORS };
          const prev = prevLevels.get(gx + ',' + gy);
          if (prev !== undefined) tile.previousLevel = prev;
          tiles.push(tile);
        }
      }
      const plan = TerrainLodEdgePlan.planTerrainLOD({
        tiles, baseSegments: 64,
        viewportHeight: Math.max(1, num(h.viewportHeight) || (isMobile ? 390 : 900)),
        fovY: num(h.fovY) || Math.PI / 3,
        targetPixels: 2, hysteresis: 0.15,
      });
      for (const t of plan.tiles) prevLevels.set(t.x + ',' + t.y, t.level);
      state.terrainRuns += 1;
      state.terrainSeq += 1;
      let stitchEdges = 0;
      for (const t of plan.tiles) stitchEdges += t.stitch.length;
      const summary = Object.freeze({
        seq: state.terrainSeq, ok: true, previewOnly: true, applied: false,
        grid: (span * 2 + 1) + 'x' + (span * 2 + 1), tileCount: plan.tiles.length,
        triangles: plan.triangles, uniformTriangles: plan.uniformTriangles, stitchEdges,
        levels: Object.freeze(plan.tiles.map((t) => t.level)),
        sample: Object.freeze(plan.tiles.slice(0, 5).map((t) => Object.freeze({ x: t.x, y: t.y, level: t.level, desired: t.desiredLevel, segments: t.segments, stitch: t.stitch.length }))),
        note: 'CPU preview only — terrain meshes are unchanged',
      });
      state.lastTerrain = summary;
      return summary;
    } catch (e) {
      state.lastErr = 'terrain:' + errText(e);
      return null;
    }
  }

  function debug(wireState) {
    const w = wireState || {};
    return Object.freeze({
      id: MODULE_ID, version: MODULE_VERSION, disposed: state.disposed,
      sources,
      selfTest: state.selfTest,
      postfxBudgetPlan: Object.freeze({
        runs: num(w.postfxRuns) || state.postFxRuns, lastFrame: w.lastPostfxFrame == null ? null : w.lastPostfxFrame,
        last: state.lastPostFx, advisory: true, applied: false,
      }),
      terrainLodPreview: Object.freeze({
        runs: num(w.terrainRuns) || state.terrainRuns, theme: w.lastTerrainTheme || null,
        last: state.lastTerrain, previewOnly: true, applied: false,
      }),
      cpuReferences: Object.freeze({
        ssrDepthTrace: Object.freeze({
          module: SsrDepthTrace.MODULE_ID, version: SsrDepthTrace.MODULE_VERSION, prepared: true,
          gpuPassRequired: true, active: false, reason: 'gpu-opaque-depth-pass-not-attached',
        }),
        aoDepthNormal: Object.freeze({
          module: AoDepthNormal.MODULE_ID, version: AoDepthNormal.MODULE_VERSION, prepared: true,
          gpuPassRequired: true, active: false, reason: 'gpu-view-depth-normal-pass-not-attached',
        }),
      }),
      adapters: ASTRA_V87_ADAPTERS,
      lastErr: state.lastErr,
    });
  }

  function dispose() {
    state.disposed = true;
    prevLevels.clear();
    return Object.freeze({ disposed: true });
  }

  return Object.freeze({
    id: MODULE_ID, version: MODULE_VERSION,
    get disposed() { return state.disposed; },
    get selfTest() { return state.selfTest; },
    get postFxRuns() { return state.postFxRuns; },
    get terrainRuns() { return state.terrainRuns; },
    get lastPostFx() { return state.lastPostFx; },
    get lastTerrain() { return state.lastTerrain; },
    planPostFxBudget, planTerrainLodPreview,
    debug, dispose,
  });
}
