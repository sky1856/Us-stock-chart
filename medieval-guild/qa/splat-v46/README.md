# splat-v46 — 4레이어 Height-lerp 지형 스플랫 팩 (미리보기용 · CC0)

`qa/splat_ibl_v46_preview.html` 과 `qa/smoke_darkchoco_splat_ibl_v46.py` 가 쓰는 512px 팩 텍스처다.
`src/dungeon/darkchoco_splat_ibl_v46.js` 는 텍스처를 인자(`ah[4]`, `nr[4]`, `splatMap`)로 받으므로, 본편 통합 시에는 엔진 텍스처 로더가 같은 규격으로 읽으면 된다.

| 레이어 | 원본 (Poly Haven · CC0 1.0) | `_ah.webp` (RGBA) | `_nr.webp` (RGBA) | 월드 타일 |
|---|---|---|---|---|
| 0 흙길 | [`brown_mud_rocks_01`](https://polyhaven.com/a/brown_mud_rocks_01) | `brown_mud_rocks_01_ah.webp` | `brown_mud_rocks_01_nr.webp` | 2.2 m |
| 1 잔디 | [`leafy_grass`](https://polyhaven.com/a/leafy_grass) | `leafy_grass_ah.webp` | `leafy_grass_nr.webp` | 2.6 m |
| 2 고대 판석 | [`medieval_blocks_05`](https://polyhaven.com/a/medieval_blocks_05) | `medieval_blocks_05_ah.webp` | `medieval_blocks_05_nr.webp` | 1.8 m (방향성 → 회전 off) |
| 3 젖은 웅덩이 | [`cobblestone_floor_04`](https://polyhaven.com/a/cobblestone_floor_04) | `cobblestone_floor_04_ah.webp` | `cobblestone_floor_04_nr.webp` | 1.6 m |

## 팩 규격 (research §1-2 코드 A)

- **`*_ah.webp`** — RGB = albedo(sRGB), **A = height**(`disp` 2~98 백분위 정규화, 선형). `encoding = sRGBEncoding` (알파는 sRGB 디코딩을 받지 않아 선형 유지).
- **`*_nr.webp`** — R,G = normal.xy(OpenGL +Y, 0..1), B = roughness(`arm.G`), A = AO(`arm.R`). `encoding = LinearEncoding`. 무손실 WebP.
- 원본은 Poly Haven 1k JPG(`diff` · `nor_gl` · `arm` · `disp`)를 Lanczos 로 512px 리샘플해 팩킹했다.
- 라이선스: Poly Haven 전 자산 **CC0 1.0 Universal** (출처 표기 의무 없음). 원 번들 크기: 8장 합계 약 5.2 MB.
- 스플랫 마스크(RGBA: R=흙길, G=잔디, B=판석, A=웅덩이)는 파일이 아니라 `splat_ibl_v46_preview.html` 이 512² `DataTexture` 로 절차 생성해 `splatMap` 으로 주입한다(64 m 월드 범위 → `maskScale = 1/64`, `maskOffset = [0.5, 0.5]`).
