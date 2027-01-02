# 《아르카 성단》 마스터 인덱스 (한눈에 찾기)

> 새 원화·3D `.glb`·로직 문서가 추가될 때마다 이 파일 하나만 보면 바로 찾을 수 있도록 유지합니다.

## 1. 라이브 & 핵심 문서
- **라이브 웹 (`우주 테라리움`)**: `https://sky1856.github.io/Us-stock-chart/arka-cluster/` *(최신 `5b49c268` — 격납고 v2 + **4대 몰입 키트** 라이브 통합: ① WebAudio 공간 사운드 4 프리셋 · ② 행성 시간대·날씨 · ③ 만화책 연대기 · ④ 시간의 흔적)*
- **아키텍처·로직 정본**: `laws/system-architecture.md`
- **3대 법칙 · 연대기 · 리빙 월드**: `laws/` · `chronicles/timeline.md`
- **인물 관계망 · 부하 12직위**: `characters/relationships.md`
- **라이브 정본 원화 (`.webp`)**: `art/canon/machines/unit-{1..5}/` (`front/side/back/weapon/halo/cloak|veil/sheet`) · `art/canon/characters/{kairos,serena,lucian,lumia}/` (`front/side/back/sheet`) — 기체 도감·인물 관계도 탭 연결 (#1039 정본 PASS)
- **정본 반영 화면**: 기체 도감(정본 5기체 라인업 · 파츠 6뷰 전환 · 분리 시트 · 기사로봇 디테일 제원 · 2인승 탑승 구조 요약) · 인물·관계도(주역 4인 정본 3뷰 PASS · 부하 4인은 `정본 3뷰 수령 대기` 배지 + MUSE v2 기준 화보 유지 — 05·06 정본 3뷰는 수령 완료, 다음 배포에서 반영)

## 2. 정본 기체 5종 (`art/machines/canon-complete/`)
- **1호기 `〈황금의 그림자〉`**: `unit-1/` (분리 6종 + `sheet_unit1.png`) · **실물 3D `.glb`**: `downloads/golden-shadow-3d-canon/` (`raw` / `v4` / `v4_1` 진행 중)
- **2호기 `〈백은의 새벽〉`**: `unit-2/` (무광배 3뷰 + 긴 창 + 초승달 광배 + `sheet_unit2.png`)
- **3호기 `〈진홍 수호기〉`**: `unit-3/` (맨몸 3뷰 + 대검 + 십자 광배 + 진홍 망토 + `sheet_unit3.png`)
- **4호기 `〈카르카도스 공방기〉`**: `unit-4/` (맨몸 3뷰 + 타공 대검 + 아스트롤라베 광배 + 망토 + `sheet_unit4.png`)
- **5호기 `〈이드라 기록자〉`**: `unit-5/` (무베일 본체 3뷰 + 오르간 + 3중 링 + 보라 베일 망토 + `sheet_unit5.png`)

## 3. 정본 인물집 (`art/characters/canon/`, 상세 표: `art/characters/README.md`)
- **01 `카이로스`**: `canon/kairos/` (`#8285276934`, ✅ 2D PASS)
- **02 `세레나`**: `canon/serena/` (`#8285403281`, ✅ 2D PASS)
- **03 `루시안`**: `canon/lucian/` (`#8285573554`, ✅ 2D PASS)
- **04 `루미아`**: `canon/lumia/` (`#8285601689`, ✅ 2D PASS)
- **05 `황금 근위대장`**: `canon/aurelion-captain/` (`#8285755496`, ✅ 2D PASS)
- **06 `은빛 서기`**: `canon/selene-scribe/` (`#8285781330`, ✅ 2D PASS)
- **07~08 (`청록 대장장이` · `심연 기록관`)**: `Issue #1039` 수령 대기 *(부하 3 작업 중!)*

## 4. 공용 3D 도구 (다른 프로젝트와 공유)
- **GLB Refiner v4/v4.1**: `tools/darkengine-glb-refiner/refine_glb.py`
- **거대 기체 모션 리타게터**: `tools/darkengine-giant-retargeter/`
- **런타임 브리지(4층 실크 오간자)**: `tools/darkengine-runtime-bridge/`

## 5. 격납고 v2 — 행성별 정본 건축 2종 (2027-01-02 · `7273cf96`)
- **진입**: 성단 → `① 아우렐리온` → `◈ 행성 진입 — 격납고 1호기 〈황금의 그림자〉` / `② 셀레네` → `◈ 행성 진입 — 격납고 2호기 〈백은의 새벽〉` (드로어 상단 · 하단 CTA 둘 다 베이별 문구·테마 전환) → 대기권 글로우(아우렐리온 금빛 · 셀레네 빙청) → 격납고 → `← 성단으로 복귀` 시 카메라·배속 완전 복원.
- **① 아우렐리온 · 지하 원형 왕실 사일로** (`AURELION · UNDERGROUND ROYAL SILO`): R 46 m · H 29 m 원통 다크 콘크리트·리브 48 + 황동 트림 12 · 2단 원형 철제 캣워크(y 9.4 / 18.8 · 난간·작업등) · 원호 계단 4기 · 상단 원형 천창(R 13.2 · 하늘 디스크 · 황금빛 사선 God-rays 3기) · 옅은 바닥 미스트 · **거대 유압 정비 암 4대**(하단 좌우 + 상단 좌우 행거 · 2링크 IK). 탑재: 1호기 v4.3 해치 절단본 + 대검 v4.1 + 콕핏 v2(**머티리얼 병합 364→18 메시**) + 천문 광배(헤어라인 6겹 · 오라 0.14) + 2톤 실크 날개천. 배경 `격납고(기본)/궁전/도시/풍경` = 후면 곡면 스크린(기존 기능 보존).
- **② 셀레네 · 빙하 대리석 수면 도크** (`SELENE · GLACIAL MARBLE WATER DOCK`): 직사각 슬레이트 거울 수면(x ±26 · z −36..36) + **저비용 평면 반사 RT(320×180 · 3프레임 주기) + Fresnel 셰이더**(transmission 0) · 중앙 백금 드라이독(상단 y 0 · 뱃머리 챔퍼 · 도킹 클램프 6) · 곡선 은빛 아치 리브 10기 · 프로스트 대리석 벽 · 슬릿 천창 9기 + 달빛 빔 4기 · 수변 산책로·난간 · **벽면 레일형 유압 암 2대**(수평 캐리지 이동 + 2링크 IK). 탑재: **2호기 〈백은의 새벽〉 v4.3** (`unit2_silver_dawn_body_v4_3_hatch_sliced_compressed.glb` 8.25 MiB · 165,880 tri — 원본 22.42 MiB `compress_glb.py --preset high` 압축) + 절차 초승달 천문 광배(압출 47,986 tri · 천문 도식 0.34 · 별 피니얼 5 · 오라 0.14) + 은청 2톤 실크 베일 7페탈 + 절차 새벽의 장창(원화 실측 대체본).
- **조작·연동**: 분해↔조립 슬라이더 · 흉부 해치 2분할 슬라이드(1안) · 순차 조립 9.8s(① 몸체 착지 → ② 해치 밀폐 → ③ 광배 점등 → ④ 베일 펼침 → ⑤ 대검/장창 장착) 동안 정비 암이 **실제 파츠 위치를 추적**해 장착 · 파츠 ON/OFF 7종(2호기 `대검→장창` 라벨) · 파츠 선택 카드 · QA `seekSequence(t, pause)`.
- **성능**: 1호기 콕핏 v2 367 정적 메시 → 머티리얼별 병합 18 메시. 해치 오픈 상태 **549 → 203 draw calls**, `ctxLost 0`. 셀레네 수면 도크 119 calls · 247,804 tris(반사 패스 별도 320×180). 1호기 조립 188 calls · 375,779 tris. 실광원 2 + PMREM 환경맵 1 · transmission 0.
- **검증**: `check_invariants` 167/167 · `verifyKepler` 12/12 · `livingVerify` PASS · 로컬 헤드리스 1440×900 / 390×844 HUD 중첩 0 · 콘솔 오류 0 · 캡처 `downloads/arka-silo-aurelion-{desktop,exploded,sequence,mobile}.png` · `downloads/arka-dock-selene-{desktop,exploded,mobile}.png`.

## 6. 4대 몰입 키트 — 라이브 통합 (2027-01-02 · `5b49c268`)
- **모듈 위치**: `immersion/` — `spatial_audio.js` · `diurnal_weather.js` · `aging_shader_patch.js` · `chronicle_book.js`(=`tools/arka-immersion-kit` 원본 ES 모듈 4종 그대로) + `immersion-controller.js`(클래식 브리지 · UI · 상태) + `immersion.css`. `index.html` 이 CSS 1장 · 스크립트 1개를 추가하고 `app.js` 가 `ARKA_IMMERSION.bind(ctx)` · `tickCluster/tickHangar` · `onHangarEnter/onHangarExit` 로 연결.
- **우상단 몰입 레일(`#immRail`) 3버튼** — 데스크톱 `top 62 right 16` · 모바일 `top 54 right 8`(아이콘만). 패널은 레일 아래(데스크톱 `top 124`, 모바일 `top 106`)에 펼쳐지며 하단 연표·필·신의 버튼과 겹치지 않게 `max-height` 제한(내부 스크롤). 드로어 열림·클로즈업·대기권 전환 중 숨김.
- **🔊 공간 사운드** (`spatial_audio.js`): 버튼 클릭 전까지 AudioContext 미생성 · `muted:true`(자동재생 정책 · 콘솔 경고 0). 클릭 1회로 `unlock()`(iOS 무음 1샘플 버퍼) 후 프리셋 재생. 문맥별 크로스페이드 — 성단 `cluster` · 1호기 `aurelion_silo` · 2호기 `selene_dock` · **`순차 조립 재생` 시작과 동시에 `mech_boot`(9.8s 부트 스웰) → 종료 시 해당 격납고 프리셋 복원** · 구간 트리거 `hydraulic/resonance/droplet`. 외부 음원 0(순수 WebAudio).
- **🌦️ 행성 시간대·날씨** (`diurnal_weather.js`): 천창 시각 슬라이더(0~23.75h) · 자동 동기(시간의 호흡 ⏸0 / 1×0.5h/s · 5×1.5h/s · 30×4h/s — 1× 하루 48초) · 셀레네 전용 `맑음/강설/성진`. **기준 시각(아우렐리온 새벽 05:30 · 셀레네 심야 00:00)+맑음 = 승인 룩(4bf0eb37)과 정확히 동일**(델타 블렌드). 황혼·정오·심야·강설에서 주광/보조광 색온도·세기·노출·안개 거리·미스트·천창 빔 색/불투명도·수면 동심원 파문(`uRippleIntensity`)·눈/성진 파티클(760점 · 추가 텍스처 0)이 변한다. 실광원 추가 0(2기 유지) · `transmission` 0.
- **📖 만화책 연대기** (`chronicle_book.js`): 정본 연표 5장(서막 초제국 붕괴 → 제1화 침묵의 성소)을 첫 실행 시 자동 시드 + `📷 현재 장면 봉인`(WebP 0.8 · 960px) · `순차 조립` 완료 시 자동 1장(`maintenance_complete` · `simulation`). `inWorldEra`(신력) / `realWorldDate`(현실 ISO) 분리 · 3줄 문학 서사 · `localStorage` 안전 저장(쿼터 시 스냅샷 벗김→오래된 장 덜기→메모리). `⑤ 기록` 드로어에 `📖 만화책 연대기 펼치기` 버튼 연결(기존 봉인/복원 100% 보존).
- **🕰️ 시간의 흔적** (`aging_shader_patch.js` + 경량 `localStorage` `arka.cluster.immersion.traces.v1`): 1·2호기 몸체(셸) PBR 머티리얼에 `onBeforeCompile` 1겹 — `wear/soot` = 생애 기록 `rigState().wear` + 방문(`(n−1)·40`) + 조립(`+100`) → `fromLivingWear`. 추가 텍스처 0 · `transmission` 0 · 컴파일 누락 0. 흔적 스토어 = 방문/조립/봉인 횟수 · 마지막 방문 · 행성별 시간/날씨(재방문 시 복원) · 최근 로그 40건. 시간 패널의 `🕰️ 시간의 흔적` 섹션에 통계·최근 흔적 표시.
- **검증(로컬 헤드리스 1440×900 · 390×844 · SwiftShader)**: 세션 5개 **73/73 PASS** — A 성단+연대기 25 · B 아우렐리온 황혼 13 · C 순차 조립 9.8s 동기·자동 봉인 9 · D 모바일 13 · E 셀레네 강설/성진 13. 전 세션 `err 0 / warn 0 / reqfail 0 / ctxLost 0` · UI 중첩 0 · 모바일 `scrollWidth 390` · `check_invariants` 167/167 · `verifyKepler` 12/12 · `livingVerify` PASS.
- **캡처**: `downloads/arka-immersion-live-cluster.png` · `arka-immersion-live-hangar.png` · `arka-immersion-live-chronicle.png` · `arka-immersion-live-mobile.png` · `arka-immersion-live-selene-snow.png`.
- **한계(정직 기록)**: iPhone Safari 실기기 오디오 언락·스피커 음색·FPS/발열 미측정(헤드리스는 null-sink + 수치 기준). SwiftShader 소프트웨어 렌더에서 **오디오 재생 + 장시간 대형 씬(1호기 375k tri) + 다른 베이 전환**을 한 세션에 몰아넣으면 간헐적 ctxLost가 관찰되어, QA는 세션을 분리해 각각 `ctxLost 0`으로 측정했다(실기기 GPU 해당 없음). 에이징은 프레넬 림 + 절차 노이즈 근사(실제 메시 모서리/UV 검출 아님). 인물 관계망의 시간 변화(관계선 색온도·굵기)는 이번 통합 범위 밖.
