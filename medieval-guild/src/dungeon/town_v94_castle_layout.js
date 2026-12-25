// town_v94_castle_layout.js — 《다크 솔트》 ?v=94 성곽 3종 · 마을 소품 6종 실전 배치 기준표 (순수 데이터 · THREE 의존 0)
// ─────────────────────────────────────────────────────────────────────────
// ?v=94 배치 원칙 (브리프 확정 · work/castle-kit-batch4/castle_metrics.json · work/village-props-batch6/prop_metrics.json):
//  · 성곽 3종 (assets/models/arch/): 커튼월(tint 0.53 · Z 스케일 0.50 · rough 0.85 · metal 0.0) · 원형 망루(tint 0.50)
//    · 쌍탑 성문(tint 0.60). 모든 모듈은 floorOffsetY 로 지면에 접지하고 centerXZ 로 수평 중심을 맞춘다.
//  · 원형 망루는 **모든 90° 모서리에 앵커 기둥**으로 세우고, 곧은 커튼월 끝은 망루 중심 쪽으로 1.2m
//    (망루 반지름 1.88m 보다 작게) **겹쳐 넣어(snap overlap)** 모서리가 절대 틀어지거나 벌어지지 않는다.
//  · 마을 소품 6종 (assets/models/props/): 모루·무기 거치대·수레·모닥불 가마솥·가로등·표지판.
//  · 문(여관·대장간·보급소) "들어가기" 배지는 별도 라벨 대신 주 시설 라벨 옆 칩으로 합친다(?v=94 모바일 겹침 0).
// 이 파일은 THREE 없이 Node QA 에서 바로 import 된다 (브라우저 로더는 town_v94_castle_props.js).
// ─────────────────────────────────────────────────────────────────────────

export const MODULE_ID = 'town_v94_castle_layout';
export const MODULE_VERSION = '94.0.0';

/* ── 성곽 키트 3종 계측 (castle_metrics.json) ── */
export const ARCH_V94 = Object.freeze({
  curtainWall: Object.freeze({
    id: 'arch-curtain-wall', label: '석조 커튼월 직선 1모듈',
    file: 'assets/models/arch/arch-curtain-wall-sf3d.glb',
    ext: [0.5359, 0.9077, 0.5553], floorOffsetY: 0.4503, centerXZ: [0.0015, -0.0277],
    tint: 0.53, roughness: 0.85, metalness: 0.0, zScale: 0.50, scale: 7.0162
  }),
  roundTower: Object.freeze({
    id: 'arch-round-tower', label: '원형 코너 망루 1모듈',
    file: 'assets/models/arch/arch-round-tower-sf3d.glb',
    ext: [0.3128, 0.8779, 0.3251], floorOffsetY: 0.4814, centerXZ: [-0.001, -0.0198],
    tint: 0.50, roughness: 0.85, metalness: 0.0, zScale: 1.0, scale: 12.0
  }),
  gatehouse: Object.freeze({
    id: 'arch-gatehouse', label: '쌍탑 아치 성문(게이트하우스) 1모듈',
    file: 'assets/models/arch/arch-gatehouse-sf3d.glb',
    ext: [0.9353, 0.7119, 0.454], floorOffsetY: 0.3542, centerXZ: [0.0038, -0.0116],
    tint: 0.60, roughness: 0.85, metalness: 0.0, zScale: 1.0, scale: 8.0
  })
});

/* ── 마을 소품 6종 계측 (prop_metrics.json · tint 는 README 권장 0.47~0.60) ── */
export const PROPS_V94 = Object.freeze({
  anvil: Object.freeze({
    id: 'prop-anvil', label: '무쇠 모루 + 떡갈나무 통나무 받침',
    file: 'assets/models/props/prop-anvil-sf3d.glb',
    ext: [0.7747, 0.942, 0.8955], floorOffsetY: 0.4584, centerXZ: [-0.0388, 0.01],
    tint: 0.47, roughness: 0.42, metalness: 0.45, scale: 0.95
  }),
  weaponRack: Object.freeze({
    id: 'prop-weapon-rack', label: '대장간 나무 무기 거치대',
    file: 'assets/models/props/prop-weapon-rack-sf3d.glb',
    ext: [0.8188, 0.905, 0.7372], floorOffsetY: 0.4058, centerXZ: [0.0064, -0.0019],
    tint: 0.48, roughness: 0.92, metalness: 0.0, scale: 1.9
  }),
  woodenCart: Object.freeze({
    id: 'prop-wooden-cart', label: '낡은 중세 나무 두바퀴 짐수레',
    file: 'assets/models/props/prop-wooden-cart-sf3d.glb',
    ext: [0.9615, 0.6841, 0.7753], floorOffsetY: 0.2926, centerXZ: [-0.0484, 0.0258],
    tint: 0.52, roughness: 0.85, metalness: 0.0, scale: 2.0
  }),
  campfirePot: Object.freeze({
    id: 'prop-campfire-pot', label: '돌 모닥불 + 삼각대 무쇠 가마솥',
    file: 'assets/models/props/prop-campfire-pot-sf3d.glb',
    ext: [0.7344, 0.9294, 0.7248], floorOffsetY: 0.4546, centerXZ: [0.0059, -0.0004],
    tint: 0.54, roughness: 0.80, metalness: 0.30, scale: 1.6
  }),
  lampPost: Object.freeze({
    id: 'prop-lamp-post', label: '주철 등불 가로등',
    file: 'assets/models/props/prop-lamp-post-sf3d.glb',
    ext: [0.2955, 0.9844, 0.1796], floorOffsetY: 0.496, centerXZ: [0.0069, -0.0107],
    tint: 0.49, roughness: 0.70, metalness: 0.35, scale: 3.2,
    // 등불 유리 중심(모델 좌표 · 받침 기준): 가로등 등불 위치 글로우 스프라이트용
    lanternLocal: [0.100, 0.773, 0.027]
  }),
  signpost: Object.freeze({
    id: 'prop-signpost', label: '마을 갈림길 나무 표지판',
    file: 'assets/models/props/prop-signpost-sf3d.glb',
    ext: [0.7252, 0.9903, 0.5318], floorOffsetY: 0.4946, centerXZ: [0.0018, 0.0129],
    tint: 0.60, roughness: 0.85, metalness: 0.0, scale: 2.1
  })
});

/* ── 성곽 배치 상수 — 북쪽 아르덴 성벽(기존 절차 자리 z=-22.8)과 서/동 날개(90° 모서리) ── */
export const CASTLE_CONST_V94 = Object.freeze({
  northZ: -22.8,        // 기존 북쪽 아르덴 성벽과 같은 선
  halfX: 29.4,          // 북서·북동 모서리 망루 중심 x
  tuck: 1.2,            // 커튼월 끝이 망루 중심 안쪽으로 들어가는 거리 (망루 반지름 1.88m 보다 작음)
  wingModules: 3,       // 모서리에서 남쪽으로 내려오는 날개 모듈 수
  midTowerX: 13.2,      // 북벽 중간 망루 2기 x (±)
  wingEndTuck: 1.0,     // 날개 끝 커튼월이 끝 망루 중심 안쪽으로 들어가는 거리
  gate: Object.freeze({ x: -25.4, z: 0.8, ry: -Math.PI / 2 }) // 잿빛 성문 자리 · 정면(-Z)이 동쪽(+X, 마을 안)
});

/* ── 성곽 배치 계산 (순수 함수 — Node QA 가 모서리 겹침·바닥 접지를 수치로 검증) ── */
export function buildCastleLayoutV94() {
  const C = CASTLE_CONST_V94, W = ARCH_V94.curtainWall, T = ARCH_V94.roundTower;
  const wallW = W.ext[0] * W.scale;          // 모듈 폭 (≈3.76m)
  const wallH = W.ext[1] * W.scale;
  const wallD = W.ext[2] * W.scale * W.zScale; // Z 스케일 0.50 반영 두께 (≈1.95m)
  const towerR = T.ext[0] * T.scale * 0.5;    // 망루 반지름 (≈1.88m)
  const towerH = T.ext[1] * T.scale;
  const tuck = C.tuck;

  const northSpan = 2 * (C.halfX - tuck);              // -28.2 ~ +28.2 (모듈 폭 3.76m × 15 = 56.4m)
  const northN = Math.round(northSpan / wallW);        // 15모듈
  const northStep = wallW;                              // 모듈 간격 = 모듈 실폭(빈틈 0)
  const northStart = -(northN * northStep) / 2;         // 좌우 대칭 정렬

  const walls = [];
  // ① 북쪽 성벽 (정면이 +Z 마을 안을 향하도록 ry = π)
  for (let i = 0; i < northN; i += 1) {
    walls.push({ side: 'north', x: northStart + northStep * (i + 0.5), z: C.northZ, ry: Math.PI, scale: W.scale });
  }
  // ② 서·동 날개 (모서리 망루에서 남쪽으로 — 서쪽은 정면 +X, 동쪽은 정면 -X)
  const wingTopZ = C.northZ + tuck;
  const wingLen = C.wingModules * northStep;
  for (let i = 0; i < C.wingModules; i += 1) {
    const z = wingTopZ + northStep * (i + 0.5);
    walls.push({ side: 'west', x: -C.halfX, z, ry: -Math.PI / 2, scale: W.scale });
    walls.push({ side: 'east', x: C.halfX, z, ry: Math.PI / 2, scale: W.scale });
  }
  const wingEndZ = wingTopZ + wingLen;
  const wingTowerZ = wingEndZ + (towerR - C.wingEndTuck); // 날개 끝 망루 중심(끝 1.0m 안쪽으로 겹침)

  const towers = [
    { id: 'tower-nw', role: 'corner', corner: 'NW', x: -C.halfX, z: C.northZ, scale: T.scale },
    { id: 'tower-ne', role: 'corner', corner: 'NE', x: C.halfX, z: C.northZ, scale: T.scale },
    { id: 'tower-mid-w', role: 'mid', x: -C.midTowerX, z: C.northZ, scale: T.scale },
    { id: 'tower-mid-e', role: 'mid', x: C.midTowerX, z: C.northZ, scale: T.scale },
    { id: 'tower-wing-w', role: 'wingEnd', corner: 'SW', x: -C.halfX, z: wingTowerZ, scale: T.scale },
    { id: 'tower-wing-e', role: 'wingEnd', corner: 'SE', x: C.halfX, z: wingTowerZ, scale: T.scale }
  ];

  const gatehouse = {
    x: C.gate.x, z: C.gate.z, ry: C.gate.ry, scale: ARCH_V94.gatehouse.scale,
    w: ARCH_V94.gatehouse.ext[0] * ARCH_V94.gatehouse.scale,
    h: ARCH_V94.gatehouse.ext[1] * ARCH_V94.gatehouse.scale,
    d: ARCH_V94.gatehouse.ext[2] * ARCH_V94.gatehouse.scale
  };

  return Object.freeze({
    walls: Object.freeze(walls.map((w) => Object.freeze(w))),
    towers: Object.freeze(towers.map((t) => Object.freeze(t))),
    gatehouse: Object.freeze(gatehouse),
    metrics: Object.freeze({
      wallW, wallH, wallD, towerR, towerH, northN, northStep, northSpan, wingLen, wingEndZ, wingTowerZ,
      gatehouseW: gatehouse.w, gatehouseH: gatehouse.h, gatehouseD: gatehouse.d
    })
  });
}

/* ── 성곽·모서리 snap overlap 검증 (순수 함수) — 모든 모서리 90° 앵커 망루가 양쪽 벽 끝을 품는지 ── */
export function verifyCastleSnapOverlap(layout) {
  const L = layout || buildCastleLayoutV94();
  const r = L.metrics.towerR;
  const out = [];
  // 모서리 4곳: NW·NE 는 북벽 + 날개, SW·SE 는 날개 끝 망루
  for (const t of L.towers) {
    if (t.role !== 'corner' && t.role !== 'wingEnd') continue;
    let maxEndDist = 0, near = 0;
    for (const w of L.walls) {
      const hw = L.metrics.wallW * 0.5;
      // 벽 모듈의 양 끝점(로컬 X 축 ±hw)을 world 로
      const c = Math.cos(w.ry), s = Math.sin(w.ry);
      for (const sx of [-hw, hw]) {
        const ex = w.x + sx * c, ez = w.z - sx * s;
        const d = Math.hypot(ex - t.x, ez - t.z);
        if (d < r) { near += 1; if (d > maxEndDist) maxEndDist = d; }
      }
    }
    const need = t.role === 'corner' ? 2 : 1; // 모서리 망루는 양쪽 벽 끝(2)을, 날개 끝 망루는 한쪽 벽 끝(1)을 품는다
    out.push({ id: t.id, corner: t.corner || null, role: t.role, towerR: +r.toFixed(3), endsInsideTower: near, maxEndDist: +maxEndDist.toFixed(3), overlap: +(r - maxEndDist).toFixed(3), ok: near >= need && maxEndDist < r });
  }
  return out;
}

/* ── 소품 배치 12점 — 모루·무기 거치대 2곳은 v95 절차 플레이스홀더 자리를 그대로 대체 ── */
export const PROP_PLACEMENTS_V94 = Object.freeze([
  // 대장간 거리 — v95 절차 모루·무기 거치대 자리 대체
  Object.freeze({ key: 'anvil', x: -12.0, z: -4.3, ry: 0.55, replaces: 'anvil' }),
  Object.freeze({ key: 'weaponRack', x: -7.9, z: -9.9, ry: 1.041, replaces: 'weaponRack' }),
  Object.freeze({ key: 'weaponRack', x: -14.4, z: -3.6, ry: 1.041, replaces: 'weaponRack' }),
  // 시장·성문 길목 — 짐수레 2
  Object.freeze({ key: 'woodenCart', x: -20.6, z: 3.0, ry: 0.25 }),
  Object.freeze({ key: 'woodenCart', x: 19.8, z: 5.6, ry: -1.25 }),
  // 모닥불 쉼터 — 모닥불 가마솥
  Object.freeze({ key: 'campfirePot', x: -8.9, z: 6.9, ry: 0.4 }),
  // 대로·성문 길 — 가로등 4
  Object.freeze({ key: 'lampPost', x: -4.9, z: 14.0, ry: -0.5 }),
  Object.freeze({ key: 'lampPost', x: 9.3, z: 15.6, ry: -0.35 }),
  Object.freeze({ key: 'lampPost', x: 15.9, z: 17.6, ry: -0.3 }),
  Object.freeze({ key: 'lampPost', x: -18.8, z: -2.6, ry: 1.1 }),
  // 갈림길·성문 길목 — 표지판 2
  Object.freeze({ key: 'signpost', x: -15.9, z: 0.4, ry: 0.95 }),
  Object.freeze({ key: 'signpost', x: 2.0, z: 10.5, ry: -0.6 })
]);

/* ── ?v=94 모바일 라벨 겹침 0 — "들어가기" 배지를 주 시설 라벨 옆 칩으로 통합 ── */
export const DOOR_HOST_LABEL_V94 = Object.freeze({
  smithy_door: 'forge',      // 🔨 대장간 라벨 ← 대장간 들어가기
  inn_door: 'merc',          // 🛡 용병 길드(선술집) 라벨 ← 여관 들어가기
  supply_door: 'merchant'    // ⚖ 길드 보급소 라벨 ← 보급소 들어가기
});

/* ── 로더가 한 번에 읽을 자산 9종 목록 ── */
export const V94_ASSET_KEYS = Object.freeze(['curtainWall', 'roundTower', 'gatehouse', 'anvil', 'weaponRack', 'woodenCart', 'campfirePot', 'lampPost', 'signpost']);

export default { MODULE_ID, MODULE_VERSION, ARCH_V94, PROPS_V94, CASTLE_CONST_V94, PROP_PLACEMENTS_V94, DOOR_HOST_LABEL_V94, V94_ASSET_KEYS, buildCastleLayoutV94, verifyCastleSnapOverlap };
