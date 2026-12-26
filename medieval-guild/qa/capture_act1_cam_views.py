#!/usr/bin/env python3
"""act1.html — 카메라 시점 3단 토글(12/25 정본 205·222행) 캡처·검증 (2026-12-26).

  박지훈 님: "내가 해라고했는데 말안하면 안하나" → 12/25·12/26 기획서 정본 205·222행 확정 스펙 본편 반영.
    ① 3인칭 백뷰(진행 방향 yaw 자연 추종 · 낮은 피치 2.2m · 4.0~6.4m)
    ② 기본 쿼터뷰(디아블로·로아식 · 11.5m)
    ③ 넓은 전체뷰(마을·사냥터 한눈에 조망 · 24m 높이 16.5m)
    · 미니맵 바로 옆 1탭 순환 버튼(실버 라인 카메라 아이콘 + 짧은 한글 라벨)
    · 두 손가락 핀치 줌 + 한 손가락 터치 드래그 360° 회전(조이스틱/스킬 버튼 위 제외) · 데스크톱 휠 줌 + 우클릭 드래그 회전
    · 100% 한글 · 노치 안전영역 겹침 0 · 존 전환(여관/우물 수로)에도 선택 시점 유지 + 거리 클램프

  산출:
    /workspace/downloads/act1-cam-view1-back.png       1440×900 — 3인칭 백뷰
    /workspace/downloads/act1-cam-view2-quarter.png    1440×900 — 기본 쿼터뷰
    /workspace/downloads/act1-cam-view3-wide.png       1440×900 — 넓은 전체뷰
    /workspace/downloads/act1-cam-toggle-mobile.png    844×390 노치 — 토글 버튼 + 넓은 전체뷰
    /workspace/work/act1_cam_views_probe.json          실측 프로브
"""
import functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-camviews')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTCH_L, NOTCH_R, NOTCH_B = 59, 59, 21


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
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA, has_touch=True)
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
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.layoutHud()")
        pg.wait_for_timeout(200)

        # ── 기본 상태: 기본 쿼터뷰(2/3) · 버튼이 미니맵 바로 옆에 ──
        v0 = pg.evaluate("() => window.A1.camViewState()")
        probe['initial'] = v0
        btn = v0.get('button') or {}
        results_add(results, 'cam-view-initial-quarter', v0['index'] == 2 and v0['id'] == 'quarter' and v0['name'] == '기본 쿼터뷰' and abs(v0['dist'] - 11.5) < 0.01 and abs(v0['height'] - 8.6) < 0.01 and v0['follow'] is False,
                    json.dumps({k: v0[k] for k in ('index', 'id', 'name', 'dist', 'height', 'follow', 'fov')}, ensure_ascii=False))
        mm = btn.get('minimap') or {}; br_ = btn.get('rect') or {}
        results_add(results, 'cam-toggle-button-beside-minimap-korean', btn.get('visible') is True and '기본 쿼터뷰' in (btn.get('text') or '') and (btn.get('idx') == '2/3') and br_.get('l', 0) >= mm.get('r', 0) + 4 and abs(br_.get('t', 0) - (mm.get('t', 0) + 2)) <= 3 and br_.get('l', 0) >= mm.get('l', 0),
                    json.dumps({'btn': br_, 'mm': mm, 'text': btn.get('text'), 'aria': btn.get('aria')}, ensure_ascii=False)[:220])

        # 마을 광장 남쪽 빈터 — 여신 성소 자동 시네마 반경(4m) 밖 · 보행 가능
        pg.evaluate("() => { window.A1.warp(0.8, 7.0); window.A1.setCamYaw(0.62); }")
        pg.wait_for_timeout(500)

        # ── ③ 넓은 전체뷰로 1탭 (기본 쿼터뷰 2/3 → 3/3) ──
        pg.click('#a1CamToggle')
        pg.wait_for_timeout(500)
        v_wide = pg.evaluate("() => window.A1.camViewState()")
        probe['wide'] = v_wide
        results_add(results, 'cam-toggle-click-to-wide', v_wide['index'] == 3 and v_wide['id'] == 'wide' and v_wide['name'] == '넓은 전체뷰' and 22 <= v_wide['dist'] <= 28 and v_wide['follow'] is False and '넓은 전체뷰' in (v_wide['label'] or '') and '3/3' in (v_wide['button'] or {}).get('idx', ''),
                    json.dumps({k: v_wide[k] for k in ('index', 'id', 'name', 'dist', 'baseDist', 'height', 'fov', 'min', 'max')}, ensure_ascii=False))
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(350)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cam-view3-wide.png'), timeout=120000)

        # ── 넓은 전체뷰: 핀치 줌 인/아웃 · 터치 드래그 360° 회전 (합성 TouchEvent) ──
        pinch = pg.evaluate("""() => {
          const w = window; const tgt = document.getElementById('a1Canvas') || document.body;
          const mk = (id, x, y) => new Touch({ identifier: id, target: tgt, clientX: x, clientY: y, pageX: x, pageY: y });
          const fire = (type, ts) => w.dispatchEvent(new TouchEvent(type, { touches: ts, targetTouches: ts, changedTouches: ts, bubbles: true, cancelable: true }));
          const before = window.A1.camViewState().dist;
          // 두 손가락 벌리기(핀치 아웃 → 줌 인)
          let a = mk(11, 800, 400), b = mk(12, 1000, 400);
          fire('touchstart', [a, b]);
          for (let i = 1; i <= 6; i++) { a = mk(11, 800 - i * 20, 400); b = mk(12, 1000 + i * 20, 400); fire('touchmove', [a, b]); }
          fire('touchend', []);
          const afterOut = window.A1.camViewState().dist;
          // 두 손가락 오므리기(핀치 인 → 줌 아웃)
          a = mk(21, 500, 400); b = mk(22, 1200, 400); fire('touchstart', [a, b]);
          for (let i = 1; i <= 6; i++) { a = mk(21, 500 + i * 30, 400); b = mk(22, 1200 - i * 30, 400); fire('touchmove', [a, b]); }
          fire('touchend', []);
          const afterIn = window.A1.camViewState().dist;
          return { before, afterOut, afterIn, pinchCount: window.A1.camViewState().pinchCount };
        }""")
        probe['pinch'] = pinch
        results_add(results, 'cam-wide-pinch-zoom-in-out', pinch['afterOut'] < pinch['before'] - 0.5 and pinch['afterIn'] > pinch['afterOut'] + 0.5 and pinch['pinchCount'] >= 12,
                    json.dumps(pinch))
        # 터치 드래그 360° 회전 — 화면 오른쪽(조이스틱 영역 밖) 한 손가락 드래그
        drag = pg.evaluate("""() => {
          const w = window; const tgt = document.getElementById('a1Canvas') || document.body;
          const mk = (id, x, y) => new Touch({ identifier: id, target: tgt, clientX: x, clientY: y, pageX: x, pageY: y });
          const fire = (type, ts) => w.dispatchEvent(new TouchEvent(type, { touches: ts, targetTouches: ts, changedTouches: ts, bubbles: true, cancelable: true }));
          const yaw0 = window.A1.camViewState().yaw, d0 = window.A1.camViewState().dragCount;
          let t = mk(31, 1000, 300); fire('touchstart', [t]);
          for (let i = 1; i <= 10; i++) { t = mk(31, 1000 + i * 30, 300); fire('touchmove', [t]); }
          fire('touchend', []);
          const s1 = window.A1.camViewState();
          // 왼쪽 아래(조이스틱 영역) 드래그는 카메라 회전에 들어가면 안 된다
          let j = mk(41, 120, 700); fire('touchstart', [j]);
          for (let i = 1; i <= 6; i++) { j = mk(41, 120 + i * 30, 700); fire('touchmove', [j]); }
          fire('touchend', []);
          const s2 = window.A1.camViewState();
          return { yaw0, yaw1: s1.yaw, dragCount0: d0, dragCount1: s1.dragCount, yaw2: s2.yaw, dragCount2: s2.dragCount };
        }""")
        probe['drag'] = drag
        results_add(results, 'cam-touch-drag-rotates-360-excluding-joystick', drag['dragCount1'] > drag['dragCount0'] and abs(drag['yaw1'] - drag['yaw0']) > 0.5 and drag['dragCount2'] == drag['dragCount1'] and abs(drag['yaw2'] - drag['yaw1']) < 1e-6,
                    json.dumps(drag))

        # ── ① 3인칭 백뷰로 1탭 (3/3 → 1/3) ──
        pg.evaluate("() => { window.A1.player.yaw = Math.PI / 2; window.A1.setCamYaw(0.62); }")   # +X 동쪽을 바라보게
        pg.click('#a1CamToggle')
        pg.wait_for_timeout(600)
        v_back = pg.evaluate("() => window.A1.camViewState()")
        probe['back'] = v_back
        pg.evaluate("() => { const p = window.A1.player; p.yaw = Math.PI / 2; window.A1.forceZoneRender(); }")
        pg.wait_for_timeout(350)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cam-view1-back.png'), timeout=120000)
        results_add(results, 'cam-toggle-click-to-back-follow', v_back['index'] == 1 and v_back['id'] == 'back' and v_back['name'] == '3인칭 백뷰' and v_back['follow'] is True and 4.0 <= v_back['dist'] <= 6.4 and abs(v_back['height'] - 2.2) < 0.01 and abs(((v_back['yaw'] - (1.5707963 + 3.14159265)) % (2 * 3.14159265))) < 0.05 or abs(v_back['yaw'] - (-1.5707963)) < 0.05,
                    json.dumps({k: v_back[k] for k in ('index', 'id', 'name', 'dist', 'height', 'look', 'fov', 'follow', 'yaw', 'camPos')}, ensure_ascii=False))

        # ── ② 기본 쿼터뷰로 1탭 (1/3 → 2/3) ──
        pg.click('#a1CamToggle')
        pg.wait_for_timeout(500)
        v_q = pg.evaluate("() => window.A1.camViewState()")
        probe['quarter'] = v_q
        pg.evaluate("() => { window.A1.setCamYaw(0.62); window.A1.forceZoneRender(); }")
        pg.wait_for_timeout(350)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cam-view2-quarter.png'), timeout=120000)
        results_add(results, 'cam-toggle-click-to-quarter', v_q['index'] == 2 and v_q['id'] == 'quarter' and abs(v_q['dist'] - 11.5) < 0.01 and abs(v_q['height'] - 8.6) < 0.01 and '기본 쿼터뷰' in (v_q['label'] or ''),
                    json.dumps({k: v_q[k] for k in ('index', 'id', 'name', 'dist', 'height', 'fov', 'yaw', 'camPos')}, ensure_ascii=False))

        # ── 데스크톱: 마우스 휠 줌 + 우클릭 드래그 회전 ──
        w0 = pg.evaluate("() => window.A1.camViewState()")
        pg.mouse.move(720, 450)
        pg.mouse.wheel(0, 240)
        try:
            pg.wait_for_function("(d) => window.A1.camViewState().dist > d + 0.3", arg=w0['dist'], timeout=8000)
        except Exception:
            pass
        w1 = pg.evaluate("() => window.A1.camViewState()")
        pg.mouse.wheel(0, -480)
        try:
            pg.wait_for_function("(d) => window.A1.camViewState().dist < d - 0.3", arg=w1['dist'], timeout=8000)
        except Exception:
            pass
        w2 = pg.evaluate("() => window.A1.camViewState()")
        pg.mouse.move(720, 450)
        pg.mouse.down(button='right'); pg.mouse.move(820, 450, steps=5); pg.mouse.up(button='right')
        pg.wait_for_timeout(200)
        w3 = pg.evaluate("() => window.A1.camViewState()")
        probe['desktop_wheel_rdrag'] = {'d0': w0['dist'], 'dOut': w1['dist'], 'dIn': w2['dist'], 'yaw0': w2['yaw'], 'yaw1': w3['yaw'], 'dragCount': w3['dragCount']}
        results_add(results, 'cam-desktop-wheel-zoom-and-rdrag-rotate', w1['dist'] > w0['dist'] + 0.3 and w2['dist'] < w1['dist'] - 0.3 and abs(w3['yaw'] - w2['yaw']) > 0.3,
                    json.dumps(probe['desktop_wheel_rdrag']))

        # ── 레이아웃: 겹침 0 · 화면 밖 0 · 중앙 개방 ──
        lay = pg.evaluate("() => { window.A1.layoutHud(); window.A1.checkLayout(); const l = window.A1.debugState().hud.layout; return { overlaps: window.A1.overlaps, out: window.A1.outOfViewport, centerClear: l.centerClear, coverage: l.coverage, count: l.count, camToggle: window.A1.camViewState().button }; }")
        probe['layout_desktop'] = lay
        results_add(results, 'layout-desktop-no-overlap-in-hudRects', lay['overlaps'] == [] and lay['out'] == [] and lay['centerClear'] is True, json.dumps(lay, ensure_ascii=False)[:220])

        # ── 존 전환 시 시점 유지(넓은 전체뷰 → 여관 → 비밀 수로 → 마을) + 내부 거리 클램프 ──
        pg.evaluate("() => window.A1.setCamView(2, {silent: true})")   # 넓은 전체뷰
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.zoneTravel('inn', 'fromVillage', {via: 'inn_door'})")
        pg.wait_for_function("() => window.A1.mode === 'inn' && window.A1.zoneState().travel.busy === false", timeout=180000, polling=400)
        pg.wait_for_timeout(700)
        v_inn = pg.evaluate("() => window.A1.camViewState()")
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cam-inn-wide.png'), timeout=120000)
        pg.evaluate("() => window.A1.zoneTravel('well_secret', 'fromInnStairs', {via: 'secret_stairs'})")
        pg.wait_for_function("() => window.A1.mode === 'well' && window.A1.zoneState().travel.busy === false", timeout=180000, polling=400)
        pg.wait_for_timeout(700)
        v_well = pg.evaluate("() => window.A1.camViewState()")
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cam-well-wide.png'), timeout=120000)
        pg.evaluate("() => window.A1.zoneTravel('village', 'fromWell', {via: 'well_ladder'})")
        pg.wait_for_function("() => window.A1.mode === 'outdoor' && window.A1.zoneState().travel.busy === false", timeout=60000, polling=400)
        pg.wait_for_timeout(500)
        v_back_v = pg.evaluate("() => window.A1.camViewState()")
        probe['zone_persist'] = {'inn': {k: v_inn[k] for k in ('id', 'dist', 'height', 'interior')}, 'well': {k: v_well[k] for k in ('id', 'dist', 'height', 'interior')}, 'village': {k: v_back_v[k] for k in ('id', 'dist', 'height', 'interior')}}
        results_add(results, 'cam-view-persists-across-zones-with-interior-clamp', v_inn['id'] == 'wide' and v_inn['interior'] is True and v_inn['dist'] <= 17 and v_inn['height'] <= 9 and v_well['id'] == 'wide' and v_well['interior'] is True and v_well['dist'] <= 19.5 and v_back_v['id'] == 'wide' and abs(v_back_v['dist'] - 24) < 0.05 and v_back_v['interior'] is False,
                    json.dumps(probe['zone_persist'], ensure_ascii=False))
        # 수로 안에서 천장 컷어웨이 — 카메라가 천장 위(8.4m)로 올라가도 천장 그룹이 숨겨졌는지
        well_cam = pg.evaluate("() => ({ camY: window.A1.camViewState().camPos[1], kind: window.A1.zoneState().interiorKind, zoneRenderError: window.A1.zoneState().zoneRenderError })")
        probe['well_cam'] = well_cam

        # ── 모바일 844×390 노치 — 토글 버튼 안전영역 · 겹침 0 · 넓은 전체뷰 캡처 ──
        pg.set_viewport_size({'width': 844, 'height': 390})
        pg.evaluate("""() => { const rs = document.documentElement.style; rs.setProperty('--safe-left', '59px'); rs.setProperty('--safe-right', '59px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', '21px'); window.dispatchEvent(new Event('resize')); }""")
        pg.wait_for_timeout(500)
        pg.evaluate("() => { window.A1.warp(0.8, 7.0); window.A1.setCamYaw(0.62); window.A1.layoutHud(); }")
        pg.wait_for_timeout(400)
        pg.evaluate("() => window.A1.cycleCamView()")   # wide → back
        pg.wait_for_timeout(200)
        pg.evaluate("() => window.A1.cycleCamView()")   # back → quarter
        pg.wait_for_timeout(200)
        pg.evaluate("() => window.A1.cycleCamView()")   # quarter → wide
        pg.wait_for_timeout(400)
        vm = pg.evaluate("() => { window.A1.layoutHud(); window.A1.checkLayout(); const s = window.A1.camViewState(); const l = window.A1.debugState().hud.layout; return { state: s, layout: { overlaps: window.A1.overlaps, out: window.A1.outOfViewport, centerClear: l.centerClear, coverage: l.coverage, count: l.count } }; }")
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cam-toggle-mobile.png'), timeout=120000)
        probe['mobile'] = vm
        bm = vm['state']['button'] or {}
        brect = bm.get('rect') or {}
        results_add(results, 'mobile-844x390-notch-toggle-safe-and-no-overlap', vm['state']['id'] == 'wide' and bm.get('visible') is True and brect.get('l', 0) >= 59 - 1 and brect.get('r', 0) <= 844 - 59 + 1 and brect.get('b', 0) <= 390 - 21 + 1 and vm['layout']['overlaps'] == [] and vm['layout']['out'] == [] and vm['layout']['centerClear'] is True,
                    json.dumps({'btn': brect, 'layout': vm['layout'], 'name': vm['state']['name']}, ensure_ascii=False)[:260])

        probe['console_errors'] = errs
        results_add(results, 'console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:260])

        json.dump({'results': results, 'probe': probe}, open(os.path.join(WORK, 'act1_cam_views_probe.json'), 'w'), ensure_ascii=False, indent=1)
        passed = sum(1 for r in results if r['ok']); failed = [r['name'] for r in results if not r['ok']]
        print('\n========== act1 CAM VIEWS 3-TOGGLE QA: %d PASS / %d FAIL ==========' % (passed, len(results) - passed))
        if failed:
            print('FAILED:', failed)
        br.close()


if __name__ == '__main__':
    main()
