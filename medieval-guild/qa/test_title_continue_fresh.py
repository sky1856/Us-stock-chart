#!/usr/bin/env python3
"""💾 첫 화면 [이어하기] / [새로 시작하기] + ⚔️ 기사 뷰어 제거 E2E — 체크리스트 #67

  python3 medieval-guild/qa/test_title_continue_fresh.py

검증 (저장 정본: save_and_respawn.js createSaveSystem slot 'auto' → localStorage `darksalt_act1.auto.save_envelope_v1`):
  A) 저장 없음 — 데스크톱 1440×900
     · 첫 접속(플래그·저장 없음) → 기존처럼 0단계 오프닝 트레일러 자동 재생
     · 재방문(트레일러 본 적 있음·저장 없음) → 타이틀 `[🕯️ 여정 시작하기]` 하나만 · 요약/이어하기/새로하기 숨김
     · 타이틀 개발 링크: `⚔️ 기사 뷰어(viewer-apose.html)` 제거 · `🔥 불꽃·오라 랩(viewer-vfx.html)` 유지 · viewer-apose.html 파일은 그대로 HTTP 200
  B) 저장 있음(실제 플레이로 생성) — 데스크톱 1440×900
     · act1.html?mode=new (궁수 ♀ 루나) → 침대 기상 → [유품 획득] → 동쪽 사냥터 이동 → 몹 처치 레벨업 → 저장
     · 저장 payload.location(zoneId·x·z) 자동 기록 확인(quest/zone/manual 저장마다)
     · index.html → 타이틀: 요약 한 줄 `궁수 · Lv.X · 동쪽 초보 사냥터` + `[🕯️ 이어하기]` + `[새로 시작하기]` (여정 시작하기 숨김)
     · `[이어하기]` 클릭 → 트레일러 없이 act1.html?mode=continue&class=ranger&gender=f&name=루나
       → 기상 컷신 Skip · 마지막 저장 위치(east_field 30.5, 4.5)·레벨·골드·재료·장비(유품)·퀘스트 완료 상태 그대로 복귀
     · (보조) 합성 저장(cabin · 전사 Lv.3) → `[이어하기]` → 오두막 실내 저장 좌표·레벨 복귀 · 기상 컷신 없음
  C) 저장 없음 — 모바일 가로 844×390
     · 타이틀 `[여정 시작하기]` 하나만 · 레이아웃 뷰포트 안·겹침 0 → 캡처 downloads/title-fresh-mobile.png
     · `[여정 시작하기]` → 노을 절벽 → 직업·성별·이름 → 오두막 프롤로그 Skip → act1.html?mode=new → 침대 기상(active)
  D) 저장 있음(합성 저장: 궁수 Lv.4 east_field) — 모바일 가로 844×390
     · 타이틀 요약 `궁수 · Lv.4 · 동쪽 초보 사냥터` · `[이어하기]`·`[새로 시작하기]` · 레이아웃 검증 → 캡처 downloads/title-continue-mobile.png
     · `[새로 시작하기]` → 확인 모달 문구 "기존 저장 기록을 초기화하고 새 여정을 시작할까요?" · 뷰포트 안
     · [취소] → 모달 닫힘 · 저장 유지 · 타이틀 유지
     · [확인] → 저장 초기화(localStorage main/.bak null) → 오프닝 트레일러(first · flag 무관) → Skip → 노을 절벽 → 전사 ♀ 테스 → 오두막 Skip
       → act1.html?mode=new&class=warrior... → 침대 기상 · Lv.1 · 유품 없음(이전 저장 복원 0) · 기상 후 좌표 (1.20, 0.00)
  E) ?mode=continue 인데 저장이 없으면 → 기존처럼 오두막 침대 기상으로 안전 폴백
  · 모든 케이스 console error 0 · page error 0 · HTTP 4xx/5xx 0

출력: /workspace/downloads/title-continue-desktop.png · title-fresh-desktop.png · title-continue-mobile.png · title-fresh-mobile.png
      /workspace/downloads/title-confirm-mobile.png · title-continue-report.json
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

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))          # repo worktree root (contains medieval-guild/)
OUT = os.environ.get('T67_OUT', '/workspace/downloads')
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
             '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
SAVE_KEY = 'darksalt_act1.auto.save_envelope_v1'
TRAILER_KEY = 'darksalt.v2.openingTrailerSeen'
os.makedirs(OUT, exist_ok=True)
STATE_STORAGE = os.path.join(OUT, '.t67-b-storage.json')
STATE_SNAP = os.path.join(OUT, '.t67-b-snap.json')

RESULTS = []


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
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

    def process_request(self, request, client_address):
        try:
            t = threading.Thread(target=self.process_request_thread, args=(request, client_address), daemon=True)
            t.start()
        except RuntimeError:
            self.process_request_thread(request, client_address)


def start_server():
    port = int(os.environ.get('T67_PORT', '0') or '0')
    srv = ThreadedServer(('127.0.0.1', port), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def record(case, ok, detail=''):
    ok = bool(ok)
    RESULTS.append({'case': case, 'ok': ok, 'detail': str(detail)[:500]})
    print(('PASS' if ok else 'FAIL') + ' [' + case + '] ' + str(detail)[:400], flush=True)


def attach_errors(pg):
    bucket = {'console': [], 'page': [], 'http': []}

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
        if 'ERR_ABORTED' in str(r.failure or ''):
            return
        bucket['http'].append('FAILED ' + r.url[-100:])
    pg.on('requestfailed', reqfail)
    return bucket


def errs_zero(b):
    return not b['console'] and not b['page'] and not b['http']


def shot(pg, name):
    path = os.path.join(OUT, name)
    try:
        pg.screenshot(path=path)
        return path
    except Exception as e:
        return 'shot-fail:' + str(e)


def make_payload(**over):
    base = {
        'v': 1, 'savedAt': int(time.time() * 1000), 'classId': 'ranger', 'gender': 'f', 'heroName': '루나',
        'level': 4, 'exp': 10, 'gold': 250, 'hp': 130, 'mp': 90,
        'mats': {'rustIron': 3, 'roughLeather': 2}, 'potions': {'hp': 2, 'mp': 1},
        'heirloom': {'stage': 1}, 'upgraded': False, 'letter': True, 'kills': 12,
        'quest': [{'count': 1, 'done': True}, {'count': 0, 'done': False}, {'count': 0, 'done': False}, {'count': 1, 'done': True},
                  {'count': 0, 'done': False}, {'count': 0, 'done': False}, {'count': 0, 'done': False}, {'count': 0, 'done': False},
                  {'count': 0, 'done': False}, {'count': 0, 'done': False}],
        'subQuest': [{'id': 'goddess', 'count': 0, 'done': False}, {'id': 'well', 'count': 0, 'done': False}, {'id': 'forge', 'count': 0, 'done': False}],
        'tracked': None, 'unlocked': {'attack': True, 'skillBook': True, 'ult': False}, 'relic': None, 'ultGauge': 20,
        'equipped': {'helm': None, 'cape': None, 'armor': 'cloth_top', 'pants': 'cloth_pants', 'gloves': None, 'boots': 'cloth_boots',
                     'weapon': 'heirloom', 'offhand': None, 'belt': None, 'amulet': None, 'ring1': None, 'ring2': None},
        'backpack': [], 'stats': None, 'respawn': {'checkpointId': 'safe_camp_bonfire', 'deathCount': 0, 'respawnCount': 0},
        'location': {'zoneId': 'east_field', 'mode': 'east', 'x': 24.5, 'z': 2.5, 'yaw': 1.2, 'label': '동쪽 초보 사냥터'},
        'cabinState': {'cinemaDone': True, 'chestDone': True, 'doorOpen': True}, 'chiefLetter': True,
    }
    base.update(over)
    return base


def inject_save(pg, payload):
    """실제 save_and_respawn.js createSaveSystem 으로 체크섬 엔벨로프 저장(정본 키)."""
    return pg.evaluate("""async (payload) => {
      const m = await import('/medieval-guild/src/act1/save_and_respawn.js');
      const s = m.createSaveSystem({ slot: 'auto' });
      const r = s.save(payload, { reason: 'manual' });
      return { ok: !!(r && r.ok), key: r && r.key, raw: !!localStorage.getItem('darksalt_act1.auto.save_envelope_v1') };
    }""", payload)


def stored_payload(pg):
    return pg.evaluate("""() => {
      try { const raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); if (!raw) return null; const e = JSON.parse(raw); return e ? { envelope: { format: e.format, version: e.version, checksum: e.checksum, savedAt: e.savedAt }, payload: e.payload } : null; } catch (e) { return null; }
    }""")


def clear_storage(pg):
    pg.evaluate("""() => { try { localStorage.removeItem('darksalt_act1.auto.save_envelope_v1'); localStorage.removeItem('darksalt_act1.auto.save_envelope_v1.bak'); localStorage.removeItem('act1_world_router_state_v1'); } catch (e) {} }""")


TITLE_STATE_JS = r"""() => {
  const vis = (id) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return !e.classList.contains('hidden') && !e.hidden && r.width > 1 && r.height > 1 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.01; };
  const rect = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const links = Array.from(document.querySelectorAll('.ov-corner-links a')).map(a => ({ href: a.getAttribute('href'), text: a.textContent.replace(/\s+/g, ' ').trim(), visible: a.getBoundingClientRect().width > 1 }));
  const visEls = ['ov-save', 'btn-start', 'btn-continue', 'btn-new', 'legacy-note'].map(id => ({ id, on: vis(id), rect: rect(id) })).filter(x => x.on);
  const overlap = (a, b) => a && b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
  const overlaps = [];
  for (let i = 0; i < visEls.length; i++) for (let j = i + 1; j < visEls.length; j++) if (overlap(visEls[i].rect, visEls[j].rect)) overlaps.push(visEls[i].id + '×' + visEls[j].id);
  const vw = innerWidth, vh = innerHeight;
  const outOfView = visEls.filter(x => x.rect.l < -1 || x.rect.t < -1 || x.rect.r > vw + 1 || x.rect.b > vh + 1).map(x => x.id);
  return {
    phase: window.__v2 ? window.__v2.phase : null,
    titleVisible: vis('ov-title'),
    start: vis('btn-start'), cont: vis('btn-continue'), newb: vis('btn-new'), saveBox: vis('ov-save'),
    startText: document.getElementById('btn-start').textContent.replace(/\s+/g, ' ').trim(),
    contText: document.getElementById('btn-continue').textContent.replace(/\s+/g, ' ').trim(),
    newText: document.getElementById('btn-new').textContent.replace(/\s+/g, ' ').trim(),
    summary: document.getElementById('save-summary').textContent.replace(/\s+/g, ' ').trim(),
    summaryHTML: document.getElementById('save-summary').innerHTML,
    links, visEls, overlaps, outOfView,
    hasAposeLink: !!document.querySelector('.ov-corner-links a[href*="viewer-apose"], #ov-title a[href*="viewer-apose"]'),
    hasVfxLink: !!document.querySelector('.ov-corner-links a[href*="viewer-vfx"]'),
    btnSizes: ['btn-start', 'btn-continue', 'btn-new'].map(id => ({ id, w: rect(id) ? rect(id).w : 0, h: rect(id) ? rect(id).h : 0 })),
    save: window.__v2 && window.__v2.state ? window.__v2.state().save : null,
    confirmOpen: !!(window.__v2 && window.__v2.state && window.__v2.state().confirmNewOpen),
    trailerOpen: !!(window.__v2 && window.__v2.state && window.__v2.state().trailerOpen),
    trailerMode: window.__v2 && window.__v2.state ? window.__v2.state().trailerMode : null,
  };
}"""

CONFIRM_STATE_JS = r"""() => {
  const m = document.getElementById('confirmNew'); if (!m) return { missing: true };
  const card = m.querySelector('.notice-card'); const cr = card ? card.getBoundingClientRect() : null;
  const ok = document.getElementById('confirmNewOk'); const cancel = document.getElementById('confirmNewCancel');
  const or = ok.getBoundingClientRect(), xr = cancel.getBoundingClientRect();
  const inVp = (r) => r && r.width > 1 && r.height > 1 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  return {
    hidden: m.hidden, on: m.classList.contains('is-on'), open: window.__v2.state().confirmNewOpen,
    msg: document.getElementById('confirmNewMsg').textContent.trim(),
    sub: m.querySelector('.confirm-sub') ? m.querySelector('.confirm-sub').textContent.trim() : '',
    okText: ok.textContent.replace(/\s+/g, ' ').trim(), cancelText: cancel.textContent.replace(/\s+/g, ' ').trim(),
    cardInVp: inVp(cr), okInVp: inVp(or), cancelInVp: inVp(xr), okSize: { w: Math.round(or.width), h: Math.round(or.height) }, cancelSize: { w: Math.round(xr.width), h: Math.round(xr.height) },
    focused: document.activeElement ? document.activeElement.id : null,
    titleHidden: document.getElementById('ov-title').classList.contains('hidden') ? true : false,
  };
}"""


def pick_hero_on_cliff(pg, cls, gender, name, touch=False):
    pg.wait_for_function("() => document.getElementById('charSelect') && !document.getElementById('charSelect').hidden && window.__v2.charStage === 'group'", timeout=15000, polling=250)
    tap = pg.tap if touch else (lambda sel, **kw: pg.click(sel, **kw))
    tap('.cs-g-hot[data-class="%s"]' % cls, force=True)
    pg.wait_for_function("() => window.__v2.charStage === 'detail'", timeout=8000, polling=250)
    pg.wait_for_timeout(430)
    tap('.cs-gbtn[data-gender="F"]' if gender == 'F' else '.cs-gbtn[data-gender="M"]')
    pg.wait_for_timeout(120)
    pg.fill('#csNameInput', name)
    pg.wait_for_timeout(120)
    tap('#csStart')
    pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000, polling=250)



def click_nav(pg, sel, pattern, timeout=60000, touch=False):
    """클릭 → 새 문서 commit 까지만 대기(헤드리스 소프트 렌더 부하로 load 가 늦어도 안전)."""
    if touch:
        pg.tap(sel)
    else:
        pg.click(sel)
    pg.wait_for_url(pattern, wait_until='commit', timeout=timeout)
    try:
        pg.wait_for_load_state('domcontentloaded', timeout=120000)
    except Exception:
        pass


def wait_act1_booted(pg, timeout=220000):
    """부트 대기 — 헤드리스가 CPU 부하로 35초를 넘기면 [다시 시도]가 뜨므로 자동으로 눌러 이어간다."""
    t0 = time.time()
    last_click = 0.0
    while time.time() - t0 < timeout / 1000.0:
        st = pg.evaluate("() => { const a = window.A1; const b = document.getElementById('a1BootRetry'); return { booted: !!(a && a.booted), retry: !!(b && !b.classList.contains('a1-hidden')) }; }")
        if st['booted']:
            break
        if st['retry'] and time.time() - last_click > 3.0:
            last_click = time.time()
            pg.evaluate("() => { const b = document.getElementById('a1BootRetry'); if (b) b.click(); }")
        pg.wait_for_timeout(600)
    pg.wait_for_function("() => window.A1 && window.A1.booted === true", timeout=30000, polling=250)
    pg.wait_for_timeout(700)


def wait_continue_restored(pg, timeout=120000):
    pg.wait_for_function("() => { const s = window.A1.saveState(); return s.restored === true || window.A1.opening().wake.active === true; }", timeout=timeout, polling=250)
    pg.evaluate("() => { window.__A1_PRELOAD_OFF = true; try { window.A1.setPreloadPaused(true); } catch (e) {} }")
    pg.wait_for_timeout(900)


def skip_wake_if_active(pg):
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=8000, polling=250)
    pg.wait_for_timeout(250)


# ═════════════════════════════════ A) 저장 없음 — 데스크톱 1440×900 ═════════════════════════════
def case_a(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        r = pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        record('A.index-200', r.status == 200, 'status=%s' % (r.status if r else None))
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'trailer'", timeout=15000, polling=250)
        first = pg.evaluate("() => ({ phase: window.__v2.phase, trailerOpen: window.__v2.state().trailerOpen, mode: window.__v2.state().trailerMode, skip: !!document.getElementById('trailerSkip') })")
        record('A.first-visit-trailer', first['phase'] == 'trailer' and first['trailerOpen'] and first['mode'] == 'first' and first['skip'], json.dumps(first, ensure_ascii=False))
        pg.click('#trailerSkip')
        pg.wait_for_function("() => window.__v2.phase === 'charselect'", timeout=8000, polling=250)

        # 재방문(트레일러 봄·저장 없음) → 타이틀 [여정 시작하기]
        pg.evaluate("(k) => { localStorage.setItem(k, '1'); localStorage.removeItem('darksalt_act1.auto.save_envelope_v1'); localStorage.removeItem('darksalt_act1.auto.save_envelope_v1.bak'); }", TRAILER_KEY)
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=15000, polling=250)
        pg.wait_for_timeout(450)
        t = pg.evaluate(TITLE_STATE_JS)
        record('A.fresh-title-visible', t['titleVisible'] and t['phase'] == 'title', json.dumps({'phase': t['phase'], 'titleVisible': t['titleVisible']}, ensure_ascii=False))
        record('A.fresh-only-start', (t['start'] and t['startText'] == '🕯️ 여정 시작하기' and (not t['cont']) and (not t['newb']) and (not t['saveBox']) and t['summary'] == ''),
               json.dumps({'start': t['start'], 'startText': t['startText'], 'cont': t['cont'], 'newb': t['newb'], 'saveBox': t['saveBox'], 'summary': t['summary']}, ensure_ascii=False))
        record('A.fresh-devlink-apose-removed', (not t['hasAposeLink']) and t['hasVfxLink'] and [l['href'] for l in t['links']] == ['./viewer-vfx.html'],
               json.dumps(t['links'], ensure_ascii=False))
        record('A.fresh-layout-desktop', (not t['overlaps']) and (not t['outOfView']), 'overlaps=%s outOfView=%s' % (t['overlaps'], t['outOfView']))
        shot(pg, 'title-fresh-desktop.png')
        r2 = pg.request.get(base + '/medieval-guild/viewer-apose.html')
        record('A.viewer-apose-file-kept', r2.status == 200, 'viewer-apose.html HTTP %d (파일 유지 · 링크만 제거)' % r2.status)
        r3 = pg.request.get(base + '/medieval-guild/viewer-vfx.html')
        record('A.viewer-vfx-file-kept', r3.status == 200, 'viewer-vfx.html HTTP %d' % r3.status)
        record('A.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


# ═════════════════════════════ B) 저장 있음 — 실제 플레이 생성 → 데스크톱 복귀 ═════════════════════════════
def case_b1(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        # 1) 새 여정(mode=new)으로 오두막 침대 기상 → 유품 → 동쪽 사냥터 → 레벨업 → 저장
        pg.goto(base + '/medieval-guild/act1.html?mode=new&class=ranger&gender=f&name=' + urllib.parse.quote('루나'), wait_until='domcontentloaded', timeout=150000)
        wait_act1_booted(pg)
        pg.wait_for_function("() => window.A1.opening().wake.active === true", timeout=20000, polling=250)
        boot = pg.evaluate("() => { const d = window.A1.debugState(); return { mode: d.mode, zone: d.zone, classId: d.classId, gender: d.gender, heroName: d.heroName, level: d.level, wake: d.opening.wake, bootMode: window.A1.saveState().bootMode, save: (() => { try { return localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); } catch (e) { return 'err'; } })() }; }")
        record('B1.mode-new-bed-wake', boot['mode'] == 'indoor' and boot['zone'] == 'cabin' and boot['classId'] == 'ranger' and boot['gender'] == 'f' and boot['heroName'] == '루나' and boot['wake']['active'] and boot['bootMode'] == 'new' and boot['save'] is None,
               json.dumps({k: boot[k] for k in ('mode', 'zone', 'classId', 'gender', 'heroName', 'level', 'bootMode')}, ensure_ascii=False) + ' wake.active=%s save=%s' % (boot['wake']['active'], boot['save']))
        skip_wake_if_active(pg)
        pg.evaluate("() => { window.__A1_PRELOAD_OFF = true; try { window.A1.setPreloadPaused(true); } catch (e) {} }")   # #887 배경 사전 로딩은 QA 캡처에서 끈다

        # 유품 획득(quest 0) → 저장: saveSnapshot 의 location.zoneId = cabin · cabinState · heirloom 기록
        pg.evaluate("() => { window.A1.forceQuest(0); window.A1.saveNow(); }")
        pg.wait_for_timeout(400)
        sp1 = stored_payload(pg)
        record('B1.save-location-cabin',
               sp1 and sp1['envelope']['format'] == 'save_envelope_v1' and sp1['payload']['location'] and sp1['payload']['location']['zoneId'] == 'cabin'
               and sp1['payload']['quest'][0]['done'] is True and sp1['payload']['heirloom'] and sp1['payload']['cabinState']['chestDone'] is True,
               'key=%s location=%s quest0=%s cabinState=%s' % (SAVE_KEY, json.dumps(sp1['payload'].get('location') if sp1 else None, ensure_ascii=False),
                                                              sp1['payload']['quest'][0]['done'] if sp1 else None, json.dumps(sp1['payload'].get('cabinState') if sp1 else None, ensure_ascii=False)))

        # 동쪽 사냥터 이동 → zone 자동 저장(location=east_field)
        pg.wait_for_function("() => !!(window.__A1EXT && window.__A1EXT.router)", timeout=25000, polling=250)
        for _ in range(20):
            ok = pg.evaluate("() => window.A1.zoneTravel('east_field', 'fromVillage', { via: 'qa' })")
            if ok:
                break
            pg.wait_for_timeout(400)
        pg.wait_for_function("() => { const d = window.A1.debugState(); return d.mode === 'east' && window.__A1EXT.travel.busy === false; }", timeout=150000, polling=250)
        pg.wait_for_timeout(600)
        sp2 = stored_payload(pg)
        record('B1.autosave-zone-location-east',
               sp2 and sp2['payload']['location'] and sp2['payload']['location']['zoneId'] == 'east_field' and sp2['payload']['location']['x'] is not None,
               'location=%s' % json.dumps(sp2['payload'].get('location') if sp2 else None, ensure_ascii=False))

        # 몹 처치로 실제 레벨업
        lv0 = pg.evaluate("() => window.A1.S.level")
        for _ in range(4):
            pg.evaluate("() => window.A1.cheatKillNearest(4)")
            pg.wait_for_timeout(300)
            lv = pg.evaluate("() => window.A1.S.level")
            if lv >= 2:
                break
        pg.wait_for_timeout(400)
        pg.evaluate("() => window.A1.giveMats()")
        # 위치 이동 후 수동 저장
        pg.evaluate("() => { window.A1.warp(30.5, 4.5); window.A1.saveNow(); }")
        pg.wait_for_timeout(350)
        snap = pg.evaluate("() => { const d = window.A1.debugState(); const s = window.A1.saveState(); return { level: d.level, exp: d.exp, gold: d.gold, mats: d.mats, pos: d.playerPos, classId: d.classId, gender: d.gender, heroName: d.heroName, quests: d.quests.map(q => q.done), heirloom: d.heirloom, equipped: d.equipped, zoneId: window.__A1EXT.zoneId, mode: d.mode, saveOk: s.restored, saved: s.save && s.save.hasSave }; }")
        record('B1.gameplay-leveled', lv0 == 1 and snap['level'] >= 2, 'Lv %s → %s · gold=%s · pos=%s' % (lv0, snap['level'], snap['gold'], snap['pos']))
        sp3 = stored_payload(pg)
        loc3 = sp3['payload'].get('location') if sp3 else None
        record('B1.saved-payload-location',
               sp3 and loc3 and loc3['zoneId'] == 'east_field' and abs(loc3['x'] - snap['pos']['x']) < 0.15 and abs(loc3['z'] - snap['pos']['z']) < 0.15
               and sp3['payload']['level'] == snap['level'] and sp3['payload']['quest'][0]['done'] is True and sp3['payload']['equipped']['weapon'] == 'heirloom',
               'location=%s level=%s weapon=%s' % (json.dumps(loc3, ensure_ascii=False), sp3['payload']['level'] if sp3 else None, (sp3['payload'].get('equipped') or {}).get('weapon') if sp3 else None))

        # 2) index.html → 타이틀 [이어하기] (저장 있음 → 트레일러 플래그 없어도 타이틀)
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=15000, polling=250)
        pg.wait_for_timeout(450)
        t = pg.evaluate(TITLE_STATE_JS)
        want_summary = '궁수 · Lv.%d · 동쪽 초보 사냥터' % snap['level']
        record('B1.title-continue-shown', t['titleVisible'] and (not t['start']) and t['cont'] and t['newb'] and t['saveBox'],
               json.dumps({'start': t['start'], 'cont': t['cont'], 'newb': t['newb'], 'saveBox': t['saveBox']}, ensure_ascii=False))
        record('B1.title-summary-line', t['summary'] == want_summary and t['contText'] == '🕯️ 이어하기' and t['newText'] == '새로 시작하기',
               'summary="%s" (want "%s") cont="%s" new="%s"' % (t['summary'], want_summary, t['contText'], t['newText']))
        record('B1.title-devlink-apose-removed', (not t['hasAposeLink']) and t['hasVfxLink'], json.dumps(t['links'], ensure_ascii=False))
        record('B1.title-layout-desktop', (not t['overlaps']) and (not t['outOfView']), 'overlaps=%s outOfView=%s btnSizes=%s' % (t['overlaps'], t['outOfView'], t['btnSizes']))
        shot(pg, 'title-continue-desktop.png')
        # B4(이어하기 복귀 검증)용 세션 저장 — 같은 서버 포트에서 새 컨텍스트로 이어 달린다
        try:
            ctx.storage_state(path=STATE_STORAGE)
            with open(STATE_SNAP, 'w', encoding='utf-8') as f:
                json.dump(snap, f, ensure_ascii=False)
        except Exception as e:
            record('B1.state-save', False, str(e)[:200])

        record('B1.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


# ═════════════════════════════ B4) 저장 있음 — 이어하기 복귀 (B1 세션 이어서 · 같은 포트) ═════════════════════════════
def case_b4(p, base):
    if not (os.path.exists(STATE_STORAGE) and os.path.exists(STATE_SNAP)):
        record('B4.missing-state', False, 'B1 상태 파일 없음 — B1을 먼저 실행해야 한다 (%s)' % STATE_STORAGE)
        return
    snap = json.load(open(STATE_SNAP, encoding='utf-8'))
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, storage_state=STATE_STORAGE)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        # 2) index.html → 타이틀 [이어하기] (저장 있음 → 트레일러 플래그 없어도 타이틀)
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=120000)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=30000, polling=250)
        pg.wait_for_timeout(450)
        t = pg.evaluate(TITLE_STATE_JS)
        want_summary = '궁수 · Lv.%d · 동쪽 초보 사냥터' % snap['level']
        record('B4.title-from-saved-session', t['titleVisible'] and (not t['start']) and t['cont'] and t['newb'] and t['saveBox'] and t['summary'] == want_summary,
               'summary="%s" (want "%s") btn=%s' % (t['summary'], want_summary, {'start': t['start'], 'cont': t['cont'], 'newb': t['newb']}))
        shot(pg, 'title-continue-desktop.png')

        # 3) [이어하기] 클릭 → 트레일러 없이 act1.html?mode=continue → 저장 위치·레벨·장비·퀘스트 복귀
        click_nav(pg, '#btn-continue', re.compile(r'.*/medieval-guild/act1\.html\?.*mode=continue.*'))
        u = urllib.parse.urlparse(pg.url)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        record('B4.continue-url', u.path.endswith('/medieval-guild/act1.html') and q.get('mode') == 'continue' and q.get('class') == 'ranger' and q.get('gender') == 'f' and q.get('name') == '루나',
               'url=%s' % pg.url[-140:])
        wait_act1_booted(pg)
        wait_continue_restored(pg)
        chk = pg.evaluate("""() => {
          const d = window.A1.debugState(); const s = window.A1.saveState();
          const hud = document.getElementById('hud-v3-root');
          return {
            bootMode: s.bootMode, resumed: s.resumed, restored: s.restored, restoredZone: s.restoredZone, restoredPos: s.restoredPos, restoreReason: s.restoreReason,
            mode: d.mode, zoneId: window.__A1EXT.zoneId, zone: d.zone, zoneName: d.zoneName, level: d.level, exp: d.exp, gold: d.gold, mats: d.mats,
            classId: d.classId, gender: d.gender, heroName: d.heroName, pos: d.playerPos, quests: d.quests.map(q => q.done),
            heirloom: d.heirloom, equipped: d.equipped, wake: d.opening.wake, openingPhase: d.opening.phase,
            wakeClassOnBody: document.body.classList.contains('a1-wake-cine'),
            hudOpacity: hud ? +getComputedStyle(hud).opacity : null,
            bootHidden: document.getElementById('a1Boot').classList.contains('a1-hidden') || document.getElementById('a1Boot').classList.contains('is-leaving'),
            zoneBanner: document.getElementById('a1ZoneName').textContent,
          };
        }""")
        record('B4.continue-restore-zone-pos',
               chk['mode'] == 'east' and chk['zoneId'] == 'east_field' and chk['restored'] and chk['restoredZone'] == 'east_field'
               and abs(chk['pos']['x'] - snap['pos']['x']) < 0.2 and abs(chk['pos']['z'] - snap['pos']['z']) < 0.2,
               'mode=%s zoneId=%s pos=%s savedPos=%s restoredPos=%s' % (chk['mode'], chk['zoneId'], chk['pos'], snap['pos'], chk['restoredPos']))
        record('B4.continue-restore-progress',
               chk['level'] == snap['level'] and chk['gold'] == snap['gold'] and chk['mats'] == snap['mats'] and chk['quests'] == snap['quests']
               and chk['heirloom'] and chk['heirloom']['stage'] == 1 and chk['classId'] == 'ranger' and chk['gender'] == 'f' and chk['heroName'] == '루나',
               json.dumps({'level': chk['level'], 'gold': chk['gold'], 'quests': chk['quests'], 'heirloom': chk['heirloom'], 'classId': chk['classId']}, ensure_ascii=False))
        record('B4.continue-no-wake-cutscene',
               chk['wake']['active'] is False and chk['wake']['done'] is True and chk['wake']['skipSource'] == 'continue' and chk['openingPhase'] == 'free'
               and chk['wakeClassOnBody'] is False and (chk['hudOpacity'] is None or chk['hudOpacity'] > 0.9),
               'wake=%s phase=%s wakeClass=%s hudOpacity=%s' % (json.dumps({k: chk['wake'][k] for k in ('active', 'done', 'skipped', 'skipSource')}, ensure_ascii=False), chk['openingPhase'], chk['wakeClassOnBody'], chk['hudOpacity']))
        shot(pg, 'act1-continue-east-desktop.png')

        record('B4.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()




# ═════════════════════════════ B2) 합성 저장(cabin · 전사 Lv.3) — 오두막 저장 좌표 복귀 ═════════════════════════════
def case_b2(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && (window.__v2.phase === 'title' || window.__v2.phase === 'trailer')", timeout=15000, polling=250)
        inject_save(pg, make_payload(classId='warrior', gender='m', heroName='아셀', level=3,
                                     location={'zoneId': 'cabin', 'mode': 'indoor', 'x': -0.88, 'z': -0.42, 'yaw': 2.476, 'label': '외진 오두막'},
                                     respawn={'checkpointId': 'cabin', 'deathCount': 0, 'respawnCount': 0},
                                     cabinState={'cinemaDone': True, 'chestDone': True, 'doorOpen': False}))
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=15000, polling=250)
        pg.wait_for_timeout(350)
        t2 = pg.evaluate(TITLE_STATE_JS)
        record('B2.cabin-save-summary', t2['summary'] == '전사 · Lv.3 · 외진 오두막', 'summary="%s"' % t2['summary'])
        click_nav(pg, '#btn-continue', re.compile(r'.*/medieval-guild/act1\.html\?.*mode=continue.*'))
        wait_act1_booted(pg)
        wait_continue_restored(pg)
        c2 = pg.evaluate("() => { const d = window.A1.debugState(); const s = window.A1.saveState(); return { mode: d.mode, zone: d.zone, zoneId: window.__A1EXT.zoneId, pos: d.playerPos, level: d.level, classId: d.classId, wake: d.opening.wake, restoredZone: s.restoredZone, restoredPos: s.restoredPos, hudHidden: document.body.classList.contains('a1-wake-cine') }; }")
        record('B2.cabin-continue-restore',
               c2['mode'] == 'indoor' and c2['zone'] == 'cabin' and c2['restoredZone'] == 'cabin' and c2['level'] == 3 and c2['classId'] == 'warrior'
               and abs(c2['pos']['x'] + 0.88) < 0.2 and abs(c2['pos']['z'] + 0.42) < 0.2 and c2['wake']['active'] is False and c2['wake']['skipSource'] == 'continue' and c2['hudHidden'] is False,
               json.dumps({k: c2[k] for k in ('mode', 'zone', 'level', 'classId', 'pos', 'restoredZone', 'restoredPos')}, ensure_ascii=False) + ' wake.active=%s hudHidden=%s' % (c2['wake']['active'], c2['hudHidden']))
        record('B2.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


# ═════════════════════════════ B3) 합성 저장(village · 도적 Lv.2) — 고향 마을 광장 저장 좌표 복귀 ═════════════════════════════
def case_b3(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && (window.__v2.phase === 'title' || window.__v2.phase === 'trailer')", timeout=15000, polling=250)
        inject_save(pg, make_payload(classId='rogue', gender='m', heroName='그림자', level=2,
                                     location={'zoneId': 'village', 'mode': 'outdoor', 'x': 0.0, 'z': 4.2, 'yaw': 3.14159, 'label': '작은 고향 마을'},
                                     respawn={'checkpointId': 'village_bonfire', 'deathCount': 0, 'respawnCount': 0}))
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=15000, polling=250)
        pg.wait_for_timeout(350)
        t3 = pg.evaluate(TITLE_STATE_JS)
        record('B3.village-save-summary', t3['summary'] == '도적 · Lv.2 · 작은 고향 마을', 'summary="%s"' % t3['summary'])
        click_nav(pg, '#btn-continue', re.compile(r'.*/medieval-guild/act1\.html\?.*mode=continue.*'))
        wait_act1_booted(pg)
        wait_continue_restored(pg)
        c3 = pg.evaluate("() => { const d = window.A1.debugState(); const s = window.A1.saveState(); return { mode: d.mode, zone: d.zone, zoneName: d.zoneName, pos: d.playerPos, level: d.level, classId: d.classId, wake: d.opening.wake, restoredZone: s.restoredZone, restoredPos: s.restoredPos, hudHidden: document.body.classList.contains('a1-wake-cine') }; }")
        record('B3.village-continue-restore',
               c3['mode'] == 'outdoor' and c3['restoredZone'] == 'village' and c3['level'] == 2 and c3['classId'] == 'rogue'
               and abs(c3['pos']['x'] - 0.0) < 0.8 and abs(c3['pos']['z'] - 4.2) < 0.8 and c3['wake']['active'] is False and c3['wake']['skipSource'] == 'continue' and c3['hudHidden'] is False,
               json.dumps({k: c3[k] for k in ('mode', 'zone', 'zoneName', 'level', 'classId', 'pos', 'restoredZone', 'restoredPos')}, ensure_ascii=False) + ' wake.active=%s hudHidden=%s' % (c3['wake']['active'], c3['hudHidden']))
        record('B3.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


# ═════════════════════════════ C) 저장 없음 — 모바일 844×390 ═════════════════════════════
def case_c(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'trailer'", timeout=15000, polling=250)
        record('C.first-visit-trailer-mobile', pg.evaluate("() => window.__v2.state().trailerOpen && window.__v2.phase === 'trailer'"), '첫 접속 트레일러 자동 재생(모바일)')
        pg.evaluate("(k) => localStorage.setItem(k, '1')", TRAILER_KEY)
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=15000, polling=250)
        pg.wait_for_timeout(450)
        t = pg.evaluate(TITLE_STATE_JS)
        record('C.fresh-title-mobile', t['start'] and t['startText'] == '🕯️ 여정 시작하기' and (not t['cont']) and (not t['newb']) and (not t['saveBox']) and (not t['hasAposeLink']) and t['hasVfxLink'],
               json.dumps({'start': t['start'], 'cont': t['cont'], 'newb': t['newb'], 'summary': t['summary'], 'links': [l['href'] for l in t['links']]}, ensure_ascii=False))
        record('C.fresh-layout-mobile', (not t['overlaps']) and (not t['outOfView']) and all(b['h'] >= 34 and b['w'] >= 80 for b in t['btnSizes'] if b['w'] > 0),
               'overlaps=%s outOfView=%s btnSizes=%s' % (t['overlaps'], t['outOfView'], t['btnSizes']))
        shot(pg, 'title-fresh-mobile.png')

        # [여정 시작하기] → 노을 절벽 → 전사 ♀ 테스 → 오두막 Skip → act1.html?mode=new → 침대 기상
        pg.tap('#btn-start')
        pg.wait_for_function("() => window.__v2.phase === 'charselect' && window.__v2.charStage === 'group'", timeout=8000, polling=250)
        record('C.start-button-to-cliff', pg.evaluate("() => window.__v2.phase === 'charselect' && window.__v2.charStage === 'group'"), '여정 시작하기 → 노을 절벽 1단계')
        pick_hero_on_cliff(pg, 'warrior', 'F', '테스', touch=True)
        pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000, polling=250)
        click_nav(pg, '#cabinSkip', re.compile(r'.*/medieval-guild/act1\.html\?.*'), touch=True)
        u = urllib.parse.urlparse(pg.url)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        record('C.fresh-act1-url-mode-new', q.get('mode') == 'new' and q.get('class') == 'warrior' and q.get('gender') == 'f' and q.get('name') == '테스', 'q=%s' % json.dumps(q, ensure_ascii=False))
        wait_act1_booted(pg)
        pg.wait_for_function("() => window.A1.opening().wake.active === true", timeout=20000, polling=250)
        w0 = pg.evaluate("() => { const d = window.A1.debugState(); return { mode: d.mode, zone: d.zone, classId: d.classId, gender: d.gender, heroName: d.heroName, level: d.level, heirloom: d.heirloom, q0: d.quests[0].done, wake: d.opening.wake, bootMode: window.A1.saveState().bootMode, save: (() => { try { return localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); } catch (e) { return 'err'; } })() }; }")
        record('C.fresh-act1-bed-wake', w0['mode'] == 'indoor' and w0['zone'] == 'cabin' and w0['classId'] == 'warrior' and w0['gender'] == 'f' and w0['heroName'] == '테스' and w0['level'] == 1 and w0['heirloom'] is None and w0['q0'] is False and w0['wake']['active'] and w0['bootMode'] == 'new' and w0['save'] is None,
               json.dumps({k: w0[k] for k in ('mode', 'zone', 'classId', 'gender', 'heroName', 'level', 'heirloom', 'q0', 'bootMode')}, ensure_ascii=False) + ' wake.active=%s save=%s' % (w0['wake']['active'], w0['save']))
        skip_wake_if_active(pg)
        wpos = pg.evaluate("() => window.A1.debugState().playerPos")
        record('C.fresh-wake-bed-spot', abs(wpos['x'] - 1.20) < 0.15 and abs(wpos['z'] - 0.00) < 0.15, '기상 착지=%s (침대 옆 1.20, 0.00)' % wpos)
        record('C.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


# ═════════════════════════════ D) 저장 있음 — 모바일 844×390 · 새로 시작하기 확인 ═════════════════════════════
def case_d(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        pg.goto(base + '/medieval-guild/index.html', wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'trailer'", timeout=15000, polling=250)
        pg.evaluate("(k) => localStorage.setItem(k, '1')", TRAILER_KEY)
        inj = inject_save(pg, make_payload())
        record('D.inject-save', inj and inj['ok'] and inj['raw'] and inj['key'] == SAVE_KEY, '%s → %s' % (SAVE_KEY, inj['key'] if inj else None))
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function("() => window.__v2 && window.__v2.phase === 'title'", timeout=15000, polling=250)
        pg.wait_for_timeout(450)
        t = pg.evaluate(TITLE_STATE_JS)
        record('D.continue-title-mobile',
               t['titleVisible'] and (not t['start']) and t['cont'] and t['newb'] and t['saveBox'] and t['summary'] == '궁수 · Lv.4 · 동쪽 초보 사냥터'
               and t['contText'] == '🕯️ 이어하기' and t['newText'] == '새로 시작하기' and (not t['hasAposeLink']) and t['hasVfxLink'],
               'summary="%s" cont="%s" new="%s"' % (t['summary'], t['contText'], t['newText']))
        record('D.continue-layout-mobile', (not t['overlaps']) and (not t['outOfView']) and all(b['h'] >= 34 and b['w'] >= 80 for b in t['btnSizes'] if b['w'] > 0),
               'overlaps=%s outOfView=%s btnSizes=%s' % (t['overlaps'], t['outOfView'], t['btnSizes']))
        shot(pg, 'title-continue-mobile.png')

        # [새로 시작하기] → 확인 모달
        pg.tap('#btn-new')
        pg.wait_for_function("() => window.__v2.state().confirmNewOpen === true", timeout=5000, polling=250)
        pg.wait_for_timeout(350)
        cf = pg.evaluate(CONFIRM_STATE_JS)
        shot(pg, 'title-confirm-mobile.png')
        record('D.confirm-modal-open',
               (not cf['hidden']) and cf['on'] and cf['msg'] == '기존 저장 기록을 초기화하고 새 여정을 시작할까요?' and cf['okText'] == '초기화하고 새로 시작' and cf['cancelText'] == '취소'
               and cf['cardInVp'] and cf['okInVp'] and cf['cancelInVp'] and cf['okSize']['h'] >= 30 and cf['cancelSize']['h'] >= 30,
               json.dumps({'msg': cf['msg'], 'okText': cf['okText'], 'cancelText': cf['cancelText'], 'cardInVp': cf['cardInVp'], 'okSize': cf['okSize'], 'cancelSize': cf['cancelSize'], 'focused': cf['focused']}, ensure_ascii=False))

        # [취소] → 닫힘 · 저장 유지 · 타이틀 유지
        pg.tap('#confirmNewCancel')
        pg.wait_for_function("() => window.__v2.state().confirmNewOpen === false", timeout=5000, polling=250)
        pg.wait_for_timeout(350)
        cf2 = pg.evaluate(CONFIRM_STATE_JS)
        after_cancel = pg.evaluate("() => { let raw = null; try { raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); } catch (e) {} return { raw: !!raw, phase: window.__v2.phase, save: window.__v2.getTitleSave(), titleHidden: document.getElementById('ov-title').classList.contains('hidden') }; }")
        record('D.confirm-cancel', cf2['hidden'] and (not cf2['open']) and after_cancel['raw'] and after_cancel['save'] and after_cancel['phase'] == 'title' and (not after_cancel['titleHidden']),
               json.dumps({'hidden': cf2['hidden'], 'raw': after_cancel['raw'], 'phase': after_cancel['phase'], 'saveLevel': after_cancel['save']['level'] if after_cancel['save'] else None}, ensure_ascii=False))

        # 다시 [새로 시작하기] → [확인] → 초기화 → 오프닝 트레일러(first)
        pg.tap('#btn-new')
        pg.wait_for_function("() => window.__v2.state().confirmNewOpen === true", timeout=5000, polling=250)
        pg.wait_for_timeout(300)
        pg.tap('#confirmNewOk')
        pg.wait_for_function("() => window.__v2.phase === 'trailer' && window.__v2.state().trailerOpen === true", timeout=8000, polling=250)
        pg.wait_for_timeout(400)
        after_ok = pg.evaluate("() => { const st = window.__v2.state(); let main = null, bak = null; try { main = localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); bak = localStorage.getItem('darksalt_act1.auto.save_envelope_v1.bak'); } catch (e) {} return { phase: st.phase, trailerOpen: st.trailerOpen, trailerMode: st.trailerMode, confirmOpen: st.confirmNewOpen, save: st.save, main: !!main, bak: !!bak, titleHidden: document.getElementById('ov-title').classList.contains('hidden'), skip: !!document.getElementById('trailerSkip') }; }")
        record('D.confirm-ok-clears-and-trailer',
               after_ok['phase'] == 'trailer' and after_ok['trailerOpen'] and after_ok['trailerMode'] == 'first' and (not after_ok['confirmOpen']) and (not after_ok['main']) and (not after_ok['bak'])
               and after_ok['save'] is None and after_ok['titleHidden'] and after_ok['skip'],
               json.dumps(after_ok, ensure_ascii=False))
        # 트레일러 Skip → 노을 절벽 → 전사 ♀ 테스 → 오두막 Skip → act1.html?mode=new → 침대 기상
        pg.tap('#trailerSkip')
        pg.wait_for_function("() => window.__v2.phase === 'charselect' && window.__v2.charStage === 'group'", timeout=8000, polling=250)
        pick_hero_on_cliff(pg, 'warrior', 'F', '테스', touch=True)
        pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000, polling=250)
        pg.wait_for_timeout(450)
        click_nav(pg, '#cabinSkip', re.compile(r'.*/medieval-guild/act1\.html\?.*'), touch=True)
        u = urllib.parse.urlparse(pg.url)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        record('D.new-act1-url-mode-new', q.get('mode') == 'new' and q.get('class') == 'warrior' and q.get('gender') == 'f' and q.get('name') == '테스', 'q=%s' % json.dumps(q, ensure_ascii=False))
        wait_act1_booted(pg)
        pg.wait_for_function("() => window.A1.opening().wake.active === true", timeout=20000, polling=250)
        nw = pg.evaluate("() => { const d = window.A1.debugState(); return { mode: d.mode, zone: d.zone, classId: d.classId, gender: d.gender, heroName: d.heroName, level: d.level, heirloom: d.heirloom, q0: d.quests[0].done, wake: d.opening.wake, bootMode: window.A1.saveState().bootMode, gold: d.gold, save: (() => { try { return localStorage.getItem('darksalt_act1.auto.save_envelope_v1'); } catch (e) { return 'err'; } })() }; }")
        record('D.new-after-confirm-bed-wake',
               nw['mode'] == 'indoor' and nw['zone'] == 'cabin' and nw['classId'] == 'warrior' and nw['gender'] == 'f' and nw['heroName'] == '테스' and nw['level'] == 1 and nw['heirloom'] is None and nw['q0'] is False and nw['gold'] == 0 and nw['wake']['active'] and nw['bootMode'] == 'new' and nw['save'] is None,
               json.dumps({k: nw[k] for k in ('mode', 'zone', 'classId', 'gender', 'heroName', 'level', 'heirloom', 'q0', 'gold', 'bootMode')}, ensure_ascii=False) + ' wake.active=%s save=%s' % (nw['wake']['active'], nw['save']))
        skip_wake_if_active(pg)
        zpos = pg.evaluate("() => window.A1.debugState().playerPos")
        record('D.new-wake-bed-spot', abs(zpos['x'] - 1.20) < 0.15 and abs(zpos['z'] - 0.00) < 0.15, '기상 착지=%s' % zpos)
        record('D.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


# ═════════════════════════════ E) ?mode=continue 인데 저장 없음 → 안전 폴백 ═════════════════════════════
def case_e(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')   # #887 배경 사전 로딩 QA 스위치
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    try:
        pg.goto(base + '/medieval-guild/act1.html?mode=continue&class=warrior&gender=m&name=' + urllib.parse.quote('아셀'), wait_until='domcontentloaded', timeout=150000)
        wait_act1_booted(pg)
        pg.wait_for_function("() => window.A1.opening().wake.active === true", timeout=20000, polling=250)
        fb = pg.evaluate("() => { const d = window.A1.debugState(); const s = window.A1.saveState(); return { mode: d.mode, zone: d.zone, classId: d.classId, level: d.level, wakeActive: d.opening.wake.active, resumed: s.resumed, restored: s.restored, bootMode: s.bootMode }; }")
        record('E.continue-without-save-fallback-wake', fb['mode'] == 'indoor' and fb['zone'] == 'cabin' and fb['wakeActive'] and fb['resumed'] is False and fb['restored'] is False and fb['level'] == 1 and fb['bootMode'] == 'continue',
               json.dumps(fb, ensure_ascii=False))
        record('E.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:300])
    finally:
        ctx.close()
        browser.close()


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    t0 = time.time()
    only = [s.strip().upper() for s in (os.environ.get('T67_CASES') or '').split(',') if s.strip()]
    with sync_playwright() as p:
        for name, fn in [('A', case_a), ('B1', case_b1), ('B4', case_b4), ('B2', case_b2), ('B3', case_b3), ('C', case_c), ('D', case_d), ('E', case_e)]:
            if only and name not in only:
                continue
            ts = time.time()
            try:
                fn(p, base)
            except Exception as e:
                record(name + '.exception', False, '%s: %s' % (type(e).__name__, str(e)[:400]))
            print('— case %s %.1fs —' % (name, time.time() - ts), flush=True)
    srv.shutdown()
    npass = sum(1 for r in RESULTS if r['ok'])
    nfail = len(RESULTS) - npass
    print('\n=== RESULT %d PASS / %d FAIL (%.1fs) ===' % (npass, nfail, time.time() - t0), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print('FAILED:', r['case'], '—', r['detail'], flush=True)
    report_path = os.path.join(OUT, 'title-continue-report.json')
    merged = list(RESULTS)
    if only:
        try:
            prev = json.load(open(report_path, encoding='utf-8'))
            keep = []
            for r in prev.get('results', []):
                c = r.get('case', '')
                if any(c == k + '.exception' or c.startswith(k + '.') for k in only):
                    continue
                keep.append(r)
            merged = keep + list(RESULTS)
        except Exception:
            merged = list(RESULTS)
    mpass = sum(1 for r in merged if r['ok']); mfail = len(merged) - mpass
    try:
        with open(report_path, 'w', encoding='utf-8') as f:
            json.dump({'pass': mpass, 'fail': mfail, 'results': merged}, f, ensure_ascii=False, indent=1)
    except Exception as e:
        print('report write fail:', e)
    return 0 if nfail == 0 else 1


if __name__ == '__main__':
    sys.exit(main())
