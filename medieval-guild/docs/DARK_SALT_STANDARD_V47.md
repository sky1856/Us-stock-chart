# 《다크 솔트》 14장 레퍼런스 기준서 — `DARK_SALT_STANDARD_V47`

| 항목 | 내용 |
|---|---|
| 문서 버전 | **V47** (rev. 2026-12-21 · 다크초코 3D 엔진 v4.8 모듈 반영) |
| 적용 범위 | `medieval-guild/` 본편(마을·야외 필드·던전) + `src/dungeon/` 다크초코 3D 엔진 모듈 전반 |
| 기준 출처 | 《템빨》 14장 레퍼런스 스크린샷 + 박지훈 님 실기기 피드백(2026-12-20 ~ 12-21) |
| 관련 작업 | 본편 v4.7 통합 PR #263 · iPhone 핫픽스 PR #284 · 가방/영웅 3D PR #222 · 본편 2D→3D 교체(병행 PR) · 뮤즈 ZZ2/ZZ3/ZZ4(PR #275/#280/#281, 검수 대기) |
| 원칙 | 본 기준은 **본편 `dungeon3d.js`·`index.html` 무수정** 독립 모듈(신규 파일)로 구현한다. THREE 인자 주입 · import 없음 · `Math.random` 없음 · DOM 없음 · r147 호환. |

## 0. 5대 기준 한눈에 보기

| # | 기준 | 핵심 수치 | 확인·구현 |
|---|---|---|---|
| ① | **시야·하늘** | 카메라 거리 **21~22.5m**, 지평선·스카이돔 노출 **피치 18°** | `dungeon3d.js` v4.7+ · PR #284 |
| ② | **캐릭터 비율** | **6.5~7등신** 실사 인체 비율, 건물 대비 `actorScale` **1.12** | `dungeon3d.js` · 본편 2D→3D 교체(병행 PR) |
| ③ | **3D 통일** | **여신 36방향 곡면 아치** 외 **100% 3D 관절(골격) 모델** | `town_npcs_v4.js` · 3D 배우 모듈(병행 PR) |
| ④ | **콤팩트 HUD** | 슬림 상단·구슬·스킬 버튼 · 미니맵 아래 시설 거리 **`25m` 탭 이동** · 우측 소형 대사창 | `mobile_hud_layout_xx9.js` · `hud_korean_compact_tt2.js` · ZZ2/ZZ3/ZZ4 |
| ⑤ | **전투·안정성** | 타겟 적 **붉은 외곽선** · iOS **블룸 비활성** · **Z-fighting 0** | `darkchoco_v48_visuals.js` (v4.8) · PR #284 |

---

## ① 시야·하늘 — 카메라 21~22.5m · 피치 18°

> 《템빨》 마을처럼 수직 탑뷰로 바닥만 보지 않고, **건물 지붕 너머 하늘과 원경이 살짝 걸리는 쿼터뷰**. 위가 시커먼 공허가 아니라 중세 판타지의 어스름한 하늘이 보인다.

### ①-1 카메라 거리(`camDistBase`)

| 상황 | 거리(m) | 비고 |
|---|---|---|
| 마을(`village`, floor 0) | **21.5** | 기준 중심값 |
| 던전(`crypt`·`corridor`·`abyss`) | **20.5** | 실내 — 하늘 없음 |
| 보스방 | **22.5** | 기준 상한 |
| 모바일 또는 세로 화면(`aspect < 0.8`) | **+2.25m** | 마을 23.75 / 필드 22.75 |

- **허용 기준: 21~22.5m** (데스크톱 기준). 이보다 가까우면 건물·수관이 화면을 덮고, 이보다 멀면 캐릭터/몬스터 실루엣이 너무 작아 진다.
- `camera.near = 1.0` (depth 정밀도 확보, ⑤-3 Z-fighting 방지와 짝).
- 조이스틱·이동 방향 로직은 카메라 거리와 무관하게 유지(시야가 조작을 가리지 않음).

### ①-2 피치·FOV·시선 고도

| 구역 | 피치(°) | 수직 FOV(°) | 시선 고도(m) | 하늘 |
|---|---|---|---|---|
| 마을·야외 필드 | **18** | **48** | **6.0** | 스카이돔 표시 |
| 던전·보스방 | 30 | 40 | — | 숨김(`visible=false`) |

- **지평선·스카이돔 노출 피치 18°**: 카메라가 수평선 아래로 18° 내려다보며, 화면 상단 밖/경계에 지평선과 스카이돔 그라데이션이 걸린다.
- 마을(`village`), 피의 황야(`field0`), 저주받은 숲(`field1`), 지옥 성채(`field2`) 팔레트 4종. 지평선 색과 `scene.fog` 색을 같은 계열로 맞춰 원경이 자연스럽게 이어진다.

### ①-3 스카이돔 규격

- 경량 `ShaderMaterial` 구면 돔: 천정 → 중간 → 지평선 → 지면 그라데이션 + 태양/달 광. 외부 텍스처 0.
- `depthTest:false · depthWrite:false · renderOrder:-1000 · frustumCulled:false`, 카메라 위치를 매 프레임 추적해 모든 지형 뒤에 깔린다.
- 던전(`crypt`·`corridor`·`abyss`)에서는 `visible=false` 로 어두운 지하 톤 유지. `dispose` 시 지오메트리·재질 정리.
- 프리뷰 기준: 밤하늘 `#040812`(천정) → `#13233c`(중간) → `#2f4364`(지평선), 안개 `FogExp2(0x16263f, 0.019)`.

### ①-4 검증 (PR #284 핫픽스 실측)

- 마을 `pitchDeg:18 · fov:48 · distBase:23.75`(모바일) / `21.5`(데스크톱), 필드 `22.75`, `cameraNear:1`, `sky:{visible:true}`.
- 던전 → `sky:{visible:false} · pitchDeg:30 · fov:40`.
- 화면 상단에 하늘·원경이 걸리고, 하단 조이스틱/스킬 영역을 가리지 않는다.

---

## ② 캐릭터 비율 — 6.5~7등신 · 건물 대비 1.12

### ②-1 인체 비율

| 항목 | 기준 | 기존(폐기) |
|---|---|---|
| 등신비 | **6.5~7등신**(두신 높이 = 신장 ÷ 6.5~7 ≈ **0.143~0.154**) | 3~4등신 통짜/장난감 비율 |
| 머리 크기 | 기존 대비 **0.78배** 축소 | 큰 머리·짧은 다리 |
| 다리·허리 | 길이 확대 — 무릎 위치 약 0.47~0.50H, 골반 약 0.50~0.53H | 짧은 다리 |
| 실루엣 | 작은 머리 · 긴 다리 · 슬림한 허리 · 자연스러운 어깨 | 머리·어깨가 둥글고 뭉툭 |
| 적용 대상 | 영웅 4직업(남·여 8종), 동료, NPC, 주민, 인간형 몬스터 전부 | — |

- 세부 구현 기준: 머리 높이 ≤ 0.154H, 어깨폭 ≈ 0.24~0.27H(남) / 0.21~0.24H(여), 골반폭 ≈ 0.17~0.20H, 손끝 위치 ≈ 0.44~0.47H. 무기·방패는 같은 배율로 비례시켜 손 소켓에 맞춘다.
- 가방 3D 회전 뷰어(PR #222)의 영웅 모델에도 **동일 6.5~7등신** 비율 적용.

### ②-2 건물 대비 스케일 `1.12`

- `VILLAGE_ACTOR_SCALE` · `ACTOR_SCALE_ALL` = **1.12** (기존 1.45 → 1.12, PR #284).
- 기준: 영웅 신장 약 1.75m × 1.12 ≈ 1.96m가 마을 건물 문(약 2.6~3.0m)·분수·가로등 대비 자연스럽게 보이는 선. 1.45는 멀어지고 낮아진 카메라에서 거인처럼 보였다.
- 카메라 거리 21~22.5m(①)와 짝을 이룬다 — 카메라를 낮추면 같은 `1.12`도 더 작아 보이므로 반대로 키우지 않는다.
- NPC·몬스터·동료도 같은 월드 스케일 기준표(1.12)를 공유한다. 종류별로 따로 눈대중하지 말고 **하나의 스케일 기준표**에서 파생한다.

### ②-3 금지 사항

- 3~4등신 통짜 조립체, 짧은 다리·큰 머리, 2.5D 스프라이트/빌보드 캐릭터(여신 제외 — ③).
- 건물·소품과 어긋난 개별 배율(`scale` 하드코딩으로 1.3~1.5를 다시 넣는 것).

---

## ③ 3D 통일 — 여신 36방향 곡면 외 100% 3D 관절

### ③-1 초코 여신 — 36방향 곡면 아치 아틀라스 (유일한 예외)

| 항목 | 규격 |
|---|---|
| 아틀라스 | `assets/choko_goddess_atlas36.webp` — **6×6 · 36방향 · 10° 간격** · 셀 512px(전체 3072² · 1.49MB) |
| 업로드 | 1536²(셀 256px)로 다운스케일한 `CanvasTexture`(모바일 GPU 메모리 절감) |
| 곡면 | `CylinderGeometry` 반지름 **2.34m** · 앞면 호 **50°** · 세로 **2.04m** · 12분할 **곡면 아치** |
| 크기 | 성소 단상 위 아틀라스 **2.76m**(v4.2 GLB 대비 1.35배), 접지 그림자 2.06×1.06 |
| 방향 전환 | 카메라 수평 방위각 `atan2(cam.x−npc.x, cam.z−npc.z)` → 최단각 스무딩 → `k = round(deg/10) % 36` 셀 UV(`repeat 1/6`, `offset col/6, 1−(row+1)/6`) |
| 종이 느낌 제거 | 정점 컬러 원통 음영(중앙 밝음→가장자리 어둠·하단 가라앉음) + 접지 그림자 + 연분홍/금빛 소프트 오라 + 미세 부유·숨쉬기 |
| 구현 | `src/dungeon/town_npcs_v4.createChocoGoddess` · ADR-18/19 |

> 여신만은 고정 포즈·실사 렌더 아틀라스를 **곡면으로 휘어** 붙이는 36방향 빌보드가 확정본이다. 종이처럼 평면으로 세우지 않는다.

### ③-2 그 외 전부 — 100% 3D 관절(골격) 모델

- 영웅 4직업 남·여 8종, 동료, NPC(주민·경비·AI 모험가), 인간형 몬스터·정예·보스, 해골·동물형까지 **전부 골격(관절) 애니메이션이 있는 3D 메시**로 렌더한다.
- 2.5D 스프라이트 빌보드·2D 이모지·스티커를 캐릭터 위에 덮지 않는다(상용화 기준 위반). 파츠 조립(23관절·5소켓) + 6.5~7등신(②) + 림라이트(한 화면 1색) + 발밑 블롭 그림자.
- 동료·NPC·몬스터 교체는 본편 2D→3D 교체 PR(병행)에서 `darkchoco_actors_3d_v47` 계열 모듈로 진행하며, 본 기준서는 비율(②)·스케일(1.12)·재질 규칙을 따른다.
- 환경도 3D 통일에 포함: 건물·소품·바위·식생 전부 3D. **나무는 브로콜리형 구형을 금지**하고 v4.8 `createRealisticTreeBuilder`(비대칭 분기 줄기 + 절차 알파 잎 클러스터 카드, 참나무·소나무·자작나무)로 대체한다.

---

## ④ 콤팩트 HUD — 슬림 상단 · 구슬 · 스킬 버튼 · 시설 거리 `25m` · 우측 소형 대사창

> 모바일 가로(844×390)에서 세로 시야를 최대로 확보한다. HUD는 화면 가장자리로, 가운데는 캐릭터·전투가 보이게.

### ④-1 구성 요소

| 요소 | 규격 | 비고 |
|---|---|---|
| **슬림 상단 바** | 높이 약 34~40px(모바일), 버튼 실효 터치 36px 이상(투명 히트박스 ±8px) | `mobile_hud_layout_xx9.js` 레이아웃 기준 · `hud_korean_compact_tt2.js` 한글 단축 표기 |
| **구슬(HP/MP)** | 좌상단 원형 구슬 2개(영웅 초상화 옆), 수치는 한글 컴팩트 표기 | 72~80px 지름(모바일) |
| **스킬 버튼** | 우하단 부채꼴 스킬 휠(기본 공격 중심 + 스킬 1~3·회피), 엄지 반경 | `mobile_hud_layout_xx9.js` `skill_1~3` 각도 −180/−150/−120° |
| **미니맵 + 시설 거리** | 미니맵 바로 아래 가까운 시설 라벨을 **`25m`** 형식으로 표시, **탭하면 해당 시설로 자동 이동** | 거리 표기: 도착 / 정수 m / 소수 1자리 km · 발견 시설만 거리순 · 전투·던전·미발견 시 자동 이동 차단(ZZ2) |
| **우측 소형 대사창** | 화면 오른쪽 아래/중단 소형 카드 — NPC 이름·짧은 대사·닫기/계속, 길이 상한(한글 1~2줄) | `src/rpg/npc_dialogue_cards_zz3.js`(PR #280) · `compact_hud_presets_zz4.js`(PR #281) |
| **세이프 에어리어** | 아이폰 홈 인디케이터·노치 회피, 조이스틱(좌하단)과 스킬 휠(우하단) 겹침 금지 | 기존 `mobile_hud_layout_xx9` 예약 영역 |

- **미니맵 시설 거리 `25m` 탭 이동**: 미니맵 아래 시설 라벨 탭 → 자동 이동(planAutoMove). 도착 반경·ETA 표시, 위험/던전/미발견 시 차단. 데이터 규격 `src/rpg/minimap_facilities_zz2.js`(PR #275, 기존 수정 0 · 검수 대기).
- **우측 소형 대사창**: 화면 중앙을 가리지 않는 축소 대사 카드. 보스·NPC 대사 카드 데이터 `npc_dialogue_cards_zz3.js`, 컴팩트 HUD 프리셋 `compact_hud_presets_zz4.js`.
- 보스·정예·드롭 이름은 `hud_korean_compact_tt2.js` 단축명 규격(영문 부제 제거, 폭 상한)을 따른다.

### ④-2 검증·상태

- 레이아웃 데이터: `qa/test_mobile_hud_layout_xx9.js`, `qa/test_hud_korean_compact_tt2.js` PASS.
- ZZ2/ZZ3/ZZ4 모듈: 각자 Node QA PASS(12/12 · 65/65 · 63/63, PR #275/#280/#281) — **본편 통합·실기기 미검증**(검수 대기).
- 실화면 기준: 390×844 세로/844×390 가로 모두에서 구슬·스킬 버튼·미니맵·대사창이 겹치지 않고, 미니맵 아래 `25m` 라벨이 탭 가능.

---

## ⑤ 전투·안정성 — 타겟 적 붉은 외곽선 · iOS 블룸 비활성 · Z-fighting 0

### ⑤-1 타겟 적 붉은 외곽선 (v4.8 `createTargetOutlineHighlighter`)

| 항목 | 규격 |
|---|---|
| 방식 | **BackSide 팽창 셸**(정점 셰이더 `position + normal × uInflate`) + **프레넬 림** + **펄스**(비정수 사인 합, 1.618배율) |
| 색 | 기본 `0xff2116`(붉은 적색) · 피격 `0xff4526`(뜨거운 주홍빛 적광) — `toneMapped:false` 로 톤맵 흰빛 빠짐 방지 |
| 기본값 | `thickness 0.045m · pulseHz 2.2 · pulseDepth 0.35 · rimPower 2.6 · intensity 1.55 · hitDuration 0.26s · maxMeshes 64` |
| 렌더 상태 | `side: BackSide · transparent: true · depthWrite: false · depthTest: true · NormalBlending · renderOrder 6 · frustumCulled: false` |
| 부착 | 셸은 각 대상 **메시의 자식** → 트랜스폼·골격 애니메이션 자동 추적. `SkinnedMesh`는 SkinnedMesh 셸로 복제(skeleton·bindMatrix·bindMode 유지) |
| 대상 | 타겟/피격 몬스터의 가시 메시에만. `visible=false`, `userData.outlineSkip=true` 제외. 타겟이 아닌 적은 외곽선 없음 |
| 드로우콜 | 타겟당 **공유 ShaderMaterial 1개** · 셸 1개 = 1 드로우콜(셸 수 = 대상 메시 수, `maxMeshes` 상한) |
| 피격 | `flash(target, tNow, strength)` → `uFlash` 선형 감쇠(`hitDuration` 후 0), 색이 주홍빛으로 치솟고 발광·팽창 강조 |
| 해제 | `dispose()` 가 복제 지오메트리·재질만 정확히 1회 해제(멱등, 원본 지오메트리 불변). `setTarget` 교체·`clearTarget` 시에도 즉시 해제 |

- 금지: 몬스터 전체 아웃라인용 2-pass 전체화면 패스, 메시별 신규 재질 생성(재질 공유 1개 유지), 붉은 대신 임의 색(보스도 타겟은 붉은 계열).
- 실측(프리뷰 `qa/v48_visuals_preview.html`): 타겟 해골 기사 23개 메시 → 셸 23 · 드로우콜 23 · 공유 재질 1. 외곽선 on/off 픽셀 차이 5,337px, 적색 우세(dR 0.21 > dG 0.04 > dB 0.01).

### ⑤-2 iOS 블룸 비활성 (PR #284)

- `IS_IOS`(UA `/iPad|iPhone|iPod/` 또는 Mac+터치)이면 `EffectComposer`·`UnrealBloomPass`·`OutputPass`를 **생성하지 않고** `renderer.render(scene, camera)` 직결(`basicFallback: true`, `rtProbe: 'ios-bypass'`).
- 직결 경로에서도 `outputColorSpace = SRGBColorSpace` · `ACESFilmicToneMapping` · `toneMappingExposure` 유지(화면이 어둡거나 날아가지 않게).
- 이후 `tuneFx({bloom})` · `v47Tune({tier})` · `governor` 가 와도 iOS는 `bloomActive === false` 고정.
- 빛내림(godray)은 iOS/모바일 강도 상한 **0.22** (`clampGodrayV47`, `v47Tune` 경유 포함).

### ⑤-3 Z-fighting 0

| 원인 | 대책 |
|---|---|
| depth 정밀도 | `camera.near = 1.0` (0.1 → 1.0, 뷰 깊이 21~24m 확보) |
| 지면 겹침 | Y 층 분리(로컬): 블롭 그림자 `0.055` → 물 `0.080`(필드 `0.085` · 던전 `0.080`) → 데칼 `0.120` → 빛내림 그룹 `0.060` |
| 반투명 평면 | 물(`darkchoco_water_v47.js`)·블롭(`darkchoco_splat_ibl_v46.js`)·데칼에 `polygonOffset` + `depthWrite:false` |
| 경로/흙길 패치 | `polygonOffset(-1/-1)` · `depthWrite:false` · 별도 층 `y ≥ 0.02` |
| 그림자 맵 | 필드 바이옴 `bias -0.0008` · `normalBias 0.05` |
| 렌더 순서 | 반투명 레이어 `renderOrder` 고정, 표면끼리 같은 Y·같은 깊이 금지 |

- iOS WebGL(16/24bit depth)에서 전체 화면 번쩍임·밝기 스파이크 0. PR #284 Playwright iPhone UA 실측: `bloomActive:false · fallbackBasic:true · iosBypass:true · glError 0 · 콘솔 에러 0`.

---

## ⑥ v4.8 독립 모듈 `src/dungeon/darkchoco_v48_visuals.js` — 공개 API · 본편 연동 규격

```js
import {
  createTargetOutlineHighlighter, createRealisticTreeBuilder,
  OUTLINE_DEFAULTS, TREE_SPECIES, TREE_SPECS, generateLeafTextureData,
} from './dungeon/darkchoco_v48_visuals.js';   // 본편: ./dungeon/…, 프리뷰: ../src/dungeon/…
```

### ⑥-1 `createTargetOutlineHighlighter(THREE, opts)` → handle

| 멤버 | 설명 |
|---|---|
| `setTarget(obj)` / `setTargets([obj…])` | **diff 기반** 선택 — 유지 타겟은 셸·재질·`flash` 타이머 그대로, 빠진 타겟만 제거·해제, 새 타겟만 부착. 반환: 새로 부착한 셸 수 |
| `refresh(target?)` | 명시적 재부착(장비 교체·LOD/가시성 변경 등 타겟 내부 구성이 바뀐 뒤). 인자 없으면 등록된 모든 타겟 재부착. 반환: 재부착한 셸 수 |
| `clearTarget()` / `clear()` | 모든 셸 제거·해제. 반환: 제거한 셸 수 |
| `flash(target, tNow, strength=1)` | 피격 섬광 시작(0~2 클램프). `update(t)` 가 `hitDuration` 동안 선형 감쇠. 타겟 레코드 또는 그 레코드가 소유한 하위 메시로도 조회 |
| `update(t)` | `uTime`(펄스)·`uFlash` 갱신. `NaN/Infinity`는 무시(false 반환) |
| `getTargets()` · `getStats()` | 현재 타겟 목록 / `{targets, shells, drawCalls, geometries, materials, created*, skippedUnsupported, time}` |
| `dispose()` · `isDisposed()` | 소유 자원 1회 해제(멱등) — 동일 동결 보고서 반환 |
| `group` | API 균일용 빈 앵커(셸은 대상 메시 자식으로 부착) |

옵션(전부 fail-closed): `color 0xff2116 · hitColor 0xff4526 · thickness 0.045 · pulseHz 2.2 · pulseDepth 0.35 · rimPower 2.6 · intensity 1.55 · hitDuration 0.26 · maxMeshes 64`.

**중복·지원 제외·소유권 계약**
- 상위 `Group` 과 하위 `Mesh` 를 함께 넘겨도 이미 셸을 가진 메시(`meshToRecord` Map + 호출별 `Set`)는 다시 부착하지 않는다 → 같은 메시에 셸 1개.
- 동일 타겟을 다시 `setTarget/setTargets` 해도 재생성/diff 없음(셸 객체 유지 · `flash` 타이머 보존 · 지오 dispose 0). 내부 메시가 바뀌었으면 `refresh(target)`.
- 지원 제외(스킵, `skippedUnsupported` 집계): `InstancedMesh`(인스턴스별 셸 미지원), morph 대상(`morphTargetInfluences` 또는 `geometry.morphAttributes.position/normal`) — 셰이더에 morph 경로 없음. `SkinnedMesh` 는 같은 skeleton·bindMatrix 를 공유하는 SkinnedMesh 셸로 복제(스킨 변형 추적).
- 해제 시 셸 소유권 검증: 셸이 외부에서 이탈·이동된 경우에도 소유 복제 지오메트리는 정확히 1회 dispose, 예외 없음.

### ⑥-2 `createRealisticTreeBuilder(THREE, opts)` → handle

| 멤버 | 설명 |
|---|---|
| `addTree({x, z, y?, species:'oak'\|'pine'\|'birch', scale?, rotY?, seed?})` | 나무 예약(최대 `maxTrees` 초과 시 `null`). 반환: 동결 레코드 |
| `addTrees(list)` | 여러 그루 예약. 반환: 추가 수 |
| `build()` | 줄기 머지 1 + 종별 독립 `leafCardGeometry` 에 `aLeafWind` 업로드 후 종별 잎 InstancedMesh(최대 3) 생성. `instanceMatrix` 는 정적 1회 업로드 → 통계 반환(재호출 시 재빌드) |
| `update(t)` | `uTime`·`uWindStrength`·`uWindHz` 유니폼만 갱신(`instanceMatrix` 업로드 0회). `NaN` 무시 |
| `setWind(strength, hz?)` | 런타임 바람 세기/주기 미세 조정(0~0.9m · 0.05~3Hz, 잘못된 값 무시) — 줄기·잎 공유 유니폼에 즉시 반영, `setWind(0, hz)` 면 함께 정지 |
| `getTreeCount()` · `getStats()` · `leafTextureInfo` | 그루 수 / `{built, trees, speciesCounts, speciesClusters, leafClusters, trunkVertices, trunkTriangles, drawCalls, geometries, materials, textures, …}` / 수종별 알파 커버리지 |
| `dispose()` · `isDisposed()` | 지오·재질·텍스처 1회 해제(멱등) |

옵션: `seed 4801 · windStrength 0.24 · windHz 0.32 · windDir [1, 0.35](정규화) · leafTextureSize 128(2의 거듭제곱) · alphaTest 0.45 · maxTrees 256 · anisotropy 4`.

**구조 요약**
- **줄기**: 시드 LCG → 수종별 비대칭 골격(굽은 줄기·기울기·골든앵글+지터 가지·하위 가지) → 원뿔대 구간을 월드 변환·머지한 **BufferGeometry 1개**(`position·normal·color(껍질 버텍스 컬러)·aWind`), 드로우콜 1. 자작나무는 렌티셀 가로 띠.
- **잎**: 수종별 128² RGBA **절차 DataTexture**(참나무=넓은 잎 뭉치 / 소나무=바늘 가지 / 자작나무=작은 잎) → 수직 교차 카드 3장(60° 간격, 살짝 기울임) **종별 독립 leafCardGeometry** `InstancedMesh` + 인스턴스 컬러 틴트, `alphaTest` 알파 컷·`DoubleSide`, 드로우콜 수종 수(≤3).
- **바람 (GPU 전환)**: 4,044회/프레임 `setMatrixAt` CPU 행렬 업로드 폐기 → `instanceMatrix` 정적 업로드, 종별 `leafCardGeometry` 에 `InstancedBufferAttribute vec2 aLeafWind[phase, weight]` 1회 업로드. `MeshStandardMaterial.onBeforeCompile`(캐시키 `v48_tree_leaf_wind_v1`)로 `begin_vertex` 뒤:
  - `w = uTime·uWindHz·2π`, `sway = aLeafWind.y·uWindStrength`, `wave = sin(w+phase)+0.42·sin(2.17w+1.71phase+1.3)`, `delta = vec3(sway·wave·uWindDir.x, sway·0.2·sin(1.31w+0.7phase), sway·wave·uWindDir.y)` (기존 CPU 식과 동일).
  - `delta` 는 빌더 로컬(월드 정렬) 이동량이므로 `A = mat3(instanceMatrix)` 의 역선형 역변환 `localDelta = vec3(dot(A[0],delta),dot(A[1],delta),dot(A[2],delta)) / max(1e-6, dot(A[0],A[0]))` 으로 `transformed` 에 적용 — 회전·스케일이 찌그러지지 않는다(전 정점 수치 검증 최대 오차 <1e-5m).
  - 줄기 `trunkMaterial.onBeforeCompile`(캐시키 `v48_tree_trunk_wind_v2`)은 `uTime·uWindStrength·uWindHz` **같은 유니폼 객체**를 공유하고 `v48gain = uWindStrength / 0.24` 로 진폭을 세기 비례 확장 → `setWind(0, hz)` 시 잎·줄기 함께 정지.
- **프러스텀 컬링**: 잎 `InstancedMesh`·줄기 메시 모두 `frustumCulled = true`. r147 `Frustum.intersectsObject` 는 `geometry.boundingSphere` 만 보므로(인스턴스 행렬 미반영), 종별 잎 카드 지오메트리에 전 인스턴스 카드 배치 + 최대 바람 변위(weight×0.9×1.434m)를 포함한 `boundingSphere`/`boundingBox` 를 직접 기록, 줄기 지오도 `aWind` 최대×`0.9/0.24`×1.2 여유만큼 확장.

### ⑥-3 본편 `dungeon3d.js` 연동 절차 (다음 통합 PR — 이 모듈은 본편 무수정)

1. **부팅(1회)**
   ```js
   outline = createTargetOutlineHighlighter(THREE, { thickness: 0.05 });
   trees = createRealisticTreeBuilder(THREE, { seed: 4801, windStrength: 0.24, windHz: 0.32 });
   trees.addTrees(TREE_LAYOUT);      // 마을·필드 나무 좌표표
   trees.build();
   scene.add(trees.group);
   ```
2. **타겟 변경(클릭/자동 타겟/스킬 타겟)**: `outline.setTarget(monster.root)` (또는 `setTargets`). 타겟 해제 시 `outline.clearTarget()`.
3. **타격 판정 적용 시**: `outline.flash(monster.root, clockTime, 1)`.
4. **매 프레임**: `outline.update(t); trees.update(t);` (t = 경과 초, 결정론 함수).
5. **씬 전환/해제**: `outline.clearTarget()` 또는 `outline.dispose()`, `trees.dispose()`.
- 기존 나무 메시(브로콜리형)는 연동 PR에서 `trees.group`으로 교체, 이 모듈은 신규 파일만 추가한다(PR #284·#222·2D→3D PR과 충돌 0).
- 충돌 판정은 본 모듈이 아니라 기존 콜라이더/물리(`darkchoco_physics_v46.buildStaticGrid`)의 나무 좌표 표를 그대로 재사용한다.

---

## ⑦ 검증 결과 · 재현 명령

| 검증 | 명령 | 결과 |
|---|---|---|
| 모듈 격리·결정론 lint | `python3 medieval-guild/qa/lint_modules.py` | **✅ lint OK — 모듈 117개** |
| Node 단위 QA (실제 three r147) | `node --experimental-default-type=module medieval-guild/qa/qa_v48_visuals.mjs` | **173 PASS · 0 FAIL** |
| Playwright WebGL2 프리뷰 1컷 | `python3 medieval-guild/qa/smoke_darkchoco_v48_visuals.py` | **PREVIEW CHECKS 34/34 · SMOKE OK · dispose 3 handles OK · GL/콘솔 에러 0** |

- **프리뷰 1컷**: `downloads/darkchoco-v48-trees-outline.png` (1920×1080 · 육안 확인 완료).
- **프리뷰 페이지**: `medieval-guild/qa/v48_visuals_preview.html` — 9그루(참나무·소나무·자작나무 ×3) · 잎 클러스터 283장 · 줄기 머지 3,966 tris/11,898 verts · 나무 드로우콜 4(줄기 1 + 종별 잎 3) · 타겟 셸 23(드로우콜 23 · 공유 재질 1) · `uFlash 0.538`(피격 섬광) · 밝기 mean 47.3(어스름 다크 톤) · 녹색 잎 픽셀 17.8% · 붉은 외곽선 픽셀 5,337px(dR 우세).
- **v4.8.1 반례 패치(독립 검토 반영)**
  - 외곽선: 계층 중복 선택 셸 1개 · 반복 선택 diff(셸 유지 · flash 타이머 보존 · 지오 dispose 0) · 빠진 타겟만 제거 · `refresh(target)` 명시 재부착 · `InstancedMesh`/morph 스킵 · 외부 이탈 셸 소유권 해제.
  - **WebGL2 SkinnedMesh 실렌더**: 프리뷰에 2본 `SkinnedMesh` 적(관절 0°/45°/90°) + 앞쪽 불투명 벽 추가 → `USE_SKINNING` 외곽선 셰이더 프로그램 컴파일·링크 확인(셰이더 소스에 `#define USE_SKINNING`·`boneMatX`·`getBoneMatrix`), 포즈별 붉은 외곽선 픽셀 1,393/1,402/1,241 · 본체 실루엣 경계 일치 100% · 0°→90° 마스크 이동(red 2,052px · body 7,767px) · 벽 내부 외곽선 0px(벽 없을 때 797px) · glError 0 · programErrors 0.
  - 잎 GPU 바람: `instanceMatrix` version·바이트 불변(정적) · uniform 갱신 · `setWind(0)` 정지 vs 바람 프레임 실픽셀 차이 231,137px · 잎 `aLeafWind` 셰이더 프로그램 링크 확인.
  - 프러스텀 컬링: 잎·줄기 `frustumCulled true`, 확장 `boundingSphere`(반지름 10/11/7m)로 r147 Frustum 판정 통과.
- **신규 파일(기존 수정 0)**

| 파일 | 내용 |
|---|---|
| `medieval-guild/src/dungeon/darkchoco_v48_visuals.js` | v4.8.1 독립 모듈 — `createTargetOutlineHighlighter` · `createRealisticTreeBuilder` · `generateLeafTextureData` · 동결 상수/셰이더 |
| `medieval-guild/docs/DARK_SALT_STANDARD_V47.md` | 이 기준서(V47) |
| `medieval-guild/qa/qa_v48_visuals.mjs` | Node 단위 QA 173건(반례 회귀 포함) |
| `medieval-guild/qa/v48_visuals_preview.html` | WebGL2 프리뷰(1920×1080 · 2본 SkinnedMesh + 벽 가림) |
| `medieval-guild/qa/smoke_darkchoco_v48_visuals.py` | Playwright 스모크 34체크 + 스크린샷 |

---

## ⑧ 14장 레퍼런스 체크리스트

- [x] ① 카메라 거리 21~22.5m (마을 21.5 · 던전 20.5 · 보스 22.5 · 모바일/세로 +2.25m)
- [x] ① 지평선·스카이돔 노출 피치 **18°** · 야외 FOV 48° · 시선 고도 6.0m · 던전은 피치 30°/FOV 40°/하늘 숨김
- [x] ② 캐릭터 **6.5~7등신** 실사 인체 비율(머리 0.78배·긴 다리·슬림 허리) — 본편/3D 배우 교체(병행 PR) 기준
- [x] ② 건물 대비 `actorScale` **1.12** (1.45 폐기) — 단일 스케일 기준표
- [x] ③ 초코 여신 **36방향 곡면 아치 아틀라스**(6×6·10°·호 50°·R 2.34m) — 유일한 예외
- [x] ③ 그 외 전부 **100% 3D 관절(골격)** — 2.5D 스프라이트·2D 이모지/스티커 금지 · 나무도 실사 3D(v4.8)
- [x] ④ 슬림 상단 바 · 구슬(HP/MP) · 부채꼴 스킬 버튼 · 세이프 에어리어
- [x] ④ 미니맵 아래 시설 거리 **`25m`** 라벨 · **탭 이동**(전투/던전/미발견 차단) — ZZ2(PR #275) 데이터
- [x] ④ 우측 소형 대사창 — ZZ3(PR #280) · 컴팩트 HUD 프리셋 ZZ4(PR #281)
- [x] ⑤ 타겟 적 **붉은 외곽선** — BackSide 팽창 셸 + 프레넬 림 + 펄스 · 피격 섬광 · 공유 재질 1 · dispose 멱등 · diff 선택/refresh · SkinnedMesh WebGL2 실렌더 검증 (v4.8.1)
- [x] ⑤ iOS **블룸 비활성** (`IS_IOS` → EffectComposer 미생성 · 직결 렌더 · `bloomActive:false` · godray ≤ 0.22) — PR #284
- [x] ⑤ **Z-fighting 0** — `camera.near 1.0` · Y 층 분리 · `polygonOffset` · `depthWrite:false` · shadow bias — PR #284
- [x] 본편 `dungeon3d.js`·`index.html` 무수정 · 신규 파일만 · `lint OK(117)` · Node QA **173/173** · Playwright **34/34** · 스크린샷 `downloads/darkchoco-v48-trees-outline.png`
