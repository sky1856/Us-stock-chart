/* 《아르카 성단》 살아 있는 성단 — 호스트 어댑터 (Living World v1)
 * ──────────────────────────────────────────────────────────────────────────
 * living-world-core.js(코어 · DOT PR #1038 계약)와 arka-living-definition.js(승인 정의),
 * data/staff-roster.js(부하·실무진 12직위)를 /arka-cluster/ 화면에 연결하는 얇은 어댑터.
 *   · 자동 관측 기록(autoObserve): 시간의 호흡으로 하루가 지날 때마다 기체 5기의
 *     관측 운용 · 정기 정비 · 정기 부품 교체를 결정적(rigId:day 해시)으로 남긴다.
 *     기록 스냅샷 크기 보호를 위해 자동 기록 상한(AUTO_LOG_CAP 320건)을 둔다.
 *   · 검증(verify): ① 수지 보존 ② 시간 압축 동치 ③ 기체 생애 이벤트 재생 복원.
 * [격리] arka-cluster/ 밖의 어떤 파일도 참조하지 않는다.
 */
(function (global) {
  'use strict';

  var CORE = global.ARKA_LIVING_WORLD;
  var DEF = global.ARKA_LIVING_DEFINITION;
  var STAFF = global.ARKA_STAFF;
  var W = global.ARKA_WORLD || null;
  var META = DEF.meta;
  var AUTO_LOG_CAP = 320;

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function cmpId(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
  var RIG_DEFS = DEF.rigs.slice().sort(cmpId);

  function createWorld() { return CORE.createLivingWorld(DEF); }
  function restoreWorld(saved) { return CORE.restoreLivingWorld(DEF, saved); }

  /* ── 정의 조회 헬퍼 ── */
  function factionName(id) {
    for (var i = 0; i < DEF.factions.length; i++) if (DEF.factions[i].id === id) return DEF.factions[i].name;
    return id;
  }
  function siteInfo(id) { return META.siteInfo[id] || { glyph: '·', nameKo: id, accent: '#e8d9b8', realm: '' }; }
  function siteOrder() { return META.siteOrder.slice(); }
  function siteDef(id) {
    for (var i = 0; i < DEF.sites.length; i++) if (DEF.sites[i].id === id) return DEF.sites[i];
    return null;
  }
  function linkInfo(id) {
    var info = META.linkInfo[id] || { label: id };
    return { id: id, label: info.label, from: info.from, to: info.to };
  }
  function linkGroups() {
    return META.linkGroups.map(function (g) { return { id: g.id, label: g.label, ids: g.ids.slice() }; });
  }
  function partLabel(id) { return (META.partsLabel && META.partsLabel[id]) || id; }
  function rigInfo(id) {
    for (var i = 0; i < DEF.rigs.length; i++) if (DEF.rigs[i].id === id) return DEF.rigs[i];
    return null;
  }
  function machineMeta(id) {
    if (!W || !W.machines) return null;
    for (var i = 0; i < W.machines.length; i++) if (W.machines[i].id === id) return W.machines[i];
    return null;
  }

  /* ── 부하·실무진 12직위 연결 (교역/정비 로그 담당 슬롯) ── */
  function staffById(id) { return STAFF ? STAFF.byId(id) : null; }
  function tradeClerk(siteId) { return STAFF ? STAFF.tradeClerk(siteId) : []; }
  function machineStaff(machineId) { return STAFF ? STAFF.byMachine(machineId) : []; }
  function routeObserver() { return STAFF ? STAFF.routeObserver() : []; }
  function staffLabel(p) { return p ? (p.title + ' · draft · 이름 미확정') : ''; }

  /* ── 출처 고정 사건 설명 ── */
  function routeStateAt(linkId, day) {
    var evs = META.events || [], last = null;
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      if (e.type !== 'link-open' || e.target !== linkId || e.day > day) continue;
      if (!last || e.day > last.day || (e.day === last.day && e.sequence > last.sequence)) last = e;
    }
    return last;
  }
  function historyNote(rigId, h) {
    if (h.origin === 'source') {
      var evs = META.events || [];
      for (var i = 0; i < evs.length; i++) {
        var e = evs[i];
        if (e.day === h.day && e.type === h.kind && e.target === rigId && e.value === h.value) return e.note || '';
      }
    }
    return h.note || '';
  }
  function historyLabel(h) {
    if (h.kind === 'rig-site') return '위치 → ' + siteInfo(h.value).nameKo;
    if (h.kind === 'rig-owner') return '소유권 → ' + factionName(h.value);
    if (h.kind === 'operate') return '운용 ' + h.hours + '시간';
    if (h.kind === 'repair') return '정비 −' + (h.amount / 100).toFixed(1) + '%';
    if (h.kind === 'replace-part') return '부품 교체 — ' + partLabel(h.part);
    return h.kind;
  }

  /* ── 절차적 자동 관측 기록 — 하루가 지날 때마다 결정적으로 쌓인다 ── */
  function autoObserve(world, day, ctx) {
    var added = 0;
    if (!ctx) ctx = {};
    if (typeof ctx.logCount !== 'number') ctx.logCount = world.save().serviceLog.length;
    for (var i = 0; i < RIG_DEFS.length; i++) {
      if (ctx.logCount >= AUTO_LOG_CAP) break;
      var r = RIG_DEFS[i];
      var hours = 4 + (hash(r.id + ':' + day) % 5);
      try {
        world.serviceRig(r.id, { kind: 'operate', hours: hours, note: '관측 운용 ' + hours + '시간 (자동 기록)' });
        ctx.logCount++; added++;
      } catch (e) { /* 당일 한도 초과 등 — 건너뜀 */ }
      var st = world.rigState(r.id);
      if (st.wear >= 1500 && ctx.logCount < AUTO_LOG_CAP) {
        try {
          world.serviceRig(r.id, { kind: 'repair', amount: 600, note: '정기 정비 — 격납고 작업 (자동 기록)' });
          ctx.logCount++; added++;
        } catch (e2) { /* 건너뜀 */ }
        st = world.rigState(r.id);
      }
      if (day > 0 && day % 30 === 0 && ctx.logCount < AUTO_LOG_CAP) {
        var part = r.parts[(Math.floor(day / 30) + i) % r.parts.length];
        try {
          world.serviceRig(r.id, { kind: 'replace-part', part: part, note: '정기 부품 교체 — ' + partLabel(part) + ' (자동 기록)' });
          ctx.logCount++; added++;
        } catch (e3) { /* 건너뜀 */ }
      }
    }
    return added;
  }

  /* 하루 전진 + 자동 관측 기록 */
  function stepDay(world, ctx) {
    var next = world.day + 1;
    world.advanceTo(next, { maxDays: 1 });
    var added = autoObserve(world, next, ctx);
    return { day: world.day, added: added };
  }

  /* targetDay 까지 시간 압축 전진 (프레임당 상한 maxSteps) */
  function syncToDay(world, ctx, targetDay, maxSteps) {
    maxSteps = maxSteps || 128;
    var steps = 0, added = 0;
    while (world.day < targetDay && steps < maxSteps) {
      var r = stepDay(world, ctx);
      steps++; added += r.added;
    }
    return { steps: steps, added: added, day: world.day, remaining: Math.max(0, targetDay - world.day) };
  }

  /* 수동 기록 버튼 — 절차적 운용 · 정비 · 부품 교체 */
  function manualService(world, ctx, rigId, kind) {
    var r = rigInfo(rigId);
    if (!r) throw new RangeError('LivingWorld: rig');
    var act;
    if (kind === 'operate') {
      act = { kind: 'operate', hours: 8, note: '관측 운용 8시간 (수동 기록)' };
    } else if (kind === 'repair') {
      act = { kind: 'repair', amount: 400, note: '정비 400 (격납고 작업 · 수동 기록)' };
    } else if (kind === 'replace-part') {
      var idx = ((ctx && ctx.logCount) || 0) % r.parts.length;
      var part = r.parts[idx];
      act = { kind: 'replace-part', part: part, note: '부품 교체 — ' + partLabel(part) + ' (수동 기록)' };
    } else {
      throw new RangeError('LivingWorld: action');
    }
    var st = world.serviceRig(rigId, act);
    if (ctx) ctx.logCount++;
    return st;
  }

  function friendlyError(err) {
    var m = String((err && err.message) || err);
    var map = [
      ['daily hours limit', '오늘 운용 시간 한도(24시간)를 넘었습니다 — 다음 날에 다시 기록됩니다.'],
      ['unknown part', '이 기체에 등록되지 않은 부품입니다.'],
      ['service log capacity', '기록 원장이 가득 찼습니다 (10,000건).'],
      ['rig history capacity', '기체 생애 기록이 가득 찼습니다 (10,000건).'],
      ['hours limit', '운용 시간 한도에 도달했습니다.'],
      ['target day', '대상 날짜가 현재보다 이전입니다.'],
      ['save source revision', '이 정의와 맞지 않는 기록 스냅샷입니다.']
    ];
    for (var i = 0; i < map.length; i++) if (m.indexOf(map[i][0]) >= 0) return map[i][1];
    return m;
  }

  /* ── 3대 검증: 수지 보존 · 시간 압축 동치 · 기체 생애 이벤트 재생 복원 ── */
  function verify() {
    var out = { version: CORE.VERSION, contractRef: META.contractRef, definitionId: CORE.createLivingWorld(DEF).definitionId };

    /* ① 교역 수지 보존 — 500일 */
    var w = CORE.createLivingWorld(DEF);
    var DAYS = 500, bad = 0, oob = 0, probes = {};
    for (var d = 1; d <= DAYS; d++) {
      w.advanceTo(d, { maxDays: 1 });
      var v = w.view(), a = v.audit;
      if (a.before + a.produced !== a.after + a.consumed + a.overflow) bad++;
      for (var i = 0; i < v.sites.length; i++) {
        var s = v.sites[i];
        if (!(s.stock >= 0 && s.stock <= s.capacity)) oob++;
      }
      function site(id) { for (var k = 0; k < v.sites.length; k++) if (v.sites[k].id === id) return v.sites[k]; return null; }
      function linkOpen(id) { for (var k = 0; k < v.links.length; k++) if (v.links[k].id === id) return v.links[k].open; return null; }
      if (d === 5) { probes.d5_gateSeleneOpen = linkOpen('gate-selene'); probes.d5_seleneUnmet = site('selene').unmet; }
      if (d === 6) { probes.d6_gateSeleneOpen = linkOpen('gate-selene'); probes.d6_seleneUnmet = site('selene').unmet; probes.d6_traded = a.traded; }
      if (d === 11) probes.d11_seleneUnmet = site('selene').unmet;
      if (d === 12) { probes.d12_gateSeleneOpen = linkOpen('gate-selene'); probes.d12_seleneUnmet = site('selene').unmet; }
      if (d === 14) probes.d14_idraUnmet = site('idra').unmet;
      if (d === 15) { probes.d15_gateIdraOpen = linkOpen('gate-idra'); probes.d15_idraUnmet = site('idra').unmet; }
      if (d === 20) probes.d20_idraUnmet = site('idra').unmet;
      if (d === 21) { probes.d21_gateIdraOpen = linkOpen('gate-idra'); probes.d21_idraUnmet = site('idra').unmet; }
    }
    var v500 = w.view();
    out.conservation = {
      days: DAYS, invariantViolations: bad, stockOutOfBounds: oob,
      holds: bad === 0 && oob === 0,
      totals: v500.totals, unmetDays: (function () { var n = 0; var ww = CORE.createLivingWorld(DEF); for (var dd = 1; dd <= DAYS; dd++) { ww.advanceTo(dd, { maxDays: 1 }); if (ww.view().audit.unmet > 0) n++; } return n; })(),
      probes: probes
    };

    /* ② 원거리 시간 압축 동치 — 90일 일괄 압축 vs 90회 1일 스텝 vs 7일 예산 재개 */
    var A = CORE.createLivingWorld(DEF); A.advanceTo(90, { maxDays: 90 });
    var B = CORE.createLivingWorld(DEF);
    for (var dd0 = 1; dd0 <= 90; dd0++) B.advanceTo(dd0, { maxDays: 1 });
    var stepEqualsBulk = JSON.stringify(A.view()) === JSON.stringify(B.view());
    var Cc = CORE.createLivingWorld(DEF), batches = 0, res;
    do { res = Cc.advanceTo(90, { maxDays: 7 }); batches++; } while (!res.complete && batches < 200);
    var boundedEqualsBulk = JSON.stringify(Cc.view()) === JSON.stringify(A.view());
    var saveBefore = JSON.stringify(A.save());
    var f5 = A.view('aurelion', 5), f17 = A.view('aurelion', 17), fS = A.view('selene', 5);
    function stripVis(view) {
      var cp = JSON.parse(JSON.stringify(view));
      cp.focus = null;
      for (var q = 0; q < cp.sites.length; q++) { delete cp.sites[q].visualActivity; delete cp.sites[q].detail; }
      return JSON.stringify(cp);
    }
    var focusSite = null, remoteSite = null;
    for (var q2 = 0; q2 < f5.sites.length; q2++) {
      if (f5.sites[q2].id === 'aurelion') focusSite = f5.sites[q2];
      if (f5.sites[q2].id === 'selene') remoteSite = f5.sites[q2];
    }
    var va5 = focusSite.visualActivity, va17 = null;
    for (var q3 = 0; q3 < f17.sites.length; q3++) if (f17.sites[q3].id === 'aurelion') va17 = f17.sites[q3].visualActivity;
    out.compression = {
      bulkDays: 90, stepBulkEqual: stepEqualsBulk, boundedBatches: batches, boundedEqualsBulk: boundedEqualsBulk,
      focusDetail: focusSite.detail, remoteDetail: remoteSite.detail,
      visualOrigin: va5.origin, visualHour5: va5.hour, visualIndex5: va5.trafficIndex, visualHour17: va17.hour, visualIndex17: va17.trafficIndex,
      hourlyVisualOnly: stripVis(f5) === stripVis(f17),
      focusChangeOnlyVisual: stripVis(f5) === stripVis(fS),
      saveUnchangedByViews: JSON.stringify(A.save()) === saveBefore,
      remoteHasNoHourly: remoteSite.visualActivity === undefined
    };

    /* ③ 기체 생애 — 운용·정비·부품 교체 + 출처 사건(위치/소유권) + 재생 복원 */
    var L = CORE.createLivingWorld(DEF);
    L.advanceTo(12, { maxDays: 12 });
    L.serviceRig('golden-shadow', { kind: 'operate', hours: 8, note: 'verify shift' });
    var wearAfterOperate = L.rigState('golden-shadow').wear;
    L.serviceRig('golden-shadow', { kind: 'repair', amount: 30, note: 'verify maintenance' });
    var wearAfterRepair = L.rigState('golden-shadow').wear;
    L.serviceRig('golden-shadow', { kind: 'replace-part', part: 'amber-core', note: 'verify part' });
    var wearAfterPart = L.rigState('golden-shadow').wear;
    L.advanceTo(20, { maxDays: 8 });
    L.serviceRig('golden-shadow', { kind: 'operate', hours: 6, note: 'verify second shift' });
    L.advanceTo(25, { maxDays: 5 });
    var lsave = L.save();
    var R = CORE.restoreLivingWorld(DEF, JSON.parse(JSON.stringify(lsave)));
    var replayEquals = JSON.stringify(R.view()) === JSON.stringify(L.view());
    var vr = R.view();
    var gs = null, ca = null;
    for (var ri = 0; ri < vr.rigs.length; ri++) {
      if (vr.rigs[ri].id === 'golden-shadow') gs = vr.rigs[ri];
      if (vr.rigs[ri].id === 'carcados-artisan') ca = vr.rigs[ri];
    }
    var sourceExact = (function () {
      var X = CORE.createLivingWorld(DEF);
      X.advanceTo(10, { maxDays: 10 }); var at10 = X.rigState('carcados-artisan');
      X.advanceTo(17, { maxDays: 7 }); var at17 = X.rigState('carcados-artisan');
      X.advanceTo(18, { maxDays: 1 }); var at18 = X.rigState('carcados-artisan');
      return {
        day10: at10.site + '/' + at10.owner, day17: at17.site + '/' + at17.owner, day18: at18.site + '/' + at18.owner,
        pass: at10.site === 'arka-gate' && at10.owner === 'archive' && at17.site === 'arka-gate' && at18.site === 'carcados' && at18.owner === 'marches'
      };
    })();
    var saveImmutable = false;
    try { lsave.day = 99; } catch (e) { saveImmutable = true; }
    var tamperRevisionRejected = false;
    try { CORE.restoreLivingWorld({ meta: DEF.meta, sources: DEF.sources, factions: DEF.factions, sites: DEF.sites, links: DEF.links, rigs: DEF.rigs, events: [] }, lsave); } catch (e2) { tamperRevisionRejected = true; }
    var forgedOwnerIgnored = false;
    try {
      var forged = JSON.parse(JSON.stringify(lsave));
      forged.owner = 'dawn'; forged.sites = [{ id: 'aurelion', owner: 'dawn' }]; forged.links = [{ id: 'gate-idra', open: false }];
      var RF = CORE.restoreLivingWorld(DEF, forged);
      forgedOwnerIgnored = JSON.stringify(RF.view()) === JSON.stringify(L.view());
    } catch (e3) { forgedOwnerIgnored = false; }
    var sourceFieldActionRejected = false;
    try { L.serviceRig('golden-shadow', { kind: 'rig-owner', value: 'dawn', note: 'bad' }); } catch (e4) { sourceFieldActionRejected = true; }
    var invalidActionAtomic = (function () {
      var before = JSON.stringify(L.view());
      var threw = false;
      try { L.serviceRig('golden-shadow', { kind: 'replace-part', part: 'missing', note: 'bad' }); } catch (e5) { threw = true; }
      return threw && JSON.stringify(L.view()) === before;
    })();
    var undoWearStep = null;
    try { undoWearStep = L.serviceRig('golden-shadow', { kind: 'repair', amount: 1, note: 'undo wear check' }); } catch (e6) { undoWearStep = null; }
    var originList = gs.history.map(function (h) { return h.origin; });
    var sourceHist = ca.history.map(function (h) { return h.day + ':' + h.kind; });

    out.lifetime = {
      goldenShadow: { hours: gs.hours, wear: gs.wear, wearAfterOperate: wearAfterOperate, wearAfterRepair: wearAfterRepair, wearAfterPart: wearAfterPart, historyCount: gs.history.length, origins: originList },
      carcadosArtisan: { site: ca.site, owner: ca.owner, historyCount: ca.history.length, sourceHistory: sourceHist },
      replayEquals: replayEquals, sourceEventsExact: sourceExact,
      saveImmutable: saveImmutable, tamperRevisionRejected: tamperRevisionRejected,
      forgedOwnerIgnored: forgedOwnerIgnored, sourceFieldActionRejected: sourceFieldActionRejected, invalidActionAtomic: invalidActionAtomic,
      restoreReportedDay: R.day, definitionId: lsave.definitionId
    };

    /* 자동 관측 기록 연속성 — 24일 자동 기록 후 복원 → 40일까지 동일하게 이어짐 */
    var WA = CORE.createLivingWorld(DEF), ctxA = { logCount: 0 };
    for (var da = 1; da <= 24; da++) { WA.advanceTo(da, { maxDays: 1 }); autoObserve(WA, da, ctxA); }
    var sA = WA.save();
    var RA = CORE.restoreLivingWorld(DEF, JSON.parse(JSON.stringify(sA)));
    var ctxR = { logCount: sA.serviceLog.length };
    for (var db = 25; db <= 40; db++) {
      WA.advanceTo(db, { maxDays: 1 }); autoObserve(WA, db, ctxA);
      RA.advanceTo(db, { maxDays: 1 }); autoObserve(RA, db, ctxR);
    }
    out.autoRecord = {
      autoCap: AUTO_LOG_CAP, logCountAt24: sA.serviceLog.length, logCountAt40: ctxA.logCount,
      replayContinuity: JSON.stringify(WA.view()) === JSON.stringify(RA.view()) && ctxA.logCount === ctxR.logCount
    };

    out.pass = !!(out.conservation.holds && out.conservation.probes.d6_seleneUnmet === 2 && out.conservation.probes.d12_seleneUnmet === 0 &&
      out.conservation.probes.d15_idraUnmet === 4 && out.conservation.probes.d21_idraUnmet === 0 &&
      out.compression.stepBulkEqual && out.compression.boundedEqualsBulk && out.compression.hourlyVisualOnly && out.compression.focusChangeOnlyVisual && out.compression.saveUnchangedByViews && out.compression.remoteHasNoHourly &&
      out.lifetime.replayEquals && out.lifetime.sourceEventsExact.pass && out.lifetime.saveImmutable && out.lifetime.tamperRevisionRejected && out.lifetime.forgedOwnerIgnored && out.lifetime.sourceFieldActionRejected && out.lifetime.invalidActionAtomic &&
      out.autoRecord.replayContinuity);
    return out;
  }

  var API = {
    AUTO_LOG_CAP: AUTO_LOG_CAP,
    definition: DEF, staff: STAFF,
    createWorld: createWorld, restoreWorld: restoreWorld,
    autoObserve: autoObserve, stepDay: stepDay, syncToDay: syncToDay, manualService: manualService,
    friendlyError: friendlyError, verify: verify,
    factionName: factionName, siteInfo: siteInfo, siteOrder: siteOrder, siteDef: siteDef,
    linkInfo: linkInfo, linkGroups: linkGroups, partLabel: partLabel, rigInfo: rigInfo, machineMeta: machineMeta,
    staffById: staffById, tradeClerk: tradeClerk, machineStaff: machineStaff, routeObserver: routeObserver, staffLabel: staffLabel,
    routeStateAt: routeStateAt, historyNote: historyNote, historyLabel: historyLabel
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.ARKA_LIVING_ADAPTER = API;
})(typeof window !== 'undefined' ? window : globalThis);
