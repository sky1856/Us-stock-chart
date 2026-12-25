#!/usr/bin/env python3
"""v2 첫 화면 — 노을 절벽 2단계 모험자 선택 (PR #702 확정 화면 복원) 실화면 QA.

헤드리스 Chromium(SwiftShader WebGL)으로 실제 medieval-guild/index.html 을 띄워 검증한다:
  데스크톱 1280×720 —
    타이틀 → [#btn-start] → 1단계 노을 절벽 키아트(1344×756) · 16:9 fit · GROUP_HOTS 히트박스 4개 1:1 · 겹침 0
    · 실시간 2.5D(호흡·지팡이 불꽃·안개 2겹·입자 Canvas 픽셀) · 호버 황금 림 + 이름 배지 · 무프레임 앤틱골드 세리프 제목
    → 마법사 히트박스 클릭 → 2단계 상세(hero-mage-m-v3-sunset.webp 720×1280 · 이름/역할/유품/성별/파티 줄)
    → 직업 4 × 성별 2 = 8종 전부 v3-sunset.webp 720×1280 로드 · 유품 이름 갱신 · 동료 3인(4직업 중복 0)
    → [← 전체 보기] / Esc 복귀 → 궁수·♀·린 → [시작하기] → 아르덴 성채 마을(village) · HUD 파티 엠블럼 4직업 고유
    · HUD overlaps=[] · outOfViewport=[] · 콘솔/페이지/HTTP 에러 0
  모바일 844×390 (+CDP safe-area 좌64·우64·하21) —
    1단계 키아트가 safe-area 안쪽 16:9 fit · 히트박스·헤더 노치 겹침 0px² · hover:none 배지 4개 상시 표시
    → 터치 탭 → 2단계 상세 노치 겹침 0px² · [← 전체 보기] 터치 복귀 → 궁수 → ♀ → 이름 → [시작하기] → 마을
  prefers-reduced-motion — 호흡·불꽃·안개·전환 정지
  모바일 세로 390×844 (+CDP safe-area 상47·하34) —
    키아트가 화면 폭에 꼭 맞는 16:9(390×219) · 직업 배지 4개(직업명만) 겹침 0 · 2단계 세로 3단(레일·아치·패널) 겹침 0
    · 마을 HUD: 상단 제목↔버튼 겹침 0 · 하단 독↔구역 탭 분리(전용 줄) · overlaps=[] · outOfViewport=[]

사용: python3 medieval-guild/qa/live_v2_charselect_2step.py
출력: /workspace/downloads/v2-charselect-stage1-desktop.png · v2-charselect-stage1-desktop-hover.png
      · v2-charselect-stage2-desktop.png · v2-charselect-stage1-mobile.png · v2-charselect-stage2-mobile.png
      · v2-charselect-stage1-portrait.png · v2-charselect-stage2-portrait.png · v2-charselect-village-portrait.png
      · v2-charselect-village-desktop.png · v2-charselect-report.json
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
ART_TAG = 'v3-sunset'
CLASSES = ['warrior', 'mage', 'rogue', 'ranger']
GENDERS = ['M', 'F']
GROUP_HOTS = {
    'warrior': (4.0, 11.5, 26.5, 84.5),
    'mage': (30.5, 7.5, 18.8, 88.5),
    'rogue': (49.3, 17.0, 19.2, 79.0),
    'ranger': (69.0, 12.0, 26.5, 84.5),
}
HEIRLOOM_NAMES = {'warrior': '녹슨 쇠검', 'mage': '빛바랜 지팡이', 'rogue': '이 빠진 단검', 'ranger': '풀린 옛 활'}
CLS_NAMES = {'warrior': '전사', 'mage': '마법사', 'rogue': '도적', 'ranger': '궁수'}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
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


GROUP_GEO_JS = """() => {
  const R = (el) => { const r = el.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height, r:r.right, b:r.bottom}; };
  const root = document.getElementById('charSelect');
  const art = document.getElementById('csGroupArt');
  const img = document.getElementById('csGroupImg');
  const hots = [...document.querySelectorAll('#charSelect .cs-g-hot')].map((b) => ({
    cls: b.dataset.class, rect: R(b), on: b.classList.contains('is-on'),
    badge: b.querySelector('.cs-g-badge').textContent.trim(),
    badgeOp: parseFloat(getComputedStyle(b.querySelector('.cs-g-badge')).opacity),
  }));
  const eyes = ['.cs-g-art', '.cs-g-flame', '.cs-g-mist--sky', '.cs-g-mist--low'].map((s) => getComputedStyle(document.querySelector(s)).animationName);
  const fx = document.getElementById('csGroupFx'); let fxPx = 0;
  try { const c = fx.getContext('2d'); const d = c.getImageData(0, 0, fx.width, fx.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) fxPx++; } catch (e) {}
  const title = document.querySelector('.cs-title');
  const tcs = title ? getComputedStyle(title) : null;
  return {
    stage: root.getAttribute('data-stage'), rootHidden: root.hidden,
    groupVis: getComputedStyle(document.getElementById('csGroup')).visibility,
    art: R(art), img: img ? { nw: img.naturalWidth, nh: img.naturalHeight, complete: img.complete } : null,
    hots, anims: eyes, fxW: fx.width, fxH: fx.height, fxPx,
    title: title ? { text: title.textContent.trim(), family: tcs.fontFamily, color: tcs.color, bg: tcs.backgroundImage.slice(0, 60), border: tcs.borderTopWidth, shadow: tcs.textShadow.slice(0, 60), transparent: tcs.webkitTextFillColor } : null,
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
    vw: window.innerWidth, vh: window.innerHeight,
  };
}"""

DETAIL_JS = """() => {
  const R = (el) => { const r = el.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height, r:r.right, b:r.bottom}; };
  const root = document.getElementById('charSelect');
  const on = document.querySelector('#charSelect .cs-hero-img.is-on');
  const st = window.__v2.state();
  const q = (s) => document.querySelector(s);
  return {
    stage: root.getAttribute('data-stage'),
    pick: st.pickId, gender: st.gender, name: st.heroName,
    hero: document.getElementById('csStage').getAttribute('data-hero'),
    imgSrc: on ? (on.currentSrc || on.src).split('/').pop() : '', nw: on ? on.naturalWidth : 0, nh: on ? on.naturalHeight : 0,
    heroName: document.getElementById('csHeroName').textContent.trim(),
    heroDesc: document.getElementById('csHeroDesc').textContent.trim(),
    heirloom: document.getElementById('csHeirloomName').textContent.trim(),
    heirloomNote: document.getElementById('csHeirloomNote').textContent.trim(),
    partyLine: document.getElementById('csPartyLine').textContent.replace(/\\s+/g, ' ').trim(),
    partyChips: [...document.querySelectorAll('#csPartyLine .cs-pl-chip')].map((c) => c.dataset.class),
    backHidden: document.getElementById('csBackGroup').hidden,
    classOn: [...document.querySelectorAll('#csSelect .cs-class.is-on')].map((b) => b.dataset.class),
    genderOn: [...document.querySelectorAll('#csSelect .cs-gbtn.is-on')].map((b) => b.dataset.gender),
    selectedHot: [...document.querySelectorAll('#charSelect .cs-g-hot.is-on')].map((b) => b.dataset.class),
    rects: { back: R(q('#csBackGroup')), rail: R(q('#csClasses')), arch: R(q('.cs-hero-arch')), panel: R(q('.cs-panel')), start: R(q('#csStart')), title: R(q('.cs-title')), heirloom: R(q('.cs-heirloom')) },
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
    vw: window.innerWidth, vh: window.innerHeight,
  };
}"""

HUD_RECT_JS = """() => {
  const els = Array.from(document.querySelectorAll('#hud [data-hud], #hud .door-btn, #hud .hud-link'));
  const rects = els.filter(e => e.offsetParent !== null).map(e => {
    const r = e.getBoundingClientRect();
    return { el: e, name: e.dataset.hud || e.dataset.door || (e.textContent||'').trim().slice(0,10), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) };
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


def main():
    srv, port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild/index.html'
    report = {'console_errors': [], 'page_errors': [], 'http_errors': [], 'request_failed': []}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])

        # ══════════ 1) DESKTOP 1280×720 ══════════
        ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        pg = ctx.new_page()
        pg.on('console', lambda m: report['console_errors'].append(m.text[:240]) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: report['page_errors'].append(str(e)[:300]))
        pg.on('response', lambda r: report['http_errors'].append(f'{r.status} {r.url[:140]}') if r.status >= 400 else None)
        pg.on('requestfailed', lambda r: report['request_failed'].append(r.url[:140]))
        pg.goto(base, wait_until='load', timeout=60000)
        pg.wait_for_function('() => !!window.__v2', timeout=30000)
        pg.wait_for_timeout(450)

        chk('desktop: 타이틀 표시(#ov-title) · charSelect 숨김', pg.evaluate("() => !document.getElementById('ov-title').classList.contains('hidden') && document.getElementById('charSelect').hidden"))
        pg.click('#btn-start')
        pg.mouse.move(3, 3)  # 클릭 직후 커서가 히트박스에 남지 않게 모서리로
        pg.wait_for_function("() => window.__v2.phase === 'charselect' && !document.getElementById('charSelect').hidden", timeout=10000)
        pg.wait_for_timeout(900)
        g1 = pg.evaluate(GROUP_GEO_JS)

        chk('desktop: [여정 시작하기] → 1단계 노을 절벽 단체 화면(group) 표시', g1['stage'] == 'group' and g1['groupVis'] == 'visible' and (not g1['rootHidden']), {'stage': g1['stage']})
        chk('desktop: 1단계 키아트 charselect-group-sunset-v3.webp 1344×756 로드', g1['img'] and g1['img']['nw'] == 1344 and g1['img']['nh'] == 756, g1['img'])
        art = g1['art']
        chk('desktop 1280×720: 16:9 키아트가 화면에 fit(1280×720) · 좌우/상하 여백 0', abs(art['w'] - 1280) <= 1.5 and abs(art['h'] - 720) <= 1.5 and abs(art['x']) <= 1 and abs(art['y']) <= 1, {'x': round(art['x'], 1), 'y': round(art['y'], 1), 'w': round(art['w'], 1), 'h': round(art['h'], 1)})
        hots = {h['cls']: h for h in g1['hots']}
        ok_geo = True
        geo_detail = {}
        for cls, (l, t, w, h) in GROUP_HOTS.items():
            exp = {'x': art['x'] + art['w'] * l / 100, 'y': art['y'] + art['h'] * t / 100, 'w': art['w'] * w / 100, 'h': art['h'] * h / 100}
            got = hots[cls]['rect']
            geo_detail[cls] = [round(got['x'] - exp['x'], 2), round(got['y'] - exp['y'], 2), round(got['w'] - exp['w'], 2), round(got['h'] - exp['h'], 2)]
            if max(abs(v) for v in geo_detail[cls]) > 1.5:
                ok_geo = False
        chk('desktop: 히트박스 4개가 GROUP_HOTS(%) 좌표와 1:1(오차 ≤1.5px)', ok_geo and len(g1['hots']) == 4, geo_detail)
        ov = []
        hs = g1['hots']
        for i in range(len(hs)):
            for j in range(i + 1, len(hs)):
                a, bb = hs[i]['rect'], hs[j]['rect']
                ix = min(a['r'], bb['r']) - max(a['x'], bb['x'])
                iy = min(a['b'], bb['b']) - max(a['y'], bb['y'])
                if ix > 0.5 and iy > 0.5:
                    ov.append((hs[i]['cls'], hs[j]['cls'], round(ix, 1), round(iy, 1)))
        chk('desktop: 히트박스 4개 상호 겹침 0', ov == [], ov)
        chk('desktop: 실시간 2.5D — 호흡·지팡이 불꽃·안개 2겹 animation 활성', all(a and a != 'none' for a in g1['anims']), g1['anims'])
        chk('desktop: 입자 Canvas(csGroupFx) 프레임 크기 = 키아트 프레임 · 픽셀 렌더링 확인', g1['fxW'] >= 1280 and g1['fxH'] >= 720 and g1['fxPx'] > 200, {'w': g1['fxW'], 'h': g1['fxH'], 'px': g1['fxPx']})
        ti = g1['title']
        chk('desktop: 무프레임 앤틱골드 세리프 제목 "꺼져가는 등불의 순례" (테두리 0 · Noto Serif KR · 골드 그라디언트)', ti and ti['text'] == '꺼져가는 등불의 순례' and ti['border'] == '0px' and 'Serif' in ti['family'] and 'gradient' in ti['bg'], ti)

        chk('desktop: 1단계 캡처 저장 — v2-charselect-stage1-desktop.png', shot(pg, 'v2-charselect-stage1-desktop.png'))

        # 호버 — 마법사 히트박스 중앙에 마우스
        mh = hots['mage']['rect']
        pg.mouse.move(mh['x'] + mh['w'] / 2, mh['y'] + mh['h'] * 0.45)
        try:
            pg.wait_for_function("() => parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-rim')).opacity) > 0.95 && parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-badge')).opacity) > 0.95", timeout=8000, polling=80)
        except Exception:
            pass
        hov = pg.evaluate("() => ({rim: parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-rim')).opacity), badge: parseFloat(getComputedStyle(document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-badge')).opacity), badgeText: document.querySelector('.cs-g-hot[data-class=\"mage\"] .cs-g-badge').textContent.trim()})")
        chk('desktop: 마법사 호버 → 황금 림 광채 + 이름 배지("마법사 · 화염술사") 표시', hov['rim'] > 0.95 and hov['badge'] > 0.95 and hov['badgeText'].replace(' ', '') == '마법사·화염술사', hov)
        chk('desktop: 1단계 호버 캡처 저장 — v2-charselect-stage1-desktop-hover.png', shot(pg, 'v2-charselect-stage1-desktop-hover.png'))

        # 클릭 → 2단계 상세
        pg.mouse.click(mh['x'] + mh['w'] / 2, mh['y'] + mh['h'] * 0.45)
        try:
            pg.wait_for_function("() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && (() => { const on = document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-mage-m-v3-sunset.webp') && on.naturalWidth === 720; })()", timeout=10000, polling=80)
        except Exception:
            pass
        pg.wait_for_timeout(650)
        d1 = pg.evaluate(DETAIL_JS)
        chk('desktop: 마법사 히트박스 클릭 → 2단계 상세(detail) 전환 · hero-mage-m-v3-sunset.webp 720×1280', d1['stage'] == 'detail' and d1['imgSrc'] == 'hero-mage-m-v3-sunset.webp' and d1['nw'] == 720 and d1['nh'] == 1280, {'src': d1['imgSrc'], 'nw': d1['nw'], 'nh': d1['nh']})
        chk('desktop 2단계: 직업 역할 이름("마법사 · 남성 — 화염술사") · 설명 · 유품 미리보기(빛바랜 지팡이) 표시', '마법사 · 남성 — 화염술사' in d1['heroName'] and '파이어볼' in d1['heroDesc'] and d1['heirloom'] == '빛바랜 지팡이' and '판매 불가' in d1['heirloomNote'], {'name': d1['heroName'], 'heirloom': d1['heirloom']})
        chk('desktop 2단계: 동료 3인 미리보기 = 마법사 선택 시 [전사·도적·궁수] · 4직업 중복 0', d1['partyChips'] == ['warrior', 'rogue', 'ranger'] and '중복 0' in d1['partyLine'], d1['partyLine'])
        chk('desktop 2단계: [← 전체 보기] 표시 · 직업 레일 is-on 1개 · 성별 M is-on', (not d1['backHidden']) and d1['classOn'] == ['mage'] and d1['genderOn'] == ['M'], {'classOn': d1['classOn'], 'genderOn': d1['genderOn']})
        chk('desktop 2단계: 3열 배치(레일 · 아치 · 패널) 서로 겹침 0 · 뷰포트 밖 0', (d1['rects']['rail']['r'] <= d1['rects']['arch']['x'] + 1) and (d1['rects']['arch']['r'] <= d1['rects']['panel']['x'] + 1) and d1['rects']['start']['b'] <= d1['vh'] + 1, {'railR': round(d1['rects']['rail']['r']), 'archX': round(d1['rects']['arch']['x']), 'archR': round(d1['rects']['arch']['r']), 'panelX': round(d1['rects']['panel']['x'])})

        # 8종 전수 (4직업 × ♂/♀)
        eight = []
        all8_ok = True
        for cls in CLASSES:
            for g in GENDERS:
                pg.wait_for_timeout(420)  # iOS 고스트 click 방지 350ms 디바운스 간격
                pg.evaluate("([c,g]) => { document.querySelector('#csSelect .cs-class[data-class=\"' + c + '\"]').click(); document.querySelector('#csSelect .cs-gbtn[data-gender=\"' + g + '\"]').click(); }", [cls, g])
                want = f'hero-{cls}-{g.lower()}-{ART_TAG}.webp'
                try:
                    pg.wait_for_function(f"() => {{ const on = document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('{want}') && on.naturalWidth === 720 && on.naturalHeight === 1280; }}", timeout=6000, polling=80)
                except Exception:
                    pass
                d = pg.evaluate(DETAIL_JS)
                ok = d['imgSrc'] == want and d['nw'] == 720 and d['nh'] == 1280 and d['pick'] == cls and d['gender'] == g and d['heirloom'] == HEIRLOOM_NAMES[cls]
                comp = [c for c in CLASSES if c != cls]
                ok = ok and d['partyChips'] == comp and CLS_NAMES[cls] in d['heroName']
                if not ok:
                    all8_ok = False
                eight.append({'cls': cls, 'g': g, 'src': d['imgSrc'], 'nw': d['nw'], 'nh': d['nh'], 'heirloom': d['heirloom'], 'party': d['partyChips'], 'ok': ok})
        chk('desktop 2단계: 노을 절벽 경갑 UE5 8종(4직업 × ♂/♀) 전부 hero-*-v3-sunset.webp 720×1280 로드 · 유품·동료 3인 갱신', all8_ok and len(eight) == 8, [(e['cls'] + ':' + e['g'], e['ok'], e['src']) for e in eight])

        # 궁수 ♀ · 이름 린 → 2단계 캡처 → [시작하기]
        pg.evaluate("() => { document.querySelector('#csSelect .cs-class[data-class=\"ranger\"]').click(); document.querySelector('#csSelect .cs-gbtn[data-gender=\"F\"]').click(); const i=document.getElementById('csNameInput'); i.value='린'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        try:
            pg.wait_for_function(f"() => {{ const on = document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-ranger-f-{ART_TAG}.webp') && on.naturalWidth === 720; }}", timeout=6000, polling=80)
        except Exception:
            pass
        pg.wait_for_timeout(600)
        d2 = pg.evaluate(DETAIL_JS)
        chk('desktop 2단계: 궁수 · ♀ · 이름 "린" 상태 동기화 · 유품 "풀린 옛 활"', d2['pick'] == 'ranger' and d2['gender'] == 'F' and d2['name'] == '린' and d2['heirloom'] == '풀린 옛 활' and d2['imgSrc'] == f'hero-ranger-f-{ART_TAG}.webp', {'pick': d2['pick'], 'g': d2['gender'], 'name': d2['name']})
        chk('desktop: 2단계 캡처 저장 — v2-charselect-stage2-desktop.png', shot(pg, 'v2-charselect-stage2-desktop.png'))

        # Esc → 1단계 복귀 → 다시 궁수 → 시작하기
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(600)
        g_back = pg.evaluate("() => ({stage: document.getElementById('charSelect').getAttribute('data-stage'), backHidden: document.getElementById('csBackGroup').hidden, groupVis: getComputedStyle(document.getElementById('csGroup')).visibility})")
        chk('desktop: 2단계에서 Esc → 1단계 복귀(group) · [← 전체 보기] 숨김', g_back['stage'] == 'group' and g_back['backHidden'] and g_back['groupVis'] == 'visible', g_back)
        pg.evaluate("() => { document.querySelector('.cs-g-hot[data-class=\"ranger\"]').click(); }")
        try:
            pg.wait_for_function("() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail'", timeout=6000, polling=80)
        except Exception:
            pass
        pg.wait_for_timeout(500)
        d3 = pg.evaluate(DETAIL_JS)
        chk('desktop: 1단계 → 궁수 재진입 시 이전 선택(궁수·♀·린) 유지', d3['pick'] == 'ranger' and d3['gender'] == 'F' and d3['name'] == '린', {'pick': d3['pick'], 'g': d3['gender'], 'name': d3['name']})

        pg.click('#csStart')
        pg.wait_for_function("() => window.__v2.phase === 'village'", timeout=15000)
        pg.evaluate('async () => { await window.__v2.ready(); }')
        try:
            pg.wait_for_function("() => window.__v2Scene && window.__v2Scene.state().frames > 12", timeout=60000)
        except Exception:
            pass
        pg.wait_for_timeout(1200)
        vst = pg.evaluate("() => ({phase: window.__v2.phase, pick: window.__v2.pickId, g: window.__v2.gender, name: window.__v2.heroName, csHidden: document.getElementById('charSelect').hidden, csStage: window.__v2.charStage, party: window.__v2.party.partyIds, unique: window.__v2.party.uniqueCount, state: window.__v2.state()})")
        chk('desktop: [시작하기] → 아르덴 성채 마을(village) · 선택한 궁수·♀·린 유지 · charSelect 닫힘', vst['phase'] == 'village' and vst['pick'] == 'ranger' and vst['g'] == 'F' and vst['name'] == '린' and vst['csHidden'], {'phase': vst['phase'], 'pick': vst['pick'], 'g': vst['g'], 'name': vst['name']})
        chk('desktop: 4직업 중복 ZERO — 선택 궁수 = 플레이어, 동료 3인 = [전사·마법사·도적] 고유 4/4', vst['party'] == ['ranger', 'warrior', 'mage', 'rogue'] and vst['unique'] == 4, vst['party'])
        hud = pg.evaluate(HUD_RECT_JS)
        report['hud_desktop'] = hud
        chk('desktop 마을: HUD overlaps=[] · outOfViewport=[] · 페이지 스크롤 0', hud['overlaps'] == [] and hud['outOfViewport'] == [] and hud['scrollW'] <= hud['vw'] and hud['scrollH'] <= hud['vh'], {'overlaps': hud['overlaps'], 'out': hud['outOfViewport']})
        em = hud['emblems']
        chk('desktop 마을: 좌하단 원형 파티 엠블럼 4개 = [궁수(나)·전사·마법사·도적] 고유 4직업', len(em) == 4 and len(set(e['cls'] for e in em)) == 4 and em[0]['me'] and em[0]['cls'] == 'ranger' and em[0]['idx'] == '나' and hud['unique'] == '4', em)
        chk('desktop: 마을 캡처 저장 — v2-charselect-village-desktop.png', shot(pg, 'v2-charselect-village-desktop.png'))
        ctx.close()

        # ══════════ 2) MOBILE 가로 844×390 + CDP safe-area(좌 64 · 우 64 · 하 21) ══════════
        ctx2 = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pm = ctx2.new_page()
        pm.on('console', lambda m: report['console_errors'].append('M ' + m.text[:240]) if m.type == 'error' else None)
        pm.on('pageerror', lambda e: report['page_errors'].append('M ' + str(e)[:300]))
        pm.on('response', lambda r: report['http_errors'].append(f'M {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pm.on('requestfailed', lambda r: report['request_failed'].append('M ' + r.url[:140]))
        pm.goto(base, wait_until='load', timeout=60000)
        pm.wait_for_function('() => !!window.__v2', timeout=30000)
        cdp = ctx2.new_cdp_session(pm)
        ins = {'top': 0, 'left': 64, 'right': 64, 'bottom': 21}
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins})
        pm.wait_for_timeout(300)
        pm.evaluate("window.dispatchEvent(new Event('resize'))")
        pm.wait_for_timeout(350)
        pm.evaluate("document.getElementById('btn-start').click()")
        pm.wait_for_function("() => window.__v2.phase === 'charselect' && !document.getElementById('charSelect').hidden", timeout=10000)
        pm.wait_for_timeout(900)
        gm = pm.evaluate(GROUP_GEO_JS)

        chk('mobile 844×390: 1단계 단체 화면(group) · 키아트 1344×756 로드', gm['stage'] == 'group' and gm['groupVis'] == 'visible' and gm['img'] and gm['img']['nw'] == 1344, {'stage': gm['stage'], 'img': gm['img']})
        gal = gm['art']
        # safe box 844-128=716 × (390-21)=369 → 16:9 fit 656×369 · x=94 · y=0
        chk('mobile 844×390 + safe(좌64·우64·하21): 키아트 16:9가 safe-area 안쪽(약 656×369 · x≈94 · y=0)에 fit', abs(gal['w'] - 656) <= 2 and abs(gal['h'] - 369) <= 2 and abs(gal['x'] - 94) <= 2 and abs(gal['y']) <= 1.5, {'x': round(gal['x'], 1), 'y': round(gal['y'], 1), 'w': round(gal['w'], 1), 'h': round(gal['h'], 1)})
        ghot = {h['cls']: h for h in gm['hots']}
        # 노치/홈 바 침범 검사: 히트박스 4개
        viol = {}
        for cls, h in ghot.items():
            n, b0 = band_overlap(h['rect'], ins, 844, 390)
            viol[cls] = (n, b0)
        chk('mobile: 히트박스 4개 노치(좌64·우64) 겹침 0px² · 홈 바(하21) 겹침 0px²', all(v == (0, 0) for v in viol.values()), viol)
        chk('mobile: 히트박스 터치 영역 ≥ 90×220px (손가락 탭 충분)', all(h['rect']['w'] >= 90 and h['rect']['h'] >= 220 for h in gm['hots']), {c: [round(h['rect']['w']), round(h['rect']['h'])] for c, h in ghot.items()})
        bgs = {h['cls']: round(h['badgeOp'], 2) for h in gm['hots']}
        chk('mobile(hover:none): 이름 배지 4개 상시 표시(탭 전 직업 인지)', all(v > 0.85 for v in bgs.values()), bgs)
        chk('mobile: 1단계 캡처 저장 — v2-charselect-stage1-mobile.png', shot(pm, 'v2-charselect-stage1-mobile.png'))

        # 터치 탭 → 2단계
        mh = ghot['mage']['rect']
        pm.touchscreen.tap(mh['x'] + mh['w'] / 2, mh['y'] + mh['h'] * 0.4)
        try:
            pm.wait_for_function("() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && (() => { const on = document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-mage-m-v3-sunset.webp') && on.naturalWidth === 720; })()", timeout=12000, polling=80)
        except Exception:
            pass
        pm.wait_for_timeout(650)
        dm = pm.evaluate(DETAIL_JS)
        chk('mobile: 마법사 히트박스 터치 탭(touchend 디바이스) → 2단계 상세 · hero-mage-m-v3-sunset.webp 720×1280 · [← 전체 보기] 표시', dm['stage'] == 'detail' and dm['imgSrc'] == 'hero-mage-m-v3-sunset.webp' and dm['nw'] == 720 and (not dm['backHidden']), {'stage': dm['stage'], 'src': dm['imgSrc']})
        dr = dm['rects']
        dmv = {}
        for k, r in dr.items():
            n, b0 = band_overlap(r, ins, 844, 390)
            dmv[k] = (n, b0)
        chk('mobile 2단계: 헤더·[← 전체 보기]·레일·아치·패널·유품·[시작하기] 노치/홈 바 겹침 0px²', all(v == (0, 0) for v in dmv.values()), {k: v for k, v in dmv.items() if v != (0, 0)})
        overlap2 = []
        for a, bname in [('rail', 'arch'), ('arch', 'panel')]:
            A, B = dr[a], dr[bname]
            ix = min(A['r'], B['r']) - max(A['x'], B['x'])
            iy = min(A['b'], B['b']) - max(A['y'], B['y'])
            if ix > 1 and iy > 1:
                overlap2.append((a, bname, round(ix, 1), round(iy, 1)))
        chk('mobile 2단계: 3열(레일·아치·패널) 겹침 0 · [시작하기] 뷰포트 안(하단 여유 ≥ 2px)', overlap2 == [] and dr['start']['b'] <= 390 - 21 - 1 and dr['panel']['r'] <= 844 - 64 - 1, {'overlap': overlap2, 'startB': round(dr['start']['b'], 1), 'panelR': round(dr['panel']['r'], 1)})
        chk('mobile: 2단계 캡처 저장 — v2-charselect-stage2-mobile.png', shot(pm, 'v2-charselect-stage2-mobile.png'))

        # [← 전체 보기] 터치 → 1단계 → 궁수 → ♀ → 린 → 시작하기
        bk = pm.evaluate("(() => { const r = document.getElementById('csBackGroup').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        pm.touchscreen.tap(bk['x'], bk['y'])
        pm.wait_for_timeout(650)
        gb = pm.evaluate("() => ({stage: document.getElementById('charSelect').getAttribute('data-stage'), backHidden: document.getElementById('csBackGroup').hidden})")
        chk('mobile: [← 전체 보기] 터치 탭 → 1단계 복귀(group) · 백버튼 숨김', gb['stage'] == 'group' and gb['backHidden'], gb)
        rh = pm.evaluate("(() => { const r = document.querySelector('.cs-g-hot[data-class=ranger]').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height * 0.45}; })()")
        pm.touchscreen.tap(rh['x'], rh['y'])
        try:
            pm.wait_for_function("() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail'", timeout=8000, polling=80)
        except Exception:
            pass
        pm.wait_for_timeout(600)
        fb = pm.evaluate("(() => { const r = document.querySelector('#csSelect .cs-gbtn[data-gender=F]').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        pm.touchscreen.tap(fb['x'], fb['y'])
        try:
            pm.wait_for_function(f"() => {{ const on = document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-ranger-f-{ART_TAG}.webp') && on.naturalWidth === 720; }}", timeout=6000, polling=80)
        except Exception:
            pass
        pm.wait_for_timeout(550)
        pm.evaluate("() => { const i=document.getElementById('csNameInput'); i.value='린'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        pm.wait_for_timeout(200)
        sel = pm.evaluate("() => ({pick: window.__v2.pickId, g: window.__v2.gender, name: window.__v2.heroName, heirloom: document.getElementById('csHeirloomName').textContent.trim(), src: (document.querySelector('#charSelect .cs-hero-img.is-on') || {}).currentSrc.split('/').pop()})")
        chk('mobile 2단계: 궁수 → ♀ 여성 탭 → 이름 "린" → hero-ranger-f-v3-sunset.webp · 유품 "풀린 옛 활"', sel['pick'] == 'ranger' and sel['g'] == 'F' and sel['name'] == '린' and sel['heirloom'] == '풀린 옛 활' and sel['src'] == f'hero-ranger-f-{ART_TAG}.webp', sel)
        sb = pm.evaluate("(() => { const r = document.getElementById('csStart').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        pm.touchscreen.tap(sb['x'], sb['y'])
        pm.wait_for_function("() => window.__v2.phase === 'village'", timeout=15000)
        pm.evaluate('async () => { await window.__v2.ready(); }')
        try:
            pm.wait_for_function("() => window.__v2Scene && window.__v2Scene.state().frames > 12", timeout=60000)
        except Exception:
            pass
        pm.wait_for_timeout(900)
        vm = pm.evaluate("() => ({phase: window.__v2.phase, pick: window.__v2.pickId, g: window.__v2.gender, name: window.__v2.heroName, csHidden: document.getElementById('charSelect').hidden, party: window.__v2.party.partyIds, unique: window.__v2.party.uniqueCount})")
        chk('mobile: [시작하기] 터치 → 아르덴 성채 마을(village) · 궁수·♀·린 유지 · 4직업 고유 파티', vm['phase'] == 'village' and vm['pick'] == 'ranger' and vm['g'] == 'F' and vm['name'] == '린' and vm['csHidden'] and vm['unique'] == 4, vm)
        hudm = pm.evaluate(HUD_RECT_JS)
        report['hud_mobile'] = hudm
        chk('mobile 마을: HUD overlaps=[] · outOfViewport=[]', hudm['overlaps'] == [] and hudm['outOfViewport'] == [], {'overlaps': hudm['overlaps'], 'out': hudm['outOfViewport']})
        ctx2.close()

        # ══════════ 3) PORTRAIT 390×844 (아이폰 세로 · IMG_3610 HUD 겹침 수정 검증) ══════════
        ctxp = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pp = ctxp.new_page()
        pp.on('console', lambda m: report['console_errors'].append('P ' + m.text[:240]) if m.type == 'error' else None)
        pp.on('pageerror', lambda e: report['page_errors'].append('P ' + str(e)[:300]))
        pp.on('response', lambda r: report['http_errors'].append(f'P {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pp.goto(base, wait_until='load', timeout=60000)
        pp.wait_for_function('() => !!window.__v2', timeout=30000)
        cdpp = ctxp.new_cdp_session(pp)
        insp = {'top': 47, 'bottom': 34, 'left': 0, 'right': 0}
        try:
            cdpp.send('Emulation.setSafeAreaInsetsOverride', {'insets': insp})
            pp.wait_for_timeout(250)
            pp.evaluate("window.dispatchEvent(new Event('resize'))")
            pp.wait_for_timeout(300)
        except Exception:
            insp = {'top': 0, 'bottom': 0, 'left': 0, 'right': 0}
        pp.evaluate("document.getElementById('btn-start').click()")
        pp.wait_for_function("() => window.__v2.phase === 'charselect' && !document.getElementById('charSelect').hidden", timeout=10000)
        pp.wait_for_timeout(900)
        gp = pp.evaluate(GROUP_GEO_JS)
        gpal = gp['art']
        chk('portrait 390×844: 1단계 단체 화면(group) · 키아트 1344×756 · 화면 폭에 꼭 맞는 16:9(390×219)', gp['stage'] == 'group' and gp['img'] and gp['img']['nw'] == 1344 and abs(gpal['w'] - 390) <= 1.5 and abs(gpal['h'] - 219.4) <= 2, {'x': round(gpal['x'], 1), 'y': round(gpal['y'], 1), 'w': round(gpal['w'], 1), 'h': round(gpal['h'], 1)})
        bp = pp.evaluate("() => [...document.querySelectorAll('.cs-g-badge')].map((b) => { const r = b.getBoundingClientRect(); const h = b.closest('.cs-g-hot').getBoundingClientRect(); return { cls: b.closest('.cs-g-hot').dataset.class, x: r.x, r: r.right, y: r.y, b: r.bottom, inHot: r.left >= h.left - 0.5 && r.right <= h.right + 0.5 }; })")
        bov = []
        for i in range(len(bp)):
            for j in range(i + 1, len(bp)):
                ix = min(bp[i]['r'], bp[j]['r']) - max(bp[i]['x'], bp[j]['x'])
                iy = min(bp[i]['b'], bp[j]['b']) - max(bp[i]['y'], bp[j]['y'])
                if ix > 0.5 and iy > 0.5:
                    bov.append((bp[i]['cls'], bp[j]['cls'], round(ix, 1)))
        chk('portrait 1단계: 직업 배지 4개(직업명만) 상호 겹침 0 · 각 배지가 자기 히트박스 안', bov == [] and all(x['inHot'] for x in bp), {'overlaps': bov, 'inHot': [x['inHot'] for x in bp]})
        hots_p = [h['rect'] for h in gp['hots']]
        in_view = all(r['x'] >= -1 and r['y'] >= -1 and r['r'] <= 391 and r['b'] <= 845 for r in hots_p)
        chk('portrait 1단계: 히트박스 4개 뷰포트 안 · 노치(상47)·홈바(하34) 겹침 0px²', in_view and all(band_overlap(r, insp, 390, 844) == (0, 0) for r in hots_p), {'inView': in_view})
        chk('portrait: 1단계 캡처 저장 — v2-charselect-stage1-portrait.png', shot(pp, 'v2-charselect-stage1-portrait.png'))

        mhp = [h for h in gp['hots'] if h['cls'] == 'mage'][0]['rect']
        pp.touchscreen.tap(mhp['x'] + mhp['w'] / 2, mhp['y'] + mhp['h'] * 0.4)
        try:
            pp.wait_for_function("() => document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && (() => { const on = document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-mage-m-v3-sunset.webp') && on.naturalWidth === 720; })()", timeout=12000, polling=80)
        except Exception:
            pass
        pp.wait_for_timeout(650)
        dp = pp.evaluate(DETAIL_JS)
        drp = dp['rects']
        p_out = [k for k, r in drp.items() if r['x'] < -1 or r['y'] < -1 or r['r'] > 391 or r['b'] > 845]
        p_ov = []
        names = list(drp.keys())
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                a, bb2 = drp[names[i]], drp[names[j]]
                # 부모-자식 관계(패널가 유품·버튼을 감싸는 경우)는 제외
                if (a['x'] <= bb2['x'] and a['y'] <= bb2['y'] and a['r'] >= bb2['r'] and a['b'] >= bb2['b']) or (bb2['x'] <= a['x'] and bb2['y'] <= a['y'] and bb2['r'] >= a['r'] and bb2['b'] >= a['b']):
                    continue
                ix = min(a['r'], bb2['r']) - max(a['x'], bb2['x'])
                iy = min(a['b'], bb2['b']) - max(a['y'], bb2['y'])
                if ix > 1 and iy > 1:
                    p_ov.append((names[i], names[j], round(ix, 1), round(iy, 1)))
        chk('portrait 390×844 2단계: 마법사 터치 탭 → 상세(detail) · hero-mage-m-v3-sunset.webp 720×1280', dp['stage'] == 'detail' and dp['imgSrc'] == 'hero-mage-m-v3-sunset.webp' and dp['nw'] == 720, {'stage': dp['stage'], 'src': dp['imgSrc']})
        chk('portrait 2단계: 헤더·레일·아치·패널·유품·[시작하기] 서로 겹침 0 · 뷰포트 밖 0', p_ov == [] and p_out == [] and drp['rail']['b'] <= drp['arch']['y'] + 1 and drp['arch']['b'] <= drp['panel']['y'] + 1, {'overlaps': p_ov, 'out': p_out})
        chk('portrait: 2단계 캡처 저장 — v2-charselect-stage2-portrait.png', shot(pp, 'v2-charselect-stage2-portrait.png'))

        sbp = pp.evaluate("(() => { const r = document.getElementById('csStart').getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; })()")
        pp.touchscreen.tap(sbp['x'], sbp['y'])
        pp.wait_for_function("() => window.__v2.phase === 'village'", timeout=15000)
        pp.evaluate('async () => { await window.__v2.ready(); }')
        try:
            pp.wait_for_function("() => window.__v2Scene && window.__v2Scene.state().frames > 12", timeout=60000)
        except Exception:
            pass
        pp.wait_for_timeout(900)
        hudp = pp.evaluate(HUD_RECT_JS)
        report['hud_portrait'] = hudp
        rp = {r['name']: r for r in pp.evaluate("() => { const els = Array.from(document.querySelectorAll('#hud [data-hud], #hud .door-btn, #hud .hud-link')); return els.filter(e => e.offsetParent !== null).map(e => { const r = e.getBoundingClientRect(); return { name: e.dataset.hud || e.dataset.door || (e.textContent || '').trim().slice(0, 10), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; }); }")}
        hd = [r for r in rp.values() if r['name'] in ('doors', 'inn', 'forge', 'shop')]
        dock_top = min(r['y'] for r in hd)
        chk('portrait 마을: HUD overlaps=[] · outOfViewport=[] (IMG_3610 상단 제목↔버튼 · 하단 독↔구역 탭 겹침 0)', hudp['overlaps'] == [] and hudp['outOfViewport'] == [], {'overlaps': hudp['overlaps'], 'out': hudp['outOfViewport']})
        chk('portrait 마을: 구역 탭 전용 줄이 독 위에 분리(구역 하단 ≤ 독 상단 - 4px) · 파티 엠블럼은 그 위 · 상단 제목 오른쪽 ≤ 버튼 왼쪽', rp['zones']['b'] <= dock_top - 4 and rp['party']['b'] <= rp['zones']['y'] - 4 and rp['title']['r'] <= rp['links']['x'] - 4, {'titleR': rp['title']['r'], 'linksX': rp['links']['x'], 'partyB': rp['party']['b'], 'zonesY': rp['zones']['y'], 'zonesB': rp['zones']['b'], 'dockTop': dock_top})
        chk('portrait 마을: 파티 엠블럼 4개 고유(선택 마법사 = 나) · 페이지 스크롤 0', len(hudp['emblems']) == 4 and len(set(e['cls'] for e in hudp['emblems'])) == 4 and hudp['emblems'][0]['me'] and hudp['emblems'][0]['cls'] == 'mage' and hudp['scrollW'] <= 390 and hudp['scrollH'] <= 844, hudp['emblems'])
        chk('portrait: 마을 캡처 저장 — v2-charselect-village-portrait.png', shot(pp, 'v2-charselect-village-portrait.png'))
        ctxp.close()

        # ══════════ 4) prefers-reduced-motion ══════════
        ctx3 = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, reduced_motion='reduce')
        pr = ctx3.new_page()
        pr.on('console', lambda m: report['console_errors'].append('R ' + m.text[:240]) if m.type == 'error' else None)
        pr.on('pageerror', lambda e: report['page_errors'].append('R ' + str(e)[:300]))
        pr.goto(base, wait_until='load', timeout=60000)
        pr.wait_for_function('() => !!window.__v2', timeout=30000)
        pr.evaluate("document.getElementById('btn-start').click()")
        pr.wait_for_timeout(500)
        rm = pr.evaluate("() => ({art: getComputedStyle(document.querySelector('.cs-g-art')).animationName, flame: getComputedStyle(document.querySelector('.cs-g-flame')).animationName, mist: getComputedStyle(document.querySelector('.cs-g-mist--sky')).animationName, trans: getComputedStyle(document.getElementById('csGroup')).transitionDuration})")
        chk('prefers-reduced-motion: 호흡·불꽃·안개 animation none · 단계 전환 transition 0s', rm['art'] == 'none' and rm['flame'] == 'none' and rm['mist'] == 'none' and all(float(x.replace('s', '')) == 0 for x in rm['trans'].split(',')), rm)
        pr.evaluate("document.querySelector('.cs-g-hot[data-class=\"rogue\"]').click()")
        pr.wait_for_timeout(120)
        rm2 = pr.evaluate("() => document.getElementById('charSelect').getAttribute('data-stage')")
        chk('prefers-reduced-motion: 히트박스 클릭 즉시(120ms 안) detail 전환', rm2 == 'detail', rm2)
        ctx3.close()
        b.close()

    srv.shutdown()
    report['pass'] = PASS
    report['fail'] = FAIL
    report['failures'] = FAILS
    report['eight'] = None
    with open(os.path.join(OUT, 'v2-charselect-report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print('\n==== SUMMARY ====')
    print('PASS', PASS, 'FAIL', FAIL)
    print('console_errors', len(report['console_errors']), 'page_errors', len(report['page_errors']), 'http_errors', len(report['http_errors']), 'request_failed', len(report['request_failed']))
    if report['console_errors']:
        print('CONSOLE:', report['console_errors'][:10])
    if report['page_errors']:
        print('PAGEERR:', report['page_errors'][:10])
    if report['http_errors']:
        print('HTTP:', report['http_errors'][:10])
    chk0 = (len(report['console_errors']) == 0 and len(report['page_errors']) == 0 and len(report['http_errors']) == 0 and len(report['request_failed']) == 0)
    print('errors_zero', chk0)
    sys.exit(0 if (FAIL == 0 and chk0) else 1)


if __name__ == '__main__':
    main()
