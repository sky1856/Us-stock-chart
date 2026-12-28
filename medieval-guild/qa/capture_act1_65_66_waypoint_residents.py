#!/usr/bin/env python3
"""1막 #65 이동 포탈(웨이포인트) UI · 개인 귀환 포탈 · #66 일반 주민 5명 검수 캡처 (2026-12-28).

  python3 qa/capture_act1_65_66_waypoint_residents.py                 (전체 — 단계별 자동 분할 실행)
  UP65_PHASE=A UP65_SIDE=desktop python3 qa/capture_act1_65_66_waypoint_residents.py   (한 단계만)

  · 헤드리스 SwiftShader 환경에서는 부팅 1회가 1~3분 걸리므로, 검수를 단계(PHASE)로 나누어
    프로세스를 새로 띄워 실행하고 결과는 /workspace/work/act1_65_66_probe.json 에 누적한다.
  · 단계: A(마을 고정 포탈 — 깨어남·UI·닫기·재열림·E) / B(던전 귀환 포탈 → 마을 사이드 도착 · 망루 포탈 · 왕복 이동)
          C(개인 귀환 포탈 마을·사냥터 · 일반 주민 5명) / M(모바일 844×390 — 이동 포탈 UI · 주민)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · #65 거점 고정 이동 포탈(푸른 룬 석조 아치) — 사이드 배치 · 겹침 0 · 잠든 돌 → 밟으면 푸른빛 깨어남
      「이동 포탈」 창: 제목·문장·4거점 경로선·「현재 위치」 1줄 + 「미발견」 잠금 줄 (군더더기 문구 0 · 영문 0)
      발견한 거점은 [이동] 원터치 왕복 · 닫기/X/Esc · 나갔다 다시 밟으면 재열림
  · 던전 보스 홀 복귀 포탈 → 마을 「사이드 이동 포탈」 앞 귀환 · 안내 「고향 마을」
  · #65 개인 귀환 포탈(보랏빛 소용돌이 · 별도 색·모양) — 광장 서쪽 빈자리(-9.8,0.3) 임시 생성 · 밟으면 복귀 + 자동 소멸 · 재방문
  · #66 일반 주민 5명 (기존 Batch 16·24 인간 NPC .glb 재활용 · AI 0) — 로컬 순회 + 말풍선 대사 · 겹침 0
  · 콘솔/페이지 오류 0 (전송 계층 net::ERR_* · AudioContext 는 기존 QA 관례대로 별도 기록)

산출(→ /workspace/downloads):
  act1-waypoint-portal-ui-live.png / -mobile.png     「이동 포탈」 창 (현재 위치 + 미발견)
  act1-waypoint-portal-village-live.png              마을 동쪽 사이드 — 푸른빛으로 깨어난 고정 포탈
  act1-waypoint-portal-watchtower-ui-live.png        망루 창 (현재 위치=동쪽 망루 · 작은 고향 마을 [이동])
  act1-personal-portal-plaza-live.png                광장 서쪽 빈자리 — 보랏빛 개인 귀환 포탈
  act1-village-residents-live.png / -mobile.png      일반 주민 5명 순회 + 말풍선 대사
"""
import argparse, json, os, re, sys, time
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H

DOWNLOADS = os.environ.get('UP65_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('UP65_PROBE', '/workspace/work/act1_65_66_probe.json')
MG = H.MG
ROOT = H.REPO

NET_FILTER = ('net::ERR_', 'AudioContext')

ALL_RESULTS = []


def save_probe(extra=None):
    try:
        prev = {}
        if os.path.exists(PROBE_JSON):
            prev = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
        _seen = {}
        for _r in ALL_RESULTS:
            _seen[_r['name']] = _r
        ALL_RESULTS[:] = list(_seen.values())
        prev['results'] = ALL_RESULTS
        prev['fails'] = ['%s — %s' % (r['name'], r['detail']) for r in ALL_RESULTS if not r['ok']]
        prev['pass'] = len(prev['fails']) == 0
        if extra:
            prev.update(extra)
        json.dump(prev, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass


def add(name, ok, detail=''):
    rec = {'name': name, 'ok': bool(ok), 'detail': str(detail)[:1500]}
    for i, r in enumerate(ALL_RESULTS):
        if r['name'] == name:
            ALL_RESULTS[i] = rec
            break
    else:
        ALL_RESULTS.append(rec)
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)
    save_probe()


def close_quiet(br):
    for o in (br,):
        try:
            if o is not None:
                o.close()
        except Exception:
            pass


def shot(pg, name, timeout=120000):
    p = os.path.join(DOWNLOADS, name)
    pg.screenshot(path=p, timeout=timeout)
    return p


def static_checks():
    wpd = os.path.join(MG, 'src', 'act1', 'act1_waypoint_darkengine.js')
    wpu = os.path.join(MG, 'src', 'act1', 'act1_waypoint_ui.js')
    add('static-modules-exist', os.path.exists(wpd) and os.path.exists(wpu), 'act1_waypoint_darkengine.js · act1_waypoint_ui.js')
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    add('static-cache-busters-and-ui-dom',
        all(s in html for s in ['act1_combat.js?v=20', 'act1_world.js?v=9', 'id="a1WaypointUI"', 'id="wpList"', 'id="wpRoute"', 'id="wpClose"', 'id="wpCloseX"', 'id="a1WaypointTag"', 'a1-wp-frame']),
        'combat v20 · world v9 · #a1WaypointUI/#wpList/#wpRoute/#wpClose · #a1WaypointTag')
    world = open(os.path.join(MG, 'src', 'act1', 'act1_world.js'), encoding='utf-8').read()
    home = open(os.path.join(MG, 'src', 'act1', 'act1_hometown_darkengine.js'), encoding='utf-8').read()
    combat = open(os.path.join(MG, 'src', 'act1', 'act1_combat.js'), encoding='utf-8').read()
    router = open(os.path.join(MG, 'src', 'act1', 'act1_world_router.js'), encoding='utf-8').read()
    add('static-import-versions', 'act1_hometown_darkengine.js?v=3' in world and 'act1_world_router.js?v=3' in combat, 'hometown v3 · router v3')
    glbs = ['assets/models/batch16/b16-npc-alchemist-sf3d.glb', 'assets/models/batch16/b16-npc-chapel-nun-sf3d.glb',
            'assets/models/batch24/b24-arden-scholar-sf3d.glb', 'assets/models/batch24/b24-arden-crossbow-guard-sf3d.glb',
            'assets/models/batch16/b16-npc-port-captain-sf3d.glb']
    miss = [g for g in glbs if not os.path.exists(os.path.join(MG, g))]
    add('static-resident-glbs-existing-5', not miss and all(g in home for g in glbs), 'glbs=%d missing=%s (Batch 16·24 기존 인간 NPC 재사용 — 새 생성 0)' % (len(glbs), miss[:3]))
    i0 = home.index('function updateVillageResidents') if 'function updateVillageResidents' in home else -1
    blk = home[i0:i0 + 9000] if i0 >= 0 else ''
    net_hits = re.findall(r'(?:fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|gemini|https?://)', blk, re.I)
    add('static-residents-local-no-api', i0 >= 0 and len(net_hits) == 0 and 'RESIDENTS' in home and 'bubbleText' in blk and 'route' in blk,
        'updateVillageResidents 블록 네트워크/AI 호출 0 hits=%s · 로컬 순회·대사 목록만' % (net_hits[:3],))
    add('static-router-spawns', all(s in router for s in ['waypoint: { x: 7.42', 'personal_portal: { x: -7.80', 'waypoint: { x: 123.44']),
        'village.waypoint (7.42,-0.68) · village.personal_portal (-7.80,0.34) · east_field.waypoint (123.44,7.31)')
    add('static-dungeon-portal-to-village-waypoint',
        "zoneTravel('village', 'waypoint'" in combat and "dungeonPortal: '귀환 포탈로 나가기 — 고향 마을'" in combat,
        "leaveDungeonByPortal → zoneTravel('village','waypoint') · 안내 문구 '고향 마을'")
    add('static-personal-vs-fixed-separated',
        all(s in combat for s in ['PERSONAL_SPOT = { x: -9.8, z: 0.3', 'WAYPOINT_SPOTS', "tint: [0.98, 0.60, 1.36], lightColor: 0x9a6bff"]) and "act1_waypoint_darkengine.js?v=1" in combat,
        '개인 귀환 포탈 = 보랏빛 소용돌이(-9.8,0.3) · 고정 이동 포탈 = 푸른 룬 석조 아치(act1_waypoint_darkengine)')


WP_STATE_JS = r"""() => {
  const ui = document.getElementById('a1WaypointUI');
  const fr = document.getElementById('wpFrame');
  const R = fr.getBoundingClientRect();
  const rows = Array.from(document.querySelectorAll('#wpList .a1-wp-row')).map(e => {
    const b = e.getBoundingClientRect();
    return { id: e.getAttribute('data-wp'), state: e.getAttribute('data-state'), name: (e.querySelector('.a1-wp-name') || {}).textContent || '',
      badge: (e.querySelector('.a1-wp-badge') || {}).textContent || null,
      go: (e.querySelector('.a1-wp-go') || {}).textContent || null,
      miss: (e.querySelector('.a1-wp-miss') || {}).textContent || null,
      hasLock: !!e.querySelector('.a1-wp-lockico'),
      w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom) };
  });
  const nodes = Array.from(document.querySelectorAll('#wpRoute .a1-wp-node')).map(e => ({ id: e.getAttribute('data-node'), on: e.classList.contains('is-on'), cur: e.classList.contains('is-cur') }));
  const st = window.A1.waypointState();
  const dbg = window.A1.debugState();
  return {
    open: !ui.classList.contains('a1-hidden'), ariaHidden: ui.getAttribute('aria-hidden'),
    frame: [Math.round(R.left), Math.round(R.top), Math.round(R.right), Math.round(R.bottom)],
    vw: innerWidth, vh: innerHeight,
    inView: R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5,
    overflow: { sh: fr.scrollHeight, ch: fr.clientHeight, sw: fr.scrollWidth, cw: fr.clientWidth },
    title: (document.querySelector('.a1-wp-title') || {}).textContent || '',
    emblem: !!document.querySelector('.a1-wp-emblem svg'),
    innerText: ui.innerText,
    rows: rows, nodes: nodes,
    closeBtn: (document.getElementById('wpClose') || {}).textContent || '',
    state: st, loopLock: dbg.loopLock, mode: dbg.mode, interact: dbg.hud ? dbg.hud.interactTarget : null
  };
}"""


def latin_words(txt):
    return [w for w in re.findall(r'[A-Za-z]+', txt or '') if len(w) >= 2]


def dismiss_cinema(pg):
    """여신 강림 등 시네마 오버레이가 떠 루프가 잠기면 Skip 을 눌러 닫는다(헤드리스에서 영상 재생 실패로 오래 잠기는 것 방지)."""
    try:
        act = pg.evaluate("() => { const c = window.ACT1_HOOKS && window.ACT1_HOOKS.cinemaState ? window.ACT1_HOOKS.cinemaState() : null; return !!(c && c.active); }")
        if act:
            pg.evaluate("() => { const b = document.getElementById('a1FlashVideoSkip'); if (b) b.click(); }")
            pg.wait_for_timeout(400)
            return True
    except Exception:
        pass
    return False


def travel_to(pg, zone, spawn, timeout=120000):
    """라우터 준비 대기 후 zoneTravel — 실패하면 잠시 후 재시도 (부하로 라우터 로드가 늦을 때 대비)."""
    pg.wait_for_function("() => window.__A1EXT && window.__A1EXT.router && !window.__A1EXT.travel.busy", timeout=90000, polling=200)
    ok = False
    for _ in range(15):
        ok = pg.evaluate("([z, s]) => window.A1.zoneTravel(z, s, { via: 'qa' })", [zone, spawn])
        if ok:
            break
        pg.wait_for_timeout(500)
    return ok


def enter_village(pg, tag, wait_portal=True):
    pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} }")
    ok = travel_to(pg, 'village', 'default')
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT && window.__A1EXT.travel.busy === false", timeout=120000, polling=300)
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => { const v = window.Act1World.village; return v && v.ready === true && v.town && v.town.residentsState && v.town.residentsState().length === 5 && v.town.residentsState().every(r => r.status === 'glb'); }", timeout=90000, polling=400)
    if wait_portal:
        pg.wait_for_function("() => { const w = window.A1.waypointState(); return w.loaded === true && w.portals.village && w.portals.village.inScene === true; }", timeout=60000, polling=250)
    return ok


def geometry_checks_village(pg):
    js = r"""() => {
      const api = window.Act1World.village.api;
      const cfg = window.Act1Config;
      const town = window.Act1World.village.town;
      const wp = window.A1.waypointState().spots;
      const per = window.A1.portalState().spot;
      const npcs = (town.villageNpcs || []).map(n => ({ id: n.id, x: n.x, z: n.z }));
      const vwp = wp.village;
      const circles = api.COLLISION.circles.map(c => ({ id: c.id, d: +(Math.hypot(vwp.x - c.x, vwp.z - c.z) - c.r).toFixed(2) }));
      circles.sort((a, b) => a.d - b.d);
      const perCircles = api.COLLISION.circles.map(c => ({ id: c.id, d: +(Math.hypot(per.x - c.x, per.z - c.z) - c.r).toFixed(2) }));
      perCircles.sort((a, b) => a.d - b.d);
      const g = cfg.GODDESS;
      const dog = (town.layout && town.layout.dogWaypoints) || [];
      function segD(px, pz, ax, az, bx, bz) { const vx = bx - ax, vz = bz - az; const L = vx * vx + vz * vz || 1; let t = ((px - ax) * vx + (pz - az) * vz) / L; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + vx * t), pz - (az + vz * t)); }
      function dogD(x, z) { let m = 999; for (let i = 0; i < dog.length; i++) { const a = dog[i], b = dog[(i + 1) % dog.length]; m = Math.min(m, segD(x, z, a[0], a[1], b[0], b[1])); } return +m.toFixed(2); }
      function minNpc(x, z) { let m = 999; for (const n of npcs) m = Math.min(m, Math.hypot(x - n.x, z - n.z)); return +m.toFixed(2); }
      const out = {
        wp: { x: vwp.x, z: vwp.z, minCircle: circles[0], goddessD: +(Math.hypot(vwp.x - g.x, vwp.z - g.z) - 2.35).toFixed(2), minNpc: minNpc(vwp.x, vwp.z), dogD: dogD(vwp.x, vwp.z),
              campfireD: +(Math.hypot(vwp.x - 1.45, vwp.z - 0.75) - 1.0).toFixed(2), wellD: +(Math.hypot(vwp.x + 5.5, vwp.z - 0.8) - 1.35).toFixed(2) },
        per: { x: per.x, z: per.z, minCircle: perCircles[0], goddessD: +(Math.hypot(per.x - g.x, per.z - g.z) - 2.35).toFixed(2), minNpc: minNpc(per.x, per.z), dogD: dogD(per.x, per.z),
               campfireD: +(Math.hypot(per.x - 1.45, per.z - 0.75) - 1.0).toFixed(2), wellD: +(Math.hypot(per.x + 5.5, per.z - 0.8) - 1.35).toFixed(2) },
        wpToPer: +Math.hypot(vwp.x - per.x, vwp.z - per.z).toFixed(2),
        blockedWp: api.isBlocked(vwp.x, vwp.z, 0.35), blockedPer: api.isBlocked(per.x, per.z, 0.35),
        blockedWpArrive: api.isBlocked(vwp.arrive.x, vwp.arrive.z, 0.38), blockedPerArrive: api.isBlocked(per.arrive.x, per.arrive.z, 0.38),
        safeWp: !!api.isInVillageSafeZone(vwp.x, vwp.z, 0), safePer: !!api.isInVillageSafeZone(per.x, per.z, 0)
      };
      return out;
    }"""
    return pg.evaluate(js)


def residents_min_clearance(pg, seconds=22):
    js = r"""(seconds) => {
      const town = window.Act1World.village.town;
      const api = window.Act1World.village.api;
      const cfg = window.Act1Config;
      const spots = window.A1.waypointState().spots;
      const per = window.A1.portalState().spot;
      const npcs = (town.villageNpcs || []).map(n => ({ id: n.id, x: n.x, z: n.z }));
      const g = cfg.GODDESS;
      const circles = api.COLLISION.circles;
      function segD(px, pz, ax, az, bx, bz) { const vx = bx - ax, vz = bz - az; const L = vx * vx + vz * vz || 1; let t = ((px - ax) * vx + (pz - az) * vz) / L; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + vx * t), pz - (az + vz * t)); }
      const dog = (town.layout && town.layout.dogWaypoints) || [];
      const min = { circ: 999, circId: null, goddess: 999, npc: 999, dog: 999, wp: 999, per: 999, campfire: 999, well: 999 };
      const start = {}; const moved = {}; const bubbles = {}; const posNow = {};
      const r0 = town.residentsState();
      for (const r of r0) { start[r.id] = [r.x, r.z]; moved[r.id] = 0; bubbles[r.id] = r.bubbleCount; }
      const steps = Math.round(seconds);
      for (let s = 0; s < steps; s++) {
        town.simulate(1);
        const list = town.residentsState();
        for (const r of list) {
          posNow[r.id] = [r.x, r.z];
          moved[r.id] = Math.max(moved[r.id], Math.hypot(r.x - start[r.id][0], r.z - start[r.id][1]));
          bubbles[r.id] = Math.max(bubbles[r.id], r.bubbleCount);
          for (const c of circles) { const d = Math.hypot(r.x - c.x, r.z - c.z) - c.r; if (d < min.circ) { min.circ = +d.toFixed(2); min.circId = r.id + ':' + c.id; } }
          const dg = Math.hypot(r.x - g.x, r.z - g.z) - 2.35; if (dg < min.goddess) min.goddess = +dg.toFixed(2);
          for (const n of npcs) { const d = Math.hypot(r.x - n.x, r.z - n.z); if (d < min.npc) min.npc = +d.toFixed(2); }
          for (let i = 0; i < dog.length; i++) { const a = dog[i], b = dog[(i + 1) % dog.length]; const d = segD(r.x, r.z, a[0], a[1], b[0], b[1]); if (d < min.dog) min.dog = +d.toFixed(2); }
          const dw = Math.hypot(r.x - spots.village.x, r.z - spots.village.z); if (dw < min.wp) min.wp = +dw.toFixed(2);
          const dp = Math.hypot(r.x - per.x, r.z - per.z); if (dp < min.per) min.per = +dp.toFixed(2);
          const dc = Math.hypot(r.x - 1.45, r.z - 0.75) - 1.0; if (dc < min.campfire) min.campfire = +dc.toFixed(2);
          const dwl = Math.hypot(r.x + 5.5, r.z - 0.8) - 1.35; if (dwl < min.well) min.well = +dwl.toFixed(2);
        }
      }
      const fin = town.residentsState();
      return { min: min, moved: moved, bubbles: bubbles, start: start, now: posNow, final: fin.map(r => ({ id: r.id, name: r.name, x: r.x, z: r.z, wp: r.wp, moving: r.moving, bubbleVisible: r.bubbleVisible, bubbleText: r.bubbleText, bubbleCount: r.bubbleCount })) };
    }"""
    return pg.evaluate(js, seconds)


def open_page(pw, base, mobile, tag):
    br = pw.chromium.launch(executable_path=H.CHROME, args=H.ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=H.MOBILE_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=H.DESKTOP_UA)
    st = {'errs': [], 'net': []}
    pg = None
    last_err = None
    for _bi in range(3):
        try:
            pg = ctx.new_page()
            st = {'errs': [], 'net': []}
            def _c(m, _st=st):
                if m.type != 'error':
                    return
                txt = m.text[:240]
                if "GLTFLoader: Couldn't load texture blob" in txt:
                    return
                if any(f in txt for f in NET_FILTER):
                    _st['net'].append(txt)
                    return
                _st['errs'].append('console:' + txt)
            pg.on('pageerror', lambda e, _st=st: _st['errs'].append('pageerror:' + str(e)[:300]))
            pg.on('console', _c)
            pg.on('crash', lambda *a, _st=st: (print('[%s] PAGE CRASH event' % tag, flush=True), _st['errs'].append('page-crash')))
            H.boot(pg, base, tag)
            last_err = None
            break
        except Exception as _be:
            last_err = _be
            try:
                _diag = pg.evaluate("() => ({ booted: !!(window.A1 && window.A1.booted), err: window.A1 ? window.A1._bootError : null, ready: document.readyState, url: location.href.slice(-60), hasA1: !!window.A1, hasCfg: !!window.Act1Config, hasW: !!window.Act1World })")
            except Exception as _de:
                _diag = {'evalErr': str(_de)[:80]}
            print('[%s] boot retry %d: %s | diag=%s errs=%s' % (tag, _bi + 1, str(_be)[:120], _diag, st['errs'][:3]), flush=True)
            try:
                pg.close()
            except Exception:
                pass
    if last_err is not None:
        raise last_err
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(300)
    return br, ctx, pg, st


# ─────────────────────────────── PHASE A (desktop) — 마을 고정 포탈 ───────────────────────────────
def phase_A(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, False, tag + ':A')
    t0 = time.time()
    def stage(s): print('[%s A +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village')
        enter_village(pg, tag)
        w0 = pg.evaluate("() => window.A1.waypointState()")
        add('[%s] waypoint-module-loaded' % tag, w0['loaded'] is True and w0['uiReady'] is True, 'loaded=%s uiReady=%s err=%s uiErr=%s' % (w0['loaded'], w0['uiReady'], w0['error'], w0['uiError']))
        pv = w0['portals']['village']
        add('[%s] village-fixed-portal-placed-side' % tag,
            pv is not None and pv['inScene'] is True and abs(pv['position']['x'] - 9.4) < 0.01 and abs(pv['position']['z'] + 1.0) < 0.01,
            '마을 광장 동쪽 사이드 (9.4,-1.0) inScene=%s pos=%s' % (pv and pv['inScene'], pv and pv['position']))
        add('[%s] village-portal-starts-dormant' % tag,
            pv is not None and pv['phase'] == 'dormant' and pv['awake'] == 0 and pv['lightIntensity'] == 0 and w0['discovered'] == {'village': False, 'watchtower': False},
            '처음엔 꺼진 돌 — phase=%s awake=%s 빛=%s discovered=%s' % (pv and pv['phase'], pv and pv['awake'], pv and pv['lightIntensity'], w0['discovered']))

        geo = geometry_checks_village(pg)
        save_probe({'geometry': geo})
        add('[%s] waypoint-spot-no-overlap' % tag,
            geo['blockedWp'] is None and geo['blockedPer'] is None and geo['blockedWpArrive'] is None and geo['blockedPerArrive'] is None,
            '포탈/도착 자리 충돌체 겹침 0 — %s / %s / %s / %s' % (geo['blockedWp'], geo['blockedPer'], geo['blockedWpArrive'], geo['blockedPerArrive']))
        add('[%s] fixed-portal-clearances' % tag,
            geo['wp']['minCircle']['d'] >= 1.0 and geo['wp']['goddessD'] >= 1.2 and geo['wp']['minNpc'] >= 3.8 and geo['wp']['dogD'] >= 1.2 and geo['wp']['campfireD'] >= 3.0 and geo['wp']['wellD'] >= 2.0,
            '고정 포탈(9.4,-1.0) — 충돌체 %.2f(%s) · 여신 %.2f · NPC %.2f · 파수견 %.2f · 모닥불 %.2f · 우물 %.2f' % (geo['wp']['minCircle']['d'], geo['wp']['minCircle']['id'], geo['wp']['goddessD'], geo['wp']['minNpc'], geo['wp']['dogD'], geo['wp']['campfireD'], geo['wp']['wellD']))
        add('[%s] personal-portal-spot-clearances' % tag,
            geo['per']['minCircle']['d'] >= 1.0 and geo['per']['goddessD'] >= 1.2 and geo['per']['minNpc'] >= 3.8 and geo['per']['dogD'] >= 1.2 and geo['per']['campfireD'] >= 3.0 and geo['per']['wellD'] >= 1.0,
            '개인 포탈 자리(-9.8,0.3) — 충돌체 %.2f(%s) · 여신 %.2f · NPC %.2f · 파수견 %.2f · 모닥불 %.2f · 우물 %.2f' % (geo['per']['minCircle']['d'], geo['per']['minCircle']['id'], geo['per']['goddessD'], geo['per']['minNpc'], geo['per']['dogD'], geo['per']['campfireD'], geo['per']['wellD']))
        add('[%s] fixed-vs-personal-separated' % tag, geo['wpToPer'] >= 5.0 and geo['safeWp'] and geo['safePer'],
            '고정 ↔ 개인 포탈 거리 %.2fm · 둘 다 마을 안전지대 안 %s/%s' % (geo['wpToPer'], geo['safeWp'], geo['safePer']))

        stage('step on village waypoint → awaken')
        pg.evaluate("() => { window.A1.warp(9.4, -1.0); }")
        pg.wait_for_function("() => { const w = window.A1.waypointState(); return w.discovered.village === true && w.open === true; }", timeout=90000, polling=150)
        pg.wait_for_timeout(300)
        try:
            pg.wait_for_function("() => { const p = window.A1.waypointState().portals.village; return !!p && p.awake >= 0.99; }", timeout=25000, polling=150)
        except Exception:
            pass
        w1 = pg.evaluate("() => window.A1.waypointState()")
        ui1 = pg.evaluate(WP_STATE_JS)
        save_probe({'phaseA_ui': ui1})
        add('[%s] step-awakens-blue' % tag, w1['discovered']['village'] is True and w1['awakens'] == 1 and w1['portals']['village']['awake'] >= 0.99 and w1['portals']['village']['phase'] == 'awake' and w1['portals']['village']['lightIntensity'] > 0,
            '밟으면 푸른빛 깨어남 — discovered=%s awakens=%s awake=%s light=%s' % (w1['discovered'], w1['awakens'], w1['portals']['village']['awake'], w1['portals']['village']['lightIntensity']))
        add('[%s] waypoint-ui-opens' % tag, ui1['open'] is True and ui1['ariaHidden'] == 'false' and ui1['inView'] is True,
            'open=%s inView=%s frame=%s vw=%s vh=%s' % (ui1['open'], ui1['inView'], ui1['frame'], ui1['vw'], ui1['vh']))
        add('[%s] waypoint-ui-frame-no-overflow' % tag, ui1['overflow']['sh'] <= ui1['overflow']['ch'] + 2 and ui1['overflow']['sw'] <= ui1['overflow']['cw'] + 2,
            'overflow=%s' % (ui1['overflow'],))
        add('[%s] waypoint-ui-title-emblem-close' % tag, ui1['title'] == '이동 포탈' and ui1['emblem'] is True and ui1['closeBtn'] == '닫기',
            '제목 %r · 문장 %s · 닫기 %r' % (ui1['title'], ui1['emblem'], ui1['closeBtn']))
        rows = ui1['rows']
        add('[%s] waypoint-ui-4-rows-order' % tag, [r['id'] for r in rows] == ['village', 'watchtower', 'arden_outer', 'arden_inner'],
            '4거점 순서 %s' % ([r['id'] for r in rows],))
        add('[%s] row1-village-current' % tag, rows[0]['state'] == 'current' and rows[0]['name'] == '작은 고향 마을' and rows[0]['badge'] == '현재 위치' and rows[0]['go'] is None,
            '1행 = %s [%s] button=%s' % (rows[0]['name'], rows[0]['badge'], rows[0]['go']))
        add('[%s] rows2-4-undiscovered-locked' % tag, all(r['state'] == 'locked' and r['miss'] == '미발견' and r['hasLock'] and r['go'] is None for r in rows[1:]),
            '%s' % ([{k: r[k] for k in ('id', 'name', 'state', 'miss', 'hasLock', 'go')} for r in rows[1:]],))
        add('[%s] no-boilerplate-sentence' % tag, ('아직 연결된 포탈' not in ui1['innerText']) and ('연결된 포탈이 없' not in ui1['innerText']) and ('아직 연결된' not in ui1['innerText']),
            '「아직 연결된 포탈이 없습니다」 류 문구 0')
        lw = latin_words(ui1['innerText'])
        add('[%s] waypoint-ui-100pct-korean' % tag, len(lw) == 0, '영문 단어 %s' % (lw[:6],))
        add('[%s] route-line-nodes' % tag, [n['on'] for n in ui1['nodes']] == [True, False, False, False] and [n['cur'] for n in ui1['nodes']] == [True, False, False, False],
            '경로선 노드 on=%s cur=%s' % ([n['on'] for n in ui1['nodes']], [n['cur'] for n in ui1['nodes']]))
        add('[%s] loop-locked-while-open' % tag, ui1['loopLock'] == 'waypoint', 'loopLock=%s' % (ui1['loopLock'],))

        stage('capture waypoint UI')
        save_probe({'shot_waypoint_ui': shot(pg, 'act1-waypoint-portal-ui-live.png')})

        pg.evaluate("() => document.getElementById('wpClose').click()")
        pg.wait_for_timeout(350)
        closed = pg.evaluate(WP_STATE_JS)
        add('[%s] close-button-closes' % tag, closed['open'] is False and closed['ariaHidden'] == 'true', 'open=%s' % (closed['open'],))
        pg.evaluate("() => { window.A1.warp(0.0, 4.2); }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => { window.A1.warp(9.4, -1.0); }")
        pg.wait_for_function("() => window.A1.waypointState().open === true", timeout=60000, polling=120)
        w2 = pg.evaluate("() => window.A1.waypointState()")
        add('[%s] re-step-reopens-no-extra-awaken' % tag, w2['opens'] == 2 and w2['awakens'] == 1, 'opens=%s awakens=%s' % (w2['opens'], w2['awakens']))
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))")
        pg.wait_for_timeout(300)
        add('[%s] esc-closes' % tag, pg.evaluate("() => window.A1.waypointState().open") is False, 'Esc → 닫힘')

        stage('capture awakened village portal')
        pg.evaluate("() => { const p = window.A1.player; p.x = 4.8; p.z = 4.9; p.yaw = Math.atan2(9.4 - 4.8, -1.0 - 4.9); window.A1.setCamYaw(Math.atan2(4.8 - 9.4, 4.9 + 1.0)); window.A1.setCamDist(9.5); }")
        dismiss_cinema(pg)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { const town = window.Act1World.village.town; if (town && town.simulate) town.simulate(0.4); window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(300)
        save_probe({'shot_village_portal': shot(pg, 'act1-waypoint-portal-village-live.png')})

        stage('E interact = waypoint')
        pg.evaluate("() => { if (window.A1.waypointState().open) window.A1.waypointClose(); window.A1.warp(9.6, -2.6); }")   # 포탈 1.6m 앞 · 여신 성소 4m 밖(강림 컷신 미발동)
        pg.wait_for_timeout(400)
        dismiss_cinema(pg)
        try:
            pg.wait_for_function("() => window.A1.debugState().hud.interactTarget === 'waypoint'", timeout=20000, polling=150)
        except Exception:
            dismiss_cinema(pg)
            pg.wait_for_timeout(600)
        it2 = pg.evaluate("() => ({ target: window.A1.debugState().hud.interactTarget, label: window.A1.interactLabel, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim(), visible: !document.getElementById('a1Prompt').classList.contains('a1-hidden') })")
        add('[%s] interact-target-waypoint' % tag, it2['target'] == 'waypoint' and it2['label'] == '이동' and '고향 마을' in it2['prompt'],
            'target=%s label=%s prompt=%r' % (it2['target'], it2['label'], it2['prompt']))
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
        try:
            pg.wait_for_function("() => window.A1.waypointState().open === true", timeout=45000, polling=120)
            add('[%s] E-opens-waypoint-ui' % tag, True, 'E 키 → 이동 포탈 창 열림')
        except Exception:
            add('[%s] E-opens-waypoint-ui' % tag, False, 'E 키로 이동 포탈 창이 열리지 않음')
        pg.evaluate("() => { if (window.A1.waypointState().open) window.A1.waypointClose(); }")
    finally:
        _crashed_attempt = sys.exc_info()[0] is not None
        save_probe({'errors_A': st['errs'], 'net_A': st['net']})
        if not _crashed_attempt:
            add('[%s] console-errors-0 (A)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


# ─────────────────────────────── PHASE B (desktop) — 던전 귀환 포탈 · 망루 포탈 · 왕복 이동 ───────────────────────────────
def phase_B(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, False, tag + ':B')
    t0 = time.time()
    def stage(s): print('[%s B +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village + awaken village portal')
        enter_village(pg, tag)
        pg.evaluate("() => { window.A1.warp(9.4, -1.0); }")
        pg.wait_for_function("() => window.A1.waypointState().discovered.village === true && window.A1.waypointState().open === true", timeout=30000, polling=150)
        pg.evaluate("() => window.A1.waypointClose()")
        pg.wait_for_timeout(300)

        stage('dungeon return portal → village side waypoint front')
        travel_to(pg, 'dungeon_wolf', 'fromField')
        pg.wait_for_function("() => window.A1.debugState().mode === 'dungeon' && window.__A1EXT.travel.busy === false", timeout=120000, polling=350)
        pg.wait_for_timeout(500)
        dz = pg.evaluate("() => window.A1.dungeonState().portal")
        pg.evaluate("([x, z]) => { const p = window.A1.player; p.x = x; p.z = z; window.A1.S.hp = window.A1.S.maxHp; }", [dz.get('x', 0), dz.get('z', 0)])
        pg.wait_for_timeout(400)
        tgt = pg.evaluate("() => window.A1.debugState().hud.interactTarget")
        prompt = pg.evaluate("() => document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim()")
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT.travel.busy === false", timeout=120000, polling=350)
        pg.wait_for_timeout(400)
        after = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, lastLeave: window.A1.dungeonState().lastPortalLeave, travel: window.A1.zoneState().travel.last })")
        add('[%s] dungeon-portal-prompt-village' % tag, tgt == 'dungeonPortal' and '고향 마을' in prompt, 'target=%s prompt=%r' % (tgt, prompt))
        add('[%s] dungeon-portal-returns-to-village-waypoint-front' % tag,
            abs(after['pos']['x'] - 7.42) < 0.4 and abs(after['pos']['z'] + 0.68) < 0.4 and after['lastLeave'].get('to') == 'village' and after['travel'].get('to') == 'village',
            '도착 %s · lastPortalLeave=%s · travel.to=%s' % (after['pos'], after['lastLeave'].get('to'), after['travel'].get('to')))

    finally:
        _crashed_attempt = sys.exc_info()[0] is not None
        save_probe({'errors_B': st['errs'], 'net_B': st['net']})
        if not _crashed_attempt:
            add('[%s] console-errors-0 (B)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


# ─────────────────────────────── PHASE D (desktop) — 망루 고정 포탈 · 왕복 이동 ───────────────────────────────
def phase_D(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, False, tag + ':D')
    t0 = time.time()
    def stage(s2): print('[%s D +%.1fs] %s' % (tag, time.time() - t0, s2), flush=True)
    try:
        stage('enter village + awaken village portal')
        enter_village(pg, tag)
        pg.evaluate("() => { window.A1.warp(9.4, -1.0); }")
        pg.wait_for_function("() => window.A1.waypointState().discovered.village === true && window.A1.waypointState().open === true", timeout=90000, polling=150)
        pg.evaluate("() => window.A1.waypointClose()")
        pg.wait_for_timeout(300)
        stage('east field → watchtower waypoint (D)')
        travel_to(pg, 'east_field', 'fromVillage')
        pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.__A1EXT.travel.busy === false && window.__A1EXT.east && window.__A1EXT.east.ready === true", timeout=120000, polling=350)
        pg.wait_for_function("() => { const w = window.A1.waypointState(); return w.portals.watchtower && w.portals.watchtower.inScene === true; }", timeout=60000, polling=250)
        wt0 = pg.evaluate("() => window.A1.waypointState().portals.watchtower")
        add('[%s] watchtower-portal-placed-side' % tag,
            wt0 and wt0['inScene'] is True and abs(wt0['position']['x'] - 124.5) < 0.01 and abs(wt0['position']['z'] - 9.0) < 0.01 and wt0['phase'] == 'dormant',
            '망루 남동 사이드 (124.5,9.0) · phase=%s pos=%s' % (wt0 and wt0['phase'], wt0 and wt0['position']))
        pg.evaluate("() => { const p = window.A1.player; p.x = 124.5; p.z = 9.0; }")
        pg.wait_for_function("() => { const w = window.A1.waypointState(); return w.discovered.watchtower === true && w.open === true; }", timeout=90000, polling=150)
        pg.wait_for_timeout(300)
        try:
            pg.wait_for_function("() => { const p = window.A1.waypointState().portals.watchtower; return !!p && p.awake >= 0.99; }", timeout=25000, polling=150)
        except Exception:
            pass
        ui2 = pg.evaluate(WP_STATE_JS)
        save_probe({'phaseB_portal': pg.evaluate("() => window.A1.waypointState().portals.watchtower")})
        save_probe({'phaseB_ui_watchtower': ui2})
        rows2 = ui2['rows']
        add('[%s] watchtower-awakens-and-ui' % tag, ui2['open'] is True and ui2['inView'] is True and ui2['title'] == '이동 포탈',
            '망루 포탈 밟기 → 창 열림 open=%s inView=%s' % (ui2['open'], ui2['inView']))
        add('[%s] watchtower-ui-rows' % tag,
            rows2[0]['state'] == 'go' and rows2[0]['go'] == '이동' and rows2[1]['state'] == 'current' and rows2[1]['badge'] == '현재 위치' and rows2[1]['name'] == '동쪽 망루'
            and rows2[2]['state'] == 'locked' and rows2[2]['miss'] == '미발견' and rows2[3]['state'] == 'locked' and rows2[3]['miss'] == '미발견',
            '%s' % ([{k: r[k] for k in ('id', 'state', 'badge', 'go', 'miss')} for r in rows2],))
        add('[%s] watchtower-route-nodes-2-on' % tag, [n['on'] for n in ui2['nodes']] == [True, True, False, False], 'on=%s' % ([n['on'] for n in ui2['nodes']],))
        lw2 = latin_words(ui2['innerText'])
        add('[%s] watchtower-ui-100pct-korean' % tag, len(lw2) == 0, '영문 %s' % (lw2[:6],))
        save_probe({'shot_watchtower_ui': shot(pg, 'act1-waypoint-portal-watchtower-ui-live.png')})
        pg.evaluate("() => document.querySelector('[data-wp-go=\"village\"]').click()")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT.travel.busy === false", timeout=120000, polling=350)
        pg.wait_for_timeout(400)
        backv = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, travels: window.A1.waypointState().travels, open: window.A1.waypointState().open, last: window.A1.waypointState().lastTravel })")
        add('[%s] travel-watchtower→village' % tag,
            abs(backv['pos']['x'] - 7.42) < 0.4 and abs(backv['pos']['z'] + 0.68) < 0.4 and backv['travels'] == 1 and backv['open'] is False,
            '[이동] → 마을 이동 포탈 앞(7.42,-0.68) 도착 %s travels=%s' % (backv['pos'], backv['travels']))
        pg.evaluate("() => window.A1.warp(9.4, -1.0)")
        pg.wait_for_function("() => window.A1.waypointState().open === true", timeout=60000, polling=120)
        pg.wait_for_timeout(300)
        pg.evaluate("() => document.querySelector('[data-wp-go=\"watchtower\"]').click()")
        pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.__A1EXT.travel.busy === false", timeout=120000, polling=350)
        pg.wait_for_timeout(400)
        backe = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, travels: window.A1.waypointState().travels, open: window.A1.waypointState().open })")
        add('[%s] travel-village→watchtower' % tag,
            abs(backe['pos']['x'] - 123.44) < 0.4 and abs(backe['pos']['z'] - 7.31) < 0.4 and backe['travels'] == 2 and backe['open'] is False,
            '[이동] → 망루 이동 포탈 앞(123.44,7.31) 도착 %s travels=%s' % (backe['pos'], backe['travels']))
    finally:
        _crashed_attempt = sys.exc_info()[0] is not None
        save_probe({'errors_D': st['errs'], 'net_D': st['net']})
        if not _crashed_attempt:
            add('[%s] console-errors-0 (D)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


# ─────────────────────────────── PHASE C (desktop) — 개인 귀환 포탈 · 일반 주민 5명 ───────────────────────────────
def phase_C(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, False, tag + ':C')
    t0 = time.time()
    def stage(s): print('[%s C +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village')
        enter_village(pg, tag)
        # ── 9. 일반 주민 5명 ──
        stage('village residents (5)')
        travel_to(pg, 'village', 'default')
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT.travel.busy === false", timeout=120000, polling=350)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { window.A1.warp(1.0, 5.2); window.A1.setCamYaw(0); window.A1.setCamDist(12.5); }")
        pg.wait_for_timeout(700)
        r0 = pg.evaluate("() => window.Act1World.village.town.residentsState()")
        save_probe({'residents_init': r0})
        add('[%s] residents-5-glb-placed' % tag, len(r0) == 5 and all(r['status'] == 'glb' and r['glb'] for r in r0) and all(r['name'] for r in r0),
            '%s' % ([(r['id'], r['status'], r['name']) for r in r0],))
        sim = residents_min_clearance(pg, 22)
        save_probe({'residents_sim': sim})
        moved_n = sum(1 for k in sim['moved'] if sim['moved'][k] >= 1.5)
        add('[%s] residents-5-local-patrol' % tag, moved_n >= 5, '22초 시뮬 이동거리 %s' % (sim['moved'],))
        bub_n = sum(1 for k in sim['bubbles'] if sim['bubbles'][k] >= 1)
        add('[%s] residents-bubbles-appear' % tag, bub_n >= 3, '말풍선 발화 %d명 %s' % (bub_n, sim['bubbles']))
        txts = [r['bubbleText'] for r in sim['final'] if r['bubbleText']]
        add('[%s] residents-lines-korean-local' % tag, len(txts) >= 1 and all(len(t) >= 6 and not latin_words(t) for t in txts), '대사 %s' % (txts[:3],))
        mn = sim['min']
        add('[%s] residents-routes-no-overlap' % tag,
            mn['circ'] >= 0.35 and mn['goddess'] >= 0.3 and mn['npc'] >= 1.2 and mn['dog'] >= 0.8 and mn['wp'] >= 1.5 and mn['per'] >= 1.5 and mn['campfire'] >= 0.5 and mn['well'] >= 0.3,
            '충돌체 %.2f(%s) · 여신 %.2f · 기존NPC %.2f · 파수견 %.2f · 고정포탈 %.2f · 개인포탈 %.2f · 모닥불 %.2f · 우물 %.2f' % (mn['circ'], mn['circId'], mn['goddess'], mn['npc'], mn['dog'], mn['wp'], mn['per'], mn['campfire'], mn['well']))
        best = None
        for _k in range(14):
            pg.evaluate("() => window.Act1World.village.town.simulate(1)")
            cur = pg.evaluate("() => window.Act1World.village.town.residentsState().filter(r => r.bubbleVisible && r.bubbleOpacity >= 0.6).map(r => ({ id: r.id, text: r.bubbleText, x: r.x, z: r.z }))")
            if cur and (best is None or len(cur) > len(best)):
                best = cur
            if cur and len(cur) >= 2:
                break
        save_probe({'bubbles_shot_state': best})
        pg.evaluate("() => { window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(300)
        add('[%s] residents-bubble-visible-for-shot' % tag, best is not None and len(best) >= 1, '캡처 순간 %s' % (best,))
        save_probe({'shot_residents': shot(pg, 'act1-village-residents-live.png')})
        vis = pg.evaluate("() => window.Act1World.village.town.getStats().residents")
        add('[%s] residents-stats-5-placed-bubbles' % tag, vis and vis['count'] == 5 and vis['placed'] == 5 and vis['bubbleCount'] >= 1,
            'count=%s placed=%s bubbleCount=%s' % (vis and vis['count'], vis and vis['placed'], vis and vis['bubbleCount']))
        # ── 7. 개인 귀환 포탈 — 마을(광장 서쪽 빈자리) · 자동 소멸 · 재방문 ──
        pg.evaluate("() => { window.A1.warp(1.5, 6.0); window.A1.setCamYaw(0); window.A1.setCamDist(9.0); }")
        pg.wait_for_timeout(600)
        casts0 = pg.evaluate("() => window.A1.portalState().casts")
        pg.evaluate("() => { const el = document.querySelector('#hv3SlotRow .hv3-slot[data-slot=\"4\"]') || document.querySelectorAll('#hv3SlotRow .hv3-slot')[4]; if (el) el.click(); }")
        try:
            pg.wait_for_function("() => window.A1.portalState().phase === 'open' && window.A1.portalState().openness >= 0.99", timeout=20000, polling=120)
            add('[%s] personal-orb-slot4-opens' % tag, True, '탐험 슬롯 4번(푸른 오브) → 개인 귀환 포탈 열림')
        except Exception as e:
            add('[%s] personal-orb-slot4-opens' % tag, False, '슬롯 4번 클릭으로 열리지 않음 %s' % (str(e)[:120],))
        pg.wait_for_timeout(300)
        pg.evaluate("() => { window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pp = pg.evaluate("() => { const p = window.A1.portalState(); const t = document.getElementById('a1PortalTag'); return { ps: { open: p.open, mode: p.mode, label: p.label, at: p.at, anchor: p.anchor, casts: p.casts, scene: p.scene, spot: p.spot }, tag: { text: t.textContent, personal: t.classList.contains('is-personal') } }; }")
        ps = pp['ps']
        add('[%s] personal-portal-opens-at-plaza-west-spot' % tag,
            ps['open'] is True and ps['mode'] == 'return' and ps['label'] == '개인 귀환 포탈' and ps['scene'] is True and abs(ps['at']['x'] + 9.8) < 0.01 and abs(ps['at']['z'] - 0.3) < 0.01 and ps['casts'] == casts0 + 1,
            'open=%s label=%s at=%s casts=%s+1' % (ps['open'], ps['label'], ps['at'], casts0))
        add('[%s] personal-portal-tag-violet' % tag, pp['tag']['personal'] is True and pp['tag']['text'] == '개인 귀환 포탈', '명패 %s' % (pp['tag'],))
        add('[%s] personal-portal-anchor-current-spot' % tag, ps['anchor'] and ps['anchor'].get('zone') == 'village' and abs(ps['anchor']['x'] - 1.5) < 0.2,
            '앵커=방금 자리 %s' % (ps['anchor'],))
        pg.evaluate("() => { const p = window.A1.player; p.x = -5.6; p.z = 3.4; p.yaw = Math.atan2(-9.8 + 5.6, 0.3 - 3.4); window.A1.setCamYaw(Math.atan2(-5.6 + 9.8, 3.4 - 0.3)); window.A1.setCamDist(9.5); }")
        pg.wait_for_timeout(600)
        pg.evaluate("() => { window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(300)
        save_probe({'shot_personal_portal': shot(pg, 'act1-personal-portal-plaza-live.png')})
        pg.wait_for_function("() => window.A1.portalState().graceT <= 0", timeout=8000, polling=120)
        pg.evaluate("() => { window.A1.warp(-9.8, 0.3); }")
        pg.wait_for_function("() => window.A1.portalState().trips >= 1", timeout=10000, polling=100)
        pg.wait_for_timeout(800)
        pv2 = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, ps: window.A1.portalState(), mode: window.A1.debugState().mode })")
        add('[%s] personal-enter-returns-and-auto-disposes' % tag,
            abs(pv2['pos']['x'] - 1.5) < 0.3 and abs(pv2['pos']['z'] - 6.0) < 0.3 and pv2['ps']['open'] is False and pv2['ps']['scene'] is False and pv2['ps']['trips'] == 1,
            '밟기 → 방금 자리 복귀 %s · open=%s scene=%s trips=%s' % (pv2['pos'], pv2['ps']['open'], pv2['ps']['scene'], pv2['ps']['trips']))
        pg.evaluate("() => { const el = document.querySelector('#hv3SlotRow .hv3-slot[data-slot=\"4\"]') || document.querySelectorAll('#hv3SlotRow .hv3-slot')[4]; if (el) el.click(); }")
        try:
            pg.wait_for_function("() => window.A1.portalState().open === true && window.A1.portalState().casts >= 2", timeout=20000, polling=120)
            add('[%s] personal-portal-reopen' % tag, True, '다시 슬롯 4번 → 개인 포탈 재생성(재방문 가능)')
        except Exception as e:
            add('[%s] personal-portal-reopen' % tag, False, '재열림 실패 %s' % (str(e)[:120],))
        pg.evaluate("() => { window.A1.portalEnter(); }")
        pg.wait_for_timeout(700)

        # ── 8. 개인 귀환 포탈 — 사냥터에서 열기 → 광장 귀환 → 재진입 → 방금 자리 복귀 + 소멸 ──
        stage('personal portal — east field round trip')
        # 개인 포탈이 열려 있으면 닫아 두고 이동(열림 상태로 존 전환 시 화면 잠금·혼선 방지)
        pg.evaluate("() => { try { if (window.A1.portalState().open) { window.A1.portalEnter(); } } catch (e) {} }")
        pg.wait_for_timeout(700)
        _ok_east = travel_to(pg, 'east_field', 'fromVillage')
        try:
            pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.__A1EXT.travel.busy === false", timeout=120000, polling=350)
        except Exception:
            try:
                _diag = pg.evaluate("() => ({ mode: window.A1.debugState().mode, busy: window.__A1EXT.travel.busy, last: window.A1EXT ? null : window.__A1EXT.travel.last, lastError: window.__A1EXT.travel.lastError, portal: window.A1.portalState().open, travelOk: null })")
            except Exception as _de:
                _diag = {'evalErr': str(_de)[:100]}
            print('[%s] east travel diag: ok=%s %s' % (tag, _ok_east, json.dumps(_diag, ensure_ascii=False)[:700]), flush=True)
            raise
        pg.wait_for_timeout(400)
        pg.evaluate("() => { const p = window.A1.player; p.x = 40.0; p.z = 2.5; p.yaw = Math.PI / 2; }")
        pg.wait_for_timeout(400)
        pg.evaluate("() => { const el = document.querySelector('#hv3SlotRow .hv3-slot[data-slot=\"4\"]') || document.querySelectorAll('#hv3SlotRow .hv3-slot')[4]; if (el) el.click(); }")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT.travel.busy === false && window.A1.portalState().open === true", timeout=120000, polling=300)
        pg.wait_for_timeout(500)
        pe = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, ps: window.A1.portalState(), mode: window.A1.debugState().mode })")
        add('[%s] east-orb-opens-personal-portal-at-plaza-and-arrives' % tag,
            abs(pe['pos']['x'] + 7.80) < 0.4 and abs(pe['pos']['z'] - 0.34) < 0.4 and pe['ps']['open'] is True and pe['ps']['anchor'] and pe['ps']['anchor'].get('zone') == 'east_field' and abs(pe['ps']['anchor']['x'] - 40.0) < 0.2 and abs(pe['ps']['anchor']['z'] - 2.5) < 0.2,
            '사냥터 슬롯 4번 → 광장 도착 %s · 앵커 %s' % (pe['pos'], pe['ps'].get('anchor')))
        pg.wait_for_function("() => window.A1.portalState().graceT <= 0", timeout=8000, polling=120)
        trip0 = pg.evaluate("() => window.A1.portalState().trips")
        pg.evaluate("() => { window.A1.warp(-9.8, 0.3); }")
        pg.wait_for_function("(n) => window.A1.portalState().trips > n", arg=trip0, timeout=10000, polling=100)
        pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.__A1EXT.travel.busy === false", timeout=120000, polling=300)
        pg.wait_for_timeout(800)
        re = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, ps: window.A1.portalState(), mode: window.A1.debugState().mode })")
        add('[%s] personal-reenter-returns-to-east-anchor-and-disposes' % tag,
            abs(re['pos']['x'] - 40.0) < 0.6 and abs(re['pos']['z'] - 2.5) < 0.6 and re['ps']['open'] is False and re['ps']['scene'] is False,
            '광장 포탈 재진입 → 사냥터 방금 자리 복귀 %s · open=%s scene=%s' % (re['pos'], re['ps']['open'], re['ps']['scene']))

    finally:
        _crashed_attempt = sys.exc_info()[0] is not None
        save_probe({'errors_C': st['errs'], 'net_C': st['net']})
        if not _crashed_attempt:
            add('[%s] console-errors-0 (C)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


# ─────────────────────────────── PHASE M (mobile 844×390) ───────────────────────────────
def phase_M(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, True, tag + ':M')
    t0 = time.time()
    def stage(s): print('[%s M +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village (mobile 844x390)')
        enter_village(pg, tag)
        pg.evaluate("() => { window.A1.warp(9.4, -1.0); }")
        pg.wait_for_function("() => { const w = window.A1.waypointState(); return w.discovered.village === true && w.open === true; }", timeout=90000, polling=150)
        pg.wait_for_timeout(400)
        pg.evaluate("() => { const town = window.Act1World.village.town; if (town && town.simulate) town.simulate(1.2); }")
        ui = pg.evaluate(WP_STATE_JS)
        save_probe({'mobile_ui': ui})
        add('[%s] mobile-waypoint-ui-opens-in-view' % tag, ui['open'] is True and ui['inView'] is True and ui['title'] == '이동 포탈',
            'open=%s inView=%s frame=%s vw=%s×%s' % (ui['open'], ui['inView'], ui['frame'], ui['vw'], ui['vh']))
        add('[%s] mobile-waypoint-ui-no-overflow' % tag, ui['overflow']['sh'] <= ui['overflow']['ch'] + 2 and ui['overflow']['sw'] <= ui['overflow']['cw'] + 2, 'overflow=%s' % (ui['overflow'],))
        rows = ui['rows']
        add('[%s] mobile-waypoint-ui-rows' % tag,
            len(rows) == 4 and rows[0]['state'] == 'current' and rows[0]['badge'] == '현재 위치' and all(r['state'] == 'locked' and r['miss'] == '미발견' for r in rows[1:]) and len(latin_words(ui['innerText'])) == 0,
            'rows=%s' % ([(r['id'], r['state'], r['badge'] or r['miss']) for r in rows],))
        add('[%s] mobile-waypoint-ui-fits-tap-targets' % tag, all(r['h'] >= 30 for r in rows), 'row heights %s' % ([r['h'] for r in rows],))
        save_probe({'shot_mobile_ui': shot(pg, 'act1-waypoint-portal-ui-live-mobile.png')})
        pg.evaluate("() => document.getElementById('wpClose').click()")
        pg.wait_for_timeout(300)
        add('[%s] mobile-close-works' % tag, pg.evaluate("() => window.A1.waypointState().open") is False, '닫기 → 닫힘')

        stage('mobile residents + bubble shot')
        pg.evaluate("() => { window.A1.warp(1.0, 5.2); window.A1.setCamYaw(0); window.A1.setCamDist(12.5); }")
        pg.wait_for_timeout(700)
        sim = residents_min_clearance(pg, 12)
        add('[%s] mobile-residents-5-patrol' % tag, sum(1 for k in sim['moved'] if sim['moved'][k] >= 1.0) >= 4, '이동 %s' % (sim['moved'],))
        best = None
        for _k in range(14):
            pg.evaluate("() => window.Act1World.village.town.simulate(1)")
            cur = pg.evaluate("() => window.Act1World.village.town.residentsState().filter(r => r.bubbleVisible && r.bubbleOpacity >= 0.6).map(r => ({ id: r.id, text: r.bubbleText }))")
            if cur and (best is None or len(cur) > len(best)):
                best = cur
            if cur and len(cur) >= 2:
                break
        add('[%s] mobile-residents-bubbles' % tag, best is not None and len(best) >= 1, '%s' % (best,))
        pg.evaluate("() => { window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(300)
        save_probe({'shot_mobile_residents': shot(pg, 'act1-village-residents-live-mobile.png')})
    finally:
        _crashed_attempt = sys.exc_info()[0] is not None
        save_probe({'errors_M': st['errs'], 'net_M': st['net']})
        if not _crashed_attempt:
            add('[%s] console-errors-0 (M)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--phase', default=os.environ.get('UP65_PHASE', ''))
    args = ap.parse_args()
    phase = (args.phase or '').strip().upper()
    side = os.environ.get('UP65_SIDE', '').strip()
    # 이전 결과 누적(같은 단계 재실행 시 그 단계 결과는 교체)
    if os.path.exists(PROBE_JSON) and not os.environ.get('UP65_FRESH'):
        try:
            prev = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
            keep = [r for r in prev.get('results', []) if ('(%s)' % phase) not in r['name']]
            if phase == '':
                keep = []
            ALL_RESULTS.extend(keep)
        except Exception:
            pass
    static_checks()
    srv, port = H.start_server(ROOT)
    base = 'http://127.0.0.1:%d' % port
    try:
        with H.sync_playwright() as pw:
            def _run(fn, tag, attempts=3):
                last = None
                for k in range(attempts):
                    try:
                        fn(pw, base, tag)
                        return True
                    except Exception as e:
                        last = e
                        print('[%s] phase retry %d/%d: %s' % (tag, k + 1, attempts, str(e)[:160]), flush=True)
                        save_probe({'last_phase_error': '%s: %s' % (tag, str(e)[:200])})
                print('[%s] phase FAILED after %d attempts: %s' % (tag, attempts, str(last)[:200]), flush=True)
                return False
            if phase in ('', 'A') and side in ('', 'desktop'):
                _run(phase_A, 'desktop')
            if phase in ('', 'B') and side in ('', 'desktop'):
                _run(phase_B, 'desktop')
            if phase in ('', 'D') and side in ('', 'desktop'):
                _run(phase_D, 'desktop')
            if phase in ('', 'C') and side in ('', 'desktop'):
                _run(phase_C, 'desktop')
            if phase in ('', 'M', 'MOBILE') and side in ('', 'mobile'):
                _run(phase_M, 'mobile')
    finally:
        srv.shutdown()
    fails = [r for r in ALL_RESULTS if not r['ok']]
    save_probe()
    print('\n=== SUMMARY: %d PASS / %d FAIL (phase=%s side=%s) ===' % (len(ALL_RESULTS) - len(fails), len(fails), phase or 'ALL', side or 'ALL'))
    for r in fails[:20]:
        print('FAIL', r['name'], '—', r['detail'][:200])
    return 0 if not fails else 1


if __name__ == '__main__':
    raise SystemExit(main())
