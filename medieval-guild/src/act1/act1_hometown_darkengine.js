// act1_hometown_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 「아버지의 외진 오두막 · 따뜻한 작은 고향 마을」 다크엔진 3D 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 지시(2026-12-25): "진짜 오두막하고 마을도 빨리 만들어" · "다크엔진 돌리면 금방인데 왜 안하고있는데" ·
//   "미리 만들어 놓은거 이용해도 되고" · "사실적으로 만들어" · "너무 각지고 퀄리티 떨어져" · "2d게임처럼 하지말라고"
//   → 1막의 무대(외진 숲가 아버지의 오두막 + 아르덴 성채와 다른 따뜻한 휴식 공간 '작은 고향 마을')을
//     다크엔진 절차 PBR + 실존 GLB 소품 + 재사용 자산으로 독립 모듈에 새로 만든다(기존 파일 0줄 수정 — 충돌 ZERO).
//
// · 재사용(검수済 자산):
//     - archive/v93-legacy/src/dungeon/town_v48_arden_kit.js — 실사 참나무·소나무(비대칭 분기 줄기 + 절차 알파 잎 카드 InstancedMesh + 바람)
//     - main 의 실존 GLB: prop-anvil · prop-weapon-rack · prop-wooden-cart · prop-campfire-pot · prop-lamp-post · prop-signpost
//     - viewer-vfx.html 의 3겹 GLSL 노이즈 화염 셰이더(NOISE_GLSL · FLAME_FRAG) + GPU 시드 입자(불티·연기)
//     - interior3d_v95.js 의 DataTexture 절차 PBR · 배치 병합 · 자원 수명주기 패턴
//   (UnrealBloomPass / EffectComposer / HalfFloat 미사용 — Three.js r169 로컬 벤더 ES 모듈, iOS Safari 안전)
//
// · 사용법(미리보기: medieval-guild/hometown-preview.html):
//     import { createHometown3D, CAMERA_PRESETS, LAYOUT, getTerrainHeight } from './src/act1/act1_hometown_darkengine.js';
//     const town = createHometown3D({ container: el, preset: 'overview' });
//     await town.ready;                      // 절차 지오메트리 즉시 + GLB·나무 비동기 로드 완료
//     town.setPreset('cabin' | 'square' | 'forge' | 'overview');
//     town.update(dt);                       // manualLoop:true 면 직접 호출 (기본은 자체 rAF 루프)
//     town.orbit(dx, dy); town.zoom(1.08);   // 터치·마우스 궤도 회전·확대 (미리보기 HTML 이 호출)
//     town.dispose();                        // 렌더러·지오메트리·재질·텍스처 전부 해제
//
// · 좌표계: 1유닛 = 1m · y=0 지면 · +X 동 · +Z 남. 1막 act1_config.js WORLD 와 같은 닻을 쓴다:
//     광장 (0, 0.5) · 오두막 외관 (-24, 16) 문 (-20.85, 16) · 우물 (-5.5, 0.8) · 모닥불 (1.45, 0.75) · 표지판 (8.9, 2.2)
//   지형 높이함수 getTerrainHeight(x,z) 는 act1_world.js 와 같은 식(광장·오두막 평지 → 동쪽·북쪽 완만한 구릉)이라
//   나중에 본편 1막에 그대로 배선해도 높이가 어긋나지 않는다.
// · Math.random 금지(시드 mulberry32 고정) · 텍스처는 전부 DataTexture 절차 생성(Node 헤드리스에서도 동작) ·
//   글씨 간판만 DOM canvas 사용(헤드리스에서는 생략).
// · 헤드리스(Node)에서는 컨테이너가 없으면 WebGL 렌더러 없이 씬 그래프·지형·배치·개수 계약만 만들고
//   qa/test_act1_hometown_darkengine.js 로 검증한다.
//
// · 2026-12-26 확장 — 박지훈 님 최고 승인("마을 바로작업" · "저걸 기준으로", 기준 시안 downloads/act1-village-expanded-concept.png):
//     ① 서쪽 농장·목가 — 황금 밀밭 2400포기(정점 바람 물결) · 목조 풍차(4날개 천 돛 회전) · 허수아비 · 건초 더미 · 낮은 돌담 · 손수레
//     ② 남쪽 시냇물 — 흐르는 맑은 물 셰이더(UV/노멀 스크롤) · 아치형 나무 다리 · 회전하는 물레방아 방앗간
//     ③ 북쪽 구릉 소나무 60그루 이상(실측 98) + 덤불 + 이끼 낀 바위 — 민둥산 0%
//     ④ 중세 조각 나무 간판 4종(여관 멧돼지+맥주잔 · 대장간 망치+모루 · 잡화점 돈주머니+등불 · 촌장집 등불+두루마리)
//        + 빨랫줄(바람 흔들림) · 나무 게시판 · 오크통/장작/돌 벤치 · 5m 근접 1줄 라벨(Noto Serif KR) API
//     ⑤ 민가는 "다크엔진이 낫네" 확정에 따라 HF .glb 교체 없이 절차 하프팀버 유지(골든아워 조명 통일)
//     ⑥ VILLAGE_SAFE_ZONE(목책 타원 + 문 4곳 100% 차단) · isValidMonsterSpawn/BUILDING_FOOTPRINTS — 몹 마을 진입·지붕 스폰 차단
//     · getHeight 조형 함수 불변(100% 하위 호환), COLLISION.circles 는 기존 17개 유지 + 확장 18개 추가, SPAWNS 기존 4 + 2 추가
// · 2026-12-26 잔디바닥 상향 평준화 — 박지훈 님 "망루 잔디바닥 좋네" · "기준은 좋은쪽으로 올려":
//     PR #792 3구역 망루 terrainBlend(월드좌표 3겹 회전 샘플 + fbm 매크로 얼룩)를 고향 마을 황금 오후 무드로 이식.
//     짙은 이끼 초록 · 올리브 잔디 · 햇빛 연두 · 누런 마른 풀 패치 · 길가/건물 발치/밀밭 주변/시냇가 흙 · 잔자갈, 단색 타일 반복 0.
// · 2026-12-26 다크엔진 공식 자연·조경 표준 실배선 — PR #798 nature_darkengine.js:
//     원뿔 소나무(HillPines)·감자 돌(HillRocks, 마을 바위 26) 폐기 → createTreeLibrary() 5종(소나무·참나무·자작나무·버드나무·고사목)
//     + createFracturedRockPool() 20종(각진 평면 절단 · Triplanar 지층 · 윗면 이끼) + scatterLandscape() 2구역(북쪽 능선 140 · 남쪽/시냇가 회랑 100).
//     밑동 3단 식재(관목·고사리·작은 돌) · 제외 구역(도로·밀밭·건물·목책·냇물) 위반 0 · 원거리(그림자 카메라 밖) 나무 castShadow=false.
// · 2026-12-26 NPC 3종 .glb 실배치 (PR #801 · 대장장이·잡화상·여관 주인):
//     assets/glb/npc-{blacksmith,general-merchant,innkeeper}.glb — rotation.y = facePlaza + π(광장 방향) · bbox 실측 높이/발바닥 스냅
//     · 약한 숨쉬기(breath) · 4.8m 근접 이름 말풍선(sampleNpcLabel) · 냇가 강돌 BrookStones 를 nature 바위 풀 6종으로 교체
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
// 2026-12-26 PR #798 다크엔진 공식 자연·조경 표준 — 각진 이끼 바위 20종 · 알파 카드 수목 5종 · 조경 산포기
import {
  createTreeLibrary, createFracturedRockPool, scatterLandscape,
  distanceToPolyline as natureDistanceToPolyline,
  NATURE_STANDARD, SPECIES_IDS
} from './nature_darkengine.js';

export const MODULE_ID = 'act1_hometown_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0d1c0de;
export const TAU = Math.PI * 2;

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 지형 높이 · 배치 닻 · 카메라 프리셋 · GLB 경로
   ═══════════════════════════════════════════════════════════════════════════ */
export const TERRAIN = Object.freeze({
  size: 124,
  centerX: -3,
  centerZ: -2,
  plazaCenter: Object.freeze({ x: 0, z: 0 }),
  plazaFlatR0: 12.5, plazaFlatR1: 20.0,
  cabinFlatR0: 5.5, cabinFlatR1: 12.5,
  cabinExterior: Object.freeze({ x: -24, z: 16 })
});

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

/** 1막 act1_world.js 와 같은 지형 높이함수 — 광장(반경 12.5m)·오두막 터(반경 5.5m)는 정확히 0m,
 *  그 바깥 완만한 물결 + 동쪽(x>16)·북쪽(z<-14) 초보 사냥터 구릉. 플레이어·소품·풀·길·건물이 전부 이 함수만 샘플한다. */
export function getTerrainHeight(x, z) {
  const roll = Math.sin(x * 0.055 + 0.7) * Math.cos(z * 0.05 - 0.4) * 0.38 +
               Math.sin(x * 0.023 - 1.1) * Math.sin(z * 0.027 + 0.5) * 0.55;
  let east = smoothstep01((x - 16) / 18) * 1.45 + smoothstep01((x - 33) / 15) * 2.35;
  east *= 0.82 + 0.18 * Math.sin(z * 0.09 + 0.6);
  // 2026-12-25 박지훈 님: "뒤쪽 가까운 초록 언덕이 하늘을 가린다" → 북쪽 구릉 높이를 살짝 낮춰
  // (2.45→1.35 · 1.65→0.90) 마을 뒤로 먼산 능선과 하늘이 보이게 한다. 광장·오두막 평지·동쪽 사냥터 구릉은 그대로.
  let north = smoothstep01((-14 - z) / 18) * 0.90 + smoothstep01((-30 - z) / 16) * 1.35;
  north *= 0.82 + 0.18 * Math.sin(x * 0.085 - 0.4);
  let h = roll + east + north;
  // 분지 둘레의 완만한 구릉(반경 26m 밖부터 서서히 솟아 지평선을 자연스럽게 가린다) — 마을 핵심 반경은 그대로 평평
  const rimD = Math.hypot(x, z + 4);
  const rim = smoothstep01((rimD - 26) / 30);
  h += rim * Math.max(1.8, 3.4 + 1.7 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.04 - 0.8) + 1.1 * Math.sin((x + z) * 0.032));
  const dp = Math.hypot(x - TERRAIN.plazaCenter.x, z - TERRAIN.plazaCenter.z);
  const dc = Math.hypot(x - TERRAIN.cabinExterior.x, z - TERRAIN.cabinExterior.z);
  const flat = smoothstep01((dp - TERRAIN.plazaFlatR0) / (TERRAIN.plazaFlatR1 - TERRAIN.plazaFlatR0)) *
               smoothstep01((dc - TERRAIN.cabinFlatR0) / (TERRAIN.cabinFlatR1 - TERRAIN.cabinFlatR0));
  return h * flat;
}

/** 1막 WORLD 닻 — 배치·경로·소품이 모두 이 표 하나를 읽는다(건물은 광장 중심을 바라보게 자동 회전). */
function facePlaza(x, z, px = 0, pz = 0.5) { return Math.atan2(px - x, pz - z); }

export const LAYOUT = Object.freeze({
  plaza: Object.freeze({ x: 0, z: 0.5, rx: 9.2, rz: 7.4 }),
  campfire: Object.freeze({ x: 1.45, z: 0.75 }),
  well: Object.freeze({ x: -5.5, z: 0.8 }),
  cabin: Object.freeze({ x: -24, z: 16, ry: Math.PI / 2, doorX: -20.85, doorZ: 16.0 }),
  tavern: Object.freeze({ x: -8.6, z: -9.2, ry: facePlaza(-8.6, -9.2), w: 8.6, d: 6.0, name: '여관 「잿빛 멧돼지」' }),
  blacksmith: Object.freeze({ x: 9.3, z: -8.5, ry: facePlaza(9.3, -8.5), w: 5.8, d: 4.6, name: '대장간 「브란의 화덕」' }),
  store: Object.freeze({ x: 12.4, z: 4.5, ry: facePlaza(12.4, 4.5), w: 5.6, d: 4.3, name: '잡화점 「만물상」' }),
  storeStall: Object.freeze({ x: 9.2, z: 3.6, ry: facePlaza(9.2, 3.6) }),
  cottageNorth: Object.freeze({ x: 2.4, z: -14.2, ry: facePlaza(2.4, -14.2), w: 5.4, d: 4.3 }),
  cottageSouth: Object.freeze({ x: -3.6, z: 12.2, ry: facePlaza(-3.6, 12.2), w: 5.2, d: 4.2 }),
  signpost: Object.freeze({ x: 8.9, z: 2.2, ry: -0.55 }),
  cart: Object.freeze({ x: 11.0, z: 6.6, ry: 0.95 }),
  lamps: Object.freeze([
    Object.freeze({ x: -4.9, z: 5.5, ry: -0.5 }),
    Object.freeze({ x: 5.3, z: 5.0, ry: 0.6 }),
    Object.freeze({ x: -6.6, z: -3.3, ry: 0.4 }),
    Object.freeze({ x: 4.9, z: -5.5, ry: -0.4 }),
    Object.freeze({ x: -14.6, z: 9.0, ry: 0.9 }),
    Object.freeze({ x: 12.7, z: -2.4, ry: 0.3 })
  ]),
  paths: Object.freeze([
    // 아버지 오두막 문 → 마을 광장 서쪽 입구(메인 흙길)
    Object.freeze({ id: 'cabin', width: 2.7, pts: Object.freeze([Object.freeze([-20.6, 16.0]), Object.freeze([-19.0, 14.9]), Object.freeze([-16.6, 12.3]), Object.freeze([-14.0, 9.2]), Object.freeze([-11.2, 6.3]), Object.freeze([-8.8, 3.9]), Object.freeze([-7.3, 1.9])]) }),
    // 광장 동쪽 → 초보 사냥터(동쪽 초원)
    Object.freeze({ id: 'east', width: 3.0, pts: Object.freeze([Object.freeze([8.4, 1.3]), Object.freeze([11.4, 1.8]), Object.freeze([14.6, 2.0]), Object.freeze([19.5, 2.6]), Object.freeze([26.0, 3.4]), Object.freeze([34.0, 4.6])]) }),
    // 광장 북쪽 → 북쪽 숲길(여관·대장간 사이)
    Object.freeze({ id: 'north', width: 2.8, pts: Object.freeze([Object.freeze([0.9, -6.8]), Object.freeze([1.5, -10.4]), Object.freeze([2.4, -15.2]), Object.freeze([3.2, -21.0]), Object.freeze([2.6, -28.0]), Object.freeze([3.8, -36.0])]) }),
    // 광장 남쪽 → 남쪽 들길
    Object.freeze({ id: 'south', width: 2.8, pts: Object.freeze([Object.freeze([-0.6, 7.4]), Object.freeze([-1.8, 10.8]), Object.freeze([-2.4, 15.2]), Object.freeze([-1.0, 20.6]), Object.freeze([1.2, 27.0]), Object.freeze([0.6, 36.0])]) }),
    // 광장 → 잡화점 앞 진열대
    Object.freeze({ id: 'store', width: 2.0, pts: Object.freeze([Object.freeze([7.2, 2.9]), Object.freeze([9.0, 3.2]), Object.freeze([10.6, 3.9])]) }),
    // 광장 → 대장간 화덕 앞
    Object.freeze({ id: 'forge', width: 2.1, pts: Object.freeze([Object.freeze([5.6, -4.6]), Object.freeze([6.9, -6.2]), Object.freeze([7.9, -7.4])]) }),
    // 광장 → 여관 문 앞
    Object.freeze({ id: 'tavern', width: 2.1, pts: Object.freeze([Object.freeze([-5.0, -4.4]), Object.freeze([-6.3, -6.4]), Object.freeze([-7.4, -7.9])]) })
  ]),
  // 파수견 순찰 웨이포인트(광장 안쪽, 모닥불·우물 회피)
  dogWaypoints: Object.freeze([
    Object.freeze([3.4, 2.6]), Object.freeze([5.0, 4.4]), Object.freeze([1.4, 5.6]), Object.freeze([-2.4, 4.9]),
    Object.freeze([-3.6, 2.4]), Object.freeze([-1.2, -1.8]), Object.freeze([2.6, -1.6]), Object.freeze([5.2, 0.2])
  ]),
  // 나무 — 광장·길·건물·오두막을 비우고 숲 가장자리·구릉에 배치(시드 고정)
  trees: Object.freeze([
    // 오두막 뒤 서·북서 숲
    { x: -34.0, z: 26.5, species: 'oak', scale: 1.05, seed: 1101 },
    { x: -51.0, z: 7.0, species: 'oak', scale: 0.95, seed: 1102 },
    { x: -45.5, z: 14.5, species: 'pine', scale: 0.9, seed: 1103 },
    { x: -28.0, z: 24.0, species: 'oak', scale: 1.12, seed: 1104 },
    { x: -33.0, z: 25.5, species: 'pine', scale: 0.95, seed: 1105 },
    { x: -39.0, z: 27.0, species: 'oak', scale: 1.08, seed: 1106 },
    { x: -26.5, z: -11.5, species: 'oak', scale: 0.9, seed: 1107 },
    { x: -43.5, z: -13.5, species: 'pine', scale: 0.92, seed: 1108 },
    { x: -26.5, z: 29.0, species: 'oak', scale: 1.0, seed: 1109 },
    // 오두막 앞 큰 참나무(시안의 상징수) — 오두막 서·남쪽을 프레임
    { x: -28.6, z: 22.8, species: 'oak', scale: 1.22, seed: 1110 },
    { x: -27.2, z: 26.4, species: 'oak', scale: 0.9, seed: 1111 },
    // 마을 북·북서 숲
    { x: -15.6, z: -15.4, species: 'oak', scale: 0.98, seed: 1201 },
    { x: -20.5, z: -9.6, species: 'pine', scale: 0.9, seed: 1202 },
    { x: -3.0, z: -19.4, species: 'oak', scale: 1.02, seed: 1203 },
    { x: 8.6, z: -18.2, species: 'pine', scale: 0.95, seed: 1204 },
    { x: 15.4, z: -13.6, species: 'oak', scale: 0.95, seed: 1205 },
    { x: -25.0, z: -2.0, species: 'pine', scale: 0.94, seed: 1206 },
    { x: -18.0, z: 0.5, species: 'oak', scale: 0.9, seed: 1207 },
    // 마을 동쪽 숲
    { x: 18.2, z: -3.5, species: 'oak', scale: 1.0, seed: 1301 },
    { x: 18.6, z: 9.4, species: 'oak', scale: 0.94, seed: 1302 },
    { x: 16.2, z: 15.2, species: 'pine', scale: 0.9, seed: 1303 },
    { x: 22.5, z: -8.5, species: 'pine', scale: 0.96, seed: 1304 },
    { x: 24.5, z: 2.5, species: 'oak', scale: 0.92, seed: 1305 },
    // 남쪽 숲
    { x: -46.0, z: 19.5, species: 'oak', scale: 0.92, seed: 1401 },
    { x: 18.5, z: 17.0, species: 'oak', scale: 1.0, seed: 1402 },
    { x: 6.4, z: 18.4, species: 'oak', scale: 0.96, seed: 1403 },
    { x: 20.5, z: 30.5, species: 'pine', scale: 0.9, seed: 1404 },
    { x: -19.5, z: 27.0, species: 'oak', scale: 0.95, seed: 1405 },
    { x: 22.0, z: 20.0, species: 'pine', scale: 0.94, seed: 1406 },
    // 구릉(동쪽 사냥터 길가·북쪽 능선) 침엽수
    { x: 12.5, z: -26.0, species: 'pine', scale: 1.0, seed: 1501 },
    { x: 20.5, z: -22.5, species: 'pine', scale: 0.92, seed: 1502 },
    { x: -4.0, z: -31.0, species: 'pine', scale: 1.0, seed: 1503 },
    { x: 8.0, z: -33.0, species: 'pine', scale: 0.94, seed: 1504 },
    { x: 28.0, z: -15.0, species: 'pine', scale: 0.96, seed: 1505 },
    { x: 31.0, z: -4.0, species: 'pine', scale: 0.9, seed: 1506 },
    { x: 29.0, z: 11.0, species: 'oak', scale: 0.9, seed: 1507 },
    { x: 35.0, z: 0.5, species: 'pine', scale: 0.92, seed: 1508 },
    { x: -17.0, z: -24.0, species: 'pine', scale: 0.95, seed: 1509 },
    { x: -12.0, z: -31.5, species: 'pine', scale: 0.9, seed: 1510 },
    { x: 17.0, z: 28.0, species: 'pine', scale: 0.92, seed: 1511 },
    { x: -52.5, z: -1.5, species: 'pine', scale: 0.92, seed: 1512 }
  ])
});

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-26 확장 기준표 — 목책·마을 안전지대 / 서쪽 농장·밀밭·풍차 /
   남쪽 시냇물·아치 다리·물레방아 / 생활 소품 / 중세 조각 나무 간판 4종
   ═══════════════════════════════════════════════════════════════════════════ */
/** 마을 외곽 통나무 목책(palisade) 형상 — 목책 메시·안전지대·문 4곳이 모두 이 표 하나를 읽는다. */
export const PALISADE = Object.freeze({
  rx: 19.5, rz: 18.5, cz: -0.5,
  bulge: Object.freeze({ phi: 0.58, half: 0.26, amount: 4.6 }),   // 남동 잡화점 채마밭 바깥 굽이
  gates: Object.freeze([
    Object.freeze({ id: 'east', path: 'east', halfW: 2.15, style: 'main' }),
    Object.freeze({ id: 'cabin', path: 'cabin', halfW: 1.45, style: 'cabin' }),
    Object.freeze({ id: 'north', path: 'north', halfW: 1.55, style: 'minor' }),
    Object.freeze({ id: 'south', path: 'south', halfW: 1.55, style: 'minor' })
  ])
});

export function palisadeRadius(phi) {
  const r = 1 / Math.hypot(Math.cos(phi) / PALISADE.rx, Math.sin(phi) / PALISADE.rz);
  const B = PALISADE.bulge;
  const t = (phi - B.phi) / B.half;
  return r + (t > -1 && t < 1 ? B.amount * (0.5 + 0.5 * Math.cos(t * Math.PI)) : 0);
}
export function palisadePoint(phi) {
  const r = palisadeRadius(phi);
  return [Math.cos(phi) * r, PALISADE.cz + Math.sin(phi) * r];
}
/** 길 폴리라인과 목책 타원의 교차점 — 문의 중심과 진행 방향 */
export function findPalisadeGate(pathDef) {
  if (!pathDef) return null;
  const f = (a, b, t) => {
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    const phi = Math.atan2(z - PALISADE.cz, x);
    return Math.hypot(x, z - PALISADE.cz) - palisadeRadius(phi);
  };
  for (let i = 0; i < pathDef.pts.length - 1; i++) {
    const a = pathDef.pts[i], b = pathDef.pts[i + 1];
    const fa = f(a, b, 0), fb = f(a, b, 1);
    if (fa * fb > 0) continue;
    let lo = 0, hi = 1;
    for (let k = 0; k < 36; k++) { const m = (lo + hi) / 2; if (f(a, b, m) * fa > 0) lo = m; else hi = m; }
    const t = (lo + hi) / 2;
    const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x, z, phi: Math.atan2(z - PALISADE.cz, x), tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len };
  }
  return null;
}

/** 마을 안전지대 — 목책 타원 안쪽 + 문 4곳 통로(문 기둥 사이 ~ 바깥 2.6m)까지 100% 차단.
 *  박지훈 님 지시(2026-12-25): "몹들이 마을로 못 들어오게 해" · "울타리 안으로 못 오게".
 *  적 몬스터(늑대·들개 등) 스폰·추격 가드는 isInVillageSafeZone(x, z) 한 줄이면 된다. */
export const SAFE_ZONE_GATE_DEPTH = 2.6;
export const VILLAGE_SAFE_ZONE = Object.freeze({
  id: 'hometown_palisade_safe_zone',
  cx: 0, cz: PALISADE.cz, rx: PALISADE.rx, rz: PALISADE.rz,
  bulge: PALISADE.bulge,
  gateDepth: SAFE_ZONE_GATE_DEPTH,
  gates: Object.freeze(PALISADE.gates.map((g) => {
    const hit = findPalisadeGate(LAYOUT.paths.find((p) => p.id === g.path));
    const phi = hit ? hit.phi : 0;
    const R = palisadeRadius(phi);
    return Object.freeze({
      id: g.id, style: g.style, path: g.path, halfW: g.halfW, depth: SAFE_ZONE_GATE_DEPTH,
      x: hit ? hit.x : 0, z: hit ? hit.z : PALISADE.cz + R, phi, R,
      dirX: Math.cos(phi), dirZ: Math.sin(phi)
    });
  })),
  radiusAt: palisadeRadius,
  /** 점(x,z)이 안전지대 안쪽(반경 r 여유 포함)인가 — 목책 타원 내부 또는 문 4곳 통로 */
  contains(x, z, r = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return false;
    const dx = x - this.cx, dz = z - this.cz;
    const d = Math.hypot(dx, dz);
    if (d <= palisadeRadius(Math.atan2(dz, dx)) + r) return true;
    // 문 4곳 통로 — 문 중심에서 반경 방향 u(바깥 +), 접선 방향 v
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      const u = (x - g.x) * g.dirX + (z - g.z) * g.dirZ;
      const v = -(x - g.x) * g.dirZ + (z - g.z) * g.dirX;
      if (u >= -0.5 && u <= g.depth + r && Math.abs(v) <= g.halfW + r) return true;
    }
    return false;
  }
});
/** 점(x,z)이 마을 안전지대 안쪽인가 — 몹(늑대·들개) 진입/스폰 차단용 공개 API */
export function isInVillageSafeZone(x, z, r = 0) { return VILLAGE_SAFE_ZONE.contains(x, z, r); }

/** 서쪽 농장·목가 구역 기준표 — 황금 밀밭 · 풍차 · 허수아비 · 건초 더미 · 낮은 돌담 · 손수레 */
export const FARM = Object.freeze({
  /* 2026-12-26 밀밭 v2(박지훈 님 "동그란...", "경계선 이상하고", "울타리추가") —
     원형 타원(pizza pan) 폐기 → 직사각형 밭(남·동·북 변은 곧게, 북서 모서리만 풍차 기단을 감싸도록 챔퍼한 5각형).
     poly = 밭흙·밀 영역(시계 반대 방향, 동결). inWheatField · 밭흙 알파 페더 · 밀 심기 · 울타리가 모두 이 하나를 읽는다. */
  field: Object.freeze({
    x: -37.4, z: 1.7, rx: 7.6, rz: 7.7,                      // 직사각형 경계 상자 중심·반폭(x 15.2m × z 15.4m)
    poly: Object.freeze([
      Object.freeze([-45.0, 9.4]), Object.freeze([-29.8, 9.4]), Object.freeze([-29.8, -6.0]),
      Object.freeze([-43.55, -6.0]), Object.freeze([-45.0, -4.35])
    ]),
    fenceOffset: 0.36,                                        // 밭 경계 바깥으로 띄운 낮은 나무 울타리 거리(m)
    fenceGates: Object.freeze([
      Object.freeze({ id: 'east', side: 1, center: Object.freeze([-29.8, 5.0]), width: 2.4 }),
      Object.freeze({ id: 'south', side: 0, center: Object.freeze([-40.4, 9.4]), width: 2.2 })
    ]),
    wheatHMin: 0.54, wheatHMax: 0.68, rowSpacing: 0.62, plantSpacing: 0.15, count: 2400, countLow: 900
  }),
  windmill: Object.freeze({ x: -47.0, z: -7.5, ry: 0.62, towerH: 6.0, sailRadius: 5.4, hubY: 7.45, spin: 0.42 }),
  scarecrow: Object.freeze({ x: -39.4, z: 7.6, ry: 0.42, h: 1.95 }),
  haystacks: Object.freeze([
    Object.freeze({ x: -30.4, z: 12.0, r: 1.05, h: 1.65 }),
    Object.freeze({ x: -28.6, z: 13.6, r: 0.92, h: 1.42 }),
    Object.freeze({ x: -31.2, z: 14.0, r: 0.88, h: 1.32 }),
    Object.freeze({ x: -42.6, z: 11.8, r: 0.78, h: 1.1 })
  ]),
  cart: Object.freeze({ x: -28.3, z: 10.5, ry: -0.62 }),
  stoneWall: Object.freeze([
    Object.freeze({ id: 'south', pts: Object.freeze([Object.freeze([-46.6, 10.6]), Object.freeze([-42.4, 13.4]), Object.freeze([-38.0, 15.1]), Object.freeze([-33.6, 15.9]), Object.freeze([-30.0, 15.2])]) }),
    Object.freeze({ id: 'west', pts: Object.freeze([Object.freeze([-50.2, 6.4]), Object.freeze([-49.6, 0.8]), Object.freeze([-47.6, -4.0])]) })
  ])
});

/** 남쪽 시냇물 · 아치형 나무 다리 · 물레방아 방앗간 기준표 */
export const BROOK = Object.freeze({
  width: 4.3,
  pts: Object.freeze([
    Object.freeze([-21.2, 27.1]), Object.freeze([-17.0, 26.4]), Object.freeze([-12.0, 25.4]), Object.freeze([-7.0, 24.5]),
    Object.freeze([-2.5, 23.9]), Object.freeze([0.15, 23.5]), Object.freeze([4.6, 22.8]), Object.freeze([9.0, 22.1]),
    Object.freeze([12.4, 21.6]), Object.freeze([15.2, 22.4]), Object.freeze([18.6, 24.3]), Object.freeze([22.0, 26.9]),
    Object.freeze([25.4, 29.7]), Object.freeze([28.2, 32.6])
  ]),
  pond: Object.freeze({ x: -23.5, z: 27.4, rx: 3.4, rz: 2.5 }),
  bridge: Object.freeze({ x: 0.15, z: 23.5, ry: 0.331, span: 7.4, width: 2.6, rise: 0.72 }),
  watermill: Object.freeze({ x: 12.6, z: 17.8, ry: Math.PI, w: 4.6, d: 3.6, wallH: 2.3 }),
  waterwheel: Object.freeze({ x: 12.6, z: 21.5, r: 1.85, hubY: 1.92, spin: 0.62, paddles: 12 })
});

/** 생활 소품 기준표 — 빨랫줄 3 · 나무 게시판 · 돌 벤치 2 (실제 메시는 buildVillageLife 가 만든다) */
export const VILLAGE_LIFE = Object.freeze({
  clotheslines: Object.freeze([
    Object.freeze({ id: 'inn', a: Object.freeze([-12.0, -5.3]), b: Object.freeze([-9.4, -3.3]), h: 2.42, sag: 0.42, cloths: 8 }),
    Object.freeze({ id: 'south', a: Object.freeze([-7.2, 8.0]), b: Object.freeze([-5.0, 6.4]), h: 2.35, sag: 0.38, cloths: 7 }),
    Object.freeze({ id: 'store', a: Object.freeze([9.2, 7.6]), b: Object.freeze([11.0, 8.4]), h: 2.4, sag: 0.4, cloths: 7 })
  ]),
  noticeBoard: Object.freeze({ x: 7.7, z: 6.3, ry: facePlaza(7.7, 6.3), w: 1.85, h: 1.12 }),
  stoneBenches: Object.freeze([
    Object.freeze({ x: 5.0, z: 7.9, ry: facePlaza(5.0, 7.9), len: 1.5 }),
    Object.freeze({ x: -8.0, z: 9.6, ry: facePlaza(-8.0, 9.6), len: 1.5 })
  ])
});

/** 건물 로컬 XZ → 월드 XZ (그룹 rotation.y = b.ry) */
function buildingWorldPoint(b, lx, lz) {
  const c = Math.cos(b.ry), s = Math.sin(b.ry);
  return { x: b.x + c * lx + s * lz, z: b.z - s * lx + c * lz };
}

/** 중세 조각 나무 간판 4종 — 단철 브래킷 + 사슬 + 조각 문양 나무판.
 *  평소에는 떠 있는 아이콘 0개(월드 표식 없음) · 플레이어가 5m 안에 오면
 *  sampleSignLabel(x, z) 가 1줄 라벨(Noto Serif KR)을 페이드인 값과 함께 돌려준다. */
export const SIGN_LABEL_RADIUS = 5.0;
export const SIGN_LABEL_FADE_MARGIN = 1.6;
export const SIGN_LABEL_FONT = '"Noto Serif KR", "Nanum Myeongjo", Georgia, serif';
const WOODEN_SIGN_DEFS = [
  { key: 'tavern', name: '여관 「잿빛 멧돼지」', line: '여관 「잿빛 멧돼지」 — 따뜻한 불과 스튜, 여행자의 잠자리', emblem: 'boarMug', shape: 'arch', buildingId: 'tavern', lx: -1.72, ly: 3.05, lz: 3.02, armLen: 0.92, hw: 0.42, hh: 0.47 },
  { key: 'blacksmith', name: '대장간 「브란의 화덕」', line: '대장간 「브란의 화덕」 — 말굽과 농기구를 벼려 내는 곳', emblem: 'hammerAnvil', shape: 'shield', buildingId: 'blacksmith', lx: 0.72, ly: 3.05, lz: 2.06, armLen: 0.95, hw: 0.42, hh: 0.47 },
  { key: 'store', name: '잡화점 「만물상」', line: '잡화점 「만물상」 — 산나물·양초·쇠못, 없는 게 없는 잡화', emblem: 'pouchLantern', shape: 'notch', buildingId: 'store', lx: 1.96, ly: 2.92, lz: 2.17, armLen: 0.82, hw: 0.40, hh: 0.46 },
  { key: 'chief', name: '촌장집', line: '촌장집 — 마을의 촌장이 사는 오래된 하프팀버 집', emblem: 'lanternScroll', shape: 'oval', buildingId: 'cottageNorth', lx: -2.58, ly: 2.95, lz: 2.17, armLen: 0.80, hw: 0.40, hh: 0.46 }
];
export const WOODEN_SIGNS = Object.freeze(Object.fromEntries(WOODEN_SIGN_DEFS.map((d) => {
  const b = LAYOUT[d.buildingId];
  const wall = buildingWorldPoint(b, d.lx, d.lz);
  const bcx = (d.armLen || 0.92) - (d.hw || 0.42) - 0.07;      // 나무판 중심의 벽면 로컬 x
  const g = buildingWorldPoint(b, d.lx + bcx, d.lz + 1.0);    // 나무판 앞 지면 — 5m 근접 판정 닻
  return [d.key, Object.freeze({
    id: d.key, key: d.key, name: d.name, line: d.line, emblem: d.emblem, shape: d.shape, buildingId: d.buildingId,
    local: Object.freeze({ x: d.lx, y: d.ly, z: d.lz }),
    wall: Object.freeze({ x: wall.x, y: getTerrainHeight(b.x, b.z) - 0.02 + d.ly, z: wall.z }),
    anchor: Object.freeze({ x: g.x, z: g.z }),
    radius: SIGN_LABEL_RADIUS
  })];
})));
/** 5m 근접 1줄 라벨 — 반경 안이면 { id, name, text, font, dist, alpha(0..1), visible }, 밖이면 null */
export function sampleSignLabel(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  let best = null, bestD = Infinity;
  const keys = Object.keys(WOODEN_SIGNS);
  for (let i = 0; i < keys.length; i++) {
    const s = WOODEN_SIGNS[keys[i]];
    const d = Math.hypot(x - s.anchor.x, z - s.anchor.z);
    if (d < bestD) { bestD = d; best = s; }
  }
  if (!best || bestD >= SIGN_LABEL_RADIUS) return null;
  const alpha = 1 - smoothstep01((bestD - (SIGN_LABEL_RADIUS - SIGN_LABEL_FADE_MARGIN)) / SIGN_LABEL_FADE_MARGIN);
  return { id: best.id, name: best.name, text: best.line, font: SIGN_LABEL_FONT, dist: +bestD.toFixed(3), alpha: +alpha.toFixed(3), visible: alpha > 0.004 };
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-26 — 1막 고향 마을 NPC 3종(대장장이·잡화상·여관 주인) HF SF3D 2K .glb (PR #801 규약)
   · 메쉬 정면 = -Z → rotation.y = facePlaza + π (광장/플레이어 방향을 바라봄)
   · 정규화 높이 0.99 · 발바닥 y = -0.5 → bbox 실측으로 높이 스케일 + 발밑 원점 스냅(발바닥 0)
   · 약한 숨쉬기(breath) — 발밑 피벗의 Y 스케일 1 ± 0.008 · reducedMotion 이면 정지
   · 근접 거리 체크 + 이름 말풍선(sampleNpcLabel · NPC_LABEL_RADIUS) — 4.8m 안에서 페이드인
   · NPC 자리는 기존 건물/노점 충돌체 안쪽 → COLLISION.circles 무수정(플레이어가 NPC 몸을 뚫고 지나갈 수 없음)
   ═══════════════════════════════════════════════════════════════════════════ */
export const NPC_ASSETS = Object.freeze({
  blacksmith: 'assets/glb/npc-blacksmith.glb',
  generalMerchant: 'assets/glb/npc-general-merchant.glb',
  innkeeper: 'assets/glb/npc-innkeeper.glb'
});
export const NPC_LABEL_RADIUS = 4.8;
export const NPC_LABEL_FADE_MARGIN = 1.4;
export const NPC_BREATH = Object.freeze({ amp: 0.008, speed: 1.55 });
export const NPC_LABEL_FONT = '"Noto Serif KR", "Nanum Myeongjo", Georgia, serif';
/** NPC 정면(-Z)을 광장(기본 0, 0.5) 방향으로 돌리는 yaw — facePlaza + π 를 (-π, π] 로 정규화 */
function npcFacingYaw(x, z, tx = LAYOUT.plaza.x, tz = LAYOUT.plaza.z) {
  const y = facePlaza(x, z, tx, tz) + Math.PI;
  return Math.atan2(Math.sin(y), Math.cos(y));
}
const NPC_DEFS = [
  /* 대장장이 — 대장간 「브란의 화덕」 열린 앞기둥 자리(로컬 0.3, 1.9) · 석판 바닥 +0.06
   * 2026-12-26 미세 겹침 정리 — 화덕 위 ! 퀘스트 마커와 이름 말풍선이 겹치지 않게 말풍선 높이를 살짝 내린다(labelLift 0.13) */
  { id: 'blacksmith', assetKey: 'blacksmith', role: '대장장이', name: '대장장이 브란', building: 'blacksmith', lx: 0.3, lz: 1.9, height: 1.76, floorOffset: 0.06, phase: 0.0, labelLift: 0.13,
    line: '대장장이 브란 — 화덕의 불을 지키는 마을 대장장이. 말굽과 농기구를 벼려 낸다' },
  /* 잡화상 — 잡화점 「만물상」 노점 카운터 오른쪽 끝(노점 로컬 1.96, 0.19) · 광장과 가장 가까운 자리
   * 2026-12-26 미세 겹침 정리 — 나무 게시판 뒤에 가려지던 전신이 깔끔히 보이게 광장 쪽으로 반 걸음(+0.55m) 앞으로 */
  { id: 'generalMerchant', assetKey: 'generalMerchant', role: '잡화상', name: '잡화상 마를렌', building: 'storeStall', lx: 1.96, lz: 0.19, height: 1.70, floorOffset: 0.0, phase: 1.9, plazaStep: 0.55,
    line: '잡화상 마를렌 — 잡화점 「만물상」 노점의 상인. 산나물·양초·쇠못, 없는 게 없는 잡화' },
  /* 여관 주인 — 여관 「잿빛 멧돼지」 문 왼쪽 앞(여관 로컬 -0.95, 3.55) · 문 오른쪽 벽등/벤치와 겹침 0 */
  { id: 'innkeeper', assetKey: 'innkeeper', role: '여관 주인', name: '여관 주인 헬레나', building: 'tavern', lx: -0.95, lz: 3.55, height: 1.66, floorOffset: 0.0, phase: 3.7,
    line: '여관 주인 헬레나 — 여관 「잿빛 멧돼지」의 주인. 따뜻한 불과 스튜가 여행자를 맞는다' }
];
/** 마을 NPC 3종 배치 기준표(동결) — 좌표·yaw·높이·발밑 높이·근접 말풍선 반경 */
export const VILLAGE_NPCS = Object.freeze(NPC_DEFS.map((d) => {
  const b = LAYOUT[d.building];
  const p = buildingWorldPoint(b, d.lx, d.lz);
  /* 광장 쪽으로 plazaStep(m) 만큼 앞으로 — 게시판 뒤에 가려진 잡화상 전신 노출(2026-12-26) */
  const step = d.plazaStep || 0;
  if (step) {
    const px = LAYOUT.plaza.x - p.x, pz = LAYOUT.plaza.z - p.z, pl = Math.hypot(px, pz) || 1;
    p.x += px / pl * step; p.z += pz / pl * step;
  }
  const gy = getTerrainHeight(p.x, p.z);
  const labelLift = d.labelLift != null ? d.labelLift : 0.34;
  return Object.freeze({
    id: d.id, assetKey: d.assetKey, role: d.role, name: d.name, line: d.line, glb: NPC_ASSETS[d.assetKey],
    building: d.building, local: Object.freeze({ x: d.lx, z: d.lz }), plazaStep: step,
    x: p.x, z: p.z, groundY: gy, floorOffset: d.floorOffset, y: gy + d.floorOffset,
    height: d.height, yaw: npcFacingYaw(p.x, p.z), phase: d.phase, radius: NPC_LABEL_RADIUS,
    labelLift: labelLift, labelY: gy + d.floorOffset + d.height + labelLift
  });
}));
/** NPC 근접 거리 체크 — 반경 안이면 { id, name, role, text, font, dist, alpha(0..1), visible }, 밖이면 null */
export function sampleNpcLabel(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  let best = null, bestD = Infinity;
  for (let i = 0; i < VILLAGE_NPCS.length; i++) {
    const n = VILLAGE_NPCS[i];
    const d = Math.hypot(x - n.x, z - n.z);
    if (d < bestD) { bestD = d; best = n; }
  }
  if (!best || bestD >= NPC_LABEL_RADIUS) return null;
  const alpha = 1 - smoothstep01((bestD - (NPC_LABEL_RADIUS - NPC_LABEL_FADE_MARGIN)) / NPC_LABEL_FADE_MARGIN);
  return { id: best.id, name: best.name, role: best.role, text: best.line, font: NPC_LABEL_FONT, dist: +bestD.toFixed(3), alpha: +alpha.toFixed(3), visible: alpha > 0.004 };
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-28 #66 — 고향 마을 일반 주민 5명 (기존 Batch 16·24 인간 NPC .glb 재사용 · 새 생성 0 · AI 호출 0)
   · 밭길 · 광장 동쪽(여신 성소 곁) · 남쪽 광장 · 동쪽 길목 · 우물 뒤편을 천천히 순회하며
     짧은 일상 대사를 말풍선으로 한 줄씩 띄운다(100% 로컬 — 비용 0 · 지연 0).
   · 동선은 마을 충돌체(건물·우물·모닥불·가로등·소품) + 여신 성소(반경 2.35) + 파수견 순찰길 +
     거점 이동 포탈(9.4,-1.0) · 개인 귀환 포탈(-9.8,0.3) + 기존 NPC 3종 자리와 겹침 0 (검증 완료).
   ═══════════════════════════════════════════════════════════════════════════ */
export const RESIDENT_ASSETS = Object.freeze({
  herbalist: 'assets/models/batch16/b16-npc-alchemist-sf3d.glb',
  sister: 'assets/models/batch16/b16-npc-chapel-nun-sf3d.glb',
  scholar: 'assets/models/batch24/b24-arden-scholar-sf3d.glb',
  watchman: 'assets/models/batch24/b24-arden-crossbow-guard-sf3d.glb',
  traveller: 'assets/models/batch16/b16-npc-port-captain-sf3d.glb'
});
export const RESIDENT_SPEECH = Object.freeze({ radius: 17.0, nearRadius: 6.5, bubbleHold: 4.6, bubbleGapMin: 6.0, bubbleGapMax: 11.0 });
export const RESIDENTS = Object.freeze([
  Object.freeze({
    id: 'herbalist', assetKey: 'herbalist', name: '약초꾼 토머스', role: '약초꾼', height: 1.72, phase: 0.7,
    speed: 0.86, waitMin: 2.2, waitMax: 5.0,
    route: Object.freeze([Object.freeze([-10.5, 2.5]), Object.freeze([-12.0, 5.5]), Object.freeze([-13.5, 7.5]), Object.freeze([-12.5, 7.0]), Object.freeze([-10.5, 5.0])]),
    lines: Object.freeze(['이 길을 따라가면 서쪽 밀밭이 나오지. 올해 이삭이 참 좋아.', '약초는 서두르면 뿌리가 상해. 한 숨 돌리고 캐야지.', '저녁 바람이 차졌어. 등불을 조금 일찍 켜 둬야겠군.'])
  }),
  Object.freeze({
    id: 'sister', assetKey: 'sister', name: '수녀 아그네스', role: '성소지기', height: 1.66, phase: 2.1,
    speed: 0.78, waitMin: 2.6, waitMax: 5.4,
    route: Object.freeze([Object.freeze([7.5, 1.5]), Object.freeze([7.0, -1.5]), Object.freeze([6.0, -3.5]), Object.freeze([3.0, -3.5]), Object.freeze([6.0, -2.0]), Object.freeze([7.0, -0.5])]),
    lines: Object.freeze(['여신님의 등불은 꺼지지 않았어요. 오늘도 광장을 지켜 봅니다.', '기도하러 오셨나요? 마음이 무거울 땐 잠시 불 앞에 앉아 보세요.', '성소의 룬이 밤마다 조금씩 더 밝아지는 것 같아요.'])
  }),
  Object.freeze({
    id: 'scholar', assetKey: 'scholar', name: '마을 서기 고든', role: '마을 서기', height: 1.70, phase: 3.4,
    speed: 0.80, waitMin: 2.8, waitMax: 5.6,
    route: Object.freeze([Object.freeze([6.0, 9.5]), Object.freeze([9.0, 10.5]), Object.freeze([11.5, 10.5]), Object.freeze([13.0, 9.5]), Object.freeze([10.5, 9.5])]),
    lines: Object.freeze(['게시판의 옛 기록을 정리하고 있네. 동쪽 망루 소식은 아직 없군.', '아덴성의 길은 아직 멀다네. 발걸음을 헛되지 않게 기록해 두게.', '마을의 서른 해 기록 — 우물이 생긴 것도 내 글씨라네.'])
  }),
  Object.freeze({
    id: 'watchman', assetKey: 'watchman', name: '경비병 로크', role: '마을 경비', height: 1.78, phase: 4.6,
    speed: 0.95, waitMin: 2.0, waitMax: 4.6,
    route: Object.freeze([Object.freeze([13.0, -0.5]), Object.freeze([15.0, -0.5]), Object.freeze([17.5, 0.0]), Object.freeze([18.0, 2.0]), Object.freeze([15.5, 1.5]), Object.freeze([13.5, -0.5])]),
    lines: Object.freeze(['동쪽 문 밖으로 들짐승이 늘었어. 밤길은 조심하시게.', '이 길목이 마을의 동쪽 목줄이라네. 내가 지키지.', '갑옷 소리가 거슬리면 미안하네. 묵직해야 든든하지.'])
  }),
  Object.freeze({
    id: 'traveller', assetKey: 'traveller', name: '행상인 바르트', role: '행상인', height: 1.74, phase: 5.9,
    speed: 0.84, waitMin: 2.4, waitMax: 5.2,
    route: Object.freeze([Object.freeze([-3.5, -1.5]), Object.freeze([-6.5, -2.0]), Object.freeze([-8.0, -1.0]), Object.freeze([-7.0, -2.5])]),
    lines: Object.freeze(['여행은 언제나 첫 냄새가 낯설고 마지막 냄새가 익숙하지요.', '좋은 물건은 다음 달에 다시 오겠습니다. 약속은 지키지요.', '이 마을 우물물은 먼 길을 건너온 사람이 마시면 더 달지요.'])
  })
]);

/* ═══════════════════════════════════════════════════════════════════════════
   본편 1막(act1.html) 직결합용 공개 API — 지형 높이 · 충돌 경계 · 스폰 좌표
     import { getHeight, isBlocked, COLLISION, SPAWNS } from './src/act1/act1_hometown_darkengine.js';
   ═══════════════════════════════════════════════════════════════════════════ */
/** 지형 높이 질의 — getTerrainHeight 의 공개 별칭(플레이어·몬스터·소품·카메라가 모두 이 함수만 샘플) */
export function getHeight(x, z) { return getTerrainHeight(x, z); }

/** 원형 충돌체 17개(기존 마을) — 동결. 2026-12-26 확장 충돌체는 EXPANSION_CIRCLES 로 뒤에 붙는다. */
const BASE_CIRCLES = Object.freeze([
  Object.freeze({ id: 'cabin', label: '아버지의 오두막', x: -24.4, z: 16.0, r: 3.5 }),
  Object.freeze({ id: 'tavern', label: '여관 「잿빛 멧돼지」', x: LAYOUT.tavern.x, z: LAYOUT.tavern.z, r: 4.9 }),
  Object.freeze({ id: 'blacksmith', label: '대장장간 「브란의 화덕」', x: LAYOUT.blacksmith.x, z: LAYOUT.blacksmith.z, r: 3.9 }),
  Object.freeze({ id: 'store', label: '잡화점 「만물상」', x: LAYOUT.store.x, z: LAYOUT.store.z, r: 3.7 }),
  Object.freeze({ id: 'storeStall', label: '잡화점 노점', x: LAYOUT.storeStall.x, z: LAYOUT.storeStall.z, r: 2.1 }),
  Object.freeze({ id: 'cottageNorth', label: '민가(복)', x: LAYOUT.cottageNorth.x, z: LAYOUT.cottageNorth.z, r: 3.5 }),
  Object.freeze({ id: 'cottageSouth', label: '민가(남)', x: LAYOUT.cottageSouth.x, z: LAYOUT.cottageSouth.z, r: 3.4 }),
  Object.freeze({ id: 'well', label: '강돌 우물', x: LAYOUT.well.x, z: LAYOUT.well.z, r: 1.35 }),
  Object.freeze({ id: 'campfire', label: '모닥불', x: LAYOUT.campfire.x, z: LAYOUT.campfire.z, r: 1.0 }),
  Object.freeze({ id: 'signpost', label: '갈림길 표지판', x: LAYOUT.signpost.x, z: LAYOUT.signpost.z, r: 0.4 }),
  Object.freeze({ id: 'cart', label: '나무 수레', x: LAYOUT.cart.x, z: LAYOUT.cart.z, r: 1.15 }),
  Object.freeze({ id: 'lamp0', label: '가로등 1', x: LAYOUT.lamps[0].x, z: LAYOUT.lamps[0].z, r: 0.32 }),
  Object.freeze({ id: 'lamp1', label: '가로등 2', x: LAYOUT.lamps[1].x, z: LAYOUT.lamps[1].z, r: 0.32 }),
  Object.freeze({ id: 'lamp2', label: '가로등 3', x: LAYOUT.lamps[2].x, z: LAYOUT.lamps[2].z, r: 0.32 }),
  Object.freeze({ id: 'lamp3', label: '가로등 4', x: LAYOUT.lamps[3].x, z: LAYOUT.lamps[3].z, r: 0.32 }),
  Object.freeze({ id: 'lamp4', label: '가로등 5', x: LAYOUT.lamps[4].x, z: LAYOUT.lamps[4].z, r: 0.32 }),
  Object.freeze({ id: 'lamp5', label: '가로등 6', x: LAYOUT.lamps[5].x, z: LAYOUT.lamps[5].z, r: 0.32 })
]);
/** 2026-12-26 확장 충돌체 — 농장(풍차·건초·허수아비·손수레) · 물레방아 · 게시판 · 돌 벤치 · 빨랫줄 기둥 */
const EXPANSION_CIRCLES = Object.freeze([
  Object.freeze({ id: 'windmill', label: '서쪽 풍차', x: FARM.windmill.x, z: FARM.windmill.z, r: 2.75 }),
  ...FARM.haystacks.map((h, i) => Object.freeze({ id: 'haystack' + i, label: '건초 더미 ' + (i + 1), x: h.x, z: h.z, r: +(h.r + 0.08).toFixed(2) })),
  Object.freeze({ id: 'scarecrow', label: '허수아비', x: FARM.scarecrow.x, z: FARM.scarecrow.z, r: 0.42 }),
  Object.freeze({ id: 'farmCart', label: '농장 손수레', x: FARM.cart.x, z: FARM.cart.z, r: 1.1 }),
  Object.freeze({ id: 'watermill', label: '물레방아 방앗간', x: BROOK.watermill.x, z: BROOK.watermill.z, r: 2.9 }),
  Object.freeze({ id: 'waterwheel', label: '물레방아 바퀴', x: BROOK.waterwheel.x, z: BROOK.waterwheel.z, r: 1.15 }),
  Object.freeze({ id: 'noticeBoard', label: '나무 게시판', x: VILLAGE_LIFE.noticeBoard.x, z: VILLAGE_LIFE.noticeBoard.z, r: 0.95 }),
  ...VILLAGE_LIFE.stoneBenches.map((b, i) => Object.freeze({ id: 'stoneBench' + i, label: '돌 벤치 ' + (i + 1), x: b.x, z: b.z, r: 0.72 })),
  ...VILLAGE_LIFE.clotheslines.flatMap((cl) => [
    Object.freeze({ id: 'clothPost_' + cl.id + '0', label: '빨랫줄 기둥', x: cl.a[0], z: cl.a[1], r: 0.22 }),
    Object.freeze({ id: 'clothPost_' + cl.id + '1', label: '빨랫줄 기둥', x: cl.b[0], z: cl.b[1], r: 0.22 })
  ])
]);

/** 충돌 기준표 — 걸을 수 있는 경계 + 원형 충돌체(건물·우물·모닥불·소품·2026-12-26 확장 구역). 반경 r 여유 포함. */
export const COLLISION = Object.freeze({
  // 서쪽 농장·풍차(x -53)·남쪽 시냇물 다리(z 40)·동쪽 초원(x 42)·북쪽 숲길(z -38)까지 걸어 다닐 수 있다
  bounds: Object.freeze({ minX: -54, maxX: 46, minZ: -42, maxZ: 40 }),
  circles: Object.freeze([...BASE_CIRCLES, ...EXPANSION_CIRCLES])
});
/** 점(x,z)이 경계 밖이거나 원형 충돌체(반경 r 여유)에 걸리면 해당 id(경계는 'bounds')를 돌린다.
 *  NaN·Infinity 등 비유한 좌표는 'invalid' 로 막는다. */
export function isBlocked(x, z, r = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return 'invalid';
  const b = COLLISION.bounds;
  if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return 'bounds';
  const cs = COLLISION.circles;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz < (c.r + r) * (c.r + r)) return c.id;
  }
  return null;
}

/** 건물 지붕·기단 발자국(처마 여유 포함 원) — "지붕 위 늑대/들개 스폰" 사전 차단 검증에 쓴다. */
export const BUILDING_FOOTPRINTS = Object.freeze([
  Object.freeze({ id: 'cabin', label: '아버지의 오두막', x: -24.4, z: 16.0, r: 4.7 }),
  Object.freeze({ id: 'tavern', label: '여관 「잿빛 멧돼지」', x: LAYOUT.tavern.x, z: LAYOUT.tavern.z, r: 5.9 }),
  Object.freeze({ id: 'blacksmith', label: '대장간 「브란의 화덕」', x: LAYOUT.blacksmith.x, z: LAYOUT.blacksmith.z, r: 4.3 }),
  Object.freeze({ id: 'store', label: '잡화점 「만물상」', x: LAYOUT.store.x, z: LAYOUT.store.z, r: 4.2 }),
  Object.freeze({ id: 'storeStall', label: '잡화점 노점', x: LAYOUT.storeStall.x, z: LAYOUT.storeStall.z, r: 2.6 }),
  Object.freeze({ id: 'cottageNorth', label: '촌장집(민가 북)', x: LAYOUT.cottageNorth.x, z: LAYOUT.cottageNorth.z, r: 4.0 }),
  Object.freeze({ id: 'cottageSouth', label: '민가(남)', x: LAYOUT.cottageSouth.x, z: LAYOUT.cottageSouth.z, r: 3.9 }),
  Object.freeze({ id: 'watermill', label: '물레방아 방앗간', x: BROOK.watermill.x, z: BROOK.watermill.z, r: 3.2 }),
  Object.freeze({ id: 'windmill', label: '서쪽 풍차', x: FARM.windmill.x, z: FARM.windmill.z, r: 3.1 })
]);
/** 밀밭 5각형 경계의 바깥쪽 법선 변 테이블 — 직사각형 + 북서 챔퍼(안쪽이면 sd<0) */
const WHEAT_FIELD_EDGES = (() => {
  const poly = FARM.field.poly, n = poly.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez) || 1;
    out.push(Object.freeze({ ax: a[0], az: a[1], nx: -ez / len, nz: ex / len }));
  }
  return Object.freeze(out);
})();
/** 밀밭 경계 부호 거리 — 안쪽은 음수(경계까지 거리), 바깥은 양수(m). 직사각형 밭 판정의 단일 기준. */
export function wheatFieldSd(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 1e9;
  let d = -1e9;
  for (let i = 0; i < WHEAT_FIELD_EDGES.length; i++) {
    const e = WHEAT_FIELD_EDGES[i];
    const v = (x - e.ax) * e.nx + (z - e.az) * e.nz;
    if (v > d) d = v;
  }
  return d;
}
/** 황금 밀밭(직사각형 5각형) 안(가장자리 여유 r 포함)인가 — 2026-12-26 밀밭 v2: 새 직사각형 경계와 1:1 일치 · 밀밭 내 몹 스폰 0 가드 */
export function inWheatField(x, z, r = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return false;
  return wheatFieldSd(x, z) <= r;
}
/** 확장 마을 농가·개울 구역(밀밭·풍차·물레방아·시내·건초·손수레)인가 — 몬스터 스폰 금지 구역.
 *  마을 안전지대(목책 안) 밖이라도 서쪽 농가·남쪽 개울은 주민 생활 구역이라 몹이 서지 않는다. */
export function inExpandedVillageGrounds(x, z, r = 0) {
  if (inWheatField(x, z, r)) return true;
  if (Math.hypot(x - FARM.windmill.x, z - FARM.windmill.z) < 4.8 + r) return true;
  if (Math.hypot(x - BROOK.watermill.x, z - BROOK.watermill.z) < 4.4 + r) return true;
  if (inBrookChannel(x, z, r + 0.8)) return true;
  if (inBrookPond(x, z, r + 0.8)) return true;
  for (let i = 0; i < FARM.haystacks.length; i++) if (Math.hypot(x - FARM.haystacks[i].x, z - FARM.haystacks[i].z) < FARM.haystacks[i].r + 0.8 + r) return true;
  if (Math.hypot(x - FARM.cart.x, z - FARM.cart.z) < 1.9 + r) return true;
  for (let w = 0; w < FARM.stoneWall.length; w++) if (distToPolylinePts(x, z, FARM.stoneWall[w].pts) < 0.9 + r) return true;
  return false;
}
/** 몬스터 스폰 적합 판정 — 비유한 좌표 · 경계/충돌체 · 마을 안전지대(목책 안+문 4곳) · 건물 지붕 발자국 · 확장 마을 밀밭/농가/개울이면 false.
 *  act1 몬스터 스포너가 늑대·들개를 소환하기 전에 한 번 부르면 지붕 위·울타리 안·밀밭 안 스폰 0건이 보장된다. */
export function isValidMonsterSpawn(x, z, r = 0.45) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r)) return false;
  if (isBlocked(x, z, r) !== null) return false;
  if (isInVillageSafeZone(x, z, r)) return false;
  if (inExpandedVillageGrounds(x, z, r)) return false;
  for (let i = 0; i < BUILDING_FOOTPRINTS.length; i++) {
    const f = BUILDING_FOOTPRINTS[i];
    const dx = x - f.x, dz = z - f.z;
    if (dx * dx + dz * dz < (f.r + r) * (f.r + r)) return false;
  }
  return true;
}

/* ═══════════════════════════════════════════════════════════════════════════
   목책 울타리 실제 충돌 — 2026-12-26 박지훈 님 실플레이 지적("울타리 통과하더라") 반영
     · VILLAGE_SAFE_ZONE 의 목책 타원(19.5 × 18.5)과 문 4곳 통로(depth 2.6m)를 그대로 재사용
     · 문 통로(|v| ≤ halfW - r) 밖에서는 타원 벽 반경 방향으로만 클램프 → 접선 이동은 유지(부드러운 슬라이드)
     · 문 기둥 쪽(|v| > halfW - r)은 통로 안쪽으로 밀어 문틀 통과를 막는다
   ═══════════════════════════════════════════════════════════════════════════ */
export const PALISADE_WALL = Object.freeze({ thickness: 0.36, playerRadius: 0.38, gateDepth: SAFE_ZONE_GATE_DEPTH, gateInsideStart: 0.75 });
/** 점(x,z)이 문 통로(문 중심에서 반경 방향 u · 접선 방향 v) 안인지 — 없으면 null */
export function palisadeGateAt(x, z, rad = 0) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(rad)) return null;
  const gates = VILLAGE_SAFE_ZONE.gates;
  for (let i = 0; i < gates.length; i++) {
    const g = gates[i];
    const dx = x - g.x, dz = z - g.z;
    const u = dx * g.dirX + dz * g.dirZ;
    const v = -dx * g.dirZ + dz * g.dirX;
    if (u >= -PALISADE_WALL.gateInsideStart && u <= g.depth + 0.02 && Math.abs(v) <= g.halfW + rad) return { gate: g, u, v };
  }
  return null;
}
/** 플레이어 이동 해석 — 이전(px,pz) → 제안(nx,nz). 반환 { x, z, blocked, slide, gate, side }
 *  · 문 4곳 통로 안: 통과 허용, 문 기둥(반폭 - r) 안쪽으로만 클램프
 *  · 그 밖: 시작점이 안쪽이면 d ≤ R(φ) - r, 바깥쪽이면 d ≥ R(φ) + 두께 + r 로 클램프(접선 성분은 그대로 = 벽을 따라 미끄러짐) */
export function resolvePalisadeMove(px, pz, nx, nz, r = PALISADE_WALL.playerRadius) {
  const out = { x: nx, z: nz, blocked: false, slide: false, gate: null, side: null };
  if (!Number.isFinite(px) || !Number.isFinite(pz) || !Number.isFinite(nx) || !Number.isFinite(nz) || !Number.isFinite(r)) return out;
  const C = VILLAGE_SAFE_ZONE, T = PALISADE_WALL.thickness;
  /* 1) 후보가 문 통로 안 — 문 통로 폭(|v| ≤ halfW)까지 들어오면 통과, 문 기둥은 막는다 */
  const gc = palisadeGateAt(nx, nz, 0);
  if (gc) {
    const lim = Math.max(0.2, gc.gate.halfW - r);
    out.gate = gc.gate.id;
    if (Math.abs(gc.v) > lim) {
      const v = Math.sign(gc.v) * lim;
      const g = gc.gate;
      out.x = g.x + gc.u * g.dirX - v * g.dirZ;
      out.z = g.z + gc.u * g.dirZ + v * g.dirX;
      out.blocked = true; out.slide = true; out.side = 'gate-post';
    }
    return out;
  }
  /* 2) 통로 밖 — 타원 벽 반경 방향 클램프 */
  const d0x = px - C.cx, d0z = pz - C.cz;
  const d0 = Math.hypot(d0x, d0z);
  const R0 = palisadeRadius(Math.atan2(d0z, d0x));
  const inside = d0 <= R0;                       // 시작점이 벽 안쪽인가(벽 두께 대역 포함)
  out.side = inside ? 'inside' : 'outside';
  const dx = nx - C.cx, dz = nz - C.cz;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return out;
  const R = palisadeRadius(Math.atan2(dz, dx));
  const dd = inside ? Math.min(d, Math.max(0.5, R - r)) : Math.max(d, R + T + r);
  if (Math.abs(dd - d) > 1e-9) {
    out.x = C.cx + (dx / d) * dd;
    out.z = C.cz + (dz / d) * dd;
    out.blocked = true; out.slide = true;
  }
  return out;
}
/** 점(x,z)이 목책 벽 두께 대역(통로 제외)에 걸리는가 — QA·프리필터용 */
export function isAtPalisadeWall(x, z, r = PALISADE_WALL.playerRadius) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (palisadeGateAt(x, z, 0)) return false;
  const C = VILLAGE_SAFE_ZONE;
  const dx = x - C.cx, dz = z - C.cz;
  const d = Math.hypot(dx, dz), R = palisadeRadius(Math.atan2(dz, dx));
  return d > R - r && d < R + PALISADE_WALL.thickness + r;
}

/** 1막 진입·전환 스폰 좌표 — y 는 지형 높이 질의로 계산, yaw 는 바라보는 방향(rad) */
export const SPAWNS = Object.freeze({
  // 오두막 문밖(흙길 시작점) — 동쪽(+X)을 바라보며 마을 길로 나선다
  cabinDoor: Object.freeze({ x: -19.3, z: 16.0, y: getTerrainHeight(-19.3, 16.0), yaw: Math.PI / 2 }),
  // 마을 광장 남쪽 입구 — 모닥불을 바라보며 북쪽(−Z)
  squareCenter: Object.freeze({ x: 0.0, z: 4.2, y: getTerrainHeight(0.0, 4.2) + 0.03, yaw: Math.PI }),
  // 대장간 앞 빈터 — 화덕을 향해 북동쪽
  forge: Object.freeze({ x: 6.0, z: -5.3, y: getTerrainHeight(6.0, -5.3), yaw: 2.34 }),
  // 동쪽 사냥터 출구(동쪽 초원으로 이어지는 흙길 위) — 동쪽(+X)
  fieldExit: Object.freeze({ x: 17.0, z: 2.3, y: getTerrainHeight(17.0, 2.3), yaw: -Math.PI / 2 }),
  // 2026-12-26 확장 — 남쪽 시냇물 아치 다리 북단(마을 남문 쪽) · 서쪽 농장 밀밭 입구
  bridgeNorth: Object.freeze({ x: 0.15, z: 20.0, y: getTerrainHeight(0.15, 20.0), yaw: 0.33 }),
  farmGate: Object.freeze({ x: -26.8, z: 8.6, y: getTerrainHeight(-26.8, 8.6), yaw: -Math.PI / 2 })
});

/** 카메라 프리셋 — 궤도(구면) 좌표: target 기준 theta(방위, 0=+Z 남쪽) · phi(고도각, 0=수평) · dist(m) · fov(도) */
export const CAMERA_PRESETS = Object.freeze({
  overview: Object.freeze({ label: '전체 조감', icon: '🏞️', target: [-14.5, 2.4, 6.0], theta: 0.44, phi: 0.26, dist: 60.0, fov: 44 }),
  cabin: Object.freeze({ label: '아버지 오두막', icon: '🏡', target: [-22.6, 2.3, 15.6], theta: 0.8, phi: 0.17, dist: 13.5, fov: 40 }),
  square: Object.freeze({ label: '마을 광장', icon: '🔥', target: [0.4, 1.6, 0.5], theta: 0.62, phi: 0.30, dist: 20.5, fov: 42 }),
  forge: Object.freeze({ label: '대장간', icon: '🔨', target: [8.2, 1.7, -6.2], theta: -0.74, phi: 0.27, dist: 13.6, fov: 40 })
});
export const PRESET_IDS = Object.freeze(Object.keys(CAMERA_PRESETS));

/** 2026-12-26 확장 시점 프리셋 — 서쪽 밀밭·풍차 / 남쪽 시냇물·물레방아 / 북쪽 소나무 숲 / 여관 조각 간판 */
export const VIEW_PRESETS = Object.freeze({
  wheatWindmill: Object.freeze({ label: '서쪽 밀밭·풍차', icon: '🌾', target: [-41.0, 2.4, 1.5], theta: 0.559, phi: 0.336, dist: 20.0, fov: 46 }),
  brookWaterwheel: Object.freeze({ label: '시냇물·물레방아', icon: '💧', target: [7.2, 1.8, 22.0], theta: -0.40, phi: 0.24, dist: 18.5, fov: 42 }),
  northPines: Object.freeze({ label: '북쪽 소나무 숲', icon: '🌲', target: [0.5, 3.2, -27.0], theta: 0.10, phi: 0.27, dist: 40.0, fov: 44 }),
  innSign: Object.freeze({ label: '여관 조각 간판', icon: '🪧', target: [-6.4, 2.5, -6.7], theta: 0.72, phi: 0.10, dist: 9.5, fov: 40 })
});
export const ALL_VIEW_PRESETS = Object.freeze(Object.assign({}, CAMERA_PRESETS, VIEW_PRESETS));
export const VIEW_PRESET_IDS = Object.freeze(Object.keys(ALL_VIEW_PRESETS));

/** 실존 GLB (assets/models/props/) — 상대 경로는 모듈 위치 기준으로 해석한다. */
export const ASSET_PATHS = Object.freeze({
  anvil: 'assets/models/props/prop-anvil-sf3d.glb',
  weaponRack: 'assets/models/props/prop-weapon-rack-sf3d.glb',
  woodenCart: 'assets/models/props/prop-wooden-cart-sf3d.glb',
  campfirePot: 'assets/models/props/prop-campfire-pot-sf3d.glb',
  lampPost: 'assets/models/props/prop-lamp-post-sf3d.glb',
  signpost: 'assets/models/props/prop-signpost-sf3d.glb'
});

/* ═══════════════════════════════════════════════════════════════════════════
   시드 PRNG · 주기 노이즈 (Math.random 금지 · 텍스처 타일링)
   ═══════════════════════════════════════════════════════════════════════════ */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function ihash2(x, y, seed) {
  let h = Math.imul((x | 0) + 0x9e3779b9, 374761393) ^ Math.imul((y | 0) + 0x85ebca6b, 668265263) ^ Math.imul((seed | 0) + 0x27d4eb2f, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 주기적 값 노이즈 — u,v ∈ [0,1) 에서 px×py 격자 주기로 완벽 타일링 */
function pn(u, v, px, py, seed) {
  const x = u * px, y = v * py;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wx = ((x0 % px) + px) % px, wy = ((y0 % py) + py) % py;
  const wx1 = (wx + 1) % px, wy1 = (wy + 1) % py;
  const a = ihash2(wx, wy, seed), b = ihash2(wx1, wy, seed);
  const c = ihash2(wx, wy1, seed), d = ihash2(wx1, wy1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function pfbm(u, v, px, py, seed, oct = 3) {
  let s = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * pn(u, v, Math.max(1, px << i), Math.max(1, py << i), seed + i * 101);
    tot += amp; amp *= 0.5;
  }
  return s / tot;
}
function c8(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }

/* ═══════════════════════════════════════════════════════════════════════════
   절차 PBR 텍스처 팩토리 — 알베도(map) + 노멀(normalMap) + 거칠기(roughnessMap)
   fn(u,v) → { r,g,b, h(0..1 높이), rough(0..1) }
   ═══════════════════════════════════════════════════════════════════════════ */
function createPBRFactory(registry) {
  function register(tex) { registry.push(tex); return tex; }
  function mkDataTex(data, size, srgb) {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return register(t);
  }
  /** fn 으로 알베도·노멀·거칠기 3장을 한 번에 굽는다. */
  function createPBR(size, fn, opts = {}) {
    const N = size;
    const hgt = new Float32Array(N * N);
    const albedo = new Uint8Array(N * N * 4);
    const rough = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N;
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N;
        const s = fn(u, v);
        const i = y * N + x;
        hgt[i] = s.h;
        albedo[i * 4] = c8(s.r); albedo[i * 4 + 1] = c8(s.g); albedo[i * 4 + 2] = c8(s.b); albedo[i * 4 + 3] = 255;
        const r8 = Math.round(clamp(s.rough, 0, 1) * 255);
        rough[i * 4] = r8; rough[i * 4 + 1] = r8; rough[i * 4 + 2] = r8; rough[i * 4 + 3] = 255;
      }
    }
    const nrm = new Uint8Array(N * N * 4);
    const strength = opts.strength === undefined ? 2.2 : opts.strength;
    for (let y = 0; y < N; y++) {
      const yd = ((y - 1 + N) % N) * N, yu = ((y + 1) % N) * N, yc = y * N;
      for (let x = 0; x < N; x++) {
        const xl = (x - 1 + N) % N, xr = (x + 1) % N;
        const dx = (hgt[yc + xl] - hgt[yc + xr]) * strength;
        const dy = (hgt[yd + x] - hgt[yu + x]) * strength;
        let nx = dx, ny = dy, nz = 1;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const i = (yc + x) * 4;
        nrm[i] = Math.round((nx * 0.5 + 0.5) * 255);
        nrm[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nrm[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        nrm[i + 3] = 255;
      }
    }
    return {
      map: mkDataTex(albedo, N, true),
      normalMap: mkDataTex(nrm, N, false),
      roughnessMap: mkDataTex(rough, N, false)
    };
  }
  /** 1채널(알파/그라디언트) DataTexture — alphaMap · 가산 글로우 */
  function createAlphaTex(w, h, fn, opts = {}) {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const c = fn(u, v);
        const i = (y * w + x) * 4;
        data[i] = c[0] & 255; data[i + 1] = c[1] & 255; data[i + 2] = c[2] & 255; data[i + 3] = c.length > 3 ? (c[3] & 255) : 255;
      }
    }
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.wrapS = opts.wrapS || THREE.RepeatWrapping;
    t.wrapT = opts.wrapT || THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = opts.mip === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = opts.mip !== false;
    t.anisotropy = 4;
    if (opts.srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return register(t);
  }
  return { register, createPBR, createAlphaTex };
}

/* ═══════════════════════════════════════════════════════════════════════════
   절차 PBR 텍스처 12종 — 마른 풀밭 · 짓밟힌 흙길 · 이끼 낀 자갈 광장 · 강돌 석조 ·
   풍화된 목재(널빤지/들보/통나무) · 회벽 · 지붕 널 · 나무껍질 · 털 · 천막 줄무늬
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTextures(factory) {
  const { createPBR, createAlphaTex } = factory;

  /* 포식성 보로노이 — 셀 경계 거리(edge) 로 자갈·강돌 모양을 만든다 */
  function voronoi(u, v, cells, seed) {
    const x = u * cells, y = v * cells;
    const xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 9, d2 = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = xi + ox, cy = yi + oy;
        const wxc = ((cx % cells) + cells) % cells, wyc = ((cy % cells) + cells) % cells;
        const px = cx + 0.5 + (ihash2(wxc, wyc, seed) - 0.5) * 0.86;
        const py = cy + 0.5 + (ihash2(wxc, wyc, seed + 17) - 0.5) * 0.86;
        const d = Math.hypot(x - px, y - py);
        if (d < d1) { d2 = d1; d1 = d; id = wxc + wyc * cells; }
        else if (d < d2) { d2 = d; }
      }
    }
    return { d1, d2, id, edge: d2 - d1 };
  }

  const T = {};

  /* 1) 필거나 푸른 올리브·골든 그린 풀밭 — 큰 패치 변주 + 바람결 잎결 + 햇빛 팁 (마른 누런 갈대밭 금지) */
  T.grass = createPBR(256, (u, v) => {
    const n1 = pfbm(u, v, 2, 2, 11, 3);
    const n2 = pfbm(u, v, 5, 5, 37, 2);
    const blades = pn(u, v, 96, 26, 53) * 0.55 + pn(u, v, 54, 18, 71) * 0.45;
    const fine = pn(u, v, 128, 128, 97);
    // 푸른 잔디 기본 — 타일 반복이 도드라지지 않게 대비는 낮추고, 색 변주는 정점 색(다중 스케일)이 맡는다
    const t = smoothstep01((n1 - 0.35) / 0.35);
    let r = lerp(78, 108, t), g = lerp(118, 148, t), b = lerp(50, 64, t);
    const yel = smoothstep01((n2 - 0.52) / 0.3) * 0.26;
    r = lerp(r, 138, yel); g = lerp(g, 156, yel); b = lerp(b, 72, yel);
    const deep = smoothstep01((0.45 - n2) / 0.26) * 0.3;
    r = lerp(r, 60, deep); g = lerp(g, 100, deep); b = lerp(b, 44, deep);
    const sh = 0.88 + 0.22 * blades + 0.08 * (fine - 0.5);
    r *= sh; g *= sh; b *= sh;
    const tip = Math.max(0, pn(u, v, 90, 30, 131) - 0.72) * 3.2;
    r += 26 * tip; g += 34 * tip; b += 14 * tip;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.3 + blades * 0.55 + fine * 0.1, rough: 0.86 + 0.1 * fine };
  }, { strength: 1.9 });

  /* 2) 짓밟힌 흙길 — 밝은 모래흔 흙·자갈·습기 밴 패치 */
  T.dirt = createPBR(256, (u, v) => {
    const n1 = pfbm(u, v, 3, 3, 211, 3);
    const n2 = pfbm(u, v, 9, 9, 223, 2);
    const grit = pn(u, v, 120, 120, 227);
    let peb = 0, pebShade = 0;
    const gx = 9, gy = 9;
    const cx = Math.floor(u * gx), cy = Math.floor(v * gy);
    if (ihash2(((cx % gx) + gx) % gx, ((cy % gy) + gy) % gy, 233) > 0.5) {
      const wcx = ((cx % gx) + gx) % gx, wcy = ((cy % gy) + gy) % gy;
      const px = (cx + 0.25 + 0.5 * ihash2(wcx, wcy, 239)) / gx, py = (cy + 0.25 + 0.5 * ihash2(wcx, wcy, 241)) / gy;
      const rr = 0.012 + 0.02 * ihash2(wcx, wcy, 251);
      const d = Math.hypot(u - px, v - py) / rr;
      if (d < 1) { peb = Math.sqrt(1 - d * d); pebShade = 0.7 + 0.5 * ihash2(wcx, wcy, 257); }
    }
    let r = lerp(136, 178, n1), g = lerp(108, 144, n1), b = lerp(76, 104, n1);
    const damp = smoothstep01((n2 - 0.54) / 0.2);
    r = lerp(r, r * 0.76, damp); g = lerp(g, g * 0.74, damp); b = lerp(b, b * 0.72, damp);
    const sh = 0.86 + 0.24 * grit + 0.1 * n2;
    r *= sh; g *= sh; b *= sh;
    if (peb > 0) { r = lerp(r, 186 * pebShade, peb); g = lerp(g, 172 * pebShade, peb); b = lerp(b, 148 * pebShade, peb); }
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.35 + n2 * 0.2 + grit * 0.12 + peb * 0.55, rough: 0.9 + 0.08 * grit - peb * 0.12 };
  }, { strength: 2.3 });

  /* 3) 이끼 낀 자갈 광장 — 보로노이 강돌 + 이음매 흙 + 습한 이끼 */
  T.cobble = createPBR(256, (u, v) => {
    const vo = voronoi(u, v, 7, 311);
    const stone = smoothstep01((vo.edge - 0.03) / 0.07);
    const hsh = ihash2(vo.id, 7, 331);
    const shade = 0.78 + 0.42 * hsh;
    const tone = ihash2(vo.id, 13, 337);
    let r = 128 * shade * (0.95 + 0.12 * tone), g = 120 * shade, b = 108 * shade * (1.06 - 0.14 * tone);
    const grain = pn(u, v, 60, 60, 347);
    const sh = 0.88 + 0.22 * grain;
    r *= sh; g *= sh; b *= sh;
    const mr = 74 + 20 * grain, mg = 68 + 18 * grain, mb = 58 + 14 * grain;
    r = lerp(mr, r, stone); g = lerp(mg, g, stone); b = lerp(mb, b, stone);
    const mossN = pfbm(u, v, 3, 3, 353, 2);
    const moss = smoothstep01((mossN - 0.52) / 0.16) * (1 - stone * 0.82);
    r = lerp(r, 68, moss * 0.85); g = lerp(g, 90, moss * 0.85); b = lerp(b, 42, moss * 0.85);
    const dome = Math.sqrt(Math.max(0, stone));
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.18 + dome * 0.62 + grain * 0.08 + moss * 0.05, rough: lerp(0.96, 0.68 + 0.14 * grain, stone) };
  }, { strength: 3.0 });

  /* 4) 강돌 석조(기단·굴뚝·우물) — 불규칙 가로 줄 + 둥근 강돌 + 줄눈 이끼 */
  const SROWS = [0.22, 0.17, 0.21, 0.16, 0.24];
  const SCOUNTS = [3, 4, 3, 4, 3];
  T.stone = createPBR(256, (u, v) => {
    let acc = 0, row = 0, ly = 0;
    for (let i = 0; i < SROWS.length; i++) {
      if (v < acc + SROWS[i] || i === SROWS.length - 1) { row = i; ly = clamp((v - acc) / SROWS[i], 0, 1); break; }
      acc += SROWS[i];
    }
    const cnt = SCOUNTS[row];
    const xs = u * cnt;
    const ci = Math.floor(xs);
    const wc = ((ci % cnt) + cnt) % cnt;
    const jitA = (ihash2(wc, row, 401) - 0.5) * 0.34;
    const jitB = (ihash2((wc + 1) % cnt, row, 401) - 0.5) * 0.34;
    const fx = xs - ci;
    const lx = clamp((fx - jitA) / (1 + jitB - jitA), 0, 1);
    const id = wc + row * 31;
    const cx = (0.5 - Math.abs(lx - 0.5)) * (1 / cnt);
    const cy = (0.5 - Math.abs(ly - 0.5)) * SROWS[row];
    const cr = 0.045;
    const qx = Math.max(0, cr - cx), qy = Math.max(0, cr - cy);
    const edgeR = Math.min(Math.min(lx, 1 - lx) * (1 / cnt), Math.min(ly, 1 - ly) * SROWS[row], cr - Math.hypot(qx, qy));
    const stone = smoothstep01((edgeR - 0.004) / 0.02);
    const hsh = ihash2(id, 3, 409);
    const shade = 0.76 + 0.44 * hsh;
    const tone = ihash2(id, 9, 419);
    let r = 134 * shade * (0.95 + 0.12 * tone), g = 124 * shade, b = 110 * shade * (1.05 - 0.14 * tone);
    const grain = pn(u, v, 70, 70, 431);
    const sh = 0.86 + 0.26 * grain;
    r *= sh; g *= sh; b *= sh;
    const mr = 62 + 20 * grain, mg = 56 + 18 * grain, mb = 48 + 14 * grain;
    r = lerp(mr, r, stone); g = lerp(mg, g, stone); b = lerp(mb, b, stone);
    const mossN = pfbm(u, v, 2, 3, 439, 2);
    const moss = smoothstep01((mossN - 0.55) / 0.14) * (1 - stone * 0.8);
    r = lerp(r, 66, moss * 0.8); g = lerp(g, 88, moss * 0.8); b = lerp(b, 44, moss * 0.8);
    const dome = Math.sqrt(Math.max(0, stone));
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.15 + dome * 0.6 + grain * 0.1, rough: lerp(0.96, 0.72 + 0.12 * grain, stone) };
  }, { strength: 3.0 });

  /* 5) 풍화된 목재 널빤지(세로널 + 나뭇결 + 옹이 + 균열) — 하프팀버 벽·문·널빤지 */
  T.timber = createPBR(256, (u, v) => {
    const planks = 5;
    const xs = u * planks, pi = Math.floor(xs), fx = xs - pi;
    const seam = Math.min(fx, 1 - fx);
    const seamMask = smoothstep01((seam - 0.012) / 0.03);
    const plankTint = 0.82 + 0.30 * ihash2(pi, 5, 503);
    const g1 = pfbm(u, v, 42, 3, 511, 2);
    const g2 = pn(u, v, 24, 2, 521);
    const rings = 0.5 + 0.5 * Math.sin((g2 * 5.2 + g1 * 3.1) * 6.28318);
    const knot1 = Math.hypot((fx - (0.3 + 0.4 * ihash2(pi, 1, 531))) * 0.22, (v - ihash2(pi, 2, 541)) * 0.9);
    const knot = smoothstep01((0.035 - knot1) / 0.03);
    let r = 120, g = 86, b = 56;
    const sh = 0.78 + 0.34 * g1 + 0.14 * rings * (g1 - 0.4);
    r *= plankTint * sh; g *= plankTint * sh * 0.96; b *= plankTint * sh * 0.9;
    const grey = smoothstep01((pfbm(u, v, 3, 2, 547, 2) - 0.5) / 0.25) * 0.35;
    r = lerp(r, 128, grey); g = lerp(g, 116, grey); b = lerp(b, 98, grey);
    r = lerp(r, 62, knot * 0.8); g = lerp(g, 44, knot * 0.8); b = lerp(b, 30, knot * 0.8);
    const crackN = Math.abs(pn(u, v, 30, 3, 557) - 0.5);
    const crack = smoothstep01((0.018 - crackN) / 0.012) * (0.5 + 0.5 * g1);
    r *= 1 - crack * 0.55; g *= 1 - crack * 0.55; b *= 1 - crack * 0.55;
    const gap = 1 - seamMask;
    r = lerp(r, 34, gap * 0.85); g = lerp(g, 24, gap * 0.85); b = lerp(b, 16, gap * 0.85);
    const h = clamp(0.25 + seamMask * 0.35 + g1 * 0.22 + rings * 0.06 - crack * 0.18 - knot * 0.05, 0, 1);
    return { r: c8(r), g: c8(g), b: c8(b), h, rough: 0.82 + 0.12 * (1 - g1) };
  }, { strength: 2.4 });

  /* 6) 들보·기둥용 짙은 참나무(결이 길이 방향) */
  T.beam = createPBR(256, (u, v) => {
    const g1 = pfbm(u, v, 30, 3, 601, 2);
    const g2 = pn(u, v, 16, 2, 607);
    const rings = 0.5 + 0.5 * Math.sin((g2 * 4.6 + g1 * 3.4) * 6.28318);
    const wear = pfbm(u, v, 5, 3, 613, 2);
    let r = 112, g = 78, b = 48;
    const sh = 0.76 + 0.36 * g1 + 0.14 * rings * (g1 - 0.35);
    r *= sh; g *= sh * 0.96; b *= sh * 0.9;
    const worn = smoothstep01((wear - 0.5) / 0.22) * 0.35;
    r = lerp(r, 140, worn); g = lerp(g, 116, worn); b = lerp(b, 86, worn);
    const crackN = Math.abs(pn(u, v, 26, 3, 617) - 0.5);
    const crack = smoothstep01((0.02 - crackN) / 0.012);
    r *= 1 - crack * 0.5; g *= 1 - crack * 0.5; b *= 1 - crack * 0.5;
    return { r: c8(r), g: c8(g), b: c8(b), h: clamp(0.35 + g1 * 0.3 + rings * 0.08 - crack * 0.2, 0, 1), rough: 0.8 + 0.14 * (1 - g1) };
  }, { strength: 2.6 });

  /* 7) 통나무 벽 — 햇빛에 바랜 꿀빛 통나무결(결이 길이 방향) */
  T.log = createPBR(256, (u, v) => {
    const g1 = pfbm(u, v, 34, 2, 631, 2);
    const g2 = pn(u, v, 14, 1, 637);
    const rings = 0.5 + 0.5 * Math.sin((g2 * 5.0 + g1 * 3.0) * 6.28318);
    const weather = pfbm(u, v, 4, 2, 641, 2);
    let r = 150, g = 112, b = 72;
    const sh = 0.78 + 0.34 * g1 + 0.16 * rings * (g1 - 0.35);
    r *= sh; g *= sh * 0.96; b *= sh * 0.9;
    const grey = smoothstep01((weather - 0.52) / 0.22) * 0.42;
    r = lerp(r, 148, grey); g = lerp(g, 134, grey); b = lerp(b, 112, grey);
    const crackN = Math.abs(pn(u, v, 22, 2, 643) - 0.5);
    const crack = smoothstep01((0.022 - crackN) / 0.012);
    r *= 1 - crack * 0.5; g *= 1 - crack * 0.5; b *= 1 - crack * 0.5;
    return { r: c8(r), g: c8(g), b: c8(b), h: clamp(0.4 + g1 * 0.28 + rings * 0.08 - crack * 0.2, 0, 1), rough: 0.82 + 0.12 * (1 - g1) };
  }, { strength: 2.4 });

  /* 8) 회벽(하프팀버 인필) — 따뜻한 크림 석회 + 흙손 자국 + 얼룩 + 실금 */
  T.plaster = createPBR(256, (u, v) => {
    const n1 = pfbm(u, v, 3, 3, 701, 3);
    const n2 = pfbm(u, v, 7, 7, 709, 2);
    const trowel = pn(u, v, 40, 8, 719) * 0.5 + pn(u, v, 16, 40, 727) * 0.5;
    let r = 206, g = 190, b = 158;
    const sh = 0.9 + 0.14 * n1 + 0.08 * trowel;
    r *= sh; g *= sh; b *= sh;
    const stain = smoothstep01((pfbm(u, v, 5, 2, 733, 2) - 0.56) / 0.2) * 0.5;
    r = lerp(r, 168, stain); g = lerp(g, 150, stain); b = lerp(b, 118, stain);
    const cr = Math.abs(pn(u, v, 6, 6, 739) - 0.5);
    const crack = smoothstep01((0.012 - cr) / 0.008);
    r *= 1 - crack * 0.35; g *= 1 - crack * 0.35; b *= 1 - crack * 0.35;
    return { r: c8(r), g: c8(g), b: c8(b), h: clamp(0.5 + trowel * 0.18 + n2 * 0.12 - crack * 0.2, 0, 1), rough: 0.88 + 0.08 * n2 };
  }, { strength: 1.7 });

  /* 9) 지붕 널 — 겹겹 매열 + 이끼 낀 풍화 목널 */
  T.shingle = createPBR(256, (u, v) => {
    const ROWS = 7, COLS = 7;
    const vy = v * ROWS, ri = Math.floor(vy), fy = vy - ri;
    const off = (ri % 2) * 0.5;
    const ux = u * COLS + off, ci = Math.floor(ux), fx = ux - ci;
    const id = (((ci % COLS) + COLS) % COLS) + (((ri % ROWS) + ROWS) % ROWS) * 17;
    const hsh = ihash2(id, 3, 811);
    const pal = [[116, 92, 66], [98, 96, 76], [86, 66, 48], [136, 112, 82], [106, 84, 58]];
    const p = pal[Math.floor(hsh * pal.length) % pal.length];
    const grain = pn(u, v, 60, 24, 821);
    let r = p[0] * (0.84 + 0.3 * grain), g = p[1] * (0.84 + 0.3 * grain), b = p[2] * (0.84 + 0.3 * grain);
    const gapU = Math.min(fx, 1 - fx);
    const gapMaskU = smoothstep01((gapU - 0.02) / 0.05);
    const bottomOverlap = smoothstep01(fy / 0.14);
    const shadow = 1 - (1 - bottomOverlap) * 0.55;
    r *= gapMaskU * shadow; g *= gapMaskU * shadow; b *= gapMaskU * shadow;
    const mossN = pfbm(u, v, 3, 3, 829, 2);
    const moss = smoothstep01((mossN - 0.54) / 0.16) * (0.5 + 0.5 * (1 - gapMaskU));
    r = lerp(r, 74, moss * 0.6); g = lerp(g, 94, moss * 0.6); b = lerp(b, 48, moss * 0.6);
    const h = clamp(0.15 + bottomOverlap * 0.5 + gapMaskU * 0.15 + grain * 0.15, 0, 1);
    return { r: c8(r), g: c8(g), b: c8(b), h, rough: 0.82 + 0.1 * (1 - gapMaskU) };
  }, { strength: 2.8 });

  /* 10) 나무껍질(폴백 줄기·소품) */
  T.bark = createPBR(256, (u, v) => {
    const ridge = pn(u, v, 18, 3, 907) * 0.6 + pn(u, v, 36, 5, 911) * 0.4;
    const crack = smoothstep01((0.42 - ridge) / 0.16);
    const fine = pn(u, v, 80, 40, 919);
    let r = 104, g = 80, b = 56;
    const sh = 0.62 + 0.7 * ridge + 0.14 * fine;
    const k = 1 - crack * 0.45;
    r = r * sh * k; g = g * sh * k; b = b * sh * k;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.2 + (1 - crack) * 0.6 + ridge * 0.2, rough: 0.92 + 0.06 * fine };
  }, { strength: 3.0 });

  /* 11) 털(파수견) — 부드러운 갈색 털결 */
  T.fur = createPBR(128, (u, v) => {
    const n1 = pn(u, v, 40, 12, 951) * 0.5 + pn(u, v, 24, 8, 953) * 0.5;
    const n2 = pfbm(u, v, 4, 4, 957, 2);
    let r = 150, g = 106, b = 62;
    const sh = 0.7 + 0.5 * n1 + 0.18 * (n2 - 0.5);
    r *= sh; g *= sh * 0.95; b *= sh * 0.82;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.4 + n1 * 0.3, rough: 0.9 + 0.06 * n2 };
  }, { strength: 1.8 });

  /* 12) 천막 줄무늬(진홍 · 크림) — 잡화점 차양 */
  T.awning = createPBR(256, (u, v) => {
    const stripes = 8;
    const s = Math.floor(u * stripes) % 2;
    const weave = (Math.sin(u * 600) * 0.5 + Math.sin(v * 600) * 0.5) * 0.04;
    const base = s === 0 ? [150, 52, 40] : [222, 206, 178];
    const shade = 0.86 + 0.2 * pn(u, v, 4, 4, 1009) + weave;
    return { r: c8(base[0] * shade), g: c8(base[1] * shade), b: c8(base[2] * shade), h: 0.5 + weave, rough: 0.95 };
  }, { strength: 1.2 });

  /* ── 알파/그라디언트 텍스처 ── */
  T.glow = createAlphaTex(64, 64, (u, v) => {
    const dx = u * 2 - 1, dy = v * 2 - 1;
    const d = Math.max(0, 1 - Math.hypot(dx, dy));
    const a = Math.pow(d, 1.9);
    return [255, 255, 255, Math.round(a * 255)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  T.blob = createAlphaTex(64, 64, (u, v) => {
    const dx = u * 2 - 1, dy = v * 2 - 1;
    const d = Math.max(0, 1 - Math.hypot(dx, dy));
    return [0, 0, 0, Math.round(Math.pow(d, 1.5) * 255)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  // 흙길 리본 가장자리 페더링(가로 alphaMap — 가운데 1, 양끝 0)
  T.ribbonAlpha = createAlphaTex(64, 8, (u) => {
    const a = Math.min(smoothstep01(u / 0.28), smoothstep01((1 - u) / 0.28));
    const g8 = Math.round(a * 255);
    return [g8, g8, g8, 255];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });

  // 광장 자갈 디스크 가장자리 페더링(원형)
  T.discAlpha = createAlphaTex(96, 96, (u, v) => {
    const d = Math.hypot(u * 2 - 1, v * 2 - 1);
    const a = 1 - smoothstep01((d - 0.84) / 0.14);
    const g8 = Math.round(a * 255);
    return [g8, g8, g8, 255];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  // 차양 처마 스캘럽 알파(둥근 물결 커트)
  T.scallopAlpha = createAlphaTex(128, 32, (u, v) => {
    const n = 6;
    const s = (u * n) % 1;
    const bulge = Math.sqrt(Math.max(0, 1 - Math.pow(2 * s - 1, 2)));
    const edge = 0.20 + 0.52 * bulge;      // 아래로 볼록한 스캘럽
    const yTop = 1 - v;                      // v=1(위) → 0
    const a = smoothstep01((yTop - (1 - edge)) / 0.05 + 0.5);
    const g8 = Math.round(clamp(a, 0, 1) * 255);
    return [g8, g8, g8, 255];
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping });

  // 풀 포기 카드(십자 빌보드) — 아래에서 위로 뻗은 푸른 풀잎 16가닥
  T.blade = (() => {
    const W = 64, H = 64;
    const data = new Uint8Array(W * H * 4);
    const rng = mulberry32(0xb1ade);
    const blades = [];
    for (let i = 0; i < 16; i++) {
      const baseX = 0.5 + (rng() - 0.5) * 0.44;
      const lean = (rng() - 0.5) * 0.46;
      const len = 0.55 + rng() * 0.42;
      const w = 0.022 + rng() * 0.018;
      const tint = rng();
      blades.push({ baseX, lean, len, w, tint });
    }
    for (let py = 0; py < H; py++) {
      const v = (py + 0.5) / H;
      for (let px = 0; px < W; px++) {
        const u = (px + 0.5) / W;
        let best = 0, br = 0, bg = 0, bb = 0;
        for (let i = 0; i < blades.length; i++) {
          const b = blades[i];
          const t = v / b.len;
          if (t < 0 || t > 1) continue;
          const cx = b.baseX + b.lean * t * t;
          const hw = b.w * (1 - t * 0.8);
          const d = Math.abs(u - cx);
          const cov = clamp((hw - d) * W * 0.5 + 0.5, 0, 1);
          if (cov > best) {
            best = cov;
            const g = 0.55 + 0.45 * b.tint;
            br = lerp(50, 130, t) * g; bg = lerp(100, 172, t) * g; bb = lerp(38, 70, t) * g;
          }
        }
        const i = (py * W + px) * 4;
        data[i] = c8(br); data[i + 1] = c8(bg); data[i + 2] = c8(bb); data[i + 3] = Math.round(best * 255);
      }
    }
    return factory.register(Object.assign(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), {
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
      colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  // 들꽃 카드 — 작은 흰·노랑 꽃송이 3개
  T.flower = (() => {
    const W = 64, H = 64;
    const data = new Uint8Array(W * H * 4);
    const heads = [[0.36, 0.66, [250, 244, 226]], [0.56, 0.82, [252, 216, 112]], [0.66, 0.58, [244, 238, 220]]];
    for (let py = 0; py < H; py++) {
      const v = (py + 0.5) / H;
      for (let px = 0; px < W; px++) {
        const u = (px + 0.5) / W;
        let r = 70, g = 96, b = 40, a = 0;
        // stem
        const sx = Math.abs(u - 0.5) - (0.5 - v) * 0.08;
        const stem = clamp((0.02 - sx) * W * 0.5 + 0.5, 0, 1) * (v < 0.72 ? 1 : 0);
        a = Math.max(a, stem * 0.9);
        for (const h of heads) {
          const d = Math.hypot(u - h[0], v - h[1]);
          const cov = clamp((0.085 - d) * W * 0.5 + 0.5, 0, 1);
          if (cov > 0.02) {
            const core = clamp((0.03 - d) * W * 0.5 + 0.5, 0, 1);
            const cr = lerp(h[2][0], 250, core), cg = lerp(h[2][1], 210, core), cb = lerp(h[2][2], 90, core);
            const na = a + cov * (1 - a);
            if (na > 1e-4) { r = (r * a + cr * cov * (1 - a)) / na; g = (g * a + cg * cov * (1 - a)) / na; b = (b * a + cb * cov * (1 - a)) / na; }
            a = na;
          }
        }
        const i = (py * W + px) * 4;
        data[i] = c8(r); data[i + 1] = c8(g); data[i + 2] = c8(b); data[i + 3] = Math.round(a * 255);
      }
    }
    return factory.register(Object.assign(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), {
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
      colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  // 잎 뭉치 카드(관목·폴백 수관) — 작은 타원 잎 여러 겹
  T.leafClump = (() => {
    const W = 64, H = 64;
    const data = new Uint8Array(W * H * 4);
    const rng = mulberry32(0x1eaf);
    const leaves = [];
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU, rr = Math.sqrt(rng()) * 0.36;
      leaves.push({ x: 0.5 + Math.cos(a) * rr, y: 0.5 + Math.sin(a) * rr * 0.82, rx: 0.07 + rng() * 0.05, ry: 0.035 + rng() * 0.02, rot: rng() * Math.PI, shade: 0.55 + rng() * 0.6 });
    }
    for (let py = 0; py < H; py++) {
      const v = (py + 0.5) / H;
      for (let px = 0; px < W; px++) {
        const u = (px + 0.5) / W;
        let best = 0, br = 70, bg = 110, bb = 40;
        for (let i = 0; i < leaves.length; i++) {
          const l = leaves[i];
          const dx = u - l.x, dy = v - l.y;
          const cs = Math.cos(l.rot), sn = Math.sin(l.rot);
          const lx = (dx * cs + dy * sn) / l.rx, ly = (-dx * sn + dy * cs) / l.ry;
          const q = Math.hypot(lx, ly);
          const cov = clamp((1 - q) * 5 + 0.5, 0, 1);
          if (cov > best) {
            best = cov;
            br = 62 * l.shade + 18; bg = 108 * l.shade + 14; bb = 38 * l.shade;
          }
        }
        const i = (py * W + px) * 4;
        data[i] = c8(br); data[i + 1] = c8(bg); data[i + 2] = c8(bb); data[i + 3] = Math.round(best * 255);
      }
    }
    return factory.register(Object.assign(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), {
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping,
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
      colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  /* 13) 불 켜진 창 — 따뜻한 호박빛 + 가장자리 식음 + 커튼 실루엣 (3변주) */
  T.window = [];
  for (let variant = 0; variant < 3; variant++) {
    T.window.push(factory.register((() => {
      const W = 64, H = 80;
      const data = new Uint8Array(W * H * 4);
      for (let py = 0; py < H; py++) {
        const v = (py + 0.5) / H;
        for (let px = 0; px < W; px++) {
          const u = (px + 0.5) / W;
          const dx = u - 0.5, dy = v - 0.46;
          const d = Math.hypot(dx * 1.1, dy);
          const core = Math.max(0, 1 - d * 1.55);
          let r = lerp(176, 255, core), g = lerp(104, 206, core), b = lerp(44, 128, core);
          // 커튼(양옆 어두운 실루엣)
          const curt = smoothstep01((0.2 - Math.abs(dx)) / 0.1) * 0.0 + (u < 0.2 || u > 0.8 ? 0.34 : 0) * (0.6 + 0.4 * Math.sin(v * 22 + variant));
          r *= 1 - curt; g *= 1 - curt * 1.1; b *= 1 - curt * 1.2;
          // 촛불 심지 흔들림
          const flick = 0.92 + 0.08 * pn(u + variant * 0.3, v, 4, 4, 1301 + variant * 7);
          r *= flick; g *= flick; b *= flick;
          const i = (py * W + px) * 4;
          data[i] = c8(r); data[i + 1] = c8(g); data[i + 2] = c8(b); data[i + 3] = 255;
        }
      }
      const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
      return t;
    })()));
  }

  /* 14) 2026-12-26 확장 — 볏짚/이엉(straw) · 황금 밀 이삭 카드(wheat) · 밭 가장자리 알파 마스크 · 양피지(게시판) */
  T.straw = createPBR(128, (u, v) => {
    const streak = pfbm(u, v * 0.16, 22, 3, 2201, 2);
    const clump = pfbm(u, v, 6, 5, 2203, 2);
    const fiber = pn(u, v * 0.25, 70, 2, 2205);
    const t = clamp(0.45 * streak + 0.35 * clump + 0.2 * fiber, 0, 1);
    return { r: 150 + t * 96, g: 116 + t * 84, b: 46 + t * 44, h: 0.4 * streak + 0.4 * clump + 0.2 * fiber, rough: 0.86 + 0.1 * (1 - t) };
  }, { strength: 2.0 });

  /* 2026-12-26 밀밭 v2 — 256px 풍성한 황금 밀: 줄기 8대 + 도톰한 이삭(알맹이 결) + 부드러운 까락 3가닥. 아래는 올리브빛 → 위는 따뜻한 황금빛 */
  T.wheat = createAlphaTex(256, 256, (u, v) => {
    let best = 0, r = 0, g = 0, b = 0;
    for (let s = 0; s < 8; s++) {
      const base = 0.08 + s * 0.12 + (ihash2(s, 3, 77) - 0.5) * 0.05;
      const lean = (ihash2(s, 5, 77) - 0.5) * 0.18;
      const topH = 0.80 + ihash2(s, 7, 77) * 0.19;
      const bend = Math.pow(clamp(v / topH, 0, 1), 2) * lean;
      const du = Math.abs(u - (base + bend));
      let cov = 0, shade = 0.45;
      let col = [176, 138, 56];
      if (v <= topH) {
        const stalkW = v > 0.62 ? 0.0072 : 0.0098;
        cov = clamp((stalkW - du) / 0.005 + 0.5, 0, 1);
        shade = 0.42 + 0.46 * (v / topH);
        col = [lerp(146, 226, Math.pow(v / topH, 0.8)), lerp(116, 184, Math.pow(v / topH, 0.9)), lerp(46, 78, v)];
      }
      // 이삭 — 위쪽 30%의 도톰한 황금 이삭(알맹이 물결)
      const e0 = topH - 0.30, e1 = topH + 0.018;
      if (v > e0 && v <= e1) {
        const t = (v - e0) / (e1 - e0);
        const prof = Math.pow(Math.sin(Math.PI * clamp(t * 0.90 + 0.07, 0, 1)), 0.75);
        const kernel = 0.80 + 0.20 * Math.sin(t * Math.PI * 9.0 + s * 1.7);
        const ecov = clamp((0.035 * prof * kernel - du) / 0.006 + 0.45, 0, 1);
        if (ecov > cov) {
          cov = ecov;
          const hl = 0.86 + 0.14 * Math.sin(t * Math.PI * 9.0 + s * 1.7) + 0.10 * t;
          col = [clamp(238 * hl, 0, 255), clamp(192 * hl, 0, 255), clamp(88 * hl, 0, 255)];
          shade = 0.9;
        }
      }
      // 까락 — 이삭 끝 위로 부드럽게 뻗은 수염 3가닥
      if (v > topH - 0.05 && v <= topH + 0.085) {
        const t2 = (v - (topH - 0.05)) / 0.135;
        for (const sgn of [-1, 0, 1]) {
          const au = base + lean + sgn * (0.010 + 0.034 * t2);
          const acov = clamp((0.0038 * (1 - t2 * 0.55) - Math.abs(u - au)) / 0.003 + 0.5, 0, 1) * (1 - t2 * 0.45) * (sgn === 0 ? 0.8 : 0.95);
          if (acov > cov) { cov = acov; col = [244, 206, 116]; shade = 0.95; }
        }
      }
      if (cov > best) { best = cov; r = col[0] * (0.86 + 0.22 * shade); g = col[1] * (0.84 + 0.22 * shade); b = col[2] * (0.84 + 0.2 * shade); }
    }
    return [c8(r), c8(g), c8(b), Math.round(clamp(best, 0, 1) * 255)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, srgb: true, mip: false });

  /* 2026-12-26 밀밭 v2 — 밝고 따뜻한 밭흙(이랑 능선은 부드럽게, 흙덩이·알갱이 결). 피자판처럼 검지 않게 */
  T.soil = createAlphaTex(128, 128, (u, v) => {
    const band = Math.cos(u * TAU);                              // 1 = 이랑 능선, -1 = 고랑
    const ridge = smoothstep01((band + 0.35) / 0.9);
    const clod = pfbm(u, v, 7, 7, 4101, 2);
    const grain = pn(u, v, 44, 44, 4103);
    const warm = pfbm(u, v, 4, 4, 4111, 2);
    const t = clamp(0.42 * ridge + 0.34 * clod + 0.24 * grain, 0, 1);
    return [c8(74 + t * 60 + warm * 12), c8(52 + t * 46 + warm * 7), c8(30 + t * 28), 255];
  }, { srgb: true });

  T.fieldMask = createAlphaTex(64, 64, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    return [255, 255, 255, c8(255 * (1 - smoothstep01((d - 0.80) / 0.20)))];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  T.parchment = createAlphaTex(64, 64, (u, v) => {
    const n = pfbm(u, v, 8, 8, 3301, 2), n2 = pn(u, v, 40, 40, 3303);
    const t = 0.82 + 0.18 * n + 0.05 * n2;
    return [c8(232 * t), c8(214 * t), c8(168 * t), 255];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, srgb: true });

  return T;
}

/* 브라우저에서만 글씨 간판(캔버스) — 헤드리스 Node 에서는 null → 나무 간판만 남는다 */
function makeSignTexture(text, opts = {}) {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    const w = opts.w || 512, h = opts.h || 320;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    // 나무 판 바탕
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#3a2716'); grd.addColorStop(0.5, '#2b1c0f'); grd.addColorStop(1, '#1d1209');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // 나뭇결
    const rng = mulberry32(hashSeed(text) ^ 0x51a9);
    g.globalAlpha = 0.16;
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = i % 2 ? '#7a5a36' : '#120b05';
      g.lineWidth = 1 + rng() * 2;
      const y = rng() * h;
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + (rng() - 0.5) * 14, w * 0.7, y + (rng() - 0.5) * 14, w, y + (rng() - 0.5) * 8);
      g.stroke();
    }
    g.globalAlpha = 1;
    // 금빛 테두리
    g.strokeStyle = '#c9a45c'; g.lineWidth = Math.max(4, h * 0.022);
    g.strokeRect(w * 0.045, h * 0.075, w * 0.91, h * 0.85);
    g.strokeStyle = 'rgba(255,220,150,0.35)'; g.lineWidth = 1.5;
    g.strokeRect(w * 0.062, h * 0.1, w * 0.876, h * 0.8);
    // 글씨
    const px = opts.px || Math.floor(h * 0.27);
    g.font = `700 ${px}px "NanumGothic","Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(4, px * 0.12); g.strokeStyle = 'rgba(10,5,2,0.9)';
    const lines = String(text).split('\n');
    const lh = px * 1.18;
    const y0 = h / 2 - (lines.length - 1) * lh / 2 + px * 0.04;
    for (let i = 0; i < lines.length; i++) {
      g.strokeText(lines[i], w / 2, y0 + i * lh);
      g.fillStyle = '#ffdf9c';
      g.fillText(lines[i], w / 2, y0 + i * lh);
    }
    if (opts.emblem) {
      const ex = w * 0.5, ey = h * 0.19, er = h * 0.055;
      g.fillStyle = '#d9b46a';
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU - Math.PI / 2;
        const rr = k % 2 === 0 ? er : er * 0.45;
        g.lineTo(ex + Math.cos(a) * rr, ey + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  } catch (e) { return null; }
}

/* ═══════════════════════════════════════════════════════════════════════════
   지오메트리 툴킷 — 미터 단위 UV · 베벨 상자 · 배치 병합 · 프레임(행렬)
   ═══════════════════════════════════════════════════════════════════════════ */

/** 면별 UV 를 실제 크기(m)로 펴는 상자 — 타일 텍스처가 벽·바닥에서 늘어나지 않는다 */
function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
  }
  return g;
}

/** 원통 UV — 둘레·높이를 m 로 환산(나뭇결·석조가 자연스럽게 이어진다) */
function cylGeo(rTop, rBot, h, radial = 10, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radial, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}

/** 모서리를 깎은 상자(베벨) — 들보·기둥·문틀·돌계단이 각져 보이지 않게. UV 는 미터. */
function bevelBoxGeo(w, h, d, bevel = 0.02) {
  const b = Math.min(bevel, w * 0.24, h * 0.24, d * 0.42);
  const sw = Math.max(0.002, w - 2 * b), sh = Math.max(0.002, h - 2 * b), sd = Math.max(0.002, d - 2 * b);
  const shape = new THREE.Shape();
  shape.moveTo(-sw / 2, -sh / 2); shape.lineTo(sw / 2, -sh / 2); shape.lineTo(sw / 2, sh / 2); shape.lineTo(-sw / 2, sh / 2); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: sd, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -sd / 2);
  return g;
}

/** 납작한 원판(원·타원) — 평면 UV 를 미터로 펴고 위를 +Y 로 눕힌다 */
function discGeo(rx, rz, seg = 64) {
  const g = new THREE.CircleGeometry(1, seg);
  g.scale(rx, rz, 1);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** 평면(바닥·평면 패치) — xz 평면으로 눕히고 UV 를 미터로 */
function planeGeo(w, d, wSeg = 1, dSeg = 1) {
  const g = new THREE.PlaneGeometry(w, d, wSeg, dSeg);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** 비인덱스 지오메트리 병합(position · normal · uv) — 같은 재질끼리 1드로우콜로 */
function mergeGeos(list) {
  let total = 0;
  for (let i = 0; i < list.length; i++) total += list[i].attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0, o2 = 0;
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, o);
    if (n) nor.set(n.array, o);
    if (u) uv.set(u.array, o2);
    o += p.array.length; o2 += p.count * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/* 행렬 프레임 헬퍼 — 건물 로컬 좌표(0,0,0 = 건물 중심 바닥)에서 부품을 얹는다 */
function mM(x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.setPosition(x, y, z);
  return m;
}
function mMul(a, b) { return new THREE.Matrix4().multiplyMatrices(a, b); }
function mFrame(x, y, z, ry = 0) {
  const m = new THREE.Matrix4().makeRotationY(ry);
  m.setPosition(x, y, z);
  return m;
}

/** 배치 병합기 — 같은 재질 키로 모아 flush 시 재질별 1메시로 합친다(드로우콜 절감) */
function createBatch(M) {
  const buckets = new Map();
  function add(key, geo, matrix) {
    const mat = M[key];
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    if (matrix) g.applyMatrix4(matrix);
    const tile = (mat && mat.userData && mat.userData.tile) || 1;
    if (tile !== 1) {
      const uv = g.attributes.uv;
      if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    }
    let list = buckets.get(key);
    if (!list) { list = []; buckets.set(key, list); }
    list.push(g);
  }
  function flush(parent, opts = {}) {
    for (const [key, list] of buckets) {
      const merged = list.length === 1 ? list[0] : mergeGeos(list);
      if (list.length > 1) for (let i = 0; i < list.length; i++) list[i].dispose();
      const mesh = new THREE.Mesh(merged, M[key]);
      mesh.castShadow = opts.castShadow !== false;
      mesh.receiveShadow = opts.receiveShadow !== false;
      mesh.name = (opts.name || 'batch') + ':' + key;
      parent.add(mesh);
    }
    buckets.clear();
  }
  return { add, flush };
}

/* ═══════════════════════════════════════════════════════════════════════════
   재질 — 절차 PBR(알베도+노멀+거칠기) · 타일 크기(m) · 창문 발광
   ═══════════════════════════════════════════════════════════════════════════ */
function buildMaterials(T) {
  const M = {};
  function std(key, params, tile) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ metalness: 0, roughness: 1 }, params));
    m.name = key;
    m.userData.tile = tile || 1;
    M[key] = m;
    return m;
  }
  const pbr = (key, set, tile, extra) => std(key, Object.assign({ map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, normalScale: new THREE.Vector2(1.15, 1.15) }, extra || {}), tile);

  pbr('grass', T.grass, 7.6, { vertexColors: true, normalScale: new THREE.Vector2(1.0, 1.0) });
  pbr('dirt', T.dirt, 2.4);
  pbr('cobble', T.cobble, 2.2, { normalScale: new THREE.Vector2(1.3, 1.3), color: 0xdcccb6 });
  pbr('stone', T.stone, 1.6, { normalScale: new THREE.Vector2(1.4, 1.4) });
  pbr('stoneDark', T.stone, 1.6, { normalScale: new THREE.Vector2(1.4, 1.4), color: 0xb4aca0 });
  pbr('stoneLight', T.stone, 1.5, { normalScale: new THREE.Vector2(1.4, 1.4), color: 0xfff2e2 });
  pbr('timber', T.timber, 1.6);
  pbr('timberDark', T.timber, 1.6, { color: 0xb09a80 });
  pbr('beam', T.beam, 1.35, { normalScale: new THREE.Vector2(1.3, 1.3) });
  pbr('log', T.log, 2.0, { normalScale: new THREE.Vector2(1.25, 1.25) });
  pbr('plaster', T.plaster, 2.0, { normalScale: new THREE.Vector2(0.9, 0.9) });
  pbr('shingle', T.shingle, 1.7, { normalScale: new THREE.Vector2(1.5, 1.5) });
  pbr('shingleDark', T.shingle, 1.7, { normalScale: new THREE.Vector2(1.5, 1.5), color: 0x9c968c });
  pbr('bark', T.bark, 1.4);
  pbr('straw', T.straw, 1.9);
  pbr('strawDark', T.straw, 1.9, { color: 0xc9b48a });
  pbr('fur', T.fur, 0.7);
  pbr('awning', T.awning, 1.7, { side: THREE.DoubleSide });

  /* 2026-12-31 경계선 스무스 — 물에 닿는 다리 목재 하단 전용 '젖은 목재'(uWetY 아래 0.42m 만 어둡게·광택).
   * 다리 배치의 기둥에만 이 키를 쓰므로 드로우콜 +1(기존 timberDark 메시 증), 텍스처 +0. */
  M.brookWetWood = M.timberDark.clone();
  M.brookWetWood.name = 'brookWetWood';
  M.brookWetWood.userData.tile = M.timberDark.userData.tile;
  {
    const uWetY = { value: -1e3 };
    M.brookWetWood.userData.wetUniform = uWetY;
    M.brookWetWood.onBeforeCompile = (sh) => {
      sh.uniforms.uWetY = uWetY;
      sh.vertexShader = 'varying float vBwY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBwY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'uniform float uWetY;\nvarying float vBwY;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n  float bwWet = 1.0 - smoothstep(0.0, 0.42, vBwY - uWetY);\n  diffuseColor.rgb *= mix(1.0, 0.40, bwWet);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= mix(1.0, 0.42, bwWet);');
    };
    M.brookWetWood.customProgramCacheKey = () => 'hometownBrookWetWoodV1';
  }

  std('iron', { color: 0x2c2a28, roughness: 0.52, metalness: 0.72 });
  std('ironDark', { color: 0x1b1a19, roughness: 0.6, metalness: 0.6 });
  std('brass', { color: 0xb08a3c, roughness: 0.38, metalness: 0.85 });
  std('rope', { color: 0x9a855d, roughness: 1.0 });
  std('cloth', { color: 0x8a7a5c, roughness: 0.96 });
  std('water', { color: 0x35555c, roughness: 0.16, metalness: 0.15 });
  std('glassOff', { color: 0x1c1814, roughness: 0.28, metalness: 0.2 });
  std('dark', { color: 0x0e0b08, roughness: 0.9 });
  std('ash', { color: 0x1b1815, roughness: 0.95 });
  std('pie', { color: 0x6a4426, roughness: 0.85 });
  std('soilClod', { color: 0x5e4229, roughness: 1.0 });
  std('hay', { color: 0xc9a85a, roughness: 0.95 });
  std('clothRed', { color: 0x7d2e24, roughness: 0.92 });
  std('clothBlue', { color: 0x2e4468, roughness: 0.92 });
  std('clothCream', { color: 0xd6c6a2, roughness: 0.94 });

  const win = (key, variant, intensity) => std(key, {
    map: T.window[variant], emissiveMap: T.window[variant],
    color: 0x1c1712, emissive: 0xffffff, emissiveIntensity: intensity, roughness: 0.32, metalness: 0.05
  });
  win('window', 0, 1.9);
  win('windowB', 1, 1.8);
  win('windowC', 2, 1.75);
  win('windowDim', 0, 0.75);

  M.window.userData.glow = 0xffb45c;
  M.windowB.userData.glow = 0xffb45c;
  M.windowC.userData.glow = 0xffa64c;
  return M;
}

/* ═══════════════════════════════════════════════════════════════════════════
   하늘(일몰 그라디언트 + 태양 글로우) · 조명(골든아워 키라이트 + 하늘 채움 + 따뜻한 창·등롱 점광)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildSkyAndLights(ctx) {
  const scene = ctx.scene;
  const sunDir = new THREE.Vector3(0.50, 0.35, 0.66).normalize();
  ctx.sunDir = sunDir;

  // 하늘 돔 — 수평선 황금빛 → 연분홍 → 위쪽은 부드러운 푸른 하늘 + 태양 글로우
  // 2026-12-25: 절차 구름결(낮 뭉게구름 · 노을 붉은 띠 구름) + 밤 별빛 + 보름달을 셰이더에 후가공 0으로 얹는다.
  //  · 낮/노을/밤 판정은 daynight 사이클이 이미 넣는 uSunDir·uTop·uMid·uHorizon 색만 읽어 스스로 따른다(배선 추가 0).
  const skyGeo = ctx.track(new THREE.SphereGeometry(260, 32, 16));
  const skyMat = ctx.track(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTop: { value: new THREE.Color(0x6a92c8) },
      uMid: { value: new THREE.Color(0xf6bc90) },
      uHorizon: { value: new THREE.Color(0xffdfae) },
      uGround: { value: new THREE.Color(0xeab98c) },
      uTime: { value: 0 }
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uSunDir, uTop, uMid, uHorizon, uGround;',
      'uniform float uTime;',
      'varying vec3 vDir;',
      'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
      'float vnoise(vec2 p){',
      '  vec2 i = floor(p), f = fract(p);',
      '  f = f * f * (3.0 - 2.0 * f);',
      '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
      '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
      '}',
      'float fbm4(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s; }',
      'float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.07 + vec2(5.1, 13.4); a *= 0.5; } return s; }',
      'float hash31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
      'void main(){',
      '  vec3 d = normalize(vDir);',
      '  float h = d.y;',
      '  vec3 sd = normalize(uSunDir);',
      '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.18, h));',
      '  col = mix(col, uTop, smoothstep(0.14, 0.68, h));',
      '  float sdot = max(dot(d, sd), 0.0);',
      '  col += vec3(1.0, 0.72, 0.40) * (pow(sdot, 5.0) * 0.42 + pow(sdot, 38.0) * 0.85 + pow(sdot, 320.0) * 2.6);',
      // 밤(글로우 방향이 지평선 아래로 돌아간 정도) · 노을(수평선·중간 하늘이 붉게 물든 정도)
      '  float night = smoothstep(0.52, 0.92, -sd.y);',
      '  float warm = clamp((uMid.r - uMid.b) * 1.5 + (uHorizon.r - uHorizon.b) * 0.5, 0.0, 1.0);',
      // 구름 — 하늘 평면 투영. 낮엔 뭉게구름, 노을엔 가로로 긴 붉은 띠 구름, 밤엔 옅은 남색 구름
      '  float skyMask = smoothstep(0.008, 0.075, h);',
      '  vec2 cuv = d.xz / max(h + 0.10, 0.06);',
      '  vec2 puv = cuv * 0.80 + vec2(uTime * 0.008, 0.0);',
      '  float cb = fbm4(puv * 1.20 + vec2(3.1, 7.4));',
      '  float cd = fbm3(puv * 3.20 - vec2(1.7, 4.2));',
      '  float puff = smoothstep(0.50, 0.76, cb * 0.84 + cd * 0.34);',
      '  vec2 suv = vec2(cuv.x * 0.30 + uTime * 0.006, cuv.y * 1.45);',
      '  float streak = smoothstep(0.40, 0.64, fbm3(suv + vec2(9.3, 2.6)) * 0.80 + cb * 0.42);',
      '  float cov = mix(puff, streak, clamp(warm * 1.35, 0.0, 1.0));',
      '  cov *= skyMask * mix(1.0, 0.30, night);',
      '  vec3 dayCloud = mix(uMid, vec3(1.0), 0.72);',
      '  vec3 duskCloud = mix(vec3(1.0, 0.60, 0.42), uHorizon, 0.22);',
      '  vec3 nightCloud = mix(uTop, uMid, 0.45) * 1.25;',
      '  vec3 ccol = mix(dayCloud, duskCloud, clamp(warm * 1.25, 0.0, 1.0));',
      '  ccol = mix(ccol, nightCloud, night);',
      '  ccol *= 0.80 + 0.36 * cd;',
      '  col = mix(col, ccol, cov * 0.92);',
      // 별 — 결정적 3D 격자 셀 하나당 한 점, 밤에만 반짝임
      '  vec3 sp3 = d * 92.0;',
      '  vec3 cell = floor(sp3);',
      '  float sr = hash31(cell);',
      '  float star = smoothstep(0.9895, 0.9980, sr) * (1.0 - smoothstep(0.06, 0.50, length(fract(sp3) - 0.5)));',
      '  star *= 0.55 + 0.45 * sin(uTime * 1.3 + sr * 74.0);',
      '  col += vec3(0.82, 0.90, 1.0) * star * night * 1.7 * smoothstep(0.025, 0.10, h);',
      // 보름달 — 북서쪽 낮은 하늘(화면 위쪽 약 8%·가시 고도 ~4.2°) 고정, 밤에만 뜬다
      '  vec3 mdir = normalize(vec3(-0.34, 0.145, -0.94));',
      '  float md = dot(d, mdir);',
      '  float mdisc = smoothstep(0.99970, 0.99978, md);',
      '  float mhalo = pow(max(md, 0.0), 1400.0) * 0.50 + pow(max(md, 0.0), 180.0) * 0.10;',
      '  float mmaria = 0.86 + 0.14 * fbm3(d.xy * 26.0 + 3.0);',
      '  col += (vec3(1.0, 0.96, 0.86) * mdisc * mmaria * 1.15 + vec3(0.55, 0.66, 0.85) * mhalo) * night;',
      '  col = mix(uGround, col, smoothstep(-0.14, 0.01, h));',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  }));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'SkyDome';
  sky.frustumCulled = false;
  scene.add(sky);
  ctx.sky = sky;
  // 원경 입체 산맥(buildFarMountains)이 하늘의 uSunDir·uTop·uMid·uHorizon 유니폼 객체를 그대로 공유한다 —
  // daynight 사이클이 하늘 유니폼 색을 갱신하면 산맥도 낮/노을/밤 틴트·태양 방향을 자동으로 따라간다.
  ctx.skyU = skyMat.uniforms;

  scene.fog = new THREE.FogExp2(0xf2bb88, 0.0066);

  // 하늘 채움(하늘은 차가운 푸른 기, 땅은 따뜻한 흙색 반사광 — 수관·처마 밑이 새까맣게 죽지 않는 밝은 휴식공간)
  const hemi = new THREE.HemisphereLight(0xbdd4f2, 0x8f6f4c, 1.28);
  scene.add(hemi);

  // 골든아워 태양 — 남동쪽 낮은 고도, 건물 앞면과 오두막 동쪽 외관을 골고루 덥히는 긴 그림자
  const focus = new THREE.Vector3(-7, 0, 5);
  const sun = new THREE.DirectionalLight(0xffc07a, 3.5);
  sun.position.copy(focus).addScaledVector(sunDir, 72);
  sun.target.position.copy(focus);
  sun.castShadow = ctx.shadows !== false;
  const isLow = ctx.quality === 'low';
  sun.shadow.mapSize.set(isLow ? 1024 : 2048, isLow ? 1024 : 2048);
  sun.shadow.camera.left = -36; sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 36; sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 12; sun.shadow.camera.far = 150;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.2;
  scene.add(sun);
  scene.add(sun.target);
  ctx.sun = sun;

  // 반대편 하늘 산란 채움(그림자 속이 새까맣지 않게 — 푸른 기 + 따뜻한 반사)
  const fill = new THREE.DirectionalLight(0x9db8e0, 0.78);
  fill.position.set(-28, 20, -24);
  scene.add(fill);
  const bounce = new THREE.DirectionalLight(0xffa773, 0.36);
  bounce.position.set(12, 8, -34);
  scene.add(bounce);
  const amb = new THREE.AmbientLight(0x6a5648, 0.58);
  scene.add(amb);
}

/* ═══════════════════════════════════════════════════════════════════════════
   원경 구릉 실루엣 링 3겹 — 지평선을 자연스럽게 덮어 지형 가장자리(슬라브)가 보이지 않게.
   FogExp2 따뜻한 안개에 잠겨 멀수록 엷어진다(단색 실루엣 + 안개).
   ═══════════════════════════════════════════════════════════════════════════ */
function buildFarHills(ctx) {
  // 2026-12-25: 하늘을 덮던 높은 구릉 링을 낮은 앞마당 구릉(발치)으로 낮췄다 — 먼산 능선은 buildFarMountains 4겹이 맡는다.
  const layers = [
    { r: 74, h0: 1.3, amp: 2.4, color: 0x5f7a58, seed: 11 },
    { r: 90, h0: 1.8, amp: 3.0, color: 0x708c66, seed: 23 },
    { r: 106, h0: 2.3, amp: 3.6, color: 0x839e75, seed: 37 }
  ];
  const grp = new THREE.Group();
  grp.name = 'FarHills';
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const seg = 150;
    const pos = new Float32Array((seg + 1) * 2 * 3);
    const col = new Float32Array((seg + 1) * 2 * 3);
    const idx = [];
    const base = new THREE.Color(L.color);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const u = i / seg;
      const x = Math.cos(a) * L.r, z = Math.sin(a) * L.r - 4;
      const n = pfbm(u, 0.5, 7, 1, L.seed, 3);
      const n2 = pfbm(u, 0.5, 26, 1, L.seed + 7, 2);
      const topY = L.h0 + Math.pow(n, 1.5) * L.amp + n2 * L.amp * 0.22;
      const k = i * 6;
      pos[k] = x; pos[k + 1] = -4; pos[k + 2] = z;
      pos[k + 3] = x; pos[k + 4] = topY; pos[k + 5] = z;
      const bShade = 0.9, tShade = 1.06;
      col[k] = base.r * bShade; col[k + 1] = base.g * bShade; col[k + 2] = base.b * bShade;
      col[k + 3] = base.r * tShade; col[k + 4] = base.g * tShade; col[k + 5] = base.b * tShade;
      if (i < seg) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const geo = ctx.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = ctx.track(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, fog: false }));
    mat.name = 'farHill' + li;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'FarHillLayer' + li;
    mesh.renderOrder = -1;
    grp.add(mesh);
  }
  ctx.scene.add(grp);
  ctx.farHills = grp;
}

/* ═════════════════════════════════════════════════════════════════════════════
   원경 다크판타지 입체 산맥 4겹 — 2026-12-25 박지훈 님 "단색 종이를 오려 붙인 것 같다"(IMG_3617 기준)
   → 능선·사면을 실제 3D 격자(각도 288 × 사면 12행)로 올리고 정점 법선(computeVertexNormals)을
     커스텀 셰이더에서 태양 방향(uSunDir)과 내적해 해 받는 면 / 그늘진 면을 입체 음영한다.
   · 하늘 셰이더의 uSunDir·uTop·uMid·uHorizon 유니폼 객체를 공유 → 낮/노을/밤 자동 틴트
     (daynight-preview 가 하늘 유니폼을 갱신하면 산맥도 같이 따라간다 — FarHills 3겹의
      farHill* MeshBasicMaterial 틴트 호환은 종전 그대로).
   · 발치 높이 페이드로 골짜기 대기 원근 안개 · 낮은 해에는 능선 림라이트 · 밤에는 달빛 실루엣.
   · EffectComposer/블룸 없음 — 셰이더 1종 · 레이어당 1드로우콜.
   ═════════════════════════════════════════════════════════════════════════════ */
const GLSL_RIDGE_VERT = [
  'varying vec3 vN;',
  'varying vec3 vW;',
  'varying vec2 vUv;',
  'void main(){',
  '  vN = normalize(normal);',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  vW = wp.xyz;',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}'
].join('\n');
const GLSL_RIDGE_FRAG = [
  'uniform vec3 uSunDir, uTop, uMid, uHorizon, uFog, uRock, uTint;',
  'uniform float uHaze, uMistLo, uMistHi, uPeakH, uBaseY;',
  'varying vec3 vN;',
  'varying vec3 vW;',
  'varying vec2 vUv;',
  'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
  'void main(){',
  '  vec3 N = normalize(vN);',
  '  vec3 L = normalize(uSunDir);',
  '  vec3 V = normalize(cameraPosition - vW);',
  '  float warm = clamp((uMid.r - uMid.b) * 0.9 + (uHorizon.r - uHorizon.b) * 0.5, 0.0, 1.0);',
  '  float night = smoothstep(0.30, 0.80, -L.y);',
  '  float lowSun = 1.0 - smoothstep(0.03, 0.55, L.y);',
  '  float hN = clamp((vW.y - uBaseY) / max(1.0, uPeakH - uBaseY), 0.0, 1.0);',
  // ── 암반 알베도: 지층 결(strata) · 입자 · 경사 · 정상부 바랜 암질
  '  float strata = vnoise(vec2(vW.x * 0.07 + vW.z * 0.05, vW.y * 0.46)) * 0.55 + vnoise(vec2(vW.x * 0.21 - vW.z * 0.17, vW.y * 1.15)) * 0.45;',
  '  float grain = vnoise(vW.xz * 0.62 + vW.y * 1.9);',
  '  vec3 rock = uRock * (0.78 + 0.34 * strata + 0.14 * grain);',
  '  rock *= 1.0 - (1.0 - smoothstep(0.28, 0.86, N.y)) * 0.20;',
  '  rock = mix(rock, rock * 1.14 + vec3(0.015, 0.02, 0.028), smoothstep(0.72, 1.0, hN));',
  // ── 태양 방향 입체 음영 — 해 받는 사면(밝고 따뜻) / 그늘진 사면(차가운 하늘빛)
  '  float ndl = dot(N, L);',
  '  float dif = clamp(ndl, 0.0, 1.0);',
  '  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);',
  '  float warmF = clamp(warm * 0.92 + lowSun * 0.22, 0.0, 1.0);',
  '  vec3 shadeCol = mix(vec3(0.50, 0.58, 0.80), vec3(0.40, 0.30, 0.42), warmF);',
  '  vec3 sunCol = mix(vec3(1.30, 1.20, 1.05), vec3(1.70, 0.92, 0.50), warmF);',
  '  vec3 light = shadeCol * (0.55 + 0.45 * wrap) + sunCol * dif * (0.50 + 0.50 * wrap);',
  '  vec3 col = rock * light;',
  // ── 노을·아침 림라이트 — 능선·바람맞는 모서리가 금빛으로 번진다
  '  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.3);',
  '  float rimSun = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);',
  '  vec3 rimCol = mix(vec3(1.0, 0.86, 0.64), vec3(1.0, 0.56, 0.28), warm);',
  '  col += rimCol * rim * rimSun * (0.04 + 0.50 * warm) * (0.30 + 0.70 * smoothstep(0.30, 0.95, hN));',
  '  col += rimCol * smoothstep(0.86, 1.0, hN) * (0.02 + 0.26 * warm) * (0.35 + 0.65 * rimSun);',
  // ── 밤 — 달빛 실루엣(달은 북서쪽 낮은 하늘 · 하늘 셰이더 보름달 방향과 같다)
  '  vec3 moonDir = normalize(vec3(-0.34, 0.16, -0.94));',
  '  float mndl = max(dot(N, moonDir), 0.0);',
  '  vec3 nightCol = mix(vec3(0.085, 0.11, 0.20), vec3(0.20, 0.26, 0.42), clamp(wrap * 0.40 + mndl * 0.80, 0.0, 1.0));',
  '  nightCol += vec3(0.40, 0.50, 0.72) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0) * mndl * 0.30;',
  '  col = mix(col, nightCol, night);',
  // ── 공기 원근 — 먼 능선일수록 지평선·안개 색으로 엷어진다
  '  vec3 hazeCol = mix(uHorizon, uFog, 0.45);',
  '  col = mix(col, hazeCol * 0.95, clamp(uHaze * (1.0 - night * 0.80), 0.0, 0.9));',
  // ── 골짜기 대기 원근 안개 — 발치에서 차오르는 높이 페이드 + 흐르는 물결
  '  float mist = 1.0 - smoothstep(uMistLo, uMistHi, vW.y);',
  '  mist = pow(clamp(mist, 0.0, 1.0), 1.3);',
  '  float flow = 0.82 + 0.18 * vnoise(vec2(vUv.x * 24.0 + vUv.y * 9.0, vUv.y * 7.0));',
  '  vec3 mistCol = mix(uHorizon, uFog, 0.32) * (0.96 + 0.10 * flow);',
  '  col = mix(col, mistCol, clamp(mist * (0.82 - night * 0.50) * flow, 0.0, 0.90));',
  '  col *= uTint;',
  '  gl_FragColor = vec4(col, 1.0);',
  '}'
].join('\n');

function buildFarMountains(ctx) {
  // 4겹 — 가까울수록 낮고 푸르며, 멀수록 높고 엷다. crest = 능선 정점의 사면 위치(0=안쪽 발치, 1=바깥 발치)
  const layers = [
    { rIn: 88,  rOut: 122, h0: 0.8, amp: 6.2,  y0: -2.0, seed: 41, jag: 1.25, rock: 0x56707f, haze: 0.06, mistLo: 0.5, mistHi: 7.0,  crest: 0.40 },
    { rIn: 116, rOut: 158, h0: 2.4, amp: 9.6,  y0: -2.0, seed: 53, jag: 1.45, rock: 0x627d8e, haze: 0.13, mistLo: 1.5, mistHi: 10.0, crest: 0.42 },
    { rIn: 152, rOut: 202, h0: 4.8, amp: 13.4, y0: -2.0, seed: 67, jag: 1.65, rock: 0x708d9e, haze: 0.22, mistLo: 3.0, mistHi: 14.0, crest: 0.44 },
    { rIn: 194, rOut: 254, h0: 8.5, amp: 17.5, y0: -2.0, seed: 79, jag: 1.85, rock: 0x829eae, haze: 0.32, mistLo: 5.5, mistHi: 20.0, crest: 0.46 }
  ];
  const grp = new THREE.Group();
  grp.name = 'FarMountains';
  // 하늘 유니폼 객체 공유(없으면 하늘 기본값과 같은 값으로 대체)
  const skyU = ctx.skyU || {};
  const sunU = skyU.uSunDir || { value: new THREE.Vector3(0.50, 0.35, 0.66).normalize() };
  const topU = skyU.uTop || { value: new THREE.Color(0x6a92c8) };
  const midU = skyU.uMid || { value: new THREE.Color(0xf6bc90) };
  const horU = skyU.uHorizon || { value: new THREE.Color(0xffdfae) };
  const fogU = { value: ctx.scene.fog ? ctx.scene.fog.color : new THREE.Color(0xf2bb88) };
  const SEG = 288, RSEG = 12, rows = RSEG + 1;
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const vc = L.crest;
    const cols = SEG + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const idx = [];
    // 각도별 능선 정점 높이 — 이전 4겹 실루엣의 ridged fbm 봉우리 곡선을 그대로 잇는다
    const ridgeAt = (u) => {
      const n1 = pfbm(u, 0.5, 11, 1, L.seed, 3);
      const n2 = pfbm(u, 0.5, 31, 1, L.seed + 31, 2);
      const n3 = pfbm(u, 0.5, 71, 1, L.seed + 67, 2);
      const rid1 = Math.pow(Math.max(0, 1 - Math.abs(2 * n1 - 1)), 1.55);
      const rid2 = Math.pow(Math.max(0, 1 - Math.abs(2 * n2 - 1)), 2.0);
      const rid3 = Math.pow(Math.max(0, 1 - Math.abs(2 * n3 - 1)), 2.4);
      const ridge = 0.56 * rid1 + 0.30 * rid2 + 0.14 * rid3;
      return L.h0 + Math.pow(ridge / 0.78, L.jag) * L.amp + (n1 - 0.5) * L.amp * 0.14;
    };
    let peakY = L.h0;
    for (let ci = 0; ci <= SEG; ci++) {
      const u = (ci % SEG) / SEG;                    // 폐곡선 — 마지막 열 = 첫 열 위치(이음매 없음)
      const a = (ci / SEG) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const topY = ridgeAt(u);
      if (topY > peakY) peakY = topY;
      for (let rj = 0; rj <= RSEG; rj++) {
        const v = rj / RSEG;
        const r = L.rIn + (L.rOut - L.rIn) * v;
        const u01 = v < vc ? v / vc : (1 - v) / (1 - vc);
        const cross = Math.pow(Math.max(0, u01), 1.22);         // 뾰족한 능선 단면(안쪽 사면이 조금 더 길다)
        // 사면을 타고 흘러내리는 골·능(ribs) — 해 받는 면/그늘 면을 쪼개 입체 음영을 살린다
        const ribN = pfbm(u, v * 0.62 + li * 0.13, 47, 2, L.seed + 131, 2);
        const rib = Math.pow(Math.max(0, 1 - Math.abs(2 * ribN - 1)), 1.7);
        const fan = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, u01))), 0.8);
        const detail = (rib - 0.42) * L.amp * 0.46 * fan;
        const y = L.y0 + cross * (topY - L.y0) + detail;
        const k = (ci * rows + rj) * 3, ku = (ci * rows + rj) * 2;
        pos[k] = ca * r; pos[k + 1] = y; pos[k + 2] = sa * r - 4;
        uv[ku] = ci / SEG; uv[ku + 1] = v;
      }
    }
    for (let ci = 0; ci < SEG; ci++) for (let rj = 0; rj < RSEG; rj++) {
      const a = ci * rows + rj, b = (ci + 1) * rows + rj;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = ctx.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    // 틴트 색 객체 — uTint 유니폼과 같은 Color 인스턴스(daynight-preview 가 tintMaterials 에 넣어도 안전)
    const tintCol = new THREE.Color(0xffffff);
    const mat = ctx.track(new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: sunU, uTop: topU, uMid: midU, uHorizon: horU, uFog: fogU,
        uRock: { value: new THREE.Color(L.rock) }, uTint: { value: tintCol },
        uHaze: { value: L.haze }, uMistLo: { value: L.mistLo }, uMistHi: { value: L.mistHi },
        uBaseY: { value: L.y0 }, uPeakH: { value: peakY + L.amp * 0.05 }
      },
      vertexShader: GLSL_RIDGE_VERT, fragmentShader: GLSL_RIDGE_FRAG,
      side: THREE.DoubleSide, fog: false, toneMapped: false
    }));
    mat.color = tintCol;   // tintMaterials 호환용(같은 Color 인스턴스 — uTint 와 연동)
    mat.name = 'ridgePeak' + li;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'FarMountainLayer' + li;
    mesh.renderOrder = -1;
    grp.add(mesh);
  }
  ctx.scene.add(grp);
  ctx.farMountains = grp;
}

/* ═════════════════════════════════════════════════════════════════════════════
   2026-12-26 다크엔진 공식 자연·조경 표준 실배선 — PR #798 nature_darkengine.js
   · 박지훈 님 기준선: "거북이 등껍질(감자) 돌" · "원뿔 소나무" · "종이 나무" 탈출.
   · 기존 7층 원뿔 소나무(HillPines)와 회전 다면체 감자 바위(HillRocks)를 폐기하고,
     createTreeLibrary() 5종(소나무·참나무·자작나무·버드나무·고사목) + createFracturedRockPool() 20종
     (각진 평면 절단 · Triplanar 지층 · 윗면 이끼) + scatterLandscape() 로 교체한다.
   · 마을 북·서·동·남 외곽 구릉 링(r 29~60m, 중심 0,-4) + 시냇가 버드나무 회랑(시냇물 중심선 11m 이내).
   · 제외 구역 우선 필터: 목책 안전지대 · 흙길 7개 · 밀밭/풍차/물레방아/건초/돌담/다리/연못 · 오두막 터 ·
     기존 아덴 실사 나무 41그루 주변. 위반 0을 scatterLandscape + 독립 감사(audit)로 이중 검증.
   · 원거리(그림자 카메라 밖) 나무는 castShadow = false — scatterLandscape near/far 분리.
   ═════════════════════════════════════════════════════════════════════════════ */
export const NATURE_HILL = Object.freeze({
  seed: (DEFAULT_SEED ^ 0x5ca77e) >>> 0,          // 남쪽·시냇가 회랑(버드나무 19그루) — 기본 시드
  northSeed: 0x23d21f94,                            // 북쪽 구릉 혼합림(270종 시드 탐색 — 능선 중앙 숲 군락 확보)
  assetSeed: (DEFAULT_SEED ^ 0x4e415455) >>> 0,
  splitZ: -12.0,                                    // 북쪽 구릉 z < splitZ · 남쪽/시냇가 회랑 z >= splitZ
  treeCount: 240,                                   // 북 140 + 남 100
  rockCount: 34,                                    // 북 20 + 남 14
  north: Object.freeze({ bounds: Object.freeze({ minX: -56, maxX: 56, minZ: -64, maxZ: -10 }), treeCount: 140, rockCount: 20 }),
  south: Object.freeze({ bounds: Object.freeze({ minX: -62, maxX: 57, minZ: -12, maxZ: 54 }), treeCount: 100, rockCount: 14 }),
  ring: Object.freeze({ cx: 0, cz: -4, rIn: 29.0, rOut: 60.0 }),
  brookCorridor: 11.0,
  streamWidth: BROOK.width,
  streamClear: 1.8,
  shadowCenter: Object.freeze([-7, 5]),
  shadowDistance: 34,
  deepDeadChance: 0.10
});

/** 흙길 7개 가장자리까지의 최단 거리(음수 없음) */
function distToPathEdge(x, z) {
  let best = 99;
  for (let i = 0; i < LAYOUT.paths.length; i++) {
    const def = LAYOUT.paths[i];
    const d = natureDistanceToPolyline(def.pts, x, z) - def.width / 2;
    if (d < best) best = d;
  }
  return best;
}
function inBrookPondPad(x, z, pad) {
  const P = BROOK.pond;
  return Math.hypot((x - P.x) / (P.rx + pad), (z - P.z) / (P.rz + pad)) < 1;
}

/** 외곽 구릉 자연 산포 허용 구역 — true 면 나무·바위·밑동 식재를 심어도 되는 자리 */
function natureHillAllowed(x, z) {
  const H = NATURE_HILL;
  const r = Math.hypot(x - H.ring.cx, z - H.ring.cz);
  const dStream = natureDistanceToPolyline(BROOK.pts, x, z);
  const brookCorridor = dStream < H.brookCorridor;            // 시냇가 버드나무 회랑
  if (r < H.ring.rIn && !brookCorridor) return false;          // 마을 안 + 마을 앞 잔디·광장 주변 비움
  if (r > H.ring.rOut) return false;
  if (Math.hypot(x + 24, z - 16) < 9.0) return false;          // 아버지 오두막 일대
  if (isInVillageSafeZone(x, z, 1.6)) return false;            // 목책 안 + 문 4곳 통로
  if (distToPathEdge(x, z) < 1.8) return false;                // 흙길 7개 가장자리
  if (wheatFieldSd(x, z) < 1.7) return false;                  // 직사각형 밀밭 v2 + 울타리·경계
  if (Math.hypot(x - FARM.windmill.x, z - FARM.windmill.z) < 5.4) return false;
  if (Math.hypot(x - BROOK.watermill.x, z - BROOK.watermill.z) < 5.0) return false;
  if (inBrookPondPad(x, z, 1.6)) return false;                 // 서쪽 샘 연못
  for (let i = 0; i < FARM.haystacks.length; i++) {
    const h = FARM.haystacks[i];
    if (Math.hypot(x - h.x, z - h.z) < h.r + 1.4) return false;
  }
  if (Math.hypot(x - FARM.cart.x, z - FARM.cart.z) < 2.7) return false;
  for (let i = 0; i < FARM.stoneWall.length; i++) {
    if (natureDistanceToPolyline(FARM.stoneWall[i].pts, x, z) < 1.7) return false;
  }
  if (Math.hypot(x - BROOK.bridge.x, z - BROOK.bridge.z) < 4.6) return false;   // 아치 다리
  for (let i = 0; i < LAYOUT.trees.length; i++) {                                // 아덴 실사 나무 41그루
    const t = LAYOUT.trees[i];
    if (Math.hypot(x - t.x, z - t.z) < 3.2) return false;
  }
  return true;
}

/** 자연 표준 자산(알파 카드 수목 라이브러리 5종 + 각진 이끼 바위 풀 20종) — 한 번만 만들고 공유 */
function ensureNatureAssets(ctx) {
  if (ctx.natureLibrary) return ctx.natureLibrary;
  ctx.natureLibrary = ctx.track(createTreeLibrary({ seed: NATURE_HILL.assetSeed }));
  ctx.natureRockPool = ctx.track(createFracturedRockPool({ seed: (NATURE_HILL.assetSeed ^ 0x0c0c) >>> 0, count: NATURE_STANDARD.rock.poolSize }));
  return ctx.natureLibrary;
}

function buildHillVegetation(ctx) {
  const library = ensureNatureAssets(ctx);
  const rockPool = ctx.natureRockPool;
  const H = NATURE_HILL;
  /* 두 구역을 각각 scatterLandscape 로 심는다 — 한 번에 심으면 잡음 군락이 동·서로 쏠려 북쪽 능선 중앙이 민둥산이 된다.
   * ① 북쪽 구릉(능선 중앙 혼합림 — northSeed) ② 남쪽·시냇가 회랑(버드나무 — 기본 seed). 구역 경계 z = splitZ 로 서로 겹치지 않는다. */
  const zones = [
    { id: 'north', seed: H.northSeed, bounds: H.north.bounds, treeCount: H.north.treeCount, rockCount: H.north.rockCount,
      allowed: (x, z) => z < H.splitZ && natureHillAllowed(x, z), stream: null },
    { id: 'south', seed: H.seed, bounds: H.south.bounds, treeCount: H.south.treeCount, rockCount: H.south.rockCount,
      allowed: (x, z) => z >= H.splitZ && natureHillAllowed(x, z),
      stream: { pts: BROOK.pts, width: H.streamWidth, clear: H.streamClear } }
  ];
  const scatters = [];
  for (let zi = 0; zi < zones.length; zi++) {
    const zn = zones[zi];
    const sc = scatterLandscape({
      seed: zn.seed,
      bounds: Object.assign({}, zn.bounds),
      heightAt: getTerrainHeight,
      library, rockPool, rockPoolSize: rockPool.count,
      stream: zn.stream || undefined,
      exclusions: [(x, z) => !zn.allowed(x, z)],
      shadowCenter: H.shadowCenter, shadowDistance: H.shadowDistance,
      treeCount: zn.treeCount, rockCount: zn.rockCount,
      deepDeadChance: H.deepDeadChance
    });
    sc.group.name = zi === 0 ? 'HillNatureNorth' : 'HillNatureSouth';
    sc.group.userData.natureZone = zn.id;
    ctx.track(sc);
    ctx.scene.add(sc.group);
    scatters.push(sc);
  }
  ctx.natureScatters = scatters;
  ctx.natureScatter = scatters[0];   // 하위 호환 — 주 그룹은 북쪽 능선

  /* ── 독립 감사(audit) — 두 구역 인스턴스 전부: 제외 구역·시냇물 여유·구릉 링·원거리 그림자 실측 ── */
  const streamClear = H.streamWidth / 2 + H.streamClear;
  const all = { trees: [], boulders: [], shrubs: [], ferns: [], smallRocks: [] };
  const meshes = [];
  for (let zi = 0; zi < scatters.length; zi++) {
    const inst = scatters[zi].instances;
    all.trees.push(...inst.trees); all.boulders.push(...inst.boulders);
    all.shrubs.push(...inst.shrubs); all.ferns.push(...inst.ferns); all.smallRocks.push(...inst.smallRocks);
    meshes.push(...scatters[zi].meshes);
  }
  const lists = [['tree', all.trees], ['boulder', all.boulders], ['shrub', all.shrubs], ['fern', all.ferns], ['smallRock', all.smallRocks]];
  const audit = { total: 0, exclusionViolations: 0, streamViolations: 0, pathMin: Infinity, streamMin: Infinity, ringMin: Infinity, ringMax: 0, north: 0, northPines: 0, bySpecies: {} };
  for (let i = 0; i < SPECIES_IDS.length; i++) audit.bySpecies[SPECIES_IDS[i]] = 0;
  for (let li = 0; li < lists.length; li++) {
    const kind = lists[li][0], arr = lists[li][1];
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      audit.total++;
      if (!natureHillAllowed(p.x, p.z)) audit.exclusionViolations++;
      const ds = natureDistanceToPolyline(BROOK.pts, p.x, p.z);
      if (ds < audit.streamMin) audit.streamMin = ds;
      if (ds < streamClear - 1e-6) audit.streamViolations++;
      const dp = distToPathEdge(p.x, p.z);
      if (dp < audit.pathMin) audit.pathMin = dp;
      const rr = Math.hypot(p.x - H.ring.cx, p.z - H.ring.cz);
      if (rr < audit.ringMin) audit.ringMin = rr;
      if (rr > audit.ringMax) audit.ringMax = rr;
      if (kind === 'tree') {
        audit.bySpecies[p.species] = (audit.bySpecies[p.species] || 0) + 1;
        if (p.z < -18) { audit.north++; if (p.species === 'pine') audit.northPines++; }
      }
    }
  }
  let nearTreeCast = 0, farTreeCast = 0, farTreeMeshes = 0, nearTreeMeshes = 0;
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    if (m.userData.natureKind !== 'tree') continue;
    if (m.userData.tier === 'far') { farTreeMeshes++; if (m.castShadow) farTreeCast += m.count; }
    else { nearTreeMeshes++; if (m.castShadow) nearTreeCast += m.count; }
  }
  let under = { shrubs: 0, ferns: 0, smallRocks: 0, ambientShrubs: 0, ambientFerns: 0, perTree: { shrubs: 0, ferns: 0, rocks: 0 } };
  let boulders = { total: 0, near: 0, far: 0, byGeometry: rockPool.count };
  let meshCount = 0, scatterExclusionViolations = 0;
  const cluster = { coniferCount: 0, broadleafCount: 0 };
  let nearTrees = 0, farTrees = 0;
  for (let zi = 0; zi < scatters.length; zi++) {
    const st = scatters[zi].stats;
    under.shrubs += st.understory.shrubs; under.ferns += st.understory.ferns; under.smallRocks += st.understory.smallRocks;
    under.ambientShrubs += st.understory.ambientShrubs; under.ambientFerns += st.understory.ambientFerns;
    boulders.total += st.boulders.total; boulders.near += st.boulders.near; boulders.far += st.boulders.far;
    meshCount += st.meshCount; scatterExclusionViolations += st.exclusionViolations;
    cluster.coniferCount += st.cluster.coniferCount; cluster.broadleafCount += st.cluster.broadleafCount;
    nearTrees += st.trees.near; farTrees += st.trees.far;
  }
  under.perTree = {
    shrubs: all.trees.length ? all.shrubs.filter((u) => u.tree).length / all.trees.length : 0,
    ferns: all.trees.length ? all.ferns.filter((u) => u.tree).length / all.trees.length : 0,
    rocks: all.trees.length ? all.smallRocks.length / all.trees.length : 0
  };

  ctx.hillStats = {
    trees: all.trees.length, pines: audit.bySpecies.pine, oaks: audit.bySpecies.oak, birches: audit.bySpecies.birch,
    willows: audit.bySpecies.willow, dead: audit.bySpecies.dead,
    northTrees: audit.north, northPines: audit.northPines,
    nearTrees, farTrees,
    nearTreeCast, farTreeCast, farTreeMeshes, nearTreeMeshes,
    bushes: under.shrubs, shrubs: under.shrubs, ferns: under.ferns, smallRocks: under.smallRocks,
    ambientShrubs: under.ambientShrubs, ambientFerns: under.ambientFerns,
    rocks: boulders.total, boulders: boulders.total, rockGeometries: boulders.byGeometry, mossyRocks: boulders.total,
    exclusionViolations: audit.exclusionViolations, streamViolations: audit.streamViolations,
    scatterExclusionViolations,
    pathMin: +audit.pathMin.toFixed(2), streamMin: +audit.streamMin.toFixed(2),
    ringMin: +audit.ringMin.toFixed(2), ringMax: +audit.ringMax.toFixed(2),
    shadowDistance: H.shadowDistance, meshCount,
    species: Object.assign({}, audit.bySpecies),
    perTree: under.perTree,
    zones: { north: scatters[0].stats.trees.total, south: scatters[1].stats.trees.total },
    cluster: { coniferCount: cluster.coniferCount, broadleafCount: cluster.broadleafCount }
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   지면 다층 노이즈 블렌딩(terrainBlend) — 2026-12-26 박지훈 님 "망루 잔디바닥 좋네" · "기준은 좋은쪽으로 올려"
   · PR #792 3구역 망루 지면의 월드좌표 3겹 회전 샘플 + fbm 매크로 얼룩 방식을 고향 마을의
     따뜻한 황금 오후 무드로 옮긴다 — 짙은 이끼 초록 · 따뜻한 올리브 잔디 · 햇빛 받은 연두 ·
     누런 마른 풀 패치 · 길가/건물 발치/밀밭 주변/시냇가 흙 얼룩 · 잔자갈. 1m 단색 타일 반복 0.
   · 정점 마스크(aHtMask: x=흙, y=시냇가 습기, z=마른 기후 편향)가 길·건물·밀밭·시냇물을
     정확히 따라가고, 세부 패치는 프래그먼트 월드 fbm 이 만든다. 정점 색(color)은 은은한 톤 변주만.
   ═══════════════════════════════════════════════════════════════════════════ */
const HT_TERRAIN_NOISE_GLSL = `
float htH21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float htNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = htH21(i), b = htH21(i + vec2(1.0, 0.0)), c = htH21(i + vec2(0.0, 1.0)), d = htH21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float htFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * htNoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s / 0.9375; }
float hNorm(float v){ return clamp((v - 0.26) / 0.44, 0.0, 1.0); }
`;
const HT_TERRAIN_BLEND_BLOCK = [
  '  vec2 hw = vHtWPos.xz;',
  '  vec3 hA = texture2D(map, (mat2(0.866, -0.5, 0.5, 0.866) * hw) / 8.5).rgb;',
  '  vec3 hB = texture2D(map, (mat2(0.5, 0.866, -0.866, 0.5) * hw) / 3.1).rgb;',
  '  vec3 hC = texture2D(map, (mat2(0.94, 0.34, -0.34, 0.94) * hw) / 26.0).rgb;',
  '  float hNano = htFbm(hw * 0.33 + 3.1);',
  '  float hMid = htFbm(hw * 0.085 + vec2(7.0, 2.0));',
  '  float hMacro = htFbm(hw * 0.021 + vec2(1.7, 9.0));',
  '  vec3 hGrain = mix(hB, hA, smoothstep(0.32, 0.68, hMid));',
  '  hGrain = mix(hGrain, hC, 0.30);',
  '  float hLum = dot(hGrain, vec3(0.299, 0.587, 0.114));',
  '  float hBias = (vHtMask.z - 0.5) * 2.0;',
  // 팔레트(선형 색) — 고향 마을 따뜻한 황금 오후: 짙은 이끼 · 올리브 · 햇빛 연두 · 누런 마른 풀
  // (골든아워 키라이트 0xffc07a 가 붉게 더하므로 기본 초록을 지도 타일처럼 초록 우세로 두고, 마른 풀·햇빛 패치만 따뜻하게)
  '  vec3 hMoss = vec3(0.028, 0.108, 0.027);',
  '  vec3 hOlive = vec3(0.050, 0.175, 0.043);',
  '  vec3 hSun = vec3(0.092, 0.205, 0.052);',
  '  vec3 hDry = vec3(0.180, 0.245, 0.068);',
  '  float hDryM = smoothstep(0.55, 0.88, hNorm(htFbm(hw * 0.045 + vec2(13.0, 4.0))) + (hMacro - 0.5) * 0.80 + hBias * 0.30);',
  '  float hMossM = smoothstep(0.42, 0.75, hNorm(htFbm(hw * 0.062 + vec2(2.0, 17.0))) - hBias * 0.25);',
  '  float hSunM = smoothstep(0.50, 0.86, hNorm(htFbm(hw * 0.033 + vec2(5.0, 11.0))) + (hMacro - 0.5) * 0.70);',
  '  vec3 hCol = mix(hOlive, hMoss, hMossM * 0.92);',
  '  hCol = mix(hCol, hSun, hSunM * 0.88);',
  '  hCol = mix(hCol, hDry, hDryM * 0.78);',
  // 밀도 결(3겹 회전 샘플 휘도) + 나노/미드/매크로 변주 — 원거리에서도 단색 타일 반복 0
  '  hCol *= 0.66 + hLum * 2.10 + (hNano - 0.5) * 0.34;',
  '  hCol *= 0.62 + 0.64 * smoothstep(0.22, 0.70, hMacro) + 0.22 * (hMid - 0.5) + hBias * 0.06;',
  // 흙 얼룩 — 길가·건물 발치·밀밭 주변·광장 둘레·시냇가 흙둔덕(aHtMask.x)을 fbm 으로 흔들어 번지게
  '  float hWet = clamp(vHtMask.y, 0.0, 1.0);',
  '  float hDirt = smoothstep(0.14, 0.84, vHtMask.x + (hMid - 0.5) * 0.46 + (hNano - 0.5) * 0.16);',
  '  hDirt = clamp(hDirt * (0.64 + hNano * 0.76), 0.0, 0.94);',
  '  vec3 hDirtCol = vec3(0.285, 0.205, 0.120) * (0.60 + hLum * 1.70);',
  // 시냇가 습기 — 어둡고 축축한 이끼·진흙 톤
  '  hCol = mix(hCol, hCol * vec3(0.68, 0.78, 0.64) + vec3(0.003, 0.006, 0.002), hWet * 0.62);',
  '  hCol = mix(hCol, hDirtCol, hDirt);',
  // 잔자갈·모래알 점박이 — 흙 가까울수록 짙게
  '  float hGrit = smoothstep(0.76, 0.93, htNoise(hw * 9.0)) * 0.30 * (0.22 + hDirt) + smoothstep(0.84, 0.96, htNoise(hw * 17.0)) * 0.13;',
  '  hCol = mix(hCol, vec3(0.36, 0.335, 0.275) * (0.68 + hLum * 1.35), hGrit * 0.50);',
  // 2026-12-31 경계선 스무스(영구 기준점) ① 물가 0~0.6m 젖은 호안 — 노이즈로 흔든 경계, 명도 하향 + 거칠기 하향
  '  float hShore = smoothstep(0.62, 0.97, hWet + (hMid - 0.5) * 0.24 + (hNano - 0.5) * 0.08);',
  '  hCol = mix(hCol, hCol * vec3(0.50, 0.58, 0.47) + vec3(0.002, 0.004, 0.002), hShore * 0.78);',
  // ② 흙↔잔디 경계부 잔자갈/모래 전환 띠(hDirt 가장자리 = hDirt*(1-hDirt) 최대 지점)
  '  float hBand = hDirt * (1.0 - hDirt) * 4.0;',
  '  float hGravel = smoothstep(0.30, 0.72, hBand * (0.45 + hNano)) * (0.35 + 0.40 * hNano);',
  '  hCol = mix(hCol, vec3(0.33, 0.295, 0.225) * (0.70 + hLum * 1.25), hGravel * 0.46);',
  '  diffuseColor.rgb = hCol;'
].join('\n');

/* ═══════════════════════════════════════════════════════════════════════════
   지형 · 다층 잔디 블렌딩(terrainBlend) · 흙길 리본 · 자갈 광장
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTerrain(ctx) {
  const S = TERRAIN.size, SEG = ctx.quality === 'low' ? 104 : 156;
  const geo = ctx.track(new THREE.PlaneGeometry(S, S, SEG, SEG));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const masks = new Float32Array(pos.count * 3);
  const cx = TERRAIN.centerX, cz = TERRAIN.centerZ;
  /* 2026-12-26 terrainBlend — 정점 마스크로 길가·건물 발치·밀밭 주변·시냇가 흙/습기를 따라가고
   * 광역 기후 편향(마른 남·동 초원 ↔ 이끼 진 북·서 숲)을 얹는다. 색은 셰이더가 결정한다. */
  const _pathSegs = [];
  for (let pi = 0; pi < LAYOUT.paths.length; pi++) {
    const p = LAYOUT.paths[pi], pts = p.pts || [];
    for (let k = 0; k < pts.length - 1; k++) {
      _pathSegs.push({ x1: pts[k][0], z1: pts[k][1], x2: pts[k + 1][0], z2: pts[k + 1][1], hw: (p.width || 2.2) * 0.5 });
    }
  }
  function distToPaths(x, z) {
    let best = 1e9;
    for (let i = 0; i < _pathSegs.length; i++) {
      const s = _pathSegs[i];
      const vx = s.x2 - s.x1, vz = s.z2 - s.z1, wx = x - s.x1, wz = z - s.z1;
      const L2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / L2));
      const d = Math.hypot(wx - vx * t, wz - vz * t) - s.hw;
      if (d < best) best = d;
    }
    return best;
  }
  const _brookSegs = [];
  for (let i = 0; i < BROOK.pts.length - 1; i++) _brookSegs.push([BROOK.pts[i][0], BROOK.pts[i][1], BROOK.pts[i + 1][0], BROOK.pts[i + 1][1]]);
  function distToBrook(x, z) {
    let best = 1e9;
    for (let i = 0; i < _brookSegs.length; i++) {
      const s = _brookSegs[i], vx = s[2] - s[0], vz = s[3] - s[1], wx = x - s[0], wz = z - s[1];
      const L2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / L2));
      const d = Math.hypot(wx - vx * t, wz - vz * t);
      if (d < best) best = d;
    }
    return best;
  }
  function snz(x, z, fx, fz, ph) {
    // 값노이즈 근사(사인 합) — 0..1, 정점 색의 은은한 광역 톤 변주용
    const a = Math.sin(x * fx + ph) * Math.cos(z * fz - ph * 0.7);
    const b = Math.sin(x * fx * 2.13 + 1.7 + ph) * Math.sin(z * fz * 1.87 + 0.4 - ph);
    return clamp(0.5 + 0.32 * a + 0.18 * b, 0, 1);
  }
  const PLZ = LAYOUT.plaza, PLZR = Math.min(PLZ.rx, PLZ.rz);
  const POND = BROOK.pond, PONDR = Math.min(POND.rx, POND.rz), BROOK_HW = BROOK.width * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setX(i, x); pos.setZ(i, z);
    pos.setY(i, getTerrainHeight(x, z));
    uv.setXY(i, x / 7.6, z / 7.6); // 미터 UV / grass 타일 7.6m — 노멀·거칠기 맵용

    /* ── 흙 마스크(x) — 길가 · 광장 둘레 · 건물 발치 · 밀밭 주변 · 시냇가 흙둔덕 ── */
    const pd = distToPaths(x, z);
    let dirt = 1 - smoothstep01(pd / 1.9);
    const pe = Math.hypot((x - PLZ.x) / (PLZ.rx + 0.2), (z - PLZ.z) / (PLZ.rz + 0.2));
    dirt = Math.max(dirt, (1 - smoothstep01((pe - 1) * PLZR / 1.5)) * 0.80);
    for (let k = 0; k < BUILDING_FOOTPRINTS.length; k++) {
      const f = BUILDING_FOOTPRINTS[k];
      const d = Math.hypot(x - f.x, z - f.z) - f.r * 0.82;
      const w = 1 - smoothstep01((d - 0.25) / 1.5);
      if (w * 0.84 > dirt) dirt = w * 0.84;
    }
    dirt = Math.max(dirt, (1 - smoothstep01((wheatFieldSd(x, z) - 0.1) / 1.5)) * 0.85);
    const bd = distToBrook(x, z) - BROOK_HW;                 // 물가 밖 거리(m)
    const pondD = (Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) - 1) * PONDR;
    const wd = Math.min(bd, pondD);                          // 시냇물·연못 가장자리 밖 거리(m)
    dirt = Math.max(dirt, (1 - smoothstep01(wd / 1.3)) * 0.88);

    /* ── 시냇가 습기(y) ── */
    const wet = 1 - smoothstep01(wd / 2.2);

    /* ── 마른 기후 편향(z) — 남·동 열린 초원은 햇빛/마른 풀, 북쪽 숲·시냇가·서쪽 농가는 이끼/올리브 ── */
    const dryBias = clamp(0.50 + 0.22 * Math.sin(x * 0.055 + 1.1) * Math.cos(z * 0.045 - 0.6)
      + 0.24 * smoothstep01((x - 8) / 24) - 0.26 * smoothstep01((-z - 8) / 18) - 0.5 * wet, 0, 1);

    masks[i * 3] = clamp(dirt, 0, 1);
    masks[i * 3 + 1] = clamp(wet, 0, 1);
    masks[i * 3 + 2] = dryBias;

    /* ── 정점 색(color) — 은은한 톤 변주(광역 명암·미세한 따뜻함)만. 색 결정은 셰이더 terrainBlend ── */
    const t1 = snz(x, z, 0.16, 0.14, 1.3);
    const t2 = snz(x, z, 0.42, 0.38, -0.4);
    const t3 = snz(x, z, 0.24, 0.21, 2.1);
    const tone = 1.00 + 0.14 * t1 + 0.06 * t2;
    colors[i * 3] = clamp(tone * (0.97 + 0.04 * (t3 - 0.5)), 0, 1.4);
    colors[i * 3 + 1] = clamp(tone, 0, 1.4);
    colors[i * 3 + 2] = clamp(tone * (0.90 + 0.06 * t3), 0, 1.4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aHtMask', new THREE.BufferAttribute(masks, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const terrainMat = ctx.track(ctx.M.grass.clone());
  terrainMat.name = 'terrainBlend';
  terrainMat.userData.tile = 1;
  terrainMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vHtWPos;\nvarying vec3 vHtMask;\nattribute vec3 aHtMask;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHtWPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  vHtMask = aHtMask;');
    sh.fragmentShader = 'varying vec3 vHtWPos;\nvarying vec3 vHtMask;\n' + HT_TERRAIN_NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', HT_TERRAIN_BLEND_BLOCK)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= mix(1.0, 0.46, hShore);');
  };
  terrainMat.customProgramCacheKey = () => 'hometownTerrainBlendV2';

  const terrain = new THREE.Mesh(geo, terrainMat);
  terrain.name = 'Terrain';
  terrain.receiveShadow = true;
  terrain.castShadow = false;
  ctx.scene.add(terrain);
  ctx.terrain = terrain;
  ctx.terrainMat = terrainMat;
}

/* 2026-12-31 경계선 스무스(영구 기준점) — 흙길/물밑 침대 리본의 직선 칼선 제거.
 * 리본 uv.x(폭 0..1) 가장자리 거리에 월드 fbm 노이즈를 더해 알파를 불규칙하게 흔들고, 가장자리에 잔자갈 띠를,
 * 도로 안쪽에 옅은 마차 바퀴자국 2줄을 얹는다. onBeforeCompile 만 사용 — 드로우콜 +0 · 텍스처 +0. */
const HT_RIBBON_NOISE_GLSL = `
float hpHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hpNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hpHash(i), b = hpHash(i + vec2(1.0, 0.0)), c = hpHash(i + vec2(0.0, 1.0)), d = hpHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float hpFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * hpNoise(p); p = p * 2.07 + vec2(5.3, 9.1); a *= 0.5; } return s / 0.875; }
`;
function applyDirtRibbonBlend(mat, opts = {}) {
  const rut = opts.rut !== false;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vHpW;\nvarying vec2 vHpUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHpW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vHpUv = uv;');
    const lines = [
      '#include <map_fragment>',
      '  float hpEx = min(vHpUv.x, 1.0 - vHpUv.x);',
      '  float hpN1 = hpFbm(vHpW.xz * 0.62 + vec2(1.3, 4.7));',
      '  float hpN2 = hpFbm(vHpW.xz * 2.35 + vec2(3.7, 1.9));',
      '  float hpN3 = hpNoise(vHpW.xz * 11.0);',
      '  float hpEdge = hpEx + (hpN1 - 0.5) * 0.30 + (hpN2 - 0.5) * 0.13;'
    ];
    if (rut) {
      lines.push(
        '  float hpRut = (1.0 - smoothstep(0.030, 0.115, abs(abs(vHpUv.x - 0.5) - 0.20))) * (0.45 + 0.55 * hpN2);',
        '  diffuseColor.rgb *= mix(1.0, 0.66, hpRut);',
        '  diffuseColor.rgb *= mix(1.0, 0.86, 1.0 - smoothstep(0.0, 0.12, abs(vHpUv.x - 0.5)));'
      );
    }
    lines.push(
      '  float hpGravel = smoothstep(0.16, 0.32, hpEx) * (1.0 - smoothstep(0.30, 0.46, hpEx)) * smoothstep(0.30, 0.80, hpN2 + hpN3 * 0.35);',
      '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.22, 1.16, 1.05) + vec3(0.016, 0.014, 0.010), hpGravel * 0.62);',
      '  float hpAlpha = smoothstep(0.0, 0.30, hpEdge) * (0.74 + 0.26 * smoothstep(0.16, 0.58, hpEdge + (hpN1 - 0.5) * 0.22));'
    );
    let frag = 'varying vec3 vHpW;\nvarying vec2 vHpUv;\n' + HT_RIBBON_NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', lines.join('\n'));
    frag = frag.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n  diffuseColor.a *= hpAlpha;');
    sh.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => (opts.cacheKey || 'hometownRibbonBlendV1');
  return mat;
}

/** 흙길 리본 — Catmull-Rom 중심선을 폭원으로 쓸어 지형 높이에 붙인다(가장자리 페더 알파) */
function ribbonGeo(pts, width, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const steps = Math.max(10, Math.round(len / 0.55));
  const sampled = curve.getSpacedPoints(steps);
  const positions = new Float32Array((steps + 1) * 2 * 3);
  const uvs = new Float32Array((steps + 1) * 2 * 2);
  const indices = [];
  let distAcc = 0;
  for (let i = 0; i <= steps; i++) {
    const p = sampled[i];
    const p2 = sampled[Math.min(steps, i + 1)];
    const p0 = sampled[Math.max(0, i - 1)];
    let tx = p2.x - p0.x, tz = p2.z - p0.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    if (i > 0) distAcc += Math.hypot(p.x - sampled[i - 1].x, p.z - sampled[i - 1].z);
    const t = i / steps;
    // 양끝은 폭을 살짝 좁혀 자연스럽게 사라지게
    const taper = Math.min(smoothstep01(t / 0.08), smoothstep01((1 - t) / 0.08));
    const w = width * (0.55 + 0.45 * taper) * (opts.widthVar ? 1 + 0.12 * Math.sin(t * 9.0 + (opts.seed || 0)) : 1);
    const lx = p.x + nx * w / 2, lz = p.z + nz * w / 2;
    const rx = p.x - nx * w / 2, rz = p.z - nz * w / 2;
    const k = (i * 2) * 3;
    positions[k] = lx; positions[k + 1] = getTerrainHeight(lx, lz) + 0.035; positions[k + 2] = lz;
    positions[k + 3] = rx; positions[k + 4] = getTerrainHeight(rx, rz) + 0.035; positions[k + 5] = rz;
    const ku = (i * 2) * 2;
    uvs[ku] = 0; uvs[ku + 1] = distAcc; uvs[ku + 2] = 1; uvs[ku + 3] = distAcc;
    if (i < steps) {
      const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);   // 위(+Y)를 향하는 감기 순서(앞면 컬링 방지)
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildPaths(ctx) {
  const pathMat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.dirt.map, normalMap: ctx.T.dirt.normalMap, roughnessMap: ctx.T.dirt.roughnessMap,
    alphaMap: ctx.T.ribbonAlpha, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.1, 1.1)
  }));
  pathMat.name = 'pathDirt';
  applyDirtRibbonBlend(pathMat, { cacheKey: 'hometownPathDirtBlendV1', rut: true });
  ctx.pathMats = [pathMat];
  const group = new THREE.Group();
  group.name = 'Paths';
  for (let i = 0; i < LAYOUT.paths.length; i++) {
    const def = LAYOUT.paths[i];
    const geo = ctx.track(ribbonGeo(def.pts, def.width, { widthVar: true, seed: i * 1.7 }));
    // uv.v(길이 m)는 2.4m 타일로
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k), uv.getY(k) / 2.4);
    const mesh = new THREE.Mesh(geo, pathMat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.renderOrder = 1;
    mesh.name = 'path:' + def.id;
    group.add(mesh);
  }
  ctx.scene.add(group);
  ctx.pathGroup = group;
}

function buildPlaza(ctx) {
  const P = LAYOUT.plaza;
  const group = new THREE.Group();
  group.name = 'Plaza';
  // 자갈 디스크 — 평면 UV 미터
  const disc = ctx.track(new THREE.CircleGeometry(1, 84));
  disc.scale(P.rx, P.rz, 1);
  disc.rotateX(-Math.PI / 2);
  {
    const p = disc.attributes.position, uv = disc.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + P.x) / 1.0, (p.getZ(i) + P.z) / 1.0);
  }
  const plazaMat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.cobble.map, normalMap: ctx.T.cobble.normalMap, roughnessMap: ctx.T.cobble.roughnessMap,
    roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.25, 1.25),
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  }));
  plazaMat.name = 'plazaCobble';
  const discMesh = new THREE.Mesh(disc, plazaMat);
  discMesh.position.set(P.x, 0.03, P.z);
  discMesh.receiveShadow = true;
  discMesh.name = 'plaza:disc';
  group.add(discMesh);

  // 테두리 켜(둥근 강돌 블록) — 길이 들어오는 곳은 비워 둔다
  const b = createBatch(ctx.M);
  const identity = new THREE.Matrix4();
  const rng = mulberry32(0x9a2a);
  const pathEntries = [];
  for (const def of LAYOUT.paths) {
    // 경로의 양 끝점 중 광장 가까운 쪽
    const end = def.pts[0], start = def.pts[def.pts.length - 1];
    const d0 = Math.hypot(end[0] - P.x, end[1] - P.z), d1 = Math.hypot(start[0] - P.x, start[1] - P.z);
    pathEntries.push(d0 < d1 ? end : start);
    pathEntries.push(d0 < d1 ? def.pts[1] : def.pts[def.pts.length - 2]);
  }
  const kerbCount = 66;
  for (let i = 0; i < kerbCount; i++) {
    const a = (i / kerbCount) * TAU;
    const kx = P.x + Math.cos(a) * (P.rx + 0.08), kz = P.z + Math.sin(a) * (P.rz + 0.08);
    let nearPath = false;
    for (const e of pathEntries) if (Math.hypot(kx - e[0], kz - e[1]) < 1.9) { nearPath = true; break; }
    if (nearPath) continue;
    const w = 0.78 + rng() * 0.22, h = 0.16 + rng() * 0.07, d = 0.44 + rng() * 0.1;
    const ry = -a + Math.PI / 2 + (rng() - 0.5) * 0.16;
    const y = 0.055 + h * 0.5 - 0.04 + (rng() - 0.5) * 0.02;
    b.add(i % 3 === 0 ? 'stoneLight' : 'stone', bevelBoxGeo(w, h, d, 0.035), mMul(identity, mM(kx, y, kz, (rng() - 0.5) * 0.05, ry, (rng() - 0.5) * 0.05)));
  }
  // 광장 밖으로 흘러나온 판석 조각들 — 유기적인 가장자리
  for (let i = 0; i < 46; i++) {
    const a = rng() * TAU;
    const rr = 1.03 + rng() * 0.22;
    const fx = P.x + Math.cos(a) * P.rx * rr, fz = P.z + Math.sin(a) * P.rz * rr;
    let nearPath = false;
    for (const e of pathEntries) if (Math.hypot(fx - e[0], fz - e[1]) < 1.6) { nearPath = true; break; }
    if (nearPath) continue;
    const y = getTerrainHeight(fx, fz) + 0.035;
    b.add(rng() < 0.5 ? 'cobble' : 'stone', bevelBoxGeo(0.75 + rng() * 0.45, 0.07, 0.55 + rng() * 0.3, 0.03), mM(fx, y, fz, (rng() - 0.5) * 0.06, rng() * TAU, (rng() - 0.5) * 0.06));
  }
  b.flush(group, { name: 'plaza' });
  ctx.scene.add(group);
  ctx.plazaGroup = group;
}

/* 풀 포기 · 들꽃 — InstancedMesh 십자 카드(바람 흔들림은 정점 셰이더에서) */
function buildGrassTufts(ctx) {
  if (ctx.quality === 'low') return;
  const rng = mulberry32(0x63055);
  const P = LAYOUT.plaza, C = LAYOUT.cabin;
  const inPlaza = (x, z) => ((x - P.x) / (P.rx + 0.5)) ** 2 + ((z - P.z) / (P.rz + 0.5)) ** 2 < 1;
  function distToPath(x, z) {
    let best = 99;
    for (const def of LAYOUT.paths) {
      for (let i = 0; i < def.pts.length - 1; i++) {
        const ax = def.pts[i][0], az = def.pts[i][1], bx = def.pts[i + 1][0], bz = def.pts[i + 1][1];
        const vx = bx - ax, vz = bz - az;
        const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
        const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
        if (d < best) best = d;
      }
    }
    return best;
  }
  const bladeGeo = (() => {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2);
    return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed()]);
  })();
  ctx.track(bladeGeo);
  const bladeMat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.blade, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
    color: 0xffffff
  }));
  bladeMat.name = 'blade';
  ctx.bladeMat = bladeMat;
  // 바람 흔들림 — 인스턴스 위치 기준 사인
  bladeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.timeUniform;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
      'float sway = sin(uTime * 1.7 + wpos.x * 0.45 + wpos.z * 0.36) * 0.09 + sin(uTime * 2.9 + wpos.x * 1.1) * 0.03;',
      'transformed.x += sway * transformed.y;',
      'transformed.z += sway * 0.6 * transformed.y;'
    ].join('\n'));
  };

  const flowersGeo = bladeGeo;
  const flowerMat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.flower, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, metalness: 0
  }));
  flowerMat.name = 'flower';
  flowerMat.onBeforeCompile = bladeMat.onBeforeCompile;

  const N_BLADE = ctx.quality === 'low' ? 500 : 1600;
  const N_FLOWER = ctx.quality === 'low' ? 40 : 220;
  const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, N_BLADE);
  const flowers = new THREE.InstancedMesh(flowersGeo, flowerMat, N_FLOWER);
  blades.name = 'GrassTufts'; flowers.name = 'WildFlowers';
  blades.receiveShadow = true; blades.castShadow = false;
  flowers.receiveShadow = false; flowers.castShadow = false;
  blades.frustumCulled = false; flowers.frustumCulled = false;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const _c = new THREE.Color();
  let bi = 0, fi = 0, guard = 0;
  while (bi < N_BLADE && guard++ < N_BLADE * 14) {
    // 광장·오두막 주변을 중심으로 넓게 흩뿌린다
    const ang = rng() * TAU, rad = 4 + Math.pow(rng(), 0.72) * 34;
    const x = P.x + Math.cos(ang) * rad * 1.06, z = P.z + Math.sin(ang) * rad;
    if (Math.abs(x - TERRAIN.centerX) > 41 || Math.abs(z - TERRAIN.centerZ) > 41) continue;
    if (inPlaza(x, z)) continue;
    if (Math.hypot(x - C.x, z - C.z) < 5.4) continue;
    if (distToPath(x, z) < 1.25) continue;
    // 2026-12-26 확장 — 밀밭·시냇물·풍차·물레방아 자리에는 풀을 심지 않는다
    if (inFarmField(x, z, 1.05) || inBrookChannel(x, z, 0.45) || inBrookPond(x, z, 0.35)) continue;
    if (Math.hypot(x - FARM.windmill.x, z - FARM.windmill.z) < 3.4 || Math.hypot(x - BROOK.watermill.x, z - BROOK.watermill.z) < 3.6) continue;
    // 건물 발치 제외
    let blocked = false;
    for (const key of ['tavern', 'blacksmith', 'store', 'cottageNorth', 'cottageSouth']) {
      const B = LAYOUT[key];
      if (Math.hypot(x - B.x, z - B.z) < Math.max(B.w, B.d) * 0.72) { blocked = true; break; }
    }
    if (blocked) continue;
    const y = getTerrainHeight(x, z);
    const sc = 0.36 + rng() * 0.46;
    _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
    _p.set(x, y - 0.02, z); _s.set(sc * (1.45 + rng() * 0.6), sc, sc);
    _m.compose(_p, _q, _s);
    blades.setMatrixAt(bi, _m);
    const tone = 0.9 + rng() * 0.3;
    _c.setRGB(tone * (0.94 + rng() * 0.1), tone * 1.06, tone * 0.78);
    blades.setColorAt(bi, _c);
    bi++;
  }
  while (fi < N_FLOWER && guard++ < N_BLADE * 20) {
    const ang = rng() * TAU, rad = 5 + Math.pow(rng(), 0.7) * 26;
    const x = P.x + Math.cos(ang) * rad, z = P.z + Math.sin(ang) * rad;
    if (inPlaza(x, z) || distToPath(x, z) < 1.2 || Math.hypot(x - C.x, z - C.z) < 5.6) continue;
    if (inFarmField(x, z, 1.05) || inBrookChannel(x, z, 0.45) || inBrookPond(x, z, 0.35)) continue;
    if (Math.hypot(x - FARM.windmill.x, z - FARM.windmill.z) < 3.4 || Math.hypot(x - BROOK.watermill.x, z - BROOK.watermill.z) < 3.6) continue;
    const y = getTerrainHeight(x, z);
    const sc = 0.34 + rng() * 0.3;
    _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
    _p.set(x, y, z); _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    flowers.setMatrixAt(fi, _m);
    fi++;
  }
  blades.count = bi; flowers.count = fi;
  blades.instanceMatrix.needsUpdate = true; flowers.instanceMatrix.needsUpdate = true;
  if (blades.instanceColor) blades.instanceColor.needsUpdate = true;
  ctx.scene.add(blades); ctx.scene.add(flowers);
  ctx.grassTufts = blades; ctx.wildFlowers = flowers;
}

/* ═══════════════════════════════════════════════════════════════════════════
   건축 부품 — 박공지붕 · 창(문살·덧창·꽃상자) · 아치 문 · 벽등 · 굴뚝 · 간판 · 통·상자
   ═══════════════════════════════════════════════════════════════════════════ */

function scaleUV(geo, su, sv) {
  const uv = geo.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

/** 박공지붕(용마루 X축) — 널판 슬래브 + 겹쳐 얹은 널 스트립 + 용마루 덮개 + 박공 들보 + 서까래 끝 */
function buildGableRoof(ctx, b, f, o) {
  const len = o.len, span = o.span, wallTopY = o.wallTopY, pitch = o.pitch;
  const ov = o.ov === undefined ? 0.6 : o.ov;
  const half = span / 2 + ov;
  const tanP = Math.tan(pitch), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  const ridgeY = wallTopY + (span / 2) * tanP;
  const slopeLen = half / cosP;
  const thick = o.thick || 0.12;
  const sKey = o.matKey || 'shingle';
  const n = o.strips || 5;
  const stripLen = slopeLen / n;
  for (const side of [1, -1]) {
    const rx = side * pitch;
    const cy = ridgeY - (half / 2) * tanP + 0.02;
    const cz = side * (half / 2);
    b.add(sKey, boxGeo(len, thick, slopeLen), mMul(f, mM(0, cy, cz, rx, 0, 0)));
    for (let i = 0; i < n; i++) {
      const sDist = (i + 0.5) * stripLen;
      const off = thick * 0.5 + 0.035;
      const py = ridgeY - sinP * sDist + 0.02 + cosP * off;
      const pz = side * cosP * sDist + side * sinP * off;
      b.add(sKey, boxGeo(len + 0.02, 0.045, stripLen * 1.08), mMul(f, mM(0, py, pz, rx, 0, 0)));
    }
  }
  b.add(o.capKey || 'shingleDark', bevelBoxGeo(len + 0.08, 0.15, 0.28, 0.035), mMul(f, mM(0, ridgeY + 0.1, 0)));
  for (const ex of [-1, 1]) {
    for (const side of [1, -1]) {
      const rx = side * pitch;
      const cy = ridgeY - (half / 2) * tanP + 0.0;
      const cz = side * (half / 2);
      b.add('beam', bevelBoxGeo(0.09, 0.22, slopeLen + 0.06, 0.02), mMul(f, mM(ex * (len / 2), cy - 0.05, cz, rx, 0, 0)));
    }
  }
  const rafterN = Math.max(3, Math.round(len / 0.95));
  for (const side of [1, -1]) {
    for (let i = 0; i <= rafterN; i++) {
      const x = -len / 2 + 0.35 + (i / rafterN) * (len - 0.7);
      const sDist = half - 0.14;
      const py = ridgeY - sinP * sDist - cosP * 0.13;
      const pz = side * (cosP * sDist - sinP * 0.13);
      b.add('beam', bevelBoxGeo(0.085, 0.12, 0.46, 0.015), mMul(f, mM(x, py, pz, side * pitch, 0, 0)));
    }
  }
  return { ridgeY, half, slopeLen };
}

/** 박공 삼각 벽(로컬 XY 평면, 법선 +Z → ry=±π/2 로 ±X 박공에 세운다). UV 는 미터. */
function gableTriangleGeo(halfD, baseY, rise) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-halfD, baseY, 0, halfD, baseY, 0, 0, baseY + rise, 0]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([-halfD, baseY, halfD, baseY, 0, baseY + rise]), 2));
  g.computeVertexNormals();
  return g;
}

/** 반원 아치(문 상인방용) — 토러스 반호 + 미터 UV */
function archGeo(radius, tube) {
  const g = new THREE.TorusGeometry(radius, tube, 6, 14, Math.PI);
  scaleUV(g, (Math.PI * radius) / 0.6, (TAU * tube) / 0.6);
  return g;
}

/** 벽면 프레임에 창 달기 — 문틀(베벨) + 창살 + 발광 유리 + 덧창/꽃상자 선택 */
function addWindow(ctx, b, frame, o) {
  const w = o.w || 1.0, h = o.h || 1.15;
  const wm = o.mat || 'window';
  const pz = o.proud === undefined ? 0.0 : o.proud;
  const F = o.face !== undefined ? mMul(frame, mFrame(o.x || 0, o.y || 0, o.z || 0, o.ry || 0)) : frame;
  // 유리(발광) — PlaneGeometry 기본 uv 0..1 (window 재질 tile 1)
  b.add(wm, new THREE.PlaneGeometry(w - 0.12, h - 0.12), mMul(F, mM(0, 0, pz + 0.03)));
  // 문틀 4변
  b.add('beam', bevelBoxGeo(w + 0.3, 0.15, 0.16, 0.02), mMul(F, mM(0, h / 2 + 0.075, pz + 0.05)));
  b.add('beam', bevelBoxGeo(w + 0.36, 0.13, 0.24, 0.02), mMul(F, mM(0, -h / 2 - 0.065, pz + 0.09)));
  b.add('beam', bevelBoxGeo(0.14, h + 0.16, 0.16, 0.02), mMul(F, mM(-w / 2 - 0.07, 0, pz + 0.05)));
  b.add('beam', bevelBoxGeo(0.14, h + 0.16, 0.16, 0.02), mMul(F, mM(w / 2 + 0.07, 0, pz + 0.05)));
  // 창살 — 세로 1 · 가로 2 (2×3 격자)
  b.add('beam', bevelBoxGeo(0.045, h - 0.1, 0.06, 0.012), mMul(F, mM(0, 0, pz + 0.055)));
  b.add('beam', bevelBoxGeo(w - 0.1, 0.04, 0.06, 0.012), mMul(F, mM(0, -h / 6, pz + 0.055)));
  b.add('beam', bevelBoxGeo(w - 0.1, 0.04, 0.06, 0.012), mMul(F, mM(0, h / 6, pz + 0.055)));
  if (o.shutters) {
    for (const sx of [-1, 1]) {
      const sw = w * 0.46;
      b.add('timberDark', bevelBoxGeo(sw, h * 0.96, 0.055, 0.015), mMul(F, mM(sx * (w / 2 + 0.14 + sw / 2), 0, pz + 0.09, 0, sx * 0.12, 0)));
      b.add('iron', boxGeo(0.07, 0.05, 0.02), mMul(F, mM(sx * (w / 2 + 0.13), h * 0.32, pz + 0.105)));
      b.add('iron', boxGeo(0.07, 0.05, 0.02), mMul(F, mM(sx * (w / 2 + 0.13), -h * 0.32, pz + 0.105)));
    }
  }
  if (o.flowerBox) {
    b.add('timberDark', bevelBoxGeo(w * 0.92, 0.2, 0.24, 0.02), mMul(F, mM(0, -h / 2 - 0.25, pz + 0.2)));
    const n = Math.max(3, Math.round(w * 4));
    for (let i = 0; i < n; i++) {
      const fx = -w * 0.4 + (i / (n - 1)) * w * 0.8;
      b.add('foliage', new THREE.SphereGeometry(0.095, 8, 6), mMul(F, mM(fx, -h / 2 - 0.14 + (i % 2) * 0.02, pz + 0.22, 0, i, 0)));
      b.add(i % 2 ? 'petalRed' : 'petalYellow', new THREE.SphereGeometry(0.04, 6, 5), mMul(F, mM(fx + 0.03, -h / 2 - 0.08, pz + 0.28)));
    }
  }
  // 창 발광 글로우(선택)
  if (o.glow && ctx && !ctx.headless) {
    const gsp = addGlowSprite(ctx, o.glowParent || ctx.scene, F, w * 1.9, 0xffb45c, 0.38);
    if (gsp) gsp.userData.local = true;
  }
}

/** 아치 문 — 문틀·반원 아치·널빤지 문짝·철 경첩·고리 손잡이·디딤돌 2단 */
function addDoor(ctx, b, frame, o) {
  const w = o.w || 0.98, h = o.h || 2.02;
  const F = frame;
  const arch = o.arch !== false;
  // 문틀 세로대
  b.add('beam', bevelBoxGeo(0.14, h, 0.2, 0.025), mMul(F, mM(-w / 2 - 0.07, h / 2, 0.05)));
  b.add('beam', bevelBoxGeo(0.14, h, 0.2, 0.025), mMul(F, mM(w / 2 + 0.07, h / 2, 0.05)));
  if (arch) {
    b.add('beam', archGeo(w / 2 + 0.07, 0.072), mMul(F, mM(0, h, 0.05)));
    // 반원 나무 상인방(문짝 위)
    const halfDisc = new THREE.CircleGeometry(w / 2 - 0.02, 14, 0, Math.PI);
    scaleUV(halfDisc, 1.2, 1.2);
    b.add('timberDark', halfDisc, mMul(F, mM(0, h - 0.02, 0.015)));
  } else {
    b.add('beam', bevelBoxGeo(w + 0.3, 0.15, 0.2, 0.025), mMul(F, mM(0, h + 0.07, 0.05)));
  }
  // 문짝 — 세로 널빤지
  b.add('timberDark', bevelBoxGeo(w - 0.04, h - 0.04, 0.07, 0.015), mMul(F, mM(0, (h - 0.04) / 2, 0.02)));
  // 철 경첩띠 + 징
  for (const hy of [h * 0.24, h * 0.74]) {
    b.add('iron', boxGeo(w * 0.58, 0.065, 0.025), mMul(F, mM(-w * 0.14, hy, 0.07)));
    b.add('iron', new THREE.SphereGeometry(0.025, 6, 5), mMul(F, mM(-w * 0.38, hy, 0.08)));
    b.add('iron', new THREE.SphereGeometry(0.022, 6, 5), mMul(F, mM(-w * 0.08, hy, 0.08)));
  }
  // 고리 손잡이
  const ring = new THREE.TorusGeometry(0.075, 0.016, 5, 12);
  b.add('iron', ring, mMul(F, mM(w * 0.3, h * 0.48, 0.09)));
  b.add('iron', new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), mMul(F, mM(w * 0.3, h * 0.48 + 0.085, 0.085, Math.PI / 2, 0, 0)));
  // 디딤돌
  b.add('stone', bevelBoxGeo(w + 0.72, 0.14, 0.55, 0.035), mMul(F, mM(0, -0.06, 0.34)));
  b.add('stoneLight', bevelBoxGeo(w + 1.0, 0.12, 0.42, 0.035), mMul(F, mM(0, -0.17, 0.72)));
}

/** 벽등(철제 등롱) — 꺾쇠 + 사슬 + 등롱 + 가산 글로우 (+ 선택 점광) */
function addWallLantern(ctx, b, frame, o) {
  const F = frame;
  const x = o.x || 0, y = o.y || 0, z = o.z || 0;
  const L = mMul(F, mM(x, y, z));
  b.add('iron', boxGeo(0.05, 0.05, 0.5), mMul(L, mM(0, 0.34, 0.25)));
  b.add('iron', boxGeo(0.04, 0.04, 0.34), mMul(L, mM(0, 0.22, 0.2, 0.78, 0, 0)));
  b.add('iron', boxGeo(0.028, 0.15, 0.028), mMul(L, mM(0, 0.25, 0.48)));
  // 등롱 몸체
  b.add('ironDark', cylGeo(0.11, 0.15, 0.1, 8), mMul(L, mM(0, 0.16, 0.48)));
  b.add('lanternGlass', boxGeo(0.15, 0.2, 0.15), mMul(L, mM(0, 0.02, 0.48)));
  b.add('ironDark', boxGeo(0.19, 0.035, 0.19), mMul(L, mM(0, -0.08, 0.48)));
  for (const ox of [-1, 1]) for (const oz of [-1, 1]) b.add('ironDark', boxGeo(0.026, 0.22, 0.026), mMul(L, mM(ox * 0.085, 0.02, 0.48 + oz * 0.085)));
  return { localMatrix: mLocalWorld(F, x + 0.0, y + 0.02, z + 0.48) };
}
/** 프레임 로컬 좌표 → 월드 변환 행렬(스프라이트·점광 배치용 — 건물 그룹 변환은 별도) */
function mLocalWorld(F, x, y, z) { return mMul(F, mM(x, y, z)); }

/** 가산 글로우 스프라이트(따뜻한 빛 번짐) — 같은 색·투명도 재질 공유 */
function addGlowSprite(ctx, parent, localMatrix, size, color, opacity) {
  const key = color + ':' + opacity;
  let mat = ctx.glowMats.get(key);
  if (!mat) {
    mat = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    mat.userData.baseOpacity = opacity;
    ctx.glowMats.set(key, mat);
  }
  const s = new THREE.Sprite(mat);
  if (localMatrix) {
    const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const sc = new THREE.Vector3();
    localMatrix.decompose(p, q, sc);
    s.position.copy(p);
  }
  s.scale.set(size, size, 1);
  s.renderOrder = 3;
  parent.add(s);
  return s;
}

/** 돌 굴뚝 — 석조 몸체 + 갓 + 굴뚝관. 로컬 좌표(건물 그룹 자식)로 만든다. */
function addChimney(ctx, b, f, o) {
  const x = o.x, z = o.z, yBottom = o.bottom, yTop = o.top;
  const wdt = o.size || 0.92;
  b.add('stoneDark', bevelBoxGeo(wdt, yTop - yBottom, wdt, 0.04), mMul(f, mM(x, (yBottom + yTop) / 2, z)));
  b.add('stone', bevelBoxGeo(wdt + 0.2, 0.15, wdt + 0.2, 0.04), mMul(f, mM(x, yTop + 0.05, z)));
  b.add('stoneDark', cylGeo(0.17, 0.2, 0.34, 10), mMul(f, mM(x, yTop + 0.29, z)));
  return { topX: x, topY: yTop + 0.5, topZ: z };
}

/** 걸이 간판(벽면에서 수직으로 뻗은 철제 꺾쇠 + 양면 글씨 나무판) */
function addHangingSign(ctx, group, b, frame, o) {
  const F = frame;
  const x = o.x || 0, y = o.y || 0, z = o.z || 0;
  const L = mMul(F, mM(x, y, z));
  const armLen = 0.95;
  b.add('iron', boxGeo(0.055, 0.055, armLen), mMul(L, mM(0, 0.32, armLen / 2)));
  b.add('iron', boxGeo(0.04, 0.04, 0.55), mMul(L, mM(0, 0.2, 0.3, 0.72, 0, 0)));
  b.add('iron', boxGeo(0.03, 0.16, 0.03), mMul(L, mM(0, 0.18, armLen - 0.04)));
  b.add('iron', boxGeo(0.03, 0.16, 0.03), mMul(L, mM(0, 0.18, armLen - 0.72)));
  // 나무판 본체 (X 두께 · Y 높이 · Z 폭) — ±X 면에 글씨
  const bw = o.w || 0.98, bh = o.h || 0.62;
  const boardGeo = new THREE.BoxGeometry(0.06, bh, bw);
  const tex = o.text ? makeSignTexture(o.text, { emblem: !!o.emblem, px: o.px }) : null;
  const edgeMat = ctx.M.timberDark;
  if (tex) ctx.track(tex);
  const sideMat = ctx.track(new THREE.MeshStandardMaterial({
    map: tex || null, color: tex ? 0xffffff : 0x5a4028, roughness: 0.78, metalness: 0.05,
    emissive: tex ? 0x2a1a08 : 0x000000, emissiveIntensity: 0.6
  }));
  sideMat.userData.tile = 1;
  const mats = tex ? [sideMat, sideMat, edgeMat, edgeMat, edgeMat, edgeMat] : [edgeMat, edgeMat, edgeMat, edgeMat, edgeMat, edgeMat];
  // BoxGeometry 면 순서: +X, -X, +Y, -Y, +Z, -Z → ±X 가 글씨 면
  const mesh = new THREE.Mesh(boardGeo, mats);
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  L.decompose(pos, q, sc);
  mesh.position.copy(pos); mesh.quaternion.copy(q);
  const offset = new THREE.Vector3(0, -0.24 - bh / 2, armLen - 0.42).applyQuaternion(q);
  mesh.position.add(offset);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.name = 'sign:' + (o.text || '');
  group.add(mesh);
  ctx.track(boardGeo);
  return mesh;
}

/** 나무 통(배불뚝 라테 + 철테) */
function addBarrel(ctx, b, f, x, z, d = 0.78, h = 0.95, opts = {}) {
  const r = d / 2;
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const rr = r * (0.80 + 0.20 * Math.sin(Math.PI * t));
    pts.push(new THREE.Vector2(rr, t * h));
  }
  const lathe = new THREE.LatheGeometry(pts, 14);
  scaleUV(lathe, (TAU * r) / 1.6, h / 1.6);
  const F = f ? mMul(f, mM(x, 0, z)) : mM(x, 0, z);
  b.add('timber', lathe, F);
  // 철테 2개
  for (const t of [0.22, 0.78]) {
    const rr = r * (0.80 + 0.20 * Math.sin(Math.PI * t)) + 0.012;
    const hoop = new THREE.TorusGeometry(rr, 0.021, 5, 16);
    b.add('iron', hoop, mMul(F, mM(0, t * h, 0, Math.PI / 2, 0, 0)));
  }
  // 뚜껑
  b.add('timberDark', new THREE.CircleGeometry(r * 0.86, 14), mMul(F, mM(0, h - 0.01, 0, -Math.PI / 2, 0, 0)));
  if (opts.water) {
    b.add('water', new THREE.CircleGeometry(r * 0.8, 14), mMul(F, mM(0, h - 0.05, 0, -Math.PI / 2, 0, 0)));
  }
}

/** 참나무 상자(베벨 + 철 모서리 띠) */
function addCrate(ctx, b, f, x, y, z, w, h, d, ry = 0) {
  const F = f ? mMul(f, mM(x, y, z, 0, ry, 0)) : mM(x, y, z, 0, ry, 0);
  b.add('timber', bevelBoxGeo(w, h, d, 0.03), mMul(F, mM(0, h / 2, 0)));
  for (const sy of [0.12, 0.88]) {
    b.add('timberDark', boxGeo(w + 0.04, 0.07, 0.05), mMul(F, mM(0, h * sy, d / 2 + 0.005)));
    b.add('timberDark', boxGeo(w + 0.04, 0.07, 0.05), mMul(F, mM(0, h * sy, -d / 2 - 0.005)));
  }
}

/** 포대(부루랩 자루) */
function addSack(ctx, b, f, x, y, z, s = 1, ry = 0) {
  const F = f ? mMul(f, mM(x, y, z, 0, ry, 0)) : mM(x, y, z, 0, ry, 0);
  const g = new THREE.SphereGeometry(0.26 * s, 10, 8);
  g.scale(1, 1.18, 0.86);
  b.add('sackCloth', g, mMul(F, mM(0, 0.26 * s, 0)));
  b.add('sackCloth', cylGeo(0.1 * s, 0.14 * s, 0.14 * s, 8), mMul(F, mM(0, 0.56 * s, 0)));
  b.add('rope', cylGeo(0.105 * s, 0.105 * s, 0.035 * s, 8), mMul(F, mM(0, 0.5 * s, 0)));
}

/** 디딤돌·판석 한 조각 */
function addFlagstone(ctx, b, f, x, z, w, d, ry = 0) {
  b.add('stone', bevelBoxGeo(w, 0.08, d, 0.03), f ? mMul(f, mM(x, 0.04, z, 0, ry, 0)) : mM(x, 0.04, z, 0, ry, 0));
}

/* 한 벽면 하프팀버 골조 — 회벽 위에 얹는 기둥·보·가새 */
function frameHalfTimberWall(b, F, o) {
  const w = o.w, h = o.h;
  const y0 = -h / 2, y1 = h / 2;
  const z = 0.03;
  // 아래 보 · 위 보
  b.add('beam', bevelBoxGeo(w, 0.17, 0.15, 0.022), mMul(F, mM(0, y0 + 0.085, z)));
  b.add('beam', bevelBoxGeo(w, 0.17, 0.15, 0.022), mMul(F, mM(0, y1 - 0.085, z)));
  // 모서리 기둥
  const postW = 0.19;
  b.add('beam', bevelBoxGeo(postW, h, 0.16, 0.022), mMul(F, mM(-w / 2 + postW / 2 - 0.02, 0, z)));
  b.add('beam', bevelBoxGeo(postW, h, 0.16, 0.022), mMul(F, mM(w / 2 - postW / 2 + 0.02, 0, z)));
  // 중간 기둥
  if (o.studs) for (const sx of o.studs) b.add('beam', bevelBoxGeo(0.13, h - 0.14, 0.13, 0.018), mMul(F, mM(sx, 0, z)));
  // 가새(대각)
  if (o.braces !== false) {
    const bw = Math.min(0.95, w * 0.26);
    for (const s of [-1, 1]) {
      const xa = s * (w / 2 - postW - 0.02), ya = y0 + 0.17;
      const xb = s * (w / 2 - postW - 0.02 - bw), yb = y1 - 0.17;
      const dx = xb - xa, dy = yb - ya;
      const L = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      b.add('beam', bevelBoxGeo(L, 0.11, 0.105, 0.016), mMul(F, mM((xa + xb) / 2, (ya + yb) / 2, z + 0.005, 0, 0, ang)));
    }
  }
  if (o.midRail) {
    b.add('beam', bevelBoxGeo(w - 0.24, 0.125, 0.12, 0.018), mMul(F, mM(0, o.midRail, z)));
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   GLSL — viewer-vfx.html 검수済 3겹 노이즈 화염 셰이더 + GPU 시드 입자(불티·연기)
   ═══════════════════════════════════════════════════════════════════════════ */
const GLSL_NOISE = `
vec3 mod289(vec3 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x){ return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute3(vec3 x){ return mod289(((x * 34.0) + 1.0) * x); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute3( permute3( i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
float fbm3(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { s += a * snoise(p); p = R * p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
float fbm4(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { s += a * snoise(p); p = R * p * 2.03 + 7.1; a *= 0.5; }
  return s;
}
`;
const GLSL_VERT_UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const GLSL_FLAME = GLSL_NOISE + `
uniform float uTime, uSeed, uPulse, uIntensity;
uniform vec3 uCore, uMid, uTip;
varying vec2 vUv;

void main(){
  vec2 uv = vUv;
  float x = uv.x * 2.0 - 1.0;
  float y = uv.y;                       // 0 = 밑동, 1 = 꼭대기
  float t = uTime;

  // 위로 흐르는 대류 좌표
  vec2 p = vec2(x * 1.55 + uSeed, y * 2.15 - t * 1.15 + uSeed * 2.3);

  // 도메인 워프 → 말려 올라가는 불혀
  float w1 = fbm3(p + vec2(0.0, -t * 0.55));
  float w2 = snoise(p + vec2(7.1, 4.3) + vec2(-t * 0.35, 0.0));
  vec2 pw = p + vec2(w1 * 1.45 + x * 0.55 * (1.0 - y), w2 * 0.95);

  float n1 = fbm4(pw * 1.55 + 3.7);      // 몸통 노이즈
  float n2 = snoise(pw * 3.6 + 13.1);    // 디테일

  // 실루엣 반폭: 밑동은 넓고 위로 갈수록 자연스럽게 좁아짐
  float taper = mix(1.0, 0.05, pow(y, 0.92));
  float width = taper * (0.60 + 0.42 * (n1 * 0.5 + 0.5) + 0.22 * n2 + 0.16 * w1);
  float d = abs(x) / max(width, 0.02);

  // 부드러운 알파 경계 (각진 사각형 없음)
  float body = 1.0 - smoothstep(0.55, 1.12, d + y * 0.35 * n1);
  float topFade = 1.0 - smoothstep(0.50, 0.98, y + 0.33 * n1 + 0.16 * w2);
  float baseFade = smoothstep(0.0, 0.075, y);
  float alpha = clamp(body * topFade * baseFade, 0.0, 1.0);

  // 열장: 밑동·중심은 백열, 끝·가장자리는 진홍으로 식음
  float coreMask = exp(-d * d * 1.6);
  float heat = coreMask * (1.0 - 0.72 * y) + n1 * 0.16 + n2 * 0.08 - 0.05;
  heat = clamp(heat, 0.0, 1.0);
  vec3 col = mix(uTip, uMid, smoothstep(0.04, 0.42, heat));
  col = mix(col, uCore, smoothstep(0.52, 0.92, heat));

  float flick = uPulse * (0.86 + 0.28 * (n1 * 0.5 + 0.5));
  gl_FragColor = vec4(col * uIntensity * flick, alpha);
}`;

const GLSL_MOTE_VERT = `
uniform float uTime, uSpan, uSize, uPixelScale, uOpacity;
uniform vec3 uColA, uColB;
uniform int uStyle;
attribute vec4 aSeed;   // x: 각도, y: 반지름, z: 위상, w: 속도
attribute float aSize;
varying float vA; varying vec3 vC;
void main(){
  float t = uTime;
  float ang0 = aSeed.x, r0 = aSeed.y, ph = aSeed.z, sp = aSeed.w;
  float life = fract(t * sp + ph);
  vec3 p; float sz = 1.0; float al = 1.0; float c = life;

  if (uStyle == 0) {            // 불티 (상승 + 나선 흔들림)
    float ang = ang0 + sin(t * 1.1 + ph * 31.0) * 0.8 + life * 2.2;
    float rad = r0 * (0.45 + 1.5 * life);
    p = vec3(cos(ang) * rad, life * uSpan, sin(ang) * rad);
    sz = 1.0 - life * 0.55;
    al = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.55, 1.0, life));
    c = life;
  } else {                      // 연기 (부드러운 회갈색 퍼프)
    float ang = ang0 + sin(t * 0.35 + ph * 12.0) * 0.6;
    float rad = r0 * (0.5 + 1.2 * life);
    p = vec3(cos(ang) * rad, life * uSpan, sin(ang) * rad);
    al = smoothstep(0.0, 0.15, life) * (1.0 - life) * (1.0 - life);
    sz = 1.0 + life * 1.6;
    c = life;
  }

  vA = clamp(al * uOpacity, 0.0, 1.0);
  vC = mix(uColA, uColB, c);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float ps = aSize * sz * uSize * uPixelScale / max(0.15, -mv.z);
  gl_PointSize = clamp(ps, 1.0, 220.0);
}`;
const GLSL_MOTE_FRAG = `
varying float vA; varying vec3 vC;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;
  float core = pow(max(0.0, 1.0 - d), 1.8);
  float a = core * core * vA;
  vec3 col = mix(vC, vec3(1.0), pow(core, 3.0) * 0.65);
  gl_FragColor = vec4(col, a);
}`;
const GLSL_MOTE_FRAG_SMOKE = `
varying float vA; varying vec3 vC;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;
  float a = pow(max(0.0, 1.0 - d), 1.7) * vA;
  gl_FragColor = vec4(vC, a);
}`;

/** Y축 중심으로 교차하는 평면 묶음(불꽃 3겹) — 밑동 y=0 */
function makeCrossedPlanesGeometry(w, h, planes) {
  const pos = [], uv = [], idx = [];
  const n = planes || 3;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI;
    const ca = Math.cos(a), sa = Math.sin(a);
    const base = pos.length / 3;
    const hw = w * 0.5;
    const pts = [[-hw, 0], [hw, 0], [hw, h], [-hw, h]];
    for (const q of pts) pos.push(q[0] * ca, q[1], -q[0] * sa);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 3겹 노이즈 화염 스택 — 외곽 진홍 → 중간 호박 → 코어 백황 */
function addFlameStack(ctx, parent, x, y, z, scale = 1.0, opts = {}) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  const defs = [
    { seed: 1.3, intensity: 0.88, core: 0xff8f30, mid: 0xdd3c0c, tip: 0x640e04, w: 1.46, h: 1.70 },
    { seed: 4.7, intensity: 0.98, core: 0xffc64e, mid: 0xf56e14, tip: 0xa81f06, w: 1.06, h: 1.34 },
    { seed: 8.1, intensity: 1.12, core: 0xfff0bf, mid: 0xffcf50, tip: 0xff8418, w: 0.64, h: 0.98 }
  ];
  const mats = [];
  for (let i = 0; i < 3; i++) {
    const d = defs[i];
    const mat = ctx.track(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSeed: { value: d.seed + (opts.seed || 0) }, uPulse: { value: 1 },
        uIntensity: { value: d.intensity * (opts.intensity || 1) },
        uCore: { value: new THREE.Color(d.core) }, uMid: { value: new THREE.Color(d.mid) }, uTip: { value: new THREE.Color(d.tip) }
      },
      vertexShader: GLSL_VERT_UV, fragmentShader: GLSL_FLAME,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }));
    const geo = ctx.track(makeCrossedPlanesGeometry(d.w * scale, d.h * scale, 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2 + i;
    grp.add(mesh);
    mats.push(mat);
  }
  grp.userData.mats = mats;
  grp.userData.phase = (opts.phase === undefined ? (x * 1.7 + z * 0.9) : opts.phase);
  grp.userData.scale = scale;
  parent.add(grp);
  ctx.flameStacks.push(grp);
  return grp;
}

function makeMoteGeometry(count, rMin, rMax, sMin, sMax, seed) {
  const rnd = mulberry32(seed);
  const seeds = new Float32Array(count * 4), sizes = new Float32Array(count), pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = rnd() * TAU;
    seeds[i * 4 + 1] = rMin + rnd() * (rMax - rMin);
    seeds[i * 4 + 2] = rnd();
    seeds[i * 4 + 3] = 0.45 + rnd() * 0.9;
    sizes[i] = sMin + rnd() * (sMax - sMin);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return g;
}
function makeMoteMaterial(ctx, opts) {
  const m = ctx.track(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uSpan: { value: opts.span }, uSize: { value: opts.size || 1 },
      uPixelScale: { value: ctx.pointScale || 600 }, uOpacity: { value: opts.opacity === undefined ? 1 : opts.opacity },
      uColA: { value: new THREE.Color(opts.colA) }, uColB: { value: new THREE.Color(opts.colB) },
      uStyle: { value: opts.style || 0 }
    },
    vertexShader: GLSL_MOTE_VERT,
    fragmentShader: opts.smoke ? GLSL_MOTE_FRAG_SMOKE : GLSL_MOTE_FRAG,
    transparent: true, depthWrite: false,
    blending: opts.smoke ? THREE.NormalBlending : THREE.AdditiveBlending
  }));
  ctx.moteMats.push(m);
  return m;
}

/** 불티(가산 상승) — 화덕·모닥불 */
function addEmbers(ctx, parent, x, y, z, opts = {}) {
  const count = opts.count || 90;
  const geo = ctx.track(makeMoteGeometry(count, opts.rMin || 0.06, opts.rMax || 0.38, opts.sMin || 0.022, opts.sMax || 0.05, opts.seed || 1111));
  const mat = makeMoteMaterial(ctx, { span: opts.span || 1.9, size: opts.size || 1, opacity: opts.opacity || 1, colA: opts.colA || 0xffd98a, colB: opts.colB || 0xff3c0a, style: 0 });
  const pts = new THREE.Points(geo, mat);
  pts.position.set(x, y, z);
  pts.frustumCulled = false; pts.renderOrder = 6;
  parent.add(pts);
  if (opts.lean) pts.rotation.z = opts.lean;
  return pts;
}

/** 연기(부드러운 퍼프) — 굴뚝·화덕 */
function addSmoke(ctx, parent, x, y, z, opts = {}) {
  const count = opts.count || 26;
  const geo = ctx.track(makeMoteGeometry(count, opts.rMin || 0.05, opts.rMax || 0.28, opts.sMin || 0.34, opts.sMax || 0.7, opts.seed || 2222));
  const mat = makeMoteMaterial(ctx, { span: opts.span || 4.8, size: opts.size || 1, opacity: opts.opacity === undefined ? 0.17 : opts.opacity, colA: opts.colA || 0x9a8d80, colB: opts.colB || 0x4a423c, style: 5, smoke: true });
  const pts = new THREE.Points(geo, mat);
  pts.position.set(x, y, z);
  pts.frustumCulled = false; pts.renderOrder = 1;
  pts.rotation.z = opts.lean === undefined ? -0.1 : opts.lean;
  parent.add(pts);
  return pts;
}

/* ═══════════════════════════════════════════════════════════════════════════
   파수견 — 광장 순찰(잔디·자갈 위를 천천히 돌며 꼬리·다리 애니메이션)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildDog(ctx) {
  const M = ctx.M;
  const root = new THREE.Group();
  root.name = 'VillageDog';
  // 접지 그림자
  const blobMat = ctx.track(new THREE.MeshBasicMaterial({ map: ctx.T.blob, transparent: true, opacity: 0.55, depthWrite: false }));
  const blob = new THREE.Mesh(ctx.track(new THREE.PlaneGeometry(0.95, 0.95)), blobMat);
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; blob.renderOrder = 0;
  root.add(blob);
  const body = new THREE.Group(); root.add(body);
  const mk = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const gBody = ctx.track(new THREE.CapsuleGeometry(0.155, 0.44, 4, 10));
  gBody.rotateX(Math.PI / 2);
  scaleUV(gBody, 1.2, 1.0);
  body.add(mk(gBody, M.fur, 0, 0.46, 0));
  // 가슴
  const gChest = ctx.track(new THREE.SphereGeometry(0.16, 10, 8));
  body.add(mk(gChest, M.fur, 0, 0.47, 0.26));
  // 목 + 머리
  const head = new THREE.Group(); head.position.set(0, 0.56, 0.36); body.add(head);
  const gNeck = ctx.track(new THREE.CylinderGeometry(0.075, 0.1, 0.2, 8));
  head.add(mk(gNeck, M.fur, 0, -0.06, -0.08, 0.55));
  const gHead = ctx.track(new THREE.SphereGeometry(0.115, 10, 8));
  head.add(mk(gHead, M.fur, 0, 0.04, 0.06));
  const gSnout = ctx.track(new THREE.CapsuleGeometry(0.048, 0.1, 3, 8));
  gSnout.rotateX(Math.PI / 2);
  head.add(mk(gSnout, M.fur, 0, 0.0, 0.2));
  const gNose = ctx.track(new THREE.SphereGeometry(0.03, 6, 5));
  head.add(mk(gNose, M.ironDark, 0, 0.02, 0.27));
  for (const s of [-1, 1]) {
    const gEar = ctx.track(new THREE.ConeGeometry(0.042, 0.1, 6));
    head.add(mk(gEar, M.timberDark, s * 0.085, 0.14, 0.02, 0.1, 0, -s * 0.32));
    const gEye = ctx.track(new THREE.SphereGeometry(0.017, 6, 5));
    head.add(mk(gEye, M.dark, s * 0.055, 0.075, 0.145));
  }
  // 목걸이
  const gCollar = ctx.track(new THREE.TorusGeometry(0.1, 0.018, 5, 12));
  head.add(mk(gCollar, M.clothRed, 0, -0.13, -0.04, Math.PI / 2 - 0.35));
  // 다리 4개(피벗 그룹)
  const legs = [];
  const gUp = ctx.track(new THREE.CapsuleGeometry(0.04, 0.14, 3, 6));
  const gLow = ctx.track(new THREE.CylinderGeometry(0.03, 0.026, 0.17, 6));
  const gPaw = ctx.track(new THREE.SphereGeometry(0.042, 6, 5));
  for (const [lx, lz] of [[-0.1, 0.24], [0.1, 0.24], [-0.1, -0.24], [0.1, -0.24]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.42, lz);
    body.add(pivot);
    pivot.add(mk(gUp, M.fur, 0, -0.09, 0));
    pivot.add(mk(gLow, M.fur, 0, -0.27, 0.005));
    pivot.add(mk(gPaw, M.fur, 0, -0.36, 0.03));
    legs.push(pivot);
  }
  // 꼬리(위로 말린) — 피벗
  const tail = new THREE.Group(); tail.position.set(0, 0.55, -0.3); body.add(tail);
  const gTail = ctx.track(new THREE.CylinderGeometry(0.022, 0.038, 0.3, 7));
  tail.add(mk(gTail, M.fur, 0, 0.1, -0.09, -0.7));
  const gTailTip = ctx.track(new THREE.SphereGeometry(0.036, 6, 5));
  tail.add(mk(gTailTip, M.fur, 0, 0.24, -0.19));
  // 초기 위치
  const wp0 = LAYOUT.dogWaypoints[0];
  root.position.set(wp0[0], getTerrainHeight(wp0[0], wp0[1]) + 0.02, wp0[1]);
  ctx.scene.add(root);
  ctx.dog = { root, body, head, legs, tail, wp: 0, wait: 0, yaw: 0, phase: 0, x: wp0[0], z: wp0[1], moving: false };
}

function updateDog(ctx, dt, t) {
  const D = ctx.dog;
  if (!D) return;
  const wps = LAYOUT.dogWaypoints;
  const tgt = wps[(D.wp + 1) % wps.length];
  if (D.wait > 0) {
    D.wait -= dt;
    D.moving = false;
    // 앉아 쉬는 동안 꼬리만 살랑
    if (!ctx.reducedMotion) D.tail.rotation.y = Math.sin(t * 3.2) * 0.28;
    for (let i = 0; i < D.legs.length; i++) D.legs[i].rotation.x *= 0.85;
  } else {
    const dx = tgt[0] - D.x, dz = tgt[1] - D.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) {
      D.wp = (D.wp + 1) % wps.length;
      D.wait = 1.1 + ((D.wp * 37) % 10) * 0.14;
    } else {
      const speed = 1.35;
      const step = Math.min(dist, speed * dt);
      D.x += (dx / dist) * step; D.z += (dz / dist) * step;
      const wantYaw = Math.atan2(dx, dz);
      let dy = wantYaw - D.yaw;
      while (dy > Math.PI) dy -= TAU;
      while (dy < -Math.PI) dy += TAU;
      D.yaw += dy * Math.min(1, dt * 6);
      D.moving = true;
      if (!ctx.reducedMotion) {
        D.phase += dt * 9.2;
        for (let i = 0; i < D.legs.length; i++) {
          const ph = D.phase + (i === 0 || i === 3 ? 0 : Math.PI);
          D.legs[i].rotation.x = Math.sin(ph) * 0.55;
        }
        D.body.position.y = Math.abs(Math.sin(D.phase)) * 0.025;
        D.head.rotation.x = Math.sin(D.phase * 0.5) * 0.06;
        D.tail.rotation.y = Math.sin(D.phase * 1.4) * 0.5;
        D.tail.rotation.x = -0.15 + Math.sin(D.phase * 0.7) * 0.1;
      }
    }
  }
  D.root.position.set(D.x, getTerrainHeight(D.x, D.z) + 0.045, D.z);
  D.root.rotation.y = D.yaw;
}

/* ═══════════════════════════════════════════════════════════════════════════
   건물 — 하프팀버 여관·잡화점·민가 · 아버지의 통나무 오두막 · 대장간 화덕집
   ═══════════════════════════════════════════════════════════════════════════ */

/** 건물 로컬 좌표계의 행렬 위치에 가산 글로우 스프라이트 부착(그룹 변환 상속) */
function addGlowSpriteLocal(ctx, group, matrix, size, color, opacity) {
  const key = color + ':' + opacity;
  let mat = ctx.glowMats.get(key);
  if (!mat) {
    mat = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    mat.userData.baseOpacity = opacity;
    ctx.glowMats.set(key, mat);
  }
  const s = new THREE.Sprite(mat);
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  matrix.decompose(p, q, sc);
  s.position.copy(p);
  s.scale.set(size, size, 1);
  s.renderOrder = 3;
  group.add(s);
  return s;
}

/** 하프팀버 집(여관·잡화점·민가 공용) — 석조 기단 + 회벽·목조골조 + 제티 2층 + 널 지붕 + 창·문·굴뚝·간판 */
function buildHalfTimberHouse(ctx, def) {
  const M = ctx.M;
  const group = new THREE.Group();
  group.name = def.name || 'HalfTimberHouse';
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();
  const w = def.w, d = def.d;
  const plinthH = def.plinthH || 0.55;
  const wallH = def.wallH || 2.5;
  const floors = def.floors || 1;
  const upperH = def.upperH || 2.2;
  const jetty = floors >= 2 ? (def.jetty || 0.24) : 0;
  const pitch = def.pitch || 0.72;
  const y0 = plinthH, y1 = y0 + wallH;
  const W2 = w + 2 * jetty, D2 = d + 2 * jetty;

  /* 1) 강돌 기단 */
  b.add('stone', bevelBoxGeo(w + 0.32, plinthH + 0.44, d + 0.32, 0.055), mM(0, (plinthH - 0.44) / 2, 0));
  // 기단 모서리 큰 돌
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add('stoneLight', bevelBoxGeo(0.42, plinthH + 0.1, 0.42, 0.05), mM(sx * (w / 2 + 0.1), plinthH / 2 - 0.02, sz * (d / 2 + 0.1)));
  }

  /* 2) 1층 몸체(회벽) + 하프팀버 골조 4면 */
  b.add('plaster', boxGeo(w, wallH, d), mM(0, y0 + wallH / 2, 0));
  const studsX = def.frontStuds || [-w * 0.2, w * 0.2];
  frameHalfTimberWall(b, mFrame(0, y0 + wallH / 2, d / 2 + 0.01, 0), { w: w + 0.04, h: wallH, studs: studsX, braces: true });
  frameHalfTimberWall(b, mFrame(0, y0 + wallH / 2, -d / 2 - 0.01, Math.PI), { w: w + 0.04, h: wallH, studs: [-w * 0.22, w * 0.22], braces: true });
  frameHalfTimberWall(b, mFrame(w / 2 + 0.01, y0 + wallH / 2, 0, Math.PI / 2), { w: d + 0.04, h: wallH, studs: [-d * 0.22, d * 0.22], braces: true });
  frameHalfTimberWall(b, mFrame(-w / 2 - 0.01, y0 + wallH / 2, 0, -Math.PI / 2), { w: d + 0.04, h: wallH, studs: [-d * 0.22, d * 0.22], braces: true });

  /* 3) 2층(제티 돌출) + 골조 */
  let roofBaseY = y1;
  if (floors >= 2) {
    const yU = y1 + 0.08 + upperH;
    b.add('plaster', boxGeo(W2, upperH, D2), mM(0, y1 + 0.08 + upperH / 2, 0));
    // 제티 밑 장선(앞뒤로 삐져나온 들보 끝) + 단면 보
    for (const side of [1, -1]) {
      const nJ = Math.max(4, Math.round(w / 1.15));
      for (let i = 0; i <= nJ; i++) {
        const x = -w / 2 + 0.28 + (i / nJ) * (w - 0.56);
        b.add('beam', bevelBoxGeo(0.13, 0.16, jetty + 0.3, 0.02), mM(x, y1 + 0.02, side * (d / 2 + jetty / 2 + 0.02)));
      }
      // 제티 단면 보(가로)
      b.add('beam', bevelBoxGeo(W2 + 0.06, 0.2, 0.17, 0.022), mM(0, y1 + 0.11, side * (D2 / 2 + 0.01)));
    }
    b.add('beam', bevelBoxGeo(0.17, 0.2, D2 + 0.06, 0.022), mM(W2 / 2 + 0.01, y1 + 0.11, 0));
    b.add('beam', bevelBoxGeo(0.17, 0.2, D2 + 0.06, 0.022), mM(-W2 / 2 - 0.01, y1 + 0.11, 0));
    frameHalfTimberWall(b, mFrame(0, y1 + 0.08 + upperH / 2, D2 / 2 + 0.01, 0), { w: W2 + 0.04, h: upperH, studs: def.upperStuds || [-W2 * 0.22, W2 * 0.22], braces: true });
    frameHalfTimberWall(b, mFrame(0, y1 + 0.08 + upperH / 2, -D2 / 2 - 0.01, Math.PI), { w: W2 + 0.04, h: upperH, studs: [-W2 * 0.24, W2 * 0.24], braces: true });
    frameHalfTimberWall(b, mFrame(W2 / 2 + 0.01, y1 + 0.08 + upperH / 2, 0, Math.PI / 2), { w: D2 + 0.04, h: upperH, studs: [-D2 * 0.24, D2 * 0.24], braces: true });
    frameHalfTimberWall(b, mFrame(-W2 / 2 - 0.01, y1 + 0.08 + upperH / 2, 0, -Math.PI / 2), { w: D2 + 0.04, h: upperH, studs: [-D2 * 0.24, D2 * 0.24], braces: true });
    roofBaseY = yU;
  }

  /* 4) 박공지붕 + 박공 삼각벽(목조 박공 골조) */
  const roof = buildGableRoof(ctx, b, f0, { len: W2 + 0.98, span: D2, wallTopY: roofBaseY, pitch, ov: def.ov || 0.62, strips: 5, matKey: def.roofMat || 'shingle' });
  const rise = roof.ridgeY - roofBaseY;
  for (const sx of [1, -1]) {
    b.add('timber', gableTriangleGeo(D2 / 2, roofBaseY, rise), mM(sx * (W2 / 2 + 0.005), 0, 0, 0, sx * Math.PI / 2, 0));
    const gx = sx * (W2 / 2 + 0.07);
    for (const zk of [-D2 * 0.24, 0, D2 * 0.24]) {
      const hk = (D2 / 2 - Math.abs(zk)) * Math.tan(pitch) - 0.05;
      if (hk > 0.2) b.add('beam', bevelBoxGeo(0.1, hk, 0.11, 0.016), mM(gx, roofBaseY + hk / 2, zk));
    }
    b.add('beam', bevelBoxGeo(0.1, 0.11, D2 * 0.6, 0.016), mM(gx, roofBaseY + rise * 0.42, 0));
  }

  /* 5) 창문 — 앞/뒤/좌/우 벽면 프레임 (1층·2층 자동 y) */
  const wins = def.windows || [];
  for (let i = 0; i < wins.length; i++) {
    const wn = wins[i];
    const onUpper = !!wn.upper && floors >= 2;
    const midY = onUpper ? (y1 + 0.08 + upperH / 2) : (y0 + wallH / 2);
    const hw = onUpper ? W2 / 2 + 0.01 : w / 2 + 0.01;
    const hd = onUpper ? D2 / 2 + 0.01 : d / 2 + 0.01;
    let F;
    if (wn.face === 'front') F = mFrame(wn.x, midY + (wn.y || 0), hd, 0);
    else if (wn.face === 'back') F = mFrame(wn.x, midY + (wn.y || 0), -hd, Math.PI);
    else if (wn.face === 'right') F = mFrame(hw, midY + (wn.y || 0), wn.z, Math.PI / 2);
    else F = mFrame(-hw, midY + (wn.y || 0), wn.z, -Math.PI / 2);
    addWindow(ctx, b, F, { w: wn.w || 0.95, h: wn.h || 1.05, mat: wn.mat || 'window', shutters: wn.shutters, flowerBox: wn.flowerBox });
  }

  /* 6) 문 + 문 옆 벽등 */
  const doorX = def.doorX === undefined ? -w * 0.06 : def.doorX;
  const doorW = def.doorW || 0.98, doorH = def.doorH || 2.0;
  addDoor(ctx, b, mFrame(doorX, y0, d / 2 + 0.012, 0), { w: doorW, h: doorH, arch: def.doorArch !== false });
  const lanF = mFrame(doorX + doorW / 2 + 0.5, y0 + 1.68, d / 2 + 0.012, 0);
  addWallLantern(ctx, b, lanF, {});
  addGlowSpriteLocal(ctx, group, mMul(lanF, mM(0, 0.02, 0.48)), 1.3, 0xffb45c, 0.5);
  if (def.lanternLight !== false) {
    const pl = new THREE.PointLight(0xffb45c, def.lanternIntensity || 11, 9.5, 1.9);
    pl.position.set(doorX + doorW / 2 + 0.5, y0 + 1.72, d / 2 + 0.5);
    group.add(pl);
    ctx.lights.push({ light: pl, base: def.lanternIntensity || 11, speed: 8.3, phase: doorX * 2.1 });
  }

  /* 7) 굴뚝 + 연기 */
  let smokeAnchor = null;
  if (def.chimney !== false) {
    const ch = def.chimney || { x: -w * 0.26, z: -0.25 };
    smokeAnchor = addChimney(ctx, b, f0, { x: ch.x, z: ch.z, bottom: roofBaseY - 0.7, top: roof.ridgeY + (def.chimneyExtra || 1.05) });
  }

  /* 8) 조각 나무 간판(문양 문판 + 단철 브래킷) 또는 글씨 걸이 간판 */
  if (def.carvedSign) {
    const cs = WOODEN_SIGNS[def.carvedSign];
    const sf = mFrame(cs.local.x, cs.local.y, cs.local.z, 0);
    addCarvedWoodenSign(ctx, group, b, sf, def.carvedSign);
    ctx.woodenSigns[def.carvedSign] = { key: def.carvedSign, group: def.name, mesh: group };
  } else if (def.sign) {
    const sf = mFrame(def.sign.x === undefined ? 0 : def.sign.x, (def.sign.y === undefined ? (y0 + wallH - 0.05) : def.sign.y), d / 2 + 0.02, 0);
    addHangingSign(ctx, group, b, sf, { text: def.sign.text, emblem: def.sign.emblem, w: def.sign.w, h: def.sign.h, px: def.sign.px });
  }

  /* 9) 부속 소품 */
  if (def.barrels) for (const br of def.barrels) addBarrel(ctx, b, f0, br.x, br.z, br.d || 0.72, br.h || 0.9, br);
  if (def.crates) for (const cr of def.crates) addCrate(ctx, b, f0, cr.x, cr.y || 0, cr.z, cr.w || 0.62, cr.h || 0.58, cr.d || 0.62, cr.ry || 0);
  if (def.bench) {
    for (const bn of def.bench) {
      const bx = bn.x, bz = bn.z;
      b.add('timber', boxGeo(bn.len || 1.5, 0.07, 0.36), mM(bx, bn.y || 0.46, bz));
      for (const s of [-1, 1]) b.add('beam', bevelBoxGeo(0.12, bn.y || 0.46, 0.32, 0.02), mM(bx + s * ((bn.len || 1.5) / 2 - 0.18), (bn.y || 0.46) / 2, bz));
    }
  }

  b.flush(group, { name: 'house' });
  group.position.set(def.x, getTerrainHeight(def.x, def.z) - 0.02, def.z);
  group.rotation.y = def.ry;
  ctx.scene.add(group);
  if (smokeAnchor) addSmoke(ctx, group, smokeAnchor.topX, smokeAnchor.topY, smokeAnchor.topZ, { count: def.smokeCount || 26, span: def.smokeSpan || 4.6, seed: def.seed || 11 });
  ctx.buildings.push(group);
  return group;
}

/* ═══════════════════════════════════════════════════════════════════════════
   아버지의 외진 숲가 오두막 — 강돌 기단 · 8겹 통나무 벽(모서리 엇걸이) · 널 지붕 ·
   벽난로 돌굴뚝+연기 · 불 켜진 격자창 · 널 마루 처마 · 장작더미 · 도끼받침 · 벽등
   ═══════════════════════════════════════════════════════════════════════════ */
function buildCabin(ctx) {
  const M = ctx.M;
  const C = LAYOUT.cabin;
  const group = new THREE.Group();
  group.name = 'FatherCabin';
  const b = createBatch(M);
  const w = 6.2, d = 4.8;
  const y0 = 0.55, logR = 0.125, courses = 8, ch = 0.245;
  const f0 = new THREE.Matrix4();

  /* 1) 강돌 기단 */
  b.add('stone', bevelBoxGeo(w + 0.36, y0 + 0.44, d + 0.36, 0.055), mM(0, (y0 - 0.44) / 2, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add('stoneLight', bevelBoxGeo(0.46, y0 + 0.1, 0.46, 0.05), mM(sx * (w / 2 + 0.12), y0 / 2 - 0.02, sz * (d / 2 + 0.12)));
  }

  /* 2) 8겹 통나무 벽 — 앞뒤(축 X)·좌우(축 Z) 반 코스 엇걸이, 모서리 돌출 */
  for (let i = 0; i < courses; i++) {
    const yA = y0 + 0.125 + i * ch;
    for (const zc of [d / 2, -d / 2]) {
      b.add('log', cylGeo(logR, logR, w + 0.62, 12), mM(0, yA, zc, (i % 2) * 0.55 + zc * 0.17, 0, Math.PI / 2));
    }
    const yB = yA + ch / 2;
    for (const xc of [w / 2, -w / 2]) {
      b.add('log', cylGeo(logR, logR, d + 0.62, 12), mM(xc, yB, 0, Math.PI / 2, (i % 2) * 0.55 + xc * 0.17, 0));
    }
  }
  const wallTop = y0 + 0.125 + (courses - 1) * ch + logR;

  /* 3) 박공지붕 + 박공 삼각벽 */
  const pitch = 0.72;
  const roof = buildGableRoof(ctx, b, f0, { len: w + 1.0, span: d, wallTopY: wallTop, pitch, ov: 0.64, strips: 5, matKey: 'shingle' });
  const rise = roof.ridgeY - wallTop;
  for (const sx of [1, -1]) {
    b.add('timber', gableTriangleGeo(d / 2, wallTop, rise), mM(sx * (w / 2 + 0.1), 0, 0, 0, sx * Math.PI / 2, 0));
    const gx = sx * (w / 2 + 0.17);
    for (const zk of [-d * 0.24, d * 0.24]) {
      const hk = (d / 2 - Math.abs(zk)) * Math.tan(pitch) - 0.05;
      b.add('beam', bevelBoxGeo(0.115, hk, 0.115, 0.018), mM(gx, wallTop + hk / 2, zk));
    }
    b.add('beam', bevelBoxGeo(0.105, 0.115, d * 0.58, 0.018), mM(gx, wallTop + rise * 0.45, 0));
  }

  /* 4) 앞마루(처마) — 기단·마루널·기둥 3개·외쪽 지붕(겹널) */
  const px0 = -2.05, px1 = 2.25, pz0 = d / 2, pz1 = d / 2 + 1.42;
  const pw = px1 - px0, pcx = (px0 + px1) / 2;
  b.add('stone', bevelBoxGeo(pw + 0.12, 0.82, 1.48, 0.05), mM(pcx, 0.07, (pz0 + pz1) / 2));
  const plankN = 6, pwid = pw / plankN;
  for (let i = 0; i < plankN; i++) {
    b.add('timber', boxGeo(pwid - 0.025, 0.075, 1.46), mM(px0 + (i + 0.5) * pwid, y0 - 0.038, (pz0 + pz1) / 2 + 0.01));
  }
  for (const px of [px0 + 0.17, pcx, px1 - 0.17]) {
    b.add('beam', bevelBoxGeo(0.16, 2.34, 0.16, 0.022), mM(px, y0 + 1.17, pz1 - 0.15));
    b.add('beam', bevelBoxGeo(0.085, 0.075, 0.62, 0.014), mM(px, y0 + 2.12, pz1 - 0.44, 0.66, 0, 0));
  }
  b.add('beam', bevelBoxGeo(pw + 0.3, 0.2, 0.18, 0.025), mM(pcx, y0 + 2.36, pz1 - 0.15));
  // 처마 지붕(벽 쪽 3.02 → 앞 2.67)
  const pr = Math.atan2(0.35, 1.56);
  const pLen = Math.hypot(0.35, 1.56);
  const pcy = 2.845, pcz = 3.18;
  b.add('shingle', boxGeo(pw + 0.62, 0.1, pLen + 0.14), mM(pcx, pcy, pcz, pr, 0, 0));
  for (let i = 0; i < 2; i++) {
    const sD = (i + 0.5) * (pLen / 2);
    b.add('shingle', boxGeo(pw + 0.64, 0.045, pLen / 2 + 0.06), mM(pcx, pcy - Math.sin(pr) * sD + Math.cos(pr) * 0.085, pcz + Math.cos(pr) * sD + Math.sin(pr) * 0.085, pr, 0, 0));
  }
  for (const sx of [-1, 1]) {
    b.add('beam', bevelBoxGeo(0.085, 0.17, pLen + 0.12, 0.018), mM(pcx + sx * (pw + 0.62) / 2, pcy - 0.03, pcz, pr, 0, 0));
  }

  /* 5) 아치 문 + 벽등 + 문 발치 디딤돌 */
  addDoor(ctx, b, mFrame(0, y0, d / 2 + 0.13, 0), { w: 0.88, h: 1.42, arch: true });
  const lanF = mFrame(0.98, y0 + 1.44, d / 2 + 0.135, 0);
  addWallLantern(ctx, b, lanF, {});
  addGlowSpriteLocal(ctx, group, mMul(lanF, mM(0, 0.02, 0.48)), 1.3, 0xffb45c, 0.52);
  const pl = new THREE.PointLight(0xffb45c, 12, 9.5, 1.9);
  pl.position.set(0.98, y0 + 1.48, d / 2 + 0.6);
  group.add(pl);
  ctx.lights.push({ light: pl, base: 12, speed: 8.3, phase: 1.7 });

  /* 6) 불 켜진 격자창 — 앞벽 2개 + 양쪽 박공벽 + 다락 창 */
  const fz = d / 2 + 0.135;
  addWindow(ctx, b, mFrame(-1.52, y0 + 1.12, fz, 0), { w: 0.82, h: 0.9, mat: 'window', shutters: true });
  addWindow(ctx, b, mFrame(1.62, y0 + 1.16, fz, 0), { w: 0.98, h: 1.0, mat: 'windowB', flowerBox: true });
  const fx = w / 2 + 0.135;
  addWindow(ctx, b, mFrame(fx, y0 + 1.2, 0.75, Math.PI / 2), { w: 0.95, h: 1.0, mat: 'windowC', flowerBox: true });
  addWindow(ctx, b, mFrame(fx, wallTop + 0.72, 0.0, Math.PI / 2), { w: 0.56, h: 0.62, mat: 'window' });
  addWindow(ctx, b, mFrame(-fx, y0 + 1.2, -0.55, -Math.PI / 2), { w: 0.9, h: 0.95, mat: 'windowB', shutters: true });

  /* 7) 벽난로 돌굴뚝 + 연기 */
  const chim = addChimney(ctx, b, f0, { x: -1.95, z: -0.55, bottom: 1.9, top: roof.ridgeY + 0.95, size: 0.95 });
  // 굴뚝 어깨(경사 받침)
  b.add('stoneDark', bevelBoxGeo(1.25, 0.5, 1.2, 0.05), mM(-1.95, 3.9, -0.55));

  /* 8) 장작더미(-X 박공벽 옆) · 도끼받침 · 통 · 벤치 */
  const logLen = 0.82;
  for (let col = 0; col < 4; col++) {
    const zc = 2.16 + col * 0.185;
    const rows = 5 - (col % 2);
    for (let r = 0; r < rows; r++) {
      const rr = 0.068 + ((col + r) % 3) * 0.006;
      b.add('bark', cylGeo(rr, rr, logLen * (0.9 + ((col * 3 + r) % 4) * 0.03), 8), mM(-3.7 + (r % 2) * 0.03, 0.07 + r * 0.15, zc, Math.PI / 2, (col * 3 + r) * 0.7, 0));
    }
  }
  // 장작 받침 기둥
  for (const zc of [2.06, 2.9]) b.add('beam', bevelBoxGeo(0.08, 0.9, 0.08, 0.015), mM(-3.45, 0.45, zc));
  // 도끼받침 통나무 + 도끼
  b.add('log', cylGeo(0.27, 0.3, 0.46, 12), mM(-3.75, 0.23, 1.45));
  b.add('beam', bevelBoxGeo(0.05, 0.78, 0.05, 0.012), mM(-3.78, 0.62, 1.45, 0, 0, 0.42));
  b.add('iron', bevelBoxGeo(0.16, 0.15, 0.045, 0.012), mM(-3.6, 0.44, 1.45, 0, 0, 0.42));
  // 통 · 벤치
  addBarrel(ctx, b, f0, 2.6, 2.62, 0.68, 0.86);
  b.add('timber', boxGeo(1.4, 0.065, 0.36), mM(1.45, y0 + 0.43, 2.82));
  for (const s of [-1, 1]) b.add('beam', bevelBoxGeo(0.12, 0.43, 0.32, 0.02), mM(1.45 + s * 0.52, y0 + 0.215, 2.82));
  // 문 앞 마당 디딤돌
  addFlagstone(ctx, b, f0, 0, 4.05, 1.35, 0.6, 0.02);
  addFlagstone(ctx, b, f0, -0.1, 4.72, 1.05, 0.55, -0.05);

  b.flush(group, { name: 'cabin' });
  group.position.set(C.x, getTerrainHeight(C.x, C.z) - 0.01, C.z);
  group.rotation.y = C.ry;
  ctx.scene.add(group);
  addSmoke(ctx, group, chim.topX, chim.topY, chim.topZ, { count: 30, span: 5.2, seed: 21, opacity: 0.2 });
  ctx.buildings.push(group);
  ctx.cabin = group;
  return group;
}

/* ═══════════════════════════════════════════════════════════════════════════
   대장간 「브란의 화덕」 — 강돌 벽 + 열린 앞기둥 천막지붕 · 이글거리는 화덕(불구멍·후드·굴뚝) ·
   풀무 · 모루 GLB · 무기 거치대 GLB · 작업대 · 담금통 · 숫돌
   ═══════════════════════════════════════════════════════════════════════════ */
function buildSmithy(ctx) {
  const M = ctx.M, def = LAYOUT.blacksmith;
  const group = new THREE.Group();
  group.name = 'Blacksmith';
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();
  const w = def.w, d = def.d;
  const wallH = 2.95, baseY = 0.1;

  /* 바닥 판석 */
  b.add('cobble', boxGeo(w + 0.5, 0.1, d + 0.5), mM(0, 0.03, 0));

  /* 강돌 벽 — 뒷벽 · 왼쪽 벽 · 오른쪽 뒤 절반 */
  b.add('stone', boxGeo(w, wallH, 0.46), mM(0, baseY + wallH / 2, -d / 2 + 0.23));
  b.add('stone', boxGeo(0.46, wallH, d), mM(-w / 2 + 0.23, baseY + wallH / 2, 0));
  b.add('stone', boxGeo(0.46, wallH, d * 0.52), mM(w / 2 - 0.23, baseY + wallH / 2, -d / 2 + d * 0.26 + 0.14));

  /* 앞 기둥 3개 + 처마 보 + 가새 */
  const postZ = d / 2 - 0.26;
  for (const px of [-w / 2 + 0.28, 0.55, w / 2 - 0.28]) {
    b.add('beam', bevelBoxGeo(0.2, wallH, 0.2, 0.025), mM(px, baseY + wallH / 2, postZ));
    b.add('beam', bevelBoxGeo(0.1, 0.08, 0.62, 0.014), mM(px, baseY + wallH - 0.42, postZ - 0.28, 0.74, 0, 0));
  }
  b.add('beam', bevelBoxGeo(w + 0.6, 0.22, 0.2, 0.025), mM(0, baseY + wallH + 0.02, postZ));
  b.add('beam', bevelBoxGeo(w + 0.4, 0.22, 0.2, 0.025), mM(0, baseY + wallH + 0.02, -d / 2 + 0.23));

  /* 박공지붕 */
  const roofBase = baseY + wallH + 0.1;
  const roof = buildGableRoof(ctx, b, f0, { len: w + 1.05, span: d, wallTopY: roofBase, pitch: 0.6, ov: 0.7, strips: 5, matKey: 'shingle' });
  const rise = roof.ridgeY - roofBase;
  for (const sx of [1, -1]) {
    b.add('timber', gableTriangleGeo(d / 2, roofBase, rise), mM(sx * (w / 2 + 0.005), 0, 0, 0, sx * Math.PI / 2, 0));
  }

  /* 화덕 — 강돌 몸체 + 불구멍(아치·이글거리는 석탄) + 사각 후드 + 굴뚝 */
  const hx = -1.4, hz = -1.0;
  b.add('stoneDark', bevelBoxGeo(2.4, 1.3, 1.55, 0.055), mM(hx, 0.7, hz));
  b.add('stone', bevelBoxGeo(2.55, 0.15, 1.7, 0.055), mM(hx, 1.4, hz));
  b.add('dark', boxGeo(1.02, 0.7, 0.26), mM(hx, 0.84, hz + 0.66));
  b.add('ironDark', boxGeo(0.98, 0.08, 0.22), mM(hx, 0.52, hz + 0.68));
  b.add('emberCoals', new THREE.PlaneGeometry(0.84, 0.2), mM(hx, 0.6, hz + 0.792, -0.5, 0, 0));
  for (const [cx, cy, cs] of [[-0.28, 0.6, 0.075], [-0.06, 0.58, 0.06], [0.2, 0.61, 0.08], [0.34, 0.58, 0.055]]) {
    b.add('ironDark', new THREE.DodecahedronGeometry(cs, 0), mM(hx + cx, cy, hz + 0.73, cx * 3, cs * 20, 0));
  }
  b.add('stoneDark', archGeo(0.54, 0.085), mM(hx, 1.18, hz + 0.73));
  // 사각 뿔대 후드
  const hood = new THREE.CylinderGeometry(0.52, 1.28, 1.5, 4, 1);
  hood.rotateY(Math.PI / 4);
  scaleUV(hood, 2.4, 1.4);
  b.add('stoneDark', hood, mM(hx, 2.24, hz - 0.06));
  const chimTop = roof.ridgeY + 0.55;
  b.add('stoneDark', bevelBoxGeo(0.82, chimTop - 2.9, 0.82, 0.04), mM(hx, (chimTop + 2.9) / 2, hz - 0.06));
  b.add('stone', bevelBoxGeo(1.0, 0.14, 1.0, 0.04), mM(hx, chimTop + 0.05, hz - 0.06));
  b.add('stoneDark', cylGeo(0.17, 0.2, 0.3, 10), mM(hx, chimTop + 0.26, hz - 0.06));

  /* 풀무(벨로우즈) — 왼쪽 벽 앞 나무 풀무 + 가죽 + 노즐 */
  const bx = -2.28, bz = 0.35;
  b.add('timber', bevelBoxGeo(0.5, 0.42, 0.95, 0.04), mM(bx, 0.62, bz, 0, 0, 0.1));
  b.add('cloth', bevelBoxGeo(0.42, 0.16, 0.8, 0.05), mM(bx, 0.86, bz, 0, 0, 0.1));
  b.add('beam', bevelBoxGeo(0.06, 0.06, 0.85, 0.012), mM(bx + 0.1, 1.1, bz, 0.15, 0, 0));
  b.add('iron', cylGeo(0.05, 0.07, 0.75, 8), mM(bx + 0.12, 0.78, bz - 0.8, 1.25, 0, 0));
  for (const lz of [bz - 0.4, bz + 0.4]) b.add('beam', bevelBoxGeo(0.52, 0.1, 0.1, 0.015), mM(bx, 0.33, lz));

  /* 작업대(오른쪽) + 공구 */
  b.add('timber', boxGeo(2.0, 0.1, 0.72), mM(1.45, 0.95, 0.95));
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.26, 0.26]) b.add('beam', bevelBoxGeo(0.1, 0.95, 0.1, 0.015), mM(1.45 + sx, 0.475, 0.95 + sz));
  b.add('beam', bevelBoxGeo(0.05, 0.05, 0.4, 0.012), mM(1.0, 1.03, 0.9, 0, 0.5, 0)); // 망치 자루
  b.add('iron', bevelBoxGeo(0.12, 0.09, 0.2, 0.012), mM(1.0, 1.03, 0.9, 0, 0.5, 0));
  b.add('iron', boxGeo(0.05, 0.03, 0.55), mM(1.75, 1.02, 0.92, 0, 0.25, 0)); // 집게
  b.add('iron', boxGeo(0.05, 0.03, 0.55), mM(1.82, 1.02, 0.90, 0, 0.25, 0));

  /* 모루 그루터기 · 담금통 · 숫돌대 · 숯더미 */
  b.add('log', cylGeo(0.3, 0.34, 0.4, 12), mM(0.2, 0.26, 0.35));
  addBarrel(ctx, b, f0, -2.15, 1.5, 0.66, 0.82, { water: true });
  b.add('beam', bevelBoxGeo(0.08, 0.85, 0.08, 0.015), mM(2.2, 0.42, 1.75));
  b.add('beam', bevelBoxGeo(0.08, 0.85, 0.08, 0.015), mM(2.2, 0.42, 1.15));
  b.add('stone', cylGeo(0.3, 0.3, 0.13, 14), mM(2.2, 0.88, 1.45, 0, 0, Math.PI / 2));
  const rngCoal = mulberry32(0xc0a1);
  for (let i = 0; i < 14; i++) {
    const a = rngCoal() * TAU, rr = rngCoal() * 0.55;
    const sc = 0.1 + rngCoal() * 0.13;
    const gc = new THREE.DodecahedronGeometry(sc, 0);
    b.add('ironDark', gc, mM(1.0 + Math.cos(a) * rr, 0.08 + sc * 0.4, -1.72 + Math.sin(a) * rr * 0.6, rngCoal() * 2, rngCoal() * 6, rngCoal() * 2));
  }

  /* 간판 — 중세 조각 나무 간판(망치+모루) 단철 브래킷 */
  {
    const cs = WOODEN_SIGNS.blacksmith;
    addCarvedWoodenSign(ctx, group, b, mFrame(cs.local.x, cs.local.y, cs.local.z, 0), 'blacksmith');
    ctx.woodenSigns.blacksmith = { key: 'blacksmith', group: group.name, mesh: group };
  }

  b.flush(group, { name: 'smithy' });
  group.position.set(def.x, getTerrainHeight(def.x, def.z) - 0.02, def.z);
  group.rotation.y = def.ry;
  ctx.scene.add(group);

  /* 화덕 불 — 3겹 GLSL 화염 + 불티 + 연기 + 점광(깜빡임) */
  const fireGrp = new THREE.Group(); fireGrp.position.set(hx, 0.48, hz + 0.66); group.add(fireGrp);
  addFlameStack(ctx, fireGrp, 0, 0, 0, 0.5, { intensity: 0.92, seed: 3.1 });
  addEmbers(ctx, fireGrp, 0, 0.1, 0.02, { count: 54, span: 1.6, seed: 3301 });
  addSmoke(ctx, group, hx, chimTop + 0.42, hz - 0.06, { count: 26, span: 4.4, seed: 31, opacity: 0.22 });
  const fl = new THREE.PointLight(0xff7a2a, 20, 12, 1.85);
  fl.position.set(hx, 1.0, hz + 1.0);
  group.add(fl);
  ctx.lights.push({ light: fl, base: 20, speed: 9.1, phase: 2.3, flicker: 0.22 });
  // 화덕 앞 바닥에 흘러나오는 주황 빛 번짐
  addGlowSpriteLocal(ctx, group, mM(hx, 0.74, hz + 0.86), 1.1, 0xff8a3c, 0.32);

  ctx.buildings.push(group);
  ctx.smithy = group;
  // GLB 소품 슬롯(모루 · 무기 거치대) — 로컬 좌표
  ctx.glbSlots.push({ key: 'anvil', parent: group, x: 0.2, y: 0.08, z: 0.35, ry: 0.5, targetHeight: 0.95, tint: 0.62, roughness: 0.55, metalness: 0.55, stump: true });
  ctx.glbSlots.push({ key: 'weaponRack', parent: group, x: 2.05, y: 0.08, z: -1.55, ry: -0.35, targetHeight: 1.74, tint: 0.62, roughness: 0.85, metalness: 0.05 });
  // 모루 밧줄 그루터기(장식)
  return group;
}

/* ═══════════════════════════════════════════════════════════════════════════
   마을 잡화 건물 — 잡화점 진열대 · 강돌 우물 · 모닥불(3겹 GLSL 화염+가마솥) ·
   울타리 · 장작 의자 — 그리고 숲(재사용 아덴 참나무·소나무) · 관목 · 바위 · GLB 소품
   ═══════════════════════════════════════════════════════════════════════════ */

function addExtraMaterials(ctx) {
  const M = ctx.M, T = ctx.T;
  function std(key, params) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ metalness: 0, roughness: 1 }, params));
    m.name = key; m.userData.tile = 1; M[key] = m; ctx.track(m);
    return m;
  }
  std('foliage', { color: 0x516d2e, roughness: 0.95 });
  std('foliageDark', { color: 0x3a5522, roughness: 0.95 });
  std('petalRed', { color: 0xb43a2c, roughness: 0.85 });
  std('petalYellow', { color: 0xe2c046, roughness: 0.85 });
  std('sackCloth', { color: 0xb59b72, roughness: 0.97 });
  std('lanternGlass', { color: 0x140d06, emissive: 0xffbe6a, emissiveIntensity: 2.4, roughness: 0.4 });
  std('emberCoals', { map: T.window[2], emissiveMap: T.window[2], color: 0x140b06, emissive: 0xff8a3a, emissiveIntensity: 1.35, roughness: 0.85 });
  std('bread', { color: 0xa9743c, roughness: 0.9 });
  std('cheese', { color: 0xd8b24a, roughness: 0.8 });
  std('ceramic', { color: 0x8a5a3c, roughness: 0.45 });
  std('soil', { color: 0x4a3524, roughness: 1 });
  std('clothGreen', { color: 0x3f5a34, roughness: 0.94 });
  std('clothPurple', { color: 0x5a3a5e, roughness: 0.94 });
  std('woodCarved', { color: 0xb18a54, roughness: 0.84 });
  std('parchment', { map: T.parchment, color: 0xffffff, roughness: 0.92 });
  std('ink', { color: 0x2a1c10, roughness: 0.9 });
  const leaf = new THREE.MeshStandardMaterial({ map: T.leafClump, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.86, metalness: 0 });
  leaf.name = 'leafClump'; leaf.userData.tile = 1; M.leafClump = leaf; ctx.track(leaf);
}

/* ── 잡화점 진열대(천막 노점) ── */
function buildStoreStall(ctx) {
  const def = LAYOUT.storeStall;
  const M = ctx.M, T = ctx.T;
  const group = new THREE.Group();
  group.name = 'StoreStall';
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();
  b.add('cobble', boxGeo(3.5, 0.08, 2.5), mM(0, 0.03, 0));
  for (const sx of [-1.5, 1.5]) for (const sz of [-0.62, 0.62]) {
    b.add('beam', bevelBoxGeo(0.14, 2.58, 0.14, 0.022), mM(sx, 1.3, sz));
    b.add('beam', bevelBoxGeo(0.08, 0.07, 0.5, 0.014), mM(sx, 2.24, sz + (sz > 0 ? -0.2 : 0.2), sz > 0 ? 0.7 : -0.7, 0, 0));
  }
  b.add('beam', bevelBoxGeo(3.24, 0.15, 0.15, 0.022), mM(0, 2.57, -0.62));
  b.add('beam', bevelBoxGeo(3.24, 0.15, 0.15, 0.022), mM(0, 2.72, 0.62));
  // 카운터
  b.add('timber', boxGeo(3.1, 0.1, 0.82), mM(0, 1.0, 0.42));
  b.add('timberDark', boxGeo(3.1, 0.88, 0.07), mM(0, 0.56, 0.8));
  b.add('timberDark', boxGeo(0.08, 1.0, 0.74), mM(-1.51, 0.5, 0.42));
  b.add('timberDark', boxGeo(0.08, 1.0, 0.74), mM(1.51, 0.5, 0.42));
  // 차양 천막(기운 판) + 앞 스캘럽 처마
  const ar = 0.26;
  b.add('awning', boxGeo(3.42, 0.045, 1.95), mM(0, 2.46, 0.1, ar, 0, 0));
  // 뒷 선반 + 약병/단지
  b.add('timber', boxGeo(2.9, 0.07, 0.36), mM(0, 1.55, -0.42));
  b.add('timber', boxGeo(2.9, 0.07, 0.36), mM(0, 1.92, -0.42));
  const rng = mulberry32(0x5702e);
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < 8; i++) {
      const jx = -1.2 + i * 0.34 + (rng() - 0.5) * 0.06;
      const jh = 0.14 + rng() * 0.14;
      b.add(i % 3 === 0 ? 'ceramic' : i % 3 === 1 ? 'clothGreen' : 'clothPurple', cylGeo(0.05 + rng() * 0.025, 0.06 + rng() * 0.025, jh, 8), mM(jx, (s === 0 ? 1.585 : 1.955) + jh / 2, -0.42));
    }
  }
  // 카운터 위 물건 — 빵·치즈·항아리·포대
  b.add('bread', (() => { const g = new THREE.SphereGeometry(0.12, 8, 6); g.scale(1.5, 0.72, 0.85); return g; })(), mM(-0.95, 1.13, 0.38));
  b.add('bread', (() => { const g = new THREE.SphereGeometry(0.1, 8, 6); g.scale(1.5, 0.72, 0.85); return g; })(), mM(-0.72, 1.11, 0.3, 0, 0.4, 0));
  b.add('cheese', cylGeo(0.17, 0.17, 0.13, 12), mM(-0.15, 1.11, 0.4));
  b.add('cheese', cylGeo(0.13, 0.13, 0.1, 12), mM(0.16, 1.1, 0.3, 0, 0.5, 0));
  for (let i = 0; i < 3; i++) b.add(['ceramic', 'clothGreen', 'clothPurple'][i], cylGeo(0.075, 0.09, 0.2, 8), mM(0.6 + i * 0.22, 1.15, 0.42 + (i % 2) * 0.1));
  addSack(ctx, b, f0, 1.05, 0, 0.42, 0.72, 0.4);
  addSack(ctx, b, f0, -1.15, 0, 0.5, 0.8, -0.3);
  addCrate(ctx, b, f0, 1.95, 0, 0.85, 0.6, 0.55, 0.6, 0.2);
  addBarrel(ctx, b, f0, -1.95, 0.9, 0.6, 0.82);
  // 간판 판 + 글씨(브라우저 캔버스)
  b.add('timberDark', bevelBoxGeo(2.0, 0.56, 0.06, 0.02), mM(0, 2.98, 0.62));
  b.add('beam', bevelBoxGeo(0.09, 0.5, 0.09, 0.014), mM(-0.85, 2.66, 0.62));
  b.add('beam', bevelBoxGeo(0.09, 0.5, 0.09, 0.014), mM(0.85, 2.66, 0.62));

  b.flush(group, { name: 'stall' });

  // 스캘럽 처마 — 스캘럽 알파맵(별도 메시)
  const valTex = ctx.track(new THREE.MeshStandardMaterial({ map: T.awning.map, alphaMap: T.scallopAlpha, alphaTest: 0.45, transparent: true, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 }));
  valTex.userData.tile = 1;
  const valGeo = ctx.track(new THREE.PlaneGeometry(3.42, 0.44));
  scaleUV(valGeo, 2, 1);
  const valance = new THREE.Mesh(valGeo, valTex);
  valance.position.set(0, 2.16, 1.08); valance.rotation.x = 0.12;
  valance.castShadow = true;
  group.add(valance);

  // 간판 글씨
  const tex = makeSignTexture('만물상', { emblem: false, px: 96 });
  if (tex) {
    ctx.track(tex);
    const sm = ctx.track(new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.72, emissive: 0x2a1a08, emissiveIntensity: 0.5 }));
    sm.userData.tile = 1;
    const sgeo = ctx.track(new THREE.PlaneGeometry(1.92, 0.5));
    const sign = new THREE.Mesh(sgeo, sm);
    sign.position.set(0, 2.98, 0.655);
    group.add(sign);
  }

  group.position.set(def.x, getTerrainHeight(def.x, def.z) - 0.01, def.z);
  group.rotation.y = def.ry;
  ctx.scene.add(group);
  // 천막 아래 따뜻한 등롱 1개
  addFlameStacklessLight(ctx, group, 0, 2.35, 0.2, 0xffb45c, 7, 7.5);
  addGlowSpriteLocal(ctx, group, mM(0, 2.36, 0.2), 1.1, 0xffb45c, 0.4);
  ctx.buildings.push(group);
  return group;
}
function addFlameStacklessLight(ctx, parent, x, y, z, color, intensity, distance) {
  const pl = new THREE.PointLight(color, intensity, distance, 1.9);
  pl.position.set(x, y, z);
  parent.add(pl);
  ctx.lights.push({ light: pl, base: intensity, speed: 7.7, phase: x * 1.3 + z });
  return pl;
}

/* ── 강돌 우물(라테 우물통 + 윈치 + 물통 + 작은 박공지붕) ── */
function buildWell(ctx) {
  const W = LAYOUT.well;
  const M = ctx.M;
  const group = new THREE.Group();
  group.name = 'StoneWell';
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();
  const prof = [new THREE.Vector2(1.02, 0), new THREE.Vector2(0.96, 0.84), new THREE.Vector2(0.74, 0.84), new THREE.Vector2(0.72, 0.08)];
  const lathe = new THREE.LatheGeometry(prof, 20);
  scaleUV(lathe, 3.4, 0.95);
  b.add('stone', lathe, f0);
  b.add('water', new THREE.CircleGeometry(0.73, 20), mM(0, 0.42, 0, -Math.PI / 2, 0, 0));
  // 위 테두리 강돌 14개
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    b.add(i % 2 ? 'stoneLight' : 'stone', bevelBoxGeo(0.44, 0.15, 0.36, 0.045), mM(Math.cos(a) * 0.86, 0.88, Math.sin(a) * 0.86, 0, -a + Math.PI / 2, 0));
  }
  // 두 기둥 + 윈치 통나무 + 손잡이 + 사슬(밧줄) + 물통
  for (const sx of [-1, 1]) b.add('beam', bevelBoxGeo(0.15, 2.5, 0.15, 0.022), mM(sx * 1.0, 1.25, 0));
  b.add('log', cylGeo(0.075, 0.075, 2.35, 10), mM(0, 2.02, 0, 0, 0, Math.PI / 2));
  b.add('iron', boxGeo(0.05, 0.05, 0.34), mM(1.22, 2.02, 0, 0, 0, 0));
  b.add('iron', boxGeo(0.05, 0.26, 0.05), mM(1.36, 1.92, 0));
  b.add('rope', cylGeo(0.02, 0.02, 1.2, 6), mM(0, 1.36, 0));
  b.add('timber', cylGeo(0.17, 0.14, 0.26, 10), mM(0, 0.66, 0));
  b.add('iron', new THREE.TorusGeometry(0.168, 0.012, 4, 12), mM(0, 0.75, 0, Math.PI / 2, 0, 0));
  // 작은 박공지붕(널)
  buildGableRoof(ctx, b, f0, { len: 2.6, span: 1.9, wallTopY: 2.48, pitch: 0.56, ov: 0.24, strips: 3, thick: 0.08, matKey: 'shingle' });
  b.flush(group, { name: 'well' });
  group.position.set(W.x, 0.035, W.z);
  ctx.scene.add(group);
  ctx.well = group;
  return group;
}

/* ── 광장 모닥불 — 돌 테두리 · 숯 장작 · 3겹 GLSL 화염 · 불티 · 점광(깜빡임) + 가마솥 GLB ── */
function buildCampfire(ctx) {
  const CF = LAYOUT.campfire;
  const M = ctx.M;
  const group = new THREE.Group();
  group.name = 'Campfire';
  group.position.set(CF.x, 0.045, CF.z);
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();
  b.add('ash', new THREE.CircleGeometry(0.64, 22), mM(0, 0.012, 0, -Math.PI / 2, 0, 0));
  const rng = mulberry32(0xca3f);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + rng() * 0.18;
    const rr = 0.62 + rng() * 0.1;
    const sc = 0.15 + rng() * 0.07;
    b.add(i % 3 ? 'stone' : 'stoneLight', new THREE.DodecahedronGeometry(sc, 0), mM(Math.cos(a) * rr, sc * 0.55, Math.sin(a) * rr, rng() * 2, rng() * 6, rng() * 2));
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    b.add('dark', cylGeo(0.045, 0.055, 0.64, 7), mM(Math.cos(a) * 0.2, 0.19, Math.sin(a) * 0.2, 0, -a, 1.02));
  }
  // 불티가 흩날 바닥 숯
  for (let i = 0; i < 7; i++) {
    const a = rng() * TAU, rr = rng() * 0.34;
    b.add('emberCoals', new THREE.DodecahedronGeometry(0.07 + rng() * 0.05, 0), mM(Math.cos(a) * rr, 0.07, Math.sin(a) * rr, rng(), rng() * 6, rng()));
  }
  b.flush(group, { name: 'campfire' });
  ctx.scene.add(group);

  // 3겹 화염 + 불티 + 연기 + 점광
  addFlameStack(ctx, group, 0, 0.1, 0, 1.18, { intensity: 1.0 });
  addEmbers(ctx, group, 0, 0.2, 0, { count: 120, span: 2.3, seed: 1111 });
  addSmoke(ctx, group, 0, 1.15, 0, { count: 24, span: 4.2, seed: 2222, opacity: 0.14 });
  const light = new THREE.PointLight(0xff8a3c, 24, 15, 1.85);
  light.position.set(0, 0.9, 0);
  group.add(light);
  ctx.lights.push({ light, base: 24, speed: 9.3, phase: 0.7, flicker: 0.2 });
  // 바닥에 번지는 주황빛 풀
  const poolMat = ctx.track(new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: 0xff8a3a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const pool = new THREE.Mesh(ctx.track(new THREE.PlaneGeometry(4.4, 4.4)), poolMat);
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.03; pool.renderOrder = 0;
  group.add(pool);
  ctx.campfire = group;
  // 가마솥 GLB 슬롯 — 불 위에 얹힌다
  ctx.glbSlots.push({ key: 'campfirePot', parent: group, x: 0, y: 0.0, z: 0, ry: 0.25, targetHeight: 1.35, tint: 0.9, roughness: 0.75, metalness: 0.3 });
  return group;
}

/* ── 울타리(기둥+가로대 2줄, 지형 경사 추적) ── */
function addFenceRun(ctx, b, pts, opts = {}) {
  const step = opts.step || 1.65;
  const h = opts.h || 1.02;
  const posts = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / step));
    for (let k = (i === 0 ? 0 : 1); k <= n; k++) {
      const t = k / n;
      posts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  for (let i = 0; i < posts.length; i++) {
    const x = posts[i][0], z = posts[i][1];
    b.add('beam', bevelBoxGeo(0.14, h + 0.1, 0.14, 0.022), mM(x, getTerrainHeight(x, z) + h / 2 - 0.06, z, 0, (i % 3) * 0.06, 0));
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const ax = posts[i][0], az = posts[i][1], bx = posts[i + 1][0], bz = posts[i + 1][1];
    const ay = getTerrainHeight(ax, az), by = getTerrainHeight(bx, bz);
    const dx = bx - ax, dz = bz - az, dy = by - ay;
    const len = Math.hypot(dx, dz);
    const l3 = Math.hypot(dx, dy, dz) || 1;
    const ry = Math.atan2(dx, dz);
    const rx = -Math.asin(clamp(dy / l3, -1, 1));
    for (const hh of [0.42, 0.78]) {
      b.add('beam', bevelBoxGeo(0.075, 0.115, len + 0.18, 0.016), mM((ax + bx) / 2, (ay + by) / 2 + hh * h, (az + bz) / 2, rx, ry, 0));
    }
  }
  return posts;
}

/* ── 채마밭(흙 두둑 + 작물 줄) ── */
function addGardenPlot(ctx, b, cx, cz, w, d, ry) {
  const F = mM(cx, 0, cz, 0, ry, 0);
  b.add('soil', bevelBoxGeo(w, 0.12, d, 0.04), mMul(F, mM(0, 0.05, 0)));
  const rows = Math.max(2, Math.round(d / 0.5));
  for (let r = 0; r < rows; r++) {
    const zr = -d / 2 + (r + 0.5) * (d / rows);
    for (let i = 0; i < 5; i++) {
      const xr = -w / 2 + 0.3 + (i / 4) * (w - 0.6);
      const sc = 0.1 + ((i * 3 + r * 5) % 4) * 0.025;
      b.add('foliageDark', new THREE.SphereGeometry(sc, 6, 5), mMul(F, mM(xr, 0.12 + sc * 0.5, zr, 0, i, 0)));
      if ((i + r) % 3 === 0) b.add('foliage', new THREE.SphereGeometry(sc * 0.8, 6, 5), mMul(F, mM(xr + 0.08, 0.14 + sc * 0.6, zr + 0.04)));
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   숲 — archive/v93-legacy 아덴 키트(실사 참나무·소나무: 비대칭 분기 줄기 + 알파 잎 카드)
   · 지형 높이에 앉히기(줄기 정점 + 잎 인스턴스 py 보정) · 실패 시 절차 폴백 수관
   ═══════════════════════════════════════════════════════════════════════════ */
function seatTreeSetOnTerrain(set, defs, gy) {
  const trunk = set.group.getObjectByName('arden_treeTrunkMesh');
  if (trunk) {
    const pos = trunk.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let best = 0, bd = Infinity;
      for (let k = 0; k < defs.length; k++) {
        const d = (x - defs[k].x) * (x - defs[k].x) + (z - defs[k].z) * (z - defs[k].z);
        if (d < bd) { bd = d; best = k; }
      }
      if (gy[best]) pos.setY(i, pos.getY(i) + gy[best]);
    }
    pos.needsUpdate = true;
    trunk.geometry.computeBoundingSphere();
    trunk.geometry.computeBoundingBox();
  }
  set.group.traverse((o) => {
    if (o.isInstancedMesh && o.userData.ardenInstances) {
      const list = o.userData.ardenInstances;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        let best = 0, bd = Infinity;
        for (let k = 0; k < defs.length; k++) {
          const d = (it.px - defs[k].x) * (it.px - defs[k].x) + (it.pz - defs[k].z) * (it.pz - defs[k].z);
          if (d < bd) { bd = d; best = k; }
        }
        it.py += gy[best] || 0;
      }
    }
  });
  if (typeof set.update === 'function') set.update(0);
}

async function loadArdenTrees(ctx) {
  try {
    const kit = await import('../../archive/v93-legacy/src/dungeon/town_v48_arden_kit.js');
    const defs = LAYOUT.trees.map((t) => ({ x: t.x, z: t.z, species: t.species, scale: t.scale, seed: t.seed, rotY: (t.seed % 31) * 0.21 }));
    const pending = [];
    const set = kit.createArdenTrees(defs, pending);
    const gy = defs.map((d) => getTerrainHeight(d.x, d.z));
    seatTreeSetOnTerrain(set, defs, gy);
    set.group.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
    // 잎·줄기 밝기 보정 — 골든아워 태양 아래에서 수관이 새까맣게 떠 보이지 않게
    const _tc = new THREE.Color();
    set.group.traverse((o) => {
      if (o.isInstancedMesh && o.userData.ardenInstances) {
        const list = o.userData.ardenInstances;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          _tc.setRGB(Math.min(1.6, it.tr * 1.48), Math.min(1.55, it.tg * 1.44), Math.min(1.4, it.tb * 1.08));
          o.setColorAt(i, _tc);
        }
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
        if (o.material) o.material.color.setRGB(1.24, 1.2, 1.0);
      }
      if (o.isMesh && o.name === 'arden_treeTrunkMesh' && o.material) o.material.color.setRGB(1.05, 0.95, 0.82);
    });
    if (typeof set.update === 'function') set.update(0);
    set.group.name = 'ArdenTrees';
    ctx.scene.add(set.group);
    ctx.trees = set;
    ctx.treeStats = { trees: defs.length, ...(set.stats || {}) };
    ctx.treeSource = 'arden-kit';
    /* #46 — 아덴 참나무·소나무도 나무 1그루 단위로 시야 반투명 대상에 등록 */
    try { if (!ctx.treeOccluders) { ctx.treeOccluders = []; ctx.treeFadeMats = ctx.treeFadeMats || new Map(); } registerArdenTreeOccluders(ctx); } catch (e) { ctx.treeOccluderError = String((e && e.message) || e); }
    return set;
  } catch (e) {
    ctx.treeError = String((e && e.message) || e);
    return null;
  }
}

/** 폴백 수관 — 잎 카드 십자 평면 InstancedMesh(아덴 키트 로드 실패 시에만) */
function buildFallbackTrees(ctx) {
  if (ctx.trees) return;
  const rng = mulberry32(0x7ee5);
  const cardGeo = ctx.track((() => {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 3); const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
    return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]);
  })());
  const mats = { oak: ctx.M.leafClump, pine: ctx.track(ctx.M.leafClump.clone()) };
  mats.pine.color = new THREE.Color(0x7f9a86);
  const counts = { oak: 0, pine: 0 };
  const lists = { oak: [], pine: [] };
  for (const t of LAYOUT.trees) {
    const gy = getTerrainHeight(t.x, t.z);
    const sp = t.species === 'pine' ? 'pine' : 'oak';
    const H = (sp === 'pine' ? 8.5 : 6.4) * t.scale;
    const nCl = sp === 'pine' ? 9 : 8;
    for (let i = 0; i < nCl; i++) {
      const a = (i / nCl) * TAU + rng() * 0.6;
      const rr = (i === 0 ? 0 : 0.9 + rng() * 1.1) * t.scale;
      const y = gy + H * (sp === 'pine' ? 0.45 + (i / nCl) * 0.5 : 0.55 + rng() * 0.4);
      lists[sp].push({ x: t.x + Math.cos(a) * rr, y, z: t.z + Math.sin(a) * rr, s: (1.8 + rng() * 1.4) * t.scale, ry: rng() * TAU });
      counts[sp]++;
    }
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const grp = new THREE.Group(); grp.name = 'FallbackTrees';
  for (const sp of ['oak', 'pine']) {
    const list = lists[sp];
    if (!list.length) continue;
    const inst = new THREE.InstancedMesh(cardGeo, mats[sp], list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      _e.set(0, it.ry, 0); _q.setFromEuler(_e); _p.set(it.x, it.y, it.z); _s.set(it.s, it.s, it.s);
      _m.compose(_p, _q, _s); inst.setMatrixAt(i, _m);
    }
    inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false;
    inst.instanceMatrix.needsUpdate = true;
    grp.add(inst);
  }
  ctx.scene.add(grp);
  ctx.fallbackTrees = grp;
  ctx.treeSource = 'fallback';
}

/** 관목(잎 카드 십자) · 바위(다면체) — InstancedMesh 1드로우콜씩 */
function buildBushesAndRocks(ctx) {
  const rng = mulberry32(0xb05c);
  const P = LAYOUT.plaza, C = LAYOUT.cabin;
  const inPlaza = (x, z, pad) => ((x - P.x) / (P.rx + pad)) ** 2 + ((z - P.z) / (P.rz + pad)) ** 2 < 1;
  const cardGeo = ctx.track((() => {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.42, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 3);
    const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
    return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]);
  })());
  const bush = new THREE.InstancedMesh(cardGeo, ctx.M.leafClump, 46);
  bush.name = 'Bushes';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  let bi = 0, guard = 0;
  while (bi < 46 && guard++ < 900) {
    const ang = rng() * TAU, rad = 6.5 + rng() * 26;
    const x = P.x + Math.cos(ang) * rad, z = P.z + Math.sin(ang) * rad;
    if (inPlaza(x, z, 1.2)) continue;
    if (Math.hypot(x - C.x, z - C.z) < 6.2) continue;
    // 길 위 제외
    let onPath = false;
    for (const def of LAYOUT.paths) for (let i = 0; i < def.pts.length - 1; i++) {
      const ax = def.pts[i][0], az = def.pts[i][1], bx = def.pts[i + 1][0], bz = def.pts[i + 1][1];
      const vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      if (Math.hypot(x - (ax + vx * t), z - (az + vz * t)) < 1.5) { onPath = true; break; }
    }
    if (onPath) continue;
    let blocked = false;
    for (const key of ['tavern', 'blacksmith', 'store', 'cottageNorth', 'cottageSouth', 'storeStall']) {
      const B = LAYOUT[key];
      if (Math.hypot(x - B.x, z - B.z) < Math.max(B.w || 3, B.d || 3) * 0.8) { blocked = true; break; }
    }
    if (blocked) continue;
    if (inFarmOrBrook(x, z, 0.8)) continue;   // 2026-12-26 확장 구역(밀밭·시냇물·풍차·물레방아) 제외
    const sc = 0.9 + rng() * 0.9;
    _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
    _p.set(x, getTerrainHeight(x, z), z); _s.set(sc, sc * (0.8 + rng() * 0.3), sc);
    _m.compose(_p, _q, _s); bush.setMatrixAt(bi, _m);
    const tone = 0.75 + rng() * 0.4;
    _c.setRGB(tone, tone * (0.95 + rng() * 0.1), tone * 0.8);
    bush.setColorAt(bi, _c);
    bi++;
  }
  bush.count = bi; bush.castShadow = true; bush.receiveShadow = true; bush.frustumCulled = false;
  bush.instanceMatrix.needsUpdate = true; if (bush.instanceColor) bush.instanceColor.needsUpdate = true;
  ctx.scene.add(bush); ctx.bushes = bush;

  // 바위 — 2026-12-26 다크엔진 공식 각진 이끼 바위 20종 풀(PR #798)로 교체(감자 돌 폐기) · 들판·구릉·숲가장자리
  ensureNatureAssets(ctx);
  const rockPool = ctx.natureRockPool;
  const rngRock = mulberry32(0xb05c ^ 0x9e37);
  const rockGroup = new THREE.Group();
  rockGroup.name = 'Rocks';
  const rockLists = rockPool.geometries.map(() => []);
  const _rq = new THREE.Quaternion(), _re = new THREE.Euler(), _rp = new THREE.Vector3(), _rs = new THREE.Vector3(), _rm = new THREE.Matrix4();
  let ri = 0, rGuard = 0;
  while (ri < 26 && rGuard++ < 900) {
    const ang = rngRock() * TAU, rad = 9 + rngRock() * 28;
    const x = P.x + Math.cos(ang) * rad, z = P.z + Math.sin(ang) * rad;
    if (inPlaza(x, z, 0.8)) continue;
    if (Math.hypot(x - C.x, z - C.z) < 6.4) continue;
    if (inFarmOrBrook(x, z, 0.6)) continue;
    if (isBlocked(x, z, 0.55) !== null) continue;              // 건물·우물·모닥불·가로등·경계 밖
    if (distToPathEdge(x, z) < 0.8) continue;                  // 흙길 위 0
    let nearFoot = false;
    for (let b = 0; b < BUILDING_FOOTPRINTS.length; b++) {
      const f = BUILDING_FOOTPRINTS[b];
      if (Math.hypot(x - f.x, z - f.z) < f.r + 0.45) { nearFoot = true; break; }
    }
    if (nearFoot) continue;
    const gi = ri % rockPool.count;                            // 20종을 고르게 순환
    const sc = 0.42 + Math.pow(rngRock(), 1.35) * 0.85;
    _re.set((rngRock() - 0.5) * 0.16, rngRock() * TAU, (rngRock() - 0.5) * 0.16, 'YXZ'); _rq.setFromEuler(_re);
    _rp.set(x, getTerrainHeight(x, z) - sc * 0.05, z);
    _rs.set(sc, sc * (0.82 + rngRock() * 0.3), sc * (0.86 + rngRock() * 0.26));
    _rm.compose(_rp, _rq, _rs);
    rockLists[gi].push(_rm.clone());
    ri++;
  }
  let rockMeshes = 0;
  for (let gi = 0; gi < rockLists.length; gi++) {
    const list = rockLists[gi];
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(rockPool.geometries[gi], rockPool.material, list.length);
    im.name = 'Rocks:' + gi;
    for (let k = 0; k < list.length; k++) im.setMatrixAt(k, list[k]);
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    im.userData.natureKind = 'rock'; im.userData.geoIndex = gi;
    rockGroup.add(im); rockMeshes++;
  }
  ctx.scene.add(rockGroup);
  ctx.rocks = rockGroup;
  ctx.rockStats = { count: ri, poolSize: rockPool.count, geosUsed: rockLists.filter((l) => l.length > 0).length, meshes: rockMeshes };
}

/* ═══════════════════════════════════════════════════════════════════════════
   실존 GLB 소품 — 정규화(중앙정렬 XZ·바닥 접지·높이 스케일·틴트) · 실패 시 절차 폴백
   ═══════════════════════════════════════════════════════════════════════════ */
function normalizeGlbInstance(ctx, srcScene, slot) {
  const obj = srcScene.clone(true);
  obj.traverse((n) => {
    if (!n.isMesh) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      if (slot.tint != null && c.color) c.color.setScalar(slot.tint);
      if (slot.roughness != null && 'roughness' in c) c.roughness = slot.roughness;
      if (slot.metalness != null && 'metalness' in c) c.metalness = slot.metalness;
      c.needsUpdate = true;
      ctx.glbMats.add(c);
      return c;
    });
    n.material = Array.isArray(n.material) ? cloned : cloned[0];
    n.castShadow = true; n.receiveShadow = true;
    if (n.geometry) ctx.glbGeos.add(n.geometry);
  });
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3(); bb.getSize(size);
  const s = (slot.targetHeight && size.y > 1e-6) ? slot.targetHeight / size.y : 1;
  if (s !== 1) obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  bb.setFromObject(obj);
  const center = new THREE.Vector3(); bb.getCenter(center);
  obj.position.x -= center.x;
  obj.position.z -= center.z;
  obj.position.y -= bb.min.y;
  return obj;
}

/* ── 마을 NPC 3종 .glb 배치(2026-12-26 · PR #801 규약) ──
 *  · 높이 스케일 = height / bbox size.y (실측) · 발밑 원점 = bbox.min.y 스냅
 *  · pivot.rotation.y = def.yaw (facePlaza + π — -Z 정면 메쉬가 광장/플레이어를 바라본다)
 *  · body(Y 스케일 숨쉬기) → obj(발바닥 0) · 머리 위 이름 말풍선 스프라이트(근접 시 페이드인) */
function makeNpcLabelSprite(ctx, def) {
  if (typeof document === 'undefined') return null;
  try {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
    const g = cv.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, 512, 128);
    const r = 26, x0 = 8, y0 = 6, w = 496, h = 90;
    g.beginPath();
    g.moveTo(x0 + r, y0); g.lineTo(x0 + w - r, y0); g.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    g.lineTo(x0 + w, y0 + h - r); g.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    g.lineTo(256 + 16, y0 + h); g.lineTo(256, y0 + h + 26); g.lineTo(256 - 16, y0 + h);
    g.lineTo(x0 + r, y0 + h); g.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
    g.lineTo(x0, y0 + r); g.quadraticCurveTo(x0, y0, x0 + r, y0); g.closePath();
    g.fillStyle = 'rgba(12,9,7,0.90)'; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(201,164,76,0.95)'; g.stroke();
    g.font = '700 50px ' + NPC_LABEL_FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(def.name, 256, y0 + h / 2 + 2);
    g.fillStyle = '#ffe7ba'; g.fillText(def.name, 256, y0 + h / 2 + 2);
    const tex = ctx.track(new THREE.CanvasTexture(cv));
    tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    const mat = ctx.track(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    mat.name = 'npcLabel:' + def.id;
    const sp = new THREE.Sprite(mat);
    sp.name = 'NPCLabel:' + def.id;
    sp.scale.set(1.95, 0.4875, 1);
    sp.renderOrder = 8;
    sp.visible = false;
    return sp;
  } catch (e) { return null; }
}

function placeVillageNpcs(ctx, keys, results) {
  const got = {};
  keys.forEach((k, i) => { got[k] = results[i]; });
  for (const def of VILLAGE_NPCS) {
    const rec = {
      id: def.id, assetKey: def.assetKey, name: def.name, role: def.role, line: def.line,
      x: def.x, y: def.y, z: def.z, groundY: def.groundY, yaw: def.yaw, height: def.height, phase: def.phase,
      scale: 1, footOffset: 0, labelLift: def.labelLift != null ? def.labelLift : 0.34, status: 'missing', error: null, pivot: null, body: null, obj: null, label: null
    };
    const gltf = got[def.assetKey];
    if (gltf && gltf.scene) {
      try {
        const pivot = new THREE.Group(); pivot.name = 'NPC:' + def.id;
        const body = new THREE.Group(); body.name = 'NPCBody:' + def.id;
        const obj = gltf.scene.clone(true);
        obj.traverse((n) => {
          if (!n.isMesh) return;
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          const cloned = mats.map((m) => { const c = m.clone(); c.needsUpdate = true; ctx.glbMats.add(c); return c; });
          n.material = Array.isArray(n.material) ? cloned : cloned[0];
          n.castShadow = true; n.receiveShadow = true;
          if (n.geometry) ctx.glbGeos.add(n.geometry);
        });
        obj.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(obj);
        const size = new THREE.Vector3(); bb.getSize(size);
        const s = size.y > 1e-6 ? def.height / size.y : 1;
        obj.scale.multiplyScalar(s);
        obj.updateMatrixWorld(true);
        bb.setFromObject(obj);
        const center = new THREE.Vector3(); bb.getCenter(center);
        obj.position.x -= center.x; obj.position.z -= center.z;
        obj.position.y -= bb.min.y;                       // 발바닥 지면 스냅 — bbox 실측(≈ +0.5 × scale)
        rec.scale = +s.toFixed(4); rec.footOffset = +(-bb.min.y).toFixed(4);
        body.add(obj); pivot.add(body);
        pivot.position.set(def.x, def.y, def.z);
        pivot.rotation.y = def.yaw;                       // -Z 정면 메쉬 → +π = 광장/플레이어 방향
        pivot.userData.npcId = def.id;
        ctx.scene.add(pivot);
        const label = makeNpcLabelSprite(ctx, def);
        if (label) { label.position.y = def.height + (def.labelLift != null ? def.labelLift : 0.34); pivot.add(label); }
        rec.pivot = pivot; rec.body = body; rec.obj = obj; rec.label = label; rec.status = 'glb';
      } catch (e) { rec.status = 'error'; rec.error = String((e && e.message) || e); }
    }
    ctx.npcs.push(rec);
    ctx.npcStatus[def.assetKey] = rec.status;
  }
  ctx.npcDone = true;
}

/** NPC 숨쉬기 + 이름 말풍선 근접 페이드 — update(dt) 가 매 프레임 호출 (reducedMotion 이면 정지·표시만) */
function updateVillageNpcs(ctx, time) {
  const list = ctx.npcs;
  if (!list || !list.length) return;
  const px = ctx.npcProbe ? ctx.npcProbe.x : (ctx.playerPos ? ctx.playerPos.x : NaN);
  const pz = ctx.npcProbe ? ctx.npcProbe.z : (ctx.playerPos ? ctx.playerPos.z : NaN);
  const hasP = Number.isFinite(px) && Number.isFinite(pz);
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    const ph = Number.isFinite(n.phase) ? n.phase : 0;
    if (n.body) {
      n.body.scale.y = ctx.reducedMotion ? 1 : 1 + NPC_BREATH.amp * Math.sin(time * NPC_BREATH.speed + ph);
      n.body.rotation.z = ctx.reducedMotion ? 0 : 0.004 * Math.sin(time * NPC_BREATH.speed * 0.5 + ph * 1.7);
    }
    if (n.label) {
      const d = hasP ? Math.hypot(px - n.x, pz - n.z) : NaN;
      const a = Number.isFinite(d) ? 1 - smoothstep01((d - (NPC_LABEL_RADIUS - NPC_LABEL_FADE_MARGIN)) / NPC_LABEL_FADE_MARGIN) : 0;
      n.label.visible = a > 0.004;
      if (n.label.visible) {
        n.label.material.opacity = a;
        n.label.position.y = n.height + (n.labelLift != null ? n.labelLift : 0.34) + (ctx.reducedMotion ? 0 : 0.022 * Math.sin(time * 1.35 + ph));
      }
    }
  }
}

/* ── #66 일반 주민 5명 — 말풍선 캔버스 · 배치 · 로컬 순회·대사 업데이트 (2026-12-28) ── */
function wrapBubbleText(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return [text];
  const lines = []; let cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (g.measureText(cur + ch).width > maxW && cur.length > 1) {
      let cut = cur.length;
      const sp = cur.lastIndexOf(' ');
      if (sp >= Math.floor(cur.length * 0.55)) cut = sp;
      lines.push(cur.slice(0, cut).trim());
      cur = cur.slice(cut).trim() + (ch === ' ' ? '' : ch);
      if (lines.length >= 2) { cur = cur + text.slice(i + 1); break; }
    } else cur += ch;
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines.slice(0, 2);
}
function drawResidentBubble(rec, text) {
  if (!rec.bubbleCanvas) return;
  const cvs = rec.bubbleCanvas, g = cvs.getContext('2d');
  const W = cvs.width, H = cvs.height;
  g.clearRect(0, 0, W, H);
  const boxH = H - 44;
  /* 말풍선 꼬리 먼저 */
  g.beginPath(); g.moveTo(W / 2 - 24, boxH - 4); g.lineTo(W / 2, H - 8); g.lineTo(W / 2 + 24, boxH - 4); g.closePath();
  g.fillStyle = 'rgba(14,11,8,0.88)'; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(226,196,132,0.80)'; g.stroke();
  /* 둥근 본문 박스 */
  g.beginPath();
  if (g.roundRect) g.roundRect(6, 6, W - 12, boxH - 10, 26); else g.rect(6, 6, W - 12, boxH - 10);
  g.fillStyle = 'rgba(14,11,8,0.88)'; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(226,196,132,0.85)'; g.stroke();
  /* 이름 (앤틱 골드) — #88③ 2026-12-29 모바일 실기기에서 살짝 더 잘 읽히게 ~1.2× 확대 */
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 30px ' + NPC_LABEL_FONT; g.fillStyle = '#f2d79a';
  g.fillText(rec.name, W / 2, 46);
  /* 대사 (한두 줄 · 한글 세리프) — 31px → 38px(+22.6%) · 두 줄에 안 들어가면 최소 34px 까지만 자동 축소 */
  const maxW = W - 60;
  let fs = 38, lines = null;
  for (; fs >= 34; fs--) {
    g.font = '600 ' + fs + 'px ' + NPC_LABEL_FONT;
    lines = wrapBubbleText(g, text, maxW);
    if (lines.length < 2 || g.measureText(lines[1]).width <= maxW) break;
  }
  g.fillStyle = '#f7f1e4';
  const baseY = lines.length > 1 ? 96 : 124;
  for (let i = 0; i < lines.length; i++) {
    g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 6; g.strokeText(lines[i], W / 2, baseY + i * 46);
    g.fillText(lines[i], W / 2, baseY + i * 46);
  }
  if (rec.bubbleTex) rec.bubbleTex.needsUpdate = true;
}

function placeVillageResidents(ctx, keys, results) {
  const got = {};
  keys.forEach((k, i) => { got[k] = results[i]; });
  RESIDENTS.forEach((def, idx) => {
    const r0 = def.route[0];
    const rec = {
      id: def.id, assetKey: def.assetKey, name: def.name, role: def.role, height: def.height, phase: def.phase,
      route: def.route, lines: def.lines, speed: def.speed, waitMin: def.waitMin, waitMax: def.waitMax,
      wp: 0, x: r0[0], z: r0[1], yaw: 0, groundY: getTerrainHeight(r0[0], r0[1]), wait: 1.2 + idx * 0.9, moving: false, strideT: 0,
      bubbleT: 0, bubbleNext: 1.4 + idx * 0.75, bubbleCount: 0, bubbleText: '', lineIdx: idx % def.lines.length, near: false,
      status: 'missing', error: null, pivot: null, body: null, obj: null, bubble: null, bubbleCanvas: null, bubbleTex: null
    };
    const gltf = got[def.assetKey];
    if (gltf && gltf.scene) {
      try {
        const pivot = new THREE.Group(); pivot.name = 'Resident:' + def.id;
        const body = new THREE.Group(); body.name = 'ResidentBody:' + def.id;
        const obj = gltf.scene.clone(true);
        obj.traverse((n) => {
          if (!n.isMesh) return;
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          const cloned = mats.map((m) => { const c = m.clone(); c.needsUpdate = true; ctx.glbMats.add(c); return c; });
          n.material = Array.isArray(n.material) ? cloned : cloned[0];
          n.castShadow = true; n.receiveShadow = true;
          if (n.geometry) ctx.glbGeos.add(n.geometry);
        });
        obj.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(obj);
        const size = new THREE.Vector3(); bb.getSize(size);
        const s = size.y > 1e-6 ? def.height / size.y : 1;
        obj.scale.multiplyScalar(s);
        obj.updateMatrixWorld(true);
        bb.setFromObject(obj);
        const center = new THREE.Vector3(); bb.getCenter(center);
        obj.position.x -= center.x; obj.position.z -= center.z; obj.position.y -= bb.min.y;   // 발바닥 지면 스냅
        body.add(obj); pivot.add(body);
        pivot.position.set(rec.x, rec.groundY, rec.z);
        pivot.rotation.y = rec.yaw;
        pivot.userData.residentId = def.id;
        ctx.scene.add(pivot);
        /* 말풍선 스프라이트 — 720×224 캔버스(이름 + 한두 줄 대사 · #88③ 글자 +22% 확대에 맞춰 캔버스도 1.12×) · 평소 투명 비표시 */
        let cvs = null, tex = null, sp = null;
        if (typeof document !== 'undefined') {
          cvs = document.createElement('canvas'); cvs.width = 720; cvs.height = 224;
          tex = new THREE.CanvasTexture(cvs); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
          ctx.track(tex);
          const mat = ctx.track(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
          mat.name = 'residentBubble:' + def.id;
          sp = new THREE.Sprite(mat); sp.name = 'ResidentBubble:' + def.id;
          sp.scale.set(3.7125, 1.1536, 1); sp.renderOrder = 9; sp.visible = false;
          sp.position.y = def.height + 1.0;
          pivot.add(sp);
        }
        rec.pivot = pivot; rec.body = body; rec.obj = obj; rec.bubble = sp; rec.bubbleCanvas = cvs; rec.bubbleTex = tex; rec.status = 'glb';
      } catch (e) { rec.status = 'error'; rec.error = String((e && e.message) || e); }
    }
    ctx.residents.push(rec);
    ctx.residentStatus[def.assetKey] = rec.status;
  });
  ctx.residentDone = true;
}

/** 일반 주민 5명 — 로컬 순회(마을 길·광장 가장자리·우물 뒤편) + 말풍선 일상 대사 (매 프레임 · AI 0) */
function updateVillageResidents(ctx, dt, time) {
  const list = ctx.residents;
  if (!list || !list.length) return;
  const px = ctx.npcProbe ? ctx.npcProbe.x : (ctx.playerPos ? ctx.playerPos.x : NaN);
  const pz = ctx.npcProbe ? ctx.npcProbe.z : (ctx.playerPos ? ctx.playerPos.z : NaN);
  const hasP = Number.isFinite(px) && Number.isFinite(pz);
  const SP = RESIDENT_SPEECH;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.status !== 'glb' || !r.pivot) continue;
    const route = r.route, n = route.length;
    if (r.wait > 0) { r.wait -= dt; r.moving = false; }
    else {
      const tgt = route[(r.wp + 1) % n];
      const dx = tgt[0] - r.x, dz = tgt[1] - r.z, d = Math.hypot(dx, dz);
      if (d < 0.22) {
        r.wp = (r.wp + 1) % n;
        r.wait = r.waitMin + (((r.wp * 53 + i * 29) % 10) / 10) * (r.waitMax - r.waitMin);
        r.moving = false;
      } else {
        const step = Math.min(d, r.speed * dt);
        r.x += dx / d * step; r.z += dz / d * step;
        const want = Math.atan2(dx, dz) + Math.PI;   /* 메쉬 정면 = -Z (NPC 3종 규약) */
        let dy = want - r.yaw;
        while (dy > Math.PI) dy -= TAU;
        while (dy < -Math.PI) dy += TAU;
        r.yaw += dy * Math.min(1, dt * 5.5);
        r.moving = true;
      }
    }
    r.groundY = getTerrainHeight(r.x, r.z);
    r.pivot.position.set(r.x, r.groundY, r.z);
    r.pivot.rotation.y = r.yaw;
    if (r.body) {
      if (!ctx.reducedMotion && r.moving) {
        r.strideT += dt * 7.6;
        r.body.position.y = Math.abs(Math.sin(r.strideT)) * 0.032;
        r.body.rotation.z = Math.sin(r.strideT) * 0.032;
      } else { r.body.position.y = 0; r.body.rotation.z = 0; }
    }
    /* 말풍선 — 플레이어가 반경 안에 있을 때만, 일정 간격으로 한 줄씩 (AI 0 · 로컬 대사 목록 순환) */
    const distP = hasP ? Math.hypot(px - r.x, pz - r.z) : 0;
    const inRange = hasP && distP <= SP.radius;
    if (r.bubbleT > 0) {
      r.bubbleT -= dt;
      const fadeIn = Math.min(1, (SP.bubbleHold - r.bubbleT) / 0.22);
      const fadeOut = Math.min(1, r.bubbleT / 0.45);
      const op = Math.max(0, Math.min(fadeIn, fadeOut));
      if (r.bubble) { r.bubble.visible = inRange; r.bubble.material.opacity = op; }
      if (r.bubbleT <= 0) { r.bubbleT = 0; if (r.bubble) r.bubble.visible = false; }
    } else if (inRange) {
      r.bubbleNext -= dt;
      if (r.bubbleNext <= 0) {
        const line = r.lines[r.lineIdx % r.lines.length]; r.lineIdx++;
        drawResidentBubble(r, line);
        r.bubbleText = line; r.bubbleT = SP.bubbleHold; r.bubbleCount++;
        r.bubbleNext = SP.bubbleHold + SP.bubbleGapMin + (((i * 37 + r.lineIdx * 13) % 10) / 10) * (SP.bubbleGapMax - SP.bubbleGapMin);
        if (r.bubble) { r.bubble.visible = true; r.bubble.material.opacity = 0; }
      }
    }
    /* 가까이 다가오면 한 번은 바로 말풍선을 띄운다 */
    const nearNow = hasP && distP <= SP.nearRadius;
    if (nearNow && !r.near && r.bubbleT <= 0) r.bubbleNext = Math.min(r.bubbleNext, 0.3);
    r.near = nearNow;
  }
}

function buildGlbFallback(ctx, slot) {
  const M = ctx.M;
  const g = new THREE.Group();
  g.name = 'fallback:' + slot.key;
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { ctx.track(geo); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  if (slot.key === 'anvil') {
    add(boxGeo(0.34, 0.5, 0.3), M.beam, 0, 0.25, 0);
    add(boxGeo(0.72, 0.2, 0.3), M.iron, 0, 0.6, 0);
    add(cylGeo(0.02, 0.1, 0.3, 8), M.iron, 0.44, 0.62, 0, 0, 0, -Math.PI / 2);
  } else if (slot.key === 'weaponRack') {
    for (const sx of [-0.8, 0.8]) add(boxGeo(0.1, 1.5, 0.1), M.beam, sx, 0.75, 0);
    for (const sy of [0.55, 1.25]) add(boxGeo(1.75, 0.09, 0.1), M.beam, 0, sy, 0);
    for (let i = 0; i < 4; i++) add(boxGeo(0.055, 1.0, 0.025), M.iron, -0.55 + i * 0.36, 0.86, 0.06, 0, 0, (i % 2 ? 0.06 : -0.06));
  } else if (slot.key === 'woodenCart') {
    add(boxGeo(1.5, 0.16, 0.9), M.timber, 0, 0.72, 0);
    for (const sz of [-0.44, 0.44]) add(boxGeo(1.5, 0.34, 0.07), M.timber, 0, 0.94, sz);
    for (const sx of [-0.5, 0.5]) add(cylGeo(0.38, 0.38, 0.09, 12), M.timberDark, sx, 0.38, 0.5, Math.PI / 2, 0, 0);
    add(boxGeo(1.1, 0.07, 0.07), M.beam, -1.1, 0.78, 0.3, 0, 0.4, 0);
  } else if (slot.key === 'campfirePot') {
    const pot = new THREE.SphereGeometry(0.34, 12, 8); pot.scale(1, 0.8, 1);
    add(pot, M.ironDark, 0, 0.62, 0);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; add(cylGeo(0.025, 0.025, 0.75, 6), M.iron, Math.cos(a) * 0.34, 0.36, Math.sin(a) * 0.34); }
    add(new THREE.TorusGeometry(0.2, 0.02, 5, 12, Math.PI), M.iron, 0, 0.86, 0);
  } else if (slot.key === 'lampPost') {
    add(cylGeo(0.07, 0.11, 2.75, 8), M.ironDark, 0, 1.38, 0);
    add(boxGeo(0.3, 0.05, 0.3), M.ironDark, 0, 2.8, 0);
    add(boxGeo(0.18, 0.24, 0.18), M.lanternGlass, 0, 2.92, 0);
    add(cylGeo(0.06, 0.2, 0.16, 6), M.ironDark, 0, 3.08, 0);
  } else if (slot.key === 'signpost') {
    add(boxGeo(0.13, 2.1, 0.13), M.beam, 0, 1.05, 0);
    add(boxGeo(0.9, 0.22, 0.05), M.timber, 0.35, 1.75, 0.06, 0, 0.15, 0);
    add(boxGeo(0.8, 0.22, 0.05), M.timber, -0.3, 1.45, -0.06, 0, -0.35, 0);
  }
  return g;
}

async function loadGlbProps(ctx) {
  if (!ctx.loadGLB) return;
  try {
    const mod = await import('../../vendor/three/addons/loaders/GLTFLoader.js');
    const loader = new mod.GLTFLoader();
    const base = ctx.assetBase;
    const keys = Object.keys(ASSET_PATHS);
    const results = await Promise.all(keys.map((k) => new Promise((resolve) => {
      try {
        loader.load(base + ASSET_PATHS[k], (g) => resolve(g), undefined, () => resolve(null));
      } catch (e) { resolve(null); }
    })));
    const got = {};
    keys.forEach((k, i) => { got[k] = results[i]; ctx.glbStatus[k] = results[i] ? 'glb' : 'fallback'; });
    for (const slot of ctx.glbSlots) {
      const src = got[slot.key];
      let placed;
      if (src && src.scene) placed = normalizeGlbInstance(ctx, src.scene, slot);
      else placed = buildGlbFallback(ctx, slot);
      if (!placed) continue;
      placed.position.set(slot.x, slot.y || 0, slot.z);
      placed.rotation.y = slot.ry || 0;
      placed.name = 'prop:' + slot.key;
      slot.parent.add(placed);
      slot.placed = placed;
    }
    /* 2026-12-26 — 마을 NPC 3종 .glb (PR #801) — 실패해도 소품 슬롯과 무관하게 상태만 남긴다 */
    try {
      const npcKeys = Object.keys(NPC_ASSETS);
      const npcResults = await Promise.all(npcKeys.map((k) => new Promise((resolve) => {
        try { loader.load(base + NPC_ASSETS[k], (g) => resolve(g), undefined, () => resolve(null)); } catch (e) { resolve(null); }
      })));
      placeVillageNpcs(ctx, npcKeys, npcResults);
    } catch (e) { ctx.npcError = String((e && e.message) || e); }
    /* 2026-12-28 #66 — 일반 주민 5명 .glb (Batch 16·24 재사용) — 실패해도 나머지 마을은 그대로 */
    try {
      const resKeys = Object.keys(RESIDENT_ASSETS);
      const resResults = await Promise.all(resKeys.map((k) => new Promise((resolve) => {
        try { loader.load(base + RESIDENT_ASSETS[k], (g) => resolve(g), undefined, () => resolve(null)); } catch (e) { resolve(null); }
      })));
      placeVillageResidents(ctx, resKeys, resResults);
    } catch (e) { ctx.residentError = String((e && e.message) || e); }
    ctx.glbDone = true;
  } catch (e) {
    ctx.glbError = String((e && e.message) || e);
    for (const slot of ctx.glbSlots) {
      if (slot.placed) continue;
      const placed = buildGlbFallback(ctx, slot);
      placed.position.set(slot.x, slot.y || 0, slot.z);
      placed.rotation.y = slot.ry || 0;
      slot.parent.add(placed);
      slot.placed = placed;
    }
  }
}

/* ═════════════════════════════════════════════════════════════════════════════
   마을 외곽 통나무 목책(palisade) — 2026-12-25 박지훈 님 "우리도 마을주변 나무 울타리좀 치자"(IMG_3617)
   · 마을을 감싸는 타원 목책(남동 잡화점 채마밭은 바깥 굽이로 감싼다) — 통나무 말뚝 + 가로대 2줄 InstancedMesh.
   · 길이 목책과 만나는 4곳에 열린 나무 문: 동쪽 초보 사냥터 길(+X) = 주 문(아치 들보·현수 깃발·등롱·현판),
     남서 오두막 길(-X/-Z) = 나무 문, 북쪽 숲길 · 남쪽 들길도 작은 문으로 열어 동선을 절대 막지 않는다.
   · 동쪽 주 문 양옆에 소형 목재 망루 2기 — 향후 남작→백작 성채 성장의 출발점 실루엣.
   · 플레이어 통행은 막지 않는다(COLLISION 원형 충돌체와 별개) — 목책 타원은 VILLAGE_SAFE_ZONE 안전지대로
     몬스터 스폰·추격만 막는다.
   ═════════════════════════════════════════════════════════════════════════════ */
/* PALISADE · palisadeRadius · palisadePoint · findPalisadeGate 는 상단 확장 기준표(VILLAGE_SAFE_ZONE)에 있다 */

/** 문 기둥·아치 들보·현수 깃발·등롱·열린 문짝 (로컬 프레임: X = 목책 접선, Z = 반경 방향) */
function addPalisadeGate(ctx, b, grp, g, F) {
  const hw = g.halfW;
  const out = (g.tx * Math.cos(g.phi) + g.tz * Math.sin(g.phi)) > 0 ? -1 : 1;   // 바깥 쪽 로컬 Z 부호
  const main = g.style === 'main', cabin = g.style === 'cabin';
  const postH = main ? 4.7 : cabin ? 4.15 : 3.55;
  const postW = main ? 0.36 : cabin ? 0.30 : 0.25;
  const topY = postH - 0.4;                       // 기둥 꼭대기(지면 아래 0.4m 박힘)
  const lintelY = main ? 3.82 : cabin ? 3.42 : 2.95;
  // 주 기둥 + 굽 돌 + 철띠
  for (const sx of [-1, 1]) {
    b.add('timberDark', bevelBoxGeo(postW, postH, postW + 0.02, 0.04), mMul(F, mM(sx * hw, postH / 2 - 0.4, 0)));
    b.add('stoneDark', bevelBoxGeo(postW + 0.22, 0.22, postW + 0.24, 0.04), mMul(F, mM(sx * hw, 0.08, 0)));
    if (main || cabin) b.add('ironDark', bevelBoxGeo(postW + 0.05, 0.10, postW + 0.07, 0.02), mMul(F, mM(sx * hw, lintelY + 0.42, 0)));
    if (!main && !cabin) b.add('shingleDark', (() => { const cg = new THREE.ConeGeometry(0.26, 0.34, 4, 1); cg.rotateY(Math.PI / 4); return cg; })(), mMul(F, mM(sx * hw, topY + 0.14, 0)));
  }
  // 아치 들보 2겹 + 무릎 버팀대
  b.add('beam', bevelBoxGeo(2 * hw + 1.25, main ? 0.34 : cabin ? 0.28 : 0.24, main ? 0.42 : 0.32, 0.04), mMul(F, mM(0, lintelY, 0)));
  b.add('beam', bevelBoxGeo(2 * hw + (main ? 0.7 : 0.5), 0.18, 0.24, 0.03), mMul(F, mM(0, lintelY - 0.50, 0)));
  for (const sx of [-1, 1]) {
    b.add('beam', bevelBoxGeo(0.90, 0.15, 0.17, 0.025), mMul(F, mM(sx * (hw - 0.48), lintelY - 0.30, 0, 0, 0, sx * 0.78)));
  }
  // 목조 지붕 캡(맞배 — 처마가 깊게 덮는 맞배지붕)
  const slabLen = 2 * hw + (main ? 1.75 : 1.35);
  const ridgeY = lintelY + 0.62;
  const slabD = main ? 1.02 : 0.86, pitch = 0.68;
  for (const s of [-1, 1]) b.add(main ? 'shingle' : 'shingleDark', bevelBoxGeo(slabLen, 0.085, slabD, 0.02), mMul(F, mM(0, ridgeY - Math.sin(pitch) * slabD * 0.5, s * Math.cos(pitch) * slabD * 0.5, s * pitch, 0, 0)));
  b.add('timberDark', bevelBoxGeo(slabLen + 0.1, 0.15, 0.15, 0.025), mMul(F, mM(0, ridgeY + 0.03, 0)));
  // 열린 나무 문짝(동쪽 주 문·오두막 문) — 경첩 기둥에 붙어 바깥으로 활짝
  if (main || cabin) {
    const leafW = main ? 1.02 : 0.72;
    for (const sx of [-1, 1]) {
      const hingeX = sx * (hw - postW * 0.55);
      const swing = main ? 1.98 : 1.78;
      const L = mMul(F, mM(hingeX, 0.10, out * 0.16, 0, sx < 0 ? swing : Math.PI - swing, 0));
      const nP = 3;
      for (let i = 0; i < nP; i++) {
        const px = 0.08 + (i + 0.5) * ((leafW - 0.08) / nP);
        b.add(i % 2 ? 'timber' : 'timberDark', bevelBoxGeo((leafW - 0.1) / nP - 0.02, 2.02, 0.065, 0.018), mMul(L, mM(px, 1.01, 0)));
      }
      for (const by of [0.42, 1.62]) {
        b.add('beam', bevelBoxGeo(leafW - 0.06, 0.12, 0.055, 0.015), mMul(L, mM(leafW / 2 + 0.01, by, 0.045)));
        b.add('ironDark', bevelBoxGeo(0.16, 0.08, 0.075, 0.012), mMul(L, mM(0.08, by, 0.05)));
      }
      b.add('iron', (() => { const sg = new THREE.SphereGeometry(0.05, 7, 5); return sg; })(), mMul(L, mM(leafW - 0.1, 1.68, 0.07)));
    }
  }
  // 현수 깃발(들보 아래) + 꼭대기 깃대
  if (main || cabin) {
    for (const sx of (main ? [-1, 1] : [-1])) {
      const bx = sx * (hw - 0.66);
      b.add('brass', cylGeo(0.022, 0.022, 0.66, 8), mMul(F, mM(bx, lintelY - 0.62, out * 0.16, 0, 0, Math.PI / 2)));
      b.add('clothRed', bevelBoxGeo(0.48, 1.30, 0.035, 0.012), mMul(F, mM(bx, lintelY - 1.26, out * 0.16, 0.04, 0, sx * 0.015)));
      b.add('brass', cylGeo(0.115, 0.115, 0.022, 14), mMul(F, mM(bx, lintelY - 1.10, out * 0.17, Math.PI / 2, 0, 0)));
    }
  }
  if (main) {
    // 꼭대기 깃대 2기(붉은 기) + 청동 구슬
    for (const sx of [-1, 1]) {
      const px = sx * (hw + 0.35);
      b.add('timberDark', cylGeo(0.028, 0.038, 1.5, 6), mMul(F, mM(px, ridgeY + 0.55, 0)));
      b.add('brass', (() => { const sg = new THREE.SphereGeometry(0.055, 8, 6); return sg; })(), mMul(F, mM(px, ridgeY + 1.32, 0)));
      b.add('clothRed', bevelBoxGeo(0.04, 0.34, 0.74, 0.012), mMul(F, mM(px, ridgeY + 1.04, sx * 0.40, 0.10, 0, 0)));
    }
  } else if (cabin) {
    // 오두막 문 — 성벽 표식 깃대 1기
    b.add('timberDark', cylGeo(0.026, 0.036, 1.4, 6), mMul(F, mM(hw + 0.32, ridgeY + 0.48, 0)));
    b.add('clothCream', bevelBoxGeo(0.04, 0.32, 0.66, 0.012), mMul(F, mM(hw + 0.32, ridgeY + 0.94, 0.33, 0.10, 0, 0)));
  }
  // 문 기둥 등롱(동쪽 주 문·오두막 문) — 유리 등롱 + 따뜻한 글로우 스프라이트
  if (main || cabin) {
    for (const sx of [-1, 1]) {
      const lx = sx * hw, ly = lintelY - 0.86, lz = out * 0.44;
      b.add('ironDark', bevelBoxGeo(0.06, 0.06, 0.55, 0.012), mMul(F, mM(lx, ly + 0.37, lz * 0.55)));
      b.add('lanternGlass', bevelBoxGeo(0.17, 0.26, 0.17, 0.02), mMul(F, mM(lx, ly + 0.04, lz)));
      b.add('ironDark', (() => { const cg = new THREE.ConeGeometry(0.17, 0.15, 4, 1); cg.rotateY(Math.PI / 4); return cg; })(), mMul(F, mM(lx, ly + 0.24, lz)));
      b.add('ironDark', bevelBoxGeo(0.20, 0.035, 0.20, 0.01), mMul(F, mM(lx, ly - 0.10, lz)));
      const wp = new THREE.Vector3(lx, ly + 0.04, lz).applyMatrix4(F);
      addGlowSpritePatch(ctx, grp, wp.x, wp.y, wp.z, 1.5, 0xffb050, 0.42);
    }
  }
  // 주 문 현판 — 「고향 마을」(브라우저에서만 글씨 캔버스, 헤드리스는 나무 들보만)
  if (main) {
    const tex = makeSignTexture('고향 마을', { w: 512, h: 168, px: 84 });
    if (tex) {
      ctx.track(tex);
      const sm = ctx.track(new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.72, metalness: 0.05, emissive: 0x2a1a08, emissiveIntensity: 0.5 }));
      sm.userData.tile = 1;
      const pgeo = ctx.track(new THREE.PlaneGeometry(1.72, 0.56));
      const plaque = new THREE.Mesh(pgeo, sm);
      const pw = new THREE.Vector3(0, lintelY + 0.02, out * 0.24).applyMatrix4(F);
      plaque.position.copy(pw);
      plaque.rotation.y = Math.atan2(Math.cos(g.phi), Math.sin(g.phi));   // +Z 법선이 바깥 반경 방향
      plaque.name = 'PalisadeGatePlaque';
      grp.add(plaque);
    }
  }
}

/** 소형 목재 망루 — 다리 4 · 대각 버팀 · 계단 마루 · 난간 · 피라미드 지붕 · 사다리 · 깃발 */
function addWatchtower(ctx, b, grp, x, z, ry) {
  const F = mFrame(x, getTerrainHeight(x, z) - 0.15, z, ry);
  // 기단 돌 + 다리 4(아래 0.95 → 위 0.72 로 살짝 모아 세운다)
  b.add('stoneDark', bevelBoxGeo(2.9, 0.34, 2.9, 0.05), mMul(F, mM(0, 0.12, 0)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add('beam', bevelBoxGeo(0.20, 4.55, 0.20, 0.03), mMul(F, mM(sx * 0.88, 2.22, sz * 0.88, 0, 0, -sx * 0.045)));
    b.add('timberDark', bevelBoxGeo(0.16, 1.9, 0.16, 0.025), mMul(F, mM(sx * 0.70, 5.35, sz * 0.70)));
  }
  // 가로대 3단
  for (const ty of [1.45, 2.85, 4.2]) for (const s of [-1, 1]) {
    b.add('timberDark', bevelBoxGeo(1.95 - (ty > 2 ? 0.12 : 0), 0.14, 0.14, 0.022), mMul(F, mM(0, ty, s * 0.90)));
    b.add('timberDark', bevelBoxGeo(0.14, 0.14, 1.95 - (ty > 2 ? 0.12 : 0), 0.022), mMul(F, mM(s * 0.90, ty, 0)));
  }
  // 대각 버팀대
  for (const s of [-1, 1]) {
    b.add('beam', bevelBoxGeo(0.11, 2.5, 0.11, 0.02), mMul(F, mM(0, 2.1, s * 0.86, 0, 0, s * 0.82)));
    b.add('beam', bevelBoxGeo(0.11, 0.11, 2.5, 0.02), mMul(F, mM(s * 0.86, 2.1, 0, s * 0.82, 0, 0)));
  }
  // 마루 + 난간
  b.add('timber', bevelBoxGeo(2.75, 0.15, 2.75, 0.03), mMul(F, mM(0, 4.55, 0)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('timberDark', bevelBoxGeo(0.12, 1.08, 0.12, 0.02), mMul(F, mM(sx * 1.22, 5.16, sz * 1.22)));
  for (const s of [-1, 1]) {
    b.add('timber', bevelBoxGeo(2.52, 0.09, 0.09, 0.02), mMul(F, mM(0, 5.68, s * 1.22)));
    b.add('timber', bevelBoxGeo(0.09, 0.09, 2.52, 0.02), mMul(F, mM(s * 1.22, 5.68, 0)));
    b.add('timberDark', bevelBoxGeo(2.52, 0.08, 0.08, 0.02), mMul(F, mM(0, 5.22, s * 1.22)));
    b.add('timberDark', bevelBoxGeo(0.08, 0.08, 2.52, 0.02), mMul(F, mM(s * 1.22, 5.22, 0)));
  }
  // 지붕(피라미드) + 꼭대기 고리
  b.add('beam', bevelBoxGeo(2.1, 0.13, 2.1, 0.03), mMul(F, mM(0, 6.28, 0)));
  b.add('shingleDark', (() => { const cg = new THREE.ConeGeometry(1.82, 1.30, 4, 1); cg.rotateY(Math.PI / 4); return cg; })(), mMul(F, mM(0, 7.0, 0)));
  b.add('ironDark', cylGeo(0.03, 0.03, 0.55, 6), mMul(F, mM(0, 7.85, 0)));
  // 사다리(로컬 +Z 쪽 — 마을 안쪽을 향함)
  const LAD = mMul(F, mM(0, 0.15, 1.52, -0.27, 0, 0));
  for (const sx of [-1, 1]) b.add('timber', bevelBoxGeo(0.085, 5.0, 0.085, 0.02), mMul(LAD, mM(sx * 0.29, 2.5, 0)));
  for (let i = 0; i < 11; i++) b.add('timberDark', bevelBoxGeo(0.60, 0.055, 0.07, 0.014), mMul(LAD, mM(0, 0.42 + i * 0.42, 0)));
  // 꼭대기 깃발(붉은 기) + 마루 등롱 글로우
  b.add('timberDark', cylGeo(0.026, 0.034, 1.05, 6), mMul(F, mM(0, 8.32, 0)));
  b.add('clothRed', bevelBoxGeo(0.04, 0.30, 0.62, 0.012), mMul(F, mM(0, 8.56, 0.34, 0.10, 0, 0)));
  const wp = new THREE.Vector3(0, 5.52, 0).applyMatrix4(F);
  addGlowSpritePatch(ctx, grp, wp.x, wp.y, wp.z, 1.7, 0xffb050, 0.36);
}

function buildPalisade(ctx) {
  const M = ctx.M;
  const rng = mulberry32(0x9a17);
  const grp = new THREE.Group();
  grp.name = 'Palisade';
  ctx.scene.add(grp);
  // 1) 문 4곳 — 길이 목책과 만나는 점
  const gates = [];
  for (const g of PALISADE.gates) {
    const hit = findPalisadeGate(LAYOUT.paths.find((p) => p.id === g.path));
    if (!hit) continue;
    const R = palisadeRadius(hit.phi);
    gates.push(Object.assign({}, g, hit, { R, dPhi: g.halfW / R }));
  }
  const inGate = (phi, padRad) => {
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      let d = phi - g.phi;
      while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
      if (Math.abs(d) < g.dPhi + padRad / g.R) return g;
    }
    return null;
  };
  // 2) 통나무 말뚝 — InstancedMesh 1콜(높낮이·굵기·기울기·색을 조금씩 불규칙하게)
  const stakeGeo = ctx.track((() => {
    const shaft = new THREE.CylinderGeometry(0.086, 0.118, 1.9, 6, 1);
    shaft.translate(0, 0.95, 0);
    const tip = new THREE.ConeGeometry(0.102, 0.34, 6, 1);
    tip.translate(0, 1.9 + 0.17, 0);
    const parts = [shaft.toNonIndexed(), tip.toNonIndexed()];
    const g = mergeGeos(parts);
    shaft.dispose(); tip.dispose(); parts[0].dispose(); parts[1].dispose();
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.0, uv.getY(i) / 2.0);   // M.log tile 2.0m
    g.computeBoundingSphere();
    return g;
  })());
  const MAX_LOGS = 420;
  const logs = new THREE.InstancedMesh(stakeGeo, M.log, MAX_LOGS);
  logs.name = 'PalisadeLogs';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  let nLogs = 0;
  for (let phi = -Math.PI; phi < Math.PI && nLogs < MAX_LOGS;) {
    const R = palisadeRadius(phi);
    const step = 0.335 / R;
    const p = phi + (rng() - 0.5) * step * 0.25;
    if (!inGate(p, 0.16)) {
      const rr = palisadeRadius(p) + (rng() - 0.5) * 0.08;
      const x = Math.cos(p) * rr, z = PALISADE.cz + Math.sin(p) * rr;
      const sy = (1.96 + rng() * 0.54) / 2.24;              // 말뚝 높이 1.96~2.50m
      const sxz = 0.84 + rng() * 0.38;                       // 굵기 변주
      _e.set((rng() - 0.5) * 0.06, -p + (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.06);
      _q.setFromEuler(_e);
      _p.set(x, getTerrainHeight(x, z) - 0.30, z);
      _s.set(sxz, sy, sxz);
      _m.compose(_p, _q, _s);
      logs.setMatrixAt(nLogs, _m);
      const tone = 0.80 + rng() * 0.34;
      if (rng() < 0.22) _c.setRGB(tone * 0.86, tone * 0.93, tone * 0.82);   // 햇볕에 바랜 회갈색
      else _c.setRGB(tone, tone * 0.95, tone * 0.86);
      logs.setColorAt(nLogs, _c);
      nLogs++;
    }
    phi += step;
  }
  logs.count = nLogs;
  logs.castShadow = true; logs.receiveShadow = true; logs.frustumCulled = false;
  logs.instanceMatrix.needsUpdate = true;
  if (logs.instanceColor) logs.instanceColor.needsUpdate = true;
  grp.add(logs);
  ctx.palisadeLogs = logs;

  // 3) 가로대 2줄 × 안/밖 — InstancedMesh 1콜
  const railGeo = ctx.track(bevelBoxGeo(0.075, 0.12, 2.4, 0.016));
  { const uv = railGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.35, uv.getY(i) / 1.35); }  // M.beam tile 1.35m
  const MAX_RAILS = 320;
  const rails = new THREE.InstancedMesh(railGeo, M.beam, MAX_RAILS);
  rails.name = 'PalisadeRails';
  const nodes = [];
  {
    let phi = -Math.PI;
    while (phi < Math.PI) {
      nodes.push(phi);
      phi += 2.35 / palisadeRadius(phi);
    }
    nodes.push(nodes[0] + TAU);     // 닫힘 구간
  }
  let nRails = 0;
  for (let i = 0; i < nodes.length - 1 && nRails < MAX_RAILS - 4; i++) {
    const pa = nodes[i], pb = nodes[i + 1];
    const mid = (pa + pb) / 2;
    if (inGate(mid > Math.PI ? mid - TAU : mid, 0.30)) continue;
    const ra = palisadeRadius(pa), rb = palisadeRadius(pb);
    for (const off of [-0.105, 0.105]) {
      for (const hh of [0.58, 1.30]) {
        const ax = Math.cos(pa) * (ra + off), az = PALISADE.cz + Math.sin(pa) * (ra + off);
        const bx = Math.cos(pb) * (rb + off), bz = PALISADE.cz + Math.sin(pb) * (rb + off);
        const ay = getTerrainHeight(ax, az) + hh, by = getTerrainHeight(bx, bz) + hh;
        const dx = bx - ax, dy = by - ay, dz = bz - az;
        const len = Math.hypot(dx, dz), l3 = Math.hypot(dx, dy, dz) || 1;
        _e.set(-Math.asin(clamp(dy / l3, -1, 1)), Math.atan2(dx, dz), 0);
        _q.setFromEuler(_e);
        _p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
        _s.set(1, 1, (len + 0.16) / 2.4);
        _m.compose(_p, _q, _s);
        rails.setMatrixAt(nRails++, _m);
      }
    }
  }
  rails.count = nRails;
  rails.castShadow = true; rails.receiveShadow = true; rails.frustumCulled = false;
  rails.instanceMatrix.needsUpdate = true;
  grp.add(rails);
  ctx.palisadeRails = rails;

  // 4) 문 구조물 + 동쪽 입구 양옆 소형 망루 2기(배치 병합 — 재질별 1메시)
  const b = createBatch(M);
  for (const g of gates) {
    const txT = -g.tz, tzT = g.tx;                    // 목책 접선
    const F = mFrame(g.x, getTerrainHeight(g.x, g.z), g.z, Math.atan2(-tzT, txT));
    addPalisadeGate(ctx, b, grp, g, F);
  }
  const east = gates.find((g) => g.id === 'east');
  if (east) {
    // 주 문 남북 양옆 + 반경 바깥 1.75m — 향후 성채 성장의 출발점
    for (const sgn of [-1, 1]) {
      const tp = east.phi + sgn * (east.halfW + 1.9) / east.R;
      const rr = palisadeRadius(tp) + 1.75;
      const tx = Math.cos(tp) * rr, tz = PALISADE.cz + Math.sin(tp) * rr;
      const ryT = Math.atan2(-tx, -tz);                // 사다리(+Z)가 마을 안쪽을 향하게
      addWatchtower(ctx, b, grp, tx, tz, ryT);
    }
  }
  b.flush(grp, { name: 'palisade' });
  ctx.palisade = grp;
  ctx.palisadeGates = gates.map((g) => ({ id: g.id, style: g.style, x: g.x, z: g.z, phi: g.phi, halfW: g.halfW }));
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-26 확장 ① 서쪽 농장·목가 구역 — 황금 밀밭(바람 물결 InstancedMesh) · 중세 목조 풍차(4날개 천 돛 회전) ·
   허수아비 · 건초 더미 · 낮은 돌담 · 나무 손수레 (0원 다크엔진 절차 — 외부 자산 0)
   ═══════════════════════════════════════════════════════════════════════════ */
/** 밀밭 경계(5각형)까지의 거리(m) — 바깥은 +, 안쪽은 −(직사각형 밭). inFarmField = 풀·관목·바위 산포 제외 */
function inFarmField(x, z, margin = 1) { return wheatFieldSd(x, z) < margin; }
/** 월드 좌표 값 노이즈(경계 흔들림·밀 물결 색 변주용) */
function farmNoise2(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = ihash2(xi, zi, seed), b = ihash2(xi + 1, zi, seed), c = ihash2(xi, zi + 1, seed), d = ihash2(xi + 1, zi + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function farmFbm2(x, z, seed, oct = 3) {
  let s = 0, amp = 0.5, tot = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * farmNoise2(x * f, z * f, seed + i * 131); tot += amp; amp *= 0.5; f *= 2.03; }
  return s / tot;
}
/** 볼록 도형을 바깥쪽으로 d 만큼 평행 이동한 도형(변별 직선 교점) — 울타리 선 */
function offsetConvexPoly(poly, d) {
  const n = poly.length, lines = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez) || 1;
    const nx = -ez / len, nz = ex / len;
    lines.push({ nx, nz, c: nx * a[0] + nz * a[1] + d });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i + n - 1) % n], l2 = lines[i];
    const det = l1.nx * l2.nz - l1.nz * l2.nx;
    out.push([(l1.c * l2.nz - l1.nz * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return out;
}
function distToPolylinePts(x, z, pts) {
  let best = 99;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const vv = vx * vx + vz * vz || 1;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / vv, 0, 1);
    const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
    if (d < best) best = d;
  }
  return best;
}
function distToBrook(x, z) { return distToPolylinePts(x, z, BROOK.pts); }
function inBrookChannel(x, z, pad = 0) { return distToBrook(x, z) < BROOK.width / 2 + pad; }
function inBrookPond(x, z, pad = 0) {
  const P = BROOK.pond;
  return Math.hypot((x - P.x) / (P.rx + pad), (z - P.z) / (P.rz + pad)) < 1;
}
/** 밀밭·풍차·건초·허수아비·손수레·돌담·시냇물·물레방아 주변인가 — 풀·관목·바위·소나무 산포에서 비켜 간다 */
function inFarmOrBrook(x, z, pad = 0.8) {
  if (wheatFieldSd(x, z) < 0.95 + pad) return true;          // 2026-12-26 밀밭 v2 — 직사각형 밭 + 울타리·경계 풀대
  if (Math.hypot(x - FARM.windmill.x, z - FARM.windmill.z) < 4.6 + pad) return true;
  if (Math.hypot(x - BROOK.watermill.x, z - BROOK.watermill.z) < 4.4 + pad) return true;
  if (inBrookChannel(x, z, 0.8 + pad)) return true;
  if (inBrookPond(x, z, 0.8 + pad)) return true;
  for (const h of FARM.haystacks) if (Math.hypot(x - h.x, z - h.z) < h.r + 0.6 + pad) return true;
  if (Math.hypot(x - FARM.cart.x, z - FARM.cart.z) < 1.9 + pad) return true;
  for (const w of FARM.stoneWall) if (distToPolylinePts(x, z, w.pts) < 0.9 + pad) return true;
  return false;
}

/** 황금 밀밭 v2 — 2026-12-26 박지훈 님 "동그란...", "경계선 이상하고", "울타리추가" 반영:
 *   · 밭흙 바닥: 원형 피자판 → 직사각형 5각형(FARM.field.poly)을 따라가는 격자 + 흙/잔디가 섞이는 알파 페더(경계 흔들림) + 흙덩이 결.
 *   · 밀: 풍성한 이삭 텍스처(256px·줄기 8대+이삭·까락) × 십자 3장 카드(0°/60°/120°)를 이랑(줄) 맞춤으로 겹쳐 심고,
 *     구릉 따라 낮고 고르게(0.54~0.75m)·황금빛 패치 변주·정점 바람 물결로 부드럽게 출렁인다.
 *   · 밭 경계 안팎에는 들풀·잡초 군락·들꽃·작은 돌·흙 덩이를 듬성듬성(buildWheatEdges).
 *   · 가장자리 낮은 나무 울타리(buildWheatFence) — 말뚝 + 2단 가로대 · 입구 2곳 · 지면 접지(묻힘 0.24m). */
function buildWheatField(ctx, farmGroup) {
  const F = FARM.field;
  const poly = F.poly;
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const pMinX = Math.min(...xs), pMaxX = Math.max(...xs), pMinZ = Math.min(...zs), pMaxZ = Math.max(...zs);
  const FEATHER_MARGIN = 1.6;
  const bMinX = pMinX - FEATHER_MARGIN, bMaxX = pMaxX + FEATHER_MARGIN, bMinZ = pMinZ - FEATHER_MARGIN, bMaxZ = pMaxZ + FEATHER_MARGIN;
  const bW = bMaxX - bMinX, bD = bMaxZ - bMinZ;
  const rowStep = ctx.quality === 'low' ? 0.95 : (F.rowSpacing || 0.62);
  const plantStep = ctx.quality === 'low' ? 0.30 : (F.plantSpacing || 0.15);
  const nRows = Math.max(1, Math.round(bW / rowStep));

  /* 1) 밭흙 바닥 — 직사각형 경계 상자를 덮는 격자(지형 높이 추적) + 흙/잔디 페더 알파 마스크 */
  const GX = 56, GZ = 58;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= GZ; j++) {
    for (let i = 0; i <= GX; i++) {
      const u = i / GX, v = j / GZ;
      const x = bMinX + u * bW, z = bMinZ + v * bD;
      pos.push(x, getTerrainHeight(x, z) + 0.016, z);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) {
    const a = j * (GX + 1) + i, b = a + GX + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const fgeo = ctx.track(new THREE.BufferGeometry());
  fgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fgeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fgeo.setIndex(idx);
  fgeo.computeVertexNormals();
  fgeo.computeBoundingSphere();

  /* 페더 알파 마스크 — 경계 부호거리(wheatFieldSd)에 두 겹 노이즈를 섞어 안쪽 0.55m→바깥 0.55m 구간을 일렁이며 0 으로 */
  const MASK = 192;
  const maskData = new Uint8Array(MASK * MASK * 4);
  for (let py = 0; py < MASK; py++) {
    const v = (py + 0.5) / MASK, wz = bMinZ + v * bD;
    for (let px = 0; px < MASK; px++) {
      const u = (px + 0.5) / MASK, wx = bMinX + u * bW;
      const jit = (farmFbm2(wx * 0.55, wz * 0.55, 0x91a3, 3) - 0.5) * 0.95 + (farmNoise2(wx * 2.1, wz * 2.1, 0x51b7) - 0.5) * 0.26;
      const sd = wheatFieldSd(wx, wz) + jit;
      const a = Math.round(255 * (1 - smoothstep01((sd + 0.55) / 1.1)));
      const i = (py * MASK + px) * 4;
      maskData[i] = a; maskData[i + 1] = a; maskData[i + 2] = a; maskData[i + 3] = 255;
    }
  }
  const maskT = ctx.track(new THREE.DataTexture(maskData, MASK, MASK, THREE.RGBAFormat));
  maskT.wrapS = maskT.wrapT = THREE.ClampToEdgeWrapping;
  maskT.magFilter = THREE.LinearFilter; maskT.minFilter = THREE.LinearMipmapLinearFilter; maskT.generateMipmaps = true;
  maskT.needsUpdate = true;
  ctx.wheatGroundMask = maskT;

  const xStart = pMinX + 0.34, xEnd = pMaxX - 0.30;
  const zStartAll = pMinZ + 0.34, zEndAll = pMaxZ - 0.30;
  const soilT = ctx.T.soil.clone(); soilT.wrapS = soilT.wrapT = THREE.RepeatWrapping; soilT.repeat.set(nRows, 2.2); soilT.needsUpdate = true; ctx.track(soilT);
  soilT.offset.set(-(((xStart - bMinX) / rowStep) % 1 + 1) % 1, 0);      // 이랑 능선을 밀 줄 중심에 맞춘다
  const nrmT = ctx.T.straw.normalMap.clone(); nrmT.wrapS = nrmT.wrapT = THREE.RepeatWrapping; nrmT.repeat.set(nRows, 2.2); nrmT.needsUpdate = true; ctx.track(nrmT);
  const fmat = ctx.track(new THREE.MeshStandardMaterial({
    map: soilT, normalMap: nrmT, roughnessMap: ctx.T.straw.roughnessMap,
    alphaMap: maskT, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    color: 0xffffff, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.8, 0.8),
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  }));
  fmat.name = 'wheatFieldGround';
  const fmesh = new THREE.Mesh(fgeo, fmat);
  fmesh.name = 'WheatFieldGround';
  fmesh.receiveShadow = true;
  fmesh.renderOrder = 1;
  farmGroup.add(fmesh);

  /* 2) 밀 줄기 카드 — 십자 3장(0°·60°·120°, 폭 0.48m) InstancedMesh, 가지런한 이랑 줄 맞춤 + 패치 물결 */
  const N = ctx.quality === 'low' ? 1800 : 5200;
  const rng = mulberry32(0x4ea7);
  const cardGeo = ctx.track((() => {
    const parts = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.PlaneGeometry(0.48, 1.0);
      g.rotateY(k * Math.PI / 3);
      g.translate(0, 0.5, 0);
      parts.push(g.toNonIndexed());
    }
    return mergeGeos(parts);
  })());
  const mat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.wheat, alphaTest: 0.16, side: THREE.DoubleSide, roughness: 0.86, metalness: 0, color: 0xffffff
  }));
  mat.name = 'wheatBlade';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.timeUniform;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
      'float wv = sin(uTime * 1.25 + wpos.x * 0.20 + wpos.z * 0.16) * 0.60 + sin(uTime * 2.15 + wpos.x * 0.55 + wpos.z * 0.33) * 0.25 + sin(uTime * 0.62 + wpos.z * 0.9) * 0.15;',
      'float wf = transformed.y * transformed.y;',
      'transformed.x += wv * 0.13 * wf;',
      'transformed.z += wv * 0.08 * wf;'
    ].join('\n'));
  };
  ctx.wheatMat = mat;
  const wheat = new THREE.InstancedMesh(cardGeo, mat, N);
  wheat.name = 'WheatField';
  wheat.castShadow = false; wheat.receiveShadow = false; wheat.frustumCulled = false;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  let wi = 0;
  for (let ri = 0, rx = xStart; rx <= xEnd && wi < N; ri++, rx += rowStep) {
    const rowJit = (rng() - 0.5) * 0.05;
    for (let z = zStartAll + (ri % 2) * plantStep * 0.5; z <= zEndAll && wi < N; z += plantStep) {
      const x = rx + rowJit + (rng() - 0.5) * 0.09;
      const zz = z + (rng() - 0.5) * 0.07;
      if (wheatFieldSd(x, zz) > -0.26) continue;                      // 경계 26cm 안쪽에만 — inWheatField 와 1:1
      if (Math.hypot(x - FARM.scarecrow.x, zz - FARM.scarecrow.z) < 0.92) continue;
      let skip = false;
      for (const h of FARM.haystacks) if (Math.hypot(x - h.x, zz - h.z) < h.r + 0.55) { skip = true; break; }
      if (skip) continue;
      if (Math.hypot(x - FARM.cart.x, zz - FARM.cart.z) < 2.0) continue;
      for (const w of FARM.stoneWall) if (distToPolylinePts(x, zz, w.pts) < 0.8) { skip = true; break; }
      if (skip) continue;
      const patch = farmFbm2(x * 0.17, zz * 0.17, 0x9c1d, 2);          // 밀 물결 높낮이 패치
      const tone = farmFbm2(x * 0.11 + 17.3, zz * 0.11 - 4.1, 0x3f7a, 2); // 황금빛 패치 변주
      const hgt = (F.wheatHMin + rng() * (F.wheatHMax - F.wheatHMin)) * (0.88 + 0.22 * patch);
      const sxz = 0.82 + rng() * 0.34;
      _e.set((rng() - 0.5) * 0.14, rng() * TAU, (rng() - 0.5) * 0.14); _q.setFromEuler(_e);
      _p.set(x, getTerrainHeight(x, zz) - 0.02, zz); _s.set(sxz, hgt, sxz);
      _m.compose(_p, _q, _s);
      wheat.setMatrixAt(wi, _m);
      const tv = (rng() - 0.5) * 0.08;
      _c.setRGB(0.94 + tone * 0.14 + tv, 0.87 + tone * 0.14 + tv, 0.72 + tone * 0.18 + tv);
      wheat.setColorAt(wi, _c);
      wi++;
    }
  }
  wheat.count = wi;
  wheat.instanceMatrix.needsUpdate = true;
  if (wheat.instanceColor) wheat.instanceColor.needsUpdate = true;
  farmGroup.add(wheat);
  ctx.wheat = wheat;
  ctx.wheatCount = wi;
}

/** 밭 경계 안팎 들풀·잡초 군락 · 들꽃 · 작은 돌 · 흙 덩이 — 밭흙 페더 영역과 초록 잔디가 자연스럽게 섞이게 한다 */
function buildWheatEdges(ctx, farmGroup) {
  const poly = FARM.field.poly, n = poly.length;
  const rng = mulberry32(0xed6e);
  const low = ctx.quality === 'low';
  const sides = [];
  let perim = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez);
    sides.push({ ax: a[0], az: a[1], ex, ez, len, nx: -ez / len, nz: ex / len, s0: perim });
    perim += len;
  }
  function boundaryPoint(s, lateral) {
    s = ((s % perim) + perim) % perim;
    let k = 0;
    while (k < n - 1 && s > sides[k].s0 + sides[k].len) k++;
    const sd = sides[k], t = (s - sd.s0) / sd.len;
    return { x: sd.ax + sd.ex * t + sd.nx * lateral, z: sd.az + sd.ez * t + sd.nz * lateral };
  }
  function nearProp(x, z, pad = 0) {
    if (Math.hypot(x - FARM.windmill.x, z - FARM.windmill.z) < 2.95 + pad) return true;
    if (Math.hypot(x - FARM.scarecrow.x, z - FARM.scarecrow.z) < 0.55 + pad) return true;
    if (Math.hypot(x - FARM.cart.x, z - FARM.cart.z) < 1.35 + pad) return true;
    for (const h of FARM.haystacks) if (Math.hypot(x - h.x, z - h.z) < h.r + 0.25 + pad) return true;
    for (const w of FARM.stoneWall) if (distToPolylinePts(x, z, w.pts) < 0.75 + pad) return true;
    if (Math.hypot(x - LAYOUT.cabin.x, z - LAYOUT.cabin.z) < 4.1 + pad) return true;
    return false;
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const crossGeo = (() => {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2);
    return ctx.track(mergeGeos([g1.toNonIndexed(), g2.toNonIndexed()]));
  })();
  const swayCompile = (sh) => {
    sh.uniforms.uTime = ctx.timeUniform;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
      'float sway = sin(uTime * 1.7 + wpos.x * 0.45 + wpos.z * 0.36) * 0.09 + sin(uTime * 2.9 + wpos.x * 1.1) * 0.03;',
      'transformed.x += sway * transformed.y * 0.6;',
      'transformed.z += sway * 0.36 * transformed.y;'
    ].join('\n'));
  };

  /* 1) 들풀·잡초 군락 — 경계선을 따라 16곳 군락(군락마다 10~24포기), 밭 안쪽 페더 → 울타리 밑 → 바깥 잔디 */
  const N_WEED = low ? 160 : 500;
  const weedMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.blade, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.95, metalness: 0, color: 0xffffff }));
  weedMat.name = 'wheatEdgeWeed';
  weedMat.onBeforeCompile = swayCompile;
  const weeds = new THREE.InstancedMesh(crossGeo, weedMat, N_WEED);
  weeds.name = 'WheatEdgeWeeds';
  weeds.castShadow = false; weeds.receiveShadow = true; weeds.frustumCulled = false;
  let wcnt = 0;
  const clusters = low ? 8 : 22;
  for (let c = 0; c < clusters && wcnt < N_WEED; c++) {
    const cs = rng() * perim, clat = -0.8 + rng() * 1.6;
    const count = 10 + Math.floor(rng() * 15);
    for (let k = 0; k < count && wcnt < N_WEED; k++) {
      const ds = (rng() - 0.5) * 2.0, dlat = (rng() - 0.42) * 0.62;
      const lat = clat + dlat;
      if (lat < -0.95 || lat > 0.98) continue;
      const pt = boundaryPoint(cs + ds, lat);
      if (nearProp(pt.x, pt.z, 0.05)) continue;
      const sc = 0.26 + rng() * 0.32;
      _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
      _p.set(pt.x, getTerrainHeight(pt.x, pt.z) - 0.02, pt.z); _s.set(sc * (1.5 + rng() * 0.7), sc, sc * (1.5 + rng() * 0.7));
      _m.compose(_p, _q, _s);
      weeds.setMatrixAt(wcnt, _m);
      if (rng() < 0.24) _c.setRGB(1.12 + rng() * 0.1, 0.98 + rng() * 0.1, 0.6 + rng() * 0.14);   // 마른 풀잎
      else { const g = 0.86 + rng() * 0.22; _c.setRGB(g * (0.96 + rng() * 0.1), g * (1.04 + rng() * 0.08), g * 0.62); }
      weeds.setColorAt(wcnt, _c);
      wcnt++;
    }
  }
  weeds.count = wcnt;
  weeds.instanceMatrix.needsUpdate = true;
  if (weeds.instanceColor) weeds.instanceColor.needsUpdate = true;
  farmGroup.add(weeds);
  ctx.wheatEdgeWeeds = weeds;

  /* 2) 들꽃 — 밭 바깥 풀숲에 흰·노랑 꽃송이 듬성듬성 */
  const N_FLOWER = low ? 14 : 44;
  const flowerMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.flower, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, metalness: 0, color: 0xffffff }));
  flowerMat.name = 'wheatEdgeFlower';
  flowerMat.onBeforeCompile = swayCompile;
  const flowers = new THREE.InstancedMesh(crossGeo, flowerMat, N_FLOWER);
  flowers.name = 'WheatEdgeFlowers';
  flowers.castShadow = false; flowers.receiveShadow = false; flowers.frustumCulled = false;
  let fcnt = 0;
  for (let tries = 0; tries < 400 && fcnt < N_FLOWER; tries++) {
    const pt = boundaryPoint(rng() * perim, -0.5 + rng() * 1.45);
    if (nearProp(pt.x, pt.z, 0.05)) continue;
    const sc = 0.26 + rng() * 0.18;
    _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
    _p.set(pt.x, getTerrainHeight(pt.x, pt.z) - 0.015, pt.z); _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    flowers.setMatrixAt(fcnt, _m);
    const t = rng();
    _c.setRGB(0.94 + t * 0.1, 0.92 + t * 0.1, 0.86 + t * 0.1);
    flowers.setColorAt(fcnt, _c);
    fcnt++;
  }
  flowers.count = fcnt;
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  farmGroup.add(flowers);
  ctx.wheatEdgeFlowers = flowers;

  /* 3) 작은 돌 · 흙 덩이 — 밭 경계 안팎에 듬성듬성 */
  const b = createBatch(ctx.M);
  const nStone = low ? 14 : 36, nClod = low ? 24 : 64;
  for (let k = 0, guard = 0; k < nStone && guard++ < 600;) {
    const pt = boundaryPoint(rng() * perim, -0.3 + rng() * 1.35);
    if (nearProp(pt.x, pt.z, 0.1)) continue;
    const rr = 0.07 + rng() * 0.15;
    const key = rng() < 0.34 ? 'stoneLight' : (rng() < 0.2 ? 'stoneDark' : 'stone');
    const mm = mM(pt.x, getTerrainHeight(pt.x, pt.z) + rr * 0.24, pt.z, (rng() - 0.5) * 0.4, rng() * TAU, (rng() - 0.5) * 0.4);
    mm.multiply(new THREE.Matrix4().makeScale(1 + rng() * 0.4, 0.5 + rng() * 0.2, 1 + rng() * 0.3));
    b.add(key, new THREE.DodecahedronGeometry(rr, 0), mm);
    k++;
  }
  for (let k = 0, guard = 0; k < nClod && guard++ < 800;) {
    const pt = boundaryPoint(rng() * perim, -1.05 + rng() * 1.15);
    if (nearProp(pt.x, pt.z, 0.1)) continue;
    const rr = 0.05 + rng() * 0.075;
    const mm = mM(pt.x, getTerrainHeight(pt.x, pt.z) + rr * 0.28, pt.z, (rng() - 0.5) * 0.6, rng() * TAU, (rng() - 0.5) * 0.6);
    mm.multiply(new THREE.Matrix4().makeScale(1 + rng() * 0.5, 0.45 + rng() * 0.25, 1 + rng() * 0.4));
    b.add('soilClod', new THREE.DodecahedronGeometry(rr, 0), mm);
    k++;
  }
  b.flush(farmGroup, { name: 'wheatEdge' });
}

/** 밭 가장자리 낮은 나무 울타리 — 말뚝(묻힘 0.24m · 지면 높이 추적) + 2단 가로대 · 입구 2곳(동쪽·남쪽) · 낡은 기울기 변주 */
function buildWheatFence(ctx, farmGroup) {
  const F = FARM.field;
  const poly = offsetConvexPoly(F.poly, F.fenceOffset || 0.36);
  const n = poly.length;
  const rng = mulberry32(0x7e11ce);
  /* 낡은 회색빛 풍화 목재 — 마을 목책(따뜻한 붉은 통나무)과 구분되는 밭 울타리 전용 톤 */
  if (!ctx.M.fenceWood) {
    const fw = ctx.M.log.clone();
    fw.color.setHex(0xc2c6c2); fw.name = 'fenceWood';
    ctx.M.fenceWood = ctx.track(fw);
  }
  const b = createBatch(ctx.M);
  const stats = { posts: 0, rails: 0, gates: [], maxFloat: -1, poly };
  const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _mid = new THREE.Vector3(), _q = new THREE.Quaternion(), _mat = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);

  function addPost(x, z, h, r, leanX, leanZ) {
    const gy = getTerrainHeight(x, z);
    const buried = 0.24;
    const total = h + buried;
    b.add('fenceWood', cylGeo(r * 0.86, r, total, 7), mM(x, gy + (h - buried) / 2, z, leanX, rng() * TAU, leanZ));
    stats.posts++;
    const float = (gy - buried) - gy;              // 말뚝 밑동이 지면보다 이만큼 아래(음수 = 묻힘)
    if (float > stats.maxFloat) stats.maxFloat = float;
    return { x, z, gy, h, r };
  }
  function addRail(p, q, hOff, r) {
    const x1 = p.x, y1 = p.gy + hOff, z1 = p.z;
    const x2 = q.x, y2 = q.gy + hOff + (rng() - 0.5) * 0.02, z2 = q.z;
    _dir.set(x2 - x1, y2 - y1, z2 - z1);
    const L = _dir.length() + 0.10;
    if (L < 0.2) return;
    _dir.normalize();
    _q.setFromUnitVectors(_up, _dir).multiply(new THREE.Quaternion().setFromAxisAngle(_up, rng() * TAU));
    _mid.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    _mat.compose(_mid, _q, _one);
    b.add('fenceWood', cylGeo(r, r * 1.05, L, 6), _mat.clone());
    stats.rails++;
  }

  const cornerSpec = poly.map(() => ({ h: 0.92 + rng() * 0.08, r: 0.060 + rng() * 0.012, lx: (rng() - 0.5) * 0.07, lz: (rng() - 0.5) * 0.07 }));
  const corners = poly.map((p, i) => {
    const cs = cornerSpec[i];
    return addPost(p[0], p[1], cs.h, cs.r, cs.lx, cs.lz);
  });

  for (let si = 0; si < n; si++) {
    const a = poly[si], c = poly[(si + 1) % n];
    const ex = c[0] - a[0], ez = c[1] - a[1], len = Math.hypot(ex, ez);
    const dx = ex / len, dz = ez / len;
    const gaps = [];
    for (const g of F.fenceGates) if (g.side === si) {
      const sc = (g.center[0] - a[0]) * dx + (g.center[1] - a[1]) * dz;
      const s0 = clamp(sc - g.width / 2, 0.7, len - 0.7 - g.width);
      gaps.push({ id: g.id, s0, s1: s0 + g.width });
      stats.gates.push({ id: g.id, side: si, x0: +(a[0] + dx * s0).toFixed(3), z0: +(a[1] + dz * s0).toFixed(3), x1: +(a[0] + dx * (s0 + g.width)).toFixed(3), z1: +(a[1] + dz * (s0 + g.width)).toFixed(3), width: g.width });
    }
    gaps.sort((p, q) => p.s0 - q.s0);
    const runs = [];
    let cur = 0;
    for (const g of gaps) { runs.push([cur, g.s0]); cur = g.s1; }
    runs.push([cur, len]);
    const makePost = (s) => {
      const x = a[0] + dx * s, z = a[1] + dz * s;
      if (s <= 1e-6) return corners[si];
      const isGate = gaps.some((g) => Math.abs(s - g.s0) < 1e-6 || Math.abs(s - g.s1) < 1e-6);
      const h = isGate ? 1.06 + rng() * 0.08 : 0.84 + rng() * 0.12;
      const r = isGate ? 0.074 + rng() * 0.01 : 0.056 + rng() * 0.014;
      const lean = isGate ? 0.035 : 0.09;
      const pt = addPost(x, z, h, r, (rng() - 0.5) * lean, (rng() - 0.5) * lean);
      pt.s = s;
      return pt;
    };
    for (const [s0, s1] of runs) {
      if (s1 - s0 < 0.05) continue;
      const first = s0 <= 1e-6 ? Object.assign({}, corners[si], { s: 0 }) : makePost(s0);
      const last = s1 >= len - 1e-6 ? Object.assign({}, corners[(si + 1) % n], { s: len }) : makePost(s1);
      const span = last.s - first.s;
      const nSeg = Math.max(1, Math.round(span / 1.14));
      const posts = [first];
      let prevS = first.s;
      for (let k = 1; k < nSeg; k++) {
        let s = first.s + (span * k) / nSeg + (rng() - 0.5) * 0.18;
        s = clamp(s, prevS + 0.55, last.s - 0.55);
        if (s <= prevS + 0.02) continue;
        const pt = makePost(s); pt.s = s;
        posts.push(pt); prevS = s;
      }
      posts.push(last);
      for (let k = 0; k < posts.length - 1; k++) {
        addRail(posts[k], posts[k + 1], 0.74 + (rng() - 0.5) * 0.03, 0.046 + rng() * 0.008);
        addRail(posts[k], posts[k + 1], 0.41 + (rng() - 0.5) * 0.03, 0.042 + rng() * 0.008);
      }
    }
  }
  b.flush(farmGroup, { name: 'wheatFence' });
  ctx.wheatFence = stats;
}

/** 중세 목조 풍차 — 강돌 기단 + 통나무 타워 + 회전 갤러리 + 원뿔 지붕 + 4날개 천 돛(회전) */
function buildWindmill(ctx, farmGroup) {
  const W = FARM.windmill, M = ctx.M;
  const gy = getTerrainHeight(W.x, W.z);
  const grp = new THREE.Group();
  grp.name = 'Windmill';
  grp.position.set(W.x, gy, W.z);
  grp.rotation.y = W.ry;
  farmGroup.add(grp);
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();

  /* 1) 강돌 기단(테이퍼 16각) + 문 앞 돌계단 */
  const baseGeo = new THREE.LatheGeometry([new THREE.Vector2(2.62, -0.8), new THREE.Vector2(2.5, 0.2), new THREE.Vector2(2.32, 0.9), new THREE.Vector2(2.2, 1.45)], 16);
  scaleUV(baseGeo, 6.4, 1.5);
  b.add('stone', baseGeo, mM(0, 0, 0));
  b.add('stoneLight', bevelBoxGeo(2.0, 1.38, 1.05, 0.06), mM(0, 0.69, 2.78));
  b.add('stone', bevelBoxGeo(1.5, 0.42, 0.5, 0.05), mM(0, 0.21, 3.5));

  /* 2) 목조 타워(위로 가늘어지는 16각 통나무 몸체) + 어두운 들보 띠 4줄 */
  const towerH = W.towerH;
  const towerGeo = new THREE.LatheGeometry([new THREE.Vector2(1.95, 1.45), new THREE.Vector2(1.9, 2.2), new THREE.Vector2(1.72, 3.4), new THREE.Vector2(1.5, 5.0), new THREE.Vector2(1.34, 1.45 + towerH)], 16);
  scaleUV(towerGeo, 9.0, 3.4);
  b.add('timber', towerGeo, mM(0, 0, 0));
  for (const [ty, rr] of [[1.5, 1.97], [2.9, 1.82], [4.3, 1.62], [5.4, 1.45], [1.45 + towerH, 1.36]]) {
    b.add('beam', new THREE.TorusGeometry(rr, 0.075, 6, 22), mM(0, ty, 0, Math.PI / 2, 0, 0));
  }
  // 세로 기둥 8본(외벽 요철)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.21;
    const cx = Math.cos(a), cz = Math.sin(a);
    const r0 = 1.98, r1 = 1.37;
    const x0 = cx * r0, z0 = cz * r0, x1 = cx * r1, z1 = cz * r1;
    const dy = (1.45 + towerH) - 1.45, dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    b.add('beam', bevelBoxGeo(0.12, len, 0.12, 0.02), mM((x0 + x1) / 2, (1.45 + (1.45 + towerH)) / 2, (z0 + z1) / 2, Math.atan2(dz, dy), 0, -Math.atan2(dx, dy)));
  }

  /* 3) 회전 갤러리(나무 발코니) — 2.55m 높이 링 데크 + 난간 기둥 10 + 난간대 */
  const galY = 2.55;
  const deck = new THREE.RingGeometry(1.72, 2.42, 22, 1);
  const duv = deck.attributes.uv;
  for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * 3.0, duv.getY(i) * 3.0);
  b.add('timber', deck, mM(0, galY, 0, -Math.PI / 2, 0, 0));
  b.add('beam', new THREE.TorusGeometry(2.4, 0.07, 5, 22), mM(0, galY - 0.02, 0, Math.PI / 2, 0, 0));
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * TAU + 0.15;
    const px = Math.cos(a) * 2.32, pz = Math.sin(a) * 2.32;
    b.add('beam', bevelBoxGeo(0.09, 0.95, 0.09, 0.015), mM(px, galY + 0.48, pz));
    // 받침 버팀대(데크 밑 → 타워)
    b.add('beam', bevelBoxGeo(0.08, 0.8, 0.08, 0.015), mM(Math.cos(a) * 2.02, galY - 0.36, Math.sin(a) * 2.02, 0, -a, 0.72));
  }
  b.add('beam', new THREE.TorusGeometry(2.32, 0.055, 5, 22), mM(0, galY + 0.95, 0, Math.PI / 2, 0, 0));
  b.add('beam', new THREE.TorusGeometry(2.32, 0.045, 5, 22), mM(0, galY + 0.55, 0, Math.PI / 2, 0, 0));

  /* 4) 원뿔 지붕(shingleDark) + 꼭대기 청동 풍향구 + 꼬리 장대 */
  const capGeo = new THREE.ConeGeometry(1.66, 2.15, 16, 1);
  scaleUV(capGeo, 8.6, 2.1);
  b.add('shingleDark', capGeo, mM(0, 1.45 + towerH + 1.02, 0));
  b.add('beam', new THREE.TorusGeometry(1.68, 0.07, 5, 20), mM(0, 1.45 + towerH + 0.02, 0, Math.PI / 2, 0, 0));
  b.add('brass', new THREE.SphereGeometry(0.16, 10, 8), mM(0, 1.45 + towerH + 2.1 + 0.12, 0));
  b.add('iron', cylGeo(0.03, 0.03, 0.7, 6), mM(0, 1.45 + towerH + 2.1 + 0.42, 0));
  // 꼬리 장대(바람 방향으로 돌리는 장대) — 타워 꼭대기 뒤쪽
  b.add('log', cylGeo(0.08, 0.1, 4.4, 8), mM(0, 5.4, -3.2, 0.95, 0, 0));
  b.add('beam', bevelBoxGeo(1.5, 0.1, 0.1, 0.015), mM(0, 3.3, -5.05, 0, 0, 0));

  /* 5) 축(로컬 +Z) · 문(타워 정면) · 창 2개 */
  const hubZ = 2.55;
  b.add('log', cylGeo(0.15, 0.19, 3.5, 10), mM(0, W.hubY, 0.9, Math.PI / 2, 0, 0));
  addDoor(ctx, b, mFrame(0, 1.42, 1.97, 0), { w: 0.86, h: 1.72, arch: true });
  addWindow(ctx, b, mFrame(0, 4.15, 1.72, 0), { w: 0.72, h: 0.82, mat: 'windowB' });
  addWindow(ctx, b, mFrame(1.86, 3.6, 0, Math.PI / 2), { w: 0.64, h: 0.72, mat: 'window' });

  b.flush(grp, { name: 'windmill' });

  /* 6) 4날개 천 돛 — 회전 그룹(정면 +Z 평면, 축은 Z). 돛 4장: 나무 발 + 격자 살 + 천(보(elclothCream)) */
  const sails = new THREE.Group();
  sails.name = 'WindmillSails';
  sails.position.set(0, W.hubY, hubZ);
  grp.add(sails);
  const sb = createBatch(M);
  const R = W.sailRadius;
  sb.add('log', cylGeo(0.24, 0.3, 0.62, 12), mM(0, 0, 0.05, Math.PI / 2, 0, 0));       // 허브
  sb.add('brass', cylGeo(0.1, 0.1, 0.2, 10), mM(0, 0, 0.38, Math.PI / 2, 0, 0));
  const sailLen = R - 0.5;
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + 0.42;
    const Fb = mM(0, 0, 0.12, 0, 0, a - Math.PI / 2);       // 블레이드 로컬 +Y = 바깥 방향
    sb.add('beam', bevelBoxGeo(0.16, sailLen, 0.13, 0.02), mMul(Fb, mM(0, 0.35 + sailLen / 2, 0)));                 // 발(주 날)
    sb.add('beam', bevelBoxGeo(0.1, R - 0.6, 0.1, 0.015), mMul(Fb, mM(0.92, 0.5 + (R - 0.6) / 2, 0)));              // 바깥 레일
    for (let k = 0; k < 6; k++) {                                                                                    // 격자 살 6개
      const yy = 1.05 + k * ((sailLen - 0.9) / 5);
      sb.add('beam', bevelBoxGeo(1.55, 0.065, 0.07, 0.012), mMul(Fb, mM(0.14, yy, 0)));
    }
    // 천 돛 — 발 옆 직사각형, 축 주위로 살짝 비틀어(0.24rad) 바람을 받는다
    sb.add('clothCream', boxGeo(1.5, sailLen - 1.15, 0.03), mMul(Fb, mM(0.16, 0.35 + 0.85 + (sailLen - 1.15) / 2, 0.02, 0, 0.24, 0)));
    sb.add('clothRed', boxGeo(0.22, 0.5, 0.05), mMul(Fb, mM(0.02, R - 0.1, 0.04, 0, 0, 0.0)));
  }
  sb.flush(sails, { name: 'windmillSail' });
  ctx.windmillSails = sails;
  ctx.windmill = grp;
}

/** 허수아비 — 기둥 · 십자 막대 · 천옷 몸통 · 베 자루 머리 · 밀짚모자 · 밀짚 손 (농장 배치에 병합) */
function addScarecrow(ctx, b) {
  const S = FARM.scarecrow;
  const gy = getTerrainHeight(S.x, S.z);
  const F = mFrame(S.x, gy, S.z, S.ry);
  const s = S.h / 1.95;
  b.add('log', cylGeo(0.06 * s, 0.075 * s, 1.9 * s, 8), mMul(F, mM(0, 0.93 * s, 0)));
  b.add('beam', bevelBoxGeo(1.6 * s, 0.085, 0.085, 0.018), mMul(F, mM(0, 1.32 * s, 0)));
  // 몸통(찢어진 남색 외투) + 밑단 밀짚
  const torso = new THREE.CylinderGeometry(0.26 * s, 0.42 * s, 0.82 * s, 10);
  b.add('clothBlue', torso, mMul(F, mM(0, 1.02 * s, 0)));
  b.add('straw', new THREE.ConeGeometry(0.46 * s, 0.28 * s, 10), mMul(F, mM(0, 0.56 * s, 0)));
  // 소매 2개 + 밀짚 손
  for (const sx of [-1, 1]) {
    b.add('clothBlue', cylGeo(0.1 * s, 0.14 * s, 0.52 * s, 8), mMul(F, mM(sx * 0.48 * s, 1.32 * s, 0, 0, 0, sx * Math.PI / 2)));
    b.add('straw', new THREE.ConeGeometry(0.11 * s, 0.24 * s, 8), mMul(F, mM(sx * 0.86 * s, 1.32 * s, 0, 0, 0, -sx * Math.PI / 2)));
  }
  // 머리(베 자루) + 눈·코·입 + 밀짚모자
  b.add('sackCloth', new THREE.SphereGeometry(0.2 * s, 10, 8), mMul(F, mM(0, 1.62 * s, 0)));
  for (const sx of [-1, 1]) b.add('dark', new THREE.SphereGeometry(0.032 * s, 6, 5), mMul(F, mM(sx * 0.07 * s, 1.66 * s, 0.175 * s)));
  b.add('clothRed', new THREE.ConeGeometry(0.045 * s, 0.13 * s, 6), mMul(F, mM(0, 1.6 * s, 0.21 * s, Math.PI / 2, 0, 0)));
  b.add('dark', boxGeo(0.14 * s, 0.03 * s, 0.03 * s), mMul(F, mM(0, 1.54 * s, 0.18 * s)));
  b.add('straw', new THREE.ConeGeometry(0.32 * s, 0.3 * s, 12), mMul(F, mM(0, 1.94 * s, 0)));
  b.add('strawDark', cylGeo(0.46 * s, 0.46 * s, 0.035 * s, 14), mMul(F, mM(0, 1.82 * s, 0)));
  b.add('rope', cylGeo(0.215 * s, 0.215 * s, 0.035 * s, 10), mMul(F, mM(0, 1.46 * s, 0)));
  for (const by of [1.12, 0.94]) b.add('brass', new THREE.SphereGeometry(0.03 * s, 6, 5), mMul(F, mM(0, by * s, 0.31 * s * (by > 1 ? 0.92 : 1.0))));
}

/** 건초 더미 — 라테 돔 InstancedMesh(볏짚 재질) + 꼭대기 노끈 */
function buildHaystacks(ctx, farmGroup) {
  const prof = [new THREE.Vector2(0.86, 0), new THREE.Vector2(1.0, 0.16), new THREE.Vector2(0.98, 0.36), new THREE.Vector2(0.78, 0.58), new THREE.Vector2(0.5, 0.78), new THREE.Vector2(0.22, 0.93), new THREE.Vector2(0.0, 1.0)];
  const geo = ctx.track(new THREE.LatheGeometry(prof, 12));
  scaleUV(geo, 3.0, 1.5);
  const mesh = new THREE.InstancedMesh(geo, ctx.M.straw, FARM.haystacks.length);
  mesh.name = 'Haystacks';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  for (let i = 0; i < FARM.haystacks.length; i++) {
    const h = FARM.haystacks[i];
    _e.set((i % 2 ? 0.06 : -0.05), i * 1.7, (i % 3 - 1) * 0.05); _q.setFromEuler(_e);
    _p.set(h.x, getTerrainHeight(h.x, h.z) - 0.04, h.z); _s.set(h.r, h.h, h.r);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
    const tone = 0.86 + (i % 3) * 0.07;
    _c.setRGB(tone * 1.04, tone, tone * 0.82);
    mesh.setColorAt(i, _c);
  }
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  farmGroup.add(mesh);
  ctx.haystacks = mesh;
}

/** 낮은 돌담 — 길을 따라 2단 쌓은 강돌 + 덮개돌(지형 경사 추적, 농장 배치에 병합) */
function buildFarmStoneWall(ctx, b) {
  const rng = mulberry32(0x57a1);
  for (const w of FARM.stoneWall) {
    const pts = w.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 0.58));
      const ry = Math.atan2(bx - ax, bz - az);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = ax + (bx - ax) * t + (rng() - 0.5) * 0.08, z = az + (bz - az) * t + (rng() - 0.5) * 0.08;
        const gy = getTerrainHeight(x, z);
        const sw = 0.5 + rng() * 0.16, sd = 0.44 + rng() * 0.12;
        b.add(rng() < 0.3 ? 'stoneLight' : (rng() < 0.15 ? 'stoneDark' : 'stone'), bevelBoxGeo(sd, 0.25 + rng() * 0.05, sw, 0.045), mM(x, gy + 0.11, z, (rng() - 0.5) * 0.05, ry + (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.05));
        if (rng() < 0.86) b.add(rng() < 0.4 ? 'stoneLight' : 'stone', bevelBoxGeo(sd * 0.92, 0.22 + rng() * 0.05, sw * 0.92, 0.045), mM(x + (rng() - 0.5) * 0.06, gy + 0.36, z + (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.06, ry + (rng() - 0.5) * 0.16, (rng() - 0.5) * 0.05));
        if (rng() < 0.6) b.add('stoneLight', bevelBoxGeo(sd * 0.8, 0.13, sw * 1.05, 0.05), mM(x, gy + 0.55, z, 0, ry + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.08));
      }
    }
  }
}

/** 농장 손수레 — 경사진 나무 수레 + 바퀴 2 + 밀 단 2묶음 + 자루 (농장 배치에 병합) */
function addFarmCart(ctx, b) {
  const C = FARM.cart;
  const gy = getTerrainHeight(C.x, C.z);
  const F = mFrame(C.x, gy, C.z, C.ry);
  const T = mMul(F, mM(0, 0.0, 0, 0, 0, 0.10));        // 손잡이 쪽으로 살짝 기울여 세워 둔 수레
  // 수레판 + 옆판
  b.add('timber', bevelBoxGeo(1.5, 0.1, 0.92, 0.025), mMul(T, mM(0, 0.68, 0)));
  for (const sz of [-0.46, 0.46]) b.add('timber', bevelBoxGeo(1.5, 0.34, 0.06, 0.018), mMul(T, mM(0, 0.9, sz)));
  b.add('timber', bevelBoxGeo(0.06, 0.34, 0.9, 0.018), mMul(T, mM(-0.73, 0.9, 0)));
  b.add('timberDark', bevelBoxGeo(0.06, 0.3, 0.9, 0.018), mMul(T, mM(0.73, 0.86, 0)));
  // 바퀴 2개(테 + 살 6 + 허브)
  for (const sz of [-0.58, 0.58]) {
    const Wc = mMul(T, mM(0, 0.46, sz, Math.PI / 2, 0, 0));
    b.add('timberDark', new THREE.TorusGeometry(0.42, 0.055, 6, 16), Wc);
    b.add('iron', new THREE.TorusGeometry(0.47, 0.02, 4, 16), Wc);
    for (let k = 0; k < 6; k++) b.add('beam', bevelBoxGeo(0.06, 0.82, 0.06, 0.012), mMul(Wc, mM(0, 0, 0, 0, 0, (k / 6) * Math.PI)));
    b.add('log', cylGeo(0.09, 0.09, 0.2, 8), Wc);
  }
  // 축 + 손잡이 자루 2개
  b.add('log', cylGeo(0.05, 0.05, 1.36, 8), mMul(T, mM(0, 0.46, 0, Math.PI / 2, 0, 0)));
  for (const sz of [-0.3, 0.3]) b.add('beam', bevelBoxGeo(1.0, 0.075, 0.075, 0.015), mMul(T, mM(1.25, 0.72, sz, 0, 0, -0.24)));
  // 실린 밀 단 2묶음 + 포대
  for (const [hx, hz, hr] of [[-0.28, -0.12, 0.21], [0.22, 0.16, 0.19]]) {
    b.add('straw', cylGeo(hr, hr * 1.12, 0.95, 10), mMul(T, mM(hx, 1.18, hz, 0, 0.3, Math.PI / 2)));
    b.add('rope', cylGeo(hr * 1.13, hr * 1.13, 0.05, 10), mMul(T, mM(hx, 1.18, hz, 0, 0.3, Math.PI / 2)));
  }
  addSack(ctx, b, T, -0.42, 0.74, 0.2, 0.62, 0.5);
}

function buildFarm(ctx) {
  const F = FARM;
  const grp = new THREE.Group();
  grp.name = 'Farm';
  ctx.scene.add(grp);
  buildWheatField(ctx, grp);
  buildWheatEdges(ctx, grp);
  buildWheatFence(ctx, grp);
  buildWindmill(ctx, grp);
  buildHaystacks(ctx, grp);
  const b = createBatch(ctx.M);
  addScarecrow(ctx, b);
  buildFarmStoneWall(ctx, b);
  addFarmCart(ctx, b);
  b.flush(grp, { name: 'farm' });
  ctx.farm = grp;
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-26 확장 ② 남쪽 시냇물 — 흐르는 맑은 물 셰이더(노멀·UV 스크롤) + 아치형 나무 다리 + 물레방아 방앗간
   ═══════════════════════════════════════════════════════════════════════════ */
const GLSL_BROOK_VERT = [
  'uniform float uTime;',
  'varying vec2 vUv;',
  'varying vec3 vW;',
  'varying vec3 vView;',
  'void main(){',
  '  vUv = uv;',
  '  vec3 p = position;',
  '  float edge = sin(clamp(uv.x, 0.0, 1.0) * 3.14159265);',
  '  p.y += (sin(uv.y * 3.1 - uTime * 2.6 + uv.x * 2.0) * 0.5 + sin(uv.y * 6.4 - uTime * 3.7) * 0.5) * 0.03 * edge;',
  '  vec4 wp = modelMatrix * vec4(p, 1.0);',
  '  vW = wp.xyz;',
  '  vView = normalize(cameraPosition - wp.xyz);',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}'
].join('\n');
const GLSL_BROOK_FRAG = [
  'uniform float uTime, uFlow, uOpacity;',
  'uniform vec3 uDeep, uShallow, uSky, uSunDir, uFoam;',
  'uniform vec4 uBridge;',       // xy = 다리 중심 xz, zw = sin(ry), cos(ry)
  'uniform vec4 uBridgeDim;',    // x = 반경간, y = 반폭 (데크 접선 거품 띠 기준)
  'uniform vec3 uWheel;',        // xy = 물레방아 중심 xz, z = 접선 반지름
  'varying vec2 vUv;',
  'varying vec3 vW;',
  'varying vec3 vView;',
  'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
  'float bFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s / 0.875; }',
  'void main(){',
  '  float x = vUv.x, y = vUv.y;',
  '  float edge = min(x, 1.0 - x) * 2.0;',
  '  float t = uTime;',
  '  vec2 flow = vec2(x * 3.0, y * 0.62 - t * uFlow);',
  '  float n1 = vnoise(flow * vec2(2.2, 2.6));',
  '  float n2 = vnoise(flow * vec2(5.1, 6.3) + vec2(4.2, 1.7));',
  '  float n3 = vnoise(flow * vec2(11.0, 13.0) + vec2(9.1, 3.3));',
  // 2026-12-31 경계선 스무스(영구 기준점) — 수면 가장자리를 월드 fbm 으로 흔들어 직선 물가를 없앤다(지형·충돌 무수정)
  '  float wN1 = bFbm(vW.xz * 0.62 + vec2(3.1, 1.7));',
  '  float wN2 = bFbm(vW.xz * 2.10 + vec2(9.2, 4.4));',
  '  float ew = edge + (wN1 - 0.5) * 0.50 + (wN2 - 0.5) * 0.16;',
  // 깊이 비례(가장자리 0 → 중심 1): 안쪽은 옅은 청록, 중심은 깊은 청남
  '  float dep = smoothstep(0.04, 0.86, clamp(ew, 0.0, 1.0) + (n1 - 0.5) * 0.28);',
  '  vec3 nrm = normalize(vec3((n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.36, 1.0, (n2 - 0.5) * 0.52 + (n3 - 0.5) * 0.22));',
  '  vec3 V = normalize(vView);',
  '  float fres = pow(1.0 - clamp(dot(nrm, V), 0.0, 1.0), 2.6);',
  '  vec3 col = mix(uShallow, uDeep, dep);',
  '  col = mix(col, uSky, clamp(fres * 0.85 + 0.08, 0.0, 0.80));',
  '  vec3 L = normalize(uSunDir);',
  '  vec3 H = normalize(L + V);',
  '  float spec = pow(max(dot(nrm, H), 0.0), 70.0) * (0.55 + 0.45 * n3);',
  '  col += vec3(1.0, 0.86, 0.62) * spec * 1.35;',
  '  float ripple = smoothstep(0.62, 0.86, n2 * 0.62 + n3 * 0.42 + (1.0 - clamp(ew, 0.0, 1.0)) * 0.18);',
  '  float foamEdge = (1.0 - smoothstep(0.04, 0.46, ew)) * smoothstep(0.46, 0.82, n1 * 0.45 + n2 * 0.30 + n3 * 0.50);',
  // 다리·물레방아 접선 물거품 — 데크 사각형 SDF 경계 띠 + 바퀴 둘레 띠에만 노이즈 레이스
  '  vec2 bd = vW.xz - uBridge.xy;',
  '  float ba = bd.x * uBridge.z + bd.y * uBridge.w;',
  '  float bl = -bd.x * uBridge.w + bd.y * uBridge.z;',
  '  float sdRec = max(abs(ba) - uBridgeDim.x, abs(bl) - uBridgeDim.y);',
  '  float contact = (1.0 - smoothstep(0.0, 0.50, abs(sdRec))) * smoothstep(0.40, 0.78, wN2 * 0.70 + n3 * 0.50);',
  '  float sdWheel = length(vW.xz - uWheel.xy) - uWheel.z;',
  '  contact = max(contact, (1.0 - smoothstep(0.0, 0.45, abs(sdWheel))) * smoothstep(0.40, 0.78, wN2 * 0.65 + n3 * 0.50));',
  '  col = mix(col, uFoam, clamp(ripple * 0.24 + foamEdge * 0.44 + contact * 0.60, 0.0, 0.88));',
  // 소프트 알파 페이드 — 물가 노이즈 곡선을 따라 0으로 스밈
  '  float a = smoothstep(-0.03, 0.32, ew) * uOpacity;',
  '  gl_FragColor = vec4(col, a);',
  '}'
].join('\n');

/** 시냇물 띠 지오메트리 — Catmull-Rom 중심선을 폭원으로 쓸고 지형 높이 + lift 에 앉힌다. uv.x=폭 0..1, uv.y=흐른 거리(m) */
function brookRibbonGeo(pts, width, lift, uvScale = 1) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5);
  const steps = Math.max(16, Math.round(curve.getLength() / 0.7));
  const sampled = curve.getSpacedPoints(steps);
  const positions = new Float32Array((steps + 1) * 2 * 3);
  const uvs = new Float32Array((steps + 1) * 2 * 2);
  const indices = [];
  let acc = 0;
  for (let i = 0; i <= steps; i++) {
    const p = sampled[i], p2 = sampled[Math.min(steps, i + 1)], p0 = sampled[Math.max(0, i - 1)];
    let tx = p2.x - p0.x, tz = p2.z - p0.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    if (i > 0) acc += Math.hypot(p.x - sampled[i - 1].x, p.z - sampled[i - 1].z);
    const t = i / steps;
    const taper = Math.min(smoothstep01(t / 0.05), smoothstep01((1 - t) / 0.05));
    const w = width * (0.5 + 0.5 * taper);
    const lx = p.x + nx * w / 2, lz = p.z + nz * w / 2;
    const rx = p.x - nx * w / 2, rz = p.z - nz * w / 2;
    const k = i * 6;
    positions[k] = lx; positions[k + 1] = getTerrainHeight(lx, lz) + lift; positions[k + 2] = lz;
    positions[k + 3] = rx; positions[k + 4] = getTerrainHeight(rx, rz) + lift; positions[k + 5] = rz;
    const ku = i * 4;
    // 2026-12-31 경계선 스무스 — 지오메트리가 원래 물폭보다 넓을 때(uvScale>1) uv.x 0/1 이 '원래 물가'를 가리키도록 밖을 마이너스로 확장한다.
    // 그러면 노이즈 알파 페더가 항상 지오메트리 안에서 0으로 스며 들어 직선 칼선이 생기지 않는다.
    uvs[ku] = 0.5 - 0.5 * uvScale; uvs[ku + 1] = acc; uvs[ku + 2] = 0.5 + 0.5 * uvScale; uvs[ku + 3] = acc;
    if (i < steps) {
      const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** 연못 원형 그리드 — uv.x = 반지름 비(0.5=중심 → 1=가장자리) 로 물 셰이더 가장자리 페더를 그대로 쓴다 */
function brookPondGeo(P, lift) {
  const RINGS = 6, SEG = 26;
  const POND_GEO = 1.3;   // 2026-12-31 경계선 스무스 — 원래 연못둘레 밖 30% 여분(노이즈 알파 페더가 지오메트리 안에서 0으로 사라지게)
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= RINGS; r++) {
    const rr = r / RINGS;
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * TAU;
      const x = P.x + Math.cos(a) * P.rx * POND_GEO * rr, z = P.z + Math.sin(a) * P.rz * POND_GEO * rr;
      pos.push(x, getTerrainHeight(x, z) + lift, z);
      uv.push(0.5 + 0.5 * rr * POND_GEO, a * rr * 3.0);
    }
  }
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) {
    const a = r * (SEG + 1) + s, b = a + SEG + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** 아치형 나무 다리 — 남쪽 길이 시냇물을 건너는 곳(0.15, 23.5), 완만한 아치 판자 + 난간 + 돌 교각 */
function buildBrookBridge(ctx, b) {
  const B = BROOK.bridge;
  // 2026-12-31 경계선 스무스 — 수면 높이(시냇물 중심 지형 + 리본 lift 0.085) 아래 기둥 하단이 젖은 목재로 어두워진다
  if (ctx.M.brookWetWood && ctx.M.brookWetWood.userData.wetUniform) ctx.M.brookWetWood.userData.wetUniform.value = getTerrainHeight(B.x, B.z) + 0.085;
  const sinR = Math.sin(B.ry), cosR = Math.cos(B.ry);
  const gyN = getTerrainHeight(B.x - sinR * B.span / 2, B.z - cosR * B.span / 2);
  const gyS = getTerrainHeight(B.x + sinR * B.span / 2, B.z + cosR * B.span / 2);
  const F = mFrame(B.x, 0, B.z, B.ry);
  const deckAt = (t) => lerp(gyN, gyS, t) + Math.sin(Math.PI * t) * B.rise + 0.11;
  const slopeAt = (t) => -Math.atan2((gyS - gyN) + B.rise * Math.PI * Math.cos(Math.PI * t), B.span);
  /* 판자 22장 */
  const nP = 22;
  for (let i = 0; i < nP; i++) {
    const t = (i + 0.5) / nP;
    b.add(i % 5 === 0 ? 'timberDark' : 'timber', boxGeo(B.width, 0.075, B.span / nP - 0.02), mMul(F, mM((i % 2 ? 0.03 : -0.03), deckAt(t), -B.span / 2 + t * B.span, slopeAt(t), 0, 0)));
  }
  /* 옆 아치 들보 2줄(8분할) + 난간 기둥·난간대 */
  const seg = 8;
  for (const sx of [-1, 1]) {
    const px = sx * (B.width / 2 - 0.1);
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg, t1 = (i + 1) / seg, tm = (t0 + t1) / 2;
      const z0 = -B.span / 2 + t0 * B.span, z1 = -B.span / 2 + t1 * B.span;
      const y0 = deckAt(t0) - 0.17, y1 = deckAt(t1) - 0.17;
      const len = Math.hypot(z1 - z0, y1 - y0);
      b.add('beam', bevelBoxGeo(0.16, 0.22, len + 0.06, 0.025), mMul(F, mM(px, (y0 + y1) / 2, tm * B.span - B.span / 2, -Math.atan2(y1 - y0, z1 - z0), 0, 0)));
      // 난간대(위 손잡이)
      const ry0 = deckAt(t0) + 0.98, ry1 = deckAt(t1) + 0.98;
      const rlen = Math.hypot(z1 - z0, ry1 - ry0);
      b.add('timber', bevelBoxGeo(0.1, 0.1, rlen + 0.05, 0.02), mMul(F, mM(px, (ry0 + ry1) / 2, tm * B.span - B.span / 2, -Math.atan2(ry1 - ry0, z1 - z0), 0, 0)));
      const my0 = deckAt(t0) + 0.52, my1 = deckAt(t1) + 0.52;
      b.add('beam', bevelBoxGeo(0.07, 0.07, rlen, 0.015), mMul(F, mM(px, (my0 + my1) / 2, tm * B.span - B.span / 2, -Math.atan2(my1 - my0, z1 - z0), 0, 0)));
    }
    for (const t of [0.03, 0.26, 0.5, 0.74, 0.97]) {
      const y = deckAt(t);
      b.add('brookWetWood', bevelBoxGeo(0.13, 1.16, 0.13, 0.022), mMul(F, mM(px, y + 0.52, -B.span / 2 + t * B.span)));
      b.add('beam', bevelBoxGeo(0.2, 0.12, 0.2, 0.02), mMul(F, mM(px, y + 1.11, -B.span / 2 + t * B.span)));
    }
  }
  /* 양 끝 돌 교각 + 디딤돌 */
  for (const sgn of [-1, 1]) {
    const ez = sgn * (B.span / 2 - 0.35);
    const ey = (sgn < 0 ? gyN : gyS) - 0.03;
    b.add('stoneDark', bevelBoxGeo(B.width + 0.7, 0.46, 1.1, 0.05), mMul(F, mM(0, ey - 0.05, ez)));
    b.add('stone', bevelBoxGeo(B.width + 0.35, 0.16, 0.62, 0.04), mMul(F, mM(0, ey + 0.22, ez + sgn * 0.72)));
  }
}

/** 물레방아 — 방앗간(강돌 기단 + 하프팀버 + 널지붕 + 문·창·등롱) + 회전하는 나무 물레방아 바퀴(물에 잠긴 아래·12 물두)
 *  바퀴는 월드 좌표 (12.6, hubY, 21.5) 의 회전 그룹 — 축은 Z(동서로 흐르는 시냇물과 평행한 바퀴면 XY) */
function buildWatermill(ctx) {
  const W = BROOK.watermill, WH = BROOK.waterwheel, M = ctx.M;
  const gy = getTerrainHeight(W.x, W.z);
  const grp = new THREE.Group();
  grp.name = 'Watermill';
  grp.position.set(W.x, gy - 0.02, W.z);
  grp.rotation.y = W.ry;
  ctx.scene.add(grp);
  const b = createBatch(M);
  const f0 = new THREE.Matrix4();
  const w = W.w, d = W.d, wallH = W.wallH, plinthH = 0.55;
  /* 기단 + 회벽 + 하프팀버 골조 4면 */
  b.add('stone', bevelBoxGeo(w + 0.32, plinthH + 0.44, d + 0.32, 0.055), mM(0, (plinthH - 0.44) / 2, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('stoneLight', bevelBoxGeo(0.42, plinthH + 0.1, 0.42, 0.05), mM(sx * (w / 2 + 0.1), plinthH / 2 - 0.02, sz * (d / 2 + 0.1)));
  b.add('plaster', boxGeo(w, wallH, d), mM(0, plinthH + wallH / 2, 0));
  frameHalfTimberWall(b, mFrame(0, plinthH + wallH / 2, d / 2 + 0.01, 0), { w: w + 0.04, h: wallH, studs: [-1.5, 1.5], braces: true });
  frameHalfTimberWall(b, mFrame(0, plinthH + wallH / 2, -d / 2 - 0.01, Math.PI), { w: w + 0.04, h: wallH, studs: [-1.2, 1.2], braces: true });
  frameHalfTimberWall(b, mFrame(w / 2 + 0.01, plinthH + wallH / 2, 0, Math.PI / 2), { w: d + 0.04, h: wallH, studs: [-0.8, 0.8], braces: true });
  frameHalfTimberWall(b, mFrame(-w / 2 - 0.01, plinthH + wallH / 2, 0, -Math.PI / 2), { w: d + 0.04, h: wallH, studs: [-0.8, 0.8], braces: true });
  /* 박공지붕 + 박공 삼각벽 */
  const roof = buildGableRoof(ctx, b, f0, { len: w + 0.96, span: d, wallTopY: plinthH + wallH, pitch: 0.72, ov: 0.58, strips: 4, matKey: 'shingle' });
  const rise = roof.ridgeY - (plinthH + wallH);
  for (const sx of [1, -1]) {
    b.add('timber', gableTriangleGeo(d / 2, plinthH + wallH, rise), mM(sx * (w / 2 + 0.005), 0, 0, 0, sx * Math.PI / 2, 0));
    const gx = sx * (w / 2 + 0.07);
    for (const zk of [-d * 0.24, 0, d * 0.24]) {
      const hk = (d / 2 - Math.abs(zk)) * Math.tan(0.72) - 0.05;
      if (hk > 0.2) b.add('beam', bevelBoxGeo(0.1, hk, 0.11, 0.016), mM(gx, plinthH + wallH + hk / 2, zk));
    }
  }
  /* 문(북쪽=마을 쪽) · 창 · 벽등 · 등롱 글로우 */
  addDoor(ctx, b, mFrame(-0.95, plinthH, d / 2 + 0.012, 0), { w: 0.9, h: 1.82, arch: true });
  addWindow(ctx, b, mFrame(1.0, plinthH + 1.36, d / 2 + 0.012, 0), { w: 0.86, h: 0.9, mat: 'windowB', flowerBox: false });
  addWindow(ctx, b, mFrame(w / 2 + 0.012, plinthH + 1.36, -0.2, Math.PI / 2), { w: 0.8, h: 0.86, mat: 'windowC' });
  const lanF = mFrame(0.25, plinthH + 1.66, d / 2 + 0.012, 0);
  addWallLantern(ctx, b, lanF, {});
  /* 축받침 + 밀 축(방앗간 남쪽 벽 → 바퀴 허브까지, 로컬 -Z) — 월드 +Z(남쪽) */
  const hubLocalY = WH.hubY + (getTerrainHeight(WH.x, WH.z) - (gy - 0.02));
  const axleLen = 1.95;
  b.add('log', cylGeo(0.13, 0.13, axleLen, 10), mM(0, hubLocalY, -d / 2 - axleLen / 2 + 0.05, Math.PI / 2, 0, 0));
  b.add('beam', bevelBoxGeo(0.26, 1.7, 0.26, 0.03), mM(0, hubLocalY - 0.5, -d / 2 - 1.35));
  /* 맷돌(그라인드스톤) 기대어 둔 돌 2장 + 자루 */
  b.add('stone', cylGeo(0.62, 0.62, 0.16, 18), mM(1.55, 0.62, d / 2 + 0.72, 0, 0, Math.PI / 2 - 0.24));
  b.add('stoneDark', cylGeo(0.58, 0.58, 0.15, 18), mM(2.05, 0.58, d / 2 + 0.66, 0, 0, Math.PI / 2 - 0.24));
  addSack(ctx, b, f0, -1.85, 0, d / 2 + 0.58, 0.8, 0.3);
  b.flush(grp, { name: 'watermill' });
  // 벽등 글로우
  addGlowSpriteLocal(ctx, grp, mMul(lanF, mM(0, 0.02, 0.48)), 1.3, 0xffb45c, 0.5);
  addFlameStacklessLight(ctx, grp, 0.25, plinthH + 1.7, d / 2 + 0.55, 0xffb45c, 8, 8.5);
  ctx.buildings.push(grp);
  ctx.watermill = grp;

  /* 물레방아 바퀴 — 회전 그룹(월드: 12.6, hubY, 21.5), 바퀴면 XY, 축 Z */
  const hubY = getTerrainHeight(WH.x, WH.z) + WH.hubY;
  const wheel = new THREE.Group();
  wheel.name = 'Waterwheel';
  wheel.position.set(WH.x, hubY, WH.z);
  ctx.scene.add(wheel);
  const wb = createBatch(M);
  const r = WH.r;
  for (const zz of [-0.46, 0.46]) {
    wb.add('timber', new THREE.TorusGeometry(r - 0.07, 0.075, 6, 24), mM(0, 0, zz));
    wb.add('timberDark', new THREE.TorusGeometry(r * 0.56, 0.05, 5, 20), mM(0, 0, zz));
    wb.add('iron', new THREE.TorusGeometry(r - 0.02, 0.022, 4, 24), mM(0, 0, zz));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + (zz > 0 ? 0.1 : 0.0);
      wb.add('beam', bevelBoxGeo(0.085, r - 0.16, 0.085, 0.015), mM(Math.cos(a) * (r / 2), Math.sin(a) * (r / 2), zz, 0, 0, a - Math.PI / 2));
    }
  }
  for (let k = 0; k < WH.paddles; k++) {
    const a = (k / WH.paddles) * TAU;
    wb.add('timber', bevelBoxGeo(0.56, 0.06, 0.98, 0.015), mM(Math.cos(a) * (r - 0.26), Math.sin(a) * (r - 0.26), 0, 0, 0, a));
    wb.add('beam', bevelBoxGeo(0.56, 0.05, 0.07, 0.012), mM(Math.cos(a) * (r - 0.26), Math.sin(a) * (r - 0.26), 0.46, 0, 0, a));
    wb.add('beam', bevelBoxGeo(0.56, 0.05, 0.07, 0.012), mM(Math.cos(a) * (r - 0.26), Math.sin(a) * (r - 0.26), -0.46, 0, 0, a));
  }
  wb.add('log', cylGeo(0.24, 0.27, 1.1, 12), mM(0, 0, 0.0, Math.PI / 2, 0, 0));
  wb.add('iron', new THREE.TorusGeometry(0.265, 0.035, 5, 14), mM(0, 0, 0.72));
  wb.flush(wheel, { name: 'waterwheel' });
  ctx.waterwheel = wheel;
}

function buildBrook(ctx) {
  const grp = new THREE.Group();
  grp.name = 'Brook';
  ctx.scene.add(grp);
  const T = ctx.T;
  /* 1) 물 셰이더 재질 — 노멀·UV 스크롤(흐름) · 프레넬 하늘 반사 · 태양 반짝임 · 여울 흰물결 */
  const waterMat = ctx.track(new THREE.ShaderMaterial({
    uniforms: {
      uTime: ctx.timeUniform,
      uFlow: { value: 0.95 },
      uOpacity: { value: 0.93 },
      uDeep: { value: new THREE.Color(0x154a5a) },
      uShallow: { value: new THREE.Color(0x4f9fa6) },
      uSky: { value: new THREE.Color(0xffd4a0) },
      uSunDir: { value: ctx.sunDir || new THREE.Vector3(0.5, 0.35, 0.66) },
      uFoam: { value: new THREE.Color(0xf6f1df) },
      uBridge: { value: new THREE.Vector4(BROOK.bridge.x, BROOK.bridge.z, Math.sin(BROOK.bridge.ry), Math.cos(BROOK.bridge.ry)) },
      uBridgeDim: { value: new THREE.Vector4(BROOK.bridge.span * 0.5 - 0.15, BROOK.bridge.width * 0.5 - 0.05, 0, 0) },
      uWheel: { value: new THREE.Vector3(BROOK.waterwheel.x, BROOK.waterwheel.z, BROOK.waterwheel.r * 0.66) }
    },
    vertexShader: GLSL_BROOK_VERT,
    fragmentShader: GLSL_BROOK_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  }));
  waterMat.name = 'brookWater';
  ctx.brookWaterMat = waterMat;

  /* 2) 물 띠(시냇물) + 연못 — 지형 높이 + 0.085 */
  const WATER_PAD = 1.8;   // 2026-12-31 경계선 스무스 — 수면 리본을 물리 폭보다 1.8m 넓게 깔고 가장자리는 노이즈 알파로만 스며 나오게
  const waterGeo = ctx.track(brookRibbonGeo(BROOK.pts, BROOK.width + WATER_PAD, 0.085, (BROOK.width + WATER_PAD) / BROOK.width));
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.name = 'BrookWater';
  water.renderOrder = 2;
  grp.add(water);
  const pondGeo = ctx.track(brookPondGeo(BROOK.pond, 0.085));
  const pond = new THREE.Mesh(pondGeo, waterMat);
  pond.name = 'BrookPond';
  pond.renderOrder = 2;
  grp.add(pond);

  /* 3) 물밑 자갈·모래 침대(어두운 흙 띠) — 물 가장자리 알파로 부드럽게 */
  const bedMat = ctx.track(new THREE.MeshStandardMaterial({
    map: T.dirt.map, normalMap: T.dirt.normalMap, roughnessMap: T.dirt.roughnessMap,
    alphaMap: T.ribbonAlpha, transparent: true, depthWrite: false, color: 0x56675a, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  }));
  bedMat.name = 'brookBed';
  applyDirtRibbonBlend(bedMat, { cacheKey: 'hometownBrookBedBlendV1', rut: false });
  const bedGeo = ctx.track(brookRibbonGeo(BROOK.pts, BROOK.width + 1.5, 0.045));
  const bed = new THREE.Mesh(bedGeo, bedMat);
  bed.name = 'BrookBed';
  bed.receiveShadow = true;
  bed.renderOrder = 1;
  grp.add(bed);

  /* 4) 냇가 강돌 — 2026-12-26 다크엔진 공식 각진 이끼 바위 풀(nature_darkengine.js) 6종 순환 인스턴싱
   *    구형 다면체 '거북이 등껍질' 강돌 폐기 → 물가 둘레 + 물속 여울돌 · 바닥 납작(fracture base) 지면 접지 */
  const rockPool = ctx.natureRockPool || (ensureNatureAssets(ctx), ctx.natureRockPool);
  const rng = mulberry32(0xb00c);
  const STONE_VARIANTS = Math.min(6, rockPool.count);
  const MAXS = 130;
  const stoneLists = Array.from({ length: STONE_VARIANTS }, () => []);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let si = 0;
  const curve = new THREE.CatmullRomCurve3(BROOK.pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5);
  const cLen = curve.getLength();
  const cSteps = Math.round(cLen / 1.35);
  const cSamples = curve.getSpacedPoints(cSteps);
  for (let i = 0; i <= cSteps && si < MAXS; i++) {
    const p = cSamples[i];
    const p2 = cSamples[Math.min(cSteps, i + 1)], p0 = cSamples[Math.max(0, i - 1)];
    let tx = p2.x - p0.x, tz = p2.z - p0.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    for (const side of [-1, 1]) {
      if (si >= MAXS) break;
      if (rng() < 0.16) continue;
      const off = side * (BROOK.width / 2 + 0.05 + rng() * 0.62);
      const x = p.x + nx * off + (rng() - 0.5) * 0.3, z = p.z + nz * off + (rng() - 0.5) * 0.3;
      if (Math.hypot(x - BROOK.bridge.x, z - BROOK.bridge.z) < 3.6) continue;   // 다리 교각 자리 비움
      if (Math.hypot(x - BROOK.waterwheel.x, z - BROOK.waterwheel.z) < 1.5) continue;
      const sc = 0.17 + rng() * 0.2;
      _e.set((rng() - 0.5) * 0.16, rng() * TAU, (rng() - 0.5) * 0.16, 'YXZ'); _q.setFromEuler(_e);
      _p.set(x, getTerrainHeight(x, z) - sc * 0.05, z); _s.set(sc * (0.95 + rng() * 0.5), sc * (0.78 + rng() * 0.34), sc * (0.95 + rng() * 0.45));
      _m.compose(_p, _q, _s);
      stoneLists[si % STONE_VARIANTS].push(_m.clone()); si++;
    }
    // 물속 여울돌 1개 꼴
    if (si < MAXS && rng() < 0.72) {
      const off = (rng() * 2 - 1) * (BROOK.width * 0.32);
      const x = p.x + nx * off + (rng() - 0.5) * 0.25, z = p.z + nz * off + (rng() - 0.5) * 0.25;
      if (Math.hypot(x - BROOK.bridge.x, z - BROOK.bridge.z) > 3.4 && Math.hypot(x - BROOK.waterwheel.x, z - BROOK.waterwheel.z) > 1.4 && !inBrookPond(x, z, -0.8)) {
        const sc = 0.1 + rng() * 0.12;
        _e.set((rng() - 0.5) * 0.14, rng() * TAU, (rng() - 0.5) * 0.14, 'YXZ'); _q.setFromEuler(_e);
        _p.set(x, getTerrainHeight(x, z) + 0.01, z); _s.set(sc * 1.1, sc * 0.95, sc * 1.0);
        _m.compose(_p, _q, _s);
        stoneLists[si % STONE_VARIANTS].push(_m.clone()); si++;
      }
    }
  }
  const stones = new THREE.Group();
  stones.name = 'BrookStones';
  let stoneMeshes = 0;
  for (let gi = 0; gi < STONE_VARIANTS; gi++) {
    const list = stoneLists[gi];
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(rockPool.geometries[gi], rockPool.material, list.length);
    im.name = 'BrookStone:' + gi;
    for (let k = 0; k < list.length; k++) im.setMatrixAt(k, list[k]);
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    im.userData.natureKind = 'brookRock'; im.userData.geoIndex = gi;
    stones.add(im); stoneMeshes++;
  }
  grp.add(stones);
  ctx.brookStones = { group: stones, count: si, meshes: stoneMeshes, geosUsed: STONE_VARIANTS, source: 'nature_rock_pool' };

  /* 5) 아치형 나무 다리 + 물레방아 방앗간 — 다른 세계 배치와 같은 배치로 합친다 */
  const b = createBatch(ctx.M);
  buildBrookBridge(ctx, b);
  b.flush(grp, { name: 'bridge' });
  buildWatermill(ctx);
  ctx.brook = grp;
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-26 확장 ③ 중세 조각 나무 간판 4종 — 단철 브래킷(소용돌이 곱슬) + 사슬 2줄 + 조각 문양 나무판
   · 여관(멧돼지 머리+맥주잔) · 대장간(망치+모루) · 잡화점(돈주머니+등불) · 촌장집(등불+두루마리)
   · 평소 떠 있는 아이콘 0개 — 5m 근접 시 sampleSignLabel() 이 1줄 라벨(Noto Serif KR)을 페이드인으로 돌려준다
   ═══════════════════════════════════════════════════════════════════════════ */
/** 간판 나무판 모양 4종(로컬 XY 평면 shape → 두께 X 방향 Extrude, 판면은 ±X 를 향한다) */
function signBoardShape(kind, hw = 0.42, hh = 0.47) {
  const s = new THREE.Shape();
  if (kind === 'arch') {
    s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh * 0.42);
    s.absarc(0, hh * 0.42, hw, 0, Math.PI, false);
    s.lineTo(-hw, -hh);
    return s;
  }
  if (kind === 'shield') {
    s.moveTo(-hw, hh); s.lineTo(hw, hh); s.lineTo(hw, -hh * 0.38);
    s.quadraticCurveTo(hw * 0.82, -hh * 0.86, 0, -hh);
    s.quadraticCurveTo(-hw * 0.82, -hh * 0.86, -hw, -hh * 0.38);
    s.lineTo(-hw, hh);
    return s;
  }
  if (kind === 'notch') {
    const c = 0.17;
    s.moveTo(-hw + c, -hh); s.lineTo(hw - c, -hh); s.lineTo(hw, -hh + c); s.lineTo(hw, hh - c); s.lineTo(hw - c, hh);
    s.lineTo(-hw + c, hh); s.lineTo(-hw, hh - c); s.lineTo(-hw, -hh + c); s.lineTo(-hw + c, -hh);
    return s;
  }
  // oval — 촌장집
  s.absellipse(0, 0, hw, hh, 0, TAU, false, 0);
  return s;
}

/** 조각 문양 — 판 양면(±X)에 같은 문양을 대칭으로 얹는다.
 *  emblemFrame 로컬: x=두께방향(앞면 +x → 판 바깥쪽), y=높이, z=판 폭 방향 */
function addSignEmblem(b, L, kind) {
  const faceX = 0.056;
  for (const side of [-1, 1]) {
    const E = (dx, y, dz, rx = 0, ry = 0, rz = 0) => mMul(L, mM(side * (faceX + dx), y, dz, rx, ry, rz));
    const X = (geo, mat, dx, y, dz, rx, ry, rz, sx = 1, sy = 1, sz = 1) => {
      const m = E(dx, y, dz, rx, ry, rz);
      if (sx !== 1 || sy !== 1 || sz !== 1) m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
      b.add(mat, geo, m);
    };
    if (kind === 'boarMug') {
      // 멧돼지 머리(왼쪽) — 얼굴·주둥이·엄니·귀·눈 + 옆에 맥주잔(거품)
      X(new THREE.SphereGeometry(0.15, 10, 8), 'woodCarved', 0.02, 0.08, -0.14, 0, 0, 0, 0.55, 1, 1.05);
      X(new THREE.CylinderGeometry(0.05, 0.065, 0.13, 10), 'woodCarved', 0.05, -0.01, -0.3, Math.PI / 2, 0, 0, 1, 1, 0.9);
      for (const s of [-1, 1]) {
        X(new THREE.ConeGeometry(0.03, 0.11, 6), 'woodCarved', 0.04, 0.06, -0.34 + s * 0.055, 0, 0, s * 0.6);
        X(new THREE.ConeGeometry(0.055, 0.12, 6), 'woodCarved', 0.02, 0.22, -0.2 + s * 0.09, 0, 0, -s * 0.5);
        X(new THREE.SphereGeometry(0.018, 6, 5), 'ink', 0.055, 0.13, -0.2 + s * 0.06);
      }
      // 맥주잔(오른쪽) — 나무잔·손잡이·거품
      X(new THREE.CylinderGeometry(0.085, 0.075, 0.22, 10), 'woodCarved', 0.04, -0.06, 0.2);
      X(new THREE.TorusGeometry(0.06, 0.02, 5, 10), 'woodCarved', 0.04, -0.05, 0.31, 0, 0, 0);
      for (const [fy, fs] of [[0.075, 0.065], [0.11, 0.05], [0.14, 0.035]]) X(new THREE.SphereGeometry(fs, 8, 6), 'strawDark', 0.02, fy, 0.2 + (fy - 0.1) * 0.3);
      X(new THREE.TorusGeometry(0.085, 0.014, 4, 10), 'brass', 0.06, -0.06, 0.2, Math.PI / 2, 0, 0);
    } else if (kind === 'hammerAnvil') {
      // 모루(아래) — 받침·몸체·뿔 + 망치(위, 대각)
      X(new THREE.BoxGeometry(0.05, 0.1, 0.3), 'woodCarved', 0.03, -0.28, 0);
      X(new THREE.BoxGeometry(0.05, 0.12, 0.2), 'woodCarved', 0.03, -0.19, 0);
      X(new THREE.BoxGeometry(0.06, 0.08, 0.42), 'woodCarved', 0.03, -0.1, 0);
      X(new THREE.ConeGeometry(0.055, 0.18, 8), 'woodCarved', 0.03, -0.1, 0.28, Math.PI / 2, 0, 0);
      X(new THREE.BoxGeometry(0.045, 0.42, 0.06), 'woodCarved', 0.04, 0.1, -0.08, 0, 0.78, 0);
      X(new THREE.BoxGeometry(0.07, 0.15, 0.22), 'brass', 0.055, 0.25, 0.06, 0, 0.78, 0);
      X(new THREE.BoxGeometry(0.05, 0.1, 0.2), 'woodCarved', 0.04, 0.02, 0.13, 0, -0.7, 0);
    } else if (kind === 'pouchLantern') {
      // 돈주머니(왼쪽) + 동전 3 + 등불(오른쪽)
      X(new THREE.SphereGeometry(0.16, 10, 8), 'woodCarved', 0.03, -0.1, -0.17, 0, 0, 0, 0.55, 1.05, 1);
      X(new THREE.CylinderGeometry(0.06, 0.1, 0.1, 8), 'woodCarved', 0.03, 0.08, -0.17);
      X(new THREE.TorusGeometry(0.062, 0.018, 5, 10), 'brass', 0.04, 0.09, -0.17, Math.PI / 2, 0, 0);
      for (const [cx, cyy] of [[-0.3, -0.3], [-0.18, -0.34], [-0.06, -0.3]]) X(new THREE.CylinderGeometry(0.045, 0.045, 0.022, 10), 'brass', 0.05, cyy, cx, 0, 0, Math.PI / 2);
      X(new THREE.BoxGeometry(0.06, 0.2, 0.15), 'lanternGlass', 0.04, -0.08, 0.2);
      X(new THREE.ConeGeometry(0.12, 0.09, 4), 'ironDark', 0.05, 0.07, 0.2, 0, Math.PI / 4, 0);
      X(new THREE.BoxGeometry(0.07, 0.035, 0.17), 'ironDark', 0.05, -0.2, 0.2);
      X(new THREE.TorusGeometry(0.06, 0.015, 4, 10), 'ironDark', 0.05, 0.15, 0.2);
      for (const s of [-1, 1]) X(new THREE.BoxGeometry(0.06, 0.22, 0.022), 'ironDark', 0.05, -0.08, 0.2 + s * 0.075);
    } else {
      // 촌장집 — 등불(왼쪽) + 두루마리(오른쪽, 붉은 봉랍)
      X(new THREE.BoxGeometry(0.06, 0.2, 0.14), 'lanternGlass', 0.04, 0.05, -0.2);
      X(new THREE.ConeGeometry(0.11, 0.085, 4), 'ironDark', 0.05, 0.19, -0.2, 0, Math.PI / 4, 0);
      X(new THREE.BoxGeometry(0.07, 0.035, 0.16), 'ironDark', 0.05, -0.07, -0.2);
      X(new THREE.TorusGeometry(0.055, 0.015, 4, 10), 'ironDark', 0.05, 0.27, -0.2);
      X(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8), 'parchment', 0.045, 0.02, 0.2, 0, 0, Math.PI / 2);
      X(new THREE.CylinderGeometry(0.045, 0.045, 0.33, 8), 'woodCarved', 0.035, 0.02, 0.2, 0, 0, Math.PI / 2);
      X(new THREE.BoxGeometry(0.03, 0.26, 0.2), 'parchment', 0.05, -0.02, 0.21);
      X(new THREE.SphereGeometry(0.036, 6, 5), 'clothRed', 0.075, -0.12, 0.24);
    }
  }
}

/** 조각 나무 간판 1종 — wallFrame(벽면 로컬: x=벽을 따라, y=높이, z=벽 바깥) 에 부착.
 *  시안(village-wooden-signs-concept.png)처럼 단철 브래킷 팔이 벽을 따라 옆으로 뻗고, 사슬 2줄에 매단
 *  나무판이 벽 바깥(+Z)을 향해 문 앞에서 정면으로 읽힌다. 문양은 앞뒤 양면 조각. */
function addCarvedWoodenSign(ctx, group, b, frame, kind) {
  const def = WOODEN_SIGN_DEFS.find((d) => d.key === kind) || WOODEN_SIGN_DEFS[0];
  const hw = def.hw || 0.42, hh = def.hh || 0.47, armLen = def.armLen || 0.92;
  const F = frame;
  const yTop = 0;
  const cx = armLen - hw - 0.07;                // 나무판 중심 x(브래킷 팔 끝에 맞춤)
  const boardZ = 0.14;
  const topExtent = def.shape === 'arch' ? hh * 0.42 + hw : hh;   // 판 윗변 높이(중심 기준)
  const boardTopY = yTop - 0.27;
  const boardCY = boardTopY - topExtent;

  /* 1) 단철 브래킷 — 벽 접시판·볼트 + 수평 팔(벽을 따라) + 대각 버팀대 + 소용돌이 곱슬 3 + 끝 고리 */
  b.add('ironDark', bevelBoxGeo(0.2, 0.74, 0.07, 0.02), mMul(F, mM(0, yTop - 0.22, 0.035)));
  for (const dy of [-0.54, -0.02]) b.add('ironDark', new THREE.SphereGeometry(0.03, 6, 5), mMul(F, mM(0, yTop + dy, 0.078)));
  b.add('iron', bevelBoxGeo(armLen, 0.062, 0.06, 0.014), mMul(F, mM(armLen / 2, yTop, 0.075)));
  {
    const bx0 = 0.05, by0 = yTop - 0.56, bx1 = armLen * 0.66, by1 = yTop - 0.03;
    const bl = Math.hypot(bx1 - bx0, by1 - by0);
    b.add('iron', bevelBoxGeo(bl, 0.045, 0.05, 0.012), mMul(F, mM((bx0 + bx1) / 2, (by0 + by1) / 2, 0.075, 0, 0, Math.atan2(by1 - by0, bx1 - bx0))));
  }
  b.add('iron', new THREE.TorusGeometry(0.115, 0.02, 5, 14, Math.PI * 1.45), mMul(F, mM(0.24, yTop - 0.19, 0.075, 0, 0, 0.6)));
  b.add('iron', new THREE.TorusGeometry(0.125, 0.02, 5, 14, Math.PI * 1.45), mMul(F, mM(armLen * 0.44, yTop + 0.14, 0.075, 0, 0, 0.35)));
  b.add('iron', new THREE.TorusGeometry(0.085, 0.018, 5, 12, Math.PI * 1.4), mMul(F, mM(armLen - 0.28, yTop + 0.11, 0.075, 0, 0, -0.5)));
  b.add('iron', new THREE.TorusGeometry(0.07, 0.02, 5, 12, Math.PI * 1.3), mMul(F, mM(armLen - 0.02, yTop - 0.05, 0.075, 0, 0, 2.5)));
  b.add('iron', new THREE.SphereGeometry(0.04, 8, 6), mMul(F, mM(armLen + 0.03, yTop + 0.02, 0.075)));

  /* 2) 나무판 — shape 를 XY 평면에 두고 Z 로 0.085 두께 압출(앞면 +Z 가 벽 바깥) */
  const shape = signBoardShape(def.shape, hw, hh);
  const boardGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.014, bevelSegments: 1, steps: 1, curveSegments: 12 });
  boardGeo.translate(0, 0, -0.0425);
  {
    const uv = boardGeo.attributes.uv;
    if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.4, uv.getY(i) * 1.4);
  }
  b.add('timberDark', boardGeo, mMul(F, mM(cx, boardCY, boardZ)));
  // 철띠(위·아래) + 모서리 징 + 청동 곱슬 장식
  for (const sy of [-1, 1]) {
    b.add('ironDark', bevelBoxGeo(hw * 1.94, 0.055, 0.118, 0.014), mMul(F, mM(cx, boardCY + sy * (hh - 0.06), boardZ)));
    for (const s of [-1, 1]) {
      b.add('ironDark', new THREE.SphereGeometry(0.026, 6, 5), mMul(F, mM(cx + s * hw * 0.82, boardCY + sy * (hh - 0.06), boardZ + 0.065)));
      b.add('ironDark', new THREE.SphereGeometry(0.026, 6, 5), mMul(F, mM(cx + s * hw * 0.82, boardCY + sy * (hh - 0.06), boardZ - 0.065)));
      b.add('brass', new THREE.TorusGeometry(0.06, 0.013, 4, 8, Math.PI / 2), mMul(F, mM(cx + s * (hw - 0.12), boardCY + sy * (hh - 0.16), boardZ + 0.058, 0, 0, sy > 0 ? (s > 0 ? Math.PI : Math.PI / 2) : (s > 0 ? -Math.PI / 2 : 0))));
    }
  }
  // 사슬 고리 4~5개 × 2줄 — 브래킷 팔(y=yTop) → 나무판 윗변(사슬 위치의 판 윤곽)
  const hullAtChain = def.shape === 'arch' ? hh * 0.42 + Math.sqrt(Math.max(0, hw * hw - (0.58 * hw) * (0.58 * hw))) : hh;
  const chainBottom = boardCY + hullAtChain;
  const linkSpan = (yTop - 0.02) - (chainBottom + 0.03);
  const nLinks = Math.max(2, Math.round(linkSpan / 0.075));
  for (const s of [-1, 1]) {
    const chx = cx + s * hw * 0.58;
    for (let i = 0; i < nLinks; i++) {
      const ly = yTop - 0.02 - (i + 0.5) * (linkSpan / nLinks);
      b.add('iron', new THREE.TorusGeometry(0.042, 0.013, 4, 8), mMul(F, mM(chx, ly, boardZ, 0, i % 2 ? Math.PI / 2 : 0, 0)));
    }
    b.add('iron', new THREE.TorusGeometry(0.03, 0.012, 4, 8), mMul(F, mM(chx, chainBottom + 0.018, boardZ, 0, 0, 0)));
  }
  /* 3) 조각 문양 양면 — x=두께(x_emb→판 +Z), z=판 폭(z_emb→판 -X) 이 되게 RotY(-π/2) 프레임 */
  const emblemFrame = mMul(F, mM(cx, boardCY, boardZ, 0, -Math.PI / 2, 0));
  addSignEmblem(b, emblemFrame, def.emblem);
  return def;
}

/* ═══════════════════════════════════════════════════════════════════════════
   2026-12-26 확장 ④ 생활 소품 — 빨랫줄(바람 흔들림) · 나무 게시판(서브퀘/현상수배 종이) · 오크통 · 장작 · 돌 벤치
   ═══════════════════════════════════════════════════════════════════════════ */
/** 게시판 종이 글씨(브라우저 캔버스, 헤드리스 null) — 양피지 바탕 + 먹글씨 */
function makeNoticeTexture(title, lines) {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    const w = 256, h = 320; c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#e6d3a4'; g.fillRect(0, 0, w, h);
    const rng = mulberry32(hashSeed(title) ^ 0x9a17);
    g.globalAlpha = 0.10;
    for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? '#b99c66' : '#fff2d0'; g.fillRect(rng() * w, rng() * h, 14 + rng() * 40, 3 + rng() * 5); }
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(70,42,18,0.65)'; g.lineWidth = 3; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#2a1a0c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 38px "Noto Serif KR","Nanum Myeongjo",Georgia,serif';
    g.fillText(title, w / 2, 62);
    g.fillRect(w * 0.16, 92, w * 0.68, 3);
    g.font = '600 24px "Noto Serif KR","Nanum Myeongjo",Georgia,serif';
    for (let i = 0; i < lines.length; i++) g.fillText(lines[i], w / 2, 138 + i * 38);
    g.fillStyle = '#8e2a1e'; g.beginPath(); g.arc(w - 46, h - 44, 17, 0, TAU); g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    return tex;
  } catch (e) { return null; }
}
/** 한 점 → 한 점 잡아 주는 각도 프레임(밧줄·막대 세그먼트용) */
function segMatrix(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1e-3;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  m.setPosition((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return { m, len };
}

function buildVillageLife(ctx) {
  const M = ctx.M, T = ctx.T;
  const grp = new THREE.Group();
  grp.name = 'VillageLife';
  ctx.scene.add(grp);
  const b = createBatch(M);

  /* 1) 빨랫줄 3개 — 나무 기둥 2 + 처진 밧줄(현수곡선) + 바람에 흔들리는 빨래 InstancedMesh */
  const laundryGeo = ctx.track((() => {
    const g = new THREE.PlaneGeometry(0.46, 0.66);
    g.translate(0, -0.33, 0);         // 윗변이 밧줄에 매달린다(로컬 y=0)
    return g;
  })());
  const laundryMat = ctx.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
  laundryMat.name = 'laundry';
  laundryMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = ctx.timeUniform;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
      '#include <begin_vertex>',
      'vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
      'float wcl = clamp(1.0 - uv.y, 0.0, 1.0);',
      'float sw = sin(uTime * 2.3 + wpos.x * 0.8 + wpos.z * 0.7) * 0.12 + sin(uTime * 3.9 + wpos.z * 1.6) * 0.045;',
      'transformed.x += sw * wcl * (0.45 + 0.55 * wcl);',
      'transformed.z += sw * 0.55 * wcl;'
    ].join('\n'));
  };
  ctx.laundryMat = laundryMat;
  const palette = [0x9c3b2e, 0x3d5680, 0xd9c9a4, 0x4d6b47, 0x6a4c74, 0xc9a45c, 0xb5643a, 0x7f8f6b];
  const totalCloths = VILLAGE_LIFE.clotheslines.reduce((s, c) => s + c.cloths, 0);
  const laundry = new THREE.InstancedMesh(laundryGeo, laundryMat, totalCloths);
  laundry.name = 'Laundry';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const rng = mulberry32(0x1a0d);
  let li = 0;
  for (const cl of VILLAGE_LIFE.clotheslines) {
    const [ax, az] = cl.a, [bx, bz] = cl.b;
    const ay = getTerrainHeight(ax, az), by = getTerrainHeight(bx, bz);
    // 기둥 2개 + 돌 밑동 + 가로대
    for (const [px, pz, py] of [[ax, az, ay], [bx, bz, by]]) {
      b.add('beam', bevelBoxGeo(0.15, cl.h + 0.2, 0.15, 0.025), mM(px, py + (cl.h + 0.2) / 2 - 0.2, pz));
      b.add('stoneDark', bevelBoxGeo(0.36, 0.2, 0.36, 0.04), mM(px, py + 0.08, pz));
      b.add('beam', bevelBoxGeo(0.5, 0.08, 0.08, 0.015), mM(px, py + cl.h - 0.16, pz));
    }
    // 처진 밧줄 — 현수곡선 14분할
    const topA = ay + cl.h, topB = by + cl.h;
    const N = 14;
    let prev = [ax, topA, az];
    for (let k = 1; k <= N; k++) {
      const t = k / N;
      const x = lerp(ax, bx, t), z = lerp(az, bz, t);
      const y = lerp(topA, topB, t) - cl.sag * 4 * t * (1 - t);
      const sg = segMatrix(prev[0], prev[1], prev[2], x, y, z);
      b.add('rope', cylGeo(0.022, 0.022, sg.len, 5), sg.m);
      prev = [x, y, z];
    }
    // 빨래 — 밧줄 현수곡선을 따라 매달린다
    const lineRy = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
    for (let k = 0; k < cl.cloths; k++) {
      const t = (k + 0.7) / (cl.cloths + 0.4);
      const x = lerp(ax, bx, t), z = lerp(az, bz, t);
      const y = lerp(topA, topB, t) - cl.sag * 4 * t * (1 - t) - 0.015;
      _e.set(0, lineRy + (rng() - 0.5) * 0.25, 0); _q.setFromEuler(_e);
      _p.set(x, y, z);
      const cw = 0.75 + rng() * 0.55, chh = 0.82 + rng() * 0.5;
      _s.set(cw, chh, 1);
      _m.compose(_p, _q, _s);
      laundry.setMatrixAt(li, _m);
      _c.set(palette[(li * 3 + k) % palette.length]);
      laundry.setColorAt(li, _c);
      li++;
    }
  }
  laundry.count = li;
  laundry.castShadow = true; laundry.receiveShadow = false; laundry.frustumCulled = false;
  laundry.instanceMatrix.needsUpdate = true;
  if (laundry.instanceColor) laundry.instanceColor.needsUpdate = true;
  grp.add(laundry);
  ctx.laundry = laundry;

  /* 2) 나무 게시판 — 기둥 2 + 판 + 작은 널 지붕 + 양피지 공고문(서브퀘·현상수배) + 압정 */
  const NB = VILLAGE_LIFE.noticeBoard;
  const ngy = getTerrainHeight(NB.x, NB.z);
  const nF = mFrame(NB.x, ngy, NB.z, NB.ry);
  for (const sx of [-1, 1]) {
    b.add('beam', bevelBoxGeo(0.14, 2.3, 0.14, 0.022), mMul(nF, mM(sx * (NB.w / 2 - 0.09), 1.15, 0)));
    b.add('stoneDark', bevelBoxGeo(0.32, 0.16, 0.32, 0.035), mMul(nF, mM(sx * (NB.w / 2 - 0.09), 0.06, 0)));
  }
  b.add('timber', boxGeo(NB.w, NB.h, 0.07), mMul(nF, mM(0, 1.36, 0.06)));
  b.add('beam', bevelBoxGeo(NB.w + 0.12, 0.11, 0.12, 0.02), mMul(nF, mM(0, 1.36 + NB.h / 2 + 0.03, 0.06)));
  b.add('beam', bevelBoxGeo(NB.w + 0.12, 0.11, 0.12, 0.02), mMul(nF, mM(0, 1.36 - NB.h / 2 - 0.03, 0.06)));
  // 널 지붕(맞배)— 판 위 작은 처마
  for (const s of [-1, 1]) b.add('shingle', boxGeo(NB.w + 0.5, 0.05, 0.42), mMul(nF, mM(0, 2.2, 0.05 + s * 0.16, s * 0.5, 0, 0)));
  b.add('timberDark', bevelBoxGeo(NB.w + 0.55, 0.08, 0.1, 0.02), mMul(nF, mM(0, 2.31, 0.05)));
  // 양피지 공고문 5장 — 판 앞면(z=0.105)에 살짝 기울여
  const papers = [
    { x: -0.62, y: 1.68, w: 0.42, h: 0.52, r: -0.05, title: '현상수배', lines: ['잿빛 늑대', '포상 30 은화'] },
    { x: -0.16, y: 1.6, w: 0.38, h: 0.46, r: 0.035, title: '모집', lines: ['대장간 견습', '브란의 화덕'] },
    { x: 0.28, y: 1.7, w: 0.4, h: 0.5, r: -0.03, title: '광장의 여신', lines: ['초코에게 기도', '등불의 축복'] },
    { x: 0.68, y: 1.62, w: 0.36, h: 0.44, r: 0.06, title: '정찰', lines: ['동쪽 초원', '정찰대장 주의'] },
    { x: -0.36, y: 1.2, w: 0.5, h: 0.3, r: 0.02, title: '수확 일손', lines: ['서쪽 밀밭'] }
  ];
  for (let i = 0; i < papers.length; i++) {
    const p = papers[i];
    const tex = makeNoticeTexture(p.title, p.lines);
    if (tex) {
      ctx.track(tex);
      const pm = ctx.track(new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.92, metalness: 0 }));
      pm.userData.tile = 1;
      const pg = ctx.track(new THREE.PlaneGeometry(p.w, p.h));
      const mesh = new THREE.Mesh(pg, pm);
      const pos = new THREE.Vector3(p.x, p.y, 0.102).applyMatrix4(nF);
      mesh.position.copy(pos);
      mesh.quaternion.setFromRotationMatrix(mMul(nF, mM(0, 0, 0, 0, 0, p.r)));
      mesh.name = 'noticePaper:' + p.title;
      mesh.castShadow = false; mesh.receiveShadow = true;
      grp.add(mesh);
    } else {
      b.add('parchment', boxGeo(p.w, p.h, 0.012), mMul(nF, mM(p.x, p.y, 0.101, 0, 0, p.r)));
    }
    b.add('brass', new THREE.SphereGeometry(0.022, 6, 5), mMul(nF, mM(p.x, p.y + p.h / 2 - 0.04, 0.115)));
  }
  ctx.noticeBoard = { x: NB.x, z: NB.z };

  /* 3) 돌 벤치 2개 */
  for (const sb of VILLAGE_LIFE.stoneBenches) {
    const gy = getTerrainHeight(sb.x, sb.z);
    const F = mFrame(sb.x, gy, sb.z, sb.ry);
    b.add('stoneLight', bevelBoxGeo(sb.len, 0.15, 0.5, 0.04), mMul(F, mM(0, 0.45, 0)));
    for (const s of [-1, 1]) b.add('stone', bevelBoxGeo(0.26, 0.42, 0.44, 0.035), mMul(F, mM(s * (sb.len / 2 - 0.24), 0.21, 0)));
    if (sb.x > 0) addSack(ctx, b, F, sb.len / 2 - 0.36, 0.52, 0.02, 0.55, 0.4);   // 광장 쪽 벤치엔 자루 하나
  }

  /* 4) 오크통 3 + 장작 더미 2 — 건물 충돌체 안쪽(발치)에 놓아 새 충돌체 없이도 막힌다 */
  addBarrel(ctx, b, null, -9.9, -4.6, 0.72, 0.9, { water: true });
  addBarrel(ctx, b, null, -10.5, -5.2, 0.66, 0.84);
  addBarrel(ctx, b, null, -6.3, 1.6, 0.62, 0.8);
  addBarrel(ctx, b, null, -9.2, 8.4, 0.64, 0.82);
  // 장작 더미 — 여관 앞 오른쪽(로컬 좌표) · 남쪽 민가 옆
  const woodStack = (cx, cz, ry) => {
    const gy = getTerrainHeight(cx, cz);
    const F = mFrame(cx, gy, cz, ry);
    for (let col = 0; col < 4; col++) {
      const zc = -0.28 + col * 0.185;
      const rows = 5 - (col % 2);
      for (let r = 0; r < rows; r++) {
        const rr = 0.062 + ((col + r) % 3) * 0.006;
        b.add('bark', cylGeo(rr, rr, 0.78 + ((col * 3 + r) % 4) * 0.03, 7), mMul(F, mM(0, 0.08 + r * 0.14, zc, 0, (col * 3 + r) * 0.7, Math.PI / 2)));
      }
    }
    for (const zc of [-0.36, 0.32]) b.add('beam', bevelBoxGeo(0.08, 0.85, 0.08, 0.015), mMul(F, mM(0, 0.42, zc)));
  };
  woodStack(-3.55, -8.62, 0.725);        // 여관 앞 오른쪽(문에서 동쪽 옆)
  woodStack(-4.69, 9.30, 2.84 + Math.PI / 2);   // 남쪽 민가 서쪽 옆
  woodStack(-21.6, 13.6, 0.15);          // 오두막 문 앞 왼쪽(장작 보강)

  b.flush(grp, { name: 'life' });
  ctx.life = grp;
  ctx.villageLife = { clotheslines: VILLAGE_LIFE.clotheslines.length, noticeBoard: true, benches: VILLAGE_LIFE.stoneBenches.length, laundry: li };
}

/* ═══════════════════════════════════════════════════════════════════════════
   마을 조립 — 건물 정의표(여관·잡화점·민가 2채) + 오두막·대장간·노점·우물·모닥불·울타리·세계 소품
   ═══════════════════════════════════════════════════════════════════════════ */
function buildVillage(ctx) {
  addExtraMaterials(ctx);
  const M = ctx.M;
  const T = LAYOUT.tavern, S = LAYOUT.store, CN = LAYOUT.cottageNorth, CS = LAYOUT.cottageSouth;

  /* 1) 아버지의 오두막 · 대장간 */
  buildCabin(ctx);
  buildSmithy(ctx);

  /* 2) 여관 「잿빛 멧돼지」 — 2층 제티 하프팀버 */
  buildHalfTimberHouse(ctx, {
    name: 'Inn', x: T.x, z: T.z, ry: T.ry, w: T.w, d: T.d, floors: 2, wallH: 2.55, upperH: 2.2, jetty: 0.26, pitch: 0.7,
    doorX: 0.0, doorW: 1.04, doorH: 2.04, frontStuds: [-1.0, 1.08, -3.45, 3.5], upperStuds: [-1.6, 1.65],
    windows: [
      { face: 'front', x: -2.35, y: 0.05, w: 1.05, h: 1.12, mat: 'windowB', flowerBox: true },
      { face: 'front', x: 2.45, y: 0.05, w: 1.0, h: 1.08, mat: 'windowC' },
      { face: 'front', upper: true, x: -2.8, y: 0.05, w: 0.95, h: 1.0, mat: 'window' },
      { face: 'front', upper: true, x: 0.0, y: 0.05, w: 0.95, h: 1.0, mat: 'windowB', flowerBox: true },
      { face: 'front', upper: true, x: 2.8, y: 0.05, w: 0.95, h: 1.0, mat: 'window' },
      { face: 'right', z: -1.1, y: 0.1, w: 0.9, h: 1.0, mat: 'windowB' },
      { face: 'left', z: 0.9, y: 0.1, w: 0.9, h: 1.0, mat: 'windowC' }
    ],
    carvedSign: 'tavern',
    chimney: { x: -2.7, z: -0.4 }, chimneyExtra: 1.15, smokeCount: 30, smokeSpan: 5.2, seed: 41,
    barrels: [{ x: -3.65, z: 3.4, d: 0.72, h: 0.9 }, { x: -4.3, z: 3.2, d: 0.66, h: 0.82 }, { x: 3.95, z: 3.35, d: 0.7, h: 0.88 }],
    crates: [{ x: -3.05, z: 3.4, w: 0.62, h: 0.56, d: 0.6, ry: 0.2 }, { x: -3.1, z: 3.5, y: 0.56, w: 0.5, h: 0.46, d: 0.5, ry: -0.3 }],
    bench: [{ x: 2.7, z: 3.55, len: 1.6, y: 0.46 }]
  });

  /* 3) 잡화점 「만물상」 — 1층 + 다락 박공 */
  buildHalfTimberHouse(ctx, {
    name: 'GeneralStore', x: S.x, z: S.z, ry: S.ry, w: S.w, d: S.d, floors: 1, wallH: 2.5, pitch: 0.75,
    doorX: 0.0, doorW: 0.94, doorH: 1.98, frontStuds: [-2.06, 1.95],
    windows: [
      { face: 'front', x: -1.45, y: 0.06, w: 0.95, h: 1.0, mat: 'windowB', flowerBox: true },
      { face: 'front', x: 1.38, y: 0.06, w: 0.88, h: 0.95, mat: 'windowC' },
      { face: 'right', z: 0.35, y: 0.06, w: 0.85, h: 0.95, mat: 'window' }
    ],
    carvedSign: 'store',
    chimney: { x: 1.65, z: -0.3 }, chimneyExtra: 1.0, smokeCount: 22, seed: 51,
    barrels: [{ x: -2.12, z: 2.55, d: 0.62, h: 0.8 }], crates: [{ x: 2.25, z: 2.5, w: 0.56, h: 0.5, d: 0.56, ry: 0.4 }]
  });

  /* 4) 민가 2채 */
  buildHalfTimberHouse(ctx, {
    name: 'CottageNorth', x: CN.x, z: CN.z, ry: CN.ry, w: CN.w, d: CN.d, floors: 1, wallH: 2.4, pitch: 0.77,
    carvedSign: 'chief',
    doorX: 0.06, doorW: 0.9, doorH: 1.95, frontStuds: [-2.0, 1.95],
    windows: [
      { face: 'front', x: -1.3, y: 0.08, w: 0.85, h: 0.92, mat: 'window' },
      { face: 'front', x: 1.28, y: 0.08, w: 0.85, h: 0.92, mat: 'windowB', shutters: true },
      { face: 'right', z: -0.2, y: 0.08, w: 0.8, h: 0.9, mat: 'windowC' }
    ],
    chimney: { x: -1.65, z: -0.25 }, chimneyExtra: 0.95, smokeCount: 20, seed: 61,
    barrels: [{ x: 1.95, z: 2.4, d: 0.6, h: 0.8 }]
  });
  buildHalfTimberHouse(ctx, {
    name: 'CottageSouth', x: CS.x, z: CS.z, ry: CS.ry, w: CS.w, d: CS.d, floors: 1, wallH: 2.4, pitch: 0.77,
    doorX: 0.0, doorW: 0.9, doorH: 1.95, frontStuds: [-1.95, 1.95],
    windows: [
      { face: 'front', x: -1.28, y: 0.08, w: 0.85, h: 0.92, mat: 'windowB', flowerBox: true },
      { face: 'front', x: 1.3, y: 0.08, w: 0.85, h: 0.92, mat: 'window' },
      { face: 'left', z: 0.1, y: 0.08, w: 0.8, h: 0.9, mat: 'windowC' }
    ],
    chimney: { x: 1.55, z: -0.3 }, chimneyExtra: 0.95, smokeCount: 20, seed: 71,
    bench: [{ x: -1.8, z: 2.5, len: 1.4, y: 0.46 }]
  });

  /* 5) 잡화점 노점 · 우물 · 모닥불 */
  buildStoreStall(ctx);
  buildWell(ctx);
  buildCampfire(ctx);

  /* 6) 세계 소품(울타리·채마밭·통나무 의자·디딤돌·장작) — identity 프레임 */
  const wb = createBatch(M);
  // 오두막 길 양옆 울타리
  addFenceRun(ctx, wb, [[-20.0, 14.35], [-17.6, 11.15], [-15.0, 8.15], [-12.4, 5.55]]);
  addFenceRun(ctx, wb, [[-19.65, 17.65], [-17.0, 14.65], [-14.4, 11.5], [-11.8, 8.65]]);
  // 오두막 채마밭(남쪽 마당) + 울타리
  addGardenPlot(ctx, wb, -22.6, 21.0, 2.6, 1.5, 0.08);
  addFenceRun(ctx, wb, [[-24.2, 20.0], [-21.0, 20.0], [-21.0, 22.15], [-24.2, 22.15], [-24.2, 20.3]], { h: 0.86, step: 1.1 });
  // 오두막 문 앞 → 흙길 디딤돌
  addFlagstone(ctx, wb, null, -20.2, 16.0, 0.95, 0.55, 0.1);
  addFlagstone(ctx, wb, null, -19.4, 15.5, 0.85, 0.5, -0.25);
  // 잡화점 채마밭 + 울타리
  addGardenPlot(ctx, wb, 16.9, 10.4, 2.8, 1.8, -0.1);
  addFenceRun(ctx, wb, [[15.1, 9.0], [18.7, 9.15], [18.95, 11.85], [15.35, 11.75], [15.1, 9.3]], { h: 0.86, step: 1.15 });
  // 광장 가장자리 화단 울타리 2곳
  addFenceRun(ctx, wb, [[-9.6, 5.0], [-10.9, 3.4], [-10.7, 1.0], [-9.3, -0.8]], { h: 0.8, step: 1.2 });
  addGardenPlot(ctx, wb, -11.7, 2.3, 1.7, 1.9, 0.2);
  // 모닥불 둘레 통나무 의자 2개
  wb.add('log', cylGeo(0.19, 0.21, 1.7, 12), mM(-1.0, 0.22, 2.05, 0, 0.5, Math.PI / 2));
  wb.add('log', cylGeo(0.19, 0.21, 1.7, 12), mM(3.35, 0.22, 2.25, 0, -0.82, Math.PI / 2));
  for (const sx of [-0.55, 0.55]) wb.add('stone', bevelBoxGeo(0.34, 0.16, 0.4, 0.03), mM(-1.0 + sx * Math.cos(0.5), 0.09, 2.05 - sx * Math.sin(0.5), 0, 0.5, 0));
  // 광장 남쪽 입구 디딤돌
  addFlagstone(ctx, wb, null, -3.0, 8.9, 1.0, 0.6, 0.2);
  addFlagstone(ctx, wb, null, 3.4, 8.55, 1.0, 0.6, -0.15);
  // 오두막 → 광장 흙길 디딤돌(곡선을 따라) · 동쪽 사냥길 입구 디딤돌
  const stepStones = [[-19.3, 15.2, 0.95, 0.6, 0.3], [-17.7, 13.5, 0.9, 0.55, -0.4], [-15.6, 11.2, 0.95, 0.6, 0.2], [-13.5, 8.8, 0.9, 0.55, -0.3], [-11.2, 6.2, 0.92, 0.58, 0.15], [-9.3, 4.0, 0.88, 0.55, -0.3], [9.9, 1.55, 0.95, 0.6, 0.25], [12.6, 1.9, 0.9, 0.56, -0.2], [15.8, 2.1, 0.92, 0.58, 0.3]];
  for (const s of stepStones) addFlagstone(ctx, wb, null, s[0], s[1], s[2], s[3], s[4]);
  // 우물 옆 물통 받침 돌
  wb.add('stone', bevelBoxGeo(0.7, 0.12, 0.7, 0.03), mM(-3.9, 0.09, 1.9, 0, 0.4, 0));
  const worldGroup = new THREE.Group(); worldGroup.name = 'WorldProps';
  wb.flush(worldGroup, { name: 'world' });
  ctx.scene.add(worldGroup);
  ctx.worldGroup = worldGroup;

  /* 7) 세계 GLB 슬롯 — 가로등 6 · 표지판 · 수레 (월드 좌표, 지형 높이 접지) */
  for (let i = 0; i < LAYOUT.lamps.length; i++) {
    const L = LAYOUT.lamps[i];
    ctx.glbSlots.push({
      key: 'lampPost', parent: worldGroup, world: true, x: L.x, y: getTerrainHeight(L.x, L.z) + 0.02, z: L.z, ry: L.ry,
      targetHeight: 3.15, tint: 0.85, roughness: 0.7, metalness: 0.35,
      glow: { y: 2.86, size: 1.35, color: 0xffb050, opacity: 0.4 },
      light: i < 3 ? { color: 0xffc070, intensity: 9, distance: 9.5 } : null
    });
  }
  ctx.glbSlots.push({ key: 'signpost', parent: worldGroup, world: true, x: LAYOUT.signpost.x, y: getTerrainHeight(LAYOUT.signpost.x, LAYOUT.signpost.z) + 0.02, z: LAYOUT.signpost.z, ry: LAYOUT.signpost.ry, targetHeight: 2.12, tint: 0.92, roughness: 0.85, metalness: 0.0 });
  ctx.glbSlots.push({ key: 'woodenCart', parent: worldGroup, world: true, x: LAYOUT.cart.x, y: getTerrainHeight(LAYOUT.cart.x, LAYOUT.cart.z) + 0.02, z: LAYOUT.cart.z, ry: LAYOUT.cart.ry, targetHeight: 1.38, tint: 0.88, roughness: 0.85, metalness: 0.0 });

  /* 8) 관목 · 바위 */
  buildBushesAndRocks(ctx);

  /* 9) 마을 외곽 통나무 목책·문·동쪽 망루 — 플레이어 통행은 막지 않고 안전지대(VILLAGE_SAFE_ZONE)만 몬스터를 막는다 */
  buildPalisade(ctx);

  /* 10) 마을 뒤 외곽 구릉의 소나무 군락 + 덤불 + 이끼 바위(InstancedMesh) — 민둥산 0% */
  buildHillVegetation(ctx);

  /* 11) 2026-12-26 확장 — 서쪽 농장·밀밭·풍차 / 남쪽 시냇물·아치 다리·물레방아 / 생활 소품(빨랫줄·게시판·돌 벤치·통·장작) */
  buildFarm(ctx);
  buildBrook(ctx);
  buildVillageLife(ctx);

  /* 12) 시야 반투명 오클루더 — 카메라와 주인공 사이를 가리는 건물·지붕·풍차·물레방아 (2026-12-26 "나무나 건물이 가려지면 투명화") */
  registerHometownOccluders(ctx);
}

/* ═══════════════════════════════════════════════════════════════════════════
   시야 반투명 오클루더 — 건물·지붕·풍차·물레방아 그룹마다 재질을 클론해 따로 페이드한다
   (PR #781 던전 v2 updateOcclusionFade 패턴 그대로: opacity 0.22 · fade += (target-fade)*0.26 · depthWrite 는 fade>0.85)
   · InstancedMesh(아덴 참나무·소나무 41그루, 구릉 소나무 60+)는 개별 인스턴스 투명이 불가해
     이 오클루더에 넣지 않는다 — 건물·지붕·구조물만 확실히 페이드하고, 나무 한계는 결과에 솔직히 보고.
   ═══════════════════════════════════════════════════════════════════════════ */
export const OCCLUDER_GROUPS = Object.freeze([
  Object.freeze({ id: 'inn', name: 'Inn', label: '여관 「잿빛 멧돼지」' }),
  Object.freeze({ id: 'shop', name: 'GeneralStore', label: '잡화점 「만물상」' }),
  Object.freeze({ id: 'chief', name: 'CottageNorth', label: '촌장집(민가 북)' }),
  Object.freeze({ id: 'cottage', name: 'CottageSouth', label: '민가(남)' }),
  Object.freeze({ id: 'cabin', name: 'FatherCabin', label: '아버지의 오두막' }),
  Object.freeze({ id: 'smithy', name: 'Blacksmith', label: '대장간 「브란의 화덕」' }),
  Object.freeze({ id: 'stall', name: 'StoreStall', label: '잡화점 노점' }),
  Object.freeze({ id: 'windmill', name: 'Windmill', label: '서쪽 풍차' }),
  Object.freeze({ id: 'watermill', name: 'Watermill', label: '물레방아 방앗간' })
]);
export const OCCLUSION_FADE_OPACITY = 0.22;
function registerHometownOccluders(ctx) {
  const occluders = [];
  const cloned = [];
  try { ctx.scene.updateMatrixWorld(true); } catch (e) { /* noop */ }
  for (let gi = 0; gi < OCCLUDER_GROUPS.length; gi++) {
    const def = OCCLUDER_GROUPS[gi];
    const group = ctx.scene.getObjectByName(def.name);
    if (!group) continue;
    const meshes = [], mats = [], map = new Map();
    group.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      const m = o.material;
      if (!m || !m.isMeshStandardMaterial) return;      // 불꽃·연기 셰이더(ShaderMaterial)·스프라이트는 제외
      let cm = map.get(m);
      if (!cm) {
        cm = m.clone();
        cm.name = (m.name || 'mat') + '__occ_' + def.id;
        cm.transparent = false; cm.depthWrite = true; cm.opacity = 1;
        if (cm.userData) cm.userData.occluderClone = def.id;
        map.set(m, cm); mats.push(cm); cloned.push(cm);
      }
      o.material = cm;
      meshes.push(o);
    });
    if (!meshes.length || !mats.length) continue;
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateWorldMatrix(true, false);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
      box.union(tmp);
    }
    const sph = new THREE.Sphere(); box.getBoundingSphere(sph);
    occluders.push({ id: def.id, kind: 'building', label: def.label, meshes, mats, fade: 1, blocked: false, sphere: { cx: sph.center.x, cy: sph.center.y, cz: sph.center.z, r: sph.radius } });
  }
  for (let i = 0; i < cloned.length; i++) ctx.track(cloned[i]);
  ctx.occluders = occluders;
  ctx.occluderState = { occluded: [], occludedCount: 0, fades: {} };
  /* #46 (2026-12-28) — 나무 오클루더(수관·줄기 전체 메쉬 반투명) 별도 목록 — 기존 건물 9개 계약은 그대로 유지 */
  ctx.treeOccluders = ctx.treeOccluders || [];
  ctx.treeFadeMats = ctx.treeFadeMats || new Map();
  ctx.treeOccluderState = { blocked: [], fades: {}, anyFaded: false };
  ctx.treeOccluderError = null;
  try { registerScatterTreeOccluders(ctx); } catch (e) { ctx.treeOccluderError = String((e && e.message) || e); }
  return occluders;
}

/* ═══════════════════════════════════════════════════════════════════════════
   #46 (2026-12-28) — 나무 전체 반투명(수관·줄기 메쉬를 통째로 opacity 0.26)
   · 아덴 실사 나무(ArdenTrees) · 구릉 자연 산포(HillNatureNorth/South)는 수종별 InstancedMesh 라 인스턴스별 재질 분리가 안 된다.
     → 인스턴스마다 aFade 속성을 심고, 수종 재질 셰이더에서 알파테스트 컷아웃 모양은 그대로 둔 채
       출력 알파만 vOccFade 로 덮는다(잎 모양 유지 · 나무 1그루 전체가 균일하게 반투명).
   · 카메라→주인공 선분이 그 나무 수관 구(sphere)를 지나면 0.26 으로 스르륵 페이드, 벗어나면 1.0 복귀.
   · 캐릭터 주변만 동그랗게 뚫는 화면 마스크/컷아웃은 쓰지 않는다.
   ═══════════════════════════════════════════════════════════════════════════ */
export const TREE_OCCLUSION_FADE_OPACITY = 0.26;
const TREE_LABEL = { pine: '소나무', oak: '참나무', birch: '자작나무', willow: '버드나무', dead: '고사목' };
function patchOccFadeMaterial(mat) {
  if (!mat || (mat.userData && mat.userData.__occFadePatched)) return;
  mat.userData = mat.userData || {};
  mat.userData.__occFadePatched = true;
  const orig = mat.onBeforeCompile;
  mat.onBeforeCompile = function (sh, renderer) {
    if (typeof orig === 'function') { try { orig.call(mat, sh, renderer); } catch (e) { /* noop */ } }
    if (sh.vertexShader.indexOf('aFade') < 0) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vOccFade;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vOccFade = 1.0;\n  #ifdef USE_INSTANCING\n    vOccFade = aFade;\n  #endif');
    }
    if (sh.fragmentShader.indexOf('vOccFade') < 0) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vOccFade;')
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n  diffuseColor.a = (vOccFade >= 0.999) ? 1.0 : vOccFade;');
    }
  };
  const prevKey = mat.customProgramCacheKey;
  mat.customProgramCacheKey = function () { return (typeof prevKey === 'function' ? prevKey.call(mat) : 'mat') + '|occFadeV1'; };
  mat.needsUpdate = true;
}
function ensureOccFadeAttr(ctx, mesh) {
  let geo = mesh.geometry;
  if (!geo.userData || !geo.userData.__occFadeGeo) {
    geo = geo.clone();
    geo.userData = Object.assign({}, geo.userData || {}, { __occFadeGeo: true });
    mesh.geometry = geo; ctx.track(geo);
  }
  let attr = geo.getAttribute('aFade');
  if (!attr) {
    attr = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count).fill(1), 1);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', attr);
  }
  return attr;
}
function registerTreeFadeMaterial(ctx, mat, oc) {
  if (!mat) return;
  patchOccFadeMaterial(mat);
  let rec = ctx.treeFadeMats.get(mat);
  if (!rec) { rec = { mat, ocs: [], faded: false }; ctx.treeFadeMats.set(mat, rec); }
  if (rec.ocs.indexOf(oc) < 0) rec.ocs.push(oc);
}
function _applyTreeFade(oc, f) {
  oc.fade = f;
  for (let i = 0; i < oc.fadeRefs.length; i++) {
    const r = oc.fadeRefs[i];
    if (Math.abs(r.attr.array[r.index] - f) > 0.0004) { r.attr.array[r.index] = f; r.attr.needsUpdate = true; }
  }
}
function updateTreeFadeMaterials(ctx) {
  if (!ctx.treeFadeMats) return;
  ctx.treeFadeMats.forEach((rec) => {
    let any = false;
    for (let i = 0; i < rec.ocs.length; i++) { if (rec.ocs[i].fade < 0.995) { any = true; break; } }
    if (rec.faded !== any) { rec.faded = any; rec.mat.transparent = any; /* depthWrite=true 유지 — 같은 메쉬 안 인스턴스깰 앞뒤 순서 보존 */ }
  });
}
/** 구릉 자연 산포(소나무·참나무·자작나무·버드나무·고사목) — 나무 1그루 = 수관 구(sphere) + 인스턴스 인덱스 */
function registerScatterTreeOccluders(ctx) {
  const scatters = ctx.natureScatters || [];
  let added = 0;
  for (let si = 0; si < scatters.length; si++) {
    const sc = scatters[si];
    const meshes = sc.meshes || [];
    const refsByKey = {};
    for (let mi = 0; mi < meshes.length; mi++) {
      const m = meshes[mi];
      if (!m.isInstancedMesh || !m.userData || m.userData.natureKind !== 'tree') continue;
      const sp = m.userData.species, tier = m.userData.tier || 'near';
      const part = /:trunk$/.test(m.name || '') ? 'trunk' : 'foliage';
      const key = sp + '|' + tier;
      const rec = refsByKey[key] || (refsByKey[key] = {});
      rec[part] = { mesh: m, attr: ensureOccFadeAttr(ctx, m) };
    }
    const trees = (sc.instances && sc.instances.trees) || [];
    const counts = {};
    for (let ti = 0; ti < trees.length; ti++) {
      const t = trees[ti];
      const key = t.species + '|' + (t.far ? 'far' : 'near');
      const idx = counts[key] == null ? 0 : counts[key]; counts[key] = idx + 1;
      const refs = refsByKey[key];
      if (!refs || !refs.foliage) continue;
      const spMeta = ctx.natureLibrary && ctx.natureLibrary.species ? ctx.natureLibrary.species[t.species] : null;
      const crownR = (spMeta && spMeta.meta && spMeta.meta.crownRadius) || 2.4;
      const sca = t.scale || 1, h = t.height || (spMeta ? spMeta.height : 6);
      const name = sc.group && sc.group.name ? sc.group.name : ('scatter' + si);
      const oc = { id: 'tree:' + name + ':' + ti, kind: 'tree', species: t.species, label: TREE_LABEL[t.species] || t.species || '나무', fade: 1, blocked: false,
        sphere: { cx: t.x, cy: (t.y || 0) + h * 0.58, cz: t.z, r: crownR * sca * 0.95 }, fadeRefs: [{ attr: refs.foliage.attr, index: idx }] };
      if (refs.trunk) oc.fadeRefs.push({ attr: refs.trunk.attr, index: idx });
      registerTreeFadeMaterial(ctx, refs.foliage.mesh.material, oc);
      if (refs.trunk) registerTreeFadeMaterial(ctx, refs.trunk.mesh.material, oc);
      ctx.treeOccluders.push(oc); added++;
    }
  }
  return added;
}
/** 아덴 실사 나무 41그루 — 잎 인스턴스 목록을 가장 가까운 나무(LAYOUT.trees)별로 묶어 나무 1그루 단위로 페이드 */
function registerArdenTreeOccluders(ctx) {
  const set = ctx.trees;
  if (!set || !set.group) return 0;
  if (set.group.userData.__occTreesRegistered) return 0;
  set.group.userData.__occTreesRegistered = true;
  const leafMeshes = [];
  set.group.traverse((o) => { if (o.isInstancedMesh && o.userData && o.userData.ardenInstances) leafMeshes.push(o); });
  if (!leafMeshes.length) return 0;
  const defs = LAYOUT.trees;
  const clusters = defs.map(() => []);
  for (let mi = 0; mi < leafMeshes.length; mi++) {
    const m = leafMeshes[mi];
    const sp = (m.name || '').indexOf('pine') >= 0 ? 'pine' : 'oak';
    const attr = ensureOccFadeAttr(ctx, m);
    const list = m.userData.ardenInstances;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      let best = -1, bd = Infinity;
      for (let di = 0; di < defs.length; di++) {
        const d = defs[di]; if (d.species !== sp) continue;
        const dd = (it.px - d.x) * (it.px - d.x) + (it.pz - d.z) * (it.pz - d.z);
        if (dd < bd) { bd = dd; best = di; }
      }
      if (best >= 0) clusters[best].push({ attr, index: i, px: it.px, py: it.py, pz: it.pz, mesh: m });
    }
  }
  let added = 0;
  for (let di = 0; di < clusters.length; di++) {
    const cl = clusters[di]; if (!cl.length) continue;
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < cl.length; k++) { cx += cl[k].px; cy += cl[k].py; cz += cl[k].pz; }
    cx /= cl.length; cy /= cl.length; cz /= cl.length;
    let r = 0;
    for (let k = 0; k < cl.length; k++) { const dd = Math.hypot(cl[k].px - cx, cl[k].py - cy, cl[k].pz - cz); if (dd > r) r = dd; }
    r += 1.4;
    const def = defs[di];
    const oc = { id: 'tree:arden:' + di, kind: 'tree', species: def.species, label: '아덴 ' + (TREE_LABEL[def.species] || '나무'), fade: 1, blocked: false,
      sphere: { cx, cy, cz, r }, fadeRefs: [] };
    const seenMats = new Set();
    for (let k = 0; k < cl.length; k++) {
      oc.fadeRefs.push({ attr: cl[k].attr, index: cl[k].index });
      const mat = cl[k].mesh.material;
      if (mat && !seenMats.has(mat)) { seenMats.add(mat); registerTreeFadeMaterial(ctx, mat, oc); }
    }
    ctx.treeOccluders.push(oc); added++;
  }
  return added;
}

/** GLB 슬롯에 딸린 가로등 글로우·점광 — GLB 배치 직후 호출 */
function attachSlotLights(ctx) {
  for (const slot of ctx.glbSlots) {
    if (!slot.placed) continue;
    if (slot.glow) {
      const s = addGlowSpritePatch(ctx, slot.parent, slot.x, (slot.y || 0) + slot.glow.y, slot.z, slot.glow.size, slot.glow.color, slot.glow.opacity);
      slot.glowSprite = s;
    }
    if (slot.light) {
      const pl = new THREE.PointLight(slot.light.color, slot.light.intensity, slot.light.distance, 1.9);
      pl.position.set(slot.x, (slot.y || 0) + 2.75, slot.z);
      slot.parent.add(pl);
      ctx.lights.push({ light: pl, base: slot.light.intensity, speed: 8.6, phase: slot.x * 1.7 + slot.z });
    }
  }
}
function addGlowSpritePatch(ctx, parent, x, y, z, size, color, opacity) {
  const key = color + ':' + opacity;
  let mat = ctx.glowMats.get(key);
  if (!mat) {
    mat = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    mat.userData.baseOpacity = opacity;
    ctx.glowMats.set(key, mat);
  }
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z); s.scale.set(size, size, 1); s.renderOrder = 3;
  parent.add(s);
  return s;
}

/* ═══════════════════════════════════════════════════════════════════════════
   createHometown3D — 메인 컨트롤러(씬 조립 · 궤도 카메라 프리셋 · 루프 · 수명주기)
   ═══════════════════════════════════════════════════════════════════════════ */
export function createHometown3D(opts = {}) {
  const container = opts.container || null;
  const headless = !container || typeof window === 'undefined';
  const quality = opts.quality === 'low' ? 'low' : 'high';
  const reducedMotion = opts.reducedMotion === true;
  const loadGLB = opts.loadGLB !== false && !headless;
  const manualLoop = opts.manualLoop === true || headless;
  // 게임 카메라 연동 모드 — 궤도 카메라 보간을 건너뛰고, 호출측이 getCamera() 포즈를 직접 맞춰 update(dt) 를 부른다
  const externalCamera = opts.externalCamera === true;
  // opts.shadows === false 면 그림자 패스 생략(약한 기기·소프트웨어 렌더 QA용)
  const shadows = opts.shadows !== false;
  // opts.renderScale — 내부 해상도 배율(0.25~1, 기본 1). 소프트웨어 렌더 QA·저사양에서 픽셀 부담을 덜고 CSS 로 확대 표시
  const renderScale = (Number.isFinite(+opts.renderScale) && +opts.renderScale > 0) ? Math.min(1, Math.max(0.25, +opts.renderScale)) : 1;

  const registry = [];
  const factory = createPBRFactory(registry);
  const T = buildTextures(factory);
  const M = buildMaterials(T);

  const ctx = {
    headless, quality, reducedMotion, loadGLB, externalCamera, shadows, disposed: false, T, M,
    scene: new THREE.Scene(),
    _live: [], flameStacks: [], moteMats: [], lights: [], glowMats: new Map(),
    glbSlots: [], glbStatus: {}, glbMats: new Set(), glbGeos: new Set(), buildings: [], woodenSigns: {},
    /* 2026-12-26 마을 NPC 3종 .glb (PR #801) — glbSlots(11) 와 별도 목록 · 플레이어 근접 말풍선용 playerPos */
    npcs: [], npcStatus: {}, npcDone: false, playerPos: null, npcProbe: null,
    /* 2026-12-28 #66 일반 주민 5명 — 로컬 순회 + 말풍선 대사 (AI 0) */
    residents: [], residentStatus: {}, residentDone: false,
    signProbe: { x: NaN, z: NaN, active: false, ring: null, sample: null },
    pointScale: 600, timeUniform: { value: 0 },
    assetBase: (() => { try { return new URL('../../', import.meta.url).href; } catch (e) { return './'; } })(),
    track(o) { this._live.push(o); return o; }
  };
  for (const k of Object.keys(M)) ctx.track(M[k]);

  /* 1) 하늘·조명 → 지형 → 길 → 광장 → 마을(오두막·대장간·여관·잡화점·민가·노점·우물·모닥불·울타리) → 풀 → 파수견 */
  buildSkyAndLights(ctx);
  buildFarHills(ctx);
  buildFarMountains(ctx);
  buildTerrain(ctx);
  buildPaths(ctx);
  buildPlaza(ctx);
  buildVillage(ctx);
  buildGrassTufts(ctx);
  buildDog(ctx);

  /* 2) 궤도 카메라 리그 — 프리셋(전체 조감 · 아버지 오두막 · 마을 광장 · 대장간 + 확장 4시점) + 자유 회전·확대 */
  const preset0 = VIEW_PRESET_IDS.includes(opts.preset) ? opts.preset : 'overview';
  const cam = { preset: preset0, theta: 0, phi: 0, dist: 20, fov: 42, tx: 0, ty: 0, tz: 0, gTheta: 0, gPhi: 0, gDist: 20, gFov: 42, gx: 0, gy: 0, gz: 0 };
  function applyPreset(id, instant) {
    const p = ALL_VIEW_PRESETS[id];
    if (!p) return false;
    cam.preset = id;
    cam.gTheta = p.theta; cam.gPhi = p.phi; cam.gDist = p.dist; cam.gFov = p.fov;
    cam.gx = p.target[0]; cam.gy = p.target[1]; cam.gz = p.target[2];
    if (instant) {
      cam.theta = cam.gTheta; cam.phi = cam.gPhi; cam.dist = cam.gDist; cam.fov = cam.gFov;
      cam.tx = cam.gx; cam.ty = cam.gy; cam.tz = cam.gz;
    }
    return true;
  }
  applyPreset(preset0, true);

  const camera = new THREE.PerspectiveCamera(cam.fov, 16 / 9, 0.1, 620);
  camera.name = 'HometownCamera';
  ctx.camera = camera;

  let renderer = null;
  if (!headless) {
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.36;
      renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.className = 'hometown-canvas';
      renderer.domElement.setAttribute('aria-label', '아버지의 오두막과 작은 고향 마을 3D 화면');
      container.appendChild(renderer.domElement);
    } catch (e) { ctx.renderError = String((e && e.message) || e); renderer = null; }
    // 컨텍스트 생성이 조용히 실패(null 렌더러)한 경우도 오류로 남긴다 — 빈 화면을 '준비 완료'로 보고하지 않는다
    if (!renderer && !ctx.renderError) ctx.renderError = 'webgl-renderer-unavailable';
  }
  ctx.renderer = renderer;

  function updateCamera(dt) {
    if (externalCamera) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 2.8);
    cam.theta += (cam.gTheta - cam.theta) * k;
    cam.phi += (cam.gPhi - cam.phi) * k;
    cam.dist += (cam.gDist - cam.dist) * k;
    cam.fov += (cam.gFov - cam.fov) * k;
    cam.tx += (cam.gx - cam.tx) * k;
    cam.ty += (cam.gy - cam.ty) * k;
    cam.tz += (cam.gz - cam.tz) * k;
    const cp = Math.cos(cam.phi), sp = Math.sin(cam.phi);
    camera.position.set(
      cam.tx + cam.dist * cp * Math.sin(cam.theta),
      Math.max(0.5, cam.ty + cam.dist * sp),
      cam.tz + cam.dist * cp * Math.cos(cam.theta)
    );
    camera.lookAt(cam.tx, cam.ty, cam.tz);
    if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  }
  updateCamera(1);

  function resize() {
    if (!renderer) return;
    const w = container.clientWidth || window.innerWidth || 1280;
    const h = container.clientHeight || window.innerHeight || 720;
    const pr = Math.min(window.devicePixelRatio || 1, opts.pixelRatioCap || 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(Math.max(1, Math.round(w * renderScale)), Math.max(1, Math.round(h * renderScale)), false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    ctx.pointScale = (h * renderScale) * pr * 0.5 / Math.tan((camera.fov * Math.PI / 180) / 2);
    for (let i = 0; i < ctx.moteMats.length; i++) ctx.moteMats[i].uniforms.uPixelScale.value = ctx.pointScale;
  }

  /* ── 시야 반투명 페이드(updateOcclusionFade) — 던전 v2 패턴(PR #781) 그대로 ── */
  const OCC_FADE = OCCLUSION_FADE_OPACITY;
  const _occRc = new THREE.Raycaster();
  const _occO = new THREE.Vector3(), _occB = new THREE.Vector3(), _occD = new THREE.Vector3();
  function _occMeshVisible(m) { let o = m; while (o) { if (o.visible === false) return false; o = o.parent; } return true; }
  function _occSegPointDist2(ax, ay, az, bx, by, bz, px, py, pz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const l2 = dx * dx + dy * dy + dz * dz;
    let t = l2 > 1e-12 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l2 : 0;
    t = clamp(t, 0, 1);
    const qx = ax + dx * t, qy = ay + dy * t, qz = az + dz * t;
    return (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
  }
  function _applyOccluderFade(oc, f) {
    oc.fade = f;
    const transparent = f < 0.999, dw = f > 0.85;
    for (let i = 0; i < oc.mats.length; i++) {
      const m = oc.mats[i];
      m.opacity = f; m.transparent = transparent; m.depthWrite = dw;
    }
  }
  /** updateOcclusionFade(cameraPos, playerPos) — 카메라→주인공 사이를 가리는 건물·지붕을 반투명(0.22)으로 스르륵 페이드, 벗어나면 1.0 복귀 */
  function updateOcclusionFade(cameraPos, playerPos) {
    /* 2026-12-26 — NPC 3종 근접 말풍선 거리 체크용 플레이어 XZ 기록(같은 호출 인자) */
    if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) ctx.playerPos = { x: playerPos.x, z: playerPos.z };
    const ocs = ctx.occluders || [];
    const os = ctx.occluderState;
    if (ctx.disposed) return { occluded: [], count: 0, opacity: OCC_FADE, anyFaded: false, fades: {} };
    const camOk = cameraPos && Number.isFinite(cameraPos.x) && Number.isFinite(cameraPos.y) && Number.isFinite(cameraPos.z);
    const plOk = playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.y) && Number.isFinite(playerPos.z);
    const hitIds = new Set();
    if (camOk && plOk && ocs.length) {
      _occO.set(cameraPos.x, cameraPos.y, cameraPos.z);
      _occB.set(playerPos.x, playerPos.y, playerPos.z);
      _occD.subVectors(_occB, _occO);
      const dist = _occD.length();
      if (dist > 0.06) {
        _occD.divideScalar(dist);
        _occRc.set(_occO, _occD);
        _occRc.near = 0.02;
        _occRc.far = Math.max(0.02, dist - 0.22);
        for (let i = 0; i < ocs.length; i++) {
          const oc = ocs[i];
          if (oc.sphere) {
            const d2 = _occSegPointDist2(_occO.x, _occO.y, _occO.z, _occB.x, _occB.y, _occB.z, oc.sphere.cx, oc.sphere.cy, oc.sphere.cz);
            const rr = oc.sphere.r + 0.05;
            if (d2 > rr * rr) continue;
          }
          let vis = false;
          for (let k = 0; k < oc.meshes.length; k++) { if (_occMeshVisible(oc.meshes[k])) { vis = true; break; } }
          if (!vis) continue;
          const hits = _occRc.intersectObjects(oc.meshes, false);
          if (hits && hits.length) hitIds.add(oc.id);
        }
      }
    }
    /* #46 — 나무 오클루더: 카메라→주인공 선분이 수관 구(sphere)를 지나면 그 나무 1그루만 페이드 */
    const tocs = ctx.treeOccluders || [];
    if (camOk && plOk && tocs.length) {
      _occO.set(cameraPos.x, cameraPos.y, cameraPos.z);
      _occB.set(playerPos.x, playerPos.y, playerPos.z);
      for (let i = 0; i < tocs.length; i++) {
        const oc = tocs[i];
        const sp = oc.sphere;
        const d2 = _occSegPointDist2(_occO.x, _occO.y, _occO.z, _occB.x, _occB.y, _occB.z, sp.cx, sp.cy, sp.cz);
        const rr = sp.r + 0.05;
        if (d2 <= rr * rr) hitIds.add(oc.id);
      }
    }
    const blocked = [], fades = {};
    let anyFaded = false;
    for (let i = 0; i < ocs.length; i++) {
      const oc = ocs[i];
      const isBlocked = hitIds.has(oc.id);
      const target = isBlocked ? OCC_FADE : 1;
      let f = oc.fade + (target - oc.fade) * 0.26;
      if (Math.abs(f - target) < 0.004) f = target;
      if (f !== oc.fade) _applyOccluderFade(oc, f);
      oc.blocked = isBlocked;
      if (isBlocked) blocked.push(oc.id);
      if (oc.fade < 0.9) anyFaded = true;
      fades[oc.id] = +oc.fade.toFixed(3);
    }
    os.occluded = blocked; os.occludedCount = blocked.length; os.fades = fades;
    /* #46 — 나무 페이드(0.26) · 인스턴스 aFade 갱신 + 수종 재질 transparent 토글 */
    const tBlocked = [], tFades = {};
    let tAny = false;
    for (let i = 0; i < tocs.length; i++) {
      const oc = tocs[i];
      const isBlocked = hitIds.has(oc.id);
      const target = isBlocked ? TREE_OCCLUSION_FADE_OPACITY : 1;
      let f = oc.fade + (target - oc.fade) * 0.26;
      if (Math.abs(f - target) < 0.004) f = target;
      if (f !== oc.fade) _applyTreeFade(oc, f);
      oc.blocked = isBlocked;
      if (isBlocked) tBlocked.push(oc.id);
      if (oc.fade < 0.9) tAny = true;
      tFades[oc.id] = +oc.fade.toFixed(3);
    }
    ctx.treeOccluderState = { blocked: tBlocked, fades: tFades, anyFaded: tAny };
    updateTreeFadeMaterials(ctx);
    return { occluded: blocked, count: blocked.length, opacity: OCC_FADE, anyFaded, fades,
      treeBlocked: tBlocked.slice(), treeCount: tocs.length, treeFades: tFades, treeOpacity: TREE_OCCLUSION_FADE_OPACITY, anyTreeFaded: tAny };
  }
  function getOcclusionState() {
    const ocs = ctx.occluders || [];
    const os = ctx.occluderState;
    const tocs = ctx.treeOccluders || [];
    const tos = ctx.treeOccluderState || { blocked: [], fades: {}, anyFaded: false };
    return {
      ids: ocs.map((o) => o.id), labels: ocs.map((o) => o.label), kinds: ocs.map((o) => o.kind),
      blocked: os.occluded.slice(), fades: Object.assign({}, os.fades),
      opacity: OCC_FADE, occluderCount: ocs.length, anyFaded: (os.occludedCount || 0) > 0 || Object.values(os.fades).some((v) => v < 0.9),
      /* #46 — 나무 오클루더 계약(건물 9개와 분리 보고) */
      treeOccluderCount: tocs.length, treeBlocked: (tos.blocked || []).slice(), treeFades: Object.assign({}, tos.fades || {}), treeOpacity: TREE_OCCLUSION_FADE_OPACITY,
      anyTreeFaded: !!tos.anyFaded, treeError: ctx.treeOccluderError || null
    };
  }

  /* 3) 업데이트 — 화염·불티·연기·점광 깜빡임 · 나무 바람 · 파수견 순찰 · 카메라 보간 · 렌더 */
  let time = 0;
  let rafId = 0;
  let last = 0;
  function update(dtRaw, opts) {
    if (ctx.disposed) return;
    const dt = Math.min(0.05, Math.max(0.0001, dtRaw || 0.016));
    time += dt;
    ctx.timeUniform.value = time;
    if (ctx.sky && ctx.sky.material && ctx.sky.material.uniforms && ctx.sky.material.uniforms.uTime) ctx.sky.material.uniforms.uTime.value = time;
    for (let i = 0; i < ctx.flameStacks.length; i++) {
      const g = ctx.flameStacks[i];
      const mats = g.userData.mats, ph = g.userData.phase;
      for (let m = 0; m < mats.length; m++) {
        mats[m].uniforms.uTime.value = time + ph * 0.37 + m * 1.7;
        mats[m].uniforms.uPulse.value = reducedMotion ? 1 : (0.87 + 0.13 * Math.sin(time * 7.3 + ph * 2.1) + 0.06 * Math.sin(time * 13.7 + ph));
      }
    }
    for (let i = 0; i < ctx.moteMats.length; i++) ctx.moteMats[i].uniforms.uTime.value = time;
    for (let i = 0; i < ctx.lights.length; i++) {
      const L = ctx.lights[i];
      if (reducedMotion) { L.light.intensity = L.base; continue; }
      const n = Math.sin(time * L.speed + L.phase) * 0.5 + Math.sin(time * L.speed * 1.77 + L.phase * 2.3) * 0.3 + Math.sin(time * L.speed * 0.43 + L.phase * 0.7) * 0.2;
      L.light.intensity = L.base * (1 + n * (L.flicker || 0.12));
    }
    if (ctx.trees && typeof ctx.trees.update === 'function') ctx.trees.update(reducedMotion ? 0 : time);
    // 다크엔진 자연 표준(PR #798) — 5종 수목·관목·고사리 잎 바람 시계(reduced-motion 이면 정지)
    if (ctx.natureScatters) for (let i = 0; i < ctx.natureScatters.length; i++) ctx.natureScatters[i].setWindTime(reducedMotion ? 0 : time);
    // 풍차 4날개 천 돛 · 물레방아 바퀴 천천히 회전 (reduced-motion 이면 정지)
    if (!reducedMotion) {
      if (ctx.windmillSails) ctx.windmillSails.rotation.z += dt * FARM.windmill.spin;
      if (ctx.waterwheel) ctx.waterwheel.rotation.z -= dt * BROOK.waterwheel.spin;
    }
    if (ctx.signProbe.ring && ctx.signProbe.ring.visible) ctx.signProbe.ring.material.opacity = 0.4 + 0.16 * Math.sin(time * 2.6);
    updateDog(ctx, dt, time);
    updateVillageNpcs(ctx, time);
    updateVillageResidents(ctx, dt, time);
    updateCamera(dt);
    if (renderer && !(opts && opts.noRender)) renderer.render(ctx.scene, camera);
  }

  function frame(now) {
    if (ctx.disposed) return;
    rafId = requestAnimationFrame(frame);
    const dt = last ? (now - last) / 1000 : 0.016;
    last = now;
    update(dt);
  }

  if (!headless) {
    window.addEventListener('resize', resize);
    resize();
    if (!manualLoop) { last = performance.now(); rafId = requestAnimationFrame(frame); }
  }

  /* 4) 비동기 준비 — GLB 소품 + 실사 숲(아덴 키트) */
  const ready = (async () => {
    if (headless) return { headless: true, glb: {}, trees: null };
    // 렌더러 생성 실패(WebGL 컨텍스트 없음)는 빈 화면을 '준비 완료'로 보고하지 않고 거부한다
    if (!renderer) throw new Error('renderer-unavailable: ' + (ctx.renderError || 'webgl-context-failed'));
    resize();
    update(0.016);
    if (loadGLB) { await loadGlbProps(ctx); }
    if (ctx.disposed) return { disposed: true, glb: Object.assign({}, ctx.glbStatus), trees: null };
    attachSlotLights(ctx);
    let treeSet = null;
    if (opts.trees !== false) {
      treeSet = await loadArdenTrees(ctx);
      if (!treeSet) buildFallbackTrees(ctx);
    }
    if (ctx.disposed) return { disposed: true, glb: Object.assign({}, ctx.glbStatus), trees: ctx.treeSource || null };
    resize();
    update(0.016);
    return { glb: Object.assign({}, ctx.glbStatus), trees: ctx.treeSource || null };
  })();
  ready.catch(() => {}); /* 호출측이 await 하지 않아도 unhandledrejection 소음 0 */

  /* 5) 외부 API — 궤도 회전·확대·프리셋 전환 · 간판 근접 라벨 프로브 */
  function setPreset(id, o = {}) { return applyPreset(id, o.instant === true); }
  /* 간판 근접 프로브 — 플레이어(또는 둘러보는 표식)가 선 지면 좌표 (x,z). 반경 5m 안이면 1줄 라벨 샘플을 돌려준다 */
  const probeMat = ctx.track(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  probeMat.name = 'signProbeRing';
  const probeRing = new THREE.Mesh(ctx.track(new THREE.RingGeometry(0.34, 0.46, 28)), probeMat);
  probeRing.name = 'SignProbeRing';
  probeRing.rotation.x = -Math.PI / 2; probeRing.visible = false; probeRing.renderOrder = 4;
  ctx.scene.add(probeRing);
  ctx.signProbe.ring = probeRing;
  function clearSignProbe() {
    const P = ctx.signProbe;
    P.x = NaN; P.z = NaN; P.active = false; P.sample = null;
    probeRing.visible = false;
    return null;
  }
  /* NPC 근접 말풍선 프로브(미리보기·QA) — playerPos 대신 지정 좌표를 "플레이어 자리"로 쓴다 */
  function setNpcProbe(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) { ctx.npcProbe = null; return null; }
    ctx.npcProbe = { x, z };
    updateVillageNpcs(ctx, time);
    return sampleNpcLabel(x, z);
  }
  function clearNpcProbe() { ctx.npcProbe = null; updateVillageNpcs(ctx, time); return null; }
  function getNpcLabel() {
    const px = ctx.npcProbe ? ctx.npcProbe.x : (ctx.playerPos ? ctx.playerPos.x : NaN);
    const pz = ctx.npcProbe ? ctx.npcProbe.z : (ctx.playerPos ? ctx.playerPos.z : NaN);
    return sampleNpcLabel(px, pz);
  }
  function setSignProbe(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return clearSignProbe();
    const P = ctx.signProbe;
    P.x = x; P.z = z; P.active = true;
    probeRing.position.set(x, getTerrainHeight(x, z) + 0.07, z);
    probeRing.visible = true;
    P.sample = sampleSignLabel(x, z);
    return P.sample;
  }
  function getSignLabel() { return ctx.signProbe.active ? sampleSignLabel(ctx.signProbe.x, ctx.signProbe.z) : null; }
  function orbit(dx, dy) {
    cam.gTheta -= dx * 0.0052;
    cam.gPhi = clamp(cam.gPhi - dy * 0.0042, 0.06, 1.24);
    cam.theta = cam.gTheta; cam.phi = cam.gPhi; cam.preset = 'free';
  }
  function zoom(factor) {
    cam.gDist = clamp(cam.gDist * factor, 5.5, 80);
    cam.dist = cam.gDist;
  }
  function getState() {
    return {
      preset: cam.preset, theta: cam.theta, phi: cam.phi, dist: cam.dist, fov: cam.fov,
      target: [cam.tx, cam.ty, cam.tz], time,
      glb: Object.assign({}, ctx.glbStatus), trees: ctx.treeSource || null,
      buildings: ctx.buildings.length, lights: ctx.lights.length + 4
    };
  }
  /* #66 일반 주민 5명 상태 프로브(QA·디버그) — 위치·순회 인덱스·말풍선 표시/대사/횟수 */
  function residentsState() {
    return (ctx.residents || []).map((r) => ({
      id: r.id, name: r.name, role: r.role, status: r.status, glb: r.status === 'glb',
      x: +r.x.toFixed(2), z: +r.z.toFixed(2), yaw: +r.yaw.toFixed(3), wp: r.wp, routeLen: r.route.length,
      moving: !!r.moving, bubbleVisible: !!(r.bubble && r.bubble.visible),
      bubbleOpacity: r.bubble ? +r.bubble.material.opacity.toFixed(2) : 0,
      bubbleText: r.bubbleText || '', bubbleCount: r.bubbleCount,
      bubbleT: +r.bubbleT.toFixed(2), bubbleNext: +r.bubbleNext.toFixed(2), height: r.height,
      lines: r.lines.length
    }));
  }
  /* QA·미리보기 전용 — 렌더 없이 시뮬레이션 시간(초)을 즉시 진행(헤드리스의 느린 마을 틱 보정) */
  function simulate(seconds) {
    const total = Math.max(0, +seconds || 0);
    let t = 0;
    while (t < total) { const step = Math.min(0.05, total - t); update(step, { noRender: true }); t += step; }
    return +time.toFixed(2);
  }
  function getStats() {
    let meshes = 0, points = 0, sprites = 0, lights = 0, instanced = 0;
    ctx.scene.traverse((o) => {
      if (o.isMesh) meshes++;
      if (o.isInstancedMesh) instanced++;
      if (o.isPoints) points++;
      if (o.isSprite) sprites++;
      if (o.isLight) lights++;
    });
    return {
      module: MODULE_ID, version: MODULE_VERSION, meshes, instanced, points, sprites, lights,
      buildings: ctx.buildings.length, glbSlots: ctx.glbSlots.length, glb: Object.assign({}, ctx.glbStatus),
      treeSource: ctx.treeSource || null,
      liveResources: ctx._live.length, textures: registry.length,
      // 2026-12-26 확장 지표
      wheat: ctx.wheatCount || 0, windmill: !!ctx.windmillSails, waterwheel: !!ctx.waterwheel,
      hill: ctx.hillStats ? Object.assign({}, ctx.hillStats) : null,
      rocks: ctx.rockStats ? Object.assign({}, ctx.rockStats) : null,
      nature: ctx.hillStats ? { standard: 'nature_darkengine@' + NATURE_STANDARD.version, species: Object.assign({}, ctx.hillStats.species), rockPool: (ctx.natureRockPool ? ctx.natureRockPool.count : 0), shadowDistance: ctx.hillStats.shadowDistance } : null,
      woodenSigns: Object.keys(ctx.woodenSigns).length,
      safeZoneGates: VILLAGE_SAFE_ZONE.gates.length,
      laundryCloths: ctx.laundry ? ctx.laundry.count : 0,
      occluders: (ctx.occluders || []).length,
      /* 2026-12-26 NPC 3종 .glb — 상태·높이·스케일·발밑 오프셋·말풍선 수 */
      npcs: {
        standard: 'village_npcs@1.0.0', count: VILLAGE_NPCS.length, placed: (ctx.npcs || []).filter((n) => n.status === 'glb').length,
        glb: Object.assign({}, ctx.npcStatus || {}), labels: (ctx.npcs || []).filter((n) => !!n.label).length,
        labelsVisible: (ctx.npcs || []).filter((n) => !!(n.label && n.label.visible)).length,
        breath: ctx.npcs && ctx.npcs.length ? +(ctx.npcs[0].body ? ctx.npcs[0].body.scale.y : 1).toFixed(4) : 1,
        list: (ctx.npcs || []).map((n) => ({ id: n.id, name: n.name, status: n.status, x: +n.x.toFixed(3), z: +n.z.toFixed(3), y: +n.y.toFixed(3), yaw: +n.yaw.toFixed(4), height: n.height, scale: n.scale, footOffset: n.footOffset }))
      },
      /* 2026-12-28 #66 일반 주민 5명 — 로컬 순회 + 말풍선 대사 */
      residents: {
        standard: 'village_residents@1.0.0', count: RESIDENTS.length,
        placed: (ctx.residents || []).filter((r) => r.status === 'glb').length,
        glb: Object.assign({}, ctx.residentStatus || {}),
        bubblesVisible: (ctx.residents || []).filter((r) => !!(r.bubble && r.bubble.visible)).length,
        bubbleCount: (ctx.residents || []).reduce((a, r) => a + (r.bubbleCount || 0), 0),
        list: (ctx.residents || []).map((r) => ({ id: r.id, name: r.name, status: r.status, x: +r.x.toFixed(2), z: +r.z.toFixed(2), wp: r.wp, moving: !!r.moving, bubbleVisible: !!(r.bubble && r.bubble.visible), bubbleText: r.bubbleText || '', bubbleCount: r.bubbleCount || 0 }))
      }
    };
  }
  function dispose() {
    if (ctx.disposed) return;
    ctx.disposed = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (!headless) window.removeEventListener('resize', resize);
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
    for (let i = 0; i < ctx._live.length; i++) { try { ctx._live[i].dispose(); } catch (e) { /* noop */ } }
    for (let i = 0; i < registry.length; i++) { try { registry[i].dispose(); } catch (e) { /* noop */ } }
    ctx.glbGeos.forEach((g) => { try { g.dispose(); } catch (e) { /* noop */ } });
    ctx.glbMats.forEach((m) => { try { m.dispose(); } catch (e) { /* noop */ } });
    ctx._live.length = 0;
  }

  return {
    ready, update, resize, setPreset, orbit, zoom, getState, getStats, dispose,
    setSignProbe, clearSignProbe, getSignLabel, sampleSignLabel,
    setNpcProbe, clearNpcProbe, getNpcLabel, sampleNpcLabel, villageNpcs: VILLAGE_NPCS,
    villageResidents: RESIDENTS, residentsState, simulate,
    updateOcclusionFade, getOcclusionState,
    getPreset: () => cam.preset,
    getScene: () => ctx.scene,
    getCamera: () => camera,
    getRenderer: () => renderer,
    getTerrainHeight,
    presets: ALL_VIEW_PRESETS,
    layout: LAYOUT,
    safeZone: VILLAGE_SAFE_ZONE,
    woodenSigns: WOODEN_SIGNS,
    context: ctx
  };
}

export default createHometown3D;
