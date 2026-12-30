/* ═════════════════════════════════════════════════════════════════════════════
   《다크 솔트 : 꺼져가는 등불의 순례》 2막 — 아덴성 실내 6템플릿 · 44종 실배치 2차(다크엔진 직각·대칭 가구) · 터치업 엔진 v1.1 연동
   src/act2/arden_interiors_v1.js  (2026-12-30 1차 · 2026-12-31 2차 다듬기 · 2026-12-31 2.1.0 터치업 연동 · 격리 모듈 · 기존 act1/act2_arden/알현실/대성당 0줄 수정)

   2.1.0 + DarkEngine 터치업 엔진 v1.1 (act2_interiors.html 방 전환 시 · src/shared/darkengine_touchup_v1.js v1.1.0 · 2026-12-31)
     · 방별 프리셋 매핑(act2_interiors.html ROOM_TOUCHUP): peasant→peasant_hearth · commoner/shop/inn/guildhall→cozy_tavern · noble→noble_hall
       (PMREM 공유 환경맵 256×128 → 336×256 · 생성기 즉시 dispose · 방 전환 시 restore → 이전 RT dispose · FogExp2 · AgX · Warm Key vs Cool Fill)
     · 재질 userData.pbrKind 명시로 이름 기반 오분류 차단: int_trim_stone('trim'→gold 오분류) → stone_ashlar · int_furniture_oak/de_oak_oil('oak'→oak_raw) → oak_oiled
       · 대리석(marble) · 회반죽(plaster) · 벨벳(velvet) · 린넨·러그·태피스트리(linen_wool) · 가죽(leather) · 놋쇠(brass) · 철(iron) · 금(gold) · 주석(iron)
     · .glb 유기 소품 25종(SF3D)은 userData.touchupSkip = true 로 보호 — 손튜닝 색감 불변(알현실·대성당·외성과 동일 규칙)
     · 다크엔진 절차 가구 19종·탁자 소품 밀착·44/44 ID 매핑·'다크엔진' 배지·배치 좌표·충돌체는 2차 그대로 보존

   · 44종 실내 .glb 전수 배치(누락 0):
       interior_pack 14종 (ci-01~06 · nb-01~04 · ps-01~04)
       batch32 10종 (고급 평민·상인) · batch33 10종 (귀족·왕실) · batch34 10종 (평민·농가)
   · 6종 중세 사료 기준 방 템플릿 (notes/medieval-master-encyclopedia.md · 계급별 실내 3단계 기준):
       ① peasant   농가        다진 흙+짚 바닥 · 그을음 흙벽+노출 통나무 · 중앙 화덕 · 돔 오븐 · 짚침대
       ② commoner  고급 민가   오크 널빤지 바닥 · 하단 오크 웨인스코팅+회반죽 · 캐노피 침대 · 장롱
       ③ shop      상점        유약 점토 타일 바닥 · 회계 책상(comptoir) · 황동 저울 · 태피스트리
       ④ inn       여관        오크 널빤지 · 큰 석제 화덕 · 참나무 와인통 · 주점 카운터
       ⑤ guildhall 길드홀      대형 참나무 테이블 · 고창(맑은 유리) · 벽 방패 · 태피스트리 · 무기 거치대
       ⑥ noble     귀족 저택   폴리시드 대리석 바닥 · 백회암 필라스터 · 4기둥 침대 · 연회 테이블 · 금장 샹들리에
   · 5대 실내 표준 (알현실 v3 / 대성당 v3 계승):
       ① 천·러그 매트 직조 PBR(절차 캔버스 map) ② 실척 비율(문 2.1m · 테이블 0.78m · 의자 0.48m)
       ③ 창밖 자연광(하늘·능선 백드롭 + 방향광) ④ 하단 웨인스코킹/몰딩/화덕 빛 번짐 + 스콘스/촛대 광원 풀
       ⑤ 바닥 재질 대비(roughnessMap 대신 재질 roughness·clearcoat: 흙 0.96 · 널빤지 0.62 · 타일 0.55 · 대리석 0.18+clearcoat)
   · 성능: 방당 드로우콜 ≤120 · 삼각형 ≤300K · VRAM ≤60MB. 방 전환 시 dispose() 로 geometry/material/texture Set 1회 해제.
   · 반환 API: group · ready(Promise) · update(dt) · blocked(x,z) · getStats() · getGroundContact() · getColliderReport() · dispose()

   ── 주의 5건 처리(정직 메모) ──
     ① ci-05-iron-chandelier  : GLB 고리가 천장 직하에 닿도록 bottomY 산정 + 천장까지 쇠사슬(절차 box/cyl) 연결. 천장 부착(바닥 밀착 대신 mount surfaceY).
     ② b32-ci-herb-drying-bundle : 끈 매듭이 위로 향하므로 천장 들보 밑에 매달아 배치(mount surfaceY = bottomY).
     ③ b33-nb-royal-carpet-runner : 모델이 한 끝단 말림(curl)이 있는 언롤 카펫(bbox y 0.44). 대리석 바닥 위 입구 러너로 눕혀 배치, 말림 끝은 입구 벽 쪽으로 향하게 회전.
     ④ b34-ps-farming-flail-rake : 도리깨·갈퀴가 서로 기댄 삼각 거치 형상 — 농가 벽 모서리에 세워 배치(파묻힘 0).
     ⑤ b34-ps-wooden-trencher-set : 나무 접시와 컵이 붙은 세트 — 흙 접시 모서리가 살짝 들린 형상이지만 탁자 위(0.74m)에 정상 배치.
   ═════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MODULE_ID = 'arden_interiors_v1';
export const MODULE_VERSION = '2.1.0';
export const COVERAGE_TOTAL = 44;

/* ═════════════════════════════════════════════════════════════════════════════
   1. 44종 실내 .glb 카탈로그 (파일·한글 라벨·배치 그룹)
   ═════════════════════════════════════════════════════════════════════════════ */
const P_IP = './assets/models/interior_pack/';
const P_32 = './assets/models/batch32/';
const P_33 = './assets/models/batch33/';
const P_34 = './assets/models/batch34/';

/* 2차 다듬기(2026-12-31 · 박지훈 님 "네모난것들은 다크엔진") — 직각·사각형이 중요한 가구/평면 19종은
   다크엔진 절차 Three.js PBR(src:'de')로 교체, 유기·소형 디테일 소품 25종만 SF3D .glb 유지(src:'glb').
   44종 에셋 ID 매핑 계약은 그대로이며, 다크엔진 교체 항목도 같은 에셋 ID 로 layout·커버리지에 정직하게 기록된다. */
export const INTERIOR_ASSETS = Object.freeze({
  'ps-01-open-hearth-cauldron': { file: P_IP + 'ps-01-open-hearth-cauldron.glb', label: '중앙 화덕·가마솥', group: 'interior_pack', src: 'glb' },
  'ps-02-grain-ark-chest': { file: P_IP + 'ps-02-grain-ark-chest.glb', label: '곡물 통 궤짝', group: 'interior_pack', src: 'de', de: 'grainArk' },
  'ps-03-staked-table-stool': { file: P_IP + 'ps-03-staked-table-stool.glb', label: '꽂이 다리 탁자·스툴', group: 'interior_pack', src: 'de', de: 'stakedTable' },
  'ps-04-clay-bake-oven': { file: P_IP + 'ps-04-clay-bake-oven.glb', label: '흙 돔 빵 오븐', group: 'interior_pack', src: 'glb' },
  'ci-01-canopy-bed': { file: P_IP + 'ci-01-canopy-bed.glb', label: '4기둥 캐노피 침대', group: 'interior_pack', src: 'de', de: 'canopyBed', variant: 'commoner' },
  'ci-02-comptoir-desk': { file: P_IP + 'ci-02-comptoir-desk.glb', label: '상인 회계 책상', group: 'interior_pack', src: 'de', de: 'comptoir' },
  'ci-03-oak-chest': { file: P_IP + 'ci-03-oak-chest.glb', label: '철제 띠 오크 궤짝', group: 'interior_pack', src: 'de', de: 'oakChest' },
  'ci-04-oak-settle-bench': { file: P_IP + 'ci-04-oak-settle-bench.glb', label: '등받이 오크 벤치', group: 'interior_pack', src: 'de', de: 'settleBench' },
  'ci-05-iron-chandelier': { file: P_IP + 'ci-05-iron-chandelier.glb', label: '주철 원형 촛대 샹들리에', group: 'interior_pack', src: 'glb', caution: '천장 부착 · 쇠사슬 연결' },
  'ci-06-oak-wardrobe': { file: P_IP + 'ci-06-oak-wardrobe.glb', label: '조각 다크 오크 장롱', group: 'interior_pack', src: 'de', de: 'wardrobe' },
  'nb-01-stepped-buffet': { file: P_IP + 'nb-01-stepped-buffet.glb', label: '계단식 식기 뷔페', group: 'interior_pack', src: 'de', de: 'steppedBuffet' },
  'nb-02-noble-canopy-bed': { file: P_IP + 'nb-02-noble-canopy-bed.glb', label: '로열 블루 4기둥 침대', group: 'interior_pack', src: 'de', de: 'canopyBed', variant: 'noble' },
  'nb-03-dormant-banquet-table': { file: P_IP + 'nb-03-dormant-banquet-table.glb', label: '도먼트 연회 테이블', group: 'interior_pack', src: 'de', de: 'banquetTable' },
  'nb-04-heraldic-fireplace': { file: P_IP + 'nb-04-heraldic-fireplace.glb', label: '문장 벽난로', group: 'interior_pack', src: 'de', de: 'fireplace' },

  'b32-ci-brass-balance-scale': { file: P_32 + 'b32-ci-brass-balance-scale.glb', label: '황동 천칭 저울', group: 'batch32', src: 'glb' },
  'b32-ci-bread-basket-linen': { file: P_32 + 'b32-ci-bread-basket-linen.glb', label: '리넨 빵 바구니', group: 'batch32', src: 'glb' },
  'b32-ci-carved-wall-mirror': { file: P_32 + 'b32-ci-carved-wall-mirror.glb', label: '조각 볼록 거울', group: 'batch32', src: 'glb' },
  'b32-ci-copper-kettle-jug-set': { file: P_32 + 'b32-ci-copper-kettle-jug-set.glb', label: '구리 주전자·물병', group: 'batch32', src: 'glb' },
  'b32-ci-embroidered-tapestry-banner': { file: P_32 + 'b32-ci-embroidered-tapestry-banner.glb', label: '버건디 벽걸이 태피스트리', group: 'batch32', src: 'de', de: 'tapestry', variant: 'burgundy' },
  'b32-ci-herb-drying-bundle': { file: P_32 + 'b32-ci-herb-drying-bundle.glb', label: '말린 허브 다발', group: 'batch32', src: 'glb', caution: '천장 들보 매달기' },
  'b32-ci-leather-coin-strongbox': { file: P_32 + 'b32-ci-leather-coin-strongbox.glb', label: '가죽·철제 금고함', group: 'batch32', src: 'de', de: 'strongbox' },
  'b32-ci-oak-wine-cask-stand': { file: P_32 + 'b32-ci-oak-wine-cask-stand.glb', label: '받침 와인통', group: 'batch32', src: 'glb' },
  'b32-ci-tall-floor-candelabra': { file: P_32 + 'b32-ci-tall-floor-candelabra.glb', label: '5구 입식 촛대', group: 'batch32', src: 'glb' },
  'b32-ci-woven-wool-rug': { file: P_32 + 'b32-ci-woven-wool-rug.glb', label: '중세 양모 러그', group: 'batch32', src: 'de', de: 'woolRug' },

  'b33-nb-gilded-armchair': { file: P_33 + 'b33-nb-gilded-armchair.glb', label: '금장 고딕 안락의자', group: 'batch33', src: 'glb' },
  'b33-nb-gold-chandelier-royal': { file: P_33 + 'b33-nb-gold-chandelier-royal.glb', label: '왕실 금장 샹들리에', group: 'batch33', src: 'glb' },
  'b33-nb-heraldic-tapestry-blue': { file: P_33 + 'b33-nb-heraldic-tapestry-blue.glb', label: '로열 블루 문장 태피스트리', group: 'batch33', src: 'de', de: 'tapestry', variant: 'blue' },
  'b33-nb-marble-bust-pedestal': { file: P_33 + 'b33-nb-marble-bust-pedestal.glb', label: '대리석 흉상·받침대', group: 'batch33', src: 'glb' },
  'b33-nb-marble-flower-urn': { file: P_33 + 'b33-nb-marble-flower-urn.glb', label: '대리석 화병', group: 'batch33', src: 'glb' },
  'b33-nb-ornate-floor-brazier': { file: P_33 + 'b33-nb-ornate-floor-brazier.glb', label: '장식 화로', group: 'batch33', src: 'glb' },
  'b33-nb-royal-carpet-runner': { file: P_33 + 'b33-nb-royal-carpet-runner.glb', label: '왕실 카펫 러너', group: 'batch33', src: 'de', de: 'royalRunner' },
  'b33-nb-royal-wall-shield': { file: P_33 + 'b33-nb-royal-wall-shield.glb', label: '왕실 문장 방패', group: 'batch33', src: 'glb' },
  'b33-nb-silver-goblet-tray': { file: P_33 + 'b33-nb-silver-goblet-tray.glb', label: '은잔 쟁반', group: 'batch33', src: 'glb' },
  'b33-nb-velvet-stanchion-post': { file: P_33 + 'b33-nb-velvet-stanchion-post.glb', label: '벨벳 로프 스탠천', group: 'batch33', src: 'glb' },

  'b34-ps-clay-water-jugs': { file: P_34 + 'b34-ps-clay-water-jugs.glb', label: '토기 물단지 쟁반', group: 'batch34', src: 'glb' },
  'b34-ps-farming-flail-rake': { file: P_34 + 'b34-ps-farming-flail-rake.glb', label: '도리깨·갈퀴', group: 'batch34', src: 'glb', caution: '벽 모서리 세워 배치' },
  'b34-ps-hearth-fire-tools': { file: P_34 + 'b34-ps-hearth-fire-tools.glb', label: '화덕 불조리 도구대', group: 'batch34', src: 'glb' },
  'b34-ps-iron-rushlight-stand': { file: P_34 + 'b34-ps-iron-rushlight-stand.glb', label: '무쇠 골풀 등잔대', group: 'batch34', src: 'glb' },
  'b34-ps-pewter-cupboard': { file: P_34 + 'b34-ps-pewter-cupboard.glb', label: '주석 접시 찬장', group: 'batch34', src: 'de', de: 'pewterCupboard' },
  'b34-ps-straw-bed-pallet': { file: P_34 + 'b34-ps-straw-bed-pallet.glb', label: '짚 매트리스', group: 'batch34', src: 'de', de: 'strawPallet' },
  'b34-ps-wooden-bucket-rope': { file: P_34 + 'b34-ps-wooden-bucket-rope.glb', label: '나무 물통·밧줄', group: 'batch34', src: 'glb' },
  'b34-ps-wooden-form-bench': { file: P_34 + 'b34-ps-wooden-form-bench.glb', label: '통나무 긴 벤치', group: 'batch34', src: 'de', de: 'formBench' },
  'b34-ps-wooden-trencher-set': { file: P_34 + 'b34-ps-wooden-trencher-set.glb', label: '나무 접시·컵 세트', group: 'batch34', src: 'glb', caution: '탁자 위 배치' },
  'b34-ps-woven-straw-basket': { file: P_34 + 'b34-ps-woven-straw-basket.glb', label: '짚 바구니', group: 'batch34', src: 'glb' }
});

/* ═════════════════════════════════════════════════════════════════════════════
   2. 6종 방 템플릿 — 좌표·배치·조명·카메라 프리셋 단일 기준표
      좌표: X 좌우 · Z 깊이(입구 +Z → 안쪽 −Z) · Y 위. 바닥 y=0.
      placement.size = [폭 w, 높이 h, 깊이 d] (m) · surfaceY = 부착면 높이(바닥 0 · 탁자 상판 · 벽/천장 하단)
      collide: 'rect'(기본) | 'circle' | false(통행 가능 · 러그·벽걸이·천장·탁자 위 소품)
   ═════════════════════════════════════════════════════════════════════════════ */
export const INTERIOR_ROOMS = Object.freeze({
  /* ── ① 농가 (Peasant Cottage) — 14종 ── */
  peasant: {
    id: 'peasant', tab: '농가', name: '농가', en: 'PEASANT COTTAGE', act: 'Ⅰ',
    desc: '다진 흙+짚 바닥 · 그을음 흙벽과 노출 통나무 · 중앙 화덕 가마솥 · 돔 빵 오븐 · 짚침대 · 곡물 통 · 주석 찬장',
    w: 6.8, d: 7.6, h: 2.8, floorKind: 'earth', wallKind: 'daub', ceilKind: 'thatch', wainscotH: 0, beamAxis: 'z',
    envTop: '#8a97a6', envBottom: '#3a2c1e', bg: '#1a130c', exposure: 1.08,
    hemi: { sky: 0x8fa6cc, ground: 0x2a2018, intensity: 0.74 },
    sun: { color: 0xffd9a0, intensity: 1.55, pos: [-3.6, 6.2, 4.8], target: [0.4, 0.5, -0.8] }, fillIntensity: 0.30,
    freePoint: [-0.5, 2.9],
    presets: [
      { name: '전경', tx: 0.0, tz: -0.7, ty: 0.85, yaw: 0.0, pitch: 0.26, dist: 5.4, fov: 58 },
      { name: '화덕 곁', tx: 0.0, tz: -0.6, ty: 0.75, yaw: 0.66, pitch: 0.2, dist: 3.0, fov: 52 },
      { name: '탁자·찬장', tx: -1.5, tz: 0.6, ty: 0.82, yaw: 0.72, pitch: 0.25, dist: 3.4, fov: 52 }
    ],
    placements: [
      { a: 'ps-01-open-hearth-cauldron', x: 0.0, z: -0.6, ry: 0.35, size: [1.35, 1.02, 1.35], collide: 'circle', r: 0.85 },
      { a: 'ps-04-clay-bake-oven', x: -2.3, z: -2.85, ry: 0.25, size: [1.45, 1.05, 1.45], collide: 'rect' },
      { a: 'ps-02-grain-ark-chest', x: 2.35, z: -3.0, ry: -0.18, size: [1.1, 0.85, 1.0], collide: 'rect' },
      { a: 'b34-ps-pewter-cupboard', x: -3.05, z: 0.35, ry: Math.PI / 2, size: [1.45, 1.56, 0.66], collide: 'rect' },
      { a: 'b34-ps-straw-bed-pallet', x: 2.55, z: -1.2, ry: -0.06, size: [1.0, 0.3, 1.9], collide: false },
      { a: 'ps-03-staked-table-stool', x: -2.0, z: 1.9, ry: 0.12, size: [1.45, 0.74, 1.1], collide: 'rect' },
      { a: 'b34-ps-wooden-trencher-set', x: -2.2, z: 1.86, ry: 0.5, size: [0.44, 0.24, 0.36], surfaceY: 0.74, mount: 'table', collide: false },
      { a: 'b34-ps-clay-water-jugs', x: 3.0, z: 0.4, ry: 0.2, size: [0.62, 0.32, 0.56], collide: false },
      { a: 'b34-ps-wooden-bucket-rope', x: 0.95, z: 0.65, ry: -0.3, size: [0.66, 0.44, 0.66], collide: 'circle', r: 0.34 },
      { a: 'b34-ps-wooden-form-bench', x: -1.9, z: 3.35, ry: 0, size: [1.15, 0.44, 0.72], collide: 'rect' },
      { a: 'b34-ps-farming-flail-rake', x: 3.1, z: 2.6, ry: -Math.PI / 2 + 0.08, size: [0.78, 1.36, 0.3], collide: 'circle', r: 0.2 },
      { a: 'b34-ps-iron-rushlight-stand', x: -0.95, z: 2.65, ry: 0.3, size: [0.42, 1.36, 0.42], collide: 'circle', r: 0.24 },
      { a: 'b34-ps-hearth-fire-tools', x: 1.25, z: -1.15, ry: -0.4, size: [0.52, 0.72, 0.5], collide: 'circle', r: 0.3 },
      { a: 'b34-ps-woven-straw-basket', x: -2.4, z: -0.75, ry: 0.4, size: [0.6, 0.42, 0.6], collide: 'circle', r: 0.33 }
    ],
    windows: [{ wall: 'back', at: -0.35, bottom: 1.3, w: 0.56, h: 0.72, style: 'shutter' }],
    door: { w: 0.95, h: 2.05 },
    lights: [{ kind: 'hearth', x: 0.0, y: 0.7, z: -0.6, color: 0xff9a4c, intensity: 30, dist: 9, flicker: true },
      { kind: 'candle', x: -0.95, y: 1.28, z: 2.65, color: 0xffb060, intensity: 6, dist: 4.2, flicker: true }],
    glows: [{ x: 0.0, y: 0.55, z: -0.6, size: 2.4, color: 0xff9a44, opacity: 0.5 }, { x: -0.95, y: 1.3, z: 2.65, size: 0.7, color: 0xffc070, opacity: 0.8 }]
  },

  /* ── ② 고급 평민 민가 (Wealthy Commoner) — 10종 ── */
  commoner: {
    id: 'commoner', tab: '고급 민가', name: '고급 평민 민가', en: 'WEALTHY COMMONER', act: 'Ⅱ',
    desc: '오크 널빤지 바닥+양모 러그 · 하단 오크 웨인스코팅 · 4기둥 캐노피 침대 · 조각 장롱 · 주철 샹들리에 · 구리 주전자 세트',
    w: 7.6, d: 8.6, h: 3.3, floorKind: 'plank', wallKind: 'wainscot', ceilKind: 'plaster', wainscotH: 1.45, beamAxis: 'z', beamXs: [-2.55, -0.85, 0.85, 2.55],
    envTop: '#aeb9c6', envBottom: '#4a3a2a', bg: '#1d150e', exposure: 0.92,
    hemi: { sky: 0xa9bad4, ground: 0x3a2c1e, intensity: 0.70 },
    sun: { color: 0xffdca8, intensity: 2.0, pos: [2.4, 7.6, -8.2], target: [0.5, 0.5, 0.6] }, fillIntensity: 0.32,
    freePoint: [-0.2, 1.9],
    presets: [
      { name: '전경', tx: 0.1, tz: -0.9, ty: 1.0, yaw: 0.0, pitch: 0.3, dist: 6.2, fov: 56 },
      { name: '침상·장롱', tx: -1.5, tz: -2.0, ty: 1.0, yaw: 0.8, pitch: 0.2, dist: 4.9, fov: 56 },
      { name: '식탁·벽난로', tx: 1.3, tz: 0.4, ty: 0.85, yaw: 0.66, pitch: 0.22, dist: 3.4, fov: 52 }
    ],
    placements: [
      { a: 'ci-01-canopy-bed', x: -2.25, z: -2.85, ry: 0, size: [1.62, 2.25, 2.15], collide: 'rect' },
      { a: 'ci-06-oak-wardrobe', x: -3.44, z: -0.1, ry: Math.PI / 2, size: [1.4, 2.0, 0.68], collide: 'rect' },
      { a: 'ci-03-oak-chest', x: -0.5, z: -3.1, ry: 0.06, size: [1.05, 0.62, 0.62], collide: 'rect' },
      { a: 'ci-04-oak-settle-bench', x: 3.42, z: 0.55, ry: -Math.PI / 2, size: [1.75, 0.95, 0.75], collide: 'rect' },
      { a: 'ci-05-iron-chandelier', x: 0.1, z: 0.1, ry: 0.2, size: [1.12, 1.06, 1.0], surfaceY: 2.18, mount: 'ceil', collide: false },
      { a: 'b32-ci-woven-wool-rug', x: -0.3, z: 0.8, ry: 0.08, size: [2.6, 0.016, 1.45], collide: false },
      { a: 'b32-ci-carved-wall-mirror', x: 3.65, z: 0.55, ry: -Math.PI / 2, size: [0.62, 0.9, 0.28], surfaceY: 1.55, mount: 'wall', collide: false },
      { a: 'b32-ci-copper-kettle-jug-set', x: 1.25, z: 0.35, ry: 0.4, size: [0.5, 0.35, 0.3], surfaceY: 0.78, mount: 'table', collide: false },
      { a: 'b32-ci-bread-basket-linen', x: 2.0, z: 0.55, ry: -0.3, size: [0.44, 0.26, 0.42], surfaceY: 0.78, mount: 'table', collide: false },
      { a: 'b32-ci-herb-drying-bundle', x: -0.85, z: 0.6, ry: 0.6, size: [0.44, 0.68, 0.44], surfaceY: 2.45, mount: 'ceil', collide: false }
    ],
    windows: [{ wall: 'back', at: 1.0, bottom: 1.6, w: 0.9, h: 1.0, style: 'leaded' }],
    door: { w: 1.0, h: 2.1 },
    lights: [{ kind: 'chandelier', x: 0.1, y: 2.5, z: 0.1, color: 0xffb060, intensity: 22, dist: 10, flicker: true },
      { kind: 'hearth', x: 2.55, y: 0.55, z: -3.75, color: 0xff8f3a, intensity: 14, dist: 6.5, flicker: true }],
    glows: [{ x: 0.1, y: 2.45, z: 0.1, size: 1.8, color: 0xffb35a, opacity: 0.55 }, { x: 2.55, y: 0.45, z: -3.95, size: 1.5, color: 0xff8f3a, opacity: 0.5 }]
  },

  /* ── ③ 상점 / 길드 서재 (Merchant Shop / Comptoir) — ci-02 + batch32 ── */
  shop: {
    id: 'shop', tab: '상점', name: '상점 · 길드 서재', en: 'MERCHANT SHOP · COMPTOIR', act: 'Ⅲ',
    desc: '유약 점토 타일 바닥 · 상인 회계 책상(comptoir) · 황동 천칭 저울 · 가죽 금고함 · 버건디 태피스트리 · 진열장',
    w: 6.6, d: 6.8, h: 3.1, floorKind: 'tile', wallKind: 'wainscot', ceilKind: 'plaster', wainscotH: 1.4, beamAxis: 'z', beamXs: [-2.2, -0.7, 0.7, 2.2],
    envTop: '#aeb9c6', envBottom: '#45362a', bg: '#1b130d', exposure: 0.88,
    hemi: { sky: 0xa9bad4, ground: 0x3a2c1e, intensity: 0.62 },
    sun: { color: 0xffdca8, intensity: 1.55, pos: [0.9, 7.0, -7.6], target: [-0.2, 0.5, 0.2] }, fillIntensity: 0.28,
    freePoint: [-1.2, 1.7],
    presets: [
      { name: '전경', tx: 0.0, tz: -1.2, ty: 1.22, yaw: 0.0, pitch: 0.19, dist: 5.2, fov: 58 },
      { name: '회계 책상', tx: -0.35, tz: -0.95, ty: 1.0, yaw: 0.5, pitch: 0.2, dist: 2.7, fov: 50 },
      { name: '진열장·거울', tx: -2.5, tz: -0.5, ty: 1.2, yaw: 1.25, pitch: 0.14, dist: 3.6, fov: 54 }
    ],
    placements: [
      { a: 'ci-02-comptoir-desk', x: -0.35, z: -0.9, ry: 0, size: [1.6, 0.98, 0.92], collide: 'rect' },
      { a: 'b32-ci-brass-balance-scale', x: 0.05, z: -0.9, ry: 0.3, size: [0.46, 0.46, 0.36], surfaceY: 0.98, mount: 'table', collide: false },
      { a: 'b32-ci-leather-coin-strongbox', x: -2.35, z: -2.55, ry: 0.35, size: [0.82, 0.56, 0.72], collide: 'rect' },
      { a: 'b32-ci-embroidered-tapestry-banner', x: 1.65, z: -3.26, ry: 0, size: [1.5, 1.9, 0.28], surfaceY: 1.15, mount: 'wall', collide: false },
      { a: 'b32-ci-tall-floor-candelabra', x: 1.95, z: -2.35, ry: 0.2, size: [0.64, 1.72, 0.72], collide: 'circle', r: 0.36 },
      { a: 'b32-ci-carved-wall-mirror', x: -3.15, z: 0.55, ry: Math.PI / 2, size: [0.62, 0.9, 0.26], surfaceY: 1.55, mount: 'wall', collide: false },
      { a: 'ci-03-oak-chest', x: 2.35, z: 3.07, ry: Math.PI, size: [1.05, 0.64, 0.62], collide: 'rect' },
      { a: 'b32-ci-woven-wool-rug', x: -1.2, z: 1.5, ry: -0.1, size: [2.3, 0.016, 1.3], collide: false },
      { a: 'ci-04-oak-settle-bench', x: 2.905, z: 0.35, ry: -Math.PI / 2, size: [1.6, 0.95, 0.75], collide: 'rect' }
    ],
    windows: [{ wall: 'back', at: 0.35, bottom: 1.65, w: 0.78, h: 1.0, style: 'leaded' }],
    door: { w: 1.0, h: 2.1 },
    lights: [{ kind: 'candle', x: 1.95, y: 1.58, z: -2.35, color: 0xffb060, intensity: 16, dist: 7.5, flicker: true },
      { kind: 'candle', x: -0.8, y: 1.35, z: -0.9, color: 0xffc070, intensity: 7, dist: 4.2, flicker: true }],
    glows: [{ x: 1.95, y: 1.62, z: -2.35, size: 1.3, color: 0xffb35a, opacity: 0.7 }, { x: -0.8, y: 1.12, z: -0.9, size: 0.6, color: 0xffc070, opacity: 0.8 }]
  },

  /* ── ④ 여관 / 선술집 (Inn / Tavern) ── */
  inn: {
    id: 'inn', tab: '여관', name: '여관 · 선술집', en: 'INN · TAVERN', act: 'Ⅳ',
    desc: '오크 널빤지 · 큰 석제 화덕(모닥불) · 받침 와인통 · 구리 주전자 · 빵 바구니 · 5구 입식 촛대 · 긴 주점 테이블',
    w: 8.2, d: 8.8, h: 3.5, floorKind: 'plank', wallKind: 'wainscot', ceilKind: 'plaster', wainscotH: 1.45, beamAxis: 'z', beamXs: [-2.9, -1.0, 1.0, 2.9],
    envTop: '#9aa7b6', envBottom: '#40311f', bg: '#19120b', exposure: 0.92,
    hemi: { sky: 0xa3b5d0, ground: 0x3a2c1e, intensity: 0.70 },
    sun: { color: 0xffdca8, intensity: 1.7, pos: [7.5, 7.0, 2.0], target: [0.0, 0.4, 0.2] }, fillIntensity: 0.34,
    freePoint: [-0.9, 2.8],
    presets: [
      { name: '전경', tx: 0.2, tz: -1.2, ty: 1.15, yaw: 0.0, pitch: 0.24, dist: 6.4, fov: 58 },
      { name: '화덕·촛대', tx: 1.4, tz: -1.5, ty: 0.95, yaw: -0.58, pitch: 0.22, dist: 3.8, fov: 52 },
      { name: '술통·카운터', tx: -2.5, tz: -0.8, ty: 1.0, yaw: 0.55, pitch: 0.22, dist: 3.6, fov: 52 }
    ],
    placements: [
      { a: 'b32-ci-oak-wine-cask-stand', x: -3.35, z: -3.5, ry: 0.35, size: [1.35, 1.22, 1.3], collide: 'circle', r: 0.7 },
      { a: 'b32-ci-copper-kettle-jug-set', x: -3.72, z: 0.1, ry: 0.15, size: [0.5, 0.35, 0.28], surfaceY: 1.05, mount: 'table', collide: false },
      { a: 'b32-ci-bread-basket-linen', x: 1.35, z: 0.85, ry: 0.3, size: [0.44, 0.26, 0.42], surfaceY: 0.79, mount: 'table', collide: false },
      { a: 'b32-ci-tall-floor-candelabra', x: 1.9, z: -2.55, ry: -0.2, size: [0.66, 1.74, 0.74], collide: 'circle', r: 0.37 },
      { a: 'b32-ci-herb-drying-bundle', x: -1.0, z: 0.7, ry: 0.4, size: [0.44, 0.68, 0.44], surfaceY: 2.64, mount: 'ceil', collide: false },
      { a: 'b32-ci-woven-wool-rug', x: 0.2, z: 2.9, ry: 0.0, size: [2.6, 0.016, 1.5], collide: false },
      { a: 'ci-04-oak-settle-bench', x: 3.70, z: 0.5, ry: -Math.PI / 2, size: [1.85, 0.96, 0.78], collide: 'rect' },
      { a: 'ci-04-oak-settle-bench', x: -2.0, z: 4.005, ry: Math.PI, size: [1.75, 0.95, 0.75], collide: 'rect' },
      { a: 'ps-03-staked-table-stool', x: -2.5, z: 2.2, ry: 0.3, size: [1.25, 0.74, 1.0], collide: 'rect' },
      { a: 'ci-03-oak-chest', x: 3.75, z: 3.65, ry: -Math.PI / 2, size: [1.1, 0.66, 0.65], collide: 'rect' }
    ],
    windows: [{ wall: 'right', at: -2.0, bottom: 1.6, w: 0.85, h: 1.0, style: 'leaded' }, { wall: 'right', at: 2.3, bottom: 1.6, w: 0.85, h: 1.0, style: 'leaded' }],
    door: { w: 1.1, h: 2.15 },
    lights: [{ kind: 'hearth', x: 0.4, y: 0.72, z: -3.7, color: 0xffa055, intensity: 30, dist: 13, flicker: true },
      { kind: 'candle', x: 1.9, y: 1.6, z: -2.55, color: 0xffc070, intensity: 14, dist: 7.5, flicker: true },
      { kind: 'candle', x: 0.0, y: 1.2, z: 0.9, color: 0xffc070, intensity: 9, dist: 5, flicker: true },
      { kind: 'candle', x: -3.72, y: 1.55, z: 0.1, color: 0xffc070, intensity: 6, dist: 4, flicker: true }],
    glows: [{ x: 0.4, y: 0.55, z: -4.0, size: 2.8, color: 0xff8a3a, opacity: 0.6 }, { x: 1.9, y: 1.64, z: -2.55, size: 1.3, color: 0xffb35a, opacity: 0.7 },
      { x: 0.0, y: 1.05, z: 0.9, size: 0.6, color: 0xffc070, opacity: 0.8 }, { x: -3.72, y: 1.42, z: 0.1, size: 0.6, color: 0xffc070, opacity: 0.8 }]
  },

  /* ── ⑤ 길드홀 (Guildhall) ── */
  guildhall: {
    id: 'guildhall', tab: '길드홀', name: '길드홀', en: 'GUILDHALL', act: 'Ⅴ',
    desc: '대형 참나무 테이블 · 높은 들보 천장 · 3연 고창(맑은 유리) · 벽 방패 4기 · 버건디 태피스트리 · 무기 거치대 · 길드장 책상',
    w: 9.6, d: 10.4, h: 4.2, floorKind: 'plank', wallKind: 'wainscot', ceilKind: 'plaster', wainscotH: 1.65, beamAxis: 'z', beamXs: [-3.3, -1.65, 0, 1.65, 3.3], heavy: true,
    envTop: '#b4c0d0', envBottom: '#4a3a2a', bg: '#1d150e', exposure: 0.92,
    hemi: { sky: 0xa8bcd6, ground: 0x3a2c1e, intensity: 0.72 },
    sun: { color: 0xffdfae, intensity: 2.2, pos: [0.0, 8.8, -11.5], target: [0.0, 0.4, 1.2] }, fillIntensity: 0.38,
    freePoint: [-3.0, 0.0],
    presets: [
      { name: '전경', tx: 0.0, tz: -1.0, ty: 1.3, yaw: 0.0, pitch: 0.3, dist: 7.4, fov: 56 },
      { name: '길드장 책상', tx: 0.0, tz: -4.0, ty: 1.2, yaw: 0.35, pitch: 0.22, dist: 3.6, fov: 52 },
      { name: '대연회 탁자', tx: 0.0, tz: 0.5, ty: 1.0, yaw: 0.75, pitch: 0.28, dist: 4.4, fov: 54 }
    ],
    placements: [
      { a: 'ci-02-comptoir-desk', x: 0.0, z: -4.35, ry: 0, size: [2.0, 1.02, 0.95], collide: 'rect' },
      { a: 'b32-ci-brass-balance-scale', x: 0.6, z: -4.35, ry: -0.2, size: [0.5, 0.5, 0.4], surfaceY: 1.02, mount: 'table', collide: false },
      { a: 'b32-ci-leather-coin-strongbox', x: -0.55, z: -4.35, ry: 0.15, size: [0.62, 0.42, 0.55], surfaceY: 1.02, mount: 'table', collide: false },
      { a: 'ci-05-iron-chandelier', x: 0.0, z: 0.5, ry: 0.15, size: [1.55, 1.42, 1.4], surfaceY: 2.5, mount: 'ceil', collide: false },
      { a: 'b32-ci-embroidered-tapestry-banner', x: 4.53, z: 2.4, ry: -Math.PI / 2, size: [1.75, 2.25, 0.54], surfaceY: 1.45, mount: 'wall', collide: false },
      { a: 'b32-ci-embroidered-tapestry-banner', x: -4.53, z: -1.5, ry: Math.PI / 2, size: [1.75, 2.25, 0.54], surfaceY: 1.45, mount: 'wall', collide: false },
      { a: 'b32-ci-tall-floor-candelabra', x: 2.6, z: -2.6, ry: 0.15, size: [0.68, 1.85, 0.8], collide: 'circle', r: 0.37 },
      { a: 'b32-ci-tall-floor-candelabra', x: -2.6, z: 2.7, ry: -0.2, size: [0.68, 1.85, 0.8], collide: 'circle', r: 0.37 },
      { a: 'b32-ci-carved-wall-mirror', x: 4.64, z: -1.4, ry: -Math.PI / 2, size: [0.8, 1.15, 0.28], surfaceY: 1.75, mount: 'wall', collide: false },
      { a: 'b32-ci-woven-wool-rug', x: 0.3, z: 2.9, ry: 0.04, size: [3.0, 0.016, 1.7], collide: false },
      { a: 'ci-04-oak-settle-bench', x: -4.39, z: 2.2, ry: Math.PI / 2, size: [1.85, 0.98, 0.78], collide: 'rect' },
      { a: 'ci-04-oak-settle-bench', x: 4.39, z: 2.6, ry: -Math.PI / 2, size: [1.85, 0.98, 0.78], collide: 'rect' },
      { a: 'ci-03-oak-chest', x: 4.45, z: 4.25, ry: -Math.PI / 2, size: [1.15, 0.68, 0.66], collide: 'rect' }
    ],
    windows: [{ wall: 'back', at: -3.0, bottom: 1.55, w: 1.05, h: 2.1, style: 'arch' }, { wall: 'back', at: 0.0, bottom: 1.55, w: 1.05, h: 2.1, style: 'arch' }, { wall: 'back', at: 3.0, bottom: 1.55, w: 1.05, h: 2.1, style: 'arch' }],
    door: { w: 1.5, h: 2.4, double: true },
    lights: [{ kind: 'chandelier', x: 0.0, y: 2.85, z: 0.5, color: 0xffbc70, intensity: 28, dist: 15, flicker: true },
      { kind: 'candle', x: 2.6, y: 1.7, z: -2.6, color: 0xffb060, intensity: 14, dist: 7, flicker: true },
      { kind: 'candle', x: -2.6, y: 1.7, z: 2.7, color: 0xffb060, intensity: 14, dist: 7, flicker: true }],
    glows: [{ x: 0.0, y: 2.8, z: 0.5, size: 2.2, color: 0xffb35a, opacity: 0.55 }, { x: 2.6, y: 1.76, z: -2.6, size: 1.35, color: 0xffb35a, opacity: 0.7 }, { x: -2.6, y: 1.76, z: 2.7, size: 1.35, color: 0xffb35a, opacity: 0.7 }]
  },

  /* ── ⑥ 귀족 저택 연회/침실 (Noble Manor) — nb-01~04 + batch33 10종 = 14종 ── */
  noble: {
    id: 'noble', tab: '귀족 저택', name: '귀족 저택 연회실·침실', en: 'NOBLE MANOR · HALL & CHAMBER', act: 'Ⅵ',
    desc: '폴리시드 대리석 바닥 · 백회암 필라스터+금장 코니스 · 로열 블루 4기둥 침대 · 도먼트 연회 테이블 · 계단식 뷔페 · 문장 벽난로 · 금장 샹들리에',
    w: 10.4, d: 11.6, h: 4.6, floorKind: 'marble', wallKind: 'ashlar', ceilKind: 'plaster', wainscotH: 0, beamAxis: 'both', beamXs: [-3.6, -1.2, 1.2, 3.6], beamZs: [-3.9, -1.3, 1.3, 3.9],
    envTop: '#c8d4e6', envBottom: '#5a4a38', bg: '#221a12', exposure: 0.62,
    hemi: { sky: 0xb9c9e2, ground: 0x463a2e, intensity: 0.42 },
    sun: { color: 0xffe7c4, intensity: 1.75, pos: [-11.0, 9.5, -2.0], target: [0.0, 0.6, 0.4] }, fillIntensity: 0.24,
    freePoint: [0.0, 4.6],
    presets: [
      { name: '전경', tx: 0.4, tz: -0.9, ty: 1.35, yaw: 0.0, pitch: 0.27, dist: 8.8, fov: 58 },
      { name: '연회 탁자', tx: 1.3, tz: 0.4, ty: 1.05, yaw: 0.55, pitch: 0.24, dist: 4.4, fov: 52 },
      { name: '왕실 침상', tx: -3.0, tz: -3.5, ty: 1.25, yaw: -0.56, pitch: 0.25, dist: 4.6, fov: 52 }
    ],
    placements: [
      { a: 'nb-03-dormant-banquet-table', x: 1.3, z: 0.4, ry: 0, size: [3.1, 0.84, 1.35], collide: 'rect' },
      { a: 'b33-nb-silver-goblet-tray', x: 1.55, z: 0.4, ry: 0.2, size: [0.56, 0.3, 0.48], surfaceY: 0.84, mount: 'table', collide: false },
      { a: 'b33-nb-gilded-armchair', x: 3.55, z: 0.4, ry: -Math.PI / 2, size: [0.86, 1.3, 0.84], collide: 'circle', r: 0.5 },
      { a: 'b33-nb-gilded-armchair', x: -0.95, z: 0.4, ry: Math.PI / 2, size: [0.86, 1.3, 0.84], collide: 'circle', r: 0.5 },
      { a: 'nb-02-noble-canopy-bed', x: -3.6, z: -3.9, ry: 0, size: [2.0, 2.45, 2.45], collide: 'rect' },
      { a: 'nb-01-stepped-buffet', x: 3.5, z: -5.12, ry: 0, size: [1.85, 1.85, 1.3], collide: 'rect' },
      { a: 'nb-04-heraldic-fireplace', x: 4.83, z: -1.8, ry: -Math.PI / 2, size: [1.9, 2.15, 0.72], collide: 'rect' },
      { a: 'b33-nb-gold-chandelier-royal', x: 1.3, z: 0.4, ry: 0.3, size: [1.35, 1.3, 1.35], surfaceY: 2.78, mount: 'ceil', collide: false },
      { a: 'b33-nb-gold-chandelier-royal', x: -2.4, z: 1.4, ry: -0.4, size: [1.2, 1.16, 1.2], surfaceY: 2.92, mount: 'ceil', collide: false },
      { a: 'b33-nb-heraldic-tapestry-blue', x: -0.2, z: -5.48, ry: 0, size: [2.0, 2.5, 0.64], surfaceY: 1.85, mount: 'wall', collide: false },
      { a: 'b33-nb-heraldic-tapestry-blue', x: -4.92, z: 0.9, ry: Math.PI / 2, size: [1.9, 2.4, 0.56], surfaceY: 1.85, mount: 'wall', collide: false },
      { a: 'b33-nb-royal-wall-shield', x: -1.85, z: -5.72, ry: Math.PI, size: [0.72, 1.05, 0.3], surfaceY: 2.3, mount: 'wall', collide: false },
      { a: 'b33-nb-royal-wall-shield', x: 1.55, z: -5.72, ry: Math.PI, size: [0.72, 1.05, 0.3], surfaceY: 2.3, mount: 'wall', collide: false },
      { a: 'b33-nb-marble-bust-pedestal', x: -4.55, z: 3.9, ry: 0.5, size: [0.9, 1.62, 0.88], collide: 'circle', r: 0.45 },
      { a: 'b33-nb-marble-bust-pedestal', x: 4.6, z: 4.2, ry: -0.5, size: [0.9, 1.62, 0.88], collide: 'circle', r: 0.45 },
      { a: 'b33-nb-marble-flower-urn', x: -1.8, z: 5.1, ry: 0.3, size: [0.78, 1.28, 0.66], collide: 'circle', r: 0.4 },
      { a: 'b33-nb-marble-flower-urn', x: 1.8, z: 5.1, ry: -0.3, size: [0.78, 1.28, 0.66], collide: 'circle', r: 0.4 },
      { a: 'b33-nb-royal-carpet-runner', x: 0.0, z: 2.7, ry: 0, size: [1.9, 0.016, 2.4], collide: false },
      { a: 'b33-nb-ornate-floor-brazier', x: -2.0, z: -1.7, ry: 0.4, size: [0.82, 1.12, 0.72], collide: 'circle', r: 0.36 },
      { a: 'b33-nb-ornate-floor-brazier', x: 2.3, z: -3.0, ry: -0.3, size: [0.82, 1.12, 0.72], collide: 'circle', r: 0.36 },
      { a: 'b33-nb-velvet-stanchion-post', x: -1.55, z: 2.9, ry: Math.PI / 2, size: [1.33, 1.05, 0.62], collide: 'rect' },
      { a: 'b33-nb-velvet-stanchion-post', x: 1.55, z: 2.9, ry: Math.PI / 2, size: [1.33, 1.05, 0.62], collide: 'rect' }
    ],
    windows: [{ wall: 'left', at: -1.6, bottom: 1.55, w: 1.15, h: 2.5, style: 'arch' }, { wall: 'left', at: 2.9, bottom: 1.55, w: 1.15, h: 2.5, style: 'arch' },
      { wall: 'right', at: 0.6, bottom: 1.55, w: 1.15, h: 2.5, style: 'arch' }, { wall: 'right', at: 2.55, bottom: 1.55, w: 1.15, h: 2.5, style: 'arch' }],
    door: { w: 1.6, h: 2.8, double: true },
    lights: [{ kind: 'chandelier', x: 1.3, y: 3.35, z: 0.4, color: 0xffc886, intensity: 26, dist: 14, flicker: true },
      { kind: 'chandelier', x: -2.4, y: 3.45, z: 1.4, color: 0xffc886, intensity: 18, dist: 12, flicker: true },
      { kind: 'candle', x: -2.0, y: 1.25, z: -1.7, color: 0xffa050, intensity: 16, dist: 7, flicker: true },
      { kind: 'candle', x: 2.3, y: 1.25, z: -3.0, color: 0xffa050, intensity: 16, dist: 7, flicker: true },
      { kind: 'hearth', x: 4.05, y: 0.72, z: -1.8, color: 0xffa055, intensity: 9.5, dist: 7.5, flicker: true }],
    glows: [{ x: 1.3, y: 3.3, z: 0.4, size: 2.2, color: 0xffc070, opacity: 0.55 }, { x: -2.4, y: 3.42, z: 1.4, size: 1.8, color: 0xffc070, opacity: 0.5 },
      { x: -2.0, y: 1.28, z: -1.7, size: 1.2, color: 0xffa050, opacity: 0.7 }, { x: 2.3, y: 1.28, z: -3.0, size: 1.2, color: 0xffa050, opacity: 0.7 },
      { x: 4.35, y: 0.8, z: -1.8, size: 2.0, color: 0xff8f3a, opacity: 0.5 }]
  }
});

export const ROOM_ORDER = Object.freeze(['peasant', 'commoner', 'shop', 'inn', 'guildhall', 'noble']);

/* ═════════════════════════════════════════════════════════════════════════════
   3. 결정론 노이즈 · 절차 텍스처 페인터 (Math.random 0 · 외부 이미지 0)
   ═════════════════════════════════════════════════════════════════════════════ */
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smoothT(a, b, x) { const t = clamp01((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); }
function c8(v) { return Math.max(0, Math.min(255, Math.round(v * 255))); }
function hash2i(x, y, seed) {
  let h = Math.imul((x | 0) + 1013, 374761393) ^ Math.imul((y | 0) + 7919, 668265263) ^ Math.imul((seed | 0) + 17, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return ((h >>> 0) % 100003) / 100003;
}
function pvnoise(u, v, period, seed) {
  const x = u * period, y = v * period; const xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const m = (a) => ((a % period) + period) % period; const p = Math.max(1, Math.round(period));
  const a = hash2i(m(xi), m(yi), seed), b = hash2i(m(xi + 1), m(yi), seed), c = hash2i(m(xi), m(yi + 1), seed), d = hash2i(m(xi + 1), m(yi + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function pfbm(u, v, period, seed, oct = 4) { let s = 0, a = 0.5, n = 0, f = 1; for (let i = 0; i < oct; i++) { s += a * pvnoise(u * f, v * f, period * f, seed + i * 57); n += a; a *= 0.5; f *= 2; } return s / n; }

function makeCanvasTex(w, h, pixelFn, drawFn, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d');
  const img = ctx.createImageData(w, h); const d = img.data;
  if (pixelFn) pixelFn(d, w, h);
  ctx.putImageData(img, 0, 0);
  if (drawFn) drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.name = opts.name || 'interior_tex'; tex.wrapS = tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.aniso || 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true; return tex;
}
function rngFrom(seed) { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/* 3.1 다크 오크 목재 (들보·가구·문) */
function makeOakTex(seed = 7, base = [0.31, 0.21, 0.135]) {
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const warp = pfbm(u, v, 4, seed, 3);
      const grain = pfbm(u * 1.2, v * 16 + warp * 2.4, 8, seed + 5, 3);
      const rings = 0.5 + 0.5 * Math.sin((v * 7 + warp * 3.2 + pfbm(u, v, 5, seed + 9, 2) * 2.6) * Math.PI * 2);
      const g = 0.52 + 0.48 * (grain * 0.62 + rings * 0.38);
      const k = 0.72 + 0.5 * g, tone = 0.92 + 0.16 * pfbm(u, v, 3, seed + 11, 2);
      d[i] = c8(base[0] * k * tone); d[i + 1] = c8(base[1] * k * tone); d[i + 2] = c8(base[2] * k * tone); d[i + 3] = 255;
    }
  }, null, { name: 'interior_oak' });
}
/* 3.2 오크 널빤지 바닥 (8장 · 이음매·마모) */
function makePlankTex(seed = 21, base = [0.44, 0.30, 0.185]) {
  return makeCanvasTex(1024, 1024, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const np = 8, pi = Math.floor(v * np), pv = v * np - pi;
      const off = hash2i(pi, 3, seed), tone = 0.78 + 0.42 * off;
      const grain = pfbm(u * 1.6 + off * 3, v * 20 + pi * 2.3, 12, seed + pi * 13, 3);
      const ring = 0.5 + 0.5 * Math.sin((pv * 3.0 + grain * 2.2 + off * 5.0) * Math.PI * 2);
      const g = 0.55 + 0.45 * (grain * 0.6 + ring * 0.4);
      let k = (0.74 + 0.42 * g) * tone;
      // 플랭크 이음매 (세로줄 + 끝맞춤)
      const seam = (pv < 0.016 || pv > 0.984) ? 1 : 0;
      const jA = 0.18 + 0.64 * hash2i(pi, 5, seed), jB = (jA + 0.5) % 1;
      const dj = Math.min(Math.abs(u - jA), Math.abs(u - jB));
      const joint = dj < 0.0035 ? 1 : 0;
      if (seam) k *= 0.32; else if (joint) k *= 0.42;
      // 못 머리
      if (!seam && dj < 0.014 && dj > 0.006 && (pv < 0.1 || pv > 0.9)) k *= 0.55;
      k *= 0.94 + 0.12 * pfbm(u, v, 2, seed + 91, 2);
      d[i] = c8(base[0] * k); d[i + 1] = c8(base[1] * k); d[i + 2] = c8(base[2] * k); d[i + 3] = 255;
    }
  }, null, { name: 'interior_plank', aniso: 8 });
}
/* 3.3 다진 흙 + 갈대·짚 바닥 */
function makeEarthTex(seed = 33) {
  return makeCanvasTex(1024, 1024, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const n = pfbm(u, v, 4, seed, 4), n2 = pfbm(u, v, 18, seed + 3, 3);
      const k = 0.68 + 0.46 * n + 0.16 * (n2 - 0.5);
      const warm = 0.96 + 0.1 * pfbm(u, v, 3, seed + 17, 2);
      d[i] = c8(0.37 * k * warm); d[i + 1] = c8(0.30 * k * 0.98); d[i + 2] = c8(0.225 * k * 0.9); d[i + 3] = 255;
    }
  }, (ctx, W, H) => {
    const rnd = rngFrom(seed + 5);
    // 깔린 갈대·짚
    for (let n = 0; n < 1100; n++) {
      const x = rnd() * W, y = rnd() * H, a = (rnd() - 0.5) * 1.4 + (rnd() < 0.5 ? 0 : Math.PI / 2), len = 12 + rnd() * 30;
      const l = 0.55 + rnd() * 0.35;
      ctx.strokeStyle = `rgba(${Math.round(196 * l + 40)},${Math.round(168 * l + 30)},${Math.round(102 * l + 18)},${(0.28 + rnd() * 0.36).toFixed(2)})`;
      ctx.lineWidth = 0.8 + rnd() * 1.1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
    // 자갈·흙 lumps
    for (let n = 0; n < 260; n++) {
      const x = rnd() * W, y = rnd() * H, r = 1 + rnd() * 2.6;
      ctx.fillStyle = `rgba(${60 + Math.round(rnd() * 50)},${48 + Math.round(rnd() * 36)},${34 + Math.round(rnd() * 24)},0.55)`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }, { name: 'interior_earth', aniso: 8 });
}
/* 3.4 유약 점토 타일 바닥 (6×6 엔카우스틱) */
function makeTileTex(seed = 45) {
  const A = [0.47, 0.26, 0.185], B = [0.60, 0.46, 0.275], C = [0.71, 0.64, 0.52], D = [0.235, 0.185, 0.14];
  return makeCanvasTex(1024, 1024, (d, W, H) => {
    const N = 8;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const tx = Math.floor(u * N), ty = Math.floor(v * N), fx = u * N - tx, fy = v * N - ty;
      const par = (tx + ty) & 1;
      let col = par ? A : C;
      if (fx < 0.64 && fx > 0.36 && fy < 0.64 && fy > 0.36) col = D;             // 중앙 사각 문양틀
      const dm = Math.abs(fx - 0.5) + Math.abs(fy - 0.5);
      if (dm < 0.21) col = par ? B : A;                                         // 마름모 문양
      if ([0.22, 0.78].includes(0) || (Math.abs(fx - 0.5) > 0.31 && Math.abs(fx - 0.5) < 0.36 && Math.abs(fy - 0.5) < 0.36) || (Math.abs(fy - 0.5) > 0.31 && Math.abs(fy - 0.5) < 0.36 && Math.abs(fx - 0.5) < 0.36)) col = D;
      let tone = 0.84 + 0.3 * hash2i(tx, ty, seed);
      const wear = 0.86 + 0.3 * pfbm(u, v, 5, seed + 3, 3);
      let k = tone * wear;
      // 줄눈
      const grout = (fx < 0.03 || fx > 0.97 || fy < 0.03 || fy > 0.97) ? 1 : 0;
      if (grout) { d[i] = c8(0.19 * 0.9); d[i + 1] = c8(0.15 * 0.9); d[i + 2] = c8(0.11 * 0.9); d[i + 3] = 255; continue; }
      d[i] = c8(col[0] * k); d[i + 1] = c8(col[1] * k); d[i + 2] = c8(col[2] * k); d[i + 3] = 255;
    }
  }, null, { name: 'interior_tile', aniso: 8 });
}
/* 3.5 폴리시드 대리석 바닥 (아이보리·크림 격자 · 금·암록 인레이 · 결) */
function makeMarbleTex(seed = 57) {
  const A = [0.80, 0.765, 0.675], B = [0.71, 0.675, 0.59], GOLD = [0.72, 0.58, 0.30], DARK = [0.20, 0.18, 0.15];
  return makeCanvasTex(1024, 1024, (d, W, H) => {
    const N = 4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const tx = Math.floor(u * N), ty = Math.floor(v * N), fx = u * N - tx, fy = v * N - ty;
      const par = (tx + ty) & 1; let col = par ? B : A;
      // 결(베인)
      const wv = pfbm(u * 1.3 + pfbm(u, v, 3, seed + 1, 2) * 0.5, v * 1.3, 5, seed + 5, 4);
      const vein = Math.pow(Math.abs(Math.sin((wv * 7 + u * 2.5 + v * 1.6) * Math.PI)), 18);
      const k = 0.93 + 0.14 * pfbm(u, v, 4, seed + 9, 3);
      let r = col[0] * k, g = col[1] * k, b = col[2] * k;
      const vm = vein * 0.42; r += (0.48 - r) * vm; g += (0.44 - g) * vm; b += (0.38 - b) * vm;
      // 인레이 테두리
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
      if (edge < 0.012) { r = DARK[0]; g = DARK[1]; b = DARK[2]; }
      else if (edge < 0.028) { r = GOLD[0] * (0.85 + 0.3 * pfbm(u, v, 8, seed + 13, 2)); g = GOLD[1] * 0.95; b = GOLD[2] * 0.9; }
      d[i] = c8(r); d[i + 1] = c8(g); d[i + 2] = c8(b); d[i + 3] = 255;
    }
  }, null, { name: 'interior_marble', aniso: 8 });
}
/* 3.6 백회암 ashlar (귀족 저택 벽) */
function makeAshlarTex(seed = 69) {
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const rows = 4, row = Math.floor(v * rows), fy = v * rows - row;
      const nB = row % 2 ? 3 : 2, off = row % 2 ? 0.17 : 0.0;
      const uu = (u + off) % 1, col = Math.floor(uu * nB), fx = uu * nB - col;
      const mortar = (fy < 0.032 || fy > 0.968 || fx < 0.010 || fx > 0.990);
      const tone = 0.9 + 0.16 * hash2i(col, row, seed) + 0.1 * (pfbm(u, v, 4, seed + 3, 3) - 0.5);
      if (mortar) { d[i] = c8(0.66); d[i + 1] = c8(0.64); d[i + 2] = c8(0.58); d[i + 3] = 255; continue; }
      d[i] = c8(0.74 * tone); d[i + 1] = c8(0.71 * tone); d[i + 2] = c8(0.645 * tone); d[i + 3] = 255;
    }
  }, null, { name: 'interior_ashlar' });
}
/* 3.7 그을음 흙벽 (농가) */
function makeDaubTex(seed = 81) {
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const n = pfbm(u, v, 4, seed, 4), n2 = pfbm(u * 1.5, v, 10, seed + 3, 3);
      let r = 0.63 * (0.78 + 0.42 * n), g = 0.56 * (0.78 + 0.42 * n), b = 0.45 * (0.78 + 0.42 * n);
      const streak = pfbm(u * 2.0, v * 0.6, 6, seed + 7, 3);
      const soot = smoothT(0.42, 1.0, v) * (0.35 + 0.65 * streak);
      const sm = soot * 0.82;
      r += (0.20 - r) * sm; g += (0.165 - g) * sm; b += (0.13 - b) * sm;
      const damp = smoothT(0.28, 0.0, v) * 0.22;
      r -= damp * 0.12; g -= damp * 0.12; b -= damp * 0.08;
      const k = 0.93 + 0.14 * n2;
      d[i] = c8(r * k); d[i + 1] = c8(g * k); d[i + 2] = c8(b * k); d[i + 3] = 255;
    }
  }, (ctx, W, H) => {
    const rnd = rngFrom(seed + 11);
    for (let n = 0; n < 14; n++) {
      let x = rnd() * W, y = rnd() * H * 0.85; ctx.strokeStyle = `rgba(38,30,22,${(0.35 + rnd() * 0.3).toFixed(2)})`; ctx.lineWidth = 0.8 + rnd();
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 26; y += 10 + rnd() * 22; ctx.lineTo(x, y); } ctx.stroke();
    }
  }, { name: 'interior_daub' });
}
/* 3.8 크림 회반죽 (고급 민가·상점·여관·길드홀·귀족 천장) */
function makePlasterTex(seed = 93) {
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const n = pfbm(u, v, 4, seed, 4), trowel = pfbm(u * 3 + n, v * 1.2, 5, seed + 5, 3);
      let k = 0.86 + 0.22 * n + 0.1 * (trowel - 0.5);
      if (v < 0.16) k *= 0.88 + 0.12 * (v / 0.16);
      d[i] = c8(0.81 * k); d[i + 1] = c8(0.755 * k); d[i + 2] = c8(0.65 * k); d[i + 3] = 255;
    }
  }, null, { name: 'interior_plaster' });
}
/* 3.9 다크 오크 웨인스코팅 (상단 1.5m 벽 하단 패널) */
function makeWainscotTex(seed = 105) {
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const np = 4, pi = Math.floor(u * np), fu = u * np - pi;
      const off = hash2i(pi, 7, seed);
      const grain = pfbm(u * 14 + off * 2, v * 1.5, 16, seed + pi * 9, 3);
      const ring = 0.5 + 0.5 * Math.sin((fu * 2.0 + grain * 2.4 + off * 4) * Math.PI * 2);
      const g = 0.5 + 0.5 * (grain * 0.6 + ring * 0.4);
      let k = 0.66 + 0.46 * g;
      // 패널 프레임 그루브 + 몰딩 하이라이트
      const fx = Math.min(fu, 1 - fu); const frame = Math.min(fx, Math.min(v, 1 - v));
      if (fu < 0.07 || fu > 0.93) k *= 0.5;
      else if (fu < 0.11 || fu > 0.89) k *= 1.18;
      else if (v < 0.1 || v > 0.9) k *= 0.62;
      else if (v < 0.14 || v > 0.86) k *= 1.12;
      else k *= 1.04;
      k *= 0.94 + 0.12 * pfbm(u, v, 3, seed + 31, 2);
      d[i] = c8(0.36 * k); d[i + 1] = c8(0.25 * k); d[i + 2] = c8(0.165 * k); d[i + 3] = 255;
    }
  }, null, { name: 'interior_wainscot' });
}
/* 3.10 그을음 짚 지붕 안쪽(천장) */
function makeThatchTex(seed = 117) {
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const strand = pfbm(u * 26, v * 1.3, 26, seed, 3);
      const n = pfbm(u, v, 4, seed + 5, 3);
      const k = 0.52 + 0.5 * strand + 0.16 * (n - 0.5);
      d[i] = c8(0.27 * k); d[i + 1] = c8(0.22 * k); d[i + 2] = c8(0.155 * k); d[i + 3] = 255;
    }
  }, (ctx, W, H) => {
    const rnd = rngFrom(seed + 3);
    for (let n = 0; n < 800; n++) {
      const x = rnd() * W, y = rnd() * H, len = 14 + rnd() * 26, a = Math.PI / 2 + (rnd() - 0.5) * 0.5;
      const l = 0.5 + rnd() * 0.5;
      ctx.strokeStyle = `rgba(${Math.round(120 * l + 30)},${Math.round(100 * l + 24)},${Math.round(70 * l + 16)},${(0.25 + rnd() * 0.35).toFixed(2)})`;
      ctx.lineWidth = 0.7 + rnd() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }, { name: 'interior_thatch' });
}
/* 3.11 야외 들판 돌담/화덕용 석재 */
function makeStoneTex(seed = 129) {
  const mortar = [0.32, 0.29, 0.25];
  return makeCanvasTex(512, 512, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const n = pfbm(u, v, 6, seed, 4);
      const k = 0.85 + 0.3 * n;
      d[i] = c8(mortar[0] * k); d[i + 1] = c8(mortar[1] * k); d[i + 2] = c8(mortar[2] * k); d[i + 3] = 255;
    }
  }, (ctx, W, H) => {
    const rnd = rngFrom(seed + 5);
    for (let row = 0; row < 9; row++) {
      let x = -rnd() * 30; const y0 = row * (H / 9);
      while (x < W) {
        const w = 28 + rnd() * 40, h = H / 9 - 5 - rnd() * 4;
        const l = 0.4 + rnd() * 0.24, warm = rnd() * 0.05;
        ctx.fillStyle = `rgb(${Math.round(255 * (l + warm))},${Math.round(255 * l)},${Math.round(255 * (l * 0.86))})`;
        const r = 8;
        ctx.beginPath(); ctx.roundRect(x + 2, y0 + 3 + rnd() * 2, w - 4, h, r); ctx.fill();
        ctx.strokeStyle = 'rgba(30,25,20,0.42)'; ctx.lineWidth = 1.5; ctx.stroke();
        x += w;
      }
    }
  }, { name: 'interior_stone' });
}
/* 3.12 창밖 하늘·능선 백드롭 (맑은 유리창) */
function makeSkyTex(seed = 141) {
  return makeCanvasTex(512, 512, null, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.0, '#6f9ed4'); g.addColorStop(0.45, '#a9c7e6'); g.addColorStop(0.72, '#e7edf0'); g.addColorStop(1.0, '#cfd9d6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // 태양 광휘
    const sg = ctx.createRadialGradient(W * 0.28, H * 0.24, 4, W * 0.28, H * 0.24, W * 0.32);
    sg.addColorStop(0, 'rgba(255,248,222,0.98)'); sg.addColorStop(0.35, 'rgba(255,244,210,0.5)'); sg.addColorStop(1, 'rgba(255,244,210,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
    const rnd = rngFrom(seed);
    // 적운
    for (let n = 0; n < 26; n++) {
      const cx = rnd() * W, cy = H * (0.12 + rnd() * 0.4), rw = 30 + rnd() * 70, rh = rw * (0.28 + rnd() * 0.2);
      const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rw);
      cg.addColorStop(0, `rgba(255,255,255,${(0.34 + rnd() * 0.3).toFixed(2)})`); cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 먼 능선 3겹
    const ridges = [[0.74, '#7f97ac', 48], [0.8, '#5f7c8c', 40], [0.87, '#465f64', 34]];
    for (const [base, colr, amp] of ridges) {
      ctx.fillStyle = colr; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) {
        const yy = H * base + Math.sin(x * 0.013 + base * 40) * amp * 0.5 + Math.sin(x * 0.041 + base * 13) * amp * 0.25;
        ctx.lineTo(x, yy);
      }
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    }
    // 초록 숲
    ctx.fillStyle = '#3e5a44'; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 10) ctx.lineTo(x, H * 0.925 + Math.sin(x * 0.06) * 7 + Math.sin(x * 0.17) * 4);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  }, { name: 'interior_sky', srgb: true });
}
/* 3.13 광원 글로우 (가산 스프라이트) */
function makeGlowTex() {
  return makeCanvasTex(128, 128, null, (ctx, W, H) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 1, W / 2, H / 2, W / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,236,190,0.72)'); g.addColorStop(0.55, 'rgba(255,190,110,0.25)'); g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }, { name: 'interior_gen_glow' });
}
/* 3.14 길드홀 문장 방패 아틀라스 (2×2 · 알파 컷아웃) */
function makeShieldAtlas() {
  return makeCanvasTex(512, 512, null, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const fields = ['#244a86', '#7d1f24', '#2f5a3a', '#23252b'];
    const gold = '#d9b25a', silver = '#d7d3c8';
    for (let t = 0; t < 4; t++) {
      const ox = (t % 2) * 256, oy = Math.floor(t / 2) * 256;
      ctx.save(); ctx.translate(ox, oy);
      ctx.beginPath();
      ctx.moveTo(44, 30); ctx.lineTo(212, 30); ctx.lineTo(212, 132);
      ctx.quadraticCurveTo(212, 196, 128, 234); ctx.quadraticCurveTo(44, 196, 44, 132); ctx.closePath();
      ctx.fillStyle = fields[t]; ctx.fill(); ctx.save(); ctx.clip();
      if (t === 0) { // 아주르 + 금 백합
        ctx.fillStyle = gold;
        for (const [dx, deg] of [[-30, -0.5], [30, 0.5], [0, 0]]) { ctx.save(); ctx.translate(128 + dx, 118); ctx.rotate(deg); ctx.beginPath(); ctx.ellipse(0, 0, 13, 34, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        ctx.fillRect(104, 132, 48, 12); ctx.fillRect(118, 144, 20, 34);
      } else if (t === 1) { // 구울 + 금 셰브런 + 3 원반
        ctx.strokeStyle = gold; ctx.lineWidth = 22; ctx.beginPath(); ctx.moveTo(40, 176); ctx.lineTo(128, 104); ctx.lineTo(216, 176); ctx.stroke();
        ctx.fillStyle = gold; for (const [cx, cy] of [[82, 62], [128, 52], [174, 62]]) { ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill(); }
      } else if (t === 2) { // 베르 + 금 십자 + 4 베잔트
        ctx.fillStyle = gold; ctx.fillRect(118, 30, 20, 190); ctx.fillRect(44, 96, 168, 20);
        for (const [cx, cy] of [[74, 62], [182, 62], [74, 160], [182, 160]]) { ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill(); }
      } else { // 세이블 + 은 사선 띠 + 금 별 3
        ctx.strokeStyle = silver; ctx.lineWidth = 26; ctx.beginPath(); ctx.moveTo(44, 150); ctx.lineTo(212, 60); ctx.stroke();
        ctx.fillStyle = gold; for (const [cx, cy] of [[84, 66], [128, 180], [178, 116]]) { ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.restore();
      ctx.strokeStyle = gold; ctx.lineWidth = 9; ctx.beginPath();
      ctx.moveTo(44, 30); ctx.lineTo(212, 30); ctx.lineTo(212, 132);
      ctx.quadraticCurveTo(212, 196, 128, 234); ctx.quadraticCurveTo(44, 196, 44, 132); ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
  }, { name: 'interior_shield_atlas', srgb: true });
}

/* 3.15 직조(weave) 노멀·러프니스 — 린넨·벨벳·양모·태피스트리 공용 (선형 NoColorSpace · 재질연구 기준) */
function weaveHeight(u, v) {
  const nu = 16, nv = 16;
  const iu = Math.floor(u * nu), iv = Math.floor(v * nv);
  const fu = u * nu - iu, fv = v * nv - iv;
  const warp = 0.5 + 0.5 * Math.cos((fu - 0.5) * Math.PI * 2);
  const weft = 0.5 + 0.5 * Math.cos((fv - 0.5) * Math.PI * 2);
  return ((iu + iv) & 1) ? warp : weft;
}
function makeWeaveNormalTex(n = 128) {
  return makeCanvasTex(n, n, (d, W, H) => {
    const e = 1 / W;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = (y * W + x) * 4;
      const hx = weaveHeight((u + e + 1) % 1, v) - weaveHeight((u - e + 1) % 1, v);
      const hy = weaveHeight(u, (v + e + 1) % 1) - weaveHeight(u, (v - e + 1) % 1);
      const k = 1.6, nx = -hx * k, ny = -hy * k, nz = 1, l = Math.hypot(nx, ny, nz);
      d[i] = c8(nx / l * 0.5 + 0.5); d[i + 1] = c8(ny / l * 0.5 + 0.5); d[i + 2] = c8(nz / l * 0.5 + 0.5); d[i + 3] = 255;
    }
  }, null, { name: 'interior_weave_n', srgb: false, aniso: 2 });
}
function makeWeaveRoughTex(n = 128) {
  return makeCanvasTex(n, n, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, i = (y * W + x) * 4;
      const h = weaveHeight(u, v);
      const g8 = c8(0.70 + 0.30 * (1 - h));
      d[i] = g8; d[i + 1] = g8; d[i + 2] = g8; d[i + 3] = 255;
    }
  }, null, { name: 'interior_weave_r', srgb: false, aniso: 2 });
}
/* 3.16 연회 테이블 대리석 상판 (아이보리 베인) */
function makeMarbleTopTex(seed = 61) {
  return makeCanvasTex(256, 256, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const wv = pfbm(u * 1.4 + pfbm(u, v, 3, seed + 1, 2) * 0.6, v * 1.4, 4, seed + 5, 4);
      const vein = Math.pow(Math.abs(Math.sin((wv * 6 + u * 2.2 + v * 1.4) * Math.PI)), 16);
      const k = 0.93 + 0.13 * pfbm(u, v, 4, seed + 9, 3);
      let r = 0.83 * k, g = 0.80 * k, b = 0.73 * k;
      const vm = vein * 0.5; r += (0.50 - r) * vm; g += (0.47 - g) * vm; b += (0.42 - b) * vm;
      d[i] = c8(r); d[i + 1] = c8(g); d[i + 2] = c8(b); d[i + 3] = 255;
    }
  }, null, { name: 'interior_marble_top', aniso: 4 });
}
/* 3.17 짚 매트리스 */
function makeStrawTex(seed = 133) {
  return makeCanvasTex(256, 256, (d, W, H) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H, i = (y * W + x) * 4;
      const strand = pfbm(u * 22, v * 2.4, 22, seed, 3), n = pfbm(u, v, 4, seed + 5, 3);
      const k = 0.60 + 0.62 * strand + 0.16 * (n - 0.5);
      d[i] = c8(0.56 * k); d[i + 1] = c8(0.45 * k); d[i + 2] = c8(0.235 * k); d[i + 3] = 255;
    }
  }, (ctx, W, H) => {
    const rnd = rngFrom(seed + 3);
    for (let n = 0; n < 420; n++) {
      const x = rnd() * W, y = rnd() * H, len = 8 + rnd() * 18, a = (rnd() - 0.5) * 0.9, l = 0.5 + rnd() * 0.4;
      ctx.strokeStyle = `rgba(${Math.round(210 * l)},${Math.round(170 * l)},${Math.round(86 * l)},0.45)`;
      ctx.lineWidth = 0.7 + rnd() * 0.9;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
  }, { name: 'interior_straw', aniso: 4 });
}
/* 3.18 중세 양모 러그 (2.6 : 1.45 ≈ 1.79 · 마더 레드 + 기하문 테두리 + 중앙 메달리온) */
function drawDiamond(ctx, cx, cy, rx, ry, fill, stroke, lw) {
  ctx.beginPath(); ctx.moveTo(cx, cy - ry); ctx.lineTo(cx + rx, cy); ctx.lineTo(cx, cy + ry); ctx.lineTo(cx - rx, cy); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
}
function makeWoolRugTex() {
  return makeCanvasTex(512, 288, null, (ctx, W, H) => {
    const deep = '#3d1a14', red = '#8b2c1e', red2 = '#6d2018', cream = '#e2cf9f', gold = '#c99b46', navy = '#263a5c';
    ctx.fillStyle = red; ctx.fillRect(0, 0, W, H);
    // 바탕 직조 결
    const rnd = rngFrom(151);
    for (let i = 0; i < 2600; i++) { const x = rnd() * W, y = rnd() * H; ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,220,170,0.045)'; ctx.fillRect(x, y, 2 + rnd() * 3, 1 + rnd()); }
    // 외곽 짙은 테두리 + 크림 실선
    ctx.strokeStyle = deep; ctx.lineWidth = 26; ctx.strokeRect(0, 0, W, H);
    ctx.strokeStyle = cream; ctx.lineWidth = 4; ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.strokeStyle = navy; ctx.lineWidth = 3; ctx.strokeRect(27, 27, W - 54, H - 54);
    // 테두리 기하문 (다이아몬드 반복)
    const bm = 44;
    for (let x = bm; x < W - bm / 2; x += 26) {
      drawDiamond(ctx, x, 13, 9, 9, gold); drawDiamond(ctx, x, H - 13, 9, 9, gold);
      drawDiamond(ctx, x, 46, 6, 8, cream); drawDiamond(ctx, x, H - 46, 6, 8, cream);
    }
    for (let y = bm; y < H - bm / 2; y += 26) {
      drawDiamond(ctx, 13, y, 9, 9, gold); drawDiamond(ctx, W - 13, y, 9, 9, gold);
      drawDiamond(ctx, 46, y, 8, 6, cream); drawDiamond(ctx, W - 46, y, 8, 6, cream);
    }
    ctx.strokeStyle = gold; ctx.lineWidth = 3; ctx.strokeRect(54, 54, W - 108, H - 108);
    // 중앙 메달리온
    const cx = W / 2, cy = H / 2;
    drawDiamond(ctx, cx, cy, 118, 84, navy, gold, 5);
    drawDiamond(ctx, cx, cy, 92, 64, cream, deep, 4);
    drawDiamond(ctx, cx, cy, 62, 44, red2, gold, 4);
    drawDiamond(ctx, cx, cy, 30, 22, gold, deep, 3);
    // 사방 코너 문양
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const px = cx + sx * 158, py = cy + sy * 74;
      drawDiamond(ctx, px, py, 30, 24, navy, gold, 3); drawDiamond(ctx, px, py, 14, 11, cream);
    }
  }, { name: 'interior_wool_rug', clamp: true, aniso: 8 });
}
/* 3.19 왕실 카펫 러너 (로열 블루 + 금장 테두리 + 백합 문양 반복 · 1.9 : 2.4) */
function makeRoyalRunnerTex() {
  return makeCanvasTex(384, 480, null, (ctx, W, H) => {
    const blue = '#1a2b58', blue2 = '#22386e', gold = '#d2a94c', goldHi = '#f0d38a', cream = '#e6d8b4';
    ctx.fillStyle = blue; ctx.fillRect(0, 0, W, H);
    const rnd = rngFrom(163);
    for (let i = 0; i < 3000; i++) { const x = rnd() * W, y = rnd() * H; ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(150,180,255,0.05)'; ctx.fillRect(x, y, 2 + rnd() * 2, 1 + rnd()); }
    // 테두리
    ctx.fillStyle = gold; ctx.fillRect(0, 0, W, 12); ctx.fillRect(0, H - 12, W, 12); ctx.fillRect(0, 0, 12, H); ctx.fillRect(W - 12, 0, 12, H);
    ctx.strokeStyle = cream; ctx.lineWidth = 4; ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.strokeStyle = goldHi; ctx.lineWidth = 2; ctx.strokeRect(32, 32, W - 64, H - 64);
    ctx.fillStyle = gold; ctx.fillRect(40, 40, W - 80, 6); ctx.fillRect(40, H - 46, W - 80, 6);
    // 중앙 백합/문장 반복
    for (let k = 0; k < 5; k++) {
      const cy = 86 + k * 77;
      drawDiamond(ctx, W / 2, cy, 42, 29, blue2, gold, 3);
      drawDiamond(ctx, W / 2, cy, 20, 14, gold, null); drawDiamond(ctx, W / 2, cy, 8, 6, blue, null);
      for (const sx of [-1, 1]) { drawDiamond(ctx, W / 2 + sx * 108, cy, 16, 20, gold, null); drawDiamond(ctx, W / 2 + sx * 108, cy, 6, 8, blue, null); }
    }
    // 네 모서리 로제트
    for (const [x, y] of [[54, 54], [W - 54, 54], [54, H - 54], [W - 54, H - 54]]) { drawDiamond(ctx, x, y, 18, 18, gold, cream, 2); }
  }, { name: 'interior_royal_runner', clamp: true, aniso: 8 });
}
/* 3.20 로열 블루 문장 태피스트리 (금장 테두리 + 왕관 + 백합 3 + 방패) */
function makeTapestryBlueTex() {
  return makeCanvasTex(384, 480, null, (ctx, W, H) => {
    const blue = '#1b2f63', deep = '#152550', gold = '#cfa64a', goldHi = '#f2d894', cream = '#e8dbb8';
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#243c78'); g.addColorStop(0.5, blue); g.addColorStop(1, deep);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rnd = rngFrom(173);
    for (let i = 0; i < 2600; i++) { const x = rnd() * W, y = rnd() * H; ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(160,190,255,0.05)'; ctx.fillRect(x, y, 2 + rnd() * 2, 1 + rnd()); }
    // 금장 테두리 3겹
    ctx.fillStyle = gold; ctx.fillRect(0, 0, W, 14); ctx.fillRect(0, H - 14, W, 14); ctx.fillRect(0, 0, 14, H); ctx.fillRect(W - 14, 0, 14, H);
    ctx.strokeStyle = goldHi; ctx.lineWidth = 3; ctx.strokeRect(26, 26, W - 52, H - 52);
    ctx.strokeStyle = gold; ctx.lineWidth = 5; ctx.strokeRect(36, 36, W - 72, H - 72);
    // 가장자리 문양 띠
    for (let y = 56; y < H - 50; y += 30) { drawDiamond(ctx, 26 + 30, y, 9, 12, goldHi); drawDiamond(ctx, W - 56, y, 9, 12, goldHi); }
    for (let x = 60; x < W - 50; x += 30) { drawDiamond(ctx, x, 56, 12, 9, goldHi); drawDiamond(ctx, x, H - 56, 12, 9, goldHi); }
    // 중앙 방패 + 백합 3
    const cx = W / 2, cy = H * 0.46;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(1.25, 1.25);
    ctx.beginPath(); ctx.moveTo(-62, -78); ctx.lineTo(62, -78); ctx.lineTo(62, 10); ctx.quadraticCurveTo(62, 62, 0, 86); ctx.quadraticCurveTo(-62, 62, -62, 10); ctx.closePath();
    ctx.fillStyle = gold; ctx.fill(); ctx.strokeStyle = deep; ctx.lineWidth = 5; ctx.stroke();
    ctx.fillStyle = blue; ctx.save(); ctx.clip(); ctx.fillRect(-54, -70, 108, 148); ctx.restore();
    // 백합 3 (중앙 + 좌우)
    ctx.fillStyle = goldHi;
    for (const [dx, s, rot] of [[0, 1.0, 0], [-30, 0.72, -0.22], [30, 0.72, 0.22]]) {
      ctx.save(); ctx.translate(dx, -6); ctx.rotate(rot); ctx.scale(s, s);
      ctx.beginPath(); ctx.ellipse(0, -18, 9, 26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-16, 6, 7, 18, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(16, 6, 7, 18, 0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-18, 16, 36, 7); ctx.fillRect(-5, 22, 10, 20);
      ctx.restore();
    }
    ctx.restore();
    // 왕관 (방패 위)
    ctx.fillStyle = gold; ctx.beginPath();
    ctx.moveTo(cx - 58, 62); ctx.lineTo(cx - 64, 26); ctx.lineTo(cx - 34, 48); ctx.lineTo(cx, 18); ctx.lineTo(cx + 34, 48); ctx.lineTo(cx + 64, 26); ctx.lineTo(cx + 58, 62); ctx.closePath(); ctx.fill();
    ctx.fillStyle = goldHi; for (const dx of [-58, 0, 58]) { ctx.beginPath(); ctx.arc(cx + dx, dx === 0 ? 16 : 24, 7, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = gold; ctx.fillRect(cx - 60, 62, 120, 10);
    // 하단 장식 띠
    ctx.strokeStyle = gold; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(70, H - 86); ctx.lineTo(W - 70, H - 86); ctx.stroke();
    for (let x = 86; x < W - 70; x += 34) drawDiamond(ctx, x, H - 70, 12, 10, goldHi);
  }, { name: 'interior_tapestry_blue', clamp: true, aniso: 8 });
}
/* 3.21 버건디 자수 태피스트리 (금장 테두리 + 십자문 + 넝쿨 자수) */
function makeTapestryBurgundyTex() {
  return makeCanvasTex(384, 480, null, (ctx, W, H) => {
    const burg = '#5a1622', deep = '#43101a', gold = '#c9a04a', goldHi = '#eccf86', cream = '#e2d1a8';
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#6c1d2a'); g.addColorStop(0.5, burg); g.addColorStop(1, deep);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rnd = rngFrom(181);
    for (let i = 0; i < 2600; i++) { const x = rnd() * W, y = rnd() * H; ctx.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,190,170,0.05)'; ctx.fillRect(x, y, 2 + rnd() * 2, 1 + rnd()); }
    // 테두리
    ctx.fillStyle = gold; ctx.fillRect(0, 0, W, 12); ctx.fillRect(0, H - 12, W, 12); ctx.fillRect(0, 0, 12, H); ctx.fillRect(W - 12, 0, 12, H);
    ctx.strokeStyle = goldHi; ctx.lineWidth = 3; ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.strokeStyle = gold; ctx.lineWidth = 4; ctx.strokeRect(34, 34, W - 68, H - 68);
    for (let y = 60; y < H - 54; y += 36) { drawDiamond(ctx, 60, y, 8, 11, goldHi); drawDiamond(ctx, W - 60, y, 8, 11, goldHi); }
    for (let x = 92; x < W - 70; x += 36) { drawDiamond(ctx, x, 60, 11, 8, goldHi); drawDiamond(ctx, x, H - 60, 11, 8, goldHi); }
    // 중앙 금 십자 문장 + 4 베잔트
    const cx = W / 2, cy = H * 0.46;
    ctx.fillStyle = gold; ctx.fillRect(cx - 14, cy - 120, 28, 226); ctx.fillRect(cx - 102, cy - 36, 204, 28);
    ctx.fillStyle = goldHi; ctx.fillRect(cx - 5, cy - 112, 10, 210); ctx.fillRect(cx - 94, cy - 27, 188, 10);
    for (const [dx, dy] of [[-74, -74], [74, -74], [-74, 74], [74, 74]]) { drawDiamond(ctx, cx + dx, cy + dy, 20, 20, gold, goldHi, 2); drawDiamond(ctx, cx + dx, cy + dy, 8, 8, burg); }
    // 십자 중앙 메달리온
    drawDiamond(ctx, cx, cy, 44, 44, burg, goldHi, 4); drawDiamond(ctx, cx, cy, 24, 24, gold, null); drawDiamond(ctx, cx, cy, 10, 10, burg, null);
    // 상하 넝쿨 자수
    ctx.strokeStyle = goldHi; ctx.lineWidth = 3;
    for (const by of [110, H - 110]) {
      ctx.beginPath(); ctx.moveTo(70, by);
      for (let x = 70; x <= W - 70; x += 12) ctx.lineTo(x, by + Math.sin((x - 70) * 0.09) * 10);
      ctx.stroke();
      for (let x = 90; x < W - 70; x += 36) { ctx.beginPath(); ctx.arc(x, by + Math.sin((x - 70) * 0.09) * 10, 5, 0, Math.PI * 2); ctx.fillStyle = goldHi; ctx.fill(); }
    }
  }, { name: 'interior_tapestry_burgundy', clamp: true, aniso: 8 });
}


/* ═════════════════════════════════════════════════════════════════════════════
   4. 지오메트리 빌더 · 머지 배치
   ═════════════════════════════════════════════════════════════════════════════ */
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function trsM(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1));
}
function uvBox(g, w, h, d, s = 0.5) {
  const uv = g.attributes.uv; const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const idx = f * 4 + i; uv.setXY(idx, uv.getX(idx) * dims[f][0] * s, uv.getY(idx) * dims[f][1] * s); }
  return g;
}
function boxG(w, h, d, s = 0.5) { return uvBox(new THREE.BoxGeometry(w, h, d), w, h, d, s); }
function cylG(rt, rb, h, seg = 12, s = 0.5) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg); const uv = g.attributes.uv; const circ = Math.max(rt, rb) * 2 * Math.PI;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ * s, uv.getY(i) * h * s);
  return g;
}
function planeUV(w, h, uRep = 1, vRep = 1) {
  const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRep, uv.getY(i) * vRep);
  return g;
}
function archPanelG(w, h, rise) {
  const hw = w / 2, springY = h - rise;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, springY);
  s.quadraticCurveTo(hw * 0.62, h * 0.995, 0, h);
  s.quadraticCurveTo(-hw * 0.62, h * 0.995, -hw, springY);
  s.closePath();
  const g = new THREE.ShapeGeometry(s, 10);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + hw) / w, pos.getY(i) / h);
  return g;
}

class GeoBatch {
  constructor() { this.buckets = new Map(); this.tris = 0; this.perKey = {}; }
  add(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.addM(key, geo, trsM(x, y, z, rx, ry, rz)); }
  addM(key, geo, M) {
    let g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (M) g.applyMatrix4(M);
    let arr = this.buckets.get(key); if (!arr) this.buckets.set(key, arr = []);
    arr.push(g); return this;
  }
  finalize(mats, group, shadowRules = {}) {
    const meshes = [];
    for (const [key, arr] of this.buckets) {
      const mat = mats[key]; if (!mat) { continue; }
      const merged = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
      if (arr.length > 1) for (const g of arr) g.dispose();
      const mesh = new THREE.Mesh(merged, mat); mesh.name = 'batch_' + key;
      const sr = shadowRules[key] || {};
      mesh.castShadow = sr.cast !== undefined ? sr.cast : !['floor', 'wall', 'wainscot', 'ceiling', 'sky'].includes(key);
      mesh.receiveShadow = sr.receive !== undefined ? sr.receive : true;
      group.add(mesh); meshes.push(mesh);
      const t = merged.attributes.position.count / 3; this.tris += t; this.perKey[key] = Math.round(t);
    }
    this.buckets.clear(); return meshes;
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   5. 방 생성기 — createArdenInterior(roomId, opts)
   ═════════════════════════════════════════════════════════════════════════════ */
/* ═════════════════════════════════════════════════════════════════════════════
   4.5 다크엔진 절차 가구 빌더 (2차 다듬기 — 100% 직각·좌우 대칭·수평 · 바닥/상판 y 정확 밀착)
        모든 부품은 로컬 좌표(원점 = 배치점 바닥 중심, 정면 = +Z)에서 축정렬 box/cyl 만으로 조립하고
        배치 행렬(M = 위치 + Y회전만)로 옮긴다 → 기울기(pitch/roll) 0.
   ═════════════════════════════════════════════════════════════════════════════ */
const DE_MATS = Object.freeze(['oakOil', 'oak', 'iron', 'gold', 'brass', 'pewter', 'marbleTop', 'linen', 'velvetBlue', 'velvetBurgundy', 'velvetGreen', 'leather', 'straw', 'woolRug', 'royalRug', 'rugEdge', 'fringe', 'tapestryBlue', 'tapestryBurgundy']);
class PartKit {
  constructor(batch, M) { this.batch = batch; this.M = M; this.bbox = new THREE.Box3(); this.glow = null; this.tops = []; this.tris = 0; }
  add(matKey, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const wm = new THREE.Matrix4().multiplyMatrices(this.M, trsM(x, y, z, rx, ry, rz));
    this.tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    geo.computeBoundingBox();
    this.bbox.union(geo.boundingBox.clone().applyMatrix4(wm));
    this.batch.addM(matKey, geo, wm);
    return this;
  }
  box(matKey, w, h, d, x, y, z, ry = 0, uvS = 0.5) { return this.add(matKey, boxG(w, h, d, uvS), x, y, z, 0, ry, 0); }
  cyl(matKey, rt, rb, hh, x, y, z, rx = 0, ry = 0, rz = 0, seg = 10) { return this.add(matKey, cylG(rt, rb, hh, seg, 0.8), x, y, z, rx, ry, rz); }
  torus(matKey, R, tube, x, y, z, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2, seg = 10) { return this.add(matKey, new THREE.TorusGeometry(R, tube, 6, seg, arc), x, y, z, rx, ry, rz); }
  cone(matKey, r, hh, x, y, z, seg = 10) { return this.add(matKey, new THREE.ConeGeometry(r, hh, seg), x, y, z); }
  sphere(matKey, r, x, y, z, seg = 10) { return this.add(matKey, new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), x, y, z); }
}

const DE_BUILDERS = {
  /* ── 곡물 통 궤짝 — ps-02 (농가) ── */
  grainArk(K, w, h, d) {
    const skid = 0.07, domeR = h * 0.26, lidSlab = 0.05, bodyH = h - skid - lidSlab - domeR;
    for (const sz of [-1, 1]) K.box('oak', w * 0.9, skid, 0.12, 0, skid / 2, sz * (d / 2 - 0.1));
    K.box('oakOil', w, bodyH, d, 0, skid + bodyH / 2, 0);
    K.box('oakOil', w + 0.03, lidSlab, d + 0.03, 0, skid + bodyH + lidSlab / 2, 0);
    const domeBase = skid + bodyH + lidSlab;
    const dg = new THREE.CylinderGeometry(domeR, domeR, w + 0.03, 16, 1, false, 0, Math.PI);
    const duv = dg.attributes.uv; for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * w * 2, duv.getY(i) * domeR * 2);
    K.add('oakOil', dg, 0, domeBase, 0, 0, 0, Math.PI / 2);
    for (const sx of [-w * 0.33, 0, w * 0.33]) {
      K.box('iron', 0.055, bodyH + 0.004, 0.014, sx, skid + bodyH / 2, d / 2 + 0.007);
      K.box('iron', 0.055, bodyH + 0.004, 0.014, sx, skid + bodyH / 2, -d / 2 - 0.007);
      K.torus('iron', domeR + 0.006, 0.016, sx, domeBase, 0, 0, Math.PI / 2, 0, Math.PI, 14);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      K.box('iron', 0.085, bodyH, 0.014, sx * (w / 2 - 0.045), skid + bodyH / 2, sz * (d / 2 + 0.007));
      K.box('iron', 0.014, bodyH, 0.085, sx * (w / 2 + 0.007), skid + bodyH / 2, sz * (d / 2 - 0.045));
    }
    K.box('brass', 0.12, 0.14, 0.022, 0, skid + bodyH - 0.02, d / 2 + 0.013);
    K.box('iron', 0.03, 0.05, 0.012, 0, skid + bodyH - 0.02, d / 2 + 0.027);
    K.box('iron', 0.06, 0.016, 0.12, 0, skid + bodyH + lidSlab + 0.008, d / 2 - 0.05);
    for (const sx of [-1, 1]) K.torus('iron', 0.055, 0.013, sx * (w / 2 + 0.012), skid + bodyH * 0.62, 0, 0, Math.PI / 2, 0, Math.PI * 2, 12);
  },

  /* ── 꽂이 다리 탁자·스툴 — ps-03 (농가 · 여관) ── */
  stakedTable(K, w, h, d, p, ctx) {
    const td = d * 0.62, tz = -(d / 2 - td / 2), topT = 0.07, legH = h - topT;
    K.box('oakOil', w, topT, td, 0, h - topT / 2, tz);
    for (const sx of [-1, 1]) K.box('oak', 0.075, topT + 0.02, td + 0.05, sx * (w / 2 - 0.0375), h - topT / 2 - 0.005, tz);
    for (const sx of [-1, 1]) K.box('oak', 0.06, 0.075, td - 0.24, sx * (w / 2 - 0.2), legH - 0.045, tz);
    for (const sz of [-1, 1]) K.box('oak', w - 0.46, 0.075, 0.06, 0, legH - 0.045, tz + sz * (td / 2 - 0.12));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.cyl('oak', 0.05, 0.038, legH, sx * (w / 2 - 0.2), legH / 2, tz + sz * (td / 2 - 0.12), 0, 0, 0, 10);
    K.box('oak', w - 0.46, 0.05, 0.06, 0, 0.22, tz);
    for (const sx of [-1, 1]) K.box('oak', 0.05, 0.05, td - 0.24, sx * (w / 2 - 0.2), 0.22, tz);
    // 스툴 (전면 +Z 절반)
    const sz0 = d / 2 - 0.22, seatT = 0.055, sH = 0.42;
    K.box('oakOil', 0.38, seatT, 0.38, 0, sH - seatT / 2, sz0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.cyl('oak', 0.026, 0.02, sH - seatT, sx * 0.14, (sH - seatT) / 2, sz0 + sz * 0.14, 0, 0, 0, 8);
    for (const sz of [-1, 1]) K.box('oak', 0.28, 0.035, 0.035, 0, 0.15, sz0 + sz * 0.14);
    ctx.tops.push({ topY: h, lx: 0, lz: tz, hw: w / 2, hd: td / 2 });
  },

  /* ── 철제 띠 오크 궤짝 — ci-03 (고급 민가 · 상점 · 여관 · 길드홀) ── */
  oakChest(K, w, h, d) {
    const skid = h * 0.09, domeR = h * 0.25, lidSlab = h * 0.07, bodyH = h - skid - lidSlab - domeR;
    for (const sz of [-1, 1]) K.box('oak', w * 0.86, skid, 0.1, 0, skid / 2, sz * (d / 2 - 0.08));
    K.box('oakOil', w, bodyH, d, 0, skid + bodyH / 2, 0);
    K.box('oakOil', w + 0.03, lidSlab, d + 0.03, 0, skid + bodyH + lidSlab / 2, 0);
    const domeBase = skid + bodyH + lidSlab;
    const dg = new THREE.CylinderGeometry(domeR, domeR, w + 0.03, 14, 1, false, 0, Math.PI);
    const duv = dg.attributes.uv; for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * w * 2, duv.getY(i) * domeR * 2);
    K.add('oakOil', dg, 0, domeBase, 0, 0, 0, Math.PI / 2);
    for (const sx of [-w * 0.3, 0, w * 0.3]) {
      K.box('iron', 0.05, bodyH + 0.004, 0.012, sx, skid + bodyH / 2, d / 2 + 0.006);
      K.box('iron', 0.05, bodyH + 0.004, 0.012, sx, skid + bodyH / 2, -d / 2 - 0.006);
      K.torus('iron', domeR + 0.006, 0.014, sx, domeBase, 0, 0, Math.PI / 2, 0, Math.PI, 12);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      K.box('iron', 0.075, bodyH, 0.012, sx * (w / 2 - 0.04), skid + bodyH / 2, sz * (d / 2 + 0.006));
      K.box('iron', 0.012, bodyH, 0.075, sx * (w / 2 + 0.006), skid + bodyH / 2, sz * (d / 2 - 0.04));
    }
    K.box('brass', 0.1, 0.12, 0.02, 0, skid + bodyH - 0.015, d / 2 + 0.011);
    K.box('iron', 0.026, 0.045, 0.012, 0, skid + bodyH - 0.015, d / 2 + 0.024);
    K.box('iron', 0.055, 0.016, 0.1, 0, skid + bodyH + lidSlab + 0.008, d / 2 - 0.05);
    for (const sx of [-1, 1]) K.torus('iron', 0.05, 0.012, sx * (w / 2 + 0.012), skid + bodyH * 0.6, 0, 0, Math.PI / 2, 0, Math.PI * 2, 12);
  },

  /* ── 가죽·철제 금고함 — b32-ci-leather-coin-strongbox (상점 바닥 · 길드홀 책상 위) ── */
  strongbox(K, w, h, d) {
    const foot = Math.min(0.03, h * 0.07), bodyH = (h - foot) * 0.72, lidH = h - foot - bodyH;
    K.box('iron', w * 0.96, foot, d * 0.96, 0, foot / 2, 0);
    K.box('leather', w, bodyH, d, 0, foot + bodyH / 2, 0);
    K.box('leather', w + 0.025, lidH, d + 0.025, 0, foot + bodyH + lidH / 2, 0);
    for (const sx of [-w * 0.31, w * 0.31]) {
      K.box('iron', 0.07, bodyH + 0.004, 0.014, sx, foot + bodyH / 2, d / 2 + 0.007);
      K.box('iron', 0.07, bodyH + 0.004, 0.014, sx, foot + bodyH / 2, -d / 2 - 0.007);
      K.box('iron', 0.07, 0.014, d + 0.03, sx, h - 0.007, 0);
      K.box('iron', 0.07, lidH + 0.002, 0.014, sx, foot + bodyH + lidH / 2, d / 2 + 0.02);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      K.box('iron', 0.075, h - foot + 0.004, 0.075, sx * (w / 2 - 0.028), foot + (h - foot) / 2, sz * (d / 2 - 0.028));
    }
    K.box('brass', 0.11, 0.12, 0.02, 0, foot + bodyH - 0.005, d / 2 + 0.012);
    K.box('iron', 0.028, 0.045, 0.012, 0, foot + bodyH - 0.005, d / 2 + 0.026);
    K.box('iron', 0.055, 0.14, 0.014, 0, foot + bodyH + lidH * 0.52, d / 2 + 0.02);
    for (const sx of [-1, 1]) K.torus('iron', 0.05, 0.012, sx * (w / 2 + 0.012), foot + bodyH * 0.6, 0, 0, Math.PI / 2, 0, Math.PI * 2, 12);
  },

  /* ── 상인 회계 책상 comptoir — ci-02 (상점 · 길드홀) ── */
  comptoir(K, w, h, d, p, ctx) {
    const topT = 0.075, postW = 0.085, bodyH = h - topT;
    K.box('oakOil', w, topT, d, 0, h - topT / 2, 0);
    K.box('oak', w - 0.05, 0.035, d - 0.05, 0, h - topT - 0.0175, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box('oakOil', postW, bodyH, postW, sx * (w / 2 - 0.06), bodyH / 2, sz * (d / 2 - 0.06));
    const apronH = 0.19, apY = bodyH - apronH / 2 - 0.005;
    K.box('oakOil', w - 0.22, apronH, 0.055, 0, apY, d / 2 - 0.05);
    const gap = 0.03, dw = (w - 0.22 - 0.06 - gap * 2) / 3;
    for (let i = 0; i < 3; i++) {
      const dx = (i - 1) * (dw + gap);
      K.box('oak', dw, apronH - 0.06, 0.03, dx, apY, d / 2 - 0.05 + 0.04);
      K.cyl('brass', 0.024, 0.024, 0.04, dx, apY, d / 2 - 0.05 + 0.068, Math.PI / 2, 0, 0, 10);
    }
    for (const sx of [-1, 1]) {
      K.box('oakOil', 0.05, bodyH - 0.01, d - 0.24, sx * (w / 2 - 0.06), bodyH / 2, 0);
      K.box('oak', 0.016, bodyH - 0.26, d - 0.4, sx * (w / 2 - 0.06 + 0.033), bodyH / 2, 0);
    }
    const shelfY = 0.2;
    K.box('oakOil', w - 0.22, 0.06, 0.05, 0, bodyH - 0.05, -(d / 2 - 0.05));
    K.box('oak', w - 0.24, 0.045, d - 0.16, 0, shelfY, 0);
    K.box('oak', w - 0.24, 0.07, 0.05, 0, shelfY - 0.002, d / 2 - 0.05);
    K.box('oak', w - 0.24, 0.07, 0.05, 0, shelfY - 0.002, -(d / 2 - 0.05));
    K.box('brass', w - 0.02, 0.016, 0.016, 0, h - topT - 0.048, d / 2 - 0.012);
    ctx.tops.push({ topY: h, lx: 0, lz: 0, hw: w / 2, hd: d / 2 });
  },

  /* ── 등받이 오크 벤치 (settle) — ci-04 (6기) ── */
  settleBench(K, w, h, d) {
    const armH = h - 0.24, seatY = 0.50, backT = 0.06;
    for (const sx of [-1, 1]) {
      K.box('oakOil', 0.075, armH, d - 0.04, sx * (w / 2 - 0.0375), armH / 2, 0);
      K.box('oakOil', 0.115, 0.055, d, sx * (w / 2 - 0.0375), armH + 0.0275, 0);
      K.cone('oakOil', 0.045, 0.1, sx * (w / 2 - 0.0375), h - 0.05, d / 2 - 0.045, 8);
      K.cone('oakOil', 0.045, 0.1, sx * (w / 2 - 0.0375), h - 0.05, -(d / 2 - 0.045), 8);
    }
    K.box('oakOil', w, h, backT, 0, h / 2, d / 2 - 0.045);
    K.box('oakOil', w + 0.02, 0.07, backT + 0.05, 0, h - 0.035, d / 2 - 0.045);
    for (const px of [-w * 0.28, 0, w * 0.28]) K.box('oak', 0.055, h - 0.24, 0.022, px, 0.1 + (h - 0.1) / 2 - 0.02, d / 2 - 0.045 - backT / 2 - 0.011);
    K.box('oakOil', w - 0.15, 0.085, d - 0.11, 0, seatY - 0.0425, -0.035);
    K.box('velvetGreen', w - 0.24, 0.075, d - 0.2, 0, seatY + 0.0375, -0.035);
    K.box('oakOil', w - 0.15, seatY - 0.085, 0.05, 0, (seatY - 0.085) / 2, -d / 2 + 0.04);
    for (const px of [-w * 0.22, w * 0.22]) K.box('oak', 0.04, seatY - 0.24, 0.02, px, (seatY - 0.085) / 2, -d / 2 + 0.07);
    K.box('oak', w - 0.34, 0.04, 0.02, 0, seatY - 0.14, -d / 2 + 0.07);
    K.box('oak', w - 0.34, 0.04, 0.02, 0, 0.13, -d / 2 + 0.07);
  },

  /* ── 조각 다크 오크 장롱 — ci-06 (고급 민가) ── */
  wardrobe(K, w, h, d) {
    const plinth = 0.13, corn = 0.14, bodyH = h - plinth - corn;
    K.box('oak', w - 0.04, plinth, d - 0.02, 0, plinth / 2, 0);
    K.box('oakOil', w, bodyH, d, 0, plinth + bodyH / 2, 0);
    K.box('oakOil', w + 0.09, 0.09, d + 0.09, 0, h - 0.045, 0);
    K.box('oakOil', w + 0.03, 0.05, d + 0.03, 0, h - corn + 0.025, 0);
    K.box('gold', w + 0.1, 0.02, d + 0.1, 0, h - 0.1, 0);
    const doorH = bodyH - 0.12, doorY = plinth + bodyH / 2 + 0.01, dw = w / 2 - 0.055;
    for (const sx of [-1, 1]) {
      const dx = sx * (dw / 2 + 0.012);
      K.box('oakOil', dw, doorH, 0.035, dx, doorY, d / 2 + 0.0175);
      const fr = 0.05;
      K.box('oak', dw - 0.02, fr, 0.02, dx, doorY + doorH / 2 - fr / 2 - 0.03, d / 2 + 0.043);
      K.box('oak', dw - 0.02, fr, 0.02, dx, doorY - doorH / 2 + fr / 2 + 0.03, d / 2 + 0.043);
      K.box('oak', fr, doorH - 0.04, 0.02, dx - dw / 2 + fr / 2 + 0.03, doorY, d / 2 + 0.043);
      K.box('oak', fr, doorH - 0.04, 0.02, dx + dw / 2 - fr / 2 - 0.03, doorY, d / 2 + 0.043);
      K.box('oakOil', dw - 0.18, doorH - 0.2, 0.02, dx, doorY, d / 2 + 0.035);
      K.add('oak', boxG(0.17, 0.17, 0.02, 1), dx, doorY + doorH * 0.24, d / 2 + 0.05, 0, 0, Math.PI / 4);
      K.add('oak', boxG(0.13, 0.13, 0.02, 1), dx, doorY - doorH * 0.22, d / 2 + 0.05, 0, 0, Math.PI / 4);
    }
    for (const sx of [-1, 1]) K.cyl('brass', 0.028, 0.028, 0.045, sx * 0.055, doorY + 0.05, d / 2 + 0.062, Math.PI / 2, 0, 0, 10);
    K.box('brass', 0.06, 0.11, 0.015, 0, doorY - 0.09, d / 2 + 0.05);
  },

  /* ── 계단식 식기 뷔페 — nb-01 (귀족 저택) ── */
  steppedBuffet(K, w, h, d) {
    const plinth = 0.1, cabH = 0.86, stepD = d * 0.23;
    K.box('oak', w - 0.06, plinth, d - 0.04, 0, plinth / 2, 0);
    K.box('oakOil', w, cabH - plinth - 0.05, d, 0, plinth + (cabH - plinth - 0.05) / 2, 0);
    K.box('oakOil', w + 0.04, 0.05, d + 0.04, 0, cabH - 0.025, 0);
    K.box('gold', w + 0.05, 0.018, d + 0.05, 0, cabH - 0.058, 0);
    const doorH = cabH - plinth - 0.16, doorY = plinth + doorH / 2 + 0.03;
    for (const sx of [-1, 1]) {
      const dw = w / 2 - 0.1, dx = sx * (dw / 2 + 0.02);
      K.box('oakOil', dw, doorH, 0.04, dx, doorY, d / 2 + 0.02);
      K.box('oak', dw - 0.12, doorH - 0.14, 0.022, dx, doorY, d / 2 + 0.05);
      K.add('oak', boxG(0.2, 0.2, 0.02, 1), dx, doorY + doorH * 0.16, d / 2 + 0.065, 0, 0, Math.PI / 4);
      K.add('brass', boxG(0.07, 0.07, 0.02, 1), dx - sx * (dw / 2 - 0.09), doorY, d / 2 + 0.072, 0, 0, Math.PI / 4);
    }
    for (const sx of [-1, 1]) K.box('gold', 0.04, cabH - plinth - 0.1, 0.04, sx * (w / 2 - 0.005), plinth + (cabH - plinth - 0.05) / 2, d / 2 + 0.006);
    for (let i = 0; i < 3; i++) {
      const topY = h - 0.22 - i * 0.30;
      const zB = -d / 2 + i * stepD, zc = zB + stepD / 2, zF = zB + stepD;
      K.box('oakOil', w, topY - cabH, stepD, 0, cabH + (topY - cabH) / 2, zc);
      K.box('gold', w + 0.01, 0.022, 0.018, 0, topY - 0.011, zF + 0.009);
      const pz = zc - stepD * 0.2;
      for (let k = 0; k < 5; k++) {
        const px = -w / 2 + 0.26 + k * ((w - 0.52) / 4);
        K.cyl('pewter', 0.10, 0.10, 0.018, px, topY + 0.102, pz, Math.PI / 2, 0, 0, 12);
      }
      for (let k = 0; k < 4; k++) {
        const gx = -w / 2 + 0.26 + (k + 0.5) * ((w - 0.52) / 4);
        K.cyl(k % 2 ? 'gold' : 'pewter', 0.034, 0.026, 0.12, gx, topY + 0.06, pz + stepD * 0.3, 0, 0, 0, 8);
      }
      if (i === 2) { K.cyl('pewter', 0.06, 0.085, 0.2, 0, topY + 0.1, pz + stepD * 0.36, 0, 0, 0, 12); K.cyl('pewter', 0.04, 0.055, 0.07, 0, topY + 0.235, pz + stepD * 0.36, 0, 0, 0, 12); }
    }
    for (const sx of [-1, 1]) K.box('gold', 0.05, h - 0.22 - cabH, 0.05, sx * (w / 2 - 0.025), cabH + (h - 0.22 - cabH) / 2, -d / 2 + 0.035);
  },

  /* ── 도먼트 연회 테이블 — nb-03 (귀족 저택) : 대리석 상판 + 화이트 린넨 + 금장 테두리 · 상판 y=0.84 정확 ── */
  banquetTable(K, w, h, d, p, ctx) {
    const slabT = 0.06, clothT = 0.02;
    const slabTop = h - clothT, slabY = slabTop - slabT / 2;
    K.box('marbleTop', w, slabT, d, 0, slabY, 0, 0, 0.9);
    for (const sz of [-1, 1]) K.box('gold', w + 0.016, 0.02, 0.016, 0, slabTop - 0.02, sz * (d / 2 + 0.002));
    for (const sx of [-1, 1]) K.box('gold', 0.016, 0.02, d + 0.016, sx * (w / 2 + 0.002), slabTop - 0.02, 0);
    const cw = w - 0.10, cd = d - 0.10;
    K.box('linen', cw, clothT, cd, 0, slabTop + clothT / 2, 0);                       // 천 상판 = h 정확
    const drapeH = 0.26;
    for (const sz of [-1, 1]) K.box('linen', cw, drapeH, 0.014, 0, slabTop + 0.008 - drapeH / 2, sz * (cd / 2 + 0.009));
    for (const sx of [-1, 1]) K.box('linen', 0.014, drapeH, cd, sx * (cw / 2 + 0.009), slabTop + 0.008 - drapeH / 2, 0);
    for (const sz of [-1, 1]) K.box('gold', cw, 0.016, 0.02, 0, slabTop + 0.008 - drapeH + 0.008, sz * (cd / 2 + 0.011));
    for (const sx of [-1, 1]) K.box('gold', 0.02, 0.016, cd, sx * (cw / 2 + 0.011), slabTop + 0.008 - drapeH + 0.008, 0);
    // 금장 러너 테두리 (천 상판에 flush · y ≤ h)
    for (const sz of [-1, 1]) K.box('gold', cw - 0.04, 0.008, 0.05, 0, h - 0.005, sz * (cd / 2 - 0.045));
    for (const sx of [-1, 1]) K.box('gold', 0.05, 0.008, cd - 0.14, sx * (cw / 2 - 0.045), h - 0.005, 0);
    // 장부(apron) + 금장 상감
    K.box('oakOil', w - 0.34, 0.15, d - 0.34, 0, slabTop - slabT - 0.075, 0);
    for (const sz of [-1, 1]) K.box('gold', w - 0.36, 0.022, 0.016, 0, slabTop - slabT - 0.075, sz * ((d - 0.34) / 2 + 0.006));
    // 4 다리 (조각 기둥 + 주초 + 주두 + 금장 띠)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const lx = sx * (w / 2 - 0.24), lz = sz * (d / 2 - 0.2);
      K.box('oakOil', 0.17, 0.62, 0.17, lx, 0.08 + 0.31, lz);
      K.box('oakOil', 0.24, 0.07, 0.24, lx, 0.035, lz);
      K.box('oakOil', 0.21, 0.05, 0.21, lx, 0.735, lz);
      K.box('gold', 0.185, 0.03, 0.185, lx, 0.6, lz);
      K.add('oak', boxG(0.1, 0.1, 0.02, 1), lx, 0.40, lz + sz * 0.092, 0, 0, Math.PI / 4);
      K.add('oak', boxG(0.1, 0.1, 0.02, 1), lx + sx * 0.092, 0.40, lz, 0, Math.PI / 2, Math.PI / 4);
    }
    // 스트레쳐
    for (const sz of [-1, 1]) K.box('oakOil', w - 0.65, 0.08, 0.1, 0, 0.26, sz * (d / 2 - 0.2));
    for (const sx of [-1, 1]) K.box('oakOil', 0.1, 0.08, d - 0.57, sx * (w / 2 - 0.24), 0.26, 0);
    ctx.tops.push({ topY: h, lx: 0, lz: 0, hw: w / 2, hd: d / 2 });
  },

  /* ── 4기둥 캐노피 침대 — ci-01(고급 민가 · 버건디) / nb-02(귀족 저택 · 로열 블루 + 금장) ── */
  canopyBed(K, w, h, d, p, ctx, A) {
    const noble = (A.variant === 'noble');
    const curtainMat = noble ? 'velvetBlue' : 'velvetBurgundy';
    const postW = noble ? 0.12 : 0.1;
    const px = w / 2 - postW / 2 - 0.01, pz = d / 2 - postW / 2 - 0.01;
    const canopyY = h - 0.2, railY = canopyY - 0.04, postTop = h - 0.06;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      K.box('oakOil', postW, postTop, postW, sx * px, postTop / 2, sz * pz);
      K.box('oakOil', postW + 0.07, 0.14, postW + 0.07, sx * px, 0.07, sz * pz);
      if (noble) K.box('gold', postW + 0.06, 0.035, postW + 0.06, sx * px, 1.02, sz * pz);
      K.cone('gold', 0.055, 0.12, sx * px, h - 0.06, sz * pz, 10);
    }
    for (const sz of [-1, 1]) K.box('oakOil', w - postW, 0.09, 0.07, 0, railY, sz * pz);
    for (const sx of [-1, 1]) K.box('oakOil', 0.07, 0.09, d - postW, sx * px, railY, 0);
    if (noble) { for (const sz of [-1, 1]) K.box('gold', w - postW, 0.022, 0.085, 0, railY - 0.05, sz * pz); }
    K.box(curtainMat, w - postW - 0.02, 0.035, d - postW - 0.02, 0, railY + 0.065, 0);
    const valH = 0.2;
    for (const sz of [-1, 1]) K.box(curtainMat, w - postW - 0.02, valH, 0.022, 0, railY - 0.045 - valH / 2, sz * (pz - 0.02));
    for (const sx of [-1, 1]) K.box(curtainMat, 0.022, valH, d - postW - 0.02, sx * (px - 0.02), railY - 0.045 - valH / 2, 0);
    if (noble) {
      for (const sz of [-1, 1]) K.box('gold', w - postW - 0.02, 0.018, 0.03, 0, railY - 0.045 - valH - 0.008, sz * (pz - 0.02));
      for (const sx of [-1, 1]) K.box('gold', 0.03, 0.018, d - postW - 0.02, sx * (px - 0.02), railY - 0.045 - valH - 0.008, 0);
    }
    // 헤드보드 (-Z)
    const hbH = noble ? 1.22 : 1.06;
    K.box('oakOil', w - postW - 0.04, hbH, 0.07, 0, hbH / 2 + 0.02, -pz + 0.02);
    for (const sx of [-1, 1]) K.box('oak', (w - postW - 0.2) / 2 - 0.04, hbH - 0.36, 0.02, sx * ((w - postW - 0.2) / 4 + 0.01), hbH / 2 - 0.02, -pz + 0.02 + 0.045);
    if (noble) { K.box('gold', w - postW - 0.04, 0.05, 0.085, 0, hbH + 0.005, -pz + 0.02); K.add('gold', boxG(0.16, 0.16, 0.02, 1), 0, hbH - 0.28, -pz + 0.02 + 0.055, 0, 0, Math.PI / 4); }
    // 풋보드 (+Z)
    const fbH = noble ? 0.8 : 0.72;
    K.box('oakOil', w - postW - 0.04, fbH, 0.07, 0, fbH / 2 + 0.02, pz - 0.02);
    K.box('oakOil', w - postW - 0.04, 0.06, 0.11, 0, fbH + 0.02, pz - 0.02);
    if (noble) K.box('gold', w - postW - 0.04, 0.02, 0.115, 0, fbH - 0.02, pz - 0.02);
    // 사이드 레일
    for (const sx of [-1, 1]) K.box('oakOil', 0.06, 0.18, d - 2 * pz + 0.1, sx * (w / 2 - 0.055), 0.42, 0);
    // 매트리스 + 침구
    const matW = w - 2 * postW - 0.05, matD = d - 2 * postW - 0.12, matY = 0.44;
    K.box('linen', matW, 0.22, matD, 0, matY + 0.11, 0);
    const covZ0 = -matD / 2 + matD * 0.30, covZ1 = matD / 2 - 0.02;
    K.box(curtainMat, matW + 0.04, 0.09, covZ1 - covZ0, 0, matY + 0.22 + 0.045, (covZ0 + covZ1) / 2);
    K.box('linen', matW + 0.05, 0.1, 0.16, 0, matY + 0.225, covZ0 + 0.05);
    if (noble) K.box('gold', matW + 0.05, 0.012, 0.03, 0, matY + 0.272, covZ1 - 0.08);
    const pilW = (matW - 0.1) / 2;
    for (const sx of [-1, 1]) K.add('linen', boxG(pilW, 0.16, 0.42, 0.9), sx * (pilW / 2 + 0.02), matY + 0.3, -matD / 2 + 0.3, -0.18, 0, 0);
    // 커튼 (4 모서리 + 머리맡 옆면)
    const curH = railY - 0.045 - 0.58;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      K.box(curtainMat, 0.16, curH, 0.1, sx * (px - 0.1), 0.58 + curH / 2, sz * (pz - 0.075));
      K.box(curtainMat, 0.04, curH, 0.115, sx * (px - 0.1) + 0.035, 0.58 + curH / 2, sz * (pz - 0.075));
      K.box(curtainMat, 0.168, 0.03, 0.108, sx * (px - 0.1), 0.58 + curH * 0.42, sz * (pz - 0.075));
    }
    const sideCurD = matD * 0.34, sideCurH = railY - 0.045 - 0.66;
    for (const sx of [-1, 1]) K.box(curtainMat, 0.035, sideCurH, sideCurD, sx * (px - 0.04), 0.66 + sideCurH / 2, -pz + 0.14 + sideCurD / 2);
  },

  /* ── 문장 벽난로 — nb-04 (귀족 저택 : 아슐라 석재 + 대리석 장식 턱 + 금장 문장 판) ── */
  fireplace(K, w, h, d) {
    const pierW = 0.34, openW = w - 2 * pierW;
    // 바닥 화구 판 + 앞 단
    K.box('trimStone', w + 0.1, 0.10, d + 0.08, 0, 0.05, 0.03);
    // 좌우 기둥 (아슐라 면 + 모서리 대리석 몰딩 + 금장 띠)
    for (const sx of [-1, 1]) {
      K.box('fireStone', pierW, 1.24, d - 0.06, sx * (w / 2 - pierW / 2), 0.72, 0);
      K.box('trimStone', 0.1, 1.24, 0.1, sx * (w / 2 - 0.05), 0.72, (d - 0.06) / 2 - 0.02);
      K.box('trimStone', pierW + 0.04, 0.1, d, sx * (w / 2 - pierW / 2), 0.05, 0.02);
      K.box('gold', 0.035, 1.1, 0.035, sx * (w / 2 - 0.05), 0.7, (d - 0.06) / 2 + 0.035);
      K.box('trimStone', pierW + 0.08, 0.12, d + 0.02, sx * (w / 2 - pierW / 2), 1.30, 0.01);
      // 화구 안쪽 철판 (그을음 차폐)
      K.box('iron', 0.02, 1.16, d - 0.34, sx * (openW / 2 - 0.01), 0.72, -0.06);
    }
    // 상인방(프리즈) + 대리석 장식 띠
    const lintelY0 = 1.36, lintelH = 0.40;
    K.box('fireStone', w, lintelH, d - 0.06, 0, lintelY0 + lintelH / 2, 0);
    K.box('trimStone', w + 0.04, 0.07, d - 0.02, 0, lintelY0 + lintelH - 0.035, 0.01);
    // 맨틀 선반 (대리석 + 금장 앞 띠) + 받침 코르벨 2
    K.box('trimStone', w + 0.16, 0.11, d + 0.10, 0, 1.78 + 0.055, 0.03);
    K.box('gold', w + 0.17, 0.022, d + 0.11, 0, 1.79, 0.03);
    for (const sx of [-1, 1]) K.box('trimStone', 0.12, 0.16, d - 0.06, sx * (w / 2 - 0.16), 1.78 - 0.08 - 0.08 + 0.08, 0.02);
    // 상부 굴뚝 몸체 + 금장 상단 띠
    const overH = h - 1.89;
    K.box('fireStone', w - 0.34, overH, d - 0.2, 0, 1.89 + overH / 2, -0.04);
    K.box('gold', w - 0.32, 0.025, d - 0.18, 0, h - 0.0125, -0.04);
    // 프리즈 문장 판 (대리석 테 + 금장 판 + 3 다이아 문장)
    const fz = (d - 0.06) / 2;
    K.box('trimStone', 0.78, 0.36, 0.03, 0, lintelY0 + lintelH / 2 - 0.02, fz + 0.012);
    K.box('gold', 0.66, 0.25, 0.025, 0, lintelY0 + lintelH / 2 - 0.02, fz + 0.026);
    K.add('fireStone', boxG(0.5, 0.17, 0.02, 1), 0, lintelY0 + lintelH / 2 - 0.02, fz + 0.036, 0, 0, 0);
    K.add('gold', boxG(0.13, 0.13, 0.02, 1), 0, lintelY0 + lintelH / 2 - 0.02, fz + 0.05, 0, 0, Math.PI / 4);
    for (const sx of [-1, 1]) K.add('gold', boxG(0.065, 0.065, 0.02, 1), sx * 0.17, lintelY0 + lintelH / 2 - 0.02, fz + 0.05, 0, 0, Math.PI / 4);
    // 화구 내부 — 철제 후벽 · 불씨 · 장작
    K.box('iron', openW, 1.18, 0.05, 0, 0.72, -d / 2 + 0.2);
    K.box('ember', openW * 0.72, 0.05, (d - 0.3) * 0.66, 0, 0.115, -0.02);
    K.box('emberHot', openW * 0.3, 0.07, (d - 0.3) * 0.2, 0, 0.16, -0.02);
    for (const [lx, lz, la] of [[-0.16, -0.02, 0.5], [0.16, 0.02, -0.6], [0.0, 0.06, 0.15]]) K.add('oak', cylG(0.05, 0.055, 0.42, 8, 0.8), lx, 0.14, lz, 0, la, Math.PI / 2);
    K.glow = [0, 0.42, 0.02, true];
  },

  /* ── 중세 양모 러그 — b32-ci-woven-wool-rug (4개 방 · 얇은 직조 평면 y=0.003) ── */
  woolRug(K, w, h, d) {
    const t = 0.012, lift = 0.003;
    K.box('rugEdge', w, t, d, 0, lift + t / 2, 0);
    K.add('woolRug', new THREE.PlaneGeometry(w - 0.02, d - 0.02), 0, lift + t + 0.0006, 0, -Math.PI / 2, 0, 0);
    for (const sx of [-1, 1]) K.box('fringe', 0.055, 0.004, d - 0.06, sx * (w / 2 - 0.028), lift + t + 0.0004, 0);
  },

  /* ── 왕실 카펫 러너 — b33-nb-royal-carpet-runner (귀족 저택 · 로열 블루 + 금장 테두리) ── */
  royalRunner(K, w, h, d) {
    const t = 0.012, lift = 0.003;
    K.box('rugEdge', w, t, d, 0, lift + t / 2, 0);
    K.add('royalRug', new THREE.PlaneGeometry(w - 0.02, d - 0.02), 0, lift + t + 0.0006, 0, -Math.PI / 2, 0, 0);
    for (const sz of [-1, 1]) K.box('fringe', w - 0.06, 0.004, 0.055, 0, lift + t + 0.0004, sz * (d / 2 - 0.028));
  },

  /* ── 벽걸이 태피스트리 — b32 버건디(3장) · b33 로열 블루(2장) : 걸이봉 + 주름 천 + 프린지 ── */
  tapestry(K, w, h, d, p, ctx, A) {
    const clothMat = (A.variant === 'blue') ? 'tapestryBlue' : 'tapestryBurgundy';
    const gap = ctx.wallGap, zCloth = -gap + 0.06, hc = h - 0.12;
    const g = new THREE.PlaneGeometry(w, hc, 18, 8);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / w + 0.5, v = pos.getY(i) / hc + 0.5;
      pos.setZ(i, 0.024 * Math.sin(u * Math.PI * 5) * (0.5 + 0.5 * v));
    }
    g.computeVertexNormals();
    K.add(clothMat, g, 0, hc / 2, zCloth);
    K.cyl('gold', 0.026, 0.026, w + 0.26, 0, h - 0.055, zCloth + 0.03, 0, 0, Math.PI / 2, 10);
    for (const sx of [-1, 1]) K.sphere('gold', 0.045, sx * (w / 2 + 0.14), h - 0.055, zCloth + 0.03, 10);
    for (let k = 0; k < 5; k++) { const x = -w / 2 + 0.06 + k * (w - 0.12) / 4; K.torus('gold', 0.038, 0.011, x, h - 0.055, zCloth + 0.03, 0, Math.PI / 2, 0, Math.PI * 2, 10); }
    K.box(clothMat, w, 0.07, 0.02, 0, h - 0.085, zCloth);
    K.box('fringe', w, 0.05, 0.014, 0, 0.025, zCloth + 0.006);
    for (const sx of [-1, 1]) K.box('iron', 0.025, 0.025, 0.06, sx * (w / 2 + 0.05), h - 0.055, -gap + 0.03);
  },

  /* ── 주석 접시 찬장 — b34-ps-pewter-cupboard (농가) ── */
  pewterCupboard(K, w, h, d) {
    const plinth = 0.1, midY = 0.92;
    K.box('oak', w - 0.04, plinth, d - 0.02, 0, plinth / 2, 0);
    K.box('oakOil', w, midY - plinth - 0.05, d, 0, plinth + (midY - plinth - 0.05) / 2, 0);
    K.box('oakOil', w + 0.03, 0.05, d + 0.03, 0, midY - 0.025, 0);
    const doorH = midY - plinth - 0.16, doorY = plinth + doorH / 2 + 0.03;
    for (const sx of [-1, 1]) {
      const dw = w / 2 - 0.09, dx = sx * (dw / 2 + 0.018);
      K.box('oakOil', dw, doorH, 0.04, dx, doorY, d / 2 + 0.02);
      K.box('oak', dw - 0.12, doorH - 0.12, 0.022, dx, doorY, d / 2 + 0.05);
      K.add('brass', boxG(0.065, 0.065, 0.02, 1), dx - sx * (dw / 2 - 0.08), doorY, d / 2 + 0.068, 0, 0, Math.PI / 4);
    }
    const upY0 = midY, upH = h - upY0;
    K.box('oakOil', w, upH, 0.05, 0, upY0 + upH / 2, -d / 2 + 0.035);
    for (const sx of [-1, 1]) K.box('oakOil', 0.06, upH, d - 0.04, sx * (w / 2 - 0.03), upY0 + upH / 2, 0);
    K.box('oakOil', w + 0.06, 0.07, d + 0.04, 0, h - 0.035, 0);
    K.box('gold', w + 0.065, 0.016, d + 0.045, 0, h - 0.075, 0);
    const shelfYs = [upY0 + 0.2, upY0 + 0.4];
    for (const sy of shelfYs) {
      K.box('oak', w - 0.12, 0.04, d - 0.1, 0, sy, 0);
      for (let k = 0; k < 5; k++) {
        const px = -w / 2 + 0.22 + k * ((w - 0.44) / 4);
        K.cyl(k % 2 ? 'pewter' : 'ceramic', 0.095, 0.095, 0.016, px, sy + 0.02 + 0.095, -d / 2 + 0.12, Math.PI / 2, 0, 0, 12);
      }
      K.cyl('pewter', 0.05, 0.065, 0.16, -w / 2 + 0.36, sy + 0.02 + 0.08, d / 2 - 0.16, 0, 0, 0, 10);
    }
    for (let k = 0; k < 3; k++) { const px = -w / 2 + 0.3 + k * 0.3; K.cyl('pewter', 0.1, 0.1, 0.016, px, midY + 0.1, -d / 2 + 0.12, Math.PI / 2, 0, 0, 12); }
    K.cyl('pewter', 0.07, 0.09, 0.2, w / 2 - 0.34, midY + 0.1, 0.02, 0, 0, 0, 12);
    K.cyl('pewter', 0.045, 0.06, 0.08, w / 2 - 0.34, midY + 0.24, 0.02, 0, 0, 0, 12);
  },

  /* ── 짚 매트리스 — b34-ps-straw-bed-pallet (농가) ── */
  strawPallet(K, w, h, d) {
    const base = 0.02, t = 0.16;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box('oak', 0.07, base, 0.07, sx * (w / 2 - 0.06), base / 2, sz * (d / 2 - 0.06));
    K.box('straw', w, t, d, 0, base + t / 2, 0);
    K.box('straw', w - 0.07, 0.05, d - 0.07, 0, base + t + 0.025, 0);
    // 밧줄 결속 띠 3겹
    for (const px of [-w * 0.3, 0, w * 0.3]) K.box('oak', 0.03, 0.016, d + 0.008, px, base + t + 0.054, 0);
    // 발치 접은 모직 담요 + 머리맡 린넨 베개
    K.box('fabricRed', w - 0.12, 0.07, 0.44, 0, base + t + 0.05 + 0.035, d / 2 - 0.3);
    K.box('linen', w - 0.14, 0.012, 0.06, 0, base + t + 0.05 + 0.074, d / 2 - 0.3 - 0.16);
    K.add('linen', boxG(w - 0.3, 0.085, 0.34, 0.9), 0, base + t + 0.052 + 0.04, -d / 2 + 0.28, -0.07, 0, 0);
  },

  /* ── 통나무 긴 벤치 — b34-ps-wooden-form-bench (농가) ── */
  formBench(K, w, h, d) {
    const topT = 0.11;
    K.box('oakOil', w, topT, d, 0, h - topT / 2, 0);
    for (const sx of [-1, 1]) {
      K.box('oak', 0.1, h - topT, d - 0.1, sx * (w / 2 - 0.14), (h - topT) / 2, 0);
      K.box('oak', 0.14, 0.03, d - 0.06, sx * (w / 2 - 0.14), 0.015, 0);
    }
    K.box('oak', w - 0.34, 0.07, 0.08, 0, 0.16, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.cyl('oak', 0.02, 0.02, 0.012, sx * (w / 2 - 0.14), 0.3, sz * (d / 2 - 0.16), Math.PI / 2, 0, 0, 8);
  }
};

export function createArdenInterior(roomId, opts = {}) {
  const S = INTERIOR_ROOMS[roomId];
  if (!S) throw new Error('unknown interior room: ' + roomId);
  const group = new THREE.Group(); group.name = 'ArdenInterior_' + roomId;
  const ownedTextures = [];
  const glbCache = new Map();           // assetKey -> gltf.scene (원본 — 클론 배치)
  const stats = {
    module: MODULE_ID, version: MODULE_VERSION, room: roomId, roomName: S.name, tab: S.tab,
    tris: 0, perKey: {}, glbTris: 0, glbInstances: 0, glbLoaded: [], glbFailed: {}, glbOnlyOnce: [],
    archTris: 0, glbs: 0, placements: 0, colliders: 0,
    windows: 0, doors: 0, beams: 0, pilasters: 0, shields: 0, lights: 0, glows: 0,
    floorKind: S.floorKind, wallKind: S.wallKind, ceilKind: S.ceilKind,
    texVramMB: 0
  };
  let disposed = false, loadGen = 0, sceneDisposed = false;

  /* ── 5.1 텍스처·머티리얼 ── */
  const tex = {};
  function own(t) { ownedTextures.push(t); return t; }
  const FLOOR_TILE = { earth: 3.4, plank: 2.6, tile: 2.0, marble: 2.6 };
  if (S.floorKind === 'earth') tex.floor = own(makeEarthTex(33));
  else if (S.floorKind === 'plank') tex.floor = own(makePlankTex(21));
  else if (S.floorKind === 'tile') tex.floor = own(makeTileTex(45));
  else tex.floor = own(makeMarbleTex(57));
  if (S.wallKind === 'daub') tex.wall = own(makeDaubTex(81));
  else if (S.wallKind === 'ashlar') tex.wall = own(makeAshlarTex(69));
  else tex.wall = own(makePlasterTex(93));
  tex.wainscot = own(makeWainscotTex(105));
  if (S.ceilKind === 'thatch') tex.ceiling = own(makeThatchTex(117));
  else tex.ceiling = own(makePlasterTex(123));
  tex.oak = own(makeOakTex(7));
  tex.stone = own(makeStoneTex(129));
  tex.sky = own(makeSkyTex(141));
  tex.glow = own(makeGlowTex());
  tex.shield = own(makeShieldAtlas());
  const texLazy = {};
  const texOnce = (key, fn) => texLazy[key] || (texLazy[key] = own(fn()));

  const mats = {};
  if (S.floorKind === 'marble') {
    mats.floor = new THREE.MeshPhysicalMaterial({ name: 'int_floor_' + S.floorKind, map: tex.floor, roughness: 0.2, metalness: 0.02, clearcoat: 0.38, clearcoatRoughness: 0.22, envMapIntensity: 0.6 });
  } else {
    const fr = { earth: 0.96, plank: 0.62, tile: 0.55 }[S.floorKind];
    mats.floor = new THREE.MeshStandardMaterial({ name: 'int_floor_' + S.floorKind, map: tex.floor, roughness: fr, metalness: 0.0, envMapIntensity: 0.35 });
  }
  mats.wall = new THREE.MeshStandardMaterial({ name: 'int_wall_' + S.wallKind, map: tex.wall, roughness: S.wallKind === 'ashlar' ? 0.78 : 0.92, metalness: 0.0, envMapIntensity: 0.32 });
  mats.wainscot = new THREE.MeshStandardMaterial({ name: 'int_wainscot', map: tex.wainscot, roughness: 0.72, metalness: 0.0, envMapIntensity: 0.3 });
  mats.ceiling = new THREE.MeshStandardMaterial({ name: 'int_ceiling_' + S.ceilKind, map: tex.ceiling, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.2 });
  mats.oak = new THREE.MeshStandardMaterial({ name: 'int_beam_oak', map: tex.oak, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.3 });
  mats.oakLight = new THREE.MeshPhysicalMaterial({ name: 'int_furniture_oak', map: tex.oak, color: 0xf2e2cc, roughness: 0.52, metalness: 0.0, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.5 });
  mats.stone = new THREE.MeshStandardMaterial({ name: 'int_stone', map: tex.stone, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.25 });
  mats.trimStone = new THREE.MeshStandardMaterial({ name: 'int_trim_stone', color: 0xd8d0c0, roughness: 0.72, metalness: 0.0, envMapIntensity: 0.35 });
  mats.iron = new THREE.MeshStandardMaterial({ name: 'int_iron', color: 0x7d838b, roughness: 0.46, metalness: 1.0, envMapIntensity: 0.85 });
  mats.gold = new THREE.MeshStandardMaterial({ name: 'int_gold', color: 0xffe29b, roughness: 0.24, metalness: 1.0, envMapIntensity: 0.9 });
  mats.sky = new THREE.MeshBasicMaterial({ name: 'int_sky_window', map: tex.sky, toneMapped: false, fog: false });
  mats.shield = new THREE.MeshStandardMaterial({ name: 'int_shield_atlas', map: tex.shield, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.62, metalness: 0.1, envMapIntensity: 0.4 });
  mats.paper = new THREE.MeshStandardMaterial({ name: 'int_paper', color: 0xe6dac0, roughness: 0.9, metalness: 0.0 });
  mats.bread = new THREE.MeshStandardMaterial({ name: 'int_bread', color: 0xb07a3c, roughness: 0.88, metalness: 0.0 });
  mats.ceramic = new THREE.MeshStandardMaterial({ name: 'int_ceramic', color: 0x9c5f3c, roughness: 0.55, metalness: 0.0 });
  mats.fabricGreen = new THREE.MeshStandardMaterial({ name: 'int_fabric_green', color: 0x34432f, roughness: 0.94, metalness: 0.0 });
  mats.fabricRed = new THREE.MeshStandardMaterial({ name: 'int_fabric_red', color: 0x5d2226, roughness: 0.94, metalness: 0.0 });
  mats.ember = new THREE.MeshBasicMaterial({ name: 'int_ember', color: 0xf06a22, toneMapped: false });
  mats.emberHot = new THREE.MeshBasicMaterial({ name: 'int_ember_hot', color: 0xffa53c, toneMapped: false });
  mats.glow = new THREE.PointsMaterial({ name: 'int_glow_points', map: tex.glow, color: 0xffb066, size: 0.7, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  mats.glowBig = new THREE.PointsMaterial({ name: 'int_glow_points_big', map: tex.glow, color: 0xff9a4a, size: 2.0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  mats.glow._base = 0.75; mats.glowBig._base = 0.55;

  /* ── 2차 다크엔진 재질 (notes/darkengine-pbr-material-study.md 수치표 · NoColorSpace roughness/normal) ── */
  const weaveN = () => texOnce('weaveN', () => makeWeaveNormalTex(128));
  const weaveR = () => texOnce('weaveR', () => makeWeaveRoughTex(128));
  mats.oakOil = new THREE.MeshPhysicalMaterial({ name: 'de_oak_oil', map: tex.oak, color: 0xfff2e2, roughness: 0.5, metalness: 0.0, clearcoat: 0.62, clearcoatRoughness: 0.18, envMapIntensity: 0.55 });
  mats.marbleTop = new THREE.MeshPhysicalMaterial({ name: 'de_marble_top', map: texOnce('marbleTop', () => makeMarbleTopTex(61)), roughness: 0.24, metalness: 0.0, clearcoat: 0.25, clearcoatRoughness: 0.2, ior: 1.5, envMapIntensity: 0.7 });
  mats.linen = new THREE.MeshPhysicalMaterial({ name: 'de_linen', color: 0xe6dcc4, roughness: 0.9, metalness: 0.0, sheen: 0.6, sheenRoughness: 0.8, sheenColor: 0xfff6e2, normalMap: weaveN(), normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: weaveR(), envMapIntensity: 0.25 });
  mats.velvetBlue = new THREE.MeshPhysicalMaterial({ name: 'de_velvet_royal_blue', color: 0x13234a, roughness: 0.9, metalness: 0.0, sheen: 1.0, sheenRoughness: 0.42, sheenColor: 0x5f7fd0, normalMap: weaveN(), normalScale: new THREE.Vector2(0.25, 0.25), roughnessMap: weaveR(), envMapIntensity: 0.25 });
  mats.velvetBurgundy = new THREE.MeshPhysicalMaterial({ name: 'de_velvet_burgundy', color: 0x4a1018, roughness: 0.9, metalness: 0.0, sheen: 1.0, sheenRoughness: 0.42, sheenColor: 0x8f3946, normalMap: weaveN(), normalScale: new THREE.Vector2(0.25, 0.25), roughnessMap: weaveR(), envMapIntensity: 0.25 });
  mats.velvetGreen = new THREE.MeshPhysicalMaterial({ name: 'de_velvet_green', color: 0x263321, roughness: 0.9, metalness: 0.0, sheen: 1.0, sheenRoughness: 0.42, sheenColor: 0x5f7d55, normalMap: weaveN(), normalScale: new THREE.Vector2(0.25, 0.25), roughnessMap: weaveR(), envMapIntensity: 0.25 });
  mats.woolRug = new THREE.MeshPhysicalMaterial({ name: 'de_wool_rug', map: texOnce('woolRug', () => makeWoolRugTex()), roughness: 0.9, metalness: 0.0, sheen: 0.62, sheenRoughness: 0.78, sheenColor: 0xffe8c8, normalMap: weaveN(), normalScale: new THREE.Vector2(0.3, 0.3), roughnessMap: weaveR(), envMapIntensity: 0.2 });
  mats.royalRug = new THREE.MeshPhysicalMaterial({ name: 'de_royal_runner', map: texOnce('royalRunner', () => makeRoyalRunnerTex()), roughness: 0.86, metalness: 0.0, sheen: 0.66, sheenRoughness: 0.74, sheenColor: 0xbcd0ff, normalMap: weaveN(), normalScale: new THREE.Vector2(0.3, 0.3), roughnessMap: weaveR(), envMapIntensity: 0.22 });
  mats.rugEdge = new THREE.MeshStandardMaterial({ name: 'de_rug_edge', color: 0x2a1a14, roughness: 0.9, metalness: 0.0 });
  mats.fringe = new THREE.MeshStandardMaterial({ name: 'de_fringe', color: 0xd8c79a, roughness: 0.88, metalness: 0.0 });
  mats.tapestryBlue = new THREE.MeshPhysicalMaterial({ name: 'de_tapestry_blue', map: texOnce('tapBlue', () => makeTapestryBlueTex()), roughness: 0.88, metalness: 0.0, sheen: 0.6, sheenRoughness: 0.78, sheenColor: 0xbfd0f5, side: THREE.DoubleSide, normalMap: weaveN(), normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: 0.2 });
  mats.tapestryBurgundy = new THREE.MeshPhysicalMaterial({ name: 'de_tapestry_burgundy', map: texOnce('tapBurg', () => makeTapestryBurgundyTex()), roughness: 0.88, metalness: 0.0, sheen: 0.6, sheenRoughness: 0.78, sheenColor: 0xe0b3b0, side: THREE.DoubleSide, normalMap: weaveN(), normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: 0.2 });
  mats.straw = new THREE.MeshStandardMaterial({ name: 'de_straw', map: texOnce('straw', () => makeStrawTex(133)), roughness: 0.9, metalness: 0.0, envMapIntensity: 0.2 });
  mats.leather = new THREE.MeshPhysicalMaterial({ name: 'de_leather', color: 0x4b3323, roughness: 0.64, metalness: 0.0, clearcoat: 0.08, clearcoatRoughness: 0.5, envMapIntensity: 0.35 });
  mats.brass = new THREE.MeshStandardMaterial({ name: 'de_brass', color: 0xd6b97b, roughness: 0.32, metalness: 1.0, envMapIntensity: 0.9 });
  mats.fireStone = new THREE.MeshStandardMaterial({ name: 'de_fire_stone', map: (S.wallKind === 'ashlar' ? tex.wall : tex.stone), color: 0xaaa397, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.22 });
  mats.pewter = new THREE.MeshStandardMaterial({ name: 'de_pewter', color: 0xa9aeb2, roughness: 0.42, metalness: 1.0, envMapIntensity: 0.85 });

  /* ── DarkEngine 터치업 엔진 v1.1 연동 — 재질 분류(pbrKind) 명시로 이름 기반 오분류 차단 ──
     · int_trim_stone 은 이름에 'trim' 이 있어 금장(gold)으로 오분류 → stone_ashlar 명시
     · int_furniture_oak · de_oak_oil 은 'oak' 로 생 오크(oak_raw, roughness 0.68~0.88)로 분류되어 튜닝값 0.52·clearcoat 0.62 가 깎임 → oak_oiled
     나머지도 실제 소재 규칙을 명시(대리석·회반죽·벨벳·린넨/러그/태피스트리·가죽·놋쇠·철·금·주석·화덕 석재). */
  const PBR_KIND = {
    trimStone: 'stone_ashlar', stone: 'stone_ashlar', fireStone: 'stone_ashlar',
    oakLight: 'oak_oiled', oakOil: 'oak_oiled',
    marbleTop: 'marble', floor: S.floorKind === 'marble' ? 'marble' : null,
    wall: S.wallKind === 'ashlar' ? 'stone_ashlar' : (S.wallKind === 'daub' || S.wallKind === 'plaster' ? 'plaster' : null),
    ceiling: S.ceilKind === 'plaster' ? 'plaster' : null,
    linen: 'linen_wool', woolRug: 'linen_wool', royalRug: 'linen_wool', tapestryBlue: 'linen_wool', tapestryBurgundy: 'linen_wool',
    velvetBlue: 'velvet', velvetBurgundy: 'velvet', velvetGreen: 'velvet',
    leather: 'leather', brass: 'brass', iron: 'iron', gold: 'gold', pewter: 'iron'
  };
  for (const k of Object.keys(PBR_KIND)) {
    if (!PBR_KIND[k] || !mats[k]) continue;
    mats[k].userData = Object.assign({}, mats[k].userData || {}, { pbrKind: PBR_KIND[k] });
  }

  const batch = new GeoBatch();
  const hw = S.w / 2, hd = S.d / 2, H = S.h;

  /* ── 5.2 방 껍데기 (바닥 · 벽 · 천장 · 웨인스코팅 · 들보) ── */
  {
    const ft = FLOOR_TILE[S.floorKind] || 2.6;
    batch.add('floor', planeUV(S.w, S.d, S.w / ft, S.d / ft), 0, 0, 0, -Math.PI / 2, 0, 0);
    batch.add('ceiling', planeUV(S.w, S.d, S.w / 2.6, S.d / 2.6), 0, H, 0, Math.PI / 2, 0, 0);
    const wt = S.wallKind === 'ashlar' ? 2.4 : 2.2;
    batch.add('wall', planeUV(S.w, H, S.w / wt, H / wt), 0, H / 2, -hd);
    batch.add('wall', planeUV(S.w, H, S.w / wt, H / wt), 0, H / 2, hd, 0, Math.PI, 0);
    batch.add('wall', planeUV(S.d, H, S.d / wt, H / wt), -hw, H / 2, 0, 0, Math.PI / 2, 0);
    batch.add('wall', planeUV(S.d, H, S.d / wt, H / wt), hw, H / 2, 0, 0, -Math.PI / 2, 0);

    // 하단 웨인스코팅 + 상단 걸레받이/레일
    if (S.wainscotH > 0) {
      const wh = S.wainscotH, off = 0.022;
      batch.add('wainscot', planeUV(S.w, wh, S.w / 1.25, 1), 0, wh / 2, -hd + off);
      batch.add('wainscot', planeUV(S.w, wh, S.w / 1.25, 1), 0, wh / 2, hd - off, 0, Math.PI, 0);
      batch.add('wainscot', planeUV(S.d, wh, S.d / 1.25, 1), -hw + off, wh / 2, 0, 0, Math.PI / 2, 0);
      batch.add('wainscot', planeUV(S.d, wh, S.d / 1.25, 1), hw - off, wh / 2, 0, 0, -Math.PI / 2, 0);
      // 레일(상단 몰딩) + 걸레받이 — 목재 띠 4면
      for (const [x, z, w, d] of [[0, -hd + 0.035, S.w, 0.07], [0, hd - 0.035, S.w, 0.07], [-hw + 0.035, 0, 0.07, S.d], [hw - 0.035, 0, 0.07, S.d]]) {
        batch.add('oak', boxG(w, 0.07, d, 0.6), x, wh + 0.03, z);
        batch.add('oak', boxG(w, 0.14, d, 0.6), x, 0.07, z);
      }
    }

    // 천장 들보
    if (S.beamAxis === 'z' || S.beamAxis === 'both') {
      const bw = S.heavy ? 1.0 : 0.85, bh = S.heavy ? 1.0 : 0.72;
      const xs = S.beamXs || [-2.5, 0, 2.5];
      for (const bx of xs) { batch.add('oak', boxG(0.2 * bw, 0.24 * bh, S.d - 0.1, 0.5), bx, H - 0.12 * bh, 0); stats.beams += 1; }
      // 벽 상단 플레이트
      for (const [x, z, w, d] of [[0, -hd + 0.09, S.w, 0.18], [0, hd - 0.09, S.w, 0.18], [-hw + 0.09, 0, 0.18, S.d], [hw - 0.09, 0, 0.18, S.d]]) {
        batch.add('oak', boxG(w, 0.2, d, 0.5), x, H - 0.14, z);
      }
    }
    if (S.beamAxis === 'both') {
      for (const bz of (S.beamZs || [])) { batch.add('oak', boxG(S.w - 0.1, 0.22, 0.2, 0.5), 0, H - 0.32, bz); stats.beams += 1; }
      // 들보 금장 띠
      for (const bx of (S.beamXs || [])) batch.add('gold', boxG(0.05, 0.025, S.d - 0.3, 0.5), bx, H - 0.262, 0);
    }

    // 농가 노출 통나무 골조 (기둥 + 상부 보 + 대각 버팀대)
    if (S.wallKind === 'daub') {
      const postW = 0.17;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) batch.add('oak', boxG(postW, H, postW, 0.6), sx * (hw - 0.1), H / 2, sz * (hd - 0.1));
      for (const px of [-1.1, 1.1]) { batch.add('oak', boxG(postW, H, postW, 0.6), px, H / 2, -hd + 0.1); batch.add('oak', boxG(postW, H, postW, 0.6), px, H / 2, hd - 0.1); }
      for (const pz of [-1.5, 1.5]) { batch.add('oak', boxG(postW, H, postW, 0.6), -hw + 0.1, H / 2, pz); batch.add('oak', boxG(postW, H, postW, 0.6), hw - 0.1, H / 2, pz); }
      // 상부 가로 보
      batch.add('oak', boxG(S.w - 0.1, 0.2, 0.18, 0.6), 0, H - 0.3, -hd + 0.1);
      batch.add('oak', boxG(S.w - 0.1, 0.2, 0.18, 0.6), 0, H - 0.3, hd - 0.1);
      batch.add('oak', boxG(0.18, 0.2, S.d - 0.1, 0.6), -hw + 0.1, H - 0.3, 0);
      batch.add('oak', boxG(0.18, 0.2, S.d - 0.1, 0.6), hw - 0.1, H - 0.3, 0);
      // 대각 버팀대
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        batch.add('oak', boxG(0.11, 0.9, 0.11, 0.6), sx * (hw - 0.72), H - 0.85, sz * (hd - 0.11), 0, 0, sx * 0.72);
      }
    }
  }

  /* ── 5.3 문 · 창문 ── */
  function addDoorLocal(d) {
    const M = trsM(0, 0, hd - 0.03, 0, Math.PI, 0); // 정면 벽 안쪽(+Z벽) → 방 안(−Z)을 향함
    const w = d.w, h = d.h, t = 0.07;
    const panels = d.double ? [[-w / 4, w / 2 - 0.03], [w / 4, w / 2 - 0.03]] : [[0, w]];
    for (const [px, pw] of panels) {
      const g = boxG(pw, h, t, 0.6); g.applyMatrix4(trsM(px, h / 2, 0.03, 0, 0, 0)); batch.addM('oakLight', g, M);
      for (const sy of [0.28, 0.62, 0.84]) {
        const s = boxG(pw + 0.04, 0.085, t + 0.03, 0.6); s.applyMatrix4(trsM(px, h * sy, 0.03, 0, 0, 0)); batch.addM('iron', s, M);
      }
      const rg = new THREE.TorusGeometry(0.085, 0.02, 6, 14); rg.applyMatrix4(trsM(px + (d.double ? (px < 0 ? 0.16 : -0.16) : 0.28), h * 0.46, 0.085, 0, 0, 0)); batch.addM('iron', rg, M);
    }
    // 문틀
    const fr = boxG(w + 0.26, 0.16, 0.14, 0.5); fr.applyMatrix4(trsM(0, h + 0.08, 0.05, 0, 0, 0)); batch.addM(S.wallKind === 'ashlar' ? 'trimStone' : 'oak', fr, M);
    for (const sx of [-1, 1]) { const s = boxG(0.13, h + 0.16, 0.14, 0.5); s.applyMatrix4(trsM(sx * (w / 2 + 0.065), (h + 0.16) / 2, 0.05, 0, 0, 0)); batch.addM(S.wallKind === 'ashlar' ? 'trimStone' : 'oak', s, M); }
    if (S.wallKind === 'ashlar') { const cap = boxG(w + 0.5, 0.12, 0.22, 0.5); cap.applyMatrix4(trsM(0, h + 0.24, 0.06, 0, 0, 0)); batch.addM('gold', cap, M); }
    stats.doors += 1;
  }
  function addWindowLocal(wdef) {
    const { wall, at, bottom, w, h, style } = wdef;
    let px = 0, pz = 0, ry = 0;
    if (wall === 'back') { px = at; pz = -hd + 0.035; ry = 0; }
    else if (wall === 'front') { px = at; pz = hd - 0.035; ry = Math.PI; }
    else if (wall === 'left') { px = -hw + 0.035; pz = at; ry = Math.PI / 2; }
    else { px = hw - 0.035; pz = at; ry = -Math.PI / 2; }
    const M = trsM(px, bottom + h / 2, pz, 0, ry, 0);
    const cy = 0;
    if (style === 'arch') {
      const rise = w * 0.62;
      // 외곽 석재 아치 몰딩
      const outer = archPanelG(w + 0.3, h + 0.22, rise + 0.06); outer.applyMatrix4(trsM(0, -h / 2 - 0.11, -0.015, 0, 0, 0)); batch.addM('trimStone', outer, M);
      // 유리(하늘)
      const sky = archPanelG(w, h, rise); sky.translate(0, -h / 2, 0.02); batch.addM('sky', sky, M);
      // 멀리언·트랜섬·고딕 트레이서리
      const springY = -h / 2 + (h - rise);
      for (const mx of [-w * 0.2, w * 0.2]) { const b = boxG(0.045, h - rise, 0.05, 1); b.applyMatrix4(trsM(mx, (springY - h / 2) / 2 + 0.0, 0.05, 0, 0, 0)); batch.addM(S.wallKind === 'ashlar' ? 'iron' : 'iron', b, M); }
      const tr = boxG(w, 0.055, 0.055, 1); tr.applyMatrix4(trsM(0, springY, 0.05, 0, 0, 0)); batch.addM('iron', tr, M);
      const ring = new THREE.TorusGeometry(w * 0.15, 0.022, 6, 16); ring.applyMatrix4(trsM(0, springY + rise * 0.42, 0.05, 0, 0, 0)); batch.addM('iron', ring, M);
      // 창턱
      const sill = boxG(w + 0.34, 0.1, 0.2, 0.5); sill.applyMatrix4(trsM(0, -h / 2 - 0.05, 0.08, 0, 0, 0)); batch.addM('trimStone', sill, M);
    } else if (style === 'shutter') {
      // 유리 없는 농가 — 나무 셔터 반열림 + 밝은 바깥빛 슬릿
      const sky = new THREE.PlaneGeometry(w, h); sky.translate(0, 0, 0.005); batch.addM('sky', sky, M);
      const sw = w * 0.43;
      for (const sx of [-1, 1]) {
        const sh = boxG(sw, h + 0.02, 0.05, 0.7); sh.applyMatrix4(trsM(sx * (w / 2 - sw / 2 - 0.02), 0, 0.055, 0, sx * -0.12, 0)); batch.addM('oak', sh, M);
        for (const sy of [-0.28, 0.28]) { const l = boxG(sw, 0.05, 0.02, 0.7); l.applyMatrix4(trsM(sx * (w / 2 - sw / 2 - 0.02), sy * h, 0.09, 0, 0, 0)); batch.addM('iron', l, M); }
      }
      for (const [fx, fy, fw, fh] of [[0, h / 2 + 0.05, w + 0.24, 0.11], [0, -h / 2 - 0.05, w + 0.28, 0.1], [-w / 2 - 0.045, 0, 0.11, h + 0.1], [w / 2 + 0.045, 0, 0.11, h + 0.1]]) {
        const b = boxG(fw, fh, 0.13, 0.6); b.applyMatrix4(trsM(fx, fy, 0.055, 0, 0, 0)); batch.addM('oak', b, M);
      }
    } else {
      // 작은 맑은 유리창 + 납선 격자 + 목재 창틀
      const sky = new THREE.PlaneGeometry(w, h); sky.translate(0, 0, 0.005); batch.addM('sky', sky, M);
      const fm = S.wallKind === 'ashlar' ? 'trimStone' : 'oak';
      for (const [fx, fy, fw, fh] of [[0, h / 2 + 0.05, w + 0.22, 0.1], [0, -h / 2 - 0.05, w + 0.28, 0.1], [-w / 2 - 0.045, 0, 0.1, h + 0.1], [w / 2 + 0.045, 0, 0.1, h + 0.1]]) {
        const b = boxG(fw, fh, 0.12, 0.6); b.applyMatrix4(trsM(fx, fy, 0.055, 0, 0, 0)); batch.addM(fm, b, M);
      }
      for (const mx of [-w / 6, w / 6]) { const b = boxG(0.035, h, 0.04, 1); b.applyMatrix4(trsM(mx, 0, 0.04, 0, 0, 0)); batch.addM('iron', b, M); }
      for (const my of [-h / 4, h / 4]) { const b = boxG(w, 0.035, 0.04, 1); b.applyMatrix4(trsM(0, my, 0.04, 0, 0, 0)); batch.addM('iron', b, M); }
    }
    stats.windows += 1;
  }
  for (const wd of (S.windows || [])) addWindowLocal(wd);
  if (S.door) addDoorLocal(S.door);

  /* ── 5.4 방별 절차 가구·소품 (다크엔진 절차 PBR · 배치 GLB 와 겹침 0) ── */
  const colliders = [];
  const addRect = (x, z, hw_, hd_, id) => colliders.push({ type: 'rect', x, z, hw: hw_, hd: hd_, id });
  const addCircle = (x, z, r, id) => colliders.push({ type: 'circle', x, z, r, id });
  const glowPts = { small: [], big: [] };
  const dynLights = [];

  /* 공통 절차 가구 부품 */
  function trestleTable(x, z, len, depth, topY, ry = 0, matKey = 'oakLight', colliderId = 'table') {
    const M = trsM(x, 0, z, 0, ry, 0);
    const top = boxG(len, 0.09, depth, 0.5); top.applyMatrix4(trsM(0, topY - 0.045, 0, 0, 0, 0)); batch.addM(matKey, top, M);
    for (const sx of [-1, 1]) {
      const leg = boxG(0.14, topY - 0.09, depth * 0.86, 0.5); leg.applyMatrix4(trsM(sx * (len / 2 - 0.22), (topY - 0.09) / 2, 0, 0, 0, 0)); batch.addM(matKey, leg, M);
      const foot = boxG(0.22, 0.08, depth * 0.92, 0.5); foot.applyMatrix4(trsM(sx * (len / 2 - 0.22), 0.04, 0, 0, 0, 0)); batch.addM('oak', foot, M);
    }
    const str = boxG(len - 0.5, 0.07, 0.1, 0.5); str.applyMatrix4(trsM(0, topY * 0.42, 0, 0, 0, 0)); batch.addM('oak', str, M);
    if (colliderId) { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)); const dhw = (len / 2) * c + (depth / 2) * s + 0.01, dhd = (len / 2) * s + (depth / 2) * c + 0.01; addRect(x, z, dhw, dhd, colliderId); }
  }
  function simpleBench(x, z, len, depth, topY, ry = 0, id = 'bench', matKey = 'oakLight') {
    const M = trsM(x, 0, z, 0, ry, 0);
    const top = boxG(len, 0.075, depth, 0.5); top.applyMatrix4(trsM(0, topY - 0.0375, 0, 0, 0, 0)); batch.addM(matKey, top, M);
    for (const sx of [-1, 1]) { const leg = boxG(0.1, topY - 0.075, depth * 0.8, 0.5); leg.applyMatrix4(trsM(sx * (len / 2 - 0.16), (topY - 0.075) / 2, 0, 0, 0, 0)); batch.addM('oak', leg, M); }
    addRect(x, z, len / 2 + 0.01, depth / 2 + 0.01, id);
  }
  function mug(x, y, z, s = 1) { batch.add('iron', cylG(0.045 * s, 0.04 * s, 0.12 * s, 10, 0.8), x, y + 0.06 * s, z); }
  function plate(x, y, z, s = 1) { batch.add('ceramic', cylG(0.11 * s, 0.09 * s, 0.025 * s, 14, 0.8), x, y + 0.013 * s, z); }
  function candleStick(x, y, z, h = 0.16) {
    batch.add('iron', cylG(0.035, 0.05, 0.05, 10, 0.8), x, y + 0.025, z);
    batch.add('paper', cylG(0.018, 0.02, h, 8, 1), x, y + 0.05 + h / 2, z);
    glowPts.small.push([x, y + 0.05 + h + 0.03, z]);
  }
  function proceduralHearth(x, z, w, h, depth = 0.38, wallSide = 'back') {
    // 벽난로: 석재 좌우 기둥 + 상단 린텔 + 굴뚝 몸체 + 불구덩이 + 장작
    const M = trsM(x, 0, z, 0, wallSide === 'back' ? 0 : 0, 0);
    const cw = w / 2, oh = Math.min(0.86, h * 0.52), ow = Math.min(0.92, w * 0.44);
    for (const sx of [-1, 1]) { const p = boxG(cw - ow / 2, oh, depth, 0.55); p.applyMatrix4(trsM(sx * (ow / 2 + (cw - ow / 2) / 2), oh / 2, 0, 0, 0, 0)); batch.addM('stone', p, M); }
    const lin = boxG(w, 0.22, depth + 0.06, 0.55); lin.applyMatrix4(trsM(0, oh + 0.11, 0.02, 0, 0, 0)); batch.addM('stone', lin, M);
    const hood = boxG(w * 0.7, h - oh - 0.3, depth * 0.72, 0.55); hood.applyMatrix4(trsM(0, oh + 0.22 + (h - oh - 0.3) / 2, -depth * 0.1, 0, 0, 0)); batch.addM('stone', hood, M);
    const mant = boxG(w + 0.3, 0.11, depth + 0.2, 0.6); mant.applyMatrix4(trsM(0, oh + 0.27, 0.05, 0, 0, 0)); batch.addM('oak', mant, M);
    const back = boxG(ow, oh, 0.06, 0.7); back.applyMatrix4(trsM(0, oh / 2, -depth / 2 + 0.06, 0, 0, 0)); batch.addM('iron', back, M);
    // 불씨 · 장작
    const emb = boxG(ow * 0.8, 0.06, depth * 0.5, 1); emb.applyMatrix4(trsM(0, 0.05, depth * 0.08, 0, 0, 0)); batch.addM('ember', emb, M);
    const hot = boxG(ow * 0.42, 0.14, depth * 0.08, 1); hot.applyMatrix4(trsM(0, 0.15, depth * 0.02, 0, 0, 0)); batch.addM('emberHot', hot, M);
    for (const [lx, lz, la] of [[-0.12, 0.02, 0.5], [0.12, 0.06, -0.6], [0.0, 0.1, 0.1]]) {
      const log = cylG(0.055, 0.06, 0.36, 8, 0.8); log.applyMatrix4(trsM(lx, 0.1, lz, 0, la, Math.PI / 2)); batch.addM('oak', log, M);
    }
    glowPts.big.push([x, 0.45, z + depth * 0.25]);
  }

  const ext = S.id;
  if (ext === 'peasant') {
    // 화덕 돌링 + 흙손질 선반 + 농가 벽 선반
    // (화덕은 ps-01 GLB, 나머지 소품은 절차)
    // 벽 선반 (back wall left? oven·grain 사이 아님 → right wall)
    batch.add('oak', boxG(0.28, 0.05, 1.3, 0.6), hw - 0.16, 1.72, 1.35);
    for (const bz of [1.0, 1.7]) batch.add('oak', boxG(0.24, 0.16, 0.05, 0.6), hw - 0.15, 1.62, bz);
    batch.add('ceramic', cylG(0.1, 0.13, 0.26, 12, 0.8), hw - 0.17, 1.88, 1.05);
    batch.add('ceramic', cylG(0.12, 0.09, 0.2, 12, 0.8), hw - 0.17, 1.85, 1.55);
  }
  if (ext === 'commoner') {
    // 참나무 트레슬 식탁 + 벽난로 + 선반
    trestleTable(1.35, 0.45, 1.95, 0.85, 0.78, 0, 'oakLight', 'table');
    // 작은 석제 벽난로 (back wall right)
    proceduralHearth(2.55, -hd + 0.19, 1.4, 1.9, 0.36);
    addRect(2.55, -hd + 0.19, 0.72, 0.2, 'fireplace');
    // 벽 선반 (left wall 위? 장롱 위) — 문 옆 걸이 선반
    batch.add('oak', boxG(0.26, 0.05, 1.1, 0.6), -hw + 0.15, 1.85, 2.3);
    for (const bz of [1.9, 2.7]) batch.add('oak', boxG(0.22, 0.15, 0.05, 0.6), -hw + 0.14, 1.75, bz);
    batch.add('ceramic', cylG(0.09, 0.11, 0.24, 12, 0.8), -hw + 0.16, 1.99, 2.0);
    batch.add('ceramic', cylG(0.1, 0.08, 0.18, 12, 0.8), -hw + 0.16, 1.96, 2.55);
    // 창턱 화분
    plate(1.0, 0.0, -hd + 0.2, 0.6);
    candleStick(1.85, 0.78, 0.2, 0.14);
  }
  if (ext === 'shop') {
    // 왼쪽 벽 진열장(4단) + 빵·항아리·천 롤
    const sx = -hw + 0.17, z0 = -2.9, z1 = -0.3, zc = (z0 + z1) / 2, len = z1 - z0;
    for (const uz of [z0, zc - 0.65, zc + 0.65, z1]) batch.add('oak', boxG(0.32, 2.2, 0.07, 0.6), sx, 1.1, uz);
    for (const sy of [0.5, 0.98, 1.46, 1.94]) {
      batch.add('oak', boxG(0.3, 0.05, len, 0.6), sx, sy, zc);
      // 꼬챙이 상품: 빵·항아리·천 롤
      const rnd = rngFrom(Math.round(sy * 1000) + 7); let z = z0 + 0.22;
      while (z < z1 - 0.18) {
        const kind = rnd();
        if (kind < 0.34) { batch.add('bread', boxG(0.17, 0.1, 0.24, 1.2), sx, sy + 0.075, z); }
        else if (kind < 0.7) { batch.add('ceramic', cylG(0.07 + rnd() * 0.025, 0.08, 0.2 + rnd() * 0.08, 10, 0.9), sx, sy + 0.13, z); }
        else { batch.add(rnd() < 0.5 ? 'fabricRed' : 'fabricGreen', cylG(0.07, 0.07, 0.26, 10, 1), sx, sy + 0.095, z, Math.PI / 2, 0, 0); }
        z += 0.28 + rnd() * 0.14;
      }
    }
    addRect(sx, zc, 0.17, len / 2, 'shelves');
    // 회계 책상 위 장부·양피지·잉크병·촛대
    batch.add('fabricRed', boxG(0.42, 0.055, 0.3, 1.2), -0.55, 1.0075, -0.88, 0, 0.2, 0);
    batch.add('paper', cylG(0.045, 0.045, 0.32, 10, 1), -0.82, 1.025, -0.72, Math.PI / 2, 0.7, 0);
    batch.add('paper', cylG(0.04, 0.04, 0.28, 10, 1), -0.88, 1.02, -0.98, Math.PI / 2, 0.3, 0);
    batch.add('iron', cylG(0.035, 0.045, 0.07, 10, 1), -0.25, 1.015, -1.02);
    candleStick(-0.8, 0.98, -0.9, 0.16);
    // 천장 걸이 저울줄? 생략 — 진열장 위 상품 상자
    batch.add('paper', boxG(0.36, 0.2, 0.28, 1), -hw + 0.2, 2.3, 0.35, 0, 0.2, 0);
  }
  if (ext === 'inn') {
    // 주점 카운터 (왼쪽 벽, z −1.8..1.6)
    const bx = -3.725, bz = -0.1, bl = 3.4, bd = 0.72;
    batch.add('oakLight', boxG(bd + 0.1, 0.09, bl + 0.1, 0.5), bx, 1.005, bz);
    batch.add('oak', boxG(0.08, 0.98, bl, 0.6), bx + bd / 2 - 0.04, 0.49, bz);
    batch.add('oak', boxG(bd, 0.98, 0.08, 0.6), bx, 0.49, bz - bl / 2);
    batch.add('oak', boxG(bd, 0.98, 0.08, 0.6), bx, 0.49, bz + bl / 2);
    for (const pz of [-1.1, -0.1, 0.9]) for (let k = 0; k < 3; k++) batch.add('oak', boxG(bd - 0.08, 0.045, 0.32, 0.8), bx, 0.2 + k * 0.3, pz);
    batch.add('iron', cylG(0.022, 0.022, bl - 0.3, 8, 1), bx + bd / 2 + 0.06, 0.16, bz, Math.PI / 2, 0, 0);
    addRect(bx, bz, bd / 2 + 0.02, bl / 2 + 0.02, 'bar_counter');
    // 카운터 위 잔·주전자 보조
    for (let k = 0; k < 5; k++) mug(bx - 0.05 + (k % 2) * 0.18, 1.05, -1.45 + k * 0.28, 1);
    // 큰 석제 화덕 (back wall 중앙)
    proceduralHearth(0.4, -hd + 0.2, 2.2, 2.8, 0.4);
    addRect(0.4, -hd + 0.2, 1.12, 0.22, 'hearth');
    // 긴 주점 테이블 + 양쪽 벤치
    trestleTable(0.6, 0.9, 2.6, 0.9, 0.79, 0, 'oakLight', 'tavern_table');
    simpleBench(0.6, 0.13, 2.4, 0.32, 0.46, 0, 'bench_n');
    simpleBench(0.6, 1.72, 2.4, 0.32, 0.46, 0, 'bench_s');
    // 테이블 위 잔·접시·촛대
    plate(0.05, 0.79, 0.75, 1.1); mug(0.35, 0.79, 0.65, 1); mug(1.75, 0.79, 1.05, 1); plate(-0.25, 0.79, 1.05, 1.0);
    candleStick(0.05, 0.79, 0.92, 0.15);
    // 벽 선반 (right wall, 창 사이)
    batch.add('oak', boxG(0.26, 0.05, 1.0, 0.6), hw - 0.14, 1.9, -0.1);
    for (const sz of [-0.45, 0.25]) batch.add('oak', boxG(0.22, 0.15, 0.05, 0.6), hw - 0.13, 1.8, sz);
    // 측면 테이블(ps-03) 위 접시
    plate(-2.55, 0.74, 2.15, 1.0);
  }
  if (ext === 'guildhall') {
    // 대형 참나무 길드 테이블 + 양쪽 긴 벤치
    const tx = -0.2, tz = 0.5;
    trestleTable(tx, tz, 3.6, 1.1, 0.79, 0, 'oakLight', 'guild_table');
    simpleBench(tx, -0.42, 3.1, 0.28, 0.46, 0, 'guild_bench_n');
    simpleBench(tx, 1.46, 3.1, 0.28, 0.46, 0, 'guild_bench_s');
    // 테이블 위 은잔·접시·장부·촛대
    for (let k = 0; k < 6; k++) { const gx = -1.5 + k * 0.56; batch.add('gold', cylG(0.055, 0.04, 0.15, 10, 1), gx, 0.79 + 0.075, tz + (k % 2 ? 0.24 : -0.22)); plate(gx + 0.22, 0.79, tz + 0.02, 0.9); }
    batch.add('paper', cylG(0.05, 0.05, 0.5, 10, 1), 0.9, 0.84, 0.48, 0, 0.2, Math.PI / 2);
    batch.add('fabricRed', boxG(0.46, 0.06, 0.32, 1.2), -0.9, 0.82, 0.5, 0, -0.15, 0);
    candleStick(-1.5, 0.79, 0.15, 0.18); candleStick(1.1, 0.79, 0.9, 0.18);
    // 길드장 책상 위 장부·서류
    batch.add('fabricRed', boxG(0.44, 0.06, 0.32, 1.2), 0.05, 1.05, -4.33, 0, 0.1, 0);
    batch.add('paper', cylG(0.05, 0.05, 0.42, 10, 1), -0.35, 1.07, -4.12, 0, 0.4, Math.PI / 2);
    candleStick(-0.95, 1.02, -4.05, 0.16);
    // 벽 방패 4기 (2×2 아틀라스 · 알파 컷아웃)
    const shieldDefs = [
      { wall: 'back', at: -1.55, y: 2.48, tile: 0 }, { wall: 'back', at: 1.55, y: 2.48, tile: 1 },
      { wall: 'left', at: 0.65, y: 2.25, tile: 2 }, { wall: 'right', at: -3.35, y: 2.25, tile: 3 }
    ];
    for (const sd of shieldDefs) {
      const sw = 0.62, sh = 0.84, u0 = (sd.tile % 2) * 0.5, v0 = Math.floor(sd.tile / 2) * 0.5;
      const g = new THREE.PlaneGeometry(sw, sh); const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
      let px, pz, ry;
      if (sd.wall === 'back') { px = sd.at; pz = -hd + 0.045; ry = 0; }
      else if (sd.wall === 'left') { px = -hw + 0.045; pz = sd.at; ry = Math.PI / 2; }
      else { px = hw - 0.045; pz = sd.at; ry = -Math.PI / 2; }
      batch.addM('shield', g, trsM(px, sd.y, pz, 0, ry, 0));
      stats.shields += 1;
    }
    // 무기 거치대 (right wall, z 0.4) — 참나무 틀 + 창 3자루 + 도끼
    const rx = hw - 0.16, rz = 0.4;
    for (const sz of [rz - 0.82, rz + 0.82]) batch.add('oak', boxG(0.1, 1.85, 0.1, 0.6), rx, 0.925, sz);
    for (const sy of [0.55, 1.45]) batch.add('oak', boxG(0.08, 0.09, 1.8, 0.6), rx, sy, rz);
    for (const [sz, tip] of [[rz - 0.42, 0.42], [rz, 0.46], [rz + 0.42, 0.44]]) {
      batch.add('oakLight', cylG(0.022, 0.026, 1.9, 8, 1), rx - 0.09, 1.05, sz);
      batch.add('iron', new THREE.ConeGeometry(0.045, 0.2, 6), rx - 0.09, 2.09, sz);
    }
    const axe = boxG(0.02, 0.24, 0.3, 1); axe.applyMatrix4(trsM(rx - 0.1, 1.5, rz - 0.7, 0.2, 0, 0)); batch.addM('iron', axe, null);
    // 길드 게시판? — 책상 뒤 벽에 두루마리 2장
    batch.add('paper', boxG(0.34, 0.42, 0.02, 1), -1.6, 1.7, -hd + 0.05);
    batch.add('paper', boxG(0.3, 0.36, 0.02, 1), 1.55, 1.72, -hd + 0.05);
  }
  if (ext === 'noble') {
    // 필라스터 8기 + 금장 코니스 + 금장 캐피털
    const pil = [
      ['back', -2.55], ['back', 2.5], ['front', -1.72], ['front', 1.72],
      ['left', -2.55], ['left', 2.05], ['right', -3.05], ['right', 3.75]
    ];
    for (const [wall, at] of pil) {
      let px, pz, ry;
      if (wall === 'back') { px = at; pz = -hd + 0.1; ry = 0; }
      else if (wall === 'front') { px = at; pz = hd - 0.1; ry = 0; }
      else if (wall === 'left') { px = -hw + 0.1; pz = at; ry = 0; }
      else { px = hw - 0.1; pz = at; ry = 0; }
      const isSide = wall === 'left' || wall === 'right';
      const pw = isSide ? 0.26 : 0.5, pd = isSide ? 0.5 : 0.26;
      batch.add('trimStone', boxG(pw, H - 0.42, pd, 0.45), px, (H - 0.42) / 2, pz);
      batch.add('gold', boxG(isSide ? 0.34 : 0.6, 0.16, isSide ? 0.6 : 0.34, 0.6), px, H - 0.5, pz);
      batch.add('trimStone', boxG(isSide ? 0.34 : 0.62, 0.3, isSide ? 0.62 : 0.34, 0.5), px, 0.15, pz);
      stats.pilasters += 1;
    }
    // 코니스(상단 몰딩) 4면 — 트림 + 금 띠
    for (const [x, z, w, d] of [[0, -hd + 0.08, S.w, 0.16], [0, hd - 0.08, S.w, 0.16], [-hw + 0.08, 0, 0.16, S.d], [hw - 0.08, 0, 0.16, S.d]]) {
      batch.add('trimStone', boxG(w, 0.2, d, 0.4), x, H - 0.16, z);
      batch.add('gold', boxG(w + 0.01, 0.045, d + 0.01, 0.6), x, H - 0.3, z);
    }
    // 걸레받이 (석재)
    for (const [x, z, w, d] of [[0, -hd + 0.04, S.w, 0.08], [0, hd - 0.04, S.w, 0.08], [-hw + 0.04, 0, 0.08, S.d], [hw - 0.04, 0, 0.08, S.d]]) {
      batch.add('trimStone', boxG(w, 0.22, d, 0.45), x, 0.11, z);
    }
    // 연회 테이블 위 촛대·은 접시
    candleStick(0.25, 0.84, 0.4, 0.2); candleStick(2.35, 0.84, 0.4, 0.2);
    plate(0.7, 0.84, 0.22, 1.1); plate(2.0, 0.84, 0.5, 1.1);
    // 벽난로 앞 장작
    for (let k = 0; k < 3; k++) batch.add('oak', cylG(0.06, 0.065, 0.4, 8, 0.8), 4.15, 0.08 + (k % 2) * 0.02, -2.15 + k * 0.16, 0, 0.3, Math.PI / 2);
  }

  /* ── 5.4b 다크엔진 절차 가구 19종 실배치 (2차 다듬기 · 직각·대칭·수평) ── */
  function wallGapFor(p, ry, hw_, hd_) {
    const dx = -Math.sin(ry), dz = -Math.cos(ry);      // 로컬 -Z 의 월드 방향
    let t = 1e9;
    if (Math.abs(dx) > 1e-6) t = Math.min(t, ((dx > 0 ? hw_ : -hw_) - p.x) / dx);
    if (Math.abs(dz) > 1e-6) t = Math.min(t, ((dz > 0 ? hd_ : -hd_) - p.z) / dz);
    return Math.max(0.02, Math.min(t, 2.0));
  }
  const deRecords = {};          // placement index -> record
  const deTops = [];             // 다크엔진 탁자 상판 지지 높이 (탁자 위 소품 QA)
  let deTris = 0;
  {
    const counts = {};
    (S.placements || []).forEach((p, pi) => {
      const A = INTERIOR_ASSETS[p.a];
      if (!A || A.src !== 'de') return;
      const idx = counts[p.a] = (counts[p.a] || 0); counts[p.a] += 1;
      const size = p.size || [1, 1, 1];
      const mount = p.mount || 'floor';
      const surfaceY = mount === 'floor' ? 0 : (p.surfaceY || 0);
      const ry = p.ry || 0;
      const M = trsM(p.x, surfaceY, p.z, 0, ry, 0);
      const K = new PartKit(batch, M);
      const ctx = { ry, tops: [] };
      if (mount === 'wall') ctx.wallGap = wallGapFor(p, ry, hw, hd);
      DE_BUILDERS[A.de](K, size[0], size[1], size[2], p, ctx, A);
      deTris += K.tris;
      const b = K.bbox;
      deRecords[pi] = { id: p.a + '#' + idx, asset: p.a, builder: A.de, mount, surfaceY, ry, x: p.x, z: p.z, size,
        minY: b.min.y, maxY: b.max.y, cx: (b.min.x + b.max.x) / 2, cy: (b.min.y + b.max.y) / 2, cz: (b.min.z + b.max.z) / 2,
        bsize: [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((v) => +v.toFixed(3)), tris: K.tris };
      if (K.glow) { const gp = [p.x + Math.sin(ry) * K.glow[2], surfaceY + K.glow[1], p.z + Math.cos(ry) * K.glow[2]]; (K.glow[3] ? glowPts.small : glowPts.big).push(gp); }
      for (const t of ctx.tops) deTops.push({ id: p.a + '#' + idx, asset: p.a, room: roomId, topY: +(surfaceY + t.topY).toFixed(4), x: +(p.x + Math.sin(ry) * t.lz).toFixed(4), z: +(p.z + Math.cos(ry) * t.lz).toFixed(4), ry, hw: t.hw, hd: t.hd });
    });
  }

  // 절차 탁자·카운터 상판 지지면 (탁자 위 소품 밀착 QA 단언용)
  if (ext === 'commoner') deTops.push({ id: 'procedural:trestleTable', asset: 'procedural', room: roomId, topY: 0.78, x: 1.35, z: 0.45, ry: 0, hw: 0.975, hd: 0.425 });
  if (ext === 'inn') {
    deTops.push({ id: 'procedural:bar_counter', asset: 'procedural', room: roomId, topY: 1.05, x: -3.725, z: -0.1, ry: 0, hw: 0.41, hd: 1.75 });
    deTops.push({ id: 'procedural:tavern_table', asset: 'procedural', room: roomId, topY: 0.79, x: 0.6, z: 0.9, ry: 0, hw: 1.3, hd: 0.45 });
  }
  if (ext === 'guildhall') deTops.push({ id: 'procedural:guild_table', asset: 'procedural', room: roomId, topY: 0.79, x: -0.2, z: 0.5, ry: 0, hw: 1.8, hd: 0.55 });

  /* ── 5.5 조명 ── */
  const hemi = new THREE.HemisphereLight(S.hemi.sky, S.hemi.ground, S.hemi.intensity);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(S.sun.color, S.sun.intensity);
  sun.position.set(...S.sun.pos); sun.target.position.set(...S.sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -(hw + 1.5); sc.right = hw + 1.5; sc.top = hd + 1.5; sc.bottom = -(hd + 1.5); sc.near = 0.5; sc.far = 32;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.025;
  group.add(sun); group.add(sun.target);
  const fill = new THREE.DirectionalLight(0x93acd8, S.fillIntensity ?? 0.5); fill.position.set(S.sun.target[0] * 0.5, H - 0.45, hd * 0.85);
  fill.target.position.set(0, 1.0, -hd * 0.9); group.add(fill); group.add(fill.target);
  for (const l of (S.lights || [])) {
    const pl = new THREE.PointLight(l.color, l.intensity, l.dist, 2.0); pl.position.set(l.x, l.y, l.z);
    group.add(pl); dynLights.push({ light: pl, base: l.intensity, phase: l.x * 0.7 + l.z * 0.9, speed: l.kind === 'hearth' ? 7.3 : 5.6 });
    stats.lights += 1;
  }
  // 가산 글로우 포인트 (작은 촛불 / 큰 불빛)
  const glowMats = [mats.glow, mats.glowBig];
  for (const [bucketKey, mat, arrName] of [['small', mats.glow, 'small'], ['big', mats.glowBig, 'big']]) {
    const pts = []; for (const g of (S.glows || [])) { if ((bucketKey === 'big') === (g.size >= 1.5)) pts.push(g.x, g.y, g.z); }
    // 절차 촛불 글로우
    if (arrName === 'small') for (const p of glowPts.small) pts.push(p[0], p[1], p[2]);
    if (bucketKey === 'big') for (const p of glowPts.big) pts.push(p[0], p[1], p[2]);
    if (pts.length) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const pm = new THREE.Points(geo, mat); pm.name = 'glow_points_' + bucketKey; pm.frustumCulled = false; pm.renderOrder = 4; group.add(pm);
      stats.glows += pts.length / 3;
    }
  }

  /* ── 5.6 껍데기·절차 배치 머지 ── */
  batch.finalize(mats, group, {
    floor: { cast: false, receive: true }, wall: { cast: false, receive: true }, wainscot: { cast: false, receive: true }, ceiling: { cast: false, receive: true },
    sky: { cast: false, receive: false }, shield: { cast: false, receive: true }, ember: { cast: false, receive: false }, emberHot: { cast: false, receive: false }
  });
  stats.archTris = Math.round(batch.tris); stats.tris = Math.round(batch.tris);
  for (const k of Object.keys(batch.perKey)) stats.perKey[k] = batch.perKey[k];

  /* ── 5.7 44종 실배치 — GLB 25종(유기·소품) + 다크엔진 19종(직각 가구) + 충돌체 ── */
  const propsGroup = new THREE.Group(); propsGroup.name = 'InteriorPropsGLB_' + roomId; group.add(propsGroup);
  const groundChecks = [];
  const layout = [];
  const placeKeySet = new Set();
  const deBuiltSet = new Set();
  const glbRecords = {};
  const supportTops = deTops.slice();
  sceneDisposed = false;

  function cloneNormalized(srcScene, size, castShadow = true) {
    const obj = srcScene.clone(true);
    obj.rotation.set(0, 0, 0); obj.position.set(0, 0, 0); obj.scale.set(1, 1, 1);
    obj.updateMatrixWorld(true);
    let bb = new THREE.Box3().setFromObject(obj); const bs = bb.getSize(new THREE.Vector3());
    const sx = size[0] / Math.max(1e-4, bs.x), sy = size[1] / Math.max(1e-4, bs.y), sz = size[2] / Math.max(1e-4, bs.z);
    obj.scale.set(sx, sy, sz); obj.updateMatrixWorld(true);
    bb = new THREE.Box3().setFromObject(obj); const c = bb.getCenter(new THREE.Vector3());
    obj.position.set(-c.x, -bb.min.y, -c.z); obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = castShadow; o.receiveShadow = true;
      const ml = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ml) if (m) { m.envMapIntensity = 0.55; if (o.frustumCulled === false) o.frustumCulled = true; }
    });
    return obj;
  }
  function countTris(root) { let t = 0; root.traverse((o) => { if (o.isMesh && o.geometry) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return Math.round(t); }

  function disposeTree(obj) {
    try {
      obj.traverse((o) => {
        if (o.isMesh || o.isPoints) {
          if (o.geometry) o.geometry.dispose();
          const ml = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ml) {
            if (!m) continue;
            for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap']) { const t = m[k]; if (t && t.isTexture) t.dispose(); }
            m.dispose && m.dispose();
          }
        }
      });
    } catch (e) { /* noop */ }
  }

  function placeOne(srcScene, p, idx, pi) {
    const A = INTERIOR_ASSETS[p.a]; if (!A) throw new Error('unknown asset ' + p.a);
    const size = p.size || [1, 1, 1];
    const mount = p.mount || 'floor';
    const noCast = (mount === 'ceil' || mount === 'wall' || p.a === 'b33-nb-silver-goblet-tray' || p.a === 'b32-ci-brass-balance-scale');
    const obj = cloneNormalized(srcScene, size, !noCast);
    const pivot = new THREE.Group(); pivot.name = 'glb_' + p.a + '_' + idx;
    pivot.add(obj);
    const surfaceY = mount === 'floor' ? 0 : (p.surfaceY || 0);
    pivot.position.set(p.x, surfaceY, p.z); pivot.rotation.y = p.ry || 0;
    pivot.updateMatrixWorld(true);
    propsGroup.add(pivot);
    const bb = new THREE.Box3().setFromObject(pivot); const sz = bb.getSize(new THREE.Vector3());
    const tris = countTris(pivot);
    stats.glbTris += tris; stats.glbInstances += 1; stats.glbs += 1;
    placeKeySet.add(p.a);
    glbRecords[pi] = { pivot, tris, sz, measured: sz.toArray().map((v) => +v.toFixed(3)) };
  }

  function composeLayout() {
    const placements = S.placements || [];
    const counts = {};
    placements.forEach((p, pi) => {
      const A = INTERIOR_ASSETS[p.a]; if (!A) return;
      const size = p.size || [1, 1, 1];
      const mount = p.mount || 'floor';
      const surfaceY = mount === 'floor' ? 0 : (p.surfaceY || 0);
      const ry = p.ry || 0;
      const idx = counts[p.a] = (counts[p.a] || 0); counts[p.a] += 1;
      const id = p.a + '#' + idx;
      // 충돌체 (바닥 물체만 — 회전 반영 AABB 또는 원)
      let colType = 'none';
      if (mount === 'floor' && p.collide !== false) {
        const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
        const hw_ = size[0] / 2, hd_ = size[2] / 2;
        if (p.collide === 'circle') { addCircle(p.x, p.z, p.r || Math.max(hw_, hd_) * 0.92, id); colType = 'circle'; }
        else { addRect(p.x, p.z, hw_ * c + hd_ * s, hw_ * s + hd_ * c, id); colType = 'rect'; }
      }
      const drec = deRecords[pi];
      if (drec) {
        deBuiltSet.add(p.a);
        groundChecks.push({ id, asset: p.a, label: A.label, mount, surfaceY: +surfaceY.toFixed(4), obj: null, src: 'darkengine',
          minY: +drec.minY.toFixed(4), maxY: +drec.maxY.toFixed(4), cx: +drec.cx.toFixed(4), cy: +drec.cy.toFixed(4), cz: +drec.cz.toFixed(4),
          size: [size[0], size[1], size[2]].map((v) => +v.toFixed(3)), x: p.x, z: p.z, ry: +ry.toFixed(3) });
        layout.push({ id, asset: p.a, label: A.label, group: A.group, caution: !!A.caution, mount, x: p.x, z: p.z, ry: +ry.toFixed(3),
          size: size.map((v) => +v.toFixed(3)), surfaceY: +surfaceY.toFixed(3), tally: [p.x, p.z, surfaceY], collider: colType,
          renderSource: 'darkengine', builder: drec.builder, axisAligned: true,
          measured: drec.bsize,
          bottomY: +drec.minY.toFixed(4), topY: +drec.maxY.toFixed(4) });
      } else if (glbRecords[pi]) {
        const r = glbRecords[pi];
        groundChecks.push({ id, asset: p.a, label: A.label, mount, surfaceY: +surfaceY.toFixed(4), obj: r.pivot, src: 'glb',
          size: r.measured, x: p.x, z: p.z, ry: +ry.toFixed(3) });
        layout.push({ id, asset: p.a, label: A.label, group: A.group, caution: !!A.caution, mount, x: p.x, z: p.z, ry: +ry.toFixed(3),
          size: size.map((v) => +v.toFixed(3)), surfaceY: +surfaceY.toFixed(3), tally: [p.x, p.z, surfaceY], collider: colType,
          renderSource: 'glb', measured: r.measured, bottomY: 0, topY: 0 });
        // topY/bottomY 는 groundChecks 실측값으로 다시 채운다 (아래에서 보정)
      }
    });
    // layout bottomY/topY 를 실측 groundChecks 기준으로 확정 (GLB)
    const gcById = {}; for (const g of groundChecks) gcById[g.id] = g;
    for (const it of layout) {
      const g = gcById[it.id];
      if (g && g.src === 'glb' && g.obj) { g.obj.updateMatrixWorld(true); const bbx = new THREE.Box3().setFromObject(g.obj); it.bottomY = +bbx.min.y.toFixed(4); it.topY = +bbx.max.y.toFixed(4); }
    }
    stats.glbOnlyOnce = Array.from(placeKeySet);
    stats.glbLoaded = Array.from(placeKeySet);
    stats.deBuilt = Array.from(deBuiltSet);
    stats.covered = Array.from(new Set([...placeKeySet, ...deBuiltSet]));
    stats.deTris = Math.round(deTris);
    stats.placements = layout.length;
    stats.colliders = colliders.length;
  }

  async function loadAll(onProgress = () => {}) {
    if (sceneDisposed) { composeLayout(); return finalize(); }
    const gen = ++loadGen;
    const keys = Array.from(new Set((S.placements || []).filter((p) => INTERIOR_ASSETS[p.a] && INTERIOR_ASSETS[p.a].src === 'glb').map((p) => p.a)));
    const loader = new GLTFLoader();
    let done = 0;
    const res = {}; const failed = {};
    await Promise.all(keys.map(async (k) => {
      try {
        const gltf = await loader.loadAsync(INTERIOR_ASSETS[k].file);
        if (sceneDisposed || gen !== loadGen) { disposeTree(gltf.scene); return; }
        res[k] = gltf.scene; glbCache.set(k, gltf.scene);
        /* DarkEngine 터치업 엔진 v1.1 — SF3D .glb 유기 소품 25종은 손튜닝 소재 색감이라 터치업에서 보호(알현실·대성당·외성과 동일 규칙) */
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          const ml = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ml) if (m) { m.userData = m.userData || {}; m.userData.touchupSkip = true; }
        });
      } catch (e) { failed[k] = String(e && e.message || e).slice(0, 160); }
      done += 1; try { onProgress(done / keys.length); } catch (e) { /* noop */ }
    }));
    if (sceneDisposed || gen !== loadGen) { for (const k of Object.keys(res)) disposeTree(res[k]); return finalize(); }
    // 배치 (모든 키 로드 완료 후 — 결정론 순서)
    const byAsset = {}; for (const k of keys) if (res[k]) byAsset[k] = 0;
    (S.placements || []).forEach((p, i) => {
      if (res[p.a]) { const idx = byAsset[p.a]++; placeOne(res[p.a], p, idx, i); }
    });
    stats.glbFailed = failed;
    composeLayout();
    return finalize();
  }
  function finalize() {
    if (!stats.covered) composeLayout();
    stats.placements = layout.length;
    stats.colliders = colliders.length;
    stats.tris = Math.round(stats.archTris + stats.glbTris + (stats.extraTris || 0));
    const ok = Object.keys(stats.glbFailed).length === 0 && layout.length === (S.placements || []).length;
    return { ok, degraded: !ok, loaded: stats.covered.slice(), failed: Object.assign({}, stats.glbFailed), placements: stats.placements, disposed: sceneDisposed };
  }

  /* ── 5.8 충돌 · 통행 판정 ── */
  function blocked(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
    if (x < -(hw - 0.45) || x > (hw - 0.45) || z < -(hd - 0.45) || z > (hd - 0.45)) return true;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.type === 'circle') { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r) return true; }
      else if (Math.abs(x - c.x) < c.hw + 0.18 && Math.abs(z - c.z) < c.hd + 0.18) return true;   // 카메라 초점 여유 0.18m
    }
    return false;
  }
  function blockedStrict(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
    if (x < -(hw - 0.45) || x > (hw - 0.45) || z < -(hd - 0.45) || z > (hd - 0.45)) return true;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.type === 'circle') { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.r * c.r) return true; }
      else if (Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd) return true;
    }
    return false;
  }
  function colliderOverlap(a, b) {
    // 반환: 침투 깊이(m) — 0 이하면 분리
    if (a.type === 'rect' && b.type === 'rect') {
      const ox = Math.min(a.x + a.hw, b.x + b.hw) - Math.max(a.x - a.hw, b.x - b.hw);
      const oz = Math.min(a.z + a.hd, b.z + b.hd) - Math.max(a.z - a.hd, b.z - b.hd);
      return (ox > 0 && oz > 0) ? Math.min(ox, oz) : 0;
    }
    if (a.type === 'circle' && b.type === 'circle') {
      const d = Math.hypot(a.x - b.x, a.z - b.z); return Math.max(0, a.r + b.r - d);
    }
    const rect = a.type === 'rect' ? a : b, circ = a.type === 'circle' ? a : b;
    const dx = Math.max(Math.abs(circ.x - rect.x) - rect.hw, 0), dz = Math.max(Math.abs(circ.z - rect.z) - rect.hd, 0);
    const d = Math.hypot(dx, dz); return Math.max(0, circ.r - d);
  }
  function getColliderReport() {
    let maxPen = 0; const bad = [];
    for (let i = 0; i < colliders.length; i++) for (let j = i + 1; j < colliders.length; j++) {
      const pen = colliderOverlap(colliders[i], colliders[j]);
      if (pen > maxPen) maxPen = pen;
      if (pen > 0.05) bad.push({ a: colliders[i].id, b: colliders[j].id, pen: +pen.toFixed(3) });
    }
    return { count: colliders.length, maxPenetration: +maxPen.toFixed(3), overlaps: bad };
  }
  function getGroundContact() {
    const out = [];
    for (const it of groundChecks) {
      let minY = 999, maxY = -999, cx = 0, cy = 0, cz = 0;
      if (it.obj) { it.obj.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(it.obj); minY = bb.min.y; maxY = bb.max.y; cx = (bb.min.x + bb.max.x) / 2; cy = (bb.min.y + bb.max.y) / 2; cz = (bb.min.z + bb.max.z) / 2; }
      else { minY = it.minY; maxY = it.maxY; cx = it.cx; cy = it.cy; cz = it.cz; }
      out.push({ id: it.id, asset: it.asset, label: it.label, mount: it.mount, src: it.src || 'glb', x: it.x, z: it.z, surfaceY: it.surfaceY, minY: +minY.toFixed(4), maxY: +maxY.toFixed(4), delta: +(minY - it.surfaceY).toFixed(4), center: [+cx.toFixed(2), +cy.toFixed(2), +cz.toFixed(2)] });
    }
    return out;
  }

  /* ── 5.9 업데이트 · 통계 · 해제 ── */
  const timeRef = { t: 0 };
  function update(dt) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt < 0) return;
    if (dt > 0.25) dt = 0.25;
    const t = (timeRef.t += dt); if (!Number.isFinite(t)) { timeRef.t = 0; return; }
    for (const l of dynLights) {
      const f = 0.86 + 0.09 * Math.sin(t * l.speed + l.phase) + 0.05 * Math.sin(t * l.speed * 2.3 + l.phase * 1.7);
      l.light.intensity = l.base * f;
    }
    for (const m of glowMats) { const b = m._base || 0.6; m.opacity = b * (0.92 + 0.08 * Math.sin(t * 6.3 + 0.7)); }
  }
  function getStats() {
    return {
      module: stats.module, version: stats.version, room: stats.room, roomName: stats.roomName, tab: stats.tab,
      floorKind: stats.floorKind, wallKind: stats.wallKind, ceilKind: stats.ceilKind,
      tris: Math.round(stats.tris), archTris: Math.round(stats.archTris), glbTris: Math.round(stats.glbTris), perKey: Object.assign({}, stats.perKey),
      glbs: stats.glbs, glbInstances: stats.glbInstances, glbLoaded: stats.glbLoaded.slice(), glbFailed: Object.assign({}, stats.glbFailed),
      deBuilt: (stats.deBuilt || []).slice(), covered: (stats.covered || []).slice(), deTris: stats.deTris || 0, supportTops: supportTops.slice(),
      deList: layout.filter((x) => x.renderSource === 'darkengine').map((x) => ({ id: x.id, asset: x.asset, builder: x.builder, mount: x.mount, surfaceY: x.surfaceY, bottomY: x.bottomY, topY: x.topY, axisAligned: x.axisAligned, x: x.x, z: x.z, ry: x.ry })),
      placements: stats.placements, colliderCount: colliders.length, colliderList: colliders.map((c) => Object.assign({}, c)), windows: stats.windows, doors: stats.doors, beams: stats.beams,
      pilasters: stats.pilasters, shields: stats.shields, lights: stats.lights, glows: stats.glows,
      roomBounds: { w: S.w, d: S.d, h: S.h, hw, hd },
      layout: layout.map((x) => Object.assign({}, x)),
      colliderReport: getColliderReport(),
      caution: layout.filter((x) => x.caution).map((x) => ({ asset: x.asset, note: INTERIOR_ASSETS[x.asset].caution, mount: x.mount, x: x.x, z: x.z, surfaceY: x.surfaceY })),
      freePoint: S.freePoint, presetNames: (S.presets || []).map((p) => p.name),
      ground: getGroundContact()
    };
  }
  function dispose() {
    if (disposed) return;
    disposed = true; sceneDisposed = true; loadGen += 1;
    if (group.parent) group.parent.remove(group);
    const geos = new Set(), mtls = new Set(), texs = new Set();
    const TKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap'];
    group.traverse((o) => {
      if (o.isMesh || o.isPoints || o.isSprite) {
        if (o.geometry) geos.add(o.geometry);
        const ml = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ml) { if (!m) continue; mtls.add(m); for (const k of TKEYS) { const t = m[k]; if (t && t.isTexture) texs.add(t); } }
      }
    });
    for (const g of geos) g.dispose && g.dispose();
    for (const m of mtls) m.dispose && m.dispose();
    for (const t of texs) t.dispose && t.dispose();
    for (const t of ownedTextures) t.dispose && t.dispose();
    ownedTextures.length = 0; glbCache.clear(); groundChecks.length = 0;
  }

  const ready = loadAll(opts.onProgress || (() => {}));
  return {
    roomId, group, ready, update, blocked, blockedStrict, getStats, getGroundContact, getColliderReport, dispose,
    colliders, layout, mats, sun, hemi, fill, spec: S,
    assetStatus: () => finalize(),
    version: MODULE_VERSION, moduleId: MODULE_ID,
    get disposed() { return disposed; },
    get time() { return timeRef.t; }
  };
}
/* 텍스처 VRAM 추정 (씬 전체 머티리얼 순회 · 4바이트/px · 밉맵 1.33배) */
export function estimateTextureVramMB(scene) {
  const seen = new Set(); let bytes = 0; const list = [];
  scene.traverse((o) => {
    if (!o.isMesh && !o.isPoints) return;
    const ml = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ml) {
      if (!m) continue;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap']) {
        const t = m[k]; if (!t || seen.has(t.uuid)) continue; seen.add(t.uuid);
        const im = t.image; if (!im) continue;
        const w = im.width || im.videoWidth || 0, h = im.height || im.videoHeight || 0;
        if (!w || !h) continue;
        const b = w * h * 4 * 1.3333; bytes += b; list.push({ name: t.name || '(glb)', w, h, mb: +(b / 1048576).toFixed(2) });
      }
    }
  });
  return { mb: +(bytes / 1048576).toFixed(2), count: list.length, list };
}

export default Object.freeze({ MODULE_ID, MODULE_VERSION, COVERAGE_TOTAL, INTERIOR_ASSETS, INTERIOR_ROOMS, ROOM_ORDER, createArdenInterior, estimateTextureVramMB });
