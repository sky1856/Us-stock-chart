# 본편(main) 연결 — 전략 체결 팀원 6인 (단기 4 · 전설 2)

- 브랜치: `choco/integrate-crew-strategies-main` (기준 `origin/main` `a94f7ac`, 2026-12-06)
- PR: #12 (`main` ← `choco/integrate-crew-strategies-main`) — 직접 머지·배포 없음
- 같은 6인을 닷이 12:39 KST에 `main`에 먼저 연결(`4c0aea6`·`a94f7ac`) — 아래 0절에서 겹침을 정리했다.
- 대상: PR #1 `CKQ-08`·`CKQ-09`·`CKQ-10` 결과물의 본편 통합
- 원칙: **`main` 직접 머지·배포 없음** — PR 오픈 + 자체 검증까지만

## 0. 닷의 12개월 모의 패널과의 겹침 정리

닷이 먼저 올린 `hq/js/hq_crew_paper_replay.mjs` 는 같은 6전략을 **파일 안에 인라인 복사**해 12개월 모의 운용을 화면에 보여주는 리서치 패널이다(지갑·순위·게시판 미반영). 이 PR 은 그 패널을 **삭제하지 않고 그대로 두되**, 인라인 복사된 룰 두 벌만 `hq_crew_short_paper.mjs`·`hq_crew_chart_legend.mjs` **import 로 교체**했다(195줄 → 80줄).

- 근거: 인라인 사본은 원본과 주석 두 줄만 빼고 **바이트 단위로 동일**함을 확인했다.
- 동작 불변 확인: 교체 전/후 상점 패널을 Playwright 로 눌러 나온 문구가 **완전히 동일**(251거래일 · 급락 반등 24건 −$95.09 · 박스 돌파 68건 −$266.73 · 캔들 반전 58건 −$157.51 · 눌림목 80건 −$690.72 · 터틀 21건 −$617.00/−$489.80 · VCP 4건 +$260.91).
- 이렇게 하면 룰이 한 벌만 남고, 닷 패널과 이 PR 의 체결 원장이 **같은 규칙**을 쓴다.
- 역할 분담: 닷 = 보여주기(12개월 모의) · 이 PR = 채용·지급 가드 + 실행 멱등 원장 + 상점 '검수 대기' 카드.

## 1. 무엇을 연결했나

| # | 팀원 | 식별자(`k`) | 담당 전략(잠금) | 규칙 버전 | 원본 모듈 |
|---|---|---|---|---|---|
| ① | 급락 반등 전담 | `sh_rebound` | `rebound` | `ckq09.sh_rebound@crew-short-daily-v1` | `hq_crew_short_paper.mjs` |
| ② | 단기 박스 돌파 전담 | `sh_breakout` | `breakout` | `ckq09.sh_breakout@crew-short-daily-v1` | 〃 |
| ③ | 캔들 반전 전담 | `sh_engulfing` | `engulfing` | `ckq09.sh_engulfing@crew-short-daily-v1` | 〃 |
| ④ | 상승 추세 눌림목 전담 | `sh_pullback` | `pullback` | `ckq09.sh_pullback@crew-short-daily-v1` | 〃 |
| ⑤ | 터틀 추세추종가 | `lg_turtle` | `turtle55` | `ckq10.lg_turtle@turtle-style-long-55-20-v1` | `hq_crew_chart_legend.mjs` |
| ⑥ | VCP 압축 돌파가 | `lg_vcp` | `vcp3` | `ckq10.lg_vcp@vcp-inspired-long-3-stage-v1` | 〃 |

- 두 원본 모듈은 **손대지 않고 그대로** `hq/js/` 에 넣었다(주석 문구까지 동일).
  SHA-256: 단기 `741ba3d6…f7e6b` (`dot/ckq-08-short-rules` `fd707e2`), 전설 `fb1cbf41…07683` (`dot/crew-chart-legend` `8ced09e`).
- `hq/index.html` 의 module 스크립트가 두 `.mjs` 를 **동적 import** 해 `CKQ_CREW_PAPER.install()` 로 넘긴다.
  버전·사유·최소봉·거래량 사용 여부가 하나라도 다르면 install 이 거부하고, 엔진은 재생·지급을 열지 않는다(안전측).

## 2. 실제 일봉 신호 → 다음 시가 체결

- 판단: 그날 일봉 **종가까지**. 체결: **다음 실제 관측 일봉 시가**(±고정 슬리피지), 비용은 원본 기본값(수수료 0.0003 · 슬리피지 0.0005 · 자본 10,000).
- 단기 4인: 진입일 포함 최대 3거래일(신호봉 저가 이탈 시 다음 시가 청산). 전설 2인: 신호 청산(터틀 20봉 저점, VCP MA20) — 보유 상한 없음.
- 게임 버프(아이템·레벨)는 손익에 넣지 않는다(`gameBuffApplied:false`). 버프는 게임머니 계산에만 쓴다.
- 엔진이 직접 검사하는 체결 계약(`checkFills`): 체결일 > 판단일, **체결일 = 판단 다음 봉**, 가격 = 관측 시가 ± 슬리피지,
  수량·비용 유효, 매수 중 재매수·보유 없는 매도 금지, 마지막 체결과 `openPosition` 일치, 단기 4인 보유 1~3거래일.

## 3. 기간 키 · 실행 멱등 키 · 단일 원장

| 항목 | 값 |
|---|---|
| 기간 키 | `period:YYYY-MM-DD..YYYY-MM-DD` (호출부가 `from`/`to` 명시 · 암묵 기본값 없음) |
| 실행 키 | `팀원키 \| 종목 \| period:from..to \| id:호출부키` (키가 없으면 `auto:옵션 지문`) |
| 실행 지문 | `시세 지문(봉수·첫날·끝날·내용해시) \| 기간 \| 봉 창 \| 옵션 지문 \| 규칙 버전` |
| 원장 | `localStorage['ckq.crew.paper.ledger.v1']` — **단일 장부**(페이지를 다시 열어도 같은 실행은 다시 쌓지 않음) |
| 같은 실행 재시도 | 저장된 결과 + `duplicate:true` · `ledgerApplied:false`, 원장(체결 수·비용·순손익) 불변 |
| 같은 키 · 다른 시세/기간/옵션 | `idempotency_conflict` |
| 같은 배열 · 다른 `from`/`to` | 서로 다른 기간 키를 가진 **별도 실행**으로 각각 기록(조용히 합쳐지지 않음) |

## 4. QQQ 공통 등락 대체 지급 금지 (하드 가드)

| # | 지점 | 동작 |
|---|---|---|
| 1 | `personDay()` / `personDayNet()` | `c.paper` / `crewPayoutBlocked(role)` 이면 **시장 등락을 읽기 전에 0** 반환 |
| 2 | `crewSettle()` | paper 팀원을 정산 루프에서 하드 제외(손익·일급·경험치 모두) |
| 3 | `crewPayToday()` | 일급 합계에서 제외 |
| 4 | `crewBuy()` | 첫 줄에서 채용 차단 — 안내 토스트만 |
| 5 | `hq_crew_strategy_paper.js` | `dailyPnl()` 항상 `{payable:false, pnl:0, qqqFallbackUsed:false}`, `registerFallback()` 은 `qqq_fallback_forbidden` 예외, 소스에 `marketChg`·`CKQ_MARKET`·`CKQ_WALL`·`qqq.chg` 토큰 0 |
| 6 | 상점 | 6인 카드는 **'🔬 검수 대기'** 로만 노출, `data-crewbuy` 버튼 없음(누를 수 있는 곳 없음) |

지급식(주기·영속 원장 연결)·채용 개시는 **닷 검수 · 서버 영속 원장 확정 후 별도 승인**이다.
이번 PR 은 "실제 신호·체결·멱등 원장"까지이고, 게임머니를 만들지 않는다.

## 5. 검증

| 검사 | 결과 |
|---|---|
| `python3 scripts/check_invariants.py` | **153 pass · 0 fail** (기존 150 + 신규 3: 룰 단일 소스 · QQQ 대체 지급 하드 가드 · 멱등/기간 키·검수 대기 카드) |
| `python3 scripts/qa_crew_strategy_paper.py` | **41 pass · 0 fail** — 실제 `scripts/data.js` NVDA·AAPL·MSFT·QQQ 1,505봉, 6인 × 4종목 24회 재생 · 계약 위반 0 · 같은 실행 3회 재호출에도 원장 불변 · 페이지 재개(엔진 재평가) 뒤 중복 미적립 · 지급 가드 · 닷 패널 단일 소스 |
| `python3 scripts/qa_crew_strategy_paper_browser.py` | **ALL PASS** — 390×844 부팅 에러 0, `.mjs` 두 개 import + install ok, 상점 '검수 대기' 6장 · 채용 버튼 0, **닷 12개월 패널 6전략 실제 계산**, 브라우저 재생 37체결 → 같은 실행 duplicate, 새로고침 뒤 원장 유지 |
| `python3 scripts/qa_hq_2d_boot.py` | **ALL PASS** (기존 부팅 회귀 — 2D/3D 전환·말풍선·가로 넘침) |
| `python3 ext/ckq09-short-crew/selftest.py` · `ext/ckq10-legend-crew/selftest.py` | 초코 격리 브랜치 자체검사 (82 · 92 pass) — 이 PR 은 그 모듈을 가져오지 않고 규칙 원본만 가져왔다 |

## 6. 발견한 함정 (닷 공유)

1. **두 룰 모듈의 전역 이름 충돌** — `hq_crew_short_paper.mjs` 와 `hq_crew_chart_legend.mjs` 는 모두 최상위 `avg` 를 정의하지만
   시그니처가 다르다(단기 `avg(rows,i,p)` / 전설 `avg(rows,from,to,key)`). 브라우저에서는 각각 별도 ESM 모듈이라 문제 없지만,
   한 전역 스크립트에 이어붙이면 **단기 `pullback` 이 조용히 0체결**이 된다(검사 하네스에서 실제 재현 → 스코프 분리로 해결).
   두 모듈을 합치거나 인라인할 때는 반드시 스코프를 분리해야 한다.
2. **체결 검증은 "다음 봉"까지 봐야 한다** — 날짜 순서만 보면 중간 봉을 건너뛰는 체결을 놓친다. 엔진은 `fillBar === decisionBar + 1` 까지 검사한다.
3. 공개 게시판 스키마는 아직 `trend`·`pullback`·`benchmark` 3개 카테고리와 6개 액터만 허용한다 — 6인 전략을 게시판에 실으려면
   `public_strategy_categories` check 확장 + 공개 문구(CASE) + `tools/board-ingest/adapter.mjs` 의 `PUBLIC_CATEGORY`/`PUBLIC_ACTORS` 확장이 먼저 필요하다.

## 7. 남은 결정 (닷)

1. **상점 경제값** — `price`·`alloc`·`beta`·`pay` 제안값(1,250~2,600 / 44,000~104,000). beta 는 지급식이 정해질 때까지 계산에 쓰지 않는다.
2. **지급 산식** — 실행 원장의 순손익을 어떤 주기(일별/거래별)로 게임머니에 반영할지, `executionKey` 를 서버 원장 어디에 영속할지.
3. **채용 개시 시점** — 신호→체결→지급 경로가 서버 원장까지 검수된 뒤 `RECRUIT.enabled` 전환(별도 승인).
4. **공개 게시판 카테고리** — 6인 전략의 공개 카테고리 코드·표시 문구(3번 함정).
