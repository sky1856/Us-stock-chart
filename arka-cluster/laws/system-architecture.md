# 《아르카 성단》 시스템 아키텍처 — DarkEngine Core 패스

> 최신 코드 커밋: **`5b49c268`** (2027-01-02, **4대 몰입 키트** 라이브 통합 — 공간 사운드 · 행성 시간대·날씨 · 만화책 연대기 · 시간의 흔적)
> 격납고 v2 커밋: **`7273cf96`** (아우렐리온 지하 원형 왕실 사일로 · 셀레네 빙하 대리석 수면 도크 · 콕핏 v2 머티리얼 병합)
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
7.5 **`immersion/immersion-controller.js`** + ES 모듈 `immersion/{spatial_audio,diurnal_weather,aging_shader_patch,chronicle_book}.js` — 4대 몰입 키트(클래식 브리지가 동적 `import()` 로 적재, `app.js` 가 `ARKA_IMMERSION.bind(ctx)` 호출).
8. `app.js` — 씬 조립, 카메라 리그, 포인터/키보드, 드로어 UI, 격납고 진입/복귀 전환, QA API.
- 스타일: `styles.css` + `hangar/hangar.css`(격납고 HUD · 진입 CTA · 대기권 글로우 커튼) + **`immersion/immersion.css`**(몰입 레일·시간/연대기 패널).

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

## 5.5 격납고 v2 — 행성별 정본 건축 2종 (`hangar/hangar.js` + `hangar/hangar.css` · 멀티 베이 · 같은 렌더러)
### 5.5.1 진입 · 복귀 (app.js)
- `state.hangar`: `{ phase: idle→descend(1.5s)→hangar→ascend(0.46s)→idle, bay: 'aurelion'|'selene' }`. 성단에서 `① 아우렐리온` 선택 시 `◈ 행성 진입 — 격납고 1호기 〈황금의 그림자〉`, `② 셀레네` 선택 시 `◈ 행성 진입 — 격납고 2호기 〈백은의 새벽〉` (드로어 상단 인라인 CTA + 드로어 닫힘 하단 중앙 CTA 둘 다 베이별 문구·테마 전환). `data-enter-hangar="aurelion|selene"`.
- `enterHangar(bay)`: 선택된 행성으로 `select(bay)` 보장 → 드로어 닫기 → 카메라(`cam/goal/target/shift`) 스냅샷 → 대상 행성 궤도로 급강하 + `#descentFx`(아우렐리온 금빛 / 셀레네 `.selene` 빙청) 1.5s → `beginHangarScene()`: `body.hangar-on` · `ARKA_HANGAR.enter(bay)` · 커튼 out. 체류 중 성단 시뮬레이션 정지(시간·배속 보존), `animate()` 는 `HANGAR.tick(min(0.25, rawDt), now)` 만 실행.
- `exitHangar()`: 커튼 fast(0.42s) → 0.46s 후 `finishExitHangar()`: `HANGAR.leave()` · `hangar-on` 제거 · 저장한 카메라/goal/shift 완전 복원 · `state.hangar.bay=null` · 성단 렌더 재개. `Esc` 복귀 동일.
- HUD 테마: `#hangar.bay-selene` 클래스가 빙청·실버 팔레트로 오버라이드(제목·버튼·슬라이더·칩·시퀀스 바), 셀레네에서는 배경 선택 세그(`#hgBg`) 숨김. HUD 문구는 `hgKicker/hgTitle/hgSub/hgDock` 를 `enter(bay)` 마다 갱신.

### 5.5.2 베이 ① 아우렐리온 — 지하 원형 왕실 사일로 (`AURELION · UNDERGROUND ROYAL SILO`)
- **예산**: 실광원 2개(Key Directional 0xffe8c6 + Ambient) + PMREM 스튜디오 환경맵 1개(웜) · `transmission` 0 · 추가 FBO 0.
- **건축(절차 생성)**: R 46 m · H 29 m 원통 콘크리트 벽(1024² 절차 콘크리트 텍스처 8×2 반복) · 리브(필라스터) 48 + 황동 세로 트림 12 (InstancedMesh) · 벽면 리세스 패널 3열 · 2단 원형 철제 정비 캣워크(y 9.4 / 18.8 · 폭 8.3 m · 난간 상/중 2겹 + 기둥 84개/층 + 작업등 48기/층 + 앰버 엣지 링) · 원호 계단 4기(Instanced 128단 + 난간 빔) · 상단 원형 천창(R 13.2 · 천창 우물 · 구리/황동 림 · 하늘 디스크 · 방사 보 12) · **황금빛 사선 God-rays 3기**(원뿔 볼륨 셰이더 · FrontSide 가산 · `uOpacity 0.062`) · 바닥 광풀 2겹 + 옅은 미스트 5장(64×64/256² 원형 라디얼 — 네모 픽셀 0) · 부유 성진 먼지 420점(원형 라디얼 스프라이트) · 후면 곡면 배경 스크린(ARC 0.88 · SCREEN_H 19 m · 황동 프레임) — 기존 배경 4종(`격납고` 기본 = 흑요석 성단 역광 / `궁전` · `도시` · `풍경` = `art/aurelion/*.webp` cover 크롭 + DOF 블러 + 비네트) 보존.
- **탑재 1호기 (2027-01-02 v4.1 통합 마스터 · 21.0 m)**: 단일 GLB `models/golden_shadow_v4_1_master.glb`(23.61 MiB · 24,759,080 B · sha256 `0d0832db…b1823f` · 65노드 · 122메시 · 119 prim · 1,103,064 tri · 20본 스킨 · Idle/Walk/TwilightDraw) — `body_shell`(138,945 tri · 스킨드) + `hatch_door_L/R`·`hydraulic_rails`(흉부 본 자식 · 스트로크 1.06 로컬 ×1.105 = 1.1713 m/매) + `HandKit_R_grip_sword`·`HandKit_L_open`(v2.4-cowl) + `ForearmCuff_R/L_v3` + `sword_socket`(대검 v4.1 9.50 m · wrist_socket_R 재결합) + `GS21_Interior_v4`(2인승 콕핏 v3: 기사 F1 반좌식 y 14.2 m · 별의 신부 포드 y 15.9 m X=0.000 m · 둘 다 +Z 정면 · HUD) + `GS21_AbdomenCoreV2`(복부 단전 별에너지 코어 Ø 1.92 m · ArmillaryOuter·GyroRing_A/B/C·StarCore) + `GS_V4_Halo`(2단계 광배: idle `Halo_Ring_00` 1겹 ↔ awakened `Halo_Ring_01~05` + `Halo_Bridge_Cross` · 중심 (0, 18.288, −1.967) · R 2.674 m) + 소프트 오라 0.14 · 2톤 실크 날개천(19.0 m v4.3 5겹 Verlet 정착 + 바람 셰이더를 ×1.105 확대). 구 v4.3 본체·콕핏 v2·대검 v4.1 개별 GLB 는 이 마스터로 대체(삭제)됨.
- **카메라**: 기본 `theta 0.44 · pitch −0.01 · dist 41 · ty 12.4 · fov 48`(세로 1440×900에서 천창까지 프레임에 들어옴). 모바일 `portrait dist 42 · ty 9.6 · pitch 0.07 · fov 44`(캣워크·벽 안쪽 유지). 오비트 한계 `theta ±1.05 · pitch −0.05..0.58 · dist 11..43.5`(반경 46 m 사일로 내부 유지).
- **정비 암 4대**: 하단 좌우 pedestal(L1 13.2 + L2 12.2 m, base ±14.8 · y 1.0 · z 2.4) + 상단 좌우 ceiling 행거(L1 12.2 + L2 11.2 m, base ±21.0 · y 22.2 · z −8.0). 각 암 = 베이스/터릿/어깨·팔꿈치 관절/2단 붐/유압 실린더 2조/손목·집게 발톱 2/작업등 스프라이트. **2링크 IK**(`poseArm`: yaw + 어깨·팔꿈치 회전, `aimArm`: rest↔work 보간 + reach)로 목표를 추적.

### 5.5.3 베이 ② 셀레네 — 빙하 대리석 수면 도크 (`SELENE · GLACIAL MARBLE WATER DOCK`)
- **예산**: 실광원 2개(Key 0xcfe3ff + Ambient) + PMREM 쿨 스튜디오 환경맵 1개 · `transmission` 0 · **저비용 평면 반사 RT 1개(320×180 · 3프레임 주기 · 셀레네 베이 활성 중에만)**.
- **건축**: 직사각 슬레이트 수면(x ±26 · z −36..36 · y −0.52) + Fresnel 수면 셰이더(ripple 3옥타브 · `uDistort 0.55` · `uFresnel 0.92` · 반사 RT 투영 샘플 + 달빛 글린트) · 중앙 백금 드라이독(Extrude 평면 x ±7.6 · z −13..12 · 뱃머리 챔퍼 · 상단 y 0 · 도킹 클램프 6 + 아이스 라인) · 좌우 수변 산책로(x 25..31 · 상단 y 0.62 · 백금 파스치아 · 난간 상/중 레일 + 기둥 62) · 프로스트 빙하 대리석 벽면 4면(1024² 절차 마블 텍스처 · 4.2×1.8 반복) + 수평 밴드 3단 · 수직 라이트 스트립 · 곡선 은빛 아치 리브 10기(Torus R 31 · 백금 + 아이스 내부 트림 + 풋 블록) · 천장 슬릿 천창 9기(발광 박스) + 달빛 볼류메트릭 빔 4기(슬릿 원뿔대 셰이더 · `uOpacity 0.017`) · 수면 위 안개 5장 · 차가운 성진 먼지 320점.
- **탑재 2호기 〈백은의 새벽〉 v4.3**: `models/unit2_silver_dawn_body_v4_3_hatch_sliced_compressed.glb`(**8.25 MiB** · 165,880 tri · 16 primitives — 원본 22.42 MiB · `compress_glb.py --preset high` · avg PSNR 39.23 dB / SSIM 0.974 · `KHR_mesh_quantization` + `EXT_texture_webp` · 노드 extras `closed_position/slide_axis/slide_stroke_m` 보존) + `models/unit2_halo_{shapes.json,tex.png,glow.png}`(절차 초승달 광배: `halo_shapes.json` 압출 47,986 tri · UV 0..1 정규화로 `halo_tex` 복원 · 천문 도식 2048² 캔버스 가산 0.34 · 4각 별 피니얼 5 · 오라 0.14) + 절차 **은청 2톤 실크 베일 7페탈**(`SILK_FS_SEL`: 펄 화이트→아이스 블루 / 빛청 역광 + 아이스 헴 자수 UV 셰이더 · `uReveal` · 바람 VS) + 절차 **새벽의 장창**(`lanceRevolve` 8파트 · 04-lance.png 실측 px2m = 18.5/1392 · 소켓 (−4.02, 1.62) · yaw −14° · 17.9 m — TRELLIS.2 미추출 대체본).
- **셀레네 카메라**: 기본 `theta 0.46 · pitch 0.075 · dist 41 · ty 9.4 · fov 44` · 모바일 `dist 42 · ty 9.0 · pitch 0.085 · fov 50` · 오비트 `theta ±0.80 · pitch −0.02..0.55 · dist 11..42.5`(홀 내부 유지).
- **레일 암 2대**: 좌·우 벽면(x ±30.0 · y 17.4) 수평 레일 빔(z −19..17) + 캐리지가 **z 축으로 수평 이동**(`aimArm`의 rail 보간). 좌측 암(해치/콕핏 → 초승달 광배) · 우측 암(실크 베일 → 새벽의 장창). 2링크 IK(L1 20 + L2 18 m).
- **수면 반사 구현**: `updateReflection()` 이 수면(plane y = −0.52)에 대해 대칭인 가상 카메라(`reflCam`)로 씬을 320×180 RT 로 렌더(수면·안개·빔·먼지 숨김)하고, `uTexMatrix = bias·P·V` 로 수면 프래그먼트에서 투영 샘플. `tick` 에서 `reflFrame % 3 === 1 || seq.playing` 일 때만 갱신. **근사 반사**(저해상·리플 왜곡·3프레임 주기, 물리적 굴절/수중 산란 없음).
- **컨텍스트 복구**: `webglcontextrestored` 리스너에서 PMREM 환경맵 2종 재생성 + 씬 전체 지오메트리 `dispose()`·`instanceMatrix.needsUpdate`·머티리얼/맵 `needsUpdate` 재업로드(r147은 자동 재업로드하지 않음).

### 5.5.4 조립 상태 머신 · 정비 암 연동 (두 베이 공통)
- `explode(0..1) · hatch(0..1) · hatchManual(null|bool)`. `hatchTarget = hatchManual!==null ? hatchManual : explodeTarget`. 문짝 `x = base ± 1.06·easeInOut(hatch)`(1호기·2호기 동일 스트로크 1.06 m · 2호기 노드도 extras `slide_axis ±1` 확인). 파생 변환: 대검/장창 `socket + explode.sword·e`, 광배 `centre + explode.halo·e`, 베일 `(0, baseY + explode.veil·e)`.
- `playSequence()` 9.8 s: ① 몸체 착지(0–2.6s, y +30→0) → ② 해치 밀폐(2.6–4.4) → ③ 광배 점등(4.4–6.0) → ④ 베일 펼침(6.0–7.6) → ⑤ 대검/장창 장착(7.6–9.4) + 도킹 플래시(9.25–9.85). `seekSequence(t, pause)` QA API 로 임의 시각 고정 가능.
- **정비 암 목표 추적**(`updateArmsAurelion` / `updateArmsSelene`): 시퀀스 중 구간별 작업 암만 reach 1 로 목표 추적 — 아우렐리온 LL(몸체→해치) 0–4.4s · UL(광배) 4.4–6.1s · UR(베일) 6.0–7.7s · LR(대검) 7.6–9.9s. 슬라이더 모드에서는 `explode` 값에 비례해 각 암이 **실제 파츠 월드 좌표**(문짝 슬라이드·광배·베일·대검/장창의 변환 결과)를 추적. 셀레네는 좌 암(해치 0–4.4 → 광배 4.4–6.1) · 우 암(베일 6.0–7.7 → 장창 7.6–9.9) + 레일 캐리지 z 이동. 그립 작업등 스프라이트 opacity = `0.035 + 0.62·reach`.
- 파츠 토글 7종(`shell/hatch/rails/cockpit/sword/halo/veil` — 2호기 라벨 `장창`), 3D 탭 피킹(Raycaster → `userData.hgPart`) → 하이라이트 + `#hgInfo` 카드(베이별 `PARTS_META`).

### 5.5.5 성능 패스 — 콕핏 v2 머티리얼별 병합 (`mergeCockpitV2`)
- 원인: `golden_shadow_cockpit_v2.glb` 367개 정적 메시(16 머티리얼 · 48,338 tri)가 그대로 367 draw calls → 해치 개방 시 549 draw calls(SwiftShader 1440×900 1회 컨텍스트 손실).
- 처리: `holo_gyro_0/1`(회전) · `holo_aura`(renderOrder 5) 3노드만 개별 유지하고 나머지 364 메시를 머티리얼×UV유무 키로 묶어 **월드 변환 베이크 후 비인덱스 병합**(position/normal/uv Float32). 364 → **18 메시**. 병합 메시는 picking 대상에 포함.
- 결과(로컬 헤드리스 1440×900): 1호기 조립 0% **188 calls · 375,779 tri**(기존 184 calls · 355,761) · 100% 분해+해치 개방 **203 calls · 418,053 tri · cockpitV2Visible true · ctxLost 0**(기존 549 calls). 해치 수동 개통(분해 0%) **202 calls·417,981 tri·ctxLost 0**.
- 셀레네: 조립 **119 calls · 247,804 tri**(모바일 93 calls · 246,184) · 100% 분해 **137 calls · 257,324 tri** · ctxLost 0. 반사 RT 패스는 별도 패스(320×180, 3프레임 주기).

## 5.6 4대 몰입 키트 — 라이브 통합 (`immersion/*` · `5b49c268`)
### 5.6.1 구조
- `tools/arka-immersion-kit` 의 ES 모듈 4종을 `arka-cluster/immersion/` 에 그대로 배치(외부 의존 0 · three 비의존). `immersion-controller.js`(클래식 IIFE · `window.ARKA_IMMERSION`)가 `document.currentScript.src` 기준 동적 `import()` 로 4종을 적재하고 UI·상태·프레임 훅을 담당. `app.js` 는 `bind(ctx)` 로 `mode · timeScaleIdx · clock · hangarBay · getHangar · canvas · renderOnce · livingRig · timeline · clusterRefs · closeDrawer · openRecords` 참조를 넘기고, `animate()` 격납고 분기에서 `IMM.tickHangar(dtH, now)` → `HANGAR.tick(dtH, now)`, 성단 분기에서 `IMM.tickCluster(dt)` 를 `renderer.render` 직전 호출. `beginHangarScene()`/`finishExitHangar()` 에서 `onHangarEnter(bay)`/`onHangarExit()`.
- **광원·예산 불변**: 새 Light 0(성단 2 · 격납고 2 유지) · 추가 FBO 0 · `transmission` 0 · 에이징 추가 텍스처 0 · 눈/성진 파티클은 기존 64×64 radial dust 텍스처 재사용(추가 텍스처 0).
- **HUD**: `#immRail` (우상단 3버튼 — 🔊 소리 · 🌦️ 시간 · 📖 연대기, z 66) + `#immSkyPanel` · `#immBookPanel` (z 67 · 레일 아래 · `max-height` 로 하단 연표/필/신의 버튼 침범 금지 · 내부 스크롤). 드로어 열림 · 클로즈업 · 대기권 전환 중 레일 숨김. Esc 는 캡처 단계 리스너로 패널만 닫는다(격납고 복귀 Esc 와 충돌 0).
### 5.6.2 🔊 공간 사운드 (`spatial_audio.js`)
- `SA.createSpatialAudio({ preset:'cluster', volume:0.7, muted:true })` — **버튼 클릭 전에는 AudioContext 를 생성하지 않는다**(자동재생 정책 · 콘솔 경고 0). `#immSound` 클릭 → `setMuted(false)` + `unlock()`(resume + iOS 무음 1샘플 버퍼) → `setPreset(desired)`.
- 프리셋 4종: `cluster`(성단 드론·유리 하모닉스) · `aurelion_silo`(지하 공조·유압 서보·공명) · `selene_dock`(동굴 잔향·물방울) · `mech_boot`(9.8s 부트 스웰·종·심머). 문맥 전환: 성단=`cluster` · 1호기=`aurelion_silo` · 2호기=`selene_dock` · `HANGAR.stats().seq.playing` 상승 감지 시 `mech_boot`(fade 0.35s — 실제 기기 1:1 장시간 9.8s 동기) → 종료 시 격납고 프리셋 복원. 구간 트리거: 2.6s hydraulic · 4.4s(셀레네 droplet / 아우렐리온 resonance) · 6.0s(droplet/hydraulic) · 7.6s resonance. 음소거 중에는 `setPreset` 호출 안 함(노드 낭비 0).
### 5.6.3 🌦️ 행성 시간대·날씨 (`diurnal_weather.js`)
- 상태: 행성별 `{hour, auto, snow, stardust}` — `arka.cluster.immersion.traces.v1` 에 저장/복원. 첫 실행 기본 `auto:true`, hour = 기준 시각(아우렐리온 새벽 5.5 · 셀레네 심야 0.0). 자동 진행 = `AUTO_RATE [0, 0.5, 1.5, 4] h/s` (시간의 호흡 ⏸ · 1× · 5× · 30× — 1× 하루 48초) · 슬라이더 조작 시 수동 전환 · `🕒 자동 동기` 로 복귀. 문맥 행성 = 격납고 베이 매핑 · 성단에서는 `state.mode==='selene'` 만 셀레네 곡선, 나머지는 아우렐리온 곡선.
- **승인 룩 보존(델타 블렌드)**: `sampleDiurnal(planet, hour, weather)` 과 기준 시각 샘플의 차이만 베이 기준값(`applyBayLook` 실측 — 아우렐리온 key `#ffe8c6` 1.04 / amb `#4a4238` 0.38 / fog `#0c0a08` 50~195 / 빔 `0.062` `(1,0.85,0.60)` · 셀레네 key `#cfe3ff` 1.08 / amb `#354966` 0.36 / fog `#081320` 44~185 / 빔 `0.017` `(0.58,0.76,1)` · 노출 1.08)에 가중 반영(격납고 0.85 · 색 0.55 · 성단 0.55). 기준 시각+맑음이면 값이 기준 룩과 소수점까지 일치(실측 PASS).
- 격납고 적용: `keyLight/ambLight` 색·세기 · `toneMappingExposure` · `scene.fog` 색/near·far(밀도비^-0.8) · `scene.background` · `beamMats[0].uniforms.uColor/uOpacity`(천창 빔) · 미스트 opacity(기준 opacity 보존 · 밀도비^0.6) · 셀레네 수면 `uRippleIntensity=max(0, water.uRippleIntensity−0.10)`·`uRippleTime`·`uRippleColor` · `b.snowState`(drift/fall). 성단 적용: `keyLight/fillLight` 색·세기 · 노출 · 게이트 성진 `uColor` 밝기(밤일수록 선명).
- **`hangar.js` 변경**: `WATER_FS` 에 `RIPPLE_GLSL` 동일 청크 + `uRippleIntensity/uRippleTime/uRippleColor` 유니폼 · **`if (uRippleIntensity > 0.001)` 균일 분기**로 맑음(기준)에서는 파문 연산 0(기존 수면과 동치 · SwiftShader 비용 보존). 셀레네 도크 절차 **눈/성진 파티클 760점**(`b.snow` · 반사 패스 `reflHidden` 포함 · snow+stardust=0 이면 미표시 · tick 에서 낙하/드리프트). `dbg()` 에 `keyLight/ambLight` 추가 · `stats()` 에 `snow/snowVisible/snowAmount/stardustAmount/rippleIntensity` 추가 · 미스트 엔트리에 `baseOp` 저장.
### 5.6.4 📖 만화책 연대기 (`chronicle_book.js`)
- `createBookStore({ key:'arka.cluster.chronicle-book.v1', maxEntries:24 })` · `mountChronicleBook({ container:'#chronicleBookRoot', accent:'#e8c47a' })`(패널 첫 열림 시 마운트 — `injectBookStyles` 내장).
- 첫 실행 시 정본 연표 `world-data.js TIMELINE` 의 서사 5장(제국력 0 → 신력 182 → 295 → 412 → 452 제1화)을 `createEvent` 로 시드(`canon · snapshot null · 3줄 서사 자동`). 이후 `📷 현재 장면 봉인`(현재 캔버스 `renderOnce` → WebP 0.8 · 960px · ≤160KB · 비검정 확인) → `kind:'oath'(성단)/'sortie'(격납고)` · `canonStatus:'canon'`; `순차 조립` 완료 시 자동 1장(`maintenance_complete · simulation`). 모든 이벤트는 `inWorldEra = timeFlow.clock().label`(신력) · `realWorldDate`(현실 ISO) 분리(DOT #1027) · `aging`(당시 마모) 태그 포함. 기존 `⑤ 기록` 드로어(`renderChronicles`)의 `📖 만화책 연대기 펼치기` 버튼(`data-open-book`)으로 연결 — 기존 봉인/복원은 그대로.
### 5.6.5 🕰️ 시간의 흔적 (`aging_shader_patch.js` · traces)
- 마모 원장: `wearRaw = min(8600, living rigState.wear + max(0, 방문−1)·40 + 조립·100)` → `AG.fromLivingWear` → `{wear, soot:wear·0.85}`. 격납고 몸체(셸) PBR 머티리얼 3개(베이별)에만 `AG.applyAging` 1회(`noiseScale 2.25`) 후 유니폼만 갱신(재컴파일 0) · `compileCount` · `lastCompileMisses []` · 추가 텍스처 0 · `transmission` 0 · 첫 방문(방문 1·조립 0·생애 0)이면 wear 0 = 승인 룩 그대로.
- `localStorage` 키 `arka.cluster.immersion.traces.v1`: `{firstSeen, visits{aurelion,selene}, assemblies{...}, seals, lastBay, lastVisitAt, weather{aurelion_silo,selene_dock}, log[≤40]}`. 방문·조립·봉인·날씨 변경·사운드 토글을 기록, 자동 시간 진행은 4초 스로틀 저장 + `pagehide/beforeunload` 저장. 시간 패널 `🕰️ 시간의 흔적` 섹션에 방문/조립/마모 % + 최근 4건 표시.
### 5.6.6 검증 실측 (로컬 헤드리스 · SwiftShader · 2027-01-02)
| 세션 | 뷰포트 | 내용 | 결과 |
| --- | --- | --- | --- |
| A | 1440×900 | 성단 · 기본 음소거/AudioContext 미생성 · diurnal 10/10 · WebAudio 4 프리셋 피크 4/4·clipping 0 · 레일/패널 중첩 0 · 슬라이더 18.5 황혼 · 봉인 스냅샷 24KB 비검정 · ⑤ 기록→연대기 연결 | **25/25 PASS** |
| B | 1440×900 | 1호기 진입 `aurelion_silo` · 기준 시각 승인 룩 정확 보존 · 황혼 변화 · aging 3 머티리얼 누락 0 · 격납고+시간 패널 중첩 0 · 복귀 `cluster` | **13/13 PASS** |
| C | 960×600 | 순차 조립 9.8s → `mech_boot`(bootPhase 0.99) · 5단계 · 종료 후 프리셋 복원 · 트리거 hydraulic 2/resonance 3 · 자동 봉인 46KB 비검정 · 마모 1.0%(wearRaw 100) | **9/9 PASS** |
| D | 390×844 | 모바일 성단/시간 패널/연대기 패널/격납고(파츠 카드 포함) 중첩 0 · `scrollWidth 390` · 탭 사운드 해금 · 1호기 격납고 | **13/13 PASS** |
| E | 960×600 | 2호기 `selene_dock` · 기준 룩 보존·파문 0 · 강설 파문 0.905·안개 44/185→33.9/142.5·빔 0.017→0.0141·눈 표시 · 성진+황혼 · aging 3 머티리얼 · 복귀 | **13/13 PASS** |
- 전 세션 **`err 0 / warn 0 / reqfail 0 / ctxLost 0`** · `check_invariants.py` **167/167** · `verifyKepler()` **12/12** · `livingVerify()` **PASS** · `__arka.immersionError()` `''`.
- **한계(정직 기록)**: ① iPhone Safari 실기기 오디오 언락·스피커 음색·FPS/발열 미측정(헤드리스는 null-sink + 수치/오프라인 PCM 기준). ② SwiftShader 소프트웨어 렌더에서 **사운드 재생 + 1호기 장시간 조립 + 2호기 전환**을 한 세션에 몰면 간헐적 ctxLost(소프트웨어 렌더러 워치독)가 관찰되어 세션을 분리해 측정했다(실기기 GPU 해당 없음 · 분리된 각 세션 `ctxLost 0`). ③ 에이징은 프레넬 림 + 절차 노이즈 근사. ④ 수면 파문은 `RIPPLE_GLSL` 절차 동심원 2레이어(평면 반사 RT 와 별도). ⑤ 인물 관계망의 시간 변화(관계선 색온도·굵기)는 미배선.

## 6. QA API · 검증
- 기존: `stats() · select() · openMachine() · physics() · verifyKepler() · godText() · setTimeScale() · toggleObserve() · livingState() · livingVerify() · sealChronicle() · restoreChronicle() · closeUpPlanet() · closeUpInfo()`.
- 격납고: `__arka.enterHangar(bay?) · exitHangar() · hangar()` + `window.ARKA_HANGAR.enter('aurelion'|'selene') · leave() · setExplode(v,{immediate}) · setHatch(bool) · toggleHatch() · playSequence() · stopSequence() · seekSequence(t, pause) · setPart(id,on) · togglePart(id) · selectPart(id) · setBackdrop('hangar'|'palace'|'city'|'landscape') · setView({theta,pitch,dist,ty}) · resetView() · stats() · debugNodes() · dbg()`.
- `stats()` 확장 필드: `bay · cockpitV2RawMeshes · cockpitV2MergedMeshes · arms[{id,role,reach,root,target}] · armCount · water · reflection · reflFrame`.
- **몰입 키트**: `window.ARKA_IMMERSION` — `bind · ready() · openSky/closeSky/openBook/closeBook/closePanels · toggleSound · setHour(h,{planet,trace}) · setAuto(bool) · setWeather('clear'|'snow'|'stardust'|{snow,stardust}) · sealCurrent(opts) · lastBookEvent() · getState() · lighting() · verifyDiurnal() · verifyAudioPresets() · audio() · modules()` + `__arka.immersionError()` / `__arka.openChronicles()`(기존).
- **몰입 키트 실측**: `check_invariants.py` **167/167 PASS** · `verifyKepler()` **12/12 PASS** · `livingVerify()` **PASS** · 5세션 73/73 PASS · `err 0 / warn 0 / reqfail 0 / ctxLost 0` · 캡처 `downloads/arka-immersion-live-{cluster,hangar,chronicle,mobile,selene-snow}.png`.
- **실측(로컬 헤드리스·SwiftShader)**: 하단 표 참조. `check_invariants.py` **167/167 PASS** · `verifyKepler()` **12/12 PASS** · `livingVerify()` **PASS** · 콘솔 error/reqfail 0.
- **시퀀스 정비 암 실측(셀레네)**: seek 샘플 t=1.2 좌 암 해치·캐리지 z 2.50 → t=3.4 해치 z 2.67 → t=5.3 좌 암 광배 z −2.36 → t=6.9 우 암 베일 z 0.90 → t=8.6 우 암 장창 z 3.10 (레일 수평 이동 확인). 아우렐리온: t=1.2/3.4 hatch 1 → t=5.3 halo 1 → t=6.9 veil 1 → t=8.6 sword 1.
- **복귀 복원**: 두 베이 모두 진입 전 `theta/pitch/dist/timeScale/mode` 스냅샷과 `finishExitHangar()` 후 값 완전 일치(배속 5× 유지 확인).
- **레이아웃**: 1440×900·390×844 모두 `.hg-title / #hgBack / #hgDock / #hgInfo` 중첩 0·화면 이탈 0·`scrollWidth 390`.
- **캡처**: `downloads/arka-silo-aurelion-desktop.png` · `arka-silo-aurelion-exploded.png` · `arka-silo-aurelion-sequence.png` · `arka-silo-aurelion-mobile.png` · `arka-dock-selene-desktop.png` · `arka-dock-selene-exploded.png` · `arka-dock-selene-mobile.png`.
- **한계(정직 기록)**:
  1. 실제 iPhone Safari FPS·발열·로드 시간은 미측정(헤드리스 Chromium + SwiftShader 소프트웨어 렌더로 기능·안정성만 검증). SwiftShader 1440×900 에서 **반복 스크린샷 캡처 중 간헐적으로 컨텍스트 손실**(소프트웨어 렌더러 워치독)이 관찰됨 — 해치 개방 상태 측정·캡처에서는 `ctxLost 0` 유지. 복구 리스너로 PMREM·지오메트리·텍스처 재업로드는 구현했으나 완전 복구 후에는 하늘·빔 발광이 다소 어두워진다(드물게 발생하는 환경 한계).
  2. 셀레네 수면 반사는 **320×180 RT · 3프레임 주기 · 리플 왜곡의 근사 평면 반사**이며 물리적 굴절·수중 산란·실시간 광선 추적은 없다(셀레네 베이 활성 중에만 RT 1개 사용 — DarkEngine 성단 씬 예산과 무관).
  3. 2호기 장창은 `04-lance.png` 실측 절차 3D 대체본(TRELLIS.2 미추출), 광배 천문 도식은 압출 초승달 뒤의 2D 캔버스(가산), 베일은 GLB에 없는 씬 절차물, 2호기 콕핏은 해치 절단본 내장 기본 2인승(별도 v2 GLB 없음)이다.
  4. 2호기 해치 절단본은 원본 22.42 MiB → 8.25 MiB 압축본 사용(avg PSNR 39.23 dB · SSIM 0.974 · `warnings []`).
  5. 사일로 최대 줌아웃은 벽(46 m) 안쪽으로 제한(dist ≤43.5), 셀레네는 홀 안쪽(dist ≤42.5)으로 제한.

## 7. 변경 이력
| 날짜 | 커밋 | 내용 |
| --- | --- | --- |
| 2027-01-02 | `5b49c268` | **4대 몰입 키트 라이브 통합** — `immersion/` 모듈 4종+브리지+CSS · 🔊 WebAudio 4 프리셋(기본 음소거 · `mech_boot` 9.8s 조립 동기) · 🌦️ 행성 시간대·날씨(델타 블렌드로 승인 룩 보존 · 셀레네 수면 파문·눈/성진 파티클) · 📖 만화책 연대기(정본 5장 시드 · WebP 봉인 · 자동 봉인) · 🕰️ 시간의 흔적(aging PBR · localStorage traces) |
| 2027-01-02 | `7273cf96` | **격납고 v2** — ① 아우렐리온 지하 원형 왕실 사일로(원통 R 46·H 29 m, 2단 캣워크, 원형 천창 God-rays, 유압 정비 암 4대 IK, 미스트) · ② 셀레네 빙하 대리석 수면 도크(2호기 〈백은의 새벽〉 v4.3 8.25 MiB + 절차 초승달 광배·은청 베일 7페탈·새벽의 장창, 거울 수면 320×180 평면 반사, 아치 10기, 슬릿 빔 4기, 레일 암 2대) · 콕핏 v2 머티리얼 병합(364→18 메시 · 해치 오픈 549→203 calls · ctxLost 0) · 멀티 베이 진입/복귀 |
| 2027-01-02 | `abdfc1b0` | **아우렐리온 격납고** — 1호기 v4.3 해치 절단본(7.71 MiB) · 대검 v4.1 · 콕핏 v2(1.51 MiB) · 천문 광배(헤어라인 6겹 · 오라 0.14) · 2톤 실크 날개천 · 파츠 조립/분해 슬라이더 · 흉부 해치 좌우 2분할 슬라이드(1안) · 순차 조립 9.8s · 파츠 토글/선택 카드 · 배경 4종(기본 격납고) |
| 2027-01-02 | `93800733` | 클로즈업 화보 모드 — UI 크롬 `visibility:hidden` 즉시 숨김(전환 고스팅 0) |
| 2027-01-02 | `08e9f4aa` | DarkEngine Core 고급화 — 행성 4계층 PBR·고리 그림자·도시 불빛·대기 림, 항성 플라즈마·아나모픽 플레어, 게이트 금빛 시머·성진 입자, 아스트롤라베 글래스 UI |
| 2027-01-02 | `cf117c15` | 살아 있는 성단 Living World v1 · 부하 12직위 로스터 · MUSE v2 화보 |
| 2027-01-01 | `7fd6e542` | 물리엔진 1단계 · 신의 버튼 5종 |
| 2027-01-01 | `2a61a55c` | 기체 도감 통일 화보 |
