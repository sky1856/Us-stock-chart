# QA 리포트 — 《다크 솔트》 (DARK SALT)

실행 2026-12-18 · 브랜치 `choco/medieval-guild-mvp` · 엔진 `src/fsm.js` 실제 import

## 1. 불변식·시나리오 (qa/run.html) — 27/27 PASS

| # | 항목 | 결과 |
|---|---|---|
| 01 | 초기 상태 은화 300 · 빚 3000 · 신뢰 30 · TITLE | PASS |
| 02 | 시작 → HUB · 소문 진열 · 장부 첫 줄 · 튜토리얼 확답 | PASS |
| 03 | 매입 시 은화 차감·화물 증가 | PASS |
| 04 | 은화 부족 매입 거부 | PASS |
| 05 | 적재 초과 매입 거부 (브리프 불변식) | PASS |
| 06 | 어떤 매입 후에도 적재 무게 ≤ 마차 칸 | PASS |
| 07 | 보유 초과 매도 거부 | PASS |
| 08 | 신뢰+위압 ≤ 160 (음수·상한) | PASS |
| 09 | 가격 공식: 살트미어 소금 매입 6.24 | PASS |
| 10 | 소문 파문 −30% 적용 | PASS |
| 11 | 신뢰 40 미만 정보 등급 잠금 | PASS |
| 12 | 수요 포화로 매도가 하락 | PASS |
| 13 | 겨울 수로 폐쇄 | PASS |
| 14 | 같은 도시로 출발 거부 | PASS |
| 15 | 여정 생성(정산 id·남은 턴) | PASS |
| 16 | 이동 해소 후 SETTLE·도시 변경 | PASS |
| 17 | 정산 멱등(두 번 확정 → 1회 지급) | PASS |
| 18 | 원장 합계 = 은화 변화 | PASS |
| 19 | 정산 후 화물 0 · 턴 증가 · 수요 회복 | PASS |
| 20 | 계약 이행 시 신뢰 상승·계약 정리 | PASS |
| 21 | 파기 시 위약금·명성 후과 | PASS |
| 22 | 15턴 종료 → ENDING(파산) | PASS |
| 23 | 같은 시드·같은 입력 → 같은 결과(결정론) | PASS |
| 24 | 15턴 플레이 내내 은화 ≥ 0 · 적재 ≤ 칸 · 명성 ≤ 160 | PASS |
| 25 | 단계에 없는 인텐트 거부 | PASS |
| 26 | 5상태 + TITLE/ENDING 전이표 정의 | PASS |
| 27 | 시드 난수 상태 저장·복원 | PASS |

## 2. 밸런스 시뮬레이션 (100판)

정책 AI(소문 미사용, 계약·복화·호위 사용):

| 지표 | 값 |
|---|---|
| 상환(cleared) | **62판** |
| 파산(bankrupt) | **38판** |
| 평균 상환 시점 | 12~13턴 |
| 평균 종료 은화 | 868 은화 |
| 평균 남은 빚 | 576 은화 |

> 기획 목표(파산 25~35%)에 근접. 소문을 매입하는 사람은 예상 시세 우위로 더 여유가 있다.
> 조정 내역은 `docs/ADR.md` ADR-04.

## 3. 화면 검수 (실화면 캡처)

| 파일 | 뷰포트 | 내용 |
|---|---|---|
| `downloads/guild-mvp-mobile.png` | 844×390 | 대륙 위 이동 중인 3D 마차·말·호위, 상단 바 + 하단 독 |
| `downloads/guild-mvp-desktop.png` | 1440×900 | 같은 장면, 넓은 시야(카메라 radius 27) |
| `downloads/guild-mvp-title.png` | 844×390 | 황동 천구가 떠 있는 대륙 타이틀 |
| `downloads/guild-mvp-market.png` | 844×390 | 우측 드로어(시장) — 월드가 가려지지 않음 |
| `downloads/guild-mvp-portrait.png` | 390×844 | 세로 보조 레이아웃(바텀 시트) |

검수 항목: 390/844 폭에서 `document.scrollWidth == innerWidth`, HUD 무겹침, 카드 텍스트 오버플로 0, 드로어 열림 시 `setViewOffset`으로 도시가 드로어에 가리지 않음.

## 4. 격리

```
$ git diff --name-only origin/main...HEAD
medieval-guild/...   (전부 이 폴더)
$ python3 qa/csv2json.py --check      ✅ 152행 동기
$ python3 qa/lint_modules.py          ✅ 모듈 12개 통과
$ bash qa/isolation_check.sh          ✅ medieval-guild/ 밖 변경 0
```

---

# 스케일 업 1단계 리포트 — 대륙·도시·NPC·마차 진화 3D 확장

실행 2026-12-18 · 브랜치 `choco/medieval-guild-scale-up` (origin/main `951dcc3` 기반)

## 1. 불변식·시나리오 (qa/run.html) — 29/29 PASS

기존 27건 전부 PASS에 신규 2건 추가:

| # | 항목 | 결과 |
|---|---|---|
| 28 | 마차 진화 — 적재 20 → 28 → 36칸 (3D 마차 등급과 동기화) | PASS |
| 29 | 마차 진화 — 새 칸수에서도 적재 초과 가드가 산다 | PASS |

100판 밸런스 시뮬: 파산 38 · 상환 62 (기존 균형 유지).

## 2. 3D 월드 실측 (headless Chromium)

| 항목 | 기준 | 실측 |
|---|---|---|
| 걷는 주민 | 도시당 8명 이상 | 40명 (5×8) |
| 범선 | 3척 순항 | 3 |
| 라이벌 상단 마차 | 2대 | 2 |
| 마차 등급 진화 | 0→1→2 즉시 반영 | 확인 |
| 그림자 | PCFSoft 주광 | on (2048) |
| 콘솔 오류 | 0 | 0 (모바일/데스크톱) |

## 3. 화면 검수 (실화면 캡처)

| 파일 | 뷰포트 | 내용 |
|---|---|---|
| `downloads/guild-scale-mobile.png` | 844×390 | 3배 대륙 타이틀 — 만·숲·산맥·5도시·천구 |
| `downloads/guild-scale-desktop.png` | 1440×900 | 같은 장면 광각 |
| `downloads/guild-scale-desktop-travel.png` | 1440×900 | 아르덴 근접 — 연질 그림자·화로·흉벽·라이벌 마차 |

## 4. 격리

```
$ bash qa/isolation_check.sh origin/main   ✅ medieval-guild/ 밖 변경 0
$ python3 qa/csv2json.py --check           ✅ CSV·JSON 동기
$ python3 qa/lint_modules.py               ✅ 통과
```

---

# 스케일 업 2단계 리포트 — 전술·해상 무역·엔딩 판결문

실행 2026-12-18 · 브랜치 `choco/medieval-guild-scale-2` (origin/main `d742801`, PR #70 머지 후)
변경 범위: `medieval-guild/` 안 15개 파일 (+ `src/verdict.js` 신규). 본편 파일 수정 0건.

## 1. 불변식·시나리오 (qa/run.html) — 37/37 PASS

기존 29건 전부 PASS에 신규 8건 추가:

| # | 항목 | 결과 |
|---|---|---|
| 30 | 해상 항로 — 살트미어↔카스텔 로쉬 전용, 육로 2턴·해상 1턴 | PASS |
| 31 | 해상 항로 — 출항·트립 생성(vessel=ship), 없는 구간 거부 | PASS |
| 32 | 해상 사건 — 해상에는 해적·풍랑만, 육로에는 전술 습격 | PASS |
| 33 | 전술 습격 — 돌격(위압 40)은 전리품·화물 무손실, 약하면 화물 22% 손실 | PASS |
| 34 | 전술 습격 — 미끼(화물만 8%) · 회유(은화 45만, 신뢰 불변) · 은화 없으면 회유 잠금 | PASS |
| 35 | 해상 정산 — 대량 수송 보너스(단위×0.6%, 상한 15%)로 육로보다 순이익 큼 | PASS |
| 36 | 판결문 — 칭호 규칙 4종(파산·바다의 여우·피의 소금왕·깨끗한 길드장) | PASS |
| 37 | 판결문 — 15턴 엔딩에 결정 로그가 시간순으로 실리고 칭호가 붙는다 | PASS |

## 2. 밸런스 시뮬레이션 (정책 AI)

| 구간 | 판 | 파산 | 상환 | 평균 은화 | 평균 남은 빚 |
|---|---|---|---|---|---|
| 100판 (기본 시드) | 100 | 43 | 57 | 834 | 630 |
| 300판 (시드 3군) | 300 | 121 (40%) | 179 (60%) | 843 | 612 |
| 300판 · 전술 습격 끔 | 300 | 127 (42%) | 173 (58%) | 853 | 652 |

- 새 위험층(전술 습격)을 켠 쪽이 오히려 파산이 6판 적다 — 돌격 전리품이 손실을 상회한다. 1단계(38%, 100판)와의 차이는 100판 표본오차(±5%p) 안이다.
- 조정 내역은 `docs/ADR.md` ADR-10~13. (습격 확률 45%→12%, 회유 70→45 은화, 돌격 실패 손실 35%→22%, 미끼 12%→8%로 내리며 300판 기준 41~44% → 40%로 수렴)

## 3. 3D 월드 실측 (headless Chromium · WebGL)

| 항목 | 기준 | 실측 |
|---|---|---|
| 해상 항로 커브 | 살트미어↔카스텔 양방향 | 2개 (부표 26개, 등 9개) |
| 플레이어 범선 | 해상 선택 시 마차 → 범선 | `debug().vessel === 'ship'`, 마차 리그 숨김 |
| 해상 카메라 | 옆에서 돛이 보이게 | radius 19(데스크톱)/26(모바일), phi 1.02 |
| 야영 | 턴 전환 시 모닥불 + 4인 | `camp.alive === true` 5.2초, 카메라 푸시 후 복귀 |
| 콘솔 오류 | 0 | 0 (모바일/데스크톱) |

## 4. 화면 검수 (실화면 캡처)

| 파일 | 뷰포트 | 내용 |
|---|---|---|
| `downloads/guild-stage2-mobile.png` | 844×390 | 해상 항로 순항 중인 3D 범선 — 상단 바 + "돛을 펴라" 독 |
| `downloads/guild-stage2-desktop.png` | 1440×900 | 『상인의 장부 판결문』 — 칭호·낭독 13줄·통계·최고/최악 |
| `downloads/guild-stage2-ambush.png` | 844×390 | 전술 습격 카드 3택 — 위압/기병 조건, 화물 8%·은화 45 표기 |
| `downloads/guild-stage2-route.png` | 844×390 | 길 드로어 — 대로·지름길·수로(2턴)·**해상 항로(범선)** + 항구 배지 |
| `downloads/guild-stage2-camp.png` | 844×390 | 턴 종료 야영 — 모닥불·천막·장작·둘러앉은 호위 4인 |

검수 항목: 844 폭에서 `document.scrollWidth == innerWidth`(세로 스크롤 0), 판결문 모달 `scrollHeight == clientHeight`(940×638, 잘림 없음), 카드 텍스트 오버플로 0, 드로어 열림 시 `setViewOffset`으로 도시가 가리지 않음.

## 5. 흐름 검증 (실제 dispatch)

- 길 드로어 → 카스텔 로쉬 선택 → `PLAN_ROUTE` → 해상 항로 카드 → 출항 → 범선 순항 → 도착 정산(대량 수송 줄 표시) ✅
- 전술 습격 카드 → "은화 회유" → 은화 520→475, `verdictLog`에 "은화 회유 — 45 은화로 길을 샀다" 1줄 ✅
- 정산 후 `NEXT_TURN` → HUB 전환 + `camp.alive` + 토스트 "모닥불 곁에서 밤을 냈다" ✅

## 6. 격리

```
$ bash qa/isolation_check.sh origin/main   ✅ medieval-guild/ 밖 변경 0
$ python3 qa/csv2json.py --check           ✅ CSV·JSON 동기 (171행)
$ python3 qa/lint_modules.py               ✅ 모듈 13개 통과
```

---

# QA 리포트 — UI·조작 전면 개편 (1안 황동 도크)

실행 2026-12-18 · 브랜치 `choco/medieval-guild-ui-brass` · 시안 `downloads/guild-ui-improve-1-brass.png`

## 4. HUD·조작 검증 (qa/run.html → qa/hud.html · 844×390 실측) — 13/13 PASS

`qa/hud.html`은 **844×390 iframe 안에 실제 `ui.js`를 mount**하고, 히트 영역·겹침·표시를 `getBoundingClientRect`/`elementFromPoint`로 잰다. `qa/run.html`이 iframe으로 불러 엔진 37항목과 합쳐 보고한다(합계 **50/50 PASS**).

| # | 항목 | 결과 |
|---|---|---|
| 38 | 상단 HUD — 황동 문장 배지 · 도시 리본 · 계절/턴 명판 | PASS |
| 39 | 스탯 필 5종 — 은화·빚·신뢰·위압·적재, 아이콘+숫자+게이지 | PASS |
| 40 | 하단 독 — 시장/소문/장부 아이콘 탭 3종 + 황금 주 버튼, 44px 이상 | PASS |
| 41 | 좌하 스트립 — 화물 요약 · 적재 · 활성 소문 수 | PASS |
| 42 | 드로어 토글 — 같은 탭 재클릭으로 닫힘 | PASS |
| 43 | 시장 드로어 — `+1/+5/최대` · 매입/매도 44px · 적재·예상 차익 | PASS |
| 44 | 빠른 수량 — `+5`가 실제 5단위 매입, 상단/스트립 표기 갱신 | PASS |
| 45 | `돛을 펴라` — 목적지 카드에 턴수·위험도·소문 힌트 | PASS |
| 46 | 목적지 선택 — 항로 칩(턴수·위험) · 출항 버튼 · 주 버튼 요약 | PASS |
| 47 | 3D 연동 — 도시 핀 탭 = 목적지 선택 / 빈 공간 탭 = 드로어 닫힘 | PASS |
| 48 | 레이어 분리 — HUD 지점이 캔버스(카메라)로 새지 않음 | PASS |
| 49 | 겹침 없음 — 상단·스트립·도크 비겹침, 중앙 3D ≥180px, 사건 카드 시 스트립 숨김 | PASS |
| 50 | 세이프 에어리어 — 844×390 밖으로 잘리지 않고 가로 스크롤 없음 | PASS |

엔진 회귀(01~37)도 전부 PASS — `ROUTE` 단계에 `PLAN_ROUTE`·`OPEN_MARKET` 전이를 더했지만 기존 가드·불변식은 그대로다. 100판 시뮬: 상환 57% · 파산 43% · 해상 출항 72회 · 전술 선택 103회.

## 5. 화면 검수 (실화면 캡처 · Headless Chromium)

| 파일 | 뷰포트 | 내용 |
|---|---|---|
| `downloads/guild-ui-v2-mobile.png` | 844×390 | 해상 항해 — 황동 HUD·스탯 필, 좌하 `소문 & 화물` 스트립, 하단 아이콘 탭 + `돛을 펴라 · 해상 항로 · 1턴` |
| `downloads/guild-ui-v2-desktop.png` | 1440×900 | 같은 HUD의 넓은 배치 — 스탯 필 확대, 도크 60×72 탭·212px 주 버튼 |
| `downloads/guild-ui-v2-market.png` | 844×390 | 시장 드로어 — 빠른 수량·44px 매입/매도·예상 차익·고정 적재 푸터 |

- 콘솔 오류 0건(pageerror 0 · console.error 0) 두 뷰포트 모두.
- 캡처는 `_scratch/guild/final_shots.py`(Playwright + 로컬 정적 서버)로 재현한다. 모바일 캡처는 시안과 같은 '바다 위 범선' 구도를 위해 항로 중간으로 카메라·배 위치를 잡아 찍었다(UI·수치는 실제 상태 그대로).
- 시안 대조: 좌상 문장 배지 / 상단 금속 필 5종·아이콘 / 좌하 반투명 `소문 & 화물` / 하단 3 아이콘 탭 + 황금 발광 주 버튼의 구성·톤을 맞췄다. 시안에 없는 도시·계약 진입은 문장 배지로 옮겼고, 3D 핀은 시안의 밤 장면을 해치지 않게 작은 황동 표식으로 낮췄다.

---

# QA 리포트 — 2안 RPG 파트너 대화창 · 3D 지도 안내 · 지도 1.6배 · 마차 정면

실행 2026-12-18 · 브랜치 `choco/medieval-guild-partner-advisor` · 시안 `downloads/guild-intuitive-2-rpg-advisor.png`

## 1. 엔진 · 파트너 조언 (qa/run.html → qa/invariants.js) — 41/41 PASS

기존 37항목 전부 PASS에 더해 파트너 엔진 4항목을 새로 넣었다. 파트너 조언은 순수 함수(`src/partner.js`)라 DOM 없이 검증된다.

| # | 항목 | 결과 |
|---|---|---|
| 38 | 파트너 명부 — 아셀·리아·코르반 3인 초상화·역할, 확장 슬롯(lv·skills·gear·combat·quests) | PASS |
| 39 | 시세 조언 — 최대 수량·도착 예상가·순이익 공식이 엔진 계산과 일치, 예비 은화 유지 | PASS |
| 40 | 조언자 교체 — 도시=리아 / 이동·사건=코르반 / 계약=아셀, 사건 버튼이 실제 선택지 | PASS |
| 41 | 원터치 추천 — 매입→출항이 `BUY`·`PLAN_ROUTE`·`PICK_ROUTE` 가드를 그대로 통과 | PASS |

## 2. HUD · 파트너 · 지도 (qa/hud.html · 844×390 실측) — 20/20 PASS

`qa/hud.html`은 844×390 iframe에 실제 `ui.js`를 mount한다. 3D는 스텁(`cityScreens()`가 결정적 좌표를 돌려줌)으로 바꿔 **이름표 배치·투영 갱신**을 수치로 잰다.

| # | 항목 | 결과 |
|---|---|---|
| 51 | 파트너 대화창 — 황동 액자 초상화(리아 webp)·이름·역할·원터치 2버튼, 도크·HUD·스트립 비겹침 | PASS |
| 52 | 원터치 추천 — 대사에 실제 계산값(`+N 은화 남아요`), 버튼이 진짜 매입 후 HUB 복귀·드로어 닫힘 | PASS |
| 53 | 접기/펼치기 — ▾ 토글이 칩과 대화창을 오가고 `aria-expanded` 유지 | PASS |
| 54 | 사건·정산 카드가 뜨면 파트너 대화창 자동 숨김, 도시 복귀 시 자동 표시 | PASS |
| 55 | 3D 도시 이름표 — 현재/목적지 태그·턴수·소문, 이름표 탭 = 목적지 + 황금 항로 전달 | PASS |
| 56 | 이름표 투영 — 3D 좌표를 따라 이동, 화면 밖이면 opacity 0 | PASS |
| 57 | 레이어 — 이름표 레이어·파트너 컨테이너는 캔버스 입력을 막지 않고, 이름표 지점이 캔버스로 새지 않음 | PASS |
| 38~50 | 기존 HUD 13항목(상단·스탯 필·도크·스트립·드로어·시장·목적지·핀·레이어·겹침·세이프 에어리어) | PASS |

합계 **61/61 PASS**(엔진 41 + HUD 20). 100판 시뮬은 이전과 같은 분포(상환 57% · 파산 43%)로, 파트너·지도 변경이 밸런스에 손대지 않았음을 확인했다.

## 3. 마차 정면 실측 (headless Chromium · 실제 world3d)

`window.__SW.world.debug().facingDot` = 모델 정면(로컬 +X)과 실제 진행 벡터의 내적. 1이면 정면 주행, −1이면 후진.

| 대상 | facingDot | 비고 |
|---|---|---|
| 플레이어 마차(대로 이동) | **1.000** | 수정 전에도 정면이었음(원인은 라이벌) |
| 라이벌 마차 A (dir −1, 역방향 순찰) | **1.000** | 수정 전 −1.000(후진) — `faceAlong` 통일로 정면 |
| 라이벌 마차 B (dir +1) | **1.000** | |
| 순항 범선 3척 | **1.000** | 원의 접선 방향과 뱃머리 일치 |
| 플레이어 범선(해상 항로) | **1.000** | |

## 4. 화면 검수 (실화면 캡처 · Headless Chromium)

| 파일 | 뷰포트 | 내용 |
|---|---|---|
| `downloads/guild-partner-mobile-hub.png` | 844×390 | 파트너 대화창(리아·황동 액자·원터치 2버튼) + `소문 & 화물` 스트립 + 도크, 도시 이름표 `아르덴 성 · 현재` |
| `downloads/guild-partner-mobile-route.png` | 844×390 | 목적지 선택 후 — `벨카르 · 목적지 · 1턴 소요`, 황금 화살표·빛기둥, 대화창이 같은 목적지를 말함 |
| `downloads/guild-partner-desktop-hub.png` | 1440×900 | 도시 화면 — 확대된 액자 초상화·대사·큰 버튼 |
| `downloads/guild-partner-desktop-overview.png` | 1440×900 | 목적지 패널 + **대륙 전체 지도 뷰** — 5개 도시 이름표가 모두 보이고 이름표로 목적지 선택 |
| `downloads/guild-partner-desktop-route.png` | 1440×900 | 목적지를 고른 뒤 두 도시가 함께 보이는 구도 + 황금 항로 |
| `downloads/guild-partner-desktop-collapsed.png` | 1440×900 | 접힌 파트너 칩(초상화 썸네일 + 이름 + ▸) |
| `downloads/guild-partner-desktop-ambush.png` | 1440×900 | 사건 카드 — 대화창·이름표 자동 숨김 |
| `downloads/guild-partner-desktop-title.png` | 1440×900 | 1.6배로 넓어진 대륙 부감 |

- 콘솔 오류 0건(pageerror 0 · console.error 0 · 404 0) 두 뷰포트 모두.
- 캡처는 `_scratch/shots.py`(Playwright + 로컬 정적 서버)로 재현한다. 헤드리스 소프트웨어 GL은 7~10fps라 카메라 보간이 느리다 — 스크립트는 `|radius − desRadius| < 2`가 될 때까지 기다린 뒤 찍는다.
- 시안 대조: 좌측 황동 액자 초상화 + 대사 두 줄 + 원터치 버튼 2개(`소금 17칸 싣기` / `지금 출발`), 지도 위 황동 이름표(`아르덴 성 · 현재`, `벨카르 · 목적지 · 1턴 소요`)와 황금 화살표·도착 빛기둥을 맞췄다. 확정 캐스트 얼굴은 그대로 쓰고, 시안의 붉은 두건은 황동 액자·UI 색으로만 반영했다.

## 5. 격리

`bash qa/isolation_check.sh origin/main` — 모든 변경이 `medieval-guild/` 안(초상화 `medieval-guild/assets/portraits/` 포함). 본편 `index.html`·`hq/`·`ai-quant/` 무변경.

---

# 풀 RPG 조합 통합 (PR — `choco/medieval-guild-full-rpg`)

뮤즈 PR #73(`origin/muse/rpg-gear-quests` `132f52b` — `done:false`·`instanceId` 우회 차단본)의 순수 모듈 `gear.js`·`quests.js`·`combat.js`를 흡수하고, 성장(`progression.js`)·호위비 회계 수정·FSM/UI·밸런스를 통합했다.

## 1. 엔진 불변식 · 시나리오 (qa/run.html → qa/invariants.js) — 55/55 PASS

기존 01~41 유지 + 신규 42~55:

| 번호 | 내용 | 대응 |
|---|---|---|
| 42 | 호위비 매핑 — 0/18/48/150이 정산에 반영 | 닷 `호위비 누락` |
| 43 | 닷 반례(보석 3→살트미어): 전체 지갑 증감 +34.74 / +16.74 / −13.26, 장부·영수증 일치 | 닷 `호위비 누락` |
| 44 | 정산 재시도 멱등 · 잔액 부족 시 지갑 증감=장부 net=영수증 net | 지시 1번 |
| 45 | 구세이브(state.rpg·partners 없음) 호환 — 기본값·기존 액션·RPG 액션 | 구세이브 호환 |
| 46 | 성장 — 레벨 표, 정상 플레이 2~3턴 안 첫 레벨업, Lv2 스킬 자동 습득 | 성장 |
| 47 | 스킬 9종 효과가 매입·매도·소문·적재·드롭 운·전투력에 실제 반영 | 스킬 반영 |
| 48 | 장비 상점·장착·해제·되팔기, 입문가=기본 무역 순익 1~2배, 되팔기<구매가 | 장비 |
| 49 | 의뢰 수락(착수금·최대 2건)·전투 진행·보상 1회 지급·쿨다운 | 의뢰 |
| 50 | 의뢰 중복 수령 차단 — `done:false`·`instanceId` 우회·중복 클릭·JSON/`Save.save→load` 재접속 | 닷 PR #73 리뷰 |
| 51 | 명성 상한 — 의뢰·전투 보상 후 신뢰·위압 0~100, 합계 ≤160 클램프 | 닷 추가 조건 |
| 52 | 턴제 전투 — 공격·방어·파트너 스킬·후퇴·뇌물, 결정론, 쿨다운 | 전투 |
| 53 | 위험 조우(ambush)에서 직접 전투 → 승리 시 전리품·TRANSIT 복귀(기존 전술 3선택 보존) | 전투 연결 |
| 54 | 호위 의뢰 — 목적지 도착 완료·보상 | 의뢰 |
| 55 | 파트너 대화창 `Lv.N` = 실제 레벨(`state.rpg`) | UI 연동 |

## 2. HUD · 조작 (qa/hud.html · 844×390 실측) — 26/26 PASS

기존 38~57번(중복 표기)을 **56~75**로 정리하고, RPG UI **76~81** 신설: 도시 드로어 길드 모험 진입·RPG 서브탭 44px, 의뢰판 수락→출동, 장비 구매·장착·해제·되팔기, 성장 화면 3인 초상화·Lv·스킬·대화창 Lv 배지 연동, 턴제 전투 버튼 5종 44px·공격 진행·복귀, 844×390 겹침 없음.

합계 **81/81 PASS** (`qa/run.html`) + **`qa/rpg_muse.html` 46/46 PASS** (뮤즈 단위 테스트 + 스킬·입문가 조정 반영).

## 3. 100판 시뮬레이션 — 동일 시드 비교 (seed 90000 + i×137, 정책 `qa/policy.js`)

| 구분 | 파산 | 상환 | 평균 은화 | 평균 남은 빚 | 평균 의뢰 | 평균 전투 |
|---|---:|---:|---:|---:|---:|---:|
| RPG OFF (성장·장비·의뢰 없음, 호위비 수정만 반영) | 49% | 51% | 809 | 720 | 0 | 0 |
| RPG ON (성장·장비·의뢰·전투 보상 포함) | **32%** | 68% | 889 | **438** | 8.7 | 13.2 |

- 목표 25~35%대 안에서 균형 확인. 의뢰 순보상 = `cappedReward − cost` ≤ `60 × turns × risk`(무역 순익 상한), 전투 1회 전리품 상한 28은화, 반복 의뢰 쿨다운 4~7턴.
- RPG ON 칭호 분포: debtor 32 · saltking 41 · merchant 22 · seafox 5.
- 호위비 정상화 직후(성장·의뢰 없음) 기준선은 파산 49%로, 닷 리뷰의 43→49와 일치한다.

## 4. 화면 검수 (Headless Chromium, 콘솔 오류 0 · 404 0)

| 파일 | 뷰포트 | 내용 |
|---|---|---|
| `downloads/guild-rpg-mobile.png` | 844×390 | 도시 → 길드 모험 → 의뢰판(수행 중 의뢰·진행 바·탐사 출동), 파트너 대화창에 `(통행세 포함 · 호위비 별도)` 표기 |
| `downloads/guild-rpg-combat.png` | 844×390 | 턴제 전투 카드 — 아군 3인·적 HP 바, 공격/방어/파트너 스킬/전술 후퇴/은화 뇌물 |
| `downloads/guild-rpg-desktop.png` | 1440×900 | 성장·스킬 화면 — 3인 초상화·XP·호감도·스킬 해금 |
| `downloads/guild-rpg-gear.png` · `guild-rpg-growth.png` · `guild-rpg-combat-skill.png` · `guild-rpg-desktop-combat.png` | 844×390 / 1440×900 | 보조 캡처 |

- pageerror 0 · console.error 0 · 실패 요청 0 · 4xx/5xx 0 (모바일·데스크톱 모두).


---

## 8. v3 다크 RPG(심연 던전) QA — 2026-12-18

| 스위트 | 결과 | 비고 |
|---|---|---|
| `qa/run.html` (엔진 불변식·시나리오 + HUD·조작 81건) | **81/81 PASS** | 기존 불변식 유지(타이틀 브랜드만 `잿빛 길드`로 갱신) |
| `qa/rpg_muse.html` (뮤즈 RPG 모듈 46건) | **46/46 PASS** | |
| `qa/dungeon.html` (신규 48건) | **48/48 PASS** | 스키마·3층 던전·드롭/분해·스탯 반영·직업 3종 스킬·전이 23종·스토리 3막·동료/용병·BYOK 보안(sessionStorage·하드코딩 키 없음·타임아웃 폴백) |
| `qa/lint_modules.py` | ✅ OK (모듈 20개) | 폴더 격리·Math.random 금지 |
| `qa/live_dungeon.py` 실화면 E2E | **데스크톱 27/27 · 모바일 27/27** (콘솔 에러 0 · HTTP 404 0) | 1440×900 · 844×390. 타이틀 클래스 3종 선택 → 마을 → 1층 전투(휠윈드·강타·함성) → 구르기 회피 → 플라스크 충전 → 루팅 → 카엘라 합류 → 이어하기 세이브 복원 → 3층 레이드(광폭화·예고 장판) → 전설 빛기둥 → 승리(연대기 엔딩·보상) → 장비 드로어 → 연대기 → 세계지도·상인 거래 서브 복귀 |

실화면 캡처(`downloads/`): `guild-diablo-dungeon-{desktop,mobile}.png`, `guild-diablo-boss-{desktop,mobile}.png`, `guild-diablo-loot-{desktop,mobile}.png`, `guild-diablo-village-*`, `guild-diablo-inventory-*`, `guild-diablo-chronicle-*`, `guild-title-desktop.png`.

### v3 그래픽 업그레이드 체크
- 거점 마을: 고딕 가옥 7채(뾰족 지붕·목조 대들보·발광 창문·굴뚝 연기), 길드 깃발 4기, 3D 모닥불(불꽃+연기), 광장 중앙 회전 룬 서클.
- CanvasTexture: 바닥 1024×1024·성벽 1024×512 절차 석조(균열·돌결 그라디언트·이끼) + `bumpMap`·`roughnessMap`.
- 보스전(불타는 심연): `UnrealBloomPass` strength 0.42 · radius 0.45 · threshold 0.88, 앰비언트/횃불·발광 강도 하향 → 흑요석 전장 + 선명한 용암 대비 + 아즈고라스 실루엣.
- 3D 폴백: world3d·dungeon3d 모두 EffectComposer/Bloom 초기화·렌더 예외 시 `renderer.render` 폴백, `webglcontextlost/restored` 처리, 캔버스 크기 0 방지.

---

## 9. Batch 1 — 1차 5블록 본체 조립 + #105 리뷰 2건 + #82 소수 은화 보존 (2026-12-18)

브랜치 `choco/dark-salt-batch-1` · 기준 `origin/main 77ed92c` · 변경 전부 `medieval-guild/` 내부(격리 OK)

| 스위트 | 결과 | 비고 |
|---|---|---|
| `qa/run.html` (엔진 불변식·시나리오 + HUD·조작) | **81/81 PASS** | 기존 불변식 그대로 |
| `qa/rpg_muse.html` | **46/46 PASS** | |
| `qa/dungeon.html` | **57/57 PASS** | 48건 → 57건. BYOK 6건을 메모리 전용 기준으로 갱신(D43~D48) + Batch 1 어댑터 9건(D49~D57) |
| `qa/muse_blocks.html` | **6/6 파일 PASS** | 흡수한 뮤즈 5블록 + companions/chronicle 단위 테스트 원문 실행(브라우저 하네스, node 불필요) |
| `qa/lint_modules.py` | ✅ OK (모듈 27개) | Math.random 0 · 폴더 경계 유지 |
| `qa/live_dungeon.py --lite` 실화면 E2E | **데스크톱 36/36 · 모바일 35/35 PASS** | 콘솔 에러 0 · HTTP 404 0 |
| `qa/isolation_check.sh origin/main` | ✅ 격리 OK | `medieval-guild/` 밖 변경 0 |

### 뮤즈 단위 테스트 (원문 그대로 브라우저 실행)
| 파일 | 결과 |
|---|---|
| `qa/rpg_hero_classes_test.js` | 34 pass / 0 fail |
| `qa/rpg_boss_raids_test.js` | 62 pass / 0 fail |
| `qa/rpg_alchemy_craft_test.js` | 41 pass / 0 fail |
| `qa/rpg_items_test.js` | 1479 checks passed |
| `qa/rpg_world_events_test.js` | 80+ pass / 0 fail (닷 #82 소수 은화 반례 4건 포함) |
| `qa/rpg_companions_test.js` | 56 pass / 0 fail |

### Batch 1 신규 QA (qa/dungeon_tests.js)
| # | 내용 | 결과 |
|---|---|---|
| D12 | 12스킬이 뮤즈 `hero_classes.js` 의 이름·마나·쿨다운·계수와 일치 | PASS |
| D43~D48 | BYOK — 탭 JS 메모리 전용 · 브라우저 저장소 0건(소스 스캔) · 키 없음 외부 호출 0회 · 실패/타임아웃 폴백 · 가짜 fetch=`gemini` | PASS |
| D49 | hero_classes — 3직업 정체성·칭호·대사·파생 스탯 어댑터 | PASS |
| D50 | boss_raids — 아즈고라스 페이즈(70/40/15%·enrageSec)·패턴 풀·광폭화 배율·파티 스케일(3인=1.0) | PASS |
| D51 | alchemy_craft — 대장간 강화(강화석·소금 파편·은화 소모 → lv+1 → 공격력 상승, 부족/최대 거부) | PASS |
| D52 | alchemy_craft — 연금술사·대장간 제작 7종(물약·힘의 영약·숫돌·보강재 → 효과/영구 보너스, 거점 외 거부) | PASS |
| D53 | items_legendary — 전설 드롭 고유 uid(`drop_dg_N`)·접사 5·소켓·동반 보석 → 획득·장착·분해(연금 재료 산출) | PASS |
| D54 | items_legendary — 보석 소켓 장착/추출 트랜잭션(`gemTxSeq`·`processedGemTxIds`) | PASS |
| D55 | world_events — 층 진입 돌발 조우(보물방·고블린·궤짝) 정산·원장 멱등성 | PASS |
| D56 | main.js — WebGL 안내 분리(`location.protocol === 'file:'` 에서만 로컬 서버 안내, HTTPS는 하드웨어 가속 안내) | PASS |
| D57 | world_events 소수 은화 보존 — 모듈·fsm 어댑터 양쪽: 287.20896 + 18 = 305.20896 (닷 #82 리뷰) | PASS |

### 실화면 E2E 추가분 (qa/live_dungeon.py)
- BYOK: 별도 탭에서 키 없음 → 로컬 폴백·스파이 fetch 0회·저장소 0건 → `키 켜고 저장`(memory) → localStorage/sessionStorage 유출 0 → **새로고침 후 hasKey=false**.
- 대장간 강화: 마을 → [대장간] → 드로어 [장비] → 잿불 장검 선택 → `⚒ 강화` 클릭 → `+1`, 강화석 12→8, 은화 800→720 (캡처 `dark-salt-b1-upgrade.png`).
- 연금술사 제작: [연금술사] 모달 → 레시피 버튼 7종 → `체력 물약` 양조 → 약초 4→2 · 수정 4→3.
- 3층 보스: `raidPhase` 3 · `raidPattern` `salt_storm` (뮤즈 패턴표) · 광폭화 50% 연출 유지.
- 전설 드롭: `pendingDrops.legend` uid `drop_dg_11` · `치명적인 잔불의 왕관 수호의`(접사 5·소켓 2·동반 보석 topaz) → 승리 후 인벤토리 보존.
- 캡처: `downloads/dark-salt-b1-village.png` · `dark-salt-b1-upgrade.png` · `dark-salt-b1-dungeon.png` (+모바일 `-mobile`), 3장 모두 직접 열어 확인.

---

## 10. Batch 2 — 2차 5블록(블록 6~10) + 그래픽 2단 점프(비율 조화) + 닷 #112 리뷰 패치 3건 (2026-12-18)

기준 `origin/main` `f94ba35`(PR #112 머지) → 브랜치 `choco/dark-salt-batch-2`. 변경 파일 100% `medieval-guild/` 내부.

### 흡수 블록 (뮤즈 PR 미머지 · 파일만 checkout)
| 블록 | 뮤즈 PR | 파일 | 본체 연결 |
|---|---|---|---|
| 6 업적 | #83 `muse/rpg-achievements` | `src/rpg/achievements.js` | `state.rpg.guild.achievements` · `guild_modules.js` 어댑터 — 처치·전설 수집·보스·의뢰·거래 누적 지표로 37종 평가 → 영구 패시브(atk/def/hp/exp/drop/silver/crit, 상한) `playerStats` 합산. 드로어 [길드] 탭 |
| 7 심연 균열 | #84 `muse/rpg-endgame-abyss` | `src/rpg/endgame_abyss.js` | `state.rpg.guild.abyss` — 아즈고라스 처치(`dg.clears>0`) 후 1~20단계 해금, 1층 정화 시 completionId 원장으로 1회 정산(은화·심연 정수·5/10/15/20 전설 마일스톤). 포탈 모달 균열 목록 |
| 8 poe 젬·오브·패시브 | #78 `muse/rpg-blocks-3-8` (poe 2파일만) | `src/rpg/poe_gems_orbs.js` | 오브 5종 크래프팅(`inst.orbs` → `equippedGearStats` 합산), 보조 젬 12종 링크(스킬 태그 호환 → `skillGemPower` more 배율이 `cast()` 피해에 반영), 패시브 22노드(레벨·보스·클리어 예산, 투자/환불/초기화 → `playerStats`) · 드로어 [제작] 탭 |
| 9 거점 시설 | #86 `muse/rpg-guild-base` | `src/rpg/guild_base.js` | `state.rpg.guild.base` 5시설 0~5단계 — 할인(강화 견적에 반영)·물약 효능(회복량 반영)·용병 고용 슬롯·창고·드롭 확률. 출전 상한 5인 고정 |
| 10 정예 도감 | #88 `muse/rpg-monster-bestiary` | `src/rpg/monster_bestiary.js` | `state.rpg.guild.bestiary` — 적→종족(undead/demon/abyssal) 매핑, killId 멱등 기록, 도감 단계 보상 수령 → `dmgBonusPct`/`dropBonusPct` 반영 |

- 신규 어댑터 `src/dungeon/guild_modules.js` (정규화·구세이브 마이그레이션 `save.js`, `progression.js` guild:null, `schema.js` 인스턴스 `orbs`·`run.riftStage/riftCleared` 보존).
- FSM 신규 인텐트: `GUILD_UPGRADE`·`GUILD_BESTIARY_CLAIM`·`GUILD_ORB_USE`·`GUILD_PASSIVE_ALLOCATE/REFUND/RESET`·`GUILD_GEM_LINK/UNLINK`·`GUILD_ABYSS_RIFT`.

### 닷(#112) 리뷰 & 지훈님 요청 패치 3건
1. **화면 은화 정수 통일** — `format.js` `silverInt`/`signedInt`(Math.trunc, 305.20896→305) 추가. `fsm.js fSilver`, `ui.js` HUD·시세·정산·장부·계약·거래 시트(적재량 4곳만 `F.silver` 유지), `dungeon_ui.js`, `verdict.js` 모두 정수 표시. `state.silver` 소수 원본·구매 판정·정산 로직 불변(D64 + E2E `305.20896 → 305`).
2. **`world_events` 중복 수령 멱등** — `resolveFloorWorldEvent`가 `settleSilver` 성공 시에만 성소·장비·`DUNGEON_WORLD_EVENT` 알림을 반영. 이미 수령한 `secret_dg_1`·`chest_dg_1`은 추첨 전 차단, 오염된 잔액(문자열)은 정산 거부 → pendingDrops·성소·알림·원장 모두 무변경(D58 4시나리오).
3. **BYOK 구 `ashen:geminiKey` 1회 삭제** — `banter.js` 모듈 초기화 시 `sessionStorage.removeItem('ashen:geminiKey')` 1회(읽지 않음). D44 소스 스캔 갱신(그 외 저장소 API 0건 유지).

### 그래픽 2단 점프 (사용자 확정 + 긴급 실화면 검수 피드백 반영)
- **장비 파츠 3D 실시간 반영** — 무기 종류별 메쉬(롱소드/양손대검/전투 도끼/룬 지팡이/쌍단검), 등급 날빛·발광(전설 불꽃 오라·`gearAura` 링·불씨 파티클·무기 포인트라이트), 투구 3종(가죽/철 바이저/뿔 투구), 다층 견갑·방패 크기·재질, 망토·어깨 숄. `syncState → applyEquipmentVisual`(시그니처 비교)로 장착 즉시 변경, `debug().equipVisual` 노출.
- **3안 3D 리모델링** — 주인공 5.5~6등신 관절 분리·테이퍼드 몸통·망토 정점 파동 / 리아·코르반 로브·판금 / 해골 입체 두개골·안와 영혼 안광·갈비뼈·뼈검·방패 / 악마 흑요석 견갑·용암 균열·날개·꼬리 / 아즈고라스 뿔 악마 두개골·흑요석/용암 갑주·펄럭이는 날개·용암 균열 대도끼.
- **전투 타격감** — 2겹 스워드 트레일 아크 + 날 끝 스파크, 적중 지면 균열 데칼(`TEX.crack`)·스파크, 강타·메테오 임팩트. **조명/바닥** — 석조 텍스처 명도·대비 상향, ambient/hemi/moon/floorFill 보강, 횃불 글로우 스프라이트·불씨 파티클, bloom 0.68/0.52/0.66·exposure 1.3. `preserveDrawingBuffer`로 캔버스 캡처 안정화.
- **전체 비율 조화(긴급 피드백)** — "사람이 너무 작아" → `worldRoot` 1.5배(건물·문·바닥 타일·시설·캐릭터·몬스터·이펙트 일괄) + 카메라 거리 0.62~0.69배 줌 인(마을 14.0/11.2 · 던전 10.8/9.2 · 보스 13.2/10.0), 라이트/플레이어 라이트·투영(`projectToScreen`)·클릭 레이캐스트를 스케일 반영.
- **아이폰 전체화면/안전영역** — `index.html` apple-mobile-web-app 메타 + `manifest.webmanifest`(fullscreen·landscape·아이콘 180/512) + 앱 아이콘 생성. ☰ 설정 시트(던전 위에서도 표시, z-index 70)에 `⛶ 전체화면 전환`(requestFullscreen 토글) + `📱 아이폰 전체화면 안내`. `.dg-*` HUD 전반 `env(safe-area-inset-*)`, 모바일 가로 퀘스트 박스 컴팩트화 + 접기/펼치기 토글(마나 구체와 절대 비겹침 — E2E bbox 검증).
- **솔로 시작·동료 순차 합류** — 시작 시 아셀 1인(`guild.roster.{lia,korban}=false`, `partyIds` 없음). 리아 1층 2처치째 합류, 코르반 1층 정화(보스) 또는 2층 진입 시 합류(카엘라·세라·발렌 서사 유지). `spawnAllies`·`refreshAllies`·HUD 파티 실시간 반영.

### 검증 (100% PASS)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` (D58~D64 신규 7건, D44 갱신) | 64/64 PASS |
| `qa/muse_blocks.html` (Batch 2 뮤즈 5파일 추가 · `node:assert`/`node:fs` 셰임) | 11/11 파일 PASS |
| `qa/lint_modules.py` | OK (모듈 32개) |
| `qa/isolation_check.sh origin/main` | 격리 OK |
| `qa/live_dungeon.py --lite` (데스크톱 1280×800 · 모바일 844×390) | **45/45 · 45/45 PASS** · 콘솔 에러 0 · 404 0 |

- 신규 E2E: 솔로 시작(파티 1인) → 장비 교체 3D(검→도끼→양손대검·전설 뿔 투구/갑주/오라) → ☰ 설정(전체화면·아이폰 안내·PWA 메타) → 1층 순차 합류(리아·코르반·도감·업적) → 모바일 퀘스트/마나 비겹침 → 길드 탭(거점 5시설·업적 37·대장간 업그레이드·도감 수령) → 제작 탭(오브·패시브 22노드·젬 링크 more 1.39) → 심연 균열 1단계 정화 정산(은화·심연 정수) → 화면 은화 305 정수 표시.
- 실화면 캡처(직접 열어 검수): `downloads/dark-salt-b2-equip-3d.png` · `dark-salt-b2-village.png` · `dark-salt-b2-combat.png` (+ `-mobile` 3종).

---

## Batch 3 — 3차 조립(블록 11~15) + 그래픽·UI 2단 점프 · 모바일 HUD (2026-12-18)

기준 `origin/main` `0e5577e`(PR #116) → 브랜치 `choco/dark-salt-batch-3`. 변경 파일 100% `medieval-guild/` 내부 (`qa/isolation_check.sh origin/main` OK).

### 흡수 블록 (뮤즈 PR 미머지 · 파일만 checkout)
| 블록 | 뮤즈 PR | 파일 | 신규 테스트 |
|---|---|---|---|
| 11 시즌 시련 | #87 | `src/rpg/seasons_trials.js` | `qa/rpg_seasons_trials_test.js` |
| 12 세력 평판 | #90 | `src/rpg/faction_reputation.js` | `qa/rpg_faction_reputation_test.js` |
| 13 용병 전술 | #89 | `src/rpg/mercenary_tactics.js` | `qa/rpg_mercenary_tactics_test.js` |
| 14 전리품 필터·도감 | #91 | `src/rpg/loot_filter_codex.js` | `qa/rpg_loot_filter_codex_test.js` |
| 15 인챈트·룬워드 | #92 | `src/rpg/enchant_runewords.js` | `qa/rpg_enchant_runewords_test.js` |

- 어댑터 `src/dungeon/guild_modules.js` 확장(`normalizeGuildModules`·`validateBatch3Modules`·헬퍼 15종), `schema.js`(run 계측 3필드·인스턴스 socket/runes/runewordId/enchantLevel), `rules.js`(MUSE 5모듈·`ranger` 클래스·`heroGenderOf`·룬 스탯 합산), `progression.js`(ranger·heroGender), `fsm.js`(인텐트 11종: `GUILD_SET_STANCE`·`GUILD_LOOT_FILTER`·`GUILD_RUNE_SYNTHESIZE`·`GUILD_ENCHANT`·`GUILD_SOCKET_RUNE`·`GUILD_FACTION_UNLOCK`·`DUNGEON_HIT`·`DUNGEON_POTION_USED`·`GUILD_TACTICS_COMBO` 등).
- 결정론: 룬 드랍 `rollKillRune(killId)`·인챈트/콤보 RNG는 `hashIntentId` 시드 — `state.rng` 미소비. `Math.random(` 금지 준수(`lint_modules.py` OK).
- 세이브 마이그레이션: `protocol` 3차 필드 없는 구세이브도 정규화로 0값 기본 채움(시련·세력·전술·전리품필터·룬).

### 그래픽·UI·플레이
- **2.5D 실사 스프라이트 빌보드 11종**(남/여 4직업 + 궁수 + 리아 + 해골 + 보스) · **남/여 4직업(궁수 ranger·bow)** · 화살 투사체.
- **거점 마을 리모델링**(성벽·감시탑·성채·룬 광장·수정 분수·가옥 6·대장간·연금술 노점·선술집·여관·거래소·포탈·NPC 7).
- **`src/dungeon/physics3d.js`**(`PHYSICS_VERSION=1`): 원-장애물·원-AABB·액터 쌍 분리·넉백·전리품 바운스·투사체 바운스.
- **AI 모험가**: 마을 8명(순찰·시설 방문·인사), 던전 층별 1~2명(인사·교전·피해·추종), 말풍선, banter 풀 확장 + 제미나이 무료 BYOK(`GEMINI_TIER='free'`, 키 탭 메모리 전용, 키 없으면 외부 호출 0, 로컬 폴백).
- **소금·상인 턴제 UI 제거 → `🗺️ 액트 지도`**(`assets/act-map.png` + ACT I~IV 핀 4 + 카드 4 + 균열 단계 ±, 핀 클릭 즉시 출정). `qa/hud.html`은 `legacyMerchantHud:true` 옵트인 유지.
- **가로모드 잠금·세로 회전 안내**(`#dgRotate`, `data-dg-rotate-keep`).
- **모바일 HUD 《디아블로 이모탈》 식**: 좌하단 룬 조이스틱 · 우하단 대형 공격 + 반원 부채꼴 스킬 1~4·회피·물약 Q/E(쿨다운 conic 음영) · 좌상단 초상화+레벨+HP/MP/XP · 우상단 미니맵+액트 지도. 데스크톱은 기존 하단 액션바 유지.
- **검수 피드백 반영**: 거대 불투명 보호막 원판 → 얇은 그라데이션 룬 링 2겹(opacity ≤0.30, AdditiveBlending) · 지하묘지/회랑 조명 상향으로 바닥 석조 타일 질감 복원 · 백그라운드 탭 캔버스 discard 시 바닥·벽 텍스처 자동 재생성.

### 검증 (100% PASS)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` (D65~D73 신규 9건: physics·시련·세력·전술·전리품필터·룬워드/인챈트·궁수/성별·banter·액트지도/가로안내) | 73/73 PASS |
| `qa/muse_blocks.html` (뮤즈 16파일) | 16/16 PASS |
| `qa/lint_modules.py` | ✅ OK (모듈 37개) |
| `qa/isolation_check.sh origin/main` | ✅ 격리 OK |
| `qa/live_dungeon.py --lite --desktop-only` | **49/49 PASS** · 에러 0 · 404 0 |
| `qa/live_dungeon.py --lite --mobile-only` | **51/51 PASS** · 에러 0 · 404 0 |

- 신규 E2E: 4직업+성별 토글 → 거점 마을(빌보드·물리·AI 8명·상인거래 버튼 제거) → 여성 궁수(ranger-f·bow·화살) → 액트 지도(핀 4·배경·카드 4) → 핀 즉시 1층 출정 → 1층(해골 빌보드·AI 1~2·물리) → 전투 캡처 → 보스 패턴 80스텝 → 승리 → 액트 지도 ACT IV 즉시 균열 → 상인 UI 제거·은화 정수 표시. 모바일: 세로 회전 안내 표시·닫기, HUD 실측(조이스틱·공격 94px·스킬 6·겹침 0·상단 초상화/HP/MP·미니맵), 퀘스트↔공격 버튼 비겹침.
- 실화면 캡처(직접 열어 검수): `downloads/dark-salt-b3-village.png` · `dark-salt-b3-combat.png` · `dark-salt-b3-female-ranger.png` · `dark-salt-b3-mobile.png` · `dark-salt-b3-actmap.png`.

---

## Batch 4 — 《다크 솔트》 4차 조립 검증 (전직 · 디아2 핵심 · 개인창고 · 차세대 2.5D 셰이더)
| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` (D65~D88 — Batch 4 신규 D75~D88 14건) | 88/88 PASS |
| `qa/muse_blocks.html` (Batch 4 뮤즈 9파일 추가 · 25파일) | 25/25 PASS |
| `qa/lint_modules.py` | ✅ OK (모듈 48개) |
| `qa/isolation_check.sh origin/main` | ✅ 격리 OK |
| `qa/live_dungeon.py --lite --desktop-only` | **49/49 PASS** · 콘솔 에러 0 · 404 0 |
| `qa/live_dungeon.py --lite --mobile-only` | **51/51 PASS** · 콘솔 에러 0 · 404 0 |

- 신규 테스트: D75(Batch 4 모듈 무결성) · D76(4직업 Lv.5 전직·Lv.10 각성·재선택 차단·스탯) · D77(부적 드랍→배치→스탯 반영→회수) · D78(투기장·ELO·멱등) · D79(파견·턴 경과·정산 멱등) · D80(유물 구매/감정·소수 은화 보존) · D81(마을 창고 왕복) · D82(타운 포탈 귀환/복귀) · D83(벨트 4슬롯) · D84(난이도 3단·위조 차단·적 스탯 스케일) · D85(호라드릭 큐브 3→1·txId 멱등) · D86(셰이더 리그·GLSL 계약) · D87(은화 표기 정수 통일) · D88(구세이브 상인·마차 회귀 — PR #126 후속).
- 실화면 검수: `downloads/dark-salt-b4-village.png` · `dark-salt-b4-adventure.png` · `dark-salt-b4-advance.png` · `dark-salt-b4-vault.png` · `dark-salt-b4-cube.png` · `dark-salt-b4-dungeon.png` · `dark-salt-b4-actmap.png` · `dark-salt-b4-mobile.png` · `dark-salt-b4-mobile-adventure.png` — 직접 열어 확인.

---

# QA 리포트 — Batch 5 (2026-12-19, 브랜치 `choco/dark-salt-batch-5`)

| 스위트 | 결과 |
|---|---|
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` | 89/89 PASS (D18 시설 12종 갱신 · D89 야외 필드 신규) |
| `qa/muse_blocks.html` | 36/36 파일 PASS (뮤즈 N~S + 정본 5차 11파일) |
| `qa/lint_modules.py` | ✅ OK — 모듈 61개, 격리·결정론 통과 |
| `qa/live_batch5.py` | 25/25 PASS — 콘솔 에러 0 · HTTP 4xx/5xx 0 |

## `qa/live_batch5.py` 항목 (헤드리스 Chromium · 1440×900 / 844×390)
1. 첫 진입 36초 트레일러 모달 자동 표시 + Skip + 다시보기
2. 모닥불 캐릭터 선택 — 남·여 4직업 8종 실사 스프라이트 · 확대 강조 · 이름 입력
3. 거점 마을 리모델링 3D 에셋 4종(대장간·선술집·창고·성문) + 포인트라이트 예산
4. 성문 상호작용 → 야외 필드 3종 모달 → Act I `blood_moor` 렌더 + 필드 BGM
5. 3D 투사체 풀 40 — 화살·파이어볼·독단검·검기·메테오
6. 🤖 자동 사냥 ON(추적·자동 공격 처치) · 자석 루팅 4.5m · 수동 입력 우선
7. 필드 바이옴 `cursed_forest` · `infernal_wastes` 렌더
8. 시련 타이머 — 포탈 왕복 중 누적 초기화 없음
9. 보스전 BGM + 처치 플래시/전리품 분수 + 2.8초 후 BOSS SLAIN 모달(경과 시간·보상·전리품·계속 탐험/마을로 귀환)
10. iOS 확대 방지 — viewport `maximum-scale=1.0` · `touch-action:none` · `gesturestart` preventDefault
11. 모바일 마을 간편 HUD(전투 버튼 숨김 · 상호작용 버튼) · AI 말풍선 safe-zone · 필드 부채꼴 비겹침/하단 잘림 없음
12. 모바일 가방 3단 — 드로어 ≥560px · 칸 ≥56px · 상세 12px+ · 장비 아이콘 로드 · 비교 ▲/▼ + 교체 추천

실화면 캡처(`downloads/`): `dark-salt-b5-charselect.png` · `dark-salt-b5-village.png` · `dark-salt-b5-village-gate.png` · `dark-salt-b5-field-combat.png` · `dark-salt-b5-boss-slain.png` · `dark-salt-b5-mobile.png` · `dark-salt-b5-mobile-charselect.png` · `dark-salt-b5-inventory.png` — `read_file` 육안 검수 완료.

---

# QA 리포트 — 주인공 3D 히어로 v4.3 통합 (2026-12-20, 브랜치 `choco/hero-3d-v43-integration`)

| 스위트 | 결과 |
|---|---|
| `qa/hero3d.html` + `qa/hero3d_smoke.py` | 11/11 PASS — 8직업 LOD 12,478~14,341 tris · 공격 모션+3D 검기 VFX · 전설 5소켓 매핑 · dispose 해제·재생성 · 콘솔 에러 0 |
| `qa/run.html` | 81/81 PASS |
| `qa/rpg_muse.html` | 46/46 PASS |
| `qa/dungeon.html` | 115/115 PASS |
| `qa/muse_blocks.html` | 60/60 PASS |
| `qa/lint_modules.py` | ✅ OK — 모듈 85개, 격리·결정론 통과 |
| `qa/live_dungeon.py` | 단언 갱신(2.5D 빌보드→3D 히어로 · 3D 검기 VFX · 전설 5소켓 프리셋). 이 샌드박스에서는 헤드리스 브라우저 스레드 한도(`can't start new thread`)로 전체 실행이 막혀 같은 경로를 CDP 실측으로 조각 검증 |

## CDP 실측 (headless Chromium SwiftShader · 1280×720 / 844×390)
- 거점 마을: `hero3d.active` · warrior(남) · 13,762 tris · `playerBillboard false` · `viewport [0,0,1280,720]` · 콘솔 에러 0 · `normalsFixed 85`.
- 직업 전환 ranger/F → `farcher` 13,007 tris, 텍스처 10→15세트 지연 생성.
- 전설 장비: 5소켓 `crown_helm · dragon_pauldron ×2 · flame_sword · gold_kite_shield` 장착(`items` 5).
- 던전 1층(crypt): `warrior` 13,762 tris, 공격 시 `anim attack · attackOn · slashVisible true`.
- 야외 필드(`field_moor`): `hero3d.active` · 13,762 tris · 공격 검기 VFX.
- 모바일 가로 844×390: `hero3d.active` · `viewport [0,0,844,390]`, 마을·전투 캡처 정상.
- 해제: `hero.dispose()` + `disposeHeroAssets()` 후 재생성 시 tris 동일·텍스처/지오메트리 카운트 원복(hero3d_smoke 11항목).

실화면 캡처(`downloads/`): `hero-3d-live-village.png` · `hero-3d-live-combat.png` · `hero-3d-live-village-mobile.png` · `hero-3d-live-combat-mobile.png`.
