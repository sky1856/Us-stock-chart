// act1_east_field_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 1막 「동쪽 초보 사냥터 3구역」 다크엔진 3D 모듈 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 지시(2026-12-25): 동쪽 초보 사냥터를 3구역으로 확장 —
//     ① 초원 입구(Lv 1~3 · 들쥐·잿빛 슬라임 · 개울가 나무다리)
//     ② 소나무 숲 언덕(Lv 4~7 · 어린 늑대·고블린 · 중간 모닥불 야영지 = 등불 안전지대 부활점)
//     ③ 낡은 망루 폐허(Lv 8~10 · 보스 「잿빛 깃발 · 정찰대장」 → 격파 시 「낡은 군마 1필」 해금)
//   + 은은한 드랍 빛기둥(일반/고급=없음 · 희귀=가는 사파이어 실빛 · 전설/유니크/유품 재료=부드러운 앤틱골드)
//     + 획득(pickupDrop) 즉시 잔그림자 100% 제거(메쉬·빛기둥·바닥 링·지오메트리·머티리얼 dispose)
//   + 마을 복귀 포탈(archive/v93-legacy/src/town_portal_return.js 상태기계 재사용 · 은은한 푸른/앤틱골드 소용돌이 아치 · onReturnToVillage)
//   + 보스 등장씬 playBossIntro() (3.5초 · 0원 순수 Three.js 실시간 카메라·역광·먼지/불티 + Noto Serif KR 배너 콜백)
// · 박지훈 님 지시(2026-12-26): "망루가 좀 어색하네" → 3구역 「낡은 망루」를 두꺼운 석조 기단 · 거친 화강암 블록 벽체 ·
//   흉벽(배틀먼트) · 아치형 출입구 · 좁은 아치 창 · 낡아 찢긴 붉은 깃발 · 북동 상단 붕괴 · 화로/등롱 조명의 사각 돌 망루로 재제작.
//   + HF ZeroGPU(SF3D) 실사 .glb 4종(정찰대장·고블린·어린 늑대·들쥐 = assets/models/field/)을 동적 GLTFLoader 로 실배치
//     (실패 시 절차 메쉬 폴백 유지 · 슬라임은 관절 0 · 반투명 젤리 셰이더 유지).
// · 박지훈 님 지시(2026-12-26, "산맥도" · "망루 원래 좀 부서진 느낌인데 지금은 완성형이네" · "필드 잔디바닥이 너무 한색으로"
//   · 최종 승인 시안 concept-zone3-ruined-watchtower-v2.png):
//   - 원경을 마을(PR #782)과 동급의 4겹 입체 음영 산맥(288×13 격자 · 정점 법선 태양 내적 · 능선 림라이트 · 골짜기 안개 · 공기 원근)으로 교체,
//     하늘 셰이더 유니폼을 공유해 구역 대기에 연동 + 발치 앞구릉 3겹·중경 소나무/바위 언덕/발치 능선 링(HillPines·HillRocks).
//   - 지면을 3겹 회전 샘플 + fbm 매크로 얼룩의 다층 노이즈 블렌딩(terrainBlend)으로 — 이끼 초록·올리브 잔디·마른 풀·길가/망루 발치 흙·잔자갈 (1m 타일 반복 0).
//   - 낡은 망루를 비대칭 폐허로: crownKeep 남면 우측 1/3 계단 붕괴(최저 6단)·문 위 왕관 깎음·빠진 석재 구멍 10·균열 5·그을음/이끼 데칼 18·
//     덩굴 5줄(잎 61)·남면 붕괴 골 아래 접지 돌무더기 36(floating=0)·부러진 장선·찢긴 천 조각/기울어진 깃대. 무너진 아치의 공중 매달림 제거.
//   - 3구역 환경 밀도: 마른 갈대 1,400+ · 관목 130+ · 이끼 바위 56 · 아덴 소나무 18보강 · 수레 잔해 · 천막 · 불타는 모닥불 · 횃불 2 ·
//     부러진 창 6/방패 3 · 목책/고삐 울타리 11기둥 · 노을 먼지 170 + 발치 골짜기 박무 54.
//   - 낡은 군마 1필을 망루 앞 남동 길옆 말뚝(113.2, 5.0)에 재배치·모델 개편(어두운 밤색 털 · 안장포 · 갈기/꼬리 · 노을 키라이트).
//   - 미리보기 캡처: qa/capture_east_field_dense.py → downloads/east-field-dense-{zone3,zone3-wide,horse,zone1,zone1-2}.png
// · 박지훈 님 지시(2026-12-26, "군마 너무 목각인형인데" · "검은색 흰색말도"):
//   - 절차 캡슐 도형 군마를 HF ZeroGPU(SF3D) 2K 실사 .glb 낡은 군마로 교체(mount-old-warhorse.glb · assets/glb/).
//   - 흑마(mount-black-warhorse.glb)·백마(mount-white-warhorse.glb)도 같은 SF3D 파이프라인으로 제작해 assets/glb/ 에 보관(추후 직위/상점/보상 해금용 · 현재 미배치).
//   - 배치: 망루 앞 길옆 고삐 말뚝(113.2, 5.0) · Ground 접지(Box3 min.y = 지면) · 몸통 축 정합(alignYaw) · 숨쉬기 + 주기적 귀 쫑긋 벤딩. 실패 시 절차 proc 폴백.
//   - 미리보기 캡처: downloads/horse-glb-closeup.png · downloads/horse-glb-zone3.png
// · 박지훈 님 지시(2026-12-26, "뒷산은 저정도" = IMG_3628 기준 · PR #795 클로즈업 검수):
//   - 뒷산(4겹 입체 산맥)을 IMG_3628 동급으로: 거친 바위 능선·뾰족한 봉우리(ridged fbm + 엔벨로프 + 스파이크) · 수평 지층/수직 절리 암석 음영
//     · 절벽면(민둥 바위) ↔ 완경사(이끼·숲 벨트) 색감 분리 · 층층이 깔린 골짜기 박무 강화 · 하늘/산맥 셰이더 선형→sRGB 출력.
//   - 3구역 대기(ATMOS.watchtower): 진한 주황 → 은은한 황금빛 노을(크림-골드 하늘·옅은 슬레이트 상단·따뜻한 안개) + 대기 원근.
//   - 망루 오른쪽 위 붕괴 구멍 하늘 관통: 정면(W) 오른쪽~남서 모서리~남면(S) 중앙~동면(E) 안쪽을 하나의 계단 붕괴로 뚫고
//     내부 어두운 셸을 7단 아래로 낮춤 + 전망대 판자 3장·부러진 장선 정리(남동 모서리 기둥·총안만 온전 · 공중 부양 돌 0).
//   - 군마 위치: LAYOUT.horsePost(118.2, 8.2) — 기본 카메라에서 망루·기둥·울타리에 가리지 않는 오른쪽 앞 열린 길옆(고삐 말뚝 동행).
//   - 군마 .glb 재질 roughness 0.78~0.85 · metalness 0.03 (정의 MOUNT_GLB[].roughness/metalness) — 플라스틱 번들거림 제거.
//   - 미리보기 캡처: downloads/zone3-img3628-match.png · zone3-img3628-wide.png · zone3-horse-clean.png
// · 박지훈 님 지시(2026-12-26, PR #798 nature_darkengine.js 실배선 · "거북이 등껍질(감자) 돌" · "원뿔 소나무" 탈출):
//   - 1~3구역·발치 능선의 원뿔 배경 소나무(HillPines)를 nature_darkengine.js `createTreeLibrary()`의 소나무·참나무·자작나무·고사목
//     (+ 개울가 버드나무)으로 교체 — `scatterLandscape()` 공식 산포(군락/빈 여백 · 침엽/활엽 패치 · 밑동 3단 · 제외 구역 100% 비움).
//   - 거북이 등껍질/감자 돌(DodecahedronGeometry 바위 3종: Rocks·HillRocks·Zone3Boulders)을 `createFracturedRockPool({ count: 20 })`의
//     각진 평면 절단면 + Triplanar 지층 + 윗면 이끼 바위로 교체(NatureRocks, 지오메트리별 InstancedMesh).
//   - 군마 고삐 밧줄: 말 몸통을 대각선으로 가로지르던 직선 → 말뚝 꼭대기 ↔ 목 아래·코밑으로 한 가닥 처진 곡선(`horseLeadRope`).
//   - 무너진 천막: LAYOUT.tent(121.9, 12.9) — 군마 뒤/옆으로 1.2~1.5m 물려 여백 확보(충돌체·갈대·관목 제외도 같은 기준표).
//   - PR #800 보존: 4겹 뾰족 바위 능선·층층 박무·망루 우측 상단 하늘 관통·군마 roughness 0.82·terrainBlend 잔디·갈대 100% 유지.
//   - 미리보기 캡처: downloads/east-field-nature-v1-zone3.png · east-field-nature-v1-horse.png · east-field-nature-v1-zone1.png
// · 박지훈 님 추가 지적(2026-12-26, "망루 깃발 떠있다 옆으로 옮겨" · "돌산이네" · "각져서" · "뒷산 퀄리티":
//   - 망루 깃발 → 온전한 서면(W) 14단 흉벽 총안(t=-1.15) 덮개석 위에 밑동을 0.03m 묽어 세움(gap 0, TowerFlagPole · 깃대 2.15m).
//   - 뒷산 4겹: 스파이크 봉우리 제거 · 도메인 워핑(fbm)으로 수평 sin 지층 줄무늬 제거(사선 절리·탈루스) · 바위 4톤 · 근경 숲 60~70% + 원경 황금 박무.
//
// · 좌표계: 로컬 1유닛 = 1m · +X 가 마을에서 동쪽 사냥터로 나아가는 방향. 서쪽 문(성문 잔문) x≈1.6 → 3구역 망루 x≈122.
//   (마을 모듈 act1_hometown_darkengine.js 의 동쪽 출구 [17, 2.3] 뒤로 이어지는 별도 필드 씬 — 기존 파일 0줄 수정)
// · 엔진 안전: UnrealBloomPass / EffectComposer / HalfFloat 0건 · 외부 CDN/이미지 0건 ·
//   순수 Three.js r169 로컬 벤더 + DataTexture 절차 PBR(알베도·노멀·거칠기) + 범프 결 · Math.random 금지(시드 mulberry32).
// · 미리보기: medieval-guild/east-field-preview.html · QA: qa/test_east_field_darkengine.mjs
// · PR #804 후속(2026-12-26, 바로 앞산 1~2겹 "셰이더 톤 한계" → 풍성한 숲 능선):
//   - FarMountains 겹별 표면 표본(layerInfo[0/1].surface)을 남기고 그 위에 침엽수 수관 숲 레이어(NearRidgeForest)를 얹는다.
//   - 저폴리 침엽수 3~4단 톱니 스커트 수관 4종(fir_tall·fir_wide·fir_slim·fir_pair) InstancedMesh 8개 · 4,000그루(1겹 2,200 · 2겹 1,800 · 약 10.4만 삼각형).
//   - 근경 1겹(110~128m) 중턱~능선 띠 · 2겹(158~174m) 상단 능선 띠 · 급경사·정상 노두·숲 빈터는 비움 · 표면 접지(부양 0) · 그림자 없음.
//   - 하늘 유니폼 공유 · 겹별 uHaze(0.010/0.040) 황금 박무 원근 · 노을 금빛 림 · 원경 3·4겹 셰이더 무수정 · 캡처 qa/capture_east_field_forest_ridge.py
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import * as TownPortalReturn from '../../archive/v93-legacy/src/town_portal_return.js';
import * as Nature from './nature_darkengine.js';

export const MODULE_ID = 'act1_east_field_darkengine';
export const MODULE_VERSION = '1.0.0';
export const DEFAULT_SEED = 0x0ea57f13;
export const TAU = Math.PI * 2;

/* ═══════════════════════════════════════════════════════════════════════════
   단일 기준표 — 지형 · 3구역 · 드랍 · 복귀 포탈 · 카메라 프리셋
   ═══════════════════════════════════════════════════════════════════════════ */
export const TERRAIN = Object.freeze({
  sizeX: 156, sizeZ: 124,
  centerX: 69, centerZ: 0,
  xMin: -9, xMax: 147, zMin: -62, zMax: 62,
  tower: Object.freeze({ x: 122.4, z: -2.4, r: 4.6, h: 11.2, doorX: 117.8, doorZ: -2.4 }),
  camp: Object.freeze({ x: 68.6, z: -3.4 }),
  gate: Object.freeze({ x: 1.6, z: 1.4 }),
  bridge: Object.freeze({ x: 25.6, z: 2.7, len: 6.4, width: 2.7 }),
  arch: Object.freeze({ x: 113.4, z: 1.8, half: 2.2, h: 4.4 })
});

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep01(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

/** 메인 흙길 중심선 z(x) — 서쪽 문에서 망루 폐허 안뜰까지 완만하게 굽이친다 */
export function pathCenterZ(x) {
  return 1.25 + 1.7 * Math.sin(x * 0.052 + 0.35) + 0.9 * Math.sin(x * 0.021 - 0.8);
}

/** 1구역 개울 중심선(북 → 남으로 흐르며 흙길과 x≈25.6 부근에서 교차) */
export const STREAM_PTS = Object.freeze([
  Object.freeze([15.0, -56]), Object.freeze([17.5, -34]), Object.freeze([19.8, -20]),
  Object.freeze([22.2, -9]), Object.freeze([24.6, -0.5]), Object.freeze([26.6, 6.0]),
  Object.freeze([29.6, 16.5]), Object.freeze([32.8, 28.0]), Object.freeze([36.5, 42.0]), Object.freeze([39.0, 56.0])
]);

export function distToStream(x, z) {
  let best = 1e9;
  for (let i = 0; i < STREAM_PTS.length - 1; i++) {
    const ax = STREAM_PTS[i][0], az = STREAM_PTS[i][1], bx = STREAM_PTS[i + 1][0], bz = STREAM_PTS[i + 1][1];
    const vx = bx - ax, vz = bz - az;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
    if (d < best) best = d;
  }
  return best;
}

/** 지형 높이함수 — 모든 플레이어·소품·풀·길·건물이 이 함수만 샘플한다.
 *  1구역 평화로운 초원(0~1.6m) → 2구역 소나무 숲 언덕(+5.2m) → 3구역 망루 바위 고원(+9.8m) + 계곡 양옆 구릉 + 개울 골. */
export function getTerrainHeight(x, z) {
  const pc = pathCenterZ(x);
  const roll = Math.sin(x * 0.055 + 0.7) * Math.cos(z * 0.05 - 0.4) * 0.42 +
               Math.sin(x * 0.023 - 1.1) * Math.sin(z * 0.028 + 0.5) * 0.55;
  // 2구역 언덕(40→66) · 3구역 고원(90→102)
  let rise = smoothstep01((x - 40) / 26) * 5.2 + smoothstep01((x - 90) / 12) * 4.5;
  rise *= 0.88 + 0.12 * Math.sin(z * 0.07 + 0.5);
  // 길에서 멀어질수록 계곡 옆 사면이 솟는다(시야를 길 쪽으로 모아주는 자연 프레임)
  const side = smoothstep01((Math.abs(z - pc) - 13) / 24);
  let h = roll + rise + side * (2.1 + 1.0 * Math.sin(x * 0.05 + z * 0.03));
  // 3구역 암반 요철(고원 위 거친 바위 바닥)
  const rock = smoothstep01((x - 96) / 10);
  h += rock * (Math.sin(x * 0.31 + 1.2) * Math.cos(z * 0.27 - 0.6) * 0.34 + Math.sin((x + z) * 0.17) * 0.22);
  // 1구역 개울 골 — 길이 다리로 건너는 부분만 부드럽게 파인다
  const dS = distToStream(x, z);
  const carve = (1 - smoothstep01((dS - 1.5) / 2.4));
  h -= carve * 0.78;
  // 망루 안뜰은 평평하게(건물 접지)
  const dT = Math.hypot(x - TERRAIN.tower.x, z - TERRAIN.tower.z);
  const flat = 1 - smoothstep01((dT - 6.0) / 7.0);
  const base = 0.88 * smoothstep01((x - 40) / 26) * 5.2 + 4.5 * smoothstep01((x - 90) / 12) * 0.98 + 0;
  return lerp(h, base + 0.15, flat * 0.85);
}

/** 지형 높이 질의 — 공개 별칭 */
export function getHeight(x, z) { return getTerrainHeight(x, z); }

/** 3구역 기준표 — 이름·권장 레벨·몬스터/보스 스폰·안전지대 */
export const ZONES = Object.freeze({
  meadow: Object.freeze({
    id: 'meadow', index: 1, name: '초원 입구', icon: '🌾', lv: Object.freeze([1, 3]), lvLabel: 'Lv 1~3',
    xMin: 2, xMax: 46, center: Object.freeze({ x: 24, z: 2.5 }),
    tagline: '마을 동쪽 문에서 이어지는 부드러운 흙길 · 개울가 나무다리 · 들꽃 초원',
    creatures: Object.freeze(['field_mouse', 'ash_slime'])
  }),
  pinehill: Object.freeze({
    id: 'pinehill', index: 2, name: '소나무 숲 언덕', icon: '🌲', lv: Object.freeze([4, 7]), lvLabel: 'Lv 4~7',
    xMin: 46, xMax: 92, center: Object.freeze({ x: 69, z: 1.0 }),
    tagline: '다층 수형 소나무 군락과 이끼 바위 · 중간 모닥불 야영지(등불 안전지대 부활점)',
    creatures: Object.freeze(['young_wolf', 'goblin']),
    safeZone: Object.freeze({
      id: 'safe_camp', label: '모닥불 야영지 · 등불 안전지대', x: 68.6, z: -3.4, r: 7.4,
      respawn: Object.freeze({ x: 68.6, z: -1.4, yaw: Math.PI / 2 + 0.5 })
    })
  }),
  watchtower: Object.freeze({
    id: 'watchtower', index: 3, name: '낡은 망루 폐허', icon: '🏰', lv: Object.freeze([8, 10]), lvLabel: 'Lv 8~10',
    xMin: 92, xMax: 134, center: Object.freeze({ x: 114, z: 1.0 }),
    tagline: '화강암 석조 망루 · 흉벽 · 아치 문 · 낡은 붉은 깃발 · 노을 역광의 결전장',
    creatures: Object.freeze(['scout_captain']),
    boss: Object.freeze({
      id: 'scout_captain', name: '정찰대장', title: '잿빛 깃발', lv: 10,
      banner: '「잿빛 깃발 · 정찰대장」',
      unlock: '낡은 군마 1필',
      x: 109.8, z: 1.4, yaw: -Math.PI / 2 + 0.16,
      introFrom: Object.freeze({ x: 115.3, z: -2.2 }),
      introDuration: 3.5
    })
  })
});
export const ZONE_IDS = Object.freeze(Object.keys(ZONES));

/** 구역 판정 — x 진행축 기준(경계는 반경 2m 완충) */
export function getZoneAt(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (x < ZONES.meadow.xMax) return 'meadow';
  if (x < ZONES.pinehill.xMax) return 'pinehill';
  return 'watchtower';
}

/* ── 드랍 등급 · 빛기둥 규칙 (박지훈 님 12/25 확정) ─────────────────────────────
 *  일반/고급 = 빛기둥 없음(깔끔) · 희귀 = 가는 반투명 사파이어 실빛 ·
 *  전설/유니크/유품 재료 = 부드러운 앤틱골드 세로 빛 (과한 네온·거대 기둥 절대 금지) */
export const RARITY = Object.freeze({
  common: Object.freeze({ id: 'common', label: '일반', color: '#cfc7b6', beam: 'none', beamColor: 0xffffff, beamRadius: 0, beamHeight: 0, beamOpacity: 0, ringOpacity: 0 }),
  uncommon: Object.freeze({ id: 'uncommon', label: '고급', color: '#9fd28a', beam: 'none', beamColor: 0xffffff, beamRadius: 0, beamHeight: 0, beamOpacity: 0, ringOpacity: 0 }),
  rare: Object.freeze({ id: 'rare', label: '희귀', color: '#8fc6ff', beam: 'sapphire', beamColor: 0x8fc6ff, beamRadius: 0.042, beamHeight: 3.0, beamOpacity: 0.36, ringOpacity: 0.18 }),
  legendary: Object.freeze({ id: 'legendary', label: '전설', color: '#e2b866', beam: 'antiqueGold', beamColor: 0xd9b063, beamRadius: 0.105, beamHeight: 4.0, beamOpacity: 0.30, ringOpacity: 0.22 }),
  unique: Object.freeze({ id: 'unique', label: '유니크', color: '#e2b866', beam: 'antiqueGold', beamColor: 0xd9b063, beamRadius: 0.115, beamHeight: 4.2, beamOpacity: 0.30, ringOpacity: 0.22 }),
  relic: Object.freeze({ id: 'relic', label: '유품 재료', color: '#e2b866', beam: 'antiqueGold', beamColor: 0xd9b063, beamRadius: 0.10, beamHeight: 4.0, beamOpacity: 0.28, ringOpacity: 0.22 })
});

export const DROPS = Object.freeze({
  rusty_coin: Object.freeze({ id: 'rusty_coin', name: '녹슨 잔돈', rarity: 'common', kind: 'coins', zone: 'meadow' }),
  rough_leather: Object.freeze({ id: 'rough_leather', name: '거친 가죽', rarity: 'common', kind: 'roll', zone: 'meadow' }),
  pine_resin: Object.freeze({ id: 'pine_resin', name: '소나무 수지', rarity: 'uncommon', kind: 'pouch', zone: 'pinehill' }),
  ash_slime_core: Object.freeze({ id: 'ash_slime_core', name: '잿빛 슬라임 핵', rarity: 'uncommon', kind: 'crystal', zone: 'meadow' }),
  sapphire_sliver: Object.freeze({ id: 'sapphire_sliver', name: '사파이어 조각', rarity: 'rare', kind: 'crystal', zone: 'pinehill' }),
  watcher_signet: Object.freeze({ id: 'watcher_signet', name: '정찰대 인장', rarity: 'rare', kind: 'ring', zone: 'watchtower' }),
  ash_banner_scrap: Object.freeze({ id: 'ash_banner_scrap', name: '잿빛 깃발 조각', rarity: 'legendary', kind: 'flag', zone: 'watchtower' }),
  captain_greatsword: Object.freeze({ id: 'captain_greatsword', name: '정찰대장의 대검', rarity: 'unique', kind: 'sword', zone: 'watchtower' }),
  lamp_wick_vintage: Object.freeze({ id: 'lamp_wick_vintage', name: '유품 재료 · 낡은 등불 심지', rarity: 'relic', kind: 'relic', zone: 'watchtower' })
});

/** 마을 복귀 포탈 — archive/v93-legacy/src/town_portal_return.js 상태기계 재사용 */
export const PORTAL = Object.freeze({
  id: 'east_field_town_portal',
  encounterId: 'east-field-return',
  x: 9.4, z: 3.5, ry: -Math.PI / 2,
  approach: Object.freeze({ x: 9.4, z: 5.5 }),   // openTownPortal 은 반경 2링(0,−2) 첫 후보 → 정확히 (x, z) 에 열린다
  entryRadius: 1.5,
  durationMs: 180000,
  color: 0x6fb8ff,
  gold: 0xd9b063
});

/** HF ZeroGPU(SF3D) 실사 3D .glb — 정찰대장 + 사냥터 몹 3종 (assets/models/field/ · 2026-12-26 배치)
 *  · 정면이 원본 −Z 를 바라보므로 로더가 Y 180° 회전해 +Z(진행 방향)로 맞춘다 · targetHeight = 실배치 키(m)
 *  · 슬라임(ash_slime)은 관절 0 · 반투명 젤리 셰이더 유지라 GLB 를 쓰지 않는다(절차 메쉬). */
export const FIELD_GLB = Object.freeze({
  scout_captain: Object.freeze({ key: 'scout_captain', kind: 'boss', label: '정찰대장', url: 'assets/models/field/boss-scout-captain-sf3d.glb', targetHeight: 2.92 }),
  goblin: Object.freeze({ key: 'goblin', kind: 'mob', creature: 'goblin', label: '고블린', url: 'assets/models/field/mob-goblin-sf3d.glb', targetHeight: 1.78 }),
  young_wolf: Object.freeze({ key: 'young_wolf', kind: 'mob', creature: 'young_wolf', label: '어린 늑대', url: 'assets/models/field/mob-young-wolf-sf3d.glb', targetHeight: 1.32 }),
  field_mouse: Object.freeze({ key: 'field_mouse', kind: 'mob', creature: 'field_mouse', label: '들쥐', url: 'assets/models/field/mob-field-rat-sf3d.glb', targetHeight: 0.62 })
});
export const FIELD_GLB_KEYS = Object.freeze(Object.keys(FIELD_GLB));

/** HF ZeroGPU(SF3D) 실사 3D .glb — 군마 3종 (assets/glb/ · 2026-12-26 제작 · 2K baseColor+normal)
 *  · old_warhorse  : 3구역 망루 앞 오른쪽 길옆 열린 자리(LAYOUT.horsePost 118.2, 8.2)에 실배치(절차 캡슐 군마 교체). targetHeight 2.2 × root.scale 1.12 ≈ 2.46m.
 *  · black_warhorse / white_warhorse : 추후 직위 · 상점 · 보상 해금용 보관 에셋(현재 미배치).
 *  · alignYaw : 3/4 원화 자세 그대로 생성된 SF3D 메시의 몸통 축(+X=머리 방향)을 root 로컬 +X 에 맞추는 Y 회전(rad).
 *  · earTips  : 정규화 전 메시 좌표의 양귀 끝 — 귀 쫑긋(경량 정점 벤딩) 마스크 중심. earRadius = 벤딩 반경(메시 단위).
 *  · roughness / metalness : SF3D 원본 재질이 0.28~0.0 거칠기라 근접에서 털이 플라스틱처럼 번들거린다 → 실배치 시 말 털 거칠기(0.78~0.85)로 올리고 금속성은 거의 0으로 낮춘다(2026-12-26 PR #795 클로즈업 검수). */
export const MOUNT_GLB = Object.freeze({
  old_warhorse: Object.freeze({ key: 'old_warhorse', label: '낡은 군마', role: 'boss_reward', url: 'assets/glb/mount-old-warhorse.glb', targetHeight: 2.2, alignYaw: -0.373, earTips: Object.freeze([[0.329, 0.405, -0.268], [0.237, 0.399, -0.18]]), earRadius: 0.065, roughness: 0.82, metalness: 0.03 }),
  black_warhorse: Object.freeze({ key: 'black_warhorse', label: '칠흑 군마', role: 'unlock', url: 'assets/glb/mount-black-warhorse.glb', targetHeight: 2.2, alignYaw: -0.459, earTips: Object.freeze([]), earRadius: 0.065, roughness: 0.80, metalness: 0.03 }),
  white_warhorse: Object.freeze({ key: 'white_warhorse', label: '순백 군마', role: 'unlock', url: 'assets/glb/mount-white-warhorse.glb', targetHeight: 2.2, alignYaw: -2.922, earTips: Object.freeze([]), earRadius: 0.065, roughness: 0.84, metalness: 0.03 })
});
export const MOUNT_GLB_KEYS = Object.freeze(Object.keys(MOUNT_GLB));
/** 이번에 실배치에 쓰는 군마 GLB 키 — 흑마·백마는 보관만 한다 */
export const MOUNT_GLB_ACTIVE = Object.freeze(['old_warhorse']);

/** 카메라 프리셋 — 궤도(구면): target 기준 theta(방위, 0=+Z 남쪽) · phi(고도각) · dist · fov */
export const CAMERA_PRESETS = Object.freeze({
  meadow: Object.freeze({ label: '1구역 초원 입구', icon: '🌾', target: [23.0, 2.2, 2.0], theta: -1.30, phi: 0.33, dist: 28.5, fov: 44 }),
  pinehill: Object.freeze({ label: '2구역 소나무 숲 언덕', icon: '🌲', target: [66.6, 3.8, -1.6], theta: -1.00, phi: 0.50, dist: 25.0, fov: 42 }),
  watchtower: Object.freeze({ label: '3구역 낡은 망루 폐허', icon: '🏰', target: [113.9, 11.05, 0.6], theta: -1.12, phi: 0.15, dist: 30.5, fov: 42 }),
  drops: Object.freeze({ label: '빛기둥 · 복귀 포탈', icon: '✨', target: [10.4, 1.7, 2.9], theta: -0.86, phi: 0.27, dist: 11.5, fov: 44 })
});
export const PRESET_IDS = Object.freeze(Object.keys(CAMERA_PRESETS));

/** 구역별 대기(하늘·안개·태양) — setPreset 이 구역에 맞춰 부드럽게 바꾼다 */
export const ATMOS = Object.freeze({
  meadow: Object.freeze({
    sunDir: [0.42, 0.55, 0.50], sunColor: 0xffd49a, sunIntensity: 3.6,
    skyTop: 0x6f9fd4, skyMid: 0xf3c795, skyHorizon: 0xffe3b8, skyGround: 0xe6bb8a,
    fogColor: 0xf0c794, fogDensity: 0.0042,
    hemiSky: 0xc6dcf5, hemiGround: 0x8d7650, hemiIntensity: 1.12,
    fillColor: 0x9db8e0, fillIntensity: 0.70, bounceColor: 0xffa773, bounceIntensity: 0.32,
    ambColor: 0x6a5648, ambIntensity: 0.50, exposure: 1.24,
    focus: [24, 0.5, 2], shadowExtent: 34
  }),
  pinehill: Object.freeze({
    sunDir: [0.30, 0.33, 0.50], sunColor: 0xffc98a, sunIntensity: 3.1,
    skyTop: 0x5d7a9a, skyMid: 0xdbb68a, skyHorizon: 0xf6d7a6, skyGround: 0xc9a476,
    fogColor: 0xd8bf9c, fogDensity: 0.0088,
    hemiSky: 0xa9c0d8, hemiGround: 0x6f5a3e, hemiIntensity: 0.92,
    fillColor: 0x8fa8c8, fillIntensity: 0.66, bounceColor: 0xff9e68, bounceIntensity: 0.30,
    ambColor: 0x5e4c3e, ambIntensity: 0.50, exposure: 1.18,
    focus: [68, 4.5, 0], shadowExtent: 30
  }),
  // 3구역 노을 — 2026-12-26 IMG_3628 기준: 진한 주황 대신 은은한 황금빛 노을 + 뿌연 골짜기 박무, 대기 원근이 살아있는 따뜻한 크림빛 하늘
  watchtower: Object.freeze({
    sunDir: [-0.50, 0.23, -0.56], sunColor: 0xffd49c, sunIntensity: 3.45,
    skyTop: 0x7c88a2, skyMid: 0xd6b696, skyHorizon: 0xffe3b9, skyGround: 0xc9aa88,
    fogColor: 0xe6c9a4, fogDensity: 0.0052,
    hemiSky: 0xb4bfd4, hemiGround: 0x6a5646, hemiIntensity: 0.96,
    fillColor: 0x98a4c2, fillIntensity: 0.70, bounceColor: 0xffb47c, bounceIntensity: 0.32,
    ambColor: 0x594b41, ambIntensity: 0.52, exposure: 1.26,
    focus: [114, 8.5, 0.5], shadowExtent: 30
  })
});

/** 길·배치 닻 — 모든 소품이 이 표를 읽는다 */
export const LAYOUT = Object.freeze({
  gate: Object.freeze({ x: 1.6, z: 1.4 }),
  bridge: Object.freeze({ x: 25.6, z: 2.7, len: 6.4, width: 2.7 }),
  camp: Object.freeze({ x: 68.6, z: -3.4 }),
  tower: Object.freeze({ x: 122.4, z: -2.4, r: 4.6, h: 11.2 }),
  arch: Object.freeze({ x: 113.4, z: 1.8, half: 2.2, h: 4.4 }),
  bossPost: Object.freeze({ x: 109.8, z: 1.4 }),
  // 군마 고삐 말뚝 — 기본 카메라(남서쪽)에서 망루·기둥·돌무더기에 가리지 않는 오른쪽 앞 길옆 열린 자리(2026-12-26 IMG_3628 구도)
  horsePost: Object.freeze({ x: 118.2, z: 8.2 }),
  // 무너진 천막 — 군마 뒤/옆으로 1.2~1.5m 물려 여백 확보(2026-12-26 고삐 보정 · 기존 120.5,12.2 에서 이동)
  tent: Object.freeze({ x: 121.9, z: 12.9, ry: -0.42 }),
  portal: Object.freeze({ x: 9.4, z: 3.5 }),
  dropsStage: Object.freeze({ x: 12.2, z: 2.2 }),
  paths: Object.freeze([
    Object.freeze({ id: 'east_trail', width: 2.9, pts: Object.freeze([
      Object.freeze([2.0, 1.4]), Object.freeze([7.5, 1.9]), Object.freeze([13.0, 2.7]), Object.freeze([19.5, 2.5]),
      Object.freeze([25.6, 2.7]), Object.freeze([31.5, 3.4]), Object.freeze([38.0, 2.4]), Object.freeze([44.5, 1.7]),
      Object.freeze([51.0, 1.4]), Object.freeze([58.0, 0.6]), Object.freeze([63.0, 0.8]), Object.freeze([68.6, 1.2]),
      Object.freeze([75.0, 0.4]), Object.freeze([82.0, 0.6]), Object.freeze([88.5, 1.4]), Object.freeze([95.0, 1.0]),
      Object.freeze([102.0, 1.8]), Object.freeze([108.5, 1.7]), Object.freeze([113.4, 1.8]), Object.freeze([116.5, 1.9])
    ]) }),
    Object.freeze({ id: 'camp_spur', width: 1.8, pts: Object.freeze([
      Object.freeze([66.8, 1.0]), Object.freeze([67.4, -0.8]), Object.freeze([68.2, -2.4])
    ]) })
  ]),
  // 2구역 소나무 숲 언덕 — 다층 수형 소나무 위주(참나무 약간). 길·야영지·구역 경계를 비운다
  trees: Object.freeze([
    Object.freeze({ x: 49.0, z: -9.0, species: 'pine', scale: 1.05, seed: 2101 }),
    Object.freeze({ x: 52.5, z: 13.5, species: 'pine', scale: 0.98, seed: 2102 }),
    Object.freeze({ x: 54.0, z: -13.0, species: 'pine', scale: 1.12, seed: 2103 }),
    Object.freeze({ x: 57.5, z: -8.5, species: 'pine', scale: 0.9, seed: 2104 }),
    Object.freeze({ x: 57.5, z: 12.5, species: 'pine', scale: 1.06, seed: 2105 }),
    Object.freeze({ x: 59.0, z: -7.0, species: 'pine', scale: 1.0, seed: 2106 }),
    Object.freeze({ x: 61.0, z: 9.0, species: 'pine', scale: 1.1, seed: 2107 }),
    Object.freeze({ x: 62.5, z: -15.0, species: 'pine', scale: 1.15, seed: 2108 }),
    Object.freeze({ x: 63.5, z: -4.5, species: 'pine', scale: 0.94, seed: 2109 }),
    Object.freeze({ x: 64.0, z: 14.5, species: 'pine', scale: 1.04, seed: 2110 }),
    Object.freeze({ x: 65.0, z: -10.5, species: 'oak', scale: 0.9, seed: 2111 }),
    Object.freeze({ x: 71.0, z: -10.0, species: 'pine', scale: 1.08, seed: 2112 }),
    Object.freeze({ x: 72.5, z: 6.5, species: 'pine', scale: 0.96, seed: 2113 }),
    Object.freeze({ x: 74.0, z: -6.0, species: 'pine', scale: 1.0, seed: 2114 }),
    Object.freeze({ x: 76.0, z: 11.0, species: 'pine', scale: 1.1, seed: 2115 }),
    Object.freeze({ x: 77.5, z: -13.0, species: 'pine', scale: 1.12, seed: 2116 }),
    Object.freeze({ x: 79.0, z: 4.5, species: 'pine', scale: 0.95, seed: 2117 }),
    Object.freeze({ x: 81.0, z: -5.5, species: 'pine', scale: 1.02, seed: 2118 }),
    Object.freeze({ x: 83.0, z: 9.5, species: 'pine', scale: 1.08, seed: 2119 }),
    Object.freeze({ x: 84.5, z: -11.5, species: 'oak', scale: 0.94, seed: 2120 }),
    Object.freeze({ x: 86.0, z: 3.5, species: 'pine', scale: 0.9, seed: 2121 }),
    Object.freeze({ x: 88.0, z: -6.5, species: 'pine', scale: 1.05, seed: 2122 }),
    Object.freeze({ x: 93.5, z: 19.5, species: 'pine', scale: 1.0, seed: 2123 }),
    Object.freeze({ x: 47.5, z: -2.0, species: 'oak', scale: 0.92, seed: 2124 }),
    // 1구역 먼 가장자리 소나무 몇 그루(초원 프레임)
    Object.freeze({ x: 36.0, z: -16.0, species: 'pine', scale: 1.0, seed: 2201 }),
    Object.freeze({ x: 40.0, z: 14.5, species: 'pine', scale: 0.95, seed: 2202 }),
    Object.freeze({ x: 33.0, z: 15.5, species: 'oak', scale: 0.96, seed: 2203 }),
    Object.freeze({ x: 14.0, z: -11.0, species: 'oak', scale: 0.9, seed: 2204 }),
    Object.freeze({ x: 42.0, z: -10.5, species: 'pine', scale: 1.04, seed: 2205 }),
    // 3구역 폐허 가장자리 소나무(아덴 실사 다층 수형) — 기본 카메라(남서쪽) 시야 중심을 비우고 좌우·뒤 사면을 프레임
    Object.freeze({ x: 94.5, z: -20.5, species: 'pine', scale: 0.95, seed: 2301 }),
    Object.freeze({ x: 95.0, z: 21.5, species: 'pine', scale: 0.92, seed: 2302 }),
    Object.freeze({ x: 98.5, z: 20.5, species: 'pine', scale: 1.0, seed: 2303 }),
    Object.freeze({ x: 100.0, z: -19.5, species: 'pine', scale: 1.1, seed: 2304 }),
    Object.freeze({ x: 105.5, z: -16.5, species: 'pine', scale: 1.05, seed: 2306 }),
    Object.freeze({ x: 109.5, z: 18.5, species: 'pine', scale: 1.08, seed: 2307 }),
    Object.freeze({ x: 112.0, z: -14.5, species: 'pine', scale: 0.98, seed: 2308 }),
    Object.freeze({ x: 117.0, z: 17.0, species: 'pine', scale: 1.02, seed: 2309 }),
    Object.freeze({ x: 119.0, z: -16.5, species: 'pine', scale: 1.1, seed: 2310 }),
    Object.freeze({ x: 126.0, z: 11.8, species: 'pine', scale: 0.96, seed: 2311 }),
    Object.freeze({ x: 127.0, z: 15.5, species: 'pine', scale: 1.04, seed: 2312 }),
    Object.freeze({ x: 131.5, z: -13.5, species: 'pine', scale: 1.0, seed: 2313 }),
    Object.freeze({ x: 132.5, z: 9.0, species: 'pine', scale: 0.92, seed: 2314 }),
    Object.freeze({ x: 108.5, z: 21.5, species: 'pine', scale: 0.9, seed: 2315 }),
    Object.freeze({ x: 126.0, z: -15.5, species: 'pine', scale: 1.06, seed: 2316 }),
    Object.freeze({ x: 95.0, z: -25.0, species: 'pine', scale: 0.94, seed: 2317 }),
    Object.freeze({ x: 136.5, z: 3.5, species: 'pine', scale: 1.02, seed: 2318 }),
    Object.freeze({ x: 134.0, z: -2.0, species: 'pine', scale: 0.96, seed: 2319 })
  ])
});

/* ── 다크엔진 자연 표준(nature_darkengine.js) 산포 기준표 ─────────────────────────────
 *  · 1~3구역 숲 = scatterLandscape(군락/빈 여백 · 침엽/활엽 패치 · 밑동 3단 · 제외 구역 100% 비움)
 *  · 발치 앞구릉(FarHillLayer0 r=106) 능선 링 숲 = createTreeLibrary 지오메트리 InstancedMesh(그림자 없음)
 *  · 제외 구역: 길 가장자리 4.4m · 길 양옆 시야 회랑 13m(개울가 버드나무 회랑 예외) · 3구역 고원 |z| 19.5m ·
 *    안뜰/야영지/성문·포탈/초원 중앙/나무다리 빈터 · 근거리 아덴 키트 나무 3.4m · 수레·모닥불·고사목 주변 */
export const NATURE_FOREST = Object.freeze({
  seed: 0x56beda27,
  bounds: Object.freeze({ minX: 4, maxX: 141, minZ: -42, maxZ: 42 }),
  treeCount: 140,
  rockPoolCount: 20,
  ridgeSeed: 0x91d6e,
  ridgeCount: 112,
  ridgeRingR: 106,
  ridgeCenter: Object.freeze({ x: 69, z: 0 }),
  shadowCenter: Object.freeze({ x: 72, z: 0 }),
  shadowDistance: 90,
  deepDeadChance: 0.14,
  clearings: Object.freeze([
    Object.freeze({ x: 115.5, z: 0.6, r: 14.5, label: '3구역 안뜰·전투 시야' }),
    Object.freeze({ x: 68.6, z: -3.4, r: 6.5, label: '중간 모닥불 야영지' }),
    Object.freeze({ x: 10.0, z: 2.8, r: 6.5, label: '성문·포탈·드랍 무대' }),
    Object.freeze({ x: 20.0, z: 2.6, r: 5.0, label: '초원 중앙' }),
    Object.freeze({ x: 25.6, z: 2.7, r: 4.5, label: '나무다리' })
  ])
});

/** 숲 허용 판정 — 길·개울·전투 시야·안뜰·소품·근거리 아덴 나무 자리를 비운다(시드 고정) */
export function forestAllowedAt(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const F = NATURE_FOREST;
  if (x < 8 || x > F.bounds.maxX - 1 || Math.abs(z) > F.bounds.maxZ - 1) return false;
  if (distToPath(x, z) < 4.4) return false;
  const dCorr = Math.abs(z - pathCenterZ(x));
  const dStreamX = distToStream(x, z);
  if (dCorr < 13.0 && dStreamX > 11.0) return false;     // 길 양옆 시야 회랑(개울가 버드나무 회랑은 허용)
  if (x > 92 && dCorr < 19.5) return false;               // 3구역 고원 열린 시야(기존 |z|<20 규칙)
  for (let i = 0; i < F.clearings.length; i++) {
    const c = F.clearings[i];
    if (Math.hypot(x - c.x, z - c.z) < c.r) return false;
  }
  for (let i = 0; i < LAYOUT.trees.length; i++) {
    const t = LAYOUT.trees[i];
    if (Math.hypot(x - t.x, z - t.z) < 3.4) return false;
  }
  if (Math.hypot(x - 100.2, z + 4.4) < 3.2) return false;   // 수레 잔해
  if (Math.hypot(x - 108.2, z + 3.7) < 3.0) return false;   // 전장 모닥불
  if (Math.hypot(x - 104.6, z - 3.7) < 2.4 || Math.hypot(x - 112.6, z - 4.25) < 2.4) return false;   // 길가 횃불
  const props = [[94.2, 5.6], [133.6, 1.2], [102.8, -5.6], [133.0, 13.2], [103.5, -10.5]];
  for (let i = 0; i < props.length; i++) if (Math.hypot(x - props[i][0], z - props[i][1]) < 2.6) return false;   // 고사목
  return true;
}

/** 충돌 기준표 — 경계 + 원형 충돌체 */
export const COLLISION = Object.freeze({
  bounds: Object.freeze({ minX: 2.6, maxX: 133, minZ: -30, maxZ: 28 }),
  circles: Object.freeze([
    Object.freeze({ id: 'gate_n', label: '성문 문주(북)', x: 1.9, z: -0.9, r: 0.62 }),
    Object.freeze({ id: 'gate_s', label: '성문 문주(남)', x: 1.9, z: 3.7, r: 0.62 }),
    Object.freeze({ id: 'portal', label: '마을 복귀 포탈', x: PORTAL.x, z: PORTAL.z, r: 0.9 }),
    Object.freeze({ id: 'bridge_n', label: '나무다리 난간(북)', x: 25.6, z: 1.35, r: 0.38 }),
    Object.freeze({ id: 'bridge_s', label: '나무다리 난간(남)', x: 25.6, z: 4.05, r: 0.38 }),
    Object.freeze({ id: 'campfire', label: '야영지 모닥불', x: 68.6, z: -3.4, r: 1.15 }),
    Object.freeze({ id: 'camp_cart', label: '야영지 수레', x: 65.4, z: -5.8, r: 1.2 }),
    Object.freeze({ id: 'camp_lantern', label: '야영지 등불 기둥', x: 70.6, z: -5.2, r: 0.32 }),
    Object.freeze({ id: 'tower', label: '낡은 망루', x: 122.4, z: -2.4, r: 5.0 }),
    Object.freeze({ id: 'tower_steps', label: '망루 문 앞 계단', x: 116.65, z: -2.4, r: 1.55 }),
    Object.freeze({ id: 'arch_n', label: '무너진 아치 기둥(북)', x: 113.4, z: -0.4, r: 0.66 }),
    Object.freeze({ id: 'arch_s', label: '무너진 아치 기둥(남)', x: 113.4, z: 4.0, r: 0.66 }),
    Object.freeze({ id: 'pillar_1', label: '부러진 기둥 1', x: 110.4, z: -3.2, r: 0.55 }),
    Object.freeze({ id: 'pillar_2', label: '부러진 기둥 2', x: 110.9, z: 6.0, r: 0.55 }),
    Object.freeze({ id: 'pillar_3', label: '부러진 기둥 3', x: 118.6, z: 6.2, r: 0.55 }),
    Object.freeze({ id: 'brazier_1', label: '화로 1', x: 116.25, z: -4.6, r: 0.55 }),
    Object.freeze({ id: 'brazier_2', label: '화로 2', x: 116.25, z: 0.05, r: 0.55 }),
    Object.freeze({ id: 'flagpole', label: '붉은 깃발 기둥', x: 115.4, z: -7.55, r: 0.4 }),
    Object.freeze({ id: 'horse_post', label: '군마 고삐 말뚝', x: LAYOUT.horsePost.x, z: LAYOUT.horsePost.z, r: 0.6 }),
    Object.freeze({ id: 'boss', label: '정찰대장', x: 109.8, z: 1.4, r: 0.75 }),
    Object.freeze({ id: 'dead_tree_1', label: '앙상한 나무 1', x: 103.5, z: -10.5, r: 0.5 }),
    Object.freeze({ id: 'dead_tree_2', label: '앙상한 나무 2', x: 133.0, z: 13.2, r: 0.5 }),
    Object.freeze({ id: 'campfire_3', label: '전장 모닥불', x: 108.2, z: -3.7, r: 0.72 }),
    Object.freeze({ id: 'cart_wreck', label: '수레 잔해', x: 100.2, z: -4.4, r: 1.5 }),
    Object.freeze({ id: 'tent_ruin', label: '무너진 천막', x: LAYOUT.tent.x, z: LAYOUT.tent.z, r: 2.1 }),
    Object.freeze({ id: 'rubble_s', label: '망루 붕괴 돌무더기(남)', x: 122.4, z: 3.6, r: 1.8 })
  ])
});

/** 점(x,z)이 경계 밖이거나 원형 충돌체(반경 r 여유)에 걸리면 해당 id(경계는 'bounds'). NaN 등은 'invalid'. */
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

/* ── 마을 안전선 경계 가드 (박지훈 님 12/25 확정: "몹들이 마을로 못 들어오게 해") ──────────────
 * 동쪽 목책 문(x≈1.9) 바깥 사냥터 경계선 VILLAGE_SAFE_X 보다 서쪽은 마을 안전구역 — 추격 중인
 * 몬스터가 안전선에 닿으면 리쉬 해제(leashBroken) → 스폰으로 복귀(returnToSpawn). */
export const VILLAGE_SAFE_X = 5.0;
export const MOB_LEASH = Object.freeze({
  safeX: VILLAGE_SAFE_X, safeBuffer: 0.4, maxLeash: 26,
  minX: VILLAGE_SAFE_X + 0.4, maxX: 132, minZ: -29, maxZ: 27
});

/** 점(x,z)이 마을 안전구역(안전선 서쪽)인가 — 비유한 좌표는 보수적으로 true(마을 취급) */
export function isVillageSafeZone(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  return x < VILLAGE_SAFE_X;
}

/** 몬스터 좌표를 사냥터 안으로 강제 — 안전선 도달 시 리쉬 해제·스폰 복귀, 최대 리쉬(26m) 이탈 시에도 복귀.
 *  반환: { x, z, clamped, leashBroken, returning, reason, returnToSpawn, inVillageSafeZone } */
export function clampMobToField(x, z, spawn = null) {
  const mb = MOB_LEASH;
  const hasSpawn = !!spawn && Number.isFinite(spawn.x) && Number.isFinite(spawn.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    const sx = hasSpawn ? spawn.x : mb.safeX + 8, sz = hasSpawn ? spawn.z : 1.5;
    return { x: sx, z: sz, clamped: true, leashBroken: true, returning: true, reason: 'invalid', returnToSpawn: { x: sx, z: sz }, inVillageSafeZone: true };
  }
  let cx = clamp(x, mb.minX, mb.maxX), cz = clamp(z, mb.minZ, mb.maxZ);
  let leashBroken = false, reason = null;
  if (x < mb.minX) { leashBroken = true; reason = 'village_safe_line'; }
  else if (cx !== x || cz !== z) reason = 'field_bounds';
  if (hasSpawn) {
    const d = Math.hypot(cx - spawn.x, cz - spawn.z);
    if (d > mb.maxLeash) { leashBroken = true; reason = 'max_leash'; cx = spawn.x; cz = spawn.z; }
  }
  const returning = leashBroken && hasSpawn;
  return {
    x: cx, z: cz, clamped: cx !== x || cz !== z, leashBroken, returning, reason,
    returnToSpawn: returning ? { x: spawn.x, z: spawn.z } : null,
    inVillageSafeZone: isVillageSafeZone(x, z)
  };
}

/** 스폰 좌표 — 3구역 진입점 · 안전지대 부활점 · 몬스터/보스 스폰 */
export const SPAWNS = Object.freeze({
  fromTown: Object.freeze({ x: 4.2, z: 1.5, y: getTerrainHeight(4.2, 1.5), yaw: -Math.PI / 2 }),
  portalApproach: Object.freeze({ x: PORTAL.approach.x, z: PORTAL.approach.z, y: getTerrainHeight(PORTAL.approach.x, PORTAL.approach.z), yaw: Math.PI }),
  meadowCenter: Object.freeze({ x: 20.0, z: 2.5, y: getTerrainHeight(20.0, 2.5), yaw: -Math.PI / 2 }),
  bridgeEast: Object.freeze({ x: 30.0, z: 3.2, y: getTerrainHeight(30.0, 3.2), yaw: -Math.PI / 2 }),
  safeCampRespawn: Object.freeze({ x: 68.6, z: -1.4, y: getTerrainHeight(68.6, -1.4), yaw: Math.PI / 2 + 0.5 }),
  zone3Approach: Object.freeze({ x: 96.0, z: 1.0, y: getTerrainHeight(96.0, 1.0), yaw: -Math.PI / 2 }),
  boss: Object.freeze({ x: 109.8, z: 1.4, y: getTerrainHeight(109.8, 1.4), yaw: -Math.PI / 2 + 0.16 }),
  monsters: Object.freeze([
    Object.freeze({ id: 'mouse-1', type: 'field_mouse', zone: 'meadow', label: '들쥐', x: 15.8, z: -2.2 }),
    Object.freeze({ id: 'mouse-2', type: 'field_mouse', zone: 'meadow', label: '들쥐', x: 21.4, z: 5.8 }),
    Object.freeze({ id: 'mouse-3', type: 'field_mouse', zone: 'meadow', label: '들쥐', x: 31.0, z: 0.2 }),
    Object.freeze({ id: 'slime-1', type: 'ash_slime', zone: 'meadow', label: '잿빛 슬라임', x: 22.0, z: 4.4 }),
    /* 2026-12-27 slime-2 좌표 보정 — 옛 (28.6, 6.4) 는 기본 쿼터뷰에서 slime-1 과 싸울 때 화면 우하단 스킬 버튼(11시 자리) 바로 뒤로 겹쳐 보였다
     * → 같은 초원 안에서 왼쪽·앞쪽으로 2m 여유(26.6, 5.4)로 이동 (slime-1 과 4.7m · slime-3 과 7.8m 간격 유지) */
    Object.freeze({ id: 'slime-2', type: 'ash_slime', zone: 'meadow', label: '잿빛 슬라임', x: 26.6, z: 5.4 }),
    Object.freeze({ id: 'slime-3', type: 'ash_slime', zone: 'meadow', label: '잿빛 슬라임', x: 34.4, z: 5.6 }),
    Object.freeze({ id: 'wolf-1', type: 'young_wolf', zone: 'pinehill', label: '어린 늑대', x: 71.8, z: 3.0 }),
    /* 2026-12-27 wolf-2 좌표 보정 — 옛 (74.6, −1.6) 은 ① 야영지 안전지대 원(r 7.4) 안이고 ② 기본 카메라(남동 뒤)에서
     * 바로 앞 소나무(76, 11) 수관 뒤로 놓여 잎에 얹힌 것처럼 보였다 → 길 북쪽 열린 잔디(수관·길·다른 몹과 2m+ 여유)로 이동 */
    Object.freeze({ id: 'wolf-2', type: 'young_wolf', zone: 'pinehill', label: '어린 늑대', x: 59.0, z: -2.5 }),
    Object.freeze({ id: 'goblin-1', type: 'goblin', zone: 'pinehill', label: '고블린', x: 59.6, z: 4.4 }),
    Object.freeze({ id: 'goblin-2', type: 'goblin', zone: 'pinehill', label: '고블린', x: 80.4, z: 3.6 })
  ])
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
function ihash2(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function pn(u, v, px, py, seed) {
  const x = u * px, y = v * py;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wx = ((xi % px) + px) % px, wy = ((yi % py) + py) % py;
  const wx1 = (wx + 1) % px, wy1 = (wy + 1) % py;
  const a = ihash2(wx, wy, seed), b = ihash2(wx1, wy, seed), c = ihash2(wx, wy1, seed), d = ihash2(wx1, wy1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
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
    return { map: mkDataTex(albedo, N, true), normalMap: mkDataTex(nrm, N, false), roughnessMap: mkDataTex(rough, N, false) };
  }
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
   절차 PBR 텍스처 — 초원 잔디 · 흙길 · 개울 물결 · 풍화 석조 · 이끼 석조 ·
   목재(널빤지/들보/통나무) · 나무껍질 · 털 · 붉은 천(깃발) + 알파 카드
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTextures(factory) {
  const { createPBR, createAlphaTex } = factory;
  function voronoi(u, v, cells, seed) {
    const x = u * cells, y = v * cells;
    const xi = Math.floor(x), yi = Math.floor(y);
    let d1 = 9, d2 = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox, cy = yi + oy;
      const wxc = ((cx % cells) + cells) % cells, wyc = ((cy % cells) + cells) % cells;
      const px = cx + 0.5 + (ihash2(wxc, wyc, seed) - 0.5) * 0.86;
      const py = cy + 0.5 + (ihash2(wxc, wyc, seed + 17) - 0.5) * 0.86;
      const d = Math.hypot(x - px, y - py);
      if (d < d1) { d2 = d1; d1 = d; id = wxc + wyc * cells; }
      else if (d < d2) { d2 = d; }
    }
    return { d1, d2, id, edge: d2 - d1 };
  }
  const T = {};

  /* 1) 초원 잔디 — 올리브·골든 그린 큰 패치 + 바람결 잎결 + 햇빛 팁 */
  T.grass = createPBR(256, (u, v) => {
    const n1 = pfbm(u, v, 2, 2, 11, 3);
    const n2 = pfbm(u, v, 5, 5, 37, 2);
    const blades = pn(u, v, 96, 26, 53) * 0.55 + pn(u, v, 54, 18, 71) * 0.45;
    const fine = pn(u, v, 128, 128, 97);
    const t = smoothstep01((n1 - 0.35) / 0.35);
    let r = lerp(76, 110, t), g = lerp(118, 150, t), b = lerp(48, 64, t);
    const yel = smoothstep01((n2 - 0.52) / 0.3) * 0.28;
    r = lerp(r, 142, yel); g = lerp(g, 160, yel); b = lerp(b, 74, yel);
    const deep = smoothstep01((0.45 - n2) / 0.26) * 0.3;
    r = lerp(r, 58, deep); g = lerp(g, 100, deep); b = lerp(b, 44, deep);
    const sh = 0.88 + 0.22 * blades + 0.08 * (fine - 0.5);
    r *= sh; g *= sh; b *= sh;
    const tip = Math.max(0, pn(u, v, 90, 30, 131) - 0.72) * 3.2;
    r += 28 * tip; g += 36 * tip; b += 14 * tip;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.3 + blades * 0.55 + fine * 0.1, rough: 0.86 + 0.1 * fine };
  }, { strength: 1.9 });

  /* 2) 짓밟힌 흙길 — 밝은 모래흔 흙 · 자갈 · 습기 밴 패치 */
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

  /* 3) 이끼 낀 판석 바닥 — 보로노이 판석 + 이음매 흙 + 습한 이끼 */
  T.cobble = createPBR(256, (u, v) => {
    const vo = voronoi(u, v, 6, 311);
    const stone = smoothstep01((vo.edge - 0.035) / 0.08);
    const hsh = ihash2(vo.id, 7, 331);
    const shade = 0.78 + 0.42 * hsh;
    const tone = ihash2(vo.id, 13, 337);
    let r = 128 * shade * (0.95 + 0.12 * tone), g = 120 * shade, b = 108 * shade * (1.06 - 0.14 * tone);
    const grain = pn(u, v, 60, 60, 347);
    const sh = 0.88 + 0.22 * grain;
    r *= sh; g *= sh; b *= sh;
    const mr = 74 + 20 * grain, mg = 68 + 18 * grain, mb = 58 + 14 * grain;
    r = lerp(mr, r, stone); g = lerp(mg, g, stone); b = lerp(mb, b, stone);
    const mossN = pfbm(u, v, 3, 3, 355, 2);
    const moss = smoothstep01((mossN - 0.52) / 0.16) * (1 - stone * 0.82);
    r = lerp(r, 66, moss * 0.85); g = lerp(g, 90, moss * 0.85); b = lerp(b, 42, moss * 0.85);
    const dome = Math.sqrt(Math.max(0, stone));
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.18 + dome * 0.62 + grain * 0.08 + moss * 0.05, rough: lerp(0.96, 0.68 + 0.14 * grain, stone) };
  }, { strength: 3.0 });

  /* 4) 풍화된 석조 블록 — 불규칙 가로 줄 + 줄눈 + 균열 (망루·아치·기둥) */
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
    const shade = 0.74 + 0.46 * hsh;
    const tone = ihash2(id, 9, 419);
    let r = 138 * shade * (0.95 + 0.12 * tone), g = 128 * shade, b = 114 * shade * (1.05 - 0.14 * tone);
    const grain = pn(u, v, 70, 70, 431);
    const sh = 0.86 + 0.26 * grain;
    r *= sh; g *= sh; b *= sh;
    const mr = 58 + 20 * grain, mg = 52 + 18 * grain, mb = 44 + 14 * grain;
    r = lerp(mr, r, stone); g = lerp(mg, g, stone); b = lerp(mb, b, stone);
    const mossN = pfbm(u, v, 2, 3, 439, 2);
    const moss = smoothstep01((mossN - 0.56) / 0.14) * (1 - stone * 0.8);
    r = lerp(r, 62, moss * 0.8); g = lerp(g, 84, moss * 0.8); b = lerp(b, 42, moss * 0.8);
    const dome = Math.sqrt(Math.max(0, stone));
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.15 + dome * 0.6 + grain * 0.1, rough: lerp(0.96, 0.72 + 0.12 * grain, stone) };
  }, { strength: 3.0 });

  /* 5) 풍화된 목재 널빤지 — 세로널 + 나뭇결 + 옹이 + 균열 */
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
    const grey = smoothstep01((pfbm(u, v, 3, 2, 547, 2) - 0.5) / 0.25) * 0.38;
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

  /* 6) 들보·기둥용 짙은 참나무 */
  T.beam = createPBR(256, (u, v) => {
    const g1 = pfbm(u, v, 30, 3, 601, 2);
    const g2 = pn(u, v, 16, 2, 607);
    const rings = 0.5 + 0.5 * Math.sin((g2 * 4.6 + g1 * 3.4) * 6.28318);
    const wear = pfbm(u, v, 5, 3, 613, 2);
    let r = 108, g = 74, b = 46;
    const sh = 0.76 + 0.36 * g1 + 0.14 * rings * (g1 - 0.35);
    r *= sh; g *= sh * 0.96; b *= sh * 0.9;
    const worn = smoothstep01((wear - 0.5) / 0.22) * 0.35;
    r = lerp(r, 140, worn); g = lerp(g, 116, worn); b = lerp(b, 86, worn);
    const crackN = Math.abs(pn(u, v, 26, 3, 617) - 0.5);
    const crack = smoothstep01((0.02 - crackN) / 0.012);
    r *= 1 - crack * 0.5; g *= 1 - crack * 0.5; b *= 1 - crack * 0.5;
    return { r: c8(r), g: c8(g), b: c8(b), h: clamp(0.35 + g1 * 0.3 + rings * 0.08 - crack * 0.2, 0, 1), rough: 0.8 + 0.14 * (1 - g1) };
  }, { strength: 2.6 });

  /* 7) 통나무 — 햇빛에 바랜 꿀빛 통나무결 */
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

  /* 8) 나무껍질 */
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

  /* 9) 짐승 털 — 어린 늑대 · 군마 · 들쥐 결 */
  T.fur = createPBR(128, (u, v) => {
    const n1 = pn(u, v, 40, 12, 951) * 0.5 + pn(u, v, 24, 8, 953) * 0.5;
    const n2 = pfbm(u, v, 4, 4, 957, 2);
    let r = 150, g = 106, b = 62;
    const sh = 0.7 + 0.5 * n1 + 0.18 * (n2 - 0.5);
    r *= sh; g *= sh * 0.95; b *= sh * 0.82;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.4 + n1 * 0.3, rough: 0.9 + 0.06 * n2 };
  }, { strength: 1.8 });

  /* 10) 붉은 깃발 천 — 직조 결 + 바랜 얼룩 + 구멍 자국 */
  T.banner = createPBR(256, (u, v) => {
    const weave = (Math.sin(u * 420) * 0.5 + Math.sin(v * 420) * 0.5) * 0.06;
    const n1 = pfbm(u, v, 3, 4, 1101, 3);
    const n2 = pfbm(u, v, 8, 10, 1109, 2);
    let r = 124, g = 34, b = 28;
    const sh = 0.78 + 0.34 * n1 + weave;
    r *= sh; g *= sh; b *= sh;
    const fade = smoothstep01((n2 - 0.5) / 0.3) * 0.45;
    r = lerp(r, 150, fade); g = lerp(g, 108, fade); b = lerp(b, 84, fade);
    const hole = smoothstep01((0.36 - pfbm(u, v, 5, 6, 1117, 2)) / 0.05);
    r = lerp(r, 30, hole * 0.7); g = lerp(g, 14, hole * 0.7); b = lerp(b, 12, hole * 0.7);
    return { r: c8(r), g: c8(g), b: c8(b), h: clamp(0.5 + weave * 2 + (n1 - 0.5) * 0.3 - hole * 0.3, 0, 1), rough: 0.95 };
  }, { strength: 1.6 });

  /* 11) 개울 물결 — 흐르는 잔물결 알베도(노멀 강하게) */
  T.water = createPBR(256, (u, v) => {
    const w1 = pfbm(u, v, 5, 9, 1201, 3);
    const w2 = pn(u, v, 18, 42, 1211);
    const ripple = 0.5 + 0.5 * Math.sin((w1 * 4.0 + w2 * 2.2) * 6.28318);
    let r = lerp(58, 104, w1), g = lerp(96, 140, w1), b = lerp(108, 150, w1);
    const glint = Math.pow(ripple, 4.0) * 0.5;
    r += 90 * glint; g += 96 * glint; b += 88 * glint;
    return { r: c8(r), g: c8(g), b: c8(b), h: 0.25 + ripple * 0.55 + w2 * 0.2, rough: 0.16 + 0.1 * (1 - ripple) };
  }, { strength: 2.4 });

  /* ── 알파/그라디언트 텍스처 ── */
  T.glow = createAlphaTex(64, 64, (u, v) => {
    const dx = u * 2 - 1, dy = v * 2 - 1;
    const d = Math.max(0, 1 - Math.hypot(dx, dy));
    return [255, 255, 255, Math.round(Math.pow(d, 1.9) * 255)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  T.blob = createAlphaTex(64, 64, (u, v) => {
    const dx = u * 2 - 1, dy = v * 2 - 1;
    const d = Math.max(0, 1 - Math.hypot(dx, dy));
    return [0, 0, 0, Math.round(Math.pow(d, 1.5) * 255)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  T.ribbonAlpha = createAlphaTex(64, 8, (u) => {
    const a = Math.min(smoothstep01(u / 0.28), smoothstep01((1 - u) / 0.28));
    const g8 = Math.round(a * 255);
    return [g8, g8, g8, 255];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping });

  T.discAlpha = createAlphaTex(96, 96, (u, v) => {
    const d = Math.hypot(u * 2 - 1, v * 2 - 1);
    const a = 1 - smoothstep01((d - 0.84) / 0.14);
    const g8 = Math.round(a * 255);
    return [g8, g8, g8, 255];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  // 풀 포기 카드 — 아래에서 위로 뻗은 푸른 풀잎 16가닥
  T.blade = (() => {
    const W = 64, H = 64;
    const data = new Uint8Array(W * H * 4);
    const rng = mulberry32(0xb1ade);
    const blades = [];
    for (let i = 0; i < 16; i++) blades.push({ baseX: 0.5 + (rng() - 0.5) * 0.44, lean: (rng() - 0.5) * 0.46, len: 0.55 + rng() * 0.42, w: 0.022 + rng() * 0.018, tint: rng() });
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
          const cov = clamp((hw - Math.abs(u - cx)) * W * 0.5 + 0.5, 0, 1);
          if (cov > best) {
            best = cov;
            const gg = 0.55 + 0.45 * b.tint;
            br = lerp(50, 130, t) * gg; bg = lerp(100, 172, t) * gg; bb = lerp(38, 70, t) * gg;
          }
        }
        const i = (py * W + px) * 4;
        data[i] = c8(br); data[i + 1] = c8(bg); data[i + 2] = c8(bb); data[i + 3] = Math.round(best * 255);
      }
    }
    return factory.register(Object.assign(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), {
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  // 마른 갈대·억새 카드 — 노을에 물든 금갈색 줄기 14가닥 + 이삭 (3구역 고원·언덕 풀숲)
  T.reed = (() => {
    const W = 64, H = 64;
    const data = new Uint8Array(W * H * 4);
    const rng = mulberry32(0x2eed);
    const stalks = [];
    for (let i = 0; i < 14; i++) stalks.push({ baseX: 0.5 + (rng() - 0.5) * 0.5, lean: (rng() - 0.5) * 0.58, len: 0.6 + rng() * 0.4, w: 0.015 + rng() * 0.015, tint: rng(), head: rng() < 0.55 });
    for (let py = 0; py < H; py++) {
      const v = (py + 0.5) / H;
      for (let px = 0; px < W; px++) {
        const u = (px + 0.5) / W;
        let best = 0, br = 0, bg = 0, bb = 0;
        for (let i = 0; i < stalks.length; i++) {
          const s = stalks[i];
          const t = v / s.len;
          if (t < 0 || t > 1) continue;
          const cx = s.baseX + s.lean * t * t;
          const hw = s.w * (1 - t * 0.72);
          let cov = clamp((hw - Math.abs(u - cx)) * W * 0.5 + 0.5, 0, 1);
          if (s.head && t > 0.82) cov = Math.max(cov, clamp((0.03 - Math.abs(u - cx - 0.012)) * W * 0.5 + 0.5, 0, 1) * clamp((t - 0.82) * 16, 0, 1));
          if (cov > best) {
            best = cov;
            const gg = 0.72 + 0.28 * s.tint;
            br = lerp(112, 214, t) * gg; bg = lerp(96, 176, t) * gg; bb = lerp(52, 108, t) * gg;
          }
        }
        const i = (py * W + px) * 4;
        data[i] = c8(br); data[i + 1] = c8(bg); data[i + 2] = c8(bb); data[i + 3] = Math.round(best * 255);
      }
    }
    return factory.register(Object.assign(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), {
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  // 들꽃 카드 — 흰·노랑 꽃송이 3개
  T.flower = (() => {
    const W = 64, H = 64;
    const data = new Uint8Array(W * H * 4);
    const heads = [[0.36, 0.66, [250, 244, 226]], [0.56, 0.82, [252, 216, 112]], [0.66, 0.58, [244, 238, 220]]];
    for (let py = 0; py < H; py++) {
      const v = (py + 0.5) / H;
      for (let px = 0; px < W; px++) {
        const u = (px + 0.5) / W;
        let r = 70, g = 96, b = 40, a = 0;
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
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  // 잎 뭉치 카드(관목·폴백 수관)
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
          const cov = clamp((1 - Math.hypot(lx, ly)) * 5 + 0.5, 0, 1);
          if (cov > best) { best = cov; br = 62 * l.shade + 18; bg = 108 * l.shade + 14; bb = 38 * l.shade; }
        }
        const i = (py * W + px) * 4;
        data[i] = c8(br); data[i + 1] = c8(bg); data[i + 2] = c8(bb); data[i + 3] = Math.round(best * 255);
      }
    }
    return factory.register(Object.assign(new THREE.DataTexture(data, W, H, THREE.RGBAFormat), {
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, needsUpdate: true
    }));
  })();

  // 그을음·이끼 얼룩 데칼 — 망루 벽면 노화 자국(가산 아님 · 알파 블랏)
  T.soot = createAlphaTex(64, 64, (u, v) => {
    const n = pfbm(u, v * 0.55, 5, 3, 811, 3);
    const streak = pn(u, v, 16, 2, 817);
    const edge = Math.min(Math.min(u, 1 - u) * 5.0, Math.min(v * 5.0, (1 - v) * 2.4));
    const a = clamp((n * 0.9 + streak * 0.4 - 0.52) * 2.1, 0, 1) * clamp(edge, 0, 1);
    return [22, 17, 13, Math.round(a * 215)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  T.mossStain = createAlphaTex(64, 64, (u, v) => {
    const n = pfbm(u, v, 6, 6, 823, 3);
    const d = Math.hypot(u * 2 - 1, v * 2 - 1);
    const a = clamp((n - 0.42) * 2.4, 0, 1) * clamp((0.96 - d) * 2.6, 0, 1);
    return [50, 66, 38, Math.round(a * 205)];
  }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });

  return T;
}

/* ═══════════════════════════════════════════════════════════════════════════
   지오메트리 헬퍼 · 배치 병합기
   ═══════════════════════════════════════════════════════════════════════════ */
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
function cylGeo(rTop, rBot, h, radial = 10, open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radial, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ, uv.getY(i) * h);
  return g;
}
function bevelBoxGeo(w, h, d, bevel = 0.02) {
  const b = Math.min(bevel, w * 0.24, h * 0.24, d * 0.42);
  const sw = Math.max(0.002, w - 2 * b), sh = Math.max(0.002, h - 2 * b), sd = Math.max(0.002, d - 2 * b);
  const shape = new THREE.Shape();
  shape.moveTo(-sw / 2, -sh / 2); shape.lineTo(sw / 2, -sh / 2); shape.lineTo(sw / 2, sh / 2); shape.lineTo(-sw / 2, sh / 2); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: sd, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -sd / 2);
  return g;
}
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
function mM(x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.setPosition(x, y, z);
  return m;
}
function mMul(a, b) { return new THREE.Matrix4().multiplyMatrices(a, b); }
function place(geo, x, y, z, rx = 0, ry = 0, rz = 0) { geo.applyMatrix4(mM(x, y, z, rx, ry, rz)); return geo; }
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
   재질 — 절차 PBR(알베도+노멀+거칠기) · 타일 크기(m) · 발광(화로·창)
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
  pbr('cobble', T.cobble, 2.4, { normalScale: new THREE.Vector2(1.3, 1.3), color: 0xd8c8b2 });
  pbr('stone', T.stone, 1.7, { normalScale: new THREE.Vector2(1.4, 1.4), color: 0xc4cad2 });
  pbr('stoneDark', T.stone, 1.7, { normalScale: new THREE.Vector2(1.4, 1.4), color: 0x989ea6 });
  pbr('stoneMoss', T.stone, 1.7, { normalScale: new THREE.Vector2(1.4, 1.4), color: 0x92a488 });
  pbr('timber', T.timber, 1.6);
  pbr('timberDark', T.timber, 1.6, { color: 0xb09a80 });
  pbr('beam', T.beam, 1.35, { normalScale: new THREE.Vector2(1.3, 1.3) });
  pbr('log', T.log, 2.0, { normalScale: new THREE.Vector2(1.25, 1.25) });
  /* 2026-12-31 경계선 스무스 — 개울에 닿는 나무다리 기둥 하단 전용 '젖은 목재'(수면 위 0.42m 만 어둡게·광택). 텍스처 +0. */
  M.logWet = M.log.clone();
  M.logWet.name = 'logWet';
  {
    const uWetY = { value: -1e3 };
    M.logWet.userData.wetUniform = uWetY;
    M.logWet.onBeforeCompile = (sh) => {
      sh.uniforms.uWetY = uWetY;
      sh.vertexShader = 'varying float vLwY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLwY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'uniform float uWetY;\nvarying float vLwY;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n  float lwWet = 1.0 - smoothstep(0.0, 0.42, vLwY - uWetY);\n  diffuseColor.rgb *= mix(1.0, 0.40, lwWet);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= mix(1.0, 0.42, lwWet);');
    };
    M.logWet.customProgramCacheKey = () => 'eastfieldLogWetV1';
  }
  pbr('bark', T.bark, 1.4);
  pbr('fur', T.fur, 0.7);
  pbr('banner', T.banner, 1.4, { side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.0, 1.0) });
  pbr('water', T.water, 3.2, { normalScale: new THREE.Vector2(1.5, 1.5), color: 0xbfd6e2, roughness: 0.34, metalness: 0.08, transparent: true, opacity: 0.86 });

  std('iron', { color: 0x2c2a28, roughness: 0.52, metalness: 0.72 });
  std('ironDark', { color: 0x1b1a19, roughness: 0.6, metalness: 0.6 });
  std('steel', { color: 0x9aa1aa, roughness: 0.32, metalness: 0.85 });
  std('brass', { color: 0xb08a3c, roughness: 0.38, metalness: 0.85 });
  std('rope', { color: 0x9a855d, roughness: 1.0 });
  std('clothRed', { color: 0x7d2e24, roughness: 0.92, side: THREE.DoubleSide });
  std('clothCream', { color: 0xd6c6a2, roughness: 0.94, side: THREE.DoubleSide });
  std('dark', { color: 0x0e0b08, roughness: 0.9 });
  std('ash', { color: 0x1b1815, roughness: 0.95 });
  std('hay', { color: 0xc9a85a, roughness: 0.95 });
  std('leather', { color: 0x5e3f28, roughness: 0.86 });
  std('plateBoss', { color: 0x606b7e, roughness: 0.33, metalness: 0.55 });
  std('plateBossDark', { color: 0x3a4150, roughness: 0.4, metalness: 0.5 });
  std('trimBoss', { color: 0xd2a655, roughness: 0.34, metalness: 0.72 });
  std('capeBoss', { color: 0xa62a22, roughness: 0.9, side: THREE.DoubleSide });
  std('stick', { color: 0x7a5a3a, roughness: 0.95 });
  return M;
}
/* ═══════════════════════════════════════════════════════════════════════════
   하늘(구역별 그라디언트 + 태양 글로우 + 구름결) · 조명(태양 키라이트 + 하늘 채움 + 반사광)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildSkyAndLights(ctx) {
  const scene = ctx.scene;
  const sunDir = new THREE.Vector3(0.42, 0.55, 0.50).normalize();
  ctx.sunDir = sunDir;
  const skyGeo = ctx.track(new THREE.SphereGeometry(320, 32, 16));
  const skyMat = ctx.track(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTop: { value: new THREE.Color(0x6f9fd4) },
      uMid: { value: new THREE.Color(0xf3c795) },
      uHorizon: { value: new THREE.Color(0xffe3b8) },
      uGround: { value: new THREE.Color(0xe6bb8a) },
      uTime: { value: 0 }
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uSunDir, uTop, uMid, uHorizon, uGround;',
      'uniform float uTime;',
      'varying vec3 vDir;',
      'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
      'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
      '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
      '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
      'float fbm4(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s; }',
      'float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.07 + vec2(5.1, 13.4); a *= 0.5; } return s; }',
      'void main(){',
      '  vec3 d = normalize(vDir);',
      '  float h = d.y;',
      '  vec3 sd = normalize(uSunDir);',
      '  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.18, h));',
      '  col = mix(col, uTop, smoothstep(0.14, 0.68, h));',
      '  float sdot = max(dot(d, sd), 0.0);',
      // 2026-12-26 IMG_3628 기준 — 진한 주황 대신 은은한 황금빛 햇살(크림-골드 글로우)
      '  col += vec3(1.0, 0.84, 0.58) * (pow(sdot, 6.0) * 0.30 + pow(sdot, 40.0) * 0.62 + pow(sdot, 320.0) * 2.1);',
      '  float warm = clamp((uMid.r - uMid.b) * 1.5 + (uHorizon.r - uHorizon.b) * 0.5, 0.0, 1.0);',
      '  float skyMask = smoothstep(0.008, 0.075, h);',
      '  vec2 cuv = d.xz / max(h + 0.10, 0.06);',
      '  vec2 puv = cuv * 0.80 + vec2(uTime * 0.008, 0.0);',
      '  float cb = fbm4(puv * 1.20 + vec2(3.1, 7.4));',
      '  float cd = fbm3(puv * 3.20 - vec2(1.7, 4.2));',
      '  float puff = smoothstep(0.44, 0.72, cb * 0.84 + cd * 0.34);',
      '  vec2 suv = vec2(cuv.x * 0.30 + uTime * 0.006, cuv.y * 1.45);',
      '  float streak = smoothstep(0.36, 0.60, fbm3(suv + vec2(9.3, 2.6)) * 0.80 + cb * 0.42);',
      '  float cov = mix(puff, streak, clamp(warm * 1.35, 0.0, 1.0)) * skyMask * 0.90;',
      // 2026-12-26 IMG_3628 구름 — 햇살 받은 따뜻한 크림-골드 윗면 + 회자줏빛 그늘 아랫면
      '  float cloudShade = fbm3(puv * 2.20 + vec2(7.7, 1.3));',
      '  vec3 cloudLit = mix(vec3(1.0, 0.86, 0.70), uHorizon, 0.35);',
      '  vec3 cloudDark = mix(vec3(0.30, 0.25, 0.25), uTop, 0.40);',
      '  float litF = smoothstep(0.34, 0.72, cb * 0.58 + cloudShade * 0.52);',
      '  vec3 ccol = mix(cloudDark, cloudLit, clamp(litF * (0.55 + 0.45 * clamp(warm * 1.4, 0.0, 1.0)), 0.0, 1.0));',
      '  col = mix(col, ccol, cov * 0.82);',
      '  col = mix(uGround, col, smoothstep(-0.14, 0.01, h));',
      // 선형(uniform Color = Linear) → sRGB 출력. 하늘·구릉·산맥 셰이더가 같은 인코딩을 쓴다
      '  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n')
  }));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'SkyDome';
  sky.frustumCulled = false;
  scene.add(sky);
  ctx.sky = sky;
  ctx.skyMat = skyMat;

  scene.fog = new THREE.FogExp2(0xf0c794, 0.0042);

  const hemi = new THREE.HemisphereLight(0xc6dcf5, 0x8d7650, 1.12);
  hemi.name = 'HemiLight';
  scene.add(hemi);
  ctx.hemi = hemi;

  const focus = new THREE.Vector3(24, 0.5, 2);
  const sun = new THREE.DirectionalLight(0xffd49a, 3.6);
  sun.name = 'SunLight';
  sun.position.copy(focus).addScaledVector(sunDir, 78);
  sun.target.position.copy(focus);
  sun.castShadow = ctx.shadows !== false;
  const isLow = ctx.quality === 'low';
  sun.shadow.mapSize.set(isLow ? 1024 : 2048, isLow ? 1024 : 2048);
  sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.4;
  scene.add(sun);
  scene.add(sun.target);
  ctx.sun = sun;

  const fill = new THREE.DirectionalLight(0x9db8e0, 0.70);
  fill.name = 'FillLight'; fill.position.set(-28, 22, -24);
  scene.add(fill);
  const bounce = new THREE.DirectionalLight(0xffa773, 0.32);
  bounce.name = 'BounceLight'; bounce.position.set(12, 9, -34);
  scene.add(bounce);
  const amb = new THREE.AmbientLight(0x6a5648, 0.50);
  amb.name = 'AmbLight';
  scene.add(amb);
  ctx.fill = fill; ctx.bounce = bounce; ctx.amb = amb;

  // 태양 글로우 스프라이트 — 구역마다 태양 방향으로 옮긴다
  const glowTex = ctx.T.glow;
  const glowMat = ctx.track(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
  glowMat.name = 'sunGlowMat';
  const glow = new THREE.Sprite(glowMat);
  glow.name = 'SunGlow';
  glow.scale.set(110, 110, 1);
  glow.renderOrder = -3;
  scene.add(glow);
  ctx.sunGlow = glow;
}

/** 구역 대기 적용 — 조명·안개·하늘·노출·그림자 초점을 한 번에 맞춘다 */
function applyAtmosphere(ctx, zoneId, instant) {
  const a = ATMOS[zoneId] || ATMOS.meadow;
  const sunDir = ctx.sunDir.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize();
  const focus = new THREE.Vector3(a.focus[0], a.focus[1], a.focus[2]);
  ctx.sun.color.setHex(a.sunColor);
  ctx.sun.intensity = a.sunIntensity;
  ctx.sun.position.copy(focus).addScaledVector(sunDir, 78);
  ctx.sun.target.position.copy(focus);
  ctx.sun.target.updateMatrixWorld();
  const ext = a.shadowExtent || 32;
  ctx.sun.shadow.camera.left = -ext; ctx.sun.shadow.camera.right = ext;
  ctx.sun.shadow.camera.top = ext; ctx.sun.shadow.camera.bottom = -ext;
  ctx.sun.shadow.camera.updateProjectionMatrix();
  ctx.hemi.color.setHex(a.hemiSky); ctx.hemi.groundColor.setHex(a.hemiGround); ctx.hemi.intensity = a.hemiIntensity;
  ctx.fill.color.setHex(a.fillColor); ctx.fill.intensity = a.fillIntensity;
  ctx.bounce.color.setHex(a.bounceColor); ctx.bounce.intensity = a.bounceIntensity;
  ctx.amb.color.setHex(a.ambColor); ctx.amb.intensity = a.ambIntensity;
  if (ctx.scene.fog) { ctx.scene.fog.color.setHex(a.fogColor); ctx.scene.fog.density = a.fogDensity; }
  if (ctx.skyMat) {
    ctx.skyMat.uniforms.uSunDir.value.copy(sunDir);
    ctx.skyMat.uniforms.uTop.value.setHex(a.skyTop);
    ctx.skyMat.uniforms.uMid.value.setHex(a.skyMid);
    ctx.skyMat.uniforms.uHorizon.value.setHex(a.skyHorizon);
    ctx.skyMat.uniforms.uGround.value.setHex(a.skyGround);
  }
  if (ctx.sunGlow) {
    ctx.sunGlow.position.set(69 + sunDir.x * 265, sunDir.y * 265, sunDir.z * 265);
    ctx.sunGlow.material.color.setHex(a.sunColor);
  }
  // 발치 앞구릉 3겹 — 구역 대기에 맞춰 틴트(초원 중립 · 숲 연한 황토 · 망루 노을 갈색)
  if (ctx.farHills) {
    const ht = HILL_ZONE_TINT[zoneId] || 0xffffff;
    for (let i = 0; i < ctx.farHills.children.length; i++) {
      const hm = ctx.farHills.children[i];
      if (hm.material && hm.material.color) hm.material.color.setHex(ht);
    }
  }
  if (ctx.renderer) ctx.renderer.toneMappingExposure = a.exposure;
  ctx.exposure = a.exposure;
  ctx.activeZone = zoneId;
  tintVillageHorizon(ctx, zoneId);
}

/* ═══════════════════════════════════════════════════════════════════════════
   원경 구릉 3겹(발치 앞구릉) + 다크판타지 입체 음영 산맥 4겹
   — 2026-12-26 박지훈 님 "산맥도"(IMG_3621) + 마을(PR #775 / #782)과 동급:
     능선·사면을 실제 3D 격자(원둘레 288 × 사면 12행)로 올리고, 정점 법선을
     커스텀 셰이더에서 태양 방향(uSunDir)과 내적해 해 받는 면 / 그늘진 면을 입체 음영한다.
   · 하늘 셰이더(ctx.skyMat.uniforms)의 uSunDir·uTop·uMid·uHorizon 유니폼 객체를 공유
     → 초원(따뜻한 오후)·숲·망루(노을) 구역 대기에 산맥이 자동으로 따라간다.
   · 발치 높이 페이드 골짜기 안개 · 노을 능선 금빛 림라이트 · 공기 원근 헤이즈.
   · EffectComposer/블룸 없음 — 셰이더 1종 · 레이어당 1드로우콜.
   ═══════════════════════════════════════════════════════════════════════════ */
const HILL_ZONE_TINT = Object.freeze({ meadow: 0xffffff, pinehill: 0xdccdb6, watchtower: 0xb59279 });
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
  // 2026-12-26 박지훈 님 "뒷산은 저정도"(IMG_3628) → "돌산이네" · "각져서" · "뒷산 퀄리티 좀더 높이고" · "바로앞산은 저건 아니지":
  //   · 웅장하게 이어지는 능선 곡선 + 완만한 골짜기(스파이크 제거) · 산 하단~중턱 60~70% 숲 벨트 · 정상·급경사·노두만 암석
  //   · 도메인 워핑(fbm 비선형 왜곡)으로 규칙적인 수평 지층 줄무늬 제거 → 사선 절리·균열·탈루스 음영
  //   · 바위 4톤(회갈색 · 차콜 암벽 · 따뜻한 사암 하이라이트 · 어두운 숲 벨트) · 거리별 대기 원근(근경 진함 ↔ 원경 황금 박무)
  'uniform vec3 uSunDir, uTop, uMid, uHorizon, uFog, uRock, uTint;',
  'uniform float uHaze, uMistLo, uMistHi, uPeakH, uBaseY, uForest, uCliff, uNear;',
  'varying vec3 vN;',
  'varying vec3 vW;',
  'varying vec2 vUv;',
  'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
  'float ridgeN(vec2 p){ return pow(max(0.0, 1.0 - abs(2.0 * vnoise(p) - 1.0)), 2.0); }',
  'float fbm2(vec2 p){ return vnoise(p) * 0.62 + vnoise(p * 2.07 + vec2(7.1, 3.3)) * 0.38; }',
  // 도메인 워핑 — 규칙적인 수평 지층을 비틀어 사선 절리·바위 덩어리 결로 만든다
  'vec3 warpP(vec3 p){',
  '  vec2 w = p.xz * 0.021 + vec2(p.y * 0.010, p.y * 0.012);',
  '  float wx = fbm2(w + vec2(3.1, 7.7)) - 0.5;',
  '  float wy = fbm2(w * 1.9 + vec2(11.3, 2.9)) - 0.5;',
  '  float wz = fbm2(w * 3.3 + vec2(5.1, 13.7)) - 0.5;',
  '  return p + vec3(wx, wy, wz) * vec3(8.5, 6.5, 8.5);',
  '}',
  // 돌출 지형고(높이장) — 워핑 좌표(q)의 절리·균열·바위 덩어리를 따라 부푼다(범프 법선 미분용)
  'float rockH(vec3 q){',
  '  float a = vnoise(vec2(q.x * 0.40 + q.z * 0.33, q.y * 0.95));',
  '  float b = vnoise(vec2(q.x * 0.95 - q.z * 0.81, q.y * 2.15));',
  '  float c = ridgeN(vec2(q.x * 0.14 + q.z * 0.12, q.y * 0.20 + q.x * 0.06));',
  '  return a * 0.46 + b * 0.24 + c * 0.30;',
  '}',
  'void main(){',
  '  vec3 N = normalize(vN);',
  '  vec3 L = normalize(uSunDir);',
  '  vec3 V = normalize(cameraPosition - vW);',
  '  float warm = clamp((uMid.r - uMid.b) * 0.9 + (uHorizon.r - uHorizon.b) * 0.5, 0.0, 1.0);',
  '  float night = smoothstep(0.30, 0.80, -L.y);',
  '  float lowSun = 1.0 - smoothstep(0.03, 0.55, L.y);',
  '  float hN = clamp((vW.y - uBaseY) / max(1.0, uPeakH - uBaseY), 0.0, 1.0);',
  '  float slope = clamp(1.0 - N.y, 0.0, 1.0);',
  '  vec3 q = warpP(vW);',
  // 기운 사선 지층 — 도메인 워핑 + 경사 좌표라 규칙적 가로 줄무늬가 없다
  '  float tilt = dot(q.xz, vec2(0.16, 0.09)) + q.y * 0.10;',
  '  float bandA = fbm2(vec2(q.x * 0.050 + q.z * 0.040, q.y * 0.20 + tilt * 0.42));',
  '  float bandB = fbm2(vec2(q.x * 0.150 - q.z * 0.120, q.y * 0.52 + tilt * 0.75 + 4.3));',
  '  float strata = smoothstep(0.24, 0.80, bandA * 0.62 + bandB * 0.38);',
  // 사선 절리·균열 — 바위 덩어리를 가르는 날카로운 균열선
  '  float crag = ridgeN(vec2(q.x * 0.085 + q.z * 0.070, q.y * 0.115 + tilt * 0.30));',
  '  float crag2 = ridgeN(vec2(q.x * 0.235 - q.z * 0.195, q.y * 0.30 + tilt * 0.55 + 2.7));',
  '  float grain = fbm2(vec2(q.x * 0.62 + q.y * 0.9, q.z * 0.62 - q.y * 0.7));',
  // 탈루스(비탈 아래 쌓인 바위 부스러기) — 산 하단 완경사 얼룩
  '  float talus = (1.0 - smoothstep(0.05, 0.26, hN)) * smoothstep(0.42, 0.80, fbm2(q.xz * 0.06 + vec2(9.1, 4.2)));',
  // 절벽면 ↔ 완경사 — 급한 절벽·정상 부근만 민둥 바위 노두
  '  float cliff = smoothstep(uCliff - 0.12, uCliff + 0.24, slope + (strata - 0.5) * 0.16);',
  // 바위 4톤 — 회갈색 · 차콜 암벽 · 따뜻한 사암 하이라이트 · 어두운 숲 벨트
  '  vec3 rockGrey = uRock * (0.54 + 0.62 * strata + 0.28 * grain);',
  '  vec3 rockChar = mix(vec3(0.068, 0.074, 0.088), uRock * 0.46, 0.35);',
  '  vec3 rockSand = vec3(0.58, 0.435, 0.275) * (0.80 + 0.42 * strata + 0.18 * grain);',
  '  float toneSel = fbm2(q.xz * 0.032 + vec2(5.7, 2.3) + q.y * 0.02);',
  '  vec3 rockBase = mix(rockGrey, rockChar, smoothstep(0.30, 0.70, toneSel) * 0.80);',
  '  rockBase = mix(rockBase, rockSand, smoothstep(0.50, 0.90, strata * 0.6 + grain * 0.4) * (0.30 + 0.26 * cliff));',
  '  rockBase = mix(rockBase, rockSand * 0.80, talus * 0.50);',
  '  rockBase *= 0.50 + 0.68 * crag + 0.28 * crag2;',
  '  rockBase = mix(rockBase * vec3(0.82, 0.85, 0.84), rockBase * vec3(1.12, 1.04, 0.92), cliff);',
  // 숲 벨트 — 산 하단~중턱 60~70%를 짙은 침엽수/이끼 숲(따뜻한 올리브~딥그린)으로 덮고 정상·급경사·노두만 바위
  '  float outCrop = smoothstep(0.50, 0.76, fbm2(q.xz * 0.050 + vec2(2.3, 9.1)) + (hN - 0.5) * 0.34);',
  '  float forestH = 1.0 - smoothstep(uForest - 0.16, uForest + 0.10, hN + (grain - 0.5) * 0.22 + (strata - 0.5) * 0.08);',
  '  float forestMask = clamp(forestH * (1.0 - cliff * 0.88) * (1.0 - talus * 0.70) * (1.0 - outCrop * 0.85), 0.0, 0.96);',
  '  vec3 coniferDeep = vec3(0.012, 0.038, 0.020);',
  '  vec3 mossOlive = vec3(0.052, 0.108, 0.040);',
  '  vec3 forestWarm = vec3(0.108, 0.096, 0.044);',
  '  float ft = fbm2(q.xz * 0.21 + vec2(3.1, 8.4)) * 0.55 + fbm2(q.xz * 0.57 + vec2(1.7, 5.2)) * 0.45;',
  '  vec3 forestCol = mix(coniferDeep, mossOlive, smoothstep(0.25, 0.80, ft));',
  '  forestCol = mix(forestCol, forestWarm, smoothstep(0.66, 0.96, fbm2(q.xz * 0.12 + vec2(8.3, 1.9))) * 0.32);',
  // 수관(침엽수 꼭대기) 결 — 물결치는 나무 덩어리 명암
  '  float canopy = fbm2(q.xz * 0.46 + vec2(1.3, 6.6)) * 0.55 + grain * 0.45;',
  '  float conif = ridgeN(vec2(q.x * 0.50 + q.z * 0.26, q.y * 0.24 + q.z * 0.42));',
  '  forestCol *= (0.40 + 0.98 * canopy) * (0.60 + 0.74 * conif);',
  '  vec3 albedo = mix(rockBase, forestCol, forestMask);',
  // 거친 암석 범프 법선 — 높이장의 접선/빔 미분으로 사면을 바위 조각·절리 단차 명암으로 쪼갠다(숲은 완만하게)
  '  vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(0.001, 0.0, 0.0));',
  '  vec3 B = cross(N, T);',
  '  float hC = rockH(q);',
  '  float hT = rockH(q + T * 0.9);',
  '  float hB = rockH(q + B * 0.9);',
  '  float bumpK = mix(6.2, 2.0, forestMask);',
  '  vec3 Np = normalize(N - (T * (hT - hC) + B * (hB - hC)) * bumpK);',
  // 조명 — 해 받는 절벽면은 황금빛, 그늘진 면은 푸른 보라
  '  float ndl = dot(N, L);',
  '  float ndlp = dot(Np, L);',
  '  float ndlLit = mix(ndl, ndlp, 0.88);',
  '  float dif = clamp(ndlLit, 0.0, 1.0);',
  '  float wrap = clamp(ndlLit * 0.5 + 0.5, 0.0, 1.0);',
  '  float warmF = clamp(warm * 0.92 + lowSun * 0.22, 0.0, 1.0);',
  '  vec3 shadeCol = mix(vec3(0.30, 0.36, 0.58), vec3(0.26, 0.22, 0.36), warmF);',
  '  vec3 sunCol = mix(vec3(1.15, 1.08, 0.96), vec3(1.90, 1.12, 0.60), warmF);',
  '  vec3 light = shadeCol * (0.44 + 0.42 * wrap) * (0.78 + 0.22 * (0.5 + 0.5 * N.y)) + sunCol * dif * (0.55 + 0.45 * wrap);',
  '  vec3 col = albedo * light;',
  // 하늘 박기(뒷면 그늘) — 등진 사면도 따뜻한 노을 하늘 반사로 검은 실루엣이 되지 않는다
  '  col += mix(uHorizon, uTop, 0.45) * 0.062 * (0.45 + 0.55 * (1.0 - dif)) * (1.0 - night * 0.7);',
  // 숲 벨트 자체 음영(수관 덩어리) — 깊은 그늘과 따뜻한 윗면
  '  col *= mix(1.0, 0.76 + 0.48 * canopy, forestMask * 0.85);',
  // 근경 대비 — 바로 앞 1~2겹은 진한 암석 + 이끼 숲 대비가 선명하다
  '  col = mix(col, (col - 0.5) * 1.18 + 0.5, uNear * 0.72);',
  // 능선·절벽 모서리 금빛 림라이트
  '  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);',
  '  float rimSun = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);',
  '  vec3 rimCol = mix(vec3(1.0, 0.88, 0.68), vec3(1.0, 0.68, 0.40), warm);',
  '  col += rimCol * rim * rimSun * (0.03 + 0.30 * warm) * (0.30 + 0.70 * smoothstep(0.30, 0.95, hN)) * (0.45 + 0.55 * cliff) * (1.0 - forestMask * 0.6);',
  '  col += rimCol * smoothstep(0.84, 1.0, hN) * (0.02 + 0.18 * warm) * (0.35 + 0.65 * rimSun);',
  '  vec3 moonDir = normalize(vec3(-0.34, 0.16, -0.94));',
  '  float mndl = max(dot(N, moonDir), 0.0);',
  '  vec3 nightCol = mix(vec3(0.085, 0.11, 0.20), vec3(0.20, 0.26, 0.42), clamp(wrap * 0.40 + mndl * 0.80, 0.0, 1.0));',
  '  nightCol += vec3(0.40, 0.50, 0.72) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0) * mndl * 0.30;',
  '  col = mix(col, nightCol, night);',
  // 거리별 대기 원근 — 원경일수록 채도·대비↓, 따뜻한 황금 박무에 자연스럽게 녹는다
  '  float lum = dot(col, vec3(0.299, 0.587, 0.114));',
  '  float farK = clamp(uHaze * 1.30, 0.0, 0.78);',
  '  col = mix(col, mix(vec3(lum), col, 0.46) * vec3(1.06, 0.99, 0.90), farK * 0.70);',
  '  vec3 hazeCol = mix(uHorizon, uFog, 0.42);',
  '  vec3 goldenMist = mix(uHorizon, uFog, 0.24) * vec3(1.07, 1.00, 0.92);',
  '  col = mix(col, hazeCol * 1.02, clamp(uHaze * (1.0 - night * 0.80), 0.0, 0.94));',
  // 층층이 깔린 골짜기 박무 — 고도 밴드 + 도메인 워핑으로 흐르는 결
  '  float mist = 1.0 - smoothstep(uMistLo, uMistHi, vW.y);',
  '  mist = pow(clamp(mist, 0.0, 1.0), 2.10);',
  '  float flow = 0.80 + 0.20 * fbm2(vec2(vUv.x * 22.0 + vUv.y * 8.0 + vW.y * 0.22, vUv.y * 6.0));',
  '  float bands = 0.76 + 0.24 * fbm2(vec2(vW.y * 0.34 + q.x * 0.05, q.z * 0.06 + flow * 2.0));',
  '  mist = clamp(mist * (0.78 + 0.26 * bands) * flow, 0.0, 0.92);',
  '  vec3 mistCol = mix(goldenMist, uFog, 0.18) * (0.94 + 0.12 * flow);',
  '  col = mix(col, mistCol, mist * (0.91 - night * 0.44));',
  '  col = mix(col, goldenMist, farK * 0.34 * (1.0 - night * 0.6));',
  '  col *= uTint;',
  // 선형(uniform Color = Linear) → sRGB 출력 — 하늘 셰이더와 같은 인코딩
  '  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));',
  '  gl_FragColor = vec4(col, 1.0);',
  '}'
].join('\n');

function buildFarHills(ctx) {
  const cx = 69, cz = 0;
  // 발치 앞구릉 3겹 — 낮게 낮춰 뒤의 입체 산맥(4겹)을 가리지 않는 앞마당 구릉으로(마을 PR #782와 같은 초록 구릉 톤)
  const layers = [
    { r: 106, h0: 1.2, amp: 2.3, color: 0x59724f, seed: 11 },
    { r: 126, h0: 1.7, amp: 2.8, color: 0x68825c, seed: 23 },
    { r: 147, h0: 2.2, amp: 3.3, color: 0x788f6b, seed: 37 }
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
      const a = (i / seg) * TAU, u = i / seg;
      const x = cx + Math.cos(a) * L.r, z = cz + Math.sin(a) * L.r;
      const n = pfbm(u, 0.5, 7, 1, L.seed, 3);
      const n2 = pfbm(u, 0.5, 26, 1, L.seed + 7, 2);
      const topY = L.h0 + Math.pow(n, 1.5) * L.amp + n2 * L.amp * 0.22;
      const k = i * 6;
      pos[k] = x; pos[k + 1] = -6; pos[k + 2] = z;
      pos[k + 3] = x; pos[k + 4] = topY; pos[k + 5] = z;
      col[k] = base.r * 0.9; col[k + 1] = base.g * 0.9; col[k + 2] = base.b * 0.9;
      col[k + 3] = base.r * 1.06; col[k + 4] = base.g * 1.06; col[k + 5] = base.b * 1.06;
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

/* ═══════════════════════════════════════════════════════════════════════════
   #91 (2026-12-29) — 서쪽 고향 마을 원경 전면 교체 (박지훈 님 "서쪽마을원경 판자촌 같음" · "중세 도시배치 공부")
   — 동쪽 사냥터 서쪽 경계(xMin −9) 밖, 서쪽 성문(1.6) 너머 '작은 고향 마을'의 스카이라인.
   · 중세 도시학(작은 마을 규모 — 거대 도시 아님): 돌 성벽 + 배틀먼트 · 성문 초소탑 2기 + 팀버프레임 문루 + 아치형 목문,
     지붕이 맞물린 팀버프레임 집 8채(1층 석조 + 2층 목조 돌출 Jettying · 다크 우드 보/가새) + 소박한 예배당 종탑,
     좌/우 코너 탑 · 돌담 · 침엽수/활엽수 군락 · 따뜻한 창문·가로등·화로 불빛 · 굴뚝 연기.
   · 재질: MeshBasicMaterial 단색 박스 0 → MeshStandardMaterial + 절차 PBR
     (기존 T.stone/beam/timber/bark/log 재사용 + 회반죽·슬레이트·점토기와·창문 발광 신규 DataTexture)
     → 씬 조명·안개 반영. 구역 대기 틴트(meadow/pinehill/watchtower)는 tintVillageHorizon 이 그대로 적용.
   · 계측(#83 동쪽 사냥터 QA 구도 x=10 · camDist 11.5 · camYaw π/2 · 상하 fov 46°): 화면 상단은 x −12.2 에서 Y0+3.06,
     x −13.5 에서 +2.80, x −15.5 에서 +2.48, x −18.5 에서 +1.99 — 이 천장 아래로 꼭지·용마루를 맞춰 상단 잘림 0.
   · 불빛은 ctx.T.glow 가산 스프라이트로 은은하게 깜박이고(flickers), 굴뚝 연기는 updateVillageHorizon 이 그대로 갱신한다(smoke).
   ═══════════════════════════════════════════════════════════════════════════ */
const VILLAGE_HORIZON_ZONE_TINT = Object.freeze({ meadow: 0xffffff, pinehill: 0xf2e4cc, watchtower: 0xffbf85 });

/* 절차 DataTexture 한 쌍(알베도 sRGB + 노멀 + 거칠기) — 원경 전용 회반죽/슬레이트/점토기와 (#91) */
function vhMakePBR(ctx, size, fn, strength) {
  const N = size;
  const hgt = new Float32Array(N * N), alb = new Uint8Array(N * N * 4), rgh = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    const v = (y + 0.5) / N;
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N;
      const s = fn(u, v), i = y * N + x;
      hgt[i] = s.h;
      alb[i * 4] = c8(s.r); alb[i * 4 + 1] = c8(s.g); alb[i * 4 + 2] = c8(s.b); alb[i * 4 + 3] = 255;
      const r8 = Math.round(clamp(s.rough, 0, 1) * 255);
      rgh[i * 4] = r8; rgh[i * 4 + 1] = r8; rgh[i * 4 + 2] = r8; rgh[i * 4 + 3] = 255;
    }
  }
  const nrm = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    const yd = ((y - 1 + N) % N) * N, yu = ((y + 1) % N) * N, yc = y * N;
    for (let x = 0; x < N; x++) {
      const xl = (x - 1 + N) % N, xr = (x + 1) % N;
      let nx = (hgt[yc + xl] - hgt[yc + xr]) * strength, ny = (hgt[yd + x] - hgt[yu + x]) * strength, nz = 1;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const i = (yc + x) * 4;
      nrm[i] = Math.round((nx * 0.5 + 0.5) * 255); nrm[i + 1] = Math.round((ny * 0.5 + 0.5) * 255); nrm[i + 2] = Math.round((nz * 0.5 + 0.5) * 255); nrm[i + 3] = 255;
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return ctx.track(t);
  };
  return { map: mk(alb, true), normalMap: mk(nrm, false), roughnessMap: mk(rgh, false) };
}
/* 창문 발광 텍스처 — 나무 창살(십자) + 따뜻한 호박빛 유리 4칸 */
function vhMakeWindowTex(ctx) {
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N, i = (y * N + x) * 4;
    const frame = (u < 0.13 || u > 0.87 || v < 0.12 || v > 0.88);
    const mull = (Math.abs(u - 0.5) < 0.055 || Math.abs(v - 0.5) < 0.055);
    let r, g, b;
    if (frame || mull) { r = 34; g = 23; b = 14; }
    else {
      const d = Math.min(1, Math.hypot((u - 0.5) * 1.8, (v - 0.52) * 1.8));
      const core = 1 - d;
      r = 255; g = 152 + 82 * core; b = 58 + 96 * core;
      if (u < 0.2 || u > 0.8 || v < 0.19 || v > 0.81) { r *= 0.82; g *= 0.78; b *= 0.74; }
    }
    data[i] = c8(r); data[i + 1] = c8(g); data[i + 2] = c8(b); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return ctx.track(t);
}

function buildVillageHorizon(ctx) {
  const G = new THREE.Group();
  G.name = 'VillageHorizon';
  const mats = [], flickers = [], smoke = [], smokeSpec = [];
  const T = ctx.T;

  /* ── ① 원경 전용 절차 PBR — 회반죽 · 슬레이트(짙은 청회) · 점토기와(테라코타) · 창문 발광 ── */
  const TX = {
    plaster: vhMakePBR(ctx, 128, (u, v) => {
      const n1 = pfbm(u, v, 3, 3, 911, 3), n2 = pfbm(u, v, 9, 9, 923, 2), g = pn(u, v, 64, 64, 937);
      let r = 224, g2 = 208, b = 178;
      const shade = 0.84 + 0.22 * n1 + 0.10 * (n2 - 0.5) + 0.05 * (g - 0.5);
      r *= shade; g2 *= shade; b *= shade;
      const damp = smoothstep01((pfbm(u, v, 2, 2, 941, 2) - 0.56) / 0.22) * 0.30;
      r = lerp(r, 146, damp); g2 = lerp(g2, 132, damp); b = lerp(b, 104, damp);
      const cr = Math.abs(pfbm(u, v, 5, 5, 947, 3) - 0.5);
      const crack = smoothstep01((0.013 - cr) / 0.011) * 0.5;
      r *= 1 - crack; g2 *= 1 - crack; b *= 1 - crack;
      return { r: c8(r), g: c8(g2), b: c8(b), h: 0.4 + n1 * 0.32 + g * 0.14 - crack * 0.25, rough: 0.90 + 0.08 * g };
    }, 1.7),
    slate: vhMakePBR(ctx, 128, (u, v) => {
      const rows = 8, cols = 6;
      const ry = v * rows, row = Math.floor(ry), fy = ry - row;
      const cx = u * cols + (row & 1) * 0.5, col = Math.floor(cx), fx = cx - col;
      const id = (((col % cols) + cols) % cols) + row * 37;
      const tone = ihash2(id, 7, 977);
      const seamX = smoothstep01((Math.min(fx, 1 - fx) - 0.015) / 0.07);
      const seamY = smoothstep01((fy - 0.02) / 0.10);
      const gap = Math.min(seamX, seamY);
      let base = 58 + 30 * tone;
      let r = base * 0.92, g2 = base * 0.99, b = base * 1.16;
      const lit = 0.74 + 0.30 * (0.35 + 0.65 * fy) * seamY;
      r *= lit; g2 *= lit; b *= lit;
      const weather = smoothstep01((pfbm(u, v, 3, 2, 983, 2) - 0.52) / 0.22) * 0.32;
      r = lerp(r, 112, weather); g2 = lerp(g2, 100, weather); b = lerp(b, 86, weather);
      const dk = 1 - 0.62 * (1 - gap);
      r *= dk; g2 *= dk; b *= dk;
      return { r: c8(r), g: c8(g2), b: c8(b), h: 0.18 + 0.52 * fy * seamX + tone * 0.1, rough: 0.72 + 0.2 * (1 - tone) };
    }, 2.6),
    clay: vhMakePBR(ctx, 128, (u, v) => {
      const rows = 7, cols = 6;
      const ry = v * rows, row = Math.floor(ry), fy = ry - row;
      const cx = u * cols, col = Math.floor(cx), fx = cx - col;
      const id = (((col % cols) + cols) % cols) + row * 23;
      const tone = ihash2(id, 3, 991);
      const curve = Math.sin(Math.PI * fx);
      const step = smoothstep01((fy - 0.02) / 0.14);
      const base = 0.72 + 0.46 * tone;
      let r = 156 * base, g2 = 84 * base, b = 54 * base;
      const sh = 0.60 + 0.62 * curve;
      r *= sh; g2 *= sh; b *= sh;
      const shadow = 0.55 + 0.45 * step;
      r *= shadow; g2 *= shadow; b *= shadow;
      const weather = smoothstep01((pfbm(u, v, 3, 2, 997, 2) - 0.5) / 0.24) * 0.34;
      r = lerp(r, 128, weather); g2 = lerp(g2, 100, weather); b = lerp(b, 82, weather);
      return { r: c8(r), g: c8(g2), b: c8(b), h: 0.12 + 0.68 * curve * step, rough: 0.78 + 0.16 * (1 - tone) };
    }, 3.0)
  };
  const winTex = vhMakeWindowTex(ctx);

  /* ── ② 재질 — 전부 MeshStandardMaterial (단색 MeshBasicMaterial 0) · tile = 1회 반복 미터 ── */
  const M = {};
  const mkPbr = (key, set, tile, color, extra, tint) => {
    const m = new THREE.MeshStandardMaterial(Object.assign({ map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, metalness: 0, roughness: 1, color: color }, extra || {}));
    m.name = key; m.userData = { base: m.color.clone(), tile: tile };
    ctx.track(m); if (tint !== false) mats.push(m); M[key] = m; return m;
  };
  const mkStd = (key, params, tile, tint) => {
    const m = new THREE.MeshStandardMaterial(Object.assign({ metalness: 0, roughness: 1 }, params));
    m.name = key; m.userData = { base: m.color.clone(), tile: tile || 1 };
    ctx.track(m); if (tint !== false) mats.push(m); M[key] = m; return m;
  };
  mkPbr('stone', T.stone, 1.55, 0xbfc1c0, { normalScale: new THREE.Vector2(1.35, 1.35) });
  mkPbr('stoneDark', T.stone, 1.55, 0x81868a, { normalScale: new THREE.Vector2(1.35, 1.35) });
  mkPbr('stoneWarm', T.stone, 1.25, 0xd8c9ab, { normalScale: new THREE.Vector2(1.3, 1.3) });
  mkPbr('plaster', TX.plaster, 1.3, 0xffffff, { normalScale: new THREE.Vector2(0.9, 0.9) });
  mkPbr('timber', T.timber, 1.05, 0xa8947c, { normalScale: new THREE.Vector2(1.15, 1.15) });
  mkPbr('beam', T.beam, 0.8, 0x7e6c58, { normalScale: new THREE.Vector2(1.2, 1.2) });
  mkPbr('slate', TX.slate, 0.95, 0xffffff, { normalScale: new THREE.Vector2(1.35, 1.35) });
  mkPbr('slateWarm', TX.slate, 0.95, 0xd8c0a0, { normalScale: new THREE.Vector2(1.35, 1.35) });
  mkPbr('clay', TX.clay, 0.92, 0xffffff, { normalScale: new THREE.Vector2(1.4, 1.4) });
  mkPbr('clayDark', TX.clay, 0.92, 0xb28f7c, { normalScale: new THREE.Vector2(1.4, 1.4) });
  mkPbr('bark', T.bark, 1.0, 0x7e6e5a);
  mkPbr('door', T.timber, 0.72, 0x6e5a46, { normalScale: new THREE.Vector2(1.1, 1.1) });
  mkPbr('log', T.log, 0.9, 0xb29c84);
  mkStd('iron', { color: 0x2b2723, roughness: 0.55, metalness: 0.45 });
  mkStd('dark', { color: 0x15130f, roughness: 1 });
  mkStd('cloth', { color: 0x94301f, roughness: 0.95, side: THREE.DoubleSide });
  mkStd('clothGold', { color: 0xc29a48, roughness: 0.92, side: THREE.DoubleSide });
  mkStd('leafPine', { color: 0x34472d, roughness: 1, flatShading: true });
  mkStd('leafOak', { color: 0x5a6230, roughness: 1, flatShading: true });
  mkStd('leafOlive', { color: 0x6f6a30, roughness: 1, flatShading: true });
  mkStd('window', { map: winTex, emissive: 0xffa44a, emissiveMap: winTex, emissiveIntensity: 1.5, color: 0xffffff, roughness: 0.6 }, 1, false);
  mkStd('windowDim', { map: winTex, emissive: 0xff9c42, emissiveMap: winTex, emissiveIntensity: 0.55, color: 0xffffff, roughness: 0.6 }, 1, false);

  /* ── ③ 형상 헬퍼 — 재질별로 모아 mergeGeos 로 1메시(드로우콜 ≈ 재질 수) ── */
  const batches = new Map();
  const add = (key, g) => { const a = batches.get(key); if (a) a.push(g); else batches.set(key, [g]); };
  const nonIdx = (g) => { if (!g.index) return g; const n = g.toNonIndexed(); g.dispose(); return n; };
  function uvBox(g, tile) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
      if (nx >= ny && nx >= nz) uv.setXY(i, p.getZ(i) / tile, p.getY(i) / tile);
      else if (ny >= nx && ny >= nz) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
      else uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
    }
  }
  function box(key, w, h, d, x, y, z, o) {
    o = o || {};
    const g = nonIdx(new THREE.BoxGeometry(w, h, d));
    uvBox(g, o.tile || M[key].userData.tile || 1);
    if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry);
    g.translate(x, y, z); add(key, g); return g;
  }
  function winPlane(key, w, h, x, y, z) {
    const g = nonIdx(new THREE.PlaneGeometry(w, h));
    g.rotateY(Math.PI / 2); g.translate(x, y, z); add(key, g); return g;
  }
  function gableTriX(key, span, h, x, yBase, z, face) {
    const tile = M[key].userData.tile || 1, za = z - span / 2, zb = z + span / 2, yt = yBase + h;
    const A = [x, yBase, za], B = [x, yBase, zb], C = [x, yt, z];
    const o = face >= 0 ? [A, C, B] : [A, B, C];
    const pos = new Float32Array(9), nor = new Float32Array(9), uv = new Float32Array(6);
    for (let i = 0; i < 3; i++) {
      pos[i * 3] = o[i][0]; pos[i * 3 + 1] = o[i][1]; pos[i * 3 + 2] = o[i][2];
      nor[i * 3] = face >= 0 ? 1 : -1; nor[i * 3 + 1] = 0; nor[i * 3 + 2] = 0;
      uv[i * 2] = o[i][2] / tile; uv[i * 2 + 1] = o[i][1] / tile;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    add(key, g);
  }
  function gableTriZ(key, span, h, x, yBase, z, face) {
    const tile = M[key].userData.tile || 1, xa = x - span / 2, xb = x + span / 2, yt = yBase + h;
    const A = [xa, yBase, z], B = [xb, yBase, z], C = [x, yt, z];
    const o = face >= 0 ? [A, B, C] : [A, C, B];
    const pos = new Float32Array(9), nor = new Float32Array(9), uv = new Float32Array(6);
    for (let i = 0; i < 3; i++) {
      pos[i * 3] = o[i][0]; pos[i * 3 + 1] = o[i][1]; pos[i * 3 + 2] = o[i][2];
      nor[i * 3] = 0; nor[i * 3 + 1] = 0; nor[i * 3 + 2] = face >= 0 ? 1 : -1;
      uv[i * 2] = o[i][0] / tile; uv[i * 2 + 1] = o[i][1] / tile;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    add(key, g);
  }
  function roofX(key, len, span, h, x, z, yEave, thick) {
    const t = thick || 0.08, ang = Math.atan2(h, span / 2), sl = Math.hypot(span / 2, h) + 0.03;
    box(key, len, t, sl, x, yEave + h / 2, z + span / 4, { rx: ang });
    box(key, len, t, sl, x, yEave + h / 2, z - span / 4, { rx: -ang });
  }
  function roofZ(key, len, span, h, x, z, yEave, thick) {
    const t = thick || 0.08, ang = Math.atan2(h, span / 2), sl = Math.hypot(span / 2, h) + 0.03;
    box(key, sl, t, len, x + span / 4, yEave + h / 2, z, { rz: -ang });
    box(key, sl, t, len, x - span / 4, yEave + h / 2, z, { rz: ang });
  }
  function pyramid(key, w, d, h, x, yEave, z) {
    const g = nonIdx(new THREE.ConeGeometry(1, h, 4, 1));
    const tile = M[key].userData.tile || 1, uv = g.attributes.uv;
    const su = Math.max(1, Math.round((w + d) / tile)), sv = Math.max(1, Math.round(h / tile));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su * 2, uv.getY(i) * sv);
    g.rotateY(Math.PI / 4); g.scale(w / Math.SQRT2, 1, d / Math.SQRT2); g.translate(x, yEave + h / 2, z); add(key, g);
  }
  function cyl(key, rTop, rBot, h, x, yCenter, z, seg) {
    const g = nonIdx(new THREE.CylinderGeometry(rTop, rBot, h, seg || 8, 1));
    const tile = M[key].userData.tile || 1, uv = g.attributes.uv;
    const su = Math.max(1, Math.round((Math.PI * 2 * Math.max(rTop, rBot)) / tile)), sv = Math.max(1, Math.round(h / tile));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    g.translate(x, yCenter, z); add(key, g);
  }
  function ringArch(key, rIn, rOut, x, ySpring, z) {
    const g = nonIdx(new THREE.RingGeometry(rIn, rOut, 16, 1, 0, Math.PI));
    const tile = M[key].userData.tile || 1, p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
    g.rotateY(Math.PI / 2); g.translate(x, ySpring, z); add(key, g);
  }
  function blob(key, r, sx, sy, sz, x, y, z) {
    const g = nonIdx(new THREE.IcosahedronGeometry(r, 1));
    g.scale(sx, sy, sz); g.translate(x, y, z); add(key, g);
  }
  function coneTree(key, r, h, x, yBase, z, seg) {
    const g = nonIdx(new THREE.ConeGeometry(r, h, seg || 7, 1));
    g.translate(x, yBase + h / 2, z); add(key, g);
  }

  /* ── ④ 불빛(가산 스프라이트) · 연기 — 기존 updateVillageHorizon 호환 ── */
  function addGlow(x, y, z, color, size, baseOp, sp, ph) {
    const sm = ctx.track(new THREE.SpriteMaterial({ map: T.glow, color: color, transparent: true, opacity: baseOp, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    const s = new THREE.Sprite(sm); s.position.set(x, y, z); s.scale.set(size, size, 1); G.add(s);
    if (sp) flickers.push({ mat: sm, base: baseOp, sp: sp, ph: ph || 0 });
    return s;
  }

  /* ── ⑤ 좌표계 — 기준면 Y0(서쪽 성문 길 z=1.4 와 수직 정렬) · 높이는 전부 Y0 기준 미터 ── */
  const gyOf = (x, z) => { try { const h = getTerrainHeight(x, z); return Number.isFinite(h) ? h : 0; } catch (e) { return 0; } };
  const GZ = 1.4;
  const Y0 = gyOf(-13.4, GZ);
  const Y = (h) => Y0 + h;
  const BASE_DEEP = -1.75;     /* 기단이 지면 아래로 내려 잇는 깊이(지형 끝 −9 밖 공백 가림) */

  /* ── ⑥ 돌 성벽 + 배틀먼트(총안) — 문루 구간(z 0.40..2.40)은 문루가 대신한다 ── */
  const WX = -12.56, WD = 0.72, WTOP = 1.52;
  const wallRun = (z0, z1) => {
    const len = z1 - z0, zc = (z0 + z1) / 2, faceX = WX + WD / 2;
    box('stone', WD, WTOP - BASE_DEEP, len, WX, Y((WTOP + BASE_DEEP) / 2), zc);
    box('stoneDark', 0.14, 2.06, len, faceX + 0.02, Y((0.36 + BASE_DEEP) / 2), zc);     /* 거친 돌 기단면 */
    box('stoneWarm', WD + 0.18, 0.13, len, WX, Y(WTOP + 0.065), zc);                     /* 덮개석 */
    for (let z = z0 + 0.22; z + 0.42 <= z1; z += 0.84) box('stone', 0.5, 0.3, 0.42, WX + 0.09, Y(WTOP + 0.13 + 0.15), z + 0.21);   /* 총안 */
    for (let z = z0 + 0.95; z < z1 - 0.5; z += 2.1) box('dark', 0.05, 0.52, 0.1, faceX + 0.012, Y(0.98), z);                      /* 화살 구멍 */
  };
  wallRun(4.02, 12.60);
  wallRun(-11.98, -1.28);
  /* 돌 버트레스(받침 기둥) — 성벽 리듬 */
  [[6.66, 0.52], [12.48, 0.34], [-11.88, 0.34]].forEach((b) => box('stoneDark', 0.36, 2.95, b[1], WX + WD / 2 + 0.1, Y((1.05 + BASE_DEEP) / 2), b[0]));

  /* ── ⑦ 성문 문루 — 초소탑 2기(z 3.25 · −0.45) + 아치형 목문(열린 문짝) + 팀버프레임 문루 + 슬레이트 지붕 ── */
  const gateTower = (zc) => {
    const TW = 1.7, TD = 1.62, cx = -12.86, top = 2.24, fxc = cx + TD / 2;
    box('stone', TD, top - BASE_DEEP, TW, cx, Y((top + BASE_DEEP) / 2), zc);
    box('stoneDark', TD + 0.16, 1.0, TW + 0.16, cx, Y(-1.2), zc);
    box('stoneWarm', TD + 0.22, 0.15, TW + 0.22, cx, Y(top + 0.075), zc);
    const mt = top + 0.15;
    box('stone', 0.46, 0.29, 0.46, fxc - 0.23, Y(mt + 0.145), zc - 0.44);     /* 앞면 총안 2 */
    box('stone', 0.46, 0.29, 0.46, fxc - 0.23, Y(mt + 0.145), zc + 0.44);
    box('stone', TD - 0.7, 0.29, 0.44, cx, Y(mt + 0.145), zc - TW / 2 + 0.21); /* 옆면 총안 */
    box('stone', TD - 0.7, 0.29, 0.44, cx, Y(mt + 0.145), zc + TW / 2 - 0.21);
    box('dark', TD - 0.5, 0.06, TW - 0.5, cx, Y(top + 0.03), zc);
    box('dark', 0.05, 0.5, 0.1, fxc + 0.012, Y(1.38), zc);
    box('dark', 0.05, 0.42, 0.1, fxc + 0.012, Y(0.74), zc);
    /* 붉은 기(旗) — 앤틱 골드 다이아몬드 문장 */
    box('cloth', 0.035, 0.62, 0.44, fxc + 0.03, Y(1.62), zc);
    box('clothGold', 0.045, 0.15, 0.15, fxc + 0.032, Y(1.7), zc, { rx: Math.PI / 4 });
  };
  gateTower(3.25); gateTower(-0.45);
  {
    /* 아치문: 문설주 + 반원 아치 링(밝은 석재) + 열린 참나무 문짝(철띠) + 통로 안쪽 어두운 벽 */
    const rad = 0.8, spring = 1.02, crown = spring + rad;
    box('dark', 0.14, 2.15, 2.0, -13.32, Y(0.95), GZ);
    box('stoneDark', 1.7, 0.1, 2.0, -12.85, Y(-0.02), GZ);                                   /* 통로 바닥 */
    box('stoneWarm', 0.42, spring - BASE_DEEP, 0.26, -12.12, Y((spring + BASE_DEEP) / 2), GZ - rad - 0.13);
    box('stoneWarm', 0.42, spring - BASE_DEEP, 0.26, -12.12, Y((spring + BASE_DEEP) / 2), GZ + rad + 0.13);
    ringArch('stoneWarm', rad, rad + 0.26, -12.10, Y(spring), GZ);
    box('stone', 0.64, 0.5, 2.12, -12.36, Y(crown + 0.25), GZ);                             /* 아치 위 석조 */
    box('stoneWarm', 0.78, 0.11, 2.3, -12.34, Y(2.35), GZ);                                 /* 코벨 띠 */
    /* 열린 문짝 2장(안쪽으로 젖힘) + 철띠 */
    [GZ - 0.62, GZ + 0.62].forEach((dz, i) => {
      box('door', 0.07, 1.0, 0.36, -12.3, Y(0.5), dz, { ry: i ? -0.35 : 0.35 });
      box('iron', 0.085, 0.06, 0.37, -12.3, Y(0.74), dz, { ry: i ? -0.35 : 0.35 });
      box('iron', 0.085, 0.06, 0.37, -12.3, Y(0.26), dz, { ry: i ? -0.35 : 0.35 });
    });
    /* 문루 — 돌출된 2층 목조(회반죽+다크 빔) + 코벨 장선 + 가새 + 슬레이트 맞배지붕 */
    const gz0 = 0.34, gz1 = 2.46, gw = gz1 - gz0, gzc = (gz0 + gz1) / 2;
    box('plaster', 1.5, 0.2, gw - 0.14, -12.69, Y(2.51), gzc);
    const gfx = -11.89;
    [-1, -0.5, 0, 0.5, 1].forEach((k) => box('beam', 0.085, 0.21, 0.09, gfx, Y(2.51), gzc + k * (gw / 2 - 0.09)));
    box('beam', 0.07, 0.08, gw, gfx, Y(2.43), gzc);
    box('beam', 0.07, 0.08, gw, gfx, Y(2.59), gzc);
    [gz0 + 0.12, gzc - 0.52, gzc + 0.52, gz1 - 0.12].forEach((zz) => box('beam', 0.46, 0.09, 0.09, -12.06, Y(2.34), zz));   /* 코벨 장선 끝 */
    box('beam', 0.06, 0.46, 0.07, gfx - 0.02, Y(2.28), gz0 + 0.1, { rx: 0.55 });
    box('beam', 0.06, 0.46, 0.07, gfx - 0.02, Y(2.28), gz1 - 0.1, { rx: -0.55 });
    roofZ('slate', gw + 0.26, 1.94, 0.18, -12.62, gzc, Y(2.615), 0.075);
    gableTriZ('plaster', 1.94, 0.18, -12.62, Y(2.615), gz0 - 0.13, -1);
    gableTriZ('plaster', 1.94, 0.18, -12.62, Y(2.615), gz1 + 0.13, 1);
    /* 문루 현수 깃발 */
    box('cloth', 0.03, 0.34, 0.5, -11.85, Y(2.3), GZ);
    box('clothGold', 0.045, 0.14, 0.14, -11.855, Y(2.32), GZ, { rx: Math.PI / 4 });
    /* 통로 안쪽 화로 불빛 + 좌우 초소탑 등불 */
    addGlow(-12.72, Y(1.02), GZ, 0xff8a3a, 2.2, 0.5, 7.3, 0);
    addGlow(-12.72, Y(0.94), GZ, 0xffe1a0, 1.05, 0.72, 9.7, 1.4);
    addGlow(-11.86, Y(1.78), 3.26, 0xffc070, 1.5, 0.5, 5.1, 0.6);
    addGlow(-11.9, Y(1.78), 3.26, 0xfff0c8, 0.62, 0.8, 6.3, 2.1);
    addGlow(-11.86, Y(1.78), -0.44, 0xffc070, 1.5, 0.5, 5.6, 1.9);
    addGlow(-11.9, Y(1.78), -0.44, 0xfff0c8, 0.62, 0.8, 6.9, 0.3);
    /* 성벽 등불(틈 돌 버트레스 위) */
    box('iron', 0.08, 0.42, 0.08, -12.1, Y(2.0), 6.66);
    addGlow(-12.02, Y(2.26), 6.66, 0xffc878, 1.15, 0.55, 4.4, 2.6);
    addGlow(-12.02, Y(2.26), 6.66, 0xfff0c8, 0.5, 0.82, 6.1, 0.9);
  }

  /* ── ⑧ 좌/우 코너 탑 — 돌 배틀먼트 초소탑 ── */
  const cornerTower = (zc, flag) => {
    const TW = 2.1, TD = 1.9, cx = -13.02, top = 2.10, fx = cx + TD / 2;
    box('stone', TD, top - BASE_DEEP, TW, cx, Y((top + BASE_DEEP) / 2), zc);
    box('stoneDark', TD + 0.18, 1.06, TW + 0.18, cx, Y(-1.17), zc);
    box('stoneWarm', TD + 0.22, 0.15, TW + 0.22, cx, Y(top + 0.075), zc);
    const mt = top + 0.15;
    [-0.7, 0, 0.7].forEach((dz) => box('stone', 0.46, 0.28, 0.46, fx - 0.23, Y(mt + 0.14), zc + dz));
    [-0.56, 0.56].forEach((dx) => {
      box('stone', 0.44, 0.28, 0.42, cx + dx, Y(mt + 0.14), zc + TW / 2 - 0.21);
      box('stone', 0.44, 0.28, 0.42, cx + dx, Y(mt + 0.14), zc - TW / 2 + 0.21);
    });
    box('dark', TD - 0.5, 0.06, TW - 0.5, cx, Y(top + 0.03), zc);
    box('dark', 0.05, 0.5, 0.1, fx + 0.012, Y(1.44), zc - 0.4);
    box('dark', 0.05, 0.5, 0.1, fx + 0.012, Y(1.44), zc + 0.4);
    if (flag) {
      box('iron', 0.06, 0.36, 0.06, cx + 0.4, Y(top + 0.33), zc - 0.4);
      box('cloth', 0.03, 0.2, 0.42, cx + 0.4, Y(top + 0.43), zc - 0.4 - 0.22);
    }
  };
  cornerTower(13.55, true);
  cornerTower(-13.0, false);

  /* ── ⑨ 팀버프레임 집 — 1층 석조 + 2층 목조 돌출(Jettying) + 다크 우드 보/가새 + 박공 + 지붕 ── */
  const chimney = (cx, cz, top, eave) => {
    box('stoneDark', 0.3, top - eave + 0.25, 0.3, cx, Y((top + eave - 0.25) / 2), cz);
    box('stoneWarm', 0.38, 0.07, 0.38, cx, Y(top + 0.035), cz);
    smokeSpec.push({ x: cx, y: Y(top + 0.12), z: cz });
  };
  const house = (H) => {
    const w = H.w, zc = H.z, xF = H.xF, dep = H.dep, eave = H.eave, ridge = H.ridge;
    const roofKey = H.roof || 'slate', jetty = H.jetty == null ? 0.12 : H.jetty;
    const fl = H.floorY == null ? 1.06 : H.floorY;
    const upFront = xF + jetty, fx = upFront + 0.012;
    const seed = H.seed || 0;
    /* 1층 석조 벽체 + 2층 제티 들보 */
    box('stone', dep, fl - BASE_DEEP, w, xF - dep / 2, Y((fl + BASE_DEEP) / 2), zc);
    box('beam', jetty + 0.1, 0.1, w + 0.05, xF, Y(fl + 0.05), zc);
    box('beam', 0.08, 0.08, w + 0.08, upFront + 0.03, Y(fl - 0.015), zc);
    /* 2층 회반죽 벽체 + 팀버프레임 */
    const upH = eave - (fl + 0.1);
    box('plaster', dep - jetty, upH, w - 0.08, upFront - (dep - jetty) / 2, Y(fl + 0.1 + upH / 2), zc);
    box('beam', 0.06, 0.085, w - 0.03, fx, Y(eave - 0.05), zc);
    box('beam', 0.06, 0.075, w - 0.03, fx, Y(fl + 0.24), zc);
    box('beam', 0.09, upH, 0.09, fx, Y(fl + 0.1 + upH / 2), zc - w / 2 + 0.07);
    box('beam', 0.09, upH, 0.09, fx, Y(fl + 0.1 + upH / 2), zc + w / 2 - 0.07);
    const nBay = H.bays || 2, bayW = (w - 0.14) / nBay;
    for (let b = 1; b < nBay; b++) box('beam', 0.075, upH, 0.075, fx, Y(fl + 0.1 + upH / 2), zc - w / 2 + 0.07 + bayW * b);
    const braces = H.braces || (nBay >= 2 ? [0] : []);
    for (let i = 0; i < braces.length; i++) {
      const b = braces[i], bz = zc - w / 2 + 0.07 + bayW * (b + 0.5);
      const dir = ((b + seed) % 2) ? 1 : -1, bh = upH - 0.2, bw = bayW * 0.6;
      box('beam', 0.045, Math.hypot(bw, bh), 0.06, fx, Y(fl + 0.1 + upH / 2), bz, { rx: dir * Math.atan2(bw, bh) });
    }
    /* 창문(2층 전면) — 발광 유리 + 은은한 빛무리 */
    const wy = fl + 0.1 + upH * 0.56;
    const wsz = H.wins || [-w * 0.24, w * 0.24];
    for (let i = 0; i < wsz.length; i++) {
      const dim = H.winDim && (i % 2 === 0), wz = zc + wsz[i];
      winPlane(dim ? 'windowDim' : 'window', 0.23, 0.31, fx + 0.028, Y(wy), wz);
      if (!H.noGlow) addGlow(fx + 0.16, Y(wy), wz, 0xffc070, 0.68, 0.5, 2.4 + ((seed + i) % 5) * 0.7, seed * 1.7 + i * 1.3);
    }
    if (H.axis === 'z') {
      /* 용마루 Z — 처마면(+x)이 카메라를 향해 넓은 슬레이트 지붕면이 보인다 */
      const gh = ridge - eave, eY = eave - 0.03, rh = gh + 0.03;
      const xC = upFront - (dep - jetty) / 2;
      roofZ(roofKey, w + 0.3, dep - jetty + 0.5, rh, xC, zc, Y(eY), 0.085);
      gableTriZ('plaster', dep - jetty, gh, xC, Y(eave), zc - w / 2 + 0.03, -1);
      gableTriZ('plaster', dep - jetty, gh, xC, Y(eave), zc + w / 2 - 0.03, 1);
      if (H.chim) chimney(xC - 0.15, zc + H.chim.dz, H.chim.top, eave);
      return;
    }
    /* 박공 삼각벽(+x) + 박공 팀버(킹포스트·라킹 브레이스) + 박공 창 */
    const gh = ridge - eave;
    gableTriX('plaster', w - 0.02, gh, upFront + 0.004, Y(eave), zc, 1);
    if (!H.noGableTrim) {
      box('beam', 0.075, gh, 0.075, fx, Y(eave + gh / 2), zc);
      const kAng = Math.atan2(gh * 0.8, w * 0.5), kLen = Math.hypot(w * 0.5, gh * 0.8) * 0.84;
      box('beam', 0.05, kLen, 0.055, fx, Y(eave + gh * 0.36), zc - w * 0.16, { rx: -kAng });
      box('beam', 0.05, kLen, 0.055, fx, Y(eave + gh * 0.36), zc + w * 0.16, { rx: kAng });
      if (H.gableWin !== false && gh > 0.36) winPlane(H.winDim ? 'windowDim' : 'window', 0.2, 0.22, fx + 0.028, Y(eave + gh * 0.46), zc);
    }
    /* 지붕(용마루 X) + 박공 바지보드 */
    const spanR = w + 0.36, eY = eave - 0.03, rh = ridge - eave + 0.03;
    const rx0 = xF + 0.42, rx1 = xF - dep - 0.14;
    roofX(roofKey, rx0 - rx1, spanR, rh, (rx0 + rx1) / 2, zc, Y(eY), 0.085);
    const sl = Math.hypot(spanR / 2, rh), bAng = Math.atan2(rh, spanR / 2);
    box('beam', 0.07, 0.085, sl, rx0 - 0.015, Y(eY + rh / 2 - 0.02), zc + spanR / 4, { rx: bAng });
    box('beam', 0.07, 0.085, sl, rx0 - 0.015, Y(eY + rh / 2 - 0.02), zc - spanR / 4, { rx: -bAng });
    if (H.chim) chimney(xF - dep * 0.42, zc + H.chim.dz, H.chim.top, eave);
  };

  /* 앞줄(성벽 바로 뒤) — 지붕이 서로 맞물리고 겹치게 촘촘히, 문루(z 4.10)·예배당(6.93~9.43)·코너 탑(z 12.50 / −11.95) 사이 */
  house({ seed: 1, z: 5.26, w: 2.14, xF: -13.06, dep: 1.50, floorY: 1.06, eave: 1.94, ridge: 2.46, roof: 'slate', bays: 2, braces: [0, 1], wins: [-0.5, 0.5], chim: { dz: 0.52, top: 2.62 } });
  house({ seed: 2, z: 10.36, w: 1.78, xF: -13.12, dep: 1.55, floorY: 1.08, eave: 1.98, ridge: 2.48, roof: 'clay', bays: 2, braces: [1], wins: [-0.42, 0.42], chim: { dz: -0.42, top: 2.64 } });
  house({ seed: 3, z: 11.84, w: 1.22, xF: -13.3, dep: 1.4, floorY: 0.6, eave: 1.58, ridge: 2.12, roof: 'slateWarm', bays: 1, braces: [0], wins: [0], gableWin: false, noGlow: true, winDim: true, chim: null });   /* 낮은 창고/민가 */
  house({ seed: 4, z: -2.28, w: 1.94, xF: -13.05, dep: 1.55, floorY: 1.06, eave: 1.96, ridge: 2.52, roof: 'slate', bays: 2, braces: [0], wins: [-0.46, 0.46], chim: { dz: -0.48, top: 2.64 } });
  house({ seed: 5, z: -4.25, w: 1.90, xF: -13.16, dep: 1.5, floorY: 1.02, eave: 1.90, ridge: 2.34, roof: 'slateWarm', bays: 2, braces: [1], wins: [-0.45, 0.45], winDim: true, chim: null });
  house({ seed: 6, z: -6.28, w: 2.04, xF: -13.0, dep: 1.55, floorY: 1.1, eave: 2.02, ridge: 2.52, roof: 'clay', bays: 2, braces: [0, 1], wins: [-0.5, 0.5], chim: { dz: 0.5, top: 2.64 } });
  house({ seed: 7, z: -8.58, w: 2.44, xF: -13.36, dep: 1.62, floorY: 1.02, eave: 1.74, ridge: 2.2, roof: 'slate', bays: 3, braces: [0, 2], wins: [-0.62, 0.42], axis: 'z', chim: { dz: 0.7, top: 2.36 }, gableWin: false });   /* 처마면 창고 */
  house({ seed: 8, z: -10.86, w: 2.0, xF: -13.2, dep: 1.5, floorY: 1.04, eave: 1.88, ridge: 2.40, roof: 'clayDark', bays: 2, braces: [0], wins: [-0.45, 0.45], chim: { dz: 0.44, top: 2.50 } });
  /* 창고(R4) 지붕 위 목조 인양 크레인 실루엣 — 빈틈을 사는 목조 구조물(통나무 꾸러미 매달림) */
  {
    const cx = -14.05, cz = -7.9, top = 2.5;
    box('beam', 0.09, 1.0, 0.09, cx, Y(top - 0.45), cz);
    box('beam', 0.72, 0.06, 0.06, cx + 0.3, Y(top - 0.05), cz, { rz: 0.2 });
    box('beam', 0.05, 0.05, 0.52, cx + 0.1, Y(top - 0.15), cz, { rz: 0.72 });
    box('beam', 0.025, 0.45, 0.025, cx + 0.66, Y(top - 0.32), cz);
    box('log', 0.24, 0.2, 0.24, cx + 0.66, Y(top - 0.66), cz);
  }

  /* 안쪽(뒤줄) — 앞줄 지붕 사이로 용마루가 살짝 솟는 2층 주택 실루엣 */
  house({ seed: 11, z: 5.45, w: 2.1, xF: -14.86, dep: 1.3, floorY: 1.1, eave: 1.84, ridge: 2.23, roof: 'clayDark', bays: 2, braces: [0], wins: [-0.46, 0.46], winDim: true, noGlow: true, gableWin: false, noGableTrim: true, chim: null });
  house({ seed: 12, z: -4.15, w: 2.3, xF: -14.86, dep: 1.3, floorY: 1.1, eave: 1.84, ridge: 2.23, roof: 'slateWarm', bays: 2, braces: [1], wins: [-0.5, 0.5], winDim: true, noGlow: true, gableWin: false, noGableTrim: true, chim: null });
  house({ seed: 13, z: -9.45, w: 2.4, xF: -14.86, dep: 1.3, floorY: 1.1, eave: 1.84, ridge: 2.23, roof: 'slate', bays: 2, braces: [0], wins: [-0.5, 0.5], winDim: true, noGlow: true, gableWin: false, noGableTrim: true, chim: null });

  /* ── ⑩ 소박한 예배당 + 종탑 — 왼쪽(z 6.93..9.43) · 본당은 큰 슬레이트 지붕(용마루 Z), 종탑은 전면 돌출 ── */
  {
    const zc = 8.18, tx = -12.72, tw = 1.14, tdep = 1.2;
    box('stone', 1.55, 1.72 - BASE_DEEP, 2.5, -14.1, Y((1.72 + BASE_DEEP) / 2), zc);
    roofZ('slate', 2.84, 1.98, 0.74, -14.08, zc, Y(1.70), 0.085);
    gableTriZ('plaster', 1.55, 0.72, -14.08, Y(1.70), zc + 1.39, 1);
    gableTriZ('plaster', 1.55, 0.72, -14.08, Y(1.70), zc - 1.39, -1);
    /* 종탑: 돌 몸체 + 팀버 종루(어두운 종구멍·쇠종) + 슬레이트 첨탑 */
    const tTop = 1.86;
    box('stone', tdep, tTop - BASE_DEEP, tw, tx, Y((tTop + BASE_DEEP) / 2), zc);
    box('stoneDark', tdep + 0.14, 1.0, tw + 0.14, tx, Y(-1.2), zc);
    box('stoneWarm', tdep + 0.12, 0.1, tw + 0.12, tx, Y(tTop + 0.05), zc);
    box('plaster', tdep - 0.14, 0.42, tw - 0.16, tx - 0.02, Y(tTop + 0.1 + 0.21), zc);
    const bfx = tx + tdep / 2 - 0.08;
    [zc - 0.47, zc - 0.16, zc + 0.16, zc + 0.47].forEach((zz) => box('beam', 0.075, 0.43, 0.075, bfx, Y(tTop + 0.315), zz));
    box('beam', 0.08, 0.07, tw - 0.1, bfx, Y(tTop + 0.13), zc);
    box('beam', 0.08, 0.07, tw - 0.1, bfx, Y(tTop + 0.5), zc);
    box('dark', 0.06, 0.25, 0.3, bfx + 0.01, Y(tTop + 0.315), zc - 0.22);
    box('dark', 0.06, 0.25, 0.3, bfx + 0.01, Y(tTop + 0.315), zc + 0.22);
    box('iron', 0.08, 0.15, 0.13, bfx + 0.03, Y(tTop + 0.3), zc);
    pyramid('slate', tw + 0.14, tdep + 0.14, 0.44, tx, Y(tTop + 0.53), zc);
    /* 예배당 창(발광) · 종탑 작은 창 · 등불 */
    winPlane('window', 0.26, 0.42, -13.31, Y(1.32), zc - 0.85);
    winPlane('windowDim', 0.26, 0.42, -13.31, Y(1.32), zc + 0.85);
    winPlane('window', 0.18, 0.3, tx + tdep / 2 + 0.012, Y(1.22), zc);
    addGlow(-13.2, Y(1.34), zc - 0.85, 0xffc070, 0.8, 0.5, 2.9, 0.4);
    addGlow(tx + 0.24, Y(1.22), zc, 0xffc070, 0.72, 0.5, 3.3, 1.1);
  }

  /* ── ⑪ 빈틈 메우기 — 돌담·가로등·나무 군락(침엽수 + 활엽수) ── */
  /* 예배당 왼쪽 틈(z 6.40..6.93) 돌담 + 그 뒤 활엽수 */
  box('stoneDark', 0.46, 1.76 - BASE_DEEP, 0.55, -12.62, Y((1.76 + BASE_DEEP) / 2), 6.665);
  box('stoneWarm', 0.56, 0.12, 0.62, -12.62, Y(1.82), 6.665);
  cyl('bark', 0.07, 0.1, 1.3, -14.3, Y(0.75), 6.66, 6);
  blob('leafOak', 0.5, 1.0, 0.86, 1.0, -14.3, Y(1.78), 6.66);
  blob('leafOlive', 0.36, 0.95, 0.8, 0.95, -14.05, Y(2.04), 6.42);
  /* 침엽수(전나무·소나무 3단 수관) — 좌우 끝과 뒤쪽 */
  const fir = (x, z, h, wR) => {
    cyl('bark', 0.06, 0.09, h * 0.34, x, Y(h * 0.17 - 0.3), z, 6);
    for (let k = 0; k < 3; k++) {
      const kr = wR * (1 - k * 0.24), kh = h * 0.46, ky = Y(-0.3 + h * (0.16 + k * 0.27));
      coneTree(k < 1 ? 'leafPine' : (k === 1 ? 'leafPine' : 'leafOak'), k < 2 ? kr : kr * 0.92, kh, x, ky, z, 7);
    }
  };
  fir(-13.45, 14.95, 2.3, 0.62); fir(-14.6, 15.9, 2.35, 0.74); fir(-13.9, 17.0, 2.35, 0.65); fir(-15.3, 17.4, 2.3, 0.8);
  fir(-13.5, -14.55, 2.25, 0.6); fir(-14.55, -15.5, 2.35, 0.72); fir(-13.85, -16.6, 2.35, 0.66); fir(-15.4, -17.1, 2.3, 0.8);
  /* 활엽수(둥근 수관 군락) — 뒤쪽·틈 */
  const oak = (x, z, y, r, key) => { cyl('bark', 0.06, 0.085, y + 0.7, x, Y((y - 0.7) / 2 + 0.15), z, 6); blob(key || 'leafOak', r, 1.0, 0.82, 1.0, x, Y(y), z); blob('leafOlive', r * 0.68, 0.95, 0.8, 0.95, x + 0.22, Y(y + 0.24), z - 0.2); };
  oak(-14.9, 12.2, 1.88, 0.5); oak(-14.6, -12.1, 1.86, 0.48); oak(-15.6, 11.4, 1.86, 0.58, 'leafOlive'); oak(-15.7, -12.6, 1.86, 0.58);

  /* ── ⑫ 굴뚝 연기 스프라이트 ── */
  smokeSpec.forEach((s, i) => {
    for (let k = 0; k < 2; k++) {
      const sm = ctx.track(new THREE.SpriteMaterial({ map: T.glow, color: 0xcfc7ba, transparent: true, opacity: 0.0, blending: THREE.NormalBlending, depthWrite: false, fog: false }));
      const sp = new THREE.Sprite(sm); sp.position.set(s.x, s.y, s.z); sp.scale.set(0.8, 0.8, 1); G.add(sp);
      smoke.push({ sp, mat: sm, x: s.x, y: s.y, z: s.z, base: 0.34, vel: 0.085 + i * 0.011 + k * 0.009, ph: k * 0.5 + i * 0.17 });
    }
  });

  /* ── ⑬ 재질별 병합 → 메시 ── */
  batches.forEach((list, key) => {
    let merged;
    if (list.length === 1) merged = list[0];
    else { merged = mergeGeos(list); for (let i = 0; i < list.length; i++) list[i].dispose(); }
    const mesh = new THREE.Mesh(merged, M[key]);
    mesh.name = 'vh:' + key; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
    G.add(mesh);
  });

  ctx.scene.add(G);
  ctx.villageHorizon = { group: G, mats: mats, flickers: flickers, smoke: smoke, zone: 'meadow' };
  tintVillageHorizon(ctx, ctx.activeZone || 'meadow');
}
function tintVillageHorizon(ctx, zoneId) {
  const vh = ctx.villageHorizon; if (!vh) return;
  const tint = new THREE.Color(VILLAGE_HORIZON_ZONE_TINT[zoneId] || 0xffffff);
  for (let i = 0; i < vh.mats.length; i++) { const m = vh.mats[i]; if (m.userData && m.userData.base) m.color.copy(m.userData.base).multiply(tint); }
  vh.zone = zoneId;
}
function updateVillageHorizon(ctx, time) {
  const vh = ctx.villageHorizon; if (!vh) return;
  for (let i = 0; i < vh.flickers.length; i++) {
    const f = vh.flickers[i];
    f.mat.opacity = f.base * (0.80 + 0.16 * Math.sin(time * f.sp + f.ph) + 0.07 * Math.sin(time * f.sp * 2.3 + f.ph * 1.7));
  }
  for (let i = 0; i < vh.smoke.length; i++) {
    const s = vh.smoke[i];
    const k = (((time * s.vel + s.ph) % 1) + 1) % 1;
    /* #91 — 원경 카메라(서쪽을 위에서 내려다봄)에서도 연기가 화면 위로 사라지지 않게 동쪽(+x, 카메라 쪽)으로 더 흐르고 덜 솟는다 */
    s.sp.position.set(s.x + k * 3.1 + Math.sin(time * 0.7 + s.ph * 5) * 0.2, s.y + k * 0.95, s.z + k * 0.35);
    s.mat.opacity = s.base * Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.95;
    const sc = 0.55 + k * 1.35; s.sp.scale.set(sc, sc, 1);
  }
}

function buildFarMountains(ctx) {
  // 4겹 입체 산맥 — 가까울수록 낮고 숲이 우세하며, 멀수록 높고 엷다. crest = 능선 정점의 사면 위치(0=안쪽 발치, 1=바깥 발치)
  // 2026-12-26 박지훈 님("돌산이네" · "각져서" · "뒷산 퀄리티 좀더 높이고" · "바로앞산은 저건 아니지"):
  //   · 근경 1·2겹 = 따뜻한 중세 구릉 산맥(부드러운 능선 + 풍성한 침엽수·이끼 숲 60~70% + 정상·급경사 일부만 바위 노두)
  //   · 원경 3·4겹 = 높고 웅장하지만 톱니가 아닌 이어지는 능선 · 채도·대비↓ 황금 박무 원근
  //   forest = 숲 벨트 고도 비율 · cliff = 절벽면 판정 경사 임계 · rib = 사면 골·능 세기 · crestPow = 능선 단면 뾰족도 · near = 근경 대비량
  // 반지름은 필드 사각 지형(모서리 반지름 ≈ 100m) 바깥에서 시작한다.
  const CX = 69, CZ = 0;
  const layers = [
    { rIn: 108, rOut: 152, h0: 2.6,  amp: 18.0, y0: -3.0, seed: 41, jag: 0.92, rib: 0.50, crestPow: 1.08, near: 1.00, rock: 0x5a6052, haze: 0.010, mistLo: 0.0,  mistHi: 4.2,  crest: 0.38, forest: 0.97, cliff: 0.44 },
    { rIn: 146, rOut: 206, h0: 5.5,  amp: 26.0, y0: -3.0, seed: 53, jag: 1.00, rib: 0.66, crestPow: 1.10, near: 0.62, rock: 0x6c685c, haze: 0.040, mistLo: 0.2,  mistHi: 10.0, crest: 0.40, forest: 0.93, cliff: 0.42 },
    { rIn: 198, rOut: 272, h0: 12.0, amp: 33.5, y0: -3.0, seed: 67, jag: 1.08, rib: 0.90, crestPow: 1.12, near: 0.22, rock: 0x7e7668, haze: 0.16, mistLo: 0.8,  mistHi: 20.0, crest: 0.42, forest: 0.82, cliff: 0.40 },
    { rIn: 260, rOut: 350, h0: 19.0, amp: 42.0, y0: -3.0, seed: 79, jag: 1.18, rib: 1.00, crestPow: 1.14, near: 0.00, rock: 0x8d877c, haze: 0.30, mistLo: 2.5,  mistHi: 36.0, crest: 0.44, forest: 0.68, cliff: 0.38 }
  ];
  const grp = new THREE.Group();
  grp.name = 'FarMountains';
  // 하늘 유니폼 객체 공유 — 구역 대기(초원/숲/망루 노을)가 바뀌면 산맥 조명·헤이즈도 함께 따라간다
  const skyU = (ctx.skyMat && ctx.skyMat.uniforms) || {};
  const sunU = skyU.uSunDir || { value: ctx.sunDir || new THREE.Vector3(0.42, 0.55, 0.5).normalize() };
  const topU = skyU.uTop || { value: new THREE.Color(0x6f9fd4) };
  const midU = skyU.uMid || { value: new THREE.Color(0xf3c795) };
  const horU = skyU.uHorizon || { value: new THREE.Color(0xffe3b8) };
  const fogU = { value: ctx.scene.fog ? ctx.scene.fog.color : new THREE.Color(0xc4835c) };
  const SEG = 288, RSEG = 12, rows = RSEG + 1;
  let verts = 0, peakMax = 0;
  const layerInfo = [];       // 산맥 표면 표본 — 근경 침엽수 수관 숲(buildNearRidgeForest)이 능선·중턱에 나무를 앉힐 때 읽는다
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const vc = L.crest;
    const cols = SEG + 1;
    const pos = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const idx = [];
    // 각도별 능선 정점 높이 — 스파이크를 줄인 부드럽고 웅장하게 이어지는 능선 + 완만한 골짜기(넓은 엔벨로프)
    const ridgeAt = (u) => {
      const n1 = pfbm(u, 0.5, 5, 1, L.seed, 3);
      const n2 = pfbm(u, 0.5, 13, 1, L.seed + 31, 2);
      const n3 = pfbm(u, 0.5, 37, 1, L.seed + 67, 2);
      const n4 = pfbm(u, 0.5, 89, 1, L.seed + 97, 2);
      const rid1 = Math.pow(Math.max(0, 1 - Math.abs(2 * n1 - 1)), 1.05);
      const rid2 = Math.pow(Math.max(0, 1 - Math.abs(2 * n2 - 1)), 1.25);
      const rid3 = Math.pow(Math.max(0, 1 - Math.abs(2 * n3 - 1)), 1.60);
      const rid4 = Math.pow(Math.max(0, 1 - Math.abs(2 * n4 - 1)), 2.00);
      const ridge = 0.50 * rid1 + 0.28 * rid2 + 0.15 * rid3 + 0.07 * rid4;
      const env = 0.56 + 0.44 * pfbm(u, 0.5, 3, 1, L.seed + 211, 2);            // 높은 산군 ↔ 넓은 안부(완만한 골짜기)
      return L.h0 + Math.pow(ridge / 0.80, L.jag) * L.amp * env + (n1 - 0.5) * L.amp * 0.12;
    };
    // 표면 표본 함수 — 격자 정점과 같은 식(u=둘레 0..1 · v=사면 0(안쪽 발치)..1(바깥 발치)). 근경 숲 레이어가 이 위에 나무를 앉힌다
    const surfaceAt = (u, v) => {
      const a = u * TAU;
      const r = L.rIn + (L.rOut - L.rIn) * v;
      const u01 = v < vc ? v / vc : (1 - v) / (1 - vc);
      const cross = Math.pow(Math.max(0, u01), L.crestPow ?? 1.12);         // 능선 단면(근경은 더 둥글게 · 완만)
      // 사면을 타고 흘러내리는 골·능(ribs) — 해 받는 면/그늘 면을 쪼개 거친 암석 음영을 살린다
      const ribN = pfbm(u, v * 0.62 + li * 0.13, 41, 2, L.seed + 131, 2);
      const rib2N = pfbm(u, v * 1.05 + li * 0.21, 97, 2, L.seed + 157, 2);
      const rib = Math.pow(Math.max(0, 1 - Math.abs(2 * ribN - 1)), 1.55);
      const rib2 = Math.pow(Math.max(0, 1 - Math.abs(2 * rib2N - 1)), 1.80);
      const fan = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, u01))), 0.8);
      const detail = ((rib - 0.42) * 0.46 + (rib2 - 0.42) * 0.17) * L.amp * fan * (L.rib ?? 1.0);
      const topY = ridgeAt(u);
      const y = L.y0 + cross * (topY - L.y0) + detail;
      return { x: CX + Math.cos(a) * r, y, z: CZ + Math.sin(a) * r, r, topY };
    };
    let peakY = L.h0;
    for (let ci = 0; ci <= SEG; ci++) {
      const u = (ci % SEG) / SEG;                    // 폐곡선 — 마지막 열 = 첫 열 위치(이음매 없음)
      const topY = ridgeAt(u);
      if (topY > peakY) peakY = topY;
      for (let rj = 0; rj <= RSEG; rj++) {
        const v = rj / RSEG;
        const p = surfaceAt(u, v);
        const k = (ci * rows + rj) * 3, ku = (ci * rows + rj) * 2;
        pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z;
        uv[ku] = ci / SEG; uv[ku + 1] = v;
      }
    }
    for (let ci = 0; ci < SEG; ci++) for (let rj = 0; rj < RSEG; rj++) {
      const a = ci * rows + rj, b = (ci + 1) * rows + rj;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    layerInfo.push({ index: li, rIn: L.rIn, rOut: L.rOut, crest: vc, y0: L.y0, forest: L.forest, peakH: peakY + L.amp * 0.05, topY: ridgeAt, surface: surfaceAt });
    const geo = ctx.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const tintCol = new THREE.Color(0xffffff);
    const mat = ctx.track(new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: sunU, uTop: topU, uMid: midU, uHorizon: horU, uFog: fogU,
        uRock: { value: new THREE.Color(L.rock) }, uTint: { value: tintCol },
        uHaze: { value: L.haze }, uMistLo: { value: L.mistLo }, uMistHi: { value: L.mistHi },
        uBaseY: { value: L.y0 }, uPeakH: { value: peakY + L.amp * 0.05 },
        uForest: { value: L.forest }, uCliff: { value: L.cliff }, uNear: { value: L.near ?? 0 }
      },
      vertexShader: GLSL_RIDGE_VERT, fragmentShader: GLSL_RIDGE_FRAG,
      side: THREE.DoubleSide, fog: false, toneMapped: false
    }));
    mat.color = tintCol;
    mat.name = 'ridgePeak' + li;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'FarMountainLayer' + li;
    mesh.renderOrder = -1;
    grp.add(mesh);
    verts += cols * rows;
    if (peakY > peakMax) peakMax = peakY;
  }
  ctx.scene.add(grp);
  ctx.farMountains = grp;
  ctx.mountainLayers = layerInfo;
  ctx.mountainStats = { layers: layers.length, seg: SEG, slopeRows: rows, vertices: verts, peakMax: +peakMax.toFixed(2), shaded: true, sharedSkyUniforms: !!(skyU.uSunDir) };
}

/* ═══════════════════════════════════════════════════════════════════════════
   근경 1~2겹 앞산 침엽수 수관 숲 레이어 (2026-12-26 PR #804 후속)
   · 박지훈 님 기준: 먼 산 3~4겹은 황금 박무 원근감 그대로, 바로 앞산 1~2겹은 "풍성한 숲 능선"
   · FarMountains 셰이더 숲 벨트는 색·명암 톤이지 나무 실루엣이 아니다 → 능선·중턱에 저폴리 침엽수
     수관(전나무/소나무 뾰족 3~4단 스커트) InstancedMesh 를 실제로 앉혀 능선 라인을 숲 실루엣으로 끌어올린다.
   · 표본은 buildFarMountains 가 남긴 layerInfo[0/1].surface(u,v) — 산 격자와 같은 식이라 부양 0.
   · FarMountains 그룹/재질·원경 3·4겹 셰이더는 손대지 않는다(별도 그룹 NearRidgeForest · 그림자 없음 · 8 드로우콜).
   ═══════════════════════════════════════════════════════════════════════════ */
const NEAR_RIDGE_CANOPY = Object.freeze({
  seed: 0x2c0a17,
  // 침엽수 수관 지오메트리 4종 — [tiers, radialSeg, baseR, twin(곁가지 수관 2개 묶음)]
  variants: Object.freeze([
    Object.freeze({ id: 'fir_tall', tiers: 4, seg: 7, baseR: 0.255, seed: 0x3a11, twin: false }),
    Object.freeze({ id: 'fir_wide', tiers: 3, seg: 8, baseR: 0.315, seed: 0x5b27, twin: false }),
    Object.freeze({ id: 'fir_slim', tiers: 3, seg: 7, baseR: 0.215, seed: 0x7c43, twin: false }),
    Object.freeze({ id: 'fir_pair', tiers: 3, seg: 7, baseR: 0.285, seed: 0x9d59, twin: true })
  ]),
  // 겹별 배치 기준표 — layer0(근경 1겹) · layer1(근경 2겹). vMin/vMax=사면 범위 · crestBias=능선 띠 비중 · height=실제 나무 높이(m) · haze=산 셰이더와 같은 대기 원근값
  layers: Object.freeze({
    0: Object.freeze({ count: 2200, vMin: 0.05, vMax: 0.445, crestFront: 0.105, crestBack: 0.055, crestBias: 0.50, height: Object.freeze([2.1, 5.0]), haze: 0.010, slopeMax: 1.28, gapFloor: 0.23, sink: 0.45, spread: Object.freeze([0.98, 1.32]) }),
    1: Object.freeze({ count: 1800, vMin: 0.20, vMax: 0.46, crestFront: 0.095, crestBack: 0.05, crestBias: 0.50, height: Object.freeze([2.5, 5.5]), haze: 0.040, slopeMax: 1.28, gapFloor: 0.24, sink: 0.6, spread: Object.freeze([0.98, 1.30]) })
  })
});

/** 저폴리 침엽수 수관 지오메트리 — 3~4단 톱니 스커트 원뿔(정점 높이 0..1 · 밑동 반경 baseR · 비인덱스 플랫 노멀 · twin 이면 곁가지 수관 2개) */
function makeConiferCanopyGeo(variant) {
  const rng = mulberry32((variant.seed ^ 0x51ed270b) >>> 0);
  const pos = [], uvs = [];
  const tiers = variant.tiers, seg = variant.seg;
  const pushSpire = (br, yStart0, yTop, ox, oz) => {
    const yStart = yStart0 + rng() * 0.015;
    for (let t = 0; t < tiers; t++) {
      const f0 = t / tiers, f1 = (t + 1) / tiers;
      const yBase = yStart + (yTop - 0.11 * yTop - yStart) * Math.pow(f0, 0.92);
      const yApex = yStart + (yTop - yStart) * Math.pow(Math.min(1, f1 + 0.10), 0.92);
      const r = br * Math.pow(1 - f0 * 0.78, 1.08) * (0.94 + rng() * 0.12);
      const rot = rng() * TAU;
      const ax = (rng() - 0.5) * 0.06 * yTop, az = (rng() - 0.5) * 0.06 * yTop;       // 살짝 기우는 꼭대기
      for (let s = 0; s < seg; s++) {
        const a0 = rot + (s / seg) * TAU, a1 = rot + ((s + 1) / seg) * TAU;
        const tip0 = (s % 2 === 0), tip1 = !tip0;
        const r0 = r * (tip0 ? 1.0 : 0.72) * (0.95 + rng() * 0.10);
        const r1 = r * (tip1 ? 1.0 : 0.72) * (0.95 + rng() * 0.10);
        const yb0 = yBase + (tip0 ? -0.018 * yTop : 0.012 * yTop), yb1 = yBase + (tip1 ? -0.018 * yTop : 0.012 * yTop);
        const x0 = Math.cos(a0) * r0, z0 = Math.sin(a0) * r0;
        const x1 = Math.cos(a1) * r1, z1 = Math.sin(a1) * r1;
        // 바깥쪽 향한 감김(정점 → b1 → b0) — 플랫 노멀이 바깥·위를 향한다
        pos.push(ox + ax, yApex, oz + az, ox + x1, yb1, oz + z1, ox + x0, yb0, oz + z0);
        uvs.push(0.5, yApex, 0.5, yb1, 0.5, yb0);
      }
    }
  };
  pushSpire(variant.baseR, 0.085, 1.0, 0, 0);
  if (variant.twin) {
    const side = rng() < 0.5 ? -1 : 1;
    const ox = side * (0.155 + rng() * 0.045), oz = (rng() - 0.5) * 0.10;
    pushSpire(variant.baseR * 0.64, 0.08, 0.70 + rng() * 0.10, ox, oz);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const GLSL_CANOPY_VERT = [
  'attribute vec3 aTint;',
  'varying vec3 vN;',
  'varying vec3 vW;',
  'varying vec3 vTint;',
  'varying float vH;',
  'void main(){',
  '  vec4 lp = vec4(position, 1.0);',
  '  #ifdef USE_INSTANCING',
  '    mat4 im = instanceMatrix;',
  '  #else',
  '    mat4 im = mat4(1.0);',
  '  #endif',
  '  vec4 wp = modelMatrix * im * lp;',
  '  vN = normalize(mat3(modelMatrix) * mat3(im) * normal);',
  '  vW = wp.xyz;',
  '  vTint = aTint;',
  '  vH = uv.y;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}'
].join('\n');
const GLSL_CANOPY_FRAG = [
  // FarMountains 숲 벨트 셰이더와 같은 조명·대기 원근식 — 하늘 유니폼 공유(구역 대기 자동 연동), 노을 역광은 어두운 실루엣 + 금빛 림
  'uniform vec3 uSunDir, uTop, uMid, uHorizon, uFog;',
  'uniform float uHaze;',
  'varying vec3 vN; varying vec3 vW; varying vec3 vTint; varying float vH;',
  'void main(){',
  '  vec3 N = normalize(vN);',
  '  vec3 L = normalize(uSunDir);',
  '  vec3 V = normalize(cameraPosition - vW);',
  '  float warm = clamp((uMid.r - uMid.b) * 0.9 + (uHorizon.r - uHorizon.b) * 0.5, 0.0, 1.0);',
  '  float night = smoothstep(0.30, 0.80, -L.y);',
  '  float lowSun = 1.0 - smoothstep(0.03, 0.55, L.y);',
  '  float warmF = clamp(warm * 0.92 + lowSun * 0.22, 0.0, 1.0);',
  '  vec3 Nf = normalize(N + vec3(0.0, 0.42, 0.0));',           // 잎 솜털 랩 라이팅(꼭대기·윗면이 덜 검게)
  '  float ndl = dot(Nf, L);',
  '  float dif = clamp(ndl, 0.0, 1.0);',
  '  float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);',
  '  vec3 coniferDeep = vec3(0.006, 0.026, 0.014);',
  '  vec3 mossOlive = vec3(0.030, 0.092, 0.026);',
  '  vec3 foliage = mix(coniferDeep, mossOlive, clamp(0.06 + 0.72 * vH, 0.0, 1.0)) * vTint;',
  // 잎은 따뜻한 역광을 얇게 통과 — 회색으로 뜨지 않고 푸른빛 어린 침엽수 녹색을 유지
  '  vec3 amb = mix(vec3(0.20, 0.30, 0.36), vec3(0.24, 0.25, 0.26), warmF);',
  '  vec3 sunF = mix(vec3(0.98, 1.00, 0.86), vec3(1.30, 1.00, 0.66), warmF);',
  '  vec3 light = amb * (0.55 + 0.45 * wrap) + sunF * dif * (0.50 + 0.50 * wrap);',
  '  vec3 col = foliage * light;',
  // 노을·아침 역광의 수관 끝 금빛 림(꼭대기·가장자리만)
  '  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);',
  '  float rimSun = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);',
  '  vec3 rimCol = mix(vec3(0.90, 0.95, 0.72), vec3(1.0, 0.72, 0.38), warm);',
  '  col += rimCol * rim * rimSun * (0.012 + 0.085 * warm) * (0.20 + 0.80 * vH);',
  // 밤
  '  vec3 nightCol = mix(vec3(0.050, 0.075, 0.14), vec3(0.10, 0.14, 0.22), clamp(wrap * 0.40 + 0.15, 0.0, 1.0));',
  '  col = mix(col, nightCol * (0.55 + 0.45 * vH), night);',
  // 거리별 대기 원근 — 산 셰이더와 같은 황금 박무 혼합(겹별 uHaze)
  '  float lum = dot(col, vec3(0.299, 0.587, 0.114));',
  '  float farK = clamp(uHaze * 1.30, 0.0, 0.78);',
  '  col = mix(col, mix(vec3(lum), col, 0.46) * vec3(1.06, 0.99, 0.90), farK * 0.70);',
  '  vec3 hazeCol = mix(uHorizon, uFog, 0.42);',
  '  vec3 goldenMist = mix(uHorizon, uFog, 0.24) * vec3(1.07, 1.00, 0.92);',
  '  col = mix(col, hazeCol * 1.02, clamp(uHaze * (1.0 - night * 0.80), 0.0, 0.94));',
  '  col = mix(col, goldenMist, farK * 0.34 * (1.0 - night * 0.6));',
  '  col = pow(clamp(col, 0.0, 1.0), vec3(0.4545));',
  '  gl_FragColor = vec4(col, 1.0);',
  '}'
].join('\n');

/** 근경 1~2겹 앞산 능선·중턱 침엽수 수관 숲 — InstancedMesh(그림자 없음 · FarMountains 별도 그룹) */
function buildNearRidgeForest(ctx) {
  const layers = ctx.mountainLayers;
  if (!layers || layers.length < 2) return;
  const skyU = (ctx.skyMat && ctx.skyMat.uniforms) || {};
  const sunU = skyU.uSunDir || { value: ctx.sunDir || new THREE.Vector3(0.42, 0.55, 0.5).normalize() };
  const topU = skyU.uTop || { value: new THREE.Color(0x6f9fd4) };
  const midU = skyU.uMid || { value: new THREE.Color(0xf3c795) };
  const horU = skyU.uHorizon || { value: new THREE.Color(0xffe3b8) };
  const fogU = { value: ctx.scene.fog ? ctx.scene.fog.color : new THREE.Color(0xc4835c) };
  const grp = new THREE.Group();
  grp.name = 'NearRidgeForest';
  const stats = { total: 0, layer0: 0, layer1: 0, meshes: 0, variants: NEAR_RIDGE_CANOPY.variants.length, triangles: 0, layer0Radius: null, layer1Radius: null, layer0TopY: null, layer1TopY: null, slopeRejected: 0, gapRejected: 0, peakRejected: 0, crestShare0: 0, crestShare1: 0, minY: Infinity, maxY: -Infinity, haze: [NEAR_RIDGE_CANOPY.layers[0].haze, NEAR_RIDGE_CANOPY.layers[1].haze] };
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();

  for (const li of [0, 1]) {
    const info = layers[li];
    const cfg = NEAR_RIDGE_CANOPY.layers[li];
    const rng = mulberry32((DEFAULT_SEED ^ NEAR_RIDGE_CANOPY.seed ^ Math.imul(li + 1, 0x9e3779b1)) >>> 0);
    const buckets = NEAR_RIDGE_CANOPY.variants.map(() => []);
    let placed = 0, crestPlaced = 0, tries = 0, slopeRej = 0, gapRej = 0, peakRej = 0;
    const rSpan = info.rOut - info.rIn;
    const vSpan = cfg.vMax - cfg.vMin;
    while (placed < cfg.count && tries < cfg.count * 22) {
      tries++;
      const u = rng();
      let v, onCrest = false;
      if (rng() < cfg.crestBias) {
        v = info.crest - cfg.crestFront + rng() * (cfg.crestFront + cfg.crestBack);
        onCrest = true;
      } else {
        v = cfg.vMin + Math.pow(rng(), 1.22) * vSpan;
      }
      v = clamp(v, cfg.vMin, cfg.vMax);
      const p = info.surface(u, v);
      // 정상 노두(숲 선 위 바위) — 가장 높은 봉우리는 민둥바위로 남겨 숲 능선 사이로 산줄기가 읽히게
      const hN = clamp((p.y - info.y0) / Math.max(1, info.peakH - info.y0), 0, 1);
      if (hN > info.forest - 0.065) { peakRej++; continue; }
      // 급경사 절벽면은 비워 암벽 노두 유지
      const du = 0.0035, dv = 0.012;
      const pv0 = Math.max(cfg.vMin, v - dv), pv1 = Math.min(cfg.vMax, v + dv);
      const pU = info.surface(u, pv0), pD = info.surface(u, pv1);
      const pA = info.surface((u + du) % 1, v), pB = info.surface((u - du + 1) % 1, v);
      const dyR = (pD.y - pU.y) / Math.max(0.01, (pv1 - pv0) * rSpan);
      const dyU = (pA.y - pB.y) / Math.max(0.5, 2 * p.r * TAU * du);
      if (Math.hypot(dyR, dyU) > cfg.slopeMax) { slopeRej++; continue; }
      // 군락(숲 패치) — 낮은 곳은 빈터/노두로 남겨 자연스러운 밀도 변화
      const patch = pfbm(u, v * 0.85, 11, 2, 601 + li * 29, 3);
      if (patch < cfg.gapFloor) { gapRej++; continue; }
      const vi = rng() < 0.30 ? 0 : rng() < 0.50 ? 1 : rng() < 0.72 ? 2 : 3;
      const height = cfg.height[0] + Math.pow(rng(), 1.45) * (cfg.height[1] - cfg.height[0]);
      const tallK = 0.86 + (patch - cfg.gapFloor) * 0.5 + rng() * 0.18;
      // 군락별 수고 변주 — 같은 둘레라도 성목 군락(높음) ↔ 어린 숲(낮음)으로 능선 실루엣이 들쭉날쭉
      const stand = 0.78 + 0.52 * pfbm(u, 0.17, 6, 1, 811 + li * 37, 2);
      const s = Math.min(height * clamp(tallK, 0.82, 1.2) * stand, cfg.height[1] * 1.18);
      const spread = cfg.spread[0] + rng() * (cfg.spread[1] - cfg.spread[0]);
      const yaw = rng() * TAU;
      const tilt = (rng() - 0.5) * 0.08;
      _e.set(tilt, yaw, (rng() - 0.5) * 0.08, 'YXZ'); _q.setFromEuler(_e);
      _p.set(p.x, p.y - cfg.sink, p.z);
      _s.set(s * spread, s, s * spread);
      _m.compose(_p, _q, _s);
      // 수관 색 변주 — 깊은 청록 ↔ 따뜻한 올리브 · 높은(능선) 나무일수록 살짝 밝게
      const br = 0.72 + rng() * 0.34 + (onCrest ? 0.06 : 0);
      const warmMix = rng();
      const tint = [br * (0.92 + warmMix * 0.18), br * (0.98 + warmMix * 0.08), br * (1.06 - warmMix * 0.28)];
      buckets[vi].push({ m: _m.clone(), tint, y: p.y, v, onCrest, h: s });
      placed++; if (onCrest) crestPlaced++;
      if (p.y < stats.minY) stats.minY = p.y;
      if (p.y > stats.maxY) stats.maxY = p.y;
    }
    // 겹별 재질(대기 원근 uHaze) — 하늘 유니폼 공유
    const mat = ctx.track(new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: sunU, uTop: topU, uMid: midU, uHorizon: horU, uFog: fogU,
        uHaze: { value: cfg.haze }
      },
      vertexShader: GLSL_CANOPY_VERT, fragmentShader: GLSL_CANOPY_FRAG,
      side: THREE.FrontSide, fog: false, toneMapped: false
    }));
    mat.name = 'ridgeCanopy' + li;
    let layerTris = 0;
    for (let vi = 0; vi < NEAR_RIDGE_CANOPY.variants.length; vi++) {
      const list = buckets[vi];
      if (!list.length) continue;
      const vdef = NEAR_RIDGE_CANOPY.variants[vi];
      const geo = ctx.track(makeConiferCanopyGeo(vdef));
      const tints = new Float32Array(list.length * 3);
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.name = 'ridgeCanopy:' + li + ':' + vdef.id;
      for (let i = 0; i < list.length; i++) {
        im.setMatrixAt(i, list[i].m);
        tints[i * 3] = list[i].tint[0]; tints[i * 3 + 1] = list[i].tint[1]; tints[i * 3 + 2] = list[i].tint[2];
      }
      geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      im.userData.natureKind = 'ridgeCanopy'; im.userData.layer = li; im.userData.variant = vdef.id; im.userData.count = list.length;
      ctx.track(im);
      grp.add(im);
      stats.meshes++; stats.total += list.length;
      layerTris += list.length * vdef.tiers * vdef.seg * (vdef.twin ? 2 : 1);
    }
    stats.triangles += layerTris;
    stats['layer' + li] = placed;
    stats['crestShare' + li] = placed ? +(crestPlaced / placed).toFixed(3) : 0;
    stats.slopeRejected += slopeRej; stats.gapRejected += gapRej; stats.peakRejected += peakRej;
    stats['layer' + li + 'Radius'] = [+(info.rIn + rSpan * cfg.vMin).toFixed(1), +(info.rIn + rSpan * cfg.vMax).toFixed(1)];
    const mid = Math.round((info.rIn + rSpan * info.crest) * 10) / 10;
    const cy = [];
    for (let k = 0; k < 16; k++) cy.push(+info.topY(k / 16).toFixed(1));
    stats['layer' + li + 'TopY'] = { crestR: mid, samples: cy };
  }
  stats.minY = +stats.minY.toFixed(2); stats.maxY = +stats.maxY.toFixed(2);
  ctx.scene.add(grp);
  ctx.nearForestGroup = grp;
  ctx.nearForestStats = stats;
  return stats;
}


/* ═══════════════════════════════════════════════════════════════════════════
   다크엔진 자연 표준(nature_darkengine.js) — 1~3구역 숲 산포 + 발치 능선 숲
   · 원뿔 배경 소나무(HillPines) → createTreeLibrary() 소나무·참나무·자작나무·고사목(+ 개울가 버드나무)
   · scatterLandscape() 공식 산포 — 군락/빈 여백 · 침엽/활엽 패치 · 밑동 3단(관목·고사리·작은 돌) · 제외 구역 100% 비움
   · 발치 앞구릉(FarHillLayer0) 능선 숲 — 같은 수목 지오메트리를 InstancedMesh 로(그림자 없음 · 원거리)
   · 바위는 createFracturedRockPool({ count: 20 }) 풀(pushPoolRock → flushPoolRocks, NatureRocks)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildNatureForest(ctx) {
  const F = NATURE_FOREST;
  const lib = ctx.nature.library, pool = ctx.nature.rockPool;
  const sc = Nature.scatterLandscape({
    seed: F.seed,
    bounds: { minX: F.bounds.minX, maxX: F.bounds.maxX, minZ: F.bounds.minZ, maxZ: F.bounds.maxZ },
    heightAt: getTerrainHeight,
    library: lib, rockPool: pool, rockPoolSize: pool.count,
    path: LAYOUT.paths[0].pts, pathClear: 2.8,
    stream: { pts: STREAM_PTS, width: 4.2, clear: 1.8 },
    exclusions: [(x, z) => !forestAllowedAt(x, z)],
    clearings: F.clearings,
    shadowCenter: [F.shadowCenter.x, F.shadowCenter.z], shadowDistance: F.shadowDistance,
    treeCount: F.treeCount, rockCount: 0, deepDeadChance: F.deepDeadChance,
    understory: true
  });
  sc.group.name = 'NatureForest';
  ctx.track(sc);
  ctx.scene.add(sc.group);
  ctx.nature.scatter = sc;

  const trees = sc.instances.trees;
  const zones = { meadow: 0, pinehill: 0, watchtower: 0 };
  let streamWillows = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const zn = getZoneAt(t.x, t.z);
    if (zn) zones[zn]++;
    if (t.species === 'willow' && distToStream(t.x, t.z) < 14) streamWillows++;
  }
  const ridgeTrees = buildNatureRidgeForest(ctx);
  // 언덕 사면 절단면 바위 — 기존 HillRocks(Dodecahedron 52) 자리를 그대로 바위 풀로
  let hillRocks = 0, hrGuard = 0;
  {
    const hr = mulberry32(0x4017);
    while (hillRocks < 52 && hrGuard++ < 900) {
      const x = 94 + hr() * 50;
      const z = (hr() * 2 - 1) * 30;
      if (Math.abs(z) < 16.5) continue;
      if (distToPath(x, z) < 3.2) continue;
      if (Math.hypot(x - TERRAIN.tower.x, z - TERRAIN.tower.z) < 19.0) continue;
      const sc = 0.8 + hr() * 1.3;
      pushPoolRock(ctx, x, z, sc * 0.56, {
        yaw: hr() * TAU, tiltX: (hr() - 0.5) * 0.5, tiltZ: (hr() - 0.5) * 0.5,
        sx: 0.9 + hr() * 0.5, sy: 0.58 + hr() * 0.35, sz: 0.9 + hr() * 0.5, tag: 'hill'
      });
      hillRocks++;
    }
  }
  ctx.nature.hillRockCount = hillRocks;
  const st = sc.stats;
  ctx.nature.stats = {
    standard: Nature.MODULE_ID + '@' + Nature.MODULE_VERSION,
    seed: F.seed,
    trees: st.trees.total, bySpecies: Object.assign({}, st.trees.bySpecies),
    zones, streamWillows,
    ridgeTrees,
    shadowNear: st.trees.near, shadowFar: st.trees.far,
    understory: Object.assign({}, st.understory),
    boulders: 0, hillRocks, smallRocks: st.understory.smallRocks,
    cluster: Object.assign({}, st.cluster),
    exclusionViolations: st.exclusionViolations,
    scatterMeshes: st.meshCount,
    rockPoolGeometries: pool.count,
    ridgeMeshes: ctx.nature.ridgeGroup ? ctx.nature.ridgeGroup.children.length : 0
  };
  ctx.hillVegStats = {
    pines: st.trees.bySpecies.pine, trees: st.trees.total, bySpecies: Object.assign({}, st.trees.bySpecies),
    zone3: zones.watchtower, ridgeRing: ridgeTrees, hillRocks
  };
}

/** 발치 앞구릉(FarHillLayer0 r=106) 능선 숲 — createTreeLibrary 지오메트리 InstancedMesh(원거리 · 그림자 없음) */
function buildNatureRidgeForest(ctx) {
  const F = NATURE_FOREST;
  const lib = ctx.nature.library;
  const rng = mulberry32((DEFAULT_SEED ^ F.ridgeSeed) >>> 0);
  const ridgeTop = (u) => {
    const n1 = pfbm(u, 0.5, 7, 1, 11, 3), n2 = pfbm(u, 0.5, 26, 1, 18, 2);
    return 1.2 + Math.pow(n1, 1.5) * 2.3 + n2 * 2.3 * 0.22;
  };
  const buckets = new Map();
  for (const id of Nature.SPECIES_IDS) buckets.set(id, []);
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const cx = F.ridgeCenter.x, cz = F.ridgeCenter.z;
  let n = 0;
  for (let i = 0; i < F.ridgeCount; i++) {
    const u = (i + rng() * 0.9) / F.ridgeCount;
    const a = u * TAU;
    const rr = F.ridgeRingR + (rng() - 0.5) * 6.0;
    const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    const skip = rng() < 0.14;
    const rSp = rng();
    const species = rSp < 0.50 ? 'pine' : rSp < 0.70 ? 'oak' : rSp < 0.85 ? 'birch' : 'dead';
    const height = 7.6 + rng() * 4.4;
    const yaw = rng() * TAU;
    const tiltX = (rng() - 0.5) * 0.05, tiltZ = (rng() - 0.5) * 0.05;
    const shade = 0.56 + rng() * 0.22;
    if (skip) continue;
    const sp = lib.species[species];
    const sc = height / sp.height;
    _e.set(tiltX, yaw, tiltZ, 'YXZ'); _q.setFromEuler(_e);
    _p.set(x, ridgeTop(u % 1) - 0.45, z); _s.set(sc, sc, sc);
    buckets.get(species).push({ m: new THREE.Matrix4().compose(_p, _q, _s), c: [shade, shade * 1.04, shade * 0.92] });
    n++;
  }
  const grp = new THREE.Group();
  grp.name = 'NatureRidgeForest';
  const _c = new THREE.Color();
  for (const id of Nature.SPECIES_IDS) {
    const list = buckets.get(id);
    if (!list.length) continue;
    const sp = lib.species[id];
    for (const part of ['trunk', 'foliage']) {
      const geo = part === 'trunk' ? sp.trunkGeo : sp.foliageGeo;
      const mat = part === 'trunk' ? lib.materials.bark : sp.foliageMaterial;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      im.name = 'ridge:' + id + ':' + part;
      for (let i = 0; i < list.length; i++) {
        im.setMatrixAt(i, list[i].m);
        if (part === 'foliage') { _c.setRGB(list[i].c[0], list[i].c[1], list[i].c[2]); im.setColorAt(i, _c); }
      }
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.userData.natureKind = 'ridgeTree'; im.userData.species = id;
      grp.add(im);
    }
  }
  ctx.scene.add(grp);
  ctx.nature.ridgeGroup = grp;
  return n;
}

/* ── 다크엔진 절단면 바위 풀 — 거북이 등껍질/감자 돌(DodecahedronGeometry) 대체 ──
 *  pushPoolRock() 으로 각 구역 배치를 모아 두었다가 flushPoolRocks() 가 지오메트리별 InstancedMesh(최대 20)로 조립한다. */
function pushPoolRock(ctx, x, z, scale, o = {}) {
  const list = ctx.nature.rockList;
  const geoIndex = list.length % ctx.nature.rockPool.count;
  const y = Number.isFinite(o.y) ? o.y : getTerrainHeight(x, z) - scale * 0.06;
  list.push({
    x, z, y, scale, geoIndex,
    yaw: Number.isFinite(o.yaw) ? o.yaw : 0,
    tiltX: Number.isFinite(o.tiltX) ? o.tiltX : 0,
    tiltZ: Number.isFinite(o.tiltZ) ? o.tiltZ : 0,
    sx: Number.isFinite(o.sx) ? o.sx : 1,
    sy: Number.isFinite(o.sy) ? o.sy : 1,
    sz: Number.isFinite(o.sz) ? o.sz : 1,
    tag: o.tag || 'field'
  });
  return list.length - 1;
}

function flushPoolRocks(ctx) {
  const pool = ctx.nature.rockPool, list = ctx.nature.rockList;
  const buckets = new Map();
  for (let i = 0; i < list.length; i++) {
    const gi = list[i].geoIndex % pool.count;
    if (!buckets.has(gi)) buckets.set(gi, []);
    buckets.get(gi).push(list[i]);
  }
  const grp = new THREE.Group();
  grp.name = 'NatureRocks';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  for (const [gi, arr] of buckets) {
    const im = new THREE.InstancedMesh(pool.geometries[gi], pool.material, arr.length);
    im.name = 'NatureRocks:g' + String(gi).padStart(2, '0');
    for (let i = 0; i < arr.length; i++) {
      const r = arr[i];
      _e.set(r.tiltX, r.yaw, r.tiltZ, 'YXZ'); _q.setFromEuler(_e);
      _p.set(r.x, r.y, r.z); _s.set(r.scale * r.sx, r.scale * r.sy, r.scale * r.sz);
      _m.compose(_p, _q, _s);
      im.setMatrixAt(i, _m);
    }
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    im.instanceMatrix.needsUpdate = true;
    im.userData.natureKind = 'rock';
    grp.add(im);
  }
  ctx.scene.add(grp);
  ctx.natureRocks = grp;
  ctx.nature.rockMeshCount = buckets.size;
  if (ctx.nature.stats) {
    ctx.nature.stats.boulders = list.length;
    ctx.nature.stats.rockCounts = Object.assign({}, ctx.nature.rockCounts || {});
    ctx.nature.stats.rockMeshes = buckets.size;
  }
  return list.length;
}
/* ═══════════════════════════════════════════════════════════════════════════
   지면 다층 노이즈 블렌딩 — 2026-12-26 박지훈 님 "필드 잔디바닥이 너무 한색으로"
   · 1m 타일 반복을 없애고 월드 좌표 기준 3겹 회전 샘플 + fbm 매크로 얼룩으로
     짙은 이끼 초록 · 따뜻한 올리브 잔디 · 누른 마른 풀 · 길가/망루 발치 흙 얼룩 · 잔자갈을 섞는다.
   · 색감은 노을 폐허(3구역)에 맞춰 마른 풀·재빛 흙 쪽으로 기울고, 1·2구역은 마을(PR #782)처럼 초록을 살린다.
   ═══════════════════════════════════════════════════════════════════════════ */
const TERRAIN_NOISE_GLSL = `
float trH21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float trNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = trH21(i), b = trH21(i + vec2(1.0, 0.0)), c = trH21(i + vec2(0.0, 1.0)), d = trH21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float trFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * trNoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; } return s / 0.9375; }
`;
const TERRAIN_BLEND_BLOCK = [
  '  vec2 trW = vTrWPos.xz;',
  '  vec3 trA = texture2D(map, (mat2(0.866, -0.5, 0.5, 0.866) * trW) / 8.5).rgb;',
  '  vec3 trB = texture2D(map, (mat2(0.5, 0.866, -0.866, 0.5) * trW) / 3.1).rgb;',
  '  vec3 trC = texture2D(map, (mat2(0.94, 0.34, -0.34, 0.94) * trW) / 26.0).rgb;',
  '  float trNano = trFbm(trW * 0.33 + 3.1);',
  '  float trMid = trFbm(trW * 0.085 + vec2(7.0, 2.0));',
  '  float trMacro = trFbm(trW * 0.021 + vec2(1.7, 9.0));',
  '  vec3 trGrain = mix(trB, trA, smoothstep(0.32, 0.68, trMid));',
  '  trGrain = mix(trGrain, trC, 0.32);',
  '  float trLum = dot(trGrain, vec3(0.299, 0.587, 0.114));',
  '  vec3 trMoss = vec3(0.058, 0.112, 0.038);',
  '  vec3 trOlive = vec3(0.128, 0.178, 0.050);',
  '  vec3 trDry = vec3(0.270, 0.235, 0.090);',
  '  float trDryM = smoothstep(0.50, 0.80, trFbm(trW * 0.043 + vec2(13.0, 4.0)) + (trMacro - 0.5) * 0.45);',
  '  float trMossM = smoothstep(0.42, 0.74, trFbm(trW * 0.062 + vec2(2.0, 17.0)));',
  '  vec3 trCol = mix(trOlive, trMoss, trMossM);',
  '  trCol = mix(trCol, trDry, trDryM * 0.62);',
  '  trCol *= 0.55 + trLum * 1.55 + (trNano - 0.5) * 0.24;',
  '  trCol *= 0.70 + 0.54 * trMacro + 0.16 * (trMid - 0.5);',
  // 길가·망루 발치·야영지 흙 얼룩
  '  float trPZ = 1.25 + 1.7 * sin(trW.x * 0.052 + 0.35) + 0.9 * sin(trW.x * 0.021 - 0.8);',
  '  float trDPath = abs(trW.y - trPZ);',
  '  float trDTower = length(trW - vec2(122.4, -2.4));',
  '  float trDCamp = length(trW - vec2(68.6, -3.4));',
  '  float trDirt = (1.0 - smoothstep(1.1, 3.4, trDPath + (trMid - 0.5) * 1.9)) * 0.82;',
  '  trDirt = max(trDirt, (1.0 - smoothstep(5.8, 10.5, trDTower + (trMid - 0.5) * 3.2)) * 0.92);',
  '  trDirt = max(trDirt, (1.0 - smoothstep(2.6, 6.0, trDCamp + (trMid - 0.5) * 2.2)) * 0.72);',
  '  trDirt = clamp(trDirt * (0.66 + trNano * 0.8), 0.0, 0.93);',
  '  vec3 trDirtCol = vec3(0.215, 0.160, 0.100) * (0.55 + trB * 1.6);',
  // 잔자갈·균열 점박이
  '  float trGrit = smoothstep(0.74, 0.92, trNoise(trW * 9.0)) * 0.30 * (0.25 + trDirt) + smoothstep(0.82, 0.96, trNoise(trW * 17.0)) * 0.16;',
  '  trCol = mix(trCol, trDirtCol, trDirt);',
  '  trCol = mix(trCol, vec3(0.34, 0.31, 0.26) * (0.7 + trB * 0.9), trGrit * 0.55);',
  // 2026-12-31 경계선 스무스(영구 기준점) ① 흙↔잔디 경계 자잘 전환 띠
  '  float trBand = trDirt * (1.0 - trDirt) * 4.0;',
  '  float trGravel = smoothstep(0.28, 0.70, trBand * (0.45 + trNano)) * (0.35 + 0.40 * trNano);',
  '  trCol = mix(trCol, vec3(0.30, 0.275, 0.22) * (0.70 + trB * 1.20), trGravel * 0.50);',
  // ② 개울 둑 젖은 호안 — 정점 aTrWet(개울 거리)을 픽셀 fbm 으로 흔들어 0~0.6m 물가만 어둡게(명도↓)
  '  float trShore = smoothstep(0.60, 0.96, vTrWet + (trMid - 0.5) * 0.24 + (trNano - 0.5) * 0.10);',
  '  trCol = mix(trCol, trCol * vec3(0.50, 0.60, 0.48) + vec3(0.002, 0.004, 0.002), trShore * 0.80);',
  // 3구역 고원 — 마른 풀·재빛 흙으로 더 누렇게
  '  float trCrag = smoothstep(92.0, 103.0, trW.x);',
  '  trCol = mix(trCol, trCol * vec3(1.13, 1.02, 0.78) + vec3(0.012, 0.012, 0.0), trCrag * 0.55);',
  // 2구역 숲 바닥 — 눌린 이끼·낙엽
  '  float trForest = smoothstep(45.0, 53.0, trW.x) * (1.0 - smoothstep(86.0, 92.0, trW.x));',
  '  trCol = mix(trCol, trCol * vec3(0.84, 0.88, 0.68), trForest * 0.55);',
  '  diffuseColor.rgb = trCol;'
].join('\n');

/* ═══════════════════════════════════════════════════════════════════════════
   지형 · 흙길 리본 · 개울 · 나무다리 · 서쪽 성문
   ═══════════════════════════════════════════════════════════════════════════ */
function buildTerrain(ctx) {
  const SX = TERRAIN.sizeX, SZ = TERRAIN.sizeZ;
  const SEGX = ctx.quality === 'low' ? 120 : 180, SEGZ = ctx.quality === 'low' ? 96 : 144;
  const geo = ctx.track(new THREE.PlaneGeometry(SX, SZ, SEGX, SEGZ));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const wets = new Float32Array(pos.count);
  const cx = TERRAIN.centerX, cz = TERRAIN.centerZ;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setX(i, x); pos.setZ(i, z);
    pos.setY(i, getTerrainHeight(x, z));
    uv.setXY(i, x / 7.6, z / 7.6);
    // 정점 색 — 다중 스케일 변주 + 구역별 색조(초원 초록 → 숲 바닥 어두운 이끼 → 망루 고원 마른 흙·재빛)
    const w1 = Math.sin(x * 0.055 + 1.3) * Math.cos(z * 0.05 - 0.6) * 0.5 + 0.5;
    const w2 = Math.sin(x * 0.19 - 0.4) * Math.sin(z * 0.17 + 1.1) * 0.5 + 0.5;
    const w3 = Math.sin(x * 0.43 + z * 0.37) * 0.5 + 0.5;
    const v = 0.86 + 0.2 * w1 + 0.12 * w2 + 0.07 * w3;
    let r = clamp(v * (0.96 + 0.1 * w2), 0, 1.4), g = clamp(v * 1.04, 0, 1.4), b = clamp(v * (0.78 + 0.16 * (1 - w2)), 0, 1.4);
    // 2구역 숲 바닥 — 진되고 누른 이끼·낙엽 톤
    const forest = smoothstep01((x - 45) / 8) * (1 - smoothstep01((x - 88) / 6));
    r = lerp(r, r * 0.86, forest); g = lerp(g, g * 0.92, forest); b = lerp(b, b * 0.74, forest);
    // 3구역 고원 — 마른 흙·재빛 돌 바닥
    const crag = smoothstep01((x - 92) / 9);
    r = lerp(r, r * 1.24 + 0.06, crag * 0.75); g = lerp(g, g * 1.02, crag * 0.75); b = lerp(b, b * 0.82, crag * 0.75);
    // 개울 둑 — 축축한 진흙·짙은 이끼
    const wet = 1 - smoothstep01((distToStream(x, z) - 1.2) / 2.6);
    r = lerp(r, r * 0.56, wet * 0.85); g = lerp(g, g * 0.66, wet * 0.85); b = lerp(b, b * 0.58, wet * 0.85);
    // 2026-12-31 경계선 스무스 — 개울 둑 젖은 호안 마스크(셰이더가 fbm 으로 흔들어 사용)
    wets[i] = wet;
    colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aTrWet', new THREE.BufferAttribute(wets, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const terrainMat = ctx.track(ctx.M.grass.clone());
  terrainMat.name = 'terrainBlend';
  terrainMat.userData.tile = 1;
  terrainMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vTrWPos;\nvarying float vTrWet;\nattribute float aTrWet;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTrWPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  vTrWet = aTrWet;');
    sh.fragmentShader = 'varying vec3 vTrWPos;\nvarying float vTrWet;\n' + TERRAIN_NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', TERRAIN_BLEND_BLOCK)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= mix(1.0, 0.44, trShore);');
  };
  terrainMat.customProgramCacheKey = () => 'eastfieldTerrainBlend2';
  const terrain = new THREE.Mesh(geo, terrainMat);
  terrain.name = 'Terrain';
  terrain.receiveShadow = true;
  terrain.castShadow = false;
  ctx.scene.add(terrain);
  ctx.terrain = terrain;
  ctx.terrainMat = terrainMat;
}

/* 2026-12-31 경계선 스무스(영구 기준점) — 흙길 리본 직선 칼선 제거(월드 fbm 알파 페더 + 가장자리 자잘 띠 + 바퀴자국).
 * onBeforeCompile 만 사용 — 드로우콜 +0 · 텍스처 +0. */
const EF_RIBBON_NOISE_GLSL = `
float epHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float epNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = epHash(i), b = epHash(i + vec2(1.0, 0.0)), c = epHash(i + vec2(0.0, 1.0)), d = epHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float epFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * epNoise(p); p = p * 2.07 + vec2(5.3, 9.1); a *= 0.5; } return s / 0.875; }
`;
const EF_STREAM_NOISE_GLSL = `
float esHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float esNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = esHash(i), b = esHash(i + vec2(1.0, 0.0)), c = esHash(i + vec2(0.0, 1.0)), d = esHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float esFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * esNoise(p); p = p * 2.07 + vec2(5.3, 9.1); a *= 0.5; } return s / 0.875; }
`;
function applyDirtRibbonBlend(mat, opts = {}) {
  const rut = opts.rut !== false;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vEpW;\nvarying vec2 vEpUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEpW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vEpUv = uv;');
    const lines = [
      '#include <map_fragment>',
      '  float epEx = min(vEpUv.x, 1.0 - vEpUv.x);',
      '  float epN1 = epFbm(vEpW.xz * 0.62 + vec2(1.3, 4.7));',
      '  float epN2 = epFbm(vEpW.xz * 2.35 + vec2(3.7, 1.9));',
      '  float epN3 = epNoise(vEpW.xz * 11.0);',
      '  float epEdge = epEx + (epN1 - 0.5) * 0.30 + (epN2 - 0.5) * 0.13;'
    ];
    if (rut) {
      lines.push(
        '  float epRut = (1.0 - smoothstep(0.030, 0.115, abs(abs(vEpUv.x - 0.5) - 0.20))) * (0.45 + 0.55 * epN2);',
        '  diffuseColor.rgb *= mix(1.0, 0.66, epRut);',
        '  diffuseColor.rgb *= mix(1.0, 0.86, 1.0 - smoothstep(0.0, 0.12, abs(vEpUv.x - 0.5)));'
      );
    }
    lines.push(
      '  float epGravel = smoothstep(0.16, 0.32, epEx) * (1.0 - smoothstep(0.30, 0.46, epEx)) * smoothstep(0.30, 0.80, epN2 + epN3 * 0.35);',
      '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.22, 1.16, 1.05) + vec3(0.016, 0.014, 0.010), epGravel * 0.62);',
      '  float epAlpha = smoothstep(0.0, 0.30, epEdge) * (0.74 + 0.26 * smoothstep(0.16, 0.58, epEdge + (epN1 - 0.5) * 0.22));'
    );
    let frag = 'varying vec3 vEpW;\nvarying vec2 vEpUv;\n' + EF_RIBBON_NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', lines.join('\n'));
    frag = frag.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n  diffuseColor.a *= epAlpha;');
    sh.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => (opts.cacheKey || 'eastfieldRibbonBlendV1');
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
    const taper = Math.min(smoothstep01(t / 0.06), smoothstep01((1 - t) / 0.06));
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

function buildPaths(ctx) {
  const pathMat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.dirt.map, normalMap: ctx.T.dirt.normalMap, roughnessMap: ctx.T.dirt.roughnessMap,
    alphaMap: ctx.T.ribbonAlpha, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.1, 1.1)
  }));
  pathMat.name = 'pathDirt';
  applyDirtRibbonBlend(pathMat, { cacheKey: 'eastfieldPathDirtBlendV1', rut: true });
  ctx.pathMats = [pathMat];
  const group = new THREE.Group();
  group.name = 'Paths';
  for (let i = 0; i < LAYOUT.paths.length; i++) {
    const def = LAYOUT.paths[i];
    const geo = ctx.track(ribbonGeo(def.pts, def.width, { widthVar: true, seed: i * 1.7 }));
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

/** 1구역 개울 — 흐르는 물결 리본(반투명·법선강한 물결) + 물가 바위 */
function buildStream(ctx) {
  const grp = new THREE.Group();
  grp.name = 'MeadowStream';
  const waterMat = ctx.track(new THREE.MeshStandardMaterial({
    map: ctx.T.water.map, normalMap: ctx.T.water.normalMap, roughnessMap: ctx.T.water.roughnessMap,
    color: 0xcfe2ea, roughness: 0.3, metalness: 0.08, transparent: true, opacity: 0.88,
    normalScale: new THREE.Vector2(1.6, 1.6), depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  }));
  waterMat.name = 'streamWater';
  /* 2026-12-31 경계선 스무스(영구 기준점) — 1구역 개울 수면: 월드 fbm 으로 흔든 물가 소프트 알파 페드 +
   * 깊이(중심도) 기반 엷은 청록→깊은 청남 + 물가·나무다리 접선 노이즈 레이스 거품. 드로우콜 +0 · 텍스처 +0. */
  {
    const B = TERRAIN.bridge;
    const efStreamU = {
      bridge: { value: new THREE.Vector4(B.x, B.z, 1, 0) },
      dim: { value: new THREE.Vector4(B.len * 0.5 - 0.15, B.width * 0.5 - 0.05, 0, 0) }
    };
    waterMat.onBeforeCompile = (sh) => {
      sh.uniforms.uEfBridge = efStreamU.bridge;
      sh.uniforms.uEfBridgeDim = efStreamU.dim;
      sh.vertexShader = 'varying vec2 vEsUv;\nvarying vec3 vEsW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEsUv = uv;\n  vEsW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      const lines = [
        '#include <map_fragment>',
        '  float esEdge = min(vEsUv.x, 1.0 - vEsUv.x) * 2.0;',
        '  float esN1 = esFbm(vEsW.xz * 0.58 + vec2(2.3, 5.1));',
        '  float esN2 = esFbm(vEsW.xz * 2.15 + vec2(7.7, 1.3));',
        '  float esN3 = esNoise(vEsW.xz * 9.5 + vec2(1.1, 0.7));',
        '  float esEw = esEdge + (esN1 - 0.5) * 0.62 + (esN2 - 0.5) * 0.20;',
        '  float esDep = smoothstep(0.05, 0.85, clamp(esEw, 0.0, 1.0));',
        '  diffuseColor.rgb *= mix(vec3(1.30, 1.34, 1.16), vec3(0.62, 0.78, 0.98), esDep);',
        '  float esLace = (1.0 - smoothstep(0.04, 0.44, esEw)) * smoothstep(0.42, 0.82, esN2 * 0.55 + esN3 * 0.55);',
        '  vec2 esBd = vEsW.xz - uEfBridge.xy;',
        '  float esBa = esBd.x * uEfBridge.z + esBd.y * uEfBridge.w;',
        '  float esBl = -esBd.x * uEfBridge.w + esBd.y * uEfBridge.z;',
        '  float esSd = max(abs(esBa) - uEfBridgeDim.x, abs(esBl) - uEfBridgeDim.y);',
        '  float esContact = (1.0 - smoothstep(0.0, 0.48, abs(esSd))) * smoothstep(0.40, 0.78, esN2 * 0.70 + esN3 * 0.50);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.72, 0.70), clamp(esLace * 0.50 + esContact * 0.60, 0.0, 0.85));',
        '  diffuseColor.a *= smoothstep(-0.03, 0.42, esEw);'
      ];
      sh.fragmentShader = 'varying vec2 vEsUv;\nvarying vec3 vEsW;\nuniform vec4 uEfBridge;\nuniform vec4 uEfBridgeDim;\n' + EF_STREAM_NOISE_GLSL + sh.fragmentShader.replace('#include <map_fragment>', lines.join('\n'));
    };
    waterMat.customProgramCacheKey = () => 'eastFieldStreamBlendV1';
  }
  ctx.waterMat = waterMat;
  const curve = new THREE.CatmullRomCurve3(STREAM_PTS.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const steps = Math.round(len / 1.0);
  const sampled = curve.getSpacedPoints(steps);
  const positions = new Float32Array((steps + 1) * 2 * 3);
  const uvs = new Float32Array((steps + 1) * 2 * 2);
  const indices = [];
  let acc = 0;
  for (let i = 0; i <= steps; i++) {
    const p = sampled[i], p2 = sampled[Math.min(steps, i + 1)], p0 = sampled[Math.max(0, i - 1)];
    let tx = p2.x - p0.x, tz = p2.z - p0.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    // 2026-12-31 경계선 스무스 — 수면 리본을 물리 폭의 1.5배로 넓게 깔고, uv.x 0/1 이 '원래 물가'를 가리키게 해
    // 가장자리 노이즈 알파 페더가 지오메트리 안에서 0으로 스며 사라지게 한다(직선 칼선 방지)
    const w = (1.55 + 0.45 * Math.sin(i * 0.33 + 1.1)) * 1.5;
    if (i > 0) acc += Math.hypot(p.x - sampled[i - 1].x, p.z - sampled[i - 1].z);
    const lx = p.x + nx * w, lz = p.z + nz * w, rx = p.x - nx * w, rz = p.z - nz * w;
    const y = Math.max(getTerrainHeight(p.x, p.z) + 0.24, getTerrainHeight(lx, lz) + 0.05, getTerrainHeight(rx, rz) + 0.05);
    const k = (i * 2) * 3;
    positions[k] = lx; positions[k + 1] = y; positions[k + 2] = lz;
    positions[k + 3] = rx; positions[k + 4] = y; positions[k + 5] = rz;
    const ku = (i * 2) * 2;
    uvs[ku] = -0.25; uvs[ku + 1] = acc / 3.2; uvs[ku + 2] = 1.25; uvs[ku + 3] = acc / 3.2;
    if (i < steps) { const a = i * 2, b = i * 2 + 1, c = (i + 1) * 2, d = (i + 1) * 2 + 1; indices.push(a, c, b, b, c, d); }
  }
  const geo = ctx.track(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, waterMat);
  mesh.name = 'stream:water';
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  grp.add(mesh);
  ctx.scene.add(grp);
  ctx.stream = grp;
}

/** 1구역 개울가 나무다리 — 통나무 난간·널빤지 데크·말뚝 (다층 수형과 같은 둥근 부재) */
function buildBridge(ctx) {
  const B = LAYOUT.bridge;
  // 2026-12-31 경계선 스무스 — 수면 높이(개울 중심 지형 + 0.24) 아래 기둥 하단이 젖은 목재로 어둡게
  if (ctx.M.logWet && ctx.M.logWet.userData.wetUniform) ctx.M.logWet.userData.wetUniform.value = getTerrainHeight(B.x, B.z) + 0.24;
  const grp = new THREE.Group();
  grp.name = 'WoodenBridge';
  const b = createBatch(ctx.M);
  const yBase = Math.max(getTerrainHeight(B.x - B.len * 0.5, B.z), getTerrainHeight(B.x + B.len * 0.5, B.z)) + 0.12;
  const deckY = yBase + 0.24;
  ctx.bridgeDeckY = deckY;
  const half = B.len * 0.5, hw = B.width * 0.5;
  // 데크 널빤지 14장 — 미세한 틈·높이 흔들림
  for (let i = 0; i < 14; i++) {
    const px = B.x - half + (i + 0.5) * (B.len / 14);
    const g = bevelBoxGeo(B.len / 14 - 0.025, 0.09, B.width, 0.015);
    place(g, px, deckY + Math.sin(i * 1.7) * 0.012, B.z, 0, 0, (Math.sin(i * 2.3) * 0.006));
    b.add(i % 4 === 1 ? 'timber' : 'timberDark', g);
  }
  // 데크 받침 빔 2개
  for (const sz of [-hw + 0.22, hw - 0.22]) {
    const g = cylGeo(0.13, 0.13, B.len + 0.5, 8);
    place(g, B.x, deckY - 0.14, B.z + sz, 0, 0, Math.PI / 2);
    b.add('beam', g);
  }
  // 말뚝 4쌍 + 난간 통나무(양쪽)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const k of [0.82, 0.36]) {
      const px = B.x + sx * half * k, pz = B.z + sz * (hw - 0.1);
      const gy = getTerrainHeight(px, pz);
      const g = cylGeo(0.12, 0.15, deckY - gy + 1.25, 8);
      place(g, px, gy + (deckY - gy + 1.25) * 0.5 - 0.1, pz);
      b.add('logWet', g);
    }
    // 난간 상·하 통나무
    for (const ry of [1.02, 0.62]) {
      const g = cylGeo(0.065, 0.075, B.len * 0.86, 7);
      place(g, B.x, deckY + ry, B.z + sz * (hw - 0.1), 0, 0, Math.PI / 2);
      b.add('log', g);
    }
  }
  // 양쪽 끝 계단 판 2장씩
  for (const sx of [-1, 1]) for (let s = 0; s < 2; s++) {
    const g = bevelBoxGeo(0.55, 0.1, B.width - 0.2, 0.02);
    place(g, B.x + sx * (half + 0.42 + s * 0.42), deckY - 0.14 - s * 0.17, B.z, 0, 0, 0);
    b.add('timber', g);
  }
  b.flush(grp, { name: 'Bridge' });
  ctx.scene.add(grp);
  ctx.bridge = grp;
}

/** 서쪽 진입 성문 — 마을에서 이어지는 문주 2개 + 목책 날개(평화로운 초원 입구의 반드시 보여줄 관문) */
function buildGate(ctx) {
  const G = LAYOUT.gate;
  const grp = new THREE.Group();
  grp.name = 'EastFieldGate';
  const b = createBatch(ctx.M);
  const gy = getTerrainHeight(G.x, G.z);
  // 문주 2개(통나무 기둥 + 가로들보 + 작은 처마 + 뿔피리 걸이)
  for (const sz of [-1, 1]) {
    const pz = G.z + sz * 2.3;
    const py = getTerrainHeight(G.x, pz);
    const post = cylGeo(0.26, 0.34, 5.4, 10);
    place(post, G.x, py + 2.7, pz);
    b.add('beam', post);
    const cap = bevelBoxGeo(0.86, 0.22, 0.86, 0.03);
    place(cap, G.x, py + 5.42, pz);
    b.add('timberDark', cap);
    const brace = bevelBoxGeo(0.16, 0.16, 1.5, 0.02);
    place(brace, G.x + 0.28, py + 4.5, pz, 0.0, 0.0, -0.72);
    b.add('timber', brace);
    // 돌 기초
    const plinth = bevelBoxGeo(1.15, 0.6, 1.15, 0.04);
    place(plinth, G.x, py + 0.28, pz);
    b.add('stone', plinth);
  }
  // 머리들보 + 깃발 걸이
  const beam = bevelBoxGeo(0.26, 0.3, 5.6, 0.03);
  place(beam, G.x, gy + 5.2, G.z);
  b.add('beam', beam);
  // 목책 날개 — 문 남북으로 뻗은 뾰족 말뚝 팔랑(성문 울타리)
  const rng = mulberry32(0x6a7e);
  for (const dirZ of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const pz = G.z + dirZ * (3.5 + i * 0.62);
      const h = 2.3 + rng() * 0.7;
      const py = getTerrainHeight(G.x, pz);
      const p = cylGeo(0.1, 0.14, h, 7);
      place(p, G.x + (rng() - 0.5) * 0.12, py + h * 0.5, pz, (rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.06);
      b.add('log', p);
      const tip = new THREE.ConeGeometry(0.11, 0.28, 6);
      place(tip, G.x, py + h + 0.1, pz);
      b.add('timberDark', tip);
    }
    // 가로 묶음 나무 2줄
    for (const ry of [0.9, 1.9]) {
      const g = cylGeo(0.07, 0.08, 5.6, 6);
      place(g, G.x + 0.16, gy + ry, G.z + dirZ * (3.5 + 4 * 0.62), Math.PI / 2, 0, 0);
      b.add('log', g);
    }
  }
  b.flush(grp, { name: 'Gate' });
  ctx.scene.add(grp);
  ctx.gate = grp;
}

/* ═══════════════════════════════════════════════════════════════════════════
   풀 포기·들꽃 InstancedMesh — 초원(1구역)과 숲 바닥(2구역)에 흩뿌린다
   ═══════════════════════════════════════════════════════════════════════════ */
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

function buildGrassTufts(ctx) {
  if (ctx.quality === 'low') return;
  const rng = mulberry32(0x63055);
  const bladeGeo = (() => {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2);
    return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed()]);
  })();
  ctx.track(bladeGeo);
  const bladeMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.blade, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.95, metalness: 0, color: 0xffffff }));
  bladeMat.name = 'blade';
  ctx.bladeMat = bladeMat;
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
  const flowerMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.flower, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }));
  flowerMat.name = 'flower';
  flowerMat.onBeforeCompile = bladeMat.onBeforeCompile;

  const N_BLADE = 2600, N_FLOWER = 300;
  const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, N_BLADE);
  const flowers = new THREE.InstancedMesh(bladeGeo, flowerMat, N_FLOWER);
  blades.name = 'GrassTufts'; flowers.name = 'WildFlowers';
  blades.receiveShadow = true; blades.castShadow = false;
  flowers.receiveShadow = false; flowers.castShadow = false;
  blades.frustumCulled = false; flowers.frustumCulled = false;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  let bi = 0, fi = 0, guard = 0;
  while (bi < N_BLADE && guard++ < N_BLADE * 16) {
    // 1·2구역 위주로 흩뿌린다(3구역 고원은 마른 풀이라 적게)
    const x = 3 + rng() * 92;
    const z = (rng() * 2 - 1) * 30 + pathCenterZ(x);
    if (Math.abs(z - 0) > 44) continue;
    if (distToPath(x, z) < 1.2) continue;
    if (distToStream(x, z) < 2.3) continue;
    if (Math.hypot(x - TERRAIN.camp.x, z - TERRAIN.camp.z) < 3.4) continue;
    if (Math.hypot(x - TERRAIN.gate.x, z - TERRAIN.gate.z) < 4.2) continue;
    const y = getTerrainHeight(x, z);
    const zoneBoost = x < 46 ? 1.0 : (x < 92 ? 0.78 : 0.4);
    const sc = (0.38 + rng() * 0.5) * zoneBoost;
    _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
    _p.set(x, y - 0.02, z); _s.set(sc * (1.45 + rng() * 0.6), sc, sc);
    _m.compose(_p, _q, _s);
    blades.setMatrixAt(bi, _m);
    const tone = (0.88 + rng() * 0.3) * (x > 46 ? 0.82 : 1.0);
    _c.setRGB(tone * (0.94 + rng() * 0.1), tone * 1.06, tone * 0.78);
    blades.setColorAt(bi, _c);
    bi++;
  }
  while (fi < N_FLOWER && guard++ < N_BLADE * 22) {
    const x = 4 + rng() * 44;
    const z = pathCenterZ(x) + (rng() * 2 - 1) * 15;
    if (distToPath(x, z) < 1.35 || distToStream(x, z) < 2.4) continue;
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
   viewer-vfx 스타일 3겹 GLSL 노이즈 화염 + GPU 시드 입자(불티·연기·먼지)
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
  float y = uv.y;
  float t = uTime;
  vec2 p = vec2(x * 1.55 + uSeed, y * 2.15 - t * 1.15 + uSeed * 2.3);
  float w1 = fbm3(p + vec2(0.0, -t * 0.55));
  float w2 = snoise(p + vec2(7.1, 4.3) + vec2(-t * 0.35, 0.0));
  vec2 pw = p + vec2(w1 * 1.45 + x * 0.55 * (1.0 - y), w2 * 0.95);
  float n1 = fbm4(pw * 1.55 + 3.7);
  float n2 = snoise(pw * 3.6 + 13.1);
  float taper = mix(1.0, 0.05, pow(y, 0.92));
  float width = taper * (0.60 + 0.42 * (n1 * 0.5 + 0.5) + 0.22 * n2 + 0.16 * w1);
  float d = abs(x) / max(width, 0.02);
  float body = 1.0 - smoothstep(0.55, 1.12, d + y * 0.35 * n1);
  float topFade = 1.0 - smoothstep(0.50, 0.98, y + 0.33 * n1 + 0.16 * w2);
  float baseFade = smoothstep(0.0, 0.075, y);
  float alpha = clamp(body * topFade * baseFade, 0.0, 1.0);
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
attribute vec4 aSeed;
attribute float aSize;
varying float vA; varying vec3 vC;
void main(){
  float t = uTime;
  float ang0 = aSeed.x, r0 = aSeed.y, ph = aSeed.z, sp = aSeed.w;
  float life = fract(t * sp + ph);
  vec3 p; float sz = 1.0; float al = 1.0; float c = life;
  if (uStyle == 0) {
    float ang = ang0 + sin(t * 1.1 + ph * 31.0) * 0.8 + life * 2.2;
    float rad = r0 * (0.45 + 1.5 * life);
    p = vec3(cos(ang) * rad, life * uSpan, sin(ang) * rad);
    sz = 1.0 - life * 0.55;
    al = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.55, 1.0, life));
    c = life;
  } else if (uStyle == 1) {
    // 먼지 — 넓게 피어오르며 사라지는 먼지 부유
    float ang = ang0 + sin(t * 0.45 + ph * 9.0) * 0.5 + life * 0.9;
    float rad = r0 * (0.6 + 1.3 * life);
    p = vec3(cos(ang) * rad, life * uSpan, sin(ang) * rad);
    al = smoothstep(0.0, 0.2, life) * (1.0 - life) * (1.0 - life);
    sz = 1.0 + life * 1.8;
    c = life;
  } else {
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
   3구역 · 낡은 망루 폐허 — 부서진 석조 망루 · 무너진 아치 · 돌기둥 · 돌담 · 붉은 깃발 · 화로
   ═══════════════════════════════════════════════════════════════════════════ */
function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

function buildDeadTree(ctx, parent, x, z, h, seed) {
  const rng = mulberry32(seed);
  const gy = getTerrainHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, gy, z);
  g.name = 'DeadTree';
  const trunk = addMesh(g, ctx.track(cylGeo(0.09, 0.28, h, 8)), ctx.M.bark, 0, h / 2, 0, (rng() - 0.5) * 0.12, 0, (rng() - 0.5) * 0.12);
  trunk.name = 'deadTrunk';
  const nB = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < nB; i++) {
    const by = h * (0.42 + 0.5 * (i / nB));
    const ang = rng() * TAU;
    const len = h * (0.22 + rng() * 0.22);
    const tilt = 0.6 + rng() * 0.5;
    const br = addMesh(g, ctx.track(cylGeo(0.025, 0.075, len, 6)), ctx.M.bark, Math.cos(ang) * len * 0.33, by + Math.cos(tilt) * len * 0.35, Math.sin(ang) * len * 0.33, Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt);
    br.name = 'deadBranch';
  }
  parent.add(g);
  return g;
}

/** 낡아 찢긴 깃발 지오메트리 — 아래 변과 날림 변이 너덜너덜한 격자(밑변 길이·날개 길이를 열/행마다 흔든다) */
function makeRaggedBannerGeo(w, h, cols, rows, seed) {
  const rnd = mulberry32(seed);
  const bottomLen = []; for (let c = 0; c <= cols; c++) bottomLen.push(0.6 + rnd() * 0.4);
  const flyLen = []; for (let r = 0; r <= rows; r++) flyLen.push(0.8 + rnd() * 0.2);
  bottomLen[cols] = 0.5 + rnd() * 0.28;
  flyLen[rows] = 0.7 + rnd() * 0.2;
  const pos = [], uv = [], idx = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = u * w * flyLen[r] * (0.92 + 0.08 * Math.sin(v * 6.0 + r * 0.7));
      const y = -h * v * bottomLen[c];
      pos.push(x, y, 0);
      uv.push(u, 1 - v);
    }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildWatchtowerRuins(ctx) {
  const M = ctx.M;
  const TW = TERRAIN.tower;
  const group = new THREE.Group();
  group.name = 'WatchtowerRuins';
  const y0 = getTerrainHeight(TW.x, TW.z) - 0.15;
  ctx.towerBaseY = y0;
  const rng = mulberry32(0x70e3);
  const b = createBatch(M);        // 안뜰 · 아치 관문 · 돌기둥 · 담장 · 계단 · 비계 · 잔해
  const bT = createBatch(M);       // 망루 본체 — 사각 화강암 석조 keep
  const towerCore = new THREE.Group(); towerCore.name = 'TowerCore';
  group.add(towerCore);
  const cloths = [];

  /* ── 망루 기준표 — 사각 평면(한 변 9.2m) · 0.62m 석조 단 · 계단식 기단 ──
     · 박지훈 님(2026-12-26) "망루가 좀 어색하네" → 시안(act1-field-zone3-watchtower.png) 톤의
       진짜 중세 다크판타지 돌 망루: 두꺼운 석조 기단 · 거친 화강암 블록 벽체 · 흉벽(배틀먼트) ·
       아치형 출입구 · 좁은 아치 창 · 낡아 찢긴 깃발 · 북동 상단 붕괴 계단 · 화로/등롱 조명.
     · 공중 부양 돌 0: 모든 벽돌은 같은 면 바로 아래 단(또는 기단·지면)에 밀착한다 — 아래 접지 감사(float)로 검증. */
  const HALF = 4.6, DEPTH = 1.0, COURSE = 0.62, PLINTH_H = 1.25, WALL_LV = 14;
  const baseTop = y0 + PLINTH_H;                       // 기단 윗면 = 문턱
  const wallTop = baseTop + WALL_LV * COURSE;          // 벽체 윗면
  const PARAPET_H = 0.55, MERLON_H = 0.92;
  const parapetTop = wallTop + PARAPET_H;
  const merlonTop = parapetTop + MERLON_H;
  ctx.towerTopY = wallTop;
  // 아치형 출입구(서쪽 면) — 기단 윗면(문턱)에서 시작하는 반원 아치
  const DOOR_HALF = 1.25, DOOR_SPRING = baseTop + 1.55, DOOR_CROWN = DOOR_SPRING + DOOR_HALF;

  const FACES = [
    { id: 'W', nx: -1, nz: 0, tx: 0, tz: 1, rotY: Math.PI / 2 },
    { id: 'E', nx: 1, nz: 0, tx: 0, tz: 1, rotY: Math.PI / 2 },
    { id: 'S', nx: 0, nz: 1, tx: 1, tz: 0, rotY: 0 },
    { id: 'N', nx: 0, nz: -1, tx: 1, tz: 0, rotY: 0 }
  ];
  const FACE_W = FACES[0], FACE_E = FACES[1], FACE_S = FACES[2], FACE_N = FACES[3];
  function facePos(face, t, out) {
    return [TW.x + face.nx * (HALF + out) + face.tx * t, TW.z + face.nz * (HALF + out) + face.tz * t];
  }
  /** 면(face) 위 접선 좌표 t · 높이 y · 바깥 돌출 out 에 석조 블록 하나를 앉힌다(로컬 X=접선폭 w, Z=깊이 d) */
  function faceBlock(batch, face, t, y, w, h, d, half, out, key, rz = 0) {
    const cx = TW.x + face.nx * (half - d / 2 + out) + face.tx * t;
    const cz = TW.z + face.nz * (half - d / 2 + out) + face.tz * t;
    const g = bevelBoxGeo(w, h, d, 0.05);
    place(g, cx, y, cz, 0, face.rotY, rz);
    batch.add(key, g);
  }
  function splitWidths(total, n, jitter) {
    const ws = []; let sum = 0;
    for (let i = 0; i < n; i++) { const w = (total / n) * (1 + (rng() - 0.5) * 2 * jitter); ws.push(w); sum += w; }
    const k = total / sum;
    return ws.map((w) => w * k);
  }
  function stoneTone(lv) {
    const r = rng();
    if (lv % 4 === 3 && r < 0.4) return 'stoneMoss';
    if (lv % 3 === 0) return r < 0.5 ? 'stoneDark' : 'stone';
    return r < 0.3 ? 'stoneDark' : (r < 0.5 ? 'stoneMoss' : 'stone');
  }
  /** 북동(+X,−Z) 모서리 상단 계단식 붕괴 — 단(lv)별로 모서리에서 잘라낼 거리(m). 위 단의 남는 영역이 아래 단의 부분집합이 되게 해 부양 0 */
  function cornerCut(lv) {
    const d = WALL_LV - 1 - lv;
    if (d < 1) return 3.7;
    if (d < 3) return 2.5;
    if (d < 5) return 1.2;
    return 0;
  }
  /** 면 위 구간 [a0,a1] 의 북동 모서리 최소 거리 — 동/북 면만 붕괴 대상, 나머지는 99 */
  function cornerDistMin(faceId, a0, a1) {
    if (faceId === 'E') return a0 + HALF;
    if (faceId === 'N') return HALF - a1;
    return 99;
  }
  /** 상단 파손 계단 — 반환값은 남아 있는 벽 단 수(14 = 온전).
   *  2026-12-26 IMG_3628 기준(박지훈 님 "망루 우측 상단 붕괴 구멍 하늘 관통"):
   *  기본 카메라(남서쪽)에서 바라보는 오른쪽 위 — 정면(W) 오른쪽 절반 ~ 남서 모서리 ~ 남면(S) 왼쪽·가운데 ~ 동면(E) 안쪽까지
   *  한 구멍으로 이어 무너져 내리고, 남동 모서리 기둥(+ 총안)만 온전히 서서 창이 열린 폐허 실루엣을 만든다.
   *  뒤쪽(동면) 벽까지 같은 높이로 뚫려 있어 무너진 틈 너머로 하늘과 빛이 그대로 통한다(공중 부양 돌 0). */
  function crownKeep(faceId, tc) {
    if (faceId === 'S') {
      if (tc < -3.7) return 7;        // 남서 모서리 — 정면 우측 붕괴에 이어져 내려앉음
      if (tc < -2.5) return 10;
      if (tc < -1.3) return 12;       // 남쪽 아치 창(t=−2.0) 지지 유지
      if (tc < 0.2) return 8;
      if (tc < 1.4) return 7;         // 가장 깊은 붕괴 골 — 동면 붕괴와 맞물려 하늘이 뻥 뚫린다
      if (tc < 2.7) return 8;
      return 14;                      // 남동 모서리 기둥·총안 온전
    }
    if (faceId === 'W') {
      if (tc < 0.4) return 14;        // 왼쪽 절반 온전 — 아치 창 2개 지지
      if (tc < 1.2) return 12;
      if (tc < 2.0) return 10;
      if (tc < 3.0) return 8;
      return 7;                       // 정면 우측 ~ 남서 모서리 상단이 크게 무너져 내려앉는다
    }
    if (faceId === 'E') {
      if (tc < -2.0) return 14;       // 북동 계단 붕괴는 cornerCut 몫
      if (tc < -0.8) return 10;
      if (tc < 1.6) return 7;         // 동면(뒤쪽) 벽도 뚫어 — 구멍 너머로 하늘·빛이 통과
      if (tc < 2.6) return 8;
      return 14;                      // 남동 모서리 기둥 온전
    }
    return 14;
  }

  /* ── 1) 두꺼운 계단식 석조 기단 — 아래 단은 지면에 박히고, 윗단은 아래 단 윗면에 8mm 겹쳐 밀착 ── */
  const plinthRows = [
    { yb: y0 - 0.06, yt: y0 + 0.62, half: HALF + 0.78, d: 1.3, n: 5 },
    { yb: y0 + 0.62, yt: baseTop + 0.008, half: HALF + 0.42, d: 1.2, n: 6 }
  ];
  let plinthBlocks = 0;
  for (let pr = 0; pr < plinthRows.length; pr++) {
    const P = plinthRows[pr]; const h = P.yt - P.yb; const yc = P.yb + h / 2;
    for (const face of FACES) {
      const ws = splitWidths(P.half * 2, P.n, 0.15);
      let t = -P.half;
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i];
        faceBlock(bT, face, t + w / 2, yc, w, h, P.d, P.half, (rng() - 0.5) * 0.035, i % 3 === 0 ? 'stoneDark' : 'stone', (rng() - 0.5) * 0.01);
        t += w; plinthBlocks++;
      }
    }
  }

  /* ── 2) 사각 화강암 블록 벽체 — 14단 · 러닝 본드(짝수 단 6덩이 / 홀수 단 5덩이) ──
     · 서쪽 면: 아치형 문 개구부를 도려내고 좌우·위 돌을 남긴다 · 북동 상단: 계단식 붕괴 + 부러진 단면석 ── */
  const intervals = new Map();
  const addInterval = (faceId, lv, t0, t1) => {
    const k = faceId + '|' + lv; let arr = intervals.get(k); if (!arr) { arr = []; intervals.set(k, arr); }
    arr.push([t0, t1]);
  };
  let wallBlocks = 0, capStones = 0, archSupported = 0;
  for (let lv = 0; lv < WALL_LV; lv++) {
    const yb = baseTop + lv * COURSE, yc = yb + COURSE / 2;
    const nb = lv % 2 === 0 ? 6 : 5;
    const cut = cornerCut(lv);
    for (const face of FACES) {
      const ws = splitWidths(HALF * 2, nb, 0.13);
      let t = -HALF;
      for (let i = 0; i < ws.length; i++) {
        const t0 = t, t1 = t + ws[i]; t = t1;
        let segs = [[t0, t1]];
        // 북동 상단 붕괴 구역 — 경계에서 도려내고 남은 부분만 깎아 남긴다(아래 단이 항상 같은 영역을 받쳐 준다)
        if (cut > 0 && (face.id === 'E' || face.id === 'N')) {
          const next = [];
          for (const [a0, a1] of segs) {
            const c0 = face.id === 'E' ? Math.max(a0, -HALF + cut) : a0;
            const c1 = face.id === 'N' ? Math.min(a1, HALF - cut) : a1;
            if (c1 - c0 >= 0.28) next.push([c0, c1]);
          }
          segs = next;
        }
        if (face.id === 'W' && yb < DOOR_CROWN - 0.01) {
          const ch = yb <= DOOR_SPRING ? DOOR_HALF : Math.sqrt(Math.max(0, DOOR_HALF * DOOR_HALF - (yb - DOOR_SPRING) * (yb - DOOR_SPRING)));
          const next = [];
          for (const [a0, a1] of segs) {
            if (a1 <= -ch || a0 >= ch) { next.push([a0, a1]); continue; }
            if (a0 < -ch - 0.2) next.push([a0, -ch]);
            if (a1 > ch + 0.2) next.push([ch, a1]);
          }
          segs = next;
        }
        for (const [a0, a1] of segs) {
          const w = a1 - a0;
          if (w < 0.28) continue;
          const c = (a0 + a1) / 2;
          if (lv >= crownKeep(face.id, c)) continue;     // 상단 계단식 파손(남면 우측 1/3 · 문 위 정면 왕관)
          const inDoorZone = face.id === 'W' && yb < DOOR_CROWN + COURSE && a1 > -DOOR_HALF - 0.25 && a0 < DOOR_HALF + 0.25;
          faceBlock(bT, face, c, yc, w, COURSE, DEPTH, HALF, (rng() - 0.5) * 0.035, stoneTone(lv), (rng() - 0.5) * 0.01);
          wallBlocks++;
          addInterval(face.id, lv, a0, a1);
          if (inDoorZone) archSupported++;
        }
      }
    }
  }
  // 부러진 단면석 — 위 단이 없는 드러난 윗면(붕괴 계단)에만 자기 석조 윗면에 밀착해 얹는다(공중 부양 0)
  for (let lv = 5; lv < WALL_LV - 1; lv++) {
    const yTop = baseTop + (lv + 1) * COURSE;
    for (const face of FACES) {
      const cur = intervals.get(face.id + '|' + lv) || [];
      const above = intervals.get(face.id + '|' + (lv + 1)) || [];
      for (const [a0, a1] of cur) {
        // 윗 단 구간을 빼고 남는 드러난 부분
        let pieces = [[a0, a1]];
        for (const [b0, b1] of above) {
          const np = [];
          for (const [p0, p1] of pieces) {
            if (b1 <= p0 || b0 >= p1) { np.push([p0, p1]); continue; }
            if (p0 < b0 - 0.28) np.push([p0, Math.min(p1, b0)]);
            if (p1 > b1 + 0.28) np.push([Math.max(p0, b1), p1]);
          }
          pieces = np;
        }
        for (const [p0, p1] of pieces) {
          const pw = p1 - p0;
          if (pw < 0.3) continue;
          const capH = 0.22 + rng() * 0.18;
          faceBlock(bT, face, (p0 + p1) / 2, yTop + capH / 2 - 0.02, pw * (0.8 + rng() * 0.14), capH, DEPTH * 0.92, HALF, (rng() - 0.5) * 0.025, rng() < 0.45 ? 'stoneMoss' : (rng() < 0.5 ? 'stone' : 'stoneDark'), (rng() - 0.5) * 0.06);
          capStones++;
        }
      }
    }
  }
  // 접지 감사 — 각 벽돌은 같은 면 바로 아래 단의 석조와 0.25m 이상 겹쳐 받쳐져야 한다(문/아치 인방석 예외)
  let floating = 0, audited = 0;
  const floatingCells = [];
  for (let lv = 1; lv < WALL_LV; lv++) {
    const yb = baseTop + lv * COURSE;
    for (const face of FACES) {
      const arr = intervals.get(face.id + '|' + lv) || [];
      const below = intervals.get(face.id + '|' + (lv - 1)) || [];
      for (const [a0, a1] of arr) {
        if (face.id === 'W' && yb < DOOR_CROWN + COURSE && a1 > -DOOR_HALF - 0.25 && a0 < DOOR_HALF + 0.25) continue;
        let overlap = 0;
        for (const [c0, c1] of below) overlap += Math.max(0, Math.min(a1, c1) - Math.max(a0, c0));
        audited++;
        if (overlap < 0.25) { floating++; floatingCells.push(face.id + '|lv' + lv + '|' + a0.toFixed(2) + '..' + a1.toFixed(2) + '|ov' + overlap.toFixed(2)); }
      }
    }
  }

  /* ── 3) 아치형 출입구 — 문틀석 3단 × 좌우 · 쐐기 아치돌 11(정상 키스톤) · 아치 어깨 인방석 ── */
  for (const s of [-1, 1]) {
    const jh = (DOOR_SPRING - baseTop) / 3;
    for (let j = 0; j < 4; j++) {
      const jy = baseTop + jh / 2 + j * jh;
      if (jy + jh / 2 > DOOR_SPRING + 0.02) break;
      faceBlock(bT, FACE_W, s * (DOOR_HALF + 0.17), jy, 0.36, jh - 0.004, 0.8, HALF, 0.075, j % 2 ? 'stoneDark' : 'stone');
    }
  }
  for (let i = 0; i < 11; i++) {
    const th = (i / 10) * Math.PI;                  // 0 = 남쪽 문턱 → π/2 정상 → π 북쪽 문턱
    const rV = DOOR_HALF + 0.30;
    const key = i === 5;
    const rRad = key ? 0.76 : 0.62, wTan = key ? 0.5 : 0.43, dd = 0.74;
    const y = DOOR_SPRING + Math.sin(th) * rV;
    const z = TW.z + Math.cos(th) * rV;
    const x = TW.x - (HALF + 0.1 - dd / 2);
    const g = bevelBoxGeo(dd, rRad, wTan, 0.05);    // 로컬 X=벽 두께 방향 · Y=반지름 방향 · Z=아치 접선
    place(g, x, y, z, Math.PI / 2 - th, 0, 0);
    bT.add(key ? 'stoneMoss' : (i % 2 ? 'stoneDark' : 'stone'), g);
  }
  for (const s of [-1, 1]) {
    faceBlock(bT, FACE_W, s * 1.0, DOOR_SPRING + 1.36, 0.58, 0.5, DEPTH * 0.95, HALF, 0.015, 'stoneDark', s * 0.05);
  }

  /* ── 4) 망루 내부 — 어두운 내부 셸(문 높이까지만) + 바닥 판 + 꼭대기 목제 전망대 판자·들보 ──
     · 2026-12-26 IMG_3628: 상단 붕괴 구멍(7단 위)보다 셸을 낮춤(baseTop+4.38) — 셸이 하늘을 막지 않아
       오른쪽 위 무너진 틈 너머로 하늘과 빛이 그대로 뻥 뚫린다. 문 안쪽 어두운 내부는 그대로 유지. ── */
  {
    const innerMat = ctx.track(new THREE.MeshStandardMaterial({ color: 0x0c0b0a, roughness: 1, side: THREE.BackSide }));
    innerMat.name = 'towerInterior';
    const inW = 2 * (HALF - DEPTH) + 0.06;
    const inH = 7 * COURSE + 0.04;                 // 붕괴 골 바닥(7단) 바로 아래까지만 — 위는 개방
    const inner = new THREE.Mesh(ctx.track(new THREE.BoxGeometry(inW, inH, inW)), innerMat);
    inner.position.set(TW.x, baseTop + inH / 2 - 0.04, TW.z);
    inner.name = 'TowerInteriorShell';
    group.add(inner);
    bT.add('stoneDark', place(bevelBoxGeo(inW, 0.12, inW, 0.02), TW.x, baseTop - 0.06, TW.z));
    const deckHalf = HALF - 0.92, deckY = wallTop - 0.07;
    for (let i = 0; i < 8; i++) {
      if (i === 4 || i === 5 || i === 6) continue; // 남면 붕괴 골 위 판자 3장 탈락 — 목제 바닥 들보·장선이 입으로 드러난다
      const pw = (deckHalf * 2) / 8;
      const pg = bevelBoxGeo(pw - 0.03, 0.09, deckHalf * 2, 0.02);
      place(pg, TW.x - deckHalf + (i + 0.5) * pw, deckY + (rng() - 0.5) * 0.014, TW.z + (rng() - 0.5) * 0.07, 0, (rng() - 0.5) * 0.02, i === 3 ? 0.06 : 0);
      bT.add(i % 3 === 1 ? 'timberDark' : 'timber', pg);
    }
    // 꼭대기 바닥 들보 — 상단 붕괴로 왼쪽 절반(온전한 정면 벽 안)까지만 남긴다 — 구멍 위를 가로지르지 않는다
    for (const dz of [-1.9, 1.9]) {
      bT.add('beam', place(bevelBoxGeo(4.4, 0.2, 0.22, 0.03), TW.x - deckHalf + 2.2, deckY - 0.15, TW.z + dz));
    }
    // 붕괴 골 가장자리에 얹혀 밖으로 꺾여 내린 부러진 장선 3본 — 한쪽 끝은 남은 판자(i=3 서쪽 / i=7 동쪽)에 실제로 얹힌다
    bT.add('beam', place(bevelBoxGeo(1.9, 0.18, 0.2, 0.03), TW.x + 0.70, deckY + 0.05, TW.z + HALF - 1.15, 0.10, 0.14, -0.05));
    bT.add('beam', place(bevelBoxGeo(2.0, 0.17, 0.19, 0.03), TW.x + 0.55, deckY - 0.02, TW.z + HALF - 0.70, 0.44, 0.18, -0.10));
    bT.add('timberDark', place(bevelBoxGeo(1.4, 0.14, 0.18, 0.02), TW.x + 2.85, deckY - 0.06, TW.z + HALF - 0.95, -0.30, -0.24, 0.12));
  }

  /* ── 5) 모서리 장석(quoin) — 두 면에 0.08m 돌출 · 북동 모서리는 붕괴 높이(lv 8)까지만, 남서 모서리는 정면 우측 붕괴에 휩쓸려 lv 6까지만 ── */
  let quoins = 0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const broken = sx === 1 && sz === -1;                 // 북동 — 기존 계단 붕괴
    const brokenSW = sx === -1 && sz === 1;               // 남서 — 2026-12-26 오른쪽 위 붕괴 구멍(기본 카메라 기준)
    const maxLv = broken ? WALL_LV - 1 - 5 : (brokenSW ? 6 : WALL_LV - 1);
    for (let lv = 0; lv <= maxLv; lv += 2) {
      const y = baseTop + lv * COURSE + COURSE / 2;
      const g = bevelBoxGeo(1.2, COURSE - 0.004, 1.2, 0.055);
      place(g, TW.x + sx * (HALF - 0.52), y, TW.z + sz * (HALF - 0.52));
      bT.add(lv % 4 === 0 ? 'stoneDark' : 'stone', g);
      quoins++;
    }
    if (broken || brokenSW) {
      const yTop = baseTop + (maxLv + 1) * COURSE;
      const capH = 0.36;
      const cg = bevelBoxGeo(0.92, capH, 0.9, 0.05);
      place(cg, TW.x + sx * (HALF - 0.52), yTop + capH / 2 - 0.02, TW.z + sz * (HALF - 0.52), brokenSW ? 0.06 : 0.04, 0.18, brokenSW ? -0.05 : 0.03);
      bT.add('stoneMoss', cg); capStones++;
    }
  }

  /* ── 6) 흉벽(배틀먼트) — 흉벽 띠 · 총안(merlon) + 덮개석 · 모서리 흉벽 기둥 3 ── */
  let merlons = 0;
  for (const face of FACES) {
    const cutTop = cornerCut(WALL_LV);
    const ws = splitWidths(HALF * 2, 9, 0.05);
    let t = -HALF;
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i], a0 = t, a1 = t + w; t = a1;
      const c0 = face.id === 'E' ? Math.max(a0, -HALF + cutTop) : a0;
      const c1 = face.id === 'N' ? Math.min(a1, HALF - cutTop) : a1;
      if (c1 - c0 < 0.3) continue;
      if (crownKeep(face.id, (c0 + c1) / 2) < WALL_LV) continue;   // 상단이 무너진 곳엔 흉벽 띠도 없다
      faceBlock(bT, face, (c0 + c1) / 2, wallTop + PARAPET_H / 2 + 0.01, (c1 - c0) * 1.03, PARAPET_H, 0.86, HALF, 0.1, i % 2 ? 'stoneDark' : 'stone');
    }
    for (const mt of [-3.45, -1.15, 1.15, 3.45]) {
      const dc = face.id === 'E' ? mt + HALF : face.id === 'N' ? HALF - mt : 99;
      if (dc < cutTop) continue;
      if (crownKeep(face.id, mt) < WALL_LV) continue;                // 살아남은 곳에만 총안
      faceBlock(bT, face, mt, parapetTop + MERLON_H / 2 - 0.005, 1.16, MERLON_H, 0.8, HALF, 0.12, 'stone');
      faceBlock(bT, face, mt, parapetTop + MERLON_H + 0.055, 1.26, 0.12, 0.88, HALF, 0.13, 'stoneDark');
      merlons++;
    }
  }
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, 1]]) {
    const hPost = PARAPET_H + MERLON_H + 0.2;
    if (sx === -1 && sz === 1) {
      // 남서 모서리(기본 카메라 기준 정면 오른쪽 모서리) — 상단 붕괴에 휩쓸려 7단 윗면(baseTop+7*COURSE)에 낮은 파손 기둥만 남는다
      const topSW = baseTop + 7 * COURSE;
      const g = bevelBoxGeo(1.06, COURSE * 1.15, 1.06, 0.06);
      place(g, TW.x + sx * (HALF - 0.4), topSW + COURSE * 0.575 - 0.02, TW.z + sz * (HALF - 0.4), 0.03, 0.16, 0.04);
      bT.add('stoneDark', g);
      const cg = bevelBoxGeo(1.0, 0.22, 0.94, 0.05);
      place(cg, TW.x + sx * (HALF - 0.4), topSW + COURSE * 1.15 + 0.08, TW.z + sz * (HALF - 0.4), 0.06, 0.26, -0.05);
      bT.add('stoneMoss', cg);
      continue;
    }
    const g = bevelBoxGeo(1.02, hPost, 1.02, 0.06);
    place(g, TW.x + sx * (HALF - 0.4), wallTop + hPost / 2 + 0.01, TW.z + sz * (HALF - 0.4));
    bT.add('stoneDark', g);
    const cg = bevelBoxGeo(1.14, 0.13, 1.14, 0.04);
    place(cg, TW.x + sx * (HALF - 0.4), wallTop + hPost + 0.07, TW.z + sz * (HALF - 0.4));
    bT.add('stone', cg);
  }

  /* ── 7) 북동 붕괴 자리 — 떨어진 돌무더기(지면에 밀착 · 기단 바닥 높이 아래로는 내려가지 않게) ── */
  for (let i = 0; i < 7; i++) {
    const rx = TW.x + HALF + 0.35 + rng() * 1.5, rz = TW.z - HALF - 0.2 - rng() * 1.4;
    const gy = Math.max(getTerrainHeight(rx, rz), y0 - 0.02);
    const h = 0.24 + rng() * 0.28, w = 0.5 + rng() * 0.5;
    const g = bevelBoxGeo(w, h, w * (0.7 + rng() * 0.3), 0.05);
    place(g, rx, gy + h / 2 + 0.02, rz, (rng() - 0.5) * 0.22, rng() * TAU, (rng() - 0.5) * 0.22);
    bT.add(rng() < 0.5 ? 'stone' : 'stoneDark', g);
  }

  /* ── 8) 좁은 아치 창 5개 — 서쪽 2 · 남쪽 1 · 동쪽 1 · 북쪽 1 ── */
  function archedWindow(face, t, sillY) {
    const w = 0.44, h = 1.08, r = w / 2;
    const [ox, oz] = facePos(face, t, 0.04);
    const dg = bevelBoxGeo(w, h, 0.07, 0.012);
    place(dg, ox, sillY + h / 2, oz, 0, face.rotY, 0);
    bT.add('dark', dg);
    for (let k = 0; k < 3; k++) {
      const a = ((k + 0.5) / 3) * Math.PI;
      const ot = Math.cos(a) * r * 0.82, oy = Math.sin(a) * r * 0.82;
      const [hx, hz] = facePos(face, t + ot, 0.04);
      const g = bevelBoxGeo(0.24, 0.2, 0.07, 0.012);
      place(g, hx, sillY + h + oy, hz, 0, face.rotY, a - Math.PI / 2);
      bT.add('dark', g);
    }
    faceBlock(bT, face, t, sillY - 0.09, w + 0.36, 0.18, 0.9, HALF, 0.07, 'stoneDark');
    for (const s of [-1, 1]) faceBlock(bT, face, t + s * (r + 0.1), sillY + h / 2, 0.2, h, 0.86, HALF, 0.05, 'stone');
    for (let k = 0; k < 3; k++) {
      const a = ((k + 0.5) / 3) * Math.PI;
      const rr = r + 0.15;
      const ot = Math.cos(a) * rr, oy = Math.sin(a) * rr;
      const cx = TW.x + face.nx * (HALF - 0.42 + 0.055) + face.tx * (t + ot);
      const cz = TW.z + face.nz * (HALF - 0.42 + 0.055) + face.tz * (t + ot);
      const g = bevelBoxGeo(0.2, 0.3, 0.86, 0.035);
      place(g, cx, sillY + h + oy, cz, 0, face.rotY, a - Math.PI / 2);
      bT.add('stoneDark', g);
    }
  }
  archedWindow(FACE_W, -2.75, baseTop + 5.7);
  archedWindow(FACE_W, -1.35, baseTop + 5.7);
  archedWindow(FACE_S, -2.0, baseTop + 5.6);      // 우측 붕괴 가장자리에 살아남은 벽 조각 위
  archedWindow(FACE_E, 3.6, baseTop + 5.4);       // 동면 붕괴 옆 남동 모서리 벽
  archedWindow(FACE_N, -1.9, baseTop + 6.0);

  /* ── 8b) 빠진 석재 구멍 · 균열 자국 — 오래 무너진 망루의 헐거운 벽면 ── */
  let holePatches = 0;
  const holeDefs = [
    ['W', -2.0, baseTop + 4.6, 0.62, 0.5], ['W', -3.3, baseTop + 2.0, 0.6, 0.55], ['W', -1.0, baseTop + 2.9, 0.55, 0.5],
    ['W', 0.85, baseTop + 3.4, 0.58, 0.5], ['W', 2.5, baseTop + 2.6, 0.62, 0.5],
    ['S', -1.9, baseTop + 4.6, 0.6, 0.5], ['S', -3.0, baseTop + 2.4, 0.62, 0.5], ['S', 3.4, baseTop + 3.2, 0.66, 0.5],
    ['E', -1.4, baseTop + 4.2, 0.6, 0.5], ['N', -0.6, baseTop + 3.6, 0.6, 0.5]
  ];
  for (const [fid, ft, fy, fw, fh] of holeDefs) {
    const face = FACES.find((f) => f.id === fid);
    const [hx, hz] = facePos(face, ft, 0.045);
    const g = bevelBoxGeo(fw, fh, 0.12, 0.03);
    place(g, hx, fy, hz, 0, face.rotY, (rng() - 0.5) * 0.1);
    bT.add('dark', g);
    holePatches++;
  }
  // 가는 균열 자국 — 어두운 가느다란 틈
  const crackDefs = [
    ['W', -2.9, baseTop + 4.0, 0.07, 1.6, 0.16], ['W', -0.5, baseTop + 5.2, 0.06, 1.8, -0.14], ['S', 2.05, baseTop + 3.3, 0.07, 1.5, 0.18],
    ['S', 3.15, baseTop + 5.2, 0.06, 1.4, -0.12], ['E', -1.5, baseTop + 4.3, 0.06, 1.3, 0.15]
  ];
  for (const [fid, ft, fy, fw, fh, fr] of crackDefs) {
    const face = FACES.find((f) => f.id === fid);
    const [hx, hz] = facePos(face, ft, 0.04);
    const g = bevelBoxGeo(fw, fh, 0.08, 0.02);
    place(g, hx, fy, hz, 0, face.rotY, fr);
    bT.add('dark', g);
  }

  bT.flush(towerCore, { name: 'TowerCore' });
  ctx.towerStats = {
    half: HALF, depth: DEPTH, course: COURSE, wallLevels: WALL_LV, plinthH: PLINTH_H,
    wallTopRel: +(wallTop - y0).toFixed(3), parapetTopRel: +(parapetTop - y0).toFixed(3), merlonTopRel: +(merlonTop - y0).toFixed(3),
    plinthBlocks, wallBlocks, capStones, archSupported, quoins, merlons, windows: 5,
    audited, floating, doorHalf: DOOR_HALF, doorCrownRel: +(DOOR_CROWN - y0).toFixed(3),
    crownCut: true, crownS: [7, 10, 12, 8, 7, 8, 14, 14], crownW: [14, 14, 14, 10, 7], crownE: [14, 10, 7, 8, 14],
    openHole: true, interiorShellTopRel: +(PLINTH_H + 7 * COURSE).toFixed(3),
    holes: holePatches, cracks: crackDefs.length, floatingCells
  };

  /* ── 8c) 벽면 노화 데칼 — 그을음·이끼 얼룩(알파 블랏) · 붕괴 골 아래 접지 돌무더기 · 덩굴 ── */
  const faceById = (fid) => FACES.find((f) => f.id === fid);
  const yawOf = (fid) => (fid === 'W' ? -Math.PI / 2 : fid === 'S' ? 0 : fid === 'E' ? Math.PI / 2 : Math.PI);
  let decals = 0;
  {
    const decalGrp = new THREE.Group(); decalGrp.name = 'TowerGrimeDecals'; group.add(decalGrp);
    const sootMat = ctx.track(new THREE.MeshBasicMaterial({ map: ctx.T.soot, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    sootMat.name = 'towerSoot';
    const mossMat = ctx.track(new THREE.MeshBasicMaterial({ map: ctx.T.mossStain, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    mossMat.name = 'towerMossStain';
    const grime = (mat, fid, t, y, w, h, rz = 0) => {
      const face = faceById(fid);
      const [dx, dz] = facePos(face, t, 0.085);
      const m = new THREE.Mesh(ctx.track(new THREE.PlaneGeometry(w, h)), mat);
      m.position.set(dx, y, dz); m.rotation.set(0, yawOf(fid), rz);
      m.renderOrder = 2; m.castShadow = false; m.receiveShadow = false;
      decalGrp.add(m); decals++;
    };
    // 검은 그을음 자국 — 붕괴 골·창 아래·화로 위
    for (const [fid, t, y, w, h] of [['S', 3.5, baseTop + 5.6, 1.5, 2.8], ['S', 3.9, baseTop + 3.4, 1.0, 2.2], ['S', -2.9, baseTop + 5.2, 1.1, 1.6],
      ['S', 0.85, baseTop + 2.4, 0.95, 1.9], ['W', 0.0, baseTop + 5.6, 1.4, 2.2], ['W', -1.0, baseTop + 7.5, 1.0, 2.0],
      ['W', 1.7, baseTop + 4.6, 0.6, 2.0], ['W', -2.0, baseTop + 5.4, 0.8, 2.0], ['W', 0.0, baseTop + 3.6, 1.5, 1.6]]) grime(sootMat, fid, t, y, w, h, (rng() - 0.5) * 0.1);
    // 이끼 안료 — 발치·모서리·붕괴 골 가장자리(남아 있는 벽면 안쪽에만)
    for (const [fid, t, y, w, h] of [['S', -2.7, baseTop + 0.7, 2.2, 1.2], ['S', 1.7, baseTop + 1.1, 2.0, 1.2], ['S', 2.75, baseTop + 3.4, 1.5, 1.6],
      ['S', 3.6, baseTop + 6.4, 1.2, 1.3], ['W', -2.3, baseTop + 0.6, 2.1, 1.2], ['W', 2.2, baseTop + 0.55, 1.8, 1.0],
      ['W', -2.0, baseTop + 3.9, 1.3, 1.5], ['W', 0.6, baseTop + 5.6, 1.2, 1.4], ['S', -0.5, baseTop + 1.4, 1.6, 1.2]]) grime(mossMat, fid, t, y, w, h, (rng() - 0.5) * 0.6);
  }
  // 접지 돌무더기 — 남면 붕괴 골 아래로 흘러내린 석재(아래층부터 지면·아래 돌 위에 차곡차곡 얹는다 · 공중 부양 0)
  let rubbleBlocks = 0;
  {
    const piles = [[TW.x - 0.2, TW.z + HALF + 1.2], [TW.x + 1.0, TW.z + HALF + 0.95], [TW.x - 1.4, TW.z + HALF + 1.55], [TW.x + 1.6, TW.z + HALF + 1.7]];
    for (const [px, pz] of piles) {
      const gy = getTerrainHeight(px, pz);
      for (let ly = 0; ly < 3; ly++) {
        const cnt = 4 - ly;                        // 아래층 4개 → 위층 1개 피라미드
        const topY = gy + ly * 0.42;
        for (let k = 0; k < cnt; k++) {
          const a = rng() * TAU, rr = (0.22 + rng() * 0.3) * (ly === 0 ? 1.25 : 0.8);
          const bx = px + Math.cos(a) * rr, bz = pz + Math.sin(a) * rr;
          const h = 0.26 + rng() * 0.16, w = 0.42 + rng() * 0.4;
          const g = bevelBoxGeo(w, h, w * (0.66 + rng() * 0.3), 0.05);
          place(g, bx, topY + h / 2 - 0.02 - ly * 0.06, bz, (rng() - 0.5) * 0.2, rng() * TAU, (rng() - 0.5) * 0.16);
          b.add(rng() < 0.4 ? 'stoneMoss' : (rng() < 0.5 ? 'stone' : 'stoneDark'), g);
          rubbleBlocks++;
        }
      }
    }
  }
  // 어두운 덩굴 — 남면 붕괴 골 가장자리·남동 모서리·정면 왼쪽을 타고 오르는 덩굴줄기 + 잎 군락
  let vineLeaves = 0;
  {
    const cardGeo = ctx.track((() => {
      const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.42, 0);
      const g2 = g1.clone(); g2.rotateY(Math.PI / 3); const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
      return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]);
    })());
    const vineMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.leafClump, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.94, metalness: 0, color: 0x62755a }));
    vineMat.name = 'towerVineLeaf';
    const leafList = [];
    const up = new THREE.Vector3(0, 1, 0), _q2 = new THREE.Quaternion(), _mm = new THREE.Matrix4();
    const addVine = (fid, t0, t1, yb, yt, sway, phase, seed) => {
      const face = faceById(fid); const rv = mulberry32(seed);
      const steps = Math.max(3, Math.round((yt - yb) / 0.55));
      let prev = null;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const t = lerp(t0, t1, u) + Math.sin(u * 5.2 + phase) * sway;
        const y = lerp(yb, yt, u);
        const [wx, wz] = facePos(face, t, 0.12);
        const pt = new THREE.Vector3(wx, y, wz);
        if (prev) {
          const d = pt.clone().sub(prev); const len = d.length();
          _q2.setFromUnitVectors(up, d.clone().normalize());
          _mm.compose(prev.clone().add(pt).multiplyScalar(0.5), _q2, new THREE.Vector3(1, 1, 1));
          b.add('bark', cylGeo(0.026 + rv() * 0.012, 0.04 + rv() * 0.012, len * 1.05, 5), _mm.clone());
        }
        if (i > 0 && rv() < 0.85) {
          const lt = t + (rv() - 0.5) * 0.6, ly = y + (rv() - 0.5) * 0.35;
          const [lx, lz] = facePos(face, lt, 0.16 + rv() * 0.1);
          leafList.push({ x: lx, y: ly, z: lz, s: 0.45 + rv() * 0.55, ry: rv() * TAU });
        }
        prev = pt;
      }
    };
    addVine('S', 3.15, 3.85, getTerrainHeight(TW.x + 3.4, TW.z + HALF) + 0.05, baseTop + 8.2, 0.2, 0.4, 9101);
    addVine('S', -3.2, -2.75, getTerrainHeight(TW.x - 3.0, TW.z + HALF) + 0.05, baseTop + 6.0, 0.12, 2.1, 9102);
    addVine('S', 3.95, 4.35, getTerrainHeight(TW.x + 4.1, TW.z + HALF) + 0.05, wallTop + 1.2, 0.16, 4.2, 9103);
    addVine('W', -3.75, -3.15, getTerrainHeight(TW.x - HALF, TW.z - 3.4) + 0.05, baseTop + 5.2, 0.16, 1.3, 9104);
    addVine('W', 2.05, 2.55, getTerrainHeight(TW.x - HALF, TW.z + 2.3) + 0.05, baseTop + 4.4, 0.14, 3.3, 9105);
    if (leafList.length) {
      const vl = new THREE.InstancedMesh(cardGeo, vineMat, leafList.length);
      vl.name = 'TowerVines';
      const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
      for (let i = 0; i < leafList.length; i++) {
        const L = leafList[i];
        _e.set(0, L.ry, 0); _q.setFromEuler(_e); _p.set(L.x, L.y, L.z); _s.set(L.s, L.s, L.s);
        _mm.compose(_p, _q, _s); vl.setMatrixAt(i, _mm);
        _c.setRGB(0.55 + (i % 5) * 0.05, 0.66 + (i % 4) * 0.05, 0.45 + (i % 3) * 0.05);
        vl.setColorAt(i, _c);
      }
      vl.castShadow = true; vl.receiveShadow = true; vl.frustumCulled = false;
      vl.instanceMatrix.needsUpdate = true; if (vl.instanceColor) vl.instanceColor.needsUpdate = true;
      group.add(vl); ctx.towerVines = vl;
      vineLeaves = leafList.length;
    }
  }
  ctx.towerRuinStats = { decals, rubbleBlocks, vineLeaves, vines: 5, crownCut: true };

  /* ── 망루 서쪽(정면) 북쪽 절반 목제 비계 — 아치 왼쪽(화면 왼쪽)에 붙어 올라간다: 세로 기둥 4 + 가로 들보 + 판자 2단 + 대각 버팀 ── */
  {
    const scafXin = TW.x - HALF - 0.86;      // 기단 앞 기둥(기단 면 117.05 바로 앞)
    const scafXout = scafXin - 1.95;         // 바깥 기둥
    const scafZ = [TW.z - HALF + 0.2, TW.z - 2.82];   // 북쪽 모서리 안쪽 · 아치 왼쪽
    for (const px of [scafXin, scafXout]) for (const pz of scafZ) {
      const gy = getTerrainHeight(px, pz);
      const ph = 7.6 + rng() * 0.5;
      b.add('beam', place(cylGeo(0.085, 0.115, ph, 7), px + (rng() - 0.5) * 0.05, gy + ph / 2 - 0.12, pz, (rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.03));
    }
    const levels = [2.15, 4.05, 5.95];
    for (const ly of levels) {
      for (const pz of scafZ) {
        b.add('beam', place(cylGeo(0.06, 0.07, Math.abs(scafXin - scafXout) + 0.9, 6), (scafXin + scafXout) / 2, y0 + 0.15 + ly, pz, 0, 0, Math.PI / 2));
        // 벽면(putlog) 쪽 짧은 들보 — 기단 위에서 벽체에 닿는다
        b.add('beam', place(cylGeo(0.05, 0.06, 1.1, 6), scafXin + 0.45, y0 + 0.15 + ly, pz, 0, 0, Math.PI / 2));
      }
      for (const px of [scafXin, scafXout]) b.add('beam', place(cylGeo(0.055, 0.06, 1.9, 6), px, y0 + 0.15 + ly, (scafZ[0] + scafZ[1]) / 2, Math.PI / 2, 0, 0));
      if (ly < 5.5) {
        for (let k = 0; k < 3; k++) {
          b.add(k % 2 ? 'timberDark' : 'timber', place(bevelBoxGeo(0.64, 0.08, 1.9, 0.02), scafXout + 0.32 + k * 0.64, y0 + 0.15 + ly + 0.1, (scafZ[0] + scafZ[1]) / 2));
        }
      }
    }
    for (const px of [scafXin, scafXout]) {
      b.add('beam', place(cylGeo(0.05, 0.06, 3.4, 6), px, y0 + 0.15 + 2.05, (scafZ[0] + scafZ[1]) / 2, 0.7, 0, 0));
    }
  }
  /* ── 망루 동남쪽(화면 오른쪽) 기울어진 허름한 덮개 지붕 + 통 2 · 상자 — 124.65..128.15 구간, 바닥 접지·판자 1장 탈락 ── */
  {
    const rx = TW.x + 4.0, rz = TW.z + HALF;   // 남쪽 벽면(붕괴 골 오른쪽)
    const slope = 0.36, roofLen = 2.9, roofY = 3.52, roofZ = rz + 1.38;
    const gy = getTerrainHeight(rx, rz + 1.3);
    // 앞 기둥 2본 — 지면에 박힘(상단이 깔판 아래를 받친다)
    for (const dx of [-1.5, 1.5]) {
      const pz = rz + 2.55, py = getTerrainHeight(rx + dx, pz);
      const postH = (gy + 3.05) - (py - 0.15);
      b.add('beam', place(cylGeo(0.085, 0.11, postH, 7), rx + dx, py - 0.15 + postH / 2, pz));
    }
    // 앞 들보(기둥 상단 받침) · 사선 버팀 1개
    b.add('beam', place(bevelBoxGeo(3.5, 0.14, 0.16, 0.03), rx, gy + 3.01, rz + 2.55));
    b.add('beam', place(cylGeo(0.05, 0.06, 1.5, 6), rx - 1.5, gy + 2.15, rz + 2.05, 0.72, 0, 0));
    // 깔판 5장 — 높은 쪽은 벽면에 닿고 낮은 쪽은 앞 들보에 앉는다(3번 판자 탈락)
    for (let i = 0; i < 5; i++) {
      if (i === 3) continue;
      const g = bevelBoxGeo(0.68, 0.08, roofLen, 0.02);
      place(g, rx - 1.44 + i * 0.72, gy + roofY + (i === 4 ? -0.04 : 0), roofZ, slope + (i === 2 ? 0.05 : 0), i === 4 ? 0.08 : 0, 0);
      b.add(i % 2 ? 'timber' : 'timberDark', g);
    }
    // 깔판 밑 장선 2본
    for (const dx of [-1.3, 1.3]) b.add('beam', place(cylGeo(0.05, 0.06, roofLen, 6), rx + dx, gy + roofY - 0.1, roofZ, Math.PI / 2 + slope, 0, 0));
    // 통 2 · 상자 — 지면에 올라앉힘
    for (const [ox, oz, rr, hh] of [[-0.9, 1.3, 0.34, 0.86], [0.15, 1.05, 0.3, 0.78]]) {
      const px = rx + ox, pz = rz + oz, py = getTerrainHeight(px, pz);
      b.add('timberDark', place(cylGeo(rr * 0.86, rr, hh, 12), px, py + hh / 2, pz));
      for (const yy of [0.25, 0.72]) b.add('iron', place(new THREE.TorusGeometry(rr * 0.93, 0.025, 6, 14), px, py + hh * yy, pz, Math.PI / 2, 0, 0));
    }
    b.add('timber', place(bevelBoxGeo(0.66, 0.56, 0.62, 0.03), rx + 1.15, getTerrainHeight(rx + 1.15, rz + 1.2) + 0.28, rz + 1.2, 0, 0.4, 0));
  }

  /* ── 무너진 아치 관문 (113.4, 1.8) — 돌기둥 2개(남쪽은 3단만 남고 부러진 머리돌) + 바닥에 쓰러진 아치돌
     · 예전 반쪽 아치 6개돌이 북쪽으로 공중에 켄틸레버처럼 매달려 있어 "망루 우측 벽면에 붕 뜬 돌"로 보였다 →
       허공 석재 0으로 재시공: 각 돌은 바로 아래 단·지면에만 밀착한다(floating 0). ── */
  ctx.archStats = { pillars: 2, blocks: 0, fallen: 0, floating: 0 };
  {
    const A = LAYOUT.arch;
    for (const [sz, nBlocks] of [[-1, 1], [1, 3]]) {
      const pz = A.z + sz * A.half;
      const py = getTerrainHeight(A.x, pz);
      b.add('stoneDark', place(bevelBoxGeo(1.25, 0.42, 1.25, 0.05), A.x, py + 0.2, pz));
      let topSurf = py + 0.41;
      for (let j = 0; j < nBlocks; j++) {
        const g = bevelBoxGeo(0.92, 0.66, 0.92, 0.05);
        place(g, A.x + (rng() - 0.5) * 0.03, py + 0.74 + j * 0.68, pz, 0, (rng() - 0.5) * 0.05, 0);
        b.add(j % 2 ? 'stone' : 'stoneDark', g);
        topSurf = py + 0.74 + j * 0.68 + 0.33;
        ctx.archStats.blocks++;
      }
      // 부러진 머리돌 — 마지막 마디 윗면(topSurf)에 3cm 파묻혀 기울어 앉는다
      const capH = 0.34;
      const cg = bevelBoxGeo(0.86, capH, 0.8, 0.05);
      place(cg, A.x + (sz > 0 ? 0.08 : -0.06), topSurf + capH / 2 - 0.03, pz + (sz > 0 ? -0.05 : 0.04), 0.05, rng() * 0.4, sz > 0 ? 0.16 : -0.12);
      b.add('stoneMoss', cg);
      ctx.archStats.blocks++;
    }
    // 바닥에 쓰러진 아치돌 3개 — 지면에 6cm 파묻혀 접지
    for (const [fx, fz, frz, fw] of [[A.x + 0.62, A.z + 1.45, 0.18, 0.86], [A.x - 0.58, A.z + 2.82, -0.22, 0.8], [A.x + 0.78, A.z + 0.1, 0.3, 0.78]]) {
      const fy = getTerrainHeight(fx, fz);
      const fh = 0.5;
      b.add('stone', place(bevelBoxGeo(fw, fh, 0.7, 0.05), fx, fy + fh / 2 - 0.06, fz, 0.06, rng() * TAU, frz));
      ctx.archStats.fallen++;
    }
    // 남쪽 기둥 기단에 비스듬히 기댄 아치돌 1개 — 밑각이 지면에 박혀 선다
    {
      const fx = A.x - 0.52, fz = A.z + 2.68, fy = getTerrainHeight(fx, fz);
      b.add('stoneMoss', place(bevelBoxGeo(0.86, 0.58, 0.72, 0.05), fx, fy + 0.3, fz, 0, 0.5, 0.42));
      ctx.archStats.fallen++;
    }
  }

  /* ── 부러진 돌기둥 3본 + 쓰러진 기둥 마디 ── */
  const pillarDefs = [[110.4, -3.2, 2.8], [110.9, 6.0, 1.9], [118.6, 6.2, 3.4]];
  for (let pi = 0; pi < pillarDefs.length; pi++) {
    const [px, pz, ph] = pillarDefs[pi];
    const py = getTerrainHeight(px, pz);
    b.add('stoneDark', place(bevelBoxGeo(1.05, 0.36, 1.05, 0.05), px, py + 0.18, pz));
    b.add('stoneDark', place(bevelBoxGeo(0.9, 0.28, 0.9, 0.05), px, py + 0.48, pz));
    const segs = Math.floor(ph / 0.62);
    const drumBase = py + 0.62;                 // 주두 윗면(py+0.62)에 첫 마디 바닥 밀착
    for (let j = 0; j < segs; j++) {
      const r = 0.36 - j * 0.012;
      const g = cylGeo(r * 0.94, r, 0.62, 12);
      place(g, px, drumBase + 0.31 + j * 0.62, pz, 0, rng() * 0.3, 0);
      b.add(j === segs - 1 ? 'stoneMoss' : (j % 2 ? 'stone' : 'stoneDark'), g);
    }
    // 부러진 단면 — 마지막 마디 윗면에 정확히 앉힌 단면 돌(공중 부양 금지)
    const topSurf = drumBase + (segs - 1) * 0.62 + 0.62;
    b.add('stone', place(bevelBoxGeo(0.5, 0.32, 0.4, 0.04), px + 0.04, topSurf + 0.16 - 0.03, pz - 0.03, 0, rng() * 2, 0));
  }
  // 쓰러진 기둥 조각 3개
  for (const [px, pz, ry] of [[108.8, 0.2, 0.7], [111.8, -4.6, -0.5], [118.0, 4.2, 1.9]]) {
    const py = getTerrainHeight(px, pz);
    for (let j = 0; j < 2; j++) {
      const g = cylGeo(0.33, 0.34, 0.62, 12);
      place(g, px + Math.cos(ry) * j * 0.68, py + 0.28, pz + Math.sin(ry) * j * 0.68, Math.PI / 2, ry, 0);
      b.add('stoneMoss', g);
    }
  }

  /* ── 안뜰 낮은 돌담 — 망루 중심 반경 13m 원호, 길이 들어오는 서쪽(2.62..3.12)은 비운다 ── */
  const wallR = 13.0;
  const arcs = [[0.32, 2.56], [3.22, 4.72]];
  for (let ai = 0; ai < arcs.length; ai++) {
    const [a0, a1] = arcs[ai];
    const step = 0.13;
    for (let a = a0; a <= a1; a += step) {
      if (rng() < 0.1) continue; // 무너진 틈
      if (ai === 0 && a > 1.86 && a < 2.14) continue; // 군마 앞 열린 틈(1.9m) — 기본 카메라에서 돌담이 말 앞을 가리지 않게(2026-12-26)
      const rr = wallR + (rng() - 0.5) * 0.25;
      const px = TW.x + Math.cos(a) * rr, pz = TW.z + Math.sin(a) * rr;
      const rows = rng() < 0.42 ? 2 : 1;
      const py = getTerrainHeight(px, pz);
      for (let rw = 0; rw < rows; rw++) {
        if (rw === 1 && rng() < 0.35) continue;
        const g = bevelBoxGeo(0.62, 0.5, 0.8, 0.05);
        place(g, px, py + 0.24 + rw * 0.5, pz, 0, Math.PI / 2 - a + (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.05);
        b.add(rw === 1 ? 'stoneMoss' : (rng() < 0.4 ? 'stoneDark' : 'stone'), g);
      }
    }
  }
  // 안뜰 바닥 판석 조각 흩어짐 + 잔해 돌무더기
  for (let i = 0; i < 70; i++) {
    const a = rng() * TAU, rr = 5.4 + rng() * 7.6;
    const px = TW.x + Math.cos(a) * rr, pz = TW.z + Math.sin(a) * rr;
    if (distToPath(px, pz) < 1.4) continue;
    const py = getTerrainHeight(px, pz);
    const flat = rng() < 0.45;
    const g = flat ? bevelBoxGeo(0.9 + rng() * 0.8, 0.08, 0.6 + rng() * 0.6, 0.03) : bevelBoxGeo(0.3 + rng() * 0.45, 0.26 + rng() * 0.3, 0.3 + rng() * 0.4, 0.04);
    place(g, px, py + (flat ? 0.05 : 0.12), pz, flat ? (rng() - 0.5) * 0.1 : rng() * 0.7, rng() * TAU, flat ? 0 : (rng() - 0.5) * 0.6);
    b.add(rng() < 0.5 ? 'stone' : 'stoneDark', g);
  }
  /* ── 망루 문 앞 5단 석조 계단 — 기단 윗면(문턱 baseTop)까지 오른다 · 각 단은 지면에 박혀 밀착 ── */
  {
    const gyS = getTerrainHeight(TW.doorX - 1.9, TW.doorZ);
    const nStep = 5, rise = (baseTop - gyS) / nStep, tread = 0.46, width = 2.9;
    for (let i = 0; i < nStep; i++) {
      const top = gyS + rise * (i + 1);
      const h = (top - gyS) + 0.06;
      const cx = TW.doorX - 0.24 - (nStep - 1 - i) * tread;
      const g = bevelBoxGeo(tread + 0.04, h, width - i * 0.05, 0.035);
      place(g, cx, top - h / 2, TW.z);
      b.add(i % 2 ? 'stone' : 'stoneDark', g);
    }
  }
  // 목제 방책(슈발 드 프리즈) — 교차한 뾰족 말뚝 5기
  for (const [bx, bz, ry] of [[108.6, 9.8, 0.5], [108.4, -5.8, -0.35], [119.4, 7.6, 1.2], [99.2, -4.4, 0.2], [121.0, 9.4, 0.9]]) {
    const by = getTerrainHeight(bx, bz);
    const bg = new THREE.Group(); bg.position.set(bx, by, bz); bg.rotation.y = ry;
    for (let i = 0; i < 3; i++) {
      const g = cylGeo(0.07, 0.085, 2.2, 6);
      const m = addMesh(bg, ctx.track(g), M.beam, (i - 1) * 0.52, 0.62, 0, 0.62, 0, i % 2 ? 0 : 0);
      m.rotation.set(0.62 * (i % 2 ? 1 : -1), 0, 0.12);
      const tip = addMesh(bg, ctx.track(new THREE.ConeGeometry(0.08, 0.26, 6)), M.timberDark, (i - 1) * 0.52, 1.52, 0.58 * (i % 2 ? 1 : -1));
      void tip;
    }
    const bar = addMesh(bg, ctx.track(cylGeo(0.06, 0.06, 1.7, 6)), M.beam, 0, 0.8, 0, 0, 0, Math.PI / 2);
    void bar;
    group.add(bg);
  }

  b.flush(group, { name: 'Ruins' });

  /* ── 낡아 찢긴 붉은 깃발 — 비계 옆 북서쪽에 세운 기울어진 장대 + 너덜너덜한 깃발 + 찢긴 꼬리 ── */
  {
    const fx = 115.4, fz = -7.55;
    const fy = getTerrainHeight(fx, fz);
    const pole = addMesh(group, ctx.track(cylGeo(0.07, 0.12, 9.9, 8)), M.beam, fx, fy + 4.85, fz, 0, 0, -0.07);
    pole.name = 'FlagPole';
    addMesh(group, ctx.track(new THREE.DodecahedronGeometry(0.36, 0)), M.stoneDark, fx - 0.3, fy + 0.08, fz, 0.3, 0.7, 0.2).scale.set(1.2, 0.6, 1.1);
    addMesh(group, ctx.track(new THREE.DodecahedronGeometry(0.26, 0)), M.stoneMoss, fx + 0.28, fy + 0.06, fz + 0.22, 0.2, 1.9, 0.4).scale.set(1.15, 0.7, 1.0);
    addMesh(group, ctx.track(cylGeo(0.105, 0.115, 0.34, 8)), M.rope, fx - 0.006, fy + 0.52, fz, 0, 0, -0.07);
    addMesh(group, ctx.track(cylGeo(0.045, 0.045, 1.6, 6)), M.rope, fx + 0.52, fy + 0.5, fz + 0.36, 0.42, 0.7, 1.28);
    addMesh(group, ctx.track(new THREE.SphereGeometry(0.12, 8, 6)), M.brass, fx + 0.36, fy + 9.84, fz);
    const bx = fx + 0.34, by = fy + 9.62, bz = fz - 0.05;
    const ryaw = 0.25, dirx = Math.cos(ryaw), dirz = -Math.sin(ryaw);
    addMesh(group, ctx.track(cylGeo(0.04, 0.05, 2.2, 6)), M.beam, bx + 0.95 * dirx, by + 0.03, bz + 0.95 * dirz, 0, ryaw, Math.PI / 2);
    const fg = ctx.track(makeRaggedBannerGeo(2.0, 3.0, 9, 11, 0x71a9));
    const fm = addMesh(group, fg, M.banner, bx, by, bz, 0.04, ryaw, 0);
    fm.name = 'RedBanner';
    fm.userData.wave = { base: Float32Array.from(fg.attributes.position.array), amp: 0.24, freq: 4.0, speed: 2.5 };
    cloths.push(fm);
    const tg = ctx.track(makeRaggedBannerGeo(0.7, 1.3, 4, 5, 0x71aa));
    const tm = addMesh(group, tg, M.banner, bx + 0.45 * dirx, by - 2.55, bz + 0.45 * dirz, 0.12, ryaw + 0.1, 0.1);
    tm.name = 'RedBannerTail';
    tm.userData.wave = { base: Float32Array.from(tg.attributes.position.array), amp: 0.12, freq: 5.0, speed: 3.1 };
    cloths.push(tm);
  }
  /* ── 망루 꼭대기 붉은 깃발 — 온전히 남은 왼쪽 서측 14단 흉벽의 총안(merlon) 덮개석 위에 밑동을 꽂아 세운 깃대 ──
   *   2026-12-26 박지훈 님 "망루 깃발 떠있다 옆으로 옮겨": 우측 상단(남서 모서리) 붕괴 구멍 위 허공에 떠 있던 깃대를
   *   위 6)에서 살아남은 서면(W) 왼쪽 총안(t=-1.15 · crownKeep(W)=14) 덮개석 위로 옮겼다.
   *   밑동은 덮개석 윗면(capTopY)에 0.03m 묻어 빈틈(gap)=0. (기본 카메라 프레임 안에 깃발까지 보이도록 깃대 2.4m) */
  {
    const merlonT = -1.15;
    const capD = 0.88, capOut = 0.13, capH = 0.12;
    const px = TW.x - (HALF - capD / 2 + capOut);     // 118.11 — 서면 총안 덮개석 중심
    const pz = TW.z + merlonT;                        // -3.55
    const capTopY = parapetTop + MERLON_H + 0.055 + capH / 2;   // 덮개석 윗면
    const poleH = 2.15, sink = 0.03, tiltZ = 0.03;
    const pole = addMesh(group, ctx.track(cylGeo(0.035, 0.06, poleH, 6)), M.beam, px, capTopY + poleH / 2 - sink, pz, 0, 0, tiltZ);
    pole.name = 'TowerFlagPole';
    pole.userData.flagPlant = { x: px, z: pz, capTopY, baseY: capTopY - sink, poleH, tiltZ, face: 'W', merlonT };
    const poleTopY = capTopY + poleH - sink - 0.02;
    addMesh(group, ctx.track(new THREE.SphereGeometry(0.065, 8, 6)), M.brass, px - Math.sin(tiltZ) * (poleH - sink), poleTopY + 0.03, pz);
    // 깃발은 기본 카메라(남서쪽)에서 화면 오른쪽으로 펄럭이며 앞면이 보이게 — 가로대 + 찢긴 붉은 천
    const flyYaw = -0.95;
    const flyX = Math.cos(flyYaw), flyZ = -Math.sin(flyYaw);
    addMesh(group, ctx.track(cylGeo(0.02, 0.026, 1.1, 6)), M.beam, px + flyX * 0.55, poleTopY - 0.14, pz + flyZ * 0.55, 0, flyYaw, Math.PI / 2);
    const fg = ctx.track(makeRaggedBannerGeo(1.05, 1.55, 6, 8, 0x71ab));
    const fm = addMesh(group, fg, M.banner, px + flyX * 0.05, poleTopY - 0.10, pz + flyZ * 0.05, 0.03, flyYaw, 0);
    fm.name = 'TowerBanner';
    fm.userData.wave = { base: Float32Array.from(fg.attributes.position.array), amp: 0.16, freq: 5.2, speed: 3.0 };
    cloths.push(fm);
  }
  /* ── 남면 붕괴 골 가장자리에 걸터앉은 찢긴 붉은 천 조각 — 바람에 펄럭 ── */
  {
    const ny = baseTop + 9 * COURSE;      // 남면 파손 단(lv 9) 윗면에 걸친 천
    const fg = ctx.track(makeRaggedBannerGeo(1.35, 1.75, 7, 8, 0x71ac));
    const fm = addMesh(group, fg, M.banner, TW.x + 1.35, ny + 0.05, TW.z + HALF + 0.14, 0.05, 0.08, 0.16);
    fm.name = 'RedBannerNotch';
    fm.userData.wave = { base: Float32Array.from(fg.attributes.position.array), amp: 0.2, freq: 4.6, speed: 2.8 };
    cloths.push(fm);
  }

  /* ── 문 좌우 화로 2기 — 돌 받침 + 철제 화구 + 3겹 GLSL 화염 + 불티 + 점광 ── */
  for (const [bx, bz, seed] of [[116.25, TW.z - 2.2, 31], [116.25, TW.z + 2.45, 47]]) {
    const by = getTerrainHeight(bx, bz);
    const bowlG = new THREE.Group(); bowlG.position.set(bx, by, bz); bowlG.name = 'Brazier';
    addMesh(bowlG, ctx.track(cylGeo(0.32, 0.4, 0.78, 10)), M.stoneDark, 0, 0.35, 0);
    addMesh(bowlG, ctx.track(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 12)), M.ironDark, 0, 0.78, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      addMesh(bowlG, ctx.track(cylGeo(0.03, 0.04, 0.42, 6)), M.iron, Math.cos(a) * 0.26, 1.0, Math.sin(a) * 0.26);
    }
    addMesh(bowlG, ctx.track(cylGeo(0.44, 0.28, 0.36, 12)), M.ironDark, 0, 1.2, 0);
    addMesh(bowlG, ctx.track(new THREE.TorusGeometry(0.44, 0.045, 8, 18)), M.iron, 0, 1.38, 0, Math.PI / 2, 0, 0);
    addMesh(bowlG, ctx.track(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 12)), M.ash, 0, 1.36, 0);
    addFlameStack(ctx, bowlG, 0, 1.39, 0, 0.8, { seed, intensity: 0.95 });
    addEmbers(ctx, bowlG, 0, 1.47, 0, { count: 46, rMin: 0.04, rMax: 0.3, sMin: 0.02, sMax: 0.045, span: 2.8, seed: seed + 5, opacity: 0.95 });
    const pl = new THREE.PointLight(0xff7a36, 4.4, 14, 1.9);
    pl.position.set(bx, by + 1.9, bz);
    pl.name = 'BrazierLight';
    ctx.scene.add(pl);
    ctx.lights.push({ light: pl, base: 4.4, speed: 7.1 + seed * 0.07, phase: seed, flicker: 0.2 });
    group.add(bowlG);
  }
  // 정찰대장 조명 — 화로 반사광(전방 따뜻한 키) + 아치 쪽 노을 림라이트로 실루엣 디테일이 묻히지 않게
  {
    const gyB = getTerrainHeight(110.5, 2.5);
    const kl = new THREE.PointLight(0xffb674, 4.2, 16, 1.7); kl.position.set(107.0, gyB + 2.6, 4.8); kl.name = 'BossKeyLight';
    ctx.scene.add(kl); ctx.lights.push({ light: kl, base: 4.2, speed: 3.1, phase: 4.2, flicker: 0.06 });
    const rl = new THREE.PointLight(0xff9a66, 3.6, 14, 1.7); rl.position.set(113.0, gyB + 2.4, 4.2); rl.name = 'BossRimLight';
    ctx.scene.add(rl); ctx.lights.push({ light: rl, base: 3.6, speed: 5.3, phase: 1.7, flicker: 0.1 });
  }
  /* ── 문 양옆 벽부 등롱 2개(철제 꺾쇠 + 발광 등롱 + 점광) ── */
  for (const lz of [TW.z - 1.88, TW.z + 1.88]) {
    const lx = TW.x - HALF - 0.2;
    const ly = baseTop + 1.62;
    addMesh(group, ctx.track(cylGeo(0.035, 0.05, 0.56, 6)), M.iron, lx + 0.2, ly + 0.36, lz, 0, 0, Math.PI / 2);
    addMesh(group, ctx.track(cylGeo(0.022, 0.022, 0.34, 6)), M.iron, lx - 0.02, ly + 0.2, lz);
    addMesh(group, ctx.track(cylGeo(0.13, 0.1, 0.07, 8)), M.ironDark, lx - 0.02, ly + 0.05, lz);
    const lm = ctx.track(new THREE.MeshStandardMaterial({ color: 0x2a1b0c, emissive: 0xffa23c, emissiveIntensity: 1.25, roughness: 0.5 }));
    lm.name = 'lanternGlow';
    addMesh(group, ctx.track(new THREE.SphereGeometry(0.1, 10, 8)), lm, lx - 0.02, ly - 0.08, lz);
    const pl = new THREE.PointLight(0xffa04a, 2.8, 10, 1.8);
    pl.position.set(lx - 0.2, ly, lz);
    ctx.scene.add(pl);
    ctx.lights.push({ light: pl, base: 2.8, speed: 5.3, phase: lx + lz, flicker: 0.16 });
  }
  ctx.bannerCloths = cloths;
  // 군마 조명 — 노을 반사 키라이트(말 앞사선)로 어두운 털결이 묻히지 않게
  {
    const gyH = getTerrainHeight(LAYOUT.horsePost.x, LAYOUT.horsePost.z);
    const hl = new THREE.PointLight(0xffb478, 2.4, 7.5, 1.8); hl.position.set(LAYOUT.horsePost.x - 1.9, gyH + 2.2, LAYOUT.horsePost.z + 1.0); hl.name = 'HorseKeyLight';
    ctx.scene.add(hl); ctx.lights.push({ light: hl, base: 2.4, speed: 3.4, phase: 1.1, flicker: 0.05 });
  }

  /* ── 고득한 앙상한 나무 6그루 ── */
  for (const [tx, tz, th, seed] of [[103.5, -10.5, 5.2, 501], [133.0, 13.2, 4.6, 502], [128.5, 7.6, 5.8, 503], [123.0, 12.6, 4.4, 504], [131.0, -8.0, 5.0, 505], [97.0, -6.5, 4.2, 506]]) {
    buildDeadTree(ctx, group, tx, tz, th, seed);
  }

  // 안뜰 바닥 — 지형을 따라 붙는 먼지 흙·이끼 판석 패치(정점 알파 페더)로 초록 잔디를 덮는다
  {
    const PX = 36, PZ = 30, SX = 30, SZ = 26;
    const pg = new THREE.PlaneGeometry(PX, PZ, SX, SZ);
    pg.rotateX(-Math.PI / 2);
    const pp = pg.attributes.position, pu = pg.attributes.uv;
    const col = new Float32Array(pp.count * 4);
    const ccx = 116.2, ccz = 0.8;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i) + ccx, z = pp.getZ(i) + ccz;
      pp.setY(i, getTerrainHeight(x, z) + 0.055);
      pu.setXY(i, x / 2.8, z / 2.8);
      const rr = Math.hypot((x - ccx) / (PX * 0.5), (z - ccz) / (PZ * 0.5));
      const n = Math.sin(x * 0.31 + 1.2) * Math.cos(z * 0.27 - 0.6) * 0.5 + 0.5;
      const a = 1 - smoothstep01((rr - 0.62) / 0.34 - 0.06 * n);
      const tone = 0.82 + 0.3 * n;
      col[i * 4] = tone * 0.98; col[i * 4 + 1] = tone * 0.92; col[i * 4 + 2] = tone * 0.84; col[i * 4 + 3] = clamp(a, 0, 1);
      void x; void z;
    }
    pg.setAttribute('color', new THREE.BufferAttribute(col, 4));
    pg.computeVertexNormals();
    const dmat = ctx.track(new THREE.MeshStandardMaterial({
      map: M.cobble.map, normalMap: M.cobble.normalMap, roughnessMap: M.cobble.roughnessMap,
      vertexColors: true, transparent: true, depthWrite: false,
      color: 0xb09a84, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.2, 1.2),
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    dmat.name = 'ruinsGround';
    const dm = new THREE.Mesh(ctx.track(pg), dmat);
    dm.position.set(ccx, 0, ccz);
    dm.renderOrder = 1;
    dm.receiveShadow = true;
    dm.name = 'RuinsGround';
    group.add(dm);
    ctx.ruinsGroundMat = dmat;
  }
  ctx.scene.add(group);
  ctx.ruins = group;
  return group;
}

/* ═══════════════════════════════════════════════════════════════════════════
   3구역 폐허 환경 디테일 — 2026-12-26 최종 승인 시안(concept-zone3-ruined-watchtower-v2.png)
   · 마른 갈대·억새 풀숲, 고사목 주변 관목·덩불, 이끼 낀 바위 — InstancedMesh
   · 노을 전장 소품 — 무너진 천막 · 수레 잔해 · 불타는 모닥불 · 횃불 · 부러진 창/방패 · 목책 울타리
   · 공기 중 노을 먼지·불티 입자 + 망루 발치 골짜기 박무
   ═══════════════════════════════════════════════════════════════════════════ */
function buildZone3Environment(ctx, group) {
  const M = ctx.M;
  const TW = TERRAIN.tower;
  const rng = mulberry32(0x3ee1);
  const y0 = ctx.towerBaseY;
  const stats = { reeds: 0, shrubs: 0, boulders: 0, propBlocks: 0, torches: 0, spears: 0, shields: 0, fencePosts: 0, dust: 0, mist: 0, audited: 0, floating: 0 };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const cloths = ctx.bannerCloths || (ctx.bannerCloths = []);
  const auditGround = (x, z, baseY) => {
    const gy = getTerrainHeight(x, z);
    stats.audited++;
    if (baseY > gy + 0.22 || baseY < gy - 0.9) stats.floating++;
  };

  /* ── 1) 마른 갈대·억새 풀숲 InstancedMesh — 망루 돌담 바깥·길 가장자리·언덕 ── */
  {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.5, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 2);
    const reedGeo = ctx.track(mergeGeos([g1.toNonIndexed(), g2.toNonIndexed()]));
    const reedMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.reed, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.96, metalness: 0, color: 0xffffff }));
    reedMat.name = 'zone3Reed';
    reedMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = ctx.timeUniform;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
        'float sway = sin(uTime * 1.45 + wpos.x * 0.42 + wpos.z * 0.35) * 0.11 + sin(uTime * 2.6 + wpos.x * 1.05) * 0.04;',
        'transformed.x += sway * transformed.y;',
        'transformed.z += sway * 0.6 * transformed.y;'
      ].join('\n'));
    };
    const CAP = 1600;
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, CAP);
    reeds.name = 'Zone3Reeds';
    let n = 0, guard = 0;
    const putReed = (x, z, sc) => {
      if (n >= CAP) return;
      const y = getTerrainHeight(x, z);
      _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
      _p.set(x, y - 0.03, z); _s.set(sc * (0.85 + rng() * 0.5), sc, sc);
      _m.compose(_p, _q, _s); reeds.setMatrixAt(n, _m);
      const t = rng();
      _c.setRGB(0.88 + 0.18 * t, 0.80 + 0.16 * t, 0.62 + 0.12 * t);
      reeds.setColorAt(n, _c);
      n++;
    };
    while (n < 1250 && guard++ < 14000) {
      const x = 93 + rng() * 51;
      const z = (rng() * 2 - 1) * 29;
      if (Math.abs(z) > 28) continue;
      if (distToPath(x, z) < 1.4) continue;
      const dT = Math.hypot(x - TW.x, z - TW.z);
      if (dT < 10.2) continue;                      // 안뜰 전투 공간은 비움
      if (dT > 12.3 && dT < 13.8) continue;         // 돌담 라인은 비움
      if (Math.hypot(x - LAYOUT.horsePost.x, z - LAYOUT.horsePost.z) < 3.4) continue;   // 군마 자리 비움
      if (Math.hypot(x - LAYOUT.tent.x, z - LAYOUT.tent.z) < 2.9) continue;             // 무너진 천막 자리 비움
      const zoneBoost = (dT <= 12.3) ? 0.6 : ((dT < 24) ? 1.0 : 0.72);
      if (dT <= 12.3 && rng() < 0.62) continue;     // 안뜰 안쪽은 드문드문만
      putReed(x, z, (0.5 + rng() * 0.55) * zoneBoost);
    }
    guard = 0; let n2 = 0;
    while (n2 < 180 && guard++ < 3000) {
      const x = 44 + rng() * 48;
      const z = pathCenterZ(x) + (rng() * 2 - 1) * 24;
      if (distToPath(x, z) < 1.8) continue;
      if (distToStream(x, z) < 2.6) continue;
      if (Math.hypot(x - TERRAIN.camp.x, z - TERRAIN.camp.z) < 4.2) continue;
      putReed(x, z, 0.45 + rng() * 0.45); n2++;
    }
    reeds.count = n;
    reeds.castShadow = false; reeds.receiveShadow = true; reeds.frustumCulled = false;
    reeds.instanceMatrix.needsUpdate = true; if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
    group.add(reeds); ctx.zone3Reeds = reeds;
    stats.reeds = n;
  }

  /* ── 2) 죽은 고사목 주변·돌담 바깥 덩불·관목 InstancedMesh ── */
  {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.42, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 3); const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
    const cardGeo = ctx.track(mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]));
    const leafMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.leafClump, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.94, metalness: 0, color: 0xffffff }));
    leafMat.name = 'zone3Shrub';
    const CAP = 150;
    const shrubs = new THREE.InstancedMesh(cardGeo, leafMat, CAP);
    shrubs.name = 'Zone3Shrubs';
    let n = 0;
    const putShrub = (x, z, sc) => {
      if (n >= CAP) return;
      if (distToPath(x, z) < 1.5) return;
      if (Math.hypot(x - TW.x, z - TW.z) < 10.6) return;
      if (Math.hypot(x - LAYOUT.horsePost.x, z - LAYOUT.horsePost.z) < 3.5) return;
      if (Math.hypot(x - LAYOUT.tent.x, z - LAYOUT.tent.z) < 2.8) return;
      const y = getTerrainHeight(x, z);
      const s = sc * (0.9 + rng() * 0.5);
      _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e); _p.set(x, y - 0.05, z); _s.set(s, s * (0.8 + rng() * 0.3), s);
      _m.compose(_p, _q, _s); shrubs.setMatrixAt(n, _m);
      const t = 0.55 + rng() * 0.3;
      _c.setRGB(t, t * (0.88 + rng() * 0.12), t * 0.6);
      shrubs.setColorAt(n, _c); n++;
    };
    const deadTrees = [[103.5, -10.5], [133.0, 13.2], [128.5, 7.6], [123.0, 12.6], [131.0, -8.0], [97.0, -6.5]];
    for (const [tx, tz] of deadTrees) for (let k = 0; k < 4; k++) {
      const a = rng() * TAU, rr = 1.1 + rng() * 1.8;
      putShrub(tx + Math.cos(a) * rr, tz + Math.sin(a) * rr, 0.75 + rng() * 0.55);
    }
    let guard = 0;
    while (n < 132 && guard++ < 1600) {
      const x = 93 + rng() * 50;
      const z = (rng() * 2 - 1) * 28;
      const dT = Math.hypot(x - TW.x, z - TW.z);
      if (dT < 13.6) continue;
      if (rng() < 0.25) continue;
      putShrub(x, z, 0.8 + rng() * 0.7);
    }
    shrubs.count = n; shrubs.castShadow = true; shrubs.receiveShadow = true; shrubs.frustumCulled = false;
    shrubs.instanceMatrix.needsUpdate = true; if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
    group.add(shrubs); ctx.zone3Shrubs = shrubs;
    stats.shrubs = n;
  }

  /* ── 3) 절단면 바위·돌무더기 — 다크엔진 바위 풀(createFracturedRockPool 20종) · 돌담 바깥 큰 바위 + 잔돌 ──
   *   기존 DodecahedronGeometry Zone3Boulders 교체 — pushPoolRock 배치를 flushPoolRocks 가 NatureRocks 로 조립 */
  {
    const CAP = 96;
    let n = 0;
    const putRock = (x, z, sc) => {
      if (n >= CAP) return;
      pushPoolRock(ctx, x, z, sc * 0.56, {
        yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.5, tiltZ: (rng() - 0.5) * 0.5,
        sx: 0.95 + rng() * 0.5, sy: 0.62 + rng() * 0.36, sz: 0.9 + rng() * 0.45, tag: 'zone3'
      });
      n++;
    };
    for (const [bx, bz, bs] of [[97.4, 7.8, 1.25], [99.0, -7.5, 1.3], [130.2, 12.6, 1.2], [133.2, 4.2, 1.4], [134.2, -9.5, 1.2], [108.2, -11.4, 1.35], [119.0, 14.4, 1.1], [129.6, -16.4, 1.35], [96.4, 13.2, 1.15], [100.2, 14.8, 1.05]]) putRock(bx, bz, bs);
    let guard = 0;
    while (n < 56 && guard++ < 1200) {
      const x = 93 + rng() * 50;
      const z = (rng() * 2 - 1) * 28;
      if (distToPath(x, z) < 2.4) continue;
      if (Math.abs(z - pathCenterZ(x)) < 6.2) continue;
      const dT = Math.hypot(x - TW.x, z - TW.z);
      if (dT < 16.0) continue;
      putRock(x, z, 0.3 + rng() * 0.6);
    }
    ctx.nature.rockCounts = Object.assign({ zone3: n }, ctx.nature.rockCounts);
    stats.boulders = n;
  }

  /* ── 4) 노을 역광 전장 소품 — 수레 잔해 · 천막 · 모닥불 · 횃불 · 부러진 창/방패 · 목책 울타리 ── */
  const b = createBatch(M);

  // 4a) 뒤집힌 수레 잔해 (103.2, 6.8) — 기울어진 짐칸 · 살아남은 바퀴 1 · 부러진 바퀴 1 · 꺾인 채 2본
  {
    const cx = 100.2, cz = -4.4, gy = getTerrainHeight(cx, cz), ry = 0.72;
    const G = mMul(mM(cx, gy + 0.04, cz, 0, ry, 0), mM(0, 0, 0, 0, 0, 0.4));
    const add = (key, geo, x, y, z, rx = 0, ryy = 0, rz = 0) => { geo.applyMatrix4(mM(x, y, z, rx, ryy, rz)); geo.applyMatrix4(G); b.add(key, geo); stats.propBlocks++; };
    add('timberDark', bevelBoxGeo(2.3, 0.13, 1.15, 0.025), 0, 0.55, 0);
    for (const s of [-1, 1]) add('timber', bevelBoxGeo(2.3, 0.34, 0.08, 0.02), 0, 0.75, s * 0.56);
    add('timber', bevelBoxGeo(0.08, 0.34, 1.12, 0.02), -1.12, 0.75, 0);
    add('beam', new THREE.TorusGeometry(0.47, 0.065, 8, 20), -0.15, 0.49, 0.74, 0, Math.PI / 2, 0);
    for (let k = 0; k < 4; k++) add('beam', bevelBoxGeo(0.06, 0.86, 0.05, 0.01), -0.15, 0.49, 0.74, (k / 4) * Math.PI, Math.PI / 2, 0);
    add('beam', new THREE.TorusGeometry(0.45, 0.06, 8, 18, Math.PI * 1.1), 1.35, 0.08, -0.5, Math.PI / 2, 0, 0.35);
    add('beam', cylGeo(0.05, 0.06, 2.0, 6), 1.35, 0.42, 0.3, 0, 0, -0.28);
    add('beam', cylGeo(0.05, 0.055, 1.25, 6), 1.9, 0.42, -0.32, 0.2, 0.5, -0.8);
    add('timber', bevelBoxGeo(1.1, 0.06, 0.26, 0.015), 0.6, 0.06, 0.95, 0, 0.6, 0.08);
    add('timber', bevelBoxGeo(0.95, 0.06, 0.24, 0.015), -1.3, 0.05, 0.7, 0, -0.4, -0.06);
    add('timberDark', cylGeo(0.28, 0.3, 0.7, 10), 1.0, 0.28, -0.9, Math.PI / 2, 0.6, 0);
    auditGround(cx, cz, gy + 0.01);
  }

  // 4b) 무너진 천막 — LAYOUT.tent(121.9, 12.9): 군마 뒤/옆으로 1.2~1.5m 물려 여백 확보(기존 120.5, 12.2)
  //     기운 장대 2 + 찧긴 삼각 천막 천 2장 + 구민 짐(상자·자루·걸린 모포)
  {
    const tx = LAYOUT.tent.x, tz = LAYOUT.tent.z, gy = getTerrainHeight(tx, tz), ry = LAYOUT.tent.ry;
    const G = mM(tx, gy, tz, 0, ry, 0);
    const add = (key, geo, x, y, z, rx = 0, ryy = 0, rz = 0) => { geo.applyMatrix4(mM(x, y, z, rx, ryy, rz)); geo.applyMatrix4(G); b.add(key, geo); stats.propBlocks++; };
    const ridgeH = 2.45, ridgeLen = 3.6, slope = 0.62;
    for (const sx of [-1, 1]) add('beam', cylGeo(0.05, 0.075, ridgeH + 0.36, 7), sx * (ridgeLen * 0.5 - 0.2), (ridgeH + 0.36) / 2 - 0.2, 0, 0, 0, sx * 0.07);
    add('beam', cylGeo(0.045, 0.05, ridgeLen + 0.3, 6), 0, ridgeH, 0, 0, 0, Math.PI / 2);
    const clothMat = ctx.track(new THREE.MeshStandardMaterial({ color: 0xb5a07c, roughness: 0.96, metalness: 0, side: THREE.DoubleSide }));
    clothMat.name = 'tentCanvasOld';
    const clothH = (ridgeH + 0.12) / Math.cos(slope);
    const tentG = new THREE.Group(); tentG.name = 'RuinedTent'; tentG.position.set(tx, gy, tz); tentG.rotation.y = ry; group.add(tentG);
    for (const s of [1, -1]) {
      const cg = ctx.track(makeRaggedBannerGeo(ridgeLen, clothH, 9, 9, s > 0 ? 0x7e17 : 0x7e29));
      const cm = addMesh(tentG, cg, clothMat, -ridgeLen / 2, ridgeH + 0.1, 0, s > 0 ? -slope : slope, 0, 0);
      cm.castShadow = true; cm.receiveShadow = true;
      cm.userData.wave = { base: Float32Array.from(cg.attributes.position.array), amp: 0.09, freq: 2.4, speed: 1.7 };
      cloths.push(cm);
      stats.propBlocks++;
    }
    // 흘러내린 천막 끝자락(뒤쪽) — 半 기울어 주으러내리지 않고 즐집힌 천
    const dg = ctx.track(makeRaggedBannerGeo(1.7, 2.5, 6, 7, 0x7e3d));
    const dm = addMesh(tentG, dg, clothMat, ridgeLen * 0.5 - 0.3, ridgeH - 0.1, 0.1, -0.5, -0.5, 0.1);
    dm.userData.wave = { base: Float32Array.from(dg.attributes.position.array), amp: 0.08, freq: 3.0, speed: 1.9 };
    cloths.push(dm); stats.propBlocks++;
    // 구민 짐 — 상자 2 · 자루 · 모포 둘골
    add('timber', bevelBoxGeo(0.66, 0.56, 0.62, 0.03), 1.65, 0.28, 0.9, 0, 0.4, 0);
    add('timberDark', bevelBoxGeo(0.54, 0.46, 0.52, 0.03), 1.9, 0.23, 0.05, 0, -0.3, 0);
    add('hay', (() => { const g = new THREE.SphereGeometry(0.3, 10, 8); g.scale(1, 1.15, 0.92); return g; })(), -1.75, 0.26, 0.95);
    add('leather', bevelBoxGeo(0.9, 0.08, 0.5, 0.04), -1.5, 0.06, -0.6, 0, 0.5, 0);
    auditGround(tx, tz, gy);
  }

  // 4c) 불타는 모닥불 (108.2, -3.7) — 돌팅·장작·3겹 GLSL 화염·불티·연기·점광 (시안의 길 왼쪽 모닥불)
  {
    const fx = 108.2, fz = -3.7, fy = getTerrainHeight(fx, fz);
    const cg = new THREE.Group(); cg.position.set(fx, fy, fz); cg.name = 'WarCampFire';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rng() * 0.2;
      const g = ctx.track(new THREE.DodecahedronGeometry(0.15 + rng() * 0.06, 0));
      place(g, Math.cos(a) * 0.56, 0.09, Math.sin(a) * 0.56, rng(), rng() * TAU, rng());
      addMesh(cg, g, M.stoneDark, 0, 0, 0);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI + 0.4;
      const g = ctx.track(cylGeo(0.07, 0.095, 1.0, 7));
      place(g, Math.cos(a) * 0.1, 0.17, Math.sin(a) * 0.1, Math.PI / 2 - 0.42, a, 0);
      addMesh(cg, g, M.log, 0, 0, 0);
    }
    addMesh(cg, ctx.track(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 12)), M.ash, 0, 0.07, 0);
    const coalMat = ctx.track(new THREE.MeshStandardMaterial({ color: 0x3a1c0c, emissive: 0xff5a1a, emissiveIntensity: 1.5, roughness: 0.9 }));
    coalMat.name = 'campfireCoals';
    const coals = addMesh(cg, ctx.track(new THREE.SphereGeometry(0.26, 10, 6)), coalMat, 0, 0.1, 0); coals.scale.set(1, 0.42, 1);
    addFlameStack(ctx, cg, 0, 0.14, 0, 0.82, { seed: 12.3, intensity: 1.0 });
    addEmbers(ctx, cg, 0, 0.25, 0, { count: 70, rMin: 0.05, rMax: 0.34, sMin: 0.022, sMax: 0.05, span: 2.6, seed: 741, opacity: 1 });
    addSmoke(ctx, cg, 0, 1.45, 0, { count: 20, span: 4.4, opacity: 0.15, seed: 743 });
    const fpl = new THREE.PointLight(0xff8a3a, 4.2, 15, 1.9); fpl.position.set(fx, fy + 1.35, fz); fpl.name = 'WarCampFireLight';
    ctx.scene.add(fpl); ctx.lights.push({ light: fpl, base: 4.2, speed: 7.2, phase: 2.3, flicker: 0.22 });
    const fglow = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xff9a4a, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
    const fgs = new THREE.Sprite(fglow); fgs.position.set(fx, fy + 0.68, fz); fgs.scale.set(3.0, 3.0, 1); group.add(fgs);
    group.add(cg);
    auditGround(fx, fz, fy - 0.03);
  }

  // 4d) 길가 횃불 2기 — 철제 화구·발광 숯·글로우·점광(짧은 불꽃 수평자 없음 · flameStacks 미가산)
  for (const [tx, tz] of [[104.6, 3.7], [112.6, 4.25]]) {
    const ty = getTerrainHeight(tx, tz);
    addMesh(group, ctx.track(cylGeo(0.05, 0.075, 1.95, 7)), M.beam, tx, ty + 0.9, tz, 0, 0, 0.04);
    addMesh(group, ctx.track(cylGeo(0.13, 0.08, 0.2, 8)), M.ironDark, tx, ty + 1.92, tz);
    addMesh(group, ctx.track(cylGeo(0.1, 0.1, 0.06, 8)), M.ash, tx, ty + 2.0, tz);
    const em = ctx.track(new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a2a, emissiveIntensity: 2.4, roughness: 0.5 }));
    em.name = 'torchEmber';
    addMesh(group, ctx.track(new THREE.SphereGeometry(0.085, 8, 6)), em, tx, ty + 2.12, tz);
    const tm = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffa64a, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false }));
    const sp = new THREE.Sprite(tm); sp.position.set(tx, ty + 2.16, tz); sp.scale.set(1.7, 1.7, 1); group.add(sp);
    const pl = new THREE.PointLight(0xff9a48, 2.6, 9, 1.8); pl.position.set(tx, ty + 2.1, tz);
    ctx.scene.add(pl); ctx.lights.push({ light: pl, base: 2.6, speed: 6.3 + stats.torches, phase: tx * 0.7, flicker: 0.18 });
    auditGround(tx, tz, ty - 0.07);
    stats.torches++;
  }

  // 4e) 부러진 창 6본 — 땅에 비스듬히 박히고, 첫 창에는 찢긴 붉은 천 자락
  for (const [sx, sz, tilt, ryaw, len] of [[106.0, 5.2, 0.34, 0.4, 2.3], [106.7, 5.75, 0.5, 1.2, 2.1], [105.2, 4.75, 0.26, 2.4, 2.25], [111.7, -4.7, 0.4, 0.9, 2.15], [100.8, -1.15, 0.46, 2.0, 2.0], [112.2, 6.3, 0.55, 1.7, 1.85]]) {
    const sy = getTerrainHeight(sx, sz);
    const g = new THREE.Group(); g.position.set(sx, sy + len * 0.5 * Math.cos(tilt) - 0.14, sz); g.rotation.y = ryaw; g.name = 'BrokenSpear'; group.add(g);
    addMesh(g, ctx.track(cylGeo(0.022, 0.03, len, 6)), M.beam, 0, 0, 0, 0, 0, tilt);
    const tipX = -Math.sin(tilt) * (len * 0.5), tipY = Math.cos(tilt) * (len * 0.5);
    addMesh(g, ctx.track(new THREE.ConeGeometry(0.05, 0.24, 6)), M.steel, tipX, tipY + 0.08, 0, 0, 0, tilt);
    if (stats.spears === 0) {
      const pg = ctx.track(makeRaggedBannerGeo(0.55, 0.95, 4, 5, 0x7131));
      const pm = addMesh(g, pg, M.banner, tipX * 0.72, tipY * 0.72 + 0.05, 0.03, 0, 0.2, 0.18);
      pm.userData.wave = { base: Float32Array.from(pg.attributes.position.array), amp: 0.13, freq: 5.4, speed: 3.2 };
      cloths.push(pm);
    }
    auditGround(sx, sz, g.position.y - len * 0.5 * Math.cos(tilt));
    stats.spears++;
  }

  // 4f) 방패 3개 — 바위에 기대인 것 · 바닥에 널브러진 것 · 창에 걸린 것
  for (const [hx, hz, rotX, rotZ] of [[105.35, 5.6, -1.02, 0.15], [107.6, 4.65, Math.PI / 2, 0.3], [111.72, -4.42, 0.18, -0.1]]) {
    const hy = getTerrainHeight(hx, hz);
    const cy = rotX > 1.0 ? hy + 0.045 : (rotX < 0 ? hy + 0.34 : hy + 0.42);
    const g = new THREE.Group(); g.position.set(hx, cy, hz); g.rotation.set(rotX, 0, rotZ); g.name = 'BrokenShield'; group.add(g);
    addMesh(g, ctx.track(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 16)), M.timberDark, 0, 0, 0);
    addMesh(g, ctx.track(new THREE.TorusGeometry(0.42, 0.035, 6, 18)), M.iron, 0, 0, 0, Math.PI / 2, 0, 0);
    addMesh(g, ctx.track(new THREE.SphereGeometry(0.09, 8, 6)), M.ironDark, 0, 0.04, 0);
    auditGround(hx, hz, cy - 0.45);
    stats.shields++;
  }

  // 4g) 목책 울타리 3구간 — 길가 좌우 + 망루 앞 군마 고삐 말뚝줄
  const fences = [
    [[98.4, -1.5], [100.0, -1.42], [101.6, -1.36], [103.2, -1.3]],
    [[110.2, 3.95], [111.7, 4.1], [113.2, 4.25], [114.7, 4.4]],
    [[99.8, 8.3], [101.3, 8.05], [102.8, 7.75]]
  ];
  for (const seg of fences) {
    for (let i = 0; i < seg.length; i++) {
      const [px, pz] = seg[i];
      const py = getTerrainHeight(px, pz);
      const h = 1.15 + rng() * 0.12;
      b.add('beam', place(cylGeo(0.06, 0.08, h + 0.36, 7), px, py + (h + 0.36) / 2 - 0.2, pz, (rng() - 0.5) * 0.05, 0, (rng() - 0.5) * 0.05));
      auditGround(px, pz, py - 0.2);
      stats.fencePosts++;
      if (i < seg.length - 1) {
        const [qx, qz] = seg[i + 1];
        const dx = qx - px, dz = qz - pz, len = Math.hypot(dx, dz);
        const ang = Math.atan2(dx, dz);
        for (const rh of [0.46, 0.86]) {
          if (rng() < 0.14) continue;                // 부러져 빠진 가로대
          const mx = (px + qx) / 2, mz = (pz + qz) / 2;
          const my = (getTerrainHeight(px, pz) + getTerrainHeight(qx, qz)) / 2 + rh;
          b.add('log', place(cylGeo(0.04, 0.048, len + 0.16, 6), mx, my, mz, Math.PI / 2, ang, 0));
        }
      }
    }
  }

  // 4h) 앙상한 고사목 3그루 추가
  for (const [tx, tz, th, seed] of [[94.2, 5.6, 4.8, 507], [133.6, 1.2, 5.2, 508], [102.8, -5.6, 4.4, 509]]) buildDeadTree(ctx, group, tx, tz, th, seed);

  b.flush(group, { name: 'Zone3Props' });

  /* ── 5) 공기 중 노을 먼지·불티 입자 + 망루 발치 골짜기 박무 ── */
  {
    const dustGeo = ctx.track(makeMoteGeometry(170, 1.2, 15.0, 0.035, 0.085, 0x3d057));
    const dustMat = makeMoteMaterial(ctx, { span: 3.2, size: 1, opacity: 0.62, colA: 0xffd9a0, colB: 0xff8a4e, style: 0 });
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.name = 'Zone3DustMotes';
    dust.position.set(113.5, y0 + 1.6, 1.2);
    dust.frustumCulled = false; dust.renderOrder = 6;
    group.add(dust);
    stats.dust = 170;
    const mistGeo = ctx.track(makeMoteGeometry(54, 6.0, 22.0, 2.4, 4.2, 0x3d0a9));
    const mistMat = makeMoteMaterial(ctx, { span: 2.2, size: 1, opacity: 0.17, colA: 0xe6c4a0, colB: 0x9c7b6e, style: 5, smoke: true });
    const mist = new THREE.Points(mistGeo, mistMat);
    mist.name = 'Zone3ValleyMist';
    mist.position.set(121.5, y0 + 0.35, -1.0);
    mist.frustumCulled = false; mist.renderOrder = 1;
    group.add(mist);
    stats.mist = 54;
  }

  ctx.zone3EnvStats = stats;
  return stats;
}

/* ═══════════════════════════════════════════════════════════════════════════
   보스 「잿빛 깃발 · 정찰대장」 — 어두운 판금 · 붉은 망토 · 대검 (각진 레고 박스 금지)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildBoss(ctx) {
  const M = ctx.M;
  const G = (g) => ctx.track(g);
  const root = new THREE.Group();
  root.name = 'ScoutCaptain';
  const body = new THREE.Group(); body.name = 'bossBody'; root.add(body);
  const plate = M.plateBoss, plateD = M.plateBossDark, trim = M.trimBoss, cape = M.capeBoss, steel = M.steel, dark = M.dark, leather = M.leather;
  const rig = { root, body, legs: [], arms: [], torso: null, head: null, sword: null, cloak: null, cloakBase: null, state: 'idle', walkPhase: 0, glb: null };

  // 다리 (고관절 pivot y=1.26)
  for (const side of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(side * 0.25, 1.26, 0); body.add(leg); rig.legs.push(leg);
    addMesh(leg, G(new THREE.CapsuleGeometry(0.155, 0.32, 4, 10)), plateD, 0, -0.26, 0.01);
    const knee = addMesh(leg, G(new THREE.SphereGeometry(0.155, 12, 10)), trim, 0, -0.52, 0.07); knee.scale.set(1, 1, 1.12);
    addMesh(leg, G(new THREE.CapsuleGeometry(0.125, 0.32, 4, 10)), plate, 0, -0.84, 0.0);
    addMesh(leg, G(bevelBoxGeo(0.26, 0.15, 0.46, 0.04)), plateD, 0, -1.15, 0.08);
    addMesh(leg, G(new THREE.TorusGeometry(0.13, 0.026, 6, 14)), trim, 0, -0.66, 0.02, Math.PI / 2, 0, 0);
  }
  // 골반 · 허리 갑주 · 터셋
  addMesh(body, G(new THREE.CylinderGeometry(0.34, 0.41, 0.34, 14)), plateD, 0, 1.3, 0);
  const belt = addMesh(body, G(new THREE.TorusGeometry(0.365, 0.045, 8, 20)), trim, 0, 1.43, 0, Math.PI / 2, 0, 0); belt.scale.set(1, 1, 0.86);
  addMesh(body, G(bevelBoxGeo(0.34, 0.5, 0.05, 0.02)), plate, 0, 1.06, 0.3, 0.1, 0, 0);
  for (const side of [-1, 1]) addMesh(body, G(bevelBoxGeo(0.3, 0.46, 0.05, 0.02)), plateD, side * 0.35, 1.08, 0.02, 0, side * 1.3, side * 0.15);
  // 가슴 갑주 — Lathe 로 부드러운 판금 곡면
  const torso = new THREE.Group(); torso.position.set(0, 1.46, 0); body.add(torso); rig.torso = torso;
  const cuirassPts = [new THREE.Vector2(0.30, 0), new THREE.Vector2(0.38, 0.10), new THREE.Vector2(0.44, 0.30), new THREE.Vector2(0.46, 0.50), new THREE.Vector2(0.40, 0.64), new THREE.Vector2(0.24, 0.72)];
  const cuirass = addMesh(torso, G(new THREE.LatheGeometry(cuirassPts, 18)), plate, 0, 0, 0); cuirass.scale.set(1.18, 1, 0.80);
  const chestBand = addMesh(torso, G(new THREE.TorusGeometry(0.445, 0.032, 8, 24)), trim, 0, 0.32, 0, Math.PI / 2, 0, 0); chestBand.scale.set(1.16, 0.8, 1);
  addMesh(body, G(bevelBoxGeo(0.26, 0.72, 0.03, 0.012)), M.clothRed, 0, 1.42, 0.37, -0.06, 0, 0); // 붉은 타바드
  // 목 · 투구
  addMesh(body, G(new THREE.CylinderGeometry(0.17, 0.22, 0.16, 12)), plateD, 0, 2.2, 0);
  const head = new THREE.Group(); head.position.set(0, 2.38, 0.01); body.add(head); rig.head = head;
  const helm = addMesh(head, G(new THREE.SphereGeometry(0.215, 16, 12)), plate, 0, 0, 0); helm.scale.set(1, 1.14, 1.08);
  addMesh(head, G(bevelBoxGeo(0.27, 0.22, 0.14, 0.05)), plateD, 0, -0.04, 0.15);
  addMesh(head, G(new THREE.BoxGeometry(0.21, 0.035, 0.03)), dark, 0, -0.01, 0.225);
  addMesh(head, G(new THREE.BoxGeometry(0.035, 0.12, 0.03)), dark, 0, -0.08, 0.225);
  const helmRim = addMesh(head, G(new THREE.TorusGeometry(0.215, 0.028, 8, 22)), trim, 0, 0.05, 0, Math.PI / 2, 0, 0); helmRim.scale.set(1, 1.08, 1);
  addMesh(head, G(new THREE.ConeGeometry(0.06, 0.26, 8)), trim, 0, 0.3, -0.04, -0.25, 0, 0);
  addMesh(head, G(new THREE.CapsuleGeometry(0.055, 0.3, 4, 8)), M.capeBoss, 0, 0.22, -0.2, 0.85, 0, 0);
  for (const side of [-1, 1]) addMesh(head, G(new THREE.ConeGeometry(0.045, 0.26, 8)), trim, side * 0.2, 0.13, 0.02, 0.2, 0, side * -0.85);
  // 견갑 · 팔
  for (const side of [-1, 1]) {
    const sh = addMesh(body, G(new THREE.SphereGeometry(0.27, 14, 10)), plate, side * 0.56, 2.08, 0); sh.scale.set(1.05, 0.85, 1.0);
    addMesh(body, G(new THREE.TorusGeometry(0.235, 0.032, 8, 18)), trim, side * 0.56, 1.99, 0, Math.PI / 2, 0, 0);
    addMesh(body, G(new THREE.ConeGeometry(0.06, 0.24, 8)), trim, side * 0.64, 2.3, 0, 0, 0, side * -0.5);
    const arm = new THREE.Group(); arm.position.set(side * 0.58, 2.0, 0); body.add(arm); rig.arms.push(arm);
    addMesh(arm, G(new THREE.CapsuleGeometry(0.115, 0.34, 4, 8)), plateD, side * 0.03, -0.24, 0, 0, 0, side * -0.08);
    addMesh(arm, G(new THREE.SphereGeometry(0.125, 10, 8)), trim, side * 0.06, -0.47, 0.03);
    addMesh(arm, G(new THREE.CapsuleGeometry(0.10, 0.34, 4, 8)), plate, side * 0.07, -0.70, 0.05, side * -0.06, 0, side * -0.04);
    addMesh(arm, G(new THREE.SphereGeometry(0.115, 10, 8)), plateD, side * 0.09, -0.93, 0.09);
  }
  // 대검 — 오른손 쪽에 세로로 땅을 짚는다
  const sword = new THREE.Group(); sword.position.set(0.68, 1.12, 0.16); body.add(sword); rig.sword = sword;
  addMesh(sword, G(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 8)), leather, 0, 0.22, 0);
  addMesh(sword, G(new THREE.SphereGeometry(0.075, 10, 8)), trim, 0, 0.47, 0);
  addMesh(sword, G(bevelBoxGeo(0.50, 0.08, 0.10, 0.025)), trim, 0, 0.0, 0);
  addMesh(sword, G(bevelBoxGeo(0.15, 1.32, 0.04, 0.018)), steel, 0, -0.68, 0);
  const tip = addMesh(sword, G(new THREE.ConeGeometry(0.075, 0.26, 4)), steel, 0, -1.45, 0, Math.PI, 0, 0); tip.scale.set(1, 1, 0.32);
  addMesh(sword, G(bevelBoxGeo(0.035, 1.1, 0.045, 0.01)), plateD, 0, -0.62, 0);
  sword.rotation.set(0.08, 0, -0.10);
  // 붉은 망토 — 정점 파도 애니메이션
  const cloakGeo = G(new THREE.PlaneGeometry(1.18, 1.78, 6, 10));
  cloakGeo.translate(0, -0.89, 0);
  const cloak = addMesh(body, cloakGeo, cape, 0, 2.14, -0.27, 0.06, 0, 0);
  cloak.name = 'bossCloak';
  rig.cloak = cloak;
  rig.cloakBase = Float32Array.from(cloakGeo.attributes.position.array);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  ctx.scene.add(root);
  ctx.boss = rig;
  return rig;
}

/** 보스 유휴 자세 — 호흡·망토·검 미세 흔들림 */
function poseBossIdle(rig, time, aggressive) {
  if (!rig) return;
  const t = time;
  if (rig.torso) rig.torso.scale.set(1, 1 + 0.012 * Math.sin(t * 1.7), 1.02 + 0.012 * Math.sin(t * 1.7 + 0.4));
  rig.body.position.y = 0.012 * Math.sin(t * 1.7);
  if (rig.arms[0]) rig.arms[0].rotation.x = 0.06 * Math.sin(t * 1.2);
  if (rig.arms[1]) rig.arms[1].rotation.x = 0.05 * Math.sin(t * 1.2 + 0.7);
  if (rig.head) rig.head.rotation.y = 0.08 * Math.sin(t * 0.6);
  if (rig.cloak) {
    const pos = rig.cloak.geometry.attributes.position;
    const base = rig.cloakBase;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      const f = clamp(-by / 1.78, 0, 1);
      const wave = Math.sin(t * 2.1 + f * 4.4 + bx * 1.4) * 0.085 * f + Math.sin(t * 3.3 + f * 7.0) * 0.03 * f;
      pos.setXYZ(i, bx, by + 0.015 * Math.sin(t * 1.7 + bx * 2.0) * f, bz - f * 0.16 + wave);
    }
    pos.needsUpdate = true;
    rig.cloak.geometry.computeVertexNormals();
  }
  // HF SF3D .glb 정찰대장 — 절차 몸체(body)는 숨기고 glb 홀더의 호흡·기울임으로 대체
  if (rig.glb) {
    rig.glb.position.y = 0.012 * Math.sin(t * 1.7) + (aggressive ? 0.018 * (0.5 + 0.5 * Math.sin(t * 2.6)) : 0);
    rig.glb.rotation.x = aggressive ? 0.05 + 0.02 * Math.sin(t * 2.1) : 0.012 * Math.sin(t * 1.1);
    rig.glb.rotation.z = 0.012 * Math.sin(t * 0.9);
  }
}

/** 보스 걷기 자세 — 다리·팔 스윙(phase 는 걸음 위상) */
function poseBossWalk(rig, phase, amount) {
  if (!rig) return;
  const s = Math.sin(phase) * amount;
  if (rig.legs[0]) rig.legs[0].rotation.x = s * 0.62;
  if (rig.legs[1]) rig.legs[1].rotation.x = -s * 0.62;
  if (rig.arms[0]) rig.arms[0].rotation.x = -s * 0.34;
  if (rig.arms[1]) rig.arms[1].rotation.x = s * 0.1;
  rig.body.position.y = Math.abs(Math.cos(phase)) * 0.05 * amount;
  rig.body.rotation.z = Math.sin(phase) * 0.025 * amount;
  if (rig.glb) {
    rig.glb.position.y = Math.abs(Math.cos(phase)) * 0.045 * amount;
    rig.glb.rotation.z = Math.sin(phase) * 0.03 * amount;
    rig.glb.rotation.x = 0.05 * amount;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   낡은 군마 — 망루 옆 말뚝에 매인 1필 (보스 격파 시 해금되는 보상) · 둥근 절차 모델
   ═══════════════════════════════════════════════════════════════════════════ */
function buildHorse(ctx) {
  const G = (g) => ctx.track(g);
  const fur = ctx.track(new THREE.MeshStandardMaterial({ color: 0x5c4130, roughness: 0.9, metalness: 0 })); fur.name = 'horseCoat';
  const furDark = ctx.track(new THREE.MeshStandardMaterial({ color: 0x34251b, roughness: 0.93, metalness: 0 })); furDark.name = 'horseMuzzle';
  const dark = ctx.track(new THREE.MeshStandardMaterial({ color: 0x18110c, roughness: 0.95 })); dark.name = 'horseMane';
  const leather = ctx.M.leather, brass = ctx.M.brass, cloth = ctx.M.clothRed;
  const root = new THREE.Group(); root.name = 'OldWarhorse';
  const x = LAYOUT.horsePost.x, z = LAYOUT.horsePost.z, gy = getTerrainHeight(x, z);
  root.position.set(x, gy, z);
  root.rotation.y = 2.62;            // 서쪽(화면 왼쪽)을 바라보는 옆모습 — 시안의 말 자세
  root.scale.setScalar(1.12);
  // 절차 메쉬(폴백)는 proc 그룹에 담는다 — HF SF3D .glb(mount-old-warhorse.glb)가 로드되면 proc 은 숨기고 glb 홀더로 교체
  const proc = new THREE.Group(); proc.name = 'horseProc'; root.add(proc);
  const rig = { root, proc, legs: [], head: null, tail: null, glb: null, glbMesh: null, ear: null };
  // 몸통 — 캡슐 가로 배치 + 가슴/둔부 곡면
  const body = addMesh(proc, G(new THREE.CapsuleGeometry(0.345, 1.02, 6, 14)), fur, 0, 1.18, 0, 0, 0, Math.PI / 2);
  body.scale.set(1, 1, 0.94);
  addMesh(proc, G(new THREE.SphereGeometry(0.36, 14, 10)), fur, 0.58, 1.22, 0).scale.set(0.92, 1.0, 0.9);
  addMesh(proc, G(new THREE.SphereGeometry(0.385, 14, 10)), fur, -0.62, 1.22, 0).scale.set(1.0, 0.98, 0.94);
  // 목 — 어깨에서 앞–위로 뻗은 기우린 목 (로컬 꼭대기 ≈ (1.17, 2.04))
  const neck = new THREE.Group(); neck.position.set(0.72, 1.38, 0); proc.add(neck); rig.neck = neck;
  addMesh(neck, G(new THREE.CapsuleGeometry(0.155, 0.6, 4, 10)), fur, 0.2, 0.27, 0, 0, 0, -0.72);
  // 머리 — 깍은 얼골쉬 + 어두운 주돌 + 작은 귀 2 + 눈 2 + 앞가마
  const head = new THREE.Group(); head.position.set(0.45, 0.64, 0); neck.add(head); rig.head = head;
  addMesh(head, G(new THREE.CapsuleGeometry(0.105, 0.22, 4, 10)), fur, 0.1, -0.04, 0, 0, 0, Math.PI / 2 + 0.52);
  addMesh(head, G(new THREE.SphereGeometry(0.085, 10, 8)), furDark, 0.24, -0.13, 0).scale.set(1.15, 0.95, 0.9);
  for (const s of [-1, 1]) {
    addMesh(head, G(new THREE.ConeGeometry(0.032, 0.11, 6)), fur, -0.02, 0.1, s * 0.065, 0.2, 0, 0.12);
    addMesh(head, G(new THREE.SphereGeometry(0.022, 6, 6)), dark, 0.08, 0.0, s * 0.092);
  }
  addMesh(head, G(bevelBoxGeo(0.12, 0.07, 0.11, 0.02)), dark, 0.0, 0.105, 0, 0, 0, -0.3);
  // 갈기 — 목등선을 따라 어두운 갈기 다발 6 +
  for (let i = 0; i < 6; i++) {
    const t = 0.04 + i * 0.1;
    addMesh(proc, G(bevelBoxGeo(0.09, 0.2, 0.22, 0.02)), dark, 0.72 + 0.66 * t - 0.085, 1.38 + 0.75 * t + 0.095, 0, 0, 0, -0.72);
  }
  // 꼬리 — 둔부 뒤로 흘러내리는 두 갈래 갈기
  const tail = new THREE.Group(); tail.position.set(-0.98, 1.4, 0); proc.add(tail); rig.tail = tail;
  addMesh(tail, G(new THREE.CapsuleGeometry(0.07, 0.68, 4, 8)), dark, -0.08, -0.34, 0, 0, 0, 0.28);
  addMesh(tail, G(new THREE.CapsuleGeometry(0.05, 0.34, 4, 8)), dark, -0.2, -0.76, 0, 0, 0, 0.12);
  // 다리 4개 — 어깨/둔부 상단 → 무릎 → 아랫다리 → 발굽
  for (const [lx, lz] of [[0.54, 0.19], [0.54, -0.19], [-0.58, 0.19], [-0.58, -0.19]]) {
    const leg = new THREE.Group(); leg.position.set(lx, 1.02, lz); proc.add(leg); rig.legs.push(leg);
    addMesh(leg, G(new THREE.CapsuleGeometry(0.082, 0.38, 4, 8)), fur, 0, -0.28, 0);
    addMesh(leg, G(new THREE.SphereGeometry(0.075, 8, 6)), fur, 0, -0.5, 0.01);
    addMesh(leg, G(new THREE.CapsuleGeometry(0.058, 0.34, 4, 8)), furDark, 0, -0.68, 0);
    addMesh(leg, G(new THREE.CylinderGeometry(0.07, 0.085, 0.12, 8)), dark, 0, -0.93, 0);
  }
  // 안장 — 붉은 안장포 · 가죽 안석 · 등쟐 2 · 배부자리
  addMesh(proc, G(bevelBoxGeo(0.58, 0.04, 0.7, 0.02)), cloth, -0.02, 1.52, 0);
  for (const s of [-1, 1]) addMesh(proc, G(bevelBoxGeo(0.44, 0.2, 0.035, 0.012)), cloth, -0.02, 1.42, s * 0.38, 0, 0, 0);
  addMesh(proc, G(bevelBoxGeo(0.46, 0.07, 0.4, 0.03)), leather, -0.02, 1.57, 0);
  addMesh(proc, G(bevelBoxGeo(0.08, 0.13, 0.36, 0.03)), leather, 0.22, 1.65, 0, 0, 0, -0.22);
  addMesh(proc, G(bevelBoxGeo(0.08, 0.12, 0.34, 0.03)), leather, -0.26, 1.65, 0, 0, 0, 0.26);
  for (const s of [-1, 1]) {
    addMesh(proc, G(bevelBoxGeo(0.035, 0.5, 0.03, 0.01)), leather, 0.02, 1.26, s * 0.45, 0, 0, 0);
    addMesh(proc, G(new THREE.TorusGeometry(0.075, 0.016, 6, 12)), brass, 0.02, 0.98, s * 0.46, 0, 0, 0);
  }
  // 고삐굴레 · 고삐 (머리 → 안장) — 말 몸에 속하므로 proc 에 넣는다
  addMesh(proc, G(new THREE.TorusGeometry(0.095, 0.014, 6, 12)), leather, 1.28, 1.92, 0, 0, 0, Math.PI / 2 + 0.5);
  addMesh(proc, G(cylGeo(0.012, 0.012, 1.5, 5)), leather, 0.7, 1.77, 0.1, 0.12, 0, -1.02);
  // 말뚝 + 밧줄 — GLB 로 교체해도 고삐 말뚝 자리는 남긴다(root 직속 · 메시 2개 유지: 말뚝 + 고삐 밧줄)
  addMesh(root, G(cylGeo(0.07, 0.09, 1.5, 7)), ctx.M.beam, 0.45, 0.74, 0.86, 0, 0, 0.06);
  // 고삐 밧줄 — 말뚝 꼭대기(0.405, 1.489, 0.86) → 목 아래·코밑(1.12, 1.40, -0.02) 한 가닥 처진 곡선.
  //   기존 직선(0.78, 1.55, 0.55)은 말 몸통을 대각선으로 가로질러 보였다(2026-12-26 고삐 보정).
  //   곡선은 목 뒤·턱 밑으로만 지나 몸통(z ±0.45)과 겹치지 않는다.
  {
    const postTop = new THREE.Vector3(0.405, 1.489, 0.86);
    const chin = new THREE.Vector3(1.12, 1.40, -0.02);
    const ropeMid = postTop.clone().add(chin).multiplyScalar(0.5); ropeMid.y -= 0.14;
    const ropeCtrl = ropeMid.clone().multiplyScalar(2).sub(postTop.clone().add(chin).multiplyScalar(0.5));
    const ropeCurve = new THREE.QuadraticBezierCurve3(postTop, ropeCtrl, chin);
    const rope = addMesh(root, G(new THREE.TubeGeometry(ropeCurve, 16, 0.018, 5, false)), ctx.M.rope, 0, 0, 0);
    rope.name = 'horseLeadRope';
    rope.userData.rope = { post: postTop.toArray(), chin: chin.toArray(), ctrl: ropeCtrl.toArray() };
  }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  ctx.scene.add(root);
  ctx.horse = rig;
  return rig;
}

/** 붉은 깃발·망토 정점 파도 업데이트 */
function updateClothWave(cloths, time) {
  for (let c = 0; c < cloths.length; c++) {
    const m = cloths[c];
    const w = m.userData.wave;
    if (!w) continue;
    const pos = m.geometry.attributes.position;
    const base = w.base;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1];
      const f = clamp(bx / 1.7, 0, 1);
      const wave = Math.sin(time * w.speed + bx * w.freq + by * 1.8) * w.amp * (0.15 + f) + Math.sin(time * w.speed * 1.7 + by * 4.1) * w.amp * 0.35 * f;
      pos.setXYZ(i, bx, by + Math.sin(time * w.speed * 0.8 + bx * 3.1) * 0.05 * f, base[i * 3 + 2] + wave);
    }
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }
}
/* ═══════════════════════════════════════════════════════════════════════════
   보스 등장씬 앰비언트 FX — 먼지 + 불티 (인트로 중에만 보인다)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildIntroFx(ctx) {
  const group = new THREE.Group();
  group.name = 'BossIntroFx';
  const baseY = getTerrainHeight(115.5, 1.0);
  // 처마와 안뜰 사이에 피어오르는 먼지 (style 1 — 넓게 퍼지는 부드러운 퍼프)
  const dustGeo = ctx.track(makeMoteGeometry(70, 0.35, 2.2, 0.5, 1.1, 0x1a057));
  const dustMat = makeMoteMaterial(ctx, { span: 3.2, size: 1, opacity: 0.0, colA: 0xd9b48c, colB: 0x6f5c4a, style: 1 });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.position.set(114.6, baseY + 0.25, 1.2);
  dust.frustumCulled = false; dust.renderOrder = 5;
  group.add(dust);
  // 아치 → 보스 자리 사이를 타고 오르는 붉은-황금 불티
  const emberGeo = ctx.track(makeMoteGeometry(96, 0.25, 1.6, 0.022, 0.055, 0x1a0e5));
  const emberMat = makeMoteMaterial(ctx, { span: 3.4, size: 1, opacity: 0.0, colA: 0xffd27a, colB: 0xff5a1e, style: 0 });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.position.set(114.9, baseY + 0.4, 1.0);
  embers.frustumCulled = false; embers.renderOrder = 6;
  group.add(embers);
  group.visible = false;
  ctx.scene.add(group);
  ctx.introFx = { group, mats: [dustMat, emberMat], base: [0.42, 0.95] };
}

/* ═══════════════════════════════════════════════════════════════════════════
   몬스터 절차 모델 — 들쥐 · 잿빛 슬라임 · 어린 늑대 · 고블린 (둥근 절차 메시 · 각진 레고 금지)
   ═══════════════════════════════════════════════════════════════════════════ */
function buildCreatureMaterials(ctx) {
  const t = (m) => ctx.track(m);
  ctx.cm = {
    slime: t(new THREE.MeshStandardMaterial({ color: 0x8e9aa4, roughness: 0.2, metalness: 0.05, transparent: true, opacity: 0.8 })),
    slimeCore: t(new THREE.MeshStandardMaterial({ color: 0x3a444c, roughness: 0.5 })),
    eye: t(new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.3 })),
    mouse: t(new THREE.MeshStandardMaterial({ color: 0x75604c, roughness: 0.92 })),
    mouseBelly: t(new THREE.MeshStandardMaterial({ color: 0xa89274, roughness: 0.94 })),
    wolf: t(new THREE.MeshStandardMaterial({ color: 0x7a6b5c, roughness: 0.92 })),
    wolfDark: t(new THREE.MeshStandardMaterial({ color: 0x494039, roughness: 0.94 })),
    goblin: t(new THREE.MeshStandardMaterial({ color: 0x6f7c4c, roughness: 0.86 })),
    goblinCloth: t(new THREE.MeshStandardMaterial({ color: 0x5a4530, roughness: 0.95 })),
    goblinEye: t(new THREE.MeshStandardMaterial({ color: 0xd8b03a, emissive: 0xb07a10, emissiveIntensity: 0.9, roughness: 0.4 }))
  };
}

function makeSlime(ctx, g) {
  const cm = ctx.cm, G = (x) => ctx.track(x);
  const body = addMesh(g, G(new THREE.SphereGeometry(0.5, 16, 12)), cm.slime, 0, 0.44, 0);
  body.scale.set(1, 0.82, 1);
  const core = addMesh(g, G(new THREE.SphereGeometry(0.24, 12, 10)), cm.slimeCore, 0, 0.4, 0);
  for (const s of [-1, 1]) addMesh(g, G(new THREE.SphereGeometry(0.055, 8, 6)), cm.eye, s * 0.16, 0.52, 0.43);
  g.userData.idle = { body, core };
  return g.userData.idle;
}

function makeMouse(ctx, g) {
  const cm = ctx.cm, G = (x) => ctx.track(x);
  const body = addMesh(g, G(new THREE.CapsuleGeometry(0.09, 0.22, 4, 8)), cm.mouse, 0, 0.14, 0, 0, 0, Math.PI / 2);
  addMesh(g, G(new THREE.SphereGeometry(0.088, 10, 8)), cm.mouse, 0.2, 0.16, 0);
  addMesh(g, G(new THREE.ConeGeometry(0.045, 0.13, 8)), cm.mouseBelly, 0.3, 0.14, 0, 0, 0, -Math.PI / 2);
  for (const s of [-1, 1]) addMesh(g, G(new THREE.SphereGeometry(0.05, 8, 6)), cm.mouseBelly, 0.16, 0.25, s * 0.075);
  for (const [lx, lz] of [[0.12, 0.07], [0.12, -0.07], [-0.12, 0.07], [-0.12, -0.07]]) addMesh(g, G(new THREE.CapsuleGeometry(0.025, 0.05, 3, 6)), cm.mouse, lx, 0.045, lz);
  const tail = addMesh(g, G(new THREE.CapsuleGeometry(0.02, 0.26, 3, 6)), cm.mouseBelly, -0.32, 0.12, 0, 0, 0, 0.35);
  g.userData.idle = { body, tail };
  return g.userData.idle;
}

function makeWolf(ctx, g) {
  const cm = ctx.cm, G = (x) => ctx.track(x);
  const body = addMesh(g, G(new THREE.CapsuleGeometry(0.19, 0.5, 5, 10)), cm.wolf, 0, 0.54, 0, 0, 0, Math.PI / 2);
  addMesh(g, G(new THREE.SphereGeometry(0.215, 12, 10)), cm.wolf, 0.33, 0.57, 0);
  addMesh(g, G(new THREE.SphereGeometry(0.2, 12, 10)), cm.wolf, -0.32, 0.54, 0);
  addMesh(g, G(new THREE.CapsuleGeometry(0.12, 0.24, 4, 8)), cm.wolf, 0.46, 0.74, 0, 0, 0, -0.72);
  const head = new THREE.Group(); head.position.set(0.6, 0.86, 0); g.add(head);
  const skull = addMesh(head, G(new THREE.SphereGeometry(0.16, 12, 10)), cm.wolf, 0, 0, 0); skull.scale.set(1.08, 0.94, 0.95);
  addMesh(head, G(new THREE.CapsuleGeometry(0.075, 0.18, 4, 8)), cm.wolfDark, 0.18, -0.03, 0, 0, 0, Math.PI / 2 - 0.12);
  for (const s of [-1, 1]) {
    addMesh(head, G(new THREE.ConeGeometry(0.055, 0.15, 6)), cm.wolfDark, -0.02, 0.17, s * 0.095, s * 0.2, 0, 0.1);
    addMesh(head, G(new THREE.SphereGeometry(0.025, 6, 6)), cm.eye, 0.11, 0.04, s * 0.085);
  }
  for (const [lx, lz] of [[0.29, 0.14], [0.29, -0.14], [-0.3, 0.14], [-0.3, -0.14]]) {
    addMesh(g, G(new THREE.CapsuleGeometry(0.062, 0.3, 4, 8)), cm.wolf, lx, 0.27, lz);
  }
  const tail = addMesh(g, G(new THREE.CapsuleGeometry(0.062, 0.36, 4, 8)), cm.wolfDark, -0.56, 0.6, 0, 0, 0, 0.95);
  g.userData.idle = { body, head, tail };
  return g.userData.idle;
}

function makeGoblin(ctx, g) {
  const cm = ctx.cm, G = (x) => ctx.track(x);
  for (const s of [-1, 1]) addMesh(g, G(new THREE.CapsuleGeometry(0.07, 0.22, 4, 8)), cm.goblin, 0, 0.25, s * 0.11);
  const torso = addMesh(g, G(new THREE.CapsuleGeometry(0.165, 0.26, 4, 10)), cm.goblin, 0.02, 0.68, 0, 0, 0, 0.18);
  void torso;
  addMesh(g, G(bevelBoxGeo(0.3, 0.3, 0.27, 0.05)), cm.goblinCloth, 0.07, 0.76, 0, 0, 0, 0.18);
  const head = new THREE.Group(); head.position.set(0.13, 1.04, 0); g.add(head);
  const skull = addMesh(head, G(new THREE.SphereGeometry(0.165, 12, 10)), cm.goblin, 0, 0, 0); skull.scale.set(1.05, 0.95, 1.0);
  for (const s of [-1, 1]) {
    addMesh(head, G(new THREE.ConeGeometry(0.05, 0.28, 6)), cm.goblin, -0.02, 0.05, s * 0.24, s * 1.25, 0, 0);
    addMesh(head, G(new THREE.SphereGeometry(0.026, 6, 6)), cm.goblinEye, 0.13, 0.02, s * 0.075);
  }
  addMesh(head, G(new THREE.ConeGeometry(0.035, 0.14, 6)), cm.goblin, 0.17, -0.02, 0, 0, 0, -Math.PI / 2);
  const armR = new THREE.Group(); armR.position.set(0.08, 0.86, -0.2); g.add(armR);
  addMesh(armR, G(new THREE.CapsuleGeometry(0.055, 0.24, 4, 8)), cm.goblin, 0.04, -0.14, -0.03, 0, 0, 0.35);
  addMesh(armR, G(bevelBoxGeo(0.06, 0.44, 0.025, 0.012)), ctx.M.steel, 0.12, -0.36, -0.06, 0, 0, 0.5);
  addMesh(g, G(new THREE.CapsuleGeometry(0.055, 0.24, 4, 8)), cm.goblin, 0.08, 0.7, 0.2, 0, 0, 0.5);
  g.userData.idle = { head, armR };
  return g.userData.idle;
}

function buildCreatures(ctx, parent, types) {
  buildCreatureMaterials(ctx);
  const list = [];
  for (const sp of SPAWNS.monsters) {
    if (!types.includes(sp.type)) continue;
    const g = new THREE.Group(); g.name = 'creature:' + sp.id;
    const y = getTerrainHeight(sp.x, sp.z);
    g.position.set(sp.x, y, sp.z);
    g.rotation.y = Math.atan2(pathCenterZ(sp.x) - sp.z, 3.0);  // 길 쪽을 바라보게
    // 절차 메쉬는 proc 그룹에 담아 두고(폴백), HF SF3D .glb 가 로드되면 숨긴다.
    const proc = new THREE.Group(); proc.name = 'proc:' + sp.id; g.add(proc);
    let rig = null;
    if (sp.type === 'field_mouse') rig = makeMouse(ctx, proc);
    else if (sp.type === 'ash_slime') rig = makeSlime(ctx, proc);
    else if (sp.type === 'young_wolf') rig = makeWolf(ctx, proc);
    else if (sp.type === 'goblin') rig = makeGoblin(ctx, proc);
    proc.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    parent.add(g);
    list.push({ id: sp.id, type: sp.type, label: sp.label, root: g, proc, rig, glb: null, x: sp.x, z: sp.z, y, baseYaw: g.rotation.y, phase: sp.x * 0.7 + sp.z * 1.3 });
  }
  ctx.creatures = (ctx.creatures || []).concat(list);
  return list;
}

function updateCreature(c, time) {
  const r = c.rig;
  if (!r) return;
  const t = time + c.phase;
  if (c.type === 'ash_slime') {
    const w = Math.sin(t * 2.1);
    if (r.body) { r.body.scale.set(1 - 0.05 * w, 0.82 + 0.1 * w, 1 - 0.05 * w); r.body.position.y = 0.44 + 0.01 * w; }
    if (r.core) r.core.position.y = 0.4 + 0.03 * w;
    c.root.position.y = c.y + Math.max(0, Math.sin(t * 2.1)) * 0.05;
  } else if (c.type === 'field_mouse') {
    c.root.rotation.y = c.baseYaw + 0.3 * Math.sin(t * 0.8);
    if (r.tail) r.tail.rotation.z = 0.3 + 0.35 * Math.sin(t * 5.5);
    c.root.position.y = c.y + Math.max(0, Math.sin(t * 6.5)) * 0.015;
  } else if (c.type === 'young_wolf') {
    if (r.head) { r.head.rotation.y = 0.22 * Math.sin(t * 0.7); r.head.rotation.x = 0.06 * Math.sin(t * 1.1); }
    if (r.tail) r.tail.rotation.z = 0.95 + 0.32 * Math.sin(t * 3.1);
    c.root.rotation.y = c.baseYaw + 0.12 * Math.sin(t * 0.45);
  } else if (c.type === 'goblin') {
    c.root.rotation.y = c.baseYaw + 0.2 * Math.sin(t * 0.6);
    if (r.armR) r.armR.rotation.x = 0.16 * Math.sin(t * 1.5);
    if (r.head) r.head.rotation.y = 0.25 * Math.sin(t * 0.9);
    c.root.position.y = c.y + 0.012 * Math.abs(Math.sin(t * 2.4));
  }
  // HF SF3D .glb 몹 — 정적 메쉬라 호흡·기울임만 살짝 얹는다(루트 yaw·bob 은 위 분기가 그대로 구동)
  if (r.glb) {
    r.glb.rotation.x = 0.02 * Math.sin(t * 1.3);
    r.glb.rotation.z = 0.015 * Math.sin(t * 0.9 + 0.6);
  }
}

/** 관목·바위·개울가 통나무·물가 바위 — 초원과 숲 바닥 산포 */
function buildBushesAndRocks(ctx, meadow, pine) {
  const rng = mulberry32(0xb05c);
  const scatter = (group, cx, cz, rx, rz, n, name) => {
    const cardGeo = ctx.track((() => {
      const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.42, 0);
      const g2 = g1.clone(); g2.rotateY(Math.PI / 3);
      const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
      return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]);
    })());
    void cardGeo;
  };
  void scatter;
  // 관목 (잎 카드 십자) — 1·2구역
  const cardGeo = ctx.track((() => {
    const g1 = new THREE.PlaneGeometry(1, 1); g1.translate(0, 0.42, 0);
    const g2 = g1.clone(); g2.rotateY(Math.PI / 3);
    const g3 = g1.clone(); g3.rotateY(-Math.PI / 3);
    return mergeGeos([g1.toNonIndexed(), g2.toNonIndexed(), g3.toNonIndexed()]);
  })());
  const bushLeafMat = ctx.track(new THREE.MeshStandardMaterial({ map: ctx.T.leafClump, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.92, metalness: 0, color: 0xffffff }));
  bushLeafMat.name = 'bushLeaf';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const bushes = new THREE.InstancedMesh(cardGeo, bushLeafMat, 90);
  bushes.name = 'Bushes';
  let bi = 0, guard = 0;
  while (bi < 90 && guard++ < 2400) {
    const x = 4 + rng() * 92;
    const z = pathCenterZ(x) + (rng() * 2 - 1) * 26;
    if (distToPath(x, z) < 1.9) continue;
    if (distToStream(x, z) < 2.6) continue;
    if (Math.hypot(x - TERRAIN.camp.x, z - TERRAIN.camp.z) < 5.2) continue;
    if (x > 92) continue;
    // 가까이 큰 소나무가 서 있는 자리는 피한다
    let nearTree = false;
    for (const tr of LAYOUT.trees) if (Math.hypot(x - tr.x, z - tr.z) < 1.4) { nearTree = true; break; }
    if (nearTree) continue;
    const sc = (0.9 + rng() * 1.0) * (x > 46 ? 0.86 : 1);
    _e.set(0, rng() * TAU, 0); _q.setFromEuler(_e);
    _p.set(x, getTerrainHeight(x, z), z); _s.set(sc, sc * (0.8 + rng() * 0.3), sc);
    _m.compose(_p, _q, _s); bushes.setMatrixAt(bi, _m);
    const tone = (0.7 + rng() * 0.4) * (x > 46 ? 0.76 : 1);
    _c.setRGB(tone, tone * (0.95 + rng() * 0.1), tone * 0.8);
    bushes.setColorAt(bi, _c);
    bi++;
  }
  bushes.count = bi; bushes.castShadow = true; bushes.receiveShadow = true; bushes.frustumCulled = false;
  bushes.instanceMatrix.needsUpdate = true; if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  ctx.scene.add(bushes); ctx.bushes = bushes;

  // 바위 — 다크엔진 절단면 바위 풀(createFracturedRockPool 20종 · Triplanar 지층 + 윗면 이끼) · 1구역 개울둑/초원 + 2구역 언덕
  //   (기존 DodecahedronGeometry 감자/거북이 돌 InstancedMesh 교체 — flushPoolRocks 가 NatureRocks 로 조립)
  let ri = 0; guard = 0;
  // 개울둑 강돌 명시 배치
  const explicit = [[23.2, 2.2, 1.0], [27.9, 2.9, 0.8], [22.6, -3.4, 1.2], [25.8, 6.6, 0.9], [28.6, -1.2, 0.7], [21.5, 6.8, 0.85], [30.8, 5.2, 1.05], [17.6, 5.4, 1.15], [13.4, 7.8, 0.8], [35.2, -1.6, 1.0], [38.6, 6.8, 0.9]];
  for (const [rx, rz, rs] of explicit) {
    if (ri >= 84) break;
    pushPoolRock(ctx, rx, rz, rs * 0.56, {
      y: getTerrainHeight(rx, rz) - rs * 0.05,
      yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.28, tiltZ: (rng() - 0.5) * 0.28,
      sx: 1.12, sy: 0.76, sz: 0.98, tag: 'meadow_stream'
    });
    ri++;
  }
  while (ri < 84 && guard++ < 1600) {
    const x = 5 + rng() * 96;
    const z = pathCenterZ(x) + (rng() * 2 - 1) * 24;
    if (distToPath(x, z) < 1.7) continue;
    if (distToStream(x, z) < 1.4) continue;
    if (Math.hypot(x - TERRAIN.camp.x, z - TERRAIN.camp.z) < 5.0) continue;
    if (x > 92) continue;
    const sc = 0.35 + rng() * 1.15;
    pushPoolRock(ctx, x, z, sc * 0.56, {
      yaw: rng() * TAU, tiltX: (rng() - 0.5) * 0.24, tiltZ: (rng() - 0.5) * 0.24,
      sx: 0.92 + rng() * 0.42, sy: 0.62 + rng() * 0.34, sz: 0.9 + rng() * 0.4, tag: 'meadow'
    });
    ri++;
  }
  ctx.nature.rockCounts = Object.assign({ meadow: ri }, ctx.nature.rockCounts);
  void meadow; void pine;
}

/* ═══════════════════════════════════════════════════════════════════════════
   1구역 · 초원 입구 — 개울가 통나무·들꽃 초원 · 들쥐·잿빛 슬라임
   ═══════════════════════════════════════════════════════════════════════════ */
function buildMeadow(ctx) {
  const M = ctx.M;
  const group = new THREE.Group();
  group.name = 'Meadow';
  // 개울가 통나무 2개(둥근 통나무 + 작은 가지) 와 버드나무 뿌리 느낌의 흙더미
  const b = createBatch(M);
  const rng = mulberry32(0x1eaf0);
  for (const [lx, lz, ry, len] of [[20.4, 1.0, 0.55, 2.6], [31.4, 6.9, -0.3, 2.1], [16.6, 6.4, 1.1, 1.9]]) {
    const gy = getTerrainHeight(lx, lz);
    const g = cylGeo(0.2, 0.23, len, 10);
    place(g, lx, gy + 0.2, lz, Math.PI / 2, ry, 0);
    b.add('log', g);
    // 단면(나이테 색) — 옅은 원판
    for (const s of [-1, 1]) {
      const cap = new THREE.CircleGeometry(0.195, 12);
      const m = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
      m.setPosition(lx + Math.cos(ry) * (len * 0.5) * s, gy + 0.2, lz - Math.sin(ry) * (len * 0.5) * s);
      b.add('hay', cap, m);
    }
    if (rng() < 0.8) {
      const br = cylGeo(0.04, 0.06, 0.7, 6);
      place(br, lx + 0.1, gy + 0.42, lz + 0.2, 0.5, ry + 0.7, 0.4);
      b.add('beam', br);
    }
  }
  // 개울 양쪽 버드나무 비슷한 어린 나무 한 그루씩 (연한 잎색은 별도 재질 없이 참나무 카드 사용)
  b.flush(group, { name: 'MeadowProps' });
  ctx.scene.add(group);
  ctx.meadow = group;
  buildBushesAndRocks(ctx, group, null);
  buildCreatures(ctx, group, ZONES.meadow.creatures);
  return group;
}


/* ═══════════════════════════════════════════════════════════════════════════
   2구역 · 소나무 숲 언덕 — 중간 모닥불 야영지(등불 안전지대 부활점) · 어린 늑대·고블린
   ═══════════════════════════════════════════════════════════════════════════ */
function buildPineHill(ctx) {
  const M = ctx.M;
  const C = LAYOUT.camp;
  const gy = getTerrainHeight(C.x, C.z);
  const group = new THREE.Group();
  group.name = 'PineHillCamp';
  const b = createBatch(M);

  // ── 모닥불 돌팅 · 장작 ──
  const rng = mulberry32(0xca3f1);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng() * 0.2;
    const g = new THREE.DodecahedronGeometry(0.16 + rng() * 0.06, 0);
    place(g, C.x + Math.cos(a) * 0.62, gy + 0.1, C.z + Math.sin(a) * 0.62, rng(), rng() * TAU, rng());
    b.add('stoneDark', g);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.3;
    const g = cylGeo(0.08, 0.1, 1.05, 7);
    place(g, C.x + Math.cos(a) * 0.12, gy + 0.2, C.z + Math.sin(a) * 0.12, Math.PI / 2 - 0.35, a, 0);
    b.add('log', g);
  }
  addMesh(group, ctx.track(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 12)), M.ash, C.x, gy + 0.12, C.z);
  // ── 통나무 의자 3개 ──
  for (const [ang, dist, len] of [[0.5, 2.35, 2.0], [2.4, 2.25, 1.8], [4.3, 2.4, 2.1]]) {
    const bx = C.x + Math.cos(ang) * dist, bz = C.z + Math.sin(ang) * dist;
    const by = getTerrainHeight(bx, bz);
    const g = cylGeo(0.19, 0.21, len, 10);
    place(g, bx, by + 0.2, bz, Math.PI / 2, ang + Math.PI / 2, 0);
    b.add('log', g);
  }
  // ── 수레(바퀴 2개·짐칸·채) — 65.4,-5.8 ──
  {
    const cx = 65.4, cz = -5.8, cy = getTerrainHeight(cx, cz), ry = 0.62;
    const F = mM(cx, cy, cz, 0, ry, 0);
    const add = (key, geo, x, y, z, rx = 0, ryy = 0, rz = 0) => { geo.applyMatrix4(mM(x, y, z, rx, ryy, rz)); geo.applyMatrix4(F); b.add(key, geo); };
    add('timberDark', bevelBoxGeo(2.0, 0.12, 1.05, 0.02), 0, 0.82, 0);
    for (const s of [-1, 1]) add('timber', bevelBoxGeo(2.0, 0.34, 0.08, 0.02), 0, 1.02, s * 0.52);
    add('timber', bevelBoxGeo(0.08, 0.34, 1.05, 0.02), -0.98, 1.02, 0);
    for (const s of [-1, 1]) {
      const wheel = new THREE.TorusGeometry(0.42, 0.06, 8, 18);
      add('beam', wheel, 0.15, 0.44, s * 0.62, 0, Math.PI / 2, 0);
      for (let k = 0; k < 4; k++) add('beam', bevelBoxGeo(0.06, 0.78, 0.05, 0.01), 0.15, 0.44, s * 0.62, (k / 4) * Math.PI, Math.PI / 2, 0);
      add('beam', cylGeo(0.05, 0.06, 1.9, 6), 1.55, 0.62, s * 0.36, 0, 0, 0.22);
    }
    add('beam', cylGeo(0.055, 0.055, 1.34, 6), 0.15, 0.44, 0, Math.PI / 2, 0, 0);
    // 수레 안 짐(자루·상자)
    add('timber', bevelBoxGeo(0.6, 0.42, 0.55, 0.03), -0.45, 1.1, 0.1);
    add('timberDark', bevelBoxGeo(0.5, 0.36, 0.5, 0.03), -0.4, 1.5, 0.05, 0, 0.4, 0);
  }
  // ── 통 2 · 상자 3 · 자루 ──
  const props = [[66.9, -4.2, 0.42, 0.9], [66.3, -3.7, 0.36, 0.78], [64.3, -4.6, 0.5, 0.5], [63.9, -3.9, 0.42, 0.42], [67.6, -5.4, 0.46, 0.46]];
  for (let i = 0; i < props.length; i++) {
    const [px, pz, r, h] = props[i];
    const py = getTerrainHeight(px, pz);
    if (i < 2) {
      const g = cylGeo(r * 0.86, r, h, 12);
      place(g, px, py + h / 2, pz);
      b.add('timberDark', g);
      for (const yy of [0.25, 0.72]) { const band = new THREE.TorusGeometry(r * 0.93, 0.025, 6, 14); place(band, px, py + h * yy, pz, Math.PI / 2, 0, 0); b.add('iron', band); }
    } else if (i < 4) {
      const g = bevelBoxGeo(r * 2, h, r * 2, 0.03);
      place(g, px, py + h / 2, pz, 0, rng() * 1.2, 0);
      b.add(i % 2 ? 'timber' : 'timberDark', g);
    } else {
      const g = new THREE.SphereGeometry(0.32, 10, 8);
      place(g, px, py + 0.28, pz);
      const m = new THREE.Matrix4().makeScale(1, 1.15, 0.92);
      g.applyMatrix4(m);
      b.add('hay', g);
    }
  }
  // ── 등불 기둥 (70.6,-5.2) — 안전지대 표식 ──
  {
    const lx = 70.6, lz = -5.2, ly = getTerrainHeight(lx, lz);
    b.add('beam', place(cylGeo(0.07, 0.1, 3.1, 8), lx, ly + 1.55, lz));
    b.add('beam', place(bevelBoxGeo(0.9, 0.08, 0.09, 0.02), lx - 0.4, ly + 3.02, lz));
    b.add('iron', place(bevelBoxGeo(0.22, 0.3, 0.22, 0.02), lx - 0.82, ly + 2.78, lz));
  }
  b.flush(group, { name: 'Camp' });

  // 등불 유리(발광) + 점광 + 글로우
  const lanternMat = ctx.track(new THREE.MeshStandardMaterial({ color: 0x3a2a14, emissive: 0xffb45c, emissiveIntensity: 2.1, roughness: 0.5 }));
  lanternMat.name = 'campLanternGlow';
  const lantern = addMesh(group, ctx.track(new THREE.BoxGeometry(0.15, 0.2, 0.15)), lanternMat, 70.6 - 0.82, getTerrainHeight(70.6, -5.2) + 2.78, -5.2);
  lantern.name = 'CampLantern';
  const lgMat = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xffb45c, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  const lg = new THREE.Sprite(lgMat); lg.position.set(70.6 - 0.9, getTerrainHeight(70.6, -5.2) + 2.78, -5.2); lg.scale.set(1.7, 1.7, 1); group.add(lg);
  const lpl = new THREE.PointLight(0xffb060, 2.8, 11, 1.9); lpl.position.set(70.6 - 0.9, getTerrainHeight(70.6, -5.2) + 2.7, -5.2);
  ctx.scene.add(lpl); ctx.lights.push({ light: lpl, base: 2.8, speed: 4.6, phase: 2.1, flicker: 0.1 });

  // 모닥불 3겹 GLSL 화염 + 불티 + 연기 + 점광
  addFlameStack(ctx, group, C.x, gy + 0.14, C.z, 0.86, { seed: 7.4, intensity: 1.0 });
  addEmbers(ctx, group, C.x, gy + 0.25, C.z, { count: 70, rMin: 0.05, rMax: 0.34, sMin: 0.022, sMax: 0.05, span: 2.4, seed: 731, opacity: 1 });
  addSmoke(ctx, group, C.x, gy + 1.5, C.z, { count: 22, span: 4.6, opacity: 0.15, seed: 733 });
  const fpl = new THREE.PointLight(0xff8a3a, 4.6, 15, 1.9); fpl.position.set(C.x, gy + 1.4, C.z);
  ctx.scene.add(fpl); ctx.lights.push({ light: fpl, base: 4.6, speed: 7.4, phase: 0.7, flicker: 0.22 });
  const fglow = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0xff9a4a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  const fgs = new THREE.Sprite(fglow); fgs.position.set(C.x, gy + 0.7, C.z); fgs.scale.set(3.2, 3.2, 1); group.add(fgs);

  // 안전지대 표식 링 — 모닥불 둘레 은은한 앤틱골드(등불 안전지대 부활점)
  const ringMat = ctx.track(new THREE.MeshBasicMaterial({ color: 0xe0b46a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  ringMat.name = 'safeRing';
  const ring = new THREE.Mesh(ctx.track(new THREE.RingGeometry(2.9, 3.06, 56)), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.set(C.x, gy + 0.09, C.z); ring.name = 'SafeZoneRing'; ring.renderOrder = 3;
  group.add(ring);
  ctx.safeRing = ringMat;

  ctx.scene.add(group);
  ctx.pinehill = group;
  buildCreatures(ctx, group, ZONES.pinehill.creatures);
  return group;
}


/* ═══════════════════════════════════════════════════════════════════════════
   드랍 시스템 — 은은한 빛기둥(희귀=가는 사파이어 실빛 · 전설/유니크/유품 재료=앤틱골드)
   · 일반/고급은 빛기둥 없음(깔끔) · pickupDrop 즉시 메쉬·빛기둥·바닥 링·그림자 플래그·지오/재질 100% 제거·dispose → 잔그림자 0
   ═══════════════════════════════════════════════════════════════════════════ */
const DROP_BEAM_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const DROP_BEAM_FRAG = `uniform vec3 uColor; uniform float uOpacity, uTime, uSeed; varying vec2 vUv;
void main(){
  float y = vUv.y;
  float fade = smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.30, 1.0, y));
  float streak = 0.8 + 0.2 * sin(vUv.x * 18.85 + uTime * 0.7 + uSeed) * sin(y * 9.0 - uTime * 0.9 + uSeed);
  float pulse = 0.86 + 0.14 * sin(uTime * 1.7 + uSeed);
  gl_FragColor = vec4(uColor * (0.9 + 0.14 * streak), uOpacity * fade * pulse * mix(0.72, 1.0, streak));
}`;

function buildDropsSystem(ctx) {
  const group = new THREE.Group();
  group.name = 'Drops';
  ctx.scene.add(group);
  ctx.dropsGroup = group;
  ctx.drops = new Map();
  ctx.dropStats = { spawned: 0, pickedUp: 0, disposedGeos: 0, disposedMats: 0, active: 0 };
  ctx.dropSeq = 0;
  return group;
}

/** 드랍 아이템 메쉬(종류별 절차 모델) + 받침 돌 — 모든 지오/재질은 드랍 소유(획득 시 dispose) */
function buildDropItem(ctx, def, rec) {
  const rar = RARITY[def.rarity];
  const mk = (params, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mat = new THREE.MeshStandardMaterial(params);
    mat.name = 'dropMat';
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; m.receiveShadow = false;
    rec.mats.push(mat); rec.geos.push(geo); rec.group.add(m);
    return m;
  };
  // 받침 돌
  mk({ color: 0x6f6a60, roughness: 0.94 }, new THREE.CylinderGeometry(0.24, 0.3, 0.07, 12), 0, 0.035, 0);
  switch (def.kind) {
    case 'coins':
      for (const [x, z, ry] of [[-0.06, 0.04, 0.2], [0.07, -0.03, 1.1], [0.0, 0.08, 2.0]]) mk({ color: 0xb08a3c, metalness: 0.82, roughness: 0.36 }, new THREE.CylinderGeometry(0.075, 0.075, 0.024, 12), x, 0.085 + (x === 0 ? 0.024 : 0), z, 0, ry, 0);
      break;
    case 'roll':
      mk({ color: 0x9a6a3e, roughness: 0.88 }, new THREE.CylinderGeometry(0.085, 0.085, 0.36, 10), 0, 0.16, 0, Math.PI / 2, 0.5, 0);
      mk({ color: 0x4f3a26, roughness: 0.9 }, new THREE.TorusGeometry(0.092, 0.022, 6, 14), 0, 0.16, 0, Math.PI / 2, 0.5, 0);
      break;
    case 'pouch': {
      const b = mk({ color: 0x8a6a3e, roughness: 0.9 }, new THREE.SphereGeometry(0.12, 12, 10), 0, 0.17, 0); b.scale.set(1, 1.1, 0.9);
      mk({ color: 0x5a4326, roughness: 0.9 }, new THREE.CylinderGeometry(0.045, 0.06, 0.07, 8), 0, 0.3, 0);
      mk({ color: 0xc9a45c, roughness: 0.5, metalness: 0.4 }, new THREE.TorusGeometry(0.05, 0.012, 6, 12), 0, 0.275, 0, Math.PI / 2, 0, 0);
      break;
    }
    case 'crystal': {
      const col = def.id === 'sapphire_sliver' ? 0x6fa0ff : (def.id === 'ash_slime_core' ? 0x9fb2bc : new THREE.Color(rar.color).getHex());
      const em = def.id === 'sapphire_sliver' ? 0x2a48d8 : (def.id === 'ash_slime_core' ? 0x445866 : 0x7a5a1a);
      const c = mk({ color: col, emissive: em, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.15 }, new THREE.OctahedronGeometry(0.15, 0), 0, 0.24, 0, 0.12, 0.5, 0.08); c.scale.set(0.85, 1.45, 0.85);
      mk({ color: 0x4a4640, roughness: 0.92 }, new THREE.DodecahedronGeometry(0.07, 0), 0.1, 0.1, 0.06);
      break;
    }
    case 'ring':
      mk({ color: 0xd2a655, metalness: 0.8, roughness: 0.32 }, new THREE.TorusGeometry(0.095, 0.028, 8, 18), 0, 0.135, 0, Math.PI / 2 + 0.25, 0, 0);
      mk({ color: 0x8fc6ff, emissive: 0x2a58c8, emissiveIntensity: 0.6, roughness: 0.2 }, new THREE.SphereGeometry(0.045, 10, 8), 0, 0.18, 0.07);
      break;
    case 'flag':
      mk({ color: 0x9a2a22, roughness: 0.92, side: THREE.DoubleSide }, bevelBoxGeo(0.36, 0.035, 0.26, 0.012), 0, 0.11, 0, 0, 0.4, 0.06);
      mk({ color: 0x4b3a28, roughness: 0.9 }, new THREE.CylinderGeometry(0.018, 0.018, 0.44, 6), 0.14, 0.24, 0, 0, 0, 0.35);
      break;
    case 'sword':
      mk({ color: 0xb6bcc4, metalness: 0.8, roughness: 0.28 }, bevelBoxGeo(0.075, 0.72, 0.024, 0.012), -0.04, 0.36, 0, 0, 0, 0.42);
      mk({ color: 0xd2a655, metalness: 0.75, roughness: 0.34 }, bevelBoxGeo(0.26, 0.045, 0.06, 0.018), 0.11, 0.06, 0, 0, 0, 0.42);
      mk({ color: 0x4f3a26, roughness: 0.9 }, new THREE.CylinderGeometry(0.028, 0.028, 0.2, 8), 0.2, 0.02, 0, 0, 0, 0.42 + Math.PI / 2);
      break;
    case 'relic': {
      mk({ color: 0x8a6a34, metalness: 0.7, roughness: 0.42 }, new THREE.CylinderGeometry(0.08, 0.1, 0.26, 10), 0, 0.2, 0);
      mk({ color: 0xd9b063, emissive: 0xffc060, emissiveIntensity: 1.6, roughness: 0.3 }, new THREE.SphereGeometry(0.07, 10, 8), 0, 0.22, 0);
      mk({ color: 0x8a6a34, metalness: 0.7, roughness: 0.42 }, new THREE.TorusGeometry(0.075, 0.018, 6, 12), 0, 0.36, 0);
      break;
    }
    default:
      mk({ color: new THREE.Color(rar.color).getHex(), roughness: 0.6 }, new THREE.SphereGeometry(0.11, 10, 8), 0, 0.15, 0);
  }
}

function spawnDrop(ctx, dropId, opts = {}) {
  const def = DROPS[dropId];
  if (!def) return null;
  const r = RARITY[def.rarity];
  const x = Number.isFinite(opts.x) ? opts.x : LAYOUT.dropsStage.x;
  const z = Number.isFinite(opts.z) ? opts.z : LAYOUT.dropsStage.z;
  const id = opts.id || (dropId + '#' + (++ctx.dropSeq));
  if (ctx.drops.has(id)) return ctx.drops.get(id).handle;
  const y = getTerrainHeight(x, z);
  const rec = {
    id, dropId, def, rarity: def.rarity, beam: r.beam, x, z, y, phase: x * 0.7 + z * 1.1,
    seed: (x * 13.7 + z * 7.3) % 6.28, group: new THREE.Group(), mats: [], geos: [], beamMesh: null, ringMesh: null, glowMesh: null
  };
  rec.group.name = 'drop:' + id;
  rec.group.position.set(x, y, z);
  buildDropItem(ctx, def, rec);
  if (r.beam !== 'none') {
    const bg = new THREE.CylinderGeometry(r.beamRadius * 1.18, r.beamRadius, r.beamHeight, 10, 1, true);
    bg.translate(0, r.beamHeight / 2, 0);
    const bm = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(r.beamColor) }, uOpacity: { value: r.beamOpacity }, uTime: { value: 0 }, uSeed: { value: rec.seed } },
      vertexShader: DROP_BEAM_VERT, fragmentShader: DROP_BEAM_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    bm.name = 'dropBeam';
    const beam = new THREE.Mesh(bg, bm);
    beam.name = 'beam'; beam.position.y = 0.04; beam.renderOrder = 4; beam.castShadow = false; beam.receiveShadow = false;
    rec.group.add(beam); rec.beamMesh = beam; rec.mats.push(bm); rec.geos.push(bg);
  }
  if (r.ringOpacity > 0) {
    const rg = new THREE.RingGeometry(0.40, 0.55, 36); rg.rotateX(-Math.PI / 2);
    const rm = new THREE.MeshBasicMaterial({ color: r.beamColor, transparent: true, opacity: r.ringOpacity * 1.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    rm.name = 'dropRing';
    const ring = new THREE.Mesh(rg, rm); ring.name = 'ring'; ring.position.y = 0.055; ring.renderOrder = 3; ring.castShadow = false; ring.receiveShadow = false;
    rec.group.add(ring); rec.ringMesh = ring; rec.mats.push(rm); rec.geos.push(rg);
    const gg = new THREE.PlaneGeometry(1.7, 1.7); gg.rotateX(-Math.PI / 2);
    const gm = new THREE.MeshBasicMaterial({ map: ctx.T.glow, color: r.beamColor, transparent: true, opacity: r.ringOpacity, blending: THREE.AdditiveBlending, depthWrite: false });
    gm.name = 'dropGlow';
    const glow = new THREE.Mesh(gg, gm); glow.name = 'glow'; glow.position.y = 0.05; glow.renderOrder = 2; glow.castShadow = false; glow.receiveShadow = false;
    rec.group.add(glow); rec.glowMesh = glow; rec.mats.push(gm); rec.geos.push(gg);
  }
  ctx.dropsGroup.add(rec.group);
  ctx.drops.set(id, rec);
  ctx.dropStats.spawned += 1; ctx.dropStats.active = ctx.drops.size;
  const handle = {
    ok: true, id, dropId, name: def.name, rarity: def.rarity, beam: rec.beam, beamColor: r.beamColor,
    beamRadius: r.beamRadius, beamHeight: r.beamHeight, beamOpacity: r.beamOpacity, x, z, y
  };
  rec.handle = handle;
  return handle;
}

/** 획득 — 메쉬·빛기둥·바닥 링·그림자 플래그 제거 + 지오/재질 100% dispose(잔그림자 0) */
function pickupDrop(ctx, id) {
  const rec = ctx.drops.get(id);
  if (!rec) return { ok: false, reason: 'not_found', id };
  const before = ctx.dropsGroup.children.length;
  let geoN = 0, matN = 0;
  rec.group.traverse((o) => {
    if (o.isMesh || o.isPoints || o.isSprite) {
      o.castShadow = false; o.receiveShadow = false; o.visible = false;
      if (o.geometry) { o.geometry.dispose(); geoN++; }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (m && typeof m.dispose === 'function') { m.dispose(); matN++; } }
    }
  });
  if (rec.group.parent) rec.group.parent.remove(rec.group);
  rec.group.clear();
  ctx.drops.delete(id);
  ctx.dropStats.pickedUp += 1; ctx.dropStats.active = ctx.drops.size;
  ctx.dropStats.disposedGeos += geoN; ctx.dropStats.disposedMats += matN;
  const after = ctx.dropsGroup.children.length;
  return {
    ok: true, id, dropId: rec.dropId, name: rec.def.name, rarity: rec.rarity, beam: rec.beam,
    disposedGeo: geoN, disposedMat: matN, sceneChildren: ctx.scene.children.length, dropsGroupChildren: after, groupDelta: after - before
  };
}

function listActiveDrops(ctx) {
  const out = [];
  if (!ctx.drops) return out;
  for (const rec of ctx.drops.values()) {
    out.push({ id: rec.id, dropId: rec.dropId, name: rec.def.name, rarity: rec.rarity, beam: rec.beam, beamColor: RARITY[rec.rarity].beamColor, hasBeamMesh: !!rec.beamMesh, hasRing: !!rec.ringMesh, x: rec.x, z: rec.z, y: rec.y });
  }
  return out;
}

function updateDrops(ctx, dt, time) {
  if (!ctx.drops) return;
  for (const rec of ctx.drops.values()) {
    if (rec.beamMesh) rec.beamMesh.material.uniforms.uTime.value = time;
    if (rec.ringMesh) rec.ringMesh.rotation.z = time * 0.55 + rec.phase;
    if (rec.glowMesh) rec.glowMesh.material.opacity = RARITY[rec.rarity].ringOpacity * (0.82 + 0.18 * Math.sin(time * 1.8 + rec.phase));
    rec.group.position.y = rec.y + Math.sin(time * 1.4 + rec.phase) * 0.012;
  }
}

function disposeDrops(ctx) {
  if (!ctx.drops) return;
  for (const id of Array.from(ctx.drops.keys())) { try { pickupDrop(ctx, id); } catch (e) { /* noop */ } }
  if (ctx.dropsGroup && ctx.dropsGroup.parent) ctx.dropsGroup.parent.remove(ctx.dropsGroup);
}


/* ═══════════════════════════════════════════════════════════════════════════
   마을 복귀 포탈 — archive/v93-legacy/src/town_portal_return.js 상태기계 재사용
   · town_v45 룬석 아치 + 푸른 소용돌이 + 앤틱골드 링 연출 · 진입 감지(walk-in) · onReturnToVillage 콜백
   ═══════════════════════════════════════════════════════════════════════════ */
function makeSwirlTexture(size = 128, seed = 9901) {
  const data = new Uint8Array(size * size * 4);
  const arms = 5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1, v = ((y + 0.5) / size) * 2 - 1;
      const r = Math.hypot(u, v), a = Math.atan2(v, u);
      const swirl = Math.sin(a * arms + r * 9.0 - 0.6);
      const rr = Math.max(0, 1 - r);
      let inten = Math.pow(rr, 1.6) * (0.55 + 0.45 * swirl);
      inten = clamp(inten + Math.pow(Math.max(0, 1 - r * 3.2), 2.2) * 0.8, 0, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round(lerp(90, 240, inten)); data[i + 1] = Math.round(lerp(140, 250, inten)); data[i + 2] = 255;
      data[i + 3] = Math.round(clamp(inten * 1.3, 0, 1) * 255);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

function buildPortalSystem(ctx) {
  const M = ctx.M;
  const PX = PORTAL.x, PZ = PORTAL.z, PY = getTerrainHeight(PX, PZ) + 0.03;
  const group = new THREE.Group();
  group.name = 'TownReturnPortal';
  group.position.set(PX, PY, PZ);
  group.rotation.y = PORTAL.ry;
  group.visible = false;
  const arch = new THREE.Group();
  group.add(arch);
  const A_R = 1.72, A_Y = 1.95;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.26;
    const bx = Math.cos(a) * A_R, by = A_Y + Math.sin(a) * A_R;
    const g = bevelBoxGeo(0.62, 0.5, 0.62, 0.04);
    place(g, bx, by, 0, 0, 0, a + Math.PI / 2);
    arch.add(new THREE.Mesh(ctx.track(g), M.stoneDark));
    const rb = bevelBoxGeo(0.54, 0.1, 0.66, 0.02);
    place(rb, bx, by, 0, 0, 0, a + Math.PI / 2);
    arch.add(new THREE.Mesh(ctx.track(rb), M.brass));
  }
  for (const sx of [-1, 1]) {
    const c = cylGeo(0.28, 0.38, 1.75, 12); place(c, sx * 1.95, 0.86, 0);
    arch.add(new THREE.Mesh(ctx.track(c), M.stoneDark));
    const r = bevelBoxGeo(0.26, 0.26, 0.26, 0.03); place(r, sx * 1.95, 1.05, 0.02);
    arch.add(new THREE.Mesh(ctx.track(r), M.brass));
  }
  arch.children.forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
  const swirlTex = ctx.track(makeSwirlTexture(128, 9901));
  const swirlMat = ctx.track(new THREE.MeshBasicMaterial({ map: swirlTex, color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  swirlMat.name = 'portalSwirl';
  const core = new THREE.Mesh(ctx.track(new THREE.PlaneGeometry(2.9, 2.9)), swirlMat);
  core.position.set(0, A_Y, 0.02); core.name = 'Portal_Swirl'; core.renderOrder = 4; group.add(core);
  const ringMatA = ctx.track(new THREE.MeshBasicMaterial({ color: 0x8fd4ff, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const vr1 = new THREE.Mesh(ctx.track(new THREE.TorusGeometry(A_R - 0.26, 0.055, 8, 44)), ringMatA); vr1.position.set(0, A_Y, 0.06); vr1.name = 'Portal_Ring1'; group.add(vr1);
  const ringMatB = ctx.track(new THREE.MeshBasicMaterial({ color: PORTAL.gold, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const vr2 = new THREE.Mesh(ctx.track(new THREE.TorusGeometry(A_R - 0.7, 0.045, 8, 38)), ringMatB); vr2.position.set(0, A_Y, 0.1); vr2.name = 'Portal_Ring2'; group.add(vr2);
  const beamMat = ctx.track(new THREE.MeshBasicMaterial({ color: 0x7fc8ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const beam = new THREE.Mesh(ctx.track(new THREE.CylinderGeometry(0.45, 0.82, 4.2, 28, 1, true)), beamMat); beam.position.set(0, 0.9, 0); beam.name = 'Portal_Beam'; group.add(beam);
  const runeMat = ctx.track(new THREE.MeshBasicMaterial({ map: swirlTex, color: 0x8fc4ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const floorRune = new THREE.Mesh(ctx.track(new THREE.PlaneGeometry(4.2, 4.2)), runeMat); floorRune.rotation.x = -Math.PI / 2; floorRune.position.set(0, 0.06, 0); floorRune.renderOrder = 3; floorRune.name = 'Portal_FloorRune'; group.add(floorRune);
  const glowMat = ctx.track(new THREE.SpriteMaterial({ map: ctx.T.glow, color: 0x7fc0ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const glow = new THREE.Sprite(glowMat); glow.position.set(0, A_Y, 0.3); glow.scale.set(4.4, 4.4, 1); glow.renderOrder = 5; group.add(glow);
  const light = new THREE.PointLight(0x5fa8ff, 0, 12, 1.8); light.position.set(0, 2.2, 0.9); light.name = 'PortalLight'; group.add(light);
  ctx.scene.add(group);
  const state = TownPortalReturn.createTownPortalReturnState();
  ctx.portal = {
    group, core, vr1, vr2, beam, floorRune, glow, light,
    mats: { swirlMat, ringMatA, ringMatB, beamMat, runeMat, glowMat },
    baseOp: { swirl: 0.78, ringA: 0.72, ringB: 0.62, beam: 0.22, rune: 0.42, glow: 0.34 },
    state, active: false, fade: 0, nowMs: 0, portalInfo: null, portalSeq: 0, encounterSeq: 0, lastReturn: null
  };
  return ctx.portal;
}

function portalTickNow(P, dt) { P.nowMs += Math.max(0, dt) * 1000; return P.nowMs; }

function hidePortalVisual(P) {
  P.active = false; P.fade = 0; P.portalInfo = null;
  P.group.visible = false;
  if (P.light) P.light.intensity = 0;
}

function handlePortalReturn(ctx, state, returnInfo) {
  const P = ctx.portal;
  P.state = state;
  hidePortalVisual(P);
  const payload = {
    via: returnInfo.via, portalId: returnInfo.portalId, atMs: returnInfo.atMs,
    remainingLootCount: returnInfo.remainingLootCount, to: 'village',
    transitionCount: state.transitionCount, source: 'town_portal_return'
  };
  P.lastReturn = payload;
  if (typeof ctx.onReturnToVillage === 'function') { try { ctx.onReturnToVillage(payload); } catch (e) { /* noop */ } }
  return payload;
}

/** 마을 복귀 포탈 열기 — town_portal_return.js: enterBossSlainLooting → openTownPortal (반경 2링 첫 후보 = 정확히 PORTAL.x,z) */
function openReturnPortal(ctx, opts = {}) {
  const P = ctx.portal;
  if (!P) return { ok: false, reason: 'no_portal_system' };
  let st = P.state;
  const explicitNow = Number.isFinite(opts.nowMs) ? opts.nowMs : null;
  if (explicitNow !== null && explicitNow < P.nowMs) return { ok: false, reason: 'invalid_now_ms' };
  const now = explicitNow !== null ? explicitNow : P.nowMs;
  if (explicitNow !== null) P.nowMs = explicitNow;
  if (st.phase === TownPortalReturn.PHASES.IDLE || st.phase === TownPortalReturn.PHASES.RETURN_TO_TOWN) {
    const enc = (opts.encounterId || PORTAL.encounterId) + (st.phase === TownPortalReturn.PHASES.RETURN_TO_TOWN ? '-' + (++P.encounterSeq) : '');
    const r = TownPortalReturn.enterBossSlainLooting(st, { encounterId: enc, characterPos: { x: PORTAL.approach.x, y: PORTAL.approach.z }, groundLoot: [], nowMs: now });
    if (!r.ok) return { ok: false, reason: r.reason, stage: 'enterBossSlainLooting' };
    st = r.state;
  }
  if (st.phase === TownPortalReturn.PHASES.BOSS_SLAIN_LOOTING && st.portal === null) {
    const pid = opts.portalId || (PORTAL.id + '-' + (++P.portalSeq));
    const r = TownPortalReturn.openTownPortal(st, {
      portalId: pid, characterPos: { x: PORTAL.approach.x, y: PORTAL.approach.z },
      entryRadius: opts.entryRadius || PORTAL.entryRadius, durationMs: opts.durationMs || PORTAL.durationMs, nowMs: now
    });
    if (!r.ok) return { ok: false, reason: r.reason, stage: 'openTownPortal' };
    P.state = r.state;
    P.portalInfo = r.portal;
    P.active = true; P.fade = 0; P.group.visible = true;
    return {
      ok: true, portalId: r.portal.portalId, portalPos: { x: r.portal.portalPos.x, z: r.portal.portalPos.y },
      entryRadius: r.portal.entryRadius, armed: r.portal.armed, color: 'blue', gold: PORTAL.gold, expiresAtMs: r.portal.expiresAtMs
    };
  }
  if (st.portal !== null) return { ok: true, duplicate: true, portalId: st.portal.portalId, portalPos: { x: st.portal.portalPos.x, z: st.portal.portalPos.y }, entryRadius: st.portal.entryRadius, armed: st.portal.armed };
  return { ok: false, reason: 'unexpected_phase', phase: st.phase };
}

function closeReturnPortal(ctx, opts = {}) {
  const P = ctx.portal;
  if (!P) return { ok: false, reason: 'no_portal_system' };
  const r = TownPortalReturn.closeTownPortal(P.state, { ...opts, nowMs: Number.isFinite(opts.nowMs) ? opts.nowMs : P.nowMs });
  if (r.ok) { P.state = r.state; hidePortalVisual(P); }
  return r.ok ? { ok: true, phase: P.state.phase, portalId: opts.portalId || null } : { ok: false, reason: r.reason };
}

/** 캐릭터 이동 — 진입 감지(walk-in). 포탈 반경 안에 들어가면 RETURN_TO_TOWN → onReturnToVillage */
function setCharacterPosition(ctx, x, z, opts = {}) {
  const P = ctx.portal;
  if (!P) return { ok: false, reason: 'no_portal_system' };
  if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, reason: 'invalid_character_pos' };
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : P.nowMs;
  if (Number.isFinite(opts.nowMs)) P.nowMs = Math.max(P.nowMs, opts.nowMs);
  const r = TownPortalReturn.moveCharacter(P.state, { characterPos: { x, y: z }, nowMs });
  if (!r.ok) return { ok: false, reason: r.reason };
  let returned = null;
  if (r.state.phase === TownPortalReturn.PHASES.RETURN_TO_TOWN) returned = handlePortalReturn(ctx, r.state, r.state.returnInfo);
  else {
    P.state = r.state;
    if (r.portalExpired) hidePortalVisual(P);
  }
  return { ok: true, phase: P.state.phase, portalExpired: !!r.portalExpired, returned, portalActive: P.active };
}

/** 명시적 포탈 진입(버튼/상호작용) — 포탈 중심 좌표로 enterTownPortal */
function enterReturnPortal(ctx, opts = {}) {
  const P = ctx.portal;
  if (!P) return { ok: false, reason: 'no_portal_system' };
  const st = P.state;
  if (st.phase === TownPortalReturn.PHASES.RETURN_TO_TOWN) {
    return { ok: true, duplicate: true, returned: P.lastReturn };
  }
  if (st.phase !== TownPortalReturn.PHASES.BOSS_SLAIN_LOOTING || st.portal === null) return { ok: false, reason: 'no_portal' };
  const pos = { x: st.portal.portalPos.x, y: st.portal.portalPos.y };
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : P.nowMs;
  if (Number.isFinite(opts.nowMs)) P.nowMs = Math.max(P.nowMs, opts.nowMs);
  const r = TownPortalReturn.enterTownPortal(st, { characterPos: pos, nowMs });
  if (r.ok) return { ok: true, returned: handlePortalReturn(ctx, r.state, r.returnInfo) };
  if (r.reason === 'portal_expired') { P.state = r.state; hidePortalVisual(P); }
  return { ok: false, reason: r.reason };
}

function getPortalState(ctx) {
  const P = ctx.portal;
  if (!P) return { active: false, reason: 'no_portal_system' };
  const status = TownPortalReturn.getPortalStatus(P.state, P.nowMs);
  return {
    active: !!(P.active && P.group.visible),
    phase: P.state.phase,
    portalId: status.portalId || null,
    portalPos: status.portalPos ? { x: status.portalPos.x, z: status.portalPos.y } : null,
    entryRadius: status.entryRadius || null,
    color: status.color || 'blue', gold: PORTAL.gold,
    armed: !!status.armed, remainingMs: status.remainingMs || 0,
    transitionCount: P.state.transitionCount,
    lastReturn: P.lastReturn,
    source: 'town_portal_return'
  };
}

function updatePortalSystem(ctx, dt, time) {
  const P = ctx.portal;
  if (!P) return;
  // 만료 타이머 진행 — 만료 시 포탈만 닫히고 단계 유지(자동 귀환 없음)
  if (P.state.phase === TownPortalReturn.PHASES.BOSS_SLAIN_LOOTING && P.state.portal !== null) {
    portalTickNow(P, dt);
    const r = TownPortalReturn.tick(P.state, { nowMs: P.nowMs });
    if (r.ok && r.state !== P.state) {
      P.state = r.state;
      if (r.portalExpired) hidePortalVisual(P);
    }
  } else if (P.active) {
    portalTickNow(P, dt);
  }
  if (!P.group.visible) return;
  P.fade = Math.min(1, P.fade + dt * 2.1);
  const f = P.fade;
  const k = 0.86 + 0.14 * f;
  P.group.scale.setScalar(k);
  P.core.rotation.z = time * 0.35;
  P.vr1.rotation.z = time * 0.9;
  P.vr2.rotation.z = -time * 1.25;
  P.floorRune.rotation.z = -time * 0.22;
  P.mats.swirlMat.opacity = P.baseOp.swirl * f * (0.86 + 0.14 * Math.sin(time * 2.6));
  P.mats.ringMatA.opacity = P.baseOp.ringA * f * (0.8 + 0.2 * Math.sin(time * 3.1));
  P.mats.ringMatB.opacity = P.baseOp.ringB * f * (0.8 + 0.2 * Math.sin(time * 2.3 + 1.2));
  P.mats.beamMat.opacity = P.baseOp.beam * f * (0.78 + 0.22 * Math.sin(time * 2.2));
  P.mats.runeMat.opacity = P.baseOp.rune * f * (0.82 + 0.18 * Math.sin(time * 1.8 + 0.5));
  P.mats.glowMat.opacity = P.baseOp.glow * f * (0.8 + 0.2 * Math.sin(time * 2.0));
  P.light.intensity = 3.2 * f * (0.85 + 0.15 * Math.sin(time * 5.3));
}

function disposePortal(ctx) {
  const P = ctx.portal;
  if (!P) return;
  hidePortalVisual(P);
  if (P.group.parent) P.group.parent.remove(P.group);
  P.state = TownPortalReturn.createTownPortalReturnState();
  ctx.portal = null;
}


/* ═══════════════════════════════════════════════════════════════════════════
   보스 등장 시네마 영상 재생기 — 승인된 21:9 영상(assets/video/boss-scout-captain-intro.mp4)
   · Skip › 버튼 + Esc/Space/Enter 스킵 · 소리 자동재생 차단 시 음소거 1회 재시도
   · 종료 시 0.5s 페이드아웃 후 resolve({ mode:'video' }) → 3D 전투 직결
   · 영상 파일 없음·재생 실패·9초 무반응 → reject → 3D 카메라 줌인 폴백
   ═══════════════════════════════════════════════════════════════════════════ */
export const BOSS_INTRO_VIDEO = 'assets/video/boss-scout-captain-intro.mp4';

function playBossIntroVideo(ctx, playOpts = {}) {
  return new Promise((resolve, reject) => {
    let overlay = null, video = null, skipBtn = null, barEl = null, timers = [], settled = false, started = false, onKey = null;
    const src = playOpts.videoSrc || ctx.videoSrc || BOSS_INTRO_VIDEO;
    const cleanup = () => {
      for (let i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      timers = [];
      if (onKey) { window.removeEventListener('keydown', onKey, true); onKey = null; }
      if (video) { try { video.pause(); } catch (e) {} }
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      ctx.videoPlayer = null;
    };
    const fail = (reason) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(reason));
    };
    const finish = (skipped) => {
      if (settled) return;
      settled = true;
      if (video) { try { video.pause(); } catch (e) {} }
      if (onKey) { window.removeEventListener('keydown', onKey, true); onKey = null; }
      for (let i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      timers = [];
      const durMs = Math.round(((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - startedAt);
      if (overlay) overlay.style.opacity = '0';   // 0.5s 페이드아웃 → 3D 전투 직결
      const done = () => {
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        ctx.videoPlayer = null;
        resolve({ done: true, skipped: !!skipped, mode: 'video', src, elapsedMs: durMs });
      };
      if (playOpts.reducedMotion || ctx.reducedMotion) done();
      else timers.push(setTimeout(done, 500));
    };
    const startedAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    try {
      overlay = document.createElement('div');
      overlay.id = 'efBossIntroVideo';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-label', '잿빛 깃발 · 정찰대장 등장 씬');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:90;background:#050403;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .5s ease;overflow:hidden;';
      video = document.createElement('video');
      video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto'; video.disablePictureInPicture = true;
      video.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#050403;';
      video.src = src;
      video.muted = false; video.volume = 1;
      overlay.appendChild(video);
      barEl = document.createElement('div');
      barEl.style.cssText = 'position:absolute;left:0;bottom:0;height:3px;width:0%;background:linear-gradient(90deg,#e8b95a,#d9b063);box-shadow:0 0 10px rgba(217,176,99,.7);transition:width .2s linear;pointer-events:none;';
      overlay.appendChild(barEl);
      skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.textContent = 'Skip ›';
      skipBtn.setAttribute('aria-label', '등장 씬 건너뛰기');
      skipBtn.style.cssText = 'position:absolute;right:calc(18px + env(safe-area-inset-right,0px));bottom:calc(18px + env(safe-area-inset-bottom,0px));appearance:none;cursor:pointer;padding:10px 18px;border-radius:999px;border:1px solid rgba(217,176,99,.6);background:rgba(14,10,6,.78);color:#f0d9a4;font:700 14px/1 "Noto Serif KR","Nanum Myeongjo",serif;letter-spacing:.04em;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:0 4px 16px rgba(0,0,0,.5);';
      overlay.appendChild(skipBtn);
      document.body.appendChild(overlay);
      ctx.videoPlayer = { overlay, video, src };
      void overlay.offsetWidth;
      overlay.style.opacity = '1';
      const onSkip = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } finish(true); };
      skipBtn.addEventListener('click', onSkip);
      onKey = (e) => { const k = e.key; if (k === 'Escape' || k === 'Esc' || k === ' ' || k === 'Spacebar' || k === 'Enter') { e.preventDefault(); e.stopPropagation(); onSkip(); } };
      window.addEventListener('keydown', onKey, true);
      video.addEventListener('ended', () => finish(false));
      video.addEventListener('error', () => fail('boss-intro-video-error'));
      video.addEventListener('playing', () => { started = true; }, { once: true });
      video.addEventListener('timeupdate', () => { if (barEl && video.duration > 0) barEl.style.width = Math.min(100, Math.max(0, video.currentTime / video.duration * 100)).toFixed(1) + '%'; });
      timers.push(setTimeout(() => { if (!started && !settled) fail('boss-intro-video-timeout'); }, 9000));
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          if (settled) return;
          video.muted = true;
          try {
            const p2 = video.play();
            if (p2 && typeof p2.catch === 'function') p2.catch(() => fail('boss-intro-video-blocked'));
          } catch (e2) { fail('boss-intro-video-blocked'); }
        });
      }
    } catch (e) { fail('boss-intro-video-threw'); }
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   HF SF3D 실사 GLB 로더 — 정찰대장 1 + 몹 3종 (assets/models/field/)
   · 동적 import('../../vendor/three/addons/loaders/GLTFLoader.js') — 정적 import 는 종전 두 줄 그대로
   · 정면 보정(원본 −Z → +Z) · targetHeight 로 키 맞춤 · 발 밑(y 최소)을 0 에 앉혀 지면 밀착
   · 로드 실패 시 절차 메쉬(buildBoss 몸체·makeMouse/Wolf/Goblin)를 그대로 둔 채 폴백
   · 모든 지오/재질/텍스처는 ctx.track 으로 등록해 dispose 시 함께 해제
   ═══════════════════════════════════════════════════════════════════════════ */
function normalizeFieldGlb(ctx, srcScene, def) {
  const obj = srcScene.clone(true);
  obj.rotation.y = Math.PI;                      // SF3D 원본 정면(−Z) → 게임 +Z 정면
  obj.traverse((n) => {
    if (!n.isMesh) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    const cloned = mats.map((m) => {
      const c = m.clone();
      if (c.map) { c.map.anisotropy = 4; ctx.track(c.map); }
      if (c.roughness != null) c.roughness = clamp(c.roughness + 0.06, 0, 1);
      if (c.metalness != null) c.metalness = Math.min(c.metalness, 0.3);
      if (c.color && c.map) c.color.setRGB(1.0, 0.99, 0.97);
      c.needsUpdate = true;
      ctx.track(c);
      return c;
    });
    n.material = Array.isArray(n.material) ? cloned : cloned[0];
    n.castShadow = true; n.receiveShadow = true;
    if (n.geometry) ctx.track(n.geometry);
  });
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3(); bb.getSize(size);
  const s = size.y > 1e-6 ? def.targetHeight / size.y : 1;
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  bb.setFromObject(obj);
  const c = new THREE.Vector3(); bb.getCenter(c);
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
  obj.name = 'glbMesh:' + def.key;
  return obj;
}

/** 군마 GLB 정규화 — normalizeFieldGlb(발 밑 y=0 접지 · targetHeight 키 맞춤 · 재질 클론)를 거친 뒤
 *  def.alignYaw 로 몸통 축(+X=머리 방향)을 root 로컬 +X 에 맞추고 바운딩박스 중심·접지를 다시 잡는다.
 *  (root.rotation.y = 2.62 그대로라 절차 군마와 같은 서쪽 옆모습 — 고삐 울타리 방향 정합) */
function normalizeMountGlb(ctx, srcScene, def) {
  const obj = normalizeFieldGlb(ctx, srcScene, def);
  // 말 털 거칠기 보정 — SF3D 원본 roughness 0.28(흑마·백마 0.0)이라 근접에서 플라스틱처럼 번들거린다
  // def.roughness(0.78~0.85) 로 올리고 금속성을 거의 0으로 내려 자연스러운 말 털 질감으로 맞춘다(PR #795 클로즈업 검수)
  const rough = Number.isFinite(def.roughness) ? clamp(def.roughness, 0.78, 0.85) : 0.82;
  const metal = Number.isFinite(def.metalness) ? clamp(def.metalness, 0, 0.06) : 0.03;
  obj.traverse((n) => {
    if (!n.isMesh) return;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for (const m of mats) {
      if (m.roughness != null) m.roughness = rough;
      if (m.metalness != null) m.metalness = metal;
      m.needsUpdate = true;
    }
  });
  obj.rotation.y = Number.isFinite(def.alignYaw) ? def.alignYaw : Math.PI;
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const c = new THREE.Vector3(); bb.getCenter(c);
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= bb.min.y;
  obj.updateMatrixWorld(true);
  obj.name = 'glbMount:' + def.key;
  return obj;
}

/** 귀 쫑긋 — 정적 SF3D 메쉬(단일 지오)에서 양귀 끝(earTips) 주변 정점만 부드럽게 가중해 꺾는 경량 벤딩 마스크.
 *  · 지오는 복제본으로 바꿔 원본 srcScene 것을 건드리지 않는다 · 가중치 0 경계라 이음새 없음.
 *  · 양귀는 서로 바깥쪽(반대 부호)으로 꺾어 "쫑긋" 느낌. */
function setupMountEar(ctx, mesh, def) {
  if (!mesh || !mesh.geometry || !Array.isArray(def.earTips) || !def.earTips.length) return null;
  const cg = mesh.geometry.clone();
  mesh.geometry = cg; ctx.track(cg);
  const pos = cg.attributes.position;
  const base = Float32Array.from(pos.array);
  const tips = def.earTips, R = def.earRadius || 0.065;
  const idx = [], wts = [], tipIdx = [];
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
    let d = Infinity, k = 0;
    for (let j = 0; j < tips.length; j++) { const tp = tips[j]; const dd = Math.hypot(x - tp[0], y - tp[1], z - tp[2]); if (dd < d) { d = dd; k = j; } }
    if (d < R) { const w = 1 - d / R; idx.push(i); wts.push(w * w * (3 - 2 * w)); tipIdx.push(k); }
  }
  if (!idx.length) return null;
  // 귀 뿌리 피벗(팁 아래 0.055) — X축(몸통 정면 축) 둘레로 꺾어 Y·Z가 변한다
  const pivots = tips.map((tp) => [tp[1] - 0.055, tp[2]]);
  return { geo: cg, pos, base, idx: Int32Array.from(idx), wts: Float32Array.from(wts), tipIdx: Uint8Array.from(tipIdx), pivots, active: false };
}

/** HF SF3D .glb 낡은 군마 유휴 — 부드러운 숨쉬기(옆구리·몸통) + 아주 작은 무게 이동 · 6.4초마다 0.3초 양귀 쫑긋 */
function poseMountGlb(rig, time, reducedMotion) {
  const t = time;
  if (rig.glb) {
    const b = reducedMotion ? 0 : Math.sin(t * 1.35);
    rig.glb.scale.z = 1 + 0.016 * b + 0.004 * Math.sin(t * 2.7);            // 숨쉬기 — 옆구리 세로로 살짝 부풀다 줄어듬
    rig.glb.scale.x = 1 + 0.004 * (reducedMotion ? 0 : Math.sin(t * 1.35 + 0.6));
    rig.glb.rotation.x = reducedMotion ? 0 : 0.012 * Math.sin(t * 0.72);     // 몸통 좌우 미세 기울임
    rig.glb.rotation.z = reducedMotion ? 0 : 0.007 * Math.sin(t * 1.05 + 0.4); // 앞–뒤 아주 작은 무게 이동
  }
  const ear = rig.ear;
  if (!ear) return;
  let th0 = 0, th1 = 0;
  if (!reducedMotion) {
    const p = t % 6.4;
    if (p < 0.3) { const e = Math.sin(Math.PI * p / 0.3) * Math.sin(p * 58.0) * 0.22; th0 = e; th1 = -e; }
  }
  const active = th0 !== 0 || th1 !== 0;
  if (!active && !ear.active) return;
  const pos = ear.pos, base = ear.base, idx = ear.idx, wts = ear.wts, tipIdx = ear.tipIdx, piv = ear.pivots;
  for (let j = 0; j < idx.length; j++) {
    const i = idx[j], bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
    const k = tipIdx[j]; const th = (k === 0 ? th0 : th1) * wts[j];
    const py = piv[k][0], pz = piv[k][1];
    const dy = by - py, dz = bz - pz;
    const c = Math.cos(th), s = Math.sin(th);
    pos.setXYZ(i, bx, py + dy * c - dz * s, pz + dy * s + dz * c);
  }
  pos.needsUpdate = true;
  ear.geo.computeVertexNormals();
  ear.active = active;
}

async function loadFieldGlbs(ctx) {
  if (ctx.loadGLB === false) return ctx.glbStatus;
  const keys = FIELD_GLB_KEYS;
  const mountKeys = MOUNT_GLB_ACTIVE;
  let loader = null;
  try {
    const mod = await import('../../vendor/three/addons/loaders/GLTFLoader.js');
    loader = new mod.GLTFLoader();
  } catch (e) { ctx.glbError = String((e && e.message) || e); }
  const srcs = {};
  if (loader) {
    await Promise.all(keys.map((k) => new Promise((resolve) => {
      try {
        loader.load(FIELD_GLB[k].url, (gltf) => { srcs[k] = gltf; resolve(); }, undefined, () => {
          ctx.glbError = (ctx.glbError ? ctx.glbError + '; ' : '') + 'load-fail:' + k; resolve();
        });
      } catch (e) { ctx.glbError = String((e && e.message) || e); resolve(); }
    })).concat(mountKeys.map((k) => new Promise((resolve) => {
      try {
        loader.load(MOUNT_GLB[k].url, (gltf) => { srcs['mount_' + k] = gltf; resolve(); }, undefined, () => {
          ctx.glbError = (ctx.glbError ? ctx.glbError + '; ' : '') + 'load-fail:mount-' + k; resolve();
        });
      } catch (e) { ctx.glbError = String((e && e.message) || e); resolve(); }
    }))));
  }
  ctx.glbStatus = {};
  for (const k of keys) ctx.glbStatus[k] = srcs[k] ? 'glb' : 'fallback';
  for (const k of mountKeys) ctx.glbStatus[k] = 'fallback';
  // 보스 — 절차 리그(포즈·등장씬 이동)는 유지하고 몸체 메시(body)만 숨겨 GLB 홀더로 교체
  if (srcs.scout_captain && ctx.boss) {
    try {
      const holder = new THREE.Group(); holder.name = 'bossGlb';
      holder.add(normalizeFieldGlb(ctx, srcs.scout_captain.scene, FIELD_GLB.scout_captain));
      ctx.boss.root.add(holder);
      ctx.boss.glb = holder;
      if (ctx.boss.body) ctx.boss.body.visible = false;
      ctx.glbStatus.scout_captain = 'glb';
    } catch (e) { ctx.glbError = String((e && e.message) || e); ctx.glbStatus.scout_captain = 'fallback'; }
  }
  // 몹 — 절차 폴백(proc)은 숨기고 GLB 인스턴스를 creature 루트에 부착(슬라임은 제외)
  for (const c of (ctx.creatures || [])) {
    const def = FIELD_GLB[c.type];
    if (!def || def.kind !== 'mob' || !srcs[def.key]) continue;
    try {
      const holder = new THREE.Group(); holder.name = 'glb:' + c.id;
      holder.add(normalizeFieldGlb(ctx, srcs[def.key].scene, def));
      c.root.add(holder);
      if (c.proc) c.proc.visible = false;
      if (c.rig) c.rig.glb = holder;
      c.glb = holder;
      c.glbSource = 'glb';
    } catch (e) { ctx.glbError = String((e && e.message) || e); ctx.glbStatus[def.key] = 'fallback'; }
  }
  // 군마 — 절차 캡슐(horseProc)은 숨기고 HF SF3D .glb 홀더로 교체(실패 시 절차 폴백 유지)
  for (const k of mountKeys) {
    const def = MOUNT_GLB[k];
    const src = srcs['mount_' + k];
    if (!def || !src || !ctx.horse) continue;
    try {
      const holder = new THREE.Group(); holder.name = 'horseGlb';
      const mountObj = normalizeMountGlb(ctx, src.scene, def);
      let mountMesh = null;
      mountObj.traverse((n) => { if (n.isMesh && !mountMesh) mountMesh = n; });
      holder.add(mountObj);
      ctx.horse.root.add(holder);
      ctx.horse.glb = holder;
      ctx.horse.glbMesh = mountMesh;
      ctx.horse.ear = setupMountEar(ctx, mountMesh, def);
      if (ctx.horse.proc) ctx.horse.proc.visible = false;
      ctx.glbStatus[k] = 'glb';
    } catch (e) { ctx.glbError = String((e && e.message) || e); ctx.glbStatus[k] = 'fallback'; }
  }
  ctx.glbDone = true;
  ctx.glbLoaded = Object.values(ctx.glbStatus).filter((v) => v === 'glb').length;
  return ctx.glbStatus;
}

/* ═══════════════════════════════════════════════════════════════════════════
   createEastFieldScene — 동쪽 초보 사냥터 3구역 오케스트레이터
   ═══════════════════════════════════════════════════════════════════════════ */
export function createEastFieldScene(opts = {}) {
  const container = opts.container || null;
  const headless = !container || typeof window === 'undefined';
  const quality = opts.quality === 'low' ? 'low' : 'high';
  const reducedMotion = opts.reducedMotion === true;
  const manualLoop = opts.manualLoop === true || headless;
  const externalCamera = opts.externalCamera === true;
  const shadows = opts.shadows !== false;
  const renderScale = (Number.isFinite(+opts.renderScale) && +opts.renderScale > 0) ? Math.min(1, Math.max(0.25, +opts.renderScale)) : 1;

  const registry = [];
  const factory = createPBRFactory(registry);
  const T = buildTextures(factory);
  const M = buildMaterials(T);

  const ctx = {
    headless, quality, reducedMotion, externalCamera, shadows, disposed: false, T, M,
    scene: new THREE.Scene(),
    _live: [], flameStacks: [], moteMats: [], lights: [],
    pointScale: 600, timeUniform: { value: 0 },
    videoSrc: opts.videoSrc || null,
    onReturnToVillage: typeof opts.onReturnToVillage === 'function' ? opts.onReturnToVillage : null,
    onBossDefeated: typeof opts.onBossDefeated === 'function' ? opts.onBossDefeated : null,
    bossDefeated: false, horseUnlocked: false, leashEvents: [],
    glbStatus: {}, glbDone: false, glbError: null,
    track(o) { this._live.push(o); return o; }
  };
  for (const k of Object.keys(M)) ctx.track(M[k]);

  /* 다크엔진 자연 표준(nature_darkengine.js) 공용 에셋 — 수목 5종 라이브러리 + 절단면 바위 풀 20종 */
  const NATURE_SEED = (DEFAULT_SEED ^ 0x4e415455) >>> 0;
  ctx.nature = {
    seed: NATURE_SEED,
    library: ctx.track(Nature.createTreeLibrary({ seed: NATURE_SEED })),
    rockPool: ctx.track(Nature.createFracturedRockPool({ count: NATURE_FOREST.rockPoolCount, seed: (NATURE_SEED ^ 0x0c0c) >>> 0 })),
    rockList: [], scatter: null, ridgeGroup: null, stats: null
  };

  /* 1) 씬 조립 — 하늘·조명 → 원경 → 자연 표준 숲 → 지형 → 길·개울·다리·성문 → 1·2구역 → 3구역 망루·보스·군마 → 풀 → 인트로 FX → 드랍 → 포탈 */
  buildSkyAndLights(ctx);
  buildFarHills(ctx);
  buildFarMountains(ctx);
  buildNearRidgeForest(ctx);
  buildVillageHorizon(ctx);   /* #88-c 서쪽 고향 마을 원경 — 동쪽 사냥터에서도 성벽·지붕·모닥불이 보인다 */
  buildNatureForest(ctx);
  buildTerrain(ctx);
  buildPaths(ctx);
  buildStream(ctx);
  buildBridge(ctx);
  buildGate(ctx);
  buildMeadow(ctx);
  buildPineHill(ctx);
  buildWatchtowerRuins(ctx);
  buildZone3Environment(ctx, ctx.ruins);
  flushPoolRocks(ctx);
  buildBoss(ctx);
  buildHorse(ctx);
  buildGrassTufts(ctx);
  buildIntroFx(ctx);
  buildDropsSystem(ctx);
  buildPortalSystem(ctx);

  // 보스 · 군마를 제자리에
  const bossDef = ZONES.watchtower.boss;
  const boss = ctx.boss;
  boss.root.position.set(bossDef.x, getTerrainHeight(bossDef.x, bossDef.z), bossDef.z);
  boss.root.rotation.y = bossDef.yaw;
  poseBossIdle(boss, 0, false);

  /* 2) 궤도 카메라 리그 */
  const preset0 = PRESET_IDS.includes(opts.preset) ? opts.preset : 'meadow';
  const cam = { preset: preset0, theta: 0, phi: 0, dist: 20, fov: 42, tx: 0, ty: 0, tz: 0, gTheta: 0, gPhi: 0, gDist: 20, gFov: 42, gx: 0, gy: 0, gz: 0 };
  const ATMOS_FOR_PRESET = { meadow: 'meadow', pinehill: 'pinehill', watchtower: 'watchtower', drops: 'meadow' };
  function applyPreset(id, instant) {
    const p = CAMERA_PRESETS[id];
    if (!p) return false;
    cam.preset = id;
    cam.gTheta = p.theta; cam.gPhi = p.phi; cam.gDist = p.dist; cam.gFov = p.fov;
    cam.gx = p.target[0]; cam.gy = p.target[1]; cam.gz = p.target[2];
    if (instant) {
      cam.theta = cam.gTheta; cam.phi = cam.gPhi; cam.dist = cam.gDist; cam.fov = cam.gFov;
      cam.tx = cam.gx; cam.ty = cam.gy; cam.tz = cam.gz;
    }
    applyAtmosphere(ctx, ATMOS_FOR_PRESET[id] || 'meadow', instant);
    return true;
  }
  applyPreset(preset0, true);

  const camera = new THREE.PerspectiveCamera(cam.fov, 16 / 9, 0.1, 760);
  camera.name = 'EastFieldCamera';
  ctx.camera = camera;

  let renderer = null;
  if (!headless) {
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = ctx.exposure || 1.24;
      renderer.shadowMap.enabled = shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.className = 'eastfield-canvas';
      renderer.domElement.setAttribute('aria-label', '동쪽 초보 사냥터 3구역 3D 화면');
      container.appendChild(renderer.domElement);
    } catch (e) { ctx.renderError = String((e && e.message) || e); renderer = null; }
    if (!renderer && !ctx.renderError) ctx.renderError = 'webgl-renderer-unavailable';
  }
  ctx.renderer = renderer;

  function orbitPose() {
    const cp = Math.cos(cam.phi), sp = Math.sin(cam.phi);
    const pos = new THREE.Vector3(
      cam.tx + cam.dist * cp * Math.sin(cam.theta),
      Math.max(0.5, cam.ty + cam.dist * sp),
      cam.tz + cam.dist * cp * Math.cos(cam.theta)
    );
    const look = new THREE.Vector3(cam.tx, cam.ty, cam.tz);
    return { pos, look, fov: cam.fov };
  }

  /* ── 보스 등장씬 상태 ── */
  const intro = {
    active: false, t: 0, duration: bossDef.introDuration, phase: 'idle', phases: [],
    bannerAlpha: 0, bannerText: bossDef.banner, resolve: null, skipped: false, mode: '3d',
    callbacks: {}, fxAlpha: 0
  };
  ctx.bossIntro = intro;
  const introFxBase = ctx.introFx ? ctx.introFx.base.slice() : [0, 0];

  function emitBanner(alpha) {
    const cb = intro.callbacks.onBanner;
    if (typeof cb === 'function') { try { cb(intro.bannerText, alpha); } catch (e) { /* noop */ } }
  }
  function emitPhase(name) {
    if (intro.phase === name && intro.phases.length) return;
    intro.phase = name;
    if (!intro.phases.includes(name)) intro.phases.push(name);
    const cb = intro.callbacks.onPhase;
    if (typeof cb === 'function') { try { cb(name); } catch (e) { /* noop */ } }
  }

  function finishBossIntro(skipped) {
    if (!intro.active) return;
    intro.active = false;
    emitPhase(skipped ? 'skipped' : 'done');
    intro.bannerAlpha = 0;
    emitBanner(0);
    if (ctx.introFx) {
      ctx.introFx.group.visible = false;
      for (let i = 0; i < ctx.introFx.mats.length; i++) ctx.introFx.mats[i].uniforms.uOpacity.value = 0;
    }
    intro.fxAlpha = 0;
    boss.root.position.set(bossDef.x, getTerrainHeight(bossDef.x, bossDef.z), bossDef.z);
    boss.root.rotation.y = bossDef.yaw;
    poseBossWalk(boss, 0, 0);
    poseBossIdle(boss, time, ctx.bossDefeated);
    // 원래 시점·대기로 부드럽게 복귀
    applyAtmosphere(ctx, ATMOS_FOR_PRESET[cam.preset] || 'watchtower', false);
    const res = { done: true, skipped: !!skipped, mode: '3d', duration: intro.duration, t: +intro.t.toFixed(3), bannerText: intro.bannerText, phases: intro.phases.slice() };
    const cb = intro.callbacks.onDone;
    intro.callbacks = {};
    const r = intro.resolve; intro.resolve = null;
    if (typeof cb === 'function') { try { cb(res); } catch (e) { /* noop */ } }
    if (typeof r === 'function') r(res);
    updateCamera(0.016);
  }

  /** 0원 다크엔진 3D 카메라 줌인 폴백(3.5초 · 언제든 Skip) */
  function start3DBossIntro(playOpts = {}) {
    if (intro.active) finishBossIntro(true);
    const dur = Number.isFinite(+playOpts.duration) ? clamp(+playOpts.duration, 1.5, 12) : bossDef.introDuration;
    intro.active = true; intro.t = 0; intro.duration = dur; intro.skipped = false; intro.mode = '3d';
    intro.phase = 'idle'; intro.phases = [];
    intro.bannerAlpha = 0; intro.fxAlpha = 0;
    intro.bannerText = playOpts.bannerText || bossDef.banner;
    intro.callbacks = { onDone: playOpts.onDone, onPhase: playOpts.onPhase, onBanner: playOpts.onBanner };
    intro.resolve = null;
    // 구역 3 노을 대기로 강제 + 보스를 아치 뒤(망루 문 앞) 시작 자리로
    applyAtmosphere(ctx, 'watchtower', true);
    const from = bossDef.introFrom;
    boss.root.position.set(from.x, getTerrainHeight(from.x, from.z), from.z);
    const dx = bossDef.x - from.x, dz = bossDef.z - from.z;
    intro.yawFrom = Math.atan2(dx, dz);
    boss.root.rotation.y = intro.yawFrom;
    poseBossWalk(boss, 0, 0);
    if (ctx.introFx) {
      ctx.introFx.group.visible = true;
      for (let i = 0; i < ctx.introFx.mats.length; i++) ctx.introFx.mats[i].uniforms.uOpacity.value = 0;
    }
    emitPhase('zoom');
    emitBanner(0);
    const p = new Promise((resolve) => { intro.resolve = resolve; });
    return p;
  }

  function skipBossIntro() {
    if (!intro.active) return false;
    finishBossIntro(true);
    return true;
  }

  /** 보스 등장씬 — 승인된 21:9 시네마 영상 → 실패 시 3D 카메라 줌인 폴백 */
  function playBossIntro(playOpts = {}) {
    const wantVideo = playOpts.video !== false && opts.video !== false && !headless && typeof document !== 'undefined';
    if (wantVideo) {
      if (intro.active) finishBossIntro(true);
      applyPreset('watchtower', { instant: true });
      syncHud('watchtower');
      boss.root.position.set(bossDef.x, getTerrainHeight(bossDef.x, bossDef.z), bossDef.z);
      boss.root.rotation.y = bossDef.yaw;
      if (typeof playOpts.onPhase === 'function') { try { playOpts.onPhase('video'); } catch (e) { /* noop */ } }
      if (typeof ctx.onIntroPhase === 'function') { try { ctx.onIntroPhase('video'); } catch (e) { /* noop */ } }
      return playBossIntroVideo(ctx, playOpts).then((res) => {
        const out = Object.assign({ bannerText: bossDef.banner }, res);
        if (typeof playOpts.onDone === 'function') { try { playOpts.onDone(out); } catch (e) { /* noop */ } }
        return out;
      }).catch((err) => {
        ctx.videoFallbackReason = String((err && err.message) || err);
        return start3DBossIntro(playOpts);
      });
    }
    return start3DBossIntro(playOpts);
  }

  function getBossIntroState() {
    return {
      active: intro.active, t: +intro.t.toFixed(3), duration: intro.duration, phase: intro.phase,
      phases: intro.phases.slice(), bannerAlpha: +intro.bannerAlpha.toFixed(3), bannerText: intro.bannerText,
      mode: intro.mode, videoFallbackReason: ctx.videoFallbackReason || null
    };
  }

  /** 보스 격파 — 낡은 군마 1필 해금 훅 */
  function notifyBossDefeated(extra = {}) {
    ctx.bossDefeated = true;
    ctx.horseUnlocked = true;
    const payload = Object.assign({
      boss: bossDef.name, bossId: bossDef.id, title: bossDef.title, unlock: bossDef.unlock, unlockId: 'old_warhorse',
      horse: { id: 'old_warhorse', name: bossDef.unlock, x: ctx.horse ? ctx.horse.root.position.x : LAYOUT.horsePost.x, z: ctx.horse ? ctx.horse.root.position.z : LAYOUT.horsePost.z }
    }, extra);
    if (typeof ctx.onBossDefeated === 'function') { try { ctx.onBossDefeated(payload); } catch (e) { /* noop */ } }
    return payload;
  }

  function updateCamera(dt) {
    if (externalCamera) return;
    if (intro.active) return; // 인트로 카메라가 직접 구동
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 2.8);
    cam.theta += (cam.gTheta - cam.theta) * k;
    cam.phi += (cam.gPhi - cam.phi) * k;
    cam.dist += (cam.gDist - cam.dist) * k;
    cam.fov += (cam.gFov - cam.fov) * k;
    cam.tx += (cam.gx - cam.tx) * k;
    cam.ty += (cam.gy - cam.ty) * k;
    cam.tz += (cam.gz - cam.tz) * k;
    const p = orbitPose();
    camera.position.copy(p.pos);
    camera.lookAt(p.look);
    if (Math.abs(camera.fov - p.fov) > 0.01) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
  }

  function updateIntroCamera(dt) {
    const D = intro.duration;
    intro.t = Math.min(D, intro.t + dt);
    const t = intro.t;
    const p = clamp(t / D, 0, 1);
    const baseY = getTerrainHeight(111.0, 1.2);
    // 낮은 앵글 — 노을 역광의 망루와 무너진 아치 쪽으로 천천히 밀고 들어가는 슬로우 줌인
    const A = { pos: new THREE.Vector3(88.4, baseY + 4.4, 13.0), look: new THREE.Vector3(114.6, baseY + 4.2, -0.4), fov: 44 };
    const Bp = { pos: new THREE.Vector3(97.8, baseY + 3.0, 7.4), look: new THREE.Vector3(111.6, baseY + 2.55, 1.15), fov: 36 };
    const e = smoothstep01(p / 0.66);
    const pos = A.pos.clone().lerp(Bp.pos, e);
    const look = A.look.clone().lerp(Bp.look, e);
    let fov = lerp(A.fov, Bp.fov, e);
    if (p > 0.66) {
      const s = smoothstep01((p - 0.66) / 0.34);
      const op = orbitPose();
      pos.lerp(op.pos, s); look.lerp(op.look, s); fov = lerp(fov, op.fov, s);
    }
    camera.position.copy(pos);
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

    // 보스 걷기 — 아치/망루 문에서 안뜰로 한 걸음씩 나온다
    const wStart = Math.min(0.3, D * 0.1), wEnd = Math.min(D * 0.6, 2.05);
    const w = clamp((t - wStart) / Math.max(0.01, wEnd - wStart), 0, 1);
    const we = smoothstep01(w);
    const from = bossDef.introFrom;
    // 2차 베지어 — 망루 문(118.2,-0.6) → 무너진 아치 중심(113.4,1.3) → 안뜰 보스 자리(109.8,1.4)
    const qx = 114.0, qz = 1.2;
    const bx = (1 - we) * (1 - we) * from.x + 2 * (1 - we) * we * qx + we * we * bossDef.x;
    const bz = (1 - we) * (1 - we) * from.z + 2 * (1 - we) * we * qz + we * we * bossDef.z;
    const dtx = 2 * (1 - we) * (qx - from.x) + 2 * we * (bossDef.x - qx);
    const dtz = 2 * (1 - we) * (qz - from.z) + 2 * we * (bossDef.z - qz);
    boss.root.position.set(bx, getTerrainHeight(bx, bz) + Math.abs(Math.cos((t - wStart) * 6.0)) * 0.03 * (w > 0 && w < 1 ? 1 : 0), bz);
    boss.root.rotation.y = Math.atan2(dtx, dtz);
    const amt = Math.min(1, w * 4) * (1 - smoothstep01((w - 0.82) / 0.18));
    if (w < 1) poseBossWalk(boss, (t - wStart) * 6.0, amt);
    else { poseBossWalk(boss, 0, 0); poseBossIdle(boss, time, true); }

    // 배너 페이드(0.6s 등장 → D-0.95s부터 소등) + 단계 이벤트
    const bIn = smoothstep01((t - 0.6) / 0.45);
    const bOut = 1 - smoothstep01((t - (D - 0.95)) / 0.35);
    intro.bannerAlpha = clamp(bIn * bOut, 0, 1);
    emitBanner(intro.bannerAlpha);
    if (t < 0.45) emitPhase('zoom');
    else if (t < wEnd + 0.2) emitPhase('reveal');
    else if (t < D - 0.45) emitPhase('banner');
    else emitPhase('return');

    // 먼지·불티 페이드
    intro.fxAlpha = smoothstep01(t / 0.45) * (1 - smoothstep01((t - (D - 0.7)) / 0.5));
    if (ctx.introFx) for (let i = 0; i < ctx.introFx.mats.length; i++) ctx.introFx.mats[i].uniforms.uOpacity.value = introFxBase[i] * intro.fxAlpha;

    if (t >= D) finishBossIntro(false);
  }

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

  /* 3) 업데이트 루프 */
  let time = 0;
  let rafId = 0;
  let last = 0;
  function update(dtRaw) {
    if (ctx.disposed) return;
    const dt = Math.min(0.05, Math.max(0.0001, dtRaw || 0.016));
    time += dt;
    ctx.timeUniform.value = time;
    if (ctx.nature && ctx.nature.library) ctx.nature.library.setWindTime(reducedMotion ? 0 : time);
    if (ctx.skyMat && ctx.skyMat.uniforms.uTime) ctx.skyMat.uniforms.uTime.value = time;
    for (let i = 0; i < ctx.flameStacks.length; i++) {
      const g = ctx.flameStacks[i];
      const mats = g.userData.mats, ph = g.userData.phase;
      for (let m = 0; m < mats.length; m++) {
        mats[m].uniforms.uTime.value = time + ph * 0.37 + m * 1.7;
        mats[m].uniforms.uPulse.value = reducedMotion ? 1 : (0.87 + 0.13 * Math.sin(time * 7.3 + ph * 2.1) + 0.06 * Math.sin(time * 13.7 + ph));
      }
    }
    for (let i = 0; i < ctx.moteMats.length; i++) ctx.moteMats[i].uniforms.uTime.value = time;
    updateVillageHorizon(ctx, time);   /* #88-c 원경 마을 — 모닥불·창문 불빛 깜박임 + 굴뚝 연기 */
    for (let i = 0; i < ctx.lights.length; i++) {
      const L = ctx.lights[i];
      if (reducedMotion) { L.light.intensity = L.base; continue; }
      const n = Math.sin(time * L.speed + L.phase) * 0.5 + Math.sin(time * L.speed * 1.77 + L.phase * 2.3) * 0.3 + Math.sin(time * L.speed * 0.43 + L.phase * 0.7) * 0.2;
      L.light.intensity = L.base * (1 + n * (L.flicker || 0.12));
    }
    if (ctx.bannerCloths) updateClothWave(ctx.bannerCloths, time);
    if (ctx.horse) {
      const h = ctx.horse;
      if (h.glb) {
        // HF SF3D .glb 낡은 군마 — 숨쉬기 · 미세 무게 이동 · 주기적 귀 쫑긋 (절차 리그 없음)
        poseMountGlb(h, time, reducedMotion);
      } else {
        if (h.head) h.head.rotation.x = 0.06 * Math.sin(time * 0.9) + 0.03 * Math.sin(time * 0.37);
        if (h.tail) h.tail.rotation.z = 0.22 * Math.sin(time * 1.3) + 0.1 * Math.sin(time * 2.7);
        if (h.legs[0]) h.legs[0].rotation.z = 0.02 * Math.sin(time * 0.5);
      }
    }
    if (intro.active) updateIntroCamera(dt);
    else poseBossIdle(boss, time, ctx.bossDefeated);
    updateDrops(ctx, dt, time);
    updatePortalSystem(ctx, dt, time);
    updateCamera(dt);
    if (renderer) renderer.render(ctx.scene, camera);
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

  /* 4) 비동기 준비 — 아덴 실사 소나무·참나무 숲 + HF SF3D .glb 4종(보스·몹) 병렬 로드(실패 시 절차 폴백)
   */
  const ready = (async () => {
    if (headless) return { headless: true, trees: null, glb: null };
    if (!renderer) throw new Error('renderer-unavailable: ' + (ctx.renderError || 'webgl-context-failed'));
    resize();
    update(0.016);
    let treeSet = null;
    const jobs = [];
    if (opts.trees !== false) {
      jobs.push(loadArdenTrees(ctx).then((t) => { treeSet = t; if (!t) buildFallbackTrees(ctx); }));
    }
    if (opts.glbs !== false) {
      jobs.push(loadFieldGlbs(ctx).catch((e) => { ctx.glbError = String((e && e.message) || e); }));
    }
    await Promise.all(jobs);
    if (ctx.disposed) return { disposed: true, trees: ctx.treeSource || null, glb: ctx.glbStatus || null };
    resize();
    update(0.016);
    return { trees: ctx.treeSource || null, treeStats: ctx.treeStats || null, glb: Object.assign({}, ctx.glbStatus) };
  })();
  ready.catch(() => {});

  /* 5) HUD 동기화 콜백(미리보기 HTML 이 덮어쓴다) */
  function syncHud() { /* preview 가 ctx.onHudSync 로 바꿔 끼운다 */ }
  ctx.onHudSync = null;

  /* 6) 외부 API */
  function setPreset(id, o = {}) {
    if (!CAMERA_PRESETS[id]) return false;
    applyPreset(id, o.instant === true);
    if (typeof ctx.onHudSync === 'function') { try { ctx.onHudSync(id); } catch (e) { /* noop */ } }
    return true;
  }
  function orbit(dx, dy) {
    cam.gTheta -= dx * 0.0052;
    cam.gPhi = clamp(cam.gPhi - dy * 0.0042, 0.06, 1.24);
    cam.theta = cam.gTheta; cam.phi = cam.gPhi; cam.preset = 'free';
  }
  function zoom(factor) {
    cam.gDist = clamp(cam.gDist * factor, 4.5, 90);
    cam.dist = cam.gDist;
  }
  /** QA·스크린샷용 즉시 시점 지정 — v:{preset?, target?, theta?, phi?, dist?, fov?} */
  function setView(v = {}) {
    const base = v.preset && CAMERA_PRESETS[v.preset] ? CAMERA_PRESETS[v.preset] : null;
    if (base) {
      cam.gTheta = base.theta; cam.gPhi = base.phi; cam.gDist = base.dist; cam.gFov = base.fov;
      cam.gx = base.target[0]; cam.gy = base.target[1]; cam.gz = base.target[2];
    }
    if (Array.isArray(v.target) && v.target.length === 3) { cam.gx = +v.target[0]; cam.gy = +v.target[1]; cam.gz = +v.target[2]; }
    if (Number.isFinite(+v.theta)) cam.gTheta = +v.theta;
    if (Number.isFinite(+v.phi)) cam.gPhi = clamp(+v.phi, 0.02, 1.35);
    if (Number.isFinite(+v.dist)) cam.gDist = clamp(+v.dist, 1.2, 90);
    if (Number.isFinite(+v.fov)) cam.gFov = clamp(+v.fov, 18, 80);
    cam.preset = 'free';
    cam.theta = cam.gTheta; cam.phi = cam.gPhi; cam.dist = cam.gDist; cam.fov = cam.gFov;
    cam.tx = cam.gx; cam.ty = cam.gy; cam.tz = cam.gz;
    const p = orbitPose();
    camera.position.copy(p.pos); camera.lookAt(p.look);
    if (Math.abs(camera.fov - p.fov) > 0.01) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
    return getState();
  }
  function getState() {
    return {
      preset: cam.preset, theta: cam.theta, phi: cam.phi, dist: cam.dist, fov: cam.fov,
      target: [cam.tx, cam.ty, cam.tz], time, activeZone: ctx.activeZone || null,
      bossIntro: getBossIntroState(), drops: listActiveDrops(ctx), portal: getPortalState(ctx),
      bossDefeated: ctx.bossDefeated, horseUnlocked: ctx.horseUnlocked
    };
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
      flameStacks: ctx.flameStacks.length, textures: registry.length, liveResources: ctx._live.length,
      treeSource: ctx.treeSource || null, nature: ctx.nature && ctx.nature.stats ? Object.assign({}, ctx.nature.stats) : null,
      nearForest: ctx.nearForestStats ? Object.assign({}, ctx.nearForestStats) : null,
      drops: listActiveDrops(ctx).length, dropsGroupChildren: ctx.dropsGroup ? ctx.dropsGroup.children.length : 0,
      portalActive: !!(ctx.portal && ctx.portal.active), bossDefeated: ctx.bossDefeated,
      glb: Object.assign({}, ctx.glbStatus || {}), glbDone: !!ctx.glbDone, glbError: ctx.glbError || null,
      tower: ctx.towerStats ? Object.assign({}, ctx.towerStats) : null
    };
  }
  function dispose() {
    if (ctx.disposed) return;
    if (ctx.videoPlayer) {
      try { ctx.videoPlayer.video.pause(); } catch (e) { /* noop */ }
      if (ctx.videoPlayer.overlay && ctx.videoPlayer.overlay.parentNode) ctx.videoPlayer.overlay.parentNode.removeChild(ctx.videoPlayer.overlay);
      ctx.videoPlayer = null;
    }
    ctx.disposed = true;
    if (intro.active) { intro.active = false; intro.resolve = null; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (!headless) window.removeEventListener('resize', resize);
    // 드랍·포탈이 소유한 자원은 각자 해제
    if (typeof disposeDrops === 'function') disposeDrops(ctx);
    if (typeof disposePortal === 'function') disposePortal(ctx);
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
    for (let i = 0; i < ctx._live.length; i++) { try { ctx._live[i].dispose(); } catch (e) { /* noop */ } }
    for (let i = 0; i < registry.length; i++) { try { registry[i].dispose(); } catch (e) { /* noop */ } }
    ctx._live.length = 0;
  }

  return {
    ready, update, resize, setPreset, orbit, zoom, getState, getStats, dispose,
    getPreset: () => cam.preset,
    getScene: () => ctx.scene,
    getCamera: () => camera,
    getRenderer: () => renderer,
    getTerrainHeight,
    presets: CAMERA_PRESETS,
    layout: LAYOUT,
    zones: ZONES,
    context: ctx,
    // 보스 등장씬
    playBossIntro, skipBossIntro, getBossIntroState,
    // 보스 격파 → 낡은 군마 해금
    notifyBossDefeated,
    // 드랍 빛기둥
    spawnDrop: (id, o) => spawnDrop(ctx, id, o),
    pickupDrop: (id) => pickupDrop(ctx, id),
    listActiveDrops: () => listActiveDrops(ctx),
    // 마을 안전선 경계 가드 — 몹이 마을로 못 들어오게
    isVillageSafeZone: (x, z) => isVillageSafeZone(x, z),
    clampMobToField: (x, z, spawn) => {
      const r = clampMobToField(x, z, spawn);
      if (r.leashBroken) ctx.leashEvents.push({ x, z, spawn: spawn || null, reason: r.reason, returnToSpawn: r.returnToSpawn });
      return r;
    },
    // 마을 복귀 포탈
    openReturnPortal: (o) => openReturnPortal(ctx, o),
    closeReturnPortal: (o) => closeReturnPortal(ctx, o),
    enterReturnPortal: (o) => enterReturnPortal(ctx, o),
    setCharacterPosition: (x, z) => setCharacterPosition(ctx, x, z),
    getPortalState: () => getPortalState(ctx),
    // QA·캡처용 자유 시점(즉시 반영) — target·theta·phi·dist·fov 를 직접 지정
    setView: (v = {}) => setView(v)
  };
}

/* 아덴 실사 숲 키트 동적 로드 — 2구역 다층 수형 소나무(원뿔 1개 금지) */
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
    const _tc = new THREE.Color();
    set.group.traverse((o) => {
      if (o.isInstancedMesh && o.userData.ardenInstances) {
        const isPine = o.userData.ardenSpecies === 'pine';
        const list = o.userData.ardenInstances;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          // 소나무는 어둡고 푸르스름한 침엽 톤, 참나무는 골든아워 밝기 보정
          if (isPine) _tc.setRGB(Math.min(1.3, it.tr * 0.96), Math.min(1.3, it.tg * 1.08), Math.min(1.25, it.tb * 1.0));
          else _tc.setRGB(Math.min(1.6, it.tr * 1.44), Math.min(1.55, it.tg * 1.42), Math.min(1.4, it.tb * 1.06));
          o.setColorAt(i, _tc);
        }
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
        if (o.material) o.material.color.setRGB(isPine ? 0.95 : 1.2, isPine ? 1.02 : 1.18, isPine ? 0.96 : 1.0);
      }
      if (o.isMesh && o.name === 'arden_treeTrunkMesh' && o.material) o.material.color.setRGB(1.0, 0.9, 0.78);
    });
    if (typeof set.update === 'function') set.update(0);
    set.group.name = 'ArdenTrees';
    ctx.scene.add(set.group);
    ctx.trees = set;
    ctx.treeStats = { trees: defs.length, ...(set.stats || {}) };
    ctx.treeSource = 'arden-kit';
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
  const lists = { oak: [], pine: [] };
  for (const t of LAYOUT.trees) {
    const gy = getTerrainHeight(t.x, t.z);
    const sp = t.species === 'pine' ? 'pine' : 'oak';
    const H = (sp === 'pine' ? 9.5 : 6.4) * t.scale;
    const nCl = sp === 'pine' ? 11 : 8;
    for (let i = 0; i < nCl; i++) {
      const a = (i / nCl) * TAU + rng() * 0.6;
      const rr = (i === 0 ? 0 : 0.9 + rng() * 1.0) * t.scale * (sp === 'pine' ? 0.75 : 1);
      const y = gy + H * (sp === 'pine' ? 0.42 + (i / nCl) * 0.52 : 0.55 + rng() * 0.4);
      lists[sp].push({ x: t.x + Math.cos(a) * rr, y, z: t.z + Math.sin(a) * rr, s: (1.9 + rng() * 1.3) * t.scale, ry: rng() * TAU });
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

export default createEastFieldScene;
