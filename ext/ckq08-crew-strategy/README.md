# CKQ-08 — AI 팀원 전략 ↔ 검색기 규칙 대응 및 대표 1종 패치

기준: `origin/main` `abd70a4` (2026-12-06 11:39 KST) · 격리 브랜치 `choco/ckq-08-crew-strategy-patch`
검수 기준: PR #1 `DOT SPEC CKQ-08` (comment 7450250293) · `DOT ASK CKQ-08` (comment 7450171127)

## 결론

- 게임의 AI 팀원은 **직종별 전문 전략(`skill`)을 표시·자문 문구로만** 갖고 있고, 실제 일일 손익은
  **모든 팀원이 같은 식**(시장 등락 × 베타 × 교본·아이템 보정)으로 계산된다. 즉 "추세 확인"과
  "단기 반등"이 손익에서 구분되지 않는다.
- 검색기(`scripts/engine.js`)에는 그 전문 전략에 그대로 대응하는 지표·판정 함수·체결 규약이 이미 있다.
- 이 패치로 **대표 1종(추세 애널리스트)** 만 검색기 규칙(20·60일선 게이트, 종가 판단 → 다음 시가 체결)으로
  옮긴 독립 모듈을 만들었다. **본편·게임 정산·지갑·상점·게시판은 한 줄도 바꾸지 않았다.**

## 1. 기존 팀원 운용 (`hq/js/hq_crew.js`)

| 항목 | 위치 | 내용 |
|---|---|---|
| 직종 정의 | `hq_crew.js:1596-1689` | `CREW` 26종: `alloc`(설계 운용액) · `beta` · `pay` · `cap` · `skill`(전문 기법 문구) · `say` |
| 전문 기법의 쓰임 | `hq_crew.js:797, 851, 895, 918, 1294`, `355` | 상점·팀원 카드 표시, hq-ai 자문 프롬프트(`전공:` 문구)뿐 — **손익 계산에 들어가지 않는다** |
| 하루 손익 | `hq_crew.js:691-695` `personDay()` | `personAlloc × c.beta × marketChg() × personBookMul × (1+가구 수익%)` — 가격 봉을 읽지 않고 **그날 QQQ 등락 한 값**만 쓴다 |
| 보정 | `630-651` `crewFastDef`·`crewBookTilt`·`crewCapture` | QQQ 50일선·공포탐욕 점수·교본 4종으로 노출 배율만 조정 |
| 개인 순손익 | `696-706` `personDayNet()` | 보조템·팀 케미·레벨 보너스(대칭)·방어템, `marketChg()<0 && role!=='guard'` 완충 |
| 일일 정산 | `1456-1512` `crewSettle()` | 급여·성과 보수 차감 후 `SHOP.prize` 가산, 하루 상한 총순자산 3%(`660-662`) |
| 성향 | `1768-1772` `CREW_TEND` | 라벨(안정/균형/공격)만 — 계산에 쓰이지 않음 |
| 배틀 손익 | `hq_bank_office.js:754-768` `aiBattlePnl()` | 이름·날짜 해시 노이즈 × QQQ 등락 × `play` 문자열의 공격/보수 배율 |

→ 직종 차이는 `beta`(0.3 가드 ~ 2.0 모멘텀)와 표시 문구뿐이다. **진입·청산·대기라는 판단 자체가 없다.**

## 2. 검색기 (`scripts/engine.js`)에서 골라낸 재사용 조건

**재사용 A — 판단(종가)과 체결(다음 시가)의 분리 + 양방향 비용**
`engine.js:933-937` `swingSim()`: `① 시가 집행 — 직전 종가에 정해진 주문` → `pendEntry`/`pendExit` 를
다음 봉 `O[i]` 로 체결. 비용은 `engine.js:472-475` `TREND_P.fee = 0.0003`(매수·매도 각각).
이 패치의 `analystReplay()` 는 **같은 규약**을 쓴다: 판단 인덱스 `i` → 체결 인덱스 반드시 `i+1`,
마지막 봉 판단은 `pending`(체결 없음), 시가 없으면 `보류`.

**재사용 B — 이동평균 게이트(ma20 · ma60)의 지표 정의**
`engine.js:197-239` `computeIndicators()` 가 `ind.ma20 = sma(c,20)`(`206`), `ind.ma60 = sma(c,60)`(`207`)을
만든다. 패치는 이 값을 **다시 계산하지 않고 그대로 받아** 쓴다(검색기 차트·백테스트와 같은 숫자).
시장 단계는 `engine.js:428-462` `marketRegimeMap()`(QQQ 20·50·100일선 → `tw` 1/0.5/0)과
`497-513` `trendEntryAt()`(tw=0이면 진입 제한, QQQ RSI(2)<5 예외)이 담당한다 — **이번에는 쓰지 않았다**(아래 3).

**일부러 쓰지 않은 것(숨은 규칙 혼입 방지)**
- `engine.js:783-793` `swingExitAt()` 의 `ma20Confirm`(2일 연속 이탈)·`ma20Gate`(+5% 게이트) → 스펙은 "20일선 아래 청산" 한 줄.
- `engine.js:472-475` 추세형 6ATR 손절·10ATR 트레일·최소 보유 3일 → 스펙에 없다. 손절 규칙을 몰래 넣지 않았다.
- `engine.js:2740-2775` `vcpSetup()` 수축 기준 60%·베이스 12~60봉 → VCP 스펙은 25%·10봉 대 10봉.

## 3. 대표 유형 1종 — 추세 애널리스트 (`analyst`)

`ext/ckq08-crew-strategy/crew_scanner_rules.js` · 규칙 버전 **`ckq08.analyst.ma20-60.close.v1`**

| 항목 | 규칙 |
|---|---|
| 진입 판단 | 종가 > MA20 **그리고** 종가 > MA60 |
| 청산 판단 | 종가 < MA20 |
| 대기 | 신호 미충족(·확인 전) · 포지션 보유 중 청산 신호 없음 · 이력 부족(60봉 미만) |
| 판단 근거 | 해당 일봉 종가까지만 (`series.c[i]`, `ind.ma20[i]`, `ind.ma60[i]`) |
| 체결 | 다음 실제 관측 시가 `series.o[i+1]`, 다음 봉이 없으면 `pending` |
| 비용 | 0.0003 (매수·매도 각각) |
| 기록 | 규칙 버전 · 판단일 · 판단 종가 · MA20/MA60 · 사유 · 체결일·체결가·수량·비용 · 순손익 · `gameBuffApplied:false` |

`ruleFor(k)` 는 `hl_analyst3/5/7` 같은 고레벨 즉시전력을 **직종 규칙 상속**으로 처리한다(유형·직급을 늘리지 않음).
`RULE_MAP` 에 나머지 직종의 검수 규칙 문장과 보류 사유를 함께 적어 두어, 다음 검수 때 규칙만 켜면 되게 했다.

## 4. 보류 · 제외

- **보류(원인 데이터 없음)**: `elliott`(파동 확정 시점 검증 미해결 — `engine.js:1426-1473` `ewPostOk`·`ewRules`),
  `value`(PER·PBR·실적 시계열 없음), `macro`(공포탐욕 과거 시계열·금리/달러 없음), `factor`(밸류·퀄리티 원천 없음).
- **대상 제외(비전략 보조)**: `intern1` 리서치 인턴, `intern3` 공시·뉴스 막내.
- **향후 spec**: `scout`·`momentum`·`candle`·`ichimoku`·`vcp`·`guard`·`pm`·`intern2` — 스펙 문장만 옮겨 적었다.

## 5. 검사 결과

- `python3 ext/ckq08-crew-strategy/selftest.py` → **16 pass · 0 fail** (합성 봉: 미래참조 없음·pending·보류·순손익 식·규칙 버전)
- `python3 ext/ckq08-crew-strategy/selftest.py --real` → NVDA 1,505봉에서 체결 128 · 청산 64 · 대기 1,317, pending 0
  (구현 확인용 1종목 실행이며 **성과 주장이 아니다** — 여러 종목 비교·회귀는 Dot 담당)
- `python3 scripts/check_invariants.py` → **150 pass · 0 fail** (이 브랜치 작업본, 추가 파일이 구조 검사를 깨지 않음)

## 6. 무수정 확인

`investment-data.html` · `scripts/board-strategy-generator.*` · `hq/js/hq_crew.js` · `hq/js/hq_bank_office.js` ·
`scripts/engine.js` · 상점·지갑·정산·`main` 배포: **변경 없음**. 이 폴더는 `hq/index.html`·`index.html` 이 로드하지 않는다
(독립 폴더·독립 진입점 — 확장팩 분리 원칙).

## 7. 다음 단계

1. Dot 검수: 규칙 문장·보류 사유·기록 필드가 `DOT SPEC CKQ-08` 과 맞는지.
2. 합의 후에만 게임 쪽 연결(팀원 카드에 '규칙 버전' 표시 등)을 별도 승인으로 진행. **게임 정산식·지갑은 그대로** 둔다.
3. `scout`(RSI(2) 10 상향 돌파 + MA60) 를 다음 후보로 — `engine.js:34-52 rsi`, `814-831 swingEntryAt` 재사용 가능.
