#!/usr/bin/env python3
"""act1.html — #64 타격감·이펙트 실제 동쪽 사냥터(east_field) 현장 캡처 (데스크톱 1440×900 · 모바일 844×390 노치).

  downloads/act1-hitfeel-vfx-desktop.png   1440×900 — 치명타 금색 팝업 + 방향성 검기 궤적(Shader) + 속성 충격파 링/파편 + 몹 hit wobble
  downloads/act1-hitfeel-vfx-mobile.png     844×390 — 모바일 노치(59/59/21) 같은 순간 · HUD 정상
  /workspace/work/act1_hitfeel_vfx_64_shots_probe.json
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-64')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536',
        '--disable-background-networking', '--disable-sync', '--no-first-run', '--mute-audio', '--disable-extensions']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
ROOT = '/workspace/work/wt-act1-64-hitfeel'
PROBE_PATH = '/workspace/work/act1_hitfeel_vfx_64_shots_probe.json'
_T0 = time.time()


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def stage(x):
    print('[stage %6.1fs] %s' % (time.time() - _T0, x), flush=True)


def wait_js(pg, expr, timeout, label='wait'):
    t0 = time.time(); last = None
    while time.time() - t0 < timeout:
        try:
            last = pg.evaluate("() => { try { return !!(" + expr + "); } catch (e) { return 'ERR:' + String(e && (e.message || e)); } }")
        except Exception as e:
            print('[%s] evaluate error: %s' % (label, str(e)[:140]), flush=True)
            raise
        if last is True:
            return True
        time.sleep(0.3)
    print('[%s] TIMEOUT after %ds — last=%s' % (label, timeout, str(last)[:200]), flush=True)
    return False


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:260])


def shoot(pg, path, notched=False):
    pg.evaluate("""() => {
      if (!window.__qaST) window.__qaST = window.setTimeout;
      window.setTimeout = function (fn, ms) { return window.__qaST(fn, ms === 1280 ? 9000 : ms); };
      let st = document.getElementById('qaSlowCrit64');
      if (!st) { st = document.createElement('style'); st.id = 'qaSlowCrit64'; st.textContent = '.a1-dmg.crit{animation-duration:9s !important}.a1-dmg.crit::after{animation-duration:9s !important}'; document.head.appendChild(st); }
    }""")
    pg.evaluate("""() => {
      const A = window.A1, p = A.player;
      A.S.crit = 1; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.qaResetCooldowns();
      const a = window.__qaMobs[0], b = window.__qaMobs[1];
      if (a) { a.state = 'idle'; a.stunT = 1e9; a.pendingDmgT = 0; a.hp = a.maxHp; a.group.position.x = p.x + 1.72; a.group.position.z = p.z + 0.12; }
      if (b) { b.state = 'idle'; b.stunT = 1e9; b.pendingDmgT = 0; b.hp = b.maxHp; b.group.position.x = p.x + 8.4; b.group.position.z = p.z + 2.4; }
      p.yaw = Math.PI / 2; if (p.group) p.group.rotation.y = p.yaw;
      A.aimNearest();
    }""")
    pg.wait_for_timeout(120)
    pg.evaluate("() => { window.__shotBase = window.A1.hitfeelState().hits; window.__A1_TIME_SCALE = 0.42; const A = window.A1; A.S.crit = 1; A.aimNearest(); A.pressAttack('light'); }")
    cond = "(() => { const A = window.A1, sc = window.Act1World.scene; if (A.hitfeelState().hits <= window.__shotBase) return false; const sl = sc.children.filter(o => o.name === 'slashFx').pop(); if (!sl || !sl.material || !sl.material.uniforms || !sl.material.uniforms.uProg) return false; const u = sl.material.uniforms.uProg.value; return u >= 0.30 && u <= 0.86; })()"
    ok = wait_js(pg, cond, 150000, 'shot-freeze')
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
    pg.wait_for_timeout(80)
    state = pg.evaluate("""() => {
      const A = window.A1, sc = window.Act1World.scene, h = A.hitfeelState();
      const sl = sc.children.filter(o => o.name === 'slashFx').pop();
      const rings = sc.children.filter(o => o.name === 'HitShockwave' || o.name === 'ShockwaveRing').length;
      const parts = sc.children.filter(o => o.isMesh && o.material && o.material.color && o.material.color.getHexString && o.material.blending === window.THREE.AdditiveBlending && o.name !== 'slashFx' && o.name !== 'HitShockwave' && o.name !== 'ShockwaveRing' && o.name !== 'UltBeamOuter' && o.name !== 'UltBeamCore' && o.name !== 'UltGroundGlow').length;
      const e = document.querySelector('.a1-dmg.crit'); const cs = e ? getComputedStyle(e) : null; const bs = e ? getComputedStyle(e, '::before') : null;
      return { frozenOK: true, hits: h.hits, lastHit: h.lastHit, slashUProg: sl ? Math.round(sl.material.uniforms.uProg.value * 1000) / 1000 : null, slashEl: A.lastSlashFx && A.lastSlashFx.element, slashStyle: A.lastSlashFx && A.lastSlashFx.style, rings: rings, particles: parts, fxActive: h.fxActive, shake: h.shake, zoom: h.zoom, camFov: window.Act1World.cam.fov, dmgCrit: e ? { text: e.textContent, color: cs.color, fontSize: cs.fontSize, anim: cs.animationName, before: bs.content } : null, viewport: [window.innerWidth, window.innerHeight] };
    }""")
    pg.screenshot(path=path, timeout=150000)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; const A = window.A1; if (window.__qaCritOld != null) A.S.crit = window.__qaCritOld; }")
    pg.wait_for_timeout(100)
    return {'freeze': ok, 'state': state}


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 640, 'height': 360}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: on_console(errs, m))
        stage('goto')
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day&a1preload=0', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=240000, polling=300)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=30000)
        pg.wait_for_timeout(300)
        stage('wake-done')
        pg.evaluate("() => { const A = window.A1; A.forceQuest(0); if (!A.S.unlocked.attack) { A.S.unlocked.attack = true; A.updateHud(); } A.openDoor(); A.warp(2.6, 1.45); }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        assert wait_js(pg, "window.A1.debugState().mode === 'outdoor'", 120000, 'exit-outdoor'), 'exit door timeout'
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(500)
        stage('outdoor')
        okz = False
        for _ in range(240):
            okz = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
            if okz:
                break
            pg.wait_for_timeout(500)
        print('zoneTravel accepted:', okz, flush=True)
        assert wait_js(pg, "window.A1.debugState().mode === 'east'", 180000, 'mode-east'), 'east mode timeout'
        stage('mode-east')
        wait_js(pg, "window.A1.zoneState().east.ready === true", 15000, 'east-ready')
        wait_js(pg, "window.Act1World.villageInfo && true", 100, 'noop')
        pg.wait_for_timeout(250)
        stage('arena')
        pg.evaluate("""() => {
          const A = window.A1;
          if (!A.S.unlocked.skillBook) { A.showSkillBookNow(); A.closeSkillBookNow(true); }
          if (!A.S.unlocked.ult) { A.showRelicNow(); A.closeRelicNow(); }
          A.S.qaNoExp = true; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp;
          const p = A.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
          A.setCamYaw(0.62); A.setCamDist(11.5); A.qaResetCooldowns();
          window.__qaCritOld = A.S.crit; A.S.crit = 0;
        }""")
        pg.wait_for_timeout(600)
        sp = pg.evaluate("""() => {
          const p = window.A1.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
          const a = window.A1.spawnMob('dog', p.x + 1.9, p.z, 'east', 'young_wolf');
          const b = window.A1.spawnMob('dog', p.x + 2.9, p.z + 0.6, 'east', 'young_wolf');
          if (a) { a.maxHp = 6000; a.hp = 6000; a.stunT = 1e9; }
          if (b) { b.maxHp = 6000; b.hp = 6000; b.stunT = 1e9; }
          window.__qaMobs = [a, b];
          return { spawned: [!!a, !!b], ids: [a && a.aiId, b && b.aiId] };
        }""")
        probe['arena'] = sp
        pg.wait_for_timeout(400)
        stage('shots-desktop')
        pg.set_viewport_size({'width': 1440, 'height': 900})
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(700)
        shot_d = shoot(pg, os.path.join(DOWNLOADS, 'act1-hitfeel-vfx-desktop.png'))
        probe['shot_desktop'] = shot_d
        stage('shots-mobile')
        pg.set_viewport_size({'width': 844, 'height': 390})
        pg.evaluate("() => { const rs = document.documentElement.style; rs.setProperty('--safe-left', '59px'); rs.setProperty('--safe-right', '59px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', '21px'); window.dispatchEvent(new Event('resize')); try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(700)
        lay = pg.evaluate("() => window.A1.checkLayout()")
        shot_m = shoot(pg, os.path.join(DOWNLOADS, 'act1-hitfeel-vfx-mobile.png'))
        probe['shot_mobile'] = shot_m
        probe['mobile_layout'] = lay
        probe['console_errors'] = errs[:10]
        stage('done')
        ctx.close(); br.close()
    with open(PROBE_PATH, 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    sd = probe['shot_desktop']['state']; sm = probe['shot_mobile']['state']
    ok_d = sd['dmgCrit'] is not None and sd['slashUProg'] is not None and sd['rings'] >= 1 and sd['particles'] >= 6 and sd['shake']['amp'] == 0 and sd['zoom']['count'] == 0 and sd['viewport'] == [1440, 900]
    ok_m = sm['dmgCrit'] is not None and sm['slashUProg'] is not None and sm['rings'] >= 1 and sm['particles'] >= 6 and sm['shake']['amp'] == 0 and sm['zoom']['count'] == 0 and sm['viewport'] == [844, 390] and lay['overlaps'] == [] and lay['outOfViewport'] == []
    print('SHOT desktop ok=%s — %s' % (ok_d, json.dumps(sd, ensure_ascii=False)[:420]), flush=True)
    print('SHOT mobile ok=%s — %s' % (ok_m, json.dumps(sm, ensure_ascii=False)[:420]), flush=True)
    print('LAYOUT mobile: overlaps=%s oov=%s' % (lay['overlaps'], lay['outOfViewport']), flush=True)
    print('console errors:', errs[:6], flush=True)
    return 0 if (ok_d and ok_m and not errs) else 1


if __name__ == '__main__':
    raise SystemExit(main())
