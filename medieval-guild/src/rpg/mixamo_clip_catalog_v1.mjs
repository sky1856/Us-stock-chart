// mixamo_clip_catalog_v1.mjs
// Mixamo 클립 "카탈로그 계약"만 정의한다.
// 실제 Mixamo 파일 보유/다운로드/라이선스 상태를 주장하지 않는다.
// 순수 함수, 결정론, 네트워크/DOM/파일시스템 접근 없음.

export const MODULE_ID = 'mixamo_clip_catalog_v1';
export const VERSION = '1.0.2';

export const BLOCK_META = Object.freeze({
  id: MODULE_ID,
  version: VERSION,
  block: 'mixamo_clip_catalog_v1',
  kind: 'pure-logic',
  deterministic: true,
  usesRandom: false,
  network: false,
  dom: false,
  fileSystem: false,
  assetOwnershipClaim: false,
  assetStatus: 'catalog-only-not-verified',
  dependencies: Object.freeze([]),
});

export const GAME_ACTIONS = Object.freeze([
  'idle', 'walk', 'run', 'sprint', 'attack', 'heavyAttack', 'block',
  'hit', 'death', 'roll', 'jump', 'interact', 'talk',
  'torchIdle', 'torchWalk', 'cast', 'bowShoot', 'climb', 'swim',
  'sit', 'victory',
]);

// 정규 직업 4종. 'archer'는 입력 alias일 뿐 정규 직업이 아니며,
// 모든 경계(descriptor/classes/resolve/find)에서 'ranger'로 정규화된다.
export const CHARACTER_CLASSES = Object.freeze([
  'warrior', 'mage', 'rogue', 'ranger',
]);
export const CLASS_ALIASES = Object.freeze({ archer: 'ranger' });

// 확장 예약 직업. 정규 직업이 아니므로 모든 경계에서
// UNREGISTERED_CLASS로 거부된다(확장 시 별도 버전에서 등록).
export const RESERVED_EXTENSION_CLASSES = Object.freeze(['cleric']);

export const COMMON_CLASS = 'common';
export const ROOT_MOTION_MODES = Object.freeze(['none', 'inPlace', 'forward', 'full']);

const ACTION_SET = new Set(GAME_ACTIONS);
const CLASS_SET = new Set([...CHARACTER_CLASSES, COMMON_CLASS]);
const ROOT_MOTION_SET = new Set(ROOT_MOTION_MODES);

/** 정규 직업 id 반환(archer→ranger, common 유지). 미등록이면 null. */
export function canonicalClassId(classId) {
  if (typeof classId !== 'string') return null;
  if (CLASS_SET.has(classId)) return classId;
  return Object.prototype.hasOwnProperty.call(CLASS_ALIASES, classId)
    ? CLASS_ALIASES[classId]
    : null;
}

// 의미상 루프가 고정된 동작. 나머지는 descriptor 선택을 허용한다.
const REQUIRED_LOOP = Object.freeze({
  idle: true, walk: true, run: true, sprint: true, block: true,
  talk: true, torchIdle: true, torchWalk: true, climb: true,
  swim: true, sit: true,
  death: false, roll: false, jump: false, interact: false,
});

const REQUIRED_FIELDS = Object.freeze([
  'id', 'action', 'mixamoName', 'loop', 'rootMotion',
  'playbackSpeed', 'blendInSec', 'blendOutSec', 'durationSec',
]);
const OPTIONAL_FIELDS = Object.freeze([
  'variant', 'classes', 'tags', 'priority', 'interruptible',
  'holdLastFrame', 'assetStatus',
]);
const ALLOWED_FIELDS = new Set([...REQUIRED_FIELDS, ...OPTIONAL_FIELDS]);

const SLUG_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const MIXAMO_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 .,'()\-]*$/;

export class MixamoCatalogError extends Error {
  constructor(code, message, details = undefined) {
    super(message);
    this.name = 'MixamoCatalogError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

function fail(code, message, details) {
  throw new MixamoCatalogError(code, message, details);
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// 단일 스냅샷: getOwnPropertyDescriptors를 한 번만 읽어 데이터 디스크립터 값만
// 복사한다. 접근자(getter/setter)는 호출하지 않고 거부 대상으로 표시하므로
// getter 호출 횟수는 항상 0회이며, 검증과 정규화가 같은 스냅샷을 공유한다.
function snapshotPlainObject(value) {
  let descriptors;
  try {
    if (!isPlainObject(value)) return null;
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return null;
  }
  const values = Object.create(null);
  const accessorKeys = [];
  const symbolKeys = [];
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key === 'symbol') { symbolKeys.push(key); continue; }
    const desc = descriptors[key];
    if (!Object.prototype.hasOwnProperty.call(desc, 'value')) {
      accessorKeys.push(key);
    } else {
      values[key] = desc.value;
    }
  }
  return { values, accessorKeys, symbolKeys };
}

// 배열 단일 스냅샷. 희소 배열(구멍), 접근자 원소, 추가 프로퍼티를 거부한다.
// 디스크립터 키 수로 판정하므로 거대한 희소 배열도 길이만큼 순회하지 않는다.
// 반환: { values } 또는 { reason: 'not-array'|'sparse'|'accessor'|'extra'|'corrupt' }
function snapshotArray(value) {
  let descriptors;
  try {
    if (!Array.isArray(value)) return { reason: 'not-array' };
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return { reason: 'corrupt' };
  }
  const lengthDesc = descriptors.length;
  if (!lengthDesc || !Object.prototype.hasOwnProperty.call(lengthDesc, 'value') ||
      !Number.isInteger(lengthDesc.value) || lengthDesc.value < 0) {
    return { reason: 'corrupt' };
  }
  const length = lengthDesc.value;
  // 1차: 개수/형식만 검증한다. 희소 확정 전에는 length 크기 배열을
  // 만들지 않으므로 Array(3) 같은 희소 배열은 물론 거대한 희소
  // 배열도 길이 비례 비용 없이 거부된다. descriptors는 이미 얻은
  // 단일 스냅샷이라 재순회해도 원본을 다시 읽지 않는다(TOCTOU 없음).
  let indexCount = 0;
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    const index = typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key)
      ? Number(key)
      : NaN;
    if (!Number.isInteger(index) || index >= length) return { reason: 'extra' };
    if (!Object.prototype.hasOwnProperty.call(descriptors[key], 'value')) {
      return { reason: 'accessor' };
    }
    indexCount += 1;
  }
  if (indexCount !== length) return { reason: 'sparse' };
  // 2차: 밀집 확정 후에만 스냅샷 값으로 채운다.
  const values = new Array(length);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (key === 'length') continue;
    values[Number(key)] = descriptors[key].value;
  }
  return { values };
}

function deepFreezeEntry(entry) {
  return Object.freeze({
    ...entry,
    classes: Object.freeze([...entry.classes]),
    tags: Object.freeze([...entry.tags]),
  });
}

function pushError(errors, code, path, message) {
  errors.push(Object.freeze({ code, path, message }));
}

/**
 * 단일 clip descriptor 검사+정규화를 단일 스냅샷으로 수행한다.
 * 원본 객체/배열은 스냅샷 이후 다시 읽지 않으며 getter는 0회 호출된다.
 */
function inspectClipDescriptor(descriptor, path = 'clip') {
  const errors = [];
  try {
    const snapshot = snapshotPlainObject(descriptor);
    if (snapshot === null) {
      pushError(errors, 'CORRUPT_DESCRIPTOR', path, 'descriptor는 plain object여야 합니다.');
      return { ok: false, errors, normalized: null };
    }
    if (snapshot.accessorKeys.length > 0 || snapshot.symbolKeys.length > 0) {
      pushError(errors, 'CORRUPT_DESCRIPTOR', path,
        'descriptor 접근자/심볼 필드는 허용되지 않습니다(getter 미호출).');
      return { ok: false, errors, normalized: null };
    }
    const d = snapshot.values;

    for (const key of Object.keys(d)) {
      if (!ALLOWED_FIELDS.has(key)) {
        pushError(errors, 'UNKNOWN_FIELD', `${path}.${key}`, `허용되지 않은 필드: ${key}`);
      }
    }
    for (const field of REQUIRED_FIELDS) {
      if (!(field in d) || d[field] === undefined) {
        pushError(errors, 'MISSING_FIELD', `${path}.${field}`, `필수 필드 누락: ${field}`);
      }
    }
    if (errors.length > 0) return { ok: false, errors, normalized: null };

    if (typeof d.id !== 'string' || !SLUG_RE.test(d.id)) {
      pushError(errors, 'INVALID_ID', `${path}.id`, 'id는 소문자 slug여야 합니다.');
    }
    if (typeof d.action !== 'string' || !ACTION_SET.has(d.action)) {
      pushError(errors, 'UNREGISTERED_ACTION', `${path}.action`, `미등록 동작: ${String(d.action)}`);
    }
    if (
      typeof d.mixamoName !== 'string' ||
      d.mixamoName.trim() !== d.mixamoName ||
      d.mixamoName.length < 1 || d.mixamoName.length > 80 ||
      !MIXAMO_NAME_RE.test(d.mixamoName) ||
      /\.(fbx|glb|gltf|dae|obj)$/i.test(d.mixamoName)
    ) {
      pushError(errors, 'INVALID_MIXAMO_NAME', `${path}.mixamoName`,
        'mixamoName은 파일 경로가 아닌 클립명 문자열이어야 합니다.');
    }
    if (typeof d.loop !== 'boolean') {
      pushError(errors, 'INVALID_LOOP', `${path}.loop`, 'loop는 boolean이어야 합니다.');
    } else if (Object.prototype.hasOwnProperty.call(REQUIRED_LOOP, d.action) &&
        REQUIRED_LOOP[d.action] !== d.loop) {
      pushError(errors, 'LOOP_MISMATCH', `${path}.loop`,
        `${d.action} 동작의 loop는 ${REQUIRED_LOOP[d.action]}여야 합니다.`);
    }
    if (typeof d.rootMotion !== 'string' || !ROOT_MOTION_SET.has(d.rootMotion)) {
      pushError(errors, 'INVALID_ROOT_MOTION', `${path}.rootMotion`,
        `rootMotion은 ${ROOT_MOTION_MODES.join('/')} 중 하나여야 합니다.`);
    }

    const numeric = [
      ['playbackSpeed', 0.1, 4],
      ['blendInSec', 0, 2],
      ['blendOutSec', 0, 2],
      ['durationSec', 0.1, 30],
    ];
    for (const [field, min, max] of numeric) {
      const v = d[field];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
        pushError(errors, 'INVALID_NUMBER', `${path}.${field}`,
          `${field}는 ${min}..${max} 범위의 유한한 숫자여야 합니다.`);
      }
    }

    const variant = d.variant ?? 'default';
    if (typeof variant !== 'string' || !SLUG_RE.test(variant)) {
      pushError(errors, 'INVALID_VARIANT', `${path}.variant`, 'variant는 소문자 slug여야 합니다.');
    }

    // classes: 희소/접근자 배열 거부, archer→ranger 정규화 후 중복 판정.
    let classes = [COMMON_CLASS];
    if (d.classes !== undefined) {
      const snap = snapshotArray(d.classes);
      if (snap.reason === 'sparse') {
        pushError(errors, 'SPARSE_ARRAY', `${path}.classes`, 'classes 희소 배열은 허용되지 않습니다.');
        classes = null;
      } else if (!snap.values || snap.values.length === 0) {
        pushError(errors, 'INVALID_CLASSES', `${path}.classes`, 'classes는 비어 있지 않은 배열이어야 합니다.');
        classes = null;
      } else {
        classes = [];
        const seen = new Set();
        for (const c of snap.values) {
          const canonical = canonicalClassId(c);
          if (canonical === null) {
            pushError(errors, 'UNREGISTERED_CLASS', `${path}.classes`, `미등록 직업: ${String(c)}`);
          } else if (seen.has(canonical)) {
            pushError(errors, 'DUPLICATE_CLASS', `${path}.classes`, `중복 직업: ${canonical}`);
          } else {
            seen.add(canonical);
            classes.push(canonical);
          }
        }
        if (seen.has(COMMON_CLASS) && seen.size > 1) {
          pushError(errors, 'AMBIGUOUS_CLASSES', `${path}.classes`,
            'common과 직업 전용을 한 클립에 섞을 수 없습니다.');
        }
      }
    }

    let tags = [];
    if (d.tags !== undefined) {
      const snap = snapshotArray(d.tags);
      if (snap.reason === 'sparse') {
        pushError(errors, 'SPARSE_ARRAY', `${path}.tags`, 'tags 희소 배열은 허용되지 않습니다.');
        tags = null;
      } else if (!snap.values) {
        pushError(errors, 'INVALID_TAGS', `${path}.tags`, 'tags는 배열이어야 합니다.');
        tags = null;
      } else {
        tags = snap.values;
        const seen = new Set();
        for (const t of tags) {
          if (typeof t !== 'string' || !SLUG_RE.test(t)) {
            pushError(errors, 'INVALID_TAG', `${path}.tags`, `tag는 소문자 slug여야 합니다: ${String(t)}`);
          } else if (seen.has(t)) {
            pushError(errors, 'DUPLICATE_TAG', `${path}.tags`, `중복 tag: ${t}`);
          }
          seen.add(t);
        }
      }
    }

    const priority = d.priority ?? 0;
    if (!Number.isInteger(priority) || priority < 0 || priority > 100) {
      pushError(errors, 'INVALID_PRIORITY', `${path}.priority`, 'priority는 0..100 정수여야 합니다.');
    }
    for (const field of ['interruptible', 'holdLastFrame']) {
      if (d[field] !== undefined && typeof d[field] !== 'boolean') {
        pushError(errors, 'INVALID_BOOLEAN', `${path}.${field}`, `${field}는 boolean이어야 합니다.`);
      }
    }
    if (d.action === 'death' && d.holdLastFrame !== true) {
      pushError(errors, 'DEATH_HOLD_REQUIRED', `${path}.holdLastFrame`,
        'death 클립은 holdLastFrame=true여야 합니다.');
    }
    if (d.assetStatus !== undefined && d.assetStatus !== 'catalog-only-not-verified') {
      pushError(errors, 'ASSET_CLAIM_FORBIDDEN', `${path}.assetStatus`,
        'assetStatus는 catalog-only-not-verified만 허용합니다(파일 보유 주장 금지).');
    }

    if (errors.length > 0) return { ok: false, errors, normalized: null };
    return {
      ok: true,
      errors,
      normalized: normalizeSnapshot(d, classes, tags),
    };
  } catch {
    return {
      ok: false,
      errors: [Object.freeze({
        code: 'CORRUPT_DESCRIPTOR', path, message: 'descriptor를 읽는 중 오류가 발생했습니다.',
      })],
      normalized: null,
    };
  }
}

/**
 * 단일 clip descriptor 검사. 손상 입력에서도 던지지 않고
 * { ok:false, errors:[...] } 를 반환한다(fail-closed 판정용).
 */
export function validateClipDescriptor(descriptor, path = 'clip') {
  const result = inspectClipDescriptor(descriptor, path);
  return Object.freeze({ ok: result.ok, errors: Object.freeze([...result.errors]) });
}

// 스냅샷 값만으로 정규화한다(원본 재읽기 없음).
function normalizeSnapshot(d, classes, tags) {
  return deepFreezeEntry({
    id: d.id,
    action: d.action,
    variant: d.variant ?? 'default',
    mixamoName: d.mixamoName,
    loop: d.loop,
    rootMotion: d.rootMotion,
    playbackSpeed: d.playbackSpeed,
    blendInSec: d.blendInSec,
    blendOutSec: d.blendOutSec,
    durationSec: d.durationSec,
    classes: [...classes],
    tags: [...tags],
    priority: d.priority ?? 0,
    interruptible: d.interruptible ?? true,
    holdLastFrame: d.holdLastFrame ?? false,
    assetStatus: 'catalog-only-not-verified',
  });
}

function compareEntries(a, b) {
  const byAction = GAME_ACTIONS.indexOf(a.action) - GAME_ACTIONS.indexOf(b.action);
  if (byAction !== 0) return byAction;
  const aCommon = a.classes.includes(COMMON_CLASS) ? 1 : 0;
  const bCommon = b.classes.includes(COMMON_CLASS) ? 1 : 0;
  if (aCommon !== bCommon) return aCommon - bCommon; // 직업 전용 먼저
  if (a.variant !== b.variant) return a.variant < b.variant ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * 카탈로그 전체 검사+정규화를 단일 스냅샷으로 수행한다.
 * entries 희소/접근자 배열은 거부하고, 각 descriptor도 한 번만 스냅샷한다.
 */
function inspectCatalog(entries) {
  const errors = [];
  try {
    const snap = snapshotArray(entries);
    if (snap.reason === 'sparse') {
      pushError(errors, 'SPARSE_ARRAY', 'entries', 'entries 희소 배열은 허용되지 않습니다.');
      return { ok: false, errors, normalized: null };
    }
    if (!snap.values) {
      pushError(errors, 'CORRUPT_CATALOG', 'entries', 'entries는 배열이어야 합니다.');
      return { ok: false, errors, normalized: null };
    }
    if (snap.values.length === 0) {
      pushError(errors, 'EMPTY_CATALOG', 'entries', '카탈로그가 비어 있습니다.');
      return { ok: false, errors, normalized: null };
    }

    const seenIds = new Map();
    const seenSlots = new Map();
    const normalized = [];

    snap.values.forEach((entry, i) => {
      const result = inspectClipDescriptor(entry, `entries[${i}]`);
      errors.push(...result.errors);
      if (!result.ok) return;

      const clip = result.normalized;
      normalized.push(clip);
      if (seenIds.has(clip.id)) {
        pushError(errors, 'DUPLICATE_ID', `entries[${i}].id`,
          `중복 id: ${clip.id} (entries[${seenIds.get(clip.id)}]와 충돌)`);
      } else {
        seenIds.set(clip.id, i);
      }
      for (const classId of clip.classes) {
        const slot = `${clip.action}|${classId}|${clip.variant}`;
        if (seenSlots.has(slot)) {
          pushError(errors, 'DUPLICATE_SLOT', `entries[${i}]`,
            `중복 슬롯(action/class/variant): ${slot}`);
        } else {
          seenSlots.set(slot, i);
        }
      }
    });
    return { ok: errors.length === 0, errors, normalized };
  } catch {
    return {
      ok: false,
      errors: [Object.freeze({
        code: 'CORRUPT_CATALOG', path: 'entries', message: '카탈로그를 읽는 중 오류가 발생했습니다.',
      })],
      normalized: null,
    };
  }
}

/**
 * 카탈로그 전체 검사: 개별 descriptor + 중복(id / action+class+variant).
 * 던지지 않고 결과를 반환한다.
 */
export function validateCatalog(entries) {
  const result = inspectCatalog(entries);
  return Object.freeze({ ok: result.ok, errors: Object.freeze([...result.errors]) });
}

/**
 * 카탈로그 생성. 무효/중복이면 던진다(fail-closed).
 * 검증과 정규화가 같은 단일 스냅샷을 공유하며(getter 0회),
 * 입력 배열/객체를 변경하지 않고 결과는 동결·결정론 정렬된다.
 */
export function createCatalog(entries = DEFAULT_CLIPS) {
  const result = inspectCatalog(entries);
  if (!result.ok) {
    fail('INVALID_CATALOG', '카탈로그 검증 실패', Object.freeze([...result.errors]));
  }
  const normalized = [...result.normalized].sort(compareEntries);
  return Object.freeze({
    moduleId: MODULE_ID,
    version: VERSION,
    size: normalized.length,
    entries: Object.freeze(normalized),
  });
}

function entriesOf(catalog) {
  if (catalog === undefined) return DEFAULT_CATALOG.entries;
  let catalogIsArray = false;
  try { catalogIsArray = Array.isArray(catalog); } catch { catalogIsArray = false; }
  if (catalogIsArray) return createCatalog(catalog).entries;
  const snapshot = snapshotPlainObject(catalog);
  if (snapshot !== null && snapshot.accessorKeys.length === 0 &&
      snapshot.symbolKeys.length === 0 && Array.isArray(snapshot.values.entries)) {
    // 외부에서 만든 객체도 다시 검증한다(손상/위조 fail-closed, getter 미호출).
    return createCatalog(snapshot.values.entries).entries;
  }
  fail('CORRUPT_CATALOG', 'catalog은 createCatalog 결과 또는 descriptor 배열이어야 합니다.');
}

function assertAction(action) {
  if (typeof action !== 'string' || !ACTION_SET.has(action)) {
    fail('UNREGISTERED_ACTION', `미등록 동작: ${String(action)}`);
  }
}

function assertClass(classId) {
  const canonical = canonicalClassId(classId);
  if (canonical === null) {
    fail('UNREGISTERED_CLASS', `미등록 직업: ${String(classId)}`);
  }
  return canonical;
}

/** id로 조회. 없으면 던진다(fail-closed). */
export function getClip(catalog, id) {
  const entries = entriesOf(catalog);
  if (typeof id !== 'string' || id.length === 0) {
    fail('INVALID_ID', 'id는 비어 있지 않은 문자열이어야 합니다.');
  }
  const found = entries.find((e) => e.id === id);
  if (!found) fail('UNREGISTERED_CLIP', `미등록 클립 id: ${id}`);
  return found;
}

/**
 * 동작+직업으로 클립 해석.
 * 직업 전용 → common 순으로 찾고, 없으면 던진다(fail-closed).
 * options: { variant='default' }
 */
export function resolveClip(catalog, action, classId = COMMON_CLASS, options = {}) {
  const entries = entriesOf(catalog);
  assertAction(action);
  const canonicalClass = assertClass(classId); // archer→ranger
  const snapshot = snapshotPlainObject(options);
  if (snapshot === null || snapshot.accessorKeys.length > 0 || snapshot.symbolKeys.length > 0) {
    fail('CORRUPT_OPTIONS', 'options는 접근자 없는 plain object여야 합니다.');
  }
  const opts = snapshot.values;
  for (const key of Object.keys(opts)) {
    if (key !== 'variant') fail('UNKNOWN_FIELD', `허용되지 않은 options 필드: ${key}`);
  }
  const variant = opts.variant ?? 'default';
  if (typeof variant !== 'string' || !SLUG_RE.test(variant)) {
    fail('INVALID_VARIANT', 'variant는 소문자 slug여야 합니다.');
  }

  const exact = entries.find(
    (e) => e.action === action && e.variant === variant && e.classes.includes(canonicalClass),
  );
  if (exact) return exact;
  if (canonicalClass !== COMMON_CLASS) {
    const fallback = entries.find(
      (e) => e.action === action && e.variant === variant && e.classes.includes(COMMON_CLASS),
    );
    if (fallback) return fallback;
  }
  fail('UNREGISTERED_CLIP',
    `미등록 클립: action=${action} class=${canonicalClass} variant=${variant}`);
}

/**
 * 필터 조회. filters: { action?, classId?, tag?, loop?, variant? }
 * 알 수 없는 필터/값은 던진다(fail-closed). 결과는 결정론적 순서.
 */
export function findClips(catalog, filters = {}) {
  const entries = entriesOf(catalog);
  const snapshot = snapshotPlainObject(filters);
  if (snapshot === null || snapshot.accessorKeys.length > 0 || snapshot.symbolKeys.length > 0) {
    fail('CORRUPT_FILTERS', 'filters는 접근자 없는 plain object여야 합니다.');
  }
  const f = snapshot.values;
  const allowed = new Set(['action', 'classId', 'tag', 'loop', 'variant']);
  for (const key of Object.keys(f)) {
    if (!allowed.has(key)) fail('UNKNOWN_FIELD', `허용되지 않은 필터: ${key}`);
  }
  if (f.action !== undefined) assertAction(f.action);
  const canonicalClass = f.classId !== undefined ? assertClass(f.classId) : undefined;
  if (f.tag !== undefined && (typeof f.tag !== 'string' || !SLUG_RE.test(f.tag))) {
    fail('INVALID_TAG', 'tag 필터는 소문자 slug여야 합니다.');
  }
  if (f.loop !== undefined && typeof f.loop !== 'boolean') {
    fail('INVALID_LOOP', 'loop 필터는 boolean이어야 합니다.');
  }
  if (f.variant !== undefined &&
      (typeof f.variant !== 'string' || !SLUG_RE.test(f.variant))) {
    fail('INVALID_VARIANT', 'variant 필터는 소문자 slug여야 합니다.');
  }

  return Object.freeze(entries.filter((e) =>
    (f.action === undefined || e.action === f.action) &&
    (canonicalClass === undefined || e.classes.includes(canonicalClass)) &&
    (f.tag === undefined || e.tags.includes(f.tag)) &&
    (f.loop === undefined || e.loop === f.loop) &&
    (f.variant === undefined || e.variant === f.variant),
  ));
}

/** 부분 문자열 검색(id/action/mixamoName/tags, 대소문자 무시). 빈 질의는 전체. */
export function searchClips(catalog, query = '') {
  const entries = entriesOf(catalog);
  if (typeof query !== 'string') fail('INVALID_QUERY', 'query는 문자열이어야 합니다.');
  const q = query.trim().toLowerCase();
  if (q.length === 0) return Object.freeze([...entries]);
  return Object.freeze(entries.filter((e) =>
    e.id.toLowerCase().includes(q) ||
    e.action.toLowerCase().includes(q) ||
    e.mixamoName.toLowerCase().includes(q) ||
    e.tags.some((t) => t.includes(q)),
  ));
}

/** 직업×동작 커버리지. common 폴백 포함, 누락 슬롯을 명시한다. */
export function coverageReport(catalog) {
  const entries = entriesOf(catalog);
  const byClass = {};
  let resolved = 0;
  let missing = 0;
  for (const classId of CHARACTER_CLASSES) {
    const actions = {};
    for (const action of GAME_ACTIONS) {
      const exact = entries.find(
        (e) => e.action === action && e.variant === 'default' && e.classes.includes(classId),
      );
      const fallback = exact ?? entries.find(
        (e) => e.action === action && e.variant === 'default' && e.classes.includes(COMMON_CLASS),
      );
      actions[action] = fallback ? fallback.id : null;
      if (fallback) resolved += 1; else missing += 1;
    }
    byClass[classId] = Object.freeze(actions);
  }
  return Object.freeze({
    complete: missing === 0,
    resolved,
    missing,
    total: CHARACTER_CLASSES.length * GAME_ACTIONS.length,
    byClass: Object.freeze(byClass),
  });
}

export function getManifest(catalog) {
  const entries = entriesOf(catalog);
  const coverage = coverageReport(entries);
  return Object.freeze({
    moduleId: MODULE_ID,
    version: VERSION,
    clipCount: entries.length,
    actionCount: GAME_ACTIONS.length,
    classCount: CHARACTER_CLASSES.length,
    actions: GAME_ACTIONS,
    classes: CHARACTER_CLASSES,
    classAliases: CLASS_ALIASES,
    reservedExtensionClasses: RESERVED_EXTENSION_CLASSES,
    coverageComplete: coverage.complete,
    assetOwnershipClaim: false,
    assetStatus: 'catalog-only-not-verified',
    deterministic: true,
  });
}

// ---------------------------------------------------------------------------
// 기본 카탈로그 데이터 (계약 표기일 뿐, 파일 보유 주장 아님)
// ---------------------------------------------------------------------------

function clip(id, action, mixamoName, opts = {}) {
  return {
    id,
    action,
    mixamoName,
    loop: opts.loop ?? false,
    rootMotion: opts.rootMotion ?? 'inPlace',
    playbackSpeed: opts.playbackSpeed ?? 1,
    blendInSec: opts.blendInSec ?? 0.15,
    blendOutSec: opts.blendOutSec ?? 0.15,
    durationSec: opts.durationSec ?? 1,
    variant: opts.variant ?? 'default',
    classes: opts.classes ?? [COMMON_CLASS],
    tags: opts.tags ?? [],
    priority: opts.priority ?? 10,
    interruptible: opts.interruptible ?? true,
    holdLastFrame: opts.holdLastFrame ?? false,
  };
}

const COMMON_CLIPS = [
  clip('common-idle', 'idle', 'Idle', { loop: true, rootMotion: 'none', durationSec: 2.5, tags: ['locomotion', 'standing'] }),
  clip('common-walk', 'walk', 'Walking', { loop: true, rootMotion: 'forward', durationSec: 1.1, tags: ['locomotion'] }),
  clip('common-run', 'run', 'Running', { loop: true, rootMotion: 'forward', durationSec: 0.75, tags: ['locomotion'] }),
  clip('common-sprint', 'sprint', 'Fast Running', { loop: true, rootMotion: 'forward', playbackSpeed: 1.15, durationSec: 0.6, tags: ['locomotion'] }),
  clip('common-attack', 'attack', 'Standing Melee Attack Downward', { durationSec: 0.9, priority: 50, tags: ['combat', 'melee'] }),
  clip('common-heavy-attack', 'heavyAttack', 'Standing Melee Attack Horizontal', { playbackSpeed: 0.85, blendInSec: 0.1, durationSec: 1.4, priority: 55, interruptible: false, tags: ['combat', 'melee', 'heavy'] }),
  clip('common-block', 'block', 'Standing Block', { loop: true, rootMotion: 'none', durationSec: 1, priority: 40, tags: ['combat', 'defense'] }),
  clip('common-hit', 'hit', 'Hit Reaction', { blendInSec: 0.05, blendOutSec: 0.2, durationSec: 0.6, priority: 80, interruptible: false, tags: ['combat', 'reaction'] }),
  clip('common-death', 'death', 'Dying', { rootMotion: 'full', blendInSec: 0.1, blendOutSec: 0, durationSec: 2.2, priority: 100, interruptible: false, holdLastFrame: true, tags: ['combat', 'reaction'] }),
  clip('common-roll', 'roll', 'Rolling', { rootMotion: 'forward', blendInSec: 0.08, durationSec: 0.9, priority: 60, tags: ['evasion', 'locomotion'] }),
  clip('common-jump', 'jump', 'Jumping', { rootMotion: 'full', durationSec: 1.1, priority: 45, tags: ['locomotion'] }),
  clip('common-interact', 'interact', 'Picking Up', { durationSec: 1.6, priority: 30, tags: ['interaction'] }),
  clip('common-talk', 'talk', 'Talking', { loop: true, rootMotion: 'none', durationSec: 3, priority: 20, tags: ['interaction', 'standing'] }),
  clip('common-torch-idle', 'torchIdle', 'Standing Idle Holding Torch', { loop: true, rootMotion: 'none', durationSec: 2.5, tags: ['torch', 'standing'] }),
  clip('common-torch-walk', 'torchWalk', 'Walking Holding Torch', { loop: true, rootMotion: 'forward', durationSec: 1.2, tags: ['torch', 'locomotion'] }),
  clip('common-cast', 'cast', 'Standing 1H Magic Attack 01', { durationSec: 1.3, priority: 50, tags: ['combat', 'magic'] }),
  clip('common-bow-shoot', 'bowShoot', 'Standing Draw Arrow', { durationSec: 1.2, priority: 50, tags: ['combat', 'ranged'] }),
  clip('common-climb', 'climb', 'Climbing Ladder', { loop: true, rootMotion: 'full', durationSec: 2, tags: ['locomotion'] }),
  clip('common-swim', 'swim', 'Swimming', { loop: true, rootMotion: 'forward', durationSec: 1.8, tags: ['locomotion'] }),
  clip('common-sit', 'sit', 'Sitting Idle', { loop: true, rootMotion: 'none', durationSec: 3, priority: 15, tags: ['rest'] }),
  clip('common-victory', 'victory', 'Victory Idle', { loop: true, rootMotion: 'none', durationSec: 2.4, priority: 25, tags: ['emote'] }),
];

// 직업별 변형: 전투 동작 중심. 나머지는 common 폴백으로 커버한다.
const CLASS_CLIPS = [
  clip('warrior-attack', 'attack', 'Sword And Shield Slash', { classes: ['warrior'], durationSec: 0.85, priority: 50, tags: ['combat', 'melee', 'sword', 'shield'] }),
  clip('warrior-heavy-attack', 'heavyAttack', 'Great Sword Slash', { classes: ['warrior'], playbackSpeed: 0.85, durationSec: 1.5, priority: 55, interruptible: false, tags: ['combat', 'melee', 'heavy', 'sword'] }),
  clip('warrior-block', 'block', 'Sword And Shield Block', { classes: ['warrior'], loop: true, rootMotion: 'none', durationSec: 1, priority: 40, tags: ['combat', 'defense', 'shield'] }),
  clip('warrior-cast', 'cast', 'Battle Cry', { classes: ['warrior'], durationSec: 1.6, priority: 50, tags: ['combat', 'shout'] }),

  clip('rogue-attack', 'attack', 'Dagger Stab', { classes: ['rogue'], playbackSpeed: 1.2, durationSec: 0.6, priority: 50, tags: ['combat', 'melee', 'dagger'] }),
  clip('rogue-heavy-attack', 'heavyAttack', 'Standing Melee Combo Attack Ver. 1', { classes: ['rogue'], playbackSpeed: 1.1, durationSec: 1.3, priority: 55, tags: ['combat', 'melee', 'heavy', 'dagger'] }),
  clip('rogue-roll', 'roll', 'Roll To Side', { classes: ['rogue'], rootMotion: 'forward', playbackSpeed: 1.15, blendInSec: 0.06, durationSec: 0.8, priority: 60, tags: ['evasion', 'locomotion'] }),
  clip('rogue-cast', 'cast', 'Throwing Knife', { classes: ['rogue'], durationSec: 0.9, priority: 50, tags: ['combat', 'ranged', 'dagger'] }),

  clip('mage-attack', 'attack', 'Standing 2H Magic Attack 01', { classes: ['mage'], durationSec: 1.2, priority: 50, tags: ['combat', 'magic', 'staff'] }),
  clip('mage-heavy-attack', 'heavyAttack', 'Standing 2H Magic Area Attack 01', { classes: ['mage'], playbackSpeed: 0.9, durationSec: 1.8, priority: 55, interruptible: false, tags: ['combat', 'magic', 'heavy', 'aoe'] }),
  clip('mage-cast', 'cast', 'Standing 2H Cast Spell 01', { classes: ['mage'], durationSec: 1.6, priority: 50, tags: ['combat', 'magic'] }),
  clip('mage-block', 'block', 'Standing Magic Block', { classes: ['mage'], loop: true, rootMotion: 'none', durationSec: 1, priority: 40, tags: ['combat', 'defense', 'magic'] }),

  clip('ranger-attack', 'attack', 'Standing Aim Recoil', { classes: ['ranger'], durationSec: 0.8, priority: 50, tags: ['combat', 'ranged', 'bow'] }),
  clip('ranger-heavy-attack', 'heavyAttack', 'Standing Draw Arrow Long', { classes: ['ranger'], playbackSpeed: 0.9, durationSec: 1.7, priority: 55, tags: ['combat', 'ranged', 'heavy', 'bow'] }),
  clip('ranger-bow-shoot', 'bowShoot', 'Standing Draw Arrow', { classes: ['ranger'], durationSec: 1.1, priority: 50, tags: ['combat', 'ranged', 'bow'] }),
  clip('ranger-cast', 'cast', 'Standing Arrow Rain Cast', { classes: ['ranger'], durationSec: 1.5, priority: 50, tags: ['combat', 'ranged', 'aoe'] }),

];

export const DEFAULT_CLIPS = Object.freeze(
  [...COMMON_CLIPS, ...CLASS_CLIPS].map((d) => {
    const result = inspectClipDescriptor(d);
    if (!result.ok) fail('INVALID_CATALOG', '기본 카탈로그 descriptor 무효', result.errors);
    return result.normalized;
  }),
);

export const DEFAULT_CATALOG = createCatalog(DEFAULT_CLIPS);
