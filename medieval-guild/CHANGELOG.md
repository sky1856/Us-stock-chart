# 《다크 솔트》 CHANGELOG

`medieval-guild/index.html` 의 `src/main.js?v=` 캐시 버전 기준. 버전 태그는 차트분석기 태그와 겹치지 않게 `darksalt-vNN` 을 사용한다.

---

## v87 — 2026-12-23 · 태그 `darksalt-v87`

**캐시 버전**: `main.js?v=87` · **통합 PR**: [#574](https://github.com/sky1856/Us-stock-chart/pull/574) (merge `ee9760e` 2026-12-23T05:42:14Z) · 기준선 `main` `f056f14`(?v=86 + ASTRA #561~#564) + 최신 main `660a2dc`(#571·#572) 병합 반영

### 핵심 변경
- **가방 슬롯 노란 빈 사각형(`N` 신규 장비) 수정** — `styles/dungeon.css`: 옛 E 배지용 공통 규칙 `.dg-inv-cell i{right:2px; top:1px}` 이 `.novb`(N 배지)의 `bottom/left` 와 함께 적용돼 `position:absolute` 배지가 셀 전체(64.8×105.9px)로 늘어나던 문제. `.novb` 에 `top:auto; right:auto; width:auto; height:auto` 명시 → 작은 배지(좌하단, 모바일 10×9px)로 복원되고 아이콘이 정상 표시.
- **모바일 가로(844×390) UI 겹침 2건 해소** (뮤즈 Draft PR #565 · DOT REVIEW #7980000850 반영, 본편 직접 최소 수정)
  - ① `💬 대화` 배지가 거리 라벨(`모닥불여관 · 4m`)을 가리던 겹침: `.dg-vlabel.near.talk::before` 를 라벨 밖 절대배치(`bottom:100%`) → **in-flow 첫 줄**(`position:static; order:-1`)로 변경해 라벨 높이(`offsetHeight`)에 포함. `updateVillageLabels` 에서 `near/talk` 클래스 토글을 측정 **이전**으로 이동(DOT 지적: 최초 근접 프레임 높이 누락).
  - ② 우측 `제1장`(ACT I) 카드가 뒤 거리 라벨(`여신 성소 · 20m`)과 겹치던 겹침: `dungeon3d.js v48UpdateMarkers` 에 v87 겹침 회피 추가 — HUD(`#a1v48Chip`·`#dgQuest`·미니맵·`.dg-vact`·`.dg-tut` 등)와 표시 중인 `.dg-vlabel` 을 블로커로 수집해 겹치는 마커를 위로 비켜 세우고(최대 2회) 자리가 없으면 그 프레임 숨김(마커끼리도 블로커 누적으로 겹침 방지). `updateVillageLabels` 는 HUD 와 겹치면 곧바로 숨기지 않고 좌우 6~36px 회피 이동(안전 영역 안에서 해소 시 채택, 실패 시 숨김) — `✨ 초코 여신` 라벨이 카드 옆으로 이동해 계속 표시.
  - 모바일 실화면 실측: 마커·라벨·HUD 교차 면적 **0** (3회 샘플 hitCount 0).
- **ASTRA #561~#564 CPU 계획/참조 어댑터 안전 배선** — 신규 `src/dungeon/astra_cpu_planners_v87.js` · `darkchoco_v49_bridge.js` (`astra.v87` · feature `astra.v87.planners` · `debug().v87`) · `dungeon3d.js` `debug().v87`/`api.v87()`/`getViewport` 훅
  - `#564 astra_postfx_budget_plan_v1`: 최초 1회 + 120프레임마다 + 층 진입 시 호스트 추정 비용·현재 cap 기반 **권고안** 계산(`advisory:true · applied:false`, 실제 패스/품질 토글 없음).
  - `#563 astra_terrain_lod_edge_plan_v1`: 호스트 추정 타일 격자(모바일 3×3 · 데스크톱 5×5) **미리보기 계획**(`previewOnly:true · applied:false`, 지형 메시/정점 불변).
  - `#561 astra_ssr_depth_trace_v1` / `#562 astra_ao_depth_normal_v1`: GPU depth/normal 패스 미부착 → 실행하지 않음. 부팅 합성 표본 자가검사만 수행하고 `cpuReferences{prepared:true, gpuPassRequired:true, active:false}` 로 정직하게 표시(강제 활성화 없음).
- **테스트**: 신규 `qa/test_darkchoco_v87_wiring.js`(36) · `qa/test_v87_ui_overlap.js`(17) · `qa/live_v87_integration.py`(실부팅 스모크). `qa/test_darkchoco_v86_wiring.js` 의 캐시 버전 확인 1줄은 이후 버전 호환을 위해 "86 이상"으로 완화.

### 검증
- Node: `test_darkchoco_v87_wiring.js` **36/36** · `test_v87_ui_overlap.js` **17/17** · `test_darkchoco_v49_bridge.js` **36/36** · `test_darkchoco_v85_wiring.js` **60/60** · `test_darkchoco_v86_wiring.js` **92/92** · `test_astra_*.mjs` **54/54** · `test_darkchoco_actors_3d_v47.js` 204/204 · `test_monster_ally_detail_v86.js` 859/859 · `lint_modules.py` 신규 0(기존 6건 `rpg/block_factory_generator_v49.js` 동일)
- 헤드리스 실부팅 스모크 `qa/live_v87_integration.py` — 라이브 URL https://sky1856.github.io/Us-stock-chart/medieval-guild/?v=87 · 데스크톱 1440×900 **PASS 19/19** · 모바일 가로 844×390@2x **PASS 19/19** · 콘솔/페이지/HTTP 에러 **0**
  - `v49 features 41/41`(모바일 39/39) ok · `v87 selfTest allOk` · postFX 권고안 ok/applied:false · 지형 미리보기 3×3(모바일)·5×5(데스크톱) applied:false · cpuReferences active:false · 겹침 **0** · 가방 N 배지·아이콘 정상 · 던전 1층 예외 0
- Pages: run **`51258651340`** (headSha `ee9760e`) completed success · 라이브 `index.html` `src/main.js?v=87` HTTP 200
- 캡처: `/workspace/downloads/live-v87-desktop.png`(1,887,993B · 1440×900) · `live-v87-mobile.png`(1,898,731B · 1688×780) · `live-v87-mobile-bag.png`(1,794,846B) · `live-v87-desktop-bag.png` · `live-v87-mobile-floor1.png` · `live-v87-desktop-floor1.png`

### 참고 (남은 한계)
- iPhone 실기기 미검증(헤드리스 Chromium SwiftShader · iPhone UA 에뮬레이션).
- SSR·AO 는 GPU depth/normal 패스 미부착 — CPU 참조 준비 상태만 보고(강제 활성화 없음).
- 지형 LOD·postFX 계획은 호스트 추정치 기반 권고/미리보기이며 실제 렌더 파이프라인에 적용하지 않는다.
- 이후 병합된 ASTRA 순수 모듈(#566/#568/#569/#570/#571/#572)은 이번 범위 밖(미배선).

---

## v86 — 2026-12-23 · 태그 `darksalt-v86`

**캐시 버전**: `main.js?v=86` · **통합 PR**: [#558](https://github.com/sky1856/Us-stock-chart/pull/558) (merge `2507d4a` 2026-12-23T02:04:43Z) · **핫픽스 PR**: [#559](https://github.com/sky1856/Us-stock-chart/pull/559) (merge `60c459e` 2026-12-23T02:19:53Z)

### 핵심 변경
- **다종 갑옷·두건 디테일 (PR #552 → #558 포함, merge `1a4449a` · head `8285b8c`)** — `gear_variety_v83.js`: 흉갑 6종(천옷·가죽 조끼·사슬·아르덴 판금·룬 경갑·성소 황금) 다층 고딕 구조(고르제·플라카트·라메·메달리온·리벳), 견갑 6종, 가죽 두건(아치 개구부·2겹 어깨 카울), 투구 확장. `shellGeoV85` 강건 법선/와인딩. PC/모바일 LOD(`resolveGearLodV85`). 방패 180°·긴 망토 경로 유지.
- **몬스터·동료 3D 디테일 (PR #555 → #558 포함, merge `984cd62` · head `7fce4a6`)** — 신규 `monster_ally_detail_v86.js`: 몬스터 5종 + 동료 7종(12종) 다층 파츠(plate/silhouette/contrast)·대비 재질 `trim`/`shade`·`fitScale` 리그 스케일 정합·PC/모바일 LOD 예산. dispose 멱등·원자적 교체·rest-pose bake.
- **본편 배선 (PR #558, `a167379`)** — `dungeon3d.js` `makeSpriteActor`: `createActor3D` 직후 `wireMonsterAllyDetailV86(THREE, model, { lod: MOBILE_TIER ? 'mobile' : 'desktop', fresnel: V48.fresnel })`. 신규 `monster_ally_detail_v86_wiring.js`. 피격 발광 목록(`model.matsList`= `matsObj.list`)에 `trim`/`shade` 합류 · dispose 훅 · `debug().v86`/`api.v86()`. `darkchoco_actors_3d_v47.js` `model.matsList` 공개(2줄).
- **핫픽스 (PR #559, `04e2879`)** — DOT REVIEW #7975851667: V48 프레넬 뱅크 강참조 Map 누수 차단. 소유 대비 재질 `dispose` 이벤트 1회 정리 훅(unpatch + matsList 제거) · WeakMap 소유 레코드(직접 `handle.dispose()`→`rewire` 대응) · `bindActorFresnelCleanup`(모든 액터 소유 재질만 unpatch, 공유 재질 premature unpatch 0).

### 검증
- Node: `test_monster_ally_detail_v86.js` **859/859** · `test_darkchoco_v86_wiring.js` **92/92**(실제 `createFresnelRimBank` 150회 교체 회귀 포함) · `test_darkchoco_v49_bridge.js` **36/36** · `test_darkchoco_actors_3d_v47.js` **204/204** · `test_darkchoco_v85_wiring.js` **60/60**
- WebGL2 QA: `smoke_gear_v85.py` OK(errors 0 · desktop 86,624 / mobile 35,408 tris · 법선 불일치 0·중복 0·퇴화 0) · `smoke_monster_ally_v86.py` OK(계약 23/23 · errors 0)
- 헤드리스 실부팅 스모크 `qa/live_v86_integration.py` (데스크톱 1440×900 · 모바일 가로 844×390@2x): 콘솔/페이지/HTTP 에러 **0** · `v49 features 40/40`(모바일 38/38) ok
  - v85 갑옷·두건(가방 3D 영웅): 흉갑 `v83_armor_arden_plate` **7,348 tris → 모바일 2,904** · 두건 `v83_helm_leather_hood` **4,332 → 1,876**
  - v86 몬스터·동료: 던전 1층 `attached 20/22` (skeleton_warrior/archer/champion · ally_mage_f · ally_valen) · 보스 3층 `attached 13/14` (azgorath fitScale 2.527 포함) · 전 항목 `lod` 일치 · `budgetOk` · `flashMats true` (데스크톱 skeleton 890 → 모바일 508 · azgorath 1,456 → 670)
- 무접촉: 제미나이 act2 패치(#557) · `gear_variety_v83` stats/블록 ID · 시세 데이터

### 참고 (남은 한계)
- iPhone 실기기 GPU/발열/FPS 미측정(헤드리스 Chromium SwiftShader).
- 라이브 던전 실부착 확인은 12종 중 7종(skeleton 3 · corrupted_demon · azgorath · ally_mage_f · ally_valen), 나머지 동료 5종은 Node 계약·preview 하네스 검증.

---

## v85 — 2026-12-22 · 태그 없음(`darksalt-v86` 이전)

**캐시 버전**: `main.js?v=85` · **PR**: [#551](https://github.com/sky1856/Us-stock-chart/pull/551) (merge `e36dbd8` 2026-12-22T23:33:25Z)

### 핵심 변경
- **다크초코 3D 엔진 v4.9 ?v=85 실배선** — ASTRA 어댑터 10개(shader→WaterCaustics · scene→PhaseAtmosphere · frameBudget · #543 ImportanceRefresh · #527 resourceStream · #531 visibility/indirectLight/gpuFootprint+WebGL2 폴백 · #549/#550 controlCap · #518 broadphase/replay · #530 meleeCcd · #527 CSM `active` 모드) + #497/#504 시각 모듈 6종(WaterCaustics·AmbientDrift·BossArenaBarrier·LightShafts·StepRipples·PhaseAtmosphere). 브리지 버전 `85.0.0`.
- (`?v=85` 갑옷·두건 모듈 PR #552 는 v86 통합 PR #558 로 함께 반영)

### 검증
- `test_darkchoco_v85_wiring.js` 60/60 · `test_darkchoco_v49_bridge.js` 36/36
- 헤드리스 실부팅(v85): `v49 features 40/40`(모바일 38/38) ok · ASTRA 어댑터 11개 생성 · 콘솔/페이지/HTTP 에러 0 · 캡처 `downloads/live-v85-engine.png`(1440×900) · `live-v85-mobile.png`(844×390@2x)

---

## v84 — 2026-12-22 · 태그 없음(`darksalt-v86` 이전)

**캐시 버전**: `main.js?v=84` · **PR**: [#534](https://github.com/sky1856/Us-stock-chart/pull/534) (merge `238e8ac` 2026-12-22T05:53:39Z)

### 핵심 변경
- **다크초코 3D 엔진 v4.9 통합** — 13~24탄 12 PR(#460·#471·#476·#490·#497·#499·#504·#511·#518·#527·#530·#531) 병합 + MUSE 4건·DOT 반례 4건 보완 + 본편 브리지(`darkchoco_v49_bridge.js`) 연결.

### 검증
- 헤드리스 실부팅(v84): `main.js?v=84` · 콘솔/페이지 에러 0 · `darkchoco_v49_bridge` 로드 · 캡처 `downloads/live-v84-engine.png`
