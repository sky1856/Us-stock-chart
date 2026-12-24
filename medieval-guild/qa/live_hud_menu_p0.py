#!/usr/bin/env python3
"""상단 메뉴 P0 핫픽스 실화면 회귀 검증 — 데스크톱·모바일 가로/세로.

검증 항목
 A. [모험] 드로어 정상 오픈(본문·탭·✕ 존재, JS 예외 0) + ✕ 닫힘
 B. [≡ 설정] 시트 최상위 표시(elementFromPoint) + 카드 뷰포트 내 + ✕ 클릭 닫힘
 C. 토스트 가시성(#toast.on, opacity 1, #app 레이어 z70 > #dungeon z60)
 D. 액트 지도: 핀 44x44 히트박스·elementFromPoint=핀·핀 클릭 반응, 바깥(백드롭) 클릭 닫힘, Esc 닫힘
 E. 드로어: 바깥(캔버스) 클릭 닫힘, Esc 닫힘
 F. 마을 시설 라벨·[상호작용] 탭 → 연 창이 같은 탭에서 바로 닫히지 않고 열린 채 유지(회귀)
 G. 설정 시트 + 장비창/모달 동시 오픈 → Esc 1회에 1개씩만 닫힘(설정 → 모달 → 드로어 순, 회귀)

사용: python3 qa/live_hud_menu_p0.py [desktop|mobile_land|mobile_port ...]
  (스크린샷은 저장하지 않는다 — 비용·시간 절약)
"""
import functools
import http.server
import json
import math
import os
import socketserver
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class ResilientServer(socketserver.ThreadingTCPServer):
    def process_request(self, request, client_address):
        try:
            super().process_request(request, client_address)
        except RuntimeError:
            pass


def serve():
    srv = ResilientServer(('127.0.0.1', 0), functools.partial(Q, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){document.getElementById('dgCutSkip').click();return 'cut';}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(300)


def boot(pg, base):
    pg.goto(base + '/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(900)
    if pg.is_visible('#trailerSkip'):
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(400)
    if pg.evaluate("window.__SW.state.flags && window.__SW.state.flags.savedExists"):
        pg.evaluate("document.getElementById('csContinue').click()")
        pg.wait_for_timeout(1400)
    else:
        pg.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
        pg.wait_for_timeout(200)
        pg.evaluate("() => { const i=document.getElementById('csNameInput'); i.value='아셀'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        pg.evaluate("document.getElementById('csStart').click()")
        pg.wait_for_timeout(2400)
    for _ in range(3):
        skip_overlays(pg)
        pg.wait_for_timeout(350)
    # 세로 회전 안내가 떠 있으면 '세로로 계속 보기'
    pg.evaluate("(() => { const b=document.querySelector('[data-dg-rotate-keep]'); const r=document.getElementById('dgRotate'); if (r && !r.hidden && b) b.click(); })()")
    pg.wait_for_timeout(200)
    # 튜토리얼 배너 내리기(본 검증과 무관)
    pg.evaluate("(() => { const ts=document.querySelector('.dg-tut-skip'); if (ts && ts.offsetParent !== null) ts.click(); })()")
    pg.wait_for_timeout(300)
    # 마을(거점) 상태 보장
    pg.evaluate("(() => { const S=window.__SW; if (S.state.phase !== 'DUNGEON') S.dispatch({type:'DUNGEON_TO_VILLAGE'}); })()")
    pg.wait_for_timeout(600)
    skip_overlays(pg)


def rect_of(pg, sel):
    return pg.evaluate("""(sel) => { const el=document.querySelector(sel); if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,cx:r.x+r.width/2,cy:r.y+r.height/2}; }""", sel)


def tap(pg, sel, mobile):
    r = rect_of(pg, sel)
    if not r or r['w'] <= 0 or r['h'] <= 0:
        return False
    if mobile:
        pg.touchscreen.tap(r['cx'], r['cy'])
    else:
        pg.mouse.click(r['cx'], r['cy'])
    return True


def viewport_state(pg):
    return pg.evaluate("""() => {
      const d = document.getElementById('dgDrawer');
      const m = document.getElementById('dgModal');
      const sh = document.getElementById('sheet');
      const t = document.getElementById('toast');
      const app = document.getElementById('app');
      const dg = document.getElementById('dungeon');
      const rr = (el) => { if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom,r:r.right}; };
      return {
        vw: innerWidth, vh: innerHeight,
        drawer: {hidden: d.hidden, tab: d.dataset.tab||null, children: d.children.length, text: (d.innerText||'').slice(0,160), rect: rr(d)},
        modal: {hidden: m.hidden, cls: (m.firstElementChild && m.firstElementChild.className)||'', rect: rr(m)},
        sheet: {hidden: sh.hidden, text: (sh.innerText||'').slice(0,60), cardRect: rr(sh.querySelector('.sw-sheet-card')), z: getComputedStyle(sh).zIndex, pe: getComputedStyle(sh).pointerEvents},
        toast: {on: t.classList.contains('on'), opacity: getComputedStyle(t).opacity, text: t.textContent, rect: rr(t), z: getComputedStyle(t).zIndex},
        appZ: getComputedStyle(app).zIndex, appPE: getComputedStyle(app).pointerEvents,
        dgZ: getComputedStyle(dg).zIndex,
      };
    }""")


def el_at(pg, x, y, sel):
    return pg.evaluate("""([x,y,sel]) => { const el=document.elementFromPoint(x,y); if(!el) return {hit:null, inside:false, desc:''};
      const t = document.querySelector(sel);
      return {hit: el.tagName + '.' + (el.className||'').toString().slice(0,40), inside: !!(t && (t===el || t.contains(el))), desc: (el.outerHTML||'').slice(0,120)}; }""", [x, y, sel])


def run_view(p, base, name, vw, vh, mobile):
    import time as _t
    _t0 = _t.time()
    def log(msg):
        print(f'[{name} {round(_t.time()-_t0,1)}s] {msg}', flush=True)
    out = {'view': name, 'vw': vw, 'vh': vh, 'checks': {}, 'errors': []}
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-extensions'])
    ctx = b.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile,
                        user_agent=('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' if mobile else None))
    # 소프트웨어 WebGL 렌더 부하 제거 — UI/레이아웃/hit-test 검증에는 영향 없음(드로우 콜만 no-op)
    ctx.add_init_script("""(() => { for (const P of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) { if (!P) continue; for (const m of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) { if (typeof P.prototype[m] === 'function') { try { P.prototype[m] = function(){}; } catch(e){} } } } })();""")
    pg = ctx.new_page()
    pg.set_default_timeout(15000)
    pg.set_default_navigation_timeout(60000)
    pg.route('**/*.{mp4,mp3,webm,ogg,glb,gltf}', lambda r: r.abort())
    _PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')
    pg.route('**/*.{png,jpg,jpeg,webp,gif}', lambda r: r.fulfill(status=200, content_type='image/png', body=_PNG))
    pg.on('pageerror', lambda e: out['errors'].append('PAGEERROR ' + str(e)[:240]))
    pg.on('console', lambda m: out['errors'].append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    log('boot start')
    boot(pg, base)
    log('boot done')
    out['boot'] = viewport_state(pg)

    # ── A. 모험 드로어 ──
    a = {}
    ok = tap(pg, '.dg-topbar [data-dg=adventure]', mobile)
    pg.wait_for_timeout(350)
    a['tapped'] = ok
    a['errs_after_open'] = len(out['errors'])
    st = viewport_state(pg)
    a['drawer'] = st['drawer']
    a['hasHeader'] = pg.evaluate("!!document.querySelector('#dgDrawer .dg-dr-head')")
    a['hasTabs'] = pg.evaluate("document.querySelectorAll('#dgDrawer .dg-dr-tabs button').length")
    a['hasClose'] = pg.evaluate("!!document.querySelector('#dgDrawer .dg-dr-close')")
    a['bodyText'] = pg.evaluate("(document.querySelector('#dgDrawer .dg-dr-body')?.innerText||'').slice(0,300)")
    a['hasParagon'] = pg.evaluate("(document.querySelector('#dgDrawer .dg-dr-body')?.innerText||'').includes('정복자 Lv.')")
    a['fallbackShown'] = pg.evaluate("(document.querySelector('#dgDrawer .dg-dr-body')?.innerText||'').includes('오류가 발생')")
    a['closeHit'] = None
    cr = rect_of(pg, '#dgDrawer .dg-dr-close')
    if cr:
        a['closeHit'] = el_at(pg, cr['cx'], cr['cy'], '#dgDrawer .dg-dr-close')
        if mobile:
            pg.touchscreen.tap(cr['cx'], cr['cy'])
        else:
            pg.mouse.click(cr['cx'], cr['cy'])
        pg.wait_for_timeout(250)
    a['closedByX'] = pg.evaluate("document.getElementById('dgDrawer').hidden")
    out['checks']['A_adventure'] = a
    log('A done')

    # ── E. 드로어 바깥 클릭 / Esc ──
    e = {}
    tap(pg, '.dg-topbar [data-dg=inventory]', mobile)
    pg.wait_for_timeout(250)
    e['open1'] = not pg.evaluate("document.getElementById('dgDrawer').hidden")
    # 드로어 바깥 영역 탭(모바일 가로는 드로어가 거의 전체 화면이라 좌측 4px 여백 사용)
    pt = pg.evaluate("""(() => { const dr=document.getElementById('dgDrawer').getBoundingClientRect(); const w=innerWidth, h=innerHeight;
      if (dr.left >= 1) return {x: Math.max(1, dr.left/2), y: h*0.55};
      if (dr.bottom < h-1) return {x: w*0.5, y: (dr.bottom+h)/2};
      return {x: 1, y: h*0.55}; })()""")
    if mobile:
        pg.touchscreen.tap(pt['x'], pt['y'])
    else:
        pg.mouse.click(pt['x'], pt['y'])
    pg.wait_for_timeout(250)
    e['closedByOutside'] = pg.evaluate("document.getElementById('dgDrawer').hidden")
    tap(pg, '.dg-topbar [data-dg=inventory]', mobile)
    pg.wait_for_timeout(250)
    e['open2'] = not pg.evaluate("document.getElementById('dgDrawer').hidden")
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(250)
    e['closedByEsc'] = pg.evaluate("document.getElementById('dgDrawer').hidden")
    out['checks']['E_drawer_close'] = e
    log('E done')

    # ── F. 마을 시설 라벨·[상호작용] 탭 → 연 창 유지 (회귀) ──
    f = {}
    # 온보딩 자동 성문 통과로 야외 필드에 있으면 거점 마을(floor 0)로 복귀시킨다.
    f['beforeFloor'] = pg.evaluate("(() => { const S=window.__SW; const r=S.state.rpg && S.state.rpg.dungeon ? S.state.rpg.dungeon.activeRun : null; return r ? r.floor : null; })()")
    if f['beforeFloor'] != 0:
        pg.evaluate("window.__SW.dispatch({type:'DUNGEON_TO_VILLAGE'})")
        pg.wait_for_timeout(800)
    skip_overlays(pg)
    pg.wait_for_timeout(300)
    # 온보딩 자동 길찾기(초코 여신·성문으로 끌고 감)를 멈춘다 — 초보 장비를 장착하면 남은 안내가 끝나고,
    # 남아 있는 navTarget도 비운다(그래야 아래 근접 [상호작용] 탭이 걷기로 풀리지 않는다).
    pg.evaluate("""(() => { const S=window.__SW; const dg=S.state.rpg && S.state.rpg.dungeon; if (dg) { for (const it of (dg.inventory||[])) { if (it && it.novice && !Object.values(dg.equipped||{}).includes(it.uid)) { try { S.dispatch({type:'DUNGEON_EQUIP', uid: it.uid}); } catch(e) {} } } } const d=S.dungeon; if (d && d.clearNavTarget) d.clearNavTarget(); return true; })()""")
    pg.wait_for_timeout(350)
    f['villageCheck'] = pg.evaluate("(() => { const S=window.__SW; const r=S.state.rpg && S.state.rpg.dungeon ? S.state.rpg.dungeon.activeRun : null; return {phase:S.state.phase, floor:r?r.floor:null, labels:document.querySelectorAll('#dgVLabels .dg-vlabel').length, modalHidden:document.getElementById('dgModal').hidden, nav: S.dungeon.navState ? S.dungeon.navState() : null}; })()")
    # 시설 앞으로 이동시켜 카메라를 정착시킨 뒤, 그 시설 라벨이 실제로 눌리는지(hit) 확인하고 고른다.
    FAC_ANCHORS = [('forge', -10.8, -5.9), ('board', -13.2, 11.2), ('arena', 7.5, -16.5), ('stash', 16.0, -16.8), ('cube', 19.0, 10.2), ('appraise', -17.2, 13.0)]
    DRAWER_TAB = {'forge': 'equip', 'board': 'guild', 'arena': 'adventure', 'stash': 'adventure', 'cube': 'adventure', 'appraise': 'adventure'}
    target = None
    f['labelTry'] = []
    for fid, fx, fz in FAC_ANCHORS:
        d0 = math.hypot(fx, fz)
        k = max(0.0, 1 - 2.4 / d0) if d0 > 0 else 0.5
        px, pz = fx * k, fz * k
        pg.evaluate("([x,z]) => { const d=window.__SW.dungeon; d.clearNavTarget && d.clearNavTarget(); d.setPlayerPos(x, z); d.simulate(0.05); }", [px, pz])
        pg.wait_for_timeout(900)
        info = pg.evaluate("""(id) => { const el=document.querySelector('#dgVLabels .dg-vlabel[data-village="'+id+'"]'); if(!el) return null; const r=el.getBoundingClientRect(); const cx=r.x+r.width/2, cy=r.y+r.height/2; const top=document.elementFromPoint(cx, cy);
            return {id, w:Math.round(r.width), h:Math.round(r.height), cx, cy, inVP: r.width>0&&r.height>0&&cx>=0&&cy>=0&&cx<=innerWidth&&cy<=innerHeight, hit: !!(top && (top===el || el.contains(top))), hitDesc: top ? (top.tagName+'.'+(top.className||'').toString().slice(0,30)) : null, near: window.__SW.dungeon.villageNear()}; }""", fid)
        f['labelTry'].append(info)
        if info and info['hit'] and info['inVP']:
            target = info
            break
    f['targetId'] = target['id'] if target else None
    if target:
        if mobile:
            pg.touchscreen.tap(target['cx'], target['cy'])
        else:
            pg.mouse.click(target['cx'], target['cy'])
        pg.wait_for_timeout(400)
        f['afterLabelTap'] = pg.evaluate("() => { const d=document.getElementById('dgDrawer'); return {hidden:d.hidden, tab:d.dataset.tab||null, hasHead:!!d.querySelector('.dg-dr-head')}; }")
        f['labelKeptOpen'] = bool(not f['afterLabelTap']['hidden'] and f['afterLabelTap']['tab'] == DRAWER_TAB[target['id']] and f['afterLabelTap']['hasHead'])
        # ✕로 정리
        cr = rect_of(pg, '#dgDrawer .dg-dr-close')
        if cr:
            if mobile:
                pg.touchscreen.tap(cr['cx'], cr['cy'])
            else:
                pg.mouse.click(cr['cx'], cr['cy'])
            pg.wait_for_timeout(250)
        f['closedAfterX'] = pg.evaluate("document.getElementById('dgDrawer').hidden")
    # 드로어가 이미 열린 상태에서 시설 라벨을 탭해도 전환된 창이 유지된다
    # (모바일은 드로어가 88vw로 넓어 라벨이 가려질 수 있으니 가려지지 않은 라벨만 시도)
    if target:
        tap(pg, '.dg-topbar [data-dg=inventory]', mobile)
        pg.wait_for_timeout(300)
        open_before = pg.evaluate("!document.getElementById('dgDrawer').hidden")
        avail = pg.evaluate("""(tabs) => { const dr=document.getElementById('dgDrawer').getBoundingClientRect(); return [...document.querySelectorAll('#dgVLabels .dg-vlabel')].map(el => { const r=el.getBoundingClientRect(); const cx=r.x+r.width/2, cy=r.y+r.height/2; const top=document.elementFromPoint(cx, cy); const inDrawer = cx>=dr.left-1 && cx<=dr.right+1 && cy>=dr.top-1 && cy<=dr.bottom+1; return {id: el.dataset.village, cx, cy, hit: !!(top && (top===el || el.contains(top))), inDrawer}; }).filter(l => l.hit && !l.inDrawer && tabs[l.id]); }""", DRAWER_TAB)
        f['switchCandidates'] = avail
        if avail:
            sw = next((l for l in avail if l['id'] != target['id']), avail[0])
            if mobile:
                pg.touchscreen.tap(sw['cx'], sw['cy'])
            else:
                pg.mouse.click(sw['cx'], sw['cy'])
            pg.wait_for_timeout(350)
            f['switchFromOpen'] = pg.evaluate("() => { const d=document.getElementById('dgDrawer'); return {openBefore:%s, hidden:d.hidden, tab:d.dataset.tab||null}; }" % ('true' if open_before else 'false'))
            f['switchFromOpen']['targetId'] = sw['id']
            f['switchKeptOpen'] = bool(not f['switchFromOpen']['hidden'] and f['switchFromOpen']['tab'] == DRAWER_TAB[sw['id']])
        cr = rect_of(pg, '#dgDrawer .dg-dr-close')
        if cr:
            if mobile:
                pg.touchscreen.tap(cr['cx'], cr['cy'])
            else:
                pg.mouse.click(cr['cx'], cr['cy'])
            pg.wait_for_timeout(250)
    # [상호작용] 버튼 — 대장간 앞으로 이동시켜 근접 상태를 만든 뒤, 같은 상태에서 바로 탭한다.
    vr = pg.evaluate("""() => { const d=window.__SW.dungeon; if (!d || !d.setPlayerPos) return null;
        d.clearNavTarget && d.clearNavTarget(); d.setPlayerPos(-10.8, -5.9 + 1.6); d.simulate(0.08);
        const b=document.getElementById('dgVillageAct'); const r=b.getBoundingClientRect(); const cx=r.x+r.width/2, cy=r.y+r.height/2;
        const top=document.elementFromPoint(cx, cy);
        const cs=getComputedStyle(b); const rt=document.getElementById('dungeon');
        return {near:d.villageNear(), vactHidden:b.hidden, w:r.width, h:r.height, cx, cy, disp:cs.display, scene:rt.dataset.scene, floor:rt.dataset.floor,
          vactText:(b.innerText||'').replace(/\\s+/g,' ').trim(),
          interactHidden:document.getElementById('dgInteract').hidden, interactText:(document.getElementById('dgInteract').innerText||'').replace(/\\s+/g,' ').trim(),
          hit: !!(top && (top===b || b.contains(top)))}; }""")
    f['vact'] = vr
    if vr and vr['w'] > 0 and vr['h'] > 0 and not vr['vactHidden'] and vr['hit']:
        if mobile:
            pg.touchscreen.tap(vr['cx'], vr['cy'])
        else:
            pg.mouse.click(vr['cx'], vr['cy'])
        pg.wait_for_timeout(400)
        f['afterInteractTap'] = pg.evaluate("() => { const d=document.getElementById('dgDrawer'); return {hidden:d.hidden, tab:d.dataset.tab||null, hasHead:!!d.querySelector('.dg-dr-head')}; }")
        f['interactKeptOpen'] = bool(not f['afterInteractTap']['hidden'] and f['afterInteractTap']['tab'] == 'equip')
        cr = rect_of(pg, '#dgDrawer .dg-dr-close')
        if cr:
            if mobile:
                pg.touchscreen.tap(cr['cx'], cr['cy'])
            else:
                pg.mouse.click(cr['cx'], cr['cy'])
            pg.wait_for_timeout(250)
        f['interactClosedByX'] = pg.evaluate("document.getElementById('dgDrawer').hidden")
    # 마을 시작점으로 복귀
    pg.evaluate("(() => { const d=window.__SW.dungeon; if (d && d.setPlayerPos) { d.clearNavTarget && d.clearNavTarget(); d.setPlayerPos(0, 7.3); d.simulate(0.1); } })()")
    pg.wait_for_timeout(200)
    out['checks']['F_facility_keeps_window'] = f
    log('F done')

    # ── G. 설정 시트 + 장비창 동시 오픈 → Esc 1회에 1개씩만 닫힘 (회귀) ──
    g = {}
    tap(pg, '.dg-topbar [data-dg=inventory]', mobile)
    pg.wait_for_timeout(300)
    g['drawerOpen'] = pg.evaluate("!document.getElementById('dgDrawer').hidden")
    # 드로어가 상단바 오른쪽을 덮을 수 있으니 실제 탭이 안 되면 설정 버튼 click()으로 연다(터치 고스트 click 가드 500ms 회피).
    pg.wait_for_timeout(600)
    sr = rect_of(pg, '.dg-topbar [data-dg=settings]')
    tapped = False
    if sr:
        hit = el_at(pg, sr['cx'], sr['cy'], '.dg-topbar [data-dg=settings]')
        g['settingsHit'] = hit
        if hit.get('inside'):
            if mobile:
                pg.touchscreen.tap(sr['cx'], sr['cy'])
            else:
                pg.mouse.click(sr['cx'], sr['cy'])
            tapped = True
    if not tapped:
        pg.evaluate("document.querySelector('.dg-topbar [data-dg=settings]').click()")
    g['settingsOpenVia'] = 'tap' if tapped else 'js-click'
    pg.wait_for_timeout(500)
    g['bothOpen'] = pg.evaluate("({sheetHidden: document.getElementById('sheet').hidden, drawerHidden: document.getElementById('dgDrawer').hidden})")
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    g['afterEsc1'] = pg.evaluate("({sheetHidden: document.getElementById('sheet').hidden, drawerHidden: document.getElementById('dgDrawer').hidden, drawerTab: document.getElementById('dgDrawer').dataset.tab||null})")
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    g['afterEsc2'] = pg.evaluate("({sheetHidden: document.getElementById('sheet').hidden, drawerHidden: document.getElementById('dgDrawer').hidden})")
    # 설정 시트 + 액트 지도 모달 동시 오픈 → Esc 1회(설정만) → Esc 2회(모달)
    pg.wait_for_timeout(600)
    tap(pg, '.dg-topbar [data-dg=settings]', mobile)
    pg.wait_for_timeout(600)
    pg.evaluate("document.querySelector('.dg-topbar [data-dg=actmap]').click()")
    pg.wait_for_timeout(400)
    g['sheetModalOpen'] = pg.evaluate("({sheetHidden: document.getElementById('sheet').hidden, modalHidden: document.getElementById('dgModal').hidden})")
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    g['afterEsc3'] = pg.evaluate("({sheetHidden: document.getElementById('sheet').hidden, modalHidden: document.getElementById('dgModal').hidden})")
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    g['afterEsc4'] = pg.evaluate("({sheetHidden: document.getElementById('sheet').hidden, modalHidden: document.getElementById('dgModal').hidden})")
    g['pass'] = bool(
        g['bothOpen']['sheetHidden'] is False and g['bothOpen']['drawerHidden'] is False
        and g['afterEsc1']['sheetHidden'] is True and g['afterEsc1']['drawerHidden'] is False
        and g['afterEsc2']['sheetHidden'] is True and g['afterEsc2']['drawerHidden'] is True
        and g['sheetModalOpen']['sheetHidden'] is False and g['sheetModalOpen']['modalHidden'] is False
        and g['afterEsc3']['sheetHidden'] is True and g['afterEsc3']['modalHidden'] is False
        and g['afterEsc4']['sheetHidden'] is True and g['afterEsc4']['modalHidden'] is True)
    out['checks']['G_sheet_esc_order'] = g
    log('G done')

    # ── B. 설정 시트 최상위 + ✕ 닫힘 ──
    bb = {}
    tap(pg, '.dg-topbar [data-dg=settings]', mobile)
    pg.wait_for_timeout(900)
    st = viewport_state(pg)
    bb['sheet'] = st['sheet']
    bb['appZ'] = st['appZ']; bb['appPE'] = st['appPE']; bb['dgZ'] = st['dgZ']
    cr = rect_of(pg, '#sheet .sw-sheet-card')
    bb['cardInViewport'] = bool(cr and cr['y'] >= -0.5 and cr['y'] + cr['h'] <= vh + 0.5 and cr['x'] >= -0.5 and cr['x'] + cr['w'] <= vw + 0.5)
    xb = rect_of(pg, '#sheet .sw-sheet-head button[data-act=sheet-close]')
    bb['xBtn'] = xb
    if xb:
        bb['topAtX'] = el_at(pg, xb['cx'], xb['cy'], '#sheet')
        mid = rect_of(pg, '#sheet .sw-sheet-card')
        if mid:
            bb['topAtCard'] = el_at(pg, mid['cx'], mid['cy'], '#sheet')
        if mobile:
            pg.touchscreen.tap(xb['cx'], xb['cy'])
        else:
            pg.mouse.click(xb['cx'], xb['cy'])
        pg.wait_for_timeout(300)
    bb['closedByX'] = pg.evaluate("document.getElementById('sheet').hidden")
    out['checks']['B_settings_sheet'] = bb
    log('B done')

    # ── C. 토스트 가시성 (2x 카메라 시야 토글) ──
    c = {}
    tap(pg, '.dg-topbar [data-dg=camzoom]', mobile)
    pg.wait_for_timeout(200)
    st = viewport_state(pg)
    c['toast'] = st['toast']
    c['appZ'] = st['appZ']; c['dgZ'] = st['dgZ']
    c['visible'] = bool(st['toast']['on'] and float(st['toast']['opacity']) > 0.5 and st['toast']['rect'] and st['toast']['rect']['w'] > 0)
    c['rectInViewport'] = bool(st['toast']['rect'] and st['toast']['rect']['y'] >= 0 and st['toast']['rect']['b'] <= vh and st['toast']['rect']['x'] >= 0 and st['toast']['rect']['r'] <= vw)
    c['int(appZ) > int(dgZ)'] = int(st['appZ'] or 0) > int(st['dgZ'] or 0)
    out['checks']['C_toast'] = c
    log('C done')
    pg.wait_for_timeout(2800)
    log('C wait done')

    # ── D. 액트 지도: 핀 + 백드롭 + Esc + 핀 클릭 ──
    d = {}
    tap(pg, '.dg-topbar [data-dg=actmap]', mobile)
    pg.wait_for_timeout(400)
    d['open'] = pg.evaluate("!document.getElementById('dgModal').hidden")
    pins = pg.evaluate("""() => [...document.querySelectorAll('#dgModal .dg-am-pin')].map(el => { const r=el.getBoundingClientRect(); const cx=r.x+r.width/2, cy=r.y+r.height/2; const top=document.elementFromPoint(cx,cy); return {act: el.dataset.act, x:r.x, y:r.y, w:Math.round(r.width), h:Math.round(r.height), cx, cy, hitPin: !!(top && (top===el || el.contains(top))), hit: top ? top.tagName+'.'+(top.className||'').toString().slice(0,30) : null}; })""")
    d['pins'] = pins
    d['pinsAll44'] = all(pi['w'] >= 44 and pi['h'] >= 44 for pi in pins) and len(pins) > 0
    d['pinsAllHittable'] = all(pi['hitPin'] for pi in pins)
    # 백드롭 클릭(모달 좌상단 가장자리 = 박스 바깥)
    bd = pg.evaluate("(() => { const m=document.getElementById('dgModal'); const box=m.querySelector('.dg-mbox'); const br=box.getBoundingClientRect(); const r=m.getBoundingClientRect(); return {x: Math.max(r.x+3, Math.min(br.x-4, r.x+6)), y: Math.max(r.y+3, r.y+6), modalHit: document.elementFromPoint(r.x+6, r.y+6)===m}; })()")
    d['backdropPoint'] = bd
    if bd['modalHit']:
        if mobile:
            pg.touchscreen.tap(bd['x'], bd['y'])
        else:
            pg.mouse.click(bd['x'], bd['y'])
        pg.wait_for_timeout(300)
    d['closedByBackdrop'] = pg.evaluate("document.getElementById('dgModal').hidden")
    # Esc
    tap(pg, '.dg-topbar [data-dg=actmap]', mobile)
    pg.wait_for_timeout(350)
    d['reopen1'] = pg.evaluate("!document.getElementById('dgModal').hidden")
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(250)
    d['closedByEsc'] = pg.evaluate("document.getElementById('dgModal').hidden")
    # 핀 클릭(잠금 여부 무관하게 actMapGo 동작 → 모달 닫힘) — 마지막 단계
    tap(pg, '.dg-topbar [data-dg=actmap]', mobile)
    pg.wait_for_timeout(350)
    d['reopen2'] = pg.evaluate("!document.getElementById('dgModal').hidden")
    pin = next((pi for pi in pins if pi['act'] == 'act2'), pins[0] if pins else None)
    if pin:
        if mobile:
            pg.touchscreen.tap(pin['cx'], pin['cy'])
        else:
            pg.mouse.click(pin['cx'], pin['cy'])
        pg.wait_for_timeout(700)
        d['pinClicked'] = pin['act']
        d['modeAfterPinClick'] = pg.evaluate("({modalHidden: document.getElementById('dgModal').hidden, modalCls: (document.querySelector('#dgModal > *')?.className)||'', drawerHidden: document.getElementById('dgDrawer').hidden, floor: window.__SW.state.rpg.dungeon.activeRun ? window.__SW.state.rpg.dungeon.activeRun.floor : null})")
    out['checks']['D_actmap'] = d
    log('D done')

    out['final_state'] = viewport_state(pg)
    out['errors'] = out['errors']
    ctx.close()
    b.close()
    return out


def view_ok(r):
    if not r or 'fatal' in r:
        return False, ['fatal: ' + str((r or {}).get('fatal'))]
    c = r['checks']
    bad = []
    hard = [e for e in r.get('errors', []) if 'net::ERR_FAILED' not in str(e)]
    if hard:
        bad.append('console/page errors: ' + str(hard[:3]))
    a = c['A_adventure']
    if not (a['tapped'] and a['hasHeader'] and a['hasTabs'] >= 6 and a['hasClose'] and not a['fallbackShown'] and a['closedByX']):
        bad.append('A adventure')
    b = c['B_settings_sheet']
    if not (not b['sheet']['hidden'] and b['cardInViewport'] and (b.get('topAtX') or {}).get('inside') and b['closedByX']):
        bad.append('B settings sheet')
    t = c['C_toast']
    if not (t['visible'] and t['rectInViewport'] and t['int(appZ) > int(dgZ)']):
        bad.append('C toast')
    d = c['D_actmap']
    if not (d['open'] and d['pinsAll44'] and d['pinsAllHittable'] and d['closedByBackdrop'] and d['closedByEsc'] and d.get('pinClicked')):
        bad.append('D actmap')
    e = c['E_drawer_close']
    if not (e['open1'] and e['closedByOutside'] and e['open2'] and e['closedByEsc']):
        bad.append('E drawer close')
    ff = c.get('F_facility_keeps_window', {})
    if not ff.get('labelKeptOpen'):
        bad.append('F facility label kept open')
    if ff.get('vact') and ff['vact'].get('disp') and ff['vact']['disp'] != 'none':
        if not ff.get('interactKeptOpen'):
            bad.append('F [상호작용] kept open')
    if ff.get('switchFromOpen') and not ff.get('switchKeptOpen'):
        bad.append('F label switch kept open')
    gg = c.get('G_sheet_esc_order', {})
    if not gg.get('pass'):
        bad.append('G sheet/drawer Esc order')
    return (len(bad) == 0), bad


def main():
    import time
    only = sys.argv[1:] if len(sys.argv) > 1 else []
    port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    results = {}
    with sync_playwright() as p:
        for name, vw, vh, mobile in [('desktop', 1440, 900, False), ('mobile_land', 844, 390, True), ('mobile_port', 390, 844, True)]:
            if only and name not in only:
                continue
            t0 = time.time()
            try:
                results[name] = run_view(p, base, name, vw, vh, mobile)
            except Exception as ex:
                results[name] = {'view': name, 'fatal': str(ex)[:400]}
            print('done', name, round(time.time() - t0, 1), 's', flush=True)
    summary = {}
    all_ok = bool(results)
    for name, r in results.items():
        ok, bad = view_ok(r)
        summary[name] = {'ok': ok, 'fail': bad}
        all_ok = all_ok and ok
        print('\n=====', name, 'OK' if ok else 'FAIL ' + json.dumps(bad, ensure_ascii=False))
        if 'fatal' in r:
            print('FATAL', r['fatal']); continue
        c = r['checks']
        a = c['A_adventure']; print('A adventure: tapped', a['tapped'], 'hasHeader', a['hasHeader'], 'tabs', a['hasTabs'], 'close', a['hasClose'], 'paragon', a['hasParagon'], 'fallback', a['fallbackShown'], 'closedByX', a['closedByX'])
        b = c['B_settings_sheet']; print('B sheet: hidden', b['sheet']['hidden'], 'inVP', b['cardInViewport'], 'xBtn_topInside', (b.get('topAtX') or {}).get('inside'), 'closedByX', b['closedByX'], 'z', b['appZ'], b['dgZ'])
        t = c['C_toast']; print('C toast: visible', t['visible'], 'opacity', t['toast']['opacity'], 'inVP', t['rectInViewport'], 'z>', t['int(appZ) > int(dgZ)'])
        d = c['D_actmap']; print('D actmap: open', d['open'], 'pins44', d['pinsAll44'], 'hittable', d['pinsAllHittable'], 'backdrop', d['backdropPoint']['modalHit'], 'closedByBackdrop', d['closedByBackdrop'], 'closedByEsc', d['closedByEsc'], 'pinClicked', d.get('pinClicked'))
        e = c['E_drawer_close']; print('E drawer: open1', e['open1'], 'outside', e['closedByOutside'], 'open2', e['open2'], 'esc', e['closedByEsc'])
        ff = c.get('F_facility_keeps_window', {})
        print('F facility: target', ff.get('targetId'), 'afterLabelTap', ff.get('afterLabelTap'), 'kept', ff.get('labelKeptOpen'), 'switch', ff.get('switchFromOpen'), 'switchKept', ff.get('switchKeptOpen'), 'vact', (ff.get('vact') or {}).get('disp'), 'afterInteractTap', ff.get('afterInteractTap'), 'interactKept', ff.get('interactKeptOpen'))
        gg = c.get('G_sheet_esc_order', {})
        print('G sheet-esc: bothOpen', gg.get('bothOpen'), 'esc1', gg.get('afterEsc1'), 'esc2', gg.get('afterEsc2'), 'sheetModalOpen', gg.get('sheetModalOpen'), 'esc3', gg.get('afterEsc3'), 'esc4', gg.get('afterEsc4'), 'pass', gg.get('pass'))
    print('\nTOTAL', 'PASS' if all_ok else 'FAIL', json.dumps(summary, ensure_ascii=False))
    sys.exit(0 if all_ok else 1)


if __name__ == '__main__':
    main()
