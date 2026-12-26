#!/usr/bin/env python3
"""🔗 통합 진입 흐름 E2E — index.html(트레일러 → 노을 절벽 → 오두막 영화 프롤로그) → act1.html(오두막 실내 → 상자 → 회상 훅 → 유품 → 문 → 마을)

  python3 medieval-guild/qa/test_unified_entry_flow.py

검증:
  A) 데스크톱 1280×720 — index.html 첫 접속:
     0) 트레일러 Skip → 1) 노을 절벽 4직업 → 2) 상세(마법사 · ♀ · 이름 '별빛') → [시작하기]
     → 3) #ov-cabin: "등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다." 서사 유지 · **Lv 1 유품 수령 카드 없음**
     → [모험 시작] → act1.html?class=mage&gender=f&name=별빛
     → A1 부트: classId=mage · gender=f · heroName=별빛 · 오두막 실내 · 유품 미수령
     → 실제 이동으로 참나무 상자 앞까지 걸어감 → E 상호작용 → 내장 1.5초 정적 회상 연출("등불이 꺼져 가던 밤, 오두막엔 오래된 편지와 상자 하나만 남았다." · Skip · 진행 바)
     → 자동 종료 → `Lv 1 아버지의 유품` 팝업(금 간 참나무 지팡이 · 판매 불가) → [유품 받아 들다] → Lv 1 유품 획득
     → 나무 문 열기 → 통과 → 고향 마을(outdoor) · v89 HUD overlaps=[] · console/page/http 에러 0 · act1 미디어 요청 0
  B) 데스크톱 — 오두막 Skip 경로: 궁수 ♂ '아셀' → [Skip] → act1.html?class=ranger&gender=m&name=아셀 · 유품 미수령 실내 시작
  C) 모바일 가로 844×390 (Android UA · touch): 전사 ♀ '루나' → [모험 시작] → act1 실내 · 상자 → 회상 Skip 탭 → 유품 → 문 → 마을
  D) 회상 훅 계약 — window.ACT1_HOOKS.playFatherFlashback:
     D1) 콜백형(done) 훅: 상자 열림 → 내장 연출 없이 훅 먼저 실행 → done() 후에만 유품 팝업(컷신 정보 classId·gender·heroName 전달)
     D2) Promise형 훅: resolve 후에만 팝업
     D3) 훅 예외 → 내장 1.5초 정적 연출로 폴백 → 팝업
  E) URL 파라미터 방어 — 잘못된 class/gender/name(태그·13자+) → warrior/m · 태그 제거 · 12자 제한 · 기본값 '아셀'
  F) prefers-reduced-motion — 회상 Skip 즉시 팝업(페이드 0)

출력: /workspace/downloads/unified-e2e-*.png
"""
import functools
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import time
import urllib.parse

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.environ.get('UNIFIED_OUT', '/workspace/downloads')
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
             '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
os.makedirs(OUT, exist_ok=True)

EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u26FF\uFE0F]')
HEIRLOOM = {
    'warrior': {'name': '녹슨 아버지의 쇠검', 'desc': '오두막 참나무 상자에 남겨진 낡은 검. 날은 무디고 녹이 슬었지만, 자루를 쥐면 이상할 만큼 손에 익숙하다.'},
    'mage': {'name': '금 간 참나무 지팡이', 'desc': '오두막 벽에 기대 놓았던 옛 지팡이. 금이 간 수정 끝에서 희미한 온기가 식지 않고 남았다.'},
    'rogue': {'name': '이빨 나간 쌍단검', 'desc': '낡은 천에 감싸 숨겨 두었던 쌍단검. 손잡이 가죽은 닳았지만 무게중심이 기묘하게 맞는다.'},
    'ranger': {'name': '느슨한 사냥 나무활', 'desc': '세월을 버틴 묵은 주목나무 활. 시위는 느슨해졌으나 당길 때마다 숲바람이 귓가를 스친다.'},
}
RESULTS = []


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'   # keep-alive — HTTP/1.0 연결 종료 경쟁으로 인한 간헐적 ERR_EMPTY_RESPONSE 방지
    timeout = 5.0

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server():
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def record(case, ok, detail=''):
    ok = bool(ok)
    RESULTS.append({'case': case, 'ok': ok, 'detail': str(detail)[:400]})
    print(('PASS' if ok else 'FAIL') + ' [' + case + '] ' + str(detail)[:300], flush=True)


def track_errors(pg, bucket):
    bucket.setdefault('media', [])

    def console_msg(m):
        if m.type == 'error':
            bucket['console'].append(m.text[:240])
    pg.on('console', console_msg)
    pg.on('pageerror', lambda e: bucket['page'].append(str(e)[:240]))

    def resp(r):
        try:
            if r.status >= 400 and 'favicon' not in r.url:
                bucket['http'].append(str(r.status) + ' ' + r.url[-100:])
        except Exception:
            pass
    pg.on('response', resp)

    def reqfail(r):
        if 'favicon' in r.url:
            return
        # 브라우저가 페이지 이동 시 진행 중이던 서브리소스 요청을 정상 중단(ERR_ABORTED)하는 것은 실패가 아니다.
        # (index.html 오프닝 트레일러 range 요청 · E) 파라미터 방어의 연속 goto 중 3D 기사 리그 GLB 로드 등)
        if 'ERR_ABORTED' in str(r.failure or ''):
            if 'opening-trailer.mp4' in r.url:
                bucket.setdefault('aborted_trailer', []).append(1)
            return
        bucket['http'].append('FAILED ' + r.url[-100:])
    pg.on('requestfailed', reqfail)

    def req(r):
        try:
            if r.resource_type == 'media' or re.search(r'\.(mp4|webm|m4v|mov)(\?|$)', r.url, re.I):
                bucket['media'].append(r.url.split('/')[-1])
        except Exception:
            pass
    pg.on('request', req)


def errs_zero(bucket):
    return not bucket['console'] and not bucket['page'] and not bucket['http']


def shot(pg, name):
    path = os.path.join(OUT, name)
    try:
        pg.screenshot(path=path)
        return path
    except Exception as e:
        return 'shot-fail:' + str(e)


# ── 노을 절벽 선택 공통 ──────────────────────────────────────────────────────
def pick_hero_on_cliff(pg, cls, gender, name, touch=False):
    """index.html 노을 절벽 1단계(단체) → 2단계(상세) → 직업/성별/이름 → [시작하기] → #ov-cabin."""
    pg.wait_for_function("() => document.getElementById('charSelect') && !document.getElementById('charSelect').hidden && window.__v2.charStage === 'group'", timeout=15000)
    tap = pg.tap if touch else (lambda sel, **kw: pg.click(sel, **kw))
    tap('.cs-g-hot[data-class="%s"]' % cls, force=True)
    pg.wait_for_function("() => window.__v2.charStage === 'detail'", timeout=8000)
    pg.wait_for_timeout(430)  # 탭 디바운스(350ms)
    tap('.cs-gbtn[data-gender="F"]' if gender == 'F' else '.cs-gbtn[data-gender="M"]')
    pg.wait_for_timeout(120)
    pg.fill('#csNameInput', name)
    pg.wait_for_timeout(120)
    tap('#csStart')
    pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000)


CABIN_CHECK_JS = r"""() => {
  const c = document.getElementById('ov-cabin');
  const txt = c ? c.textContent : '';
  return {
    hidden: c ? c.hidden : true,
    isOn: c ? c.classList.contains('is-on') : false,
    line1: document.getElementById('cabinLine1') ? document.getElementById('cabinLine1').textContent.trim() : '',
    line2: document.getElementById('cabinLine2') ? document.getElementById('cabinLine2').textContent.trim() : '',
    kicker: c ? (c.querySelector('.cabin-kicker') ? c.querySelector('.cabin-kicker').textContent.replace(/\s+/g,' ').trim() : '') : '',
    hasCard: !!document.getElementById('cabinCard'),
    hasOldCardIds: ['cabinIco','cabinHeirloomName','cabinHeirloomDesc','cabinHeirloomNote'].filter(id => document.getElementById(id)).length,
    hasGo: !!document.getElementById('cabinGo'),
    prematureClaimText: /아버지의 유품 수령|유품 수령|판매 불가|Lv\s*1/.test(txt),
    claimWords: /판매 불가|Lv\s*1|녹슨 아버지의 쇠검|금 간 참나무 지팡이|이빨 나간 쌍단검|느슨한 사냥 나무활/.test(txt),
    skipText: document.getElementById('cabinSkip') ? document.getElementById('cabinSkip').textContent.replace(/\s+/g,' ').trim() : '',
    bar: !!document.getElementById('cabinBar'),
    heroName: c ? c.dataset.heroName : '',
    cls: c ? c.dataset.class : '',
    skipInside: (() => { const s = document.getElementById('cabinSkip'); if (!s) return false; const r = s.getBoundingClientRect(); return r.width >= 40 && r.height >= 34 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })(),
    allText: txt.replace(/\s+/g, ' ')
  };
}"""


def finish_wake(pg, via='qa'):
    """① 침대 기상 클로즈업이 아직 진행 중이면 즉시 스킵하고, 끝난 상태를 보장한다."""
    pg.evaluate("(v) => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake(v); }", via)
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=8000)
    pg.wait_for_timeout(250)


def trigger_chest_cinema_approach(pg, timeout=15000):
    """② 상자 쪽으로 걸어가 바라보면 상자 클로즈업 → 20초 회상 시네마가 자동으로 시작된다. (상자 방향으로 실제 이동)"""
    pg.evaluate("""() => { const p = window.A1.player; const c = window.Act1Config.WORLD.cabin.chest; const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz) || 1; window.A1.setMoveVector(dx / d, dz / d); }""")
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=timeout)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    return pg.evaluate("() => window.A1.opening().chestCinema")


def wait_cinema_return(pg, timeout=20000):
    """회상 종료/건너뛰기 → 상자 앞 복귀 완료까지."""
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=timeout)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=timeout)
    pg.wait_for_timeout(300)


def url_params(pg):
    u = urllib.parse.urlparse(pg.url)
    q = urllib.parse.parse_qs(u.query)
    return u.path, {k: v[0] for k, v in q.items()}


# ── act1 공통: 실제 이동으로 상자까지 걸어가기 ──────────────────────────────
def walk_to_chest(pg):
    pg.evaluate("() => window.A1.setMoveVector(0, -1)")
    ok = False
    for _ in range(60):
        pg.wait_for_timeout(100)
        st = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pos: window.A1.debugState().playerPos })")
        if st['tgt'] == 'chest':
            ok = True
            break
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(250)
    return ok


def flash_ui_JS(vw, vh):
    return r"""([vw, vh]) => {
  const box = document.getElementById('a1Flash');
  const s = document.getElementById('a1FlashSkip'), b = document.getElementById('a1FlashBar');
  const within = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1; };
  const line = document.getElementById('a1FlashLine'), sub = document.getElementById('a1FlashSub');
  return {
    visible: !box.classList.contains('a1-hidden') && box.classList.contains('is-on'),
    line: line ? line.textContent.trim() : '', sub: sub ? sub.textContent.trim() : '',
    skipIn: within(s), skipText: s.textContent.replace(/\s+/g,' ').trim(),
    bar: b ? b.style.width : '', barEl: !!b,
    videoCount: document.querySelectorAll('#a1Flash video').length,
    lineFont: line ? getComputedStyle(line).fontSize : '', lineColor: line ? getComputedStyle(line).color : '',
    lineFits: (() => { const r = line.getBoundingClientRect(); return r.left >= 0 && r.right <= vw && r.top >= 0 && r.bottom <= vh; })()
  };
}"""


POPUP_JS = r"""() => {
  const p = document.getElementById('a1ItemPop');
  const r = p.querySelector('.a1-item-card').getBoundingClientRect();
  return {
    visible: !p.classList.contains('a1-hidden'),
    text: p.textContent.replace(/\s+/g, ' ').trim(),
    rarity: p.querySelector('.rarity') ? p.querySelector('.rarity').textContent.replace(/\s+/g, ' ').trim() : '',
    name: document.getElementById('popName').textContent.trim(),
    desc: document.getElementById('popDesc').textContent.trim(),
    unsell: p.querySelector('.unsell') ? p.querySelector('.unsell').textContent.trim() : '',
    okText: document.getElementById('popOk').textContent.trim(),
    fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1
  };
}"""


def wait_act1_booted(pg, timeout=90000):
    pg.wait_for_function("() => window.A1 && window.A1.booted === true", timeout=timeout)
    pg.wait_for_timeout(700)


HUD_JS = r"""() => {
  const $ = (id) => document.getElementById(id);
  const all = Array.from(document.querySelectorAll('[id*="minimap" i], [class*="minimap" i]'));
  const roots = all.filter(e => !all.some(o => o !== e && o.contains(e)));
  const cv = $('a1MinimapCv');
  let px = 0; try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) px++; } catch (e) {}
  const st = window.A1.debugState();
  const belt = Array.from(document.querySelectorAll('body *')).filter(e => { const t = (e.textContent || '').trim(); if (!/^[ZXCV]$/.test(t)) return false; const r = e.getBoundingClientRect(); return r.width >= 24 && r.height >= 24; }).length;
  return { roots: roots.map(e => e.id || e.className), canvas: document.querySelectorAll('#a1Minimap canvas, canvas[id*="minimap" i]').length,
           mmDrawn: px, belt: belt, layout: window.A1.checkLayout(), flash: st.flashback };
}"""


# ═══════════════════════════════ A) 데스크톱 통합 흐름 ═══════════════════════
def run_desktop(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        r = pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        record('A.index-200', r.status == 200, 'status=%d' % r.status)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'trailer'", timeout=15000)
        pg.wait_for_timeout(500)
        record('A.trailer-first', pg.evaluate("() => ({ phase: window.__v2.phase, open: window.__v2.state().trailerOpen, skip: !!document.getElementById('trailerSkip') })"),
               '첫 접속 트레일러 표시')
        pg.click('#trailerSkip')
        pg.wait_for_function("() => window.__v2.phase === 'charselect' && window.__v2.charStage === 'group'", timeout=8000)
        pg.wait_for_timeout(700)

        # 2단계 상세 — 마법사 · ♀ · '별빛'
        pick_hero_on_cliff(pg, 'mage', 'F', '별빛')
        record('A.cliff-pick', pg.evaluate("() => ({ pick: window.__v2.pickId, gender: window.__v2.gender, name: window.__v2.heroName })"),
               '노을 절벽에서 마법사 · ♀ · 별빛 선택')

        # 3단계 #ov-cabin — 유품 수령 카드 없음 · 서사 유지
        pg.wait_for_timeout(600)
        cb = pg.evaluate(CABIN_CHECK_JS)
        record('A.cabin-cinematic', (not cb['hidden']) and cb['isOn'] and ('등불이 꺼져 가던 밤' in cb['line1'] and '편지' in cb['line1'] and '상자' in cb['line1']) and '참나무 상자' in cb['line2'] and cb['cls'] == 'mage' and cb['heroName'] == '별빛',
               json.dumps({k: cb[k] for k in ('hidden', 'isOn', 'line1', 'line2', 'cls', 'heroName')}, ensure_ascii=False))
        record('A.cabin-no-premature-claim', (not cb['hasCard']) and cb['hasOldCardIds'] == 0 and (not cb['prematureClaimText']) and (not cb['claimWords']),
               '카드 존재=%s 구 카드ID=%d 유품문구=%s — %s' % (cb['hasCard'], cb['hasOldCardIds'], cb['prematureClaimText'], cb['allText'][:140]))
        record('A.cabin-prologue-ui', cb['hasGo'] is False and '모험 시작' not in cb['allText'] and cb['kicker'] == '프롤로그 · 오래된 오두막' and cb['skipText'].startswith('건너뛰기') and 'Skip' not in cb['skipText'] and cb['skipInside'] and cb['bar'],
               '모험 시작 버튼 없음=%s · 머리말=%s · 건너뛰기=%s · 진행바=%s · 뷰포트 안=%s' % (not cb['hasGo'], cb['kicker'], cb['skipText'], cb['bar'], cb['skipInside']))
        shot(pg, 'unified-e2e-cabin-desktop.png')
        record('A.errors-before-nav', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])

        # 버튼 없이 7초 재생 → 자동 페이드아웃 → act1.html?class=mage&gender=f&name=별빛
        auto_meta = pg.evaluate("() => ({ cabinAutoMs: window.__v2.state().cabinAutoMs, bar: document.getElementById('cabinBar') ? document.getElementById('cabinBar').style.width : null })")
        t_auto = time.time()
        with pg.expect_navigation(url=re.compile(r'.*/medieval-guild/act1\.html\?.*'), timeout=30000):
            pass
        auto_dt = time.time() - t_auto
        record('A.cabin-auto-advance', 4.0 <= auto_dt <= 22.0 and auto_meta['cabinAutoMs'] == 7000, '모험 시작 버튼 없이 %.1f초 뒤 자동 페이드아웃으로 오두막(act1.html) 진입 (프롤로그 재생 %.1f초)' % (auto_dt, auto_meta['cabinAutoMs'] / 1000.0))
        path, q = url_params(pg)
        record('A.nav-url', path.endswith('/medieval-guild/act1.html') and q.get('class') == 'mage' and q.get('gender') == 'f' and q.get('name') == '별빛',
               'act1 URL 쿼리 class=%s gender=%s name=%s' % (q.get('class'), q.get('gender'), q.get('name')))
        wait_act1_booted(pg)
        st = pg.evaluate("() => window.A1.debugState()")
        fig = pg.evaluate("() => ({ g: window.A1.player.fig && window.A1.player.fig.userData.gender, hair: !!(window.A1.player.fig && window.A1.player.fig.userData.hair) })")
        record('A.act1-boot-params', st['booted'] and st['classId'] == 'mage' and st['className'] == '마법사' and st['gender'] == 'f' and st['heroName'] == '별빛' and st['mode'] == 'indoor' and st['zone'] == 'cabin',
               json.dumps({k: st[k] for k in ('classId', 'className', 'gender', 'heroName', 'mode', 'zone')}, ensure_ascii=False))
        record('A.act1-figure-gender', fig['g'] == 'f' and fig['hair'], '캐릭터 성별 실루엣=%s hair=%s' % (fig['g'], fig['hair']))
        # ① 침대 기상 클로즈업 — boot 직후에는 침대 위 누운 자세로 wake 진행 중
        wk0 = pg.evaluate("() => ({ op: window.A1.opening(), pos: window.A1.debugState().playerPos, dummyVis: window.A1.debugState().hero.dummyVisible, heroReady: window.A1.debugState().hero.ready })")
        record('A.act1-wake-closeup', wk0['op']['wake']['active'] is True and wk0['op']['phase'] == 'wake' and abs(wk0['pos']['x'] - 2.325) < 0.05 and abs(wk0['pos']['z'] + 0.52) < 0.05,
               'boot 직후 침대 기상 클로즈업 진행 중 active=%s phase=%s pos=%s dur=%.1fs (확장 침대 lie 2.325,−0.52)' % (wk0['op']['wake']['active'], wk0['op']['phase'], wk0['pos'], wk0['op']['wake']['dur']))
        # 2026-12-26 IMG_3634 ③ — 기상 컷신 동안 전투 HUD·영역 배너·프롬프트 숨김
        wk_hud = pg.evaluate("() => ({ cls: document.body.className, hidden: window.A1.opening().wake.hudHidden, hud: +getComputedStyle(document.getElementById('hud-v3-root')).opacity, zone: +getComputedStyle(document.getElementById('a1Zone')).opacity, prompt: +getComputedStyle(document.getElementById('a1Prompt')).opacity })")
        record('A.act1-wake-hud-hidden', 'a1-wake-cine' in wk_hud['cls'] and wk_hud['hidden'] is True and wk_hud['hud'] == 0 and wk_hud['zone'] == 0 and wk_hud['prompt'] == 0,
               '기상 컷신 중 HUD 숨김 class=%s hud=%s zone=%s prompt=%s' % (wk_hud['cls'], wk_hud['hud'], wk_hud['zone'], wk_hud['prompt']))
        record('A.act1-dummy-hidden', wk0['dummyVis'] is False and wk0['heroReady'] is True, '회색 절차 더미(도형 인형) 표시=%s · 실제 Mixamo 주인공 준비=%s' % (wk0['dummyVis'], wk0['heroReady']))
        shot(pg, 'unified-e2e-wake-closeup-desktop.png')
        pg.wait_for_function("() => window.A1.opening().wake.done === true && window.A1.opening().wake.active === false", timeout=30000)
        pg.wait_for_timeout(250)
        wkd = pg.evaluate("() => ({ op: window.A1.opening(), pos: window.A1.debugState().playerPos, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim(), dummyVis: window.A1.debugState().hero.dummyVisible })")
        record('A.act1-wake-stand-by-bed', wkd['op']['wake']['done'] and wkd['op']['wake']['skipped'] is False and abs(wkd['pos']['x'] - 1.20) < 0.06 and abs(wkd['pos']['z'] - 0.00) < 0.06 and wkd['op']['phase'] == 'free' and wkd['dummyVis'] is False and wkd['op']['wake'].get('hudHidden') is False,
               '기상 연출 자동 종료 → 침대 옆 직립 자세 pos=%s skipped=%s phase=%s 더미=%s hudHidden=%s' % (wkd['pos'], wkd['op']['wake']['skipped'], wkd['op']['phase'], wkd['dummyVis'], wkd['op']['wake'].get('hudHidden')))
        record('A.act1-start-no-heirloom', st['heirloom'] is None and st['quests'][0]['done'] is False and st['indoor']['chestDone'] is False and st['indoor']['doorOpen'] is False,
               '유품 없이 상자 미개봉 오두막 실내 시작 (heirloom=%s q1=%s)' % (st['heirloom'], st['quests'][0]['done']))
        record('A.act1-spawn-cabin', abs(wkd['pos']['x'] - 1.20) < 0.6 and abs(wkd['pos']['z'] - 0.00) < 0.6,
               'spawn=%s (오두막 침대 옆 — 상자 쪽을 바라봄)' % wkd['pos'])
        ui = pg.evaluate("() => ({ hero: document.getElementById('a1HeroName').textContent, gender: document.getElementById('a1Gender').textContent, bodyName: document.body.dataset.heroName, bodyG: document.body.dataset.gender, cls: document.getElementById('a1ClassName').textContent, weap: document.getElementById('a1WeapName').textContent, hook: typeof (window.ACT1_HOOKS && window.ACT1_HOOKS.playFatherFlashback), hookObj: !!window.ACT1_HOOKS, hookSrc: String((window.ACT1_HOOKS && window.ACT1_HOOKS.flashbackVideoSrc) || ''), goddessHookSlot: 'playGoddessDescent' in (window.ACT1_HOOKS || {}), goddessHook: typeof (window.ACT1_HOOKS && window.ACT1_HOOKS.playGoddessDescent), goddessVideo: String((window.ACT1_HOOKS && window.ACT1_HOOKS.goddessDescentVideoSrc) || ''), qbox: !!document.getElementById('a1HudV3') && !!document.getElementById('a1QuestToggle') && !!window.A1Hud })")
        record('A.act1-hero-ui', ui['hero'] == '별빛' and ui['gender'] == '여성' and ui['bodyName'] == '별빛' and ui['bodyG'] == 'f' and ui['cls'] == '마법사' and ui['weap'] == HEIRLOOM['mage']['name'],
               json.dumps(ui, ensure_ascii=False))
        record('A.act1-hook-global', ui['hookObj'] and ui['hook'] == 'function' and ui['hookSrc'].endswith('assets/video/father-flashback.mp4'), 'window.ACT1_HOOKS.playFatherFlashback=%s · 회상 영상=%s (뮤즈 시네마 영상 배선)' % (ui['hook'], ui['hookSrc']))
        record('A.act1-goddess-hook', ui['goddessHookSlot'] and ui['goddessHook'] == 'function' and ui['goddessVideo'].endswith('assets/video/goddess-descent.mp4') and ui['qbox'],
               'window.ACT1_HOOKS.playGoddessDescent=%s(승인 강림 시네마 · 자동 1회) · 영상=%s · HUD v3(우상단 퀘스트 1줄 스트립)=%s' % (ui['goddessHook'], ui['goddessVideo'], ui['qbox']))
        try:
            pg.wait_for_function("() => { const c = window.A1.debugState().cabin; return !!(c && c.ready === true); }", timeout=25000)
        except Exception as e:
            print('cabin wait timeout: %s' % e, flush=True)
        cab = pg.evaluate("() => window.A1.debugState().cabin")
        record('A.act1-cabin-darkengine', cab['ready'] is True and cab['moduleId'] == 'act1_cabin_interior_darkengine' and cab['colliders'] == 13 and cab['active'] is True and not cab['error'],
               '다크엔진 3D 오두막 실내(PR #757) ready=%s module=%s colliders=%s(침대 2원 확장) triangles=%s' % (cab['ready'], cab['moduleId'], cab['colliders'], (cab['stats'] or {}).get('triangles')))
        bed = ((cab.get('anchors') or {}).get('bed') or {})
        record('A.act1-cabin-bed-expanded', abs(bed.get('length', 0) - 2.52) < 0.005 and abs(bed.get('width', 0) - 1.36) < 0.005 and abs((bed.get('lie') or {}).get('z', 0) + 0.52) < 0.005 and abs((bed.get('wake') or {}).get('x', 0) - 1.20) < 0.005 and abs((bed.get('wake') or {}).get('z', 1) - 0.00) < 0.005,
               '침대 확장 기준표 length=%s width=%s lie=%s wake=%s (IMG_3634 "침대가 작아")' % (bed.get('length'), bed.get('width'), bed.get('lie'), bed.get('wake')))
        hud = pg.evaluate(HUD_JS)
        # v4 — 맨몸 출발 · 직립 대기 · 7곡 BGM/음소거 · 하단 중앙 EXP 바
        try:
            pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=60000)
        except Exception as e:
            print('unified hero ready timeout: %s' % e, flush=True)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.stand && s.stand.blend >= 0.9; }", timeout=15000)
        v4a = pg.evaluate("""() => { const s = window.A1.debugState(); const a = s.audio || {}; const eb = document.getElementById('a1ExpBar').getBoundingClientRect(); const bar = document.getElementById('barExp').getBoundingClientRect(); return { armed: s.armed, swordVis: s.hero.swordVisible, shieldVis: s.hero.shieldVisible, capeVis: s.hero.capeVisible, proc: s.weapon.procVisible, eq: s.equipped, stand: s.stand.pose, blend: s.stand.blend, clip: s.hero.clip, muted: a.muted, current: a.current, paused: a.playing && a.playing.paused, src: a.playing && a.playing.src, tracks: a.trackIds, muteBtn: !!document.getElementById('a1HudV3'), expCx: (bar.left + bar.right) / 2, expBy: bar.bottom, expH: bar.height, expW: bar.width, vw: innerWidth, vh: innerHeight, curve: window.Act1Config.EXP_TO_NEXT[0] }; }""")
        record('A.act1-v4-unarmed-stand', v4a['armed'] is False and v4a['swordVis'] is False and v4a['shieldVis'] is False and v4a['capeVis'] is False and v4a['proc'] is False and v4a['stand'] == 'stand' and v4a['clip'] == 'Mx_Idle',
               '초기 장비 천옷만(검·방패·망토 3D 숨김 armed=%s sword=%s shield=%s cape=%s) · 평화 구역 직립 대기 pose=%s blend=%s' % (v4a['armed'], v4a['swordVis'], v4a['shieldVis'], v4a['capeVis'], v4a['stand'], v4a['blend']))
        eq0 = v4a.get('eq') or {}
        record('A.act1-v4-equip-cloth-3', (eq0.get('armor') or {}).get('id') == 'cloth_top' and (eq0.get('pants') or {}).get('id') == 'cloth_pants' and (eq0.get('boots') or {}).get('id') == 'cloth_boots' and all(eq0.get(k) is None for k in ('helm', 'cape', 'gloves', 'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2')),
               '초기 장비 3종: %s · %s · %s · 나머지 9슬롯 빈 슬롯' % ((eq0.get('armor') or {}).get('name'), (eq0.get('pants') or {}).get('name'), (eq0.get('boots') or {}).get('name')))
        record('A.act1-v4-audio-exp', v4a['muteBtn'] and len(v4a['tracks'] or []) == 8 and v4a['current'] in ('village', 'village-night') and v4a['paused'] is False and (v4a['src'] or '').startswith('bgm-act1-village') and abs(v4a['expCx'] - v4a['vw'] / 2) <= 2 and abs(v4a['expBy'] - v4a['vh']) <= 0.8 and 3 <= v4a['expH'] <= 5 and abs(v4a['expW'] - v4a['vw']) <= 1 and v4a['curve'] == 60,
               'BGM %s 재생(src=%s paused=%s) · 음소거 버튼=%s · EXP 바 하단 중앙(중심 %.0f/%.0f bottom %.0f 높이 %.0fpx) · expToNext[0]=%s' % (v4a['current'], v4a['src'], v4a['paused'], v4a['muteBtn'], v4a['expCx'], v4a['vw'] / 2, v4a['expBy'], v4a['expH'], v4a['curve']))
        # HUD v3 — 음소거 토글은 우상단 4번째 실버 아이콘(☰ 메뉴) 팝오버 안 '소리 끄기/켜기' 버튼
        pg.evaluate("() => window.A1.toggleMenu('menu')")
        pg.wait_for_timeout(220)
        v4m0 = pg.evaluate("() => { const p = document.getElementById('a1MenuPop'); const b = document.getElementById('a1MpSoundBtn'); return { open: window.A1.menuState().open, vis: !p.classList.contains('a1-hidden'), btn: b ? b.textContent.trim() : null, hasSkills: p.textContent.indexOf('기본 공격') >= 0, hasSound: p.textContent.indexOf('사운드') >= 0 }; }")
        pg.evaluate("() => document.getElementById('a1MpSoundBtn').click()")
        pg.wait_for_timeout(250)
        v4m = pg.evaluate("() => { const a = window.Act1Audio.debugState(); const b = document.getElementById('a1MpSoundBtn'); return { muted: a.muted, paused: a.playing.paused, label: b ? b.textContent.trim() : null, txt: document.getElementById('a1MenuPop').textContent.indexOf('꺼짐') >= 0 }; }")
        pg.evaluate("() => document.getElementById('a1MpSoundBtn').click()")
        pg.wait_for_timeout(300)
        v4m2 = pg.evaluate("() => { const a = window.Act1Audio.debugState(); const b = document.getElementById('a1MpSoundBtn'); return { muted: a.muted, paused: a.playing.paused, label: b ? b.textContent.trim() : null }; }")
        pg.evaluate("() => window.A1.closeMenu()")
        pg.wait_for_timeout(120)
        record('A.act1-v4-mute-toggle', v4m0['open'] == 'menu' and v4m0['vis'] and v4m0['hasSkills'] and v4m0['hasSound'] and v4m0['btn'] == '소리 끄기' and v4m['muted'] and v4m['paused'] and v4m['label'] == '소리 켜기' and v4m['txt'] and (not v4m2['muted']) and (not v4m2['paused']) and v4m2['label'] == '소리 끄기',
               'HUD v3 메뉴 팝오버(스킬+소리) → 음소거 토글 muted=%s paused=%s 버튼="%s" → 다시 켜짐 muted=%s 버튼="%s"' % (v4m['muted'], v4m['paused'], v4m['label'], v4m2['muted'], v4m2['label']))
        record('A.act1-hud-v89', hud['roots'] == ['a1Minimap'] and hud['canvas'] == 1 and hud['mmDrawn'] > 3000 and hud['belt'] == 0 and hud['layout']['overlaps'] == [] and hud['layout']['outOfViewport'] == [],
               '미니맵 %s·캔버스 %d·픽셀 %d·벨트 %d·overlaps=%s' % (hud['roots'], hud['canvas'], hud['mmDrawn'], hud['belt'], hud['layout']['overlaps']))
        # 다크엔진 3D 고향 마을 — 절차 건물 7동 · GLB 6종 11슬롯 · 실사 숲
        try:
            pg.wait_for_function("() => { const v = window.A1.debugState().village; return !!(v && v.ready === true && v.glb && Object.keys(v.glb).length === 6 && Object.values(v.glb).every(x => x === 'glb')); }", timeout=60000)
        except Exception as e:
            print('village wait timeout: %s' % e, flush=True)
        st2 = pg.evaluate("() => ({ props: window.A1.debugState().propSlots, v: window.A1.debugState().village, bs: window.A1.debugState().buildingSlots })")
        gpro = [x for x in st2['props'] if x['source'] == 'glb']
        record('A.act1-village-darkengine', len(st2['props']) == 11 and len(gpro) == 11 and st2['v']['ready'] is True and st2['v']['buildings'] == 8 and len(st2['bs']) == 8 and st2['v']['treeSource'] == 'arden-kit' and st2['v'].get('expanded', {}).get('windmill') is True and st2['v'].get('expanded', {}).get('waterwheel') is True and st2['v'].get('expanded', {}).get('woodenSigns') == 4,
               '다크엔진 마을 ready=%s · 건물 %d동 · GLB %d/11 · treeSource=%s' % (st2['v']['ready'], st2['v']['buildings'], len(gpro), st2['v']['treeSource']))

        # 실제 이동으로 참나무 상자 쪽으로 → 바라보며 가까이 가면 상자 클로즈업 → 20초 회상 자동 재생
        cc0 = trigger_chest_cinema_approach(pg)
        record('A.walk-to-chest', cc0['active'] is True and cc0['auto'] is True and cc0['triggeredBy'] == 'approach',
               '상자 쪽으로 이동 → 자동 클로즈업 트리거 auto=%s by=%s phase=%s' % (cc0['auto'], cc0['triggeredBy'], cc0['phase']))
        try:
            pg.wait_for_function("() => { const o = window.A1.opening().chestCinema; return o.phase === 'closeup' && o.t >= 0.7; }", timeout=15000)
            shot(pg, 'unified-e2e-chest-closeup-desktop.png')
        except Exception as e:
            print('chest closeup shot wait: %s' % e, flush=True)

        # 상자 클로즈업 → 아버지의 회상 시네마 영상(ACT1_HOOKS.playFatherFlashback · assets/video/father-flashback.mp4)
        t0 = time.time()
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        pg.wait_for_timeout(900)
        fb = pg.evaluate("() => window.A1.flashback()")
        vd = pg.evaluate(r"""() => { const o = document.getElementById('a1FlashVideo'), v = document.getElementById('a1FlashVideoEl'), s = document.getElementById('a1FlashVideoSkip'), b = document.getElementById('a1FlashVideoBar');
          const r = o.getBoundingClientRect(), sr = s.getBoundingClientRect();
          return { full: Math.round(r.width) + 'x' + Math.round(r.height), src: v.getAttribute('src'), paused: v.paused, t: v.currentTime, dur: v.duration || 0, ready: v.readyState, err: v.error ? v.error.code : null,
            fit: getComputedStyle(v).objectFit, bg: getComputedStyle(o).backgroundColor, bar: !!b,
            skipText: s.textContent.replace(/\s+/g, ' ').trim(), skipIn: sr.left >= 0 && sr.top >= 0 && sr.right <= innerWidth && sr.bottom <= innerHeight && sr.width >= 44 && sr.height >= 40 }; }""")
        record('A.video-flash-open', fb['active'] and fb['source'] == 'hook' and fb['hookRegistered'] is True and vd['full'] == '1280x720' and str(vd['src']).endswith('assets/video/father-flashback.mp4'),
               '회상 영상 오픈 source=%s hookRegistered=%s size=%s src=%s' % (fb['source'], fb['hookRegistered'], vd['full'], vd['src']))
        record('A.video-playing', (not vd['paused']) and vd['ready'] >= 2 and vd['err'] is None and vd['t'] > 0.05 and vd['dur'] > 15 and vd['fit'] == 'contain' and vd['bg'] == 'rgb(0, 0, 0)' and vd['bar'],
               'played=%.2fs/%.2fs ready=%d paused=%s err=%s fit=%s bg=%s bar=%s' % (vd['t'], vd['dur'], vd['ready'], vd['paused'], vd['err'], vd['fit'], vd['bg'], vd['bar']))
        record('A.video-skip-ui', vd['skipIn'] and vd['skipText'].startswith('건너뛰기') and 'Skip' not in vd['skipText'], '건너뛰기=%s · 뷰포트 안=%s' % (vd['skipText'], vd['skipIn']))
        shot(pg, 'unified-e2e-flashback-desktop.png')

        # 키보드 Enter 로 건너뛰기 → 페이드아웃 → 회상 종료, 상자 앞으로 복귀 (유품은 아직)
        t_skip = time.time()
        pg.keyboard.press('Enter')
        wait_cinema_return(pg, timeout=20000)
        dt = time.time() - t_skip
        fb2 = pg.evaluate("() => ({ fb: window.A1.flashback(), op: window.A1.opening(), flashHidden: document.getElementById('a1Flash').classList.contains('a1-hidden'), videoHidden: document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), heirloom: window.A1.debugState().heirloom, pos: window.A1.debugState().playerPos, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
        record('A.cinema-return-chest-front', fb2['flashHidden'] and fb2['videoHidden'] and fb2['fb']['active'] is False and fb2['fb']['phase'] == 'done' and fb2['op']['cinemaDone'] is True and fb2['heirloom'] is None and (not fb2['op']['chestCinema']['active']) and abs(fb2['pos']['x'] + 0.88) < 0.06 and abs(fb2['pos']['z'] + 0.42) < 0.06,
               '회상 종료(%.1fs) → 상자 앞으로 자동 복귀 phase=%s cinemaDone=%s pos=%s 유품=%s · 프롬프트=%s' % (dt, fb2['fb']['phase'], fb2['op']['cinemaDone'], fb2['pos'], fb2['heirloom'], fb2['prompt']))
        record('A.no-popup-before-open', pg.evaluate("() => document.getElementById('a1ItemPop').classList.contains('a1-hidden')"), '회상 직후에는 유품 설명창을 띄우지 않는다 — 상자를 열어야 받는다')
        shot(pg, 'unified-e2e-returned-chest-front-desktop.png')

        # 회상 후 참나무 상자 열기(E) → 유품 설명창
        pg.keyboard.press('e')
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        pg.wait_for_timeout(350)
        pop = pg.evaluate(POPUP_JS)
        record('A.popup-lv1-heirloom', pop['visible'] and 'Lv 1 아버지의 유품' in pop['rarity'] and HEIRLOOM['mage']['name'] in pop['name'] and HEIRLOOM['mage']['desc'] in pop['desc'] and '판매 불가' in pop['unsell'] and pop['fits'],
               'rarity=%s · name=%s · unsell=%s' % (pop['rarity'], pop['name'], pop['unsell']))
        record('A.popup-before-claim-state', fb2['heirloom'] is None, '설명창 표시 중에는 아직 유품 미획득 (heirloom=%s)' % fb2['heirloom'])
        shot(pg, 'unified-e2e-heirloom-popup-desktop.png')
        pg.click('#popOk')
        pg.wait_for_timeout(500)
        st3 = pg.evaluate("() => window.A1.debugState()")
        record('A.claim-heirloom', st3['heirloom'] and st3['heirloom']['stage'] == 1 and st3['heirloom']['name'] == HEIRLOOM['mage']['name'] and st3['quests'][0]['done'] and st3['indoor']['chestDone'],
               json.dumps({'heirloom': st3['heirloom'], 'q1': st3['quests'][0], 'indoor': st3['indoor']}, ensure_ascii=False))
        try:
            pg.wait_for_function("() => { const s = window.A1.debugState(); return s.armed === true && s.hero.armed === true && s.hero.swordVisible === true && s.hero.shieldVisible === false && s.hero.capeVisible === false; }", timeout=6000)
        except Exception as e:
            print('unified equip wait timeout: %s' % e, flush=True)
        v4eq = pg.evaluate("() => { const s = window.A1.debugState(); return { armed: s.armed, sword: s.hero.swordVisible, shield: s.hero.shieldVisible, cape: s.hero.capeVisible, eq: s.equipped, stand: s.stand.pose }; }")
        eq1 = v4eq.get('eq') or {}
        record('A.act1-v4-heirloom-equip', v4eq['armed'] and v4eq['sword'] and v4eq['shield'] is False and v4eq['cape'] is False and (eq1.get('weapon') or {}).get('id') == 'heirloom' and eq1.get('offhand') is None and eq1.get('cape') is None and v4eq['stand'] == 'stand',
               '유품 수령 → 무기 슬롯에 유물 무기만 자동 장착 armed=%s sword=%s shield=%s cape=%s (방패·망토 빈 슬롯 유지 · 평화 구역 직립 대기 %s)' % (v4eq['armed'], v4eq['sword'], v4eq['shield'], v4eq['cape'], v4eq['stand']))

        # 나무 문 열기 → 통과 → 고향 마을
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(300)
        t_door = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
        record('A.door-prompt', t_door['tgt'] == 'door' and '나무 문' in t_door['pr'], '문 앞 상호작용=%s (%s)' % (t_door['tgt'], t_door['pr']))
        pg.keyboard.press('e')
        pg.wait_for_timeout(800)
        record('A.door-open', pg.evaluate("() => window.A1.debugState().indoor.doorOpen"), '나무 문 열림 확인')
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        outdoor = False
        for _ in range(35):
            pg.wait_for_timeout(120)
            if pg.evaluate("() => window.A1.debugState().mode") == 'outdoor':
                outdoor = True
                break
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(600)
        st4 = pg.evaluate("() => window.A1.debugState()")
        hud4 = pg.evaluate(HUD_JS)
        record('A.exit-to-village', outdoor and st4['mode'] == 'outdoor' and st4['zone'] in ('homestead', 'village') and hud4['layout']['overlaps'] == [] and hud4['layout']['outOfViewport'] == [] and hud4['layout']['centerClear'],
               json.dumps({'mode': st4['mode'], 'zone': st4['zone'], 'pos': st4['playerPos'], 'overlaps': hud4['layout']['overlaps'], 'oov': hud4['layout']['outOfViewport']}, ensure_ascii=False))
        pg.evaluate("() => window.A1.forceVillageRender && window.A1.forceVillageRender()")
        pg.wait_for_timeout(250)
        shot(pg, 'unified-e2e-village-after-claim-desktop.png')
        nt = pg.evaluate("() => { const A = window.A1, t = typeof A.npcTalkState === 'function' ? A.npcTalkState() : null; return { has: !!t, npcs: t ? t.npcs.map(n => n.name) : [], reach: t ? t.reach : null, dlg: !!document.getElementById('a1NpcTalk'), open: t ? t.open : null }; }")
        record('A.village-npc-talk-ready', nt['has'] and nt['npcs'] == ['대장장이 브란', '잡화상 마를렌', '여관 주인 헬레나', '촌장님'] and nt['reach'] == 3.8 and nt['dlg'] and nt['open'] is False,
               '마을 NPC 4종 말 걸기 준비(3종 + 2026-12-26 촌장님.glb 실배치) — %s · 반경 %sm · 대화창 DOM=%s · 닫힘=%s' % (nt['npcs'], nt['reach'], nt['dlg'], not nt['open']))
        bgm_req = sorted(set(m for m in bucket['media'] if m.startswith('bgm-act1-') or m.startswith('bgm-dungeon') or m.startswith('bgm-boss')))
        act1_media = [m for m in bucket['media'] if m not in ('opening-trailer.mp4', 'father-flashback.mp4', 'goddess-descent.mp4') and m not in bgm_req]
        record('A.no-act1-media-request', act1_media == [] and 'father-flashback.mp4' in bucket['media'] and len(bgm_req) >= 1, 'act1 미디어 요청(트레일러·허가된 회상 영상·8곡 BGM 제외)=%s · 회상 영상 요청=%s · BGM 요청=%s' % (act1_media, 'father-flashback.mp4' in bucket['media'], bgm_req))
        record('A.errors0', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    except Exception as e:
        record('A.exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


# ═══════════════════════════════ B) 오두막 Skip 경로 ═════════════════════════
def run_cabin_skip(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'trailer'", timeout=15000)
        pg.wait_for_timeout(400)
        pg.click('#trailerSkip')
        pg.wait_for_function("() => window.__v2.phase === 'charselect' && window.__v2.charStage === 'group'", timeout=8000)
        pg.wait_for_timeout(650)
        pick_hero_on_cliff(pg, 'ranger', 'M', '아셀')
        pg.wait_for_timeout(500)
        cb = pg.evaluate(CABIN_CHECK_JS)
        record('B.cabin-no-claim', (not cb['hasCard']) and (not cb['prematureClaimText']) and ('등불이 꺼져 가던 밤' in cb['line1'] and '편지' in cb['line1'] and '상자' in cb['line1']), '카드 없음 · 서사 유지')
        record('B.errors-before-nav', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
        with pg.expect_navigation(url=re.compile(r'.*/medieval-guild/act1\.html\?.*'), timeout=20000):
            pg.click('#cabinSkip')
        path, q = url_params(pg)
        record('B.skip-url', q.get('class') == 'ranger' and q.get('gender') == 'm' and q.get('name') == '아셀',
               'q=%s' % json.dumps(q, ensure_ascii=False))
        wait_act1_booted(pg)
        finish_wake(pg, 'qa')
        st = pg.evaluate("() => window.A1.debugState()")
        fig = pg.evaluate("() => ({ g: window.A1.player.fig.userData.gender, hair: !!(window.A1.player.fig.userData.hair), dummyVis: window.A1.debugState().hero.dummyVisible })")
        record('B.skip-boot', st['classId'] == 'ranger' and st['className'] == '궁수' and st['gender'] == 'm' and st['heroName'] == '아셀' and st['mode'] == 'indoor' and st['heirloom'] is None and fig['g'] == 'm' and fig['hair'] is False and fig['dummyVis'] is False,
               json.dumps({'classId': st['classId'], 'gender': st['gender'], 'name': st['heroName'], 'mode': st['mode'], 'heirloom': st['heirloom'], 'fig': fig}, ensure_ascii=False))
        record('B.errors-after-nav', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    except Exception as e:
        record('B.exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


# ═══════════════════════════════ C) 모바일 가로 844×390 ═════════════════════
def run_mobile(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'trailer'", timeout=15000)
        pg.wait_for_timeout(400)
        pg.tap('#trailerSkip')
        pg.wait_for_function("() => window.__v2.phase === 'charselect' && window.__v2.charStage === 'group'", timeout=8000)
        pg.wait_for_timeout(700)
        # 모바일 가로: 단체 화면 히트박스 탭(addEventListener click 경로) → 상세
        pg.evaluate("() => document.querySelector('.cs-g-hot[data-class=\"warrior\"]').click()")
        pg.wait_for_function("() => window.__v2.charStage === 'detail'", timeout=8000)
        pg.wait_for_timeout(430)
        pg.evaluate("() => document.querySelector('.cs-gbtn[data-gender=\"F\"]').click()")
        pg.wait_for_timeout(120)
        pg.fill('#csNameInput', '루나')
        pg.wait_for_timeout(120)
        pg.tap('#csStart')
        pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000)
        pg.wait_for_timeout(600)
        cb = pg.evaluate(CABIN_CHECK_JS)
        record('C.cabin-mobile', (not cb['hidden']) and cb['isOn'] and (not cb['hasCard']) and (not cb['prematureClaimText']) and ('등불이 꺼져 가던 밤' in cb['line1'] and '편지' in cb['line1'] and '상자' in cb['line1']) and cb['hasGo'] is False and cb['skipText'].startswith('건너뛰기') and cb['skipInside'],
               json.dumps({k: cb[k] for k in ('isOn', 'hasCard', 'prematureClaimText', 'hasGo', 'skipText', 'skipInside')}, ensure_ascii=False))
        shot(pg, 'unified-e2e-cabin-mobile.png')
        with pg.expect_navigation(url=re.compile(r'.*/medieval-guild/act1\.html\?.*'), timeout=20000):
            pg.evaluate("() => document.getElementById('cabinSkip').click()")
        path, q = url_params(pg)
        record('C.nav-url-mobile', q.get('class') == 'warrior' and q.get('gender') == 'f' and q.get('name') == '루나', 'q=%s' % json.dumps(q, ensure_ascii=False))
        wait_act1_booted(pg)
        # ① 침대 기상 클로즈업 — 모바일 화면을 한 번 탭하면 즉시 스킵(탭 스킵 경로 검증)
        cdp = ctx.new_cdp_session(pg)
        wk_m = pg.evaluate("() => window.A1.opening().wake")
        if wk_m.get('active'):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 420, 'y': 190, 'id': 9, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
            pg.wait_for_timeout(80)
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        pg.wait_for_function("() => window.A1.opening().wake.done === true && window.A1.opening().wake.active === false", timeout=8000)
        pg.wait_for_timeout(250)
        wk_after = pg.evaluate("() => window.A1.opening().wake")
        record('C.wake-tap-skip-mobile', wk_m.get('active') is True and wk_after['done'] is True and wk_after['skipped'] is True and wk_after['skipSource'] == 'tap',
               '기상 클로즈업 중 화면 탭 → 즉시 스킵 (active=%s → done=%s skipSource=%s)' % (wk_m.get('active'), wk_after['done'], wk_after['skipSource']))
        st = pg.evaluate("() => window.A1.debugState()")
        fig = pg.evaluate("() => ({ g: window.A1.player.fig.userData.gender, hair: !!window.A1.player.fig.userData.hair })")
        record('C.boot-mobile', st['classId'] == 'warrior' and st['gender'] == 'f' and st['heroName'] == '루나' and st['mode'] == 'indoor' and st['heirloom'] is None and fig['g'] == 'f' and fig['hair'],
               json.dumps({'classId': st['classId'], 'gender': st['gender'], 'name': st['heroName'], 'fig': fig}, ensure_ascii=False))
        hud = pg.evaluate(HUD_JS)
        record('C.hud-mobile', hud['roots'] == ['a1Minimap'] and hud['canvas'] == 1 and hud['belt'] == 0 and hud['layout']['overlaps'] == [] and hud['layout']['outOfViewport'] == [],
               'overlaps=%s oov=%s 점유=%.1f%%' % (hud['layout']['overlaps'], hud['layout']['outOfViewport'], hud['layout']['coverage'] * 100))
        # v4 — 모바일 플로팅(다이나믹) 조이스틱: 왼편 아무 곳이나 터치 → 그 지점이 기준점 · 손 떼면 홈 복귀
        cdp = ctx.new_cdp_session(pg)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 230, 'y': 250, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
        pg.wait_for_timeout(160)
        j1 = pg.evaluate("() => window.A1.debugState().joystick")
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 270, 'y': 220, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
        pg.wait_for_timeout(180)
        j2 = pg.evaluate("() => window.A1.debugState().joystick")
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        try:
            pg.wait_for_function("() => { const j = window.A1.debugState().joystick; return !j.active && j.len === 0 && Math.abs(j.rect.cx - j.home.x) <= 2 && Math.abs(j.rect.cy - j.home.y) <= 2 && !j.returningClass && !j.floatingClass; }", timeout=6000)
        except Exception as e:
            print('unified joy return wait timeout: %s' % e, flush=True)
        j3 = pg.evaluate("() => window.A1.debugState().joystick")
        record('C.floating-joystick-mobile', j1['mode'] == 'floating' and j1['active'] and abs(j1['origin']['x'] - 230) <= 4 and abs(j1['origin']['y'] - 250) <= 4 and j2['len'] > 0.9 and j2['vec']['x'] > 0.6 and j2['vec']['y'] < -0.4 and (not j3['active']) and j3['len'] == 0 and abs(j3['rect']['cx'] - j3['home']['x']) <= 2,
               '플로팅 조이스틱 (230,250) 터치 → 기준점(%d,%d) · 40,-30px → 벡터(%.2f,%.2f) · 손 떼자 홈(%d,%d) 복귀 현재(%d,%d)' % (j1['origin']['x'], j1['origin']['y'], j2['vec']['x'], j2['vec']['y'], j3['home']['x'], j3['home']['y'], j3['rect']['cx'], j3['rect']['cy']))
        # 상자 쪽으로 이동 → 자동 클로즈업 → 회상 → 상자 앞 복귀 → 상호작용 버튼으로 상자 열기
        cc_m = trigger_chest_cinema_approach(pg)
        record('C.chest-approach-auto-mobile', cc_m['active'] is True and cc_m['auto'] is True, '조이스틱 이동으로 상자에 다가가면 자동 회상 auto=%s by=%s' % (cc_m['auto'], cc_m['triggeredBy']))
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        pg.wait_for_timeout(800)
        fu = pg.evaluate(r"""() => { const o = document.getElementById('a1FlashVideo'), v = document.getElementById('a1FlashVideoEl'), s = document.getElementById('a1FlashVideoSkip');
          const r = o.getBoundingClientRect(), sr = s.getBoundingClientRect();
          return { full: Math.round(r.width) + 'x' + Math.round(r.height), paused: v.paused, t: v.currentTime, dur: v.duration || 0, ready: v.readyState, err: v.error ? v.error.code : null,
            fit: getComputedStyle(v).objectFit, skipIn: sr.left >= 0 && sr.top >= 0 && sr.right <= innerWidth && sr.bottom <= innerHeight && sr.width >= 44 && sr.height >= 36, skipText: s.textContent.replace(/\s+/g, ' ').trim() }; }""")
        fb = pg.evaluate("() => window.A1.flashback()")
        record('C.flash-mobile', fu['full'] == '844x390' and fb['source'] == 'hook' and (not fu['paused']) and fu['ready'] >= 2 and fu['err'] is None and fu['dur'] > 15 and fu['fit'] == 'contain',
               '모바일 회상 영상 %s source=%s played=%.2fs/%.2fs ready=%d err=%s' % (fu['full'], fb['source'], fu['t'], fu['dur'], fu['ready'], fu['err']))
        record('C.flash-mobile-ui', fu['skipIn'] and fu['skipText'].startswith('건너뛰기') and 'Skip' not in fu['skipText'], '건너뛰기=%s in=%s' % (fu['skipText'], fu['skipIn']))
        shot(pg, 'unified-e2e-flashback-mobile.png')
        # 건너뛰기 › 버튼 클릭 → 페이드아웃 → 상자 앞 복귀 → 상호작용 버튼으로 상자 열기 → 유품 설명창
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        wait_cinema_return(pg, timeout=20000)
        fb2 = pg.evaluate("() => window.A1.flashback()")
        ret_m = pg.evaluate("() => ({ op: window.A1.opening(), pos: window.A1.debugState().playerPos, pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden'), tAct: !document.getElementById('tAct').classList.contains('is-hidden') })")
        record('C.cinema-return-mobile', fb2['phase'] == 'done' and fb2['active'] is False and ret_m['op']['cinemaDone'] is True and (not ret_m['pop']) and ret_m['tAct'] and abs(ret_m['pos']['x'] + 0.88) < 0.06 and abs(ret_m['pos']['z'] + 0.42) < 0.06,
               '회상 스킵 → 상자 앞 복귀 phase=%s pos=%s 상호작용 버튼=%s · 설명창은 열기 전까지 숨김=%s' % (fb2['phase'], ret_m['pos'], ret_m['tAct'], not ret_m['pop']))
        pg.tap('#tAct')
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=5000)
        pg.wait_for_timeout(350)
        pop = pg.evaluate(POPUP_JS)
        record('C.flash-skip-popup-mobile', pop['visible'] and 'Lv 1 아버지의 유품' in pop['rarity'] and HEIRLOOM['warrior']['name'] in pop['name'] and '판매 불가' in pop['unsell'] and pop['fits'],
               '상자 열기 → 유품 설명창 · rarity=%s · name=%s · fits=%s' % (pop['rarity'], pop['name'], pop['fits']))
        shot(pg, 'unified-e2e-popup-mobile.png')
        pg.tap('#popOk')
        pg.wait_for_timeout(450)
        st2 = pg.evaluate("() => window.A1.debugState()")
        record('C.claim-mobile', st2['heirloom'] and st2['heirloom']['stage'] == 1 and st2['heirloom']['name'] == HEIRLOOM['warrior']['name'] and st2['quests'][0]['done'] and st2['armed'] is True and (st2['weapon']['rigArmed'] is True or st2['hero'].get('ready') is not True),
               json.dumps({'heirloom': st2['heirloom'], 'q1': st2['quests'][0], 'armed': st2['armed'], 'rigArmed': st2['weapon']['rigArmed']}, ensure_ascii=False))
        # 문 → 마을
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(300)
        pg.tap('#tAct')
        pg.wait_for_timeout(800)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        outdoor = False
        for _ in range(35):
            pg.wait_for_timeout(120)
            if pg.evaluate("() => window.A1.debugState().mode") == 'outdoor':
                outdoor = True
                break
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(500)
        st3 = pg.evaluate("() => window.A1.debugState()")
        record('C.exit-mobile', outdoor and st3['mode'] == 'outdoor' and st3['zone'] in ('homestead', 'village') and st3['overlaps'] == [] and st3['outOfViewport'] == [],
               json.dumps({'mode': st3['mode'], 'zone': st3['zone'], 'overlaps': st3['overlaps'], 'oov': st3['outOfViewport']}, ensure_ascii=False))
        pg.evaluate("() => window.A1.forceVillageRender && window.A1.forceVillageRender()")
        pg.wait_for_timeout(250)
        shot(pg, 'unified-e2e-village-mobile.png')
        bgm_req = sorted(set(m for m in bucket['media'] if m.startswith('bgm-act1-') or m.startswith('bgm-dungeon') or m.startswith('bgm-boss')))
        act1_media = [m for m in bucket['media'] if m not in ('opening-trailer.mp4', 'father-flashback.mp4', 'goddess-descent.mp4') and m not in bgm_req]
        record('C.no-act1-media-request', act1_media == [] and 'father-flashback.mp4' in bucket['media'] and len(bgm_req) >= 1, 'act1 미디어 요청(트레일러·허가된 회상 영상·7곡 BGM 제외)=%s · 회상 영상 요청=%s · BGM 요청=%s' % (act1_media, 'father-flashback.mp4' in bucket['media'], bgm_req))
        record('C.errors0', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    except Exception as e:
        record('C.exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


# ═══════════════════════════════ D) 회상 훅 계약 (3D 컷신 모듈) ═══════════════
def run_hooks(p, base):
    # D1) 콜백형(done) 훅
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    try:
        # D1
        ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        pg = ctx.new_page(); track_errors(pg, bucket)
        pg.goto(base + '/medieval-guild/act1.html?class=rogue&gender=f&name=' + urllib.parse.quote('그림자'), wait_until='domcontentloaded', timeout=60000)
        wait_act1_booted(pg)
        finish_wake(pg, 'qa')
        pg.evaluate("""() => {
          window.__hookCalls = [];
          window.ACT1_HOOKS.playFatherFlashback = function (done, info) {
            window.__hookCalls.push(Object.assign({ mode: 'callback' }, info || {}));
            setTimeout(function () { window.__hookDone = true; done(); }, 2600);
          };
        }""")
        # 상자 클로즈업(0.95초) → 20초 회상 훅 — 상자 쪽으로 가까이 가면 자동 시작
        pg.evaluate("() => { const p = window.A1.player; window.A1.warp(-0.15, -0.10); p.yaw = Math.PI; }")
        pg.wait_for_function("() => (window.__hookCalls || []).length === 1", timeout=20000)
        pg.wait_for_timeout(120)
        early = pg.evaluate("() => ({ fb: window.A1.flashback(), pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden'), builtin: !document.getElementById('a1Flash').classList.contains('a1-hidden'), op: window.A1.opening() })")
        record('D1.hook-starts-first', early['fb']['active'] and early['fb']['source'] == 'hook' and early['fb']['hookRegistered'] and (not early['pop']) and (not early['builtin']) and early['op']['chestCinema']['phase'] == 'cinema',
               '상자 클로즈업 → 3D 훅 먼저 실행(source=%s phase=%s) · 내장 연출=%s · 팝업 지연=%s' % (early['fb']['source'], early['op']['chestCinema']['phase'], early['builtin'], early['pop']))
        pg.wait_for_timeout(300)
        mid = pg.evaluate("() => ({ done: !!window.__hookDone, pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden') })")
        record('D1.waits-for-done', mid['done'] is False and mid['pop'] is False, '훅 진행 중 팝업 미표시 (약 0.4초 시점 done=%s pop=%s)' % (mid['done'], mid['pop']))
        wait_cinema_return(pg, timeout=20000)
        record('D1.cinema-done-no-popup', pg.evaluate("() => document.getElementById('a1ItemPop').classList.contains('a1-hidden') && window.A1.opening().cinemaDone === true"), '훅 종료 후 상자 앞 복귀 — 유품 설명창은 상자를 열어야 나온다')
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        pg.wait_for_timeout(250)
        late = pg.evaluate("() => ({ fb: window.A1.flashback(), calls: window.__hookCalls || [], done: !!window.__hookDone, heirloom: window.A1.debugState().heirloom, popName: document.getElementById('popName').textContent.trim(), rarity: document.querySelector('#a1ItemPop .rarity').textContent.replace(/\\s+/g,' ').trim() })")
        ctx.close()   # QA: 헤드리스 SwiftShader 메모리 절약 — D3 세 번째 컨텍스트의 셰이더 컴파일 실패 방지
        # D2
        ctx2 = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        pg2 = ctx2.new_page(); track_errors(pg2, {'console': [], 'page': [], 'http': []})
        pg2.goto(base + '/medieval-guild/act1.html?class=warrior&gender=m&name=' + urllib.parse.quote('아셀'), wait_until='domcontentloaded', timeout=60000)
        wait_act1_booted(pg2)
        finish_wake(pg2, 'qa')
        pg2.evaluate("""() => {
          window.__hookDone = false;
          window.ACT1_HOOKS.playFatherFlashback = function () {
            return new Promise(function (res) { setTimeout(function () { window.__hookDone = true; res('ok'); }, 380); });
          };
        }""")
        pg2.evaluate("() => { const p = window.A1.player; window.A1.warp(-0.15, -0.10); p.yaw = Math.PI; }")
        pg2.wait_for_function("() => window.A1.flashback().source === 'hook' && window.A1.flashback().active === true", timeout=20000)
        e2 = pg2.evaluate("() => ({ fb: window.A1.flashback(), pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden') })")
        wait_cinema_return(pg2, timeout=15000)
        pg2.evaluate("() => window.A1.interactNow()")
        pg2.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        pg2.wait_for_timeout(250)
        l2 = pg2.evaluate("() => ({ fb: window.A1.flashback(), popName: document.getElementById('popName').textContent.trim(), rarity: document.querySelector('#a1ItemPop .rarity').textContent.replace(/\\s+/g,' ').trim() })")
        record('D2.promise-hook', e2['fb']['source'] == 'hook' and e2['fb']['active'] and (not e2['pop']) and l2['fb']['phase'] == 'done' and HEIRLOOM['warrior']['name'] in l2['popName'] and 'Lv 1 아버지의 유품' in l2['rarity'],
               'Promise 훅 resolve 후 팝업: source=%s phase=%s name=%s' % (e2['fb']['source'], l2['fb']['phase'], l2['popName']))
        ctx2.close()
        # D3
        ctx3 = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        pg3 = ctx3.new_page(); b3 = {'console': [], 'page': [], 'http': []}; track_errors(pg3, b3)
        pg3.goto(base + '/medieval-guild/act1.html?class=ranger&gender=f&name=' + urllib.parse.quote('루나'), wait_until='domcontentloaded', timeout=60000)
        wait_act1_booted(pg3)
        finish_wake(pg3, 'qa')
        pg3.evaluate("""() => {
          window.ACT1_HOOKS.playFatherFlashback = function () { throw new Error('cutscene module missing'); };
        }""")
        pg3.evaluate("() => { const p = window.A1.player; window.A1.warp(-0.15, -0.10); p.yaw = Math.PI; }")
        pg3.wait_for_function("() => window.A1.flashback().source === 'builtin' && window.A1.flashback().active === true", timeout=20000)
        pg3.wait_for_timeout(200)
        e3 = pg3.evaluate("() => ({ fb: window.A1.flashback(), builtin: !document.getElementById('a1Flash').classList.contains('a1-hidden'), pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden') })")
        wait_cinema_return(pg3, timeout=20000)  # 실제 3D 기사 리그로 프레임이 무거워 내장 연출 1.5초가 길어질 수 있음
        pg3.evaluate("() => window.A1.interactNow()")
        pg3.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        pg3.wait_for_timeout(250)
        l3 = pg3.evaluate("() => ({ fb: window.A1.flashback(), popName: document.getElementById('popName').textContent.trim() })")
        record('D3.hook-throw-fallback', e3['fb']['source'] == 'builtin' and e3['builtin'] and (not e3['pop']) and 'cutscene module missing' in (e3['fb']['hookError'] or '') and l3['fb']['phase'] == 'done' and HEIRLOOM['ranger']['name'] in l3['popName'],
               '훅 예외 → 내장 연출 폴백 후 팝업 (source=%s hookError=%s popName=%s)' % (e3['fb']['source'], e3['fb']['hookError'], l3['popName']))
        record('D.no-console-page-errors', (not bucket['console']) and (not bucket['page']) and (not b3['console']) and (not b3['page']),
               json.dumps({'d1': {k: bucket[k] for k in ('console', 'page', 'http')}, 'd3': b3}, ensure_ascii=False)[:300])
        record('D1.contract-ok', late['fb']['phase'] == 'done' and late['heirloom'] is None and HEIRLOOM['rogue']['name'] in late['popName']
               and len(late['calls']) == 1 and late['calls'][0]['classId'] == 'rogue' and late['calls'][0]['gender'] == 'f' and late['calls'][0]['heroName'] == '그림자'
               and late['fb']['hookRegistered'], json.dumps(late['calls'], ensure_ascii=False))
    finally:
        browser.close()


# ═══════════════════════════════ E) URL 파라미터 방어 ═════════════════════════
def run_param_guard(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        bad_name = '<b>아주아주아주긴이름열세글자이상</b>'
        r = pg.goto(base + '/medieval-guild/act1.html?class=nope&gender=x&name=' + urllib.parse.quote(bad_name), wait_until='domcontentloaded', timeout=60000)
        record('E.http200', r.status == 200, 'status=%d' % r.status)
        wait_act1_booted(pg)
        st = pg.evaluate("() => window.A1.debugState()")
        record('E.param-fallback', st['classId'] == 'warrior' and st['gender'] == 'm' and len(st['heroName']) <= 12 and '<' not in st['heroName'] and '>' not in st['heroName'] and st['heroName'].startswith('b'),
               json.dumps({'classId': st['classId'], 'gender': st['gender'], 'heroName': st['heroName'], 'len': len(st['heroName'])}, ensure_ascii=False))
        # 파라미터 없음 → 기본값 '아셀' · m · warrior
        pg.goto(base + '/medieval-guild/act1.html', wait_until='domcontentloaded', timeout=60000)
        wait_act1_booted(pg)
        st2 = pg.evaluate("() => window.A1.debugState()")
        record('E.defaults', st2['classId'] == 'warrior' and st2['gender'] == 'm' and st2['heroName'] == '아셀', json.dumps({'classId': st2['classId'], 'gender': st2['gender'], 'name': st2['heroName']}, ensure_ascii=False))
        record('E.errors0', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:200])
    except Exception as e:
        record('E.exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


# ═══════════════════════════════ F) prefers-reduced-motion ════════════════════
def run_reduced_motion(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, reduced_motion='reduce')
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        pg.goto(base + '/medieval-guild/act1.html?class=mage&gender=f&name=' + urllib.parse.quote('별빛'), wait_until='domcontentloaded', timeout=60000)
        wait_act1_booted(pg)
        finish_wake(pg, 'qa')
        pg.evaluate("() => { const p = window.A1.player; window.A1.warp(-0.15, -0.10); p.yaw = Math.PI; }")
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        pg.wait_for_timeout(250)
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        # reduced-motion: 페이드 0 → 즉시 상자 앞 복귀(카메라 0.75s) → 상자 열기 → 설명창 즉시
        wait_cinema_return(pg, timeout=8000)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(80)
        fast = pg.evaluate("() => ({ pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden'), videoHidden: document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), fb: window.A1.flashback(), op: window.A1.opening() })")
        record('F.reduced-motion-instant', fast['pop'] and fast['videoHidden'] and fast['fb']['phase'] == 'done' and fast['fb']['active'] is False and fast['op']['cinemaDone'] is True,
               '건너뛰기 → 즉시 상자 앞 복귀·설명창(페이드 0) pop=%s videoHidden=%s phase=%s' % (fast['pop'], fast['videoHidden'], fast['fb']['phase']))
        record('F.errors0', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    except Exception as e:
        record('F.exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as p:
        for fn in (run_desktop, run_cabin_skip, run_mobile, run_hooks, run_param_guard, run_reduced_motion):
            start = len(RESULTS)
            ok = False
            for attempt in range(2):
                try:
                    fn(p, base)
                    ok = True
                    break
                except Exception:
                    del RESULTS[start:]
                    print('RETRY %s attempt=%d' % (fn.__name__, attempt + 1), flush=True)
                    time.sleep(5)
            if not ok:
                record(fn.__name__ + '-exception', False, '2회 모두 예외로 중단')
    srv.shutdown()
    seen = {}
    for r in RESULTS:
        seen[r['case']] = r
    RESULTS[:] = list(seen.values())
    n_ok = sum(1 for r in RESULTS if r['ok'])
    print('\n=== UNIFIED ENTRY E2E QA: %d/%d PASS ===' % (n_ok, len(RESULTS)), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print('  FAIL →', r['case'], r['detail'][:250])
    fails = [r for r in RESULTS if not r['ok']]
    with open(os.path.join(OUT, 'unified-entry-e2e-report.json'), 'w', encoding='utf-8') as f:
        json.dump(RESULTS, f, ensure_ascii=False, indent=1)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
