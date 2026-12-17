# 소금과 소문 — SALT & WHISPER (MVP)

중세 상인 길드 턴제 무역 시뮬레이션. **Three.js 풀 3D 대륙 디오라마** 위에 플로팅 HUD로 시장·소문·딜레마·장부를 조작한다.
기존 초코퀀트(`index.html`, `hq/`, `ai-quant/`, `scripts/*`)와 **완전 격리**된 폴더다.

## 실행

```bash
# 저장소 루트에서 (모듈·JSON을 fetch하므로 로컬 서버 필요)
python3 -m http.server 8080
# http://localhost:8080/medieval-guild/
```

- 의존성 설치·번들러 없음. Three.js 0.169는 `vendor/three/`에 고정(CDN 런타임 의존 제거).
- 가로 게임 모드 기준(844×390 · 1440×900). 세로(390×844)는 보조 레이아웃으로 깨지지 않게 대응하며, 첫 진입 시 "가로로 돌리면 더 넓게 보입니다" 토스트가 1회 뜬다.

## 조작

| 입력 | 동작 |
|---|---|
| 월드 드래그 | 360° 오빗 회전 |
| 휠 / 두 손가락 | 줌 (7~78) |
| 상단 바 | 은화 · 빚 · 신뢰/위압 · 적재 · 턴 · 음소거 · 장부 |
| 하단 독 | 시장 / 소문 / 도시 / 길 / 장부 (사이드 드로어) |
| 이동 중 | 마차를 따라가는 카메라, 이벤트 카드 3택 |
| 도착 | 계약 이행 / 지연 / 폭리 / 파기 (후과 회색 표기) |

## 세계

- 대륙 1개 · 바다 · 산맥 · 강 · 도로 · 석교 · 도시 5(아르덴 성·살트미어·벨카르·뮈렌·카스텔 로쉬).
- 도시마다 랜드마크: 성채 / 등대·부두·배 / 광산·용광로 / 풍차·곡창·물레방아 / 요새 성문·노점.
- 도시 주변에 **실제로 걷는 주민 3명**(다리·팔 스윙), **바퀴가 굴러가는 마차 + 말 + 호위 2인**이 도로를 따라 이동(먼지·등불·말 다리 애니메이션).
- 밤 톤: 창문·등불·용광로·등대 불빛과 황동 천구가 `UnrealBloomPass`로 은은하게 빛난다(네온 없음).

## 상태 흐름 (단일 판정)

```
TITLE → HUB → MARKET → ROUTE → TRANSIT → SETTLE → (NEXT_TURN) HUB
```

- `src/fsm.js`의 전이표 + `can()` 가드 하나가 버튼 활성·안내 문구·거부 사유를 모두 만든다.
- 정산은 `settlementId` + `settledIds` 이중 방어로 **정확히 한 번**만 지급.
- 모든 난수는 `rng.js`(시드) 경유, 상태에 난수 상태를 저장해 결정론 유지.
- 수치는 `data/balance_v1.csv` **한 장**이 원천. `python3 qa/csv2json.py`가 `balance.json`을 만든다.

## 파일

```
medieval-guild/
├─ index.html              # 캔버스 + HUD 셸
├─ src/
│  ├─ main.js              # 데이터 → 3D → 스토어 → HUD
│  ├─ state.js / fsm.js    # SSOT 상태 · 전이표·리듀서
│  ├─ economy.js           # 가격·수요·정산 (순수)
│  ├─ rumors.js / events.js# 소문 파문 · 이동 이벤트
│  ├─ world3d.js           # Three.js 대륙·도시·캐릭터·마차·천구
│  ├─ audio.js             # Web Audio 합성(음원 0개)
│  ├─ save.js / rng.js / format.js
│  └─ ui.js                # 상태 → HUD (계산 없음)
├─ styles/                 # tokens · layout(가로 HUD) · components · motion
├─ data/                   # balance_v1.csv → balance.json · content.json
├─ qa/                     # run.html(불변식·100판) · policy.js · lint · csv2json · isolation
└─ vendor/three/           # Three.js 0.169 + postprocessing 고정
```

## 검증

```bash
python3 qa/csv2json.py --check      # CSV ↔ JSON 동기
python3 qa/lint_modules.py          # Math.random·상향 import·DOM 침범 검사
# 브라우저: /medieval-guild/qa/run.html → PASS/FAIL + 100판 시뮬
bash qa/isolation_check.sh origin/main
```

최신 결과: **27/27 PASS**, 100판 시뮬 **상환 62% · 파산 38%**(평균 12~13턴 상환).
자세한 수치·캡처는 `QA_REPORT.md`, 설계 판단은 `docs/ADR.md`.

## 알려진 한계

- 모바일 저사양 GPU에서는 블룸이 무거울 수 있다(픽셀비 1.75 상한, 탭 숨김 시 정지).
- 사운드는 합성음(은화·양피지·인장)만. BGM은 MVP 제외.
- 세로 모드는 "깨지지 않는" 수준의 보조 레이아웃이며, 가로가 기준 화면이다.
