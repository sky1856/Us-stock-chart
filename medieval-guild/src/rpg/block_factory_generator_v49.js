// block_factory_generator_v49.js — 블록공장 제너레이터 (신규, 본편 미연결)
//
// 설계도(blueprint) 1건을 넣으면 규격 모듈 1개 + 독립 QA 1개를 결정론적으로
// 찍어낸다. 공장처럼 찍되, 찍힌 모듈이 매번 같은 반례에 걸리지 않도록
// 템플릿에 규약을 박아둔다:
// - 입력은 descriptor 스냅샷으로만 읽고 getter를 실행하지 않는다.
// - 보상 중복 재실행은 paid:0 (+requested 별도), 잔액 불변.
// - 은화 장부 정본은 정수 단위·십진 문자열이며, 보상 템플릿은 자체
//   연산 복제 없이 공용 코어 planSilverLedgerCommit 한 경로만 쓴다.
//   화면 표시는 정수 내림으로 분리한다. (DOT #438/#442/#449 지적 반영)
// - 영수증 키는 내부 고정 생성, 외부 receiptId 주입 거부, 타 시스템 영수증
//   무시·자기 네임스페이스 위조 거부, 장부 상한 선검사.
// - 조립형은 찍기 전에 deps로 주입된 조립 엔진으로 바인딩을 검증한다.
//   블록 간 직접 import 대신 common_module_core_v49 import 또는
//   deps 주입만 쓴다(CHOCO 규격). deps가 없으면 fail-closed.
// - 찍힌 모듈은 BLOCK_META freeze(id·version·deps·kind)를 선언하고,
//   카탈로그·보상·조립 템플릿 모두 같은 잔액·재시도 계약 QA를 가진다.
// 순수 ES module: DOM/Math.random/네트워크/파일시스템 접근 없음.
// 파일 쓰기는 호출 측(통합자) 몫이며, 이 모듈은 파일 내용만 반환한다.
// 파일 예약·쓰기 정책(DOT #449 P0): 자기 엔진/공용 코어/조립 엔진 등
// 기존 엔진·함수·QA 네임스페이스의 fileBase는 설계도 단계에서 거부한다
// (예: dark_muse_engine_automation_v50). 호출 측이 아는 기존 파일은
// deps.existingPaths/reservedPaths/existingFileBases/reservedFileBases로
// 주입하면 모듈·QA 경로 모두 대조해 거부한다. 생성 파일의 기본 쓰기
// 정책은 신규 파일-only(create-only, 기존 파일 덮어쓰기 금지)이며,
// 기존 파일을 덮으려면 호출 측 러너가 검증된 per-file 쓰기 영수증
// (proven write receipt) 또는 신뢰된 소유권/승인 매니페스트를 별도로
// 확인해야 한다(WRITE_POLICY). 순수 계획이 만든 pending 예약(claim)은
// 소유권이 아니며, 거부·no-write는 overwrite 증거를 만들지 않는다.

import {
  VERIFICATION_LEVELS, snapshotData, isPlainObject, isId, isInt,
  isFiniteNumber, isKoreanLabel, fail, validateUniqueCatalog,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = 'block_factory_generator';
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: MODULE_VERSION,
  deps: Object.freeze(['common_module_core']),
  kind: 'pure',
});
export const FACTORY_VERSION = 'block-factory-v49.4';
// Node 20 ESM 계약: .js 모듈/QA는 scoped package.json의
// "type": "module" 범위 안에서만 실행된다(없으면 import SyntaxError).
// medieval-guild/ 루트에는 package.json이 없고, 모듈은
// medieval-guild/src/rpg/package.json, QA는
// medieval-guild/qa/package.json 범위에 각각 놓는 것을 전제로 한다.
// 정본은 ESM_PACKAGE_PATHS 배열이다.
export const ESM_PACKAGE_PATHS = Object.freeze(['medieval-guild/src/rpg/package.json', 'medieval-guild/qa/package.json']);
// @deprecated 하위호환용 단일 상수. 모듈 범위(src/rpg)만 가리키므로
// QA 범위까지 필요하면 ESM_PACKAGE_PATHS를 쓴다.
export const ESM_PACKAGE_PATH = ESM_PACKAGE_PATHS[0];
export const BLUEPRINT_KINDS = Object.freeze(['catalog', 'reward', 'assembly']);
export const MAX_BATCH = 50;
// 예약 fileBase: 기존 엔진/코어/공장 파일, 엔진·QA 네임스페이스,
// 공개 함수 이름의 snake_case 형태. 패턴 예약은 접두/접미 규칙으로
// 미래 버전 파일(dark_muse_engine_* 등)까지 함께 막는다.
export const RESERVED_FILE_BASES = Object.freeze([
  'common_module_core_v49', 'block_assembly_engine_v49',
  'block_factory_generator_v49', 'dark_muse_engine_automation_v50',
  'common_module_core', 'block_assembly_engine', 'block_factory_generator',
  'dark_muse_engine_automation', 'package', 'index',
  'validate_blueprint', 'generate_block_module', 'generate_batch',
  'describe_factory', 'run_automation', 'plan_automation_run',
  'execute_automation_run', 'confirm_automation_completion',
  'fingerprint_blueprint', 'fingerprint_file_content',
]);
const RESERVED_FILE_BASE_PATTERNS = Object.freeze([
  /^dark_muse_engine(_|$)/,
  /^dark_choco(_|$)/,
  /^block_(factory|assembly)(_|$)/,
  /^common_module_core(_|$)/,
  /^test_/, // QA 네임스페이스(test_<fileBase>.js)와 충돌 방지
  /_engine(_v\d+)?$/, // 엔진 네임스페이스
]);
// 기본 쓰기 정책: 신규 파일만 만든다. 기존 파일 덮어쓰기는 이 공장이
// 승인하지 않으며, 러너가 (a) 실제로 쓰고 내용 검증까지 마친 파일별
// 영수증(proven per-file write receipt: id·경로·내용 지문) 또는
// (b) 신뢰된 소유권/승인 매니페스트(id·경로·revision 일치)를 확인한
// 경우에만 예외로 허용한다. 계획 단계의 pending 예약(claim)·거부된
// 실행·쓰지 않은 파일은 어떤 경우에도 overwrite 증거가 되지 않는다.
// create-only 쓰기는 기존 파일이 있으면 원자적으로 실패해야 하고
// (truncate 금지), overwrite-owned 쓰기도 실패 시 기존 내용을
// 잘라내지 않아야 한다(임시 파일+rename 등 러너 책임).
export const WRITE_POLICY = Object.freeze({
  mode: 'new-file-only',
  writeMode: 'create-only',
  overwriteExisting: false,
  overwriteRequires: 'proven-per-file-write-receipt-or-trusted-manifest',
  pendingClaimIsOwnership: false,
  deniedOrNoWriteGrantsOverwrite: false,
  atomicCreateOnly: true,
  truncateOnFailure: false,
});

function ownDataValue(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  const d = Object.getOwnPropertyDescriptor(obj, key);
  return d && 'value' in d ? d.value : undefined;
}

// deps로 주입된 기존/예약 목록을 descriptor로만 읽는다(getter 미실행).
// 배열이 아니거나 문자열이 아닌 항목이 섞이면 null(fail-closed).
function injectedStringSet(deps, keys) {
  const out = new Set();
  for (const key of keys) {
    const value = ownDataValue(deps, key);
    if (value === undefined) continue;
    // 배열도 descriptor 스냅샷으로만 읽어 던지는 getter를 실행하지 않는다.
    const snap = snapshotData(value, { maxArrayLength: 10000 });
    if (!snap.ok || !Array.isArray(snap.value)
      || !snap.value.every((item) => typeof item === 'string' && item.length <= 300)) {
      return null;
    }
    for (const item of snap.value) out.add(item);
  }
  return out;
}

export function isReservedFileBase(fileBase, deps) {
  if (typeof fileBase !== 'string') return true;
  if (RESERVED_FILE_BASES.includes(fileBase)
    || RESERVED_FILE_BASE_PATTERNS.some((pattern) => pattern.test(fileBase))) {
    return true;
  }
  const bases = injectedStringSet(deps, ['existingFileBases', 'reservedFileBases']);
  if (bases === null) return true;
  if (bases.has(fileBase)) return true;
  const paths = injectedStringSet(deps, ['existingPaths', 'reservedPaths']);
  if (paths === null) return true;
  return paths.has(`medieval-guild/src/rpg/${fileBase}.js`)
    || paths.has(`medieval-guild/qa/test_${fileBase}.js`);
}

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

// 조립 엔진은 직접 import하지 않고 deps로 주입받는다.
// deps = { createBuiltinRegistry, planAssembly } (조립 엔진 모듈).
function assemblyDeps(deps) {
  if (!deps || typeof deps !== 'object') return null;
  const read = (key) => {
    const d = Object.getOwnPropertyDescriptor(deps, key);
    return d && 'value' in d && typeof d.value === 'function' ? d.value : null;
  };
  const createBuiltinRegistry = read('createBuiltinRegistry');
  const planAssembly = read('planAssembly');
  return createBuiltinRegistry && planAssembly
    ? { createBuiltinRegistry, planAssembly } : null;
}

function validateAssemblyBlueprint(bp, deps) {
  if (!Array.isArray(bp.steps) || bp.steps.length === 0 || bp.steps.length > 64) {
    return fail('blueprint-steps');
  }
  const engine = assemblyDeps(deps);
  if (!engine) return fail('deps-missing');
  const registry = engine.createBuiltinRegistry();
  if (!registry.ok) return fail('factory-registry');
  const planned = engine.planAssembly(registry, bp.steps);
  if (!planned.ok) return fail('blueprint-assembly', { inner: planned.reason });
  return { ok: true };
}

export function validateBlueprint(raw, deps) {
  const snap = snapshotData(raw, { maxArrayLength: 1000, maxDepth: 8 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('blueprint-shape');
  const bp = snap.value;
  if (!isId(bp.id) || !isKoreanLabel(bp.labelKo) || !BLUEPRINT_KINDS.includes(bp.kind)) {
    return fail('blueprint-shape');
  }
  const fileBase = bp.fileBase ?? `${bp.id}_v49`;
  if (typeof fileBase !== 'string' || !FILE_BASE.test(fileBase)) {
    return fail('blueprint-file');
  }
  // 자기 엔진·기존 파일·함수/QA 네임스페이스 예약: 생성 대상이 기존
  // 파일을 덮는 설계도는 여기서 거부한다(DOT #449 P0).
  if (isReservedFileBase(fileBase, deps)) {
    return fail('blueprint-file-reserved', { fileBase });
  }
  const normalized = { ...bp, fileBase };
  const checked = bp.kind === 'catalog' ? validateCatalogBlueprint(normalized)
    : bp.kind === 'reward' ? validateRewardBlueprint(normalized)
      : validateAssemblyBlueprint(normalized, deps);
  if (!checked.ok) return checked;
  return { ok: true, blueprint: normalized };
}

function catalogModule(bp) {
  return `${header(bp, '카탈로그')}
import {
  VERIFICATION_LEVELS, snapshotData, isPlainObject, isId, isKoreanLabel, fail,
  validateUniqueCatalog, parseSilverBalance,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = ${JSON.stringify(bp.id)};
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION,
  deps: Object.freeze(['common_module_core']), kind: 'pure',
});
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

// 조회(query) 전용: 잔액을 받아도 상태변경 없이 그대로 돌려준다.
// silverDelta 같은 상태변경 입력은 거부한다.
export function planLookup(raw) {
  const snap = snapshotData(raw);
  if (!snap.ok || !isPlainObject(snap.value)) return fail('lookup-shape');
  if (snap.value.silverDelta !== undefined || snap.value.deltaUnits !== undefined
    || snap.value.effect !== undefined) return fail('effect-not-allowed');
  const item = getItem(snap.value.id);
  if (!item) return fail('unknown-id');
  const result = { ok: true, item, paid: 0 };
  if (snap.value.silver !== undefined || snap.value.silverText !== undefined
    || snap.value.silverUnits !== undefined) {
    const balance = parseSilverBalance(snap.value);
    if (!balance.ok) return balance;
    result.silverUnits = balance.silverUnits;
    result.silverText = balance.silverText;
    result.silverDisplay = balance.silverDisplay;
  }
  return result;
}
`;
}

function catalogQa(bp) {
  const first = bp.items[0];
  return `import assert from 'node:assert/strict';
import { BLOCK_META, CATALOG, validateCatalog, getItem, listItems, planLookup } from '../src/rpg/${bp.fileBase}.js';
import { validateMobileWithinDesktop, validateSaveCapacity } from '../src/rpg/common_module_core_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(\`ok \${pass} - \${name}\`); };

t('BLOCK_META 규격', () => {
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.kind, 'pure');
});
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
t('잔액·재시도 계약: 조회는 잔액 불변, 반복 조회 결정론', () => {
  const input = { id: ${JSON.stringify(first.id)}, silverText: '287.20896' };
  const a = planLookup(input);
  const b = planLookup(input);
  assert.deepEqual(a, b);
  assert.equal(a.paid, 0);
  assert.equal(a.silverText, '287.20896');
  assert.equal(a.silverDisplay, 287);
  assert.equal(planLookup({ ...input, silverDelta: 10 }).reason, 'effect-not-allowed');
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
t('저장·모바일 예산', () => {
  assert.equal(validateSaveCapacity({ serialized: JSON.stringify(CATALOG), receiptIds: [] }).ok, true);
  assert.equal(validateMobileWithinDesktop({ meshes: 3 }, { meshes: 10 }, ['meshes']).ok, true);
  assert.equal(validateMobileWithinDesktop({ meshes: 11 }, { meshes: 10 }, ['meshes']).ok, false);
});
console.log(\`PASS \${pass}\`);
`;
}

function rewardModule(bp) {
  return `${header(bp, '보상')}
import {
  VERIFICATION_LEVELS, LEDGER_CAP, snapshotData, isPlainObject, fail,
  planSilverLedgerCommit, hasExternalReceiptId,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = ${JSON.stringify(bp.id)};
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION,
  deps: Object.freeze(['common_module_core']), kind: 'pure',
});
export const LABEL_KO = ${JSON.stringify(bp.labelKo)};
export const SILVER_AMOUNT = ${bp.silverAmount};
export const RECEIPT_PREFIX = ${JSON.stringify(bp.receiptPrefix)};
export const REQUIRED_RECORD = ${JSON.stringify(bp.requiredRecord ?? null)};

// planClaim({silver|silverText|silverUnits, receiptIds, records?, eventId})
// 은화·장부 연산은 복제하지 않고 공용 코어 planSilverLedgerCommit
// 한 경로만 쓴다. 중복 재실행: paid 0, requested 별도, 잔액·장부 불변.
// commit을 실제 저장 한 번으로 원자 반영하고, 저장 실패 시 옛 상태가
// 정본이며 같은 eventId 재시도는 같은 커밋, 저장 후 재시도는 중복이다.
export function planClaim(raw) {
  if (hasExternalReceiptId(raw)) return fail('external-receipt-id');
  const snap = snapshotData(raw, { maxArrayLength: 100000 });
  if (!snap.ok || !isPlainObject(snap.value)) return fail('claim-shape');
  const { receiptIds, records = [], eventId } = snap.value;
  if (!Array.isArray(receiptIds) || !Array.isArray(records)) return fail('claim-shape');
  if (REQUIRED_RECORD && !records.includes(REQUIRED_RECORD)) {
    return fail('required-record-missing', { paid: 0, requested: SILVER_AMOUNT });
  }
  const committed = planSilverLedgerCommit({
    silver: snap.value.silver,
    silverText: snap.value.silverText,
    silverUnits: snap.value.silverUnits,
    deltaSilver: SILVER_AMOUNT,
    receiptIds,
    receipt: { prefix: RECEIPT_PREFIX, parts: [eventId] },
    cap: LEDGER_CAP,
  });
  if (!committed.ok) return { ...committed, paid: 0, requested: SILVER_AMOUNT };
  return {
    ...committed,
    requested: SILVER_AMOUNT,
    receiptId: committed.transactionId,
    atomicSave: 'commit(silverUnits+silverText+nextReceiptIds)를 한 번의 저장으로 원자 반영한다.',
  };
}
`;
}

function rewardQa(bp) {
  const records = bp.requiredRecord ? `, records: [${JSON.stringify(bp.requiredRecord)}]` : '';
  return `import assert from 'node:assert/strict';
import { BLOCK_META, planClaim, SILVER_AMOUNT } from '../src/rpg/${bp.fileBase}.js';
import { validateMobileWithinDesktop, validateSaveCapacity } from '../src/rpg/common_module_core_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(\`ok \${pass} - \${name}\`); };

t('BLOCK_META 규격', () => {
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.kind, 'pure');
});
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
t('잔액·재시도 계약: 소수 정본 보존·저장 실패 재시도 동일 커밋', () => {
  const r = planClaim({ silverText: '287.20896', receiptIds: [], eventId: 'evt_2'${records} });
  assert.equal(r.ok, true);
  assert.equal(r.nextSilverText, String(287.20896 + SILVER_AMOUNT));
  assert.equal(r.nextSilverDisplay, Math.floor(287.20896 + SILVER_AMOUNT));
  const retry = planClaim({ silverText: '287.20896', receiptIds: [], eventId: 'evt_2'${records} });
  assert.deepEqual(retry.commit, r.commit);
  const saved = JSON.parse(JSON.stringify({ silverText: r.commit.silverText, receiptIds: r.commit.receiptIds }));
  const again = planClaim({ ...saved, eventId: 'evt_2'${records} });
  assert.equal(again.duplicate, true);
  assert.equal(again.paid, 0);
  assert.equal(again.nextSilverText, r.nextSilverText);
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
t('저장·모바일 예산', () => {
  const r = planClaim({ silverText: '287.20896', receiptIds: [], eventId: 'evt_5'${records} });
  assert.equal(validateSaveCapacity({ serialized: JSON.stringify(r.commit), receiptIds: r.nextReceiptIds }).ok, true);
  assert.equal(validateMobileWithinDesktop({ meshes: 3 }, { meshes: 10 }, ['meshes']).ok, true);
});
console.log(\`PASS \${pass}\`);
`;
}

function assemblyModule(bp) {
  return `${header(bp, '조립')}
import {
  VERIFICATION_LEVELS, fail, createLifecycleBlock,
} from './common_module_core_v49.js';

export { VERIFICATION_LEVELS };
export const MODULE_ID = ${JSON.stringify(bp.id)};
export const MODULE_VERSION = 49;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION,
  deps: Object.freeze(['common_module_core', 'block_assembly_engine']),
  kind: 'lifecycle',
});
export const LABEL_KO = ${JSON.stringify(bp.labelKo)};
export const STEPS = Object.freeze(${JSON.stringify(bp.steps, null, 2)});

// 조립 엔진은 직접 import하지 않고 deps로 주입받는다.
// deps = { createBuiltinRegistry, planAssembly, runAssembly, describeAssembly }
function engineOf(deps) {
  if (!deps || typeof deps !== 'object') return null;
  const read = (key) => {
    const d = Object.getOwnPropertyDescriptor(deps, key);
    return d && 'value' in d && typeof d.value === 'function' ? d.value : null;
  };
  const engine = {
    createBuiltinRegistry: read('createBuiltinRegistry'),
    planAssembly: read('planAssembly'),
    runAssembly: read('runAssembly'),
    describeAssembly: read('describeAssembly'),
  };
  return Object.values(engine).every(Boolean) ? engine : null;
}

function registryOf(engine) {
  const built = engine.createBuiltinRegistry();
  return built.ok ? built.registry : null;
}

export function plan(deps) {
  const engine = engineOf(deps);
  if (!engine) return fail('deps-missing');
  const reg = registryOf(engine);
  return reg ? engine.planAssembly(reg, STEPS) : fail('registry-shape');
}

export function describe(deps) {
  const engine = engineOf(deps);
  if (!engine) return fail('deps-missing');
  const reg = registryOf(engine);
  return reg ? engine.describeAssembly(reg, { steps: STEPS }) : fail('registry-shape');
}

// run(input, context, deps): 단계 실패 시 은화·영수증 원자 롤백,
// 중복 거래 paid 0, 정본 잔액 커밋은 엔진+공용 코어가 보장한다.
export function run(input, context, deps) {
  const engine = engineOf(deps);
  if (!engine) return fail('deps-missing');
  const reg = registryOf(engine);
  if (!reg) return fail('registry-shape');
  const planned = engine.planAssembly(reg, STEPS);
  if (!planned.ok) return planned;
  return engine.runAssembly(reg, planned.plan, input ?? {}, context ?? {});
}

// 생명주기 래퍼: init/update/dispose 멱등, dispose 누수 0.
export function createAssembly(deps) {
  return createLifecycleBlock(
    { id: MODULE_ID, version: MODULE_VERSION, deps: [...BLOCK_META.deps], kind: 'lifecycle' },
    {
      init(ctx) {
        if (!engineOf(deps)) return fail('deps-missing');
        ctx.onDispose(() => {});
        return { ok: true };
      },
      update(raw) {
        const input = raw && typeof raw === 'object' ? raw : {};
        return run(input.input ?? {}, input.context ?? {}, deps);
      },
    },
  );
}
`;
}

function assemblyQa(bp) {
  return `import assert from 'node:assert/strict';
import { BLOCK_META, plan, describe, run, createAssembly, STEPS } from '../src/rpg/${bp.fileBase}.js';
import * as engine from '../src/rpg/block_assembly_engine_v49.js';
import { validateMobileWithinDesktop, validateSaveCapacity } from '../src/rpg/common_module_core_v49.js';

let pass = 0;
const t = (name, fn) => { fn(); pass += 1; console.log(\`ok \${pass} - \${name}\`); };

t('BLOCK_META·deps 없으면 fail-closed', () => {
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(BLOCK_META.kind, 'lifecycle');
  assert.equal(plan().reason, 'deps-missing');
  assert.equal(run({}, {}).reason, 'deps-missing');
});
t('조립 계획 검증', () => {
  assert.equal(plan(engine).ok, true);
  assert.equal(describe(engine).lines.length, STEPS.length);
});
t('입력 없으면 실패해도 잔액 불변', () => {
  const r = run({}, { silverText: '287.20896', receiptIds: [] }, engine);
  if (!r.ok) assert.equal(r.silverText, '287.20896');
});
t('생명주기 멱등·dispose 누수 0', () => {
  const made = createAssembly(engine);
  assert.equal(made.ok, true);
  const life = made.block;
  assert.equal(life.init({}).ok, true);
  assert.equal(life.init({}).already, true);
  assert.equal(life.dispose().ok, true);
  assert.equal(life.resourceCount(), 0);
  assert.equal(life.dispose().already, true);
});
t('저장·모바일 예산', () => {
  assert.equal(validateSaveCapacity({ serialized: JSON.stringify(STEPS), receiptIds: [] }).ok, true);
  assert.equal(validateMobileWithinDesktop({ meshes: 3 }, { meshes: 10 }, ['meshes']).ok, true);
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
export function generateBlockModule(rawBlueprint, deps) {
  const checked = validateBlueprint(rawBlueprint, deps);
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
      writePolicy: WRITE_POLICY.mode,
      verification: VERIFICATION_LEVELS,
    }),
    files: Object.freeze([
      Object.freeze({
        path: modulePath, content: buildModule(bp),
        writeMode: WRITE_POLICY.writeMode, overwrite: false,
      }),
      Object.freeze({
        path: qaPath, content: buildQa(bp),
        writeMode: WRITE_POLICY.writeMode, overwrite: false,
      }),
    ]),
  };
}

// 배치 찍기: 하나라도 불량이거나 id·파일이 겹치면 전부 거부(all-or-nothing).
export function generateBatch(rawBlueprints, deps) {
  const snap = snapshotData(rawBlueprints, { maxArrayLength: MAX_BATCH, maxDepth: 8 });
  if (!snap.ok || !Array.isArray(snap.value) || snap.value.length === 0) {
    return fail('batch-shape');
  }
  const results = [];
  const ids = new Set();
  const paths = new Set();
  for (const raw of snap.value) {
    const generated = generateBlockModule(raw, deps);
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
    reservedFileBases: RESERVED_FILE_BASES,
    writePolicy: WRITE_POLICY,
    lines: [
      'catalog: 설계도 items -> 카탈로그 모듈+QA',
      'reward: silverAmount+receiptPrefix(+requiredRecord) -> 멱등 보상 모듈+QA',
      'assembly: 엔진 기본 블록 steps -> 조립 모듈+QA (deps 주입 엔진으로 찍기 전 바인딩 검증)',
      '배치는 all-or-nothing, 파일 쓰기는 호출 측 몫',
      '예약 fileBase(자기 엔진·코어·함수/QA 네임스페이스·deps 주입 기존 파일)는 blueprint-file-reserved로 거부',
      '기본 쓰기 정책 new-file-only(원자 create-only, truncate 금지): 기존 파일은 검증된 per-file 쓰기 영수증 또는 신뢰된 소유권/승인 매니페스트 없이 덮지 않음; pending 예약(claim)·거부·no-write는 overwrite 증거 아님',
      'Node 20 실행 전제: scoped package.json(src/rpg·qa) type=module (ESM 범위, ESM_PACKAGE_PATHS)',
    ],
  };
}
