// 아르카 성단 작은 전투기 빔 — 다크뮤즈엔진 순수 로직 모듈 v1.0.0
// 발사·차지·쿨다운·에너지·발사체 수명·충돌·행성별 빔 특성만 담당한다.
// 렌더/호스트/네트워크 없음. 정수 고정소수점, 결정적 틱. verified/applied=false.
export const VERSION = '1.0.0';
export const VERIFIED = false;
export const APPLIED = false;

const MAX_FIGHTERS = 256, MAX_BEAMS = 2048, MAX_RECORDS = 20000;
const MAX_TICK = 10000000, MAX_ADVANCE = 100000;
const COORD = 1000000, RADIUS = 120;
const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;
// 행성별 빔 특성: 색만이 아니라 구조가 다르다.
export const BEAM_KINDS = Object.freeze({
  aurelion: Object.freeze({ kind: 'solar-pierce', speed: 900, power: 34, life: 40, radius: 90, pierce: true, homing: 0, lethal: true }),
  selene: Object.freeze({ kind: 'crescent-lance', speed: 1500, power: 26, life: 32, radius: 45, pierce: false, homing: 0, lethal: true }),
  karkados: Object.freeze({ kind: 'astrolabe-homing', speed: 700, power: 22, life: 70, radius: 70, pierce: false, homing: 260, lethal: true }),
  idra: Object.freeze({ kind: 'record-beam', speed: 1100, power: 0, life: 36, radius: 110, pierce: true, homing: 0, lethal: false }),
});
const FACTIONS = new Set(Object.keys(BEAM_KINDS));
const die = m => { throw new RangeError('ArkaFighterBeam: ' + m); };
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const int = (v, lo, hi, m) => isInt(v, lo, hi) ? v : die(m);
const id = (v, m = 'id') => typeof v === 'string' && ID_RE.test(v) ? v : die(m);
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function snapshotPlain(value, depth = 0) {
  if (depth > 12) die('input too deep');
  if (value === null || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    if (typeof value === 'number' && !Number.isFinite(value)) die('non-finite');
    return value;
  }
  if (typeof value !== 'object') die('non-plain input');
  let proto; try { proto = Object.getPrototypeOf(value); } catch { die('hostile input'); }
  if (Array.isArray(value)) {
    if (value.length > 8192) die('array too large');
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) die('hostile element');
      out.push(snapshotPlain(d.value, depth + 1));
    } return out;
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
  } return out;
}
const freezeDeep = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { for (const x of Object.values(v)) freezeDeep(x); Object.freeze(v); } return v; };
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); }

function parseDefinition(raw) {
  const def = snapshotPlain(raw);
  if (!def || typeof def !== 'object' || Array.isArray(def)) die('definition');
  if (!Array.isArray(def.fighters) || def.fighters.length < 2 || def.fighters.length > MAX_FIGHTERS) die('fighters');
  const fighters = new Map();
  for (const f of def.fighters) {
    const fid = id(f.id, 'fighter id'); if (fighters.has(fid)) die('duplicate fighter');
    if (!FACTIONS.has(f.faction)) die('faction');
    fighters.set(fid, {
      id: fid, faction: f.faction,
      x: int(f.x ?? 0, -COORD, COORD, 'x'), y: int(f.y ?? 0, -COORD, COORD, 'y'),
      hullMax: int(f.hull ?? 100, 1, 100000, 'hull'),
      energyMax: int(f.energy ?? 100, 1, 100000, 'energy'),
    });
  }
  const definitionId = hashStr(JSON.stringify([...fighters.values()].sort((a, b) => cmp(a.id, b.id))));
  return { fighters, definitionId };
}

export function createArkaFighterBeam(rawDefinition) {
  const def = parseDefinition(rawDefinition);
  let tick = 0, revision = 0, busy = false;
  const fighterIds = [...def.fighters.keys()].sort(cmp);
  const fighters = new Map(fighterIds.map(k => {
    const f = def.fighters.get(k);
    return [k, { ...f, hull: f.hullMax, energy: f.energyMax, cooldownUntil: 0, alive: true, marks: 0 }];
  }));
  let beams = []; // {shotId,shooter,faction,kind,x,y,vx,vy,life,power,radius,pierce,homing,lethal,targetId,hitIds:Set}
  const firedShots = new Set(); // 정확히-한-번: 같은 shotId 재발사 거부
  const records = []; let recordSeq = 0, lastHash = '00000000', checkpointHash = '00000000';

  function record(kind, actors, note) {
    const e = { seq: recordSeq++, tick, kind, actors: [...actors], note, prev: lastHash, hash: '' };
    e.hash = hashStr([e.seq, e.tick, kind, actors.join(','), note, lastHash].join('|'));
    lastHash = e.hash; records.push(e);
    if (records.length > MAX_RECORDS) {
      const ev = records.splice(0, records.length - MAX_RECORDS);
      for (const x of ev) checkpointHash = hashStr(checkpointHash + '|' + x.hash);
    } return e;
  }
  record('genesis', [], '빔 관측 시작');
  const guard = fn => { if (busy) die('reentrant'); busy = true; try { return fn(); } finally { busy = false; } };

  function fire(raw) {
    return guard(() => {
      const req = snapshotPlain(raw);
      if (!req || typeof req !== 'object' || Array.isArray(req)) die('fire request');
      const shotId = id(req.shotId, 'shotId');
      if (firedShots.has(shotId)) die('duplicate shot');
      const shooter = fighters.get(id(req.shooterId, 'shooterId'));
      if (!shooter) die('unknown shooter');
      if (!shooter.alive) die('shooter destroyed');
      const charge = int(req.charge ?? 1, 1, 3, 'charge');
      const dx = int(req.dirX, -1000, 1000, 'dirX'), dy = int(req.dirY, -1000, 1000, 'dirY');
      if (dx === 0 && dy === 0) die('zero direction');
      let targetId = null;
      if (req.targetId !== undefined && req.targetId !== null) {
        targetId = id(req.targetId, 'targetId');
        if (!fighters.has(targetId)) die('unknown target');
        if (targetId === shooter.id) die('self target');
      }
      const spec = BEAM_KINDS[shooter.faction];
      if (spec.homing > 0 && !targetId) die('homing needs target');
      const cost = 10 * charge * charge;
      if (tick < shooter.cooldownUntil) die('cooldown');
      if (shooter.energy < cost) die('insufficient energy');
      if (beams.length >= MAX_BEAMS) die('too many beams');
      // 모든 검증을 통과한 뒤에만 소비한다(원자성).
      const len = Math.hypot(dx, dy);
      const speed = spec.speed + (charge - 1) * 150;
      const beam = {
        shotId, shooter: shooter.id, faction: shooter.faction, kind: spec.kind,
        x: shooter.x, y: shooter.y,
        vx: Math.round(speed * dx / len), vy: Math.round(speed * dy / len),
        life: spec.life, power: spec.power * charge,
        radius: spec.radius + (charge - 1) * 20,
        pierce: spec.pierce, homing: spec.homing, lethal: spec.lethal,
        targetId, hitIds: new Set(),
      };
      shooter.energy -= cost;
      shooter.cooldownUntil = tick + 6 * charge;
      firedShots.add(shotId);
      beams.push(beam);
      revision++;
      record('fire', [shooter.id], spec.kind + ' charge' + charge);
      return freezeDeep({ shotId, kind: spec.kind, tick, energy: shooter.energy, cooldownUntil: shooter.cooldownUntil });
    });
  }

  // 선분-원 충돌: 빔이 이번 틱에 지난 선분이 전투기 원과 닿는가.
  function segmentHits(x0, y0, x1, y1, cx, cy, r) {
    const dx = x1 - x0, dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((cx - x0) * dx + (cy - y0) * dy) / len2;
    t = clamp(t, 0, 1);
    const px = x0 + t * dx - cx, py = y0 + t * dy - cy;
    return px * px + py * py <= r * r;
  }

  function stepOnce() {
    tick++;
    // 에너지 회복 +1/틱, 상한까지.
    for (const f of fighters.values()) if (f.alive) f.energy = Math.min(f.energyMax, f.energy + 1);
    const survivors = [];
    for (const b of beams) {
      // 유도: 목표 방향으로 속도 벡터를 상한만큼만 꺾는다.
      if (b.homing > 0 && b.targetId) {
        const t = fighters.get(b.targetId);
        if (t && t.alive) {
          const dx = t.x - b.x, dy = t.y - b.y, len = Math.hypot(dx, dy) || 1;
          const speed = Math.hypot(b.vx, b.vy);
          const wantX = speed * dx / len, wantY = speed * dy / len;
          b.vx = Math.round(b.vx + clamp(wantX - b.vx, -b.homing, b.homing));
          b.vy = Math.round(b.vy + clamp(wantY - b.vy, -b.homing, b.homing));
        }
      }
      const x0 = b.x, y0 = b.y;
      b.x = clamp(b.x + b.vx, -COORD * 2, COORD * 2);
      b.y = clamp(b.y + b.vy, -COORD * 2, COORD * 2);
      b.life--;
      let consumed = false;
      for (const fid of fighterIds) {
        const f = fighters.get(fid);
        if (!f.alive || fid === b.shooter || f.faction === b.faction) continue; // 아군 오사 없음
        if (b.hitIds.has(fid)) continue; // 관통해도 같은 대상은 한 번만
        if (!segmentHits(x0, y0, b.x, b.y, f.x, f.y, RADIUS + b.radius)) continue;
        b.hitIds.add(fid);
        if (b.lethal) {
          f.hull = Math.max(0, f.hull - b.power);
          record('hit', [b.shooter, fid], b.kind + ' -' + b.power);
          if (f.hull === 0 && f.alive) { f.alive = false; record('destroyed', [fid], b.kind); }
        } else {
          // 이드라 기록빔: 비살상. 표식 + 에너지 흡수, 선체는 절대 깎지 않는다.
          f.marks++; f.energy = Math.max(0, f.energy - 15);
          record('recorded', [b.shooter, fid], b.kind + ' mark' + f.marks);
        }
        if (!b.pierce) { consumed = true; break; }
      }
      if (!consumed && b.life > 0) survivors.push(b);
    }
    beams = survivors;
    revision++;
  }

  function advanceTo(rawTick, rawOpts) {
    return guard(() => {
      const target = int(rawTick, 0, MAX_TICK, 'tick');
      const opts = rawOpts === undefined ? {} : snapshotPlain(rawOpts);
      const maxTicks = int(opts.maxTicks ?? MAX_ADVANCE, 1, MAX_ADVANCE, 'maxTicks');
      if (target < tick) die('tick regression');
      const steps = Math.min(target - tick, maxTicks); // 작업 예산: 부분 전진 후 재개 가능
      for (let i = 0; i < steps; i++) stepOnce();
      return freezeDeep({ tick, advanced: steps, remaining: target - tick });
    });
  }

  function state() {
    return freezeDeep({
      version: VERSION, verified: VERIFIED, applied: APPLIED,
      definitionId: def.definitionId, tick, revision,
      fighters: fighterIds.map(k => { const f = fighters.get(k); return { id: f.id, faction: f.faction, x: f.x, y: f.y, hull: f.hull, energy: f.energy, alive: f.alive, marks: f.marks, cooldownUntil: f.cooldownUntil }; }),
      beams: beams.map(b => ({ shotId: b.shotId, shooter: b.shooter, kind: b.kind, x: b.x, y: b.y, vx: b.vx, vy: b.vy, life: b.life, power: b.power })),
    });
  }

  function serialize() {
    return freezeDeep({
      version: VERSION, definitionId: def.definitionId, tick, revision,
      fighters: fighterIds.map(k => { const f = fighters.get(k); return { id: f.id, hull: f.hull, energy: f.energy, alive: f.alive, marks: f.marks, cooldownUntil: f.cooldownUntil }; }),
      beams: beams.map(b => ({ shotId: b.shotId, shooter: b.shooter, faction: b.faction, kind: b.kind, x: b.x, y: b.y, vx: b.vx, vy: b.vy, life: b.life, power: b.power, radius: b.radius, pierce: b.pierce, homing: b.homing, lethal: b.lethal, targetId: b.targetId, hitIds: [...b.hitIds].sort(cmp) })),
      firedShots: [...firedShots].sort(cmp),
      records: records.map(r => ({ ...r, actors: [...r.actors] })),
      recordSeq, lastHash, checkpointHash,
    });
  }

  function restore(raw) {
    return guard(() => {
      const s = snapshotPlain(raw);
      if (!s || typeof s !== 'object' || Array.isArray(s)) die('snapshot');
      if (s.version !== VERSION) die('version');
      if (s.definitionId !== def.definitionId) die('definition mismatch');
      const sTick = int(s.tick, 0, MAX_TICK, 'tick');
      const sRevision = int(s.revision, 0, Number.MAX_SAFE_INTEGER - 1, 'revision');
      if (sRevision < revision) die('rollback forbidden');
      if (!Array.isArray(s.fighters) || s.fighters.length !== fighterIds.length) die('fighters snapshot');
      const nextFighters = new Map();
      for (const row of s.fighters) {
        const base = def.fighters.get(id(row.id, 'fighter id'));
        if (!base || nextFighters.has(base.id)) die('fighter row');
        const hull = int(row.hull, 0, base.hullMax, 'hull');
        const alive = row.alive === true;
        if (alive !== (hull > 0)) die('alive/hull mismatch');
        nextFighters.set(base.id, {
          ...base, hull, alive,
          energy: int(row.energy, 0, base.energyMax, 'energy'),
          marks: int(row.marks, 0, 1000000, 'marks'),
          cooldownUntil: int(row.cooldownUntil, 0, MAX_TICK + 1000, 'cooldownUntil'),
        });
      }
      if (!Array.isArray(s.firedShots) || s.firedShots.length > 1000000) die('firedShots');
      const nextShots = new Set();
      for (const x of s.firedShots) { const v = id(x, 'shotId'); if (nextShots.has(v)) die('duplicate shot snapshot'); nextShots.add(v); }
      if (!Array.isArray(s.beams) || s.beams.length > MAX_BEAMS) die('beams snapshot');
      const nextBeams = s.beams.map(b => {
        const shooter = nextFighters.get(id(b.shooter, 'shooter'));
        if (!shooter || b.faction !== shooter.faction) die('beam faction');
        const spec = BEAM_KINDS[b.faction];
        if (b.kind !== spec.kind || b.pierce !== spec.pierce || b.homing !== spec.homing || b.lethal !== spec.lethal) die('beam kind forged');
        if (!nextShots.has(id(b.shotId, 'shotId'))) die('beam shot not fired');
        if (!Array.isArray(b.hitIds)) die('hitIds');
        const hitIds = new Set(b.hitIds.map(x => id(x, 'hitId')));
        for (const h of hitIds) if (!nextFighters.has(h)) die('hitId unknown');
        return {
          shotId: b.shotId, shooter: b.shooter, faction: b.faction, kind: b.kind,
          x: int(b.x, -COORD * 2, COORD * 2, 'beam x'), y: int(b.y, -COORD * 2, COORD * 2, 'beam y'),
          vx: int(b.vx, -10000, 10000, 'vx'), vy: int(b.vy, -10000, 10000, 'vy'),
          life: int(b.life, 1, 1000, 'life'), power: int(b.power, 0, 100000, 'power'),
          radius: int(b.radius, 1, 1000, 'radius'), pierce: b.pierce, homing: b.homing,
          lethal: b.lethal, targetId: b.targetId === null ? null : id(b.targetId, 'targetId'), hitIds,
        };
      });
      if (!Array.isArray(s.records) || s.records.length > MAX_RECORDS) die('records snapshot');
      let prev = null, seqExpect = null;
      for (const r of s.records) {
        if (!isInt(r.seq, 0, Number.MAX_SAFE_INTEGER - 1) || !isInt(r.tick, 0, MAX_TICK)) die('record row');
        if (typeof r.kind !== 'string' || typeof r.note !== 'string' || !Array.isArray(r.actors)) die('record row');
        if (prev !== null && r.prev !== prev) die('hash chain broken');
        if (seqExpect !== null && r.seq !== seqExpect) die('record seq gap');
        const expect = hashStr([r.seq, r.tick, r.kind, r.actors.join(','), r.note, r.prev].join('|'));
        if (r.hash !== expect) die('record tampered');
        prev = r.hash; seqExpect = r.seq + 1;
      }
      if (s.records.length && (s.lastHash !== prev || s.recordSeq !== seqExpect)) die('record head mismatch');
      if (typeof s.checkpointHash !== 'string' || !/^[0-9a-f]{8}$/.test(s.checkpointHash)) die('checkpoint');
      // 전체 검증 후 원자 커밋.
      tick = sTick; revision = sRevision;
      for (const [k, v] of nextFighters) fighters.set(k, v);
      beams = nextBeams;
      firedShots.clear(); for (const x of nextShots) firedShots.add(x);
      records.length = 0; for (const r of s.records) records.push({ ...r, actors: [...r.actors] });
      recordSeq = s.records.length ? seqExpect : int(s.recordSeq, 0, Number.MAX_SAFE_INTEGER - 1, 'recordSeq');
      lastHash = s.records.length ? prev : '00000000';
      checkpointHash = s.checkpointHash;
      return freezeDeep({ tick, revision });
    });
  }

  return freezeDeep({ fire, advanceTo, state, serialize, restore, version: VERSION });
}
