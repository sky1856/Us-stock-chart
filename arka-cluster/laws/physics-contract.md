# 《아르카 성단》 물리 어댑터 계약 — `arka-cluster/laws/physics-contract.md`

> 물리엔진 1단계(2027-01-01) · 적용 범위: **`arka-cluster/` 전용** · 격리 원칙 유지
> (`medieval-guild/` · `ai-quant/` · `hq/` · `tools/` 무수정 · 정적 import 없음)

## 0. 경계 — 누가 무엇을 소유하는가

| 레이어 | 소유 | 내용 | 이 저장소에서의 구현 |
| --- | --- | --- | --- |
| **표현 · 비강체 물리** | CHOCO (`arka-cluster/physics/`) | 케플러 타원 궤도 · 성단 시간 배속 · 성진 관성 패럴랙스 · 항로 중력 우물 펄스 · Verlet 실크 베일 · 임계 감쇠 콕핏 서스펜션 · 각성 기동 의식 시퀀스 · 신의 버튼 5종 상태 | `physics/orbital-engine.js`, `physics/cloth-suspension.js`, `physics/whisper-engine.js` |
| **강체 동역학 (충돌 · 임펄스 · 관절)** | **MUSE** `rigid_body_physics_v1` **v1.1.0** (Draft PR `#1030`) | 강체 위치·속도·각속도·쿼터니언, 구/박스 관성 텐서, 중력·감쇠, 서브스텝(≤1/120), 순차 임펄스 솔버(반발·Coulomb 마찰·위치 보정), 수면/각성 | **미구현 · 의도적 비복제.** 이 계약의 어댑터로 후일에 장착 |
| **거대 기체 운동학 · 발 접지 IK** | **ASTRA** P0 (공통 브리프 `#1027` · 거대 이족 기체 `#1028` · 월드 스트리밍 `#1029`) | 2-본 해석적 다리 IK, 지지발 고정, 지형 경사/계단 대응, 상체 가동 한도, 격납고 스케일 연결 | 미구현 — 계약만 명시 (§2) |
| **에셋 파이프라인** | **CHOCO** `DarkEngine GLB Refiner v4` · `거대 기체 모션 리타게터` (병렬 작업 중) | `armor_*` / `cloth_*` 분리, `pin_weights`, `*_rig_manifest.json`, `material_id.png`, Mixamo 리타게팅 메타(`left/right_foot_grounded`, 착지 침하) | Refiner 산출물 소비 규격만 명시 (§3) |

원칙:
1. **강체 충돌/임펄스 솔버를 `arka-cluster/` 안에 다시 만들지 않는다.** MUSE PR이 올라오면 이 문서의 어댑터 표면만 구현해 꽂는다.
2. `arka-cluster/` 는 `medieval-guild/modules/**` 를 **정적 import 하지 않는다.** 필요 시 런타임 동적 로드(어댑터)만 허용.
3. 좌표계 경계: 성도(星圖) 3D 씬의 단위는 **cluster unit(cu)** 이며 미터가 아니다. 기체 강체·IK·베일은 기체 로컬 **미터(m)·킬로그램(kg)·초(s)** 공간에서만 계산하고, 씬 좌표로 변환하지 않는다.

---

## 1. MUSE `rigid_body_physics_v1` v1.1.0 (#1030) 어댑터 계약

### 1.1 실측 모듈 표면 (PR `#1030` diff 기준)

```
MODULE_ID = 'rigid_body_physics_v1'
VERSION   = '1.1.0'
BLOCK_META = { id, version, kind: 'pure', deps: [] }
LIMITS = {
  maxBodies: 256, maxContacts: 1024, maxPairs: 8192, maxJoints: 256,
  maxDt: 0.05, maxSubstepDt: 1/120,
  maxPosition: 1e6, maxVelocity: 1e4, maxAngularVelocity: 1e3,
  maxMass: 1e6, minMass: 1e-3, maxExtent: 1e3, maxPenetration: 10,
  sleepLinearSpeed: 0.05, sleepAngularSpeed: 0.05, sleepTime: 0.5,
  restitutionVelocityThreshold: 1.0, positionSlop: 0.001, positionPercent: 0.8
}
createBody(spec)  // { id, shape, position, mass, velocity?, orientation?, angularVelocity?,
                  //   restitution?, friction?, linearDamping?, angularDamping?, sleeping? }
                  // shape: { kind:'plane', normal, offset } | { kind:'sphere'|'box', radius|halfExtents }
createWorld(input)        // body spec 배열 또는 full body 배열 → { tick, bodies, digest, verified, applied }
stepWorld(state, input)   // input: { dt, expectedTick?, contacts: [{ a, b, normal, penetration, point? }], ... }
checkState(state)         // 무결성 재검증 (위조·replay 거부)
```

모듈은 **순수 로직**이며 렌더를 모른다. 결과는 `stepWorld` 반환의 transform(위치·쿼터니언)뿐이다.

### 1.2 아르카 쪽 어댑터 표면 (구현 대상 · 아직 미배선)

```js
// window.ARKA_RIGID_BRIDGE — MUSE 모듈이 머지되면 아래 표면만 구현한다.
{
  version: '0.1.0',
  contract: 'arka-cluster/laws/physics-contract.md#1',
  async load(moduleUrl) {},                 // 동적 import — 정적 의존 금지. BLOCK_META 검증 필수
  init(hostCtx) {},                         // hostCtx: { onContact, onSleep, onError }
  addMachine({ id, massKg, shape, pose }) {},// 단위: m · kg · s · 쿼터니언 [x,y,z,w]
  step(simDt) {},                            // simDt ≤ 0.05 (LIMITS.maxDt) · 내부 서브스텝 ≤ 1/120
  removeMachine(id) {}, dispose() {}
}
```

호스트 규약:

| 항목 | 규약 |
| --- | --- |
| 시간 입력 | `simDt = clamp(rawDt, 0, 0.05) × timeScale` 을 **그대로 넘기지 않는다.** `timeScale ∈ {0,1,5,30}` 에서 `⏸(0)` 은 `step` 자체를 호출하지 않고, `5×/30×` 는 **같은 `simDt(≤0.05)` 로 프레임당 최대 4회 반복 호출**(누적 상한 0.2 s)한다. `stepWorld` 한 번의 `dt` 는 항상 `≤ 0.05`. |
| 좌표 | 기체 로컬 미터 공간만. 성도 씬(cu)과 변환 계층을 두지 않는다. |
| 접촉 이벤트 | `stepWorld` 가 돌려준 접촉(또는 입력 접촉)을 `hostCtx.onContact({a,b,normal,penetration,point})` 로 올린다. 접촉은 **표현 레이어에만** 반영한다 (§1.3). |
| 실패 처리 | 모듈 반환 `{ok:false,error}` · `verified:false` · `applied:false` 는 절대 성공으로 취급하지 않는다. 실패 시 기존 표현 상태 유지, 콘솔 error 0 규칙을 위해 조용히 비활성화. |
| 상태 무결성 | `checkState(state)` 로 매 프레임 검증된 state 만 다음 틱에 전달. `expectedTick` 로 replay 거부. |
| 메모리 | `dispose()` 시 body/state 참조 해제. 기체 1대당 body 수 ≤ 32, 접촉 ≤ 64 를 상한(예산). |

### 1.3 접촉 → 표현 훅 (CHOCO 측 소비)

| 접촉/이벤트 | arka 표현 반응 | 연결 지점 |
| --- | --- | --- |
| 발(사바톤) ↔ 지면 착지, 수직 임펄스 > `1.0` m/s | 콕핏 서스펜션 스프링에 임펄스(`+4.8 m/s` 기준, §2.3) · 실크 베일 하강 돌풍 `veil.addVelocity()` | `ARKA_CLOTH` 각성/미리보기 인스턴스 |
| 해치 패널 ↔ 기체 몸체 접촉 | 해치 개폐 상태 `hatch` 잠금(0..1) · 각성 시퀀스 `③ 공명 광배 점등` 트리거 | `ARKA_CLOTH.getAwaken()` |
| 베일 ↔ 몸체/지면 접촉 | 베일 국소 감쇠/고정 마스크(`pin_weights`) | `Refiner v4` 마스크 (§3) |
| `sleeping` 전환 | 실크 베일 바람 진폭 감소(정지 시 미풍만) | 각성 `hold` 단계 |

---

## 2. ASTRA P0 — 거대 기체 발 접지 IK (`#1027` · `#1028` · `#1029`) 계약

### 2.1 입력/출력 (기체 로컬 미터 공간)

```jsonc
// FootIKAdapter.solve(input) → output
input: {
  "dt": 0.0167,                       // ≤ 0.05
  "mechHeightM": 19.0,                // 1차 기준: 〈황금의 그림자〉 19.0m · 〈백은의 새벽〉 18.5m
  "pelvis": { "pos": [0, 8.6, 0], "quat": [0, 0, 0, 1] },
  "footTargets": {
    "left":  { "posWorld": [0.9, 0.0, 0.1], "grounded": true,  "heelLock": true },
    "right": { "posWorld": [-0.9, 0.0, 0.1], "grounded": true, "heelLock": true }
  },
  "terrain": { "heightAt": "(x,z) → y", "normalAt": "(x,z) → [nx,ny,nz]" },
  "jointLimits": { "hipDeg": [−25, 115], "kneeDeg": [0, 130], "ankleDeg": [−35, 35] },
  "suspension": { "sinkM": 0.136, "phase": "landing|idle", "zeta": 1.0, "omega": 12.5 }
}
output: {
  "left":  { "footGrounded": true, "solePenetrationM": 0.0, "ankleAngleDeg": 14.2 },
  "right": { "footGrounded": true, "solePenetrationM": 0.0, "ankleAngleDeg": 14.2 },
  "pelvisOffsetM": [0, -0.136, 0],
  "kneeFlexDeg": { "left": 28.0, "right": 28.0 }
}
```

불변식 (수용 기준):
- 지지발(`grounded:true`)의 접지점 이동 오프셋 = **0 m** (평지 · 경사 13.5% · 단높이 32cm 계단 — `#1028` 시험 기준과 동일).
- 하이힐 사바톤은 지면을 뚫거나 뜨지 않는다(`solePenetrationM = 0`, 힐 각도 고정).
- 착지 순간 0.08초 침하 동안 발은 지면 고정, **무릎·발목이 침하를 흡수**한다(골반만 하강).

### 2.2 리타게터 · 각성 시퀀스와 공유하는 타이밍 상수 (`ARKA_CLOTH.TUNING`)

| 상수 | 값 | 의미 |
| --- | --- | --- |
| `MECH_HEIGHT_M` | `19.0` | 기준 기체 전고 |
| `HUMAN_PILOT_M` / `HUMAN_BRIDE_M` | `1.78` / `1.65` | 탑승 2인 실측 스케일(약 10.7 : 1 · 11.5 : 1) |
| 기립 속도 | `0.48~0.55×` (리타게터 기준) · 각성 시퀀스 기립 2.6 s | 거대 질량 보정 |
| `SPRING_OMEGA` / `SPRING_ZETA` | `12.5 rad/s` / `1.00` | 임계 감쇠 — 최대 침하 시점 `1/ω = 0.080 s` |
| `LANDING_IMPULSE` | `4.8 m/s` | 착지 임펄스 → 최대 침하 **0.136 m @ 0.078–0.080 s**, 오버슈트 0 |
| 각성 시퀀스 | `hatch 0–0.9s` → `pilot 0.9–1.9s` → `bride 1.9–2.9s` → `halo 2.9–3.9s` → `rise 3.9–6.5s` → `hold` | `ARKA_CLOTH.TUNING.SEQ` |

### 2.3 `#1029` 월드 스트리밍 · 격납고 연결

- `#1029` 의 성단 → 행성 → 도시 → 격납고 단계 스트리밍에서 격납고 씬은 **1.78m 조종사 · 1.65m 별의 신부 · 19m 기체** 스케일을 그대로 쓴다.
- 아르카 성도(`arka-cluster/`)는 별도 독립 씬이며 `medieval-guild/` 스트리밍 코드를 import 하지 않는다. 두 씬은 **데이터 계약(스케일 상수·ID)** 만 공유한다.
- 각성 오버레이의 2D 도해는 실제 비율 `1:19` 로 기사·신부를 그리고 라벨에 명시한다(과장 없음. 서스펜션 침하만 실측 cm 표기).

---

## 3. CHOCO `DarkEngine GLB Refiner v4` · 모션 리타게터 연동

### 3.1 Refiner v4 산출물 소비 규격 (병렬 작업 중 · 미머지)

| 산출물 | 소비처 | 용도 |
| --- | --- | --- |
| `armor_*` / `cloth_*` 메시 분리 | 기체 `.glb` | 도자기 장갑(강체) ↔ 실크 베일(천) 분리 |
| `pin_weights` (천 물리 고정 마스크) | `createVeil({ pinMask })` (확장 예정) | 상단 고정 행(어깨 걸쇠) 가중치. 현재 프로토타입은 최상단 1행 고정 |
| `*_rig_manifest.json` (관절 피벗 · **콕핏 해치 경첩**) | 각성 시퀀스 `hatch` 0..1 · IK 관절 축 | 해치 패널 슬라이드/힌지 회전 범위 |
| `material_id.png` — 5클래스 `porcelain · metal · rubber · silk · glow` | 런타임 셰이더(ASTRA) · 2D 도해 팔레트 | 실크=Verlet 천, 발광=공명 광배, 도자기=장갑 |
| 엣지 보존 초박형 메시 | 기체 렌더 | 19m 대형 실루엣 품질 |

### 3.2 리타게터 메타 → 표현 레이어

```jsonc
// 리타게터 산출 메타 (기체 모션 .json — 예시)
{ "clip": "walk|run|idle|action", "speedScale": 0.48, "strideM": 6.2,
  "landingSinkM": 0.136, "landingSinkSec": 0.08,
  "left_foot_grounded": true, "right_foot_grounded": false,
  "heelAnkleLockDeg": 14.0, "boardSequence": ["hatch_open","pilot_board","bride_board","halo_light","stand"] }
```

- `left/right_foot_grounded` 는 §2 FootIK 입력의 `grounded` 와 1:1.
- `landingSinkM` · `landingSinkSec` 는 `ARKA_CLOTH` 스프링 응답(0.136m @0.08s)과 **같은 값**을 쓴다. 리타게터 값이 바뀌면 `cloth-suspension.js` 의 `TUNING.SPRING_OMEGA`(=`1/landingSinkSec`)·`LANDING_IMPULSE` 를 함께 갱신한다.
- `boardSequence` 는 `ARKA_CLOTH.TUNING.SEQ` 의 key 순서와 동일(`hatch → pilot → bride → halo → rise → hold`).

---

## 4. 성도(星圖) 표현 레이어 자체 규약

### 4.1 시간의 호흡 · 배속

- `ARKA_ORBITAL.createTimeFlow()` · `TIME_SCALES = [0, 1, 5, 30]` · 실제 dt 는 `clamp(dt, 0, 0.05)`.
- `dtSim = dtClamped × scale` 이 **케플러 궤도 · 항로 광자 펄스(`uTime`) · 게이트 위상 맥박 · 성단 시계(신력 452년 · 일차, 1× = 0.5일/초)** 에 동시에 곱해진다.
- 하늘·별 반짝임(배경)은 실시간 기준 — 시간을 멈춰도 배경은 살아 있다. `⏸` 에서 궤도·펄스·시계·게이트 회전은 정지.

### 4.2 케플러 궤도 (dθ/dt = h / r²)

- 궤도 요소: 장반경 `a`(cu), 이심률 `e ∈ [0.055, 0.183]`, 근점 인수 `ω`, 방향 `dir ±1`.
- `n = 2π/T`, `μ = n²a³`, `p = a(1−e²)`, `h = dir·√(μp)`, `r(θ) = p/(1+e cos θ)`.
- 실시간 적분: `θ̇ = h / r(θ)²` RK2 미드포인트 · 서브스텝 `≤ min(0.03 s, 0.08 rad / |θ̇|)` · 최대 256 서브스텝.
- **게이트 위상 동기**: 모든 행성 · 기체 표식의 공전 주기는 게이트 맥박 `GATE_PULSE_PERIOD = 8 s` 의 정수배(공명 `k = T/8`)로 양자화. 항성 · 게이트 호흡은 같은 `gatePhase` 를 공유.
- 검증: `__arka.verifyKepler()` → 12 궤도 전수 `periodRelErr < 1e-7`, `arealFluxVar ≤ 1.23e-3`, `analyticMaxThetaErr ≤ 1e-6 rad`.

### 4.3 성진 관성 패럴랙스 · 항로 우물

- 관성: 카메라 `dθ · dpitch · ddist` 각속도를 임계 감쇠 스프링(`ω = 9 rad/s`)으로 지연 → 별 셰이더 `uInertia`(NDC, 최대 ±0.0055) × 층별 `uLayer ∈ [0.55, 1.32]`, 줌은 `uZoom`(점 크기 미세 스케일).
- 항로 우물 좌표: `D(x) = x − (well/k)(1 − e^{−kx})`, `k = 3.0`, 게이트 항로 `well = 0.55` → 펄스 속도 `1/D′`: 게이트 쪽 **2.22×** → 끝 **1.03×**. 외곽 순환 항로 `well = 0.18`.

### 4.4 실크 베일 · 서스펜션 (2D Canvas · WebGL 무간섭)

- Verlet 15×10 = 150 입자 · 제약 527(구조 275 · 전단 252) · 고정 스텝 `1/60 s` · 프레임당 최대 3 서브스텝 · 적분 dt 클램프 `0.05 s` · 시퀀스 dt 클램프 `0.10 s`.
- slack(가로 0.90 · 세로 0.975)으로 자중 주름 형성 · 프리웜 96스텝 후 표시.
- 스프링: `m x″ + c x′ + k x = 0`, `ω₀ = 12.5`, `ζ = c / 2√(km) = 1.00` 임계 감쇠 · 적분 서브스텝 `1/600 s`.
- WebGL 컨텍스트를 새로 만들지 않는다 → `ctxLost` 영향 0.

### 4.5 신의 버튼 5종 상태 계약 (`window.__arka`)

| 버튼 | 상태 | QA 접근자 |
| --- | --- | --- |
| ① 시간의 호흡 | `timeFlow.scale()/label()/cycleScale()` | `__arka.setTimeScale(i)` · `cycleTime()` · `physics().time` |
| ② 속삭임 | `state.whispers[]` (최대 30) · `ARKA_WHISPERS.create()` | `__arka.whisper(sysId?)` · `physics().whispers` |
| ③ 관측 | `state.observe { active, targetKey, cur }` · 드래그 자동 해제 | `__arka.toggleObserve()` · `physics().observe` |
| ④ 각성 | `awakenState` · `ARKA_CLOTH.getAwaken()` | `__arka.openAwaken(id)` · `closeAwaken()` · `replayAwaken()` |
| ⑤ 기록 | `state.chronicles[]` · `localStorage['arka.cluster.chronicles.v1']` (최대 30) | `__arka.sealChronicle()` · `openChronicles()` · `deleteChronicle(id)` |

---

## 5. 변경 이력

| 날짜 | 내용 |
| --- | --- |
| 2027-01-01 | 물리엔진 1단계 — 케플러 궤도 · 시간의 호흡 · 관성 패럴랙스 · 항로 우물 · Verlet 베일 · 임계 감쇠 서스펜션 · 신의 버튼 5종 · MUSE/ASTRA/Refiner 어댑터 계약 신설 |
