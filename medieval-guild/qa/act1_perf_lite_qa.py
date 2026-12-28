#!/usr/bin/env python3
#!/usr/bin/env python3
"""1막 다크엔진 경량화 패스 — 구역별 전/후 실측 QA (헤드리스 Chromium · qa/act1_perf_lite_bench.html).

  python3 qa/act1_perf_lite_qa.py village,east_field            (medieval-guild 폴더에서)
  python3 qa/act1_perf_lite_qa.py village shot                  (전/후 스크린샷 포함)
  PERF_RS=0.5 PERF_VW=1280 PERF_VH=720 python3 qa/act1_perf_lite_qa.py village shot

구역: village · east_field · sunset_road · gate_hill_road · dungeon_wolf · dungeon_ore · dungeon_crypt · inn · well_secret
결과 JSON(기본 /workspace/work/perf_bench/results_<pid>.json) · 스크린샷(기본 /workspace/work/perf_bench/<zone>_<mode>.png)

각 (구역, 모드) 마다:
  · 본편과 같은 품질 인자(quality=high · shadows=1 · renderScale=0.25)로 구역 다크엔진 모듈을 단독 생성
  · 워밍업 3스텝(셰이더·그림자 맵) 뒤 10스텝 renderer.info(calls/tris) + GL draw*(그림자 패스 포함) 평균
  · 씬 텍스처 VRAM 추정 · act1_perf_lite 텍스처 다운스케일 누계
  · 모드 before = ?a1perf=0 (경량화 끔 · '전') / after = 기본(경량화 켬 · '후')
"""
import functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024']
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
_HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('PERF_REPO', os.path.dirname(os.path.dirname(_HERE)))
OUTDIR = os.environ.get('PERF_SHOTDIR', '/workspace/work/perf_bench')
RS = os.environ.get('PERF_RS', '0.25')
VW = int(os.environ.get('PERF_VW', '960'))
VH = int(os.environ.get('PERF_VH', '540'))
os.makedirs(OUTDIR, exist_ok=True)
ZONES = sys.argv[1].split(',')
SHOT = len(sys.argv) > 2 and sys.argv[2] == 'shot'
MEASURE = os.environ.get('PERF_MEASURE', '1') != '0'
MODES = os.environ.get('PERF_MODES', 'before,after').split(',')
TAG = {'village': 'village', 'east_field': 'east', 'sunset_road': 'road', 'gate_hill_road': 'road',
       'dungeon_wolf': 'interior', 'dungeon_ore': 'interior', 'dungeon_crypt': 'interior', 'inn': 'interior', 'well_secret': 'interior'}
T0 = time.time()
def TR(m): print('[bench +%.1fs] %s' % (time.time() - T0, m), flush=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


JSON_OUT = os.environ.get('PERF_BENCH_OUT', '/workspace/work/perf_bench/results_%d.json' % os.getpid())


def main():
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO)); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d/medieval-guild/qa/act1_perf_lite_bench.html' % port
    res = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        for zone in ZONES:
            for mode in MODES:
                key = '%s|%s' % (zone, mode)
                d = {'zone': zone, 'mode': mode}
                try:
                    ctx = br.new_context(viewport={'width': VW, 'height': VH}, device_scale_factor=1, user_agent=UA)
                    pg = ctx.new_page(); pg.set_default_timeout(120000)
                    errs = []
                    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
                    pg.on('console', lambda m: errs.append('c:' + m.text[:200]) if m.type == 'error' else None)
                    q = '?zone=%s&renderScale=%s&shadows=1' % (zone, RS)
                    if mode == 'before': q += '&a1perf=0'
                    t0 = time.time()
                    pg.goto(base + q, wait_until='domcontentloaded', timeout=120000)
                    pg.wait_for_function("() => window.__BENCH && (window.__BENCH.ready === true || window.__BENCH.error)", timeout=260000, polling=400)
                    d['load_s'] = round(time.time() - t0, 1)
                    err0 = pg.evaluate("() => window.__BENCH.error")
                    if err0: raise RuntimeError('bench error: ' + str(err0)[:300])
                    d['ready'] = True
                    if SHOT:
                        pg.evaluate("() => { const B = window.__BENCH; B.step(0.016); B.step(0.016); }")
                        pg.wait_for_timeout(300)
                        name = '%s_%s.png' % (zone, mode)
                        path = os.path.join(OUTDIR, name)
                        pg.screenshot(path=path)
                        d['shot'] = path
                        TR('shot ' + path)
                    if not MEASURE:
                        try: ctx.close()
                        except Exception: pass
                        res[key] = d
                        with open(JSON_OUT, 'w') as fo: json.dump(res, fo, ensure_ascii=False, indent=1)
                        continue
                    pg.evaluate("() => { window.Act1PerfLite.enableGLCount(true); }")
                    tag = TAG[zone]
                    # 워밍업 3스텝(셰이더 컴파일·그림자 맵 생성) 후 10스텝 실측
                    out = pg.evaluate("""([tag, n]) => { const P = window.Act1PerfLite, B = window.__BENCH;
                        for (let i = 0; i < 3; i++) B.step(0.016);
                        P.resetFrames();
                        for (let i = 0; i < n; i++) B.step(0.016);
                        const f = P.frames(tag, { lastN: n });
                        const tx = P.texStats();
                        return { frames: f, vram: P.vramOf(tag), tex: { source: tx.source, downscaled: tx.downscaled, small512: tx.small512, srcMB: tx.srcMB, capMB: tx.capMB, savedMB: tx.savedMB, byFile: tx.byFile },
                          rec: P.renderers().map(r => ({ id: r.canvasId, tags: r.tags, n: r.count, sp: r.shadowPassed, sk: r.shadowSkipped, sa: r.shadowAuto, se: r.shadowEnabled, pmax: r.programsMax, gl: r.last ? r.last.glCalls : null })),
                          stats: (function(){ try { const s = B.stats || {}; return { meshes: s.meshes, instanced: s.instanced, lights: s.lights, textures: s.textures, glb: s.glb || s.glbStatus || null, glbDone: !!s.glbDone }; } catch (e) { return null; } })(),
                          scene: { children: B.scene ? B.scene.children.length : 0, canv: [B.renderer.domElement.width, B.renderer.domElement.height] } }; }""", [tag, 10])
                    d.update(out)
                    d['errs'] = errs[:5]
                    if SHOT:
                        name = '%s_%s.png' % (zone, mode)
                        path = os.path.join(OUTDIR, name)
                        pg.evaluate("() => { const B = window.__BENCH; for (let i = 0; i < 2; i++) B.step(0.016); }")
                        pg.screenshot(path=path)
                        d['shot'] = path
                    try: ctx.close()
                    except Exception: pass
                    f = d.get('frames') or {}
                    gl = f.get('gl') or {}
                    TR('%s %s load=%ss calls=%s tris=%s | GL calls=%s (min %s max %s) tris=%s | shadowFrames=%s | vram=%sMB/%s tex down=%s saved=%sMB | progs=%s' % (
                        zone, mode, d.get('load_s'), f.get('calls'), f.get('tris'), gl.get('calls'), gl.get('callsMin'), gl.get('callsMax'), gl.get('tris'), f.get('shadowFrames'), (d.get('vram') or {}).get('mb'), (d.get('vram') or {}).get('textures'), (d.get('tex') or {}).get('downscaled'), (d.get('tex') or {}).get('savedMB'), f.get('programs')))
                    if errs: TR('  errs: ' + '; '.join(errs[:3])[:300])
                except Exception as e:
                    d['error'] = str(e)[:400]
                    TR('%s %s FAILED: %s' % (zone, mode, str(e)[:300]))
                res[key] = d
                try:
                    with open(JSON_OUT, 'w') as fo: json.dump(res, fo, ensure_ascii=False, indent=1)
                except Exception: pass
        try: br.close()
        except Exception: pass
    TR('saved ' + JSON_OUT)


if __name__ == '__main__':
    main()
