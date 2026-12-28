#!/usr/bin/env python3
"""act2_arden.html — 《다크 솔트》 2막 아덴 외성 대도시·내성 성채 1차 씬 캡처 + QA (2026-12-28).

  python3 qa/capture_act2_arden.py                (medieval-guild 폴더에서)
  python3 qa/capture_act2_arden.py --shots front,overview
  python3 qa/capture_act2_arden.py --qa-only

산출(기본 → /workspace/downloads):
  act2-arden-v2-front.png        데스크톱 1440×900 정면(도시→성문·해자·도개교·운하)  ← 정본 시안 v2 구도
  act2-arden-v2-overview.png     데스크톱 1440×900 전체뷰(외성 대도시 + 내성 성채)
  act2-arden-v2-gate.png         성문 근경(쇠사슬 도개교 · 내려진 쇠창살 · 경비병)
  act2-arden-v2-waterway.png     성벽 밑 지하수로 출구(녹슨 쇠창살 + 터널 암흑 + 물결)
  act2-arden-v2-canal.png        운하 · 인도교 · 나룻배 물결
  act2-arden-v2-market.png       시장 광장(노점·게시판·대장장이 화덕 + 판석 돌길)
  act2-arden-v2-player.png       플레이어 시점 1/3
  act2-arden-v2-mobile.png       모바일 844×390 (HUD·미니맵·조이스틱)
  /workspace/work/arden_act2_probe.json
"""
import argparse, functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=2048']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
PAGE = 'act2_arden.html'

SHOTS = [
    # id, cam preset, w, h, mobile, filename
    ('front', 'front', 1440, 900, False, 'act2-arden-v2-front'),
    ('overview', 'overview', 1440, 900, False, 'act2-arden-v2-overview'),
    ('gate', 'gate', 1440, 900, False, 'act2-arden-v2-gate'),
    ('waterway', 'waterway', 1440, 900, False, 'act2-arden-v2-waterway'),
    ('canal', 'canal', 1440, 900, False, 'act2-arden-v2-canal'),
    ('market', 'market', 1440, 900, False, 'act2-arden-v2-market'),
    ('player', '1', 1440, 900, False, 'act2-arden-v2-player'),
    ('mobile', 'front', 844, 390, True, 'act2-arden-v2-mobile'),
]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class QuietTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server(root):
    srv = QuietTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def attach(pg, bucket):
    pg.on('console', lambda m: bucket['console'].append({'type': m.type, 'text': m.text[:500]}) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    pg.on('response', lambda r: bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300]) if r.status >= 400 else None)


def goto(pg, url):
    last = None
    for _ in range(4):
        try:
            pg.goto(url, wait_until='domcontentloaded', timeout=90000)
            return
        except Exception as e:  # 공유 GPU 호스트 간헐 ERR_ABORTED
            last = e
            time.sleep(2.0)
    raise last


def wait_ready(pg, timeout_s=240):
    pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=timeout_s * 1000)


def run_shots(pw, base, wanted, out):
    for sid, cam, w, h, mobile, fname in SHOTS:
        if wanted and sid not in wanted:
            continue
        bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1,
                             user_agent=MOBILE_UA if mobile else DESKTOP_UA, has_touch=mobile)
        pg = ctx.new_page()
        attach(pg, bucket)
        t0 = time.time()
        goto(pg, f'{base}/{PAGE}?manual=1&clean=1&cam={cam}' + ('&touch=1' if mobile else ''))
        try:
            wait_ready(pg, 300)
        except Exception as e:
            bucket['ready_timeout'] = str(e)[:200]
        ready_s = round(time.time() - t0, 1)
        info0 = pg.evaluate("() => window.__ARDEN_INFO__ ? window.__ARDEN_INFO__() : null")
        # 한 프레임 스텝(시간 흐름 반영) 후 캡처
        t1 = time.time()
        pg.evaluate("() => { window.__ARDEN_STEP__(2, 0.05); }")
        shot_s = round(time.time() - t1, 1)
        pg.wait_for_timeout(180)
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        info = pg.evaluate("() => window.__ARDEN_INFO__()")
        out['shots'].append({'id': sid, 'path': path, 'ready_s': ready_s, 'shot_s': shot_s, 'size': [w, h],
                             'errors': info['errors'][:6], 'stats': {k: info['stats'][k] for k in ('tris', 'glbTris', 'houses', 'glbs', 'cityTris')},
                             'gate': {k: info['stats']['gate'][k] for k in ('t', 'bridgeAngle', 'portcullisDown', 'doorsClosed') if k in info['stats']['gate']}})
        for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
            out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
        print('shot', sid, path, 'ready', ready_s, 's · shot', shot_s, 's · tris', out['shots'][-1]['stats']['tris'], 'errors', len(info['errors']), flush=True)
        ctx.close(); br.close()


def run_qa(pw, base, out):
    """데스크톱 1440×900 — 이동·충돌·시점·상호작용·구역·오디오 검증."""
    qa = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        qa['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:240]})
        qa['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), name, '·', str(detail)[:160], flush=True)

    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?manual=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__ARDEN_INFO__()")
    check('ready · 콘솔 오류 0', len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    st = info['stats']
    check('가옥 15~25채 · GLB 12종+ 배치', 15 <= st['houses'] <= 25 and st['glbs'] >= 16,
          f"houses {st['houses']} glbs {st['glbs']} keys {st['glbKeys']} tris {st['tris']} glbTris {st['glbTris']}")
    g = st['gate']
    check('성문: 도개교 하강(평시) · 문짝 닫힘', abs(g.get('bridgeAngle', 9)) < 0.08 and bool(g.get('doorsClosed')),
          f"t {g.get('t')} bridge {g.get('bridgeAngle')} portcullisDown {g.get('portcullisDown')} doorsClosed {g.get('doorsClosed')}")
    check('안전 구역: 우하단 전투 버튼 0 · 미니맵 표시', info['ui']['combatButtons'] == 0 and info['ui']['minimapVisible'] and info['ui']['minimapSize'][0] >= 90,
          f"combat {info['ui']['combatButtons']} minimap {info['ui']['minimapSize']} rightBtns {info['ui']['hudRight']}")
    check('hero 리그 · 클립 로드', info['player']['heroOk'], f"clip {info['player']['heroClip']} head {info['player']['head']}")

    # ── WASD 이동 (전방 W: 카메라 yaw 0 → −Z 북쪽) ──
    p0 = pg.evaluate("() => window.__ARDEN_SIM__(1, 0.033)")
    pg.keyboard.down('KeyW'); p1 = pg.evaluate("() => window.__ARDEN_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    check('WASD 이동 — W 45프레임 북쪽 전진', p1['z'] < p0['z'] - 4.0, f"z {p0['z']} → {p1['z']} (clip {pg.evaluate('() => window.__ARDEN_INFO__().player.heroClip')})")
    pg.keyboard.down('KeyD'); p2 = pg.evaluate("() => window.__ARDEN_SIM__(20, 1/30)"); pg.keyboard.up('KeyD')
    check('WASD 이동 — D 동쪽 이동', p2['x'] > p1['x'] + 1.0, f"x {p1['x']} → {p2['x']}")
    # Shift 질주
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, 86)")
    pg.keyboard.down('ShiftLeft'); pg.keyboard.down('KeyW'); p3 = pg.evaluate("() => window.__ARDEN_SIM__(30, 1/30)"); pg.keyboard.up('KeyW'); pg.keyboard.up('ShiftLeft')
    check('Shift 질주 — 30프레임 5m+', p3['z'] < 86 - 5.0, f"z {p3['z']} speed {p3['speed']}")

    # ── 운하 충돌: 운하 띠로 진입 불가, 인도교로는 건널 수 있음 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(13.0, 58.0)")
    pg.keyboard.down('KeyD'); pc = pg.evaluate("() => window.__ARDEN_SIM__(45, 1/30)"); pg.keyboard.up('KeyD')
    check('운하 충돌 — 다리 밖 호안에서 막힘', pc['x'] < 15.9, f"x {pc['x']} (호안 끝 15.6)")
    pg.evaluate("() => window.__ARDEN_TELEPORT__(14.0, 48.0)")   # 인도교 z=48
    pg.keyboard.down('KeyD'); pb1 = pg.evaluate("() => window.__ARDEN_SIM__(28, 1/30)")
    pb = pg.evaluate("() => window.__ARDEN_SIM__(50, 1/30)"); pg.keyboard.up('KeyD')
    check('운하 인도교 통행 + 아치 높이', pb['x'] > 23.2 and pb1['y'] > 0.95, f"x {pb1['x']} → {pb['x']} · arch mid y {pb1['y']} (지면 0.30)")

    # ── 해자·성문 통제: 도개교를 건너 쇠창살 앞에서 정지 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, 38.0)")
    pg.keyboard.down('KeyW'); pm = pg.evaluate("() => window.__ARDEN_SIM__(160, 1/30)"); pg.keyboard.up('KeyW')
    check('도개교 통행 → 쇠창살 앞 정지', pm['z'] <= 25.2 and pm['z'] >= 24.0, f"z {pm['z']} (정지선 24.55+0.42)")
    info2 = pg.evaluate("() => window.__ARDEN_INFO__()")
    check('내성 구역 전환(도개교 위 z≤35.4)', info2['player']['zone'] == 'inner', f"zone {info2['player']['zone']} z {info2['player']['z']}")

    # ── 경비병 상호작용 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(1.2, 37.2)")
    pg.evaluate("() => window.__ARDEN_SIM__(3, 0.033)")
    poi = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    check('경비병 POI 감지', poi == 'gate', f"activePoi {poi}")
    pg.keyboard.press('KeyE')
    dlg = pg.evaluate("() => ({ open: window.__ARDEN_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })")
    check('경비병 대사 「성문 통제」', dlg['open'] and '통제' in dlg['text'], dlg['name'] + ' / ' + dlg['text'][:60].replace('\n', ' '))

    # ── 카메라 360° 드래그 ──
    v0 = pg.evaluate("() => window.__ARDEN_VIEW__()")
    pg.mouse.move(720, 450); pg.mouse.down(); pg.mouse.move(900, 470, steps=6); pg.mouse.up()
    pg.evaluate("() => window.__ARDEN_STEP__(1, 0.016)")
    v1 = pg.evaluate("() => window.__ARDEN_VIEW__()")
    check('카메라 드래그 회전', abs(v1['yaw'] - v0['yaw']) > 0.3 and abs(v1['pitch'] - v0['pitch']) > 0.01, f"yaw {v0['yaw']} → {v1['yaw']} pitch {v0['pitch']} → {v1['pitch']}")
    # 시점 버튼 1/3 → 2/3 → 3/3
    pg.click('#btnCam'); c1 = pg.evaluate("() => window.__ARDEN_INFO__().camera.view")
    pg.click('#btnCam'); c2 = pg.evaluate("() => window.__ARDEN_INFO__().camera.view")
    lab = pg.evaluate("() => document.getElementById('camState').textContent")
    check('시점 3뷰 순환 버튼', c1 != c2 and lab.endswith('/3'), f"views → {c1} → {c2} label {lab}")

    # ── 지하수로 POI + 미니맵 전체 지도 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(15.2, 39.0)"); pg.evaluate("() => window.__ARDEN_SIM__(3, 0.033)")
    wpoi = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    check('지하수로 출구 POI', wpoi == 'waterway', f"activePoi {wpoi}")
    pg.click('#minimapBtn'); mopen = pg.evaluate("() => document.getElementById('fullMap').classList.contains('show')")
    pg.click('#fullMap'); mclosed = pg.evaluate("() => !document.getElementById('fullMap').classList.contains('show')")
    check('미니맵 → 전체 지도 열기/닫기', mopen and mclosed, f"open {mopen} close {mclosed}")

    # ── BGM (제스처 후 AudioContext running · 마디 스케줄) ──
    pg.click('#btnBgm'); pg.click('#btnBgm')
    pg.keyboard.press('KeyW'); pg.keyboard.press('KeyS')  # 제스처
    pg.wait_for_timeout(2200)
    au = pg.evaluate("() => window.__ARDEN_AUDIO__ ? window.__ARDEN_AUDIO__.getState() : null")
    check('BGM 프로시저럴 Web Audio — running · 마디/음 발행', bool(au) and au.get('ctxState') == 'running' and au.get('bars', 0) > 0 and au.get('notes', 0) > 0,
          f"state {au.get('ctxState') if au else None} bars {au.get('bars') if au else 0} notes {au.get('notes') if au else 0} zone {au.get('zone') if au else None} gains {au.get('gains') if au else None}")
    info3 = pg.evaluate("() => window.__ARDEN_INFO__()")
    check('최종 콘솔·페이지 오류 0', len(info3['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0,
          f"err {len(info3['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    out['qa'] = qa
    out['console'].extend(bucket['console']); out['pageerrors'].extend(bucket['pageerrors'])
    out['requestfailed'].extend(bucket['requestfailed']); out['http_errors'].extend(bucket['http_errors'])
    ctx.close(); br.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default='/workspace/work/arden_act2_probe.json')
    ap.add_argument('--shots', default='')
    ap.add_argument('--qa-only', action='store_true')
    ap.add_argument('--no-qa', action='store_true')
    ap.add_argument('--no-shots', action='store_true')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'qa': None}
    with sync_playwright() as pw:
        if not args.no_shots and not args.qa_only:
            run_shots(pw, base, wanted, out)
        if not args.no_qa:
            run_qa(pw, base, out)
    try:
        with open(args.probe, 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write failed', e)
    qa = out.get('qa')
    if qa:
        print(f"QA {qa['passed']}/{qa['passed'] + qa['failed']} PASS · console {len(out['console'])} pageerrors {len(out['pageerrors'])}")
    srv.shutdown()


if __name__ == '__main__':
    main()
