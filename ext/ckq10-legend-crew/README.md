# CKQ-10 — 차트 기반 전설 기법 팀원 2인 식별자 · 전략 연결 스캐폴드

기준: `origin/main` `44fa1ff` (2026-12-06 12:16 KST) · 격리 브랜치 **`choco/ckq-10-legend-crew-scaffold`**
요청: PR #1 `DOT ASK CKQ-10` (comment `7450505562`)
규칙 원본: `dot/crew-chart-legend` 커밋 `8ced09e` 의 `hq/js/hq_crew_chart_legend.mjs`

## 결론

- 승인된 전설 기법 2명(**터틀 추세추종가** · **VCP 압축 돌파가**)의 **상점 식별자**와 **팀원당 전략 1개 고정 연결**을
  독립 확장 모듈 `ext/ckq10-legend-crew/` 에 준비했습니다. 본편(`hq/index.html`·`index.html`)은 이 모듈을 로드하지 않습니다.
- 규칙은 새로 만들지 않았습니다. 닷의 검증 모듈(`8ced09e`)을 **주입받아** 그대로 쓰고, 규칙 버전·라벨·최소 봉·거래량 사용 여부가
  원본과 다르면 세션 생성 자체를 거부합니다.
- **상점 등록·채용·지급은 모두 꺼져 있습니다.** 실제 팀원별 신호→체결→지급 경로가 검증되기 전에는
  기존 QQQ 공통 등락으로 대신 지급하지 않고, 신규 채용도 열지 않습니다(가드 3중).
- 닷이 CKQ-09에서 지적한 **실행 멱등 키 · 기간 키**를 이번 모듈에 넣었습니다(§5). 같은 실행 재시도는 원장을 다시 쌓지 않고,
  같은 기간의 다른 `from/to` 는 거부합니다. 추가로 **같은 날짜 범위의 다른 종목**이 같은 시세로 통과하던 구멍을 막았습니다(§5-3).
- `hq/js/hq_crew.js` · `ext/ckq09-short-crew/` · 전략기 테스트 · 지갑·정산 · `main`: **변경 0**.

## 1. 신규 상점 팀원 2인 — 식별자 · 전략 · 규칙 버전

| # | 식별자(`k`) | 상점 이름 | 담당 전략(`strategyKey`) | 규칙 버전 | 최소 봉 | 거래량 |
|---|---|---|---|---|---|---|
| ① | `lg_turtle` | 터틀 추세추종가 | `turtle55` | `ckq10.lg_turtle@turtle-style-long-55-20-v1` | 55 | 미사용 |
| ② | `lg_vcp` | VCP 압축 돌파가 | `vcp3` | `ckq10.lg_vcp@vcp-inspired-long-3-stage-v1` | 24 | 사용 |

규칙 버전 문자열은 `ckq10.<상점 key>@<원본 모듈 version>` 형식입니다. 뒤쪽 `@` 이후는 `hq_crew_chart_legend.mjs`
`legendRules[key].version` 과 **글자 단위로 같아야** 세션이 열립니다.

| 전략 | 진입 판단(그날 종가까지) | 청산 판단 |
|---|---|---|
| `turtle55` | 당일 종가 > 직전 55봉(당일 제외) 최고가 | 당일 종가 < 직전 20봉(당일 제외) 최저가 → 다음 시가 |
| `vcp3` | 직전 24봉을 8봉씩 3구간으로 나눠 고저폭이 앞 구간의 **85% 이하**로 두 번 수축 + 최근 8봉 평균 거래량 ≤ 첫 구간의 **80%** + 당일 종가 > 최근 8봉 고점 + 당일 종가 > MA20 + 당일 거래량 ≥ 최근 8봉 평균의 **1.3배** | 당일 종가 < MA20 → 다음 시가 |

두 전략 모두 **롱 전용 · 단일 포지션 · 보유기간 상한 없음(신호 청산)** 입니다. CKQ-09 단기 4인의 ‘진입일 포함 세 번째
거래일 시가 청산’ 규칙을 가져오지 않았습니다(전설 기법은 추세를 태우는 규칙이라 상한이 없습니다).

> `price` · `alloc` · `beta` · `pay` 는 `shopCardPlan()` 안의 **제안값**입니다(운용 $96,000 · $104,000).
> 상점 반영 전에 대표/닷이 정합니다. `beta` 는 실제 체결 손익이 붙기 전까지 지급 계산에 쓰지 않습니다.

## 2. 기존 팀원과 분리 — 겹치지 않는 근거

- 게임 `CREW`(`hq/js/hq_crew.js:1589`)는 24종이고 key 는 `analyst, value, candle, scout, elliott, ichimoku, momentum,
  vcp, guard, macro, factor, pm, intern1~3, hl_*` 입니다. 신규 2개 key(`lg_*`)는 이 목록에 없습니다(자체검사에서 2/2 확인).
- **기존 `vcp`(‘VCP·쌍바닥헌터’)** 와 합치지 않았습니다. 그 팀원은 VCP와 쌍바닥을 함께 다루는 기존 직종이고,
  `lg_vcp` 는 3단 수축 + 거래량 감소 + 돌파 거래량만 보는 별도 규칙입니다. 쌍바닥·장악형 판정 코드는 이 모듈에 없습니다
  (자체검사: 규칙 문장에 `engulf`·`장악`·`double bottom`·`쌍바닥` 토큰 0).
- **기존 `candle`(‘캔들 패턴 스캐너’)** 의 상승 장악형 진입과 섞지 않았습니다. `lg_vcp` 의 VCP 판단 사유가 장악형 사유로
  바뀌면 세션이 `entry reason=` 으로 거부합니다(자체검사).
- **기존 `momentum`(252봉 신고가)** 과 터틀(55봉 고점)은 기간·청산이 다릅니다. 터틀은 모멘텀 팀원의 규칙을 상속하지 않습니다.
- CKQ-09 단기 4인(`sh_*`)과는 key·전략·체결 계약(보유 상한)이 모두 다르며, 파일 경로도 `ext/ckq09-short-crew/` 와 분리했습니다.
- `CREW_FACE`(`1572`) · `CREW_TEND`(`1761`) 에도 신규 key 를 넣지 않았습니다.

## 3. 상점 등록 스캐폴드 — 지금은 계획만, 활성화는 별도 승인

`shopCardPlan()` 이 `CREW.push()` 로 바로 붙일 수 있는 카드 2장을 반환합니다. `cap` 문구는 게임이 실제로 쓰는 표시값으로
맞췄습니다 — 운용 = `alloc`, 일급 = `pay × CREW_PAY_BASE(0.25)`(`hq/js/hq_crew.js:1748`). 카드 렌더링의 `crewCapDesc()`(`455`)가
그 두 숫자를 `alloc`·`pay` 로 다시 쓰므로 미리 같은 값으로 두었습니다(제안 카드 기준 표시: 운용 $96,000 · $104,000 · 일급 $16 · $18).
cap 의 보유 문구는 단기 팀원의 `1~3거래일` 대신 `신호 청산` 입니다.

활성화할 때 손대야 할 표면(모두 **이번 브랜치에서 미변경**):

| 표면 | 위치 | 필요한 일 |
|---|---|---|
| 팀원 정의 | `hq/js/hq_crew.js:1589` `CREW` | 카드 2장 추가(채용가·운용액·beta·일급 확정 후) |
| 초상화 세트 | `hq/js/hq_crew.js:1572` `CREW_FACE` | key 별 사진 세트 추가 |
| 성향 | `hq/js/hq_crew.js:1761` `CREW_TEND` | `hot`/`bal` 지정(표시용) |
| 회의실 자산가치표 | `scripts/ui.js` `HQ_CREW_TBL` (읽기 전용 사본) | 신규 팀원 가격 추가 |
| 부서 배치 | 사용자 조작 | 코드 변경 없음 |
| AI 시뮬 로스터 | `hq/js/hq_meetroom.js` | 대회 AI 대표 5역할 고정 — 신규 편성은 별도 결정 |

## 4. 가드 — QQQ 대체 지급 금지 · 신규 채용 비활성 (3중)

| # | 지점 | 동작 |
|---|---|---|
| 1 | `legend_crew_registry.js` `RECRUIT` | `enabled:false` · `listedInShop:false` · 사유 `payout_path_not_ready`. `recruitBlocked()` 는 항상 `canRecruit:false` |
| 2 | 게임 본편(미변경 상태 그대로) | 신규 key 가 `CREW` 에 없어 `crewInfo()`(`442`)가 `null` → 상점 목록에 안 뜨고 `crewBuy()`(`1390`)가 첫 줄 `if (!c) return;` 로 즉시 반환. 미등록 직종 인원은 `crewPeopleInit()`(`575`)의 `filter(p.role && crewInfo(p.role))` 에서 정산 대상 제외 |
| 3 | 지급 함수 | `dailyPnl()` 은 `{payable:false, pnl:0, qqqFallbackUsed:false, marketContextRead:false}` 만 반환하고 **시장값을 읽지 않음**. `registerFallback()` 은 `qqq_fallback_forbidden` 예외. 모듈 소스에 `marketChg`·`CKQ_MARKET`·`CKQ_WALL`·`qqq.chg` 토큰 없음(자체검사) |

즉 신규 팀원이 게임에서 지급받는 경로는 **아직 없습니다**. 실제 체결 원장이 붙기 전까지 `personDay()`(`691`)의
`운용액 × beta × QQQ 등락` 식으로 대신 계산하지 않습니다.

## 5. 연결 구조 — 전략 잠금 · 원장 분리 · 기간/멱등 키

### 5-1. 팀원당 전략 하나로 잠금 · 원장 분리

- 세션은 생성 시 `strategyKey` 가 고정되고, `judge()`·`replay()` 는 그 key 로만 원본 모듈을 호출합니다.
  `assertSameStrategy(other)` 는 다른 key 를 `cross_strategy_forbidden` 으로 거부합니다.
- 주입 모듈의 `legendRules[key]` 가 **version · label · minBars · usesVolume** 중 하나라도 다르면 세션을 만들지 않습니다.
- 세션마다 `ledger`(실행 수·중복 수·체결 수·비용 합·순손익·규칙 버전)를 따로 쌓습니다.
- 공유하는 것은 **같은 봉 배열 + 같은 기간 키**뿐입니다. 배열이 바뀌면 `market_mismatch`, 재생 중 값이 바뀌면 `market_mutated`.

### 5-2. 기간 키 · 실행 멱등 키 (CKQ-09 지적 반영)

| 키 | 계산 | 쓰임 |
|---|---|---|
| `periodKey` | `첫 봉 날짜..끝 봉 날짜#봉수` (`rows[from].date .. rows[to-1].date`) | 세션이 첫 실행에서 기간을 잠그고, **다른 `from/to` 창은 `period_mismatch`** 로 거부 |
| `executionKey` | `팀원 · 전략 · 규칙 버전 · 시세 지문 · 기간 키 · 자본 · 수수료 · 슬리피지` 의 FNV-1a 32bit 해시 | 같은 실행 재시도 = 같은 키 → **원장을 다시 쌓지 않고 캐시 결과 + `deduplicated:true`** 반환 |

- 같은 기간에 비용·자본이 다르면 실행 키가 달라지므로 `run_key_conflict` 로 거부합니다(별도 세션 필요).
- 실행 키는 모듈의 `RUNS` 원장에 남고 `runRegistry()` 로 확인할 수 있습니다. **영속 지급 경로는 이 키를 지갑 원장에 저장해
  재기동 뒤에도 같은 실행을 두 번 지급하지 않아야 합니다** — 이번 브랜치에서는 지급 코드를 만들지 않았습니다.
- 자체검사에서 같은 재생을 두 번 돌려 **체결 합계가 2로 유지**(CKQ-09의 2→4 중복 재현), 다른 세션의 같은 실행도 원장 0 으로 확인했습니다.

### 5-3. 시세 지문에 내용 해시 포함 — 같은 날짜 범위의 다른 종목 구분

실데이터 확인 중, 시세 지문을 `봉수|첫날|끝날` 로만 두면 **같은 거래일 4종목이 같은 실행 키**가 되어 두 번째 종목이
중복으로 처리되는 문제를 발견했습니다. 지문에 봉별 `date|open|high|low|close|volume` FNV 해시를 넣어 종목이 다르면
지문·실행 키도 달라지게 했고, 같은 배열을 다시 넣을 때만 중복 처리됩니다(자체검사 2건).

### 5-4. 체결 계약 검사 `checkFillContract()`

체결일 > 판단일, **체결은 판단 봉의 바로 다음 실제 관측 봉 시가**, 판단 봉은 재생 창 안, 가격·수량·비용 유효,
**매수는 보유 중 불가 · 매도는 보유 없이 불가**(롱 단일 포지션), 청산 보유 1거래일 이상, 체결마다 규칙 버전,
마지막 체결과 `openPosition` 일치, 게임 버프 미적용. 판단 배열은 창 길이와 같아야 하고, 매수 사유는
`prior_55_high_broken`/`three_stage_contraction_breakout`, 매도 사유는 `prior_20_low_broken`/`close_below_ma20` 이어야 합니다.

## 6. 자체 검증 결과

| 검사 | 결과 |
|---|---|
| `python3 ext/ckq10-legend-crew/selftest.py` | **92 pass · 0 fail · 0 skip** (식별자·전략 잠금·규칙 버전·체결 계약·기간/멱등 키·시세 공유·원장 분리·지급 가드·등록 계획·게임 소스 정적 확인 + 원본 모듈 재생) |
| 실제 원본 모듈 재생 | `8ced09e` 의 `hq_crew_chart_legend.mjs` 로 2규칙 × NVDA·MSFT·AAPL·QQQ = **8회 실행 · 계약 위반 0**. 터틀 101체결 · VCP 24체결, 최장 보유 138거래일, 첫 체결은 모두 판단 다음 봉 시가. **구현 확인이며 성과 주장이 아닙니다** |
| `python3 scripts/check_invariants.py` | **150 pass · 0 fail** (이 브랜치 작업본) |

> 스크래치 실행은 커밋하지 않았습니다. quickjs 에는 `Object.hasOwn` 이 없어 그 한 줄만 shim 했고(`export` 제거도 실행용),
> 원본 파일은 수정하지 않았습니다.

## 7. 비대상 무수정 확인

`git diff --stat origin/main...HEAD` = 신규 3개 파일(`ext/ckq10-legend-crew/`의 README·모듈·selftest)뿐입니다.
`hq/js/hq_crew.js` · `ext/ckq09-short-crew/` · `hq/js/hq_bank_office.js` · `scripts/engine.js` ·
`scripts/board-strategy-generator.*` · `investment-data.html` · 상점·지갑·정산·`main` — **변경 0**.
PR 오픈·병합·배포 없음(브랜치 푸시만).

## 8. 닷에게 넘기는 결정 사항

1. **상점 경제값** — `price`·`alloc`·`beta`·`pay` 제안값($2,400/$2,600 · $96,000/$104,000) 검토. beta 는 실제 체결 손익이 붙을 때 의미가 생깁니다.
2. **비교 기준** — 원본 모듈 기본값(자본 10,000 · 수수료 0.0003 · 슬리피지 0.0005)을 기록만 했습니다. CKQ-08 지적대로 슬리피지·투자금 운용 기준을 맞춘 뒤 확정 필요.
3. **지급 방식** — 실행 원장의 순손익을 어떤 주기로 게임머니에 반영할지, `executionKey` 를 지갑 원장 어디에 영속 저장할지. 이번 브랜치에서는 **지급 코드를 만들지 않았습니다**.
4. **채용 활성 시점** — 신호→체결→지급 경로가 게임에 연결되고 검수된 뒤에만 `CREW` 등록·`RECRUIT.enabled` 전환(별도 승인).
