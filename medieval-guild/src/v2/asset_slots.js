// src/v2/asset_slots.js — v2 마을 「아르덴 성채 광장」 블록 슬롯 매니페스트 (순수 데이터 · THREE 의존 0)
// ─────────────────────────────────────────────────────────────────────────────
// · 모든 배치물은 '블록 슬롯' 하나로 선언한다:
//     { slotId, category, glbPath, fallbackType, targetHeight, pos:[x,y,z], rotY, tint, roughness, metalness }
//     (+ 선택: zScale — 모델 로컬 Z 두께 보정, label — 한국어 이름, note)
// · 나중에 고퀄 아이템(2K GLB)이 도착하면 이 파일의 glbPath 한 줄만 바꾸면 끝 —
//   레이아웃/배치 코드는 0줄 수정 (village_scene.js 의 mountSlot 이 자동 중앙정렬·접지·높이 스케일·틴트 적용).
// · glbPath 가 null 이거나 로드 실패하면 같은 자리의 fallbackType 절차 지오메트리가 대신 선다.
// · 계측값(ext · floorOffsetY · centerXZ · 권장 tint)은 PR #723 ?v=94 계측 / forge 산출물 기준.
// ─────────────────────────────────────────────────────────────────────────────

export const SLOT_CATEGORIES = Object.freeze({ ARCH: 'arch', BUILDING: 'building', PROP: 'prop', CHARACTER: 'character', WEAPON: 'weapon' });

/* ── 지금 리포에 들어와 있는 완성 GLB (assets/models/...) ── */
export const GLB_PATHS = Object.freeze({
  // 성곽 키트 (PR #723 ?v=94 계측 동일본)
  curtainWall: 'assets/models/arch/arch-curtain-wall-sf3d.glb',   // ext 0.536×0.908×0.555 · tint .53 · zScale .50
  roundTower: 'assets/models/arch/arch-round-tower-sf3d.glb',     // ext 0.313×0.878×0.325 · tint .50
  gatehouse: 'assets/models/arch/arch-gatehouse-sf3d.glb',        // ext 0.935×0.712×0.454 · tint .60
  // 마을 소품 6종 + 모닥불 강아지
  anvil: 'assets/models/props/prop-anvil-sf3d.glb',               // tint .47 rough .42 metal .45
  weaponRack: 'assets/models/props/prop-weapon-rack-sf3d.glb',    // tint .48 rough .92 metal 0
  woodenCart: 'assets/models/props/prop-wooden-cart-sf3d.glb',    // tint .52 rough .85 metal 0
  campfirePot: 'assets/models/props/prop-campfire-pot-sf3d.glb',  // tint .54 rough .80 metal .30
  lampPost: 'assets/models/props/prop-lamp-post-sf3d.glb',        // tint .49 rough .70 metal .35
  signpost: 'assets/models/props/prop-signpost-sf3d.glb',         // tint .60 rough .85 metal 0
  campfireDog: 'assets/models/props/campfire-dog-sf3d.glb',       // ext 0.863×0.867×0.653 · 2K watertight
  // 시그니처 무기 4종 (assets/models/weapons/)
  longsword: 'assets/models/weapons/wpn-longsword-sf3d.glb',
  shield: 'assets/models/weapons/wpn-shield-sf3d.glb',
  staff: 'assets/models/weapons/wpn-staff-sf3d.glb',
  dagger: 'assets/models/weapons/wpn-dagger-sf3d.glb',
});

/* ── 아직 도착 전인 2K 고퀄 슬롯의 '예정 경로' — 파일이 생기면 해당 슬롯 glbPath 에 그대로 꽂으면 된다 ── */
export const PLANNED_GLB = Object.freeze({
  goddessV3: 'assets/models/characters/goddess-choco-v3.glb',
  princessV6: 'assets/models/characters/princess-arden-v6.glb',
  heroWarrior: 'assets/models/characters/hero-warrior-sf3d.glb',
  heroMage: 'assets/models/characters/hero-mage-sf3d.glb',
  heroRogue: 'assets/models/characters/hero-rogue-sf3d.glb',
  heroRanger: 'assets/models/characters/hero-ranger-sf3d.glb',
  innHouse: 'assets/models/arch/arch-half-timber-house-sf3d.glb',
  forgeHouse: 'assets/models/arch/arch-forge-house-sf3d.glb',
  shopHouse: 'assets/models/arch/arch-shop-house-sf3d.glb',
  fountain: 'assets/models/props/prop-fountain-sf3d.glb',
  bench: 'assets/models/props/prop-bench-sf3d.glb',
});

/* ── 슬롯 기본값 + 고정(freeze) 헬퍼 ── */
function slot(def) {
  return Object.freeze({
    glbPath: null, fallbackType: 'none', targetHeight: 1,
    pos: [0, 0, 0], rotY: 0, tint: 1, roughness: null, metalness: null, zScale: 1,
    label: '', ...def,
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   성곽 외곽 — 4모서리 원형 망루 + 커튼월 (겹침 스냅 · 모서리 틀어짐 0)
   · 커튼월: targetHeight 6.1 → 폭 3.60m · zScale 0.50 (두께 보정) · 13+9+6+4 = 32모듈
   · 망루:   targetHeight 10.6 → 반경 1.87m, 모서리 중심(±24, ±16), 커튼월 끝이 망루 안으로 0.6m 겹침
   ═══════════════════════════════════════════════════════════════════════════ */
const HALF_W = 24;
const HALF_D = 16;
const CURTAIN_H = 6.1;
const TOWER_H = 10.6;
const WALL_STEP = 3.6;

const tower = (id, x, z, rotY) => slot({
  slotId: 'roundTower-' + id, category: 'arch', glbPath: GLB_PATHS.roundTower, fallbackType: 'roundTower',
  targetHeight: TOWER_H, pos: [x, 0, z], rotY, tint: 0.50, roughness: 0.85, metalness: 0.0, label: '원형 망루',
});

const roundTowers = [
  tower('nw', -HALF_W, -HALF_D, 0.0),
  tower('ne', HALF_W, -HALF_D, Math.PI / 2),
  tower('se', HALF_W, HALF_D, Math.PI),
  tower('sw', -HALF_W, HALF_D, -Math.PI / 2),
];

const cw = (id, x, z, rotY) => slot({
  slotId: 'curtainWall-' + id, category: 'arch', glbPath: GLB_PATHS.curtainWall, fallbackType: 'stoneWall',
  targetHeight: CURTAIN_H, pos: [x, 0, z], rotY, tint: 0.53, roughness: 0.85, metalness: 0.0,
  zScale: 0.5, label: '석조 커튼월',
});

const curtainWalls = [];
// 북쪽 벽 — 13모듈 (x -21.6 … 21.6)
for (let i = 0; i < 13; i++) curtainWalls.push(cw('n' + String(i + 1).padStart(2, '0'), -21.6 + i * WALL_STEP, -HALF_D, 0));
// 동쪽 벽 — 9모듈 (z -14.4 … 14.4)
for (let i = 0; i < 9; i++) curtainWalls.push(cw('e' + String(i + 1).padStart(2, '0'), HALF_W, -14.4 + i * WALL_STEP, Math.PI / 2));
// 서쪽 벽 — 성문 양옆 3+3모듈 (성문 폭 11.8m 가운데, 성문↔신전 시야 완전 개방)
for (const z of [-14.4, -10.8, -7.2, 7.2, 10.8, 14.4]) curtainWalls.push(cw('w' + (z < 0 ? 'n' : 's') + Math.abs(z), -HALF_W, z, Math.PI / 2));
// 남쪽 벽 — 좌우 모서리 쪽 2+2모듈만 (가운데 x -14.4 … 14.4 는 카메라 마주보는 열린 광장 입구)
for (const x of [-21.6, -18.0, 18.0, 21.6]) curtainWalls.push(cw('s' + (x < 0 ? 'w' : 'e') + Math.abs(x), x, HALF_D, 0));

/* ═══════════════════════════════════════════════════════════════════════════
   마을 건물 · 캐릭터 · 소품 슬롯 (5구역 배치)
   ═══════════════════════════════════════════════════════════════════════════ */
export const VILLAGE_SLOTS = Object.freeze([
  /* ── 외곽 성곽 ── */
  ...roundTowers,
  ...curtainWalls,

  /* ── WEST: 주 성문 「잿빛 성문」 (쌍탑 아치 게이트하우스) ── */
  slot({
    slotId: 'gatehouse', category: 'arch', glbPath: GLB_PATHS.gatehouse, fallbackType: 'gatehouse',
    targetHeight: 9.0, pos: [-24, 0, 0], rotY: Math.PI / 2, tint: 0.60, roughness: 0.85, metalness: 0.0,
    label: '잿빛 성문 (쌍탑 성문)',
  }),

  /* ── CENTER: 여신 초코 신전 광장 ── */
  slot({
    slotId: 'goddess', category: 'character', glbPath: null, fallbackType: 'goddessStatue',
    targetHeight: 3.35, pos: [0, 1.02, 0], rotY: 0, tint: 1, label: '여신 초코 (v3 플레이스홀더)',
    note: '2K goddess v3 도착 시 glbPath: PLANNED_GLB.goddessV3',
  }),
  slot({
    slotId: 'princess', category: 'character', glbPath: null, fallbackType: 'princessFigure',
    targetHeight: 1.74, pos: [-2.4, 0, -6.6], rotY: 0.36, tint: 1, label: '아르덴 공주 (v6 플레이스홀더)',
    note: '2K princess v6 도착 시 glbPath: PLANNED_GLB.princessV6',
  }),
  slot({
    slotId: 'hero', category: 'character', glbPath: null, fallbackType: 'heroFigure',
    targetHeight: 1.84, pos: [0, 0, 5.9], rotY: Math.PI, tint: 1, label: '주인공 (선택 직업)',
    note: '직업별 2K .glb 도착 시 hero 슬롯 교체 + HERO_GLB_BY_CLASS 사용',
  }),
  slot({
    slotId: 'fountain', category: 'prop', glbPath: null, fallbackType: 'fountain',
    targetHeight: 2.45, pos: [3.4, 0, -10.5], rotY: 0.5, tint: 1, label: '북동 분수',
    note: '2K 분수 도착 시 glbPath: PLANNED_GLB.fountain',
  }),
  slot({ slotId: 'bench-fountain', category: 'prop', glbPath: null, fallbackType: 'bench', targetHeight: 0.96, pos: [-2.2, 0, -10.3], rotY: 1.62, label: '분수 벤치' }),

  /* ── EAST: 대장간 「브란의 화덕」 (동쪽 북반 — 남동 만물상에 가리지 않는 시야) ── */
  slot({
    slotId: 'forgeHouse', category: 'building', glbPath: null, fallbackType: 'forgeHouse',
    targetHeight: 6.0, pos: [20.9, 0, -4.2], rotY: -Math.PI / 2, tint: 1, label: '대장간 「브란의 화덕」',
    note: '2K 반목조 건물 도착 시 glbPath: PLANNED_GLB.forgeHouse',
  }),
  slot({ slotId: 'anvil', category: 'prop', glbPath: GLB_PATHS.anvil, fallbackType: 'anvil', targetHeight: 0.92, pos: [15.9, 0, -4.1], rotY: 0.65, tint: 0.47, roughness: 0.42, metalness: 0.45, label: '무쇠 모루' }),
  slot({ slotId: 'weaponRack', category: 'prop', glbPath: GLB_PATHS.weaponRack, fallbackType: 'weaponRack', targetHeight: 1.74, pos: [17.4, 0, -1.35], rotY: -0.55, tint: 0.48, roughness: 0.92, metalness: 0.0, label: '무기 거치대' }),
  // 시그니처 무기 진열 — 대장간 앞 (longsword · staff)
  slot({ slotId: 'weapon-longsword', category: 'weapon', glbPath: GLB_PATHS.longsword, fallbackType: 'weaponStand', targetHeight: 1.3, pos: [18.45, 0, -7.1], rotY: 0.25, tint: 0.78, roughness: 0.34, metalness: 0.62, label: '시그니처 장검' }),
  slot({ slotId: 'weapon-staff', category: 'weapon', glbPath: GLB_PATHS.staff, fallbackType: 'weaponStand', targetHeight: 1.85, pos: [18.45, 0, -1.6], rotY: 0.15, tint: 0.82, roughness: 0.5, metalness: 0.35, label: '시그니처 지팡이' }),

  /* ── SOUTHWEST: 여관 「잿빛 멧돼지」 ── */
  slot({
    slotId: 'innHouse', category: 'building', glbPath: null, fallbackType: 'innHouse',
    targetHeight: 6.2, pos: [-12.8, 0, 12.0], rotY: 0.62, tint: 1, label: '여관 「잿빛 멧돼지」',
    note: '2K 반목조 건물 도착 시 glbPath: PLANNED_GLB.innHouse',
  }),
  slot({ slotId: 'campfirePot', category: 'prop', glbPath: GLB_PATHS.campfirePot, fallbackType: 'campfirePot', targetHeight: 1.5, pos: [-7.2, 0, 12.9], rotY: 0.25, tint: 0.54, roughness: 0.80, metalness: 0.30, label: '모닥불 가마솥' }),
  slot({ slotId: 'dog', category: 'prop', glbPath: GLB_PATHS.campfireDog, fallbackType: 'dogFigure', targetHeight: 0.94, pos: [-5.9, 0, 12.6], rotY: -1.34, tint: 0.60, roughness: 0.86, metalness: 0.0, label: '모닥불 강아지 「잿빛」' }),
  slot({ slotId: 'bench-inn', category: 'prop', glbPath: null, fallbackType: 'bench', targetHeight: 0.96, pos: [-9.8, 0, 13.9], rotY: 1.94, label: '여관 벤치' }),

  /* ── SOUTHEAST: 잡화점 「만물상」 ── */
  slot({
    slotId: 'shopHouse', category: 'building', glbPath: null, fallbackType: 'shopHouse',
    targetHeight: 5.15, pos: [12.2, 0, 11.8], rotY: -0.32, tint: 1, label: '잡화점 「만물상」',
    note: '2K 반목조 건물 도착 시 glbPath: PLANNED_GLB.shopHouse',
  }),
  slot({ slotId: 'woodenCart', category: 'prop', glbPath: GLB_PATHS.woodenCart, fallbackType: 'woodenCart', targetHeight: 1.38, pos: [16.2, 0, 8.6], rotY: 0.65, tint: 0.52, roughness: 0.85, metalness: 0.0, label: '나무 짐수레' }),
  slot({ slotId: 'signpost', category: 'prop', glbPath: GLB_PATHS.signpost, fallbackType: 'signpost', targetHeight: 2.12, pos: [7.9, 0, 8.1], rotY: -0.35, tint: 0.60, roughness: 0.85, metalness: 0.0, label: '갈림길 표지판' }),
  slot({ slotId: 'weapon-shield', category: 'weapon', glbPath: GLB_PATHS.shield, fallbackType: 'weaponStand', targetHeight: 0.88, pos: [9.36, 0, 14.77], rotY: 0.6, tint: 0.80, roughness: 0.48, metalness: 0.42, label: '시그니처 방패' }),
  slot({ slotId: 'weapon-dagger', category: 'weapon', glbPath: GLB_PATHS.dagger, fallbackType: 'weaponStand', targetHeight: 0.46, pos: [11.2, 1.08, 14.84], rotY: 0.6, tint: 0.82, roughness: 0.4, metalness: 0.5, label: '시그니처 단검' }),

  /* ── 가로등 6기 (광원은 발광 글로우 · 힘은 절제) ── */
  slot({ slotId: 'lamp-gate-n', category: 'prop', glbPath: GLB_PATHS.lampPost, fallbackType: 'lampPost', targetHeight: 3.15, pos: [-18.4, 0, -4.9], rotY: 0.35, tint: 0.49, roughness: 0.70, metalness: 0.35, label: '가로등' }),
  slot({ slotId: 'lamp-gate-s', category: 'prop', glbPath: GLB_PATHS.lampPost, fallbackType: 'lampPost', targetHeight: 3.15, pos: [-18.4, 0, 4.9], rotY: -0.35, tint: 0.49, roughness: 0.70, metalness: 0.35, label: '가로등' }),
  slot({ slotId: 'lamp-forge', category: 'prop', glbPath: GLB_PATHS.lampPost, fallbackType: 'lampPost', targetHeight: 3.15, pos: [14.4, 0, -6.6], rotY: 0.6, tint: 0.49, roughness: 0.70, metalness: 0.35, label: '가로등' }),
  slot({ slotId: 'lamp-inn', category: 'prop', glbPath: GLB_PATHS.lampPost, fallbackType: 'lampPost', targetHeight: 3.15, pos: [-5.9, 0, 6.65], rotY: 0.3, tint: 0.49, roughness: 0.70, metalness: 0.35, label: '가로등' }),
  slot({ slotId: 'lamp-shop', category: 'prop', glbPath: GLB_PATHS.lampPost, fallbackType: 'lampPost', targetHeight: 3.15, pos: [5.9, 0, 6.65], rotY: -0.3, tint: 0.49, roughness: 0.70, metalness: 0.35, label: '가로등' }),
  slot({ slotId: 'lamp-north', category: 'prop', glbPath: GLB_PATHS.lampPost, fallbackType: 'lampPost', targetHeight: 3.15, pos: [3.9, 0, -7.4], rotY: -0.4, tint: 0.49, roughness: 0.70, metalness: 0.35, label: '가로등' }),
]);

export const SLOT_BY_ID = Object.freeze(Object.fromEntries(VILLAGE_SLOTS.map((s) => [s.slotId, s])));

export function getSlot(slotId) {
  return SLOT_BY_ID[slotId] || null;
}

/** 필수 슬롯 이름 목록 (요구 스펙 체크리스트) */
export const REQUIRED_SLOT_KINDS = Object.freeze([
  'goddess', 'princess', 'hero', 'dog', 'gatehouse', 'curtainWall', 'roundTower',
  'innHouse', 'forgeHouse', 'shopHouse', 'anvil', 'weaponRack', 'woodenCart',
  'campfirePot', 'lampPost', 'signpost', 'fountain', 'bench',
]);

/** 슬롯 종류별 대표 slotId 접두 매핑 (QA용) */
export const SLOT_KIND_PREFIX = Object.freeze({
  curtainWall: 'curtainWall-', roundTower: 'roundTower-', lampPost: 'lamp-', bench: 'bench-',
});

/** VFX 앵커 — 절차 VFX(vfx_core)가 붙는 좌표 (마을 배치와 같은 기준표에서 나온다) */
export const VFX_ANCHORS = Object.freeze({
  shrineRune: Object.freeze({ pos: [0, 0.03, 0], radius: 4.9, palette: 'moon' }),
  shrineTorches: Object.freeze([
    Object.freeze({ pos: [-5.6, 0, -5.6], seed: 1.2 }),
    Object.freeze({ pos: [5.6, 0, -5.6], seed: 3.4 }),
    Object.freeze({ pos: [-5.6, 0, 5.6], seed: 5.1 }),
    Object.freeze({ pos: [5.6, 0, 5.6], seed: 7.3 }),
  ]),
  forgeFire: Object.freeze({ pos: [17.2, 0, -5.2], scale: 1.32, seed: 2.6 }),
  innCampfire: Object.freeze({ pos: [-7.2, 0.26, 12.9], scale: 0.82, seed: 4.4 }),
  forgeChimneySmoke: Object.freeze({ pos: [20.9, 6.5, -6.3], seed: 6.2 }),
});

/** 카메라 프리셋을 구역별로 — config.js CAMERA_PRESETS 와 짝 */
export const SLOT_STATS_EXPECTED = Object.freeze({
  total: VILLAGE_SLOTS.length,
  glbBacked: VILLAGE_SLOTS.filter((s) => !!s.glbPath).length,
  fallbackOnly: VILLAGE_SLOTS.filter((s) => !s.glbPath).length,
});
