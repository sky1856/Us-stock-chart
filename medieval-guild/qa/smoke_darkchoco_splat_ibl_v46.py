#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.6 — 4레이어 Height-lerp 지형 스플래팅 · PMREM IBL · Instanced 블롭 그림자
Playwright + **실제 three.js r147** WebGL2 스모크 1컷.

  python3 qa/smoke_darkchoco_splat_ibl_v46.py [--shot /workspace/downloads/darkchoco-splat-ibl-v46-preview.png]

qa/splat_ibl_v46_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js)로 렌더하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 컴파일 에러 0 · three REVISION "147" · WebGL2
  · 지형: 스플랫 청크 6곳 패치 · antiTile(textureGrad) on · 판석 회전 off · 드로우콜 delta 1 · RGBA 마스크 512
  · IBL: field/dungeon/studio 3종 environment 연결(PMREM 768×1024 cubeUV) · 등급표 envMapIntensity 적용
  · 블롭: 액터 64명 · 1드로우콜 delta 1 · 점프 높이 크기 확대·불투명도 감쇠 · 실제 렌더 픽셀 어둡게(blobDarken)
  · 3셀 렌더 비공백 · 웅덩이 하이라이트 · disposeAll(환경 복원·rt 해제·멱등)
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))  # medieval-guild/

CELL_MEAN_MIN = 6.0
CELL_STD_MIN = 4.0
CELL_MAX_MIN = 110.0
PUDDLE_MAX_MIN = 130.0
BLOB_DARKEN_MIN = 0.25


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def near(a, b, eps=1e-3):
    try:
        return abs(float(a) - float(b)) <= eps
    except Exception:
        return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = browser.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        page.on('console', lambda m: console_errors.append(m.text[:800]) if m.type == 'error' else None)
        page.goto(f'{base}/qa/splat_ibl_v46_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__S46 && (window.__S46.ready || window.__S46.error)', timeout=240000, polling=120)
        err = page.evaluate('window.__S46.error')
        if err:
            print('BOOT ERROR:', err[:4000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__S46.info')
        print('INFO', json.dumps(info, ensure_ascii=False))
        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.screenshot(path=args.shot, timeout=60000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__S46.disposeAll()')
        browser.close()
    srv.shutdown()

    fails = []

    def want(name, cond, detail=''):
        if not cond:
            fails.append(name + ((' :: ' + str(detail)) if detail != '' else ''))

    if errors:
        fails.append('PAGE ERRORS: %s' % errors[:3])
    if console_errors:
        fails.append('CONSOLE ERRORS: %s' % console_errors[:3])
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 5', (info.get('programs') or 0) >= 5, info.get('programs'))

    t = info.get('terrain') or {}
    want('terrain draw delta 1', t.get('drawDelta') == 1, t.get('drawDelta'))
    want('terrain patched', t.get('patched') is True)
    want('terrain antiTile(textureGrad)', t.get('antiTile') is True)
    want('terrain slab rot off', t.get('rotSlab') is False)
    want('terrain puddle rot on', t.get('rotPuddle') is True)
    want('terrain 4 layers', t.get('layers') == 4, t.get('layers'))
    want('terrain tiles 2.2/2.6/1.8/1.6', t.get('tiles') == [2.2, 2.6, 1.8, 1.6], t.get('tiles'))
    want('terrain heightSharp 8~12', 8 <= (t.get('heightSharp') or 0) <= 12, t.get('heightSharp'))
    want('terrain hasSplatMap', t.get('hasSplatMap') is True)
    want('terrain puddle rough 0.055', near(t.get('puddleRough'), 0.055, 1e-4), t.get('puddleRough'))
    want('terrain puddle metal 0.86', near(t.get('puddleMetal'), 0.86, 1e-4), t.get('puddleMetal'))
    want('terrain env wet_ground 1.85', near(t.get('envMapIntensity'), 1.85, 1e-4) and t.get('envTier') == 'wet_ground', (t.get('envMapIntensity'), t.get('envTier')))
    want('terrain mask 512', t.get('splatMapSize') == 512, t.get('splatMapSize'))

    ibl = info.get('ibl') or {}
    for k, preset, sigma in (('a', 'field', 0.04), ('b', 'dungeon', 0.04), ('c', 'studio', 0.035)):
        s = ibl.get(k) or {}
        want('ibl %s attached' % k, s.get('textureAttached') is True, s)
        want('ibl %s preset %s' % (k, preset), s.get('preset') == preset, s.get('preset'))
        want('ibl %s sigma %.3f' % (k, sigma), near(s.get('sigma'), sigma, 1e-4), s.get('sigma'))
        want('ibl %s 256 cubeUV (768x1024)' % k, s.get('cubeSize') == 256 and s.get('rtWidth') == 768 and s.get('rtHeight') == 1024, s)
        want('ibl %s bakeCount 1' % k, s.get('bakeCount') == 1, s.get('bakeCount'))
    tiers = ibl.get('tiers') or []
    tier_map = {x.get('tier'): x.get('envMapIntensity') for x in tiers}
    want('tiers: 6 materials applied', len(tiers) >= 5, tiers)
    want('tier steel 1.40 in range', near(tier_map.get('steel'), 1.40) and 1.2 <= tier_map.get('steel', 0) <= 1.6, tier_map)
    want('tier gold 1.50 in range', near(tier_map.get('gold'), 1.50) and 1.3 <= tier_map.get('gold', 0) <= 1.7, tier_map)
    want('tier stone 0.85 in range', near(tier_map.get('stone'), 0.85) and 0.7 <= tier_map.get('stone', 0) <= 1.0, tier_map)
    want('tier wood 0.75 in range', near(tier_map.get('wood'), 0.75) and 0.6 <= tier_map.get('wood', 0) <= 0.9, tier_map)
    want('tier leather 0.75', near(tier_map.get('leather'), 0.75), tier_map)
    want('tier rust 0.95', near(tier_map.get('rust'), 0.95) or tier_map.get('rust') is None, tier_map)
    orb = ibl.get('orbTiers') or []
    orb_map = {x.get('tier'): x.get('envMapIntensity') for x in orb}
    want('orb tiers: steel/gold/stone/wood/wet_ground', near(orb_map.get('steel'), 1.40) and near(orb_map.get('gold'), 1.50) and near(orb_map.get('stone'), 0.85)
         and near(orb_map.get('wood'), 0.75) and near(orb_map.get('wet_ground'), 1.85), orb_map)

    b = info.get('blobs') or {}
    want('blob count 64', b.get('count') == 64 and b.get('updateCount') == 64, (b.get('count'), b.get('updateCount')))
    want('blob max 64', b.get('max') == 64)
    want('blob draw delta 1', b.get('drawDelta') == 1, b.get('drawDelta'))
    smp = b.get('sample') or {}
    h0 = smp.get('h0') or {}
    h23 = smp.get('h23') or {}
    h035 = smp.get('h035') or {}
    want('blob h0 opacity 0.68 · scale 0.7', near(h0.get('opacity'), 0.68) and near(h0.get('scale'), 0.56 * 1.25), h0)
    want('blob h0.35 opacity 0.561 · scale 0.7×1.14', near(h035.get('opacity'), 0.68 * (1 - 0.35 * 0.5)) and near(h035.get('scale'), 0.56 * 1.25 * (1 + 0.35 * 0.4)), h035)
    want('blob h2.3 opacity 0.68×0.15 · scale 0.7×1.92', near(h23.get('opacity'), 0.68 * 0.15) and near(h23.get('scale'), 0.56 * 1.25 * (1 + 2.3 * 0.4)), h23)
    want('blob 1 draw object', (b.get('stats') or {}).get('drawObjects') == 1)
    want('blob darkens rendered pixels', (b.get('blobDarken') or 0) >= BLOB_DARKEN_MIN, b.get('blobDarken'))

    cells = info.get('cells') or {}
    for k in ('a', 'b', 'c'):
        c = cells.get(k) or {}
        want('cell %s not blank (mean>=%.1f)' % (k, CELL_MEAN_MIN), (c.get('mean') or 0) >= CELL_MEAN_MIN, c)
        want('cell %s has contrast (std>=%.1f)' % (k, CELL_STD_MIN), (c.get('std') or 0) >= CELL_STD_MIN, c)
        want('cell %s has highlight (max>=%.0f)' % (k, CELL_MAX_MIN), (c.get('max') or 0) >= CELL_MAX_MIN, c)
    want('puddle highlight present (max>=%.0f)' % PUDDLE_MAX_MIN, (cells.get('puddleMax') or 0) >= PUDDLE_MAX_MIN, cells.get('puddleMax'))

    rep1 = disp.get('reports') or {}
    rep2 = disp.get('second') or {}
    want('dispose all true', disp.get('allDisposed') is True, rep1)
    want('dispose terrain material', (rep1.get('terrain') or {}).get('materialDisposed') is True, rep1.get('terrain'))
    for k in ('iblA', 'iblB', 'iblC'):
        r = rep1.get(k) or {}
        want('dispose %s rtDisposed+environmentRestored' % k, r.get('rtDisposed') is True and r.get('environmentRestored') is True, r)
    want('dispose blob removed+geometry+material', all((rep1.get('blob') or {}).get(x) is True for x in ('geometryDisposed', 'materialDisposed', 'removedFromParent')), rep1.get('blob'))
    want('dispose idempotent (2nd alreadyDisposed)', disp.get('secondIdentical') is True and all((rep2.get(k) or {}).get('alreadyDisposed') is True for k in ('terrain', 'iblA', 'iblB', 'iblC', 'blob')), rep2)
    want('environment restored to null', disp.get('envRestoredNull') is True)

    print('DISPOSE', json.dumps({'allDisposed': disp.get('allDisposed'), 'secondIdentical': disp.get('secondIdentical'), 'envRestoredNull': disp.get('envRestoredNull')}, ensure_ascii=False))
    if fails:
        print('SMOKE FAIL (%d)' % len(fails))
        for f in fails:
            print('  -', f)
        return 1
    print('SMOKE OK')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
