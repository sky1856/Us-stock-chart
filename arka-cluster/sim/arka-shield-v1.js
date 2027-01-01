'use strict';
/*
 * arka-shield-v1.js — 아르카 성단 실드 다크엔진 모듈 v1.0.0 (순수 로직)
 *
 * 아르카 성단은 게임이 아닌 독립 세계(우주 테라리움)이며 다크 솔트와 분리된다.
 * 이 파일은 렌더·호스트 배선·실기기 검증과 무관한 결정적 순수 로직만 담는다.
 * verified=false, applied=false — 본편 배선/렌더/실기기 미검증.
 *
 * 행성별 특성
 *  - aurelion (아우렐리온): 대칭 고출력. 8섹터 균등, 피격 흡수를 전 섹터에 균등 분산.
 *  - selene   (셀레네):     사선 고속충전. 낮은 용량, 매우 빠른 충전, 사선 입사 시 편향+충전 버스트.
 *  - karkados (카르카도스): 비대칭 모듈형. 시드 기반 비대칭 6모듈, 모듈별 독립 붕괴/재가동.
 *  - idra     (이드라):     동심링 다층. 외/중/내 3링 순차 흡수(캐스케이드), 링별 독립 쿨다운.
 *
 * 계약
 *  - 평문(plain) 입력만 받는다. getter/Proxy/__proto__/constructor/prototype 키,
 *    NaN/Infinity/음수/범위 밖 값, 알 수 없는 키는 전부 명시적으로 거부한다.
 *  - 모든 변경은 검증 완료 후 클론에 적용해 한 번에 커밋한다(원자성).
 *    거부된 호출은 상태를 바이트 단위로 바꾸지 않는다.
 *  - 피격/방전은 id 기준 정확히-한-번(exactly once). 같은 id+같은 내용 재호출은
 *    부작용 없는 duplicate, 같은 id+다른 내용은 conflict 거부.
 *  - 틱은 단조 증가만 허용. 같은 목표 틱 재전진은 같은 입력이면 no-op,
 *    다른 입력이면 명시 거부. 과거 틱 회귀/미래 틱 피격은 거부.
 *  - 작업 예산(budget): advance는 예산만큼만 부분 전진하고 재개 가능하다.
 *    부분 전진 중(pending)에는 피격/방전을 명시 거부한다.
 *  - 복원은 지문(fingerprint)+리비전 검증 후 원자 커밋. 롤백(더 낮은 리비전) 금지.
 *    지문은 변조 탐지용일 뿐 호스트 권위(authority)가 아니다.
 */
(function (root) {
  var VERSION = '1.0.0';
  var VERIFIED = false;
  var APPLIED = false;

  var MAX_TICK = 1000000000;
  var MAX_REVISION = 1000000000;
  var MAX_CAPACITY = 1000000;
  var MAX_ENERGY = 1000000;
  var MAX_LEDGER = 4096;
  var MAX_STEPS_PER_ADVANCE = 100000;
  var MAX_BUDGET = 1000000;
  var ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

  var PLANETS = {
    aurelion: {
      label: '아우렐리온', mode: 'symmetric', segments: 8,
      capacityMul: 1.4, chargeMul: 1.0, leakMul: 0.5,
      heatThreshold: 140, heatPerEnergy: 0.08, heatDecay: 2.0,
      cooldownTicks: 30, restartFraction: 0.35, collapseOverkill: 1.6
    },
    selene: {
      label: '셀레네', mode: 'tangent', segments: 4,
      capacityMul: 0.85, chargeMul: 1.9, leakMul: 1.0,
      heatThreshold: 80, heatPerEnergy: 0.10, heatDecay: 3.0,
      cooldownTicks: 12, restartFraction: 0.5, collapseOverkill: 1.4
    },
    karkados: {
      label: '카르카도스', mode: 'modular', segments: 6,
      capacityMul: 1.1, chargeMul: 0.9, leakMul: 0.8,
      heatThreshold: 100, heatPerEnergy: 0.09, heatDecay: 1.5,
      cooldownTicks: 20, restartFraction: 0.3, collapseOverkill: 1.5
    },
    idra: {
      label: '이드라', mode: 'rings', segments: 3,
      capacityMul: 1.25, chargeMul: 1.0, leakMul: 0.6,
      heatThreshold: 110, heatPerEnergy: 0.07, heatDecay: 1.8,
      cooldownTicks: 24, restartFraction: 0.4, collapseOverkill: 1.5
    }
  };
  var PLANET_IDS = Object.keys(PLANETS);

  /* ---------- 오류 ---------- */
  function fail(code, message) {
    var e = new Error(message || code);
    e.code = code;
    e.isArkaShieldError = true;
    throw e;
  }

  /* ---------- Proxy 탐지 (Node에서는 정확히, 그 외에는 디스크립터 검사로 폴백) ---------- */
  var isProxyFn = null;
  try {
    if (typeof require === 'function') {
      var utilTypes = require('node:util').types;
      if (utilTypes && typeof utilTypes.isProxy === 'function') isProxyFn = utilTypes.isProxy;
    }
  } catch (ignore) { isProxyFn = null; }

  /* ---------- 평문 스냅샷: getter를 호출하지 않고 디스크립터로만 복사 ---------- */
  function snapshotPlain(value, depth) {
    if (depth > 12) fail('INPUT_TOO_DEEP', 'input nested too deep');
    if (value === null) return null;
    var t = typeof value;
    if (t === 'number') {
      if (!Number.isFinite(value)) fail('NON_FINITE', 'NaN/Infinity rejected');
      return value;
    }
    if (t === 'string') {
      if (value.length > 512) fail('STRING_TOO_LONG', 'string too long');
      return value;
    }
    if (t === 'boolean') return value;
    if (t !== 'object') fail('BAD_TYPE', 'unsupported input type: ' + t);
    if (isProxyFn && isProxyFn(value)) fail('PROXY_REJECTED', 'Proxy input rejected');
    var proto;
    try { proto = Object.getPrototypeOf(value); } catch (e) { fail('HOSTILE_INPUT', 'prototype access failed'); }
    var isArr = Array.isArray(value);
    if (!isArr && proto !== Object.prototype && proto !== null) {
      fail('NON_PLAIN', 'only plain objects accepted');
    }
    var descriptors;
    try { descriptors = Object.getOwnPropertyDescriptors(value); }
    catch (e) { fail('HOSTILE_INPUT', 'descriptor access failed'); }
    var keys = Object.keys(descriptors);
    if (keys.length > 8192) fail('INPUT_TOO_LARGE', 'too many keys');
    var out = isArr ? [] : {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        fail('FORBIDDEN_KEY', 'forbidden key: ' + k);
      }
      var d = descriptors[k];
      if (d.get || d.set) fail('GETTER_REJECTED', 'getter/setter rejected: ' + k);
      if (!('value' in d)) fail('HOSTILE_INPUT', 'accessor descriptor rejected: ' + k);
      if (isArr && k === 'length') continue;
      out[k] = snapshotPlain(d.value, depth + 1);
    }
    if (isArr) {
      if (out.length !== value.length) fail('HOSTILE_INPUT', 'sparse array rejected');
      for (var j = 0; j < out.length; j++) {
        if (!(j in out)) fail('HOSTILE_INPUT', 'sparse array rejected');
      }
    }
    return out;
  }

  function requirePlainObject(v, what) {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) fail('BAD_INPUT', what + ' must be a plain object');
    return v;
  }
  function rejectUnknownKeys(obj, allowed, what) {
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      if (allowed.indexOf(keys[i]) === -1) fail('UNKNOWN_KEY', what + ' unknown key: ' + keys[i]);
    }
  }
  function numField(obj, key, opts) {
    var v = obj[key];
    if (v === undefined) {
      if (opts.required) fail('MISSING_FIELD', 'missing field: ' + key);
      return opts.def;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) fail('BAD_NUMBER', key + ' must be a finite number');
    if (opts.integer && !Number.isInteger(v)) fail('BAD_NUMBER', key + ' must be an integer');
    if (opts.min !== undefined && v < opts.min) fail('OUT_OF_RANGE', key + ' below min ' + opts.min);
    if (opts.max !== undefined && v > opts.max) fail('OUT_OF_RANGE', key + ' above max ' + opts.max);
    if (opts.exclusiveMin !== undefined && v <= opts.exclusiveMin) fail('OUT_OF_RANGE', key + ' must exceed ' + opts.exclusiveMin);
    return v;
  }
  function idField(obj, key) {
    var v = obj[key];
    if (typeof v !== 'string' || !ID_PATTERN.test(v)) fail('BAD_ID', key + ' must match ' + ID_PATTERN);
    return v;
  }
  function round6(x) { return Math.round(x * 1e6) / 1e6; }
  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

  /* ---------- 결정적 해시/시드 ---------- */
  function hashString(str) { // cyrb53 쌍 → 16진 지문
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var a = (h2 >>> 0).toString(16).padStart(8, '0');
    var b = (h1 >>> 0).toString(16).padStart(8, '0');
    return a + b;
  }
  function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    var keys = Object.keys(value).sort();
    return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + canonical(value[k]); }).join(',') + '}';
  }
  function fingerprintOf(payloadWithoutFingerprint) {
    return hashString(canonical(payloadWithoutFingerprint));
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- 행성별 세그먼트 레이아웃 (planet+seed+baseCapacity에서 결정적으로 파생) ---------- */
  function deriveLayout(planet, seed, baseCapacity) {
    var p = PLANETS[planet];
    var total = round6(baseCapacity * p.capacityMul);
    var weights = [];
    var roles = [];
    var i;
    if (p.mode === 'symmetric' || p.mode === 'tangent') {
      for (i = 0; i < p.segments; i++) { weights.push(1); roles.push('sector'); }
    } else if (p.mode === 'modular') {
      var base = [1.3, 0.7, 1.1, 0.9, 1.2, 0.8];
      var rng = mulberry32(seed ^ 0x4b41524b); // 'KARK'
      for (i = 0; i < p.segments; i++) {
        weights.push(round6(base[i] * (0.9 + rng() * 0.2))); // 시드 기반 비대칭 지터 ±10%
        roles.push('module');
      }
    } else { // rings: 외/중/내
      weights = [0.5, 0.3, 0.2];
      roles = ['ring-outer', 'ring-mid', 'ring-inner'];
    }
    var wSum = weights.reduce(function (s, w) { return s + w; }, 0);
    var segments = weights.map(function (w, idx) {
      return {
        id: roles[idx] + '-' + idx,
        role: roles[idx],
        weight: round6(w / wSum),
        capacity: round6(total * w / wSum)
      };
    });
    // 반올림 잔차는 마지막 세그먼트에서 흡수해 합계가 totalCapacity와 정확히 맞게 한다.
    var capSum = segments.reduce(function (s, seg) { return s + seg.capacity; }, 0);
    segments[segments.length - 1].capacity = round6(segments[segments.length - 1].capacity + (total - capSum));
    return { totalCapacity: total, segments: segments };
  }

  function resolveConfig(rawInput) {
    var input = requirePlainObject(snapshotPlain(rawInput, 0), 'config');
    rejectUnknownKeys(input, ['planet', 'seed', 'baseCapacity', 'chargeRate', 'leakRate', 'cooldownTicks'], 'config');
    var planet = input.planet;
    if (typeof planet !== 'string' || PLANET_IDS.indexOf(planet) === -1) {
      fail('BAD_PLANET', 'planet must be one of ' + PLANET_IDS.join(','));
    }
    var p = PLANETS[planet];
    var seed = numField(input, 'seed', { def: 1, integer: true, min: 0, max: 4294967295 });
    var baseCapacity = numField(input, 'baseCapacity', { def: 1000, exclusiveMin: 0, max: MAX_CAPACITY });
    var chargeRate = numField(input, 'chargeRate', { def: round6(baseCapacity * 0.02 * p.chargeMul), min: 0, max: MAX_CAPACITY });
    var leakRate = numField(input, 'leakRate', { def: round6(baseCapacity * 0.001 * p.leakMul), min: 0, max: MAX_CAPACITY });
    var cooldownTicks = numField(input, 'cooldownTicks', { def: p.cooldownTicks, integer: true, min: 0, max: 100000 });
    return {
      planet: planet, seed: seed, baseCapacity: round6(baseCapacity),
      chargeRate: round6(chargeRate), leakRate: round6(leakRate), cooldownTicks: cooldownTicks
    };
  }

  function freshState(config) {
    var layout = deriveLayout(config.planet, config.seed, config.baseCapacity);
    return {
      version: VERSION,
      planet: config.planet,
      seed: config.seed,
      baseCapacity: config.baseCapacity,
      chargeRate: config.chargeRate,
      leakRate: config.leakRate,
      cooldownTicks: config.cooldownTicks,
      totalCapacity: layout.totalCapacity,
      tick: 0,
      revision: 0,
      segments: layout.segments.map(function (s) {
        return {
          id: s.id, role: s.role, weight: s.weight, capacity: s.capacity,
          charge: s.capacity, heat: 0, state: 'online', cooldownUntil: null
        };
      }),
      ledger: [], // {id, kind, tick, digest, absorbed, penetrated, deflected}
      pendingAdvance: null, // {targetTick, powerInput, cursor}
      lastAdvance: null // {fromTick, toTick, powerInput}
    };
  }

  // 내부 전이용 클론: 세그먼트만 복사하고 원장 항목(불변)은 공유한다.
  function cloneState(s) {
    return {
      version: s.version, planet: s.planet, seed: s.seed,
      baseCapacity: s.baseCapacity, chargeRate: s.chargeRate,
      leakRate: s.leakRate, cooldownTicks: s.cooldownTicks,
      totalCapacity: s.totalCapacity, tick: s.tick, revision: s.revision,
      segments: s.segments.map(function (seg) { return Object.assign({}, seg); }),
      ledger: s.ledger.slice(),
      pendingAdvance: s.pendingAdvance ? Object.assign({}, s.pendingAdvance) : null,
      lastAdvance: s.lastAdvance ? Object.assign({}, s.lastAdvance) : null
    };
  }

  function serializeState(s) {
    var payload = JSON.parse(JSON.stringify(s)); // 외부 노출용 깊은 복사
    payload.fingerprint = fingerprintOf(payload);
    return payload;
  }

  /* ---------- 복원 검증: 파생값 재계산 + 범위 + 지문. 전부 통과해야 커밋 ---------- */
  function validateSnapshot(rawInput) {
    var snap = requirePlainObject(snapshotPlain(rawInput, 0), 'snapshot');
    rejectUnknownKeys(snap, ['version', 'planet', 'seed', 'baseCapacity', 'chargeRate', 'leakRate',
      'cooldownTicks', 'totalCapacity', 'tick', 'revision', 'segments', 'ledger',
      'pendingAdvance', 'lastAdvance', 'fingerprint'], 'snapshot');
    if (snap.version !== VERSION) fail('BAD_VERSION', 'snapshot version must be ' + VERSION);
    if (typeof snap.fingerprint !== 'string' || !/^[0-9a-f]{16}$/.test(snap.fingerprint)) {
      fail('BAD_FINGERPRINT', 'fingerprint malformed');
    }
    var config = resolveConfig({
      planet: snap.planet, seed: snap.seed, baseCapacity: snap.baseCapacity,
      chargeRate: snap.chargeRate, leakRate: snap.leakRate, cooldownTicks: snap.cooldownTicks
    });
    var layout = deriveLayout(config.planet, config.seed, config.baseCapacity);
    if (snap.totalCapacity !== layout.totalCapacity) fail('LAYOUT_MISMATCH', 'totalCapacity does not match derived layout');
    var tick = numField(snap, 'tick', { required: true, integer: true, min: 0, max: MAX_TICK });
    var revision = numField(snap, 'revision', { required: true, integer: true, min: 0, max: MAX_REVISION });
    if (!Array.isArray(snap.segments) || snap.segments.length !== layout.segments.length) {
      fail('LAYOUT_MISMATCH', 'segment count does not match derived layout');
    }
    var segments = snap.segments.map(function (seg, idx) {
      requirePlainObject(seg, 'segment');
      rejectUnknownKeys(seg, ['id', 'role', 'weight', 'capacity', 'charge', 'heat', 'state', 'cooldownUntil'], 'segment');
      var derived = layout.segments[idx];
      if (seg.id !== derived.id || seg.role !== derived.role ||
          seg.weight !== derived.weight || seg.capacity !== derived.capacity) {
        fail('LAYOUT_MISMATCH', 'segment ' + idx + ' does not match derived layout');
      }
      var charge = numField(seg, 'charge', { required: true, min: 0, max: derived.capacity });
      var heat = numField(seg, 'heat', { required: true, min: 0, max: 100000 });
      if (seg.state !== 'online' && seg.state !== 'cooldown') fail('BAD_STATE', 'segment state invalid');
      var cooldownUntil = seg.cooldownUntil;
      if (seg.state === 'cooldown') {
        if (!Number.isInteger(cooldownUntil) || cooldownUntil < 0 || cooldownUntil > MAX_TICK) {
          fail('BAD_STATE', 'cooldownUntil invalid');
        }
        if (charge !== 0) fail('BAD_STATE', 'cooldown segment must hold zero charge');
      } else if (cooldownUntil !== null) {
        fail('BAD_STATE', 'online segment must have cooldownUntil=null');
      }
      return {
        id: seg.id, role: seg.role, weight: seg.weight, capacity: seg.capacity,
        charge: round6(charge), heat: round6(heat), state: seg.state, cooldownUntil: cooldownUntil
      };
    });
    if (!Array.isArray(snap.ledger) || snap.ledger.length > MAX_LEDGER) fail('BAD_LEDGER', 'ledger invalid or too large');
    var seen = {};
    var ledger = snap.ledger.map(function (entry) {
      requirePlainObject(entry, 'ledger entry');
      rejectUnknownKeys(entry, ['id', 'kind', 'tick', 'digest', 'absorbed', 'penetrated', 'deflected'], 'ledger entry');
      var id = idField(entry, 'id');
      if (seen[id]) fail('BAD_LEDGER', 'duplicate ledger id: ' + id);
      seen[id] = true;
      if (entry.kind !== 'hit' && entry.kind !== 'discharge') fail('BAD_LEDGER', 'ledger kind invalid');
      if (typeof entry.digest !== 'string' || !/^[0-9a-f]{16}$/.test(entry.digest)) fail('BAD_LEDGER', 'ledger digest malformed');
      return {
        id: id, kind: entry.kind,
        tick: numField(entry, 'tick', { required: true, integer: true, min: 0, max: MAX_TICK }),
        digest: entry.digest,
        absorbed: round6(numField(entry, 'absorbed', { required: true, min: 0, max: MAX_ENERGY })),
        penetrated: round6(numField(entry, 'penetrated', { required: true, min: 0, max: MAX_ENERGY })),
        deflected: round6(numField(entry, 'deflected', { required: true, min: 0, max: MAX_ENERGY }))
      };
    });
    var pendingAdvance = null;
    if (snap.pendingAdvance !== null) {
      requirePlainObject(snap.pendingAdvance, 'pendingAdvance');
      rejectUnknownKeys(snap.pendingAdvance, ['targetTick', 'powerInput', 'cursor', 'fromTick'], 'pendingAdvance');
      pendingAdvance = {
        targetTick: numField(snap.pendingAdvance, 'targetTick', { required: true, integer: true, min: 0, max: MAX_TICK }),
        powerInput: numField(snap.pendingAdvance, 'powerInput', { required: true, min: 0, max: 1 }),
        cursor: numField(snap.pendingAdvance, 'cursor', { required: true, integer: true, min: 0, max: layout.segments.length - 1 }),
        fromTick: numField(snap.pendingAdvance, 'fromTick', { required: true, integer: true, min: 0, max: MAX_TICK })
      };
      if (pendingAdvance.fromTick > tick) fail('BAD_STATE', 'pendingAdvance fromTick after tick');
      if (pendingAdvance.targetTick <= tick) fail('BAD_STATE', 'pendingAdvance target must exceed tick');
      if (pendingAdvance.targetTick - tick > MAX_STEPS_PER_ADVANCE) fail('BAD_STATE', 'pendingAdvance span too large');
    }
    var lastAdvance = null;
    if (snap.lastAdvance !== null) {
      requirePlainObject(snap.lastAdvance, 'lastAdvance');
      rejectUnknownKeys(snap.lastAdvance, ['fromTick', 'toTick', 'powerInput'], 'lastAdvance');
      lastAdvance = {
        fromTick: numField(snap.lastAdvance, 'fromTick', { required: true, integer: true, min: 0, max: MAX_TICK }),
        toTick: numField(snap.lastAdvance, 'toTick', { required: true, integer: true, min: 0, max: MAX_TICK }),
        powerInput: numField(snap.lastAdvance, 'powerInput', { required: true, min: 0, max: 1 })
      };
      if (lastAdvance.toTick < lastAdvance.fromTick || lastAdvance.toTick > tick) {
        fail('BAD_STATE', 'lastAdvance inconsistent with tick');
      }
    }
    var state = {
      version: VERSION, planet: config.planet, seed: config.seed,
      baseCapacity: config.baseCapacity, chargeRate: config.chargeRate,
      leakRate: config.leakRate, cooldownTicks: config.cooldownTicks,
      totalCapacity: layout.totalCapacity, tick: tick, revision: revision,
      segments: segments, ledger: ledger,
      pendingAdvance: pendingAdvance, lastAdvance: lastAdvance
    };
    if (fingerprintOf(state) !== snap.fingerprint) fail('FINGERPRINT_MISMATCH', 'snapshot fingerprint mismatch (tampered or corrupt)');
    return state;
  }

  /* ---------- 세그먼트 전이 ---------- */
  function chargeFactor(seg) {
    if (seg.role === 'ring-outer') return 1.3;
    if (seg.role === 'ring-inner') return 0.6;
    return 1.0;
  }
  function collapseSegment(state, seg, atTick) {
    var p = PLANETS[state.planet];
    seg.heat = 0;
    if (state.cooldownTicks === 0) {
      seg.state = 'online';
      seg.cooldownUntil = null;
      seg.charge = round6(seg.capacity * p.restartFraction);
    } else {
      seg.state = 'cooldown';
      seg.cooldownUntil = atTick + state.cooldownTicks;
      seg.charge = 0;
    }
  }
  // 한 틱, 한 세그먼트 전진. atTick = 전진 후 도달하는 틱.
  function stepSegment(state, seg, atTick, powerInput) {
    var p = PLANETS[state.planet];
    if (seg.state === 'cooldown') {
      if (atTick >= seg.cooldownUntil) {
        seg.state = 'online';
        seg.cooldownUntil = null;
        seg.heat = 0;
        seg.charge = round6(seg.capacity * p.restartFraction); // 재가동
      }
      return;
    }
    seg.heat = Math.max(0, seg.heat - p.heatDecay);
    var inflow = state.chargeRate * seg.weight * chargeFactor(seg) * powerInput;
    var leak = state.leakRate * seg.weight;
    var next = seg.charge + inflow - leak;
    if (next > seg.capacity) {
      var excess = next - seg.capacity;
      seg.heat = round6(seg.heat + excess * p.heatPerEnergy * 2); // 과충전 → 과부하 열
      next = seg.capacity;
    }
    seg.charge = round6(clamp(next, 0, seg.capacity));
    seg.heat = round6(seg.heat);
    if (seg.heat >= p.heatThreshold) collapseSegment(state, seg, atTick); // 과부하 붕괴
  }

  function deductEqual(segments, amount) {
    // 아우렐리온 대칭: 온라인 섹터에서 균등 차감 (water-filling)
    var remaining = amount;
    var shares = segments.map(function () { return 0; });
    var active = segments.map(function (s, i) { return s.state === 'online' && s.charge > 0 ? i : -1; })
      .filter(function (i) { return i >= 0; });
    while (remaining > 1e-9 && active.length > 0) {
      var each = remaining / active.length;
      var nextActive = [];
      var progressed = false;
      for (var k = 0; k < active.length; k++) {
        var i = active[k];
        var room = segments[i].charge - shares[i];
        var take = Math.min(each, room);
        shares[i] += take;
        remaining -= take;
        if (take > 1e-12) progressed = true;
        if (room - take > 1e-9) nextActive.push(i);
      }
      if (!progressed) break;
      active = nextActive;
    }
    return shares;
  }
  function deductProportional(segments, amount) {
    var pool = segments.reduce(function (s, seg) { return s + (seg.state === 'online' ? seg.charge : 0); }, 0);
    return segments.map(function (seg) {
      if (seg.state !== 'online' || pool <= 0) return 0;
      return amount * seg.charge / pool;
    });
  }

  /* ---------- 인스턴스 ---------- */
  function makeInstance(initialState) {
    var state = initialState;
    var busy = false;

    function guard(fn) {
      return function (rawInput, rawOpts) {
        if (busy) fail('REENTRANT', 'nested mutator call rejected');
        busy = true;
        try { return fn(rawInput, rawOpts); }
        finally { busy = false; }
      };
    }
    function commit(next) {
      if (state.revision >= MAX_REVISION) fail('REVISION_OVERFLOW', 'revision cap reached');
      next.revision = state.revision + 1;
      state = next;
      return state.revision;
    }
    function ledgerLookup(id, digest) {
      for (var i = 0; i < state.ledger.length; i++) {
        if (state.ledger[i].id === id) {
          if (state.ledger[i].digest !== digest) {
            fail('ID_CONFLICT', 'id already used with different payload: ' + id);
          }
          return state.ledger[i];
        }
      }
      return null;
    }
    function checkTick(tick) {
      if (state.pendingAdvance) fail('ADVANCE_PENDING', 'advance partially applied; resume advance before hit/discharge');
      if (tick < state.tick) fail('TICK_REGRESSION', 'tick ' + tick + ' is before current tick ' + state.tick);
      if (tick > state.tick) fail('FUTURE_TICK', 'tick ' + tick + ' is after current tick ' + state.tick + '; advance first');
    }

    var advance = guard(function (rawInput) {
      var input = requirePlainObject(snapshotPlain(rawInput === undefined ? {} : rawInput, 0), 'advance input');
      rejectUnknownKeys(input, ['steps', 'toTick', 'powerInput', 'budget'], 'advance input');
      var budget = numField(input, 'budget', { def: MAX_BUDGET, integer: true, min: 1, max: MAX_BUDGET });
      var hasSteps = input.steps !== undefined;
      var hasToTick = input.toTick !== undefined;
      if (hasSteps && hasToTick) fail('BAD_INPUT', 'steps and toTick are mutually exclusive');

      var next = cloneState(state);
      var fromTick, targetTick, powerInput, cursor;
      if (next.pendingAdvance) {
        // 재개: 예산만으로 이어가거나, 같은 목표/전력을 다시 지정해야 한다.
        targetTick = next.pendingAdvance.targetTick;
        powerInput = next.pendingAdvance.powerInput;
        fromTick = next.pendingAdvance.fromTick;
        cursor = next.pendingAdvance.cursor;
        if (hasToTick && input.toTick !== targetTick) fail('PENDING_CONFLICT', 'pending advance target differs');
        if (hasSteps) fail('PENDING_CONFLICT', 'pending advance in progress; resume with budget only');
        if (input.powerInput !== undefined &&
            numField(input, 'powerInput', { min: 0, max: 1 }) !== powerInput) {
          fail('PENDING_CONFLICT', 'pending advance powerInput differs');
        }
      } else {
        powerInput = numField(input, 'powerInput', { def: 1, min: 0, max: 1 });
        if (hasToTick) {
          targetTick = numField(input, 'toTick', { required: true, integer: true, min: 0, max: MAX_TICK });
        } else {
          var steps = numField(input, 'steps', { def: 1, integer: true, min: 0, max: MAX_STEPS_PER_ADVANCE });
          targetTick = next.tick + steps;
        }
        if (targetTick < next.tick) fail('TICK_REGRESSION', 'cannot advance to past tick');
        if (targetTick - next.tick > MAX_STEPS_PER_ADVANCE) fail('OUT_OF_RANGE', 'advance span too large');
        if (targetTick > MAX_TICK) fail('OUT_OF_RANGE', 'target tick above cap');
        fromTick = next.tick;
        cursor = 0;
        if (targetTick === next.tick) {
          if (next.lastAdvance && next.lastAdvance.toTick === next.tick) {
            if (next.lastAdvance.powerInput === powerInput) {
              return { tick: state.tick, advancedTicks: 0, segmentStepsUsed: 0, done: true, remainingTicks: 0, duplicate: true, revision: state.revision };
            }
            fail('SAME_TICK_CONFLICT', 'same tick already advanced with different powerInput');
          }
          return { tick: state.tick, advancedTicks: 0, segmentStepsUsed: 0, done: true, remainingTicks: 0, duplicate: true, revision: state.revision };
        }
      }

      var startTick = next.tick;
      var used = 0;
      var segCount = next.segments.length;
      while (next.tick < targetTick && used < budget) {
        var atTick = next.tick + 1;
        while (cursor < segCount && used < budget) {
          stepSegment(next, next.segments[cursor], atTick, powerInput);
          cursor++;
          used++;
        }
        if (cursor >= segCount) { next.tick = atTick; cursor = 0; }
      }
      var done = next.tick >= targetTick;
      if (done) {
        next.pendingAdvance = null;
        next.lastAdvance = { fromTick: fromTick, toTick: targetTick, powerInput: powerInput };
      } else {
        next.pendingAdvance = { targetTick: targetTick, powerInput: powerInput, cursor: cursor, fromTick: fromTick };
      }
      var revision = commit(next);
      return {
        tick: state.tick, advancedTicks: state.tick - startTick, segmentStepsUsed: used,
        done: done, remainingTicks: targetTick - state.tick, duplicate: false, revision: revision
      };
    });

    var applyHit = guard(function (rawInput) {
      var input = requirePlainObject(snapshotPlain(rawInput, 0), 'hit input');
      rejectUnknownKeys(input, ['hitId', 'tick', 'energy', 'sector', 'incidence'], 'hit input');
      var hitId = idField(input, 'hitId');
      var tick = numField(input, 'tick', { required: true, integer: true, min: 0, max: MAX_TICK });
      var energy = numField(input, 'energy', { required: true, exclusiveMin: 0, max: MAX_ENERGY });
      var incidence = numField(input, 'incidence', { def: 0, min: 0, max: 1 });
      var sector = input.sector === undefined ? null
        : numField(input, 'sector', { required: true, integer: true, min: 0, max: state.segments.length - 1 });
      var digest = fingerprintOf({ kind: 'hit', hitId: hitId, tick: tick, energy: energy, sector: sector, incidence: incidence });
      var prior = ledgerLookup(hitId, digest);
      if (prior) {
        return { hitId: hitId, tick: prior.tick, absorbed: prior.absorbed, penetrated: prior.penetrated, deflected: prior.deflected, collapsed: [], duplicate: true, revision: state.revision };
      }
      checkTick(tick);
      if (state.ledger.length >= MAX_LEDGER) fail('LEDGER_FULL', 'hit ledger cap reached');

      var next = cloneState(state);
      var p = PLANETS[next.planet];
      var deflected = 0;
      var effective;
      if (next.planet === 'selene' && incidence >= 0.65) {
        deflected = round6(energy * ((incidence - 0.65) / 0.35) * 0.6); // 사선 편향
        effective = energy - deflected;
      } else {
        effective = energy * (1 - 0.2 * incidence);
        deflected = round6(energy - effective);
      }
      var absorbed = 0;
      var collapsed = [];

      function absorbFromSegment(seg, incoming) {
        if (seg.state !== 'online' || incoming <= 0) return 0;
        var before = seg.charge;
        var take = Math.min(before, incoming);
        seg.charge = round6(before - take);
        seg.heat = round6(seg.heat + take * p.heatPerEnergy);
        var overkill = incoming - take > 0 && incoming >= Math.max(before, 1) * p.collapseOverkill;
        if (seg.heat >= p.heatThreshold || overkill) {
          collapseSegment(next, seg, tick);
          collapsed.push(seg.id);
        }
        return take;
      }

      if (p.mode === 'modular') {
        var idx = sector === null ? (parseInt(hashString(hitId).slice(0, 8), 16) % next.segments.length) : sector;
        absorbed = absorbFromSegment(next.segments[idx], effective);
      } else if (p.mode === 'rings') {
        var remaining = effective;
        for (var r = 0; r < next.segments.length && remaining > 0; r++) {
          var took = absorbFromSegment(next.segments[r], remaining);
          absorbed += took;
          remaining -= took;
        }
      } else { // symmetric / tangent: 풀 흡수
        var pool = next.segments.reduce(function (s, seg) { return s + (seg.state === 'online' ? seg.charge : 0); }, 0);
        absorbed = Math.min(pool, effective);
        var shares = p.mode === 'symmetric'
          ? deductEqual(next.segments, absorbed)
          : deductProportional(next.segments, absorbed);
        var overkillAll = effective - absorbed > 0 && effective >= Math.max(pool, 1) * p.collapseOverkill;
        next.segments.forEach(function (seg, i) {
          if (seg.state !== 'online') return;
          seg.charge = round6(Math.max(0, seg.charge - shares[i]));
          seg.heat = round6(seg.heat + shares[i] * p.heatPerEnergy);
          if (seg.heat >= p.heatThreshold || overkillAll) {
            collapseSegment(next, seg, tick);
            collapsed.push(seg.id);
          }
        });
        if (next.planet === 'selene' && incidence >= 0.65 && absorbed > 0) {
          var burst = absorbed * 0.1; // 사선 충전 버스트
          var online = next.segments.filter(function (s) { return s.state === 'online'; });
          var capSum = online.reduce(function (s, seg) { return s + seg.capacity; }, 0);
          if (capSum > 0) {
            online.forEach(function (seg) {
              seg.charge = round6(Math.min(seg.capacity, seg.charge + burst * seg.capacity / capSum));
            });
          }
        }
      }

      absorbed = round6(absorbed);
      var penetrated = round6(Math.max(0, energy - deflected - absorbed));
      next.ledger.push({ id: hitId, kind: 'hit', tick: tick, digest: digest, absorbed: absorbed, penetrated: penetrated, deflected: deflected });
      var revision = commit(next);
      return { hitId: hitId, tick: tick, energy: energy, absorbed: absorbed, penetrated: penetrated, deflected: deflected, collapsed: collapsed, duplicate: false, revision: revision };
    });

    var discharge = guard(function (rawInput) {
      var input = requirePlainObject(snapshotPlain(rawInput, 0), 'discharge input');
      rejectUnknownKeys(input, ['dischargeId', 'tick', 'amount', 'sector'], 'discharge input');
      var dischargeId = idField(input, 'dischargeId');
      var tick = numField(input, 'tick', { required: true, integer: true, min: 0, max: MAX_TICK });
      var amount = numField(input, 'amount', { required: true, exclusiveMin: 0, max: MAX_ENERGY });
      var sector = input.sector === undefined ? null
        : numField(input, 'sector', { required: true, integer: true, min: 0, max: state.segments.length - 1 });
      var digest = fingerprintOf({ kind: 'discharge', dischargeId: dischargeId, tick: tick, amount: amount, sector: sector });
      var prior = ledgerLookup(dischargeId, digest);
      if (prior) {
        return { dischargeId: dischargeId, tick: prior.tick, discharged: prior.absorbed, duplicate: true, revision: state.revision };
      }
      checkTick(tick);
      if (state.ledger.length >= MAX_LEDGER) fail('LEDGER_FULL', 'ledger cap reached');

      var next = cloneState(state);
      var p = PLANETS[next.planet];
      if (sector !== null) {
        var seg = next.segments[sector];
        if (seg.state !== 'online' || seg.charge < amount) fail('INSUFFICIENT_CHARGE', 'segment charge insufficient for discharge');
        seg.charge = round6(seg.charge - amount);
      } else {
        var pool = next.segments.reduce(function (s, sg) { return s + (sg.state === 'online' ? sg.charge : 0); }, 0);
        if (pool < amount) fail('INSUFFICIENT_CHARGE', 'total charge insufficient for discharge');
        var shares = p.mode === 'symmetric'
          ? deductEqual(next.segments, amount)
          : deductProportional(next.segments, amount);
        next.segments.forEach(function (sg, i) {
          if (sg.state === 'online') sg.charge = round6(Math.max(0, sg.charge - shares[i]));
        });
      }
      next.ledger.push({ id: dischargeId, kind: 'discharge', tick: tick, digest: digest, absorbed: round6(amount), penetrated: 0, deflected: 0 });
      var revision = commit(next);
      return { dischargeId: dischargeId, tick: tick, discharged: round6(amount), duplicate: false, revision: revision };
    });

    var restore = guard(function (rawSnapshot, rawOpts) {
      var opts = rawOpts === undefined ? {} : requirePlainObject(snapshotPlain(rawOpts, 0), 'restore options');
      rejectUnknownKeys(opts, ['expectedRevision'], 'restore options');
      var expectedRevision = opts.expectedRevision === undefined ? null
        : numField(opts, 'expectedRevision', { required: true, integer: true, min: 0, max: MAX_REVISION });
      var restored = validateSnapshot(rawSnapshot);
      if (restored.planet !== state.planet || restored.seed !== state.seed ||
          restored.baseCapacity !== state.baseCapacity || restored.chargeRate !== state.chargeRate ||
          restored.leakRate !== state.leakRate || restored.cooldownTicks !== state.cooldownTicks) {
        fail('IDENTITY_MISMATCH', 'snapshot identity does not match this shield');
      }
      if (expectedRevision !== null && expectedRevision !== restored.revision) {
        fail('EXPECTED_REVISION_MISMATCH', 'expectedRevision does not match snapshot revision');
      }
      if (restored.revision < state.revision) fail('ROLLBACK_REJECTED', 'restore would roll back revision');
      if (restored.revision === state.revision) {
        if (fingerprintOf(restored) === fingerprintOf(state)) {
          return { revision: state.revision, tick: state.tick, duplicate: true };
        }
        fail('REVISION_CONFLICT', 'same revision, different state');
      }
      state = restored; // 검증 완료 후 원자 커밋 (리비전은 스냅샷 값 채택)
      return { revision: state.revision, tick: state.tick, duplicate: false };
    });

    function deepFreeze(v) {
      if (v && typeof v === 'object') {
        Object.keys(v).forEach(function (k) { deepFreeze(v[k]); });
        Object.freeze(v);
      }
      return v;
    }

    return {
      advance: advance,
      applyHit: applyHit,
      discharge: discharge,
      restore: restore,
      getState: function () { return deepFreeze(serializeState(state)); },
      serialize: function () { return serializeState(state); },
      summary: function () {
        var charge = state.segments.reduce(function (s, seg) { return s + seg.charge; }, 0);
        return {
          version: VERSION, planet: state.planet, tick: state.tick, revision: state.revision,
          totalCapacity: state.totalCapacity, totalCharge: round6(charge),
          chargeFraction: state.totalCapacity > 0 ? round6(charge / state.totalCapacity) : 0,
          onlineSegments: state.segments.filter(function (s) { return s.state === 'online'; }).length,
          segmentCount: state.segments.length,
          pendingAdvance: state.pendingAdvance !== null,
          verified: VERIFIED, applied: APPLIED
        };
      }
    };
  }

  function createShield(rawConfig) {
    return makeInstance(freshState(resolveConfig(rawConfig === undefined ? {} : rawConfig)));
  }
  function restoreShield(rawSnapshot) {
    return makeInstance(validateSnapshot(rawSnapshot));
  }

  var api = {
    VERSION: VERSION,
    VERIFIED: VERIFIED,
    APPLIED: APPLIED,
    PLANETS: JSON.parse(JSON.stringify(PLANETS)),
    createShield: createShield,
    restoreShield: restoreShield,
    // 지문은 변조 탐지용일 뿐 권위가 아니다. 테스트/호스트 대조용으로만 노출.
    fingerprintOf: fingerprintOf,
    MAX_LEDGER: MAX_LEDGER
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ArkaShieldV1 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
