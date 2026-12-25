// act2_unified_adapter_v1.js
// GEMINI 2막 순수 모듈 6종을 단일 인터페이스로 묶는 deps 주입 어댑터 v1.1.
//
// 설계 계약:
//   - 정적 import 0. 호스트가 6개 네임스페이스를 deps로 주입한다
//     (ES 모듈 네임스페이스 객체를 그대로 넘겨도 된다).
//   - 단일 진입점: createAct2UnifiedAdapter(deps) -> { ok, errors, adapter }
//     adapter.call(op, payload) / adapter.listOps() / adapter.close() 만 공개한다.
//   - errors=0 계약: 모든 반환은 동결된 { ok, errors, data } 형태이며
//     ok===true <=> errors.length===0, ok===false <=> errors.length>=1 이고
//     실패 시 data는 항상 null이다(부분 결과 누출 금지).
//     모듈마다 다른 실패 형태({error} / {reason} / {errors[]})는 이 형태로 정규화한다.
//   - fail-closed: 알 수 없는 op/페이로드 키, 누락된 필수 인자, 오염 입력,
//     계약을 어긴 dep 반환(ok인데 errors 존재, 실패인데 사유 없음, throw 등)은
//     전부 ok:false 로 거부하고 dep를 호출하지 않거나 결과를 버린다.
//   - getter/sparse/Proxy 방어: deps·페이로드·dep 반환값은 전부
//     Object.getOwnPropertyDescriptor 의 데이터 값만 읽는 깊은 스냅샷으로 복사한다.
//     접근자(getter)는 실행하지 않고 거부하며, sparse/extra 배열, 순환, 숨은
//     (non-enumerable) 프로퍼티, 심볼 키, 금지 키, 비유한 수치, 함수/undefined
//     값(페이로드 최상위 선택 키 제외), 깊이/노드 수 상한 초과를 거부한다.
//     배열은 own `length` descriptor를 정확히 1회만 snapshot해 safe integer
//     0..5000인지 검사하고, 그 길이로만 bounded iteration 하며 각 인덱스도
//     own descriptor로만 읽는다. `value.length`/`value[i]` get은 하지 않으므로
//     Proxy get(length)이 호출마다 달라져도 상한을 우회할 수 없다. ownKeys 결과도
//     길이를 먼저 검사해 상한을 넘으면 항목을 순회하지 않고 거부한다.
//     dep에는 원본이 아닌 스냅샷 복사본만 전달되고, 반환 data도 스냅샷 동결본이다.
//   - 전체 try 경계: normalize/dispatch/createFsm/parse/factory/listOps/close는
//     revoked Proxy 등 어떤 입력·반환에서도 예외를 호출자에게 던지지 않고
//     failWith 형태(ok:false, errors>=1, data:null)로 반환한다.
//   - 생성 시점에 dep 함수 참조를 캡처하므로 이후 deps 객체를 바꿔도 구현이 교체되지 않는다.
//   - 동기 경계(#600 원칙): dep/FSM 메서드는 동기 결과만 허용한다. Promise/thenable
//     반환은 `then`을 호출하지 않고, then/constructor getter도 실행하지 않은 채
//     descriptor 검사만으로 거부한다. plain native Promise(constructor descriptor가
//     캡처된 intrinsic Promise인 경우)는 intrinsic Promise.prototype.then으로
//     rejected sink를 걸어 unhandled rejection을 막는다. subclass/proxy-wrapped/
//     constructor-accessor thenable은 getter·사용자 생성자 호출 없이는 sink할 수
//     없으므로 거부만 하며, 그 rejection 처리는 dep/호스트 책임이다.
//   - rollback 없음: dep는 순수 함수(identity 최소)여야 한다. 어댑터는 dep/FSM의
//     부수효과를 되돌리지 않는다. FSM 메서드가 호출된 뒤 throw/비동기/계약 위반으로
//     실패하면 내부 상태가 부분 변경됐을 수 있어 핸들을 quarantine(즉시 폐기)하고
//     errors에 handle-quarantined를 남긴다. 호스트는 권위 상태에서 FSM을 재생성해야
//     하며, 실제 게임 원장(ledger) commit은 ok:true일 때만 호스트가 원자적으로
//     별도 수행한다. 어댑터 자체는 원장을 commit하지 않는다.
//   - 몬스터 FSM은 상태 객체를 그대로 노출하지 않고 어댑터 인스턴스 namespace
//     (모듈 내 단조 adapterSeq + 인스턴스 토큰)와 단조 handleSeq로 만든 핸들로
//     감싼다. 다른 어댑터(재연결로 만든 새 인스턴스 포함)에 남의 핸들을 넘기면
//     unknown-handle로 거부되며 상대 핸들은 건드리지 않는다. 핸들은 재사용하지
//     않고 dispose/quarantine/close 후 사용은 거부한다. 동시 핸들 상한 64.
//     close()는 멱등이며 모든 핸들을 폐기하고 이후 call을 거부한다(listOps는
//     증거 확인용으로 closed 상태를 포함해 계속 응답한다).
//   - 결정성: 게임 데이터/판정에 난수를 쓰지 않는다. 인스턴스 토큰은 핸들
//     namespace 충돌·추측 방지용일 뿐 판정에 쓰이지 않는다. loot의 함수형
//     seed(RNG 콜백)와 createSeededRng 노출은 제외한다(시드 정수만 허용).
//   - #638 대시보드 증거 호환: 어댑터는 기준(criteria)을 만들지 않고 경계에서
//     측정된 증거 필드만 제공한다. 호스트가 남길 필드는 EVIDENCE_FIELDS이며,
//     어댑터가 직접 내보내는 부분집합은 listOps(moduleId/version/adapterSeq/
//     closed/evidenceFields/ops/maxFsmHandles)와 FSM 반환(handle/handleSeq/
//     archetypeId/disposed/adapterSeq), 그리고 모든 반환의 ok/errors이다.
//     호스트는 여기에 op, payloadKeys(키 이름만), depNamespace/depFunction,
//     asyncRejected, quarantined, closed, durationMs, source를 기록하고,
//     #638 증거 형태로는 runs/samples=호출 수, coverage=실행 op/ADAPTER_OPS로
//     매핑할 수 있다. 원본 페이로드/세이브 본문/체크섬 값/전체 핸들·토큰은
//     증거에 남기지 않는다(handleSeq+adapterSeq만). 증거는 기준을 움직이지
//     않으며 attested 판정은 대시보드/검수자 몫이다.
//   - 이 파일은 본편 배선이 아니다. 통합/실기기/밸런스는 미검증이다.

export const MODULE_ID = 'act2_unified_adapter_v1';
export const MODULE_VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  kind: 'pure',
  deps: Object.freeze([
    'act2_combat_damage_gemini',
    'act2_equipment_affix_gemini',
    'act2_loot_balance_gemini',
    'act2_monster_ai_fsm_gemini',
    'act2_quest_state_gemini',
    'act2_save_migration_gemini',
  ]),
});

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  device: 'not-verified',
});

// #638 증거로 남길 필드(호스트 기록분 포함). 원본 페이로드/체크섬/전체 핸들은 제외.
export const EVIDENCE_FIELDS = Object.freeze([
  'moduleId', 'version', 'adapterSeq', 'op', 'ok', 'errors',
  'payloadKeys', 'depNamespace', 'depFunction', 'asyncRejected',
  'handleSeq', 'archetypeId', 'disposed', 'quarantined', 'closed',
  'durationMs', 'source',
]);

// deps 계약: 네임스페이스 이름 -> 기대 MODULE_ID(있을 때만 대조)와 필수 함수 목록.
// 네임스페이스 안의 그 밖의 키(상수 등)는 읽지 않으므로 getter가 있어도 실행되지 않는다.
export const DEP_CONTRACT = Object.freeze({
  combat: Object.freeze({
    moduleId: 'act2_combat_damage_gemini',
    functions: Object.freeze(['calculateDamage', 'simulateCombatHits']),
  }),
  equipment: Object.freeze({
    moduleId: 'act2_equipment_affix_gemini',
    functions: Object.freeze(['rollEquipmentAffixes', 'calculateSetBonuses', 'calculateSalvageValue']),
  }),
  loot: Object.freeze({
    moduleId: 'act2_loot_balance_gemini',
    functions: Object.freeze(['expectedRarityShares', 'rollSingleKill', 'simulateAct2Loot', 'compareActProgression']),
  }),
  monster: Object.freeze({
    moduleId: 'act2_monster_ai_fsm_gemini',
    functions: Object.freeze(['createMonsterAiFsm']),
  }),
  quest: Object.freeze({
    moduleId: 'act2_quest_state_gemini',
    functions: Object.freeze([
      'createInitialQuestState', 'validateQuestState', 'transitionQuest',
      'claimQuestReward', 'getNpcDialogueKey',
    ]),
  }),
  save: Object.freeze({
    moduleId: 'act2_save_migration_gemini',
    functions: Object.freeze([
      'computeFnv1aChecksum', 'validateVoyageReceipt', 'validateSaveSchema',
      'migrateSaveV1ToV2', 'verifySaveChecksum',
    ]),
  }),
});

const MAX_DEPTH = 20;
const MAX_NODES = 20000;
const MAX_ARRAY_LENGTH = 5000;
const MAX_OBJECT_KEYS = 512;
const MAX_BOUNDARY_KEYS = 16;
const MAX_STRING_LENGTH = 16384;
const MAX_FSM_HANDLES = 64;
const MAX_PROTO_CHAIN = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ABSENT = Symbol('absent');

// 동기 경계용 intrinsic 캡처(모듈 로드 시점). 이후 전역이 바뀌어도 sink 경로는 고정된다.
const NativePromise = Promise;
const nativePromiseThen = Promise.prototype.then;
let nativeSpeciesGetter = null;
try {
  const speciesDesc = Object.getOwnPropertyDescriptor(NativePromise, Symbol.species);
  nativeSpeciesGetter = speciesDesc && typeof speciesDesc.get === 'function'
    ? speciesDesc.get : null;
} catch {
  nativeSpeciesGetter = null;
}
const sinkNoop = () => {};

// 모듈 수명 동안 재사용하지 않는 어댑터 인스턴스 순번(재연결 시 새 인스턴스와 구분).
let nextAdapterSeq = 1;

function succeed(data) {
  return Object.freeze({ ok: true, errors: Object.freeze([]), data });
}

function failWith(errors) {
  const list = Array.isArray(errors) ? errors : [errors];
  return Object.freeze({ ok: false, errors: Object.freeze([...list]), data: null });
}

// 호출자는 반드시 try 안에서 쓴다(revoked Proxy에서 Array.isArray/getPrototypeOf가 던진다).
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function readOwnData(obj, key) {
  // {present:false} | {present:true, accessor:true} | {present:true, value}
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { present: false };
  if (!('value' in desc)) return { present: true, accessor: true };
  return { present: true, value: desc.value };
}

// 프로토타입 체인을 descriptor만으로 bounded 탐색한다. getter는 실행하지 않는다.
// revoked Proxy/순환 체인은 던지거나 상한에서 멈추며 호출자가 fail-closed로 바꾼다.
function findDescriptor(obj, key) {
  let current = obj;
  for (let depth = 0; depth <= MAX_PROTO_CHAIN; depth += 1) {
    if (current === null) return { present: false };
    const desc = Object.getOwnPropertyDescriptor(current, key);
    if (desc) {
      if (!('value' in desc)) return { present: true, accessor: true };
      return { present: true, value: desc.value };
    }
    current = Object.getPrototypeOf(current);
  }
  throw new TypeError('proto-chain-too-deep');
}

// plain native Promise만 intrinsic then으로 sink한다. constructor/species가
// 캡처된 intrinsic과 다르면 사용자 getter/생성자를 부를 수 있어 sink하지 않는다.
function sinkNativePromise(raw) {
  try {
    if (!nativeSpeciesGetter) return;
    const speciesDesc = Object.getOwnPropertyDescriptor(NativePromise, Symbol.species);
    if (!speciesDesc || speciesDesc.get !== nativeSpeciesGetter) return;
    nativePromiseThen.call(raw, undefined, sinkNoop);
  } catch {
    // proxy-wrapped/가짜 native 등: then을 임의 호출하지 않고 거부 경로로 간다.
  }
}

// 동기 경계 검사. 반환: null(동기) | 'async-result-not-supported' | 'unreadable'.
// then/constructor getter와 then 자체를 호출하지 않는다(descriptor만 본다).
function checkAsync(raw) {
  if (raw === null || (typeof raw !== 'object' && typeof raw !== 'function')) return null;
  try {
    const ctor = findDescriptor(raw, 'constructor');
    if (ctor.present && !ctor.accessor && ctor.value === NativePromise) {
      // then이 덮어써진 native Promise의 rejection도 여기서 sink한다.
      sinkNativePromise(raw);
    }
    const thenDesc = findDescriptor(raw, 'then');
    if (thenDesc.present
      && (thenDesc.accessor || typeof thenDesc.value === 'function')) {
      return 'async-result-not-supported';
    }
    return null;
  } catch {
    return 'unreadable';
  }
}

// descriptor 전용 깊은 스냅샷. 성공 시 동결된 plain 복사본, 실패 시 사유 문자열.
// 어떤 getter도 실행하지 않으며, Proxy 트랩이 던지면 unreadable 로 거부한다.
function snapshotValue(value, path) {
  const state = { nodes: 0 };
  const seen = new Set();
  function walk(v, p, depth) {
    state.nodes += 1;
    if (state.nodes > MAX_NODES) return { ok: false, error: `${p}:too-many-nodes` };
    if (depth > MAX_DEPTH) return { ok: false, error: `${p}:too-deep` };
    if (v === null || typeof v === 'boolean') return { ok: true, value: v };
    if (typeof v === 'string') {
      if (v.length > MAX_STRING_LENGTH) return { ok: false, error: `${p}:string-too-long` };
      return { ok: true, value: v };
    }
    if (typeof v === 'number') {
      return Number.isFinite(v) ? { ok: true, value: v } : { ok: false, error: `${p}:non-finite` };
    }
    if (typeof v !== 'object') return { ok: false, error: `${p}:unsupported-type` };
    if (seen.has(v)) return { ok: false, error: `${p}:cycle` };
    seen.add(v);
    try {
      if (Array.isArray(v)) {
        // length descriptor 1회 snapshot. 이후 어떤 get(length)도 하지 않는다.
        const lengthDesc = Object.getOwnPropertyDescriptor(v, 'length');
        if (!lengthDesc || !('value' in lengthDesc) || lengthDesc.enumerable !== false) {
          return { ok: false, error: `${p}:array-length-invalid` };
        }
        const length = lengthDesc.value;
        if (!Number.isSafeInteger(length) || length < 0) {
          return { ok: false, error: `${p}:array-length-invalid` };
        }
        if (length > MAX_ARRAY_LENGTH) return { ok: false, error: `${p}:array-too-long` };
        if (Object.getOwnPropertySymbols(v).length > 0) {
          return { ok: false, error: `${p}:symbol-key` };
        }
        const names = Object.getOwnPropertyNames(v);
        // ownKeys 결과 길이를 먼저 본다. 상한 밖이면 항목을 순회하지 않는다.
        if (names.length !== length + 1) return { ok: false, error: `${p}:sparse-or-extra` };
        const nameSet = new Set(names);
        if (nameSet.size !== length + 1 || !nameSet.has('length')) {
          return { ok: false, error: `${p}:sparse-or-extra` };
        }
        for (let i = 0; i < length; i += 1) {
          if (!nameSet.has(String(i))) return { ok: false, error: `${p}:sparse-or-extra` };
        }
        const out = [];
        for (let i = 0; i < length; i += 1) {
          const desc = Object.getOwnPropertyDescriptor(v, String(i));
          if (!desc || !('value' in desc)) return { ok: false, error: `${p}[${i}]:accessor` };
          if (desc.enumerable !== true) return { ok: false, error: `${p}[${i}]:hidden-property` };
          const item = walk(desc.value, `${p}[${i}]`, depth + 1);
          if (!item.ok) return item;
          out.push(item.value);
        }
        return { ok: true, value: Object.freeze(out) };
      }
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) {
        // Promise/thenable/클래스 인스턴스 등: 비동기면 sink+명시 거부, 아니면 plain 아님.
        const asyncError = checkAsync(v);
        if (asyncError) return { ok: false, error: `${p}:${asyncError}` };
        return { ok: false, error: `${p}:not-plain-object` };
      }
      if (Object.getOwnPropertySymbols(v).length > 0) {
        return { ok: false, error: `${p}:symbol-key` };
      }
      const keys = Object.getOwnPropertyNames(v);
      if (keys.length > MAX_OBJECT_KEYS) return { ok: false, error: `${p}:too-many-keys` };
      const out = {};
      for (const key of keys) {
        if (FORBIDDEN_KEYS.has(key)) return { ok: false, error: `${p}.${key}:forbidden-key` };
        const desc = Object.getOwnPropertyDescriptor(v, key);
        if (!desc || !('value' in desc)) return { ok: false, error: `${p}.${key}:accessor` };
        if (desc.enumerable !== true) return { ok: false, error: `${p}.${key}:hidden-property` };
        const item = walk(desc.value, `${p}.${key}`, depth + 1);
        if (!item.ok) return item;
        out[key] = item.value;
      }
      return { ok: true, value: Object.freeze(out) };
    } finally {
      seen.delete(v);
    }
  }
  try {
    return walk(value, path, 0);
  } catch {
    return { ok: false, error: `${path}:unreadable` };
  }
}

// dep 반환({ok, ...} / {ok,error} / {ok,reason} / {ok,errors[]})을 단일 계약으로 정규화.
// 전체가 try 경계 안이다: revoked Proxy 반환도 예외가 아니라 failWith가 된다.
function normalizeDepResult(op, raw) {
  try {
    const asyncError = checkAsync(raw);
    if (asyncError === 'async-result-not-supported') {
      return failWith(`dep-contract:${op}:async-result-not-supported`);
    }
    if (asyncError) return failWith(`dep-contract:${op}:result-unreadable`);
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return failWith(`dep-contract:${op}:result-not-plain-object`);
    }
    const snap = snapshotValue(raw, 'result');
    if (!snap.ok) return failWith(`dep-contract:${op}:${snap.error}`);
    const r = snap.value;
    if (typeof r.ok !== 'boolean') return failWith(`dep-contract:${op}:result.ok-not-boolean`);

    const collected = [];
    if ('errors' in r) {
      if (!Array.isArray(r.errors)
        || r.errors.some((e) => typeof e !== 'string' || e.length === 0)) {
        return failWith(`dep-contract:${op}:result.errors-invalid`);
      }
      collected.push(...r.errors);
    }
    for (const field of ['error', 'reason']) {
      if (field in r) {
        if (typeof r[field] !== 'string' || r[field].length === 0) {
          return failWith(`dep-contract:${op}:result.${field}-invalid`);
        }
        collected.push(r[field]);
      }
    }

    if (r.ok) {
      if (collected.length > 0) return failWith(`dep-contract:${op}:ok-with-errors`);
      const data = {};
      for (const key of Object.keys(r)) {
        if (key === 'ok' || key === 'errors' || key === 'error' || key === 'reason') continue;
        data[key] = r[key];
      }
      return succeed(Object.freeze(data));
    }
    if (collected.length === 0) return failWith(`dep-contract:${op}:failure-without-errors`);
    const prefixed = [...new Set(collected.map((e) => `${op}:${e}`))];
    return failWith(prefixed);
  } catch {
    return failWith(`dep-contract:${op}:result-unreadable`);
  }
}

// op 표: args는 [이름, 필수여부], build는 스냅샷 값 맵 -> dep 인자 배열.
// kind: dep(일반) / checksum(문자열 반환) / fsm-* (핸들 관리)
const OPS = new Map([
  ['combat.calculateDamage', {
    dep: 'combat', fn: 'calculateDamage', kind: 'dep',
    args: [['input', true]], build: (v) => [v.input],
  }],
  ['combat.simulateCombatHits', {
    dep: 'combat', fn: 'simulateCombatHits', kind: 'dep',
    args: [['input', true], ['simOptions', true]], build: (v) => [v.input, v.simOptions],
  }],
  ['equipment.rollAffixes', {
    dep: 'equipment', fn: 'rollEquipmentAffixes', kind: 'dep',
    args: [['input', true]], build: (v) => [v.input],
  }],
  ['equipment.calculateSetBonuses', {
    dep: 'equipment', fn: 'calculateSetBonuses', kind: 'dep',
    args: [['items', true]], build: (v) => [v.items],
  }],
  ['equipment.calculateSalvageValue', {
    dep: 'equipment', fn: 'calculateSalvageValue', kind: 'dep',
    args: [['item', true]], build: (v) => [v.item],
  }],
  ['loot.expectedRarityShares', {
    dep: 'loot', fn: 'expectedRarityShares', kind: 'dep',
    args: [['weights', true]], build: (v) => [v.weights],
  }],
  ['loot.rollSingleKill', {
    dep: 'loot', fn: 'rollSingleKill', kind: 'dep',
    args: [['tier', true], ['seed', false], ['customTable', false]],
    build: (v) => [v.tier, v.seed === ABSENT ? undefined : v.seed,
      v.customTable === ABSENT ? undefined : v.customTable],
  }],
  ['loot.simulate', {
    dep: 'loot', fn: 'simulateAct2Loot', kind: 'dep',
    args: [['options', false]], build: (v) => [v.options === ABSENT ? {} : v.options],
  }],
  ['loot.compareProgression', {
    dep: 'loot', fn: 'compareActProgression', kind: 'dep',
    args: [], build: () => [],
  }],
  ['monster.createFsm', {
    dep: 'monster', fn: 'createMonsterAiFsm', kind: 'fsm-create',
    args: [['config', false]], build: (v) => [v.config === ABSENT ? {} : v.config],
  }],
  ['monster.step', {
    kind: 'fsm-step',
    args: [['handle', true], ['dt', true], ['ctx', false]],
  }],
  ['monster.getState', { kind: 'fsm-get-state', args: [['handle', true]] }],
  ['monster.isDead', { kind: 'fsm-is-dead', args: [['handle', true]] }],
  ['monster.getLastHpRatio', { kind: 'fsm-hp-ratio', args: [['handle', true]] }],
  ['monster.dispose', { kind: 'fsm-dispose', args: [['handle', true]] }],
  ['quest.createInitialState', {
    dep: 'quest', fn: 'createInitialQuestState', kind: 'dep',
    args: [['options', false]], build: (v) => [v.options === ABSENT ? {} : v.options],
  }],
  ['quest.validateState', {
    dep: 'quest', fn: 'validateQuestState', kind: 'dep',
    args: [['state', true]], build: (v) => [v.state],
  }],
  ['quest.transition', {
    dep: 'quest', fn: 'transitionQuest', kind: 'dep',
    args: [['state', true], ['action', true]], build: (v) => [v.state, v.action],
  }],
  ['quest.claimReward', {
    dep: 'quest', fn: 'claimQuestReward', kind: 'dep',
    args: [['state', true], ['questId', true]], build: (v) => [v.state, v.questId],
  }],
  ['quest.getNpcDialogueKey', {
    dep: 'quest', fn: 'getNpcDialogueKey', kind: 'dep',
    args: [['state', true], ['npcId', true]], build: (v) => [v.state, v.npcId],
  }],
  ['save.computeChecksum', {
    dep: 'save', fn: 'computeFnv1aChecksum', kind: 'checksum',
    args: [['payload', true]], build: (v) => [v.payload],
  }],
  ['save.validateVoyageReceipt', {
    dep: 'save', fn: 'validateVoyageReceipt', kind: 'dep',
    args: [['receipt', true], ['phase', false]],
    build: (v) => [v.receipt, v.phase === ABSENT ? undefined : v.phase],
  }],
  ['save.validateSchema', {
    dep: 'save', fn: 'validateSaveSchema', kind: 'dep',
    args: [['save', true]], build: (v) => [v.save],
  }],
  ['save.migrateV1ToV2', {
    dep: 'save', fn: 'migrateSaveV1ToV2', kind: 'dep',
    args: [['save', true]], build: (v) => [v.save],
  }],
  ['save.verifyChecksum', {
    dep: 'save', fn: 'verifySaveChecksum', kind: 'dep',
    args: [['save', true]], build: (v) => [v.save],
  }],
]);

export const ADAPTER_OPS = Object.freeze([...OPS.keys()]);

function validateDeps(rawDeps) {
  const errors = [];
  const captured = Object.create(null);
  try {
    const asyncError = checkAsync(rawDeps);
    if (asyncError) return { ok: false, errors: [`deps:${asyncError}`] };
    if (!isPlainObject(rawDeps)) {
      return { ok: false, errors: ['deps:must-be-plain-object'] };
    }
    if (Object.getOwnPropertySymbols(rawDeps).length > 0) {
      return { ok: false, errors: ['deps:hidden-or-symbol-key'] };
    }
    const names = Object.getOwnPropertyNames(rawDeps);
    if (names.length > MAX_BOUNDARY_KEYS) {
      return { ok: false, errors: ['deps:too-many-keys'] };
    }
    for (const key of names) {
      const desc = Object.getOwnPropertyDescriptor(rawDeps, key);
      if (!desc || desc.enumerable !== true) {
        return { ok: false, errors: ['deps:hidden-or-symbol-key'] };
      }
      if (!Object.prototype.hasOwnProperty.call(DEP_CONTRACT, key)) {
        errors.push(`deps.${key}:unknown-namespace`);
      }
    }
    for (const [nsName, contract] of Object.entries(DEP_CONTRACT)) {
      const nsRead = readOwnData(rawDeps, nsName);
      if (!nsRead.present) {
        errors.push(`deps.${nsName}:missing`);
        continue;
      }
      if (nsRead.accessor) {
        errors.push(`deps.${nsName}:accessor`);
        continue;
      }
      const ns = nsRead.value;
      const nsAsync = checkAsync(ns);
      if (nsAsync) {
        errors.push(`deps.${nsName}:${nsAsync}`);
        continue;
      }
      if (!isPlainObject(ns)) {
        errors.push(`deps.${nsName}:must-be-plain-object`);
        continue;
      }
      const idRead = readOwnData(ns, 'MODULE_ID');
      if (idRead.present) {
        if (idRead.accessor) errors.push(`deps.${nsName}.MODULE_ID:accessor`);
        else if (idRead.value !== contract.moduleId) {
          errors.push(`deps.${nsName}.MODULE_ID:mismatch`);
        }
      }
      const fns = Object.create(null);
      for (const fnName of contract.functions) {
        const fnRead = readOwnData(ns, fnName);
        if (!fnRead.present) errors.push(`deps.${nsName}.${fnName}:missing`);
        else if (fnRead.accessor) errors.push(`deps.${nsName}.${fnName}:accessor`);
        else if (typeof fnRead.value !== 'function') {
          errors.push(`deps.${nsName}.${fnName}:not-a-function`);
        } else fns[fnName] = fnRead.value;
      }
      captured[nsName] = fns;
    }
  } catch {
    return { ok: false, errors: ['deps:unreadable'] };
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, captured };
}

// 페이로드를 op 인자 스펙대로 검증·스냅샷한다. 실패하면 dep를 호출하지 않는다.
function parsePayload(op, spec, rawPayload) {
  const payload = rawPayload === undefined ? {} : rawPayload;
  try {
    const asyncError = checkAsync(payload);
    if (asyncError) return { ok: false, error: `payload:${asyncError}:${op}` };
    if (!isPlainObject(payload)) return { ok: false, error: `payload:must-be-plain-object:${op}` };
    if (Object.getOwnPropertySymbols(payload).length > 0) {
      return { ok: false, error: `payload:hidden-or-symbol-key:${op}` };
    }
    const names = Object.getOwnPropertyNames(payload);
    if (names.length > MAX_BOUNDARY_KEYS) {
      return { ok: false, error: `payload:too-many-keys:${op}` };
    }
    const allowed = new Set(spec.args.map(([name]) => name));
    for (const key of names) {
      const desc = Object.getOwnPropertyDescriptor(payload, key);
      if (!desc || desc.enumerable !== true) {
        return { ok: false, error: `payload:hidden-or-symbol-key:${op}` };
      }
      if (!allowed.has(key)) return { ok: false, error: `payload.${key}:unknown-key:${op}` };
    }
    const values = Object.create(null);
    for (const [name, required] of spec.args) {
      const read = readOwnData(payload, name);
      if (!read.present || read.value === undefined) {
        if (read.accessor) return { ok: false, error: `payload.${name}:accessor:${op}` };
        if (required) return { ok: false, error: `payload.${name}:missing:${op}` };
        values[name] = ABSENT;
        continue;
      }
      if (read.accessor) return { ok: false, error: `payload.${name}:accessor:${op}` };
      const snap = snapshotValue(read.value, `payload.${name}`);
      if (!snap.ok) return { ok: false, error: `${snap.error}:${op}` };
      values[name] = snap.value;
    }
    return { ok: true, values };
  } catch {
    return { ok: false, error: `payload:unreadable:${op}` };
  }
}

function makeInstanceToken(adapterSeq) {
  try {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      cryptoObj.getRandomValues(bytes);
      return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // 토큰을 못 만들면 단조 adapterSeq만으로 namespace를 구분한다.
  }
  return `s${adapterSeq}`;
}

export function createAct2UnifiedAdapter(rawDeps) {
  let checked;
  try {
    checked = validateDeps(rawDeps);
  } catch {
    checked = { ok: false, errors: ['deps:unreadable'] };
  }
  if (!checked.ok) {
    return Object.freeze({
      ok: false, errors: Object.freeze(checked.errors), adapter: null,
    });
  }
  if (!Number.isSafeInteger(nextAdapterSeq)) {
    return Object.freeze({
      ok: false, errors: Object.freeze(['adapter-seq-exhausted']), adapter: null,
    });
  }
  const adapterSeq = nextAdapterSeq;
  nextAdapterSeq += 1;
  const adapterInstanceId = `a${adapterSeq}.${makeInstanceToken(adapterSeq)}`;
  const deps = checked.captured;
  const handles = new Map();
  let nextHandleSeq = 1;
  let busy = false;
  let closed = false;

  function invoke(op, fn, args) {
    try {
      return { ok: true, value: fn(...args) };
    } catch {
      // dep 예외 메시지는 노출하지 않는다(내부 정보 누출 방지).
      return { ok: false, result: failWith(`dep-throw:${op}`) };
    }
  }

  function lookupHandle(op, values) {
    // 남의 어댑터 핸들은 이 Map에 없으므로 unknown-handle이며, 상대는 건드리지 않는다.
    if (typeof values.handle !== 'string' || !handles.has(values.handle)) {
      return { ok: false, result: failWith(`unknown-handle:${op}`) };
    }
    const entry = handles.get(values.handle);
    if (!entry || entry.ownerSeq !== adapterSeq) {
      return { ok: false, result: failWith(`unknown-handle:${op}`) };
    }
    return { ok: true, entry };
  }

  // FSM 메서드가 호출된 뒤 실패하면 rollback 없이 핸들을 quarantine한다.
  function quarantine(op, handle, result) {
    handles.delete(handle);
    return failWith([...result.errors, `handle-quarantined:${op}`]);
  }

  function createFsm(op, spec, values) {
    if (handles.size >= MAX_FSM_HANDLES) {
      return failWith(`fsm-handle-limit:${op}`);
    }
    const config = spec.build(values)[0];
    if (!isPlainObject(config)) return failWith(`payload.config:must-be-plain-object:${op}`);
    const called = invoke(op, deps[spec.dep][spec.fn], [config]);
    if (!called.ok) return called.result;
    const raw = called.value;
    try {
      const asyncError = checkAsync(raw);
      if (asyncError === 'async-result-not-supported') {
        return failWith(`dep-contract:${op}:async-result-not-supported`);
      }
      if (asyncError) return failWith(`dep-contract:${op}:fsm-unreadable`);
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        return failWith(`dep-contract:${op}:fsm-not-object`);
      }
      const okRead = readOwnData(raw, 'ok');
      if (okRead.present) {
        // 실패 객체({ok:false,reason})만 허용한다. ok:true인데 FSM이 없으면 계약 위반.
        if (okRead.accessor || okRead.value === true) {
          return failWith(`dep-contract:${op}:fsm-missing`);
        }
        return normalizeDepResult(op, raw);
      }
      // FSM 형태 검증: 필요한 메서드가 own 데이터 프로퍼티 함수여야 한다(getter 실행 금지).
      const entry = {
        ownerSeq: adapterSeq, handleSeq: 0, archetypeId: null,
        step: null, getState: null, isDead: null, getLastHpRatio: null,
      };
      const archRead = readOwnData(raw, 'archetypeId');
      if (!archRead.present || archRead.accessor
        || typeof archRead.value !== 'string' || archRead.value.length === 0
        || archRead.value.length > MAX_STRING_LENGTH) {
        return failWith(`dep-contract:${op}:fsm-archetype-id-invalid`);
      }
      entry.archetypeId = archRead.value;
      const moduleRead = readOwnData(raw, 'moduleId');
      if (moduleRead.present
        && (moduleRead.accessor || moduleRead.value !== DEP_CONTRACT.monster.moduleId)) {
        return failWith(`dep-contract:${op}:fsm-module-id-mismatch`);
      }
      for (const method of ['step', 'getState', 'isDead', 'getLastHpRatio']) {
        const read = readOwnData(raw, method);
        if (!read.present || read.accessor || typeof read.value !== 'function') {
          return failWith(`dep-contract:${op}:fsm-${method}-invalid`);
        }
        entry[method] = read.value;
      }
      if (!Number.isSafeInteger(nextHandleSeq)) {
        return failWith(`fsm-handle-seq-exhausted:${op}`);
      }
      entry.handleSeq = nextHandleSeq;
      nextHandleSeq += 1;
      const handle = `fsm-${adapterInstanceId}.${entry.handleSeq}`;
      handles.set(handle, entry);
      return succeed(Object.freeze({
        handle, archetypeId: entry.archetypeId, adapterSeq, handleSeq: entry.handleSeq,
      }));
    } catch {
      return failWith(`dep-contract:${op}:fsm-unreadable`);
    }
  }

  function fsmView(op, handle, entry, raw) {
    const normalized = normalizeDepResult(op, raw);
    if (!normalized.ok) return quarantine(op, handle, normalized);
    if (normalized.data.archetypeId !== entry.archetypeId
      || typeof normalized.data.state !== 'string'
      || normalized.data.state.length === 0) {
      return quarantine(op, handle, failWith(`dep-contract:${op}:fsm-view-invalid`));
    }
    return succeed(Object.freeze({
      ...normalized.data, adapterSeq, handleSeq: entry.handleSeq,
    }));
  }

  function dispatch(op, spec, values) {
    switch (spec.kind) {
      case 'dep': {
        const called = invoke(op, deps[spec.dep][spec.fn], spec.build(values));
        return called.ok ? normalizeDepResult(op, called.value) : called.result;
      }
      case 'checksum': {
        if (!isPlainObject(values.payload)) {
          return failWith(`payload.payload:must-be-plain-object:${op}`);
        }
        const called = invoke(op, deps[spec.dep][spec.fn], spec.build(values));
        if (!called.ok) return called.result;
        const asyncError = checkAsync(called.value);
        if (asyncError === 'async-result-not-supported') {
          return failWith(`dep-contract:${op}:async-result-not-supported`);
        }
        if (asyncError) return failWith(`dep-contract:${op}:result-unreadable`);
        if (typeof called.value !== 'string' || !/^[0-9a-f]{8}$/.test(called.value)) {
          return failWith(`dep-contract:${op}:checksum-invalid`);
        }
        return succeed(Object.freeze({ checksum: called.value }));
      }
      case 'fsm-create':
        return createFsm(op, spec, values);
      case 'fsm-step': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        if (typeof values.dt !== 'number') return failWith(`payload.dt:invalid:${op}`);
        const ctx = values.ctx === ABSENT ? {} : values.ctx;
        if (!isPlainObject(ctx)) return failWith(`payload.ctx:must-be-plain-object:${op}`);
        const called = invoke(op, found.entry.step, [values.dt, ctx]);
        if (!called.ok) return quarantine(op, values.handle, called.result);
        return fsmView(op, values.handle, found.entry, called.value);
      }
      case 'fsm-get-state': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        const called = invoke(op, found.entry.getState, []);
        if (!called.ok) return quarantine(op, values.handle, called.result);
        return fsmView(op, values.handle, found.entry, called.value);
      }
      case 'fsm-is-dead': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        const called = invoke(op, found.entry.isDead, []);
        if (!called.ok) return quarantine(op, values.handle, called.result);
        const asyncError = checkAsync(called.value);
        if (asyncError) {
          return quarantine(op, values.handle, failWith(
            asyncError === 'async-result-not-supported'
              ? `dep-contract:${op}:async-result-not-supported`
              : `dep-contract:${op}:result-unreadable`,
          ));
        }
        if (typeof called.value !== 'boolean') {
          return quarantine(op, values.handle,
            failWith(`dep-contract:${op}:is-dead-not-boolean`));
        }
        return succeed(Object.freeze({
          handle: values.handle, isDead: called.value,
          adapterSeq, handleSeq: found.entry.handleSeq,
        }));
      }
      case 'fsm-hp-ratio': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        const called = invoke(op, found.entry.getLastHpRatio, []);
        if (!called.ok) return quarantine(op, values.handle, called.result);
        const asyncError = checkAsync(called.value);
        if (asyncError) {
          return quarantine(op, values.handle, failWith(
            asyncError === 'async-result-not-supported'
              ? `dep-contract:${op}:async-result-not-supported`
              : `dep-contract:${op}:result-unreadable`,
          ));
        }
        if (typeof called.value !== 'number' || !Number.isFinite(called.value)
          || called.value < 0 || called.value > 1) {
          return quarantine(op, values.handle,
            failWith(`dep-contract:${op}:hp-ratio-invalid`));
        }
        return succeed(Object.freeze({
          handle: values.handle, lastHpRatio: called.value,
          adapterSeq, handleSeq: found.entry.handleSeq,
        }));
      }
      case 'fsm-dispose': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        handles.delete(values.handle);
        return succeed(Object.freeze({
          handle: values.handle, disposed: true,
          adapterSeq, handleSeq: found.entry.handleSeq,
        }));
      }
      default:
        return failWith(`unknown-op:${String(op)}`);
    }
  }

  const adapter = Object.freeze({
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    adapterSeq,
    adapterInstanceId,
    listOps() {
      if (busy) return failWith('reentrant-call:listOps');
      try {
        return succeed(Object.freeze({
          ops: ADAPTER_OPS,
          maxFsmHandles: MAX_FSM_HANDLES,
          moduleId: MODULE_ID,
          version: MODULE_VERSION,
          adapterSeq,
          closed,
          evidenceFields: EVIDENCE_FIELDS,
        }));
      } catch {
        return failWith('adapter-unreadable:listOps');
      }
    },
    call(op, rawPayload) {
      if (busy) return failWith(`reentrant-call:${typeof op === 'string' ? op : 'unknown'}`);
      if (typeof op !== 'string' || !OPS.has(op)) {
        return failWith(`unknown-op:${typeof op === 'string' ? op : typeof op}`);
      }
      if (closed) return failWith(`adapter-closed:${op}`);
      busy = true;
      try {
        const spec = OPS.get(op);
        const parsed = parsePayload(op, spec, rawPayload);
        if (!parsed.ok) return failWith(parsed.error);
        return dispatch(op, spec, parsed.values);
      } catch {
        // normalize/dispatch 전체 try 경계: revoked Proxy 등도 failWith로 반환한다.
        return failWith(`adapter-unreadable:${op}`);
      } finally {
        busy = false;
      }
    },
    close() {
      if (busy) return failWith('reentrant-call:close');
      try {
        const disposedHandles = handles.size;
        handles.clear();
        const alreadyClosed = closed;
        closed = true;
        return succeed(Object.freeze({
          closed: true, alreadyClosed, disposedHandles, adapterSeq,
        }));
      } catch {
        return failWith('adapter-unreadable:close');
      }
    },
  });

  return Object.freeze({ ok: true, errors: Object.freeze([]), adapter });
}
