// QA — darkchoco_astra_mobile_opt_v93.mjs 실배선 회귀 테스트(Node 전용 · 실제 r147 THREE + 모의 GL/렌더러/호스트 훅)
// 커버:
//  ① 플래그(?astra_opt / ?astra_prewarm / ?astra_upload) · 모바일/저사양/데스크톱 적용 범위
//  ② Post-FX 예산 계획: 모바일(low+fxaa+grade) · 데스크톱 관찰 전용(고화질 계획만) · 강제 적용
//     · cap=0/elevated cap 반영 · iOS(bloom 미지원) · 압력(0→1→2→0) 히스테리시스 · apply 실패/예외 폴백 · 호스트 예외 격리
//  ③ GPU 부하 예측: EXT_disjoint_timer_query_webgl2 표본 수집·disjoint 무효화·확장 없음(보조 압력) · devqa 소유 시 비움 · beginQuery 예외 폴백
//  ④ 인스턴스 업로드: r169 멀티 범위(addUpdateRange) · 레거시 단일 범위(updateRange) · 전체 업로드 폴백 · prefix 모드 · 중복 슬롯 · 예외 폴백 · dispose 원복
//  ⑤ 셰이더 변형 중복 제거: 같은 변형 그룹→대표 1개 · 재방문 스킵 · 소스/캐시키 변경 재계획 · enqueue 실패 재시도 · 컨텍스트 에포크 재계획
//  ⑥ dungeon3d/브리지 소스 계약(실제 훅 연결 확인)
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
    get() { return false; },
    set(v) { if (v === true) { attr.version += 1; attr.uploads.push(attr.updateRanges.map((r) => ({ start: r.start, count: r.count }))); } },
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
/** 모바일 호스트 훅(적용 기록을 남긴다) — 테스트별로 덮어쓴다. */
function makeHooks(over = {}) {
  const rec = { applied: [], enqueued: [], applyResult: undefined };
  const hooks = Object.assign({
    isMobile: () => true, isLowEnd: () => false,
    getCap: () => 100,
    getPostFxInfo: () => ({ ios: false, bloomSupported: true, fxaaSupported: true, gradeSupported: true }),
    applyPostFx: (sel) => { rec.applied.push(sel.map((s) => ({ id: s.id, level: s.level }))); return rec.applyResult !== undefined ? rec.applyResult : { applied: true }; },
    getHostFrameStats: () => ({ frameMs: 16, p95Ms: 16 }),
    getScene: () => null, getFloorMaterial: () => null,
    enqueuePrewarm: (id, material, opts) => { rec.enqueued.push({ id, material, opts }); return { ok: true, scheduled: true }; },
    search: '',
  }, over);
  return { hooks, rec };
}
function sigOf(applied) { return applied.map((a) => a.map((s) => s.id + ':' + s.level).join(',')).join(' | '); }

/* ═══════════════════ ① 플래그 ═══════════════════ */
{
  check('모듈 메타 id/version/4종', ASTRA_MOBILE_OPT_ID === 'darkchoco_astra_mobile_opt_v93' && ASTRA_MOBILE_OPT_VERSION === '93.0.0'
    && ASTRA_MOBILE_OPT_MODULES.length === 4 && ASTRA_MOBILE_OPT_MODULES.every((m) => /^astra_.*_v1$/.test(m)));
  const d = parseAstraOptFlags('');
  check('플래그 기본: enabled·prewarm·upload true', d.enabled === true && d.forced === false && d.prewarm === true && d.upload === true);
  const off = parseAstraOptFlags('?astra_opt=0');
  check('?astra_opt=0 → explicitOff', off.enabled === false && off.explicitOff === true);
  const force = parseAstraOptFlags('?astra_opt=1');
  check('?astra_opt=1 → forced', force.enabled === true && force.forced === true);
  const sub = parseAstraOptFlags('?astra_prewarm=0&astra_upload=0');
  check('?astra_prewarm=0 / ?astra_upload=0 → 개별 비활성', sub.prewarm === false && sub.upload === false && sub.enabled === true);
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
  // 데스크톱 기본 = 관찰 전용(적용 안 함)
  const gl = makeFakeGpuGl({ ext: false });
  const { hooks, rec } = makeHooks({ isMobile: () => false });
  const opt = createAstraMobileOptV93(THREE, makeFakeRenderer(gl), hooks);
  opt.update();
  const d = opt.debug();
  check('데스크톱 기본: 관찰 전용(적용 0 · reason observe-only)', d.applyActive === false && d.postfx.applied === 0 && d.postfx.reason === 'observe-only' && rec.applied.length === 0);
  check('데스크톱 계획: budget 2000 · bloom high + fxaa + grade(1340us)', d.postfx.lastPlan.ok === true && d.postfx.lastInput.budgetUs === 2000
    && d.postfx.lastPlan.selection.some((s) => s.id === 'bloom' && s.level === 'high') && d.postfx.lastPlan.us === 1340);
  opt.dispose();
  // ?astra_opt=1 데스크톱 강제 적용
  const f = makeHooks({ isMobile: () => false, search: '?astra_opt=1' });
  const optF = createAstraMobileOptV93(THREE, makeFakeRenderer(makeFakeGpuGl({ ext: false })), f.hooks);
  optF.update();
  check('?astra_opt=1 데스크톱: 강제 적용(bloom high)', optF.debug().applyActive === true && optF.debug().postfx.applied === 1 && sigOf(f.rec.applied) === 'bloom:high,fxaa:on,grade:on');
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
  const offP = makeHooks({ getScene: () => scene, search: '?astra_prewarm=0' });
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
  check('dungeon3d: 실제 렌더 훅 연결(renderFrameWithOpt → beforeRender/beginGpuSample/endGpuSample)', d3.indexOf('function renderFrameWithOpt()') >= 0 && d3.indexOf('V93.opt.beforeRender()') >= 0 && d3.indexOf('V93.opt.beginGpuSample()') >= 0 && d3.indexOf('V93.opt.endGpuSample(gq)') >= 0 && (d3.match(/renderFrameWithOpt\(\);/g) || []).length === 2);
  check('dungeon3d: 프레임 갱신 훅(V93.opt.update(dt))', d3.indexOf('V93.opt.update(dt)') >= 0);
  check('dungeon3d: 인스턴스 풀 3종 실제 추적(afterimage·footprints·contactShadows)', d3.indexOf("V93.opt.trackInstancePool(V48.afterimage, { name: 'afterimage', write: 'push'") >= 0 && d3.indexOf("V93.opt.trackInstancePool(V48.footprints, { name: 'footprints', write: 'stamp'") >= 0 && d3.indexOf("V93.opt.trackInstancePool(V48.contact, { name: 'contactShadows', write: 'update'") >= 0);
  check('dungeon3d: 층 구축 훅(V93.opt.onFloorBuilt) + debug v93() + dispose', d3.indexOf('V93.opt.onFloorBuilt(theme)') >= 0 && d3.indexOf('v93() { try { return V93.opt ? V93.opt.debug()') >= 0 && d3.indexOf('V93.opt.dispose()') >= 0);
  check('dungeon3d: Post-FX 실제 토글(bloom.enabled · fxaaPass.uFxaa/uGrade · iosFxaa.setFxaa/setGrade)', d3.indexOf('bloom.enabled = astraPostFxSel.bloom !== \'off\'') >= 0 && d3.indexOf('fxaaPass.enabled = !!(astraPostFxSel.fxaa || astraPostFxSel.grade)') >= 0 && d3.indexOf('iosFxaa.setFxaa(!!astraPostFxSel.fxaa)') >= 0 && d3.indexOf('* astraOptBloomScale') >= 0);
  check('dungeon3d: cap 은 브리지 effectiveCap(capState) · prewarm 은 브리지 prewarmEnqueue 경유', d3.indexOf('V49.bridge.capState().effectiveCap') >= 0 && d3.indexOf('V49.bridge.prewarmEnqueue(id, material, opts)') >= 0);
  check('#671 수정: effectiveCap=0 보존(|| 100 제거)', br.indexOf('Number.isFinite(wire.cap.effectiveCap) ? wire.cap.effectiveCap : 100') >= 0 && br.indexOf('num(wire.cap.effectiveCap) || 100') < 0);
  check('브리지: capState · prewarmEnqueue 노출', br.indexOf('function capState()') >= 0 && br.indexOf('function prewarmEnqueue(id, material, opts)') >= 0 && br.indexOf('prewarmEnqueue, capState,') >= 0);
  check('#674 수정: 잔상·발자국 setMatrixAt 뒤 needsUpdate 2곳', (gp.match(/mesh\.instanceMatrix\.needsUpdate = true; \/\/ #674/g) || []).length === 2);
}

if (fails.length) {
  console.log('\nFAILED ' + fails.length + ' / PASS ' + pass);
  console.log(fails.map((f) => ' - ' + f).join('\n'));
  process.exit(1);
}
console.log('PASS ' + pass + ' checks · darkchoco_astra_mobile_opt_v93 wiring/fallback/dispose');
