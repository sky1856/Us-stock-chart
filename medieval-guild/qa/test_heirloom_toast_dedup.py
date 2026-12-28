#!/usr/bin/env python3
"""QA — 유품(유물) 획득 시 중복 토스트 가로줄 0건 실측 (2026-12-28).

  python3 qa/test_heirloom_toast_dedup.py <desktop|mobile> <cabin|relic> [root]

실측 항목
  ① (cabin) 오두막 참나무 상자 → 모던 유품 팝업(#a1ItemPop) 1회: 팝업 열림·확인 직후·3초 뒤까지 토스트 0줄
  ② (cabin) 아버지의 편지(#a1LetterPop) → 기본 기술서(#a1SkillBookPop) 수령 팝업: 각각 토스트 0줄
  ③ (relic) 필드 유물(전설) 등급 장비 드랍 획득: 토스트 1줄(중복 0)
  ④ (relic) 광장 성소 《여신의 등불》 수령 팝업(#a1RelicPop): 팝업 동안(마을 복구 자동 토스트 포함)·닫은 뒤 토스트 0줄
  ⑤ 콘솔 에러 0 · pageerror 0
결과: /workspace/tmp/heirloom-toast-qa/result_<mode>_<phase>.json · 캡처 /workspace/downloads/act1-*-toast-fixed*.png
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
UA_PC = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
UA_MB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
ROOT_DEFAULT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DL = '/workspace/downloads'
RES = '/workspace/tmp/heirloom-toast-qa'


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


TOAST_JS = """() => {
  const host = document.getElementById('a1Toast');
  const items = host ? Array.from(host.children).map(e => ({text: (e.textContent || '').trim().slice(0, 90)})) : [];
  const vis = (id) => { const p = document.getElementById(id); return !!p && !p.classList.contains('a1-hidden'); };
  return { n: items.length, texts: items.map(i => i.text), itemPop: vis('a1ItemPop'), relicPop: vis('a1RelicPop'),
           letterPop: vis('a1LetterPop'), skillPop: vis('a1SkillBookPop') };
}"""


def save(out):
    rp = os.path.join(RES, 'result_%s_%s.json' % (out.get('mode', 'desktop'), out.get('phase', 'cabin')))
    try: json.dump(out, open(rp, 'w'), ensure_ascii=False, indent=1)
    except Exception: pass


def snap(pg, name, out, shots=None):
    v = pg.evaluate(TOAST_JS)
    out[name] = v
    save(out)
    print('[%s] toasts=%d %s pop(item=%s relic=%s letter=%s skill=%s)' % (
        name, v['n'], v['texts'], v['itemPop'], v['relicPop'], v['letterPop'], v['skillPop']), flush=True)
    if shots and name in shots:
        pg.screenshot(path=os.path.join(DL, shots[name]))
        print('   shot →', os.path.join(DL, shots[name]), flush=True)
    return v


def boot(pg, base):
    pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=300)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=200000, polling=300)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=30000)
    pg.wait_for_timeout(300)


def interact_until(pg, cond_js, tries=4, timeout=8000):
    for i in range(tries):
        try:
            pg.evaluate("() => window.A1.interactNow()")
            pg.wait_for_function(cond_js, timeout=timeout, polling=120)
            return True
        except Exception:
            pg.wait_for_timeout(400)
    return False


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'desktop'
    phase = sys.argv[2] if len(sys.argv) > 2 else 'cabin'
    root = sys.argv[3] if len(sys.argv) > 3 else ROOT_DEFAULT
    mobile = (mode == 'mobile')
    vp = {'width': 844, 'height': 390} if mobile else {'width': 1440, 'height': 900}
    suffix = ('-mobile' if mobile else '')
    shots = {
        '1_heirloom_popup_open': 'act1-heirloom-popup%s.png' % suffix,
        '1_heirloom_after_ok_250ms': 'act1-heirloom-toast-fixed%s.png' % suffix,
        '4_relic_popup_open_370ms': 'act1-relic-toast-fixed%s.png' % suffix,
        '4_relic_after_close_400ms': 'act1-relic-after-close%s.png' % suffix,
    }
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    out = {'mode': mode, 'phase': phase, 'viewport': vp}
    save(out)
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport=vp, device_scale_factor=(2 if mobile else 1),
                             is_mobile=mobile, has_touch=mobile, user_agent=(UA_MB if mobile else UA_PC))
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:240]) if m.type == 'error' else None)

        print('boot…', flush=True)
        boot(pg, base)
        print('booted', flush=True)

        if phase == 'cabin':
            # ── ① 오두막 참나무 상자 → 모던 유품 팝업
            pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
            pg.wait_for_timeout(350)
            pg.evaluate("() => window.A1.interactNow()")
            try:
                pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=30000)
                pg.wait_for_timeout(300)
                pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
            except Exception as e:
                out['chest_cinema_note'] = str(e)[:200]
            pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=90000)
            pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=30000)
            pg.wait_for_timeout(500)
            ok = interact_until(pg, "() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", tries=5, timeout=8000)
            out['heirloom_popup_triggered'] = ok
            pg.wait_for_timeout(350)
            snap(pg, '1_heirloom_popup_open', out, shots)
            pg.evaluate("() => document.getElementById('popOk').click()")
            pg.wait_for_timeout(250)
            snap(pg, '1_heirloom_after_ok_250ms', out, shots)
            pg.wait_for_timeout(800)
            snap(pg, '1_heirloom_after_ok_1050ms', out)
            pg.wait_for_timeout(1300)
            snap(pg, '1_heirloom_after_ok_2350ms', out)
            pg.wait_for_timeout(1200)
            snap(pg, '1_heirloom_after_ok_3550ms', out)
            out['heirloom_state'] = pg.evaluate("() => ({ attack: window.A1.S.unlocked.attack, heirloom: window.A1.S.heirloom, q0: window.A1.S.quest[0].done, exp: window.A1.S.exp })")

            # ── ② 아버지의 편지 → 기본 기술서 수령 팝업 (QA API — 실게임과 같은 open/close 함수)
            pg.evaluate("() => window.A1.showLetterNow()")
            pg.wait_for_timeout(300)
            snap(pg, '2_letter_popup_open', out)
            pg.evaluate("() => window.A1.closeLetterNow(true)")
            pg.wait_for_timeout(280)
            snap(pg, '2_skillbook_popup_open_280ms', out)
            pg.wait_for_timeout(900)
            snap(pg, '2_skillbook_popup_open_1180ms', out)
            pg.evaluate("() => window.A1.closeSkillBookNow(true)")
            pg.wait_for_timeout(300)
            snap(pg, '2_skillbook_after_ok_300ms', out)
            pg.wait_for_timeout(900)
            snap(pg, '2_skillbook_after_ok_1200ms', out)

        else:  # relic phase
            # 오두막 → 마을로 (forceQuest(0) 은 상자·유품 상태만 정리 — 토스트 없음)
            pg.evaluate("() => window.A1.forceQuest(0)")
            pg.wait_for_timeout(400)
            pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
            pg.wait_for_timeout(300)
            pg.evaluate("() => window.A1.interactNow()")   # 나무 문 열기(문 근처 상호작용)
            pg.wait_for_timeout(400)
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")   # 열린 문으로 걸어 나간다
            try:
                pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=25000, polling=150)
                ok = True
            except Exception:
                ok = False
            pg.evaluate("() => window.A1.setMoveVector(0, 0)")
            out['left_cabin'] = ok
            pg.wait_for_timeout(3200)   # 「바깥 — 익숙한 흙냄새가 난다」 토스트 소멸 대기
            pg.evaluate("() => { const p = window.A1.player; p.x = -6.0; p.z = 8.0; p.yaw = Math.PI; }")
            pg.wait_for_timeout(500)

            # ── ③ 필드 유물(전설) 등급 장비 드랍 획득
            pg.evaluate("() => { window.A1.qaClearDrops(); window.__qaToastLog = []; const h = document.getElementById('a1Toast'); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n && n.classList && n.classList.contains('a1-toast')) window.__qaToastLog.push((n.textContent || '').trim().slice(0, 90)); }))).observe(h, { childList: true }); }")
            pg.wait_for_timeout(200)
            pg.evaluate("() => window.A1.qaSpawnDrop('gear', 'l_lantern_amulet', 'legendary', 1.6, 0.2)")
            pg.wait_for_timeout(200)
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")
            try:
                pg.wait_for_function("() => { const d = window.A1.dropSummary(); return d.count === 0 && d.lastCollect && d.lastCollect.kind === 'gear'; }", timeout=15000, polling=150)
            except Exception as e:
                out['drop_collect_note'] = str(e)[:200]
            pg.evaluate("() => window.A1.setMoveVector(0, 0)")
            pg.wait_for_timeout(350)
            out['3_field_drop_toast_log'] = pg.evaluate("() => window.__qaToastLog.slice()")
            snap(pg, '3_field_drop_after_collect', out)
            pg.wait_for_timeout(2900)
            snap(pg, '3_field_drop_after_3s', out)

            # ── ④ 광장 성소 → 여신 강림 영상 → 《여신의 등불》 수령 팝업
            pg.evaluate("() => window.A1.forceQuest(1)")
            pg.wait_for_timeout(500)
            pg.evaluate("() => window.A1.qaStartPillarDescent()")
            pg.wait_for_function("() => window.A1.goddessShrine().active === true", timeout=20000, polling=100)
            pg.wait_for_timeout(1200)
            pg.evaluate("() => { const b = document.getElementById('a1FlashVideoSkip'); if (b) b.click(); }")
            pg.wait_for_function("() => window.A1.goddessShrine().active === false", timeout=90000, polling=100)
            pg.wait_for_timeout(120)
            snap(pg, '4_relic_popup_open_120ms', out)
            # 마을 복구 자동 알림(퀘스트 3단계 → 우물·가로등)이 같은 순간에 토스트로 겹치지 않는지 직접 발사로 실측
            out['4_growth_syncAuto_while_popup'] = pg.evaluate("() => (window.Act1VillageGrowth && window.Act1VillageGrowth.syncAuto) ? window.Act1VillageGrowth.syncAuto() : 'no-api'")
            pg.wait_for_timeout(250)
            snap(pg, '4_relic_popup_open_370ms', out, shots)
            pg.wait_for_timeout(700)
            snap(pg, '4_relic_popup_open_1070ms', out)
            pg.wait_for_timeout(900)
            snap(pg, '4_relic_popup_open_1970ms', out)
            out['relic_state_open'] = pg.evaluate("() => window.A1.relicState()")
            pg.evaluate("() => window.A1.closeRelicNow()")
            pg.wait_for_timeout(400)
            snap(pg, '4_relic_after_close_400ms', out, shots)
            pg.wait_for_timeout(1200)
            snap(pg, '4_relic_after_close_1600ms', out)

        out['errs'] = errs[:10]
        out['err_count'] = len(errs)
        save(out)
        print('errors(%d):' % len(errs), errs[:5], flush=True)
        ctx.close(); br.close()
    print('saved', json.dumps(out, ensure_ascii=False)[:200], flush=True)


if __name__ == '__main__':
    main()
