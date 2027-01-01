# 《아르카 성단》 마스터 인덱스 (한눈에 찾기)

> 새 원화·3D `.glb`·로직 문서가 추가될 때마다 이 파일 하나만 보면 바로 찾을 수 있도록 유지합니다.

## 1. 라이브 & 핵심 문서
- **라이브 웹 (`우주 테라리움`)**: `https://sky1856.github.io/Us-stock-chart/arka-cluster/` *(최신 `abdfc1b0` — 아우렐리온 격납고)*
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

## 5. 아우렐리온 격납고 (2027-01-02 · `abdfc1b0`)
- **진입**: 성단 → `아우렐리온` → `◈ 행성 진입 — 격납고 1호기` (드로어 상단 · 하단 CTA) → 대기권 글로우 → `AURELION · HANGAR BAY 01` · `← 성단으로 복귀` 시 카메라·배속 복원.
- **1호기**: v4.3 해치 절단본 7.71 MiB + 대검 v4.1 4.94 MiB + 콕핏 v2 1.51 MiB(해치 개방 `open>0.02`에서 v1 좌석 대신) + 천문 광배(헤어라인 동심 링 6겹 · 오라 0.14) + 2톤 실크 날개천(펄 아이보리/허니골드).
- **조작**: 분해↔조립 슬라이더 · 흉부 해치 2분할 슬라이드 토글(1안) · 순차 조립 9.8s · 파츠 ON/OFF 7종 · 파츠 탭 선택 카드 · 배경 `격납고(기본)/궁전/도시/풍경`.
- **검증**: `check_invariants` 167/167 · `verifyKepler` 12/12 · `livingVerify` PASS · 라이브 캡처 `downloads/arka-hangar-live-{entry,assembled,exploded,mobile}.png`.
