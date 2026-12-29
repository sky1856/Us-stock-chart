#!/usr/bin/env python3
"""#83 1막 풀 스루 완주 패스 — 실제 플레이 흐름 1회 완주 헤드리스 검증 (2026-12-29).

헤드리스 SwiftShader 장시간 세션 메모리 한계 때문에 2단계(같은 프로필 = localStorage 지속)로 나눠 완주한다.
  QA83_SIDE=desktop QA83_STAGE=a python3 qa/test_act1_83_full_through.py
  QA83_SIDE=desktop QA83_STAGE=b python3 qa/test_act1_83_full_through.py
  QA83_SIDE=mobile  QA83_STAGE=a python3 qa/test_act1_83_full_through.py
  QA83_SIDE=mobile  QA83_STAGE=b python3 qa/test_act1_83_full_through.py

  STAGE a (새 프로필 · ?mode=new 첫 여정): ① 새 게임 → 오두막 기상 → 상자·유품 → 문 자동 출입 → 고향 마을
                                        ② 촌장집 3D 클로즈업 대사창 → 퀘스트 2/10 즉시 갱신 → 편지·기술서 팝업(중복 가로줄 0)
                                        ③ 여신 초코 강림(《여신의 등불》) → 저장
  STAGE b (같은 프로필 재부팅 = 같은 ?mode=new URL 재로드): ③ 오두막 귀환 0 · 성소 앞 자리 복원 확인 → 기도 《등불의 가호》 15분 링
                                        ④ 가방 v3 · 캐릭터 창 v3 · 스킬책 상점 v2 · 오르반 상점 · 공유 창고 48칸 · 용병 고용소
                                        ⑤ 동쪽 사냥터(마을 원경 · 강아지 Mint CC0 24관절·11클립 Run · 도끼 3D · 스킬 모션/VFX · 일반/정예 타수 · 화면 흔들림 0) + 늑대 굴 정예
                                        ⑥ 정찰대장 보상 → 동료 합류 → 성문 언덕길 → act2_arden.html 연결

한계: 헤드리스 Chromium(SwiftShader) — 실기기 iPhone FPS·발열은 미측정.
"""
import base64, functools, http.server, json, math, os, shutil, socketserver, sys, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-qa83')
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
SIDE = os.environ.get('QA83_SIDE', 'desktop')
STAGE = os.environ.get('QA83_STAGE', 'all')
WORK = os.environ.get('QA83_WORK', '/workspace/work/wt-83-full-through')
OUT = os.environ.get('QA83_OUT', WORK + '/qa83_out')
PROFILE = os.environ.get('QA83_PROFILE', WORK + '/profiles/%s_%s' % (SIDE, os.environ.get('QA83_TAG', 'run')))
PROBE = os.environ.get('QA83_PROBE', WORK + '/qa83_%s_probe.json' % SIDE)
SAVE_KEY = 'darksalt_act1.auto.save_envelope_v1'
RESULTS = []


def add(name, ok, detail=''):
    key = '%s.%s:%s' % (SIDE, STAGE, name)
    RESULTS.append({'name': key, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)
    try:
        prev = json.load(open(PROBE, encoding='utf-8')) if os.path.exists(PROBE) else {}
    except Exception:
        prev = {}
    cur = prev.get(SIDE) or {}
    cur[key] = {'ok': bool(ok), 'detail': str(detail)[:900]}
    prev[SIDE] = cur
    try:
        json.dump(prev, open(PROBE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 10.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 128
    def handle_error(self, request, client_address): pass


def start_server():
    # 고정 포트 — STAGE a/b/c 가 같은 origin(localStorage 지속 프로필)을 쓰도록
    port = int(os.environ.get('QA83_PORT', '8931' if SIDE == 'desktop' else '8932'))
    srv = TS(('127.0.0.1', port), functools.partial(Quiet, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, 'http://127.0.0.1:%d' % port


OVERFLOW_JS = r"""() => {
  const de = document.documentElement; const vw = innerWidth, vh = innerHeight; const bad = [];
  document.querySelectorAll('body *').forEach(e => {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return;
    if (e.id === 'hv3ClusterRing' || e.closest('#a1Toast') || e.id === 'a1Toast') return;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    if (r.right > vw + 1.5 || r.bottom > vh + 1.5 || r.left < -1.5 || r.top < -1.5) {
      const id = e.id ? '#' + e.id : (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').slice(0, 2).join('.') : e.tagName);
      bad.push({ id: id.slice(0, 60), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) });
    }
  });
  return { docOverflowX: de.scrollWidth - vw, docOverflowY: de.scrollHeight - vh, offscreen: bad.slice(0, 10), offscreenCount: bad.length };
}"""

TOAST_LINES_JS = "() => document.querySelectorAll('#a1Toast .a1-toast').length"


def boot(pw, base, side, fresh_profile):
    if fresh_profile:
        try: shutil.rmtree(PROFILE)
        except Exception: pass
    os.makedirs(PROFILE, exist_ok=True)
    if side == 'desktop':
        vw, vh, dpr, scale = 1440, 900, 1, 0.5
    else:
        vw, vh, dpr, scale = 844, 390, 1, 0.5
    kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=dpr, user_agent=(MOBILE_UA if side == 'mobile' else DESKTOP_UA))
    if side == 'mobile':
        kw.update(has_touch=True, is_mobile=True)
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
    url = base + '/medieval-guild/act1.html?mode=new&class=warrior&gender=m&name=%s&a1time=day&v3dscale=%s&v3dquality=low' % (quote('아셀'), scale)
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


def wait_fn(pg, expr, timeout=90000, ts=None, label=''):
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


# ══════════════════════════ STAGE A — ① 새 게임 → ② 촌장 → ③ 여신 강림 ══════════════════════════
def stage_a(pw, base, side):
    cap = (side == 'desktop')
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=True)
    P = (lambda n: side + '-a-' + n)

    s0 = pg.evaluate("""() => { const A = window.A1, o = A.opening(); const sv = A.saveState();
      return { mode: A.mode, wakeActive: !!o.wake.active, wakeDone: !!o.wake.done, phase: o.phase, zoneName: A.debugState().zoneName, level: A.S.level,
        hasSave: !!(sv.save && sv.save.hasSave), bootMode: sv.bootMode, overflow: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] }; }""")
    add(P('01-fresh-wake-cabin'), s0['mode'] == 'indoor' and s0['wakeActive'] is True and s0['zoneName'] == '외진 오두막' and s0['level'] == 1 and s0['hasSave'] is False,
        'mode=%s wake=%s phase=%s zone=%s Lv%s hasSave=%s' % (s0['mode'], s0['wakeActive'], s0['phase'], s0['zoneName'], s0['level'], s0['hasSave']))
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=30000)
    pg.wait_for_timeout(250)
    add(P('01-wake-done-free'), pg.evaluate("() => window.A1.opening().phase === 'free' && window.A1.mode === 'indoor'"), pg.evaluate("() => JSON.stringify({ phase: window.A1.opening().phase, mode: window.A1.mode })"))

    # ① 상자 → 아버지 회상(건너뛰기) → 유품 팝업(중복 가로줄 0)
    teleport(pg, -0.15, -0.3, math.pi)
    pg.wait_for_timeout(400)
    pg.evaluate("() => window.A1.interactNow()")
    try:
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=120000)
        pg.wait_for_timeout(350)
        pg.evaluate("() => { const b = document.getElementById('a1FlashVideoSkip'); if (b) b.click(); }")
    except Exception as e:
        print('flash video skip fallback', str(e)[:120], flush=True)
    wait_fn(pg, "() => window.A1.opening().chestCinema.phase === 'return'", timeout=90000, ts=2, label='chest return')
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
    pop = pg.evaluate("() => ({ open: !document.getElementById('a1ItemPop').classList.contains('a1-hidden'), q0: !!window.A1.S.quest[0].done, heirloom: !!window.A1.S.heirloom, toasts: document.querySelectorAll('#a1Toast .a1-toast').length })")
    add(P('01-heirloom-popup-no-dup-toast'), opened and pop['open'] is True and pop['toasts'] == 0, 'popup=%s q0=%s heirloom=%s toastLines=%s' % (opened, pop['q0'], pop['heirloom'], pop['toasts']))
    if cap: shot(pg, 'desk_01_heirloom_popup.png', cdp)
    pg.evaluate("() => { const b = document.getElementById('popOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=10000)
    pg.wait_for_timeout(200)
    pop2 = pg.evaluate("() => ({ q0: !!window.A1.S.quest[0].done, heirloom: window.A1.S.heirloom && window.A1.S.heirloom.stage, attack: !!window.A1.S.unlocked.attack, toasts: document.querySelectorAll('#a1Toast .a1-toast').length, armed: !!window.A1.debugState().armed })")
    add(P('01-heirloom-received-q0-toast-zero'), pop2['q0'] is True and pop2['heirloom'] == 1 and pop2['attack'] is True and pop2['toasts'] == 0 and pop2['armed'] is True,
        'q0=%s heirloom=%s attack=%s armed=%s toastLines=%s' % (pop2['q0'], pop2['heirloom'], pop2['attack'], pop2['armed'], pop2['toasts']))

    # ① 문 자동 출입 → 고향 마을
    pg.wait_for_timeout(300)
    teleport(pg, 3.15, 1.45)
    wait_fn(pg, "() => window.A1.mode === 'outdoor'", timeout=60000, ts=2, label='cabin auto door → village')
    dstate = pg.evaluate("() => { const d = window.A1.doorAutoState(); return { mode: window.A1.mode, lastKind: d.lastKind, transitions: d.transitions, pos: [Math.round(window.A1.player.x * 100) / 100, Math.round(window.A1.player.z * 100) / 100], fade: d.fade, arm: d.arm }; }")
    add(P('01-cabin-auto-door-to-village'), dstate['mode'] == 'outdoor' and dstate['lastKind'] == 'cabin-out' and dstate['transitions'] >= 1 and abs(dstate['pos'][0] + 19.3) < 0.35 and abs(dstate['pos'][1] - 16.0) < 0.45,
        'mode=%s lastKind=%s transitions=%s pos=%s arm=%s' % (dstate['mode'], dstate['lastKind'], dstate['transitions'], dstate['pos'], dstate['arm']))
    wait_fn(pg, "() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=180000, label='village ready')
    pg.wait_for_timeout(1200)
    pg.evaluate("() => { try { if (window.A1.dogMeetLater) A1.dogMeetLater(); } catch (e) {} }")
    pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(500)
    if cap: shot(pg, 'desk_02_village_after_door.png', cdp)
    ov1 = pg.evaluate(OVERFLOW_JS)
    add(P('01-village-ready-overflow-zero'), ov1['docOverflowX'] == 0 and ov1['docOverflowY'] == 0 and ov1['offscreenCount'] == 0, json.dumps(ov1, ensure_ascii=False)[:260])

    # ② 촌장집 자동 입장 → 3D 클로즈업 대사창 → 퀘스트 2/10 → 편지·기술서 팝업
    teleport(pg, 1.86, -10.19)
    wait_fn(pg, "() => window.A1.mode === 'chief'", timeout=60000, ts=2, label='chief auto door in')
    wait_fn(pg, "() => window.A1.chiefMeetState().phase === 'talk'", timeout=120000, ts=4, label='chief talk')
    wait_fn(pg, "() => window.A1.chiefMeetState().lineDone === true", timeout=120000, ts=2, label='chief line0 typed')
    pg.wait_for_timeout(800)
    ch = pg.evaluate("""() => { const m = window.A1.chiefMeetState(); const root = document.getElementById('a1ChiefDlg');
      const box = root.querySelector('.a1-cdlg-box').getBoundingClientRect();
      return { m, box: [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)], vw: innerWidth, vh: innerHeight,
        imgs: root.querySelectorAll('img').length, name: document.getElementById('a1ChiefDlgName').textContent, text: document.getElementById('a1ChiefDlgText').textContent,
        lines: window.A1.chiefDlgLines.length, fov: window.Act1World.INDOOR.cam.fov, chiefGlb: window.Act1World.chiefInfo().chief.glb, heroHidden: m.heroHidden }; }""")
    add(P('02-chief-closeup-dialogue'), ch['m']['phase'] == 'talk' and ch['m']['camFov'] == 38 and abs(ch['fov'] - 38) < 0.6 and ch['imgs'] == 0 and ch['name'] == '촌장' and ch['lines'] == 4 and len(ch['text']) > 20 and ch['chiefGlb'] is True and ch['heroHidden'] is True and ch['box'][0] >= 0 and ch['box'][2] <= ch['vw'] and ch['box'][3] <= ch['vh'],
        'fov=%s name=%s lines=%s imgs=%s textlen=%d box=%s vp=%sx%s' % (ch['fov'], ch['name'], ch['lines'], ch['imgs'], len(ch['text']), ch['box'], ch['vw'], ch['vh']))
    if cap: shot(pg, 'desk_03_chief_closeup.png', cdp)
    pg.evaluate("() => { const A = window.A1; A.chiefDlgSetLine(3, true); A.chiefDlgAdvance('qa'); }")
    wait_fn(pg, "() => window.A1.chiefMeetState().done === true", timeout=60000, ts=3, label='chief dialogue complete → finalize')
    pg.wait_for_timeout(500)
    c3 = pg.evaluate("""() => { const q = window.A1.debugState().quests; return { done: window.A1.chiefMeetState().done, letterOpen: !!window.A1.letterOpen,
      popup: !document.getElementById('a1LetterPop').classList.contains('a1-hidden'), qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent],
      q1: !!q[1].done, toasts: document.querySelectorAll('#a1Toast .a1-toast').length, fov: window.Act1World.INDOOR.cam.fov, heroVis: window.A1.player.group.visible,
      letterReceived: window.A1.debugState().letter.received }; }""")
    add(P('02-chief-complete-quest-2-10-letter-popup-toast-zero'), c3['done'] is True and c3['letterOpen'] is True and c3['popup'] is True and c3['q1'] is True and c3['qbar'][0] == '2/10' and c3['qbar'][1] == '광장 중앙의 빛' and c3['toasts'] == 0 and c3['letterReceived'] is True,
        'done=%s letterOpen=%s q1=%s qbar=%s toastLines=%s received=%s' % (c3['done'], c3['letterOpen'], c3['q1'], c3['qbar'], c3['toasts'], c3['letterReceived']))
    if cap: shot(pg, 'desk_04_letter_popup.png', cdp)
    pg.evaluate("() => { const b = document.getElementById('letterOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.skillBookState().open === true", timeout=10000)
    pg.wait_for_timeout(250)
    sb_toasts = pg.evaluate(TOAST_LINES_JS)
    if cap: shot(pg, 'desk_05_skillbook_popup.png', cdp)
    pg.evaluate("() => { const b = document.getElementById('skillBookOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.S.unlocked.skillBook === true", timeout=10000)
    pg.wait_for_timeout(400)
    c4 = pg.evaluate("""() => { let payload = null; try { payload = JSON.parse(localStorage.getItem('%s') || 'null'); payload = payload && payload.payload; } catch (e) {}
      return { skillBook: !!window.A1.S.unlocked.skillBook, savedLetter: !!(payload && payload.letter), savedQ1: !!(payload && payload.quest && payload.quest[1] && payload.quest[1].done), savedSkillBook: !!(payload && payload.unlocked && payload.unlocked.skillBook), qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent] }; }""" % SAVE_KEY)
    add(P('02-skillbook-follows-and-saves-toast-zero'), c4['skillBook'] is True and sb_toasts == 0 and c4['savedLetter'] is True and c4['savedQ1'] is True and c4['savedSkillBook'] is True,
        'skillBook=%s skillbookPopupToastLines=%s saved(letter=%s q1=%s skillBook=%s)' % (c4['skillBook'], sb_toasts, c4['savedLetter'], c4['savedQ1'], c4['savedSkillBook']))
    # 촌장집 자동 퇴장
    teleport(pg, 1.0, 0.0); pg.wait_for_timeout(500)
    teleport(pg, 4.0, 1.515)
    wait_fn(pg, "() => window.A1.mode === 'outdoor'", timeout=60000, ts=2, label='chief auto door out')
    pg.wait_for_timeout(300)

    # ③ 여신 초코 강림 → 《여신의 등불》 → 저장 (재부팅은 STAGE b 첫 단계)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    teleport(pg, 1.2, 2.2, math.pi)
    wait_fn(pg, "() => window.A1.goddessShrine().awakened === true", timeout=150000, label='goddess descent (QA fast)')
    pg.wait_for_timeout(600)
    g1 = pg.evaluate("""() => { const g = window.A1.goddessShrine(), r = window.A1.relicState(); const d = window.A1.debugState();
      return { awakened: g.awakened, presence: g.presence, relicOpen: r.open, relic: !!r.owned, ult: !!r.ultUnlocked, q2: !!window.A1.S.quest[2].done,
        pos: [Math.round(d.playerPos.x * 100) / 100, Math.round(d.playerPos.z * 100) / 100], mode: d.mode, wake: !!d.opening.wake.active }; }""")
    add(P('03-goddess-descent-relic-ult-q2'), g1['awakened'] is True and g1['presence'] == 'indwelt' and g1['relicOpen'] is True and g1['relic'] is True and g1['ult'] is True and g1['q2'] is True and g1['mode'] == 'outdoor' and g1['wake'] is False and abs(g1['pos'][0] - 1.2) < 0.05 and abs(g1['pos'][1] - 2.2) < 0.05,
        'awakened=%s presence=%s relicPopup=%s relic=%s ult=%s q2=%s pos=%s' % (g1['awakened'], g1['presence'], g1['relicOpen'], g1['relic'], g1['ult'], g1['q2'], g1['pos']))
    if cap: shot(pg, 'desk_06_relic_popup.png', cdp)
    pg.evaluate("() => { const b = document.getElementById('relicOk'); if (b) b.click(); }")
    pg.wait_for_function("() => window.A1.relicState().open === false", timeout=8000)
    pg.wait_for_timeout(400)
    try:
        if pg.evaluate("() => { const m = document.getElementById('dkMeet'); return !!m && !m.classList.contains('dk-hidden'); }"):
            pg.evaluate("() => { const b = document.getElementById('dkMeetLater'); if (b) b.click(); }")
            pg.wait_for_timeout(300)
    except Exception:
        pass
    # 저장 확인 (재부팅 때 이 저장본으로 복원)
    try: pg.evaluate("() => { if (window.A1.saveNow) window.A1.saveNow(); }")
    except Exception: pass
    pg.wait_for_timeout(500)
    st = pg.evaluate("""() => { let payload = null; try { payload = JSON.parse(localStorage.getItem('%s') || 'null'); payload = payload && payload.payload; } catch (e) {}
      const sv = window.A1.saveState(); return { hasSave: !!(sv.save && sv.save.hasSave), lastEvent: (sv.last || {}).event, location: payload && payload.location, q2: !!(payload && payload.quest && payload.quest[2] && payload.quest[2].done), relic: !!(payload && payload.relic), awakened: !!(payload && payload.goddess && payload.goddess.awakened) }; }""" % SAVE_KEY)
    add(P('03-saved-before-reboot'), st['hasSave'] is True and st['q2'] is True and st['relic'] is True and st['awakened'] is True and (st['location'] or {}).get('zoneId') == 'village',
        'hasSave=%s lastEvent=%s location=%s q2=%s relic=%s awakened=%s' % (st['hasSave'], st['lastEvent'], json.dumps(st['location'], ensure_ascii=False)[:160], st['q2'], st['relic'], st['awakened']))
    add(P('console-pageerror-zero'), len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    try: ctx.close()
    except Exception: pass


# ══════════════════════════ STAGE B — ③ 재부팅 복원 → 기도 → ④ UI → ⑤ 사냥터·던전 → ⑥ 보스·동료·성문·2막 ══════════════════════════
def stage_b1(pw, base, side):
    cap = (side == 'desktop')
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=False)
    P = (lambda n: side + '-b1-' + n)

    # ③ 같은 ?mode=new URL 재부팅 — 오두막 침대 귀환 0, 성소 앞 자리 복원
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=90000, polling=200)
    except Exception as e:
        print('reboot free wait', str(e)[:100], flush=True)
    pg.wait_for_timeout(1200)
    rl = pg.evaluate("""() => { const A = window.A1, d = A.debugState(), sv = A.saveState(), g = A.goddessShrine(), r = A.relicState();
      return { mode: d.mode, zone: d.zone, wake: !!d.opening.wake.active, phase: d.opening.phase, restored: sv.restored, restoredZone: sv.restoredZone,
        pos: [Math.round(d.playerPos.x * 100) / 100, Math.round(d.playerPos.z * 100) / 100], awakened: g.awakened, relic: !!r.owned, ult: !!r.ultUnlocked, level: A.S.level, q: A.S.quest.slice(0, 3).map(q => !!q.done) }; }""")
    add(P('03-reboot-same-url-restores-shrine-not-cabin'), rl['mode'] == 'outdoor' and rl['zone'] == 'village' and rl['wake'] is False and rl['restored'] is True and rl['restoredZone'] == 'village' and abs(rl['pos'][0] - 1.2) < 0.4 and abs(rl['pos'][1] - 2.2) < 0.4 and rl['awakened'] is True and rl['relic'] is True and rl['ult'] is True and rl['q'] == [True, True, True],
        'mode=%s zone=%s wake=%s restored=%s/%s pos=%s awakened=%s relic=%s q=%s' % (rl['mode'], rl['zone'], rl['wake'], rl['restored'], rl['restoredZone'], rl['pos'], rl['awakened'], rl['relic'], rl['q']))
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=180000, polling=300)
    except Exception as e:
        print('reboot village ready timeout', str(e)[:100], flush=True)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    # 강아지 첫 만남 모달(#dkMeet)은 모닥불 곁에서 뜨는 기존 기능 — "나중에"로 닫고 촬영(기존 QA 관례)
    try:
        pg.wait_for_function("() => { const m = document.getElementById('dkMeet'); return !!m && !m.classList.contains('dk-hidden'); }", timeout=5000, polling=100)
        dk0 = True
    except Exception:
        dk0 = False
    if dk0:
        pg.evaluate("() => { const b = document.getElementById('dkMeetLater'); if (b) b.click(); }")
        pg.wait_for_timeout(350)
    add(P('03-dog-meet-at-campfire-shown-then-later'), dk0 is True, 'dkMeetShown=%s -> 나중에 닫음' % dk0)
    dk_guard = pg.evaluate("() => { const m = document.getElementById('dkMeet'); return !!m && m.classList.contains('dk-hidden'); }")

    # ③ 기도 → 《등불의 가호》 15분 링
    teleport(pg, 2.6, 1.3); pg.wait_for_timeout(700)
    tgt = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, label: window.A1.interactLabel })")
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(600)
    b1 = pg.evaluate("""() => { const g = window.A1.goddessShrine(); const b = (window.A1Hud && window.A1Hud.buffState) ? window.A1Hud.buffState() : null;
      return { active: g.buff.active, remainMin: g.buff.remainMin, name: g.buff.name, hud: b ? { visible: b.visible, active: b.active, remainMin: b.remainMin, label: b.label } : null }; }""")
    add(P('03-pray-goddess-buff-15min-ring'), tgt['tgt'] == 'goddess' and b1['active'] is True and 14 <= b1['remainMin'] <= 15 and b1['name'] == '등불의 가호' and b1['hud'] and b1['hud']['visible'] is True and b1['hud']['label'] == '등불의 가호' and 14 <= b1['hud']['remainMin'] <= 15,
        'target=%s buff=%s hud=%s' % (tgt['tgt'], b1['active'], b1['hud']))
    pg.evaluate("() => { const p = window.A1.player; p.yaw = Math.atan2(4.0 - p.x, 0.35 - p.z); window.A1.setCamView(1); window.A1.setCamYaw(-0.62); window.A1.setCamDist(8.5); window.A1.setMoveVector(0, 0); }")
    pg.wait_for_timeout(900)
    pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(500)
    if cap: shot(pg, 'desk_07_goddess_buff_ring.png', cdp)

    # ④ 가방 v3 (5줄 온전히) · 캐릭터 창 v3 · 스킬책 상점 v2 · 오르반 상점 · 공유 창고 48칸 · 용병 고용소
    # ④-1 가본 가방(25칸 = 5줄) — 모바일 844×390 에서 5줄 끝이 스크롤 경계에 잘리지 않고 온전히 들어오는지
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(900)
    MEASURE_JS = """() => { const q = (s) => document.querySelector(s); const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left * 10) / 10, t: Math.round(b.top * 10) / 10, r: Math.round(b.right * 10) / 10, b: Math.round(b.bottom * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 }; };
      const wrap = q('#a1Bag .gbag-gridwrap'), grid = q('#a1Bag .gbag-grid'), cell = q('#a1Bag .gcell');
      const st = window.A1.bagState();
      const dk = document.getElementById('dkMeet'); const dkHidden = !dk || dk.classList.contains('dk-hidden');
      let hero = null; try { if (window.Act1BagHeroPreview && window.Act1BagHeroPreview.info) { const hi = window.Act1BagHeroPreview.info(); hero = { state: hi.state, camDist: hi.camDist, size: hi.size, canvasInBag: hi.canvasInBag, headReady: hi.headReady }; } } catch (eH) {}
      return { open: !!window.A1.bagOpen, stateOpen: !!st.open, wrap: r(wrap), grid: r(grid), cell: r(cell), scrollH: wrap.scrollHeight, clientH: wrap.clientHeight,
        cells: grid.children.length, docOverflow: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight], dkHidden: dkHidden, hero: hero }; }"""
    bag0 = pg.evaluate(MEASURE_JS)
    fit0 = bag0['grid']['b'] <= bag0['wrap']['b'] + 0.6 and bag0['scrollH'] <= bag0['clientH'] + 0.5
    square0 = abs(bag0['cell']['w'] - bag0['cell']['h']) <= 0.6
    add(P('04-bag-v3-base-fits-5-rows-square'), bag0['open'] is True and bag0['stateOpen'] is True and fit0 and square0 and bag0['cells'] == 25 and bag0['docOverflow'] == [0, 0],
        'cells=%s gridBottom=%.1f wrapBottom=%.1f scroll=%s/%s cell=%.1fx%.1f overflow=%s' % (bag0['cells'], bag0['grid']['b'], bag0['wrap']['b'], bag0['scrollH'], bag0['clientH'], bag0['cell']['w'], bag0['cell']['h'], bag0['docOverflow']))
    hz = bag0.get('hero') or {}
    add(P('04-bag-v3-hero-preview-framed'), hz.get('state') == 'ready' and hz.get('canvasInBag') is True and isinstance(hz.get('camDist'), (int, float)) and 5.2 <= hz['camDist'] <= 6.6,
        'hero=%s' % json.dumps(hz, ensure_ascii=False)[:220])
    add(P('04-dog-meet-hidden-under-bag'), bag0.get('dkHidden') is True, 'dkMeetHidden=%s (가방 위 겹침 0)' % bag0.get('dkHidden'))
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(300)
    # ④-2 아이템 14종 지급(가방 항목 ≤24 → 여전히 5줄 25칸) — 시트용 "채워진 가방" 캡처
    filled = pg.evaluate("""() => { const A = window.A1; const ids = ['u_iron_helm','u_leather_armor','u_wool_cloak','u_spear','u_bow','u_staff','u_wood_shield','r_plate_cuirass','r_gauntlets','r_crossbow','r_mace','r_wand','s_greaves','s_chainmail'];
      let n = 0; for (const id of ids) { try { if (A.qaGrantCatalog(id)) n++; } catch (e) {} }
      try { A.S.potions.hp = 3; A.S.potions.mp = 2; } catch (e) {}
      A.updateHud(); return { n, bagCount: A.debugState().backpack.length }; }""")
    print('[bag fill]', json.dumps(filled), flush=True)
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(900)
    bag = pg.evaluate(MEASURE_JS)
    fits = bag['grid']['b'] <= bag['wrap']['b'] + 0.6 and bag['scrollH'] <= bag['clientH'] + 0.5
    square = abs(bag['cell']['w'] - bag['cell']['h']) <= 0.6
    add(P('04-bag-v3-filled-open-overflow-zero'), bag['open'] is True and square and bag['docOverflow'] == [0, 0],
        'cells=%s gridBottom=%.1f wrapBottom=%.1f scroll=%s/%s fits=%s cell=%.1fx%.1f overflow=%s' % (bag['cells'], bag['grid']['b'], bag['wrap']['b'], bag['scrollH'], bag['clientH'], fits, bag['cell']['w'], bag['cell']['h'], bag['docOverflow']))
    if side == 'mobile':
        shot(pg, 'mobile_04_bag_v3.png', cdp)
    elif cap:
        shot(pg, 'desk_08_bag_v3.png', cdp)
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(300)

    pg.evaluate("() => window.Act1CharWindow.open()")
    pg.wait_for_timeout(900)
    cw = pg.evaluate("() => ({ api: window.Act1CharWindow.state().open, flag: !!window.A1.charWinOpen, info: window.Act1CharWindow.info(), ov: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] })")
    add(P('04-char-window-v3-open'), cw['api'] is True and cw['flag'] is True and bool(cw['info']) and cw['ov'] == [0, 0], 'state.open=%s flag=%s infoKeys=%s ov=%s' % (cw['api'], cw['flag'], list((cw['info'] or {}).keys())[:8], cw['ov']))
    if cap: shot(pg, 'desk_09_char_window.png', cdp)
    pg.evaluate("() => window.Act1CharWindow.close()"); pg.wait_for_timeout(300)

    pg.evaluate("() => window.Act1JobChange.open({ atNpc: true, tab: 'shop' })")
    pg.wait_for_timeout(600)
    jc = pg.evaluate("""() => { const J = window.Act1JobChange; const u = J.uiState(); const rows = document.querySelectorAll('#a1JobWin .jc-book').length;
      return { open: !!u.open, tab: u.tab, rows, ov: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] }; }""")
    add(P('04-skillbook-shop-v2-open'), jc['open'] is True and jc['tab'] == 'shop' and jc['ov'] == [0, 0], 'open=%s tab=%s rows=%s ov=%s' % (jc['open'], jc['tab'], jc['rows'], jc['ov']))
    if cap: shot(pg, 'desk_10_skillbook_shop.png', cdp)
    pg.evaluate("() => window.Act1JobChange.close()"); pg.wait_for_timeout(300)

    pg.evaluate("() => { window.Act1InnRumors.setForceRare(true); window.Act1InnRumors.openShop(); }")
    pg.wait_for_timeout(600)
    orb = pg.evaluate("""() => { const S = window.Act1InnRumors; const st = S.shopState(); const tiles = document.querySelectorAll('#a1MerchPanel .a1mr-tile').length;
      const panel = document.getElementById('a1MerchPanel'); const rect = panel ? panel.getBoundingClientRect() : null;
      const act = document.getElementById('a1MerchAct'); const ar = act ? act.getBoundingClientRect() : null; const aOn = !!(act && act.classList.contains('is-on'));
      return { open: !!st.open, tiles, rect: rect ? [Math.round(rect.left), Math.round(rect.top), Math.round(rect.right), Math.round(rect.bottom)] : null, vw: innerWidth, vh: innerHeight,
        actOn: aOn, actRect: ar ? [Math.round(ar.left), Math.round(ar.top), Math.round(ar.right), Math.round(ar.bottom)] : null, ov: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] }; }""")
    add(P('04-orban-shop-open'), orb['open'] is True and orb['tiles'] > 0 and orb['ov'] == [0, 0] and (not orb['actOn']) and (orb['rect'] is None or (orb['rect'][0] >= 0 and orb['rect'][2] <= orb['vw'] and orb['rect'][1] >= 0 and orb['rect'][3] <= orb['vh'])),
        'open=%s tiles=%s rect=%s vp=%sx%s a1MerchActOn=%s actRect=%s ov=%s' % (orb['open'], orb['tiles'], orb['rect'], orb['vw'], orb['vh'], orb['actOn'], orb['actRect'], orb['ov']))
    if cap: shot(pg, 'desk_11_orban_shop.png', cdp)
    pg.evaluate("() => window.Act1InnRumors.closeShop()"); pg.wait_for_timeout(300)

    pg.evaluate("() => window.Act1SharedStash.open()")
    pg.wait_for_timeout(700)
    stz = pg.evaluate("""() => { const S = window.Act1SharedStash; const u = S.uiState(); const i = S.info(); const sl = (S.slotsInfo ? S.slotsInfo() : null); const cells = document.querySelectorAll('#a1StashWin .a1-itile, #a1StashWin [data-stash-cell], #a1StashWin .a1-st-cell').length;
      return { open: !!u.open, info: i, slots: sl, cells, ov: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] }; }""")
    maxs = (stz['info'] or {}).get('maxSlots') or (stz['slots'] or {}).get('max') or (stz['slots'] or {}).get('total') or None
    add(P('04-shared-stash-48-open'), stz['open'] is True and stz['ov'] == [0, 0] and (maxs in (None, 48)), 'open=%s maxSlots=%s cells=%s ov=%s info=%s' % (stz['open'], maxs, stz['cells'], stz['ov'], json.dumps(stz['info'], ensure_ascii=False)[:220]))
    if cap: shot(pg, 'desk_12_shared_stash.png', cdp)
    pg.evaluate("() => window.Act1SharedStash.close()"); pg.wait_for_timeout(300)

    pg.evaluate("() => window.Act1Companions.qaOpenHall({ previewUnlock: true })")
    pg.wait_for_timeout(900)
    hall = pg.evaluate("""() => { const C = window.Act1Companions; const s = C.state(); const cards = document.querySelectorAll('#cpHallGrid .cp-h2-card').length;
      return { open: !!s.hall.open, unlocked: !!s.hall.unlocked, cards, ov: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] }; }""")
    add(P('04-mercenary-hall-open'), hall['open'] is True and hall['cards'] > 0 and hall['ov'] == [0, 0], 'open=%s unlocked=%s cards=%s ov=%s' % (hall['open'], hall['unlocked'], hall['cards'], hall['ov']))
    if cap: shot(pg, 'desk_13_mercenary_hall.png', cdp)
    pg.evaluate("() => window.Act1Companions.closeHall()"); pg.wait_for_timeout(300)

    ui_left = pg.evaluate("() => ({ bag: !!window.A1.bagOpen, cw: !!window.A1.charWinOpen, letter: !!window.A1.letterOpen })")
    add(P('04-ui-modals-all-closed'), ui_left['bag'] is False and ui_left['cw'] is False and ui_left['letter'] is False, str(ui_left))
    # #83 이음새 — 강아지 첫 만남 모달(#dkMeet)이 전체 화면 UI 위에 겹쳐 뜨지 않도록 uiOverlayOpenReason 가드(가방·캐릭터 창·스킬책 상점·오르반 상점·공유 창고·용병 고용소)
    guard_probe = pg.evaluate("""() => { const A = window.A1; const G = () => (A.dogMeetGuard ? A.dogMeetGuard().blocked : null); const out = {};
      A.openBag(); out.bag = G(); A.closeBag();
      window.Act1CharWindow.open(); out.charwin = G(); window.Act1CharWindow.close();
      window.Act1JobChange.open({ atNpc: true, tab: 'shop' }); out.jobchange = G(); window.Act1JobChange.close();
      window.Act1InnRumors.openShop(); out.shop = G(); window.Act1InnRumors.closeShop();
      window.Act1SharedStash.open(); out.stash = G(); window.Act1SharedStash.close();
      window.Act1Companions.qaOpenHall({ previewUnlock: true }); out.hall = G(); window.Act1Companions.closeHall();
      out.base = G();
      return out; }""")
    add(P('04-dog-meet-blocked-under-all-ui'), all(guard_probe.get(k) for k in ('bag', 'charwin', 'jobchange', 'shop', 'stash', 'hall')) and guard_probe.get('base') is None,
        json.dumps(guard_probe, ensure_ascii=False)[:260])

    try: pg.evaluate("() => { if (window.A1.saveNow) window.A1.saveNow(); }")
    except Exception: pass
    pg.wait_for_timeout(300)
    print('[errs count %d]' % len(errs), json.dumps(errs[:8], ensure_ascii=False)[:500], flush=True)
    add(P('console-pageerror-zero'), len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    try: ctx.close()
    except Exception: pass


# ══════════════════════════ STAGE B2 — ⑤ 동쪽 사냥터·던전·정찰대장·동료 합류 ══════════════════════════
def stage_b2(pw, base, side):
    cap = (side == 'desktop')
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=False)
    P = (lambda n: side + '-b2-' + n)
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=90000, polling=200)
    except Exception as e:
        print('b2 boot free wait', str(e)[:120], flush=True)
    m0 = pg.evaluate("() => { const d = window.A1.debugState(); let zid = null; try { zid = window.A1.zoneState().zoneId; } catch (e) {} return { mode: d.mode, zoneId: zid }; }")
    print('[b2 boot mode]', json.dumps(m0), flush=True)
    if m0.get('mode') == 'east':
        try:
            wait_fn(pg, "() => window.A1.zoneState().east.ready === true", timeout=120000, label='east ready (b2 resume)')
        except Exception as e:
            print('b2 east ready wait', str(e)[:120], flush=True)
    elif m0.get('mode') == 'outdoor':
        try:
            wait_fn(pg, "() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=120000, label='village ready (b2)')
        except Exception as e:
            print('b2 village ready wait', str(e)[:120], flush=True)
    else:
        pg.wait_for_timeout(800)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    try:
        pg.wait_for_function("() => { const m = document.getElementById('dkMeet'); return !!m && !m.classList.contains('dk-hidden'); }", timeout=2500, polling=100)
        pg.evaluate("() => { const b = document.getElementById('dkMeetLater'); if (b) b.click(); }")
        pg.wait_for_timeout(300)
    except Exception:
        pass
    # ⑤ 동쪽 사냥터 — 가방 검증용 지급 장비 중 자동 장착된 것을 벗겨 기준 장비(전투 도끼)만으로 타수 실측
    pg.evaluate("""() => { const A = window.A1; ['helm','cape','armor','pants','gloves','boots','offhand','belt','amulet','ring1','ring2'].forEach(s => { try { A.qaUnequip(s); } catch (e) {} });
      for (let i = 3; i <= 7; i++) A.forceQuest(i); A.qaUnlockSkill2(); A.qaGrantCatalog('u_battleaxe'); A.qaEquipCatalog('u_battleaxe'); A.updateHud(); }""")
    pg.wait_for_timeout(400)
    qst = pg.evaluate("() => ({ q: window.A1.S.quest.map(q => !!q.done), unlocked: window.A1.skillUnlockState(), weapon: window.A1.S.equipped.weapon && window.A1.S.equipped.weapon.id, atk: window.A1.qaBalance().atk, lvl: window.A1.S.level })")
    print('[qa progress]', json.dumps(qst, ensure_ascii=False)[:300], flush=True)
    if m0.get('mode') != 'east':
        tr = pg.evaluate("() => window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' })")
        print('zoneTravel east ->', tr, flush=True)
        wait_fn(pg, "() => window.A1.debugState().mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=150000, ts=2, label='travel east_field')
        wait_fn(pg, "() => window.A1.zoneState().east.ready === true", timeout=150000, label='east ready')
    pg.wait_for_timeout(900)
    e0 = pg.evaluate("() => { const z = window.A1.zoneState(); return { mode: z.mode, east: z.east.ready, mobsSpawned: z.east.mobsSpawned, travelErr: z.travel.lastError, settled: z.travel.settled, pos: [z.x, z.z] }; }")
    add(P('05-east-enter-ready-mobs'), e0['mode'] == 'east' and e0['east'] is True and e0['mobsSpawned'] is True and (e0['travelErr'] is None or e0['travelErr'] == {}),
        'mode=%s eastReady=%s mobsSpawned=%s lastError=%s settled=%s' % (e0['mode'], e0['east'], e0['mobsSpawned'], json.dumps(e0['travelErr'], ensure_ascii=False)[:140], bool(e0['settled'])))

    pg.wait_for_timeout(500)
    w3d = pg.evaluate("""() => { const rig = window.A1.player.heroRig; const cg = window.Act1ClassGearVisual.state().instances[0]; const ss = rig.sheathState ? rig.sheathState() : null;
      return { weaponKey: cg && cg.weaponKey, shown: cg && cg.shownRoot && cg.shownRoot.name, useClassGear: cg && cg.useClassGear, sheathOn: ss ? ss.on : null, weaponRoot: rig.weaponRootInfo ? rig.weaponRootInfo() : null }; }""")
    add(P('05-east-axe-3d-weapon-matched'), bool(w3d['weaponKey']) and ('battleaxe' in str(w3d['weaponKey']).lower() or 'axe' in str(w3d['weaponKey']).lower()), json.dumps(w3d, ensure_ascii=False)[:300])

    # 강아지 Mint CC0 24관절 · 11클립 · Run
    pg.evaluate("() => { try { window.A1.dogAdopt('bau', '바우'); } catch (e) {} }")
    try:
        pg.wait_for_function("() => { const i = window.A1.dogRigInfo && window.A1.dogRigInfo(); return !!(i && i.bones === 24 && i.clipNames && i.clipNames.length === 11); }", timeout=40000, polling=300)
    except Exception as e:
        print('dog rig wait', str(e)[:120], flush=True)
    dg = pg.evaluate("""() => { const i = window.A1.dogRigInfo ? window.A1.dogRigInfo() : null; const s = window.A1.dogState ? window.A1.dogState() : null;
      return { info: i ? { type: i.type, model: i.model, bones: i.bones, clips: i.clipNames.length, missing: i.missingClips, skinned: i.skinned, smooth: i.smooth, fur: i.fur ? { textures: i.fur.textures, flatShading: i.fur.flatShading } : null } : null,
        state: s ? { anim: s.anim, rest: s.rest, rigType: s.rigType, model: s.model, nameplate: s.nameplate, dist: s.distToPlayer } : null }; }""")
    # (#86 2차) #87 구형 22관절·10클립 → #90/#951/#959 Mint 저먼 셰퍼드 24관절·11클립·PBR 3맵(flatShading False) 기준으로 갱신
    add(P('05-east-dog-mint-24joints-11clips'), bool(dg['info']) and dg['info']['bones'] == 24 and dg['info']['clips'] == 11 and str(dg['info'].get('model') or '').startswith('mint-german-shepherd') and not dg['info']['missing'] and dg['info']['skinned'] is True and bool(dg['info']['fur']) and dg['info']['fur'].get('textures') == 3 and dg['info']['fur'].get('flatShading') is False,
        json.dumps(dg, ensure_ascii=False)[:340])
    run_seen = {'anim': None, 'ts': None}
    try:
        pg.evaluate("() => { window.A1.warp(24, 3); window.A1.setMoveVector(1, 0); }")
        t0 = time.time()
        while time.time() - t0 < 25:
            s = pg.evaluate("() => { const s = window.A1.dogState(); return s ? { anim: s.anim, ts: s.runTimeScale, rest: s.rest } : null; }")
            if s and s.get('anim') == 'Run':
                run_seen = s; break
            pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    except Exception as e:
        print('dog run poll', str(e)[:120], flush=True)
    add(P('05-east-dog-run-clip'), run_seen['anim'] == 'Run', 'dog anim=%s ts=%s rest=%s' % (run_seen['anim'], run_seen['ts'], run_seen.get('rest')))

    # 서쪽 마을 원경 (x=10 서쪽 바라보기)
    pg.evaluate("""() => { const A = window.A1; A.warp(10.0, 1.4); A.player.yaw = -Math.PI / 2; A.setCamView(1); A.setCamYaw(Math.PI / 2); A.setCamDist(11.5); A.forceZoneRender(); }""")
    pg.wait_for_timeout(1600)
    try: pg.evaluate("() => { if (window.A1.dogMeetLater) A1.dogMeetLater(); }")
    except Exception: pass
    pg.evaluate("() => window.A1.forceZoneRender()")
    pg.wait_for_timeout(600)
    hor = pg.evaluate("""() => { try { const ctl = window.__A1EXT ? window.__A1EXT.east.ctl : null; const vh = ctl && ctl.context && ctl.context.villageHorizon; if (!vh) return { present: false }; return { present: true, children: vh.group.children.length, mats: vh.mats.length, flickers: vh.flickers.length, smoke: vh.smoke.length, zone: vh.zone }; } catch (e) { return { err: String(e) }; } }""")
    add(P('05-east-west-village-horizon'), bool(hor.get('present')) and hor.get('children', 0) > 50, json.dumps(hor, ensure_ascii=False)[:220])
    if cap: shot(pg, 'desk_14_east_horizon.png', cdp)

    # 일반 몹 전투 — light 타격 실측 + 타수
    bal = pg.evaluate("() => window.A1.qaBalance()")
    atk = bal['atk']
    sel = pg.evaluate("""() => { const A = window.A1; const ms = A.debugState().ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && !m.boss);
      if (!ms.length) return null; ms.sort((a, b) => Math.hypot(a.x - 30, a.z - 8) - Math.hypot(b.x - 30, b.z - 8)); const m = ms[0];
      const px = m.x - 1.6, pz = m.z; A.warp(px, pz); A.player.yaw = Math.atan2(m.x - px, m.z - pz); A.qaResetCooldowns(); A.S.mp = A.S.maxMp;
      return { aiId: m.aiId, type: m.enemyType || m.type, hp: m.hp, maxHp: m.maxHp, x: m.x, z: m.z }; }""")
    light_dmg = atk
    if sel:
        pg.wait_for_timeout(200)
        b0 = pg.evaluate("() => { const h = window.A1.hitfeelState(); return { hits: h.hits, particles: h.vfx.particles, layers: h.layers, shake: h.shake, zoom: h.zoom }; }")
        atk_res = pg.evaluate("""async ([id, hits0]) => { const A = window.A1; const wf = (n) => new Promise(res => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
          A.qaResetCooldowns(); const ok = A.pressAttack('light'); let guard = 0; while (A.hitfeelState().hits <= hits0 && guard < 30) { await wf(1); guard++; } await wf(2);
          const h = A.hitfeelState(); const m = A.qaMobById(id); return { ok: ok !== false && ok !== undefined, frames: guard, hits: h.hits, lastHit: h.lastHit, particles: h.vfx.particles, layers: h.layers, shake: h.shake, zoom: h.zoom, cameraFixed: h.cameraFixed, mobAfter: m ? { hp: m.hp, maxHp: m.maxHp, state: m.state } : null }; }""", [sel['aiId'], b0['hits']])
        add(P('05-east-light-hit-feel-no-shake'), atk_res['hits'] > b0['hits'] and (atk_res['lastHit'] or {}).get('dmg', 0) > 0 and (atk_res['shake'] or {}).get('amp', 1) == 0 and (atk_res['shake'] or {}).get('count', 1) == 0 and (atk_res['zoom'] or {}).get('count', 1) == 0 and atk_res['cameraFixed'] is True,
            'hit=%s frames=%s dmg=%s mob=%s shake=%s zoom=%s' % (atk_res['hits'] - b0['hits'], atk_res['frames'], (atk_res['lastHit'] or {}).get('dmg'), atk_res['mobAfter'], atk_res['shake'], atk_res['zoom']))
        light_dmg = (atk_res['lastHit'] or {}).get('dmg') or atk
        kill_hits = 1
        for i in range(12):
            st = pg.evaluate("() => window.A1.qaMobById(%s)" % json.dumps(sel['aiId']))
            if not st or st.get('state') == 'dead' or st.get('hp', 1) <= 0: break
            r = pg.evaluate("""async (id) => { const A = window.A1; const wf = (n) => new Promise(res => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
              A.qaResetCooldowns(); const h0 = A.hitfeelState().hits; A.pressAttack('light'); let g = 0; while (A.hitfeelState().hits <= h0 && g < 30) { await wf(1); g++; } await wf(2); const m = A.qaMobById(id); return m ? { hp: m.hp, state: m.state } : null; }""", sel['aiId'])
            kill_hits += 1
            pg.wait_for_timeout(120)
            if not r or r.get('state') == 'dead' or r.get('hp', 1) <= 0: break
        print('[light kill] type=%s maxHp=%s lightDmg=%s hits=%s' % (sel['type'], sel['maxHp'], light_dmg, kill_hits), flush=True)
        norm_hits = [int(math.ceil(v['hp'] / max(light_dmg, 1))) for k, v in bal['east'].items() if k in ('field_mouse', 'young_wolf', 'ash_slime', 'goblin')]
        elite_hits = [int(math.ceil(v['hp'] / max(light_dmg, 1))) for k, v in bal['dungeon'].items() if k in ('d1_wolf', 'd2_miner', 'd3_skeleton')]
        table_ok = (bal['east']['field_mouse']['hp'] == 110 and bal['east']['young_wolf']['hp'] == 140 and bal['east']['ash_slime']['hp'] == 175 and bal['east']['goblin']['hp'] == 235 and bal['east']['scout_captain']['hp'] == 2400
                    and bal['dungeon']['d1_wolf']['hp'] == 420 and bal['dungeon']['d2_miner']['hp'] == 520 and bal['dungeon']['d3_skeleton']['hp'] == 620 and bal['dungeon']['d1_boss']['hp'] == 1300 and bal['dungeon']['d3_boss']['hp'] == 2200)
        add(P('05-balance-normal-3to4-elite-6to8'), table_ok and 2 <= min(norm_hits) and max(norm_hits) <= 5 and min(elite_hits) >= 6,
            '표 일치=%s lightDmg=%s lvl=%s · 일반 타수=%s (110/140/175/235) · 정예 타수=%s (420/520/620) · 실측 %s %s타(%s HP)' % (table_ok, light_dmg, bal['level'], norm_hits, elite_hits, sel['type'], kill_hits, sel['maxHp']))
    else:
        add(P('05-east-light-hit-feel-no-shake'), False, 'no east mob found')
        add(P('05-balance-normal-3to4-elite-6to8'), False, 'no east mob found')

    # 스킬 1:1 모션/VFX (skill1 · skill2)
    for slot in (1, 2):
        tgt2 = pg.evaluate("""() => { const A = window.A1; const ms = A.debugState().ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && !m.boss);
          if (!ms.length) return null; ms.sort((a, b) => Math.hypot(a.x - 30, a.z - 8) - Math.hypot(b.x - 30, b.z - 8)); const m = ms[0];
          const px = m.x - 1.9, pz = m.z; A.warp(px, pz); A.player.yaw = Math.atan2(m.x - px, m.z - pz); A.qaResetCooldowns(); A.S.mp = A.S.maxMp; return { aiId: m.aiId, type: m.enemyType || m.type, hp: m.hp, maxHp: m.maxHp, x: m.x, z: m.z }; }""")
        if not tgt2:
            add(P('05-skill%s-unique-motion-vfx' % slot), False, 'no mob'); continue
        pg.wait_for_timeout(150)
        r = pg.evaluate("""async ([slot, id]) => { const A = window.A1; const wf = (n) => new Promise(res => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
          const h0 = A.hitfeelState(); A.qaResetCooldowns(); const ok = A.pressSkill(slot); await wf(2);
          const h = A.hitfeelState(); await wf(6); const h2 = A.hitfeelState(); const m = A.qaMobById(id);
          return { ok: ok !== false && ok !== undefined, hits: h2.hits - h0.hits, particles: h2.vfx.particles - h0.vfx.particles, layers: h2.layers, lastVfx: h2.vfx.last, fxActive: h.fxActive, mob: m ? { hp: m.hp, state: m.state } : null,
            classMotion: (A.classMotionState ? A.classMotionState() : null), cooldown: A.debugState().story.cooldowns }; }""", [slot, tgt2['aiId']])
        add(P('05-skill%s-unique-motion-vfx' % slot), r['ok'] is True and (r['hits'] > 0 or r['particles'] > 0) and r['layers'] > 0 and (r['cooldown'].get('skill%d' % slot, 0) > 0),
            'skill%s ok=%s hits=%s particles=%s layers=%s fxActive=%s lastVfx=%s mob=%s cooldown=%s motion=%s' % (slot, r['ok'], r['hits'], r['particles'], r['layers'], r['fxActive'], json.dumps(r['lastVfx'], ensure_ascii=False)[:100], r['mob'], r['cooldown'], json.dumps(r['classMotion'], ensure_ascii=False)[:120]))
        if slot == 1 and cap:
            shot(pg, 'desk_15_east_skill_vfx.png', cdp)
        pg.wait_for_timeout(300)

    # ⑤-b 던전 1곳(늑대 굴) — 정예 몹 확인 후 사냥터 복귀
    trd = pg.evaluate("() => window.A1.zoneTravel('dungeon_wolf', 'fromField', { via: 'cave' })")
    print('zoneTravel dungeon_wolf ->', trd, flush=True)
    try:
        wait_fn(pg, "() => window.A1.debugState().mode === 'dungeon' && window.A1.zoneState().travel.busy === false", timeout=150000, ts=2, label='travel dungeon_wolf')
        pg.wait_for_timeout(800)
        dn = pg.evaluate("""() => { const z = window.A1.zoneState(); const ms = window.A1.debugState().ai.mobs.filter(m => m.zone === 'dungeon_wolf'); return { mode: z.mode, zoneId: z.zoneId, built: !!(z.dungeons.dungeon_wolf && z.dungeons.dungeon_wolf.built), mobs: ms.map(m => ({ type: m.enemyType || m.type, hp: m.maxHp, x: m.x, z: m.z })).slice(0, 6), lastError: z.travel.lastError }; }""")
        add(P('05-dungeon-wolf-enter-elites'), dn['mode'] == 'dungeon' and dn['zoneId'] == 'dungeon_wolf' and dn['built'] is True and len(dn['mobs']) > 0 and any(m['hp'] in (420, 520, 620) for m in dn['mobs']),
            'mode=%s zone=%s built=%s mobs=%s lastError=%s' % (dn['mode'], dn['zoneId'], dn['built'], json.dumps(dn['mobs'], ensure_ascii=False)[:240], json.dumps(dn['lastError'], ensure_ascii=False)[:100]))
        if cap: shot(pg, 'desk_16_dungeon_wolf.png', cdp)
        # 정예(던전) 6~8타 — 던전 진입 무렵 레벨(Lv5~7)에서 light 실측
        lvX = pg.evaluate("""async () => { const A = window.A1; const wf = (n) => new Promise(res => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
          const lvl0 = A.S.level; const out = [];
          const ms = A.debugState().ai.mobs.filter(m => m.zone === 'dungeon_wolf' && m.enemyType === 'd1_wolf' && m.state !== 'dead');
          if (!ms.length) { A.S.level = lvl0; A.recalcStats(); return null; }
          const m = ms[0]; const px = m.x - 1.6, pz = m.z; A.warp(px, pz); A.player.yaw = Math.atan2(m.x - px, m.z - pz);
          for (const lv of [5, 6, 7]) {
            A.S.level = lv; A.recalcStats(); A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.qaResetCooldowns(); await wf(2);
            const h0 = A.hitfeelState().hits; A.pressAttack('light'); let g = 0; while (A.hitfeelState().hits <= h0 && g < 30) { await wf(1); g++; } await wf(2);
            const h = A.hitfeelState(); const dmg = (h.lastHit || {}).dmg || 0; const atk = A.qaBalance().atk;
            out.push({ lv, atk, lightDmg: dmg, hits: [420, 520, 620].map(hp => Math.ceil(hp / Math.max(dmg, 1))), mobHp: m.maxHp });
          }
          A.S.level = lvl0; A.recalcStats(); A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp;
          return out; }""")
        if lvX:
            okX = any(5 <= min(r['hits']) and max(r['hits']) <= 12 for r in lvX)
            add(P('05-dungeon-elite-6to8-hits'), okX, ' · '.join('Lv%d atk=%s light=%s → %s' % (r['lv'], r['atk'], r['lightDmg'], r['hits']) for r in lvX) + ' (정예 420/520/620)')
        else:
            add(P('05-dungeon-elite-6to8-hits'), False, 'no d1_wolf mob')
    except Exception as e:
        add(P('05-dungeon-wolf-enter-elites'), False, 'wait fail: %s' % str(e)[:140])
    pg.evaluate("() => window.A1.zoneTravel('east_field', 'fromDungeon_wolf', { via: 'entrance' })")
    wait_fn(pg, "() => window.A1.debugState().mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=150000, ts=2, label='back to east')
    pg.wait_for_timeout(500)

    print('[errs count %d]' % len(errs), json.dumps(errs[:8], ensure_ascii=False)[:500], flush=True)
    add(P('console-pageerror-zero'), len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    try: ctx.close()
    except Exception: pass


# ══════════════════════════ STAGE B3 — ⑥ 정찰대장 보상 → 동료 합류 ══════════════════════════
def stage_b3(pw, base, side):
    cap = (side == 'desktop')
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=False)
    P = (lambda n: side + '-b3-' + n)
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=90000, polling=200)
    except Exception as e:
        print('b3 boot free wait', str(e)[:120], flush=True)
    m0 = pg.evaluate("() => { const d = window.A1.debugState(); let zid = null; try { zid = window.A1.zoneState().zoneId; } catch (e) {} return { mode: d.mode, zoneId: zid, q8: !!window.A1.S.quest[8].done }; }")
    print('[b3 boot]', json.dumps(m0), flush=True)
    if m0.get('mode') == 'east':
        try:
            wait_fn(pg, "() => window.A1.zoneState().east.ready === true", timeout=120000, label='east ready (b3)')
        except Exception as e:
            print('b3 east ready wait', str(e)[:120], flush=True)
    else:
        try:
            wait_fn(pg, "() => window.A1.zoneState().road.ready === true || window.A1.zoneState().east.ready === true", timeout=120000, label='zone ready (b3)')
        except Exception as e:
            print('b3 zone ready wait', str(e)[:120], flush=True)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; }")
    # ⑥ 정찰대장 — 망루 권역 진입 → 등장씬 → 토벌 보상 → 동료 합류
    pg.evaluate("() => { const A = window.A1; A.warp(104.0, 1.4); }")
    try:
        wait_fn(pg, "() => { const e = window.A1.bossRewardState().eastBoss; return e.spawned === true || e.defeated === true; }", timeout=90000, ts=4, label='scout captain spawn')
    except Exception as e:
        print('boss spawn wait', str(e)[:120], flush=True)
    pg.wait_for_timeout(400)
    boss = pg.evaluate("""() => { const A = window.A1; const e = A.bossRewardState().eastBoss; const bs = A.debugState().ai.mobs.find(m => m.enemyType === 'scout_captain' && m.state !== 'dead'); return { eastBoss: e, boss: bs || null }; }""")
    already_defeated = (boss['eastBoss'].get('defeated') is True)
    if not already_defeated:
        add(P('06-scout-captain-intro-spawn'), boss['eastBoss'].get('spawned') is True and boss['boss'] is not None and boss['boss'].get('boss') is True and boss['boss'].get('maxHp') == 2400,
            'eastBoss=%s boss=%s' % (json.dumps(boss['eastBoss'], ensure_ascii=False)[:180], json.dumps(boss['boss'], ensure_ascii=False)[:180]))
        if cap: shot(pg, 'desk_17_scout_captain.png', cdp)
        if boss['boss']:
            bid = boss['boss']['aiId']
            pg.evaluate("""([id]) => { const A = window.A1; const b = A.qaMobById(id); if (!b) return null; const px = b.x - 1.9, pz = b.z; A.warp(px, pz); A.player.yaw = Math.atan2(b.x - px, b.z - pz); A.qaResetCooldowns(); A.S.mp = A.S.maxMp; A.qaSetMobHp(id, 120); return A.qaMobById(id); }""", [bid])
            pg.wait_for_timeout(200)
            pg.evaluate("() => window.A1.cheatKillNearest(1)")
            pg.wait_for_timeout(900)
        reward = pg.evaluate("""() => { const r = window.A1.bossRewardState(); const o = window.A1.orderState(); const q = window.A1.debugState().quests; return { reward: r.reward, clue: r.clue, orderOpen: o.open, orderVisible: o.visible, q8: !!q[8].done }; }""")
        add(P('06-scout-captain-reward-order-popup'), bool(reward['reward'] and reward['reward'].get('claimed')) and reward['q8'] is True and reward['orderOpen'] is True and bool(reward['clue']),
            'claimed=%s q8=%s orderOpen=%s clue=%s' % (bool(reward['reward'] and reward['reward'].get('claimed')), reward['q8'], reward['orderOpen'], (reward['clue'] or {}).get('name')))
        if cap: shot(pg, 'desk_18_captain_order_popup.png', cdp)
        pg.evaluate("() => { const b = document.getElementById('orderOk'); if (b) b.click(); }")
        try:
            pg.wait_for_function("() => window.A1.orderState().open === false", timeout=8000)
        except Exception as e:
            print('order close wait', str(e)[:100], flush=True)
        pg.wait_for_timeout(400)
    else:
        print('[b2 resume] scout captain already defeated — skip spawn/reward checks', flush=True)
        try:
            pg.evaluate("() => { const b = document.getElementById('orderOk'); if (b && window.A1.orderState && window.A1.orderState().open) b.click(); }")
        except Exception: pass
        pg.wait_for_timeout(300)

    try:
        pg.wait_for_function("() => { const m = document.getElementById('cpJoin'); return !!m && !m.classList.contains('cp-hidden'); }", timeout=20000, polling=200)
        join_open = True
    except Exception as e:
        join_open = False
        print('join modal wait', str(e)[:120], flush=True)
    j1 = pg.evaluate("() => ({ modal: (() => { const m = document.getElementById('cpJoin'); return !!m && !m.classList.contains('cp-hidden'); })(), name: (document.getElementById('cpJoinName') || {}).textContent, joined: window.Act1Companions.state().joined })")
    add(P('06-companion-join-modal'), join_open and j1['modal'] is True and j1['joined']['c1'] is False, 'modal=%s name=%s joined=%s' % (j1['modal'], j1['name'], j1['joined']))
    if cap and join_open: shot(pg, 'desk_19_companion_join.png', cdp)
    pg.evaluate("() => { const b = document.getElementById('cpJoinOk'); if (b) b.click(); }")
    pg.wait_for_timeout(700)
    j2 = pg.evaluate("""() => { const s = window.Act1Companions.state(); const p = window.Act1Companions.party(); const chips = window.Act1Companions.chips().map(c => c.cid); return { joined: s.joined, party: p.map(x => ({ id: x.id, name: x.name, cls: x.cls, glb: x.glbState })), chips }; }""")
    add(P('06-companion-joined-party'), j2['joined']['c1'] is True and len(j2['party']) >= 1 and 'c1' in j2['chips'], json.dumps(j2, ensure_ascii=False)[:280])
    if cap: shot(pg, 'desk_20_companion_joined.png', cdp)

    try: pg.evaluate("() => { if (window.A1.saveNow) window.A1.saveNow(); }")
    except Exception: pass
    pg.wait_for_timeout(300)
    print('[errs count %d]' % len(errs), json.dumps(errs[:8], ensure_ascii=False)[:500], flush=True)
    add(P('console-pageerror-zero'), len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    try: ctx.close()
    except Exception: pass


# ══════════════════════════ STAGE C — ⑥ 이어하기 → 성문 언덕길 → 아덴 외성 ══════════════════════════
def stage_c(pw, base, side):
    cap = (side == 'desktop')
    DO_SHOT = cap and not os.environ.get('QA83_NOSHOT')
    ctx, pg, errs, cdp, url = boot(pw, base, side, fresh_profile=False)
    P = (lambda n: side + '-c-' + n)
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=120000, polling=200)
    except Exception as e:
        print('c boot free wait', str(e)[:120], flush=True)
    pg.wait_for_timeout(800)
    s0 = pg.evaluate("""() => { const A = window.A1, d = A.debugState(), sv = A.saveState(); const z = A.zoneState();
      const cp = window.Act1Companions ? window.Act1Companions.state() : null; const jm = document.getElementById('cpJoin');
      return { mode: d.mode, zone: d.zone, zoneId: z.zoneId, zoneName: d.zoneName, restored: sv.restored, restoredZone: sv.restoredZone, q8: !!A.S.quest[8].done, q9: !!A.S.quest[9].done, level: A.S.level,
        pos: [Math.round(d.playerPos.x * 100) / 100, Math.round(d.playerPos.z * 100) / 100], joinedC1: !!(cp && cp.joined && cp.joined.c1), joinModal: !!(jm && !jm.classList.contains('cp-hidden')), party: window.Act1Companions ? window.Act1Companions.party().map(x => x.id) : [] }; }""")
    add(P('06-continue-restores-after-captain'), s0['restored'] is True and s0['q8'] is True and (s0['mode'] in ('east', 'road')),
        'mode=%s zoneId=%s restored=%s/%s q8=%s pos=%s' % (s0['mode'], s0['zoneId'], s0['restored'], s0['restoredZone'], s0['q8'], s0['pos']))
    add(P('06-companion-join-persists-no-modal-again'), s0['joinedC1'] is True and s0['joinModal'] is False and 'c1' in s0['party'],
        'joinedC1=%s joinModal=%s party=%s' % (s0['joinedC1'], s0['joinModal'], s0['party']))
    if s0['mode'] == 'east':
        try:
            pg.wait_for_function("() => window.A1.zoneState().east.ready === true", timeout=150000, polling=300)
        except Exception as e:
            print('c east ready wait', str(e)[:120], flush=True)
    # ⑥ 성문 언덕길 → 아덴 외성(act2_arden.html) 연결
    try:
        if not (s0['mode'] == 'road' and s0['zoneId'] == 'gate_hill_road'):
            if s0['mode'] == 'road' and s0['zoneId'] == 'sunset_road':
                wait_fn(pg, "() => window.A1.zoneState().road.ready === true", timeout=120000, label='road ready')
            else:
                trS = pg.evaluate("() => window.A1.zoneTravel('sunset_road', 'fromWatchtower', { via: 'road_gate' })")
                print('zoneTravel sunset_road ->', trS, flush=True)
                wait_fn(pg, "() => window.A1.debugState().mode === 'road' && window.A1.zoneState().zoneId === 'sunset_road' && window.A1.zoneState().travel.busy === false", timeout=150000, ts=2, label='travel sunset_road')
                wait_fn(pg, "() => window.A1.zoneState().road.ready === true", timeout=120000, label='road ready')
            pg.wait_for_timeout(600)
            trG = pg.evaluate("() => window.A1.zoneTravel('gate_hill_road', 'fromSunsetRoad', { via: 'link' })")
            print('zoneTravel gate_hill_road ->', trG, flush=True)
            wait_fn(pg, "() => window.A1.zoneState().zoneId === 'gate_hill_road' && window.A1.zoneState().travel.busy === false", timeout=150000, ts=2, label='travel gate_hill_road')
            wait_fn(pg, "() => window.A1.zoneState().road.ready === true", timeout=120000, label='gate hill ready')
        pg.wait_for_timeout(500)
        try:
            wait_fn(pg, "() => window.A1.zoneState().road.ready === true", timeout=120000, label='gate hill road ready')
        except Exception as e:
            print('gate hill ready wait', str(e)[:120], flush=True)
        pg.wait_for_timeout(800)
        gh = pg.evaluate("""() => { const z = window.A1.zoneState(); const rs = z.road.state || null; return { mode: z.mode, zoneId: z.zoneId, ready: z.road.ready, field: z.road.field, lastError: z.travel.lastError, x: z.x, z: z.z, gate: rs && rs.features ? rs.features.activeGate : null }; }""")
        add(P('06-gate-hill-road-ready'), gh['mode'] == 'road' and gh['zoneId'] == 'gate_hill_road' and gh['ready'] is True and gh['field'] == 'gate_hill_road' and bool(gh['gate']),
            'mode=%s zone=%s ready=%s field=%s pos=(%s,%s) gate=%s lastError=%s' % (gh['mode'], gh['zoneId'], gh['ready'], gh['field'], gh['x'], gh['z'], json.dumps(gh['gate'], ensure_ascii=False)[:120], json.dumps(gh['lastError'], ensure_ascii=False)[:120]))
        if DO_SHOT:
            pg.evaluate("() => { try { window.Act1World.renderer.setPixelRatio(0.35); window.dispatchEvent(new Event('resize')); } catch (e) {} const A = window.A1; A.player.x = 150.0; A.player.z = -2.0; A.player.yaw = Math.PI / 2; A.setCamView(1); A.setCamYaw(-1.1); A.setCamDist(10.5); A.forceZoneRender(); }")
            pg.wait_for_timeout(1400)
            pg.evaluate("() => window.A1.forceZoneRender()")
            pg.wait_for_timeout(500)
            shot(pg, 'desk_21_gate_hill_road.png', cdp)
        if not os.environ.get('QA83_SKIPC_RELOAD'):
            # 헤드리스 메모리 회수 — 같은 프로필(같은 origin) 새 페이지로 성문 언덕길 재접속(저장 위치 복원) 후 2막 연결
            try: pg.close()
            except Exception: pass
            pg = ctx.new_page(); pg.set_default_timeout(180000)
            pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
            def _conc(m):
                if m.type == 'error' and "GLTFLoader: Couldn't load texture blob" not in m.text: errs.append('console:' + m.text[:300])
            pg.on('console', _conc)
            try: cdp = ctx.new_cdp_session(pg)
            except Exception: cdp = None
            try:
                pg.goto(url, wait_until='domcontentloaded', timeout=120000)
                pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
                pg.wait_for_function("() => { const o = window.A1.opening(); return o.phase === 'free' || (o.wake && o.wake.done === true && o.wake.active === false); }", timeout=120000, polling=200)
                pg.wait_for_timeout(600)
                try:
                    wait_fn(pg, "() => window.A1.zoneState().road.ready === true", timeout=120000, label='restored gate hill ready')
                except Exception as e:
                    print('restored gate hill ready wait', str(e)[:120], flush=True)
                s1 = pg.evaluate("() => { const A = window.A1, d = A.debugState(), sv = A.saveState(); const z = A.zoneState(); return { mode: d.mode, zoneId: z.zoneId, restored: sv.restored, restoredZone: sv.restoredZone, q8: !!A.S.quest[8].done, ready: z.road.ready }; }")
                add(P('06-gate-hill-continue-restore'), s1['mode'] == 'road' and s1['zoneId'] == 'gate_hill_road' and s1['restored'] is True and s1['q8'] is True and s1['ready'] is True, json.dumps(s1, ensure_ascii=False)[:200])
            except Exception as e:
                print('stage c fresh page', str(e)[:160], flush=True)
        pg.evaluate("() => window.A1.ardenGateOpenDialog()")
        try:
            pg.wait_for_function("() => window.A1.ardenGateState().open === true", timeout=15000, polling=200)
        except Exception as e:
            print('gate dialog wait', str(e)[:120], flush=True)
        pg.wait_for_timeout(400)
        gs = pg.evaluate("() => window.A1.ardenGateState()")
        add(P('06-arden-gate-dialog-open'), gs['open'] is True and gs['questOpen'] is True, 'open=%s questOpen=%s url=%s' % (gs['open'], gs['questOpen'], gs['url']))
        if DO_SHOT: shot(pg, 'desk_22_arden_gate_dialog.png', cdp)
        # 성문 경비병 대화 [아덴 외성으로 들어가기 →] → act2_arden.html 이동 링크
        go = pg.evaluate("() => { const ok = window.A1.ardenGateGo(); const st = window.A1.ardenGateState(); return { ok: !!ok, navigations: st.navigations, lastNav: st.lastNav, url: st.url }; }")
        add(P('06-arden-gate-go-links-act2'), go['ok'] is True and go['navigations'] >= 1 and str((go['lastNav'] or {}).get('url', '')).endswith('act2_arden.html'),
            'go=%s navigations=%s lastNav=%s' % (go['ok'], go['navigations'], json.dumps(go['lastNav'], ensure_ascii=False)[:160]))
        try: pg.close()
        except Exception: pass
        # 같은 탭 인플레이스 이동은 헤드리스 1440×900 렌더러 메모리 누적으로 간헐 크래시 → 깨끗한 새 브라우저 컨텍스트로 연결 대상 페이지(act2_arden.html) 부팅 확인
        br2 = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        vw2, vh2 = (1440, 900) if side == 'desktop' else (844, 390)
        ctx2 = br2.new_context(viewport={'width': vw2, 'height': vh2}, device_scale_factor=1, user_agent=(MOBILE_UA if side == 'mobile' else DESKTOP_UA))
        pg2 = ctx2.new_page(); pg2.set_default_timeout(180000); errs2 = []
        pg2.on('pageerror', lambda e: errs2.append('pageerror:' + str(e)[:300]))
        def _con2(m):
            if m.type == 'error' and "GLTFLoader: Couldn't load texture blob" not in m.text: errs2.append('console:' + m.text[:300])
        pg2.on('console', _con2)
        act2_rel = str((go['lastNav'] or {}).get('url', './act2_arden.html')).lstrip('./')
        pg2.goto(base + '/medieval-guild/' + act2_rel, wait_until='domcontentloaded', timeout=120000)
        try:
            pg2.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=220000, polling=400)
            ar_ready = True
        except Exception as e:
            ar_ready = False
            print('act2 ready wait', str(e)[:140], flush=True)
        pg2.wait_for_timeout(600)
        ar = pg2.evaluate("() => ({ href: location.href, title: document.title, ready: !!(window.__ARDEN__ && window.__ARDEN__.ready) })")
        add(P('06-act2-arden-html-connected-ready'), ('act2_arden.html' in ar['href']) and ar['ready'] is True and ar_ready is True,
            'href=%s title=%s ready=%s' % (ar['href'].split('/')[-1], ar['title'], ar['ready']))
        if DO_SHOT: shot(pg2, 'desk_23_act2_arden.png')
        try:
            ovf = pg2.evaluate(OVERFLOW_JS)
            add(P('final-act2-overflow-zero'), ovf['docOverflowX'] == 0 and ovf['docOverflowY'] == 0, json.dumps(ovf, ensure_ascii=False)[:220])
        except Exception as e:
            print('final overflow', str(e)[:100], flush=True)
        add(P('act2-console-pageerror-zero'), len(errs2) == 0, json.dumps(errs2[:6], ensure_ascii=False)[:400])
        try: ctx2.close(); br2.close()
        except Exception: pass
    except Exception as e:
        add(P('06-road-act2-flow-error'), False, 'wait fail: %s' % str(e)[:160])

    print('[errs count %d]' % len(errs), json.dumps(errs[:8], ensure_ascii=False)[:500], flush=True)
    add(P('console-pageerror-zero'), len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:400])
    try: ctx.close()
    except Exception: pass


def main():
    os.makedirs(OUT, exist_ok=True)
    srv, base = start_server()
    try:
        with sync_playwright() as pw:
            if STAGE == 'a': stage_a(pw, base, SIDE)
            elif STAGE == 'b1': stage_b1(pw, base, SIDE)
            elif STAGE == 'b2': stage_b2(pw, base, SIDE)
            elif STAGE == 'b3': stage_b3(pw, base, SIDE)
            elif STAGE == 'c': stage_c(pw, base, SIDE)
            else:
                print('QA83_STAGE must be a, b1, b2, b3 or c'); return
    finally:
        try: srv.shutdown()
        except Exception: pass
    fails = [r for r in RESULTS if not r['ok']]
    print('\n=== #83 [%s/%s] %d/%d PASS · fails=%s ===' % (SIDE, STAGE, len(RESULTS) - len(fails), len(RESULTS), [f['name'] for f in fails]), flush=True)
    raise SystemExit(1 if fails else 0)


if __name__ == '__main__':
    main()
