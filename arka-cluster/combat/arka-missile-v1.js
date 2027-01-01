// 아르카 성단 미사일 — 다크뮤즈엔진 순수 로직 모듈 v1.0.0
// 유도(비례항법 근사·선회율 상한) · 근접신관 · 무장 지연 · 연료/수명
// · 기만(ECM/플레어) · 근접방어 요격 · 탄약/재장전. 정수 고정소수점, 결정적.
// 호스트/렌더/네트워크 없음. 피해는 후보 사건으로만 내보내며 적용은 호스트 몫.
// 빔 모듈과 영역이 다르며 중복 권위를 만들지 않는다.
// verified/applied=false — 본편 배선·실기기 검증 전에는 true가 되지 않는다.
export const VERSION = '1.0.0';
export const VERIFIED = false;
export const APPLIED = false;

// 행성별 프리셋: 색이 아니라 구조(속도/선회/신관/살보/기만내성)가 다르다.
export const PRESETS = Object.freeze({
  aurelion: Object.freeze({ speed: 900, turnPermille: 180, fuseRadius: 12000, armingTicks: 20, lifetimeTicks: 600, seekerRange: 400000, ecmResistPermille: 500, salvo: 4, reloadTicks: 300 }),
  selene: Object.freeze({ speed: 1400, turnPermille: 110, fuseRadius: 8000, armingTicks: 12, lifetimeTicks: 450, seekerRange: 500000, ecmResistPermille: 350, salvo: 2, reloadTicks: 220 }),
  karkados: Object.freeze({ speed: 750, turnPermille: 260, fuseRadius: 16000, armingTicks: 30, lifetimeTicks: 800, seekerRange: 320000, ecmResistPermille: 700, salvo: 6, reloadTicks: 420 }),
  idra: Object.freeze({ speed: 600, turnPermille: 200, fuseRadius: 20000, armingTicks: 40, lifetimeTicks: 1000, seekerRange: 600000, ecmResistPermille: 850, salvo: 1, reloadTicks: 600 }),
});

const MAX_LAUNCHERS = 64, MAX_DEFENSES = 64, MAX_MISSILES = 1024;
const MAX_TICK = 100000000, MAX_COORD = 2000000000, MAX_EVENTS = 50000;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;
const die = (m) => { throw new RangeError('ArkaMissile: ' + m); };
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const int = (v, lo, hi, m) => (isInt(v, lo, hi) ? v : die(m));
const id = (v, m = 'id') => (typeof v === 'string' && ID_RE.test(v) ? v : die(m));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function snapshotPlain(value, depth = 0) {
  if (depth > 12) die('input too deep');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') { if (!Number.isFinite(value)) die('non-finite'); return value; }
  if (typeof value !== 'object') die('non-plain input');
  let proto; try { proto = Object.getPrototypeOf(value); } catch { die('hostile input'); }
  if (Array.isArray(value)) {
    if (value.length > 4096) die('array too large');
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) die('hostile element');
      out.push(snapshotPlain(d.value, depth + 1));
    }
    return out;
  }
  if (proto !== Object.prototype && proto !== null) die('non-plain object');
  let keys; try { keys = Object.keys(value); } catch { die('hostile input'); }
  if (keys.length > 256) die('object too large');
  const out = {};
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') die('forbidden key');
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (!d || !('value' in d)) die('hostile property');
    out[k] = snapshotPlain(d.value, depth + 1);
  }
  return out;
}
const freezeDeep = (v) => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const x of Object.values(v)) freezeDeep(x); Object.freeze(v);
  } return v;
};
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
function rollPermille(seed, a, b) {
  let h = (seed ^ Math.imul(a + 1, 2654435761) ^ Math.imul(b + 1, 40503)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) % 1000;
}
const vec = (o, m) => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) die(m);
  return { x: int(o.x, -MAX_COORD, MAX_COORD, m + '.x'),
           y: int(o.y, -MAX_COORD, MAX_COORD, m + '.y'),
           z: int(o.z ?? 0, -MAX_COORD, MAX_COORD, m + '.z') };
};
const dist2 = (a, b) => {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
};

function parseDefinition(raw) {
  const def = snapshotPlain(raw);
  if (!def || typeof def !== 'object' || Array.isArray(def)) die('definition');
  const seed = int(def.seed ?? 1, 0, 0xffffffff, 'seed');
  if (!Array.isArray(def.launchers) || def.launchers.length < 1 ||
      def.launchers.length > MAX_LAUNCHERS) die('launchers');
  const launchers = new Map();
  for (const l of def.launchers) {
    const lid = id(l.id, 'launcher id');
    if (launchers.has(lid)) die('duplicate launcher');
    const preset = l.preset !== undefined ? PRESETS[l.preset] : undefined;
    if (l.preset !== undefined && !preset) die('unknown preset');
    const p = preset || {};
    const pick = (k, lo, hi, dflt) => int(l[k] ?? p[k] ?? dflt, lo, hi, 'launcher.' + k);
    launchers.set(lid, {
      id: lid, pos: vec(l.pos, 'launcher.pos'),
      ammo: pick('ammo', 0, 100000, 24),
      speed: pick('speed', 1, 100000, 900),
      turnPermille: pick('turnPermille', 0, 1000, 180),
      fuseRadius: pick('fuseRadius', 0, 1000000, 12000),
      armingTicks: pick('armingTicks', 0, 100000, 20),
      lifetimeTicks: pick('lifetimeTicks', 1, 1000000, 600),
      seekerRange: pick('seekerRange', 0, 100000000, 400000),
      ecmResistPermille: pick('ecmResistPermille', 0, 1000, 500),
      salvo: pick('salvo', 1, 64, 1),
      reloadTicks: pick('reloadTicks', 0, 1000000, 300),
      yield: pick('yield', 0, 1000000, 100),
    });
  }
  const defenses = new Map();
  const rawDef = def.defenses ?? [];
  if (!Array.isArray(rawDef) || rawDef.length > MAX_DEFENSES) die('defenses');
  for (const d of rawDef) {
    const did = id(d.id, 'defense id');
    if (defenses.has(did)) die('duplicate defense');
    defenses.set(did, {
      id: did, pos: vec(d.pos, 'defense.pos'),
      range: int(d.range, 0, 100000000, 'defense.range'),
      cooldownTicks: int(d.cooldownTicks ?? 60, 0, 1000000, 'defense.cooldownTicks'),
      killPermille: int(d.killPermille ?? 500, 0, 1000, 'defense.killPermille'),
    });
  }
  const canonical = JSON.stringify({
    seed,
    launchers: [...launchers.values()].sort((a, b) => a.id < b.id ? -1 : 1),
    defenses: [...defenses.values()].sort((a, b) => a.id < b.id ? -1 : 1),
  });
  return { seed, launchers, defenses, fingerprint: hashStr(canonical) };
}

export function createMissileSystem(rawDef) {
  const def = parseDefinition(rawDef);
  let busy = false, disposed = false;
  let tick = 0, revision = 0, seq = 0, eventSeq = 0, chain = '00000000';
  let launchers = new Map([...def.launchers.values()].map(l =>
    [l.id, { ...l, pos: { ...l.pos }, readyTick: 0 }]));
  let defenses = new Map([...def.defenses.values()].map(d =>
    [d.id, { ...d, pos: { ...d.pos }, readyTick: 0 }]));
  let missiles = new Map();          // id -> missile (활성만; 종결은 사건으로만 남음)
  let requests = new Map();          // requestId -> {digest, missileIds} 정확히-한-번
  let events = [];

  function emit(type, data) {
    if (events.length >= MAX_EVENTS) die('event cap');
    const ev = { seq: ++eventSeq, tick, type, ...data };
    chain = hashStr(chain + JSON.stringify(ev));
    ev.chain = chain;
    events.push(ev);
    return ev;
  }
  function guard(fn) {
    if (disposed) die('disposed');
    if (busy) die('reentrant call');
    busy = true;
    try { return fn(); } finally { busy = false; }
  }

  // 발사: requestId 멱등. 같은 페이로드 재호출은 no-op, 다른 페이로드는 충돌 거부.
  function launch(rawReq) {
    return guard(() => {
      const req = snapshotPlain(rawReq);
      if (!req || typeof req !== 'object' || Array.isArray(req)) die('request');
      const requestId = id(req.requestId, 'requestId');
      const launcherId = id(req.launcherId, 'launcherId');
      const targetId = id(req.targetId, 'targetId');
      const targetPos = vec(req.targetPos, 'targetPos');
      const count = int(req.count ?? 1, 1, 64, 'count');
      const digest = hashStr(JSON.stringify({ launcherId, targetId, targetPos, count }));
      const prev = requests.get(requestId);
      if (prev) {
        if (prev.digest !== digest) die('requestId conflict');
        return freezeDeep({ ok: true, replay: true, missileIds: [...prev.missileIds] });
      }
      const l = launchers.get(launcherId);
      if (!l) die('unknown launcher');
      if (count > l.salvo) die('salvo cap');
      if (tick < l.readyTick) die('reloading');
      if (l.ammo < count) die('insufficient ammo');
      if (missiles.size + count > MAX_MISSILES) die('missile cap');
      if (events.length + count > MAX_EVENTS) die('event cap');
      // 사전 검증 완료 후에만 소비/생성 (원자성)
      l.ammo -= count;
      l.readyTick = tick + l.reloadTicks;
      const missileIds = [];
      for (let i = 0; i < count; i++) {
        const mid = 'm' + (++seq);
        const dx = targetPos.x - l.pos.x, dy = targetPos.y - l.pos.y, dz = targetPos.z - l.pos.z;
        const len = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
        missiles.set(mid, {
          id: mid, seq, launcherId, targetId,
          pos: { ...l.pos },
          vel: { x: Math.round(dx / len * l.speed), y: Math.round(dy / len * l.speed),
                 z: Math.round(dz / len * l.speed) },
          bornTick: tick, armed: l.armingTicks === 0, decoyed: false, seekerChecked: false,
          decoyPos: null, lastTargetPos: { ...targetPos },
          speed: l.speed, turnPermille: l.turnPermille, fuseRadius: l.fuseRadius,
          armingTicks: l.armingTicks, lifetimeTicks: l.lifetimeTicks,
          seekerRange: l.seekerRange, ecmResistPermille: l.ecmResistPermille, yield: l.yield,
        });
        missileIds.push(mid);
        emit('launched', { missileId: mid, launcherId, targetId });
      }
      requests.set(requestId, { digest, missileIds });
      revision++;
      return freezeDeep({ ok: true, replay: false, missileIds });
    });
  }

  // 1틱 전진. 호스트가 표적 상태를 공급한다(살아있음/ECM은 호스트 권위, 여기선 입력으로만).
  function step(rawInput) {
    return guard(() => {
      const input = snapshotPlain(rawInput ?? {});
      if (!input || typeof input !== 'object' || Array.isArray(input)) die('input');
      const targets = new Map();
      const rawTargets = input.targets ?? [];
      if (!Array.isArray(rawTargets) || rawTargets.length > 4096) die('targets');
      for (const t of rawTargets) {
        const tid = id(t.id, 'target id');
        if (targets.has(tid)) die('duplicate target');
        targets.set(tid, {
          id: tid, pos: vec(t.pos, 'target.pos'),
          vel: t.vel ? vec(t.vel, 'target.vel') : { x: 0, y: 0, z: 0 },
          alive: t.alive !== false,
          ecmPermille: int(t.ecmPermille ?? 0, 0, 1000, 'target.ecmPermille'),
        });
      }
      if (tick >= MAX_TICK) die('tick cap');
      if (events.length + missiles.size * 3 + defenses.size > MAX_EVENTS) die('event cap');
      tick++;
      const out = [];
      const push = (type, data) => out.push({ ...emit(type, data) });

      // 근접방어 요격: 사거리 내 가장 가까운 미사일, 쿨다운, 결정적 판정.
      for (const d of defenses.values()) {
        if (tick < d.readyTick) continue;
        let best = null, bestD2 = Infinity;
        for (const m of missiles.values()) {
          const d2 = dist2(d.pos, m.pos);
          if (d2 <= d.range * d.range && d2 < bestD2) { best = m; bestD2 = d2; }
        }
        if (!best) continue;
        d.readyTick = tick + d.cooldownTicks;
        if (rollPermille(def.seed, best.seq, tick) < d.killPermille) {
          missiles.delete(best.id);
          push('intercepted', { missileId: best.id, defenseId: d.id, targetId: best.targetId });
        } else {
          push('intercept-missed', { missileId: best.id, defenseId: d.id });
        }
      }

      for (const m of [...missiles.values()]) {
        const age = tick - m.bornTick;
        if (!m.armed && age >= m.armingTicks) {
          m.armed = true;
          push('armed', { missileId: m.id });
        }
        const t = targets.get(m.targetId);
        if (t && t.alive) m.lastTargetPos = { ...t.pos };
        // 기만 판정: 시커 사거리 첫 진입 시 한 번만.
        if (!m.seekerChecked && t && t.alive &&
            dist2(m.pos, t.pos) <= m.seekerRange * m.seekerRange) {
          m.seekerChecked = true;
          const effective = Math.max(0, t.ecmPermille - m.ecmResistPermille);
          if (rollPermille(def.seed, m.seq, 7919) < effective) {
            m.decoyed = true;
            m.decoyPos = { x: clamp(t.pos.x + 50000, -MAX_COORD, MAX_COORD),
                           y: clamp(t.pos.y - 50000, -MAX_COORD, MAX_COORD), z: t.pos.z };
            push('decoyed', { missileId: m.id, targetId: m.targetId });
          }
        }
        // 유도: 예측 위치로 선회율 상한 내에서 속도 벡터 회전(블렌드 근사).
        const aim = m.decoyed ? m.decoyPos
          : (t && t.alive)
            ? { x: t.pos.x + t.vel.x * 10, y: t.pos.y + t.vel.y * 10, z: t.pos.z + t.vel.z * 10 }
            : m.lastTargetPos;
        const dx = aim.x - m.pos.x, dy = aim.y - m.pos.y, dz = aim.z - m.pos.z;
        const len = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
        const k = m.turnPermille / 1000;
        let vx = m.vel.x + (dx / len * m.speed - m.vel.x) * k;
        let vy = m.vel.y + (dy / len * m.speed - m.vel.y) * k;
        let vz = m.vel.z + (dz / len * m.speed - m.vel.z) * k;
        const vl = Math.max(1, Math.sqrt(vx * vx + vy * vy + vz * vz));
        m.vel = { x: Math.round(vx / vl * m.speed), y: Math.round(vy / vl * m.speed),
                  z: Math.round(vz / vl * m.speed) };
        m.pos = { x: clamp(m.pos.x + m.vel.x, -MAX_COORD, MAX_COORD),
                  y: clamp(m.pos.y + m.vel.y, -MAX_COORD, MAX_COORD),
                  z: clamp(m.pos.z + m.vel.z, -MAX_COORD, MAX_COORD) };

        // 신관: 무장 후 표적(기만 시 디코이) 근접에서 기폭. 피해는 후보로만.
        const fuseAim = m.decoyed ? m.decoyPos : (t && t.alive ? t.pos : null);
        if (m.armed && fuseAim && dist2(m.pos, fuseAim) <= m.fuseRadius * m.fuseRadius) {
          missiles.delete(m.id);
          if (m.decoyed) push('detonated-miss', { missileId: m.id, targetId: m.targetId, reason: 'decoy' });
          else push('detonated-hit', { missileId: m.id, targetId: m.targetId, yield: m.yield, applied: false });
          continue;
        }
        if (age >= m.lifetimeTicks) {
          missiles.delete(m.id);
          push('expired', { missileId: m.id, targetId: m.targetId });
        }
      }
      revision++;
      return freezeDeep({ tick, events: out, active: missiles.size });
    });
  }

  function serialize() {
    return guard(() => freezeDeep({
      version: VERSION, fingerprint: def.fingerprint, tick, revision, seq, eventSeq, chain,
      launchers: [...launchers.values()].map(l => ({ id: l.id, ammo: l.ammo, readyTick: l.readyTick })),
      defenses: [...defenses.values()].map(d => ({ id: d.id, readyTick: d.readyTick })),
      missiles: [...missiles.values()].map(m => JSON.parse(JSON.stringify(m))),
      requests: [...requests.entries()].map(([k, v]) => ({ requestId: k, digest: v.digest, missileIds: [...v.missileIds] })),
      events: JSON.parse(JSON.stringify(events)),
    }));
  }

  // 복원: 전부 검증 후 원자 커밋. 리비전 롤백 금지, 정의 지문 불일치 거부.
  function restore(rawSnap) {
    return guard(() => {
      const s = snapshotPlain(rawSnap);
      if (!s || typeof s !== 'object' || Array.isArray(s)) die('snapshot');
      if (s.version !== VERSION) die('snapshot version');
      if (s.fingerprint !== def.fingerprint) die('definition fingerprint');
      const sTick = int(s.tick, 0, MAX_TICK, 'snapshot.tick');
      const sRev = int(s.revision, 0, Number.MAX_SAFE_INTEGER - 1, 'snapshot.revision');
      if (sRev < revision) die('rollback forbidden');
      const sSeq = int(s.seq, 0, 100000000, 'snapshot.seq');
      const sEventSeq = int(s.eventSeq, 0, MAX_EVENTS, 'snapshot.eventSeq');
      if (typeof s.chain !== 'string' || !/^[0-9a-f]{8}$/.test(s.chain)) die('snapshot.chain');
      if (!Array.isArray(s.launchers) || !Array.isArray(s.defenses) ||
          !Array.isArray(s.missiles) || !Array.isArray(s.requests) ||
          !Array.isArray(s.events)) die('snapshot arrays');
      if (s.missiles.length > MAX_MISSILES || s.events.length > MAX_EVENTS) die('snapshot cap');

      const newLaunchers = new Map([...def.launchers.values()].map(l =>
        [l.id, { ...l, pos: { ...l.pos }, readyTick: 0 }]));
      for (const l of s.launchers) {
        const base = newLaunchers.get(id(l.id, 'snapshot launcher'));
        if (!base) die('snapshot launcher unknown');
        base.ammo = int(l.ammo, 0, 100000, 'snapshot.ammo');
        base.readyTick = int(l.readyTick, 0, MAX_TICK + 1000000, 'snapshot.readyTick');
      }
      const newDefenses = new Map([...def.defenses.values()].map(d =>
        [d.id, { ...d, pos: { ...d.pos }, readyTick: 0 }]));
      for (const d of s.defenses) {
        const base = newDefenses.get(id(d.id, 'snapshot defense'));
        if (!base) die('snapshot defense unknown');
        base.readyTick = int(d.readyTick, 0, MAX_TICK + 1000000, 'snapshot.readyTick');
      }
      const newMissiles = new Map();
      for (const m of s.missiles) {
        const mid = id(m.id, 'snapshot missile');
        if (newMissiles.has(mid)) die('snapshot missile duplicate');
        if (!newLaunchers.has(m.launcherId)) die('snapshot missile launcher');
        newMissiles.set(mid, {
          id: mid, seq: int(m.seq, 1, 100000000, 'missile.seq'),
          launcherId: m.launcherId, targetId: id(m.targetId, 'missile.targetId'),
          pos: vec(m.pos, 'missile.pos'), vel: vec(m.vel, 'missile.vel'),
          bornTick: int(m.bornTick, 0, MAX_TICK, 'missile.bornTick'),
          armed: m.armed === true, decoyed: m.decoyed === true,
          seekerChecked: m.seekerChecked === true,
          decoyPos: m.decoyPos ? vec(m.decoyPos, 'missile.decoyPos') : null,
          lastTargetPos: vec(m.lastTargetPos, 'missile.lastTargetPos'),
          speed: int(m.speed, 1, 100000, 'missile.speed'),
          turnPermille: int(m.turnPermille, 0, 1000, 'missile.turnPermille'),
          fuseRadius: int(m.fuseRadius, 0, 1000000, 'missile.fuseRadius'),
          armingTicks: int(m.armingTicks, 0, 100000, 'missile.armingTicks'),
          lifetimeTicks: int(m.lifetimeTicks, 1, 1000000, 'missile.lifetimeTicks'),
          seekerRange: int(m.seekerRange, 0, 100000000, 'missile.seekerRange'),
          ecmResistPermille: int(m.ecmResistPermille, 0, 1000, 'missile.ecmResistPermille'),
          yield: int(m.yield, 0, 1000000, 'missile.yield'),
        });
      }
      const newRequests = new Map();
      for (const r of s.requests) {
        const rid = id(r.requestId, 'snapshot request');
        if (newRequests.has(rid)) die('snapshot request duplicate');
        if (typeof r.digest !== 'string' || !/^[0-9a-f]{8}$/.test(r.digest)) die('snapshot digest');
        if (!Array.isArray(r.missileIds) || r.missileIds.length > 64) die('snapshot missileIds');
        newRequests.set(rid, { digest: r.digest, missileIds: r.missileIds.map(x => id(x, 'missileId')) });
      }
      // 사건 해시체인 재계산 검증 (변조 탐지; 권위 아님)
      let c = '00000000', expectSeq = 0;
      const newEvents = [];
      for (const ev of s.events) {
        if (!ev || typeof ev !== 'object') die('snapshot event');
        const { chain: evChain, ...rest } = ev;
        if (rest.seq !== ++expectSeq) die('event seq gap');
        c = hashStr(c + JSON.stringify(rest));
        if (c !== evChain) die('event chain mismatch');
        newEvents.push({ ...rest, chain: evChain });
      }
      if (expectSeq !== sEventSeq || c !== s.chain) die('snapshot chain head');

      tick = sTick; revision = sRev; seq = sSeq; eventSeq = sEventSeq; chain = s.chain;
      launchers = newLaunchers; defenses = newDefenses;
      missiles = newMissiles; requests = newRequests; events = newEvents;
      return freezeDeep({ ok: true, tick, revision, active: missiles.size });
    });
  }

  function state() {
    return freezeDeep({
      version: VERSION, verified: VERIFIED, applied: APPLIED,
      tick, revision, active: missiles.size, chain,
      launchers: [...launchers.values()].map(l =>
        ({ id: l.id, ammo: l.ammo, readyTick: l.readyTick })),
      missiles: [...missiles.values()].map(m =>
        ({ id: m.id, targetId: m.targetId, pos: { ...m.pos }, armed: m.armed, decoyed: m.decoyed })),
    });
  }

  return Object.freeze({
    launch, step, serialize, restore, state,
    dispose() { disposed = true; },
    get version() { return VERSION; },
  });
}
