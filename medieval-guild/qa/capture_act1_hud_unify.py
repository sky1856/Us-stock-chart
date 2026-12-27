#!/usr/bin/env python3
"""1막 HUD 최종 통일 검수 캡처 — #68 · #69 · #70 · #71 · #72 + 상단 실사 메달리온 4종 (2026-12-28).

  python3 qa/capture_act1_hud_unify.py                 (medieval-guild 폴더에서 — 데스크톱 + 모바일)
  UP_SIDE=desktop python3 qa/capture_act1_hud_unify.py  (한쪽만 — 프로브 병합)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · #68 12시 필살기 《등불》 각인 앤틱 골드 4방향 다이아몬드 프레임 + 충전 단계(0%→62%→100% 후광)
  · #69 AUTO 앤틱 브론즈 메달리온(회피/스킬보다 15~20% 아담 · OFF 브론즈 / ON 금빛 회전 화살표 링)
  · #70 안전 구역(오두막 실내·마을 등) 전투 버튼 자동 숨김 / 동쪽 사냥터 복귀
  · #71 반투명 둥근 네모 미니맵(얇은 경계선 · N/E/S/W 0 · 반투명 픽셀) + 터치 시 전체 지도(v4)
  · #72 원형 앤틱 골드 초상화 메달(+15~20% 확대 · 얼굴 확대 크롭) + 하단 Lv.1 배지 + 루비/사파이어 바
  · 상단 실사 3D 메달리온 4종(assets/icons/hud/hud-*.png 256×256 RGBA) — 3번째 책 = 스킬 패널

산출(→ /workspace/downloads):
  act1-hud-unify-desktop-safe.png / -combat.png / -map.png / -skills.png
  act1-hud-unify-mobile-safe.png / -combat.png / -autoff.png
  act1-hud-unify-menu-icons-crop.png   상단 4 메달리온 확대 크롭(2× 실측)
  /workspace/work/act1_hud_unify_probe.json
"""
import argparse, functools, http.server, json, os, re, socketserver, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DOWNLOADS = os.environ.get('UP_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('UP_PROBE', '/workspace/work/act1_hud_unify_probe.json')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'

RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:380], flush=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def static_scan():
    from PIL import Image
    import numpy as np
    ok_all = True; info = {}
    for n in ('hud-bag', 'hud-helm', 'hud-codex', 'hud-menu'):
        p = os.path.join(MG, 'assets', 'icons', 'hud', n + '.png')
        if not os.path.exists(p):
            ok_all = False; info[n] = 'missing'; continue
        im = Image.open(p).convert('RGBA'); a = np.asarray(im)
        corner = int(a[2, 2, 3]); edge = int(a[128, 2, 3]); center = int(a[128, 128, 3])
        info[n] = {'size': im.size, 'cornerA': corner, 'edgeA': edge, 'centerA': center, 'rgbCenter': [int(x) for x in a[128, 128, :3]]}
        if im.size != (256, 256) or corner > 2 or center < 250 or edge < 200:
            ok_all = False
    add('static-hud-menu-png-4x-256-rgba-circular', ok_all, json.dumps(info, ensure_ascii=False)[:500])

    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    add('static-cache-busters', all(s in html for s in ['act1_hud_v3.css?v=5', 'act1_hud_v3.js?v=8', 'act1_combat.js?v=17']),
        'css v5 · hud js v8 · combat v17')
    hud = open(os.path.join(MG, 'src', 'act1', 'act1_hud_v3.js'), encoding='utf-8').read()
    add('static-hud-menu-png-wired', all(s in hud for s in ['hud-bag.png', 'hud-helm.png', 'hud-codex.png', 'hud-menu.png', "id=\"a1MenuQuests\" data-hv3=\"skills\"", 'aria-label="스킬"', 'title="스킬"']),
        '상단 4번 PNG 연결 + 3번째 책 = 스킬(data-hv3=skills · aria/title=스킬)')
    add('static-old-menu-svg-gone', 'MENU_ICONS' not in hud and 'hv3-gold-metal' in hud, '구 SVG 메뉴 글리프(MENU_ICONS) 제거')
    add('static-map-asset-exists', os.path.exists(os.path.join(MG, 'assets', 'act1-world-map-v4.png')), 'assets/act1-world-map-v4.png')
    combat = open(os.path.join(MG, 'src', 'act1', 'act1_combat.js'), encoding='utf-8').read()
    add('static-combat-combatmode-wired', 'syncCombatChrome' in combat and 'A1.combatUiWant' in combat and 'setCombatMode' in combat, '전투 구역 판정 → HUD setCombatMode')


def on_console(errs, m):
    if m.type != 'error': return
    if "GLTFLoader: Couldn't load texture blob" in m.text: return
    errs.append('console:' + m.text[:240])


def boot(pg, base, tag=''):
    t0 = time.time()
    def mark(s): print('[%s +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    # 헤드리스 SwiftShader 부하 절감 — 3D 배경만 낮은 해상도(v3dscale)로 렌더( HUD 는 DOM 이라 선명 그대로 )
    pg.goto(base + URL_PATH + '?class=warrior&gender=m&name=%s&a1time=day&v3dscale=0.35' % quote('아셀'), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=300)
    mark('booted')
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    mark('hero ready')
    # 침대 기상 컷 — 열리면 즉시 건너뛰고, 이미 자유 상태면 그대로 통과 (헤드리스 부하로 타이밍이 흔들려도 안전)
    t_w = time.time()
    while time.time() - t_w < 150:
        try:
            stw = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake || {}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch (e) {} } return { active: !!w.active, done: !!w.done, phase: o.phase }; } catch (e) { return { err: String(e && e.message || e) }; } }")
        except Exception as e:
            print('[%s] wake poll err: %s' % (tag, str(e)[:80]), flush=True); break
        if stw.get('err') or stw.get('done') or stw.get('phase') == 'free':
            break
        pg.wait_for_timeout(500)
    mark('wake done')
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => !!window.A1Hud && window.A1Hud.getMetrics && !!window.A1Hud.getMetrics()", timeout=30000, polling=200)
    mark('hud ready')


SNAP_JS = r"""() => {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l:+b.left.toFixed(1), t:+b.top.toFixed(1), r:+b.right.toFixed(1), b:+b.bottom.toFixed(1), w:+b.width.toFixed(1), h:+b.height.toFixed(1), cx:+((b.left+b.right)/2).toFixed(1), cy:+((b.top+b.bottom)/2).toFixed(1) }; };
  const q = (id) => document.getElementById(id);
  const cs = (id) => { const e = q(id); if (!e) return null; const c = getComputedStyle(e); return { op: +parseFloat(c.opacity).toFixed(2), vis: c.visibility, pe: c.pointerEvents, w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) }; };
  const root = q('a1HudV3'); const hud = window.A1Hud;
  const m = hud.getMetrics();
  const lv = q('a1Emblem'); const lvR = R(lv); const lvCs = getComputedStyle(lv);
  const badge = q('a1LvBadge'); const bR = R(badge); const bCs = getComputedStyle(badge);
  const por = q('a1PortraitImg'); const pCs = getComputedStyle(por);
  const mm = q('a1Minimap'); const mmR = R(mm); const mmCs = getComputedStyle(mm);
  let mmAlpha = null; try { mmAlpha = mm.querySelector('canvas').getContext('2d').getImageData(6, 6, 1, 1).data[3]; } catch (e) {}
  const menu = ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].map(id => { const e = q(id); const img = e ? e.querySelector('img.hv3-mbtn__img') : null; const y = img ? R(img) : null; const c = e ? getComputedStyle(e) : null;
    return { id, aria: e ? e.getAttribute('aria-label') : null, title: e ? e.getAttribute('title') : null, data: e ? e.getAttribute('data-hv3') : null, rect: R(e),
      bw: c ? c.borderTopWidth : null, bg: c ? c.backgroundColor : null, radius: c ? c.borderTopLeftRadius : null,
      img: img ? { src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0, nw: img.naturalWidth, nh: img.naturalHeight, w: +y.w.toFixed(1), h: +y.h.toFixed(1) } : null }; });
  const ult = q('hv3-tSkill3'); const uFrame = ult ? ult.querySelector('svg.hv3-ultframe') : null; const uAura = ult ? ult.querySelector('.hv3-ult-aura') : null;
  const aut = q('hv3AutoHunt'); const aAr = aut ? aut.querySelector('.hv3-autohunt__arrows') : null;
  const lay = window.A1 && window.A1.checkLayout ? window.A1.checkLayout() : null;
  const st = window.A1 && window.A1.debugState ? window.A1.debugState() : null;
  return {
    vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
    mode: st ? st.mode : null, zoneName: st ? st.zoneName : null,
    dataCombat: root ? root.getAttribute('data-combat') : null,
    combatWant: window.A1 && window.A1.combatUiWant ? window.A1.combatUiWant() : null,
    lv: { rect: lvR, radius: lvCs.borderTopLeftRadius, d: m.lvD, badge: { text: badge.textContent, rect: bR, radius: bCs.borderTopLeftRadius, border: bCs.borderTopWidth }, portrait: { src: por.getAttribute('src'), transform: pCs.transform, radius: pCs.borderTopLeftRadius } },
    minimap: { rect: mmR, tag: mm.tagName, radiusPx: parseFloat(mmCs.borderTopLeftRadius), borderW: parseFloat(mmCs.borderTopWidth), pointer: mmCs.pointerEvents, alpha: mmAlpha, cmpCount: document.querySelectorAll('.hv3-mini-cmp').length, label: !!document.querySelector('.hv3-mini-label') },
    menu,
    ult: ult ? { cls: ult.className, thr: ult.querySelector('.hv3-cbtn__thr--ult').getAttribute('data-val'), ult: ult.style.getPropertyValue('--ult'), frameExists: !!uFrame, framePts: uFrame ? uFrame.querySelectorAll('g.hv3-ultframe__pts path').length : 0,
      auraOp: uAura ? +parseFloat(getComputedStyle(uAura).opacity).toFixed(2) : null, frameOp: uFrame ? +parseFloat(getComputedStyle(uFrame).opacity).toFixed(2) : null } : null,
    auto: aut ? { cls: aut.className, w: Math.round(aut.getBoundingClientRect().width), arrowOp: aAr ? +parseFloat(getComputedStyle(aAr).opacity).toFixed(2) : null, arrowAnim: aAr ? getComputedStyle(aAr).animationName : null, border: getComputedStyle(aut).borderTopColor } : null,
    dodgeW: Math.round(q('tDodge').getBoundingClientRect().width),
    vis: { atk: cs('tAtk'), sk1: cs('hv3-tSkill1'), sk2: cs('hv3-tSkill2'), heavy: cs('tHeavy'), ult: cs('hv3-tSkill3'), dodge: cs('tDodge'), auto: cs('hv3AutoHunt'), ring: cs('hv3ClusterRing'), act: cs('tAct'), pot: cs('pBtnHp'), slot: cs('hv3-q0') },
    act: (() => { const e = q('tAct'); if (!e) return null; const c = getComputedStyle(e); const b = e.getBoundingClientRect(); const lab = q('hv3ActLabel');
      return { hidden: e.classList.contains('is-hidden'), op: +parseFloat(c.opacity).toFixed(2), vis: c.visibility, pe: c.pointerEvents, w: +b.width.toFixed(1), h: +b.height.toFixed(1), cx: +((b.left + b.right) / 2).toFixed(1), cy: +((b.top + b.bottom) / 2).toFixed(1),
        label: lab ? lab.textContent : null, labelDisp: lab ? getComputedStyle(lab).display : null, placement: e.getAttribute('data-placement'), aria: e.getAttribute('aria-label'), z: c.zIndex }; })(),
    atkC: (() => { const b = q('tAtk').getBoundingClientRect(); return { cx: +((b.left + b.right) / 2).toFixed(1), cy: +((b.top + b.bottom) / 2).toFixed(1) }; })(),
    mAtk: m.atk, mSkill: m.skill,
    overlaps: lay ? lay.overlaps : null, oov: lay ? lay.outOfViewport : null
  };
}"""


def shot(pg, name, timeout=180000):
    p = os.path.join(DOWNLOADS, name)
    pg.screenshot(path=p, timeout=timeout)
    return p


def run_side(pw, base, mobile, fails, out):
    tag = 'mobile' if mobile else 'desktop'
    d = {}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=int(os.environ.get('UP_DPR', '1')), user_agent=MOBILE_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda mm: on_console(errs, mm))
    boot(pg, base, tag)
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(400)
    pg.evaluate("() => { try { window.A1.forceZoneRender(); } catch (e) {} }")
    pg.wait_for_timeout(600)

    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (tag, msg))
    _t0 = time.time()
    def stage(s):
        print('[%s +%.1fs] %s' % (tag, time.time() - _t0, s), flush=True)

    phase = os.environ.get('UP_PHASE', 'all').strip() or 'all'
    if phase in ('all', 'safe'):
        run_safe_phase(pg, tag, mobile, d, chk, stage, fails)
    if phase in ('all', 'east'):
        run_east_phase(pg, tag, mobile, d, chk, stage, fails, out)

    d['errors'] = errs[:8]
    if errs: fails.append('[%s] 콘솔/페이지 오류 %s' % (tag, errs[:4]))
    out[tag] = d
    ctx.close(); br.close()


def run_safe_phase(pg, tag, mobile, d, chk, stage, fails):
    # ── A. 안전 구역 (오두막 실내) — 전투 버튼 자동 숨김(#70) ──
    pg.wait_for_function("() => document.getElementById('a1HudV3').getAttribute('data-combat') === 'safe'", timeout=15000, polling=150)
    stage('A safe snap')
    safe = pg.evaluate(SNAP_JS)
    d['safe'] = safe
    stage('A safe shot')
    safe_shot = shot(pg, 'act1-hud-unify-%s-safe.png' % tag)
    d['safeShot'] = safe_shot
    chk(safe['mode'] == 'indoor' and safe['dataCombat'] == 'safe' and safe['combatWant'] is False, '#70 안전 구역(오두막) 상태 mode=%s data=%s want=%s' % (safe['mode'], safe['dataCombat'], safe['combatWant']))
    for k in ('atk', 'sk1', 'sk2', 'heavy', 'ult', 'dodge', 'auto'):
        chk(safe['vis'][k] and safe['vis'][k]['op'] <= 0.02 and safe['vis'][k]['pe'] == 'none', '#70 안전 구역인데 %s 가 보임/터치됨 %s' % (k, safe['vis'][k]))
    chk(safe['act'] and safe['act']['hidden'] and safe['act']['op'] <= 0.02 and safe['act']['vis'] == 'hidden', '#70 안전 구역에서 대상 없을 때 상호작용 메달이 숨겨있지 않음 %s' % (safe['act'],))
    chk(safe['vis']['pot']['op'] >= 0.99 and safe['vis']['slot']['op'] >= 0.99, '#70 안전 구역에서 물약/퀵슬롯이 숨음 %s %s' % (safe['vis']['pot'], safe['vis']['slot']))
    # 안전 구역 — 문 앞에 다가가면 그 자리(우하단)에 상황별 원형 메달 1개 [열기]가 부드럽게 나타난다
    stage('A1 labels eval')
    labmap = pg.evaluate("""() => { const f = window.A1.interactShortLabel; return { npc: f('npc:blacksmith'), chest: f('chest'), innDoor: f('innDoor'), exit: f('exit'), goddess: f('goddess'), portal: f('portal'), chief: f('chief') }; }""")
    d['interactLabels'] = labmap
    chk(labmap == {'npc': '대화', 'chest': '열기', 'innDoor': '들어가기', 'exit': '나가기', 'goddess': '가호', 'portal': '이동', 'chief': '대화'}, '#70 상황별 라벨 매핑 %s' % (labmap,))
    stage('A2 move to door')
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.30; p.z = 1.45; }")
    stage('A2 moved — wait tAct visible')
    try:
        pg.wait_for_function("() => !document.getElementById('tAct').classList.contains('is-hidden')", timeout=20000, polling=200)
    except Exception as e:
        fails.append('[%s] #70 문 앞 상호작용 메달 대기 실패 %s' % (tag, str(e)[:80]))
    stage('A2 waited — snap')
    pg.wait_for_timeout(800)
    si = pg.evaluate(SNAP_JS)
    stage('A2 snap done — shot')
    d['safeInteract'] = si
    d['safeInteractShot'] = shot(pg, 'act1-hud-unify-%s-safe-interact.png' % tag)
    chk(si['act'] and not si['act']['hidden'] and si['act']['op'] >= 0.99 and si['act']['vis'] == 'visible', '#70 문 앞에서 상호작용 메달이 나타나지 않음 %s' % (si['act'],))
    chk(si['act']['label'] == '열기' and si['act']['labelDisp'] == 'block' and '열기' in (si['act']['aria'] or ''), '#70 문 앞 메달 라벨 [열기] %r / disp %s / aria %r' % (si['act']['label'], si['act']['labelDisp'], si['act']['aria']))
    chk(si['act']['placement'] == 'safe-context' and abs(si['act']['w'] - si['mAtk']) <= 1.0 and abs(si['act']['h'] - si['mAtk']) <= 1.0, '#70 안전 구역 메달 자리/크기 %s (mAtk %s)' % (si['act'], si['mAtk']))
    chk(abs(si['act']['cx'] - si['atkC']['cx']) <= 1.0 and abs(si['act']['cy'] - si['atkC']['cy']) <= 1.0, '#70 안전 구역 메달 중심 %.1f,%.1f ≠ 공격 자리 %.1f,%.1f' % (si['act']['cx'], si['act']['cy'], si['atkC']['cx'], si['atkC']['cy']))
    # 안전 구역 — 대상에서 멀어지면 메달이 다시 사라진다
    stage('A3 back to spawn')
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.25; p.z = 1.55; }")
    try:
        pg.wait_for_function("() => document.getElementById('tAct').classList.contains('is-hidden')", timeout=20000, polling=200)
        pg.wait_for_timeout(700)
        back = pg.evaluate("() => { const e = document.getElementById('tAct'); return { hidden: e.classList.contains('is-hidden'), op: +parseFloat(getComputedStyle(e).opacity).toFixed(2), pe: getComputedStyle(e).pointerEvents }; }")
        d['safeBack'] = back
        chk(back['hidden'] and back['op'] <= 0.05 and back['pe'] == 'none', '#70 안전 구역 대상 이탈 후 메달이 다시 숨지 않음 %s' % (back,))
    except Exception as e:
        fails.append('[%s] #70 문 앞 이탈 후 메달 숨김 대기 실패 %s' % (tag, str(e)[:80]))

    # ── B. 미니맵 터치 → 전체 지도(#71) ──
    stage('B map open')
    pg.evaluate("() => document.getElementById('a1Minimap').click()")
    pg.wait_for_timeout(500)
    mp = pg.evaluate("""() => { const m = document.getElementById('hv3MapModal'); const img = document.getElementById('hv3MapImg'); const pin = document.getElementById('hv3MapPin');
      const sr = img.getBoundingClientRect(), pr = pin.getBoundingClientRect();
      return { open: m.classList.contains('is-open'), imgOk: img.complete && img.naturalWidth > 0, iw: img.naturalWidth, ih: img.naturalHeight, loc: document.getElementById('hv3MapLoc').textContent,
        stage: [Math.round(sr.left), Math.round(sr.top), Math.round(sr.right), Math.round(sr.bottom)], pinInside: pr.left >= sr.left && pr.right <= sr.right && pr.top >= sr.top && pr.bottom <= sr.bottom }; }""")
    d['map'] = mp
    if not mobile:
        d['mapShot'] = shot(pg, 'act1-hud-unify-desktop-map.png')
    pg.evaluate("() => document.getElementById('hv3MapClose').click()")
    pg.wait_for_timeout(300)
    chk(mp['open'] and mp['imgOk'] and mp['iw'] == 1344 and mp['ih'] == 756, '#71 미니맵 터치 → 전체 지도(v4 1344×756) 열기 실패 %s' % (mp,))
    chk(mp['pinInside'] and '오두막' in (mp['loc'] or ''), '#71 전체 지도 현재 위치 핀/라벨 %s' % (mp,))
    chk(pg.evaluate("() => !document.getElementById('hv3MapModal').classList.contains('is-open')"), '#71 전체 지도 닫기 실패')

    # ── C. 상단 3번째 책 메달리온 = 스킬 패널 ──
    stage('C skills open')
    pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
    stage('C clicked')
    pg.wait_for_timeout(450)
    stage('C waited')
    sp = pg.evaluate("""() => { const p = document.getElementById('hv3SkillPanel'); const b = document.getElementById('a1MenuQuests');
      const fr = p.querySelector('.hv3-skillpanel__frame').getBoundingClientRect();
      return { open: p.classList.contains('is-open'), aria: b.getAttribute('aria-label'), title: b.getAttribute('title'), data: b.getAttribute('data-hv3'),
        cls: document.getElementById('hv3SkillClass').textContent, rows: p.querySelectorAll('.hv3-skillpanel__row').length,
        names: Array.from(p.querySelectorAll('.hv3-skillpanel__row b')).map(e => e.textContent), future: p.querySelector('.hv3-skillpanel__future').textContent,
        imgsOk: Array.from(p.querySelectorAll('.hv3-skillpanel__row img')).every(i => i.complete && i.naturalWidth > 0) && p.querySelectorAll('.hv3-skillpanel__row img').length >= 6,
        inView: fr.left >= 0 && fr.top >= 0 && fr.right <= innerWidth && fr.bottom <= innerHeight }; }""")
    stage('C snapped')
    d['skills'] = sp
    if not mobile:
        stage('C shot')
        d['skillsShot'] = shot(pg, 'act1-hud-unify-desktop-skills.png')
        stage('C shot done')
    pg.evaluate("() => document.getElementById('hv3SkillClose').click()")
    stage('C closed')
    pg.wait_for_timeout(250)
    chk(sp['open'] and sp['aria'] == '스킬' and sp['title'] == '스킬' and sp['data'] == 'skills', '책 메달리온 = 스킬 버튼/패널 실패 %s' % ({k: sp[k] for k in ('open', 'aria', 'title', 'data')},))
    # #73 (2026-12-28) — 스킬 패널이 스킬 선택창(직업 스킬 격자 + 65종 잠긴 미리보기)으로 확장: 카드 6종 이상 · 이름·아이콘·65종 안내 유지
    chk(sp['cls'] == '전사' and sp['rows'] >= 6 and sp['imgsOk'], '스킬 패널 직업/행/아이콘 %s %s %s' % (sp['cls'], sp['rows'], sp['imgsOk']))
    chk(all(n in sp['names'] for n in ('회전 베기', '돌진 강타', '등불 각성기', '기본 공격', '강공격', '회피 구르기')), '스킬 패널 직업 스킬 이름 %s' % (sp['names'][:10],))
    chk('65종' in (sp['future'] or '') and '스킬책' in (sp['future'] or ''), '스킬 패널 65종/스킬책 안내 누락')
    chk(sp['inView'], '스킬 패널이 화면 밖')


def run_east_phase(pg, tag, mobile, d, chk, stage, fails, out):
    # ── D. 전투 구역(동쪽 사냥터) 복귀 (#70 · #68 · #69 · #71 · #72) ──
    stage('D travel east')
    # #49 사전 컴파일(던전 3종)이 SwiftShader 메인 스레드를 오래 붙잡으므로 캡처 동안만 일시정지
    pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} }")
    pg.evaluate("() => { window.A1.zoneTravel('east_field', 'fromVillage', { via: 'qa' }); }")
    pg.wait_for_function("() => window.A1.debugState().mode === 'east' && !window.__A1EXT.travel.busy", timeout=180000, polling=400)
    stage('D entered east — move to meadow')
    pg.evaluate("() => { const p = window.A1.player; p.x = 20.0; p.z = 1.4; }")   # 초원 사냥터 (안전선 x>=5, 야영지 밖)
    stage('D moved — waiting data-combat')
    try:
        pg.wait_for_function("() => document.getElementById('a1HudV3').getAttribute('data-combat') === 'combat'", timeout=170000, polling=400)
    except Exception as e:
        dg = pg.evaluate("() => ({ dbg: window.A1.debugState().mode, want: window.A1.combatUiWant ? window.A1.combatUiWant() : null, dc: document.getElementById('a1HudV3').getAttribute('data-combat'), px: window.A1.player.x, pz: window.A1.player.z, travel: window.__A1EXT && window.__A1EXT.travel ? { busy: window.__A1EXT.travel.busy, settled: window.__A1EXT.travel.settled } : null })")
        print('[%s] data-combat timeout diag: %s' % (tag, dg), flush=True)
        raise
    stage('D data-combat reached')
    stage('D combat mode reached')
    pg.evaluate("""() => { const A = window.A1; A.S.unlocked.attack = true; A.S.unlocked.skillBook = true; A.S.unlocked.ult = true; if (A.qaSetUltGauge) A.qaSetUltGauge(100); A.updateHud(); }""")
    pg.evaluate("() => { try { window.A1.setAutoHunt(true); } catch (e) {} }")
    stage('D autohunt on — wait')
    pg.wait_for_timeout(1400)
    stage('D combat snap')
    cmb = pg.evaluate(SNAP_JS)
    d['combat'] = cmb
    stage('D combat shot')
    d['combatShot'] = shot(pg, 'act1-hud-unify-%s-combat.png' % tag, timeout=int(os.environ.get('UP_SHOT_TIMEOUT', '180000')))
    stage('D combat shot done')
    chk(cmb['mode'] == 'east' and cmb['dataCombat'] == 'combat' and cmb['combatWant'] is True, '#70 동쪽 사냥터 복귀 실패 mode=%s data=%s want=%s' % (cmb['mode'], cmb['dataCombat'], cmb['combatWant']))
    for k in ('atk', 'sk1', 'sk2', 'heavy', 'ult', 'dodge', 'auto'):
        chk(cmb['vis'][k] and cmb['vis'][k]['op'] >= 0.99 and cmb['vis'][k]['vis'] == 'visible', '#70 전투 구역 복귀 후 %s 미표시 %s' % (k, cmb['vis'][k]))
    chk(cmb['ult'] and 'is-ult-ready' in cmb['ult']['cls'] and cmb['ult']['thr'] == '100%' and cmb['ult']['ult'] == '1.000', '#68 등불 100%% 준비 상태 %s' % (cmb['ult'],))
    chk(cmb['ult'] and cmb['ult']['frameExists'] and cmb['ult']['framePts'] == 4 and cmb['ult']['frameOp'] >= 0.99 and cmb['ult']['auraOp'] >= 0.70, '#68 등불 전용 프레임/후광 %s' % (cmb['ult'],))
    chk(cmb['auto'] and 'is-on' in cmb['auto']['cls'] and cmb['auto']['arrowOp'] >= 0.9 and 'hv3AutoRingSpin' in (cmb['auto']['arrowAnim'] or ''), '#69 AUTO ON 금빛 회전 화살표 링 %s' % (cmb['auto'],))
    ratio = cmb['auto']['w'] / float(cmb['dodgeW'])
    chk(0.78 <= ratio <= 0.88, '#69 AUTO 크기 비 %.3f (15~20%% 아담 기대)' % ratio)
    chk(cmb['menu'][0]['img'] and cmb['menu'][0]['img']['ok'] and cmb['menu'][0]['img']['nw'] == 256 and cmb['menu'][0]['bw'] == '0px' and cmb['menu'][0]['radius'] == '50%',
        '상단 메달리온 PNG/무중복 테두리 %s' % (cmb['menu'][0],))
    chk(all(x['img'] and x['img']['ok'] and x['img']['nw'] == 256 and x['img']['nh'] == 256 for x in cmb['menu']), '상단 메달리온 4종 PNG 256 로드 %s' % ([x['img'] for x in cmb['menu']],))
    chk(cmb['minimap']['tag'] == 'BUTTON' and cmb['minimap']['cmpCount'] == 0 and cmb['minimap']['borderW'] <= 1.05 and 40 <= (cmb['minimap']['alpha'] or 0) <= 190,
        '#71 미니맵 둥근 네모/얇은 선/반투명 %s' % (cmb['minimap'],))
    chk(cmb['lv']['radius'] == '50%' and cmb['lv']['d'] >= (62 if not mobile else 46) and cmb['lv']['portrait']['src'] and 'act1-hero-warrior-m' in cmb['lv']['portrait']['src'] and cmb['lv']['portrait']['transform'] not in (None, 'none'),
        '#72 원형 초상화 메달(%spx)/확대 크롭 %s' % (cmb['lv']['d'], cmb['lv']['portrait']))
    chk(cmb['lv']['badge']['text'] == 'Lv.1' and cmb['lv']['badge']['rect']['b'] <= cmb['minimap']['rect']['t'], '#72 Lv.1 배지·미니맵 간격 badge.b %.1f / mm.t %.1f' % (cmb['lv']['badge']['rect']['b'], cmb['minimap']['rect']['t']))
    chk(not (cmb['overlaps'] or []), 'HUD 겹침 %s' % (cmb['overlaps'],))
    chk(not (cmb['oov'] or []), 'HUD 화면이탈 %s' % (cmb['oov'],))

    # ── E. AUTO OFF 대조 컷 (모바일) ──
    stage('E auto off')
    pg.evaluate("() => { try { window.A1.setAutoHunt(false); } catch (e) {} }")
    pg.wait_for_timeout(650)
    if mobile:
        d['autoOffShot'] = shot(pg, 'act1-hud-unify-mobile-autoff.png')
    off = pg.evaluate("() => { const a = document.getElementById('hv3AutoHunt'); const ar = a.querySelector('.hv3-autohunt__arrows'); return { cls: a.className, arrowOp: +parseFloat(getComputedStyle(ar).opacity).toFixed(2), border: getComputedStyle(a).borderTopColor }; }")
    d['autoOff'] = off
    chk('is-on' not in off['cls'] and off['arrowOp'] <= 0.05, '#69 AUTO OFF 차분한 브론즈 상태 %s' % (off,))

    # ── F. 사냥터 안전선(x<5) 진입 → 다시 숨김 (동적 전환) ──
    stage('F dynamic safe')
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.2; p.z = 1.4; }")
    try:
        pg.wait_for_function("() => document.getElementById('a1HudV3').getAttribute('data-combat') === 'safe'", timeout=15000, polling=150)
        d['eastSafeDynamic'] = True
    except Exception:
        d['eastSafeDynamic'] = False
    chk(d['eastSafeDynamic'] is True, '#70 사냥터 안전선(x<5) 진입 시 전투 버튼 다시 숨김 실패')

    # ── G. 상단 메달리온 4종 확대 크롭 (2× 실측용 — 모바일은 UP_DPR=2 일 때만) ──
    if mobile and int(os.environ.get('UP_DPR', '1')) >= 2:
        try:
            from PIL import Image
            im = Image.open(d['combatShot']); sc = im.width / 844.0
            m0 = cmb['menu'][0]['rect']; m3 = cmb['menu'][3]['rect']
            x0 = max(0, int((m0['l'] - 10) * sc)); y0 = max(0, int((m0['t'] - 10) * sc))
            x1 = min(im.width, int((m3['r'] + 10) * sc)); y1 = min(im.height, int((m0['b'] + 10) * sc))
            cr = im.crop((x0, y0, x1, y1)); cr = cr.resize((int(cr.width * 1.6), int(cr.height * 1.6)), Image.LANCZOS)
            cp = os.path.join(DOWNLOADS, 'act1-hud-unify-menu-icons-crop.png'); cr.save(cp); d['menuCrop'] = cp
        except Exception as e:
            fails.append('[%s] menu crop: %s' % (tag, e))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=REPO)
    args = ap.parse_args()
    static_scan()
    srv, port = start_server(args.root)
    base = 'http://127.0.0.1:%d' % port
    fails = []; out = {}
    side = os.environ.get('UP_SIDE', '').strip()
    prev = {}
    if side and os.path.exists(PROBE_JSON):
        try: prev = json.load(open(PROBE_JSON, encoding='utf-8'))
        except Exception: prev = {}
    t0 = time.time()
    with sync_playwright() as pw:
        if side in ('', 'desktop'):
            run_side(pw, base, False, fails, out)
        if side in ('', 'mobile'):
            run_side(pw, base, True, fails, out)
    srv.shutdown()
    if side or os.environ.get('UP_PHASE', '').strip():
        merged = dict(prev)
        for k, v in out.items():
            if isinstance(v, dict) and isinstance(merged.get(k), dict):
                mm2 = dict(merged[k]); mm2.update(v); merged[k] = mm2
            else:
                merged[k] = v
        outdated = []
        sides = [side] if side else (['desktop', 'mobile'] if os.environ.get('UP_PHASE', '').strip() in ('safe', 'east') else [])
        for f in prev.get('fails', []):
            # 이번에 다시 돈 (side, phase) 의 이전 실패는 버린다
            keep = True
            for sd in sides:
                if ('[%s]' % sd) in f:
                    if os.environ.get('UP_PHASE', '').strip() == 'safe' and ('#70' in f or '#68' in f or '#69' in f or '#72' in f or '#71' in f or '오류' in f):
                        keep = False
                    elif os.environ.get('UP_PHASE', '').strip() == 'east' and ('#70' in f or 'AUTO' in f or '메달리온' in f or '#71' in f or '#72' in f or '오류' in f):
                        keep = False
            if keep: outdated.append(f)
        fails = outdated + fails
        out = merged
    out['fails'] = fails; out['pass'] = (len(fails) == 0); out['elapsed'] = round(time.time() - t0, 1)
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('elapsed %.1fs' % (time.time() - t0))
    if fails:
        print('❌ HUD UNIFY FAIL %d건' % len(fails))
        for x in fails: print('  -', x)
        raise SystemExit(1)
    print('✅ HUD UNIFY PASS — #68~#72 + 상단 메달리온 4종')
    print('   probe:', PROBE_JSON)


if __name__ == '__main__':
    main()
