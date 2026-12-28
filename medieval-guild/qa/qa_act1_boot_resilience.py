#!/usr/bin/env python3
"""Probe — 저장본(광장 성소 앞)이 있는 상태에서 각 URL 모드로 act1.html 부팅 시 어디로 가는가.
   A: ?mode=new  B: 모드 없음(링크 직접)  C: ?mode=continue
"""
import functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright
CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

PAYLOAD = {
    'v': 1, 'savedAt': 1798460000000, 'classId': 'warrior', 'gender': 'm', 'heroName': '아셀',
    'level': 4, 'exp': 12, 'gold': 260, 'hp': 180, 'mp': 60,
    'mats': {'rustIron': 8, 'roughLeather': 4},
    'potions': {'hp': 3, 'mp': 2},
    'heirloom': {'stage': 1}, 'upgraded': False, 'letter': True, 'kills': 7,
    'quest': [{'count': 1, 'done': True}, {'count': 1, 'done': True}, {'count': 0, 'done': False}]
             + [{'count': 0, 'done': False} for _ in range(7)],
    'subQuest': [{'id': 'goddess', 'count': 0, 'done': False}, {'id': 'well', 'count': 0, 'done': False}, {'id': 'forge', 'count': 0, 'done': False}],
    'tracked': None,
    'unlocked': {'attack': True, 'skillBook': True, 'ult': False},
    'relic': None, 'ultGauge': 0,
    'goddess': {'awakened': False, 'buffUntil': 0},
    'q4Accepted': False, 'q6Accepted': False, 'pillarNotice': True, 'act1Done': False,
    'storyClue': None, 'skillBooks': [], 'bossReward': None,
    'waypoints': {'village': False, 'watchtower': False, 'ardenOuter': False},
    'equipped': {'weapon': 'heirloom', 'armor': None, 'pants': None, 'boots': None, 'helm': None, 'cape': None, 'offhand': None, 'gloves': None, 'belt': None, 'amulet': None, 'ring1': None, 'ring2': None},
    'backpack': [],
    'stats': None, 'respawn': None,
    'location': {'zoneId': 'village', 'mode': 'outdoor', 'x': 1.2, 'z': 2.2, 'yaw': 3.14, 'label': '작은 고향 마을', 'zone': 'village'},
    'cabinState': {'cinemaDone': True, 'chestDone': True, 'doorOpen': False},
    'chiefLetter': True,
    'dogKitchen': None,
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d/medieval-guild' % srv.server_address[1]
    out = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        for label, query, seed in (
            ('A_mode_new', 'mode=new&class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', True),
            ('B_no_mode', 'class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', True),
            ('C_mode_continue', 'mode=continue&class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', True),
            ('D_fresh_mode_new', 'mode=new&class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', False),
        ):
            if only and not label.startswith(only): continue
            t0 = time.time()
            ctx = br.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, user_agent=UA)
            pg = ctx.new_page()
            try:
                cs = None
                if seed:
                    pg.goto(base + '/qa/_seed_save.html', wait_until='load', timeout=60000)
                    pg.wait_for_function('window.__seedReady === true', timeout=30000)
                    cs = pg.evaluate('(p) => window.__seedSave(p)', PAYLOAD)
                pg.goto(base + '/act1.html?' + query, wait_until='domcontentloaded', timeout=90000)
                pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=300)
                pg.wait_for_timeout(2500)
                out[label] = {'sec': round(time.time() - t0, 1), 'seedChecksum': cs, 'state': pg.evaluate("""() => { const A = window.A1; const d = A.debugState(); const o = A.opening(); const sv = A.saveState(); return {
                    mode: d.mode, zoneName: d.zoneName, pos: { x: Math.round(d.playerPos.x*100)/100, z: Math.round(d.playerPos.z*100)/100 },
                    wakeActive: o.wake.active, openingPhase: o.phase, level: A.S.level, gold: A.S.gold, questDone: A.S.quest.map(q => q.done),
                    goddessAwakened: !!(A.S.goddess && A.S.goddess.awakened), relic: !!A.S.relic, resumed: sv.resumed, bootMode: sv.bootMode, hasSave: !!(sv.save && sv.save.hasSave), restoredZone: sv.restoredZone, restoredPos: sv.restoredPos, keptSave: sv.keptSave, restoreReason: sv.restoreReason }; }""")}
            except Exception as e:
                out[label] = {'sec': round(time.time() - t0, 1), 'err': str(e)[:300]}
            print(label, json.dumps(out[label], ensure_ascii=False), flush=True)
            ctx.close()
        br.close()
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
