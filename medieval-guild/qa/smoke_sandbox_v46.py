#!/usr/bin/env python3
"""다크초코 3D 엔진 v4.6 웹 테스트실(medieval-guild/sandbox/index.html) Playwright 스모크.

  python3 medieval-guild/qa/smoke_sandbox_v46.py [--shot /workspace/downloads/darkchoco-sandbox-v46.png]

검증:
  · 부팅(ready) · pageerror/console error 0 · WebGL 컨텍스트 안전 처리(loseTest → contextLost + 안내)
  · 탭 01: PBR 12종 39맵(+ORM 12) · 바닥 타일 12 · 자동 슬라이딩(관입 0 · 보정 이동 · 벽 yaw · 웨이포인트) · Verlet 망토 · 키보드 이동
  · 탭 02: 무기 엣지 화염 4프리셋 · 오라 5종 생성 · 질량별 넉백(해골>영웅>정예>보스) · 전리품 SoA 풀 sleep + InstancedMesh
  · 상단 초경량 HUD(FPS · frame time · calls · tris · DPR) 4Hz 갱신
  · 모바일(iPhone 390×844 · touch): 부팅 · 조이스틱 표시 · 탭 전환 · 타격 동작
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/sandbox/index.html'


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
    ap.add_argument('--shot', default='')
    args = ap.parse_args()

    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    fails = []

    def check(name, cond, detail=''):
        print(('  PASS  ' if cond else '  FAIL  ') + name + ((' — ' + str(detail)) if detail != '' else ''), flush=True)
        if not cond:
            fails.append(name + ' ' + str(detail))

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'])

        # ─────────────── 데스크톱 1440×900 ───────────────
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:500]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:500]) if m.type == 'error' else None)
        t0 = time.time()
        pg.goto(base + PAGE, wait_until='load', timeout=90000)
        pg.wait_for_function('window.__SANDBOX && (window.__SANDBOX.ready || window.__SANDBOX.error)', timeout=120000, polling=200)
        print('desktop boot %.1fs' % (time.time() - t0), flush=True)
        err = pg.evaluate('window.__SANDBOX.error')
        check('desktop boot ready · error null', err is None, str(err)[:600])
        if err is None:
            pg.wait_for_function('window.__SANDBOX.perf.fps > 0 && window.__SANDBOX.perf.calls > 0', timeout=20000, polling=200)
            st = pg.evaluate('window.__SANDBOX.status()')
            print('  initial', json.dumps({k: st[k] for k in ('pbr', 'flames', 'auras', 'perf')}, ensure_ascii=False), flush=True)
            check('PBR 12종 · 39맵 · ORM 12 · 타일 12', st['pbr']['sets'] == 12 and st['pbr']['maps'] == 39 and st['pbr']['orm'] == 12 and st['pbr']['tiles'] == 12, st['pbr'])
            check('화염 스타일 4종(torch·brazier·campfire·weapon)', sorted(st['flames']['styles']) == ['brazier', 'campfire', 'torch', 'weapon'], st['flames'])
            check('perf HUD: fps>0 · calls>0 · tris>0 · dpr>0', st['perf']['fps'] > 0 and st['perf']['calls'] > 0 and st['perf']['tris'] > 0 and st['perf']['dpr'] > 0, st['perf'])
            hud = pg.evaluate('document.getElementById("perf").innerText.replace(/\\s+/g," ").trim()')
            check('상단 perf DOM에 FPS·ms·CALLS·TRI·DPR 표기', all(k in hud for k in ('FPS', 'ms', 'CALLS', 'TRI', 'DPR')) and '--' not in hud, hud)

            # 탭 01: 자동 슬라이딩 시연(결정론 8.6s)
            d = pg.evaluate('window.__SANDBOX.demoSlide(8.6)')
            sl = d['slide']
            print('  slide', json.dumps(sl), 'hero', json.dumps(d['hero']), 'cape', json.dumps(d['cape']), flush=True)
            check('탭01 벽 슬라이딩: 접촉·보정 이동 발생', sl['hits'] > 30 and sl['corrected'] > 20, sl)
            check('탭01 슬라이딩 관입 0 (maxPen ≤ 1e-6)', sl['maxPen'] <= 1e-6, sl['maxPen'])
            check('탭01 벽 접촉 yaw가 이동 방향으로 보정(<0.15rad)', sl['wallYawAvgErr'] is not None and sl['wallYawAvgErr'] < 0.15, sl['wallYawAvgErr'])
            check('탭01 슬라이딩 중 끼임 없음(최저 속도 > 0.3)', sl['minSpeed'] is not None and sl['minSpeed'] > 0.3, sl['minSpeed'])
            check('탭01 Verlet 망토 동적 반응(각도 > 0.05)', d['cape']['angle'] > 0.05, d['cape'])

            # 키보드 이동(탭 01 수동)
            pg.evaluate('window.__SANDBOX.demoSlide(0.4)')
            x0 = pg.evaluate('window.__SANDBOX.status().hero.x')
            pg.keyboard.down('KeyD'); pg.wait_for_timeout(900); pg.keyboard.up('KeyD'); pg.wait_for_timeout(150)
            x1 = pg.evaluate('window.__SANDBOX.status().hero.x')
            check('탭01 키보드(D) 이동 — x 증가', x1 > x0 + 0.2, f'{x0:.2f} -> {x1:.2f}')

            if args.shot:
                os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
                pg.evaluate('window.__SANDBOX.demoSlide(5.25)')
                pg.wait_for_timeout(250)
                pg.screenshot(path=args.shot, timeout=60000)
                print('  SHOT', args.shot, os.path.getsize(args.shot), flush=True)

            # 탭 02: VFX·전투
            pg.evaluate('window.__SANDBOX.setTab("vfx")')
            pg.wait_for_timeout(500)
            order = []
            for key in ('boss', 'elite', 'hero', 'skeleton'):
                r = pg.evaluate(f'window.__SANDBOX.strike("{key}")')
                pg.evaluate('window.__SANDBOX.simulate(1.8)')
                b = [x for x in pg.evaluate('window.__SANDBOX.status().battle.bodies') if x['key'] == key][0]
                order.append((key, b['disp'], r['dv'], b['rest']))
            print('  knockback', order, flush=True)
            dm = {k: v for k, v, _, _ in order}
            check('탭02 질량별 넉백 이동거리 해골 > 영웅 > 정예 > 보스', dm['skeleton'] > dm['hero'] > dm['elite'] > dm['boss'] > 0.1, dm)
            check('탭02 Δv = impulse/mass (질량 반비례)', all(abs(dv * {'skeleton': 1.0, 'hero': 1.3, 'elite': 2.5, 'boss': 6.0}[k] - 14) < 1e-2 for k, _, dv, _ in order), order)

            # 전리품 바운스(SoA 풀 → InstancedMesh)
            pg.evaluate('window.__SANDBOX.lootBurst(16)')
            mid = pg.evaluate('window.__SANDBOX.simulate(0.12).battle.pool')
            end = pg.evaluate('window.__SANDBOX.simulate(2.4).battle.pool')
            print('  loot mid', mid, 'end', end, flush=True)
            check('탭02 전리품: 바운스 중 활성 → 안착 후 sleep · InstancedMesh 기록', mid['active'] >= 16 and end['sleeping'] >= 16 and end['count'] >= 16, f'{mid} / {end}')

            # 오라 5종 · 무기 불꽃 4프리셋
            auras = []
            for el in ('flame', 'frost', 'arcane', 'shadow', 'holy'):
                a = pg.evaluate(f'window.__SANDBOX.setAura("{el}")')
                pg.wait_for_timeout(120)
                auras.append((a, pg.evaluate('window.__SANDBOX.status().auras.created')))
            print('  auras', auras, flush=True)
            check('탭02 오라 5종 생성·전환', [a for a, _ in auras] == ['flame', 'frost', 'arcane', 'shadow', 'holy'] and auras[-1][1] == 5, auras)
            presets = []
            for pr in ('soul', 'cursed', 'holy', 'inferno'):
                presets.append(pg.evaluate(f'window.__SANDBOX.setPreset("{pr}")'))
                pg.wait_for_timeout(90)
            check('탭02 무기 화염 4프리셋 교체', presets == ['soul', 'cursed', 'holy', 'inferno'], presets)
            st2 = pg.evaluate('window.__SANDBOX.status()')
            check('탭02 상태 유한값', st2['battle']['target'] == 'skeleton' and st2['frames'] > 10 and st2['error'] is None, st2['battle']['target'])
            check('데스크톱 console/page 에러 0', len(errors) == 0, errors[:3])

            # WebGL 컨텍스트 손실 안전 처리
            lost = pg.evaluate('window.__SANDBOX.loseTest()')
            pg.wait_for_timeout(450)
            st3 = pg.evaluate('window.__SANDBOX.status()')
            check('WebGL 컨텍스트 손실: contextLost + 안내 표시 · 추가 에러 0', lost and st3['contextLost'] and '손실' in st3['notice'] and len(errors) == 0, f'{lost} {st3["contextLost"]} {st3["notice"]!r} errs={errors[:2]}')
        ctx.close()

        # ─────────────── 모바일 iPhone 390×844 (touch) ───────────────
        mctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                   user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')
        mp = mctx.new_page()
        merrors = []
        mp.on('pageerror', lambda e: merrors.append('PAGEERROR ' + str(e)[:500]))
        mp.on('console', lambda m: merrors.append('CONSOLE ' + m.text[:500]) if m.type == 'error' else None)
        mp.goto(base + PAGE, wait_until='load', timeout=90000)
        mp.wait_for_function('window.__SANDBOX && (window.__SANDBOX.ready || window.__SANDBOX.error)', timeout=120000, polling=200)
        merr = mp.evaluate('window.__SANDBOX.error')
        check('모바일 부팅 ready · error null', merr is None, str(merr)[:500])
        if merr is None:
            mp.wait_for_function('window.__SANDBOX.perf.fps > 0 && window.__SANDBOX.perf.dpr > 0', timeout=20000, polling=200)
            mi = mp.evaluate('({m: window.__SANDBOX.info.mobile, dpr: window.__SANDBOX.status().perf.dpr, joy: getComputedStyle(document.getElementById("joystick")).display, pbr: window.__SANDBOX.status().pbr})')
            print('  mobile info', mi, flush=True)
            check('모바일 tier 감지 · DPR 상한 1.5 · 조이스틱 표시', mi['m'] is True and mi['dpr'] <= 1.5 and mi['joy'] == 'block' and mi['pbr']['sets'] == 12, mi)
            # 조이스틱 터치(오른쪽으로) → 이동
            jx0 = mp.evaluate('window.__SANDBOX.status().hero.x')
            box = mp.evaluate('(() => { const r = document.getElementById("joystick").getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2}; })()')
            mp.touchscreen.tap(box['x'], box['y'])
            mp.evaluate('(() => { const j = document.getElementById("joystick"); j.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 7, clientX: ' + str(box['x']) + ', clientY: ' + str(box['y']) + ', bubbles: true })); j.dispatchEvent(new PointerEvent("pointermove", { pointerId: 7, clientX: ' + str(box['x'] + 46) + ', clientY: ' + str(box['y']) + ', bubbles: true })); return true; })()')
            mp.wait_for_timeout(1100)
            mp.evaluate('(() => { const j = document.getElementById("joystick"); j.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, clientX: 0, clientY: 0, bubbles: true })); return true; })()')
            mp.wait_for_timeout(150)
            jx1 = mp.evaluate('window.__SANDBOX.status().hero.x')
            check('모바일 조이스틱 → 히어로 +X 이동', jx1 > jx0 + 0.15, f'{jx0:.2f} -> {jx1:.2f}')
            # 탭 02 전환 + 타격 버튼 탭
            mp.tap('.tab[data-tab="vfx"]')
            mp.wait_for_timeout(400)
            mp.tap('#b-strike')
            mp.wait_for_timeout(200)
            ms = mp.evaluate('window.__SANDBOX.simulate(0.6)')
            sb = [x for x in ms['battle']['bodies'] if x['key'] == 'skeleton'][0]
            check('모바일 탭02 전환 · 타격 버튼 → 넉백·전리품', ms['tab'] == 'vfx' and sb['dv'] > 10 and ms['battle']['pool']['active'] > 0, (sb, ms['battle']['pool']))
            mhud = mp.evaluate('document.getElementById("perf").innerText.replace(/\\s+/g," ").trim()')
            check('모바일 perf HUD 표기', 'FPS' in mhud and 'CALLS' in mhud and '--' not in mhud, mhud)
            check('모바일 console/page 에러 0', len(merrors) == 0, merrors[:3])
        mctx.close()
        browser.close()

    srv.shutdown()
    print('SANDBOX SMOKE ' + ('ALL PASS' if not fails else ('FAIL %d: ' % len(fails)) + ' | '.join(fails[:5])), flush=True)
    return 1 if fails else 0


if __name__ == '__main__':
    raise SystemExit(main())
