# QA 리포트 — 《소금과 소문》 MVP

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
