#!/usr/bin/env python3
"""v4.3 boot smoke: console errors, 8-class LOD budgets, smooth stats, material codes, kit stats.

Run from any checkout (relative paths only):
    python3 smoke43.py            # boots ./dark-salt-3d-engine-v43.html
    python3 smoke43.py '?tier=mobile&smooth=0'   # optional query string

Needs a local headless Chromium with WebGL2 (SwiftShader ok) and `pip install requests websockets`.
Browser binary: $CHROME_BIN, else chromium/chromium-browser/google-chrome on PATH.
Exit code 0 only when boot OK · LOD ALL OK · console errors 0.
"""
import sys, os, asyncio, json, time, pathlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp

HTML = os.path.join(HERE, 'dark-salt-3d-engine-v43.html')
URL = pathlib.Path(HTML).as_uri() + (sys.argv[1] if len(sys.argv) > 1 else '')


async def job(b):
    t0 = time.time()
    await b.goto(URL)
    st = None
    for i in range(1600):
        await asyncio.sleep(0.5)
        st = await b.evaluate('window.__v4 ? {r:window.__v4.ready,e:window.__v4.error,p:window.__v4.progress} : null')
        if st and (st.get('r') or st.get('e')):
            break
    print('boot %.1fs' % (time.time() - t0), st, flush=True)
    if not st or not st.get('r'):
        print('BOOT FAIL', b.console_errors[:10], flush=True)
        err = await b.evaluate('window.__v4.error')
        print('v4 error:', str(err)[:1500])
        return False
    stats = await b.evaluate('window.__v4.getStats()')
    okAll = True
    for k, v in stats['perClass'].items():
        ok = 8000 <= v['lod'] <= 15000
        okAll = okAll and ok
        print('%-10s full %6d lod %6d lodOK %-5s meshes %d/%d parts %d' % (k, v['full'], v['lod'], ok, v['fullMeshes'], v['lodMeshes'], v['fullParts']))
    print('LOD ALL OK', okAll)
    sm = await b.evaluate('window.__v4.getSmoothStats()')
    print('SMOOTH enabled', sm['enabled'], 'calls', sm['calls'], 'moved', sm['movedVerts'], 'split', sm['splitVerts'], 'sharp', sm['sharpEdges'], 'smoothEdges', sm['smoothEdges'])
    print('  byTag', json.dumps(sm['byTag'], ensure_ascii=False))
    codes = await b.evaluate('window.__v4.getMaterialCodes()')
    for c, v in codes.items():
        print('  CODE %-13s %-10s bound %2d  %s' % (c, v['ko'], len(v['bound']), ','.join(v['bound'])))
    kit = await b.evaluate('window.__v4.getKitStats()')
    print('KIT stats', kit['stats'])
    for it in kit['items']:
        print('  %-8s %-14s tris %6d verts %6d meshes %2d mats %s' % (it['id'], it['en'], it['tris'], it['verts'], it['meshes'], it['mats']))
    errs = len(b.console_errors)
    print('console errors', errs, b.console_errors[:8], flush=True)
    ok = okAll and errs == 0
    print('SMOKE', 'PASS' if ok else 'FAIL')
    return ok


if __name__ == '__main__':
    ok = cdp.run(job, budget=280)
    sys.exit(0 if ok else 1)
