#!/usr/bin/env python3
"""《다크 솔트》 히어로 3D v4.3 모듈 스모크 — qa/hero3d.html (three r169 + hero3d_v43.js).

  python3 qa/hero3d_smoke.py [--mobile] [--shots-dir /workspace/downloads]

남녀 8직업 LOD 리그 조립·삼각형 예산(8k~15k)·검기 VFX 발동·dispose 해제·재생성·콘솔 에러 0을 확인한다.
"""
import argparse
import functools
import http.server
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


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mobile', action='store_true')
    ap.add_argument('--shots-dir', default='')
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    checks = []
    with sync_playwright() as p:
        ctx = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        vp = {'width': 844, 'height': 390} if args.mobile else {'width': 1280, 'height': 720}
        bctx = ctx.new_context(viewport=vp, device_scale_factor=1, is_mobile=args.mobile, has_touch=args.mobile)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:400]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
        pg.goto(f'{base}/medieval-guild/qa/hero3d.html', wait_until='load', timeout=60000)
        pg.wait_for_function('window.__H3 && (window.__H3.ok || window.__H3.error)', timeout=60000)
        err = pg.evaluate('window.__H3.error')
        if err:
            print('BOOT ERROR', err[:1000])
            return 1
        classes = [('warrior', 'M'), ('warrior', 'F'), ('archer', 'M'), ('archer', 'F'), ('mage', 'M'), ('mage', 'F'), ('assassin', 'M'), ('assassin', 'F')]
        for cls, g in classes:
            t0 = time.time()
            dbg = pg.evaluate('([c,g]) => { window.__H3.cameraSet(1.5, 1.9, 4.4, 1.0); return window.__H3.cls(c, g); }', [cls, g])
            dt = time.time() - t0
            ok_lod = 8000 <= dbg['tris'] <= 15000
            checks.append((f'{cls}/{g} LOD tris {dbg["tris"]} (8k~15k)', ok_lod and dbg['active'] and dbg['anim'] == 'idle'))
            print('%-9s %s tris %6d verts %6d meshes %2d build %6.0fms  %s' % (cls, g, dbg['tris'], dbg['verts'], dbg['meshes'], dbg['buildMs'], 'OK' if ok_lod else 'FAIL'), flush=True)
            if args.shots_dir:
                os.makedirs(args.shots_dir, exist_ok=True)
                pg.screenshot(path=os.path.join(args.shots_dir, f'hero3d-smoke-{cls}-{g}.png'), timeout=15000)
        # VFX: warrior attack frames
        pg.evaluate('window.__H3.cls("warrior", "M")')
        atk = pg.evaluate('window.__H3.attack(0.6, 30)')
        slash_on = any(f['slash'] for f in atk['frames'])
        checks.append(('warrior 공격 모션 + 3D 검기 VFX 활성', atk['debug']['attackOn'] and slash_on))
        print('attack frames', [f['t'] for f in atk['frames'][:8]], 'slashOn', slash_on, flush=True)
        if args.shots_dir:
            pg.evaluate('window.__H3.attack(0.6, 14)')
            pg.screenshot(path=os.path.join(args.shots_dir, 'hero3d-smoke-warrior-slash.png'), timeout=15000)
        # Equip mapping: legendary warrior
        eq = pg.evaluate('window.__H3.equip({ weaponKind: "greatsword", armorGrade: "legendary", helmKind: "horn", legendary: true })')
        checks.append(('전설 장비 5소켓 매핑', eq['equip']['R_SwordSocket'] == 'flame_sword' and eq['equip']['HelmetSocket'] == 'crown_helm' and eq['equip']['L_ShieldSocket'] == 'gold_kite_shield' and len(eq['items']) >= 5))
        print('equip items', eq['items'], flush=True)
        # dispose → recreate
        d = pg.evaluate('window.__H3.disposeAll()')
        rc = pg.evaluate('window.__H3.recreate()')
        checks.append(('dispose 해제·재생성', d['disposed'] > 0 and rc['active'] and 8000 <= rc['tris'] <= 15000))
        print('dispose', d, 'recreate tris', rc['tris'], flush=True)
        print('console errors', len(errors), errors[:6])
        ctx.close()
    srv.shutdown()
    failed = [c for c in checks if not c[1]]
    for name, ok in checks:
        print(('PASS ' if ok else 'FAIL ') + name)
    print('TOTAL %d/%d PASS · errors %d' % (len(checks) - len(failed), len(checks), len(errors)))
    return 0 if (not failed and not errors) else 1


if __name__ == '__main__':
    sys.exit(main())
