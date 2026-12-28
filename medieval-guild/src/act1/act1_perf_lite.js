/* ═════════════════════════════════════════════════════════════════════════════
 * act1_perf_lite.js — 1막 본편 다크엔진 경량화 패스 (PR #904 아덴 외성 v2 기법의 1막 전 구역 일반화)
 *
 *  박지훈 님 영구 원칙: "경량화 한다고 퀄리티가 줄어들면 안된다"
 *    → 화질·조명·그림자 해상도는 그대로. 숨은 낭비(과도한 2K VRAM · 정지 프레임의 중복 그림자 패스)만 걷어낸다.
 *
 *  단일 진입점 — act1.html 이 이 ES 모듈을 1줄로 불러오면 아래 훅이 자동으로 설치된다(구역 모듈 0줄 수정):
 *     · three r169 의 WebGLRenderer.render 는 인스턴스 속성(this.render=…)이라 프로토타입 패치 불가
 *       → Act1World / __A1EXT 가 들고 있는 실제 렌더러를 400ms 폴링으로 발견해 adopt() 로 감싼다.
 *     · GLTFLoader.load 는 클래스 프로토타입 메서드 → 정적 import 로 즉시 훅(로드 레이스 0).
 *   ① GLB 임베드 2K 텍스처 다운스케일   — r169 GLTFLoader(어드온) · r147 GLTFLoader(주인공 리그)
 *        · 2048² → 1024²(기본) / 소형 소품(등대·간판·깃발대) 2048² → 512²   · 1024² 이하는 그대로 둔다(업스케일 0)
 *        · 실루엣·노멀이 원본 텍스처를 그대로 쓰는 재질은 그대로 유지, 교체한 원본 Texture 는 즉시 dispose()
 *        · anisotropy 는 4 로 균형(모바일 GPU 대역폭), 색공간(sRGB/선형)·wrap·flipY·필터·밉맵 승계
 *   ② 그림자 맵 2프레임 갱신            — 마을·사냥터·가도·여관 r169 렌더러 adopt() 래퍼에서 shadowMap.autoUpdate=false 로 전환
 *        · 프레임 카운터 홀수 프레임만 shadowMap.needsUpdate = true  → 해상도·품질 그대로, 정지 시 그림자 패스 절반
 *        · 외부 코드가 needsUpdate=true 를 직접 세운 프레임(존 첫 프레임 · 조명 변경)은 그대로 존중
 *   ③ VRAM 계측 훅                      — renderer.info(호출·삼각형·지오메트리·텍스처·프로그램) 프레임 링버퍼
 *        · 씬 텍스처 VRAM 추정(이미지 w×h×4×1.334, uuid 중복 제거) · 다운스케일 전/후 통계
 *
 *  제어(URL 쿼리 · QA 전/후 비교용):
 *    ?a1perf=0          경량화만 끔(계측은 유지) → '전' 기준선
 *    ?a1perftex=0       텍스처 다운스케일만 끔
 *    ?a1perfshadow=N    그림자 갱신 주기(N프레임마다 · 기본 2 · 1=매 프레임 종전 동작 · 0=끔)
 *    ?a1perfcap=1024    기본 텍스처 상한(px) · ?a1perfsmall=512 소형 소품 상한
 *
 *  모듈 파일 격리 — 기존 구역 모듈(마을·사냥터·던전·가도·여관·수로·오두막·촌장집) 0줄 수정.
 * ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from '../../vendor/three/three.module.min.js';
import { GLTFLoader as GLTFLoaderAddon } from '../../vendor/three/addons/loaders/GLTFLoader.js';

export const MODULE_ID = 'act1_perf_lite';
export const MODULE_VERSION = '1.1.0';

function readQS() {
  try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(''); }
}
const QS = readQS();
function numParam(k, d) { const v = parseFloat(QS.get(k)); return Number.isFinite(v) ? v : d; }

export const PERF_CFG = {
  enabled: QS.get('a1perf') !== '0',                 // 마스터 스위치(a1perf=0 → 계측 전용 '전' 기준선)
  tex: QS.get('a1perftex') !== '0',                  // ① GLB 텍스처 다운스케일
  texCap: Math.max(256, Math.round(numParam('a1perfcap', 1024))),
  smallCap: Math.max(128, Math.round(numParam('a1perfsmall', 512))),
  shadowEvery: Math.max(0, Math.round(numParam('a1perfshadow', 2))),   // ② 그림자 갱신 주기(프레임)
  ringMax: 180
};

/* ── ① 텍스처 예산 ─────────────────────────────────────────────────────────── */
const TEX_SLOTS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'specularMap', 'lightMap', 'displacementMap', 'envMap'];
const SMALL_PROP_RE = /(lantern|lamp[-_]?post|signpost|sign[-_]?post|banner[-_]?stand|inn[-_]?sign)/i;

const texStat = {
  seen: 0, source: 0, downscaled: 0, small: 0,
  srcBytes: 0, capBytes: 0,
  byFile: {}   // 파일별 { downscaled, source, srcMB, capMB, files[] }
};

function texBytes(w, h) { return w * h * 4 * 1.334; }   // RGBA8888 + 밉맵 1/3
function imgDims(t) { const im = t && t.image; return im ? [(im.width || 0), (im.height || 0)] : [0, 0]; }

/** 임베드 텍스처 한 장을 상한(cap) 이하로 고해상도 캔버스 리샘플(퀄리티 유지 · 다운스케일만) */
function downscaleTexture(tex, cap, NS) {
  /* NS — 그 텍스처를 실제로 그리는 렌더러의 THREE 네임스페이스(r169 모듈 또는 r147 전역).
     r147 은 colorSpace 대신 encoding 을 읽으므로 반드시 원본 로더의 THREE 로 만든다. */
  const T = NS || THREE;
  const img = tex.image; const w = img.width || 0, h = img.height || 0;
  const s = Math.min(1, cap / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cw, ch);
  const nt = new T.CanvasTexture(cv);
  nt.name = (tex.name || 'glb_tex') + '_' + cw;
  nt.flipY = tex.flipY;
  nt.wrapS = tex.wrapS; nt.wrapT = tex.wrapT;
  nt.magFilter = tex.magFilter; nt.minFilter = tex.minFilter;
  nt.format = tex.format; nt.type = tex.type;
  /* UV channel · 변환 · 밉맵 설정 보존 (P1 — 이전에 빠져 있던 속성) */
  nt.channel = (typeof tex.channel === 'number') ? tex.channel : 0;
  nt.matrixAutoUpdate = (tex.matrixAutoUpdate !== false);
  nt.generateMipmaps = (tex.generateMipmaps !== false);
  nt.premultiplyAlpha = tex.premultiplyAlpha;
  nt.unpackAlignment = tex.unpackAlignment;
  if ('encoding' in tex && !('colorSpace' in tex)) nt.encoding = tex.encoding;   /* r147 */
  else nt.colorSpace = tex.colorSpace;                                            /* r152+ */
  if (tex.offset && nt.offset) { nt.offset.copy(tex.offset); nt.repeat.copy(tex.repeat); nt.center.copy(tex.center); nt.rotation = tex.rotation; }
  if (tex.matrix && nt.matrix) { try { nt.matrix.copy(tex.matrix); } catch (e) {} }
  nt.anisotropy = Math.min(4, tex.anisotropy || 1);
  nt.needsUpdate = true;
  return nt;
}

function capForUrl(url) {
  if (SMALL_PROP_RE.test(url)) return Math.min(PERF_CFG.smallCap, PERF_CFG.texCap);
  return PERF_CFG.texCap;
}

/** GLTF 로드 완료 직후 — 재질의 모든 텍스처 슬롯을 훑어 상한 초과분만 다운스케일
 *  P1 수정(2026-12-29): 예전에는 텍스처가 여러 슬롯/재질에 공유되면 첫 슬롯만 교체하고 원본을 바로 dispose 해
 *  나머지 참조가 파괴된 원본을 계속 가리켰다(실제 VRAM 26.7MB vs 집계 5.3MB).
 *  → ① 모든 재질의 모든 슬롯을 먼저 훑어 원본→대체 texture 매핑 테이블을 만들고
 *    ② 모든 참조를 대체로 교체 완료한 뒤
 *    ③ 원본은 정확히 1회만 dispose 한다. */
function optimizeGltfTextures(gltf, url, NS) {
  if (!PERF_CFG.enabled || !PERF_CFG.tex || !gltf) return;
  const cap = capForUrl(String(url || ''));
  const fileKey = String(url || '').split('/').pop().split('?')[0];
  const rec = texStat.byFile[fileKey] || (texStat.byFile[fileKey] = { downscaled: 0, source: 0, srcMB: 0, capMB: 0, cap });
  const roots = [];
  if (gltf.scene) roots.push(gltf.scene);
  if (Array.isArray(gltf.scenes)) for (const s of gltf.scenes) if (s && s !== gltf.scene) roots.push(s);
  /* ① 재질 수집(중복 제거) */
  const mats = [];
  const matSet = new Set();
  const collect = (o) => {
    if (!o || !o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) { if (m && !matSet.has(m)) { matSet.add(m); mats.push(m); } }
  };
  for (const r of roots) { try { r.traverse(collect); } catch (e) { /* noop */ } }
  /* ② 고유 텍스처마다 원본→대체 매핑 1개 — 공유 참조가 몇 개든 1회만 다운스케일 */
  const texList = [];
  const texSet = new Set();
  for (const m of mats) {
    for (const slot of TEX_SLOTS) {
      const t = m[slot];
      if (!t || !t.isTexture || texSet.has(t)) continue;
      texSet.add(t); texList.push(t);
    }
  }
  const texMap = new Map();
  for (const t of texList) {
    const [w, h] = imgDims(t);
    if (!w || !h) continue;
    texStat.source += 1; rec.source += 1;
    const srcB = texBytes(w, h);
    if (Math.max(w, h) > cap) {
      try {
        const nt = downscaleTexture(t, cap, NS);
        texMap.set(t, nt);
        const [nw, nh] = imgDims(nt);
        const capB = texBytes(nw, nh);
        texStat.downscaled += 1; rec.downscaled += 1;
        if (cap <= 512) texStat.small += 1;
        texStat.srcBytes += srcB; rec.srcMB += srcB;
        texStat.capBytes += capB; rec.capMB += capB;
      } catch (e) {
        /* 다운스케일 실패 — 원본 유지 */
        texStat.srcBytes += srcB; texStat.capBytes += srcB; rec.srcMB += srcB; rec.capMB += srcB;
      }
    } else {
      texStat.srcBytes += srcB; texStat.capBytes += srcB; rec.srcMB += srcB; rec.capMB += srcB;
      if ((t.anisotropy || 1) > 4) t.anisotropy = 4;   // anisotropy 균형 — 4 초과 상향 금지
    }
  }
  if (!texMap.size) return;
  /* ③ 모든 참조(슬롯·재질·공유 인스턴스 전부)를 대체 texture 로 교체 */
  const touchedMats = new Set();
  for (const m of mats) {
    let touched = false;
    for (const slot of TEX_SLOTS) {
      const t = m[slot];
      if (t && texMap.has(t)) { m[slot] = texMap.get(t); touched = true; }
    }
    if (touched) touchedMats.add(m);
  }
  for (const m of touchedMats) m.needsUpdate = true;
  /* ④ 모든 참조 교체 완료 후 — 원본은 정확히 1회만 dispose */
  for (const [orig] of texMap) { try { orig.dispose(); } catch (e) { /* noop */ } }
}

/* ── ①b GL 드로우 카운터(선택) ────────────────────────────────────────────────
 *  three r169 의 renderer.info.render 는 그림자 패스(mt.render) 뒤에 reset 되므로(shadow → info.reset → main)
 *  그림자 맵 드로우가 info 에 안 잡힌다. 그림자 패스 비용까지 정직하게 세려고 gl.draw* 를 직접 센다.
 *  기본 OFF — QA 가 Act1PerfLite.enableGLCount(true) 를 부를 때만 프로토타입을 감싼다(평상시 오버헤드 0). */
const GL = { enabled: false, installed: false, calls: 0, tris: 0 };
function installGLCount() {
  if (GL.installed) return;
  GL.installed = true;
  const protos = [];
  try { if (typeof WebGL2RenderingContext !== 'undefined') protos.push(WebGL2RenderingContext.prototype); } catch (e) {}
  try { if (typeof WebGLRenderingContext !== 'undefined') protos.push(WebGLRenderingContext.prototype); } catch (e) {}
  const wrap = (proto, name, fn) => {
    const orig = proto[name]; if (typeof orig !== 'function') return;
    proto[name] = function () {
      if (GL.enabled) { try { fn(arguments); } catch (e) {} }
      return orig.apply(this, arguments);
    };
  };
  for (const proto of protos) {
    wrap(proto, 'drawElements', (a) => { GL.calls += 1; GL.tris += (a[1] | 0) / 3; });
    wrap(proto, 'drawArrays', (a) => { GL.calls += 1; GL.tris += (a[2] | 0) / 3; });
    wrap(proto, 'drawElementsInstanced', (a) => { GL.calls += 1; GL.tris += ((a[1] | 0) * (a[4] | 0)) / 3; });
    wrap(proto, 'drawArraysInstanced', (a) => { GL.calls += 1; GL.tris += ((a[2] | 0) * (a[3] | 0)) / 3; });
    wrap(proto, 'drawRangeElements', (a) => { GL.calls += 1; GL.tris += (a[4] | 0) / 3; });
  }
}

/* ── ② 렌더러 계측 + 그림자 2프레임 갱신 ──────────────────────────────────────
 *  three r169 WebGLRenderer.render 는 프로토타입이 아니라 인스턴스 속성(this.render = function…)이라
 *  프로토타입 패치가 닿지 않는다 → Act1World / __A1EXT 가 들고 있는 실제 렌더러를 adopt() 로 감싼다. */
const RENDERERS = [];   // { renderer, tags:[], canvasId, count, shadowPassed, shadowSkipped, shadowFrame, frames:[], programsMax, lastScene }
function canvasKeyOf(r) {
  const c = r && r.domElement;
  if (!c) return 'none';
  const p = c.parentElement;
  return (p && p.id) ? p.id : (c.className || 'canvas');
}

function wrapRenderer(renderer, tag) {
  if (!renderer || typeof renderer.render !== 'function') return null;
  let rec = RENDERERS.find((x) => x.renderer === renderer);
  if (rec) { if (tag && rec.tags.indexOf(tag) < 0) rec.tags.push(tag); return rec; }
  rec = { renderer, tags: tag ? [tag] : [], canvasId: canvasKeyOf(renderer), count: 0, shadowPassed: 0, shadowSkipped: 0, shadowFrame: 0, frames: [], programsMax: 0, firstAt: performance.now(), lastAt: 0, lastScene: null, lastCamera: null,
    /* P1 — enabled=false / shadowEvery<2 로 되돌릴 때 복구할 원래 autoUpdate 값 */
    shadowAutoOrig: (renderer.shadowMap && typeof renderer.shadowMap.autoUpdate === 'boolean') ? renderer.shadowMap.autoUpdate : true };
  const origRender = renderer.render;
  renderer.render = function a1plRender(scene, camera) {
    const sm = this.shadowMap;
    let shadowWanted = false;
    const every = PERF_CFG.shadowEvery;
    if (PERF_CFG.enabled && every >= 2 && sm && sm.enabled) {
      /* 처음 보는 렌더러 → 자동 갱신을 끄고, 우리가 정한 주기로 needsUpdate 를 세운다 (해상도·타입·light.shadow 전부 불변) */
      if (sm.autoUpdate) { sm.autoUpdate = false; sm.needsUpdate = true; rec.shadowFrame = 0; }
      if (sm.needsUpdate) shadowWanted = true;   /* 외부 요청(존 첫 프레임·조명 변경) 존중 */
      else {
        rec.shadowFrame += 1;
        sm.needsUpdate = (rec.shadowFrame % every) === 0;
        shadowWanted = sm.needsUpdate;
      }
    } else {
      /* 경량화 해제(enabled=false · shadowEvery<2) → 원래 shadowMap.autoUpdate 값으로 복구 */
      if (sm && sm.autoUpdate !== rec.shadowAutoOrig) sm.autoUpdate = rec.shadowAutoOrig;
      if (sm && sm.autoUpdate) sm.needsUpdate = true;
    }
    const t0 = performance.now();
    if (GL.enabled) { GL.calls = 0; GL.tris = 0; }
    const ret = origRender.apply(this, arguments);
    const dt = performance.now() - t0;
    /* 실제로 그림자 맵이 갱신됐는가 — three 는 그림자 패스를 돌린 뒤에만 needsUpdate 를 false 로 내린다
       (그림자 캐스터가 없는 씬은 lights.length===0 에서 조기 반환 → needsUpdate 가 true 로 남는다) */
    let shadowPass = false;
    if (sm && sm.enabled) {
      shadowPass = (shadowWanted || !PERF_CFG.enabled) && sm.needsUpdate === false;
      if (shadowPass) rec.shadowPassed += 1;
      else if (PERF_CFG.enabled && every >= 2) rec.shadowSkipped += 1;
    }
    const glCalls = GL.enabled ? GL.calls : -1, glTris = GL.enabled ? Math.round(GL.tris) : -1;
    const info = this.info;
    if (info) {
      rec.count += 1;
      if (info.programs && info.programs.length > rec.programsMax) rec.programsMax = info.programs.length;
      const fr = {
        n: rec.count, t: Math.round(performance.now()), ms: +dt.toFixed(2),
        calls: info.render.calls, tris: info.render.triangles, points: info.render.points, lines: info.render.lines,
        geos: info.memory.geometries, tex: info.memory.textures, programs: info.programs ? info.programs.length : 0,
        shadow: shadowPass ? 1 : 0, shadowAuto: sm ? !!sm.autoUpdate : null, shadowEnabled: sm ? !!sm.enabled : null,
        glCalls, glTris
      };
      rec.lastScene = scene; rec.lastCamera = camera;
      rec.frames.push(fr);
      if (rec.frames.length > PERF_CFG.ringMax) rec.frames.shift();
      rec.lastAt = performance.now();
    }
    return ret;
  };
  renderer.__a1plWrapped = true;
  RENDERERS.push(rec);
  return rec;
}

/** 알려진 렌더러를 훑어 새로 생긴 것만 감싼다 — 구역 모듈 0줄 수정으로 마을·사냥터·가도·던전·여관·수로 전부 자동 적용 */
function scanRenderers() {
  const got = [];
  try {
    const W = window.Act1World;
    if (W) {
      const town = W.village && W.village.town;
      const vr = town && town.getRenderer && town.getRenderer();
      if (vr && !vr.__a1plWrapped) got.push(wrapRenderer(vr, 'village'));
      if (W.renderer && !W.renderer.__a1plWrapped) got.push(wrapRenderer(W.renderer, 'overlay147'));
    }
  } catch (e) { /* noop */ }
  try {
    const E = window.__A1EXT;
    if (E) {
      const er = E.east && E.east.ctl && E.east.ctl.getRenderer && E.east.ctl.getRenderer();
      if (er && !er.__a1plWrapped) got.push(wrapRenderer(er, 'east'));
      const rr = E.road && E.road.ctl && E.road.ctl.getRenderer && E.road.ctl.getRenderer();
      if (rr && !rr.__a1plWrapped) got.push(wrapRenderer(rr, 'road'));
      const ir = E.interior && E.interior.renderer;
      if (ir && !ir.__a1plWrapped) got.push(wrapRenderer(ir, 'interior'));
    }
  } catch (e) { /* noop */ }
  /* r147 전역 렌더러(가방 3D 미리보기 등)는 화면 밖 — 계측 제외 */
  return got.filter(Boolean);
}
let scanTimer = 0;
function startScan() {
  if (scanTimer) return;
  scanRenderers();
  scanTimer = setInterval(scanRenderers, 400);
}

/* ── ③ 씬 텍스처 VRAM 추정 (PR #904 textureVramMB 와 같은 공식) ─────────────── */
export function textureVram(scene) {
  const seen = new Set(); let bytes = 0, count = 0, hi2k = 0; const dims = {};
  const visitMat = (m) => {
    if (!m) return;
    for (const slot of TEX_SLOTS) {
      const t = m[slot]; if (!t || !t.isTexture || seen.has(t.uuid)) continue;
      seen.add(t.uuid);
      const [w, h] = imgDims(t);
      if (w && h) { bytes += texBytes(w, h); count += 1; if (Math.max(w, h) >= 2048) hi2k += 1; const k = w + 'x' + h; dims[k] = (dims[k] || 0) + 1; }
    }
  };
  if (scene) {
    try {
      const walk = (o) => {
        if (!o || o.visible === false) return;   /* 비활성 구역(보이지 않는 그룹) 제외 — 실제 화면에 올라가는 텍스처만 */
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) visitMat(m);
        }
        const ch = o.children;
        if (ch) for (let i = 0; i < ch.length; i++) walk(ch[i]);
      };
      walk(scene);
    } catch (e) { /* noop */ }
  }
  return { textures: count, mb: +(bytes / 1048576).toFixed(1), over2k: hi2k, dims };
}

/* ── GLTFLoader 훅 — 어드온(r169)과 주인공 리그(r147 전역 THREE) 양쪽 ───────── */
function hookGltfLoader(LoaderClass, NS) {
  if (!LoaderClass || !LoaderClass.prototype || LoaderClass.prototype.__a1plGltf) return false;
  const proto = LoaderClass.prototype;
  const origLoad = proto.load;
  proto.load = function a1plLoad(url, onLoad, onProgress, onError) {
    const wrap = typeof onLoad === 'function'
      ? function (gltf) { try { optimizeGltfTextures(gltf, url, NS); } catch (e) { /* noop */ } return onLoad(gltf); }
      : onLoad;
    return origLoad.call(this, url, wrap, onProgress, onError);
  };
  proto.__a1plGltf = true;
  return true;
}

/* ── 설치 ─────────────────────────────────────────────────────────────────── */
const hooked = { renderHook: 'adopt(poll)', gltf169: false, gltf147: false, threeRev: THREE.REVISION };
/* 어드온 GLTFLoader(r169 · 마을·사냥터·가도·던전 GLB) — 정적 import 로 모듈 평가 시점에 즉시 훅(로드 레이스 0)
 *  같은 모듈 URL 을 구역 모듈들이 동적 import 하므로 프로토타입 훅이 모든 로더 인스턴스에 적용된다. */
try { hooked.gltf169 = hookGltfLoader(GLTFLoaderAddon, THREE); } catch (e) { /* noop */ }
/* r147 레거시 전역(act1.html vendor/viewer-apose) — 주인공·머리·무기·방패 GLB 텍스처 */
try {
  const T147 = (typeof window !== 'undefined') ? window.THREE : null;
  if (T147 && T147.GLTFLoader) hooked.gltf147 = hookGltfLoader(T147.GLTFLoader, T147);
} catch (e) { /* noop */ }
startScan();

/* ── 공개 API (QA · 콘솔) ─────────────────────────────────────────────────── */
function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }
function frameSummary(frames, opts) {
  const o = opts || {};
  let list = frames.slice();
  if (o.lastN && list.length > o.lastN) list = list.slice(-o.lastN);
  if (o.since) list = list.filter((f) => f.n > o.since);
  if (!list.length) return null;
  const calls = avg(list.map((f) => f.calls));
  const tris = avg(list.map((f) => f.tris));
  const ms = avg(list.map((f) => f.ms));
  const shadowFrames = list.filter((f) => f.shadow).length;
  const glList = list.filter((f) => f.glCalls >= 0);
  const gl = glList.length ? { calls: +(avg(glList.map((f) => f.glCalls)).toFixed(1)), tris: Math.round(avg(glList.map((f) => f.glTris))), callsMin: Math.min.apply(null, glList.map((f) => f.glCalls)), callsMax: Math.max.apply(null, glList.map((f) => f.glCalls)) } : null;
  return {
    frames: list.length, calls: +calls.toFixed(1), tris: Math.round(tris), ms: +ms.toFixed(2), gl,
    callsMin: Math.min.apply(null, list.map((f) => f.calls)), callsMax: Math.max.apply(null, list.map((f) => f.calls)),
    trisMin: Math.min.apply(null, list.map((f) => f.tris)), trisMax: Math.max.apply(null, list.map((f) => f.tris)),
    shadowFrames, shadowRatio: +(shadowFrames / list.length).toFixed(3),
    programs: list[list.length - 1].programs, geos: list[list.length - 1].geos, tex: list[list.length - 1].tex,
    lastN: list[list.length - 1].n
  };
}

const api = {
  moduleId: MODULE_ID, version: MODULE_VERSION, cfg: PERF_CFG,
  hooked: hooked,
  renderers() {
    return RENDERERS.map((r) => ({
      canvasId: r.canvasId, tags: r.tags.slice(), count: r.count, shadowPassed: r.shadowPassed, shadowSkipped: r.shadowSkipped,
      programsMax: r.programsMax, hasScene: !!r.lastScene, lastAt: r.lastAt,
      shadowAuto: r.renderer && r.renderer.shadowMap ? r.renderer.shadowMap.autoUpdate : null,
      shadowEnabled: r.renderer && r.renderer.shadowMap ? r.renderer.shadowMap.enabled : null,
      last: r.frames.length ? r.frames[r.frames.length - 1] : null
    }));
  },
  /** renderer(또는 canvasId) 의 최근 프레임 요약 — opts.lastN / opts.since */
  frames(key, opts) {
    const rec = (typeof key === 'string') ? RENDERERS.find((r) => r.canvasId === key || r.tags.indexOf(key) >= 0) : RENDERERS.find((r) => r.renderer === key);
    if (!rec) return null;
    const out = frameSummary(rec.frames, opts);
    if (out) { out.canvasId = rec.canvasId; out.tags = rec.tags.slice(); }
    return out;
  },
  /** 렌더러를 직접 등록(QA·미래 구역용) */
  adopt(renderer, tag) { return !!wrapRenderer(renderer, tag); },
  /** 마스터 스위치 on/off — off 면 다음 render 부터 shadowMap.autoUpdate 를 원래 값으로 복구한다 */
  setEnabled(on) { PERF_CFG.enabled = !!on; return PERF_CFG.enabled; },
  /** QA — 텍스처 다운스케일 단일 진입점(원본→대체 매핑·1회 dispose 검증용) */
  optimizeGltfTextures(gltf, url, NS) { try { optimizeGltfTextures(gltf, url, NS); return true; } catch (e) { return false; } },
  scan() { return scanRenderers().length; },
  resetFrames() { for (const r of RENDERERS) r.frames.length = 0; return true; },
  /** GL draw* 직접 카운터 on/off (그림자 패스 포함 전체 드로우콜·삼각형) */
  enableGLCount(on) { installGLCount(); GL.enabled = !!on; return GL.enabled; },
  /** 씬 텍스처 VRAM 추정(이 모듈·QA 공용) */
  textureVram,
  /** 텍스처 다운스케일 누계(전/후 비교) */
  texStats() {
    const byFile = {};
    for (const k of Object.keys(texStat.byFile)) {
      const r = texStat.byFile[k];
      byFile[k] = { downscaled: r.downscaled, source: r.source, srcMB: +(r.srcMB / 1048576).toFixed(1), capMB: +(r.capMB / 1048576).toFixed(1), cap: r.cap };
    }
    return {
      source: texStat.source, downscaled: texStat.downscaled, small512: texStat.small,
      srcMB: +(texStat.srcBytes / 1048576).toFixed(1), capMB: +(texStat.capBytes / 1048576).toFixed(1),
      savedMB: +((texStat.srcBytes - texStat.capBytes) / 1048576).toFixed(1), byFile
    };
  },
  /** 활성 렌더러(가장 최근에 render 한 것)의 프레임 요약 */
  current(opts) {
    let best = null;
    for (const r of RENDERERS) if (!best || r.lastAt > best.lastAt) best = r;
    return best ? api.frames(best.renderer, opts) : null;
  },
  /** 특정 렌더러(태그 또는 canvasId)의 마지막 렌더 씬 텍스처 VRAM */
  vramOf(key) {
    const rec = (typeof key === 'string') ? RENDERERS.find((r) => r.canvasId === key || r.tags.indexOf(key) >= 0) : RENDERERS.find((r) => r.renderer === key);
    return rec ? textureVram(rec.lastScene) : null;
  },
  /** 활성 씬 VRAM — 마지막으로 render 한 씬 기준 */
  currentVram() {
    let best = null;
    for (const r of RENDERERS) if (!best || r.lastAt > best.lastAt) best = r;
    return best ? textureVram(best.lastScene) : null;
  },
  report() {
    return {
      moduleId: MODULE_ID, version: MODULE_VERSION, cfg: Object.assign({}, PERF_CFG), hooked: api.hooked,
      renderers: api.renderers(), tex: api.texStats(), currentVram: api.currentVram()
    };
  }
};

if (typeof window !== 'undefined') window.Act1PerfLite = api;

export default api;
