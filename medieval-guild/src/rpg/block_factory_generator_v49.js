// block_factory_generator_v49.js — 블록공장 제너레이터 (신규, 본편 미연결)
//
// 설계도(blueprint) 1건을 넣으면 규격 모듈 1개 + 독립 QA 1개를 결정론적으로
// 찍어낸다. 공장처럼 찍되, 찍힌 모듈이 매번 같은 반례에 걸리지 않도록
// 템플릿에 규약을 박아둔다:
// - 입력은 descriptor 스냅샷으로만 읽고 getter를 실행하지 않는다.
// - 보상 중복 재실행은 paid:0 (+requested 별도), 잔액 불변.
// - 소수 은화 잔액은 센트로 자르지 않고 기존 정밀도를 그대로 보존하고,
//   화면 표시는 정수 내림만 따로 낸다. (DOT #438/#442 지적 반영)
// - 영수증 키는 내부 고정 생성, 외부 receiptId 주입 거부, 타 시스템 영수증
//   무시·자기 네임스페이스 위조 거부, 장부 상한 선검사.
// - 조립형은 찍기 전에 조립 엔진으로 바인딩을 실제로 검증한다.
// 순수 ES module: DOM/Math.random/네트워크/파일시스템 접근 없음.
// 파일 쓰기는 호출 측(통합자) 몫이며, 이 모듈은 파일 내용만 반환한다.

import {
  VERIFICATION_LEVELS, snapshotData, isPlainObject, isId, isInt,
  isFiniteNumber, isKoreanLabel, fail, validateUniqueCatalog,
} from './common_module_core_v49.js';
import { createBuiltinRegistry, planAssembly } from './block_assembly_engine_v49.js';

export { VERIFICATION_LEVELS };
export const FACTORY_VERSION = 'block-factory-v49';
export const BLUEPRINT_KINDS = Object.freeze(['catalog', 'reward', 'assembly']);
export const MAX_BATCH = 50;

const FILE_BASE = /^[a-z][a-z0-9_]{1,60}$/;
const RECEIPT_PREFIX = /^[a-z][a-z0-9_]*:$/;
const RECORD_ID = /^[a-z][a-z0-9_]*:[a-z0-9][a-z0-9_:-]*$/;

function header(bp, kindLabel) {
  return [
    `// ${bp.fileBase}.js — 블록공장(${FACTORY_VERSION}) 생성 모듈: ${bp.labelKo}`,
    `// 종류: ${kindLabel} · 설계도 id: ${bp.id} · 본편 미연결, 숫자 테스트 가설.`,
    '// 순수 ES module: DOM/Math.random/네트워크/저장소 접근 없음.',
    '// 재생성 시 설계도를 고쳐 공장에서 다시 찍는다. 손으로 고치면 다음 찍기에서 덮인다.',
    '',
  ].join('\n');
}

function validateCatalogBlueprint(bp) {
  if (!Array.isArray(bp.items) || bp.items.length === 0 || bp.items.length > 500) {
    return fail('blueprint-items');
  }
  const catalog = validateUniqueCatalog(bp.items);
  if (!catalog.ok) return catalog;
  for (const item of bp.items) {
    if (!isKoreanLabel(item.labelKo)) return fail('blueprint-item-label', { id: item.id });
    for (const [key, value] of Object.entries(item)) {
      if (!/^[a-z][a-zA-Z0-9_]*$/.test(key)) return fail('blueprint-item-key', { key });
      if (typeof value === 'string' && (value.length > 200)) return fail('blueprint-item-value');
      if (typeof value === 'number' && !isFiniteNumber(value)) return fail('blueprint-item-value');
      if (!['string', 'number', 'boolean'].includes(typeof value)) return fail('blueprint-item-value');
    }
  }
  return { ok: true };
}

function validateRewardBlueprint(bp) {
  if (!isInt(bp.silverAmount, 1, 1000000)) return fail('blueprint-amount');
  if (typeof bp.receiptPrefix !== 'string' || !RECEIPT_PREFIX.test(bp.receiptPrefix)) {
    return fail('blueprint-receipt-prefix');
  }
  if (bp.requiredRecord !== undefined && bp.requiredRecord !== null
    && (typeof bp.requiredRecord !== 'string' || !RECORD_ID.test(bp.requiredRecord))) {
    return fail('blueprint-required-record');
  }
  return { ok: true };
}

function validateAssemblyBlueprint(bp) {
  if (!Array.isArray(bp.steps) || bp.steps.length === 0 || bp.steps.length > 64) {
    return fail('blueprint-steps');
  }
  const registry = createBuiltinRegistry();
  if (!registry.ok) return fail('factory-registry');
  const planned = planAssembly(registry, bp.steps);
  if (!planned.ok) return fail('blueprint-assembly', { inner: planned.reason });
  return { ok: true };
}

export function validateBlueprint(raw) {
  const snap = snapshotData(raw, { maxArrayLength: 1000, maxDepth: 8 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('blueprint-shape');
  const bp = snap.value;
  if (!isId(bp.id) || !isKoreanLabel(bp.labelKo) || !BLUEPRINT_KINDS.includes(bp.kind)) {
    return fail('blueprint-shape');
  }
  const fileBase = bp.fileBase ?? `${bp.id}_v49`;
  if (typeof fileBase !== 'string' || !FILE_BASE.test(fileBase)
    || fileBase === 'common_module_core_v49' || fileBase === 'block_assembly_engine_v49'
    || fileBase === 'block_factory_generator_v49') return fail('blueprint-file');
  const normalized = { ...bp, fileBase };
  const checked = bp.kind === 'catalog' ? validateCatalogBlueprint(normalized)
    : bp.kind === 'reward' ? validateRewardBlueprint(normalized)
      : validateAssemblyBlueprint(normalized);
  if (!checked.ok) return checked;
  return { ok: true, blueprint: normalized };
}

function catalogModule(bp) {
  return `${header(bp, '카탈로그')}
import {
  VERIFICATION_LEVELS, snapshotData, isPlainObject, isId, isKoreanLabel, fail,
  validateUniqueCatalog,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = ${JSON.stringify(bp.id)};
export const LABEL_KO = ${JSON.stringify(bp.labelKo)};
export const CATALOG = Object.freeze(${JSON.stringify(bp.items, null, 2)}.map((item) => Object.freeze(item)));

export function validateCatalog(raw) {
  const checked = validateUniqueCatalog(raw ?? CATALOG);
  if (!checked.ok) return checked;
  for (const item of checked.items) {
    if (!isKoreanLabel(item.labelKo)) return fail('catalog-label', { id: item.id });
  }
  return { ok: true, count: checked.count, ids: checked.ids };
}

export function getItem(id) {
  if (!isId(id)) return null;
  return CATALOG.find((item) => item.id === id) ?? null;
}

export function listItems() {
  return CATALOG.slice();
}

export function planLookup(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('lookup-shape');
  const item = getItem(snap.value.id);
  return item ? { ok: true, item } : fail('unknown-id');
}
`;
}

function catalogQa(bp) {
  const first = bp.items[0];
  return `import assert from 'node:assert/strict';
import { CATALOG, validateCatalog, getItem, listItems, planLookup } from '../src/rpg/${bp.fileBase}.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(\`ok \${pass} - \${name}\`); };

t('카탈로그 검증', () => {
  assert.equal(validateCatalog().ok, true);
  assert.equal(validateCatalog().count, ${bp.items.length});
  assert.equal(listItems().length, ${bp.items.length});
});
t('조회', () => {
  assert.equal(getItem(${JSON.stringify(first.id)}).labelKo, ${JSON.stringify(first.labelKo)});
  assert.equal(getItem('no_such_item'), null);
  assert.equal(planLookup({ id: ${JSON.stringify(first.id)} }).ok, true);
  assert.equal(planLookup({ id: 'constructor' }).ok, false);
});
t('중복·위조 거부', () => {
  assert.equal(validateCatalog([CATALOG[0], CATALOG[0]]).ok, false);
  assert.equal(validateCatalog([{ id: 'bad_item', labelKo: '123' }]).ok, false);
  assert.equal(validateCatalog('nope').ok, false);
});
t('던지는 getter 미실행', () => {
  let called = 0;
  const evil = {};
  Object.defineProperty(evil, 'id', { enumerable: true, get() { called += 1; throw new Error('x'); } });
  assert.equal(planLookup(evil).ok, false);
  assert.equal(called, 0);
});
console.log(\`PASS \${pass}\`);
`;
}

function rewardModule(bp) {
  return `${header(bp, '보상')}
import {
  VERIFICATION_LEVELS, LEDGER_CAP, snapshotData, isPlainObject, fail,
  receiptKey, planLedgerAppend, hasExternalReceiptId,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = ${JSON.stringify(bp.id)};
export const LABEL_KO = ${JSON.stringify(bp.labelKo)};
export const SILVER_AMOUNT = ${bp.silverAmount};
export const RECEIPT_PREFIX = ${JSON.stringify(bp.receiptPrefix)};
export const REQUIRED_RECORD = ${JSON.stringify(bp.requiredRecord ?? null)};

// 소수 잔액을 센트로 자르지 않는다. 십진 문자열을 BigInt로 올려
// 기존 정밀도(예: 287.20896)를 그대로 보존한 채 정수 보상만 더한다.
function addSilverExact(balance, amount) {
  if (typeof balance !== 'number' || !Number.isFinite(balance) || balance < 0 || balance > 1e12) return null;
  const match = /^(\\d+)(?:\\.(\\d+))?(?:e([+-]?\\d+))?$/.exec(String(balance));
  if (!match) return null;
  const frac = match[2] ?? '';
  const exp = Number(match[3] ?? 0);
  let digits = BigInt(match[1] + frac);
  let scale = frac.length - exp; // 소수 자릿수
  if (scale < 0) { digits *= 10n ** BigInt(-scale); scale = 0; }
  if (scale > 12) return null;
  const next = digits + BigInt(amount) * (10n ** BigInt(scale));
  const text = next.toString().padStart(scale + 1, '0');
  const rendered = scale === 0 ? text : \`\${text.slice(0, -scale)}.\${text.slice(-scale)}\`;
  return { nextSilver: Number(rendered), nextSilverDisplay: Math.floor(Number(rendered)) };
}

// planClaim({silver, receiptIds, records?, eventId})
// 중복 재실행: paid 0, requested는 별도 표기, 잔액·장부 불변.
export function planClaim(raw) {
  if (hasExternalReceiptId(raw)) return fail('external-receipt-id');
  const snap = snapshotData(raw, { maxArrayLength: 100000 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('claim-shape');
  const { silver, receiptIds, records = [], eventId } = snap.value;
  if (!Array.isArray(receiptIds) || !Array.isArray(records)) return fail('claim-shape');
  if (REQUIRED_RECORD && !records.includes(REQUIRED_RECORD)) {
    return fail('required-record-missing', { paid: 0, requested: SILVER_AMOUNT, silver });
  }
  const key = receiptKey(RECEIPT_PREFIX, eventId);
  if (!key) return fail('event-id-shape', { paid: 0, requested: SILVER_AMOUNT, silver });
  const appended = planLedgerAppend({ receiptIds, receiptId: key, prefix: RECEIPT_PREFIX, cap: LEDGER_CAP });
  if (!appended.ok) return { ...appended, paid: 0, requested: SILVER_AMOUNT, silver };
  if (appended.duplicate) {
    return {
      ok: true, duplicate: true, paid: 0, requested: SILVER_AMOUNT,
      silver, nextSilver: silver, nextSilverDisplay: Math.floor(silver),
      receiptId: key, nextReceiptIds: appended.nextReceiptIds,
    };
  }
  const moved = addSilverExact(silver, SILVER_AMOUNT);
  if (!moved) return fail('wallet-shape', { paid: 0, requested: SILVER_AMOUNT, silver });
  return {
    ok: true, duplicate: false, paid: SILVER_AMOUNT, requested: SILVER_AMOUNT,
    silver, ...moved, receiptId: key, nextReceiptIds: appended.nextReceiptIds,
    atomicSave: 'nextSilver+nextReceiptIds를 한 번의 저장으로 원자 반영한다.',
  };
}
`;
}

function rewardQa(bp) {
  const records = bp.requiredRecord ? `, records: [${JSON.stringify(bp.requiredRecord)}]` : '';
  return `import assert from 'node:assert/strict';
import { planClaim, SILVER_AMOUNT } from '../src/rpg/${bp.fileBase}.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(\`ok \${pass} - \${name}\`); };

t('정상 지급', () => {
  const r = planClaim({ silver: 100, receiptIds: [], eventId: 'evt_1'${records} });
  assert.equal(r.ok, true);
  assert.equal(r.paid, SILVER_AMOUNT);
  assert.equal(r.nextSilver, 100 + SILVER_AMOUNT);
});
t('중복은 paid 0·잔액 불변', () => {
  const first = planClaim({ silver: 100, receiptIds: [], eventId: 'evt_1'${records} });
  const again = planClaim({ silver: first.nextSilver, receiptIds: first.nextReceiptIds, eventId: 'evt_1'${records} });
  assert.equal(again.duplicate, true);
  assert.equal(again.paid, 0);
  assert.equal(again.requested, SILVER_AMOUNT);
  assert.equal(again.nextSilver, first.nextSilver);
});
t('소수 잔액 정밀도 보존', () => {
  const r = planClaim({ silver: 287.20896, receiptIds: [], eventId: 'evt_2'${records} });
  assert.equal(r.ok, true);
  assert.equal(r.nextSilver, Number((287.20896 + SILVER_AMOUNT).toFixed(5)));
  assert.equal(r.nextSilverDisplay, Math.floor(287.20896 + SILVER_AMOUNT));
});
t('외부 영수증·위조 거부, 타 시스템 영수증 무시', () => {
  assert.equal(planClaim({ silver: 0, receiptIds: [], eventId: 'evt_3', receiptId: 'x:y'${records} }).ok, false);
  const foreign = planClaim({ silver: 0, receiptIds: ['other_system:evt_9'], eventId: 'evt_3'${records} });
  assert.equal(foreign.ok, true);
});
t('던지는 getter 미실행', () => {
  let called = 0;
  const evil = { receiptIds: [], eventId: 'evt_4'${records} };
  Object.defineProperty(evil, 'silver', { enumerable: true, get() { called += 1; throw new Error('x'); } });
  assert.equal(planClaim(evil).ok, false);
  assert.equal(called, 0);
});
console.log(\`PASS \${pass}\`);
`;
}

function assemblyModule(bp) {
  return `${header(bp, '조립')}
import { VERIFICATION_LEVELS, fail } from './common_module_core_v49.js';
import {
  createBuiltinRegistry, planAssembly, runAssembly, describeAssembly,
} from './block_assembly_engine_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = ${JSON.stringify(bp.id)};
export const LABEL_KO = ${JSON.stringify(bp.labelKo)};
export const STEPS = Object.freeze(${JSON.stringify(bp.steps, null, 2)});

function registry() {
  const built = createBuiltinRegistry();
  return built.ok ? built.registry : null;
}

export function plan() {
  const reg = registry();
  return reg ? planAssembly(reg, STEPS) : fail('registry-shape');
}

export function describe() {
  const reg = registry();
  return reg ? describeAssembly(reg, { steps: STEPS }) : fail('registry-shape');
}

// run(input, context): 단계 실패 시 은화·영수증 원자 롤백은 엔진이 보장한다.
export function run(input, context) {
  const reg = registry();
  if (!reg) return fail('registry-shape');
  const planned = planAssembly(reg, STEPS);
  if (!planned.ok) return planned;
  return runAssembly(reg, planned.plan, input ?? {}, context ?? {});
}
`;
}

function assemblyQa(bp) {
  return `import assert from 'node:assert/strict';
import { plan, describe, run, STEPS } from '../src/rpg/${bp.fileBase}.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(\`ok \${pass} - \${name}\`); };

t('조립 계획 검증', () => {
  assert.equal(plan().ok, true);
  assert.equal(describe().lines.length, STEPS.length);
});
t('입력 없으면 실패해도 잔액 불변', () => {
  const r = run({}, { silver: 50, receiptIds: [] });
  if (!r.ok) assert.equal(r.silver, 50);
});
console.log(\`PASS \${pass}\`);
`;
}

const BUILDERS = {
  catalog: [catalogModule, catalogQa],
  reward: [rewardModule, rewardQa],
  assembly: [assemblyModule, assemblyQa],
};

// 설계도 1건 -> 모듈+QA 2파일. 파일 내용은 반환만 하고 쓰지 않는다.
export function generateBlockModule(rawBlueprint) {
  const checked = validateBlueprint(rawBlueprint);
  if (!checked.ok) return checked;
  const bp = checked.blueprint;
  const [buildModule, buildQa] = BUILDERS[bp.kind];
  const modulePath = `medieval-guild/src/rpg/${bp.fileBase}.js`;
  const qaPath = `medieval-guild/qa/test_${bp.fileBase}.js`;
  return {
    ok: true,
    manifest: Object.freeze({
      factory: FACTORY_VERSION, id: bp.id, kind: bp.kind, labelKo: bp.labelKo,
      files: Object.freeze([modulePath, qaPath]),
      verification: VERIFICATION_LEVELS,
    }),
    files: Object.freeze([
      Object.freeze({ path: modulePath, content: buildModule(bp) }),
      Object.freeze({ path: qaPath, content: buildQa(bp) }),
    ]),
  };
}

// 배치 찍기: 하나라도 불량이거나 id·파일이 겹치면 전부 거부(all-or-nothing).
export function generateBatch(rawBlueprints) {
  const snap = snapshotData(rawBlueprints, { maxArrayLength: MAX_BATCH, maxDepth: 8 });
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0) {
    return fail('batch-shape');
  }
  const results = [];
  const ids = new Set();
  const paths = new Set();
  for (const raw of snap.value) {
    const generated = generateBlockModule(raw);
    if (!generated.ok) return generated;
    if (ids.has(generated.manifest.id)) return fail('duplicate-blueprint', { id: generated.manifest.id });
    ids.add(generated.manifest.id);
    for (const file of generated.files) {
      if (paths.has(file.path)) return fail('duplicate-file', { path: file.path });
      paths.add(file.path);
    }
    results.push(generated);
  }
  return {
    ok: true,
    count: results.length,
    manifests: results.map((r) => r.manifest),
    files: results.flatMap((r) => r.files),
  };
}

export function describeFactory() {
  return {
    ok: true,
    factory: FACTORY_VERSION,
    kinds: BLUEPRINT_KINDS,
    maxBatch: MAX_BATCH,
    lines: [
      'catalog: 설계도 items -> 카탈로그 모듈+QA',
      'reward: silverAmount+receiptPrefix(+requiredRecord) -> 멱등 보상 모듈+QA',
      'assembly: 엔진 기본 블록 steps -> 조립 모듈+QA (찍기 전 바인딩 검증)',
      '배치는 all-or-nothing, 파일 쓰기는 호출 측 몫',
    ],
  };
}
