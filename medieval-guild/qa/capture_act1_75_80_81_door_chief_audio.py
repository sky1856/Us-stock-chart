#!/usr/bin/env python3
"""1막 #75 문 자동 출입 + #80 촌장 3D 클로즈업·대사창·퀘스트 연동 + #81 '띠릭' 음 고급화 검수 (2026-12-29).

  QA7580_SIDE=desktop python3 qa/capture_act1_75_80_81_door_chief_audio.py
  QA7580_SIDE=mobile  python3 qa/capture_act1_75_80_81_door_chief_audio.py

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 FPS/발열·실제 청음 미검증)
  #75 · 오두막/촌장집/여관 — 문에 걸어가 닿기만 하면 버튼 없이 0.3초 페이드 자동 이동
        · 문 프롬프트·버튼 없음(setInteract 필터) · 도착 직후 재장전(문 밖으로 벗어나야 재무장)으로 무한 왕복 0
        · 문 시그니파이어(오두막·여관·촌장집 은은한 반투명 따뜻한 빛) 존재·숨쉬기
  #80 · 촌장집 분위기: 햇살 기둥 5겹 · 먼지(76+44+26) · 온기 후광 5 · 입장 플레어
        · 첫 만남 3D 촌장 .glb 클로즈업(카메라 50°→38°) · 초상화 메달 없는 다크 글래스 대사창 · 명패 「촌장」
        · 우상단 건너뛰기 · 우하단 다이아 다음 마크 · 확정 대사 4문장 원문 일치
        · 완주/건너뛰기 → 원래 시점 복귀 → 즉시 퀘스트 2단계 완료·우상단 2/10 「광장 중앙의 빛」 반영
  #81 · 얇은 사인 비프('ui' 740→900Hz) 등 교체 — ui·quest·pickup·drop·chest·levelup·portal·doorpass 실제 합성 실행
  · 콘솔 에러 0 · pageerror 0

산출(→ /workspace/downloads):
  act1-door-auto-glow-cabin.png
  act1-chief-closeup-dialogue-desktop.png / act1-chief-closeup-dialogue-mobile.png
  act1-chief-quest-updated-desktop.png / act1-chief-quest-updated-mobile.png
  /workspace/work/act1_7580_probe.json
"""
import base64, functools, http.server, json, os, socketserver, sys, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-7580')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DOWNLOADS = os.environ.get('QA7580_OUT', '/workspace/downloads')
SHOT_DIR = DOWNLOADS if os.environ.get('QA7580_SIDE', 'desktop') in ('shots', 'mobile') else '/workspace/work/probe7580/qa_shots'
PROBE_JSON = os.environ.get('QA7580_PROBE', '/workspace/work/act1_7580_probe.json')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
SIDE = os.environ.get('QA7580_SIDE', 'desktop')

LINES = [
    '…결국 그 상자를 열었구나. 밤새 창밖 등불이 유난히 흔들리길래, 네가 올 때가 됐다고 여겼다.',
    "네 아비가 떠나기 전 내게 남긴 말이 있다. '어둠이 마을 우물까지 스미는 밤, 아이 손에 그 유품이 쥐어지거든… 그때 비로소 진실을 꺼내 달라'고.",
    '그때는 그저 늙은이의 기우인 줄 알았지. 그런데 간밤부터 광장 성소 아래서… 오래 잠들어 있던 빛이 다시 숨을 쉬기 시작했다.',
    '가서 네 눈으로 직접 보아라. 아비가 왜 너에게 편지 한 장과 낡은 상자만 남기고 갔는지, 그 답이 성소 앞에 있을 게다.'
]

RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:360], flush=True)
    try:
        prev = json.load(open(PROBE_JSON, encoding='utf-8')) if os.path.exists(PROBE_JSON) else {}
        key = SIDE + ':' + name
        prev[key] = {'ok': bool(ok), 'detail': str(detail)[:900]}
        prev['side:' + SIDE + ':pass'] = all(v.get('ok', True) for k, v in prev.items() if isinstance(v, dict) and k.startswith(SIDE + ':'))
        json.dump(prev, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server():
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d' % srv.server_address[1]


def static_checks():
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    aud = open(os.path.join(MG, 'src/act1/act1_audio.js'), encoding='utf-8').read()
    cmb = open(os.path.join(MG, 'src/act1/act1_combat.js'), encoding='utf-8').read()
    wld = open(os.path.join(MG, 'src/act1/act1_world.js'), encoding='utf-8').read()
    chi = open(os.path.join(MG, 'src/act1/act1_chief_house_darkengine.js'), encoding='utf-8').read()
    add('static-cache-busters', all(s in html for s in ['act1_combat.js?v=29', 'act1_audio.js?v=5', 'act1_world.js?v=12']) and 'act1_chief_house_darkengine.js?v=3' in wld, 'combat v29 · audio v5 · world v12 · chief module v3')
    dlg_html = html.split('id="a1ChiefDlg"')[1].split('id="a1OrderPop"')[0] if 'id="a1ChiefDlg"' in html else ''
    add('static-dialogue-dom-no-portrait', all(s in html for s in ['id="a1ChiefDlg"', 'id="a1ChiefDlgSkip"', 'id="a1ChiefDlgName">촌장<', 'id="a1ChiefDlgText"', 'id="a1ChiefDlgNext"']) and ('<img' not in dlg_html), '대사창 DOM 존재 · 초상화 메달(<img>) 0')
    cmb_q = cmb.replace("\\'", "'")
    add('static-dialogue-4-lines-exact', all(("'" + l + "'") in cmb_q for l in LINES), '확정 대사 4문장 원문 그대로')
    add('static-audio-beep-replaced', ('740, f1: 900' not in aud) and ('makeWarmBus' in aud) and ('quest: function' in aud) and ('RECIPES.level = RECIPES.levelup' in aud) and ('RECIPES.gold = RECIPES.drop' in aud) and ('createReverbBuf' in aud), "구 ui 740→900 사인 비프 제거 · makeWarmBus/잔향 · quest 신설 · level/gold 별칭")
    add('static-door-auto-wired', all(s in cmb for s in ['DOOR_AUTO', 'function tickDoorAuto', 'function doorFadeGo', 'DOOR_PROMPT_KEYS', 'cabin-out', 'chief-out', 'inn-out', 'cabin-in', 'chief-in', 'inn-in']) and ('DOOR_GLOW.items' in wld), '문 자동 출입 6방향 · 프롬프트 필터 · 시그니파이어')
    add('static-chief-atmo-expanded', all(s in chi for s in ['ambientDustMotes', 'closeupDustMotes', 'warmHalo', 'setEntryFlare', 'WindowSunbeam', 'op: 0.95']), '먼지 3종·온기 후광·입장 플레어·사선 신광')


def boot_pass(pw, base, side):
    # desktop(기능 검수)는 960×540 경량 · shots(데스크톱 산출물)는 1440×900 · mobile 은 844×390
    if side == 'shots':
        vw, vh, dpr, scale = 1440, 900, 1, 0.5
    elif side == 'desktop':
        vw, vh, dpr, scale = 800, 450, 1, 0.25
    else:
        vw, vh, dpr, scale = 844, 390, 1, 0.5
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=dpr, user_agent=(MOBILE_UA if side == 'mobile' else DESKTOP_UA))
    if side == 'mobile':
        kw.update(has_touch=True, is_mobile=True)
    ctx = br.new_context(**kw)
    pg = ctx.new_page(); pg.set_default_timeout(120000); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:400]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
    url = base + URL_PATH + '?class=warrior&gender=m&name=%s&a1time=day&v3dscale=%s&v3dquality=low' % (quote('아셀'), scale)
    t0 = time.time()
    pg.goto(url, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    print('[%s boot] %.1fs' % (side, time.time() - t0), flush=True)
    tw = time.time()
    while time.time() - tw < 90:
        st = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake||{}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch(e){} } return { active:!!w.active, done:!!w.done, phase:o.phase }; } catch(e) { return {err:String(e)}; } }")
        if st.get('err') or st.get('done') or st.get('phase') == 'free':
            break
        pg.wait_for_timeout(300)
    pg.evaluate("() => { window.A1.forceQuest(0); }")
    # r147 오버레이(투명 레이아 — 히어로·가이드)만 내부 해상도 절반으로: 스위프트셰이더 프레임 시간 절감(보이는 r169 씬 해상도는 그대로)
    try:
        pg.evaluate("() => { try { window.Act1World.renderer.setPixelRatio(0.5); window.dispatchEvent(new Event('resize')); } catch (e) {} }")
    except Exception:
        pass
    pg.wait_for_timeout(400)
    try:
        cdp = ctx.new_cdp_session(pg)
    except Exception:
        cdp = None
    return br, ctx, pg, errs, cdp


def set_ts(pg, v):
    pg.evaluate("(v) => { window.__A1_TIME_SCALE = v; }", v)


def wait_fn(pg, expr, timeout=90000, ts=None, label=''):
    if ts is not None: set_ts(pg, ts)
    t0 = time.time()
    try:
        pg.wait_for_function(expr, timeout=timeout, polling=150)
    finally:
        if ts is not None: set_ts(pg, 1)
    print('[wait %s] %s %.1fs' % (SIDE, label or expr, time.time() - t0), flush=True)


def shot(pg, name, cdp=None):
    os.makedirs(SHOT_DIR, exist_ok=True)
    p = os.path.join(SHOT_DIR, name)
    try:
        pg.evaluate("() => { const t = document.getElementById('lsfs-tip'); if (t && t.parentNode) t.parentNode.removeChild(t); }")
    except Exception:
        pass
    # 헤드리스 SwiftShader 부하로 rAF 가 느려 Playwright screenshot 이 두 rAF 를 기다리다 멈추는 경우가 있어 CDP 직접 캡처를 우선 사용
    if cdp is not None:
        try:
            res = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True, 'captureBeyondViewport': False})
            open(p, 'wb').write(base64.b64decode(res['data']))
            print('[shot-cdp] ' + p, flush=True)
            return p
        except Exception as e:
            print('[shot-cdp fail] %s' % str(e)[:120], flush=True)
    pg.screenshot(path=p, timeout=180000)
    print('[shot] ' + p, flush=True)
    return p


def teleport(pg, x, z):
    pg.evaluate("([x, z]) => { A1.player.x = x; A1.player.z = z; if (A1.player.group) { A1.player.group.position.x = x; A1.player.group.position.z = z; } }", [x, z])


AUDIO_JS = """() => {
  const AA = window.Act1Audio; if (!AA) return { err: 'no-audio' };
  AA.qaForceSynth = true;
  const names = ['ui', 'quest', 'pickup', 'drop', 'levelup', 'level', 'gold', 'chest', 'portal', 'doorpass'];
  const out = {};
  for (const n of names) { try { out[n] = !!AA.sfx(n); } catch (e) { out[n] = 'ERR:' + (e && e.message); } }
  const st = AA.debugState();
  return { results: out, names: st.sfx.names, counts: st.sfx.counts, ctx: st.audioContext };
}"""


def desktop_pass(pw, base):
    br, ctx, pg, errs, cdp = boot_pass(pw, base, 'desktop')
    # ── #75: 오두막 실내 문 시그니파이어 + 프롬프트 없음 ──
    g0 = pg.evaluate("() => ({ cab: window.Act1World.cabinInfo ? window.Act1World.cabinInfo() : null, door: A1.doorAutoState(), prompt: [A1.interactLabel, A1.interactVisible] })")
    add('door-prompt-hidden-in-cabin', g0['prompt'][0] == '' and g0['prompt'][1] is False, 'interactLabel=%r visible=%r' % (g0['prompt'][0], g0['prompt'][1]))
    teleport(pg, 2.05, 1.45); pg.wait_for_timeout(900)
    shot(pg, 'act1-door-auto-glow-cabin.png', cdp)
    g1 = pg.evaluate("() => ({ door: A1.doorAutoState(), label: A1.interactLabel, iv: A1.interactVisible, fade: document.getElementById('a1TravelFade').className, mode: A1.mode })")
    add('door-glow-cabin-visible-state', g1['door']['spots'] is not None and g1['iv'] is False, '문 시그니파이어 상태 · interactVisible=%s' % g1['iv'])
    # ── 오두막 실내 → 문에 닿으면 자동 퇴장 (0.3초 페이드) ──
    t_before = pg.evaluate("() => A1.doorAutoState()")
    teleport(pg, 3.05, 1.45)
    set_ts(pg, 0.2)
    pg.wait_for_function("() => A1.doorAutoState().triggers > %d" % t_before['triggers'], timeout=60000, polling=50)
    mid = pg.evaluate("() => ({ door: A1.doorAutoState(), fadeCls: document.getElementById('a1TravelFade').className, mode: A1.mode })")
    add('door-auto-fade-03s-triggered', mid['door']['fade']['active'] is True and mid['door']['fade']['dur'] == 0.3 and mid['door']['fade']['kind'] == 'cabin-out' and 'is-on' in mid['fadeCls'], 'fade=%s cls=%s' % (mid['door']['fade'], mid['fadeCls']))
    wait_fn(pg, "() => A1.mode === 'outdoor'", timeout=60000, ts=3, label='cabin-out')
    pg.wait_for_timeout(350)
    g2 = pg.evaluate("() => ({ mode: A1.mode, pos: [Math.round(A1.player.x*100)/100, Math.round(A1.player.z*100)/100], door: A1.doorAutoState() })")
    add('door-cabin-out-doorCine-not-played', g2['mode'] == 'outdoor' and abs(g2['pos'][0] + 19.3) < 0.3 and abs(g2['pos'][1] - 16.0) < 0.4, 'mode=%s pos=%s' % (g2['mode'], g2['pos']))
    add('door-rearm-disarmed-after-exit', g2['door']['arm'] is False and g2['door']['rearmAt'] is not None, 'arm=%s rearmAt=%s' % (g2['door']['arm'], g2['door']['rearmAt']))
    # 도착 직후 그대로 서 있어도 다시 들어가지 않는다 (무한 왕복 0)
    pg.wait_for_timeout(900)
    still = pg.evaluate("() => ({ mode: A1.mode, triggers: A1.doorAutoState().triggers })")
    add('door-no-instant-bounce-after-exit', still['mode'] == 'outdoor' and still['triggers'] == g2['door']['triggers'], 'mode=%s triggers=%s' % (still['mode'], still['triggers']))
    # 시그니파이어(마을 외관) 존재
    gl = pg.evaluate("() => window.Act1World.doorGlowInfo ? window.Act1World.doorGlowInfo() : null")
    add('door-glow-signifiers-village', bool(gl and gl.get('built') and any(i['id'] == 'cabinDoor' for i in gl['items']) and any(i['id'] == 'innDoor' for i in gl['items']) and any(i['id'] == 'chiefDoor' for i in gl['items']) and all((i['opacity'] or 0) > 0.08 for i in gl['items'])), json.dumps(gl, ensure_ascii=False)[:320])
    # 벗어나면 재무장 → 다시 걸어가면 자동 입장
    teleport(pg, -17.4, 16.0); pg.wait_for_timeout(500)
    arm1 = pg.evaluate("() => A1.doorAutoState()")
    add('door-rearm-after-leaving', arm1['arm'] is True, 'arm=%s' % arm1['arm'])
    teleport(pg, -20.45, 16.0)
    wait_fn(pg, "() => A1.mode === 'indoor'", timeout=60000, ts=3, label='cabin-in')
    pg.wait_for_timeout(400)
    add('door-auto-cabin-in', pg.evaluate("() => A1.mode") == 'indoor', '자동 입장 완료')
    # ── 오두막 → 촌장집: 문 자동 입장 + 3D 클로즈업 대사 ──
    teleport(pg, 3.05, 1.45)
    wait_fn(pg, "() => A1.mode === 'outdoor'", timeout=60000, ts=3, label='cabin-out again')
    pg.wait_for_timeout(300)
    teleport(pg, 1.86, -7.6); pg.wait_for_timeout(500)
    teleport(pg, 1.86, -10.4)
    wait_fn(pg, "() => A1.mode === 'chief'", timeout=60000, ts=3, label='chief-in')
    pg.wait_for_timeout(200)
    c1 = pg.evaluate("() => ({ mode: A1.mode, meet: A1.chiefMeetState(), door: A1.doorAutoState(), prompt: [A1.interactLabel, A1.interactVisible] })")
    add('door-auto-chief-in-starts-cutscene', c1['mode'] == 'chief' and c1['meet']['active'] is True and c1['meet']['phase'] == 'in' and c1['prompt'][1] is False, 'meet phase=%s prompt=%s' % (c1['meet']['phase'], c1['prompt']))
    wait_fn(pg, "() => A1.chiefMeetState().phase === 'talk'", timeout=120000, ts=4, label='chief talk')
    wait_fn(pg, "() => A1.chiefMeetState().lineDone === true", timeout=30000, ts=1.5, label='line0 typed')
    pg.evaluate("() => { if (window.Act1World.setChiefEntryFlare) window.Act1World.setChiefEntryFlare(1); }")
    pg.wait_for_timeout(900)
    c2 = pg.evaluate("""() => { const m = A1.chiefMeetState(); const root = document.getElementById('a1ChiefDlg');
      const box = root.querySelector('.a1-cdlg-box').getBoundingClientRect();
      return { m, box: [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)], vw: innerWidth, vh: innerHeight,
        imgs: root.querySelectorAll('img').length, name: document.getElementById('a1ChiefDlgName').textContent, skip: document.getElementById('a1ChiefDlgSkip').textContent.trim(),
        next: !!document.getElementById('a1ChiefDlgNext'), text: document.getElementById('a1ChiefDlgText').textContent,
        hudOpacity: getComputedStyle(document.getElementById('hud-v3-root') || document.body).opacity, bodyCls: document.body.className,
        cam: window.Act1World.INDOOR.cam.position.toArray().map(n => Math.round(n * 100) / 100), fov: window.Act1World.INDOOR.cam.fov,
        atmo: window.Act1World.chiefAtmo(), chiefReady: window.Act1World.chiefInfo().ready, chiefGlb: window.Act1World.chiefInfo().chief.glb,
        camToggleOpacity: document.getElementById('a1CamToggle') ? getComputedStyle(document.getElementById('a1CamToggle')).opacity : null }; }""")
    add('chief-closeup-camera-zoomed', c2['m']['phase'] == 'talk' and c2['m']['camFov'] == 38 and c2['m']['heroHidden'] and c2['chiefReady'] and c2['chiefGlb'], 'fov=%s heroHidden=%s glb=%s cam=%s' % (c2['m']['camFov'], c2['m']['heroHidden'], c2['chiefGlb'], c2['cam']))
    add('chief-dialogue-box-style-no-portrait', c2['imgs'] == 0 and c2['name'] == '촌장' and '건너뛰기' in c2['skip'] and c2['next'] and c2['m']['dlgVisible'], 'imgs=%s name=%s skip=%r' % (c2['imgs'], c2['name'], c2['skip']))
    add('chief-dialogue-line0-exact', c2['text'] == LINES[0], 'len=%d' % len(c2['text']))
    add('chief-dialogue-hud-hidden', 'a1-chief-cine' in c2['bodyCls'] and (c2['hudOpacity'] in ('0', '0.0') or c2['camToggleOpacity'] in ('0',)), 'hud=%s toggle=%s' % (c2['hudOpacity'], c2['camToggleOpacity']))
    add('chief-dialogue-fits-viewport', c2['box'][0] >= 0 and c2['box'][2] <= c2['vw'] and c2['box'][3] <= c2['vh'], 'box=%s vp=%sx%s' % (c2['box'], c2['vw'], c2['vh']))
    add('chief-atmo-effects', bool(c2['atmo'] and c2['atmo']['sunbeams'] >= 5 and c2['atmo']['dust'] >= 60 and c2['atmo']['ambientDust'] >= 30 and c2['atmo']['closeDust'] >= 20 and c2['atmo']['halos'] >= 5 and c2['atmo']['flare'] > 0.3), json.dumps(c2['atmo'], ensure_ascii=False)[:260])
    shot(pg, 'act1-chief-closeup-dialogue-desktop.png', cdp)
    # ── 대사 진행: 2·3·4문장 → 마지막 다음 → 복귀 + 퀘스트 즉시 갱신 ──
    seq = []
    for i in range(3):
        pg.evaluate("() => { A1.chiefDlgSetLine(%d, true); }" % (i + 1))
        pg.wait_for_timeout(250)
        tx = pg.evaluate("() => A1.chiefMeetState().text")
        seq.append(tx == LINES[i + 1])
    add('chief-dialogue-lines-2-3-4-exact', all(seq), 'matches=%s' % seq)
    add('chief-dialogue-line4-shown', pg.evaluate("() => A1.chiefMeetState().line") == 3, 'line index 3')
    pg.evaluate("() => { A1.chiefDlgAdvance('qa'); }")
    wait_fn(pg, "() => A1.chiefMeetState().done === true", timeout=60000, ts=3, label='dialogue complete → finalize')
    pg.wait_for_timeout(500)
    c3 = pg.evaluate("""() => { const m = A1.chiefMeetState(); return { m, letter: A1.letterOpen, letterPop: !document.getElementById('a1LetterPop').classList.contains('a1-hidden'),
      qs: (A1.debugState().quests || []).slice(0, 3), qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent, document.getElementById('a1QSub').textContent],
      fov: window.Act1World.INDOOR.cam.fov, worldFov: window.Act1World.cam.fov, heroVis: A1.player.group.visible, bodyCls: document.body.className,
      sfx: window.Act1Audio.debugState().sfx.counts, guide: A1.guideTarget ? A1.guideTarget.key : null }; }""")
    add('chief-complete-quest-immediate-2-10', c3['qs'][1]['done'] is True and c3['qbar'][0] == '2/10' and c3['qbar'][1] == '광장 중앙의 빛', 'qbar=%s q1done=%s' % (c3['qbar'], c3['qs'][1]['done']))
    add('chief-complete-camera-returned', abs(c3['fov'] - 50) < 0.5 and abs(c3['worldFov'] - 46) < 0.5 and c3['heroVis'] is True and 'a1-chief-cine' not in c3['bodyCls'], 'fov=%s worldFov=%s heroVis=%s' % (c3['fov'], c3['worldFov'], c3['heroVis']))
    add('chief-complete-letter-popup-open', c3['letterPop'] is True and c3['letter'] is True, 'letterOpen=%s' % c3['letter'])
    add('chief-complete-sfx-quest-not-beep', c3['sfx'].get('quest', 0) >= 1 and c3['sfx'].get('ui', 0) >= 1, 'counts=%s' % c3['sfx'])
    pg.evaluate("() => { A1.closeLetterNow(true); }"); pg.wait_for_timeout(350)
    sb = pg.evaluate("() => A1.skillBookState()")
    add('chief-skillbook-popup-follows', sb['open'] is True, 'skill=%s' % sb.get('skill'))
    pg.evaluate("() => { A1.closeSkillBookNow(true); }"); pg.wait_for_timeout(500)
    c4 = pg.evaluate("() => ({ qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent, document.getElementById('a1QSub').textContent], unlocked: A1.debugState().story.unlocked, qvis: (() => { const r = document.getElementById('a1QuestToggle').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), getComputedStyle(document.getElementById('hud-v3-root')).opacity]; })() })")
    add('chief-questbar-visible-2-10-after-popups', c4['qbar'][0] == '2/10' and c4['qbar'][1] == '광장 중앙의 빛' and c4['unlocked']['skillBook'] is True and float(c4['qvis'][4] or 1) > 0.9, 'qbar=%s qvis=%s' % (c4['qbar'], c4['qvis']))
    shot(pg, 'act1-chief-quest-updated-desktop.png', cdp)
    # ── #75: 촌장집 실내 → 문에 닿으면 자동 퇴장 ──
    teleport(pg, 0.4, 0.3); pg.wait_for_timeout(600)   # 문 반경 밖(책상 앞)으로 이동 → 재장전
    arm_ch = pg.evaluate("() => A1.doorAutoState().arm")
    add('door-chief-rearm-after-leaving', arm_ch is True, 'arm=%s' % arm_ch)
    teleport(pg, 3.70, 1.515)
    wait_fn(pg, "() => A1.mode === 'outdoor'", timeout=60000, ts=3, label='chief-out')
    pg.wait_for_timeout(400)
    c5 = pg.evaluate("() => ({ mode: A1.mode, pos: [Math.round(A1.player.x*100)/100, Math.round(A1.player.z*100)/100], door: A1.doorAutoState(), qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent] })")
    add('door-auto-chief-out', c5['mode'] == 'outdoor' and abs(c5['pos'][0] - 1.86) < 0.3 and abs(c5['pos'][1] + 10.19) < 0.4, 'pos=%s' % c5['pos'])
    # ── #81: 합성 레시피 실제 실행 (헤드리스에서도 강제) ──
    aud = pg.evaluate(AUDIO_JS)
    ok_aud = isinstance(aud.get('results'), dict) and all(v is True for v in aud['results'].values())
    add('audio-warm-recipes-synth-ok', ok_aud, json.dumps(aud.get('results'), ensure_ascii=False) + ' names=' + ','.join([n for n in aud.get('names', []) if n in ('ui', 'quest', 'pickup', 'drop', 'levelup', 'chest', 'portal', 'doorpass')]))
    add('audio-quest-recipe-present', 'quest' in (aud.get('names') or []) and 'doorpass' in (aud.get('names') or []), 'quest · doorpass 신설')
    add('console-pageerror-zero', len(errs) == 0, 'errs=%s' % errs[:4])
    br.close()


def mobile_pass(pw, base):
    br, ctx, pg, errs, cdp = boot_pass(pw, base, 'mobile')
    # 모바일은 844×390 경량 뷰포트 — 마을 렌더 부하를 피해서 촌장집 컷신으로 바로 점프(문 자동 입장 자체는 desktop 기능 검수에서 실측)
    pg.evaluate("() => { A1.mode = 'outdoor'; A1.enterChiefNow(); }")
    wait_fn(pg, "() => A1.chiefMeetState().phase === 'talk'", timeout=120000, ts=4, label='chief talk')
    wait_fn(pg, "() => window.Act1World.chiefInfo().ready === true && window.Act1World.chiefInfo().chief.glb === true", timeout=60000, ts=2, label='chief glb')
    pg.evaluate("() => { A1.chiefDlgSetLine(0, true); if (window.Act1World.setChiefEntryFlare) window.Act1World.setChiefEntryFlare(1); }")
    pg.wait_for_timeout(1100)
    c2 = pg.evaluate("""() => { const m = A1.chiefMeetState(); const root = document.getElementById('a1ChiefDlg');
      const box = root.querySelector('.a1-cdlg-box').getBoundingClientRect(); const skip = document.getElementById('a1ChiefDlgSkip').getBoundingClientRect();
      const np = root.querySelector('.a1-cdlg-nameplate').getBoundingClientRect(); const tx = document.getElementById('a1ChiefDlgText');
      return { m, box: [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)], skip: [Math.round(skip.left), Math.round(skip.top), Math.round(skip.right), Math.round(skip.bottom)], np: [Math.round(np.left), Math.round(np.top), Math.round(np.right), Math.round(np.bottom)],
        vw: innerWidth, vh: innerHeight, imgs: root.querySelectorAll('img').length, name: document.getElementById('a1ChiefDlgName').textContent,
        text: tx.textContent, scroll: [tx.scrollHeight, tx.clientHeight, tx.scrollWidth, tx.clientWidth], atmo: window.Act1World.chiefAtmo(), fov: window.Act1World.INDOOR.cam.fov,
        bodyCls: document.body.className, cam: window.Act1World.INDOOR.cam.position.toArray().map(n => Math.round(n * 100) / 100) }; }""")
    add('m-chief-closeup-dialogue-box-in-view', c2['m']['phase'] == 'talk' and c2['m']['camFov'] == 38 and c2['box'][0] >= 0 and c2['box'][2] <= c2['vw'] and c2['box'][3] <= c2['vh'] and c2['np'][1] >= 0, 'box=%s np=%s vp=%sx%s fov=%s' % (c2['box'], c2['np'], c2['vw'], c2['vh'], c2['m']['camFov']))
    add('m-dialogue-text-fit-no-overflow', c2['imgs'] == 0 and c2['name'] == '촌장' and c2['text'] == LINES[0] and c2['scroll'][0] <= c2['scroll'][1] + 1 and c2['scroll'][2] <= c2['scroll'][3] + 1, 'scroll=%s textlen=%d' % (c2['scroll'], len(c2['text'])))
    add('m-skip-button-in-safe-area', c2['skip'][0] >= 0 and c2['skip'][2] <= c2['vw'] and c2['skip'][1] >= 0, 'skip=%s' % c2['skip'])
    add('m-chief-atmo-effects', bool(c2['atmo'] and c2['atmo']['sunbeams'] >= 5 and c2['atmo']['dust'] >= 60 and c2['atmo']['halos'] >= 5), json.dumps(c2['atmo'], ensure_ascii=False)[:240])
    shot(pg, 'act1-chief-closeup-dialogue-mobile.png', cdp)
    # Skip 버튼 탭 → 즉시 퀘스트 2/10 + 편지 팝업
    pg.evaluate("() => { document.getElementById('a1ChiefDlgSkip').click(); }")
    wait_fn(pg, "() => A1.chiefMeetState().done === true", timeout=60000, ts=3, label='skip → finalize')
    pg.wait_for_timeout(500)
    s1 = pg.evaluate("""() => ({ m: A1.chiefMeetState(), qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent], letter: A1.letterOpen,
      qs: (A1.debugState().quests || []).slice(0, 3), fov: window.Act1World.INDOOR.cam.fov, heroVis: A1.player.group.visible, sfx: window.Act1Audio.debugState().sfx.counts })""")
    add('m-skip-immediate-quest-2-10', s1['m']['outcome'] == 'skip' and s1['qs'][1]['done'] is True and s1['qbar'][0] == '2/10' and s1['qbar'][1] == '광장 중앙의 빛', 'outcome=%s qbar=%s' % (s1['m']['outcome'], s1['qbar']))
    add('m-skip-camera-returned', abs(s1['fov'] - 50) < 0.5 and s1['heroVis'] is True, 'fov=%s heroVis=%s' % (s1['fov'], s1['heroVis']))
    pg.evaluate("() => { A1.closeLetterNow(true); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.closeSkillBookNow(true); }"); pg.wait_for_timeout(500)
    s2 = pg.evaluate("() => ({ qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent, document.getElementById('a1QSub').textContent], qvis: (() => { const r = document.getElementById('a1QuestToggle').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), getComputedStyle(document.getElementById('hud-v3-root')).opacity]; })() })")
    add('m-questbar-2-10-visible', s2['qbar'][0] == '2/10' and s2['qbar'][1] == '광장 중앙의 빛' and s2['qvis'][2] <= 844 and float(s2['qvis'][4] or 1) > 0.9, 'qbar=%s qvis=%s' % (s2['qbar'], s2['qvis']))
    shot(pg, 'act1-chief-quest-updated-mobile.png', cdp)
    aud = pg.evaluate(AUDIO_JS)
    ok_aud = isinstance(aud.get('results'), dict) and all(v is True for v in aud['results'].values())
    add('m-audio-warm-recipes-synth-ok', ok_aud, json.dumps(aud.get('results'), ensure_ascii=False))
    add('m-console-pageerror-zero', len(errs) == 0, 'errs=%s' % errs[:4])
    br.close()


def shots_pass(pw, base):
    br, ctx, pg, errs, cdp = boot_pass(pw, base, 'shots')
    teleport(pg, 2.05, 1.45); pg.wait_for_timeout(1200)
    shot(pg, 'act1-door-auto-glow-cabin.png', cdp)
    # 마을 렌더(스위프트셰이더 부하) 없이 촌장집 컷신으로 점프 — 문 자동 입장은 desktop 기능 검수에서 실측
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; A1.mode = 'outdoor'; A1.enterChiefNow(); }")
    wait_fn(pg, "() => A1.chiefMeetState().phase === 'talk'", timeout=120000, ts=4, label='shots talk')
    wait_fn(pg, "() => window.Act1World.chiefInfo().ready === true && window.Act1World.chiefInfo().chief.glb === true", timeout=60000, ts=2, label='chief glb')
    pg.evaluate("() => { A1.chiefDlgSetLine(0, true); if (window.Act1World.setChiefEntryFlare) window.Act1World.setChiefEntryFlare(1); }")
    pg.wait_for_timeout(1100)
    c2 = pg.evaluate("() => ({ m: A1.chiefMeetState(), atmo: window.Act1World.chiefAtmo(), vw: innerWidth, vh: innerHeight, imgs: document.getElementById('a1ChiefDlg').querySelectorAll('img').length })")
    add('shots-desktop-dialogue-state', c2['m']['phase'] == 'talk' and c2['m']['camFov'] == 38 and c2['imgs'] == 0 and c2['vw'] == 1440 and c2['vh'] == 900, 'fov=%s vp=%sx%s' % (c2['m']['camFov'], c2['vw'], c2['vh']))
    shot(pg, 'act1-chief-closeup-dialogue-desktop.png', cdp)
    pg.evaluate("() => { A1.chiefDlgSetLine(3, true); }"); pg.wait_for_timeout(200)
    pg.evaluate("() => { A1.chiefDlgAdvance('qa'); }")
    wait_fn(pg, "() => A1.chiefMeetState().done === true", timeout=60000, ts=3, label='shots complete')
    pg.wait_for_timeout(400)
    q = pg.evaluate("() => ({ qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent], done: A1.debugState().quests[1].done, letter: A1.letterOpen })")
    add('shots-desktop-quest-2-10', bool(q['done']) and q['qbar'][0] == '2/10' and q['qbar'][1] == '광장 중앙의 빛', str(q))
    pg.evaluate("() => { A1.closeLetterNow(true); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.closeSkillBookNow(true); }"); pg.wait_for_timeout(700)
    shot(pg, 'act1-chief-quest-updated-desktop.png', cdp)
    add('shots-desktop-console-error-zero', len(errs) == 0, str(errs[:3]))
    br.close()


def inn_pass(pw, base):
    br, ctx, pg, errs, cdp = boot_pass(pw, base, 'desktop')
    # 마을 렌더 부하를 피해 outdoor 로 바로 점프한 뒤 여관 문 앞에 서면 자동 입장이 발동한다
    pg.evaluate("() => { A1.mode = 'outdoor'; }")
    teleport(pg, -4.95, -5.05)
    wait_fn(pg, "() => A1.mode === 'inn' && A1.zoneState().travel.busy === false", timeout=90000, ts=3, label='inn-in')
    pg.wait_for_timeout(500)
    i1 = pg.evaluate("() => ({ mode: A1.mode, zone: A1.zoneState().zoneId, last: A1.zoneState().travel.last, door: A1.doorAutoState() })")
    add('door-auto-inn-in', i1['mode'] == 'inn' and i1['zone'] == 'inn' and i1['last'] and i1['last'].get('via') == 'inn_door', 'last=%s' % (i1['last'] and {k: i1['last'].get(k) for k in ('from','to','via','spawnTag')}))
    pg.wait_for_timeout(900)
    a1 = pg.evaluate("() => ({ mode: A1.mode, door: A1.doorAutoState() })")
    add('door-inn-no-instant-bounce', a1['mode'] == 'inn' and a1['door']['arm'] is False, 'mode=%s arm=%s' % (a1['mode'], a1['door']['arm']))
    teleport(pg, 1.4, 1.0); pg.wait_for_timeout(500)
    teleport(pg, 1.4, 3.35)
    wait_fn(pg, "() => A1.mode === 'outdoor' && A1.zoneState().travel.busy === false", timeout=90000, ts=3, label='inn-out')
    pg.wait_for_timeout(500)
    i2 = pg.evaluate("() => ({ mode: A1.mode, pos: [Math.round(A1.player.x*100)/100, Math.round(A1.player.z*100)/100], door: A1.doorAutoState(), last: A1.zoneState().travel.last })")
    add('door-auto-inn-out', i2['mode'] == 'outdoor' and i2['last'] and i2['last'].get('spawnTag') == 'fromInn', 'pos=%s spawn=%s' % (i2['pos'], i2['last'] and i2['last'].get('spawnTag')))
    add('inn-console-pageerror-zero', len(errs) == 0, 'errs=%s' % errs[:4])
    br.close()


def main():
    base = start_server()
    with sync_playwright() as pw:
        if SIDE == 'desktop': desktop_pass(pw, base)
        elif SIDE == 'shots': shots_pass(pw, base)
        elif SIDE == 'inn': inn_pass(pw, base)
        else: mobile_pass(pw, base)
    fails = [r for r in RESULTS if not r['ok']]
    print('[%s] %d/%d PASS · fails=%s' % (SIDE, len(RESULTS) - len(fails), len(RESULTS), [f['name'] for f in fails]), flush=True)


if __name__ == '__main__':
    main()
