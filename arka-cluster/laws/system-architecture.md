# 《아르카 성단》 시스템 아키텍처 — DarkEngine Core 패스

> 최신 코드 커밋: **`93800733`** (2027-01-02, 클로즈업 화보 UI 크롬 즉시 숨김 — 고스팅 0)
> DarkEngine 기능 커밋: **`08e9f4aa2498fe746b71e3c0944387cb8c8939ea`** (2027-01-02, `✨ DarkEngine Core 고급화 패스`)
> 직전 기준: `cf117c15` (Living World v1 · 부하 12직위 · MUSE v2)
> 공개 주소: `https://sky1856.github.io/Us-stock-chart/arka-cluster/`

## 1. 격리 경계
- 이 폴더(`arka-cluster/`)만 수정한다. `medieval-guild/` · `ai-quant/` · `hq/` · 루트 `index.html` · `downloads/` · `tools/` 와 파일·스크립트·스타일·데이터를 공유하지 않는다.
- Three.js r147 은 폴더 안 `vendor/three.min.js` 사본만 사용한다. 외부 CDN·외부 텍스처 없음.
- 3D/UI 자산은 전부 절차 생성(셰이더 · CanvasTexture · CSS)이며, 원화는 `art/**/*.webp` 정본만 읽는다.

## 2. 런타임 스택 (index.html 로드 순서)
1. `vendor/three.min.js` — 렌더러.
2. `data/world-data.js` · `data/staff-roster.js` — 정본 세계관·인물·기체·연표·직위 데이터.
3. `living-world/*.js` — Living World v1 어댑터(교역 원장·시간 압축·기체 생애·재생 복원).
4. `physics/*.js` — 케플러 궤도·실크 베일/서스펜션·속삭임.
5. **`shaders/planet-shaders.js`** — DarkEngine Core 3D 셰이더 모음(신규).
6. `app.js` — 씬 조립, 카메라 리그, 포인터/키보드, 드로어 UI, QA API.
- 스타일: `styles.css` 단일 파일(하단 DarkEngine 아스트롤라베 UI 패스 포함).

## 3. DarkEngine Core — 렌더링 파이프라인
### 3.1 예산과 불변식
- **실광원 2개 + PMREM 환경맵 1개** (3광원 예산): `DirectionalLight`(Key) + `AmbientLight`(Fill) + `scene.environment`(PMREM, 금속 반사용). 추가 PointLight/SpotLight 없음.
- **추가 FBO 0 · `transmission > 0` 금지**: 후처리 FBO 없이 CSS `#grade`(비네트 17% + 필름 그레인 2.7%)와 셰이더 가산 발광으로 영화 마감.
- 톤 파이프라인: `ACESFilmicToneMapping`, exposure `1.08`, `sRGBEncoding`. 셰이더 출력은 `#include <tonemapping_fragment>` · `#include <encodings_fragment>` 경유.
- 전 텍스처 3장(GLOW · FLARE · PMREM) + 절차 셰이더 — VRAM 예산 매우 낮음.

### 3.2 행성 4계층 (`shaders/planet-shaders.js` · `makePlanetMaterial` / `makeCloudMaterial` / `makeAtmoMaterial` / `makeRingMaterial`)
1. **고해상도 절차 PBR 지표면**
   - 3D 값노이즈 `fbm4` + `ridged3` + `fbm3` 류 지형 높이(대륙·산맥·해안·미세 결)로 알베도·노멀·거칠기를 절차 생성. 정점당 구면 56~72 × 36~48 세그먼트(모바일은 축소).
   - 바다: 깊이 기반 사파이어/틸 그라디언트 + 두 단계 Blinn 스페큘러(`pow 210` 좁은 반짝임 · `pow 24/7` 넓은 윤슬) + 미세 파도 노이즈.
   - 대륙: `uColA → uColB` 고도 램프 + 바이옴/미세 모트 + 극지 빙관(시스템별 `uIce`).
2. **낮/밤 경계선 · 문명 불빛**
   - `dot(N, sunDir)` 기반 부드러운 명암 경계와 별도 대기 경계 띠. 경계선에 시스템별 앰버/청록 에어글로우(`uTermA/uTermB`)를 가산.
   - 밤쪽은 대륙·해안·인구 밀도 노이즈로 제한한 2스케일 3D 격자 도시 불빛(황금 + 항구 청록). 해안·빙관 마스크로 과밀 방지.
3. **독립 구름층**
   - 행성보다 1.4% 큰 반투명 구면(별도 셰이더·별도 회전 속도·축 기울기). `fbm4 + ridged3` 구름장, 임계값 `uAmt` 로 피복률 제어, 낮/밤 조명·림 스캐터·자체 음영. `depthWrite:false`.
4. **얇은 프레넬 대기 헤일로**
   - 반경 +3.5% FrontSide 가산 셸, `exp(-((limb-0.755)/0.12)^2)` 가우시안 림. 낮쪽만 은은히, 경계선 앰버/청록 산란. 두꺼운 플라스틱 글로우 금지.
- **고리 그림자(ring shadow)**: 행성 셰이더에서 행성 표면점 → 태양 방향 광선과 고리 평면의 교차점을 계산해 반지름을 `ringProfile(t)` 로 평가, 직사광을 감쇠한다. 고리 셰이더도 역으로 행성 구체의 그림자를 고리에 드리운다. `uCenter/uRingN` 은 매 프레임 월드 좌표로 동기.
- **고리 프로파일**: 안쪽 C링 → B링 → **카시니 간극** → A링 → **엥케 간극** → 외곽 페이드. 저주파 동심원 밴드 + 3D 노이즈 세밀 결 + 알파 그라데이션.

### 3.3 항성 (`makeStarMaterial`)
- 3D 플라즈마 대류: 시간에 따라 흐르는 `fbm3` 도메인 워프 + `fbm4` + `fbm3` 과립 + `ridged3` 대류 맥 + 미세 입자. 다중 스톱 색 램프(딥 → 미드 → 핫 → 림).
- **온도별 프레넬 림**: 시스템별 샴페인 골드 · 사파이어/실버 · 청록/구리 · 자수정 바이올렛. 표면 림 밝기 + 별도 코로나 스프라이트(넓은 후광) + **가로로 얇은 아나모픽 플레어**(CanvasTexture 512×64, 가산).
- 항성 호흡은 기존 게이트 위상 맥박(8초)과 동기 유지.

### 3.4 아르카 게이트
- 황동/티타늄 아밀러리 링 + 극세 이중 샴페인 골드 링(4.86 · 4.34). 금속은 PMREM 환경 반사 사용.
- **금빛 시머 링**: `RingGeometry` 가산 셰이더, `gauss(r)` 프로파일, 중심은 `smoothstep(0.35,1.55,r)` 로 완전 투과(검은 도넛 금지). 최대 밝기 opacity 0.12~0.18 수준.
- **떠다니는 극세 황금 성진 입자**: 230 포인트, 셰이더 내 궤도 회전·수직 부유·트윙클, 가산. 게이트가 포커스 시 스케일 0 으로 물러나는 기존 동작 유지.

### 3.5 클로즈업 화보 모드 (QA/화보)
- `__arka.closeUpPlanet(sysId, opts)` — 대표 행성 기준 카메라, 궤도선·프레임·항로·다른 항성계·다른 행성·항성 비주얼을 숨겨(`body.closeup`) 행성+고리만 부각. `select()` 시 자동 해제·복원.
- 기본값: `lightAngle 1.32 rad`, `pitch 0.54`, `dist 6.5` (명암 경계선·도시 불빛·고리 그림자가 한 화면에 들어오는 각도).

## 4. UI — 아스트롤라베 다층 옵시디언 글래스 (`styles.css` 하단)
- **다층 옵시디언 글래스**: 대각선 광택 → SVG 노이즈 텍스처(≈5.5%) → 옵시디언 그라디언트. `backdrop-filter: blur` 유지.
- **브러시드 티타늄 1px 베벨**: `::after` + `mask-composite: exclude` 로 모서리 둥글기를 유지한 1px 그라디언트 링.
- **이중 L-브래킷**: `::before` 16겹 `linear-gradient` 배경 — 큰 패널 22px/12px, 중형 패널 14px/8px, 샴페인(외곽)·티타늄(대각 보색) 조합.
- **연표 바 천문 눈금 자**: `.tl-track::before` 의 12px/60px 세로 눈금(마스크 페이드) + 황동 헤어라인.
- **타이포**: `font-variant-numeric: tabular-nums` 전역 상속, 드로어 헤더 아스트롤라베 다이얼(`repeating-conic-gradient` + 마스크).
- **활성 탭**: 샴페인 언더라인(`.pill.active::after`) + 은은한 글로우.
- **GPU 전환**: 드로어 `translate3d + scale + opacity`, `will-change: transform, opacity`, `.drawer-close` 회전, `prefers-reduced-motion` 그레인 정지 유지.

## 5. 데이터·물리·살아 있는 성단 (무회귀)
- `physics/orbital-engine.js`: 케플러 타원 궤도 12개, 게이트 위상 맥박 동기, 시간의 호흡(⏸·1×·5×·30×), 성진 관성 패럴랙스, 항로 광자 펄스 우물. **변경 없음.**
- `living-world/*`: 교역 수지 보존 불변식(`before + produced === after + consumed + overflow`), 90일 압축 일치, 기체 생애 기록·복원. **변경 없음.**
- `data/*` · `physics/cloth-suspension.js` · `physics/whisper-engine.js` · 기체 도감/로스터/연표 렌더 로직 **변경 없음.**
- 새 렌더 루프는 `uTime` 을 `simT`(배속 곱)로 갱신하고, 행성 자전·구름 회전은 `spinObjects` 로 `dtSim` 을 따른다. `renderer.info` 통계 확장(geometries·textures·programs·lights·envMap).

## 6. QA API · 검증
- 기존: `stats() · select() · openMachine() · physics() · verifyKepler() · godText() · setTimeScale() · toggleObserve() · livingState() · livingVerify() · sealChronicle() · restoreChronicle()`.
- 추가: `closeUpPlanet(sysId, opts) · closeUpInfo()`.
- 검증 기준: `scripts/check_invariants.py` **167/167 PASS** · `verifyKepler()` 12/12 PASS · `livingVerify()` PASS · 콘솔 error/warning 0 · `ctxLost 0`.
- 라이브 캡처: `downloads/arka-de-upgrade-overview.png` · `arka-de-upgrade-aurelion.png` · `arka-de-upgrade-living-ui.png` · `arka-de-upgrade-mobile.png` · `arka-de-upgrade-before-after.png`.
- **한계**: 실제 iPhone Safari FPS·발열은 미측정(헤드리스 SwiftShader 캡처로 안정성만 확인). 데스크톱 1440×900 기준 개요 약 139 draw calls · 172k tris · 7,980 points · 텍스처 3 · 지오메트리 99 (모바일 390×844 약 139 calls · 140k tris). 셰이더는 WebGL1/GLSL1 호환으로 작성했으나 실기기 GPU 프로파일링은 미검증.

## 7. 변경 이력
| 날짜 | 커밋 | 내용 |
| --- | --- | --- |
| 2027-01-02 | `93800733` | 클로즈업 화보 모드 — UI 크롬 `visibility:hidden` 즉시 숨김(전환 고스팅 0) |
| 2027-01-02 | `08e9f4aa` | DarkEngine Core 고급화 — 행성 4계층 PBR·고리 그림자·도시 불빛·대기 림, 항성 플라즈마·아나모픽 플레어, 게이트 금빛 시머·성진 입자, 아스트롤라베 글래스 UI |
| 2027-01-02 | `cf117c15` | 살아 있는 성단 Living World v1 · 부하 12직위 로스터 · MUSE v2 화보 |
| 2027-01-01 | `7fd6e542` | 물리엔진 1단계 · 신의 버튼 5종 |
| 2027-01-01 | `2a61a55c` | 기체 도감 통일 화보 |
