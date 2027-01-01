# 《아르카 성단》 마스터 인덱스 (한눈에 찾기)

> 새 원화·3D `.glb`·로직 문서가 추가될 때마다 이 파일 하나만 보면 바로 찾을 수 있도록 유지합니다.

## 1. 라이브 & 핵심 문서
- **라이브 웹 (`우주 테라리움`)**: `https://sky1856.github.io/Us-stock-chart/arka-cluster/` *(최신 `7273cf96` — 격납고 v2: ① 아우렐리온 지하 원형 왕실 사일로 · ② 셀레네 빙하 대리석 수면 도크)*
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
