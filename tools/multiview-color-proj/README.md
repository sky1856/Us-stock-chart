# Multi-View Color Projection (v1.0.1)

3D 기체(〈황금의 그림자〉 등)의 정면·측면·후면 색감 일관성을 맞추는
순수 Python/JS 모듈. 기존 파일은 읽기만 하며, 이 폴더 밖을 수정하지 않는다.

## 입력 / 출력

- 입력: 정본 `front.png` / `side.png` / `back.png` + UV 베이스컬러 PNG
  + 선택 노멀/포지션 베이크 PNG 또는 각도 버킷 PNG
- 출력: 각도별 가중치 블렌드된 일관 톤 베이스컬러 PNG
  + 전/후 ΔE00(CIEDE2000) 리포트 JSON

## 방식

- CIELAB 변환 후 결정적 k-means(k=2)로 **도자기 몸체 ↔ 금속 세공**
  2클래스 분리 (고명도·저채도 = 도자기, 고채도 = 금속)
- 뷰별·클래스별 Lab 중앙값으로 목표 톤 산출, 뷰 간 ΔE00 쌍 리포트
- **texel 모드**: 뷰가 베이스와 같은 크기(UV 공간에 투영된 뷰 텍스처)면
  텍셀별 각도 가중 블렌드. 가중치는 베이크에서:
  - `normal`/`position`: 방향 벡터와 뷰 방향(front +Z, side +X, back −Z)의
    내적² + ε
  - `bucket`: R 채널 0/128/255 → front/side/back 버킷
  - 투명 텍셀(alpha < 8)은 미관측으로 취급: 색뿐 아니라 가중치 분모에서도
    제외한다 (분모에만 남으면 검게 어두워짐). 어느 뷰도 관측하지 않은
    텍셀은 베이스 색을 그대로 유지한다
- **global 모드**: 뷰 크기가 다르면 클래스 중앙값 시프트로 디테일을 보존하며
  톤만 이동
- 이 모듈은 색 조화만 한다. 3D 투영/래스터라이즈는 호스트(초코) 몫이며,
  texel 모드 입력은 UV 공간으로 투영된 뷰여야 한다.

## 사용

```bash
python3 multiview_color.py \
  --base basecolor.png --front front.png --side side.png --back back.png \
  --bake normal.png --bake-kind normal \
  --out basecolor-harmonized.png --report report.json
```

JS: `import { harmonize } from "./multiview-color.js"` — RGBA 버퍼 입출력,
PNG 코덱은 호스트 몫 (Python CLI가 PNG를 직접 처리).

## QA

```bash
python3 -m pytest qa/test_multiview_color.py   # 또는 unittest
node qa/test_multiview_color.mjs
```

- Lab 왕복, CIEDE2000 Sharma 기준쌍, PNG 왕복, texel/global 개선 ΔE00,
  베이크 3종, 적대적 입력 거부(JS: getter/`__proto__`/NaN)

## 상태

- `verified=false`, `applied=false` — 본편 배선·실기기·렌더 미검증
- 닷 exact-head 검수 대기, 머지 금지 (Draft)
