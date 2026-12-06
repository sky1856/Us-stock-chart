# CKQ-09 — 단기매매 전담 팀원 4인 식별자 · 전략 연결 스캐폴드

기준: `origin/main` `44fa1ff` (2026-12-06 12:09 KST) · 격리 브랜치 **`choco/ckq-09-short-crew-scaffold`**
요청: PR #1 `DOT ASK CKQ-09` (comment `7450337002`)
검수 반영: PR #1 `DOT ACK CKQ-09` (comment `7450531840`) — ① 재시도 체결 합계 중복 ② 같은 배열의 다른 `from/to` 통과
규칙 원본: `dot/ckq-08-short-rules` 커밋 `fd707e2` 의 `hq/js/hq_crew_short_paper.mjs` (규칙 버전 `crew-short-daily-v1`)

## 결론

- 승인된 단기매매 전담 4명의 **상점 식별자 4개**와 **팀원당 전략 1개 고정 연결**을 독립 확장 모듈
  `ext/ckq09-short-crew/` 에 준비했습니다. 본편(`hq/index.html`·`index.html`)은 이 모듈을 로드하지 않습니다.
- 규칙은 새로 만들지 않았습니다. 닷의 검증 모듈(`crew-short-daily-v1`)을 **주입받아** 그대로 쓰고,
  규칙 버전·전략 사유가 다르면 세션 생성 자체를 거부합니다.
- **상점 등록·채용·지급은 모두 꺼져 있습니다.** 실제 신호·체결·지급 경로가 준비되기 전에는
  기존 QQQ 공통 등락으로 대신 지급하지 않고, 신규 채용도 열지 않습니다(가드 3중).
- `hq/js/hq_crew.js` · 전략기 테스트 · 지갑·정산 · `main`: **변경 0**.

## 1. 신규 상점 팀원 4인 — 식별자 · 전략 · 규칙 버전

| # | 식별자(`k`) | 상점 이름 | 담당 전략(`strategyKey`) | 규칙 버전 | 최소 봉 |
|---|---|---|---|---|---|
| ① | `sh_rebound` | 급락 반등 전담 | `rebound` (급락 반등형) | `ckq09.sh_rebound@crew-short-daily-v1` | 3 |
| ② | `sh_breakout` | 단기 박스 돌파 전담 | `breakout` (단기 박스 돌파형) | `ckq09.sh_breakout@crew-short-daily-v1` | 10 |
| ③ | `sh_engulfing` | 캔들 반전 전담 | `engulfing` (캔들 반전형) | `ckq09.sh_engulfing@crew-short-daily-v1` | 1 |
| ④ | `sh_pullback` | 상승 추세 눌림목 전담 | `pullback` (상승 추세 눌림목형) | `ckq09.sh_pullback@crew-short-daily-v1` | 24 |

진입 조건은 `hq_crew_short_paper.mjs` `entrySignal()` 문장을 그대로 옮겼습니다.

| 전략 | 진입 판단(그날 종가까지) |
|---|---|
| `rebound` | 전일·전전일 종가 연속 하락(전일 < 전전일 < 3일 전) + 전일 종가 ≤ 3일 전 종가 × 0.97 + 당일 종가 > 전일 고가 + 당일 양봉 |
| `breakout` | 직전 10봉(당일 제외) 고저폭이 저점 대비 8% 이내 + 당일 종가 > 그 10봉 최고가 |
| `engulfing` | 전일 음봉 + 당일 양봉 + 당일 시가 ≤ 전일 종가 + 당일 종가 ≥ 전일 시가(전일 몸통 장악) |
| `pullback` | MA20 > 5봉 전 MA20(상승) + 당일 종가 > MA20 + 전일·전전일 연속 하락 + 당일 종가 > 전일 종가 + 당일 종가 ≤ 직전 10봉 최고가 |

공통 청산(원본 `replay()`): 신호봉(판단일) 저가를 종가가 깨면 **다음 일봉 시가**, 아니면 **진입일 포함 세 번째 거래일 시가**.

> `price` · `alloc` · `beta` · `pay` 는 `shopCardPlan()` 안의 **제안값**입니다. 상점 반영 전에 대표/닷이 정합니다.
> `beta` 는 지급 계산에 쓰이지 않습니다(아래 4). 상점 카드의 '기대 생산/일' 표시도 `4bcae35`(2026-12-06)에서
> 이미 빠졌으므로, 지금은 자산가치·장식용 자리값도 아닌 **자리표시자**입니다.

## 2. 기존 스윙 팀원과 분리 — 겹치지 않는 근거

- 게임 `CREW` 는 `hq/js/hq_crew.js:1589` 부터 **24종**(일반 12 · 신입 3 · 고레벨 즉시전력 9)이고,
  key 는 `analyst, value, candle, scout, elliott, ichimoku, momentum, vcp, guard, macro, factor, pm, intern1~3, hl_*` 입니다.
  신규 4개 key(`sh_*`)는 이 목록에 없습니다(자체검사에서 4/4 확인).
- 신규 4인은 `base` 없는 **새 직종**입니다. `hl_*`(고레벨 즉시전력)처럼 기존 직종 규칙을 상속하지 않고,
  각자 자기 전략 하나만 가집니다. 기존 팀원 배열에 병합·수정한 곳은 없습니다.
- `CREW_FACE`(`1572`) · `CREW_TEND`(`1761`) 에도 신규 key 를 넣지 않았습니다.

## 3. 상점 등록 스캐폴드 — 지금은 계획만, 활성화는 별도 승인

`shopCardPlan()` 이 `CREW.push()` 로 바로 붙일 수 있는 카드 4장을 반환합니다.
`cap` 문구는 게임이 실제로 쓰는 표시값으로 맞췄습니다 — 운용 = `alloc`, 일급 = `pay × CREW_PAY_BASE(0.25)`
(`hq/js/hq_crew.js:1748`). 카드 렌더링의 `crewCapDesc()`(`455`)가 그 두 숫자를 `alloc`·`pay` 로 다시 쓰므로
미리 같은 값으로 두어 숫자와 문구가 갈라지지 않게 했습니다(제안 카드 기준 표시: 운용 $44,000~$72,000 · 일급 $8~$12).

활성화할 때 손대야 할 표면(모두 **이번 브랜치에서 미변경**):

| 표면 | 위치 | 필요한 일 |
|---|---|---|
| 팀원 정의 | `hq/js/hq_crew.js:1589` `CREW` | 카드 4장 추가(채용가·운용액·beta·일급 확정 후) |
| 초상화 세트 | `hq/js/hq_crew.js:1572` `CREW_FACE` | key 별 사진 세트 추가(없으면 사진이 비고 이름 성별이 analyst 로 떨어짐) |
| 성향 | `hq/js/hq_crew.js:1761` `CREW_TEND` | `hot`/`bal` 지정(표시용) |
| 채용 카드 문구 | `hq/js/hq_crew.js:850` 부근(4bcae35) | 카드에 시뮬레이션 수익 표시 없음 — 신규 카드도 같은 원칙 유지(수정 불필요) |
| 회의실 자산가치표 | `scripts/ui.js:8094` `HQ_CREW_TBL` (읽기 전용 사본) | 신규 팀원 가격 추가(회의실 순위 총순자산에 반영되게) |
| 부서 배치 | 사용자 조작 | 코드 변경 없음(입사 후 대표가 배치) |
| 퀴즈 보너스 | `hq/js/hq_crew.js:440` `scoutQuizBonus()` | 대상 아님(스카우터 전용) — 신규 보너스는 만들지 않음 |
| AI 시뮬 로스터 | `hq/js/hq_meetroom.js:1886` | 대회 AI 대표 5역할 고정 — 신규 팀원 편성은 별도 결정 |

## 4. 가드 — QQQ 대체 지급 금지 · 신규 채용 비활성 (3중)

| # | 지점 | 동작 |
|---|---|---|
| 1 | `ext/ckq09-short-crew/short_crew_registry.js` `RECRUIT` | `enabled:false` · `listedInShop:false` · 사유 `payout_path_not_ready`. `recruitBlocked()` 는 항상 `canRecruit:false` |
| 2 | 게임 본편(미변경 상태 그대로) | 신규 key 가 `CREW` 에 없어 `crewInfo()`(`hq_crew.js:442`)가 `null` → 상점 목록에 안 뜨고 `crewBuy()`(`1390`)가 첫 줄 `if (!c) return;` 로 즉시 반환. 미등록 직종 인원은 `crewPeopleInit()`(`575`)의 `filter(p.role && crewInfo(p.role))` 에서 정산 대상에서 빠짐 |
| 3 | 지급 함수 | 모듈 `dailyPnl()` 은 `{payable:false, pnl:0, qqqFallbackUsed:false}` 만 반환하고 **시장값을 읽지 않음**. `registerFallback()` 은 `qqq_fallback_forbidden` 예외. 모듈 소스에 `marketChg`·`CKQ_MARKET`·`CKQ_WALL`·`qqq.chg` 토큰이 없음(자체검사) |

즉 신규 팀원이 게임에서 지급받는 경로는 **아직 없습니다**. 실제 체결 원장이 붙기 전까지 `personDay()`(`691`)의
`운용액 × beta × QQQ 등락` 식으로 대신 계산하지 않습니다.

## 5. 연결 구조 — 팀원당 전략 하나로 잠금 · 원장 분리 · 시세만 공유

`createSession(crewKey, rules)` 은 다음을 코드로 강제합니다.

- **전략 잠금**: 세션은 생성 시 `strategyKey` 가 고정되고, `judge()`·`replay()` 는 그 key 로만 원본 모듈을 호출합니다.
  `assertSameStrategy(other)` 는 다른 key 를 `cross_strategy_forbidden` 으로 거부합니다(진입·청산 결합, 미충족 신호의 대체 거래 불가).
- **규칙 버전 고정**: 주입 모듈의 `ruleVersion` 이 `crew-short-daily-v1` 이 아니거나, `strategies[key].reason` 이
  팀원의 사유(`two_down_then_rebound` 등)와 다르면 세션을 만들지 않습니다.
- **판단·체결·비용·손익 분리**: 세션마다 `ledger`(체결 수·비용 합·순손익·규칙 버전)를 따로 쌓습니다.
- **같은 시세·기간만 공유**: 첫 호출의 봉 배열 지문(행수·첫날·끝날·내용 해시)과 **요청 `from`/`to` 기간 키**를
  기억하고, 다른 배열이면 `market_mismatch`, 다른 기간이면 `period_mismatch`, 재생 중 배열이 바뀌면
  `market_mutated` 로 거부합니다(공유 배열은 읽기 전용).
- **체결 계약 검사** `checkFillContract()`: 체결일 > 판단일(같은 날 체결 금지), 청산 보유 1~3거래일,
  체결마다 규칙 버전, 가격·수량·비용 유효, 게임 버프 미적용(`gameBuffApplied !== true`).

### 5-1. CKQ-09-FIX — 재시도 멱등 키 · 기간 키

닷 독립 검수에서 재현된 두 결함을 다음처럼 고쳤습니다.

**(1) 실행별 멱등 키 — 재시도가 원장을 다시 더하지 않는다**

| 항목 | 값 |
|---|---|
| 실행 키 | `팀원key · period:from..to · id:호출부키` 또는 `팀원key · period:from..to · auto:옵션 지문` |
| 실행 지문 | `시세 지문 · 기간 키 · 옵션 지문(정렬 직렬화)` |
| 같은 실행 재호출 | 저장된 결과 + `duplicate:true` · `ledgerApplied:false` 반환, **원장(체결 수·비용·순손익) 불변**, 실제 규칙 `replay()` 호출도 1회뿐 |
| 같은 키·다른 시세/기간/옵션 | `idempotency_conflict` |
| 빈 문자열 키 | `idempotency_key_invalid` |
| 옵션 생략 시 | 옵션 지문으로 자동 키 — 같은 인자 재시도는 자동으로 멱등 |

호출부가 시행(실행) ID를 못 줄 때도 `같은 인자 = 같은 실행`으로 보고 자동 키를 만듭니다.
`replay(rows, {from, to, idempotencyKey:'run-42', fee, slippage})` 처럼 명시 키를 주면 재시도·재전송을
호출부가 통제할 수 있고, **다른 키는 별도 실행**으로 원장에 적립됩니다(합산은 호출부 책임).

**(2) 기간 키 — 요청 `from`/`to` 를 명시**

| 항목 | 값 |
|---|---|
| 기간 키 | `period:{from}..{to}` (날짜는 `YYYY-MM-DD` 로 정규화) |
| 필수 | `replay()`·`judge()` 모두 `{from,to}` 없으면 `period_required` |
| 같은 배열·다른 `from`/`to` | `period_mismatch` (한 세션은 한 기간에 잠김) |
| 요청 기간이 배열 밖 | `period_out_of_range` (라벨만 바꿔 통과 방지) |
| `from > to`·날짜 형식 오류 | `period_invalid` |
| 원본 모듈에 넘기는 값 | 날짜를 봉 창 `[from, to)` **정수 인덱스**로 바꿔서 넘김 — 닷 `hq_crew_short_paper.mjs` 의 `replay()` 는 `from`/`to` 가 봉 인덱스이고 `invalid replay bounds` 로 검증한다. 호출부는 날짜만 준다 |
| 판단 봉이 기간 밖 | `judge_out_of_period` |
| 배열 전체를 기간으로 | `CKQ09.periodOf(rows)` 로 **명시** (암묵 기본값 없음) |
| 다른 기간이 필요하면 | 세션을 새로 만든다 — 기간별 원장·실행 기록이 분리됨 |

기록에도 기간 키가 남습니다 — `judge()` 결과의 `period.key`, `replay()` 결과의 `period`, `snapshot().periodKey`,
`sharedMarketCheck()` 가 네 세션의 **시세 지문 + 기간 키**를 함께 비교(`period_differs`).

## 6. 체결 계약 요약

| 항목 | 값 |
|---|---|
| 판단 | 해당 일봉 종가까지 (`daily_close`) |
| 체결 | 다음 실제 관측 일봉 시가 (`next_daily_open`) |
| 청산 기한 | 진입일 포함 세 번째 거래일 시가 (`entry_day_plus_2_open`) · 최대 보유 3 |
| 시간봉 | 일봉 (분봉·초단타 제외) |
| 비용 | 원본 모듈 기본값 수수료 0.0003 · 슬리피지 0.0005 (기록만) |
| 비교 기준 | **미확정** — 닷 ACK 대로 슬리피지·투자금 운용 기준을 맞춘 뒤 확정 |

## 7. 전략 아이템 효과 범위

`ITEM_EFFECT = { appliesToGameMoneyOnly:true, appliesToResearchOrder:false, appliesToResearchPnl:false, appliesToStrategyComparison:false }`
— 아이템 효과는 **게임머니 계산에만** 쓰고, 연구용 주문 판단·체결·비용·손익과 전략 간 비교에는 넣지 않습니다.
연구 원장 기록에는 항상 `gameBuffApplied:false` 입니다.

## 8. 자체 검증 결과

| 검사 | 결과 |
|---|---|
| `python3 ext/ckq09-short-crew/selftest.py` | **82 pass · 0 fail** (식별자·전략 잠금·규칙 버전·체결 계약·시세/기간 공유·원장 분리·재시도 멱등성·기간 키·지급 가드·등록 계획·게임 소스 정적 확인) |
| 재시도 멱등성 (닷 지적 재현→수정) | 같은 실행 3회 호출 시 체결 합계 **2 · 2 · 2** (수정 전 **2 → 4**), 규칙 `replay()` 실행 1회, `duplicate:true`·`ledgerApplied:false` |
| 기간 키 (닷 지적 재현→수정) | 같은 배열에 `2025-01-05..01-20` 후 `01-05..01-21`/`01-06..01-20` → **`period_mismatch`** (수정 전 둘 다 통과), 배열 밖 기간 `period_out_of_range` |
| 실제 원본 모듈 통합(스크래치) | `fd707e2` `hq_crew_short_paper.mjs` + 실제 `scripts/data.js` **NVDA·AAPL·MSFT·QQQ 1,505봉**, 기간 `2024-01-02..2025-12-31` → 봉 창 `[770,1272)` 502봉 판단. 4전략×4종목 **16회 모두** 같은 실행 3회 재호출에 체결 합계 불변(NVDA `sh_pullback` 38·38·38 등), 청산 보유 최대 3거래일, 배열은 불변. 같은 배열의 `to` 를 하루 당기면 `period_mismatch`. **구현 확인이며 성과 주장이 아니다** |
| 실제 규칙 모듈 연결 확인(스크래치) | 원본 `hq_crew_short_paper.mjs`(`fd707e2`)로 4전략 × NVDA·AAPL·MSFT·QQQ 1,505봉 = **16회 실행 · 계약 위반 0**. 최대 보유 3거래일, 첫 체결은 모두 판단 다음 날 시가 (예: `sh_pullback` NVDA 판단 2021-02-19 → 체결 2021-02-22 @14.78). **구현 확인용 1회 실행이며 성과 주장이 아닙니다** |
| `python3 scripts/check_invariants.py` | **150 pass · 0 fail** (이 브랜치 작업본) |

> 스크래치 실행은 커밋하지 않았습니다. quickjs 에는 `Object.hasOwn` 이 없어 그 한 줄만 임시 shim 했고
> (`export` 키워드도 실행용으로만 제거), 원본 파일은 수정하지 않았습니다.

## 9. 비대상 무수정 확인

`git diff --stat origin/main...HEAD` = 신규 3개 파일(`ext/ckq09-short-crew/`의 README·모듈·selftest)뿐입니다.
`hq/js/hq_crew.js` · `hq/js/hq_bank_office.js` · `scripts/engine.js` · `scripts/board-strategy-generator.*` ·
`investment-data.html` · 상점·지갑·정산·`main` — **변경 0**. PR 오픈·병합·배포 없음(브랜치 푸시만).

## 10. 닷에게 넘기는 결정 사항

1. **슬리피지·투자금 운용 기준** — 원본 모듈 기본값(0.0003 / 0.0005, 자본 10,000)을 그대로 기록만 했습니다. 비교 전 확정 필요.
2. **상점 경제값** — `price`·`alloc`·`beta`·`pay` 제안값(1,250~1,600 / 44,000~72,000) 검토. beta 는 실제 체결 손익이 붙을 때 의미가 생깁니다.
3. **채용 활성 시점** — 신호→체결→지급 경로가 게임에 연결되고 검수된 뒤에만 `CREW` 등록·`RECRUIT.enabled` 전환(별도 승인).
4. **지급 산식** — 실제 체결 원장의 순손익을 어떤 주기(일별/거래별)로 게임머니에 반영할지. 이번 브랜치에서는 **지급 코드를 만들지 않았습니다**.
5. **멱등 키 운용** — 재전송·재시도가 생기는 실제 실행 경로(예: 일일 배치 재실행)에서 시행 ID를 누가 발급할지.
   지금은 `idempotencyKey` 를 주면 그 키를, 안 주면 같은 인자 지문을 자동 키로 씁니다. 같은 키에 다른 옵션을
   재사용하면 `idempotency_conflict` 로 멈춥니다 — 키 발급 주체가 정해지면 그 규칙에 맞춰 조입니다.
