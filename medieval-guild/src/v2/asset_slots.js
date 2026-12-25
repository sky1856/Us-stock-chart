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
  // gatehouse(arch-gatehouse-sf3d.glb) 폐지 — 2026-12-25 v2: 뭉개진 SF3D 메시(문·아치 없음) → crispGatehouse 절차 성문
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
   · 커튼월(2026-12-25 패치): 둥근 GLB(arch-curtain-wall-sf3d.glb) 폐지 → glbPath: null,
     fallbackType 'crispCurtainWall' 직선 석조(애슐러) 절차 성벽.
     - 모듈 폭 3.60m · 벽체 두께 2.90m · 통로 바닥 y 5.40m · 통로 유효 폭 2.0m
     - 바깥 메를론 높이 1.68m(흉벽 sill 0.70 + 크레넬 개구 0.98) · 피치 0.90m(모듈당 4개)
     - 안쪽 낮은 난간 0.55m · 버트레스(모듈 중앙) · UV 는 모듈 경계에서 연속
   · 계단 2기(북쪽 신전 옆 + 서/남 모서리) — RAMPART.stairs 기준표를 village_scene 이 그대로 사용
   · 망루:   targetHeight 10.6 → 반경 1.87m, 모서리 중심(±24, ±16), 커튼월 끝이 망루 안으로 0.6m 겹침
   ═══════════════════════════════════════════════════════════════════════════ */
const HALF_W = 24;
const HALF_D = 16;
const RAMPART_MERLON_TOP = 7.08; // 통로 5.40 + 메를론 1.68
const CURTAIN_H = RAMPART_MERLON_TOP;
const TOWER_H = 10.6;
const WALL_STEP = 3.6; // = RAMPART.moduleW (아래 RAMPART 정의와 동일 값)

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

/* ── 성벽·병사·계단 비율 기준표 (m 단위 · village_scene 과 공유하는 단일 기준표) ── */
export const RAMPART = Object.freeze({
  moduleW: WALL_STEP,            // 모듈 폭 3.60m = 텍스처 타일 1장(3.6m) → UV 위상 연속
  wallDepth: 2.90,               // 성벽 전체 두께
  walkwayY: 5.40,                // 통로 바닥 높이 (지면 0 기준 · 5.2~6.0m)
  walkwayDepth: 2.0,             // 통로 유효 폭 (안쪽 난간 ~ 바깥 sill)
  sillTop: 6.10,                 // 바깥 sill 상단 (통로 +0.70)
  merlonTop: RAMPART_MERLON_TOP, // 메를론 상단 (통로 +1.68 · 크레넬 개구 0.98)
  railTop: 5.95,                 // 안쪽 낮은 난간 상단 (통로 +0.55)
  merlonPitch: 0.90,             // 메를론 피치 (모듈당 4개 · 모듈 경계 = 크레넬 중앙)
  merlonW: 0.56,
  tileM: 3.6,                    // 애슐러 텍스처 1타일 = 3.6m 정사각
  guardHeight: 1.80,             // 병사 키 (주인공 1.84m 급)
  stairs: Object.freeze([
    Object.freeze({ id: 'north', axis: 'x', dir: 1, start: -13.62, end: -6.90, faceMin: -14.55, faceOut: -12.95, landingMin: -14.90, landingEnd: -5.50, width: 1.60, steps: 24, rise: 0.225, tread: 0.28, top: 5.40 }),
    Object.freeze({ id: 'west', axis: 'z', dir: 1, start: 6.78, end: 13.50, faceMin: -22.55, faceOut: -20.95, landingMin: -22.90, landingEnd: 14.90, width: 1.60, steps: 24, rise: 0.225, tread: 0.28, top: 5.40 }),
  ]),
});

/* ═══════════════════════════════════════════════════════════════════════════
   「잿빛 성문」 직선 석조 쌍탑 성문 비율 기준표 (2026-12-25 · village_scene 과 공유하는 단일 기준표)
   · 로컬 프레임: +Z = 마을 안쪽 · -Z = 성 바깥 · +X = 북쪽(월드 -Z) · 슬롯 pos [-24,0,0] · rotY π/2
   · 폭 10.80m = 서쪽 성벽 끝 모듈(w±7.2) 사이 간격과 정확히 일치 (양쪽 날개가 커튼월 끝에 2cm 겹침 → 틈 0)
   · 커튼월과 같은 M.ashlar(0.53) · 같은 3.6m 애슐러 타일 · 같은 메를론 높이(모서리 망루 10.60m)
   ═══════════════════════════════════════════════════════════════════════════ */
export const GATEHOUSE = Object.freeze({
  slotPos: Object.freeze([-24, 0, 0]),
  rotY: Math.PI / 2,
  width: WALL_STEP * 3,          // 10.80m (성벽 끝 간격)
  halfW: WALL_STEP * 1.5,        // 5.40m
  wingX0: 4.45,                  // 날개 벽 안쪽 x
  wingOverlap: 0.02,             // 날개 끝 x = 5.42 → 커튼월 끝(5.40)에 2cm 겹침
  depth: 4.0,                    // 중앙 성문 블록 두께 (z ±2.0 · 커튼월 두께 2.90 보다 0.55 씩 두껍다)
  blockHalfX: 2.05,              // 아치 개구 + 문설주 두께 (x ±2.05)
  towerOffsetX: 3.55,            // 쌍탑 중심 x (±)
  towerRadius: 1.72,             // 몸통 하단 반경 (기단에서 x 1.83 → 문설주 블록과 0.22 겹침)
  towerRadiusTop: 1.62,          // 몸통 상단 반경 (미세 물매)
  towerPlinthRadius: 1.94,       // 기단 배터 하단 반경 (안쪽 x 1.61 > 아치 반폭 1.55 → 통로 침범 0)
  towerWallTop: 9.30,            // 몸통 상단(코르벨 링 시작)
  towerMerlonTop: 10.60,         // 탑 메를론 상단 = 모서리 원형 망루(TOWER_H)와 동일
  blockTop: 7.00,                // 중앙 성문 블록 상단
  corniceTop: 7.22,              // 처마 판 상단
  parapetTop: 8.26,              // 중앙 배틀먼트(메를론) 상단
  archHalf: 1.55,                // 아치 통로 반폭 = 개구 폭 3.10m
  archSpring: 3.30,              // 아치 스프링(문설주 상단)
  archApex: 4.85,                // 아치 정점 = spring + archHalf
  archRing: 0.42,                // 아치 보올라드(voussoir) 두께
  passageDepth: 4.0,             // 앞·뒤 완전 관통 (z -2.0 … +2.0)
  portcullisZ: -1.55,            // 올린 철제 격자 위치 (바깥쪽 문가)
  portcullisBottom: 3.30,        // 격자 하단 = 머리 위 (통과 여유 3.30m)
  portcullisBars: 15,            // 수직 창살 수
  doorLeafW: 1.42, doorLeafH: 3.20, doorLeafT: 0.11,
  doorHingeX: 1.47, doorHingeZ: -0.45, doorOpenAngle: 1.22, // 양문 활짝 (≈70° · 자유단 x ±0.98 · 통과 폭 1.97m — 정면 경사 시야에서도 양짝 다 보임)
  torchX: 1.80, torchY: 3.32, torchZ: 2.56,                 // 마을 쪽 벽면 횃불 2기 (화염 위치)
  lanternY: 2.86, lanternZ: -2.42,                          // 바깥쪽 등롱 2기
  tileM: 3.6,                    // = RAMPART.tileM (애슐러 1타일 = 3.6m)
});

const cw = (id, x, z, rotY, extra = {}) => slot({
  slotId: 'curtainWall-' + id, category: 'arch', glbPath: null, fallbackType: 'crispCurtainWall',
  targetHeight: CURTAIN_H, pos: [x, 0, z], rotY, tint: 0.53, roughness: 0.85, metalness: 0.0,
  zScale: 0.5, label: '직선 석조 커튼월(애슐러)', ...extra,
});

const curtainWalls = [];
// 북쪽 벽 — 13모듈 (x -21.6 … 21.6) · n03·n04 는 북쪽 계단 자리(안쪽 버트레스 생략), n04 는 난간 개방
const NORTH_WALL_EXTRA = { n03: { innerButtress: false }, n04: { innerButtress: false, railGap: [0.30, 1.70] } };
for (let i = 0; i < 13; i++) {
  const id = String(i + 1).padStart(2, '0');
  curtainWalls.push(cw('n' + id, -21.6 + i * WALL_STEP, -HALF_D, 0, NORTH_WALL_EXTRA['n' + id] || {}));
}
// 동쪽 벽 — 9모듈 (z -14.4 … 14.4)
for (let i = 0; i < 9; i++) curtainWalls.push(cw('e' + String(i + 1).padStart(2, '0'), HALF_W, -14.4 + i * WALL_STEP, Math.PI / 2));
// 서쪽 벽 — 성문 양옆 3+3모듈 (성문 폭 11.8m 가운데, 성문↔신전 시야 완전 개방)
// ws7.2·ws10.8·ws14.4 는 서쪽 계단 자리(안쪽 버트레스 생략), ws14.4 는 난간 개방
const WEST_WALL_EXTRA = {
  'ws7.2': { innerButtress: false }, 'ws10.8': { innerButtress: false },
  'ws14.4': { innerButtress: false, railGap: [-0.50, 0.90] },
};
for (const z of [-14.4, -10.8, -7.2, 7.2, 10.8, 14.4]) {
  const id = 'w' + (z < 0 ? 'n' : 's') + Math.abs(z);
  curtainWalls.push(cw(id, -HALF_W, z, Math.PI / 2, WEST_WALL_EXTRA[id] || {}));
}
// 남쪽 벽 — 좌우 모서리 쪽 2+2모듈만 (가운데 x -14.4 … 14.4 는 카메라 마주보는 열린 광장 입구)
for (const x of [-21.6, -18.0, 18.0, 21.6]) curtainWalls.push(cw('s' + (x < 0 ? 'w' : 'e') + Math.abs(x), x, HALF_D, 0));

/* ── 성벽 위 병사(램파트 가드) 배치 — 성벽 로컬 프레임 기준 (hostCenter·rotY · localX 는 통행 방향) ── */
export const RAMPART_GUARDS = Object.freeze([
  { id: 'g-n1', kind: 'spear', host: [-14.4, -HALF_D, 0], localZ: 0.15, amp: 3.4, speed: 0.30, phase: 0.2 },
  { id: 'g-n2', kind: 'bow', host: [-5.4, -HALF_D, 0], localZ: 0.15, amp: 3.4, speed: 0.26, phase: 2.1 },
  { id: 'g-n3', kind: 'spear', host: [1.8, -HALF_D, 0], localZ: 0.15, amp: 3.4, speed: 0.33, phase: 4.0 },
  { id: 'g-n4', kind: 'bow', host: [9.0, -HALF_D, 0], localZ: 0.15, amp: 3.4, speed: 0.28, phase: 1.3 },
  { id: 'g-n5', kind: 'spear', host: [16.2, -HALF_D, 0], localZ: 0.15, amp: 3.4, speed: 0.31, phase: 5.2 },
  { id: 'g-w1', kind: 'bow', host: [-HALF_W, -10.5, Math.PI / 2], localZ: 0.15, amp: 3.2, speed: 0.27, phase: 3.1 },
  { id: 'g-w2', kind: 'spear', host: [-HALF_W, 10.2, Math.PI / 2], localZ: 0.15, amp: 3.1, speed: 0.29, phase: 0.7 },
  { id: 'g-e1', kind: 'spear', host: [HALF_W, -7.2, Math.PI / 2], localZ: -0.15, amp: 5.0, speed: 0.32, phase: 2.8 },
  { id: 'g-e2', kind: 'bow', host: [HALF_W, 7.2, Math.PI / 2], localZ: -0.15, amp: 5.0, speed: 0.25, phase: 4.6 },
]);

/* ═══════════════════════════════════════════════════════════════════════════
   마을 건물 · 캐릭터 · 소품 슬롯 (5구역 배치)
   ═══════════════════════════════════════════════════════════════════════════ */
export const VILLAGE_SLOTS = Object.freeze([
  /* ── 외곽 성곽 ── */
  ...roundTowers,
  ...curtainWalls,

  /* ── WEST: 주 성문 「잿빛 성문」 — 직선 석조 쌍탑 성문 (아치 통로 관통 · 올린 포트컬리스 · 활짝 연 양문 · 벽 횃불) ── */
  slot({
    slotId: 'gatehouse', category: 'arch', glbPath: null, fallbackType: 'crispGatehouse',
    targetHeight: GATEHOUSE.towerMerlonTop, pos: [-24, 0, 0], rotY: Math.PI / 2, tint: 0.60, roughness: 0.85, metalness: 0.0,
    label: '잿빛 성문 (직선 석조 쌍탑 성문)',
    note: '2026-12-25 v2 — 뭉개진 arch-gatehouse-sf3d.glb 폐지 → crispGatehouse 절차 성문 (애슐러 심리스 · 아치 관통 · 양문 · 포트컬리스 · 벽 횃불)',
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
  // 성문 벽면 횃불 2기 (마을 쪽 앞면 · 로컬 ±x → 월드 ∓z · 로컬 z → 월드 x = -24 + z)
  gateTorches: Object.freeze([
    Object.freeze({ pos: Object.freeze([-24 + GATEHOUSE.torchZ, GATEHOUSE.torchY, -GATEHOUSE.torchX]), seed: 2.4 }),
    Object.freeze({ pos: Object.freeze([-24 + GATEHOUSE.torchZ, GATEHOUSE.torchY, GATEHOUSE.torchX]), seed: 5.7 }),
  ]),
  // 성문 바깥 등롱 2기 (뒷면 · 화염 없이 발광 코어만)
  gateLanterns: Object.freeze([
    Object.freeze({ pos: Object.freeze([-24 + GATEHOUSE.lanternZ, GATEHOUSE.lanternY, -GATEHOUSE.torchX]), seed: 3.1 }),
    Object.freeze({ pos: Object.freeze([-24 + GATEHOUSE.lanternZ, GATEHOUSE.lanternY, GATEHOUSE.torchX]), seed: 6.8 }),
  ]),
});

/** 카메라 프리셋을 구역별로 — config.js CAMERA_PRESETS 와 짝 */
export const SLOT_STATS_EXPECTED = Object.freeze({
  total: VILLAGE_SLOTS.length,
  glbBacked: VILLAGE_SLOTS.filter((s) => !!s.glbPath).length,
  fallbackOnly: VILLAGE_SLOTS.filter((s) => !s.glbPath).length,
});
