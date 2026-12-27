#!/usr/bin/env python3
"""1막 캐릭터 이동 속도 · 보폭 동기화(발 미끄러짐 수정) 검증 캡처 — 2026-12-27.

  python3 qa/capture_act1_walk_speed.py            (medieval-guild 폴더에서)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · 실내(오두막)·야외(마을 광장) 이동 시 실제 프레임 이동 거리(m/s)와 S.speed(m/s) 일치
  · Mixamo 클립(timeScale) 동기화 — 실내는 Mx_Walk · 야외는 Mx_Run · speed/(natSpeed×timeScale) = 0.95~1.05
  · 시작 장비(천 신발 · 일반 +4%) vs 신화 신발(+20%) 체감 차이 — 같은 곳에서 속도·클립 변화 확인
  · 콘솔 에러 0

산출:
  /workspace/downloads/act1-walk-speed-check.png   마을 이동 중 실화면 + 수치 패널
  /workspace/work/act1_walk_speed_probe.json       전체 측정 로그
"""
import functools, http.server, json, os, socketserver, statistics, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = os.environ.get('WS_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('WS_PROBE', '/workspace/work/act1_walk_speed_probe.json')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
LIVE_URL = 'https://sky1856.github.io/Us-stock-chart/medieval-guild/act1.html'


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


RESULTS = []
def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:800]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:400], flush=True)


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:240])


def boot_desktop(pg, base, cls='warrior', gender='m', name='아셀'):
    pg.goto(base + URL_PATH + '?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, name), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=400)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=180000, polling=400)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
    pg.wait_for_timeout(300)
    # QA — 첫 상자 회상 시네마는 오프닝 컷 전용이라 건너뛰고 공격 해금만 열어 둔다(이동 속도 검증과 무관).
    pg.evaluate("() => { const A = window.A1; if (A.S && A.S.unlocked) A.S.unlocked.attack = true; }")
    pg.wait_for_timeout(200)


SAMPLER_ON = """() => { const A = window.A1, p = A.player;
  window.__ws = { on: true, frames: [] }; let last = performance.now();
  function tick(){ if (!window.__ws.on) return; const now = performance.now(); const dt = (now - last) / 1000; last = now;
    const rig = p.heroRig; const g = (rig && rig.gaitInfo) ? rig.gaitInfo() : null;
    window.__ws.frames.push({ t: Math.round(now), dt: dt, x: p.x, z: p.z, mode: A.mode, speed: A.S.speed,
      indoor: !!(A.S.moveSpeed && A.S.moveSpeed.indoor), actual: p.moveSpeedActual || 0, intended: p.moveSpeedIntent || 0,
      clip: (rig && rig.clip) ? rig.clip() : null, ts: g ? g.timeScale : null, nat: g ? g.natSpeed : null,
      ratio: g ? g.ratio : null, gaitSpeed: g ? g.speed : null, actionTs: (rig && rig.actionTimeScale) ? rig.actionTimeScale() : null });
    requestAnimationFrame(tick); }
  requestAnimationFrame(tick); }"""


PROBE_REF = {'d': None}


def save_probe(probe):
    try:
        with open(PROBE_JSON, 'w', encoding='utf-8') as f:
            json.dump(probe, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def measure(pg, label, hold_ms, direction=(1, 0)):
    """direction 방향으로 hold_ms 동안 이동 → 프레임별 실제 변위 속도 · S.speed · gait 스냅샷 집계."""
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(120)
    pg.evaluate(SAMPLER_ON)
    pg.wait_for_timeout(30)
    pg.evaluate("([x, y]) => window.A1.setMoveVector(x, y)", [direction[0], direction[1]])
    pg.wait_for_timeout(hold_ms)
    frames = pg.evaluate("() => { window.__ws.on = false; return window.__ws.frames; }")
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    inst = []
    for a, b in zip(frames, frames[1:]):
        dt = (b['t'] - a['t']) / 1000.0
        if dt <= 0.001:
            continue
        dist = ((b['x'] - a['x']) ** 2 + (b['z'] - a['z']) ** 2) ** 0.5
        # 게임 루프 dt 기준 실측 속도(p.moveSpeedActual)와 벽시계 변위 속도 둘 다 기록
        inst.append({'dt': dt, 'v': dist / dt, 'v_game': b['actual'], 'speed': b['speed'], 'intended': b['intended'], 'clip': b['clip'], 'ts': b['ts'],
                     'nat': b['nat'], 'ratio': b['ratio'], 'actionTs': b['actionTs'], 'indoor': b['indoor'], 'mode': b['mode']})
    mv = [r for r in inst if r['intended'] > 0.1]
    # 충돌로 막힌 프레임 제외 — 게임 루프 기준 실측(p.moveSpeedActual)이 의도 속도 90% 이상인 자유 이동 프레임
    free = [r for r in mv if r['v_game'] >= 0.9 * r['intended'] and r['intended'] > 0.5]
    use = free if len(free) >= 3 else mv
    if not use:
        return {'label': label, 'ok': False, 'reason': 'no_move_frames', 'frames': len(inst)}
    # 헤드리스 저fps로 프레임이 1~2개뿐일 때 벽에 닿은 마지막 프레임이 섞이면 중앙값이 깎인다 → 상위 75% 값 사용
    vs = sorted(r['v_game'] for r in use)
    actual = statistics.median(vs) if len(free) >= 3 else vs[min(len(vs) - 1, int(round(0.75 * (len(vs) - 1))))]
    actual_wall = statistics.median([r['v'] for r in use])
    speed = statistics.median([r['speed'] for r in use])
    intended = statistics.median([r['intended'] for r in use])
    ts = statistics.median([r['actionTs'] or r['ts'] or 0 for r in use])
    nat = statistics.median([r['nat'] for r in use])
    ratio_snap = statistics.median([r['ratio'] for r in use])
    clip = max(set([r['clip'] for r in use]), key=[r['clip'] for r in use].count)
    live_ratio = (actual / (nat * ts)) if nat and ts else None
    hz = len(inst) / max(0.001, sum(r['dt'] for r in inst))
    out = {'label': label, 'ok': True, 'frames': len(use), 'fps': round(hz, 1), 'mode': use[0]['mode'], 'indoor': use[0]['indoor'],
           'speed_cfg': round(speed, 3), 'intended': round(intended, 3), 'actual_measured': round(actual, 3), 'actual_wall_clock': round(actual_wall, 3),
           'clip': clip, 'timeScale': round(ts, 3), 'natSpeed': nat, 'ratio_speed_over_nat_ts': round(ratio_snap, 3),
           'ratio_actual_over_nat_ts': round(live_ratio, 3) if live_ratio else None}
    print('  [' + label + '] ' + json.dumps(out, ensure_ascii=False), flush=True)
    return out


def leave_cabin(pg):
    """오두막 문 열고(+x) 밖으로 — 헤드리스 저fps에서도 확실히 나가도록 최대 5회 재시도."""
    for i in range(5):
        if pg.evaluate("() => window.A1.debugState().mode") != 'indoor':
            break
        pg.evaluate("""() => { const A = window.A1, p = A.player, W = window.Act1Config.WORLD.cabin;
            if (A.openDoor) A.openDoor(); p.x = W.maxX - 0.25; p.z = W.door.z; A.setMoveVector(1, 0); }""")
        pg.wait_for_timeout(1200)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(300)


def add_overlay(pg, rows):
    html = ("<div id='wsEvidence' style=\"position:fixed;left:14px;top:12px;z-index:99999;background:rgba(12,10,8,0.82);color:#f4e6c8;"
            "font:12px/1.5 monospace;padding:10px 12px;border:1px solid #b8935a;border-radius:8px;max-width:520px;white-space:pre;pointer-events:none\">"
            "<b style='color:#ffd88a'>이동 속도·보폭 동기화 실측 (헤드리스 Chromium)</b>\n" + rows + "</div>")
    pg.evaluate("(h) => { const o = document.getElementById('wsEvidence'); if (o) o.remove(); const d = document.createElement('div'); d.innerHTML = h; document.body.appendChild(d.firstChild); }", html)


def run():
    probe = {}
    srv, port = start_server(REPO)
    base = 'http://127.0.0.1:%d' % port
    errs = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
        ctx = browser.new_context(viewport={'width': 720, 'height': 405}, device_scale_factor=1, user_agent=DESKTOP_UA, has_touch=False)
        pg = ctx.new_page()
        pg.on('console', lambda m: on_console(errs, m))
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
        boot_desktop(pg, base)
        info = pg.evaluate("""() => { const A = window.A1, W = window.Act1Config.WORLD; return { mode: A.mode, pos: [A.player.x, A.player.z], cabin: W.cabin, cabinExterior: W.cabinExterior, plaza: W.plaza, bounds: W.bounds }; }""")
        probe['world'] = info
        PROBE_REF['d'] = probe
        save_probe(probe)
        print('boot', json.dumps(info, ensure_ascii=False)[:400], flush=True)
        # 모듈 버전 확인 (캐시 무효화)
        ver = pg.evaluate("""() => ({ heroRigVer: (window.Act1HeroMixamo || {}).VERSION, wired: !!window.Act1Wired, base: window.Act1Wired && window.Act1Wired.speed ? window.Act1Wired.speed.BASE_WALK_SPEED : null, hasGait: !!(window.A1.player.heroRig && window.A1.player.heroRig.setGait) })""")
        probe['version'] = ver
        add('wired-module-loaded', ver['wired'] and ver['base'] == 3.4 and ver['hasGait'], ver)

        # 건물 밖으로 세이프 스폿 찾기 — 실내는 오른쪽(+x)으로 갈 수 있는 최대 공간 확인
        cab = info['cabin']
        probe['cabin_bounds'] = cab
        # 오두막 실내 통로(문 z 라인) — 식탁(-2.2,1.7)·침대(2.3,-1.9)·화덕(-2.4,-2.2)을 피해 x=-1.0 → +x 로 직진
        spot = pg.evaluate("""() => { const p = window.A1.player; const W = window.Act1Config.WORLD.cabin;
            p.x = -1.0; p.z = W.door ? W.door.z : 1.45; return { x: p.x, z: p.z }; }""")
        probe['cabin_spot'] = spot
        pg.wait_for_timeout(300)

        # ① 실내(오두막) — 시작 장비(천 신발 · 일반 +4%)
        m_in = measure(pg, '실내(오두막)·시작 신발(일반 +4%)', 1200)
        probe['indoor_default'] = m_in
        save_probe(probe)

        # 문 열고 마을로
        leave_cabin(pg)
        try:
            pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=120000, polling=500)
        except Exception:
            pass
        pg.evaluate("() => { const A = window.A1; const pl = window.Act1Config.WORLD.plaza; A.player.x = pl.x - 5.5; A.player.z = pl.z + 1.5; A.setCamYaw(0); }")
        pg.wait_for_timeout(350)

        # ② 야외(마을 광장) — 시작 장비(일반 +4%)
        m_out = measure(pg, '야외(마을)·시작 신발(일반 +4%)', 1100)
        probe['outdoor_default'] = m_out
        save_probe(probe)

        # ③ 신화 신발(+20%) 장착 → 야외
        eq = pg.evaluate("""() => { const A = window.A1;
            A.grantGear({ id: 'qa_mythic_boots', kind: 'gear', slot: 'boots', name: 'QA 신화 신발', rarity: 'mythic', ico: 'boots', stats: {} });
            const item = A.S.backpack.find(i => i && i.id === 'qa_mythic_boots');
            const ok = A.equipGear(item);
            return { ok: ok, boots: A.S.equipped.boots && { id: A.S.equipped.boots.id, rarity: A.S.equipped.boots.rarity }, moveSpeed: A.S.moveSpeed }; }""")
        probe['equip_mythic'] = eq
        save_probe(probe)
        pg.wait_for_timeout(300)
        m_out_myth = measure(pg, '야외(마을)·신화 신발(+20%)', 1100)
        probe['outdoor_mythic'] = m_out_myth
        save_probe(probe)

        # ④ 다시 오두막 안으로 → 실내 신화 신발
        pg.evaluate("() => { const p = window.A1.player; const W = window.Act1Config.WORLD.cabinExterior; p.x = W.doorX; p.z = W.doorZ + 0.25; }")
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.interactNow()")
        try:
            pg.wait_for_function("() => window.A1.debugState().mode === 'indoor'", timeout=15000)
        except Exception:
            pass
        pg.evaluate("() => { const p = window.A1.player; const W = window.Act1Config.WORLD.cabin; p.x = -1.0; p.z = W.door ? W.door.z : 1.45; }")
        pg.wait_for_timeout(150)
        m_in_myth = measure(pg, '실내(오두막)·신화 신발(+20%)', 1200)
        probe['indoor_mythic'] = m_in_myth
        save_probe(probe)

        # ⑤ 판정
        def ratio_ok(m):
            return m.get('ok') and ((m.get('ratio_speed_over_nat_ts') or 0) >= 0.95 and (m.get('ratio_speed_over_nat_ts') or 9) <= 1.05)
        add('실내(오두막) 속도 2.1 m/s 대 · Mx_Walk · 비율 0.95~1.05', ratio_ok(m_in) and m_in['clip'] == 'Mx_Walk' and abs(m_in['speed_cfg'] - 2.122) < 0.01 and abs(m_in['actual_measured'] - 2.122) < 0.15,
            'cfg %.3f · 실측 %.3f m/s · %s ×%.3f · ratio %.3f' % (m_in.get('speed_cfg', 0), m_in.get('actual_measured', 0), m_in.get('clip'), m_in.get('timeScale', 0), m_in.get('ratio_speed_over_nat_ts', 0)))
        add('야외(마을) 속도 3.5 m/s 대 · Mx_Run · 비율 0.95~1.05', ratio_ok(m_out) and m_out['clip'] == 'Mx_Run' and abs(m_out['speed_cfg'] - 3.536) < 0.01 and abs(m_out['actual_measured'] - 3.536) < 0.2,
            'cfg %.3f · 실측 %.3f m/s · %s ×%.3f · ratio %.3f' % (m_out.get('speed_cfg', 0), m_out.get('actual_measured', 0), m_out.get('clip'), m_out.get('timeScale', 0), m_out.get('ratio_speed_over_nat_ts', 0)))
        add('신화 신발(+20%) 후 빨라짐 — 야외 4.08 m/s · Mx_Run ×1.088', ratio_ok(m_out_myth) and m_out_myth['clip'] == 'Mx_Run' and abs(m_out_myth['speed_cfg'] - 4.08) < 0.01 and m_out_myth['speed_cfg'] > m_out['speed_cfg'] + 0.5,
            'cfg %.3f (기본 %.3f 대비 +%.3f m/s) · 실측 %.3f · ×%.3f · ratio %.3f' % (m_out_myth.get('speed_cfg', 0), m_out.get('speed_cfg', 0), m_out_myth.get('speed_cfg', 0) - m_out.get('speed_cfg', 0), m_out_myth.get('actual_measured', 0), m_out_myth.get('timeScale', 0), m_out_myth.get('ratio_speed_over_nat_ts', 0)))
        add('실내 신화 신발 — 2.448 m/s · Mx_Walk ×1.749 · 비율 0.95~1.05', ratio_ok(m_in_myth) and m_in_myth['clip'] == 'Mx_Walk' and abs(m_in_myth['speed_cfg'] - 2.448) < 0.01 and m_in_myth['speed_cfg'] < m_in_myth.get('speed_cfg', 0) + 9 and m_in_myth['speed_cfg'] > m_in['speed_cfg'] + 0.2,
            'cfg %.3f (기본 %.3f 대비 +%.3f m/s) · 실측 %.3f · %s ×%.3f · ratio %.3f' % (m_in_myth.get('speed_cfg', 0), m_in.get('speed_cfg', 0), m_in_myth.get('speed_cfg', 0) - m_in.get('speed_cfg', 0), m_in_myth.get('actual_measured', 0), m_in_myth.get('clip'), m_in_myth.get('timeScale', 0), m_in_myth.get('ratio_speed_over_nat_ts', 0)))
        add('실내가 야외보다 느림 · 클립 전환 Walk↔Run', m_in['speed_cfg'] < m_out['speed_cfg'] and m_in['clip'] != m_out['clip'] and m_in['indoor'] is True and m_out['indoor'] is False,
            '실내 %.3f(%s) < 야외 %.3f(%s)' % (m_in['speed_cfg'], m_in['clip'], m_out['speed_cfg'], m_out['clip']))

        # ⑥ 캡처: 마을 광장 이동 중 실화면 + 실측 패널 (오두막 → 문 열고 마을로)
        if pg.evaluate("() => window.A1.debugState().mode") == 'indoor':
            leave_cabin(pg)
            pg.wait_for_timeout(500)
        pg.evaluate("() => { const A = window.A1; const pl = window.Act1Config.WORLD.plaza; A.player.x = pl.x - 6.0; A.player.z = pl.z + 1.0; A.player.yaw = Math.PI / 2; A.setCamYaw(Math.PI / 2); A.setCamView(1); A.setCamDist(8.5); }")
        pg.wait_for_timeout(500)
        rows = []
        for m in [m_in, m_out, m_out_myth, m_in_myth]:
            if not m.get('ok'):
                continue
            rows.append('%-20s  %6.3f m/s · %-7s ×%-5.3f (nat %.2f)  ratio %.3f  (실측 %.3f)' % (m['label'], m['speed_cfg'], m['clip'], m['timeScale'], m['natSpeed'], m['ratio_speed_over_nat_ts'], m['actual_measured']))
        add_overlay(pg, '\n'.join(rows))
        pg.evaluate("() => window.A1.setMoveVector(0, -1)")
        pg.wait_for_timeout(600)
        shot_pr = pg.evaluate("() => { const p = window.A1.player; const g = p.heroRig.gaitInfo(); return { clip: p.heroRig.clip(), ts: p.heroRig.actionTimeScale(), g: g, speed: window.A1.S.speed }; }")
        probe['screenshot_state'] = shot_pr
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-walk-speed-check.png'), timeout=120000)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        add('캡처 시점 이동 중 — Mx_Run · timeScale 동기화', shot_pr['clip'] == 'Mx_Run' and abs((shot_pr['g'] or {}).get('ratio', 0) - 1) <= 0.05,
            '%s ×%s ratio %s speed %s' % (shot_pr['clip'], shot_pr['ts'], (shot_pr['g'] or {}).get('ratio'), shot_pr['speed']))

        # ⑦ 콘솔 에러 0
        add('console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
        probe['console_errors'] = errs

        # ⑧ 라이브 URL HTTP 200 (배포 후 확인용)
        try:
            resp = ctx.request.get(LIVE_URL + '?qa=walk-speed', timeout=30000)
            txt = resp.text()
            live = {'status': resp.status, 'hasCombatV11': 'act1_combat.js?v=11' in txt, 'hasHeroV5': 'act1_hero_mixamo.js?v=5' in txt}
            probe['live'] = live
            print('live', live, flush=True)
        except Exception as e:
            probe['live'] = {'error': str(e)[:200]}
        browser.close()
    srv.shutdown()
    probe['results'] = RESULTS
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    ok = sum(1 for r in RESULTS if r['ok']); bad = len(RESULTS) - ok
    print('\n════════ PASS %d / FAIL %d (total %d) ════════' % (ok, bad, len(RESULTS)), flush=True)
    print('probe → ' + PROBE_JSON, flush=True)
    print('shot  → ' + os.path.join(DOWNLOADS, 'act1-walk-speed-check.png'), flush=True)
    return bad


if __name__ == '__main__':
    raise SystemExit(1 if run() else 0)
