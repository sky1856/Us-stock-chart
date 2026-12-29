/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_minimap_draw.js   (#86 act1_combat.js 안전 분리 1차)
 *  · HUD v3 사각 미니맵 페인터(배경 paintMinimapBackdrop 는 act1_hud_v3.js) 위에 그리는 지형 scene·실시간 마커
 *      mmLastT · minimapTerrainScene · paintMinimap · mapPinKeyNow · drawMinimap · zoneMinimap · A1.drawMinimap
 *  · 지형 윤곽(방·마을·사냥터·가도)은 HUD 모듈 paintMinimapTerrain 이 그리되, 월드 기준표·좌표 변환은 본 모듈이 넘긴다.
 *  · 플레이어 금빛 화살촉 · 랜드마크 점 · 몬스터 점 · 퀘스트 다이아 마커(밖이면 가장자리 고정) · 강아지/비밀상자 마커(dogKit.paintMinimap).
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1MinimapDraw 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성을 주입(EXT·EAST_GATE·INN_HATCH·INN_EXIT·EAST_CAVES·ROAD_SAFE 는 후초기화 getter).
 *  · 기능·좌표·색상·타이밍 변경 0 (원문 코드 순수 이동 · #86 1차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1MinimapDraw) return;

  var MODULE_ID = 'act1_minimap_draw', MODULE_VERSION = '1.0.0';

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, CFG = D.CFG, CHIEF_STATE = D.CHIEF_STATE, INDOOR_STATE = D.INDOOR_STATE, S = D.S, W = D.W, WORLD = D.WORLD, dist = D.dist, dogKit = D.dogKit,
        hudApi = D.hudApi, isNewZoneMode = D.isNewZoneMode, mobInActiveZone = D.mobInActiveZone, mobs = D.mobs, pillarActive = D.pillarActive, player = D.player,
        wellAnchors = D.wellAnchors, zoneBoundsNow = D.zoneBoundsNow;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    /* ------------------------------------------------------ 미니맵 — HUD v3 사각 미니맵 페인터 (hud.setMinimapPainter)
     * 플레이어 점 · 오두막 · 대장간 · 모닥불 · 우물 · 몬스터 · 퀘스트 마커(밖이면 가장자리 화살표) */
    var mmLastT = -1;
    /* ── 2026-12-28 좌상단 HUD v2 — 미니맵 지형 scene (HUD 모듈 paintMinimapTerrain 으로 전달)
     *  · 방/마을/사냥터의 실제 월드 기준표(act1_config · act1_east_field_darkengine · act1_arden_road_darkengine)를
     *    그대로 담는다 — 지형 그리기는 act1_hud_v3.js 가 담당, 데이터·좌표 변환은 본편이 단일 기준. */
    function minimapTerrainScene(mode, c, u, cx, cy, sc, bounds) {
      var scn = { mode: mode, zoneId: D.EXT.zoneId || '', c: c, u: u, cx: cx, cy: cy, sc: sc, bounds: bounds, geo: { kind: mode, bounds: bounds } };
      var g = scn.geo;
      if (mode === 'indoor') {
        g.kind = 'cabin';
        g.chest = { x: W.cabin.chest.x, z: W.cabin.chest.z };
        g.door = { x: W.cabin.door.x, z: W.cabin.door.z, span: 0.53 };
      } else if (mode === 'chief') {
        var CHC = CFG.CHIEF_HOUSE || {};
        g.kind = 'chief';
        g.chief = CHC.chief ? { x: CHC.chief.x, z: CHC.chief.z } : { x: 0.62, z: -2.60 };
        g.door = CHC.doorIn ? { x: CHC.doorIn.x, z: CHC.doorIn.z } : { x: 4.0, z: 1.515 };
      } else if (mode === 'outdoor') {
        var CHM = CFG.CHIEF_HOUSE || {};
        g.kind = 'village';
        g.plaza = { x: W.plaza.x, z: W.plaza.z, r: 12.5 };
        g.cabin = { x: W.cabinExterior.x, z: W.cabinExterior.z };
        g.forge = { x: W.forge.x, z: W.forge.z };
        g.well = { x: W.well.x, z: W.well.z };
        g.chief = CHM.building ? { x: CHM.building.x, z: CHM.building.z } : null;
        g.campfire = WORLD.campfirePos || { x: 0.9, z: 1.2 };
        g.eastGate = { x: D.EAST_GATE.x, z: D.EAST_GATE.z, dirX: D.EAST_GATE.dirX, dirZ: D.EAST_GATE.dirZ, halfW: D.EAST_GATE.halfW };
        g.road = [[W.cabinExterior.doorX != null ? W.cabinExterior.doorX : W.cabinExterior.x, W.cabinExterior.doorZ != null ? W.cabinExterior.doorZ : W.cabinExterior.z], [-14.0, 10.2], [-9.2, 6.2], [-6.2, 3.2], [W.plaza.x, W.plaza.z + 2.5], [6.0, 1.5], [9.6, 0.2], [12.2, -0.6], [14.6, 0.6], [17.4, 2.0], [D.EAST_GATE.x, D.EAST_GATE.z]];
        g.toForge = [[0.5, 3.0], [3.3, 2.2], [4.3, -1.6], [W.forge.x - 0.4, W.forge.z + 1.6]];
        g.toChief = [[0.4, 3.4], [0.1, -1.2], [1.0, -6.9], [1.6, -10.4], [CHM.door ? CHM.door.x : 2.113, CHM.door ? CHM.door.z : -12.068]];
        g.toWell = [[0.5, 3.0], [-2.4, 1.8], [W.well.x + 0.4, W.well.z + 0.4]];
      } else if (mode === 'east' && D.EXT.eastMod) {
        var EF = D.EXT.eastMod, L = EF.LAYOUT || {};
        g.kind = 'east';
        g.bounds = (EF.COLLISION && EF.COLLISION.bounds) ? EF.COLLISION.bounds : bounds;
        g.path = (L.paths && L.paths[0] && L.paths[0].pts) || null;
        g.spur = (L.paths && L.paths[1] && L.paths[1].pts) || null;
        g.stream = EF.STREAM_PTS || null;
        g.bridge = L.bridge || null;
        g.camp = L.camp || null;
        g.tower = L.tower || null;
        g.arch = L.arch || null;
        g.gate = L.gate || null;
        g.portal = L.portal || null;
        g.tent = L.tent || null;
        g.trees = L.trees || null;
        g.circles = (EF.COLLISION && EF.COLLISION.circles) || null;
        g.zoneSplit = (EF.ZONES && EF.ZONES.pinehill && EF.ZONES.watchtower) ? [EF.ZONES.meadow.xMax, EF.ZONES.pinehill.xMax] : [46, 92];
      } else if (mode === 'road' && D.EXT.roadMod) {
        var RM = D.EXT.roadMod, fid = D.EXT.zoneId || 'sunset_road';
        var rxMax = fid === 'gate_hill_road' ? 164 : 171;
        var rpath = [], rriver = [];
        for (var rx = 3; rx <= rxMax; rx += 6) {
          rpath.push([rx, RM.pathZ ? RM.pathZ(fid, rx) : 1.5]);
          if (RM.riverCenterZ) rriver.push([rx, RM.riverCenterZ(fid, rx)]);
        }
        g.kind = 'road';
        g.path = rpath; g.river = rriver.length ? rriver : null;
        g.camps = (D.ROAD_SAFE[fid] && D.ROAD_SAFE[fid].camps) || [];
        var wpR = RM.WAYPOINTS_RESERVED && RM.WAYPOINTS_RESERVED[fid];
        g.waypoint = wpR ? { x: wpR.x, z: wpR.z } : null;
        g.gate = fid === 'gate_hill_road' ? { x: 166.4, z: 1.2 } : null;
      } else if (mode === 'inn') {
        g.kind = 'room';
        g.hatch = D.INN_HATCH ? { x: D.INN_HATCH.x, z: D.INN_HATCH.z } : null;
        g.exit = D.INN_EXIT ? { x: D.INN_EXIT.x, z: D.INN_EXIT.z } : null;
      } else if (mode === 'well') {
        g.kind = 'room';
        g.anchors = wellAnchors ? wellAnchors() : null;
      } else if (mode === 'dungeon') {
        g.kind = 'room';
        g.door = { x: 0, z: -11.4 };
      }
      return scn;
    }
    function paintMinimap(ctx, SZ) {
      if (!ctx) return;
      SZ = SZ || 192;
      var c = SZ / 2, u = SZ / 192, R = c - 5 * u;
      /* 배경 clearRect 는 HUD v3(paintMinimapBackdrop)가 담당 — 여기서 지우면 지형이 사라진다 */
      ctx.save();
      /* 2026-12-27 — 지형 배경은 HUD v3(paintMinimapBackdrop)가 먼저 불투명하게 깐다(X·+ 보조선 0).
       *  여기서는 실시간 마커만 또렷하게: 어두운 외곽 헤일로 + 밝은 채움 + 하이라이트로 대비를 올린다. */
      var indoor = A1.mode === 'indoor', chiefMode = A1.mode === 'chief', zmode = isNewZoneMode(A1.mode), cx, cy, sc;
      var zr = zmode ? zoneBoundsNow() : null;
      var rminX = chiefMode ? -4.0 : (zmode ? zr.minX : W.cabin.minX - 0.5), rmaxX = chiefMode ? 4.0 : (zmode ? zr.maxX : W.cabin.maxX + 0.9), rminZ = chiefMode ? -3.4 : (zmode ? zr.minZ : W.cabin.minZ - 0.5), rmaxZ = chiefMode ? 3.4 : (zmode ? zr.maxZ : W.cabin.maxZ + 0.5);
      if (indoor || chiefMode || zmode) {
        sc = (R * 1.95) / Math.max(rmaxX - rminX, rmaxZ - rminZ);   /* 1.72→1.95 — 지형 윤곽이 미니맵을 75% 이상 채워 읽힌다 */
        cx = (rminX + rmaxX) / 2; cy = (rminZ + rmaxZ) / 2;
      } else { cx = player.x; cy = player.z; sc = R / 17; }   /* 반경 17m 시야 */
      /* 2026-12-28 좌상단 HUD v2 — 지형(벽선·길·문·건물·오브젝트 윤곽)은 HUD 모듈이 그린다.
       *  좌표 변환(c·u·cx·cy·sc)과 실제 월드 지형 데이터(scene)를 넘겨 마커·플레이어 화살촉과 1:1 정합. */
      try {
        var hudMM = hudApi();
        if (hudMM && hudMM.drawMinimapTerrain) hudMM.drawMinimapTerrain(ctx, SZ, minimapTerrainScene(A1.mode || 'outdoor', c, u, cx, cy, sc, { minX: rminX, maxX: rmaxX, minZ: rminZ, maxZ: rmaxZ }));
      } catch (eMM) {}
      function X(x) { return c + (x - cx) * sc; }
      function Z(z) { return c + (z - cy) * sc; }
      function dot(x, y, r, fill, stroke) {
        /* 어두운 외곽 헤일로 → 채움 → 작은 상단 하이라이트 */
        ctx.beginPath(); ctx.arc(x, y, r + Math.max(1.2, 1.5 * u), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(8,6,4,.72)'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = fill; ctx.fill();
        ctx.lineWidth = Math.max(1.1, 1.2 * u); ctx.strokeStyle = stroke || '#120e09'; ctx.stroke();
        ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.32, Math.max(0.8, r * 0.34), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.fill();
      }
      function questMark(x, z) {
        /* 금빛 다이아 목표 마커 — 은은한 금광 헤일로 + 앤틱 골드 베벨 다이아 + 밝은 금핵 (확정 시안 1:1) */
        var qx = X(x), qz = Z(z), dx = qx - c, dy = qz - c, d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        var out = d > R - 12 * u;
        if (out) { var k = (R - 9 * u) / d; qx = c + dx * k; qz = c + dy * k; }
        var s = (out ? 7.8 : 7.2) * u;
        ctx.save(); ctx.translate(qx, qz);
        var halo = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 3.1);
        halo.addColorStop(0, 'rgba(255,210,110,.40)'); halo.addColorStop(0.55, 'rgba(255,190,84,.15)'); halo.addColorStop(1, 'rgba(255,180,70,0)');
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, s * 3.1, 0, Math.PI * 2); ctx.fill();
        ctx.rotate(Math.PI / 4);
        var dg = ctx.createLinearGradient(-s, -s, s, s);
        dg.addColorStop(0, '#fff6d2'); dg.addColorStop(0.45, '#f4cc7c'); dg.addColorStop(1, '#b07a30');
        ctx.shadowColor = 'rgba(255,206,110,.9)'; ctx.shadowBlur = 7 * u;
        ctx.fillStyle = dg; ctx.strokeStyle = '#17100a'; ctx.lineWidth = 1.6 * u; ctx.lineJoin = 'miter';
        ctx.fillRect(-s, -s, s * 2, s * 2); ctx.strokeRect(-s, -s, s * 2, s * 2);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff1bd'; ctx.strokeStyle = 'rgba(64,40,14,.78)'; ctx.lineWidth = Math.max(0.8, 0.95 * u);
        ctx.fillRect(-s * 0.46, -s * 0.46, s * 0.92, s * 0.92); ctx.strokeRect(-s * 0.46, -s * 0.46, s * 0.92, s * 0.92);
        ctx.fillStyle = 'rgba(255,252,236,.95)';
        ctx.fillRect(-s * 0.17, -s * 0.17, s * 0.34, s * 0.34);
        ctx.restore();
      }

      if (indoor) {
        /* 벽·문·창·벽난로·침대·상자·식탁·러그 윤곽은 지형 오버레이(mmCabinPlan)가 그린다 — 여기서는 상호작용 마커만 */
        dot(X(W.cabin.chest.x), Z(W.cabin.chest.z), 5.8 * u, INDOOR_STATE.chestDone ? '#7c7264' : '#ffd97a', '#17120b');
        dot(X(W.cabin.door.x), Z(W.cabin.door.z), 5.2 * u, WORLD.INDOOR.doorOpen ? '#9ad08e' : '#e2b65a', '#17120b');
        if (!S.quest[0].done) questMark(W.cabin.chest.x, W.cabin.chest.z);
        else questMark(W.cabin.door.x, W.cabin.door.z);
      } else if (chiefMode) {
        /* 촌장집 벽·책상·책장·문 윤곽은 지형 오버레이(mmChiefPlan)가 그린다 — 여기서는 상호작용 마커만 */
        dot(X(0.62), Z(-2.60), 5.6 * u, CHIEF_STATE.letterDone ? '#9ad08e' : '#ffd97a', '#17120b');
        dot(X(4.0), Z(1.515), 5.2 * u, '#e2b65a', '#17120b');
        if (!CHIEF_STATE.letterDone) questMark(0.62, -2.60);
        else if (S.quest[1].done && (!S.quest[4].done || !S.quest[7].done || !S.quest[9].done)) questMark(0.62, -2.60);
      } else if (zmode) {
        zoneMinimap(ctx, X, Z, sc, u, dot, rminX, rmaxX, rminZ, rmaxZ);
      } else {
        /* 야외 — 길·광장·개울·건물·우물·성문 윤곽은 지형 오버레이(mmVillagePlan)가 그린다.
         *  여기서는 랜드마크·몬스터·퀘스트 마커만. */
        var cf = WORLD.campfirePos || { x: 0, z: 0 };
        dot(X(W.cabinExterior.x), Z(W.cabinExterior.z), 6.4 * u, '#e8b658', '#17120b');
        dot(X(W.forge.x), Z(W.forge.z), 6 * u, '#f08a3e', '#17120b');
        dot(X(cf.x), Z(cf.z), 5.4 * u, '#ffc35a', '#17120b');
        dot(X(W.well.x), Z(W.well.z), 4.8 * u, '#6aa6dc', '#17120b');
        var CHM = CFG.CHIEF_HOUSE || {};
        if (CHM.building) dot(X(CHM.building.x), Z(CHM.building.z), 6 * u, '#9ec996', '#17120b');
        var questMob = null, qd = 1e9;
        mobs.forEach(function (m) {
          if (m.state === 'dead' || !mobInActiveZone(m)) return;
          var gx = m.group.position.x, gz = m.group.position.z;
          var col = m.type === 'bandit' ? '#ff6a4f' : (m.type === 'slime' ? '#a9cbe8' : '#e86352');
          dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
          var wantBeast = S.q4Accepted && S.quest[3] && !S.quest[3].done && (m.enemyType === 'field_mouse' || m.enemyType === 'ash_slime' || m.enemyType === 'young_wolf' || m.type === 'dog' || m.type === 'slime');
          var wantGoblin = S.q6Accepted && S.quest[5] && !S.quest[5].done && m.enemyType === 'goblin';
          if (wantBeast || wantGoblin) {
            var dd = dist(gx, gz, player.x, player.z);
            if (dd < qd) { qd = dd; questMob = m; }
          }
        });
        var PLM = CFG.PILLAR || { x: 0, z: 0.5 };
        if (!S.quest[0].done) questMark(W.cabinExterior.doorX, W.cabinExterior.doorZ);
        else if (!S.quest[1].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
        else if (pillarActive()) questMark(PLM.x, PLM.z);
        else if (!S.quest[3].done) {
          if (S.q4Accepted && questMob) {
            var mgx = questMob.group.position.x, mgz = questMob.group.position.z;
            ctx.strokeStyle = 'rgba(255,230,170,.95)'; ctx.lineWidth = Math.max(1.6, 1.8 * u);
            ctx.beginPath(); ctx.arc(X(mgx), Z(mgz), 11 * u, 0, Math.PI * 2); ctx.stroke();
            questMark(mgx, mgz);
          } else if (S.q4Accepted) questMark(26, 0);
          else if (CHM.door) questMark(CHM.door.x, CHM.door.z);
        } else if (!S.quest[4].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
        else if (!S.quest[5].done) {
          if (S.q6Accepted && questMob) { questMark(questMob.group.position.x, questMob.group.position.z); }
          else if (!S.q6Accepted) questMark(W.forge.x, W.forge.z);
          else questMark(69, 1.0);
        } else if (!S.quest[6].done) questMark(W.forge.x, W.forge.z);
        else if (!S.quest[7].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
        else if (!S.quest[8].done) questMark(19.5, 2.6);
        else if (!S.quest[9].done && CHM.door) questMark(CHM.door.x, CHM.door.z);
        if (pillarActive()) dot(X(PLM.x), Z(PLM.z), 6.2 * u, '#ffe9ad', '#17120b');
      }
      /* #58 발견한 숨은 비밀상자 · #18 동행 강아지 마커 */
      var dkmm = dogKit(); if (dkmm && dkmm.paintMinimap) { try { dkmm.paintMinimap(ctx, X, Z, sc, u, dot, A1.mode, D.EXT.zoneId); } catch (e) {} }
      /* #71+v2 플레이어 — 금빛 화살촉(앤틱 골드 그라데이션 + 은은한 금광 + 어두운 외곽선) + 작은 중심 점 */
      var ppx = Math.max(9 * u, Math.min(SZ - 9 * u, X(player.x)));
      var ppz = Math.max(9 * u, Math.min(SZ - 9 * u, Z(player.z)));
      ctx.save();
      ctx.translate(ppx, ppz); ctx.rotate(Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)));
      ctx.shadowColor = 'rgba(255,206,108,.90)'; ctx.shadowBlur = 7 * u;
      ctx.beginPath(); ctx.moveTo(18 * u, 0); ctx.lineTo(4.8 * u, -7.6 * u); ctx.lineTo(8.0 * u, 0); ctx.lineTo(4.8 * u, 7.6 * u); ctx.closePath();
      var arrowGrad = ctx.createLinearGradient(-7 * u, 0, 18 * u, 0);
      arrowGrad.addColorStop(0, '#b9873f'); arrowGrad.addColorStop(0.42, '#f0c877'); arrowGrad.addColorStop(0.8, '#ffe9b0'); arrowGrad.addColorStop(1, '#fff8dc');
      ctx.fillStyle = arrowGrad; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1.2, 1.5 * u); ctx.strokeStyle = 'rgba(24,15,7,.95)'; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(15 * u, 0); ctx.lineTo(6.4 * u, -3.6 * u);
      ctx.lineWidth = Math.max(0.7, 0.9 * u); ctx.strokeStyle = 'rgba(255,250,230,.75)'; ctx.stroke();
      ctx.restore();
      dot(ppx, ppz, 3.2 * u, '#ffe9b0', '#2a1c0c');
      ctx.restore();
    }
    function mapPinKeyNow() {
      if (A1.mode === 'indoor') return 'cabin';
      if (A1.mode === 'chief') return 'chief';
      if (A1.mode === 'inn') return 'inn';
      if (A1.mode === 'well') return 'well';
      if (A1.mode === 'east' || A1.mode === 'road') return 'east';
      if (A1.mode === 'dungeon') return 'dungeon';
      if (S.zone === 'homestead' || S.zone === 'cabin') return 'cabin';
      return 'village';
    }
    function drawMinimap() {
      var h = hudApi(); if (!h) return;
      if (h.setMinimapMode) h.setMinimapMode(A1.mode || 'outdoor');   /* 지형 배경 모드(야외≠실내≠던전) 동기화 */
      if (h.setMapCurrent) h.setMapCurrent(mapPinKeyNow(), S.zoneName || null);   /* #71 전체 지도 현재 위치 핀 */
      h.drawMinimap();
    }
    A1.drawMinimap = drawMinimap;

    /* ── 새 존 미니맵 — 존 경계 윤곽 + 주요 닻 + 활성 몬스터 ── */
    function zoneMinimap(ctx, X, Z, sc, u, dot, rminX, rmaxX, rminZ, rmaxZ) {
      /* 방 경계 벽·문 윤곽은 지형 오버레이(paintMinimapTerrain · mmRoomPlan)가 그린다 — 여기서는 실시간 마커만 */
      if (A1.mode === 'inn') {
        dot(X(D.INN_HATCH.x), Z(D.INN_HATCH.z), 5.4 * u, '#ffb765', '#17120b');
        dot(X(D.INN_EXIT.x), Z(D.INN_EXIT.z), 5.0 * u, '#c9a44c', '#17120b');
      } else if (A1.mode === 'well') {
        var A = wellAnchors();
        if (A) {
          dot(X(A.ladder.x), Z(A.ladder.z), 5.0 * u, '#9fd4ea', '#17120b');
          dot(X(A.innStairs.x), Z(A.innStairs.z), 5.0 * u, '#ffb765', '#17120b');
          dot(X(A.chest.x), Z(A.chest.z), 5.0 * u, D.EXT.well.chestOpened ? '#6b6152' : '#f2dca6', '#17120b');
          if (!D.EXT.well.noteTaken) dot(X(A.note.x), Z(A.note.z), 4.4 * u, '#e8d8a0', '#17120b');
          dot(X(A.ironDoor.x), Z(A.ironDoor.z), 5.2 * u, '#7fb6ff', '#17120b');
        }
      } else if (A1.mode === 'east') {
        /* 길·개울·나무다리·나무·망루 폐허 윤곽은 지형 오버레이(mmEastPlan)가 그린다 — 여기서는 실시간 마커만 */
        for (var i = 0; i < D.EAST_CAVES.length; i++) dot(X(D.EAST_CAVES[i].x), Z(D.EAST_CAVES[i].z), 5.2 * u, '#7b6bd0', '#17120b');
        mobs.forEach(function (m) {
          if (m.state === 'dead' || !mobInActiveZone(m)) return;
          var gx = m.group.position.x, gz = m.group.position.z;
          var col = m.type === 'bandit' ? '#e0533c' : (m.type === 'slime' ? '#9ab8d0' : '#d25548');
          dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
        });
      } else if (A1.mode === 'road') {
        /* 2026-12-28 — 노을 가도 · 성문 언덕길: 길·강줄기·야영지·성문 윤곽은 지형 오버레이(mmRoadPlan)가 그린다 — 여기서는 마커만 */
        var RF = D.EXT.roadMod, rfid = D.EXT.zoneId || 'sunset_road';
        if (RF) {
          var wp = RF.WAYPOINTS_RESERVED[rfid]; if (wp) dot(X(wp.x), Z(wp.z), 5.4 * u, '#6fb8ff', '#17120b');
          if (rfid === 'gate_hill_road') dot(X(166.6), Z(1.2), 6.4 * u, '#d9b063', '#17120b');
        }
        mobs.forEach(function (m) {
          if (m.state === 'dead' || !mobInActiveZone(m)) return;
          var gx = m.group.position.x, gz = m.group.position.z;
          var col = m.type === 'bandit' ? '#e0533c' : '#d25548';
          dot(X(gx), Z(gz), (m.type === 'bandit' ? 6 : 5) * u, col, '#17120b');
        });
      } else if (A1.mode === 'dungeon') {
        if (D.EXT.zoneId === 'dungeon_crypt') dot(X(0), Z(-11.4), 5.2 * u, '#7fb6ff', '#17120b');
      }
    }

    /* ── 0.12초 스로틀 — 원본 루프의 `if (rafT - mmLastT > 0.12) { mmLastT = rafT; drawMinimap(); }` 와 동일 ── */
    function throttle(rafT) {
      if (rafT - mmLastT > 0.12) { mmLastT = rafT; return true; }
      return false;
    }
    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return { paintMinimap: paintMinimap, drawMinimap: drawMinimap, minimapTerrainScene: minimapTerrainScene,
             mapPinKeyNow: mapPinKeyNow, throttle: throttle };
  }

  window.Act1MinimapDraw = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, create: create };
})();
