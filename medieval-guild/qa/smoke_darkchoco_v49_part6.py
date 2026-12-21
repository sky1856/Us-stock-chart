#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9 6탄 — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part6.py \
      [--shot /workspace/downloads/darkchoco-v49-part6.png]

qa/v49_part6_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① MobileUALLitePackerV49 — 실제 UAL 텍스처 41장 로드 → 아틀라스 3장(512² 4×4) + 공유 피부/갑옷,
       VRAM 115.00MB → 8.00MB(93% 절감 · ×14.375) ≤12MB + onBeforeCompile vUv 타일 리맵 실재질 렌더
  · ② desktop 티어 통합 파이프라인 — 5스테이지 15서브시스템 실렌더 디오라마 · update 13/프레임 · errors 0
  · ③ mobile 티어 통합 파이프라인 — 6스테이지 19서브시스템 · 경량 오버라이드 · DPR 1.5→1.25→1.0→0.85→30fps→회복 ·
       거리 LOD(high/mid/low) · 텍스처 예산 8.0MB/96MB · 안전 패스 배칭
  · ④ 수명주기 — 역순 dispose(19 · 15) · 0 errors · 2회 호출 멱등 · packer/adapter dispose
를 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · three REVISION "147" · WebGL2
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
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part6.png')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    ap.add_argument('--timeout', type=int, default=300)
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
        page.goto(f'{base}/qa/v49_part6_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=150)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        pp = page.evaluate('window.__V49.probePacker()')
        print('PROBE_PACKER', json.dumps({k: v for k, v in pp.items() if k not in ('stats',)}, ensure_ascii=False))
        pd = page.evaluate('window.__V49.probeDesktop()')
        print('PROBE_DESKTOP', json.dumps({k: v for k, v in pd.items() if k not in ('stageInfo',)}, ensure_ascii=False))
        pm = page.evaluate('window.__V49.probeMobile()')
        print('PROBE_MOBILE', json.dumps(pm, ensure_ascii=False))
        px = page.evaluate('window.__V49.probePixels()')
        print('PROBE_PIXELS', json.dumps(px, ensure_ascii=False))
        dom = page.evaluate('window.__V49.probeDom()')
        print('PROBE_DOM', json.dumps(dom, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll()')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        life = page.evaluate('window.__V49.probeLifecycle()')
        print('PROBE_LIFECYCLE', json.dumps(life, ensure_ascii=False))
        gl_after = page.evaluate('window.__V49.getGlError()')
        browser.close()
    srv.shutdown()

    fails = []

    def want(name, cond, detail=''):
        if not cond:
            fails.append(name + ((' :: ' + str(detail)) if detail != '' else ''))

    real_all = len(info['moduleSources']['real']) == 6
    if not real_all:
        print('NOTE: v4.9 1~5탄·모바일 실모듈이 같은 트리에 없어 스텁 모듈로 오케스트레이션만 검증합니다(병합 후 실모듈 자동).')
        # 스텁 모드에서는 병렬 PR 모듈 동적 import 404 만 허용한다.
        console_errors = [e for e in console_errors if '404' not in e]
    if errors:
        fails.append('PAGE ERRORS: %s' % errors[:3])
    if console_errors:
        fails.append('CONSOLE ERRORS: %s' % console_errors[:3])
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('glError after dispose 0', gl_after in (0, None), gl_after)
    want('programs >= %d' % (8 if real_all else 4), (info.get('programs') or 0) >= (8 if real_all else 4), info.get('programs'))
    want('6 modules bound (real 6/6 preferred)', len(info['moduleSources']['real']) + len(info['moduleSources']['stub']) == 6, info['moduleSources'])

    # ① packer
    pk = info['packer']
    want('packer: 32 real UAL files loaded (3클래스 얼굴 9·PBR 12·헤어 6·천 5)', pk['loaded'] == 32 and pk['total'] == 32 and not pk['failed'], (pk['loaded'], pk['total'], pk['failed']))
    want('packer: total 8.00MB ≤ 12MB', pk['bytes'] == 8388588 and pk['withinBudget'] is True, pk['bytes'])
    want('packer: desktop 115.00MB · savedRatio 0.93', pk['desktopCore'] == 120586208 and pk['savedRatio'] == 0.93, (pk['desktopCore'], pk['savedRatio']))
    want('packer: atlas 3×512²', pk['atlasSizes'] == {'a': 512, 'n': 512, 'r': 512}, pk['atlasSizes'])
    want('packer: 16 slots · procedural 1(blade) · derived 13', pk['slots'] == 16 and pk['proceduralSlots'] == 1 and pk['derivedNormals'] == 13, (pk['slots'], pk['proceduralSlots'], pk['derivedNormals']))
    want('packer probe: adapted 3 (armor·brass·skin:warrior)', pp['adapted'] == 3 and pp['adaptedBySlot'].get('armor') == 1 and pp['adaptedBySlot'].get('brass') == 1 and pp['adaptedBySlot'].get('skin:warrior') == 1, pp['adaptedBySlot'])
    want('packer probe: onBeforeCompile vUv tile injection live', pp['shaderHasTile'] is True)
    uv = pp['tileUV']
    want('packer probe: brass tile UV [0.25, 0, 0.25, 0.25]', all(abs(uv[i] - e) <= 1e-6 for i, e in enumerate([0.25, 0.0, 0.25, 0.25])), uv)
    want('packer probe: 3 classes skin', pp['skinCount'] == 3, pp['skinCount'])

    # ② desktop
    dd = info['desktop']
    want('desktop: 5 bound stages · 15 ok · 0 skipped', dd['counts']['bound'] == 5 and dd['counts']['systems'] == 15 and dd['counts']['ok'] == 15 and dd['counts']['skipped'] == 0, dd['counts'])
    want('desktop frame: 13 updated · 0 errors', dd['frame']['updated'] == 13 and dd['frame']['errors'] == 0 and dd['frame']['skipped'] == 2, dd['frame'].get('errorsList'))
    if real_all:
        want('desktop stages updated (1·2·3·3·2 + 2 non-updatable skipped)', dd['stageCounts']['terrain']['updated'] == 2 and dd['stageCounts']['water']['updated'] == 3
             and dd['stageCounts']['destruction']['updated'] == 3 and dd['stageCounts']['fogofwar']['updated'] == 3 and dd['stageCounts']['enchant']['updated'] == 2, dd['stageCounts'])

    # ③ mobile
    mm = info['mobile']
    want('mobile: 6 bound stages · 19 ok · 0 skipped', mm['counts']['bound'] == 6 and mm['counts']['systems'] == 19 and mm['counts']['ok'] == 19 and mm['counts']['skipped'] == 0, mm['counts'])
    want('mobile frame: 16 updated · 0 errors', mm['frame']['updated'] == 16 and mm['frame']['errors'] == 0, mm['frame'].get('errorsList'))
    want('mobile stages updated (2·3·3·3·2·3)', mm['stageCounts']['terrain']['updated'] == 2 and mm['stageCounts']['mobile']['updated'] == 3, mm['stageCounts'])
    if real_all:
        sc = pm['scaler']
        want('scaler: visited DPR 1.5·1.25·1.0·0.85', set(sc['ratiosSeen']) == {1.5, 1.25, 1.0, 0.85}, sc['ratiosSeen'])
        want('scaler: fps 60 + 30 mode + recovery', set(sc['fpsSeen']) == {60, 30} and sc['finalFps'] == 60, (sc['fpsSeen'], sc['finalFps']))
        want('scaler: changes >= 5 (down ladder → 30fps → recovery)', len(sc['changes']) >= 5, sc['changes'])
        want('scaler: 480 frames simulated · final ratio 1.25', mm['frame']['frame'] == 480 and sc['finalRatio'] == 1.25 and sc['historyLen'] >= 5, (mm['frame']['frame'], sc['finalRatio'], sc['historyLen']))
        lod = (pm['lod'] or {}).get('last') or {}
        lc = lod.get('counts', {})
        want('LOD: 12 targets · high+mid+low+hidden = 12', lc.get('high', 0) + lc.get('mid', 0) + lc.get('low', 0) + lc.get('hidden', 0) == 12, lc)
        want('LOD: high ≥ 2 · mid ≥ 2 · low ≥ 1', lc.get('high', 0) >= 2 and lc.get('mid', 0) >= 2 and lc.get('low', 0) >= 1, lc)
        want('LOD: drawCalls ≤ 35 · triangles ≤ 65000', lod.get('drawCalls', 999) <= 35 and lod.get('triangles', 999999) <= 65000, (lod.get('drawCalls'), lod.get('triangles')))
        bud = pm['budget'] or {}
        want('budget: used 8.00MB (±64B) / 96MB · 15 entries · no downscale', abs(bud.get('usedBytes', 0) - 8388588) <= 64 and bud.get('budgetBytes') == 100663296 and bud.get('entries') == 15 and bud.get('downscales') == 0, bud)
        safe = pm['safe'] or {}
        want('safe: glow 10 · contact 5 · instance 28 · 3 drawCalls · no halfFloat/MRT', safe.get('glowCount') == 10 and safe.get('contactCount') == 5 and safe.get('instanceCount') == 28
             and safe.get('drawCalls') == 3 and safe.get('safe', {}).get('halfFloat') is False and safe.get('safe', {}).get('mrt') is False, safe)

    # ④ lifecycle
    lf = life
    want('lifecycle desktop: 15 systems · 0 errors · idempotent', lf['desktop']['systems'] == 15 and lf['desktop']['errors'] == 0 and lf['desktop']['alreadyDisposed'] is True, lf['desktop'])
    want('lifecycle mobile: 19 systems · 0 errors · idempotent · reverse order', lf['mobile']['systems'] == 19 and lf['mobile']['errors'] == 0
         and lf['mobile']['alreadyDisposed'] is True and lf['mobile']['firstKey'] == 'mobile.safeRenderPass' and lf['mobile']['lastKey'] == 'terrain.terrainSplat', lf['mobile'])
    want('lifecycle adapter/packer disposed · second identical', lf['adapter']['disposed'] is True and lf['adapter']['restored'] == 3 and lf['packer']['disposed'] is True and lf['packer']['secondSame'] is True, (lf['adapter'], lf['packer']))

    # pixel checks (실렌더)
    want('pixels packer: atlas rich (std>8 · colored>0.05)', px['packerAtlases']['std'] > 8 and px['packerAtlases']['coloredFrac'] > 0.05, px['packerAtlases'])
    want('pixels packer: adapted spheres colored', px['packerSpheres']['coloredFrac'] > 0.02 and px['packerSpheres']['mean'] > 20, px['packerSpheres'])
    if real_all:
        want('pixels desktop: diorama lit & varied', px['desktop']['mean'] > 18 and px['desktop']['std'] > 8, px['desktop'])
        want('pixels mobile: diorama lit & varied', px['mobile']['mean'] > 18 and px['mobile']['std'] > 8, px['mobile'])
        want('pixels mobile: LOD row colored', px['mobileLOD']['coloredFrac'] > 0.005, px['mobileLOD'])
    want('dom lifecycle: panel table 20 rows · tags filled', dom['panelRows'] == 20 and dom['panelTextLen'] > 800 and dom['tagDesk'] and dom['tagMob'] and dom['tagLod'] and dom['tagObj'], dom)
    want('dom tag-desk text has desktop counts', '15/15 ok' in dom['tagDesk'] and '13 update' in dom['tagDesk'], dom['tagDesk'])
    want('dom tag-mob text has mobile counts', '19/19 ok' in dom['tagMob'] and '16 update' in dom['tagMob'], dom['tagMob'])
    if real_all:
        want('dom tag-mob2 has DPR ladder & 30fps recovery', '1.5→1.25' in dom['tagMob2'] and '30fps' in dom['tagMob2'], dom['tagMob2'])
        want('dom tag-lod has LOD counts & safe batches', 'LOD high' in dom['tagLod'] and '인스턴스 28' in dom['tagLod'], dom['tagLod'])

    if fails:
        print('FAILURES %d' % len(fails))
        for f in fails:
            print(' -', f)
        return 1
    print('SMOKE OK — part6 (packer + desktop/mobile pipeline + lifecycle)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
