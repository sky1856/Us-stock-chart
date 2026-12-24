#!/usr/bin/env python3
"""《다크 솔트》 첫 화면 v2 — 4직업·성별 토글·고해상도 일러스트 실화면 QA.

헤드리스 Chromium(SwiftShader WebGL)으로 실제 첫 화면을 띄워 검증한다:
  트레일러(Skip/다시보기) → 직업 4종 버튼 · 성별 토글 ♂/♀ → 중앙 대형 일러스트(hero-*-v3-sunset.webp, 720×1280+)
  → 8종(4직업×2성별) 교차 페이드 교체 → 이름 입력 → [모험 시작] → 거점 마을
  → 저장 상태 [이어하기]/[새 캐릭터] 분기 → 모션(호흡·림라이트) · prefers-reduced-motion
  → 데스크톱 1440×900 · 모바일 가로 844×390(터치 탭 bindTap · 겹침/잘림 0) 캡처 · 콘솔/페이지/HTTP 에러 0.

사용: python3 qa/live_charselect_v2.py [--out /workspace/downloads]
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
        print(('[%5.1fs] ' % (time.time() - t_start)) + ('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)[:300]) if detail and not cond else ''), flush=True)

    with sync_playwright() as p:
        def launch():
            return p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        b = launch()
        errors = []

        # ══ DESKTOP 1440×900 ══
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pg.goto(base + '/', wait_until='load', timeout=90000)
        pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pg.wait_for_timeout(1400)
        tr = pg.evaluate("({hidden: document.getElementById('trailerModal').hidden, src: document.getElementById('trailerVideo').currentSrc, skip: document.getElementById('trailerSkip').textContent})")
        chk('desktop: 첫 진입 36초 트레일러 모달 자동 표시 + Skip + 다시보기 버튼', (not tr['hidden']) and 'dark-salt-trailer-complete.mp4' in tr['src'] and 'Skip' in tr['skip'] and pg.evaluate("!!document.getElementById('csTrailerBtn')"), tr)
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(600)
        chk('desktop: Skip → 트레일러 닫힘', pg.evaluate("document.getElementById('trailerModal').hidden"))
        pg.evaluate("document.getElementById('csTrailerBtn').click()")
        pg.wait_for_timeout(350)
        chk('desktop: 트레일러 다시보기 → 모달 재표시', not pg.evaluate("document.getElementById('trailerModal').hidden"))
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(500)

        # 2단계 개편 이후: 진입은 1단계 단체 화면 → 전사 히트박스 클릭으로 2단계 상세(이 스크립트의 기존 v2 검증 대상) 진입
        g0 = pg.evaluate("({stage: document.getElementById('charSelect').getAttribute('data-stage'), hots: document.querySelectorAll('#charSelect .cs-g-hot').length, groupVis: getComputedStyle(document.getElementById('csGroup')).visibility})")
        chk('desktop: 진입은 1단계 4직업 단체 화면(히트박스 4 · data-stage=group · 단체 화면 표시)', g0['stage'] == 'group' and g0['hots'] == 4 and g0['groupVis'] == 'visible', g0)
        pg.evaluate("document.querySelector('#charSelect .cs-g-hot[data-class=warrior]').click()")
        pg.wait_for_function("(() => { const s = document.getElementById('csSelect'), g = document.getElementById('csGroup'); const cs = getComputedStyle(s), cg = getComputedStyle(g); return document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && cs.visibility === 'visible' && parseFloat(cs.opacity) > 0.99 && cg.visibility === 'hidden' && parseFloat(cg.opacity) < 0.01; })()", timeout=9000, polling=80)
        pg.wait_for_timeout(200)

        cs = pg.evaluate("""(() => { const on=document.querySelector('#charSelect .cs-hero-img.is-on'); return {
          classes: [...document.querySelectorAll('.cs-class')].map(b=>b.dataset.class), gbtns: [...document.querySelectorAll('.cs-gbtn')].map(b=>b.dataset.gender),
          heroNat: on ? [on.naturalWidth, on.naturalHeight] : null, heroSrc: on ? on.currentSrc : '',
          heroBox: (()=>{const r=document.querySelector('.cs-hero-arch').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)];})(),
          spritesLeft: document.querySelectorAll('.cs-sprite').length,
          rootHidden: document.getElementById('charSelect').hidden, branchHidden: document.getElementById('csBranch').hidden, selectHidden: document.getElementById('csSelect').hidden,
          cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender }; })()""")
        chk('desktop: 첫 화면 v2 — 직업 4종 버튼(전사·마법사·암살자·궁수) + 성별 토글 2종 + 기존 8종 나열(.cs-sprite) 제거',
            cs['classes'] == ['warrior', 'mage', 'rogue', 'ranger'] and cs['gbtns'] == ['M', 'F'] and cs['spritesLeft'] == 0 and (not cs['rootHidden']) and cs['branchHidden'] and (not cs['selectHidden']), cs)
        chk('desktop: 중앙 대형 고해상도 v2 일러스트(hero-warrior-m-v3-sunset.webp · 720×1280 · 표시 높이 ≥ 700px)',
            'hero-warrior-m-v3-sunset.webp' in cs['heroSrc'] and cs['heroNat'] and cs['heroNat'][0] >= 720 and cs['heroNat'][1] >= 1152 and cs['heroBox'][1] >= 700, cs)
        sh_desktop = shot(pg, os.path.join(args.out, 'charselect-v2-desktop.png'))
        chk('desktop: 캡처 저장 — charselect-v2-desktop.png', sh_desktop and os.path.getsize(os.path.join(args.out, 'charselect-v2-desktop.png')) > 20000)

        # 8종(4직업 × 2성별) 교체 — 클래스 버튼 → 성별 토글 순서로 실제 클릭
        seen = {}
        for c in ['mage', 'rogue', 'ranger', 'warrior']:
            pg.evaluate(f"document.querySelector('.cs-class[data-class={c}]').click()")
            pg.wait_for_timeout(150)
            for g in ['F', 'M']:
                pg.evaluate(f"document.querySelector('.cs-gbtn[data-gender={g}]').click()")
                exp_file = f'hero-{c}-{g.lower()}-v3-sunset.webp'
                try:
                    pg.wait_for_function(f"(() => {{ const on=document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('{exp_file}') && on.naturalWidth > 0; }})()", timeout=6000)
                except Exception:
                    pass
                pg.wait_for_timeout(650)  # 교차 페이드(opacity .5s) 완료 대기
                cur = pg.evaluate("(() => { const on=[...document.querySelectorAll('#charSelect .cs-hero-img.is-on')]; const cb=document.querySelector('.cs-class.is-on'); const gb=document.querySelector('.cs-gbtn.is-on'); return {cls:window.__SW.state.rpg.heroClass, g:window.__SW.state.rpg.heroGender, src: on[0]? on[0].currentSrc.split('/').pop() : null, n: on.length, nat: on[0] ? [on[0].naturalWidth, on[0].naturalHeight] : [0,0], onClass: cb ? cb.dataset.class : null, onGender: gb ? gb.dataset.gender : null, name: document.getElementById('csHeroName').textContent, badge: document.getElementById('csHeroBadge').textContent, gtag: document.getElementById('csHeroGenderTag').textContent}; })()")
                ok = cur['cls'] == c and cur['g'] == g and cur['n'] == 1 and cur['src'] == f'hero-{c}-{g.lower()}-v3-sunset.webp' and cur['nat'][0] >= 700 and cur['onClass'] == c and cur['onGender'] == g and cur['gtag'].endswith('여성' if g == 'F' else '남성')
                seen[f'{c}-{g}'] = ok
                if not ok:
                    seen[f'{c}-{g}'] = {'cls': cur['cls'], 'g': cur['g'], 'src': cur['src'], 'n': cur['n'], 'nat': cur['nat'], 'onClass': cur['onClass'], 'onGender': cur['onGender'], 'gtag': cur['gtag'], 'name': cur['name']}
        chk('desktop: 8종 교차 페이드 교체 — 4직업×남/여 모두 hero-{cls}-{m|f}-v3-sunset.webp 표시 + 버튼 강조·배지·성별 태그 동기화', all(v is True for v in seen.values()), seen)

        # 이름 입력 + 모션
        pg.evaluate("() => { const i=document.getElementById('csNameInput'); i.value='린'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        pg.wait_for_timeout(150)
        chk('desktop: 이름 입력 반영', pg.evaluate("window.__SW.state.rpg.heroName") == '린')
        mo = pg.evaluate("({breath: getComputedStyle(document.querySelector('.cs-hero-breath')).animationName, breathDur: getComputedStyle(document.querySelector('.cs-hero-breath')).animationDuration, rim: getComputedStyle(document.querySelector('.cs-hero-rim')).animationName, fx: !!document.getElementById('csCanvasFx'), fxOn: (()=>{const c=document.getElementById('csCanvasFx'); return c.width>0 && c.height>0;})()})")
        chk('desktop: 2.5D 모션 — 호흡(≈5초 주기) + 화로 림라이트 깜빡임 + 앞층 불씨 캔버스', mo['breath'] == 'cs-breathe' and mo['rim'] == 'cs-rim' and mo['breathDur'].startswith('5.2') and mo['fx'] and mo['fxOn'], mo)

        # 마법사·여성 캡처(선택 상태 확인용)
        pg.evaluate("document.querySelector('.cs-class[data-class=mage]').click()")
        pg.wait_for_timeout(150)
        pg.evaluate("document.querySelector('.cs-gbtn[data-gender=F]').click()")
        pg.wait_for_timeout(850)
        sh_mage = shot(pg, os.path.join(args.out, 'charselect-v2-desktop-mage-f.png'))
        chk('desktop: 마법사·여성 선택 상태 캡처 저장 — charselect-v2-desktop-mage-f.png', sh_mage and os.path.getsize(os.path.join(args.out, 'charselect-v2-desktop-mage-f.png')) > 20000)

        # prefers-reduced-motion — 같은 페이지에 미디어 에뮬레이션으로 확인
        pg.emulate_media(reduced_motion='reduce')
        pg.wait_for_timeout(120)
        rm = pg.evaluate("({breath: getComputedStyle(document.querySelector('.cs-hero-breath')).animationName, rim: getComputedStyle(document.querySelector('.cs-hero-rim')).animationName, trans: getComputedStyle(document.querySelector('.cs-hero-img')).transitionDuration})")
        chk('prefers-reduced-motion: 호흡·림라이트 애니메이션 정지 · 전환 제거', rm['breath'] == 'none' and rm['rim'] == 'none' and float(rm['trans'].rstrip('s')) <= 0.001, rm)
        pg.emulate_media(reduced_motion='no-preference')

        ctx.close()

        # ══ 모바일 가로 844×390 (터치) ══
        ctx2 = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pm = ctx2.new_page()
        pm.on('pageerror', lambda e: errors.append('M PAGEERROR ' + str(e)[:300]))
        pm.on('console', lambda m: errors.append('M CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pm.on('response', lambda r: errors.append(f'M HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pm.goto(base + '/', wait_until='load', timeout=90000)
        pm.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pm.wait_for_timeout(1200)
        skip_trailer(pm)
        pm.wait_for_timeout(200)
        # 1단계 단체 화면 → 전사 히트박스 터치 탭으로 2단계 상세 진입
        hb0 = pm.evaluate("(() => { const r=document.querySelector('.cs-g-hot[data-class=warrior]').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height*0.45}; })()")
        pm.touchscreen.tap(hb0['x'], hb0['y'])
        pm.wait_for_function("(() => { const s = document.getElementById('csSelect'), g = document.getElementById('csGroup'); const cs = getComputedStyle(s), cg = getComputedStyle(g); return document.getElementById('charSelect').getAttribute('data-stage') === 'detail' && cs.visibility === 'visible' && parseFloat(cs.opacity) > 0.99 && cg.visibility === 'hidden' && parseFloat(cg.opacity) < 0.01; })()", timeout=9000, polling=80)
        pm.wait_for_timeout(300)
        sh_mobile = shot(pm, os.path.join(args.out, 'charselect-v2-mobile.png'))
        chk('mobile: 캡처 저장 — charselect-v2-mobile.png', sh_mobile and os.path.getsize(os.path.join(args.out, 'charselect-v2-mobile.png')) > 20000)
        # 터치 탭(bindTap: touchend 디바운스) — 궁수 · 여성
        box = pm.evaluate("(() => { const r=document.querySelector('.cs-class[data-class=ranger]').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; })()")
        pm.touchscreen.tap(box['x'], box['y'])
        pm.wait_for_timeout(300)
        box = pm.evaluate("(() => { const r=document.querySelector('.cs-gbtn[data-gender=F]').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; })()")
        pm.touchscreen.tap(box['x'], box['y'])
        try:
            pm.wait_for_function("(() => { const on=document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-ranger-f-v3-sunset.webp') && on.naturalWidth > 0; })()", timeout=6000)
        except Exception:
            pass
        pm.wait_for_timeout(650)
        tp = pm.evaluate("({cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, src: (document.querySelector('#charSelect .cs-hero-img.is-on') || {}).currentSrc})")
        chk('mobile: 터치 탭(bindTap touchend 디바운스) — 궁수·여성 선택 + hero-ranger-f-v3-sunset.webp 교체', tp['cls'] == 'ranger' and tp['g'] == 'F' and 'hero-ranger-f-v3-sunset.webp' in (tp['src'] or ''), tp)
        geo = pm.evaluate("""(() => { const R=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,r:r.right,b:r.bottom,w:r.width,h:r.height};};
          const vw=innerWidth, vh=innerHeight; const rail=R('.cs-rail'), arch=R('.cs-hero-arch'), panel=R('.cs-panel'), top=R('.cs-top'), start=R('#csStart'), c1=R('.cs-class'), c4=R('.cs-class:last-of-type');
          const inter=(a,b)=> a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y;
          return {vw, vh, arch, overlap: {railArch: inter(rail,arch), archPanel: inter(arch,panel), railPanel: inter(rail,panel)}, clipped: {startBottom: Math.round(vh-start.b), panelBottom: Math.round(vh-panel.b), panelRight: Math.round(vw-panel.r), firstClassTop: Math.round(c1.y - top.b)}, hero: [Math.round(arch.w), Math.round(arch.h)]}; })()""")
        chk('mobile 844×390: 직업 레일·중앙 일러스트·우측 패널 겹침 0 · 화면 밖 잘림 0 · 일러스트 198×352 대형', (not any(geo['overlap'].values())) and geo['clipped']['startBottom'] >= 2 and geo['clipped']['panelBottom'] >= 2 and geo['clipped']['panelRight'] >= 2 and geo['clipped']['firstClassTop'] >= 0 and geo['hero'][1] >= 330, geo)
        shot(pm, os.path.join(args.out, 'charselect-v2-mobile-ranger-f.png'))
        # 667×375(iPhone SE 가로)에서도 겹침·잘림 없음
        pm.set_viewport_size({'width': 667, 'height': 375})
        pm.wait_for_timeout(400)
        geo2 = pm.evaluate("""(() => { const R=s=>{const e=document.querySelector(s); const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,r:r.right,b:r.bottom};};
          const vw=innerWidth, vh=innerHeight; const rail=R('.cs-rail'), arch=R('.cs-hero-arch'), panel=R('.cs-panel'), start=R('#csStart');
          const inter=(a,b)=> a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y;
          return {overlap: {railArch: inter(rail,arch), archPanel: inter(arch,panel)}, clipped: {startBottom: Math.round(vh-start.b), panelBottom: Math.round(vh-panel.b), panelRight: Math.round(vw-panel.r)}}; })()""")
        chk('mobile 667×375: 겹침 0 · 잘림 0', (not any(geo2['overlap'].values())) and geo2['clipped']['startBottom'] >= 2 and geo2['clipped']['panelBottom'] >= 2 and geo2['clipped']['panelRight'] >= 2, geo2)
        # [모험 시작] → 거점 마을 (가벼운 모바일 뷰포트에서 확인)
        pm.set_viewport_size({'width': 844, 'height': 390})
        pm.wait_for_timeout(250)
        box = pm.evaluate("(() => { const i=document.getElementById('csNameInput'); i.value='아셀'; i.dispatchEvent(new Event('input',{bubbles:true})); const r=document.getElementById('csStart').getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2}; })()")
        pm.touchscreen.tap(box['x'], box['y'])
        try:
            pm.wait_for_function("window.__SW.state.phase === 'DUNGEON'", timeout=30000, polling=200)
            pm.wait_for_timeout(1200)
        except Exception:
            pass
        st = pm.evaluate("({phase: window.__SW.state.phase, csHidden: document.getElementById('charSelect').hidden, floor: window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor, name: window.__SW.state.rpg.heroName, cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender})")
        chk('mobile: [모험 시작](터치 탭) → 거점 마을(floor 0) · 선택한 궁수·여성·아셀 유지', st['phase'] == 'DUNGEON' and st['csHidden'] and st['floor'] == 0 and st['name'] == '아셀' and st['cls'] == 'ranger' and st['g'] == 'F', st)
        saved = pm.evaluate("localStorage.getItem('sw:save:v1')")
        chk('mobile: 세이브 저장됨(sw:save:v1)', bool(saved) and len(saved) > 500, len(saved or ''))
        ctx2.close()

        # ══ 저장 상태 분기([이어하기]/[새 캐릭터]) — 세이브를 심은 새 컨텍스트 ══
        # (같은 브라우저에 WebGL 컨텍스트가 누적되면 SwiftShader 셰이더 검증이 무너질 수 있어 브라우저를 새로 띄운다)
        b.close()
        b = launch()
        st_state = {'cookies': [], 'origins': [{'origin': f'http://127.0.0.1:{port}', 'localStorage': [
            {'name': 'sw:save:v1', 'value': saved or ''}, {'name': 'ds:trailerSeen:v1', 'value': '1'}]}]}
        ctxb = b.new_context(viewport={'width': 1024, 'height': 640}, storage_state=st_state)
        pb = ctxb.new_page()
        pb.on('pageerror', lambda e: errors.append('B PAGEERROR ' + str(e)[:300]))
        pb.on('console', lambda m: errors.append('B CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pb.goto(base + '/', wait_until='load', timeout=90000)
        pb.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pb.wait_for_timeout(1000)
        br = pb.evaluate("({branchHidden: document.getElementById('csBranch').hidden, selectHidden: document.getElementById('csSelect').hidden, cont: !document.getElementById('csContinue').hidden, newc: !document.getElementById('csNew').hidden, saved: !!(window.__SW.state.flags && window.__SW.state.flags.savedExists)})")
        chk('저장 상태: 세이브 있음 → [이어하기]/[새 캐릭터] 분기 화면', (not br['branchHidden']) and br['selectHidden'] and br['cont'] and br['newc'] and br['saved'], br)
        if not br['branchHidden']:
            shot(pb, os.path.join(args.out, 'charselect-v2-branch.png'))
            pb.evaluate("document.getElementById('csNew').click()")
            pb.wait_for_timeout(500)
            nb = pb.evaluate("({branchHidden: document.getElementById('csBranch').hidden, selectHidden: document.getElementById('csSelect').hidden, cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender, name: window.__SW.state.rpg.heroName})")
            chk('저장 상태: [새 캐릭터] → 새 모험자 선택 화면(전사·남성·아셀 기본값)', nb['branchHidden'] and (not nb['selectHidden']) and nb['cls'] == 'warrior' and nb['g'] == 'M' and nb['name'] == '아셀', nb)
        ctxb.close()
        # [이어하기] — 저장된 모험(궁수·여성·아셀)을 원래 세이브로 새로 부팅해 확인
        ctxc = b.new_context(viewport={'width': 1024, 'height': 640}, storage_state=st_state)
        pc = ctxc.new_page()
        pc.on('pageerror', lambda e: errors.append('C PAGEERROR ' + str(e)[:300]))
        pc.on('console', lambda m: errors.append('C CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pc.goto(base + '/', wait_until='load', timeout=90000)
        pc.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pc.wait_for_timeout(900)
        pc.evaluate("document.getElementById('csContinue').click()")
        try:
            pc.wait_for_function("window.__SW.state.phase === 'DUNGEON'", timeout=30000, polling=200)
            pc.wait_for_timeout(1200)
        except Exception:
            pass
        ctr = pc.evaluate("({phase: window.__SW.state.phase, csHidden: document.getElementById('charSelect').hidden, name: window.__SW.state.rpg.heroName, cls: window.__SW.state.rpg.heroClass, g: window.__SW.state.rpg.heroGender})")
        chk('저장 상태: [이어하기] → 저장된 모험(궁수·여성·아셀)으로 복귀', ctr['phase'] == 'DUNGEON' and ctr['csHidden'] and ctr['name'] == '아셀' and ctr['cls'] == 'ranger' and ctr['g'] == 'F', ctr)
        ctxc.close()

        print('ERRORS:', json.dumps(errors[:12], ensure_ascii=False))
        chk('콘솔 에러·페이지 에러·HTTP 404 0건', len(errors) == 0, errors[:5])
        b.close()
    failed = [c for c in checks if not c[1]]
    print(f'TOTAL {len(checks) - len(failed)}/{len(checks)} PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
