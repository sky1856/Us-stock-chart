# 본편(main) 연결 — 전략 체결 팀원 12장 (레벨1 6 · 고레벨 6)

- 브랜치: `choco/integrate-crew-strategies-main` (기준 `origin/main` `a94f7ac`, 2026-12-06)
- PR: #12 (`main` ← `choco/integrate-crew-strategies-main`)
- 대상: PR #1 `CKQ-08`·`CKQ-09`·`CKQ-10` 결과물의 본편 통합
- 회장님 지시(2026-12-06): "팀원으로 만들어 넣어" · "#42774 12개월 돌리기 삭제" · "#42791 레벨1 6명 고레벨 6명" · "#42808 전설은 7레벨"

## 1. 무엇이 상점에 들어갔나

| # | 카드(레벨1) | 식별자 | 담당 전략(잠금) | 규칙 버전 | 원본 모듈 |
|---|---|---|---|---|---|
| ① | 급락 반등 전담 | `sh_rebound` | `rebound` | `ckq09.sh_rebound@crew-short-daily-v1` | `hq_crew_short_paper.mjs` |
| ② | 단기 박스 돌파 전담 | `sh_breakout` | `breakout` | `ckq09.sh_breakout@crew-short-daily-v1` | 〃 |
| ③ | 캔들 반전 전담 | `sh_engulfing` | `engulfing` | `ckq09.sh_engulfing@crew-short-daily-v1` | 〃 |
| ④ | 상승 추세 눌림목 전담 | `sh_pullback` | `pullback` | `ckq09.sh_pullback@crew-short-daily-v1` | 〃 |
| ⑤ | 터틀 추세추종가 | `lg_turtle` | `turtle55` | `ckq10.lg_turtle@turtle-style-long-55-20-v1` | `hq_crew_chart_legend.mjs` |
| ⑥ | VCP 압축 돌파가 | `lg_vcp` | `vcp3` | `ckq10.lg_vcp@vcp-inspired-long-3-stage-v1` | 〃 |

**고레벨 즉시전력 6장** — `hl_sh_rebound`·`hl_sh_breakout`·`hl_sh_engulfing`·`hl_sh_pullback` = **Lv.5**, `hl_lg_turtle`·`hl_lg_vcp` = **Lv.7**.
`base` 가 각 원 직종을 가리켜 사진·성향·전략 엔진을 그대로 쓰고, 고용가만 원가 ×3.2(Lv.5)·×5.0(Lv.7) 로 올린다.
성과 보수는 기존 `hl_*` 와 같은 등급식(15%·18%·20%)이 `crewFeeOf()` 에서 그대로 적용된다.

- 상점 회사 탭(`[data-shop-pane="staff"]`)은 **팀원 카드만** 보여 준다 — 기본 15 + 🧭 전략 6 + ⭐ 고레벨 15.
- 카드는 세 구역이 **같은 함수**(`crewCardHTML()` in `hq_crew.js`)로 그려져 초상화·이름·설명·고용가·일급·`data-crewbuy` 버튼이 모두 동일하다.
- Dot 이 넣었던 `<details> AI 팀원 전략 모의 운용 · 단기 4종 / 전설 2종` 패널과 `hq/js/hq_crew_paper_replay.mjs` 는 **삭제**했다(회장님 #42774). 두 룰 모듈은 팀원 엔진으로 그대로 쓴다.

## 2. 하루 정산 = 실제 체결 실현손익

- 판단: 그날 일봉 **종가까지**. 체결: **다음 실제 관측 일봉 시가**(±고정 슬리피지). 비용은 원본 기본값(수수료 0.0003 · 슬리피지 0.0005).
- 정산 대상 봉: `hq/ckq_market.js` 의 `window.CKQ_CREW_BARS` — **검색기와 같은 `scripts/data.js`** 에서 AAPL·MSFT·NVDA·QQQ 최근 300봉을 일일 갱신기가 함께 생성한다(`scripts/hq_market.js`).
- `settleDay(personId, crewKey, {capital})`: 카드의 **운용액(`personAlloc`)** 을 종목 수로 나눠 실제 자본으로 넣고 엔진을 돌린 뒤,
  **그 거래일에 체결된 매도(netPnl)만** 합산한다. 매수만 있었던 날·관망일은 **$0**.
- 게임 버프(아이템·레벨)는 손익에 넣지 않는다(`gameBuffApplied:false`).
- 엔진이 직접 검사하는 체결 계약(`checkFills`): 체결일 > 판단일, **체결일 = 판단 다음 봉**, 가격 = 관측 시가 ± 슬리피지,
  수량·비용 유효, 매수 중 재매수·보유 없는 매도 금지, 마지막 체결과 `openPosition` 일치, 단기 4인 보유 1~3거래일.

## 3. 정산 멱등 — 거래일 키

| 항목 | 값 |
|---|---|
| 정산 키 | `사람 id \| 카드 키 \| 거래일(barDate)` |
| 정산 장부 | `localStorage['ckq.crew.strategy.days.v1']` — 개인·전략·거래일당 1건(최근 600건 유지) |
| 같은 거래일 재정산 | 저장된 결과 + `duplicate:true` · 지급하지 않음(이중 지급 금지) |
| 실행(재생) 장부 | `localStorage['ckq.crew.paper.ledger.v1']` — `run()` 의 기간·옵션 멱등 원장(감사·QA용) |
| 일일 정산 1회 | `SHOP.crewDay`(지갑) + 위 거래일 키 두 겹 |

## 4. QQQ 공통 등락 대체 지급 금지 (하드 가드)

| # | 지점 | 동작 |
|---|---|---|
| 1 | `personDay()` / `personDayNet()` | `c.strategy` / `crewPayoutBlocked(role)` 이면 **시장 등락을 읽기 전에 0** 반환 |
| 2 | `crewSettle()` | 전략 팀원은 `crewStrategySettle(p)` → `settleDay()` 실체결만. QQQ 경로 없음 |
| 3 | `crewPayToday()` | 일급은 `strategyPayMul(오늘 실현손익)` — QQQ 방어 배율을 쓰지 않는다(손실일 40% 감면만) |
| 4 | `hq_crew_strategy_paper.js` | `registerFallback()` 은 `qqq_fallback_forbidden` 예외, 소스에 `marketChg`·`CKQ_MARKET`·`CKQ_WALL` 토큰 0 |

## 5. 검증

| 검사 | 결과 |
|---|---|
| `python3 scripts/check_invariants.py` | **155 pass · 0 fail** |
| `python3 scripts/qa_crew_strategy_paper.py` | **61 pass · 0 fail** — 실제 `scripts/data.js` 1,505봉 6인×4종목 24회 재생 · 계약 위반 0 · 정산 실현손익=netPnl · 관망일 $0 · 같은 거래일 duplicate · 자본 2배=손익 2배 · 12장 roster/레벨/가격 |
| `python3 scripts/qa_crew_strategy_paper_browser.py` | **ALL PASS** — 390×844 부팅 에러 0, 상점 회사 탭에서 전략 6 + 고레벨 15 카드·`data-crewbuy` 노출, 클릭→확인→보유 1명(고레벨 Lv.7), 실체결 정산·duplicate·crewSettle 지갑 반영·새로고침 유지, 12개월 패널 삭제 확인 |
| `python3 scripts/qa_hq_2d_boot.py` | **ALL PASS** |

## 6. 남은 것 (닷·회장 판단)

1. **공개 게시판 카테고리** — 6인 전략을 게시판에 실으려면 `public_strategy_categories` check 확장 + 공개 문구 + `tools/board-ingest/adapter.mjs` 의 `PUBLIC_CATEGORY`/`PUBLIC_ACTORS` 확장이 먼저 필요하다.
2. **정산 장부의 서버 영속** — 지금 정산 기록은 지갑과 같은 기기의 localStorage(+`hq_wallets` 지갑 저장)에 남는다. 다른 기기에서 이어 하려면 서버 원장으로 옮기는 작업이 필요하다.
3. **정산 자본** — 카드의 운용액을 그대로 자본으로 넣는다(임의 배율 없음). 손실일 변동폭이 기존 팀원보다 큰 것은 실제 전략 손익이기 때문이다.
