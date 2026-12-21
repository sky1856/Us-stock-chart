# 블록엔진 규격 v49

> 상태: **초안 (닷 검수 대기, 머지 금지)**
> 기준 구현: 공용 모듈 코어 PR #438 `common_module_core_v49.js`,
> 블록 조립 엔진 PR #442 `block_assembly_engine_v49.js`
> 다크초코 엔진 통합 규격은 초코 답변 대기 중이며, 확정 전까지 이 문서는
> Muse 모듈 사이의 규격으로만 쓴다. 미확정 항목은 §11에 모았다.

## 1. 목적

반복되는 작업·코드를 블록으로 만들어, 새 기능을 블록 조립으로 개발한다.

- 같은 검증·장부·멱등 코드를 모듈마다 복제하지 않는다.
- 블록은 입력 포트 → 출력 포트의 순수 함수로 정의한다.
- 보상(은화·영수증)의 원자성·중복 방지는 엔진 한곳에서 처리한다.
- 나중에 다크초코 엔진에 통합할 수 있게, 본편(`index.html`,
  `dungeon3d.js`, `town_v45.js`)과 분리된 순수 ES module로 유지한다.

## 2. 계층

| 계층 | 파일 | 역할 |
|---|---|---|
| 공용 코어 | `medieval-guild/src/rpg/common_module_core_v49.js` | 스냅샷·검증·은화·장부·카탈로그·RNG·주차·정본·예산·저장 용량 |
| 블록 엔진 | `medieval-guild/src/rpg/block_assembly_engine_v49.js` | 블록 정의·레지스트리·조립 계획·실행·기본 블록 7종 |
| 기능 모듈 | `medieval-guild/src/rpg/<기능>_v49.js` | 코어를 import하거나 블록을 조립해 기능 구현 |
| QA | `medieval-guild/qa/test_<기능>_v49.js` | 독립 Node QA, 본편 없이 실행 가능 |

규칙:

- 순수 ES module, 상대 import만 사용한다.
- DOM, `Math.random()`, 네트워크, 저장소에 직접 접근하지 않는다.
- 숫자는 통합·실기기 검증 전까지 테스트 가설이다.
- 검증 수준은 `VERIFICATION_LEVELS`로 구분한다:
  모듈 QA 통과 ≠ 본편 통합 ≠ 실기기 확인.

## 3. 네이밍·버전

- 파일: `<기능>_v49.js`, QA는 `test_<기능>_v49.js`.
- 블록 id·포트 이름: `^[a-z][a-z0-9_]*$`, `constructor`/`prototype`/
  `__proto__` 금지.
- 블록 `labelKo`는 한글 라벨 필수, 숫자만인 라벨 금지.
- 블록 `version`은 1~999 정수. 포트·효과가 바뀌면 버전을 올린다.
- 엔진 버전 문자열: `block-engine-v49` (`ENGINE_VERSION`).

## 4. 블록 정의

```js
defineBlock(
  {
    id: 'silver_reward',          // 블록 id
    labelKo: '은화 보상',          // 한글 라벨
    version: 1,                   // 선택, 기본 1
    effect: 'reward',             // pure | reward | state | query
    inputs: { amount: 'silver', event_id: 'string' },
    outputs: { paid: 'silver' },  // 출력 1개 이상 필수
    dependsOn: [],                // 선택, 다른 블록 id 목록
  },
  (inputs, ctx) => ({ ok: true, outputs: { paid: inputs.amount } }),
);
```

- 정의 실패는 `{ ok: false, reason: 'block-shape' }`로 반환한다. throw 금지.
- `run(inputs, ctx)`의 `inputs`와 `ctx`(`{ silver, receiptIds }`)는
  동결된 복사본이다. 원본 상태를 직접 바꾸지 않는다.
- `run` 반환은 `{ ok: true, outputs, effect? }` 또는
  `{ ok: false, reason }`이다.

### 4.1 포트 타입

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
| `silver` | 0 이상 유한수 (소수 잔액 허용, §7) |
| `receipt` | `prefix:segment` 형식 영수증 키 |
| `record` | `prefix:segment` 형식 정본 기록 키 |

### 4.2 효과 종류

| effect | 의미 |
|---|---|
| `pure` | 부수효과 없는 계산 |
| `query` | 조회·검사만, 지급 없음 |
| `reward` | 은화·영수증 효과를 반환할 수 있음 |
| `state` | 상태 전이 계획 반환 (저장은 호출 측 원자 반영) |

## 5. 레지스트리

```js
const reg = createRegistry([blockA, blockB]);        // 중복·순환 거부
const reg2 = createBuiltinRegistry([myBlock]);       // 기본 블록 + 내 블록
```

- 블록 1~1,000개. 중복 id는 `duplicate-block`.
- `dependsOn` 대상이 없으면 `unknown-dependency`,
  순환이면 `dependency-cycle`.
- 레지스트리는 의존성 위상 순서(`order`)를 함께 제공한다.

## 6. 조립과 실행

```js
const plan = planAssembly(registry, [
  { step: 'check', block: 'catalog_check',
    bind: { items: '$input.items' } },
  { step: 'pay', block: 'silver_reward',
    bind: { amount: { value: 120 }, event_id: '$input.event_id' } },
]);
const result = runAssembly(registry, plan, input, { silver, receiptIds });
```

- 단계는 1~256개, `step` 이름은 중복 금지.
- 바인딩 소스는 세 가지뿐이다:
  1. `'$input.키'` — 실행 입력
  2. `'이전단계.포트'` — 앞 단계 출력 (타입 일치 검사, `any`는 양방향 허용)
  3. `{ value: 상수 }` — 계획 시점에 타입 검사
- 모든 입력 포트는 바인딩 필수(`unbound-input`),
  선언에 없는 포트 바인딩은 `unknown-input`.
- 실행 결과 성공: `{ ok: true, outputs, trace, silver, receiptIds, atomicSave }`.
  호출 측은 `silver + receiptIds`를 **한 번의 저장으로 원자 반영**하고,
  저장 성공 전에는 확정으로 표시하지 않는다.
- 어느 단계든 실패하면 원래 `silver`·`receiptIds`를 그대로 반환한다
  (부분 지급 없음). `trace`에 실패 전까지의 단계가 남는다.
- `describeAssembly(registry, plan)`은 조립을 한글 줄 목록으로 설명한다.

## 7. 보상·장부 규약 (엔진 담당)

블록은 효과를 선언만 하고, 실제 계산은 엔진이 코어 API로 처리한다.

```js
effect: {
  silverDelta: 120,
  receipt: { prefix: 'block_reward:', parts: [eventId] },
}
```

- 영수증 키는 `receiptKey(prefix, ...parts)`로 **내부 생성**한다.
  외부 `receiptId` 주입은 거부한다.
- 같은 영수증이 이미 있으면 중복으로 처리해 **지급 0**,
  재접속·재전송·새 회차에서도 한 번만 지급한다.
- 장부 상한은 1,000건(`LEDGER_CAP`). 중복 확인을 용량 검사보다 먼저 해,
  장부가 가득 차도 기존 영수증 재전송은 중복으로 끝난다.
  새 영수증을 넣을 수 없으면 `save-capacity`로 실패하고 지급하지 않는다.
- 공유 장부에서는 타 시스템 영수증을 무시하되, 자기 prefix의
  위조·형식 오류·중복은 fail-closed로 거부한다.
- 은화는 센트 정수 연산으로 정확히 보존한다. 기존 소수 잔액을
  거부하지 않으며, 센트 미만·음수·비유한 값은 거부한다.
  화면 표시는 정수 내림(`silverDisplay`)만 쓴다.
- 조회·미리보기 블록은 지급하지 않는다. 지급은 정본 기록이 있을 때만 한다.
  예: 보스 보상은 `boss_defeat:blood_lord` 기록이 필요하고,
  모듈이 기록을 스스로 만들지 않는다 (`grantsRecord: null` 원칙).

## 8. 입력 안전 규약 (코어 담당)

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

## 9. 기본 블록 7종

| 블록 id | 라벨 | 입력 → 출력 |
|---|---|---|
| `silver_reward` | 은화 보상 | `amount:silver, event_id:string` → `paid:silver` |
| `catalog_check` | 카탈로그 검사 | `items:array` → `count:integer` |
| `seed_pick` | 시드 선택 | `items:array, seed:string` → `picked:any` |
| `kst_week` | 한국 주차 | `epoch_ms:integer` → `week:string` |
| `boss_record` | 보스 격파 기록 | `act:string` → `record:record` |
| `mobile_budget` | 모바일 예산 검사 | `mobile, desktop:object, fields:array` → `checked:integer` |
| `save_capacity` | 저장 용량 검사 | `receipt_ids:array` → `ledger_count:integer` |

새 기능은 먼저 이 블록들의 조립으로 표현해 보고,
표현이 안 될 때만 새 블록을 추가한다.

## 10. QA 계약

- 블록·모듈마다 독립 Node QA 파일을 둔다. 본편 없이 실행되어야 한다.
- 최소 반례: 중복 실행·재접속 지급 0, 위조 영수증·기록,
  외부 `receiptId` 주입, 장부 999/1,000 경계, 던지는 getter 미실행,
  sparse 배열, 프로토타입 키, 거대 수치·비유한 수, 타입 불일치 바인딩,
  단계 실패 시 원자 롤백.
- QA 통과는 모듈 수준 검증일 뿐이다. 본편 통합·실기기 확인과
  구분해 보고한다.

## 11. 미확정 (초코·닷 답변 대기)

다크초코 엔진 통합 전에 확정할 항목이다. 확정 전까지 임의로 바꾸지 않는다.

1. 모듈 형식과 레지스트리·매니페스트 등록 방식
2. 파일 위치·네이밍·버전 규칙의 엔진 측 기준
3. `init/update/dispose` 생명주기 연결 방식
4. 블록 간 직접 import vs 이벤트 버스·의존성 주입
5. fail-closed 오류 규약의 엔진 측 형식
6. QA 계약의 엔진 측 요구 수준
7. 기존 모듈 이관 방식 (한 번에 교체 vs 새 모듈부터 단계적 이관)

## 12. 새 블록 체크리스트

1. 기존 기본 블록 조립으로 되는지 먼저 확인한다.
2. 포트 타입·effect·의존성을 선언하고 `defineBlock`으로 정의한다.
3. 보상은 effect 선언만 하고, 장부·멱등 코어를 복제하지 않는다.
4. 입력은 스냅샷 후 검증하고, 실패는 `{ ok: false, reason }`로 반환한다.
5. QA 파일에 §10 반례를 포함해 통과시킨다.
6. PR은 신규 파일만, 본편 무수정, 머지는 닷 승인 후에만 한다.
