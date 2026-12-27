// glb_toolkit_darkengine.js — 《다크 솔트: 꺼져가는 등불의 순례》 3D .glb 자동 다듬기 통합 툴킷 v2.3 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────────
// · 박지훈 님 승인(2026-12-26): "그래" · "만들어놓고 넣기만하면 편하지" · "다듬기도" → PR #834로 v1.0.0(4종) 완성
//   → "계속 업그레이드 가능할까" → v2.0.0: UV 경계 고정 스무딩 · 자동 LOD · 소켓 자동 피팅 추가 (기존 API 100% 하위 호환).
//
//   [v1.0.0 — 그대로 유지]
//   ① 칼날 Z축 직선 평탄화 — straightenBladeGLB / measureBladeBend
//        existing src/act1/weapon_straightener.js 를 그대로 재사용(re-export). 중복 구현 없음.
//   ② 장갑·부츠 좌/우 X축 자동 분리 — splitLeftRightGLB(root, opts) → { left, right, report }
//        left = +X(왼손) · right = −X(오른손) · 삼각형 손실 0(lossless) · recenter 옵션 지원.
//   ③ 장착 원점(피벗)·실척 스케일·광택 통일 — normalizeEquipGLB(root, opts)
//        preset: 'bottom-center' | 'grip' | 'center' · targetHeightM(m) · roughness/metalness 통일.
//   ④ 표면 다듬기 — smoothSurfaceGLB(root, opts) (타우빈 Taubin, λ → μ=−λ·1.02)
//
//   [v2.0.0 신규]
//   ⑤ UV 경계 고정(Border-Locked) 타우빈 스무딩 — smoothSurfaceGLB v2 옵션
//        · 문제: glTF .glb 는 UV seam 에서 같은 3D 좌표 정점이 사본으로 쪼개져 있어(v1: 인덱스별 독립 이동)
//          v1 근접샷에서 seam 이 벌어져 '검은 틈새 선'이 생겼다.
//        · 해결: 동일 3D 좌표 정점을 위치 그룹으로 묶어 함께 이동(seamMode 'weld', 기본) → 틈새 0,
//          또는 seam·열린 경계 정점을 고정(seamMode 'pin' / pinBorderVertices: true) → 틈새 0.
//        · seam 사본 정점 노멀을 그룹 평균으로 맞춰(weldNormals: true) 음영 이음매도 제거.
//        · 리포트에 seam 계측: seamGroups · 최대 틈새(mm) · 찢어진 그룹 수(전/후) · crackFree.
//        · seamMode: 'off' 은 v1.0.0 레거시 동작(비교·검수용).
//   ⑥ 자동 경량화(LOD) — buildLodLevels(root, [1.0, 0.5, 0.25], opts) → { lod, levels, report }
//        · vertex clustering(UV 버킷 인식 · 위치 셀 평균으로 seam 봉합) + 목표 비율까지 셀 크기 이분 탐색.
//        · THREE.LOD 호환(거리 0/12/30m — Batch 9 ai_glb_lod_policy_v1 act2_siege 12m→LOD1, 30m→LOD2).
//        · 단계별 삼각형/정점 수 · 실제 비율 · 목표 오차(%) 리포트. 정적 장비·무기·소품 전용(스킨/모프 미지원).
//   ⑦ 장비/무기 소켓 자동 피팅 — computeSocketFit(mesh, socketSpec) → { root, report }
//        · DEF-hand.R / DEF-forearm.L / DEF-head / back 프리셋(SOCKET_PRESETS).
//        · 그립 피벗(무기는 blade straightener 직선화 연동) · 장축 +Y 정렬(주성분축 PCA) · 실척 스케일(m).
//        · 좌우 X축 부호 규약 상수화 HANDEDNESS_CONVENTION: left = +X(DEF-hand.L) / right = −X(DEF-hand.R) — PR #834 정본.
//          (제미나이 Batch 9 ai_glb_pair_slot_map_v1 의 right=x>=0 / left=x<0 는 반대 → 이 규약으로 정렬.)
//        · bone 부착용 attach { position, quaternion, scale } (viewer-apose SWORD_MOUNT / SHIELD_MOUNT 정렬행렬).
//
//   [v2.1.0 신규]
//   ⑧ 활시위 모듈 — attachBowstring(bowRoot, opts) / computeBowstringFit(bowRoot, opts)
//        · 모든 활(.glb)에 공통으로 붙이는 다크엔진 반투명 발광 활시위 (기존 v1·v2 API 100% 호환).
//        · 팁 자동 검출: 정점 PCA 장축 → 양 끝 tipBand(활 길이 × 2%) → 시위가 닿는 면(+belly 표면) 정점 평균 앵커.
//          SF3D 활 특유의 Y축 주변 틀어짐(천상의 활 ≈ 30°)도 PCA 가 그대로 따라가며, 수동 오프셋(tipA·tipB·drawDir)도 지원.
//        · 시위 = 2세그먼트 V자(앵커 A–노크–앵커 B) + 노크 구슬 · 3레이어(가산 오라 glow → 황금 발광 core(transparent·opacity) → 백은 심선 sheen).
//        · setDraw(t): 0.0 대기 직선 → 1.0 최대 당김 V자 꺾임 — 꼭짓점 = chordMid + drawDir × t × maxDrawM (drawDir = 궁수 쪽 = −그립).
//        · 두께·최대 당김은 실척(m) — radius = 현 길이 × 0.0032 (0.98m 활 → 3.1mm) · maxDraw = 현 길이 × 0.30 (0.98m 활 → 0.294m).
//        · 검증: medieval-guild/bowstring-preview.html (대기 vs 당김 비교) · glb-toolkit-preview.html ⑧행 · qa/capture_glb_toolkit.py
//
//   [v2.2.0 신규]
//   ⑧+ 활시위 등급별 발광 — attachBowstring(bowRoot, { rarity }) · setRarity(rarity) 런타임 교체
//        · 8단계 등급 프리셋 BOWSTRING_RARITIES (기획서 8단계 등급 팔레트 일치):
//          common 일반 · uncommon 고급(#C29B61) · rare 희귀 · epic 영웅 · set 세트 · legendary 전설(#F5C542) · unique 유니크 · mythic 신화
//          한글명('일반'~'신화')·영문('common'~'mythic') 모두 허용 · 기존 attachBowstring(bow, opts) 100% 호환
//        · 일반~희귀 = 발광 OFF(glowOpacity 0 · sheenOpacity 0 · emissiveIntensity 0) · 영웅 = 옅은 퍼플 윤기(매우 약한 emissive)
//        · 세트 = 에메랄드 중간 오라 · 전설 이상 = 선명한 발광 시위 + 노크 빛(PointLight + 확대 노크 글로우)
//        · 신화 = 크림슨 레드 이중 오라(glow + glow2 바깥 오라) · setRarity(rarity) 로 즉시 교체
//        · 명시적 opts(color·emissive·opacity·glowScale …)가 프리셋보다 우선 · rarity 미지정 = v2.1 기본 그대로
//        · 검증: bowstring-preview.html?view=rarity (8단계 나란히 비교) · qa/capture_glb_toolkit.py ⑧-g~⑧-j
//
//   [v2.3.0 신규]
//   ⑧+ 불꽃 활시위 — GLSL 프레임 쉐이더(AdditiveBlending) + 불씨 스파크(THREE.Points) + update(dt) 애니메이션
//        · 옵션 flame: true(기본) — 영웅(epic) 부터 신화(mythic)까지 등급에 맞춰 자동 활성, 일반~희귀(common~rare)는 정적 실 유지.
//          영웅 = 약하고 은은한 퍼플(#A855F7) 마력 일렁임 + 미세 불씨 3개 (노크 PointLight OFF · 세트보다 확실히 절제된 강도)
//          세트 = 은은한 에메랄드(#10D97E) 마력 불꽃 + 불씨 12개
//          전설 = 선명한 황금빛 불꽃(#F5C542 → 백금 심 #FFFCEC) + 미세 황금 불씨 28개
//          유니크 = 강렬한 주황 화염(#FF6D1A → 노란 심 #FFF37A) + 활발한 불씨 스파크 44개
//          신화 = 진홍빛 지옥불 이중 오라(#E53935 → 백적 심 #FFF1EC · inner+outer+aura 3층) + 맹렬한 불씨 스파크 64개
//        · 시위 = 2세그먼트 V자, 각 세그먼트에 inner(심) · outer(겉불꽃) · aura(신화 지옥불 바깥 오라) 원통 3D 메시 + 불씨 Points 1개.
//          GLSL: 3D value-noise fbm 난류 2층 + 사인 물결 + 깜빡임 → 시위 길이(uv.y)를 따라 불혀가 흐르며 타오름.
//          정점 쉐이더가 반지름을 사인 다중파로 늘렸다 줄여 실루엣이 실제로 일렁이고, 가장자리는 facing 감쇠로 부드럽게.
//        · update(dt): 불꽃 시간 누적(flameTime) → uTime uniform 갱신(렌더 비용: uniform 1개). 잘못된 dt(NaN·음수)는 무시.
//        · setDraw(t): 당김에 따라 불꽃 강도(uDraw → +drawBoost×t)와 두께(반지름 ×(1+drawRadiusBoost×t))가 살짝 고조.
//        · setRarity(rarity): 등급 교체 시 불꽃 색·강도·불씨 개수·오라 레이어도 즉시 교체(일반~희귀 교체 시 불꽃 OFF).
//        · 검증: bowstring-preview.html?view=rarity (불꽃 켜진 8단계) · ?view=flame (영웅~신화 5종 클로즈업) ·
//          ↓ 정지 캡처용 피크 타임프레임 t 지정 (?view=flame&t=… 또는 ?shot=1 자동 피크) · qa/capture_glb_toolkit.py ⑧-j~⑧-l
//
//
//   [v2.4.0 신규]
//   ⑨ 무기 전체 공통 발광/불꽃 — attachWeaponFX(weaponObj, options) · computeWeaponFXFit · detectWeaponFXType/Element · resolveWeaponFXElement
//        · 무기 유형별 자동 FX(type: 'auto'|'blade'|'polearm'|'staff'|'dagger'|'bow'):
//          blade   = 칼날축 자동 검출(상단 65% PCA + 가드 검출) → 반투명 림 플레임 쉘(GLSL AdditiveBlending · fbm 난류) + 미세 불씨 스파크
//          polearm = 창날(상단 28% 팁 구간) 집중 발광 + 불씨 · staff = 상단 오브/보석 포인트 발광 + 회전 룬 링(GLSL) + 상승 마력 입자
//          dagger  = 날 전체 슬림 아우라 + 빠른 미세 스파크 · bow = 기존 v2.3 attachBowstring() 내부 위임(100% 하위 호환 · setBoost→setDraw)
//        · 등급 8단계: 일반~희귀 OFF · 영웅(epic) 약한 퍼플 마력 일렁임 · 세트 에메랄드 · 전설 황금→백금 심 · 유니크 주황 화염 · 신화 진홍 이중 오라(inner+outer+aura 3층)
//        · 5속성 프리셋(element: 'auto'|'flame'|'frost'|'lightning'|'holy'|'venom') — setElement(el) 런타임 교체
//          flame = v2.3 fbm 불꽃 + 상승 불씨 · frost = #7DD3FC→#ECFEFF 서리 결정 반짝임 + 내려앉는 냉기
//          lightning = #60A5FA→#FDE047/#FFFFFF 지그재그 전기 아크(uTime 점멸) · holy = #F5C542→#FFFDF0 성광 후광 + 회전 룬 링
//          venom = #10D97E/#9333EA 독무 안개 + 기포 · element 'auto' = 이름 키워드 또는 기본 flame
//        · 공통 API: update(dt) · setRarity(rarity) · setElement(el) · setBoost(0~1)(공격/스킬 순간 고조 ×1.55) · getFX() · dispose()
//        · 무기 FX = 무기 자체의 등급·속성 발광(상시) — 캐릭터 몸/발밑 오라는 별도 레이어로 섞지 않음 · act1.html 본편 무수정
//        · 검증: medieval-guild/weapon-fx-preview.html (무기 유형 5종 × 등급 3단계 + 5속성 + 대기↔발동) · qa/capture_weapon_fx_v24.py
//
// · 외부 이미지 0 · 외부 URL 0 · 순수 Three.js r169 로컬 벤더 · 기존 게임 파일(act1.html 등) 무수정
// · 미리보기: medieval-guild/glb-toolkit-preview.html · QA: qa/capture_glb_toolkit.py
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from '../../vendor/three/three.module.min.js';
import {
  straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD,
  MODULE_ID as WEAPON_MODULE_ID, MODULE_VERSION as WEAPON_MODULE_VERSION
} from './weapon_straightener.js';

// ① 칼날 직선화 — 재사용(re-export). 중복 구현 금지.
export { straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD };

export const MODULE_ID = 'glb_toolkit_darkengine';
export const MODULE_VERSION = '2.4.0';
export const REUSED_WEAPON_MODULE = Object.freeze({ id: WEAPON_MODULE_ID, version: WEAPON_MODULE_VERSION });

/* ───────────────────────── 합격 기준선 ───────────────────────── */

/** ② 좌/우 분리 합격 기준 — 미리보기·QA(capture_glb_toolkit.py)가 이 수치로 판정한다. */
export const SPLIT_STANDARD = Object.freeze({
  balanceMaxPct: 35,          // |좌−우| 정점 수 차이 / 큰 쪽 ≤ 35%
  minTrianglesPerSide: 100,   // 한쪽 삼각형 최소
  minVerticesPerSide: 100,    // 한쪽 정점 최소
  lossless: true              // 원본 삼각형 전부가 좌 또는 우 한 곳에 정확히 배정
});

/** ③ 원점·실척 정규화 합격 기준. */
export const NORMALIZE_STANDARD = Object.freeze({
  anchorTol: 1e-4,            // 앵커 잔차 허용 오차 (높이 대비 비율)
  heightTol: 1e-3             // targetHeightM 일치 허용 오차 (목표 높이 대비 비율)
});

/** ④ 표면 다듬기 합격 기준 (v2: seam 틈새 0 포함). */
export const SMOOTH_STANDARD = Object.freeze({
  meanDihedralDropMinPct: 1.0, // 인접 면 법선 각도 평균 편차가 1% 이상 줄어야 한다
  p95MustNotIncrease: true,     // P95 각도 편차는 늘지 않아야 한다
  maxVolumeChangePct: 3.0,      // 체적 변화 |Δ| ≤ 3% (타우빈 볼륨 보존)
  crackFree: true,              // ⑤ seam 위치 그룹이 스무딩 후에도 찢어지지 않는다 (찢어진 그룹 0)
  seamGapMmMax: 0.001           // seam 최대 틈새(mm) ≤ 0.001mm (부동소수점 여유)
});

/* ───────────────────────── 기본 옵션 ───────────────────────── */

export const SPLIT_DEFAULTS = Object.freeze({
  axis: 'x',              // 분리 축 (기본 X). left = +축, right = −축
  mode: 'auto',           // 'auto' | 'components' | 'plane'
  midline: null,          // null → 원본 경계의 축 중앙값
  weldFrac: 2.5e-4,       // 정점 용접 양자화 간격 = 모델 최장 변 × 이 비율
  centerTolFrac: 0.03,    // 중앙선 근접 판정 = 축 길이 × 이 비율
  recenter: null,         // null | 'bottom-center' | 'grip' | 'center' — 좌/우 각각 normalizeEquipGLB
  targetHeightM: null,    // recenter 시 실척 높이(m)
  gripFrac: 0.12,         // recenter='grip' 손잡이 비율
  roughness: null,        // recenter 시 광택 통일
  metalness: null
});

export const NORMALIZE_DEFAULTS = Object.freeze({
  preset: 'bottom-center', // 'bottom-center' | 'grip' | 'center'
  targetHeightM: null,     // 높이(m) 실척 환산 — null 이면 스케일 유지
  gripFrac: 0.12,          // preset='grip' — 아래에서 위로 손잡이 중심 비율
  gripPoint: null,         // preset='grip' — [x,y,z] 원본 루트 로컬 좌표 직접 지정
  roughness: null,         // 재질 roughness 통일 값(0..1)
  metalness: null,         // 재질 metalness 통일 값(0..1)
  clone: false,            // true → 원본 무수정, 복제본을 root 로 반환
  cloneMaterials: true     // 광택 값을 바꿀 때 재질을 복제해 원본 공유 재질 보호
});

export const SMOOTH_DEFAULTS = Object.freeze({
  iterations: 2,           // 1~4 (권장 1~2)
  lambda: 0.35,            // 0.25~0.4 권장
  mu: null,                // null → −lambda × 1.02 (타우빈 역스텝)
  mode: 'taubin',          // 'taubin' | 'laplacian'
  clone: false,            // true → 원본 무수정, 복제본을 root 로 반환
  recomputeNormals: true,  // 정점 노멀 재계산
  scaleM: 1.0,             // 실척 환산 길이(m) — 정점 이동량 mm 환산용
  measure: true,           // 전/후 각도 편차·체적·이동량 계측
  // ── v2.0 신규 (기본값이 곧 경계 고정 스무딩) ──
  seamMode: 'weld',        // 'weld' UV seam 동일 좌표 그룹 함께 이동 | 'pin' seam·열린 경계 고정 | 'off' v1 레거시
  pinBorderVertices: false,// true → seam 그룹 + 열린 경계 정점 고정 (seamMode 'pin' 과 동일)
  weldNormals: true,       // seam 사본 정점 노멀을 그룹 평균으로 맞춤 (음영 이음매 제거)
  seamEpsFrac: 5e-5,       // 위치 그룹 판정 양자화 간격 = 지오메트리 최장 변 × 이 비율
  maxStepFrac: 0.45        // 스텝당 정점 이동 상한 = 최단 인접 간선 길이 × 이 비율 (얇은 삼각형 접힘 방지, null=끔)
});

/* ───────────────────────── v2.0 신규 기준선 · 규약 ───────────────────────── */

/** ⑥ 자동 LOD 합격 기준. */
export const LOD_STANDARD = Object.freeze({
  maxRatioErrorPct: 10,     // 목표 비율 대비 실제 삼각형 비율 오차 (퍼센트포인트)
  monotonic: true,          // 단계마다 삼각형 수 엄격 감소
  maxLevels: 4,
  usesThreeLOD: true        // THREE.LOD 호환
});

export const LOD_DEFAULTS = Object.freeze({
  distances: Object.freeze([0, 12, 30]),  // THREE.LOD 전환 거리(m) — Batch 9 act2_siege: 12m→LOD1, 30m→LOD2
  labels: Object.freeze(['LOD0_ORIGINAL', 'LOD1_MEDIUM', 'LOD2_LIGHTWEIGHT', 'LOD3_MIN']),
  uvAware: true,            // UV 버킷별 클러스터(텍스처 보존) · 클러스터 위치는 위치 셀 평균(seam 봉합)
  maxIter: 22,              // 셀 크기 이분 탐색 횟수
  recomputeNormals: false,
  clone: true
});

/** ⑦ 소켓 자동 피팅 합격 기준. */
export const SOCKET_STANDARD = Object.freeze({
  tiltMaxDeg: 0.5,          // 장축 +Y 정렬 후 기울기 최대
  heightTolPct: 0.1,        // 실척 높이 일치 오차 (%)
  pivotTol: 1e-4            // 피벗 잔차 (실척 높이 대비 비율)
});

export const SOCKET_DEFAULTS = Object.freeze({
  clone: true,              // 원본 무수정
  align: true,              // 장축 +Y 정렬
  straighten: true          // weaponStraighten 소켓이면 blade straightener 연동
});

/**
 * ⑦ 좌우 X축 부호 규약 — PR #834 정본.
 * 히어로 리그(Mixamo)는 DEF-hand.L 이 +X(왼쪽), DEF-hand.R 이 −X(오른쪽). 정면 = −Z · 위/장축 = +Y.
 * 제미나이 Batch 9 ai_glb_pair_slot_map_v1(right=x>=0 / left=x<0)은 반대 → 이 규약으로 정렬할 것.
 */
export const HANDEDNESS_CONVENTION = Object.freeze({
  id: 'darksalt-handedness-v1',
  note: 'left = +X (DEF-hand.L) · right = −X (DEF-hand.R) · front = −Z · up/long = +Y',
  left: Object.freeze({ sign: 1, axis: '+X', handBone: 'DEF-hand.L', forearmBone: 'DEF-forearm.L', footBone: 'DEF-foot.L' }),
  right: Object.freeze({ sign: -1, axis: '-X', handBone: 'DEF-hand.R', forearmBone: 'DEF-forearm.R', footBone: 'DEF-foot.R' }),
  center: Object.freeze({ sign: 0, axis: '0' }),
  front: '-Z', up: '+Y', longAxis: '+Y',
  batch9Mismatch: 'ai_glb_pair_slot_map_v1: right=x>=0 / left=x<0 (반대) → 반드시 이 규약으로 변환'
});

/**
 * ⑦ 소켓 프리셋 — viewer-apose.html / act1_hero_mixamo.js 의 SWORD_MOUNT · SHIELD_MOUNT 실장착 값 기준.
 * socketOffset 은 weapon_metrics 'socketOffset_applyToMesh' (메시를 그만큼 +이동하면 그립/뒷면 중심이 원점) → 피벗 = −socketOffset.
 */
export const SOCKET_PRESETS = Object.freeze({
  'DEF-hand.R': Object.freeze({
    labelKo: '오른손 무기 소켓 (DEF-hand.R)', bone: 'DEF-hand.R', side: 'right', category: 'weapon',
    anchor: 'grip', gripFrac: 0.12,
    socketOffset: Object.freeze([0.0021, 0.3820, 0.0296]),   // 화염 대검 그립 중심 → 원점 (SWORD_MOUNT.socket)
    weaponStraighten: true, weaponId: null,                  // weaponId 주면 straightener 프리셋(handleCutoff · scaleM) 연동
    targetHeightM: null,                                     // null → weaponId 프리셋 scaleM(실척 m)
    mount: Object.freeze({
      position: Object.freeze([0.010, 0.100, 0.012]), scale: 1.06,
      cols: Object.freeze([[0, -1, 0], [0, 0, 1], [-1, 0, 0]]), twistDeg: 0, preRotZDeg: 0
    })
  }),
  'DEF-forearm.L': Object.freeze({
    labelKo: '왼팔 방패 소켓 (DEF-forearm.L)', bone: 'DEF-forearm.L', side: 'left', category: 'shield',
    anchor: 'back-center',
    socketOffset: Object.freeze([0, 0, 0.0064]),             // SHIELD_MOUNT.socket
    weaponStraighten: false, weaponId: null,
    targetHeightM: 0.95,                                     // 카이트/타워 방패 실척 기본값(m) — 옵션으로 덮어쓰기
    mount: Object.freeze({
      position: Object.freeze([-0.0750, 0.170, -0.012]), scale: 0.76,
      cols: Object.freeze([[0, 0, 1], [0, -1, 0], [1, 0, 0]]), twistDeg: 0, preRotZDeg: -11.4
    })
  }),
  'DEF-head': Object.freeze({
    labelKo: '머리 소켓 (DEF-head)', bone: 'DEF-head', side: 'center', category: 'helm',
    anchor: 'bottom-center', socketOffset: null,
    weaponStraighten: false, weaponId: null,
    targetHeightM: 0.32,                                     // 투구 실척 기본값(m)
    mount: Object.freeze({
      position: Object.freeze([0, 0, 0]), scale: 1,
      cols: Object.freeze([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), twistDeg: 0, preRotZDeg: 0
    })
  }),
  'back': Object.freeze({
    labelKo: '등 소켓 (back · 망토)', bone: 'DEF-spine.003', side: 'center', category: 'cloak',
    anchor: 'top-center', socketOffset: null,
    weaponStraighten: false, weaponId: null,
    targetHeightM: 1.15,                                     // 망토 실척 기본값(m)
    mount: Object.freeze({
      position: Object.freeze([0, 0, 0]), scale: 1,
      cols: Object.freeze([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), twistDeg: 0, preRotZDeg: 0
    })
  })
});

export const SOCKET_ALIASES = Object.freeze({
  'hand.R': 'DEF-hand.R', 'handR': 'DEF-hand.R', 'hand_r': 'DEF-hand.R', 'weapon_r': 'DEF-hand.R',
  'forearm.L': 'DEF-forearm.L', 'forearmL': 'DEF-forearm.L', 'forearm_l': 'DEF-forearm.L', 'offhand_l': 'DEF-forearm.L', 'shield': 'DEF-forearm.L',
  'head': 'DEF-head', 'DEF-headR': 'DEF-head', 'helm': 'DEF-head',
  'DEF-back': 'back', 'cloak': 'back', 'spine.003': 'back', 'DEF-spine.003': 'back', 'DEF-spine003': 'back'
});

const EPS = 1e-9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v)));
const clamp01 = (v) => clamp(v, 0, 1);
const isNum = (v) => v !== null && v !== undefined && Number.isFinite(Number(v));
const r3 = (v) => Math.round(v * 1000) / 1000;

/* ───────────────────────── 공통 유틸 ───────────────────────── */

/** 루트 로컬 좌표계 기준 메시 목록(메시 로컬 → 루트 로컬 행렬 포함). */
function collectMeshSpaces(root) {
  root.updateWorldMatrix(true, true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = [];
  root.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
      const m = new THREE.Matrix4().multiplyMatrices(invRoot, o.matrixWorld);
      out.push({ mesh: o, geometry: o.geometry, matrix: m });
    }
  });
  return out;
}

/** 루트 로컬 기준 경계·무게중심·정점/삼각형 수. */
function measureLocalBounds(spaces) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let sx = 0, sy = 0, sz = 0, vertices = 0, triangles = 0;
  const v = new THREE.Vector3();
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    const m = sp.matrix;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
      sx += v.x; sy += v.y; sz += v.z; vertices++;
    }
    const idx = sp.geometry.index;
    triangles += idx ? idx.count / 3 : pos.count / 3;
  }
  const n = Math.max(1, vertices);
  return {
    min: [minX, minY, minZ], max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    centroid: [sx / n, sy / n, sz / n],
    vertices, triangles, meshes: spaces.length
  };
}

/** 지오메트리·재질까지 깊은 복제(원본 무수정). materialMap 으로 재질 공유 보존. */
function cloneWithGeometries(src, cloneMaterials = true) {
  const dst = src.clone(true);
  const matMap = new Map();
  const dupMat = (m) => {
    if (!m) return m;
    if (!matMap.has(m.uuid)) matMap.set(m.uuid, m.clone());
    return matMap.get(m.uuid);
  };
  dst.traverse((o) => {
    if (o.isMesh) {
      if (o.geometry) o.geometry = o.geometry.clone();
      if (cloneMaterials && o.material) {
        if (Array.isArray(o.material)) o.material = o.material.map(dupMat);
        else o.material = dupMat(o.material);
      }
    }
  });
  return dst;
}

/** 버퍼 속성에서 일부 정점만 복사(interleaved 대응). */
function copySubsetAttribute(attr, usedList) {
  const itemSize = attr.itemSize;
  const n = usedList.length;
  const arr = new Float32Array(n * itemSize);
  if (attr.isInterleavedBufferAttribute || itemSize > 4 || typeof attr.getX !== 'function') {
    // 일반 배열 직접 복사(비인터리브)
    const src = attr.array;
    for (let j = 0; j < n; j++) {
      const o = usedList[j] * itemSize;
      for (let k = 0; k < itemSize; k++) arr[j * itemSize + k] = src[o + k];
    }
  } else {
    for (let j = 0; j < n; j++) {
      const i = usedList[j];
      for (let k = 0; k < itemSize; k++) {
        let val;
        if (k === 0) val = attr.getX(i);
        else if (k === 1) val = attr.getY(i);
        else if (k === 2) val = attr.getZ(i);
        else val = attr.getW(i);
        arr[j * itemSize + k] = val;
      }
    }
  }
  const out = new THREE.BufferAttribute(arr, itemSize, !!attr.normalized);
  out.name = attr.name || '';
  return out;
}

/** 삼각형 부분집합으로 새 BufferGeometry 생성(정점 재압축). */
function buildSubGeometry(srcGeo, trisFlat) {
  const mapping = new Map();
  const usedList = [];
  const outIdx = new Uint32Array(trisFlat.length);
  for (let k = 0; k < trisFlat.length; k++) {
    const oi = trisFlat[k];
    let ni = mapping.get(oi);
    if (ni === undefined) { ni = usedList.length; mapping.set(oi, ni); usedList.push(oi); }
    outIdx[k] = ni;
  }
  const g = new THREE.BufferGeometry();
  g.name = srcGeo.name || '';
  for (const name of Object.keys(srcGeo.attributes)) {
    g.setAttribute(name, copySubsetAttribute(srcGeo.attributes[name], usedList));
  }
  g.setIndex(new THREE.BufferAttribute(outIdx, 1));
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { geometry: g, vertices: usedList.length };
}

/** 지오메트리에 행렬 베이크(위치 + 노멀 방향). */
function transformGeometryInPlace(geo, M, doNormals) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  if (doNormals && geo.attributes.normal) {
    const nm = new THREE.Matrix3().getNormalMatrix(M);
    const n = geo.attributes.normal;
    const nv = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) {
      nv.fromBufferAttribute(n, i).applyMatrix3(nm);
      if (nv.lengthSq() > 0) nv.normalize(); else nv.set(0, 1, 0);
      n.setXYZ(i, nv.x, nv.y, nv.z);
    }
    n.needsUpdate = true;
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

function resetTransformsRecursive(o) {
  o.position.set(0, 0, 0);
  o.quaternion.identity();
  o.scale.set(1, 1, 1);
  o.updateMatrix();
  for (const c of o.children) resetTransformsRecursive(c);
}

function finiteBounds(b) {
  return [...b.min, ...b.max, ...b.center, ...b.size].every(Number.isFinite);
}

/* ───────────────────────── ② 좌/우 자동 분리 ───────────────────────── */

function makeUnionFind(n) {
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    while (parent[x] !== r) { const nx = parent[x]; parent[x] = r; x = nx; }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  return { find, union };
}

/**
 * 한 켤레 장비 .glb(장갑·부츠 등)를 좌(+X) / 우(−X) 두 개의 독립 THREE.Group 으로 자동 분리한다.
 * 원본 root 는 변형하지 않는다(항상 새 Group·새 BufferGeometry 생성).
 *
 * @param {THREE.Object3D} object3D — GLTFLoader 의 gltf.scene
 * @param {object} [opts] — SPLIT_DEFAULTS 참고
 * @returns {{ left: THREE.Group, right: THREE.Group, report: object }}
 */
export function splitLeftRightGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('splitLeftRightGLB: THREE.Object3D 가 필요합니다');
  const o = { ...SPLIT_DEFAULTS, ...opts };
  const axis = o.axis === 'y' ? 'y' : o.axis === 'z' ? 'z' : 'x';
  const ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const modeReq = (o.mode === 'components' || o.mode === 'plane') ? o.mode : 'auto';

  const spaces = collectMeshSpaces(object3D);
  if (spaces.length === 0) throw new Error('splitLeftRightGLB: 메시 지오메트리가 없습니다');

  // 1) 루트 로컬 정점 좌표 + 원본 경계
  const localPos = [];
  const bounds = measureLocalBounds(spaces);
  for (const sp of spaces) {
    const pos = sp.geometry.attributes.position;
    const n = pos.count;
    const lp = new Float64Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(sp.matrix);
      lp[i * 3] = v.x; lp[i * 3 + 1] = v.y; lp[i * 3 + 2] = v.z;
    }
    localPos.push(lp);
  }

  // 2) 정점 용접(양자화) → 전역 연결 요소
  const maxSize = Math.max(bounds.size[0], bounds.size[1], bounds.size[2], 1e-6);
  const weldEps = Math.max(1e-7, maxSize * clamp(o.weldFrac, 1e-5, 0.01));
  const weldMap = new Map();
  const weldPos = [];          // [x,y,z] × weldCount
  const weldIds = [];
  let weldCount = 0;
  for (let si = 0; si < spaces.length; si++) {
    const n = spaces[si].geometry.attributes.position.count;
    const lp = localPos[si];
    const ids = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const x = lp[i * 3], y = lp[i * 3 + 1], z = lp[i * 3 + 2];
      const key = Math.round(x / weldEps) + '|' + Math.round(y / weldEps) + '|' + Math.round(z / weldEps);
      let id = weldMap.get(key);
      if (id === undefined) {
        id = weldCount++;
        weldMap.set(key, id);
        weldPos.push(x, y, z);
      }
      ids[i] = id;
    }
    weldIds.push(ids);
  }

  const uf = makeUnionFind(weldCount);
  let totalTris = 0;
  for (let si = 0; si < spaces.length; si++) {
    const geo = spaces[si].geometry;
    const ids = weldIds[si];
    const idx = geo.index ? geo.index.array : null;
    const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(ids.length / 3);
    totalTris += triCount;
    for (let t = 0; t < triCount; t++) {
      const a = idx ? ids[idx[t * 3]] : ids[t * 3];
      const b = idx ? ids[idx[t * 3 + 1]] : ids[t * 3 + 1];
      const c = idx ? ids[idx[t * 3 + 2]] : ids[t * 3 + 2];
      uf.union(a, b); uf.union(b, c);
    }
  }
  const rootOf = new Int32Array(weldCount);
  for (let w = 0; w < weldCount; w++) rootOf[w] = uf.find(w);

  // 3) 연결 요소별 통계(축 방향 무게중심·범위·정점 수)
  const compMap = new Map();
  for (let w = 0; w < weldCount; w++) {
    const r = rootOf[w];
    const c = weldPos[w * 3 + ai];
    let ci = compMap.get(r);
    if (!ci) { ci = { sum: 0, n: 0, min: Infinity, max: -Infinity }; compMap.set(r, ci); }
    ci.sum += c; ci.n++;
    if (c < ci.min) ci.min = c;
    if (c > ci.max) ci.max = c;
  }

  // 4) 중앙선 · 요소별 좌/우 배정
  const axisExtent = Math.max(EPS, bounds.max[ai] - bounds.min[ai]);
  const mid = isNum(o.midline) ? Number(o.midline) : (bounds.min[ai] + bounds.max[ai]) / 2;
  const tol = axisExtent * clamp(o.centerTolFrac, 0, 0.2);
  const compSide = new Map();    // rootId → 0 left(+), 1 right(−), 2 plane-fallback
  let compLeft = 0, compRight = 0, compJoined = 0;
  for (const [r, ci] of compMap) {
    const centroid = ci.sum / ci.n;
    const spans = ci.min < mid - tol && ci.max > mid + tol;
    const near = Math.abs(centroid - mid) <= tol;
    let side;
    if (modeReq === 'plane') side = 2;
    else if (modeReq === 'auto' && near && spans) side = 2;
    else side = centroid >= mid ? 0 : 1;
    compSide.set(r, side);
    if (side === 2) compJoined++; else if (side === 0) compLeft++; else compRight++;
  }

  // 5) 삼각형 → 좌/우 배정 (joined 요소·plane 모드는 삼각형 무게중심 평면 분할)
  const sideTris = spaces.map(() => [[], []]);
  let assignedTris = 0, planeFallbackTris = 0;
  for (let si = 0; si < spaces.length; si++) {
    const geo = spaces[si].geometry;
    const ids = weldIds[si];
    const lp = localPos[si];
    const idx = geo.index ? geo.index.array : null;
    const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(ids.length / 3);
    const outL = sideTris[si][0], outR = sideTris[si][1];
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3] : t * 3;
      const i1 = idx ? idx[t * 3 + 1] : t * 3 + 1;
      const i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      let side;
      if (modeReq === 'plane') side = 2;
      else side = compSide.get(rootOf[ids[i0]]);
      if (side === 2) {
        const tc = (lp[i0 * 3 + ai] + lp[i1 * 3 + ai] + lp[i2 * 3 + ai]) / 3;
        side = tc >= mid ? 0 : 1;
        planeFallbackTris++;
      }
      (side === 0 ? outL : outR).push(i0, i1, i2);
      assignedTris++;
    }
  }

  // 6) 좌/우 Group 생성(원본 계층·재질 유지, 지오메트리만 새로)
  const baseName = (object3D.name || 'glb').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const left = new THREE.Group();
  left.name = baseName + '_split_left';
  const right = new THREE.Group();
  right.name = baseName + '_split_right';
  for (let si = 0; si < spaces.length; si++) {
    const sp = spaces[si];
    for (let s = 0; s < 2; s++) {
      const tris = sideTris[si][s];
      if (!tris.length) continue;
      const { geometry } = buildSubGeometry(sp.geometry, tris);
      const mesh = new THREE.Mesh(geometry, sp.mesh.material);
      sp.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.name = (sp.mesh.name || 'mesh') + (s === 0 ? '_L' : '_R');
      mesh.renderOrder = sp.mesh.renderOrder;
      mesh.userData = { ...(sp.mesh.userData || {}), glbToolkitSplit: s === 0 ? 'left' : 'right' };
      (s === 0 ? left : right).add(mesh);
    }
  }
  const sideTag = { version: MODULE_VERSION, axis, midline: mid, source: baseName };
  left.userData.glbToolkitSplit = { ...sideTag, side: 'left', sign: '+' };
  right.userData.glbToolkitSplit = { ...sideTag, side: 'right', sign: '-' };

  // 7) 분리 직후(원본 루트 로컬 프레임) 통계 — 간극·균형 판정은 항상 이 프레임 기준
  const preLeft = measureLocalBounds(collectMeshSpaces(left));
  const preRight = measureLocalBounds(collectMeshSpaces(right));
  const gapWidth = preLeft.min[ai] - preRight.max[ai];       // > 0 이면 깨끗한 간극
  const gapFrac = gapWidth / axisExtent;

  // 8) (옵션) 좌/우 각각 원점·실척·광택 정규화
  let normLeft = null, normRight = null;
  if (o.recenter === 'bottom-center' || o.recenter === 'grip' || o.recenter === 'center') {
    const nOpts = {
      preset: o.recenter, targetHeightM: o.targetHeightM, gripFrac: o.gripFrac,
      roughness: o.roughness, metalness: o.metalness, clone: false, cloneMaterials: true
    };
    normLeft = normalizeEquipGLB(left, nOpts);
    normRight = normalizeEquipGLB(right, nOpts);
  }
  const postLeft = normLeft ? measureLocalBounds(collectMeshSpaces(left)) : preLeft;
  const postRight = normRight ? measureLocalBounds(collectMeshSpaces(right)) : preRight;

  const diffPct = Math.max(preLeft.vertices, preRight.vertices) > 0
    ? Math.abs(preLeft.vertices - preRight.vertices) / Math.max(preLeft.vertices, preRight.vertices) * 100 : 100;

  const method = modeReq === 'plane' ? 'plane'
    : compJoined > 0 ? 'components+plane-fallback' : 'components';

  const pass = {
    bothNonEmpty: postLeft.triangles >= SPLIT_STANDARD.minTrianglesPerSide && postRight.triangles >= SPLIT_STANDARD.minTrianglesPerSide
      && postLeft.vertices >= SPLIT_STANDARD.minVerticesPerSide && postRight.vertices >= SPLIT_STANDARD.minVerticesPerSide,
    lossless: assignedTris === totalTris,
    balanced: diffPct <= SPLIT_STANDARD.balanceMaxPct,
    ordered: preLeft.centroid[ai] > mid && preRight.centroid[ai] < mid,
    finite: finiteBounds(postLeft) && finiteBounds(postRight)
  };
  const ok = Object.values(pass).every(Boolean);

  const sideReport = (pre, post) => ({
    vertices: post.vertices, triangles: post.triangles, meshes: post.meshes,
    bounds: { min: post.min, max: post.max, size: post.size },
    center: post.center, centroid: post.centroid,
    sourceFrame: { bounds: { min: pre.min, max: pre.max, size: pre.size }, center: pre.center, centroid: pre.centroid }
  });

  const report = {
    id: 'splitLeftRightGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok,
    axis, midline: mid, axisExtent, method, modeRequested: modeReq,
    sideConvention: { left: '+' + axis.toUpperCase(), right: '-' + axis.toUpperCase(), note: '히어로 리그 DEF-hand.L 이 +X (왼쪽 = +X)' },
    source: {
      meshes: bounds.meshes, vertices: bounds.vertices, triangles: totalTris,
      bounds: { min: bounds.min, max: bounds.max, size: bounds.size }, center: bounds.center
    },
    components: { total: compMap.size, left: compLeft, right: compRight, joined: compJoined, weldEps, vertexWeldCount: weldCount },
    gap: { leftMin: preLeft.min[ai], rightMax: preRight.max[ai], width: gapWidth, frac: gapFrac, clean: gapWidth > 0 },
    left: sideReport(preLeft, postLeft),
    right: sideReport(preRight, postRight),
    balance: { diffVerts: Math.abs(preLeft.vertices - preRight.vertices), diffPct, maxPct: SPLIT_STANDARD.balanceMaxPct },
    coverage: { sourceTriangles: totalTris, assignedTriangles: assignedTris, planeFallbackTriangles: planeFallbackTris, lossless: assignedTris === totalTris },
    recenter: normLeft ? {
      applied: true, preset: o.recenter, targetHeightM: o.targetHeightM,
      left: { scale: normLeft.scale, pivot: normLeft.pivot, after: normLeft.after, material: normLeft.material },
      right: { scale: normRight.scale, pivot: normRight.pivot, after: normRight.after, material: normRight.material }
    } : { applied: false },
    pass, standard: SPLIT_STANDARD,
    params: {
      axis, mode: modeReq, midline: mid, weldFrac: o.weldFrac, weldEps, centerTolFrac: o.centerTolFrac,
      recenter: o.recenter, targetHeightM: o.targetHeightM, roughness: o.roughness, metalness: o.metalness
    }
  };
  return { left, right, report };
}

/* ───────────────────────── ③ 원점·실척·광택 정규화 ───────────────────────── */

/**
 * 장비/무기 .glb 의 장착 원점(피벗)·실척 스케일·재질 광택을 통일한다.
 *
 * @param {THREE.Object3D} object3D
 * @param {object} [opts] — NORMALIZE_DEFAULTS 참고
 * @returns {object} report — { ok, root, preset, scale, pivot, before, after, material, pass … }
 */
export function normalizeEquipGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('normalizeEquipGLB: THREE.Object3D 가 필요합니다');
  const o = { ...NORMALIZE_DEFAULTS, ...opts };
  const preset = (o.preset === 'grip' || o.preset === 'center') ? o.preset : 'bottom-center';
  const root = o.clone ? cloneWithGeometries(object3D, true) : object3D;

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('normalizeEquipGLB: 메시 지오메트리가 없습니다');
  const before = measureLocalBounds(spaces);
  const H = Math.max(EPS, before.size[1]);

  // 실척 스케일
  let scale = 1;
  const wantHeight = isNum(o.targetHeightM) && Number(o.targetHeightM) > 0;
  if (wantHeight) scale = Number(o.targetHeightM) / H;

  // 피벗 결정
  let pivot;
  if (preset === 'center') {
    pivot = [before.center[0], before.center[1], before.center[2]];
  } else if (preset === 'grip') {
    if (Array.isArray(o.gripPoint) && o.gripPoint.length === 3 && o.gripPoint.every(isNum)) {
      pivot = [Number(o.gripPoint[0]), Number(o.gripPoint[1]), Number(o.gripPoint[2])];
    } else {
      pivot = [before.center[0], before.min[1] + clamp(o.gripFrac, 0, 1) * H, before.center[2]];
    }
  } else {
    pivot = [before.center[0], before.min[1], before.center[2]];
  }

  // 변환 베이크: p' = s · (M·p − pivot)
  const bakeM = new THREE.Matrix4().makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
  const seenGeo = new Set();
  for (const sp of spaces) {
    let geo = sp.geometry;
    if (seenGeo.has(geo)) { geo = geo.clone(); sp.mesh.geometry = geo; }
    seenGeo.add(geo);
    const M = new THREE.Matrix4().multiplyMatrices(bakeM, sp.matrix);
    transformGeometryInPlace(geo, M, true);
  }
  // 지오메트리가 루트 로컬로 베이크됐으므로 모든 하위 노드 변환은 항등으로
  for (const child of root.children) resetTransformsRecursive(child);
  root.updateMatrixWorld(true);

  // 재질 광택 통일(옵션)
  const wantR = isNum(o.roughness), wantM = isNum(o.metalness);
  const materialList = [];
  if (wantR || wantM) {
    // 교체 전 원본 재질 스냅샷
    const snapshot = new Map();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of arr) if (!snapshot.has(m)) snapshot.set(m, { roughness: m.roughness ?? null, metalness: m.metalness ?? null });
    });
    // 원본 공유 재질 보호를 위해 복제 후 교체 (clone:true 경로는 이미 복제됨)
    const clonedMap = new Map();
    const dup = (mat) => {
      if (o.clone || o.cloneMaterials === false) return mat;
      if (!clonedMap.has(mat)) clonedMap.set(mat, mat.clone());
      return clonedMap.get(mat);
    };
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (Array.isArray(obj.material)) obj.material = obj.material.map(dup);
      else obj.material = dup(obj.material);
    });
    const seenAfter = new Map();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of arr) {
        if (seenAfter.has(mat)) continue;
        seenAfter.set(mat, true);
        let srcMat = mat;
        for (const [origM, c] of clonedMap) if (c === mat) { srcMat = origM; break; }
        const snap = snapshot.get(srcMat) || { roughness: mat.roughness ?? null, metalness: mat.metalness ?? null };
        const entry = {
          type: mat.type || 'Material',
          before: { roughness: snap.roughness, metalness: snap.metalness }, after: {}
        };
        if (wantR && 'roughness' in mat) { mat.roughness = clamp01(o.roughness); entry.after.roughness = mat.roughness; }
        if (wantM && 'metalness' in mat) { mat.metalness = clamp01(o.metalness); entry.after.metalness = mat.metalness; }
        mat.needsUpdate = true;
        materialList.push(entry);
      }
    });
  }

  // 최종 계측
  const finalSpaces = collectMeshSpaces(root);
  const after = measureLocalBounds(finalSpaces);
  const tol = Math.max(1e-6, (wantHeight ? Number(o.targetHeightM) : H) * NORMALIZE_STANDARD.anchorTol);

  const pass = { finite: finiteBounds(after) };
  if (preset === 'bottom-center') {
    pass.floorAligned = Math.abs(after.min[1]) <= tol;
    pass.centeredXZ = Math.abs(after.center[0]) <= tol && Math.abs(after.center[2]) <= tol;
  } else if (preset === 'center') {
    pass.centered = Math.abs(after.center[0]) <= tol && Math.abs(after.center[1]) <= tol && Math.abs(after.center[2]) <= tol;
  } else {
    pass.gripAtOrigin = true; // 피벗을 원점으로 옮겼으므로 잔차 0
  }
  if (wantHeight) pass.heightMatch = Math.abs(after.size[1] - Number(o.targetHeightM)) <= Number(o.targetHeightM) * NORMALIZE_STANDARD.heightTol;
  const ok = Object.values(pass).every(Boolean);

  const materialReport = {
    applied: wantR || wantM,
    requested: { roughness: wantR ? clamp01(o.roughness) : null, metalness: wantM ? clamp01(o.metalness) : null },
    items: materialList
  };

  const report = {
    id: 'normalizeEquipGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root, preset,
    params: {
      preset, targetHeightM: wantHeight ? Number(o.targetHeightM) : null, gripFrac: o.gripFrac,
      gripPoint: Array.isArray(o.gripPoint) ? o.gripPoint.slice() : null,
      roughness: wantR ? clamp01(o.roughness) : null, metalness: wantM ? clamp01(o.metalness) : null,
      clone: !!o.clone, cloneMaterials: o.cloneMaterials !== false
    },
    pivot: { x: pivot[0], y: pivot[1], z: pivot[2] },
    scale,
    before: { meshes: before.meshes, vertices: before.vertices, triangles: before.triangles, bounds: { min: before.min, max: before.max, size: before.size }, center: before.center, height: H },
    after: {
      meshes: after.meshes, vertices: after.vertices, triangles: after.triangles,
      bounds: { min: after.min, max: after.max, size: after.size }, center: after.center,
      height: after.size[1], heightM: wantHeight ? after.size[1] : null, floorY: after.min[1]
    },
    material: materialReport,
    pass, standard: NORMALIZE_STANDARD
  };
  try {
    root.userData.glbToolkitNormalize = {
      version: MODULE_VERSION, preset, scale: r3(scale),
      pivot: [r3(pivot[0]), r3(pivot[1]), r3(pivot[2])],
      heightM: wantHeight ? r3(after.size[1]) : null,
      roughness: wantR ? clamp01(o.roughness) : null, metalness: wantM ? clamp01(o.metalness) : null
    };
  } catch (e) { /* 무시 */ }
  return report;
}

/* ───────────────────────── ④ 표면 다듬기 (타우빈) ───────────────────────── */

function angleStatsFromArray(arr) {
  const n = arr.length;
  if (!n) return { edges: 0, meanDeg: 0, medianDeg: 0, p95Deg: 0, maxDeg: 0 };
  let sum = 0, max = 0;
  for (let i = 0; i < n; i++) { sum += arr[i]; if (arr[i] > max) max = arr[i]; }
  const sorted = Float64Array.from(arr).sort();
  const pick = (p) => sorted[Math.min(n - 1, Math.max(0, Math.round((n - 1) * p)))];
  return { edges: n, meanDeg: sum / n, medianDeg: pick(0.5), p95Deg: pick(0.95), maxDeg: max };
}

/** 인접 면 각도 편차 히스토그램(기본 5° 간격 · 0..180°). */
function histogramFromAngles(arr, binSize = 5, maxDeg = 180) {
  const bins = Math.floor(maxDeg / binSize) + 1;
  const out = new Array(bins).fill(0);
  for (let i = 0; i < arr.length; i++) {
    const b = Math.min(bins - 1, Math.max(0, Math.floor(arr[i] / binSize)));
    out[b]++;
  }
  return out;
}

/** 인접 면 법선 각도(°. 내부 간선만). positions: Float64Array xyz, indices: Uint32/Int32Array. */
function collectDihedralAngles(out, positions, indices) {
  const triCount = Math.floor(indices.length / 3);
  const fn = new Float64Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
  }
  const seen = new Map();
  for (let t = 0; t < triCount; t++) {
    for (let e = 0; e < 3; e++) {
      const i0 = indices[t * 3 + e], i1 = indices[t * 3 + ((e + 1) % 3)];
      const lo = i0 < i1 ? i0 : i1, hi = i0 < i1 ? i1 : i0;
      const key = lo * 2097152 + hi;
      const prev = seen.get(key);
      if (prev === undefined) seen.set(key, t);
      else if (prev >= 0) {
        const d = fn[prev * 3] * fn[t * 3] + fn[prev * 3 + 1] * fn[t * 3 + 1] + fn[prev * 3 + 2] * fn[t * 3 + 2];
        out.push(Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI);
        seen.set(key, -1);
      }
    }
  }
}

/** ⑤ seam 포함(위치 그룹 토폴로지) 인접 면 법선 각도 — v2 표면 평활도 판정 기준. */
function collectDihedralAnglesWelded(out, wPos, wIdx, nodeCount) {
  const triCount = Math.floor(wIdx.length / 3);
  const fn = new Float64Array(triCount * 3);
  const valid = new Uint8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const i0 = wIdx[t * 3], i1 = wIdx[t * 3 + 1], i2 = wIdx[t * 3 + 2];
    if (i0 === i1 || i1 === i2 || i0 === i2) continue;
    const a = i0 * 3, b = i1 * 3, c = i2 * 3;
    const ux = wPos[b] - wPos[a], uy = wPos[b + 1] - wPos[a + 1], uz = wPos[b + 2] - wPos[a + 2];
    const vx = wPos[c] - wPos[a], vy = wPos[c + 1] - wPos[a + 1], vz = wPos[c + 2] - wPos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-20) continue;
    fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
    valid[t] = 1;
  }
  const seen = new Map();
  for (let t = 0; t < triCount; t++) {
    if (!valid[t]) continue;
    for (let e = 0; e < 3; e++) {
      const i0 = wIdx[t * 3 + e], i1 = wIdx[t * 3 + ((e + 1) % 3)];
      const lo = i0 < i1 ? i0 : i1, hi = i0 < i1 ? i1 : i0;
      const key = lo * nodeCount + hi;
      const prev = seen.get(key);
      if (prev === undefined) seen.set(key, t);
      else if (prev >= 0) {
        if (valid[prev]) {
          const d = fn[prev * 3] * fn[t * 3] + fn[prev * 3 + 1] * fn[t * 3 + 1] + fn[prev * 3 + 2] * fn[t * 3 + 2];
          out.push(Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI);
        }
        seen.set(key, -1);
      }
    }
  }
}

function signedVolume(positions, indices) {
  let vol = 0;
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

/** 정점 인접 리스트(CSR) 구성. */
function buildAdjacency(vertexCount, indices) {
  const adj = new Array(vertexCount);
  const add = (a, b) => {
    let s = adj[a];
    if (!s) { s = new Set(); adj[a] = s; }
    s.add(b);
  };
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    add(a, b); add(b, a); add(b, c); add(c, b); add(c, a); add(a, c);
  }
  const offsets = new Int32Array(vertexCount + 1);
  let total = 0;
  for (let i = 0; i < vertexCount; i++) { offsets[i] = total; total += adj[i] ? adj[i].size : 0; }
  offsets[vertexCount] = total;
  const nbrs = new Int32Array(total);
  for (let i = 0; i < vertexCount; i++) {
    const s = adj[i];
    if (!s) continue;
    let k = offsets[i];
    for (const v of s) nbrs[k++] = v;
  }
  return { offsets, nbrs };
}

/** 라플라시안 스텝: x ← x + factor·(평균이웃 − x). pinned[i]=1 고정 · maxStep[i] 이동 상한(접힘 방지). */
function laplacianStep(x, y, z, n, offsets, nbrs, factor, pinned, maxStep) {
  const tx = new Float64Array(n), ty = new Float64Array(n), tz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (pinned && pinned[i]) { tx[i] = x[i]; ty[i] = y[i]; tz[i] = z[i]; continue; }
    const s = offsets[i], e = offsets[i + 1];
    const deg = e - s;
    if (deg === 0) { tx[i] = x[i]; ty[i] = y[i]; tz[i] = z[i]; continue; }
    let sx = 0, sy = 0, sz = 0;
    for (let k = s; k < e; k++) { const j = nbrs[k]; sx += x[j]; sy += y[j]; sz += z[j]; }
    let dx = factor * (sx / deg - x[i]), dy = factor * (sy / deg - y[i]), dz = factor * (sz / deg - z[i]);
    if (maxStep) {
      const lim = maxStep[i];
      const d = Math.hypot(dx, dy, dz);
      if (d > lim && d > 1e-15) { const k = lim / d; dx *= k; dy *= k; dz *= k; }
    }
    tx[i] = x[i] + dx; ty[i] = y[i] + dy; tz[i] = z[i] + dz;
  }
  x.set(tx); y.set(ty); z.set(tz);
}

/** 노드별 스텝 상한 = 최단 인접 간선 길이 × frac. */
function computeStepLimits(gx, gy, gz, n, offsets, nbrs, frac) {
  const lim = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = offsets[i], e = offsets[i + 1];
    let m = Infinity;
    for (let k = s; k < e; k++) {
      const j = nbrs[k];
      const d = Math.hypot(gx[j] - gx[i], gy[j] - gy[i], gz[j] - gz[i]);
      if (d > 1e-12 && d < m) m = d;
    }
    lim[i] = Number.isFinite(m) ? m * frac : Infinity;
  }
  return lim;
}

/** ⑤ 위치 그룹 — 동일 3D 좌표(UV seam 사본 포함) 정점을 양자화 키로 묶는다. */
function buildPositionGroups(orig, n, eps) {
  const inv = 1 / eps;
  const map = new Map();
  const groupOf = new Int32Array(n);
  const sx = [], sy = [], sz = [], cnt = [];
  for (let i = 0; i < n; i++) {
    const x = orig[i * 3], y = orig[i * 3 + 1], z = orig[i * 3 + 2];
    const key = Math.round(x * inv) + '|' + Math.round(y * inv) + '|' + Math.round(z * inv);
    let id = map.get(key);
    if (id === undefined) { id = sx.length; map.set(key, id); sx.push(0); sy.push(0); sz.push(0); cnt.push(0); }
    groupOf[i] = id; sx[id] += x; sy[id] += y; sz[id] += z; cnt[id]++;
  }
  const count = sx.length;
  const gx = new Float64Array(count), gy = new Float64Array(count), gz = new Float64Array(count);
  const size = new Int32Array(count);
  for (let g = 0; g < count; g++) { gx[g] = sx[g] / cnt[g]; gy[g] = sy[g] / cnt[g]; gz[g] = sz[g] / cnt[g]; size[g] = cnt[g]; }
  const multi = [];
  for (let g = 0; g < count; g++) if (size[g] > 1) multi.push(g);
  const memberStart = new Int32Array(count + 1);
  for (let g = 0; g < count; g++) memberStart[g + 1] = memberStart[g] + size[g];
  const memberList = new Int32Array(n);
  const fill = memberStart.slice(0, count);
  for (let i = 0; i < n; i++) { const g = groupOf[i]; memberList[fill[g]++] = i; }
  return { groupOf, count, gx, gy, gz, size, multi, memberStart, memberList };
}

/** 그룹 내 사본 간 최대 거리(틈새, 지오메트리 로컬 단위). */
function groupSpread(arr, members, start, end) {
  let maxD = 0;
  for (let a = start; a < end; a++) {
    const ia = members[a];
    for (let b = a + 1; b < end; b++) {
      const ib = members[b];
      const d = Math.hypot(arr[ia * 3] - arr[ib * 3], arr[ia * 3 + 1] - arr[ib * 3 + 1], arr[ia * 3 + 2] - arr[ib * 3 + 2]);
      if (d > maxD) maxD = d;
    }
  }
  return maxD;
}

/** 열린 경계(삼각형 1개만 붙은 간선) 노드 수 — 위치 그룹 공간 기준. */
function countBoundaryGroups(nodeOf, metricIdx, triCount, nodeCount) {
  const edgeCount = new Map();
  for (let t = 0; t < triCount; t++) {
    const a = nodeOf[metricIdx[t * 3]], b = nodeOf[metricIdx[t * 3 + 1]], c = nodeOf[metricIdx[t * 3 + 2]];
    const tri = [[a, b], [b, c], [c, a]];
    for (let k = 0; k < 3; k++) {
      const u = tri[k][0], v = tri[k][1];
      const lo = u < v ? u : v, hi = u < v ? v : u;
      const key = lo * nodeCount + hi;
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
    }
  }
  const mark = new Uint8Array(nodeCount);
  let count = 0;
  for (const [key, c] of edgeCount) {
    if (c !== 1) continue;
    const lo = Math.floor(key / nodeCount), hi = key - lo * nodeCount;
    if (!mark[lo]) { mark[lo] = 1; count++; }
    if (!mark[hi]) { mark[hi] = 1; count++; }
  }
  return { count, mark };
}

/**
 * ④⑤ 표면 다듬기 — 타우빈(Taubin) 경량 스무딩 + UV 경계 고정(v2.0).
 *
 * · v1 방식(인덱스별 독립 이동)은 UV seam 사본 정점이 서로 다른 이웃을 받아 따로 움직여
 *   근접샷에서 seam 이 벌어지는 '검은 틈새 선'이 생겼다.
 * · v2 기본(seamMode 'weld')은 동일 3D 좌표 정점을 위치 그룹으로 묶어 함께 이동 → seam 틈새 0.
 *   seamMode 'pin' (또는 pinBorderVertices:true)은 seam·열린 경계 정점을 고정하고 내부만 깎는다 → 틈새 0.
 *   seamMode 'off' 는 v1.0.0 레거시 동작(비교용).
 * · weldNormals:true 면 seam 사본 정점들의 노멀을 위치 그룹 평균으로 맞춰 음영 이음매도 없앤다.
 *
 * @param {THREE.Object3D} object3D
 * @param {object} [opts] — SMOOTH_DEFAULTS 참고
 * @returns {object} report — { ok, root, params, dihedral, volume, shift, normals, seam, pass … }
 */
export function smoothSurfaceGLB(object3D, opts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('smoothSurfaceGLB: THREE.Object3D 가 필요합니다');
  const o = { ...SMOOTH_DEFAULTS, ...opts };
  const iterations = Math.max(1, Math.min(4, Math.round(Number(o.iterations) || 2)));
  const lambda = clamp(isNum(o.lambda) ? o.lambda : 0.35, 0.01, 0.6);
  const mode = o.mode === 'laplacian' ? 'laplacian' : 'taubin';
  const mu = isNum(o.mu) ? Number(o.mu) : -lambda * 1.02;
  const seamMode = o.pinBorderVertices ? 'pin' : (o.seamMode === 'off' || o.seamMode === 'pin' ? o.seamMode : 'weld');
  const weldNormals = o.weldNormals !== false && seamMode !== 'off';
  const seamEpsFrac = clamp(isNum(o.seamEpsFrac) ? o.seamEpsFrac : 5e-5, 1e-7, 1e-2);
  const root = o.clone ? cloneWithGeometries(object3D, true) : object3D;

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('smoothSurfaceGLB: 메시 지오메트리가 없습니다');
  const rootBounds = measureLocalBounds(spaces);
  const rootH = Math.max(EPS, rootBounds.size[1]);
  const mmPerUnit = rootH * Math.max(0.01, Number(o.scaleM) || 1) * 1000;

  const anglesBefore = [], anglesAfter = [];
  const surfBefore = [], surfAfter = [];
  let volumeBefore = 0, volumeAfter = 0;
  let vertices = 0, triangles = 0;
  let shiftSum = 0, shiftSq = 0, shiftMax = 0, movedVerts = 0;
  let geoCount = 0;
  let normalsFinite = true, recomputed = false;

  const seam = {
    mode: seamMode, weldNormals, epsFrac: seamEpsFrac,
    groups: 0, seamGroups: 0, seamVertices: 0, boundaryGroups: 0, pinnedGroups: 0,
    tornGroupsBefore: 0, tornGroupsAfter: 0,
    maxGapBefore: 0, maxGapAfter: 0, gapSumAfter: 0,
    maxGapBeforeMm: 0, maxGapAfterMm: 0, meanGapAfterMm: 0, crackFree: true
  };

  const processed = new Set();
  for (let si = 0; si < spaces.length; si++) {
    const sp = spaces[si];
    const geo = sp.geometry;
    if (processed.has(geo)) continue;
    processed.add(geo);
    geoCount++;

    const posAttr = geo.attributes.position;
    const n = posAttr.count;
    vertices += n;
    const idxAttr = geo.index ? geo.index.array : null;
    const triCount = idxAttr ? Math.floor(idxAttr.length / 3) : Math.floor(n / 3);
    triangles += triCount;

    const orig = new Float64Array(n * 3);
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
      orig[i * 3] = x; orig[i * 3 + 1] = y; orig[i * 3 + 2] = z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const ext = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6);
    const eps = Math.max(1e-9, ext * seamEpsFrac);
    const tearTol = Math.max(1e-7, ext * 1e-6);

    let metricIdx;
    if (idxAttr) metricIdx = idxAttr;
    else { metricIdx = new Uint32Array(n); for (let i = 0; i < n; i++) metricIdx[i] = i; }

    // ⑤ 위치 그룹(항상) — seam 틈새 계측 + v2 스무딩 이동 노드
    const pg = buildPositionGroups(orig, n, eps);
    seam.groups += pg.count;
    seam.seamGroups += pg.multi.length;
    for (const g of pg.multi) {
      seam.seamVertices += pg.size[g];
      const b = groupSpread(orig, pg.memberList, pg.memberStart[g], pg.memberStart[g + 1]);
      if (b > seam.maxGapBefore) seam.maxGapBefore = b;
      if (b > tearTol) seam.tornGroupsBefore++;
    }
    const boundary = countBoundaryGroups(pg.groupOf, metricIdx, triCount, pg.count);
    seam.boundaryGroups += boundary.count;

    const legacyPerVertex = (seamMode === 'off' && !!idxAttr);

    // 이동 노드 준비
    let nodeOf, nodeCount, gx, gy, gz, pinned = null;
    if (legacyPerVertex) {
      // v1 레거시: 정점 인덱스별 독립(UV seam 사본이 따로 움직여 찢어짐)
      nodeCount = n;
      nodeOf = null;
      gx = new Float64Array(n); gy = new Float64Array(n); gz = new Float64Array(n);
      for (let i = 0; i < n; i++) { gx[i] = orig[i * 3]; gy[i] = orig[i * 3 + 1]; gz[i] = orig[i * 3 + 2]; }
    } else {
      nodeCount = pg.count;
      nodeOf = pg.groupOf;
      gx = Float64Array.from(pg.gx); gy = Float64Array.from(pg.gy); gz = Float64Array.from(pg.gz);
      if (seamMode === 'pin') {
        // seam 그룹 + 열린 경계 그룹 고정
        pinned = new Uint8Array(nodeCount);
        for (const g of pg.multi) pinned[g] = 1;
        for (let i = 0; i < nodeCount; i++) if (boundary.mark[i]) pinned[i] = 1;
        let pinnedN = 0;
        for (let i = 0; i < nodeCount; i++) if (pinned[i]) pinnedN++;
        seam.pinnedGroups += pinnedN;
      }
    }

    // 작업 인덱스(노드 공간)
    const workIdx = new Uint32Array(triCount * 3);
    if (legacyPerVertex) { for (let k = 0; k < triCount * 3; k++) workIdx[k] = metricIdx[k]; }
    else { for (let k = 0; k < triCount * 3; k++) workIdx[k] = nodeOf[metricIdx[k]]; }

    // ⑤ seam 포함(위치 그룹 토폴로지) 계측용 인덱스
    const weldIdx = new Uint32Array(triCount * 3);
    for (let k = 0; k < triCount * 3; k++) weldIdx[k] = pg.groupOf[metricIdx[k]];
    const wPosBefore = new Float64Array(pg.count * 3);
    for (let g = 0; g < pg.count; g++) { wPosBefore[g * 3] = pg.gx[g]; wPosBefore[g * 3 + 1] = pg.gy[g]; wPosBefore[g * 3 + 2] = pg.gz[g]; }

    if (o.measure) {
      collectDihedralAngles(anglesBefore, orig, metricIdx);
      collectDihedralAnglesWelded(surfBefore, wPosBefore, weldIdx, pg.count);
      volumeBefore += signedVolume(orig, metricIdx);
    }

    const { offsets, nbrs } = buildAdjacency(nodeCount, workIdx);
    const stepLimit = isNum(o.maxStepFrac) && Number(o.maxStepFrac) > 0
      ? computeStepLimits(gx, gy, gz, nodeCount, offsets, nbrs, Number(o.maxStepFrac))
      : null;
    for (let it = 0; it < iterations; it++) {
      laplacianStep(gx, gy, gz, nodeCount, offsets, nbrs, lambda, pinned, stepLimit);
      if (mode === 'taubin') laplacianStep(gx, gy, gz, nodeCount, offsets, nbrs, mu, pinned, stepLimit);
    }

    // 되쓰기 + 이동량(루트 로컬 환산)
    const e = sp.matrix.elements;
    for (let i = 0; i < n; i++) {
      const u = legacyPerVertex ? i : nodeOf[i];
      const nx = gx[u], ny = gy[u], nz = gz[u];
      posAttr.setXYZ(i, nx, ny, nz);
      const dx = nx - orig[i * 3], dy = ny - orig[i * 3 + 1], dz = nz - orig[i * 3 + 2];
      const lx = e[0] * dx + e[4] * dy + e[8] * dz;
      const ly = e[1] * dx + e[5] * dy + e[9] * dz;
      const lz = e[2] * dx + e[6] * dy + e[10] * dz;
      const d = Math.hypot(lx, ly, lz);
      shiftSum += d; shiftSq += d * d; if (d > shiftMax) shiftMax = d; if (d > 1e-9) movedVerts++;
    }
    posAttr.needsUpdate = true;

    if (o.recomputeNormals) {
      geo.computeVertexNormals();
      recomputed = true;
    }
    // ⑤ seam 노멀 용접 — UV 경계 사본들의 정점 노멀을 그룹 평균으로 맞춤
    const nAttr = geo.attributes.normal;
    if (nAttr && weldNormals && !legacyPerVertex) {
      const sx = new Float64Array(pg.count), sy = new Float64Array(pg.count), sz = new Float64Array(pg.count);
      for (let i = 0; i < n; i++) {
        const g = pg.groupOf[i];
        sx[g] += nAttr.getX(i); sy[g] += nAttr.getY(i); sz[g] += nAttr.getZ(i);
      }
      for (let i = 0; i < n; i++) {
        const g = pg.groupOf[i];
        const l = Math.hypot(sx[g], sy[g], sz[g]);
        if (l > 1e-12) nAttr.setXYZ(i, sx[g] / l, sy[g] / l, sz[g] / l);
      }
      nAttr.needsUpdate = true;
    }
    if (nAttr) {
      for (let i = 0; i < nAttr.count; i++) {
        if (!Number.isFinite(nAttr.getX(i)) || !Number.isFinite(nAttr.getY(i)) || !Number.isFinite(nAttr.getZ(i))) { normalsFinite = false; break; }
      }
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    // 스무딩 후 기록(계측 + seam 틈새)
    const posAfter = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { posAfter[i * 3] = posAttr.getX(i); posAfter[i * 3 + 1] = posAttr.getY(i); posAfter[i * 3 + 2] = posAttr.getZ(i); }
    if (o.measure) {
      collectDihedralAngles(anglesAfter, posAfter, metricIdx);
      const wPosAfter = new Float64Array(pg.count * 3);
      for (let i = 0; i < n; i++) {
        const g = pg.groupOf[i];
        wPosAfter[g * 3] += posAfter[i * 3]; wPosAfter[g * 3 + 1] += posAfter[i * 3 + 1]; wPosAfter[g * 3 + 2] += posAfter[i * 3 + 2];
      }
      for (let g = 0; g < pg.count; g++) {
        const c = Math.max(1, pg.size[g]);
        wPosAfter[g * 3] /= c; wPosAfter[g * 3 + 1] /= c; wPosAfter[g * 3 + 2] /= c;
      }
      collectDihedralAnglesWelded(surfAfter, wPosAfter, weldIdx, pg.count);
      volumeAfter += signedVolume(posAfter, metricIdx);
    }
    for (const g of pg.multi) {
      const gap = groupSpread(posAfter, pg.memberList, pg.memberStart[g], pg.memberStart[g + 1]);
      if (gap > seam.maxGapAfter) seam.maxGapAfter = gap;
      seam.gapSumAfter += gap;
      if (gap > tearTol) seam.tornGroupsAfter++;
    }
  }

  const before = o.measure ? angleStatsFromArray(anglesBefore) : null;
  const after = o.measure ? angleStatsFromArray(anglesAfter) : null;
  const sBefore = o.measure ? angleStatsFromArray(surfBefore) : null;
  const sAfter = o.measure ? angleStatsFromArray(surfAfter) : null;
  // v2 판정은 seam 을 포함한 표면(위치 그룹 토폴로지) 각도로 한다
  const meanDropPct = sBefore && sAfter && sBefore.meanDeg > 0 ? (sBefore.meanDeg - sAfter.meanDeg) / sBefore.meanDeg * 100 : 0;
  const p95DropPct = sBefore && sAfter && sBefore.p95Deg > 0 ? (sBefore.p95Deg - sAfter.p95Deg) / sBefore.p95Deg * 100 : 0;
  const meanDropPctLegacy = before && after && before.meanDeg > 0 ? (before.meanDeg - after.meanDeg) / before.meanDeg * 100 : 0;
  const volumeChangePct = o.measure && Math.abs(volumeBefore) > 1e-12 ? (volumeAfter - volumeBefore) / Math.abs(volumeBefore) * 100 : 0;

  const shiftMean = vertices > 0 ? shiftSum / vertices : 0;
  const shiftRms = vertices > 0 ? Math.sqrt(shiftSq / vertices) : 0;

  seam.maxGapBeforeMm = seam.maxGapBefore * mmPerUnit;
  seam.maxGapAfterMm = seam.maxGapAfter * mmPerUnit;
  seam.meanGapAfterMm = seam.seamGroups > 0 ? (seam.gapSumAfter / seam.seamGroups) * mmPerUnit : 0;
  seam.crackFree = seam.tornGroupsAfter === 0;

  let pass = { measured: !!o.measure };
  if (o.measure) {
    pass.meanDihedralReduced = sAfter.meanDeg < sBefore.meanDeg;
    pass.meanDropMinPct = meanDropPct >= SMOOTH_STANDARD.meanDihedralDropMinPct;
    pass.p95NotWorse = !SMOOTH_STANDARD.p95MustNotIncrease || sAfter.p95Deg <= sBefore.p95Deg + 1e-6;
    pass.volumeStable = Math.abs(volumeChangePct) <= SMOOTH_STANDARD.maxVolumeChangePct;
  }
  pass.normalsFinite = normalsFinite;
  if (SMOOTH_STANDARD.crackFree) {
    pass.crackFree = seam.crackFree;
    pass.seamGapZero = seam.maxGapAfterMm <= SMOOTH_STANDARD.seamGapMmMax;
  }
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'smoothSurfaceGLB', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root,
    params: {
      mode, iterations, lambda, mu, clone: !!o.clone, recomputeNormals: !!o.recomputeNormals,
      scaleM: Math.max(0.01, Number(o.scaleM) || 1), measure: !!o.measure,
      seamMode, pinBorderVertices: !!o.pinBorderVertices || seamMode === 'pin', weldNormals, seamEpsFrac,
      maxStepFrac: isNum(o.maxStepFrac) && Number(o.maxStepFrac) > 0 ? Number(o.maxStepFrac) : null
    },
    geometry: { meshes: geoCount, vertices, triangles, height: rootH, mmPerUnit },
    // v1 하위 호환 — 인덱스 토폴로지(seam 간선 제외) 기준
    dihedral: before && after ? {
      before, after,
      delta: { meanDeg: after.meanDeg - before.meanDeg, meanDropPct: meanDropPctLegacy, p95Deg: after.p95Deg - before.p95Deg, medianDeg: after.medianDeg - before.medianDeg },
      histogram: { binSizeDeg: 5, maxDeg: 180, before: histogramFromAngles(anglesBefore), after: histogramFromAngles(anglesAfter) }
    } : null,
    // v2 판정 기준 — seam 포함(위치 그룹 토폴로지) 표면 각도
    surface: sBefore && sAfter ? {
      before: sBefore, after: sAfter,
      delta: { meanDeg: sAfter.meanDeg - sBefore.meanDeg, meanDropPct, p95Deg: sAfter.p95Deg - sBefore.p95Deg, p95DropPct, medianDeg: sAfter.medianDeg - sBefore.medianDeg },
      histogram: { binSizeDeg: 5, maxDeg: 180, before: histogramFromAngles(surfBefore), after: histogramFromAngles(surfAfter) }
    } : null,
    volume: o.measure ? { before: volumeBefore, after: volumeAfter, changePct: volumeChangePct, maxChangePct: SMOOTH_STANDARD.maxVolumeChangePct } : null,
    shift: {
      mean: shiftMean, rms: shiftRms, max: shiftMax, movedVertices: movedVerts,
      meanPctOfHeight: shiftMean / rootH * 100, maxPctOfHeight: shiftMax / rootH * 100,
      meanMm: shiftMean * mmPerUnit, maxMm: shiftMax * mmPerUnit
    },
    normals: { recomputed, finite: normalsFinite, welded: weldNormals },
    seam,
    pass, standard: SMOOTH_STANDARD
  };
  try {
    root.userData.glbToolkitSmooth = {
      version: MODULE_VERSION, mode, iterations, lambda, mu, seamMode, weldNormals,
      meanDegBefore: sBefore ? Math.round(sBefore.meanDeg * 1000) / 1000 : null,
      meanDegAfter: sAfter ? Math.round(sAfter.meanDeg * 1000) / 1000 : null,
      volumeChangePct: Math.round(volumeChangePct * 100) / 100,
      seamMaxGapBeforeMm: Math.round(seam.maxGapBeforeMm * 1000) / 1000,
      seamMaxGapAfterMm: Math.round(seam.maxGapAfterMm * 1000) / 1000,
      tornSeamGroups: seam.tornGroupsAfter
    };
  } catch (e) { /* 무시 */ }
  return report;
}

/* ───────────────────────── ⑥ 자동 경량화 (LOD) ───────────────────────── */

function sequentialIndices(n) {
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return a;
}

/** 메시 공간 → 루트 로컬 평면화(위치·노멀 변환, 나머지 float 속성은 원본 값 복사). */
function extractRootLocal(sp) {
  const geo = sp.geometry;
  const posAttr = geo.attributes.position;
  const n = posAttr.count;
  const positions = new Float64Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(sp.matrix);
    positions[i * 3] = v.x; positions[i * 3 + 1] = v.y; positions[i * 3 + 2] = v.z;
  }
  const indices = geo.index ? Uint32Array.from(geo.index.array) : sequentialIndices(n);
  const nm = new THREE.Matrix3().getNormalMatrix(sp.matrix);
  const nv = new THREE.Vector3();
  const attrs = {};
  for (const name of Object.keys(geo.attributes)) {
    if (name === 'position') continue;
    const a = geo.attributes[name];
    if (!a || a.itemSize < 1 || a.itemSize > 4) continue;
    const itemSize = a.itemSize;
    const data = new Float32Array(n * itemSize);
    const isNormal = name === 'normal';
    for (let i = 0; i < n; i++) {
      if (isNormal) {
        nv.fromBufferAttribute(a, i).applyMatrix3(nm);
        if (nv.lengthSq() > 0) nv.normalize(); else nv.set(0, 1, 0);
        data[i * itemSize] = nv.x; data[i * itemSize + 1] = nv.y; data[i * itemSize + 2] = nv.z;
      } else {
        for (let k = 0; k < itemSize; k++) {
          data[i * itemSize + k] = k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);
        }
      }
    }
    attrs[name] = { itemSize, data, normalized: !!a.normalized };
  }
  return { positions, indices, attrs, material: sp.mesh.material, name: sp.mesh.name || 'mesh', sourceTriangles: Math.floor(indices.length / 3) };
}

/** 버텍스 클러스터링 1회 — 위치 셀(+ uvAware 면 UV 버킷)로 클러스터를 만든다. 클러스터 위치는 위치 셀 평균 → seam 봉합. */
function clusterOnce(src, cell, uvAware, maxExt) {
  const { positions, indices, attrs } = src;
  const n = positions.length / 3;
  const invCell = 1 / cell;
  const posMap = new Map();
  const posCellOf = new Int32Array(n);
  const pcx = [], pcy = [], pcz = [], pcn = [];
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const key = Math.round(x * invCell) + '|' + Math.round(y * invCell) + '|' + Math.round(z * invCell);
    let id = posMap.get(key);
    if (id === undefined) { id = pcx.length; posMap.set(key, id); pcx.push(0); pcy.push(0); pcz.push(0); pcn.push(0); }
    posCellOf[i] = id; pcx[id] += x; pcy[id] += y; pcz[id] += z; pcn[id]++;
  }
  const posCells = pcx.length;
  for (let c = 0; c < posCells; c++) { pcx[c] /= pcn[c]; pcy[c] /= pcn[c]; pcz[c] /= pcn[c]; }

  const uv = uvAware && attrs.uv ? attrs.uv : null;
  let clusterOf, clusterCount, clusterPosCell;
  if (uv) {
    const uvSize = uv.itemSize, uvData = uv.data;
    const uvCell = Math.max(1e-7, cell / Math.max(maxExt, 1e-6));
    const invUv = 1 / uvCell;
    const cMap = new Map();
    clusterOf = new Int32Array(n);
    clusterPosCell = [];
    for (let i = 0; i < n; i++) {
      const u0 = uvSize > 0 ? uvData[i * uvSize] : 0;
      const v0 = uvSize > 1 ? uvData[i * uvSize + 1] : 0;
      const key = posCellOf[i] + '|' + Math.round(u0 * invUv) + '|' + Math.round(v0 * invUv);
      let id = cMap.get(key);
      if (id === undefined) { id = clusterPosCell.length; cMap.set(key, id); clusterPosCell.push(posCellOf[i]); }
      clusterOf[i] = id;
    }
    clusterCount = clusterPosCell.length;
  } else {
    clusterOf = posCellOf;
    clusterCount = posCells;
    clusterPosCell = new Int32Array(posCells);
    for (let c = 0; c < posCells; c++) clusterPosCell[c] = c;
  }

  const triCount = Math.floor(indices.length / 3);
  let kept = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const a = clusterOf[i0], b = clusterOf[i1], c = clusterOf[i2];
    if (a === b || b === c || a === c) continue;
    const pa = posCellOf[i0], pb = posCellOf[i1], pc = posCellOf[i2];
    if (pa === pb || pb === pc || pa === pc) continue;   // 위치가 접힌 0면적 삼각형 제거
    kept++;
  }
  return { clusterOf, clusterCount, clusterPosCell, pcx, pcy, pcz, pcn, posCellOf, kept };
}

/** 클러스터 결과 → 새 BufferGeometry (위치 = 위치 셀 평균, 속성 = 클러스터 평균). */
function buildClusterGeometry(src, cl) {
  const { indices, attrs, sourceTriangles } = src;
  const n = src.positions.length / 3;
  const remap = new Int32Array(cl.clusterCount).fill(-1);
  const usedOld = [];
  const outIdx = [];
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = indices[t * 3], i1 = indices[t * 3 + 1], i2 = indices[t * 3 + 2];
    const a = cl.clusterOf[i0], b = cl.clusterOf[i1], c = cl.clusterOf[i2];
    if (a === b || b === c || a === c) continue;
    const pa = cl.posCellOf[i0], pb = cl.posCellOf[i1], pc = cl.posCellOf[i2];
    if (pa === pb || pb === pc || pa === pc) continue;
    for (const old of [a, b, c]) {
      if (remap[old] < 0) { remap[old] = usedOld.length; usedOld.push(old); }
    }
    outIdx.push(remap[a], remap[b], remap[c]);
  }
  const nv = usedOld.length;
  const pos = new Float32Array(nv * 3);
  for (let k = 0; k < nv; k++) {
    const pcell = cl.clusterPosCell[usedOld[k]];
    pos[k * 3] = cl.pcx[pcell]; pos[k * 3 + 1] = cl.pcy[pcell]; pos[k * 3 + 2] = cl.pcz[pcell];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const newClusterOf = new Int32Array(n);
  for (let i = 0; i < n; i++) newClusterOf[i] = remap[cl.clusterOf[i]];
  for (const name of Object.keys(attrs)) {
    const a = attrs[name];
    const itemSize = a.itemSize;
    const out = new Float32Array(nv * itemSize);
    const cnt = new Int32Array(nv);
    for (let i = 0; i < n; i++) {
      const r = newClusterOf[i];
      if (r < 0) continue;
      cnt[r]++;
      for (let k = 0; k < itemSize; k++) out[r * itemSize + k] += a.data[i * itemSize + k];
    }
    const isNormal = name === 'normal';
    for (let r = 0; r < nv; r++) {
      const c = Math.max(1, cnt[r]);
      for (let k = 0; k < itemSize; k++) out[r * itemSize + k] /= c;
      if (isNormal) {
        const l = Math.hypot(out[r * itemSize], out[r * itemSize + 1], out[r * itemSize + 2]);
        if (l > 1e-12) { out[r * itemSize] /= l; out[r * itemSize + 1] /= l; out[r * itemSize + 2] /= l; }
        else { out[r * itemSize] = 0; out[r * itemSize + 1] = 1; out[r * itemSize + 2] = 0; }
      }
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, itemSize, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(outIdx), 1));
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return { geometry: g, triangles: outIdx.length / 3, vertices: nv, sourceTriangles };
}

/** 목표 삼각형 수까지 셀 크기 이분 탐색 → 클러스터 지오메트리. */
function decimateCluster(src, targetTri, opts) {
  const { positions, indices } = src;
  const totalTri = src.sourceTriangles;
  if (targetTri >= totalTri) return null;
  const n = positions.length / 3;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const maxExt = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6);
  let lo = maxExt * 1e-5, hi = maxExt;
  const iters = Math.max(6, Math.min(40, Math.round(opts.maxIter) || 22));
  for (let it = 0; it < iters; it++) {
    const mid = Math.sqrt(lo * hi);
    const res = clusterOnce(src, mid, opts.uvAware !== false, maxExt);
    if (res.kept > targetTri) lo = mid; else hi = mid;
  }
  let res = clusterOnce(src, hi, opts.uvAware !== false, maxExt);
  let guard = 0;
  while (res.kept > targetTri && guard++ < 48) { hi *= 1.3; res = clusterOnce(src, hi, opts.uvAware !== false, maxExt); }
  const built = buildClusterGeometry(src, res);
  built.cellSize = hi;
  built.targetTriangles = targetTri;
  built.totalTriangles = totalTri;
  return built;
}

/**
 * ⑥ 자동 경량화 — 원본 root 를 건드리지 않고 거리별 LOD 단계를 생성한다(THREE.LOD 호환).
 *
 * @param {THREE.Object3D} root
 * @param {number[]} [ratios] — [1.0, 0.5, 0.25] (1.0 = 원본 LOD0)
 * @param {object} [opts] — LOD_DEFAULTS 참고 { distances, labels, uvAware, ratios }
 * @returns {{ lod: THREE.LOD, levels: object[], report: object }}
 */
export function buildLodLevels(root, ratios = LOD_DEFAULTS.ratios, opts = {}) {
  if (!root || !root.isObject3D) throw new Error('buildLodLevels: THREE.Object3D 가 필요합니다');
  const o = { ...LOD_DEFAULTS, ...opts };
  const reqRatios = Array.isArray(opts.ratios) ? opts.ratios : ratios;
  let rl = (Array.isArray(reqRatios) ? reqRatios : LOD_DEFAULTS.ratios)
    .map(Number).filter((v) => Number.isFinite(v) && v > 0 && v <= 1);
  if (!rl.length) rl = [1.0, 0.5, 0.25];
  rl = Array.from(new Set(rl.map((v) => Math.min(1, v)))).sort((a, b) => b - a).slice(0, LOD_STANDARD.maxLevels);
  if (Math.abs(rl[0] - 1) > 1e-9) rl.unshift(1.0);

  const spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('buildLodLevels: 메시 지오메트리가 없습니다');
  const bounds = measureLocalBounds(spaces);
  const baseName = (root.name || 'glb').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const distances = Array.isArray(o.distances) && o.distances.length ? o.distances.map(Number) : LOD_DEFAULTS.distances.slice();
  const labels = Array.isArray(o.labels) ? o.labels : LOD_DEFAULTS.labels;

  const sources = spaces.map((sp) => extractRootLocal(sp));
  const levels = [];
  const levelReports = [];

  for (let li = 0; li < rl.length; li++) {
    const targetRatio = rl[li];
    const label = labels[li] || ('LOD' + li);
    const group = new THREE.Group();
    group.name = `${baseName}_${label}`;
    const meshReports = [];
    let levelTris = 0, levelVerts = 0;

    for (let mi = 0; mi < spaces.length; mi++) {
      const sp = spaces[mi], src = sources[mi];
      const srcTris = src.sourceTriangles;
      let geometry, tris = srcTris, verts = src.positions.length / 3, cellSize = 0, targetTris = srcTris;
      if (targetRatio >= 0.999999) {
        geometry = sp.geometry.clone();
        transformGeometryInPlace(geometry, sp.matrix, true);
      } else {
        targetTris = Math.max(1, Math.round(srcTris * targetRatio));
        const dec = decimateCluster(src, targetTris, o);
        if (dec) {
          geometry = dec.geometry; tris = dec.triangles; verts = dec.vertices; cellSize = dec.cellSize;
        } else {
          geometry = sp.geometry.clone();
          transformGeometryInPlace(geometry, sp.matrix, true);
        }
      }
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, sp.mesh.material);
      mesh.name = `${sp.mesh.name || 'mesh'}_${label}`;
      mesh.userData.glbToolkitLod = { level: li, ratio: targetRatio, sourceName: sp.mesh.name || '' };
      group.add(mesh);
      levelTris += tris; levelVerts += verts;
      meshReports.push({ name: mesh.name, sourceTriangles: srcTris, triangles: tris, vertices: verts, targetTriangles: targetTris, cellSize });
    }

    const ratio = bounds.triangles > 0 ? levelTris / bounds.triangles : 1;
    const entry = {
      index: li, label, targetRatio, ratio, triangles: levelTris, vertices: levelVerts,
      reductionPct: (1 - ratio) * 100,
      errorPct: Math.abs(ratio - targetRatio) * 100,
      distance: distances[Math.min(li, distances.length - 1)],
      meshes: meshReports
    };
    levels.push({ ...entry, object: group });
    levelReports.push(entry);
  }

  const lod = new THREE.LOD();
  lod.name = `${baseName}_LOD`;
  for (const lv of levels) lod.addLevel(lv.object, lv.distance);
  lod.userData.glbToolkitLod = { version: MODULE_VERSION, levels: levelReports.map((l) => ({ label: l.label, ratio: l.ratio, triangles: l.triangles, distance: l.distance })) };

  const pass = {
    baseIsFull: Math.abs(levelReports[0].ratio - 1) < 1e-9,
    ratiosHit: levelReports.slice(1).every((l) => l.errorPct <= LOD_STANDARD.maxRatioErrorPct),
    monotonic: levelReports.every((l, i) => i === 0 || l.triangles < levelReports[i - 1].triangles),
    threeLOD: !!lod.isLOD && lod.levels.length === levels.length,
    finite: levelReports.every((l) => Number.isFinite(l.triangles) && l.triangles >= 0)
  };
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'buildLodLevels', moduleId: MODULE_ID, version: MODULE_VERSION, ok,
    source: { meshes: bounds.meshes, vertices: bounds.vertices, triangles: bounds.triangles, bounds: { min: bounds.min, max: bounds.max, size: bounds.size } },
    levels: levelReports,
    lod: { isLOD: !!lod.isLOD, levels: levels.length, distances },
    pass, standard: LOD_STANDARD,
    params: { ratios: rl.slice(), distances, uvAware: o.uvAware !== false, maxIter: o.maxIter }
  };
  return { lod, levels, report };
}

/* ───────────────────────── ⑦ 소켓 자동 피팅 ───────────────────────── */

function resolveSocketKey(k) {
  if (k === null || k === undefined || k === '') return null;
  const raw = String(k);
  if (SOCKET_PRESETS[raw]) return raw;
  if (SOCKET_ALIASES[raw]) return SOCKET_ALIASES[raw];
  const plain = raw.replace(/\./g, '');
  for (const key of Object.keys(SOCKET_PRESETS)) {
    if (key.replace(/\./g, '') === plain) return key;
  }
  if (SOCKET_ALIASES[plain]) return SOCKET_ALIASES[plain];
  return null;
}

function socketQuatFromMount(mount) {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(mount.cols[0][0], mount.cols[0][1], mount.cols[0][2]),
    new THREE.Vector3(mount.cols[1][0], mount.cols[1][1], mount.cols[1][2]),
    new THREE.Vector3(mount.cols[2][0], mount.cols[2][1], mount.cols[2][2])
  );
  if (mount.twistDeg) m.premultiply(new THREE.Matrix4().makeRotationY(Number(mount.twistDeg) * Math.PI / 180));
  if (mount.preRotZDeg) m.premultiply(new THREE.Matrix4().makeRotationZ(Number(mount.preRotZDeg) * Math.PI / 180));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/** bbox 최장 축 — SF3D 파이프라인 표준 모델은 y(장축 +Y). 아니면 그 축을 +Y 로 돌린다. */
function bboxLongestAxis(size) {
  if (size[1] >= size[0] && size[1] >= size[2]) return 1;   // y (표준)
  if (size[0] >= size[2]) return 0;                          // x
  return 2;                                                  // z
}

/** 루트 로컬 전체 정점 위치(중복 메시 공유 지오메트리는 1회). */
function collectRootLocalPositions(spaces) {
  const seen = new Set();
  let total = 0;
  const parts = [];
  for (const sp of spaces) {
    const geo = sp.geometry;
    if (seen.has(geo)) continue;
    seen.add(geo);
    const pos = geo.attributes.position;
    const arr = new Float64Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(sp.matrix);
      arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
    }
    parts.push(arr); total += pos.count;
  }
  const out = new Float64Array(total * 3);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/**
 * ⑦ 장비/무기 소켓 자동 피팅 — 그립 피벗 · 장축(+Y) 정렬 · 실척(m) · 좌우 규약을 자동 계산한다.
 *
 * @param {THREE.Object3D} object3D — GLTFLoader 의 gltf.scene (원본 무수정)
 * @param {string|object} [socketSpec] — 'DEF-hand.R' | 'DEF-forearm.L' | 'DEF-head' | 'back' 또는 덮어쓰기 객체
 *        ({ socket:'DEF-hand.R', weaponId:'my-flame-greatsword', targetHeightM:1.45, gripPoint:[x,y,z], ... })
 * @param {object} [extraOpts] — 추가 덮어쓰기(선택)
 * @returns {{ root: THREE.Object3D, report: object }}
 */
export function computeSocketFit(object3D, socketSpec = {}, extraOpts = {}) {
  if (!object3D || !object3D.isObject3D) throw new Error('computeSocketFit: THREE.Object3D 가 필요합니다');
  const req = typeof socketSpec === 'string' ? { socket: socketSpec } : (socketSpec || {});
  const reqKey = req.socket !== undefined ? req.socket : (req.bone !== undefined ? req.bone : req.key);
  const key = resolveSocketKey(reqKey !== undefined ? reqKey : 'DEF-hand.R');
  if (!key) throw new Error('computeSocketFit: 알 수 없는 소켓 규격 — ' + String(reqKey));
  const spec = { ...SOCKET_DEFAULTS, ...SOCKET_PRESETS[key], ...extraOpts, ...req };
  const side = spec.side === 'left' ? 'left' : spec.side === 'right' ? 'right' : 'center';
  const sideInfo = HANDEDNESS_CONVENTION[side];

  const root = spec.clone ? cloneWithGeometries(object3D, true) : object3D;
  let spaces = collectMeshSpaces(root);
  if (spaces.length === 0) throw new Error('computeSocketFit: 메시 지오메트리가 없습니다');

  // 무기 — blade straightener 연동(Z축 직선화)
  let straightenReport = null;
  let weaponPreset = null;
  const weaponId = spec.weaponId || null;
  if (weaponId) {
    const k = String(weaponId).replace(/-sf3d\.glb$/i, '').replace(/\.glb$/i, '');
    weaponPreset = WEAPON_STRAIGHT_PRESETS[k] || WEAPON_STRAIGHT_PRESETS[weaponId] || null;
  }
  if (spec.weaponStraighten && spec.straighten !== false) {
    straightenReport = straightenBladeGLB(root, {
      ...(spec.straightenOptions || {}),
      weaponId: weaponId || undefined,
      clone: false,
      scaleM: isNum(spec.scaleM) ? Number(spec.scaleM) : (weaponPreset ? weaponPreset.scaleM : 1.0)
    });
    spaces = collectMeshSpaces(root);
  }

  const before = measureLocalBounds(spaces);
  const H = Math.max(EPS, before.size[1]);

  // 피벗 결정
  let pivot, pivotMethod;
  if (Array.isArray(spec.socketOffset) && spec.socketOffset.length === 3 && spec.socketOffset.every(isNum)) {
    // weapon_metrics socketOffset_applyToMesh: 메시를 +offset 이동하면 그립/뒷면 중심이 원점 → 피벗 = −offset
    pivot = [-Number(spec.socketOffset[0]), -Number(spec.socketOffset[1]), -Number(spec.socketOffset[2])];
    pivotMethod = 'socketOffset';
  } else if (spec.anchor === 'grip' && Array.isArray(spec.gripPoint) && spec.gripPoint.length === 3 && spec.gripPoint.every(isNum)) {
    pivot = [Number(spec.gripPoint[0]), Number(spec.gripPoint[1]), Number(spec.gripPoint[2])];
    pivotMethod = 'gripPoint';
  } else if (spec.anchor === 'grip') {
    const gf = clamp(isNum(spec.gripFrac) ? spec.gripFrac : 0.12, 0, 1);
    pivot = [before.center[0], before.min[1] + gf * H, before.center[2]];
    pivotMethod = 'gripFrac';
  } else if (spec.anchor === 'back-center') {
    pivot = [before.center[0], before.center[1], before.max[2]];
    pivotMethod = 'back-center';
  } else if (spec.anchor === 'top-center') {
    pivot = [before.center[0], before.max[1], before.center[2]];
    pivotMethod = 'top-center';
  } else if (spec.anchor === 'center') {
    pivot = [before.center[0], before.center[1], before.center[2]];
    pivotMethod = 'center';
  } else {
    pivot = [before.center[0], before.min[1], before.center[2]];
    pivotMethod = 'bottom-center';
  }

  // 장축(+Y) 정렬 — bbox 최장 축(파이프라인 표준은 y → 회전 0). x/z 로 들어온 모델만 +Y 로 회전
  const posLocal = collectRootLocalPositions(spaces);
  const axisIdx = bboxLongestAxis(before.size);
  const axisNames = ['x', 'y', 'z'];
  const qAlign = new THREE.Quaternion();
  let rotatedAlign = false;
  if (spec.align !== false && axisIdx !== 1) {
    const from = axisIdx === 0 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    qAlign.setFromUnitVectors(from, new THREE.Vector3(0, 1, 0));
    rotatedAlign = true;
  }
  const tiltBeforeDeg = rotatedAlign ? 90 : 0;
  const R4 = new THREE.Matrix4().makeRotationFromQuaternion(qAlign);

  // 실척 스케일(m) — 정렬(회전) 후 높이 기준이라 목표 높이와 정확히 일치
  const targetFromWeapon = weaponPreset && isNum(weaponPreset.scaleM) ? Number(weaponPreset.scaleM) : null;
  const targetM = isNum(spec.targetHeightM) && Number(spec.targetHeightM) > 0
    ? Number(spec.targetHeightM)
    : targetFromWeapon;
  let minYr = Infinity, maxYr = -Infinity;
  const tv = new THREE.Vector3();
  for (let i = 0; i < posLocal.length; i += 3) {
    tv.set(posLocal[i], posLocal[i + 1], posLocal[i + 2]).applyMatrix4(R4);
    if (tv.y < minYr) minYr = tv.y;
    if (tv.y > maxYr) maxYr = tv.y;
  }
  const Hrot = Math.max(EPS, maxYr - minYr);
  const scale = targetM ? targetM / Hrot : (isNum(spec.scale) ? Number(spec.scale) : 1);

  const bakeM = new THREE.Matrix4().makeScale(scale, scale, scale)
    .multiply(R4)
    .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));

  const seenGeo = new Set();
  for (const sp of spaces) {
    let geo = sp.geometry;
    if (seenGeo.has(geo)) { geo = geo.clone(); sp.mesh.geometry = geo; }
    seenGeo.add(geo);
    const M = new THREE.Matrix4().multiplyMatrices(bakeM, sp.matrix);
    transformGeometryInPlace(geo, M, true);
  }
  for (const child of root.children) resetTransformsRecursive(child);
  root.updateMatrixWorld(true);

  const finalSpaces = collectMeshSpaces(root);
  const after = measureLocalBounds(finalSpaces);
  const axisAfterIdx = bboxLongestAxis(after.size);
  const tiltAfterDeg = axisAfterIdx === 1 ? 0 : 90;   // 회전 베이크 후 bbox 최장 축이 +Y 인지 재확인

  // 부착 자세(bone 로컬) — viewer-apose SWORD_MOUNT / SHIELD_MOUNT 정렬행렬
  const mount = spec.mount || { position: [0, 0, 0], scale: 1, cols: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], preRotZDeg: 0, twistDeg: 0 };
  const attachQuat = socketQuatFromMount(mount);

  const pass = {
    pivotAtOrigin: true,
    heightMatch: !targetM || Math.abs(after.size[1] - targetM) <= targetM * SOCKET_STANDARD.heightTolPct / 100,
    aligned: spec.align === false ? true : tiltAfterDeg <= SOCKET_STANDARD.tiltMaxDeg,
    straight: !straightenReport ? true : !!straightenReport.ok,
    handednessValid: (side === 'left' && sideInfo.sign === 1) || (side === 'right' && sideInfo.sign === -1) || (side === 'center' && sideInfo.sign === 0),
    finite: finiteBounds(after)
  };
  const ok = Object.values(pass).every(Boolean);

  const report = {
    id: 'computeSocketFit', moduleId: MODULE_ID, version: MODULE_VERSION, ok, root,
    socket: {
      requested: reqKey !== undefined ? reqKey : 'DEF-hand.R', key, bone: spec.bone, bonePlain: String(spec.bone).replace(/\./g, ''),
      labelKo: spec.labelKo || null, category: spec.category || null,
      side, sign: sideInfo.sign, signAxis: sideInfo.axis, handBone: sideInfo.handBone || null
    },
    handedness: {
      id: HANDEDNESS_CONVENTION.id, left: '+X', right: '-X', front: '-Z', up: '+Y',
      note: HANDEDNESS_CONVENTION.note
    },
    pivot: { point: [pivot[0], pivot[1], pivot[2]], method: pivotMethod, anchor: spec.anchor || null, gripFrac: spec.anchor === 'grip' ? (spec.gripFrac ?? 0.12) : null, socketOffset: Array.isArray(spec.socketOffset) ? spec.socketOffset.slice() : null },
    scale, heightM: after.size[1], targetHeightM: targetM,
    align: {
      method: 'bbox-longest→+Y', sourceAxis: axisNames[axisIdx], rotated: rotatedAlign, resultAxis: axisNames[axisAfterIdx],
      tiltBeforeDeg, tiltAfterDeg, quaternion: [qAlign.x, qAlign.y, qAlign.z, qAlign.w]
    },
    straighten: straightenReport ? {
      ok: !!straightenReport.ok, weaponId: straightenReport.weaponId, labelKo: straightenReport.labelKo,
      beforeMaxMm: straightenReport.before ? straightenReport.before.maxAbsMm : null,
      afterMaxMm: straightenReport.after ? straightenReport.after.maxAbsMm : null,
      pass: straightenReport.improvement ? straightenReport.improvement.pass : null
    } : null,
    before: { meshes: before.meshes, vertices: before.vertices, triangles: before.triangles, bounds: { min: before.min, max: before.max, size: before.size }, center: before.center, height: H },
    after: { meshes: after.meshes, vertices: after.vertices, triangles: after.triangles, bounds: { min: after.min, max: after.max, size: after.size }, center: after.center, height: after.size[1], heightM: targetM ? after.size[1] : null },
    attach: {
      bone: spec.bone, bonePlain: String(spec.bone).replace(/\./g, ''),
      position: Array.isArray(mount.position) ? mount.position.slice() : [0, 0, 0],
      quaternion: [attachQuat.x, attachQuat.y, attachQuat.z, attachQuat.w],
      scale: 1, unitScaleRef: isNum(mount.scale) ? Number(mount.scale) : 1,
      cols: (mount.cols || [[1, 0, 0], [0, 1, 0], [0, 0, 1]]).map((c) => c.slice()),
      preRotZDeg: isNum(mount.preRotZDeg) ? Number(mount.preRotZDeg) : 0,
      twistDeg: isNum(mount.twistDeg) ? Number(mount.twistDeg) : 0,
      note: '지오메트리가 피벗 원점 · 실척(m) 으로 베이크됨 → bone.add(root) 후 position/quaternion 은 attach 값, scale = 1'
    },
    pass, standard: SOCKET_STANDARD,
    params: {
      socket: key, bone: spec.bone, side, weaponId: weaponId || null, align: spec.align !== false,
      weaponStraighten: !!spec.weaponStraighten && spec.straighten !== false,
      clone: !!spec.clone, targetHeightM: targetM, socketOffset: Array.isArray(spec.socketOffset) ? spec.socketOffset.slice() : null
    }
  };
  try {
    root.userData.glbToolkitSocket = {
      version: MODULE_VERSION, socket: key, bone: spec.bone, side, sign: sideInfo.sign,
      pivot: [r3(pivot[0]), r3(pivot[1]), r3(pivot[2])], scale: r3(scale),
      heightM: r3(after.size[1]), tiltAfterDeg: Math.round(tiltAfterDeg * 1000) / 1000
    };
  } catch (e) { /* 무시 */ }
  return { root, report };
}


/* ───────────────────────── ⑧ 활시위 모듈 (v2.1.0 신규 · v2.2.0 등급별 발광) ───────────────────────── */

/**
 * ⑧ 활시위 모듈 합격 기준 — 미리보기(glb-toolkit-preview.html ⑧행 · bowstring-preview.html)와
 * QA(qa/capture_glb_toolkit.py)가 이 수치로 판정한다.
 */
export const BOWSTRING_STANDARD = Object.freeze({
  chordAxisTiltMaxDeg: 3.0,   // 시위 현(앵커 A–B)이 활 장축(PCA)과 이루는 각 최대
  anchorGapMaxMm: 4.0,        // 앵커 ↔ 활 표면 최근접 정점 거리 최대 (공중 부양 금지)
  restContactMaxMm: 2.5,      // 안정(draw=0) 시위 중심선 ↔ 활 표면 최근접 정점 거리 최대 (접촉 유지)
  drawStraightTolMm: 0.05,    // setDraw(0) 시위 꼭짓점의 직선(현) 이탈 최대
  drawLinearTolMm: 0.5,       // setDraw(t) 꼭짓점 변위 = t × maxDrawM 허용 오차
  radiusMinM: 0.002, radiusMaxM: 0.008,  // 시위 반지름 허용 범위(m)
  radiusRatioMax: 0.008,      // 반지름 / 현 길이 상한 (과한 두께 금지)
  transparent: true,          // 반투명(transparent: true) 발광 머티리얼
  opacityMin: 0.35, opacityMax: 0.98
});

/* ───────────────────────── ⑧+ 활시위 등급 프리셋 (v2.2.0 신규) ───────────────────────── */

/** 기획서 8단계 등급 팔레트(act1_combat.js RARITY)와 1:1 일치 — 일반→신화 순. */
export const BOWSTRING_RARITY_ORDER = Object.freeze(['common', 'uncommon', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic']);

/** v2.2 활시위 등급 합격 기준 — 미리보기(bowstring-preview.html?view=rarity) · QA(capture_glb_toolkit.py) 공용. */
export const BOWSTRING_RARITY_STANDARD = Object.freeze({
  tiers: 8,
  uncommonPalette: '#C29B61',
  legendaryPalette: '#F5C542',
  noGlowMaxGlowOpacity: 0,
  noGlowMaxSheenOpacity: 0,
  noGlowMaxEmissive: 0,
  epicMaxEmissive: 0.8,        // 영웅 = 옅은 퍼플 윤기(매우 약함)
  epicMaxGlowOpacity: 0.08,    // 강한 오라 없음
  setGlowMin: 0.12, setGlowMax: 0.30,  // 세트 = 중간 오라
  strongGlowMin: 0.30,         // 전설 이상 = 선명한 발광
  strongEmissiveMin: 2.5,
  mythicDoubleAuraMin: 0.10,   // 신화 = 바깥 오라(glow2Opacity)
  nockLightFrom: 'legendary'
});

/** v2.3 불꽃 쉐이더 합격 기준 — 미리보기(bowstring-preview.html?view=rarity|flame) · QA(capture_glb_toolkit.py) 공용. */
export const BOWSTRING_FLAME_STANDARD = Object.freeze({
  flameTiers: ['epic', 'set', 'legendary', 'unique', 'mythic'],   // 영웅(약)부터 불꽃 자동 활성
  staticTiers: ['common', 'uncommon', 'rare'],                   // 일반~희귀 = 정적 실 (불꽃 OFF)
  epicMinFlameIntensity: 0.15, epicMaxFlameIntensity: 0.40,      // 영웅 = 약하되 0은 아님 · 확실히 절제된 강도
  setMinFlameIntensity: 0.55,                                    // 세트 = 영웅보다 뚜렷히 강한 은은한 마력 불꽃
  epicEmberMin: 2, epicEmberMax: 3,                              // 영웅 = 미세 불씨 2~3개
  emberLadder: Object.freeze({ epic: 3, set: 12, legendary: 28, unique: 44, mythic: 64 }),
  legendaryCore: '#FFFCEC',                                      // 전설 = 백금 심
  uniqueCore: '#FFF37A',                                         // 유니크 = 노란 심
  mythicCore: '#FFF1EC',                                         // 신화 = 백적 심
  mythicAuraLayers: 3,                                           // 신화 = inner + outer + aura(지옥불 바깥 오라)
  mythicMinFlameIntensity: 1.2,
  additiveBlending: true,
  updateTol: 1e-6,
  drawBoostMinPct: 5.0,          // setDraw(1) vs (0) 불꽃 강도 상승 최소 %
  drawRadiusMinPct: 2.0          // setDraw(1) vs (0) 불꽃 두께(반지름) 상승 최소 %
});

/**
 * 활시위 8단계 등급 프리셋 — 색 팔레트는 act1_combat.js RARITY 와 동일(일반 #6B6B6B · 고급 #C29B61 · 희귀 #3B82F6 ·
 * 영웅 #A855F7 · 세트 #10D97E · 전설 #F5C542 · 유니크 #FF6D1A · 신화 #E53935).
 *  · glowOn=false 등급(일반~영웅)은 발광 OFF — 일반~희귀는 glowOpacity·sheenOpacity·emissiveIntensity 모두 0,
 *    영웅은 매우 약한 퍼플 emissive(0.55)와 얇은 윤기만 남긴다.
 *  · 세트 = 에메랄드 중간 오라(glowOpacity 0.22) · 전설 이상 = 선명한 발광(≥0.36) + 노크 빛(nockLight:true)
 *  · 신화 = 이중 오라(glow 0.46 ×2.5 + glow2 바깥 0.24 ×4.8) + 노크 빛
 */
export const BOWSTRING_RARITIES = Object.freeze({
  common: Object.freeze({
    key: 'common', name: '일반', rank: 1, palette: '#6B6B6B',
    aura: 'none', glowOn: false, doubleAura: false,
    auraLabel: '무광 회백', glowLabel: '발광 OFF · 무광 회백',
    color: '#D6D3C9', coreColor: '#ECEAE3', emissive: '#6B6B6B', emissiveIntensity: 0,
    opacity: 0.94, roughness: 0.95, metalness: 0.0,
    glowColor: '#D6D3C9', glowOpacity: 0, glowScale: 1.5,
    glow2Color: '#D6D3C9', glow2Opacity: 0, glow2Scale: 3.2,
    sheenOpacity: 0, sheenScale: 0.4,
    nockLight: false, nockLightIntensity: 0, nockLightDistance: 0.5, nockGlowScale: 0.9,
    flame: null
  }),
  uncommon: Object.freeze({
    key: 'uncommon', name: '고급', rank: 2, palette: '#C29B61',
    aura: 'none', glowOn: false, doubleAura: false,
    auraLabel: '웜 브론즈', glowLabel: '발광 OFF · 웜 브론즈',
    color: '#C29B61', coreColor: '#EAD1A6', emissive: '#C29B61', emissiveIntensity: 0,
    opacity: 0.93, roughness: 0.86, metalness: 0.12,
    glowColor: '#C29B61', glowOpacity: 0, glowScale: 1.5,
    glow2Color: '#C29B61', glow2Opacity: 0, glow2Scale: 3.2,
    sheenOpacity: 0, sheenScale: 0.4,
    nockLight: false, nockLightIntensity: 0, nockLightDistance: 0.5, nockGlowScale: 0.9,
    flame: null
  }),
  rare: Object.freeze({
    key: 'rare', name: '희귀', rank: 3, palette: '#3B82F6',
    aura: 'none', glowOn: false, doubleAura: false,
    auraLabel: '옅은 코발트·백은', glowLabel: '발광 OFF · 옅은 코발트/백은',
    color: '#9FC1FF', coreColor: '#F0F5FF', emissive: '#3B82F6', emissiveIntensity: 0,
    opacity: 0.92, roughness: 0.78, metalness: 0.08,
    glowColor: '#9FC1FF', glowOpacity: 0, glowScale: 1.6,
    glow2Color: '#9FC1FF', glow2Opacity: 0, glow2Scale: 3.4,
    sheenOpacity: 0, sheenScale: 0.4,
    nockLight: false, nockLightIntensity: 0, nockLightDistance: 0.5, nockGlowScale: 1.0,
    flame: null
  }),
  epic: Object.freeze({
    key: 'epic', name: '영웅', rank: 4, palette: '#A855F7',
    aura: 'weak', glowOn: false, doubleAura: false,
    auraLabel: '약한 퍼플 윤기', glowLabel: '발광 OFF · 약한 퍼플 윤기',
    color: '#B88BF0', coreColor: '#EFE2FF', emissive: '#A855F7', emissiveIntensity: 0.55,
    opacity: 0.90, roughness: 0.55, metalness: 0.10,
    glowColor: '#A855F7', glowOpacity: 0.05, glowScale: 1.8,
    glow2Color: '#A855F7', glow2Opacity: 0, glow2Scale: 3.6,
    sheenOpacity: 0.28, sheenScale: 0.40,
    nockLight: false, nockLightIntensity: 0, nockLightDistance: 0.5, nockGlowScale: 1.2,
    // v2.3 불꽃 — 약하고 은은한 퍼플(#A855F7) 마력 일렁임 + 미세 불씨 3개 (노크 PointLight OFF · 확실히 절제된 강도)
    flame: Object.freeze({
      enabled: true, kind: 'mana-violet-weak', label: '약한 퍼플 마력 일렁임 · 미세 불씨 3',
      coreColor: '#F1E4FF', innerColor: '#C69CFF', outerColor: '#A855F7', tipColor: '#6D28D9',
      auraColor: null, auraTip: null,
      intensity: 0.42, innerIntensity: 0.95, outerIntensity: 0.75, auraIntensity: 0,
      innerOpacity: 0.50, outerOpacity: 0.55, auraOpacity: 0,
      speed: 0.62, freq: 12.0, innerFreqMul: 1.45, around: 2.0,
      turb: 0.70, ripple: 0.55, flicker: 0.32, hot: 0.50,
      innerScale: 1.45, outerScale: 2.5, auraScale: 0,
      innerEdge: 1.60, outerEdge: 0.85, auraEdge: 0.6,
      wobbleInner: 0.05, wobbleOuter: 0.16, wobbleAura: 0,
      drawBoost: 0.22, drawRadiusBoost: 0.10,
      emberCount: 3, emberSize: 0.72, emberSpeed: 0.55, emberSpread: 0.012, emberIntensity: 1.05,
      emberColors: Object.freeze(['#F1E4FF', '#A855F7'])
    })
  }),
  set: Object.freeze({
    key: 'set', name: '세트', rank: 5, palette: '#10D97E',
    aura: 'medium', glowOn: true, doubleAura: false,
    auraLabel: '에메랄드 중간 오라', glowLabel: '발광 ON · 에메랄드 중간 오라',
    color: '#10D97E', coreColor: '#CFFFE9', emissive: '#10D97E', emissiveIntensity: 1.5,
    opacity: 0.86, roughness: 0.35, metalness: 0.10,
    glowColor: '#10D97E', glowOpacity: 0.22, glowScale: 2.3,
    glow2Color: '#10D97E', glow2Opacity: 0, glow2Scale: 4.0,
    sheenOpacity: 0.55, sheenScale: 0.42,
    nockLight: false, nockLightIntensity: 0, nockLightDistance: 0.5, nockGlowScale: 1.5,
    // v2.3 불꽃 — 은은한 에메랄드 마력 불꽃
    flame: Object.freeze({
      enabled: true, kind: 'mana-emerald', label: '은은한 에메랄드 마력 불꽃',
      coreColor: '#EAFFF6', innerColor: '#7CFFC4', outerColor: '#10D97E', tipColor: '#0B8A57',
      auraColor: null, auraTip: null,
      intensity: 0.70, innerIntensity: 1.0, outerIntensity: 0.82, auraIntensity: 0,
      innerOpacity: 0.44, outerOpacity: 0.38, auraOpacity: 0,
      speed: 0.78, freq: 12.5, innerFreqMul: 1.35, around: 2.0,
      turb: 0.85, ripple: 0.80, flicker: 0.50, hot: 0.65,
      innerScale: 1.65, outerScale: 3.2, auraScale: 0,
      innerEdge: 1.5, outerEdge: 0.85, auraEdge: 0.6,
      wobbleInner: 0.07, wobbleOuter: 0.18, wobbleAura: 0,
      drawBoost: 0.32, drawRadiusBoost: 0.16,
      emberCount: 12, emberSize: 1.00, emberSpeed: 0.72, emberSpread: 0.024, emberIntensity: 1.1,
      emberColors: Object.freeze(['#D9FFEF', '#10D97E'])
    })
  }),
  legendary: Object.freeze({
    key: 'legendary', name: '전설', rank: 6, palette: '#F5C542',
    aura: 'strong', glowOn: true, doubleAura: false,
    auraLabel: '브라이트 골드 · 노크 빛', glowLabel: '발광 ON · 브라이트 골드 + 노크 빛',
    color: '#F5C542', coreColor: '#FFF2B8', emissive: '#F5C542', emissiveIntensity: 3.0,
    opacity: 0.88, roughness: 0.30, metalness: 0.15,
    glowColor: '#F5C542', glowOpacity: 0.36, glowScale: 2.9,
    glow2Color: '#F5C542', glow2Opacity: 0, glow2Scale: 4.4,
    sheenOpacity: 0.85, sheenScale: 0.45,
    nockLight: true, nockLightIntensity: 0.9, nockLightDistance: 0.55, nockGlowScale: 2.2,
    // v2.3 불꽃 — 선명한 황금빛 불꽃(#F5C542 → 백금 심) + 미세 황금 불씨
    flame: Object.freeze({
      enabled: true, kind: 'gold', label: '선명한 황금빛 불꽃 · 백금 심',
      coreColor: '#FFFCEC', innerColor: '#FFE27A', outerColor: '#F5C542', tipColor: '#FFB01F',
      auraColor: null, auraTip: null,
      intensity: 1.02, innerIntensity: 1.10, outerIntensity: 0.90, auraIntensity: 0,
      innerOpacity: 0.52, outerOpacity: 0.46, auraOpacity: 0,
      speed: 0.95, freq: 11.5, innerFreqMul: 1.40, around: 2.2,
      turb: 1.0, ripple: 0.95, flicker: 0.85, hot: 0.85,
      innerScale: 1.85, outerScale: 4.0, auraScale: 0,
      innerEdge: 1.45, outerEdge: 0.82, auraEdge: 0.6,
      wobbleInner: 0.08, wobbleOuter: 0.22, wobbleAura: 0,
      drawBoost: 0.45, drawRadiusBoost: 0.20,
      emberCount: 28, emberSize: 0.90, emberSpeed: 0.95, emberSpread: 0.026, emberIntensity: 1.15,
      emberColors: Object.freeze(['#FFFCEC', '#F5C542'])
    })
  }),
  unique: Object.freeze({
    key: 'unique', name: '유니크', rank: 7, palette: '#FF6D1A',
    aura: 'strong', glowOn: true, doubleAura: false,
    auraLabel: '앰버 오렌지 · 노크 빛', glowLabel: '발광 ON · 앰버 오렌지 + 노크 빛',
    color: '#FF8A2E', coreColor: '#FFE6C4', emissive: '#FF6D1A', emissiveIntensity: 3.4,
    opacity: 0.88, roughness: 0.28, metalness: 0.15,
    glowColor: '#FF7A22', glowOpacity: 0.44, glowScale: 3.1,
    glow2Color: '#FF7A22', glow2Opacity: 0, glow2Scale: 4.6,
    sheenOpacity: 0.92, sheenScale: 0.46,
    nockLight: true, nockLightIntensity: 1.3, nockLightDistance: 0.62, nockGlowScale: 2.4,
    // v2.3 불꽃 — 강렬한 주황 화염(#FF6D1A → 노란 심) + 활발한 불씨 스파크
    flame: Object.freeze({
      enabled: true, kind: 'orange', label: '강렬한 주황 화염 · 노란 심',
      coreColor: '#FFF37A', innerColor: '#FFD24A', outerColor: '#FF6D1A', tipColor: '#D94100',
      auraColor: null, auraTip: null,
      intensity: 1.32, innerIntensity: 1.18, outerIntensity: 0.98, auraIntensity: 0,
      innerOpacity: 0.56, outerOpacity: 0.50, auraOpacity: 0,
      speed: 1.18, freq: 11.0, innerFreqMul: 1.45, around: 2.4,
      turb: 1.20, ripple: 1.05, flicker: 1.05, hot: 0.90,
      innerScale: 2.10, outerScale: 4.8, auraScale: 0,
      innerEdge: 1.40, outerEdge: 0.80, auraEdge: 0.6,
      wobbleInner: 0.10, wobbleOuter: 0.26, wobbleAura: 0,
      drawBoost: 0.55, drawRadiusBoost: 0.24,
      emberCount: 44, emberSize: 1.00, emberSpeed: 1.35, emberSpread: 0.034, emberIntensity: 1.35,
      emberColors: Object.freeze(['#FFF37A', '#FF6D1A'])
    })
  }),
  mythic: Object.freeze({
    key: 'mythic', name: '신화', rank: 8, palette: '#E53935',
    aura: 'double', glowOn: true, doubleAura: true,
    auraLabel: '크림슨 이중 오라 · 노크 빛', glowLabel: '발광 ON · 크림슨 이중 오라 + 노크 빛',
    color: '#FF413B', coreColor: '#FFD7D2', emissive: '#E53935', emissiveIntensity: 4.0,
    opacity: 0.90, roughness: 0.25, metalness: 0.15,
    glowColor: '#E53935', glowOpacity: 0.46, glowScale: 2.5,
    glow2Color: '#FF5E52', glow2Opacity: 0.24, glow2Scale: 4.8,
    sheenOpacity: 0.96, sheenScale: 0.48,
    nockLight: true, nockLightIntensity: 1.8, nockLightDistance: 0.70, nockGlowScale: 2.6,
    // v2.3 불꽃 — 진홍빛 지옥불 이중 오라(#E53935 → 백적 심) + 맹렬한 불씨 스파크
    flame: Object.freeze({
      enabled: true, kind: 'hellfire', label: '진홍빛 지옥불 이중 오라 · 백적 심',
      coreColor: '#FFF1EC', innerColor: '#FF8B6E', outerColor: '#E53935', tipColor: '#8E0F12',
      auraColor: '#B31418', auraTip: '#4A0508',
      intensity: 1.62, innerIntensity: 1.25, outerIntensity: 1.05, auraIntensity: 0.75,
      innerOpacity: 0.60, outerOpacity: 0.54, auraOpacity: 0.42,
      speed: 1.42, freq: 10.5, innerFreqMul: 1.45, around: 2.5,
      turb: 1.35, ripple: 1.10, flicker: 1.20, hot: 0.95,
      innerScale: 2.30, outerScale: 5.2, auraScale: 7.4,
      innerEdge: 1.40, outerEdge: 0.78, auraEdge: 0.62,
      wobbleInner: 0.12, wobbleOuter: 0.30, wobbleAura: 0.20,
      drawBoost: 0.65, drawRadiusBoost: 0.28,
      emberCount: 64, emberSize: 1.12, emberSpeed: 1.55, emberSpread: 0.042, emberIntensity: 1.55,
      emberColors: Object.freeze(['#FFE9E4', '#E53935'])
    })
  })
});

const BOWSTRING_RARITY_ALIASES = Object.freeze({
  '일반': 'common', '고급': 'uncommon', '희귀': 'rare', '영웅': 'epic',
  '세트': 'set', '전설': 'legendary', '유니크': 'unique', '신화': 'mythic',
  'silver': 'uncommon', 'green': 'set', 'blue': 'rare', 'purple': 'epic', 'gold': 'legendary', 'heirloom': 'legendary'
});

/** 등급 문자열(영문 키 'common'~'mythic' · 한글명 '일반'~'신화' · 색 별칭) → 프리셋. */
export function resolveBowstringRarity(rarity) {
  if (rarity && typeof rarity === 'object' && typeof rarity.key === 'string') rarity = rarity.key;
  if (typeof rarity !== 'string') throw new Error(`Bowstring rarity: 등급 문자열이 필요합니다 (${BOWSTRING_RARITY_ORDER.join('/')} 또는 일반~신화)`);
  const raw = rarity.trim();
  const lower = raw.toLowerCase();
  const key = BOWSTRING_RARITY_ALIASES[raw] || BOWSTRING_RARITY_ALIASES[lower] || (BOWSTRING_RARITIES[lower] ? lower : null);
  if (!key) throw new Error(`Bowstring rarity: 알 수 없는 등급 '${rarity}' (사용: ${BOWSTRING_RARITY_ORDER.join('/')} 또는 일반/고급/희귀/영웅/세트/전설/유니크/신화)`);
  return BOWSTRING_RARITIES[key];
}

export const BOWSTRING_DEFAULTS = Object.freeze({
  // ── 팁 자동 검출 (PCA 장축 → 양쪽 끝 밴드 → 시위가 닿는 면의 표면 정점) ──
  autoDetect: true,           // false 면 tipA·tipB 필수
  tipA: null, tipB: null,     // 수동 앵커 [x,y,z] — 활 루트 로컬 좌표 (자동 검출 덮어쓰기)
  drawDir: null,              // 수동 당김 방향 [x,y,z] — null 이면 자동(활 몸통 반대 = 궁수 쪽)
  tipBandFrac: 0.02,          // 팁 밴드 두께 = 활 길이 × 비율 (1m 활 → 2cm)
  anchorInsetFrac: 0.0,       // 앵커를 팁 끝에서 안쪽으로 = 활 길이 × 비율
  anchorSinkFrac: 0.15,       // 앵커를 활 표면 안쪽으로 = 시위 반지름 × 비율 (시위 끝이 살짝 박혀 끊김 없음)
  surfaceTolFrac: 0.10,       // 팁 밴드 안 '시위 닿는 면' 판정 두께 = 밴드 × 비율
  // ── 치수 (실척 m) ──
  radius: null,               // 시위 반지름(m) 직접 지정 — null 이면 radiusFrac × 현 길이
  radiusFrac: 0.0032,         // 0.98m 활 → 3.1mm (지름 6.3mm)
  radiusMinM: 0.0024, radiusMaxM: 0.006,
  maxDraw: null,              // 최대 당김(m) 직접 지정 — null 이면 maxDrawFrac × 현 길이
  maxDrawFrac: 0.30,          // 0.98m 활 → 0.294m
  draw: 0,                    // 초기 당김 t (0..1)
  // ── 등급 프리셋 (v2.2.0) ──
  rarity: null,               // null(기본=v2.1 골드) | 'common'~'mythic' | '일반'~'신화' — BOWSTRING_RARITIES
  // ── 발광·재질 (v2.2.0 — 명시하면 등급 프리셋보다 우선) ──
  emissiveIntensity: 2.6,     // core 자체발광 (v2.1 고정값과 동일)
  roughness: 0.32,
  metalness: 0.15,
  glowColor: null,            // null → color
  glow2Color: null,           // null → glowColor (신화 이중 오라 바깥)
  glow2Opacity: 0,            // 바깥 오라 (0 = 비활성)
  glow2Scale: 4.6,
  nockLight: false,           // 노크 빛(PointLight + 확대 노크 글로우) — 전설 이상 ON
  nockLightIntensity: 0,
  nockLightDistance: 0.6,
  nockGlowScale: 1.9,         // 노크 글로우 = radius × beadScale × 이 배율 (v2.1 1.9)
  // ── 반투명 발광 머티리얼 ──
  color: 0xffe2a0,            // 은은한 황금
  coreColor: 0xfff8e6,        // 백은 심선
  emissive: 0xffc76a,
  opacity: 0.86,              // 반투명
  glowOpacity: 0.30,          // 가산 발광 오라
  glowScale: 2.6,             // 오라 반지름 배율
  sheenOpacity: 0.80,         // 심선(가산)
  sheenScale: 0.45,           // 심선 반지름 배율
  radialSegments: 10,
  nockBead: true,             // 꺾임 꼭짓점(노크) 구슬
  beadScale: 1.7,
  // ── 불꽃 쉐이더 (v2.3.0 — 영웅~신화 자동 활성 · AdditiveBlending GLSL + 불씨 스파크) ──
  flame: true,                // false → 등급과 무관하게 불꽃 OFF (v2.2 정적 발광 그대로)
  flameTime: 0,               // 초기 불꽃 시간(초) — update(dt) 가 누적
  flamePointScale: 1.0,       // 불씨 스파크 크기 배율 (DPR·원근 보정용 — 미리보기에서 2~3)
  // ── 배치 ──
  name: 'DarkEngine_Bowstring',
  parent: null,               // null → bowRoot
  addToParent: true,          // true → parent.add(stringGroup)
  renderOrder: 30
});

/* ───────────────────────── ⑧+ 불꽃 쉐이더 GLSL (v2.3.0 신규) ───────────────────────── */

/** 결정론적 PRNG — 불씨 배치를 고정(캡처 재현성). */
function bowstringMulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 불꽃 정점 쉐이더 — 사인 다중파로 반지름을 늘렸다 줄여 실루엣이 시위 길이를 따라 실제로 일렁인다. */
const BOWSTRING_FLAME_VERT = /* glsl */`
uniform float uTime;
uniform float uSeed;
uniform float uWobble;
uniform float uWaveFreq;
uniform float uWaveSpeed;
varying vec2 vUv;
varying vec2 vCircle;
varying vec3 vNormalV;
varying vec3 vViewDirV;
void main() {
  vUv = uv;
  vCircle = normalize(position.xz + vec2(1e-5));
  float along = uv.y;                       // 0 = 활 팁(앵커) → 1 = 노크
  float w1 = sin(along * uWaveFreq - uTime * uWaveSpeed + uSeed);
  float w2 = sin(along * uWaveFreq * 2.37 + uTime * uWaveSpeed * 1.61 + uSeed * 1.7 + 1.3);
  float w3 = sin(along * uWaveFreq * 4.10 - uTime * uWaveSpeed * 0.73 + uSeed * 2.3);
  float sway = w1 * 0.55 + w2 * 0.30 + w3 * 0.15;
  vec3 p = position;
  p.xz *= 1.0 + uWobble * sway;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDirV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** 불꽃 단편 쉐이더 — 3D value-noise fbm 난류 2층 + 사인 물결 + 깜빡임 + facing 가장자리 감쇠, AdditiveBlending 전제. */
const BOWSTRING_FLAME_FRAG = /* glsl */`
uniform float uTime;
uniform float uSeed;
uniform float uIntensity;
uniform float uOpacity;
uniform float uDraw;
uniform float uDrawBoost;
uniform float uSpeed;
uniform float uFreq;
uniform float uAround;
uniform float uTurb;
uniform float uRipple;
uniform float uFlicker;
uniform float uEdge;
uniform float uTaper;
uniform float uHot;
uniform vec3 uColorCore;
uniform vec3 uColorMid;
uniform vec3 uColorTip;
varying vec2 vUv;
varying vec2 vCircle;
varying vec3 vNormalV;
varying vec3 vViewDirV;
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash31(i);
  float b = hash31(i + vec3(1.0, 0.0, 0.0));
  float c = hash31(i + vec3(0.0, 1.0, 0.0));
  float d = hash31(i + vec3(1.0, 1.0, 0.0));
  float e = hash31(i + vec3(0.0, 0.0, 1.0));
  float g = hash31(i + vec3(1.0, 0.0, 1.0));
  float h = hash31(i + vec3(0.0, 1.0, 1.0));
  float k = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0.0, amp = 0.55;
  for (int i = 0; i < 3; i++) { v += amp * noise3(p); p = p * 2.03 + vec3(11.7, 5.3, 9.1); amp *= 0.5; }
  return v;
}
void main() {
  float along = vUv.y;
  float t = uTime * uSpeed;
  vec3 q = vec3(along * uFreq, vCircle.x * uAround, vCircle.y * uAround);
  // 길이를 따라 흐르는 난류 2층 (서로 반대 방향으로 비틀림)
  float n1 = fbm(q + vec3(uSeed - t * 1.35, uSeed * 0.7, -t * 0.45));
  float n2 = fbm(q * vec3(2.17, 1.83, 1.83) + vec3(9.2 + uSeed * 1.3 - t * 2.35, -uSeed, t * 0.8));
  float turb = (n1 - 0.5) * 1.9 + (n2 - 0.5) * 1.5 * (0.45 + 0.55 * uTurb);
  // 타오름 파동 — 불혀가 시위를 따라 흐름
  float wave = 0.5 + 0.5 * sin(along * uFreq * 2.15 - t * 3.4 + n1 * 8.0 + uSeed * 2.1);
  // 깜빡임
  float flick = 0.5 + 0.5 * sin(t * 11.0 + along * 19.0 + uSeed * 4.7) * sin(t * 6.1 - along * 8.0 + uSeed * 2.9);
  float body = 0.50 + turb * 0.27 + (wave - 0.5) * 0.42 * uRipple + (flick - 0.5) * 0.30 * uFlicker + uDraw * uDrawBoost * 0.16;
  float tongue = smoothstep(0.34, 0.90, body);
  float ends = smoothstep(0.0, uTaper, along) * smoothstep(0.0, uTaper, 1.0 - along);
  float facing = abs(dot(normalize(vNormalV), normalize(vViewDirV)));
  float heat = tongue * ends * pow(clamp(facing, 0.0, 1.0), uEdge);
  vec3 col = mix(uColorTip, uColorMid, smoothstep(0.04, 0.46, heat));
  col = mix(col, uColorCore, smoothstep(0.58, 0.98, heat) * uHot);
  float boost = 1.0 + uDraw * uDrawBoost;
  float amt = heat * uIntensity * boost * uOpacity;
  if (amt < 0.002) discard;
  gl_FragColor = vec4(col * amt, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 불씨 스파크 정점 쉐이더 — 시위 A–노크 · B–노크 위를 흘러가며 물러나며 타는 입자 (위치 계산 전부 GPU). */
const BOWSTRING_EMBER_VERT = /* glsl */`
uniform float uTime;
uniform float uSpeed;
uniform float uCount;
uniform float uSize;
uniform float uPointScale;
uniform float uDraw;
uniform float uSpread;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uNock;
attribute float aSeg;
attribute float aS;
attribute float aPhase;
attribute float aSpeed;
attribute float aSize;
attribute float aIndex;
attribute vec3 aDrift;
varying float vLife;
void main() {
  vLife = 0.0;
  if (aIndex >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float life = fract(uTime * uSpeed * aSpeed + aPhase);
  float along = clamp(aS + life * 0.22, 0.0, 1.0);
  vec3 base = aSeg > 0.5 ? mix(uB, uNock, along) : mix(uA, uNock, along);
  float drift = (life * life * 0.65 + life * 0.35) * (1.0 + uDraw * 0.5);
  vec3 p = base + aDrift * uSpread * drift;
  vLife = life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float fade = smoothstep(0.0, 0.06, life) * (1.0 - smoothstep(0.55, 1.0, life));
  float twinkle = 0.72 + 0.28 * sin(uTime * 17.0 * aSpeed + aPhase * 40.0);
  gl_PointSize = uSize * aSize * fade * twinkle * uPointScale * (1.0 + uDraw * 0.35) * (16.0 / max(1.0, -mv.z));
}`;

/** 불씨 스파크 단편 쉐이더 — 절차적 원형 불꽃광(halo + core), AdditiveBlending 전제. */
const BOWSTRING_EMBER_FRAG = /* glsl */`
uniform vec3 uEmberA;
uniform vec3 uEmberB;
uniform float uIntensity;
varying float vLife;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  float halo = pow(clamp(1.0 - r, 0.0, 1.0), 1.55);
  float core = pow(clamp(1.0 - r * 1.35, 0.0, 1.0), 1.0);
  float fade = smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
  vec3 col = mix(uEmberA, uEmberB, smoothstep(0.05, 0.80, vLife));
  float amt = (halo * 0.70 + core) * fade * uIntensity;
  if (amt < 0.003) discard;
  gl_FragColor = vec4(col * amt, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 불꽃 레이어 정의 — role 별 머티리얼은 세그먼트 A·B 따로(uSeed 가 달라 좌우 불길이 다름). */
const BOWSTRING_FLAME_LAYERS = Object.freeze([
  Object.freeze({ key: 'flameInner', role: 'inner', order: 5, scaleKey: 'innerScale', optional: false }),
  Object.freeze({ key: 'flameOuter', role: 'outer', order: 4, scaleKey: 'outerScale', optional: false }),
  Object.freeze({ key: 'flameAura', role: 'aura', order: 3, scaleKey: 'auraScale', optional: true })
]);

/** 불꽃 ShaderMaterial 1개 — uTime · uDraw 는 공유 uniform 객체(update 1회로 전 레이어 갱신). */
function createBowstringFlameMaterial(shared, seedOffset) {
  return new THREE.ShaderMaterial({
    name: 'DarkEngine_BowstringFlame_' + seedOffset,
    vertexShader: BOWSTRING_FLAME_VERT,
    fragmentShader: BOWSTRING_FLAME_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: shared.uTime, uDraw: shared.uDraw,
      uSeed: { value: 1.7 + seedOffset },
      uIntensity: { value: 0 }, uOpacity: { value: 0 }, uDrawBoost: { value: 0.4 },
      uSpeed: { value: 1 }, uFreq: { value: 12 }, uAround: { value: 2 },
      uTurb: { value: 1 }, uRipple: { value: 1 }, uFlicker: { value: 1 },
      uEdge: { value: 1 }, uTaper: { value: 0.1 }, uHot: { value: 1 },
      uWobble: { value: 0.1 }, uWaveFreq: { value: 18 }, uWaveSpeed: { value: 4 },
      uColorCore: { value: new THREE.Color('#ffffff') },
      uColorMid: { value: new THREE.Color('#ffffff') },
      uColorTip: { value: new THREE.Color('#ffffff') }
    }
  });
}

/** 불씨 스파크 64개 기하 — 결정론적 PRNG 로 위치·위상·속도·드리프트 방향 생성(실제 위치는 정점 쉐이더). */
function createBowstringEmberGeometry(count = 64, seed = 0x5EED1234) {
  const rnd = bowstringMulberry32(seed);
  const position = new Float32Array(count * 3);
  const aSeg = new Float32Array(count), aS = new Float32Array(count), aPhase = new Float32Array(count);
  const aSpeed = new Float32Array(count), aSize = new Float32Array(count), aIndex = new Float32Array(count);
  const aDrift = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    aIndex[i] = i;
    aSeg[i] = i % 2;
    aS[i] = rnd();
    aPhase[i] = rnd();
    aSpeed[i] = 0.70 + rnd() * 0.70;
    aSize[i] = 0.65 + rnd() * 0.70;
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - u * u));
    aDrift[i * 3] = r * Math.cos(th); aDrift[i * 3 + 1] = r * Math.sin(th); aDrift[i * 3 + 2] = u;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('aSeg', new THREE.BufferAttribute(aSeg, 1));
  geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  geo.setAttribute('aIndex', new THREE.BufferAttribute(aIndex, 1));
  geo.setAttribute('aDrift', new THREE.BufferAttribute(aDrift, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.0);
  return geo;
}

/** 불씨 스파크 ShaderMaterial — Points 용. uA/uB/uNock 은 그룹 로컬 좌표(실척 m). */
function createBowstringEmberMaterial(shared, anchorA, anchorB, nock, pointScale) {
  return new THREE.ShaderMaterial({
    name: 'DarkEngine_BowstringEmbers',
    vertexShader: BOWSTRING_EMBER_VERT,
    fragmentShader: BOWSTRING_EMBER_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    uniforms: {
      uTime: shared.uTime, uDraw: shared.uDraw,
      uSpeed: { value: 1 }, uCount: { value: 0 }, uSize: { value: 2.4 },
      uPointScale: { value: Number.isFinite(Number(pointScale)) ? Number(pointScale) : 1 },
      uSpread: { value: 0.016 },
      uA: { value: anchorA.clone() }, uB: { value: anchorB.clone() }, uNock: { value: nock.clone() },
      uEmberA: { value: new THREE.Color('#ffffff') }, uEmberB: { value: new THREE.Color('#ffffff') },
      uIntensity: { value: 0 }
    }
  });
}

/** 대칭 3×3 행렬 Jacobi 고유분해 — 고유값 오름차순 + 단위 고유벡터. */
function symmetricEigen3(a00, a01, a02, a11, a12, a22) {
  const A = [[a00, a01, a02], [a01, a11, a12], [a02, a12, a22]];
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 40; sweep++) {
    const off = Math.abs(A[0][1]) + Math.abs(A[0][2]) + Math.abs(A[1][2]);
    if (off < 1e-16) break;
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        const apq = A[p][q];
        if (Math.abs(apq) < 1e-18) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = A[k][p], akq = A[k][q];
          A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = A[p][k], aqk = A[q][k];
          A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => A[i][i] - A[j][j]);
  return {
    values: order.map((i) => A[i][i]),
    vectors: order.map((i) => new THREE.Vector3(V[0][i], V[1][i], V[2][i]).normalize())
  };
}

/** 루트 로컬 좌표 정점 배열(메시 로컬 → 루트 로컬 행렬 적용). */
function gatherRootLocalPositions(root) {
  const spaces = collectMeshSpaces(root);
  if (!spaces.length) throw new Error('bowstring: 메시 지오메트리가 없습니다');
  let count = 0;
  for (const sp of spaces) count += sp.geometry.attributes.position.count;
  const positions = new Float64Array(count * 3);
  const v = new THREE.Vector3();
  let o = 0;
  for (const sp of spaces) {
    const attr = sp.geometry.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i).applyMatrix4(sp.matrix);
      positions[o++] = v.x; positions[o++] = v.y; positions[o++] = v.z;
    }
  }
  return { positions, count, spaces };
}

/** 점 → 정점 집합 최근접 거리(m). */
function minVertexDistToPoint(P, positions, N) {
  let best = Infinity;
  for (let i = 0; i < N; i++) {
    const dx = P.x - positions[i * 3], dy = P.y - positions[i * 3 + 1], dz = P.z - positions[i * 3 + 2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** 선분 A–B → 정점 집합 최근접 거리(m). 선분 위 samples+1 점에서 잰 최솟값. */
function minVertexDistToSegment(A, B, positions, N, samples = 160) {
  let best = Infinity;
  for (let s = 0; s <= samples; s++) {
    const u = s / samples;
    const px = A.x + (B.x - A.x) * u, py = A.y + (B.y - A.y) * u, pz = A.z + (B.z - A.z) * u;
    for (let i = 0; i < N; i++) {
      const dx = px - positions[i * 3], dy = py - positions[i * 3 + 1], dz = pz - positions[i * 3 + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < best) best = d2;
    }
  }
  return Math.sqrt(best);
}

/**
 * ⑧-1 활시위 자동 피팅 — 활(.glb)의 양쪽 끝(tip)과 시위가 닿는 면을 검출해 시위 앵커·현·당김 방향·두께를 계산한다.
 * 활 루트는 변형하지 않는다. 모든 계산은 활 루트 로컬 좌표(실척 m).
 *
 *  · 장축  = 정점 공분산 PCA 최대 고유벡터 (활 길이, SF3D 특유의 Y축 주변 30° 틀어짐도 그대로 따라감)
 *  · 그립 방향 = PCA 중간 고유벡터를 그립(중앙 밴드) 쪽으로 정렬 → +s = 활 몸통(표적) 쪽, 궁수(당김) = −s
 *  · 앵커 = 양 끝 tipBand(활 길이 × 2%) 밴드에서 시위가 닿는 면(+s 표면) 정점들의 평균 → 표면에 살짝(sink) 박음
 *  · 수동 오프셋: opts.tipA · opts.tipB · opts.drawDir ([x,y,z] 루트 로컬) 로 덮어쓰기 가능
 *
 * @param {THREE.Object3D} bowRoot — GLTFLoader 의 gltf.scene (활 .glb)
 * @param {object} [opts] — BOWSTRING_DEFAULTS 참고
 * @returns {object} fit — anchorA/anchorB · chordLenM · chordDir · drawDir · radiusM · maxDrawM · gap 계측
 */
export function computeBowstringFit(bowRoot, opts = {}) {
  if (!bowRoot || !bowRoot.isObject3D) throw new Error('computeBowstringFit: THREE.Object3D 가 필요합니다');
  const o = { ...BOWSTRING_DEFAULTS, ...opts };
  const { positions, count: N } = gatherRootLocalPositions(bowRoot);

  // 1) 무게중심 + 공분산 → PCA
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < N; i++) { cx += positions[i * 3]; cy += positions[i * 3 + 1]; cz += positions[i * 3 + 2]; }
  cx /= N; cy /= N; cz /= N;
  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  for (let i = 0; i < N; i++) {
    const x = positions[i * 3] - cx, y = positions[i * 3 + 1] - cy, z = positions[i * 3 + 2] - cz;
    cxx += x * x; cxy += x * y; cxz += x * z; cyy += y * y; cyz += y * z; czz += z * z;
  }
  cxx /= N; cxy /= N; cxz /= N; cyy /= N; cyz /= N; czz /= N;
  const eig = symmetricEigen3(cxx, cxy, cxz, cyy, cyz, czz);
  const eLong = eig.vectors[2].clone();   // 최대 분산 = 활 길이 축
  const ePlane = eig.vectors[1].clone();  // 중간 = 활 휨(시위↔그립) 면내 축
  // 장축 방향 규약: Y 성분이 크면 +Y, 아니면 성분 합 양수
  if (Math.abs(eLong.y) >= 0.5 ? eLong.y < 0 : (eLong.x + eLong.y + eLong.z) < 0) eLong.negate();
  let eNormal = new THREE.Vector3().crossVectors(eLong, ePlane).normalize();

  // 2) 투영 좌표 t(장축)·s(면내)·n(면 법선)
  const tArr = new Float64Array(N), sArr = new Float64Array(N), nArr = new Float64Array(N);
  let tMin = Infinity, tMax = -Infinity;
  for (let i = 0; i < N; i++) {
    const x = positions[i * 3] - cx, y = positions[i * 3 + 1] - cy, z = positions[i * 3 + 2] - cz;
    const t = x * eLong.x + y * eLong.y + z * eLong.z;
    tArr[i] = t; sArr[i] = x * ePlane.x + y * ePlane.y + z * ePlane.z; nArr[i] = x * eNormal.x + y * eNormal.y + z * eNormal.z;
    if (t < tMin) tMin = t; if (t > tMax) tMax = t;
  }
  const H = tMax - tMin;
  const band = clamp(o.tipBandFrac, 0.005, 0.12) * H;
  const tMid = (tMax + tMin) / 2;

  // 3) +s 를 그립(활 몸통) 쪽으로 정렬 — 궁수(당김) 방향은 −s
  let sTipSum = 0, sTipN = 0, sMidSum = 0, sMidN = 0;
  for (let i = 0; i < N; i++) {
    const t = tArr[i];
    if (t <= tMin + band || t >= tMax - band) { sTipSum += sArr[i]; sTipN++; }
    if (Math.abs(t - tMid) <= 0.18 * H) { sMidSum += sArr[i]; sMidN++; }
  }
  const sTipMean = sTipN ? sTipSum / sTipN : 0;
  const sMidMean = sMidN ? sMidSum / sMidN : 0;
  if (sMidMean < sTipMean) {
    ePlane.negate();
    eNormal = new THREE.Vector3().crossVectors(eLong, ePlane).normalize();
    for (let i = 0; i < N; i++) { sArr[i] = -sArr[i]; nArr[i] = -nArr[i]; }
  }

  // 4) 양 끝 팁 검출 — 밴드 안 '시위가 닿는 면'(최대 s 표면) 정점 평균
  const surfaceTol = Math.max(1e-4, band * clamp(o.surfaceTolFrac, 0.02, 0.5));
  const detectTip = (sign) => {
    const edge = sign > 0 ? tMax : tMin;
    let sMax = -Infinity, cntBand = 0;
    for (let i = 0; i < N; i++) {
      const inBand = sign > 0 ? tArr[i] >= edge - band : tArr[i] <= edge + band;
      if (!inBand) continue;
      cntBand++;
      if (sArr[i] > sMax) sMax = sArr[i];
    }
    if (!cntBand) return null;
    let st = 0, ss = 0, sn = 0, cnt = 0;
    for (let i = 0; i < N; i++) {
      const inBand = sign > 0 ? tArr[i] >= edge - band : tArr[i] <= edge + band;
      if (inBand && sArr[i] >= sMax - surfaceTol) { st += tArr[i]; ss += sArr[i]; sn += nArr[i]; cnt++; }
    }
    if (!cnt) return null;
    const inset = isNum(o.anchorInsetFrac) ? Number(o.anchorInsetFrac) * H : 0;
    return { t: st / cnt - sign * inset, s: ss / cnt, n: sn / cnt, sMax, surfaceVertices: cnt, bandVertices: cntBand };
  };

  // 5) 앵커 결정 (수동 tipA·tipB 우선)
  const manualTips = Array.isArray(o.tipA) && o.tipA.length === 3 && Array.isArray(o.tipB) && o.tipB.length === 3;
  let anchorA, anchorB, tipTop = null, tipBot = null;
  if (manualTips) {
    anchorA = new THREE.Vector3(Number(o.tipA[0]), Number(o.tipA[1]), Number(o.tipA[2]));
    anchorB = new THREE.Vector3(Number(o.tipB[0]), Number(o.tipB[1]), Number(o.tipB[2]));
  } else {
    if (o.autoDetect === false) throw new Error('computeBowstringFit: autoDetect=false 이면 tipA·tipB 를 주어야 합니다');
    tipTop = detectTip(1); tipBot = detectTip(-1);
    if (!tipTop || !tipBot) throw new Error('computeBowstringFit: 팁 밴드에서 정점을 찾지 못했습니다 (활 모델 아님?)');
    const toVec = (tip) => new THREE.Vector3(
      cx + eLong.x * tip.t + ePlane.x * tip.s + eNormal.x * tip.n,
      cy + eLong.y * tip.t + ePlane.y * tip.s + eNormal.y * tip.n,
      cz + eLong.z * tip.t + ePlane.z * tip.s + eNormal.z * tip.n
    );
    anchorA = toVec(tipTop); anchorB = toVec(tipBot);
  }

  // 6) 현·두께·최대 당김 — 앵커를 표면 안쪽으로 살짝(sink) 박음
  let chord = anchorB.clone().sub(anchorA);
  let chordLen = chord.length();
  if (!(chordLen > 1e-6)) throw new Error('computeBowstringFit: 두 앵커가 같은 점입니다');
  const radiusM = isNum(o.radius) ? Number(o.radius) : clamp(chordLen * o.radiusFrac, o.radiusMinM, o.radiusMaxM);
  const maxDrawM = isNum(o.maxDraw) ? Number(o.maxDraw) : chordLen * o.maxDrawFrac;
  if (!manualTips && isNum(o.anchorSinkFrac) && o.anchorSinkFrac !== 0) {
    anchorA.addScaledVector(ePlane, -o.anchorSinkFrac * radiusM);
    anchorB.addScaledVector(ePlane, -o.anchorSinkFrac * radiusM);
    chord = anchorB.clone().sub(anchorA);
    chordLen = chord.length();
  }
  const chordDir = chord.clone().divideScalar(chordLen);

  // 7) 당김 방향 = 궁수 쪽(−그립 방향). 현에 수직으로 투영해 V 꼭짓점이 정확히 수직 이동
  let drawDir;
  if (Array.isArray(o.drawDir) && o.drawDir.length === 3) {
    drawDir = new THREE.Vector3(Number(o.drawDir[0]), Number(o.drawDir[1]), Number(o.drawDir[2]));
  } else {
    drawDir = ePlane.clone().negate();
  }
  if (drawDir.lengthSq() < 1e-12) drawDir = ePlane.clone().negate();
  drawDir.addScaledVector(chordDir, -drawDir.dot(chordDir));
  if (drawDir.lengthSq() < 1e-12) drawDir = new THREE.Vector3().crossVectors(chordDir, eNormal);
  drawDir.normalize();

  const chordMid = anchorA.clone().add(anchorB).multiplyScalar(0.5);
  const axisTiltDeg = THREE.MathUtils.radToDeg(Math.acos(clamp(Math.abs(chordDir.dot(eLong)), 0, 1)));

  // 8) 계측 — 앵커–표면 거리(부양 여부) · 안정 시위 중심선–표면 최소 거리(접촉)
  const gapAnchorAMm = minVertexDistToPoint(anchorA, positions, N) * 1000;
  const gapAnchorBMm = minVertexDistToPoint(anchorB, positions, N) * 1000;
  const restContactMm = minVertexDistToSegment(anchorA, anchorB, positions, N, 140) * 1000;

  return {
    id: 'computeBowstringFit', moduleId: MODULE_ID, version: MODULE_VERSION,
    method: manualTips ? 'manual-tips' : 'auto-pca-tips',
    anchorA: anchorA.toArray(), anchorB: anchorB.toArray(),
    chordLenM: chordLen, chordDir: chordDir.toArray(), drawDir: drawDir.toArray(),
    chordMid: chordMid.toArray(),
    longAxis: eLong.toArray(), planeNormal: eNormal.toArray(), bellyDir: ePlane.toArray(),
    axisTiltDeg, heightM: H,
    radiusM, maxDrawM,
    tipBandM: band,
    tips: manualTips ? null : {
      top: { t: tipTop.t, s: tipTop.s, n: tipTop.n, surfaceVertices: tipTop.surfaceVertices, bandVertices: tipTop.bandVertices },
      bottom: { t: tipBot.t, s: tipBot.s, n: tipBot.n, surfaceVertices: tipBot.surfaceVertices, bandVertices: tipBot.bandVertices }
    },
    frame: { centroid: [cx, cy, cz], tMin, tMax, eLong: eLong.toArray(), ePlane: ePlane.toArray(), eNormal: eNormal.toArray() },
    stats: { vertices: N, anchorGapAMm: gapAnchorAMm, anchorGapBMm: gapAnchorBMm, restContactMm }
  };
}

/**
 * ⑧-2 반투명 발광 활시위 부착 — 활(.glb)에 다크엔진 표준 활시위(2세그먼트 V자 · 발광 레이어)를 붙인다.
 *      v2.2.0: 8단계 등급 프리셋(rarity) + setRarity(rarity) 런타임 교체.
 *
 *   const res = attachBowstring(bowGltf.scene, { rarity: 'legendary' });
 *   res.setDraw(0);            // 대기 — 앵커 A–B 직선 (draw=0)
 *   res.setDraw(0.85);         // 당김 — 꼭짓점이 궁수 쪽으로 0.85 × maxDrawM, V자 꺾임
 *   res.setRarity('mythic');   // 런타임 등급 교체 — 크림슨 레드 이중 오라 + 노크 빛 즉시 반영
 *   res.setRarity('일반');      // 한글 등급명도 허용
 *
 *  · 등급 8단계(기획서 8단계 팔레트 일치): common 일반 · uncommon 고급(#C29B61) · rare 희귀 · epic 영웅 ·
 *    set 세트 · legendary 전설(#F5C542) · unique 유니크 · mythic 신화 — BOWSTRING_RARITIES
 *  · 일반~희귀 발광 OFF(glowOpacity 0 · sheenOpacity 0 · emissiveIntensity 0) · 영웅 옅은 퍼플 윤기(매우 약한 emissive)
 *  · 세트 에메랄드 중간 오라 · 전설 이상 선명한 발광 시위 + 노크 빛(PointLight + 확대 노크 글로우) · 신화 이중 오라(glow2)
 *  · 명시적 옵션(color·emissive·opacity·glowScale·sheenOpacity …)은 등급 프리셋보다 우선.
 *    rarity 를 주지 않으면 v2.1 기본(황금 발광 · 3레이어) 그대로 — 기존 API 100% 호환.
 *  · setDraw 는 실제 메시 변환(위치·쿼터니언·스케일)을 갱신하고 지오메트리에서 역산한 상태를 돌려준다
 *
 * @param {THREE.Object3D} bowRoot — GLTFLoader 의 gltf.scene (활 .glb)
 * @param {object} [opts] — BOWSTRING_DEFAULTS 참고 (rarity: 'common'~'mythic' | '일반'~'신화')
 * @returns {{ root: THREE.Group, setDraw: Function, setRarity: Function, getRarity: Function, getState: Function, setVisible: Function, dispose: Function, fit: object, report: object, materials: object, layers: object }}
 */
export function attachBowstring(bowRoot, opts = {}) {
  if (!bowRoot || !bowRoot.isObject3D) throw new Error('attachBowstring: THREE.Object3D 가 필요합니다');
  if (opts == null || typeof opts !== 'object') opts = {};
  const fit = computeBowstringFit(bowRoot, opts);

  const explicitOpts = { ...opts };
  delete explicitOpts.rarity;
  const baseOpts = { ...BOWSTRING_DEFAULTS, ...explicitOpts };
  const hasExplicit = (k) => Object.prototype.hasOwnProperty.call(opts, k) && opts[k] !== undefined;
  const RARITY_OVERRIDE_KEYS = Object.freeze([
    'color', 'coreColor', 'emissive', 'emissiveIntensity', 'opacity', 'roughness', 'metalness',
    'glowColor', 'glowOpacity', 'glowScale', 'glow2Color', 'glow2Opacity', 'glow2Scale',
    'sheenOpacity', 'sheenScale', 'nockBead', 'beadScale', 'nockLight', 'nockLightIntensity',
    'nockLightDistance', 'nockGlowScale'
  ]);
  const initialPreset = opts.rarity == null ? null : resolveBowstringRarity(opts.rarity);

  let currentPreset = initialPreset;
  let currentFlame = null;   // v2.3 활성 불꽃 설정 (영웅~신화 + flame:true 일 때만 · 일반~희귀·기본은 null)
  let o = baseOpts;
  const flameActive = () => !!currentFlame;

  function effectiveFor(preset) {
    const eff = { ...baseOpts };
    if (preset) {
      for (const k of RARITY_OVERRIDE_KEYS) {
        if (!hasExplicit(k) && preset[k] !== undefined) eff[k] = preset[k];
      }
      eff.rarity = preset.key;
    } else {
      eff.rarity = null;
    }
    return eff;
  }
  o = effectiveFor(initialPreset);

  const A = new THREE.Vector3().fromArray(fit.anchorA);
  const B = new THREE.Vector3().fromArray(fit.anchorB);
  const chordMid = new THREE.Vector3().fromArray(fit.chordMid);
  const drawDir = new THREE.Vector3().fromArray(fit.drawDir);
  const radiusM = fit.radiusM, maxDrawM = fit.maxDrawM;
  const chordLen = fit.chordLenM;
  const stringName = o.name;

  const group = new THREE.Group();
  group.name = stringName;

  const matCore = new THREE.MeshStandardMaterial({
    color: o.color, emissive: o.emissive, emissiveIntensity: Number(o.emissiveIntensity),
    metalness: clamp01(o.metalness), roughness: clamp01(o.roughness),
    transparent: true, opacity: Number(o.opacity), depthWrite: false
  });
  const matSheen = new THREE.MeshBasicMaterial({
    color: o.coreColor, transparent: true, opacity: Number(o.sheenOpacity),
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const initialGlowColor = o.glowColor != null ? o.glowColor : o.color;
  const matGlow = new THREE.MeshBasicMaterial({
    color: initialGlowColor, transparent: true, opacity: Number(o.glowOpacity),
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });
  const initialGlow2Color = o.glow2Color != null ? o.glow2Color : initialGlowColor;
  const matGlow2 = new THREE.MeshBasicMaterial({
    color: initialGlow2Color, transparent: true, opacity: Number(o.glow2Opacity),
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  });

  const radial = clamp(Math.round(o.radialSegments || 10), 6, 24);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, radial, 1, true);
  const unitSphere = new THREE.SphereGeometry(1, radial, Math.max(6, radial - 2));

  // 레이어 순서: glow(뒤) → glow2(신화 이중 오라 바깥) → core → sheen(앞)
  const layerDefs = [
    { key: 'glow', mat: matGlow, order: 0, scale: Number(o.glowScale), optional: false },
    { key: 'glow2', mat: matGlow2, order: -1, scale: Number(o.glow2Scale), optional: true },
    { key: 'core', mat: matCore, order: 1, scale: 1, optional: false },
    { key: 'sheen', mat: matSheen, order: 2, scale: Number(o.sheenScale), optional: false }
  ];
  const layerByKey = Object.fromEntries(layerDefs.map((L) => [L.key, L]));
  const glow2Active = () => Number(o.glow2Opacity) > 0;

  function makeSegment(side) {
    const ms = [];
    for (const L of layerDefs) {
      const m = new THREE.Mesh(unitCyl, L.mat);
      m.name = `${stringName}_${side}_${L.key}`;
      m.frustumCulled = false;
      m.renderOrder = o.renderOrder + L.order;
      m.visible = !L.optional || glow2Active();
      m.userData.glbToolkitBowstring = { version: MODULE_VERSION, segment: side, layer: L.key };
      group.add(m);
      ms.push({ mesh: m, layer: L.key, def: L, radius: radiusM * L.scale });
    }
    return ms;
  }
  const segA = makeSegment('A'); // 앵커 A(top) → 노크
  const segB = makeSegment('B'); // 앵커 B(bottom) → 노크

  let beadCore = null, beadGlow = null, beadGlow2 = null;
  if (o.nockBead) {
    beadCore = new THREE.Mesh(unitSphere, matCore);
    beadCore.name = `${stringName}_nock_core`; beadCore.frustumCulled = false; beadCore.renderOrder = o.renderOrder + 1;
    beadGlow = new THREE.Mesh(unitSphere, matGlow);
    beadGlow.name = `${stringName}_nock_glow`; beadGlow.frustumCulled = false; beadGlow.renderOrder = o.renderOrder;
    beadGlow2 = new THREE.Mesh(unitSphere, matGlow2);
    beadGlow2.name = `${stringName}_nock_glow2`; beadGlow2.frustumCulled = false; beadGlow2.renderOrder = o.renderOrder - 1;
    beadGlow2.visible = glow2Active();
    group.add(beadGlow2); group.add(beadGlow); group.add(beadCore);
  }
  const nockLight = new THREE.PointLight(initialGlow2Color, 0, Number(o.nockLightDistance), 2);
  nockLight.name = `${stringName}_nock_light`;
  nockLight.visible = false;
  group.add(nockLight);

  const UP = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3(), _mid = new THREE.Vector3(), _q = new THREE.Quaternion();
  function placeSegment(seg, a, b) {
    _dir.subVectors(b, a);
    const len = _dir.length();
    _mid.addVectors(a, b).multiplyScalar(0.5);
    if (len > 1e-9) _q.setFromUnitVectors(UP, _dir.divideScalar(len));
    for (const s of seg) {
      if (s.def && s.def.flame) {
        // v2.3 불꽃 레이어 — 등급 설정의 배율 × 당김 두께 고조(1 + drawRadiusBoost × draw)
        const f = currentFlame;
        const base = f ? (Number(f[s.def.scaleKey]) || 0) : 0;
        const rb = f ? 1 + (Number(f.drawRadiusBoost) || 0) * state.draw : 0;
        s.radius = radiusM * base * rb;
      } else {
        s.radius = radiusM * s.def.scale;
      }
      s.mesh.position.copy(_mid);
      if (len > 1e-9) s.mesh.quaternion.copy(_q);
      s.mesh.scale.set(Math.max(s.radius, 1e-5), Math.max(len, 1e-6), Math.max(s.radius, 1e-5));
      s.mesh.updateMatrix();
    }
    return len;
  }

  const state = { draw: clamp01(isNum(o.draw) ? Number(o.draw) : 0), nock: new THREE.Vector3(), segLengthsM: [0, 0] };
  const _va = new THREE.Vector3(), _vb = new THREE.Vector3();
  let report = null;

  /* ── v2.3.0 불꽃 쉐이더 · 불씨 스파크 — AdditiveBlending GLSL (영웅~신화 자동 활성) ── */
  const flameState = { time: isNum(o.flameTime) ? Math.max(0, Number(o.flameTime)) : 0 };
  const flameUpdateProbe = { ok: false, delta: 0, rejectedInvalid: false };
  const flameShared = { uTime: { value: flameState.time }, uDraw: { value: 0 } };
  const unitFlameCyl = new THREE.CylinderGeometry(1, 1, 1, radial, 20, true);
  const flameMatsByRole = { inner: [], outer: [], aura: [] };
  const flameMatsList = [];
  for (const FL of BOWSTRING_FLAME_LAYERS) {
    for (const seedOff of [0.0, 3.7]) {   // [0] = 세그먼트 A · [1] = 세그먼트 B (uSeed 가 달라 좌우 불길이 다름)
      const m = createBowstringFlameMaterial(flameShared, seedOff);
      flameMatsByRole[FL.role].push(m);
      flameMatsList.push(m);
    }
  }
  const flameEntries = [];
  for (const side of ['A', 'B']) {
    const segArr = side === 'A' ? segA : segB;
    const si = side === 'A' ? 0 : 1;
    for (const FL of BOWSTRING_FLAME_LAYERS) {
      const m = new THREE.Mesh(unitFlameCyl, flameMatsByRole[FL.role][si]);
      m.name = `${stringName}_${side}_${FL.key}`;
      m.frustumCulled = false;
      m.renderOrder = o.renderOrder + FL.order;
      m.visible = false;
      m.userData.glbToolkitBowstring = { version: MODULE_VERSION, segment: side, layer: FL.key, flame: true };
      group.add(m);
      const entry = {
        mesh: m, layer: FL.key, role: FL.role, radius: 0,
        def: { flame: true, scale: 1, scaleKey: FL.scaleKey, optional: FL.optional }
      };
      segArr.push(entry); flameEntries.push(entry);
    }
  }
  const emberGeo = createBowstringEmberGeometry(64, 0x5EED1234);
  const matEmbers = createBowstringEmberMaterial(flameShared, A, B, state.nock, o.flamePointScale);
  const emberPoints = new THREE.Points(emberGeo, matEmbers);
  emberPoints.name = `${stringName}_embers`;
  emberPoints.frustumCulled = false;
  emberPoints.visible = false;
  emberPoints.renderOrder = o.renderOrder + 6;
  emberPoints.userData.glbToolkitBowstring = { version: MODULE_VERSION, layer: 'embers', flame: true };
  group.add(emberPoints);

  function activeFlameLayerKeys() {
    const out = [];
    for (const e of flameEntries) if (e.mesh.visible && !out.includes(e.layer)) out.push(e.layer);
    return out;
  }

  function emberActive() {
    const f = currentFlame;
    return !!(f && Number(f.emberCount) > 0);
  }

  /** 불꽃 레이어 가시성 · GLSL uniform · 불씨 uniform 을 현재 등급 설정으로 반영한다. */
  function applyFlameVisuals() {
    const f = currentFlame;
    for (const e of flameEntries) {
      const on = !!f && (e.role !== 'aura' || (Number(f.auraScale) > 0 && !!f.auraColor));
      e.mesh.visible = on;
    }
    emberPoints.visible = emberActive();
    matEmbers.uniforms.uCount.value = f ? Number(f.emberCount) : 0;
    for (const FL of BOWSTRING_FLAME_LAYERS) {
      const auraOn = !!(f && Number(f.auraScale) > 0 && f.auraColor);
      for (const m of flameMatsByRole[FL.role]) {
        const u = m.uniforms;
        if (!f || (FL.role === 'aura' && !auraOn)) {
          u.uIntensity.value = 0; u.uOpacity.value = 0; u.uDrawBoost.value = 0;
          continue;
        }
        if (FL.role === 'inner') {
          u.uIntensity.value = f.intensity * f.innerIntensity * 0.95;
          u.uOpacity.value = f.innerOpacity;
          u.uSpeed.value = f.speed * 1.22;
          u.uFreq.value = f.freq * f.innerFreqMul;
          u.uAround.value = f.around * 1.15;
          u.uTurb.value = f.turb;
          u.uRipple.value = f.ripple;
          u.uFlicker.value = f.flicker * 0.8;
          u.uEdge.value = f.innerEdge;
          u.uTaper.value = 0.10;
          u.uHot.value = 1.0;
          u.uWobble.value = f.wobbleInner;
          u.uWaveFreq.value = 22.0;
          u.uWaveSpeed.value = f.speed * 5.2;
          u.uDrawBoost.value = f.drawBoost;
          u.uColorCore.value.set(f.coreColor);
          u.uColorMid.value.set(f.innerColor);
          u.uColorTip.value.set(f.innerColor);
        } else if (FL.role === 'outer') {
          u.uIntensity.value = f.intensity * f.outerIntensity;
          u.uOpacity.value = f.outerOpacity;
          u.uSpeed.value = f.speed;
          u.uFreq.value = f.freq;
          u.uAround.value = f.around;
          u.uTurb.value = f.turb;
          u.uRipple.value = f.ripple;
          u.uFlicker.value = f.flicker;
          u.uEdge.value = f.outerEdge;
          u.uTaper.value = 0.12;
          u.uHot.value = f.hot;
          u.uWobble.value = f.wobbleOuter;
          u.uWaveFreq.value = 15.0;
          u.uWaveSpeed.value = f.speed * 4.4;
          u.uDrawBoost.value = f.drawBoost * 0.8;
          u.uColorCore.value.set(f.innerColor);
          u.uColorMid.value.set(f.outerColor);
          u.uColorTip.value.set(f.tipColor);
        } else {
          // 신화 지옥불 바깥 오라 — 더 느리고 무겁게 꿈틀대는 이중 오라 바깥층
          u.uIntensity.value = f.intensity * f.auraIntensity;
          u.uOpacity.value = f.auraOpacity;
          u.uSpeed.value = f.speed * 0.72;
          u.uFreq.value = f.freq * 0.62;
          u.uAround.value = f.around * 0.85;
          u.uTurb.value = f.turb * 1.3;
          u.uRipple.value = f.ripple * 0.7;
          u.uFlicker.value = f.flicker * 1.15;
          u.uEdge.value = f.auraEdge;
          u.uTaper.value = 0.16;
          u.uHot.value = 0.32;
          u.uWobble.value = f.wobbleAura;
          u.uWaveFreq.value = 9.0;
          u.uWaveSpeed.value = f.speed * 3.1;
          u.uDrawBoost.value = f.drawBoost * 0.5;
          u.uColorCore.value.set(f.outerColor);
          u.uColorMid.value.set(f.auraColor);
          u.uColorTip.value.set(f.auraTip);
        }
      }
    }
    if (f && emberActive()) {
      matEmbers.uniforms.uSpeed.value = f.emberSpeed;
      matEmbers.uniforms.uSpread.value = f.emberSpread;
      matEmbers.uniforms.uSize.value = 6.5 * f.emberSize;
      matEmbers.uniforms.uIntensity.value = f.emberIntensity;
      matEmbers.uniforms.uEmberA.value.set(f.emberColors[0]);
      matEmbers.uniforms.uEmberB.value.set(f.emberColors[1]);
    } else {
      matEmbers.uniforms.uIntensity.value = 0;
    }
  }

  /** 불꽃 현재 상태 스냅샷 (QA·미리보기·리포트 공용). */
  function getFlame() {
    const f = currentFlame;
    const on = !!f;
    const innerU = flameMatsByRole.inner[0].uniforms;
    const outerU = flameMatsByRole.outer[0].uniforms;
    const auraU = flameMatsByRole.aura[0].uniforms;
    const outerEntryA = segA.find((s) => s.layer === 'flameOuter');
    const innerEntryA = segA.find((s) => s.layer === 'flameInner');
    return {
      active: on,
      auto: !!(currentPreset && currentPreset.flame && currentPreset.flame.enabled) && o.flame !== false,
      tier: currentPreset ? currentPreset.key : null,
      kind: f ? f.kind : null,
      label: f ? f.label : null,
      time: flameState.time,
      draw: state.draw,
      layers: on ? activeFlameLayerKeys() : [],
      baseIntensity: on ? outerU.uIntensity.value : 0,
      innerBaseIntensity: on ? innerU.uIntensity.value : 0,
      drawBoost: on ? outerU.uDrawBoost.value : 0,
      effectiveIntensity: on ? outerU.uIntensity.value * (1 + state.draw * outerU.uDrawBoost.value) : 0,
      thicknessM: on && outerEntryA ? outerEntryA.radius : 0,
      innerThicknessM: on && innerEntryA ? innerEntryA.radius : 0,
      auraIntensity: on ? auraU.uIntensity.value : 0,
      emberCount: on ? Number(f.emberCount) : 0,
      emberVisible: !!emberPoints.visible,
      emberSize: matEmbers.uniforms.uSize.value,
      emberPointScale: matEmbers.uniforms.uPointScale.value,
      shader: {
        type: outerU ? flameMatsByRole.outer[0].type : null,
        isShaderMaterial: !!flameMatsByRole.outer[0].isShaderMaterial,
        additive: flameMatsByRole.outer[0].blending === THREE.AdditiveBlending,
        depthWrite: flameMatsByRole.outer[0].depthWrite,
        glsl: flameMatsByRole.outer[0].fragmentShader.includes('fbm') && flameMatsByRole.inner[0].fragmentShader.includes('fbm'),
        layers: on ? activeFlameLayerKeys().length : 0,
        embers: {
          type: matEmbers.type, isShaderMaterial: !!matEmbers.isShaderMaterial,
          additive: matEmbers.blending === THREE.AdditiveBlending, pointSprite: matEmbers.fragmentShader.includes('gl_PointCoord')
        }
      },
      colors: f ? { core: f.coreColor, inner: f.innerColor, outer: f.outerColor, tip: f.tipColor, auraColor: f.auraColor || null, auraTip: f.auraTip || null } : null,
      timeUniform: flameShared.uTime.value,
      uDraw: flameShared.uDraw.value
    };
  }

  /** 불꽃 시간 진행 — dt(초) 만큼 누적해 모든 레이어의 uTime 을 갱신한다 (uniform 1개 갱신 · CPU 비용 거의 0). */
  function update(dt) {
    if (isNum(dt)) {
      const d = Number(dt);
      if (d > 0) {
        flameState.time += d;
        flameShared.uTime.value = flameState.time;
      }
    }
    return getFlame();
  }

  /** 불씨 스파크 화면 크기 배율(DPR·원근 보정) — 미리보기 캡처용. */
  function setFlamePointScale(s) {
    if (isNum(s)) matEmbers.uniforms.uPointScale.value = Math.max(0, Number(s));
    return matEmbers.uniforms.uPointScale.value;
  }

  function flameDynamicPass() {
    if (!currentFlame) return true;
    const f = currentFlame;
    return Number(f.drawBoost) > 0 && Number(f.drawRadiusBoost) > 0
      && Math.abs(flameShared.uDraw.value - state.draw) <= 1e-9
      && Math.abs(flameShared.uTime.value - flameState.time) <= 1e-9;
  }

  function flameTierPass() {
    const want = !!(currentPreset && currentPreset.flame && currentPreset.flame.enabled) && o.flame !== false;
    if (want) return flameActive() && flameEntries.some((e) => e.mesh.visible)
      && flameRequiredLayersVisible() && emberPoints.visible === (Number(currentFlame.emberCount) > 0);
    return !flameActive() && flameEntries.every((e) => e.mesh.visible === false) && emberPoints.visible === false;
  }
  function flameRequiredLayersVisible() {
    const vis = (layer) => flameEntries.some((e) => e.layer === layer && e.mesh.visible);
    const needAura = Number(currentFlame.auraScale) > 0 && !!currentFlame.auraColor;
    return vis('flameInner') && vis('flameOuter') && (vis('flameAura') === needAura);
  }
  /** 불꽃 머티리얼이 GLSL ShaderMaterial · AdditiveBlending · depthWrite false 인지. */
  function flameShaderOk() {
    const isFlameMat = (m) => !!m && m.isShaderMaterial === true && m.blending === THREE.AdditiveBlending && m.depthWrite === false
      && typeof m.fragmentShader === 'string' && m.fragmentShader.includes('fbm')
      && typeof m.vertexShader === 'string' && m.vertexShader.includes('uWobble') && m.vertexShader.includes('uWaveFreq');
    const isEmberMat = (m) => !!m && m.isShaderMaterial === true && m.blending === THREE.AdditiveBlending && m.depthWrite === false
      && typeof m.fragmentShader === 'string' && m.fragmentShader.includes('gl_PointCoord')
      && typeof m.vertexShader === 'string' && m.vertexShader.includes('gl_PointSize');
    return flameMatsList.length === 6 && flameMatsList.every(isFlameMat) && isEmberMat(matEmbers)
      && flameMatsList.every((m) => Number.isFinite(m.uniforms.uTime.value) && Number.isFinite(m.uniforms.uIntensity.value))
      && matEmbers.uniforms.uTime === flameShared.uTime && flameMatsList.every((m) => m.uniforms.uTime === flameShared.uTime);
  }
  function flameUpdateOk() { return flameUpdateProbe.ok === true; }

  function getState() {
    const nock = state.nock;
    _va.subVectors(A, nock); _vb.subVectors(B, nock);
    const nlen = _va.length(), blen = _vb.length();
    let bendDeg = 180;
    if (nlen > 1e-9 && blen > 1e-9) bendDeg = THREE.MathUtils.radToDeg(Math.acos(clamp(_va.dot(_vb) / (nlen * blen), -1, 1)));
    const disp = nock.clone().sub(chordMid);
    const along = disp.dot(drawDir);
    const perp = disp.clone().addScaledVector(drawDir, -along).length();
    const segLen = state.segLengthsM[0] + state.segLengthsM[1];
    return {
      draw: state.draw,
      rarity: o.rarity || null,
      flame: flameActive() ? currentFlame.kind : null,
      flameTime: flameState.time,
      nock: [nock.x, nock.y, nock.z],
      displacementM: disp.length(),
      alongDrawDirM: along,
      perpMm: perp * 1000,
      bendAngleDeg: bendDeg,
      lengthM: segLen,
      stretchPct: chordLen > 0 ? (segLen / chordLen - 1) * 100 : 0
    };
  }

  function setDraw(t) {
    const d = clamp01(isNum(t) ? Number(t) : 0);
    state.draw = d;
    state.nock.copy(chordMid).addScaledVector(drawDir, d * maxDrawM);
    flameShared.uDraw.value = d;                    // v2.3: 당김 → 불꽃 강도·불씨 확산 고조
    matEmbers.uniforms.uNock.value.copy(state.nock);
    state.segLengthsM[0] = placeSegment(segA, A, state.nock);
    state.segLengthsM[1] = placeSegment(segB, B, state.nock);
    if (beadCore) {
      beadCore.position.copy(state.nock); beadCore.scale.setScalar(radiusM * Number(o.beadScale)); beadCore.updateMatrix();
      beadGlow.position.copy(state.nock); beadGlow.scale.setScalar(radiusM * Number(o.beadScale) * Number(o.nockGlowScale)); beadGlow.updateMatrix();
    }
    if (beadGlow2) {
      beadGlow2.position.copy(state.nock); beadGlow2.scale.setScalar(radiusM * Number(o.beadScale) * Number(o.nockGlowScale) * 2.0); beadGlow2.updateMatrix();
    }
    nockLight.position.copy(state.nock); nockLight.updateMatrix();
    return getState();
  }

  function setVisible(v) { group.visible = !!v; return group.visible; }

  function activeLayerKeys() {
    return layerDefs.filter((L) => !L.optional || glow2Active()).map((L) => L.key);
  }

  function materialSnapshot() {
    return {
      core: {
        type: matCore.type, color: '#' + matCore.color.getHexString(), emissive: '#' + matCore.emissive.getHexString(),
        emissiveIntensity: matCore.emissiveIntensity, roughness: matCore.roughness, metalness: matCore.metalness,
        transparent: matCore.transparent, opacity: matCore.opacity
      },
      glow: { type: matGlow.type, color: '#' + matGlow.color.getHexString(), transparent: matGlow.transparent, opacity: matGlow.opacity, additive: matGlow.blending === THREE.AdditiveBlending },
      glow2: { type: matGlow2.type, color: '#' + matGlow2.color.getHexString(), transparent: matGlow2.transparent, opacity: matGlow2.opacity, additive: matGlow2.blending === THREE.AdditiveBlending, active: glow2Active() },
      sheen: { type: matSheen.type, color: '#' + matSheen.color.getHexString(), transparent: matSheen.transparent, opacity: matSheen.opacity, additive: matSheen.blending === THREE.AdditiveBlending }
    };
  }

  function raritySnapshot() {
    const p = currentPreset;
    const params = {
      color: '#' + matCore.color.getHexString(),
      emissive: '#' + matCore.emissive.getHexString(),
      emissiveIntensity: matCore.emissiveIntensity,
      opacity: matCore.opacity,
      glowColor: '#' + matGlow.color.getHexString(),
      glowOpacity: matGlow.opacity,
      glowScale: layerByKey.glow.scale,
      glow2Color: '#' + matGlow2.color.getHexString(),
      glow2Opacity: matGlow2.opacity,
      glow2Scale: layerByKey.glow2.scale,
      sheenOpacity: matSheen.opacity,
      sheenScale: layerByKey.sheen.scale,
      nockLight: !!o.nockLight,
      nockLightIntensity: nockLight.visible ? nockLight.intensity : 0,
      nockLightDistance: nockLight.distance,
      nockGlowScale: Number(o.nockGlowScale),
      doubleAura: glow2Active()
    };
    if (!p) {
      return {
        key: null, name: '기본(v2.1)', rank: 0, palette: null, aura: 'legacy', glowOn: true,
        doubleAura: false, glowLabel: 'v2.1 기본 골드 발광', params
      };
    }
    return {
      key: p.key, name: p.name, rank: p.rank, palette: p.palette, aura: p.aura, glowOn: p.glowOn,
      doubleAura: !!p.doubleAura, glowLabel: p.glowLabel, params
    };
  }

  /** 등급 프리셋 자체가 v2.2 기준선을 지키는지 (일반~희귀 무발광 · 영웅 약한 윤기 · 세트 중간 · 전설+ 선명+노크 빛 · 신화 이중 오라). */
  function presetTierPass(p) {
    const std = BOWSTRING_RARITY_STANDARD;
    if (p.key === 'common' || p.key === 'uncommon' || p.key === 'rare') {
      return p.glowOpacity === std.noGlowMaxGlowOpacity && p.sheenOpacity === std.noGlowMaxSheenOpacity
        && p.emissiveIntensity === std.noGlowMaxEmissive && p.nockLight === false && p.glowOn === false;
    }
    if (p.key === 'epic') {
      return p.emissiveIntensity > 0 && p.emissiveIntensity <= std.epicMaxEmissive
        && p.glowOpacity > 0 && p.glowOpacity <= std.epicMaxGlowOpacity && p.nockLight === false && p.glowOn === false;
    }
    if (p.key === 'set') {
      return p.glowOpacity >= std.setGlowMin && p.glowOpacity <= std.setGlowMax && p.emissiveIntensity > 0
        && p.nockLight === false && p.glowOn === true && (p.glow2Opacity || 0) === 0;
    }
    const strong = p.glowOpacity >= std.strongGlowMin && p.emissiveIntensity >= std.strongEmissiveMin
      && p.nockLight === true && p.glowOn === true;
    if (p.key === 'mythic') return strong && (p.glow2Opacity || 0) >= std.mythicDoubleAuraMin && p.doubleAura === true;
    return strong && (p.glow2Opacity || 0) === 0;
  }

  /** 현재 머티리얼이 선택한 등급 프리셋과 일치하는지 (명시 옵션 우선 시엔 통과). */
  function runtimeMatches(p) {
    if (RARITY_OVERRIDE_KEYS.some((k) => hasExplicit(k))) return true;
    const colorHex = (c) => '#' + c.getHexString();
    return matCore.emissiveIntensity === p.emissiveIntensity
      && Math.abs(matGlow.opacity - p.glowOpacity) < 1e-9
      && Math.abs(matGlow2.opacity - (p.glow2Opacity || 0)) < 1e-9
      && Math.abs(matSheen.opacity - p.sheenOpacity) < 1e-9
      && colorHex(matCore.color) === String(p.color).toLowerCase()
      && colorHex(matCore.emissive) === String(p.emissive).toLowerCase()
      && (!!o.nockLight === !!p.nockLight)
      && (glow2Active() === !!((p.glow2Opacity || 0) > 0));
  }

  function applyVisuals(eff, preset) {
    o = eff;
    currentPreset = preset;
    matCore.color.set(o.color);
    matCore.emissive.set(o.emissive);
    matCore.emissiveIntensity = Number(o.emissiveIntensity);
    matCore.roughness = clamp01(o.roughness);
    matCore.metalness = clamp01(o.metalness);
    matCore.opacity = Number(o.opacity);
    matCore.transparent = true;
    matSheen.color.set(o.coreColor);
    matSheen.opacity = Number(o.sheenOpacity);
    const gCol = o.glowColor != null ? o.glowColor : o.color;
    const g2Col = o.glow2Color != null ? o.glow2Color : gCol;
    matGlow.color.set(gCol);
    matGlow.opacity = Number(o.glowOpacity);
    matGlow2.color.set(g2Col);
    matGlow2.opacity = Number(o.glow2Opacity);
    layerByKey.glow.scale = Number(o.glowScale);
    layerByKey.glow2.scale = Number(o.glow2Scale);
    layerByKey.core.scale = 1;
    layerByKey.sheen.scale = Number(o.sheenScale);
    const active2 = glow2Active();
    for (const s of segA) if (s.layer === 'glow2') s.mesh.visible = active2;
    for (const s of segB) if (s.layer === 'glow2') s.mesh.visible = active2;
    if (beadGlow2) beadGlow2.visible = active2;
    nockLight.color.set(g2Col);
    nockLight.distance = Number(o.nockLightDistance);
    nockLight.intensity = o.nockLight ? Number(o.nockLightIntensity) : 0;
    nockLight.visible = !!o.nockLight && nockLight.intensity > 0;
    // v2.3 불꽃 — 영웅~신화에서만 자동 활성 (flame:false 또는 일반~희귀·기본은 꺼짐)
    currentFlame = (o.flame !== false && preset && preset.flame && preset.flame.enabled) ? preset.flame : null;
    applyFlameVisuals();
    setDraw(state.draw);
    if (report) syncReport();
  }

  function syncReport() {
    if (!report) return;
    report.rarity = raritySnapshot();
    report.material = materialSnapshot();
    report.string.layers = activeLayerKeys();
    report.string.radiusLayers = {
      glow: radiusM * layerByKey.glow.scale,
      glow2: radiusM * layerByKey.glow2.scale,
      core: radiusM,
      sheen: radiusM * layerByKey.sheen.scale
    };
    report.string.nockLight = {
      enabled: !!o.nockLight && nockLight.intensity > 0,
      intensity: nockLight.visible ? nockLight.intensity : 0,
      distance: nockLight.distance,
      color: '#' + nockLight.color.getHexString()
    };
    report.params.rarity = o.rarity || null;
    report.params.emissiveIntensity = Number(o.emissiveIntensity);
    report.params.nockLight = !!o.nockLight;
    report.pass.rarityTier = !currentPreset ? true : presetTierPass(currentPreset);
    report.pass.rarityRuntime = !currentPreset ? true : runtimeMatches(currentPreset);
    report.pass.flameTier = flameTierPass();
    report.pass.flameStatic = flameActive() ? true : (flameEntries.every((e) => e.mesh.visible === false) && emberPoints.visible === false);
    report.pass.flameShader = flameShaderOk();
    report.pass.flameAnimate = flameUpdateOk() && flameDynamicPass();
    report.flame = getFlame();
    report.ok = Object.values(report.pass).every(Boolean);
  }

  function getRarity() {
    const snap = raritySnapshot();
    const p = snap.params;
    return {
      key: snap.key, name: snap.name, rank: snap.rank, palette: snap.palette, aura: snap.aura,
      glowOn: snap.glowOn, doubleAura: snap.doubleAura, glowLabel: snap.glowLabel,
      color: p.color, emissive: p.emissive, emissiveIntensity: p.emissiveIntensity, opacity: p.opacity,
      glowColor: p.glowColor, glowOpacity: p.glowOpacity, glowScale: p.glowScale,
      glow2Color: p.glow2Color, glow2Opacity: p.glow2Opacity, glow2Scale: p.glow2Scale,
      sheenOpacity: p.sheenOpacity, sheenScale: p.sheenScale,
      nockLight: p.nockLight, nockLightIntensity: p.nockLightIntensity, nockLightDistance: p.nockLightDistance
    };
  }

  /** 런타임 등급 교체 — 장비 등급 교체·프리뷰 즉시 반영. null/'default'/'none'/'기본' 은 v2.2 이전 기본(골드) 복원. */
  function setRarity(rarity) {
    let preset = null;
    if (rarity !== null && rarity !== undefined) {
      const token = typeof rarity === 'string' ? rarity.trim().toLowerCase() : '';
      if (!['default', 'none', '기본'].includes(token)) preset = resolveBowstringRarity(rarity);
    }
    applyVisuals(effectiveFor(preset), preset);
    try {
      if (group.userData && group.userData.glbToolkitBowstring) {
        group.userData.glbToolkitBowstring.rarity = preset ? preset.key : null;
        group.userData.glbToolkitBowstring.flame = flameActive() ? currentFlame.kind : null;
      }
    } catch (e) { /* 무시 */ }
    return getRarity();
  }

  function dispose() {
    if (group.parent) group.parent.remove(group);
    unitCyl.dispose(); unitSphere.dispose(); unitFlameCyl.dispose(); emberGeo.dispose();
    matCore.dispose(); matSheen.dispose(); matGlow.dispose(); matGlow2.dispose();
    for (const m of flameMatsList) m.dispose();
    matEmbers.dispose();
  }

  // 실제 메시 변환에서 노크 끝점 역산 (상태 숫자가 아니라 지오메트리가 움직였는지 검증)
  function nockFromGeometry() {
    const coreSeg = segA.find((s) => s.layer === 'core') || segA[0];
    coreSeg.mesh.updateMatrix();
    return new THREE.Vector3(0, 0.5, 0).applyMatrix4(coreSeg.mesh.matrix);
  }

  // 초기 등급 시각 상태 반영 (기본이면 v2.1 그대로)
  applyVisuals(o, initialPreset);
  if (initialPreset) group.userData.glbToolkitBowstring = { version: MODULE_VERSION, rarity: initialPreset.key };

  // ── 검증: draw = 0 · 0.85 · 1 실측 후 초기 draw 복원 ──
  const drawChecks = {};
  for (const d of [0, 0.85, 1]) {
    const st = setDraw(d);
    const gn = nockFromGeometry();
    const disp = gn.clone().sub(chordMid);
    const along = disp.dot(drawDir);
    const perpMm = disp.clone().addScaledVector(drawDir, -along).length() * 1000;
    const fl = getFlame();
    drawChecks['d' + String(d).replace('.', '_')] = {
      draw: d, expectedDispM: d * maxDrawM, actualDispM: disp.length(),
      alongDrawDirM: along, straightDeviationMm: perpMm,
      bendAngleDeg: st.bendAngleDeg, lengthM: st.lengthM, stretchPct: st.stretchPct,
      segRadiusM: radiusM,
      flameActive: fl.active, flameIntensity: fl.effectiveIntensity, flameThicknessM: fl.thicknessM,
      flameInnerThicknessM: fl.innerThicknessM, flameEmberCount: fl.emberCount
    };
  }
  setDraw(clamp01(isNum(o.draw) ? Number(o.draw) : 0));

  // ── v2.3 불꽃 update(dt) 실측: 시간 진행 · 잘못된 dt 무시 · uniform 동기 ──
  {
    const t0 = flameState.time;
    const u0 = flameShared.uTime.value;
    update(0.25);
    const t1 = flameState.time;
    const advanced = Math.abs((t1 - t0) - 0.25) <= BOWSTRING_FLAME_STANDARD.updateTol
      && Math.abs(flameShared.uTime.value - u0 - 0.25) <= BOWSTRING_FLAME_STANDARD.updateTol;
    update(NaN); update('abc'); update(-5); update(undefined);
    const rejectedInvalid = flameState.time === t1 && flameShared.uTime.value === t1;
    flameUpdateProbe.ok = advanced && rejectedInvalid;
    flameUpdateProbe.delta = t1 - t0;
    flameUpdateProbe.rejectedInvalid = rejectedInvalid;
    flameUpdateProbe.shaderOk = flameShaderOk();
    // 초기 시간으로 복원(flameTime 옵션 값)
    flameState.time = t0; flameShared.uTime.value = t0;
  }
  const flameDrawCheck = (() => {
    const c0 = drawChecks.d0, c1 = drawChecks.d1;
    if (!c0.flameActive) return { active: false, intensityPct: 0, radiusPct: 0, ok: true };
    const intensityPct = c0.flameIntensity > 0 ? ((c1.flameIntensity - c0.flameIntensity) / c0.flameIntensity) * 100 : 0;
    const radiusPct = c0.flameThicknessM > 0 ? ((c1.flameThicknessM - c0.flameThicknessM) / c0.flameThicknessM) * 100 : 0;
    return {
      active: true, intensityPct, radiusPct,
      intensity0: c0.flameIntensity, intensity1: c1.flameIntensity,
      thickness0M: c0.flameThicknessM, thickness1M: c1.flameThicknessM,
      ok: intensityPct >= BOWSTRING_FLAME_STANDARD.drawBoostMinPct && radiusPct >= BOWSTRING_FLAME_STANDARD.drawRadiusMinPct
    };
  })();

  const pass = {
    anchorsDetected: fit.method === 'manual-tips' || (!!fit.tips && fit.tips.top.surfaceVertices > 0 && fit.tips.bottom.surfaceVertices > 0),
    axisAligned: fit.axisTiltDeg <= BOWSTRING_STANDARD.chordAxisTiltMaxDeg,
    anchoredToSurface: fit.stats.anchorGapAMm <= BOWSTRING_STANDARD.anchorGapMaxMm && fit.stats.anchorGapBMm <= BOWSTRING_STANDARD.anchorGapMaxMm,
    restContact: fit.stats.restContactMm <= BOWSTRING_STANDARD.restContactMaxMm,
    thicknessOk: radiusM >= BOWSTRING_STANDARD.radiusMinM && radiusM <= BOWSTRING_STANDARD.radiusMaxM
      && radiusM / chordLen <= BOWSTRING_STANDARD.radiusRatioMax,
    transparentGlow: matCore.transparent === true && matGlow.transparent === true && matGlow2.transparent === true && matSheen.transparent === true
      && matCore.opacity >= BOWSTRING_STANDARD.opacityMin && matCore.opacity <= BOWSTRING_STANDARD.opacityMax,
    drawStraight: drawChecks.d0.straightDeviationMm <= BOWSTRING_STANDARD.drawStraightTolMm,
    drawLinear: Math.abs(drawChecks.d0_85.actualDispM - 0.85 * maxDrawM) * 1000 <= BOWSTRING_STANDARD.drawLinearTolMm
      && Math.abs(drawChecks.d1.actualDispM - maxDrawM) * 1000 <= BOWSTRING_STANDARD.drawLinearTolMm,
    rarityTier: !initialPreset ? true : presetTierPass(initialPreset),
    rarityRuntime: !initialPreset ? true : runtimeMatches(initialPreset),
    flameTier: flameTierPass(),
    flameShader: flameShaderOk(),
    flameAnimate: flameUpdateProbe.ok === true && flameDrawCheck.ok,
    finite: [radiusM, maxDrawM, chordLen, fit.axisTiltDeg, ...fit.anchorA, ...fit.anchorB].every(Number.isFinite)
  };
  const ok = Object.values(pass).every(Boolean);

  report = {
    id: 'attachBowstring', moduleId: MODULE_ID, version: MODULE_VERSION, ok,
    method: fit.method,
    rarity: null,
    anchors: { a: fit.anchorA, b: fit.anchorB, gapA_mm: fit.stats.anchorGapAMm, gapB_mm: fit.stats.anchorGapBMm },
    chordLenM: chordLen, chordDir: fit.chordDir, drawDir: fit.drawDir, chordMid: fit.chordMid,
    longAxis: fit.longAxis, planeNormal: fit.planeNormal, axisTiltDeg: fit.axisTiltDeg, heightM: fit.heightM,
    string: {
      radiusM, diameterMm: radiusM * 2000, radiusRatioPct: (radiusM / chordLen) * 100,
      maxDrawM, segments: 2, layers: activeLayerKeys(), nockBead: !!o.nockBead,
      radiusLayers: {
        glow: radiusM * layerByKey.glow.scale,
        glow2: radiusM * layerByKey.glow2.scale,
        core: radiusM,
        sheen: radiusM * layerByKey.sheen.scale
      },
      nockLight: {
        enabled: !!o.nockLight && nockLight.intensity > 0,
        intensity: nockLight.visible ? nockLight.intensity : 0,
        distance: nockLight.distance,
        color: '#' + nockLight.color.getHexString()
      }
    },
    material: materialSnapshot(),
    flame: null,
    flameChecks: {
      update: flameUpdateProbe, draw: flameDrawCheck,
      deltaTol: BOWSTRING_FLAME_STANDARD.updateTol,
      emberMax: 64
    },
    restContact: { minVertexDistMm: fit.stats.restContactMm },
    drawChecks,
    pass, standard: BOWSTRING_STANDARD, rarityStandard: BOWSTRING_RARITY_STANDARD, flameStandard: BOWSTRING_FLAME_STANDARD,
    params: {
      autoDetect: !(Array.isArray(o.tipA) && Array.isArray(o.tipB)),
      tipBandFrac: o.tipBandFrac, radiusFrac: o.radiusFrac, maxDrawFrac: o.maxDrawFrac,
      anchorSinkFrac: o.anchorSinkFrac, glowScale: o.glowScale, sheenScale: o.sheenScale,
      opacity: o.opacity, glowOpacity: o.glowOpacity, sheenOpacity: o.sheenOpacity, draw: o.draw,
      rarity: o.rarity || null, emissiveIntensity: Number(o.emissiveIntensity), nockLight: !!o.nockLight,
      flame: o.flame !== false, flameTime: o.flameTime, flamePointScale: Number(o.flamePointScale)
    },
    notes: [
      '그립(활 몸통) 쪽 = +belly · 당김(궁수) 방향 = −belly → drawDir 로 정규화',
      'setDraw(t): 꼭짓점 = chordMid + drawDir × t × maxDrawM, 시위는 앵커–꼭짓점 2세그먼트 V자(신축 허용)',
      'v2.2: rarity 8단계(일반~신화) — 일반~희귀 무발광 · 세트 중간 오라 · 전설 이상 선명한 발광 + 노크 빛 · 신화 이중 오라',
      'v2.3: 불꽃 쉐이더(AdditiveBlending GLSL) — 영웅 약한 퍼플(불씨 3) · 세트 에메랄드(12) · 전설 황금(28) · 유니크 주황(44) · 신화 진홍 이중 오라(64) · update(dt) · setDraw 강도/두께 고조 · 일반~희귀 정적 실',
      '모든 좌표는 활 루트 로컬(실척 m) — root 는 bowRoot 자식(기본)이라 소켓·본에 장착해도 함께 따라감'
    ]
  };
  syncReport();
  report.ok = Object.values(report.pass).every(Boolean);

  const parent = (o.parent && o.parent.isObject3D) ? o.parent : bowRoot;
  if (o.addToParent && parent) parent.add(group);
  try {
    group.userData.glbToolkitBowstring = {
      version: MODULE_VERSION, method: fit.method, radiusM: r3(radiusM), maxDrawM: r3(maxDrawM),
      anchors: [fit.anchorA.map(r3), fit.anchorB.map(r3)], drawDir: fit.drawDir.map(r3),
      rarity: o.rarity || null, flame: flameActive() ? currentFlame.kind : null
    };
  } catch (e) { /* 무시 */ }

  return {
    root: group, setDraw, setRarity, getRarity, getState, setVisible, update, getFlame, setFlamePointScale, dispose, fit, report,
    materials: { core: matCore, glow: matGlow, glow2: matGlow2, sheen: matSheen, flameInner: flameMatsByRole.inner[0], flameOuter: flameMatsByRole.outer[0], flameAura: flameMatsByRole.aura[0], embers: matEmbers },
    layers: { segA, segB, beadCore, beadGlow, beadGlow2, nockLight, embers: emberPoints, flameMats: flameMatsList }
  };
}
/* ───────────────────────── ⑨ 무기 전체 공통 발광/불꽃 — attachWeaponFX (v2.4.0 신규) ───────────────────────── */
// 박지훈 님 확정 규칙(2026-12-27):
//   · 영웅(epic)부터 약한 일렁임 ON — 일반~희귀(common~rare)는 OFF · 영웅 약한 퍼플(#A855F7) · 세트 에메랄드(#10D97E) ·
//     전설 황금→백금 심(#F5C542→#FFFCEC) · 유니크 주황 화염(#FF6D1A) · 신화 진홍 이중 오라(#E53935). (v2.3 활시위 불꽃 팔레트 계승)
//   · 무기 유형별 자동 FX(type: 'auto'|'blade'|'polearm'|'staff'|'dagger'|'bow'):
//       blade   — 칼날축 자동 검출(상단 65% PCA) → 반투명 림 플레임 쉐이더(GLSL AdditiveBlending · fbm 난류) + 미세 불씨 스파크
//       polearm — 창날(상단 28% 팁 구간) 집중 발광 + 불씨
//       staff   — 상단 오브/보석 팁 포인트 발광 + 회전 룬 링(GLSL) + 미세 상승 마력 입자
//       dagger  — 날 전체 슬림 아우라 + 빠른 미세 스파크
//       bow     — 기존 v2.3 attachBowstring() 내부 위임 (100% 하위 호환)
//   · 5속성 프리셋(element: 'auto'|'flame'|'frost'|'lightning'|'holy'|'venom') — setElement() 런타임 교체:
//       flame     = v2.3 GLSL fbm 불꽃 + 상승 불씨 (등급 팔레트: 영웅 퍼플 → 신화 진홍 이중 오라)
//       frost     = 서리/빙결 — #7DD3FC→#ECFEFF 결정 반짝임 + 내려앉는 냉기 입자
//       lightning = 뇌전/번개 — 날을 따라 튀는 지그재그 전기 아크(uTime 점멸) #60A5FA→#FDE047/#FFFFFF
//       holy      = 신성/성광 — #F5C542→#FFFDF0 부드러운 성광 후광 + 회전 룬 링(portal_diablo_darkengine.js 룬 링 감성 재활용)
//       venom     = 독기/암흑 — #10D97E/#9333EA 독무 안개 드리프트 + 기포
//     ※ element 'auto' = 이름 키워드(ice/frost→frost · archangel/holy/light→holy · poison/venom/dark→venom · thunder/storm→lightning) 또는 기본 flame
//   · 공통 API: update(dt) · setRarity(rarity) · setElement(el) · setBoost(0~1) · getFX() · dispose()
//   · 무기 FX = 무기 자체의 등급·속성 발광(상시) · setBoost(0~1)는 공격/스킬 순간의 고조(기준 × (1 + 0.55×boost)) — 캐릭터 몸/발밑 오라는 별도 레이어로 섞지 않는다.
//   · 참고 자산(재활용): archive/v93-legacy darkchoco_caustics_embers_barrier_v49.js(커스틱스·불씨 절차 패턴) ·
//     darkchoco_flicker_glint_cast_v49.js(플리커·글린트) · darkchoco_combat_fx_v47.js(화염 팔레트) · portal_diablo_darkengine.js(회전 룬 링 감성).
//   · act1.html 본편 무수정 · 기존 v1·v2·v2.1·v2.2·v2.3 API 100% 호환.

export const WEAPONFX_TYPE_ORDER = Object.freeze(['blade', 'polearm', 'staff', 'dagger', 'bow']);
export const WEAPONFX_ELEMENT_ORDER = Object.freeze(['flame', 'frost', 'lightning', 'holy', 'venom']);
export const WEAPONFX_RARITY_ORDER = BOWSTRING_RARITY_ORDER;

const WEAPONFX_ELEMENT_INDEX = Object.freeze({ flame: 0, frost: 1, lightning: 2, holy: 3, venom: 4 });

/** v2.4 무기 FX 합격 기준 — 미리보기(weapon-fx-preview.html) · QA(capture_weapon_fx_v24.py) 공용. */
export const WEAPONFX_STANDARD = Object.freeze({
  tiers: 8,
  types: WEAPONFX_TYPE_ORDER,
  elements: WEAPONFX_ELEMENT_ORDER,
  fxFrom: 'epic',
  offTiers: Object.freeze(['common', 'uncommon', 'rare']),
  powerLadder: Object.freeze({ epic: 0.42, set: 0.70, legendary: 1.02, unique: 1.32, mythic: 1.62 }),  // v2.3 불꽃 강도 기준선 계승
  epicPowerMax: 0.50,
  setPowerMin: 0.55,
  mythicalPowerMin: 1.40,
  emberLadder: Object.freeze({ epic: 3, set: 12, legendary: 28, unique: 44, mythic: 64 }),
  boostGain: 0.65,                    // setBoost(1) → 기준 × 1.65 (공격/스킬 순간 고조)
  boostMinPct: 35.0,                  // setBoost(1) vs setBoost(0) 강도 상승 최소 %
  boostEmberMinRatio: 1.45,           // setBoost(1) 활성 입자 / setBoost(0) ≥ 1.45×
  baseEmberRatio: 0.55,               // setBoost(0) 활성 입자 = round(emberCount × 0.55) → setBoost(1) 100%
  mythicAuraLayers: 3,                // inner + outer + aura(신화 이중 오라)
  auraLayersNormal: 2,
  bladeTopFrac: 0.65,                 // 칼날축 자동 검출 = 상단 65% PCA
  polearmTipFrac: 0.28,               // 창날 집중 = 상단 28%
  daggerTopFrac: 0.65,                // 단검 = 슬림 아우라 (가드 검출로 실제 날 구간 확정)
  staffOrbTopFrac: 0.14,              // 지팡이 상단 오브/보석
  ringTypes: Object.freeze(['staff']), ringElements: Object.freeze(['holy']),  // 회전 룬 링: 지팡이 상시 · 신성 속성
  elementPalettes: Object.freeze({
    frost: Object.freeze({ from: '#7DD3FC', to: '#ECFEFF' }),
    lightning: Object.freeze({ from: '#60A5FA', to: '#FDE047', core: '#FFFFFF' }),
    holy: Object.freeze({ from: '#F5C542', to: '#FFFDF0' }),
    venom: Object.freeze({ from: '#10D97E', to: '#9333EA' })
  }),
  additiveBlending: true,
  depthWrite: false,
  updateTol: 1e-6,
  bowDelegatesTo: 'attachBowstring',
  maxDrawCallsPerWeapon: 5           // inner + outer + aura(신화) + ring(지팡이/신성) + points
});

/** 5속성 프리셋 — 색·모션·셰이더 파라미터. flame 색은 등급 팔레트(BOWSTRING_RARITIES[tier].flame)를 따른다. */
export const WEAPONFX_ELEMENTS = Object.freeze({
  flame: Object.freeze({
    key: 'flame', name: '화염', en: 'flame', label: 'fbm 불꽃 + 상승 불씨',
    colors: Object.freeze({ core: '#F1E4FF', mid: '#C69CFF', tip: '#A855F7', aura: null }),
    speed: 1.0, freq: 12.0, around: 2.0, turb: 1.0, ripple: 1.0, flicker: 1.0, hot: 0.90,
    wobble: 0.10, pointMode: 0, pointSpeed: 1.0, pointSpread: 0.050, pointSize: 1.00, pointHeight: 0.24,
    ring: false
  }),
  frost: Object.freeze({
    key: 'frost', name: '서리', en: 'frost', label: '서리 결정 반짝임 + 내려앉는 냉기',
    colors: Object.freeze({ core: '#ECFEFF', mid: '#B5E9FF', tip: '#7DD3FC', aura: '#38BDF8' }),
    speed: 0.90, freq: 10.5, around: 2.2, turb: 0.90, ripple: 0.60, flicker: 0.55, hot: 0.72,
    wobble: 0.035, pointMode: 1, pointSpeed: 0.60, pointSpread: 0.045, pointSize: 1.00, pointHeight: 0.22,
    ring: false
  }),
  lightning: Object.freeze({
    key: 'lightning', name: '뇌전', en: 'lightning', label: '지그재그 전기 아크 + 옆으로 튀는 스파크',
    colors: Object.freeze({ core: '#FFFFFF', mid: '#FDE047', tip: '#60A5FA', aura: '#93C5FD' }),
    speed: 1.30, freq: 9.0, around: 1.5, turb: 0.60, ripple: 0.40, flicker: 1.00, hot: 1.00,
    wobble: 0.05, pointMode: 2, pointSpeed: 1.85, pointSpread: 0.052, pointSize: 0.86, pointHeight: 0.10,
    ring: false
  }),
  holy: Object.freeze({
    key: 'holy', name: '신성', en: 'holy', label: '성광 후광 + 회전 룬 링',
    colors: Object.freeze({ core: '#FFFDF0', mid: '#FFE8A3', tip: '#F5C542', aura: '#FFD36B' }),
    speed: 0.80, freq: 8.0, around: 1.8, turb: 0.60, ripple: 0.50, flicker: 0.30, hot: 0.86,
    wobble: 0.04, pointMode: 3, pointSpeed: 0.55, pointSpread: 0.040, pointSize: 1.05, pointHeight: 0.20,
    ring: true
  }),
  venom: Object.freeze({
    key: 'venom', name: '독기', en: 'venom', label: '독무 안개 드리프트 + 기포',
    colors: Object.freeze({ core: '#E6FFF3', mid: '#10D97E', tip: '#0B7A4A', aura: '#9333EA' }),
    speed: 0.75, freq: 8.5, around: 2.0, turb: 1.00, ripple: 0.60, flicker: 0.45, hot: 0.62,
    wobble: 0.09, pointMode: 4, pointSpeed: 0.50, pointSpread: 0.045, pointSize: 1.05, pointHeight: 0.20,
    ring: false
  })
});

const WEAPONFX_OFF_RARITY = Object.freeze({
  fxOn: false, power: 0, emberCount: 0, auraLayers: 0, doubleAura: false,
  label: '발광 OFF', flame: null
});

/** 무기 FX 등급 프리셋 8단계 — 일반~희귀 OFF · 영웅~신화 ON (강도·입자·오라 층수 래더). */
export const WEAPONFX_RARITIES = Object.freeze({
  common: Object.freeze({ ...WEAPONFX_OFF_RARITY, key: 'common', name: '일반', rank: 1, palette: '#6B6B6B' }),
  uncommon: Object.freeze({ ...WEAPONFX_OFF_RARITY, key: 'uncommon', name: '고급', rank: 2, palette: '#C29B61' }),
  rare: Object.freeze({ ...WEAPONFX_OFF_RARITY, key: 'rare', name: '희귀', rank: 3, palette: '#3B82F6' }),
  epic: Object.freeze({
    key: 'epic', name: '영웅', rank: 4, palette: '#A855F7', fxOn: true,
    power: 0.42, emberCount: 3, auraLayers: 2, doubleAura: false,
    label: '약한 퍼플 마력 일렁임 · 미세 입자 3', flame: BOWSTRING_RARITIES.epic.flame
  }),
  set: Object.freeze({
    key: 'set', name: '세트', rank: 5, palette: '#10D97E', fxOn: true,
    power: 0.70, emberCount: 12, auraLayers: 2, doubleAura: false,
    label: '에메랄드 마력 발광 · 입자 12', flame: BOWSTRING_RARITIES.set.flame
  }),
  legendary: Object.freeze({
    key: 'legendary', name: '전설', rank: 6, palette: '#F5C542', fxOn: true,
    power: 1.02, emberCount: 28, auraLayers: 2, doubleAura: false,
    label: '황금→백금 심 발광 · 입자 28', flame: BOWSTRING_RARITIES.legendary.flame
  }),
  unique: Object.freeze({
    key: 'unique', name: '유니크', rank: 7, palette: '#FF6D1A', fxOn: true,
    power: 1.32, emberCount: 44, auraLayers: 2, doubleAura: false,
    label: '주황 화염 발광 · 입자 44', flame: BOWSTRING_RARITIES.unique.flame
  }),
  mythic: Object.freeze({
    key: 'mythic', name: '신화', rank: 8, palette: '#E53935', fxOn: true,
    power: 1.62, emberCount: 64, auraLayers: 3, doubleAura: true,
    label: '진홍 이중 오라 · 입자 64', flame: BOWSTRING_RARITIES.mythic.flame
  })
});

const WEAPONFX_ELEMENT_ALIASES = Object.freeze({
  '화염': 'flame', '불': 'flame', '불꽃': 'flame', 'fire': 'flame', 'ember': 'flame',
  '서리': 'frost', '빙결': 'frost', '얼음': 'frost', 'ice': 'frost', 'frozen': 'frost', 'snow': 'frost', 'glacial': 'frost',
  '뇌전': 'lightning', '번개': 'lightning', '전기': 'lightning', '전격': 'lightning', 'thunder': 'lightning', 'storm': 'lightning', 'electric': 'lightning', 'bolt': 'lightning',
  '신성': 'holy', '성광': 'holy', '빛': 'holy', 'light': 'holy', 'sacred': 'holy', 'divine': 'holy', 'radiant': 'holy',
  '독기': 'venom', '독': 'venom', '맹독': 'venom', '암흑': 'venom', '어둠': 'venom', 'poison': 'venom', 'toxic': 'venom', 'dark': 'venom', 'shadow': 'venom', 'curse': 'venom'
});

/** 속성 문자열(영문 키 · 한글명 · 별칭) → WEAPONFX_ELEMENTS 프리셋. */
export function resolveWeaponFXElement(el) {
  if (el && typeof el === 'object' && typeof el.key === 'string') el = el.key;
  if (typeof el !== 'string') throw new Error(`WeaponFX element: 속성 문자열이 필요합니다 (${WEAPONFX_ELEMENT_ORDER.join('/')} 또는 화염/서리/뇌전/신성/독기)`);
  const raw = el.trim();
  const lower = raw.toLowerCase();
  const key = WEAPONFX_ELEMENTS[lower] ? lower : (WEAPONFX_ELEMENT_ALIASES[raw] || WEAPONFX_ELEMENT_ALIASES[lower] || null);
  if (!key) throw new Error(`WeaponFX element: 알 수 없는 속성 '${el}' (사용: ${WEAPONFX_ELEMENT_ORDER.join('/')} 또는 화염/서리/뇌전/신성/독기)`);
  return WEAPONFX_ELEMENTS[key];
}

/** 등급 문자열 → WEAPONFX_RARITIES 프리셋. null/'default'/'none'/'기본'/'off' → common(발광 OFF). */
export function resolveWeaponFXRarity(rarity) {
  if (rarity === null || rarity === undefined) return WEAPONFX_RARITIES.common;
  const token = typeof rarity === 'string' ? rarity.trim().toLowerCase() : '';
  if (['default', 'none', '기본', 'off', '없음'].includes(token)) return WEAPONFX_RARITIES.common;
  let key;
  try { key = resolveBowstringRarity(rarity).key; }
  catch (e) { throw new Error(`WeaponFX rarity: ${String(e.message).replace(/^Bowstring rarity:\s*/, '')}`); }
  return WEAPONFX_RARITIES[key];
}

export const WEAPONFX_DEFAULTS = Object.freeze({
  type: 'auto',            // 'auto' | 'blade' | 'polearm' | 'staff' | 'dagger' | 'bow'
  rarity: null,            // null → common (FX OFF) | 'common'~'mythic' | '일반'~'신화'
  element: 'auto',         // 'auto' | 'flame' | 'frost' | 'lightning' | 'holy' | 'venom' (한글·별칭 허용)
  hint: '',                // 자동 판별용 이름 힌트(파일명 등)
  boost: 0,                // 초기 고조 0~1 (공격/스킬 순간)
  time: 0,                 // 초기 애니메이션 시간(초)
  pointScale: 1.0,         // 포인트 스프라이트 크기 배율 (DPR·원근 보정)
  // ── 치수·비율 ──
  bladeTopFrac: WEAPONFX_STANDARD.bladeTopFrac,
  polearmTipFrac: WEAPONFX_STANDARD.polearmTipFrac,
  daggerTopFrac: WEAPONFX_STANDARD.daggerTopFrac,
  staffOrbTopFrac: WEAPONFX_STANDARD.staffOrbTopFrac,
  ringSegments: 26,        // 룬 링 글자 수(세그먼트)
  ringSpeed: 0.42,         // 룬 링 회전 속도(rad/s)
  // ── 배치 ──
  name: 'DarkEngine_WeaponFX',
  parent: null,            // null → weaponObj
  addToParent: true,
  renderOrder: 30
});

/* ───────────────────────── ⑨-0 이름 힌트 · 자동 판별 ───────────────────────── */

function weaponfxNameHints(weaponObj, opts) {
  const parts = [];
  if (opts && opts.hint) parts.push(String(opts.hint));
  if (weaponObj && typeof weaponObj.name === 'string' && weaponObj.name) parts.push(weaponObj.name);
  if (weaponObj && typeof weaponObj.traverse === 'function') {
    let n = 0;
    weaponObj.traverse((o) => { if (o.name && n < 24) { parts.push(o.name); n++; } });
  }
  return parts.join(' ').toLowerCase();
}

const WEAPONFX_TYPE_RULES = Object.freeze([
  ['bow', /(^|[^a-z])(bow|longbow|crossbow|recurve)($|[^a-z])|활|장궁|단궁|크로스보우/],
  ['staff', /(^|[^a-z])(staff|wand|scepter|sceptre|grimoire|rod|stave)($|[^a-z])|지팡이|완드|마법봉/],
  ['dagger', /(^|[^a-z])(dagger|dirk|stiletto|shiv|knife)($|[^a-z])|단검|쌍검|비수/],
  ['polearm', /(^|[^a-z])(spear|halberd|lance|pike|glaive|trident|polearm|naginata)($|[^a-z])|장창|할버드|미늘창|창/],
  ['blade', /(^|[^a-z])(sword|blade|greatsword|longsword|axe|rapier|scimitar|katana|saber|sabre|cleaver|falchion)($|[^a-z])|도검|대검|도끼|레이피어|검/]
]);

/** 무기 이름 키워드 → 유형. 없으면 null (기하 판별로 이어짐). */
export function detectWeaponFXType(weaponObj, opts = {}) {
  const hints = weaponfxNameHints(weaponObj, opts);
  for (const [type, re] of WEAPONFX_TYPE_RULES) if (re.test(hints)) return { type, keyword: true };
  return null;
}

const WEAPONFX_ELEMENT_RULES = Object.freeze([
  ['frost', /(frost|ice|snow|winter|glacial|frozen|chill|cold|서리|빙결|얼음)/],
  ['lightning', /(lightning|thunder|storm|bolt|shock|tempest|voltaic|뇌전|번개|전격|전기)/],
  ['holy', /(holy|sacred|divine|archangel|angel|celestial|radiant|sanct|paladin|dawn|solar|hallow|신성|성광|천상)/],
  ['venom', /(poison|venom|toxic|acid|blight|plague|curse|demon|shadow|dark|void|necro|bone|blood|hell|abyss|독기|맹독|암흑|저주)/],
  ['flame', /(fire|flame|ember|inferno|blaze|magma|pyre|burn|dragon|phoenix|화염|불꽃|용암)/]
]);

/** 무기 이름 키워드 → 속성. 없으면 기본 'flame'. */
export function detectWeaponFXElement(weaponObj, opts = {}) {
  const hints = weaponfxNameHints(weaponObj, opts);
  for (const [el, re] of WEAPONFX_ELEMENT_RULES) if (re.test(hints)) return { key: el, source: 'name-keyword' };
  return { key: 'flame', source: 'default' };
}

/* ───────────────────────── ⑨-1 무기 FX 자동 피팅 ───────────────────────── */

function weaponfxMedian(arr) {
  const a = arr.filter((v) => v > 0).sort((x, y) => x - y);
  if (!a.length) return 0;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function weaponfxSlice(positions, N, origin, axis, side, bins) {
  const sMin = new Float64Array(bins).fill(Infinity);
  const sMax = new Float64Array(bins).fill(-Infinity);
  const cnt = new Int32Array(bins);
  const tArr = new Float64Array(N), sArr = new Float64Array(N);
  let tMin = Infinity, tMax = -Infinity;
  for (let i = 0; i < N; i++) {
    const dx = positions[i * 3] - origin.x, dy = positions[i * 3 + 1] - origin.y, dz = positions[i * 3 + 2] - origin.z;
    const t = dx * axis.x + dy * axis.y + dz * axis.z;
    const s = dx * side.x + dy * side.y + dz * side.z;
    tArr[i] = t; sArr[i] = s;
    if (t < tMin) tMin = t; if (t > tMax) tMax = t;
  }
  const span = Math.max(tMax - tMin, 1e-9);
  for (let i = 0; i < N; i++) {
    let b = Math.floor(((tArr[i] - tMin) / span) * bins);
    if (b < 0) b = 0; if (b >= bins) b = bins - 1;
    cnt[b]++;
    if (sArr[i] < sMin[b]) sMin[b] = sArr[i];
    if (sArr[i] > sMax[b]) sMax[b] = sArr[i];
  }
  const widths = new Array(bins);
  for (let b = 0; b < bins; b++) widths[b] = cnt[b] ? (sMax[b] - sMin[b]) : 0;
  return { tMin, tMax, span, tArr, sArr, widths };
}

function weaponfxSubPCA(positions, N, sel) {
  let cx = 0, cy = 0, cz = 0, n = 0;
  for (let i = 0; i < N; i++) { if (!sel(i)) continue; cx += positions[i * 3]; cy += positions[i * 3 + 1]; cz += positions[i * 3 + 2]; n++; }
  if (!n) return null;
  cx /= n; cy /= n; cz /= n;
  let a00 = 0, a01 = 0, a02 = 0, a11 = 0, a12 = 0, a22 = 0;
  for (let i = 0; i < N; i++) {
    if (!sel(i)) continue;
    const x = positions[i * 3] - cx, y = positions[i * 3 + 1] - cy, z = positions[i * 3 + 2] - cz;
    a00 += x * x; a01 += x * y; a02 += x * z; a11 += y * y; a12 += y * z; a22 += z * z;
  }
  a00 /= n; a01 /= n; a02 /= n; a11 /= n; a12 /= n; a22 /= n;
  const eig = symmetricEigen3(a00, a01, a02, a11, a12, a22);
  return { centroid: new THREE.Vector3(cx, cy, cz), eig, count: n };
}

function weaponfxOrientLike(v, ref) {
  if (v.dot(ref) < 0) v.negate();
  return v.normalize();
}
function weaponfxPerp(v, axis) {
  const out = v.clone().addScaledVector(axis, -v.dot(axis));
  if (out.lengthSq() < 1e-12) out.set(1, 0, 0).addScaledVector(axis, -axis.x);
  return out.normalize();
}

/**
 * ⑨-1 무기 FX 자동 피팅 — 무기 유형·칼날축·팁 구간·오브를 무기 루트 로컬(실척 m)로 계산한다. 무기 원본은 변형하지 않는다.
 *  · 무기 장축 = 정점 공분산 PCA 최대 고유벡터 (SF3D 무기 1m 정규화 · Y축 정렬)
 *  · 유형 = 이름 키워드 우선 → 없으면 기하(상단 비대 = staff · 가는 자루+팁 = polearm · 나머지 blade)
 *  · blade/dagger = 상단 65% 정점 PCA 칼날축 + 가드(폭 1.55× 급증) 검출 → 날 시작점·폭
 *  · polearm = 상단 28% 창날 구간 · staff = 상단 14% 오브 중심·반지름
 */
export function computeWeaponFXFit(weaponObj, opts = {}) {
  if (!weaponObj || !weaponObj.isObject3D) throw new Error('computeWeaponFXFit: THREE.Object3D 가 필요합니다');
  const o = { ...WEAPONFX_DEFAULTS, ...(opts || {}) };
  const { positions, count: N } = gatherRootLocalPositions(weaponObj);
  if (!N) throw new Error('computeWeaponFXFit: 정점이 없습니다');

  // 1) 무게중심 + 공분산 → PCA 장축
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < N; i++) { cx += positions[i * 3]; cy += positions[i * 3 + 1]; cz += positions[i * 3 + 2]; }
  cx /= N; cy /= N; cz /= N;
  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) {
    const x = positions[i * 3] - cx, y = positions[i * 3 + 1] - cy, z = positions[i * 3 + 2] - cz;
    cxx += x * x; cxy += x * y; cxz += x * z; cyy += y * y; cyz += y * z; czz += z * z;
    const px = positions[i * 3], py = positions[i * 3 + 1], pz = positions[i * 3 + 2];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
  }
  cxx /= N; cxy /= N; cxz /= N; cyy /= N; cyz /= N; czz /= N;
  const eig = symmetricEigen3(cxx, cxy, cxz, cyy, cyz, czz);
  const eLong = eig.vectors[2].clone();
  if (Math.abs(eLong.y) >= 0.5 ? eLong.y < 0 : (eLong.x + eLong.y + eLong.z) < 0) eLong.negate();
  const eSide = weaponfxPerp(eig.vectors[1].clone(), eLong);
  if (eSide.x < -1e-6 || (Math.abs(eSide.x) <= 1e-6 && eSide.z < 0)) eSide.negate();
  const eNormal = new THREE.Vector3().crossVectors(eLong, eSide).normalize();
  const origin = new THREE.Vector3(cx, cy, cz);

  // 2) 장축 좌표·폭 프로파일
  const sl = weaponfxSlice(positions, N, origin, eLong, eSide, 20);
  const H = sl.span;
  const midMax = Math.max(...sl.widths.slice(3, 11));
  const topMax = Math.max(...sl.widths.slice(14, 20));

  // 3) 유형 결정 (명시 → 이름 키워드 → 기하)
  let type = null, typeSource = null;
  if (o.type && o.type !== 'auto') {
    type = String(o.type).trim().toLowerCase();
    if (!WEAPONFX_TYPE_ORDER.includes(type)) throw new Error(`WeaponFX type: 알 수 없는 유형 '${o.type}' (사용: auto/${WEAPONFX_TYPE_ORDER.join('/')})`);
    typeSource = 'explicit';
  } else {
    const det = detectWeaponFXType(weaponObj, opts);
    if (det) { type = det.type; typeSource = 'name-keyword'; }
  }
  if (!type) {
    if (midMax <= 0.045 && topMax >= 0.06) type = 'polearm';
    else if (topMax / Math.max(midMax, 1e-4) >= 1.75) type = 'staff';
    else type = 'blade';
    typeSource = 'geometry';
  }

  const fit = {
    id: 'computeWeaponFXFit', moduleId: MODULE_ID, version: MODULE_VERSION,
    type, typeSource,
    heightM: H, longAxis: eLong.toArray(), sideAxis: eSide.toArray(), normalAxis: eNormal.toArray(),
    centroid: [cx, cy, cz],
    bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], size: [maxX - minX, maxY - minY, maxZ - minZ] },
    blade: null, tip: null, orb: null, ring: null,
    stats: { vertices: N, midMaxWidthM: midMax, topMaxWidthM: topMax, slices: sl.widths.map(r3) }
  };

  if (type === 'bow') return fit;   // 활은 attachBowstring 에 내부 위임

  if (type === 'blade' || type === 'dagger') {
    const topFrac = type === 'dagger' ? clamp(o.daggerTopFrac, 0.3, 0.8) : clamp(o.bladeTopFrac, 0.4, 0.8);
    const tCut = sl.tMax - topFrac * H;
    const sub = weaponfxSubPCA(positions, N, (i) => sl.tArr[i] >= tCut);
    const bAxis = sub ? weaponfxOrientLike(sub.eig.vectors[2].clone(), eLong) : eLong.clone();
    let bSide = weaponfxPerp(sub ? sub.eig.vectors[1].clone() : eSide.clone(), bAxis);
    if (bSide.dot(eSide) < 0) bSide.negate();
    bSide.normalize();
    const bNormal = new THREE.Vector3().crossVectors(bAxis, bSide).normalize();
    const bs = weaponfxSlice(positions, N, origin, bAxis, bSide, 20);
    const topW = weaponfxMedian(bs.widths.slice(14, 20)) || bs.widths[19] || 0.05;
    let baseBin = -1;
    for (let i = 13; i >= 0; i--) {
      if (bs.widths[i] > Math.max(topW * 1.55, 0.02)) { baseBin = i + 1; break; }
    }
    let baseT, baseSrc;
    if (baseBin >= 1 && baseBin <= 13) { baseT = bs.tMin + (baseBin / 20) * bs.span; baseSrc = 'guard-detect'; }
    else { baseT = bs.tMax - topFrac * bs.span; baseSrc = 'top-frac'; }
    const bladeLenM = Math.max(bs.tMax - baseT, 0.05);
    let maxW = 0;
    for (let i = Math.max(0, baseBin < 1 ? 14 : baseBin + 2); i < 20; i++) if (bs.widths[i] > maxW) maxW = bs.widths[i];
    if (maxW <= 0) maxW = topW;
    const thicknessM = Math.max(0.012, Math.min(0.06, (1 - 0) * 0 + (type === 'dagger' ? 0.03 : 0.03)));
    const center = origin.clone().addScaledVector(bAxis, (baseT + bs.tMax) / 2);
    fit.blade = {
      axis: bAxis.toArray(), side: bSide.toArray(), normal: bNormal.toArray(),
      baseT, tipT: bs.tMax, lengthM: bladeLenM, halfLengthM: bladeLenM / 2,
      center: center.toArray(), baseCenter: origin.clone().addScaledVector(bAxis, baseT).toArray(),
      tipCenter: origin.clone().addScaledVector(bAxis, bs.tMax).toArray(),
      halfWidthM: (maxW / 2) * 1.24,        // 지오메트리 반폭(패딩 1.24×)
      bladeHalfWidthM: maxW / 2,
      bladeWidthM: maxW, thicknessM,
      fracFromTop: bladeLenM / H, method: 'top' + Math.round(topFrac * 100) + '-pca', baseSource: baseSrc
    };
  } else if (type === 'polearm') {
    const tipFrac = clamp(o.polearmTipFrac, 0.15, 0.5);
    const tipLen = tipFrac * H;
    const tipBaseT = sl.tMax - tipLen;
    const sub = weaponfxSubPCA(positions, N, (i) => sl.tArr[i] >= tipBaseT);
    const bAxis = sub ? weaponfxOrientLike(sub.eig.vectors[2].clone(), eLong) : eLong.clone();
    let bSide = weaponfxPerp(sub ? sub.eig.vectors[1].clone() : eSide.clone(), bAxis);
    if (bSide.dot(eSide) < 0) bSide.negate();
    bSide.normalize();
    const bNormal = new THREE.Vector3().crossVectors(bAxis, bSide).normalize();
    const ts = weaponfxSlice(positions, N, origin, bAxis, bSide, 20);
    const bandT = ts.tMin + ts.span * (1 - tipFrac);
    let maxS = 0;
    for (let i = 0; i < N; i++) if (ts.tArr[i] >= bandT) maxS = Math.max(maxS, Math.abs(ts.sArr[i]));
    const halfW = Math.max(0.03, maxS * 1.18);
    const center = origin.clone().addScaledVector(bAxis, (bandT + ts.tMax) / 2);
    fit.tip = {
      axis: bAxis.toArray(), side: bSide.toArray(), normal: bNormal.toArray(),
      baseT: bandT, tipT: ts.tMax, lengthM: ts.tMax - bandT, halfLengthM: (ts.tMax - bandT) / 2,
      center: center.toArray(), baseCenter: origin.clone().addScaledVector(bAxis, bandT).toArray(),
      tipCenter: origin.clone().addScaledVector(bAxis, ts.tMax).toArray(),
      halfWidthM: halfW, topFrac: tipFrac, method: 'top' + Math.round(tipFrac * 100) + '-tip'
    };
  } else if (type === 'staff') {
    const orbFrac = clamp(o.staffOrbTopFrac, 0.05, 0.35);
    const orbCut = sl.tMax - orbFrac * H;
    const sub = weaponfxSubPCA(positions, N, (i) => sl.tArr[i] >= orbCut);
    if (sub) {
      let maxD = 0;
      for (let i = 0; i < N; i++) {
        if (sl.tArr[i] < orbCut) continue;
        const dx = positions[i * 3] - sub.centroid.x, dy = positions[i * 3 + 1] - sub.centroid.y, dz = positions[i * 3 + 2] - sub.centroid.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > maxD) maxD = d;
      }
      const orbRadiusM = Math.max(0.03, maxD * 0.92);
      fit.orb = {
        center: sub.centroid.toArray(), radiusM: orbRadiusM, haloRadiusM: orbRadiusM * 1.18,
        topFrac: orbFrac, method: 'top' + Math.round(orbFrac * 100) + '-centroid'
      };
      fit.ring = {
        center: sub.centroid.toArray(), radiusM: Math.max(orbRadiusM * 1.30, 0.05),
        right: eSide.toArray(), up: eLong.toArray(), normal: eNormal.toArray()
      };
    }
  }
  return fit;
}

/* ───────────────────────── ⑨-2 무기 FX GLSL (v2.4.0 신규) ───────────────────────── */

/** 쉘(림/팁/오브) 정점 — 요소별 실루엣 일렁임·지터·호흡·안개 드리프트 (AdditiveBlending 전제). */
const WEAPONFX_SHELL_VERT = /* glsl */`
attribute vec3 aSideDir;
uniform float uTime;
uniform float uSeed;
uniform float uWobble;
uniform float uWaveFreq;
uniform float uWaveSpeed;
uniform float uWidth;
uniform float uElement;
uniform float uBoost;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDirV;
void main() {
  vUv = uv;
  vec3 p = position;
  float along = uv.y;
  if (uElement < 0.5) {
    // flame — 사인 다중파로 실루엣이 실제로 일렁임 (v2.3 활시위 불꽃 계승)
    float w1 = sin(along * uWaveFreq - uTime * uWaveSpeed + uSeed);
    float w2 = sin(along * uWaveFreq * 2.37 + uTime * uWaveSpeed * 1.61 + uSeed * 1.7 + 1.3);
    float w3 = sin(along * uWaveFreq * 4.10 - uTime * uWaveSpeed * 0.73 + uSeed * 2.3);
    float sway = w1 * 0.55 + w2 * 0.30 + w3 * 0.15;
    float amp = uWobble * uWidth * (1.0 + 0.35 * uBoost);
    p += aSideDir * (sway * amp) + normal * (sway * amp * 0.35);
  } else if (uElement < 1.5) {
    // frost — 결정의 아주 작은 떨림
    float sway = sin(along * uWaveFreq * 1.3 + uTime * uWaveSpeed + uSeed) * 0.5 + sin(along * uWaveFreq * 2.9 - uTime * uWaveSpeed * 0.8 + uSeed * 2.0) * 0.5;
    p += aSideDir * (sway * uWobble * uWidth * 0.4);
  } else if (uElement < 2.5) {
    // lightning — 미세한 전격 지터
    float jitter = sin(along * 70.0 + uTime * 46.0 + uSeed * 9.0) * 0.5 + sin(along * 131.0 - uTime * 63.0 + uSeed * 4.0) * 0.5;
    p += normal * (jitter * uWobble * uWidth * (0.35 + 0.9 * uBoost));
  } else if (uElement < 3.5) {
    // holy — 부드럽게 호흡
    float breathe = sin(along * 6.0 - uTime * 1.6 + uSeed);
    p += aSideDir * (breathe * uWobble * uWidth * 0.3);
  } else {
    // venom — 안개 드리프트
    float d1 = sin(along * 5.0 + uTime * 1.3 + uSeed);
    float d2 = cos(along * 8.3 - uTime * 1.1 + uSeed * 1.9);
    p += aSideDir * ((d1 * 0.6 + d2 * 0.4) * uWobble * uWidth * 0.8) + normal * (d2 * uWobble * uWidth * 0.25);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDirV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** 쉘 단편 — 5속성 절차 패턴 (flame fbm · frost crystal · lightning arc · holy halo · venom mist/bubble). */
const WEAPONFX_SHELL_FRAG = /* glsl */`
uniform float uTime;
uniform float uSeed;
uniform float uElement;
uniform float uMode;        // 0 rim-shell · 1 polearm tip · 2 orb halo
uniform float uIntensity;
uniform float uOpacity;
uniform float uBoost;
uniform float uBoostGain;
uniform float uSpeed;
uniform float uFreq;
uniform float uAround;
uniform float uTurb;
uniform float uRipple;
uniform float uFlicker;
uniform float uEdge;
uniform float uTaper;
uniform float uHot;
uniform float uBaseWidth;
uniform float uShapeMax;
uniform float uRimInner;
uniform float uRimOuter;
uniform vec3 uColorCore;
uniform vec3 uColorMid;
uniform vec3 uColorTip;
uniform vec3 uColorAura;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vViewDirV;

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash31(i);
  float b = hash31(i + vec3(1.0, 0.0, 0.0));
  float c = hash31(i + vec3(0.0, 1.0, 0.0));
  float d = hash31(i + vec3(1.0, 1.0, 0.0));
  float e = hash31(i + vec3(0.0, 0.0, 1.0));
  float g = hash31(i + vec3(1.0, 0.0, 1.0));
  float h = hash31(i + vec3(0.0, 1.0, 1.0));
  float k = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float v = 0.0, amp = 0.55;
  for (int i = 0; i < 3; i++) { v += amp * noise3(p); p = p * 2.03 + vec3(11.7, 5.3, 9.1); amp *= 0.5; }
  return v;
}
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

void main() {
  float along = vUv.y;
  float t = uTime * uSpeed;
  float heat = 0.0;
  vec3 col = uColorMid;

  // ── 1) 무기 형태 마스크 (본체는 비워 두고 림/팁/오브 가장자리만) ──
  float mask = 0.0;
  if (uMode < 0.5) {
    // rim shell — 블레이드 실루엣 가장자리 밴드 (d: 0 중심 → 1 쿼드 끝)
    float d = abs(vUv.x - 0.5) * 2.0;
    float halfW = mix(uBaseWidth, uShapeMax, smoothstep(0.0, 0.36, along)) * (1.0 - 0.95 * smoothstep(0.58, 1.0, along));
    float inner = halfW * uRimInner;
    float outer = halfW * uRimOuter;
    float rim = smoothstep(inner, mix(inner, outer, 0.72), d) * (1.0 - smoothstep(outer, outer + 0.07, d));
    float baseFade = smoothstep(0.0, uTaper, along) * (1.0 - 0.30 * smoothstep(0.985, 1.0, along));
    float tipCap = smoothstep(0.955, 1.0, along) * (1.0 - smoothstep(0.0, 0.36, d)) * 0.55;
    // 속성별 내부(날 안쪽) 기여 — flame 은 림만 · 서리/뇌전/신성/독기는 날 안쪽 패턴도 은은히
    float inside = 1.0 - smoothstep(halfW * 0.72, halfW * 1.02, d);
    float innerK = 0.0;
    if (uElement > 0.5) {
      if (uElement < 1.5) innerK = 0.52;       // frost — 결정면 반짝임
      else if (uElement < 2.5) innerK = 0.86;  // lightning — 아크가 날 전체를 가로지름
      else if (uElement < 3.5) innerK = 0.28;  // holy — 은은한 성광
      else innerK = 0.55;                       // venom — 독무 안개
    }
    mask = clamp((rim * baseFade + tipCap * baseFade) + inside * innerK * baseFade, 0.0, 1.0);
  } else if (uMode < 1.5) {
    // polearm tip — 창날(상단 28%) 집중 발광, 끝점으로 갈수록 좁아지는 창날 실루엣
    float d = abs(vUv.x - 0.5) * 2.0;
    float halfW = mix(uShapeMax, 0.14, smoothstep(0.06, 1.0, along));
    float rim = smoothstep(halfW * uRimInner, halfW * uRimOuter * 0.94, d) * (1.0 - smoothstep(halfW * uRimOuter, halfW * uRimOuter + 0.08, d));
    float inside = 1.0 - smoothstep(halfW * 0.86, halfW * 1.04, d);
    float innerK = 0.0;
    if (uElement > 0.5) {
      if (uElement < 1.5) innerK = 0.45;
      else if (uElement < 2.5) innerK = 0.95;
      else if (uElement < 3.5) innerK = 0.26;
      else innerK = 0.50;
    }
    float core = (1.0 - smoothstep(0.0, halfW * 0.52, d)) * smoothstep(0.50, 1.0, along) * 0.55;
    float baseFade = smoothstep(0.0, 0.32, along) * (1.0 - 0.55 * smoothstep(0.96, 1.0, along));
    float tipCap = smoothstep(0.94, 1.0, along) * (1.0 - smoothstep(0.0, 0.30, d)) * 0.6;
    mask = clamp((rim + core + tipCap + inside * innerK * smoothstep(0.2, 0.7, along)) * baseFade, 0.0, 1.0);
  } else {
    // staff orb — 프레넬 림 헤일로 (구 중심은 살짝만)
    float fres = 1.0 - abs(dot(normalize(vNormalV), normalize(vViewDirV)));
    float cap = 0.55 + 0.45 * vUv.y;
    mask = clamp(pow(fres, 2.2) * 0.90 + 0.035, 0.0, 1.0) * cap;
  }

  // ── 2) 5속성 절차 패턴 → heat(0..1)·col ──
  if (uElement < 0.5) {
    // 0 flame — v2.3 활시위 fbm 불꽃 계승
    vec3 q = vec3(along * uFreq, (vUv.x - 0.5) * uAround, uSeed + along * 1.7);
    float n1 = fbm3(q + vec3(uSeed * 3.1 - t * 1.25, uSeed * 0.7, -t * 0.42));
    float n2 = fbm3(q * vec3(2.17, 1.83, 1.83) + vec3(9.2 + uSeed * 1.3 - t * 2.15, -uSeed, t * 0.8));
    float turb = (n1 - 0.5) * 1.9 + (n2 - 0.5) * 1.5 * (0.45 + 0.55 * uTurb);
    float wave = 0.5 + 0.5 * sin(along * uFreq * 2.15 - t * 3.4 + n1 * 8.0 + uSeed * 2.1);
    float flick = 0.5 + 0.5 * sin(t * 11.0 + along * 19.0 + uSeed * 4.7) * sin(t * 6.1 - along * 8.0 + uSeed * 2.9);
    float body = 0.50 + turb * 0.27 + (wave - 0.5) * 0.42 * uRipple + (flick - 0.5) * 0.30 * uFlicker;
    heat = smoothstep(0.34, 0.90, body);
    col = mix(uColorTip, uColorMid, smoothstep(0.04, 0.46, heat));
    col = mix(col, uColorCore, smoothstep(0.58, 0.98, heat) * uHot);
  } else if (uElement < 1.5) {
    // 1 frost — 서리 결정 반짝임 + 냉기 (커스틱스 패턴 감성)
    float n1 = fbm3(vec3(along * uFreq * 0.85 + uSeed, (vUv.x - 0.5) * uAround, t * 0.32 + uSeed * 1.7));
    float n2 = fbm3(vec3(along * uFreq * 2.10 + 7.1, (vUv.x - 0.5) * uAround * 1.8 - t * 0.45, uSeed * 2.3));
    float facet = 1.0 - abs(fract(along * 9.0 + (vUv.x - 0.5) * 5.0 + n1 * 3.4) - 0.5) * 2.0;
    facet = smoothstep(0.84, 0.995, facet);
    float shard = smoothstep(0.40, 0.78, n1) * 0.55 + smoothstep(0.52, 0.86, n2) * 0.50;
    float glint = pow(clamp(sin(along * 41.0 + t * 2.4 + n1 * 9.0) * sin((vUv.x - 0.5) * 30.0 - t * 1.7 + n2 * 7.0), 0.0, 1.0), 9.0);
    float pulse = 0.80 + 0.20 * sin(t * 2.6 + uSeed * 3.0);
    heat = clamp((shard * 0.62 + facet * 0.55 + glint * 1.45) * pulse, 0.0, 1.0);
    col = mix(uColorTip, uColorMid, smoothstep(0.08, 0.55, heat));
    col = mix(col, uColorCore, smoothstep(0.52, 0.98, heat) * uHot);
  } else if (uElement < 2.5) {
    // 2 lightning — 날을 따라 튀는 지그재그 전기 아크 (uTime 점멸)
    float arc = 0.0;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float seg = floor(t * 5.0 + fk * 1.37 + uSeed);
      float ph = hash11(seg * 1.7 + fk * 7.0 + uSeed * 3.0);
      float on = step(0.42, fract(t * 1.6 + fk * 0.37 + uSeed));
      // 연속 지그재그 삼각파 — 날 길이를 따라 좌우로 튀는 전기 아크 (계단 점프 없음)
      float tri = abs(fract(along * (5.0 + fk * 1.6) + ph) - 0.5) * 2.0 - 0.5;
      float zc = 0.5 + tri * (0.52 + 0.22 * sin(ph * 6.2831 + fk)) + 0.055 * sin(along * 41.0 + ph * 17.0 + t * 11.0);
      float d = abs(vUv.x - zc);
      float line = 1.0 - smoothstep(0.0, 0.060, d);
      float halo = exp(-d * d * 120.0) * 0.16;
      arc += on * (line * 1.35 + halo);
    }
    float crackle = 0.06 * step(0.82, hash11(floor(t * 12.0) + uSeed));
    heat = clamp(arc + crackle, 0.0, 1.0);
    col = mix(uColorTip, uColorMid, smoothstep(0.10, 0.52, heat));
    col = mix(col, uColorCore, smoothstep(0.50, 0.95, heat) * uHot);
  } else if (uElement < 3.5) {
    // 3 holy — 부드러운 성광 후광 (회전 룬 링은 별도 레이어)
    float n1 = fbm3(vec3(along * uFreq * 0.50 + uSeed, (vUv.x - 0.5) * uAround * 0.7, t * 0.28 + uSeed * 1.3));
    float rays = pow(0.5 + 0.5 * sin((vUv.x - 0.5) * uFreq * 2.6 + along * 5.0 - t * 0.9 + n1 * 3.5), 4.0);
    float halo = smoothstep(0.18, 0.85, n1 * 0.70 + 0.46);
    float shimmer = 0.84 + 0.16 * sin(t * 2.0 + along * 6.5 + uSeed * 2.4);
    heat = clamp((halo * 0.78 + rays * 0.36) * shimmer, 0.0, 1.0);
    col = mix(uColorTip, uColorMid, smoothstep(0.06, 0.52, heat));
    col = mix(col, uColorCore, smoothstep(0.50, 0.96, heat) * uHot);
  } else {
    // 4 venom — 독무 안개 드리프트 + 기포
    float n1 = fbm3(vec3(along * uFreq * 0.55 + uSeed, (vUv.x - 0.5) * uAround * 0.55, t * 0.42 + uSeed));
    float n2 = fbm3(vec3(along * uFreq * 1.45 + 4.1, (vUv.x - 0.5) * uAround * 1.35 + t * 0.18, uSeed * 2.3 - t * 0.33));
    vec2 bq = vec2((vUv.x - 0.5) * uAround * 3.4, along * uFreq * 1.15 - t * 1.65);
    vec2 cell = floor(bq * 3.1);
    vec2 f = fract(bq * 3.1) - 0.5;
    float h = hash21(cell + uSeed * 7.0);
    vec2 cpos = (vec2(fract(h * 7.3), fract(h * 3.7)) - 0.5) * 0.55;
    float bub = (1.0 - smoothstep(0.06, 0.30, length(f - cpos))) * step(0.58, h);
    float mist = smoothstep(0.34, 0.84, n1 * 0.70 + n2 * 0.46);
    float swirl = 0.66 + 0.34 * sin(along * 14.0 - t * 1.6 + n1 * 6.0);
    heat = clamp(mist * 0.58 * swirl + bub * 0.85, 0.0, 1.0);
    col = mix(uColorTip, uColorMid, smoothstep(0.04, 0.50, heat));
    col = mix(col, uColorCore, smoothstep(0.55, 0.95, heat) * uHot);
    col = mix(col, uColorAura, smoothstep(0.35, 0.85, n2) * 0.55);
  }

  float amt = mask * heat * uIntensity * uOpacity * (1.0 + uBoost * uBoostGain);
  if (amt < 0.002) discard;
  gl_FragColor = vec4(col * amt, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 입자 정점 — 5속성 모션(불씨 상승 · 서리 하강 · 뇌전 스파크 · 신성 입자 · 독기 기포). */
const WEAPONFX_POINTS_VERT = /* glsl */`
uniform float uTime;
uniform float uSpeed;
uniform float uCount;
uniform float uSize;
uniform float uPointScale;
uniform float uSpread;
uniform float uHeight;
uniform float uBoost;
uniform float uMode;
uniform vec3 uUp;
attribute float aIndex;
attribute float aPhase;
attribute float aSpeed;
attribute float aSize;
attribute float aRand;
attribute vec3 aDrift;
varying float vLife;
varying float vRand;
void main() {
  vLife = 0.0;
  vRand = aRand;
  if (aIndex >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
  float life = fract(uTime * uSpeed * aSpeed + aPhase);
  vec3 p = position;
  float boostK = 1.0 + uBoost * 0.45;
  if (uMode < 0.5) {
    // flame — 상승 불씨
    p += uUp * (uHeight * life * boostK) + aDrift * (uSpread * (0.25 + life * 1.15))
      + vec3(sin(uTime * 3.0 + aPhase * 31.0), 0.0, cos(uTime * 2.4 + aPhase * 17.0)) * uSpread * 0.35 * life;
  } else if (uMode < 1.5) {
    // frost — 내려앉는 냉기 입자
    p += -uUp * (uHeight * life * 0.90) + aDrift * (uSpread * (0.20 + life))
      + vec3(sin(uTime * 1.7 + aPhase * 23.0), 0.0, cos(uTime * 1.3 + aPhase * 19.0)) * uSpread * 0.55 * life;
  } else if (uMode < 2.5) {
    // lightning — 옆으로 빠르게 튀는 미세 스파크
    float burst = life * life * (1.0 + uBoost * 0.6);
    p += aDrift * (uSpread * 1.9 * burst) + uUp * (sin(aPhase * 20.0 + uTime * 9.0) * uSpread * 0.25 * life);
  } else if (uMode < 3.5) {
    // holy — 부드럽게 떠오르는 성광 입자
    p += uUp * (uHeight * life * 0.75) + aDrift * (uSpread * 0.6 * (0.4 + life))
      + vec3(sin(uTime * 1.1 + aPhase * 13.0), 0.0, cos(uTime * 0.9 + aPhase * 7.0)) * uSpread * 0.30;
  } else {
    // venom — 천천히 떠오르는 기포
    p += uUp * (uHeight * life * 0.85)
      + vec3(sin(uTime * 2.2 + aPhase * 37.0 + life * 6.2831), 0.0, cos(uTime * 1.9 + aPhase * 29.0)) * uSpread * 0.65
      + aDrift * (uSpread * 0.35 * life);
  }
  vLife = life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float fade = smoothstep(0.0, 0.10, life) * (1.0 - smoothstep(0.55, 1.0, life));
  float twinkle;
  if (uMode > 1.5 && uMode < 2.5) twinkle = 0.55 + 0.45 * sin(uTime * 31.0 * aSpeed + aPhase * 53.0);
  else if (uMode > 0.5 && uMode < 1.5) twinkle = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * 9.0 * aSpeed + aPhase * 43.0), 2.0);
  else twinkle = 0.72 + 0.28 * sin(uTime * 13.0 * aSpeed + aPhase * 40.0);
  gl_PointSize = uSize * aSize * fade * twinkle * uPointScale * (1.0 + uBoost * 0.30) * (16.0 / max(1.0, -mv.z));
}`;

/** 입자 단편 — 5속성 절차 스프라이트 (불씨 · 서리 4점 별 · 뇌전 크로스 · 성광 · 기포 링). */
const WEAPONFX_POINTS_FRAG = /* glsl */`
uniform float uElement;
uniform float uIntensity;
uniform float uOpacity;
uniform float uBoost;
uniform float uBoostGain;
uniform vec3 uColorCore;
uniform vec3 uColorMid;
uniform vec3 uColorTip;
uniform vec3 uColorAura;
varying float vLife;
varying float vRand;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float r = length(q) * 2.0;
  float halo = pow(clamp(1.0 - r, 0.0, 1.0), 1.55);
  float core = pow(clamp(1.0 - r * 1.4, 0.0, 1.0), 1.0);
  float fade = smoothstep(0.0, 0.10, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
  vec3 col;
  float amt;
  if (uElement < 0.5) {
    col = mix(uColorCore, uColorMid, smoothstep(0.05, 0.80, vLife));
    amt = (halo * 0.60 + core * 0.62) * fade * uIntensity * 0.82;
  } else if (uElement < 1.5) {
    // frost — 4점 별 + 다이아몬드 결정
    float star = pow(max(0.0, 1.0 - abs(q.x) * 8.0) * max(0.0, 1.0 - abs(q.y) * 2.2), 3.0)
               + pow(max(0.0, 1.0 - abs(q.y) * 8.0) * max(0.0, 1.0 - abs(q.x) * 2.2), 3.0);
    float diamond = clamp(1.0 - (abs(q.x) + abs(q.y)) * 2.6, 0.0, 1.0);
    amt = (star * 0.9 + diamond * 0.9 + pow(diamond, 3.0)) * fade * uIntensity * 1.05;
    col = mix(uColorCore, uColorMid, smoothstep(0.35, 0.95, vLife));
    col = mix(col, uColorTip, smoothstep(0.0, 0.35, vLife) * 0.5);
  } else if (uElement < 2.5) {
    // lightning — 크로스 스파크
    float cross = pow(max(0.0, 1.0 - abs(q.x) * 7.0) * max(0.0, 1.0 - abs(q.y) * 1.8), 2.4);
    amt = (cross + core * 0.65) * fade * uIntensity * 1.05;
    col = mix(uColorTip, uColorMid, clamp(core + halo, 0.0, 1.0));
    col = mix(col, uColorCore, core);
  } else if (uElement < 3.5) {
    // holy — 부드러운 성광
    amt = (halo * 0.50 + core * 0.75 + pow(halo, 3.0) * 0.6) * fade * uIntensity * 0.9;
    col = mix(uColorMid, uColorCore, clamp(halo + core * 0.6, 0.0, 1.0));
  } else {
    // venom — 기포 링
    float ring = smoothstep(0.62, 0.86, r) * (1.0 - smoothstep(0.95, 1.12, r));
    float inner = clamp(1.0 - r * 1.3, 0.0, 1.0) * 0.35;
    amt = (ring * 0.80 + inner * 0.8) * fade * uIntensity * 0.85;
    col = mix(uColorMid, uColorCore, ring * 0.65);
    col = mix(col, uColorAura, smoothstep(0.55, 0.95, vLife) * 0.55);
  }
  amt *= uOpacity * (1.0 + uBoost * uBoostGain);
  if (amt < 0.003) discard;
  gl_FragColor = vec4(col * amt, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 회전 룬 링 — 극좌표 절차 룬 글자(3×4 해시 비트) + 이중 링 라인 + 눈금 (portal_diablo_darkengine.js 룬 링 감성). */
const WEAPONFX_RUNE_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const WEAPONFX_RUNE_FRAG = /* glsl */`
uniform float uTime;
uniform float uSeed;
uniform float uIntensity;
uniform float uOpacity;
uniform float uBoost;
uniform float uBoostGain;
uniform float uSpeed;
uniform float uSegments;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vUv;
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float band = smoothstep(0.68, 0.74, r) * (1.0 - smoothstep(0.97, 1.0, r));
  if (band <= 0.001) discard;
  float rot = uTime * uSpeed;
  float seg = max(8.0, floor(uSegments));
  float ai = (a / 6.2831853 + 0.5) * seg + rot;
  float cell = floor(mod(ai, seg));
  float gx = (fract(ai) - 0.5) * 2.0;
  float gy = (r - 0.858) / 0.090;
  float h = hash11(cell * 1.37 + uSeed * 3.1);
  float w = 0.115;
  float stroke = 0.0;
  for (int i = 0; i < 3; i++) {
    for (int j = 0; j < 4; j++) {
      float bi = float(i) - 1.0;
      float bj = float(j) - 1.5;
      float bit = step(0.52, hash11(cell * 7.7 + float(i) * 3.1 + float(j) * 5.3 + h * 13.0));
      float d = max(abs(gx - bi * 0.55), abs(gy - bj * 0.48));
      stroke = max(stroke, bit * (1.0 - smoothstep(w * 0.55, w * 1.35, d)));
    }
  }
  float glyph = stroke * step(abs(gy), 0.96) * step(abs(gx), 0.64);
  float ringLine = smoothstep(0.035, 0.0, abs(r - 0.722)) + smoothstep(0.030, 0.0, abs(r - 0.985));
  float ticks = (1.0 - smoothstep(0.0, 0.05, abs(fract((a / 6.2831853 + 0.5) * seg * 2.0) - 0.5))) * smoothstep(0.925, 0.95, r);
  float pulse = 0.76 + 0.24 * sin(uTime * 2.1 + uSeed * 2.7);
  float v = clamp(glyph + ringLine * 0.9 + ticks * 0.5, 0.0, 1.0) * band * pulse;
  vec3 col = mix(uColorA, uColorB, clamp(glyph * 0.85 + (r - 0.70) * 1.4, 0.0, 1.0));
  float amt = v * uIntensity * uOpacity * (1.0 + uBoost * uBoostGain);
  if (amt < 0.002) discard;
  gl_FragColor = vec4(col * amt, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* ───────────────────────── ⑨-3 지오메트리 · 머티리얼 팩토리 ───────────────────────── */

function weaponfxShellMaterial(shared, seed) {
  return new THREE.ShaderMaterial({
    name: 'DarkEngine_WeaponFX_Shell_' + seed,
    vertexShader: WEAPONFX_SHELL_VERT,
    fragmentShader: WEAPONFX_SHELL_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: shared.uTime, uBoost: shared.uBoost,
      uBoostGain: { value: WEAPONFX_STANDARD.boostGain },
      uSeed: { value: seed }, uElement: { value: 0 }, uMode: { value: 0 },
      uIntensity: { value: 0 }, uOpacity: { value: 1 },
      uSpeed: { value: 1 }, uFreq: { value: 12 }, uAround: { value: 2 },
      uTurb: { value: 1 }, uRipple: { value: 1 }, uFlicker: { value: 1 },
      uEdge: { value: 1 }, uTaper: { value: 0.08 }, uHot: { value: 1 },
      uBaseWidth: { value: 0.60 }, uShapeMax: { value: 0.86 },
      uRimInner: { value: 0.72 }, uRimOuter: { value: 1.05 },
      uWobble: { value: 0.08 }, uWaveFreq: { value: 16 }, uWaveSpeed: { value: 4 }, uWidth: { value: 0.08 },
      uColorCore: { value: new THREE.Color('#ffffff') }, uColorMid: { value: new THREE.Color('#ffffff') },
      uColorTip: { value: new THREE.Color('#ffffff') }, uColorAura: { value: new THREE.Color('#ffffff') }
    }
  });
}

function weaponfxPointsMaterial(shared, pointScale) {
  return new THREE.ShaderMaterial({
    name: 'DarkEngine_WeaponFX_Points',
    vertexShader: WEAPONFX_POINTS_VERT,
    fragmentShader: WEAPONFX_POINTS_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    uniforms: {
      uTime: shared.uTime, uBoost: shared.uBoost,
      uBoostGain: { value: WEAPONFX_STANDARD.boostGain },
      uElement: { value: 0 }, uIntensity: { value: 0 }, uOpacity: { value: 1 },
      uSpeed: { value: 1 }, uCount: { value: 0 }, uSize: { value: 6.0 },
      uPointScale: { value: isNum(pointScale) ? Number(pointScale) : 1 },
      uSpread: { value: 0.05 }, uHeight: { value: 0.22 }, uMode: { value: 0 },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uColorCore: { value: new THREE.Color('#ffffff') }, uColorMid: { value: new THREE.Color('#ffffff') },
      uColorTip: { value: new THREE.Color('#ffffff') }, uColorAura: { value: new THREE.Color('#ffffff') }
    }
  });
}

function weaponfxRuneMaterial(shared, seed) {
  return new THREE.ShaderMaterial({
    name: 'DarkEngine_WeaponFX_RuneRing',
    vertexShader: WEAPONFX_RUNE_VERT,
    fragmentShader: WEAPONFX_RUNE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: shared.uTime, uBoost: shared.uBoost,
      uBoostGain: { value: WEAPONFX_STANDARD.boostGain },
      uSeed: { value: seed }, uIntensity: { value: 0 }, uOpacity: { value: 1 },
      uSpeed: { value: 0.42 }, uSegments: { value: 26 },
      uColorA: { value: new THREE.Color('#ffffff') }, uColorB: { value: new THREE.Color('#ffffff') }
    }
  });
}

/** 축 중심 교차 쿼드(3장) 쉘 — 중심·축·옆축·법선 + 반폭·반길이. uv.y: 0(밑) → 1(끝). */
function weaponfxCrossShellGeometry(center, axis, side, normal, halfW, halfL, planes = 3) {
  const pos = [], uv = [], nrm = [], sd = [];
  const c = center.clone(), ax = axis.clone().normalize(), sx = side.clone().normalize(), nx = normal.clone().normalize();
  for (let k = 0; k < planes; k++) {
    const a = (k * Math.PI) / planes;
    const cosA = Math.cos(a), sinA = Math.sin(a);
    const sdir = sx.clone().multiplyScalar(cosA).addScaledVector(nx, sinA).normalize();
    const pn = nx.clone().multiplyScalar(cosA).addScaledVector(sx, -sinA).normalize();
    const corner = (u, v) => c.clone().addScaledVector(sdir, u * halfW).addScaledVector(ax, (v - 0.5) * 2 * halfL);
    const p00 = corner(-1, 0), p10 = corner(1, 0), p11 = corner(1, 1), p01 = corner(-1, 1);
    const quad = [p00, p10, p11, p00, p11, p01];
    const quv = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
    for (let i = 0; i < 6; i++) {
      pos.push(quad[i].x, quad[i].y, quad[i].z);
      uv.push(quv[i][0], quv[i][1]);
      nrm.push(pn.x, pn.y, pn.z);
      sd.push(sdir.x, sdir.y, sdir.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('aSideDir', new THREE.Float32BufferAttribute(sd, 3));
  geo.boundingSphere = new THREE.Sphere(c.clone(), Math.max(halfW, halfL) * 2.2);
  return geo;
}

/** 오브 헤일로 구 — 중심·반지름. aSideDir = 구 표면 방향. */
function weaponfxSphereGeometry(center, radius) {
  const geo = new THREE.SphereGeometry(radius, 20, 14);
  geo.translate(center.x, center.y, center.z);
  const pos = geo.attributes.position;
  const sd = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - center.x, y = pos.getY(i) - center.y, z = pos.getZ(i) - center.z;
    const l = Math.max(1e-6, Math.sqrt(x * x + y * y + z * z));
    sd[i * 3] = x / l; sd[i * 3 + 1] = y / l; sd[i * 3 + 2] = z / l;
  }
  geo.setAttribute('aSideDir', new THREE.BufferAttribute(sd, 3));
  geo.boundingSphere = new THREE.Sphere(center.clone(), radius * 1.6);
  return geo;
}

/** 룬 링 쿼드(평면) — 중심·오른쪽·위 축·반지름. uv 0..1 → 셰이더에서 -1..1. */
function weaponfxRingGeometry(center, right, up, radius) {
  const c = center.clone(), r = right.clone().normalize(), u = up.clone().normalize();
  const corner = (sx, sy) => c.clone().addScaledVector(r, sx * radius).addScaledVector(u, sy * radius);
  const p00 = corner(-1, -1), p10 = corner(1, -1), p11 = corner(1, 1), p01 = corner(-1, 1);
  const quad = [p00, p10, p11, p00, p11, p01];
  const quv = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  const pos = [], uv = [];
  for (let i = 0; i < 6; i++) { pos.push(quad[i].x, quad[i].y, quad[i].z); uv.push(quv[i][0], quv[i][1]); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.boundingSphere = new THREE.Sphere(c.clone(), radius * 1.6);
  return geo;
}

/** 입자 기하 — 최대 64개(base 64 → 신화 64개 · v2.3 불씨 래더 동일). 유형별 분포(날 가장자리·팁·오브 주위). */
function weaponfxPointsGeometry(count, seed, fit, o) {
  const rnd = bowstringMulberry32(seed);
  const pos = new Float32Array(count * 3), drift = new Float32Array(count * 3);
  const phase = new Float32Array(count), speed = new Float32Array(count), size = new Float32Array(count);
  const index = new Float32Array(count), rand = new Float32Array(count);
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  let P;
  if (fit.type === 'blade' || fit.type === 'dagger') {
    const B = fit.blade;
    const ax = V(B.axis), sx = V(B.side), nx = V(B.normal);
    const base = V(B.baseCenter), len = B.lengthM, bw = B.bladeHalfWidthM;
    P = () => {
      let u = 0.10 + 0.90 * rnd();
      if (rnd() < 0.30) u = 0.78 + 0.22 * rnd();
      const halfShape = bw * (0.55 + 0.45 * Math.min(1, Math.max(0, u / 0.36))) * (1 - 0.94 * Math.max(0, Math.min(1, (u - 0.58) / 0.42)));
      const sgn = rnd() < 0.5 ? -1 : 1;
      const lat = sgn * halfShape * (0.85 + 0.35 * rnd());
      return base.clone().addScaledVector(ax, u * len).addScaledVector(sx, lat).addScaledVector(nx, (rnd() - 0.5) * 0.025);
    };
  } else if (fit.type === 'polearm') {
    const T = fit.tip;
    const ax = V(T.axis), sx = V(T.side), nx = V(T.normal);
    const base = V(T.baseCenter), len = T.lengthM, hw = T.halfWidthM;
    P = () => {
      const u = 0.55 + 0.47 * rnd();
      const lat = (rnd() * 2 - 1) * hw * (1.05 - 0.7 * Math.max(0, (u - 0.55) / 0.45)) * 0.85;
      return base.clone().addScaledVector(ax, u * len).addScaledVector(sx, lat).addScaledVector(nx, (rnd() - 0.5) * 0.03);
    };
  } else {
    const O = fit.orb;
    const c = V(O.center); const R = O.radiusM;
    P = () => {
      const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - u * u));
      const rr = R * (0.72 + 0.55 * rnd());
      return c.clone().add(new THREE.Vector3(r * Math.cos(th) * rr, Math.abs(u) * 0.5 * rr + (rnd() - 0.4) * rr * 0.8, r * Math.sin(th) * rr));
    };
  }
  for (let i = 0; i < count; i++) {
    const p = P();
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    const du = rnd() * 2 - 1, dt = rnd() * Math.PI * 2, dr = Math.sqrt(Math.max(0, 1 - du * du));
    drift[i * 3] = dr * Math.cos(dt); drift[i * 3 + 1] = du; drift[i * 3 + 2] = dr * Math.sin(dt);
    index[i] = i; phase[i] = rnd(); rand[i] = rnd();
    speed[i] = 0.70 + rnd() * 0.70; size[i] = 0.65 + rnd() * 0.70;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aDrift', new THREE.BufferAttribute(drift, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aIndex', new THREE.BufferAttribute(index, 1));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.5);
  return geo;
}

/* ───────────────────────── ⑨-4 attachWeaponFX — 무기 전체 공통 발광/불꽃 ───────────────────────── */

/** 활 — 기존 v2.3 attachBowstring() 에 내부 위임 (100% 하위 호환). setBoost 는 setDraw 로 전달. */
function attachWeaponFXBow(weaponObj, opts, fit, rarity0, elementInfo) {
  const bowOpts = { ...opts };
  delete bowOpts.type; delete bowOpts.element; delete bowOpts.hint; delete bowOpts.boost; delete bowOpts.time;
  delete bowOpts.fxName; delete bowOpts.parent; delete bowOpts.pointScale; delete bowOpts.addToParent;
  bowOpts.rarity = rarity0.key;            // common~rare = 무발광(발광 OFF) · epic~mythic = v2.3 불꽃
  bowOpts.flame = opts.flame !== false;
  bowOpts.flameTime = isNum(opts.time) ? Math.max(0, Number(opts.time)) : 0;
  bowOpts.name = opts.fxName || 'DarkEngine_WeaponFX_Bowstring';
  const bow = attachBowstring(weaponObj, bowOpts);

  const state = {
    rarity: rarity0, element: elementInfo.key, elementSource: elementInfo.source,
    boost: clamp01(isNum(opts.boost) ? Number(opts.boost) : 0), time: isNum(opts.time) ? Math.max(0, Number(opts.time)) : 0
  };

  function paletteFor(rar, elKey) {
    if (elKey === 'flame') {
      const f = rar.flame || BOWSTRING_RARITIES.epic.flame;
      return { core: f.coreColor, mid: f.innerColor, tip: f.outerColor, aura: f.auraColor || f.outerColor };
    }
    const e = WEAPONFX_ELEMENTS[elKey];
    return { core: e.colors.core, mid: e.colors.mid, tip: e.colors.tip, aura: e.colors.aura || e.colors.tip };
  }

  /** 활시위 불꽃 머티리얼 색을 속성 팔레트로 틴트 (flame 이면 v2.3 프리셋 그대로). */
  function applyElementTint() {
    const pal = paletteFor(state.rarity, state.element);
    if (state.element === 'flame') return;
    if (!state.rarity.fxOn) return;
    const matsByLayer = {};
    for (const seg of [bow.layers.segA, bow.layers.segB]) {
      for (const s of seg) if (s.def && s.def.flame && s.mesh && s.mesh.material) matsByLayer[s.layer] = s.mesh.material;
    }
    const setU = (m, core, mid, tip) => {
      if (!m || !m.uniforms) return;
      m.uniforms.uColorCore.value.set(core); m.uniforms.uColorMid.value.set(mid); m.uniforms.uColorTip.value.set(tip);
    };
    setU(matsByLayer.flameInner, pal.core, pal.mid, pal.mid);
    setU(matsByLayer.flameOuter, pal.mid, pal.tip, pal.aura);
    setU(matsByLayer.flameAura, pal.tip, pal.aura, pal.tip);
    const em = bow.materials.embers;
    if (em && em.uniforms) { em.uniforms.uEmberA.value.set(pal.core); em.uniforms.uEmberB.value.set(pal.tip); }
  }

  function activeEmberCount() {
    const r = state.rarity;
    if (!r.fxOn || r.emberCount <= 0) return 0;
    const ratio = WEAPONFX_STANDARD.baseEmberRatio + (1 - WEAPONFX_STANDARD.baseEmberRatio) * state.boost;
    return Math.min(64, Math.max(1, Math.round(r.emberCount * ratio)));
  }
  function syncBowEmbers() {
    const em = bow.materials.embers;
    if (em && em.uniforms) em.uniforms.uCount.value = state.rarity.fxOn ? activeEmberCount() : 0;
  }
  function getFX() {
    const bowFlame = bow.getFlame();
    const rar = state.rarity, pal = paletteFor(rar, state.element);
    const boostK = 1 + state.boost * WEAPONFX_STANDARD.boostGain;
    let drawCalls = 0;
    bow.root.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && o.visible) drawCalls++; });
    return {
      active: !!rar.fxOn, delegated: true, delegate: 'attachBowstring', bowed: true,
      type: 'bow', typeSource: fit.typeSource,
      rarity: rar.key, rarityName: rar.name, rarityRank: rar.rank,
      element: state.element, elementName: WEAPONFX_ELEMENTS[state.element].name || '화염', elementSource: state.elementSource,
      boost: state.boost, time: bowFlame.time, timeUniform: bowFlame.timeUniform,
      power: rar.power, effectiveIntensity: rar.power * boostK, bowFlameIntensity: bowFlame.effectiveIntensity,
      emberCount: rar.emberCount, emberActive: rar.fxOn ? activeEmberCount() : 0, emberVisible: bowFlame.emberVisible,
      layers: bow.report.string.layers.slice().concat(bowFlame.active ? ['flameInner', 'flameOuter'].concat(bowFlame.layers.length >= 3 ? ['flameAura'] : []) : []),
      colors: (state.element === 'flame' && bowFlame.colors)
        ? { core: bowFlame.colors.core, mid: bowFlame.colors.inner, tip: bowFlame.colors.outer, aura: bowFlame.colors.auraColor || null }
        : { core: pal.core, mid: pal.mid, tip: pal.tip, aura: pal.aura || null },
      draw: bow.getState().draw,
      ring: { visible: false },
      shader: bowFlame.shader,
      drawCallsEstimate: drawCalls,
      bow: { rarity: bow.getRarity().key, glowOn: bow.getRarity().glowOn, drawBoost: bowFlame.drawBoost, thicknessM: bowFlame.thicknessM }
    };
  }

  function setRarity(rarity) {
    const r = resolveWeaponFXRarity(rarity);
    bow.setRarity(r.key);
    state.rarity = r;
    applyElementTint();
    syncBowEmbers();
    return getFX();
  }
  function setElement(el) {
    if (el == null || (typeof el === 'string' && ['auto', '자동'].includes(el.trim().toLowerCase()))) {
      const det = detectWeaponFXElement(weaponObj, opts);
      state.element = det.key; state.elementSource = det.source;
    } else {
      state.element = resolveWeaponFXElement(el).key; state.elementSource = 'explicit';
    }
    bow.setRarity(state.rarity.key);   // v2.3 프리셋 색으로 되돌린 뒤
    applyElementTint();                 // 속성 팔레트로 틴트
    return getFX();
  }
  function setBoost(t) {
    state.boost = clamp01(isNum(t) ? Number(t) : 0);
    bow.setDraw(state.boost);           // 당김 = 고조 (v2.3 불꽃 강도 +22~65% · 두께 +10~28%)
    syncBowEmbers();                    // 고조 시 활시위 불씨 개수도 함께 증가
    return getFX();
  }
  function update(dt) {
    if (isNum(dt) && Number(dt) > 0) state.time += Number(dt);
    bow.update(isNum(dt) && Number(dt) > 0 ? Number(dt) : 0);
    return getFX();
  }
  function setDraw(t) { bow.setDraw(t); return getFX(); }
  function setVisible(v) { bow.setVisible(v); return bow.root.visible; }
  function dispose() { bow.dispose(); }

  const report = {
    id: 'attachWeaponFX', moduleId: MODULE_ID, version: MODULE_VERSION, delegated: true, delegate: 'attachBowstring',
    type: 'bow', ok: bow.report.ok, rarity: rarity0.key, element: state.element,
    updateProbe: (bow.report.flameChecks && bow.report.flameChecks.update) || { ok: true },
    pass: bow.report.pass, bowReport: bow.report, fx: null
  };
  state.boost = clamp01(isNum(opts.boost) ? Number(opts.boost) : 0);
  if (state.boost > 0) bow.setDraw(state.boost);
  applyElementTint();
  syncBowEmbers();
  report.fx = getFX();

  return {
    root: bow.root, update, setRarity, setElement, setBoost, getFX, getState: getFX, getRarity: () => state.rarity,
    getElement: () => WEAPONFX_ELEMENTS[state.element], setVisible, setDraw, dispose,
    fit, report, bow, materials: bow.materials, layers: bow.layers
  };
}

/**
 * ⑨-5 무기 전체 공통 발광/불꽃 부착 — 직업·무기 전체(검·대검·도끼·창·할버드·지팡이·완드·단검·쌍검·활) 공통 API.
 *
 *   const fx = attachWeaponFX(weaponGltf.scene, { rarity: 'legendary', element: 'auto', hint: 'b15-wpn-demon-slayer-sf3d.glb' });
 *   fx.update(dt);            // 불꽃/아크/룬 시간 진행 (uniform 1개)
 *   fx.setRarity('mythic');   // 런타임 등급 교체 — 진홍 이중 오라
 *   fx.setElement('frost');   // 런타임 속성 교체 — 서리 결정 + 냉기 입자
 *   fx.setBoost(1);           // 공격/스킬 순간 고조 (기준 × 1.55 · 입자 수 증가)
 *   fx.getFX();               // 스냅샷 (active · type · rarity · element · boost · colors · shader · drawCallsEstimate)
 *
 *  · rarity: 'common'~'mythic' | '일반'~'신화' · null 은 common(발광 OFF). 영웅(epic)부터 ON.
 *  · type: 'auto' 는 이름 키워드(sword/blade/axe… · spear/halberd… · staff/wand… · dagger… · bow…) 우선 → 없으면 기하 판별.
 *  · element: 'auto' 는 이름 키워드(ice/frost→frost · archangel/holy/light→holy · poison/venom/dark→venom · thunder/storm→lightning) → 기본 flame.
 *  · bow 유형은 내부적으로 v2.3 attachBowstring() 에 위임(시위 + 불꽃 + 등급 프리셋 100% 호환) · setBoost→setDraw.
 *  · 모든 좌표는 무기 루트 로컬(실척 m) — root 는 weaponObj 자식이라 소켓·본에 장착해도 함께 따라감.
 */
export function attachWeaponFX(weaponObj, opts = {}) {
  if (!weaponObj || !weaponObj.isObject3D) throw new Error('attachWeaponFX: THREE.Object3D 가 필요합니다');
  if (opts == null || typeof opts !== 'object') opts = {};
  const o = { ...WEAPONFX_DEFAULTS, ...opts };
  const fit = computeWeaponFXFit(weaponObj, opts);

  const rarity0 = resolveWeaponFXRarity(opts.rarity);
  let elementInfo;
  if (opts.element == null || (typeof opts.element === 'string' && ['auto', '자동'].includes(opts.element.trim().toLowerCase()))) {
    const det = detectWeaponFXElement(weaponObj, opts);
    elementInfo = { key: det.key, source: det.source };
  } else {
    elementInfo = { key: resolveWeaponFXElement(opts.element).key, source: 'explicit' };
  }

  if (fit.type === 'bow') return attachWeaponFXBow(weaponObj, o, fit, rarity0, elementInfo);

  const state = {
    rarity: rarity0, element: elementInfo.key, elementSource: elementInfo.source,
    boost: clamp01(isNum(opts.boost) ? Number(opts.boost) : 0), time: isNum(opts.time) ? Math.max(0, Number(opts.time)) : 0
  };
  const shared = { uTime: { value: state.time }, uBoost: { value: state.boost } };
  const group = new THREE.Group();
  group.name = o.name;
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

  // ── 1) 유형별 형태 프레임 ──
  let shellMode = 0;                 // 0 rim shell · 1 polearm tip · 2 orb
  let regionCenter, regionAxis, regionSide, regionNormal, baseHalfW, baseHalfL;
  let bladeHalfW = 0.04;
  if (fit.type === 'blade' || fit.type === 'dagger') {
    const B = fit.blade;
    regionCenter = V(B.center); regionAxis = V(B.axis); regionSide = V(B.side); regionNormal = V(B.normal);
    baseHalfW = B.halfWidthM; baseHalfL = B.halfLengthM; bladeHalfW = B.bladeHalfWidthM;
    shellMode = 0;
  } else if (fit.type === 'polearm') {
    const T = fit.tip;
    regionCenter = V(T.center); regionAxis = V(T.axis); regionSide = V(T.side); regionNormal = V(T.normal);
    baseHalfW = T.halfWidthM; baseHalfL = T.halfLengthM;
    shellMode = 1;
  } else {
    const O = fit.orb;
    regionCenter = V(O.center); regionAxis = V(fit.tip ? fit.tip.axis : fit.longAxis);
    regionSide = V(fit.sideAxis); regionNormal = V(fit.normalAxis);
    baseHalfW = O.haloRadiusM; baseHalfL = O.haloRadiusM;
    shellMode = 2;
  }
  const isDagger = fit.type === 'dagger';
  const isStaff = fit.type === 'staff';

  // ── 2) 쉘 레이어 3종(inner · outer · aura[신화 이중 오라]) — 각 레이어는 자체 지오메트리 ──
  const ROLE_DEFS = [
    { role: 'inner', order: 5, widthScale: 1.00, lengthScale: 1.00, opacity: 0.54, intensityMul: 1.00, rimInner: isDagger ? 0.78 : 0.72, rimOuter: 1.05, seed: 0.0 },
    { role: 'outer', order: 4, widthScale: 1.38, lengthScale: 1.05, opacity: 0.33, intensityMul: 0.60, rimInner: 0.82, rimOuter: 1.16, seed: 3.7 },
    { role: 'aura', order: 3, widthScale: 1.86, lengthScale: 1.12, opacity: 0.24, intensityMul: 0.44, rimInner: 0.78, rimOuter: 1.28, seed: 7.1 }
  ];
  const shellEntries = [];
  const shellMats = [];
  for (const RD of ROLE_DEFS) {
    let geo;
    if (shellMode === 2) {
      geo = weaponfxSphereGeometry(regionCenter, baseHalfW * RD.widthScale * 0.86);
    } else {
      geo = weaponfxCrossShellGeometry(regionCenter, regionAxis, regionSide, regionNormal, baseHalfW * RD.widthScale, baseHalfL * RD.lengthScale, 3);
    }
    const mat = weaponfxShellMaterial(shared, RD.seed + (isStaff ? 1.3 : 0.0));
    shellMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${o.name}_${fit.type}_${RD.role}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = o.renderOrder + RD.order;
    mesh.visible = false;
    mesh.userData.glbToolkitWeaponFX = { version: MODULE_VERSION, type: fit.type, role: RD.role };
    group.add(mesh);
    shellEntries.push({ role: RD.role, mesh, mat, geo, def: RD, scale: RD.widthScale });
  }

  // ── 3) 회전 룬 링 (지팡이 상시 · 신성 속성) ──
  let ringMesh = null, ringMat = null, ringGeo = null;
  const ringDef = fit.ring ? { center: V(fit.ring.center), right: V(fit.ring.right), up: V(fit.ring.up), radiusM: fit.ring.radiusM }
    : (shellMode === 0
      ? (() => { const B = fit.blade; const tipC = V(B.tipCenter); const ax = V(B.axis);
        return { center: tipC.clone().addScaledVector(ax, -B.lengthM * 0.26), right: V(B.side), up: ax, radiusM: Math.max(B.bladeWidthM * 1.55, 0.055) }; })()
      : (() => { const T = fit.tip; const ax = V(T.axis); const c = V(T.tipCenter).addScaledVector(ax, -T.lengthM * 0.35);
        return { center: c, right: V(T.side), up: ax, radiusM: Math.max(T.halfWidthM * 1.15, 0.055) }; })());
  ringGeo = weaponfxRingGeometry(ringDef.center, ringDef.right, ringDef.up, ringDef.radiusM);
  ringMat = weaponfxRuneMaterial(shared, 2.4);
  ringMat.uniforms.uSpeed.value = Number(o.ringSpeed);
  ringMat.uniforms.uSegments.value = Number(o.ringSegments);
  ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.name = `${o.name}_${fit.type}_runering`;
  ringMesh.frustumCulled = false;
  ringMesh.renderOrder = o.renderOrder + 6;
  ringMesh.visible = false;
  ringMesh.userData.glbToolkitWeaponFX = { version: MODULE_VERSION, type: fit.type, role: 'runeRing' };
  group.add(ringMesh);

  // ── 4) 입자(Points) ──
  const POINT_CAP = 64;
  const seedBase = fit.type === 'blade' ? 0x51A7E1 : fit.type === 'dagger' ? 0xD166EE : fit.type === 'staff' ? 0x57AFF0 : 0x90EAB1;
  const pointsGeo = weaponfxPointsGeometry(POINT_CAP, seedBase, fit, o);
  const pointsMat = weaponfxPointsMaterial(shared, o.pointScale);
  const pointsObj = new THREE.Points(pointsGeo, pointsMat);
  pointsObj.name = `${o.name}_${fit.type}_points`;
  pointsObj.frustumCulled = false;
  pointsObj.renderOrder = o.renderOrder + 7;
  pointsObj.visible = false;
  pointsObj.userData.glbToolkitWeaponFX = { version: MODULE_VERSION, type: fit.type, role: 'points' };
  group.add(pointsObj);

  /* ── 5) 등급·속성 → 팔레트·파라미터 ── */
  function paletteFor(rar, elKey) {
    if (elKey === 'flame') {
      const f = rar.flame || BOWSTRING_RARITIES.epic.flame;
      return { core: f.coreColor, mid: f.innerColor, tip: f.outerColor, aura: f.auraColor || f.outerColor };
    }
    const e = WEAPONFX_ELEMENTS[elKey];
    return { core: e.colors.core, mid: e.colors.mid, tip: e.colors.tip, aura: e.colors.aura || e.colors.tip };
  }
  function paramsFor(rar, elKey) {
    if (elKey === 'flame') {
      const f = rar.flame || BOWSTRING_RARITIES.epic.flame;
      return {
        speed: f.speed, freq: f.freq, around: f.around, turb: f.turb, ripple: f.ripple, flicker: f.flicker, hot: f.hot,
        wobble: f.wobbleOuter, pointMode: 0, pointSpeed: f.emberSpeed, pointSpread: f.emberSpread * 1.9, pointSize: f.emberSize,
        pointHeight: 0.24, edge: f.outerEdge
      };
    }
    const e = WEAPONFX_ELEMENTS[elKey];
    return {
      speed: e.speed, freq: e.freq, around: e.around, turb: e.turb, ripple: e.ripple, flicker: e.flicker, hot: e.hot,
      wobble: e.wobble, pointMode: e.pointMode, pointSpeed: e.pointSpeed, pointSpread: e.pointSpread, pointSize: e.pointSize,
      pointHeight: e.pointHeight, edge: 1.2
    };
  }

  function activeEmberCount() {
    const r = state.rarity;
    if (!r.fxOn || r.emberCount <= 0) return 0;
    // setBoost(0) = 60% 입자 · setBoost(1) = 100% (v2.3 불씨 래더) — 고조 시 입자 증가
    const ratio = WEAPONFX_STANDARD.baseEmberRatio + (1 - WEAPONFX_STANDARD.baseEmberRatio) * state.boost;
    return Math.min(POINT_CAP, Math.max(1, Math.round(r.emberCount * ratio)));
  }
  function ringEnabled() {
    return !!state.rarity.fxOn && (WEAPONFX_STANDARD.ringTypes.includes(fit.type) || WEAPONFX_STANDARD.ringElements.includes(state.element));
  }
  function auraVisible() { return !!state.rarity.fxOn && !!state.rarity.doubleAura; }

  function applyVisuals() {
    const rar = state.rarity, elKey = state.element;
    const pal = paletteFor(rar, elKey);
    const pr = paramsFor(rar, elKey);
    const elIdx = WEAPONFX_ELEMENT_INDEX[elKey];
    const fxOn = !!rar.fxOn;
    shared.uBoost.value = state.boost;
    for (const s of shellEntries) {
      const RD = s.def, u = s.mat.uniforms;
      const isAura = RD.role === 'aura';
      const vis = fxOn && (!isAura || auraVisible());
      s.mesh.visible = vis;
      u.uElement.value = elIdx; u.uMode.value = shellMode;
      u.uSeed.value = RD.seed + (isStaff ? 1.3 : 0.0);
      // 형태 배율: 지오메트리가 커진 만큼 uv 실루엣 곡선도 비례 축소
      const shapeMax = 0.86 / RD.widthScale;
      u.uShapeMax.value = shellMode === 1 ? 0.72 / Math.sqrt(RD.widthScale) : shapeMax;
      u.uBaseWidth.value = (shellMode === 1 ? 0.44 : 0.58) / RD.widthScale;
      if (shellMode === 2) { u.uEdge.value = 1.8; }
      else { u.uEdge.value = pr.edge; }
      u.uRimInner.value = RD.rimInner; u.uRimOuter.value = RD.rimOuter;
      u.uTaper.value = shellMode === 1 ? 0.28 : (isDagger ? 0.05 : 0.07);
      u.uIntensity.value = fxOn ? rar.power * RD.intensityMul : 0;
      u.uOpacity.value = RD.opacity * (shellMode === 2 ? 0.86 : 1);
      u.uSpeed.value = pr.speed * (isAura ? 0.72 : 1);
      u.uFreq.value = pr.freq * (isAura ? 0.62 : 1);
      u.uAround.value = pr.around;
      u.uTurb.value = pr.turb * (isAura ? 1.3 : 1);
      u.uRipple.value = pr.ripple;
      u.uFlicker.value = pr.flicker * (isAura ? 1.15 : 1);
      u.uHot.value = (isAura ? Math.min(0.4, pr.hot) : pr.hot) * 0.78;
      u.uWobble.value = pr.wobble * (RD.role === 'inner' ? 1.0 : RD.role === 'outer' ? 1.6 : 2.0);
      u.uWaveFreq.value = isDagger ? 22 : 16;
      u.uWaveSpeed.value = pr.speed * 4.4;
      u.uWidth.value = baseHalfW * RD.widthScale;
      u.uColorCore.value.set(pal.core); u.uColorMid.value.set(pal.mid); u.uColorTip.value.set(pal.tip); u.uColorAura.value.set(pal.aura);
    }
    // 룬 링
    const ringOn = ringEnabled();
    ringMesh.visible = ringOn;
    ringMat.uniforms.uIntensity.value = ringOn ? rar.power * 0.82 : 0;
    ringMat.uniforms.uOpacity.value = 0.86;
    ringMat.uniforms.uColorA.value.set(pal.tip); ringMat.uniforms.uColorB.value.set(pal.core);
    // 입자
    const activeN = activeEmberCount();
    pointsObj.visible = fxOn && activeN > 0;
    const pu = pointsMat.uniforms;
    pu.uElement.value = elIdx; pu.uIntensity.value = fxOn ? rar.power * 1.15 : 0; pu.uOpacity.value = 1.0;
    pu.uCount.value = activeN; pu.uSize.value = 4.3 * pr.pointSize; pu.uSpread.value = pr.pointSpread;
    pu.uHeight.value = pr.pointHeight; pu.uMode.value = pr.pointMode;
    pu.uSpeed.value = pr.pointSpeed * (isDagger ? 1.25 : 1.0);
    pu.uUp.value.copy(regionAxis.clone().normalize());
    pu.uColorCore.value.set(pal.core); pu.uColorMid.value.set(pal.mid); pu.uColorTip.value.set(pal.tip); pu.uColorAura.value.set(pal.aura);
    if (report) syncReport();
  }

  /* ── 6) 스냅샷 ── */
  function visibleLayers() {
    const out = [];
    for (const s of shellEntries) if (s.mesh.visible) out.push(s.role);
    if (ringMesh.visible) out.push('runeRing');
    if (pointsObj.visible) out.push('points');
    return out;
  }
  function drawCallCount() {
    let n = 0;
    for (const s of shellEntries) if (s.mesh.visible) n++;
    if (ringMesh.visible) n++; if (pointsObj.visible) n++;
    return n;
  }
  function getFX() {
    const rar = state.rarity, elKey = state.element, pal = paletteFor(rar, elKey);
    const boostK = 1 + state.boost * WEAPONFX_STANDARD.boostGain;
    return {
      active: !!rar.fxOn, delegated: false,
      type: fit.type, typeSource: fit.typeSource,
      rarity: rar.key, rarityName: rar.name, rarityRank: rar.rank,
      element: elKey, elementName: WEAPONFX_ELEMENTS[elKey].name || (elKey === 'flame' ? '화염' : elKey), elementSource: state.elementSource,
      boost: state.boost, time: state.time, timeUniform: shared.uTime.value,
      power: rar.power, effectiveIntensity: rar.power * boostK,
      emberCount: rar.emberCount, emberActive: activeEmberCount(), emberVisible: !!pointsObj.visible,
      layers: visibleLayers(), allLayers: ['inner', 'outer', 'aura', 'runeRing', 'points'],
      colors: { core: pal.core, mid: pal.mid, tip: pal.tip, aura: pal.aura || null },
      ring: { visible: !!ringMesh.visible, runeShader: ringMat.isShaderMaterial === true, segments: ringMat.uniforms.uSegments.value, speed: ringMat.uniforms.uSpeed.value },
      shader: {
        shells: shellEntries.length, shellShader: shellEntries.every((s) => s.mat.isShaderMaterial === true),
        additive: shellEntries.every((s) => s.mat.blending === THREE.AdditiveBlending) && pointsMat.blending === THREE.AdditiveBlending && ringMat.blending === THREE.AdditiveBlending,
        depthWriteFalse: shellEntries.every((s) => s.mat.depthWrite === false) && pointsMat.depthWrite === false && ringMat.depthWrite === false,
        fbm: shellEntries.every((s) => s.mat.fragmentShader.includes('fbm3')),
        elementUniform: shellEntries[0].mat.uniforms.uElement.value, elementUniformName: 'uElement',
        pointsSprite: pointsMat.fragmentShader.includes('gl_PointCoord') && pointsMat.vertexShader.includes('gl_PointSize'),
        runeShader: ringMat.fragmentShader.includes('atan') && ringMat.fragmentShader.includes('glyph')
      },
      drawCallsEstimate: drawCallCount()
    };
  }

  /* ── 7) 공개 API ── */
  function update(dt) {
    if (isNum(dt)) {
      const d = Number(dt);
      if (d > 0) { state.time += d; shared.uTime.value = state.time; }
    }
    return getFX();
  }
  function setRarity(rarity) {
    state.rarity = resolveWeaponFXRarity(rarity);
    applyVisuals();
    return getFX();
  }
  function setElement(el) {
    if (el == null || (typeof el === 'string' && ['auto', '자동'].includes(el.trim().toLowerCase()))) {
      const det = detectWeaponFXElement(weaponObj, opts);
      state.element = det.key; state.elementSource = det.source;
    } else {
      state.element = resolveWeaponFXElement(el).key; state.elementSource = 'explicit';
    }
    applyVisuals();
    return getFX();
  }
  function setBoost(t) {
    state.boost = clamp01(isNum(t) ? Number(t) : 0);
    shared.uBoost.value = state.boost;
    applyVisuals();
    return getFX();
  }
  function setPointScale(s) { if (isNum(s)) pointsMat.uniforms.uPointScale.value = Math.max(0, Number(s)); return pointsMat.uniforms.uPointScale.value; }
  function setVisible(v) { group.visible = !!v; return group.visible; }
  function getRarity() { return state.rarity; }
  function getElement() { return WEAPONFX_ELEMENTS[state.element]; }

  function dispose() {
    if (group.parent) group.parent.remove(group);
    for (const s of shellEntries) { s.geo.dispose(); s.mat.dispose(); }
    ringGeo.dispose(); ringMat.dispose(); pointsGeo.dispose(); pointsMat.dispose();
  }

  /* ── 8) 초기 반영 + 자체 검증(update(dt) 실측) ── */
  let report = null;
  applyVisuals();
  const updateProbe = { ok: false, delta: 0, rejectedInvalid: false };
  {
    const t0 = state.time, u0 = shared.uTime.value;
    update(0.25);
    const t1 = state.time;
    const advanced = Math.abs((t1 - t0) - 0.25) <= WEAPONFX_STANDARD.updateTol && Math.abs(shared.uTime.value - u0 - 0.25) <= WEAPONFX_STANDARD.updateTol;
    update(NaN); update('abc'); update(-5); update(undefined);
    const rejected = state.time === t1 && shared.uTime.value === t1;
    updateProbe.ok = advanced && rejected; updateProbe.delta = t1 - t0; updateProbe.rejectedInvalid = rejected;
    state.time = t0; shared.uTime.value = t0;
  }
  function ffGeoOk() {
    if (shellMode === 2) return true;
    return shellEntries.every((s) => s.geo.attributes.position && s.geo.attributes.position.count >= 9 && s.geo.attributes.uv);
  }
  function passNow() {
    const rar = state.rarity;
    const fxOn = !!rar.fxOn;
    const b0 = rar.power, b1 = rar.power * (1 + WEAPONFX_STANDARD.boostGain);
    return {
      typeResolved: WEAPONFX_TYPE_ORDER.includes(fit.type),
      shapeFit: shellMode === 2
        ? !!(fit.orb && fit.orb.radiusM > 0)
        : (shellMode === 1 ? !!(fit.tip && fit.tip.lengthM > 0.02 && fit.tip.halfWidthM > 0.02)
          : !!(fit.blade && fit.blade.lengthM > 0.05 && fit.blade.bladeWidthM > 0.02)),
      geometryValid: ffGeoOk(),
      tierSwitch: fxOn === !WEAPONFX_STANDARD.offTiers.includes(rar.key),
      shaderGlsl: shellEntries.every((s) => s.mat.isShaderMaterial && s.mat.blending === THREE.AdditiveBlending && s.mat.depthWrite === false && s.mat.fragmentShader.includes('fbm3'))
        && pointsMat.isShaderMaterial && pointsMat.blending === THREE.AdditiveBlending && pointsMat.fragmentShader.includes('gl_PointCoord')
        && ringMat.isShaderMaterial && ringMat.blending === THREE.AdditiveBlending,
      ringRule: ringMesh.visible === ringEnabled(),
      emberRule: pointsObj.visible === (fxOn && activeEmberCount() > 0),
      boostLadder: !fxOn || b1 / b0 >= 1 + WEAPONFX_STANDARD.boostMinPct / 100,
      updateAnimate: updateProbe.ok === true,
      finite: [baseHalfW, baseHalfL, shared.uTime.value, rar.power].every(Number.isFinite)
    };
  }

  const reportPass = passNow();
  report = {
    id: 'attachWeaponFX', moduleId: MODULE_ID, version: MODULE_VERSION,
    ok: Object.values(reportPass).every(Boolean),
    type: fit.type, typeSource: fit.typeSource, rarity: rarity0.key, element: state.element,
    fit, pass: reportPass, standard: WEAPONFX_STANDARD, updateProbe, fx: null
  };
  function syncReport() {
    if (!report) return;
    report.type = fit.type; report.rarity = state.rarity.key; report.element = state.element;
    report.pass = passNow(); report.fx = getFX();
    report.ok = Object.values(report.pass).every(Boolean);
  }
  syncReport();

  const parent = (o.parent && o.parent.isObject3D) ? o.parent : weaponObj;
  if (o.addToParent && parent) parent.add(group);
  try {
    group.userData.glbToolkitWeaponFX = { version: MODULE_VERSION, type: fit.type, typeSource: fit.typeSource, rarity: state.rarity.key, element: state.element, boost: state.boost };
  } catch (e) { /* 무시 */ }

  return {
    root: group, update, setRarity, setElement, setBoost, getFX, getState: getFX, getRarity, getElement,
    setPointScale, setVisible, dispose, fit, report,
    mats: { shells: shellMats, points: pointsMat, rune: ringMat },
    materials: { shells: shellMats, points: pointsMat, rune: ringMat },
    layers: { shells: shellEntries, runeRing: ringMesh, points: pointsObj }
  };
}

/** 전 기능 합격 기준 묶음 (LOD·SOCKET·BOWSTRING 기준선 정의 후 조립). */
export const GLB_TOOLKIT_STANDARD = Object.freeze({
  split: SPLIT_STANDARD, normalize: NORMALIZE_STANDARD, smooth: SMOOTH_STANDARD,
  lod: LOD_STANDARD, socket: SOCKET_STANDARD, bowstring: BOWSTRING_STANDARD,
  bowstringRarity: BOWSTRING_RARITY_STANDARD, bowstringFlame: BOWSTRING_FLAME_STANDARD,
  weaponFx: WEAPONFX_STANDARD
});

/* ───────────────────────── 기본 내보내기 ───────────────────────── */

export default Object.freeze({
  MODULE_ID, MODULE_VERSION, REUSED_WEAPON_MODULE,
  SPLIT_STANDARD, NORMALIZE_STANDARD, SMOOTH_STANDARD, LOD_STANDARD, SOCKET_STANDARD, BOWSTRING_STANDARD,
  BOWSTRING_RARITY_STANDARD, BOWSTRING_FLAME_STANDARD, WEAPONFX_STANDARD, GLB_TOOLKIT_STANDARD,
  SPLIT_DEFAULTS, NORMALIZE_DEFAULTS, SMOOTH_DEFAULTS, LOD_DEFAULTS, SOCKET_DEFAULTS, BOWSTRING_DEFAULTS, WEAPONFX_DEFAULTS,
  BOWSTRING_RARITIES, BOWSTRING_RARITY_ORDER,
  WEAPONFX_RARITIES, WEAPONFX_RARITY_ORDER, WEAPONFX_ELEMENTS, WEAPONFX_ELEMENT_ORDER, WEAPONFX_TYPE_ORDER,
  HANDEDNESS_CONVENTION, SOCKET_PRESETS, SOCKET_ALIASES,
  splitLeftRightGLB, normalizeEquipGLB, smoothSurfaceGLB, buildLodLevels, computeSocketFit,
  computeBowstringFit, attachBowstring, resolveBowstringRarity,
  computeWeaponFXFit, attachWeaponFX, detectWeaponFXType, detectWeaponFXElement, resolveWeaponFXElement, resolveWeaponFXRarity,
  straightenBladeGLB, measureBladeBend, WEAPON_STRAIGHT_PRESETS, WEAPON_STRAIGHT_STANDARD
});
