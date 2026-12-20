# 다크초코 3D 엔진 v4.3 — 곡면 스무딩 · 금속 반사 · 스탠다드 키트 · 검기 VFX (2026-12-19)

`medieval-guild/tools/darkchoco-v4/` — v4.2(→ `README_v42.md`) 위에 v4.3 4축을 얹은 다크초코 3D 엔진 공유본.
단일 파일 뷰어: `dark-salt-3d-engine-v43.html` (Three.js r147 + OrbitControls + GLTFExporter 임베드, 1.21MB, 1,242,219자).
빌드: `python3 build.py` → `./dark-salt-3d-engine-v43.html`.

## 1. 선택적 곡면 스무딩 (`20_geom.js`)
- `smoothCurvedGeometry(geo, { angleThresholdDeg: 38, passes: 2, preserveSharp: true })`
  - 위치 웰딩 → 이면각 38° 기준 엣지 분류 → **완만한 곡면만** Taubin(λ=0.5 / μ=−0.53) 2패스 이동 → crease-aware 노멀 팬 분리(날카로운 정점만 복제, 삼각형 수 불변).
  - 38° 초과 모서리(검날·성벽 요철·방패 테두리)는 하드 엣지 유지.
- 적용 태그: `face`(남성 얼굴) · `faceF`(여성 얼굴) · `helmetDome` · `hood` · `pauldron` · `robe` · `kitRock` · `kitMoss` · `kitPine`.
- 통계(기본 부팅): 94 calls · 13,216 verts moved · 1,818 sharp verts split · 4,879 sharp edges kept.
- 비활성: `?smooth=0`.

## 2. 금속 이방성 반사광 · 셀프 섀도우 (`10_textures.js` STD + `50_app.js` 셰이더)
- `renderer` r147은 `customProgramCacheKey`가 같으면 WebGLProgram과 uniform을 공유하므로,
  **프로필 키별 U 객체 공유**(`STD.profileU` / `STD.cloneProfile` / `STD.assignProfile`) 방식으로 per-material uniform을 안전하게 바인딩.
- `patchORM` 프래그먼트 주입:
  - `MOSS_COLOR_CHUNK` — 월드 Y + 해시(fbm) 노이즈로 `kitMossMask`/`kitWetMask` (키트 석재·자갈·소나무만 uMossAmt>0).
  - `RE_Direct(...)` 뒤 이방성 밴드: `pow(aSin, uAnisoPow)` + 프레넬 림, `* (aBand*uAniso*0.095 + aFres*uAnisoRim*0.05)`.
  - `#include <lights_fragment_begin>` 청크 자체를 패치해 교체(`LIGHTS_BEGIN_ANISO`).
- 기본 금속 코드:
  - `STEEL_BLADE` aniso 1.25 · pow 46 · rim 0.75 — M.steel, M.frostSteel, M.stormSteel
  - `DARK_IRON` aniso 0.78 · pow 36 · rim 0.50 — M.steelDark, M.mail, M.obsidian, KIT.iron
  - `GOLD_TRIM` aniso 1.00 · pow 42 · rim 0.60 — M.brass, M.gold, KIT.gold
- 셀프 섀도우: `key.shadow.bias = -0.00022`, `normalBias = 0.0075`, `radius = 2.6`.
- 비활성: `?aniso=0`.

## 3. STD 재질 코드 레지스트리 (8종)
`STEEL_BLADE · DARK_IRON · GOLD_TRIM · WET_COBBLE · ANCIENT_STONE · PINE_WOOD · RUNE_GLOW · MOSS`
- 좌측 패널 `#code-btns`(8행 × 색 칩/이름/바인드 수), 색 칩 클릭 `cycleMaterialCode(code)` → 3프리셋 순환, `#btn-code-reset` 초기화.
- 절차 텍스처 추가: `wetCobble · ancientStone · pineWood · runeGlow · moss` (TexLib 24세트).

## 4. 스탠다드 성곽·자연물 모듈 키트 (`42_standard_kit.js`, 6종 53.8k tris)
- `[캐릭터]` / `[스탠다드 키트]` 모드 전환(`#mode-btn`, 키보드 `m`), 키트 전용 카메라·`#kit-panel`.
- 모듈 포커스 `.kit-btn` 7개(all/wall/gate/brazier/rock/pine/grass) · 키보드 `1..7` · 바람 토글 `#btn-kit-wind`.
- 모듈: 4m 성벽 블록(22.8k)·고딕 아치 성문(10.1k)·횃불 화로(7.1k, 화염 3D tongues+코어+점멸 PointLight)·이끼 낀 바위(4.5k, 상단 52×12 트위스트 이끼 셸)·소나무(7.0k)·풀덤불 InstancedMesh 132 × 크로스카드 3장(2.4k, 셰이더 바람).
- 이끼·습기 그라데이션: 월드 Y 0~0.9m 대역(스톤 uMossY1≈1.18, 습기 어둠) + 3D 이끼 덩어리·크리퍼 막. 자갈길 `WET_COBBLE` 은 젖은 광택 그라데이션.

## 5. 3D 검기 이펙트 (`43_slash_vfx.js`) — 공격(attack) 모션
- **Weapon Trail**: R_SwordSocket 무기 바운딩박스에서 팁/베이스 축 산출 → 공격 타임라인 과거 16시점 재포즈 샘플 → `CatmullRomCurve3(0.5)` → 44열 리본, tail→head `pow(s,2.15)` 뾰족 소멸, GLSL 애디티브(속성색→백열 팁 · fbm 스트리크 · 노이즈 디졸브).
- **Slash Wave**: 72×10 3D 트위스트 초승달(끝 뾰족·z 벌지/트위스트) · 3겹(파동 / 화이트-핫 코어 / 잔상 에코). 초승달 평면은 **실제 블레이드 팁 궤적 11샘플로 계산한 평면**(`vfxComputeTraj`)에 정렬, 스윕 각도도 궤적 각도 범위에 맞춤. 셰이더: white-hot rim → 속성색 → 심층, 노이즈(fbm+hash) 디졸브 + 엠버 burn 엣지 + 프레넬.
  - 속성색: warrior/fwarrior **화염** 주황·적, assassin/fassassin **암흑 보라** (archer 냉기 청색·mage 아케인 블루 설정은 내장).
- **Hit Sparks**: 128 elongated gl_POINT 스프라이트(접선+방사+카메라 방향, 중력·감쇠, 속성색→백열 코어, HDR 출력). 공격 타임라인 t만으로 계산하는 결정론적 방식이라 캡처/재생 동일.
- **Lightweight Bloom** (`VFX.Bloom`): sceneRT(HalfFloat, MSAA4) → 임계 0.80 소프트 추출(1/4) → 가우시안 H/V ×2 → 애디티브 합성. **VFX 활성 순간에만** 가동, 모바일 tier는 1/6 해상도·1회 블러. `V4.capture()` 는 VFX 활성 시 자동으로 블룸 파이프라인 경유.
- 결정론적: `V4.setTime(t)` 로 어느 프레임이든 동일 재현(`ANIM.apply` 재포즈 기반).

## 6. 검증
- 저장소 체크아웃 재빌드: `python3 build.py` → 커밋 HTML과 **byte-identical** (sha256 `c9a6f373a5d8fd79e14358d86a72efb3c30ab347cf721ed0692a5799a2bcf910`, 1,263,918 bytes).
- `python3 smoke43.py` (CDP + WebGL2 SwiftShader, v4.2 검증 환경과 동일) — **SMOKE PASS** (실패 조건 시 exit 1):
  - 기본 부팅(smoothing ON): boot OK · console errors 0 · LOD ALL OK — perClass 키가 정확히 8직업(`warrior`·`archer`·`mage`·`assassin`·`fwarrior`·`farcher`·`fmage`·`fassassin`)이고 각 LOD 8,000~15,000 tris(full 47.7k~82.0k, v4.2와 동일)
  - SMOOTH 94 calls · 13,216 moved · 1,818 split · 4,879 sharp edges · 47,689 smooth edges
  - CODE 정확히 8종 bound (STEEL_BLADE 3 · DARK_IRON 4 · GOLD_TRIM 3 · WET_COBBLE 1 · ANCIENT_STONE 3 · PINE_WOOD 5 · RUNE_GLOW 1 · MOSS 2)
  - KIT 6종 53,816 tris (wall 22,824 · gate 10,108 · brazier 7,064 · rock 4,476 · pine 6,968 · grass 2,376 / InstancedMesh 132), built=True
  - `?smooth=0` 재부팅 구분 확인: `enabled=false` · `movedVerts=0` (crease-aware 노멀 분리는 유지되어 split/sharp 카운트는 동일) · console errors 0
- 원본 작업 기록(요약): `export_glb43.py`+`verify_glb43.py` GLB 8직업 × full/LOD = 16개 ALL OK(23관절 스킨·Idle/Run/Attack 3클립·삼각형 수 일치), `uitest43.py` 모드 전환·키트 포커스·코드 순환/초기화·바람 토글·공격 VFX 통과, `test_mobile_tier43.py` `?tier=mobile` 부팅·블룸 경로 VFX 캡처 errors 0.

## 7. 소스 구성 (저장소 경로 `medieval-guild/tools/darkchoco-v4/`)
`build.py` → `template.html` + `00_util.js` `10_textures.js` `20_geom.js` `30_character.js` `36_face.js` `31_limbs.js` `32_warrior.js` `37_soft.js` `33_archer.js` `34_mage.js` `35_assassin.js` `38_female.js` `39_items.js` `40_anim.js` `41_glb_anim.js` **`42_standard_kit.js`** **`43_slash_vfx.js`** `50_app.js`
- v4.2에서 바뀐 파일: `00_util.js`(version 4.3) · `10_textures.js` · `20_geom.js`(스무딩) · `3x_*.js`(스무딩 태그) · `50_app.js`(셰이더·코드 UI·키트 모드·VFX) · `template.html` · `build.py`
- v4.2와 동일: `30_character.js` `31_limbs.js` `39_items.js` `40_anim.js` `41_glb_anim.js` `vendor/`
- v4.2 뷰어 주소 `dark-salt-3d-engine-v4.html`은 이전 공유 링크 유지를 위해 **`dark-salt-3d-engine-v43.html`로 자동 이동(meta refresh + `location.replace`)하는 작은 안내 페이지**만 남아 있습니다. 현재 공식 뷰어는 `dark-salt-3d-engine-v43.html` 하나입니다.

### 재빌드 (저장소 체크아웃에서 그대로)
```bash
cd medieval-guild/tools/darkchoco-v4
python3 build.py                              # → ./dark-salt-3d-engine-v43.html (커밋본과 byte-identical)
python3 build.py --out /tmp/out.html          # 다른 경로 (상위 폴더 자동 생성)
```
- 의존 라이브러리는 `vendor/`에 r147로 고정해 동봉: `three.min.js`, `OrbitControls.r147.js`, `GLTFExporter.r147.js` (출처·sha256은 `vendor/README.md`).
- 스크립트 파일명은 고정 18개(위 순서)이며, 새 파츠 파일을 추가하면 `build.py`의 `APP_PARTS`에도 넣는다.

### 스모크 테스트 (선택)
```bash
cd medieval-guild/tools/darkchoco-v4
python3 smoke43.py                 # 기본 부팅 + ?smooth=0 부팅 구분 검증 (exit 0 = PASS)
python3 smoke43.py '?tier=mobile'  # 쿼리 옵션 전달 (기본 부팅에 적용, smooth=0 비교는 같은 옵션 + smooth=0)
```
- `smoke43.py` + `cdp.py`(헤드리스 Chromium CDP 헬퍼)만 동봉. `pip install requests websockets` 필요, 브라우저는 `$CHROME_BIN` 또는 PATH의 chromium/google-chrome.
- 실패 조건(exit 1): 부팅 실패·콘솔 에러, 8직업 키/LOD 불일치, STD 코드 8종 또는 bound 누락, 키트 6종 누락·미빌드, 기본 스무딩 OFF·0회, `?smooth=0`에서 스무딩 ON·movedVerts>0.

## 8. 산출물
- `dark-salt-3d-engine-v43.html` — v4.3 단일 파일 뷰어 (1.21MB)
- 원본 작업 폴더 캡처(참고): `dark-salt-3d-v43-smooth-metal.png` · `dark-salt-3d-v43-kit.png` · `dark-salt-3d-v43-slash-vfx.png`
