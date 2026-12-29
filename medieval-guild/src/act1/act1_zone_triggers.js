/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_zone_triggers.js   (#86 act1_combat.js 안전 분리 2차)
 *  · 문·입구 통과 트리거 — maybeVillageEdgeTrigger(마을 동쪽 문 복도 끝 → 동쪽 사냥터 직통)
 *                            maybeZoneTrigger(동쪽 사냥터 ↔ 노을 가도 ↔ 성문 언덕길 경계 · 아덴 외성 성문 경비병 안내)
 *  · 현재 구역 표시 — zoneZoneLabel(가도·사냥터 구역 이름·설명 갱신 · setZone) · applyEastAtmosphere(구역 프리셋 연출)
 *
 *  · classic script — act1_combat.js 보다 먼저 로드. window.Act1ZoneTriggers 로 노출.
 *  · act1_combat.js 가 create(D) 로 의존성(값·함수 레퍼런스)을 주입 — 후초기화 기준표·쓰기 0.
 *  · 기능·수치·UI·문구·타이밍 변경 0 (원문 코드 순수 이동 · #86 2차).
 * ========================================================================== */
(function () {
  'use strict';
  if (window.Act1ZoneTriggers) return;

  var MODULE_ID = 'act1_zone_triggers', MODULE_VERSION = '1.0.0';

  /* D — act1_combat.js 가 create(D) 로 주입하는 의존성 묶음.
   *   · 값/함수: 해당 시점에 이미 준비된 객체·함수 선언(호이스팅) 참조
   *   · getter: act1_combat.js 실행 후반에 초기화되는 기준표(EXT·WPS 등) — 항상 최신 값 조회
   *   · setter: 원본 클로저 변수에 대한 쓰기(TOUCH_UI · zoneTimer)를 원본 스코프로 되돌림 */
  function create(D) {
    /* ── 의존성 로컬 바인딩 (원본 act1_combat.js IIFE 클로저 변수와 1:1 동일 참조) ── */
    var A1 = D.A1, EAST_GATE = D.EAST_GATE, EXT = D.EXT, icoSvg = D.icoSvg, nowMs = D.nowMs, player = D.player, setZone = D.setZone, toast = D.toast,
        zoneTravel = D.zoneTravel;

    /* ────────── 이하: act1_combat.js 에서 이동한 원문 (기능·수치·문구·타이밍 변경 0) ────────── */
    /* ── 문·입구 통과 트리거 ── */
    function maybeVillageEdgeTrigger() {
      /* 마을 동쪽 문 복도 끝(u>2.35, |v|<2.4) → 동쪽 사냥터 직통 */
      if (A1.mode !== 'outdoor' || EXT.travel.busy) return;
      var g = EAST_GATE, dx = player.x - g.x, dz = player.z - g.z;
      var u = dx * g.dirX + dz * g.dirZ, v = -dx * g.dirZ + dz * g.dirX;
      if (u > 2.35 && Math.abs(v) < 2.4) zoneTravel('east_field', 'fromVillage', { via: 'east_gate' });
    }
    function maybeZoneTrigger() {
      if (EXT.travel.busy) return;
      if (A1.mode === 'east') {
        /* 서쪽 문 안쪽(EF gate x 1.6) → 마을 복귀 */
        if (player.x < 3.3 && Math.abs(player.z - 1.4) < 2.8) { zoneTravel('village', 'fromField', { via: 'west_gate' }); return; }
        /* 2026-12-28 — 동필 망루 너머: 사냥터 동쪽 경계(x>131.2) → ① 노을 가도 */
        if (player.x > 131.2 && Math.abs(player.z - 1.5) < 4.6) zoneTravel('sunset_road', 'fromWatchtower', { via: 'east_road' });
        return;
      }
      if (A1.mode === 'road') {
        var fid = EXT.zoneId || 'sunset_road';
        var pc = (EXT.roadMod && EXT.roadMod.pathZ) ? EXT.roadMod.pathZ(fid, player.x) : player.z;
        if (fid === 'sunset_road') {
          if (player.x < 4.0 && Math.abs(player.z - pc) < 4.2) { zoneTravel('east_field', 'fromSunsetRoad', { via: 'west_gate' }); return; }
          if (player.x > 169.6 && Math.abs(player.z - pc) < 4.2) { zoneTravel('gate_hill_road', 'fromSunsetRoad', { via: 'east_road' }); return; }
        } else if (fid === 'gate_hill_road') {
          if (player.x < 4.0 && Math.abs(player.z - pc) < 4.2) { zoneTravel('sunset_road', 'fromGateHill', { via: 'west_gate' }); return; }
          /* 아덴 외성 성문 — 경비병 통제 (2막 arden_outer 예약) */
          if (player.x > 161.0 && Math.abs(player.z - 1.2) < 5.0) {
            var nowT = nowMs();
            if (nowT - (EXT.road.gateNoticeAt || 0) > 6000) {
              EXT.road.gateNoticeAt = nowT;
              toast(icoSvg('lantern') + ' 아덴 외성 성문 — 경비병이 통행을 통제한다 · 성문 너머로 아덴 대도시가 펼쳐진다 · E — 경비병과 대화');
            }
          }
        }
      }
    }
    function zoneZoneLabel() {
      if (A1.mode === 'road' && EXT.roadMod) {
        var fid = EXT.zoneId || 'sunset_road';
        var rg = EXT.roadMod.getRegionAt(fid, player.x);
        if (rg && rg.id !== EXT.road.subZone) {
          EXT.road.subZone = rg.id;
          var rm = EXT.roadMod.FIELD_META[fid];
          if (rm) setZone('road:' + rg.id, rm.name + ' · ' + rg.name, rg.tagline || '');
        }
        return;
      }
      if (A1.mode !== 'east' || !EXT.eastMod) return;
      var z = EXT.eastMod.getZoneAt(player.x, player.z);
      if (z && z !== EXT.east.subZone) {
        EXT.east.subZone = z;
        var Z = EXT.eastMod.ZONES[z];
        if (Z) setZone('east:' + z, '동쪽 초보 사냥터 · ' + Z.name, Z.tagline || '');
        applyEastAtmosphere();
      }
    }
    function applyEastAtmosphere() {
      if (!EXT.east.ctl || !EXT.eastMod) return;
      var z = EXT.eastMod.getZoneAt(player.x, player.z) || 'meadow';
      try { EXT.east.ctl.setPreset(z, { instant: false }); } catch (e) {}
      EXT.east.preset = z;
    }

    /* ── 반환 API — act1_combat.js 가 같은 이름의 별칭으로 받아 원래 호출부를 그대로 유지 ── */
    return { maybeVillageEdgeTrigger: maybeVillageEdgeTrigger, maybeZoneTrigger: maybeZoneTrigger,
             zoneZoneLabel: zoneZoneLabel, applyEastAtmosphere: applyEastAtmosphere };
  }

  window.Act1ZoneTriggers = { MODULE_ID: MODULE_ID, MODULE_VERSION: MODULE_VERSION, create: create };
})();
