# 상점 아이템 실사 에셋 (비서몰 14 · 대표 8 · 게스트 9 = 31종)

초코퀀트 HQ 상점 아이템용 **다크 스튜디오 실사 제품 컷**. 라벨·글자·로고 없음.

## 파일 규격
- `{id}-512.webp` — 512×512 WebP (품질 88) · 카드 확대·상세용
- `{id}-256.webp` — 256×256 WebP (품질 86) · 목록/그리드 썸네일용
- 합계 62개, 총 **744KB** (512 전체 476KB · 평균 15KB, 256 전체 115KB)
- `items-manifest.json` — `id` ↔ 파일 경로(`src`, `src256`, hq 루트 기준 상대경로) + 이름·kind·price·group

## id 규칙 (index.html `SEC_MALL` / `CEO_ITEMS` / `GUEST_ITEMS`의 `k`와 1:1)
- `m_*` 비서 전용 몰 14종 (`m_f1~f3`, `m_m1~m3`, `m_w1~w3`, `m_b1~b3`, `m_a1~a2`)
- `c_*` 대표 전용 8종 (`c_w1~w3`, `c_s1~s2`, `c_r1~r3`)
- `g_*` 게스트용 9종 (`g_1~g_9`)

## 사용 예 (코드 반영은 별도 결정 사항)
```html
<img src="assets/items/m_f1-256.webp" width="64" height="64" alt="">
<img src="assets/items/c_w1-512.webp" alt="">
```

## 제작 파이프라인 (재현용)
- `_src/` : 생성 원본 — 2×2 스튜디오 시트 7장(1254px, 셀 627px) + 단품 8장(1254px)
  - `sheetA` m_f1·m_f3·m_m1 / `sheetB` m_m3·m_w1·m_w2 / `sheetC` m_w3·m_b1·m_b2·m_b3 / `sheetD` m_a2·c_w1·c_w2
    / `sheetE` c_w3·c_r1 / `sheetF` c_r2·g_1·g_2 / `sheetG` g_3~g_6
  - 단품: m_f2 · m_m2 · m_a1 · c_s1 · c_s2 · c_r3 · g_7 · g_8 · g_9 (시트에서 잘리거나 어두워 재생성)
- `_gen_items.py` : 시트·단품 생성 (캐시 인식) → `python3 work/choko-hq/assets/items/_gen_items.py`
- `_build_items.py` : 크롭·리사이즈·WebP·manifest·QA 시트 → `python3 work/choko-hq/assets/items/_build_items.py`
- QA 시트: `downloads/choko-quant-shop-items-qa.png`

## 코드 연결 (2026-11-29 반영)
- `hq/index.html` — 상점 카드(`ck5ItemsHTML`)가 `src256` 을 실사 썸네일로 쓰고, 사진·제목 클릭 시 `src512` 확대 팝업(`#itemZoom`)이 열립니다.
- 보유 아이템 스트립(`ck5OwnStripHTML`)이 비서실 · 게스트룸 · 내 차고에 같은 썸네일을 표시합니다.
- 이미지가 없거나 로드에 실패하면 기존 이모지(`SEC_MALL`/`CEO_ITEMS`/`GUEST_ITEMS` 의 `em`)로 자동 폴백합니다.
