#!/usr/bin/env python3
"""#91 서쪽 고향 마을 원경 교체 + 가방 v3 버프 줄·폴더 탭 겹침 — 실화면 QA (2026-12-29).

  QA_SIDE=desktop QA_STAGE=a      python3 qa/test_act1_west_village_bagfix.py   # 새 프로필: 오두막 → 마을 → 촌장 → 여신 강림 → 저장
  QA_SIDE=desktop QA_STAGE=b      python3 qa/test_act1_west_village_bagfix.py   # 같은 프로필 재부팅: 기도 《등불의 가호》 → 가방 v3 버프 줄·폴더 탭 겹침 계측 → 캡처
  QA_SIDE=desktop QA_STAGE=east   python3 qa/test_act1_west_village_bagfix.py   # 같은 프로필: 동쪽 사냥터 → 서쪽 마을 원경 캡처·계측
  QA_SIDE=mobile  ... (같은 3단계, 844×390)

기본 프로필/출력 경로: QA_WORK (기본 /workspace/work/village-bagfix-qa)
한계: 헤드리스 Chromium(SwiftShader) — 실기기 iPhone FPS·발열은 미측정.
"""
import base64, functools, http.server, json, math, os, shutil, socketserver, sys, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-village')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=2048', '--mute-audio']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
SIDE = os.environ.get('QA_SIDE', 'desktop')
STAGE = os.environ.get('QA_STAGE', 'a')
WORK = os.environ.get('QA_WORK', '/workspace/work/village-bagfix-qa')
OUT = os.path.join(WORK, 'out')
PROFILE = os.environ.get('QA_PROFILE', os.path.join(WORK, 'profiles', '%s_%s' % (SIDE, os.environ.get('QA_TAG', 'run'))))
RESULTS = []


def add(name, ok, detail=''):
    key = '%s.%s.%s' % (SIDE, STAGE, name)
    RESULTS.append({'name': key, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)


def save_results():
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, 'results_%s_%s.json' % (SIDE, STAGE))
    json.dump(RESULTS, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 10.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 128
    def handle_error(self, request, client_address): pass


def start_server():
    port = int(os.environ.get('QA_PORT', '8931' if SIDE == 'desktop' else '8932'))
    srv = TS(('127.0.0.1', port), functools.partial(Quiet, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, 'http://127.0.0.1:%d' % port


OVERFLOW_JS = r"""() => {
  const de = document.documentElement; const vw = innerWidth, vh = innerHeight; const bad = [];
  document.querySelectorAll('body *').forEach(e => {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
    if (e.closest('#a1Toast')) return;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    if (r.right > vw + 1.5 || r.bottom > vh + 1.5 || r.left < -1.5 || r.top < -1.5) {
      const id = e.id ? '#' + e.id : (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').slice(0, 2).join('.') : e.tagName);
      bad.push({ id: id.slice(0, 60), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) });
    }
  });
  return { docOverflowX: de.scrollWidth - vw, docOverflowY: de.scrollHeight - vh, offscreen: bad.slice(0, 10), offscreenCount: bad.length };
}"""

BAG_MEASURE_JS = r"""() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
  const vw = innerWidth, vh = innerHeight;
  const toast = q('#a1Toast'), tEl = q('#a1Toast .a1-toast'), folders = q('#bagFolders');
  const tr = (toast && getComputedStyle(toast).display !== 'none') ? r(toast) : null;
  const fr = r(folders);
  const overlap = (a, b) => { if (!a || !b) return 0; const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); return (w > 0 && h > 0) ? +(w * h).toFixed(2) : 0; };
  const folds = Array.from(document.querySelectorAll('#bagFolders .gfold')).map(e => {
    const rr = r(e); const cx = (rr.l + rr.r) / 2, cy = (rr.t + rr.b) / 2; const hit = document.elementFromPoint(cx, cy);
    return { txt: e.textContent, ...rr, inView: rr.l >= 0 && rr.t >= 0 && rr.r <= vw && rr.b <= vh, hit: !!(hit && (hit === e || e.contains(hit))), on: e.classList.contains('on'), ovToast: overlap(tr, rr) };
  });
  const grid = q('#bagGrid'), wrap = q('#a1Bag .gbag-gridwrap'), cells = document.querySelectorAll('#bagGrid .gcell');
  const c0 = r(cells[0]), cLast = r(cells[cells.length - 1]);
  const hp = (window.Act1BagHeroPreview && window.Act1BagHeroPreview.info) ? window.Act1BagHeroPreview.info() : null;
  let hero = null; if (hp) hero = { state: hp.state, camDist: hp.camDist, size: hp.size, canvasInBag: hp.canvasInBag, headReady: hp.headReady, w: hp.w, h: hp.h };
  const st = window.A1.bagState();
  const b = window.A1.goddessShrine().buff;
  const hud = (window.A1Hud && window.A1Hud.buffState) ? window.A1Hud.buffState() : null;
  return {
    vw, vh, bagOpen: !!window.A1.bagOpen,
    toast: tr, toastText: tEl ? tEl.textContent : null, toastDisplay: toast ? getComputedStyle(toast).display : null, toastZ: toast ? getComputedStyle(toast).zIndex : null,
    folders: fr, folds, foldsOverlapToast: +folds.reduce((s, f) => s + (f.ovToast || 0), 0).toFixed(2), toastFoldersOverlap: overlap(tr, fr),
    grid: r(grid), gridwrap: r(wrap), cells: cells.length, cell0: c0, cellLast: cLast,
    scrollH: wrap.scrollHeight, clientH: wrap.clientHeight,
    fit5: (cells.length === 25) && (cLast.b <= wrap.getBoundingClientRect().bottom + 0.6) && (wrap.scrollHeight <= wrap.clientHeight + 0.5),
    square: c0 ? Math.abs(c0.w - c0.h) <= 0.6 : false,
    hero, folder: st.folder, itemCount: st.items, cap: (document.getElementById('bagCap') || {}).textContent,
    buff: { active: b.active, remainMin: b.remainMin, name: b.name }, hudBuff: hud ? { visible: hud.visible, active: hud.active, label: hud.label, remainMin: hud.remainMin } : null,
    docOverflow: [document.documentElement.scrollWidth - vw, document.documentElement.scrollHeight - vh],
    bagHead: r(q('#a1Bag .gbag-head')), frame: r(q('#a1Bag .gbag-frame'))
  };
}"""


def boot(pw, base, side, fresh_profile):
    if fresh_profile:
        try: shutil.rmtree(PROFILE)
        except Exception: pass
    os.makedirs(PROFILE, exist_ok=True)
    if side == 'desktop':
        vw, vh = 1440, 900
        kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=1, user_agent=DESKTOP_UA)
    else:
        vw, vh = 844, 390
        kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=1, user_agent=MOBILE_UA, has_touch=True, is_mobile=True)
    ctx = pw.chromium.launch_persistent_context(user_data_dir=PROFILE, args=ARGS, **kw)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    pg.set_default_timeout(180000)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    def on_console(m):
        if m.type != 'error': return
        if "GLTFLoader: Couldn't load texture blob" in m.text: return
        errs.append('console:' + m.text[:300])
    pg.on('console', on_console)
    url = base + '/medieval-guild/act1.html?mode=new&class=warrior&gender=m&name=%s&a1time=day&v3dscale=0.5&v3dquality=low' % quote('아셀')
    t0 = time.time()
    pg.goto(url, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    print('[%s/%s boot %.1fs]' % (side, STAGE, time.time() - t0), flush=True)
    try:
        pg.evaluate("() => { try { window.Act1World.renderer.setPixelRatio(0.5); window.dispatchEvent(new Event('resize')); } catch (e) {} }")
    except Exception:
        pass
    try:
        cdp = ctx.new_cdp_session(pg)
    except Exception:
        cdp = None
    return ctx, pg, errs, cdp, url


def set_ts(pg, v):
    pg.evaluate("(v) => { window.__A1_TIME_SCALE = v; }", v)


def wait_fn(pg, expr, timeout=150000, ts=None, label=""):
    if ts is not None: set_ts(pg, ts)
    t0 = time.time()
    try:
        pg.wait_for_function(expr, timeout=timeout, polling=150)
    finally:
        if ts is not None: set_ts(pg, 1)
    print('[wait %s %.1fs]' % (label or expr, time.time() - t0), flush=True)


def shot(pg, name, cdp=None):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name)
    try:
        pg.evaluate("() => { const t = document.getElementById('lsfs-tip'); if (t && t.parentNode) t.parentNode.removeChild(t); }")
    except Exception:
        pass
    if cdp is not None:
        try:
            res = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True, 'captureBeyondViewport': False})
            open(p, 'wb').write(base64.b64decode(res['data']))
            print('[shot-cdp] ' + p, flush=True)
            return p
        except Exception as e:
            print('[shot-cdp fail] %s' % str(e)[:120], flush=True)
    try:
        pg.screenshot(path=p, timeout=180000)
        print('[shot] ' + p, flush=True)
        return p
    except Exception as e:
        print('[shot fail] %s' % str(e)[:160], flush=True)
        return None


def teleport(pg, x, z, yaw=None):
    if yaw is None:
        pg.evaluate("([x, z]) => { const A = window.A1; A.player.x = x; A.player.z = z; if (A.player.group) { A.player.group.position.x = x; A.player.group.position.z = z; } }", [x, z])
    else:
        pg.evaluate("([x, z, y]) => { const A = window.A1; A.player.x = x; A.player.z = z; A.player.yaw = y; if (A.player.group) { A.player.group.position.x = x; A.player.group.position.z = z; } }", [x, z, yaw])


def dismiss_dog(pg, wait_ms=2500):
    try:
        pg.wait_for_function("() => { const m = document.getElementById('dkMeet'); return !!m && !m.classList.contains('dk-hidden'); }", timeout=wait_ms, polling=100)
        pg.evaluate("() => { const b = document.getElementById('dkMeetLater'); if (b) b.click(); }")
        pg.wait_for_timeout(300)
    except Exception:
        pass


def wait_village_ready(pg, timeout=240000):
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=timeout, polling=300)
    except Exception as e:
        print('village ready timeout', str(e)[:100], flush=True)


# ══════════════════════════ STAGE A — 새 프로필 → 마을 → 여신 강림 → 저장 ══════════════════════════
def stage_a(pw, base, side):
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=True)
    s0 = pg.evaluate("() => { const A = window.A1; const sv = A.saveState(); return { mode: A.mode, wake: !!A.opening().wake.active, level: A.S.level, hasSave: !!(sv.save && sv.save.hasSave), ov: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] }; }")
    add('01-fresh-cabin', s0['mode'] == 'indoor' and s0['wake'] is True and s0['hasSave'] is False and s0['ov'] == [0, 0], json.dumps(s0, ensure_ascii=False))
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=30000)
    pg.wait_for_timeout(250)
    teleport(pg, -0.15, -0.3, math.pi)
    pg.wait_for_timeout(600)
    flash_ok = False
    for _try in range(8):
        pg.evaluate("() => window.A1.interactNow()")
        try:
            pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=12000, polling=150)
            flash_ok = True; break
        except Exception:
            pg.wait_for_timeout(500)
    if flash_ok:
        pg.wait_for_timeout(350)
        pg.evaluate("() => { const b = document.getElementById('a1FlashVideoSkip'); if (b) b.click(); }")
    else:
        print('flash video skip fallback (modal did not show)', flush=True)
    wait_fn(pg, "() => window.A1.opening().chestCinema.phase === 'return'", timeout=120000, ts=2, label='chest return')
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=120000)
    pg.wait_for_timeout(300)
    opened = False
    for _ in range(6):
        pg.evaluate("() => window.A1.interactNow()")
        try:
            pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=4000)
            opened = True; break
        except Exception:
            pg.wait_for_timeout(400)
    add('01-heirloom-popup', opened, 'popup=%s' % opened)
    pg.evaluate("() => { const b = document.getElementById('popOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=10000)
    pg.wait_for_timeout(200)
    teleport(pg, 3.15, 1.45)
    wait_fn(pg, "() => window.A1.mode === 'outdoor'", timeout=120000, ts=2, label='cabin auto door → village')
    wait_village_ready(pg)
    pg.wait_for_timeout(900)
    pg.evaluate("() => { try { if (window.A1.dogMeetLater) A1.dogMeetLater(); } catch (e) {} }")
    teleport(pg, 1.86, -10.19)
    for _try in range(4):
        try:
            wait_fn(pg, "() => window.A1.mode === 'chief'", timeout=15000, ts=2, label='chief auto door in')
            break
        except Exception:
            teleport(pg, 1.86, -10.19); pg.wait_for_timeout(400)
    wait_fn(pg, "() => window.A1.mode === 'chief'", timeout=60000, ts=2, label='chief in confirm')
    wait_fn(pg, "() => window.A1.chiefMeetState().phase === 'talk'", timeout=120000, ts=4, label='chief talk')
    wait_fn(pg, "() => window.A1.chiefMeetState().lineDone === true", timeout=120000, ts=2, label='chief line0 typed')
    pg.wait_for_timeout(400)
    pg.evaluate("() => { const A = window.A1; A.chiefDlgSetLine(3, true); A.chiefDlgAdvance('qa'); }")
    wait_fn(pg, "() => window.A1.chiefMeetState().done === true", timeout=60000, ts=3, label='chief dialogue complete')
    pg.wait_for_timeout(400)
    pg.evaluate("() => { const b = document.getElementById('letterOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.skillBookState().open === true", timeout=10000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const b = document.getElementById('skillBookOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.S.unlocked.skillBook === true", timeout=10000)
    pg.wait_for_timeout(300)
    teleport(pg, 1.0, 0.0); pg.wait_for_timeout(500)
    for _try in range(4):
        teleport(pg, 4.0, 1.515)
        try:
            wait_fn(pg, "() => window.A1.mode === 'outdoor'", timeout=15000, ts=2, label='chief auto door out')
            break
        except Exception:
            pg.wait_for_timeout(400)
    wait_fn(pg, "() => window.A1.mode === 'outdoor'", timeout=60000, ts=2, label='chief out confirm')
    pg.wait_for_timeout(300)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    teleport(pg, 1.2, 2.2, math.pi)
    wait_fn(pg, "() => window.A1.goddessShrine().awakened === true", timeout=150000, label='goddess descent (QA fast)')
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const b = document.getElementById('relicOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.relicState().open === false", timeout=8000)
    pg.wait_for_timeout(300)
    dismiss_dog(pg, 1200)
    try: pg.evaluate("() => { if (window.A1.saveNow) window.A1.saveNow(); }")
    except Exception: pass
    pg.wait_for_timeout(400)
    st = pg.evaluate("() => { const sv = window.A1.saveState(); const d = window.A1.debugState(); return { hasSave: !!(sv.save && sv.save.hasSave), q: window.A1.S.quest.map(q=>!!q.done), relic: !!window.A1.relicState().owned, awakened: window.A1.goddessShrine().awakened, mode: d.mode }; }")
    add('01-village-goddess-saved', st['hasSave'] is True and st['awakened'] is True and st['relic'] is True and st['q'][:3] == [True, True, True] and st['mode'] == 'outdoor', json.dumps(st, ensure_ascii=False))
    add('console-pageerror-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    save_results()
    try: ctx.close()
    except Exception: pass


# ══════════════════════════ STAGE B — 기도 버프 + 가방 v3 겹침 ══════════════════════════
def stage_b(pw, base, side):
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=False)
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=90000, polling=200)
    except Exception as e:
        print('free wait', str(e)[:100], flush=True)
    wait_village_ready(pg)
    pg.wait_for_timeout(900)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    dismiss_dog(pg, 2500)
    # 기도 → 《등불의 가호》 15분
    teleport(pg, 2.6, 1.3); pg.wait_for_timeout(700)
    tgt = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, label: window.A1.interactLabel })")
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(500)
    b1 = pg.evaluate("""() => { const g = window.A1.goddessShrine(); const b = (window.A1Hud && window.A1Hud.buffState) ? window.A1Hud.buffState() : null;
      return { active: g.buff.active, remainMin: g.buff.remainMin, name: g.buff.name, hud: b ? { visible: b.visible, active: b.active, remainMin: b.remainMin, label: b.label } : null }; }""")
    add('02-pray-goddess-buff-active', b1['active'] is True and 1 <= b1['remainMin'] <= 15 and b1['name'] == '등불의 가호' and b1['hud'] is not None and b1['hud']['visible'] is True and b1['hud']['active'] is True and b1['hud']['label'] == '등불의 가호',
        'target=%s(신규 기도=%s) buff=%s · hud=%s' % (tgt['tgt'], tgt['tgt'] == 'goddess', b1['active'], b1['hud']))
    # HUD 《등불의 가호》 활성 링 — 버프 활성 상태 증빙 컷
    pg.evaluate("() => { const p = window.A1.player; p.yaw = Math.atan2(4.0 - p.x, 0.35 - p.z); window.A1.setCamView(1); window.A1.setCamYaw(-0.62); window.A1.setCamDist(8.5); window.A1.setMoveVector(0, 0); }")
    pg.wait_for_timeout(900)
    pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(500)
    shot(pg, 'buffring_%s.png' % side, cdp)
    # 가방 채우기(14종 지급 → 24칸 중 21개 → 5줄 25칸)
    filled = pg.evaluate("""() => { const A = window.A1; const ids = ['u_iron_helm','u_leather_armor','u_wool_cloak','u_spear','u_bow','u_staff','u_wood_shield','r_plate_cuirass','r_gauntlets','r_crossbow','r_mace','r_wand','s_greaves','s_chainmail'];
      let n = 0; for (const id of ids) { try { if (A.qaGrantCatalog(id)) n++; } catch (e) {} }
      try { A.S.potions.hp = 3; A.S.potions.mp = 2; } catch (e) {}
      A.updateHud(); return { n, bagCount: A.debugState().backpack.length }; }""")
    print('[bag fill]', json.dumps(filled), flush=True)
    dismiss_dog(pg, 400)
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(900)
    try:
        pg.wait_for_function("() => { const f = document.querySelector('#a1Bag .gbag-frame'); if (!f) return false; const r = f.getBoundingClientRect(); return Math.abs(r.width - Math.min(1240, innerWidth)) < 2; }", timeout=20000, polling=150)
    except Exception as e:
        print('bag a1pop wait', str(e)[:80], flush=True)
    dismiss_dog(pg, 300)
    # 토스트 큐 비우기(카메라 시점 등 다른 알림이 앞서 나가지 않게) → 기도 직후와 같은 《등불의 가호》 버프 줄을 띄워 그 순간 계측·캡처
    pg.evaluate("() => { window.__qaToastOrig = window.A1.toast; window.A1.toast = () => {}; }")
    try:
        pg.wait_for_function("() => document.querySelectorAll('#a1Toast .a1-toast').length === 0", timeout=15000, polling=150)
    except Exception:
        pass
    pg.wait_for_timeout(2600)
    buff_toast_shown = False
    pg.evaluate("() => { window.A1.toast = window.__qaToastOrig; window.A1.toast('《등불의 가호》 — 15분 · 공격력 +10% · 방어력 +10% · 경험치 +15%'); }")
    try:
        pg.wait_for_function("() => { const t = document.querySelector('#a1Toast .a1-toast'); return !!t && t.textContent.indexOf('등불의 가호') >= 0; }", timeout=6000, polling=60)
        buff_toast_shown = True
    except Exception:
        pass
    pg.wait_for_timeout(250)
    m = pg.evaluate(BAG_MEASURE_JS)
    shot(pg, 'bag_%s.png' % side, cdp)   # 토스트(버프 줄)가 실제로 떠 있는 순간을 즉시 캡처
    add('02-buff-toast-present-in-dom', buff_toast_shown is True and '등불의 가호' in (m.get('toastText') or ''),
        'toastText=%s display=%s (가방 열린 동안 DOM 존재=%s · 표시 여부는 아래 겹침 항목 참조)' % ((m.get('toastText') or '')[:80], m.get('toastDisplay'), buff_toast_shown))
    print('[bag measure]', json.dumps(m, ensure_ascii=False)[:1200], flush=True)
    add('02-buff-toast-vs-folder-tabs-overlap-zero', m['toastFoldersOverlap'] == 0 and m['foldsOverlapToast'] == 0,
        'toast=%s display=%s folders=%s overlap=%.2fpx² foldsOverlap=%.2fpx²' % (json.dumps(m['toast']), m['toastDisplay'], json.dumps(m['folders']), m['toastFoldersOverlap'], m['foldsOverlapToast']))
    # 구 동작(수정 전) 재현 수치 — 모바일에서 토스트가 구역 안내 배너 아래(옛 top≈31px)에 뜨던 때의 겹침 면적
    sim = pg.evaluate(r"""() => { const style = document.createElement('style'); style.id = 'qa-sim-legacy-toast';
      style.textContent = '@media (max-width:960px){ body:has(#a1Bag:not(.a1-hidden)) #a1Toast{ display:flex !important; top:31px !important; } }';
      document.head.appendChild(style); const t = document.getElementById('a1Toast'), f = document.getElementById('bagFolders');
      const tr = t.getBoundingClientRect(), fr = f.getBoundingClientRect(); const w = Math.min(tr.right, fr.right) - Math.max(tr.left, fr.left), h = Math.min(tr.bottom, fr.bottom) - Math.max(tr.top, fr.top);
      const out = { toastTop: +tr.top.toFixed(1), toastBottom: +tr.bottom.toFixed(1), foldersTop: +fr.top.toFixed(1), foldersBottom: +fr.bottom.toFixed(1), overlap: (w > 0 && h > 0) ? +(w * h).toFixed(1) : 0, overlapW: Math.max(0, +w.toFixed(1)), overlapH: Math.max(0, +h.toFixed(1)) };
      style.remove(); return out; }""")
    print('[before-sim legacy toast@top31 vs folders]', json.dumps(sim, ensure_ascii=False), flush=True)
    add('02-before-sim-legacy-overlap-diagnostic', True, 'legacy(top31) vs folders overlap=%s px² (w=%s × h=%s) — 참고 진단' % (sim['overlap'], sim['overlapW'], sim['overlapH']))
    add('02-folder-tabs-4-visible-in-viewport', len(m['folds']) == 4 and all(f['inView'] and f['hit'] for f in m['folds']) and [f['txt'] for f in m['folds']] == ['전체', '장비', '스킬책', '물약·재료'],
        'folds=%s' % json.dumps([{ 't': f['txt'], 'r': f['r'], 'b': f['b'], 'inView': f['inView'], 'hit': f['hit'] } for f in m['folds']], ensure_ascii=False)[:420])
    add('02-mobile-5rows-25cells-fit-square', m['cells'] == 25 and m['fit5'] is True and m['square'] is True and m['docOverflow'] == [0, 0],
        'cells=%s cell=%.1fx%.1f gridBottom=%.1f wrapBottom=%.1f scroll=%s/%s fit5=%s square=%s ov=%s' % (m['cells'], m['cell0']['w'], m['cell0']['h'], m['cellLast']['b'], m['gridwrap']['b'], m['scrollH'], m['clientH'], m['fit5'], m['square'], m['docOverflow']))
    hz = m.get('hero') or {}
    add('02-bag-hero-preview-archive-0.83-kept', hz.get('state') == 'ready' and hz.get('canvasInBag') is True and isinstance(hz.get('camDist'), (int, float)) and 5.2 <= hz['camDist'] <= 6.6,
        'hero=%s' % json.dumps(hz, ensure_ascii=False)[:260])
    # 폴더 탭 4종 클릭 → 폴더 전환 동작 확인
    clicks = []
    for key in ('gear', 'book', 'supply', 'all'):
        res = pg.evaluate("""(key) => { const b = document.querySelector('#bagFolders .gfold[data-folder="' + key + '"]'); if (!b) return null; const r = b.getBoundingClientRect();
          const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          const hittable = !!(hit && (hit === b || b.contains(hit))); b.click();
          const st = window.A1.bagState(); return { hittable, folder: st.folder, on: !!document.querySelector('#bagFolders .gfold[data-folder="' + key + '"].on'), filterCount: st.filterCount, cells: document.querySelectorAll('#bagGrid .gcell').length, gridText: document.getElementById('bagCount').textContent }; }""", key)
        pg.wait_for_timeout(120)
        clicks.append({'key': key, **(res or {})})
    add('02-folder-tabs-clickable-all-4', all(c.get('hittable') is True and c.get('folder') == c.get('key') and c.get('on') is True for c in clicks), json.dumps(clicks, ensure_ascii=False)[:420])
    pg.wait_for_timeout(2200)   # 토스트가 사라진 뒤 가방만 다시 캡처
    shot(pg, 'bag_%s_clean.png' % side, cdp)
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(300)
    ov = pg.evaluate(OVERFLOW_JS)
    add('02-overflow-zero', ov['docOverflowX'] == 0 and ov['docOverflowY'] == 0 and ov['offscreenCount'] == 0, json.dumps(ov, ensure_ascii=False)[:300])
    add('console-pageerror-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    save_results()
    try: ctx.close()
    except Exception: pass


# ══════════════════════════ STAGE EAST — 서쪽 마을 원경 ══════════════════════════
def stage_east(pw, base, side):
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=False)
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=90000, polling=200)
    except Exception as e:
        print('free wait', str(e)[:100], flush=True)
    wait_village_ready(pg)
    pg.wait_for_timeout(600)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    dismiss_dog(pg, 2000)
    # b2 와 같은 진행 상태(퀘스트 4~8) + 전투 도끼
    pg.evaluate("""() => { const A = window.A1; ['helm','cape','armor','pants','gloves','boots','offhand','belt','amulet','ring1','ring2'].forEach(s => { try { A.qaUnequip(s); } catch (e) {} });
      for (let i = 3; i <= 7; i++) A.forceQuest(i); A.qaUnlockSkill2(); A.qaGrantCatalog('u_battleaxe'); A.qaEquipCatalog('u_battleaxe'); A.updateHud(); }""")
    pg.wait_for_timeout(300)
    tr = pg.evaluate("() => window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' })")
    print('zoneTravel ->', tr, flush=True)
    wait_fn(pg, "() => window.A1.debugState().mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=150000, ts=2, label='travel east_field')
    wait_fn(pg, "() => window.A1.zoneState().east.ready === true", timeout=150000, label='east ready')
    pg.wait_for_timeout(900)
    dismiss_dog(pg, 1500)
    # QA #83 과 동일 구도: x=10 에서 서쪽 바라보기
    pg.evaluate("""() => { const A = window.A1; A.warp(10.0, 1.4); A.player.yaw = -Math.PI / 2; A.setCamView(1); A.setCamYaw(Math.PI / 2); A.setCamDist(11.5); A.forceZoneRender(); }""")
    pg.wait_for_timeout(1200)
    try: pg.evaluate("() => { if (window.A1.dogMeetLater) A1.dogMeetLater(); }")
    except Exception: pass
    # 구역 안내 배너·토스트가 사라진 뒤 깨끗한 구도(기존 before 캡처와 동일 조건) — 최대 9초 대기
    try:
        pg.wait_for_function("() => { const z = document.getElementById('a1Zone'); return !z || parseFloat(getComputedStyle(z).opacity || '0') <= 0.05; }", timeout=9000, polling=200)
    except Exception as e:
        print('zone banner fade wait', str(e)[:100], flush=True)
    pg.evaluate("() => { try { window.A1.toast = () => {}; } catch (e) {} const t = document.getElementById('a1Toast'); if (t) while (t.firstChild) t.removeChild(t.firstChild); }")
    pg.wait_for_timeout(400)
    pg.evaluate("() => window.A1.forceZoneRender()")
    pg.wait_for_timeout(700)
    shot(pg, 'horizon_%s.png' % side, cdp)
    # 원경 계측 — 정점 단위 화면 투영(상단 잘림 0)·재질(전부 MeshStandardMaterial)·삼각형 수
    info = pg.evaluate(r"""() => { try {
      const EXT = window.__A1EXT; const ctl = EXT && EXT.east && EXT.east.ctl; const cx = ctl && ctl.context; const vh = cx && cx.villageHorizon; if (!vh) return { present: false };
      const cam = ctl.getCamera(); const T = window.THREE; const g = vh.group;
      g.updateMatrixWorld(true);
      let meshes = 0, std = 0, basic = 0, tris = 0, topSY = 1e9, botSY = -1e9, minSX = 1e9, maxSX = -1e9, minY = 1e9, maxY = -1e9;
      const per = [], matSet = {};
      g.traverse((o) => { if (!o.isMesh || !o.geometry) return; meshes++; const m = o.material; matSet[m.name || 'x'] = 1;
        if (m && m.isMeshStandardMaterial) std++; if (m && m.isMeshBasicMaterial) basic++;
        const p = o.geometry.attributes.position, mw = o.matrixWorld.elements; tris += Math.round(p.count / 3); let mt = 1e9, my = -1e9;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const wx = mw[0] * x + mw[4] * y + mw[8] * z + mw[12], wy = mw[1] * x + mw[5] * y + mw[9] * z + mw[13], wz = mw[2] * x + mw[6] * y + mw[10] * z + mw[14];
          const v = new T.Vector3(wx, wy, wz).project(cam); const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
          if (sy < topSY) topSY = sy; if (sy > botSY) botSY = sy; if (sx < minSX) minSX = sx; if (sx > maxSX) maxSX = sx; if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (sy < mt) mt = sy; if (wy > my) my = wy; }
        per.push({ mat: m.name, topSY: +mt.toFixed(1), maxY: +my.toFixed(2) }); });
      return { present: true, children: g.children.length, mats: vh.mats.length, flickers: vh.flickers.length, smoke: vh.smoke.length, zone: vh.zone,
        meshes, standard: std, basic, tris, matNames: Object.keys(matSet), topScreenY: +topSY.toFixed(2), bottomScreenY: +botSY.toFixed(1),
        spanX: [Math.round(minSX), Math.round(maxSX)], worldY: [+minY.toFixed(2), +maxY.toFixed(2)], per: per.slice(0, 40),
        fog: !!cx.scene.fog, cam: { fov: cam.fov, aspect: +cam.aspect.toFixed(2), pos: [cam.position.x, cam.position.y, cam.position.z].map((n) => +n.toFixed(2)) } };
    } catch (e) { return { err: String(e && e.message || e) }; } }""")
    print('[horizon info]', json.dumps({ k: info.get(k) for k in ('present', 'children', 'mats', 'flickers', 'smoke', 'meshes', 'standard', 'basic', 'tris', 'topScreenY', 'bottomScreenY', 'spanX', 'worldY', 'cam', 'err') if k in info }, ensure_ascii=False), flush=True)
    for p_ in (info.get('per') or []):
        print('   [mat]', json.dumps(p_, ensure_ascii=False), flush=True)
    add('03-village-horizon-present-standard-pbr', bool(info.get('present')) and info.get('meshes', 0) >= 10 and info.get('basic', 1) == 0 and info.get('standard', 0) == info.get('meshes', -1) and info.get('tris', 0) > 2000,
        'children=%s mats=%s flickers=%s smoke=%s meshes=%s standard=%s basic=%s tris=%s mats=%s' % (info.get('children'), info.get('mats'), info.get('flickers'), info.get('smoke'), info.get('meshes'), info.get('standard'), info.get('basic'), info.get('tris'), ','.join((info.get('matNames') or [])[:24])))
    add('03-village-horizon-peaks-not-clipped', isinstance(info.get('topScreenY'), (int, float)) and info['topScreenY'] >= 0,
        'topScreenY=%s (>=0 이면 화면 상단 잘림 0) bottomScreenY=%s worldY=%s spanX=%s' % (info.get('topScreenY'), info.get('bottomScreenY'), info.get('worldY'), info.get('spanX')))
    add('03-village-horizon-scene-fog-lights', info.get('fog') is True and info.get('flickers', 0) >= 8 and info.get('smoke', 0) >= 6,
        'fog=%s flickers=%s smoke=%s flickers>=8 · smoke>=6' % (info.get('fog'), info.get('flickers'), info.get('smoke')))
    # 모바일은 같은 구도의 모바일 원경 컷은 이 단계에서 함께 저장됨(horizon_<side>.png)
    # 다른 대기 톤 확인(선택): setPreset? 생략 — zone tint 는 unit 로 검증
    tint = pg.evaluate("""() => { try { const cx = window.__A1EXT.east.ctl.context; const vh = cx.villageHorizon; const out = {}; const cur = vh.zone; for (const z of ['meadow', 'pinehill', 'watchtower']) { window.__A1EXT.east.ctl.setAtmosphere ? null : null; } return { zone: cur, sampleColor: vh.mats[0] ? vh.mats[0].color.getHexString() : null }; } catch (e) { return { err: String(e) }; } }""")
    print('[tint]', json.dumps(tint, ensure_ascii=False), flush=True)
    add('console-pageerror-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    save_results()
    try: ctx.close()
    except Exception: pass


def main():
    srv, base = start_server()
    try:
        with sync_playwright() as pw:
            if STAGE == 'a': stage_a(pw, base, SIDE)
            elif STAGE == 'b': stage_b(pw, base, SIDE)
            elif STAGE == 'east': stage_east(pw, base, SIDE)
            else: raise SystemExit('unknown QA_STAGE ' + STAGE)
    finally:
        srv.shutdown()


main()
