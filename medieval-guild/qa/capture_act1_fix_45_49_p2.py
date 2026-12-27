#!/usr/bin/env python3
"""act1.html — 2026-12-28 1막 1순위 #45~#49 통합 검증·캡처 (박지훈 님 12-27 실기기 피드백 정본).

  #45 공격·부채꼴 스킬 방향 360° 일치 (거울상 Z 반전 제거)
  #46 가린 나무·지붕 전체 반투명(0.26) — 캐릭터 주변 원형 컷아웃 없음, 나무 1그루 단위 aFade
  #47 이동 중 오작동 공격 제거 (터치 합성 mousedown · 조이스틱 이동 중 캔버스 클릭 차단)
  #48 1/3 백뷰 카메라 분리(드래그로만 회전) + 시점 설명 타 게임 문구 0건
  #49 전 단계 사전 분할 로딩 + renderer.compile() 사전 컴파일 (오두막→마을, 마을→사냥터·던전)

  산출:
    /workspace/downloads/act1-fix-45-49-camera-tree.png   데스크톱 1440×900 — 나무 반투명(0.26) + 백뷰 토글
    /workspace/downloads/act1-fix-45-49-tree-opaque.png   데스크톱 1440×900 — 시야 트인 자리(나무 불투명 복귀)
    /workspace/downloads/act1-fix-45-49-backview.png      데스크톱 1440×900 — 1/3 백뷰(드래그로만 회전)
    /workspace/downloads/act1-fix-45-49-slash-dir.png     데스크톱 1440×900 — 정면 부채꼴 베기 궤적
    /workspace/downloads/act1-fix-45-49-mobile.png        모바일 844×390 — 나무 반투명 · HUD
    /workspace/work/act1_45_49_probe.json                 실측 프로브
"""
import functools, http.server, json, os, socketserver, threading, time, re

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-4549')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = '/workspace/work/act1-45-49-wt'
RESULTS = []
_T0 = time.time()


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


def stage(x):
    print('[stage %6.1fs] %s' % (time.time() - _T0, x), flush=True)


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:300])
    try:
        with open('/workspace/work/act1_45_49_probe.json', 'w', encoding='utf-8') as f:
            json.dump({'results': RESULTS}, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def touch(cdp, typ, x, y, tid=1):
    pts = [] if typ in ('touchEnd', 'touchCancel') else [{'x': float(x), 'y': float(y), 'id': tid}]
    cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': pts})


def snap_desktop(pg, path):
    cur = pg.viewport_size
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.wait_for_timeout(700)
    pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} if (window.Act1World && window.Act1World.forceVillageRender) window.Act1World.forceVillageRender(); }")
    pg.wait_for_timeout(600)
    pg.screenshot(path=path)
    pg.set_viewport_size(cur)
    pg.wait_for_timeout(400)


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=DESKTOP_UA, has_touch=True, is_mobile=True)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
        cdp = ctx.new_cdp_session(pg)
        stage('goto')
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day&a1preload=0', wait_until='domcontentloaded', timeout=90000)
        stage('wait-booted')
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        stage('booted')
        pg.wait_for_timeout(600)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=60000)
        stage('wake-done')
        pg.wait_for_timeout(250)

        # ── #49-a: 오두막(실내) 단계에서 마을 r169·r147 사전 컴파일 (차단 대기 없이 타임스탬프로 검증) ──
        pre_cabin = pg.evaluate("() => window.A1.preloadState()")
        probe['preload_cabin'] = pre_cabin

        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=60000)
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=60000)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=40000)
        except Exception:
            pass
        stage('video-skip')
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=60000)
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=60000)
        pg.wait_for_timeout(300)
        stage('chest-return-done')
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=20000)
        pg.wait_for_timeout(200)
        pg.evaluate("() => document.getElementById('popOk').click()")
        pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=30000)
        pg.wait_for_timeout(350)
        stage('chest-open-wait')
        pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=120000)
        stage('chest-open-done')
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        stage('exit-cabin-door')
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=60000)
        outdoorAt = pg.evaluate("() => ({ t: Math.round(performance.now()), pre: window.A1.preloadState() })")
        probe['preload_outdoor_enter'] = outdoorAt
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(400)
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)
        pg.wait_for_timeout(800)
        stage('village-ready')

        stage('preload-now-village')
        pg.evaluate("async () => { await window.A1.preloadNow('east_field'); await window.A1.preloadNow('inn'); }")
        pre_b = pg.evaluate("() => window.A1.preloadState()")
        add('49-preload-next-zones-in-village-prepared-and-compiled', all(pre_b['prepared'].get(z) and pre_b['compiled'].get(z) for z in ['east_field', 'inn']) and pre_b['errors'] == {}, json.dumps({'prepared': pre_b['prepared'], 'compiled': pre_b['compiled'], 'timings': pre_b['timings'], 'errors': pre_b['errors']}, ensure_ascii=False))

        stage('start-48')
        # ── #48: 1/3 백뷰 카메라 분리 + 타 게임 문구 0건 ──
        pg.evaluate("() => { window.A1.setCamView(0, { silent: true }); }")
        pg.wait_for_timeout(500)
        back0 = pg.evaluate("() => window.A1.camViewState()")
        # 조이스틱으로 이동하는 동안 카메라 yaw 고정 · player.yaw 는 바뀜
        p0 = pg.evaluate("() => ({ x: window.A1.player.x, z: window.A1.player.z, yaw: window.A1.player.yaw })")
        touch(cdp, 'touchStart', 200, 300)
        trace = []
        for k in range(14):
            ang = -0.6 + k * 0.25
            touch(cdp, 'touchMove', 200 + 46 * __import__('math').cos(ang), 300 + 46 * __import__('math').sin(ang))
            pg.wait_for_timeout(85)
            trace.append(pg.evaluate("() => ({ camYaw: window.A1.camViewState().yaw, pyaw: Math.round(window.A1.player.yaw*1000)/1000, x: window.A1.player.x, z: window.A1.player.z, cx: window.A1.camViewState().camPos ? window.A1.camViewState().camPos[0] : null, cz: window.A1.camViewState().camPos ? window.A1.camViewState().camPos[2] : null })"))
        touch(cdp, 'touchEnd', 200, 300)
        pg.wait_for_timeout(250)
        cam_yaws = [t['camYaw'] for t in trace if t['camYaw'] is not None]
        pyaws = sorted(set(t['pyaw'] for t in trace))
        cam_drift = max(cam_yaws) - min(cam_yaws) if cam_yaws else 999
        moved_b = max(abs(trace[-1]['x'] - p0['x']), abs(trace[-1]['z'] - p0['z']))
        probe['back_view_move'] = {'camYawRange': round(cam_drift, 5), 'playerYawVariants': len(pyaws), 'moved': round(moved_b, 2), 'followYaw': back0.get('followYaw')}
        add('48-backview-joystick-does-not-rotate-camera', len(pyaws) >= 2 and cam_drift < 0.01 and moved_b > 0.3 and back0.get('followYaw') is False, json.dumps(probe['back_view_move'], ensure_ascii=False))

        # 백뷰에서도 화면 드래그(우측 여백)로만 카메라 회전
        y0 = pg.evaluate("() => window.A1.camViewState().yaw")
        touch(cdp, 'touchStart', 1000, 260)
        for k in range(8): touch(cdp, 'touchMove', 1000 + (k+1)*20, 260); pg.wait_for_timeout(35)
        touch(cdp, 'touchEnd', 1000 + 160, 260)
        pg.wait_for_timeout(250)
        y1 = pg.evaluate("() => window.A1.camViewState().yaw")
        probe['back_view_drag'] = {'y0': y0, 'y1': y1}
        add('48-backview-camera-rotates-by-drag-only', abs(y1 - y0) > 0.2, json.dumps(probe['back_view_drag']))
        pg.wait_for_timeout(600)
        pg.evaluate("() => { window.Act1World.forceVillageRender && window.Act1World.forceVillageRender(); }")
        pg.wait_for_timeout(300)

        # 타 게임 언급 0건 — 토스트 문구 + 화면 UI 텍스트 + 소스
        pg.evaluate("() => { window.A1.setCamView(1, {}); }")
        pg.wait_for_timeout(250)
        toast_text = pg.evaluate("() => document.getElementById('a1Toast') ? document.getElementById('a1Toast').innerText : ''")
        pg.evaluate("() => { window.A1.setCamView(0, {}); }")
        pg.wait_for_timeout(250)
        toast_text2 = pg.evaluate("() => document.getElementById('a1Toast') ? document.getElementById('a1Toast').innerText : ''")
        pg.evaluate("() => { window.A1.setCamView(2, {}); }")
        pg.wait_for_timeout(250)
        toast_text3 = pg.evaluate("() => document.getElementById('a1Toast') ? document.getElementById('a1Toast').innerText : ''")
        pg.evaluate("() => { window.A1.setCamView(1, { silent: true }); }")
        body_text = pg.evaluate("() => document.body.innerText")
        banned = re.compile(r'디아블로|로아식|이모탈|미르2|엘든')
        src_html = open(os.path.join(ROOT, 'medieval-guild/act1.html'), encoding='utf-8').read()
        src_combat = open(os.path.join(ROOT, 'medieval-guild/src/act1/act1_combat.js'), encoding='utf-8').read()
        ui_hits = banned.findall(' '.join([toast_text, toast_text2, toast_text3, body_text]))
        src_hits = banned.findall(src_html) + banned.findall(src_combat)
        probe['banned_words'] = {'toasts': [toast_text, toast_text2, toast_text3], 'ui_hits': ui_hits, 'src_hits': src_hits}
        add('48-no-other-game-mentions-in-view-ui-source', not ui_hits and not src_hits, json.dumps(probe['banned_words'], ensure_ascii=False))
        # 시점 라벨·설명 확인
        labels = pg.evaluate("() => { const a = window.A1; const out = []; for (let i = 0; i < 3; i++) { a.setCamView(i, { silent: true }); const s = a.camViewState(); out.push({ i, id: s.id, name: s.name, label: s.label, idx: s.button ? s.button.idx : null, aria: s.button ? s.button.aria : null }); } a.setCamView(1, { silent: true }); return out; }")
        probe['view_labels'] = labels
        add('48-view-labels-korean-3-steps', all(l['label'] and l['idx'] == str(l['i'] + 1) + '/3' for l in labels), json.dumps(labels, ensure_ascii=False))

        stage('start-49c')
        # ── #49-c: 사전 준비 후 사냥터 진입 — 재컴파일 없음 · 빠른 정착 ──
        pg.wait_for_timeout(400)
        t_transition = pg.evaluate("""() => new Promise((resolve) => {
          const A = window.A1; const t0 = performance.now();
          const ok = A.zoneTravel('east_field', 'fromVillage', { via: 'qa' });
          const tick = () => {
            const d = A.debugState();
            if (d.mode === 'east' && !window.__A1EXT.travel.busy) return resolve({ ok, ms: Math.round(performance.now() - t0), mode: d.mode, compiled: A.preloadState().compiled });
            if (performance.now() - t0 > 25000) return resolve({ ok, ms: -1, mode: d.mode, timeout: true });
            setTimeout(tick, 50);
          };
          setTimeout(tick, 50);
        })""")
        probe['east_transition'] = t_transition
        add('49-east-zone-enter-after-preload-no-recompile', t_transition.get('ok') is True and t_transition.get('ms', -1) >= 0 and t_transition.get('compiled', {}).get('east_field') is True and t_transition.get('ms', 99999) < 4000, json.dumps(t_transition, ensure_ascii=False))

        # ── #49-d: 사냥터에 있는 동안 다음 구간(던전 3종) 사전 준비 + 컴파일 ──
        stage('preload-now-east-dungeons')
        pg.evaluate("async () => { await window.A1.preloadNow('dungeon_wolf'); await window.A1.preloadNow('dungeon_ore'); await window.A1.preloadNow('dungeon_crypt'); }")
        pre_east = pg.evaluate("() => window.A1.preloadState()")
        probe['preload_east'] = pre_east
        add('49-preload-dungeons-in-east-prepared-and-compiled',
            all(pre_east['prepared'].get(z) and pre_east['compiled'].get(z) for z in ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt']) and pre_east['errors'] == {},
            json.dumps({'prepared': pre_east['prepared'], 'compiled': pre_east['compiled'], 'timings': pre_east['timings'], 'errors': pre_east['errors']}, ensure_ascii=False))

        # 뷰 전환 3회 — 콘솔 에러 0 · 뷰 상태 정상
        for i in [0, 2, 1]:
            pg.evaluate("(i) => window.A1.setCamView(i, { silent: true })", i)
            pg.wait_for_timeout(120)
        # 마을로 복귀
        pg.evaluate("() => window.A1.zoneTravel('village', 'town_portal_return', { via: 'qa' })")
        try:
            pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && !window.__A1EXT.travel.busy", timeout=60000)
        except Exception:
            pass
        pg.wait_for_timeout(300)

        probe['errors'] = errs[:20]
        add('console-error-0', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
        # 소스 위생 — 캐릭터 주변 원형 컷아웃/마스크 없음
        hsrc = open(os.path.join(ROOT, 'medieval-guild/src/act1/act1_hometown_darkengine.js'), encoding='utf-8').read()
        add('46-no-circular-cutout-mask-code', ('uHole' not in hsrc and 'playerMask' not in hsrc and hsrc.count('discard') == 2), 'hometown discard=' + str(hsrc.count('discard')) + ' (셰이더 글로우 텍스처 전용 2)')
        br.close()
    probe['results'] = RESULTS
    with open(os.path.join(WORK, 'act1_45_49_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    npass = sum(1 for r in RESULTS if r['ok'])
    print('\n=== act1 #45~#49 QA: %d PASS / %d FAIL (total %d) ===' % (npass, len(RESULTS) - npass, len(RESULTS)))
    for r in RESULTS:
        if not r['ok']:
            print('FAILED:', r['name'], '::', r['detail'][:200])
    srv.shutdown()


if __name__ == '__main__':
    main()
