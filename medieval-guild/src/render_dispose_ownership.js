// render_dispose_ownership.js
// 다크초코엔진 업그레이드 참고 모듈 II2 — 렌더 자원 해제 소유권 계획(plan) 모듈.
//
// ─────────────────────────────────────────────────────────────────────────────
// 목적 (DOT #179 지적 반영)
//   본편 disposeObject가 material.userData.ownMaterial 로 표시된 인스턴스 소유
//   재질과 Sprite의 재질/텍스처를 해제하지 못해, 마을↔필드 재진입 때마다
//   텍스처가 누적되는 문제를 막기 위한 "순수 계획" 모듈이다.
//
//   이 모듈은 실제 three.js 객체를 전혀 건드리지 않는다. DOM, WebGL,
//   Math.random, 타이머, 네트워크를 쓰지 않는다. 입력은 기술자(descriptor)
//   데이터뿐이고, 출력은 "무엇을 어떤 순서로 몇 번 해제할지"에 대한 계획이다.
//   실제 .dispose() 호출은 본편 disposeObject가 이 계획을 실행해서 한다.
//
// 소유권 분류 (ownership)
//   - 'shared_cache'   : 공유 PBR 캐시 등 여러 인스턴스가 함께 쓰는 자원.
//                        절대 해제 금지. 재진입해도 그대로 재사용한다.
//   - 'instance_owned' : 이 인스턴스/씬 진입이 소유한 재질·텍스처·지오메트리.
//                        정확히 1회만 해제한다.
//   - 'borrowed'       : 다른 소유자에게서 빌려온 자원. 해제 금지.
//   - 'unknown'        : 소유 불명. 해제 보류(held) + 보고. 조용히 새지 않게
//                        감사(audit)에서 잠재 누수 후보로 드러난다.
//
// 핵심 규칙
//   1. 같은 자원 id(+generation)가 여러 번 등장해도 해제 계획은 1회만.
//   2. 같은 id에 shared_cache/borrowed 와 instance_owned 가 동시에 표기되면
//      충돌(conflict)로 보고 해제 금지(fail-closed). 어느 쪽이 맞는지 모르는
//      자원을 해제해 공유 캐시를 깨는 것보다, 보류하고 보고하는 쪽이 안전하다.
//   3. unknown 표기와 확정 표기가 함께 있으면 확정 표기를 따른다.
//      (unknown은 "정보 없음"이지 반대 주장이 아니다.)
//   4. Sprite의 material 과 material.map(텍스처), 재질의 각종 map 슬롯,
//      material.userData.ownMaterial 플래그를 모두 계획 대상에 포함한다.
//      분류가 없으면 unknown으로 보류·보고되므로 누락이 조용히 숨지 않는다.
//   5. 해제 순서: 텍스처 → 재질 → 지오메트리 (DISPOSE_ORDER). 같은 종류
//      안에서는 id, generation 순으로 결정론적으로 정렬한다.
//   6. 이미 해제된 id/generation을 다시 계획하면 duplicate로 제외한다(멱등).
//      같은 id를 재생성한 자원은 generation을 올려서 새 자원으로 구분한다.
//   7. 오염 입력(__proto__/constructor/prototype 키, getter, 함수, 순환 참조,
//      비순수 객체 등)은 fail-closed: 해제 단계 0개 + errors 보고.
//   8. 입력은 변경하지 않는다. 반환값은 새로 만든 깊은복사 + 깊은 동결이다.
//
// ─────────────────────────────────────────────────────────────────────────────
// 통합 가이드 (본편 disposeObject가 할 일 — 이 모듈 밖의 코드)
//   1. 씬을 순회하며 자원마다 기술자를 만든다. 예:
//        { id: mesh.geometry.uuid, kind: 'geometry', ownership: 'instance_owned',
//          ownerId: mesh.uuid, source: 'mesh.geometry' }
//        { id: mat.uuid, kind: 'material',
//          ownership: isSharedPbrCache(mat) ? 'shared_cache'
//                   : (mat.userData.ownMaterial ? 'instance_owned' : 'unknown'),
//          source: 'mesh.material', userData: { ownMaterial: !!mat.userData.ownMaterial },
//          map: tex ? { id: tex.uuid, kind: 'texture',
//                       ownership: isSharedPbrCacheTexture(tex) ? 'shared_cache'
//                                : (tex.userData.ownTexture ? 'instance_owned' : 'unknown'),
//                       source: 'material.map' } : undefined }
//      Sprite는 { kind: 'sprite', id: sprite.uuid, material: {..., map: {...}} }
//      형태로 넘기면 material/map이 자동으로 펼쳐져 계획에 포함된다.
//      공유 PBR 캐시 레지스트리에 등록된 재질/텍스처는 반드시 'shared_cache'로
//      표기한다. 표기를 빠뜨리면 unknown으로 보류되어 감사에 드러난다.
//   2. plan = planDispose(descriptors, { alreadyDisposedKeys: persistedKeys })
//      여기서 persistedKeys는 이전 진입/해제에서 plan.disposedKeys 로 받아
//      보관해 둔 키 목록이다. (레거시 alreadyDisposedIds도 받지만, 재생성
//      구분이 안 되므로 키 방식을 권장한다.)
//   3. plan.steps 순서대로, id로 실제 three.js 객체를 레지스트리에서 찾아
//      .dispose()를 정확히 1회씩 호출한다. steps에 없는 자원은 건드리지 않는다.
//   4. 실행 후 plan.disposedKeys를 보관 목록에 합친다. plan.held 중
//      reason이 'unknown'/'conflict'인 항목은 로그로 남겨 분류를 고친다.
//   5. 개발/QA에서는 auditDisposePlan(plan, descriptors, options)와
//      simulateReentry(cycles)로 누수 후보·이중해제 후보가 0인지 확인한다.
//
// 미검증 명시
//   이 모듈은 계획의 정확성만 보장한다. 실제 WebGL/GPU 메모리 반환 여부,
//   renderer.info.memory의 geometries/textures 수치, 프로그램 캐시 잔존은
//   실브라우저에서 별도로 검증해야 하며, 이 모듈로는 검증되지 않았다.
// ─────────────────────────────────────────────────────────────────────────────

/** 소유권 값 목록 (동결). */
export const OWNERSHIP_VALUES = Object.freeze([
  'shared_cache',
  'instance_owned',
  'borrowed',
  'unknown',
]);

/** 해제 가능한 자원 종류. 컨테이너(mesh/sprite/group 등)는 자원이 아니다. */
export const RESOURCE_KINDS = Object.freeze(['texture', 'material', 'geometry']);

/** 해제 순서: 텍스처 → 재질 → 지오메트리. */
export const DISPOSE_ORDER = Object.freeze(['texture', 'material', 'geometry']);

const KIND_RANK = Object.freeze({ texture: 0, material: 1, geometry: 2 });
const CONTAINER_KINDS = new Set([
  'mesh', 'sprite', 'group', 'object', 'object3d', 'scene', 'points', 'line',
]);
const MAP_SLOTS = Object.freeze([
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap',
  'alphaMap', 'bumpMap', 'displacementMap', 'envMap', 'lightMap',
  'specularMap', 'gradientMap', 'matcap', 'alphaTestMap',
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_DEPTH = 100;
const MAX_NODES = 200000;
const MAX_OCCURRENCES = 200000;
const MAX_ID_LENGTH = 512;

// ── 내부 유틸 ────────────────────────────────────────────────────────────────

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function freezeDeep(value, seen = new Set()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const key of Object.keys(value)) freezeDeep(value[key], seen);
  return Object.freeze(value);
}

function keyFor(id, generation) {
  return JSON.stringify([id, generation]);
}

function compareStr(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareResource(a, b) {
  const rankDiff = (KIND_RANK[a.kind] ?? 99) - (KIND_RANK[b.kind] ?? 99);
  if (rankDiff !== 0) return rankDiff;
  const idDiff = compareStr(a.id, b.id);
  if (idDiff !== 0) return idDiff;
  return a.generation - b.generation;
}

function sortedUnique(values) {
  return [...new Set(values)].sort(compareStr);
}

/**
 * 오염 입력 검사. JSON 같은 순수 데이터만 허용한다.
 * - __proto__/constructor/prototype 키, getter/setter, 심볼 키
 * - 함수/심볼/bigint, 비유한 숫자, 순환 참조, 비순수 객체(클래스 인스턴스 등)
 * 같은 객체를 여러 곳에서 참조하는 DAG(공유 재질 참조 등)는 허용한다.
 * 치명적 오염이면 errors에 기록하고 false를 반환한다(fail-closed).
 */
function validatePureData(value, path, errors, state) {
  if (value === undefined || value === null) return true;
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return true;
  if (type === 'number') {
    if (!Number.isFinite(value)) {
      errors.push({ code: 'polluted_input', path, message: 'non-finite number is not allowed' });
      return false;
    }
    return true;
  }
  if (type !== 'object') {
    errors.push({ code: 'polluted_input', path, message: `${type} value is not allowed` });
    return false;
  }
  state.count += 1;
  if (state.count > MAX_NODES) {
    errors.push({ code: 'polluted_input', path, message: 'input is too large' });
    return false;
  }
  if (state.path.has(value)) {
    errors.push({ code: 'polluted_input', path, message: 'circular reference is not allowed' });
    return false;
  }
  const isArray = Array.isArray(value);
  if (!isArray && !isPlainObject(value)) {
    errors.push({ code: 'polluted_input', path, message: 'only plain objects and arrays are allowed' });
    return false;
  }
  if (Object.getOwnPropertySymbols(value).length > 0) {
    errors.push({ code: 'polluted_input', path, message: 'symbol keys are not allowed' });
    return false;
  }
  state.path.add(value);
  let ok = true;
  for (const key of Object.keys(value)) {
    const childPath = isArray ? `${path}[${key}]` : `${path}.${key}`;
    if (FORBIDDEN_KEYS.has(key)) {
      errors.push({ code: 'polluted_input', path: childPath, message: `forbidden key "${key}"` });
      ok = false;
      continue;
    }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (!desc || desc.get || desc.set) {
      errors.push({ code: 'polluted_input', path: childPath, message: 'accessor properties are not allowed' });
      ok = false;
      continue;
    }
    if (state.depth >= MAX_DEPTH) {
      errors.push({ code: 'polluted_input', path: childPath, message: 'input is nested too deeply' });
      ok = false;
      continue;
    }
    state.depth += 1;
    if (!validatePureData(value[key], childPath, errors, state)) ok = false;
    state.depth -= 1;
  }
  state.path.delete(value);
  return ok;
}

function validateInput(value, path, errors) {
  return validatePureData(value, path, errors, { count: 0, depth: 0, path: new Set() });
}

// ── 기술자 펼치기 ────────────────────────────────────────────────────────────

function readStringField(node, field, path, errors) {
  const value = node[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_ID_LENGTH) {
    errors.push({ code: 'invalid_descriptor', path: `${path}.${field}`, message: `${field} must be a non-empty string` });
    return null;
  }
  return value;
}

/**
 * 한 기술자에서 주장되는 소유권들을 모은다.
 * 명시 ownership + 플래그(sharedCache/borrowed/ownMaterial 등)가 서로 다르면
 * 둘 다 기록해 두었다가 그룹 단계에서 충돌로 처리한다.
 */
function claimedOwnerships(node, kind, path, errors) {
  const claims = [];
  let invalid = false;

  if (node.ownership !== undefined) {
    if (typeof node.ownership === 'string' && OWNERSHIP_VALUES.includes(node.ownership)) {
      claims.push(node.ownership);
    } else {
      errors.push({ code: 'invalid_descriptor', path: `${path}.ownership`, message: 'ownership must be one of OWNERSHIP_VALUES' });
      invalid = true;
    }
  }

  const userData = isPlainObject(node.userData) ? node.userData : {};
  if (node.userData !== undefined && !isPlainObject(node.userData)) {
    errors.push({ code: 'invalid_descriptor', path: `${path}.userData`, message: 'userData must be a plain object' });
    invalid = true;
  }

  const flag = (value, ownership, label) => {
    if (value === undefined) return;
    if (typeof value !== 'boolean') {
      // userData.ownMaterial이 객체인 경우는 중첩 기술자로 따로 펼친다.
      if (!(label === 'ownMaterial' && isPlainObject(value))) {
        errors.push({ code: 'invalid_descriptor', path, message: `${label} flag must be a boolean` });
        invalid = true;
      }
      return;
    }
    if (value) claims.push(ownership);
  };

  flag(node.sharedCache, 'shared_cache', 'sharedCache');
  flag(userData.sharedCache, 'shared_cache', 'sharedCache');
  flag(node.borrowed, 'borrowed', 'borrowed');
  flag(userData.borrowed, 'borrowed', 'borrowed');
  flag(node.own, 'instance_owned', 'own');
  flag(userData.own, 'instance_owned', 'own');
  if (kind === 'material') {
    flag(node.ownMaterial, 'instance_owned', 'ownMaterial');
    flag(userData.ownMaterial, 'instance_owned', 'ownMaterial');
  }
  if (kind === 'texture') {
    flag(node.ownTexture, 'instance_owned', 'ownTexture');
    flag(userData.ownTexture, 'instance_owned', 'ownTexture');
  }
  if (kind === 'geometry') {
    flag(node.ownGeometry, 'instance_owned', 'ownGeometry');
    flag(userData.ownGeometry, 'instance_owned', 'ownGeometry');
  }

  return { claims, invalid };
}

/**
 * 기술자 트리(컨테이너/중첩 재질·맵 포함)를 자원 등장 목록으로 펼친다.
 * context: { inferredKind, source, ownerId, ownershipHint }
 * ownershipHint는 부모의 ownMaterial/ownTexture/ownGeometry 플래그가
 * 자식 자원의 분류가 비어 있을 때만 적용되는 힌트다.
 */
function expandNode(node, path, context, occurrences, errors, depth) {
  if (occurrences.length > MAX_OCCURRENCES) {
    errors.push({ code: 'invalid_descriptor', path, message: 'too many resource descriptors' });
    return;
  }
  if (!isPlainObject(node)) {
    errors.push({ code: 'invalid_descriptor', path, message: 'descriptor must be a plain object' });
    return;
  }
  if (depth > MAX_DEPTH) {
    errors.push({ code: 'invalid_descriptor', path, message: 'descriptor nesting is too deep' });
    return;
  }

  let kind = node.kind;
  if (kind !== undefined && typeof kind !== 'string') {
    errors.push({ code: 'invalid_descriptor', path: `${path}.kind`, message: 'kind must be a string' });
    return;
  }
  if (kind === undefined) {
    if (context.inferredKind) kind = context.inferredKind;
    else if (node.material !== undefined || node.geometry !== undefined || node.children !== undefined) kind = 'group';
    else {
      errors.push({ code: 'invalid_descriptor', path, message: 'descriptor kind is missing' });
      return;
    }
  }

  const isResource = RESOURCE_KINDS.includes(kind);
  const isContainer = CONTAINER_KINDS.has(kind);
  if (!isResource && !isContainer) {
    errors.push({ code: 'invalid_descriptor', path: `${path}.kind`, message: `unknown kind "${kind}"` });
    // 알 수 없는 종류는 해제 대상이 될 수 없다. id가 있으면 보류로 보고한다.
    const badId = readStringField(node, 'id', path, errors);
    if (badId) {
      occurrences.push({
        id: badId, generation: 0, kind: 'unknown', claims: [], invalid: true,
        alreadyDisposed: false,
        source: typeof node.source === 'string' ? node.source : context.source || kind,
        ownerId: typeof node.ownerId === 'string' ? node.ownerId : context.ownerId,
      });
    }
    return;
  }

  const ownerId = readStringField(node, 'ownerId', path, errors) ?? context.ownerId;
  const explicitSource = readStringField(node, 'source', path, errors);
  const source = explicitSource ?? context.source ?? kind;
  const userData = isPlainObject(node.userData) ? node.userData : {};

  // 부모 힌트 계산: 컨테이너/재질의 own* 플래그는 해당 자식에게만 전달한다.
  const materialHint = (node.ownMaterial === true || userData.ownMaterial === true)
    ? 'instance_owned' : undefined;
  const textureHint = (node.ownTexture === true || userData.ownTexture === true)
    ? 'instance_owned' : undefined;
  const geometryHint = (node.ownGeometry === true || userData.ownGeometry === true)
    ? 'instance_owned' : undefined;

  if (isResource) {
    const id = readStringField(node, 'id', path, errors);
    let generation = 0;
    let invalid = false;
    if (node.generation !== undefined) {
      if (Number.isSafeInteger(node.generation) && node.generation >= 0) {
        generation = node.generation;
      } else {
        errors.push({ code: 'invalid_descriptor', path: `${path}.generation`, message: 'generation must be a non-negative integer' });
        invalid = true;
      }
    }
    let alreadyDisposed = false;
    if (node.alreadyDisposed !== undefined) {
      if (typeof node.alreadyDisposed === 'boolean') alreadyDisposed = node.alreadyDisposed;
      else {
        errors.push({ code: 'invalid_descriptor', path: `${path}.alreadyDisposed`, message: 'alreadyDisposed must be a boolean' });
        invalid = true;
      }
    }
    const { claims, invalid: claimInvalid } = claimedOwnerships(node, kind, path, errors);
    invalid = invalid || claimInvalid;
    if (claims.length === 0 && context.ownershipHint) claims.push(context.ownershipHint);
    if (id) {
      occurrences.push({
        id, generation, kind, claims, invalid, alreadyDisposed,
        source, ownerId: ownerId ?? undefined,
      });
    } else if (id === undefined) {
      errors.push({ code: 'invalid_descriptor', path: `${path}.id`, message: 'resource descriptor id is missing' });
    }
  }

  const childOwnerId = isContainer
    ? (readStringField(node, 'id', path, errors) ?? ownerId)
    : ownerId;
  const baseSource = isContainer ? kind : source;

  const expandChild = (child, childPath, inferredKind, slotSource, ownershipHint) => {
    if (child === undefined || child === null) return;
    expandNode(child, childPath, {
      inferredKind,
      source: slotSource,
      ownerId: childOwnerId ?? undefined,
      ownershipHint,
    }, occurrences, errors, depth + 1);
  };

  // material (단일 또는 배열) — mesh/sprite/컨테이너에서.
  if (node.material !== undefined) {
    if (Array.isArray(node.material)) {
      node.material.forEach((mat, i) => {
        expandChild(mat, `${path}.material[${i}]`, 'material', `${baseSource}.material[${i}]`, materialHint);
      });
    } else {
      expandChild(node.material, `${path}.material`, 'material', `${baseSource}.material`, materialHint);
    }
  }
  // geometry — mesh 등에서.
  if (node.geometry !== undefined) {
    expandChild(node.geometry, `${path}.geometry`, 'geometry', `${baseSource}.geometry`, geometryHint);
  }
  // 재질의 맵 슬롯들 (map, normalMap, ...) — 텍스처 자원.
  for (const slot of MAP_SLOTS) {
    if (node[slot] !== undefined) {
      expandChild(node[slot], `${path}.${slot}`, 'texture', `${baseSource}.${slot}`, textureHint);
    }
  }
  // maps/textures 배열 형태.
  for (const field of ['maps', 'textures']) {
    if (node[field] === undefined) continue;
    if (!Array.isArray(node[field])) {
      errors.push({ code: 'invalid_descriptor', path: `${path}.${field}`, message: `${field} must be an array` });
      continue;
    }
    node[field].forEach((tex, i) => {
      const slot = isPlainObject(tex) && typeof tex.slot === 'string' ? tex.slot : `${field}[${i}]`;
      expandChild(tex, `${path}.${field}[${i}]`, 'texture', `${baseSource}.${slot}`, textureHint);
    });
  }
  // userData.ownMaterial / ownTexture 가 객체면 중첩 자원 기술자로 펼친다.
  if (isPlainObject(userData.ownMaterial)) {
    expandChild(userData.ownMaterial, `${path}.userData.ownMaterial`, 'material',
      `${baseSource}.userData.ownMaterial`, 'instance_owned');
  }
  if (isPlainObject(userData.ownTexture)) {
    expandChild(userData.ownTexture, `${path}.userData.ownTexture`, 'texture',
      `${baseSource}.userData.ownTexture`, 'instance_owned');
  }
  // children — group/scene/mesh 하위 노드.
  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) {
      errors.push({ code: 'invalid_descriptor', path: `${path}.children`, message: 'children must be an array' });
    } else {
      node.children.forEach((child, i) => {
        expandNode(child, `${path}.children[${i}]`, {
          ownerId: childOwnerId ?? undefined,
        }, occurrences, errors, depth + 1);
      });
    }
  }
}

function expandDescriptors(descriptors, errors) {
  const occurrences = [];
  descriptors.forEach((node, i) => {
    expandNode(node, `descriptors[${i}]`, {}, occurrences, errors, 0);
  });
  return occurrences;
}

// ── 옵션 처리 ────────────────────────────────────────────────────────────────

function readAlreadyDisposed(options, errors) {
  const keys = new Set();
  const ids = new Set();
  if (options === undefined) return { keys, ids, fatal: false };
  if (!isPlainObject(options)) {
    errors.push({ code: 'invalid_options', path: 'options', message: 'options must be a plain object' });
    return { keys, ids, fatal: true };
  }
  let fatal = false;
  if (options.alreadyDisposedKeys !== undefined) {
    if (!Array.isArray(options.alreadyDisposedKeys)) {
      errors.push({ code: 'invalid_options', path: 'options.alreadyDisposedKeys', message: 'must be an array of keys' });
      fatal = true;
    } else {
      for (const key of options.alreadyDisposedKeys) {
        let parsed = null;
        if (typeof key === 'string') {
          try { parsed = JSON.parse(key); } catch { parsed = null; }
        }
        if (!Array.isArray(parsed) || parsed.length !== 2
          || typeof parsed[0] !== 'string' || parsed[0].length === 0
          || !Number.isSafeInteger(parsed[1]) || parsed[1] < 0) {
          errors.push({ code: 'invalid_options', path: 'options.alreadyDisposedKeys', message: 'each key must come from a previous plan disposedKeys' });
          fatal = true;
        } else {
          keys.add(keyFor(parsed[0], parsed[1]));
        }
      }
    }
  }
  if (options.alreadyDisposedIds !== undefined) {
    if (!Array.isArray(options.alreadyDisposedIds)) {
      errors.push({ code: 'invalid_options', path: 'options.alreadyDisposedIds', message: 'must be an array of ids' });
      fatal = true;
    } else {
      for (const id of options.alreadyDisposedIds) {
        if (typeof id !== 'string' || id.length === 0) {
          errors.push({ code: 'invalid_options', path: 'options.alreadyDisposedIds', message: 'each id must be a non-empty string' });
          fatal = true;
        } else {
          ids.add(id);
        }
      }
    }
  }
  return { keys, ids, fatal };
}

function emptySummary() {
  return {
    inputCount: 0, resourceCount: 0, occurrenceCount: 0,
    disposeCount: 0, heldCount: 0, duplicateCount: 0,
    conflictCount: 0, unknownCount: 0, sharedCacheCount: 0,
    borrowedCount: 0, instanceOwnedCount: 0, alreadyDisposedCount: 0,
    errorCount: 0,
  };
}

function failedPlan(errors, inputCount) {
  const summary = emptySummary();
  summary.inputCount = inputCount;
  summary.errorCount = errors.length;
  return freezeDeep({
    ok: false,
    steps: [], held: [], duplicates: [], conflicts: [], unknown: [],
    errors: errors.map((e) => ({ ...e })),
    disposedKeys: [],
    summary,
  });
}

// ── 핵심 API: 해제 계획 ──────────────────────────────────────────────────────

/**
 * planDispose(descriptors, options?)
 *
 * descriptors: 기술자 배열. 자원 기술자는
 *   { id, kind: 'texture'|'material'|'geometry', ownership, generation?,
 *     ownerId?, source?, alreadyDisposed?, userData?: { ownMaterial?, ... },
 *     map?/normalMap?...: 텍스처 기술자 (재질의 경우) }
 * 컨테이너 기술자는
 *   { id?, kind: 'mesh'|'sprite'|'group'|..., material?, geometry?,
 *     children?, userData?: { ownMaterial? } }
 * options: { alreadyDisposedKeys?: string[], alreadyDisposedIds?: string[] }
 *
 * 반환(깊은 동결): { ok, steps, held, duplicates, conflicts, unknown,
 *                    errors, disposedKeys, summary }
 *   steps: 해제 순서대로 정렬된 { order, id, generation, key, kind,
 *          ownership: 'instance_owned', action: 'dispose', sources, ownerIds }
 *   held:  해제하지 않는 자원 { id, generation, key, kind, ownership,
 *          reason: 'shared_cache'|'borrowed'|'unknown'|'conflict'|
 *                  'already_disposed'|'invalid', sources, ownerIds }
 * ok는 errors가 없을 때만 true다. unknown/conflict 보류는 안전하게 실행
 * 가능한 계획이지만 audit에서 잠재 누수로 드러난다.
 */
export function planDispose(descriptors, options) {
  const errors = [];
  const inputCount = Array.isArray(descriptors) ? descriptors.length : 0;

  if (!Array.isArray(descriptors)) {
    errors.push({ code: 'invalid_input', path: 'descriptors', message: 'descriptors must be an array' });
    return failedPlan(errors, 0);
  }
  // 오염 입력은 전체 fail-closed: 어떤 자원도 해제 계획에 넣지 않는다.
  if (!validateInput(descriptors, 'descriptors', errors)) {
    return failedPlan(errors, inputCount);
  }
  if (options !== undefined && !validateInput(options, 'options', errors)) {
    return failedPlan(errors, inputCount);
  }
  const already = readAlreadyDisposed(options, errors);
  if (already.fatal) return failedPlan(errors, inputCount);

  const occurrences = expandDescriptors(descriptors, errors);

  // 같은 id+generation끼리 그룹화한다.
  const groups = new Map();
  for (const occ of occurrences) {
    const key = keyFor(occ.id, occ.generation);
    let group = groups.get(key);
    if (!group) {
      group = {
        id: occ.id, generation: occ.generation, key,
        kinds: new Set(), claims: new Set(), sources: new Set(),
        ownerIds: new Set(), count: 0, invalid: false,
        alreadyDisposedFlags: new Set(),
      };
      groups.set(key, group);
    }
    group.count += 1;
    group.kinds.add(occ.kind);
    for (const claim of occ.claims) group.claims.add(claim);
    if (occ.source) group.sources.add(occ.source);
    if (occ.ownerId) group.ownerIds.add(occ.ownerId);
    if (occ.invalid) group.invalid = true;
    group.alreadyDisposedFlags.add(occ.alreadyDisposed);
  }

  const steps = [];
  const held = [];
  const duplicates = [];
  const conflicts = [];
  const summary = emptySummary();
  summary.inputCount = inputCount;
  summary.occurrenceCount = occurrences.length;
  summary.resourceCount = groups.size;

  const sortedGroups = [...groups.values()].sort((a, b) => {
    const kindA = [...a.kinds][0];
    const kindB = [...b.kinds][0];
    return compareResource(
      { kind: kindA, id: a.id, generation: a.generation },
      { kind: kindB, id: b.id, generation: b.generation },
    );
  });

  for (const group of sortedGroups) {
    const kinds = sortedUnique([...group.kinds]);
    const kind = kinds.length === 1 ? kinds[0] : 'unknown';
    const knownClaims = sortedUnique([...group.claims].filter((c) => c !== 'unknown'));
    const sources = sortedUnique([...group.sources]);
    const ownerIds = sortedUnique([...group.ownerIds]);
    const duplicateReasons = [];
    if (group.count > 1) duplicateReasons.push('duplicate_occurrence');

    const isAlreadyDisposed = already.keys.has(group.key)
      || already.ids.has(group.id)
      || group.alreadyDisposedFlags.has(true);
    const alreadyDisagreement = group.alreadyDisposedFlags.size > 1;

    let conflictReason = null;
    if (kinds.length > 1) conflictReason = 'kind_conflict';
    else if (knownClaims.length > 1) conflictReason = 'ownership_conflict';
    else if (alreadyDisagreement && knownClaims[0] === 'instance_owned') {
      conflictReason = 'already_disposed_disagreement';
    }

    const resolvedOwnership = knownClaims.length === 1 ? knownClaims[0] : 'unknown';

    if (conflictReason) {
      // 충돌 시 fail-closed: 해제 금지 + 충돌 보고.
      conflicts.push({
        id: group.id, generation: group.generation, key: group.key,
        kinds, ownerships: knownClaims, reason: conflictReason, sources, ownerIds,
      });
      held.push({
        id: group.id, generation: group.generation, key: group.key, kind,
        ownership: 'unknown', reason: 'conflict', sources, ownerIds,
      });
      summary.conflictCount += 1;
    } else if (group.invalid || kind === 'unknown') {
      held.push({
        id: group.id, generation: group.generation, key: group.key, kind,
        ownership: 'unknown', reason: 'invalid', sources, ownerIds,
      });
      summary.unknownCount += 1;
    } else if (isAlreadyDisposed) {
      // 멱등: 이미 해제된 자원은 다시 계획하지 않는다.
      duplicateReasons.push('already_disposed');
      held.push({
        id: group.id, generation: group.generation, key: group.key, kind,
        ownership: resolvedOwnership, reason: 'already_disposed', sources, ownerIds,
      });
      summary.alreadyDisposedCount += 1;
      if (resolvedOwnership === 'instance_owned') summary.instanceOwnedCount += 1;
      if (resolvedOwnership === 'shared_cache') summary.sharedCacheCount += 1;
      if (resolvedOwnership === 'borrowed') summary.borrowedCount += 1;
      if (resolvedOwnership === 'unknown') summary.unknownCount += 1;
    } else if (resolvedOwnership === 'instance_owned') {
      steps.push({
        order: 0, // 정렬 후 부여
        id: group.id, generation: group.generation, key: group.key, kind,
        ownership: 'instance_owned', action: 'dispose', sources, ownerIds,
      });
      summary.instanceOwnedCount += 1;
    } else {
      held.push({
        id: group.id, generation: group.generation, key: group.key, kind,
        ownership: resolvedOwnership, reason: resolvedOwnership, sources, ownerIds,
      });
      if (resolvedOwnership === 'shared_cache') summary.sharedCacheCount += 1;
      if (resolvedOwnership === 'borrowed') summary.borrowedCount += 1;
      if (resolvedOwnership === 'unknown') summary.unknownCount += 1;
    }

    if (duplicateReasons.length > 0) {
      duplicates.push({
        id: group.id, generation: group.generation, key: group.key, kind,
        count: group.count, reasons: duplicateReasons, sources, ownerIds,
      });
    }
  }

  steps.sort(compareResource);
  steps.forEach((step, i) => { step.order = i; });
  held.sort(compareResource);
  duplicates.sort(compareResource);
  conflicts.sort((a, b) => compareStr(a.id, b.id) || a.generation - b.generation);

  summary.disposeCount = steps.length;
  summary.heldCount = held.length;
  summary.duplicateCount = duplicates.length;
  summary.errorCount = errors.length;

  return freezeDeep({
    ok: errors.length === 0,
    steps,
    held,
    duplicates,
    conflicts,
    unknown: held.filter((h) => h.reason === 'unknown' || h.reason === 'invalid'),
    errors: errors.map((e) => ({ ...e })),
    disposedKeys: steps.map((s) => s.key),
    summary,
  });
}

// ── 감사 ─────────────────────────────────────────────────────────────────────

/**
 * auditDisposePlan(plan, descriptors, options?)
 * 주어진 계획이 기술자 기준으로 안전한지 감사한다. 기대 계획을 다시 계산해
 * 비교하므로, 본편이 계획을 잘못 실행/변형했는지도 잡아낸다.
 * 반환(동결): { ok, leakCandidates, potentialLeakCandidates,
 *               doubleDisposeCandidates, wrongfulDisposeCandidates,
 *               orderViolations, errors, summary }
 *   leakCandidates: instance_owned인데 계획에 없어 새는 자원.
 *   potentialLeakCandidates: unknown/conflict/invalid로 보류된 자원.
 *   doubleDisposeCandidates: 계획에 2회 이상 있거나 이미 해제된 자원.
 *   wrongfulDisposeCandidates: shared/borrowed/unknown 등 해제하면 안 되는 자원.
 */
export function auditDisposePlan(plan, descriptors, options) {
  const errors = [];
  const emptyAudit = (errs) => freezeDeep({
    ok: false,
    leakCandidates: [], potentialLeakCandidates: [],
    doubleDisposeCandidates: [], wrongfulDisposeCandidates: [],
    orderViolations: [],
    errors: errs.map((e) => ({ ...e })),
    summary: {
      leakCount: 0, potentialLeakCount: 0, doubleDisposeCount: 0,
      wrongfulDisposeCount: 0, orderViolationCount: 0, plannedDisposeCount: 0,
    },
  });

  if (!isPlainObject(plan) || !Array.isArray(plan.steps)) {
    errors.push({ code: 'invalid_plan', path: 'plan', message: 'plan must be an object with a steps array' });
    return emptyAudit(errors);
  }
  if (!validateInput(plan, 'plan', errors)) return emptyAudit(errors);

  const expected = planDispose(descriptors, options);
  if (expected.errors.length > 0 && expected.steps.length === 0 && expected.held.length === 0) {
    return emptyAudit(expected.errors.map((e) => ({ ...e })));
  }

  const already = readAlreadyDisposed(options, []);
  const expectedStepKeys = new Map(expected.steps.map((s) => [s.key, s]));
  const heldByKey = new Map(expected.held.map((h) => [h.key, h]));

  const plannedCounts = new Map();
  const plannedEntries = [];
  plan.steps.forEach((step, i) => {
    if (!isPlainObject(step) || typeof step.id !== 'string' || step.id.length === 0
      || !RESOURCE_KINDS.includes(step.kind)) {
      errors.push({ code: 'invalid_plan', path: `plan.steps[${i}]`, message: 'step must have id and a resource kind' });
      return;
    }
    const generation = Number.isSafeInteger(step.generation) && step.generation >= 0
      ? step.generation : 0;
    const key = keyFor(step.id, generation);
    plannedCounts.set(key, (plannedCounts.get(key) || 0) + 1);
    plannedEntries.push({ id: step.id, generation, key, kind: step.kind, index: i });
  });

  const leakCandidates = expected.steps
    .filter((s) => !plannedCounts.has(s.key))
    .map((s) => ({
      id: s.id, generation: s.generation, key: s.key, kind: s.kind,
      reason: 'instance_owned_not_planned', sources: [...s.sources], ownerIds: [...s.ownerIds],
    }));

  const potentialLeakCandidates = expected.held
    .filter((h) => h.reason === 'unknown' || h.reason === 'conflict' || h.reason === 'invalid')
    .map((h) => ({
      id: h.id, generation: h.generation, key: h.key, kind: h.kind,
      reason: h.reason, sources: [...h.sources], ownerIds: [...h.ownerIds],
    }));

  const doubleDisposeCandidates = [];
  const wrongfulDisposeCandidates = [];
  for (const entry of plannedEntries) {
    const count = plannedCounts.get(entry.key);
    const isAlready = already.keys.has(entry.key) || already.ids.has(entry.id);
    if (count > 1 || isAlready) {
      if (!doubleDisposeCandidates.some((d) => d.key === entry.key)) {
        doubleDisposeCandidates.push({
          id: entry.id, generation: entry.generation, key: entry.key, kind: entry.kind,
          count, reason: isAlready ? 'already_disposed' : 'planned_multiple_times',
        });
      }
    }
    if (!expectedStepKeys.has(entry.key)) {
      const heldEntry = heldByKey.get(entry.key);
      if (!wrongfulDisposeCandidates.some((w) => w.key === entry.key)) {
        wrongfulDisposeCandidates.push({
          id: entry.id, generation: entry.generation, key: entry.key, kind: entry.kind,
          reason: heldEntry ? heldEntry.reason : 'not_in_descriptors',
        });
      }
    }
  }

  const orderViolations = [];
  for (let i = 1; i < plannedEntries.length; i += 1) {
    const prev = plannedEntries[i - 1];
    const curr = plannedEntries[i];
    if (KIND_RANK[curr.kind] < KIND_RANK[prev.kind]) {
      orderViolations.push({
        index: curr.index, id: curr.id, kind: curr.kind,
        previousId: prev.id, previousKind: prev.kind,
        reason: 'dispose_order_must_be_texture_material_geometry',
      });
    }
  }

  leakCandidates.sort(compareResource);
  potentialLeakCandidates.sort(compareResource);
  doubleDisposeCandidates.sort(compareResource);
  wrongfulDisposeCandidates.sort(compareResource);

  const ok = errors.length === 0
    && leakCandidates.length === 0
    && potentialLeakCandidates.length === 0
    && doubleDisposeCandidates.length === 0
    && wrongfulDisposeCandidates.length === 0
    && orderViolations.length === 0;

  return freezeDeep({
    ok,
    leakCandidates,
    potentialLeakCandidates,
    doubleDisposeCandidates,
    wrongfulDisposeCandidates,
    orderViolations,
    errors: errors.map((e) => ({ ...e })),
    summary: {
      leakCount: leakCandidates.length,
      potentialLeakCount: potentialLeakCandidates.length,
      doubleDisposeCount: doubleDisposeCandidates.length,
      wrongfulDisposeCount: wrongfulDisposeCandidates.length,
      orderViolationCount: orderViolations.length,
      plannedDisposeCount: plannedEntries.length,
    },
  });
}

// ── 재진입 시뮬레이션 ────────────────────────────────────────────────────────

/**
 * simulateReentry(cycles, options?)
 * 마을↔필드 반복 진입을 시뮬레이션한다. cycles는 진입 1회마다의 기술자
 * 배열, 또는 { label, descriptors } 객체의 배열이다.
 * 해제된 키는 다음 사이클로 이월되어 이중해제가 막히고(멱등), 공유 캐시는
 * 매 사이클 보류되며, 인스턴스 소유 자원은 사이클마다 정확히 1회 해제된다.
 * 같은 id를 재생성하는 자원은 generation을 올려야 새 자원으로 해제된다.
 * 반환(동결): { ok, cycles: [{ index, label, plan, audit,
 *               cumulativeDisposedCount }], leakCandidates,
 *               potentialLeakCandidates, doubleDisposeCandidates,
 *               totalDisposeCount, sharedCacheDisposedCount, summary }
 * ok가 true이면 반복 진입에서 누적 누수 0, 이중해제 0이 검증된 것이다.
 * (계획 수준 검증이며 실제 WebGL 메모리 반환은 미검증이다.)
 */
export function simulateReentry(cycles, options) {
  const errors = [];
  const failed = (errs) => freezeDeep({
    ok: false,
    cycles: [], leakCandidates: [], potentialLeakCandidates: [],
    doubleDisposeCandidates: [], totalDisposeCount: 0,
    sharedCacheDisposedCount: 0,
    errors: errs.map((e) => ({ ...e })),
    summary: { cycleCount: 0, leakCount: 0, potentialLeakCount: 0, doubleDisposeCount: 0 },
  });

  if (!Array.isArray(cycles)) {
    errors.push({ code: 'invalid_input', path: 'cycles', message: 'cycles must be an array' });
    return failed(errors);
  }
  if (!validateInput(cycles, 'cycles', errors)) return failed(errors);
  if (options !== undefined && !validateInput(options, 'options', errors)) return failed(errors);

  const initial = readAlreadyDisposed(options, errors);
  if (initial.fatal) return failed(errors);

  const carriedKeys = [...initial.keys];
  const carriedSet = new Set(carriedKeys);
  const cycleResults = [];
  const leakCandidates = [];
  const potentialLeakCandidates = [];
  const doubleDisposeCandidates = [];
  let totalDisposeCount = 0;
  let sharedCacheDisposedCount = 0;
  let allOk = true;

  cycles.forEach((cycle, index) => {
    let label = `cycle-${index}`;
    let descriptors = cycle;
    if (isPlainObject(cycle) && Array.isArray(cycle.descriptors)) {
      descriptors = cycle.descriptors;
      if (typeof cycle.label === 'string' && cycle.label.length > 0) label = cycle.label;
    }
    if (!Array.isArray(descriptors)) {
      allOk = false;
      cycleResults.push({
        index, label,
        plan: planDispose([], undefined),
        audit: auditDisposePlan({ steps: [] }, [], undefined),
        cumulativeDisposedCount: totalDisposeCount,
        error: 'cycle descriptors must be an array',
      });
      return;
    }

    const cycleOptions = {
      alreadyDisposedKeys: [...carriedKeys],
      alreadyDisposedIds: [...initial.ids],
    };
    const plan = planDispose(descriptors, cycleOptions);
    const audit = auditDisposePlan(plan, descriptors, cycleOptions);

    for (const step of plan.steps) {
      if (step.ownership !== 'instance_owned') sharedCacheDisposedCount += 1;
      if (!carriedSet.has(step.key)) {
        carriedSet.add(step.key);
        carriedKeys.push(step.key);
      }
    }
    totalDisposeCount += plan.steps.length;
    if (!plan.ok || !audit.ok) allOk = false;

    for (const leak of audit.leakCandidates) {
      leakCandidates.push({ ...leak, cycleIndex: index, cycleLabel: label });
    }
    for (const leak of audit.potentialLeakCandidates) {
      potentialLeakCandidates.push({ ...leak, cycleIndex: index, cycleLabel: label });
    }
    for (const dbl of audit.doubleDisposeCandidates) {
      doubleDisposeCandidates.push({ ...dbl, cycleIndex: index, cycleLabel: label });
    }

    cycleResults.push({
      index, label, plan, audit,
      cumulativeDisposedCount: carriedKeys.length,
    });
  });

  return freezeDeep({
    ok: allOk
      && leakCandidates.length === 0
      && potentialLeakCandidates.length === 0
      && doubleDisposeCandidates.length === 0
      && sharedCacheDisposedCount === 0,
    cycles: cycleResults,
    leakCandidates,
    potentialLeakCandidates,
    doubleDisposeCandidates,
    totalDisposeCount,
    sharedCacheDisposedCount,
    errors: [],
    summary: {
      cycleCount: cycles.length,
      leakCount: leakCandidates.length,
      potentialLeakCount: potentialLeakCandidates.length,
      doubleDisposeCount: doubleDisposeCandidates.length,
    },
  });
}

/**
 * 단일 기술자의 소유권 주장만 빠르게 분류한다(그룹 충돌 판정은 planDispose 담당).
 * 반환: 'shared_cache' | 'instance_owned' | 'borrowed' | 'unknown' | 'conflict'
 */
export function classifyOwnership(descriptor) {
  const errors = [];
  if (!isPlainObject(descriptor) || !validateInput(descriptor, 'descriptor', errors)) {
    return 'unknown';
  }
  const kind = RESOURCE_KINDS.includes(descriptor.kind) ? descriptor.kind : 'material';
  const { claims, invalid } = claimedOwnerships(descriptor, kind, 'descriptor', errors);
  if (invalid) return 'unknown';
  const known = sortedUnique(claims.filter((c) => c !== 'unknown'));
  if (known.length > 1) return 'conflict';
  if (known.length === 1) return known[0];
  return 'unknown';
}

export default planDispose;
