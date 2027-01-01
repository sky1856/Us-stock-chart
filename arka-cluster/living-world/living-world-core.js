/* 《아르카 성단》 살아 있는 성단 코어 — Living World v1 독립 어댑터
 * ──────────────────────────────────────────────────────────────────────────
 * 원형 계약: DOT PR #1038 `DarkEngine Living World v1` (VERSION 1.0.0) —
 *   createLivingWorld(definition) · restoreLivingWorld(definition, saved, opt)
 * 이 파일은 `arka-cluster/` 안에서만 쓰는 독립 구현이며 《다크 솔트》(medieval-guild/)
 * 및 그 어떤 폴더와도 코드·데이터를 공유하지 않는다.
 *
 * 3대 원칙 (원형 계약 그대로):
 *   1) 살아 있는 성단 — 결정적 일일 원장: 생산 → 자체 소비 우선 예약 → 잉여만 교역로로
 *      방향 수송(당일 재수출 금지) → 소비 → 용량 저장/넘침/미충족. 모든 날
 *      `before + produced === after + consumed + overflow` 보존 불변식을 강제한다.
 *      소유권 · 항로 개폐 · 기체 위치는 **출처 고정 사건(source event)** 만 바꾼다.
 *   2) 시간 압축 — advanceTo(day, {maxDays}) 는 날짜를 건너뛰지 않고 하루씩 정확히 처리.
 *      집중 거점(focus)은 시간별 시각 지표(visualActivity, 절차적·시각 전용)만 얹고
 *      원거리 거점은 일 단위 재고 상태만 본다. 시각 지표는 경제·정본 상태를 바꾸지 않는다.
 *   3) 기체 생애 — 운용 시간 · 마모 · 정비 · 부품 교체(절차적) + 소유권/위치 이동(출처 고정)
 *      이 한 타임라인에 origin 필드와 함께 쌓인다. save() 는 출처 버전 지문(definitionId)과
 *      절차적 기록만 담고, restoreLivingWorld() 는 출처 사건과 기록을 재생해 복원한다.
 *
 * 격리: arka-cluster/ 밖의 어떤 파일도 참조하지 않는다.
 */
(function (global) {
  'use strict';

  var VERSION = '1.0.0';
  var MAX_DAY = 1000000, MAX_Q = 1000000, MAX_SITES = 256, MAX_LINKS = 2048, MAX_RIGS = 512;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function die(msg) { throw new RangeError('LivingWorld: ' + msg); }
  function isInt(v) { return typeof v === 'number' && Number.isSafeInteger(v); }
  function int(v, lo, hi, msg) { return isInt(v) && v >= lo && v <= hi ? v : die(msg); }
  function idOf(v) {
    return typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(v) ? v : die('id');
  }
  function labelOf(v) {
    return typeof v === 'string' && v.length > 0 && v.length <= 160 ? v : die('label');
  }
  function arrOf(v, n, msg) { return Array.isArray(v) && v.length <= n ? v : die(msg); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function freezeDeep(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      var vals = Array.isArray(v) ? v : Object.values(v);
      for (var i = 0; i < vals.length; i++) freezeDeep(vals[i]);
      Object.freeze(v);
    }
    return v;
  }
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function sortedValues(map) { return Array.from(map.values()).sort(function (a, b) { return cmp(a.id, b.id); }); }
  function unique(items, make, limit, name) {
    var map = new Map();
    var list = arrOf(items, limit, name);
    for (var i = 0; i < list.length; i++) {
      var v = make(list[i]);
      if (map.has(v.id)) die('duplicate ' + name);
      map.set(v.id, v);
    }
    return map;
  }
  function sourceRef(v, sources) {
    var s = idOf(v);
    if (!sources.has(s)) die('unknown source');
    return s;
  }
  function recordKey(day, seq) { return day + ':' + seq; }

  /* ── 살아 있는 성단 인스턴스 생성 ── */
  function createLivingWorld(raw) {
    /* 계약: JSON 호환 데이터만 받는다 (실행 가능한 콜백 금지) */
    var source = clone(raw);

    var sources = unique(source.sources || [], function (s) {
      return {
        id: idOf(s.id), title: labelOf(s.title), edition: labelOf(s.edition), locator: labelOf(s.locator),
        status: ['official', 'user-reviewed', 'fictional'].indexOf(s.status) >= 0 ? s.status : die('source status')
      };
    }, 1024, 'source');

    var factions = unique(source.factions, function (f) {
      return { id: idOf(f.id), name: labelOf(f.name) };
    }, 128, 'faction');

    var sites = unique(source.sites, function (s) {
      var owner = idOf(s.owner);
      if (!factions.has(owner)) die('owner');
      return {
        id: idOf(s.id), name: labelOf(s.name), owner: owner,
        stock: int(s.stock, 0, MAX_Q, 'stock'), production: int(s.production, 0, MAX_Q, 'production'),
        demand: int(s.demand, 0, MAX_Q, 'demand'), capacity: int(s.capacity, 1, MAX_Q, 'capacity')
      };
    }, MAX_SITES, 'site');
    if (!sites.size) die('no sites');
    sites.forEach(function (s) { if (s.stock > s.capacity) die('initial stock over capacity'); });

    var links = unique(source.links || [], function (l) {
      var from = idOf(l.from), to = idOf(l.to);
      if (!sites.has(from) || !sites.has(to) || from === to) die('link sites');
      return {
        id: idOf(l.id), from: from, to: to,
        capacity: int(l.capacity, 1, MAX_Q, 'link capacity'),
        open: l.open === undefined ? true : (l.open === true ? true : (l.open === false ? false : die('link state')))
      };
    }, MAX_LINKS, 'link');

    var rigs = unique(source.rigs || [], function (r) {
      if (!sites.has(r.site) || !factions.has(r.owner)) die('rig site/owner');
      var parts = arrOf(r.parts || [], 64, 'parts').map(idOf);
      var uniqParts = Array.from(new Set(parts)).sort(cmp);
      return { id: idOf(r.id), name: labelOf(r.name), site: r.site, owner: r.owner, parts: uniqParts };
    }, MAX_RIGS, 'rig');

    var events = arrOf(source.events || [], 10000, 'events').map(function (e) {
      var day = int(e.day, 0, MAX_DAY, 'event day');
      var sequence = int(e.sequence, 0, 100000, 'event sequence');
      var sourceId = sourceRef(e.sourceId, sources);
      var target = idOf(e.target);
      if (e.type === 'site-owner' || e.type === 'rig-owner') {
        var map = e.type === 'site-owner' ? sites : rigs;
        if (!map.has(target) || !factions.has(e.value)) die('owner event target');
      } else if (e.type === 'link-open') {
        if (!links.has(target) || typeof e.value !== 'boolean') die('route event');
      } else if (e.type === 'rig-site') {
        if (!rigs.has(target) || !sites.has(e.value)) die('rig site event');
      } else die('event type');
      return { day: day, sequence: sequence, sourceId: sourceId, type: e.type, target: target, value: e.value };
    }).sort(function (a, b) { return a.day - b.day || a.sequence - b.sequence; });

    var keys = new Set();
    for (var ei = 0; ei < events.length; ei++) {
      var k = recordKey(events[ei].day, events[ei].sequence);
      if (keys.has(k)) die('duplicate event sequence');
      keys.add(k);
    }

    var definitionId = hash(JSON.stringify(source)).toString(16);
    while (definitionId.length < 8) definitionId = '0' + definitionId;

    var day = 0, cursor = 0;
    var serviceLog = [];
    var stocks = new Map(sortedValues(sites).map(function (s) { return [s.id, s.stock]; }));
    var owners = new Map(sortedValues(sites).map(function (s) { return [s.id, s.owner]; }));
    var opened = new Map(sortedValues(links).map(function (l) { return [l.id, l.open]; }));
    var rigsRuntime = new Map(sortedValues(rigs).map(function (r) {
      return [r.id, { owner: r.owner, site: r.site, parts: r.parts.slice(), hours: 0, wear: 0, history: [] }];
    }));
    var totals = { produced: 0, consumed: 0, overflow: 0, unmet: 0, traded: 0 };
    var daily = [], lastAudit = null;

    /* 출처 고정 사건을 현재 day 에 정확히 적용 (건너뛰기 없음) */
    function applyAtDay() {
      while (cursor < events.length && events[cursor].day === day) {
        var e = events[cursor++];
        if (e.type === 'site-owner') {
          owners.set(e.target, e.value);
        } else if (e.type === 'link-open') {
          opened.set(e.target, e.value);
        } else {
          var r = rigsRuntime.get(e.target);
          if (e.type === 'rig-owner') r.owner = e.value; else r.site = e.value;
          r.history.push({ day: day, kind: e.type, value: e.value, origin: 'source', sourceId: e.sourceId });
        }
      }
    }
    applyAtDay();

    /* 하루 원장 — 결정적 · 수지 보존 불변식 강제 */
    function ledgerStep() {
      day++;
      applyAtDay();
      var before = 0;
      stocks.forEach(function (v) { before += v; });

      var produced = 0, consumed = 0, overflow = 0, unmet = 0, traded = 0;
      var remaining = new Map(), demandMap = new Map(), moves = [];
      var siteList = sortedValues(sites);
      for (var i = 0; i < siteList.length; i++) {
        var s = siteList[i];
        var available = stocks.get(s.id) + s.production;
        produced += s.production;
        remaining.set(s.id, available);
        demandMap.set(s.id, s.demand);
      }
      /* 자체 소비를 먼저 예약하고, 하루 시작 생산 잔고의 잉여만 수송한다.
       * 같은 틱에서 들어온 화물을 다시 수출하지 않는다. */
      var exportable = new Map(siteList.map(function (s2) { return [s2.id, Math.max(0, remaining.get(s2.id) - s2.demand)]; }));
      var deficit = new Map(siteList.map(function (s2) { return [s2.id, Math.max(0, s2.demand - remaining.get(s2.id))]; }));
      var linkList = sortedValues(links);
      for (var li = 0; li < linkList.length; li++) {
        var l = linkList[li];
        if (!opened.get(l.id)) continue;
        var q = Math.min(l.capacity, exportable.get(l.from), deficit.get(l.to));
        if (q <= 0) continue;
        exportable.set(l.from, exportable.get(l.from) - q);
        deficit.set(l.to, deficit.get(l.to) - q);
        moves.push({ id: l.id, from: l.from, to: l.to, quantity: q });
        traded += q;
      }
      for (var mi = 0; mi < moves.length; mi++) {
        var m = moves[mi];
        remaining.set(m.from, remaining.get(m.from) - m.quantity);
        remaining.set(m.to, remaining.get(m.to) + m.quantity);
      }

      daily = [];
      for (var si = 0; si < siteList.length; si++) {
        var st = siteList[si];
        var a = remaining.get(st.id);
        var used = Math.min(a, demandMap.get(st.id));
        var left = a - used;
        var stored = Math.min(left, st.capacity);
        var lost = left - stored;
        var miss = demandMap.get(st.id) - used;
        consumed += used; overflow += lost; unmet += miss;
        stocks.set(st.id, stored);
        daily.push({ id: st.id, owner: owners.get(st.id), stock: stored, unmet: miss, origin: 'procedural' });
      }

      var after = 0;
      stocks.forEach(function (v2) { after += v2; });
      if (before + produced !== after + consumed + overflow) die('conservation invariant');

      var countKeys = ['produced', 'consumed', 'overflow', 'unmet', 'traded'];
      for (var ci = 0; ci < countKeys.length; ci++) {
        var kk = countKeys[ci];
        if (!Number.isSafeInteger(totals[kk] + { produced: produced, consumed: consumed, overflow: overflow, unmet: unmet, traded: traded }[kk])) die('counter overflow');
        totals[kk] += { produced: produced, consumed: consumed, overflow: overflow, unmet: unmet, traded: traded }[kk];
      }
      lastAudit = { day: day, before: before, produced: produced, consumed: consumed, overflow: overflow, unmet: unmet, traded: traded, after: after, moves: moves };
    }

    /* 시간 압축 — 예산(maxDays) 안에서 날짜를 건너뛰지 않고 하루씩 정확히 전진 */
    function advanceTo(target, opt) {
      opt = opt || {};
      var maxDays = opt.maxDays === undefined ? 366 : opt.maxDays;
      int(target, day, MAX_DAY, 'target day');
      int(maxDays, 1, 3660, 'work budget');
      var end = Math.min(target, day + maxDays);
      while (day < end) ledgerStep();
      return freezeDeep({ day: day, target: target, complete: day === target, remaining: target - day });
    }

    /* 관측 뷰 — 집중 거점은 시간별 시각 지표(local-hourly), 원거리는 일 단위(remote-daily) */
    function view(focus, hour) {
      if (focus === undefined) focus = null;
      if (hour === undefined) hour = 12;
      if (focus !== null && !sites.has(focus)) die('focus');
      int(hour, 0, 23, 'hour');
      var siteList2 = sortedValues(sites);
      var state = siteList2.map(function (s) {
        var miss = null;
        for (var d = 0; d < daily.length; d++) if (daily[d].id === s.id) { miss = daily[d].unmet; break; }
        var item = {
          id: s.id, name: s.name, owner: owners.get(s.id), stock: stocks.get(s.id), capacity: s.capacity,
          unmet: miss, detail: s.id === focus ? 'local-hourly' : 'remote-daily', origin: 'procedural'
        };
        if (s.id === focus) {
          item.visualActivity = {
            hour: hour, trafficIndex: hash(s.id + ':' + day + ':' + hour) % 101, origin: 'procedural-visual-only'
          };
        }
        return item;
      });
      return freezeDeep({
        version: VERSION, day: day, focus: focus, sites: state,
        links: sortedValues(links).map(function (l) {
          return { id: l.id, from: l.from, to: l.to, capacity: l.capacity, open: opened.get(l.id) };
        }),
        rigs: sortedValues(rigs).map(function (r) {
          var rt = clone(rigsRuntime.get(r.id));
          return { id: r.id, name: r.name, owner: rt.owner, site: rt.site, parts: rt.parts, hours: rt.hours, wear: rt.wear, history: rt.history, origin: 'mixed-source-and-procedural' };
        }),
        totals: clone(totals), audit: clone(lastAudit),
        sources: sortedValues(sources).map(clone),
        sourceEvents: events.slice(0, cursor).map(clone)
      });
    }

    /* 단일 기체 런타임 읽기 (observer 편의 · 상태 변경 없음) */
    function rigState(rigId) {
      var r = rigs.get(rigId);
      if (!r) die('rig');
      var rt = clone(rigsRuntime.get(rigId));
      return freezeDeep({ id: r.id, name: r.name, owner: rt.owner, site: rt.site, parts: rt.parts, hours: rt.hours, wear: rt.wear, history: rt.history, origin: 'mixed-source-and-procedural' });
    }

    /* 절차적 기록 — 운용 · 정비 · 부품 교체만 허용. 소유권/위치/항로는 바꾸지 못한다. */
    function serviceRig(rigId, action) {
      var r = rigs.get(rigId);
      if (!r) die('rig');
      var rt = rigsRuntime.get(rigId);
      var a = clone(action);
      var kind = a && a.kind;
      var note = labelOf(a && a.note);
      if (serviceLog.length >= 10000) die('service log capacity');
      if (rt.history.length >= 10000) die('rig history capacity');
      var entry, logAction;
      if (kind === 'operate') {
        var hours = int(a.hours, 1, 24, 'hours');
        if (rt.hours + hours > MAX_Q) die('hours limit');
        var todayHours = 0;
        for (var i = 0; i < rt.history.length; i++) {
          var h = rt.history[i];
          if (h.day === day && h.kind === 'operate') todayHours += h.hours;
        }
        if (todayHours + hours > 24) die('daily hours limit');
        rt.hours += hours;
        rt.wear = Math.min(10000, rt.wear + hours * 10);
        entry = { day: day, kind: kind, note: note, origin: 'procedural', hours: hours };
        logAction = { kind: kind, note: note, hours: hours };
      } else if (kind === 'repair') {
        var amount = int(a.amount, 1, 10000, 'repair');
        rt.wear = Math.max(0, rt.wear - amount);
        entry = { day: day, kind: kind, note: note, origin: 'procedural', amount: amount };
        logAction = { kind: kind, note: note, amount: amount };
      } else if (kind === 'replace-part') {
        var part = idOf(a.part);
        if (rt.parts.indexOf(part) < 0) die('unknown part');
        rt.wear = Math.max(0, rt.wear - 250);
        entry = { day: day, kind: kind, note: note, origin: 'procedural', part: part };
        logAction = { kind: kind, note: note, part: part };
      } else {
        die('procedural action may not change source fields');
      }
      rt.history.push(entry);
      serviceLog.push({ day: day, rigId: rigId, action: logAction });
      return rigState(rigId);
    }

    /* 봉인본 — 출처 버전 지문 + 현재 일수 + 절차적 기록만. 소유권/항로 주장은 저장하지 않는다. */
    function save() {
      return freezeDeep({ version: VERSION, definitionId: definitionId, day: day, serviceLog: clone(serviceLog) });
    }

    return freezeDeep({
      version: VERSION, definitionId: definitionId,
      advanceTo: advanceTo, view: view, rigState: rigState,
      serviceRig: serviceRig, save: save,
      get day() { return day; }
    });
  }

  /* ── 명시적 재생 복원 — 저장본의 소유권/항로 주장은 절대 받지 않는다 ── */
  function restoreLivingWorld(definition, saved, opt) {
    opt = opt || {};
    var maxReplayDays = opt.maxReplayDays === undefined ? 3660 : opt.maxReplayDays;
    var copy = clone(saved);
    var world = createLivingWorld(definition);
    var base = world.save();
    if (copy.version !== VERSION || copy.definitionId !== base.definitionId) die('save source revision');
    int(maxReplayDays, 1, 36600, 'restore work budget');
    int(copy.day, 0, maxReplayDays, 'restore day');
    var log = arrOf(copy.serviceLog, 10000, 'service log');
    var prev = 0;
    for (var i = 0; i < log.length; i++) {
      var item = log[i];
      int(item.day, prev, copy.day, 'service date');
      while (!world.advanceTo(item.day, { maxDays: 3660 }).complete) { /* bounded replay */ }
      world.serviceRig(item.rigId, item.action);
      prev = item.day;
    }
    while (!world.advanceTo(copy.day, { maxDays: 3660 }).complete) { /* bounded replay */ }
    return world;
  }

  var API = {
    VERSION: VERSION, LIMITS: { MAX_DAY: MAX_DAY, MAX_Q: MAX_Q, MAX_SITES: MAX_SITES, MAX_LINKS: MAX_LINKS, MAX_RIGS: MAX_RIGS },
    createLivingWorld: createLivingWorld, restoreLivingWorld: restoreLivingWorld
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.ARKA_LIVING_WORLD = API;
})(typeof window !== 'undefined' ? window : globalThis);
