# 다크초코 3D 엔진 v4.6 — 통합 아키텍처 · 공개 API · 본편(`dungeon3d.js`) 연동 규격

《다크 솔트》 다크초코 3D 엔진 v4.6은 v4.5 아르덴 큰 마을·동료 AI·스킬 휠 위에 세 가지 독립 모듈을 합체한 규격입니다.

| 축 | 모듈 (medieval-guild/src/dungeon/) | 핵심 | 단위 테스트 |
|---|---|---|---|
| **VFX** | `darkchoco_vfx_v46.js` | 자체 FBM 화염 4종(횃불·화로·모닥불·무기 엣지) + 오라 5종(화염·냉기·비전·암흑·성스러움) · 얼굴 가림 0% | `qa/test_darkchoco_vfx_v46.js` 545/545 PASS |
| **물리 V3** | `darkchoco_physics_v46.js` | 벽 슬라이딩(CSR 4m 그리드·OBB) · swept-circle CCD(얇은 벽 고속 충돌·짧은 넉백 스침) · 질량 넉백 · 전리품 SoA 풀 바운스 · 5노드 Verlet 망토 · 고정 타임스텝 | `qa/test_darkchoco_physics_v46.js` 292/292 PASS |
| **PBR/그래픽** | `darkchoco_pbr_v46.js` + `tex-v46/` | CC0 실사 PBR 12종(39맵·2.13MB) · 림라이트 · 블롭 그림자 · 안티타일링 UV 3연산 | `qa/test_darkchoco_pbr_v46.js` 76/76 PASS |
| **통합** | (합체 검증) | 세 모듈 한 장면 동시 구동 · 90프레임 결정론 | `qa/test_darkchoco_engine_v46.js` 27/27 PASS |

- **합계 940 PASS** · `qa/lint_modules.py` OK(모듈 98개) · `qa/isolation_check.sh origin/main` OK(변경 전부 `medieval-guild/` 안).
- **독립 웹 테스트실**: `medieval-guild/sandbox/index.html` → https://sky1856.github.io/Us-stock-chart/medieval-guild/sandbox/
- **v4.6 통합 프리뷰(단일 HTML)**: `downloads/dark-salt-3d-engine-v46.html` (6.4MB · three r147 + 모듈 3종 + tex-v46 39 data URL + 여신 GLB 내장). 실화면 2컷: `downloads/ds-v46-village-pbr.png` · `downloads/ds-v46-combat.png` (1920×1080).
- **본편 무수정 원칙**: 이 PR은 `dungeon3d.js`·`index.html`을 건드리지 않습니다(마을 v4.5 PR과 충돌 방지). 아래 §5의 연동 규격대로 본편 연결만 남아 있습니다.

모든 모듈은 **외부 라이브러리·import 없음 · THREE 인자 주입 · `Math.random` 없음 · 결정론**입니다(Node 단위 테스트에서 THREE 대신 Fake THREE 주입).

---

## 1. `darkchoco_vfx_v46.js` — 자체 화염·오라 셰이더

```js
import * as VFX from './darkchoco_vfx_v46.js';   // 본편: ./dungeon/darkchoco_vfx_v46.js
```

### 공개 API
| 함수 | 인자 | 반환 |
|---|---|---|
| `createFlameCore(THREE, opts)` | `{ style: 'torch'｜'brazier'｜'campfire'｜'weapon', scale: 0.25~4, colorPreset: 'inferno'｜'soul'｜'cursed'｜'holy', seed? }` | handle `{ group, update(t), setIntensity(v), setViewportHeight(px), dispose(), isDisposed(), stats, uniforms }` |
| `createAuraEffect(THREE, opts)` | `{ element: 'flame'｜'frost'｜'arcane'｜'shadow'｜'holy', target: 'ground'｜'shoulder'｜'character', intensity: 0.25~2.0, seed? }` | 동일 handle(오라) |
| `normalizeFlameOptions(opts)` / `normalizeAuraOptions(opts)` | — | 클램프된 옵션 |
| 상수 | `FLAME_STYLES` · `FLAME_COLOR_PRESETS` · `FLAME_STYLE_SPECS` · `AURA_ELEMENTS` · `AURA_TARGETS` · `AURA_LAYOUT` · `SHADER_SOURCES` | 동결 규격 |

### 규약
- **화염**: 프래그먼트 2옥타브 FBM(루프 없음) + 도메인 워프 + 위로 스크롤(`uTime`) + 알파 컷. `AdditiveBlending · depthWrite:false · DoubleSide`, **외부 텍스처 0**.
  - `torch`/`brazier`/`campfire`: 교차 리본 3~4장 + 엠버 `Points` 1드로우콜.
  - `weapon`: 칼날 평면(XY) 위 **얇은 엣지 리본 2겹 + 칼끝 리본 1장 + 불씨 6** — 십자 막대기·굵은 링 금지. 그립 원점·칼날 **+Y** 기준이므로 `-Y` 규약 소켓에서는 `group.rotation.z = Math.PI`.
- **오라**: 캐릭터 정면 +Z·등 뒤 −Z·발바닥 y=0. 발밑 바닥 룬/연기 링(가운데 구멍) + 등 뒤(z−) 레이어만 `depthTest:true · depthWrite:false` → **얼굴·갑옷 실루엣을 가리지 않음(가림 0%)**.
  - 원소별: 냉기=서리 안개+얼음 결정 6, 비전=보라 룬 파동, 암흑=자흑 연기(NormalBlending), 성스러움=금빛 후광, 화염=불씨 오라.
- `update(t)`는 시간의 순수 함수이고 NaN·음수·Infinity를 무시합니다. 시드 LCG로 같은 입력 시드 = 같은 결과.
- `dispose()`는 geometry·material을 레지스트리로 정확히 1회만 해제(멱등).
- **점광 flicker(권장)**: `base * (1 + 0.11·sin(6.28t) + 0.06·sin(14.4t+1.3) + 0.04·sin(23.2t+4.1))` (비정수배 사인 합).
- 성능: 프리뷰 v4.6은 마을 기존 콘 화염 4곳(성소 화로 2·대장장이 화로·모닥불)과 투기장 화로 2곳을 v4.6 화염으로 교체, 주인공 전설 무기 엣지 불꽃 1, 주인공 오라 + 동료 2인(냉기·비전) 오라 = 화염 9 + 오라 4.

---

## 2. `darkchoco_physics_v46.js` — 자체 경량 물리 V3

```js
import * as PH from './darkchoco_physics_v46.js';
```

### 공개 API (17 함수)
| 범주 | 함수 | 요약 |
|---|---|---|
| 이동 | `stepCharacterMotion(state, cmd, dt, opts)` · `slerpYaw(from,to,alpha)` | 지수 가속/마찰 + 해석적 적분(프레임률 무관) + 최단 각도 회전. 반환에 `fromX/fromZ` 기록 |
| 충돌 | `buildStaticGrid(world)` · `resolveSlideCollision(state, world, opts)` | CSR 4m 정적 그리드 브로드페이즈(WeakMap 캐시) + 원·AABB·**OBB(rot)**. 깊이 `pen+0.001` 밀어내기, 법선 속도만 제거(`vn<0`), **swept-circle CCD**(세그먼트 최초 접촉 t∈[0,1]·끝점 t=1 포함·경계 4방향 `>=`/`<=`) + 잔여 변위 슬라이드(최대 `iterations` 패스), 보정 이동 속도·yaw(벽 떨림 방지) |
| 넉백 | `applyImpulse(state, dirX, dirZ, impulse, opts)` · `stepBodyImpulse(state, dt, world, opts)` | `Δv = impulse / mass` + 지수 감쇠(기본 6.5) + 장애물 반발(0.32). 질량 프리셋 `MASS_PRESETS = { skeleton:1.0, hero:1.3, elite:2.5, boss:6.0 }`. `r×0.5` 초과 이동은 **swept-circle CCD + 감쇠 시각 분할**(충돌 시각 τ 에서 반사 후 잔여 시간 계속 · 무충돌 구간은 전 구간 해석적 적분과 동일). `r×0.5` 이하 짧은 경로도 시작점·끝점이 모두 바깥인 **스침 중간 접촉은 swept-circle CCD** 로 처리(끝점 접촉·관통은 기존 해석적 적분 + 끝점 정지·반발 해소 계약 유지) |
| 전리품 | `createDropArc` · `stepDropArc` · `createDropPool(capacity, opts)` · `writeLootInstances(pool, mesh, scale)` | 포물선 + 이차방정식 해로 바닥 2~3회 탄성 반발. 풀은 SoA `Float32Array` + sleep(`|vy|<1.5`) GC-free · `pool.spawn/step/release/find/get/writeInstances` · InstancedMesh 행렬 직접 기록(회전·스케일·위치) |
| 천 | `stepPendulumSway` · `createCapeVerlet(anchor, opts)` · `stepCapeVerlet(cape, dt, anchor, motion)` · `createCapeMesh(THREE, cape, mat)` · `updateCapeMesh(mesh)` | 2차 감쇠 스프링 + **5노드 Float32Array Verlet 리본**(부모·자식 50:50 거리 제약, 월드 좌표, `cape.verts` 공유 BufferAttribute, `DynamicDrawUsage`) |
| 프레임 | `createFixedStepRunner(opts)` · `interpolateCharacterState(prev, curr, alpha, out)` | `STEP 1/60 · MAX_FRAME 0.05 · MAX_STEPS 3` 스파이크 방어 + alpha 렌더 보간(`resetClock`) |

### 반례 선반영(Dot 리뷰 `#7886549496`) · 고속 충돌 CCD (Dot 리뷰 `#7889471064`)
- **월드 경계 클램프 전 장애물 최초 접촉 시각 비교 반례**를 `resolveSlideCollision`에 이미 반영·검증했습니다(경계는 나중에, 장애물 접촉이 먼저면 그 접촉부터 슬라이딩 처리). 292/292 PASS에 해당 케이스 포함.
- **얇은 0.002m 벽 고속 관통 반례 반영**: 구 구현은 반경 0.05·dt 0.2에서 슬라이드가 `-10→9.948`(hit:true 여도 통과), 넉백이 `-4→8`(hit:false)이었습니다. 이제 `resolveSlideCollision`(from/dt 경로)과 `stepBodyImpulse`(r×0.5 초과 이동) 모두 **swept-circle CCD**(원·AABB/OBB 모서리 원호 정확 계산 + 아레나 경계, 장애물 동률 우선, 끝점 t=1 `>=`/`<=` 포함)로 최초 접촉에서 세웁니다. 기존 가속/감쇠/보정 이동 속도/반환 필드 계약은 유지합니다.
- **짧은 넉백 스침 반례 반영(Dot 리뷰 `#7889658658`)**: `r×0.5` 이하 이동도 시작점·끝점이 모두 바깥이면 중간 접촉을 놓치던 문제를, 짧은 경로에서도 swept-circle CCD 로 중간 접촉을 검사해 해결했습니다(장애물 `{0,0,r:.1}` · 바디 `{-0.04,.299,vx:.8,r:.2}` · dt .1 → `hit:true`, `(0.03949,0.30524)` 로 `resolveSlideCollision(from/dt)` 와 동일). 끝점이 접촉·관통(또는 t=1 접촉)인 경우는 기존 해석적 적분 + 끝점 정지·반발 해소 계약을 유지해 벽·원 반발 최종 위치(`표면+skin`)와 0.002m 벽 관통 차단이 그대로 통과합니다.
- 회귀 테스트: 얇은 벽 슬라이드·넉백 차단, 경계 t=1 끝점 접촉 4방향(경계 5×5 · r0.2 · ±4.8), 짧은 넉백 스침(원·AABB·반발·대조군 6건), 그리고 기존 278건 포함 총 **292/292 PASS**.
- Claude 원본·Dot V3의 CSR 4m 그리드·OBB·5노드 Verlet 망토·SoA 전리품 풀·`writeLootInstances`·`createCapeMesh`를 흡수했습니다.

### 실측·검증 (요약)
- 단위 292/292 PASS · 벤치(`qa/bench_darkchoco_physics_v46.js`): 액터 64 0.47ms/f · 넉백 64 0.04ms/f · 풀 256 0.025ms/f(sleep 2.4µs/f) · 망토 16 0.045ms/f · 콜라이더 600 그리드/브루트 21.6× 빠름.
- 통합 테스트(`qa/test_darkchoco_engine_v46.js`): 벽 슬라이딩 관입 0(`pen ≤ 1e-6`), 질량 넉백 이동거리 해골 > 영웅 > 정예 > 보스, 전리품 14개 기록, 망토 세그먼트 오차 < 0.01.
- 프리뷰 v4.6 실화면: 마을 자동 경로(분수·주막 벽·우물·모닥불 장애물) 511프레임 `hits 172 · corrected 172 · maxPen 0 · minSpeed 1.2` · 웨이포인트 4/4 · 전투 해골 넉백 `Δv 14 → 1.63m`(정예 2.5 → 0.65m, 보스 6.0 → 0.27m).

---

## 3. `darkchoco_pbr_v46.js` + `tex-v46/` — CC0 실사 PBR 12종 + 그래픽 표준

```
medieval-guild/src/dungeon/tex-v46/
├─ manifest.json            # 출처·저자·라이선스(Poly Haven/ambientCG CC0)·맵별 바이트·sha256_16
└─ <id>/<id>_{diff,nor,rough[,metal][,disp]}.webp   # 512×512 · 39맵 · 2,235,556 B (2.13MB)
```

| # | ID | 역할 | 출처 | 프리뷰 v4.6 적용 |
|---|---|---|---|---|
| 01 | `stone_slab_wet` | 젖은 고대 석판 | Poly Haven | 성소 대리석·지면 석판 레이어 |
| 02 | `rock_wall_broken` | 깨진 화강암 돌벽 | Poly Haven | stone/stoneDark·plaster 벽 |
| 03 | `cobble_moss_ruin` | 이끼 낀 석조 바닥 | Poly Haven | cobble 조약돌·지면 조약돌 레이어·투기장 바닥 |
| 04 | `ground_mud_gravel` | 진흙·자갈 흙길 | Poly Haven | 지면 S자 흙길 레이어 |
| 05 | `forest_floor_leaves` | 낙엽·이끼 숲바닥 | Poly Haven | 지면 이끼 레이어·수관(moss/oak) |
| 06 | `dark_rock_volcanic` | 어두운 화산 암반 | Poly Haven | stoneDeep·바위·외곽 암반 |
| 07 | `planks_old_oak` | 낡은 오크 판자 | Poly Haven | timber·pine·thatch |
| 08 | `bark_oak_rough` | 고목 나무껍질 | Poly Haven | bark 수간 |
| 09 | `roof_slate_medieval` | 겹슬레이트 지붕 | Poly Haven | roof |
| 10 | `metal_iron_rusty` | 녹슨 단조 철 | Poly Haven | iron(화로·등·문) |
| 11 | `metal_gold_hammered` | 두드린 청동·황금 | ambientCG | gold 장식·전리품 금화 |
| 12 | `leather_brown` | 가죽(천 대체) | Poly Haven | 천막(canvas) |

### 공개 API
| 함수 | 설명 |
|---|---|
| `loadPBRPack(THREE, opts)` | `{ baseUrl?｜urls? (packUrls 형식), loader?, anisotropy?, maxAnisotropy?, buildORM=true, ormIds?[], only?[] }` → `Promise<{ sets: { id: { id, meta, urls, textures:{diff,nor,rough,metal?,disp?,orm?} } }, loaded, failed, total }>`. `_diff`만 sRGB, 나머지 linear. **`ormIds`** 지정 시 그 재질만 ORM(DataTexture R=AO G=rough B=metal, 행 반전 flipY) 생성(메모리 절약). |
| `packUrls(baseUrl)` · `materialUrls(baseUrl, id)` | 경로 규격(`<base><id>/<id>_<kind>.webp`) |
| `applyPBRToMaterial(material, set, opts)` · `createPBRMaterial(THREE, set, opts)` | 기존 STD 패치 MeshStandardMaterial 호환. ORM 있으면 `aoMap=roughnessMap=metalnessMap=orm`, 없으면 `roughnessMap=rough`·`aoMapIntensity=0`(AO 중립). `metal`·ORM 없는 비금속은 `metalness=0`. |
| `ormFromPixels` · `packORMFromPixels(THREE, size, roughPx, metalPx, { flipY })` | ORM 픽셀 팩(순수) |
| `applyRimLight(THREE, material, { power 2.6~4.0, strength 0.5~0.9, color })` | 프레넬 림라이트 `onBeforeCompile` 주입(기존 체인·캐시 키 보존). **캐릭터·몬스터·동료 재질 전용**. 한 화면 1색(밤 필드 `0x9ab4e8`, 횃불/전투 `0xffb066`). 반환 `{ uniforms, set(opts) }` |
| `createBlobShadow(THREE, opts)` · `updateBlobShadow(mesh, height)` · `makeBlobShadowTexture` | 발밑 접지 그림자 1드로우콜(128px 방사형 그라디언트 · `PlaneGeometry` · `rotation.x=-π/2` · `y=+0.012~0.02` · `depthWrite:false`). 높이 h: `scale = 1 + h·0.4`, `opacity = max(0.15, base·(1 − h·0.5))` |
| `applyAntiTile(material, { mode:'rot3'｜'rot2'｜'off', strength, angle }, THREE?)` · `ANTITILE_GLSL` · `antiTileGLSL(mode, uvVar)` · `detectMapUvVar(THREE)` | `map_fragment`를 회전 3샘플(±0.2rad + 큰 스케일 해시 가중)로 교체. **r147 `vUv` / r151+ `vMapUv` 자동 판별**(THREE 전달 시 `ShaderChunk.map_fragment` 기준). 바닥·바위 등 큰 면 전용, 방향성 판자·벽돌은 끄기 |
| `PBR_MATERIALS · PBR_MATERIAL_IDS · PBR_PACK_TOTALS · RIM_DEFAULTS · BLOB_DEFAULTS · ANTITILE_DEFAULTS` | 동결 규격 |

### 그래픽 기준(v4.5 자료집에서 채택)
- 배경 값 10~45%·채도 낮게, 캐릭터 상단 하이라이트로 시선 유도, 한 화면 림 색 1종. 발밑 블롭 + 그림자 맵 1장으로 접지감.
- 안티타일링은 프리뷰 지면 셰이더에서 4레이어(흙길·석판·이끼 조약돌·낙엽) 각각 3회전 샘플로 구현(가중치 0인 레이어는 `if` 분기로 샘플 스킵).

---

## 4. v4.6 통합 레이어(프리뷰) 구조 — `downloads/dark-salt-3d-engine-v46.html`

- 빌드: `work/ds-v46/engine-src/build.py` (three r147 + OrbitControls + GLTFExporter/Loader + v4.5 앱 + `49_v46.js` + 모듈 3종 ESM→전역 주입 + tex-v46 39 data URL + 내장 GLB).
- `49_v46.js`(`window.__V46INT`)가 boot에서 `V4.v46` API를 노출:
  - `status()` · `setPBR(on)` · `setVFX(on)` · `setAura(element)` · `setWeaponFlame(preset)` · `setCape(on)`
  - `villageDemo(seconds)` — 마을 장애물 월드(`VILLAGE_WORLD`)에서 물리 V3 슬라이딩+Verlet 망토 결정론 시뮬레이션
  - `combatDemo({ impulse, steps, loot, lootSec })` — 몬스터 질량 넉백+전리품 바운스
  - `placeHero(x,z,yaw)` · `lootBurst(n)` · `stepPhysics(sec)` · `reset()`
- 렌더 훅: `boot()`에서 `V46INT.init(ctx)` → `applyPose()` 끝에서 `present(state)`(오라·무기 불꽃·블롭·망토·넉백 위치) → `tick()`에서 `update(dt, state)`(VFX 시간·물리·망토) → `setMode()`에서 `onMode(mode)`(림 색·가시성).
- 마을 PBR 교체: 재질 이름(`wetCobble_cobble`, `ancientStone_stone`, `pineWood_timber`, `moss_oakLeaf`, `linen_tent`, …) → §3 표의 12종 매핑. 코드 23개 재질에 적용, 12종 전부 사용(지면 셰이더 4레이어 포함). 교체된 절차 텍스처 세트 4종은 GPU 메모리 절약을 위해 dispose(setPBR(false) 시 재업로드).
- 촬영: `work/ds-v46/cap46.py` · 헤드리스 SwiftShader 한계로 `--disable-gpu-watchdog` 사용. `?texcap=512`(절차 텍스처 상한) 옵션 제공. `V4.capture(1920,1080,{noBloom:true})` — 실기기 해당 없음.
- 테스트실: `medieval-guild/sandbox/index.html`(three r169 vendor · 모듈 3종 ESM 직접 import · 본편 무수정) — 탭 01 실사 PBR 12종 타일 바닥·조명·벽 슬라이딩·Verlet 망토·조이스틱/키보드, 탭 02 무기 엣지 화염 4프리셋·오라 5종·질량별 넉백 4더미·전리품 바운스, 상단 초경량 FPS/frame time/draw calls/tris/DPR HUD(4Hz). `?tier=mobile`·DPR 상한 1.5·WebGL 컨텍스트 손실/복구 안전 처리. QA `qa/smoke_sandbox_v46.py`(데스크톱 1440×900 + iPhone 390×844 터치) ALL PASS · 콘솔 에러 0.

---

## 5. 본편 `dungeon3d.js` 연동 규격 (다음 단계 — 마을 v4.5 PR 정리 후)

현행 본편은 가변 `dt` 루프와 구형 `Physics`(physics3d.js)를 쓰고 있습니다. 충돌 없이 아래 순서로 연결합니다.

### 5-1. 임포트
```js
import * as VFX46 from './dungeon/darkchoco_vfx_v46.js';
import * as PH46  from './dungeon/darkchoco_physics_v46.js';
import * as PBR46 from './dungeon/darkchoco_pbr_v46.js';
```
(`medieval-guild/src/main.js`는 three importmap + ESM이므로 그대로 동작. 텍스처 기본 경로는 `new URL('./tex-v46/', import.meta.url).href`.)

### 5-2. 초기화 순서 (부팅 1회)
1. `await PBR46.loadPBRPack(THREE, { baseUrl: new URL('./tex-v46/', import.meta.url).href, maxAnisotropy: renderer.capabilities.getMaxAnisotropy(), anisotropy: MOBILE ? 4 : 8 })` → 마을·건물 재질에 `applyPBRToMaterial(mat, set, { color: 틴트, envMapIntensity })`, 큰 바닥은 `applyAntiTile(mat, { mode: MOBILE ? 'rot2' : 'rot3', strength: 0.85, angle: 0.2 }, THREE)`.
2. `PH46.buildStaticGrid(world)` — 마을·던전 콜라이더: 건물 `aabbs:[{x,z,hx,hz,rot?}]`, 분수·우물·기둥 `obstacles:[{x,z,r}]`, `bounds:{x,z}`. 벽·건물 배치가 바뀌면 **새 world 객체**로 다시 빌드.
3. 화염 핸들 생성 후 앵커에 `group` 부착(횃불 관 `torch`·화로 `brazier`·모닥불 `campfire`·무기 `weapon`). 오라 핸들은 캐릭터 `root`에 부착(`target:'character'`).
4. 림라이트: 캐릭터·몬스터·동료 재질에만 `applyRimLight(THREE, mat, { power: 3.2, strength: 0.65, color })`(공유 materialSet 1회).
5. 블롭: 캐릭터·몬스터·동료 루트마다 `createBlobShadow`.
6. 망토: `createCapeVerlet(anchor, { segLen: 0.25, widthRoot: 0.36, widthTip: 0.6 })` + `createCapeMesh(THREE, cape, mat)` — **월드 좌표**이므로 씬 루트에 추가. 돌진/이동 시 앵커=캐릭터 위치+뒤(−Z 로컬) 오프셋, `motion = { vx, vz, windX, windZ, rightX, rightZ }`.
7. 전리품: `createDropPool(64)` + `InstancedMesh`(금화 12~14각, `frustumCulled=false`).

### 5-3. 프레임 루프 어댑터 (가변 dt ↔ 고정 타임스텝)
- **중요**: 쿨다운·시련 180초·히트스탑은 `performance.now()` 실경과 기준을 유지해야 합니다. 물리만 고정 타임스텝으로 돌립니다.
```js
const runner = PH46.createFixedStepRunner();           // STEP 1/60 · MAX_FRAME 0.05 · MAX_STEPS 3
function frame(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);   // 기존 가변 dt (표시·쿨다운은 기존 변수 그대로)
  runner.advance(rawDt, (sdt) => {
    playerPhys = PH46.stepCharacterMotion(playerPhys, { dirX, dirZ, speed }, sdt);
    playerPhys = PH46.resolveSlideCollision(playerPhys, world, { dt: sdt });
    PH46.stepCapeVerlet(cape, sdt, anchor, motion);
    PH46.stepBodyImpulse(monster.body, sdt, world, { restitution: 0.32 });
    dropPool.step(sdt);
  });
  PH46.interpolateCharacterState(prevPhys, playerPhys, runner.alpha, visOut);   // 렌더 보간(할당 없음)
  // 쿨다운 등 로직 타이머는 rawDt(실경과)로, 히트스탑은 stepHitstop 그대로 유지
}
```
- 적중 이벤트: `monster.body = PH46.applyImpulse(body, dirX, dirZ, power * 14, { mass: MASS_PRESETS[monster.mass] })`, 전리품 `pool.spawn(x, 0.95, z, vx, vy, vz)`.
- 렌더: `dropPool.writeInstances(lootMesh, 0.14)`; VFX는 `handle.update(t)`(결정론 `state.t`), 점광 flicker 권장식; 블롭 `updateBlobShadow(blob, height)`; 오라/무기 불꽃 가시성·위치 갱신.
- **모바일 예산**: DPR 상한 1.5 · 활성 텍스처 ≤30(필요 시 `ormIds`로 ORM 은 금속만) · 드로우콜 추가는 화염·오라 핸들당 1~2 · 블룸은 하프 해상도 · 그림자 맵 1장 유지.

### 5-4. 금지/주의
- `resolveSlideCollision`·`buildStaticGrid`의 `world`는 **정적 불변** — 수정하지 말고 새 객체로.
- 모듈은 THREE를 인자로만 받습니다(전역 THREE import 금지). 상태 객체는 입력 불변·새 객체 반환(fail-closed).
- `applyAntiTile`은 방향성 판자·벽돌에는 끄기(바닥·바위만).
- 망토·전리품은 월드 좌표 → 부모 트랜스폼 있는 그룹 아래 넣지 않기.
- **네이티브 고속 충돌 상태**: 정적 장애물·아레나 경계에 대한 고속 관통은 v4.6.1 swept-circle CCD 로 해결되었습니다(슬라이드 from/dt 경로 · 넉백 r×0.5 초과 이동 · 짧은 경로 스침 중간 접촉 · 얇은 0.002m 벽 dt 0.2 반례 차단 · 경계 t=1 끝점 4방향). 다만 **동적 액터(움직이는 적/투사체)에 대한 swept 판정 API 는 아직 없습니다** — `resolveSlideCollision` 은 액터 간 충돌을 다루지 않으며(별도 호출자 관심사), 높이 Y·관통 스킬·곡선 탄도도 범위 밖입니다. 본편 연결 시 투사체는 호출자에서 액터-액터 swept 판정을 별도로 두시길 권합니다.

---

## 6. 검증 기록
| 항목 | 결과 |
|---|---|
| `node --experimental-detect-module medieval-guild/qa/test_darkchoco_vfx_v46.js` | **545/545 PASS** |
| `node --experimental-detect-module medieval-guild/qa/test_darkchoco_physics_v46.js` | **292/292 PASS** (CCD 회귀 12건 포함) |
| `node --experimental-detect-module medieval-guild/qa/test_darkchoco_pbr_v46.js` | **76/76 PASS** (tex-v46 39파일 바이트·sha256 실물 대조 · Dot PBR 회귀 3건 포함) |
| `node --experimental-detect-module medieval-guild/qa/test_darkchoco_engine_v46.js` | **27/27 PASS** (3모듈 합체·90프레임 결정론) |
| `python3 medieval-guild/qa/lint_modules.py` | ✅ OK — 모듈 98개 |
| `bash medieval-guild/qa/isolation_check.sh origin/main` | ✅ 격리 OK |
| `python3 medieval-guild/qa/smoke_sandbox_v46.py` | **ALL PASS** 데스크톱+모바일 · 콘솔/페이지 에러 0 · 컨텍스트 손실 안전 처리 |
| v4.6 프리뷰 스모크/캡처 | 콘솔 에러 0 · HDR probe NaN/Inf/neg 0 · 실화면 2컷 1920×1080 |

## 7. 미검증 · 남은 것
- 본편 `dungeon3d.js` 연결(§5) 미수행 — 마을 v4.5 PR과 파일 충돌을 피하려고 본 PR은 독립 모듈·문서·테스트실·프리뷰만 담았습니다.
- 물리 고속 충돌: 정적 콜라이더·아레나 경계의 swept-circle CCD 는 반영·단위 검증 완료. **동적 액터/투사체 swept 판정 API 와 높이(Y)·곡선 탄도는 v4.6 범위 밖(미구현)** — 본편 연결 후 별도 보완이 필요합니다. 실제 기기에서 CCD 경로의 FPS 는 미측정(벤치 Node 기준 액터 64 0.47ms/f).
- PBR 회귀: 모의 로더 단위 검증(상속 키 fail-closed 3건 포함 76/76). 실제 GPU 렌더·브라우저 스모크(`smoke_sandbox_v46.py` 등)는 이 패치에서 재실행하지 않았습니다(런타임 변경은 재질 ID 조회·중복 제거뿐). Node 단위 전체(545+292+76+27=940)는 재실행 PASS.
- iPhone Safari 실기기 프레임·터치 체감은 미검증(헤드리스 390×844 터치 에뮬레이션까지 확인).
- 헤드리스 SwiftShader에서 1920×1080 다중 캡처는 소프트웨어 래스터라이저 메모리 한계로 간헐 컨텍스트 손실이 있어, 캡처 스크립트는 `--disable-gpu-watchdog`·컷마다 새 페이지·`{ noBloom:true }`·`?texcap=512` 옵션을 사용합니다(실기기 GPU 해당 없음).
