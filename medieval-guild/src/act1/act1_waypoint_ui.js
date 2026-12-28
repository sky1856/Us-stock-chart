/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — 「이동 포탈(웨이포인트)」 UI  (#65 · 2026-12-28)
 * act1_waypoint_ui.js  (DOM 전용 · 의존성 0 · 100% 한글)
 * ─────────────────────────────────────────────────────────────────────────────
 * · 박지훈 님 승인 시안: downloads/waypoint-portal-ui-mockup.png
 *     다크 에스프레소 패널 + 앤틱 골드 테두리 + 꼭대기 푸른 룬 아치 문장
 *     제목 「이동 포탈」 + 4거점 경로선(다이아몬드 4개) + 거점 목록 + [닫기]
 * · 규칙(12/28 확정):
 *     - 처음 밟으면 푸른빛으로 깨어나고, 1막 시점엔 연결된 타 지역이 아직 없으므로
 *       목록에는 「현재 위치」 한 줄 + 「미발견」 잠금 줄만 — 군더더기 문구 없이 깔끔하게.
 *     - 발걸음으로 밟아 발견한 거점(동쪽 망루 등)은 [이동] 버튼이 열린다.
 *     - 「아직 연결된 포탈이 없습니다」 같은 안내 문구는 넣지 않는다.
 * · 사용:
 *     const ui = createWaypointUI({ onTravel(id), onClose() });
 *     ui.open({ current: 'village', discovered: { village: true, watchtower: false } });
 *     ui.close(); ui.isOpen(); ui.state();
 * ========================================================================== */
export const MODULE_ID = 'act1_waypoint_ui';
export const MODULE_VERSION = '1.1.0';

/** 4대 거점 — 순서 고정(시안과 동일: 고향 마을 → 동쪽 망루 → 아덴 외성 → 아덴 내성) */
export const WAYPOINT_DEFS = Object.freeze([
  Object.freeze({ id: 'village', name: '작은 고향 마을', zone: 'village', short: '고향 마을' }),
  Object.freeze({ id: 'watchtower', name: '동쪽 망루', zone: 'east_field', short: '동쪽 망루' }),
  /* 2026-12-28 — 아덴 외성 거점: ② 성문 언덕길 성문 경비병 대화로 열리면 [이동] → 2막 페이지 */
  Object.freeze({ id: 'arden_outer', name: '아덴 외성 대도시', zone: null, short: '아덴 외성', page: 'act2_arden.html', url: './act2_arden.html', road: 'gate_hill_road' }),
  Object.freeze({ id: 'arden_inner', name: '아덴 내성 (성채)', zone: null, short: '아덴 내성' })
]);

/** PR #901 예약 이동 포탈 좌표 정합(2026-12-28) — act1_world_router.ROAD_WAYPOINT_RESERVED ·
 *  act1_arden_road_darkengine.WAYPOINTS_RESERVED 와 1:1 (고대 순례 표식 36.0/−3.596 · 성문 경비초소 등불 표식 148.0/−6.13).
 *  길(노을 가도·성문 언덕길)의 이동 포탈 자리 — 아직 실포탈은 아니고 좌표 계약만 유지한다. */
export const ROAD_WAYPOINT_RESERVED = Object.freeze({
  sunset_road: Object.freeze({ id: 'sunset_road_waypoint', x: 36.0, z: -3.596, side: 'road-north-side', reserved: true }),
  gate_hill_road: Object.freeze({ id: 'gate_hill_road_waypoint', x: 148.0, z: -6.13, side: 'road-north-side', reserved: true })
});

const LOCK_SVG = '<svg class="a1-wp-lockico" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.2" y="7" width="9.6" height="7.2" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.4 7V5.3a2.6 2.6 0 0 1 5.2 0V7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="10.5" r="1.1" fill="currentColor"/></svg>';

export function createWaypointUI(opts = {}) {
  const onTravel = typeof opts.onTravel === 'function' ? opts.onTravel : function () {};
  const onCloseCb = typeof opts.onClose === 'function' ? opts.onClose : function () {};
  const onOpenCb = typeof opts.onOpen === 'function' ? opts.onOpen : function () {};

  const root = (typeof document !== 'undefined') ? document.getElementById('a1WaypointUI') : null;
  const listEl = (typeof document !== 'undefined') ? document.getElementById('wpList') : null;
  const routeEl = (typeof document !== 'undefined') ? document.getElementById('wpRoute') : null;
  const closeX = (typeof document !== 'undefined') ? document.getElementById('wpCloseX') : null;
  const closeBtn = (typeof document !== 'undefined') ? document.getElementById('wpClose') : null;

  const st = { open: false, current: null, discovered: {}, list: [], opens: 0, closes: 0, travels: 0, lastTravel: null, mounted: !!root };

  function isOpen() { return st.open; }
  function isDiscovered(id) { return !!(st.discovered && st.discovered[id]); }

  function rowState(def) {
    if (def.id === st.current) return 'current';
    if (isDiscovered(def.id)) return 'go';
    return 'locked';
  }

  function renderRoute() {
    if (!routeEl) return;
    let html = '';
    for (let i = 0; i < WAYPOINT_DEFS.length; i++) {
      const def = WAYPOINT_DEFS[i];
      const rs = rowState(def);
      const on = rs !== 'locked';
      const cur = rs === 'current';
      if (i > 0) html += '<span class="a1-wp-link' + (on ? ' is-on' : '') + '" aria-hidden="true"></span>';
      html += '<span class="a1-wp-node' + (on ? ' is-on' : ' is-off') + (cur ? ' is-cur' : '') + '" data-node="' + def.id + '" title="' + def.name + '"><i></i></span>';
    }
    routeEl.innerHTML = html;
  }

  function renderList() {
    if (!listEl) return;
    let html = '';
    for (let i = 0; i < WAYPOINT_DEFS.length; i++) {
      const def = WAYPOINT_DEFS[i];
      const rs = rowState(def);
      if (rs === 'current') {
        html += '<li class="a1-wp-row is-current" data-wp="' + def.id + '" data-state="current" role="listitem">' +
          '<span class="a1-wp-orb" aria-hidden="true"></span>' +
          '<b class="a1-wp-name">' + def.name + '</b>' +
          '<span class="a1-wp-badge">현재 위치</span></li>';
      } else if (rs === 'go') {
        html += '<li class="a1-wp-row is-go" data-wp="' + def.id + '" data-state="go" role="listitem">' +
          '<span class="a1-wp-orb" aria-hidden="true"></span>' +
          '<b class="a1-wp-name">' + def.name + '</b>' +
          '<button type="button" class="a1-wp-go" data-wp-go="' + def.id + '" aria-label="' + def.name + ' 으로 이동">이동</button></li>';
      } else {
        html += '<li class="a1-wp-row is-locked" data-wp="' + def.id + '" data-state="locked" role="listitem" aria-disabled="true">' +
          '<span class="a1-wp-lock" aria-hidden="true">' + LOCK_SVG + '</span>' +
          '<b class="a1-wp-name">' + def.name + '</b>' +
          '<span class="a1-wp-miss">미발견</span></li>';
      }
    }
    listEl.innerHTML = html;
  }

  function snapshot() {
    const rows = [];
    for (let i = 0; i < WAYPOINT_DEFS.length; i++) {
      const def = WAYPOINT_DEFS[i];
      const rs = rowState(def);
      rows.push({ id: def.id, name: def.name, state: rs, discovered: isDiscovered(def.id), current: def.id === st.current, page: def.page || null });
    }
    return {
      open: st.open, current: st.current, discovered: Object.assign({}, st.discovered), rows: rows,
      opens: st.opens, closes: st.closes, travels: st.travels, lastTravel: st.lastTravel, mounted: st.mounted
    };
  }

  function open(stateArg) {
    if (!root) return false;
    const s = stateArg || {};
    st.current = s.current || null;
    st.discovered = Object.assign({}, s.discovered || {});
    renderRoute();
    renderList();
    root.classList.remove('a1-hidden');
    root.setAttribute('aria-hidden', 'false');
    st.open = true; st.opens++;
    onOpenCb(snapshot());
    return true;
  }

  function close() {
    if (!root) return false;
    if (!st.open) return false;
    root.classList.add('a1-hidden');
    root.setAttribute('aria-hidden', 'true');
    st.open = false; st.closes++;
    onCloseCb(snapshot());
    return true;
  }

  if (listEl) {
    listEl.addEventListener('click', function (e) {
      const t = e.target && e.target.closest ? e.target.closest('[data-wp-go]') : null;
      if (!t) return;
      const id = t.getAttribute('data-wp-go');
      if (!id || !isDiscovered(id) || id === st.current) return;
      st.travels++; st.lastTravel = { id: id, at: Date.now() };
      onTravel(id);
    });
  }
  if (closeX) closeX.addEventListener('click', function () { close(); });
  if (closeBtn) closeBtn.addEventListener('click', function () { close(); });
  if (root) {
    root.addEventListener('click', function (e) { if (e.target === root) close(); });
  }

  return { open, close, isOpen, state: snapshot, defs: WAYPOINT_DEFS, rowState };
}

export default createWaypointUI;
