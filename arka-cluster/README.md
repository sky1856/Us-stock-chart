# 《아르카 성단》 ARKA CLUSTER — 독립 3D 리빙 월드

> "이건 게임이 아니야 — AI가 실제 사는 새로운 세계." · 성좌주 박지훈 님 · 2027-01-01 창건
> 공개 주소: `https://sky1856.github.io/Us-stock-chart/arka-cluster/`

## 격리 원칙
- 이 폴더(`arka-cluster/`)는 《다크 솔트》(`medieval-guild/`) · `ai-quant/` · `hq/` · 루트 `index.html` 과
  파일·스크립트·스타일·데이터를 일절 공유하지 않는다.
- Three.js 는 저장소의 vendored r147 사본을 이 폴더 안 `vendor/three.min.js` 로만 두고 쓴다.
- 원화는 정본 PNG 를 1600×900 경량 `.webp` 로 변환해 `art/` 에 둔다.

## 파일 구성
| 경로 | 역할 |
| --- | --- |
| `index.html` | 화면 골격 (배지 · 라벨 레이어 · 드로어 · 연표 · 필 바 · **신의 버튼 바 · 속삭임 토스트 · 각성 오버레이** · 라이트박스) |
| `styles.css` | 박물관급 글래스 UI · 모바일 바텀시트 · 기체 도감/인물 도감/세계관 카드 · 신의 버튼 레일/캡슐 · 각성 오버레이 · 연대기 카드 · 시네마틱 피니싱 |
| `app.js` | Three.js 씬(4대 항성계 · 아르카 게이트 · 항행 항로 · **은하수 띠 + 다층 별 필드**), 카메라 리그, 신의 버튼 5종, UI 렌더링 |
| `shaders/planet-shaders.js` | **DarkEngine Core 3D 셰이더** — 행성 4계층 절차 PBR(대륙·바다 스페큘러·구름·대기 림·고리 그림자·밤 도시 불빛) · 항성 플라즈마/프레넬 림/아나모픽 플레어 · 고리 동심원/카시니 간극 · 게이트 시머/성진 입자 |
| `hangar/hangar.js` · `hangar/hangar.css` | **격납고 v2(멀티 베이)** — ① 아우렐리온 지하 원형 왕실 사일로(천창 God-rays · 2단 캣워크 · 유압 정비 암 4대 IK) + 1호기 〈황금의 그림자〉 v4.1 통합 마스터(21.0 m · HandKit v2.4-cowl · 2인승 콕핏 v3 · 별에너지 코어 · 2단계 광배 GS_V4_Halo 1겹↔6겹 · 2톤 실크) · ② 셀레네 빙하 대리석 수면 도크(거울 수면 평면 반사 · 아치 리브 10기 · 슬릿 빛 빔 · 레일 암 2대) + 2호기 〈백은의 새벽〉 v4.3(해치 절단본·절차 초승달 광배·은청 실크 베일 7페탈·새벽의 장창) + 파츠 조립/분해 슬라이더 · 해치 2분할 슬라이드 · 순차 조립 9.8s · 파츠 토글 · 배경 4종(아우렐리온) |
| `models/*.glb` · `models/unit2_*` | 격납고 로드용 모델 — **1호기 v4.1 통합 마스터 1파일**: `golden_shadow_v4_1_master.glb`(23.61 MiB · 21.0 m · 1,103,064 tri · `body_shell`·HandKit v2.4-cowl·전완 커프 v3·`GS21_Interior_v4`(2인승 콕핏 v3)·`GS21_AbdomenCoreV2`(별에너지 코어 Ø1.92 m)·`sword_socket`(대검 v4.1)·`GS_V4_Halo`(2단계 광배)·Idle/Walk/TwilightDraw) / 2호기: `unit2_silver_dawn_body_v4_3_hatch_sliced_compressed.glb`(8.25 MiB · 165,880 tri) · `unit2_halo_{shapes.json,tex.png,glow.png}` + 압축 리포트 JSON |
| `art/aurelion/{palace,city,landscape}.webp` | MUSE 아우렐리온 행성 원화 3종(1400px · q80 경량) — 사일로 후면 곡면 배경 스크린(cover 크롭 + DOF 블러 + 비네트) |
| `vendor/GLTFLoader.js` | Three.js r147 GLTFLoader (EXT_texture_webp · KHR_mesh_quantization · KHR_materials_emissive_strength 네이티브) |
| `laws/system-architecture.md` | **시스템 아키텍처 문서** — DarkEngine Core 렌더 예산(3광원·FBO 0·transmission 0), 셰이더 계층, 아스트롤라베 UI, QA API, 최신 커밋 |
| `physics/orbital-engine.js` | **물리엔진 1단계** — 케플러 타원 궤도(`dθ/dt = h/r²`) · 게이트 위상 맥박 동기 · 시간의 호흡(⏸·1×·5×·30×) · 성진 관성 패럴랙스 · 항로 우물 가속 |
| `physics/cloth-suspension.js` | Verlet 실크 베일(15×10) · 임계 감쇠 콕핏 서스펜션 스프링(ζ 1.00, 0.08초 침하) · 각성 기동 의식 2D 도해 시퀀스 |
| `physics/whisper-engine.js` | ② 속삭임 — 항성계별 징조(비정본) · AI 주민 반응 풀 · 금지명 가드 |
| `living-world/living-world-core.js` | **살아 있는 성단 코어** — DOT PR #1038 `DarkEngine Living World v1`(VERSION 1.0.0) 독립 어댑터. 일일 교역 원장(수지 보존 불변식) · 시간 압축 · 기체 생애 타임라인 · `save()`/`restoreLivingWorld()` 재생 복원 |
| `living-world/arka-living-definition.js` | 승인 정의 — 거점 5(4대 항성계 + 아르카 게이트) · 교역로 8(외곽 순환 4 + 게이트 항로 4) · 기체 5 · 출처 3(정본 `user-reviewed` + 시뮬레이션 `fictional`) · 비정본 시뮬레이션 사건 8 |
| `living-world/living-world-adapter.js` | 호스트 어댑터 — 자동 관측 운용 기록(상한 320건) · 수동 기록 · 출처/직위 연결 · 3대 검증(`verify()`) |
| `data/staff-roster.js` | **부하 · 실무진 12개 직위 로스터(draft)** — `characters/relationships.md §2` 원문 그대로(고유 이름 미확정 → `draft · 이름 미확정`) · 교역/정비 로그 담당 슬롯 매핑 |
| `laws/physics-contract.md` | MUSE `rigid_body_physics_v1` v1.1.0(#1030) · ASTRA 발 접지 IK(#1027/#1028/#1029) · Refiner v4/리타게터 **어댑터 계약** |
| `laws/living-world-adapter.md` | DOT PR #1038 `Living World v1` 어댑터 계약 표면 · 출처/비정본 분리 · 검증 항목 |
| `data/world-data.js` | 정본 세계 데이터 — 4대 항성계 · 오리지널 인물 7인(박물관 인물 도감 서술) · **기체 5기체(MACHINES)** · 세계관(WORLDVIEW) · 관계도 · 연표 · 법칙 · 제1화 · 완성 단계 · 성격 AI 슬롯 |
| `vendor/three.min.js` | Three.js r147 (저장소 vendored 사본) |
| `art/**/*.webp` | 정본 원화 경량 변환본 (기체 통일 화보 5 · 설정화 도감 보드 4 · 조종석 단면 1 포함) |
| `art/muse-v2/*.webp` | **MUSE arka-roster-v2 대표 화보 3장** (#8283715165) — `machines-5-v2`(전체 성단·기체 도감 상단 파노라마) · `main-4-v2`(인물·관계도 상단 주역 4인) · `subordinates-4-v2`(12직위 로스터 옆 대표 부하 4인 세로 타로) |
| `art/machines/archive/*.webp` | 구버전 기체 원화 보관 (정본 뷰 비노출 · 삭제 금지) |

## 4대 항성계 (세계 안의 무대)
| | 항성계 | 진영 | 광색 |
| --- | --- | --- | --- |
| ① | 아우렐리온 Aurelion | 황혼 왕국 아르카디아 | 샴페인 골드 · 앰버 (`#e8c47a`) |
| ② | 셀레네 Selene | 새벽 공화국 | 펄 화이트 · 브러시드 실버 · 아이스 시안 (`#b8e4f5`) |
| ③ | 카르카도스 Carcados | 변경 자유 봉건령 | 슬레이트 티얼 · 강철 블루 (`#5ea8b4`) |
| ④ | 이드라 Idra | 심연 기록소 | 옵시디언 · 자수정 (`#9b7cc4`) |

세계 안의 인물은 오리지널 캐릭터다 — 카이로스 · 세레나(아우렐리온), 루시안 · 루미아(셀레네),
변경 공방 장인 · 항로 관측지기(카르카도스), 아르카 게이트 기록관(이드라).
세계 밖 제작자(초코 · 뮤즈 · 아스트라 · 닷)는 이 세계의 주민이 아니므로 항성계·주민 데이터에 넣지 않는다.

## 기체 도감 (MACHINE CODEX · 5기체)
| # | 기체 | 진영 | 구분 | 전고 | 공명 |
| --- | --- | --- | --- | --- | --- |
| ① | 〈황금의 그림자〉 Golden Shadow | 아우렐리온 | 정본 확정 | 19.0m | 카이로스 + 세레나 |
| ② | 〈백은의 새벽〉 Silver Dawn | 셀레네 | 정본 확정 | 18.5m | 루시안 + 루미아 |
| ① | 3호기 〈진홍 수호기〉 Crimson Guardian | 아우렐리온 | 정본 원화 PASS · 설정 미확정 | 미확정 | 미확정 |
| ③ | 4호기 〈카르카도스 공방기〉 Carcados Artisan Frame | 카르카도스 | 정본 원화 PASS · 설정 미확정 | 16.2m | 미확정 |
| ④ | 5호기 〈이드라 기록자〉 Idra Archivist | 이드라 | 정본 원화 PASS · 설정 미확정 | 18.8m | 미확정 |

- 하단 필 바 `기체 도감` 탭 → **#1039 정본 원화(.webp) 5기체** 도감. 상단 `정본 5기체 라인업`(가로 스크롤) · 진영 필터(`전체 · 아우렐리온 · 셀레네 · 카르카도스 · 이드라`) · 5기체 카드(정본 정면 대표 컷 610×768 2열 초상 · 정본/설정 미확정 배지 · 5색 스와치 · `#1039 정본 PASS` 표기).
- 기체 상세: **정본 파츠 뷰어** — `01 정면 · 02 측면 · 03 후면 · 04 무기 · 05 광배 · 06 망토/베일`(+ `▦ 분리 시트`) 전환 버튼과 크게 보기(라이트박스) · 기사로봇 디테일 제원(통일 제원 표 + 정본 문서 기준 구조 해부 메모) · **2인승 탑승 구조 요약**(`arka-cockpit-cutaway-sheet.webp` 단면도 연계 + 승무 정원·콕핏·공명 시트·해치·서스펜션·스케일) · 디자인 노트 · 관련 인물/항성계 바로가기.
- 3~5호기는 정본 원화 #1039 PASS가 확정됐으나 전담 조종사·별의 신부·최종 출력 등 서사 설정 문서 갱신 대기 상태이며, 확정되지 않은 수치는 지어내지 않고 `미확정`으로 표기한다.
- **탑승 구조**: 승무 2인 — 흉부 중앙 파일럿 콕핏(약 1.85~2.0m × 2.2~2.4m, 1.78m 조종사) + 목 뒤 공명 시트(1.65m 별의 신부) · 흉갑 도자기 패널 슬라이드 해치 → 보딩 브리지 · 3단 서스펜션 · 캐노피/광학 센서 어레이.
- 데이터 계약(닷 `Issue #1027`): 인물·파트너·기체 독립 ID + `pilotIds`/`partnerId`/`relationIds`, `canonStatus: 'canon' | 'draft'`, `effectiveEra`, `sourceRef`, 연표 `inWorldEra` vs `realWorldDate` 분리.
- 구버전 보관: `art/machines/archive/` (silver-dawn · imperial-guard-mech · golden-shadow-settei 구 화풍본).

## 세계관 · 인물 도감 · MUSE 성격 AI 슬롯
- `전체 성단` 패널: 세계 정체성(우주 테라리움) · 3대 법칙(유물 · 공명 · 선악 없는 진영 온도) · 4대 항성계 구도와 갈등 축 · 아르카 게이트 · 성단 연표 요약 · 완성 단계 · 운영 4원칙 · 미술 기준.
- 인물 상세: 정본/가칭 배지 · 성격 기질 · 말투/신념 · 과거의 흔적 · 공명 기체와의 인연 · 핵심 관계(기체/인물/항성계 바로가기) · MUSE 슬롯 파라미터(`loyalty / curiosity / resonanceBias`) 해설. 미확정 3인(변경·기록소)은 이름·과거사를 지어내지 않고 "미확정 초안"으로 표기.
- `data/world-data.js` 의 `museSlot()` 이 인물마다 독립 슬롯을 만든다 (`status: 'slot_ready'`, `mounted: false`).
  참조 구조: `PR #926 dark_salt_light_ai_v1` · `PR #932 dark_salt_living_village_v1` — 코드 import 없이 데이터 계약만 맞춘다.

## 3D 우주 배경 — 은하수
- 흑요석 남색 바탕 위에 은은한 **은하수 밴드**(다중 옥타브 노이즈 성운 + 성간 먼지 띠 + 미세 항성 먼지)를 하늘 셰이더에 절차적으로 그린다. 과한 보라/네온 없음.
- 별 필드 5층: 원경 3,200 + 중간 340 + 은하 띠 성진 3,000 + 띠 주변 900 + 앵커 광채 120(미세 4방향 광선) — 따뜻한 아이보리/금빛과 쿨 실버/청백의 별빛 온도 차이.

## 물리엔진 1단계 + 신의 버튼 5종 (2027-01-01)
- **케플러 타원 궤도**: 이심률 `e 0.055~0.183` · 장반경 `a` · 각운동량 보존 `dθ/dt = h/r²` (RK2 미드포인트) · 궤도 링도 진짜 타원으로 교체. 모든 공전 주기는 아르카 게이트 위상 맥박(8초)의 정수배로 양자화(공명 `k = 7~16`).
- **성진 관성 패럴랙스**: 카메라 회전·줌 각속도를 임계 감쇠 스프링으로 지연 → 별 층별 `uLayer(0.55~1.32)` 미세 NDC 오프셋.
- **항로 광자 펄스 우물**: `D(x) = x − (well/k)(1 − e^{−kx})`, 게이트 항로 `well 0.55` → 게이트 부근 2.22× 가속, 끝 1.03× 감속.
- **실크 베일 · 콕핏 서스펜션**: 2D Canvas Verlet 15×10(150 입자 · 제약 527) · `1/60s` 고정 스텝 · 임계 감쇠 스프링 `ω₀ 12.5 rad/s · ζ 1.00` → 착지 임펄스 4.8 m/s 시 최대 침하 **0.136 m @ 0.078–0.080 s**, 오버슈트 0. WebGL 컨텍스트 무간섭.
- **신의 버튼 5종** (연표 바 옆 미니멀 글래스 레일 · 모바일은 연표 위 가로 캡슐):
  1. **시간의 호흡** `⏸ · 1× · 5× · 30×` — 궤도 · 항로 펄스 · 게이트 맥박 · 성단 시계(신력 452년·일차) 동시 연동
  2. **속삭임** — 항성계에 징조 1줄 + AI 주민 반응 토스트/라벨 표식 · 로그 누적(비정본)
  3. **관측** — 선택한 항성계/인물/기체 궤도(작은 공명 표식)를 카메라가 부드럽게 추적 · 드래그하면 자동 해제
  4. **각성** — 콕핏 해치 개방 → 1.78m 별의 기사 → 1.65m 별의 신부 탑승 → 공명 광배 점등 → 기립·착지 서스펜션(6.5초 타임라인)
  5. **기록** — 현재 성단 시각·배속·선택 대상·징조 로그를 스냅샷 카드로 `localStorage` 봉인 (목록 열람/삭제)
- **강체 물리 비복제**: 충돌·임펄스 솔버는 MUSE `rigid_body_physics_v1` v1.1.0(#1030 Draft) 소관이며, 아르카는 `laws/physics-contract.md` 어댑터 계약만 명시한다.

## 완성 단계
1차 창건 · 2차 목표 〈황혼의 서약〉 (#8281743737) · 3차 목표 〈새벽의 문〉 (#8281776942) — 1·2·3차 완성 단계.

## 살아 있는 성단 — Living World v1 (DOT PR #1038 어댑터 · 2027-01-02)
- 하단 필 바 **`살아 있는 성단`** 탭(관측 드로어)에서 3대 데이터 레이어를 본다. 게임 UI 아님 — 성좌주가 유리병 바깥에서 내려다보는 **관측 기록**.
1. **① 살아 있는 성단 — 교역로 자원 수지**: 거점 5(4대 항성계 + 아르카 게이트) · 교역로 8(3D 씬의 외곽 순환 ①→②→③→④→① 4 + 게이트 항로 4) · 하루 생산 116 = 소비 116. 일일 원장은 `before + produced === after + consumed + overflow` 보존 불변식을 강제한다. 거점별 재고 · 생산/소비 · **부족(unmet)** 과 교역로 **개통/차단** 상태(차단 사유 포함)를 표시. 하루 생산 잔고의 잉여만 방향 수송하고 당일 재수출은 하지 않는다. 소유권 · 항로 개폐 · 기체 위치/관할은 **출처 고정 사건**만 바꾼다.
2. **② 원거리 시간 압축**: 기존 **시간의 호흡**(`⏸·1×·5×·30×`)과 직접 연동 — 성단일 `floor(day)` 이 증가할 때마다 원장이 하루씩 전진한다(1× 0.5일/초 → 30× 15일/초). `집중 항성계`는 24시간 **시간별 시각 지표**(`trafficIndex`, 절차적·시각 전용 — 경제·정본 상태 불변), 원거리 항성계 + 게이트는 **일 단위 압축** 재고로만 관측.
3. **③ 기체 생애 기록**: 기체 5기 탭 — **운용 시간 · 마모 · 정비 · 부품 교체 · 소유권/위치 이력**을 한 타임라인에 `고정 사건`(출처) / `가상 기록`(절차적) 출처 표기와 함께 보여 준다. 시간이 흐르면 자동 관측 운용(4~8h · 정기 정비 · 30일마다 부품 교체)이 결정적으로 쌓이고(상한 320건), `운용 8시간 기록 · 정비 −4.0% · 부품 교체 기록` 버튼으로 수동 기록을 더한다.
4. **⑤ 기록 스냅샷 + 이벤트 재생 복원**: `기록`으로 봉인하면 연대기 스냅샷에 `living: {version, definitionId, day, serviceLog}`이 함께 저장되고, 카드의 **복원** 버튼이 `restoreLivingWorld()`로 출처 사건과 기록을 재생해 같은 상태를 되돌린다(임의의 소유권/항로 주장은 복원 시 무시됨).
- **출처 분리 표기**: 정본 문서(`relationships.md §2` · `machines/*.md`) = `user-reviewed`, 시뮬레이션 사건(항로 차단/재개 · 시험기 이동) = `fictional · 비정본`. 생산·소비·재고 수치는 관측용 절차적 값이며 정본 설정 수치가 아니다.

## 부하 · 실무진 12개 직위 로스터 (`draft`)
- 정본 출처 `characters/relationships.md §2` — ① 아우렐리온 4직위(의장 근위대장 · 수석 기체 정비관 · 정비 보조원 2~3인 · 왕실 전령·궁정 서기) · ② 셀레네 3직위(공화국 기체 정비 총괄 · 의회 기술 서기·보좌관 · 고고도 관제사·통신원) · ③ 카르카도스 3직위(변경 공방 장인 · 공방 도제·부품 운반원 · 항로 관측지기) · ④ 이드라 2직위(아르카 게이트 기록관 · 기록 보조·사서).
- 고유 이름이 미확정인 직위는 전부 **`draft · 이름 미확정`** 배지로 표기하며 임의 이름을 지어내지 않는다. 기존 가칭 인물 3인(`forge_master` · `route_keeper` · `gate_archivist`)은 성격 AI 슬롯과 연결된다.
- **인물·관계도 탭** — 12직위 로스터(항성계별 그룹 · 소속/상관 · 일과/소문 역할 · 연계 기체 링크) + 대표 부하 4인 원화. **항성계 상세** — 해당 항성계 부하 슬롯. **기체 상세** — 정비·관측 담당 슬롯. **살아 있는 성단** 교역/정비 로그 — 거점별 교역 기록 슬롯 · 항로 관측 슬롯 · 기체별 정비·관측 슬롯(누르면 관계도 로스터의 해당 직위로 이동).

## MUSE arka-roster-v2 대표 화보 (`art/muse-v2/`)
- MUSE PR #1 `#8283715165` · `arka-roster-v2.zip`(SHA256 일치 검증) — 1980~90년대 일본 수채 아트북 화풍 · 100% 독립 창작. v1(`#8283665954`) 대신 v2 3장을 라이브 대표 화보로 연결하였다. 기존 `art/machines/*` 원본·구버전은 삭제하지 않았다.
- `machines-5-v2.webp`(2288×1088) — **전체 성단** 상단 히어로 기준 화보(기체 도감은 #1039 정본 원화로 교체 완료 · 기록 보존).
- `main-4-v2.webp` — 주역 4인 MUSE v2 기준 화보(인물·관계도에서는 정본 3뷰 교체 후 기준 화보로 보존).
- `subordinates-4-v2.webp` — 부하 4인 대표(정본 3뷰 `수령 대기` 배지 유지 · 12직위 로스터 섹션).

## QA 메모
- 헤드리스(swiftshader) 1440×900 · 390×844 에서 console error/warning 0, WebGL 컨텍스트 손실 0.
- URL 쿼리 `?view=overview|aurelion|selene|carcados|idra|living|relations|machines|episode`, `?machine=golden-shadow&plate=0`, `?awaken=1` 로 특정 화면을 바로 열 수 있다.
- QA API: `window.__arka.openMachine(id)` · `select(key)` · `stats()` · `physics()` · `verifyKepler()` · `godText()` · `setTimeScale(i)` · `whisper()` · `toggleObserve()` · `openAwaken(id)` · `sealChronicle()` · `restoreChronicle(id)` · **`livingState()` · `livingView(focus,hour)` · `livingAdvance(days)` · `livingFocus(sysId)` · `livingRig(rigId)` · `livingService(kind, rigId)` · `livingVerify()`**.
- 살아 있는 성단 검증: `__arka.livingVerify()` → 500일 수지 보존 불변식 위반 0 · 재고 범위 이탈 0 · 90일 일괄 압축 = 90회 1일 스텝 = 7일 예산 재개(13배치) 완전 일치 · 시간별 시각 지표만 변할 때 경제/정본 상태 불변 · 생애 기록 재생 복원 일치 · 자동 기록 24일→40일 연속성 일치.
- 물리 검증: `__arka.verifyKepler()` 12 궤도 전수 `pass` (periodRelErr ≤ 8e-8 · arealFluxVar ≤ 1.23e-3 · analyticMaxThetaErr ≤ 1e-6 rad).
- 실기기 검증 한계: 실제 iPhone Safari FPS·발열은 미측정(헤드리스 swiftshader는 ~9–15 fps로 dt 클램프 0.05s에 걸려 시뮬레이션이 실시간보다 느리게 진행됨). 각성 타임라인은 실시간 dt(≤0.10s)로 진행해 느린 기기에서도 제때 완료. ASTRA `#1024/#1026/#1028`·MUSE `#1030` 모듈 연동 전의 독립 절차적 표현이다.

## DarkEngine Core 시각 고급화 패스 (2027-01-02 · `08e9f4aa`)
- **행성 4계층**: 절차 PBR 지표면(사파이어 바다 스페큘러 반짝임 vs 무광 대륙·빙관) + 낮/밤 경계선 앰버·청록 에어글로우 + 밤쪽 수도·항구 도시 불빛 클러스터 + 독립 회전 구름층 + 얇은 프레넬 대기 헤일로. 고리 행성은 **표면에 드리운 고리 그림자**와 고리 위 **행성의 그늘**을 셰이더로 계산한다.
- **항성**: 플라즈마 대류 난류 셰이더 + 시스템별 온도 림(샴페인 골드 · 사파이어/실버 · 청록/구리 · 자수정) + 부드러운 코로나 + 가로로 얇은 아나모픽 플레어.
- **아르카 게이트**: 극세 이중 샴페인 골드 링 + 중심 투과 금빛 시머(opacity 0.12~0.18, 검은 도넛 금지) + 떠다니는 230개 극세 황금 성진 입자.
- **아스트롤라베 UI**: 다층 옵시디언 글래스(+SVG 노이즈 5.5%) · 브러시드 티타늄 1px 베벨(`mask-composite`) · 이중 L-브래킷 · 연표 바 미세 천문 눈금 · `tabular-nums` · 활성 탭 샴페인 언더라인 · GPU 합성 전환.
- **불변식**: 실광원 2개 + PMREM 환경맵 1개(3광원 예산) · 추가 FBO 0 · `transmission` 0. `check_invariants` 167/167 · `verifyKepler` 12/12 · `livingVerify` PASS · 콘솔 0 · `ctxLost 0`.
- 화보 클로즈업 QA API: `__arka.closeUpPlanet('aurelion')` · `__arka.closeUpInfo()`. 상세 구조는 `laws/system-architecture.md`.

## 정본 원화 교체 패스 (#1039 정본 PASS · 2027-01-02)
- **정본 원화 `.webp`**: `art/canon/machines/unit-{1..5}/` (`front/side/back/weapon/halo/cloak|veil/sheet` — 정면·파츠 max 768px, 시트 max 1600px, q=86) · `art/canon/characters/{kairos,serena,lucian,lumia}/` (`front/side/back/sheet`).
- **기체 도감**: 1호기 〈황금의 그림자〉 · 2호기 〈백은의 새벽〉 · 3호기 〈진홍 수호기〉 · 4호기 〈카르카도스 공방기〉 · 5호기 〈이드라 기록자〉 — 정본 정면 대표 컷 + 파츠별 전환 버튼(01 정면 · 02 측면 · 03 후면 · 04 무기 · 05 광배 · 06 망토/베일) + 분리 시트 + 디테일 제원 + 2인승 탑승 구조 요약.
- **인물·관계도**: 주역 4인(카이로스 · 세레나 · 루시안 · 루미아) 정본 3뷰 + 3뷰 시트 전환. 부하 4인(황금 근위대장 · 은빛 서기 · 청록 대장장이 · 심연 기록관)은 `정본 3뷰 수령 대기` 배지와 MUSE v2 기준 화보를 유지한다.
- **스타일**: 다크엔진 옵시디언 글래스 + 이중 L-브래킷(`.de-panel`) · `#1039 정본 PASS` 출처 표기.
- **검증**: `scripts/check_invariants.py` 167/167 PASS · `verifyKepler()` 12/12 PASS · `livingVerify()` PASS · 콘솔 error/warning 0 · `ctxLost` 0.

## 격납고 v2 — 행성별 정본 건축 2종 (2027-01-02 · `7273cf96`)

- **진입 흐름**: 성단 화면에서 `① 아우렐리온` 선택 → `◈ 행성 진입 — 격납고 1호기 〈황금의 그림자〉` / `② 셀레네` 선택 → `◈ 행성 진입 — 격납고 2호기 〈백은의 새벽〉` (드로어 상단 인라인 CTA + 드로어 닫힘 하단 중앙 CTA 둘 다 베이별 문구·테마 전환) → 카메라가 대상 행성 궤도로 급강하 → 대기권 글로우(아우렐리온 금빛 / 셀레네 빙청 `#descentFx.selene`) → 격납고. `← 성단으로 복귀`(또는 `Esc`) 시 진입 직전 카메라 각도·거리·배속을 완전 복원(격납고 체류 중 성단 시간 정지).
- **① 아우렐리온 · 지하 원형 왕실 사일로** (`AURELION · UNDERGROUND ROYAL SILO`): R 46 m · H 29 m 원통 다크 콘크리트·리브 48 + 황동 트림 12 · 2단 원형 철제 정비 캣워크(y 9.4 / 18.8 · 난간·작업등) · 원호 계단 4기 · 상단 원형 천창(R 13.2 · 하늘 디스크 · 황금빛 사선 God-rays 3기) · 옅은 바닥 미스트 · **거대 유압 정비 암 4대**(하단 좌우 + 상단 좌우 행거 · 2링크 IK). 탑재: 1호기 v4.3 해치 절단본 + 대검 v4.1 + 콕핏 v2(**머티리얼별 병합 364→18 메시**) + 천문 광배(헤어라인 6겹·오라 0.14) + 2톤 실크 날개천. 배경 4종(`격납고` 기본 = 흑요석 성단 역광 / `궁전`·`도시`·`풍경` = `art/aurelion/*.webp` 후면 곡면 스크린).
- **② 셀레네 · 빙하 대리석 수면 도크** (`SELENE · GLACIAL MARBLE WATER DOCK`): 직사각 슬레이트 거울 수면 + **저비용 평면 반사 RT(320×180 · 3프레임 주기) + Fresnel 셰이더**(transmission 0) · 중앙 백금 드라이독(상단 y 0 · 뱃머리 챔퍼 · 도킹 클램프 6) · 곡선 은빛 아치 리브 10기 · 프로스트 대리석 벽면 + 수평 밴드 3단 · 슬릿 천창 9기 + 달빛 볼류메트릭 빔 4기 · 수변 산책로·난간 · **벽면 레일형 유압 암 2대**(수평 캐리지 이동 + 2링크 IK). 탑재: **2호기 〈백은의 새벽〉 v4.3** `models/unit2_silver_dawn_body_v4_3_hatch_sliced_compressed.glb`(8.25 MiB · 165,880 tri — 원본 22.42 MiB `compress_glb.py --preset high`) + 절차 초승달 천문 광배(압출 47,986 tri · 천문 도식 0.34 · 별 피니얼 5 · 오라 0.14) + 은청 2톤 실크 베일 7페탈(아이스 헴 자수) + 절차 새벽의 장창(04-lance.png 실측 대체본 · 17.9 m).
- **파츠 조립 시스템 (`notes/arka-hangar-assembly-spec.md`)**: 두 베이 동일 조작.
  - `분해 ↔ 조립` 슬라이더 0→100% — 몸체 중앙 · 대검/장창 외곽 · 광배 후상방 · 베일 후방 · **흉부 해치 좌우 2분할 슬라이드 개방**(`hatch_door_L/R.position.x = ±1.06 m · easeInOut`). 100%에서 콕핏·유압 레일·앰버 홀로그램 노출.
  - `◇ 흉부 해치 열기 / 닫기` 독립 토글 · `▶ 순차 조립 재생` 9.8 s(① 몸체 착지 → ② 해치 밀폐 → ③ 광배 점등 → ④ 베일 펼침 → ⑤ 대검/장창 장착) · 파츠 ON/OFF 칩 7종(2호기 `장창` 라벨) · 3D 파츠 탭 선택 카드.
  - **정비 암 연동**: 시퀀스 구간과 `explode` 값에 따라 암이 **실제 파츠 월드 좌표**를 2링크 IK 로 추적(아우렐리온: 해치→광배→베일→대검 / 셀레네: 좌 암 해치→광배, 우 암 베일→장창 + 레일 캐리지 z 이동).
- **성능 패스**: 콕핏 v2 367 정적 메시 → 머티리얼별 병합 **18 메시**. 1호기 조립 188 calls · 375,779 tri · 100% 분해+해치 개방 **203 calls · 418,053 tri · ctxLost 0**(기존 549 calls). 셀레네 조립 119 calls · 247,804 tri · 분해 137 calls · 257,324 tri · ctxLost 0(모바일 93 calls · 246,184 tri).
- **렌더 예산**: 실광원 2개(Directional + Ambient) + PMREM 스튜디오 환경맵 1개(베이별 웜/쿨) · `transmission` 0. 셀레네 베이 활성 중에만 320×180 반사 RT 1개(3프레임 주기). 한 렌더러 · 한 씬만 프레임.
- **QA API**: `__arka.enterHangar(bay?) · exitHangar() · hangar()` / `window.ARKA_HANGAR.enter('aurelion'|'selene') · setExplode(v,{immediate}) · setHatch(bool) · playSequence() · stopSequence() · seekSequence(t, pause) · setPart(id,on) · selectPart(id) · setBackdrop(id) · setView({theta,pitch,dist,ty}) · resetView() · stats() · debugNodes() · dbg()`.
- **검증**: `check_invariants.py` 167/167 PASS · `verifyKepler()` 12/12 · `livingVerify()` PASS · 로컬 헤드리스 1440×900 / 390×844 HUD 중첩·이탈 0 · 콘솔 오류 0. 캡처 `downloads/arka-silo-aurelion-{desktop,exploded,sequence,mobile}.png` · `downloads/arka-dock-selene-{desktop,exploded,mobile}.png`.
- **한계**: 실제 iPhone Safari FPS·발열·로드 시간 미측정(헤드리스 Chromium + SwiftShader). 셀레네 수면 반사는 저해상 RT·3프레임 주기·리플 왜곡의 근사 평면 반사. 2호기 장창은 절차 3D 대체본, 천문 도식은 2D 캔버스, 베일은 씬 절차물, 콕핏은 해치 절단본 내장 기본 2인승. SwiftShader 1440×900 반복 스크린샷 캡처 중 간헐적 컨텍스트 손실이 관찰됐으나(해치 개방 측정·캡처 시 ctxLost 0) 복구 리스너로 재업로드 구현.
