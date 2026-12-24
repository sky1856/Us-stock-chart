#!/usr/bin/env python3
"""v4.7.1 전 액터 3D 교체 — 실화면 2컷 캡처(마을 + 던전 전투).
 - downloads/v47-all-3d-town.png : 마을 3D 동료(카엘라·레이븐) + 3D NPC(대장장이·연금술사·상인·길드장·주민·경비·AI 모험가) + 초코 여신
 - downloads/v47-all-3d-dungeon.png : 던전 1층 3D 영웅 + 3D 동료 + 3D 해골(전사·궁수·챔피언) 전투
SwiftShader 렌더가 느린 환경 대응: 대기·시뮬레이션 중에는 `dungeon.leave()` 로 rAF 를 멈춰 두고,
캡처 직전에만 `dungeon.enter(state)` 로 루프를 재개해 최신 프레임을 받는다.
사용: python3 qa/live_cap_all_actors_3d_v47.py
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = '/workspace/downloads'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Srv(socketserver.TCPServer):
    # 스레드 없는 순차 서버 + 큰 backlog — 모듈 100+ 동시 로드는 큐잉 후 순차 응답(컨테이너 스레드 고갈 안전)
    request_queue_size = 512
    allow_reuse_address = True


def start_server():
    srv = Srv(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def sj(pg, expr, arg=None):
    return pg.evaluate(expr, arg)


def freeze(pg):
    try:
        sj(pg, "() => { try { const d = window.__SW && window.__SW.dungeon; if (d && d.leave) d.leave(); } catch (e) {} }")
    except Exception:
        pass


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => {
            const cut = document.getElementById('dgCutscene'); if (cut && !cut.hidden) { document.getElementById('dgCutSkip').click(); return 'cut'; }
            const m = document.getElementById('dgModal'); if (m && !m.hidden) {
                const ch = m.querySelector('[data-dg-act=beat-choice]'); if (ch) { ch.click(); return 'choice'; }
                const nx = m.querySelector('[data-dg-act=beat-next]'); if (nx) { nx.click(); return 'beat'; }
            }
            return 'none';
        }""")
        if r == 'none':
            break
        pg.wait_for_timeout(90)


def boot(pg, base):
    pg.goto(base + '/medieval-guild/', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=120000)
    freeze(pg)
    sj(pg, "() => { const ts=document.getElementById('trailerSkip'); if (ts) ts.click(); const t=document.getElementById('trailerModal'); if (t && !t.hidden && ts) ts.click(); }")
    freeze(pg)
    if sj(pg, "() => !!(window.__SW.state.flags && window.__SW.state.flags.savedExists)"):
        sj(pg, "document.getElementById('csContinue').click()")
        pg.wait_for_timeout(600)
        freeze(pg)
    else:
        sj(pg, "() => { document.querySelector('.cs-class[data-class=warrior]')?.click(); document.querySelector('.cs-gbtn[data-gender=M]')?.click(); }")
        sj(pg, "() => { const i=document.getElementById('csNameInput'); if(i){ i.value='아셀'; i.dispatchEvent(new Event('input',{bubbles:true})); } }")
        sj(pg, "document.getElementById('csStart').click()")
        pg.wait_for_timeout(250)
    for _ in range(3):
        skip_overlays(pg)
        pg.wait_for_timeout(90)
    sj(pg, "() => { const b=document.querySelector('[data-dg-rotate-keep]'); const r=document.getElementById('dgRotate'); if (r && !r.hidden && b) b.click(); }")
    sj(pg, "() => { const S=window.__SW; if (S.state.phase !== 'DUNGEON') S.dispatch({type:'DUNGEON_TO_VILLAGE'}); }")
    pg.wait_for_timeout(120)
    skip_overlays(pg)
    freeze(pg)


def render_and_shoot(pg, name, frames=2):
    """dungeon.enter 로 rAF 재개 → 새 프레임 frames 장 이상 렌더 → 스크린샷 → 다시 leave."""
    f0 = sj(pg, "() => { const d = window.__SW.dungeon; d.enter(window.__SW.state); return d.debug().frames | 0; }")
    try:
        pg.wait_for_function("(f) => { const d = window.__SW.dungeon.debug(); return d && (d.frames | 0) >= f; }", arg=f0 + frames, timeout=120000)
    except Exception:
        pass
    pg.wait_for_timeout(250)
    path = os.path.join(OUT, name)
    ok = None
    for _ in range(3):
        try:
            pg.screenshot(path=path, timeout=30000)
            ok = path
            break
        except Exception:
            pg.wait_for_timeout(400)
    freeze(pg)
    return ok, sj(pg, "() => (window.__SW.dungeon.debug().frames | 0)")


def scene_brightness(path):
    try:
        from PIL import Image
        im = Image.open(path).convert('RGB').crop((240, 160, 1200, 760)).resize((180, 112))
        px = list(im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata())
        mx = max(max(q) for q in px)
        mn = sum(sum(q) for q in px) / (len(px) * 3)
        return mx, round(mn, 2)
    except Exception:
        return 255, 20


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'all'  # all | town | dungeon
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    out = {}
    t0 = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        pg = ctx.new_page()
        pg.set_default_timeout(180000)
        pg.on('pageerror', lambda e: errors.append('PAGEERR ' + str(e)[:240]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
        pg.on('response', lambda r: errors.append('HTTP %d %s' % (r.status, r.url[:120])) if r.status >= 400 else None)
        print('[boot] %.1fs' % (time.time() - t0), flush=True)
        boot(pg, base)
        print('[village] enter %.1fs phase=%s' % (time.time() - t0, sj(pg, "() => window.__SW.state.phase")), flush=True)

        if mode in ('all', 'town'):
            # 마을: 3D 동료(카엘라·레이븐) 합류 + 3D NPC·초코 여신이 함께 프레임에 들어오는 카메라 안전 자리로 이동
            sj(pg, """() => {
                const S = window.__SW; const s = S.state; const d = S.dungeon;
                s.rpg.dungeon.comp.joined.kaela = true; s.rpg.dungeon.comp.active = ['kaela'];
                s.rpg.dungeon.merc.roster = ['raven']; s.rpg.dungeon.merc.active = ['raven'];
                d.syncState(s);
                d.simulate(0.9);
            }""")
            spots = sj(pg, """() => {
                const d = window.__SW.dungeon; const dbg = d.debug();
                const pts = [{ x: 0, z: 0.5, w: 1.7, k: 'goddess' }]; // 초코 여신 성소(0,0)
                for (const n of dbg.actors3D.npcs) pts.push({ x: n.x, z: n.z, w: 1, k: n.kind });
                for (const u of dbg.aiUsers) pts.push({ x: u.x, z: u.z, w: 1, k: u.name || '' });
                const cands = [];
                for (let px = -6.5; px <= -1.5; px += 0.5) for (let pz = 2.5; pz <= 4.3; pz += 0.5) {
                    const lx = px * 0.82, lz = pz * 0.8 - 0.5;
                    let sc = 0, near = 0;
                    for (const p of pts) {
                        const dx = Math.abs(p.x - lx), dz = Math.abs(p.z - lz);
                        if (dx < 8.2 && dz < 6.6) { sc += p.w * (1 - (dx + dz) / 16); if (Math.hypot(p.x - px, p.z - pz) < 1.7) near += 1; }
                    }
                    if (Math.hypot(px, pz) < 2.8) continue; // 여신 성소 단상 위 회피
                    sc -= near * 0.6;
                    cands.push({ x: px, z: pz, sc: +sc.toFixed(3) });
                }
                cands.sort((a, b) => b.sc - a.sc);
                return { top: cands.slice(0, 3), pts: pts.map((p) => ({ x: p.x, z: p.z, k: p.k || '' })) };
            }""")
            out['town_spots'] = spots
            print('[town_spots] ' + str(spots['pts'])[:500], flush=True)
            best = None
            tries = list(spots['top']) + [{'x': -3.0, 'z': 4.2, 'fallback': True}]
            for cand in tries[:3]:
                sj(pg, "(c) => { const d = window.__SW.dungeon; d.setPlayerPos(c.x, c.z); d.simulate(0.65); }", cand)
                p, fr = render_and_shoot(pg, 'v47-all-3d-town.png', 2)
                mx, mn = scene_brightness(p)
                cand['brightMax'] = mx; cand['brightMean'] = mn; cand['frames'] = fr
                print('[town_try] ' + str(cand), flush=True)
                if mx >= 60:
                    best = cand
                    out['town_shot'] = p
                    break
            out['town_best'] = best
            dbg_t = sj(pg, "() => { const d=window.__SW.dungeon.debug(); return { floorId: d.floorId, actors3D: d.actors3D, choko: d.chokoGoddess && d.chokoGoddess.atlas ? { loaded: d.chokoGoddess.atlas.loaded, failed: d.chokoGoddess.atlas.failed, cells: d.chokoGoddess.atlas.cells, deg: d.chokoGoddess.atlas.deg } : null, player: d.player, frames: d.frames }; }")
            out['town_dbg'] = dbg_t
            print('[town] %.1fs shot=%s frames=%s' % (time.time() - t0, out.get('town_shot'), dbg_t.get('frames')), flush=True)

        if mode in ('all', 'dungeon'):
            # 던전 1층 — 3D 동료(카엘라·레이븐) 합류 후 전투
            sj(pg, "() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
            pg.wait_for_timeout(100)
            freeze(pg)
            skip_overlays(pg)
            sj(pg, """() => {
                const S = window.__SW; const s = S.state; const d = S.dungeon;
                s.rpg.dungeon.comp.joined.kaela = true; s.rpg.dungeon.comp.active = ['kaela'];
                s.rpg.dungeon.merc.roster = ['raven']; s.rpg.dungeon.merc.active = ['raven'];
                d.syncState(s);
                d.setPlayerPos(-4.2, 8.6);
                d.simulate(0.6);
                d.setAttackHeld(true);
                d.simulate(1.1);
            }""")
            p, fr = render_and_shoot(pg, 'v47-all-3d-dungeon.png', 2)
            out['dungeon_shot'] = p
            dbg_d = sj(pg, "() => { const d=window.__SW.dungeon.debug(); return { floorId: d.floorId, floor: d.floor, alive: d.alive, total: d.total, actors3D: d.actors3D, allies: d.allies, enemies: d.enemies.filter(e=>e.alive).slice(0,10), player: d.player, frames: d.frames }; }")
            out['dungeon_dbg'] = dbg_d
        out['errors'] = errors[:20]
        if out.get('dungeon_dbg'):
            print('[dungeon] %.1fs shot=%s frames=%s alive=%s' % (time.time() - t0, out.get('dungeon_shot'), out['dungeon_dbg'].get('frames'), out['dungeon_dbg'].get('alive')), flush=True)
            print('[dungeon_actors] ' + str(out['dungeon_dbg'].get('actors3D'))[:500], flush=True)
        print('[errors] ' + str(len(errors)) + ' ' + str(errors[:5]), flush=True)
        try:
            open('/workspace/tmp/a3d/cap_dbg_%s.json' % mode, 'w').write(json.dumps(out, ensure_ascii=False, indent=1, default=str))
        except Exception:
            pass
        ctx.close()
        b.close()
    srv.shutdown()
    need_town = mode in ('all', 'town'); need_dungeon = mode in ('all', 'dungeon')
    ok = ((not need_town) or bool(out.get('town_shot'))) and ((not need_dungeon) or bool(out.get('dungeon_shot'))) and len(errors) == 0
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
