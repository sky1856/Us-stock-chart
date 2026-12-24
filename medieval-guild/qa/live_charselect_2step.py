#!/usr/bin/env python3
"""《다크 솔트》 첫 화면 2단계 개편 — 1단계(노을 절벽 4직업 단체) ↔ 2단계(상세 설정) 실화면 QA.

헤드리스 Chromium(SwiftShader WebGL)으로 실제 index.html 을 띄워 검증한다:
  1단계 — 🌅 노을 절벽 UE5 키아트(assets/ui/charselect-group-sunset-v3.webp, 1344×756) WebP 로드
          · 16:9 프레임 fit contain(safe-area 안쪽) 정렬 · 히트박스 4개가 GROUP_HOTS(%) 좌표와 1:1 · 서로 겹침 0
          · 실시간 2.5D: 호흡(cs-g-breathe) · 지팡이 불꽃(cs-g-flame, 중심 33.05%/12.8%) · 안개 드리프트 2겹 · 입자 Canvas 픽셀
          · 호버/포커스 시 황금 림 광채 + 하단 이름 배지('전사 · 잿빛 기사' …)
  2단계 — 히트박스 클릭 → 페이드/슬라이드 전환 · 최신 노을 절벽 경갑 UE5 8종(hero-*-v3-sunset.webp, 720×1280)
          · 기존 v2 상세(아치 일러스트 · ♂/♀ · 이름 · 모험 시작) 유지 · 헤더 [← 전체 보기] / Esc 로 1단계 복귀 · 초점 복원
  모바일 844×390 가로 + CDP safe-area(좌 64 · 우 64 · 하 21) — 노치/다이나믹 아일랜드·홈 인디케이터 겹침 0px²
  트레일러 모달 .cs-trailer 4방향 safe-area padding(#701 동일 규칙) — 844×390 · 667×375 · 양방향 인셋
  저장 분기(TITLE+savedExists) · 트레일러 표시 중 — 그룹/상세 inert+aria-hidden · 숨은 히트박스 클릭 무시 · Tab/Enter/Esc 회귀
  prefers-reduced-motion — 호흡·불꽃·안개·전환 정지(입자는 정적 한 프레임)
  [모험 시작] → 거점 마을(floor 0) · 이름/성별 저장 계약 유지 · 콘솔/페이지/HTTP 에러 0

사용: python3 qa/live_charselect_2step.py [--out /workspace/downloads]
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
ART_TAG = 'v3-sunset'  # 2단계 상세 8종 — 최신 노을 절벽 경갑 UE5 (charselect.js HERO_ART_TAG 와 동일)


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port


def shot(pg, path, tries=3, timeout=20000):
    for _ in range(tries):
        try:
            pg.wait_for_timeout(160)
            pg.screenshot(path=path, timeout=timeout)
            return True
        except Exception:
            pg.wait_for_timeout(500)
    return False


def skip_trailer(pg):
    if not pg.evaluate("document.getElementById('trailerModal').hidden"):
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(520)


# 브라우저 밖 시뮬레이션 오버레이 — 실제 화면 캡처에 노치/홈 바를 그려 넣는다(pointer-events:none)
NOTCH_JS = """(side) => {
  document.querySelectorAll('.__notchSim').forEach(e => e.remove());
  const mk = (css, id) => { const d = document.createElement('div'); d.className='__notchSim'; d.id=id; d.style.cssText = 'position:fixed; z-index:9999; pointer-events:none; ' + css; document.body.appendChild(d); return d; };
  if (side === 'left' || side === 'both') {
    mk('left:6px; top:50%; transform:translateY(-50%); width:46px; height:150px; border-radius:24px; background:#000; box-shadow:0 0 0 2px #1a1a1a, 0 0 18px rgba(0,0,0,.9);', '__notchL');
  }
  if (side === 'right' || side === 'both') {
    mk('right:6px; top:50%; transform:translateY(-50%); width:46px; height:150px; border-radius:24px; background:#000; box-shadow:0 0 0 2px #1a1a1a, 0 0 18px rgba(0,0,0,.9);', '__notchR');
  }
  if (side !== 'none') {
    mk('left:50%; bottom:8px; transform:translateX(-50%); width:140px; height:5px; border-radius:3px; background:rgba(255,255,255,.55);', '__homeBar');
  }
}"""

# 1단계 단체 화면 지오메트리 — 프레임(레이아웃 px 는 offset*, 호흡 스케일 영향 없음) · 히트박스 · 불꽃 · 배지
GROUP_GEO_JS = """() => {
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, r:r.right, b:r.bottom, w:r.width, h:r.height}; };
  const artEl = document.getElementById('csGroupArt');
  const art = R(artEl);
  const artL = {x: artEl.offsetLeft, y: artEl.offsetTop, w: artEl.offsetWidth, h: artEl.offsetHeight};
  const img = document.getElementById('csGroupImg');
  const hots = [...document.querySelectorAll('.cs-g-hot')].map(b => ({cls: b.dataset.class, rect: R(b), sel: b.classList.contains('is-on'), badge: b.querySelector('.cs-g-badge').textContent.trim()}));
  const flameEl = document.querySelector('.cs-g-flame');
  // .cs-g-flame 은 left/top 에서 translate(-50%,-50%) 로 중심 정렬 — 변환을 뺀 레이아웃 좌표(offset*)의 left/top 이 곧 중심 %
  const flameL = { cx: flameEl.offsetLeft / artL.w * 100, cy: flameEl.offsetTop / artL.h * 100 };
  const badges = [...document.querySelectorAll('.cs-g-badge')].map(b => ({cls: b.closest('.cs-g-hot').dataset.class, op: parseFloat(getComputedStyle(b).opacity)}));
  const rim = (cls) => parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class="' + cls + '"] .cs-g-rim')).opacity);
  const brand = R(document.querySelector('.cs-brand'));
  const trailer = R(document.getElementById('csTrailerBtn'));
  const backBtn = document.getElementById('csBackGroup');
  const root = document.getElementById('charSelect');
  const selEl = document.getElementById('csSelect');
  const grpEl = document.getElementById('csGroup');
  return { vw: innerWidth, vh: innerHeight, art, artL, img: img ? {nw: img.naturalWidth, nh: img.naturalHeight, src: (img.currentSrc || '').split('/').pop(), fit: getComputedStyle(img).objectFit} : null,
    hots, flameL, badges, rimWarrior: rim('warrior'), rimMage: rim('mage'),
    stage: root.getAttribute('data-stage'), backHidden: backBtn.hidden,
    groupInert: grpEl.hasAttribute('inert'), groupAria: grpEl.getAttribute('aria-hidden'),
    selInert: selEl.hasAttribute('inert'), selAria: selEl.getAttribute('aria-hidden'),
    brand, trailer,
    selOpacity: parseFloat(getComputedStyle(selEl).opacity), selVis: getComputedStyle(selEl).visibility,
    groupOpacity: parseFloat(getComputedStyle(grpEl).opacity), groupVis: getComputedStyle(grpEl).visibility,
    active: (document.activeElement && (document.activeElement.id || document.activeElement.dataset.class || document.activeElement.tagName)) || '',
  };
}"""

# 2단계 상세 + safe-area 겹침 계산(모바일 가로 노치 시뮬)
GEO2_JS = """(insets) => {
  const R = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, r:r.right, b:r.bottom, w:r.width, h:r.height}; };
  const vw = innerWidth, vh = innerHeight;
  const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
  const leftBand = {x:0, y:0, r:insets.left, b:vh};
  const rightBand = {x:vw - insets.right, y:0, r:vw, b:vh};
  const bottomBand = {x:0, y:vh - insets.bottom, r:vw, b:vh};
  const items = {
    back: R('#csBackGroup'), brand: R('.cs-brand'), trailer: R('#csTrailerBtn'),
    rail: R('.cs-rail'), c1: R('.cs-class:nth-of-type(1)'), c2: R('.cs-class:nth-of-type(2)'), c3: R('.cs-class:nth-of-type(3)'), c4: R('.cs-class:nth-of-type(4)'),
    arch: R('.cs-hero-arch'), plate: R('.cs-hero-plate'), panel: R('.cs-panel'), gbtn: R('.cs-gbtn'), name: R('#csNameInput'), start: R('#csStart'), top: R('.cs-top'),
  };
  const skip = new Set(['top', 'rail']);
  const notch = {}, bottom = {};
  for (const [k, r] of Object.entries(items)) {
    if (skip.has(k) || !r) continue;
    notch[k] = Math.round((insets.left ? area(r, leftBand) : 0) + (insets.right ? area(r, rightBand) : 0));
    bottom[k] = Math.round(insets.bottom ? area(r, bottomBand) : 0);
  }
  const inter = (a, b) => !!(a && b && a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y);
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px);padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);';
  document.body.appendChild(probe);
  const pcs = getComputedStyle(probe);
  const env = {left: parseFloat(pcs.paddingLeft) || 0, right: parseFloat(pcs.paddingRight) || 0, top: parseFloat(pcs.paddingTop) || 0, bottom: parseFloat(pcs.paddingBottom) || 0};
  probe.remove();
  return { vw, vh, env, items, notch, bottom,
    totalNotch: Object.values(notch).reduce((a, b) => a + b, 0), totalBottom: Object.values(bottom).reduce((a, b) => a + b, 0),
    overlap: { railArch: inter(items.rail, items.arch), archPanel: inter(items.arch, items.panel), railPanel: inter(items.rail, items.panel) },
    gaps: { railLeft: Math.round(items.c1 ? items.c1.x : 0), panelRightFromEdge: Math.round(vw - (items.panel ? items.panel.r : 0)), backTop: Math.round((items.c1 ? items.c1.y : 0) - (items.top ? items.top.b : 0)), backLeft: Math.round(items.back ? items.back.x : 0) },
    clipped: { startBottom: Math.round(vh - (items.start ? items.start.b : vh)), panelBottom: Math.round(vh - (items.panel ? items.panel.b : vh)), panelRight: Math.round(vw - (items.panel ? items.panel.r : vw)), backRight: Math.round(vw - (items.back ? items.back.r : vw)) },
  };
}"""

# 상세 화면 전환이 끝난 상태 판정(소프트웨어 렌더러에서도 안정적으로 폴링)
DETAIL_SETTLED_JS = "(() => { const s = document.getElementById('csSelect'), g = document.getElementById('csGroup'); const cs = getComputedStyle(s), cg = getComputedStyle(g); return document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && cs.visibility === 'visible' && parseFloat(cs.opacity) > 0.99 && cg.visibility === 'hidden' && parseFloat(cg.opacity) < 0.01; })()"
GROUP_SETTLED_JS = "(() => { const s = document.getElementById('csSelect'), g = document.getElementById('csGroup'); const cs = getComputedStyle(s), cg = getComputedStyle(g); return document.getElementById('charSelect').getAttribute('data-stage') === 'group' && cg.visibility === 'visible' && parseFloat(cg.opacity) > 0.99 && cs.visibility === 'hidden' && parseFloat(cs.opacity) < 0.01; })()"
# 트레일러 모달 지오메트리 — 4방향 safe-area padding · 영상 박스가 safe-area(노치·홈 바) 안쪽인지
TRAILER_GEO_JS = """() => {
  const t = document.getElementById('trailerModal'), b = document.querySelector('.cs-trailer-box');
  if (!t || !b) return null;
  const cs = getComputedStyle(t); const r = b.getBoundingClientRect();
  return {hidden: t.hidden, pad: [parseFloat(cs.paddingTop), parseFloat(cs.paddingRight), parseFloat(cs.paddingBottom), parseFloat(cs.paddingLeft)],
    box: {x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height}, vw: innerWidth, vh: innerHeight};
}"""
# 가드 스냅샷 — 컨테이너 inert/aria-hidden · 분기/트레일러 상태 · 현재 단계·상태
GUARD_JS = """() => { const q = (id) => document.getElementById(id); const g = q('csGroup'), s = q('csSelect'), br = q('csBranch'), back = q('csBackGroup'), tr = q('trailerModal');
  return { trailerHidden: tr.hidden, stage: q('charSelect').getAttribute('data-stage'), rootHidden: q('charSelect').hidden,
    branchHidden: br.hidden, branchInert: br.hasAttribute('inert'), branchAria: br.getAttribute('aria-hidden'),
    groupInert: g.hasAttribute('inert'), groupAria: g.getAttribute('aria-hidden'),
    selectHidden: s.hidden, selInert: s.hasAttribute('inert'), selAria: s.getAttribute('aria-hidden'),
    backHidden: back.hidden, active: (document.activeElement && (document.activeElement.id || document.activeElement.dataset.class || document.activeElement.dataset.gender || document.activeElement.tagName)) || '',
    phase: window.__SW.state.phase, saved: !!(window.__SW.state.flags && window.__SW.state.flags.savedExists),
    cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, name: window.__SW.state.rpg.heroName }; }"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads' if os.path.isdir('/workspace/downloads') else os.path.join(ROOT, 'downloads'))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    checks = []
    t_start = time.time()

    def chk(name, cond, detail=''):
        checks.append((name, bool(cond), detail))
        print(('[%5.1fs] ' % (time.time() - t_start)) + ('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)[:460]) if detail and not cond else ''), flush=True)

    def settle(pg, js, timeout=6000):
        try:
            pg.wait_for_function(js, timeout=timeout, polling=80)
            return True
        except Exception:
            return False

    with sync_playwright() as p:
        def launch():
            return p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        b = launch()
        errors = []

        # ══════════ 1) DESKTOP 1440×900 ══════════
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pg.goto(base + '/', wait_until='load', timeout=90000)
        pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pg.wait_for_timeout(1200)
        tr = pg.evaluate("({hidden: document.getElementById('trailerModal').hidden, src: document.getElementById('trailerVideo').currentSrc})")
        chk('desktop: 첫 진입 36초 트레일러 자동 표시(기존 계약)', (not tr['hidden']) and 'dark-salt-trailer-complete.mp4' in tr['src'], tr)

        # 트레일러 표시 중 — 그룹·상세 inert/aria-hidden · 숨은 히트박스 click(키보드/보조기술 경로) 무시 · Tab/Esc 회귀
        trg = pg.evaluate(GUARD_JS)
        chk('desktop: 트레일러 표시 중 — 그룹(1단계)·상세(2단계)·분기 컨테이너 inert+aria-hidden=true · [← 전체 보기] 숨김',
            (not trg['trailerHidden']) and trg['groupInert'] and trg['groupAria'] == 'true' and trg['selInert'] and trg['selAria'] == 'true'
            and trg['branchInert'] and trg['branchAria'] == 'true' and trg['backHidden'] and trg['stage'] == 'group', trg)
        pg.evaluate("""() => {
          document.querySelector('.cs-g-hot[data-class=\"mage\"]').click();
          document.querySelector('.cs-class[data-class=\"rogue\"]').click();
          document.querySelector('.cs-gbtn[data-gender=\"F\"]').click();
          document.getElementById('csStart').click();
          document.getElementById('csBackGroup').click();
          const i = document.getElementById('csNameInput'); i.value = '해커'; i.dispatchEvent(new Event('input', { bubbles: true }));
        }""")
        pg.wait_for_timeout(120)
        tra = pg.evaluate(GUARD_JS)
        chk('desktop: 트레일러 표시 중 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기]·이름 입력 click 무시 — 상태 변경 0 · stage=group · 트레일러 유지',
            (not tra['trailerHidden']) and tra['stage'] == 'group' and tra['phase'] == 'TITLE'
            and tra['cls'] == trg['cls'] and tra['g'] == trg['g'] and tra['name'] != '해커' and tra['backHidden'] and tra['selInert'], tra)
        hot_focus = pg.evaluate("(() => { const b = document.querySelector('.cs-g-hot[data-class=\"mage\"]'); b.focus(); return document.activeElement === b; })()")
        pg.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
        tabs = []
        for _ in range(3):
            pg.keyboard.press('Tab')
            tabs.append(pg.evaluate("(() => { const a = document.activeElement; return a ? (a.id || a.dataset.class || a.dataset.gender || a.tagName) : ''; })()"))
        bad_focus = {'warrior', 'mage', 'rogue', 'ranger', 'M', 'F', 'csStart', 'csBackGroup', 'csNameInput'}
        chk('desktop: 트레일러 표시 중 inert 히트박스 focus() 무시 · Tab 으로 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기] 초점 이동 0',
            (not hot_focus) and not (set(tabs) & bad_focus), {'hot_focus': hot_focus, 'tabs': tabs})
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(250)
        tre = pg.evaluate(GUARD_JS)
        chk('desktop: 트레일러에서 Esc → 모달 닫힘 · 그룹 inert/aria-hidden 해제 · 상세는 stage=group 이라 inert 유지 · [← 전체 보기] 숨김',
            tre['trailerHidden'] and (not tre['groupInert']) and tre['groupAria'] == 'false' and tre['selInert'] and tre['selAria'] == 'true'
            and tre['stage'] == 'group' and tre['backHidden'], tre)
        skip_trailer(pg)
        pg.wait_for_timeout(260)

        g = pg.evaluate(GROUP_GEO_JS)
        chk('desktop: 진입 시 1단계 단체 화면 — data-stage=group · 단체 화면 표시 · 2단계 상세 숨김 · [← 전체 보기] 숨김',
            g['stage'] == 'group' and g['groupVis'] == 'visible' and g['groupOpacity'] > 0.99 and g['selVis'] == 'hidden' and g['selOpacity'] == 0 and g['backHidden'], g)
        chk('desktop: 키아트 WebP 로드 — charselect-group-sunset-v3.webp 1344×756 · object-fit cover',
            g['img'] and g['img']['src'] == 'charselect-group-sunset-v3.webp' and g['img']['nw'] == 1344 and g['img']['nh'] == 756 and g['img']['fit'] == 'cover', g['img'])
        al = g['artL']
        chk('desktop: 16:9 키아트 프레임이 화면에 fit(1440×810) · 가로 가운데 정렬(y=45)',
            abs(al['w'] - 1440) <= 1 and abs(al['h'] - 810) <= 1 and abs(al['x'] - 0) <= 1 and abs(al['y'] - 45) <= 1, al)
        art = g['art']
        # 히트박스 4개 — GROUP_HOTS 좌표와 1:1 + 겹침 0
        exp = {'warrior': (4.0, 11.5, 26.5, 84.5), 'mage': (30.5, 7.5, 18.8, 88.5), 'rogue': (49.3, 17.0, 19.2, 79.0), 'ranger': (69.0, 12.0, 26.5, 84.5)}
        hok, hdetail = True, {}
        for h in g['hots']:
            r = h['rect']; e = exp[h['cls']]
            ex, ey, ew, eh = art['x'] + art['w'] * e[0] / 100, art['y'] + art['h'] * e[1] / 100, art['w'] * e[2] / 100, art['h'] * e[3] / 100
            ok = abs(r['x'] - ex) <= 1.5 and abs(r['y'] - ey) <= 1.5 and abs(r['w'] - ew) <= 1.5 and abs(r['h'] - eh) <= 1.5
            hdetail[h['cls']] = {'ok': ok, 'x': round(r['x'], 1), 'y': round(r['y'], 1), 'w': round(r['w'], 1), 'h': round(r['h'], 1)}
            hok = hok and ok
        chk('desktop: 투명 히트박스 4개가 키아트 캐릭터 좌표(%)와 1:1 정렬(±1.5px) · 순서 전사→마법사→암살자→궁수',
            hok and [h['cls'] for h in g['hots']] == ['warrior', 'mage', 'rogue', 'ranger'] and len(g['hots']) == 4, hdetail)
        rr = [h['rect'] for h in g['hots']]
        ov = 0
        for i in range(4):
            for j in range(i + 1, 4):
                ox = max(0, min(rr[i]['r'], rr[j]['r']) - max(rr[i]['x'], rr[j]['x']))
                oy = max(0, min(rr[i]['b'], rr[j]['b']) - max(rr[i]['y'], rr[j]['y']))
                ov = max(ov, ox * oy)
        chk('desktop: 히트박스 상호 겹침 0px²(호흡 스케일 서브픽셀 < 1px²)', ov < 1, ov)
        cov = {h['cls']: {'top%': round((h['rect']['y'] - art['y']) / art['h'] * 100, 1), 'bot%': round((h['rect']['b'] - art['y']) / art['h'] * 100, 1)} for h in g['hots']}
        chk('desktop: 히트박스 세로 범위가 머리~발끝 포함(상단 ≤17% · 하단 ≥94%) · 배지 텍스트 4종',
            all(c['top%'] <= 17.0 and c['bot%'] >= 94.0 for c in cov.values())
            and [h['badge'].replace(' ', '') for h in g['hots']] == ['전사·잿빛기사', '마법사·화염술사', '암살자·그림자', '궁수·바람의사냥꾼'], {'cov': cov, 'badges': [h['badge'] for h in g['hots']]})

        # 실시간 2.5D — 호흡·불꽃·안개·입자
        mo = pg.evaluate("""() => {
          const cs = (s) => { const e = document.querySelector(s); const c = e ? getComputedStyle(e) : null; return c ? {name: c.animationName, dur: c.animationDuration, iter: c.animationIterationCount, blend: c.mixBlendMode} : null; };
          const cv = document.getElementById('csGroupFx');
          let lit = 0;
          try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4 * 37) { if (d[i] > 0) lit += 1; } } catch (e) {}
          return { art: cs('.cs-g-art'), flame: cs('.cs-g-flame'), sky: cs('.cs-g-mist--sky'), low: cs('.cs-g-mist--low'),
            cv: [cv.width, cv.height], lit, fxZ: getComputedStyle(cv).zIndex };
        }""")
        chk('desktop: 2.5D 호흡(cs-g-breathe 15s 무한) · 지팡이 불꽃(cs-g-flame 2.4s 무한 · mix-blend screen) · 안개 2겹 드리프트(46s/58s)',
            mo['art']['name'] == 'cs-g-breathe' and mo['art']['dur'].startswith('15s') and mo['art']['iter'] == 'infinite'
            and mo['flame']['name'] == 'cs-g-flame' and mo['flame']['iter'] == 'infinite' and mo['flame']['blend'] == 'screen'
            and mo['sky']['name'] == 'cs-g-drift-a' and mo['low']['name'] == 'cs-g-drift-b', mo)
        chk('desktop: 불꽃 광휘 중심이 키아트 지팡이 불꽃(33.05%, 12.8%)에 정렬(±0.5%)',
            abs(g['flameL']['cx'] - 33.05) <= 0.5 and abs(g['flameL']['cy'] - 12.8) <= 0.5, g['flameL'])
        chk('desktop: 입자 Canvas(csGroupFx) 가 프레임 크기로 그려지고 실제로 픽셀이 찍힘(additive 불씨·먼지)',
            mo['cv'][0] > 0 and mo['cv'][1] > 0 and mo['lit'] > 10, mo)
        align = pg.evaluate("""() => { const art = document.getElementById('csGroupArt'); const hot = document.querySelector('.cs-g-hot[data-class="mage"]');
          return { contains: art.contains(hot), tf: getComputedStyle(art).transform, anim: getComputedStyle(art).animationName }; }""")
        chk('desktop: 히트박스가 호흡(.cs-g-art) 프레임 내부 → 스케일 1.00→1.015 중에도 캐릭터와 정렬 유지',
            align['contains'] and align['anim'] == 'cs-g-breathe' and align['tf'] != 'none', align)

        # 호버 — 황금 림 + 이름 배지 (소프트웨어 렌더러는 전환이 늦게 진행되므로 폴링으로 확인)
        hb = g['hots'][1]['rect']
        pg.mouse.move(hb['x'] + hb['w'] / 2, hb['y'] + hb['h'] / 2)
        hov_ok = False
        try:
            pg.wait_for_function("parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-rim')).opacity) > 0.95 && parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-badge')).opacity) > 0.95", timeout=12000, polling=80)
            hov_ok = True
        except Exception:
            pass
        hov = pg.evaluate(GROUP_GEO_JS)
        bm = [x for x in hov['badges'] if x['cls'] == 'mage'][0]
        chk('desktop: 마법사 히트박스 호버 → 황금 림 광채(opacity 1) + 하단 이름 배지 "마법사 · 화염술사" 표시 · 다른 배지는 숨김',
            hov['rimMage'] > 0.95 and bm['op'] > 0.95 and hov['rimWarrior'] < 0.05 and [x['op'] for x in hov['badges'] if x['cls'] != 'mage'] == [0, 0, 0], {'hov_ok': hov_ok, 'rimMage': hov['rimMage'], 'badges': hov['badges']})
        sh_hover = shot(pg, os.path.join(args.out, 'charselect-2step-stage1-desktop-hover.png'))
        chk('desktop: 호버 상태 캡처 저장 — charselect-2step-stage1-desktop-hover.png', sh_hover and os.path.getsize(os.path.join(args.out, 'charselect-2step-stage1-desktop-hover.png')) > 20000)
        pg.mouse.move(4, 4)
        pg.wait_for_timeout(600)
        sh_d = shot(pg, os.path.join(args.out, 'charselect-2step-stage1-desktop.png'))
        chk('desktop: 1단계 캡처 저장 — charselect-2step-stage1-desktop.png', sh_d and os.path.getsize(os.path.join(args.out, 'charselect-2step-stage1-desktop.png')) > 60000)

        # 히트박스 클릭 → 2단계 전환(페이드/슬라이드) · 최신 v3-sunset 아트
        pg.mouse.click(hb['x'] + hb['w'] / 2, hb['y'] + hb['h'] / 2)
        settled = settle(pg, DETAIL_SETTLED_JS, 12000)
        d2 = pg.evaluate(GROUP_GEO_JS)
        chk('desktop: 마법사 히트박스 클릭 → 2단계 상세(detail)로 페이드/슬라이드 전환 완료 · 단체 화면 물러남',
            settled and d2['stage'] == 'detail' and d2['selVis'] == 'visible' and d2['selOpacity'] > 0.99 and d2['groupVis'] == 'hidden' and d2['groupOpacity'] == 0, {'settled': settled, 'stage': d2['stage'], 'selVis': d2['selVis'], 'groupVis': d2['groupVis']})
        tf = pg.evaluate("""() => ({ sel: getComputedStyle(document.getElementById('csSelect')).transitionDuration, grp: getComputedStyle(document.getElementById('csGroup')).transitionDuration })""")
        chk('desktop: 전환은 CSS 페이드/슬라이드(상세 opacity .34s·transform .44s · 단체 .34s/.44s) — 동영상 아님',
            tf['sel'].startswith('0.34s') and '0.44s' in tf['sel'] and tf['grp'].startswith('0.34s') and '0.44s' in tf['grp'], tf)
        det = pg.evaluate("""() => { const on = document.querySelector('#charSelect .cs-hero-img.is-on'); const cb = document.querySelector('.cs-class.is-on'); return {
          cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, src: on ? on.currentSrc.split('/').pop() : null, nw: on ? on.naturalWidth : 0, nh: on ? on.naturalHeight : 0,
          onClass: cb ? cb.dataset.class : null, name: document.getElementById('csHeroName').textContent, back: !document.getElementById('csBackGroup').hidden,
          backTxt: document.getElementById('csBackGroup').textContent.trim(), active: document.activeElement && document.activeElement.id,
          gbtns: [...document.querySelectorAll('.cs-gbtn')].map(b => b.dataset.gender), input: document.getElementById('csNameInput').value }; }""")
        chk('desktop: 2단계 상세 — 최신 노을 절벽 경갑 UE5 일러스트 hero-mage-m-v3-sunset.webp(720×1280) · ♂/♀ 토글 · 이름 · [모험 시작] · [← 전체 보기] 표시·포커스',
            det['cls'] == 'mage' and det['g'] == 'M' and det['src'] == f'hero-mage-m-{ART_TAG}.webp' and det['nw'] == 720 and det['nh'] == 1280 and det['onClass'] == 'mage'
            and '마법사' in det['name'] and det['back'] and det['backTxt'] == '← 전체 보기' and det['active'] == 'csBackGroup' and det['gbtns'] == ['M', 'F'], det)

        # 2단계 8종(4직업×남/여) — 최신 v3-sunset 8종 전부 교체 확인
        seen = {}
        for c in ['mage', 'rogue', 'ranger', 'warrior']:
            for gd in ['F', 'M']:
                expf = f'hero-{c}-{gd.lower()}-{ART_TAG}.webp'
                # 직업·성별 클릭을 한 evaluate 로 묶어 라운드트립을 줄인다(dispatch 2회 → 마지막 선택만 표시).
                pg.evaluate(f"document.querySelector('.cs-class[data-class={c}]').click(); document.querySelector('.cs-gbtn[data-gender={gd}]').click()")
                try:
                    pg.wait_for_function(f"(() => {{ const on=document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('{expf}') && on.naturalWidth === 720 && on.naturalHeight === 1280; }})()", timeout=5000, polling=80)
                except Exception:
                    pass
                cur = pg.evaluate("(() => { const on=document.querySelector('#charSelect .cs-hero-img.is-on'); const cb=document.querySelector('.cs-class.is-on'); const gb=document.querySelector('.cs-gbtn.is-on'); return {cls:window.__SW.state.rpg.heroClass, g:window.__SW.state.rpg.heroGender, src: on? on.currentSrc.split('/').pop():null, n: document.querySelectorAll('#charSelect .cs-hero-img.is-on').length, nat: on? [on.naturalWidth, on.naturalHeight] : [0,0], onClass: cb? cb.dataset.class:null, onGender: gb? gb.dataset.gender:null}; })()")
                ok = cur['cls'] == c and cur['g'] == gd and cur['n'] == 1 and cur['src'] == expf and cur['nat'] == [720, 1280] and cur['onClass'] == c and cur['onGender'] == gd
                seen[f'{c}-{gd}'] = True if ok else cur
        chk('desktop: 2단계 8종(4직업×♂/♀) 모두 최신 hero-{cls}-{m|f}-v3-sunset.webp(720×1280) 표시 · 교차 페이드 1장 · 버튼 동기화',
            all(v is True for v in seen.values()) and len(seen) == 8, seen)

        # [← 전체 보기] 클릭 → 1단계 복귀 + 초점 복원
        pg.click('#csBackGroup')
        settled_g = settle(pg, GROUP_SETTLED_JS, 12000)
        g2 = pg.evaluate(GROUP_GEO_JS)
        chk('desktop: [← 전체 보기] 클릭 → 1단계 복귀(group) · 단체 화면 표시 · 상세 숨김 · 백버튼 숨김 · 마지막 직업(전사) 히트박스로 초점 복원',
            settled_g and g2['stage'] == 'group' and g2['groupVis'] == 'visible' and g2['groupOpacity'] > 0.99 and g2['selVis'] == 'hidden' and g2['backHidden'] and g2['active'] == 'warrior'
            and [h for h in g2['hots'] if h['cls'] == 'warrior'][0]['sel'], {'settled': settled_g, 'active': g2['active'], 'sel': [(h['cls'], h['sel']) for h in g2['hots']]})
        try:
            pg.wait_for_function("(() => { const cv = document.getElementById('csGroupFx'); let lit = 0; try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4 * 37) { if (d[i] > 0) lit += 1; } } catch (e) {} return lit > 10; })()", timeout=4000, polling=120)
            fx2 = True
        except Exception:
            fx2 = False
        chk('desktop: 1단계 복귀 후 입자 루프 재개(캔버스 픽셀 > 0)', fx2, fx2)

        # 키보드 — 현재 초점(전사 히트박스)에서 Tab → 다음 히트박스(마법사) :focus-visible → Enter 로 2단계 → Esc 로 1단계 복귀
        pg.keyboard.press('Tab')
        kb_ok = False
        try:
            pg.wait_for_function("parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-rim')).opacity) > 0.95 && parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-badge')).opacity) > 0.95", timeout=12000, polling=80)
            kb_ok = True
        except Exception:
            pass
        kb = pg.evaluate(GROUP_GEO_JS)
        chk('desktop: 키보드 Tab → 다음 히트박스(마법사) 포커스(:focus-visible) → 황금 림 + 이름 배지 표시',
            kb['active'] == 'mage' and kb['rimMage'] > 0.95 and [x for x in kb['badges'] if x['cls'] == 'mage'][0]['op'] > 0.95, {'active': kb['active'], 'rim': kb['rimMage'], 'kb_ok': kb_ok})
        pg.keyboard.press('Enter')
        settle(pg, DETAIL_SETTLED_JS, 9000)
        kb2 = pg.evaluate("({stage: document.getElementById('charSelect').getAttribute('data-stage'), cls: window.__SW.state.rpg.heroClass, active: document.activeElement && document.activeElement.id})")
        chk('desktop: 히트박스 Enter → 마법사 상세 진입(detail · mage) · 초점은 [← 전체 보기]', kb2['stage'] == 'detail' and kb2['cls'] == 'mage' and kb2['active'] == 'csBackGroup', kb2)
        pg.keyboard.press('Escape')
        settle(pg, GROUP_SETTLED_JS, 9000)
        kb3 = pg.evaluate(GROUP_GEO_JS)
        chk('desktop: 2단계에서 Esc → 1단계 복귀 · 마법사 히트박스로 초점 복원', kb3['stage'] == 'group' and kb3['groupVis'] == 'visible' and kb3['active'] == 'mage', {'stage': kb3['stage'], 'active': kb3['active']})

        # prefers-reduced-motion — 움직임 정지 존중
        pg.emulate_media(reduced_motion='reduce')
        pg.wait_for_timeout(260)
        rm = pg.evaluate("""() => { const cs = (s) => { const c = getComputedStyle(document.querySelector(s)); return {name: c.animationName, op: parseFloat(c.opacity)}; };
          const first = (s) => parseFloat(getComputedStyle(document.querySelector(s)).transitionDuration.split(',')[0]) || 0;
          return { art: cs('.cs-g-art'), flame: cs('.cs-g-flame'), sky: cs('.cs-g-mist--sky'), low: cs('.cs-g-mist--low'),
            grp: first('#csGroup'), sel: first('#csSelect') }; }""")
        chk('prefers-reduced-motion: 호흡·불꽃·안개 애니메이션 정지(none) · 단계 전환 transition 제거',
            rm['art']['name'] == 'none' and rm['flame']['name'] == 'none' and rm['sky']['name'] == 'none' and rm['low']['name'] == 'none'
            and rm['grp'] <= 0.001 and rm['sel'] <= 0.001, rm)
        pg.evaluate("document.querySelector('.cs-g-hot[data-class=\"rogue\"]').click()")
        pg.wait_for_timeout(160)
        rms = pg.evaluate("({stage: document.getElementById('charSelect').getAttribute('data-stage'), selVis: getComputedStyle(document.getElementById('csSelect')).visibility, grpVis: getComputedStyle(document.getElementById('csGroup')).visibility})")
        pg.evaluate("document.getElementById('csBackGroup').click()")
        pg.wait_for_timeout(160)
        rms2 = pg.evaluate("({stage: document.getElementById('charSelect').getAttribute('data-stage'), grpVis: getComputedStyle(document.getElementById('csGroup')).visibility})")
        chk('prefers-reduced-motion: 전환 즉시 적용(암살자 클릭 → 160ms 안에 detail 표시 · 복귀 → 160ms 안에 group 표시)',
            rms['stage'] == 'detail' and rms['selVis'] == 'visible' and rms['grpVis'] == 'hidden' and rms2['stage'] == 'group' and rms2['grpVis'] == 'visible', {'d': rms, 'g': rms2})
        pg.emulate_media(reduced_motion='no-preference')
        pg.wait_for_timeout(200)
        ctx.close()

        # ══════════ 2) MOBILE 가로 844×390 + CDP safe-area(좌 64 · 우 64 · 하 21) ══════════
        # device_scale_factor=1 — 레이아웃·safe-area 는 CSS px 기준이라 동일하게 검증되고, SwiftShader 소프트웨어 래스터 비용만 줄인다.
        ctx2 = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pm = ctx2.new_page()
        pm.on('pageerror', lambda e: errors.append('M PAGEERROR ' + str(e)[:300]))
        pm.on('console', lambda m: errors.append('M CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pm.on('response', lambda r: errors.append(f'M HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pm.goto(base + '/', wait_until='load', timeout=90000)
        pm.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        cdp = ctx2.new_cdp_session(pm)
        ins_l = {'top': 0, 'left': 64, 'right': 64, 'bottom': 21}
        ins_r = {'top': 0, 'left': 0, 'right': 64, 'bottom': 21}
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_l})
        pm.wait_for_timeout(300)
        pm.evaluate("window.dispatchEvent(new Event('resize'))")  # 실기기 회전과 동일 — env 인셋 변경과 함께 resize 가 온다
        pm.wait_for_timeout(400)

        # 트레일러 모달 — .cs-trailer 4방향 safe-area padding(#701 규칙 동일) · 844×390(좌64·우64·하21) / 667×375(우64·하21)
        if pm.evaluate("document.getElementById('trailerModal').hidden"):
            pm.evaluate("document.getElementById('csTrailerBtn').click()")
            pm.wait_for_timeout(300)
        tg = pm.evaluate(TRAILER_GEO_JS)
        chk('mobile 844×390 + 좌64·우64·하21: 트레일러 모달 .cs-trailer 4방향 safe-area padding(상12·우76·하33·좌76) · 영상 박스 노치/홈 바 침범 0px',
            tg and (not tg['hidden']) and [round(x) for x in tg['pad']] == [12, 76, 33, 76]
            and tg['box']['x'] >= 64 - 0.5 and tg['box']['r'] <= 844 - 64 + 0.5 and tg['box']['b'] <= 390 - 21 + 0.5 and tg['box']['y'] >= -0.5, tg)
        pm.set_viewport_size({'width': 667, 'height': 375})
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_r})
        pm.evaluate("window.dispatchEvent(new Event('resize'))")
        pm.wait_for_timeout(250)
        tg667 = pm.evaluate(TRAILER_GEO_JS)
        chk('mobile 667×375 + 우64·하21(반대 방향): 트레일러 모달 padding 상12·우76·하33·좌12 · 영상 박스 우측 노치/홈 바 침범 0px (667 폭)',
            tg667 and [round(x) for x in tg667['pad']] == [12, 76, 33, 12]
            and tg667['box']['r'] <= 667 - 64 + 0.5 and tg667['box']['x'] >= -0.5 and tg667['box']['b'] <= 375 - 21 + 0.5 and tg667['box']['y'] >= -0.5, tg667)
        pm.set_viewport_size({'width': 844, 'height': 390})
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_l})
        pm.evaluate("window.dispatchEvent(new Event('resize'))")
        pm.wait_for_timeout(250)

        skip_trailer(pm)
        pm.wait_for_timeout(260)
        gm = pm.evaluate(GROUP_GEO_JS)
        gl = gm['artL']
        # 844×390 + safe(좌64·우64·하21) → safe box 716×369 → 16:9 fit 656×369 · (94, 0)
        chk('mobile 844×390: 1단계 단체 화면 — 키아트 16:9 fit(safe-area 안쪽 656×369 · x=94 · y=0) · data-stage=group · 1344×756 로드',
            gm['stage'] == 'group' and gm['groupVis'] == 'visible' and gm['img'] and gm['img']['nw'] == 1344
            and abs(gl['w'] - 656) <= 1 and abs(gl['h'] - 369) <= 1 and abs(gl['x'] - 94) <= 1.5 and abs(gl['y']) <= 1,
            {'artL': gl, 'img': gm['img']})

        def band_overlap(rect, ins):
            vw, vh = 844, 390
            def area(a, b):
                return max(0, min(a['r'], b['r']) - max(a['x'], b['x'])) * max(0, min(a['b'], b['b']) - max(a['y'], b['y']))
            L = {'x': 0, 'y': 0, 'r': ins['left'], 'b': vh}; Rr = {'x': vw - ins['right'], 'y': 0, 'r': vw, 'b': vh}; B = {'x': 0, 'y': vh - ins['bottom'], 'r': vw, 'b': vh}
            return round(area(rect, L) + area(rect, Rr)), round(area(rect, B))
        mov = {}
        for k, r in [('brand', gm['brand']), ('trailer', gm['trailer'])] + [(h['cls'], h['rect']) for h in gm['hots']]:
            mov[k] = band_overlap(r, ins_l)
        chk('mobile 844×390 + 좌 64 노치: 헤더(브랜드·트레일러 다시보기)·히트박스 4개 모두 노치 겹침 0px² · 홈 바 겹침 0px²',
            all(v == (0, 0) for v in mov.values()), mov)
        ghots = {h['cls']: {'x': round(h['rect']['x'], 1), 'w': round(h['rect']['w'], 1), 'b': round(h['rect']['b'], 1)} for h in gm['hots']}
        chk('mobile: 히트박스가 노치(+여유) 바깥 — 전사 왼쪽 x≥76 · 궁수 오른쪽 끝≤768 · 홈 바 위(하단≤369) · 터치 영역 최소 100×250px 이상',
            all(h['rect']['x'] >= 76 for h in gm['hots']) and all(h['rect']['r'] <= 768 for h in gm['hots']) and all(h['rect']['b'] <= 369 for h in gm['hots'])
            and all(h['rect']['w'] >= 100 and h['rect']['h'] >= 250 for h in gm['hots']), ghots)
        bgs = {x['cls']: round(x['op'], 2) for x in gm['badges']}
        chk('mobile(hover:none): 이름 배지 4개가 옅게 상시 표시(탭 전 직업 인지)', all(v > 0.9 for v in bgs.values()), bgs)
        pm.evaluate(NOTCH_JS, 'both')
        pm.wait_for_timeout(180)
        sh_m1 = shot(pm, os.path.join(args.out, 'charselect-2step-stage1-mobile.png'))
        chk('mobile: 1단계 캡처 저장(노치 시뮬 포함) — charselect-2step-stage1-mobile.png', sh_m1 and os.path.getsize(os.path.join(args.out, 'charselect-2step-stage1-mobile.png')) > 40000)

        # 터치 탭(bindTap touchend) — 마법사 히트박스 → 2단계 전환
        mh = [h for h in gm['hots'] if h['cls'] == 'mage'][0]['rect']
        pm.touchscreen.tap(mh['x'] + mh['w'] / 2, mh['h'] * 0.4 + mh['y'])
        settled_m = settle(pm, DETAIL_SETTLED_JS, 12000)
        g2m = pm.evaluate(GEO2_JS, ins_l)
        stm = pm.evaluate("({stage: document.getElementById('charSelect').getAttribute('data-stage'), cls: window.__SW.state.rpg.heroClass, backHidden: document.getElementById('csBackGroup').hidden, src: (document.querySelector('#charSelect .cs-hero-img.is-on') || {}).currentSrc || '', nw: (document.querySelector('#charSelect .cs-hero-img.is-on') || {}).naturalWidth || 0, nh: (document.querySelector('#charSelect .cs-hero-img.is-on') || {}).naturalHeight || 0})")
        chk('mobile: 마법사 히트박스 터치 탭(touchend 디바운스) → 2단계 상세 전환(detail · mage · 최신 hero-mage-m-v3-sunset.webp 720×1280) · [← 전체 보기] 표시',
            settled_m and stm['stage'] == 'detail' and stm['cls'] == 'mage' and (not stm['backHidden']) and stm['src'].endswith(f'hero-mage-m-{ART_TAG}.webp') and stm['nw'] == 720 and stm['nh'] == 1280, {'settled': settled_m, **stm})
        chk('mobile: CDP safe-area 주입 확인 — env(left)≈64 · env(right)≈64 · env(bottom)≈21',
            g2m['env']['left'] >= 63 and g2m['env']['right'] >= 63 and g2m['env']['bottom'] >= 20, g2m['env'])
        chk('mobile 2단계 + 좌 64 노치: [← 전체 보기]·헤더·직업 버튼 4개·아치·성별·이름·[모험 시작]·우측 패널 노치 겹침 0px² · 홈 바 겹침 0px²',
            g2m['totalNotch'] == 0 and g2m['totalBottom'] == 0, {'notch': {k: v for k, v in g2m['notch'].items() if v}, 'bottom': {k: v for k, v in g2m['bottom'].items() if v}})
        chk('mobile 2단계: 좌측 직업 버튼 왼쪽 여유 max(env,16)+12(=76px) 이상 · 우측 패널 오른쪽 여유 동일 · 서로 겹침 0 · 잘림 0',
            g2m['gaps']['railLeft'] >= 76 and g2m['gaps']['panelRightFromEdge'] >= 76 and (not any(g2m['overlap'].values()))
            and g2m['clipped']['startBottom'] >= 2 and g2m['clipped']['panelBottom'] >= 2 and g2m['clipped']['panelRight'] >= 2 and g2m['gaps']['backTop'] >= 0 and g2m['gaps']['backLeft'] >= 76,
            {'gaps': g2m['gaps'], 'overlap': g2m['overlap'], 'clipped': g2m['clipped']})
        pm.evaluate(NOTCH_JS, 'both')
        pm.wait_for_timeout(200)
        sh_m2 = shot(pm, os.path.join(args.out, 'charselect-2step-stage2-mobile.png'))
        chk('mobile: 2단계 캡처 저장(좌측 노치 64px 시뮬 · 최신 v3-sunset 캐릭터) — charselect-2step-stage2-mobile.png', sh_m2 and os.path.getsize(os.path.join(args.out, 'charselect-2step-stage2-mobile.png')) > 30000)

        # 반대쪽(우 64 노치) 회전에서도 0px²
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_r})
        pm.evaluate("window.dispatchEvent(new Event('resize'))")
        pm.wait_for_timeout(400)
        g2r = pm.evaluate(GEO2_JS, ins_r)
        chk('mobile 2단계 + 우 64 노치(반대 회전): 헤더·패널·버튼·아치 겹침 0px² · 홈 바 겹침 0px²',
            g2r['totalNotch'] == 0 and g2r['totalBottom'] == 0 and g2r['gaps']['panelRightFromEdge'] >= 76, {'notch': {k: v for k, v in g2r['notch'].items() if v}, 'gaps': g2r['gaps']})
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_l})
        pm.wait_for_timeout(300)

        # [← 전체 보기] 터치 탭 → 1단계 복귀 → 궁수 터치 → 여성 → 이름 → [모험 시작] → 거점 마을 (기존 계약 유지)
        pm.evaluate(NOTCH_JS, 'none')
        bb = pm.evaluate("(() => { const r = document.getElementById('csBackGroup').getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2}; })()")
        pm.touchscreen.tap(bb['x'], bb['y'])
        settle(pm, GROUP_SETTLED_JS, 10000)
        back = pm.evaluate("({stage: document.getElementById('charSelect').getAttribute('data-stage'), groupVis: getComputedStyle(document.getElementById('csGroup')).visibility, backHidden: document.getElementById('csBackGroup').hidden})")
        chk('mobile: [← 전체 보기] 터치 탭 → 1단계 복귀(group) · 단체 화면 표시 · 백버튼 숨김', back['stage'] == 'group' and back['groupVis'] == 'visible' and back['backHidden'], back)
        rh = pm.evaluate("(() => { const r = document.querySelector('.cs-g-hot[data-class=ranger]').getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height*0.45}; })()")
        pm.touchscreen.tap(rh['x'], rh['y'])
        settle(pm, DETAIL_SETTLED_JS, 10000)
        fb = pm.evaluate("(() => { const r = document.querySelector('.cs-gbtn[data-gender=F]').getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2}; })()")
        pm.touchscreen.tap(fb['x'], fb['y'])
        try:
            pm.wait_for_function(f"(() => {{ const on=document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-ranger-f-{ART_TAG}.webp') && on.naturalWidth === 720 && on.naturalHeight === 1280; }})()", timeout=6000, polling=80)
        except Exception:
            pass
        pm.wait_for_timeout(650)
        pm.evaluate("() => { const i=document.getElementById('csNameInput'); i.value='린'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        pm.wait_for_timeout(200)
        sel = pm.evaluate("({cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, name: window.__SW.state.rpg.heroName, src: (document.querySelector('#charSelect .cs-hero-img.is-on') || {}).currentSrc.split('/').pop()})")
        chk('mobile 2단계: 궁수 히트박스 → ♀ 여성 탭 → 이름 "린" 입력 → 최신 hero-ranger-f-v3-sunset.webp · 상태 동기화(기존 계약)',
            sel['cls'] == 'ranger' and sel['g'] == 'F' and sel['name'] == '린' and sel['src'] == f'hero-ranger-f-{ART_TAG}.webp', sel)
        sb = pm.evaluate("(() => { const r = document.getElementById('csStart').getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2}; })()")
        pm.touchscreen.tap(sb['x'], sb['y'])
        try:
            pm.wait_for_function("window.__SW.state.phase === 'DUNGEON'", timeout=45000, polling=200)
            pm.wait_for_timeout(1200)
        except Exception:
            pass
        fin = pm.evaluate("({phase: window.__SW.state.phase, csHidden: document.getElementById('charSelect').hidden, floor: window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor, name: window.__SW.state.rpg.heroName, cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, saved: (localStorage.getItem('sw:save:v1') || '').length})")
        chk('mobile: [모험 시작 ⚔] 터치 탭 → 거점 마을(floor 0) · 선택한 궁수·여성·린 유지 · 세이브 저장(window.START_GAME 계약)',
            fin['phase'] == 'DUNGEON' and fin['csHidden'] and fin['floor'] == 0 and fin['name'] == '린' and fin['cls'] == 'ranger' and fin['g'] == 'F' and fin['saved'] > 500, fin)
        saved = pm.evaluate("localStorage.getItem('sw:save:v1')")
        chk('mobile: 세이브 저장됨(sw:save:v1)', bool(saved) and len(saved) > 500, len(saved or ''))

        # ══════════ 3) 저장 분기(TITLE + savedExists) 가드 — 같은 모바일 페이지를 새로고침하며 실화면 검증 ══════════
        def reload_saved():
            pm.goto(base + '/', wait_until='load', timeout=90000)
            pm.wait_for_function("window.__SW && document.getElementById('boot').hidden && document.getElementById('csBranch').hidden === false", timeout=90000)

        # 3a) [이어하기] Enter → CONTINUE · 저장된 모험(궁수·여성·린) 복귀 · 기존 저장 유지
        reload_saved()
        sg = pm.evaluate(GUARD_JS)
        chk('저장 분기(실화면): TITLE+savedExists=true → 분기 표시 · 그룹(1단계)·상세(2단계) inert+aria-hidden=true · [← 전체 보기] 숨김 · 분기 활성',
            sg['saved'] and (not sg['branchHidden']) and (not sg['branchInert']) and sg['branchAria'] == 'false'
            and sg['groupInert'] and sg['groupAria'] == 'true' and sg['selectHidden'] and sg['selInert'] and sg['selAria'] == 'true'
            and sg['backHidden'] and sg['stage'] == 'group', sg)
        ba = pm.evaluate("""() => {
          const q = (id) => document.getElementById(id);
          const guard = () => ({ stage: q('charSelect').getAttribute('data-stage'), phase: window.__SW.state.phase,
            cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, name: window.__SW.state.rpg.heroName,
            branchHidden: q('csBranch').hidden, backHidden: q('csBackGroup').hidden, selectHidden: q('csSelect').hidden,
            groupInert: q('csGroup').hasAttribute('inert'), selInert: q('csSelect').hasAttribute('inert') });
          document.querySelector('.cs-g-hot[data-class=\"mage\"]').click();
          document.querySelector('.cs-class[data-class=\"rogue\"]').click();
          document.querySelector('.cs-gbtn[data-gender=\"F\"]').click();
          q('csStart').click();
          q('csBackGroup').click();
          const i = q('csNameInput'); i.value = '해커'; i.dispatchEvent(new Event('input', { bubbles: true }));
          return guard();
        }""")
        chk('저장 분기(실화면): 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기]·이름 입력 click 무시 — 상태 변경 0 · stage=group · 분기 유지',
            ba['stage'] == 'group' and ba['phase'] == 'TITLE' and ba['cls'] == sg['cls'] and ba['g'] == sg['g'] and ba['name'] != '해커'
            and (not ba['branchHidden']) and ba['backHidden'] and ba['selectHidden'] and ba['groupInert'] and ba['selInert'], ba)
        pm.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
        tabs = []
        for _ in range(3):
            pm.keyboard.press('Tab')
            tabs.append(pm.evaluate("(() => { const a = document.activeElement; return a ? (a.id || a.dataset.class || a.dataset.gender || a.tagName) : ''; })()"))
        chk('저장 분기(실화면): Tab 순서 — [이어하기]/[새 캐릭터] 도달 · 숨은 히트박스·직업·성별·[모험 시작]·[← 전체 보기] 진입 0',
            'csContinue' in tabs and 'csNew' in tabs and not (set(tabs) & bad_focus), tabs)
        pm.keyboard.press('Escape')
        pm.wait_for_timeout(120)
        be = pm.evaluate(GUARD_JS)
        chk('저장 분기(실화면): Esc → 아무 동작 없음(분기 유지 · 트레일러 안 열림 · stage=group)',
            (not be['branchHidden']) and be['trailerHidden'] and be['stage'] == 'group' and be['phase'] == 'TITLE', be)
        pm.focus('#csContinue')
        pm.keyboard.press('Enter')
        try:
            pm.wait_for_function("window.__SW.state.phase === 'DUNGEON'", timeout=45000, polling=200)
            pm.wait_for_timeout(300)
        except Exception:
            pass
        cr = pm.evaluate("({phase: window.__SW.state.phase, csHidden: document.getElementById('charSelect').hidden, name: window.__SW.state.rpg.heroName, cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, saved: (localStorage.getItem('sw:save:v1') || '').length})")
        chk('저장 분기(실화면): [이어하기] Enter → CONTINUE · 저장된 모험(궁수·여성·린) 복귀 · 기존 저장 유지(덮어쓰기 없음)',
            cr['phase'] == 'DUNGEON' and cr['csHidden'] and cr['name'] == '린'
            and cr['cls'] == 'ranger' and cr['g'] == 'F' and cr['saved'] > 500, cr)

        # 3b) [새 캐릭터] Enter → RESTART → 분기 닫힘 · 그룹 활성 → 히트박스 Enter 상세 진입
        reload_saved()
        pm.focus('#csNew')
        pm.keyboard.press('Enter')
        try:
            pm.wait_for_function("document.getElementById('csBranch').hidden && !document.getElementById('csGroup').hasAttribute('inert')", timeout=4000, polling=60)
        except Exception:
            pass
        bn = pm.evaluate(GUARD_JS)
        chk('저장 분기(실화면): [새 캐릭터] Enter → 분기 닫힘 · 그룹 inert/aria-hidden 해제 · 상세는 stage=group 이라 inert 유지 · 기본 모험자(전사·남성·아셀)',
            bn['branchHidden'] and bn['branchInert'] and bn['branchAria'] == 'true' and (not bn['groupInert']) and bn['groupAria'] == 'false'
            and (not bn['selectHidden']) and bn['selInert'] and bn['selAria'] == 'true' and bn['cls'] == 'warrior' and bn['g'] == 'M' and bn['name'] == '아셀', bn)
        pm.focus('.cs-g-hot[data-class="mage"]')
        pm.keyboard.press('Enter')
        try:
            pm.wait_for_function("document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && document.getElementById('csBackGroup').hidden === false", timeout=4000, polling=60)
        except Exception:
            pass
        bd = pm.evaluate(GUARD_JS)
        chk('저장 분기 해제 후(실화면): 히트박스 Enter → SET_HERO_CLASS(mage) · 2단계 상세(detail) · 상세 inert 해제 · 그룹 inert·[← 전체 보기] 표시·초점',
            bd['stage'] == 'detail' and bd['cls'] == 'mage' and (not bd['selInert']) and bd['selAria'] == 'false'
            and bd['groupInert'] and bd['groupAria'] == 'true' and (not bd['backHidden']) and bd['active'] == 'csBackGroup', bd)
        ctx2.close()

        print('ERRORS:', json.dumps(errors[:12], ensure_ascii=False))
        chk('콘솔 에러·페이지 에러·HTTP 4xx/5xx 0건', len(errors) == 0, errors[:5])
        b.close()
    failed = [c for c in checks if not c[1]]
    print(f'TOTAL {len(checks) - len(failed)}/{len(checks)} PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
