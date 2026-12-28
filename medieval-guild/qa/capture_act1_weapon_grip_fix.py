#!/usr/bin/env python3
"""무기 손 그립 밀착 보정 · 어깨 관통 수정 — 본편 실화면(캐릭터 창 · 가방 3D 미리보기) 캡처 + 검증.

  python3 qa/capture_act1_weapon_grip_fix.py ranger     한 직업(캐릭터 창 · 가방)
  python3 qa/capture_act1_weapon_grip_fix.py all      4직업 순차
  python3 qa/capture_act1_weapon_grip_fix.py sheet     캡처 취합 시트

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 아님 · 실기기 FPS/발열 측정 불가)
  · 3직업(궁수 활 · 마법사 지팡이 · 도적 쌍단검) 무기 그립 피벗이 손바닥 중심(pos)에 오는지
  · 전사(warrior) 회귀 0(장검 · 기존 경로 그대로)
  · 캐릭터 창 · 가방 3D 미리보기에서도 같은 외형·무기·본
  · 콘솔 에러 0 · pageerror 0
"""
import functools, http.server, json, os, socketserver, sys, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536', '--mute-audio',
        '--disable-extensions', '--no-first-run', '--disable-background-networking', '--disable-sync']

HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
OUT_DIR = '/workspace/work/grip_qa/ingame_v2'
PROBE_JSON = '/workspace/work/grip_qa/grip_fix_probe.json'
os.makedirs(OUT_DIR, exist_ok=True)

EXP = {
    'ranger': {'weapon': 'wpn-bow', 'vis': 2, 'bone': ['DEF-handL']},
    'mage': {'weapon': 'wpn-staff', 'vis': 1, 'bone': ['DEF-handR']},
    'rogue': {'weapon': 'wpn-dagger', 'vis': 2, 'bone': ['DEF-handL', 'DEF-handR']},
    'warrior': {'weapon': None, 'vis': 0, 'bone': []},
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 15.0

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def add(res, name, ok, detail=''):
    res.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:1200]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:300], flush=True)
    try:
        if PROBE is not None and CURRENT_CLS:
            PROBE.setdefault(CURRENT_CLS, {})['results'] = res
            json.dump(PROBE, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass


PROBE = None
CURRENT_CLS = None


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:200])


WAKE_SKIP_JS = """() => { const A = window.A1; const w = A.opening().wake; if (w.active) A.skipWake('qa');
  if (A.S && A.S.unlocked) A.S.unlocked.attack = true; return true; }"""


def boot(pg, base, cls, gender='m', name='아셀'):
    pg.goto(base + URL_PATH + '?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, name), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=220000, polling=500)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=500)
    pg.wait_for_timeout(250)
    pg.evaluate(WAKE_SKIP_JS)
    try:
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=15000)
    except Exception:
        try:
            pg.evaluate(WAKE_SKIP_JS); pg.wait_for_timeout(600)
        except Exception:
            pass
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const A = window.A1; if (A.S) { A.S.unlocked.attack = true; A.S.mp = A.S.maxMp; } }")


def leave_cabin(pg):
    for _ in range(5):
        if pg.evaluate("() => window.A1.debugState().mode") != 'indoor':
            break
        pg.evaluate("""() => { const A = window.A1, p = A.player, W = window.Act1Config.WORLD.cabin;
            if (A.openDoor) A.openDoor(); p.x = W.maxX - 0.25; p.z = W.door.z; A.setMoveVector(1, 0); }""")
        pg.wait_for_timeout(900)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(200)


def grant_heirloom(pg):
    pg.evaluate("() => { const A = window.A1; if (A.forceQuest) A.forceQuest(0); if (A.S) { A.S.unlocked.attack = true; A.S.mp = A.S.maxMp; } }")
    pg.wait_for_timeout(400)


def close_popups(pg):
    for _ in range(4):
        st = pg.evaluate("() => { const A = window.A1; if (A && A.dogState) return A.dogState(); return null; }")
        if not st or not st.get('meetOpen'):
            break
        pg.evaluate("() => { try { window.A1.dogMeetLater(); } catch (e) {} }")
        pg.wait_for_timeout(200)
    pg.wait_for_timeout(120)


def wait_gear(pg, cls, timeout_s=30):
    exp = EXP[cls]
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        st = pg.evaluate("() => { const s = window.Act1ClassGearVisual.state().instances; return s[0] || null; }")
        if st and st.get('visibleRoots', 0) >= exp['vis'] and st.get('activeClass') == cls:
            return st
        pg.wait_for_timeout(500)
    return pg.evaluate("() => { const s = window.Act1ClassGearVisual.state().instances; return s[0] || null; }")


def grip_report(pg):
    return pg.evaluate("""() => { const s = window.Act1ClassGearVisual.state().instances[0];
        const M = window.Act1ClassGearVisual.MOUNTS;
        const r = window.Act1Player && window.Act1Player.heroRig ? window.Act1Player.heroRig : null;
        return { mounts: Object.keys(M).map(k => ({ k, pos: M[k].pos || null, socket: M[k].socket, bone: M[k].bone })) }; }""")


def shoot(pg, path):
    for _ in range(3):
        try:
            pg.screenshot(path=path, timeout=120000, type='png')
            return path
        except Exception:
            pg.wait_for_timeout(600)
    return None


def run_class(browser, base, cls):
    res = []
    errs = []
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, has_touch=False)
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    t0 = time.time()
    boot(pg, base, cls)
    print('   [t] boot %.0fs' % (time.time() - t0), flush=True)
    leave_cabin(pg)
    grant_heirloom(pg)
    cg = wait_gear(pg, cls, 30)
    print('   [t] gear %.0fs' % (time.time() - t0), flush=True)
    exp = EXP[cls]
    cg2 = pg.evaluate("() => { const s = window.Act1ClassGearVisual.state().instances[0]; const r = window.A1.player && window.A1.player.heroRig; let piv = null; if (r && r.classGear) { const out = []; for (const k in r.classGear.roots) { const rt = r.classGear.roots[k]; if (!rt.visible || !rt.parent) continue; const T = window.THREE; const wp = new T.Vector3(); rt.getWorldPosition(wp); const inv = rt.parent.matrixWorld.clone().invert(); const lp = wp.clone().applyMatrix4(inv); out.push({ id: k, parent: rt.parent.name, pivotInBone: lp.toArray().map(v => +v.toFixed(4)) }); } piv = out; } return { st: s, pivots: piv }; }")
    st = cg2.get('st') or {}
    piv = cg2.get('pivots') or []
    ok_vis = st.get('activeClass') == cls and st.get('visibleRoots') == exp['vis'] and (exp['weapon'] is None or st.get('weaponKey') == exp['weapon'])
    add(res, '[%s] 직업 무기·외형 부착' % cls, ok_vis, json.dumps({'weaponKey': st.get('weaponKey'), 'style': st.get('styleSet'), 'vis': st.get('visibleRoots'), 'roots': [(r['id'], r['parent']) for r in (st.get('roots') or []) if r.get('visible')], 'errors': st.get('errors')}, ensure_ascii=False))
    if cls != 'warrior':
        palm = {'DEF-handR': [0.01, 0.1, 0.012], 'DEF-handL': [-0.01, 0.1, 0.012]}
        handp = [p for p in piv if p.get('parent') in palm]
        ok_piv = bool(handp) and all(max(abs(a - b) for a, b in zip(p['pivotInBone'], palm.get(p['parent'], [9, 9, 9]))) < 1e-3 for p in handp)
        add(res, '[%s] 무기 그립 피벗 = 손바닥 중심(0.01·0.100·0.012)' % cls, ok_piv, json.dumps(handp, ensure_ascii=False))
    close_popups(pg)
    # 마을 광장으로
    pg.evaluate("""() => { const A = window.A1; const pl = window.Act1Config.WORLD.plaza || window.Act1Config.WORLD.village;
        if (A.warp) A.warp(pl.x - 9.5, pl.z + 3.0); A.setCamView(1); A.setCamYaw(0); A.setCamDist(7); A.setMoveVector(0, 0); }""")
    pg.wait_for_timeout(500)
    close_popups(pg)
    # ── 캐릭터 창 ──
    out = {'class': cls}
    try:
        pg.evaluate("() => { window.Act1CharWindow.open(); }")
        pg.wait_for_timeout(1200)
        for _ in range(40):
            info = pg.evaluate("() => window.Act1CharWindow.info()")
            inst = pg.evaluate("() => window.Act1ClassGearVisual.state().instances")
            cw = inst[1] if len(inst) > 1 else None
            if info.get('state') == 'ready' and info.get('headReady') and cw and cw.get('visibleRoots', 0) >= exp['vis']:
                break
            pg.wait_for_timeout(500)
        pg.wait_for_timeout(700)
        out['charwin'] = shoot(pg, os.path.join(OUT_DIR, '%s_charwin.png' % cls))
        print('   [t] charwin %.0fs' % (time.time() - t0), flush=True)
        out['charwin_info'] = pg.evaluate("() => ({ info: window.Act1CharWindow.info(), gear: window.Act1ClassGearVisual.state().instances[1] || null })")
        add(res, '[%s] 캐릭터 창 3D 미리보기 외형·무기 일치' % cls,
            bool(out['charwin_info']['gear']) and out['charwin_info']['gear'].get('weaponKey') == exp['weapon'] and out['charwin_info']['gear'].get('visibleRoots') == exp['vis'],
            json.dumps({'weaponKey': (out['charwin_info'].get('gear') or {}).get('weaponKey'), 'vis': (out['charwin_info'].get('gear') or {}).get('visibleRoots'), 'info': out['charwin_info'].get('info')}, ensure_ascii=False))
        pg.evaluate("() => window.Act1CharWindow.close()")
        pg.wait_for_timeout(400)
    except Exception as e:
        out['charwin_error'] = str(e)[:300]
        add(res, '[%s] 캐릭터 창 캡처' % cls, False, out['charwin_error'])
    # ── 가방 ──
    try:
        pg.evaluate("() => { const A = window.A1; if (A.openBag) A.openBag(); }")
        pg.wait_for_timeout(1200)
        for _ in range(40):
            info = pg.evaluate("() => window.Act1BagHeroPreview.info ? window.Act1BagHeroPreview.info() : null")
            inst = pg.evaluate("() => window.Act1ClassGearVisual.state().instances")
            bg = inst[2] if len(inst) > 2 else None
            if info and info.get('state') == 'ready' and info.get('headReady') and bg and bg.get('visibleRoots', 0) >= exp['vis']:
                break
            pg.wait_for_timeout(500)
        pg.wait_for_timeout(700)
        out['bag'] = shoot(pg, os.path.join(OUT_DIR, '%s_bag.png' % cls))
        print('   [t] bag %.0fs' % (time.time() - t0), flush=True)
        out['bag_info'] = pg.evaluate("() => ({ info: window.Act1BagHeroPreview.info ? window.Act1BagHeroPreview.info() : null, gear: window.Act1ClassGearVisual.state().instances[2] || null })")
        add(res, '[%s] 가방 3D 미리보기 외형·무기 일치' % cls,
            bool(out['bag_info']['gear']) and out['bag_info']['gear'].get('weaponKey') == exp['weapon'] and out['bag_info']['gear'].get('visibleRoots') == exp['vis'],
            json.dumps({'weaponKey': (out['bag_info'].get('gear') or {}).get('weaponKey'), 'vis': (out['bag_info'].get('gear') or {}).get('visibleRoots')}, ensure_ascii=False))
        pg.evaluate("() => { const A = window.A1; if (A.closeBag) A.closeBag(); }")
        pg.wait_for_timeout(400)
    except Exception as e:
        out['bag_error'] = str(e)[:300]
        add(res, '[%s] 가방 캡처' % cls, False, out['bag_error'])
    add(res, '[%s] 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False))
    print('   [t] done %.0fs' % (time.time() - t0), flush=True)
    ctx.close()
    return {'class': cls, 'results': res, 'console_errors': errs, 'out': out}


def build_sheets():
    """캐프처 취합 — ① 손 그립 3× 확대 4컷 시트 ② 캐릭터 창↔가방 비교 v2 시트."""
    from PIL import Image, ImageDraw, ImageFont
    FONT = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf'
    FONTB = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf'

    def fit_crop(im, box, size):
        c = im.crop(box)
        return c.resize(size, Image.LANCZOS)

    # ① 손 그립 초근접 4컷 — 캐릭터 창 실화면 150×150 픽셀 크롭을 3배(450×450)로 확대
    cuts = [
        ('ranger', '궁수 · 활 (왼손)', (505, 355, 655, 505)),
        ('mage', '마법사 · 지팡이 (오른손)', (290, 340, 440, 490)),
        ('rogue', '도적 · 단검 (오른손)', (335, 380, 485, 530)),
        ('rogue', '도적 · 단검 (왼손)', (480, 375, 630, 525)),
    ]
    TILE, PAD, CAP, HEAD = 450, 18, 46, 62
    W = PAD + TILE * 4 + PAD * 3 + PAD
    H = HEAD + TILE + CAP + PAD
    sheet = Image.new('RGB', (W, H), (18, 15, 12))
    d = ImageDraw.Draw(sheet)
    try:
        f_head = ImageFont.truetype(FONTB, 26); f_cap = ImageFont.truetype(FONT, 20)
    except Exception:
        f_head = f_cap = ImageFont.load_default()
    d.text((PAD, 16), '무기 손 그립 밀착 보정 — 캐릭터 창 실화면 손 부위 3× 확대 크롭 (수정 후)', font=f_head, fill=(255, 232, 190))
    for i, (cls, label, box) in enumerate(cuts):
        im = Image.open(os.path.join(OUT_DIR, '%s_charwin.png' % cls)).convert('RGB')
        tile = fit_crop(im, box, (TILE, TILE))
        x = PAD + i * (TILE + PAD)
        sheet.paste(tile, (x, HEAD))
        d.rectangle([x, HEAD, x + TILE - 1, HEAD + TILE - 1], outline=(120, 96, 60), width=1)
        d.text((x + 4, HEAD + TILE + 10), label, font=f_cap, fill=(240, 222, 190))
    close_path = '/workspace/downloads/act1-weapon-grip-closeup-fixed.png'
    sheet.save(close_path, optimize=True)
    print('closeup sheet →', close_path, sheet.size, flush=True)

    # ② 캐릭터 창 ↔ 가방 비교 v2 — 3직업 × 2열 (기존 v1 시트와 같은 구성)
    CELL_W, CELL_H = 401, 546
    ROWS = ['ranger', 'mage', 'rogue']
    NAMES = {'ranger': '궁수', 'mage': '마법사', 'rogue': '도적'}
    W2 = CELL_W * 2
    H2 = HEAD + (CELL_H + CAP) * 3
    sheet2 = Image.new('RGB', (W2, H2), (18, 15, 12))
    d2 = ImageDraw.Draw(sheet2)
    try:
        f_h2 = ImageFont.truetype(FONTB, 24); f_c2 = ImageFont.truetype(FONT, 19)
    except Exception:
        f_h2 = f_c2 = ImageFont.load_default()
    d2.text((12, 16), '3직업 캐릭터 창 ↔ 가방 3D 미리보기 — 무기 손 그립·어깨 보정 후 (v2)', font=f_h2, fill=(255, 232, 190))
    cw_box = (284, 160, 695, 720)     # 캐릭터 창: 캐릭터 영역 (글자·슬롯 일부 포함)
    bag_box = (88, 220, 455, 720)     # 가방: 3D 프리뷰 패널
    for r, cls in enumerate(ROWS):
        y = HEAD + r * (CELL_H + CAP)
        cw = Image.open(os.path.join(OUT_DIR, '%s_charwin.png' % cls)).convert('RGB')
        bg = Image.open(os.path.join(OUT_DIR, '%s_bag.png' % cls)).convert('RGB')
        sheet2.paste(fit_crop(cw, cw_box, (CELL_W, CELL_H)), (0, y))
        sheet2.paste(fit_crop(bg, bag_box, (CELL_W, CELL_H)), (CELL_W, y))
        d2.text((8, y + CELL_H + 10), '%s · 캐릭터 창' % NAMES[cls], font=f_c2, fill=(240, 222, 190))
        d2.text((CELL_W + 8, y + CELL_H + 10), '%s · 가방 3D 미리보기' % NAMES[cls], font=f_c2, fill=(240, 222, 190))
    v2_path = '/workspace/downloads/act1-3jobs-preview-charwin-bag-v2.png'
    sheet2.save(v2_path, optimize=True)
    print('charwin/bag v2 sheet →', v2_path, sheet2.size, flush=True)


def main():
    global PROBE, CURRENT_CLS
    steps = sys.argv[1:] or ['all']
    if steps == ['sheet']:
        build_sheets()
        return
    classes = ['ranger', 'mage', 'rogue', 'warrior'] if steps == ['all'] else steps
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]
    base = 'http://127.0.0.1:%d' % port
    probe = {}
    if os.path.exists(PROBE_JSON):
        try:
            probe = json.load(open(PROBE_JSON, encoding='utf-8'))
        except Exception:
            probe = {}
    PROBE = probe
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        for cls in classes:
            CURRENT_CLS = cls
            for attempt in range(1, 3):
                try:
                    browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                    try:
                        r = run_class(browser, base, cls)
                    finally:
                        browser.close()
                    probe[cls] = r
                    json.dump(probe, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
                    break
                except Exception as e:
                    print('ATTEMPT FAILED', cls, attempt, str(e)[:200], flush=True)
                    if attempt >= 2:
                        import traceback
                        traceback.print_exc()
    srv.shutdown()
    allres = [x for c in probe.values() for x in (c.get('results') or [])]
    ok = sum(1 for x in allres if x['ok'])
    print('\n════════ PASS %d / FAIL %d ════════' % (ok, len(allres) - ok), flush=True)


if __name__ == '__main__':
    main()
