// QA — darkchoco_astra_mobile_opt_v93.mjs 실배선 회귀 테스트(Node 전용 · 실제 r147 THREE + 모의 GL/렌더러/호스트 훅)
// 커버:
//  ① 플래그(?astra_opt=1 옵트인 · ?astra_opt=0 비활성 · 기본 OFF) · 모바일/저사양/데스크톱 적용 범위
//  ② Post-FX 예산 계획(옵트인 시): 모바일(low+fxaa+grade) · 데스크톱(예산 2000 → high+fxaa+grade)
//     · cap=0/elevated cap 반영 · iOS(bloom 미지원) · 압력(0→1→2→0) 히스테리시스 · apply 실패/예외 폴백 · 호스트 예외 격리
//  ③ GPU 부하 예측: EXT_disjoint_timer_query_webgl2 표본 수집·disjoint 무효화·확장 없음(보조 압력) · devqa 소유 시 비움 · beginQuery 예외 폴백
//  ④ 인스턴스 업로드: r169 멀티 범위(addUpdateRange) · 레거시 단일 범위(updateRange) · 전체 업로드 폴백 · prefix 모드 · 중복 슬롯 · 예외 폴백 · dispose 원복
//  ⑤ 셰이더 변형 중복 제거: 같은 변형 그룹→대표 1개 · 재방문 스킵 · 소스/캐시키 변경 재계획 · enqueue 실패 재시도 · 컨텍스트 에포크 재계획
//  ⑥ dungeon3d/브리지 소스 계약(실제 훅 연결 확인)
import {createFrameWorkScheduler} from '../src/dungeon/astra_frame_work_scheduler_v49.js';
import {createAstraFrameBudgetAdapter} from '../src/dungeon/darkchoco_astra_core_adapter_v49.js';
import {createShaderPrewarm} from '../src/dungeon/darkchoco_weather_aura_prewarm_v49.js';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  createAstraMobileOptV93, parseAstraOptFlags, ASTRA_MOBILE_OPT_ID, ASTRA_MOBILE_OPT_VERSION,
  ASTRA_MOBILE_OPT_MODULES, ASTRA_OPT_TUNING,
} from '../src/dungeon/darkchoco_astra_mobile_opt_v93.mjs';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0; const fails = [];
function check(label, cond) { if (cond) pass += 1; else { fails.push(label); console.log('FAIL: ' + label); } }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');

/* ── 공용 모의 객체 ──────────────────────────────────────────────────── */
function makeAttr169(capacity) {
  const attr = {
    count: capacity * 16, version: 0, updateRanges: [], uploads: [], clearCalls: 0,
    addUpdateRange(s, c) { attr.updateRanges.push({ start: s, count: c }); },
    clearUpdateRanges() { attr.updateRanges.length = 0; attr.clearCalls += 1; },
    _throwOnAdd: false,
  };
  Object.defineProperty(attr, 'needsUpdate', {
    // 실제 r169 렌더러 동작 모사: version++ 후 다음 렌더에서 범위를 업로드하고 clearUpdateRanges() 한다.
    get() { return false; },
    set(v) { if (v === true) { attr.version += 1; attr.uploads.push(attr.updateRanges.map((r) => ({ start: r.start, count: r.count }))); attr.updateRanges.length = 0; } },
  });
  attr.addUpdateRange = function (s, c) { if (attr._throwOnAdd) throw new Error('attr failure'); attr.updateRanges.push({ start: s, count: c }); };
  return attr;
}
function makeAttrLegacy(capacity) {
  const attr = { count: capacity * 16, version: 0, updateRange: { offset: 0, count: -1 } };
  Object.defineProperty(attr, 'needsUpdate', { get() { return false; }, set(v) { if (v === true) attr.version += 1; } });
  return attr;
}
function makeAttrFullOnly(capacity) {
  const attr = { count: capacity * 16, version: 0 };
  Object.defineProperty(attr, 'needsUpdate', { get() { return false; }, set(v) { if (v === true) attr.version += 1; } });
  return attr;
}
function makeSlotPool(capacity, attr) {
  const a = attr || makeAttr169(capacity);
  const mesh = { count: capacity, instanceMatrix: a };
  const handle = { mesh, capacity, nextSlot: 0, push() { const s = handle.nextSlot; handle.nextSlot = (s + 1) % capacity; return s; } };
  return { attr: a, mesh, handle };
}
function makeFakeGpuGl(opts = {}) {
  const ext = { TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB };
  const gl = {
    QUERY_RESULT_AVAILABLE: 0x8867, QUERY_RESULT: 0x8866,
    extPresent: opts.ext !== false, writeGpuMs: opts.gpuMs != null ? opts.gpuMs : 8,
    disjoint: false, inQuery: false, created: 0, deleted: 0, throwOnBegin: false, __lost: false,
    getExtension(name) { return (name === 'EXT_disjoint_timer_query_webgl2' && gl.extPresent) ? ext : null; },
    createQuery() { if (opts.createNull) return null; gl.created += 1; return { id: gl.created, ended: false, ns: null }; },
    beginQuery(target, q) { if (gl.throwOnBegin) throw new Error('gl begin failure'); if (gl.inQuery) throw new Error('query already active'); gl.inQuery = true; gl.activeQ = q; },
    endQuery() { if (!gl.inQuery) throw new Error('no active query'); gl.inQuery = false; const q = gl.activeQ; q.ended = true; q.ns = Math.round((gl.writeGpuMs == null ? 0 : gl.writeGpuMs) * 1e6); },
    getQueryParameter(q, p) { if (p === gl.QUERY_RESULT_AVAILABLE) return q.ended === true; if (p === gl.QUERY_RESULT) return q.ns; return null; },
    getParameter(p) { if (p === ext.GPU_DISJOINT_EXT) return gl.disjoint; return null; },
    deleteQuery() { gl.deleted += 1; },
    isContextLost() { return gl.__lost; },
  };
  return gl;
}
function makeFakeRenderer(gl) {
  return {
    capabilities: { isWebGL2: true },
    getContext() { return gl; },
  };
}
/** 모바일 호스트 훅(적용 기록을 남긴다) — 옵트인(?astra_opt=1) 기본값 · 테스트별로 덮어쓴다. */
function makeHooks(over = {}) {
  const rec = { applied: [], enqueued: [], applyResult: undefined };
  const hooks = Object.assign({
    isMobile: () => true, isLowEnd: () => false,
    getCap: () => 100,
    getPostFxInfo: () => ({ ios: false, bloomSupported: true, fxaaSupported: true, gradeSupported: true }),
    applyPostFx: (sel) => { rec.applied.push(sel.map((s) => ({ id: s.id, level: s.level }))); return rec.applyResult !== undefined ? rec.applyResult : { applied: true }; },
    getHostFrameStats: () => ({ frameMs: 16, p95Ms: 16 }),
    getScene: () => null, getFloorMaterial: () => null, prewarmNow: () => 0,
    enqueuePrewarm: (id, material, opts) => { rec.enqueued.push({ id, material, opts }); return { ok: true, scheduled: true, verify: () => 'done' }; },
    search: '?astra_opt=1',
  }, over);
  return { hooks, rec };
}
function sigOf(applied) { return applied.map((a) => a.map((s) => s.id + ':' + s.level).join(',')).join(' | '); }

/* ═══════════════════ ① 플래그 ═══════════════════ */
{
  check('모듈 메타 id/version/4종', ASTRA_MOBILE_OPT_ID === 'darkchoco_astra_mobile_opt_v93' && ASTRA_MOBILE_OPT_VERSION === '93.0.1'
    && ASTRA_MOBILE_OPT_MODULES.length === 4 && ASTRA_MOBILE_OPT_MODULES.every((m) => /^astra_.*_v1$/.test(m)));
  const d = parseAstraOptFlags('');
  check('플래그 기본(옵트인): enabled false · prewarm/upload true(플래그 값)', d.enabled === false && d.forced === false && d.prewarm === true && d.upload === true && d.optIn === false);
  const off = parseAstraOptFlags('?astra_opt=0');
  check('?astra_opt=0 → explicitOff', off.enabled === false && off.explicitOff === true);
  const force = parseAstraOptFlags('?astra_opt=1');
  check('?astra_opt=1 → forced', force.enabled === true && force.forced === true);
  const sub = parseAstraOptFlags('?astra_opt=1&astra_prewarm=0&astra_upload=0');
  check('?astra_prewarm=0 / ?astra_upload=0 → 개별 비활성', sub.prewarm === false && sub.upload === false && sub.enabled === true);
}
{
  // 기본(옵트인 전) — ?astra_opt 없음: 완전 OFF(기존 경로). GL 조회·계획·래핑·프리워밍 0.
  let extCalls = 0;
  const gl = makeFakeGpuGl({}); const origGetExt = gl.getExtension; gl.getExtension = (n) => { extCalls += 1; return origGetExt(n); };
  const { hooks, rec } = makeHooks({ search: '' });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  opt.update(); opt.update();
  const pool = makeSlotPool(16); const beforePush = pool.handle.push;
  const d = opt.debug();
  check('기본 OFF(옵트인 전): update·begin·track·floor 모두 무동작 · getExtension 0', d.flags.enabled === false && d.mode === 'off' && d.postfx.runs === 0 && rec.applied.length === 0 && opt.beginGpuSample() === null && extCalls === 0 && d.gpu.available === false
    && opt.trackInstancePool(pool.handle, { name: 'x', write: 'push', capacity: 16 }) === null && pool.handle.push === beforePush && opt.onFloorBuilt('crypt') === null && rec.enqueued.length === 0);
  opt.notifyContextRestored();
  check('기본 OFF: notifyContextRestored 도 GL 조회 없음(epoch 1 유지)', extCalls === 0 && opt.debug().gpu.epoch === 1 && opt.debug().context.restores === 0);
  opt.dispose();
}

/* ═══════════════════ ② Post-FX 예산 계획/적용 ═══════════════════ */
{
  // 모바일 기본 — low bloom + fxaa + grade 적용
  const gl = makeFakeGpuGl({ ext: false });
  const { hooks, rec } = makeHooks();
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  opt.update();
  const d1 = opt.debug();
  check('모바일 첫 틱: 계획 ok · 적용 1회', d1.postfx.runs === 1 && d1.postfx.applied === 1 && rec.applied.length === 1);
  check('모바일 예산 900us → bloom:low + fxaa:on + grade:on', sigOf(rec.applied) === 'bloom:low,fxaa:on,grade:on');
  check('계획 비용이 예산 이내(860 ≤ 900)', d1.postfx.lastPlan.ok === true && d1.postfx.lastPlan.us === 860 && d1.postfx.lastPlan.us <= d1.postfx.lastInput.budgetUs);
  check('입력 tier=mobile · cap=100 · supported 전부 true', d1.postfx.lastInput.tier === 'mobile' && d1.postfx.lastInput.cap === 100 && d1.postfx.lastInput.supported.bloom === true);
  opt.update(); // 같은 구성 → 재적용 없음
  check('같은 입력 재틱: 재적용 0(서명 동일)', opt.debug().postfx.applied === 1 && rec.applied.length === 1);
  opt.dispose();
}
{
  // ?astra_opt=1 데스크톱 — 옵트인 실험 적용(예산 2000 → bloom high + fxaa + grade = 1340us, 압력 0 에서 기존 화질과 동일)
  const f = makeHooks({ isMobile: () => false });
  const optF = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), f.hooks);
  optF.update();
  const dF = optF.debug();
  check('?astra_opt=1 데스크톱: 옵트인 적용 · budget 2000 · bloom high + fxaa + grade(1340us)', dF.applyActive === true && dF.postfx.applied === 1 && dF.postfx.lastInput.tier === 'desktop' && dF.postfx.lastInput.budgetUs === 2000
    && dF.postfx.lastPlan.ok === true && dF.postfx.lastPlan.us === 1340 && sigOf(f.rec.applied) === 'bloom:high,fxaa:on,grade:on');
  optF.dispose();
  // ?astra_opt=0 완전 비활성
  const off = makeHooks({ search: '?astra_opt=0' });
  const optOff = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), off.hooks);
  optOff.update(); optOff.update();
  check('?astra_opt=0: 계획·적용·샘플러 모두 비활성', optOff.debug().postfx.runs === 0 && off.rec.applied.length === 0 && optOff.beginGpuSample() === null);
  const pool = makeSlotPool(16);
  const before = pool.handle.push;
  check('?astra_opt=0: 인스턴스 풀 감싸지 않음', optOff.trackInstancePool(pool.handle, { name: 'x', write: 'push', capacity: 16 }) === null && pool.handle.push === before);
  check('?astra_opt=0: onFloorBuilt 무동작', optOff.onFloorBuilt('crypt') === null && off.rec.enqueued.length === 0);
  optOff.dispose();
}
{
  // 저사양 기본 예산 620 → fxaa + grade (bloom off)
  const { hooks, rec } = makeHooks({ isLowEnd: () => true });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hooks);
  opt.update();
  check('저사양 예산 620 → bloom:off + fxaa:on + grade:on', sigOf(rec.applied) === 'bloom:off,fxaa:on,grade:on' && opt.debug().postfx.lastInput.tier === 'lowEnd');
  opt.dispose();
}
{
  // cap 반영: 0 → 전부 off · 60 → bloom low + fxaa + grade · 45 → bloom low 만
  const { hooks, rec } = makeHooks({ getCap: () => 0 });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hooks);
  opt.update();
  check('cap=0 → 전부 off(선택 연출 없음 · #671 effectiveCap=0 보존 전제)', sigOf(rec.applied) === 'bloom:off,fxaa:off,grade:off' && opt.debug().postfx.lastInput.cap === 0 && opt.debug().postfx.lastPlan.us === 0);
  opt.dispose();
  const c60 = makeHooks({ getCap: () => 60 });
  const opt60 = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), c60.hooks);
  opt60.update();
  check('cap=60 → bloom:low + fxaa:on + grade:on', sigOf(c60.rec.applied) === 'bloom:low,fxaa:on,grade:on');
  opt60.dispose();
}
{
  // iOS: bloom 미지원 → fxaa + grade 만
  const { hooks, rec } = makeHooks({ getPostFxInfo: () => ({ ios: true, bloomSupported: false, fxaaSupported: true, gradeSupported: true }) });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hooks);
  opt.update();
  check('iOS(bloom 미지원): bloom:off + fxaa:on + grade:on', sigOf(rec.applied) === 'bloom:off,fxaa:on,grade:on' && opt.debug().postfx.lastInput.supported.bloom === false);
  opt.dispose();
}
{
  // apply 실패(no-postfx) → applied 0 · reason 기록 · 서명 미확정(다음 틱 재시도)
  const gl = makeFakeGpuGl({ ext: false });
  const { hooks, rec } = makeHooks();
  rec.applyResult = { applied: false, reason: 'no-postfx' };
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  opt.update();
  check('호스트 no-postfx: applied 0 · reason no-postfx', opt.debug().postfx.applied === 0 && opt.debug().postfx.reason === 'no-postfx' && opt.debug().postfx.appliedSignature === null);
  rec.applyResult = { applied: true };
  for (let i = 0; i < 30; i += 1) opt.update();
  check('컴포저 준비 후(30프레임 주기) 재시도 → 적용 1', opt.debug().postfx.applied === 1 && opt.debug().postfx.reason === null);
  opt.dispose();
}
{
  // 호스트 예외 격리
  const info = {}; Object.defineProperty(info, 'bloomSupported', { get() { throw new Error('boom-info'); } });
  const { hooks, rec } = makeHooks({ getPostFxInfo: () => info });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hooks);
  opt.update();
  const d = opt.debug();
  check('계획 중 예외 → fails 1 · lastErr 기록 · 예외 없음', d.postfx.fails === 1 && /boom-info/.test(d.postfx.lastErr || '') && d.postfx.applied === 0);
  opt.dispose();
  const t = makeHooks({ applyPostFx: () => { throw new Error('boom-apply'); } });
  const optT = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), t.hooks);
  optT.update();
  check('applyPostFx 예외 → host-throw 폴백(적용 0)', optT.debug().postfx.applied === 0 && /host-throw/.test(optT.debug().postfx.reason || ''));
  optT.dispose();
}

/* ═══════════════════ ③ GPU 부하 예측 ═══════════════════ */
{
  // 확장 없음 → 보조 압력(hostFrame p95 28ms → 압력 1)
  const gl = makeFakeGpuGl({ ext: false });
  let p95 = 28;
  const { hooks, rec } = makeHooks({ getHostFrameStats: () => ({ frameMs: p95, p95Ms: p95 }) });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  opt.update();
  const g0 = opt.debug().gpu;
  check('확장 없음: available false · reason no-ext · forecast null', g0.available === false && g0.reason === 'no-ext' && g0.forecast === null);
  for (let i = 0; i < 45; i += 1) opt.update();
  const d1 = opt.debug();
  check('보조 압력: hostFrame p95 28ms → 2회 연속 폴 → pressure 1 · basis hostFrame-fallback', d1.gpu.pressure === 1 && d1.gpu.pressureBasis === 'hostFrame-fallback');
  check('압력 1 → 예산 450 · bloom:off + fxaa:on + grade:on 재적용', d1.postfx.lastInput.budgetUs === 450 && sigOf(rec.applied).indexOf('bloom:off,fxaa:on,grade:on') >= 0 && d1.postfx.lastInput.pressure === 1);
  p95 = 40;
  for (let i = 0; i < 45; i += 1) opt.update();
  check('p95 40ms → pressure 2 · 예산 280 · fxaa:on 만', opt.debug().gpu.pressure === 2 && opt.debug().postfx.lastInput.budgetUs === 280 && sigOf(rec.applied).endsWith('bloom:off,fxaa:on,grade:off'));
  p95 = 10;
  for (let i = 0; i < 100; i += 1) opt.update();
  check('p95 10ms → 4회 연속 폴 후 pressure 0 복귀 · 예산 900', opt.debug().gpu.pressure === 0 && opt.debug().postfx.lastInput.budgetUs === 900 && sigOf(rec.applied).endsWith('bloom:low,fxaa:on,grade:on'));
  opt.dispose();
}
{
  // 실제 GPU 타이머 표본 → 예측기 → 압력 상승/하강
  const gl = makeFakeGpuGl({ gpuMs: 9 });
  const { hooks, rec } = makeHooks();
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  for (let i = 0; i < 20; i += 1) { const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update(); }
  let g = opt.debug().gpu;
  check('GPU 표본 20개 수집 · 예측 forecast 생성 · 샘플 표본 유효', g.available === true && g.samples === 20 && g.forecast !== null && g.forecast.samples === 20 && g.pressure === 0);
  check('GPU 예측 basis=gpu-forecast · 9ms 는 예산 이내(overBudgetRisk false)', g.pressureBasis === 'gpu-forecast' && g.forecast.overBudgetRisk === false);
  // 19ms 부하 → 압력 1
  gl.writeGpuMs = 19;
  for (let i = 0; i < 45; i += 1) { const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update(); }
  g = opt.debug().gpu;
  check('GPU 19ms 표본 → forecast overBudgetRisk · pressure 1', g.forecast.overBudgetRisk === true && g.pressure === 1 && g.pressureChanges === 1);
  check('GPU 압력 1 반영: 예산 450(bloom off)', opt.debug().postfx.lastInput.pressure === 1 && opt.debug().postfx.lastInput.budgetUs === 450 && sigOf(rec.applied).endsWith('bloom:off,fxaa:on,grade:on'));
  // 25ms → 압력 2
  gl.writeGpuMs = 25;
  for (let i = 0; i < 45; i += 1) { const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update(); }
  check('GPU 25ms → pressure 2 · 예산 280 · fxaa 만', opt.debug().gpu.pressure === 2 && opt.debug().postfx.lastInput.budgetUs === 280 && sigOf(rec.applied).endsWith('bloom:off,fxaa:on,grade:off'));
  // 6ms로 회복 → 4폴 뒤 0
  gl.writeGpuMs = 6;
  for (let i = 0; i < 90; i += 1) { const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update(); }
  check('GPU 6ms 회복 → pressure 0 복귀 · 예산 900', opt.debug().gpu.pressure === 0 && opt.debug().postfx.lastInput.budgetUs === 900 && sigOf(rec.applied).endsWith('bloom:low,fxaa:on,grade:on'));
  // disjoint → 무효 표본
  const invBefore = opt.debug().gpu.invalid;
  gl.disjoint = true;
  for (let i = 0; i < 3; i += 1) { const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update(); }
  gl.disjoint = false;
  check('GPU_DISJOINT → 무효 표본 기록(invalid 증가)', opt.debug().gpu.invalid > invBefore);
  // 쿼리 정리 누수 0 (전부 deleteQuery 호출)
  check('쿼리 누수 0: created === deleted + pending + (active?)', gl.created === gl.deleted + opt.debug().gpu.pending);
  opt.dispose();
  check('dispose 후 샘플러 정리(대기 쿼리 0)', opt.debug().gpu.pending === 0 && opt.beginGpuSample() === null);
}
{
  // beginQuery 예외 → 샘플러 비활성 폴백
  const gl = makeFakeGpuGl({});
  gl.throwOnBegin = true;
  const { hooks } = makeHooks();
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  const tk = opt.beginGpuSample();
  check('beginQuery 예외 → null · available false · reason begin-error', tk === null && opt.debug().gpu.available === false && opt.debug().gpu.reason === 'begin-error');
  opt.dispose();
  // ?devqa=1 옵트인 훅이 쿼리 소유 → 샘플러 비움
  const gl2 = makeFakeGpuGl({});
  globalThis.__DARKSALT_DEVQA__ = { beginRender() { return {}; }, endRender() {} };
  const opt2 = createAstraMobileOptV93(THREE, makeFakeRenderer(gl2), makeHooks().hooks);
  const tk2 = opt2.beginGpuSample();
  delete globalThis.__DARKSALT_DEVQA__;
  check('devqa 소유 시 샘플러 비움(중첩 쿼리 회피)', tk2 === null && opt2.debug().gpu.reason === 'devqa-owned' && gl2.created === 0);
  opt2.dispose();
}
{
  // 컨텍스트 손실/복구 — 에포크 증가 · 예측기 리셋 · 재초기화
  const gl = makeFakeGpuGl({ gpuMs: 8 });
  const { hooks } = makeHooks();
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  for (let i = 0; i < 6; i += 1) { const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update(); }
  check('손실 전 에포크 1 · samples > 0', opt.debug().gpu.epoch === 1 && opt.debug().gpu.samples > 0);
  gl.__lost = true; opt.update();
  check('컨텍스트 손실 감지 → lost true · epoch 유지 · 샘플러 비움', opt.debug().context.lost === true && opt.debug().gpu.available === false && opt.debug().gpu.reason === 'context-lost');
  gl.__lost = false; opt.update();
  const d = opt.debug();
  check('컨텍스트 복구 → epoch 2 · restores 1 · 샘플러 재오픈', d.context.lost === false && d.gpu.epoch === 2 && d.context.restores === 1 && d.gpu.available === true && d.gpu.reason === 'ok');
  const tk = opt.beginGpuSample(); opt.endGpuSample(tk); opt.update();
  check('복구 후 표본은 새 에포크(context 2)로 재시작(snapshot samples 1)', opt.debug().gpu.samples === 7 && opt.debug().gpu.snapshot.context === 2 && opt.debug().gpu.snapshot.samples === 1);
  opt.dispose();
}

/* ═══════════════════ ④ 인스턴스 업로드 ═══════════════════ */
{
  // r169 멀티 범위: 슬롯 0,1 → 범위 1개 [0,32] · 슬롯 5,10 → 범위 2개
  const pool = makeSlotPool(16);
  const { hooks } = makeHooks();
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hooks);
  const info = opt.trackInstancePool(pool.handle, { name: 'afterimage', write: 'push', mode: 'slot', capacity: 16 });
  check('풀 추적: multi true · capacity 16', !!info && info.multi === true && info.capacity === 16);
  pool.handle.push(); pool.handle.push();
  check('beforeRender 전에는 업로드 없음(계획만 대기)', pool.attr.version === 0 && pool.attr.updateRanges.length === 0);
  opt.beforeRender();
  let d = opt.debug().upload;
  check('인접 2슬롯 → 한 범위 [0,32] 만 addUpdateRange · needsUpdate 1', pool.attr.version === 1 && JSON.stringify(pool.attr.uploads[0]) === JSON.stringify([{ start: 0, count: 32 }]));
  check('업로드 통계: dirty 2 · uploaded 2 · 범위 1 · 절약 14슬롯', d.last.mode === 'ranges' && d.last.dirtySlots === 2 && d.last.uploadedSlots === 2 && d.last.ranges === 1 && d.last.extraSlots === 0 && d.savedSlots === 14);
  pool.handle.nextSlot = 5; pool.handle.push();
  pool.handle.nextSlot = 10; pool.handle.push();
  opt.beforeRender();
  check('떨어진 2슬롯 → 범위 2개([80,16],[160,16]) · uploaded 2', JSON.stringify(pool.attr.uploads[1]) === JSON.stringify([{ start: 80, count: 16 }, { start: 160, count: 16 }]) && opt.debug().upload.last.uploadedSlots === 2);
  // 같은 슬롯 중복 쓰기 → dirty 1
  pool.handle.nextSlot = 3; pool.handle.push(); pool.handle.nextSlot = 3; pool.handle.push();
  opt.beforeRender();
  check('같은 슬롯 중복 쓰기 → dirty 1 · 범위 1', opt.debug().upload.last.dirtySlots === 1 && JSON.stringify(pool.attr.uploads[2]) === JSON.stringify([{ start: 48, count: 16 }]));
  // 원래 반환값 보존
  pool.handle.nextSlot = 7;
  check('감싼 메서드 반환값 보존(슬롯 7)', pool.handle.push() === 7);
  opt.beforeRender();
  check('슬롯 7 → [112,16] 범위', JSON.stringify(pool.attr.uploads[3]) === JSON.stringify([{ start: 112, count: 16 }]));
  // 쓰기 없는 프레임 → 업로드 없음
  const v = pool.attr.version; opt.beforeRender();
  check('변경 없는 프레임: needsUpdate 0', pool.attr.version === v);
  // dispose → 원래 함수 원복
  const wrapped = pool.handle.push;
  opt.dispose();
  check('dispose: 풀 메서드 원복(래퍼 제거)', pool.handle.push !== wrapped && typeof pool.handle.push === 'function');
  const v2 = pool.attr.version; pool.handle.push(); opt.beforeRender();
  check('dispose 후: 래퍼 없음 → needsUpdate 0', pool.attr.version === v2);
}
{
  // prefix 모드(접지 그림자 update → n 반환)
  const attr = makeAttr169(32);
  const mesh = { count: 32, instanceMatrix: attr };
  const handle = { mesh, capacity: 32, update(list) { return Math.min(list.length, 32); } };
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  opt.trackInstancePool(handle, { name: 'contactShadows', write: 'update', mode: 'prefix', capacity: 32 });
  handle.update([1, 2, 3, 4, 5]);
  opt.beforeRender();
  check('prefix 모드: n=5 → [0,80] 한 범위 · dirty 5', JSON.stringify(attr.uploads[0]) === JSON.stringify([{ start: 0, count: 80 }]) && opt.debug().upload.last.mode === 'ranges');
  opt.dispose();
}
{
  // 레거시 단일 범위(r147 updateRange) 폴백
  const attr = makeAttrLegacy(16);
  const mesh = { count: 16, instanceMatrix: attr };
  const handle = { mesh, capacity: 16, nextSlot: 2, push() { const s = handle.nextSlot; handle.nextSlot = 10; return s; } };
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  const info = opt.trackInstancePool(handle, { name: 'legacy', write: 'push', capacity: 16 });
  handle.push(); // slot 2
  handle.push(); // slot 10
  opt.beforeRender();
  check('레거시 폴백: multi false · singleRange 스팬 [32,144] 로 updateRange 제한', info.multi === false
    && JSON.stringify(attr.updateRange) === JSON.stringify({ offset: 32, count: 144 }) && attr.version === 1 && opt.debug().upload.last.mode === 'single-range');
  opt.dispose();
}
{
  // 부분 업로드 API 자체가 없음 → 계획만 세우고 전체 업로드 폴백
  const attr = makeAttrFullOnly(16);
  const mesh = { count: 16, instanceMatrix: attr };
  const handle = { mesh, capacity: 16, push() { return 4; } };
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  opt.trackInstancePool(handle, { name: 'full', write: 'push', capacity: 16 });
  handle.push(); opt.beforeRender();
  check('폴백: needsUpdate 만(전체 업로드) · fullFallbacks 1', attr.version === 1 && opt.debug().upload.fullFallbacks === 1 && opt.debug().upload.last.mode === 'full-fallback');
  opt.dispose();
}
{
  // 예외 폴백: addUpdateRange 가 던져도 needsUpdate 는 반드시 걸고 계속
  const attr = makeAttr169(16); attr._throwOnAdd = true;
  const mesh = { count: 16, instanceMatrix: attr };
  const handle = { mesh, capacity: 16, push() { return 1; } };
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  opt.trackInstancePool(handle, { name: 'throw', write: 'push', capacity: 16 });
  handle.push();
  let threw = false; try { opt.beforeRender(); } catch (e) { threw = true; }
  check('범위 적용 예외 → 전체 업로드 폴백(needsUpdate) · 예외 전파 없음', threw === false && attr.version === 1 && opt.debug().upload.errors === 1 && opt.debug().upload.fullFallbacks === 1);
  // 원래 push 예외는 그대로 전파
  const badHandle = { mesh, capacity: 16, push() { throw new Error('orig-boom'); } };
  opt.trackInstancePool(badHandle, { name: 'bad', write: 'push', capacity: 16 });
  let msg = ''; try { badHandle.push(); } catch (e) { msg = e.message; }
  check('원래 writer 예외는 그대로 전파(동작 보존)', msg === 'orig-boom');
  opt.dispose();
}

/* ═══════════════════ ⑤ 셰이더 변형 중복 제거 ═══════════════════ */
const VS = 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FS_A = 'void main(){ gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0); }';
const FS_B = 'void main(){ gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0); }';
{
  const scene = new THREE.Scene();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const matA = new THREE.MeshStandardMaterial({ color: 0x444444 });          // floorMat 과 같은 변형
  const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const matB = new THREE.MeshStandardMaterial({ color: 0x555555, map: tex }); // map 유무가 달라 다른 변형
  const matC = new THREE.MeshBasicMaterial({ color: 0x777777 });
  const shA = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_A });
  const shB = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_A }); // shA 와 같은 변형
  const shC = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_B }); // 다른 변형
  const add = (mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); scene.add(m); return m; };
  add(floorMat); add(matA); add(matB); add(matC); add(shA); add(shB); add(shC);

  const { hooks, rec } = makeHooks({ getScene: () => scene, getFloorMaterial: () => floorMat });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hooks);
  const r1 = opt.onFloorBuilt('crypt');
  check('프리워밍 계획: 7잡 → 5그룹(중복 2 제거) · 대표 5개만 예약', r1.ok === true && r1.requested === 7 && r1.planned === 5 && r1.avoided === 2 && r1.enqueued === 5 && rec.enqueued.length === 5);
  check('같은 변형(floorMat·matA): 대표는 바닥 재질 1개만(우선순위 20)', rec.enqueued[0].material === floorMat && rec.enqueued[0].opts.priority === 20);
  check('같은 ShaderMaterial(shA·shB) 는 1회만 예약', rec.enqueued.filter((e) => e.material === shA || e.material === shB).length === 1);
  check('다른 변형(matB·matC·shC) 모두 각각 예약', [matB, matC, shC].every((m) => rec.enqueued.some((e) => e.material === m)));
  // 재방문 — 이미 계획한 변형은 다시 예약하지 않는다
  const r2 = opt.onFloorBuilt('crypt');
  check('재방문: 신규 예약 0 · skippedPlanned 7', r2.ok === true && r2.requested === 0 && r2.enqueued === 0 && r2.skippedPlanned === 7 && rec.enqueued.length === 5);
  // 재질 변형 변경(onBeforeCompile → 캐시키 변경) → 그 재질만 다시 계획
  matB.onBeforeCompile = function v93CustomPatch() { /* distinct cache key */ };
  const r3 = opt.onFloorBuilt('corridor');
  check('변형 변경된 matB 만 재계획(신규 1)', r3.requested === 1 && r3.enqueued === 1 && rec.enqueued.length === 6 && rec.enqueued[5].material === matB);
  // 컨텍스트 복구 → 에포크 증가 → 새 컨텍스트에서 전 변형 재계획
  opt.notifyContextLost(); opt.notifyContextRestored();
  const r4 = opt.onFloorBuilt('abyss');
  check('컨텍스트 복구(epoch 2): 전 변형 재계획 7잡', r4.requested === 7 && r4.enqueued === 5 && opt.debug().gpu.epoch === 2);
  check('프리워밍 누적 통계(avoided ≥ 4 · rejected 0 · errors 0)', opt.debug().prewarm.avoided >= 4 && opt.debug().prewarm.rejected === 0 && opt.debug().prewarm.errors === 0);
  opt.dispose();

  // enqueue 실패 → 계획 확정 안 함(다음 층에서 재시도)
  const f = makeHooks({ getScene: () => scene, getFloorMaterial: () => floorMat, enqueuePrewarm: () => ({ ok: false, reason: 'queue-full' }) });
  const optF = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), f.hooks);
  const rf = optF.onFloorBuilt('crypt');
  check('enqueue 실패: rejected 5 · enqueued 0', rf.ok === true && rf.enqueued === 0 && rf.rejected === 5);
  f.hooks.enqueuePrewarm = (id, material) => { f.rec.enqueued.push({ id, material }); return { ok: true }; };
  const rf2 = optF.onFloorBuilt('crypt');
  check('실패 후 재시도: 같은 5그룹 다시 예약', rf2.enqueued === 5 && f.rec.enqueued.length === 5);
  optF.dispose();

  // ?astra_prewarm=0 → 프리워밍 계획 안 함
  const offP = makeHooks({ getScene: () => scene, search: '?astra_opt=1&astra_prewarm=0' });
  const optP = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), offP.hooks);
  check('?astra_prewarm=0 → onFloorBuilt 무동작', optP.onFloorBuilt('crypt') === null && offP.rec.enqueued.length === 0);
  optP.dispose();

  // scene 없음 → 안전 폴백
  const noScene = makeHooks({ getScene: () => null });
  const optN = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), noScene.hooks);
  const rn = optN.onFloorBuilt('crypt');
  check('씬 없음 → ok:false reason no-scene(예외 없음)', rn.ok === false && rn.reason === 'no-scene' && optN.debug().prewarm.errors === 0);
  optN.dispose();
}

/* ═══════════════════ ⑥ 소스 계약(실제 호스트 훅 연결) ═══════════════════ */
{
  const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
  const br = readFileSync(path.join(MG, 'src/dungeon/darkchoco_v49_bridge.js'), 'utf8');
  const gp = readFileSync(path.join(MG, 'src/dungeon/darkchoco_gpu_particles_v48.js'), 'utf8');
  const ad = readFileSync(path.join(MG, 'src/dungeon/darkchoco_astra_mobile_opt_v93.mjs'), 'utf8');
  check('어댑터가 4종 모듈을 모두 import(죽은 import 아님)', ['astra_postfx_budget_plan_v1.mjs', 'astra_gpu_workload_prediction_v1.mjs', 'astra_instance_upload_plan_v1.mjs', 'astra_shader_variant_dedupe_v1.mjs']
    .every((f) => ad.indexOf("from './" + f + "'") >= 0) && ['createPostFXPlanCache(', 'createGpuWorkloadPrediction(', 'planInstanceUploads(', 'planShaderPrewarm('].every((f) => ad.indexOf(f) >= 0));
  check('dungeon3d: 어댑터 import + 생성', d3.indexOf("import { createAstraMobileOptV93 } from './dungeon/darkchoco_astra_mobile_opt_v93.mjs'") >= 0 && d3.indexOf('createAstraMobileOptV93(THREE, renderer, {') >= 0);
  check('dungeon3d: 실제 렌더 훅 연결(renderFrameWithOpt → beforeRender/beginGpuSample/endGpuSample(ok))', d3.indexOf('function renderFrameWithOpt()') >= 0 && d3.indexOf('V93.opt.beforeRender()') >= 0 && d3.indexOf('V93.opt.beginGpuSample()') >= 0 && d3.indexOf('V93.opt.endGpuSample(gq, renderOk)') >= 0 && (d3.match(/renderFrameWithOpt\(\);/g) || []).length === 2);
  check('dungeon3d: 프레임 갱신 훅(V93.opt.update(dt))', d3.indexOf('V93.opt.update(dt)') >= 0);
  check('dungeon3d: 인스턴스 풀 3종 실제 추적(afterimage·footprints·contactShadows)', d3.indexOf("V93.opt.trackInstancePool(V48.afterimage, { name: 'afterimage', write: 'push'") >= 0 && d3.indexOf("V93.opt.trackInstancePool(V48.footprints, { name: 'footprints', write: 'stamp'") >= 0 && d3.indexOf("V93.opt.trackInstancePool(V48.contact, { name: 'contactShadows', write: 'update'") >= 0);
  check('dungeon3d: 층 구축 훅(V93.opt.onFloorBuilt) + debug v93() + dispose', d3.indexOf('V93.opt.onFloorBuilt(theme)') >= 0 && d3.indexOf('v93() { try { return V93.opt ? V93.opt.debug()') >= 0 && d3.indexOf('V93.opt.dispose()') >= 0);
  check('dungeon3d: Post-FX 실제 토글(bloom.enabled · fxaaPass.uFxaa/uGrade · iosFxaa.setFxaa/setGrade)', d3.indexOf('bloom.enabled = astraPostFxSel.bloom !== \'off\'') >= 0 && d3.indexOf('fxaaPass.enabled = !!(astraPostFxSel.fxaa || astraPostFxSel.grade)') >= 0 && d3.indexOf('iosFxaa.setFxaa(!!astraPostFxSel.fxaa)') >= 0 && d3.indexOf('* astraOptBloomScale') >= 0);
  check('dungeon3d: cap 은 브리지 effectiveCap(capState) · prewarm 은 브리지 prewarmEnqueue 경유', d3.indexOf('V49.bridge.capState().effectiveCap') >= 0 && d3.indexOf('V49.bridge.prewarmEnqueue(id, material, opts)') >= 0);
  check('#671 수정: effectiveCap=0 보존(|| 100 제거)', br.indexOf('Number.isFinite(wire.cap.effectiveCap) ? wire.cap.effectiveCap : 100') >= 0 && br.indexOf('num(wire.cap.effectiveCap) || 100') < 0);
  check('브리지: capState · prewarmEnqueue 노출', br.indexOf('function capState()') >= 0 && br.indexOf('function prewarmEnqueue(id, material, opts)') >= 0 && br.indexOf('prewarmEnqueue, capState,') >= 0);
  check('#674 수정: 잔상·발자국 setMatrixAt 뒤 needsUpdate 2곳', (gp.match(/mesh\.instanceMatrix\.needsUpdate = true; \/\/ #674/g) || []).length === 2);
}

/* ═══════════════════ ⑦ DOT 독립 검수 #8018015535 반례 회귀 (7 FIX) ═══════════════════ */
{
  /* ── 1) OFF 최상단 gate — ?astra_opt=0 에서 getExtension 0회/available=false, 호스트 기존 경로 유지 ── */
  const glOff = makeFakeGpuGl({}); let extOff = 0; const _ge = glOff.getExtension; glOff.getExtension = (n) => { extOff += 1; return _ge(n); };
  const offH = makeHooks({ search: '?astra_opt=0' });
  const optOff = createAstraMobileOptV93(THREE, makeFakeRenderer(glOff), offH.hooks);
  for (let i = 0; i < 5; i += 1) optOff.update();
  check('⑦1 ?astra_opt=0: update 5회에도 getExtension 0 · available false · 계획 0 · 에러 0', extOff === 0 && optOff.debug().gpu.available === false && optOff.debug().gpu.reason === 'uninit' && optOff.debug().postfx.runs === 0 && offH.rec.applied.length === 0 && optOff.debug().errors.length === 0);
  optOff.notifyContextLost(); optOff.notifyContextRestored();
  check('⑦1 ?astra_opt=0: 컨텍스트 알림도 무동작(ext 0 · epoch 1)', extOff === 0 && optOff.debug().gpu.epoch === 1 && optOff.debug().context.losses === 0);
  optOff.dispose();
}
{
  /* ── 2) GPU 쿼리 소유권/오류/냉각/디스포즈/렌더예외 ── */
  const ext = { TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB };
  function makeStrictGl() {
    const g = {
      QUERY_RESULT_AVAILABLE: 0x8867, QUERY_RESULT: 0x8866, CURRENT_QUERY: 0x8865, NO_ERROR: 0, INVALID_OPERATION: 0x0502,
      writeGpuMs: 8, disjoint: false, inQuery: false, activeQ: null, created: 0, deleted: 0, endCalls: 0, beginCalls: 0,
      throwOnBegin: false, throwOnEnd: false, beginGlErrorAfterStart: 0, pendingGlErr: 0, __lost: false,
      getExtension(name) { return name === 'EXT_disjoint_timer_query_webgl2' ? ext : null; },
      createQuery() { g.created += 1; return { id: g.created, ended: false, ns: null }; },
      beginQuery(target, q) {
        g.beginCalls += 1;
        if (g.throwOnBegin) throw new Error('begin boom');
        if (g.inQuery) { g.pendingGlErr = g.INVALID_OPERATION; return; }
        g.inQuery = true; g.activeQ = q;
        if (g.beginGlErrorAfterStart) g.pendingGlErr = g.beginGlErrorAfterStart;
      },
      endQuery() {
        g.endCalls += 1;
        if (g.throwOnEnd) throw new Error('end boom');
        if (!g.inQuery) { g.pendingGlErr = g.INVALID_OPERATION; return; }
        g.inQuery = false; const q = g.activeQ; if (q) { q.ended = true; q.ns = Math.round(g.writeGpuMs * 1e6); } g.activeQ = null;
      },
      getError() { const e = g.pendingGlErr; g.pendingGlErr = 0; return e; },
      getQuery(target, p) { if (p === g.CURRENT_QUERY) return g.activeQ; return null; },
      getQueryParameter(q, p) { if (p === g.QUERY_RESULT_AVAILABLE) return !!(q && q.ended === true && q.id !== undefined); if (p === g.QUERY_RESULT) return q ? q.ns : null; return null; },
      getParameter(p) { return p === ext.GPU_DISJOINT_EXT ? g.disjoint : null; },
      deleteQuery() { g.deleted += 1; },
      isContextLost() { return g.__lost; },
    };
    return g;
  }
  // beginQuery throw 5회 → 생성한 쿼리 정확히 1회 delete + 냉각으로 재시도 억제(누수 0 · 로그 한정)
  const g1 = makeStrictGl(); g1.throwOnBegin = true;
  const h1 = makeHooks().hooks; const o1 = createAstraMobileOptV93(THREE, makeFakeRenderer(g1), h1);
  for (let i = 0; i < 5; i += 1) { o1.beginGpuSample(); o1.update(); }
  check('⑦2 beginQuery throw 5회 → created===deleted(누수 0) · active None · available false · reason begin-error', g1.created === g1.deleted && g1.created <= 1 && g1.inQuery === false && o1.debug().gpu.available === false && o1.debug().gpu.reason === 'begin-error');
  check('⑦2 실패 로그 한정(debug errors ≤ 8) · 냉각 cooldownUntilFrame 기록', o1.debug().errors.length <= 8 && o1.debug().gpu.cooldownUntilFrame > 0 && o1.debug().gpu.failCount >= 1);
  o1.dispose();
  // endQuery throw → 생성 1/삭제 1, endQuery 정확히 1회, 대기열에 안 남김
  const g2 = makeStrictGl(); g2.throwOnEnd = true;
  const o2 = createAstraMobileOptV93(THREE, makeFakeRenderer(g2), makeHooks().hooks);
  const tk2 = o2.beginGpuSample(); const endRes2 = o2.endGpuSample(tk2);
  check('⑦2 endQuery throw → end 1회 · created===deleted 1 · pending 0 · reason end-error', tk2 !== null && endRes2 === false && g2.endCalls === 1 && g2.created === 1 && g2.deleted === 1 && o2.debug().gpu.pending === 0 && o2.debug().gpu.reason === 'end-error');
  o2.dispose();
  // active 중 dispose → endQuery 로 닫고 delete 정확히 1회(inQuery false)
  const g3 = makeStrictGl();
  const o3 = createAstraMobileOptV93(THREE, makeFakeRenderer(g3), makeHooks().hooks);
  const tk3 = o3.beginGpuSample(); const dr3 = o3.dispose();
  check('⑦2 active 중 dispose → inQuery false · end/deleted 각 1 · active 해제', tk3 !== null && g3.inQuery === false && g3.endCalls === 1 && g3.created === 1 && g3.deleted === 1 && dr3.disposed === true && o3.debug().gpu.pending === 0);
  // throw 하지 않는 GL 오류(begin 후 INVALID_OPERATION) 감지 → end 1/delete 1 후 실패 처리
  const g4 = makeStrictGl(); g4.beginGlErrorAfterStart = 0x0502;
  const o4 = createAstraMobileOptV93(THREE, makeFakeRenderer(g4), makeHooks().hooks);
  const tk4 = o4.beginGpuSample();
  check('⑦2 비-throw GL 오류(INVALID_OPERATION) 감지 → null · end 1/delete 1 · inQuery false · begin-error', tk4 === null && g4.inQuery === false && g4.endCalls === 1 && g4.created === 1 && g4.deleted === 1 && o4.debug().gpu.reason === 'begin-error');
  o4.dispose();
  // 외부(CURRENT_QUERY) 활성 쿼리 감지 → create 없이 건너뜀
  const g5 = makeStrictGl(); g5.inQuery = true; g5.activeQ = { external: true };
  const o5 = createAstraMobileOptV93(THREE, makeFakeRenderer(g5), makeHooks().hooks);
  const tk5 = o5.beginGpuSample();
  check('⑦2 외부 CURRENT_QUERY 활성 시 create 0 · null · reason query-already-active', tk5 === null && g5.created === 0 && o5.debug().gpu.reason === 'query-already-active');
  o5.dispose();
  // devqa 소유권 매 begin 재검사
  const g6 = makeStrictGl(); const o6 = createAstraMobileOptV93(THREE, makeFakeRenderer(g6), makeHooks().hooks);
  const tk6a = o6.beginGpuSample(); o6.endGpuSample(tk6a); o6.update();
  const cr6 = g6.created; globalThis.__DARKSALT_DEVQA__ = { beginRender() { return {}; }, endRender() {} };
  const tk6b = o6.beginGpuSample();
  delete globalThis.__DARKSALT_DEVQA__;
  check('⑦2 devqa 소유권을 begin 마다 재검사(가동 중 인수 → create 0 · null · devqa-owned)', tk6a !== null && tk6b === null && g6.created === cr6 && o6.debug().gpu.reason === 'devqa-owned');
  o6.dispose();
  // renderFrame 예외(ok=false) → 유효 표본으로 기록하지 않음
  const g7 = makeStrictGl(); const o7 = createAstraMobileOptV93(THREE, makeFakeRenderer(g7), makeHooks().hooks);
  const tk7 = o7.beginGpuSample(); o7.endGpuSample(tk7, false); o7.update();
  const d7 = o7.debug();
  check('⑦2 렌더 예외(ok=false) 표본 → samples 0 · invalid 1 · snapshot.samples 0', d7.gpu.samples === 0 && d7.gpu.invalid === 1 && d7.gpu.snapshot.samples === 0 && d7.gpu.pending === 0 && g7.created === g7.deleted);
  o7.dispose();
}
{
  /* ── 3) 부분 업로드 ACK 손실/합집합 · 모르는 writer 전체 업로드 · 실제/계획 절감 분리 · 공개 API 래퍼 ── */
  function makeAttrNoAck(capacity) {
    const attr = { count: capacity * 16, version: 0, updateRanges: [], uploads: [],
      addUpdateRange(s, c) { attr.updateRanges.push({ start: s, count: c }); }, clearUpdateRanges() { attr.updateRanges.length = 0; } };
    Object.defineProperty(attr, 'needsUpdate', { get() { return false; }, set(v) { if (v === true) { attr.version += 1; attr.uploads.push(attr.updateRanges.map((r) => ({ start: r.start, count: r.count }))); } } });
    return attr;
  }
  const attr = makeAttrNoAck(16);
  const mesh = { count: 16, instanceMatrix: attr };
  const handle = { mesh, capacity: 16, nextSlot: 0, push() { const s = handle.nextSlot; handle.nextSlot = (s + 1) % 16; return s; } };
  const oU = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  oU.trackInstancePool(handle, { name: 'afterimage', write: 'push', mode: 'slot', capacity: 16 });
  handle.push(); // slot 0
  oU.beforeRender();
  const firstRanges = JSON.stringify(attr.updateRanges);
  // 렌더가 해당 mesh 를 생략(범위가 비워지지 않음) → 다음 flush 는 미업로드 범위를 합집합으로 유지해야 한다
  handle.nextSlot = 9; handle.push(); // slot 9
  oU.beforeRender();
  const dU = oU.debug().upload;
  check('⑦3 ACK 손실: slot0 flush 후 렌더 생략 → slot9 flush 시 [0,16] 유지 + [144,16] 합집합', firstRanges === JSON.stringify([{ start: 0, count: 16 }]) && JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 16 }, { start: 144, count: 16 }]));
  check('⑦3 ACK 전 실제 업로드 통계 0 · 예정 범위(issued 2슬롯 vs 계획 1슬롯) 분리 기록', dU.last.plannedUploadedSlots === 1 && dU.last.issuedSlots === 2 && dU.last.issuedComponents === 32 && dU.last.uploadedSlots === 0 && dU.last.acked === false && dU.last.pendingAck === true && dU.last.ranges === 2 && dU.last.plannedSavedSlots === 15 && dU.uploadedSlots === 0 && dU.plannedSavedSlots > dU.savedSlots);
  // ACK(렌더러가 범위를 비움) 후에는 대기 범위가 해제되어 새 범위만 올라간다
  attr.updateRanges.length = 0;
  handle.nextSlot = 1; handle.push();
  oU.beforeRender();
  check('⑦3 ACK 후: 이전 대기 범위 해제 → 새 슬롯 [16,16] 만', JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 16, count: 16 }]) && oU.debug().upload.last.ranges === 1);
  check('⑦3 ACK 후 실제 업로드 확정: 2슬롯·32컴포넌트·절약 14슬롯', oU.debug().upload.uploadedSlots === 2 && oU.debug().upload.uploadedComponents === 32 && oU.debug().upload.savedSlots === 14 && oU.debug().upload.lastAck.uploadedSlots === 2 && oU.debug().upload.lastAck.actualSavedSlots === 14);
  // 모르는 writer(범위 불일치) → 명시적 전체 범위로 전체 업로드 폴백
  const fbBefore = oU.debug().upload.fullFallbacks;
  attr.clearUpdateRanges(); attr.addUpdateRange(0, 16); // 외부 writer 가 범위를 덮어씀
  handle.nextSlot = 2; handle.push();
  oU.beforeRender();
  check('⑦3 모르는 writer/범위 → 명시적 전체 범위 [0,256] 로 폴백 · unknownFull ≥ 1', oU.debug().upload.fullFallbacks === fbBefore + 1 && oU.debug().upload.last.mode === 'full-fallback' && oU.debug().upload.last.full === true && JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 256 }]) && oU.debug().upload.pools[0].unknownFull >= 1);
  // 모르는 version(writer 가 버전만 바꿈) → 전체 업로드 폴백
  handle.nextSlot = 3; handle.push(); oU.beforeRender(); // 정상 범위 [48,16]
  attr.version += 7; // 외부 writer
  handle.nextSlot = 4; handle.push(); oU.beforeRender();
  check('⑦3 모르는 version → 전체 업로드 폴백(명시적 전체 범위 [0,256])', oU.debug().upload.last.mode === 'full-fallback' && oU.debug().upload.pools[0].unknownFull >= 2 && JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 256 }]));
  oU.dispose();
  // 공개 API(footstep) 처럼 stamp 를 우회 경유하는 래퍼도 추적돼야 한다
  const attr2 = makeAttrNoAck(8);
  const mesh2 = { count: 8, instanceMatrix: attr2 };
  const handle2 = { mesh: mesh2, capacity: 8, nextSlot: 0,
    stamp() { const s = handle2.nextSlot; handle2.nextSlot = (s + 1) % 8; return s; } };
  handle2.footstep = (t, x, y, z, o) => handle2.stamp(t, x, y, z, o); // 공개 API 가 공개 stamp 를 경유(실제 풀 수정 반영)
  const oF2 = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  oF2.trackInstancePool(handle2, { name: 'footprints', write: 'stamp', mode: 'slot', capacity: 8 });
  handle2.footstep('puddle', 1, 0, 1);
  oF2.beforeRender();
  check('⑦3 공개 API(footstep→stamp) 호출도 래퍼 추적(범위 [0,16] · dirty 1)', JSON.stringify(attr2.updateRanges) === JSON.stringify([{ start: 0, count: 16 }]) && oF2.debug().upload.last.dirtySlots === 1 && oF2.debug().upload.pools[0].marks === 1);
  oF2.dispose();
}
{
  /* ── 4) 셰이더 변형: 같은 길이 소스 변경 · defines/렌더 변형 · 불확실 shareable:false · 예약≠컴파일완료 ── */
  check('⑦4 전제: FS_A 와 FS_B 는 길이가 같다', FS_A.length === FS_B.length);
  const floorM = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const sceneS = new THREE.Scene();
  const shOne = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_A });
  sceneS.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shOne));
  const hS = makeHooks({ getScene: () => sceneS, getFloorMaterial: () => null });
  const oS = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hS.hooks);
  const s1 = oS.onFloorBuilt('crypt');
  shOne.fragmentShader = FS_B; // 같은 길이 55자 소스로 변경
  const s2 = oS.onFloorBuilt('crypt');
  check('⑦4 같은 길이 ShaderMaterial 소스 FS_A→FS_B 변경 → 재계획(requested/enqueued 1)', s1.requested === 1 && s1.enqueued === 1 && s2.requested === 1 && s2.enqueued === 1 && hS.rec.enqueued.length === 2);
  shOne.defines = { V93_TEST: 1 };
  const s3 = oS.onFloorBuilt('crypt');
  check('⑦4 defines 변경 → 재계획(1)', s3.requested === 1 && s3.enqueued === 1 && hS.rec.enqueued.length === 3);
  oS.dispose();
  // map/normalMap 등 렌더 변형 차이 · 라이트 구성 변화
  const sceneM = new THREE.Scene();
  const stdM = new THREE.MeshStandardMaterial({ color: 0x444444 });
  sceneM.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdM));
  const hM = makeHooks({ getScene: () => sceneM, getFloorMaterial: () => null });
  const oM = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hM.hooks);
  const m1 = oM.onFloorBuilt('crypt');
  stdM.normalMap = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  const m2 = oM.onFloorBuilt('crypt');
  const dl = new THREE.DirectionalLight(0xffffff, 1); sceneM.add(dl);
  const m3 = oM.onFloorBuilt('crypt');
  check('⑦4 normalMap 추가 → 재계획 · 라이트 구성 변화 → 재계획', m1.enqueued === 1 && m2.requested >= 1 && m2.enqueued >= 1 && m3.requested >= 1 && m3.enqueued >= 1);
  oM.dispose();
  // 같은 재질이 일반 Mesh + InstancedMesh 에 섞여 쓰이면 불확실 → shareable:false(unshared)
  const sceneA = new THREE.Scene();
  const ambM = new THREE.MeshStandardMaterial({ color: 0x555555 });
  sceneA.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ambM));
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ambM, 4);
  sceneA.add(im);
  const hA = makeHooks({ getScene: () => sceneA, getFloorMaterial: () => null });
  const oA = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hA.hooks);
  const a1 = oA.onFloorBuilt('crypt');
  check('⑦4 혼합 사용(일반+인스턴싱) 재질 → 불확실 shareable:false(unshared ≥ 1)', a1.ok === true && a1.unshared >= 1);
  oA.dispose();
  // 예약 성공 ≠ 컴파일 완료 — pending/inflight 은 confirmed 로 세지 않고 중복 예약도 안 함, failed → 재시도, done → 확정
  const sceneP = new THREE.Scene();
  const pMat = new THREE.MeshStandardMaterial({ color: 0x666666 });
  sceneP.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), pMat));
  let vStatus = 'pending';
  const hP = makeHooks({ getScene: () => sceneP, getFloorMaterial: () => null, enqueuePrewarm: (id, material, opts) => { hP.rec.enqueued.push({ id, material, opts }); return { ok: true, verify: () => vStatus }; } });
  const oP = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hP.hooks);
  const p1 = oP.onFloorBuilt('crypt');
  const p2 = oP.onFloorBuilt('crypt');
  check('⑦4 예약 성공(pending) → confirmed 0 · inflight 1 · 재방문 중복 예약 0(skippedInflight 1)', p1.enqueued === 1 && p1.confirmed === 0 && p1.inflight === 1 && p2.enqueued === 0 && p2.skippedInflight === 1 && hP.rec.enqueued.length === 1);
  vStatus = 'failed';
  const p3 = oP.onFloorBuilt('crypt');
  check('⑦4 컴파일 실패 감지 → 다음 층에서 재시도(retried ≥ 1 · enqueued 1)', p3.requested === 1 && p3.enqueued === 1 && p3.retried >= 1 && hP.rec.enqueued.length === 2);
  vStatus = 'done';
  const p4 = oP.onFloorBuilt('crypt');
  const p5 = oP.onFloorBuilt('crypt');
  check('⑦4 컴파일 완료(done) 확인 후 확정 → 재방문 skippedPlanned(신규 예약 0)', p4.enqueued === 1 && p4.confirmed >= 1 && p4.inflight === 0 && p5.enqueued === 0 && p5.skippedPlanned >= 1 && hP.rec.enqueued.length === 3);
  oP.notifyContextLost(); oP.notifyContextRestored();
  const p6 = oP.onFloorBuilt('crypt');
  check('⑦4 컨텍스트 복구(epoch 2) → 전 변형 재예약(1)', p6.requested === 1 && p6.enqueued === 1 && oP.debug().gpu.epoch === 2);
  oP.dispose();
}
{
  /* ── 5) 컨텍스트 손실/복구 — 이벤트 직접 통지 시 stale 상태 초기화·epoch 증가·재적용 ── */
  const glC = makeFakeGpuGl({ gpuMs: 8 });
  let p95c = 40;
  const hC = makeHooks({ getHostFrameStats: () => ({ frameMs: p95c, p95Ms: p95c }), search: '?astra_opt=1' });
  const oC = createAstraMobileOptV93(THREE, makeFakeRenderer(glC), hC.hooks);
  const tkA = oC.beginGpuSample(); oC.endGpuSample(tkA); oC.update();
  for (let i = 0; i < 45; i += 1) oC.update(); // 보조 압력 상승
  const tkB = oC.beginGpuSample(); // active 토큰 + pending 상태
  const beforeC = oC.debug();
  // 호스트는 lost 동안 RAF 를 멈춘다 → update 없이 이벤트로만 notify (반례 재현)
  oC.notifyContextLost();
  const lostC = oC.debug();
  check('⑦5 이벤트 notifyContextLost(update 없이) → lost true · 대기/토큰/압력/계획 초기화', beforeC.gpu.pressure >= 1 && tkB !== null && lostC.context.lost === true && lostC.context.losses === 1 && lostC.gpu.pending === 0 && lostC.gpu.available === false && lostC.gpu.reason === 'context-lost' && lostC.gpu.pressure === 0 && lostC.gpu.pressureBasis === 'none' && lostC.postfx.lastPlan === null && lostC.postfx.appliedSignature === null && glC.created === glC.deleted);
  oC.notifyContextRestored();
  const restC = oC.debug();
  oC.update();
  const afterC = oC.debug();
  check('⑦5 이벤트 notifyContextRestored → epoch 1→2 · restores 1 · 샘플러 재오픈 · 계획 재적용', restC.gpu.epoch === 2 && restC.context.restores === 1 && restC.gpu.available === true && afterC.postfx.applied >= 2 && afterC.postfx.appliedSignature !== null);
  oC.dispose();
}
{
  /* ── 6) cap 즉시 반영 · 적용 실패를 성공으로 기록하지 않음 ── */
  let capNow = 100;
  const hCap = makeHooks({ getCap: () => capNow, search: '?astra_opt=1' });
  const oCap = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), hCap.hooks);
  oCap.update();
  const c1 = oCap.debug();
  capNow = 45; // 100 → 45 (bloom low 만 가능)
  oCap.update(); // 30프레임 주기 아님 — 즉시 반영돼야 한다
  const c2 = oCap.debug();
  check('⑦6 cap 변화 100→45 즉시 반영(단일 틱) → bloom low + fxaa off + grade off', c1.postfx.applied === 1 && c2.postfx.applied === 2 && sigOf(hCap.rec.applied).endsWith('bloom:low,fxaa:off,grade:off') && c2.postfx.lastInput.cap === 45);
  hCap.rec.applyResult = { applied: false, reason: 'verify-failed' };
  capNow = 100;
  oCap.update();
  const c3 = oCap.debug();
  check('⑦6 호스트 적용 실패(verify-failed) → applied 증가 0 · reason 기록 · 서명 유지(성공으로 기록 안 함)', c2.postfx.applied === 2 && c3.postfx.applied === 2 && c3.postfx.reason === 'verify-failed' && c3.postfx.appliedSignature === c2.postfx.appliedSignature && hCap.rec.applied.length === 3);
  oCap.dispose();
}
{
  /* ── 7) 정책·비용 표기(호스트 추정 · 실측 아님) ── */
  const oPol = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), makeHooks().hooks);
  oPol.update();
  const dPol = oPol.debug();
  oPol.dispose();
  check('⑦7 디버그 정책 표기: policy opt-in · mode opt-in-active · 비용 host-estimate-unmeasured', dPol.policy === 'opt-in' && dPol.mode === 'opt-in-active' && dPol.postfx.costBasis === 'host-estimate-unmeasured' && dPol.postfx.lastInput.costBasis === 'host-estimate-unmeasured');
}
{
  /* ── 호스트/브리지 소스 계약 (⑦반례 대응 연결 확인) ── */
  const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
  const br = readFileSync(path.join(MG, 'src/dungeon/darkchoco_v49_bridge.js'), 'utf8');
  const gp = readFileSync(path.join(MG, 'src/dungeon/darkchoco_gpu_particles_v48.js'), 'utf8');
  check('⑦1 호스트 OFF gate: astraOptEnabled() 로 renderFrameWithOpt·buildComposer·테마 경로 분기(기존 그레이드 경로 유지)', d3.indexOf('function astraOptEnabled()') >= 0 && d3.indexOf('if (!astraOptEnabled()) { renderFrame(); return; }') >= 0
    && d3.indexOf('if (astraOptEnabled()) applyAstraPostFxState();') >= 0 && d3.indexOf('if (fxaaPass) fxaaPass.uniforms.uGrade.value = postGrade; if (iosFxaa) iosFxaa.setGrade(postGrade);') >= 0);
  check('⑦2 렌더 예외 프레임 무효 표본 전달(renderOk) · 브리지 verify 로 컴파일 결과 확인 · 공개 API stamp 경유', d3.indexOf('V93.opt.endGpuSample(gq, renderOk)') >= 0 && d3.indexOf('renderOk = true;') >= 0
    && br.indexOf('function prewarmV93Verify(qid)') >= 0 && br.indexOf('verify: () => prewarmV93Verify(qid)') < 0 && br.indexOf('const verify = () => prewarmV93Verify(qid);') >= 0
    && gp.indexOf('function callPublicStamp(type, x, y, z, o2)') >= 0 && gp.indexOf('return callPublicStamp(type, x, y, z, stepOpts);') >= 0 && gp.indexOf("callPublicStamp('puddle', x, y, z, o2)") >= 0 && gp.indexOf("callPublicStamp('mud', x, y, z, o2)") >= 0 && gp.indexOf("callPublicStamp('scratch', x, y, z, o2)") >= 0);
  check('⑦5 호스트 실제 컨텍스트 이벤트 → notifyContextLost/Restored 직접 연결', d3.indexOf("canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; try { if (V93.opt) V93.opt.notifyContextLost(); }") >= 0 && d3.indexOf('V93.opt.notifyContextRestored();') >= 0);
  check('⑦6 호스트 applyPostFx 검증(verify-failed) · buildComposer 재생성 시 low bloom 배율 포함 applyBloomStrength · qualityBloomMult 선언 위치', d3.indexOf('reason: \'verify-failed\'') >= 0 && d3.indexOf('if (bloom.enabled !== (astraPostFxSel.bloom !== \'off\')) ok = false;') >= 0
    && d3.indexOf('applyBloomStrength();') >= 0 && d3.indexOf('let qualityBloomMult = 1;') >= 0 && d3.indexOf('if (astraOptEnabled()) applyAstraPostFxState();') >= 0);
}

/* ═══════════════════ ⑧ DOT 독립 재검수 #8018800353 ACK 반례 3건 회귀 (r169 · r147) ═══════════════════ */
{
  // 실제 r169 BufferAttribute 동작: needsUpdate → version++ 만(범위는 렌더 시 업로드·clear)
  function makeAttr169Render(capacity) {
    const attr = {
      count: capacity * 16, version: 0, updateRanges: [], gpuUploads: [], gpuVersion: 0,
      addUpdateRange(s, c) { attr.updateRanges.push({ start: s, count: c }); },
      clearUpdateRanges() { attr.updateRanges.length = 0; },
    };
    Object.defineProperty(attr, 'needsUpdate', { get() { return false; }, set(v) { if (v === true) attr.version += 1; } });
    // WebGLAttributes.update 모사: version 이 다르면 updateRanges 대로 업로드 후 clear · version 동기화(빈 범위면 전체 업로드)
    attr.render = function () {
      if (attr.gpuVersion === attr.version) return false;
      if (attr.updateRanges.length === 0) attr.gpuUploads.push([{ start: 0, count: attr.count, full: true }]);
      else { attr.gpuUploads.push(attr.updateRanges.map((r) => ({ start: r.start, count: r.count }))); attr.clearUpdateRanges(); }
      attr.gpuVersion = attr.version;
      return true;
    };
    return attr;
  }
  // 실제 r147 BufferAttribute 동작: needsUpdate → version++ · 렌더 시 count===-1 전체 / 아니면 [offset,count] 업로드 후 count=-1
  function makeAttr147Render(capacity) {
    const attr = { count: capacity * 16, version: 0, updateRange: { offset: 0, count: -1 }, gpuUploads: [], gpuVersion: 0 };
    Object.defineProperty(attr, 'needsUpdate', { get() { return false; }, set(v) { if (v === true) attr.version += 1; } });
    attr.render = function () {
      if (attr.gpuVersion === attr.version) return false;
      const ur = attr.updateRange;
      if (ur.count === -1) attr.gpuUploads.push({ offset: 0, count: attr.count, full: true });
      else { attr.gpuUploads.push({ offset: ur.offset, count: ur.count }); ur.count = -1; }
      attr.gpuVersion = attr.version;
      return true;
    };
    return attr;
  }
  const optHooks = () => makeHooks().hooks;

  /* 반례 1) r169: slot0 ACK 후 외부 writer slot7 → tracked slot9 flush 에서 버전 흡수 금지 · 전체 업로드 폴백 */
  {
    const attr = makeAttr169Render(16);
    const mesh = { count: 16, instanceMatrix: attr };
    const handle = { mesh, capacity: 16, nextSlot: 0, push() { const s = handle.nextSlot; handle.nextSlot = (s + 1) % 16; return s; } };
    const o1 = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), optHooks());
    o1.trackInstancePool(handle, { name: 'afterimage', write: 'push', mode: 'slot', capacity: 16 });
    handle.push(); // slot 0
    o1.beforeRender();
    check('⑧1 r169 slot0 예약 [0,16] · ACK 전 실제 업로드 0', JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 16 }]) && o1.debug().upload.uploadedSlots === 0);
    attr.render(); // slot0 ACK
    o1.beforeRender(); // ACK 관측 → 커밋
    check('⑧1 slot0 렌더 ACK → uploadedSlots 1 · pendingRanges 해제', o1.debug().upload.uploadedSlots === 1 && attr.updateRanges.length === 0 && o1.debug().upload.pools[0].pendingRanges === 0);
    // 외부 writer slot7 (setMatrixAt + needsUpdate · addUpdateRange 없음) → version 만 증가
    attr.version += 1;
    handle.nextSlot = 9; handle.push(); // tracked slot9
    o1.beforeRender();
    const d1 = o1.debug().upload;
    check('⑧1 외부 writer slot7 + tracked slot9 → 전체 범위 [0,256] 전체 업로드 폴백(버전 흡수 금지)', d1.last.mode === 'full-fallback' && d1.last.full === true && JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 256 }]) && d1.pools[0].unknownFull >= 1 && d1.last.issuedSlots === 16);
    attr.render();
    o1.beforeRender();
    const lastUp1 = attr.gpuUploads[attr.gpuUploads.length - 1];
    check('⑧1 렌더 업로드가 전체 버퍼(포함 slot7) · ACK 후 uploadedSlots 17(1+cap16)', lastUp1.length === 1 && lastUp1[0].start === 0 && lastUp1[0].count === 256 && o1.debug().upload.uploadedSlots === 17);
    o1.dispose();
  }

  /* 반례 2) r169: 외부 range mismatch full 폴백 후 렌더 생략 → 다음 slot9 flush 가 full 예약을 [144,16] 으로 좁히지 않는다 */
  {
    const attr = makeAttr169Render(16);
    const mesh = { count: 16, instanceMatrix: attr };
    const handle = { mesh, capacity: 16, nextSlot: 0, push() { const s = handle.nextSlot; handle.nextSlot = (s + 1) % 16; return s; } };
    const o2 = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), optHooks());
    o2.trackInstancePool(handle, { name: 'afterimage', write: 'push', mode: 'slot', capacity: 16 });
    handle.push(); // slot0
    o2.beforeRender();
    // 외부 range mismatch → 다음 flush 에서 full-fallback
    attr.clearUpdateRanges(); attr.addUpdateRange(112, 16); // 외부 writer 가 범위를 덮어씀(pending [0,16] 과 불일치)
    handle.nextSlot = 3; handle.push();
    o2.beforeRender();
    check('⑧2 외부 range mismatch → 명시적 전체 범위 [0,256] full-fallback 예약', o2.debug().upload.last.mode === 'full-fallback' && JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 256 }]));
    // 렌더 생략(attr.render() 호출 안 함) → 다음 slot9 flush
    handle.nextSlot = 9; handle.push();
    o2.beforeRender();
    check('⑧2 렌더 생략 후 slot9 flush → full 예약 [0,256] 유지(빈 범위·[144,16] 으로 좁히지 않음)', JSON.stringify(attr.updateRanges) === JSON.stringify([{ start: 0, count: 256 }]) && o2.debug().upload.last.ranges === 1 && o2.debug().upload.last.issuedSlots === 16 && o2.debug().upload.uploadedSlots === 0);
    attr.render();
    o2.beforeRender();
    const up2 = attr.gpuUploads[attr.gpuUploads.length - 1];
    check('⑧2 렌더 업로드 전체 버퍼 · ACK 후 uploadedSlots 16', up2.length === 1 && up2[0].start === 0 && up2[0].count === 256 && o2.debug().upload.uploadedSlots === 16);
    o2.dispose();
  }

  /* 반례 3) r147 legacy: 렌더 생략 후 slot0→slot9 합집합은 min start~max end 단일 span · 실제 통계는 ACK 이후만 */
  {
    const attr = makeAttr147Render(16);
    const mesh = { count: 16, instanceMatrix: attr };
    const handle = { mesh, capacity: 16, nextSlot: 0, push() { const s = handle.nextSlot; handle.nextSlot = (s + 1) % 16; return s; } };
    const o3 = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), optHooks());
    const info = o3.trackInstancePool(handle, { name: 'legacy', write: 'push', mode: 'slot', capacity: 16 });
    handle.push(); // slot0
    o3.beforeRender();
    check('⑧3 r147 legacy slot0 예약 [0,16] · ACK 전 uploadedSlots 0', info.legacy === true && attr.updateRange.offset === 0 && attr.updateRange.count === 16 && o3.debug().upload.uploadedSlots === 0);
    // 렌더 생략 후 slot9
    handle.nextSlot = 9; handle.push();
    o3.beforeRender();
    const d3 = o3.debug().upload;
    check('⑧3 legacy 합집합 → 단일 span [0,160](min start~max end) · ranges 1 · issued 10슬롯', attr.updateRange.offset === 0 && attr.updateRange.count === 160 && d3.last.mode === 'single-range' && d3.last.ranges === 1 && d3.last.issuedSlots === 10 && d3.last.issuedComponents === 160 && d3.uploadedSlots === 0 && d3.last.uploadedSlots === 0);
    attr.render(); // r147: [0,160] 업로드 후 count=-1
    o3.beforeRender(); // ACK 관측 → 커밋
    const up3 = attr.gpuUploads[attr.gpuUploads.length - 1];
    check('⑧3 legacy 렌더 업로드 [0,160] · ACK 후 uploadedSlots 10 · components 160 · savedSlots 6', up3.offset === 0 && up3.count === 160 && o3.debug().upload.uploadedSlots === 10 && o3.debug().upload.uploadedComponents === 160 && o3.debug().upload.savedSlots === 6 && o3.debug().upload.lastAck.uploadedSlots === 10);
    o3.dispose();
  }
}

{
  let scans=0, submitted=0, polls=0, complete=false, nested;
  const scene=new THREE.Scene();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  scene.add(mesh);
  const {hooks}=makeHooks({
    getScene(){scans++;return scene;},getFloorMaterial:()=>null,prewarmNow:()=>0,
    enqueuePrewarm(){
      submitted++;
      if(submitted===1)nested=opt.onFloorBuilt('nested');
      return {ok:true,verify(){polls++;return complete?'done':'pending';}};
    }
  });
  const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
  for(let i=0;i<100;i++){
    mesh.material=new THREE.MeshBasicMaterial();
    opt.onFloorBuilt('stress');
  }
  console.log('prewarm stress', {scans,submitted,polls});
  check('nested floor blocked',nested?.reason==='prewarm-busy');
  check('pending bounded across floors',submitted===24&&opt.debug().prewarm.inflight===24);
  check('saturation skips scans',scans===24&&polls<=2400);
  const blocked=opt.onFloorBuilt('full');
  check('capacity visible',blocked.reason==='inflight-limit'&&blocked.enqueued===0&&blocked.truncated);
  complete=true;
  const resumed=opt.onFloorBuilt('resume');
  check('settlement frees capacity',resumed.enqueued===1&&resumed.confirmed===25&&resumed.inflight===0);
  opt.dispose();
}
{
  const scene=new THREE.Scene();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  scene.add(mesh);
  const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,
    prewarmNow:()=>0,enqueuePrewarm:()=>({ok:true})});
  const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
  for(let i=0;i<23;i++){
    mesh.material=new THREE.MeshBasicMaterial();
    opt.onFloorBuilt('pending');
  }
  mesh.material=new THREE.MeshBasicMaterial();
  scene.add(new THREE.Mesh(mesh.geometry,new THREE.MeshStandardMaterial()));
  const partial=opt.onFloorBuilt('partial');
  check('one free slot admits one group',partial.enqueued===1&&partial.inflight===24&&partial.truncatedStage==='inflight-limit');
  opt.dispose();
  check('dispose releases unknown jobs',opt.debug().prewarm.inflight===0);
}
for(const [where,action] of [
  ['enqueue','dispose'],['enqueue','lost'],['enqueue','restore'],
  ['verify','dispose'],['verify','restore'],['entry','lost'],
  ['verify','lost'],['scene','restore'],['getter','restore'],['clock','restore'],
  ['poll','restore'],['poll','dispose']
]){
  const scene=new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));
  let fired=false,submitted=0,polls=0,armed=where!=='poll';
  function interrupt(point){
    if(!armed||fired||where!==point)return;
    fired=true;
    if(action==='dispose')opt.dispose();
    else{
      opt.notifyContextLost();
      if(action==='restore')opt.notifyContextRestored();
    }
  }
  const {hooks}=makeHooks({
    getScene(){interrupt('scene');return scene;},getFloorMaterial:()=>null,
    prewarmNow(){interrupt('clock');return 0;},
    enqueuePrewarm(){
      submitted++;interrupt('enqueue');
      return {ok:true,get verify(){
        interrupt('getter');
        return ()=>{polls++;interrupt('verify');interrupt('poll');return armed?'done':'pending';};
      }};
    }
  });
  const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
  if(!armed){opt.onFloorBuilt('seed');armed=true;}
  interrupt('entry');
  const result=opt.onFloorBuilt('interrupted'),state=opt.debug().prewarm;
  const tag=where+'/'+action;
  check(tag+' discarded',fired&&result?.ok===false&&result.enqueued===0&&state.inflight===0&&state.confirmed===0);
  check(tag+' no stale dispatch',submitted===(['entry','scene','clock'].includes(where)?0:1)&&
    polls===(where==='poll'?2:where==='verify'?1:0));
  if(action==='dispose')check(tag+' terminal',opt.onFloorBuilt('after')===null);
  else{
    if(action==='lost'){
      check(tag+' blocked while lost',opt.onFloorBuilt('lost')?.ok===false);
      opt.notifyContextRestored();
    }
    const next=opt.onFloorBuilt('new');
    check(tag+' fresh epoch',next.ok&&next.enqueued===1&&next.confirmed===1&&next.inflight===0);
    opt.dispose();
  }
}
{
  const scene=new THREE.Scene(), geometry=new THREE.BoxGeometry();
  for(const mat of [new THREE.MeshBasicMaterial(),new THREE.MeshStandardMaterial(),new THREE.MeshPhongMaterial()]){
    scene.add(new THREE.Mesh(geometry,mat));
  }
  let calls=0,checks=0;
  const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,prewarmNow:()=>0,
    enqueuePrewarm(){
      const index=++calls;
      return {ok:true,verify(){
        checks++;
        if(index===2){opt.notifyContextLost();opt.notifyContextRestored();}
        return index<=3?'pending':'done';
      }};
    }});
  const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
  const stale=opt.onFloorBuilt('old');
  check('partial pending list never republished',!stale.ok&&calls===3&&checks===2&&opt.debug().prewarm.inflight===0);
  const fresh=opt.onFloorBuilt('new');
  check('all groups rescheduled once after restore',fresh.ok&&fresh.confirmed===3&&fresh.inflight===0&&calls===6);
  opt.dispose();
}
for(const mode of ['enqueueThrow','okGetter','verifyGetter','receiver','verifyThrow','null','throw','not-scheduled','reject']){
  const scene=new THREE.Scene();
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
  scene.add(mesh);
  let submitted=0,badReceiver=0,finish=false;
  const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,prewarmNow:()=>0,
    enqueuePrewarm(){
      submitted++;
      if(mode==='enqueueThrow')throw Error('after scheduling');
      if(mode==='null')return null;
      if(mode==='throw'||mode==='not-scheduled')return {ok:false,reason:mode};
      if(mode==='reject')return {ok:false};
      if(mode==='okGetter')return {get ok(){throw Error('ack');}};
      if(mode==='verifyGetter')return {ok:true,get verify(){throw Error('lookup');}};
      const receipt={ok:true,verify(){
        if(this!==receipt){badReceiver++;throw Error('receiver');}
        if(mode==='verifyThrow'&&!finish)throw Error('poll');
        return finish?'done':'pending';
      }};
      return receipt;
    }});
  const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
  const first=opt.onFloorBuilt('first');
  opt.onFloorBuilt('same');
  check(mode+' same material',submitted===(mode==='reject'?2:1));
  for(let i=2;i<100;i++){
    mesh.material=new THREE.MeshBasicMaterial();
    opt.onFloorBuilt('stress');
  }
  const stats=opt.debug().prewarm;
  console.log('ACK',mode,submitted,stats.inflight,stats.failed);
  if(mode==='reject'){
    check('explicit refusal retriable',stats.rejected===100&&submitted===100&&stats.inflight===0);
  }else{
    check(mode+' bounded',submitted===24&&stats.inflight===24&&stats.failed===0&&badReceiver===0);
    const unknown=['enqueueThrow','okGetter','null','throw','not-scheduled'].includes(mode);
    check(mode+' acknowledgement',first.enqueued===(unknown?0:1)&&first.ackUnknown===(unknown?1:0)&&first.rejected===0);
    check(mode+' outstanding ACK count',stats.ackUnknown===(unknown?24:0));
    if(mode==='receiver'||mode==='verifyThrow'){
      finish=true;
      const done=opt.onFloorBuilt('recover');
      check(mode+' recover',done.confirmed===25&&done.inflight===0);
    }
  }
  opt.dispose();
  check(mode+' disposed',opt.debug().prewarm.inflight===0);
}
// Exercise the bridge functions with the real v49 material queue and a controlled scheduler.
{
  const source=readFileSync(path.join(MG,'src/dungeon/darkchoco_v49_bridge.js'),'utf8');
  const floorStart=source.indexOf('      if (m.prewarm && astra.frameBudget && mat && !H.isMobile)');
  const floorSource=source.slice(floorStart,source.indexOf("\n    } catch (e) { mark('onFloorBuilt'",floorStart));
  const bindFloor=new Function('m','astra',`
    const H={isMobile:false},mark=()=>{};
    let prewarmSeq=0,prewarmQueueId=null,prewarmJobId=null,prewarmJobPending=false,prewarmFloorTag=null;
    let prewarmLastEnqueue,prewarmEnqueued=0,prewarmEnqueueRejects=0;
    return (theme,mat)=>{
      ${floorSource}
      return {last:prewarmLastEnqueue,accepted:prewarmEnqueued,rejected:prewarmEnqueueRejects,pending:prewarmJobPending};
    };
  `);
  for(const mode of ['full','throw','null']){
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:1});
    const budget=createAstraFrameBudgetAdapter(scheduler,{});
    const seen=[];
    const queue=createShaderPrewarm(THREE,{compile(scene){seen.push(scene.children[0].material);}},{maxJobsPerFrame:1});
    const astra={frameBudget:mode==='full'?budget:{...budget,submitPrewarm(){
      if(mode==='throw')throw Error('offline');
      return null;
    }}};
    const floor=bindFloor({prewarm:queue},astra);
    scheduler.submit({id:'other',estimateMs:0.1,run:()=>({done:true})});
    const old=new THREE.MeshBasicMaterial(),live=new THREE.MeshBasicMaterial();
    let state;
    for(let i=0;i<100;i++)state=floor('old',old);
    console.log('floor',mode,state.accepted,state.rejected,queue.remaining());
    check(mode+' rollback',queue.remaining()===0&&!state.pending&&state.last.ok===false&&state.accepted===0&&state.rejected===100);
    check(mode+' unrelated job retained',scheduler.inspect().jobs[0]?.id==='other');
    scheduler.runFrame({budgetMs:2});scheduler.forget('other');
    astra.frameBudget=budget;
    state=floor('live',live);
    budget.runFrame({budgetMs:2,maxSlices:1});
    check(mode+' current floor only',state.pending&&state.last.ok&&state.accepted===1&&queue.remaining()===0&&seen.length===1&&seen[0]===live);
    queue.dispose();budget.dispose();scheduler.close();
  }
  const functions=source.slice(source.indexOf('  function prewarmV93Verify('),source.indexOf('  function update(dt)',source.indexOf('  function prewarmEnqueue(')));
  // Multiple scheduler jobs pump one shared material queue. When the queue
  // empties, jobs which did not run the final slice may still be runnable.
  const frameStart=source.indexOf('    if (astra.frameBudget) {',source.indexOf("try { runImportanceFrame();"));
  const frameEnd=source.indexOf("} catch (e) { mark('frameBudget.runFrame'",frameStart);
  const frameSource=source.slice(frameStart,source.indexOf('\n    }',frameEnd)+6);
  const bindFrame=new Function('m','astra',`
    const disposed=false,prewarmV93Jobs=[],prewarmV93Status=new Map(),mark=()=>{};
    const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
    let prewarmV93Rejected=0,prewarmV93Enqueued=0,prewarmSeq=0,prewarmLastEnqueue;
    let prewarmJobPending=false,prewarmJobId=null,prewarmQueueId=null,prewarmRuns=0,prewarmDone=0;
    ${functions}
    return {enqueue:prewarmEnqueue,frame(){${frameSource}},pending:()=>prewarmV93Jobs.length};
  `);
  // The scheduler can delete a pump even if the acknowledgement is lost.
  for (const scenario of ['adapter-throw', 'scheduler-throw', 'reuse-throw', 'reuse-false', 'reuse-true']) {
    const scheduler = createFrameWorkScheduler({ now: () => 0, maxJobs: 2 });
    const queue = createShaderPrewarm(THREE, { compile() {} });
    let budget;
    let injected = false;
    let replacement = null;
    let replacementRuns = 0;
    function afterForget(id, removed) {
      if (!removed || injected) return removed;
      injected = true;
      if (scenario.startsWith('reuse')) {
        replacement = budget.submitSlice(id, () => {
          replacementRuns += 1;
          return { done: true };
        }, { estimateMs: 0.1 });
      }
      if (scenario.endsWith('throw')) throw Error('forget acknowledgement lost');
      return scenario.endsWith('true');
    }
    const wrappedScheduler = scenario === 'adapter-throw' ? scheduler : {
      ...scheduler, forget(id) { return afterForget(id, scheduler.forget(id)); },
    };
    budget = createAstraFrameBudgetAdapter(wrappedScheduler, {});
    const frameBudget = scenario === 'adapter-throw' ? {
      ...budget, forget(id) { return afterForget(id, budget.forget(id)); },
    } : budget;
    const bridge = bindFrame({ prewarm: queue }, { frameBudget, scheduler: wrappedScheduler });
    const material = new THREE.MeshBasicMaterial();
    const receipt = bridge.enqueue('ack-loss', material);
    bridge.frame();
    const firstPending = bridge.pending();
    for (let frame = 0; frame < 10; frame++) bridge.frame();
    const state = budget.inspect();
    const expectedJobs = scenario.startsWith('reuse') ? 1 : 0;
    console.log('forget response', scenario, firstPending, bridge.pending(), state.scheduler.jobs.length, state.jobs.length, replacementRuns);
    check('retirement reconciled ' + scenario, injected && firstPending === 0 && bridge.pending() === 0);
    check('adapter and scheduler agree ' + scenario, state.scheduler.jobs.length === expectedJobs && state.jobs.length === expectedJobs);
    check('material receipt preserved ' + scenario, receipt.verify?.() === 'done' && queue.remaining() === 0);
    if (expectedJobs) {
      check('new generation executed ' + scenario, replacement?.ok && replacementRuns === 1 &&
        state.scheduler.jobs[0]?.id === replacement.id && state.scheduler.jobs[0]?.state === 'done' &&
        state.jobs[0]?.kind === 'slice');
    }
    material.dispose();
    queue.dispose();
    budget.dispose();
    scheduler.close();
  }
  {
    let fail=true, failedJobs=0;
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:2});
    const budget=createAstraFrameBudgetAdapter(scheduler,{});
    const queue=createShaderPrewarm(THREE,{compile(){if(fail)throw Error('compile failure');}});
    const bridge=bindFrame({prewarm:queue},{frameBudget:{...budget,runFrame(opts){
      const result=budget.runFrame(opts);
      if(scheduler.inspect().jobs[0]?.state==='failed')failedJobs++;
      return result;
    }}});
    const mat=new THREE.MeshBasicMaterial(),receipts=[];
    let warmFailures=0;
    for(let i=0;i<100;i++){
      const id='plain'+i;
      receipts.push(bridge.enqueue(id,mat));
      bridge.frame();
      if(queue.isWarm(id))warmFailures++;
    }
    const failed=receipts.filter(r=>r.verify?.()==='failed').length;
    console.log('plain failures: receipts, scheduler, stats, log, false warm',failed,failedJobs,queue.getStats().errors,queue.getErrors().length,warmFailures);
    check('all plain failures retained',failed===100&&warmFailures===0);
    check('scheduler sees failures beyond log cap',failedJobs===100&&bridge.pending()===0);
    check('bounded log with independent failure count',queue.getStats().errors===100&&queue.getErrors().length===64);
    queue.pruneCompleted(0);
    fail=false;
    const retry=bridge.enqueue('plain0',mat);
    check('retry starts pending despite prior failure',retry.verify?.()==='pending');
    bridge.frame();
    check('retry independent of original failure',retry.verify?.()==='done'&&receipts[0].verify?.()==='failed'&&queue.isWarm('plain0'));
    queue.reset();
    check('reset clears counters but preserves receipts',queue.getStats().errors===0&&queue.getErrors().length===0&&retry.verify?.()==='done'&&receipts[99].verify?.()==='failed');
    fail=true;
    for(let i=0;i<65;i++){queue.enqueueMaterial('again'+i,mat);queue.tickFrame();}
    check('dispose counts all failures',queue.dispose().errors===65);
    budget.dispose();scheduler.close();
  }
  for(const failEvery of [0,5]){
    let calls=0;
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:5});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{reserveMs:0.5,idPrefix:'stream_'});
    const queue=createShaderPrewarm(THREE,{compile(){
      calls++; if(failEvery && calls%failEvery===0)throw Error('compile');
    }},{maxJobsPerFrame:1});
    const bridge=bindFrame({prewarm:queue},{frameBudget,scheduler});
    scheduler.submit({id:'other',estimateMs:0.1,run:()=>({done:true})});
    scheduler.runFrame({budgetMs:1});
    const mat=new THREE.MeshBasicMaterial();
    const receipts=[bridge.enqueue('seed',mat)];
    for(let i=0;i<200;i++){
      receipts.push(bridge.enqueue('stream'+i,mat));
      bridge.frame();
    }
    const pending=bridge.pending();
    for(let i=0;i<4;i++)bridge.frame();
    console.log('stream',failEvery,calls,pending,bridge.pending());
    check('continuous stream '+failEvery,calls===201&&pending===1&&receipts.every((r,i)=>r.ok&&r.verify()===((failEvery && (i+1)%failEvery===0)?'failed':'done')));
    check('stream drained '+failEvery,bridge.pending()===0&&scheduler.inspect().jobs.length===1&&scheduler.inspect().jobs[0].id==='other');
    queue.dispose();frameBudget.dispose();scheduler.close();
  }
  {
    let time=0;
    const scheduler=createFrameWorkScheduler({now:()=>time+=0.001,maxJobs:2});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{reserveMs:0.5});
    const queue=createShaderPrewarm(THREE,{compile(){}},{maxJobsPerFrame:1});
    const bridge=bindFrame({prewarm:queue},{frameBudget,scheduler});
    const mat=new THREE.MeshBasicMaterial();
    const over=[1.5,1.6,2,3].map((costMs,i)=>bridge.enqueue('over'+i,mat,{costMs}));
    for(let i=0;i<100;i++)bridge.frame();
    console.log('oversize pending',queue.remaining(),bridge.pending());
    check('no unschedulable reservations',over.every(r=>!r.ok&&r.reason==='over-frame-budget')&&queue.remaining()===0&&scheduler.inspect().jobs.length===0);
    const light=bridge.enqueue('light',mat,{costMs:1.4});
    bridge.frame();
    check('within budget still runs',light.verify?.()==='done'&&bridge.pending()===0);
    queue.dispose();frameBudget.dispose();scheduler.close();
  }
  {
    // The cheaper pump runs the expensive material first. If it fails,
    // the only pump that can still drain the queue belongs to that material.
    let time=0,step=0.05,calls=0;
    const scheduler=createFrameWorkScheduler({now:()=>time+=step,maxJobs:2});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{reserveMs:0.5});
    const queue=createShaderPrewarm(THREE,{compile(){if(++calls===1)throw Error('first');}},{maxJobsPerFrame:1});
    const bridge=bindFrame({prewarm:queue},{frameBudget,scheduler});
    const mat=new THREE.MeshBasicMaterial();
    const first=bridge.enqueue('expensive',mat,{costMs:1.49});
    const second=bridge.enqueue('cheap',mat,{costMs:0.5});
    bridge.frame();
    check('preserve sole runnable pump',first.verify()==='failed'&&second.verify()==='pending'&&bridge.pending()===2);
    step=0.001;
    bridge.frame();
    check('cross-pump recovery',second.verify()==='done'&&calls===2&&bridge.pending()===0&&scheduler.inspect().jobs.length===0);
    queue.dispose();frameBudget.dispose();scheduler.close();
  }
  {
    const scheduler=createFrameWorkScheduler({now:()=>0});
    const run=()=>({done:true});
    scheduler.submit({id:'parent',estimateMs:0.5,run});
    scheduler.submit({id:'child',deps:['parent'],estimateMs:0.5,run});
    check('dependency waits',scheduler.isReady('parent')&&!scheduler.isReady('child')&&!scheduler.isReady('absent'));
    scheduler.runFrame({budgetMs:1});
    check('dependency released',!scheduler.isReady('parent')&&scheduler.isReady('child'));
    scheduler.cancel('child');
    check('cancelled and forgotten',!scheduler.isReady('child')&&scheduler.forget('child')&&!scheduler.isReady('child'));
    scheduler.close();
  }
  for(const legacy of [false,true]){
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:512});
    let snapshots=0,rows=0,compiled=0;
    const observed={...scheduler,inspect(){
      const report=scheduler.inspect();
      snapshots++;rows+=report.jobs.length;
      return report;
    }};
    if(legacy)delete observed.isReady;
    for(let i=0;i<500;i++)scheduler.submit({id:'other'+i,priority:-10,estimateMs:1.9,run:()=>({done:false})});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{reserveMs:0.5});
    const queue=createShaderPrewarm(THREE,{compile(){compiled++;}},{maxJobsPerFrame:1});
    const bridge=bindFrame({prewarm:queue},{frameBudget,scheduler:observed});
    const mat=new THREE.MeshBasicMaterial();
    bridge.enqueue('seed',mat);
    for(let i=0;i<100;i++){
      bridge.enqueue('load'+i,mat);
      bridge.frame();
    }
    bridge.frame();
    console.log('lookup',legacy?'legacy':'current',snapshots,rows,compiled);
    check('snapshot count '+legacy,legacy?snapshots===100:snapshots===0);
    check('all materials complete '+legacy,compiled===101&&bridge.pending()===0);
    check('preserve unrelated tasks '+legacy,scheduler.inspect().jobs.length===500);
    queue.dispose();frameBudget.dispose();scheduler.close();
  }
  {
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:512});
    let other=0,compiled=0;
    for(let i=0;i<500;i++)scheduler.submit({id:'busy'+i,priority:-10,estimateMs:0.1,run(){other++;return {done:false};}});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{reserveMs:0.5});
    const queue=createShaderPrewarm(THREE,{compile(){compiled++;}},{maxJobsPerFrame:1});
    const bridge=bindFrame({prewarm:queue},{frameBudget,scheduler});
    const mat=new THREE.MeshBasicMaterial();
    let accepted=0;
    for(let i=0;i<100;i++){
      if(bridge.enqueue('busyMat'+i,mat).ok)accepted++;
      bridge.frame();
    }
    for(let i=0;i<1200&&bridge.pending();i++)bridge.frame();
    console.log('contention',accepted,compiled,other,bridge.pending());
    check('accepted work drains under contention',other>0&&accepted>0&&compiled===accepted&&bridge.pending()===0);
    check('competing tasks preserved',scheduler.inspect().jobs.length===500);
    queue.dispose();frameBudget.dispose();scheduler.close();
  }
  for(const batch of [1,4]){
    let compiled=0,accepted=0,verified=0;
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:5});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{});
    const queue=createShaderPrewarm(THREE,{compile(){compiled++;}},{maxJobsPerFrame:batch,budgetMs:4});
    const bridge=bindFrame({prewarm:queue},{frameBudget});
    const mat=new THREE.MeshBasicMaterial();
    scheduler.submit({id:'other',estimateMs:0.1,run:()=>({done:true})});
    scheduler.runFrame({budgetMs:1});
    for(let round=0;round<100;round++){
      const receipts=Array.from({length:4},(_,i)=>bridge.enqueue('q'+round+'_'+i,mat,{beforeCompile:()=>true}));
      accepted+=receipts.filter(r=>r.ok).length;
      for(let i=0;i<8&&queue.remaining();i++)bridge.frame();
      verified+=receipts.filter(r=>r.verify?.()==='done').length;
    }
    const jobs=scheduler.inspect().jobs;
    console.log('shared queue',batch,accepted,compiled,verified,jobs.length-1);
    check('all slots reusable '+batch,accepted===400&&compiled===400&&verified===400);
    check('no orphan jobs '+batch,bridge.pending()===0&&jobs.length===1&&jobs[0].id==='other');
    queue.dispose();frameBudget.dispose();scheduler.close();
  }
  {
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:4});
    const budget=createAstraFrameBudgetAdapter(scheduler,{});
    const queue=createShaderPrewarm(THREE,{compile(){}},{maxJobsPerFrame:1});
    let fail=true;
    const bridge=bindFrame({prewarm:queue},{frameBudget:{...budget,forget(id){
      if(fail){fail=false;throw Error('temporary failure');}
      return budget.forget(id);
    }}});
    const mat=new THREE.MeshBasicMaterial();
    const a=bridge.enqueue('old',mat,{beforeCompile:()=>false});
    const b=bridge.enqueue('live',mat,{beforeCompile:()=>true});
    bridge.frame();
    check('no early retirement',queue.remaining()===1&&bridge.pending()===2&&b.verify()==='pending');
    bridge.frame();
    check('keep failed retirement for retry',bridge.pending()===1&&scheduler.inspect().jobs.length===1);
    bridge.frame();
    check('retirement retry completes',bridge.pending()===0&&scheduler.inspect().jobs.length===0);
    check('outcomes survive retirement',a.verify()==='stale'&&b.verify()==='done');
    queue.dispose();budget.dispose();scheduler.close();
  }
  const bindBridge=new Function('m','astra',`
    const disposed=false,prewarmV93Jobs=[],prewarmV93Status=new Map(),mark=()=>{};
    const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
    let prewarmV93Rejected=0,prewarmV93Enqueued=0,prewarmSeq=0,prewarmLastEnqueue;
    ${functions}
    return prewarmEnqueue;
  `);
  {
    let compiles=0;
    const scheduler=createFrameWorkScheduler({now:()=>0,maxJobs:1});
    const frameBudget=createAstraFrameBudgetAdapter(scheduler,{});
    const queue=createShaderPrewarm(THREE,{compile(){compiles++;}});
    const enqueuePrewarm=bindBridge({prewarm:queue},{frameBudget});
    const scene=new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));
    const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,prewarmNow:()=>0,enqueuePrewarm});
    const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
    check('fill actual scheduler',scheduler.submit({id:'occupied',estimateMs:0.1,run:()=>({done:true})}).ok);
    for(let i=0;i<100;i++)opt.onFloorBuilt('full');
    check('capacity rejection leaves no phantom reservations',opt.debug().prewarm.rejected===100&&
      opt.debug().prewarm.inflight===0&&queue.remaining()===0&&compiles===0);
    scheduler.runFrame({budgetMs:2});
    check('free actual scheduler',scheduler.forget('occupied'));
    check('resume without context reset',opt.onFloorBuilt('retry').enqueued===1);
    frameBudget.runFrame({budgetMs:2});
    const done=opt.onFloorBuilt('settled');
    check('single compile after capacity returns',compiles===1&&done.confirmed===1&&done.inflight===0);
    opt.dispose();frameBudget.dispose();queue.dispose();scheduler.close();
  }
  for(const mode of ['change','member','restore','dispose','compile-error']){
    const seen=[];
    const queue=createShaderPrewarm(THREE,{compile(warm){
      seen.push(warm.children[0].material.customProgramCacheKey());
      if(mode==='compile-error')throw Error('mock compile');
    }});
    const enqueuePrewarm=bindBridge({prewarm:queue},{frameBudget:{submitPrewarm:()=>({ok:true})}});
    const scene=new THREE.Scene(),a=new THREE.MeshBasicMaterial(),b=new THREE.MeshBasicMaterial();
    let key='A',peer='A';
    a.customProgramCacheKey=()=>key;b.customProgramCacheKey=()=>peer;
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(),a));
    if(mode==='member')scene.add(new THREE.Mesh(new THREE.BoxGeometry(),b));
    const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,prewarmNow:()=>0,enqueuePrewarm});
    const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
    check(mode+' one initial group',opt.onFloorBuilt('A').enqueued===1);
    if(mode==='change'){key='B';opt.onFloorBuilt('B');}
    if(mode==='member')peer='C';
    if(mode==='restore'){opt.notifyContextLost();opt.notifyContextRestored();}
    if(mode==='dispose')opt.dispose();
    queue.drainAll();
    check(mode+' compile input',seen.join()===(mode==='change'?'B':mode==='compile-error'?'A':''));
    if(mode!=='dispose'){
      key='A';peer='A';
      const retry=opt.onFloorBuilt('retry');
      check(mode+' retry uncompiled A',retry.enqueued===1&&retry.confirmed===(mode==='change'?1:0));
      if(mode!=='compile-error'){
        queue.drainAll();
        check(mode+' no duplicate after retry',opt.onFloorBuilt('repeat').enqueued===0&&seen.at(-1)==='A');
      }
    }
    opt.dispose();queue.dispose();
  }
  {
    const queue=createShaderPrewarm(THREE,{compile(){throw Error('renderer error');}});
    const material=new THREE.MeshBasicMaterial();
    const add=id=>queue.enqueueMaterial(id,material,{beforeCompile:()=>true});
    for(let i=0;i<65;i++){
      const receipt=add('failed'+i);
      queue.drainAll();
      check('compile failure past log limit '+i,receipt.verify()==='failed'&&!queue.isWarm(receipt.id));
    }
    const reset=add('reset');queue.reset();
    check('reset retires pending receipt',reset.verify()==='cancelled');
    const disposed=add('dispose');queue.dispose();
    check('dispose retires pending receipt',disposed.verify()==='cancelled');
  }
  for(const mode of ['refuse','cancel-false','cancel-throw','submit-throw','submit-null','no-scheduler']){
    const scene=new THREE.Scene(),mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
    scene.add(mesh);
    const queue=createShaderPrewarm(THREE,{compile(){}});
    let attempts=0,recovered=false;
    const scheduler={submitPrewarm(){
      if(recovered)return {ok:true};
      if(mode==='submit-throw')throw Error('no receipt');
      if(mode==='submit-null')return null;
      return {ok:false};
    }};
    const astra={frameBudget:mode==='no-scheduler'?null:scheduler};
    const prewarm={...queue,cancel(id){
      if(mode==='cancel-throw')throw Error('cancel unknown');
      if(mode==='cancel-false')return false;
      return queue.cancel(id);
    }};
    const enqueue=bindBridge({prewarm},astra);
    const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,prewarmNow:()=>0,
      enqueuePrewarm(...args){attempts++;return enqueue(...args);}});
    const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
    for(let i=0;i<100;i++){
      mesh.material=new THREE.MeshBasicMaterial();
      opt.onFloorBuilt('queue');
    }
    const released=mode==='refuse'||mode==='no-scheduler',s=opt.debug().prewarm;
    console.log('bridge',mode,attempts,queue.remaining(),s.inflight);
    check(mode+' slot accounting',attempts===(released?100:24)&&s.inflight===(released?0:24));
    check(mode+' real queue',queue.remaining()===(mode.startsWith('cancel-')?24:0));
    if(released){
      recovered=true;astra.frameBudget=scheduler;
      const retry=opt.onFloorBuilt('retry');
      check(mode+' retry after recovery',retry.enqueued===1&&queue.remaining()===1);
      queue.tickFrame();
      check(mode+' completed once',opt.onFloorBuilt('settled').confirmed===1&&queue.remaining()===0);
    }
    opt.dispose();queue.dispose();
  }
}
{
  function variants(){
    const scene=new THREE.Scene(),material=new THREE.MeshBasicMaterial();
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(),material));
    const jobs=[];
    let key;
    material.customProgramCacheKey=()=>key;
    const {hooks}=makeHooks({getScene:()=>scene,getFloorMaterial:()=>null,prewarmNow:()=>0,
      enqueuePrewarm(){
        const job={key,status:'pending'};
        jobs.push(job);
        return {ok:true,verify:()=>job.status};
      }});
    const opt=createAstraMobileOptV93(THREE,makeFakeRenderer(makeFakeGpuGl({ext:false})),hooks);
    return {opt,jobs,visit(k){key=k;return opt.onFloorBuilt('variants');}};
  }
  for(const order of ['pending','first','second']){
    const {opt,jobs,visit}=variants();
    visit('A');visit('B');
    if(order==='first')jobs[0].status='done';
    if(order==='second')jobs[1].status='done';
    for(let i=0;i<100;i++)visit(order==='first'?'B':'A');
    check(order+' pending variant retained',jobs.map(j=>j.key).join()==='A,B');
    jobs[0].status=jobs[1].status='done';
    visit('A');visit('B');
    check(order+' independent completion',jobs.length===2&&opt.debug().prewarm.confirmed===2);
    opt.notifyContextLost();opt.notifyContextRestored();
    check(order+' epoch invalidates both',visit('A').enqueued===1&&visit('B').enqueued===1);
    opt.dispose();
  }
  {
    const {opt,jobs,visit}=variants();
    visit('A');visit('B');jobs[0].status='failed';
    visit('B');visit('A');visit('B');
    check('only failed variant retries',jobs.map(j=>j.key).join()==='A,B,A');
    opt.dispose();
  }
  {
    const {opt,jobs,visit}=variants();
    visit('pending');
    for(let i=0;i<40;i++){visit(String(i));jobs.at(-1).status='done';}
    check('confirmed churn keeps pending',visit('pending').enqueued===0);
    check('recent confirmation retained',visit('39').enqueued===0);
    check('old confirmation evicted',visit('0').enqueued===1);
    opt.dispose();
  }
}
for(const pump of ['tickFrame','drainAll']){
  for(const phase of ['clock','guard','compile','after']){
    for(const action of ['cancel','reset','dispose','tickFrame','drainAll']){
      const label=[pump,phase,action].join('/');
      let calls=0,times=0,fired=false,replacement,nested;
      const mat=new THREE.MeshBasicMaterial();
      function interrupt(point){
        if(fired||phase!==point)return;
        fired=true;
        if(action==='cancel')queue.cancel('item');
        else if(action==='reset'||action==='dispose')queue[action]();
        else nested=queue[action]();
        if(action==='cancel'||action==='reset')replacement=add();
      }
      const queue=createShaderPrewarm(THREE,{compile(){calls++;interrupt('compile');}},
        {now(){interrupt(times++===0?'clock':'after');return times;},maxJobsPerFrame:4});
      const add=()=>queue.enqueueMaterial('item',mat,{beforeCompile(){interrupt('guard');return true;}});
      const receipt=add();
      queue[pump]();
      check(label+' fired',fired);
      if(nested){
        check(label+' no nested work',nested.ran===0&&!nested.complete&&calls===1&&receipt.verify()==='done');
      }else{
        check(label+' cancellation persists',receipt.verify()==='cancelled'&&queue.getStats().done===0);
        check(label+' no late compile',calls===(phase==='compile'||phase==='after'?1:0));
        if(action==='reset')check(label+' clean frame',queue.getStats().frames===0&&queue.getHistory().length===0);
        if(action!=='dispose'){
          check(label+' replacement untouched',replacement.ok&&replacement.verify()==='pending'&&queue.remaining()===1);
          queue.drainAll();
          check(label+' replacement completes once',replacement.verify()==='done'&&queue.getStats().done===1);
        }
      }
      queue.dispose();
    }
  }
}
for(const pump of ['tickFrame','drainAll']){
  for(const action of ['reset','cancel']){
    const queue=createShaderPrewarm(THREE,{compile(){}},{maxJobsPerFrame:4,budgetMs:4});
    const mat=new THREE.MeshBasicMaterial();
    const first=queue.enqueueMaterial('first',mat,{beforeCompile:()=>true});
    const second=queue.enqueueMaterial('second',mat,{beforeCompile(){
      if(action==='reset')queue.reset();else queue.cancel('second');
      return true;
    }});
    const report=queue[pump]();
    check(pump+' '+action+' prior receipt',first.verify()==='done'&&second.verify()==='cancelled');
    check(pump+' '+action+' batch counts',report.ran===(action==='reset'?0:1)&&report.done===report.ran);
    queue.dispose();
  }
}
if (fails.length) {
  console.log('\nFAILED ' + fails.length + ' / PASS ' + pass);
  console.log(fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('PASS ' + pass + ' checks · darkchoco_astra_mobile_opt_v93 wiring/fallback/dispose');
