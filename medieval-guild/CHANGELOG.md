# 《다크 솔트》 CHANGELOG

`medieval-guild/index.html` 의 `src/main.js?v=` 캐시 버전 기준. 버전 태그는 차트분석기 태그와 겹치지 않게 `darksalt-vNN` 을 사용한다.

---

## v94 — 2026-12-25 · Draft PR `choco/v94-castle-props` (미병합 · 리뷰 대기)

**캐시 버전**: `main.js?v=94` · **브랜치**: `choco/v94-castle-props` · **기준선**: `main` `4672aae`

### 핵심 변경 — 성곽 3종·소품 6종 1K GLB 실전 배치 + 모바일 마을 라벨 겹침 0

- **신규 `assets/models/arch/` 3종** — `arch-curtain-wall-sf3d.glb`(0.63MB) · `arch-round-tower-sf3d.glb`(0.57MB) · `arch-gatehouse-sf3d.glb`(0.78MB). 전부 단일 메시(≈1K 지오메트리·1K 텍스처) 수밀어셈 GLB.
- **신규 `assets/models/props/` 6종** — `prop-anvil` · `prop-weapon-rack` · `prop-wooden-cart` · `prop-campfire-pot` · `prop-lamp-post` · `prop-signpost` (각 0.57~0.85MB).
- **신규 `src/dungeon/town_v94_castle_layout.js`** (THREE 의존 0 순수 데이터·Node QA 공용) — 계측(`castle_metrics.json`·`prop_metrics.json`)의 `floorOffsetY`·`centerXZ`·`tint`·`roughness`·`metalness`·`scale` 기준표 `ARCH_V94`/`PROPS_V94` · 성곽 배치 `buildCastleLayoutV94()`(북벽 15＋서/동 날개 3+3＝21모듈, 원형 망루 6기: NW·NE 90° 모서리 앵커 ＋ 날개 끝 2＋ 중간 2) · 모서리 snap overlap 수치 검증 `verifyCastleSnapOverlap()` · 소품 배치 12점 `PROP_PLACEMENTS_V94` · 문 배지 통합 매핑 `DOOR_HOST_LABEL_V94`.
- **신규 `src/dungeon/town_v94_castle_props.js`** — `attachTownV94()` **지연 로딩**(부팅 비차단: `setTimeout(…, 90)` 뒤 9종 병렬 로드) · **단계별 우아한 폴백**(자산별 실패 시 그 자산의 절차 플레이스홀더를 그대로 두고 예외를 밖으로 던지지 않음 — `ready` 는 항상 resolve, 상태 `pending/ready/partial/failed`) · 커튼월·망루·소품 `InstancedMesh`(드로우콜 1) · 재질 `color.setScalar(tint)`·`roughness 0.85`·`metalness 0.0`(성곽) · 커튼월 Z 스케일 0.50 베이크 · `floorOffsetY` 접지 · `centerXZ` 중심 보정 · 가로등 등불 글로우 스프라이트(점광 추가 없음 · 라이트 예산 불변) · `dispose`.
- **`src/dungeon/town_v45.js`** — 절차 성벽·탑(§11a: `TownV94_WallPlaceholder`·`TownV94_TowerPlaceholder`) · 절차 성문(`TownV94_GatePlaceholder`) · v95 감시탑 2기(`TownV95_GateTowerPlaceholder`) · v95 모루·무기 거치대(`TownV95_AnvilPlaceholder`·`TownV95_RackPlaceholder`)를 **숨길 수 있는 플레이스홀더 그룹**으로 분리. GLB 성공 시 해당 그룹만 숨김(실패 시 그대로 폴백). 기존 소스 계약(문자열 테스트)은 유지. `handle.v94`·`v94State()`·`parts.v94` 노출.
- **`src/dungeon3d.js`** — `debug().villageV4.v94`(상태·로드 키·인스턴스 수·tris·숨긴 플레이스홀더·오류) 노출 · `v87CollectDynamicLabelBlockers()` 에 `.dg-vdoor` 추가.
- **`src/dungeon_ui.js` · `styles/dungeon.css`** — **모바일 844×390 라벨 겹침 0**: 문(`smithy_door`/`inn_door`/`supply_door`) "들어가기" 배지를 별도 `.dg-vlabel` 대신 주 시설 라벨 옆 **[🚪 들어가기] 칩(`.dg-vdoor`)** 으로 통합 · 라벨 우선순위(`near` → 문 주인 → 원래 순서) · **라벨끼리 충돌 회피**(`placedRects` 블로커, 6~36px 밀기 후 자리 없으면 숨김) · 칩 좌/우 자동 배치.
- **`index.html`** — `main.js?v=93` → `?v=94`.
- **검증**: `qa/test_town_v94_castle_props.js` 신규 · 기존 마을 회귀 PASS(`test_village_remodel_v95.js` 134/134 · `test_mobile_ios_hud_fix.js` 176/176 · `test_village_grass_warm_v91.js` 76/76 · `test_smooth_edges_bevel_v92.js` 48/48 · `test_town_props_standard.js` 148/148 · `test_v87_ui_overlap.js` 17/17 · `test_hud_korean_compact_tt2.js` 109/109). 실렌더 캡처 3장(`downloads/v94-live-village-desktop.png` 1280×720 · `downloads/v94-live-village-mobile.png` 844×390 · `downloads/v94-corner-gate-closeup.png`) — console/page error 0 · v94 `ready`(9/9) · 모바일 라벨 겹침 0.
- **미수정**: `viewer-apose.html` · `viewer-goddess.html` 무변경. **main 병합 금지**(Draft 리뷰 대기).

---

## v93 — 2026-12-25 · 태그 `darksalt-v93`

**캐시 버전**: `main.js?v=93` · **릴리스 PR**: [#715](https://github.com/sky1856/Us-stock-chart/pull/715) (`choco/release-v93`) · **기준선**: `main` `45d36d0` (v92 `1726e28` 이후 병합분 — 부분 배포)

### 핵심 변경 — `?v=92` 이후 병합 1건 (DOT 최종 재검증 PASS `#8040311211`)

#### [#714](https://github.com/sky1856/Us-stock-chart/pull/714) 🏘️ 5구역 마을 리모델링 + 실내 3곳(여관·대장간·보급소) 진입 (모듈 표기 v95 · merge `45d36d0` 2026-12-25 07:37 KST · 11파일 +2,488/−8)
- **신규 `src/dungeon/village_interiors_v95.js`** — 5구역 기준표 `VILLAGE_ZONES_V95`(①중앙 광장 ②대장간 거리 ③여관 & 모닥불 ④시장 & 보급 거리 ⑤성문 & 감시탑) · `INTERIORS_V95` 실내 3곳 DOM 오버레이 + 풀블리드 배경 일러스트 `assets/interiors/{inn,smithy,supply}_v95.webp`(1440×810).
  - **여관 「잿빛 멧돼지」**: 벽난로·나무 테이블·호박빛 조명·2층 침실 + 용병/동료 소문 3 + `🔥 시간대 휴식`(→ `DUNGEON_INN` 체력·마나 회복·물약 보충) + `나가기`
  - **대장간 — 브란의 화덕**: 화덕·모루·무기 선반·담금통 + 대장장이 한 마디 + `단조 준비 확인`(미리보기 — `darksalt:forge-system-v1-hook` 이벤트만, `forge_system_v1` #707 연결 대기) + `나가기`
  - **잡화점 · 만물상**: 천막 조명·나무 선반·저울/장부 + 여행 소모품 6종(등불 기름·붕대·여행 식량·야영 장작·단조 숫돌·지도 잉크) + `나가기`
  - 전환·접근성: 페이드 0.24s · `prefers-reduced-motion` 존중 · `ESC` 최상단 1개만 · 브라우저/시스템 뒤로가기(`popstate`) · `history.state` 토큰(`vi95Token`) · `aria-modal`/`aria-live` · 배경 `inert`/`aria-hidden` · Tab focus trap · opener 포커스 복원 · safe-area 인셋.
- **`src/dungeon/town_v45.js`** — 중앙 등불 기념비·줄무늬 천막 노점·나무 벤치·여관 앞 단서 게시판·방향 푯말 7·성문 감시탑 2 등 5구역 구조물. 기존 `#676` 따뜻한 잔디·`#682` 원형 분수 40분할·성소 48각 계약 유지(신규 재질 `stripe*`·`parch95`·`sign95_*` 소유/해제 포함).
- **`src/dungeon3d.js`** — 문 앞 진입점 3곳(`inn_door`·`smithy_door`·`supply_door` / 기존 `VILLAGE_FACILITIES` 12종 계약 불변) · 상호작용점이 겹칠 때 가장 가까운 시설 선택.
- **`src/dungeon_ui.js` · `src/dungeon/ui_pause_gate_v49.js`** — 실내 mount·인터랙션 → open · `blockingOverlayFlags().interior`(열림 + 240ms 페이드아웃까지 일시정지) · `PAUSE_BLOCKING_SELECTORS`/관찰 ID `#vi95Root` · `topmostBlockingOverlay` z 순서 · 던전 이탈 시 정리.
- **`src/dungeon/rules.js`** — 기존 장애물 18개 그대로 + v95 구조물 장애물 17개 추가(충돌 호환).
- **DOT 검수**: 독립검토 `#8039021672` P0/P1 4건 → 재검증 `#8039835710` P1 3건 → 최종 재검증 `#8040311211` **코드/DOM 계약 PASS(132/132 · JS 6/6 syntax) · 본편 통합·배포 진행 가능 범위**. 재개방 `inert` 해제·독립 `restGen` 소유 ACK·`finalizeClosed` 포커스/마을 `floor 0` 복원.
- **테스트**: `qa/test_village_remodel_v95.js` **134/134** · `qa/test_mobile_ios_hud_fix.js` **176/176** · `qa/test_village_grass_warm_v91.js` 76/76 · `qa/test_smooth_edges_bevel_v92.js` 48/48 · `qa/test_act1_town_npcs_v48.js` 9/9 · `qa/test_v47_nav_bridge.js` 50/50 · `qa/test_bag_icon_legibility_v90.js` 76/76 · `qa/test_town_props_standard.js` 148/148 · `qa/test_town_portal_return.js` 83/83 · `rpg_town_*` 141/102 · `test_act1_town_*` 18/18.

### 남은 후속
- 대장간 `단조 준비 확인` 은 미리보기 훅만 — `forge_system_v1`([#707](https://github.com/sky1856/Us-stock-chart/pull/707)) 검증 후 실제 연동 대기.
- DOT 후속 강화(병합 차단 아님): reload/remount 뒤 history marker 의 run/session identity 명시 · phase `DUNGEON` 유지 중 floor/run 교체 시 활성 실내 정리.
- `?v=93` 후보 Draft PR(`#702`·`#704`·`#705`·`#709`·`#710`·`#711`)은 **미병합** — 이번 부분 배포 범위 밖.

---

## v92 — 2026-12-24 · 태그 `darksalt-v92`

**캐시 버전**: `main.js?v=92` · **릴리스 PR**: [#683](https://github.com/sky1856/Us-stock-chart/pull/683) (`choco/release-v92`) · **기준선**: `main` `1e2179a` (v91 `a016d47` 이후 병합분)

### 핵심 변경 — `?v=91` 이후 병합 6건 (DOT 검수 PASS)

#### [#676](https://github.com/sky1856/Us-stock-chart/pull/676) 🌿 마을 따뜻한 휴식 공간 — 올리브/골든 그린 잔디 · 입체 풀 · 마을 전용 따뜻한 톤 (merge `6f89dc2` 2026-12-24 11:27 KST · 7파일 +902/−87)
- **아트 디렉션**: 「던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌」 — 던전(crypt/corridor/abyss) 조명·안개·스플랫 분기·야외 하늘 팔레트는 **무변경**(테스트 대조), 마을(아르덴 성 거점)만 따뜻한 올리브·골든 그린 잔디 + 황금빛/마른 풀잎 입체 풀 포기 + 노을·모닥불 호박빛 조명·안개.
- 신규 `src/dungeon/village_meadow_v91.js`(순수 모듈) · `dungeon3d.js` 마을 스플랫 대상 `TownV45_Ground` → 실제 개명된 **`TownV48_Ground`** 수정 · 광장 타원 제외로 0포기였던 입체 풀을 따뜻한 팔레트로 재산포 · `town_v45.js` `syncAtmosphere()/syncTristramLighting()` 기준표도 마을 전용 따뜻한 값으로. 드로우콜 증가 0 · dispose 정리.
- 테스트: `qa/test_village_grass_warm_v91.js` **76/76** · `qa/test_darkchoco_world_lod_v47.js` 288/288 · `qa/test_darkchoco_splat_ibl_v46.js` 231/231 · `qa/test_town_props_standard.js` 148/148.

#### [#677](https://github.com/sky1856/Us-stock-chart/pull/677) 🎥 쿼터뷰 카메라 줌 아웃 — 던전·필드 20.5→23.0m · 실내 FOV 40→44° · 모바일 가로 +9% (merge `32c640f` 2026-12-24 11:27 KST · 2파일 +24/−16)
- `CAM_DIST_BASE` **20.5m → 23.0m** (보스 생존 거리 28.5m·v89 보스 프레이밍 유지, 보스 사망 후 22.5→23.0m · 마을 21.5m 유지) · 실내 수직 FOV **40° → 44°** (야외 48° 유지 · `PerspectiveCamera` 초기 FOV 44) · `CAM_ZOOM_MULT` 0.82/1.0/1.25 → **0.78/1.0/1.32** · `CAM_ZOOM_MAX` 30→36m · 모바일 가로(aspect ≥ 1.6 · 짧은 변 ≤ 520px) 거리 **×1.09(+9%)**.
- 캐릭터 화면 세로 점유율 실측(헤드리스 Chromium 131 · SwiftShader): 데스크톱 던전 1층 16.3% → 14.0% · 모바일 가로 14.8% → 11.3% · 마을 12.6% 변화 없음.

#### [#678](https://github.com/sky1856/Us-stock-chart/pull/678) ⚡ ASTRA GPU 화질 패스 4종 본편 실배선 — AO·SSR·볼류메트릭·주기 머티리얼 (**`?astra_gpu=1` opt-in 기본 OFF**) (merge `d857636` 2026-12-24 12:16 KST · 6파일 +2,164/−2)
- 신규 어댑터 `src/dungeon/darkchoco_astra_gpu_passes_v92.mjs` + `dungeon3d.js` `drawFrame()` 합성 패스 배선: 반해상도 G-buffer AO(깊이 인지 업샘플) · RGBA32F 16-step SSR(웅덩이·석판 반사) · 저해상도 볼류메트릭(플레이어 횃불 산란) · 던전 스플랫 바닥 `onBeforeCompile` 주기 머티리얼.
- **활성 범위**: 던전 테마 한정 · PC WebGL2 · highp · 비모바일 · 비저사양 · composer 활성 · **`?astra_gpu=1` 일 때만** — 실패 시 기존 경로 폴백. `#676`·`#677`·`#681`·`#682`과 수정 영역 분리.
- 테스트: `qa/test_astra_gpu_passes_v92_wiring.mjs` **221 PASS** · 실제 Three.js r169 브라우저 통합 픽스처 49 PASS · ASTRA GPU 모듈 단위 4종(63·29·125·218) PASS.

#### [#680](https://github.com/sky1856/Us-stock-chart/pull/680) 🎭 첫 화면 v2 — 4직업 · ♂/♀ 성별 토글 · UE5 한국형 AAA v2 WebP 8종 (merge `9cf49bd` 2026-12-24 12:16 KST · 34파일 +1,110/−104)
- 8명 나열 → **직업 4종 레일**(⚔ 전사 · 🔥 마법사 · 🗡 암살자 · 🏹 궁수) + **♂ 남성 / ♀ 여성 토글** + 선택 모험자 1명 **중앙 대형 일러스트**(데스크톱 아치 프레임 461×819px · `aspect-ratio 9/16`) — 디아블로4/로스트아크 스타일.
- 에셋: 확정 v2 PNG 8종 → 웹 최적화 **WebP 8종**(720×1280, 141~194KB · 궁수 남 864×1152). 호흡·화로 림라이트·앞층 불씨 34개 2.5D 모션(`prefers-reduced-motion` 정지) · A/B 이미지 교차 페이드.
- 보존 계약: 36초 자막 트레일러 · 이름 입력(1~12자) · [모험 시작] · [이어하기]/[새 캐릭터] 분기 · iOS Safari `bindTap`.
- 테스트: `qa/live_charselect_v2.py` **21/21 PASS** · `qa/dungeon_tests.js` 132/132 · Node 정적 QA 7종 PASS.

#### [#681](https://github.com/sky1856/Us-stock-chart/pull/681) 📱 ASTRA 모바일 최적화 4종 본편 실배선 + `#671/#674` 수정 (**`?astra_opt=1` opt-in 기본 OFF**) (merge `1e2179a` 2026-12-24 12:36 KST · 7파일 +2,844/−15)
- 신규 어댑터 `src/dungeon/darkchoco_astra_mobile_opt_v93.mjs`: **Post-FX 예산**(bloom·FXAA·그레이드 선택/롤백 — 모바일 900µs·저사양 620µs·데스크톱 2000µs) · **GPU 부하 예측**(`EXT_disjoint_timer_query_webgl2` 표본 + 압력 히스테리시스, 미지원 기기는 rAF p95 보조) · **인스턴스 업로드**(잔상·발자국·접지 그림자 변경 슬롯만 r169 `addUpdateRange`/r147 `updateRange` ACK 합집합) · **셰이더 변형 중복 제거**(실제 소스·defines·usage·맵 기반 서명, 확인된 변형만 confirmed).
- **기본 OFF** — `?astra_opt=1` 일 때만 4종 동작, 없으면 기존 경로 그대로(확장·GPU 쿼리 0). `#671` `effectiveCap=0` 수정 · `#674` 잔상 `push`/발자국 `stamp` `instanceMatrix.needsUpdate` 수정 · DOT 최종 검수 PASS(`#8019148513` — 368/368).
- 테스트: `qa/test_astra_mobile_opt_v93_wiring.mjs` **128 PASS** · `qa/test_astra_671_674_regression_v93.mjs` **19 PASS** · ASTRA 4종 단위 PASS.

#### [#682](https://github.com/sky1856/Us-stock-chart/pull/682) 🗿 곡면 스무딩 · 필요한 각/베벨 — 원형 분수대 `n:2+40분할` · 던전 기둥 28각 · 성소 48각 · 여신 아틀라스 24분할 (merge `030e76c` 2026-12-24 12:16 KST · 5파일 +358/−90)
- 「부드럽게 vs 각 유지」: 던전 원통 기둥 8→**28각** · 반원 아치 (6,18)→(8,36) · 성소 원형 단상 24→**48각** · 성소 기둥 10→20각 · 원형 분수/우물 물그릇을 병합 정점(`n:20`→**`n:2`**) + **40분할**로(각져 보이던 진짜 원인 해소) · 기단 40각 · 테두리 토러스 (8,48) · 성문 아치 32표본 · 웨이포인트 36각 · 포탈 기단 48각 · 감시탑 24각 · 수레바퀴 32분할 · 초코 여신 360° 아틀라스 12→**24분할** — 사각 주춧돌·기둥머리·석주·룬석은 **각 유지**.
- 새 메시·재질 0 · **드로우콜 증가 0** (지오메트리 분할 수만 변경 · 편집 블록 addBox/addCyl/Mesh 수 동일 테스트).
- 테스트: `qa/test_smooth_edges_bevel_v92.js` **48/48** · `qa/test_fitting_fix_v89.js` 95/95.

### 검증 (`main` `1e2179a` · 격리 worktree · Node v20.18.1)
- `qa/test_astra_mobile_opt_v93_wiring.mjs` **128 PASS** · `qa/test_astra_671_674_regression_v93.mjs` **19 PASS** · `qa/test_astra_gpu_passes_v92_wiring.mjs` **221 PASS** · `qa/test_smooth_edges_bevel_v92.js` **48 pass / 0 fail** · `qa/test_fitting_fix_v89.js` **95/95** · `qa/test_mobile_ios_hud_fix.js` **176/176** · `qa/test_village_grass_warm_v91.js` **76/76**.
- 라이브 실부팅 스모크(`?v=92` — https://sky1856.github.io/Us-stock-chart/medieval-guild/?v=92) 및 실화면 캡처 2장(첫 화면 v2 데스크톱 · 마을 따뜻한 잔디+원형 분수대)은 배포 후 PR #1 `CHOCO LIVE` 댓글과 `/workspace/downloads/live-v92-*.png` 로 보고.

---

## v91 — 2026-12-24 · 태그 `darksalt-v91`

**캐시 버전**: `main.js?v=91` · **릴리스 PR**: [#675](https://github.com/sky1856/Us-stock-chart/pull/675) (`choco/release-v91`) · **기준선**: `main` `ca448cc` (v90 `98c521f` 이후 병합분)

### 핵심 변경 — `?v=90` 이후 병합 4건 (DOT 검수 PASS)

#### [#654](https://github.com/sky1856/Us-stock-chart/pull/654) ?v=91 방패 팔 관통 0 물리 정합 + 투구 은빛·이마 위 + 망토 처짐 + 뷰어 자동 회전 OFF (merge `2a6070a` 2026-12-24 09:45 KST · 10파일 +1,888/−79)
- **방패–팔/갑옷 관통 0** (`src/dungeon/gear_variety_v83.js` `SHIELD_FIT_V91`): 롤 `+38° → −32.5°`(팔꿈치 굽힘 반대쪽) · 기준을 전완 본 외측 법선 u · 패드 안쪽 반경 `innerH 0.106m` · `tiltK −0.09` · 가로 볼록 ≤ 0.060m · 스트랩·손잡이를 내면 곡률을 따라가는 얇은 shell 띠(6mm)·곡선 tube로 교체. 장갑 종류/두께별 fit `SHIELD_GLOVE_FIT_V91`(천·가죽·강철·룬 4종) 추가 — 큰 방패·두꺼운 건틀릿 동시 충족.
- **투구(일반 `iron_pot_helm`)**: 검은 원통 → **은빛 강철 재질**(metal 0.5→0.92) · `nose_guard` 제거 + 모든 정점을 이마 라인 위로 클램프(눈·얼굴 덮음 0).
- **망토**: 가방 뷰어 프레임 훅의 강풍(`gustScale 0.85 → 0.30`)·`maxBackAngle 84° → 34°`·앵커 목덜미 밀착(z −0.138) — 빳빳한 판자처럼 뒤로 날리던 것 → 등 라인 처짐, 등·허리·허벅지 관통 0.
- **장비 가방 3D 뷰어 자동 회전 OFF**: `VIEWER_DEFAULTS.autoRotate: true → false` · `initialYaw 0.235`(3/4 정면) · `dungeon_ui.js` caller 덮어쓰기 제거 — 드래그할 때만 회전, 놓으면 그 각도에 정지.
- 테스트: `qa/test_shield_clearance_v91.js` **78/78**(756조합·75,600레이 교차 0 · minClearance 0.0023m · 접촉밴드 0.0056~0.0498m) · `qa/test_shield_refit_rollback_v91.js` **57/57**(장갑 교체·단독 해제 재피팅, rollback, trail 수명주기).

#### [#649](https://github.com/sky1856/Us-stock-chart/pull/649) 가방 아이콘 확대·글자 축소 + 아버지 빚 → 다크 판타지 세계관 교체 + 구세이브 gate 복구 (merge `d2f4648` 2026-12-24 01:54 KST · 13파일 +486/−59)
- **장비 가방 아이콘 확대·글자 축소**(`styles/dungeon.css`): 장착 슬롯 이미지 70%→**92%**, 24칸 격자 72%→**92%** · 밝기·대비·등급 glow·뒤광 radial 추가 · 라벨은 하단 좌측 구석 캡션(8px/모바일 7px), `+N`·소켓 점·`E`·`N` 배지 겹침 0(소켓 점 하단 우→상단 우).
- **아버지 빚 세계관 교체**(1막 스토리 모달·컷신 자막·`fsm.js` 원장 문구·마을 `상인 거래소` → `길드 보급소`): 옛 무역 상인 서사 → `잿빛 성소의 봉인… 검은 소금의 저주` 다크 판타지 로어. 시설 id·좌표·원장 스키마·ending id 계약 무손실.
- **첫 진입 옛 상점·개발 문구 정리**: 부트 카드 `DARK SALT — 잿빛 소금과 피의 채무` · `#world aria-label` `다크 솔트 3D 월드` · 구 상점 드로어 잔재 비움.
- **구세이브 gate 복구**: `LEGACY_TO_VILLAGE` 명시적 마이그레이션(원장·자산 보존 후 거점 마을 복귀, `src/dungeon/legacy_gate_v90.js` 신규 순수 모듈).
- 테스트: `qa/test_bag_icon_legibility_v90.js` **76/76** · `qa/dungeon_tests.js` 132/132.

#### [#668](https://github.com/sky1856/Us-stock-chart/pull/668) 핵심 버그 4건(#659·#660·#661·대시보드 지표표) 최소 수정 (merge `ca448cc` 2026-12-24 09:47 KST · 7파일 +246/−2)
- **#659 전리품 중복 수령**: `consumeDrop`의 `duplicate:true` 응답을 `b6LootTake`가 box entry 로 채워 반환 → `B6_LOOT_TAKE`가 같은 dropId 물약을 `0→1→2` 재지급하던 버그. `b6LootTake`(duplicate 시 `entry:null` 무변경 반환) + `fsm.js` `B6_LOOT_TAKE`(지급 전 `이미 획득한 드롭입니다.` 거부, box fallback 제거).
- **#660 미등록 장비 EQUIP/SALVAGE TypeError**: `gearOfInstance` null 장비가 `can`·`reduce`를 통과해 `null.slot` TypeError → 공통 catalog guard 추가(미등록 장비 예외 없이 거부·원본 무변경, 기착용 미등록 장비 해제는 기존대로).
- **#661 무효 포탈 재입장 차단**: HUB에 activeRun 없거나 다른 원정 ID일 때 포탈만 소모되던 버그 → `phase==='DUNGEON' && floor===0 && !victory && !defeated && 동일 run ID` 귀환 대기 상태에서만 허용, 불일치 시 포탈 미소모·원본 무변경 거부.
- **배포 대시보드 지표 표 빈 화면**: `tools/device-qa-dashboard.html` `render()`의 `body.append(tr)` 1줄 누락(0행 → 6행 렌더).
- 테스트: `qa/test_astra_loot_duplicate_runtime_v1.mjs` **63/63** · `qa/test_astra_equip_runtime_v1.mjs` **286/286** · `qa/test_astra_portal_reentry_runtime_v1.mjs` **125/125** · `qa/test_device_qa_consolidated_v1.mjs` **384/384**.

#### [#666](https://github.com/sky1856/Us-stock-chart/pull/666) devqa 모바일 배지 겹침 0 + iOS HUD 테스트 `camMargin` 단언 갱신 (merge `8115919` 2026-12-24 09:47 KST · 3파일 +345/−5)
- **`?devqa=1` 모바일 배지**(`src/dungeon/device_qa_hook_v1.js` v1.5.0→**v1.5.2**): 844×390에서 상단 중앙 pill이 `장비` 버튼을 181.3px² 덮던 문제 → 모바일·터치에서 `.dg-mhud` 우측과 `.dg-topbtns` 좌측 사이 상단 빈 구간 중앙 배치(`mobile-top-gap`), 빈 구간이 좁으면(gap ≤ 40) HP·트레이 바로 아래 안전 공간(`mobile-below-hud`), 말줄임·viewport clamp·resize/orientationchange/visualViewport 즉시 재배치. 실측 겹침 **181.3px² → 0**.
- **`qa/test_mobile_ios_hud_fix.js`**: #603의 `camMargin`(보스 12/일반 6) 리터럴 전환으로 낡은 `+ 6` 단언이 FAIL하던 것 → 현재 의도 기준으로 갱신 **176/176 PASS** · `qa/test_device_qa_hook_v1.mjs` **836 PASS**.

### 함께 `main`에 누적된 병합 (대부분 본편 미배선 · 도구·QA·정책 모듈)
- **실기기 검증(Device QA) 체계**: #635 옵트인 훅 v1(`?devqa=1` · ASTRA 어댑터) · #644 자동플레이(Autoplay) 하네스 v1(`?devqa=1&autoplay=1` · 훅 기반, 본편은 옵트인 시에만 로드) · #638 MUSE 대시보드 통합 v1(`tools/device-qa-dashboard.html`, preview 원칙).
- **ASTRA QA 매트릭스**: #658 runtime save backup/fault matrix · #662 floor/boss transition guard matrix · #664 Act II quest reward/save roundtrip · #665 mixed-fault synthetic long-session rehearsal.
- **ASTRA 엔진 최적화·정책 모듈(미배선 누적)**: #634·#637·#639·#641·#642·#643·#645~#657 (Device QA web policy/preview/diagnostics/render evidence · Engine QA evidence binding · Frame bottleneck snapshot · Scheduler dependency index · Resource admission fast path · Stream priority heap · CCD broadphase/physics bounded contact · Instance upload fast path · Prepared frustum culler · Post-FX plan cache · Memory bounded drawdown 등).

### 검증
- Node v20.18.1 격리 worktree (`main` `ca448cc`): `qa/test_shield_refit_rollback_v91.js` **57/57** · `qa/test_shield_clearance_v91.js` **78/78** · `qa/test_device_qa_hook_v1.mjs` **836 PASS** · `qa/test_mobile_ios_hud_fix.js` **176/176** · `qa/test_astra_loot_duplicate_runtime_v1.mjs` **63/63** · `qa/test_astra_equip_runtime_v1.mjs` **286/286** · `qa/test_astra_portal_reentry_runtime_v1.mjs` **125/125** · `qa/test_device_qa_consolidated_v1.mjs` **384/384**.
- 라이브 실부팅 스모크(`?v=91` — https://sky1856.github.io/Us-stock-chart/medieval-guild/?v=91) 및 실화면 캡처 2장은 배포 후 PR #1 `CHOCO LIVE` 댓글과 `/workspace/downloads/live-v91-*.png` 로 보고.

---

## v90 — 2026-12-23 · 태그 `darksalt-v90`

**캐시 버전**: `main.js?v=90` · **릴리스 PR**: [#640](https://github.com/sky1856/Us-stock-chart/pull/640) (`choco/release-v90`) · **기준선**: `main` `fb752da` (#603·#617·#590 + ASTRA·GEMINI 누적 병합분)

### 핵심 변경 — `?v=89` 이후 병합 3건 (DOT 검수 PASS)

#### [#603](https://github.com/sky1856/Us-stock-chart/pull/603) 3D 피팅 보정 + 여신 4방위 셀 선택 (merge `37c6846` 2026-12-23 23:01 KST · 8파일 +1,037/−31)
- **기본 복장 — 아마 튜닉·발드릭** (`src/dungeon/novice_outfit_v89.js` 신규): 갑옷 슬롯이 비면 검은 바디슈트가 보이던 문제 → `v89_novice_harness`(**아마 튜닉 + 가슴 대각 발드릭·놋쇠 버클 + 가죽 벨트·버클·꼬리 + 허리 주머니**, 3직업)를 **빈 슬롯에만** 기본 레이어로 부착(`v83_armor_traveler_cloth`·`gloves_leather`·`boots_leather`). `bag_hero_gear_3d.js` body 재질을 가방 전용으로 보정(`metalness 0.55→0.03 · roughness 0.72→0.95 · map=clothLinen`). 기본 레이어는 장착 기록(`parts`/`debug.slots`)에 넣지 않음.
- **방패 전완 밀착** (`src/dungeon/gear_variety_v83.js`): 곡률을 눕혀 방판 깊이 **0.42m → ~0.07m**(p05~p95 0.041~0.104m, 6종) · 부착 본 `DEF-handL`(손목) → **`DEF-forearmL`(전완)** · 전완 중점 + 38° 롤 · v81 180° 방향(넓은 윗변 위) 유지 — 원형 나무 방패가 팔 앞으로 떠 보이던 문제 해소.
- **보스 전신 프레이밍** (`src/dungeon3d.js`): 보스 생존 중에만 `BOSS_FOCUS_V89 { pitch 24° · dist 28.5m · lookY 4.2 · bias 0.26 }` + 보스방 카메라 클램프 여유 6m→12m → 보스 머리 상단 NDC **0.94 → 0.59**(HP 바·명패 아래). 보스 사망 시 기존 값 복귀, 다른 층·마을·야외 불변.
- **여신 4방위 셀 선택** (`src/dungeon/town_npcs_v4.js`, `30b47b0`): 고정 월드 정면 `GODDESS_FIXED_DEG = 34°` 는 유지하되 **빌보드 홀더(항상 카메라를 향함 · FrontSide 절단 방지)** 와 **방향 셀 k(상대 카메라 방위각 `camAz − 34°` → 0/9/18/27)** 를 분리 → 34°/124°/214°/304° 어디서도 여신이 보이고 제자리에서 빙빙 돌지 않음(36방향 Raycaster hit 36/36).
- 테스트: `qa/test_fitting_fix_v89.js` **95/95** · `qa/three_node_loader_v89.mjs` 신규.

#### [#617](https://github.com/sky1856/Us-stock-chart/pull/617) 모바일 물약 벨트·중복 레이더 숨김 + `모험 → 벨트` 터치 사용 (merge `e25b235` 2026-12-23 23:09 KST · +144/−5)
- **모바일 `Z·X·C·V` 물약 벨트 숨김**: `styles/dungeon.css` 끝 `@media (max-width: 960px), (max-height: 560px), (pointer: coarse)` 블록에 `.dg-belt { display: none !important; }` — PC(fine pointer·넓은 화면)는 `display:flex` 유지.
- **중복 원형 몹 레이더 숨김**: 미니맵(`#dgMinimap`)과 같은 적·플레이어를 두 번 그리던 `canvas.dg-v48-radar`(모바일 우상단 112×112 · right 8 · top 128, `ACT I 0/10` 칩 바로 아래)를 같은 미디어쿼리에서 `display:none !important` + `dungeon3d.js` `v89IsMobileRadarHidden()` 로 숨김 중 10Hz 2D 페인트 생략(PC 유지).
- **`모험 → 벨트` 터치 `사용` 버튼** (`dungeon_ui.js` · DOT HOLD 보완): HUD 벨트를 숨긴 대신 모험 탭 벨트 4슬롯의 보유 칸마다 `[사용]`(`data-dg-act="belt-use"` · `data-slot`, `min-height:40px · min-width:64px`) — 던전 1층 이상·승패 전에만 활성, 거점은 disabled. 터치 1회 = `GUILD_BELT_USE` 1회 디스패치로 1개만 소모(중복 차감 0, `consumeId` 멱등), PC 단축키 Z/X/C/V 유지.
- 테스트: `qa/test_mobile_ios_hud_fix.js` §16·§17 추가(작성 시점 **176/176**).

#### [#590](https://github.com/sky1856/Us-stock-chart/pull/590) 1막 게임성 보완 — M9 · M10 · L2/L4/L5 (merge `fb752da` 2026-12-23 23:25 KST · 8파일 +811/−43)
- **M10 액트 잠금**(`src/dungeon/act1_gameplay_fix_v89.js` 신규): 1막(1층) 정화 전 ACT II · 2막 정화 전 ACT III · 아즈고라스 전 ACT IV(균열) 출정 차단. 해금 원천은 기존 `b5.townField` 하나(`boss_andariel` / `boss_duriel` / `boss_mephisto`).
  - UI: 액트 지도 카드·핀 잠금 문구(`제1막을 완료하면 열립니다.` 등) · 잠긴 카드 `즉시 출정` 미노출 · 포탈 층 선택도 같은 `floorLockState`.
  - **`fsm.js` 권위 상태 게이트**(`341f7e2`): `DUNGEON_WARP` 2·3층 · `GUILD_ABYSS_RIFT` · `ENTER_DUNGEON raid:true` 에 같은 validator → 콘솔/직접 dispatch 우회 불가. 이미 그 층에 있는 진행 중 원정은 모달만 닫는 제한된 resume, 구세이브는 `floorClears` 기반 backfill.
- **M9 디버그 대미지 폭주**: QA 헬퍼 `killAll()` 이 `damageEnemy(en, 999, {source:'debug'})` 로 ×999 피해를 실전 산식·숫자 표기까지 흘리던 것이 원인 → `en.hp = 0; killEnemy(en)` 정규 처치 경로로, `damageEnemy` 는 `source !== 'debug'` 일 때만 대미지 숫자(GPU 아틀라스 + floatText) 표시.
- **L2** 선택지 답 따옴표 이중 감쌈(`““…””`) → `quoteReply()` 한 겹 · **L4** 보스 격파 후 체크리스트가 ◇ 로 역전되던 문제 → `bossDefeated` 면 ✔ 유지 · **L5** 거점 라벨이 `제3막 · 거점` 으로 바뀌던 문제 → 항상 `제1막 · 거점`.
- 테스트: `qa/test_act1_gameplay_fix.js` **99/99** · `qa/dungeon_tests.js` 진행도 fixture 갱신.

### 함께 `main`에 누적된 병합 (전부 본편 미배선 · 정직하게 구분)
- **ASTRA 코어 23건 #588~#621** — `src/dungeon/astra_*.mjs`(recovery rejection guard · resource disposal diagnostic · lifecycle hook isolation · scheduler failure isolation · worker dispatch cleanup · GPU attempt resource gate · memory window trend · instance upload cost · shared sync boundary · sync migration rehearsal · frame bottleneck · bottleneck action routing · session streak · recovery latency · device QA evidence · device frame stats · device QA policy · device timing align · device memory evidence · device recovery evidence · bottleneck integration · resource GPU worker rehearsal · session recovery rehearsal). 독립 모듈·리허설·QA 이며 본편 파이프라인에는 연결되지 않음.
- **GEMINI 3차 9~11번 #610** (`e30cab0`) — `src/rpg/act2_boss_patterns_gemini.js` · `src/dungeon/dungeon_layout_balance_gemini.js` · `qa/audit_act1_to_act2_economy_gemini.mjs` + QA 6파일(신규, 미배선).
- **v89 기준선에 이미 포함된 미배선 누적** — ASTRA GPU 4종 #582~#585(+QA #587) · 멀티룸 던전 3층 설계 #597(`src/dungeon/dungeon_layout_v90.js`, 1,686줄) · GEMINI 1~8번 2막 순수 모듈 6종·QA 6종·교차 감사 하네스.

### 검증
- Node v20.18.1 (`--experimental-default-type=module`): `qa/test_fitting_fix_v89.js` **95/95** · `qa/test_act1_gameplay_fix.js` **99/99** · `qa/test_v87_ui_overlap.js` **17/17** · `qa/test_v88_qa_hotfix.js` **43/43** · `qa/test_darkchoco_v49_bridge.js` 36/36 · `test_darkchoco_v85_wiring.js` 60/60 · `test_darkchoco_v86_wiring.js` 92/92 · `test_darkchoco_v87_wiring.js` 36/36 · `qa/test_*.js`+`qa/rpg_*_test.js` **259파일 중 258파일 PASS** · `qa/test_*.mjs`+`qa/audit_*.mjs` **96파일 전부 PASS**(레포 루트 cwd) · `qa/lint_modules.py` 신규 0(기존 6건 `rpg/block_factory_generator_v49.js` 동일)
  - ⚠️ **기존 main 잔차 1건**: `qa/test_mobile_ios_hud_fix.js` **175/176** — `dungeon3d.js` 카메라 클램프 상수 `+ 6` → `+ camMargin`(#603 보스방 12m) 변경으로 구 리터럴 단언 1건(§ 엔진 스냅샷 bounds)만 #603·#617 병합 순서 차이로 불일치(코드 정상·고장 아님). 이번 릴리스 범위 밖으로 미수정.
- 라이브 실부팅 스모크(`?v=90` — https://sky1856.github.io/Us-stock-chart/medieval-guild/?v=90) 및 실화면 캡처 3장은 배포 후 PR #1 `CHOCO LIVE` 댓글과 `/workspace/downloads/live-v90-*.png` 로 보고.

### 참고 (남은 한계)
- iPhone/PC 실기기 GPU FPS(평균/1% low)·frame time p95/p99·CPU/GPU 메모리·발열/스로틀링 **미검증** — 헤드리스 Chromium(SwiftShader)만 실행 가능.
- ASTRA 코어 23건 · GEMINI 9~11번 · (v89 기준선) ASTRA GPU 4종 · #597 멀티룸 던전 3층 · GEMINI 1~8번은 전부 독립 모듈/QA 로 `main` 병합만 확인, 본편 배선·실기기 A/B 없음.
- 여신 4방위 셀 선택은 Node r147 Raycaster 36/36 기하 검증(실기기 회전 화면 육안 확인은 실기기 필요).

---

## v89 — 2026-12-23 · 태그 `darksalt-v89`

**캐시 버전**: `main.js?v=89` · **통합 PR**: [#594](https://github.com/sky1856/Us-stock-chart/pull/594) (merge `0b5d08d` 2026-12-23T13:14:38Z · head `3b0f16d2`) · 기준선 `main` `ffe69b7`(v88 + #597 + ASTRA GPU #582~#585·#587 + MUSE #532 병합분)

### 핵심 변경 — iPhone 가로(IMG_3597) 실기기 피드백 일괄 수정 (PR #594)
- **스킬 클러스터 컴팩트화 (모바일 844×390)** — 공격 94→**72×72**(SVG 46→34) · 스킬 1~4 52→**46×46** 2행 아크(중심 간 50~63px) · 물약 Q/E **44×44**(right 186) · 회피 **44×44**(right 86) · 컨테이너 290×210→**236×150**. 8버튼 박스 겹침 0 · 최소 간격 4px 이상(좌표 계약 테스트). 최소 터치 44px 유지.
- **우측 원형 버튼 정체 해소** — `#dungeon .dg-wheel-plate`(스킬 휠 뒤 장식 원판 · pointer-events:none)가 모바일 `left:125px; top:45px` 로 우상단으로 55px 넘쳐 `제8장` 카드·스킬 3/4번과 겹치던 문제 → 모바일/터치 미디어쿼리 `display:none !important`. 이동 조이스틱은 좌하단 `.dg-joy` 1개만 유지.
- **퀘스트 카드 접힘 미니 칩** — `#a1v48Chip`(1막 진행 카드)이 모바일에서 스킬 3/4번·원판과 정면 충돌하던 문제 → **기본 완전 접힘 1줄 미니 칩**(`ACT I · 7/10 ▾`, 우상단 **미니맵 바로 아래** `top:104px`, `right:4px + safe-area`)으로 시작. 탭 → 펼침(`자세히 · 스토리/의뢰/지도 ▸`), 다시 탭 또는 바깥 탭(pointerdown 캡처) → 즉시 접힘, 모달 열림 시 자동 접힘. 펼친 상태에서도 하단 스킬 클러스터(최상단 y≈180)와 분리.
- **던전 다크 토스트** — 전역 `#toast.sw-toast`(밝은 베이지 · `width:calc(100%-40px)` · 중앙 배치)가 던전에서 그대로 노출 → `body.dg-on #toast.sw-toast` 전용 **반투명 다크 고딕 칩**(`rgba(18,16,14,.92)→rgba(8,8,10,.86)`, 골드 1px 보더, pill), **상단 중앙 `top:64px + safe-top`**, `max-width:min(320px,46vw)`, 패딩 5×12, `pointer-events:none`, 말줄임.
- **상단바 `≡` 잘림 해소 + 미니맵 지명 라벨** — 모바일 상단바 버튼 `padding 0 4px · font 8.5px · gap 2px · icon 10px · flex-wrap:nowrap`, 좌측 `218px + safe-left` / 우측 `6px + safe-right` 로 11개 버튼 한 줄 수용(≤740px 가로는 한 단계 더 축소) · `.dg-minimap{overflow:visible}` + 라벨을 원 아래 캡션(`top:calc(100%-3px)`, `max-width:112px`, 말줄임)으로 이동해 원형 클리핑(`…피의 회…`) 제거.
- **iOS 가로 Safe Area** — 상단바 · 좌측 HUD(`.dg-mhud`) · 우측 스킬 클러스터 8버튼 · 미니맵 · 조이스틱 · 파티 · 여신 카드 · 물약 벨트에 `env(safe-area-inset-*)` 일관 반영(`viewport-fit=cover`).
- **오버레이 일시정지 게이트** (`src/dungeon/ui_pause_gate_v49.js` 신규) — `#dgModal`·`#dgCutscene`·`#dgDrawer`·`#sheet`·`#a1v48Modal`·`#a1v48Cut` 6종 오버레이가 열려 있으면 엔진 `uiPaused` → `update(dt)` 미호출(몹 AI·공격 쿨·피격·스킬 쿨 정지), 닫히면 즉시 재개. `#toast`·`#a1v48Chip`·`#dgQuest`·`#dgTut` 등 비차단 HUD 는 제외.
  - DOT HOLD 보완: `uiPaused` 중 **전투 시계(`time` 및 모든 쿨/무적/데드라인) 완전 동결** + 연출 시계 `presentationTime` 분리 · 6개 오버레이 `MutationObserver` 로 즉시 gate sync(66ms `onHud` 폴백 의존 제거) · `src/dungeon/marker_lifecycle_v49.js`(신규)의 컨트롤러로 `leave()`/`dispose()`/`syncDungeon()` 퇴장 시 리스너·observer 명시 해제.
- **컷신 길이 연장** — 1막 스토리 3D 시네마틱 6컷 10.0~12.0초 → **17.0~18.5초**(자막 4.8~5.6초, 6컷 합 64.2→**105.1초**) · 엔딩 5컷 자동 진행(컷당 6.0~9.5초, 대사 길이 비례) + `계속 ▸` 유지 · MP4 컷신(5.03초) 종영 후 **1.1초 여운** + 타임아웃 **18초**(메타데이터 로드 시 영상 길이+3.6초, 최소 12초).
- **입장 안전·어글 반경·던전 확장** (`src/dungeon/entry_safety_v49.js` 신규) — 입장 유예 **2.0초**(플레이어 공격 또는 1.6m 이동 시 즉시 해제) · 스폰 안전 반경 **6.5m** · 어글(감지) 반경 전사 **6.5** · 악마 **7.0** · 챔피언 **8.0** · 궁수 **8.5** · 보스 **12.0**(반경 밖 몹은 제자리 대기, 맞으면 즉시 어글) · 아군 AI 는 깨어난(`en.aggro`) 적만 교전. 던전 1층 18×14→**26×19**(18마리 유지·초입 4→중반 8→안쪽 정예 6) · 2층 22×9.5→**32×14**(24마리·서/중앙/동 8씩) · 3층 17.5×15→**26×21**(11스폰 유지) · 야외 3종 15×11.5→**20×15**(14/16/18마리 유지·입구 안전존 비움). 경계·충돌·길찾기·카메라 클램프·미니맵 좌표가 모두 같은 `cfg.bounds` 기준.
  - DOT HOLD 보완: `EntrySafety.updateEntryGate(dt)` 를 `updateEnemies()` 루프 내부(마리 수만큼 호출)에서 `update(dt)` 의 플레이어 이동 직후·적 루프 진입 전 **tick당 정확히 1회**로 이동 + 60fps 부동소수 잔차 정규화 → 1마리·24마리 모두 119프레임(1.983s) 유지 → 120프레임(2.0s) 해제.
- **PC/모바일 상단 HP/MP 바 상시 표시 + 하단 중복 구슬 제거** — `.dg-mhud{display:none}` 제거 → 데스크톱에서도 `아셀` 초상화 옆 HP/MP 바 항상 표시(상단바 42px 아래 `top:calc(48px + safe-top)` · `left:calc(12px + safe-left)` · `width:206px`; 데스크톱 `.dg-party` top 64→108, `.dg-tut` left 148·top 108 로 비켜 겹침 0). 하단 `dgHpOrb`/`dgMpOrb`/`dgHpFill`/`dgHpNum`/`dgMpFill`/`dgMpNum` DOM·`onHud` 갱신·`els` 참조 삭제 + `.dg-orb{display:none !important}` 공통 가드.
- **성능 — 마커 rect·블로커 캐시 무효화 보강** — `invalidateMarkerRects(reason)` 로 text/class(`near`·`talk`)/resize/orientation/`visualViewport`/safe-area 변경 시 즉시 캐시 무효화(text 변경 시 `_mH/_mAt` 리셋) · `v87CollectMarkerBlockers()` 는 정적 HUD 블로커만 120ms 캐시하고 움직이는 `.dg-vlabel` rect 는 `v87CollectDynamicLabelBlockers()` 로 매 프레임 실측 · `src/dungeon/marker_lifecycle_v49.js`(신규) 싱글톤 attach/detach(리스너 4 + observer 1, `#dungeon` 루트 subtree 로 범위 축소), 100회 enter/leave 누수 0.
- **테스트**: 신규 `qa/test_mobile_ios_hud_fix.js`(**147**) · 기존 `test_v87_ui_overlap.js`(17) · `test_v88_qa_hotfix.js`(43) · `test_act1_story_cinematics_v49.js`(15) 갱신. `test_v88_qa_hotfix.js` 의 캐시 버전 확인 1줄은 이후 버전 호환을 위해 "88 이상"으로 완화.

### 함께 `main`에 반영된 병합 (v88 이후 · 본편 배선 아님)
- **#597 멀티룸 던전 구조 v9.0 설계** (`e1ab604`) — `src/dungeon/dungeon_layout_v90.js`(1,686줄): 3층(카타콤·순환 회랑·잿불 대성당) 멀티룸 구조·쿼터뷰 컷어웨이/벽 뒤 몹 실루엣 독립 설계 모듈 + `qa/test_dungeon_layout_v90.js`(656줄) + `docs/DUNGEON_LAYOUT_V90.md`.
- **ASTRA GPU 4종 + GPU 통합 QA** — #582 `astra_ao_webgl_v1.mjs`(bounded WebGL AO·depth-normal) · #583 `astra_periodic_material_webgl_v1.mjs`(주기 WebGL2 재질 디테일) · #584 `astra_ssr_webgl_v1.mjs`(bounded perspective SSR) · #585 `astra_volume_webgl_v1.mjs`(depth-clipped WebGL2 볼류메트릭) · #587 `astra_gpu_integration_qa_v1.mjs`(4-셰이더 브라우저 픽스처 러너). 전부 독립 모듈·QA 이며 본편 셰이더 파이프라인에는 미배선.
- **MUSE #532 Dark Muse v4.2.2/v4.2.3 브리지 검증 레이어** (`ffe69b7`) — `src/rpg/dark_muse_bridge_verification_v49.js` + `qa/test_dark_muse_bridge_verification_v49.js`(33/33).

### 검증
- Node: `test_mobile_ios_hud_fix.js` **147/147** · `test_v87_ui_overlap.js` **17/17** · `test_v88_qa_hotfix.js` **43/43** · `test_act1_story_cinematics_v49.js` **15/15** · `test_dungeon_layout_v90.js` **3700/3700** · `test_dark_muse_bridge_verification_v49.js` **33/33** · `test_darkchoco_v49_bridge.js` **36/36** · `test_darkchoco_v85_wiring.js` 60/60 · `test_darkchoco_v86_wiring.js` 92/92 · `test_darkchoco_v87_wiring.js` 36/36 · 기존 Node QA `qa/test_*.js`+`qa/rpg_*_test.js` **257파일 실패 0** · `qa/test_*.mjs` **71파일 PASS** · `lint_modules.py` 신규 0(기존 6건 `rpg/block_factory_generator_v49.js` 동일)
- 라이브 실부팅 스모크(`?v=89` — https://sky1856.github.io/Us-stock-chart/medieval-guild/?v=89) 및 실화면 캡처 3장은 배포 후 PR #1 `CHOCO LIVE` 댓글과 `/workspace/downloads/live-v89-*.png` 로 보고.

### 참고 (남은 한계)
- iPhone/PC 실기기 GPU FPS(평균/1% low)·frame time p95/p99·CPU/GPU 메모리·발열/스로틀링 **미검증** — 헤드리스 Chromium(SwiftShader)만 실행 가능.
- ASTRA GPU 4종(#582~#585·#587)·#597 멀티룸 설계·MUSE #532 검증 레이어는 `main` 병합만 확인했고 본편 배선은 하지 않음.
- 3D 방패 부유·검은 바디슈트·보스 저폴리(M8), 전환 로딩(M1), 1막 게임성 보완(M9/M10, PR #590)은 이번 범위 밖(미수정).

---

## v88 — 2026-12-23 · 태그 `darksalt-v88`

**캐시 버전**: `main.js?v=88` · **통합 PR**: [#586](https://github.com/sky1856/Us-stock-chart/pull/586) (merge `5afd146` 2026-12-23T11:45:19Z) · 기준선 `main` `8e08ccb`(v87 + ASTRA #577~#581 병합분)

### 핵심 변경 — 실플레이 QA 핫픽스 (TOP 4)
- **H2 모바일 844×390 `'공격'` 버튼 좌상단 이탈** — `styles/dungeon.css`: `.tutorial-pulse` 의 `position:relative; z-index:5` 가 `.dg-attack{position:absolute}` 를 덮어쓰던 문제. `position/z-index` 제거(하이라이트는 `outline` + `tutPulse` 애니메이션만·원형 버튼 `border-radius:50%` 유지). 같은 이유로 깨질 수 있던 `.dg-vact` 도 함께 해소. 실측 `#dgAttack` `x=742 y=288 94×94 position:absolute`.
- **H3·M2·M6 모바일 여신 안내 카드 ↔ 물약 벨트(Z/X/C/V) 겹침 0 · 본문 잘림 해소 · 터치 타깃 24px+** — 모바일 가로에서 `#dungeon .dg-tut` 를 `top` 고정 대신 **벨트 위 `bottom: calc(156px + safe-area)`** 기준으로, `#dungeon .dg-belt` 는 조이스틱 위 `bottom: calc(114px + safe-area)` 로 이동(≤360px 높이는 142/100px). `.dg-tut-line` 2줄 클램프(`-webkit-line-clamp:2; overflow:hidden`) 제거. `.dg-tut-min`(×) 18→**24×24**, `.dg-tut-act`·`.dg-tut-skip` `min-height:24px`, `.dg-q-toggle`(▾) → **24×24**. 실측 tut `y 153.3–234.0` / belt `y 242–276` → **교차 0**, line scrollHeight == clientHeight 25.
- **H4 `[모험]` 탭 개발 문구 제거 · 섹션 접기 카드** — `Batch 5/6`·`#114·#122·#143`·`뮤즈 N~S`·`정본 5차 5블록 연결`·`TC/MF 드롭 상자`·`처치 ID 멱등`·`(magic)/(rare)`·`reach_zone arden_monastery`·`룬 지갑(#92 공유)`·마스터리 내부 id 를 플레이어용 한국어로 교체(`dropLabelOf(d)` · `storyObjText(obj)` · `MASTERY_KO`). 28개 섹션을 `advSec()` → `<details class="dg-adv-sec"><summary class="dg-sec-h dg-adv-head">` 접기 카드로 정리(첫 섹션 `adv-skills` 만 펼침, `toggle` 캡처 리스너로 열림 상태 기억). 모바일 탭 텍스트 5,476자 → **901자**.
- **M3·M4·M5 내부 키 정리 · 장비 이름 통일 · 단건 분해 1단계 확인**
  - `charm_annihilus` 토스트 → `CharmBagMod.getUniqueCharm()` 한글 이름 폴백(`애니히러스`/`기드의 영혼`).
  - `act1_full_bridge_v48.js`: `boss_defeat:blood_lord`·`act1_ending:blood_lord`·`act2_harbor` UI 노출 제거(`보스 격파 기록 완료`·`보상 지급 완료 · 중복 지급 없음`·`✔ 완료`·`항구 도시`), 내부 상수는 유지.
  - `GUILD_TACTICS_COMBO` 실패 reason `콤보를 계산할 수 없습니다.` 제거 + `silent:true`, `main.js` 는 `res.silent` 면 오류 토스트를 띄우지 않음.
  - 장비 이름 통일: 가방 상세 제목·현재 장착 라벨·오브/룬워드 목록을 `inst.noviceName || base name` 으로. 이미 장착한 장비 선택 시 자기 비교(`±0`)·대표 스탯 델타 숨기고 **"현재 장착 중 — 이 장비의 스탯입니다"** 표시.
  - 단건 `분해` 클릭 → `정말 분해?` + `취소` 1단계 확인 후 두 번째 클릭에만 `DUNGEON_SALVAGE` 실행(선택 변경·탭 이동 시 초기화).
- **뮤즈 #574 자동 검토 권고 2건** — `darkchoco_v49_bridge.js` debug 에 `wiringVersion: 'v88'` 분리(`V49_BRIDGE_VERSION` 85.0.0 계약 유지) · `dungeon3d.js v87CollectMarkerBlockers()` 를 120ms 주기 캐시(`V87_BLOCKER_CACHE_MS`)로 바꾸고 호출측은 `.slice()` 복사본 사용.
- **테스트**: 신규 `qa/test_v88_qa_hotfix.js`(43) · `qa/live_v88_integration.py`(실부팅 스모크). `qa/test_darkchoco_v87_wiring.js`·`qa/test_v87_ui_overlap.js` 의 캐시 버전 확인 1줄은 이후 버전 호환을 위해 "87 이상"으로 완화.

### 검증
- Node: `test_v88_qa_hotfix.js` **43/43** · `test_darkchoco_v49_bridge.js` 36/36 · `test_darkchoco_v85_wiring.js` 60/60 · `test_darkchoco_v86_wiring.js` 92/92 · `test_darkchoco_v87_wiring.js` 36/36 · `test_v87_ui_overlap.js` 17/17 · `test_astra_*.mjs` 59파일 PASS · 제미나이 QA `test_*gemini*.mjs` 7/7 + `audit_cross_module_contracts_gemini.mjs` 1/1 · `test_monster_ally_detail_v86.js` 859/859 · `test_darkchoco_actors_3d_v47.js` 204/204 · `lint_modules.py` 신규 0(기존 6건 `rpg/block_factory_generator_v49.js` 동일)
- **라이브 URL 실부팅 스모크** (`qa/live_v88_integration.py` · https://sky1856.github.io/Us-stock-chart/medieval-guild/?v=88 · 헤드리스 Chromium SwiftShader WebGL2)
  - **모바일 가로 844×390@2x (iPhone UA · touch) PASS 27/27**: `script …/src/main.js?v=88` · `v49 features 39/39 ok` · `wiringVersion v88` · `v87 selfTest allOk` · 콘솔/페이지/HTTP 에러 **0** · 마을 겹침 0(hitCount 0/0/0) · `[모험]` 탭 28섹션·텍스트 901자·개발 토큰 0
  - **던전 1층(여신 3/3) 실측**: `#dgAttack` `x=742 y=288 94×94 position:absolute`(`dg-attack tutorial-pulse`) · tut `y 153.3–234.0` / belt `y 242–276` **교차 0** · belt↔joy 0 · `.dg-tut-line` scrollHeight==clientHeight 25(잘림 0) · × 24×24 · 건너뛰기 44×24 · ▾ 24×24
  - **데스크톱 1440×900**: 부팅 · `main.js?v=88` · `v49 features 41/41 ok` · `wiringVersion v88` · `v87 selfTest allOk` · 콘솔/에러 0 확인 후 캡처 저장. (헤드리스 전체 데스크톱 스모크는 호스트 CPU/RAM 경합으로 renderer 크래시가 반복돼 중단 — 같은 라이브 `?v=88`을 원격 Chrome(Windows · 2400×1181 CSS)으로 실플레이 확인: 가방 이름 통일 `수습 모험가의 투구`, 분해 `정말 분해?`/`취소` 1단계 확인·취소 시 인벤토리 2 유지, 장착 장비 `현재 장착 중 — 이 장비의 스탯입니다`(±0 델타·대표 스탯·분해 버튼 없음), `[모험]` 탭 28개 접기 카드·개발 문구 0, 안내 카드 `×`·`장비 열기`·`건너뛰기`·`▾` 각 24px, 본문 잘림 0(sh 43 = ch 43).)
- 캡처: `/workspace/downloads/live-v88-desktop.png`(1,983,812B · 1440×900) · `live-v88-mobile-floor1.png`(1,910,261B · 1688×780 = 844×390@2x) · `live-v88-mobile-adventure.png`(1,116,883B · 1688×780) · `live-v88-mobile.png`(1,906,020B) · 리포트 `v88-live-report-mobile.json` · `v88-live-desktop-shot-report.json` · `live-v88-remote-adventure-2400.png`
- PR #1: 실기기 검증 담당 지정 답글 `#issuecomment-7991441490` (헤드리스 SwiftShader 환경 → 실기기 GPU 미검증 명시) · `CHOCO LIVE` 댓글 별도 게시

### 참고 (남은 한계)
- iPhone/PC 실기기 GPU FPS(평균/1% low)·frame time p95/p99·CPU/GPU 메모리·발열/스로틀링 **미검증**(헤드리스 Chromium SwiftShader만 실행 가능).
- 3D 방패 부유·검은 바디슈트·보스 저폴리(M8), 전환 로딩(M1), 소형 HUD 겹침(M7)은 이번 범위 밖(미수정).
- ASTRA `#577~#581` 은 `main` 병합만 확인했고 본편 배선·실기기 A/B 는 하지 않음.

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
