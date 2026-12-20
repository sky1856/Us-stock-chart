#!/usr/bin/env python3
"""v4.3 boot smoke: console errors, 8-class LOD budgets, smooth stats (ON vs ?smooth=0),
material codes, kit items.

Run from any checkout (relative paths only):
    python3 smoke43.py                       # boots ./dark-salt-3d-engine-v43.html
    python3 smoke43.py '?tier=mobile'        # optional query string for the default boot

Needs a local headless Chromium with WebGL2 (SwiftShader ok) and `pip install requests websockets`.
Browser binary: $CHROME_BIN, else chromium/chromium-browser/google-chrome on PATH.

FAIL conditions (checked, not just printed):
  - boot not ready / console errors or exceptions
  - perClass keys are not exactly the 8 expected classes, or any LOD out of 8,000..15,000
    (or full <= lod / non-positive)
  - material codes missing any of the 8 STD codes or a code has 0 bound materials
  - kit missing any of the 6 items / not built / 0 tris
  - default boot smoothing OFF or 0 calls / 0 moved / 0 split / 0 sharp edges
  - ?smooth=0 boot still smoothing ON or movedVerts > 0 (crease-split normals may still run)
Exit code 0 only on PASS.
"""
import sys, os, asyncio, json, time, pathlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp

HTML = os.path.join(HERE, 'dark-salt-3d-engine-v43.html')
BASE_URL = pathlib.Path(HTML).as_uri()
EXTRA = sys.argv[1] if len(sys.argv) > 1 else ''
if EXTRA and not EXTRA.startswith('?'):
    EXTRA = '?' + EXTRA
URL = BASE_URL + EXTRA


def _smooth_off_url(extra):
    """Same query as the default boot plus smooth=0 (replacing any smooth value)."""
    if not extra:
        return BASE_URL + '?smooth=0'
    parts = [p for p in extra.lstrip('?').split('&') if p and not p.startswith('smooth=')]
    parts.append('smooth=0')
    return BASE_URL + '?' + '&'.join(parts)


SMOOTH_OFF_URL = _smooth_off_url(EXTRA)

EXPECTED_CLASSES = ['warrior', 'archer', 'mage', 'assassin', 'fwarrior', 'farcher', 'fmage', 'fassassin']
EXPECTED_CODES = ['STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS']
EXPECTED_KIT = ['wall', 'gate', 'brazier', 'rock', 'pine', 'grass']
LOD_MIN, LOD_MAX = 8000, 15000


async def wait_ready(b, label, budget_s=200):
    t0 = time.time()
    st = None
    for i in range(int(budget_s / 0.5)):
        await asyncio.sleep(0.5)
        st = await b.evaluate('window.__v4 ? {r:window.__v4.ready,e:window.__v4.error,p:window.__v4.progress} : null')
        if st and (st.get('r') or st.get('e')):
            break
    print('[%s] boot %.1fs' % (label, time.time() - t0), st, flush=True)
    return bool(st and st.get('r')), st


async def job(b):
    fails = []

    def check(ok, msg):
        print('  %s  %s' % ('PASS' if ok else 'FAIL', msg), flush=True)
        if not ok:
            fails.append(msg)

    # ── 1) default boot (smoothing ON) ─────────────────────────────────────
    await b.goto(URL)
    ok, st = await wait_ready(b, 'default')
    if not ok:
        err = await b.evaluate('window.__v4.error')
        print('v4 error:', str(err)[:1500])
        print('SMOKE FAIL: boot')
        return False

    stats = await b.evaluate('window.__v4.getStats()') or {}
    per = stats.get('perClass') or {}
    print('perClass keys:', sorted(per.keys()))
    check(set(per.keys()) == set(EXPECTED_CLASSES),
          'perClass has exactly the 8 expected classes (%s)' % ','.join(EXPECTED_CLASSES))
    for k in EXPECTED_CLASSES:
        v = per.get(k) or {}
        full, lod = v.get('full', 0), v.get('lod', 0)
        okc = (LOD_MIN <= lod <= LOD_MAX) and full > lod and v.get('fullMeshes', 0) > 0 and v.get('lodMeshes', 0) > 0
        check(okc, '%-10s full %6d lod %6d meshes %s/%s parts %s' % (
            k, full, lod, v.get('fullMeshes'), v.get('lodMeshes'), v.get('fullParts')))

    sm = await b.evaluate('window.__v4.getSmoothStats()') or {}
    print('SMOOTH(default)', json.dumps({k: sm.get(k) for k in ('enabled', 'calls', 'movedVerts', 'splitVerts', 'sharpEdges', 'smoothEdges')}, ensure_ascii=False))
    print('  byTag', json.dumps(sm.get('byTag'), ensure_ascii=False))
    check(sm.get('enabled') is True, 'default smoothing enabled=True')
    check((sm.get('calls') or 0) > 0, 'default smoothing calls > 0 (%s)' % sm.get('calls'))
    check((sm.get('movedVerts') or 0) > 0, 'default smoothing movedVerts > 0 (%s)' % sm.get('movedVerts'))
    check((sm.get('splitVerts') or 0) > 0, 'default smoothing splitVerts > 0 (%s)' % sm.get('splitVerts'))
    check((sm.get('sharpEdges') or 0) > 0, 'default smoothing sharpEdges > 0 (%s)' % sm.get('sharpEdges'))

    codes = await b.evaluate('window.__v4.getMaterialCodes()') or {}
    check(set(codes.keys()) == set(EXPECTED_CODES), 'material codes are exactly the 8 STD codes (%s)' % ','.join(EXPECTED_CODES))
    for c in EXPECTED_CODES:
        v = codes.get(c) or {}
        bound = v.get('bound') or []
        check(len(bound) > 0, 'CODE %-13s %-8s bound %d  %s' % (c, v.get('ko', ''), len(bound), ','.join(bound)))

    kit = await b.evaluate('window.__v4.getKitStats()') or {}
    kit_stats = kit.get('stats') or {}
    items = kit.get('items') or []
    ids = sorted(it.get('id') for it in items)
    print('KIT stats', kit_stats, 'ids', ids)
    for it in items:
        print('  %-8s %-14s tris %6d verts %6d meshes %2d mats %s' % (
            it.get('id'), it.get('en'), it.get('tris', 0), it.get('verts', 0), it.get('meshes', 0), it.get('mats')))
    check(len(items) == 6 and set(ids) == set(EXPECTED_KIT), 'kit has the 6 expected items (%s)' % ','.join(EXPECTED_KIT))
    check(kit_stats.get('built') is True, 'kit built=True')
    check((kit_stats.get('tris') or 0) > 0, 'kit tris > 0 (%s)' % kit_stats.get('tris'))
    check(all((it.get('tris') or 0) > 0 for it in items), 'every kit item tris > 0')
    check(all(not str(it.get('id', '')).startswith('unknown') for it in items), 'no placeholder kit items')

    errs = len(b.console_errors)
    print('console errors (default)', errs, b.console_errors[:8], flush=True)
    check(errs == 0, 'default boot console errors == 0')

    # ── 2) ?smooth=0 boot (smoothing OFF) ──────────────────────────────────
    b.console_errors.clear()
    await b.goto(SMOOTH_OFF_URL)
    ok2, st2 = await wait_ready(b, 'smooth=0')
    check(ok2, 'smooth=0 boot ready')
    if ok2:
        sm2 = await b.evaluate('window.__v4.getSmoothStats()') or {}
        print('SMOOTH(?smooth=0)', json.dumps({k: sm2.get(k) for k in ('enabled', 'calls', 'movedVerts', 'splitVerts', 'sharpEdges', 'smoothEdges')}, ensure_ascii=False))
        check(sm2.get('enabled') is False, 'smooth=0 enabled=False')
        check((sm2.get('movedVerts') or 0) == 0, 'smooth=0 movedVerts == 0 (%s)' % sm2.get('movedVerts'))
        check(sm.get('movedVerts', 0) > (sm2.get('movedVerts') or 0), 'default movedVerts > smooth=0 movedVerts (smoothing actually applied only when ON)')
        errs2 = len(b.console_errors)
        print('console errors (smooth=0)', errs2, b.console_errors[:8], flush=True)
        check(errs2 == 0, 'smooth=0 boot console errors == 0')

    print('checks done: %d failed' % len(fails), flush=True)
    if fails:
        print('SMOKE FAIL:')
        for f in fails:
            print('  -', f)
        return False
    print('SMOKE PASS')
    return True


if __name__ == '__main__':
    ok = cdp.run(job, budget=280)
    sys.exit(0 if ok else 1)
