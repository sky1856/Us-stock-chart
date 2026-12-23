// act2_unified_adapter_v1.js
// GEMINI 2막 순수 모듈 6종을 단일 인터페이스로 묶는 deps 주입 어댑터 v1.
//
// 설계 계약:
//   - 정적 import 0. 호스트가 6개 네임스페이스를 deps로 주입한다
//     (ES 모듈 네임스페이스 객체를 그대로 넘겨도 된다).
//   - 단일 진입점: createAct2UnifiedAdapter(deps) -> { ok, errors, adapter }
//     adapter.call(op, payload) / adapter.listOps() 만 공개한다.
//   - errors=0 계약: 모든 반환은 동결된 { ok, errors, data } 형태이며
//     ok===true <=> errors.length===0, ok===false <=> errors.length>=1 이고
//     실패 시 data는 항상 null이다(부분 결과 누출 금지).
//     모듈마다 다른 실패 형태({error} / {reason} / {errors[]})는 이 형태로 정규화한다.
//   - fail-closed: 알 수 없는 op/페이로드 키, 누락된 필수 인자, 오염 입력,
//     계약을 어긴 dep 반환(ok인데 errors 존재, 실패인데 사유 없음, throw 등)은
//     전부 ok:false 로 거부하고 dep를 호출하지 않거나 결과를 버린다.
//   - getter/sparse 방어: deps·페이로드·dep 반환값은 전부
//     Object.getOwnPropertyDescriptor 의 데이터 값만 읽는 깊은 스냅샷으로 복사한다.
//     접근자(getter)는 실행하지 않고 거부하며, sparse/extra 배열, 순환, 숨은
//     (non-enumerable) 프로퍼티, 심볼 키, 금지 키, 비유한 수치, 함수/undefined
//     값(페이로드 최상위 선택 키 제외), 깊이/노드 수 상한 초과를 거부한다.
//     dep에는 원본이 아닌 스냅샷 복사본만 전달되고, 반환 data도 스냅샷 동결본이다.
//   - 생성 시점에 dep 함수 참조를 캡처하므로 이후 deps 객체를 바꿔도 구현이 교체되지 않는다.
//   - 몬스터 FSM은 상태 객체를 그대로 노출하지 않고 어댑터 소유 핸들(fsm-N)로 감싼다.
//     핸들은 재사용하지 않으며 dispose 후 사용은 거부한다. 동시 핸들 상한 64.
//   - 결정성: 어댑터 자체는 난수를 쓰지 않는다. loot의 함수형 seed(RNG 콜백)와
//     createSeededRng 노출은 의도적으로 제외한다(시드 정수만 허용).
//   - 이 파일은 본편 배선이 아니다. 통합/실기기/밸런스는 미검증이다.

export const MODULE_ID = 'act2_unified_adapter_v1';
export const MODULE_VERSION = '1.0.0';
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
const MAX_STRING_LENGTH = 16384;
const MAX_FSM_HANDLES = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ABSENT = Symbol('absent');

function succeed(data) {
  return Object.freeze({ ok: true, errors: Object.freeze([]), data });
}

function failWith(errors) {
  const list = Array.isArray(errors) ? errors : [errors];
  return Object.freeze({ ok: false, errors: Object.freeze([...list]), data: null });
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
      if (Object.getOwnPropertySymbols(v).length > 0) {
        return { ok: false, error: `${p}:symbol-key` };
      }
      if (Array.isArray(v)) {
        if (v.length > MAX_ARRAY_LENGTH) return { ok: false, error: `${p}:array-too-long` };
        // sparse 구멍, extra 프로퍼티, 숨은 프로퍼티를 한 번에 거부한다.
        if (Object.keys(v).length !== v.length
          || Object.getOwnPropertyNames(v).length !== v.length + 1) {
          return { ok: false, error: `${p}:sparse-or-extra` };
        }
        const out = [];
        for (let i = 0; i < v.length; i += 1) {
          const desc = Object.getOwnPropertyDescriptor(v, String(i));
          if (!desc || !('value' in desc)) return { ok: false, error: `${p}[${i}]:accessor` };
          const item = walk(desc.value, `${p}[${i}]`, depth + 1);
          if (!item.ok) return item;
          out.push(item.value);
        }
        return { ok: true, value: Object.freeze(out) };
      }
      if (!isPlainObject(v)) return { ok: false, error: `${p}:not-plain-object` };
      const keys = Object.keys(v);
      if (keys.length > MAX_OBJECT_KEYS) return { ok: false, error: `${p}:too-many-keys` };
      if (Object.getOwnPropertyNames(v).length !== keys.length) {
        return { ok: false, error: `${p}:hidden-property` };
      }
      const out = {};
      for (const key of keys) {
        if (FORBIDDEN_KEYS.has(key)) return { ok: false, error: `${p}.${key}:forbidden-key` };
        const desc = Object.getOwnPropertyDescriptor(v, key);
        if (!desc || !('value' in desc)) return { ok: false, error: `${p}.${key}:accessor` };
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
function normalizeDepResult(op, raw) {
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

function readOwnData(obj, key) {
  // {present:false} | {present:true, accessor:true} | {present:true, value}
  const desc = Object.getOwnPropertyDescriptor(obj, key);
  if (!desc) return { present: false };
  if (!('value' in desc)) return { present: true, accessor: true };
  return { present: true, value: desc.value };
}

function validateDeps(rawDeps) {
  const errors = [];
  const captured = Object.create(null);
  try {
    if (!isPlainObject(rawDeps)) {
      return { ok: false, errors: ['deps:must-be-plain-object'] };
    }
    if (Object.getOwnPropertySymbols(rawDeps).length > 0
      || Object.getOwnPropertyNames(rawDeps).length !== Object.keys(rawDeps).length) {
      return { ok: false, errors: ['deps:hidden-or-symbol-key'] };
    }
    for (const key of Object.keys(rawDeps)) {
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
    if (!isPlainObject(payload)) return { ok: false, error: `payload:must-be-plain-object:${op}` };
    if (Object.getOwnPropertySymbols(payload).length > 0
      || Object.getOwnPropertyNames(payload).length !== Object.keys(payload).length) {
      return { ok: false, error: `payload:hidden-or-symbol-key:${op}` };
    }
    const allowed = new Set(spec.args.map(([name]) => name));
    for (const key of Object.keys(payload)) {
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

export function createAct2UnifiedAdapter(rawDeps) {
  const checked = validateDeps(rawDeps);
  if (!checked.ok) {
    return Object.freeze({
      ok: false, errors: Object.freeze(checked.errors), adapter: null,
    });
  }
  const deps = checked.captured;
  const handles = new Map();
  let nextHandleSeq = 1;
  let busy = false;

  function invoke(op, fn, args) {
    try {
      return { ok: true, value: fn(...args) };
    } catch {
      // dep 예외 메시지는 노출하지 않는다(내부 정보 누출 방지).
      return { ok: false, result: failWith(`dep-throw:${op}`) };
    }
  }

  function lookupHandle(op, values) {
    if (typeof values.handle !== 'string' || !handles.has(values.handle)) {
      return { ok: false, result: failWith(`unknown-handle:${op}`) };
    }
    return { ok: true, entry: handles.get(values.handle) };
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
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return failWith(`dep-contract:${op}:fsm-not-object`);
    }
    let okRead;
    try {
      okRead = readOwnData(raw, 'ok');
    } catch {
      return failWith(`dep-contract:${op}:fsm-unreadable`);
    }
    if (okRead.present) {
      // 실패 객체({ok:false,reason})만 허용한다. ok:true인데 FSM이 없으면 계약 위반.
      if (okRead.accessor || okRead.value === true) {
        return failWith(`dep-contract:${op}:fsm-missing`);
      }
      return normalizeDepResult(op, raw);
    }
    // FSM 형태 검증: 필요한 메서드가 own 데이터 프로퍼티 함수여야 한다(getter 실행 금지).
    const entry = { archetypeId: null, step: null, getState: null, isDead: null, getLastHpRatio: null };
    try {
      const archRead = readOwnData(raw, 'archetypeId');
      if (!archRead.present || archRead.accessor
        || typeof archRead.value !== 'string' || archRead.value.length === 0) {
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
    } catch {
      return failWith(`dep-contract:${op}:fsm-unreadable`);
    }
    const handle = `fsm-${nextHandleSeq}`;
    nextHandleSeq += 1;
    handles.set(handle, entry);
    return succeed(Object.freeze({ handle, archetypeId: entry.archetypeId }));
  }

  function fsmView(op, entry, raw) {
    const normalized = normalizeDepResult(op, raw);
    if (!normalized.ok) return normalized;
    if (normalized.data.archetypeId !== entry.archetypeId
      || typeof normalized.data.state !== 'string'
      || normalized.data.state.length === 0) {
      return failWith(`dep-contract:${op}:fsm-view-invalid`);
    }
    return normalized;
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
        return called.ok ? fsmView(op, found.entry, called.value) : called.result;
      }
      case 'fsm-get-state': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        const called = invoke(op, found.entry.getState, []);
        return called.ok ? fsmView(op, found.entry, called.value) : called.result;
      }
      case 'fsm-is-dead': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        const called = invoke(op, found.entry.isDead, []);
        if (!called.ok) return called.result;
        if (typeof called.value !== 'boolean') {
          return failWith(`dep-contract:${op}:is-dead-not-boolean`);
        }
        return succeed(Object.freeze({ handle: values.handle, isDead: called.value }));
      }
      case 'fsm-hp-ratio': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        const called = invoke(op, found.entry.getLastHpRatio, []);
        if (!called.ok) return called.result;
        if (typeof called.value !== 'number' || !Number.isFinite(called.value)
          || called.value < 0 || called.value > 1) {
          return failWith(`dep-contract:${op}:hp-ratio-invalid`);
        }
        return succeed(Object.freeze({ handle: values.handle, lastHpRatio: called.value }));
      }
      case 'fsm-dispose': {
        const found = lookupHandle(op, values);
        if (!found.ok) return found.result;
        handles.delete(values.handle);
        return succeed(Object.freeze({ handle: values.handle, disposed: true }));
      }
      default:
        return failWith(`unknown-op:${String(op)}`);
    }
  }

  const adapter = Object.freeze({
    moduleId: MODULE_ID,
    version: MODULE_VERSION,
    listOps() {
      if (busy) return failWith('reentrant-call:listOps');
      return succeed(Object.freeze({
        ops: ADAPTER_OPS,
        maxFsmHandles: MAX_FSM_HANDLES,
      }));
    },
    call(op, rawPayload) {
      if (busy) return failWith(`reentrant-call:${typeof op === 'string' ? op : 'unknown'}`);
      if (typeof op !== 'string' || !OPS.has(op)) {
        return failWith(`unknown-op:${typeof op === 'string' ? op : typeof op}`);
      }
      busy = true;
      try {
        const spec = OPS.get(op);
        const parsed = parsePayload(op, spec, rawPayload);
        if (!parsed.ok) return failWith(parsed.error);
        return dispatch(op, spec, parsed.values);
      } finally {
        busy = false;
      }
    },
  });

  return Object.freeze({ ok: true, errors: Object.freeze([]), adapter });
}
