// PPP5 ppp_bag_contract_v49.js — PPP1~PPP4(가방) + OOO4(3D 장비 동기화) 통합 계약 검증
// 배정: PR #1 댓글 7914005697. 신규 독립 모듈, 본편 미연결.
//
// 병렬 제작 방식: PPP1~PPP4/OOO4를 import하지 않는다(아직 병렬 제작 중이라
// 파일·export가 확정되지 않았고, import하면 한 모듈의 미완성이 전체를 깨뜨린다).
// 대신 통합자가 각 모듈의 선언을 매니페스트(plain data)로 제출하고, PPP5는
// 그 매니페스트만으로 계약 충족 여부를 검증한다. 실제 모듈 파일 대조·본편
// 연결은 integration 단계, 실기기 표시는 device 단계의 별도 검증이다.
//
// 순수 ES, DOM/Math.random/외부 import 없음. 오염 입력은 descriptor 스냅샷으로
// fail-closed 처리한다(getter 미실행, sparse/프로토타입/거대수치 거부).
// 숫자·역할 배분은 테스트 가설이며 통합자가 매니페스트로 확정한다.

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-qa',
  integration: 'unverified',
  device: 'unverified',
});

// 통합 대상은 정확히 이 5개다. 누락·중복·추가 모듈은 모두 거부한다.
export const REQUIRED_MODULE_IDS = Object.freeze(['PPP1', 'PPP2', 'PPP3', 'PPP4', 'OOO4']);

// 능력(capability) 어휘 등록부. 매니페스트의 provides/requires는 이 안에서만 쓴다.
// 한 능력의 제공자는 정확히 1개 모듈이어야 한다(단일 진실 원천).
export const CAPABILITIES = Object.freeze([
  'bag_state',
  'inventory_items',
  'quick_slots',
  'equipped_state',
  'item_compare',
  'equip_3d_sync',
]);
// 통합 계약이 반드시 요구하는 핵심 능력. 나머지는 선택이다.
export const REQUIRED_CAPABILITIES = Object.freeze(['bag_state', 'equipped_state', 'equip_3d_sync']);

// 공유 어휘: 장비 12슬롯·등급. 모듈마다 다르게 선언하면 3D 동기화가 어긋나므로
// 매니페스트 shared가 이 정본과 정확히 일치해야 한다.
export const CANONICAL_EQUIP_SLOTS = Object.freeze([
  'weapon', 'offhand', 'helmet', 'shoulders', 'chest', 'gloves',
  'belt', 'boots', 'amulet', 'ring_left', 'ring_right', 'charm',
]);
export const CANONICAL_GRADES = Object.freeze(['common', 'rare', 'epic', 'legendary']);

// OOO4 3D 장비 동기화가 반드시 처리해야 하는 이벤트/액션.
export const SYNC_EVENTS = Object.freeze(['equip', 'unequip', 'swap', 'load', 'clear']);
export const SYNC_ACTIONS = Object.freeze(['attach', 'detach', 'replace', 'clear_all']);
// 동기화와 함께 원자 저장해야 하는 필드 어휘. equipped/inventory는 필수다.
export const ATOMIC_SAVE_FIELDS = Object.freeze([
  'equipped', 'inventory', 'quickSlots', 'claimedReceiptIds',
]);

const CONTRACT_VERSION = 'v49';
const MAX_FILE_VERSION = 49;
const MAX_EXPORTS = 64;
const MAX_QA_CASES = 100000;
const FILE_PATTERN = /^[a-z][a-z0-9_]*_v([0-9]{1,3})\.js$/;
const EXPORT_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
const CAPABILITY_SET = new Set(CAPABILITIES);
const MODULE_ID_SET = new Set(REQUIRED_MODULE_IDS);

// ---- descriptor 스냅샷 (getter 미실행, fail-closed) ----
// 허용 키 밖의 키·접근자·심볼 키·비열거 키·낯선 프로토타입은 전부 거부한다.
function snapObject(value, allowedKeys, requiredKeys = allowedKeys) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  if (Object.getOwnPropertySymbols(value).length > 0) return null;
  const allowed = new Set(allowedKeys);
  const out = {};
  for (const [key, desc] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
    if (!allowed.has(key)) return null;
    if (!('value' in desc)) return null; // accessor: 호출하지 않고 거부
    if (desc.enumerable !== true) return null;
    out[key] = desc.value;
  }
  for (const key of requiredKeys) {
    if (!(key in out)) return null;
  }
  return out;
}

// dense 배열만 허용한다. sparse 구멍·접근자 원소·추가 own 프로퍼티·
// Array 서브클래스는 거부한다. 원소 값 자체는 호출자가 다시 스냅샷한다.
function snapArray(value, maxLength) {
  if (!Array.isArray(value)) return null;
  if (Object.getPrototypeOf(value) !== Array.prototype) return null;
  if (Object.getOwnPropertySymbols(value).length > 0) return null;
  const descs = Object.getOwnPropertyDescriptors(value);
  const lenDesc = descs.length;
  if (!lenDesc || !('value' in lenDesc)) return null;
  const len = lenDesc.value;
  if (!Number.isSafeInteger(len) || len < 0 || len > maxLength) return null;
  for (const key of Object.keys(descs)) {
    if (key === 'length') continue;
    if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= len) return null;
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    const desc = descs[String(i)];
    if (!desc || !('value' in desc) || desc.enumerable !== true) return null; // sparse/accessor
    out.push(desc.value);
  }
  return out;
}

// 문자열 배열 스냅샷. 패턴 위반·길이 초과는 null, 중복은 호출자가 판정한다.
function snapStringArray(value, maxLength, pattern) {
  const arr = snapArray(value, maxLength);
  if (!arr) return null;
  for (const item of arr) {
    if (typeof item !== 'string' || item.length > 128) return null;
    if (pattern && !pattern.test(item)) return null;
  }
  return arr;
}

function isIntIn(v, min, max) {
  return Number.isSafeInteger(v) && v >= min && v <= max;
}
function hasDuplicate(arr) {
  return new Set(arr).size !== arr.length;
}
function sameSet(arr, canonical) {
  if (arr.length !== canonical.length) return false;
  const set = new Set(arr);
  return canonical.every((v) => set.has(v));
}

// ---- 모듈 선언 1건 검증 ----
const MODULE_KEYS = ['id', 'file', 'exports', 'provides', 'requires', 'verification', 'qa'];

function validateModuleDecl(raw, errors) {
  const m = snapObject(raw, MODULE_KEYS);
  if (!m) { errors.push('module-shape'); return null; }
  const tag = typeof m.id === 'string' ? m.id : '?';

  if (!MODULE_ID_SET.has(m.id)) errors.push(`module-id:${tag}`);

  const fileMatch = typeof m.file === 'string' && m.file.length <= 128
    ? FILE_PATTERN.exec(m.file) : null;
  if (!fileMatch || !isIntIn(Number(fileMatch[1]), 1, MAX_FILE_VERSION)) {
    errors.push(`module-file:${tag}`); // 경로 구분자·상위 참조·미래 버전 거부
  }

  const exportsList = snapStringArray(m.exports, MAX_EXPORTS, EXPORT_PATTERN);
  if (!exportsList || exportsList.length === 0) {
    errors.push(`module-exports:${tag}`);
  } else {
    if (hasDuplicate(exportsList)) errors.push(`module-exports-duplicate:${tag}`);
    // 모든 모듈은 검증 단계를 스스로 선언해야 한다(단계 분리 규약).
    if (!exportsList.includes('VERIFICATION_LEVELS')) {
      errors.push(`module-exports-no-verification-levels:${tag}`);
    }
  }

  const provides = snapStringArray(m.provides, CAPABILITIES.length, null);
  const requires = snapStringArray(m.requires, CAPABILITIES.length, null);
  if (!provides || provides.length === 0 || provides.some((c) => !CAPABILITY_SET.has(c))) {
    errors.push(`module-provides:${tag}`);
  } else if (hasDuplicate(provides)) {
    errors.push(`module-provides-duplicate:${tag}`);
  }
  if (!requires || requires.some((c) => !CAPABILITY_SET.has(c))) {
    errors.push(`module-requires:${tag}`);
  } else if (hasDuplicate(requires)) {
    errors.push(`module-requires-duplicate:${tag}`);
  }
  if (provides && requires && requires.some((c) => provides.includes(c))) {
    errors.push(`module-self-require:${tag}`);
  }

  // 단계 분리: 이 계약은 module QA까지만 인정한다. integration/device를
  // verified로 주장하는 매니페스트는 과대 주장으로 거부한다.
  const ver = snapObject(m.verification, ['module', 'integration', 'device']);
  if (!ver) {
    errors.push(`module-verification-shape:${tag}`);
  } else {
    if (ver.module !== 'module-qa') errors.push(`module-verification-module:${tag}`);
    if (ver.integration !== 'unverified' || ver.device !== 'unverified') {
      errors.push(`stage-overclaim:${tag}`);
    }
  }

  const qa = snapObject(m.qa, ['passed', 'failed']);
  if (!qa || !isIntIn(qa.passed, 1, MAX_QA_CASES) || !isIntIn(qa.failed, 0, MAX_QA_CASES)) {
    errors.push(`module-qa-shape:${tag}`); // 거대수치·비정수·음수 거부
  } else if (qa.failed !== 0) {
    errors.push(`module-qa-failed:${tag}`);
  }

  if (!MODULE_ID_SET.has(m.id) || !provides || !requires) return null;
  return { id: m.id, file: m.file, provides, requires };
}

// ---- 매니페스트 전체 검증 ----
// 입력: { contractVersion, modules[5], shared{equipSlots,grades},
//         sync{sourceModule,targetModule,events,actions,idempotent,atomicSaveFields} }
export function validateManifest(input) {
  const errors = [];
  const root = snapObject(input, ['contractVersion', 'modules', 'shared', 'sync']);
  if (!root) return { ok: false, errors: ['manifest-shape'] };
  if (root.contractVersion !== CONTRACT_VERSION) errors.push('contract-version');

  const rawModules = snapArray(root.modules, REQUIRED_MODULE_IDS.length);
  const decls = [];
  if (!rawModules || rawModules.length !== REQUIRED_MODULE_IDS.length) {
    errors.push('modules-count');
  } else {
    for (const raw of rawModules) {
      const decl = validateModuleDecl(raw, errors);
      if (decl) decls.push(decl);
    }
    const ids = decls.map((d) => d.id);
    if (hasDuplicate(ids)) errors.push('modules-duplicate');
    for (const id of REQUIRED_MODULE_IDS) {
      if (!ids.includes(id)) errors.push(`modules-missing:${id}`);
    }
    const files = decls.map((d) => d.file).filter((f) => typeof f === 'string');
    if (hasDuplicate(files)) errors.push('modules-duplicate-file');
  }

  // 능력 제공자 대조: 핵심 능력 커버, 중복 제공 금지, 요구 충족, 순환 금지.
  const providerOf = new Map();
  for (const decl of decls) {
    for (const cap of decl.provides) {
      if (providerOf.has(cap)) errors.push(`capability-duplicate-provider:${cap}`);
      else providerOf.set(cap, decl.id);
    }
  }
  for (const cap of REQUIRED_CAPABILITIES) {
    if (!providerOf.has(cap)) errors.push(`capability-missing:${cap}`);
  }
  // OOO4는 3D 장비 동기화 담당이므로 equip_3d_sync를 직접 제공해야 한다.
  if (providerOf.has('equip_3d_sync') && providerOf.get('equip_3d_sync') !== 'OOO4') {
    errors.push('capability-ooo4-not-sync-provider');
  }
  const edges = new Map(decls.map((d) => [d.id, []])); // 제공자 -> 요구자
  for (const decl of decls) {
    for (const cap of decl.requires) {
      const provider = providerOf.get(cap);
      if (!provider) errors.push(`capability-unsatisfied:${decl.id}:${cap}`);
      else if (provider !== decl.id) edges.get(provider).push(decl.id);
    }
  }
  const order = topoOrder(edges);
  if (decls.length === REQUIRED_MODULE_IDS.length && !order) {
    errors.push('capability-cycle');
  }

  // 공유 어휘 정본 일치.
  const shared = snapObject(root.shared, ['equipSlots', 'grades']);
  if (!shared) {
    errors.push('shared-shape');
  } else {
    const slots = snapStringArray(shared.equipSlots, CANONICAL_EQUIP_SLOTS.length, null);
    if (!slots || hasDuplicate(slots) || !sameSet(slots, CANONICAL_EQUIP_SLOTS)) {
      errors.push('shared-equip-slots');
    }
    const grades = snapStringArray(shared.grades, CANONICAL_GRADES.length, null);
    if (!grades || hasDuplicate(grades) || !sameSet(grades, CANONICAL_GRADES)) {
      errors.push('shared-grades');
    }
  }

  // 3D 동기화 계약: 원본은 equipped_state 제공자, 대상은 OOO4.
  const sync = snapObject(root.sync, [
    'sourceModule', 'targetModule', 'events', 'actions', 'idempotent', 'atomicSaveFields',
  ]);
  if (!sync) {
    errors.push('sync-shape');
  } else {
    if (!MODULE_ID_SET.has(sync.sourceModule)
      || providerOf.get('equipped_state') !== sync.sourceModule) {
      errors.push('sync-source');
    }
    if (sync.targetModule !== 'OOO4') errors.push('sync-target');
    if (sync.sourceModule === sync.targetModule) errors.push('sync-self');
    const events = snapStringArray(sync.events, SYNC_EVENTS.length, null);
    if (!events || hasDuplicate(events) || !sameSet(events, SYNC_EVENTS)) {
      errors.push('sync-events');
    }
    const actions = snapStringArray(sync.actions, SYNC_ACTIONS.length, null);
    if (!actions || hasDuplicate(actions) || !sameSet(actions, SYNC_ACTIONS)) {
      errors.push('sync-actions');
    }
    // 재연결·중복 이벤트에서 장비가 겹쳐 붙지 않으려면 멱등해야 한다.
    if (sync.idempotent !== true) errors.push('sync-not-idempotent');
    const fields = snapStringArray(sync.atomicSaveFields, ATOMIC_SAVE_FIELDS.length, null);
    if (!fields || hasDuplicate(fields)
      || fields.some((f) => !ATOMIC_SAVE_FIELDS.includes(f))
      || !fields.includes('equipped') || !fields.includes('inventory')) {
      errors.push('sync-atomic-save-fields');
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    summary: {
      contractVersion: CONTRACT_VERSION,
      moduleCount: decls.length,
      capabilities: [...providerOf.keys()].sort(),
      providerOf: Object.fromEntries([...providerOf.entries()].sort()),
      integrationOrder: order,
    },
  };
}

// 결정적 위상 정렬(Kahn, 동률은 REQUIRED_MODULE_IDS 순서). 순환이면 null.
function topoOrder(edges) {
  const indegree = new Map(REQUIRED_MODULE_IDS.map((id) => [id, 0]));
  for (const targets of edges.values()) {
    for (const target of targets) {
      if (indegree.has(target)) indegree.set(target, indegree.get(target) + 1);
    }
  }
  const rank = new Map(REQUIRED_MODULE_IDS.map((id, i) => [id, i]));
  const ready = REQUIRED_MODULE_IDS.filter((id) => indegree.get(id) === 0);
  const out = [];
  while (ready.length > 0) {
    ready.sort((a, b) => rank.get(a) - rank.get(b));
    const id = ready.shift();
    out.push(id);
    for (const target of edges.get(id) || []) {
      indegree.set(target, indegree.get(target) - 1);
      if (indegree.get(target) === 0) ready.push(target);
    }
  }
  return out.length === REQUIRED_MODULE_IDS.length ? out : null;
}

// ---- 통합 계획 ----
// 매니페스트가 유효해도 integration/device는 여전히 미검증이다. 이 함수는
// 다음 단계 체크리스트만 만들 뿐, 검증 완료를 주장하지 않는다.
export function planIntegration(input) {
  const result = validateManifest(input);
  if (!result.ok) return { ok: false, errors: result.errors };
  return {
    ok: true,
    errors: [],
    integrationOrder: result.summary.integrationOrder,
    readyForIntegration: true,
    integrationVerified: false,
    deviceVerified: false,
    verification: VERIFICATION_LEVELS,
    stages: [
      {
        stage: 'module',
        status: 'module-qa',
        checklist: [
          'PPP1~PPP4·OOO4 매니페스트 계약 충족(PPP5 검증)',
          '각 모듈 Node QA 실패 0건 선언 대조',
        ],
      },
      {
        stage: 'integration',
        status: 'unverified',
        checklist: [
          '실제 모듈 파일·export를 매니페스트 선언과 대조',
          'integrationOrder 순서로 본편 연결',
          '장착/해제/교체/로드/초기화 시 OOO4 3D 동기화 멱등 확인',
          'equipped·inventory 원자 저장 후 재로드 일치 확인',
        ],
      },
      {
        stage: 'device',
        status: 'unverified',
        checklist: [
          '실기기(iPhone Safari)에서 가방 화면·3D 장비 표시 확인',
          '재연결 후 장비 중복 부착 없음 확인',
        ],
      },
    ],
  };
}

// 통합자용 예시 매니페스트(가설). 매번 새 복사본을 돌려준다.
export function sampleManifest() {
  const decl = (id, file, exportsList, provides, requires, passed) => ({
    id,
    file,
    exports: exportsList,
    provides,
    requires,
    verification: { module: 'module-qa', integration: 'unverified', device: 'unverified' },
    qa: { passed, failed: 0 },
  });
  return {
    contractVersion: CONTRACT_VERSION,
    modules: [
      decl('PPP1', 'ppp1_bag_layout_v49.js',
        ['VERIFICATION_LEVELS', 'planBagLayout'], ['bag_state'], [], 24),
      decl('PPP2', 'ppp2_bag_inventory_v49.js',
        ['VERIFICATION_LEVELS', 'planInventory'], ['inventory_items'], ['bag_state'], 31),
      decl('PPP3', 'ppp3_bag_quickslot_v49.js',
        ['VERIFICATION_LEVELS', 'planQuickSlots'], ['quick_slots'], ['inventory_items'], 27),
      decl('PPP4', 'ppp4_bag_equip_compare_v49.js',
        ['VERIFICATION_LEVELS', 'planEquipCompare'],
        ['equipped_state', 'item_compare'], ['inventory_items'], 29),
      decl('OOO4', 'ooo4_equip_3d_sync_v49.js',
        ['VERIFICATION_LEVELS', 'planEquip3dSync'], ['equip_3d_sync'], ['equipped_state'], 22),
    ],
    shared: {
      equipSlots: [...CANONICAL_EQUIP_SLOTS],
      grades: [...CANONICAL_GRADES],
    },
    sync: {
      sourceModule: 'PPP4',
      targetModule: 'OOO4',
      events: [...SYNC_EVENTS],
      actions: [...SYNC_ACTIONS],
      idempotent: true,
      atomicSaveFields: ['equipped', 'inventory'],
    },
  };
}
