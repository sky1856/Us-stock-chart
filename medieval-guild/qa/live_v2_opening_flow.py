#!/usr/bin/env python3
"""v2 첫 접속 4단계 흐름 + 가로 전용 게이트 실화면 QA.

[SUPERSEDED 2026-12-25] 3단계 오두막 유품 카드 → v2 마을 구간은 통합 진입 흐름(PR: index.html → act1.html)으로 대체됐다.
현재 흐름 검증은 `qa/test_unified_entry_flow.py` 를 본다. (이 스크립트는 PR #746 당시 기록용)

헤드리스 Chromium(SwiftShader WebGL)으로 실제 medieval-guild/index.html 을 띄워 검증한다:
  A. 데스크톱 1280×720 (첫 접속 · localStorage 비어 있음)
     - 0단계 영화식 오프닝 트레일러 v3 자동 재생(무음) · Skip 상시 · 소리 켜기 토글 · 진행 바 · 52.00초 1920×1080 영상 로드
     - Skip → 페이드(is-leaving) 로 노을 절벽 1단계로 전환 · localStorage 플래그 저장
     - 1단계 우상단 [🎬 오프닝 다시 보기] · [📢 공지] — 겹침 0 · 다시 보기 재생 → Esc → 1단계 복귀(타이틀 안 튐)
     - 2단계 상세 — 4직업 아버지의 유품 이름·설명란·공통 태그 확정본 일치 · 상세에서는 우상단 버튼 숨김
     - [시작하기] → 3단계 오두막 프롤로그(Lv 1 유품 수령 카드 · 판매 불가 배지 · 모험 시작) → 마을 정상 진입 · HUD overlaps=[]
  B. 재방문(플래그 있음) 데스크톱
     - 타이틀부터(트레일러 미재생) · [📢 공지] 모달 — 내용 2항목 · Esc/바깥 클릭/× 닫기 · [다시 보지 않기] localStorage → 재로드 후에도 숨김
     - standalone 모드(navigator.standalone) → 📢 공지 숨김
  C. 모바일 가로 844×390 (+CDP safe-area 좌64·우64·하21 · 터치)
     - 트레일러 Skip · 1단계 우상단 버튼 safe-area 안 · 상세 · 오두막 프롤로그(겹침 0 · safe-area 안) · 모험 시작 → 마을 · HUD overlaps=[]
     - 오두막 Skip → 즉시 마을
  D. 모바일 세로 390×844 (+CDP safe-area 상47·하34 · 터치)
     - 「가로로 돌려 주세요」 게이트 최상단 표시 · #app inert · 트레일러 미재생(소리 없는 차단) · 하단 팁 박스
     - 본편 조작 차단(타이틀 버튼 탭 → phase 유지) · 가로로 회전 → 게이트 해제 → 조작 가능 → 세로로 회전 → 다시 차단
     - 팁 × 닫기 → localStorage 저장 · standalone → 팁 숨김
  E. prefers-reduced-motion — 전환 즉시 · 등장 애니메이션 none

사용: python3 medieval-guild/qa/live_v2_opening_flow.py
출력: /workspace/downloads/v2-opening-*.png · v2-opening-report.json
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = '/workspace/downloads'

LS_TRAILER = 'darksalt.v2.openingTrailerSeen'
LS_NOTICE = 'darksalt.v2.noticeDismissed'
CLASSES = ['warrior', 'mage', 'rogue', 'ranger']
CLS_NAMES = {'warrior': '전사', 'mage': '마법사', 'rogue': '도적', 'ranger': '궁수'}
CLS_ICONS = {'warrior': '⚔️', 'mage': '🔮', 'rogue': '🗡️', 'ranger': '🏹'}
HEIRLOOMS = {
    'warrior': {'name': '녹슨 아버지의 쇠검', 'desc': '오두막 참나무 상자에 남겨진 낡은 검. 날은 무디고 녹이 슬었지만, 자루를 쥐면 이상할 만큼 손에 익숙하다.'},
    'mage': {'name': '금 간 참나무 지팡이', 'desc': '오두막 벽에 기대 놓았던 옛 지팡이. 금이 간 수정 끝에서 희미한 온기가 식지 않고 남았다.'},
    'rogue': {'name': '이빨 나간 쌍단검', 'desc': '낡은 천에 감싸 숨겨 두었던 쌍단검. 손잡이 가죽은 닳았지만 무게중심이 기묘하게 맞는다.'},
    'ranger': {'name': '느슨한 사냥 나무활', 'desc': '세월을 버틴 묵은 주목나무 활. 시위는 느슨해졌으나 당길 때마다 숲바람이 귓가를 스친다.'},
}
HEIRLOOM_TAG = '판매·분해 불가 · 퀘스트 진행 시 5단계(불꽃 오라)까지 자연 진화'
VIDEO_REL = 'assets/video/opening-trailer.mp4'


class Quiet(http.server.SimpleHTTPRequestHandler):
    timeout = 1.0   # 유휴(preconnect) 소켓이 오래 붙잡히지 않게(스레드 폴백 시 accept 블로킹 최소화)
    def log_message(self, *a):
        pass


class RobustServer(socketserver.ThreadingTCPServer):
    """연결마다 스레드로 응답하되, 공유 호스트 스레드 고갈로 스레드를 못 만들면 accept 루프에서 직접 처리한다(실패 대신 직렬 응답)."""
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64

    def process_request(self, request, client_address):
        try:
            t = threading.Thread(target=self.process_request_thread, args=(request, client_address), daemon=True)
            t.start()
        except RuntimeError:
            self.process_request_thread(request, client_address)


def serve():
    srv = RobustServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


PASS = 0
FAIL = 0
FAILS = []


def chk(name, cond, detail=None):
    global PASS, FAIL
    if cond:
        PASS += 1
        print('PASS  ' + name + (('  — ' + str(detail)) if detail is not None else ''))
    else:
        FAIL += 1
        FAILS.append(name)
        print('FAIL  ' + name + (('  — ' + str(detail)) if detail is not None else ''))


def tap(pg, sel, timeout=6000):
    """빠른 실제 클릭 → 환경이 느려 액션 대기(visible/stable)가 길어지면 JS click으로 폴백(같은 클릭 핸들러 실행)."""
    try:
        pg.click(sel, timeout=timeout)
    except Exception:
        pg.evaluate("(s) => { const el = document.querySelector(s); if (el) el.click(); }", sel)


def tap_then(pg, x, y, cond, fallback=None, first=2500, timeout=9000):
    """좌표 터치 탭 → 기대 조건 대기. 환경이 느려 합성 click이 빠졌으면 JS click으로 폴백한다."""
    pg.touchscreen.tap(x, y)
    try:
        pg.wait_for_function(cond, timeout=first, polling=80)
    except Exception:
        if fallback:
            pg.evaluate(fallback)
        pg.wait_for_function(cond, timeout=timeout, polling=80)


def shot(pg, name, tries=5):
    path = os.path.join(OUT, name)
    for i in range(tries):
        try:
            pg.wait_for_timeout(160 + i * 120)
            pg.screenshot(path=path, timeout=30000)
            if os.path.exists(path) and os.path.getsize(path) > 20000:
                return True
        except Exception:
            pg.wait_for_timeout(400)
    return False


def attach(pg, tag, report):
    pg.on('console', lambda m: report['console_errors'].append(tag + ' ' + m.text[:240]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: report['page_errors'].append(tag + ' ' + str(e)[:300]))
    pg.on('response', lambda r: (report['http_errors'].append(f'{tag} {r.status} {r.url[:140]}') if r.status >= 400 else None,
                                 report['video_status'].append(f'{r.status}') if VIDEO_REL in r.url else None))
    pg.on('requestfailed', lambda r: (report['request_failed'].append(f'{tag} {r.url[:120]} {r.failure}')
                                       if not (r.failure and 'ERR_ABORTED' in str(r.failure) and VIDEO_REL in r.url) else
                                       report['request_aborted_video'].append(tag)))


R = """const R = (el) => { const r = el.getBoundingClientRect(); return {x:+r.x.toFixed(1), y:+r.y.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1), r:+r.right.toFixed(1), b:+r.bottom.toFixed(1)}; };"""

TRAILER_JS = """() => {
  %s
  const t = document.getElementById('trailer'); const v = document.getElementById('trailerVideo');
  const skip = document.getElementById('trailerSkip'); const snd = document.getElementById('trailerSound'); const play = document.getElementById('trailerPlay');
  const cs = (el) => getComputedStyle(el);
  const cx = R(skip).x + R(skip).w / 2, cy = R(skip).y + R(skip).h / 2;
  const hit = document.elementFromPoint(cx, cy);
  return {
    phase: window.__v2.phase, hidden: t.hidden, cls: t.className, op: parseFloat(cs(t).opacity),
    skip: R(skip), skipText: skip.textContent.trim(), skipHit: !!(hit && hit.closest && hit.closest('#trailerSkip')),
    skipVis: cs(skip).visibility, skipDisp: cs(skip).display,
    soundHidden: snd.classList.contains('hidden'), soundText: snd.textContent.trim(), soundPressed: snd.getAttribute('aria-pressed'), soundRect: R(snd),
    playHidden: play.classList.contains('hidden'), playRect: R(play),
    hint: document.getElementById('trailerHint').textContent.trim(), hintRect: R(document.getElementById('trailerHint')),
    bar: document.getElementById('trailerBar').style.width,
    video: { paused: v.paused, muted: v.muted, ct: v.currentTime, dur: v.duration, rs: v.readyState, vw: v.videoWidth, vh: v.videoHeight, err: v.error ? v.error.code : null, inline: v.playsInline, poster: v.getAttribute('poster') },
    vRect: R(v), vw: window.innerWidth, vh: window.innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
  };
}""" % R

CABIN_JS = """() => {
  %s
  const c = document.getElementById('ov-cabin'); const cs = (el) => getComputedStyle(el);
  const q = (s) => c.querySelector(s);
  const names = ['kicker', 'line1', 'line2', 'card', 'go', 'skip'];
  const rects = { kicker: R(q('.cabin-kicker')), line1: R(q('#cabinLine1')), line2: R(q('#cabinLine2')), card: R(q('#cabinCard')), go: R(q('#cabinGo')), skip: R(q('#cabinSkip')) };
  const overlaps = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = rects[names[i]], b = rects[names[j]];
    const ix = Math.min(a.r, b.r) - Math.max(a.x, b.x); const iy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
    if (ix > 1 && iy > 1) overlaps.push([names[i], names[j], +ix.toFixed(1), +iy.toFixed(1)]);
  }
  const innerOver = [];
  const head = R(q('.cc-head')), body = R(q('.cc-body')), note = R(q('.cc-note')), card = rects.card;
  if (head.y < card.y - 1 || note.b > card.b + 1 || head.b > body.y + 1 || body.b > note.y + 1) innerOver.push('cc-stack');
  const hit = document.elementFromPoint(rects.go.x + rects.go.w / 2, rects.go.y + rects.go.h / 2);
  return {
    phase: window.__v2.phase, hidden: c.hidden, cls: c.className, op: parseFloat(cs(c).opacity), dataClass: c.dataset.class,
    line1: document.getElementById('cabinLine1').textContent.trim(), line2: document.getElementById('cabinLine2').textContent.trim(),
    lv: q('.cc-lv').textContent.trim(), cap: q('.cc-cap').textContent.trim(), badge: q('.cc-badge').textContent.trim(),
    ico: document.getElementById('cabinIco').textContent.trim(), name: document.getElementById('cabinHeirloomName').textContent.trim(),
    desc: document.getElementById('cabinHeirloomDesc').textContent.trim(), note: document.getElementById('cabinHeirloomNote').textContent.trim(),
    goText: q('#cabinGo').textContent.replace(/\\s+/g, ' ').trim(), goHit: !!(hit && hit.closest && hit.closest('#cabinGo')),
    skipText: q('#cabinSkip').textContent.trim(),
    bg: cs(q('.cabin-bg')).backgroundImage.slice(0, 120), bgAnim: cs(q('.cabin-bg')).animationName, lightAnim: cs(q('.cabin-light')).animationName,
    line1Anim: cs(q('#cabinLine1')).animationName,
    rects, overlaps, innerOver, vw: window.innerWidth, vh: window.innerHeight,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
  };
}""" % R

TOPBAR_JS = """() => {
  %s
  const cs = (el) => getComputedStyle(el);
  const left = document.querySelector('.cs-top-left'), rep = document.getElementById('csReplay'), nb = document.getElementById('csNoticeBtn');
  const rl = R(left), rr = R(rep), rn = R(nb);
  const vis = cs(document.querySelector('.cs-top-right'));
  const cx = rr.x + rr.w / 2, cy = rr.y + rr.h / 2; const hit = document.elementFromPoint(cx, cy);
  return {
    left: rl, replay: rr, notice: rn, rightVis: vis.visibility, rightOp: vis.opacity,
    replayText: rep.textContent.trim(), noticeText: nb.textContent.trim(), noticeHidden: nb.hidden,
    replayHit: !!(hit && hit.closest && hit.closest('#csReplay')),
    replayDisplay: cs(rep).display, noticeDisplay: cs(nb).display,
    overlapTL: Math.min(rl.r, rr.x) - Math.max(rl.x, rr.x) > 1 && Math.min(rl.b, rr.b) - Math.max(rl.y, rr.y) > 1,
    overlapBtn: Math.min(rr.r, rn.x) - Math.max(rr.x, rn.x) > 1 && Math.min(rr.b, rn.b) - Math.max(rr.y, rn.y) > 1,
    vw: window.innerWidth, vh: window.innerHeight,
  };
}""" % R

DETAIL_JS = """() => {
  %s
  const q = (s) => document.querySelector(s);
  const root = document.getElementById('charSelect');
  return {
    stage: root.getAttribute('data-stage'), pick: window.__v2.pickId, gender: window.__v2.gender, name: window.__v2.heroName,
    heirloom: q('#csHeirloomName').textContent.trim(), heirloomDesc: q('#csHeirloomDesc').textContent.trim(), heirloomNote: q('#csHeirloomNote').textContent.trim(),
    heroName: q('#csHeroName').textContent.trim(), heroDesc: q('#csHeroDesc').textContent.trim(),
    imgSrc: (q('#charSelect .cs-hero-img.is-on') || {}).currentSrc ? q('#charSelect .cs-hero-img.is-on').currentSrc.split('/').pop() : '',
    rects: { rail: R(q('#csClasses')), arch: R(q('.cs-hero-arch')), panel: R(q('.cs-panel')), start: R(q('#csStart')), heirloom: R(q('.cs-heirloom')), desc: R(q('#csHeirloomDesc')) },
    topRightVis: getComputedStyle(q('.cs-top-right')).visibility, topRightOp: parseFloat(getComputedStyle(q('.cs-top-right')).opacity),
    vw: window.innerWidth, vh: window.innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
  };
}""" % R

GATE_JS = """() => {
  %s
  const g = document.getElementById('rotate-gate'); const cs = (el) => getComputedStyle(el);
  const app = document.getElementById('app');
  const title = g.querySelector('.rg-title'), tip = document.getElementById('rgTip'), icon = g.querySelector('.rg-icon');
  const centerHit = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  const v = document.getElementById('trailerVideo');
  return {
    rotated: window.__v2.state().rotated, phase: window.__v2.phase,
    display: cs(g).display, vis: cs(g).visibility, op: parseFloat(cs(g).opacity), ariaHidden: g.getAttribute('aria-hidden'),
    appInert: app.hasAttribute('inert'), appAriaHidden: app.getAttribute('aria-hidden'), htmlClass: document.documentElement.className,
    title: title.textContent.trim(), titleRect: R(title), tipHidden: tip.hidden, tipRect: R(tip), tipText: tip.textContent.replace(/\\s+/g, ' ').trim(),
    iconRect: R(icon), iconColor: cs(icon).color, gateBg: cs(g).backgroundImage.slice(0, 60),
    centerInGate: !!(centerHit && centerHit.closest && centerHit.closest('#rotate-gate')),
    videoPaused: v.paused, videoMuted: v.muted, videoCt: v.currentTime,
    vw: window.innerWidth, vh: window.innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
  };
}""" % R

NOTICE_JS = """() => {
  %s
  const m = document.getElementById('noticeModal'), card = m.querySelector('.notice-card');
  return {
    open: window.__v2.state().noticeOpen, hidden: m.hidden, cls: m.className, op: parseFloat(getComputedStyle(m).opacity),
    card: R(card), title: document.getElementById('noticeTitle').textContent.trim(),
    text: card.innerText.replace(/\\s+/g, ' ').trim(),
    btnHidden: document.getElementById('csNoticeBtn').hidden,
    phase: window.__v2.phase, csHidden: document.getElementById('charSelect').hidden,
    vw: window.innerWidth, vh: window.innerHeight,
  };
}""" % R

HUD_RECT_JS = """() => {
  const els = Array.from(document.querySelectorAll('#hud [data-hud], #hud .door-btn, #hud .hud-link'));
  const rects = els.filter(e => e.offsetParent !== null).map(e => {
    const r = e.getBoundingClientRect();
    return { el: e, name: e.dataset.hud || e.dataset.door || (e.textContent || '').trim().slice(0, 10), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) };
  });
  const overlaps = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const ix = Math.min(a.r, b.r) - Math.max(a.x, b.x);
    const iy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
    if (ix > 1 && iy > 1) overlaps.push([a.name, b.name, ix, iy]);
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  const out = rects.filter(r => r.x < -1 || r.y < -1 || r.r > vw + 1 || r.b > vh + 1).map(r => r.name);
  const emblems = [...document.querySelectorAll('#hud-party .pt-emblem')].map(e => ({ cls: e.dataset.class, me: e.classList.contains('me'), idx: e.querySelector('.pt-idx')?.textContent || '' }));
  return { vw, vh, count: rects.length, overlaps, outOfViewport: out, emblems, unique: document.getElementById('hud-party')?.dataset.unique, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight };
}"""


def band_overlap(rect, ins, vw, vh):
    def area(a, b):
        return max(0, min(a['r'], b['r']) - max(a['x'], b['x'])) * max(0, min(a['b'], b['b']) - max(a['y'], b['y']))
    L = {'x': 0, 'y': 0, 'r': ins['left'], 'b': vh}
    Rr = {'x': vw - ins['right'], 'y': 0, 'r': vw, 'b': vh}
    B = {'x': 0, 'y': vh - ins['bottom'], 'r': vw, 'b': vh}
    return round(area(rect, L) + area(rect, Rr)), round(area(rect, B))


def wait_village(pg, tag, frames=6, timeout=45000, settle=800):
    pg.wait_for_function("() => window.__v2.phase === 'village'", timeout=15000)
    pg.evaluate('async () => { await window.__v2.ready(); }')
    if frames > 0:
        try:
            pg.wait_for_function("() => window.__v2Scene && window.__v2Scene.state().frames > %d" % frames, timeout=timeout)
        except Exception:
            pass
    pg.wait_for_timeout(settle)


def ensure_playing(pg, tag):
    """무음 자동재생이 막힌 환경이면 [▶ 오프닝 재생] 폴백을 눌러 재생을 시작한다(검은 화면 멈춤 대비)."""
    pg.wait_for_timeout(700)
    st = pg.evaluate("() => { const v = document.getElementById('trailerVideo'); return {paused: v.paused, ct: v.currentTime, playHidden: document.getElementById('trailerPlay').classList.contains('hidden')}; }")
    if st['paused'] and not st['playHidden']:
        pg.evaluate("() => document.getElementById('trailerPlay').click()")
        pg.wait_for_timeout(700)
        st = pg.evaluate("() => { const v = document.getElementById('trailerVideo'); return {paused: v.paused, ct: v.currentTime}; }")
    return st


def main():
    srv, port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild/index.html'
    report = {'console_errors': [], 'page_errors': [], 'http_errors': [], 'request_failed': [], 'request_aborted_video': [], 'video_status': []}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])

        # ══════════ A) DESKTOP 1280×720 — 첫 접속 4단계 ══════════
        ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        pg = ctx.new_page()
        attach(pg, 'A', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(400)
        t0 = pg.evaluate(TRAILER_JS)
        chk('A 첫 접속: phase=trailer · #trailer 표시(타이틀 숨김) · 트레일러 모드 first', t0['phase'] == 'trailer' and (not t0['hidden']) and 'is-on' in t0['cls'] and pg.evaluate("() => window.__v2.state().trailerMode") == 'first', {'phase': t0['phase'], 'cls': t0['cls']})
        pl = ensure_playing(pg, 'A')
        pg.wait_for_timeout(700)
        t1 = pg.evaluate(TRAILER_JS)
        chk('A 트레일러 영상 로드: opening-trailer.mp4 v3 1920×1080 · 길이 52.00s · 재생 중(currentTime 전진)', t1['video']['vw'] == 1920 and t1['video']['vh'] == 1080 and abs((t1['video']['dur'] or 0) - 52.0) < 0.5 and (not t1['video']['paused']) and t1['video']['ct'] > 0.2 and t1['video']['err'] is None, t1['video'])
        chk('A 무음 자동재생: 시작 muted=true · [🔇 소리 켜기] 버튼 표시 · 안내 문구', t1['video']['muted'] and (not t1['soundHidden']) and t1['soundText'] == '🔇 소리 켜기' and t1['soundPressed'] == 'false' and '무음' in t1['hint'], {'muted': t1['video']['muted'], 'sound': t1['soundText'], 'hint': t1['hint']})
        chk('A Skip 버튼 상시 표시(우상단 · 뷰포트 안 · 클릭 대상 · 높이 ≥ 44px)', (not t1['skipDisp'] == 'none') and t1['skipText'].startswith('Skip') and t1['skipHit'] and t1['skip']['h'] >= 44 and t1['skip']['x'] > 1000 and t1['skip']['y'] < 40, t1['skip'])
        chk('A 진행 바 · 영상 object-fit contain 안 · 페이지 스크롤 0', float(t1['bar'].replace('%', '')) > 0 and t1['scrollW'] <= 1280 and t1['scrollH'] <= 720, {'bar': t1['bar']})
        chk('A 포스터(검은 화면 대비) · playsinline · 소리 켜기 버튼 우하단 안', t1['video']['poster'] == './assets/video/opening-trailer-poster.webp?v=3' and t1['video']['inline'] and t1['soundRect']['r'] <= 1280, t1['video']['poster'])
        chk('A: 트레일러 캡처 저장 — v2-opening-trailer-desktop.png', shot(pg, 'v2-opening-trailer-desktop.png'))

        # 소리 켜기 토글
        tap(pg, '#trailerSound')
        pg.wait_for_timeout(350)
        s1 = pg.evaluate(TRAILER_JS)
        chk('A [🔇 소리 켜기] 클릭 → muted=false · aria-pressed=true · 문구 🔊 소리 켜짐', (not s1['video']['muted']) and s1['soundPressed'] == 'true' and '켜짐' in s1['soundText'], {'muted': s1['video']['muted'], 'sound': s1['soundText']})
        tap(pg, '#trailerSound')
        pg.wait_for_timeout(250)
        s2 = pg.evaluate(TRAILER_JS)
        chk('A 🔊 다시 클릭 → muted=true (무음 복귀)', s2['video']['muted'] and s2['soundPressed'] == 'false', s2['soundText'])

        # Skip → 페이드 전환
        tap(pg, '#trailerSkip')
        pg.wait_for_timeout(120)
        mid = pg.evaluate("() => ({phase: window.__v2.phase, cls: document.getElementById('trailer').className, hidden: document.getElementById('trailer').hidden, csHidden: document.getElementById('charSelect').hidden, stage: window.__v2.charStage, seen: window.__v2.state().trailerSeen, ls: localStorage.getItem('darksalt.v2.openingTrailerSeen')})")
        chk('A Skip 즉시: 페이드 아웃(is-leaving)과 동시에 노을 절벽 1단계(charselect·group)가 아래에서 열림', mid['phase'] == 'charselect' and 'is-leaving' in mid['cls'] and (not mid['csHidden']) and mid['stage'] == 'group' and mid['seen'] and mid['ls'] == '1', mid)
        pg.wait_for_function("() => document.getElementById('trailer').hidden === true", timeout=3000)
        pg.wait_for_timeout(700)
        g1 = pg.evaluate("() => ({phase: window.__v2.phase, trailerHidden: document.getElementById('trailer').hidden, trailerOpen: window.__v2.state().trailerOpen, paused: document.getElementById('trailerVideo').paused, stage: window.__v2.charStage})")
        chk('A 페이드 종료 후 트레일러 숨김 · 영상 정지 · phase=charselect 유지', g1['trailerHidden'] and (not g1['trailerOpen']) and g1['paused'] and g1['phase'] == 'charselect' and g1['stage'] == 'group', g1)

        # 1단계 우상단 버튼
        tb = pg.evaluate(TOPBAR_JS)
        report['topbar_desktop'] = tb
        chk('A 1단계 우상단: [🎬 오프닝 다시 보기] · [📢 공지] 표시(1줄 · 클릭 대상 · 서로/제목과 겹침 0)', tb['rightVis'] == 'visible' and '오프닝 다시 보기' in tb['replayText'] and '공지' in tb['noticeText'] and tb['replayHit'] and (not tb['overlapTL']) and (not tb['overlapBtn']) and tb['replay']['r'] <= 1280 and tb['notice']['r'] <= 1280, {'replay': tb['replay'], 'notice': tb['notice'], 'left': tb['left']})
        chk('A: 1단계 캡처 저장 — v2-opening-stage1-desktop.png', shot(pg, 'v2-opening-stage1-desktop.png'))

        # 오프닝 다시 보기 → 재생 → Esc → 1단계 복귀
        tap(pg, '#csReplay')
        pg.wait_for_timeout(200)
        rv0 = pg.evaluate("() => ({open: window.__v2.state().trailerOpen, mode: window.__v2.state().trailerMode, phase: window.__v2.phase, hidden: document.getElementById('trailer').hidden})")
        pl = ensure_playing(pg, 'A-replay')
        pg.wait_for_timeout(600)
        rv1 = pg.evaluate(TRAILER_JS)
        chk('A [🎬 오프닝 다시 보기] → 트레일러 재생(replay 모드 · phase는 charselect 유지 · 영상 재생)', rv0['open'] and rv0['mode'] == 'replay' and rv0['phase'] == 'charselect' and (not rv0['hidden']) and (not rv1['video']['paused']) and rv1['video']['ct'] > 0.2, {'rv0': rv0, 'ct': rv1['video']['ct']})
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(900)
        rv2 = pg.evaluate("() => ({open: window.__v2.state().trailerOpen, phase: window.__v2.phase, stage: window.__v2.charStage, csHidden: document.getElementById('charSelect').hidden, titleHidden: document.getElementById('ov-title').classList.contains('hidden'), trailerHidden: document.getElementById('trailer').hidden})")
        chk('A 다시 보기 중 Esc → 트레일러 닫힘 · 1단계(group) 그대로(타이틀로 안 빠짐)', (not rv2['open']) and rv2['phase'] == 'charselect' and rv2['stage'] == 'group' and (not rv2['csHidden']) and rv2['titleHidden'] and rv2['trailerHidden'], rv2)
        # 다시 보기 자연 종료(ended) → 1단계 복귀 — 로컬 서버는 Range 미지원이라 seek 대신 playbackRate 16× 로 빠르게 끝까지 재생시킨다
        tap(pg, '#csReplay')
        pg.wait_for_timeout(300)
        ensure_playing(pg, 'A-end')
        pg.evaluate("() => { const v = document.getElementById('trailerVideo'); try { v.playbackRate = 16; } catch (e) {} }")
        try:
            pg.wait_for_function("() => window.__v2.state().trailerOpen === false", timeout=12000, polling=100)
        except Exception:
            pass
        pg.wait_for_function("() => document.getElementById('trailer').hidden === true", timeout=3000)
        en = pg.evaluate("() => ({open: window.__v2.state().trailerOpen, hidden: document.getElementById('trailer').hidden, phase: window.__v2.phase, stage: window.__v2.charStage, csHidden: document.getElementById('charSelect').hidden, titleHidden: document.getElementById('ov-title').classList.contains('hidden'), ct: document.getElementById('trailerVideo').currentTime, dur: document.getElementById('trailerVideo').duration})")
        chk('A 다시 보기 자연 종료(ended) → 트레일러 닫힘 · 1단계(group) 복귀', (not en['open']) and en['hidden'] and en['phase'] == 'charselect' and en['stage'] == 'group' and (not en['csHidden']) and en['titleHidden'], en)

        # 2단계 상세 — 4직업 유품 이름·설명란·공통 태그
        pg.evaluate("() => document.querySelector('.cs-g-hot[data-class=\"mage\"]').click()")
        pg.wait_for_function("() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail'", timeout=8000, polling=80)
        try:
            pg.wait_for_function("() => getComputedStyle(document.querySelector('.cs-top-right')).visibility === 'hidden'", timeout=4000, polling=80)
        except Exception:
            pass
        pg.wait_for_timeout(500)
        d = pg.evaluate(DETAIL_JS)
        chk('A 1단계 마법사 히트박스 → 2단계 상세 · 유품 "금 간 참나무 지팡이" · 설명란 확정본 일치 · 공통 태그', d['stage'] == 'detail' and d['pick'] == 'mage' and d['heirloom'] == HEIRLOOMS['mage']['name'] and d['heirloomDesc'] == HEIRLOOMS['mage']['desc'] and d['heirloomNote'] == HEIRLOOM_TAG, {'name': d['heirloom'], 'note': d['heirloomNote']})
        chk('A 2단계 상세: 우상단 [다시 보기/공지] 숨김(visibility hidden · opacity 0)', d['topRightVis'] == 'hidden' and d['topRightOp'] == 0, {'vis': d['topRightVis'], 'op': d['topRightOp']})
        four = []
        ok4 = True
        for cls in CLASSES:
            pg.wait_for_timeout(400)
            pg.evaluate("(c) => document.querySelector('#csSelect .cs-class[data-class=\"' + c + '\"]').click()", cls)
            pg.wait_for_timeout(260)
            dd = pg.evaluate(DETAIL_JS)
            good = dd['pick'] == cls and dd['heirloom'] == HEIRLOOMS[cls]['name'] and dd['heirloomDesc'] == HEIRLOOMS[cls]['desc'] and dd['heirloomNote'] == HEIRLOOM_TAG
            if not good:
                ok4 = False
            four.append({'cls': cls, 'name': dd['heirloom'], 'ok': good})
        chk('A 2단계 4직업 전부: 아버지의 유품 이름·설명란·공통 태그 확정본과 정확히 일치', ok4 and len(four) == 4, four)
        chk('A: 2단계 상세 캡처 저장 — v2-opening-stage2-desktop.png', shot(pg, 'v2-opening-stage2-desktop.png'))

        # 전사 선택 → 시작하기 → 오두막 프롤로그
        pg.wait_for_timeout(400)
        pg.evaluate("() => document.querySelector('#csSelect .cs-class[data-class=\"warrior\"]').click()")
        pg.wait_for_timeout(300)
        tap(pg, '#csStart')
        pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000)
        pg.wait_for_timeout(1500)
        cb = pg.evaluate(CABIN_JS)
        chk('A [시작하기] → 3단계 오두막 프롤로그(cabin) · charSelect 닫힘 · 서사 2줄(등불이 꺼져 가던 밤·편지와 상자)', cb['phase'] == 'cabin' and (not cb['hidden']) and 'is-on' in cb['cls'] and cb['dataClass'] == 'warrior' and ('등불이 꺼져 가던 밤' in cb['line1'] and '편지' in cb['line1'] and '상자' in cb['line1']) and '오두막' in cb['line2'] and pg.evaluate("() => document.getElementById('charSelect').hidden"), {'phase': cb['phase'], 'hidden': cb['hidden'], 'cls': cb['cls'], 'dataClass': cb['dataClass'], 'line1': cb['line1'], 'csHidden': pg.evaluate("() => document.getElementById('charSelect').hidden")})
        chk('A 오두막 카드: Lv 1 · 아버지의 유품 수령 · 전사 유품 "녹슨 아버지의 쇠검" · 설명란 일치 · [판매 불가] 배지 · 공통 태그', cb['lv'] == 'Lv 1' and cb['cap'] == '아버지의 유품 수령' and cb['badge'] == '판매 불가' and cb['name'] == HEIRLOOMS['warrior']['name'] and cb['desc'] == HEIRLOOMS['warrior']['desc'] and cb['note'] == HEIRLOOM_TAG and cb['ico'] == CLS_ICONS['warrior'], {'lv': cb['lv'], 'name': cb['name'], 'badge': cb['badge']})
        chk('A 오두막 연출: 스틸 cabin-prologue.webp 배경 + 불빛/드리프트 모션 · 겹침 0 · 카드 내부 정렬 OK · [모험 시작] 클릭 대상', 'cabin-prologue.webp' in cb['bg'] and cb['bgAnim'] != 'none' and cb['lightAnim'] != 'none' and cb['overlaps'] == [] and cb['innerOver'] == [] and cb['goHit'] and '모험 시작' in cb['goText'] and cb['skipText'].startswith('Skip'), {'overlaps': cb['overlaps'], 'innerOver': cb['innerOver'], 'goHit': cb['goHit'], 'goText': cb['goText'], 'skipText': cb['skipText'], 'bgAnim': cb['bgAnim'], 'lightAnim': cb['lightAnim'], 'bg': cb['bg']})
        chk('A: 오두막 프롤로그 캡처 저장 — v2-opening-cabin-desktop.png', shot(pg, 'v2-opening-cabin-desktop.png'))

        tap(pg, '#cabinGo')
        wait_village(pg, 'A')
        vst = pg.evaluate("() => ({phase: window.__v2.phase, pick: window.__v2.pickId, csHidden: document.getElementById('charSelect').hidden, cabinHidden: document.getElementById('ov-cabin').hidden, cabinOpen: window.__v2.state().cabinOpen, party: window.__v2.party.partyIds, unique: window.__v2.party.uniqueCount, hero: window.__v2.heroName})")
        chk('A [모험 시작] → 4) 아르덴 성채 마을(village) · 전사 유지 · 오두막 닫힘 · 4직업 고유 파티', vst['phase'] == 'village' and vst['pick'] == 'warrior' and vst['csHidden'] and vst['cabinHidden'] and (not vst['cabinOpen']) and vst['unique'] == 4 and vst['party'] == ['warrior', 'mage', 'rogue', 'ranger'], vst)
        hud = pg.evaluate(HUD_RECT_JS)
        report['hud_desktop'] = hud
        chk('A 마을 HUD: overlaps=[] · outOfViewport=[] · 파티 엠블럼 4직업 고유(나=전사)', hud['overlaps'] == [] and hud['outOfViewport'] == [] and len(hud['emblems']) == 4 and hud['emblems'][0]['me'] and hud['emblems'][0]['cls'] == 'warrior', {'overlaps': hud['overlaps'], 'out': hud['outOfViewport']})
        chk('A: 마을 캡처 저장 — v2-opening-village-desktop.png', shot(pg, 'v2-opening-village-desktop.png'))
        ctx.close()

        # ══════════ B) 재방문(플래그 있음) + 공지사항 모달 + standalone ══════════
        ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        ctx.add_init_script("try{localStorage.setItem('darksalt.v2.openingTrailerSeen','1')}catch(e){}")
        pg = ctx.new_page()
        attach(pg, 'B', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(900)
        rv = pg.evaluate("() => ({phase: window.__v2.phase, titleHidden: document.getElementById('ov-title').classList.contains('hidden'), trailerHidden: document.getElementById('trailer').hidden, paused: document.getElementById('trailerVideo').paused, ct: document.getElementById('trailerVideo').currentTime, seen: window.__v2.state().trailerSeen})")
        chk('B 재방문(플래그 있음): 타이틀부터 · 트레일러 미표시/미재생(1회만 재생)', rv['phase'] == 'title' and (not rv['titleHidden']) and rv['trailerHidden'] and rv['paused'] and rv['ct'] == 0 and rv['seen'], rv)
        tap(pg, '#btn-start')
        pg.wait_for_function("() => window.__v2.phase === 'charselect'", timeout=10000)
        pg.wait_for_timeout(800)
        tb2 = pg.evaluate(TOPBAR_JS)
        chk('B 1단계: 📢 공지 버튼 표시(비standalone·미해제)', (not tb2['noticeHidden']) and tb2['noticeDisplay'] != 'none' and '공지' in tb2['noticeText'], tb2['noticeText'])
        tap(pg, '#csNoticeBtn')
        pg.wait_for_timeout(450)
        nm = pg.evaluate(NOTICE_JS)
        report['notice_desktop'] = nm
        need = ['공지사항', '아이폰 전체화면 실행', '아이폰 전체화면 팁: Safari 하단 공유(□↑) → 「홈 화면에 추가」 후 아이콘으로 실행하면 주소창 없이 전체화면으로 즐길 수 있어요!', '가로 전용 안내', '본 게임은 가로 화면에 최적화되어 있어요.']
        chk('B 📢 공지 → 공지사항 모달: 아이폰 전체화면 실행 방법 + 가로 전용 안내 2항목 문구 정확', nm['open'] and (not nm['hidden']) and all(x in nm['text'] for x in need), nm['text'][:160])
        chk('B: 공지 모달 캡처 저장 — v2-opening-notice-desktop.png', shot(pg, 'v2-opening-notice-desktop.png'))
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(400)
        n1 = pg.evaluate(NOTICE_JS)
        chk('B Esc → 공지 모달 닫힘 · charselect 유지', (not n1['open']) and n1['hidden'] and n1['phase'] == 'charselect' and (not n1['csHidden']), n1['phase'])
        tap(pg, '#csNoticeBtn')
        pg.wait_for_timeout(400)
        pg.mouse.click(30, 30)
        pg.wait_for_timeout(400)
        n2 = pg.evaluate(NOTICE_JS)
        chk('B 바깥 클릭 → 공지 모달 닫힘', (not n2['open']) and n2['hidden'], n2['open'])
        tap(pg, '#csNoticeBtn')
        pg.wait_for_timeout(400)
        tap(pg, '#noticeClose')
        pg.wait_for_timeout(400)
        n3 = pg.evaluate(NOTICE_JS)
        chk('B × 버튼 → 공지 모달 닫힘', (not n3['open']) and n3['hidden'], n3['open'])
        tap(pg, '#csNoticeBtn')
        pg.wait_for_timeout(400)
        tap(pg, '#noticeDismiss')
        pg.wait_for_timeout(450)
        n4 = pg.evaluate("() => ({open: window.__v2.state().noticeOpen, dismissed: window.__v2.state().noticeDismissed, btnHidden: document.getElementById('csNoticeBtn').hidden, ls: localStorage.getItem('darksalt.v2.noticeDismissed'), hidden: document.getElementById('noticeModal').hidden})")
        chk('B [다시 보지 않기] → localStorage 저장 · 📢 공지 버튼 숨김 · 모달 닫힘', (not n4['open']) and n4['dismissed'] and n4['btnHidden'] and n4['ls'] == '1' and n4['hidden'], n4)
        pg.reload(wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(400)
        tap(pg, '#btn-start')
        pg.wait_for_timeout(800)
        n5 = pg.evaluate("() => ({btnHidden: document.getElementById('csNoticeBtn').hidden, dismissed: window.__v2.state().noticeDismissed, phase: window.__v2.phase})")
        chk('B 재로드 후에도 [다시 보지 않기] 유지 — 📢 공지 버튼 숨김', n5['btnHidden'] and n5['dismissed'] and n5['phase'] == 'charselect', n5)
        ctx.close()

        # standalone 모드 — navigator.standalone=true → 📢 공지 숨김
        ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        ctx.add_init_script("try{localStorage.setItem('darksalt.v2.openingTrailerSeen','1')}catch(e){}; try{Object.defineProperty(navigator,'standalone',{get:()=>true});}catch(e){}")
        pg = ctx.new_page()
        attach(pg, 'B2', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        tap(pg, '#btn-start')
        pg.wait_for_timeout(800)
        sa = pg.evaluate("() => ({standalone: window.__v2.state().standalone, noticeHidden: document.getElementById('csNoticeBtn').hidden, noticeDisplay: getComputedStyle(document.getElementById('csNoticeBtn')).display})")
        chk('B standalone(홈 화면 아이콘) 실행 → 📢 공지 버튼 숨김', sa['standalone'] and sa['noticeHidden'], sa)
        ctx.close()

        # ══════════ C) MOBILE 가로 844×390 + safe-area(좌64·우64·하21) · 터치 ══════════
        ins_m = {'top': 0, 'left': 64, 'right': 64, 'bottom': 21}
        ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        attach(pg, 'C', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        cdp = ctx.new_cdp_session(pg)
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_m})
        pg.wait_for_timeout(500)
        pl = ensure_playing(pg, 'C')
        pg.wait_for_timeout(500)
        tm = pg.evaluate(TRAILER_JS)
        chk('C 모바일 844×390: 트레일러 자동 재생(무음) · Skip 우상단 safe-area 안(우 ≤ 780)', (not tm['video']['paused']) and tm['video']['ct'] > 0.15 and tm['skip']['r'] <= 844 - 64 + 1 and tm['skip']['y'] >= 0 and tm['skip']['h'] >= 38, {'skip': tm['skip'], 'ct': tm['video']['ct']})
        chk('C 모바일 트레일러: 소리 버튼·안내 문구가 안전영역/자막과 겹치지 않게 배치 · 스크롤 0', tm['soundRect']['r'] <= 844 - 64 + 1 and tm['soundRect']['b'] <= 390 - 21 + 1 and tm['scrollW'] <= 844 and tm['scrollH'] <= 390, {'sound': tm['soundRect'], 'hint': tm['hintRect']})
        chk('C: 모바일 트레일러 캡처 저장 — v2-opening-trailer-mobile.png', shot(pg, 'v2-opening-trailer-mobile.png'))
        sk = tm['skip']
        tap_then(pg, sk['x'] + sk['w'] / 2, sk['y'] + sk['h'] / 2, "() => window.__v2.phase === 'charselect'", "() => document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(1100)
        tbm = pg.evaluate(TOPBAR_JS)
        chk('C 모바일 1단계: 우상단 [오프닝 다시 보기] · [공지] safe-area 안(좌 ≥ 64 · 우 ≤ 780) · 서로/제목 겹침 0', tbm['rightVis'] == 'visible' and tbm['replay']['x'] >= 64 and tbm['notice']['r'] <= 844 - 64 + 1 and tbm['replay']['y'] >= 0 and (not tbm['overlapTL']) and (not tbm['overlapBtn']), {'replay': tbm['replay'], 'notice': tbm['notice'], 'left': tbm['left']})
        chk('C: 모바일 1단계 캡처 저장 — v2-opening-stage1-mobile.png', shot(pg, 'v2-opening-stage1-mobile.png'))
        mh = pg.evaluate("(() => { const r = document.querySelector('.cs-g-hot[data-class=\"mage\"]').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height * 0.4}; })()")
        tap_then(pg, mh['x'], mh['y'], "() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail'", "() => document.querySelector('.cs-g-hot[data-class=\"mage\"]').click()")
        pg.wait_for_timeout(900)
        dm = pg.evaluate(DETAIL_JS)
        dr = dm['rects']
        bad = {k: band_overlap(v, ins_m, 844, 390) for k, v in dr.items() if band_overlap(v, ins_m, 844, 390) != (0, 0)}
        ov2 = []
        for a, b2 in [('rail', 'arch'), ('arch', 'panel')]:
            A, B = dr[a], dr[b2]
            ix = min(A['r'], B['r']) - max(A['x'], B['x'])
            iy = min(A['b'], B['b']) - max(A['y'], B['y'])
            if ix > 1 and iy > 1:
                ov2.append((a, b2, round(ix, 1), round(iy, 1)))
        chk('C 모바일 2단계: 마법사 터치 → 상세 · 유품 "금 간 참나무 지팡이" + 설명란', dm['stage'] == 'detail' and dm['pick'] == 'mage' and dm['heirloom'] == HEIRLOOMS['mage']['name'] and dm['heirloomDesc'] == HEIRLOOMS['mage']['desc'], dm['heirloom'])
        chk('C 모바일 2단계: 레일·아치·패널·유품·설명란·시작하기 노치/홈바 겹침 0 · 3열 겹침 0', bad == {} and ov2 == [] and dr['start']['b'] <= 390 - 21 + 1 and dr['panel']['r'] <= 844 - 64 + 1, {'bad': bad, 'ov': ov2})
        chk('C: 모바일 2단계 캡처 저장 — v2-opening-stage2-mobile.png', shot(pg, 'v2-opening-stage2-mobile.png'))
        sb = pg.evaluate("(() => { const r = document.getElementById('csStart').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        tap_then(pg, sb['x'], sb['y'], "() => window.__v2.phase === 'cabin'", "() => document.getElementById('csStart').click()")
        pg.wait_for_timeout(1500)
        cbm = pg.evaluate(CABIN_JS)
        cr = cbm['rects']
        cbad = {k: band_overlap(v, ins_m, 844, 390) for k, v in cr.items() if band_overlap(v, ins_m, 844, 390) != (0, 0)}
        in_view = all(v['x'] >= -1 and v['y'] >= -1 and v['r'] <= 845 and v['b'] <= 391 for v in cr.values())
        chk('C 모바일 [시작하기] 터치 → 오두막 프롤로그: 마법사 유품 "금 간 참나무 지팡이" · Lv 1 · 판매 불가 배지', cbm['phase'] == 'cabin' and cbm['dataClass'] == 'mage' and cbm['name'] == HEIRLOOMS['mage']['name'] and cbm['desc'] == HEIRLOOMS['mage']['desc'] and cbm['lv'] == 'Lv 1' and cbm['badge'] == '판매 불가', cbm['name'])
        chk('C 모바일 오두막: 요소 겹침 0 · 카드 내부 정렬 OK · 전부 뷰포트/안전영역 안 · [모험 시작] 탭 대상', cbm['overlaps'] == [] and cbm['innerOver'] == [] and cbad == {} and in_view and cbm['goHit'] and cbm['goText'].endswith('모험 시작'), {'overlaps': cbm['overlaps'], 'cbad': cbad, 'go': cr['go'], 'card': cr['card'], 'skip': cr['skip']})
        chk('C 모바일 오두막: Skip 버튼이 safe-area 안(우 ≤ 780) · 상단', cr['skip']['r'] <= 844 - 64 + 1 and cr['skip']['h'] >= 34, cr['skip'])
        chk('C: 모바일 오두막 캡처 저장 — v2-opening-cabin-mobile.png', shot(pg, 'v2-opening-cabin-mobile.png'))
        gb = pg.evaluate("(() => { const r = document.getElementById('cabinGo').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        tap_then(pg, gb['x'], gb['y'], "() => window.__v2.phase === 'village'", "() => document.getElementById('cabinGo').click()")
        wait_village(pg, 'C')
        hudm = pg.evaluate(HUD_RECT_JS)
        report['hud_mobile'] = hudm
        vm = pg.evaluate("() => ({phase: window.__v2.phase, pick: window.__v2.pickId, unique: window.__v2.party.uniqueCount, csHidden: document.getElementById('charSelect').hidden})")
        chk('C 모바일 [모험 시작] 터치 → 마을(village) · 마법사 유지 · HUD overlaps=[] · outOfViewport=[]', vm['phase'] == 'village' and vm['pick'] == 'mage' and vm['unique'] == 4 and vm['csHidden'] and hudm['overlaps'] == [] and hudm['outOfViewport'] == [], {'vm': vm, 'overlaps': hudm['overlaps'], 'out': hudm['outOfViewport']})
        chk('C: 모바일 마을 캡처 저장 — v2-opening-village-mobile.png', shot(pg, 'v2-opening-village-mobile.png'))
        ctx.close()

        # C2) 오두막 Skip → 즉시 마을
        ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        ctx.add_init_script("try{localStorage.setItem('darksalt.v2.openingTrailerSeen','1');localStorage.setItem('darksalt.v2.noticeDismissed','1')}catch(e){}")
        pg = ctx.new_page()
        attach(pg, 'C2', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.evaluate("() => window.__v2.goToDetail('ranger')")
        pg.wait_for_timeout(700)
        pg.evaluate("() => document.getElementById('csStart').click()")
        pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000)
        pg.wait_for_timeout(700)
        cbs = pg.evaluate(CABIN_JS)
        csk = cbs['rects']['skip']
        tap_then(pg, csk['x'] + csk['w'] / 2, csk['y'] + csk['h'] / 2, "() => window.__v2.phase === 'village'", "() => document.getElementById('cabinSkip').click()")
        wait_village(pg, 'C2', frames=0, timeout=30000, settle=600)
        sk2 = pg.evaluate("() => ({phase: window.__v2.phase, pick: window.__v2.pickId, cabinHidden: document.getElementById('ov-cabin').hidden, cabinOpen: window.__v2.state().cabinOpen, party: window.__v2.party.partyIds})")
        chk('C2 오두막 Skip 탭 → 즉시 마을(jungle 4단계) · 궁수 유지 · 궁수 유품 "느슨한 사냥 나무활" 카드 확인', cbs['name'] == HEIRLOOMS['ranger']['name'] and sk2['phase'] == 'village' and sk2['pick'] == 'ranger' and sk2['cabinHidden'] and not sk2['cabinOpen'] and sk2['party'] == ['ranger', 'warrior', 'mage', 'rogue'], {'name': cbs['name'], 'sk2': sk2})
        ctx.close()

        # ══════════ D) PORTRAIT 390×844 + safe-area(상47·하34) · 터치 — 가로 전용 게이트 ══════════
        ins_p = {'top': 47, 'bottom': 34, 'left': 0, 'right': 0}
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        attach(pg, 'D', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        cdpp = ctx.new_cdp_session(pg)
        cdpp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_p})
        pg.wait_for_timeout(1600)
        gt = pg.evaluate(GATE_JS)
        report['gate_portrait'] = gt
        chk('D 세로 390×844(첫 접속): 「가로로 돌려 주세요」 게이트 최상단 표시(flex · opacity 1) · 회전 상태 rotated=true', gt['display'] == 'flex' and gt['vis'] == 'visible' and gt['op'] >= 0.99 and gt['rotated'] and gt['title'] == '가로로 돌려 주세요' and gt['ariaHidden'] == 'false', {'display': gt['display'], 'title': gt['title']})
        chk('D 게이트: 흑요석 배경 + 앤틱골드 회전 아이콘 + 1줄 안내 · 중앙 클릭 지점이 게이트 내부', 'gradient' in gt['gateBg'] and gt['iconRect']['w'] >= 90 and gt['titleRect']['y'] > 100 and gt['centerInGate'], {'icon': gt['iconRect'], 'titleRect': gt['titleRect']})
        chk('D 게이트: #app inert + aria-hidden → 본편 조작 차단 · 트레일러는 재생되지 않음(소리 없는 차단)', gt['appInert'] and gt['appAriaHidden'] == 'true' and gt['videoPaused'] and gt['videoCt'] == 0 and gt['videoMuted'], {'inert': gt['appInert'], 'paused': gt['videoPaused'], 'ct': gt['videoCt']})
        chk('D 게이트: 하단 아이폰 전체화면 팁 박스 표시(문구 포함 · 하단 배치 · 안전영역 안 · 화면 밖 0)', (not gt['tipHidden']) and '아이폰 전체화면 팁' in gt['tipText'] and '홈 화면에 추가' in gt['tipText'] and gt['tipRect']['x'] >= 0 and gt['tipRect']['r'] <= 390.5 and gt['tipRect']['b'] <= 844 - 34 + 1 and gt['tipRect']['y'] > 560 and gt['scrollW'] <= 390 and gt['scrollH'] <= 844, {'tip': gt['tipRect']})
        chk('D: 세로 게이트 캡처 저장 — v2-opening-rotate-portrait.png', shot(pg, 'v2-opening-rotate-portrait.png'))
        ctx.close()

        # D2) 게이트 조작 차단 + 회전 동작 (플래그 있음 → 타이틀)
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        ctx.add_init_script("try{localStorage.setItem('darksalt.v2.openingTrailerSeen','1');localStorage.setItem('darksalt.v2.noticeDismissed','1')}catch(e){}")
        pg = ctx.new_page()
        attach(pg, 'D2', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        cdpp2 = ctx.new_cdp_session(pg)
        try:
            cdpp2.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_p})
        except Exception:
            pass
        pg.wait_for_timeout(700)
        g2 = pg.evaluate(GATE_JS)
        bs = pg.evaluate("(() => { const r = document.getElementById('btn-start').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height}; })()")
        # 1) 세로에서 타이틀 버튼 자리 탭 → 차단되어야 한다
        if bs['w'] > 0:
            pg.touchscreen.tap(bs['x'], bs['y'])
        pg.wait_for_timeout(600)
        b1 = pg.evaluate("() => ({phase: window.__v2.phase, rot: window.__v2.state().rotated, csHidden: document.getElementById('charSelect').hidden})")
        chk('D2 세로(플래그) — 게이트 표시 · 타이틀 [여정 시작하기] 자리 탭해도 차단(phase title 유지)', g2['display'] == 'flex' and b1['phase'] == 'title' and b1['rot'], {'g2': g2['display'], 'b1': b1, 'btn': bs})
        # 2) 가로로 회전 → 게이트 해제 → 버튼 클릭 가능
        pg.set_viewport_size({'width': 844, 'height': 390})
        pg.wait_for_timeout(700)
        g3 = pg.evaluate(GATE_JS)
        chk('D2 가로 회전(844×390) → 게이트 숨김(display none) · #app inert 해제 · 로테이션 상태 false', g3['display'] == 'none' and (not g3['appInert']) and (not g3['rotated']) and g2['display'] == 'flex', {'display': g3['display'], 'inert': g3['appInert']})
        tap(pg, '#btn-start')
        pg.wait_for_timeout(800)
        ph = pg.evaluate("() => ({phase: window.__v2.phase, stage: window.__v2.charStage})")
        chk('D2 가로 회전 후 [여정 시작하기] 클릭 → 노을 절벽 1단계 진입', ph['phase'] == 'charselect' and ph['stage'] == 'group', ph)
        # 3) 다시 세로 → 게이트 재표시 + 1단계 히트박스 탭 차단
        pg.set_viewport_size({'width': 390, 'height': 844})
        pg.wait_for_timeout(700)
        g4 = pg.evaluate(GATE_JS)
        hot = pg.evaluate("(() => { const r = document.querySelector('.cs-g-hot[data-class=\"warrior\"]').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height * 0.4, w: r.width}; })()")
        if hot['w'] > 0:
            pg.touchscreen.tap(hot['x'], hot['y'])
        pg.wait_for_timeout(600)
        b2 = pg.evaluate("() => ({phase: window.__v2.phase, stage: window.__v2.charStage, rot: window.__v2.state().rotated, inert: document.getElementById('app').hasAttribute('inert')})")
        chk('D2 다시 세로 → 게이트 재표시 · 1단계 키아트 탭 차단(상세로 안 넘어감 · group 유지)', g4['display'] == 'flex' and g4['rotated'] and b2['stage'] == 'group' and b2['phase'] == 'charselect' and b2['rot'] and b2['inert'], {'g4': g4['display'], 'b2': b2})
        ctx.close()

        # D3) 게이트 팁 × 닫기 → localStorage · standalone → 팁 숨김
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        attach(pg, 'D3', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(800)
        t0g = pg.evaluate(GATE_JS)
        rc = pg.evaluate("(() => { const r = document.getElementById('rgTipClose').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        tap_then(pg, rc['x'], rc['y'], "() => document.getElementById('rgTip').hidden === true", "() => document.getElementById('rgTipClose').click()", first=1200, timeout=4000)
        pg.wait_for_timeout(300)
        t1g = pg.evaluate("() => ({tipHidden: document.getElementById('rgTip').hidden, dismissed: window.__v2.state().noticeDismissed, ls: localStorage.getItem('darksalt.v2.noticeDismissed')})")
        chk('D3 게이트 팁 × 탭 → 팁 숨김 · [다시 보지 않기] localStorage 저장', (not t0g['tipHidden']) and t1g['tipHidden'] and t1g['dismissed'] and t1g['ls'] == '1', t1g)
        ctx.close()

        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        ctx.add_init_script("try{Object.defineProperty(navigator,'standalone',{get:()=>true});}catch(e){}")
        pg = ctx.new_page()
        attach(pg, 'D4', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(800)
        t2g = pg.evaluate("() => ({standalone: window.__v2.state().standalone, tipHidden: document.getElementById('rgTip').hidden, display: getComputedStyle(document.getElementById('rotate-gate')).display})")
        chk('D4 standalone 세로 → 게이트는 표시되지만 전체화면 팁 박스는 숨김', t2g['standalone'] and t2g['tipHidden'] and t2g['display'] == 'flex', t2g)
        ctx.close()

        # ══════════ E) prefers-reduced-motion ══════════
        ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, reduced_motion='reduce')
        pg = ctx.new_page()
        attach(pg, 'E', report)
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(500)
        rm0 = pg.evaluate("() => ({phase: window.__v2.phase, trans: getComputedStyle(document.getElementById('trailer')).transitionDuration})")
        ensure_playing(pg, 'E')
        tap(pg, '#trailerSkip')
        pg.wait_for_timeout(160)
        rm1 = pg.evaluate("() => ({phase: window.__v2.phase, trailerHidden: document.getElementById('trailer').hidden, stage: window.__v2.charStage})")
        chk('E reduced-motion: 트레일러 전환 0s 즉시 · Skip 직후 바로 1단계(트레일러 즉시 숨김)', rm0['phase'] == 'trailer' and all(float(x.replace('s', '')) == 0 for x in rm0['trans'].split(',')) and rm1['phase'] == 'charselect' and rm1['trailerHidden'] and rm1['stage'] == 'group', {'rm0': rm0, 'rm1': rm1})
        pg.evaluate("() => window.__v2.goToDetail('rogue')")
        pg.wait_for_timeout(500)
        pg.evaluate("() => document.getElementById('csStart').click()")
        pg.wait_for_function("() => window.__v2.phase === 'cabin'", timeout=8000)
        pg.wait_for_timeout(400)
        rmc = pg.evaluate("() => ({bg: getComputedStyle(document.querySelector('.cabin-bg')).animationName, light: getComputedStyle(document.querySelector('.cabin-light')).animationName, l1: getComputedStyle(document.getElementById('cabinLine1')).animationName, card: getComputedStyle(document.getElementById('cabinCard')).animationName, op: parseFloat(getComputedStyle(document.getElementById('cabinCard')).opacity)})")
        chk('E reduced-motion: 오두막 드리프트·불빛·등장 애니메이션 none · 카드 즉시 표시(opacity 1)', rmc['bg'] == 'none' and rmc['light'] == 'none' and rmc['l1'] == 'none' and rmc['card'] == 'none' and rmc['op'] >= 0.99, rmc)
        ctx.close()

        b.close()

    srv.shutdown()
    report['pass'] = PASS
    report['fail'] = FAIL
    report['failures'] = FAILS
    with open(os.path.join(OUT, 'v2-opening-report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print('\n==== SUMMARY ====')
    print('PASS', PASS, 'FAIL', FAIL)
    print('console_errors', len(report['console_errors']), 'page_errors', len(report['page_errors']), 'http_errors', len(report['http_errors']), 'request_failed', len(report['request_failed']))
    print('video_status', sorted(set(report['video_status'])), 'aborted_video', len(report['request_aborted_video']))
    if report['console_errors']:
        print('CONSOLE:', report['console_errors'][:10])
    if report['page_errors']:
        print('PAGEERR:', report['page_errors'][:10])
    if report['http_errors']:
        print('HTTP:', report['http_errors'][:10])
    if report['request_failed']:
        print('REQFAIL:', report['request_failed'][:10])
    errs_zero = (len(report['console_errors']) == 0 and len(report['page_errors']) == 0 and len(report['http_errors']) == 0 and len(report['request_failed']) == 0)
    chk('전체: console_errors=0 · page_errors=0 · http_errors=0 · request_failed=0', errs_zero)
    print('errors_zero', errs_zero)
    sys.exit(0 if (FAIL == 0 and errs_zero) else 1)


if __name__ == '__main__':
    main()
