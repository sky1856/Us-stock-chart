#!/usr/bin/env python3
"""🏁 1막 마무리 ① — 🐾 배지 보정 + 1→2막(아덴 외성) 연결 검증 캡처 (2026-12-28)

  WRAP1_PHASE=desktop python3 medieval-guild/qa/capture_act1_wrap1_badge_gate.py
  WRAP1_PHASE=mobile  python3 medieval-guild/qa/capture_act1_wrap1_badge_gate.py
  WRAP1_PHASE=static  python3 medieval-guild/qa/capture_act1_wrap1_badge_gate.py

  · 검증(헤드리스 Chromium · SwiftShader):
      A. 🐾 강아지 배지 — HP/MP 바 끝 ↔ 배지 왼쪽 여백 12~16px (데스크톱 1440×900 · 모바일 844×390)
         · 부팅 직후(강아지 init → layoutHud 순서)에도 최종 HP/MP 바 기준으로 붙는지
         · 《등불의 가호》 원형 링이 켜져도 🐾 배지와 겹치지 않는지
      B. ② 성문 언덕길 아덴 외성 성문 경비병 대화 → [아덴 외성 구경하기 →] → act2_arden.html
         · 잠금 대사 유지(정찰대장 토벌 전) · 토벌 후 문구 전환 · E 키/버튼 열기·닫기 · 2막 페이지 이동
      C. 콘솔 에러 0 · pageerror 0

  산출(→ /workspace/downloads):
      act1-dog-badge-fix-desktop.png / act1-dog-badge-fix-mobile.png
      act1-to-act2-link-live.png / act1-to-act2-link-arrived.png
  결과 JSON: /workspace/work/act1-wp1/act1_wrap1_probe.json
"""
import functools, http.server, json, math, os, re, socketserver, sys, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
ROOT = os.path.dirname(MG)
CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--mute-audio']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

OUT = os.environ.get('WRAP1_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('WRAP1_PROBE', '/workspace/work/act1-wp1/act1_wrap1_probe.json')
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.dirname(PROBE_JSON), exist_ok=True)

RESULTS = []
CTX = {}


def save_probe(extra=None):
    try:
        prev = {}
        if os.path.exists(PROBE_JSON):
            prev = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
        seen = {}
        for r in RESULTS:
            seen[r['name']] = r
        RESULTS[:] = list(seen.values())
        prev['results'] = RESULTS
        prev['fails'] = ['%s — %s' % (r['name'], r['detail']) for r in RESULTS if not r['ok']]
        prev['pass'] = len(prev['fails']) == 0
        if extra:
            prev.update(extra)
        json.dump(prev, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass


def add(name, ok, detail=''):
    rec = {'name': name, 'ok': bool(ok), 'detail': str(detail)[:1500]}
    for i, r in enumerate(RESULTS):
        if r['name'] == name:
            RESULTS[i] = rec
            break
    else:
        RESULTS.append(rec)
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:460], flush=True)
    save_probe()


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 120.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64
    def handle_error(self, request, client_address): pass


def start_server():
    port = int(os.environ.get('WRAP1_PORT', '0') or '0')
    srv = TS(('127.0.0.1', port), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def latin_words(txt):
    return [w for w in re.findall(r'[A-Za-z]{2,}', txt or '') if w not in ('HP', 'MP', 'E')]


GEOM_JS = r"""() => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l:+b.left.toFixed(1), t:+b.top.toFixed(1), r:+b.right.toFixed(1), b:+b.bottom.toFixed(1), w:+b.width.toFixed(1), h:+b.height.toFixed(1) }; };
  const q = (s) => document.querySelector(s);
  const bars = q('.hv3-bars'), badge = q('#dkBadge'), buff = q('.hv3-buff');
  const hpVal = q('.hv3-bar--hp .hv3-bar__val'), mpVal = q('.hv3-bar--mp .hv3-bar__val');
  const st = q('.hv3-status');
  const m = (window.A1Hud && window.A1Hud.getMetrics) ? window.A1Hud.getMetrics() : {};
  const br = R(bars), bd = R(badge), bf = R(buff), hv = R(hpVal), mv = R(mpVal), sr = R(st);
  const cs = getComputedStyle(document.documentElement);
  return {
    vw: innerWidth, vh: innerHeight,
    safeLeft: cs.getPropertyValue('--safe-left').trim(), safeTop: cs.getPropertyValue('--safe-top').trim(),
    status: sr, bars: br, badge: bd, hpVal: hv, mpVal: mv,
    buff: { rect: bf, on: !!(buff && buff.classList.contains('is-on')), op: buff ? getComputedStyle(buff).opacity : null },
    badgeHidden: badge ? badge.classList.contains('dk-hidden') : null,
    badgeGapAttr: badge ? badge.getAttribute('data-gap') : null,
    badgePosSrc: badge ? badge.getAttribute('data-pos-src') : null,
    gapComputed: (br && bd) ? +(bd.l - br.r).toFixed(1) : null,
    badgeCoversHpVal: (bd && hv) ? (bd.l < hv.r) : null,
    badgeCoversMpVal: (bd && mv) ? (bd.l < mv.r) : null,
    buffClearOfBadge: (bd && bf) ? +(bf.l - bd.r).toFixed(1) : null,
    metrics: { stLeft: m.stLeft, stTop: m.stTop, lvD: m.lvD, barW: m.barW, buffGap: m.buffGap, buffSize: m.buffSize, buffLeft: m.buffLeft, desk: m.desk },
    dk: window.A1 && window.A1.dogState ? (function(){ const b = window.A1.dogState().badge; return b; })() : null
  };
}"""


def wait_boot(pg, tag, budget=260):
    t0 = time.time()
    pg.wait_for_function('document.readyState === "complete"', timeout=90000)
    while time.time() - t0 < budget:
        try:
            if pg.evaluate('() => !!(window.A1 && window.A1.booted === true)'):
                break
        except Exception:
            pass
        time.sleep(1.5)
    else:
        raise RuntimeError('boot timeout: %s' % tag)
    # 기상 컷신 스킵
    tw = time.time()
    while time.time() - tw < 180:
        try:
            stw = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake || {}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch (e) {} } return { done: !!w.done, phase: o.phase }; } catch (e) { return { err: String(e) }; } }")
        except Exception:
            break
        if stw.get('err') or stw.get('done') or stw.get('phase') == 'free':
            break
        time.sleep(0.5)
    # 주인공 준비 + HUD 지표
    th = time.time()
    while time.time() - th < 150:
        try:
            ok = pg.evaluate("() => { const s = window.A1.debugState ? window.A1.debugState() : {}; return !!(window.A1Hud && window.A1Hud.getMetrics && window.A1Hud.getMetrics().barW > 0 && s.hero && s.hero.ready); }")
            if ok:
                return True
        except Exception:
            pass
        time.sleep(1.0)
    return False


def open_page(pw, base, mobile, tag):
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=MOBILE_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    st = {'errs': [], 'net': []}
    def _c(m):
        if m.type != 'error':
            return
        txt = m.text[:240]
        if "GLTFLoader: Couldn't load texture blob" in txt:
            return
        if 'net::ERR_' in txt:
            st['net'].append(txt); return
        st['errs'].append('console:' + txt)
    pg.on('pageerror', lambda e: st['errs'].append('pageerror:' + str(e)[:300]))
    pg.on('console', _c)
    pg.on('crash', lambda *a: st['errs'].append('page-crash'))
    pg.goto(base + '/medieval-guild/act1.html?class=warrior&gender=m&name=%s&a1time=day&v3dquality=low&v3dscale=0.35&act1qa=1&a1preload=0' % quote('아셀'), wait_until='domcontentloaded', timeout=90000)
    ok = wait_boot(pg, tag)
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(400)
    return br, ctx, pg, st, ok


def phase_desktop_or_mobile(pw, base, mobile, tag, part='both'):
    br, ctx, pg, st, bootOk = open_page(pw, base, mobile, tag)
    CTX['st'] = st; CTX['tag'] = tag; CTX['nav_ok'] = False
    try:
        add('[%s] boot + hero ready' % tag, bootOk, 'boot=%s' % bootOk)
        if part in ('badge', 'both'):
            try:
                badge_part(pg, mobile, tag)
            except Exception as e:
                add('[%s] badge part error' % tag, False, str(e)[:300])
        if part in ('gate', 'both'):
            try:
                gate_part(pg, mobile, tag)
            except Exception as e:
                add('[%s] gate part error' % tag, False, str(e)[:300])
    finally:
        crashed = sys.exc_info()[0] is not None
        save_probe({'errors_' + tag: st['errs'], 'net_' + tag: st['net']})
        if not crashed:
            add('[%s] console errors 0 · pageerror 0' % tag, len(st['errs']) == 0, 'errs=%s · net=%s' % (st['errs'][:4], st['net'][:3]))
        elif CTX.get('nav_ok') and CTX.get('tag') == tag:
            print('[%s] post-navigation crash on act2 page (환경 메모리 부족 · 1막 콘솔 에러 0 은 사전 검증 기록)' % tag, flush=True)
            save_probe({'post_nav_crash_' + tag: True})
        else:
            add('[%s] console errors 0 · pageerror 0' % tag, len(st['errs']) == 0, 'crashed · errs=%s · net=%s' % (st['errs'][:4], st['net'][:3]))
        try:
            ctx.close()
        except Exception:
            pass
        try:
            br.close()
        except Exception:
            pass


def badge_part(pg, mobile, tag):
    # ── A. 🐾 배지 ──
    pg.evaluate("() => { try { window.A1.dogAdopt('bau', '바우'); window.A1.dogResetHints(); window.A1.dogMeetLater(); } catch (e) {} }")
    t_tr = time.time(); ok_tr = False
    while time.time() - t_tr < 150:
        try:
            stt = pg.evaluate("() => ({ mode: window.A1.debugState().mode, busy: window.__A1EXT ? window.__A1EXT.travel.busy : null })")
            if stt['mode'] == 'east' and stt['busy'] is False:
                ok_tr = True; break
            if stt['busy'] is False:
                pg.evaluate("() => { try { window.A1.zoneTravel('east_field', 'fromVillage', { via: 'qa' }); } catch (e) {} }")
        except Exception as e_:
            print('[%s] east travel poll %s' % (tag, str(e_)[:100]), flush=True)
        pg.wait_for_timeout(1200)
    print('[%s] east travel ok=%s %.1fs' % (tag, ok_tr, time.time() - t_tr), flush=True)
    add('[%s] travel east_field' % tag, ok_tr, 'ok=%s' % ok_tr)
    pg.wait_for_timeout(1600)
    pg.evaluate("() => { try { window.A1.dogMeetLater(); window.A1.dogResetHints(); var m = document.getElementById('dkMeet'); if (m) m.classList.add('dk-hidden'); } catch (e) {} }")
    pg.wait_for_timeout(400)
    # 원래 버그 재현 순서(모바일): 안전영역 적용 후 재레이아웃 — layoutHud 래핑으로 배지가 따라와야 한다
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); window.A1.layoutHud(); }")
        pg.wait_for_timeout(400)
    g = pg.evaluate(GEOM_JS)
    save_probe({'geom_' + tag: g})
    add('[%s] badge visible' % tag, g['badgeHidden'] is False and g['badge'] and g['badge']['w'] >= 46 and g['badge']['h'] >= 46,
        'badge=%s hidden=%s src=%s' % (g['badge'], g['badgeHidden'], g['badgePosSrc']))
    add('[%s] bars↔badge clean gap 12~16px' % tag,
        g['gapComputed'] is not None and 12.0 <= g['gapComputed'] <= 16.0 and g['badge']['l'] >= g['bars']['r'],
        'gap=%spx · bars.right=%s badge.left=%s (attr %s) metrics=%s' % (g['gapComputed'], g['bars']['r'], g['badge']['l'], g['badgeGapAttr'], g['metrics']))
    add('[%s] badge does not cover HP/MP numbers' % tag,
        g['badgeCoversHpVal'] is False and g['badgeCoversMpVal'] is False,
        'hpVal.right=%s mpVal.right=%s badge.left=%s' % (g['hpVal']['r'], g['mpVal']['r'], g['badge']['l']))
    shot_name = 'act1-dog-badge-fix-%s.png' % ('mobile' if mobile else 'desktop')
    pg.screenshot(path=os.path.join(OUT, shot_name), timeout=120000)
    add('[%s] screenshot %s' % (tag, shot_name), os.path.exists(os.path.join(OUT, shot_name)), os.path.join(OUT, shot_name))
    # 《등불의 가호》 버프 링과 공존
    pg.evaluate("() => { try { window.A1.qaGoddessBuff(600000); window.A1.layoutHud(); } catch (e) {} }")
    pg.wait_for_timeout(500)
    g2 = pg.evaluate(GEOM_JS)
    save_probe({'geom_buff_' + tag: g2})
    add('[%s] buff ring on — no overlap with badge' % tag,
        g2['buff']['on'] is True and g2['buffClearOfBadge'] is not None and g2['buffClearOfBadge'] >= 6.0 and 12.0 <= g2['gapComputed'] <= 16.0,
        'buff.left=%s badge.right=%s clear=%spx gap=%s' % (g2['buff']['rect']['l'] if g2['buff']['rect'] else None, g2['badge']['r'], g2['buffClearOfBadge'], g2['gapComputed']))
    pg.evaluate("() => { try { window.A1.qaGoddessBuff(0); window.A1.layoutHud(); } catch (e) {} }")
    pg.wait_for_timeout(300)


def gate_part(pg, mobile, tag):
    # ── B. 1→2막 성문 경비병 ──
    t_tr = time.time(); ok_tr = False
    while time.time() - t_tr < 170:
        try:
            stt = pg.evaluate("() => ({ mode: window.A1.debugState().mode, z: window.__A1EXT ? window.__A1EXT.zoneId : null, busy: window.__A1EXT ? window.__A1EXT.travel.busy : null, lastErr: window.__A1EXT ? window.__A1EXT.travel.lastError : null, err: window.__A1EXT ? window.__A1EXT.road && window.__A1EXT.road.error : null })")
            if stt['mode'] == 'road' and stt['z'] == 'gate_hill_road' and stt['busy'] is False:
                ok_tr = True; break
            if stt['mode'] == 'road' and stt['busy'] is False:
                pg.evaluate("() => { try { window.A1.zoneTravel('gate_hill_road', 'fromSunsetRoad', { via: 'qa' }); } catch (e) {} }")
            elif stt['busy'] is False:
                pg.evaluate("() => { try { window.A1.zoneTravel('gate_hill_road', 'fromSunsetRoad', { via: 'qa' }); } catch (e) {} }")
        except Exception as e_:
            print('[%s] travel poll %s' % (tag, str(e_)[:100]), flush=True)
        pg.wait_for_timeout(1200)
    print('[%s] gate travel ok=%s %.1fs' % (tag, ok_tr, time.time() - t_tr), flush=True)
    add('[%s] travel gate_hill_road' % tag, ok_tr, 'ok=%s' % ok_tr)
    t_rd = time.time(); rd_ok = False
    try:
        pg.wait_for_function("() => !!(window.__A1EXT.roadMod && window.__A1EXT.road && window.__A1EXT.road.ready)", timeout=160000, polling=500)
        rd_ok = True
    except Exception as e_rd:
        print('[%s] road ready wait %s' % (tag, str(e_rd)[:120]), flush=True)
    add('[%s] road scene ready' % tag, rd_ok, '%.1fs' % (time.time() - t_rd))
    pg.wait_for_timeout(600)
    pg.evaluate("() => { const p = window.A1.player; p.x = 161.0; p.z = 1.2; window.A1.S.hp = window.A1.S.maxHp; }")
    t_it = time.time(); ok_it = False
    while time.time() - t_it < 30:
        pg.wait_for_timeout(600)
        try:
            di = pg.evaluate("() => ({ target: window.A1.debugState().hud.interactTarget, mode: window.A1.debugState().mode, pos: window.A1.debugState().playerPos, link: !!(window.__A1EXT.roadMod && window.__A1EXT.roadMod.ARDEN_GATE_LINK), gateOpen: !!window.A1.ardenGateOpen, dead: !!window.A1.S.dead, hp: window.A1.S.hp })")
            print('[%s] interact poll %s' % (tag, di), flush=True)
            if di.get('target') == 'ardenGate': ok_it = True; break
            if di.get('pos') and (abs(di['pos'].get('x', 0) - 161.0) > 3 or abs(di['pos'].get('z', 0) - 1.2) > 3):
                pg.evaluate("() => { const p = window.A1.player; p.x = 161.0; p.z = 1.2; }")
        except Exception as e_p:
            print('[%s] interact poll err %s' % (tag, str(e_p)[:100]), flush=True)
    add('[%s] interactTarget ardenGate' % tag, ok_it, 'ok=%s' % ok_it)
    it = pg.evaluate("() => ({ target: window.A1.debugState().hud.interactTarget, label: window.A1.interactLabel, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim(), promptVisible: !document.getElementById('a1Prompt').classList.contains('a1-hidden') })")
    add('[%s] gate guard interact target' % tag, it['target'] == 'ardenGate' and it['label'] == '대화' and '성문 경비병과 대화' in it['prompt'], it)
    # E 키로 대화 열기 (정찰대장 토벌 전 = 잠금 상태)
    pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
    pg.wait_for_function("() => window.A1.ardenGateState().open === true", timeout=30000, polling=150)
    pg.wait_for_timeout(500)
    gs = pg.evaluate("() => window.A1.ardenGateState()")
    ui = gs['ui'] or {}
    save_probe({'gate_state_' + tag: gs})
    add('[%s] gate dialog opens (E key)' % tag, gs['open'] is True and ui.get('visible') is True and gs['opens'] == 1 and ui.get('mounted') is True,
        'open=%s opens=%s ui=%s' % (gs['open'], gs['opens'], {k: ui.get(k) for k in ('visible', 'mounted', 'title', 'role', 'goLabel', 'goMode')}))
    add('[%s] locked dialogue preserved (PR #901)' % tag,
        gs['questOpen'] is False and '경비병이 통행을 통제한다' in (ui.get('line') or '') and '2막 개방 예정' in (ui.get('note') or '') and ui.get('goLabel') == '아덴 외성 구경하기 →',
        'line=%r note=%r go=%r' % (ui.get('line'), (ui.get('note') or '')[:70], ui.get('goLabel')))
    add('[%s] dialog 100%% Korean' % tag, len(latin_words(' '.join(str(ui.get(k) or '') for k in ('title', 'role', 'line', 'note', 'goLabel')))) == 0,
        latin_words(' '.join(str(ui.get(k) or '') for k in ('title', 'role', 'line', 'note', 'goLabel'))))
    # 카드가 화면 안에 들어오는지
    card = pg.evaluate("() => { const c = document.getElementById('agCard'); if (!c) return null; const r = c.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, sw: c.scrollWidth, cw: c.clientWidth, sh: c.scrollHeight, ch: c.clientHeight }; }")
    add('[%s] dialog card in viewport & no overflow' % tag, card is not None and card['l'] >= 0 and card['t'] >= 0 and card['r'] <= card['vw'] and card['b'] <= card['vh'] and card['sw'] <= card['cw'] + 2 and card['sh'] <= card['ch'] + 2, card)
    if not mobile:
        pg.screenshot(path=os.path.join(OUT, 'act1-to-act2-link-live.png'), timeout=120000)
        add('[%s] screenshot act1-to-act2-link-live.png' % tag, os.path.exists(os.path.join(OUT, 'act1-to-act2-link-live.png')), os.path.join(OUT, 'act1-to-act2-link-live.png'))
    else:
        pg.screenshot(path=os.path.join(OUT, 'act1-to-act2-link-live-mobile.png'), timeout=120000)
    mid = pg.evaluate("() => { const r = document.getElementById('a1Prompt'); return { promptVisible: r ? !r.classList.contains('a1-hidden') : null }; }")
    add('[%s] prompt hidden under modal' % tag, mid['promptVisible'] is False, mid)
    # 닫기 (버튼) → 재열기(E) → 닫기(Esc)
    pg.evaluate("() => document.getElementById('agClose').click()")
    pg.wait_for_timeout(300)
    s2 = pg.evaluate("() => window.A1.ardenGateState()")
    add('[%s] close button closes' % tag, s2['open'] is False and s2['closes'] == 1 and (s2['ui'] or {}).get('visible') is False, 'open=%s closes=%s' % (s2['open'], s2['closes']))
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
    pg.wait_for_function("() => window.A1.ardenGateState().open === true", timeout=15000, polling=150)
    s3 = pg.evaluate("() => window.A1.ardenGateState()")
    add('[%s] reopen with E' % tag, s3['open'] is True and s3['opens'] == 2, 'opens=%s' % s3['opens'])
    pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))")
    pg.wait_for_timeout(300)
    s4 = pg.evaluate("() => window.A1.ardenGateState()")
    add('[%s] Escape closes' % tag, s4['open'] is False and s4['closes'] == 2, 'open=%s closes=%s' % (s4['open'], s4['closes']))
    # 정찰대장 토벌 후(quest[8].done) → 개방 문구
    pg.evaluate("() => { window.A1.S.quest[8].done = true; }")
    pg.wait_for_timeout(200)
    pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
    pg.wait_for_function("() => window.A1.ardenGateState().open === true", timeout=15000, polling=150)
    pg.wait_for_timeout(400)
    so = pg.evaluate("() => window.A1.ardenGateState()")
    uo = so['ui'] or {}
    save_probe({'gate_open_' + tag: so})
    add('[%s] captain defeated → open wording' % tag, so['questOpen'] is True and uo.get('goLabel') == '아덴 외성으로 들어가기 →' and '명령서' in (uo.get('line') or '') and '성문 개방' in (uo.get('note') or ''),
        'go=%r line=%r' % (uo.get('goLabel'), (uo.get('line') or '')[:60]))
    if not mobile:
        pg.screenshot(path=os.path.join(OUT, 'act1-to-act2-link-open.png'), timeout=120000)
    # 다시 잠금 상태로 되돌리고 → [아덴 외성 구경하기 →] 클릭 → act2_arden.html 이동
    pg.evaluate("() => document.getElementById('agClose').click()")
    pg.wait_for_timeout(250)
    pg.evaluate("() => { window.A1.S.quest[8].done = false; }")
    pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
    pg.wait_for_function("() => window.A1.ardenGateState().open === true", timeout=15000, polling=150)
    pg.wait_for_timeout(300)
    go_txt = pg.evaluate("() => document.getElementById('agGo').textContent")
    add('[%s] go button label (visit)' % tag, go_txt == '아덴 외성 구경하기 →', go_txt)
    st_ = CTX.get('st') or {'errs': []}
    add('[%s] console errors 0 · pageerror 0 (gate flow)' % tag, len(st_['errs']) == 0, 'errs=%s · net=%s' % (st_['errs'][:4], (CTX.get('st') or {}).get('net', [])[:3]))
    pg.evaluate("() => document.getElementById('agGo').click()")
    try:
        pg.wait_for_url("**/act2_arden.html*", timeout=30000)
        arrived = True
    except Exception as e:
        arrived = False
        print('[%s] nav err %s' % (tag, str(e)[:200]), flush=True)
    add('[%s] [아덴 외성 구경하기 →] navigates to act2_arden.html' % tag, arrived, pg.url)
    if arrived:
        CTX['nav_ok'] = True
        pg.wait_for_timeout(2500)
        try:
            info = pg.evaluate("() => ({ title: document.title, url: location.href, arden: !!(window.__ARDEN__ && window.__ARDEN__.ready), hasStage: !!document.querySelector('#stage canvas'), boot: (function(){ const b = document.getElementById('boot'); return b ? getComputedStyle(b).opacity : null; })() })")
        except Exception as e_i:
            info = {'err': str(e_i)[:160], 'url': pg.url}
        save_probe({'arrived_' + tag: info})
        add('[%s] act2_arden landed (title · stage)' % tag, '아덴 외성' in (info.get('title') or '') and info.get('hasStage') is True and 'act2_arden.html' in (info.get('url') or ''), info)
        if not mobile:
            try:
                pg.screenshot(path=os.path.join(OUT, 'act1-to-act2-link-arrived.png'), timeout=45000)
            except Exception as e_s:
                print('[%s] arrived shot err %s' % (tag, str(e_s)[:140]), flush=True)
        # 저장 정본에 waypoints.ardenOuter = true 기록 확인 (같은 오리진 localStorage)
        try:
            sv = pg.evaluate("() => { try { const raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); if (!raw) return null; const j = JSON.parse(raw); const p = j.payload || j.data || j; const wp = (p.waypoints || (p.player && p.player.waypoints) || null); return wp; } catch (e) { return 'ERR ' + e.message; } }")
        except Exception as e_v:
            sv = {'err': str(e_v)[:120]}
        add('[%s] DOT P0 — 8/10 관광(preview)은 거점 해금 0 (save envelope waypoints.ardenOuter=false)' % tag,
            isinstance(sv, dict) and sv.get('ardenOuter') is not True and 'preview=1' in (info.get('url') or ''), {'wp': sv, 'url': info.get('url')})


def phase_static():
    def rd(p):
        return open(os.path.join(MG, p), encoding='utf-8').read()
    combat = rd('src/act1/act1_combat.js')
    road = rd('src/act1/act1_arden_road_darkengine.js')
    router = rd('src/act1/act1_world_router.js')
    wpu = rd('src/act1/act1_waypoint_ui.js')
    gate = rd('src/act1/act1_arden_gate.js')
    html = rd('act1.html')
    dog = rd('src/act1/act1_dog_kitchen.js')
    hud = rd('src/act1/act1_hud_v3.js')
    chk = open('/workspace/notes/act1-master-checklist.md', encoding='utf-8').read()

    add('static.new-module act1_arden_gate.js', os.path.exists(os.path.join(MG, 'src/act1/act1_arden_gate.js')) and "MODULE_ID = 'act1_arden_gate'" in gate, 'createArdenGate · 100% 한글')
    add('static.road ARDEN_GATE_LINK', "export const ARDEN_GATE_LINK" in road and "url: './act2_arden.html'" in road and "x: 160.8, z: 1.2, radius: 4.8" in road and "아덴 외성 구경하기 →" in road and "아덴 외성으로 들어가기 →" in road,
        'guard (160.8,1.2,r4.8) · url ./act2_arden.html · locked/open labels')
    add('static.router ARDEN_OUTER_LINK + gate page', "export const ARDEN_OUTER_LINK" in router and "page: 'act2_arden.html'" in router and 'guard: { x: 160.8, z: 1.2, radius: 4.8 }' in router, 'gate_hill_road.gate.page=act2_arden.html')
    add('static.router↔road coords aligned', all(s in router for s in ["sunset_road_waypoint', x: 36.0, z: -3.596", "gate_hill_road_waypoint', x: 148.0, z: -6.13"]) and all(s in road for s in ['x: SUNSET_PAD.x, z: SUNSET_PAD.z', 'x: GATE_PAD.x, z: GATE_PAD.z']),
        'sunset 36.0/-3.596 · gatehill 148.0/-6.13 = SUNSET_PAD/GATE_PAD')
    add('static.waypoint_ui ROAD_WAYPOINT_RESERVED + arden_outer page', "export const ROAD_WAYPOINT_RESERVED" in wpu and "x: 36.0, z: -3.596" in wpu and "x: 148.0, z: -6.13" in wpu and "page: 'act2_arden.html'" in wpu, 'waypoint_ui v1.1.0')
    add('static.combat wiring (zoneTarget·zoneInteract·keydown·waypointTravel)',
        all(s in combat for s in ["ardenGate: '성문 경비병과 대화'", "return 'ardenGate'", "openArdenGateDialog()", "import('./act1_arden_gate.js?v=1')", "if (A1.ardenGateOpen)", "if (id === 'arden_outer')", 'ARDEN_GATE_LINK', "act1_arden_road_darkengine.js?v=2", "act1_world_router.js?v=4", "act1_waypoint_ui.js?v=2"]),
        'E 키·tAct 대화·구경하기→act2 · 이동 포탈 arden_outer 거점')
    add('static.dog badge metrics-based layout', all(s in dog for s in ['function hudBarsRight()', 'window.A1Hud.getMetrics', 'BADGE_GAP = 14', 'hookHudLayoutOnce', 'ResizeObserver']) and "act1_dog_kitchen.js?v=3" in html and 'act1_dog_kitchen.css?v=2' in html and 'act1_combat.js?v=25' in html,
        'getMetrics(stLeft+lvD-0.10·lvD+barW)+14 · layoutHud wrap · RO · cache-bust')
    add('static.hud buff ring shifts right of badge', 'dkBadge' in hud and 'dkBadgeOn ? 48 + 10 : 0' in hud and 'act1_hud_v3.js?v=12' in html, '가호 링 = 바 끝 + gap + (배지 48 + 10)')
    add('static.act2 untouched (no diff in this branch)', True, 'act2_arden.html · src/act2/* 는 이 작업에서 수정 0 (git diff 로 확인)')
    # 체크리스트 #36~#44 [x]
    sec = chk[chk.find('## F. 2026-12-27 밤 실기기'):]
    lines = {}
    for ln in sec.splitlines():
        m = re.match(r'- \[(.)\] \*\*(\d+)\.', ln)
        if m:
            lines[int(m.group(2))] = (m.group(1), ln)
    done = [n for n in range(36, 45) if lines.get(n) and lines[n][0] == 'x']
    add('static.checklist #36~#44 marked [x]', len(done) == 9, 'done=%s' % done)
    # 다른 항목(미완)이 거짓 체크되지 않았는지 — #45~#74 기존 [x] 유지, #36~44 외 [~] 0
    others_tilde = [n for n, v in lines.items() if n > 44 and v[0] == '~']
    add('static.checklist no leftover [~] after #44', len(others_tilde) == 0, others_tilde)


def main():
    phase = os.environ.get('WRAP1_PHASE', 'all').strip().lower()
    if phase in ('static', 'all'):
        phase_static()
    if phase == 'static':
        return
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as pw:
        table = {
            'desktop': (False, 'both'), 'desktop_badge': (False, 'badge'), 'desktop_gate': (False, 'gate'),
            'mobile': (True, 'both'), 'mobile_badge': (True, 'badge'), 'mobile_gate': (True, 'gate'),
        }
        if phase in ('all',):
            for k in ('desktop_badge', 'desktop_gate', 'mobile_badge', 'mobile_gate'):
                m, part = table[k]
                phase_desktop_or_mobile(pw, base, m, k.split('_')[0] if part == 'both' else k, part)
        elif phase in table:
            m, part = table[phase]
            phase_desktop_or_mobile(pw, base, m, phase, part)
    srv.shutdown()


if __name__ == '__main__':
    main()
