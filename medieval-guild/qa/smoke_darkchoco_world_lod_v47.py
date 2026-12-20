#!/usr/bin/env python3
"""darkchoco_world_lod_v47 미리보기 스모크 — qa/world_lod_v47_preview.html (1920×1080, Playwright · 실제 Three.js r147 WebGL2).

  python3 qa/smoke_darkchoco_world_lod_v47.py [--shots-dir /workspace/downloads]

페이지 안에서 실제 모듈(darkchoco_world_lod_v47.js)과 실제 three r147(tools/darkchoco-v4/vendor/three.min.js)로
  · 120×120m(24m 청크 5×5) 맵에 나무 640 · 바위 320 · 석주 240 = 1,200개 소품 (3풀 × 3 LOD = 최대 9콜)
  · createChunkWorld: 모서리 9청크 → +1칸 +3로드/0언로드(히스테리시스 ring 3 유지) → 중앙 25청크
      → 모서리 9언로드/16유지 → 왕복 깜박임 0 · 같은 청크 no-op · 비유한 좌표 무시
  · createInstancedLodPool × 3풀: LOD0/1/2 3단계 렌더 · 프러스텀/거리/비활성 청크 컬링 분할 합계 1,200
      · InstancedMesh.count == stats · zero-allocation(같은 stats/배열 참조) · 상한 초과 거부 · dispose 멱등
  · createFoliageAndRockLayer (추가 지시 "풀·돌·바람·흙"): 바람에 흔들리는 3장 교차 블레이드 풀포기 InstancedMesh(1콜)
      · 길가·석주 밑 이끼 바위 InstancedMesh(1콜) · 바람 먼지 Points(1콜) · r147 ShaderLib 실물 셰이더 주입 대조
      · 지면 흙길 + 자갈 점
을 검증해 window.__CL47.checks 를 모은다.
모든 체크 PASS + renderer.info.render.calls 실측(목표 ≤ 15콜, 11개 위치 스윕 최대값 포함) + 콘솔/페이지 에러 0 이면
1컷(darkchoco-world-lod-v47-preview.png)을 저장하고 0으로 종료한다.
"""
import argparse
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
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))  # work/gh-darkchoco-chunk-lod-v47
PAGE = '/medieval-guild/qa/world_lod_v47_preview.html'
SHOT_NAME = 'darkchoco-world-lod-v47-preview.png'
CALL_BUDGET = 15


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots-dir', default='/workspace/downloads')
    ap.add_argument('--out', default='')
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
        )
        bctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1)
        pg = bctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:600]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:600]) if m.type == 'error' else None)
        pg.goto(base + PAGE, wait_until='load', timeout=60000)
        pg.wait_for_function('window.__CL47 && (window.__CL47.ready || window.__CL47.error)', timeout=120000)
        err = pg.evaluate('window.__CL47.error')
        if err:
            print('BOOT ERROR:', err[:3000])
            browser.close()
            return 1
        # HUD/루프가 한두 프레임 더 그려지도록
        pg.wait_for_function('window.__CL47.frames >= 2', timeout=30000)
        time.sleep(0.3)
        res = pg.evaluate(
            '({ checks: window.__CL47.checks, stats: window.__CL47.stats, frames: window.__CL47.frames,'
            '   moduleId: window.__CL47.moduleId, moduleVersion: window.__CL47.moduleVersion,'
            '   renderer: (function(){ try { const c = document.createElement("canvas"); const g = c.getContext("webgl2");'
            '     const d = g.getExtension("WEBGL_debug_renderer_info"); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : "webgl2"; } catch (e) { return "n/a"; } })() })'
        )
        checks = res['checks']
        stats = res['stats']
        passed = sum(1 for c in checks if c['ok'])
        for c in checks:
            print(('PASS ' if c['ok'] else 'FAIL ') + c['name'] + (('  [' + str(c['detail']) + ']') if c.get('detail') else ''))
        print('PREVIEW CHECKS %d/%d' % (passed, len(checks)))
        print('MODULE %s v%s' % (res['moduleId'], res['moduleVersion']))
        print('RENDERER ' + str(res['renderer']))
        print('STATS ' + json.dumps(stats, ensure_ascii=False))
        print('FRAMES %s' % res['frames'])

        fol = stats.get('foliage') or {}
        calls_ok = isinstance(stats.get('calls'), int) and stats['calls'] <= CALL_BUDGET
        sweep_ok = isinstance(stats.get('maxCalls'), int) and stats['maxCalls'] <= CALL_BUDGET
        total_ok = stats.get('total') == 1200
        split_ok = (stats.get('visible', 0) + stats.get('culledFrustum', 0) + stats.get('culledDistance', 0)
                    + stats.get('culledInactive', 0)) == 1200
        lod_ok = (stats.get('lod0', 0) > 0 and stats.get('lod1', 0) > 0 and stats.get('lod2', 0) > 0)
        inst_ok = (stats.get('activeInstances', 0) + stats.get('culledInactive', -1) == 1200
                   and stats.get('activeInstances', 0) > 600 and stats.get('activeChunks') == 16)
        foliage_ok = (fol.get('grass', 0) >= 900 and fol.get('rock', 0) >= 300 and fol.get('dust', 0) == 420
                      and fol.get('drawCalls') == 3 and fol.get('grassTris', 0) > 0 and fol.get('uTime', 0) > 0)
        calls_match = stats.get('calls') == stats.get('visibleLodMeshes', -1) + 2 + 3
        print('CALLS %s (budget ≤ %d) · SWEEP_MAX %s · TOTAL %s · SPLIT_OK %s · LOD3 %s · INST_OK %s'
              % (stats.get('calls'), CALL_BUDGET, stats.get('maxCalls'), stats.get('total'), split_ok, lod_ok, inst_ok))
        print('FOLIAGE grass=%s rock=%s dust=%s drawCalls=%s · CALLS_MATCH %s'
              % (fol.get('grass'), fol.get('rock'), fol.get('dust'), fol.get('drawCalls'), calls_match))

        os.makedirs(args.shots_dir, exist_ok=True)
        shot = os.path.join(args.shots_dir, SHOT_NAME)
        pg.screenshot(path=shot, timeout=60000)
        size = os.path.getsize(shot) if os.path.exists(shot) else 0
        print('SHOT %s (%d bytes)' % (shot, size))
        if args.out:
            with open(args.out, 'w', encoding='utf-8') as f:
                json.dump({'checks': checks, 'stats': stats}, f, ensure_ascii=False, indent=1)
        browser.close()
    srv.shutdown()

    if errors:
        print('CONSOLE/PAGE ERRORS:')
        for e in errors:
            print('  ' + e)
        return 1
    if not len(checks) or passed != len(checks):
        return 1
    if not (calls_ok and sweep_ok and total_ok and split_ok and lod_ok and inst_ok and foliage_ok and calls_match):
        print('STATS ASSERT FAILED (calls=%s sweep=%s total=%s split=%s lod=%s inst=%s foliage=%s match=%s)'
              % (calls_ok, sweep_ok, total_ok, split_ok, lod_ok, inst_ok, foliage_ok, calls_match))
        return 1
    if size < 40000:
        print('SHOT TOO SMALL', size)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
