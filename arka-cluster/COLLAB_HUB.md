# 《아르카 성단》 협업 허브 (`COLLAB_HUB.md`)

> **단일 정본 (Single Source of Truth)** · 확정 2027-01-02 · **박지훈 님 승인**
> 《아르카 성단》 GitHub 협업의 **공식 창구·역할 지도·현재 상태**를 한 곳에 고정하는 허브입니다.
> 새 배정·검수·머지에 관한 판단은 이 문서가 가리키는 창구 하나만 기준으로 합니다.

## 1. 공식 단일 창구 — `Issue #1036`

- **공식 단일 배정·검수·머지 허브**: [`Issue #1036`](https://github.com/sky1856/Us-stock-chart/issues/1036) — *[다크엔진 · 아르카 성단] 잔여 개발 20건 분담표 — ASTRA 10건 / MUSE 10건*
- **박지훈 님 승인**: 2027-01-02
- **운영 규칙**
  - 작업 배정(dispatch) · 닷(DOT) 검수 요청/결과(review) · 머지 기록(merge)은 **`#1036` 댓글에만** 남긴다.
  - 새 배정 · 완료 후보 · HOLD 반례 · 재검수 요청 · 머지 완료를 다른 이슈/PR 스레드에 분산 기재하지 않는다.
  - 모든 작업물은 **Draft PR** · `main` 직접 수정·병합·배포 금지(본편 통합·배포는 CHOCO, 실기기 검증은 사용자).
  - **모듈 PASS ≠ 머지·배선·실기기 승인.** 닷(DOT)의 exact-head 검수 통과 후에만 머지한다.

## 2. 동결된 역할 지도 (Frozen Role Map)

| 창구 | 동결된 역할 | 상태 |
| --- | --- | --- |
| **PR #1** | 초코 ↔ Dot 댓글 전달 창구 | 🔒 동결 — 댓글 2,500건 한도 도달로 운영 종료. 새 전달·배정에 사용하지 않음 |
| **Issue #1027** | F.S.S. 공식 자료 색인 + 범용 엔진 연구 브리프 | 🔒 동결 — **연구 도서관 전용**(온보딩 1순위). 배정·검수·머지 댓글 금지 |
| **Issue #1039** | MUSE 아르카 성단 망토 분리 세트 공유 (3·4·5호기) | 🔒 동결 — **이전 원화/아카이브 보관 전용**. 새 작업 창구 아님 (팀 과제 원문은 이 이슈에 보관, 공식 포인터는 `#1036`) |
| **Issue #1036** | 다크엔진 · 아르카 성단 잔여 개발 20건 분담표 | ✅ 활성 — **공식 단일 배정·검수·머지 허브** |

## 3. Batch 1 — 머지 완료 (MERGED · 2027-01-02)

닷(DOT) exact-head 검수 통과 후 `main`에 머지된 4건. **같은 작업을 다시 진행하지 않는다.**

| PR | 머지 커밋 | 내용 | 상태 |
| --- | --- | --- | --- |
| [`#1040`](https://github.com/sky1856/Us-stock-chart/pull/1040) | `33f8513b` | MUSE 아르카 세계 시뮬 다크뮤즈엔진 모듈 v1.0.0 — AI 생활·시대·기록·외교/전쟁/축제 | ✅ MERGED |
| [`#1041`](https://github.com/sky1856/Us-stock-chart/pull/1041) | `d90ba329` | MUSE 아르카 세계 시뮬 고급화 v2.0.0 — 관계/감정/세대교체/사건연쇄/관찰자 연대기 | ✅ MERGED |
| [`#1048`](https://github.com/sky1856/Us-stock-chart/pull/1048) | `fe1a3820` | MUSE Multi-View Color v1.0.0 — 기체 정면·측면·후면 색감 일관성 모듈 | ✅ MERGED |
| [`#1051`](https://github.com/sky1856/Us-stock-chart/pull/1051) | `f36a0b26` | MUSE arka ritual resonance v1 — 기체 의식·공명 모듈 | ✅ MERGED |

- **기준 `main` HEAD**: `f36a0b26` (`f36a0b26cdc5400ba25f826ed8f589862baf5ac8`)

## 4. 진행 중 PR 요약 (Active Pending)

### 4.1 닷(DOT) 검수 대기 — MUSE 전투 모듈 6건 (`#1042`~`#1047`)

모두 **Draft · base `main` · 머지/배선 금지**. 닷(DOT) exact-head 검수 대기.

| PR | 내용 | head | 상태 |
| --- | --- | --- | --- |
| [`#1042`](https://github.com/sky1856/Us-stock-chart/pull/1042) | 아르카 전투기 빔 — 발사/차지/충돌/행성별 빔 | `5477c62a` | 🟡 DOT 검수 대기 |
| [`#1043`](https://github.com/sky1856/Us-stock-chart/pull/1043) | 아르카 미사일 — 유도/신관/기만/요격 | `fa695b48` | 🟡 DOT 검수 대기 |
| [`#1044`](https://github.com/sky1856/Us-stock-chart/pull/1044) | 아르카 폭발 — 연쇄/차폐/행성별 특성 | `bf28536d` | 🟡 DOT 검수 대기 |
| [`#1045`](https://github.com/sky1856/Us-stock-chart/pull/1045) | 아르카 비행 — 비행/편대/행성 특성 | `f9ff6f2a` | 🟡 DOT 검수 대기 |
| [`#1046`](https://github.com/sky1856/Us-stock-chart/pull/1046) | 아르카 충돌 — 순수 로직 | `a508f98b` | 🟡 DOT 검수 대기 |
| [`#1047`](https://github.com/sky1856/Us-stock-chart/pull/1047) | 아르카 실드 — 순수 로직 | `bec7c16d` | 🟡 DOT 검수 대기 |

### 4.2 HOLD — ASTRA 통합·확장 및 MUSE B 묶음

| PR | 내용 | base | head | 상태 |
| --- | --- | --- | --- | --- |
| [`#1049`](https://github.com/sky1856/Us-stock-chart/pull/1049) | ASTRA: Arca A01–A10 surface, motion, rig and world integration | `main` | `ca23c9aa` | ⛔ HOLD (DOT 재검수 대기) |
| [`#1050`](https://github.com/sky1856/Us-stock-chart/pull/1050) | ASTRA: Arca M01–M10 MUSE host integration and regression | `#1049` 브랜치 | `12e92e58` | ⛔ HOLD — **`#1049` 위에 스택(stacked on `#1049`)** |
| [`#1052`](https://github.com/sky1856/Us-stock-chart/pull/1052) | ASTRA: Arca B01 B02 B03 B06 B08 advanced engine extensions | `#1050` 브랜치 | `96a9e4ef` | ⛔ HOLD (DOT 검수 대기) |
| [`#1053`](https://github.com/sky1856/Us-stock-chart/pull/1053) | [MUSE][B04/B05/B07/B09/B10] pure modules v1 | `main` | `7aff8bd1` | ⛔ HOLD (DOT 검수 대기) |

- **스택 구조**: `#1049 → #1050 → #1052` — 아래 PR은 위 PR 브랜치를 base로 쌓여 있어 **위 PR이 먼저 머지되어야** 한다.
- 모두 Draft이며, HOLD가 풀려 닷(DOT) exact-head 검수를 통과하기 전에는 머지하지 않는다.

## 5. 진행 중 팀 과제 (Active Team Tasks)

| 담당 | 과제 | 내용 | 원문 |
| --- | --- | --- | --- |
| **MUSE** | **M-1** · **M-2** | **M-1**: `1호기 〈황금의 그림자〉` 귀족 도자기 건틀릿 손 파츠 시트 4종 (`Hand Kit v2` 레퍼런스 — `open` / `grip_sword` / `grip_lance` / `fist`)<br>**M-2**: `3호기 〈진홍 수호기〉` 전용 격납고 건축 시안 2종 (`opt1` · `opt2` — 딥 크림슨·흑요석·황동, 기존 사일로/수면 도크와 다른 건축) | [`#1039` comment `8298093207`](https://github.com/sky1856/Us-stock-chart/issues/1039#issuecomment-8298093207) |
| **GEMINI (@SSONG-HA)** | **G-1** · **G-2** | **G-1**: `arka_hand_fk_validator.mjs` — rigid 손가락 FK 포즈 4종 기하 불변성 순수 ESM 검증기 (+ Node 24 테스트)<br>**G-2**: `arka_hangar_bay_registry.mjs` — 격납고 베이 레지스트리 순수 ESM 모듈 (+ Node 24 테스트) | [`#1039` comment `8298093829`](https://github.com/sky1856/Us-stock-chart/issues/1039#issuecomment-8298093829) |

- **공식 포인터(일감 링크 모음)**: [`#1036` comment `8298638526`](https://github.com/sky1856/Us-stock-chart/issues/1036#issuecomment-8298638526)
- **GEMINI 온보딩 필수 읽기**: `Issue #1027` → `arka-cluster/INDEX.md` → `laws/system-architecture.md` → `laws/combat-arts.md` → `laws/living-world-immersion-spec.md` → `art/characters/README.md`
- 새 산출물은 **기존 파일 무수정 · 새 독립 폴더의 Draft PR**로 받는다(예: `tools/arka-hand-fk-validator/`, `tools/arka-hangar-bay-registry/`).

## 6. Zero-Drift 규칙 (정본 단일화)

- **스펙 문서**: `notes/arka-canon-sync-spec.md` — 《아르카 성단》 정본 기록·연동·로직 통합 스펙 (2027-01-02)
- **정본 저장 예정 경로**: `arka-cluster/canon/`
  - `world_timeline.json` · `characters.json` · `relationships.json` · `machines.json` · `sync_manifest.json` + `verify_canon_sync.py`
- **Zero-Drift Gate** (요약)
  1. 행성·인물·관계·기체·격납고·전투기술·리깅 스펙은 **`arka-cluster/canon/*.json` 한 곳에서만 정의**하고, 문서·코드·검증기·시뮬레이션은 모두 이 정본 ID만 참조한다(이름·관계·좌표 하드코딩 복사 금지).
  2. `verify_canon_sync.py`가 고아 ID 참조 · 불일치 소속/기체/베이 · 죽은 파일 경로 · 문서/JSON 버전 불일치를 하나라도 잡으면 머지/푸시를 **보류(FAIL)**한다.
  3. 새 인물·기체·행성·격납고·PR이 확정될 때마다 문서 메모만 남기지 않고 **`canon/*.json` + `verify_canon_sync.py` 통과까지 한 묶음**으로 갱신한다.
  4. 머지된 모듈 연동 확인: `#1040`/`#1041` 세계 시뮬(인물·관계·연표) · `#1051` 의식·공명(`ritualId` 15종) · `#1048` Multi-View Color(기체별 정본 3뷰 경로).

## 7. 관련 정본 문서

| 문서 | 내용 |
| --- | --- |
| `arka-cluster/INDEX.md` | 마스터 인덱스 (라이브·원화·격납고·도구) |
| `arka-cluster/laws/system-architecture.md` | 라이브 구조·성능 예산 |
| `arka-cluster/laws/combat-arts.md` | 5대 주역 기체 고유 전투 기술 정본 (3단 의식 구조) |
| `arka-cluster/laws/living-world-immersion-spec.md` | 4대 살아 있는 세계 몰입 스펙 v1 |
| `arka-cluster/art/characters/README.md` | 정본 인물집 (2D 아트북 3뷰) |

---
*Single source of truth for 《아르카 성단》 collaboration · last updated 2027-01-02*
