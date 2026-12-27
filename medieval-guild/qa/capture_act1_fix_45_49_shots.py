#!/usr/bin/env python3
"""act1.html — #45~#49 실화면 캡처(데스크톱 1440×900 · 모바일 844×390).

  a1preload=0 으로 사전 로딩을 끈 채(화면은 동일) 가볍게 캡처한다.
    /workspace/downloads/act1-fix-45-49-camera-tree.png   데스크톱 — 가린 나무 반투명(0.26)
    /workspace/downloads/act1-fix-45-49-tree-opaque.png   데스크톱 — 시야 트인 곳(나무 불투명 복귀)
    /workspace/downloads/act1-fix-45-49-backview.png      데스크톱 — 1/3 백뷰
    /workspace/downloads/act1-fix-45-49-slash-dir.png     데스크톱 — 보는 방향 부채꼴 궤적
    /workspace/downloads/act1-fix-45-49-mobile.png        모바일 844×390 — 나무 반투명 · HUD
"""
import functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-4549s')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
ROOT = '/workspace/work/act1-45-49-wt'


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_server(root):
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def stage(x): print('[stage] ' + x, flush=True)


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=UA, has_touch=True)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day&a1preload=0', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=180000, polling=300)
        pg.wait_for_timeout(600)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=60000)
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=60000)
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=60000)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=40000)
        except Exception:
            pass
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=60000)
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=60000)
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=20000)
        pg.wait_for_timeout(200)
        pg.evaluate("() => document.getElementById('popOk').click()")
        pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=30000)
        pg.wait_for_timeout(350)
        stage('chest-open-wait')
        pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=180000)
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        stage('exit-cabin')
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=90000)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(400)
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=180000, polling=300)
        pg.wait_for_timeout(800)
        stage('village ready')

        def desktop_shot(path):
            pg.set_viewport_size({'width': 1440, 'height': 900})
            pg.wait_for_timeout(700)
            pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} window.Act1World.forceVillageRender && window.Act1World.forceVillageRender(); }")
            pg.wait_for_timeout(600)
            pg.screenshot(path=path, timeout=120000)
            pg.set_viewport_size({'width': 844, 'height': 390})
            pg.wait_for_timeout(500)
            pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")

        # ── 나무 반투명(개울가 버드나무 숲) ──
        willow = pg.evaluate("""() => {
          const town = window.Act1World.village.town; const ctx = town.context; const out = [];
          for (const sc of (ctx.natureScatters || [])) for (const t of sc.instances.trees) if (t.species === 'willow') out.push([t.x, t.z]);
          return out;
        }""")
        wx, wz = willow[3] if len(willow) > 3 else (-9.3, 31.0)
        pg.evaluate("(p) => { const A = window.A1; A.setCamYaw(0.62); A.warp(p[0] + 0.3, p[1] + 0.6); }", [wx, wz])
        try:
            pg.wait_for_function("() => { const st = window.Act1World.village.town.getOcclusionState(); const f = Object.values(st.treeFades || {}).filter(v => v < 0.995); return st.treeBlocked.length > 0 && f.length > 0 && Math.min.apply(null, f) <= 0.27; }", timeout=30000, polling=250)
        except Exception as e:
            print('fade wait warn', str(e)[:120])
        pg.evaluate("() => window.Act1World.forceVillageRender && window.Act1World.forceVillageRender()")
        pg.wait_for_timeout(300)
        st = pg.evaluate("() => { const s = window.Act1World.village.town.getOcclusionState(); const f = Object.values(s.treeFades||{}).filter(v=>v<0.995); return { blocked: s.treeBlocked.length, faded: f.length, min: f.length ? Math.min.apply(null, f) : 1 }; }")
        print('tree fade state', st, flush=True)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-fix-45-49-mobile.png'))
        stage('mobile shot')
        desktop_shot(os.path.join(DOWNLOADS, 'act1-fix-45-49-camera-tree.png'))
        stage('desktop tree shot')

        # ── 시야 트인 광장(불투명 복귀) ──
        pg.evaluate("() => { const A = window.A1; A.warp(0.8, 7.0); A.setCamYaw(0.62); }")
        try:
            pg.wait_for_function("() => { const st = window.Act1World.village.town.getOcclusionState(); return st.treeBlocked.length === 0 && !st.anyTreeFaded; }", timeout=30000, polling=250)
        except Exception as e:
            print('clear wait warn', str(e)[:120])
        desktop_shot(os.path.join(DOWNLOADS, 'act1-fix-45-49-tree-opaque.png'))
        stage('desktop opaque shot')

        # ── 1/3 백뷰 ──
        pg.evaluate("() => { window.A1.setCamView(0, { silent: true }); }")
        pg.wait_for_timeout(700)
        desktop_shot(os.path.join(DOWNLOADS, 'act1-fix-45-49-backview.png'))
        stage('desktop backview shot')

        # ── 보는 방향 부채꼴 궤적(화면 아래 = 카메라 쪽) ──
        pg.evaluate("() => { window.A1.setCamView(1, { silent: true }); }")
        pg.wait_for_timeout(600)
        pg.evaluate("""() => {
          const A = window.A1; A.qaResetCooldowns();
          const cs = A.camViewState();
          A.player.yaw = Math.atan2(-Math.sin(cs.yaw), -Math.cos(cs.yaw));
          if (A.player.group) A.player.group.rotation.y = A.player.yaw;
          window.__qt = null;
          A.pressAttack('light');
        }""")
        try:
            pg.wait_for_function("() => { const sc = window.Act1World.scene; return sc.children.some(o => o.isMesh && o.geometry && o.geometry.type === 'RingGeometry' && o.material && o.material.blending === 2); }", timeout=8000, polling=30)
        except Exception as e:
            print('slash wait warn', str(e)[:120])
        pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
        # resize without waiting too long so the 0.2s fx mesh stays (dt=0 frozen)
        pg.set_viewport_size({'width': 1440, 'height': 900})
        pg.wait_for_timeout(700)
        pg.evaluate("() => { window.A1.layoutHud(); window.Act1World.forceVillageRender && window.Act1World.forceVillageRender(); }")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-fix-45-49-slash-dir.png'), timeout=120000)
        pg.evaluate("() => { window.__A1_TIME_SCALE = 1; }")
        stage('desktop slash shot')
        print('errors', errs[:5], flush=True)
        br.close()
    srv.shutdown()


if __name__ == '__main__':
    main()
