// arka-collision-v1.js — 아르카 성단 충돌 다크엔진 모듈 v1.0.0 (순수 로직)
//
// 범위: 원(2D)/구(3D) 충돌 판정, 균일 그리드 광역 단계, 상대속도 기반 충돌 강도,
//       분리/반발 해소(순차 임펄스), 터널링 방지(고속 이동 구간 swept 검사),
//       결정적 틱, 정확히-한-번 충돌 이벤트(접촉 에피소드 단위, 쌍 중복 방지).
// 비범위: 렌더, 본편 배선, 빔/미사일/실드/폭발/비행 (별도 모듈 담당).
// 상태: verified=false, applied=false — 본편 배선·렌더·실기기 미검증.
//
// 계약:
// - 입력은 평문(plain data)만 받는다. getter/setter, __proto__/constructor/prototype 키,
//   심볼 키, 알 수 없는 필드, NaN/Infinity, 음수/0 반경은 거부한다.
//   입력은 own-property 디스크립터로 스냅샷하며 caller getter를 호출하지 않는다.
//   Proxy 트랩이 던지거나 재진입하면 typed rejection으로 fail-closed 한다.
//   (무해한 Proxy의 데이터도 평문 스냅샷으로 복사되므로 라이브 트랩은 보관되지 않는다.)
// - 모든 실패는 { ok:false, error:{code,message} } 로 반환하고 상태를 바꾸지 않는다.
// - 틱은 단조 증가. 같은 틱+같은 dt 재호출은 no-op(replayed:true, 이벤트 재발행 없음),
//   같은 틱+다른 dt는 TICK_CONFLICT, 틱 역행은 TICK_REGRESSION.
// - 저장 복원은 지문(fingerprint)과 리비전을 검증한 뒤 원자적으로 커밋한다.
//   리비전 롤백 금지, 같은 리비전+다른 지문은 라인리지 충돌로 거부.
//   지문은 무키 해시라 변조 탐지용일 뿐 호스트 권한 증명이 아니다.
// - 결정성: Date/random을 쓰지 않고, 개체·쌍 처리는 id 정렬 순서를 따른다.

export const VERSION = '1.0.0';
export const VERIFIED = false;
export const APPLIED = false;

export const LIMITS = Object.freeze({
  maxEntitiesCap: 4096,
  defaultMaxEntities: 1024,
  defaultCellSize: 64,
  minCellSize: 0.001,
  maxCellSize: 1e6,
  maxCoord: 1e6,
  maxRadius: 1e4,
  maxSpeed: 1e5,
  maxMass: 1e6,
  maxDt: 1,
  maxIdLength: 64,
  intensityRefSpeed: 100,
});

const EPS = 1e-9;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

// ---------------------------------------------------------------------------
// 결과 헬퍼
// ---------------------------------------------------------------------------
function ok(extra) {
  return Object.freeze({ ok: true, ...extra });
}
function fail(code, message) {
  return Object.freeze({ ok: false, error: Object.freeze({ code, message }) });
}

// ---------------------------------------------------------------------------
// 평문 스냅샷: 디스크립터 기반, getter 미호출, 적대적 입력 fail-closed
// ---------------------------------------------------------------------------
function isPlainObjectValue(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

// 허용 필드만 있는 평문 객체를 스냅샷한다. 반환: {value} 또는 {error}
function snapshotPlain(input, allowedFields, what) {
  let names;
  try {
    if (!isPlainObjectValue(input)) {
      return { error: fail('NOT_PLAIN', `${what}: plain object required`) };
    }
    const symbols = Object.getOwnPropertySymbols(input);
    if (symbols.length > 0) return { error: fail('NOT_PLAIN', `${what}: symbol keys rejected`) };
    names = Object.getOwnPropertyNames(input);
  } catch {
    return { error: fail('HOSTILE_INPUT', `${what}: input inspection failed`) };
  }
  const out = {};
  for (const name of names) {
    if (RESERVED_KEYS.has(name)) {
      return { error: fail('RESERVED_KEY', `${what}: reserved key "${name}" rejected`) };
    }
    if (!allowedFields.has(name)) {
      return { error: fail('UNKNOWN_FIELD', `${what}: unknown field "${name}"`) };
    }
    let desc;
    try {
      desc = Object.getOwnPropertyDescriptor(input, name);
    } catch {
      return { error: fail('HOSTILE_INPUT', `${what}: descriptor access failed`) };
    }
    if (!desc || !('value' in desc)) {
      return { error: fail('ACCESSOR_REJECTED', `${what}: getter/setter for "${name}" rejected`) };
    }
    if (!desc.enumerable) {
      return { error: fail('NOT_PLAIN', `${what}: non-enumerable field "${name}" rejected`) };
    }
    out[name] = desc.value;
  }
  return { value: out };
}

function finiteNumber(v, what, { min = -Infinity, max = Infinity, exclusiveMin = false } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    return { error: fail('BAD_NUMBER', `${what}: finite number required`) };
  }
  if (exclusiveMin ? v <= min : v < min) {
    return { error: fail('OUT_OF_RANGE', `${what}: below allowed minimum`) };
  }
  if (v > max) return { error: fail('OUT_OF_RANGE', `${what}: above allowed maximum`) };
  return { value: v === 0 ? 0 : v }; // -0 정규화
}

function validId(v, what) {
  if (typeof v !== 'string' || v.length === 0 || v.length > LIMITS.maxIdLength) {
    return { error: fail('BAD_ID', `${what}: id must be 1..${LIMITS.maxIdLength} chars`) };
  }
  if (RESERVED_KEYS.has(v) || !ID_PATTERN.test(v)) {
    return { error: fail('BAD_ID', `${what}: id charset/reserved violation`) };
  }
  return { value: v };
}

// ---------------------------------------------------------------------------
// 지문: canonical JSON + FNV-1a 이중 시드 (변조 탐지용, 권한 증명 아님)
// ---------------------------------------------------------------------------
function canonical(value) {
  if (value === null) return 'null';
  if (typeof value === 'number') return String(value === 0 ? 0 : value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

function fingerprintOf(payload) {
  const text = canonical(payload);
  const hash = (seed) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (text.charCodeAt(i) >> 8) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return `${hash(0x811c9dc5)}${hash(0x01000193)}`;
}

// ---------------------------------------------------------------------------
// 월드 레지스트리 (위조 월드 거부) + 재진입 펜스
// ---------------------------------------------------------------------------
const worlds = new WeakSet();

function checkWorld(world) {
  if (world === null || typeof world !== 'object' || !worlds.has(world)) {
    return fail('FORGED_WORLD', 'world was not created by createCollisionWorld');
  }
  if (world._disposed) return fail('DISPOSED', 'world is disposed');
  if (world._busy) return fail('REENTRANT', 'nested mutator call rejected');
  return null;
}

// 스냅샷 도중 dispose가 끼어들면 바깥 커밋을 중단한다.
function fenceAborted(world) {
  return world._disposed || world._disposePending;
}

const CONFIG_FIELDS = new Set(['cellSize', 'maxEntities', 'restitution']);
const ENTITY_FIELDS = new Set(['id', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'radius', 'mass', 'static']);
const STEP_FIELDS = new Set(['tick', 'dt']);
const VELOCITY_FIELDS = new Set(['vx', 'vy', 'vz']);

function parseConfig(input) {
  const snap = snapshotPlain(input ?? {}, CONFIG_FIELDS, 'config');
  if (snap.error) return snap;
  const c = snap.value;
  const cellSize = c.cellSize === undefined
    ? { value: LIMITS.defaultCellSize }
    : finiteNumber(c.cellSize, 'config.cellSize', { min: LIMITS.minCellSize, max: LIMITS.maxCellSize });
  if (cellSize.error) return cellSize;
  let maxEntities = LIMITS.defaultMaxEntities;
  if (c.maxEntities !== undefined) {
    if (!Number.isSafeInteger(c.maxEntities) || c.maxEntities < 1 || c.maxEntities > LIMITS.maxEntitiesCap) {
      return { error: fail('OUT_OF_RANGE', `config.maxEntities: 1..${LIMITS.maxEntitiesCap}`) };
    }
    maxEntities = c.maxEntities;
  }
  const restitution = c.restitution === undefined
    ? { value: 0.5 }
    : finiteNumber(c.restitution, 'config.restitution', { min: 0, max: 1 });
  if (restitution.error) return restitution;
  return { value: { cellSize: cellSize.value, maxEntities, restitution: restitution.value } };
}

function parseEntity(input) {
  const snap = snapshotPlain(input, ENTITY_FIELDS, 'entity');
  if (snap.error) return snap;
  const e = snap.value;
  const id = validId(e.id, 'entity');
  if (id.error) return id;
  const num = (name, required, opts) => {
    if (e[name] === undefined) {
      return required ? { error: fail('MISSING_FIELD', `entity.${name} required`) } : { value: 0 };
    }
    return finiteNumber(e[name], `entity.${name}`, opts);
  };
  const coord = { min: -LIMITS.maxCoord, max: LIMITS.maxCoord };
  const speed = { min: -LIMITS.maxSpeed, max: LIMITS.maxSpeed };
  const fields = {};
  for (const [name, required, opts] of [
    ['x', true, coord], ['y', true, coord], ['z', false, coord],
    ['vx', false, speed], ['vy', false, speed], ['vz', false, speed],
  ]) {
    const r = num(name, required, opts);
    if (r.error) return r;
    fields[name] = r.value;
  }
  const radius = e.radius === undefined
    ? { error: fail('MISSING_FIELD', 'entity.radius required') }
    : finiteNumber(e.radius, 'entity.radius', { min: 0, max: LIMITS.maxRadius, exclusiveMin: true });
  if (radius.error) return radius;
  const mass = e.mass === undefined
    ? { value: 1 }
    : finiteNumber(e.mass, 'entity.mass', { min: 0, max: LIMITS.maxMass, exclusiveMin: true });
  if (mass.error) return mass;
  let isStatic = false;
  if (e.static !== undefined) {
    if (typeof e.static !== 'boolean') return { error: fail('BAD_TYPE', 'entity.static: boolean required') };
    isStatic = e.static;
  }
  if (isStatic && (fields.vx !== 0 || fields.vy !== 0 || fields.vz !== 0)) {
    return { error: fail('STATIC_VELOCITY', 'static entity must have zero velocity') };
  }
  return {
    value: {
      id: id.value, ...fields,
      radius: radius.value, mass: mass.value, static: isStatic,
    },
  };
}

export function createCollisionWorld(configInput) {
  const parsed = parseConfig(configInput);
  if (parsed.error) return parsed.error;
  const world = {
    _config: parsed.value,
    _entities: new Map(),
    _activePairs: new Set(),
    _tick: -1,
    _lastStepKey: null,
    _revision: 0,
    _busy: false,
    _disposed: false,
    _disposePending: false,
  };
  worlds.add(world);
  return ok({ world, version: VERSION, verified: VERIFIED, applied: APPLIED });
}

export function disposeWorld(world) {
  if (world === null || typeof world !== 'object' || !worlds.has(world)) {
    return fail('FORGED_WORLD', 'world was not created by createCollisionWorld');
  }
  if (world._busy) {
    world._disposePending = true; // 바깥 커밋 중단 후 처분
    return ok({ deferred: true });
  }
  world._disposed = true;
  world._entities.clear();
  world._activePairs.clear();
  return ok({ deferred: false });
}

function bumpRevision(world) {
  if (world._revision >= Number.MAX_SAFE_INTEGER - 1) return false;
  world._revision += 1;
  return true;
}

export function addEntity(world, entityInput) {
  const bad = checkWorld(world);
  if (bad) return bad;
  world._busy = true;
  try {
    const parsed = parseEntity(entityInput);
    if (parsed.error) return parsed.error;
    if (fenceAborted(world)) return fail('DISPOSED', 'disposed during input snapshot');
    const e = parsed.value;
    if (world._entities.has(e.id)) return fail('DUPLICATE_ID', `entity id "${e.id}" already exists`);
    if (world._entities.size >= world._config.maxEntities) {
      return fail('ENTITY_CAP', `maxEntities ${world._config.maxEntities} reached`);
    }
    if (!bumpRevision(world)) return fail('REVISION_CAP', 'revision exhausted');
    world._entities.set(e.id, e);
    return ok({ id: e.id, revision: world._revision, count: world._entities.size });
  } finally {
    world._busy = false;
    if (world._disposePending) { world._disposed = true; world._disposePending = false; }
  }
}

export function removeEntity(world, idInput) {
  const bad = checkWorld(world);
  if (bad) return bad;
  const id = validId(idInput, 'removeEntity');
  if (id.error) return id.error;
  if (!world._entities.has(id.value)) return fail('UNKNOWN_ID', `entity id "${id.value}" not found`);
  if (!bumpRevision(world)) return fail('REVISION_CAP', 'revision exhausted');
  world._entities.delete(id.value);
  for (const key of [...world._activePairs]) {
    const [a, b] = key.split('|');
    if (a === id.value || b === id.value) world._activePairs.delete(key);
  }
  return ok({ id: id.value, revision: world._revision, count: world._entities.size });
}

export function setVelocity(world, idInput, velocityInput) {
  const bad = checkWorld(world);
  if (bad) return bad;
  world._busy = true;
  try {
    const id = validId(idInput, 'setVelocity');
    if (id.error) return id.error;
    const snap = snapshotPlain(velocityInput, VELOCITY_FIELDS, 'velocity');
    if (snap.error) return snap.error;
    if (fenceAborted(world)) return fail('DISPOSED', 'disposed during input snapshot');
    const ent = world._entities.get(id.value);
    if (!ent) return fail('UNKNOWN_ID', `entity id "${id.value}" not found`);
    if (ent.static) return fail('STATIC_VELOCITY', 'static entity velocity is fixed at zero');
    const speed = { min: -LIMITS.maxSpeed, max: LIMITS.maxSpeed };
    const next = { vx: ent.vx, vy: ent.vy, vz: ent.vz };
    for (const name of ['vx', 'vy', 'vz']) {
      if (snap.value[name] !== undefined) {
        const r = finiteNumber(snap.value[name], `velocity.${name}`, speed);
        if (r.error) return r.error;
        next[name] = r.value;
      }
    }
    if (!bumpRevision(world)) return fail('REVISION_CAP', 'revision exhausted');
    Object.assign(ent, next);
    return ok({ id: id.value, revision: world._revision });
  } finally {
    world._busy = false;
    if (world._disposePending) { world._disposed = true; world._disposePending = false; }
  }
}

// ---------------------------------------------------------------------------
// 순수 판정 헬퍼 (호스트/검증용, 동일 계약)
// ---------------------------------------------------------------------------
const SHAPE_FIELDS = new Set(['x', 'y', 'z', 'vx', 'vy', 'vz', 'radius', 'mass', 'static']);

export function circlesOverlap(aInput, bInput) {
  const parseShape = (input, id) => {
    const snap = snapshotPlain(input, SHAPE_FIELDS, 'shape');
    if (snap.error) return snap;
    return parseEntity({ id, ...snap.value });
  };
  const a = parseShape(aInput, 'a');
  if (a.error) return a.error;
  const b = parseShape(bInput, 'b');
  if (b.error) return b.error;
  const dx = b.value.x - a.value.x;
  const dy = b.value.y - a.value.y;
  const dz = b.value.z - a.value.z;
  const dist = Math.hypot(dx, dy, dz);
  const sum = a.value.radius + b.value.radius;
  return ok({
    overlap: dist < sum - EPS,
    touching: Math.abs(dist - sum) <= EPS,
    distance: dist,
    penetration: Math.max(0, sum - dist),
  });
}

// 상대 운동 구간 p + t*d (t in [0,1]) 가 반경 합 R 구에 처음 닿는 t. 없으면 null.
function sweptTOI(px, py, pz, dx, dy, dz, radiusSum) {
  const c = px * px + py * py + pz * pz - radiusSum * radiusSum;
  if (c <= 0) return 0; // 시작부터 겹침/접촉
  const a = dx * dx + dy * dy + dz * dz;
  if (a <= EPS) return null;
  const b = 2 * (px * dx + py * dy + pz * dz);
  if (b >= 0) return null; // 멀어지는 중
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

// ---------------------------------------------------------------------------
// 광역 단계: 균일 그리드. swept AABB(이전→현재 위치 + 반경)를 셀에 삽입.
// ---------------------------------------------------------------------------
function broadPhasePairs(entities, prev, cellSize) {
  const grid = new Map();
  for (const e of entities) {
    const p = prev.get(e.id);
    const minX = Math.min(p.x, e.x) - e.radius;
    const maxX = Math.max(p.x, e.x) + e.radius;
    const minY = Math.min(p.y, e.y) - e.radius;
    const maxY = Math.max(p.y, e.y) + e.radius;
    const minZ = Math.min(p.z, e.z) - e.radius;
    const maxZ = Math.max(p.z, e.z) + e.radius;
    const x0 = Math.floor(minX / cellSize); const x1 = Math.floor(maxX / cellSize);
    const y0 = Math.floor(minY / cellSize); const y1 = Math.floor(maxY / cellSize);
    const z0 = Math.floor(minZ / cellSize); const z1 = Math.floor(maxZ / cellSize);
    // 셀 폭주 방지: 거대 개체는 전용 버킷에서 전원과 후보가 된다.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > 512) {
      const key = '|huge';
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(e.id);
      continue;
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = `${cx},${cy},${cz}`;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(e.id);
        }
      }
    }
  }
  const pairKeys = new Set();
  const huge = grid.get('|huge') ?? [];
  for (const [key, ids] of grid) {
    if (key === '|huge') continue;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const [a, b] = ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]];
        pairKeys.add(`${a}|${b}`);
      }
    }
  }
  for (const h of huge) {
    for (const e of entities) {
      if (e.id === h) continue;
      const [a, b] = h < e.id ? [h, e.id] : [e.id, h];
      pairKeys.add(`${a}|${b}`);
    }
  }
  return [...pairKeys].sort().map((key) => key.split('|'));
}

// ---------------------------------------------------------------------------
// 틱 진행: 적분 → 광역 → 협역(swept 포함) → 분리/반발 → 정확히-한-번 이벤트
// ---------------------------------------------------------------------------
export function step(world, stepInput) {
  const bad = checkWorld(world);
  if (bad) return bad;
  world._busy = true;
  try {
    const snap = snapshotPlain(stepInput, STEP_FIELDS, 'step');
    if (snap.error) return snap.error;
    if (fenceAborted(world)) return fail('DISPOSED', 'disposed during input snapshot');
    const { tick } = snap.value;
    if (!Number.isSafeInteger(tick) || tick < 0) {
      return fail('BAD_TICK', 'step.tick: non-negative safe integer required');
    }
    const dtParsed = snap.value.dt === undefined
      ? { error: fail('MISSING_FIELD', 'step.dt required') }
      : finiteNumber(snap.value.dt, 'step.dt', { min: 0, max: LIMITS.maxDt, exclusiveMin: true });
    if (dtParsed.error) return dtParsed.error;
    const dt = dtParsed.value;

    const stepKey = `${tick}:${dt}`;
    if (tick === world._tick) {
      if (stepKey === world._lastStepKey) {
        return ok({
          tick, revision: world._revision, replayed: true,
          events: Object.freeze([]),
          stats: Object.freeze({ candidates: 0, hits: 0 }),
        });
      }
      return fail('TICK_CONFLICT', `tick ${tick} already processed with different dt`);
    }
    if (tick < world._tick) return fail('TICK_REGRESSION', `tick ${tick} < current ${world._tick}`);
    if (!bumpRevision(world)) return fail('REVISION_CAP', 'revision exhausted');

    const entities = [...world._entities.values()].sort((p, q) => (p.id < q.id ? -1 : 1));
    const prev = new Map();
    for (const e of entities) {
      prev.set(e.id, { x: e.x, y: e.y, z: e.z });
      if (!e.static) {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.z += e.vz * dt;
      }
    }

    const candidates = broadPhasePairs(entities, prev, world._config.cellSize);
    const byId = new Map(entities.map((e) => [e.id, e]));
    // 판정은 적분 직후 스냅샷(cur) 기준으로 전부 먼저 수집한다.
    // 해소가 앞 쌍에서 개체를 옮겨도 뒤 쌍의 판정이 오염되지 않는다.
    const cur = new Map(entities.map((e) => [e.id, {
      x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz,
    }]));
    const events = [];
    const nextActive = new Set();
    const hitList = [];

    for (const [aId, bId] of candidates) {
      const a = byId.get(aId);
      const b = byId.get(bId);
      const pa = prev.get(aId);
      const pb = prev.get(bId);
      const ca = cur.get(aId);
      const cb = cur.get(bId);
      const radiusSum = a.radius + b.radius;

      // swept: 상대 위치 p = pb-pa, 상대 변위 d = (cb-pb)-(ca-pa)
      const toi = sweptTOI(
        pb.x - pa.x, pb.y - pa.y, pb.z - pa.z,
        (cb.x - pb.x) - (ca.x - pa.x),
        (cb.y - pb.y) - (ca.y - pa.y),
        (cb.z - pb.z) - (ca.z - pa.z),
        radiusSum,
      );
      const dx = cb.x - ca.x; const dy = cb.y - ca.y; const dz = cb.z - ca.z;
      const dist = Math.hypot(dx, dy, dz);
      const penetrating = dist < radiusSum - EPS;

      // 접촉 법선 (a→b). 중심 일치 시 id 순서 기반 결정적 법선.
      let nx; let ny; let nz;
      if (dist > EPS) { nx = dx / dist; ny = dy / dist; nz = dz / dist; }
      else { nx = 1; ny = 0; nz = 0; }

      const closing = -((cb.vx - ca.vx) * nx + (cb.vy - ca.vy) * ny + (cb.vz - ca.vz) * nz);
      const sweptHit = toi !== null && toi > 0;
      const contactHit = penetrating || (dist <= radiusSum + EPS && closing > EPS);
      if (!sweptHit && !contactHit) continue;

      const impactSpeed = Math.max(0, closing);
      const pairKey = `${aId}|${bId}`;
      if (!world._activePairs.has(pairKey)) {
        events.push(Object.freeze({
          type: 'collision',
          tick,
          aId,
          bId,
          impactSpeed,
          intensity: Math.min(1, impactSpeed / LIMITS.intensityRefSpeed),
          normal: Object.freeze({ x: nx, y: ny, z: nz }),
          penetration: Math.max(0, radiusSum - dist),
          swept: sweptHit && !penetrating,
          toi: sweptHit ? toi : null,
        }));
      }
      nextActive.add(pairKey);
      hitList.push({
        a, b, pa, pb, ca, cb, radiusSum, toi, sweptHit, penetrating, dist,
        normal: { x: nx, y: ny, z: nz },
      });
    }

    // --- 해소: id 정렬 순서의 순차 임펄스 (결정적) ---
    for (const hit of hitList) {
      const { a, b, pa, pb, ca, cb, radiusSum, toi, sweptHit, penetrating } = hit;
      const invA = a.static ? 0 : 1 / a.mass;
      const invB = b.static ? 0 : 1 / b.mass;
      const invSum = invA + invB;
      if (invSum <= 0) continue; // 둘 다 정적: 이벤트만, 이동 없음
      let { x: nx, y: ny, z: nz } = hit.normal;

      if (sweptHit && !penetrating && hit.dist > radiusSum + EPS) {
        // 터널링 방지: 접촉 시점(TOI) 위치로 되돌린다.
        // 앞선 해소 보정량(현재 위치 - cur)은 보존한다.
        if (!a.static) {
          a.x = pa.x + (ca.x - pa.x) * toi + (a.x - ca.x);
          a.y = pa.y + (ca.y - pa.y) * toi + (a.y - ca.y);
          a.z = pa.z + (ca.z - pa.z) * toi + (a.z - ca.z);
        }
        if (!b.static) {
          b.x = pb.x + (cb.x - pb.x) * toi + (b.x - cb.x);
          b.y = pb.y + (cb.y - pb.y) * toi + (b.y - cb.y);
          b.z = pb.z + (cb.z - pb.z) * toi + (b.z - cb.z);
        }
      }

      let dx = b.x - a.x; let dy = b.y - a.y; let dz = b.z - a.z;
      let dist = Math.hypot(dx, dy, dz);
      if (dist > EPS) { nx = dx / dist; ny = dy / dist; nz = dz / dist; }

      // 위치 분리: 침투량을 역질량 비율로 나눠 정확히 접촉 상태로 만든다.
      const penetrationNow = radiusSum - dist;
      if (penetrationNow > 0) {
        const corrA = penetrationNow * (invA / invSum);
        const corrB = penetrationNow * (invB / invSum);
        a.x -= nx * corrA; a.y -= ny * corrA; a.z -= nz * corrA;
        b.x += nx * corrB; b.y += ny * corrB; b.z += nz * corrB;
      }

      // 반발 임펄스: 접근 중일 때만, 접선 속도 유지(마찰 없음 v1).
      const closingNow = -((b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz);
      if (closingNow > 0) {
        const j = ((1 + world._config.restitution) * closingNow) / invSum;
        a.vx -= j * invA * nx; a.vy -= j * invA * ny; a.vz -= j * invA * nz;
        b.vx += j * invB * nx; b.vy += j * invB * ny; b.vz += j * invB * nz;
      }
    }
    const hits = hitList.length;

    world._activePairs = nextActive;
    world._tick = tick;
    world._lastStepKey = stepKey;
    return ok({
      tick,
      revision: world._revision,
      replayed: false,
      events: Object.freeze(events),
      stats: Object.freeze({ candidates: candidates.length, hits }),
    });
  } finally {
    world._busy = false;
    if (world._disposePending) { world._disposed = true; world._disposePending = false; }
  }
}

// ---------------------------------------------------------------------------
// 상태 조회 / 저장 / 복원
// ---------------------------------------------------------------------------
function entitySnapshot(e) {
  return {
    id: e.id, x: e.x, y: e.y, z: e.z,
    vx: e.vx, vy: e.vy, vz: e.vz,
    radius: e.radius, mass: e.mass, static: e.static,
  };
}

function statePayload(world) {
  return {
    version: VERSION,
    revision: world._revision,
    tick: world._tick,
    lastStepKey: world._lastStepKey,
    config: { ...world._config },
    entities: [...world._entities.values()]
      .sort((p, q) => (p.id < q.id ? -1 : 1))
      .map(entitySnapshot),
    activePairs: [...world._activePairs].sort(),
  };
}

export function serialize(world) {
  const bad = checkWorld(world);
  if (bad) return bad;
  const payload = statePayload(world);
  return ok({ snapshot: { ...payload, fingerprint: fingerprintOf(payload) } });
}

export function getState(world) {
  const bad = checkWorld(world);
  if (bad) return bad;
  const payload = statePayload(world);
  return ok({
    version: VERSION,
    verified: VERIFIED,
    applied: APPLIED,
    revision: payload.revision,
    tick: payload.tick,
    count: payload.entities.length,
    entities: payload.entities,
    activePairs: payload.activePairs.map((k) => k.split('|')),
  });
}

const SNAPSHOT_FIELDS = new Set([
  'version', 'revision', 'tick', 'lastStepKey', 'config', 'entities', 'activePairs', 'fingerprint',
]);
const RESTORE_OPTS_FIELDS = new Set(['expectedRevision']);

export function restore(world, snapshotInput, optsInput) {
  const bad = checkWorld(world);
  if (bad) return bad;
  world._busy = true;
  try {
    const optsSnap = snapshotPlain(optsInput, RESTORE_OPTS_FIELDS, 'restore options');
    if (optsSnap.error) return optsSnap.error;
    const expected = optsSnap.value.expectedRevision;
    if (!Number.isSafeInteger(expected) || expected < 0) {
      return fail('BAD_REVISION', 'expectedRevision: non-negative safe integer required');
    }
    const snap = snapshotPlain(snapshotInput, SNAPSHOT_FIELDS, 'snapshot');
    if (snap.error) return snap.error;
    if (fenceAborted(world)) return fail('DISPOSED', 'disposed during input snapshot');
    const s = snap.value;

    if (s.version !== VERSION) return fail('VERSION_MISMATCH', `snapshot version must be ${VERSION}`);
    if (!Number.isSafeInteger(s.revision) || s.revision < 0) {
      return fail('BAD_REVISION', 'snapshot.revision invalid');
    }
    if (s.revision !== expected) {
      return fail('REVISION_MISMATCH', 'snapshot revision != expectedRevision');
    }
    if (!Number.isSafeInteger(s.tick) || s.tick < -1) return fail('BAD_TICK', 'snapshot.tick invalid');
    if (s.lastStepKey !== null && typeof s.lastStepKey !== 'string') {
      return fail('BAD_TYPE', 'snapshot.lastStepKey invalid');
    }
    if (typeof s.fingerprint !== 'string' || !/^[0-9a-f]{16}$/.test(s.fingerprint)) {
      return fail('BAD_FINGERPRINT', 'snapshot.fingerprint invalid');
    }
    const config = parseConfig(s.config);
    if (config.error) return config.error;
    if (!Array.isArray(s.entities)) return fail('BAD_TYPE', 'snapshot.entities must be an array');
    if (s.entities.length > config.value.maxEntities) {
      return fail('ENTITY_CAP', 'snapshot entities exceed maxEntities');
    }
    const entities = new Map();
    for (const raw of s.entities) {
      const parsed = parseEntity(raw);
      if (parsed.error) return parsed.error;
      if (entities.has(parsed.value.id)) {
        return fail('DUPLICATE_ID', `duplicate id "${parsed.value.id}" in snapshot`);
      }
      entities.set(parsed.value.id, parsed.value);
    }
    if (!Array.isArray(s.activePairs)) return fail('BAD_TYPE', 'snapshot.activePairs must be an array');
    const activePairs = new Set();
    for (const key of s.activePairs) {
      if (typeof key !== 'string') return fail('BAD_TYPE', 'activePairs entries must be strings');
      const parts = key.split('|');
      if (parts.length !== 2 || !(parts[0] < parts[1])
        || !entities.has(parts[0]) || !entities.has(parts[1])) {
        return fail('BAD_PAIR', `activePair "${key}" invalid`);
      }
      if (activePairs.has(key)) return fail('BAD_PAIR', `activePair "${key}" duplicated`);
      activePairs.add(key);
    }
    if (fenceAborted(world)) return fail('DISPOSED', 'disposed during input snapshot');

    // 지문 검증: 정규화된 페이로드 기준으로 재계산한다.
    const payload = {
      version: VERSION,
      revision: s.revision,
      tick: s.tick,
      lastStepKey: s.lastStepKey,
      config: config.value,
      entities: [...entities.values()]
        .sort((p, q) => (p.id < q.id ? -1 : 1))
        .map(entitySnapshot),
      activePairs: [...activePairs].sort(),
    };
    if (fingerprintOf(payload) !== s.fingerprint) {
      return fail('FINGERPRINT_MISMATCH', 'snapshot fingerprint verification failed');
    }

    // 롤백 금지 + 라인리지: 리비전이 뒤로 가면 거부, 같으면 지문이 같아야 no-op.
    if (s.revision < world._revision) {
      return fail('ROLLBACK_REJECTED', `snapshot revision ${s.revision} < current ${world._revision}`);
    }
    if (s.revision === world._revision) {
      const current = statePayload(world);
      if (fingerprintOf(current) !== s.fingerprint) {
        return fail('LINEAGE_CONFLICT', 'same revision but different state fingerprint');
      }
      return ok({ revision: world._revision, restored: false, noop: true });
    }

    // 원자 커밋: 검증이 모두 끝난 뒤 한 번에 교체한다.
    world._config = config.value;
    world._entities = entities;
    world._activePairs = activePairs;
    world._tick = s.tick;
    world._lastStepKey = s.lastStepKey;
    world._revision = s.revision;
    return ok({ revision: world._revision, restored: true, noop: false });
  } finally {
    world._busy = false;
    if (world._disposePending) { world._disposed = true; world._disposePending = false; }
  }
}
