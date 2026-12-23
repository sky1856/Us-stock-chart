# 블록엔진 규격 v49

> 상태: **초안 (닷 검수 대기, 머지 금지)**
> 기준 구현: 공용 모듈 코어 PR #438 `common_module_core_v49.js`,
> 블록 조립 엔진 PR #442 `block_assembly_engine_v49.js`,
> 블록공장 제너레이터 PR #449 `block_factory_generator_v49.js`
> CHOCO 규격 7항목은 확정 반영됐다(§3). 이 문서는 **현재 동작**과
> **목표 규격**을 분리해 적는다. 현재 동작에 없는 것을 있는 것처럼
> 쓰지 않으며, 모듈 QA 통과 ≠ 본편 통합 ≠ 실기기 확인이다.

## 1. 목적

반복되는 작업·코드를 블록으로 만들어, 새 기능을 블록 조립으로 개발한다.

- 같은 검증·장부·멱등 코드를 모듈마다 복제하지 않는다.
- 블록은 입력 포트 → 출력 포트의 순수 함수로 정의한다.
- 보상(은화·영수증)의 원자성·중복 방지는 공용 경로 한곳에서 처리한다.
- 본편(`index.html`, `dungeon3d.js`, `town_v45.js`)과 분리된
  순수 ES module로 유지한다.

## 2. 계층

| 계층 | 파일 | 역할 |
|---|---|---|
| 공용 코어 | `medieval-guild/src/rpg/common_module_core_v49.js` | 스냅샷·검증·은화 정본·장부·원자 커밋·카탈로그·RNG·주차·정본·예산·저장 용량·생명주기 |
| 블록 엔진 | `medieval-guild/src/rpg/block_assembly_engine_v49.js` | 블록 정의·레지스트리·조립 계획·실행·기본 블록 7종 |
| 블록공장 | `medieval-guild/src/rpg/block_factory_generator_v49.js` | 설계도 → 규격 모듈+QA 생성 (카탈로그·보상·조립 템플릿) |
| 기능 모듈 | `medieval-guild/src/rpg/<기능>_v49.js` | 코어를 import하거나 블록을 조립해 기능 구현 |
| QA | `medieval-guild/qa/test_<기능>_v49.js` | 독립 Node QA, 본편 없이 실행 가능 |
| ESM 선언 | `medieval-guild/src/rpg/package.json`, `medieval-guild/qa/package.json` | 각각 `{"type": "module"}`만 선언. Node 20에서 `.js` ESM 실행의 전제 (§3.1) |

## 3. CHOCO 규격 7항목 (확정)

1. **순수 ES module**: 상대 import만 사용하고 DOM, `Math.random()`,
   네트워크, 저장소에 직접 접근하지 않는다.
2. **메타 선언**: 모든 블록·모듈은 `MODULE_ID`/`MODULE_VERSION` 또는
   `BLOCK_META = Object.freeze({ id, version, deps, kind })`를 선언한다.
   `deps`도 freeze한다.
3. **위치 유지**: `medieval-guild/src/rpg/*_v49.js`,
   QA는 `medieval-guild/qa/test_*_v49.js`.
4. **pure vs lifecycle 구분**: `kind: 'pure'`는 상태 없는 순수 함수,
   `kind: 'lifecycle'`만 `init/update/dispose`를 가지며 셋 다 멱등이다.
   init 재호출·dispose 재호출은 no-op 성공, init 전·dispose 후
   update는 fail-closed, dispose 후 자원 누수는 0이어야 한다.
5. **직접 import 금지**: 블록 간 직접 import 대신
   `common_module_core_v49` import 또는 deps 주입만 쓴다.
   조립 엔진이 필요한 곳(블록공장, 찍힌 조립 모듈)은 deps로 주입받고,
   deps가 없으면 `deps-missing`으로 fail-closed 한다.
6. **fail-closed 오류 규약**: 실패는 throw 없이
   `{ ok: false, reason }`으로 반환한다. 대체 지급·조용한 무변화 금지.
7. **블록당 Node QA**: 블록·모듈마다 독립 QA를 두고, dispose 누수 0,
   결정론(같은 입력 = 같은 결과), 저장 예산(직렬화 100,000자·장부
   1,000건), 모바일 예산(전 축 데스크톱 이하)을 검증한다.

### 3.1 Node 20 실행 규약 (ESM 선언)

- 기준 런타임은 **Node 20+**다. `.js` 파일의 ESM 판정을 Node의
  syntax detection(Node 22+ 기본 동작)에 기대지 않는다. Node 20에서는
  `package.json`의 `"type": "module"` 선언이 없으면 `import`/`export`가
  있는 `.js`가 CommonJS로 해석돼 실행이 실패한다.
- 선언은 **범위 한정 2파일**로만 둔다:
  `medieval-guild/src/rpg/package.json`과
  `medieval-guild/qa/package.json`, 내용은 각각 `{"type": "module"}`뿐이다.
  진입 QA(`qa/`)와 import 대상 모듈(`src/rpg/`)은 각자 가장 가까운
  `package.json`으로 판정되므로 두 파일이 모두 필요하다.
- **repo 루트나 `medieval-guild/package.json`은 만들지 않는다.** 그 범위는
  `medieval-guild/tools/` 아래 CommonJS 벤더 파일(예: 다크초코 브리지 QA가
  `createRequire`로 읽는 `tools/darkchoco-v4/vendor/three.min.js`)까지
  ESM으로 바꿔 `require`를 깨뜨린다. 브라우저는 `package.json`을 읽지
  않으므로 본편(`<script type="module">`) 동작에는 영향이 없다.
- 실행법 (repo 루트에서):
  `node medieval-guild/qa/test_<기능>_v49.js`
  CLI 진입점은 확장자로 ESM이 확정되는
  `node medieval-guild/tools/dark_muse_runner_v49.mjs ...`를 그대로 쓴다.
- 생성물: 블록공장·자동화가 찍는 모듈+QA는 repo 내
  `src/rpg/`·`qa/` 경로에 놓이는 전제라 위 2파일의 적용을 받는다.
  repo 밖 새 트리에 쓰는 standalone 러너는 같은 범위 한정
  `package.json` 2파일을 생성물에 동봉한다. QA 하네스가 temp 트리에
  생성물을 복사해 실행할 때도 이 2파일을 함께 복사한다.
- 이 규약이 보장하는 범위는 `src/rpg/`와 `qa/`뿐이다.
  `src/dungeon/` 등 그 밖의 `.js`를 Node로 직접 실행하는 경로는
  별도 결정 전까지 보장하지 않는다.

적용 순서: **신규 블록부터** 이 규격을 적용하고, 기존 모듈은 통합
시점에 일괄 이관한다. 기존 모듈을 한 번에 갈아엎지 않는다.

## 4. 현재 동작 vs 목표 규격

| 항목 | 현재 동작 (#438/#442/#449) | 목표 규격 (통합 시) |
|---|---|---|
| 모듈 형식 | 순수 ES module, BLOCK_META 선언, 범위 한정 `package.json` 2파일로 Node 20 실행 (§3.1) | 다크초코 엔진 레지스트리·매니페스트 등록 |
| 생명주기 | 코어 `createLifecycleBlock`, 엔진·조립 템플릿 래퍼 | 엔진 init/update/dispose 연결, 실기기 프레임 검증 |
| 의존성 | 코어 import 또는 deps 주입 | 엔진 이벤트 버스와의 경계 확정 |
| 은화 장부 | 정수 단위·십진 문자열 정본, 원자 커밋 계획 | 본편 저장소에 실제 한 번 커밋, 재접속 복원 검증 |
| 보상 | 공용 `planSilverLedgerCommit` 한 경로, 중복 paid 0 | 본편 보상 지급 경로 이관 |
| QA | 블록당 Node QA, 반례·경계·계약 테스트 | 통합 QA·실기기 QA 별도 통과 |
| 기존 모듈 | 미이관 (본편 무수정) | 통합 시 일괄 이관, 저장 데이터 호환 검증 |

미검증: 본편 통합, 실제 저장소 커밋, 실기기(iPhone Safari 포함),
밸런스 수치. 숫자는 통합·실기기 검증 전까지 테스트 가설이다.
검증 수준은 `VERIFICATION_LEVELS`로 구분한다.

## 5. 네이밍·버전

- 파일: `<기능>_v49.js`, QA는 `test_<기능>_v49.js`.
- 블록 id·포트 이름: `^[a-z][a-z0-9_]*$`, `constructor`/`prototype`/
  `__proto__` 금지. 블록 id는 2자 이상(`isId`).
- 블록 `labelKo`는 한글 라벨 필수, 숫자만인 라벨 금지.
- 블록 `version`은 1~999 정수. 포트·효과가 바뀌면 버전을 올린다.
- 엔진 버전 문자열: `block-engine-v49` (`ENGINE_VERSION`).
- 실행 환경 선언(`package.json`) 추가처럼 포트·효과·생성물 계약이
  바뀌지 않는 수정은 모듈 `version`과 엔진 버전 문자열을 올리지 않는다.
  생성물 파일 구성이 바뀌는 수정은 해당 모듈의 패치 버전을 올린다.

## 6. 블록 정의

```js
defineBlock(
  {
    id: 'silver_reward',          // 블록 id
    labelKo: '은화 보상',          // 한글 라벨
    version: 1,                   // 선택, 기본 1
    kind: 'pure',                 // pure | lifecycle (기본 pure)
    effect: 'reward',             // pure | reward | state | query
    inputs: { amount: 'silver', event_id: 'string' },
    outputs: { paid: 'silver' },  // 출력 1개 이상 필수
    dependsOn: [],                // 선택, 다른 블록 id 목록
  },
  (inputs, ctx) => ({ ok: true, outputs: { paid: inputs.amount } }),
);
```

- 정의 실패는 `{ ok: false, reason: 'block-shape' }`로 반환한다.
- 블록에는 `meta`(freeze된 BLOCK_META)가 붙는다.
- `run(inputs, ctx)`의 `inputs`와
  `ctx`(`{ silver, silverUnits, silverText, receiptIds }`)는 동결된
  복사본이다. 원본 상태를 직접 바꾸지 않는다.
- `run` 반환은 `{ ok: true, outputs, effect? }` 또는
  `{ ok: false, reason }`이다.

### 6.1 포트 타입

| 타입 | 허용 값 |
|---|---|
| `any` | 스냅샷 가능한 plain data |
| `string` | 10,000자 이하 문자열 |
| `label_ko` | 한글 포함 라벨, 200자 이하 |
| `number` | 유한수 |
| `integer` | 안전 정수 |
| `boolean` | 불리언 |
| `array` | 스냅샷 가능한 배열 (sparse·접근자 거부) |
| `object` | plain object |
| `silver` | Number(왕복 가능 범위) 또는 십진 문자열 정본 (§8) |
| `receipt` | `prefix:segment` 형식 영수증 키 |
| `record` | `prefix:segment` 형식 정본 기록 키 |

### 6.2 효과 종류

| effect | 의미 |
|---|---|
| `pure` | 부수효과 없는 계산. 상태변경 effect 반환 금지 |
| `query` | 조회·검사만. 상태변경 effect 반환 금지 |
| `reward` | 은화·영수증 효과를 반환할 수 있음 |
| `state` | 상태 전이 계획 반환 (저장은 호출 측 원자 반영) |

조회 블록이 `silverDelta` 등 상태변경 effect를 반환하면 엔진이
`effect-not-allowed`로 거부하고 잔액·장부는 원래 값 그대로다.

## 7. 레지스트리·조립·실행

```js
const reg = createRegistry([blockA, blockB]);        // 중복·순환 거부
const reg2 = createBuiltinRegistry([myBlock]);       // 기본 블록 + 내 블록
const plan = planAssembly(registry, [
  { step: 'check', block: 'catalog_check',
    bind: { items: '$input.items' } },
  { step: 'pay', block: 'silver_reward',
    bind: { amount: { value: 120 }, event_id: '$input.event_id' } },
]);
const result = runAssembly(registry, plan, input,
  { silverText: '287.20896', receiptIds });
```

- 블록 1~1,000개, 중복 id는 `duplicate-block`,
  없는 의존성은 `unknown-dependency`, 순환은 `dependency-cycle`.
- 단계는 1~256개, `step` 이름은 중복 금지.
- 바인딩 소스는 세 가지뿐이다: `'$input.키'`, `'이전단계.포트'`
  (타입 일치 검사, `any`는 양방향 허용), `{ value: 상수 }`.
- 모든 입력 포트는 바인딩 필수(`unbound-input`),
  선언에 없는 포트 바인딩은 `unknown-input`.
- 어느 단계든 실패하면 원래 잔액·영수증을 그대로 반환한다
  (부분 지급 없음). `trace`에 실패 전까지의 단계가 남는다.
- 성공 결과: `{ ok, outputs, trace, silver, silverUnits, silverText,
  silverDisplay, receiptIds, commit, contract, atomicSave }`.
- `describeAssembly(registry, plan)`은 조립을 한글 줄 목록으로 설명한다.
- 생명주기 래퍼 `createAssemblyLifecycle(deps)`는 init에서 레지스트리를
  만들고 update에서 조립을 실행하며 dispose 누수 0을 보장한다.

## 8. 은화 장부 정본·원자 커밋 (DOT 지적 반영)

- **정본은 정수 단위 `silverUnits`**(1은화 = 10^8 단위, 최대 소수
  8자리, 예: `287.20896` = `28720896000` 단위)와 그 **십진 문자열
  `silverText`**다. 상한은 `SILVER_MAX_UNITS = 9007199254740991` 단위
  (`90071992.54740991`)까지 왕복이 정확하다.
- **Number 은화는 정본이 아니다.** ±1 단위를 Number로 구분할 수 없는
  구간에서는 레거시 Number 입력을 fail-closed로 거부한다.
  반례: Number `9007199254740991`을 은화로 저장·복원하면 `...990`으로
  깨지고, `90071992.5474099 + 0.00000001`은 성공인데 잔액이 그대로인
  것처럼 보인다. 정본 입력으로는 +1단위가 정확히 반영되고, 상한
  초과는 잔액 불변 실패(`save-capacity`)로 끝난다.
- 화면 표시는 정수 내림(`silverDisplay`)으로 분리한다.
- 증감은 `deltaUnits`(정수 단위) 또는 센트 단위로 떨어지는 레거시
  `deltaSilver`만 허용한다. 센트 미만 레거시 증감은 거부한다.
- **은화 변경은 승인된 effect + 거래ID가 필수다.** 거래ID 없는
  `silverDelta` effect는 `transaction-id-required`로 거부한다.
  영수증 키는 `receiptKey(prefix, ...parts)`로 내부 생성하고 외부
  `receiptId` 주입은 거부한다.
- **원자 커밋 계약** (`COMMIT_CONTRACT`): 잔액과 영수증은 실제 저장
  한 번으로 함께 커밋한다. 저장 실패 시 옛 상태가 정본이며 확정으로
  표시하지 않고, 재접속 후 같은 거래ID로 재시도하면 같은 커밋이
  다시 계획된다. 저장 성공 후 재시도는 중복으로 판정해 지급 0,
  잔액·장부 불변이다. 이 계약은 저장 실패 → 재접속 → 재시도
  순서로 QA에서 검증한다.
- 장부 상한은 1,000건(`LEDGER_CAP`). 중복 확인을 용량 검사보다 먼저 해,
  장부가 가득 차도 기존 영수증 재전송은 중복으로 끝난다.
- 공유 장부에서는 타 시스템 영수증을 무시하되, 자기 prefix의
  위조·형식 오류·중복은 fail-closed로 거부한다.
- 중복 거래의 실제 지급은 0이며 엔진이 `paid`/`paid_units`를 0으로
  확정한다. 요청액은 `requested` 포트로 따로 노출한다.
- 조회·미리보기 블록은 지급하지 않는다. 지급은 정본 기록이 있을 때만
  하며 모듈이 기록을 스스로 만들지 않는다 (`grantsRecord: null` 원칙).

## 9. 블록공장 템플릿 계약

- 설계도 1건 → 규격 모듈 + 독립 QA 2파일. 배치 찍기는
  all-or-nothing, 파일 쓰기는 호출 측 몫이다.
- **보상 규격을 템플릿별로 복제하지 않는다.** 보상 템플릿은 자체
  은화 연산 없이 공용 `planSilverLedgerCommit` 한 경로만 쓴다.
  공용 경로를 고친 뒤 카탈로그·보상·조립 템플릿에 같은 잔액·재시도
  계약 테스트를 적용한다:
  - 카탈로그 조회: `287.20896` 잔액 불변, `paid: 0`, 반복 조회 결정론,
    상태변경 입력 거부.
  - 보상: `287.20896` 정본 보존, 중복 `paid: 0`, 저장 실패 재시도
    동일 커밋, 저장 후 재시도 중복.
  - 조립: `287.20896` 잔액 수용(옛 런타임의 `wallet-shape` 거부 반례),
    중복 시 `paid: 0`(옛 `paid: 10` 반례), 같은 재시도 계약.
- 조립 템플릿은 엔진을 직접 import하지 않고 deps로 주입받으며
  생명주기 래퍼(`createAssembly`)를 제공한다.
- 찍힌 QA는 BLOCK_META, 잔액·재시도 계약, getter 미실행, 저장·모바일
  예산을 검증하고, 공장 QA가 찍힌 QA 파일을 실제로 실행한다.

## 10. 입력 안전 규약 (코어 담당)

모든 외부 입력은 먼저 `snapshotData()`로 복사한 뒤 검증한다.

- descriptor만 읽으므로 던지는 getter를 실행하지 않는다.
- sparse 배열, 접근자, 순환, 클래스 인스턴스, symbol 키,
  비유한 수, 과대 입력은 fail-closed로 거부한다.
- 기본 상한: 깊이 6, 배열 1,000, 키 256, 문자열 10,000자.
- 저장 규격: 직렬화 100,000자(`SAVE_MAX_CHARS`), 장부 1,000건.
  성공 계획을 반환하기 전에 저장 가능 여부를 선검사한다.
- RNG는 함수 또는 own data `next()`만 허용하고, 무효 RNG에서는
  대체 지급을 하지 않는다. 결정론이 필요하면 시드 선택
  (`pickBySeed`)·회전(`rotationIndex`)을 쓴다.
- 직업 정본은 `warrior/mage/rogue/ranger`. `archer`는 명시 허용 시에만
  `ranger`로 정규화하고, `paladin`은 미래 직업으로 거부한다.
- 보스 정본: 1막 `blood_lord`(별칭 `azgorath`), 2막
  `fallen_archbishop`, 3막 `abyss_avatar`.
- 모바일 예산은 모든 축에서 데스크톱 이하여야 한다.
- ISO 주차는 실제 존재하는 주만 허용한다(예: `2025-W53` 거부).
  KST 주차는 서버 epoch ms에서 생성한다.

## 11. 기본 블록 7종

| 블록 id | 라벨 | 입력 → 출력 |
|---|---|---|
| `silver_reward` | 은화 보상 | `amount:silver, event_id:string` → `paid/requested:silver, paid_units/requested_units:integer` |
| `catalog_check` | 카탈로그 검사 | `items:array` → `count:integer` |
| `seed_pick` | 시드 선택 | `items:array, seed:string` → `picked:any` |
| `kst_week` | 한국 주차 | `epoch_ms:integer` → `week:string` |
| `boss_record` | 보스 격파 기록 | `act:string` → `record:record` |
| `mobile_budget` | 모바일 예산 검사 | `mobile, desktop:object, fields:array` → `checked:integer` |
| `save_capacity` | 저장 용량 검사 | `receipt_ids:array` → `ledger_count:integer` |

새 기능은 먼저 이 블록들의 조립으로 표현해 보고,
표현이 안 될 때만 새 블록을 추가한다.

## 12. QA 계약

- 블록·모듈마다 독립 Node QA 파일을 둔다. 본편 없이 실행되어야 한다.
- QA 실행은 Node 20+에서 repo 루트 기준
  `node medieval-guild/qa/test_<기능>_v49.js` 한 줄로 끝나야 하며,
  `--experimental-detect-module` 같은 플래그나 syntax detection에
  기대는 실행법은 규격이 아니다 (§3.1).
- 최소 반례: 중복 실행·재접속 지급 0, 저장 실패 → 재접속 → 재시도
  동일 커밋, 위조 영수증·기록, 외부 `receiptId` 주입, 거래ID 없는
  은화 변경, 조회 블록 상태변경, 장부 999/1,000 경계, 은화 정본
  경계(`9007199254740991`·`90071992.5474099` 반례), 던지는 getter
  미실행, sparse 배열, 프로토타입 키, 거대 수치·비유한 수, 타입
  불일치 바인딩, 단계 실패 시 원자 롤백, dispose 누수 0, 결정론,
  저장·모바일 예산.
- QA 통과는 모듈 수준 검증일 뿐이다. 본편 통합·실기기 확인과
  구분해 보고한다.

## 13. 새 블록 체크리스트

1. 기존 기본 블록 조립으로 되는지 먼저 확인한다.
2. `BLOCK_META`(id·version·deps·kind)와 포트 타입·effect·의존성을
   선언하고 `defineBlock`으로 정의한다.
3. 블록 간 직접 import 대신 코어 import 또는 deps 주입을 쓴다.
4. 보상은 effect 선언만 하고, 장부·멱등 코어를 복제하지 않는다.
   은화 변경에는 거래ID를 붙인다.
5. 입력은 스냅샷 후 검증하고, 실패는 `{ ok: false, reason }`로 반환한다.
6. QA 파일에 §12 반례를 포함해 Node 20 실행법(§3.1)으로 통과시킨다.
   새 디렉터리에 `.js` ESM을 만들면 범위 한정 `package.json` 필요 여부를
   먼저 확인한다.
7. PR은 신규 파일만, 본편 무수정, 머지는 닷 승인 후에만 한다.
