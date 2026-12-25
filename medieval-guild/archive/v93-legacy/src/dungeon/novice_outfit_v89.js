// novice_outfit_v89.js — 《다크 솔트》 ?v=89 수습 모험가 기본 복장 (가죽·천 튜닉 + 가슴 스트랩 + 벨트 + 허리주머니)
// 'use strict';
//
// ── 왜 만든 것인가 (v89) ─────────────────────────────────────────────────────
//  · 실플레이 QA: 장비를 벗은 영웅이 거의 민짜 검은 바디슈트(맨네킹 실루엣)로 보였다.
//  · 그래서 갑옷 슬롯이 비어 있을 때 입히는 '기본 복장'을 따로 만든다:
//      - 아마(천) 튜닉 — 몸통 실측 프로파일(TX/TZ)을 따라 어깨~허벅지 위까지 내려오는 무채색 천 옷 + 가죽 밑단 트림
//      - 앞자락 끈 여밈(가죽 코드) — 평민/수습 느낌의 세로 플래킷
//      - 가죽 발드릭(가슴 대각 스트랩) + 놋쇠 버클·스터드 — \"가슴 스트랩\"
//      - 가죽 벨트(놋쇠 버클·꼬리) + 왼쪽 허리 주머니
//  · 장착한 갑옷·장갑·장화가 있으면 그 블록이 이 기본 복장을 대신한다(bag_hero_gear_3d.js applyGear).
//  · 좌표계: UAL 7등신 바인드 좌표(정면 +Z · 좌측 +X · 위 +Y). 소켓은 기존 슬롯 재사용 —
//      'belt' 슬롯 블록 하나(v89_novice_harness)가 튜닉(DEF-spine003)과 벨트·주머니(DEF-hips)를 함께 낸다.
//  · THREE·G·kit 는 ctx 로 주입(순수 모듈) · Math.random 없음 · DOM 없음 · 결정론.
//  · 재질은 kit.__v89Mats 캐시 공유 · 텍스처는 kit.mats 의 기존 맵만 재사용(새 로더 없음).
//  · ⚠ 알려진 중첩(v89 계약 메모 · 정리는 별도 후속 PR): bag_hero_gear_3d.js NOVICE_BASE 는 갑옷 빈 자리에
//      chest='traveler_cloth'(여행자 천옷 튜닉) + belt='v89_novice_harness'(이 모듈의 튜닉·벨트)를 동시에 부착한다.
//      → 상반신에서 두 튜닉 메시가 겹친다(이 모듈: 튜닉 20 mesh/3,552 tris + 벨트 48 mesh/2,196 tris).
//      v89 범위에서는 중첩을 계약으로만 문서화하고(NOVICE_V89_OVERLAP_CONTRACT), 단일 기본 몸통 + 장식(재질별 merge)
//      으로 정리하는 큰 리팩터링은 별도 PR로 분리한다.
//  · 슬롯 소유 계약: 이 모듈은 'belt' 슬롯 하나만 소유하며 'chest' 슬롯(traveler_cloth)은 호출 측 소유다 — 건드리지 않는다.

import { createGeomKit } from './ual_pbr_geometry_v48.js';

export const NOVICE_OUTFIT_V89_SOURCE = 'novice_outfit_v89';
export const NOVICE_OUTFIT_V89_VERSION = '1.0.0';
export const NOVICE_V89_BLOCK = Object.freeze({
  harness: 'v89_novice_harness',
});
export const NOVICE_V89_SLOT = 'belt';
/* v89 알려진 중첩 계약 — NOVICE_BASE(chest traveler_cloth)와 상반신 튜닉이 겹친다.
 *  정리(단일 기본 몸통+장식 · 재질별 merge)는 별도 후속 PR — 이 모듈은 'belt' 슬롯만 소유한다. */
export const NOVICE_V89_OVERLAP_CONTRACT = Object.freeze({
  overlapsWith: 'chest:traveler_cloth',
  owner: 'bag_hero_gear_3d.js NOVICE_BASE',
  ownedSlot: 'belt',
  touchingSlots: Object.freeze(['belt']),
  tunicMeshes: 20, tunicTris: 3552, beltMeshes: 48, beltTris: 2196,
  note: 'v89 는 중첩을 계약으로만 명시 · 단일 기본 몸통 정리는 후속 PR',
});

/* 토르소 단면 프로파일 — gear_variety_v85 / gear_detail_v2 실측과 같은 값(아래 허벅지 위 0.86 ~ 목 1.56). */
const V89_TX = [[0.86, 0.150], [0.92, 0.158], [0.98, 0.152], [1.04, 0.140], [1.10, 0.136], [1.16, 0.130], [1.20, 0.140], [1.26, 0.148], [1.32, 0.156], [1.38, 0.170], [1.44, 0.176], [1.48, 0.172], [1.51, 0.158], [1.54, 0.118], [1.56, 0.100]];
const V89_TZ = [[0.86, 0.072], [0.92, 0.098], [0.98, 0.108], [1.04, 0.116], [1.10, 0.122], [1.16, 0.122], [1.20, 0.124], [1.26, 0.126], [1.32, 0.126], [1.38, 0.128], [1.44, 0.112], [1.48, 0.090], [1.51, 0.072], [1.54, 0.048], [1.56, 0.036]];
const V89_CZ = [[0.86, 0.010], [0.98, 0.008], [1.06, 0.008], [1.16, 0.006], [1.26, 0.004], [1.38, 0.000], [1.48, -0.008], [1.54, -0.012], [1.56, -0.012]];
const DEG = Math.PI / 180;

/** 몸통 표면 위 한 점 — th=0 정면(+Z) · th=90 좌측(+X) · th=180 뒤통수. */
function torsoPtV89(G, y, thDeg, out, e) {
  const rx = G.curve1(V89_TX, y) + (out || 0);
  const rz = G.curve1(V89_TZ, y) + (out || 0);
  const cz = G.curve1(V89_CZ, y);
  const th = thDeg * DEG, s = Math.sin(th), c = Math.cos(th), k = e || 0.88;
  return [rx * Math.sign(s) * Math.pow(Math.abs(s), k), y, cz + rz * Math.sign(c) * Math.pow(Math.abs(c), k)];
}

function matV89(THREE, kit, key, spec) {
  if (!kit.__v89Mats) kit.__v89Mats = {};
  if (kit.__v89Mats[key]) return kit.__v89Mats[key];
  const opts = Object.assign({ roughness: 0.9, metalness: 0.02, envMapIntensity: 0.3 }, spec);
  const K = (kit && kit.mats) || {};
  if (opts.leather && K.leather && K.leather.normalMap) { opts.normalMap = K.leather.normalMap; opts.normalScale = new THREE.Vector2(0.8, 0.8); }
  if (opts.cloth && K.clothLinen && K.clothLinen.map) opts.map = K.clothLinen.map;
  delete opts.leather; delete opts.cloth;
  const m = new THREE.MeshStandardMaterial(opts);
  m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide;
  m.name = 'v89_' + key;
  kit.__v89Mats[key] = m;
  return m;
}

/** ?v=89 기본 복장 재질 팔레트 — 무채색 아마 + 가죽 + 약한 놋쇠(과한 금빛 없이 수습 느낌). */
export function noviceMatsV89(THREE, kit) {
  return {
    linen: matV89(THREE, kit, 'novice_linen', { color: 0x6b5d45, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.26, cloth: true }),
    linenDark: matV89(THREE, kit, 'novice_linen_dark', { color: 0x4a4032, roughness: 0.97, metalness: 0.0, envMapIntensity: 0.22, cloth: true }),
    trim: matV89(THREE, kit, 'novice_trim', { color: 0x3c2e1e, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.3, leather: true }),
    leather: matV89(THREE, kit, 'novice_leather', { color: 0x4e3825, roughness: 0.84, metalness: 0.03, envMapIntensity: 0.34, leather: true }),
    leatherHi: matV89(THREE, kit, 'novice_leather_hi', { color: 0x634832, roughness: 0.82, metalness: 0.03, envMapIntensity: 0.36, leather: true }),
    brass: matV89(THREE, kit, 'novice_brass', { color: 0x9c7b3c, roughness: 0.46, metalness: 0.86, envMapIntensity: 0.75 }),
  };
}

/**
 * ?v=89 수습 모험가 기본 복장 하네스 빌더.
 * 반환: [{ bone:'DEF-spine003', group: 튜닉 }, { bone:'DEF-hips', group: 벨트·주머니 }]
 * ctx = { THREE, G, kit, anchors? }
 */
export function buildNoviceHarnessV89(ctx) {
  const { THREE, G, kit } = ctx;
  const V = G.V3;
  const M = noviceMatsV89(THREE, kit);
  const bodyItems = [];   // DEF-spine003 — 튜닉 + 가슴 스트랩
  const hipItems = [];    // DEF-hips — 벨트 + 주머니
  const addB = (geo, mat) => bodyItems.push({ geo, mat });
  const addH = (geo, mat) => hipItems.push({ geo, mat });

  /* ── ① 아마 튜닉 (loftY 링) — 어깨~허벅지 위, 밑단은 살짝 퍼진다 ── */
  {
    const rings = [];
    const ys = [0.900, 0.930, 0.960, 0.990, 1.020, 1.050, 1.080, 1.110, 1.140, 1.180, 1.220, 1.260, 1.300, 1.340, 1.380, 1.420, 1.460, 1.490];
    for (const y of ys) {
      // 밑단으로 갈수록 바깥으로 퍼지는 천 자락 + 허리에서 살짝 조임
      const flare = 0.024 + 0.016 * Math.pow(Math.max(0, (1.10 - y) / 0.20), 1.35);
      const waistPinch = y > 1.02 && y < 1.16 ? -0.006 : 0;
      rings.push({ y, rx: G.curve1(V89_TX, y) + flare + waistPinch, rz: G.curve1(V89_TZ, y) + flare + waistPinch, cz: G.curve1(V89_CZ, y), p: 1.85 });
    }
    // 목 둘레로 좁아지는 깃(스쿱 넥)
    rings.push({ y: 1.520, rx: 0.104, rz: 0.086, cz: -0.010, p: 2.0 });
    rings.push({ y: 1.548, rx: 0.086, rz: 0.072, cz: -0.012, p: 2.0 });
    const tunic = G.loftY(rings, 30, { tileU: 4, tileV: 3 });
    addB(tunic, M.linen);

    // 밑단 가죽 트림 (닫힌 루프 튜브)
    const hemPts = [];
    for (let i = 0; i < 30; i++) {
      const p = torsoPtV89(G, 0.902, (i / 30) * 360, 0.041, 0.88);
      hemPts.push(V(p[0], p[1], p[2]));
    }
    addB(G.tube(hemPts, 0.0085, 40, 5, { closed: true, tension: 0.5 }), M.trim);

    // 어깨깃(목 둘레) 가죽 파이핑
    const collarPts = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      collarPts.push(V(0.090 * Math.sin(a), 1.546, -0.012 + 0.075 * Math.cos(a)));
    }
    addB(G.tube(collarPts, 0.0065, 28, 5, { closed: true, tension: 0.5 }), M.trim);

    // 앞자락 세로 여밈(플래킷) — 가죽 코드 + 가로 끈 4개
    const placketPts = [];
    for (const y of [1.10, 1.16, 1.24, 1.32, 1.40, 1.455]) {
      const p = torsoPtV89(G, y, 0, 0.0295, 0.88);
      placketPts.push(V(p[0], p[1], p[2]));
    }
    addB(G.tube(placketPts, 0.0072, 20, 5), M.trim);
    for (const y of [1.19, 1.28, 1.37, 1.44]) {
      const a = torsoPtV89(G, y, -8, 0.0305, 0.88), b = torsoPtV89(G, y - 0.016, 8, 0.0305, 0.88);
      addB(G.tube([V(a[0], a[1], a[2]), V(b[0], b[1], b[2])], 0.0042, 6, 5), M.leatherHi);
    }

    // 세로 주름 3줄(옷감 결) — 아주 얇은 음영선
    for (const th of [-38, 38, 150]) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const y = 0.94 + (k / 8) * 0.48;
        const p = torsoPtV89(G, y, th + 3 * Math.sin(k * 1.1), 0.0308 + (y < 1.08 ? (1.08 - y) * 0.08 : 0), 0.88);
        pts.push(V(p[0], p[1], p[2]));
      }
      addB(G.tube(pts, 0.0034, 16, 4), M.linenDark);
    }
  }

  /* ── ② 가슴 대각 스트랩(발드릭) — 오른 어깨 → 왼 허리 + 놋쇠 버클·스터드 ── */
  {
    const pts = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const th = -56 + t * 116;                       // -56°(오른어깨) → +60°(왼허리)
      const y = 1.498 - t * 0.415;
      const out = 0.0325 + 0.003 * Math.sin(t * Math.PI);
      const p = torsoPtV89(G, y, th, out, 0.88);
      pts.push(V(p[0], p[1], p[2]));
    }
    addB(G.tube(pts, 0.0125, 30, 6, { tension: 0.4 }), M.leather);
    // 스트랩 가장자리 밝은 가죽 선
    const edge = pts.map((p) => V(p.x * 1.0, p.y + 0.0125, p.z * 1.0));
    addB(G.tube(edge, 0.0036, 24, 4, { tension: 0.4 }), M.leatherHi);
    // 가슴 중앙 놋쇠 버클 (th≈2°, y≈1.30)
    {
      const t = (1.498 - 1.30) / 0.415;
      const th = -56 + t * 116;
      const p = torsoPtV89(G, 1.30, th, 0.039, 0.88);
      const q = [0, th * DEG, 0];
      const frame = G.box(0.050, 0.050, 0.012); G.trs(frame, [p[0], p[1], p[2]], q);
      addB(frame, M.brass);
      const inner = G.box(0.030, 0.030, 0.016); G.trs(inner, [p[0], p[1], p[2]], q);
      addB(inner, M.leather);
      const pin = G.box(0.040, 0.006, 0.018); G.trs(pin, [p[0], p[1], p[2]], q);
      addB(pin, M.brass);
    }
    // 스트랩 스터드 4개
    for (const t of [0.16, 0.36, 0.70, 0.86]) {
      const th = -56 + t * 116, y = 1.498 - t * 0.415;
      const p = torsoPtV89(G, y, th, 0.0365, 0.88);
      const s = G.sphere(0.0068, 8, 6); G.trs(s, [p[0], p[1], p[2]], null, [1, 1, 0.7]);
      addB(s, M.brass);
    }
  }

  /* ── ③ 가죽 벨트(놋쇠 버클·꼬리) + 왼쪽 허리 주머니 — DEF-hips ── */
  {
    const BY = 1.062;                                  // 와리스트 라인(기존 gd2 벨트와 같은 높이)
    const N = 30;
    const bandPts = [];
    for (let i = 0; i < N; i++) {
      const p = torsoPtV89(G, BY, (i / N) * 360, 0.040, 0.86);
      bandPts.push(V(p[0], p[1], p[2]));
    }
    // 벨트 밴드: 닫힌 루프 튜브를 살짝 납작하게(가로로 긴 단면) — 위·아래 2줄로 띠 느낌
    const top = bandPts.map((p) => V(p.x, BY + 0.026, p.z));
    const bot = bandPts.map((p) => V(p.x, BY - 0.026, p.z));
    addH(G.tube(top, 0.0145, 40, 6, { closed: true, tension: 0.5 }), M.leather);
    addH(G.tube(bot, 0.0145, 40, 6, { closed: true, tension: 0.5 }), M.leather);
    // 밴드 면(위·아래 튜브 사이를 잇는 띠) — 4각 박스 36개를 타원 접선에 맞춰 배치
    for (let i = 0; i < 36; i++) {
      const a0 = (i / 36) * 360, a1 = ((i + 1) / 36) * 360;
      const p0 = torsoPtV89(G, BY, a0, 0.040, 0.86), p1 = torsoPtV89(G, BY, a1, 0.040, 0.86);
      const mx = (p0[0] + p1[0]) / 2, mz = (p0[2] + p1[2]) / 2;
      const tx = p1[0] - p0[0], tz = p1[2] - p0[2];
      const len = Math.hypot(tx, tz) || 0.01;
      const g = G.box(len * 1.06, 0.060, 0.014);
      G.trs(g, [mx, BY, mz], [0, Math.atan2(-tz, tx), 0]);
      addH(g, M.leather);
    }
    // 벨트 상·하단 밝은 가죽 선
    addH(G.tube(top.map((p) => V(p.x, BY + 0.031, p.z)), 0.0040, 40, 4, { closed: true }), M.leatherHi);
    addH(G.tube(bot.map((p) => V(p.x, BY - 0.031, p.z)), 0.0040, 40, 4, { closed: true }), M.leatherHi);
    // 놋쇠 버클(정면) + 쐐기
    {
      const fr = G.box(0.064, 0.070, 0.016); G.trs(fr, [0, BY, 0.150]);
      addH(fr, M.brass);
      const hole = G.box(0.038, 0.044, 0.020); G.trs(hole, [0, BY, 0.150]);
      addH(hole, M.leather);
      const prong = G.box(0.052, 0.008, 0.022); G.trs(prong, [0.006, BY, 0.150]);
      addH(prong, M.brass);
    }
    // 벨트 꼬리(정면 왼쪽으로 늘어짐)
    {
      const p = torsoPtV89(G, BY, 16, 0.044, 0.86);
      const tail = G.box(0.034, 0.150, 0.010);
      G.trs(tail, [p[0], BY - 0.052, p[2] + 0.006], [0.10, 16 * DEG, 0.06]);
      addH(tail, M.leatherHi);
      const tip = G.box(0.038, 0.014, 0.012); G.trs(tip, [p[0], BY - 0.124, p[2] + 0.016], [0.10, 16 * DEG, 0.06]);
      addH(tip, M.brass);
    }
    // 왼쪽 허리 주머니
    {
      const p = torsoPtV89(G, 1.005, 70, 0.062, 0.86);
      const rot = [0, 70 * DEG, 0.05];
      const bag = G.box(0.085, 0.100, 0.048); G.trs(bag, [p[0], p[1], p[2]], rot);
      addH(bag, M.leatherHi);
      const flap = G.box(0.090, 0.036, 0.054); G.trs(flap, [p[0], p[1] + 0.038, p[2]], rot);
      addH(flap, M.leather);
      const stud = G.sphere(0.0075, 8, 6); G.trs(stud, [p[0] + 0.0, p[1] + 0.026, p[2] + 0.028], rot, [1, 1, 0.7]);
      addH(stud, M.brass);
    }
  }

  const packV89 = (items, name) => {
    const grp = new THREE.Group(); grp.name = name;
    for (const it of items) {
      const mesh = new THREE.Mesh(it.geo, it.mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      grp.add(mesh);
    }
    return grp;
  };
  const gTunic = packV89(bodyItems, 'V89_novice_tunic_harness');
  const gBelt = packV89(hipItems, 'V89_novice_belt');
  return [
    { bone: 'DEF-spine003', group: gTunic },
    { bone: 'DEF-hips', group: gBelt },
  ];
}

/** gearRegistry 에 기본 복장 블록을 등록 — bag_hero_gear_3d.js 가 hero.attachBlock('belt', 'v89_novice_harness') 로 부착. */
export function registerNoviceOutfitV89(ctxKit) {
  const { THREE, kit } = ctxKit;
  const registry = ctxKit.registry || (kit && kit.__gearRegistry);
  if (!registry) throw new Error('registerNoviceOutfitV89: registry(kit.__gearRegistry) 필요');
  const G = ctxKit.G || createGeomKit(THREE);
  for (const cls of ['warrior', 'archer', 'mage']) {
    registry[cls] = registry[cls] || {};
    registry[cls][NOVICE_V89_SLOT] = registry[cls][NOVICE_V89_SLOT] || {};
    registry[cls][NOVICE_V89_SLOT][NOVICE_V89_BLOCK.harness] = {
      blockId: NOVICE_V89_BLOCK.harness, slot: NOVICE_V89_SLOT, cls, label: '수습 모험가 기본 복장(튜닉·가슴 스트랩·벨트)', v89: true,
      build: (ctx) => buildNoviceHarnessV89({ THREE, G: ctx.G || G, kit: ctx.kit || kit, anchors: ctx.anchors }),
    };
  }
  return registry;
}

/**
 * UAL 마네킹 몸 재질(body)을 기본 복장 아래의 거친 아마/가죽 속옷 톤으로 보정한다.
 *  기존: chainmail 맵 + 금속 0.55 → 빛을 거의 받지 않아 검은 고무 바디슈트처럼 보였다.
 *  kit 인스턴스(가방 전용 env.kit)에만 적용 — 본편 다른 영웅과 공유하지 않는다.
 */
export function tuneNoviceBodyMaterialV89(kit) {
  const mats = kit && kit.mats;
  if (!mats || !mats.body) return null;
  const b = mats.body;
  if (b.userData && b.userData.noviceToneV89) return b.userData.noviceToneV89;
  const linenMap = (mats.clothLinen && mats.clothLinen.map) || (mats.clothDark && mats.clothDark.map) || null;
  if (linenMap) { b.map = linenMap; }
  if (b.color && typeof b.color.setHex === 'function') b.color.setHex(0x7a6a55);
  b.roughness = 0.95; b.metalness = 0.03; b.envMapIntensity = 0.26;
  b.needsUpdate = true;
  const info = { tuned: true, map: !!linenMap, color: 0x7a6a55, roughness: b.roughness, metalness: b.metalness };
  b.userData = Object.assign({}, b.userData || {}, { noviceToneV89: info });
  return info;
}

export default Object.freeze({
  NOVICE_OUTFIT_V89_SOURCE, NOVICE_OUTFIT_V89_VERSION, NOVICE_V89_BLOCK, NOVICE_V89_SLOT, NOVICE_V89_OVERLAP_CONTRACT,
  noviceMatsV89, buildNoviceHarnessV89, registerNoviceOutfitV89, tuneNoviceBodyMaterialV89,
});
