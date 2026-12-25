// town_v45.js — 《다크 솔트》 아르덴 성 '큰 실사 마을' v4.5 → v4.8 정밀 재구축 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// 지훈님 확정 시안(downloads/arden-town-realistic-large.png)을 전면 재구축:
//   · 바닥  : CC0 PBR 젖은 고대 석판 광장(안티타일링·타원 페더) + 젖은 흙길 4갈래 + 숲바닥(정점 거대 변화) + 어두운 물웅덩이
//   · 건물  : 2층 중세 하프팀버(목재 들보 X자/격자) + 석조 기단 + 널빤지·슬레이트 경사 지붕(서까래 끝·용마루·박공 널) + 굴뚝 연기
//             + 돌출 창틀·아치형 목재 문 + 따뜻한 호박색 창문 발광(0xffa84c emissive + 벽등/랜턴)
//             — 2층 주점/여관(교차 박공 다락창·현수 간판·측면 천막 처마·통/상자) · 대장간 화덕집(열린 화덕 헛간) · 민가 6채(박공·측면 헛간)
//   · 소품  : 시안의 생활 소품 — 원형 분수(돌 우물 자리) · 철제 가로등 6 · 수레 3(박리 바퀴) · 통/상자/자루 · 장작 더미 · 천막+모닥불
//             · 널빤지 울타리 · 무너진 석벽 · 잿빛 성문/웨이포인트 · 심연 규열 포탈(동쪽 룬석 아치)
//   · 식생  : 브로콜리 구형 나무 제거 → town_v48_arden_kit 실사 참나무·소나무(비대칭 분기 줄기 + 절차 알파 잎 클러스터 카드) + 관목·바위
//   · 외곽  : 북쪽 아르덴 성벽+감시탑, 원경 산맥 3겹 — v4.8.1 FBM 리지 지형 링 + 암벽·침엽수림·봉우리 눈 하이라이트·원근 대기 안개 셰이더(푸른 하늘·흐르는 구름과 정합)
// 편입: `import { createLargeTown } from './town_v45.js';`  const town = createLargeTown(); scene.add(town.group);
//   매 프레임 town.update(t, dt);  주야 town.setNight(0..1);  정리 town.dispose();  async 준비 town.ready
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  TAU, clamp, lerp, smooth, rng32, hash2, fbmField, mkCanvas, mix3, PartAssembler,
  G_loft, G_lathe, G_patch, G_extrude, G_tube, G_taper, G_sphere, G_torus, G_ico, G_plane, G_disc, G_box, G_cyl, place, mergeGeos, triStats,
  getTownMaterial, ownedCanvasTexture, disposeObject, radialGlowCanvas, flameCardCanvas, smokePuffCanvas,
  wetPuddleCanvas, leafClumpCanvas
} from './town_core_v4.js';
import { makeArdenPBRMat, ardenTile, createArdenTrees, loadArdenPBR, createFarMountainRange } from './town_v48_arden_kit.js';
// v4.8.3 (?v=79) — 아트 폴리시: 절차 이끼 블렌딩(추가 드로우콜 0) · GPU 풀 1드로우콜 · 모서리 곡률 림
import { buildMossMask, patchMossBlend, createCornerRimUniforms, patchCornerSoft, createTownGrass, setActiveTownMoss } from './town_art_polish_v48.js';
// v91 — 마을 '따뜻한 휴식 공간' 기준표(잔디 피복·따뜻한 톤) — 던전 테마 무변경
import * as VillageMeadow91 from './village_meadow_v91.js';
// v95 — 5구역 마을 리모델링: 구역 이름·방향 안내 푯말 문구 기준표(실내 3곳과 같은 이름)
import { VILLAGE_ZONES_V95 } from './village_interiors_v95.js';
// v94 — 성곽 3종·소품 6종 1K GLB 실전 배치(지연 로딩 · 자산별 우아한 폴백). 기준표는 town_v94_castle_layout.js
import { attachTownV94 } from './town_v94_castle_props.js';

/* ── v4.9 뉴 트리스트람 비율 기준표(시안) ─────────────────────────────
   《디아블로 3》 뉴 트리스트람(IMG_3595) 비율 참고:
   · 7등신 영웅 키 2.0m(UalHero 1.829m × 0.98 × ACTOR_SCALE_ALL 1.12) 대비 건물 처마 2.5~3배(5.0~5.9m)
   · 광장은 돌판만 꽉 채우지 않고 짓밟힌 흙·진흙 + 낡은 판석 조각 + 이끼가 섞인 넓은 마당
   · 노을빛 웜 키라이트(낮은 고도 ~20°)가 길고 짙은 그림자를 드리운다(기존 태양 그림자 라이트를 마을이 조정)
   · 성소(반지름 3.3m) 주위 7m 안은 비워 두고 판석 고리로만 마무리
   ?scale=old 로 들어오면 기존(저장된 v4.8) 비율을 그대로 쓴다(비교 촬영용 스위치). */
export const TOWN_TRISTRAM_V49 = Object.freeze({
  heroHeightM: 2.0,
  eavesMinM: 5.0, eavesMaxM: 6.0,
  // v91 — 마을은 따뜻한 휴식 공간(던전은 다크판타지 그대로): 노을 키라이트는 유지하고 주변광·달빛·바닥광·안개를
  //   차가운 회청색 → 따뜻한 황혼·모닥불 호박빛으로 가볍게 기울인다(기준표: village_meadow_v91.js · 마을 전용).
  keyLight: VillageMeadow91.VILLAGE_WARM_THEME.keySun,
  ambient: VillageMeadow91.VILLAGE_WARM_THEME.ambient,
  hemi: VillageMeadow91.VILLAGE_WARM_THEME.hemi,
  moon: VillageMeadow91.VILLAGE_WARM_THEME.moon,
  floorFill: VillageMeadow91.VILLAGE_WARM_THEME.floorFill.intensity,
  floorFillColor: VillageMeadow91.VILLAGE_WARM_THEME.floorFill.color
});

/* ── 마을 배치 기준표(v4.5) — rules.js VILLAGE_FACILITIES·VILLAGE.obstacles 와 같은 수치 ──
   좌표: x 동(+)/서(−), z 남(+)/북(−). 카메라가 남동에서 북서를 바라보므로
   화면 위쪽 = (−x,−z) · 오른쪽 = (+x,−z) · 왼쪽 = (−x,+z) · 아래쪽 = (+x,+z).
   v4.9(시안) — 뉴 트리스트람 비율: 건물 8채 축소·높이 재조정, 외곽 민가를 살짝 물려 광장 여백 확보.
   ※ 대장간(-12.5,-8.2)·여관(13,-9) 중심은 dungeon3d 고정 프롭(forgeV4·tavernV4) 정합 때문에 유지(치수만 축소).
   ※ 이 좌표를 채택하면 rules.js VILLAGE.obstacles·obbs(여관)·VILLAGE_FACILITIES(우물·모닥불) 동기화가 필요(본 시안은 town_v45 단독). */
export const TOWN_V45_LAYOUT = Object.freeze({
  bounds: Object.freeze({ x: 27.0, z: 21.0 }),
  playerStart: Object.freeze({ x: 0, z: 12.3 }),
  shrine: Object.freeze({ x: 0, z: 0 }),
  well: Object.freeze({ x: -8.0, z: 1.4 }), // 성소 주변 여백: (-6.2,2.8) → (-8.0,1.4) (성소 중심 8.1m)
  buildings: Object.freeze([
    Object.freeze({ id: 'smithy', x: -12.5, z: -8.2, ry: 1.041, w: 7.2, d: 4.8, kind: 'smithy' }),
    Object.freeze({ id: 'tavern', x: 13.0, z: -9.0, ry: -0.965, w: 9.4, d: 6.8, kind: 'tavern' }),
    Object.freeze({ id: 'houseA', x: -8.4, z: -17.6, ry: 0.484, w: 6.0, d: 4.6, floors: 2 }),
    Object.freeze({ id: 'houseB', x: -24.8, z: -17.9, ry: 0.82, w: 5.4, d: 4.4, floors: 2 }),
    Object.freeze({ id: 'houseC', x: 23.4, z: -14.2, ry: -1.022, w: 5.4, d: 4.4, floors: 2 }),
    Object.freeze({ id: 'houseD', x: -23.4, z: 16.8, ry: 2.188, w: 6.0, d: 4.6, floors: 2 }),
    Object.freeze({ id: 'houseE', x: -11.6, z: 18.8, ry: 2.59, w: 5.8, d: 4.4, floors: 2 }),
    Object.freeze({ id: 'houseF', x: 24.4, z: 8.2, ry: -1.888, w: 5.4, d: 4.4, floors: 2 })
  ]),
  lamps: Object.freeze([
    Object.freeze({ x: -5.8, z: 9.4, kind: 'lampCore' }), Object.freeze({ x: 5.8, z: 9.2, kind: 'lampCore' }), Object.freeze({ x: -7.8, z: -4.6, kind: 'lampCore' }),
    Object.freeze({ x: 11.8, z: -4.9, kind: 'lamp' }), Object.freeze({ x: 16.4, z: 12.8, kind: 'lamp' }), Object.freeze({ x: -10.0, z: 12.8, kind: 'lamp' })
  ]),
  camp: Object.freeze({ x: -10.6, z: 5.6 }),
  portal: Object.freeze({ x: 19.5, z: 0.8 }),
  gate: Object.freeze({ x: -25.4, z: 0.8, anchorX: -22.0, anchorZ: 0.8 }),
  roads: Object.freeze([
    // 대로(남서 → 북서 진입, S자): 북서 숲 → 서쪽 대장간 옆 → 광장 남쪽 → 남동 숲 출구
    Object.freeze({ pts: [[-19.5, -26.0], [-18.8, -20.0], [-19.2, -14.5], [-18.3, -8.0], [-17.0, -1.0], [-14.0, 6.5], [-8.5, 10.5], [0, 12.3], [7.0, 11.6], [13.5, 14.8], [19.5, 16.6], [25.0, 21.5], [28.5, 26.5]], width: 4.6, seed: 601 }),
    // 서쪽 지선 — 대로에서 잿빛 성문/웨이포인트로
    Object.freeze({ pts: [[-17.0, -1.0], [-19.5, 0.2], [-23.3, 0.8], [-25.4, 0.8]], width: 3.6, seed: 602 }),
    // 북쪽 지선 — 광장 북쪽 → 아르덴 성벽 성문 앞
    Object.freeze({ pts: [[-5.6, -7.6], [-2.2, -12.2], [0.0, -16.2], [0.0, -19.2]], width: 3.4, seed: 603 }),
    // 동쪽 지선 — 광장 동쪽 → 심연 규열 포탈
    Object.freeze({ pts: [[5.4, -1.0], [10.2, -2.4], [14.6, -1.6], [18.2, 0.4], [19.5, 0.8]], width: 3.4, seed: 604 })
  ]),
  trees: Object.freeze([
    [-27.0, -21.4, 1.25], [-26.2, -5.2, 1.1], [-26.0, 6.8, 1.2], [-21.2, 19.8, 1.15], [-17.6, 19.6, 1.0], [6.2, 22.6, 1.0], [20.6, 21.6, 0.9],
    [25.8, 18.2, 1.05], [26.4, 1.6, 1.2], [24.6, -2.8, 1.0], [9.8, -18.6, 1.1], [5.6, -12.6, 0.95], [-7.0, -11.6, 1.0], [-4.8, 17.3, 0.9],
    [15.8, 23.0, 0.82], [-26.6, 12.6, 1.15], [21.0, -6.4, 0.85]
  ]),
  puddles: Object.freeze([
    [-3.6, 6.8, 0.98, 0.64, 0.4], [5.2, 4.6, 0.92, 0.60, 1.2], [2.2, 9.0, 0.82, 0.54, 2.1], [-7.4, -1.4, 0.82, 0.56, 0.3], [7.4, -1.4, 0.94, 0.62, 1.6],
    [-2.6, -5.8, 0.96, 0.62, 0.9], [10.6, 4.4, 0.82, 0.52, 2.4], [-13.2, 8.6, 0.92, 0.60, 0.6], [11.4, 12.4, 0.98, 0.62, 1.3], [4.0, -10.6, 0.84, 0.56, 0.2],
    [-16.9, 3.6, 0.88, 0.58, 1.8], [15.4, 2.6, 0.82, 0.52, 0.7]
  ])
});

export const TOWN_V45_SPEC = Object.freeze({
  id: 'town_v45_large', title: '아르덴 큰 실사 마을 v4.5 (v4.8 시안 재구축 · v4.9 뉴 트리스트람 비율 시안)',
  parts: ['CC0 PBR 젖은 고대 석판 광장(안티타일링·타원 페더) · 젖은 흙길 4갈래 · 숲바닥 · 어두운 물웅덩이 12',
    '하프팀버 2층 주점/여관(교차 박공 다락창·현수 간판·측면 처마·통/상자) · 대장간 화덕집(열린 화덕 헛간) · 민가 6채(석조 기단·목재 X자 들보·경사 지붕·굴뚝 연기·호박색 창문)',
    '원형 돌 분수 · 철제 가로등 6(포인트 라이트 ×3) · 수레 3 · 통/상자/자루 · 장작 더미 · 천막+모닥불 쉼터',
    '잿빛 성문/웨이포인트 · 심연 규열 포탈(동쪽 룬석 아치) · 북쪽 아르덴 성벽+감시탑 · 곡선 울타리 · 무너진 석벽',
    '실사 참나무·소나무 17그루(비대칭 분기 줄기 + 절차 알파 잎 카드) · 관목 · 바위 · 원경 산맥 3겹(FBM 리지 지형·암벽/침엽수림/눈 하이라이트·대기 안개) · 지면 안개',
    'v4.9 뉴 트리스트람 비율: 건물 처마 5.0~5.9m(영웅 2.0m의 2.5~3배) · 짓밟힌 흙·진흙 광장(ground_mud_gravel) + 구역별 낡은 판석·이끼·판석 조각 · 낮은 노을 웜 키라이트 긴 그림자 · 성소 주변 판석 고리 여백'],
  textures: ['tex-v46 CC0 PBR(stone_slab_wet · rock_wall_broken · cobble_moss_ruin · ground_mud_gravel · forest_floor_leaves · dark_rock_volcanic · planks_old_oak · bark_oak_rough · roof_slate_medieval · metal_iron_rusty)', 'canvas(ashlar · plaster · oak · linen · clothCrimson · windowLit · water)'],
  buildings: 8, lamps: 6, trees: 17, puddles: 12, roads: 4, well: 1
});

/* ─────────── 작은 헬퍼 ─────────── */
function ownMat(params) { const m = new THREE.MeshStandardMaterial(params); m.userData.ownMaterial = true; return m; }
function ownBasic(params) { const m = new THREE.MeshBasicMaterial(params); m.userData.ownMaterial = true; return m; }
function ownSpriteMat(params) { const m = new THREE.SpriteMaterial(params); m.userData.ownMaterial = true; return m; }

/* 심연 규열 포탈 나선 텍스처(256) */
function portalSwirlCanvas(size, seed) {
  const S = size || 256, c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(228,246,255,1)'); g.addColorStop(0.16, 'rgba(122,200,255,0.95)'); g.addColorStop(0.48, 'rgba(44,104,232,0.85)'); g.addColorStop(0.82, 'rgba(28,40,160,0.55)'); g.addColorStop(1, 'rgba(12,14,70,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2, 0, TAU); ctx.fill();
  const rnd = rng32(seed || 9901);
  ctx.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const a0 = rnd() * TAU, r0 = S * (0.05 + rnd() * 0.30), r1 = r0 + S * (0.08 + rnd() * 0.17);
    ctx.strokeStyle = 'rgba(' + (rnd() < 0.4 ? '196,238,255' : '116,172,255') + ',' + (0.24 + rnd() * 0.42).toFixed(3) + ')';
    ctx.lineWidth = 1.2 + rnd() * 2.8;
    ctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const k = s / 12, a = a0 + k * 4.5, r = lerp(r0, r1, k);
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return c;
}

/* 광장 타원 페더 마스크(알파맵 · 그레이스케일) — 판석이 잔디·흙으로 자연스럽게 스며드는 불규칙한 외곽 */
function ardenPlazaMaskCanvas(w, h, seed) {
  const W = w || 512, H = h || 384, sd = (seed || 4701) | 0;
  const c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(W, H), d = img.data;
  const S = 512;
  const med = fbmField(S, { cells: 10, oct: 4, gain: 0.52, seed: sd + 2 });
  const fine = fbmField(S, { cells: 40, oct: 3, gain: 0.55, seed: sd + 3 });
  const AX = 0.492, AY = 0.488;
  let i = 0;
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1), sy = Math.min(S - 1, Math.floor(v * S));
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1), sx = Math.min(S - 1, Math.floor(u * S));
      const kf = sy * S + sx, m = med[kf], f = fine[kf];
      // 타원 + 노이즈 — 광장 외곽이 울퉁불퉁하게 잔디로 페더
      const rr = Math.sqrt(Math.pow((u - 0.5) / AX, 2) + Math.pow((v - 0.5) / AY, 2)) + (m - 0.5) * 0.20 + (f - 0.5) * 0.06;
      const a = 1 - smooth(0.84, 1.0, rr);
      const val = Math.round(clamp(a, 0, 1) * 255);
      d[i] = val; d[i + 1] = val; d[i + 2] = val; d[i + 3] = 255; i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* v4.9 — 짓밟힌 흙·진흙 광장 페더 마스크(알파) — 중심은 꽉 차고 외곽은 숲바닥으로 불규칙하게 스며든다 */
function tristramMudMaskCanvas(w, h, seed) {
  const W = w || 512, H = h || 384, sd = (seed || 4901) | 0;
  const c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(W, H), d = img.data;
  const S = 512;
  const med = fbmField(S, { cells: 9, oct: 4, gain: 0.52, seed: sd + 2 });
  const fine = fbmField(S, { cells: 38, oct: 3, gain: 0.55, seed: sd + 3 });
  const AX = 0.497, AY = 0.495;
  // v91 — 잔디 피복(villageLawnCoverage)을 빼낼 마스크 좌표계: §1b TownV49_Mud 평면(46×34 · 중심 0.4,0.4)와 동일
  const MW = 46, MD = 34, CX = 0.4, CZ = 0.4;
  let i = 0;
  for (let y = 0; y < H; y++) {
    const vv = y / (H - 1), sy = Math.min(S - 1, Math.floor(vv * S));
    for (let x = 0; x < W; x++) {
      const uu = x / (W - 1), sx = Math.min(S - 1, Math.floor(uu * S));
      const kf = sy * S + sx, m = med[kf], f = fine[kf];
      const rr = Math.sqrt(Math.pow((uu - 0.5) / AX, 2) + Math.pow((vv - 0.5) / AY, 2)) + (m - 0.5) * 0.14 + (f - 0.5) * 0.05;
      const aBase = 1 - smooth(0.70, 0.98, rr);
      // v91 — 마을 = 따뜻한 휴식 공간: 잔디 피복 구역은 흙 마스크를 덜어내 아래 스플랫 잔디(TownV48_Ground)를 드러낸다.
      //   성소 판석 고리·판석 앞마당/길·흙길·모닥불·건물 밑·물 안은 coverage 0 이므로 흙·판석 그대로.
      const wx = (CX - MW / 2) + uu * MW, wz = (CZ - MD / 2) + vv * MD;
      const lawn = VillageMeadow91.villageLawnCoverage(wx, wz, TOWN_V45_LAYOUT);
      const a = aBase * (1 - lawn * 0.94);
      const val = Math.round(clamp(a, 0, 1) * 255);
      d[i] = val; d[i + 1] = val; d[i + 2] = val; d[i + 3] = 255; i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* v4.9 — 낡은 판석이 남아 있는 구역 마스크(알파) — 성소 판석 고리 · 대장간/여관 앞마당 · 흩어진 판석 조각 */
function tristramSlabMaskCanvas(w, h, seed) {
  const W = w || 512, H = h || 384, sd = (seed || 4911) | 0;
  const PW = 42, PD = 30, CX = 0.4, CZ = 0.4;
  const S = 512;
  const med = fbmField(S, { cells: 11, oct: 4, gain: 0.54, seed: sd + 2 });
  const fine = fbmField(S, { cells: 42, oct: 3, gain: 0.56, seed: sd + 3 });
  // [world x, world z, 반지름, 강도]
  const blobs = [
    [0.0, 0.0, 7.0, 1.0], // 성소 판석 고리(단상 3.3m 바깥 ~6.8m)
    [-11.2, -6.0, 4.6, 1.0], [12.4, -7.4, 4.6, 1.0], // 대장간 · 여관 앞마당
    [6.2, -2.2, 3.2, 0.95], [-5.8, -1.8, 2.9, 0.95], // 성소와 앞마당을 잇는 판석 길
    [-8.0, 1.4, 2.2, 0.9], [-13.2, 10.6, 2.4, 0.85], [19.0, 1.2, 3.0, 0.9] // 우물 · 게시판 · 포탈 앞
  ];
  const rnd = rng32(0x49a1 ^ sd);
  for (let k = 0; k < 20; k++) {
    const bx = (rnd() * 2 - 1) * 19.0, bz = (rnd() * 2 - 1) * 12.5;
    if (Math.hypot(bx, bz) < 8.8) { k -= 1; continue; } // 성소 고리 바깥에만
    blobs.push([bx, bz, 1.2 + rnd() * 1.7, 0.78 + rnd() * 0.22]);
  }
  const c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  const img = ctx.createImageData(W, H), d = img.data;
  let i = 0;
  for (let y = 0; y < H; y++) {
    const wz = (CZ - PD / 2) + (y / (H - 1)) * PD;
    const vv = y / (H - 1), sy = Math.min(S - 1, Math.floor(vv * S));
    for (let x = 0; x < W; x++) {
      const wx = (CX - PW / 2) + (x / (W - 1)) * PW;
      const uu = x / (W - 1), sx = Math.min(S - 1, Math.floor(uu * S));
      const kf = sy * S + sx, m = med[kf], f = fine[kf];
      let a = 0;
      for (let b = 0; b < blobs.length; b++) {
        const B = blobs[b];
        const dd = Math.hypot(wx - B[0], wz - B[1]) / B[2];
        const val = (1 - smooth(0.72, 1.0, dd + (m - 0.5) * 0.34 + (f - 0.5) * 0.12)) * B[3];
        if (val > a) a = val;
      }
      // 성소 단상 밑(중심 3.4m)은 판석 그대로
      if (Math.hypot(wx, wz) < 3.4) a = Math.max(a, 1.0);
      // 성긴 구멍(이끼·흙이 드러나는 틈)
      const hole = smooth(0.70, 0.86, m * 0.72 + f * 0.28);
      a *= 1 - hole * 0.55;
      const val2 = Math.round(clamp(a, 0, 1) * 255);
      d[i] = val2; d[i + 1] = val2; d[i + 2] = val2; d[i + 3] = 255; i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* 젖은 흙길 리본 텍스처(256, RGBA · v 타일링) — 어두운 비 온 뒤 진흙·자갈·물기 */
function ardenRoadCanvas(seed) {
  const S = 256, sd = (seed || 4601) | 0;
  const big = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: sd + 1 });
  const med = fbmField(S, { cells: 10, oct: 4, gain: 0.52, seed: sd + 2 });
  const fine = fbmField(S, { cells: 40, oct: 3, gain: 0.55, seed: sd + 3 });
  const wetF = fbmField(S, { cells: 3, oct: 4, gain: 0.55, seed: sd + 4 });
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true }), img = ctx.createImageData(S, S), d = img.data;
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x, u = x / (S - 1);
      const big1 = big[k], med1 = med[k], fine1 = fine[k], wf = wetF[k];
      const ac = Math.abs(u - 0.5);
      const edge = 1 - smooth(0.30, 0.495, ac + (med1 - 0.5) * 0.11 + (fine1 - 0.5) * 0.05);
      let v = clamp(0.28 + 0.46 * med1 + 0.24 * (big1 - 0.5) + 0.12 * (fine1 - 0.5), 0, 1);
      let colr = mix3([13, 11, 9], [52, 42, 31], v);
      // 수레바퀴 자국 — 양쪽으로 어두운 젖은 두 줄
      const rut = Math.exp(-Math.pow((ac - 0.21) / 0.05, 2)) * 0.62;
      colr = mix3(colr, [8, 10, 14], clamp(rut, 0, 1));
      // 젖은 어두운 얼룩(비 온 뒤)
      const wet = smooth(0.50, 0.78, wf * 0.82 + med1 * 0.2);
      colr = mix3(colr, [8, 11, 16], wet * 0.62);
      // 가장자리 이끼·풀 스미기
      colr = mix3(colr, [22, 34, 20], (1 - smooth(0.42, 0.80, edge)) * 0.68);
      // 자갈 점점이
      if (fine1 > 0.79) colr = mix3(colr, [92, 86, 74], (fine1 - 0.79) * 1.6);
      d[i] = colr[0]; d[i + 1] = colr[1]; d[i + 2] = colr[2]; d[i + 3] = Math.round(clamp(edge, 0, 1) * 255); i += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* 호박색 납유리 창문 캔버스(96×128) — 시안의 작은 사각 납유리 + 촛불빛 그라데이션 */
function ardenWindowCanvas(variant) {
  const W = 96, H = 128, c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  const vr = (variant | 0) % 3;
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.5, H * 0.60, 3, W * 0.5, H * 0.5, H * 0.62);
  if (vr === 0) { g.addColorStop(0, '#fff2c2'); g.addColorStop(0.36, '#ffc468'); g.addColorStop(0.78, '#dc7c26'); g.addColorStop(1, '#8a4210'); }
  else if (vr === 1) { g.addColorStop(0, '#ffe8a6'); g.addColorStop(0.42, '#f4a84c'); g.addColorStop(0.82, '#b9661e'); g.addColorStop(1, '#643008'); }
  else { g.addColorStop(0, '#ffdc98'); g.addColorStop(0.46, '#ea9c46'); g.addColorStop(0.86, '#9c5418'); g.addColorStop(1, '#54280a'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 납유리 격자(4열 × 5행) — 판마다 밝기 미세 차이 + 납선
  const cols = 4, rows = 5, rnd = rng32(0x77a1 + vr * 31);
  const fw = 5, bx = fw, by = fw, iw = W - fw * 2, ih = H - fw * 2;
  const cw = iw / cols, ch = ih / rows;
  for (let r = 0; r < rows; r++) for (let cc = 0; cc < cols; cc++) {
    const k = 0.82 + rnd() * 0.3;
    ctx.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,214,140' : '255,158,74') + ',' + ((1 - k) * 0.45).toFixed(3) + ')';
    ctx.fillRect(bx + cc * cw, by + r * ch, cw, ch);
  }
  ctx.strokeStyle = '#1a110a'; ctx.lineWidth = 3;
  for (let cc = 0; cc <= cols; cc++) { ctx.beginPath(); ctx.moveTo(bx + cc * cw, by); ctx.lineTo(bx + cc * cw, by + ih); ctx.stroke(); }
  for (let r = 0; r <= rows; r++) { ctx.beginPath(); ctx.moveTo(bx, by + r * ch); ctx.lineTo(bx + iw, by + r * ch); ctx.stroke(); }
  // 커튼 그림자 + 하단 어둠
  ctx.fillStyle = 'rgba(60,26,8,0.30)'; ctx.fillRect(0, 0, W * 0.13, H); ctx.fillRect(W * 0.87, 0, W * 0.13, H);
  ctx.fillStyle = 'rgba(36,16,6,0.36)'; ctx.fillRect(0, H * 0.88, W, H * 0.12);
  // 바깥 목재 프레임
  ctx.strokeStyle = '#170f09'; ctx.lineWidth = 10; ctx.strokeRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,224,160,0.22)'; ctx.fillRect(fw, fw, 2, ih);
  return c;
}

/* 주점 현수 간판 캔버스(128×96) — 나무 판 + 금빛 맥주잔 문장 */
function ardenSignCanvas() {
  const W = 128, H = 96, c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#3a2817'; ctx.fillRect(0, 0, W, H);
  // 나무결
  const rnd = rng32(0x519a);
  for (let i = 0; i < 16; i++) { ctx.fillStyle = 'rgba(' + (i % 2 ? '20,12,6' : '92,64,36') + ',' + (0.10 + rnd() * 0.14).toFixed(2) + ')'; ctx.fillRect(0, 6 + i * 5.4, W, 2.2); }
  ctx.strokeStyle = '#b8893c'; ctx.lineWidth = 5; ctx.strokeRect(5, 5, W - 10, H - 10);
  // 맥주잔 — 금빛
  ctx.fillStyle = '#e2b254';
  ctx.beginPath(); ctx.moveTo(46, 30); ctx.lineTo(76, 30); ctx.lineTo(72, 68); ctx.lineTo(50, 68); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e2b254'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(80, 47, 12, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
  // 거품
  ctx.fillStyle = '#f3e2b4';
  for (const b of [[48, 28, 8], [60, 24, 9], [72, 28, 8], [54, 32, 7], [66, 32, 7]]) { ctx.beginPath(); ctx.arc(b[0], b[1], b[2], 0, TAU); ctx.fill(); }
  // 아래 별 장식
  ctx.fillStyle = '#b8893c';
  for (const x of [40, 56, 72, 88]) { ctx.beginPath(); ctx.arc(x, 79, 2.4, 0, TAU); ctx.fill(); }
  return c;
}

/* 천막 캔버스(256) — 베이지 린넨 천 + 세로 주름 그림자·얼룩·밑단 흙탕 */
function ardenTentCanvas(size, seed) {
  const S = size || 256, sd = (seed || 6101) | 0;
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  const rnd = rng32(sd);
  ctx.fillStyle = '#b9ad92'; ctx.fillRect(0, 0, S, S);
  // 세로 주름(밝고 어두운 띠)
  for (let i = 0; i < 22; i++) {
    const x = rnd() * S, w = 4 + rnd() * 18, a = 0.05 + rnd() * 0.12;
    const gr = ctx.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, 'rgba(60,48,32,0)'); gr.addColorStop(0.5, (i % 2 ? 'rgba(228,216,190,' : 'rgba(44,36,24,') + a.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(60,48,32,0)');
    ctx.fillStyle = gr; ctx.fillRect(x, 0, w, S);
  }
  // 천 얼룩·기름때
  for (let i = 0; i < 26; i++) {
    const x = rnd() * S, y = rnd() * S, r = 8 + rnd() * 28;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(70,56,36,' + (0.05 + rnd() * 0.09).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(70,56,36,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 밑단 흙탕·잔디 스미기(캔버스 v=1 쪽)
  const bg = ctx.createLinearGradient(0, S * 0.72, 0, S);
  bg.addColorStop(0, 'rgba(40,34,22,0)'); bg.addColorStop(1, 'rgba(34,30,20,0.55)');
  ctx.fillStyle = bg; ctx.fillRect(0, S * 0.72, S, S * 0.28);
  // 직조 미세선
  ctx.strokeStyle = 'rgba(40,32,20,0.07)'; ctx.lineWidth = 1;
  for (let y = 0; y < S; y += 4) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(S, y + 0.5); ctx.stroke(); }
  return c;
}

/* v95 — 줄무늬 중세 천막 캔버스(256) — 시장 노점의 세로 줄무늬 천 + 주름 그늘·얼룩·밑단 흙탕 */
function stripedClothCanvas(size, c1, c2, seed) {
  const S = size || 256, sd = (seed || 0) | 0;
  const c = mkCanvas(S, S), ctx = c.getContext('2d', { willReadFrequently: true });
  const rnd = rng32(sd);
  const n = 8, bw = S / n;
  for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? c2 : c1; ctx.fillRect(i * bw, 0, bw + 0.6, S); }
  // 세로 주름(밝고 어두운 띠)
  for (let i = 0; i < 22; i++) {
    const x = rnd() * S, w = 4 + rnd() * 18;
    const gr = ctx.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, (i % 2 ? 'rgba(255,238,200,' : 'rgba(20,12,6,') + (0.06 + rnd() * 0.10).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(x, 0, w, S);
  }
  // 얼룩·먼지
  for (let i = 0; i < 14; i++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 26;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(50,36,20,' + (0.05 + rnd() * 0.08).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(50,36,20,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // 직조 미세선
  ctx.strokeStyle = 'rgba(30,22,12,0.07)'; ctx.lineWidth = 1;
  for (let y = 0; y < S; y += 4) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(S, y + 0.5); ctx.stroke(); }
  // 밑단 흙탕
  const bg = ctx.createLinearGradient(0, S * 0.75, 0, S);
  bg.addColorStop(0, 'rgba(30,22,12,0)'); bg.addColorStop(1, 'rgba(26,20,12,0.5)');
  ctx.fillStyle = bg; ctx.fillRect(0, S * 0.75, S, S * 0.25);
  return c;
}

/* v95 — 방향 안내 푯말/간판 캔버스(512×256) — 어두운 나무 판 + 황동 테두리 + 새김 글씨 + 화살표 */
function zoneSignCanvas(label, sub, arrow, accent) {
  const W = 512, H = 256, c = mkCanvas(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3a2a18'); bg.addColorStop(0.5, '#2c1f12'); bg.addColorStop(1, '#20160c');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // 판재 이음선
  for (let i = 0; i < 3; i++) { ctx.fillStyle = 'rgba(8,5,2,0.5)'; ctx.fillRect(0, 62 + i * 64, W, 3); }
  // 나무결
  const rnd = rng32(0x5195);
  for (let i = 0; i < 28; i++) { ctx.fillStyle = 'rgba(' + (i % 2 ? '120,92,54' : '10,7,3') + ',' + (0.08 + rnd() * 0.1).toFixed(2) + ')'; ctx.fillRect(rnd() * W, rnd() * H, 60 + rnd() * 140, 1.5 + rnd() * 1.5); }
  // 황동 테두리 + 모서리 못
  ctx.strokeStyle = accent || '#b98f46'; ctx.lineWidth = 6; ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 2; ctx.strokeRect(15, 15, W - 30, H - 30);
  ctx.fillStyle = '#d9b46a';
  for (const pt of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]]) { ctx.beginPath(); ctx.arc(pt[0], pt[1], 4, 0, TAU); ctx.fill(); }
  // 새김 글씨
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let fs = 68;
  const fnt = function (s) { return '800 ' + s + 'px "Noto Serif CJK KR","Noto Serif KR","NanumGothic",serif'; };
  ctx.font = fnt(fs);
  while (ctx.measureText(label).width > W - 110 && fs > 34) { fs -= 4; ctx.font = fnt(fs); }
  ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(10,6,3,0.9)'; ctx.strokeText(label, W / 2, 104);
  ctx.fillStyle = '#ffe3ad'; ctx.fillText(label, W / 2, 104);
  ctx.font = '700 22px "Noto Sans CJK KR","Noto Sans KR",sans-serif';
  ctx.fillStyle = '#c9a55f'; ctx.fillText(String(sub || '').toUpperCase(), W / 2, 160);
  // 화살표(방향) / 장식 다이아
  ctx.strokeStyle = accent || '#d8b065'; ctx.fillStyle = accent || '#d8b065'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const cx = W / 2, cy = 208;
  if (arrow === 'left') { ctx.beginPath(); ctx.moveTo(cx - 22, cy); ctx.lineTo(cx + 22, cy); ctx.moveTo(cx - 8, cy - 14); ctx.lineTo(cx - 22, cy); ctx.lineTo(cx - 8, cy + 14); ctx.stroke(); }
  else if (arrow === 'right') { ctx.beginPath(); ctx.moveTo(cx - 22, cy); ctx.lineTo(cx + 22, cy); ctx.moveTo(cx + 8, cy - 14); ctx.lineTo(cx + 22, cy); ctx.lineTo(cx + 8, cy + 14); ctx.stroke(); }
  else if (arrow === 'up') { ctx.beginPath(); ctx.moveTo(cx, cy + 18); ctx.lineTo(cx, cy - 18); ctx.moveTo(cx - 14, cy - 4); ctx.lineTo(cx, cy - 18); ctx.lineTo(cx + 14, cy - 4); ctx.stroke(); }
  else if (arrow === 'down') { ctx.beginPath(); ctx.moveTo(cx, cy - 18); ctx.lineTo(cx, cy + 18); ctx.moveTo(cx - 14, cy + 4); ctx.lineTo(cx, cy + 18); ctx.lineTo(cx + 14, cy + 4); ctx.stroke(); }
  else { ctx.beginPath(); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx + 18, cy); ctx.lineTo(cx, cy + 12); ctx.lineTo(cx - 18, cy); ctx.closePath(); ctx.fill(); }
  // 상단 은은한 하이라이트
  const hl = ctx.createLinearGradient(0, 0, 0, 70); hl.addColorStop(0, 'rgba(255,220,160,0.14)'); hl.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = hl; ctx.fillRect(6, 6, W - 12, 64);
  return c;
}

/* 평면 리본 — CatmullRom 경로를 따라 폭 w 의 납작한 띠(UV: u 가로 0..1 · v 길이/타일) */
function roadRibbonGeo(pts, width, vTile) {
  const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); }), false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const segs = Math.max(12, Math.round(len / 1.1));
  const pos = [], uv = [], idx = [];
  const N = 4;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const nx = tan.z, nz = -tan.x;
    for (let k = 0; k <= N; k++) {
      const u = k / N, off = (u - 0.5) * width;
      pos.push(p.x + nx * off, 0, p.z + nz * off);
      uv.push(u, (t * len) / (vTile || 3.4));
    }
  }
  const st = N + 1;
  for (let i = 0; i < segs; i++) for (let k = 0; k < N; k++) {
    const A = i * st + k, B = A + 1, C = A + st, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* 박공 지붕 경사면 2장(용마루 X축) — [앞면, 뒷면] */
function gableRoofGeosX(len, span, rise, ov, tile, uOff, vOff) {
  const hl = len / 2 + ov, hs = span / 2 + ov;
  const fnF = function (u, v) { return [lerp(-hl, hl, u), lerp(0, rise, v), lerp(hs, 0, v)]; };
  const fnB = function (u, v) { return [lerp(hl, -hl, u), lerp(0, rise, v), lerp(-hs, 0, v)]; };
  const uT = (hl * 2) / tile, vT = Math.hypot(hs, rise) / tile;
  const gF = G_patch(fnF, 2, 2, { uTile: uT, vTile: vT, uOff: uOff || 0, vOff: vOff || 0, thick: 0.14, keepRes: true });
  const gB = G_patch(fnB, 2, 2, { uTile: uT, vTile: vT, uOff: (uOff || 0) + 0.41, vOff: vOff || 0, thick: 0.14, keepRes: true });
  return [gF, gB];
}
/* 박공 지붕 경사면 2장(용마루 Z축 — 박공면이 ±Z 를 향한다) */
function gableRoofGeosZ(len, span, rise, ov, tile, uOff, vOff) {
  const hl = len / 2 + ov, hs = span / 2 + ov;
  const fnR = function (u, v) { return [lerp(hs, 0, v), lerp(0, rise, v), lerp(-hl, hl, u)]; };
  const fnL = function (u, v) { return [lerp(-hs, 0, v), lerp(0, rise, v), lerp(hl, -hl, u)]; };
  const uT = (hl * 2) / tile, vT = Math.hypot(hs, rise) / tile;
  const gR = G_patch(fnR, 2, 2, { uTile: uT, vTile: vT, uOff: uOff || 0, vOff: vOff || 0, thick: 0.14, keepRes: true });
  const gL = G_patch(fnL, 2, 2, { uTile: uT, vTile: vT, uOff: (uOff || 0) + 0.41, vOff: vOff || 0, thick: 0.14, keepRes: true });
  return [gR, gL];
}
/* 박공 삼각벽 — 용마루 X축(±X 면, ZY 평면) */
function gableEndGeoX(span, rise, thick) {
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0); shape.lineTo(span / 2, 0); shape.lineTo(0, rise); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  g.rotateY(Math.PI / 2);
  const uv = g.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55, uv.getY(i) * 0.55);
  return g;
}
/* 박공 삼각벽 — 용마루 Z축(±Z 면, XY 평면) */
function gableEndGeoZ(span, rise, thick) {
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0); shape.lineTo(span / 2, 0); shape.lineTo(0, rise); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: false });
  g.translate(0, 0, -thick / 2);
  const uv = g.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55, uv.getY(i) * 0.55);
  return g;
}

/* ═══════════════════════════════════════════════════════════════
   createLargeTown
   ═══════════════════════════════════════════════════════════════ */
export function createLargeTown(opts = {}) {
  const LAY = TOWN_V45_LAYOUT;
  const group = new THREE.Group(); group.name = 'place_town_v45'; group.userData.assetId = 'town_v45_large';
  const pending = []; // PBR 로드 등 비동기 준비
  let forestStats = null, forestHandle = null;
  let leafCpuUpdate = true; // v4.8 — GPU 잎 바람(adoptLeafInstancedMesh) 채택 시 CPU 행렬 갱신 중지
  // v4.8.3 — 절차 이끼 마스크(DataTexture, 1회 생성) · 패치된 지면 재질 참조
  // (?art=0 QA 스위치 — 아트 폴리시 비교용)
  // (?art=0 전체 끔 · ?moss=0 / ?rim=0 / ?grass=0 개별 QA 스위치)
  const _artQ = (function () { try { return new URLSearchParams(location.search); } catch (e) { return null; } })();
  const _artOff = !_artQ || _artQ.get('art') === '0';
  const _noMoss = _artOff || (_artQ && _artQ.get('moss') === '0');
  const _noRim = _artOff || (_artQ && _artQ.get('rim') === '0');
  const _noGrass = _artOff || (_artQ && _artQ.get('grass') === '0');
  // v4.9 — 뉴 트리스트람 비율 시안(기본 ON · ?scale=old 로 기존 v4.8 비율 비교)
  const useTristram = !(_artQ && _artQ.get('scale') === 'old');
  const mossMask = buildMossMask(LAY);
  // 실제로 보이는 마을 바닥(SplatIBL 스플랫 재질)에도 같은 이끼 마스크 적용 예약
  try { setActiveTownMoss(_noMoss ? null : mossMask, { rootInv: 1 / 1.5, strength: 1.7, tint: [0.92, 1.06, 0.56], mossColor: [0.085, 0.125, 0.032] }); } catch (e) { /* noop */ }
  let groundMatRef = null, slabMatRef = null;

  /* ── 공유 재질(캐시 PBR + 이번 마을 전용 PBR/own 재질) ── */
  const M = {
    // 캔버스 PBR 캐시(getTownMaterial — 마을 간 공유, 해제 대상 아님)
    plaster: getTownMaterial('plaster', { name: 'v48Plaster', env: 0.20, ns: 1.05, color: 0x9e9078 }),
    plasterWarm: getTownMaterial('plaster', { name: 'v48PlasterWarm', env: 0.20, ns: 1.05, color: 0xae9b7c }),
    plasterGrey: getTownMaterial('plaster', { name: 'v48PlasterGrey', env: 0.20, ns: 1.05, color: 0x7e7f86 }),
    oak: getTownMaterial('oak', { name: 'v48Oak', env: 0.16, ns: 1.05, color: 0x7e6449 }),
    oakDark: getTownMaterial('oak', { name: 'v48OakDark', env: 0.14, ns: 1.05, color: 0x4f3f30 }),
    beam: getTownMaterial('oak', { name: 'v48Beam', env: 0.12, ns: 1.05, color: 0x382b20 }),
    linen: getTownMaterial('linen', { name: 'v48Linen', env: 0.12, side: THREE.DoubleSide, color: 0x948870 }),
    tentCloth: getTownMaterial('linen', { name: 'v48Tent', env: 0.10, side: THREE.DoubleSide, color: 0x9a8c70 }),
    clothCrimson: getTownMaterial('clothCrimson', { name: 'v48ClothDS', env: 0.16, side: THREE.DoubleSide, color: 0x7a2a28 }),
    water: getTownMaterial('water', { name: 'v48FountainWater', env: 1.0, ns: 1.1, transparent: true, opacity: 0.92, color: 0x4f86aa, emissive: 0x0f3044, emissiveBoost: 0.55 }),

    // CC0 PBR(tex-v46) — 마을 인스턴스 소유 재질(ownMaterial) · 어스름한 밤 톤에 맞춘 감쇠 색
    // v4.8.3 — 부드러운 노멀: 돌 법선강도 1.2~1.3 → 1.08~1.12 (칼각·거친 셰이딩 완화)
    rubble: makeArdenPBRMat('v48_rubble', 'rock_wall_broken', { color: 0x6f6c69, roughness: 0.96, normalScale: 1.10, envMapIntensity: 0.16 }, pending),
    rubbleDark: makeArdenPBRMat('v48_rubbleDark', 'rock_wall_broken', { color: 0x4d4c4d, roughness: 0.96, normalScale: 1.08, envMapIntensity: 0.14 }, pending),
    rubbleWarm: makeArdenPBRMat('v48_rubbleWarm', 'rock_wall_broken', { color: 0x7f7466, roughness: 0.95, normalScale: 1.08, envMapIntensity: 0.16 }, pending),
    stoneCool: makeArdenPBRMat('v48_stoneCool', 'rock_wall_broken', { color: 0x6b737f, roughness: 0.9, normalScale: 1.10, envMapIntensity: 0.2 }, pending),
    stoneCoolDark: makeArdenPBRMat('v48_stoneCoolDark', 'rock_wall_broken', { color: 0x4c535e, roughness: 0.92, normalScale: 1.08, envMapIntensity: 0.18 }, pending),
    cobble: makeArdenPBRMat('v48_cobble', 'cobble_moss_ruin', { color: 0x525c4c, roughness: 0.9, normalScale: 1.08, envMapIntensity: 0.14 }, pending),
    darkStone: makeArdenPBRMat('v48_darkStone', 'dark_rock_volcanic', { color: 0x8c98ac, roughness: 0.94, normalScale: 1.12, envMapIntensity: 0.16 }, pending),
    rock: makeArdenPBRMat('v48_rock', 'dark_rock_volcanic', { color: 0x5e6a7c, roughness: 0.95, normalScale: 1.12, envMapIntensity: 0.12 }, pending),
    roofSlate: makeArdenPBRMat('v48_roofSlate', 'roof_slate_medieval', { color: 0x5f6878, roughness: 0.84, normalScale: 1.2, envMapIntensity: 0.2 }, pending),
    roofSlateDark: makeArdenPBRMat('v48_roofSlateDark', 'roof_slate_medieval', { color: 0x4a5262, roughness: 0.82, normalScale: 1.2, envMapIntensity: 0.22 }, pending),
    roofSlateWarm: makeArdenPBRMat('v48_roofSlateWarm', 'roof_slate_medieval', { color: 0x68605a, roughness: 0.84, normalScale: 1.2, envMapIntensity: 0.2 }, pending),
    roofMoss: makeArdenPBRMat('v48_roofMoss', 'roof_slate_medieval', { color: 0x57624f, roughness: 0.86, normalScale: 1.2, envMapIntensity: 0.18 }, pending),
    roofRidge: makeArdenPBRMat('v48_roofRidge', 'roof_slate_medieval', { color: 0x3d4554, roughness: 0.8, normalScale: 1.1, envMapIntensity: 0.22 }, pending),
    planks: makeArdenPBRMat('v48_planks', 'planks_old_oak', { color: 0x8a6f4e, roughness: 0.88, normalScale: 1.15, envMapIntensity: 0.14 }, pending),
    planksDark: makeArdenPBRMat('v48_planksDark', 'planks_old_oak', { color: 0x54402d, roughness: 0.9, normalScale: 1.15, envMapIntensity: 0.12 }, pending),
    iron: makeArdenPBRMat('v48_iron', 'metal_iron_rusty', { color: 0x74767f, roughness: 0.72, metalness: 0.55, normalScale: 1.1, envMapIntensity: 0.6 }, pending),
    ironDark: makeArdenPBRMat('v48_ironDark', 'metal_iron_rusty', { color: 0x3c3f48, roughness: 0.78, metalness: 0.5, normalScale: 1.1, envMapIntensity: 0.5 }, pending),

    // own 재질(캔버스/단색)
    tentDark: ownMat({ name: 'v48_tentDark', color: 0x150f0a, roughness: 1.0, metalness: 0.0 }),
    coal: ownMat({ name: 'v48_coal', color: 0x2a1206, emissive: 0xff8a3c, emissiveIntensity: 1.15, roughness: 0.9, metalness: 0.0 }),
    forgeGlow: ownBasic({ name: 'v48_forgeGlow', color: 0xff9a4a, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  };
  // ── v4.8.3 (?v=79) 감성 빛 톤: 채도 한 톤 눌린 샴페인 골드·은은한 호박빛(과포화·뭉침 0) ──
  //    (재질 생성 뒤 applyChampagneTone 에서 색·세기를 한 번에 조정한다)
  // 창문 불빛 3종 — 호박색 납유리(창틀 내장) 를 발광 맵으로
  const winMats = [];
  for (let v = 0; v < 3; v++) {
    const wt = ownedCanvasTexture(ardenWindowCanvas(v), true);
    wt.wrapS = wt.wrapT = THREE.ClampToEdgeWrapping;
    const base = [1.04, 0.91, 0.80][v]; // v4.8.3 — 샴페인 호박빛 + 블룸 임계 아래
    const wm = ownMat({ name: 'v48_window_' + v, map: wt, emissiveMap: wt, emissive: 0xffdcae, emissiveIntensity: base, roughness: 0.5, metalness: 0.0, color: 0xffffff });
    wm.userData.winBase = base;
    winMats.push(wm);
  }
  M.winA = winMats[0]; M.winB = winMats[1]; M.winC = winMats[2];
  // 주점 간판 재질(캔버스 그림) · 가로등 등갓 유리 · 모닥불 불꽃 카드
  const tentTex = ownedCanvasTexture(ardenTentCanvas(256, 6101), true);
  tentTex.wrapS = tentTex.wrapT = THREE.RepeatWrapping; tentTex.anisotropy = 4;
  M.tentCanvas = ownMat({ name: 'v48_tentCanvas', map: tentTex, side: THREE.DoubleSide, roughness: 0.93, metalness: 0.0, color: 0xb4a88c });
  const shrubTex = ownedCanvasTexture(leafClumpCanvas(256, 5201, 0), true); shrubTex.wrapS = shrubTex.wrapT = THREE.ClampToEdgeWrapping;
  M.shrubLeaf = ownMat({ name: 'v48_shrubLeaf', map: shrubTex, alphaTest: 0.40, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0, color: 0x77856c });
  const signTex = ownedCanvasTexture(ardenSignCanvas(), true); signTex.wrapS = signTex.wrapT = THREE.ClampToEdgeWrapping;
  M.signboard = ownMat({ name: 'v48_signboard', map: signTex, roughness: 0.8, metalness: 0.0, color: 0xffffff, emissive: 0x2a1a08, emissiveMap: signTex, emissiveIntensity: 0.35 });
  // v4.8.3 — 등갓 유리: 샴페인 골드 호박빛 유리 + 안쪽 불꽃 심지 코어
  const lampGlassMat = ownMat({ name: 'v48_lampGlass', color: 0xffcf94, emissive: 0xffb057, emissiveIntensity: 1.0, roughness: 0.3, metalness: 0.0 });
  M.lampGlass = lampGlassMat;
  M.lampCore = ownMat({ name: 'v48_lampCore', color: 0xffe0a8, emissive: 0xffc270, emissiveIntensity: 1.15, roughness: 0.5, metalness: 0.0 });
  const flameTex = ownedCanvasTexture(flameCardCanvas(), true);
  const flameMatA = ownBasic({ name: 'v48_flameA', map: flameTex, color: 0xffb65e, transparent: true, opacity: 0.74, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const flameMatB = ownBasic({ name: 'v48_flameB', map: flameTex, color: 0xff8a3e, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  M.flameA = flameMatA; M.flameB = flameMatB;
  // 글로우 스프라이트(창 호박빛 · 가로등 금빛 · 포탈/분수 푸른빛 · 원경 안개)
  // v4.8.3 — 등불 글로우: 샴페인 골드 그라디언트(흰 코어 없음) + 강도/반경 축소 유지
  const AMBER_GLOW_STOPS = [[0, 'rgba(255,224,168,0.82)'], [0.30, 'rgba(255,182,104,0.46)'], [0.64, 'rgba(255,140,66,0.10)'], [1, 'rgba(255,110,40,0)']];
  const glowTex = ownedCanvasTexture(radialGlowCanvas(128, AMBER_GLOW_STOPS), true);
  const glowWarmMat = ownSpriteMat({ name: 'v48_glowWarm', map: glowTex, color: 0xffbf7a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glowGoldMat = ownSpriteMat({ name: 'v48_glowGold', map: glowTex, color: 0xffcd8c, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glowBlueMat = ownSpriteMat({ name: 'v48_glowBlue', map: glowTex, color: 0x86c8ff, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glowForgeMat = ownSpriteMat({ name: 'v48_glowForge', map: glowTex, color: 0xff9a4e, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const hazeMat = ownSpriteMat({ name: 'v48_haze', map: glowTex, color: 0xd8b594, transparent: true, opacity: 0.085, depthWrite: false, toneMapped: false });
  const smokeTex = ownedCanvasTexture(smokePuffCanvas(128, 133), true);
  const smokeMat = ownSpriteMat({ name: 'v48_smoke', map: smokeTex, color: 0xb0a294, transparent: true, opacity: 0.30, depthWrite: false });

  const stat = { tris: 0, verts: 0, meshes: 0 };
  function buildInto(pa, grp, prefix, shadowOff) { const st = pa.build(grp, { prefix: prefix, castShadow: !shadowOff, receiveShadow: !shadowOff }); stat.tris += st.tris; stat.verts += st.verts; stat.meshes += st.meshes; return st; }

  const smokeEmitters = []; // {x,y,z,spd}
  const lampsAnim = [];     // {light, base, ph, glow, fire}
  const windowSprites = []; // {spr, baseScale, ph}
  const flamesAnim = [];    // {grp, def, ph}
  const lights = [];        // {light, base, kind}

  /* ═══ 1. 대지(숲바닥) — 100×80m · CC0 forest_floor_leaves PBR + 정점 거대 변화(비반복) ═══ */
  {
    const geo = new THREE.PlaneGeometry(100, 80, 26, 20);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    const tu = 100 / 3.2, tv = 80 / 3.2;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i), lz = -pos.getY(i); // rotateX(-π/2) 후 월드 z = -y
      uv.setXY(i, uv.getX(i) * tu, uv.getY(i) * tv);
      const n1 = 0.5 + 0.5 * Math.sin(lx * 0.13 + Math.sin(lz * 0.09) * 1.7) * Math.cos(lz * 0.11 - lx * 0.04);
      const n2 = 0.5 + 0.5 * Math.sin(lx * 0.37 + lz * 0.29 + 1.3);
      const m = clamp(0.42 + 0.26 * n1 + 0.12 * n2, 0, 0.86);
      // 잔디·이끼는 푸른 초록, 마른 흙 패치 쪽은 따뜻하게
      // v91 — 마을=따뜻한 휴식 공간: 대지도 따뜻한 올리브·황혼 톤으로(저채도 유지)
      cols[i * 3] = m * (1.02 + 0.08 * n2); cols[i * 3 + 1] = m * 1.0; cols[i * 3 + 2] = m * (0.78 + 0.10 * n1);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const gMat = makeArdenPBRMat('v48_ground', 'forest_floor_leaves', { color: 0x777158, roughness: 0.95, metalness: 0.0, normalScale: 1.0, vertexColors: true, envMapIntensity: 0.10 }, pending);
    // v4.8.3 — 절차 이끼 블렌딩(나무 뿌리·성벽 밑·건물 뒤뜰 흙바닥에 은은한 올리브 이끼)
    if (!_noMoss) patchMossBlend(gMat, { texture: mossMask.texture, bounds: mossMask.bounds, rootInv: 1 / 1.5, strength: 0.9, tint: [0.92, 1.04, 0.60], mossColor: [0.085, 0.125, 0.034] });
    groundMatRef = gMat;
    const mesh = new THREE.Mesh(geo, gMat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, 0.006, 0); mesh.name = 'TownV48_Ground'; mesh.receiveShadow = true; mesh.renderOrder = 0;
    group.add(mesh);
  }

  /* ═══ 1b. (v4.9) 짓밟힌 젖은 흙·진흙 광장 — CC0 ground_mud_gravel PBR + 페더 마스크 ═══
     뉴 트리스트람처럼 광장 바닥 가장자리 개발은 돌판만 꽉 채우지 않고, 중심은 진흙·자갈이 비워진 넓은 마당.
     (판석은 다음 2번 섹션의 구역 마스크로 성소 고리·앞마당·조각에만 나타난다) */
  if (useTristram) {
    const MW = 46, MD = 34, mtile = ardenTile('ground_mud_gravel');
    const tu = MW / mtile, tv = MD / mtile;
    const geo = new THREE.PlaneGeometry(MW, MD, 22, 16);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i) + 0.4, lz = -pos.getY(i) + 0.4;
      uv.setXY(i, uv.getX(i) * tu, uv.getY(i) * tv);
      const n1 = 0.5 + 0.5 * Math.sin(lx * 0.17 + lz * 0.11) * Math.cos(lz * 0.14 - lx * 0.06);
      const n2 = 0.5 + 0.5 * Math.sin(lx * 0.47 - lz * 0.39 + 0.8);
      const m = clamp(0.70 + 0.22 * n1 + 0.10 * n2, 0, 1.0);
      // 중심은 따뜻한 흙색, 바깥은 살짝 가라앉은 회갈색
      cols[i * 3] = m * 1.02; cols[i * 3 + 1] = m * 0.97; cols[i * 3 + 2] = m * 0.90;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mload = ownedCanvasTexture(tristramMudMaskCanvas(512, 384, 4901), false);
    mload.wrapS = mload.wrapT = THREE.ClampToEdgeWrapping;
    mload.repeat.set(1 / tu, 1 / tv);
    const mMat = makeArdenPBRMat('v49_tristramMud', 'ground_mud_gravel', {
      color: 0x4c3d30, roughness: 0.93, metalness: 0.0, normalScale: 1.05, vertexColors: true,
      transparent: true, depthWrite: false, alphaMap: mload, envMapIntensity: 0.16,
      polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1
    }, pending);
    if (!_noMoss) patchMossBlend(mMat, { texture: mossMask.texture, bounds: mossMask.bounds, rootInv: 1 / 1.5, strength: 1.25, tint: [0.94, 1.02, 0.62], mossColor: [0.075, 0.118, 0.030] });
    const mesh = new THREE.Mesh(geo, mMat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0.4, 0.011, 0.4); mesh.name = 'TownV49_Mud'; mesh.receiveShadow = true; mesh.renderOrder = 1;
    group.add(mesh);
  }

  /* ═══ 2. 젖은 고대 석판 광장 — CC0 stone_slab_wet PBR · 타원 페더 마스크(안티타일링) ═══ */
  {
    const PW = 42, PD = 30, tile = ardenTile('stone_slab_wet'); // 2.6m
    const tu = PW / tile, tv = PD / tile;
    const geo = new THREE.PlaneGeometry(PW, PD, 18, 14);
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i) + 0.4, lz = -pos.getY(i) + 0.4;
      uv.setXY(i, uv.getX(i) * tu, uv.getY(i) * tv);
      const n1 = 0.5 + 0.5 * Math.sin(lx * 0.21 + lz * 0.13) * Math.cos(lz * 0.17 - lx * 0.07);
      const n2 = 0.5 + 0.5 * Math.sin(lx * 0.55 - lz * 0.47 + 0.8);
      const m = clamp(0.66 + 0.22 * n1 + 0.10 * n2, 0, 0.98);
      // v91 — 판석도 차가운 청회색 → 따뜻한 황혼 석재(마을=따뜻한 휴식 공간)
      cols[i * 3] = m * 1.03; cols[i * 3 + 1] = m * 1.0; cols[i * 3 + 2] = m * 0.90;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const maskTex = ownedCanvasTexture(useTristram ? tristramSlabMaskCanvas(512, 384, 4911) : ardenPlazaMaskCanvas(512, 384, 4701), false);
    maskTex.wrapS = maskTex.wrapT = THREE.ClampToEdgeWrapping;
    maskTex.repeat.set(1 / tu, 1 / tv);
    const sMat = makeArdenPBRMat('v48_plazaSlab', 'stone_slab_wet', {
      color: useTristram ? 0x5f5649 : 0x6f6a60, roughness: useTristram ? 0.62 : 0.58, metalness: 0.03, normalScale: 1.25, vertexColors: true,
      transparent: true, depthWrite: false, alphaMap: maskTex, envMapIntensity: useTristram ? 0.24 : 0.30,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2
    }, pending);
    // v4.8.3 — 절차 이끼 블렌딩: 광장 석판 드로우콜 그대로, 분수 주변·담장/건물 밑·석판 틈새에만 은은한 올리브 이끼
    // v4.9 — 트리스트람 비율: 이끼를 살짝 더 진하게(성소 고리·앞마당 판석 틈새)
    if (!_noMoss) patchMossBlend(sMat, { texture: mossMask.texture, bounds: mossMask.bounds, rootInv: 1 / 1.5, strength: useTristram ? 2.2 : 1.7, tint: [0.92, 1.06, 0.56], mossColor: [0.085, 0.125, 0.032] });
    slabMatRef = sMat;
    const mesh = new THREE.Mesh(geo, sMat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0.4, 0.018, 0.4); mesh.name = 'TownV48_PlazaSlab'; mesh.renderOrder = 2; mesh.receiveShadow = true;
    group.add(mesh);
  }

  /* ═══ 3. S자 젖은 흙길 리본 4갈래 ═══ */
  for (let r = 0; r < LAY.roads.length; r++) {
    const rd = LAY.roads[r];
    const rTex = ownedCanvasTexture(ardenRoadCanvas(rd.seed), true);
    rTex.wrapS = THREE.ClampToEdgeWrapping; rTex.wrapT = THREE.RepeatWrapping; rTex.anisotropy = 4;
    const rMat = ownMat({ name: 'v48_road_' + r, map: rTex, transparent: true, roughness: 0.46, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3, color: useTristram ? 0xb9b1a2 : 0xd0cac0 });
    const mesh = new THREE.Mesh(roadRibbonGeo(rd.pts, rd.width, 3.6), rMat);
    mesh.position.y = 0.030 + r * 0.002; mesh.renderOrder = 3; mesh.name = 'TownV48_Road_' + r; mesh.receiveShadow = true;
    group.add(mesh);
  }

  /* ═══ 4. 자연스럽게 스며든 어두운 물웅덩이 12 ═══ */
  {
    const pMats = [];
    for (let v = 0; v < 2; v++) {
      const pTex = ownedCanvasTexture(wetPuddleCanvas(256, 4801 + v * 733, v), true);
      pTex.wrapS = pTex.wrapT = THREE.ClampToEdgeWrapping;
      const pm = ownBasic({ name: 'v48_puddle_' + v, map: pTex, transparent: true, opacity: 0.62, depthWrite: false, color: 0x6a6058 });
      pMats.push(pm);
    }
    const pa = new PartAssembler({ pA: pMats[0], pB: pMats[1] });
    for (let i = 0; i < LAY.puddles.length; i++) {
      const pz = LAY.puddles[i];
      const pg = new THREE.PlaneGeometry(pz[2] * 1.75, pz[3] * 1.75, 1, 1);
      pg.rotateX(-Math.PI / 2); pg.rotateY(pz[4] + (i % 3 === 0 ? Math.PI : 0)); pg.translate(pz[0], 0.048 + (i % 4) * 0.0006, pz[1]);
      pa.add(i % 2 ? 'pB' : 'pA', pg, '젖은 물웅덩이');
    }
    const pg = new THREE.Group(); pg.name = 'TownV48_Puddles'; group.add(pg);
    pa.build(pg, { prefix: 'TownPuddle' });
    pg.children.forEach(function (ch) { ch.renderOrder = 4; ch.receiveShadow = true; });
  }

  /* ═══ 4b. (v4.9) 흙 사이로 드러난 낡은 판석 조각 · 자갈 — 판석 고리 밖 진흙에 성기게 ═══ */
  if (useTristram) {
    const pa = new PartAssembler(M);
    const rng = rng32(0x4fa1);
    const spots = [];
    let guard = 0;
    while (spots.length < 30 && guard < 400) {
      guard += 1;
      const sx = (rng() * 2 - 1) * 18.5, sz = (rng() * 2 - 1) * 13.5;
      if (Math.hypot(sx, sz) < 8.0) continue;
      let bad = false;
      for (const b of LAY.buildings) { if (Math.hypot(sx - b.x, sz - b.z) < 5.2) { bad = true; break; } }
      if (bad) continue;
      for (const s of spots) { if (Math.hypot(sx - s[0], sz - s[1]) < 1.9) { bad = true; break; } }
      if (bad) continue;
      spots.push([sx, sz]);
    }
    for (let i = 0; i < spots.length; i++) {
      const sx = spots[i][0], sz = spots[i][1];
      const sw = 0.85 + rng() * 0.85, sd2 = 0.62 + rng() * 0.62, sh = 0.10 + rng() * 0.05;
      const g = G_box(sw, sh, sd2, { tile: 1.6 });
      g.rotateY(rng() * TAU);
      g.translate(sx, 0.03 + rng() * 0.012, sz);
      pa.add(rng() < 0.55 ? 'cobble' : (rng() < 0.5 ? 'stoneCoolDark' : 'rubbleDark'), g, '흙에 드러난 판석 조각');
      const nP = 2 + Math.floor(rng() * 2);
      for (let k = 0; k < nP; k++) {
        const a = rng() * TAU, rr = 0.7 + rng() * 0.9;
        const pg2 = G_ico(0.07 + rng() * 0.08, 0); pg2.scale(1.3, 0.7, 1.05); pg2.rotateY(rng() * 3);
        pg2.translate(sx + Math.cos(a) * (sw * 0.5 + rr), 0.04, sz + Math.sin(a) * (sd2 * 0.5 + rr));
        pa.add('rubbleDark', pg2, '자갈');
      }
    }
    const fg = new THREE.Group(); fg.name = 'TownV49_Flagstones'; group.add(fg);
    buildInto(pa, fg, 'TownFlagstone');
  }

  /* ═══ 5. 건물 키트 ═══ */
  const PBR_TILE = { rubble: 2.4, rubbleDark: 2.4, rubbleWarm: 2.4, stoneCool: 2.4, stoneCoolDark: 2.4, cobble: 2.0, darkStone: 2.6, rock: 2.6, roofSlate: 1.5, roofSlateDark: 1.5, roofSlateWarm: 1.5, roofMoss: 1.5, roofRidge: 1.5, planks: 1.5, planksDark: 1.5, iron: 1.2, ironDark: 1.2 };
  function tt(key, dflt) { return PBR_TILE[key] || dflt || 1.4; }

  // 벽면 좌표계 도우미 — front(+Z)/back(−Z)/left(−X)/right(+X) 면에 부재를 붙인다
  function wallBox(face, w, d, across, y, along, height, depth, tile) {
    let g;
    if (face === 'front' || face === 'back') {
      g = G_box(along, height, depth, { tile: tile || 1.2 });
      g.translate(across, y, (face === 'front' ? 1 : -1) * (d / 2 + depth / 2 - 0.02));
    } else {
      g = G_box(depth, height, along, { tile: tile || 1.2 });
      g.translate((face === 'right' ? 1 : -1) * (w / 2 + depth / 2 - 0.02), y, across);
    }
    return g;
  }
  function wallBrace(face, w, d, across, y, diagLen, height, thick, angle, tile) {
    let g;
    if (face === 'front' || face === 'back') {
      g = G_box(diagLen, height, thick, { tile: tile || 1.1 });
      g.rotateZ(angle);
      g.translate(across, y, (face === 'front' ? 1 : -1) * (d / 2 + thick / 2 - 0.02));
    } else {
      g = G_box(thick, height, diagLen, { tile: tile || 1.1 });
      g.rotateX(angle);
      g.translate((face === 'right' ? 1 : -1) * (w / 2 + thick / 2 - 0.02), y, across);
    }
    return g;
  }
  // 반목조 골조 — 하단 들보·상단 들보·모서리 목주·수직 목재·대각 X 버팀(층별)
  function frameFace(pa, face, w, d, y0, y1, o) {
    o = o || {};
    const len = (face === 'front' || face === 'back') ? w : d;
    const h = y1 - y0, ym = (y0 + y1) / 2;
    const mat = o.mat || 'beam';
    const th = o.thick || 0.08, bw = o.beamW || 0.17;
    const tile = tt(mat, 1.1);
    pa.add(mat, wallBox(face, w, d, 0, y0 + bw / 2, len, bw, th + 0.06, tile));
    pa.add(mat, wallBox(face, w, d, 0, y1 - bw / 2, len, bw, th + 0.06, tile));
    for (const s of [-1, 1]) pa.add(mat, wallBox(face, w, d, s * (len / 2 - 0.1), ym, 0.22, h, th + 0.08, tile));
    const bays = o.bays || Math.max(2, Math.round(len / 1.55));
    const bw2 = len / bays;
    const skip = o.skip || [];
    for (let i = 1; i < bays; i++) {
      const px = -len / 2 + i * bw2;
      let sk = false;
      for (const s of skip) if (Math.abs(px - s.x) < (s.r || 0.5)) sk = true;
      if (sk) continue;
      pa.add(mat, wallBox(face, w, d, px, ym, 0.15, h - bw * 1.6, th * 0.9, tile));
    }
    const br = o.braces || 'corners';
    if (br !== 'none') {
      for (let i = 0; i < bays; i++) {
        const cx = -len / 2 + (i + 0.5) * bw2;
        const edge = (i === 0 || i === bays - 1);
        let doX = false;
        if (br === 'all') doX = true; else if (br === 'odd') doX = (i % 2 === 0); else if (br === 'corners') doX = edge; else if (br === 'mid') doX = !edge;
        if (!doX) continue;
        let sk = false;
        for (const s of skip) if (Math.abs(cx - s.x) < (s.r || 0.5) + bw2 * 0.12) sk = true;
        if (sk) continue;
        const dv = h - bw * 2 - 0.06, dh = bw2 - 0.26;
        const bL = Math.hypot(dh, dv), ang = Math.atan2(dv, dh);
        pa.add(mat, wallBrace(face, w, d, cx, ym, bL, 0.13, th * 0.85, ang, tile));
        pa.add(mat, wallBrace(face, w, d, cx, ym, bL, 0.13, th * 0.85, -ang, tile));
      }
    }
    if (o.rails && o.rails.length) for (const f of o.rails) pa.add(mat, wallBox(face, w, d, 0, lerp(y0, y1, f), len, 0.13, th * 0.85, tile));
  }

  // 돌출 창문 — 납유리 발광 평면 + 3D 목재 창틀(상인방·턱·창대·창살) + 덧창(shutter)
  function addWindow(pa, key, x, y, z, w, h, ry, o) {
    o = o || {};
    const rg = ry || 0, cs = Math.cos(rg), sn = Math.sin(rg);
    function xf(g, ox, oy, oz) {
      if (ox) g.translate(ox, 0, 0);
      if (oy) g.translate(0, oy, 0);
      if (oz) g.translate(0, 0, oz);
      g.rotateY(rg);
      g.translate(x, y, z);
      return g;
    }
    pa.add(key, xf(new THREE.PlaneGeometry(w, h), 0, 0, 0.035), '호박색 납유리 창');
    const bm = o.frameMat || 'beam';
    const bt = tt(bm, 1.1);
    pa.add(bm, xf(G_box(w + 0.30, 0.15, 0.16, { tile: bt }), 0, h / 2 + 0.085, 0.07), '창 상인방');
    pa.add(bm, xf(G_box(w + 0.42, 0.11, 0.26, { tile: bt }), 0, -h / 2 - 0.075, 0.10), '창 턱(창대)');
    pa.add(bm, xf(G_box(0.11, h + 0.06, 0.14, { tile: bt }), -(w / 2 + 0.04), 0, 0.06), '창 좌틀');
    pa.add(bm, xf(G_box(0.11, h + 0.06, 0.14, { tile: bt }), (w / 2 + 0.04), 0, 0.06), '창 우틀');
    pa.add(bm, xf(G_box(0.05, h, 0.05, { tile: bt }), 0, 0, 0.06), '창 세로 창살');
    pa.add(bm, xf(G_box(w, 0.05, 0.05, { tile: bt }), 0, 0, 0.06), '창 가로 창살');
    if (o.shutters) {
      for (const s of [-1, 1]) {
        const g = G_box(w * 0.46, h + 0.02, 0.05, { tile: tt('planksDark', 1.5) });
        g.translate(s * w * 0.24, 0, 0);
        g.rotateY(s * 0.5);
        g.translate(s * (w / 2 + w * 0.16), 0, 0.10);
        pa.add('planksDark', xf(g), '덧창');
      }
    }
    void cs; void sn;
  }

  // 벽등(난로 랜턴) — 철제 아암 + 등갓 유리(+글로우 스프라이트는 호출부에서 localGlowPts)
  function addWallLantern(pa, x, y, z, ry) {
    const rg = ry || 0;
    function xf(g) { g.rotateY(rg); g.translate(x, y, z); return g; }
    pa.add('iron', xf(place(G_box(0.055, 0.055, 0.44, { tile: 1.2 }), 0, 0, 0.22)), '벽등 아암');
    pa.add('iron', xf(place(G_box(0.04, 0.18, 0.04, { tile: 1.2 }), 0, -0.10, 0.42)), '벽등 걸이');
    pa.add('iron', xf(place(G_cyl(0.14, 0.10, 0.07, 6, { tile: 1.2 }), 0, -0.215, 0.42)), '벽등 등갓');
    pa.add('lampGlass', xf(place(G_cyl(0.085, 0.105, 0.24, 6, { tile: 0.3 }), 0, -0.36, 0.42)), '벽등 호박 등 유리');
    pa.add('lampCore', xf(place(G_cyl(0.034, 0.05, 0.13, 5, { tile: 0.2 }), 0, -0.37, 0.42)), '벽등 불꽃 심지');
    pa.add('iron', xf(place(G_coneUp(0.13, 0.12, 6), 0, -0.17, 0.42)), '벽등 꼭지');
  }
  function G_coneUp(r, h, seg) { const g = new THREE.ConeGeometry(r, h, seg); return g; }

  // 글로우 스프라이트를 건물 로컬 좌표에 추가
  function addLocalGlows(hg, pts, mat, scale, list, pulse) {
    for (let i = 0; i < pts.length; i++) {
      const sp = new THREE.Sprite(mat);
      sp.position.set(pts[i][0], pts[i][1], pts[i][2]);
      sp.scale.set(pts[i][3] || scale, pts[i][3] || scale, 1); sp.renderOrder = 8; sp.name = 'TownV48_Glow';
      hg.add(sp);
      if (list) list.push({ spr: sp, baseScale: pts[i][3] || scale, ph: i * 1.7 + (pulse || 0) });
    }
  }

  // 경사 지붕 — 용마루 axis 'x'|'z' · 서까래 끝·처마 들보·용마루 덮개·박공 널·박공 삼각벽·왕대공
  function addGabledRoof(pa, o) {
    const tile = tt(o.mat, 1.5);
    const ov = o.ov === undefined ? 0.52 : o.ov;
    const len = o.len, span = o.span, rise = o.rise, y = o.y, cx = o.cx || 0, cz = o.cz || 0;
    const trim = o.trimKey || 'beam', tt2 = tt(trim, 1.1);
    const hl = len / 2 + ov, hs = span / 2 + ov;
    const slope = Math.hypot(hs, rise), ang = Math.atan2(rise, hs);
    const uT = (hl * 2) / tile, vT = slope / tile;
    const uo = o.uOff || 0, vo = o.vOff || 0;
    if (o.axis !== 'z') {
      const geos = gableRoofGeosX(len, span, rise, ov, tile, uo, vo);
      pa.add(o.mat, geos[0].translate(cx, y, cz), '박공 지붕 앞면');
      pa.add(o.mat, geos[1].translate(cx, y, cz), '박공 지붕 뒷면');
      pa.add('roofRidge', place(G_cyl(0.10, 0.13, hl * 2 + 0.14, 8, { tile: 1.5, keepRes: true }), cx, y + rise + 0.05, cz, 0, 0, Math.PI / 2), '용마루 덮개');
      for (const sz of [-1, 1]) {
        pa.add(trim, place(G_box(hl * 2 + 0.06, 0.17, 0.10, { tile: tt2 }), cx, y - 0.09, cz + sz * (hs - 0.04)), '처마 들보');
        if (o.rafters !== false) {
          const n = Math.max(3, Math.round((hl * 2) / 0.64));
          for (let i = 0; i <= n; i++) {
            const px = cx - hl + 0.16 + (hl * 2 - 0.32) * (i / n);
            pa.add(trim, place(G_box(0.085, 0.10, 0.52, { tile: tt2 }), px, y - 0.15, cz + sz * (hs - 0.22), sz * 0.52), '서까래 끝');
          }
        }
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const g = G_box(0.10, 0.21, slope, { tile: tt2 });
        g.rotateX(sz > 0 ? ang : -ang);
        g.translate(cx + sx * (hl - 0.01), y + rise / 2 + 0.015, cz + sz * hs / 2);
        pa.add(trim, g, '박공 널');
      }
      if (o.gableKey) {
        for (const sx of [-1, 1]) {
          const eg = gableEndGeoX(span, rise, o.gableThick || 0.16);
          eg.translate(cx + sx * (len / 2 - 0.08), y, cz);
          pa.add(o.gableKey, eg, '박공 삼각벽');
          pa.add(trim, place(G_box(0.13, rise * 0.86, 0.15, { tile: tt2 }), cx + sx * (len / 2 + 0.02), y + rise * 0.40, cz), '박공 왕대공');
          pa.add(trim, place(G_box(0.13, 0.14, span * 0.52, { tile: tt2 }), cx + sx * (len / 2 + 0.02), y + rise * 0.42, cz), '박공 수평띠');
          for (const sz of [-1, 1]) {
            const g = G_box(0.12, 0.13, slope * 0.68, { tile: tt2 });
            g.rotateX(sz > 0 ? ang : -ang);
            g.translate(cx + sx * (len / 2 + 0.02), y + rise * 0.30 + 0.1, cz + sz * hs * 0.33);
            pa.add(trim, g, '박공 버팀 들보');
          }
        }
      }
    } else {
      const geos = gableRoofGeosZ(len, span, rise, ov, tile, uo, vo);
      pa.add(o.mat, geos[0].translate(cx, y, cz), '박공 지붕 +X면');
      pa.add(o.mat, geos[1].translate(cx, y, cz), '박공 지붕 −X면');
      pa.add('roofRidge', place(G_cyl(0.10, 0.13, hl * 2 + 0.14, 8, { tile: 1.5, keepRes: true }), cx, y + rise + 0.05, cz, Math.PI / 2), '용마루 덮개');
      for (const sx of [-1, 1]) {
        pa.add(trim, place(G_box(0.10, 0.17, hl * 2 + 0.06, { tile: tt2 }), cx + sx * (hs - 0.04), y - 0.09, cz), '처마 들보');
        if (o.rafters !== false) {
          const n = Math.max(3, Math.round((hl * 2) / 0.64));
          for (let i = 0; i <= n; i++) {
            const pz = cz - hl + 0.16 + (hl * 2 - 0.32) * (i / n);
            pa.add(trim, place(G_box(0.52, 0.10, 0.085, { tile: tt2 }), cx + sx * (hs - 0.22), y - 0.15, pz, 0, 0, sx * 0.52), '서까래 끝');
          }
        }
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const g = G_box(slope, 0.21, 0.10, { tile: tt2 });
        g.rotateZ(sx > 0 ? -ang : ang);
        g.translate(cx + sx * hs / 2, y + rise / 2 + 0.015, cz + sz * (hl - 0.01));
        pa.add(trim, g, '박공 널');
      }
      if (o.gableKey) {
        for (const sz of [-1, 1]) {
          const eg = gableEndGeoZ(span, rise, o.gableThick || 0.16);
          eg.translate(cx, y, cz + sz * (len / 2 - 0.08));
          pa.add(o.gableKey, eg, '박공 삼각벽');
          pa.add(trim, place(G_box(0.15, rise * 0.86, 0.13, { tile: tt2 }), cx, y + rise * 0.40, cz + sz * (len / 2 + 0.02)), '박공 왕대공');
          pa.add(trim, place(G_box(span * 0.52, 0.14, 0.13, { tile: tt2 }), cx, y + rise * 0.42, cz + sz * (len / 2 + 0.02)), '박공 수평띠');
          for (const sx of [-1, 1]) {
            const g = G_box(slope * 0.68, 0.13, 0.12, { tile: tt2 });
            g.rotateZ(sx > 0 ? -ang : ang);
            g.translate(cx + sx * hs * 0.33, y + rise * 0.30 + 0.1, cz + sz * (len / 2 + 0.02));
            pa.add(trim, g, '박공 버팀 들보');
          }
        }
      }
    }
  }

  // 박공 다락창(주점 교차 박공) — 앞쪽(+Z) 박공면에 창이 있는 작은 반목조 돌출부
  function addDormer(pa, o) {
    // o: { x, y, z, gw, gd, gh, rise, wallKey, roofMat, winKey, trimKey, uOff }
    const gw = o.gw, gd = o.gd, gh = o.gh, rise = o.rise;
    const x = o.x, y = o.y, z = o.z; // y = 바닥 높이, z = 앞벽 평면
    // 앞벽 · 좌우 벽
    pa.add(o.wallKey, place(G_box(gw, gh, 0.16, { tile: 1.1 }), x, y + gh / 2, z - 0.08), '다락창 앞벽');
    for (const sx of [-1, 1]) pa.add(o.wallKey, place(G_box(0.15, gh, gd, { tile: 1.1 }), x + sx * (gw / 2 - 0.07), y + gh / 2, z - gd / 2), '다락창 측벽');
    // 앞벽 반목조(수직 2 + 상하 들보) + 창
    const tm = o.trimKey || 'beam';
    const t2 = tt(tm, 1.1);
    for (const sx of [-1, 1]) pa.add(tm, place(G_box(0.16, gh, 0.12, { tile: t2 }), x + sx * (gw / 2 - 0.12), y + gh / 2, z + 0.03), '다락창 모서리 목주');
    pa.add(tm, place(G_box(gw + 0.06, 0.15, 0.12, { tile: t2 }), x, y + gh - 0.075, z + 0.03), '다락창 상단 들보');
    pa.add(tm, place(G_box(gw + 0.06, 0.14, 0.12, { tile: t2 }), x, y + 0.07, z + 0.03), '다락창 하단 들보');
    addWindow(pa, o.winKey || 'winA', x, y + gh * 0.52, z + 0.01, gw * 0.46, gh * 0.56, 0, { frameMat: tm });
    // 작은 박공 지붕(용마루 Z축 — 박공면이 정면 +Z)
    addGabledRoof(pa, { axis: 'z', cx: x, cz: z - gd / 2 + 0.10, len: gd, span: gw, rise: rise, ov: 0.26, y: y + gh, mat: o.roofMat || 'roofSlateDark', trimKey: tm, gableKey: o.wallKey, gableThick: 0.14, uOff: o.uOff || 0, vOff: 0.2 });
  }

  /* ── 건물 빌더 ── */
  function buildHouse(def) {
    const isTavern = def.kind === 'tavern';
    const isSmithy = def.kind === 'smithy';
    const floors = def.floors || (isTavern ? 2 : 1);
    const w = def.w, d = def.d;
    const hg = new THREE.Group(); hg.name = 'TownV48_Bld_' + def.id; hg.position.set(def.x, 0, def.z); hg.rotation.y = def.ry; group.add(hg);
    const pa = new PartAssembler(M);
    const rnd = rng32(0x5100 + def.id.length * 97 + Math.round(Math.abs(def.x) * 13 + Math.abs(def.z) * 7));
    const baseH = isTavern ? 0.78 : 0.62;
    // v4.9 뉴 트리스트람 비율 — 처마 5.0~5.9m (7등신 영웅 키 2.0m의 2.5~3배)
    //   · 2층 민가(loft): 기단 0.62 + 1층 2.70 + 내민 층 0.04 + 2층 1.65 = 처마 5.01m (2.51×)
    //   · 대장간(높은 화덕 홀): 0.62 + 4.63 = 처마 5.25m (2.63×)
    //   · 여관(2층): 0.78 + 3.10 + 0.04 + 1.95 = 처마 5.87m (2.94×)
    const h1 = isTavern ? 3.10 : (isSmithy ? 4.63 : 2.70);
    const h2 = floors === 2 ? (isTavern ? 1.95 : 1.65) : 0;
    const uOff = rnd() * 0.9, vOff = rnd() * 0.9;
    // 벽 재질 — 시안처럼 주점·대장간은 석조 1층 + 회벽 2층, 민가도 일부 석조 1층
    const stoneGround = isTavern || isSmithy || def.id === 'houseB' || def.id === 'houseD';
    const wallKey = (isTavern || isSmithy) ? 'rubble' : (stoneGround ? 'rubbleWarm' : (rnd() < 0.5 ? 'plaster' : 'plasterWarm'));
    const upperKey = isTavern ? 'plasterWarm' : (stoneGround ? (rnd() < 0.5 ? 'plaster' : 'plasterWarm') : wallKey);
    const roofKey = isTavern ? 'roofSlateDark' : (isSmithy ? 'roofSlate' : ['roofSlate', 'roofSlateDark', 'roofSlateWarm', 'roofMoss'][Math.floor(rnd() * 4) % 4]);
    const gableFront = (def.id === 'houseB' || def.id === 'houseC'); // 용마루 Z축(박공면이 광장 정면)
    const glowPts = []; // 호박빛 창문/랜턴 헤일로(로컬)

    // ① 석조 기단 + 1층 벽체
    pa.add(stoneGround ? 'rubbleDark' : 'rubbleDark', place(G_box(w + 0.42, baseH, d + 0.42, { tile: tt('rubbleDark') }), 0, baseH / 2, 0), '건물 석조 기단');
    pa.add(wallKey, place(G_box(w, h1, d, { tile: tt(wallKey, 1.6) }), 0, baseH + h1 / 2, 0), '1층 벽체');

    // ② 1층 반목조(4면 골조) — 석조 1층은 모서리·상하 들보만, 회벽은 대각 버팀까지
    const doorX = isTavern ? -w * 0.16 : (isSmithy ? 0 : (rnd() - 0.5) * w * 0.22);
    const skipDoor = isSmithy ? [] : [{ x: doorX, r: 0.95 }];
    const g1braces = stoneGround ? 'corners' : (rnd() < 0.5 ? 'corners' : 'odd');
    frameFace(pa, 'front', w, d, baseH, baseH + h1, { mat: 'beam', skip: skipDoor.concat(isSmithy ? [{ x: 0, r: 1.9 }] : []), braces: isSmithy ? 'none' : g1braces, bays: Math.max(3, Math.round(w / 1.9)), rails: isSmithy ? [0.58] : null });
    frameFace(pa, 'back', w, d, baseH, baseH + h1, { mat: 'beam', braces: isSmithy ? 'none' : 'corners', bays: Math.max(2, Math.round(w / 2.2)), rails: isSmithy ? [0.58] : null });
    frameFace(pa, 'left', w, d, baseH, baseH + h1, { mat: 'beam', braces: isSmithy ? 'none' : 'corners', bays: Math.max(2, Math.round(d / 1.8)), rails: isSmithy ? [0.58] : null });
    frameFace(pa, 'right', w, d, baseH, baseH + h1, { mat: 'beam', braces: isSmithy ? 'none' : 'corners', bays: Math.max(2, Math.round(d / 1.8)), rails: isSmithy ? [0.58] : null });
    if (isSmithy) {
      // v4.9 — 높아진 대장간 화덕 홀: 중간 허리띠 들보(4면)로 1.5층 비율을 잡는다
      pa.add('beam', wallBox('front', w, d, 0, baseH + 2.72, w, 0.17, 0.09, tt('beam', 1.1)), '대장간 중간 허리띠 들보 앞');
      pa.add('beam', wallBox('back', w, d, 0, baseH + 2.72, w, 0.17, 0.09, tt('beam', 1.1)), '대장간 중간 허리띠 들보 뒤');
      pa.add('beam', wallBox('left', w, d, 0, baseH + 2.72, d, 0.17, 0.09, tt('beam', 1.1)), '대장간 중간 허리띠 들보 좌');
      pa.add('beam', wallBox('right', w, d, 0, baseH + 2.72, d, 0.17, 0.09, tt('beam', 1.1)), '대장간 중간 허리띠 들보 우');
    }

    // ③ 2층 내민 반목조 상층(젯티) — 바닥 들보 끝·버팀 괄호·회벽·촘촘한 X자 골조
    let bodyTop = baseH + h1;
    let wTop = w, dTop = d;
    if (floors === 2) {
      const w2 = w + 0.56, d2 = d + 0.56;
      wTop = w2; dTop = d2;
      // 내민 층 바닥 들보(하단 띠) + 상단 띠
      pa.add('beam', place(G_box(w2 + 0.14, 0.24, d2 + 0.14, { tile: tt('beam', 1.1) }), 0, bodyTop + 0.10, 0), '2층 내민 들보');
      pa.add('beam', place(G_box(w2 + 0.12, 0.19, d2 + 0.12, { tile: tt('beam', 1.1) }), 0, bodyTop + h2 - 0.06, 0), '2층 상단 들보');
      // 내민 들보 끝(장부) — 앞뒤면에 촘촘히 튀어나온 목재 끝
      for (const sz of [-1, 1]) {
        const nJ = Math.max(6, Math.round(w2 / 0.62));
        for (let i = 0; i <= nJ; i++) {
          const px = -w2 / 2 + 0.16 + (w2 - 0.32) * (i / nJ);
          pa.add('beam', place(G_box(0.13, 0.15, 0.24, { tile: tt('beam', 1.1) }), px, bodyTop + 0.09, sz * (d2 / 2 + 0.06)), '내민 들보 끝');
        }
      }
      // 모서리 버팀 괄호(대각 목재)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const g = G_box(0.14, 0.62, 0.14, { tile: tt('beam', 1.1) });
        g.rotateZ(sx * (Math.PI / 4));
        g.translate(sx * (w / 2 + 0.02), bodyTop - 0.22, sz * (d / 2 - 0.24));
        pa.add('beam', g, '2층 버팀 괄호');
        const g2 = G_box(0.14, 0.62, 0.14, { tile: tt('beam', 1.1) });
        g2.rotateX(-sz * (Math.PI / 4));
        g2.translate(sx * (w / 2 - 0.24), bodyTop - 0.22, sz * (d / 2 + 0.02));
        pa.add('beam', g2, '2층 버팀 괄호 측면');
      }
      pa.add(upperKey, place(G_box(w2, h2, d2, { tile: tt(upperKey, 1.6) }), 0, bodyTop + h2 / 2 + 0.04, 0), '2층 내민 벽체');
      // 2층 골조 — 수직 목재 촘촘 + 대각 X자(시안의 하프팀버 격자)
      frameFace(pa, 'front', w2, d2, bodyTop + 0.14, bodyTop + h2 - 0.02, { mat: 'beam', braces: 'all', bays: Math.max(4, Math.round(w2 / 1.65)) });
      frameFace(pa, 'back', w2, d2, bodyTop + 0.14, bodyTop + h2 - 0.02, { mat: 'beam', braces: 'odd', bays: Math.max(3, Math.round(w2 / 1.9)) });
      frameFace(pa, 'left', w2, d2, bodyTop + 0.14, bodyTop + h2 - 0.02, { mat: 'beam', braces: 'all', bays: Math.max(2, Math.round(d2 / 1.7)) });
      frameFace(pa, 'right', w2, d2, bodyTop + 0.14, bodyTop + h2 - 0.02, { mat: 'beam', braces: 'all', bays: Math.max(2, Math.round(d2 / 1.7)) });
      bodyTop += h2 + 0.04;
      // 2층 앞면 수평 허리띠
      pa.add('beam', wallBox('front', w2, d2, 0, bodyTop - h2 * 0.5, w2, 0.13, 0.075, tt('beam', 1.1)), '2층 허리띠');
    }

    // ④ 지붕 — 박공 방향(용마루 X / Z)별
    const ov = isTavern ? 0.66 : 0.54;
    if (!gableFront) {
      const span = dTop, len = wTop;
      const rise = Math.max(1.9, span * 0.5 * (isTavern ? 0.74 : 0.92));
      const roofY = bodyTop + 0.04;
      addGabledRoof(pa, { axis: 'x', cx: 0, cz: 0, len: len, span: span, rise: rise, ov: ov, y: roofY, mat: roofKey, trimKey: 'beam', gableKey: upperKey, gableThick: 0.16, uOff: uOff, vOff: vOff });
      // 주점 — 정면 경사면에 교차 박공 다락창 2개(시안의 층진 지붕)
      const hsR = span / 2 + ov;
      const zAtRoofH = function (h) { return hsR * (1 - h / rise); };
      if (isTavern) {
        const dH = rise * 0.26; // 지붕면 위로 올라온 높이
        const dz = zAtRoofH(dH) + 0.24;
        addDormer(pa, { x: -len * 0.24, y: roofY + dH - 0.42, z: dz, gw: 1.95, gd: 2.6, gh: 1.42, rise: 1.05, wallKey: 'plasterWarm', roofMat: 'roofSlateDark', winKey: 'winA', trimKey: 'beam', uOff: uOff + 0.2 });
        addDormer(pa, { x: len * 0.20, y: roofY + dH - 0.42, z: dz, gw: 1.78, gd: 2.4, gh: 1.34, rise: 0.96, wallKey: 'plasterWarm', roofMat: 'roofSlateDark', winKey: 'winB', trimKey: 'beam', uOff: uOff + 0.55 });
      }
      if (def.id === 'houseD') {
        // 민가 D — 현관 위 작은 교차 박공
        const dH2 = rise * 0.22;
        addDormer(pa, { x: 0.3, y: roofY + dH2 - 0.36, z: zAtRoofH(dH2) + 0.2, gw: 1.72, gd: 2.1, gh: 1.2, rise: 0.86, wallKey: upperKey, roofMat: roofKey, winKey: 'winB', trimKey: 'beam', uOff: uOff + 0.3 });
      }
    } else {
      // 용마루 Z축 — 박공면이 광장 정면(+Z)을 향하는 시안풍 민가
      const span = wTop, len = dTop;
      const rise = Math.max(1.9, span * 0.5 * 0.86);
      const roofY = bodyTop + 0.04;
      addGabledRoof(pa, { axis: 'z', cx: 0, cz: 0, len: len, span: span, rise: rise, ov: ov, y: roofY, mat: roofKey, trimKey: 'beam', gableKey: upperKey, gableThick: 0.16, uOff: uOff, vOff: vOff });
    }

    // ⑤ 창문·문·랜턴
    const winKeys = ['winA', 'winB', 'winC'];
    const glowKeyAt = function (x00, y00, z00) { glowPts.push([x00, y00, z00]); };
    if (isSmithy) {
      // 대장간 — 앞면 열린 화덕 개구부(용광로 불빛) + 화덕 위 석조 후드
      const fw = 2.7, fh = 2.05;
      const fo = new THREE.PlaneGeometry(fw, fh);
      fo.translate(0, baseH + 0.30 + fh / 2, d / 2 + 0.045);
      pa.add('winA', fo, '대장간 화덕 개구부 불빛');
      pa.add('beam', place(G_box(fw + 0.42, 0.24, 0.22, { tile: tt('beam', 1.1) }), 0, baseH + 0.30 + fh + 0.12, d / 2 + 0.08), '화덕 상인방');
      for (const sx of [-1, 1]) pa.add('rubbleDark', place(G_box(0.30, fh + 0.34, 0.24, { tile: tt('rubbleDark') }), sx * (fw / 2 + 0.14), baseH + 0.30 + fh / 2, d / 2 + 0.08), '화덕 돌문설주');
      // 화덕 위 경사 석조 후드
      const hood = G_box(fw + 0.5, 0.5, 0.5, { tile: tt('rubbleDark') }); hood.rotateX(0.35); hood.translate(0, baseH + 0.30 + fh + 0.5, d / 2 + 0.02); pa.add('rubbleDark', hood, '화덕 후드');
      addWindow(pa, 'winB', -w * 0.34, baseH + 1.8, d / 2 + 0.04, 0.86, 1.08, 0, { shutters: false });
      addWindow(pa, 'winC', w * 0.34, baseH + 1.8, d / 2 + 0.04, 0.86, 1.08, 0, {});
      addWindow(pa, 'winC', w / 2 + 0.04, baseH + 1.85, 0.4, 0.86, 1.02, Math.PI / 2, {});
      // v4.9 — 높아진 대장간 위층(loft) 작은 창 2개
      addWindow(pa, 'winB', -w * 0.26, baseH + 3.62, d / 2 + 0.04, 0.72, 0.86, 0, { shutters: false });
      addWindow(pa, 'winA', w * 0.26, baseH + 3.62, d / 2 + 0.04, 0.72, 0.86, 0, {});
      glowKeyAt(-w * 0.26, baseH + 3.62, d / 2 + 0.22);
      glowKeyAt(w * 0.26, baseH + 3.62, d / 2 + 0.22);
      // 열린 화덕 헛간(앞쪽 처마 + 기둥 2) — createForgeProps 화덕이 이 아래에 선다
      const shD = 2.15, shW = w * 0.72, shY0 = baseH + h1 - 0.12, shY1 = shY0 + 0.48;
      {
        const fn = function (u, v) { return [lerp(-shW / 2, shW / 2, u), shY1 - v * 0.5, d / 2 + 0.05 + v * shD]; };
        pa.add('roofSlate', G_patch(fn, 2, 1, { uTile: shW / 1.5, vTile: shD / 1.5, thick: 0.11, keepRes: true, uOff: uOff + 0.3 }), '대장간 헛간 지붕');
        for (const sx of [-1, 1]) {
          pa.add('beam', place(G_box(0.17, shY0 + 0.02, 0.17, { tile: tt('beam', 1.1) }), sx * (shW / 2 - 0.16), (shY0 + 0.02) / 2, d / 2 + shD - 0.14), '헛간 기둥');
          pa.add('beam', place(G_box(0.2, 0.16, 0.2, { tile: tt('beam', 1.1) }), sx * (shW / 2 - 0.16), shY1 - 0.42, d / 2 + shD - 0.14), '헛간 들보 받침');
        }
        pa.add('beam', place(G_box(shW, 0.16, 0.16, { tile: tt('beam', 1.1) }), 0, shY1 - 0.4, d / 2 + shD - 0.14), '헛간 앞 들보');
      }
      glowKeyAt(0, baseH + 1.35, d / 2 + 0.35); // 화덕 불빛
      glowKeyAt(-w * 0.34, baseH + 1.8, d / 2 + 0.22);
      glowKeyAt(w * 0.34, baseH + 1.8, d / 2 + 0.22);
      addWallLantern(pa, -1.75, baseH + 2.62, d / 2 + 0.04, 0);
      glowKeyAt(-1.75, baseH + 2.28, d / 2 + 0.5);
    } else {
      // 1층 창문 + 문
      const nWin1 = isTavern ? 3 : Math.max(1, Math.floor(w / 2.9));
      for (let i = 0; i < nWin1; i++) {
        const wx = isTavern ? (-w * 0.335 + i * 2.1) : (-w / 2 + (w * (i + 0.5)) / nWin1);
        if (Math.abs(wx - doorX) < 1.15) continue;
        const ww = isTavern ? 1.12 : 0.95, wh = isTavern ? 1.34 : 1.14;
        addWindow(pa, winKeys[i % 3], wx, baseH + h1 * 0.60, d / 2 + 0.04, ww, wh, 0, { shutters: !isTavern && rnd() < 0.85 });
        glowKeyAt(wx, baseH + h1 * 0.60, d / 2 + 0.26);
      }
      // 측면 1층 창
      addWindow(pa, 'winC', w / 2 + 0.04, baseH + h1 * 0.58, 0.3, 0.86, 1.02, Math.PI / 2, {});
      addWindow(pa, 'winB', -w / 2 - 0.04, baseH + h1 * 0.58, -0.2, 0.86, 1.02, -Math.PI / 2, {});
      glowKeyAt(w / 2 + 0.24, baseH + h1 * 0.58, 0.3);
      // 2층 창문 1열(앞면)+ 측면
      if (floors === 2) {
        const w2 = w + 0.56, d2 = d + 0.56;
        const nWin2 = isTavern ? 4 : Math.max(2, Math.floor(w2 / 2.4));
        for (let i = 0; i < nWin2; i++) {
          const wx = -w2 / 2 + (w2 * (i + 0.5)) / nWin2;
          const ww = isTavern ? 1.02 : 0.9, wh = isTavern ? 1.24 : 1.04;
          addWindow(pa, winKeys[(i + 1) % 3], wx, bodyTop - h2 * 0.50, d2 / 2 + 0.04, ww, wh, 0, {});
          glowKeyAt(wx, bodyTop - h2 * 0.50, d2 / 2 + 0.24);
        }
        for (const sx of [-1, 1]) {
          addWindow(pa, 'winC', sx * (w2 / 2 + 0.04), bodyTop - h2 * 0.50, -0.2, 0.86, 0.98, sx * Math.PI / 2, {});
          glowKeyAt(sx * (w2 / 2 + 0.24), bodyTop - h2 * 0.50, -0.2);
        }
      }
      // 문(아치형 판문) + 돌계단 + 문 옆 랜턴
      pa.add('rubbleDark', place(G_box(1.62, 0.28, 1.05, { tile: tt('rubbleDark') }), doorX, 0.14, d / 2 + 0.62), '문 앞 돌계단');
      pa.add('rubbleDark', place(G_box(1.42, 0.24, 0.56, { tile: tt('rubbleDark') }), doorX, 0.40, d / 2 + 0.36), '문 앞 2단 계단');
      // 아치형 문틀 — 판문 + 반원 아치 꼭대기(판재) + 아치 테두리 목재 반링
      pa.add('planksDark', place(G_box(1.10, 1.86, 0.12, { tile: tt('planksDark') }), doorX, baseH + 0.92, d / 2 + 0.05), '아치 판문');
      pa.add('planksDark', G_halfDiscGeo(doorX, baseH + 1.84, d / 2 + 0.05, 0.55, 0.12), '문 아치 꼭대기 판재');
      pa.add('beam', G_archDoorGeo(doorX, baseH + 1.84, d / 2 + 0.07, 0.72, 0.55, 0.17), '문 아치 테두리');
      pa.add('beam', place(G_box(0.14, 1.94, 0.18, { tile: tt('beam', 1.1) }), doorX - 0.62, baseH + 0.93, d / 2 + 0.07), '문 왼 설주');
      pa.add('beam', place(G_box(0.14, 1.94, 0.18, { tile: tt('beam', 1.1) }), doorX + 0.62, baseH + 0.93, d / 2 + 0.07), '문 오른 설주');
      // 문 판재 세로 줄 + 철제 경첩·손잡이
      for (const k of [-0.3, 0.0, 0.3]) pa.add('beam', place(G_box(0.035, 1.9, 0.03, { tile: 1.0 }), doorX + k, baseH + 0.96, d / 2 + 0.115), '문 판재 이음');
      for (const hy of [baseH + 0.62, baseH + 1.42]) pa.add('ironDark', place(G_box(0.52, 0.065, 0.04, { tile: 1.2 }), doorX - 0.28, hy, d / 2 + 0.12), '문 경첩');
      pa.add('iron', place(G_sphere(0.055, 8, 6), doorX + 0.36, baseH + 1.04, d / 2 + 0.14), '문 손잡이');
      // 문 위 작은 처마(민가)
      if (!isTavern) {
        const cw = 1.9, cd = 0.62;
        const fnc = function (u, v) { return [lerp(doorX - cw / 2, doorX + cw / 2, u), baseH + 2.34 - v * 0.26, d / 2 + 0.04 + v * cd]; };
        pa.add(roofKey, G_patch(fnc, 1, 1, { uTile: cw / 1.5, vTile: cd / 1.5, thick: 0.09, keepRes: true }), '문 위 작은 처마');
        for (const sx of [-1, 1]) pa.add('beam', place(G_box(0.1, 0.1, cd, { tile: tt('beam', 1.1) }), doorX + sx * (cw / 2 - 0.1), baseH + 2.22, d / 2 + cd / 2), '처마 받침');
      }
      addWallLantern(pa, doorX + 0.95, baseH + 2.08, d / 2 + 0.04, 0);
      glowKeyAt(doorX + 0.95, baseH + 1.70, d / 2 + 0.5);
    }

    // ⑥ 굴뚝(석조) + 연기 — 주점은 큰 외부 석조 굴뚝 + 지붕 굴뚝
    const roofSpan = gableFront ? wTop : dTop;
    const riseApprox = Math.max(1.9, roofSpan * 0.5 * (gableFront ? 0.86 : (isTavern ? 0.74 : 0.92)));
    const chimX = isTavern ? w * 0.30 : (isSmithy ? -w * 0.30 : w * 0.25);
    const chimZ = isTavern ? -d * 0.12 : (isSmithy ? -d * 0.22 : -d * 0.16);
    const chimH = bodyTop + riseApprox * 0.86 + 1.15;
    const cw2 = isTavern ? 0.92 : 0.72;
    pa.add('rubbleDark', place(G_box(cw2, chimH, cw2, { tile: tt('rubbleDark') }), chimX, chimH / 2, chimZ), '석조 굴뚝');
    pa.add('rubble', place(G_box(cw2 + 0.2, 0.22, cw2 + 0.2, { tile: tt('rubble') }), chimX, chimH + 0.02, chimZ), '굴뚝 상단 띠');
    pa.add('darkStone', place(G_box(cw2 - 0.22, 0.26, cw2 - 0.22, { tile: tt('darkStone') }), chimX, chimH + 0.24, chimZ), '굴뚝 연도');
    const wx = def.x + Math.cos(def.ry) * chimX + Math.sin(def.ry) * chimZ;
    const wz = def.z - Math.sin(def.ry) * chimX + Math.cos(def.ry) * chimZ;
    smokeEmitters.push({ x: wx, y: chimH + 0.55, z: wz, spd: 0.30 + rnd() * 0.14 });
    if (isTavern) {
      // 주점 둘째 굴뚝(용마루 근처, 시안의 우뚝 솟은 석조 굴뚝)
      const cx2 = -w * 0.06, cz2 = -d * 0.06, h2c = bodyTop + riseApprox * 1.02 + 1.35;
      const cw3 = 0.98;
      pa.add('rubble', place(G_box(cw3, h2c, cw3, { tile: tt('rubble') }), cx2, h2c / 2, cz2), '주점 큰 굴뚝');
      pa.add('rubbleDark', place(G_box(cw3 + 0.22, 0.26, cw3 + 0.22, { tile: tt('rubbleDark') }), cx2, h2c + 0.04, cz2), '큰 굴뚝 상단 띠');
      pa.add('darkStone', place(G_box(cw3 - 0.24, 0.30, cw3 - 0.24, { tile: tt('darkStone') }), cx2, h2c + 0.30, cz2), '큰 굴뚝 연도');
      for (const s of [-1, 1]) pa.add('darkStone', place(G_cyl(0.10, 0.12, 0.3, 8, { tile: tt('darkStone') }), cx2 + s * 0.24, h2c + 0.56, cz2), '굴뚝 토관');
      const wx2 = def.x + Math.cos(def.ry) * cx2 + Math.sin(def.ry) * cz2;
      const wz2 = def.z - Math.sin(def.ry) * cx2 + Math.cos(def.ry) * cz2;
      smokeEmitters.push({ x: wx2, y: h2c + 0.72, z: wz2, spd: 0.25 + rnd() * 0.1 });
      // 주점 간판 — 철제 브래킷 + 사슬 + 양면 그림 간판(맥주잔 문장)
      const sx2 = doorX + 1.95, sy2 = baseH + 2.45, sz2 = d / 2;
      pa.add('ironDark', place(G_box(0.07, 0.07, 1.12, { tile: 1.2 }), sx2, sy2, sz2 + 0.56), '주점 간판 브래킷');
      pa.add('ironDark', place(G_box(0.06, 0.44, 0.06, { tile: 1.2 }), sx2, sy2 - 0.26, sz2 + 0.28), '간판 버팀대');
      for (const lx of [-0.34, 0.34]) pa.add('ironDark', place(G_cyl(0.018, 0.018, 0.34, 5, { tile: 1.2 }), sx2 + lx, sy2 - 0.16, sz2 + 0.94), '간판 사슬');
      const sgA = new THREE.PlaneGeometry(0.88, 0.64); sgA.translate(sx2, sy2 - 0.66, sz2 + 0.955); pa.add('signboard', sgA, '주점 간판 앞면');
      const sgB = new THREE.PlaneGeometry(0.88, 0.64); sgB.rotateY(Math.PI); sgB.translate(sx2, sy2 - 0.66, sz2 + 0.925); pa.add('signboard', sgB, '주점 간판 뒷면');
      pa.add('beam', place(G_box(0.98, 0.08, 0.07, { tile: tt('beam', 1.1) }), sx2, sy2 - 0.29, sz2 + 0.94), '간판 걸이 들보');
      pa.add('beam', place(G_box(0.98, 0.08, 0.07, { tile: tt('beam', 1.1) }), sx2, sy2 - 1.03, sz2 + 0.94), '간판 아래 들보');
      // 주점 정면 처마 차양(작은 경사 지붕) + 지지대 2 (왼쪽 절반)
      const aw = w * 0.56, ad = 1.35;
      const fn2 = function (u, v) { return [lerp(-w * 0.44, -w * 0.44 + aw, u), baseH + 2.86 - v * 0.46, d / 2 + 0.06 + v * ad]; };
      pa.add('roofSlateDark', G_patch(fn2, 2, 1, { uTile: aw / 1.5, vTile: ad / 1.5, thick: 0.11, keepRes: true, uOff: uOff + 0.7 }), '주점 차양 지붕');
      for (const px2 of [-w * 0.44 + 0.16, -w * 0.44 + aw - 0.16]) pa.add('beam', place(G_box(0.16, baseH + 2.32, 0.16, { tile: tt('beam', 1.1) }), px2, (baseH + 2.32) / 2, d / 2 + ad - 0.14), '차양 지지 기둥');
      // 주점 오른쪽 측면 처마 헛간(시안의 통·상자 놓인 처마) — 기둥 2 + 단경사 지붕
      const pd = 1.9, pw = w * 0.44;
      const fn3 = function (u, v) { return [lerp(w * 0.5 - pw, w * 0.5 + 0.3, u), baseH + 2.9 - v * 0.42, d / 2 + 0.05 + v * pd]; };
      pa.add('planksDark', G_patch(fn3, 2, 1, { uTile: pw / 1.5, vTile: pd / 1.5, thick: 0.10, keepRes: true }), '주점 측면 헛간 지붕');
      for (const px3 of [w * 0.5 - pw + 0.14, w * 0.5 - 0.1]) pa.add('beam', place(G_box(0.15, baseH + 2.36, 0.15, { tile: tt('beam', 1.1) }), px3, (baseH + 2.36) / 2, d / 2 + pd - 0.12), '측면 헛간 기둥');
      pa.add('beam', place(G_box(0.7, 0.14, 0.12, { tile: tt('beam', 1.1) }), w * 0.5 - pw + 0.14, baseH + 2.40, d / 2 + 0.22), '헛간 기둥 버팀대');
    }

    buildInto(pa, hg, 'TownBld_' + def.id);

    // 창문·랜턴 호박빛 헤일로(로컬 좌표)
    addLocalGlows(hg, glowPts, isSmithy ? glowForgeMat : glowGoldMat, isTavern ? 1.25 : 1.0, windowSprites, 0.4);
    // 주점 현수 간판 호박빛 점광(은은한 글자빛)
    if (isTavern) addLocalGlows(hg, [[doorX + 1.95, baseH + 1.82, d / 2 + 0.98, 0.85]], glowGoldMat, 0.85, windowSprites, 1.4);
    return hg;
  }

  // 아치형 문 테두리 — 문 위 반원 반링 목재 부재 (v92: 반원 곡선 curveSegments 10 → 28 스무스)
  function G_archDoorGeo(cx, y, z, rOut, rIn, thick) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOut, 0, Math.PI, false);
    shape.absarc(0, 0, rIn, Math.PI, 0, true);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: false, curveSegments: 28 });
    g.translate(cx, y, z - thick / 2);
    const uv = g.attributes.uv;
    if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.7, uv.getY(i) * 0.7);
    return g;
  }
  // 아치 꼭대기 반원 판재 (v92: 반원 곡선 28분할)
  function G_halfDiscGeo(cx, y, z, r, thick) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, r, 0, Math.PI, false);
    shape.lineTo(-r, 0);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: false, curveSegments: 28 });
    g.translate(cx, y, z - thick / 2);
    const uv = g.attributes.uv;
    if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.7, uv.getY(i) * 0.7);
    return g;
  }

  for (const b of TOWN_V45_LAYOUT.buildings) buildHouse(b);

  /* ═══ 6. 원형 돌 분수 (돌 우물 자리 — 광장 서쪽 (-6.2, 2.8)) ═══ */
  let wellGroup = null;
  {
    const WX = LAY.well.x, WZ = LAY.well.z;
    const wg = new THREE.Group(); wg.name = 'TownV48_Well'; wg.position.set(WX, 0, WZ); group.add(wg); wellGroup = wg;
    const pa = new PartAssembler(M);
    // 원형 기단 2단 + 둥근 석조 물그릇(안팎 프로파일) — 회청색 화강암 톤
    // v92 아트 디렉션 — 원형 분수는 40각 스무스 원으로: G_loft n:20 은 분할 수가 아니라 초타원 지수(n=2가 진짜 원)라
    //   물그릇이 모서리 있는 사각형에 가깝게 보였다 → n:2 + 40분할. 상단 석재 단차(0.90→0.98 테두리 띠)의 필요한 각은 프로파일 그대로 유지.
    pa.add('stoneCoolDark', place(G_cyl(1.30, 1.40, 0.16, 40, { tile: tt('stoneCoolDark'), keepRes: true }), 0, 0.08, 0), '분수 기단 원판');
    pa.add('stoneCool', place(G_cyl(1.14, 1.22, 0.10, 40, { tile: tt('stoneCool'), keepRes: true }), 0, 0.21, 0), '분수 하단 받침');
    const basin = G_loft([
      { y: 0.26, rx: 1.14, rz: 1.14, n: 2 }, { y: 0.40, rx: 1.12, rz: 1.12, n: 2 }, { y: 0.78, rx: 1.08, rz: 1.08, n: 2 },
      { y: 0.90, rx: 1.15, rz: 1.15, n: 2 }, { y: 0.98, rx: 1.06, rz: 1.06, n: 2 }, { y: 0.98, rx: 0.88, rz: 0.88, n: 2 },
      { y: 0.88, rx: 0.88, rz: 0.88, n: 2 }, { y: 0.34, rx: 0.90, rz: 0.90, n: 2 }, { y: 0.26, rx: 0.94, rz: 0.94, n: 2 }
    ], 40, { uTile: 4.4, vTile: 1.1, keepRes: true });
    pa.add('stoneCool', basin, '분수 원형 물그릇');
    pa.add('stoneCoolDark', place(G_torus(1.11, 0.055, 8, 48), 0, 0.94, 0, Math.PI / 2), '분수 테두리 띠');
    // 기둥 받침 + 2단 중앙 기둥 + 작은 윗그릇 + 꼭지 — 원형 곡면 20~24각 스무스
    pa.add('stoneCoolDark', place(G_cyl(0.30, 0.38, 0.34, 24, { tile: tt('stoneCoolDark'), keepRes: true }), 0, 0.50, 0), '분수 중앙 받침');
    pa.add('stoneCool', place(G_cyl(0.16, 0.22, 0.98, 20, { tile: tt('stoneCool'), keepRes: true }), 0, 1.12, 0), '분수 중앙 기둥');
    const bowl = G_lathe([[0.12, 0], [0.36, 0.07], [0.52, 0.20], [0.50, 0.26], [0.42, 0.25], [0.30, 0.15], [0.14, 0.08]], 24, { uTile: 2.6, vTile: 0.7, keepRes: true });
    pa.add('stoneCool', place(bowl, 0, 1.58, 0), '분수 윗그릇');
    pa.add('stoneCoolDark', place(G_torus(0.50, 0.03, 6, 36), 0, 1.84, 0, Math.PI / 2), '윗그릇 테두리');
    pa.add('stoneCool', place(G_lathe([[0.06, 0], [0.09, 0.16], [0.05, 0.34], [0.02, 0.44]], 16, { tile: 1.2, keepRes: true }), 0, 1.82, 0), '분수 꼭지');
    pa.add('brass', place(G_sphere(0.07, 12, 8), 0, 2.30, 0), '분수 꼭지 구슬');
    // 물고이는 소형 멍에 물통 장식 2개(분수 옆 돌 확성)
    for (const a of [0.9, 2.4]) {
      const bx = Math.cos(a) * 1.48, bz = Math.sin(a) * 1.48;
      pa.add('rubbleDark', place(G_box(0.42, 0.3, 0.34, { tile: tt('rubbleDark') }), bx, 0.15, bz, 0, a, 0), '분수 옆 짐받이 돌');
    }
    buildInto(pa, wg, 'TownFountain');
    // 물표면(아래 그릇 + 윗그릇)
    const water = new THREE.Mesh(G_disc(0.91, 44), M.water);
    water.rotation.x = -Math.PI / 2; water.position.y = 0.80; water.name = 'TownV48_FountainWater'; wg.add(water);
    const water2 = new THREE.Mesh(G_disc(0.43, 36), M.water);
    water2.rotation.x = -Math.PI / 2; water2.position.y = 1.835; water2.name = 'TownV48_FountainWaterTop'; wg.add(water2);
    // 물줄기 — 가는 푸른빛 원뿔 2겹 + 글로우
    const jetMat = ownBasic({ name: 'v48_fountainJet', color: 0xaadcff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.11, 0.62, 16, 1, true), jetMat); jet.position.set(0, 2.02, 0); wg.add(jet);
    const jetTex = ownedCanvasTexture(radialGlowCanvas(128), true);
    const jetGlow = new THREE.Sprite(ownSpriteMat({ name: 'v48_fountainGlow', map: jetTex, color: 0x9fd2ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    jetGlow.position.set(0, 1.92, 0); jetGlow.scale.set(1.15, 1.15, 1); jetGlow.renderOrder = 8; wg.add(jetGlow);
    windowSprites.push({ spr: jetGlow, baseScale: 1.15, ph: 2.2 });
  }

  /* ═══ 7. 철제 가로등 6 (포인트 라이트) ═══ */
  for (let i = 0; i < LAY.lamps.length; i++) {
    const lp = LAY.lamps[i];
    const lg = new THREE.Group(); lg.name = 'TownV48_Lamp_' + i; lg.position.set(lp.x, 0, lp.z); group.add(lg);
    const pa = new PartAssembler(M);
    // v92 — 가로등 원형 부재 스무스(석 받침 16 · 철제 기둥 16 · 호박 등 유리 10각). 사각 등갓 판·가로대 목재의 각은 유지.
    pa.add('rubbleDark', place(G_cyl(0.24, 0.34, 0.34, 16, { tile: tt('rubbleDark') }), 0, 0.17, 0), '가로등 돌 받침');
    pa.add('iron', place(G_cyl(0.05, 0.09, 3.15, 16, { tile: tt('iron'), keepRes: true }), 0, 1.9, 0), '가로등 철제 기둥');
    pa.add('iron', place(G_torus(0.095, 0.026, 6, 14), 0, 0.72, 0, Math.PI / 2), '가로등 밑 장식 띠');
    pa.add('iron', place(G_torus(0.07, 0.022, 6, 14), 0, 2.55, 0, Math.PI / 2), '가로등 중간 장식 띠');
    // 목재 가로대 + 철제 아암(시안의 나무대 위 난로등)
    pa.add('beam', place(G_box(0.10, 0.10, 0.86, { tile: tt('beam', 1.1) }), 0, 3.34, 0.38), '가로등 가로대');
    pa.add('beam', place(G_box(0.09, 0.46, 0.09, { tile: tt('beam', 1.1) }), 0, 3.14, 0.10, -0.62), '가로등 버팀대');
    pa.add('ironDark', place(G_box(0.22, 0.06, 0.22, { tile: tt('ironDark') }), 0, 3.27, 0.72), '가로등 등갓 밑판');
    pa.add('lampGlass', place(G_cyl(0.13, 0.155, 0.32, 10, { tile: 0.3 }), 0, 3.06, 0.72), '가로등 호박 등 유리');
    pa.add('lampCore', place(G_cyl(0.045, 0.06, 0.17, 8, { tile: 0.2 }), 0, 3.05, 0.72), '가로등 불꽃 심지');
    pa.add('ironDark', place(G_coneUp(0.21, 0.18, 10), 0, 3.31, 0.72), '가로등 등갓 꼭지');
    pa.add('iron', place(G_cyl(0.03, 0.06, 0.20, 10, { tile: tt('iron') }), 0, 3.48, 0), '가로등 꼭대기 장식');
    pa.add('brass', place(G_sphere(0.05, 10, 8), 0, 3.62, 0), '가로등 꼭대기 구슬');
    buildInto(pa, lg, 'TownLamp' + i);
    const gs = new THREE.Sprite(glowWarmMat); gs.position.set(0, 3.06, 0.72); gs.scale.set(1.15, 1.15, 1); gs.renderOrder = 9; gs.name = 'TownLampGlow_' + i; lg.add(gs);
    windowSprites.push({ spr: gs, baseScale: 1.15, ph: i * 1.37 });
    const light = new THREE.PointLight(0xffc47e, 4.6, 8.2, 1.9);
    light.position.set(0, 3.02, 0.72); light.name = 'TownLampLight_' + i; lg.add(light);
    lights.push({ light: light, base: 4.6, kind: lp.kind });
    lampsAnim.push({ light: light, base: 4.6, ph: i * 1.37, glass: lampGlassMat, glow: gs });
  }

  /* ═══ 8. 천막 + 모닥불 쉼터 (anchor: campfire) ═══ */
  {
    const CX = LAY.camp.x, CZ = LAY.camp.z;
    const cg = new THREE.Group(); cg.name = 'TownV48_Camp'; cg.position.set(CX, 0, CZ); group.add(cg);
    const pa = new PartAssembler(M);
    const rng = rng32(0xca45);
    // 모닥불(원점) — 돌 고리·재받이·장작·숯 (v92: 모닥불 돌 고리 입자는 세부도 1로 둥근 조약돌 실루엣, 재받이 원반 24각)
    const stones = [];
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + rng() * 0.2; const s = G_ico(0.11 + rng() * 0.05, 1); s.scale(1.35, 0.8, 1.0); place(s, Math.cos(a) * 0.52, 0.08, Math.sin(a) * 0.52, rng(), a, rng()); stones.push(s); }
    pa.add('rubbleDark', mergeGeos(stones), '모닥불 돌 고리');
    pa.add('ironDark', place(G_cyl(0.44, 0.48, 0.04, 24, { tile: tt('ironDark') }), 0, 0.024, 0), '모닥불 재받이');
    for (let k = 0; k < 4; k++) { const lg = G_cyl(0.055, 0.065, 0.78, 12, { tile: tt('planksDark'), keepRes: true }); lg.rotateZ(Math.PI / 2 - 0.2); lg.rotateY(k * Math.PI / 4 + 0.3); place(lg, 0, 0.14 + (k % 2 ? 0.06 : 0), 0); pa.add('planksDark', lg, '모닥불 장작'); }
    const coals = [];
    for (let i = 0; i < 14; i++) { const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.30; const s = G_ico(0.045 + rng() * 0.035, 1); s.scale(1.2, 0.72, 1.1); place(s, Math.cos(a) * rr, 0.09 + (1 - rr / 0.30) * 0.10, Math.sin(a) * rr, rng() * 3, rng() * 3, rng() * 3); coals.push(s); }
    pa.add('coal', mergeGeos(coals), '모닥불 숯');
    // 통나무 의자 2 + 장작 더미
    const b1 = G_cyl(0.19, 0.21, 1.35, 16, { tile: tt('oak', 0.8), keepRes: true }); b1.rotateZ(Math.PI / 2); b1.rotateY(0.28); place(b1, 0.35, 0.19, 1.32); pa.add('oak', b1, '통나무 의자 1');
    const b2 = G_cyl(0.18, 0.2, 1.2, 16, { tile: tt('oak', 0.8), keepRes: true }); b2.rotateZ(Math.PI / 2); b2.rotateY(-0.62); place(b2, 1.2, 0.18, -0.55); pa.add('oak', b2, '통나무 의자 2');
    for (let i = 0; i < 5; i++) {
      const lg = G_cyl(0.07, 0.075, 0.9, 7, { tile: tt('planksDark'), keepRes: true }); lg.rotateZ(Math.PI / 2); lg.rotateY(1.05);
      pa.add('planksDark', place(lg, -1.15 + (i % 2) * 0.04, 0.08 + Math.floor(i / 2) * 0.145, 1.35 + (i % 2) * 0.02), '장작 더미');
    }
    buildInto(pa, cg, 'TownCamp');

    // 천막(캔버스 A자 웨지 · 앞면 열림) — 모닥불 왼편(로컬 TX,TZ), 입구가 광장·카메라(남동) 쪽을 향하도록 회전
    {
      const TX = -2.75, TZ = -0.35, THW = 1.62, TH = 2.5, TL = 1.86;
      const tg = new THREE.Group(); tg.name = 'TownV48_Tent'; tg.position.set(TX, 0, TZ); tg.rotation.y = 0.82; cg.add(tg);
      const tp = new PartAssembler(M);
      tp.add('oakDark', place(G_cyl(0.05, 0.055, TL * 2 + 0.66, 7, { tile: tt('oakDark', 0.8) }), 0, TH, 0, Math.PI / 2), '천막 용마루 장대');
      for (const sz of [-1, 1]) {
        tp.add('oakDark', place(G_cyl(0.045, 0.065, TH + 0.08, 6, { tile: tt('oakDark', 0.8), keepRes: true }), 0, (TH + 0.08) / 2, sz * (TL + 0.2)), '천막 끝 기둥');
        for (const sx of [-1, 1]) {
          tp.add('oakDark', place(G_cyl(0.03, 0.04, 0.44, 5, { tile: tt('oakDark', 0.8) }), sx * THW * 0.98, 0.2, sz * (TL + 0.66), 0.42, 0, -sx * 0.28), '천막 버팀 말뚝');
          tp.add('linen', place(G_cyl(0.014, 0.014, 1.75, 4, { tile: 0.3 }), sx * THW * 0.56, TH * 0.70, sz * (TL + 0.34), 0, 0, sx * 0.6), '천막 당김줄');
        }
      }
      const slopeFn = function (side) {
        return function (u, v) {
          const z = lerp(-TL, TL, u);
          const sag = 0.17 * Math.sin(Math.PI * v) * (0.28 + 0.72 * Math.sin(Math.PI * u)) + 0.04 * Math.sin(u * 17 + side) * v;
          return [side * (v * THW + 0.045 * Math.sin(v * 5 + u * 3)), lerp(TH - 0.02, 0.05, v) - sag, z];
        };
      };
      tp.add('tentCanvas', G_patch(slopeFn(1), 3, 2, { uTile: 1.7, vTile: 1.5, thick: 0.04, keepRes: true }), '천막 경사면 동');
      tp.add('tentCanvas', G_patch(slopeFn(-1), 3, 2, { uTile: 1.7, vTile: 1.5, thick: 0.04, keepRes: true, uOff: 0.37 }), '천막 경사면 서');
      // 뒷벽(삼각 캔버스)
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute([-THW * 0.99, 0.05, -TL, THW * 0.99, 0.05, -TL, 0, TH - 0.03, -TL], 3));
      bg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      bg.setIndex([0, 1, 2]); bg.computeVertexNormals();
      tp.add('tentCanvas', bg, '천막 뒷벽');
      // 안쪽 어둠 + 따뜻한 천막 랜턴 불빛 + 침구·상자
      tp.add('tentDark', place(new THREE.PlaneGeometry(THW * 2 - 0.16, TH - 0.36), 0, (TH - 0.36) / 2 + 0.08, -TL + 0.14), '천막 내부 어둠');
      tp.add('winB', place(new THREE.PlaneGeometry(0.46, 0.54), -0.5, 1.12, -TL + 0.18), '천막 안쪽 랜턴 불빛');
      const roll = G_cyl(0.15, 0.15, 0.95, 10, { tile: 0.6, keepRes: true }); roll.rotateX(Math.PI / 2); roll.rotateY(0.55); place(roll, 0.38, 0.17, 0.38); tp.add('clothCrimson', roll, '돌돌말이 침구');
      tp.add('planks', place(G_box(0.55, 0.42, 0.5, { tile: tt('planks') }), 0.68, 0.22, -0.62, 0, 0.4, 0), '천막 상자');
      tp.add('rubbleDark', place(G_box(0.62, 0.16, 0.5, { tile: tt('rubbleDark') }), -0.52, 0.08, 0.2, 0, 0.2, 0), '천막 담요 자리 흙단');
      buildInto(tp, tg, 'TownTent');
      const tGlow = new THREE.Sprite(glowWarmMat); tGlow.position.set(-0.5, 1.12, -TL + 0.35); tGlow.scale.set(1.05, 1.05, 1); tGlow.renderOrder = 8; tg.add(tGlow);
      windowSprites.push({ spr: tGlow, baseScale: 1.05, ph: 2.6 });
    }

    // 불꽃 카드 3 + 글로우 + 포인트라이트
    const fdefs = [{ x: 0, y: 0.15, z: 0, w: 0.74, h: 1.2, mat: flameMatA, sp: 6.8 }, { x: -0.2, y: 0.13, z: 0.05, w: 0.46, h: 0.78, mat: flameMatB, sp: 8.6 }, { x: 0.2, y: 0.13, z: -0.04, w: 0.44, h: 0.74, mat: flameMatB, sp: 7.9 }];
    for (let k = 0; k < fdefs.length; k++) {
      const fd = fdefs[k], fg = new THREE.Group(); fg.position.set(fd.x, fd.y, fd.z);
      for (let a = 0; a < 3; a++) { const geo = new THREE.PlaneGeometry(fd.w, fd.h, 1, 2); geo.translate(0, fd.h / 2, 0); fg.add(new THREE.Mesh(geo, fd.mat)); fg.children[a].rotation.y = a * Math.PI / 3; }
      fg.name = 'TownCampFlame_' + k; cg.add(fg); flamesAnim.push({ grp: fg, def: fd, ph: k * 1.8 + 0.4 });
    }
    const cglow = new THREE.Sprite(glowWarmMat); cglow.position.set(0, 0.72, 0); cglow.scale.set(1.45, 1.45, 1); cglow.renderOrder = 9; cglow.name = 'TownCampGlow'; cg.add(cglow);
    windowSprites.push({ spr: cglow, baseScale: 1.45, ph: 0.7 });
    const cl = new THREE.PointLight(0xffa25c, 7.2, 10.0, 1.8); cl.position.set(0, 1.05, 0.1); cl.name = 'TownCampLight'; cg.add(cl);
    lights.push({ light: cl, base: 7.2, kind: 'campfire' });
    lampsAnim.push({ light: cl, base: 7.2, ph: 2.3, glass: null, glow: cglow, fire: true });
  }

  /* ═══ 9. 나무 수레 3(박리 바퀴) · 통/상자/자루 소품 ═══ */
  function addCart(gx, gz, ry, seed) {
    const cg = new THREE.Group(); cg.name = 'TownV48_Cart'; cg.position.set(gx, 0, gz); cg.rotation.y = ry; group.add(cg);
    const pa = new PartAssembler(M);
    const rnd = rng32(0xca00 + (seed || 1) * 37);
    // 적재함(판재)
    pa.add('planks', place(G_box(2.3, 0.13, 1.16, { tile: tt('planks') }), 0, 0.82, 0), '수레 바닥판');
    for (const sz of [-1, 1]) {
      pa.add('planks', place(G_box(2.3, 0.42, 0.08, { tile: tt('planks') }), 0, 1.08, sz * 0.56), '수레 옆판');
      for (const sx of [-0.75, 0, 0.75]) pa.add('planksDark', place(G_box(0.08, 0.48, 0.07, { tile: tt('planksDark') }), sx, 1.08, sz * 0.61), '수레 옆판 기둥');
    }
    for (const sx of [-1, 1]) pa.add('planksDark', place(G_box(0.08, 0.46, 1.2, { tile: tt('planksDark') }), sx * 1.13, 1.08, 0), '수레 앞뒤 판');
    // 박리 바퀴 2 (테두리 토러스 + 바퀴살 8 + 축)
    for (const sz of [-1, 1]) {
      const wy = 0.56, wz = sz * 0.70;
      const rim = G_torus(0.5, 0.065, 8, 32); rim.rotateY(Math.PI / 2); rim.translate(-0.35, wy, wz); pa.add('planksDark', rim, '수레 바퀴 테두리');
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.2;
        const sp = G_box(0.045, 0.94, 0.05, { tile: tt('planksDark') });
        sp.rotateX(a); sp.translate(-0.35, wy, wz);
        pa.add('planksDark', sp, '수레 바퀴살');
      }
      const hub = G_cyl(0.11, 0.11, 0.2, 16, { tile: tt('ironDark'), keepRes: true }); hub.rotateZ(Math.PI / 2); hub.translate(-0.35, wy, wz + sz * 0.03); pa.add('ironDark', hub, '바퀴 축');
    }
    pa.add('planksDark', place(G_cyl(0.05, 0.05, 1.5, 6, { tile: tt('planksDark') }), -0.35, 0.56, 0, Math.PI / 2), '수레 차축');
    // 끌대(손잡이) 2
    for (const sz of [-0.38, 0.38]) { const h = G_box(1.2, 0.07, 0.07, { tile: tt('planksDark') }); h.rotateZ(0.22); h.translate(1.62, 0.72, sz); pa.add('planksDark', h, '수레 끌대'); }
    for (const sz of [-0.38, 0.38]) pa.add('planksDark', place(G_box(0.07, 0.55, 0.07, { tile: tt('planksDark') }), 0.78, 0.48, sz), '끌대 지지대');
    // 짐 — 상자·자루·통
    pa.add('planks', place(G_box(0.62, 0.5, 0.58, { tile: tt('planks') }), -0.5, 1.14, 0.16, 0, 0.2, 0), '수레 상자');
    pa.add('planksDark', place(G_box(0.5, 0.42, 0.46, { tile: tt('planksDark') }), 0.3, 1.1, -0.12, 0, -0.15, 0), '수레 상자 2');
    const sack = G_sphere(0.21, 10, 8); sack.scale(1.1, 0.95, 1.0); place(sack, 0.72, 1.1, 0.2); pa.add('linen', sack, '곡물 자루');
    void rnd;
    buildInto(pa, cg, 'TownCart');
  }
  addCart(6.4, 10.2, 0.55, 1);
  addCart(17.2, -12.2, 1.15, 2);
  addCart(-15.9, 9.8, -0.35, 3);

  function barrelGeo(pa, x, z, r, h, tilt) {
    const prof = [[r * 0.80, 0], [r * 0.94, 0.12 * h], [r, 0.5 * h], [r * 0.94, 0.88 * h], [r * 0.80, h]];
    // v92 — 나무 통 원형 옆판·철테·뚜껑 20/24각 스무스(통 자체의 세로 판재 각은 유지)
    const g = G_lathe(prof, 20, { uTile: r * 4, vTile: h / 0.6, keepRes: true });
    if (tilt) { g.rotateZ(tilt); g.translate(x + (tilt > 0 ? h * 0.28 : -h * 0.28), r * 0.94, z); }
    else g.translate(x, 0, z);
    pa.add('planksDark', g, '나무 통');
    for (const k of [0.14, 0.5, 0.86]) {
      const hoop = G_torus((k === 0.5 ? r : r * 0.90) + 0.012, 0.022, 6, 24); hoop.rotateX(Math.PI / 2);
      if (tilt) { hoop.rotateZ(tilt); hoop.translate(x + (tilt > 0 ? h * k * 0.98 + h * 0.28 : -h * k * 0.98 - h * 0.28), r * 0.94, z); }
      else hoop.translate(x, k * h, z);
      pa.add('ironDark', hoop, '통 철테');
    }
    // 통 뚜껑
    const lid = G_disc(r * 0.82, 20); lid.rotateX(-Math.PI / 2); lid.translate(x, h + 0.005, z); pa.add('planks', lid, '통 뚜껑');
  }
  function addBarrelCluster(gx, gz, ry, seed) {
    const bg = new THREE.Group(); bg.name = 'TownV48_Barrels'; bg.position.set(gx, 0, gz); bg.rotation.y = ry; group.add(bg);
    const pa = new PartAssembler(M);
    const rnd = rng32(0xb400 + (seed || 1) * 53);
    barrelGeo(pa, 0, 0, 0.36, 0.92, 0);
    barrelGeo(pa, 0.78, 0.22, 0.32, 0.84, 0);
    if (rnd() < 0.9) barrelGeo(pa, -0.55, 0.5, 0.30, 0.8, 0);
    // 상자 2 + 자루
    pa.add('planks', place(G_box(0.62, 0.56, 0.62, { tile: tt('planks') }), 0.25, 0.28, -0.72, 0, 0.3, 0), '상자');
    pa.add('planksDark', place(G_box(0.50, 0.44, 0.50, { tile: tt('planksDark') }), 0.85, 0.22, -0.66, 0, -0.2, 0), '상자 2');
    const sack = G_sphere(0.2, 9, 7); sack.scale(1.05, 0.92, 1.0); place(sack, -0.82, 0.18, -0.42); pa.add('linen', sack, '자루');
    buildInto(pa, bg, 'TownBarrels');
  }
  addBarrelCluster(17.3, -3.9, 0.4, 1);
  addBarrelCluster(-8.4, -6.3, -0.5, 2);
  addBarrelCluster(13.1, 10.9, 0.9, 3);
  addBarrelCluster(14.1, -3.6, 0.2, 4);

  // 장작 더미(민가 옆) 4곳
  {
    const pa = new PartAssembler(M);
    const piles = [[-18.0, -13.2, 0.6], [19.6, -11.2, -0.8], [-19.8, 13.6, 1.9], [-6.6, 15.6, 2.4], [20.7, -4.6, 0.2]];
    for (const p of piles) {
      for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
        const lg = G_cyl(0.085, 0.09, 0.86, 7, { tile: tt('planksDark'), keepRes: true }); lg.rotateZ(Math.PI / 2); lg.rotateY(p[2]);
        const ox = (i - (3 - row) / 2) * 0.19, oy = 0.1 + row * 0.165;
        lg.translate(p[0] + Math.cos(p[2]) * 0.0 + Math.sin(p[2]) * ox, oy, p[1] + Math.cos(p[2]) * ox);
        pa.add('planksDark', lg, '장작 더미');
      }
    }
    const pgp = new THREE.Group(); pgp.name = 'TownV48_Woodpiles'; group.add(pgp);
    buildInto(pa, pgp, 'TownWoodpile');
  }

  /* ═══ 10. 실사 숲(참나무·소나무 17그루) + 관목 + 바위 — town_v48_arden_kit ═══ */
  {
    const treeDefs = [];
    for (let i = 0; i < LAY.trees.length; i++) {
      const t = LAY.trees[i];
      const species = (i % 3 === 0) ? 'pine' : 'oak';
      treeDefs.push({ x: t[0], z: t[1], scale: t[2] * (species === 'pine' ? 0.72 : 0.94), species: species, seed: (0x7ee5 + i * 977) >>> 0, rotY: ((i * 1.7) % TAU) });
    }
    const forest = createArdenTrees(treeDefs, pending);
    group.add(forest.group);

    // 관목(잎 카드 겹침 — 잎 클러스터 카드 텍스처 대신 town_core leafClump? → 실사 잎 클러스터 카드와 같은 계열의 관목용 실루엣)
    const pa = new PartAssembler(M);
    const rnd = rng32(0x5b2a);
    // 관목 — 작은 잎 클러스터(참나무 잎 텍스처와 같은 모양)를 쓰기 위해 forest 그룹의 잎 재질 재사용 대신 낮은 풀·양치(짙은 잎 카드)로 단순화
    const shrubs = [[-14.4, -5.6, 0.72], [16.6, -13.4, 0.62], [-1.9, 15.1, 0.56], [-20.6, 13.8, 0.60], [4.9, 15.3, 0.5], [20.5, 3.6, 0.58], [-20.9, -13.6, 0.62], [11.6, -14.8, 0.56], [-25.9, 1.9, 0.54], [22.6, -10.2, 0.52], [-12.4, -3.4, 0.5], [14.8, -12.6, 0.5], [-18.6, 9.2, 0.5], [8.4, 16.4, 0.52], [21.6, 12.8, 0.46], [-17.4, 16.4, 0.5]];
    for (let i = 0; i < shrubs.length; i++) {
      const sh = shrubs[i], sz = sh[2] * 1.06;
      for (let k = 0; k < 3; k++) {
        const g = G_plane(sz, sz * 0.82);
        g.rotateX((rnd() - 0.5) * 1.1); g.rotateY(rnd() * TAU); g.rotateZ((rnd() - 0.5) * 0.6);
        g.translate(sh[0] + (rnd() - 0.5) * 0.4 * sh[2], sz * 0.34 + rnd() * 0.12, sh[1] + (rnd() - 0.5) * 0.4 * sh[2]);
        pa.add('shrubLeaf', g, '관목 잎 카드');
      }
      const core = G_ico(sh[2] * 0.46, 0); core.scale(1.15, 0.7, 1.0); place(core, sh[0], sh[2] * 0.33, sh[1]);
      pa.add('rubbleDark', core, '관목 밑동');
    }
    // 바위 — dark_rock_volcanic PBR
    const rocks = [[-23.4, 4.4, 0.85], [-17.6, -18.4, 0.7], [11.2, -20.2, 0.8], [20.6, 20.4, 0.75], [-4.4, 20.4, 0.65], [26.2, -9.6, 0.8], [-26.6, 17.4, 0.72], [20.8, -2.9, 0.55], [-15.2, 20.2, 0.6], [24.2, 14.2, 0.66]];
    for (const r of rocks) {
      const g = G_ico(r[2], 1); g.scale(1.25, 0.7, 1.05); g.rotateY(rnd() * 3);
      g.translate(r[0], r[2] * 0.42, r[1]); pa.add('rock', g, '바위');
    }
    const tg = new THREE.Group(); tg.name = 'TownV48_ShrubsRocks'; group.add(tg);
    buildInto(pa, tg, 'TownFoliage');
    // 실사 나무 통계를 별도 보관(핸들 counts.trees 는 LAYOUT.trees 17 유지)
    forestStats = forest.stats; forestHandle = forest;
  }

  /* ═══ 11. 곡선 나무 울타리 + 무너진 낡은 석벽 + 북쪽 아르덴 성벽 ═══ */
  {
    const pa = new PartAssembler(M);
    function fencePath(pts) {
      const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); }), false, 'catmullrom', 0.4);
      const len = curve.getLength(), n = Math.max(2, Math.round(len / 1.55));
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const p = curve.getPointAt(i / n);
        pa.add('planksDark', place(G_cyl(0.065, 0.085, 1.04, 6, { tile: tt('planksDark'), keepRes: true }), p.x, 0.52, p.z), '울타리 기둥');
        if (prev) {
          const dx = p.x - prev.x, dz = p.z - prev.z, dl = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
          for (const yy of [0.42, 0.82]) {
            const rail = G_box(0.055, 0.085, dl + 0.06, { tile: tt('planksDark') }); rail.rotateY(ry); rail.translate((p.x + prev.x) / 2, yy, (p.z + prev.z) / 2);
            pa.add('planksDark', rail, '울타리 가로대');
          }
        }
        prev = { x: p.x, z: p.z };
      }
    }
    fencePath([[-20.9, 8.4], [-22.6, 10.4], [-24.2, 12.8], [-24.6, 15.4]]);
    fencePath([[-4.6, 14.9], [-2.4, 14.7], [-0.2, 14.9], [2.1, 14.7], [4.4, 15.1]]);
    fencePath([[21.8, -2.8], [24.2, -4.4], [26.2, -6.6]]);
    fencePath([[-25.8, -20.0], [-23.2, -20.9], [-20.4, -20.7]]);
    fencePath([[13.8, 18.9], [16.4, 17.9], [18.8, 19.1]]);
    fencePath([[18.4, -15.2], [20.6, -15.8], [22.8, -15.4]]);
    // 무너진 낡은 석벽 조각
    const ruins = [[-28.4, 8.2, 4.4, 0.28, 1.1], [-29.6, 13.0, 3.2, 0.62, 0.75], [-22.2, 24.0, 5.2, 0.16, 0.95], [14.4, 24.8, 4.6, -0.12, 0.85], [29.4, 15.6, 4.0, 1.36, 1.0], [30.2, -6.2, 4.2, 1.52, 0.9], [-30.8, -10.6, 3.6, 1.3, 0.8], [29.8, -19.4, 3.4, 1.2, 0.85]];
    for (const r of ruins) {
      const segs = 4;
      for (let i = 0; i < segs; i++) {
        const k = (i + 0.5) / segs - 0.5, lx = k * r[2], h = r[4] * (0.62 + 0.38 * hash2(i, r[0] * 7, 91));
        const bg = G_box(r[2] / segs - 0.06, h, 0.62, { tile: tt('cobble') }); bg.rotateY(r[3]); bg.translate(r[0] + Math.cos(r[3]) * lx, h / 2, r[1] - Math.sin(r[3]) * lx);
        pa.add(i % 2 ? 'rubbleDark' : 'cobble', bg, '무너진 외곽 석벽');
      }
    }
    buildInto(pa, group, 'TownBoundary');
  }

  /* ═══ 11a. (v94) 북쪽 아르덴 성벽·감시탑 절차 플레이스홀더 — 별도 그룹 2개(성벽 몸체 · 망루) ═══
     ?v=94 GLB 성곽(커튼월·원형 망루)이 로드에 성공하면 해당 그룹만 숨긴다. 실패하면 이 절차 성벽·탑이 그대로 남아 우아하게 폴백. */
  let v94WallPlaceholder = null, v94TowerPlaceholder = null;
  {
    // 북쪽 아르덴 성벽 — 어스름한 밤에 맞춘 어두운 석조 커튼월(±31) + 흉벽 + 감시탑 4기
    const WZ2 = -22.8;
    const wallPh = new THREE.Group(); wallPh.name = 'TownV94_WallPlaceholder'; group.add(wallPh);
    const paW = new PartAssembler(M);
    paW.add('darkStone', place(G_box(62, 5.6, 1.15, { tile: tt('darkStone') }), 0, 2.8, WZ2), '아르덴 성벽 몸통');
    paW.add('rubbleDark', place(G_box(62.6, 0.28, 1.4, { tile: tt('rubbleDark') }), 0, 5.72, WZ2), '성벽 상단 평단 띠');
    for (let i = 0; i < 38; i++) { const mx = -30.5 + i * 1.65; paW.add('darkStone', place(G_box(0.86, 0.74, 1.02, { tile: tt('darkStone') }), mx, 6.22, WZ2), '성벽 흉벽'); }
    paW.add('rubbleDark', place(G_box(62, 0.95, 1.0, { tile: tt('rubbleDark') }), 0, 0.475, WZ2 + 0.9), '성벽 기단');
    // 성벽 위 화로(따뜻한 점광 대신 발광 + 글로우 스프라이트)
    for (const bx of [-19.0, -5.2, 5.6, 19.2]) {
      paW.add('ironDark', place(G_lathe([[0.1, 0], [0.26, 0.1], [0.22, 0.28]], 14, { tile: tt('ironDark') }), bx, 6.05, WZ2 + 0.05), '성벽 화로');
      paW.add('coal', place(G_ico(0.14, 1), bx, 6.34, WZ2 + 0.05), '성벽 화로 숯');
    }
    buildInto(paW, wallPh, 'TownBoundaryWallPh');
    // 성벽 화로 글로우(따뜻한 점) — 플레이스홀더 그룹에 넣어 함께 숨긴다
    for (const bx of [-19.0, -5.2, 5.6, 19.2]) {
      const sp = new THREE.Sprite(glowWarmMat); sp.position.set(bx, 6.5, WZ2 + 0.3); sp.scale.set(1.3, 1.3, 1); sp.renderOrder = 8; sp.name = 'TownWallBrazierGlow'; wallPh.add(sp);
      windowSprites.push({ spr: sp, baseScale: 1.3, ph: bx });
    }
    v94WallPlaceholder = wallPh;

    const towerPh = new THREE.Group(); towerPh.name = 'TownV94_TowerPlaceholder'; group.add(towerPh);
    const paT = new PartAssembler(M);
    const towers = [[-29.6, -21.6, 8.6, 1.55], [-13.6, -22.6, 7.2, 1.3], [14.2, -22.5, 7.4, 1.35], [29.4, -21.4, 8.8, 1.6]];
    for (const t of towers) {
      const tx = t[0], tz = t[1], th = t[2], tr = t[3];
      // v92 — 원형 감시탑 몸통·띠·상단·지붕(원뿔)을 24각 스무스로(흉벽 사각 총안의 각은 유지)
      paT.add('darkStone', place(G_cyl(tr, tr * 1.16, th, 24, { tile: tt('darkStone'), keepRes: true }), tx, th / 2, tz), '감시탑 몸통');
      paT.add('rubbleDark', place(G_cyl(tr * 1.2, tr * 1.2, 0.34, 24, { tile: tt('rubbleDark'), keepRes: true }), tx, th * 0.62, tz), '감시탑 띠');
      paT.add('rubbleDark', place(G_cyl(tr * 1.28, tr * 1.28, 0.42, 24, { tile: tt('rubbleDark'), keepRes: true }), tx, th + 0.2, tz), '감시탑 상단');
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; paT.add('darkStone', place(G_box(0.5, 0.6, 0.5, { tile: tt('darkStone') }), tx + Math.cos(a) * tr * 1.05, th + 0.64, tz + Math.sin(a) * tr * 1.05, 0, -a, 0), '감시탑 흉벽'); }
      const roof = new THREE.ConeGeometry(tr * 1.32, tr * 2.2, 24); roof.translate(tx, th + 1.6, tz); paT.add('roofSlateDark', roof, '감시탑 지붕');
      paT.add('winB', place(new THREE.PlaneGeometry(0.52, 0.86), tx, th * 0.72, tz + tr * 1.03), '감시탑 창 불빛');
      paT.add('winC', place(new THREE.PlaneGeometry(0.4, 0.66), tx, th * 0.40, tz + tr * 1.13), '감시탑 아래 창 불빛');
      // 탑 깃발
      paT.add('iron', place(G_cyl(0.03, 0.04, 1.3, 5, { tile: tt('iron') }), tx, th + tr * 2.2 + 1.0, tz), '탑 깃대');
      const flag = G_box(0.05, 0.4, 0.72, { tile: 0.5 }); flag.translate(tx + 0.03, th + tr * 2.2 + 1.35, tz + 0.38); paT.add('clothCrimson', flag, '탑 깃발');
    }
    buildInto(paT, towerPh, 'TownBoundaryTowerPh');
    for (const t of towers) {
      const sp = new THREE.Sprite(glowGoldMat); sp.position.set(t[0], t[2] * 0.72, t[1] + t[3] * 1.12); sp.scale.set(1.15, 1.15, 1); sp.renderOrder = 8; sp.name = 'TownTowerWindowGlow'; towerPh.add(sp);
      windowSprites.push({ spr: sp, baseScale: 1.15, ph: t[0] });
    }
    v94TowerPlaceholder = towerPh;
  }

  /* ═══ 11b. 원경 산맥 v4.8.1 — FBM 리지 지형 링 3겹(near 숲 능선 → mid 산맥 → far 고봉) ═══
     기존 단색 삼각 실루엣(TownV48_FarRidge)은 완전히 제거하고, 실제 높이장·법선을 가진 지형 셰이더 링으로 교체한다.
     (암벽 절리·침엽수림 밴드·봉우리 눈 하이라이트·능선 웜 림·원근 대기 안개 — town_v48_arden_kit.createFarMountainRange) */
  let farRange = null;
  {
    try {
      farRange = createFarMountainRange({ sunDir: [-0.35, 0.52, 0.78] });
      group.add(farRange.group);
    } catch (e) { farRange = null; }
    // 낮은 지면 안개 스프라이트 — 푸른 하늘 아래 은은한 공기감
    const hazePts = [[-20, 0.8, -18, 16], [18, 0.8, -16, 18], [-24, 0.7, 6, 14], [22, 0.7, 8, 15], [0, 0.6, -20, 20], [-12, 0.6, 16, 14], [12, 0.6, 17, 14]];
    for (const h of hazePts) {
      const sp = new THREE.Sprite(hazeMat); sp.position.set(h[0], h[1], h[2]); sp.scale.set(h[3], h[3] * 0.5, 1); sp.renderOrder = 6; sp.name = 'TownV48_Haze';
      group.add(sp);
    }
  }

  /* ═══ 12. 잿빛 성문 + 웨이포인트(서쪽)와 심연 규열 포탈(동쪽) ═══ */
  let portalGroup = null;
  let gateWaypointGroup = null;
  let v94GatePlaceholder = null;
  {
    // ── 서쪽 잿빛 성문(야외 필드 출정문) + 바닥 룬 웨이포인트
    const GXG = LAY.gate.x, GZG = LAY.gate.z;
    const gg = new THREE.Group(); gg.name = 'TownV48_Gate'; gg.position.set(GXG, 0, GZG); gg.rotation.y = Math.PI / 2; group.add(gg);
    // v94 — 절차 성문은 별도 플레이스홀더 그룹에 모은다(쌍탑 성문 GLB 로드 성공 시 숨김 · 실패 시 그대로 폴백)
    const gatePhGroup = new THREE.Group(); gatePhGroup.name = 'TownV94_GatePlaceholder'; gg.add(gatePhGroup); v94GatePlaceholder = gatePhGroup;
    const pa = new PartAssembler(M);
    for (const sx of [-1.9, 1.9]) {
      pa.add('darkStone', place(G_box(1.05, 4.3, 1.0, { tile: tt('darkStone') }), sx, 2.15, 0), '성문 석주');
      pa.add('rubbleDark', place(G_box(1.32, 0.42, 1.28, { tile: tt('rubbleDark') }), sx, 4.45, 0), '성문 석주 상단');
      pa.add('rubbleDark', place(G_box(1.38, 0.52, 1.32, { tile: tt('rubbleDark') }), sx, 0.26, 0), '성문 석주 기단');
      pa.add('brass', place(G_ico(0.22, 0), sx, 4.8, 0, 0, 0, 0, 0.9, 1.3, 0.9), '성문 석주 보석');
    }
    // v92 — 성문 반원 아치: 32표본·관 40분할(기존 14표본·22분할)로 곡선 스무스. 석주·문루·쇠창살의 칼각은 유지.
    const archPts = []; for (let i = 0; i <= 32; i++) { const a = Math.PI * (i / 32); archPts.push([Math.cos(a) * 1.9, 4.2 + Math.sin(a) * 1.22, 0]); }
    pa.add('rubble', G_tube(archPts, 0.36, { closed: false, seg: 40, rad: 9, uTile: 8, vTile: 1.2, keepRes: true }), '성문 아치');
    // v4.9 뉴 트리스트람 비율 — 문루 처마 5.68m(영웅 2.0m의 2.84배)
    const fn = function (u, v) { return [lerp(-2.8, 2.8, u), 5.68 - v * 0.74, lerp(0.98, -0.98, v)]; };
    pa.add('roofSlateDark', G_patch(fn, 2, 1, { uTile: 2.6, vTile: 1.1, thick: 0.12, keepRes: true }), '성문 문루 지붕');
    pa.add('beam', place(G_box(5.9, 0.2, 0.2, { tile: tt('beam', 1.1) }), 0, 5.57, 0.95), '문루 처마 들보 앞');
    pa.add('beam', place(G_box(5.9, 0.2, 0.2, { tile: tt('beam', 1.1) }), 0, 5.57, -0.95), '문루 처마 들보 뒤');
    // 쇠창살(반쯤 올라간 포르티쿨리스) — 성문의 '잿빛' 실루엣
    for (let i = -3; i <= 3; i++) pa.add('ironDark', place(G_box(0.08, 1.42, 0.08, { tile: tt('ironDark') }), i * 0.42, 3.98, 0), '성문 쇠창살');
    for (const fy of [3.45, 4.02]) pa.add('ironDark', place(G_box(3.1, 0.09, 0.09, { tile: tt('ironDark') }), 0, fy, 0), '성문 쇠창살 가로대');
    for (const sx of [-1.9, 1.9]) {
      pa.add('iron', place(G_cyl(0.035, 0.045, 1.25, 6, { tile: tt('iron') }), sx, 5.52, 0), '문루 깃대');
      const flag = G_box(0.04, 0.44, 0.8, { tile: 0.5 }); flag.translate(sx + 0.02, 5.86, 0.43); pa.add('clothCrimson', flag, '길드 깃발');
    }
    buildInto(pa, gatePhGroup, 'TownGate');
    const gGlow = new THREE.Sprite(glowWarmMat); gGlow.position.set(0, 4.05, 0.2); gGlow.scale.set(1.7, 1.7, 1); gGlow.renderOrder = 9; gGlow.name = 'TownGateGlow'; gatePhGroup.add(gGlow);
    windowSprites.push({ spr: gGlow, baseScale: 1.7, ph: 1.7 });
    gateWaypointGroup = gg;

    // 바닥 룬 웨이포인트 — 성문 안쪽(동쪽 +3.4): anchor(-22.0, 0.8) 부근 (-22.6, 0.8)
    const wpg = new THREE.Group(); wpg.name = 'TownV48_Waypoint'; wpg.position.set(LAY.gate.anchorX - 0.6, 0, LAY.gate.anchorZ); group.add(wpg);
    const wp = new PartAssembler(M);
    // v92 — 바닥 룬 웨이포인트 원형 기단 36각·황동 테두리 48분할 스무스(모서리 돌기둥 4개의 각진 기둥은 유지)
    wp.add('rubbleDark', place(G_cyl(0.98, 1.08, 0.09, 36, { tile: tt('rubbleDark'), keepRes: true }), 0, 0.045, 0), '웨이포인트 기단 1');
    wp.add('rubble', place(G_cyl(0.80, 0.90, 0.08, 36, { tile: tt('rubble'), keepRes: true }), 0, 0.13, 0), '웨이포인트 기단 2');
    wp.add('rune', place(G_disc(0.72, 36), 0, 0.18, 0, -Math.PI / 2), '웨이포인트 룬 원판');
    wp.add('brass', place(G_torus(0.78, 0.028, 6, 48), 0, 0.185, 0, Math.PI / 2), '웨이포인트 황동 테두리');
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, mx = Math.cos(a) * 1.22, mz = Math.sin(a) * 1.22;
      wp.add('rubbleDark', place(G_box(0.20, 0.8, 0.20, { tile: tt('rubbleDark') }), mx, 0.40, mz, 0, -a, 0), '웨이포인트 모서리 돌기둥');
      wp.add('rune', place(G_box(0.215, 0.20, 0.215, { tile: 0.6 }), mx, 0.48, mz, 0, -a, 0), '웨이포인트 룬 띠');
      wp.add('brass', place(G_sphere(0.07, 12, 8), mx, 0.86, mz), '웨이포인트 황동 구슬');
    }
    buildInto(wp, wpg, 'TownWaypoint');
    const wpGlow = new THREE.Sprite(glowGoldMat); wpGlow.position.set(0, 0.5, 0); wpGlow.scale.set(2.4, 2.4, 1); wpGlow.renderOrder = 8; wpg.add(wpGlow);

    // ── 동쪽 심연 규열 포탈 — 룬석 아치 + 푸른 소용돌이(villagePortal 계약 유지: userData.vr1/vr2/core/beam)
    const PX = LAY.portal.x, PZ = LAY.portal.z;
    const pg = new THREE.Group(); pg.name = 'TownV48_Portal'; pg.position.set(PX, 0.04, PZ); pg.rotation.y = -Math.PI / 2; group.add(pg);
    const ppa = new PartAssembler(M);
    // v92 — 포탈 원형 기단 48각 · 수호 룬석 16각 · 빛기둥 32각 스무스 (룬석 아치 블록 12개의 각진 석재는 유지)
    ppa.add('rubbleDark', place(G_cyl(2.55, 2.85, 0.16, 48, { tile: tt('rubbleDark'), keepRes: true }), 0, 0.08, 0), '포탈 기단 1');
    ppa.add('darkStone', place(G_cyl(2.12, 2.30, 0.16, 48, { tile: tt('darkStone'), keepRes: true }), 0, 0.24, 0), '포탈 기단 2');
    // 거친 룬석 아치 블록 12개(원형) — 시안의 고대 석조 링
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.26;
      if (i === 9 || i === 8) continue;
      const bx = Math.cos(a) * 2.12, by = 2.25 + Math.sin(a) * 2.12;
      const blk = G_box(0.80, 0.64, 0.78, { tile: tt('darkStone') }); blk.rotateZ(a + Math.PI / 2); blk.rotateY((i % 3 - 1) * 0.08); blk.translate(bx, by, 0);
      ppa.add(i % 2 ? 'darkStone' : 'rubbleDark', blk, '포탈 룬석 아치 블록');
      const runeBand = G_box(0.70, 0.15, 0.82, { tile: 0.6 }); runeBand.rotateZ(a + Math.PI / 2); runeBand.translate(bx, by, 0);
      ppa.add('rune', runeBand, '포탈 아치 룬 띠');
    }
    // 좌우 수직 룬석 기둥
    for (const sx of [-1, 1]) {
      ppa.add('darkStone', place(G_cyl(0.34, 0.46, 2.1, 16, { tile: tt('darkStone') }), sx * 2.35, 1.05, 0, 0, 0.4), '포탈 수호 룬석');
      ppa.add('rune', place(G_box(0.30, 0.32, 0.30, { tile: 0.6 }), sx * 2.35, 1.2, 0.1, 0, 0.4), '수호석 룬 띠');
    }
    buildInto(ppa, pg, 'TownPortal');
    // 소용돌이 원반 + 회전 링 2 + 빛기둥
    const swTex = ownedCanvasTexture(portalSwirlCanvas(256, 9901), true); swTex.wrapS = swTex.wrapT = THREE.ClampToEdgeWrapping;
    const swMat = ownBasic({ name: 'v48_portalSwirl', map: swTex, transparent: true, opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, color: 0xffffff });
    const core = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 3.5), swMat); core.position.set(0, 2.25, 0.02); core.name = 'TownPortal_Swirl'; pg.add(core);
    const ringMatA = ownBasic({ name: 'v48_portalRingA', color: 0x8fd4ff, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const vr1 = new THREE.Mesh(new THREE.TorusGeometry(1.86, 0.085, 8, 44), ringMatA); vr1.position.set(0, 2.25, 0.06); vr1.name = 'TownPortal_Ring1'; pg.add(vr1);
    const ringMatB = ownBasic({ name: 'v48_portalRingB', color: 0x6a9bff, transparent: true, opacity: 0.76, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const vr2 = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.07, 8, 38), ringMatB); vr2.position.set(0, 2.25, 0.10); vr2.name = 'TownPortal_Ring2'; pg.add(vr2);
    const beamMat = ownBasic({ name: 'v48_portalBeam', color: 0x7fc8ff, transparent: true, opacity: 0.40, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.0, 5.6, 32, 1, true), beamMat); beam.position.set(0, 1.1, 0); beam.name = 'TownPortal_Beam'; pg.add(beam);
    // 바닥 룬 마법진(청람빛 원형) + 글로우
    const runeTex = ownedCanvasTexture(portalSwirlCanvas(256, 7717), true); runeTex.wrapS = runeTex.wrapT = THREE.ClampToEdgeWrapping;
    const floorRuneMat = ownBasic({ name: 'v48_portalRuneFloor', map: runeTex, color: 0x6fb8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const floorRune = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 5.0), floorRuneMat);
    floorRune.rotation.x = -Math.PI / 2; floorRune.position.set(0, 0.05, 0); floorRune.renderOrder = 5; floorRune.name = 'TownPortal_FloorRune'; pg.add(floorRune);
    const pGlowMat = ownSpriteMat({ name: 'v48_portalGlow', map: glowTex, color: 0x6fb8ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const pGlow = new THREE.Sprite(pGlowMat);
    pGlow.position.set(0, 2.25, 0.25); pGlow.scale.set(5.4, 5.4, 1); pGlow.renderOrder = 9; pg.add(pGlow);
    windowSprites.push({ spr: pGlow, baseScale: 3.4, ph: 1.1 });
    const pLight = new THREE.PointLight(0x5fa8ff, 4, 12, 1.8); pLight.position.set(0, 2.4, 0.8); pLight.name = 'TownPortalLight'; pg.add(pLight);
    lights.push({ light: pLight, base: 7, kind: 'portal' });
    pg.userData.vr1 = vr1; pg.userData.vr2 = vr2; pg.userData.core = core; pg.userData.beam = beam; pg.userData.swirlMat = swMat;
    pg.userData.floorRune = floorRune;
    portalGroup = pg;
    portalGroup.userData.light = pLight;
  }

  /* ═══ 12c. (v95) 5구역 마을 리모델링 — 조감도(downloads/village-remodel-5zone-concept-v1.png) 기준 ═══
     기존 마을 좌표·건물·성소(0,0)·원형 분수(-8,1.4)·포탈/성문·NPC 동선은 그대로 두고(충돌 호환),
     빈 자리에 새 구역 표식을 얹는다 — 추가 드로우콜은 PartAssembler 병합 + 스프라이트/푯말 평면으로 최소화.
     ① 중앙 광장(등불 기념비·벤치·화단) ② 대장간 거리(무기 거치대·모루·담금통·화로·숯더미) ③ 여관 & 모닥불(벤치·단서 게시판)
     ④ 시장 & 보급 거리(줄무늬 천막 노점 3·잡화점/만물상 입구) ⑤ 성문 & 감시탑(감시탑 2기·돌다리·화로) + 구역 돌길·방향 안내 푯말 7. */
  let remodel95Info = null;
  let remodel95Group = null;
  let v94AnvilPlaceholder = null, v94RackPlaceholder = null, v94GateTowersPlaceholder = null;
  {
    const R = new THREE.Group(); R.name = 'TownV95_Remodel'; R.userData.assetId = 'village_remodel_v95'; group.add(R);
    remodel95Group = R;
    remodel95Info = { zones: ['plaza', 'smithy', 'inn', 'market', 'gate'], signs: [], interiors: ['inn', 'smithy', 'supply'] };
    const structGroup = new THREE.Group(); structGroup.name = 'TownV95_Structures'; R.add(structGroup);
    const signGroup = new THREE.Group(); signGroup.name = 'TownV95_SignFaces'; R.add(signGroup);
    const ZG = {};
    for (const zid of ['plaza', 'smithy', 'inn', 'market', 'gate']) {
      const zg = new THREE.Group(); zg.name = 'TownV95_Zone_' + zid; R.add(zg); ZG[zid] = zg;
    }
    // ?v=94 — GLB 로 성공 시 숨길 절차 플레이스홀더 전용 그룹(대장간 모루·무기 거치대 / 성문 감시탑 2기). 실패 시 그대로 남아 폴백.
    const v95AnvilPh = new THREE.Group(); v95AnvilPh.name = 'TownV95_AnvilPlaceholder'; ZG.smithy.add(v95AnvilPh);
    const v95RackPh = new THREE.Group(); v95RackPh.name = 'TownV95_RackPlaceholder'; ZG.smithy.add(v95RackPh);
    const v95GateTowerPh = new THREE.Group(); v95GateTowerPh.name = 'TownV95_GateTowerPlaceholder'; ZG.gate.add(v95GateTowerPh);
    const paAnvilPh = new PartAssembler(M), paRackPh = new PartAssembler(M), paGateTowerPh = new PartAssembler(M);
    v94AnvilPlaceholder = v95AnvilPh; v94RackPlaceholder = v95RackPh; v94GateTowersPlaceholder = v95GateTowerPh;
    const pa95 = new PartAssembler(M);

    // ── v95 전용 재질(소유 — dispose 는 group 트리에서 해제) ──
    const stripeDefs = [['stripeRed', '#8a2f2a', '#d8c49a', 9501], ['stripeGreen', '#3f5a45', '#d2c69f', 9502], ['stripeOchre', '#b07b2e', '#dcc99c', 9503]];
    for (const sd of stripeDefs) {
      const tx = ownedCanvasTexture(stripedClothCanvas(256, sd[1], sd[2], sd[3]), true);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = 4;
      M[sd[0]] = ownMat({ name: 'v95_' + sd[0], map: tx, side: THREE.DoubleSide, roughness: 0.92, metalness: 0.0, color: 0xffffff });
    }
    M.parch95 = ownMat({ name: 'v95_parchment', color: 0xd9c49a, roughness: 0.9, emissive: 0x3a2a10, emissiveIntensity: 0.35 });

    // ── 헬퍼 ──
    function tfAt(x, z, ry) {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      return {
        w: function (lx, lz) { return [x + lx * cs + lz * sn, z - lx * sn + lz * cs]; },
        g: function (g) { g.rotateY(ry); g.translate(x, 0, z); return g; }
      };
    }
    function addGlow(parent, wx, wy, wz, scale, kind, ph) {
      const mat = kind === 'forge' ? glowForgeMat : (kind === 'gold' ? glowGoldMat : glowWarmMat);
      const sp = new THREE.Sprite(mat); sp.position.set(wx, wy, wz); sp.scale.set(scale, scale, 1); sp.renderOrder = 8; sp.name = 'TownV95_Glow';
      parent.add(sp);
      windowSprites.push({ spr: sp, baseScale: scale, ph: ph === undefined ? ((Math.abs(wx) * 1.7 + Math.abs(wz) * 0.9) % 6.28) : ph });
      return sp;
    }
    function addFlame(parent, x, y, z, w, h, sp, ph) {
      const fg = new THREE.Group(); fg.position.set(x, y, z); fg.name = 'TownV95_Flame';
      const defs = [{ mat: flameMatA, w: w, h: h }, { mat: flameMatB, w: w * 0.66, h: h * 0.74 }];
      for (let a = 0; a < defs.length; a++) {
        const d = defs[a], geo = new THREE.PlaneGeometry(d.w, d.h, 1, 2); geo.translate(0, d.h / 2, 0);
        const m = new THREE.Mesh(geo, d.mat); m.rotation.y = a * Math.PI / 2; fg.add(m);
      }
      parent.add(fg);
      flamesAnim.push({ grp: fg, def: { sp: sp, w: w, h: h }, ph: ph || 0 });
      return fg;
    }
    function addBrazier(pa, parent, x, z, s, withFlame) {
      const sc = s || 1;
      pa.add('ironDark', place(G_cyl(0.30 * sc, 0.38 * sc, 0.10 * sc, 14, { tile: tt('ironDark'), keepRes: true }), x, 0.05 * sc, z), '화로 받침');
      pa.add('ironDark', place(G_cyl(0.07 * sc, 0.10 * sc, 0.62 * sc, 8, { tile: tt('ironDark'), keepRes: true }), x, 0.40 * sc, z), '화로 기둥');
      pa.add('iron', place(G_lathe([[0.10 * sc, 0], [0.28 * sc, 0.10 * sc], [0.35 * sc, 0.26 * sc], [0.31 * sc, 0.30 * sc]], 14, { tile: tt('iron'), keepRes: true }), x, 0.70 * sc, z), '화로 쇠그릇');
      pa.add('coal', place(G_ico(0.21 * sc, 1), x, 0.94 * sc, z, 0, 0.4, 0, 1.15, 0.6, 1.15), '화로 숯');
      if (withFlame) addFlame(parent, x, 0.99 * sc, z, 0.52 * sc, 0.84 * sc, 7.4, (x * 1.3 + z) % 5);
      addGlow(parent, x, 1.05 * sc, z, 1.6 * sc, 'warm');
    }
    function addBench(pa, x, z, ry, len) {
      const L = len || 1.7, T = tfAt(x, z, ry);
      for (let i = 0; i < 3; i++) pa.add('planks', T.g(place(G_box(L, 0.07, 0.16, { tile: tt('planks') }), 0, 0.46, (i - 1) * 0.18)), '나무 벤치 널판');
      for (let i = 0; i < 2; i++) pa.add('planks', T.g(place(G_box(L, 0.15, 0.06, { tile: tt('planks') }), 0, 0.72 + i * 0.22, -0.30 - i * 0.02, -0.12, 0, 0)), '나무 벤치 등받이');
      for (const sx of [-1, 1]) {
        pa.add('planksDark', T.g(place(G_box(0.12, 0.52, 0.50, { tile: tt('planksDark') }), sx * (L / 2 - 0.18), 0.26, -0.02)), '나무 벤치 다리');
        pa.add('planksDark', T.g(place(G_box(0.10, 0.10, 0.56, { tile: tt('planksDark') }), sx * (L / 2 - 0.18), 0.66, -0.02)), '나무 벤치 팔걸이');
      }
    }
    function addPlanter(pa, x, z, seed) {
      pa.add('stoneCoolDark', place(G_box(0.72, 0.42, 0.54, { tile: tt('stoneCoolDark') }), x, 0.21, z), '광장 화단 돌 상자');
      pa.add('rubbleDark', place(G_cyl(0.24, 0.27, 0.44, 12, { tile: tt('rubbleDark'), keepRes: true }), x, 0.25, z), '화단 흙');
      const rnd = rng32(0x91a0 + seed * 13);
      for (let k = 0; k < 3; k++) {
        const g = G_plane(0.52, 0.44);
        g.rotateX((rnd() - 0.5) * 0.9); g.rotateY(rnd() * TAU);
        g.translate(x + (rnd() - 0.5) * 0.16, 0.62 + rnd() * 0.08, z + (rnd() - 0.5) * 0.16);
        pa.add('shrubLeaf', g, '화단 잎 카드');
      }
      for (let k = 0; k < 3; k++) {
        const fx = x + Math.cos(k * 2.1 + seed) * 0.22, fz = z + Math.sin(k * 2.1 + seed) * 0.16;
        pa.add(k % 2 ? 'clothCrimson' : 'brass', place(G_sphere(0.05, 8, 6), fx, 0.70 + k * 0.03, fz), '화단 꽃');
      }
    }
    function addSignMaterial(key, label, sub, arrow, accent) {
      const tex = ownedCanvasTexture(zoneSignCanvas(label, sub, arrow, accent), true);
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 4;
      const mat = ownMat({ name: 'v95_sign_' + key, map: tex, roughness: 0.78, metalness: 0.0, color: 0xffffff, emissive: 0x3a2a12, emissiveMap: tex, emissiveIntensity: 0.5 });
      M['sign95_' + key] = mat;
      return mat;
    }
    function addSignpost(pa, key, label, sub, arrow, accent, x, z, ry) {
      pa.add('planksDark', place(G_cyl(0.07, 0.095, 2.5, 8, { tile: tt('planksDark'), keepRes: true }), x, 1.25, z), '방향 안내 푯말 기둥');
      pa.add('ironDark', place(G_box(0.24, 0.08, 0.24, { tile: tt('ironDark') }), x, 2.53, z), '푯말 기둥 장식');
      const fx = Math.sin(ry), fz = Math.cos(ry);
      const back = G_box(1.36, 0.70, 0.07, { tile: tt('planksDark') });
      back.rotateY(ry); back.translate(x + fx * 0.03, 2.05, z + fz * 0.03);
      pa.add('planksDark', back, '방향 안내 푯말 판');
      pa.add('ironDark', place(G_box(0.10, 0.10, 0.12, { tile: tt('ironDark') }), x + fx * 0.08, 2.05, z + fz * 0.08, 0, ry, 0), '푯말 고정 못');
      const mat = addSignMaterial(key, label, sub, arrow, accent);
      const fg = new THREE.PlaneGeometry(1.28, 0.64);
      fg.translate(0, 0, 0.078); fg.rotateY(ry); fg.translate(x + fx * 0.03, 2.05, z + fz * 0.03);
      const fm = new THREE.Mesh(fg, mat); fm.name = 'TownV95_SignFace_' + key; signGroup.add(fm);
      remodel95Info.signs.push(key);
    }
    function addLampMonument(pa, parent, x, z) {
      // 3단 원형 기단(스무스 원) + 모서리 쐐기돌 4(각 유지)
      pa.add('stoneCoolDark', place(G_cyl(1.35, 1.55, 0.16, 28, { tile: tt('stoneCoolDark'), keepRes: true }), x, 0.08, z), '등불 기념비 기단 1');
      pa.add('stoneCool', place(G_cyl(1.10, 1.24, 0.14, 24, { tile: tt('stoneCool'), keepRes: true }), x, 0.23, z), '등불 기념비 기단 2');
      pa.add('rubbleDark', place(G_cyl(0.82, 0.95, 0.16, 20, { tile: tt('rubbleDark'), keepRes: true }), x, 0.38, z), '등불 기념비 기단 3');
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4, bx = x + Math.cos(a) * 1.20, bz = z + Math.sin(a) * 1.20;
        pa.add('rubbleDark', place(G_box(0.34, 0.26, 0.30, { tile: tt('rubbleDark') }), bx, 0.13, bz, 0, -a, 0), '기념비 모서리 쐐기돌');
        pa.add('coal', place(G_ico(0.10, 1), bx, 0.30, bz, 0, 0, 0, 1.2, 0.65, 1.2), '기념비 모서리 화로 숯');
      }
      // 석주 + 황동 띠 + 철제 브래킷
      pa.add('rubble', place(G_cyl(0.34, 0.48, 0.42, 16, { tile: tt('rubble'), keepRes: true }), x, 0.66, z), '등불 기념비 주초');
      pa.add('stoneCool', place(G_cyl(0.30, 0.36, 2.40, 16, { tile: tt('stoneCool'), keepRes: true }), x, 2.06, z), '등불 기념비 석주');
      pa.add('brass', place(G_torus(0.40, 0.045, 6, 24), x, 0.94, z, Math.PI / 2), '등불 기념비 황동 띠 1');
      pa.add('brass', place(G_torus(0.34, 0.04, 6, 24), x, 3.24, z, Math.PI / 2), '등불 기념비 황동 띠 2');
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        const g = G_box(0.09, 0.50, 0.20, { tile: tt('ironDark') });
        g.rotateZ(-0.5); g.rotateY(a); g.translate(x + Math.cos(a) * 0.36, 3.30, z + Math.sin(a) * 0.36);
        pa.add('ironDark', g, '등불 기념비 브래킷');
      }
      // 8각 등롱 — 호박빛 유리 + 철제 살
      pa.add('ironDark', place(G_cyl(0.50, 0.56, 0.10, 8, { tile: tt('ironDark'), keepRes: true }), x, 3.44, z), '등불 기념비 등롱 바닥');
      pa.add('lampGlass', place(G_cyl(0.38, 0.46, 0.78, 8, { tile: 0.6, keepRes: true }), x, 3.88, z), '등불 기념비 호박 유리');
      pa.add('lampCore', place(G_cyl(0.12, 0.16, 0.44, 8, { tile: 0.3, keepRes: true }), x, 3.84, z), '등불 기념비 불꽃 심지');
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        pa.add('ironDark', place(G_box(0.055, 0.86, 0.055, { tile: tt('ironDark'), keepRes: true }), x + Math.cos(a) * 0.45, 3.88, z + Math.sin(a) * 0.45, 0, -a, 0), '등불 기념비 등롱 철제 살');
      }
      pa.add('ironDark', place(G_cyl(0.62, 0.56, 0.12, 8, { tile: tt('ironDark'), keepRes: true }), x, 4.33, z), '등불 기념비 등롱 지붕 테');
      pa.add('roofSlateDark', place(new THREE.ConeGeometry(0.66, 0.52, 8), x, 4.64, z), '등불 기념비 등롱 꼭지 지붕');
      pa.add('brass', place(G_sphere(0.10, 12, 8), x, 4.98, z), '등불 기념비 꼭대기 황동 구슬');
      pa.add('iron', place(G_cyl(0.025, 0.035, 0.5, 6, { tile: tt('iron'), keepRes: true }), x, 5.28, z), '등불 기념비 꼭대기 핀');
      addGlow(parent, x, 4.05, z, 2.9, 'gold', 0.2);
      addGlow(parent, x, 3.88, z, 1.25, 'warm', 1.7);
      // 점광 — kind 'lampCore'(데스크톱만 켜짐 · 모바일 예산 유지)
      const ml = new THREE.PointLight(0xffcf8a, 4.2, 9.5, 1.9); ml.position.set(x, 4.0, z); ml.name = 'TownV95_MonumentLight';
      parent.add(ml); lights.push({ light: ml, base: 4.2, kind: 'lampCore' });
      lampsAnim.push({ light: ml, base: 4.2, ph: 0.9, glass: null, glow: null });
    }
    // ?v=94 — targetPa 를 넘기면 절차 모델을 '숨길 수 있는 플레이스홀더 전용 PartAssembler' 로 보낸다(GLB 성공 시 숨김 · 실패 시 폴백).
    function addWeaponRack(pa, x, z, ry, targetPa) {
      const P = targetPa || pa;
      const T = tfAt(x, z, ry);
      for (const sx of [-0.85, 0.85]) P.add('planksDark', T.g(place(G_box(0.12, 2.0, 0.12, { tile: tt('planksDark') }), sx, 1.0, 0)), '무기 거치대 기둥');
      for (const yy of [0.55, 1.55]) P.add('planks', T.g(place(G_box(1.9, 0.10, 0.12, { tile: tt('planks') }), 0, yy, 0)), '무기 거치대 가로대');
      P.add('planksDark', T.g(place(G_box(1.7, 0.08, 0.46, { tile: tt('planksDark') }), 0, 0.12, 0.06)), '무기 거치대 밑판');
      for (const sx of [-0.48, 0.0]) {
        P.add('iron', T.g(place(G_box(0.09, 1.18, 0.035, { tile: tt('iron'), keepRes: true }), sx, 1.24, 0.10)), '거치대 장검 날');
        P.add('brass', T.g(place(G_box(0.36, 0.06, 0.07, { tile: 0.8 }), sx, 0.64, 0.10)), '거치대 장검 가드');
        P.add('beam', T.g(place(G_cyl(0.035, 0.04, 0.28, 6, { tile: tt('beam', 0.6), keepRes: true }), sx, 0.47, 0.10)), '거치대 장검 손잡이');
      }
      P.add('beam', T.g(place(G_cyl(0.032, 0.04, 1.05, 6, { tile: tt('beam', 0.6), keepRes: true }), 0.48, 1.02, 0.10)), '거치대 손도끼 자루');
      P.add('iron', T.g(place(G_box(0.34, 0.30, 0.05, { tile: tt('iron') }), 0.62, 1.42, 0.10)), '거치대 손도끼 날');
      P.add('ironDark', T.g(place(G_cyl(0.36, 0.36, 0.07, 18, { tile: tt('ironDark'), keepRes: true }), -0.42, 0.42, 0.32, Math.PI / 2)), '거치대 원형 방패');
      P.add('brass', T.g(place(G_sphere(0.08, 10, 8), -0.42, 0.42, 0.42)), '거치대 방패 돌기');
    }
    function addAnvil(pa, x, z, ry, targetPa) {
      const P = targetPa || pa;
      const T = tfAt(x, z, ry);
      P.add('planksDark', T.g(place(G_cyl(0.36, 0.42, 0.52, 14, { tile: tt('planksDark'), keepRes: true }), 0, 0.26, 0)), '모루 참나무 토막');
      P.add('ironDark', T.g(place(G_box(0.62, 0.14, 0.28, { tile: tt('ironDark') }), 0, 0.60, 0)), '모루 몸통');
      P.add('ironDark', T.g(place(G_box(0.92, 0.16, 0.30, { tile: tt('ironDark') }), -0.06, 0.74, 0)), '모루 상판');
      P.add('iron', T.g(place(G_cyl(0.03, 0.14, 0.36, 8, { tile: tt('iron'), keepRes: true }), 0.52, 0.74, 0, 0, 0, Math.PI / 2)), '모루 뿔');
      P.add('beam', T.g(place(G_cyl(0.03, 0.035, 0.44, 6, { tile: tt('beam', 0.6), keepRes: true }), 0.30, 0.90, 0.16, 0, 0, 1.05)), '모루 망치 자루');
      P.add('ironDark', T.g(place(G_box(0.22, 0.12, 0.12, { tile: tt('ironDark') }), 0.48, 0.99, 0.16, 0, 0, 1.05)), '모루 망치 머리');
    }
    function addTrough(pa, x, z, ry) {
      const T = tfAt(x, z, ry);
      pa.add('planksDark', T.g(place(G_lathe([[0.28, 0], [0.34, 0.15], [0.36, 0.42], [0.34, 0.72], [0.28, 0.82]], 16, { tile: tt('planksDark'), keepRes: true }), 0, 0, 0)), '담금통 통');
      pa.add('ironDark', T.g(place(G_torus(0.36, 0.03, 6, 22), 0, 0.34, 0, Math.PI / 2)), '담금통 철테');
      pa.add('ironDark', T.g(place(G_torus(0.35, 0.03, 6, 22), 0, 0.66, 0, Math.PI / 2)), '담금통 철테 위');
      pa.add('water', T.g(place(G_disc(0.30, 18), 0, 0.80, 0, -Math.PI / 2)), '담금통 물');
    }
    function addCoalHeap(pa, x, z) {
      const rnd = rng32(0xc0a1);
      const coals = [];
      for (let i = 0; i < 12; i++) {
        const a = rnd() * TAU, rr = Math.sqrt(rnd()) * 0.52;
        const s = G_ico(0.10 + rnd() * 0.07, 1); s.scale(1.2, 0.72, 1.1);
        place(s, x + Math.cos(a) * rr, 0.08 + (1 - rr / 0.52) * 0.16, z + Math.sin(a) * rr, rnd() * 3, rnd() * 3, rnd() * 3);
        coals.push(s);
      }
      pa.add('coal', mergeGeos(coals), '대장간 숯 더미');
      for (let i = 0; i < 3; i++) pa.add('iron', place(G_box(0.44, 0.12, 0.18, { tile: tt('iron') }), x - 0.95 + i * 0.06, 0.06 + i * 0.125, z + 0.42 + (i % 2) * 0.05, 0, 0.25, 0), '대장간 쇠주괴');
    }
    function addClueBoard(pa, parent, x, z, ry) {
      const T = tfAt(x, z, ry);
      for (const lx of [-0.98, 0.98]) pa.add('planksDark', T.g(place(G_box(0.13, 2.05, 0.13, { tile: tt('planksDark') }), lx, 1.02, 0)), '단서 게시판 기둥');
      pa.add('planks', T.g(place(G_box(2.22, 1.08, 0.10, { tile: tt('planks') }), 0, 1.50, 0.0)), '단서 게시판 판');
      const roof = G_box(2.56, 0.12, 0.68, { tile: tt('roofSlateDark') });
      T.g(place(roof, 0, 2.16, 0.06, 0.16, 0, 0)); pa.add('roofSlateDark', roof, '단서 게시판 지붕');
      const notes = [[-0.66, 1.76, 0.10, 0.34, 0.40], [-0.12, 1.62, -0.07, 0.38, 0.46], [0.46, 1.78, 0.05, 0.34, 0.40], [0.80, 1.36, -0.05, 0.30, 0.36], [-0.50, 1.30, 0.04, 0.36, 0.42]];
      for (const nt of notes) pa.add('parch95', T.g(place(G_box(nt[3], nt[4], 0.025, { tile: 1.6 }), nt[0], nt[1], 0.075, 0, 0, nt[2])), '단서 게시판 양피지');
      pa.add('ironDark', T.g(place(G_box(0.06, 0.06, 0.26, { tile: tt('ironDark') }), 0.98, 2.20, 0.16)), '단서 게시판 랜턴 아암');
      pa.add('lampGlass', T.g(place(G_cyl(0.075, 0.095, 0.20, 8, { tile: 0.3, keepRes: true }), 0.98, 2.02, 0.30)), '단서 게시판 랜턴 유리');
      pa.add('lampCore', T.g(place(G_cyl(0.03, 0.04, 0.10, 6, { tile: 0.2, keepRes: true }), 0.98, 2.01, 0.30)), '단서 게시판 랜턴 심지');
      const wp = T.w(0.98, 0.30); addGlow(parent, wp[0], 2.02, wp[1], 0.95, 'warm', 1.3);
      pa.add('cobble', T.g(place(G_box(2.6, 0.045, 0.9, { tile: tt('cobble') }), 0, 0.03, 0.35)), '단서 게시판 바닥 포석');
    }
    function addStripedStall(pa, parent, x, z, ry, w, d, matKey, seed) {
      const T = tfAt(x, z, ry), hR = 2.78, hE = 2.06;
      const fnF = function (u, v) {
        const lx = lerp(-w / 2, w / 2, u), lz = lerp(d * 0.5, 0, v);
        const sag = 0.12 * Math.sin(Math.PI * v) * (0.35 + 0.65 * Math.sin(Math.PI * u)) + 0.02 * Math.sin(u * 15 + seed);
        const p = T.w(lx, lz);
        return [p[0], lerp(hE, hR, v) - sag, p[1]];
      };
      const fnB = function (u, v) {
        const lx = lerp(w / 2, -w / 2, u), lz = lerp(-d * 0.5, 0, v);
        const sag = 0.10 * Math.sin(Math.PI * v) * (0.35 + 0.65 * Math.sin(Math.PI * u));
        const p = T.w(lx, lz);
        return [p[0], lerp(hE, hR, v) - sag, p[1]];
      };
      pa.add(matKey, G_patch(fnF, 4, 2, { uTile: w / 1.5, vTile: d / 1.4, thick: 0.05, keepRes: true }), '줄무늬 천막 노점 앞면');
      pa.add(matKey, G_patch(fnB, 4, 2, { uTile: w / 1.5, vTile: d / 1.4, thick: 0.05, keepRes: true, uOff: 0.37 }), '줄무늬 천막 노점 뒷면');
      const fnV = function (u, v) {
        const lx = lerp(-w / 2, w / 2, u), lz = d * 0.5 + 0.05 + v * 0.06;
        const p = T.w(lx, lz);
        return [p[0], hE - 0.02 - v * 0.32 + 0.025 * Math.sin(u * 16 + seed), p[1]];
      };
      pa.add(matKey, G_patch(fnV, 5, 1, { uTile: w / 1.2, vTile: 0.5, thick: 0.03, keepRes: true }), '줄무늬 천막 앞 휘장');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) pa.add('planksDark', T.g(place(G_cyl(0.055, 0.075, hE + 0.12, 8, { tile: tt('planksDark'), keepRes: true }), sx * (w / 2 - 0.10), (hE + 0.12) / 2, sz * (d / 2 - 0.06))), '천막 노점 기둥');
      pa.add('oakDark', T.g(place(G_cyl(0.045, 0.05, w + 0.34, 7, { tile: tt('oakDark', 0.8), keepRes: true }), 0, hR + 0.02, 0, 0, 0, Math.PI / 2)), '천막 노점 용마루 장대');
      pa.add('planks', T.g(place(G_box(w - 0.55, 0.09, 0.56, { tile: tt('planks') }), 0, 0.96, d * 0.5 - 0.42)), '노점 카운터 상판');
      pa.add('planksDark', T.g(place(G_box(w - 0.55, 0.66, 0.05, { tile: tt('planksDark') }), 0, 0.60, d * 0.5 - 0.16)), '노점 카운터 앞판');
      pa.add(matKey, T.g(place(G_box(w - 0.60, 0.52, 0.025, { tile: 0.9 }), 0, 0.62, d * 0.5 - 0.125)), '노점 카운터 천 휘장');
      for (const sx of [-1, 1]) pa.add('planksDark', T.g(place(G_box(0.10, 0.94, 0.48, { tile: tt('planksDark') }), sx * (w / 2 - 0.34), 0.47, d * 0.5 - 0.42)), '노점 카운터 다리');
      const rnd = rng32(0x57a0 + seed * 17);
      const goods = [[-0.78, 1.06, 0.34, 0.26, 0.30], [0.12, 1.06, 0.30, 0.22, 0.24], [0.86, 1.08, 0.24, 0.30, 0.26]];
      for (let i = 0; i < goods.length; i++) {
        const g = goods[i];
        if (i === 1) { const s = G_sphere(0.16, 10, 8); s.scale(1.1, 0.92, 1.0); pa.add('linen', T.g(place(s, g[0], 1.05, d * 0.5 - 0.42)), '노점 곡물 자루'); }
        else pa.add(i === 0 ? 'planks' : 'planksDark', T.g(place(G_box(g[2], g[3], g[4], { tile: tt('planks') }), g[0], 0.99 + g[3] / 2, d * 0.5 - 0.42, 0, (rnd() - 0.5) * 0.4, 0)), '노점 진열 상자');
      }
      pa.add('planksDark', T.g(place(G_lathe([[0.20, 0], [0.24, 0.10], [0.25, 0.34], [0.24, 0.56], [0.20, 0.62]], 14, { tile: tt('planksDark'), keepRes: true }), -w * 0.28, 0, d * 0.5 + 0.22)), '노점 앞 통');
      pa.add('planks', T.g(place(G_box(0.44, 0.40, 0.40, { tile: tt('planks') }), w * 0.26, 0.20, d * 0.5 + 0.18, 0, 0.25, 0)), '노점 앞 상자');
      const lz0 = d * 0.5 - 0.62;
      pa.add('ironDark', T.g(place(G_cyl(0.02, 0.02, 0.34, 5, { tile: tt('ironDark'), keepRes: true }), 0, hE - 0.22, lz0)), '노점 랜턴 사슬');
      pa.add('ironDark', T.g(place(G_cyl(0.15, 0.11, 0.06, 8, { tile: tt('ironDark'), keepRes: true }), 0, hE - 0.42, lz0)), '노점 랜턴 등갓');
      pa.add('lampGlass', T.g(place(G_cyl(0.09, 0.11, 0.22, 8, { tile: 0.3, keepRes: true }), 0, hE - 0.56, lz0)), '노점 랜턴 호박 유리');
      pa.add('lampCore', T.g(place(G_cyl(0.04, 0.05, 0.12, 6, { tile: 0.2, keepRes: true }), 0, hE - 0.57, lz0)), '노점 랜턴 심지');
      const wp = T.w(0, lz0); addGlow(parent, wp[0], hE - 0.56, wp[1], 1.1, 'warm', seed);
      pa.add('cobble', T.g(place(G_cyl(Math.max(w, d) * 0.62, Math.max(w, d) * 0.62, 0.045, 20, { tile: tt('cobble'), keepRes: true }), 0, 0.03, 0)), '노점 바닥 포석');
    }
    function addSupplyShop(pa, parent) {
      const X = 14.8, Z = 8.8, RY = -Math.PI / 2;
      const T = tfAt(X, Z, RY);
      for (const lx of [-1.02, 1.02]) pa.add('beam', T.g(place(G_box(0.17, 2.55, 0.17, { tile: tt('beam', 1.1) }), lx, 1.275, 0.06)), '잡화점 문 설주');
      pa.add('beam', T.g(place(G_box(2.46, 0.22, 0.20, { tile: tt('beam', 1.1) }), 0, 2.50, 0.06)), '잡화점 상인방');
      for (const lx of [-1.16, 1.16]) pa.add('beam', T.g(place(G_box(0.18, 0.16, 0.72, { tile: tt('beam', 1.1) }), lx, 2.24, 0.36)), '잡화점 어닝 버팀대');
      const fnA = function (u, v) {
        const lx = lerp(-1.20, 1.20, u), lz = lerp(0.06, 1.16, v);
        const sag = 0.07 * Math.sin(Math.PI * v) * (0.4 + 0.6 * Math.sin(Math.PI * u));
        const p = T.w(lx, lz);
        return [p[0], 2.48 - v * 0.42 - sag, p[1]];
      };
      pa.add('stripeOchre', G_patch(fnA, 4, 2, { uTile: 2.4, vTile: 1.2, thick: 0.045, keepRes: true }), '잡화점 천막 어닝');
      const fnAV = function (u, v) {
        const lx = lerp(-1.20, 1.20, u), lz = 1.14 + v * 0.05;
        const p = T.w(lx, lz);
        return [p[0], 2.04 - v * 0.26 + 0.02 * Math.sin(u * 17), p[1]];
      };
      pa.add('stripeOchre', G_patch(fnAV, 5, 1, { uTile: 2.0, vTile: 0.45, thick: 0.03, keepRes: true }), '잡화점 어닝 휘장');
      pa.add('planksDark', T.g(place(G_box(2.16, 2.28, 0.08, { tile: tt('planksDark') }), 0, 1.14, -0.18)), '잡화점 선반 뒷판');
      for (const sy of [0.62, 1.20, 1.78]) pa.add('planks', T.g(place(G_box(2.16, 0.07, 0.30, { tile: tt('planks') }), 0, sy, -0.02)), '잡화점 선반 판');
      const shelfY = [0.655, 1.235, 1.815];
      for (let i = 0; i < 4; i++) { const lx = -0.82 + i * 0.30; pa.add('lampGlass', T.g(place(G_cyl(0.055, 0.075, 0.21, 10, { tile: 0.3, keepRes: true }), lx, shelfY[0] + 0.105, -0.03)), '잡화점 등불 기름 단지'); }
      for (let i = 0; i < 3; i++) { const lx = 0.36 + i * 0.15; pa.add('linen', T.g(place(G_cyl(0.055, 0.055, 0.30, 10, { tile: 0.8, keepRes: true }), lx, shelfY[0] + 0.07, 0.0, 0, 0, Math.PI / 2)), '잡화점 붕대 뭉치'); }
      for (let i = 0; i < 3; i++) { const lx = -0.78 + i * 0.33; const s = G_sphere(0.10, 10, 8); s.scale(1.25, 0.75, 1.0); pa.add('linen', T.g(place(s, lx, shelfY[1] + 0.07, -0.02)), '잡화점 여행 식량'); }
      for (let i = 0; i < 4; i++) { const lx = 0.30 + i * 0.11; const g = G_cyl(0.032, 0.036, 0.36, 6, { tile: tt('planksDark', 0.7), keepRes: true }); g.rotateX(Math.PI / 2); pa.add('planksDark', T.g(place(g, lx, shelfY[1] + 0.06, -0.02)), '잡화점 야영 장작'); }
      for (let i = 0; i < 3; i++) { const lx = -0.72 + i * 0.34; pa.add('ironDark', T.g(place(G_box(0.24, 0.07, 0.14, { tile: tt('ironDark') }), lx, shelfY[2] + 0.035, -0.02, 0, 0.2, 0)), '잡화점 단조 숫돌'); }
      for (let i = 0; i < 3; i++) { const lx = 0.50 + i * 0.17; const s = G_sphere(0.06, 8, 6); s.scale(0.85, 1.15, 0.85); pa.add('ironDark', T.g(place(s, lx, shelfY[2] + 0.07, -0.02)), '잡화점 지도 잉크병'); }
      pa.add('planks', T.g(place(G_box(1.5, 0.10, 0.52, { tile: tt('planks') }), -0.1, 0.92, 0.56)), '잡화점 카운터 상판');
      pa.add('planksDark', T.g(place(G_box(1.42, 0.86, 0.44, { tile: tt('planksDark') }), -0.1, 0.45, 0.56)), '잡화점 카운터 몸통');
      pa.add('brass', T.g(place(G_cyl(0.14, 0.16, 0.05, 14, { tile: tt('brass'), keepRes: true }), -0.52, 1.00, 0.56)), '잡화점 저울 받침');
      pa.add('brass', T.g(place(G_box(0.04, 0.30, 0.04, { tile: 0.7 }), -0.52, 1.16, 0.56)), '잡화점 저울 기둥');
      pa.add('brass', T.g(place(G_box(0.44, 0.04, 0.04, { tile: 0.7 }), -0.52, 1.30, 0.56)), '잡화점 저울대');
      pa.add('ironDark', T.g(place(G_cyl(0.02, 0.02, 0.30, 5, { tile: tt('ironDark'), keepRes: true }), 0.72, 2.24, 0.56)), '잡화점 랜턴 사슬');
      pa.add('ironDark', T.g(place(G_cyl(0.15, 0.11, 0.06, 8, { tile: tt('ironDark'), keepRes: true }), 0.72, 2.06, 0.56)), '잡화점 랜턴 등갓');
      pa.add('lampGlass', T.g(place(G_cyl(0.09, 0.11, 0.22, 8, { tile: 0.3, keepRes: true }), 0.72, 1.92, 0.56)), '잡화점 랜턴 호박 유리');
      pa.add('lampCore', T.g(place(G_cyl(0.04, 0.05, 0.12, 6, { tile: 0.2, keepRes: true }), 0.72, 1.91, 0.56)), '잡화점 랜턴 심지');
      const gp = T.w(0.72, 0.56); addGlow(parent, gp[0], 1.92, gp[1], 1.25, 'warm', 0.6);
      pa.add('cobble', T.g(place(G_box(2.5, 0.045, 1.9, { tile: tt('cobble') }), 0, 0.03, 0.55)), '잡화점 바닥 포석');
      // 현수 간판 — 서쪽(광장 방향)을 향하는 단일 면 + 나무 뒷판
      const mat = addSignMaterial('supply', '잡화점 · 만물상', 'GENERAL SUPPLY', 'none', '#c9a55f');
      const sp = T.w(0, 0.02);
      const fg = new THREE.PlaneGeometry(1.80, 0.86);
      fg.translate(0, 0, 0.09); fg.rotateY(RY); fg.translate(sp[0], 2.98, sp[1]);
      const fm = new THREE.Mesh(fg, mat); fm.name = 'TownV95_SignFace_supply'; signGroup.add(fm);
      pa.add('planksDark', T.g(place(G_box(1.92, 0.94, 0.07, { tile: tt('planksDark') }), 0, 2.98, 0.0)), '잡화점 간판 판');
      for (const lx of [-0.8, 0.8]) pa.add('ironDark', T.g(place(G_cyl(0.02, 0.02, 0.28, 5, { tile: tt('ironDark'), keepRes: true }), lx, 2.58, 0.02)), '잡화점 간판 사슬');
      remodel95Info.signs.push('supply');
    }
    // ?v=94 — targetPa·glowParent 를 넘기면 절차 감시탑을 숨길 수 있는 플레이스홀더 전용 그룹으로 보낸다(쌍탑 성문 GLB 성공 시 숨김 · 실패 시 폴백).
    function addGateTower(pa, parent, x, z, h, r, targetPa, glowParent) {
      const P = targetPa || pa, GP = glowParent || parent;
      P.add('rubbleDark', place(G_cyl(r * 1.22, r * 1.34, 0.55, 20, { tile: tt('rubbleDark'), keepRes: true }), x, 0.275, z), '성문 감시탑 기단');
      P.add('darkStone', place(G_cyl(r * 0.92, r * 1.04, h, 24, { tile: tt('darkStone'), keepRes: true }), x, 0.55 + h / 2, z), '성문 감시탑 몸통');
      P.add('rubbleDark', place(G_cyl(r * 1.06, r * 1.06, 0.26, 24, { tile: tt('rubbleDark'), keepRes: true }), x, 0.55 + h * 0.62, z), '성문 감시탑 띠');
      P.add('rubbleDark', place(G_cyl(r * 1.16, r * 1.16, 0.38, 24, { tile: tt('rubbleDark'), keepRes: true }), x, 0.55 + h + 0.16, z), '성문 감시탑 상단');
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.2; P.add('darkStone', place(G_box(0.36, 0.44, 0.36, { tile: tt('darkStone') }), x + Math.cos(a) * r * 0.94, 0.55 + h + 0.58, z + Math.sin(a) * r * 0.94, 0, -a, 0), '성문 감시탑 흉벽'); }
      P.add('roofSlateDark', place(new THREE.ConeGeometry(r * 1.24, r * 2.0, 16), x, 0.55 + h + 1.35, z), '성문 감시탑 지붕');
      P.add('brass', place(G_sphere(0.08, 10, 8), x, 0.55 + h + 1.35 + r + 0.05, z), '성문 감시탑 꼭대기 구슬');
      P.add('winB', place(new THREE.PlaneGeometry(0.34, 0.56), x + r * 0.98, 0.55 + h * 0.70, z + 0.10, 0, Math.PI / 2, 0), '성문 감시탑 창 불빛');
      P.add('winC', place(new THREE.PlaneGeometry(0.28, 0.46), x + r * 0.99, 0.55 + h * 0.42, z - 0.04, 0, Math.PI / 2, 0), '성문 감시탑 아래 창 불빛');
      addGlow(GP, x + r * 1.1, 0.55 + h * 0.70, z + 0.10, 0.95, 'gold', 0.4);
      P.add('iron', place(G_cyl(0.025, 0.03, 1.15, 5, { tile: tt('iron') }), x, 0.55 + h + 1.35 + r * 2.0 + 0.5, z), '성문 감시탑 깃대');
      P.add('clothCrimson', place(G_box(0.04, 0.34, 0.62, { tile: 0.5 }), x, 0.55 + h + 1.35 + r * 2.0 + 0.82, z + 0.32), '성문 감시탑 깃발');
    }
    function addGateBridge(pa) {
      for (let i = 0; i < 5; i++) {
        const sx = -24.2 + i * 0.62, mt = i % 2 ? 'cobble' : 'stoneCoolDark';
        pa.add(mt, place(G_box(0.54, 0.07, 2.70 - i * 0.06, { tile: tt(mt) }), sx, 0.038, 0.8), '성문 돌다리 판석');
      }
      for (const gx of [-24.3, -22.9]) for (const gz of [-0.55, 2.15]) {
        pa.add('rubbleDark', place(G_box(0.26, 0.62, 0.26, { tile: tt('rubbleDark') }), gx, 0.31, gz), '성문 돌다리 난간 기둥');
        pa.add('brass', place(G_sphere(0.07, 10, 8), gx, 0.68, gz), '성문 돌다리 난간 구슬');
      }
    }
    function stonePath(pa, pts, seed) {
      const rnd = rng32(seed);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], rr = 0.30 + rnd() * 0.14;
        const mt = (i % 3 === 0) ? 'cobble' : (i % 3 === 1 ? 'stoneCoolDark' : 'rubbleDark');
        const g = G_cyl(rr, rr * 0.86, 0.05, 9, { tile: tt(mt), keepRes: true });
        g.rotateY(rnd() * TAU);
        g.translate(p[0] + (rnd() - 0.5) * 0.16, 0.036 + (i % 2) * 0.004, p[1] + (rnd() - 0.5) * 0.16);
        pa.add(mt, g, '구역 돌길 판석');
      }
    }

    // ── ① 중앙 광장 — 원형 분수·여신 성소는 그대로, 중앙 등불 기념비·벤치·화단 추가 ──
    addLampMonument(pa95, ZG.plaza, 2.8, 3.4);
    addBench(pa95, 1.2, 6.4, -2.956, 1.7);
    addBench(pa95, -2.0, 3.9, -1.966, 1.6);
    addPlanter(pa95, 0.2, 4.6, 1);
    addPlanter(pa95, 5.3, 2.5, 2);
    // ── ② 대장간 거리 — 무기 거치대 2·모루·담금통·숯더미·화로 + 화덕 주황 글로우 ──
    //   ?v=94 — 무기 거치대·모루는 GLB 로 대체(절차 버전은 paRackPh·paAnvilPh 에 빌드 후 성공 시 숨김)
    addWeaponRack(pa95, -7.9, -9.9, 1.041, paRackPh);
    addWeaponRack(pa95, -14.4, -3.6, 1.041, paRackPh);
    addAnvil(pa95, -12.0, -4.3, 0.55, paAnvilPh);
    addTrough(pa95, -12.9, -2.3, 0.4);
    addCoalHeap(pa95, -6.4, -11.4);
    addBrazier(pa95, ZG.smithy, -11.4, -3.2, 1.0, true);
    addGlow(ZG.smithy, -9.5, 1.5, -6.6, 1.9, 'forge', 0.4);
    addGlow(ZG.smithy, -10.9, 1.4, -5.3, 1.4, 'forge', 1.8);
    addSignpost(pa95, 'smithy', VILLAGE_ZONES_V95.smithy.sign, VILLAGE_ZONES_V95.smithy.signSub, 'left', '#c98d4e', -9.9, -1.9, 1.38);
    // ── ③ 여관 & 모닥불 — 벤치·단서/의뢰 게시판·푯말(동료·용병 모닥불 구역) ──
    addBench(pa95, -11.5, 3.2, 0.36, 1.7);
    addClueBoard(pa95, ZG.inn, 7.85, -9.69, -0.965);
    addSignpost(pa95, 'inn', VILLAGE_ZONES_V95.inn.sign, VILLAGE_ZONES_V95.inn.signSub, 'right', '#c9a55f', 4.6, -5.2, -0.724);
    addSignpost(pa95, 'camp', '동료 · 용병 모닥불 구역', 'COMPANIONS & MERCENARIES', 'none', '#c98d4e', -12.6, 2.7, 1.782);
    // ── ④ 시장 & 보급 거리 — 줄무늬 천막 노점 3 + 잡화점/만물상 입구 ──
    addStripedStall(pa95, ZG.market, 17.5, 7.6, -1.95, 3.2, 2.2, 'stripeRed', 1);
    addStripedStall(pa95, ZG.market, 16.8, 4.6, -1.35, 2.8, 2.0, 'stripeGreen', 2);
    addStripedStall(pa95, ZG.market, 22.5, 13.2, -2.45, 3.0, 2.2, 'stripeOchre', 3);
    addSupplyShop(pa95, ZG.market);
    addSignpost(pa95, 'market', VILLAGE_ZONES_V95.market.sign, VILLAGE_ZONES_V95.market.signSub, 'right', '#c9a55f', 14.6, 4.6, -1.41);
    // ── ⑤ 성문 & 감시탑 — 감시탑 2기·돌다리·화로 2·길목 안내 표지판 ──
    //   ?v=94 — 감시탑 2기는 쌍탑 성문(gatehouse) GLB 로 대체(절차 버전은 paGateTowerPh 에 빌드 후 성공 시 숨김)
    addGateTower(pa95, ZG.gate, -25.3, -3.1, 6.2, 0.92, paGateTowerPh, v95GateTowerPh);
    addGateTower(pa95, ZG.gate, -25.3, 4.7, 6.2, 0.92, paGateTowerPh, v95GateTowerPh);
    addGateBridge(pa95);
    addBrazier(pa95, ZG.gate, -23.65, -1.65, 1.05, true);
    addBrazier(pa95, ZG.gate, -23.65, 3.25, 1.05, true);
    addSignpost(pa95, 'gate', VILLAGE_ZONES_V95.gate.sign, VILLAGE_ZONES_V95.gate.signSub, 'left', '#b98f46', -17.4, 3.4, 1.764);
    addSignpost(pa95, 'fieldinfo', '야외 사냥터 · 웨이포인트', 'HUNTING FIELDS & WAYPOINT', 'none', '#b98f46', -21.5, -1.4, 1.506);
    // ── 구역 돌길(광장 ↔ 5구역) ──
    stonePath(pa95, [[-4.6, -2.4], [-5.5, -3.4], [-6.5, -4.1], [-7.5, -5.0], [-8.3, -5.9], [-9.1, -6.5]], 9501);
    stonePath(pa95, [[2.6, -1.4], [3.9, -2.4], [5.1, -3.4], [6.3, -4.4], [7.3, -5.7], [8.0, -6.9], [8.3, -7.8]], 9502);
    stonePath(pa95, [[3.4, 5.6], [4.9, 6.5], [6.5, 7.2], [8.1, 7.8], [9.9, 8.2], [11.6, 8.5], [13.3, 8.8]], 9503);
    stonePath(pa95, [[-4.8, 4.4], [-6.2, 5.0], [-7.5, 5.5], [-8.8, 5.7]], 9504);
    stonePath(pa95, [[-9.8, 1.4], [-11.8, 1.2], [-13.8, 1.0], [-15.8, 0.9], [-17.8, 0.9], [-19.6, 0.9], [-21.2, 0.9]], 9505);

    buildInto(pa95, structGroup, 'TownV95');
    buildInto(paAnvilPh, v95AnvilPh, 'TownV95_AnvilPh');
    buildInto(paRackPh, v95RackPh, 'TownV95_RackPh');
    buildInto(paGateTowerPh, v95GateTowerPh, 'TownV95_GateTowerPh');
    remodel95Info.signCount = remodel95Info.signs.length;
    remodel95Info.parts = structGroup.children.length;
  }

  /* ═══ 13. 굴뚝 연기 스프라이트 — 굴뚝마다 3개 ═══ */
  const smokeSprites = [];
  for (let i = 0; i < smokeEmitters.length; i++) {
    const em = smokeEmitters[i];
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Sprite(smokeMat);
      sp.position.set(em.x, em.y, em.z); sp.scale.set(0.8, 0.8, 1); sp.renderOrder = 7; sp.name = 'TownV48_Smoke';
      sp.userData = { x: em.x, y: em.y, z: em.z, spd: em.spd, off: k / 3, seed: i * 3.1 + k };
      group.add(sp); smokeSprites.push(sp);
    }
  }

  /* ═══ 14b. v4.8.3 아트 폴리시 — 모서리 곡률 림(쿨 블루-바이올렛) + GPU 풀 1드로우콜 ═══ */
  const rimU = createCornerRimUniforms({ colorHex: 0x9aa6dd, intensity: 0.13, power: 2.6 });
  if (!_noRim) {
    for (const k of ['rubble', 'rubbleDark', 'rubbleWarm', 'stoneCool', 'stoneCoolDark', 'cobble', 'darkStone', 'rock', 'roofSlate', 'roofSlateDark', 'roofSlateWarm', 'roofMoss', 'roofRidge', 'planks', 'planksDark', 'iron', 'ironDark']) {
      try { patchCornerSoft(M[k], rimU); } catch (e) { /* noop */ }
    }
  }
  const grass = createTownGrass(LAY);
  grass.mesh.visible = !_noGrass;
  group.add(grass.mesh);

  /* ═══ 14. 애니메이션 · 주야 · 어스름 하늘/안개 정합 ═══ */
  const state = { night: 1 };
  let disposed = false;
  let sceneRef = null;
  // v91 — 마을=따뜻한 휴식 공간: 푸른 안개·하늘 → 따뜻한 노을·황혼(기준표 village_meadow_v91.js). 모든 값은 마을 전용(다른 테마는 dungeon3d 가 재설정).
  const FOG_COLOR = VillageMeadow91.VILLAGE_WARM_THEME.sceneFog.color, FOG_DENSITY = VillageMeadow91.VILLAGE_WARM_THEME.sceneFog.density;
  const BG_COLOR = VillageMeadow91.VILLAGE_WARM_THEME.sceneBackground;
  // 어스름한 밤톤에 맞춘 웅덩이 물감 — dungeon3d 가 마을에 하드코딩으로 깔는 V47 물웅덩이(고정 5곳)를
  // 푸른 반사·포말만 줄여 어두운 젖은 석판으로 녹인다(모듈·uniform 은 그대로, 색·세기만 완만하게 조정).
  function lin(hex) { const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255; return [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)]; }
  const PUD_ = VillageMeadow91.VILLAGE_WARM_THEME.puddles;
  const PUD_SHALLOW = lin(PUD_.shallow), PUD_DEEP = lin(PUD_.deep), PUD_SKY_H = lin(PUD_.skyH), PUD_SKY_Z = lin(PUD_.skyZ), PUD_SKY_G = lin(PUD_.skyG);
  function tuneVillagePuddles() {
    let host = group.parent;
    if (!host) return;
    for (let i = 0; i < host.children.length; i++) {
      const ch = host.children[i];
      if (!ch || ch.name !== 'v47_water_puddle' || !ch.userData) continue;
      if (ch.userData._ardenDusk) continue;
      ch.userData._ardenDusk = true;
      try {
        const mesh = ch.children && ch.children[0];
        const u = mesh && mesh.material && mesh.material.uniforms;
        if (!u) continue;
        if (u.uShallowColor) u.uShallowColor.value = PUD_SHALLOW.slice();
        if (u.uDeepColor) u.uDeepColor.value = PUD_DEEP.slice();
        if (u.uSkyHorizon) u.uSkyHorizon.value = PUD_SKY_H.slice();
        if (u.uSkyZenith) u.uSkyZenith.value = PUD_SKY_Z.slice();
        if (u.uSkyGround) u.uSkyGround.value = PUD_SKY_G.slice();
        if (u.uEnvIntensity) u.uEnvIntensity.value = 0.55;
        if (u.uFresnel) u.uFresnel.value = [0.05, 0.66, 3.3];
        if (u.uBodyParams) u.uBodyParams.value = [3.1, 0.30, 0.80, 0.74];
        if (u.uFoamParams) { const v = u.uFoamParams.value; v[0] = 0.10; }
        if (u.uSunParams) { const v = u.uSunParams.value; v[0] = 0.55; v[2] = 0.14; }
      } catch (e) { /* noop */ }
    }
  }
  /* ── v4.9 뉴 트리스트람 조명 — 낮은 각도의 웜 키라이트(노을빛)가 길고 짙은 그림자를 드리운다 ──
     마을은 dungeon3d 의 태양 그림자 라이트(dc48_sunLight)를 공유한다. 마을.update 는
     sunShadow.follow() 뒤에 불리므로, 그 라이트의 색·세기·방향(타겟=마을 중심)·섀도 프러스텀을
     여기서 다시 잡는다(다른 테마로 나가면 마을 update 가 멈춰 dungeon3d 값으로 돌아간다). */
  const triL = { scanned: false, sun: null, amb: null, hemi: null, moonLight: null, fillLight: null, dirs: [], shadowTuned: false };
  function scanTristramLights() {
    if (!sceneRef || triL.scanned) return;
    try {
      sceneRef.traverse(function (o) {
        if (!o || !o.isLight) return;
        if (o.isAmbientLight) { triL.amb = o; return; }
        if (o.isHemisphereLight) { triL.hemi = o; return; }
        if (o.isDirectionalLight) {
          if (o.name === 'dc48_sunLight') triL.sun = o;
          // v91 — 따뜻한 달빛을 써도 매 프레임 분류가 흔들리지 않게 이름으로 식별한다(기존 색 분기는 폴백).
          else if (o.name === 'dc_moonLight') triL.moonLight = o;
          else if (o.name === 'dc_floorFill') triL.fillLight = o;
          else triL.dirs.push(o);
        }
      });
      triL.scanned = true;
    } catch (e) { /* noop */ }
  }
  function syncTristramLighting() {
    if (!useTristram) return;
    scanTristramLights();
    const T = TOWN_TRISTRAM_V49;
    if (triL.sun) {
      const d = T.keyLight.dir, tg = T.keyLight.target;
      try {
        triL.sun.color.setHex(T.keyLight.color);
        triL.sun.intensity = T.keyLight.intensity;
        if (triL.sun.target) {
          triL.sun.target.position.set(tg[0], tg[1], tg[2]);
          triL.sun.target.updateMatrixWorld(true);
        }
        triL.sun.position.set(tg[0] + d[0] * 46, tg[1] + d[1] * 46, tg[2] + d[2] * 46);
        triL.sun.updateMatrixWorld(true);
        if (triL.sun.shadow) {
          const cam = triL.sun.shadow.camera;
          const EXT = 26;
          if (cam && cam.isOrthographicCamera && (Math.abs(cam.right - EXT) > 0.01 || Math.abs(cam.far - 140) > 0.01)) {
            cam.left = -EXT; cam.right = EXT; cam.top = EXT; cam.bottom = -EXT; cam.near = 0.5; cam.far = 140;
            cam.updateProjectionMatrix();
          }
          if (!triL.shadowTuned) {
            triL.sun.shadow.bias = -0.0007;
            triL.sun.shadow.normalBias = 0.045;
            triL.sun.shadow.needsUpdate = true;
            triL.shadowTuned = true;
          }
        }
      } catch (e) { /* noop */ }
    }
    if (triL.moonLight) { try { triL.moonLight.color.setHex(T.moon.color); triL.moonLight.intensity = T.moon.intensity; } catch (e) { /* noop */ } }
    if (triL.fillLight) { try { if (T.floorFillColor) triL.fillLight.color.setHex(T.floorFillColor); triL.fillLight.intensity = T.floorFill; } catch (e) { /* noop */ } }
    for (let i = 0; i < triL.dirs.length; i++) {
      const l = triL.dirs[i];
      try {
        if (l.color && l.color.b > l.color.r + 0.05) { l.color.setHex(T.moon.color); l.intensity = T.moon.intensity; }
        else { l.intensity = T.floorFill; }
      } catch (e) { /* noop */ }
    }
    if (triL.amb) { try { triL.amb.color.setHex(T.ambient.color); triL.amb.intensity = T.ambient.intensity; } catch (e) { /* noop */ } }
    if (triL.hemi) { try { triL.hemi.color.setHex(T.hemi.sky); triL.hemi.groundColor.setHex(T.hemi.ground); triL.hemi.intensity = T.hemi.intensity; } catch (e) { /* noop */ } }
  }
  function syncAtmosphere() {
    // PR #284 스카이돔(어스름한 수평선)과 어우러지도록 마을의 안개 색·농도·배경을 맞춘다(마을 테마에서만, 다른 테마는 dungeon3d 가 다시 설정)
    if (!sceneRef) {
      let p = group.parent;
      while (p && !p.isScene) p = p.parent;
      if (!p) return; sceneRef = p;
    }
    try {
      if (sceneRef.fog && sceneRef.fog.isFogExp2) {
        if (sceneRef.fog.color) sceneRef.fog.color.setHex(FOG_COLOR);
        sceneRef.fog.density = FOG_DENSITY; // QA 상한 ≤ 0.003
      }
      if (sceneRef.background && sceneRef.background.isColor) sceneRef.background.setHex(BG_COLOR);
    } catch (e) { /* noop */ }
    tuneVillagePuddles();
    syncTristramLighting();
  }
  function update(t, dt) {
    if (disposed) return;
    syncAtmosphere();
    const n = state.night;
    smokeMat.opacity = (0.15 + 0.20 * n);
    glowWarmMat.opacity = 0.08 + 0.12 * n; glowGoldMat.opacity = 0.05 + 0.08 * n;
    glowForgeMat.opacity = 0.12 + 0.12 * n; glowBlueMat.opacity = 0.16 + 0.10 * n;
    grass.update(t);
    hazeMat.opacity = 0.05 + 0.055 * n;
    for (let i = 0; i < smokeSprites.length; i++) {
      const sp = smokeSprites[i], u = sp.userData;
      const k = ((t * u.spd + u.off) % 1 + 1) % 1;
      sp.position.set(u.x + Math.sin(t * 0.7 + u.seed) * 0.36 * k, u.y + k * 3.5, u.z + Math.cos(t * 0.55 + u.seed) * 0.3 * k);
      const sc = 0.72 + k * 2.3; sp.scale.set(sc, sc, 1);
    }
    for (let i = 0; i < lampsAnim.length; i++) {
      const l = lampsAnim[i];
      if (l.fire) {
        const fl = 0.8 + 0.13 * Math.sin(t * 8.5 + 1.1) + 0.07 * Math.sin(t * 14.1) + 0.05 * Math.sin(t * 4.6 + 0.3);
        l.light.intensity = l.base * fl * (0.45 + 0.55 * n);
        if (l.glow) { l.glow.scale.set(1.4 + 0.22 * fl, 1.4 + 0.22 * fl, 1); }
        if (M.coal) M.coal.emissiveIntensity = (0.95 + 0.35 * fl) * (0.70 + 0.30 * n);
      } else {
        const fl = 0.88 + 0.08 * Math.sin(t * 6.3 + l.ph) + 0.04 * Math.sin(t * 13.7 + l.ph * 2);
        l.light.intensity = l.base * fl * (0.55 + 0.45 * n);
        if (l.glow) l.glow.scale.set(1.15 * (0.94 + 0.08 * fl), 1.15 * (0.94 + 0.08 * fl), 1);
      }
    }
    lampGlassMat.emissiveIntensity = (0.72 + 0.26 * n) * (0.90 + 0.10 * Math.sin(t * 7.1));
    if (M.lampCore) M.lampCore.emissiveIntensity = (0.92 + 0.30 * n) * (0.86 + 0.14 * Math.sin(t * 9.3));
    for (let v = 0; v < winMats.length; v++) {
      const b = winMats[v].userData.winBase;
      winMats[v].emissiveIntensity = b * (0.78 + 0.22 * n) * (0.94 + 0.06 * Math.sin(t * (1.3 + v * 0.4) + v * 2.1));
    }
    for (let i = 0; i < windowSprites.length; i++) {
      const w = windowSprites[i], sc = w.baseScale * (1 + 0.05 * Math.sin(t * 1.6 + w.ph));
      w.spr.scale.set(sc, sc, 1);
    }
    for (let i = 0; i < flamesAnim.length; i++) {
      const f = flamesAnim[i], d = f.def;
      const w = 1 + 0.10 * Math.sin(t * d.sp + f.ph) + 0.05 * Math.sin(t * d.sp * 2.2);
      const h = 1 + 0.17 * Math.sin(t * d.sp * 0.82 + f.ph * 1.3) + 0.07 * Math.sin(t * d.sp * 1.9);
      f.grp.scale.set(w, h, w); f.grp.rotation.y = 0.3 * Math.sin(t * 1.25 + f.ph);
    }
    // 포탈 회전 — 규열 소용돌이·링·바닥 룬
    if (portalGroup) {
      const u = portalGroup.userData;
      if (u.vr1) u.vr1.rotation.z = t * 0.55;
      if (u.vr2) u.vr2.rotation.z = -t * 0.85;
      if (u.core) u.core.rotation.z = t * 0.28;
      if (u.floorRune) u.floorRune.rotation.z = -t * 0.16;
    }
    if (forestHandle && leafCpuUpdate) forestHandle.update(t);
  }
  /* ═══ 15. (v94) 성곽 3종·소품 6종 1K GLB 실전 배치 — 지연 로딩 · 자산별 우아한 폴백 ═══
     attachTownV94 는 동기 반환(부팅 비차단) · GLB 로드가 성공한 자산의 절차 플레이스홀더만 숨긴다. */
  let townV94 = null;
  try {
    townV94 = attachTownV94({
      group,
      placeholders: {
        wall: v94WallPlaceholder, towers: v94TowerPlaceholder,
        gate: v94GatePlaceholder, gateTowers: v94GateTowersPlaceholder,
        anvil: v94AnvilPlaceholder, racks: v94RackPlaceholder
      },
      windowSprites
    });
  } catch (e) { townV94 = null; try { console.warn('[town-v94] attach 실패 — 절차 성곽·소품 유지', e); } catch (e2) { /* noop */ } }

  update(0, 1 / 60);

  const ready = Promise.all(pending.map(function (p) { return p.then(function () { return true; }, function () { return false; }); })).then(function () { return handle; });

  const handle = {
    group, name: 'town_v45', spec: TOWN_V45_SPEC,
    stats: triStats(group),
    counts: {
      buildings: LAY.buildings.length, lamps: LAY.lamps.length, trees: LAY.trees.length, puddles: LAY.puddles.length, roads: LAY.roads.length,
      well: 1, portal: 1, gate: 1, carts: 3, chimneys: smokeEmitters.length, smokeSprites: smokeSprites.length,
      remodel95Zones: 5, remodel95Signs: remodel95Info ? remodel95Info.signCount : 0, interiors: 3
    },
    remodel95: remodel95Info,
    lights: lights,
    tristram: useTristram ? { enabled: true, heroHeightM: TOWN_TRISTRAM_V49.heroHeightM, eavesMinM: TOWN_TRISTRAM_V49.eavesMinM, eavesMaxM: TOWN_TRISTRAM_V49.eavesMaxM, mud: true, flagstones: true, keyLight: TOWN_TRISTRAM_V49.keyLight } : null,
    farRange: farRange ? { spec: farRange.stats.specId, stats: farRange.stats, layers: farRange.layers, meshes: farRange.meshes.map(function (m) { return m.name; }) } : null,
    parts: { portal: portalGroup, gate: gateWaypointGroup, well: wellGroup, remodel95: remodel95Group, v94: townV94 ? townV94.root : null },
    v94: townV94,
    v94State: function () { return townV94 ? townV94.getStatus() : null; },
    smokeSprites: smokeSprites, windowSprites: windowSprites,
    forest: forestStats || null,
    artPolish: { mossCoverage: mossMask.coverage, grassCount: grass.count, grassTris: grass.tris, grassDrawCalls: grass.drawCalls, rim: true,
      mossDebug: { slabPatched: !!(slabMatRef && String(slabMatRef.onBeforeCompile).includes('uTapMossMask')), groundPatched: !!(groundMatRef && String(groundMatRef.onBeforeCompile).includes('uTapMossMask')), slabKey: slabMatRef ? String(slabMatRef.customProgramCacheKey()).slice(-24) : null, slabVersion: slabMatRef ? slabMatRef.version : 0, slabVisible: !!(slabMatRef && slabMatRef.userData) } },
    update: function (t, dt) { update(t, dt); },
    /** v4.8 — 잎 InstancedMesh 를 GPU 바람(adoptLeafInstancedMesh)으로 전환한 뒤 CPU 행렬 갱신을 끈다. */
    disableLeafCpuUpdate: function () { leafCpuUpdate = false; },
    setNight: function (v) { state.night = clamp(v, 0, 1); },
    setLightsVisible: function (v) { for (const l of lights) l.light.visible = !!v; },
    dispose: function () {
      if (disposed) return;
      disposed = true;
      try { if (townV94 && townV94.dispose) townV94.dispose(); } catch (e) { /* noop */ }
      disposeObject(group);
      try { if (mossMask && mossMask.texture) mossMask.texture.dispose(); } catch (e) { /* noop */ }
      for (const m of Object.values(M)) { if (m && m.userData && m.userData.ownMaterial) m.userData.ownDisposed = true; }
    }
  };
  handle.ready = ready.then(function () { return handle; });
  return handle;
}

export default { TOWN_V45_LAYOUT, TOWN_V45_SPEC, TOWN_TRISTRAM_V49, createLargeTown };
