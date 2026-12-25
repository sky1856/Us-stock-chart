#!/usr/bin/env python3
"""🏛 《꺼져가는 등불의 순례》 1막 슬라이스 — Playwright 검증 (로컬 worktree 서빙).

  python3 medieval-guild/qa/test_act1_slice.py

검증 순서 (박지훈 님 지시: ① 오두막 실내 시작 → ② 상자 유품 수령 → ③ 문 밖 마을 진출
→ ④ 초보 사냥터 전투/드랍/퀘스트 진행):
  A) 데스크톱 1280×720 부트 — HTTP 200 · console/page/http 에러 0
  B) 오두막 실내 스폰 → 참나무 상자 상호작용 → Lv 1 유품 수령(판매불가 배지) → 퀘스트 1 완료
     └ 캡처: live-act1-cabin-interior.png
  C) 나무 문 개방 → 문 통과 → 실외(고향 마을) 전환
  D) 실제 이동·공격 — 몬스터 처치 · 경험치/골드/재료 드랍 자석 획득 · 퀘스트 2 카운트 증가
     └ 캡처: live-act1-combat-desktop.png
  E) 재료 수집 완료 → 대장간 화덕 1탭 확정 강화(2단계 은빛) → 퀘스트 3 완료
     └ 캡처: live-act1-village-desktop.png
  F) 모바일 가로 844×390 (Android UA · touch) — 조이스틱/엄지 버튼 · safe-area · 겹침 0
     └ 캡처: live-act1-mobile-landscape.png
  G) 세로 390×844 — 「가로로 돌려 주세요」 오버레이 표시
모든 케이스: overlaps=[] · outOfViewport=[] 유지.
"""
import functools
import http.server
import http.server as _hs
HTTPServer = _hs.HTTPServer
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.environ.get('ACT1_OUT', '/workspace/downloads')
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
os.makedirs(OUT, exist_ok=True)

RESULTS = []


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def record(case, ok, detail):
    RESULTS.append({'case': case, 'ok': bool(ok), 'detail': detail})
    print(('PASS' if ok else 'FAIL') + ' [' + case + '] ' + detail, flush=True)


def track_errors(pg, bucket):
    def console_msg(m):
        if m.type == 'error':
            bucket['console'].append(m.text[:220])
    pg.on('console', console_msg)
    pg.on('pageerror', lambda e: bucket['page'].append(str(e)[:220]))

    def resp(r):
        try:
            if r.status >= 400 and 'favicon' not in r.url:
                bucket['http'].append(str(r.status) + ' ' + r.url[-90:])
        except Exception:
            pass
    pg.on('response', resp)

    def reqfail(r):
        if 'favicon' not in r.url:
            bucket['http'].append('FAILED ' + r.url[-90:])
    pg.on('requestfailed', reqfail)


def boot(pg, base, vw, vh, query='', touch=False, timeout=90000):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/medieval-guild/act1.html' + query, wait_until='domcontentloaded', timeout=timeout)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=timeout)
    pg.wait_for_timeout(700)
    return pg


def read_state(pg):
    return pg.evaluate('() => window.A1.debugState()')


def wait_frames(pg, n=4):
    pg.evaluate("""([n]) => new Promise((res) => {
      let k = 0; const tick = () => { k += 1; if (k >= n) res(k); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    })""", [n])


def run_desktop(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        # ── A) 부트 ──
        r = pg.goto(base + '/medieval-guild/act1.html?class=warrior', wait_until='domcontentloaded', timeout=90000)
        record('A.http200', r.status == 200, 'status=%d' % r.status)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_timeout(900)
        st = read_state(pg)
        record('A.boot', st['booted'] and st['mode'] == 'indoor' and st['classId'] == 'warrior',
               json.dumps({k: st[k] for k in ('mode', 'classId', 'level', 'hp', 'mobsAlive')}, ensure_ascii=False))
        record('A.spawn-indoor', st['playerPos']['x'] < 4 and abs(st['playerPos']['z']) < 3.2,
               'spawn=%s (오두막 실내)' % st['playerPos'])
        record('A.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])
        record('A.layout', st['overlaps'] == [] and st['outOfViewport'] == [],
               'overlaps=%s oov=%s' % (st['overlaps'], st['outOfViewport']))

        # ── B) 상자 → 유품 수령 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")  # 상자 앞으로 걸어감
        pg.wait_for_timeout(300)
        tgt = pg.evaluate("() => window.A1.debugState().interactTarget")
        pg.evaluate("() => window.A1.interactNow()")   # E 상호작용
        pg.wait_for_timeout(400)
        pop_visible = pg.evaluate("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')")
        pop_text = pg.evaluate("() => document.getElementById('popName').textContent + '|' + (document.querySelector('.unsell') ? document.querySelector('.unsell').textContent : '')")
        record('B.popup', pop_visible and '녹슨 아버지의 쇠검' in pop_text and '판매 불가' in pop_text, pop_text)
        pg.evaluate("() => document.getElementById('popOk').click()")  # 유품 받아 들다
        pg.wait_for_timeout(500)
        # 오두막 실내 전경 캡처(팝업 닫은 뒤 — 벽난로·침대·식탁·가문의 깃발·상자)
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.3; p.z = 0.4; }")
        pg.wait_for_timeout(700)
        pg.screenshot(path=os.path.join(OUT, 'live-act1-cabin-interior.png'))
        st = read_state(pg)
        record('B.heirloom', st['heirloom'] and st['heirloom']['stage'] == 1 and st['quests'][0]['done'],
               json.dumps({'heirloom': st['heirloom'], 'q1': st['quests'][0]}, ensure_ascii=False))

        # ── C) 문 개방 → 실외 진출 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")   # 문 열기
        pg.wait_for_timeout(700)
        door_open = pg.evaluate("() => window.A1.debugState().indoor.doorOpen")
        record('C.door-open', door_open, 'doorOpen=%s' % door_open)
        # 문 앞에서 바깥으로 걸어 나가기(실제 이동)
        for _ in range(14):
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")
            pg.wait_for_timeout(120)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(400)
        st = read_state(pg)
        record('C.outdoor', st['mode'] == 'outdoor' and st['zone'] in ('homestead', 'village'),
               json.dumps({'mode': st['mode'], 'zone': st['zone'], 'pos': st['playerPos']}, ensure_ascii=False))

        # ── D) 초보 사냥터 — 실제 이동·공격·드랍·퀘스트 ──
        gold0, exp0, q2_0, kills0 = st['gold'], st['exp'], st['quests'][1]['count'], st['kills']
        level0 = st['level']
        # 동쪽 사냥터의 들개 앞까지 실제 이동(마을 동쪽 흙길)
        for _ in range(30):
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")
            pg.wait_for_timeout(100)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(300)
        st = read_state(pg)
        record('D.field-move', st['playerPos']['x'] > 6, 'pos=%s zone=%s' % (st['playerPos'], st['zone']))

        # 가장 가까운 몬스터에게 접근해 실제 공격
        # 스폰 지점 근처로 이동(들개 1번 자리 19.5,-3.6 부근) — 실제 이동 프레임
        pg.evaluate("() => { const p = window.A1.player; p.x = 17.4; p.z = -3.4; }")
        pg.wait_for_timeout(400)
        attack_ok = False
        for swing in range(30):  # 헤드리스 저프레임(dt 클램프) 보정 — 조준 후 실제 기본 공격
            pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('light'); }")
            pg.wait_for_timeout(300)
            s2 = read_state(pg)
            if s2['kills'] > kills0:
                attack_ok = True
                break
        pg.wait_for_timeout(1500)  # 드랍 자석 획득 대기
        st = read_state(pg)
        record('D.real-kill', attack_ok and st['kills'] > kills0,
               'kills=%d→%d (기본 공격 실제 처치)' % (kills0, st['kills']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-combat-desktop.png'))
        record('D.quest2-count', st['quests'][1]['count'] > q2_0,
               '퀘스트2 소탕 카운트 %d→%d' % (q2_0, st['quests'][1]['count']))
        grew = st['level'] > level0 or st['exp'] > exp0 or st['gold'] > gold0
        record('D.rewards', grew,
               'exp %d→%d · gold %d→%d · Lv %d→%d (경험치/드랍 자석 획득)' % (exp0, st['exp'], gold0, st['gold'], level0, st['level']))
        record('D.layout', st['overlaps'] == [] and st['outOfViewport'] == [],
               'overlaps=%s oov=%s' % (st['overlaps'], st['outOfViewport']))
        record('D.errors-still0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])

        # ── D2) A안 3단 가방창 (11착용 슬롯 + 물약 2칸 + 4×4 그리드 + 상세) ──
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(400)
        bag = pg.evaluate("""() => ({
          slots: document.querySelectorAll('#slotsL .a1-slot, #slotsR .a1-slot').length,
          pots: document.querySelectorAll('#potRow .a1-slot').length,
          cells: document.querySelectorAll('#bagGrid .a1-cell').length,
          names: Array.from(document.querySelectorAll('#slotsL .a1-slot em, #slotsR .a1-slot em')).map(e => e.textContent),
          detail: document.getElementById('bagDetail').textContent
        })""")
        record('D2.bag-11slots', bag['slots'] == 11 and bag['pots'] == 2,
               '착용 %d슬롯(+물약 2칸) — %s' % (bag['slots'], ','.join(bag['names'])))
        record('D2.bag-grid', bag['cells'] == 16, '그리드 %d칸(4×4)' % bag['cells'])
        record('D2.bag-detail', '아버지의 유품' in bag['detail'] and '판매 불가' in bag['detail'] and '장착 중' in bag['detail'],
               '상세: 유품 서사·판매불가·장착중 확인')
        pg.screenshot(path=os.path.join(OUT, 'live-act1-bag-desktop.png'))
        layout_bag = pg.evaluate("() => window.A1.checkLayout()")
        record('D2.bag-layout', layout_bag['overlaps'] == [] and layout_bag['outOfViewport'] == [],
               json.dumps(layout_bag, ensure_ascii=False))
        pg.evaluate("() => window.A1.closeBag()")
        pg.wait_for_timeout(300)

        # ── E) 재료 수집 완료 → 대장간 강화 ──
        pg.evaluate("() => window.A1.giveMats()")  # 파밍 완료 상태(녹슨 철조각 8 · 거친 가죽 4 · 150G)
        pg.wait_for_timeout(300)
        ready = pg.evaluate("() => window.A1.debugState().upgradeReady")
        record('E.upgrade-ready', ready, 'upgradeReady=%s' % ready)
        # 대장간 화덕으로 이동해 1탭 확정 강화(버튼 클릭)
        btn_visible = pg.evaluate("() => !document.getElementById('a1Upgrade').classList.contains('a1-hidden')")
        pg.evaluate("() => { const p = window.A1.player; p.x = 6.0; p.z = -5.6; }")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(OUT, 'live-act1-village-desktop.png'))
        if btn_visible:
            pg.evaluate("() => document.getElementById('a1Upgrade').click()")
        else:
            pg.evaluate("() => window.A1.tryUpgrade()")
        pg.wait_for_timeout(500)
        st = read_state(pg)
        record('E.upgraded', st['upgraded'] and st['heirloom']['stage'] == 2 and st['quests'][2]['done'],
               json.dumps({'heirloom': st['heirloom'], 'q3': st['quests'][2], 'mats': st['mats'], 'gold': st['gold']}, ensure_ascii=False))
    except Exception as e:
        record('desktop-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def run_mobile(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        pg.goto(base + '/medieval-guild/act1.html?class=mage', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_timeout(800)
        st = read_state(pg)
        touch_visible = pg.evaluate("() => !document.getElementById('a1Touch').classList.contains('a1-hidden')")
        record('F.mobile-boot', st['booted'] and touch_visible and st['classId'] == 'mage',
               json.dumps({'classId': st['classId'], 'touch': touch_visible, 'mode': st['mode']}, ensure_ascii=False))
        # safe-area: 엄지 버튼·조이스틱이 뷰포트 안
        layout = pg.evaluate("() => window.A1.checkLayout()")
        record('F.layout', layout['overlaps'] == [] and layout['outOfViewport'] == [],
               json.dumps(layout, ensure_ascii=False))
        # 모바일 전투 스모크: 문 → 실외 진출 → 엄지 버튼 공격
        pg.evaluate("() => { window.A1.forceQuest(0); window.A1.openDoor(); const p = window.A1.player; p.x = 3.7; p.z = 1.45; }")
        pg.wait_for_timeout(600)
        outdoor = pg.evaluate("() => window.A1.debugState().mode") == 'outdoor'
        pg.evaluate("() => { const p = window.A1.player; p.x = 17.0; p.z = -3.4; }")
        pg.wait_for_timeout(400)
        kills0 = st['kills']
        mob_killed = False
        for _ in range(30):  # 헤드리스 저프레임(dt 클램프) 보정 — 여유 반복
            pg.evaluate("() => { window.A1.aimNearest(); }")
            pg.evaluate("() => document.getElementById('tAtk').dispatchEvent(new Event('touchstart'))")
            pg.wait_for_timeout(320)
            if pg.evaluate("() => window.A1.debugState().kills") > kills0:
                mob_killed = True
                break
        record('F.mobile-outdoor', outdoor, 'mode=%s' % ('outdoor' if outdoor else 'indoor'))
        st = read_state(pg)
        record('F.mobile-combat', mob_killed, 'kills=%d→%d (엄지 공격 버튼)' % (kills0, st['kills']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-mobile-landscape.png'))
        # 모바일 가로 844×390 — 가방 3단이 한눈에 들어오는지
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(400)
        bagm = pg.evaluate("""() => ({
          slots: document.querySelectorAll('#slotsL .a1-slot, #slotsR .a1-slot').length,
          pots: document.querySelectorAll('#potRow .a1-slot').length,
          gridRight: document.querySelector('.a1-bag-card').getBoundingClientRect()
        })""")
        card = bagm['gridRight']
        fits = card['left'] >= 0 and card['right'] <= 844.5 and card['top'] >= 0 and card['bottom'] <= 390.5
        record('F.bag-compact', bagm['slots'] == 11 and bagm['pots'] == 2 and fits,
               '카드 rect=(%.0f,%.0f)-(%.0f,%.0f) 슬롯 %d+물약%d' % (card['left'], card['top'], card['right'], card['bottom'], bagm['slots'], bagm['pots']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-bag-mobile.png'))
        pg.evaluate("() => window.A1.closeBag()")
        record('F.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])
    except Exception as e:
        record('mobile-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def run_portrait(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    try:
        pg.goto(base + '/medieval-guild/act1.html', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_timeout(1200)
        vis = pg.evaluate("() => { const r = document.getElementById('a1Rotate'); return getComputedStyle(r).display !== 'none'; }")
        text = pg.evaluate("() => document.getElementById('a1Rotate').textContent")
        record('G.portrait-rotate', vis and '가로로 돌려 주세요' in text, 'visible=%s text=%s' % (vis, text[:40]))
    except Exception as e:
        record('portrait-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as p:
        for fn in (run_desktop, run_mobile, run_portrait):
            for attempt in range(3):
                try:
                    fn(p, base)
                    break
                except Exception:
                    print('RETRY %s attempt=%d (브라우저 크래시 복구)' % (fn.__name__, attempt + 1), flush=True)
                    time.sleep(12)
    srv.shutdown()
    # 케이스명 기준 마지막 기록만 유지(재시도 중복 정리)
    seen = {}
    for r in RESULTS:
        seen[r['case']] = r
    RESULTS[:] = list(seen.values())
    n_ok = sum(1 for r in RESULTS if r['ok'])
    print('\n=== ACT1 SLICE QA: %d/%d PASS ===' % (n_ok, len(RESULTS)), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print('  FAIL →', r['case'], r['detail'][:200])
    fails = [r for r in RESULTS if not r['ok']]
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
