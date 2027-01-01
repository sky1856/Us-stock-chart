// 아르카 성단 비행 — 다크엔진 순수 로직 모듈 v1.0.0
// 위치/속도/가속 · 선회율/최고속도/가속 한계 · 편대 슬롯 유지 · 행성별 비행 특성.
// 결정적 고정 틱, 분할 전진 = 일괄 전진, 작업 예산 부분 전진/재개.
// 빔·미사일·실드·폭발·충돌은 이 모듈 범위 밖(병렬 담당)이며 여기서 다루지 않는다.
// 아스트라 항법 코어(#1037)와도 분리: 여기는 기체 운동 적분만, 경로 계획은 하지 않는다.
// 호스트/렌더/네트워크/난수/시계 없음. verified/applied=false —
// 본편 배선·렌더·실기기 검증 전에는 true가 되지 않는다.
export const VERSION = '1.0.0';
export const VERIFIED = false;
export const APPLIED = false;

const MAX_CRAFT = 256;
const MAX_TICK = 100000000;          // 절대 틱 상한
const MAX_ADVANCE = 1000000;         // 한 호출 최대 전진 틱
const MAX_BUDGET = 100000000;        // 작업 예산(craft-tick) 상한
const WORLD_BOUND = 1000000;         // 위치 경계(단위: m 가정)
const HARD_SPEED = 1000;
const TICK_RATES = new Set([10, 20, 30, 60]);
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;

// 행성별 비행 특성. 기준 기체: 최고속도 120, 가속 30, 선회 1.2 rad/s.
// - aurelion 아우렐리온: 대칭 안정 — 슬롯 복원 강함, 편향 없음, 감쇠 큼.
// - selene   셀레네:     사선 고속 요격 — 최고속도/선회/가속 우위, 슬롯 느슨, 요격 리드 큼.
// - karkados 카르카도스: 비대칭 중량 — 질량 큼, 느린 선회/가속, 횡방향 비대칭 편향.
// - idra     이드라:     동심링 부유 — 저속, 수직 부유 진동, 링 슬롯, 강한 수직 안정.
export const PLANETS = Object.freeze({
  aurelion: Object.freeze({ maxSpeed: 120, accel: 27, turnRate: 1.08, mass: 1.0,
    slotStiffness: 1.6, slotDamping: 0.9, lateralBias: 0, hoverAmp: 0, hoverRate: 0,
    interceptLead: 1.0, ringFactor: 1.0 }),
  selene: Object.freeze({ maxSpeed: 162, accel: 36, turnRate: 1.5, mass: 0.85,
    slotStiffness: 0.7, slotDamping: 0.4, lateralBias: 0, hoverAmp: 0, hoverRate: 0,
    interceptLead: 1.6, ringFactor: 1.0 }),
  karkados: Object.freeze({ maxSpeed: 96, accel: 16.5, turnRate: 0.66, mass: 1.8,
    slotStiffness: 1.0, slotDamping: 0.6, lateralBias: 0.08, hoverAmp: 0, hoverRate: 0,
    interceptLead: 0.8, ringFactor: 1.0 }),
  idra: Object.freeze({ maxSpeed: 84, accel: 21, turnRate: 0.96, mass: 0.9,
    slotStiffness: 1.2, slotDamping: 1.1, lateralBias: 0, hoverAmp: 2.5, hoverRate: 0.05,
    interceptLead: 0.9, ringFactor: 1.25 }),
});

const die = (m) => { throw new RangeError('ArkaFlight: ' + m); };
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const int = (v, lo, hi, m) => (isInt(v, lo, hi) ? v : die(m));
const num = (v, lo, hi, m) =>
  (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : die(m));
const id = (v, m = 'id') => (typeof v === 'string' && ID_RE.test(v) ? v : die(m));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// 적대적 입력 방어: 평문 데이터만 스냅샷 복사한다. getter/Proxy 트랩/심볼 키/
// __proto__·constructor·prototype 키/비유한 수는 거부하고, 어떤 트랩 예외도
// 실패로 닫는다. 복사본만 이후 로직에 쓰므로 원본의 사후 변조는 닿지 않는다.
function snapshotPlain(value, depth = 0) {
  if (depth > 12) die('input too deep');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) die('non-finite number');
    return value;
  }
  if (typeof value !== 'object') die('non-plain input');
  try {
    const proto = Object.getPrototypeOf(value);
    const own = Reflect.ownKeys(value);
    if (own.some((k) => typeof k !== 'string')) die('symbol key');
    if (Array.isArray(value)) {
      if (value.length > 8192) die('input array too large');
      // length 외 키가 있으면(추가 속성/구멍) 거부
      if (own.length !== value.length + 1) die('hostile array shape');
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, i);
        if (!d || !('value' in d) || !d.enumerable) die('hostile array element');
        out.push(snapshotPlain(d.value, depth + 1));
      }
      return out;
    }
    if (proto !== Object.prototype && proto !== null) die('non-plain object');
    const keys = Object.keys(value);
    if (keys.length !== own.length) die('hidden property');
    if (keys.length > 256) die('input object too large');
    const out = {};
    for (const k of keys) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') die('forbidden key');
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d) || !d.enumerable) die('hostile property');
      out[k] = snapshotPlain(d.value, depth + 1);
    }
    return out;
  } catch (e) {
    if (e instanceof RangeError && /^ArkaFlight:/.test(e.message)) throw e;
    die('hostile input');
  }
}
const plainObj = (v, m) => {
  const s = snapshotPlain(v);
  if (!s || typeof s !== 'object' || Array.isArray(s)) die(m);
  return s;
};
function onlyKeys(obj, allowed, m) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) die(m + ': unknown key ' + k);
}
const freezeDeep = (v) => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const x of Object.values(v)) freezeDeep(x);
    Object.freeze(v);
  }
  return v;
};
// FNV-1a 지문 — 변조 탐지용이며 권위/인증이 아니다.
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
// 정규 직렬화: 키 정렬 + 수치는 왕복 가능한 십진 표기(-0은 0으로).
function canon(v) {
  if (v === undefined) die('missing field');
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') return JSON.stringify(v === 0 ? 0 : v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
const fingerprint = (obj) => hashStr(canon(obj));

// ---- 벡터 ----
const vec = (raw, bound, m) => {
  const o = plainObj(raw, m);
  onlyKeys(o, ['x', 'y', 'z'], m);
  return { x: num(o.x, -bound, bound, m + '.x'),
           y: num(o.y, -bound, bound, m + '.y'),
           z: num(o.z, -bound, bound, m + '.z') };
};
const len = (v) => Math.hypot(v.x, v.y, v.z);
const scaleTo = (v, max) => {
  const l = len(v);
  if (l <= max || l === 0) return { ...v };
  const s = max / l;
  return { x: v.x * s, y: v.y * s, z: v.z * s };
};
function headingVec(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
}
// 단위벡터 a를 b 쪽으로 최대 maxAngle만큼 회전(결정적 slerp).
function rotateToward(a, b, maxAngle) {
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1);
  const angle = Math.acos(dot);
  if (angle <= maxAngle || angle === 0) return { ...b };
  if (angle > Math.PI - 1e-9) {
    // 정반대: 결정적 직교축으로 돈다.
    const axis = Math.abs(a.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    let px = a.y * axis.z - a.z * axis.y;
    let py = a.z * axis.x - a.x * axis.z;
    let pz = a.x * axis.y - a.y * axis.x;
    const pl = Math.hypot(px, py, pz);
    px /= pl; py /= pl; pz /= pl;
    const c = Math.cos(maxAngle), s = Math.sin(maxAngle);
    return { x: a.x * c + px * s, y: a.y * c + py * s, z: a.z * c + pz * s };
  }
  const t = maxAngle / angle;
  const s = Math.sin(angle);
  const wa = Math.sin((1 - t) * angle) / s;
  const wb = Math.sin(t * angle) / s;
  const r = { x: a.x * wa + b.x * wb, y: a.y * wa + b.y * wb, z: a.z * wa + b.z * wb };
  const rl = len(r) || 1;
  return { x: r.x / rl, y: r.y / rl, z: r.z / rl };
}

// ---- 정의/명령 파싱 ----
function parseOrder(raw, m = 'order') {
  const o = plainObj(raw, m);
  onlyKeys(o, ['mode', 'desiredVelocity', 'desiredHeading', 'desiredSpeed'], m);
  const mode = o.mode ?? (o.desiredVelocity ? 'velocity'
    : o.desiredHeading ? 'heading' : die(m + '.mode'));
  if (mode === 'hold' || mode === 'formation') {
    if (o.desiredVelocity || o.desiredHeading || o.desiredSpeed !== undefined)
      die(m + ': ' + mode + ' takes no target');
    return { mode };
  }
  if (mode === 'velocity') {
    if (o.desiredHeading || o.desiredSpeed !== undefined) die(m + ': mixed target');
    return { mode, desiredVelocity: vec(o.desiredVelocity, HARD_SPEED, m + '.desiredVelocity') };
  }
  if (mode === 'heading') {
    if (o.desiredVelocity) die(m + ': mixed target');
    const h = plainObj(o.desiredHeading, m + '.desiredHeading');
    onlyKeys(h, ['yaw', 'pitch'], m + '.desiredHeading');
    return { mode,
      desiredHeading: { yaw: num(h.yaw, -Math.PI * 4, Math.PI * 4, m + '.yaw'),
                        pitch: num(h.pitch, -Math.PI / 2, Math.PI / 2, m + '.pitch') },
      desiredSpeed: num(o.desiredSpeed ?? 0, 0, HARD_SPEED, m + '.desiredSpeed') };
  }
  die(m + '.mode');
}

function parseDefinition(raw) {
  const def = plainObj(raw, 'definition');
  onlyKeys(def, ['tickRate', 'craft'], 'definition');
  const tickRate = def.tickRate ?? 30;
  if (!TICK_RATES.has(tickRate)) die('tickRate');
  if (!Array.isArray(def.craft) || def.craft.length < 1 || def.craft.length > MAX_CRAFT)
    die('craft');
  const craft = new Map();
  for (const c of def.craft) {
    const o = plainObj(c, 'craft entry');
    onlyKeys(o, ['id', 'planet', 'position', 'velocity', 'heading', 'leaderId', 'slot', 'order'],
      'craft entry');
    const cid = id(o.id, 'craft id');
    if (craft.has(cid)) die('duplicate craft');
    if (!Object.prototype.hasOwnProperty.call(PLANETS, o.planet)) die('planet');
    const trait = PLANETS[o.planet];
    const position = vec(o.position, WORLD_BOUND, 'position');
    const velocity = o.velocity ? vec(o.velocity, HARD_SPEED, 'velocity') : { x: 0, y: 0, z: 0 };
    if (len(velocity) > trait.maxSpeed) die('initial velocity above planet maxSpeed');
    let heading;
    if (o.heading) {
      const h = plainObj(o.heading, 'heading');
      onlyKeys(h, ['yaw', 'pitch'], 'heading');
      heading = headingVec(num(h.yaw, -Math.PI * 4, Math.PI * 4, 'yaw'),
                           num(h.pitch, -Math.PI / 2, Math.PI / 2, 'pitch'));
    } else if (len(velocity) > 0) {
      const l = len(velocity);
      heading = { x: velocity.x / l, y: velocity.y / l, z: velocity.z / l };
    } else heading = { x: 0, y: 0, z: 1 };
    const leaderId = o.leaderId === undefined ? null : id(o.leaderId, 'leaderId');
    if (leaderId === cid) die('self leader');
    const slot = o.slot ? vec(o.slot, WORLD_BOUND, 'slot') : { x: 0, y: 0, z: 0 };
    if (leaderId === null && o.slot) die('slot without leader');
    const order = o.order ? parseOrder(o.order)
      : { mode: leaderId ? 'formation' : 'hold' };
    craft.set(cid, { id: cid, planet: o.planet, position, velocity, heading,
                     leaderId, slot, order });
  }
  // 리더 존재 + 순환 금지(깊이 상한으로 판정).
  for (const c of craft.values()) {
    let cur = c, depth = 0;
    while (cur.leaderId) {
      cur = craft.get(cur.leaderId);
      if (!cur) die('unknown leader');
      if (++depth > MAX_CRAFT) die('leader cycle');
    }
  }
  const sorted = [...craft.values()].sort((a, b) => cmp(a.id, b.id));
  return { tickRate, craft: sorted };
}

// 정의 지문: 기체 구성(행성/리더/슬롯/틱레이트)이 다르면 복원 거부.
function definitionFingerprint(def) {
  return fingerprint({ tickRate: def.tickRate,
    craft: def.craft.map((c) => ({ id: c.id, planet: c.planet,
      leaderId: c.leaderId, slot: c.slot })) });
}

// ---- 한 틱 적분 (작업 복사본 위에서만) ----
function stepTick(state, def, tick) {
  const dt = 1 / def.tickRate;
  const start = new Map(state.craft.map((c) => [c.id, c]));
  const next = [];
  for (let i = 0; i < state.craft.length; i++) {
    const c = state.craft[i];
    const trait = PLANETS[c.planet];
    const order = c.order;
    // 목표 속도 결정
    let desired = { x: 0, y: 0, z: 0 };
    let desiredDir = null;
    if (order.mode === 'velocity') {
      desired = scaleTo(order.desiredVelocity, trait.maxSpeed);
      if (len(desired) > 0) { const l = len(desired);
        desiredDir = { x: desired.x / l, y: desired.y / l, z: desired.z / l }; }
    } else if (order.mode === 'heading') {
      desiredDir = headingVec(order.desiredHeading.yaw, order.desiredHeading.pitch);
      const sp = Math.min(order.desiredSpeed, trait.maxSpeed);
      desired = { x: desiredDir.x * sp, y: desiredDir.y * sp, z: desiredDir.z * sp };
    } else if (order.mode === 'formation' && c.leaderId) {
      const leader = start.get(c.leaderId);
      // 슬롯은 틱 시작 시점 리더 위치 기준 — 순서 의존성 제거(분할=일괄 핵심).
      const ring = trait.ringFactor;
      const target = { x: leader.position.x + c.slot.x * ring,
                       y: leader.position.y + c.slot.y * ring,
                       z: leader.position.z + c.slot.z * ring };
      if (trait.hoverAmp > 0) {
        // 이드라 동심링 부유: 절대 틱 + 기체 순번 위상(결정적).
        target.y += Math.sin(tick * trait.hoverRate + i * (Math.PI * 2 / 3)) * trait.hoverAmp;
      }
      const err = { x: target.x - c.position.x, y: target.y - c.position.y,
                    z: target.z - c.position.z };
      // 감쇠는 리더 상대속도 기준 — 절대속도 감쇠는 정상상태 슬롯 오차를 남긴다.
      desired = scaleTo({
        x: leader.velocity.x + err.x * trait.slotStiffness
           - (c.velocity.x - leader.velocity.x) * trait.slotDamping * 0.1,
        y: leader.velocity.y + err.y * trait.slotStiffness
           - (c.velocity.y - leader.velocity.y) * trait.slotDamping * 0.1,
        z: leader.velocity.z + err.z * trait.slotStiffness
           - (c.velocity.z - leader.velocity.z) * trait.slotDamping * 0.1,
      }, trait.maxSpeed);
      if (len(desired) > 0) { const l = len(desired);
        desiredDir = { x: desired.x / l, y: desired.y / l, z: desired.z / l }; }
    }
    // 선회 한계: 기수는 목표 방향으로 turnRate*dt까지만 돈다.
    const heading = desiredDir
      ? rotateToward(c.heading, desiredDir, trait.turnRate * dt)
      : { ...c.heading };
    // 가속 한계: 속도 변화량 크기 <= accel*dt. 중량 행성은 이미 낮은 accel로 반영.
    let dv = { x: desired.x - c.velocity.x, y: desired.y - c.velocity.y,
               z: desired.z - c.velocity.z };
    dv = scaleTo(dv, trait.accel * dt);
    let velocity = { x: c.velocity.x + dv.x, y: c.velocity.y + dv.y,
                     z: c.velocity.z + dv.z };
    // 카르카도스 비대칭 편향: 기수 횡방향 결정적 드리프트(가속 한계 안).
    if (trait.lateralBias > 0) {
      let px = heading.z, pz = -heading.x; // up×heading 근사 횡축
      const pl = Math.hypot(px, pz);
      if (pl > 1e-9) {
        px /= pl; pz /= pl;
        const b = trait.lateralBias * trait.accel * dt;
        velocity = { x: velocity.x + px * b, y: velocity.y, z: velocity.z + pz * b };
      }
    }
    velocity = scaleTo(velocity, trait.maxSpeed);
    let position = { x: c.position.x + velocity.x * dt,
                     y: c.position.y + velocity.y * dt,
                     z: c.position.z + velocity.z * dt };
    // 세계 경계: 넘으면 경계에 고정하고 바깥 속도 성분 제거(폭발/NaN 방지).
    for (const axis of ['x', 'y', 'z']) {
      if (position[axis] > WORLD_BOUND) { position[axis] = WORLD_BOUND;
        if (velocity[axis] > 0) velocity[axis] = 0; }
      if (position[axis] < -WORLD_BOUND) { position[axis] = -WORLD_BOUND;
        if (velocity[axis] < 0) velocity[axis] = 0; }
    }
    for (const v of [position, velocity, heading])
      for (const axis of ['x', 'y', 'z'])
        if (!Number.isFinite(v[axis])) die('non-finite state after tick');
    next.push({ ...c, position, velocity, heading });
  }
  state.craft = next;
}

// 요격 리드 지점(순수 계산, 상태 변경 없음): 셀레네 사선 요격 특성 노출용.
export function interceptPoint(raw) {
  const o = plainObj(raw, 'intercept');
  onlyKeys(o, ['planet', 'from', 'targetPosition', 'targetVelocity'], 'intercept');
  if (!Object.prototype.hasOwnProperty.call(PLANETS, o.planet)) die('planet');
  const trait = PLANETS[o.planet];
  const from = vec(o.from, WORLD_BOUND, 'from');
  const tp = vec(o.targetPosition, WORLD_BOUND, 'targetPosition');
  const tv = vec(o.targetVelocity, HARD_SPEED, 'targetVelocity');
  const dist = len({ x: tp.x - from.x, y: tp.y - from.y, z: tp.z - from.z });
  const tof = dist / trait.maxSpeed;
  const lead = tof * trait.interceptLead;
  return freezeDeep({ timeOfFlight: tof,
    point: { x: tp.x + tv.x * lead, y: tp.y + tv.y * lead, z: tp.z + tv.z * lead } });
}

export function createArkaFlight(rawDef) {
  const def = parseDefinition(rawDef);
  const defFp = definitionFingerprint(def);
  // 내부 상태: craft 배열(id 정렬 고정), tick, revision, pending(부분 전진 잔여)
  let state = { tick: 0, revision: 0, pending: null,
    craft: def.craft.map((c) => ({ ...c, position: { ...c.position },
      velocity: { ...c.velocity }, heading: { ...c.heading },
      slot: { ...c.slot }, order: JSON.parse(JSON.stringify(c.order)) })) };

  const cloneState = (s) => JSON.parse(JSON.stringify(s));
  const publicCraft = (c) => ({ id: c.id, planet: c.planet,
    position: { ...c.position }, velocity: { ...c.velocity },
    heading: { ...c.heading }, speed: len(c.velocity),
    leaderId: c.leaderId, slot: { ...c.slot },
    order: JSON.parse(JSON.stringify(c.order)) });

  function parseAdvanceOpts(raw, baseTick, ticks) {
    if (raw === undefined) return { budget: null, commands: [] };
    const o = plainObj(raw, 'advance options');
    onlyKeys(o, ['budget', 'commands'], 'advance options');
    const budget = o.budget === undefined ? null
      : int(o.budget, 0, MAX_BUDGET, 'budget');
    let commands = [];
    if (o.commands !== undefined) {
      if (!Array.isArray(o.commands) || o.commands.length > 4096) die('commands');
      const seen = new Set();
      commands = o.commands.map((cmd) => {
        const c = plainObj(cmd, 'command');
        onlyKeys(c, ['tick', 'craftId', 'order'], 'command');
        const tick = int(c.tick, 0, MAX_TICK, 'command.tick');
        if (tick < baseTick || tick >= baseTick + ticks)
          die('command tick outside advance window');
        const craftId = id(c.craftId, 'command.craftId');
        if (!state.craft.some((x) => x.id === craftId)) die('command unknown craft');
        const key = tick + ':' + craftId;
        if (seen.has(key)) die('duplicate command for tick/craft');
        seen.add(key);
        return { tick, craftId, order: parseOrder(c.order, 'command.order') };
      }).sort((a, b) => a.tick - b.tick || cmp(a.craftId, b.craftId));
    }
    return { budget, commands };
  }

  // 공통 전진: 작업 복사본에서 처리 후 한 번에 커밋(원자성).
  // budget(craft-tick)이 모자라면 가능한 틱만 전진하고 잔여를 pending에 남긴다.
  function runAdvance(work, ticks, commands, budget) {
    const perTick = work.craft.length;
    let allowed = ticks;
    if (budget !== null) allowed = Math.min(ticks, Math.floor(budget / perTick));
    const byTick = new Map();
    for (const cmd of commands) {
      if (!byTick.has(cmd.tick)) byTick.set(cmd.tick, []);
      byTick.get(cmd.tick).push(cmd);
    }
    for (let n = 0; n < allowed; n++) {
      const tick = work.tick;
      for (const cmd of byTick.get(tick) ?? []) {
        const target = work.craft.find((c) => c.id === cmd.craftId);
        target.order = JSON.parse(JSON.stringify(cmd.order));
      }
      stepTick(work, def, tick);
      work.tick = tick + 1;
    }
    const remaining = ticks - allowed;
    const future = commands.filter((c) => c.tick >= work.tick);
    work.pending = remaining > 0
      ? { remainingTicks: remaining, commands: future } : null;
    return { advancedTicks: allowed, remainingTicks: remaining,
             done: remaining === 0, tick: work.tick };
  }

  function advanceTicks(rawTicks, rawOpts) {
    const ticks = int(snapshotPlain(rawTicks), 0, MAX_ADVANCE, 'ticks');
    if (state.pending) die('pending advance: resumeAdvance first');
    if (state.tick + ticks > MAX_TICK) die('tick overflow');
    const { budget, commands } = parseAdvanceOpts(rawOpts, state.tick, ticks);
    if (ticks === 0) {
      if (commands.length) die('command tick outside advance window');
      return freezeDeep({ advancedTicks: 0, remainingTicks: 0, done: true,
        tick: state.tick, revision: state.revision, noop: true });
    }
    const work = cloneState(state);
    const r = runAdvance(work, ticks, commands, budget);
    if (r.advancedTicks > 0 || work.pending) {
      work.revision = state.revision + 1;
      state = work;
    }
    return freezeDeep({ ...r, revision: state.revision, noop: r.advancedTicks === 0 && !state.pending });
  }

  // 절대 틱까지 전진. 같은 틱 재호출은 no-op(정확히 한 번), 과거는 롤백 거부.
  function advanceTo(rawTarget, rawOpts) {
    const target = int(snapshotPlain(rawTarget), 0, MAX_TICK, 'targetTick');
    if (target < state.tick) die('rollback forbidden');
    if (target === state.tick) {
      if (rawOpts !== undefined) {
        const { commands } = parseAdvanceOpts(rawOpts, state.tick, 0);
        if (commands.length) die('command tick outside advance window');
      }
      return freezeDeep({ advancedTicks: 0, remainingTicks: 0, done: true,
        tick: state.tick, revision: state.revision, noop: true });
    }
    return advanceTicks(target - state.tick, rawOpts);
  }

  function resumeAdvance(rawOpts) {
    if (!state.pending) die('no pending advance');
    let budget = null;
    if (rawOpts !== undefined) {
      const o = plainObj(rawOpts, 'resume options');
      onlyKeys(o, ['budget'], 'resume options');
      budget = o.budget === undefined ? null : int(o.budget, 0, MAX_BUDGET, 'budget');
    }
    const work = cloneState(state);
    const { remainingTicks, commands } = work.pending;
    work.pending = null;
    const r = runAdvance(work, remainingTicks, commands, budget);
    if (r.advancedTicks > 0 || work.pending) {
      work.revision = state.revision + 1;
      state = work;
    }
    return freezeDeep({ ...r, revision: state.revision,
      noop: r.advancedTicks === 0 });
  }

  function setOrder(rawId, rawOrder) {
    if (state.pending) die('pending advance: resumeAdvance first');
    const craftId = id(snapshotPlain(rawId), 'craftId');
    const order = parseOrder(rawOrder);
    const idx = state.craft.findIndex((c) => c.id === craftId);
    if (idx < 0) die('unknown craft');
    if (canon(state.craft[idx].order) === canon(order))
      return freezeDeep({ changed: false, revision: state.revision, noop: true });
    const work = cloneState(state);
    work.craft[idx].order = order;
    work.revision = state.revision + 1;
    state = work;
    return freezeDeep({ changed: true, revision: state.revision, noop: false });
  }

  function exportState() {
    const body = { version: VERSION, definitionFingerprint: defFp,
      tick: state.tick, revision: state.revision,
      pending: state.pending ? JSON.parse(JSON.stringify(state.pending)) : null,
      craft: state.craft.map((c) => ({ id: c.id, planet: c.planet,
        position: { ...c.position }, velocity: { ...c.velocity },
        heading: { ...c.heading }, leaderId: c.leaderId, slot: { ...c.slot },
        order: JSON.parse(JSON.stringify(c.order)) })) };
    return freezeDeep({ ...body, fingerprint: fingerprint(body) });
  }

  // 복원: 평문/버전/정의 지문/본문 지문/리비전·틱 단조성을 전부 검증한 뒤
  // 새 상태를 완성해서 한 번에 교체한다(원자 커밋). 실패 시 현재 상태 무변경.
  // 같은 tick+revision+fingerprint 재복원은 no-op, 과거 복원(롤백)은 거부,
  // 같은 tick/revision인데 내용이 다른 포크도 거부.
  function restoreState(raw) {
    const s = plainObj(raw, 'saved state');
    onlyKeys(s, ['version', 'definitionFingerprint', 'tick', 'revision',
                 'pending', 'craft', 'fingerprint'], 'saved state');
    if (s.version !== VERSION) die('saved version');
    if (s.definitionFingerprint !== defFp) die('definition fingerprint mismatch');
    const tick = int(s.tick, 0, MAX_TICK, 'saved tick');
    const revision = int(s.revision, 0, Number.MAX_SAFE_INTEGER, 'saved revision');
    if (typeof s.fingerprint !== 'string' || !/^[0-9a-f]{8}$/.test(s.fingerprint))
      die('saved fingerprint');
    const { fingerprint: _fp, ...body } = s;
    if (fingerprint(body) !== s.fingerprint) die('saved state tampered');
    if (!Array.isArray(s.craft) || s.craft.length !== def.craft.length)
      die('saved craft count');
    const byId = new Map(def.craft.map((c) => [c.id, c]));
    const seen = new Set();
    const craft = s.craft.map((entry) => {
      const o = plainObj(entry, 'saved craft');
      onlyKeys(o, ['id', 'planet', 'position', 'velocity', 'heading',
                   'leaderId', 'slot', 'order'], 'saved craft');
      const cid = id(o.id, 'saved craft id');
      if (seen.has(cid)) die('saved duplicate craft');
      seen.add(cid);
      const base = byId.get(cid);
      if (!base) die('saved unknown craft');
      if (o.planet !== base.planet || o.leaderId !== base.leaderId ||
          canon(o.slot) !== canon(base.slot)) die('saved craft definition mismatch');
      const position = vec(o.position, WORLD_BOUND, 'saved position');
      const velocity = vec(o.velocity, HARD_SPEED, 'saved velocity');
      if (len(velocity) > PLANETS[base.planet].maxSpeed + 1e-9)
        die('saved velocity above planet maxSpeed');
      const headingRaw = vec(o.heading, 1 + 1e-9, 'saved heading');
      const hl = len(headingRaw);
      if (hl < 1 - 1e-6 || hl > 1 + 1e-6) die('saved heading not unit');
      const heading = Math.abs(hl - 1) <= 1e-12 ? headingRaw
        : { x: headingRaw.x / hl, y: headingRaw.y / hl, z: headingRaw.z / hl };
      return { id: cid, planet: base.planet, position, velocity, heading,
               leaderId: base.leaderId, slot: { ...base.slot },
               order: parseOrder(o.order, 'saved order') };
    }).sort((a, b) => cmp(a.id, b.id));
    let pending = null;
    if (s.pending !== null) {
      const p = plainObj(s.pending, 'saved pending');
      onlyKeys(p, ['remainingTicks', 'commands'], 'saved pending');
      const remainingTicks = int(p.remainingTicks, 1, MAX_ADVANCE, 'saved remainingTicks');
      if (tick + remainingTicks > MAX_TICK) die('saved pending overflow');
      // 명령은 복원 틱 이후 구간만 허용(과거 명령 재실행 금지).
      const { commands } = parseAdvanceOpts({ commands: p.commands }, tick, remainingTicks);
      pending = { remainingTicks, commands };
    }
    // 단조성: 롤백/포크 거부, 동일 상태 재복원 no-op.
    const currentFp = exportState().fingerprint;
    if (tick < state.tick || revision < state.revision) die('rollback forbidden');
    if (tick === state.tick && revision === state.revision) {
      if (s.fingerprint === currentFp)
        return freezeDeep({ restored: false, noop: true, tick, revision });
      die('forked state at same tick/revision');
    }
    if (tick === state.tick && s.fingerprint !== currentFp && revision === state.revision)
      die('forked state');
    state = { tick, revision, pending, craft };
    return freezeDeep({ restored: true, noop: false, tick, revision });
  }

  return Object.freeze({
    version: VERSION, verified: VERIFIED, applied: APPLIED,
    tickRate: def.tickRate, definitionFingerprint: defFp,
    getTick: () => state.tick,
    getRevision: () => state.revision,
    hasPending: () => state.pending !== null,
    getCraft: (rawId) => {
      const cid = id(snapshotPlain(rawId), 'craftId');
      const c = state.craft.find((x) => x.id === cid);
      if (!c) die('unknown craft');
      return freezeDeep(publicCraft(c));
    },
    getState: () => freezeDeep({ tick: state.tick, revision: state.revision,
      pending: state.pending
        ? { remainingTicks: state.pending.remainingTicks } : null,
      craft: state.craft.map(publicCraft) }),
    advanceTicks, advanceTo, resumeAdvance, setOrder, exportState, restoreState,
  });
}
