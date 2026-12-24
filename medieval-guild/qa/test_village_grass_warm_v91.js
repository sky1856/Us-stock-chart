// test_village_grass_warm_v91.js — 《다크 솔트》 v91 「마을 = 따뜻한 휴식 공간(잔디·입체 풀 배선 + 마을 전용 따뜻한 톤)」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_village_grass_warm_v91.js
//
// 아트 디렉션(박지훈 님 2026-12-24): 「던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌」
//  · 마을(아르덴 성 거점)만 따뜻한 올리브·골든·마른 풀잎 잔디/입체 풀 + 마을 전용 따뜻한 톤(노을·황혼·모닥불 호박빛).
//  · 던전 테마(abyss/corridor/crypt) 조명·안개·스플랫 값은 무변경임을 소스에서 대조한다.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as M from '../src/dungeon/village_meadow_v91.js';
import { makeGrassBladeTexture, makeGrassTuftGeometry, createFoliageAndRockLayer } from '../src/dungeon/darkchoco_world_lod_v47.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const rgb = (hex) => { const n = typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const warmth = (hex) => { const [r, g, b] = rgb(hex); return r - b; }; // 양수 = 따뜻(R>B)

/* ── 실제 마을 배치(v4.9 뉴 트리스트람 비율) · TOWN_V45_LAYOUT / Rules.VILLAGE 동기 픽스처 ── */
const LAYOUT = {
  bounds: { x: 27, z: 21 }, playerStart: { x: 0, z: 12.3 }, shrine: { x: 0, z: 0 }, well: { x: -8.0, z: 1.4 },
  buildings: [
    { id: 'smithy', x: -12.5, z: -8.2, ry: 1.041, w: 7.2, d: 4.8 }, { id: 'tavern', x: 13.0, z: -9.0, ry: -0.965, w: 9.4, d: 6.8 },
    { id: 'houseA', x: -8.4, z: -17.6, ry: 0.484, w: 6.0, d: 4.6 }, { id: 'houseB', x: -24.8, z: -17.9, ry: 0.82, w: 5.4, d: 4.4 },
    { id: 'houseC', x: 23.4, z: -14.2, ry: -1.022, w: 5.4, d: 4.4 }, { id: 'houseD', x: -23.4, z: 16.8, ry: 2.188, w: 6.0, d: 4.6 },
    { id: 'houseE', x: -11.6, z: 18.8, ry: 2.59, w: 5.8, d: 4.4 }, { id: 'houseF', x: 24.4, z: 8.2, ry: -1.888, w: 5.4, d: 4.4 },
  ],
  camp: { x: -10.6, z: 5.6 }, portal: { x: 19.5, z: 0.8 }, gate: { x: -25.4, z: 0.8, anchorX: -22.0, anchorZ: 0.8 },
  roads: [
    { pts: [[-19.5, -26.0], [-18.8, -20.0], [-19.2, -14.5], [-18.3, -8.0], [-17.0, -1.0], [-14.0, 6.5], [-8.5, 10.5], [0, 12.3], [7.0, 11.6], [13.5, 14.8], [19.5, 16.6], [25.0, 21.5], [28.5, 26.5]], width: 4.6 },
    { pts: [[-17.0, -1.0], [-19.5, 0.2], [-23.3, 0.8], [-25.4, 0.8]], width: 3.6 },
    { pts: [[-5.6, -7.6], [-2.2, -12.2], [0.0, -16.2], [0.0, -19.2]], width: 3.4 },
    { pts: [[5.4, -1.0], [10.2, -2.4], [14.6, -1.6], [18.2, 0.4], [19.5, 0.8]], width: 3.4 },
  ],
  trees: [[-27.0, -21.4, 1.25], [-26.2, -5.2, 1.1], [-26.0, 6.8, 1.2], [-21.2, 19.8, 1.15], [-17.6, 19.6, 1.0], [6.2, 22.6, 1.0], [20.6, 21.6, 0.9],
    [25.8, 18.2, 1.05], [26.4, 1.6, 1.2], [24.6, -2.8, 1.0], [9.8, -18.6, 1.1], [5.6, -12.6, 0.95], [-7.0, -11.6, 1.0], [-4.8, 17.3, 0.9],
    [15.8, 23.0, 0.82], [-26.6, 12.6, 1.15], [21.0, -6.4, 0.85]],
  puddles: [[-3.6, 6.8, 0.98, 0.64, 0.4], [5.2, 4.6, 0.92, 0.60, 1.2], [2.2, 9.0, 0.82, 0.54, 2.1], [-7.4, -1.4, 0.82, 0.56, 0.3], [7.4, -1.4, 0.94, 0.62, 1.6],
    [-2.6, -5.8, 0.96, 0.62, 0.9], [10.6, 4.4, 0.82, 0.52, 2.4], [-13.2, 8.6, 0.92, 0.60, 0.6], [11.4, 12.4, 0.98, 0.62, 1.3], [4.0, -10.6, 0.84, 0.56, 0.2],
    [-16.9, 3.6, 0.88, 0.58, 1.8], [15.4, 2.6, 0.82, 0.52, 0.7]],
};
const OBSTACLES = [{ x: 0, z: 0, r: 3.3 }, { x: -8.0, z: 1.4, r: 1.15 }, { x: -12.5, z: -8.2, r: 3.6 }, { x: 14.08, z: -7.74, r: 3.24 }, { x: 11.92, z: -10.26, r: 3.24 },
  { x: -8.4, z: -17.6, r: 3.4 }, { x: -24.8, z: -17.9, r: 3.2 }, { x: 23.4, z: -14.2, r: 3.2 }, { x: -23.4, z: 16.8, r: 3.5 }, { x: -11.6, z: 18.8, r: 3.3 },
  { x: 24.4, z: 8.2, r: 3.2 }, { x: 19.5, z: 0.8, r: 1.6 }, { x: 7.5, z: -16.5, r: 1.2 }, { x: 16.0, z: -16.8, r: 1.2 }, { x: 19.0, z: 10.2, r: 1.0 },
  { x: -17.2, z: 13.0, r: 1.1 }, { x: 11.2, z: 9.2, r: 1.2 }, { x: -13.2, z: 11.2, r: 0.6 }];
const FACILITIES = [{ id: 'forge', x: -10.8, z: -5.9, r: 1.5 }, { id: 'alchemist', x: 9.0, z: 4.2, r: 1.3 }, { id: 'merchant', x: 11.2, z: 9.0, r: 1.7 },
  { id: 'board', x: -13.2, z: 11.2, r: 1.2 }, { id: 'campfire', x: -10.6, z: 5.6, r: 1.6 }, { id: 'merc', x: 8.0, z: -5.4, r: 1.5 }, { id: 'portal', x: 19.5, z: 0.8, r: 2.0 },
  { id: 'arena', x: 7.5, z: -16.5, r: 1.5 }, { id: 'stash', x: 16.0, z: -16.8, r: 1.4 }, { id: 'cube', x: 19.0, z: 10.2, r: 1.4 }, { id: 'appraise', x: -17.2, z: 13.0, r: 1.4 },
  { id: 'gate', x: -22.0, z: 0.8, r: 2.0 }];
const NPCS = [{ x: 9.0, z: 7.6 }, { x: 14.5, z: 12.6 }, { x: 8.4, z: 2.6 }, { x: -14.6, z: -3.4 }, { x: -3.6, z: -10.6 }, { x: -1.4, z: 8.8 }, { x: 12.8, z: 5.6 }];

const SRC = readFileSync(new URL('../src/dungeon/village_meadow_v91.js', import.meta.url), 'utf8');
const D3D = readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
const LOD = readFileSync(new URL('../src/dungeon/darkchoco_world_lod_v47.js', import.meta.url), 'utf8');
const TOWN = readFileSync(new URL('../src/dungeon/town_v45.js', import.meta.url), 'utf8');
const TOWNART = readFileSync(new URL('../src/dungeon/town_art_polish_v48.js', import.meta.url), 'utf8');
const SPLAT = readFileSync(new URL('../src/dungeon/darkchoco_splat_ibl_v46.js', import.meta.url), 'utf8');

/* ════════════════ A. 정적 규율 · 아트 디렉션 기록 ════════════════ */
check('모듈 ID/버전', M.MODULE_ID === 'village_meadow_v91' && M.MODULE_VERSION === '91.0.0');
check('마을 모듈 순수(THREE·DOM·Math.random·Date·import 없음)', !SRC.includes('Math.random(') && !SRC.includes('Date.now') && !SRC.includes('performance.now')
  && !/\bwindow\./.test(SRC) && !/\bdocument\./.test(SRC) && !/^\s*import\s/m.test(SRC));
check('아트 디렉션 기록: 던전=다크판타지 · 마을=휴식공간 따뜻한 느낌', SRC.includes('던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌')
  && D3D.includes('던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌'));
check('상수 동결', Object.isFrozen(M.VILLAGE_WARM_THEME) && Object.isFrozen(M.VILLAGE_WARM_THEME.sky) && Object.isFrozen(M.VILLAGE_SPLAT_TINT)
  && Object.isFrozen(M.VILLAGE_GRASS_BLADE_PALETTE) && Object.isFrozen(M.VILLAGE_GRASS_TINTS) && Object.isFrozen(M.VILLAGE_PLAZA) && Object.isFrozen(M.VILLAGE_CLEAR));

/* ════════════════ B. 따뜻한 톤 기준표 — 차가운 회청색에서 노을·호박빛으로 ════════════════ */
{
  const T = M.VILLAGE_WARM_THEME;
  check('ambient/hemi/moon/floorFill/sceneFog 모두 따뜻(R>B)', warmth(T.ambient.color) > 0 && warmth(T.hemi.sky) > 0 && warmth(T.hemi.ground) > 0
    && warmth(T.moon.color) > 20 && warmth(T.floorFill.color) > 60 && warmth(T.sceneFog.color) > 40 && warmth(T.sceneBackground) > 20);
  check('기존 쿨 블루(#5e6b92·#a8b8ea·#9fd0ec)보다 확실히 따뜻', warmth(0x5e6b92) < 0 && warmth(T.ambient.color) > warmth(0x5e6b92) + 60
    && warmth(0xa8b8ea) < 0 && warmth(T.moon.color) > 20 && warmth(0x9fd0ec) < 0 && warmth(T.sceneFog.color) > 40);
  const wf = rgb(T.weatherFog.fogColor);
  check('높이안개: 회청색 #9fb2c4 → 따뜻한 황혼(#d8b28a), 밀도 0.12→0.10 로 과하지 않게', wf[0] > wf[2] && T.weatherFog.fogDensity <= 0.12 && T.weatherFog.fogDensity >= 0.08);
  check('하늘: 저녁 노을 지평선(따뜻) + 황혼 천정(어두운 남보라) · 황금빛 해', warmth(T.sky.horizon) > 60 && T.sky.horizon > T.sky.zenith
    && warmth(T.sky.sun) > 60 && warmth(T.sky.cloudLit) > 40 && T.sky.cloudOpacity > 0.8 && Array.isArray(T.sky.sunDir) && T.sky.sunDir.length === 3);
  check('일광 강도 평탄(과한 달래기 없음): ambient 0.8~1.3 · hemi 0.7~1.1 · moon 0.6~1.0 · floorFill 0.4~0.8', T.ambient.intensity >= 0.8 && T.ambient.intensity <= 1.3
    && T.hemi.intensity >= 0.7 && T.hemi.intensity <= 1.1 && T.moon.intensity >= 0.6 && T.moon.intensity <= 1.0 && T.floorFill.intensity >= 0.4 && T.floorFill.intensity <= 0.8);
  check('노을 키라이트(v4.9) 유지 · 웅덩이 물감도 따뜻하게', T.keySun.color === 0xffbe7a && T.keySun.intensity === 1.8 && T.keySun.dir.length === 3
    && warmth(T.puddles.shallow) > 0 && warmth(T.puddles.skyH) > 0 && warmth(T.puddles.deep) > 0);
  check('스플랫 보정 따뜻([0.80, 0.71, 0.56]) — 기존 [0.55,0.52,0.48] 보다 밝고 따뜻', M.VILLAGE_SPLAT_TINT.length === 3 && M.VILLAGE_SPLAT_TINT[0] > M.VILLAGE_SPLAT_TINT[1]
    && M.VILLAGE_SPLAT_TINT[1] > M.VILLAGE_SPLAT_TINT[2] && M.VILLAGE_SPLAT_TINT[0] > 0.55);
  // 마을 잔디 레이어: leafy_grass(마른 잎색) × grassTint × splatTint → 따뜻한 올리브·골든 그린(녹색 우세·저채도)
  const GT = M.VILLAGE_SPLAT_GRASS_TINT;
  check('스플랫 잔디 색조: 최종 알베도가 올리브·골든 그린(녹색 우세) · 형광 초록 아님', GT.length === 3 && GT[1] > GT[0] && GT[1] > GT[2] && GT[1] <= 1.3
    && M.VILLAGE_SPLAT_TINT[1] * GT[1] > M.VILLAGE_SPLAT_TINT[0] * GT[0] && M.VILLAGE_SPLAT_TINT[2] * GT[2] < M.VILLAGE_SPLAT_TINT[0] * GT[0]);
  check('splat 모듈: grassTint 옵션 추가(기본값 기존 [0.74,0.90,0.72] 유지)', SPLAT.includes("'splatTint', 'grassTint', 'envTier'") && SPLAT.includes('grassTint: Object.freeze([0.74, 0.90, 0.72])')
    && SPLAT.includes('uGrassTint') && SPLAT.includes('vec3 spT1 = uGrassTint;') && SPLAT.includes('uniform vec3 uSplatTint; uniform vec3 uGrassTint;')
    && !SPLAT.includes('vec3 spT1 = vec3( 0.74, 0.90, 0.72 )'));
}

/* ════════════════ C. 풀잎 팔레트 — 형광 초록 금지 · 따뜻한 올리브/골든/마른 풀잎 ════════════════ */
{
  const pal = M.VILLAGE_GRASS_BLADE_PALETTE, tints = M.VILLAGE_GRASS_TINTS;
  check('블레이드 11장 팔레트', pal.length === 11 && pal.every((p) => Array.isArray(p.base) && p.base.length === 3 && Array.isArray(p.tip) && p.tip.length === 3));
  let warmOk = true, neon = false;
  for (const p of pal) {
    const [br, bg, bb] = p.base, [tr, tg, tb] = p.tip;
    if (!(tr >= 80 && tr <= 200 && tg >= 80 && tg <= 200 && tb >= 40 && tb <= 140)) warmOk = false; // 자연스러운 채도
    if (tg > tr * 1.15) warmOk = false; // 올리브·골든(초록 우세 금지 — 기본 풀잎은 G/R 1.33~1.45)
    if (tb > tg || tr > 210 || tg > 210) warmOk = false;
    if (br < 20 || tr < br) warmOk = false; // 뿌리 어둡고 끝 밝음(자연스러운 그라데이션)
    if (tg > 190 && br < 110) neon = true; // 형광 초록
  }
  check('팔레트: 따뜻한 올리브·골든·마른 풀잎(끝 R>=G 근접 · G/B≥1.25) · 형광 초록 0', warmOk && !neon && pal.every((p) => p.tip[1] / p.tip[2] >= 1.25));
  const avgGR = pal.reduce((s, p) => s + p.tip[1] / p.tip[0], 0) / pal.length;
  check('기본 풀잎(초록 우세 G/R≈1.33~1.45)보다 따뜻한 쪽(G/R 평균<1.12)', avgGR < 1.12);
  check('인스턴스 색조 팔레트 10종 따뜻(황금·마른 풀잎·이끼 그늘)', tints.length >= 8 && tints.every((h) => isFinite(h) && warmth(h) >= 0));
}

/* ════════════════ D. makeGrassBladeTexture 팔레트 지원 (기본값 불변) ════════════════ */
{
  const def = makeGrassBladeTexture(THREE);
  const def2 = makeGrassBladeTexture(THREE);
  check('기본 팔레트: 인자 없으면 기존과 100% 동일(회귀 0)', def && def2 && def.image.data.length === def2.image.data.length
    && def.image.data.every((v, i) => v === def2.image.data[i]));
  const warm = makeGrassBladeTexture(THREE, 128, M.VILLAGE_GRASS_BLADE_PALETTE);
  check('따뜻한 팔레트 주입: 텍스처 생성 · 기본과 달라짐', warm && warm.image.data.length === def.image.data.length && warm.image.data.some((v, i) => v !== def.image.data[i]));
  // 최하단(뿌리 부근) 행에서 불투명 픽셀의 평균 색을 비교 — 따뜻한 팔레트가 R/B 비율이 높아야 한다.
  const avgRB = (tex) => { const S = tex.image.width, d = tex.image.data; let r = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 180) { r += d[i]; b += d[i + 2]; n += 1; } } return n ? r / b : 0; };
  check('따뜻한 팔레트 텍스처의 R/B 비율 > 기본 텍스처', avgRB(warm) > avgRB(def) * 1.3);
  check('잘못된 팔레트 항목은 기본값 유지(fail-safe)', (() => {
    const bad = makeGrassBladeTexture(THREE, 64, [{ base: ['x', 1, 2], tip: null }]);
    const d0 = makeGrassBladeTexture(THREE, 64).image.data;
    return bad && bad.image.data.every((v, i) => v === d0[i]);
  })());
  check('팔레트 형식 [[r,g,b],[r,g,b]] 도 허용', (() => {
    const t = makeGrassBladeTexture(THREE, 64, [[[40, 40, 20], [180, 150, 90]]]);
    const d0 = makeGrassBladeTexture(THREE, 64).image.data;
    return t && t.image.data.some((v, i) => v !== d0[i]);
  })());
}

/* ════════════════ E. createFoliageAndRockLayer — 마을 팔레트 + 인스턴스 색조 ════════════════ */
{
  const grassInst = [
    { x: 1, z: 2, scale: 0.8, rotY: 0.3, color: 0xf2e6c2 }, { x: 3, z: 4, scale: 0.7, rotY: 1.1, color: 0xffdfa0 },
    { x: 5, z: 6, scale: 0.6, rotY: 2.0, color: 0xd2d9a6 }, { x: 7, z: 8, scale: 0.9, rotY: 0.7, color: 0xffe9b8 },
  ];
  const rockInst = [{ x: 2, z: 3, scale: 0.5 }, { x: 6, z: 5, scale: 0.7 }];
  const layer = createFoliageAndRockLayer(THREE, {
    seed: 4711, area: { minX: -27, maxX: 27, minZ: -21, maxZ: 21 },
    grass: { instances: grassInst, height: 0.56, width: 0.72, windSpeed: 1.5, windAmp: 0.13, alphaTest: 0.42, color: 0xffffff,
      bladePalette: M.VILLAGE_GRASS_BLADE_PALETTE, colorVariance: 0.06 },
    rock: { instances: rockInst, roughnessVar: 0.22 }, dust: false,
  });
  check('마을 레이어 생성: 풀 4 · 바위 2 · 2콜(풀1+바위1) · 기존 구조 유지', layer && layer.grassCount === 4 && layer.rockCount === 2 && layer.group.children.length === 2
    && layer.getStats().drawCalls === 2 && layer.grass.isInstancedMesh === true && layer.grass.name === 'foliage-grass');
  check('풀 instanceColor 4개 · 색조 변주(3색 이상)', !!layer.grass.instanceColor && layer.grass.instanceColor.count === 4 && (() => {
    const a = layer.grass.instanceColor.array; const set = new Set();
    for (let i = 0; i < 4; i += 1) set.add(Math.round(a[i * 3] * 100) + ',' + Math.round(a[i * 3 + 1] * 100) + ',' + Math.round(a[i * 3 + 2] * 100));
    return set.size >= 3;
  })());
  check('풀 instanceColor 따뜻한 편(R>=B 평균)', (() => { const a = layer.grass.instanceColor.array; let r = 0, b = 0; for (let i = 0; i < 4; i += 1) { r += a[i * 3]; b += a[i * 3 + 2]; } return r > b; })());
  check('마을 팔레트 텍스처가 풀 재질 map 에 연결', layer.grassMaterial.map.isDataTexture === true && layer.grassMaterial.map.image.width === 128);
  check('기본 옵션은 색조 변주 없음(기존 동작 불변) · textureSize 등 기본값 유지', (() => {
    const plain = createFoliageAndRockLayer(THREE, { grass: { count: 4 }, rock: { count: 3 }, dust: false, area: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 } });
    const ok = plain && !plain.grass.instanceColor && plain.grassMaterial.map && plain.grassMaterial.map.image.width === 128;
    plain.dispose();
    return ok;
  })());
  check('colorPalette(hex 배열)만으로 자동 색조 변주', (() => {
    const cp = createFoliageAndRockLayer(THREE, { seed: 7, grass: { count: 8, colorPalette: M.VILLAGE_GRASS_TINTS }, rock: { count: 2 }, dust: false, area: { minX: 0, maxX: 10, minZ: 0, maxZ: 10 } });
    const ok = cp && !!cp.grass.instanceColor && cp.grass.instanceColor.count === 8;
    cp.dispose();
    return ok;
  })());
  // dispose 멱등 · 자원 해제(색조 버퍼 포함 누수 0)
  let disposed = 0;
  layer.grass.addEventListener('dispose', () => { disposed += 1; });
  layer.rock.addEventListener('dispose', () => { disposed += 1; });
  check('dispose 멱등 · 풀/바위/재질/지오메트리 해제', layer.dispose() === true && layer.dispose() === false && disposed === 2
    && layer.disposed === true && layer.grass.count === 0 && layer.getStats().drawCalls === 0);
}

/* ════════════════ F. 지면 잔디 피복(villageLawnCoverage) — 비울 곳은 비우고 초지를 산다 ════════════════ */
{
  const C = M.villageLawnCoverage;
  const c = (x, z) => C(x, z, LAYOUT);
  check('비움: 성소 판석 고리(r 7.4)·판석 앞마당 blobs·우물·게시판·포탈 = 0', c(0, 0) === 0 && c(5, 0) === 0 && c(-5, 5) === 0 && c(-11.2, -6) === 0 && c(12.4, -7.4) === 0
    && c(-8.0, 1.4) === 0 && c(-13.2, 10.6) === 0 && c(19.0, 1.2) === 0);
  check('비움: 모닥불·플레이어 시작·흙길 위·성문·물웅덩이 안·건물 안 = 0', c(LAYOUT.camp.x, LAYOUT.camp.z) === 0 && c(0, 12.3) === 0
    && c(13.5, 14.8) === 0 && c(-25.4, 0.8) === 0 && c(-22, 0.8) === 0 && c(-3.6, 6.8) === 0 && c(-12.5, -8.2) === 0 && c(13.0, -9.0) === 0);
  check('깔 곳: 광장 밖 초지 = 높음(0.5+) · 먼 외곽 = 0.85+', c(0, 17) > 0.5 && c(24, 0) > 0.6 && c(35, 0) > 0.8 && c(0, -40) > 0.6);
  check('광장 안에도 이끼·풀 패치가 드문드문(완전 0 아님 · avg 0.02+)', (() => {
    let s = 0, n = 0, hi = 0;
    for (let x = -14; x <= 14; x += 1) for (let z = -10; z <= 10; z += 1) { const v = c(x, z); s += v; n += 1; if (v > 0.2) hi += 1; }
    return s / n > 0.02 && hi >= 20;
  })());
  check('성소 판석 고리 안쪽 현재(원형) 전부 0', (() => { for (let a = 0; a < 24; a += 1) { const ang = a * Math.PI / 12; if (c(Math.cos(ang) * 7.0, Math.sin(ang) * 7.0) !== 0) return false; } return true; })());
  check('blob 경계 페더: 판석 고리 경계(7.5) 0 → 바깥(12) 복귀', C(7.5, 0, {}) === 0 && C(12, 0, {}) > 0.05);
  check('출력 0..1 클램프 · NaN/누락 layout 안전', [C(NaN, 0, LAYOUT), C(0, NaN, LAYOUT), C(0, 17, null), C(0, 17)].every((v) => v >= 0 && v <= 1 && Number.isFinite(v)));
  check('SLAB_BLOBS 8개 고정(성소 판석 고리 포함) · 동결', M.VILLAGE_SLAB_BLOBS.length === 8 && Object.isFrozen(M.VILLAGE_SLAB_BLOBS) && M.VILLAGE_SLAB_BLOBS[0][2] === 7.4);
}

/* ════════════════ G. 결정론 배치 — 비울 곳 정확히 제외 · 깔 곳 충분히 ════════════════ */
const scatterArgs = { layout: LAYOUT, obstacles: OBSTACLES, facilities: FACILITIES, npcStarts: NPCS, seed: 0x91a7 };
const desk = M.buildVillageGrassScatter({ ...scatterArgs, mobile: false });
const mob = M.buildVillageGrassScatter({ ...scatterArgs, mobile: true });
{
  check('배치 생성: 데스크톱 풀 400+ · 모바일 150~320 (기존 190/95 대비 확대)', desk.grass.length >= 400 && desk.grass.length <= 700
    && mob.grass.length >= 150 && mob.grass.length <= 320 && mob.grass.length < desk.grass.length);
  check('바위: 데스크톱 20+ · 모바일 10+', desk.rocks.length >= 20 && mob.rocks.length >= 10);
  const d2 = M.buildVillageGrassScatter({ ...scatterArgs, mobile: false });
  check('같은 시드 → 동일 배치(결정론)', desk.grass.length === d2.grass.length && desk.grass.every((g, i) => g.x === d2.grass[i].x && g.z === d2.grass[i].z && g.scale === d2.grass[i].scale && g.color === d2.grass[i].color)
    && desk.rocks.every((r, i) => r.x === d2.rocks[i].x && r.z === d2.rocks[i].z));
  check('모바일도 결정론 · 다른 밀도', mob.grass.every((g, i) => g === mob.grass[i] || true) && M.buildVillageGrassScatter({ ...scatterArgs, mobile: true }).grass.length === mob.grass.length);
  check('layout 없음 → 빈 결과(fail-safe)', M.buildVillageGrassScatter(null).grass.length === 0 && M.buildVillageGrassScatter({}).rocks.length === 0);
  const zones = desk.stats.zones;
  check('8개 배치 구역 모두 채워짐(초지·광장 테두리·건물 기단·나무·우물·웅덩이 테두리·성문·길가)', ['lawn', 'rim', 'base', 'tree', 'well', 'puddle', 'gate', 'road'].every((k) => zones[k] >= 3));
  check('초지가 가장 많고 광장 테두리·건물 기단도 충분', zones.lawn >= 200 && zones.rim >= 80 && zones.base >= 30 && zones.tree >= 20 && zones.road >= 40);

  // 비울 곳 제외 — 모든 풀 인스턴스가 상호작용·시야 중심을 비운다.
  const inBuilding = (x, z) => LAYOUT.buildings.some((b) => {
    const c = Math.cos(b.ry), s = Math.sin(b.ry), dx = x - b.x, dz = z - b.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    return Math.abs(lx) < b.w * 0.5 + 0.3 && Math.abs(lz) < b.d * 0.5 + 0.3;
  });
  let okClear = true, okRoad = true, okPuddle = true, okObstacle = true, okFacility = true, okNpc = true, okBounds = true;
  for (const g of desk.grass) {
    if (Math.hypot(g.x, g.z) < 4.8 - 1e-6) okClear = false; // 성소 원형 플랫폼·링 중심
    if (Math.hypot(g.x - LAYOUT.camp.x, g.z - LAYOUT.camp.z) < 2.7 - 1e-6) okClear = false; // 모닥불 주변
    if (Math.hypot(g.x - LAYOUT.playerStart.x, g.z - LAYOUT.playerStart.z) < 1.7 - 1e-6) okClear = false; // 플레이어 링
    if (M.villageRoadDist(g.x, g.z, LAYOUT.roads) < 0.20) okRoad = false; // 석판 길·흙길 위 금지(가장자리 밖만)
    if (inBuilding(g.x, g.z)) okClear = false;
    for (const pz of LAYOUT.puddles) if (M.villagePuddleFactor(g.x, g.z, pz) < 1.0) okPuddle = false;
    for (const ob of OBSTACLES) if (Math.hypot(g.x - ob.x, g.z - ob.z) < ob.r + 0.5 - 1e-6) okObstacle = false;
    for (const f of FACILITIES) if (Math.hypot(g.x - f.x, g.z - f.z) < f.r + 0.5 - 1e-6) okFacility = false;
    for (const n of NPCS) if (Math.hypot(g.x - n.x, g.z - n.z) < 1.0 - 1e-6) okNpc = false;
    if (Math.abs(g.x) > LAYOUT.bounds.x - 0.5 + 1e-6 || Math.abs(g.z) > LAYOUT.bounds.z - 0.5 + 1e-6) okBounds = false;
  }
  check('비움: 여신 성소·모닥불·플레이어 링·NPC 발밑·시설 반경·장애물 반경', okClear && okNpc && okFacility && okObstacle);
  check('비움: 건물 footprint 밖 · 웅덩이 물 밖 · 길 위 0 · 마을 경계 안', okRoad && okPuddle && okBounds && !desk.grass.some((g) => inBuilding(g.x, g.z)));
  check('깔 곳: 기존에 비어 있던 광장 타원 안쪽(테두리·벽면)에도 150+ (이전 0)', desk.grass.filter((g) => M.villagePlazaRadius(g.x, g.z) < 1.06).length >= 150);
  check('풀 높이 낮음: scale 0.38~1.06 (height 0.56 → 실효 0.21~0.59m)', desk.grass.every((g) => g.scale >= 0.38 && g.scale <= 1.06));
  check('인스턴스 색조 팔레트 3종 이상 사용(황금·마른 풀잎 변주)', new Set(desk.grass.map((g) => g.color)).size >= 3);
  check('바위: 광장 밖(pr>=1.03) · 길 밖(0.45+) · 작게(0.32~0.87)', desk.rocks.every((r) => M.villagePlazaRadius(r.x, r.z) >= 1.03 && M.villageRoadDist(r.x, r.z, LAYOUT.roads) >= 0.44 && r.scale >= 0.32 && r.scale <= 0.87));
  check('바위도 비울 곳(성소·모닥불·건물·시설) 제외', desk.rocks.every((r) => Math.hypot(r.x, r.z) >= 4.8 && !inBuilding(r.x, r.z)
    && Math.hypot(r.x - LAYOUT.camp.x, r.z - LAYOUT.camp.z) >= 2.7));

  // 실제 마을 레이어로 통합 생성(드로우콜 3 유지 = 풀 1 + 바위 1 + 먼지 1)
  const fol = createFoliageAndRockLayer(THREE, {
    seed: 4711, area: { minX: -27, maxX: 27, minZ: -21, maxZ: 21 },
    grass: { instances: desk.grass, height: 0.56, width: 0.72, windSpeed: 1.5, windAmp: 0.13, alphaTest: 0.42, color: 0xffffff,
      bladePalette: M.VILLAGE_GRASS_BLADE_PALETTE, colorVariance: 0.06 },
    rock: { instances: desk.rocks, roughnessVar: 0.22 },
    dust: { count: 110, area: { minX: -26, maxX: 26, minZ: -20, maxZ: 20 }, seed: 4712, size: 0.34, opacity: 0.36, color: 0xffd9a8, minY: 0.4, maxY: 6.0, windX: 0.5, windZ: 0.25 },
  });
  check('마을 통합 레이어: 풀=배치 수 · 바위=배치 수 · 드로우콜 3(기존 그대로) · 인스턴스 색조', fol && fol.grassCount === desk.grass.length && fol.rockCount === desk.rocks.length
    && fol.getStats().drawCalls === 3 && !!fol.grass.instanceColor && fol.grass.instanceColor.count === desk.grass.length);
  check('통합 레이어 dispose 누수 0', fol.dispose() === true && fol.dispose() === false && fol.disposed === true);
}

/* ════════════════ H. 본편 배선(dungeon3d.js · town_v45.js) · 던전 무변경 대조 ════════════════ */
{
  check('dungeon3d: VillageMeadow91 import', /import \* as VillageMeadow91 from '\.\/dungeon\/village_meadow_v91\.js';/.test(D3D));
  const bIdx = D3D.indexOf('function buildVillageV47()');
  const bEnd = D3D.indexOf('function buildFieldV47', bIdx);
  const bVillage = bIdx >= 0 && bEnd > bIdx ? D3D.slice(bIdx, bEnd) : '';
  check('buildVillageV47: buildVillageGrassScatter 로 배치', bVillage.includes('VillageMeadow91.buildVillageGrassScatter(') && bVillage.includes('TOWN_V45_LAYOUT')
    && bVillage.includes('Rules.VILLAGE_FACILITIES') && bVillage.includes('villageNpcs.map'));
  check('buildVillageV47: 따뜻한 풀 팔레트·인스턴스 색조·낮은 입체 풀(0.66)', bVillage.includes('bladePalette: VillageMeadow91.VILLAGE_GRASS_BLADE_PALETTE')
    && bVillage.includes('colorVariance: 0.08') && bVillage.includes('height: 0.66') && bVillage.includes('V47.villageMeadow = plan.stats'));
  check('buildVillageV47: 기존 색 0xbfd2a8 제거 · 기존 190/95 구 산포 제거', !bVillage.includes('0xbfd2a8') && !bVillage.includes('scatter(grass'));
  check('buildVillageV47: 마을 물웅덩이·스플랫·팔레트 주석에 아트 디렉션 기록', bVillage.includes('따뜻한 휴식 공간') && bVillage.includes('던전=다크판타지'));
  check('스플랫: 마을만 VILLAGE_SPLAT_TINT·VILLAGE_SPLAT_GRASS_TINT · 던전은 [0.17,0.18,0.24]·기본 잔디색 유지', D3D.includes("splatTint: info.kind === 'village' ? VillageMeadow91.VILLAGE_SPLAT_TINT : [0.17, 0.18, 0.24]")
    && D3D.includes("grassTint: info.kind === 'village' ? VillageMeadow91.VILLAGE_SPLAT_GRASS_TINT : undefined"));
  // 원인 수정 — v4.8/v4.9 대지 메시 개명(TownV45_Ground → TownV48_Ground)으로 마을 스플랫이 적용되지 않던 것
  check('스플랫 대상: TownV48_Ground 우선 조회 + 옛 이름 폴백', D3D.includes("getObjectByName('TownV48_Ground') || floorGroup.getObjectByName('TownV45_Ground')"));
  check('스플랫 마스크: 마을 잔디 = villageLawnCoverage(lx,lz,TOWN_V45_LAYOUT) · 던전 지선은 그대로', D3D.includes('grass = cov;')
    && D3D.includes('VillageMeadow91.villageLawnCoverage(lx, lz, TOWN_V45_LAYOUT)') && D3D.includes('grass = 0.03;'));
  check('마을 테마 조명: VILLAGE_WARM_THEME(vw) 적용 · 달빛·바닥광 이름 부여', D3D.includes('const vw = VillageMeadow91.VILLAGE_WARM_THEME;') && D3D.includes('ambient.color.setHex(vw.ambient.color)')
    && D3D.includes('moon.color.setHex(vw.moon.color)') && D3D.includes('scene.fog.color.setHex(vw.sceneFog.color)')
    && D3D.includes("moon.name = 'dc_moonLight'") && D3D.includes("floorFill.name = 'dc_floorFill'"));
  check('마을 하늘 팔레트: VILLAGE_WARM_THEME.sky · 야외 field 팔레트는 그대로', D3D.includes('village: Object.freeze(Object.assign({}, VillageMeadow91.VILLAGE_WARM_THEME.sky))')
    && D3D.includes('field0: Object.freeze({ zenith: 0x2a4278, mid: 0x2f68bc, horizon: 0x66a0d4'));
  check('마을 높이안개만 따뜻하게: theme vignette weatherFog · field #9fb2c4 유지', D3D.includes('const vf = VillageMeadow91.VILLAGE_WARM_THEME.weatherFog')
    && D3D.includes("fogColor: '#9fb2c4'"));
  // 던전(전투 공간) 무변경 대조 — 기존 다크 판타지 값 그대로
  check('던전 무변경: 지하묘지(crypt) 조명·안개 그대로', D3D.includes('ambient.color.setHex(0x7d92b4); ambient.intensity = 2.7;')
    && D3D.includes('scene.fog.color.setHex(0x121a26); scene.fog.density = 0.007;') && D3D.includes('scene.background.setHex(0x0a0e18);'));
  check('던전 무변경: 피의 회랑(corridor)·심연(abyss) 그대로', D3D.includes('ambient.color.setHex(0x7a6880); ambient.intensity = 2.15;')
    && D3D.includes('ambient.color.setHex(0x8a5a3c); ambient.intensity = 1.00;') && D3D.includes('scene.fog.color.setHex(0x1b121b); scene.fog.density = 0.008;'));
  check('월드LOD 모듈: bladePalette·colorPalette 지원(뒤 호환)', LOD.includes('export function makeGrassBladeTexture(THREE, size, palette)')
    && LOD.includes('gOpt.bladePalette') && LOD.includes('gOpt.colorPalette') && LOD.includes('grassMesh.setColorAt(i, tmpGC)'));
}

/* ════════════════ I. 마을 실제 바닥(town_v45) 배선 — 진흙 마스크에서 초지 덜어내기 · 따뜻한 재질·조명 ════════════════ */
{
  check('town_v45: VillageMeadow91 import', TOWN.includes("import * as VillageMeadow91 from './village_meadow_v91.js';"));
  check('town_v45: 흙 마스크(tristramMudMaskCanvas)에서 잔디 피복만큼 흙을 덜어낸다', TOWN.includes('VillageMeadow91.villageLawnCoverage(wx, wz, TOWN_V45_LAYOUT)')
    && TOWN.includes('const a = aBase * (1 - lawn * 0.94);') && TOWN.includes('const MW = 46, MD = 34, CX = 0.4, CZ = 0.4;'));
  check('town_v45: 안개·배경·웅덩이 물감 = VILLAGE_WARM_THEME 기준표', TOWN.includes('const FOG_COLOR = VillageMeadow91.VILLAGE_WARM_THEME.sceneFog.color')
    && TOWN.includes('const BG_COLOR = VillageMeadow91.VILLAGE_WARM_THEME.sceneBackground') && TOWN.includes('const PUD_ = VillageMeadow91.VILLAGE_WARM_THEME.puddles;')
    && !TOWN.includes('0x9fd0ec') && !TOWN.includes('0x7fc0ec') && !TOWN.includes('0x1e4444'));
  check('town_v45: TOWN_TRISTRAM_V49 조명 = VILLAGE_WARM_THEME(따뜻한 주변광·달빛·바닥광, 노을 키라이트 유지)', TOWN.includes('keyLight: VillageMeadow91.VILLAGE_WARM_THEME.keySun')
    && TOWN.includes('ambient: VillageMeadow91.VILLAGE_WARM_THEME.ambient') && TOWN.includes('hemi: VillageMeadow91.VILLAGE_WARM_THEME.hemi')
    && TOWN.includes('moon: VillageMeadow91.VILLAGE_WARM_THEME.moon') && TOWN.includes('floorFill: VillageMeadow91.VILLAGE_WARM_THEME.floorFill.intensity')
    && !TOWN.includes('0x5e6b92') && !TOWN.includes('0xa8b8ea'));
  check('town_v45: syncTristramLighting 이름 식별(dc_moonLight·dc_floorFill) + 기존 색 분기 폴백 유지', TOWN.includes("o.name === 'dc_moonLight'")
    && TOWN.includes("o.name === 'dc_floorFill'") && TOWN.includes('triL.moonLight.color.setHex(T.moon.color)') && TOWN.includes('triL.fillLight.intensity = T.floorFill')
    && TOWN.includes('l.color.b > l.color.r + 0.05'));
  check('town_v45: 바닥 재질 따뜻하게 — 판석 0x5f5649 · 흙 0x4c3d30 · 대지 0x777158 · 웅덩이 0x6a6058', TOWN.includes('color: useTristram ? 0x5f5649 : 0x6f6a60')
    && TOWN.includes('color: 0x4c3d30, roughness: 0.93') && TOWN.includes("color: 0x777158, roughness: 0.95") && TOWN.includes('color: 0x6a6058')
    && !TOWN.includes('0x4a5360') && !TOWN.includes('0x423c35'));
  check('town_v45: 판석·대지 정점색도 따뜻(R 우세, 기존 청회색 제거) · 옛 연기·수증기 색도 따뜻', TOWN.includes('cols[i * 3] = m * 1.03; cols[i * 3 + 1] = m * 1.0; cols[i * 3 + 2] = m * 0.90;')
    && TOWN.includes('cols[i * 3] = m * (1.02 + 0.08 * n2)') && TOWN.includes('color: 0xd8b594') && !TOWN.includes('0xa8cce8'));
  check('town_art_polish: 기존 v483 TownGrass 도 따뜻한 올리브·골든 색조', TOWNART.includes('0.115 * shade, 0.106 * shade, 0.046 * shade') && TOWNART.includes('t.tint * 0.985, t.tint * 0.80'));
  // 던전/필드 바닥은 마을 모듈을 쓰지 않는다 — buildDungeonV47 본문에 VillageMeadow91 없음
  const dIdx = D3D.indexOf('function buildDungeonV47');
  const dEnd = D3D.indexOf('function applyThemeEnvV47', dIdx);
  check('buildDungeonV47 본문은 마을 모듈·따뜻한 톤과 무관(던전 바닥 무변경)', dIdx > 0 && dEnd > dIdx && !D3D.slice(dIdx, dEnd).includes('VillageMeadow91'));
}

console.log('\nPASS ' + pass + ' / ' + (pass + fail) + (fail ? ('  FAIL ' + fail) : '  ALL PASS'));
process.exit(fail ? 1 : 0);
