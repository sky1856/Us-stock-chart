// block_assembly_engine_v49.js — 공용 모듈 블록 조립 엔진 (신규, 본편 미연결)
//
// 반복 코드를 블록으로 등록하고, 포트 타입·의존성·실행 순서를 검증한 뒤
// 파이프라인으로 조립해 실행한다. 보상(은화·영수증)은 엔진이 공용 코어의
// planSilverLedgerCommit 한 경로로 원자 계획하므로 블록마다 장부/멱등
// 코드를 복제하지 않는다.
//
// CHOCO 규격: 순수 ES module, BLOCK_META freeze(id·version·deps·kind),
// 블록 간 직접 import 대신 common_module_core_v49 import 또는 deps 주입,
// 실패는 fail-closed { ok:false, reason }. 순수 블록(pure/query)은
// 상태변경 effect를 반환할 수 없고, 은화 변경은 승인된 effect +
// 거래ID(내부 생성 영수증 키)가 필수다.
// DOM/Math.random/네트워크/저장소 접근 없음.

import {
  VERIFICATION_LEVELS, LEDGER_CAP, snapshotData, isPlainObject, isId, isInt,
  isFiniteNumber, isKoreanLabel, fail, planLedgerAppend,
  planSilverLedgerCommit, parseSilverBalance, silverTextToUnits,
  validateUniqueCatalog, pickBySeed, kstIsoWeekKey, bossDefeatRecord,
  validateMobileWithinDesktop, validateSaveCapacity, receiptKey,
  defineBlockMeta, createLifecycleBlock, COMMIT_CONTRACT,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = 'block_assembly_engine';
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  deps: Object.freeze(['common_module_core']),
  kind: 'pure',
});
export const ENGINE_VERSION = 'block-engine-v49';
export const PORT_TYPES = Object.freeze([
  'any', 'string', 'number', 'integer', 'boolean', 'array', 'object',
  'silver', 'receipt', 'record', 'label_ko',
]);
export const EFFECT_KINDS = Object.freeze(['pure', 'reward', 'state', 'query']);

function ownData(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(obj, key);
  return d && 'value' in d ? d.value : undefined;
}

function validPorts(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return null;
  const out = {};
  for (const [name, type] of Object.entries(snap.value)) {
    if (!/^[a-z][a-z0-9_]*$/.test(name) || !PORT_TYPES.includes(type)) return null;
    out[name] = type;
  }
  return Object.freeze(out);
}

export function checkPortValue(type, value) {
  switch (type) {
    case 'any': return snapshotData(value).ok;
    case 'string': return typeof value === 'string' && value.length <= 10000;
    case 'label_ko': return isKoreanLabel(value, 200);
    case 'number': return isFiniteNumber(value);
    case 'integer': return isInt(value);
    case 'boolean': return typeof value === 'boolean';
    case 'array': { const s = snapshotData(value); return s.ok && Array.isArray(s.value); }
    case 'object': { const s = snapshotData(value); return s.ok && isPlainObject(s.value); }
    case 'silver':
      // Number(왕복 가능 범위) 또는 십진 문자열 정본을 받는다.
      return isFiniteNumber(value, 0) || silverTextToUnits(value) !== null;
    case 'receipt': return typeof value === 'string' && /^[a-z][a-z0-9_]*:[a-z0-9][a-z0-9_:-]*$/.test(value);
    case 'record': return typeof value === 'string' && /^[a-z][a-z0-9_]*:[a-z0-9][a-z0-9_:-]*$/.test(value);
    default: return false;
  }
}

// 블록 정의: {id,labelKo,version,inputs,outputs,dependsOn,effect,kind}
// + run(inputs,ctx). kind 'pure'(기본)는 상태 없는 순수 함수,
// 'lifecycle'은 createLifecycleBlock으로 감싸 init/update/dispose를 쓴다.
// effect 'pure'/'query' 블록은 상태변경 effect 반환이 금지된다.
export function defineBlock(rawSpec, run) {
  const snap = snapshotData(rawSpec);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('block-shape');
  const s = snap.value;
  const inputs = validPorts(s.inputs ?? {});
  const outputs = validPorts(s.outputs ?? {});
  const dependsOn = s.dependsOn ?? [];
  if (!isId(s.id) || !isKoreanLabel(s.labelKo)
    || !isInt(s.version ?? 1, 1, 999)
    || !inputs || !outputs || Object.keys(outputs).length === 0
    || !Array.isArray(dependsOn) || !dependsOn.every((d) => isId(d))
    || new Set(dependsOn).size !== dependsOn.length || dependsOn.includes(s.id)
    || !EFFECT_KINDS.includes(s.effect ?? 'pure')
    || !['pure', 'lifecycle'].includes(s.kind ?? 'pure')
    || typeof run !== 'function') return fail('block-shape');
  const meta = defineBlockMeta({
    id: s.id, version: s.version ?? 1, deps: dependsOn, kind: s.kind ?? 'pure',
  });
  if (!meta.ok) return fail('block-shape');
  return {
    ok: true,
    block: Object.freeze({
      id: s.id, labelKo: s.labelKo, version: s.version ?? 1,
      inputs, outputs, dependsOn: Object.freeze(dependsOn.slice()),
      effect: s.effect ?? 'pure', kind: s.kind ?? 'pure',
      meta: meta.meta, run,
    }),
  };
}

function topoOrder(blocks) {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  for (const b of blocks) {
    for (const dep of b.dependsOn) if (!byId.has(dep)) return fail('unknown-dependency', { id: b.id, dep });
  }
  const state = new Map(); const order = [];
  const visit = (id) => {
    if (state.get(id) === 2) return true;
    if (state.get(id) === 1) return false;
    state.set(id, 1);
    for (const dep of byId.get(id).dependsOn) if (!visit(dep)) return false;
    state.set(id, 2); order.push(id); return true;
  };
  for (const b of blocks) if (!visit(b.id)) return fail('dependency-cycle', { id: b.id });
  return { ok: true, order };
}

export function createRegistry(rawBlocks) {
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0 || rawBlocks.length > 1000) {
    return fail('registry-shape');
  }
  const blocks = [];
  for (const raw of rawBlocks) {
    // defineBlock 결과({ok,block}) 또는 block 자체를 받는다. run은 descriptor로만 읽는다.
    const candidate = isPlainObject(ownData(raw, 'block')) || ownData(raw, 'block')
      ? ownData(raw, 'block') : raw;
    if (!candidate || typeof candidate !== 'object') return fail('registry-shape');
    const run = ownData(candidate, 'run');
    const defined = defineBlock({
      id: ownData(candidate, 'id'), labelKo: ownData(candidate, 'labelKo'),
      version: ownData(candidate, 'version'), inputs: ownData(candidate, 'inputs'),
      outputs: ownData(candidate, 'outputs'), dependsOn: ownData(candidate, 'dependsOn'),
      effect: ownData(candidate, 'effect'),
      kind: ownData(candidate, 'kind'),
    }, run);
    if (!defined.ok) return defined;
    blocks.push(defined.block);
  }
  if (new Set(blocks.map((b) => b.id)).size !== blocks.length) return fail('duplicate-block');
  const topo = topoOrder(blocks);
  if (!topo.ok) return topo;
  return {
    ok: true,
    registry: Object.freeze({
      version: ENGINE_VERSION,
      blocks: Object.freeze(blocks),
      byId: Object.freeze(Object.fromEntries(blocks.map((b) => [b.id, b]))),
      order: Object.freeze(topo.order),
    }),
  };
}

function registryOf(raw) {
  const reg = ownData(raw, 'registry') ?? raw;
  if (!reg || typeof reg !== 'object' || !Array.isArray(ownData(reg, 'blocks'))) return null;
  const rebuilt = createRegistry(ownData(reg, 'blocks'));
  return rebuilt.ok ? rebuilt.registry : null;
}

// 조립 계획: steps=[{step, block, bind:{입력포트:'$input.키'|'이전단계.포트'|{value}}}]
export function planAssembly(rawRegistry, rawSteps) {
  const registry = registryOf(rawRegistry);
  if (!registry) return fail('registry-shape');
  const snap = snapshotData(rawSteps);
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0 || snap.value.length > 256) {
    return fail('assembly-shape');
  }
  const seenSteps = new Map();
  const steps = [];
  for (const rawStep of snap.value) {
    if (!isPlainObject(rawStep) || !isId(rawStep.step) || !isId(rawStep.block)
      || seenSteps.has(rawStep.step)) return fail('assembly-shape');
    const block = registry.byId[rawStep.block];
    if (!block) return fail('unknown-block', { block: rawStep.block });
    const bind = rawStep.bind ?? {};
    if (!isPlainObject(bind)) return fail('assembly-shape');
    for (const port of Object.keys(block.inputs)) {
      if (!Object.prototype.hasOwnProperty.call(bind, port)) {
        return fail('unbound-input', { step: rawStep.step, port });
      }
    }
    for (const [port, source] of Object.entries(bind)) {
      if (!Object.prototype.hasOwnProperty.call(block.inputs, port)) {
        return fail('unknown-input', { step: rawStep.step, port });
      }
      if (isPlainObject(source)) {
        if (!Object.prototype.hasOwnProperty.call(source, 'value')
          || !checkPortValue(block.inputs[port], source.value)) {
          return fail('bind-value-type', { step: rawStep.step, port });
        }
        continue;
      }
      if (typeof source !== 'string') return fail('bind-shape', { step: rawStep.step, port });
      if (source.startsWith('$input.')) {
        if (!/^\$input\.[a-z][a-z0-9_]*$/.test(source)) return fail('bind-shape', { step: rawStep.step, port });
        continue;
      }
      const dot = source.indexOf('.');
      if (dot < 1) return fail('bind-shape', { step: rawStep.step, port });
      const fromStep = source.slice(0, dot); const fromPort = source.slice(dot + 1);
      const producer = seenSteps.get(fromStep);
      if (!producer || !Object.prototype.hasOwnProperty.call(producer.outputs, fromPort)) {
        return fail('bind-unknown-source', { step: rawStep.step, port, source });
      }
      const fromType = producer.outputs[fromPort]; const toType = block.inputs[port];
      if (fromType !== toType && fromType !== 'any' && toType !== 'any') {
        return fail('bind-type-mismatch', { step: rawStep.step, port, fromType, toType });
      }
    }
    seenSteps.set(rawStep.step, block);
    steps.push(Object.freeze({ step: rawStep.step, block: rawStep.block, bind: Object.freeze({ ...bind }) }));
  }
  return { ok: true, plan: Object.freeze({ version: ENGINE_VERSION, steps: Object.freeze(steps) }) };
}

function resolveBind(source, input, outputsByStep) {
  if (isPlainObject(source)) return { ok: true, value: source.value };
  if (source.startsWith('$input.')) {
    const key = source.slice('$input.'.length);
    return Object.prototype.hasOwnProperty.call(input, key)
      ? { ok: true, value: input[key] } : fail('missing-input', { key });
  }
  const dot = source.indexOf('.');
  const value = outputsByStep[source.slice(0, dot)]?.[source.slice(dot + 1)];
  return value === undefined ? fail('missing-source', { source }) : { ok: true, value };
}

// 실행: 어느 단계든 실패하면 은화·영수증은 원래 값 그대로(원자성).
// - pure/query 블록이 상태변경 effect를 반환하면 effect-not-allowed.
// - 은화 변경 effect는 거래ID(내부 생성 영수증 키)가 필수이며,
//   공용 코어 planSilverLedgerCommit 한 경로로만 계획한다.
// - 중복 거래는 지급 0, paid/paid_units를 엔진이 0으로 확정한다.
// - 성공 결과의 commit을 호출 측이 실제 저장 한 번으로 원자 반영한다.
//   저장 실패 시 옛 상태가 정본이고 같은 거래ID 재시도는 같은 커밋,
//   저장 성공 후 재접속 재시도는 중복 지급 0이다(COMMIT_CONTRACT).
export function runAssembly(rawRegistry, rawPlan, rawInput, rawContext) {
  const registry = registryOf(rawRegistry);
  if (!registry) return fail('registry-shape');
  const plan = ownData(rawPlan, 'plan') ?? rawPlan;
  const planned = planAssembly(registry, ownData(plan, 'steps'));
  if (!planned.ok) return planned;
  const inputSnap = snapshotData(rawInput ?? {});
  const ctxSnap = snapshotData(rawContext ?? {}, { maxArrayLength: 100000 });
  if (!inputSnap.ok || !isPlainObject(inputSnap.value)
    || !ctxSnap.ok || !isPlainObject(ctxSnap.value)) return fail('assembly-input-shape');
  const input = inputSnap.value;
  const ctx = ctxSnap.value;
  const hasBalance = ctx.silver !== undefined || ctx.silverText !== undefined
    || ctx.silverUnits !== undefined;
  const balance = parseSilverBalance(hasBalance ? ctx : { silverUnits: 0 });
  if (!balance.ok) return balance;
  let silverUnits = balance.silverUnits;
  let receiptIds = ctx.receiptIds ?? [];
  if (!Array.isArray(receiptIds) || receiptIds.length > LEDGER_CAP) return fail('save-capacity');
  const original = {
    silver: balance.silver,
    silverUnits: balance.silverUnits,
    silverText: balance.silverText,
    silverDisplay: balance.silverDisplay,
    receiptIds: receiptIds.slice(),
  };
  const outputsByStep = {};
  const trace = [];
  const transactionIds = [];

  for (const step of planned.plan.steps) {
    const block = registry.byId[step.block];
    const inputs = {};
    for (const [port, source] of Object.entries(step.bind)) {
      const resolved = resolveBind(source, input, outputsByStep);
      if (!resolved.ok) return { ...resolved, step: step.step, ...original, trace };
      if (!checkPortValue(block.inputs[port], resolved.value)) {
        return { ok: false, reason: 'input-type', step: step.step, port, ...original, trace };
      }
      inputs[port] = resolved.value;
    }
    const current = parseSilverBalance({ silverUnits });
    let result;
    try {
      result = block.run(Object.freeze({ ...inputs }), Object.freeze({
        silver: current.silver,
        silverUnits: current.silverUnits,
        silverText: current.silverText,
        receiptIds: receiptIds.slice(),
      }));
    } catch {
      return { ok: false, reason: 'block-threw', step: step.step, ...original, trace };
    }
    const resultSnap = snapshotData(result);
    if (!resultSnap.ok || !isPlainObject(resultSnap.value) || resultSnap.value.ok !== true) {
      const reason = isPlainObject(resultSnap.value) && typeof resultSnap.value.reason === 'string'
        ? resultSnap.value.reason : 'block-failed';
      return { ok: false, reason, step: step.step, ...original, trace };
    }
    let outputs = resultSnap.value.outputs ?? {};
    if (!isPlainObject(outputs)) return { ok: false, reason: 'output-shape', step: step.step, ...original, trace };
    for (const [port, type] of Object.entries(block.outputs)) {
      if (!Object.prototype.hasOwnProperty.call(outputs, port) || !checkPortValue(type, outputs[port])) {
        return { ok: false, reason: 'output-type', step: step.step, port, ...original, trace };
      }
    }
    for (const port of Object.keys(outputs)) {
      if (!Object.prototype.hasOwnProperty.call(block.outputs, port)) {
        return { ok: false, reason: 'unknown-output', step: step.step, port, ...original, trace };
      }
    }
    const effect = resultSnap.value.effect ?? null;
    let duplicate = false;
    let transactionId = null;
    if (effect !== null) {
      if (!isPlainObject(effect)) return { ok: false, reason: 'effect-shape', step: step.step, ...original, trace };
      const allowedKeys = ['silverDelta', 'deltaUnits', 'receipt', 'transactionId'];
      if (!Object.keys(effect).every((k) => allowedKeys.includes(k))) {
        return { ok: false, reason: 'effect-shape', step: step.step, ...original, trace };
      }
      const hasDelta = effect.silverDelta !== undefined || effect.deltaUnits !== undefined;
      const hasReceipt = effect.receipt !== undefined;
      // 조회(pure/query) 블록은 상태를 바꿀 수 없다.
      if ((block.effect === 'pure' || block.effect === 'query') && (hasDelta || hasReceipt)) {
        return { ok: false, reason: 'effect-not-allowed', step: step.step, ...original, trace };
      }
      // 은화 변경은 승인된 effect + 거래ID가 필수다.
      if (hasDelta && !hasReceipt) {
        return { ok: false, reason: 'transaction-id-required', step: step.step, ...original, trace };
      }
      if (hasReceipt) {
        if (!isPlainObject(effect.receipt) || !Array.isArray(effect.receipt.parts)) {
          return { ok: false, reason: 'effect-shape', step: step.step, ...original, trace };
        }
        transactionId = receiptKey(effect.receipt.prefix, ...effect.receipt.parts);
        if (!transactionId) return { ok: false, reason: 'receipt-forged', step: step.step, ...original, trace };
        if (effect.transactionId !== undefined && effect.transactionId !== transactionId) {
          return { ok: false, reason: 'transaction-id-required', step: step.step, ...original, trace };
        }
      } else if (effect.transactionId !== undefined) {
        return { ok: false, reason: 'transaction-id-required', step: step.step, ...original, trace };
      }
      if (hasDelta) {
        const committed = planSilverLedgerCommit({
          silverUnits,
          deltaSilver: effect.silverDelta,
          deltaUnits: effect.deltaUnits,
          receiptIds,
          receipt: effect.receipt,
        });
        if (!committed.ok) {
          return { ok: false, reason: committed.reason, step: step.step, ...original, trace };
        }
        duplicate = committed.duplicate;
        silverUnits = committed.nextSilverUnits;
        receiptIds = committed.nextReceiptIds;
      } else if (hasReceipt) {
        const appended = planLedgerAppend({
          receiptIds, receiptId: transactionId, prefix: effect.receipt.prefix,
        });
        if (!appended.ok) return { ok: false, reason: appended.reason, step: step.step, ...original, trace };
        duplicate = appended.duplicate;
        receiptIds = appended.nextReceiptIds;
      }
      if (transactionId) transactionIds.push(transactionId);
      // 중복 거래면 실제 지급은 0이다. 다음 블록이 paid를 실제 지급으로
      // 오해하지 않도록 엔진이 paid/paid_units를 0으로 확정한다
      // (요청액은 requested 포트로 따로 노출한다).
      if (duplicate) {
        const zeroed = { ...outputs };
        if (Object.prototype.hasOwnProperty.call(zeroed, 'paid')) zeroed.paid = 0;
        if (Object.prototype.hasOwnProperty.call(zeroed, 'paid_units')) zeroed.paid_units = 0;
        outputs = zeroed;
      }
    }
    outputsByStep[step.step] = outputs;
    trace.push(Object.freeze({ step: step.step, block: step.block, duplicate, transactionId }));
  }
  const final = parseSilverBalance({ silverUnits });
  return {
    ok: true, outputs: outputsByStep, trace,
    silver: final.silver,
    silverUnits: final.silverUnits,
    silverText: final.silverText,
    silverDisplay: final.silverDisplay,
    receiptIds,
    commit: Object.freeze({
      silverUnits: final.silverUnits,
      silverText: final.silverText,
      silverDisplay: final.silverDisplay,
      receiptIds: Object.freeze(receiptIds.slice()),
      transactionIds: Object.freeze(transactionIds.slice()),
    }),
    contract: COMMIT_CONTRACT,
    atomicSave: 'commit(silverUnits+silverText+receiptIds)를 한 번의 저장으로 원자 반영한다.',
  };
}

// 생명주기 래퍼: deps 주입으로 레지스트리를 받아 init/update/dispose를
// 멱등하게 제공한다. update는 조립 실행, dispose 후 자원 누수는 0이다.
export function createAssemblyLifecycle(rawDeps) {
  const deps = rawDeps && typeof rawDeps === 'object' ? rawDeps : {};
  let registry = null;
  const made = createLifecycleBlock(
    { id: 'block_assembly_lifecycle', version: MODULE_VERSION, deps: [MODULE_ID], kind: 'lifecycle' },
    {
      init(ctx) {
        const injected = ownData(deps, 'registry');
        registry = injected ? registryOf(injected) : null;
        if (!registry) {
          const built = createBuiltinRegistry(ownData(deps, 'extraBlocks') ?? []);
          if (!built.ok) return built;
          registry = built.registry;
        }
        ctx.onDispose(() => { registry = null; });
        return { ok: true };
      },
      update(raw) {
        const snap = snapshotData(raw ?? {}, { maxArrayLength: 100000 });
        if (!snap.ok || !isPlainObject(snap.value) || !registry) return fail('assembly-input-shape');
        const planned = planAssembly(registry, snap.value.steps);
        if (!planned.ok) return planned;
        return runAssembly(registry, planned.plan, snap.value.input ?? {}, snap.value.context ?? {});
      },
    },
  );
  return made;
}

export function describeAssembly(rawRegistry, rawPlan) {
  const registry = registryOf(rawRegistry);
  if (!registry) return fail('registry-shape');
  const planned = planAssembly(registry, ownData(ownData(rawPlan, 'plan') ?? rawPlan, 'steps'));
  if (!planned.ok) return planned;
  return {
    ok: true,
    lines: planned.plan.steps.map((s) => {
      const b = registry.byId[s.block];
      return `${s.step}: ${b.labelKo}(${b.id} v${b.version}, ${b.effect})`;
    }),
  };
}

// 자주 쓰는 반복 작업을 기본 블록으로 제공한다. 새 기능은 이 블록들을 조립한다.
export function builtinBlocks() {
  const defs = [
    defineBlock({ id: 'silver_reward', labelKo: '은화 보상', effect: 'reward',
      inputs: { amount: 'silver', event_id: 'string' },
      outputs: {
        paid: 'silver', requested: 'silver',
        paid_units: 'integer', requested_units: 'integer',
      } },
    ({ amount, event_id }) => {
      const parsed = parseSilverBalance(
        typeof amount === 'string' ? { silverText: amount } : { silver: amount },
      );
      if (!parsed.ok) return parsed;
      return {
        ok: true,
        outputs: {
          paid: parsed.silver, requested: parsed.silver,
          paid_units: parsed.silverUnits, requested_units: parsed.silverUnits,
        },
        effect: {
          deltaUnits: parsed.silverUnits,
          receipt: { prefix: 'block_reward:', parts: [event_id] },
        },
      };
    }),
    defineBlock({ id: 'catalog_check', labelKo: '카탈로그 검사', effect: 'query',
      inputs: { items: 'array' }, outputs: { count: 'integer' } },
    ({ items }) => {
      const r = validateUniqueCatalog(items);
      return r.ok ? { ok: true, outputs: { count: r.count } } : r;
    }),
    defineBlock({ id: 'seed_pick', labelKo: '시드 선택', effect: 'query',
      inputs: { items: 'array', seed: 'string' }, outputs: { picked: 'any' } },
    ({ items, seed }) => {
      const picked = pickBySeed(items, seed);
      return picked === null ? fail('seed-pick-empty') : { ok: true, outputs: { picked } };
    }),
    defineBlock({ id: 'kst_week', labelKo: '한국 주차', effect: 'query',
      inputs: { epoch_ms: 'integer' }, outputs: { week: 'string' } },
    ({ epoch_ms }) => {
      const week = kstIsoWeekKey(epoch_ms);
      return week ? { ok: true, outputs: { week } } : fail('week-shape');
    }),
    defineBlock({ id: 'boss_record', labelKo: '보스 격파 기록', effect: 'query',
      inputs: { act: 'string' }, outputs: { record: 'record' } },
    ({ act }) => {
      const record = bossDefeatRecord(act);
      return record ? { ok: true, outputs: { record } } : fail('boss-unknown');
    }),
    defineBlock({ id: 'mobile_budget', labelKo: '모바일 예산 검사', effect: 'query',
      inputs: { mobile: 'object', desktop: 'object', fields: 'array' },
      outputs: { checked: 'integer' } },
    ({ mobile, desktop, fields }) => {
      const r = validateMobileWithinDesktop(mobile, desktop, fields);
      return r.ok ? { ok: true, outputs: { checked: r.fields.length } } : r;
    }),
    defineBlock({ id: 'save_capacity', labelKo: '저장 용량 검사', effect: 'query',
      inputs: { receipt_ids: 'array' }, outputs: { ledger_count: 'integer' } },
    ({ receipt_ids }) => {
      const r = validateSaveCapacity({ receiptIds: receipt_ids });
      return r.ok ? { ok: true, outputs: { ledger_count: r.ledgerCount } } : r;
    }),
  ];
  return defs.every((d) => d.ok) ? defs.map((d) => d.block) : [];
}

export function createBuiltinRegistry(extraBlocks = []) {
  return createRegistry([...builtinBlocks(), ...extraBlocks]);
}
