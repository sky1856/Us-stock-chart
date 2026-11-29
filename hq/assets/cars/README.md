# 초코퀀트 모터스 이미지 에셋 (5차 안건)

`초코퀀트 모터스` 전시장 · 회장 전용 차고 · 차량 8종 · 전시장 점장 실사 이미지. 2026-11-29 제작.
원본 생성 PNG(배경·차량 1672×941, 점장 1086×1448 / 초상화 1254×1254)는 `_src/`에 보관(재크롭·재가공용).

## 파일 규칙

| 파일 | 크기 | 용도 |
|---|---|---|
| `showroom-bg.webp` | 1600×900 | 🏎️ 초코퀀트 모터스 전시장 배경 (차량 없음) |
| `garage-bg.webp` | 1600×900 | 🔑 회장 전용 차고 배경 (차량 없음) |
| `car-1.webp` ~ `car-8.webp` | 640×360 | 차량 카드/전시 이미지 (3/4 측면, 스튜디오 반사) |
| `car-1-cut.webp` ~ `car-8-cut.webp` | 900×가변 (RGBA) | **(선택)** 차량 누끼 — 전시장·차고 배경 위 합성용 |
| `dealer-256.webp` | 256×256 | 전시장 점장 얼굴 초상화 (카드·대화창) |
| `dealer-full-transparent.webp` | 420×1384 (RGBA) | 점장 전신 누끼 (배경 합성용) |
| `dealer-full.webp` | 420×760 | 점장 전신 + 다크 스튜디오·바닥 그림자 (보너스) |
| `cars-manifest.json` | – | id·경로·크기·바이트·한글/영문 라벨 매핑 |
| `_demo-showroom.png`, `_demo-garage.png` | 1600×900 | 배경 + 차량 누끼 합성 예시 (UI 참고용) |

경로 기준: `work/choko-hq/` → `assets/cars/car-1.webp` 형태.

## 차량 8종 명세

| # | 파일 | 이름 | 오마주 톤 |
|---|---|---|---|
| 1 | `car-1.webp` | 국산 프리미엄 세단 | G90풍 · 하이글로스 블랙 · 크롬 그릴 |
| 2 | `car-2.webp` | 플래그십 럭셔리 SUV | 에스컬레이드/레인지로버풍 · 박시 · 22인치 |
| 3 | `car-3.webp` | 전기 퍼포먼스 GT | 타이칸풍 · 아이스블루 실버 · 패스트백 |
| 4 | `car-4.webp` | 독일 하이엔드 스포츠 쿠페 | 911 GT3풍 · GT 실버 · 스완넥 리어윙 |
| 5 | `car-5.webp` | 이탈리안 미드십 슈퍼카 | 페라리풍 · 로쏘 레드 · 미드십 |
| 6 | `car-6.webp` | V12 플래그십 하이퍼카 | 람보르기니풍 · 매트블랙 카본 + 골드 핀스트라이프 |
| 7 | `car-7.webp` | 브리티시 울트라 럭셔리 세단 | 롤스로이스풍 · 미드나이트 사파이어/샴페인골드 투톤 |
| 8 | `car-8.webp` | 한정판 하이퍼 로드스터 | 부가티/파가니풍 · 카본 블루 · 오픈 코크핏 |

- 모든 차량은 실제 상표·로고 배지가 없는 **clean unbranded** 렌더입니다(상용 플랫폼용).
- 8종 모두 같은 카메라 높이·조명·배경 톤(시안 림라이트 + 골드 하이라이트)으로 통일했습니다.
- 차체·리어윙·앞범퍼가 프레임에 잘리지 않도록 4·6·7·8은 여백을 두고 재생성했습니다.

## 전시장 점장

- `김도현 점장` — 초코퀀트 모터스 전시장 점장(수석 딜러). 30대 후반, 차콜 네이비 3피스 슈트 + 버건디 타이.
- `dealer-256.webp`는 `dealer-full-transparent.webp`와 같은 인물이 되도록 전신 원본에서 리프레이밍했습니다.

## 사용 예

```html
<!-- 전시장 화면: 배경 위에 차량 누끼 배치 -->
<div style="background:url(assets/cars/showroom-bg.webp) center/cover">
  <img src="assets/cars/car-7-cut.webp" alt="브리티시 울트라 럭셔리 세단" style="width:52%;position:absolute;left:24%;bottom:12%">
</div>
<!-- 차량 카드 -->
<img src="assets/cars/car-4.webp" width="320" height="180" alt="독일 하이엔드 스포츠 쿠페">
<!-- 점장 -->
<img src="assets/cars/dealer-256.webp" width="64" height="64" alt="김도현 점장">
<img src="assets/cars/dealer-full-transparent.webp" alt="김도현 점장 전신">
```

## QA / 재생성

- QA 시트: `downloads/choko-quant-5th-cars-qa.png` (규격·비율·잘림·점장 얼굴 동일성 확인)
- 스크립트: `_build_cars.py`(규격 변환·점장 3종) · `_build_cuts.py`(차량 누끼) · `_qa_cars.py`(QA 시트)
