# 《다크 솔트》 CHANGELOG

`medieval-guild/index.html` 의 `src/main.js?v=` 캐시 버전 기준. 버전 태그는 차트분석기 태그와 겹치지 않게 `darksalt-vNN` 을 사용한다.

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
