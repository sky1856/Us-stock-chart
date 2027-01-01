# 《아르카 성단》 시스템 아키텍처 — DarkEngine Core 패스

> 최신 코드 커밋: **`abdfc1b0`** (2027-01-02, 아우렐리온 격납고 — 1호기 v4.3 + 콕핏 v2 + 파츠 조립/분해 + 흉부 해치 2분할 슬라이드)
> DarkEngine 기능 커밋: **`08e9f4aa2498fe746b71e3c0944387cb8c8939ea`** (2027-01-02, `✨ DarkEngine Core 고급화 패스`)
> 직전 기준: `69a4c93a` (정본 원화 교체) · `93800733` (클로즈업 화보) · `cf117c15` (Living World v1)
> 공개 주소: `https://sky1856.github.io/Us-stock-chart/arka-cluster/`

## 1. 격리 경계
- 이 폴더(`arka-cluster/`)만 수정한다. `medieval-guild/` · `ai-quant/` · `hq/` · 루트 `index.html` · `downloads/` · `tools/` 와 파일·스크립트·스타일·데이터를 공유하지 않는다.
- Three.js r147 은 폴더 안 `vendor/three.min.js` 사본만 사용한다. 외부 CDN·외부 텍스처 없음.
- 3D/UI 자산은 전부 절차 생성(셰이더 · CanvasTexture · CSS)이며, 원화는 `art/**/*.webp` 정본만 읽는다.

## 2. 런타임 스택 (index.html 로드 순서)
1. `vendor/three.min.js` — 렌더러.
2. `vendor/GLTFLoader.js` — r147 GLTFLoader(격납고 실물 `.glb` 로드: `EXT_texture_webp` · `KHR_mesh_quantization` · `KHR_materials_emissive_strength` · `KHR_materials_unlit` · `KHR_texture_transform`).
3. `data/world-data.js` · `data/staff-roster.js` — 정본 세계관·인물·기체·연표·직위 데이터.
4. `living-world/*.js` — Living World v1 어댑터(교역 원장·시간 압축·기체 생애·재생 복원).
5. `physics/*.js` — 케플러 궤도·실크 베일/서스펜션·속삭임.
6. **`shaders/planet-shaders.js`** — DarkEngine Core 3D 셰이더 모음.
7. **`hangar/hangar.js`** — 아우렐리온 격납고(별도 씬 · 같은 렌더러). `app.js` 가 `ARKA_HANGAR.init(renderer, canvas)` 호출.
8. `app.js` — 씬 조립, 카메라 리그, 포인터/키보드, 드로어 UI, 격납고 진입/복귀 전환, QA API.
- 스타일: `styles.css` + `hangar/hangar.css`(격납고 HUD · 진입 CTA · 대기권 글로우 커튼).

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

## 5.5 격납고 — 아우렐리온 · Hangar Bay 01 (`hangar/hangar.js` + `hangar/hangar.css`)
### 5.5.1 진입 · 복귀 (app.js)
- `state.hangar.phase`: `idle → descend(1.5s) → hangar → ascend(0.46s) → idle`.
- `enterHangar()`: 아우렐리온 선택 보장 → 드로어 닫기 → 현재 카메라(`cam`/`goal`/shift)·모드를 `state.hangar.saved` 에 스냅샷 → `tween` 으로 아우렐리온 행성으로 급강하 + `#descentFx.on`(대기권 글로우 커튼, 1.05s ease-in) → 1.5s 후 `beginHangarScene()`: `body.hangar-on` · `ARKA_HANGAR.enter()` · 커튼 `out`(1.05s ease-out).
- 격납고 체류 중 `animate()` 는 성단 시뮬레이션(`timeFlow.tick`·궤도·라벨)을 건너뛰고 `HANGAR.tick(min(0.1, rawDt))` 만 실행 → 시간·배속이 그대로 보존된다. 포인터·휠·키는 `state.hangar.phase !== 'idle'` 이면 성단 핸들러가 무시하고 격납고 핸들러가 처리.
- `exitHangar()`: 커튼 `on.fast`(0.42s) → 0.46s 후 `finishExitHangar()`: `HANGAR.leave()` · `body.hangar-on` 제거 · 저장한 카메라/goal/shift 복원 · 곧바로 성단 렌더 재개. `Esc` 로도 복귀.
- 진입 UI: 아우렐리온 드로어 상단 `◈ 행성 진입 — 격납고 1호기`(`[data-enter-hangar]`) + 드로어 닫힘 시 하단 중앙 `#enterHangar`(`body.enter-ready`).

### 5.5.2 씬 구성 (별도 `THREE.Scene` · 같은 `WebGLRenderer`)
- **예산**: 실광원 2개(Directional + Ambient) + PMREM 스튜디오 환경맵 1개 · 추가 FBO 0 · `transmission` 0. 한 프레임에 한 씬만 렌더(성단↔격납고).
- **베이**: 260 m 금속 데크(절차 CanvasTexture 플레이트) · 회전 원반(R 15.4, 앰버 링 2 + 방사 눈금 36) · 아치 리브 5겹(R 33) · 후면 격벽 + 원형 베이 도어(R 16.6, 골드 프레임·아스트롤라베 눈금 48·장축 12) · 기둥·크레인 빔·작업등 포드 4기(이미시브 + 가산 글로우 + 원뿔 광선 셰이더) · 부유 성진 먼지 360개(64×64 원형 라디얼 `CanvasTexture` 포인트 스프라이트) · 접지 그림자.
- **포털 배경 (`uArt`)**: 기본 `격납고` = 어두운 흑요석 성단 역광 + 픽셀 격자 없는 원형 별가루 + 은은한 골드 림라이트 + radial 비네트(원화 없음). `궁전/도시/풍경` 선택 시 `art/aurelion/*.webp` 를 밝기 `~0.40` tint + 9탭 소프트 DOF 블러 + 비네트로 깊게 눌러 표시.
- **1호기 모델 (핫스왑 1곳 `CONFIG.BODY/SWORD/COCKPIT`)**:
  - `models/golden_shadow_body_v4_3_hatch_sliced.glb` 7.71 MiB (v4.3 금박 문장 데칼 · `--preset high` · 166,797 tris) — 노드 `body_shell` · `hatch_door_L/R` · `hydraulic_rails` · `cockpit_interior`. **압축본은 KHR_mesh_quantization 로 노드마다 자체 위치·스케일이 있으므로 문짝은 `base ± 1.06·open`(기본 위치 보존)으로 슬라이드한다.**
  - `models/golden_shadow_sword_v4_1.glb` 4.94 MiB — 오른손 소켓 `(x −3.52, z 0.62)` · `yaw −14°` · `tilt 0°` · `scale 0.50`.
  - `models/golden_shadow_cockpit_v2.glb` 1.51 MiB (48,338 tris) — 몸체와 같은 부모(identity). 해치 `open > 0.02` 면 v1 좌석 6메시(`Cockpit_*` 머티리얼) 숨기고 v2 표시. 머티리얼 `extras.cockpitV2` 규칙 재적용(가산 홀로 3종 · `toneMapped=false` HUD/홀로 · `envMapIntensity`), `holo_aura.renderOrder=5`, `holo_gyro_0/1` 은 열려 있을 때만 선회.
- **천문 광배**: 로컬 좌표(중심 `(0,16.55,−1.78)`) 3D 베벨 아치(R 2.42 · ±170° 두께 프로파일 · 300 세그) + 4성 맹글(Extrude) + **헤어라인 동심 링 6겹**(Torus 아크) + 소프트 오라 평면(`uOpacity 0.14` · `uSigma 0.46` · CustomBlending One/One).
- **2톤 실크 날개천**: 5겹 오간자 페탈(NU 12~14 · NV 38~56). Verlet 1회 정착(84스텝 × 3이터 · 몸체 타원 콜라이더) 후 정점 셰이더 바람(`uTime`). 프래그먼트는 `gl_FrontFacing` 으로 **바깥 펄 아이보리 / 안쪽 허니골드** 팔레트를 전환, `uReveal` 로 펼침 마스킹, `uHi` 로 선택 하이라이트.
- **로딩·프리웜**: 모델 3종은 첫 `enter()` 때 lazy 로드(진행률 오버레이). 파싱 후 로딩 오버레이 뒤에서 4프레임에 걸쳐 콕핏 v2 → 대검 → 광배·베일을 순서대로 노출하며 GPU 업로드 + `renderer.compile()` → 첫 등장 시 대량 업로드 히치 방지. 완료 후 `ready`.

### 5.5.3 조립 상태 머신
- `explode`(0..1) · `hatch`(0..1) · `hatchManual`(null=슬라이더 파생 · true/false=수동). `hatchTarget = hatchManual!==null ? hatchManual : explodeTarget`. 슬라이더 조작 시 `hatchManual=null`.
- 파생 변환: 문짝 `x = base ± 1.06·easeInOut(hatch)` · 대검 `socket + explode.sword·e`(-6.4, +2.4, +2.4) + yaw +0.26e · 광배 `centre + explode.halo·e`(0, +3.6, −5.8) · 베일 `(0, 16.1+1.6e, −5.6)` · 부유 미세 진동. 이징은 `1−exp(−dt·9 / 5.2)`.
- `playSequence()` 9.8 s: ① 몸체 착지(0–2.6s, y +30→0) → ② 흉부 해치 밀폐(2.6–4.4s) → ③ 천문 광배 점등(4.4–6.0s, 오라·스케일) → ④ 실크 베일 펼침(6.0–7.6s, `scale.y 0.06→1` + `uReveal`) → ⑤ 오른손 대검 장착(7.6–9.4s) + 도킹 플래시(9.25–9.85s). 재생 중 슬라이더 비활성 · 버튼 `■ 조립 중지`. 종료/중지 시 조립 0%·해치 닫힘으로 정착.
- 파츠 토글 7종(`shell/hatch/rails/cockpit/sword/halo/veil`), 3D 탭 피킹(Raycaster → `userData.hgPart`) → 해당 파츠 머티리얼 emissive 하이라이트 + `#hgInfo` 카드.

## 6. QA API · 검증
- 기존: `stats() · select() · openMachine() · physics() · verifyKepler() · godText() · setTimeScale() · toggleObserve() · livingState() · livingVerify() · sealChronicle() · restoreChronicle()`.
- 추가: `closeUpPlanet(sysId, opts) · closeUpInfo()`.
- 격납고: `__arka.enterHangar() · exitHangar() · hangar()` + `window.ARKA_HANGAR.setExplode(v,{immediate}) · setHatch(bool) · toggleHatch() · playSequence() · stopSequence() · setPart(id,on) · togglePart(id) · selectPart(id) · setBackdrop('hangar'|'palace'|'city'|'landscape') · setView({theta,pitch,dist,ty}) · resetView() · stats() · debugNodes()`.
- 격납고 실측 (로컬 헤드리스 1440×900): 조립 0% `184 draw calls · 355,761 tris · 360 points · 19 textures · 43 programs · 2 lights` · 100% 분해+해치 개방 `549 calls · 398,399 tris (콕핏 v2 표시)`. 모바일 390×844: `144 calls · 355,281 tris`. HUD 중첩·화면 이탈 0, `scrollWidth 390`.
- 격납고 시나리오: 진입/복귀 후 카메라(`theta 1.36 · pitch 0.22 · dist 21`)와 배속(`0×`) 완전 복원 · 슬라이더 100%에서 `hatchDoor L/R = ±1.060 m` · 해치 수동 토글 `open 0.996 / close 0.009` · 순차 조립 9.8s 전 구간(①~⑤·도킹 완료) 완주 후 0% 정착.
- 라이브 캡처: `downloads/arka-de-upgrade-overview.png` · `arka-de-upgrade-aurelion.png` · `arka-de-upgrade-living-ui.png` · `arka-de-upgrade-mobile.png` · `arka-de-upgrade-before-after.png` · **`arka-hangar-live-entry.png` · `arka-hangar-live-assembled.png` · `arka-hangar-live-exploded.png` · `arka-hangar-live-mobile.png`**.
- **한계**: 실제 iPhone Safari FPS·발열은 미측정(헤드리스 SwiftShader 캡처로 안정성만 확인). 데스크톱 1440×900 기준 개요 약 139 draw calls · 172k tris · 7,980 points · 텍스처 3 · 지오메트리 99 (모바일 390×844 약 139 calls · 140k tris). 셰이더는 WebGL1/GLSL1 호환으로 작성했으나 실기기 GPU 프로파일링은 미검증.

## 7. 변경 이력
| 날짜 | 커밋 | 내용 |
| --- | --- | --- |
| 2027-01-02 | `abdfc1b0` | **아우렐리온 격납고** — 1호기 v4.3 해치 절단본(7.71 MiB) · 대검 v4.1 · 콕핏 v2(1.51 MiB) · 천문 광배(헤어라인 6겹 · 오라 0.14) · 2톤 실크 날개천 · 파츠 조립/분해 슬라이더 · 흉부 해치 좌우 2분할 슬라이드(1안) · 순차 조립 9.8s · 파츠 토글/선택 카드 · 배경 4종(기본 격납고) |
| 2027-01-02 | `93800733` | 클로즈업 화보 모드 — UI 크롬 `visibility:hidden` 즉시 숨김(전환 고스팅 0) |
| 2027-01-02 | `08e9f4aa` | DarkEngine Core 고급화 — 행성 4계층 PBR·고리 그림자·도시 불빛·대기 림, 항성 플라즈마·아나모픽 플레어, 게이트 금빛 시머·성진 입자, 아스트롤라베 글래스 UI |
| 2027-01-02 | `cf117c15` | 살아 있는 성단 Living World v1 · 부하 12직위 로스터 · MUSE v2 화보 |
| 2027-01-01 | `7fd6e542` | 물리엔진 1단계 · 신의 버튼 5종 |
| 2027-01-01 | `2a61a55c` | 기체 도감 통일 화보 |
