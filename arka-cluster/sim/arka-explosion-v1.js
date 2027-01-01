// 아르카 성단 폭발 — 다크뮤즈엔진 순수 로직 모듈 v1.0.0
// 폭발 반경/감쇠·연쇄 폭발·차폐/방향성·행성별 폭발 특성만 담당한다.
// 빔·미사일·실드·비행·충돌·렌더·호스트·네트워크 없음. 정수 고정소수점, 결정적 시드/틱.
// verified=false, applied=false — 본편 배선·렌더·실기기 미검증.
export const VERSION = '1.0.0';
export const VERIFIED = false;
export const APPLIED = false;

// 행성별 폭발 특성: 수치만이 아니라 구조가 다르다.
// aurelion 태양륜 방사: 고리(annulus) 프로파일 + 잔류 방사 구역(틱 피해).
// selene   사선 관통: 원점에서 방향으로 뻗는 광선형 폭발, 차폐 무시, 방향 필수.
// karkados 용광로 연쇄: 연쇄 깊이·위력 증폭, 휘발성 개체는 대파 직전에도 연쇄 기폭.
// idra     기록 파동: 무기 없음 원칙 — 피해 0, 동심링 단위로 기록만 남긴다. 연쇄 없음.
// neutral  표준 구형 감쇠.
export const EXPLOSION_KINDS = Object.freeze({
  aurelion: Object.freeze({ kind: 'solar-ring-radiation', lethal: true, profile: 'annulus', piercesOcclusion: false, radiationTicks: 30, radiationMilli: 60, chainDepthBonus: 0, chainPowerMilli: 1000, volatileTriggerMilli: 1000 }),
  selene: Object.freeze({ kind: 'deadline-pierce', lethal: true, profile: 'ray', piercesOcclusion: true, radiationTicks: 0, radiationMilli: 0, chainDepthBonus: 0, chainPowerMilli: 1000, volatileTriggerMilli: 1000 }),
  karkados: Object.freeze({ kind: 'furnace-chain', lethal: true, profile: 'sphere', piercesOcclusion: false, radiationTicks: 0, radiationMilli: 0, chainDepthBonus: 4, chainPowerMilli: 1250, volatileTriggerMilli: 500 }),
  idra: Object.freeze({ kind: 'record-wave', lethal: false, profile: 'rings', piercesOcclusion: false, radiationTicks: 0, radiationMilli: 0, chainDepthBonus: 0, chainPowerMilli: 0, volatileTriggerMilli: 1000 }),
  neutral: Object.freeze({ kind: 'standard-sphere', lethal: true, profile: 'sphere', piercesOcclusion: false, radiationTicks: 0, radiationMilli: 0, chainDepthBonus: 0, chainPowerMilli: 1000, volatileTriggerMilli: 1000 }),
});

export const LIMITS = Object.freeze({
  maxBodies: 512, maxBlockers: 256, maxRecords: 20000, maxZones: 256,
  maxChainDepth: 8, maxChainQueue: 256, maxTick: 10000000, maxAdvance: 10000,
  maxCoord: 1000000, maxPower: 100000, maxRadius: 20000, maxHull: 1000000,
});

const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.:#-]{0,95}$/;
const die = m => { throw new RangeError('ArkaExplosion: ' + m); };
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const int = (v, lo, hi, m) => isInt(v, lo, hi) ? v : die(m);
const id = (v, m = 'id') => typeof v === 'string' && ID_RE.test(v) ? v : die(m);
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 평문 입력만: getter/Proxy 트랩/__proto__/클래스 인스턴스/비유한 수를 거부한다.
// 디스크립터로만 읽어 호출자 getter·toString·valueOf를 실행하지 않는다.
function snapshotPlain(value, depth = 0) {
  if (depth > 12) die('input too deep');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') { if (!Number.isFinite(value)) die('non-finite'); return value; }
  if (typeof value !== 'object') die('non-plain input');
  let proto; try { proto = Object.getPrototypeOf(value); } catch { die('hostile input'); }
  if (Array.isArray(value)) {
    if (value.length > 8192) die('array too large');
    const out = [];
    for (let i = 0; i < value.length; i++) {
      let d; try { d = Object.getOwnPropertyDescriptor(value, i); } catch { die('hostile element'); }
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
    let d; try { d = Object.getOwnPropertyDescriptor(value, k); } catch { die('hostile property'); }
    if (!d || !('value' in d)) die('hostile property');
    out[k] = snapshotPlain(d.value, depth + 1);
  }
  return out;
}
const plainObj = (v, m) => (v && typeof v === 'object' && !Array.isArray(v)) ? v : die(m);
function exactKeys(obj, allowed, m) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) die(m + ': unknown key ' + k);
}
const freezeDeep = v => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    for (const x of Object.values(v)) freezeDeep(x);
    Object.freeze(v);
  }
  return v;
};
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
// 결정적 PRNG (mulberry32) — 시드+seq에서만 파생, Math.random 없음.
function rngFrom(seed, seq) {
  let a = (seed ^ Math.imul(parseInt(hashStr(seq), 16), 2654435761)) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseDefinition(raw) {
  const def = plainObj(snapshotPlain(raw), 'definition');
  exactKeys(def, ['seed', 'bodies', 'blockers'], 'definition');
  const seed = int(def.seed ?? 0, 0, 4294967295, 'seed');
  if (!Array.isArray(def.bodies) || def.bodies.length < 1 || def.bodies.length > LIMITS.maxBodies) die('bodies');
  const bodies = new Map();
  for (const rawBody of def.bodies) {
    const b = plainObj(rawBody, 'body');
    exactKeys(b, ['id', 'faction', 'x', 'y', 'hull', 'volatile'], 'body');
    const bid = id(b.id, 'body id');
    if (bodies.has(bid)) die('duplicate body');
    if (!Object.hasOwn(EXPLOSION_KINDS, b.faction)) die('faction');
    let volatile = null;
    if (b.volatile !== undefined && b.volatile !== null) {
      const v = plainObj(b.volatile, 'volatile');
      exactKeys(v, ['power', 'radius'], 'volatile');
      volatile = {
        power: int(v.power, 1, LIMITS.maxPower, 'volatile power'),
        radius: int(v.radius, 1, LIMITS.maxRadius, 'volatile radius'),
      };
    }
    const hullMax = int(b.hull ?? 100, 1, LIMITS.maxHull, 'hull');
    bodies.set(bid, {
      id: bid, faction: b.faction,
      x: int(b.x ?? 0, -LIMITS.maxCoord, LIMITS.maxCoord, 'x'),
      y: int(b.y ?? 0, -LIMITS.maxCoord, LIMITS.maxCoord, 'y'),
      hullMax, hull: hullMax, destroyed: false, recorded: 0,
      volatile, volatileTriggered: false,
    });
  }
  const blockers = [];
  if (def.blockers !== undefined) {
    if (!Array.isArray(def.blockers) || def.blockers.length > LIMITS.maxBlockers) die('blockers');
    const seen = new Set();
    for (const rawBlocker of def.blockers) {
      const k = plainObj(rawBlocker, 'blocker');
      exactKeys(k, ['id', 'x', 'y', 'radius', 'opacityMilli'], 'blocker');
      const kid = id(k.id, 'blocker id');
      if (seen.has(kid)) die('duplicate blocker');
      seen.add(kid);
      blockers.push({
        id: kid,
        x: int(k.x ?? 0, -LIMITS.maxCoord, LIMITS.maxCoord, 'blocker x'),
        y: int(k.y ?? 0, -LIMITS.maxCoord, LIMITS.maxCoord, 'blocker y'),
        radius: int(k.radius, 1, LIMITS.maxRadius, 'blocker radius'),
        opacityMilli: int(k.opacityMilli ?? 1000, 0, 1000, 'opacityMilli'),
      });
    }
  }
  blockers.sort((a, b) => cmp(a.id, b.id));
  const definitionId = hashStr(JSON.stringify({
    seed,
    bodies: [...bodies.values()].sort((a, b) => cmp(a.id, b.id))
      .map(b => [b.id, b.faction, b.x, b.y, b.hullMax, b.volatile]),
    blockers,
  }));
  return { seed, bodies, blockers, definitionId };
}

// 거리 감쇠 계수(milli). 구형: (1-d/R)^2. 고리: 안쪽 절반은 완만, 바깥 고리에서 정점 후 감쇠.
function falloffMilli(profile, dist, radius) {
  if (dist >= radius) return 0;
  if (profile === 'annulus') {
    const inner = Math.floor(radius / 2);
    if (dist <= inner) return 400 + Math.floor(600 * dist / Math.max(1, inner));
    const t = radius - dist, span = Math.max(1, radius - inner);
    return Math.floor(1000 * t * t / (span * span));
  }
  const t = radius - dist;
  return Math.floor(1000 * t * t / (radius * radius));
}

// 선분 (ox,oy)->(tx,ty)가 차폐 원과 교차하면 opacityMilli를 반환 목록으로.
function occlusionMilli(blockers, ox, oy, tx, ty) {
  let remainMilli = 1000;
  const dx = tx - ox, dy = ty - oy;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return remainMilli;
  for (const k of blockers) {
    // 차폐 원 중심의 선분 위 투영점까지 거리로 교차 판정 (끝점 개체 자신은 제외: 투영이 내부일 때만)
    const tNum = (k.x - ox) * dx + (k.y - oy) * dy;
    if (tNum <= 0 || tNum >= len2) continue;
    const px = ox + dx * tNum / len2, py = oy + dy * tNum / len2;
    const ddx = k.x - px, ddy = k.y - py;
    if (ddx * ddx + ddy * ddy < k.radius * k.radius) {
      remainMilli = Math.floor(remainMilli * (1000 - k.opacityMilli) / 1000);
      if (remainMilli === 0) break;
    }
  }
  return remainMilli;
}

export function createArkaExplosion(rawDefinition) {
  const def = parseDefinition(rawDefinition);
  const bodyIds = [...def.bodies.keys()].sort(cmp);
  let tick = 0, revision = 0, busy = false, disposed = false, disposePending = false;
  let zones = []; // 아우렐리온 잔류 방사 구역
  const ledger = new Map(); // seq -> {digest, receipt} 정확히-한-번

  const stateView = () => freezeDeep({
    version: VERSION, verified: VERIFIED, applied: APPLIED,
    definitionId: def.definitionId, seed: def.seed, tick, revision,
    bodies: bodyIds.map(bid => {
      const b = def.bodies.get(bid);
      return { id: b.id, faction: b.faction, x: b.x, y: b.y, hull: b.hull, hullMax: b.hullMax, destroyed: b.destroyed, recorded: b.recorded, volatileTriggered: b.volatileTriggered };
    }),
    zones: zones.map(z => ({ ...z })),
    processedSeqs: [...ledger.keys()].sort(cmp),
  });

  function guard() {
    if (disposed) die('disposed');
    if (busy) die('reentrant call');
  }
  // 변이 진입점 공통 울타리: 스냅샷 중 Proxy 트랩이 재진입하면 거부하고,
  // 도중 dispose가 요청되면 바깥 커밋을 중단한다.
  function mutate(fn) {
    guard();
    busy = true;
    try {
      const out = fn();
      if (disposePending) { disposed = true; die('disposed during call'); }
      return out;
    } finally {
      busy = false;
      if (disposePending) { disposed = true; disposePending = false; }
    }
  }

  // 폭발 1회 적용 (연쇄 큐의 한 항목). events에 기록하고, 새로 기폭할 휘발성 개체를 반환.
  function applyExplosion(spec, events) {
    const kind = EXPLOSION_KINDS[spec.faction];
    const hits = [];
    const triggered = [];
    for (const bid of bodyIds) {
      const b = def.bodies.get(bid);
      if (b.destroyed && kind.lethal) continue;
      const dx = b.x - spec.x, dy = b.y - spec.y;
      const dist = Math.floor(Math.sqrt(dx * dx + dy * dy));
      let factorMilli = 0, ring = null, clarityMilli = 1000;
      if (kind.profile === 'ray') {
        // 셀레네 사선: 방향 투영 t(0..radius), 수직거리 <= width 일 때만.
        const dirLen = Math.sqrt(spec.dirX * spec.dirX + spec.dirY * spec.dirY);
        const t = (dx * spec.dirX + dy * spec.dirY) / dirLen;
        const perp = Math.abs(dx * spec.dirY - dy * spec.dirX) / dirLen;
        if (t < 0 || t > spec.radius || perp > spec.width) continue;
        const rem = spec.radius - Math.floor(t);
        factorMilli = Math.floor(1000 * rem * rem / (spec.radius * spec.radius));
        if (factorMilli === 0 && t > 0) continue;
      } else {
        if (dist >= spec.radius) continue;
        // 방향성 원뿔 (dir 지정 시): 중심 개체(dist 0)는 항상 포함.
        if (spec.dirX !== null && dist > 0) {
          const dirLen = Math.sqrt(spec.dirX * spec.dirX + spec.dirY * spec.dirY);
          const cosMilli = Math.floor(1000 * (dx * spec.dirX + dy * spec.dirY) / (dirLen * dist));
          if (cosMilli < spec.coneCosMilli) continue;
        }
        if (kind.profile === 'rings') {
          const ringWidth = Math.max(1, Math.floor(spec.radius / 4));
          ring = Math.min(3, Math.floor(dist / ringWidth));
          clarityMilli = occlusionMilli(def.blockers, spec.x, spec.y, b.x, b.y);
          factorMilli = 1000 - ring * 200; // 기록 선명도 감쇠 (피해 아님)
        } else {
          factorMilli = falloffMilli(kind.profile, dist, spec.radius);
        }
      }
      if (factorMilli <= 0) continue;
      if (!kind.lethal) {
        // 이드라 기록 파동: 피해 없음, 동심링 기록만. 파괴된 개체도 기록 대상.
        b.recorded += 1;
        hits.push({ bodyId: bid, dist, ring, damage: 0, recorded: true, clarityMilli: Math.floor(clarityMilli * factorMilli / 1000), hullAfter: b.hull, destroyed: b.destroyed });
        continue;
      }
      let occMilli = 1000;
      if (!kind.piercesOcclusion) occMilli = occlusionMilli(def.blockers, spec.x, spec.y, b.x, b.y);
      const damage = Math.floor(spec.power * factorMilli * occMilli / 1000000);
      if (damage <= 0) continue;
      const hullBefore = b.hull;
      b.hull = Math.max(0, b.hull - damage);
      const nowDestroyed = b.hull === 0 && !b.destroyed;
      if (nowDestroyed) b.destroyed = true;
      hits.push({ bodyId: bid, dist, ring: null, damage, recorded: false, clarityMilli: occMilli, hullAfter: b.hull, destroyed: b.destroyed });
      // 휘발성 연쇄 기폭: 개체당 평생 1회. 카르카도스는 hull 절반 이하 손상에서도 기폭.
      if (b.volatile && !b.volatileTriggered) {
        const lossMilli = Math.floor(1000 * (b.hullMax - b.hull) / b.hullMax);
        if (b.destroyed || lossMilli >= kind.volatileTriggerMilli) {
          b.volatileTriggered = true;
          triggered.push(b);
        }
      }
      void hullBefore;
    }
    events.push({
      type: 'explosion', seq: spec.seq, causeSeq: spec.causeSeq, rootSeq: spec.rootSeq,
      tick, depth: spec.depth, faction: spec.faction, kind: kind.kind,
      x: spec.x, y: spec.y, power: spec.power, radius: spec.radius, hits,
    });
    return triggered;
  }

  // 연쇄 큐 처리: 깊이·큐 상한을 넘으면 조용히 버리지 않고 truncated 이벤트로 남긴다.
  function runChain(rootSpec, events) {
    const kind = EXPLOSION_KINDS[rootSpec.faction];
    const maxDepth = LIMITS.maxChainDepth + kind.chainDepthBonus;
    const queue = [rootSpec];
    let chainIndex = 0, truncated = 0;
    while (queue.length > 0) {
      const spec = queue.shift();
      const triggered = applyExplosion(spec, events);
      for (const b of triggered) {
        chainIndex += 1;
        if (spec.depth + 1 > maxDepth || queue.length >= LIMITS.maxChainQueue) {
          truncated += 1;
          events.push({ type: 'chain-truncated', rootSeq: rootSpec.rootSeq, causeSeq: spec.seq, bodyId: b.id, depth: spec.depth + 1, tick });
          continue;
        }
        queue.push({
          seq: rootSpec.rootSeq + '#c' + chainIndex, causeSeq: spec.seq, rootSeq: rootSpec.rootSeq,
          depth: spec.depth + 1, faction: rootSpec.faction,
          x: b.x, y: b.y,
          power: clamp(Math.floor(b.volatile.power * kind.chainPowerMilli / 1000), 1, LIMITS.maxPower),
          radius: b.volatile.radius,
          dirX: null, dirY: null, coneCosMilli: -1000, width: 0,
        });
      }
    }
    return truncated;
  }

  function parseDetonate(raw) {
    const cmd = plainObj(snapshotPlain(raw), 'detonate');
    exactKeys(cmd, ['seq', 'tick', 'faction', 'x', 'y', 'power', 'radius', 'dirX', 'dirY', 'coneCosMilli', 'width', 'sourceId'], 'detonate');
    const faction = cmd.faction ?? 'neutral';
    if (!Object.hasOwn(EXPLOSION_KINDS, faction)) die('faction');
    const hasDir = cmd.dirX !== undefined || cmd.dirY !== undefined;
    const dirX = hasDir ? int(cmd.dirX, -LIMITS.maxCoord, LIMITS.maxCoord, 'dirX') : null;
    const dirY = hasDir ? int(cmd.dirY, -LIMITS.maxCoord, LIMITS.maxCoord, 'dirY') : null;
    if (hasDir && dirX === 0 && dirY === 0) die('zero direction');
    if (EXPLOSION_KINDS[faction].profile === 'ray' && !hasDir) die('selene ray requires direction');
    return {
      seq: id(cmd.seq, 'seq'),
      tick: int(cmd.tick, 0, LIMITS.maxTick, 'tick'),
      faction,
      x: int(cmd.x ?? 0, -LIMITS.maxCoord, LIMITS.maxCoord, 'x'),
      y: int(cmd.y ?? 0, -LIMITS.maxCoord, LIMITS.maxCoord, 'y'),
      power: int(cmd.power, 0, LIMITS.maxPower, 'power'),
      radius: int(cmd.radius, 1, LIMITS.maxRadius, 'radius'),
      dirX, dirY,
      coneCosMilli: int(cmd.coneCosMilli ?? -1000, -1000, 1000, 'coneCosMilli'),
      width: int(cmd.width ?? 0, 0, LIMITS.maxRadius, 'width'),
      sourceId: cmd.sourceId === undefined ? null : id(cmd.sourceId, 'sourceId'),
    };
  }

  function detonate(rawCmd) {
    return mutate(() => {
      const cmd = parseDetonate(rawCmd);
      const digest = hashStr(JSON.stringify(cmd));
      const prior = ledger.get(cmd.seq);
      if (prior) {
        if (prior.digest !== digest) die('seq conflict: same seq, different payload');
        // 정확히-한-번: 동일 재호출은 부작용 없는 replay 영수증.
        return freezeDeep({ ...prior.receipt, duplicate: true, events: [] });
      }
      if (cmd.tick !== tick) die('tick mismatch: detonate at current tick only');
      if (ledger.size >= LIMITS.maxRecords) die('ledger full');
      if (EXPLOSION_KINDS[cmd.faction].radiationTicks > 0 && zones.length >= LIMITS.maxZones) die('zone cap');
      const events = [];
      const truncated = runChain({
        seq: cmd.seq, causeSeq: null, rootSeq: cmd.seq, depth: 0, faction: cmd.faction,
        x: cmd.x, y: cmd.y, power: cmd.power, radius: cmd.radius,
        dirX: cmd.dirX, dirY: cmd.dirY, coneCosMilli: cmd.coneCosMilli,
        width: cmd.width || Math.max(1, Math.floor(cmd.radius / 8)),
      }, events);
      // 아우렐리온 잔류 방사 구역 등록 (다음 틱부터 advance에서 적용).
      const kind = EXPLOSION_KINDS[cmd.faction];
      if (kind.radiationTicks > 0 && cmd.power > 0) {
        zones.push({
          id: cmd.seq, x: cmd.x, y: cmd.y, radius: cmd.radius,
          perTick: Math.max(1, Math.floor(cmd.power * kind.radiationMilli / 1000)),
          expiresTick: tick + kind.radiationTicks,
        });
      }
      // 결정적 파편: 시드+seq에서만 파생 (피해와 무관한 연출 메타데이터).
      const rng = rngFrom(def.seed, cmd.seq);
      const debrisCount = 4 + Math.floor(rng() * 13);
      const sparkAnglesMilli = Array.from({ length: debrisCount }, () => Math.floor(rng() * 6283));
      revision += 1;
      const receipt = freezeDeep({
        seq: cmd.seq, tick, revision, duplicate: false, truncated,
        debrisCount, sparkAnglesMilli, events,
      });
      ledger.set(cmd.seq, { digest, receipt });
      return receipt;
    });
  }

  function advance(rawCmd) {
    return mutate(() => {
      const cmd = plainObj(snapshotPlain(rawCmd), 'advance');
      exactKeys(cmd, ['toTick'], 'advance');
      const toTick = int(cmd.toTick, 0, LIMITS.maxTick, 'toTick');
      if (toTick < tick) die('tick regression');
      if (toTick === tick) return freezeDeep({ tick, revision, duplicate: true, events: [] });
      if (toTick - tick > LIMITS.maxAdvance) die('advance span too large');
      const events = [];
      while (tick < toTick) {
        tick += 1;
        zones = zones.filter(z => z.expiresTick >= tick);
        for (const z of [...zones]) {
          // 방사 구역은 aurelion 폭발로 취급해 같은 연쇄 규칙을 탄다. causeSeq=구역 seq.
          runChain({
            seq: z.id + '#rad' + tick, causeSeq: z.id, rootSeq: z.id, depth: 0, faction: 'aurelion',
            x: z.x, y: z.y, power: z.perTick, radius: z.radius,
            dirX: null, dirY: null, coneCosMilli: -1000, width: 0,
          }, events);
        }
        zones = zones.filter(z => z.expiresTick > tick);
      }
      revision += 1;
      return freezeDeep({ tick, revision, duplicate: false, events });
    });
  }

  function serializeInternal() {
    const body = {
      version: VERSION, definitionId: def.definitionId, seed: def.seed, tick, revision,
      bodies: bodyIds.map(bid => {
        const b = def.bodies.get(bid);
        return { id: b.id, hull: b.hull, destroyed: b.destroyed, recorded: b.recorded, volatileTriggered: b.volatileTriggered };
      }),
      zones: zones.map(z => ({ ...z })),
      ledger: [...ledger.entries()].sort((a, b) => cmp(a[0], b[0]))
        .map(([seq, e]) => ({ seq, digest: e.digest, tick: e.receipt.tick, revision: e.receipt.revision, truncated: e.receipt.truncated })),
    };
    return freezeDeep({ ...body, fingerprint: hashStr(JSON.stringify(body)) });
  }

  function restore(rawSnapshot, rawOpts) {
    return mutate(() => {
      const snap = plainObj(snapshotPlain(rawSnapshot), 'snapshot');
      exactKeys(snap, ['version', 'definitionId', 'seed', 'tick', 'revision', 'bodies', 'zones', 'ledger', 'fingerprint'], 'snapshot');
      const opts = rawOpts === undefined ? {} : plainObj(snapshotPlain(rawOpts), 'restore opts');
      exactKeys(opts, ['expectedRevision'], 'restore opts');
      if (snap.version !== VERSION) die('snapshot version');
      if (snap.definitionId !== def.definitionId || snap.seed !== def.seed) die('snapshot definition mismatch');
      const { fingerprint, ...body } = snap;
      if (typeof fingerprint !== 'string' || hashStr(JSON.stringify(body)) !== fingerprint) die('snapshot fingerprint');
      const sTick = int(snap.tick, 0, LIMITS.maxTick, 'snapshot tick');
      const sRevision = int(snap.revision, 0, LIMITS.maxRecords + LIMITS.maxTick, 'snapshot revision');
      // 롤백 금지: 리비전이 뒤로 가거나, 같은 리비전인데 내용이 다르면 거부.
      if (sRevision < revision) die('rollback forbidden');
      if (sRevision === revision && revision > 0) {
        if (serializeInternal().fingerprint !== fingerprint) die('same revision, different state');
        return freezeDeep({ tick, revision, duplicate: true });
      }
      // 새 인스턴스 복원은 권위 기대값(expectedRevision)이 있어야 한다.
      if (revision === 0 && sRevision > 0 && opts.expectedRevision !== sRevision) die('expectedRevision required');
      if (opts.expectedRevision !== undefined && opts.expectedRevision !== sRevision) die('expectedRevision mismatch');
      if (sTick < tick) die('tick rollback forbidden');
      // 전부 검증한 뒤 한 번에 커밋 (원자성).
      if (!Array.isArray(snap.bodies) || snap.bodies.length !== bodyIds.length) die('snapshot bodies');
      const nextBodies = new Map();
      for (const rawBody of snap.bodies) {
        const b = plainObj(rawBody, 'snapshot body');
        exactKeys(b, ['id', 'hull', 'destroyed', 'recorded', 'volatileTriggered'], 'snapshot body');
        const cur = def.bodies.get(id(b.id, 'snapshot body id'));
        if (!cur || nextBodies.has(cur.id)) die('snapshot body id');
        const hull = int(b.hull, 0, cur.hullMax, 'snapshot hull');
        if (typeof b.destroyed !== 'boolean' || typeof b.volatileTriggered !== 'boolean') die('snapshot flags');
        if (b.destroyed !== (hull === 0)) die('snapshot destroyed/hull mismatch');
        nextBodies.set(cur.id, {
          hull, destroyed: b.destroyed,
          recorded: int(b.recorded, 0, LIMITS.maxRecords, 'snapshot recorded'),
          volatileTriggered: b.volatileTriggered,
        });
      }
      if (!Array.isArray(snap.zones) || snap.zones.length > LIMITS.maxZones) die('snapshot zones');
      const nextZones = snap.zones.map(rawZone => {
        const z = plainObj(rawZone, 'snapshot zone');
        exactKeys(z, ['id', 'x', 'y', 'radius', 'perTick', 'expiresTick'], 'snapshot zone');
        return {
          id: id(z.id, 'zone id'),
          x: int(z.x, -LIMITS.maxCoord, LIMITS.maxCoord, 'zone x'),
          y: int(z.y, -LIMITS.maxCoord, LIMITS.maxCoord, 'zone y'),
          radius: int(z.radius, 1, LIMITS.maxRadius, 'zone radius'),
          perTick: int(z.perTick, 1, LIMITS.maxPower, 'zone perTick'),
          expiresTick: int(z.expiresTick, 0, LIMITS.maxTick + 1000, 'zone expiresTick'),
        };
      });
      if (!Array.isArray(snap.ledger) || snap.ledger.length > LIMITS.maxRecords) die('snapshot ledger');
      const nextLedger = new Map();
      for (const rawEntry of snap.ledger) {
        const e = plainObj(rawEntry, 'snapshot ledger entry');
        exactKeys(e, ['seq', 'digest', 'tick', 'revision', 'truncated'], 'snapshot ledger entry');
        const seq = id(e.seq, 'ledger seq');
        if (nextLedger.has(seq)) die('duplicate ledger seq');
        if (typeof e.digest !== 'string' || !/^[0-9a-f]{8}$/.test(e.digest)) die('ledger digest');
        nextLedger.set(seq, {
          digest: e.digest,
          receipt: freezeDeep({
            seq, tick: int(e.tick, 0, LIMITS.maxTick, 'ledger tick'),
            revision: int(e.revision, 0, LIMITS.maxRecords + LIMITS.maxTick, 'ledger revision'),
            duplicate: false, truncated: int(e.truncated, 0, LIMITS.maxBodies, 'ledger truncated'),
            debrisCount: 0, sparkAnglesMilli: [], events: [],
          }),
        });
      }
      // 현재 원장의 항목이 복원본에서 사라지면 정확히-한-번이 깨지므로 거부.
      for (const [seq, e] of ledger) {
        const n = nextLedger.get(seq);
        if (!n || n.digest !== e.digest) die('ledger history would be lost');
      }
      for (const bid of bodyIds) Object.assign(def.bodies.get(bid), nextBodies.get(bid));
      zones = nextZones;
      ledger.clear();
      for (const [seq, e] of nextLedger) ledger.set(seq, e);
      tick = sTick;
      revision = sRevision;
      return freezeDeep({ tick, revision, duplicate: false });
    });
  }

  function dispose() {
    if (busy) { disposePending = true; return; }
    disposed = true;
  }

  return freezeDeep({
    version: VERSION, verified: VERIFIED, applied: APPLIED, definitionId: def.definitionId,
    detonate, advance, restore, dispose,
    serialize: () => { guard(); return serializeInternal(); },
    state: () => { guard(); return stateView(); },
  });
}
