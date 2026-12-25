#!/usr/bin/env python3
"""《다크 솔트》 첫 화면 v2 — setHero() 이미지 장애 회귀 QA (DOT #8017627883 P0 보완).

실제 src/charselect.js 를 qa/charselect_sethero_faults.html 의 DOM 하네스에서 실행하고,
로컬 HTTP 서버가 hero-*-v3-sunset.webp 요청에 404·지연을 주입해 다음 계약을 검증한다.
  1. error  → 기존 정상 이미지 유지 · naturalWidth=0 이미지 표시 없음 · data-hero 미갱신
  2. 400ms+ 지연 → 빈 화면으로 교체하지 않음(기존 정상 이미지 유지) → 도착하면 정상 교체
  3. 동일 선택 재시도 → error/지연 후에도 같은 선택을 다시 요청하면 재시도되어 표시
  4. stale 요청 무시 → 빠른 직업/성별 전환 중 마지막 선택만 반영(늦은 성공·실패 모두 무시)
  5. 초기 화면 실패/지연 → 대체 sprite 표시, 이후 정상 이미지가 오면 교체

사용: python3 qa/test_charselect_sethero_faults.py
"""
import functools
import glob
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
PAGE = '/medieval-guild/qa/charselect_sethero_faults.html'


def find_chrome():
    cand = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
    if os.path.exists(cand):
        return cand
    hits = glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell'))
    return hits[0] if hits else None


# 요청 장애 주입 — 파일명 → {'status': 404} / {'delay_ms': 900} (둘 다 가능)
FAULTS = {}
REQ_LOG = []
LOG_LOCK = threading.Lock()


class FaultHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        name = os.path.basename(self.path.split('?')[0])
        if name.startswith('hero-') and name.endswith('-v3-sunset.webp'):
            with LOG_LOCK:
                REQ_LOG.append(name)
            fault = FAULTS.get(name)
            if fault:
                d = fault.get('delay_ms', 0)
                if d:
                    time.sleep(d / 1000.0)
                if fault.get('status'):
                    self.send_response(fault['status'])
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
        try:
            return super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            return  # 지연 중 src 가 바뀌어 브라우저가 연결을 끊은 경우


def count(name):
    with LOG_LOCK:
        return sum(1 for n in REQ_LOG if n == name)


def main():
    class QuietServer(socketserver.ThreadingTCPServer):
        daemon_threads = True
        def handle_error(self, request, client_address):
            if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
                return
            super().handle_error(request, client_address)
    srv = QuietServer(('127.0.0.1', 0), functools.partial(FaultHandler, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{port}{PAGE}'

    checks = []

    def chk(name, cond, detail=None):
        checks.append((name, bool(cond)))
        print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + json.dumps(detail, ensure_ascii=False)[:400]) if detail is not None and not cond else ''), flush=True)

    chrome = find_chrome()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=chrome, args=['--no-sandbox', '--disable-dev-shm-usage'])

        def open_page(faults, wait_ready=True, query=''):
            FAULTS.clear()
            FAULTS.update(faults or {})
            ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
            pg = ctx.new_page()
            pg.goto(url + query, wait_until='domcontentloaded', timeout=30000)  # module 실행 직후(이미지 로드 완료 기다리지 않음)
            if wait_ready:
                pg.wait_for_function('window.__CSF_READY === true', timeout=10000)
            return ctx, pg

        def snap(pg):
            return pg.evaluate('window.__CSF.snapshot()')

        def wait_hero(pg, src, hero, timeout=4000):
            pg.wait_for_function(
                """([src, hero]) => { const s = window.__CSF.snapshot();
                    return s.hero === hero && s.on.length === 1 && s.on[0].src === src && s.on[0].nw > 0; }""",
                arg=[src, hero], timeout=timeout)

        # ── 1) error 이벤트: 기존 정상 이미지 유지 · data-hero 미갱신 · 동일 선택 재시도 ──
        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        chk('초기 정상 표시 — hero-warrior-m-v3-sunset.webp', snap(pg)['on'][0]['nw'] > 0)
        FAULTS['hero-mage-m-v3-sunset.webp'] = {'status': 404}
        before = count('hero-mage-m-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('mage', 'M')")
        pg.wait_for_timeout(650)  # error 즉시 + 400ms 안전망 이후까지
        s = snap(pg)
        chk('error 이벤트: 기존 정상 이미지 유지 · data-hero 미갱신 · 빈 이미지 표시 없음',
            s['on'] == [{'id': s['on'][0]['id'], 'src': 'hero-warrior-m-v3-sunset.webp', 'nw': s['on'][0]['nw'], 'alt': s['on'][0]['alt']}]
            and s['on'][0]['nw'] > 0 and s['hero'] == 'warrior:M' and s['fallbackAttr'] is None and not s['fallback']['on'], s)
        chk('error 이벤트: error 요청 1회 발생', count('hero-mage-m-v3-sunset.webp') == before + 1, {'before': before, 'after': count('hero-mage-m-v3-sunset.webp')})
        FAULTS.pop('hero-mage-m-v3-sunset.webp')
        before = count('hero-mage-m-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('mage', 'M')")  # 같은 선택 재시도
        try:
            wait_hero(pg, 'hero-mage-m-v3-sunset.webp', 'mage:M')
        except Exception:
            pass
        s = snap(pg)
        chk('error 후 같은 선택 재시도 → 재요청·정상 교체(data-hero mage:M · 이전 층 off)',
            s['hero'] == 'mage:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-mage-m-v3-sunset.webp' and s['on'][0]['nw'] > 0
            and count('hero-mage-m-v3-sunset.webp') > before, {'snap': s, 'before': before, 'after': count('hero-mage-m-v3-sunset.webp')})
        ctx.close()

        # ── 2) 400ms+ 지연: 빈 화면으로 바꾸지 않음 → 도착하면 정상 교체 ──
        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        FAULTS['hero-rogue-m-v3-sunset.webp'] = {'delay_ms': 900}
        pg.evaluate("window.__CSF.select('rogue', 'M')")
        pg.wait_for_timeout(550)  # 400ms 안전망 경과
        s = snap(pg)
        chk('400ms+ 지연(안전망 경과): 기존 정상 이미지 유지 · data-hero 미갱신 · 대체 이미지 전환 없음',
            len(s['on']) == 1 and s['on'][0]['src'] == 'hero-warrior-m-v3-sunset.webp' and s['on'][0]['nw'] > 0
            and s['hero'] == 'warrior:M' and not s['fallback']['on'], s)
        try:
            wait_hero(pg, 'hero-rogue-m-v3-sunset.webp', 'rogue:M', timeout=4000)
        except Exception:
            pass
        s = snap(pg)
        chk('지연 이미지 도착 후 정상 교체(rogue:M · 이전 층 off)', s['hero'] == 'rogue:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-rogue-m-v3-sunset.webp' and s['on'][0]['nw'] > 0, s)
        ctx.close()

        # ── 3) 지연(timeout) 후 같은 선택 재시도 → 새 요청으로 즉시 교체, 늦은 첫 응답 무시 ──
        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        FAULTS['hero-ranger-m-v3-sunset.webp'] = {'delay_ms': 2400}
        before = count('hero-ranger-m-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('ranger', 'M')")
        pg.wait_for_timeout(550)
        s = snap(pg)
        chk('지연 550ms: 기존 warrior:M 유지', s['hero'] == 'warrior:M' and len(s['on']) == 1 and s['on'][0]['nw'] > 0, s)
        FAULTS.pop('hero-ranger-m-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('ranger', 'M')")  # 같은 선택 재시도
        try:
            wait_hero(pg, 'hero-ranger-m-v3-sunset.webp', 'ranger:M', timeout=3000)
        except Exception:
            pass
        s = snap(pg)
        chk('지연 후 같은 선택 재시도 → 재요청되어 정상 교체', s['hero'] == 'ranger:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-ranger-m-v3-sunset.webp'
            and s['on'][0]['nw'] > 0 and count('hero-ranger-m-v3-sunset.webp') > before, {'snap': s, 'before': before, 'after': count('hero-ranger-m-v3-sunset.webp')})
        pg.wait_for_timeout(2200)  # 첫 요청의 늦은 도착 여유
        s = snap(pg)
        chk('재시도 후 늦게 온 이전 응답이 화면을 되돌리지 않음(ranger:M 유지)', s['hero'] == 'ranger:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-ranger-m-v3-sunset.webp' and s['on'][0]['nw'] > 0, s)
        ctx.close()

        # ── 4) 빠른 전환(stale) — 마지막 선택만 반영, 늦은 성공·늦은 실패 모두 무시 ──
        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        FAULTS['hero-warrior-f-v3-sunset.webp'] = {'delay_ms': 900}
        FAULTS['hero-mage-f-v3-sunset.webp'] = {'delay_ms': 450}
        pg.evaluate("window.__CSF.select('warrior', 'F')")
        pg.wait_for_timeout(40)
        pg.evaluate("window.__CSF.select('mage', 'F')")
        pg.wait_for_timeout(40)
        pg.evaluate("window.__CSF.select('rogue', 'F')")  # 마지막 선택 · 즉시 로드
        try:
            wait_hero(pg, 'hero-rogue-f-v3-sunset.webp', 'rogue:F', timeout=3000)
        except Exception:
            pass
        pg.wait_for_timeout(1100)  # 늦은 warrior/mage 응답 도착 여유
        s = snap(pg)
        chk('빠른 3연속 전환: 마지막 선택(rogue:F)만 표시 · 늦은 요청 무시', s['hero'] == 'rogue:F' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-rogue-f-v3-sunset.webp' and s['on'][0]['nw'] > 0, s)
        # 늦게 실패하는 이전 요청도 최신 선택을 건드리지 않는다
        FAULTS.pop('hero-mage-f-v3-sunset.webp', None)  # mage 는 이번엔 정상 로드
        FAULTS['hero-warrior-f-v3-sunset.webp'] = {'status': 404, 'delay_ms': 350}
        pg.evaluate("window.__CSF.select('warrior', 'F')")
        pg.wait_for_timeout(40)
        pg.evaluate("window.__CSF.select('mage', 'F')")  # 최신 선택 · 빠른 정상 로드
        try:
            wait_hero(pg, 'hero-mage-f-v3-sunset.webp', 'mage:F', timeout=2500)
        except Exception:
            pass
        pg.wait_for_timeout(500)  # warrior 의 늦은 404 도착 여유
        s = snap(pg)
        chk('늦은 실패(stale error)가 최신 선택(mage:F)을 덮지 않음', s['hero'] == 'mage:F' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-mage-f-v3-sunset.webp' and s['on'][0]['nw'] > 0, s)
        ctx.close()

        # ── 5) 초기 화면 실패 → 대체 sprite 표시 · data-hero 미기록 · 재시도로 복귀 ──
        ctx, pg = open_page({'hero-warrior-m-v3-sunset.webp': {'status': 404}})
        try:
            pg.wait_for_function("(() => { const s = window.__CSF.snapshot(); return s.fallback.on && s.fallback.nw > 0; })()", timeout=3000)
        except Exception:
            pass
        pg.wait_for_timeout(500)
        s = snap(pg)
        chk('초기 화면 404: 대체 sprite(sprite-warrior.png) 표시 · 빈 화면/깨진 이미지 없음 · data-hero 미기록',
            s['fallback']['on'] and s['fallback']['nw'] > 0 and s['fallback']['src'] == 'sprite-warrior.png'
            and s['fallbackAttr'] == 'warrior:M' and s['hero'] is None and len(s['on']) == 0, s)
        FAULTS.pop('hero-warrior-m-v3-sunset.webp')
        before = count('hero-warrior-m-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('warrior', 'M')")  # 같은 선택 재시도
        try:
            wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M', timeout=3000)
        except Exception:
            pass
        s = snap(pg)
        chk('초기 실패 후 같은 선택 재시도 → 정상 일러스트 교체 · 대체 sprite 해제',
            s['hero'] == 'warrior:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-warrior-m-v3-sunset.webp' and s['on'][0]['nw'] > 0
            and not s['fallback']['on'] and s['fallbackAttr'] is None and count('hero-warrior-m-v3-sunset.webp') > before, s)
        ctx.close()

        # ── 6) 초기 화면 지연 → 400ms 안전망에 대체 sprite, 도착하면 정상 일러스트로 교체 ──
        ctx, pg = open_page({'hero-warrior-m-v3-sunset.webp': {'delay_ms': 900}})
        try:
            pg.wait_for_function("(() => { const s = window.__CSF.snapshot(); return s.fallback.on && s.fallback.nw > 0; })()", timeout=600)
        except Exception:
            pass
        s = snap(pg)  # 400ms 안전망 직후(900ms 도착 전) 즉시 확인
        chk('초기 900ms 지연: 400ms 안전망에서 대체 sprite 표시 · 빈 화면 없음 · data-hero 미기록',
            s['fallback']['on'] and s['fallback']['nw'] > 0 and s['hero'] is None and len(s['on']) == 0, s)
        try:
            wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M', timeout=3000)
        except Exception:
            pass
        s = snap(pg)
        chk('지연 일러스트 도착 후 정상 교체 · 대체 sprite 해제', s['hero'] == 'warrior:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-warrior-m-v3-sunset.webp' and not s['fallback']['on'] and s['fallbackAttr'] is None, s)
        ctx.close()

        # ── 7) 반례(DOT #8018613705 P0): warrior:M 표시 → 지연된 mage:F 요청 → warrior:M 재선택(조기 return) ──
        #    늦게 도착한 mage:F 가 화면을 뒤집지 않아야 한다(선택 = 실제 표시 = data-hero 일치).
        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        # 7a) 늦은 load(900ms, 400ms 안전망 경과 후) — 조기 return 후 도착해도 무시
        FAULTS['hero-mage-f-v3-sunset.webp'] = {'delay_ms': 900}
        before = count('hero-mage-f-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('mage', 'F')")
        pg.wait_for_timeout(80)
        pg.evaluate("window.__CSF.select('warrior', 'M')")  # 기존 표시 src 로 조기 return
        pg.wait_for_timeout(550)  # 400ms 안전망 경과 시점
        s = snap(pg)
        chk('재선택(조기 return) + 400ms 경과: warrior:M 유지 · data-hero warrior:M · 대체 이미지 없음',
            s['hero'] == 'warrior:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-warrior-m-v3-sunset.webp' and s['on'][0]['nw'] > 0
            and not s['fallback']['on'] and s['fallbackAttr'] is None, s)
        pg.wait_for_timeout(900)  # 늦은 mage:F 응답 도착 여유
        s = snap(pg)
        chk('재선택 후 늦게 온 mage:F load 무시 — 선택(warrior:M)·표시·data-hero 모두 warrior:M 유지',
            s['hero'] == 'warrior:M' and s['on'] == [{'id': s['on'][0]['id'], 'src': 'hero-warrior-m-v3-sunset.webp', 'nw': s['on'][0]['nw'], 'alt': s['on'][0]['alt']}]
            and s['on'][0]['nw'] > 0 and s['cls'] == 'warrior' and s['g'] == 'M' and not s['fallback']['on'] and s['fallbackAttr'] is None, s)
        chk('재선택 후에도 mage:F 요청 자체는 1회 발생(지연 요청이 있었음)', count('hero-mage-f-v3-sunset.webp') == before + 1, {'before': before, 'after': count('hero-mage-f-v3-sunset.webp')})
        # 조기 return 후 다음 새 선택은 정상 동작해야 한다(token 증가가 새 요청을 막지 않음)
        FAULTS.pop('hero-mage-f-v3-sunset.webp')
        pg.evaluate("window.__CSF.select('rogue', 'M')")
        try:
            wait_hero(pg, 'hero-rogue-m-v3-sunset.webp', 'rogue:M', timeout=3000)
        except Exception:
            pass
        s = snap(pg)
        chk('조기 return 이후 새 선택(rogue:M) 정상 교체', s['hero'] == 'rogue:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-rogue-m-v3-sunset.webp' and s['on'][0]['nw'] > 0, s)
        ctx.close()

        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        # 7b) 늦은 error(404 + 900ms) — 조기 return 후 도착해도 무시
        FAULTS['hero-mage-f-v3-sunset.webp'] = {'status': 404, 'delay_ms': 900}
        pg.evaluate("window.__CSF.select('mage', 'F')")
        pg.wait_for_timeout(80)
        pg.evaluate("window.__CSF.select('warrior', 'M')")
        pg.wait_for_timeout(1100)
        s = snap(pg)
        chk('재선택 후 늦게 온 mage:F error 무시 — warrior:M 유지 · 대체 이미지/빈 화면 없음',
            s['hero'] == 'warrior:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-warrior-m-v3-sunset.webp' and s['on'][0]['nw'] > 0
            and not s['fallback']['on'] and s['fallbackAttr'] is None, s)
        ctx.close()

        ctx, pg = open_page({})
        wait_hero(pg, 'hero-warrior-m-v3-sunset.webp', 'warrior:M')
        # 7c) 400ms 전(150ms)에 도착하는 늦은 load — 조기 return 직후라도 무시
        FAULTS['hero-mage-f-v3-sunset.webp'] = {'delay_ms': 150}
        pg.evaluate("window.__CSF.select('mage', 'F')")
        pg.wait_for_timeout(40)
        pg.evaluate("window.__CSF.select('warrior', 'M')")
        pg.wait_for_timeout(500)
        s = snap(pg)
        chk('재선택 후 400ms 전 도착한 mage:F load 무시 — warrior:M 유지 · 선택/표시 일치',
            s['hero'] == 'warrior:M' and len(s['on']) == 1 and s['on'][0]['src'] == 'hero-warrior-m-v3-sunset.webp' and s['on'][0]['nw'] > 0
            and s['cls'] == 'warrior' and s['g'] == 'M' and not s['fallback']['on'], s)
        ctx.close()

        # ── 8) 저장 분기(TITLE + savedExists=true) / 트레일러 모달 가드 — DOT #8034017797 ──
        # 8a) 저장 분기: 그룹·상세 컨테이너 inert + aria-hidden, 숨은 히트박스·직업·성별·모험 시작·뒤로 클릭/키보드 무시
        forbidden = {'warrior', 'mage', 'rogue', 'ranger', 'M', 'F', 'csStart', 'csBackGroup', 'csNameInput'}
        active_js = "(() => { const a = document.activeElement; return a ? (a.id || a.dataset.class || a.dataset.gender || a.tagName) : ''; })()"

        ctx, pg = open_page({}, query='?saved=1')
        pg.wait_for_timeout(200)
        s = snap(pg)
        gd = s['guards']
        chk('저장 분기: TITLE+savedExists=true → 분기 표시 · 그룹(1단계)·상세(2단계) inert+aria-hidden=true · [← 전체 보기] 숨김 · 분기 활성',
            gd['branchHidden'] is False and gd['branchInert'] is False and gd['branchAria'] == 'false'
            and gd['groupInert'] is True and gd['groupAria'] == 'true'
            and gd['selectInert'] is True and gd['selectAria'] == 'true' and gd['selectHidden'] is True and gd['backHidden'] is True, gd)
        pg.evaluate('window.__CSF.resetLog()')
        before = snap(pg)
        pg.evaluate("""() => {
          document.querySelector('.cs-g-hot[data-class=\"mage\"]').click();
          document.querySelector('.cs-class[data-class=\"rogue\"]').click();
          document.querySelector('.cs-gbtn[data-gender=\"F\"]').click();
          document.getElementById('csStart').click();
          document.getElementById('csBackGroup').click();
          const i = document.getElementById('csNameInput'); i.value = '해커'; i.dispatchEvent(new Event('input', { bubbles: true }));
          i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }""")
        pg.wait_for_timeout(250)
        after = snap(pg)
        log = pg.evaluate('window.__CSF.dispatches()')
        chk('저장 분기: 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기]·이름 입력 click/keydown 무시 — dispatch 0건 · stage=group · 분기 유지',
            log == [] and after['guards']['stage'] == 'group' and after['guards']['branchHidden'] is False
            and after['guards']['backHidden'] is True and after['guards']['selectHidden'] is True
            and after['cls'] == before['cls'] and after['g'] == before['g'] and after['guards']['groupInert'] and after['guards']['selectInert'],
            {'log': log, 'after': after['guards'], 'cls': after['cls'], 'g': after['g']})
        pg.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
        tabs = []
        for _ in range(5):
            pg.keyboard.press('Tab')
            tabs.append(pg.evaluate(active_js))
        chk('저장 분기: Tab 순서 — [이어하기]/[새 캐릭터] 도달 · 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기] 진입 0',
            'csContinue' in tabs and 'csNew' in tabs and not (set(tabs) & forbidden), tabs)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(150)
        esc = snap(pg)
        chk('저장 분기: Esc → 아무 동작 없음(분기 유지 · 트레일러 안 열림 · stage=group · dispatch 0)',
            esc['guards']['branchHidden'] is False and esc['guards']['trailerHidden'] is True and esc['guards']['stage'] == 'group'
            and pg.evaluate('window.__CSF.dispatches()') == [], esc['guards'])
        # [새 캐릭터] Enter → RESTART → 분기 닫힘 · 그룹 inert/aria-hidden 해제
        pg.focus('#csNew')
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(400)
        nb = snap(pg)
        ng = nb['guards']
        chk('저장 분기: [새 캐릭터] Enter → RESTART · 분기 닫힘 · 그룹 inert/aria-hidden 해제(aria-hidden=false) · 상세는 stage=group 이라 inert 유지',
            [x['type'] for x in pg.evaluate('window.__CSF.dispatches()')] == ['RESTART']
            and ng['branchHidden'] is True and ng['branchInert'] is True and ng['branchAria'] == 'true'
            and ng['groupInert'] is False and ng['groupAria'] == 'false'
            and ng['selectHidden'] is False and ng['selectInert'] is True and ng['selectAria'] == 'true', ng)
        pg.evaluate('window.__CSF.resetLog()')
        pg.evaluate("document.querySelector('.cs-g-hot[data-class=\"mage\"]').click()")
        pg.wait_for_timeout(200)
        det = snap(pg)
        dg = det['guards']
        chk('저장 분기 해제 후: 히트박스 click → SET_HERO_CLASS(mage) · stage=detail · [← 전체 보기] 표시/초점 · 상세 inert 해제 · 그룹 inert',
            any(x['type'] == 'SET_HERO_CLASS' and x['value'] == 'mage' for x in pg.evaluate('window.__CSF.dispatches()'))
            and dg['stage'] == 'detail' and det['cls'] == 'mage' and dg['backHidden'] is False
            and dg['selectInert'] is False and dg['selectAria'] == 'false' and dg['groupInert'] is True and dg['groupAria'] == 'true'
            and det['active'] == 'csBackGroup', {'gd': dg, 'active': det['active'], 'cls': det['cls']})
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(200)
        gb = snap(pg)
        gg = gb['guards']
        chk('상세에서 Esc → 1단계 복귀(group) · 그룹 inert 해제 · 상세 inert 설정 · 초점은 마법사 히트박스',
            gg['stage'] == 'group' and gg['groupInert'] is False and gg['groupAria'] == 'false'
            and gg['selectInert'] is True and gg['selectAria'] == 'true' and gb['active'] == 'mage', {'gd': gg, 'active': gb['active']})
        ctx.close()

        # 8b) 저장 분기 [이어하기] Enter → CONTINUE · 게임 진입
        ctx, pg = open_page({}, query='?saved=1')
        pg.wait_for_timeout(450)  # iOS bindTap 첫 탭 디바운스(350ms) 이후
        pg.evaluate('window.__CSF.resetLog()')
        pg.focus('#csContinue')
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(300)
        ctr = pg.evaluate("({log: window.__CSF.dispatches(), rootHidden: window.__CSF.snapshot().guards.rootHidden, phase: window.__CSF.state.phase})")
        chk('저장 분기: [이어하기] Enter → CONTINUE 디스패치 · 게임 진입(root 숨김, phase=DUNGEON) · SET_HERO_CLASS 등 오디스패치 0',
            [x['type'] for x in ctr['log']] == ['CONTINUE'] and ctr['rootHidden'] is True and ctr['phase'] == 'DUNGEON', ctr)
        ctx.close()

        # 8c) 트레일러 표시 중(1단계): 그룹·상세 inert + aria-hidden, 숨은 버튼 무시, Tab/Esc
        ctx, pg = open_page({})
        pg.wait_for_timeout(150)
        pg.evaluate('window.__CSF.resetLog()')
        pg.evaluate('window.__CSF.showTrailer()')
        pg.wait_for_timeout(200)
        ts = snap(pg)
        tg = ts['guards']
        chk('트레일러 표시 중: 모달 열림 · 그룹(1단계)·상세(2단계) inert+aria-hidden=true · [← 전체 보기] 숨김',
            tg['trailerHidden'] is False and tg['groupInert'] is True and tg['groupAria'] == 'true'
            and tg['selectInert'] is True and tg['selectAria'] == 'true' and tg['backHidden'] is True, tg)
        pg.evaluate("""() => {
          document.querySelector('.cs-g-hot[data-class=\"mage\"]').click();
          document.querySelector('.cs-class[data-class=\"rogue\"]').click();
          document.querySelector('.cs-gbtn[data-gender=\"F\"]').click();
          document.getElementById('csStart').click();
          document.getElementById('csBackGroup').click();
          const i = document.getElementById('csNameInput'); i.value = '해커'; i.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        pg.wait_for_timeout(200)
        ta = snap(pg)
        chk('트레일러 표시 중: 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기]·이름 입력 click 무시 — dispatch 0건 · stage=group · 트레일러 유지',
            pg.evaluate('window.__CSF.dispatches()') == [] and ta['guards']['stage'] == 'group' and ta['guards']['trailerHidden'] is False
            and ta['cls'] == 'warrior' and ta['g'] == 'M', {'gd': ta['guards'], 'cls': ta['cls'], 'g': ta['g']})
        hot_focus = pg.evaluate("(() => { const b = document.querySelector('.cs-g-hot[data-class=\"mage\"]'); b.focus(); return document.activeElement === b; })()")
        pg.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
        tabs = []
        for _ in range(5):
            pg.keyboard.press('Tab')
            tabs.append(pg.evaluate(active_js))
        chk('트레일러 표시 중: inert 히트박스 focus() 무시 · Tab 으로 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기] 초점 이동 0',
            (not hot_focus) and not (set(tabs) & forbidden), {'hot_focus': hot_focus, 'tabs': tabs})
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(200)
        te = snap(pg)
        eg = te['guards']
        chk('트레일러에서 Esc → 모달 닫힘 · 그룹 inert/aria-hidden 해제 · 상세는 stage=group 이라 inert 유지',
            eg['trailerHidden'] is True and eg['groupInert'] is False and eg['groupAria'] == 'false'
            and eg['selectInert'] is True and eg['selectAria'] == 'true', eg)
        # 닫힌 뒤에는 히트박스 Enter 로 정상 진입
        pg.focus('.cs-g-hot[data-class="mage"]')
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(200)
        tk = snap(pg)
        chk('트레일러 닫힘 후: 히트박스 Enter → 2단계 상세 진입(mage) · [← 전체 보기] 초점',
            tk['guards']['stage'] == 'detail' and tk['cls'] == 'mage' and tk['guards']['backHidden'] is False and tk['active'] == 'csBackGroup', {'gd': tk['guards'], 'cls': tk['cls'], 'active': tk['active']})
        ctx.close()

        # 8d) 트레일러 표시 중(2단계 상세): 상세·그룹 inert, 숨은 직업/성별/모험 시작/뒤로 무시, Esc로 닫힘
        ctx, pg = open_page({})
        pg.wait_for_timeout(450)  # iOS bindTap 첫 탭 디바운스(350ms) 이후
        pg.evaluate("document.querySelector('.cs-g-hot[data-class=\"rogue\"]').click()")
        pg.wait_for_timeout(150)
        pg.evaluate('window.__CSF.resetLog()')
        pg.evaluate('window.__CSF.showTrailer()')
        pg.wait_for_timeout(200)
        dt = snap(pg)
        dg = dt['guards']
        chk('2단계 상세 + 트레일러 표시 중: 상세·그룹 inert+aria-hidden=true · [← 전체 보기] 숨김',
            dg['stage'] == 'detail' and dg['trailerHidden'] is False and dg['selectInert'] is True and dg['selectAria'] == 'true'
            and dg['groupInert'] is True and dg['groupAria'] == 'true' and dg['backHidden'] is True, dg)
        pg.evaluate("""() => {
          document.querySelector('.cs-class[data-class=\"warrior\"]').click();
          document.querySelector('.cs-gbtn[data-gender=\"F\"]').click();
          document.getElementById('csStart').click();
          document.getElementById('csBackGroup').click();
          const i = document.getElementById('csNameInput'); i.value = '해커'; i.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        pg.wait_for_timeout(200)
        da = snap(pg)
        chk('2단계 + 트레일러 표시 중: 숨은 직업·성별·[모험 시작]·[← 전체 보기]·이름 입력 click 무시 — dispatch 0건 · rogue:M 유지',
            pg.evaluate('window.__CSF.dispatches()') == [] and da['cls'] == 'rogue' and da['g'] == 'M'
            and da['guards']['stage'] == 'detail' and da['guards']['backHidden'] is True, {'gd': da['guards'], 'cls': da['cls'], 'g': da['g']})
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(200)
        dr = snap(pg)
        rg = dr['guards']
        chk('2단계 + 트레일러 Esc → 모달 닫힘 · 상세 inert 해제 · [← 전체 보기] 다시 표시 · 그룹 inert 유지',
            rg['trailerHidden'] is True and rg['stage'] == 'detail' and rg['selectInert'] is False and rg['selectAria'] == 'false'
            and rg['groupInert'] is True and rg['groupAria'] == 'true' and rg['backHidden'] is False, rg)
        ctx.close()

        # 8e) 1단계 키아트 로드 실패 — 4직업 버튼의 명시적 이름(aria-label + 텍스트) 유지 · 배지 상시 표시 · 선택 가능
        ctx, pg = open_page({}, query='?imgfail=1')
        try:
            pg.wait_for_function("document.getElementById('csGroup').classList.contains('is-img-error')", timeout=4000)
        except Exception:
            pass
        pg.wait_for_timeout(350)
        im = pg.evaluate("""() => {
          const g = document.getElementById('csGroup');
          const hots = [...document.querySelectorAll('.cs-g-hot')].map((b) => ({
            cls: b.dataset.class, aria: b.getAttribute('aria-label') || '', text: (b.textContent || '').replace(/\\s+/g, ' ').trim(),
            op: parseFloat(getComputedStyle(b.querySelector('.cs-g-badge')).opacity),
          }));
          return {imgErr: g.classList.contains('is-img-error'), attr: g.getAttribute('data-img-error'), hots};
        }""")
        names = {'warrior': '전사', 'mage': '마법사', 'rogue': '암살자', 'ranger': '궁수'}
        chk('그룹 이미지 로드 실패 시: is-img-error 표시 · 4직업 버튼 모두 aria-label+텍스트 이름 유지 · 이름 배지 상시 표시(opacity>0.9)',
            im['imgErr'] and im['attr'] == '1' and len(im['hots']) == 4
            and all(names[h['cls']] in h['aria'] and names[h['cls']] in h['text'] and h['op'] > 0.9 for h in im['hots']), im)
        pg.evaluate("document.querySelector('.cs-g-hot[data-class=\"mage\"]').click()")
        pg.wait_for_timeout(200)
        ig = snap(pg)
        chk('그룹 이미지 실패 상태에서도 히트박스 click → 2단계 상세 진입 가능(SET_HERO_CLASS mage)',
            ig['guards']['stage'] == 'detail' and ig['cls'] == 'mage', {'gd': ig['guards'], 'cls': ig['cls']})
        ctx.close()

        browser.close()
    srv.shutdown()
    failed = [c for c in checks if not c[1]]
    print(f'TOTAL {len(checks) - len(failed)}/{len(checks)} PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
