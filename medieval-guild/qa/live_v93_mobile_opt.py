#!/usr/bin/env python3
"""📱 ?v=93 — ASTRA 모바일 최적화 4종 실배선 헤드리스 WebGL2 스모크(로컬 worktree 서빙).

  python3 medieval-guild/qa/live_v93_mobile_opt.py

검증 (기본 정책 = 옵트인 OFF · ?astra_opt=1 실험 적용)
  A) 데스크톱(1440×900) 부트 기본(옵트인 전): flags.enabled=false · 계획/적용/GL/업로드 래핑 0(기존 경로)
  B) ?astra_opt=1 모바일(안드로이드 UA · touch · 844×390): applyActive=true · Post-FX 예산 적용 ≥ 1
     · 인스턴스 부분 업로드(range/prefix) 실제 flush 발생 · 프리워밍 예약 발생 · 에러 0
  C) ?astra_opt=1 데스크톱: 옵트인 실험 적용(예산 2000 · bloom high+fxaa+grade) · 풀 3종 추적 · 프리워밍 기록
  D) ?astra_opt=0 옵트아웃: flags.enabled=false · 계획/적용 0 · 풀 감싸지 않음(기존 경로)
  ※ 비용(µs)은 호스트 추정치이며 실제 GPU/실기기 절감은 이 스크립트로 증명하지 않는다.
"""
import functools
import http.server
import json
import os
import socketserver
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def skip_overlays(pg, n=30):
    quiet = 0
    for _ in range(n):
        r = pg.evaluate("""() => {
          const cut=document.getElementById('dgCutscene');
          if(cut && !cut.hidden){ const s=document.getElementById('dgCutSkip'); if(s){ s.click(); return 'cut'; } return 'cut-wait'; }
          const m=document.getElementById('dgModal');
          if(m && !m.hidden && getComputedStyle(m).display !== 'none'){
            const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){ nx.click(); return 'beat'; }
            const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ ch.click(); return 'choice'; }
            const btn=Array.from(m.querySelectorAll('button')).find(b=>/계속|닫기|확인|Continue/.test(b.textContent||'')); if(btn){ btn.click(); return 'btn'; }
            return 'modal-stuck';
          }
          return 'none';
        }""")
        if r == 'none':
            quiet += 1
            if quiet >= 4:
                break
        else:
            quiet = 0
        pg.wait_for_timeout(320)


def boot(pg, base, vw, vh, query=''):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/medieval-guild/' + query, wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=120000)
    pg.wait_for_timeout(900)
    try:
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(350)
        pg.evaluate("document.querySelector('.cs-sprite[data-class=warrior][data-gender=M]').click()")
        pg.wait_for_timeout(200)
        pg.evaluate("document.getElementById('csStart').click()")
        pg.wait_for_timeout(2200)
    except Exception as e:
        print('BOOT-CLICK-WARN', str(e)[:160], flush=True)
    for _ in range(3):
        skip_overlays(pg)
        pg.wait_for_timeout(800)
    pg.wait_for_function("document.getElementById('dgModal').hidden === true && document.getElementById('dgCutscene').hidden === true", timeout=30000)
    pg.wait_for_timeout(1200)


def wait_frames(pg, n=3, timeout_ms=40000):
    try:
        return pg.evaluate("""([n, ms]) => new Promise((res) => {
          let done = false; const finish = (v) => { if (!done) { done = true; res(v); } };
          setTimeout(() => finish('timeout'), ms);
          let k = 0; const tick = () => { k += 1; if (k >= n) finish('raf:' + k); else requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        })""", [n, timeout_ms])
    except Exception as e:
        return 'err:' + str(e)[:120]


def read_v93(pg):
    return pg.evaluate("""() => {
      const d = window.__SW.dungeon;
      let v = null, err = null;
      try { v = d.v93 ? d.v93() : null; } catch (e) { err = String(e && e.message || e); }
      const dbg = (() => { try { const q = d.debug(); return { theme: q.theme, floor: q.floor, postFx: q.postFx ? { fxaaPass: q.postFx.fxaaPass, iosLdrFxaa: q.postFx.iosLdrFxaa, grade: q.postFx.grade } : null }; } catch (e) { return null; } })();
      return { v, err, dbg };
    }""")


def summarize_v93(v):
    if not isinstance(v, dict):
        return 'no-v93'
    p = v.get('postfx') or {}
    g = v.get('gpu') or {}
    u = v.get('upload') or {}
    pw = v.get('prewarm') or {}
    lp = p.get('lastPlan') or {}
    li = p.get('lastInput') or {}
    return {
        'applyActive': v.get('applyActive'), 'flags': v.get('flags'),
        'postfx': {'runs': p.get('runs'), 'applied': p.get('applied'), 'reason': p.get('reason'), 'sig': p.get('appliedSignature'),
                   'input': {'cap': li.get('cap'), 'tier': li.get('tier'), 'budgetUs': li.get('budgetUs'), 'pressure': li.get('pressure'), 'basis': li.get('pressureBasis'), 'supported': li.get('supported')},
                   'plan': {'ok': lp.get('ok'), 'us': lp.get('us'), 'sel': [s.get('id') + ':' + s.get('level') for s in (lp.get('selection') or [])]}},
        'gpu': {'available': g.get('available'), 'reason': g.get('reason'), 'samples': g.get('samples'), 'pressure': g.get('pressure'), 'basis': g.get('pressureBasis')},
        'upload': {'pools': [(x.get('name'), x.get('capacity'), x.get('multi'), x.get('flushes'), x.get('ranges'), x.get('dirtySlots'), x.get('uploadedSlots'), x.get('fallbackFull')) for x in (u.get('pools') or [])],
                   'flushes': u.get('flushes'), 'last': u.get('last'), 'savedSlots': u.get('savedSlots'), 'fullFallbacks': u.get('fullFallbacks'), 'errors': u.get('errors')},
        'prewarm': {'runs': pw.get('runs'), 'requested': pw.get('requested'), 'planned': pw.get('planned'), 'avoided': pw.get('avoided'), 'enqueued': pw.get('enqueued'), 'rejected': pw.get('rejected'), 'skippedPlanned': pw.get('skippedPlanned'), 'last': pw.get('last')},
        'errs': v.get('errors'),
    }


def run_case(p, name, base, vw, vh, query, mobile=False, expect=None):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx_args = {'viewport': {'width': vw, 'height': vh}}
    if mobile:
        ctx_args.update({'user_agent': ANDROID_UA, 'has_touch': True, 'is_mobile': True, 'device_scale_factor': 2})
    ctx = browser.new_context(**ctx_args)
    pg = ctx.new_page()
    errors = []
    pg.on('console', lambda m: errors.append('console:' + m.text[:200]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror:' + str(e)[:200]))
    out = {'name': name}
    try:
        boot(pg, base, vw, vh, query)
        wait_frames(pg, 4)
        r = read_v93(pg)
        out['v93'] = summarize_v93(r.get('v'))
        out['readErr'] = r.get('err')
        out['dbg'] = r.get('dbg')
        out['errors'] = errors[:8]
    except Exception as e:
        out['exception'] = str(e)[:300]
        out['errors'] = errors[:8]
    finally:
        try:
            ctx.close(); browser.close()
        except Exception:
            pass
    return out, expect


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='all')
    args = ap.parse_args()
    only = args.only
    T0 = time.time()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    results = []
    fails = []

    def chk(cond, label):
        if not cond:
            fails.append(label)

    with sync_playwright() as p:
        # A) 데스크톱 기본(옵트인 전) — 완전 OFF(기존 경로 무변경)
        if only in ('all', 'desktop-default'):
            r, _ = run_case(p, 'desktop-default', base, 1440, 900, '', mobile=False)
            results.append(r)
            v = r.get('v93') or {}
            chk('exception' not in r, 'desktop-default: 부트 예외 없음')
            chk(len(r.get('errors') or []) == 0, 'desktop-default: 콘솔/페이지 에러 0')
            chk(v.get('flags', {}).get('enabled') is False, 'desktop-default: flags.enabled false(옵트인 전)')
            chk(v.get('postfx', {}).get('runs', 0) == 0 and v.get('postfx', {}).get('applied', 0) == 0, 'desktop-default: 계획/적용 0')
            chk(len(v.get('upload', {}).get('pools') or []) == 0, 'desktop-default: 인스턴스 풀 감싸지 않음')
            chk(v.get('gpu', {}).get('available') is False, 'desktop-default: GPU 샘플러 미오픈')

        # B) 모바일(안드로이드 UA · 터치 · 844×390) ?astra_opt=1 — 예산 계획 실제 적용(옵트인 실험)
        if only in ('all', 'mobile'):
            r2, _ = run_case(p, 'mobile-android', base, 844, 390, '?astra_opt=1', mobile=True)
            results.append(r2)
            v2 = r2.get('v93') or {}
            chk('exception' not in r2, 'mobile: 부트 예외 없음')
            chk(len(r2.get('errors') or []) == 0, 'mobile: 콘솔/페이지 에러 0')
            chk(v2.get('applyActive') is True, 'mobile: applyActive true(옵트인)')
            chk(v2.get('postfx', {}).get('applied', 0) >= 1, 'mobile: Post-FX 예산 적용 ≥ 1')
            chk(v2.get('postfx', {}).get('input', {}).get('tier') == 'mobile', 'mobile: tier mobile(예산 900 기준)')
            chk(len(v2.get('upload', {}).get('pools') or []) == 3, 'mobile: 인스턴스 풀 3종 추적')
            chk(v2.get('upload', {}).get('flushes', 0) >= 1, 'mobile: 인스턴스 부분 업로드 flush ≥ 1')
            chk(v2.get('prewarm', {}).get('enqueued', 0) >= 1, 'mobile: 프리워밍 대표 재질 예약 ≥ 1')

        # C) 데스크톱 ?astra_opt=1 — 옵트인 실험 적용(예산 2000 · 압력 0 이면 기존 화질과 동일 선택)
        if only in ('all', 'desktop-optin'):
            r4, _ = run_case(p, 'desktop-optin', base, 1440, 900, '?astra_opt=1', mobile=False)
            results.append(r4)
            v4 = r4.get('v93') or {}
            chk('exception' not in r4, 'desktop-optin: 부트 예외 없음')
            chk(len(r4.get('errors') or []) == 0, 'desktop-optin: 콘솔/페이지 에러 0')
            chk(v4.get('postfx', {}).get('applied', 0) >= 1, 'desktop-optin: 적용 ≥ 1')
            chk(v4.get('postfx', {}).get('plan', {}).get('ok') is True, 'desktop-optin: postFX 계획 ok')
            chk(len(v4.get('upload', {}).get('pools') or []) == 3, 'desktop-optin: 인스턴스 풀 3종 추적')
            chk(v4.get('prewarm', {}).get('runs', 0) >= 1, 'desktop-optin: 프리워밍 계획 실행')

        # D) ?astra_opt=0 — 옵트아웃 시 기존 경로
        if only in ('all', 'opt-out'):
            r3, _ = run_case(p, 'opt-out', base, 844, 390, '?astra_opt=0', mobile=True)
            results.append(r3)
            v3 = r3.get('v93') or {}
            chk('exception' not in r3, 'opt-out: 부트 예외 없음')
            chk(len(r3.get('errors') or []) == 0, 'opt-out: 콘솔/페이지 에러 0')
            chk(v3.get('flags', {}).get('enabled') is False, 'opt-out: flags.enabled false')
            chk(v3.get('postfx', {}).get('runs', 0) == 0 and v3.get('postfx', {}).get('applied', 0) == 0, 'opt-out: 계획/적용 0')
            chk(len(v3.get('upload', {}).get('pools') or []) == 0, 'opt-out: 인스턴스 풀 감싸지 않음')

    print(json.dumps({'only': only, 'elapsed_s': round(time.time() - T0, 1), 'results': results, 'fails': fails}, ensure_ascii=False, indent=1))
    if fails:
        print('\nFAIL ' + str(len(fails)))
        for f in fails:
            print(' - ' + f)
        raise SystemExit(1)
    print('\nLIVE v93 SMOKE PASS (' + only + ')')
    srv.shutdown()


if __name__ == '__main__':
    main()
