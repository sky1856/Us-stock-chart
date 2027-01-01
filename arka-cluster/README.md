# 《아르카 성단》 ARKA CLUSTER — 독립 3D 리빙 월드

> "이건 게임이 아니야 — AI가 실제 사는 새로운 세계." · 성좌주 박지훈 님 · 2027-01-01 창건
> 공개 주소: `https://sky1856.github.io/Us-stock-chart/arka-cluster/`

## 격리 원칙
- 이 폴더(`arka-cluster/`)는 《다크 솔트》(`medieval-guild/`) · `ai-quant/` · `hq/` · 루트 `index.html` 과
  파일·스크립트·스타일·데이터를 일절 공유하지 않는다.
- Three.js 는 저장소의 vendored r147 사본을 이 폴더 안 `vendor/three.min.js` 로만 두고 쓴다.
- 원화는 정본 PNG 를 경량 `.webp`(약 92% 절감)로 변환해 `art/` 에 둔다.

## 파일 구성
| 경로 | 역할 |
| --- | --- |
| `index.html` | 화면 골격 (배지 · 라벨 레이어 · 드로어 · 연표 · 필 바 · 라이트박스) |
| `styles.css` | 박물관급 글래스 UI · 모바일 바텀시트 · 시네마틱 피니싱(비네트 18% · 그레인 3%) |
| `app.js` | Three.js 씬(4대 항성계 · 아르카 게이트 · 항행 항로), 카메라 리그(0.7초 플라이), UI 렌더링 |
| `data/world-data.js` | 정본 세계 데이터 — 4대 항성계 · 오리지널 인물 · 기체 · 관계도 · 연표 · 법칙 · 제1화 · 완성 단계 · 성격 AI 슬롯 |
| `vendor/three.min.js` | Three.js r147 (저장소 vendored 사본) |
| `art/**/*.webp` | 정본 원화 10종 경량 변환본 (총 1.27MB, 원본 16.5MB 대비 92% 절감) |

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

## MUSE 성격 AI 독립 어댑터 슬롯
- `data/world-data.js` 의 `museSlot()` 이 인물마다 독립 슬롯을 만든다.
  `{ id, temperament, loyalty, curiosity, resonanceBias, status: 'slot_ready' }` (+ `mounted`, `meta`).
- 참조 구조: `PR #926 dark_salt_light_ai_v1` (init/attach/update/swapProfile/detach/dispose · 성격 6축) ·
  `PR #932 dark_salt_living_village_v1`. 코드 import·복사는 하지 않으며 데이터 계약만 맞춰 둔다.
- 상세 패널에는 `성격 AI 슬롯: 연동 준비됨 (MUSE 모듈)` 문구와 파라미터를 표시한다. (`mounted: false`)

## 완성 단계
1차 창건 · 2차 목표 〈황혼의 서약〉 (#8281743737) · 3차 목표 〈새벽의 문〉 (#8281776942) — 1·2·3차 완성 단계.
연표 바 우측 `완성 1·2·3차` 배지와 `전체 성단` 패널의 `성단 완성 단계 (1·2·3차)` 카드에 반영한다.

## QA 메모
- 헤드리스(swiftshader) 1440×900 · 390×844 에서 console error/warning 0, WebGL 컨텍스트 손실 0.
- draw calls 약 35–92 · 삼각형 약 3.8만–10.6만 · 포인트 약 3,500.
- 실제 iPhone Safari 실기기 FPS·발열은 미측정이며, ASTRA `#1024/#1026/#1028` 모듈 연동 전의 독립 절차적 표현이다.
- URL 쿼리 `?view=overview|aurelion|selene|carcados|idra|relations|episode` 로 특정 화면을 바로 열 수 있다.
