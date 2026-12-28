#!/usr/bin/env python3
"""《다크 솔트》 첫 화면 v2 — iPhone 가로 safe-area / Dynamic Island 회피 QA.

실제 index.html + charselect.css 를 헤드리스 Chromium(SwiftShader WebGL)으로 띄우고,
CDP Emulation.setSafeAreaInsetsOverride 로 env(safe-area-inset-*) 를 실제로 주입한다.

검증:
  1. 844×390 가로 + 좌측 64px 노치(다이나믹 아일랜드) + 우측 64px · 하단 21px 인셋
     → 직업 레일(전사·마법사·암살자·궁수) · 헤더(DARK SALT / 트레일러 다시보기) · 중앙 아치 · 우측 패널이
       노치/홈 인디케이터 영역과 겹치는 면적 0px²
     → 중앙 아치 상단이 헤더 바와 붙지 않고 숨 쉴 여백(≥4px) · 아치 캐릭터는 크게 유지(높이 ≥315px)
     → 화면 밖 잘림 0
  2. 반대쪽 가로 회전(좌 0 / 우 64 인셋) → 우측 패널·헤더가 우측 노치와 겹침 0px²
  3. 데스크톱 1440×900 — 인셋 0 기준 기존 배치 유지(겹침·잘림 0 · 아치 높이 ≥700px)
  4. 세로 390×844 — 인셋(상 47 / 하 34)에서 레일·아치·패널 겹침·잘림 0
  5. viewport-fit=cover 및 charselect.css safe-area-inset 4방향 사용 확인

사용: python3 qa/live_charselect_safearea.py [--out /workspace/downloads] [--shot charselect-safe-area-after.png]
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
GUILD = os.path.abspath(os.path.join(HERE, '..'))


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
            pg.wait_for_timeout(150)
            pg.screenshot(path=path, timeout=timeout)
            return True
        except Exception:
            pg.wait_for_timeout(500)
    return False


def skip_trailer(pg):
    if not pg.evaluate("document.getElementById('trailerModal').hidden"):
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(500)


# 브라우저 밖 시뮬레이션 오버레이 — 실제 화면 캡처를 가리지 않도록 pointer-events:none
NOTCH_JS = """(side) => {
  document.querySelectorAll('.__notchSim').forEach(e => e.remove());
  const mk = (css, id) => { const d = document.createElement('div'); d.className='__notchSim'; d.id=id; d.style.cssText = 'position:fixed; z-index:9999; pointer-events:none; ' + css; document.body.appendChild(d); return d; };
  if (side === 'left' || side === 'both') {
    mk('left:6px; top:50%; transform:translateY(-50%); width:40px; height:150px; border-radius:22px; background:#000; box-shadow:0 0 0 2px #1a1a1a, 0 0 18px rgba(0,0,0,.9);', '__notchL');
  }
  if (side === 'right' || side === 'both') {
    mk('right:6px; top:50%; transform:translateY(-50%); width:40px; height:150px; border-radius:22px; background:#000; box-shadow:0 0 0 2px #1a1a1a, 0 0 18px rgba(0,0,0,.9);', '__notchR');
  }
  if (side !== 'none') {
    mk('left:50%; bottom:8px; transform:translateX(-50%); width:140px; height:5px; border-radius:3px; background:rgba(255,255,255,.55);', '__homeBar');
  }
}"""

GEO_JS = """(insets) => {
  const R = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, r:r.right, b:r.bottom, w:r.width, h:r.height}; };
  const vw = innerWidth, vh = innerHeight;
  const leftBand  = {x:0, y:0, r:insets.left, b:vh};
  const rightBand = {x:vw - insets.right, y:0, r:vw, b:vh};
  const bottomBand = {x:0, y:vh - insets.bottom, r:vw, b:vh};
  const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
  const items = {
    brand: R('.cs-brand'), trailer: R('#csTrailerBtn'),
    c1: R('.cs-class:nth-of-type(1)'), c2: R('.cs-class:nth-of-type(2)'), c3: R('.cs-class:nth-of-type(3)'), c4: R('.cs-class:nth-of-type(4)'),
    arch: R('.cs-hero-arch'), plate: R('.cs-hero-plate'),
    panel: R('.cs-panel'), gbtn: R('.cs-gbtn'), name: R('#csNameInput'), start: R('#csStart'),
    rail: R('.cs-rail'), top: R('.cs-top')
  };
  // 배경 바(.cs-top)·빈 레일 컨테이너(.cs-rail)는 노치 아래까지 깔리는 장식/레이아웃 박스이므로 제외하고
  // 실제 내용·터치 요소(브랜드·버튼·아치·패널·입력·시작)만 노치 겹침을 센다.
  const skip = new Set(['top', 'rail']);
  const ov = {};
  for (const [k, r] of Object.entries(items)) {
    if (skip.has(k) || !r) { continue; }
    ov[k] = Math.round(area(r, insets.left ? leftBand : {x:0,y:0,r:0,b:0}) + area(r, insets.right ? rightBand : {x:0,y:0,r:0,b:0}));
  }
  const bottomOv = {};
  for (const [k, r] of Object.entries(items)) {
    if (skip.has(k) || !r) { continue; }
    bottomOv[k] = Math.round(area(r, insets.bottom ? bottomBand : {x:0,y:0,r:0,b:0}));
  }
  const totalNotch = Object.values(ov).reduce((a,b)=>a+b,0);
  const totalBottom = Object.values(bottomOv).reduce((a,b)=>a+b,0);
  // env() 실제 적용값 확인용 프로브
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;visibility:hidden;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px);padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);'; document.body.appendChild(probe);
  const pcs = getComputedStyle(probe);
  const env = {left:parseFloat(pcs.paddingLeft)||0, right:parseFloat(pcs.paddingRight)||0, top:parseFloat(pcs.paddingTop)||0, bottom:parseFloat(pcs.paddingBottom)||0};
  probe.remove();
  const inter = (a,b) => !!(a && b && a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y);
  return {vw, vh, env, ov, bottomOv, totalNotch, totalBottom, items,
    overlap: {railArch: inter(items.rail, items.arch), archPanel: inter(items.arch, items.panel), railPanel: inter(items.rail, items.panel), topArch: inter(items.top, items.arch)},
    gaps: {archTopFromHeader: Math.round(items.arch.y - items.top.b), railLeftFromNotch: Math.round(items.rail.x - insets.left), brandLeftFromNotch: Math.round(items.brand.x - insets.left), panelRightFromEdge: Math.round(vw - items.panel.r), trailerRightFromEdge: Math.round(vw - items.trailer.r)},
    clipped: {startBottom: Math.round(vh - items.start.b), panelBottom: Math.round(vh - items.panel.b), panelRight: Math.round(vw - items.panel.r), topLeft: Math.round(items.brand.x), docScrollW: document.documentElement.scrollWidth, docScrollH: document.documentElement.scrollHeight},
    hero: [Math.round(items.arch.w), Math.round(items.arch.h)]};
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads' if os.path.isdir('/workspace/downloads') else os.path.join(ROOT, 'downloads'))
    ap.add_argument('--shot', default='charselect-safe-area-after.png', help='메인(좌측 64px 노치 844×390) 캡처 파일명')
    ap.add_argument('--extra-shots', action='store_true', help='데스크톱·세로·반대 회전 캡처도 저장')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    checks = []

    def chk(name, cond, detail=''):
        checks.append((name, bool(cond), detail))
        print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + json.dumps(detail, ensure_ascii=False)[:600]) if detail and not cond else ''), flush=True)

    # 정적 확인 — viewport-fit=cover · safe-area 4방향
    idx = open(os.path.join(GUILD, 'index.html'), encoding='utf-8').read()
    css = open(os.path.join(GUILD, 'styles', 'charselect.css'), encoding='utf-8').read()
    chk('정적: index.html viewport 메타에 viewport-fit=cover', 'viewport-fit=cover' in idx)
    chk('정적: charselect.css safe-area-inset 좌·우·상·하 사용', all(f'env(safe-area-inset-{s}' in css for s in ('left', 'right', 'top', 'bottom')))

    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])

        def open_page(ctx, tag):
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errors.append(f'{tag} PAGEERROR ' + str(e)[:300]))
            pg.on('console', lambda m: errors.append(f'{tag} CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
            pg.on('response', lambda r: errors.append(f'{tag} HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
            pg.goto(base + '/', wait_until='load', timeout=90000)
            pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
            pg.wait_for_timeout(1200)
            skip_trailer(pg)
            pg.wait_for_timeout(250)
            return pg

        # ══ 1. 844×390 가로 + 좌 64 / 우 64 / 하 21 인셋 (Dynamic Island) ══
        ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = open_page(ctx, 'L')
        cdp = ctx.new_cdp_session(pg)
        ins = {'top': 0, 'left': 64, 'right': 64, 'bottom': 21}
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins})
        pg.wait_for_timeout(350)
        g = pg.evaluate(GEO_JS, ins)
        chk('844×390+노치: env(safe-area-inset-*) 실제 주입값 = 좌64·우64·하21', g['env']['left'] == 64 and g['env']['right'] == 64 and g['env']['bottom'] == 21 and g['env']['top'] == 0, g['env'])
        chk('844×390+노치: 노치(64px)·홈 인디케이터 영역과 요소 겹침 0px² (직업 4버튼·헤더·아치·패널·시작버튼)', g['totalNotch'] == 0 and g['totalBottom'] == 0, {'notch': {k: v for k, v in g['ov'].items() if v}, 'bottom': {k: v for k, v in g['bottomOv'].items() if v}, 'gaps': g['gaps']})
        chk('844×390+노치: 직업 레일 왼쪽 ≥ 노치+여유(≥8px) · 헤더 DARK SALT 왼쪽 ≥ 노치+여유',
            g['gaps']['railLeftFromNotch'] >= 8 and g['gaps']['brandLeftFromNotch'] >= 8, g['gaps'])
        chk('844×390+노치: 우측 패널·트레일러 버튼 오른쪽 ≥ 우 노치+여유(≥8px)',
            g['gaps']['panelRightFromEdge'] - ins['right'] >= 8 and g['gaps']['trailerRightFromEdge'] - ins['right'] >= 8, g['gaps'])
        chk('844×390+노치: 중앙 아치 상단이 헤더와 겹치지 않고 여백 ≥4px (topArch overlap 없음)', (not g['overlap']['topArch']) and g['gaps']['archTopFromHeader'] >= 4, {'gap': g['gaps']['archTopFromHeader'], 'overlap': g['overlap']})
        chk('844×390+노치: 중앙 아치·캐릭터 크게 유지(높이 ≥315px)', g['hero'][1] >= 315, g['hero'])
        chk('844×390+노치: 레일·아치·패널 상호 겹침 0 · 화면 밖 잘림 0',
            (not any(g['overlap'].values())) and g['clipped']['startBottom'] >= 2 and g['clipped']['panelBottom'] >= 2 and g['clipped']['panelRight'] >= 2 and g['clipped']['docScrollW'] <= 844, g)
        pg.evaluate(NOTCH_JS, 'both')
        pg.wait_for_timeout(150)
        main_shot = os.path.join(args.out, args.shot)
        ok = shot(pg, main_shot)
        chk(f'캡처 저장 — {args.shot} ({os.path.getsize(main_shot) if os.path.exists(main_shot) else 0} bytes)', ok and os.path.getsize(main_shot) > 20000)
        if args.extra_shots:
            shot(pg, os.path.join(args.out, 'charselect-safe-area-landscape-notch.png'))
        ctx.close()

        # ══ 2. 반대쪽 가로 회전 — 좌 0 / 우 64 ══
        ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = open_page(ctx, 'R')
        cdp = ctx.new_cdp_session(pg)
        ins_r = {'top': 0, 'left': 0, 'right': 64, 'bottom': 21}
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_r})
        pg.wait_for_timeout(350)
        gr = pg.evaluate(GEO_JS, ins_r)
        chk('반대 가로 회전(우측 64px 노치): 겹침 0px² · 패널 오른쪽 ≥ 노치+여유(≥8px) · 중앙 아치 여백 유지',
            gr['totalNotch'] == 0 and gr['totalBottom'] == 0 and gr['gaps']['panelRightFromEdge'] - ins_r['right'] >= 8 and (not any(gr['overlap'].values())) and gr['hero'][1] >= 315, {'notch': {k: v for k, v in gr['ov'].items() if v}, 'gaps': gr['gaps'], 'hero': gr['hero']})
        if args.extra_shots:
            pg.evaluate(NOTCH_JS, 'right')
            pg.wait_for_timeout(150)
            shot(pg, os.path.join(args.out, 'charselect-safe-area-landscape-notch-right.png'))
        ctx.close()

        # ══ 3. 데스크톱 1440×900 — 인셋 0 ══
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = open_page(ctx, 'D')
        gd = pg.evaluate(GEO_JS, {'top': 0, 'left': 0, 'right': 0, 'bottom': 0})
        chk('데스크톱 1440×900: 레일·아치·패널 겹침 0 · 잘림 0 · 아치 높이 ≥700px',
            (not any(gd['overlap'].values())) and gd['clipped']['panelRight'] >= 2 and gd['clipped']['startBottom'] >= 2 and gd['hero'][1] >= 700, {'overlap': gd['overlap'], 'hero': gd['hero'], 'clipped': gd['clipped']})
        chk('데스크톱 1440×900: safe-area 인셋 0일 때 헤더·레일 좌우 기본 여백 유지(레일 x≈28px)', abs(gd['items']['rail']['x'] - 28) <= 2, gd['items']['rail'])
        if args.extra_shots:
            shot(pg, os.path.join(args.out, 'charselect-safe-area-desktop.png'))
        ctx.close()

        # ══ 4. 세로 390×844 — 상 47 / 하 34 인셋 ══
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = open_page(ctx, 'P')
        cdp = ctx.new_cdp_session(pg)
        ins_p = {'top': 47, 'left': 0, 'right': 0, 'bottom': 34}
        cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins_p})
        pg.wait_for_timeout(350)
        gp = pg.evaluate(GEO_JS, ins_p)
        chk('세로 390×844(상47·하34): 헤더·레일·아치·패널 겹침 0 · 하단 잘림 0 · 아치 표시 높이 ≥200px',
            (not any(gp['overlap'].values())) and gp['gaps']['archTopFromHeader'] >= 0 and gp['clipped']['panelBottom'] >= 0 and gp['clipped']['panelRight'] >= 0 and gp['hero'][1] >= 200 and gp['clipped']['docScrollW'] <= 390, {'overlap': gp['overlap'], 'gaps': gp['gaps'], 'hero': gp['hero'], 'clipped': gp['clipped']})
        if args.extra_shots:
            shot(pg, os.path.join(args.out, 'charselect-safe-area-portrait.png'))
        ctx.close()

        print('ERRORS:', json.dumps(errors[:12], ensure_ascii=False))
        chk('콘솔 에러·페이지 에러·HTTP 404 0건', len(errors) == 0, errors[:5])
        b.close()
    failed = [c for c in checks if not c[1]]
    print(f'TOTAL {len(checks) - len(failed)}/{len(checks)} PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
