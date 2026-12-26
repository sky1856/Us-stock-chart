#!/usr/bin/env python3
"""act1.html — 12시 필살기 《등불 심판의 낙하》 반투명 빛기둥 재검수 캡처 (2026-12-26).

  박지훈 님 지시: "필살기 투명빛으로" · "지금 너무 과하다"
    · 불투명 흰 원기둥 → 반투명 황금/호박빛 그라디언트 기둥(바깥 0.20 · 코어 0.30 · 바닥 반사광 0.26,
      AdditiveBlending · depthWrite false · 위아래 페이드) — 기둥 안 주인공 실루엣이 그대로 비쳐 보인다
    · 화면 섬광(#a1UltFlash) 최대 알파 0.95 → 0.22 은은한 1회
    · 충격파 링·불티·치명타 107 팝업은 유지

  산출:
    /workspace/downloads/act1-ult-transparent-desktop.png   1440×900 — 발동 순간(빛기둥 + 충격파 + 107 치명타 + 주인공 실루엣)
    /workspace/work/act1_ult_transparent_probe.json         실측 프로브
"""
import functools, http.server, json, os, re, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-ulttrans')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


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
    request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def results_add(results, name, ok, detail=''):
    results.append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:240])


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(os.path.dirname(ROOT))
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    results = []; probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        pg.wait_for_timeout(600)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=15000)
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=12000)
        except Exception:
            pass
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=20000)
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=20000)
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        pg.wait_for_timeout(200)
        pg.evaluate("() => document.getElementById('popOk').click()")
        pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=8000)
        pg.wait_for_timeout(350)
        pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=30000)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(400)
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)

        # 여신의 등불 수령 → 12시 필살기 해금 (QA 직접 지급 훅)
        rel = pg.evaluate("() => { const open = window.A1.showRelicNow(); window.A1.closeRelicNow(); window.A1.qaSetUltGauge(100); return { open: open, relic: window.A1.relicState() }; }")
        probe['relic'] = rel
        results_add(results, 'ult-unlocked-gauge-100', rel['relic']['owned'] and rel['relic']['ultUnlocked'] and rel['relic']['ready'], json.dumps(rel['relic'], ensure_ascii=False)[:200])

        # 2026-12-26 — 사냥터 전투 몹은 동쪽 사냥터 존(east_field)에만 있다(마을 안전지대 필드 몹 0) → 존 전환 후 초원 빈터에서 촬영
        for _ in range(60):
            okz = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
            if okz:
                break
            pg.wait_for_timeout(250)
        pg.wait_for_function("() => window.A1.debugState().mode === 'east'", timeout=90000, polling=300)
        try:
            pg.wait_for_function("() => window.A1.zoneState().east.ready === true", timeout=120000, polling=400)
        except Exception:
            pass
        pg.wait_for_timeout(600)
        # 동쪽 초원 빈터 — 열린 바닥 · 건물 가림 없음
        pg.evaluate("() => { const p = window.A1.player; p.x = 34.5; p.z = 1.5; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); }")
        pg.wait_for_timeout(900)
        # 적 2마리 — 이번 필살기 한 방에 죽지 않게 내구도만 올림 · 치명타율 0 고정(데미지 107 결정론)
        spawn = pg.evaluate("""() => {
          const p = window.A1.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;   // +X (동쪽)
          const a = window.A1.spawnMob('dog', p.x + 1.9, p.z, 'east', 'young_wolf');
          const b = window.A1.spawnMob('dog', p.x + 2.6, p.z + 0.5, 'east', 'young_wolf');
          if (a) { a.maxHp = 4000; a.hp = 4000; }
          if (b) { b.maxHp = 4000; b.hp = 4000; }
          window.__qaMobs = [a, b];
          window.__qaCritOld = window.A1.S.crit; window.A1.S.crit = 0;
          window.A1.qaSetFlashMs(900);   // 헤드리스 슬로모 캡처에서 몹 피격 섬광이 보이도록
          return { spawned: [!!a, !!b], pos: { x: p.x, z: p.z }, mobs: [a && [a.homeX, a.homeZ], b && [b.homeX, b.homeZ]] };
        }""")
        probe['spawn'] = spawn
        pg.wait_for_timeout(350)
        # CSS 섬광 최대값 실측 샘플러 + 슬로모(시간 0.18×)
        pg.evaluate("""() => {
          window.__qaFlashPeak = 0; window.__qaFlashFrames = 0;
          (function smp() { const f = document.getElementById('a1UltFlash'); const o = parseFloat(getComputedStyle(f).opacity) || 0; if (o > window.__qaFlashPeak) window.__qaFlashPeak = o; window.__qaFlashFrames++; if (window.__qaFlashFrames < 200) requestAnimationFrame(smp); })();
          /* 캡처 지연 보정 — 치명타·필살기 데미지 팝업(1250ms)이 스크린샷까지 남도록 타이머만 늘린다(기존 타격감 QA 와 같은 방식) */
          window.__qaST = window.setTimeout;
          window.setTimeout = function (fn, ms) { return window.__qaST(fn, ms === 1250 ? 9000 : ms); };
          const st = document.createElement('style'); st.id = 'qaSlowUltDmg';
          st.textContent = '.a1-dmg.ult,.a1-dmg.crit{animation-duration:9s !important}';
          document.head.appendChild(st);
        }""")
        before = pg.evaluate("() => ({ hits: window.A1.hitfeelState().hits, ults: window.A1.hitfeelState().ults, frames: window.A1.debugState().frames })")
        cast = pg.evaluate("() => { window.__A1_TIME_SCALE = 1; window.A1.aimNearest(); const ok = window.A1.pressSkill(3); return { ok: ok, gauge: window.A1.S.ultGauge, frames0: window.A1.debugState().frames }; }")
        pg.wait_for_function("(n) => window.A1.hitfeelState().hits > n", arg=before['hits'], timeout=8000, polling=20)
        # 빛기둥 페이드가 차오른 순간(uFade ≥ 0.75)을 잡아 그 프레임에서 시간을 멈춘다
        pg.wait_for_function("() => { const s = window.A1.ultFxState(); const o = s.fx.filter(function (x) { return x.name === 'UltBeamOuter'; })[0]; return !!o && o.uFade >= 0.75; }", timeout=15000, polling=15)
        st1 = pg.evaluate("""() => { window.__A1_TIME_SCALE = 0; const h = window.A1.hitfeelState(); return {
          fx: window.A1.ultFxState(), dmgUlt: Array.from(document.querySelectorAll('.a1-dmg.ult')).map(n => n.textContent),
          dmgCrit: Array.from(document.querySelectorAll('.a1-dmg.crit')).map(n => n.textContent),
          ults: h.ults, gauge: h.gauge, zoom: h.zoom, lastHit: h.lastHit, flashPeak: window.__qaFlashPeak,
          flashCls: document.getElementById('a1UltFlash').className, toasts: Array.from(document.querySelectorAll('#a1Toast .a1-toast')).map(n => n.textContent.replace(/\\s+/g, ' ').trim()),
          hero: { visible: !!(window.A1.player.group && window.A1.player.group.visible), rigReady: !!(window.A1.player.heroRig && window.A1.player.heroRig.ready) }
        }; }""")
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-ult-transparent-desktop.png'), timeout=120000)
        st2 = pg.evaluate("() => ({ fx: window.A1.ultFxState(), frames: window.A1.debugState().frames, flashPeak: window.__qaFlashPeak })")
        probe['cast'] = {'cast': cast, 'at_shot': st1, 'after_shot': st2}
        pg.evaluate("() => { window.__A1_TIME_SCALE = 1; window.A1.S.crit = window.__qaCritOld; if (window.__qaST) window.setTimeout = window.__qaST; const st = document.getElementById('qaSlowUltDmg'); if (st) st.remove(); }")
        try:
            pg.wait_for_function("() => window.A1.ultFxState().fx.length === 0", timeout=30000, polling=100)
        except Exception:
            pass
        after = pg.evaluate("() => ({ fx: window.A1.ultFxState(), frames: window.A1.debugState().frames })")
        probe['after'] = after

        fx = st1['fx']['fx']
        beams = [x for x in fx if x.get('kind') == 'ultBeam']
        names = {x.get('name') for x in beams}
        outer = next((x for x in beams if x.get('name') == 'UltBeamOuter'), None)
        core = next((x for x in beams if x.get('name') == 'UltBeamCore'), None)
        glow = next((x for x in beams if x.get('name') == 'UltGroundGlow'), None)
        rings = [x for x in fx if x.get('kind') == 'ringBig']
        PROBE_NAMES = {'UltBeamOuter', 'UltBeamCore', 'UltGroundGlow'}
        results_add(results, 'ult-cast-aoe-gaugespend', cast['ok'] is True and cast['gauge'] == 0 and st1['ults'] == 1 and st1['lastHit']['kind'] == 'ult' and st1['lastHit']['crit'] is True and len(st1['dmgUlt']) >= 1 and '107' in st1['dmgUlt'],
                    'gauge=%s ults=%s dmgUlt=%s lastHit=%s' % (cast['gauge'], st1['ults'], st1['dmgUlt'][:4], json.dumps(st1['lastHit'], ensure_ascii=False)[:160]))
        results_add(results, 'ult-beam-three-layers-shader', names == PROBE_NAMES and outer and core and glow and outer['uOpacity'] <= 0.22 and core['uOpacity'] <= 0.32 and glow['uOpacity'] <= 0.28,
                    json.dumps([{k: x.get(k) for k in ('name', 'uOpacity', 'uFade', 'colorA', 'colorB', 't', 'dur')} for x in beams], ensure_ascii=False)[:300])
        results_add(results, 'ult-beam-translucent-additive-nodepthwrite', all(x['transparent'] is True and x['depthWrite'] is False and x['blending'] == 2 for x in beams) and (not any(x.get('kind') == 'beam' for x in fx)),
                    'blending=%s depthWrite=%s old opaque beam present=%s' % ([x['blending'] for x in beams], [x['depthWrite'] for x in beams], any(x.get('kind') == 'beam' for x in fx)))
        gold = {'ffd678', 'ffb347', 'ffe2a0', 'ffc25a', 'ff9a3c'}
        cols = set()
        for x in beams:
            cols.add((x.get('colorA') or '').replace('#', '')); cols.add((x.get('colorB') or '').replace('#', ''))
        results_add(results, 'ult-beam-warm-gold-amber-colors', cols <= gold and all((x.get('colorA') or '') != '#ffffff' and (x.get('colorB') or '') != '#ffffff' for x in beams), 'colors=%s' % sorted(cols))
        results_add(results, 'ult-rings-amber-gold-subtle', len(rings) == 2 and all(r['opacity'] <= 0.6 for r in rings) and all((r.get('color') or '') in ('#ffd27a', '#ff9a4a') for r in rings), json.dumps(rings, ensure_ascii=False)[:200])
        bg = (st1['fx']['flash'] or {}).get('bg') or ''
        alphas = [float(a) for a in re.findall(r'rgba\([^)]*?,\s*([0-9.]+)\)', bg)]
        results_add(results, 'ult-flash-css-soft-max-0.22', bool(alphas) and max(alphas) <= 0.24 and max(alphas) >= 0.16 and (st1['fx']['flash'] or {}).get('anim') in ('a1UltFlash', 'none'),
                    'max_alpha=%s alphas=%s anim=%s' % (max(alphas) if alphas else None, alphas, (st1['fx']['flash'] or {}).get('anim')))
        results_add(results, 'ult-flash-single-pulse', st1['flashCls'] in ('is-on', '') and st2['fx']['flash']['cls'] in ('is-on', ''),
                    'cls@shot=%s cls@after=%s peak_opacity=%s' % (st1['flashCls'], st2['fx']['flash']['cls'], st1['flashPeak']))
        results_add(results, 'ult-fx-clears-after-duration', len(after['fx']['fx']) == 0, 'remaining=%d' % len(after['fx']['fx']))
        probe['console_errors'] = errs
        results_add(results, 'console-errors-zero', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False)[:260])

        json.dump({'results': results, 'probe': probe}, open(os.path.join(WORK, 'act1_ult_transparent_probe.json'), 'w'), ensure_ascii=False, indent=1)
        passed = sum(1 for r in results if r['ok']); failed = [r['name'] for r in results if not r['ok']]
        print('\n========== act1 ULT TRANSPARENT QA: %d PASS / %d FAIL ==========' % (passed, len(results) - passed))
        if failed:
            print('FAILED:', failed)
        br.close()


if __name__ == '__main__':
    main()
