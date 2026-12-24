#!/usr/bin/env python3
"""마을 v4.5 '아르덴 성 큰 실사 마을' 실화면 회귀 검증.

검증 항목
 A. 마을(floor 0): [마을] 귀환 버튼 숨김 · data-scene=village
 W. 마을에서는 전투 스킬 휠·공격·회피 버튼이 완전히 숨는다(데스크톱·모바일 공통)
 J. 가상 조이스틱 슬림화(모바일 지름 ≤96px · 얇은 테두리)
 B. town_v45_large: 건물 8 · 가로등 6 · 나무 17 · 물웅덩이 12 · 흙길 4 · 우물 1 · 포탈 1 · 성문 1 · 굴뚝 ≥7
    + 포인트라이트 예산(데스크톱: lampCore 3 + campfire / 모바일: campfire 1)
 B-2. 초코 여신 성소: 광장 중심(0,0) · 단상·기둥 4·화로 2·포인트라이트 0 · tris ≤ 12k
 C. 히어로 글로우 · shadowMap OFF · 픽셀비 상한 · 렌더 설정(데스크톱/모바일)
 D. 초코 여신 360° 아틀라스: 36방향 · 곡면 아치 44~56° · 카메라 이동 시 방향 셀 갱신
 E. 시설 12종 근접 판정(forge/alchemist/merchant/board/campfire/merc/portal/arena/stash/cube/appraise/gate) + 여신 근접
 E-2. 라벨 클릭 — 여신(초코 대화 모달) · 대장간(장비 드로어) · 연금술사(모달) · 용병 길드(선술집 모달)
 F. 콘솔·페이지 에러 0
 K. 전투(야외 필드): 스킬 휠이 우하단 엄지 부채꼴에 고정(스킬 4·물약 2가 화면 오른쪽 아래 영역) + 공격 허브(#dgAttack 또는 슬롯 공격) 우하단
 L. dispose 누수 0 — 마을→필드→마을 2회 반복 후 geometry/texture 수 안정 · 필드에서는 villageV4 null

사용: python3 qa/live_town_v45_large.py [desktop|mobile ...]
  (스크린샷은 저장하지 않는다 — 비용·시간 절약. WebGL 드로우는 no-op 스텁으로 렌더 부하만 제거)
"""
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

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))

FACILITIES = ['forge', 'alchemist', 'merchant', 'board', 'campfire', 'merc', 'portal', 'arena', 'stash', 'cube', 'appraise', 'gate']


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
    pg.evaluate("(() => { const b=document.querySelector('[data-dg-rotate-keep]'); const r=document.getElementById('dgRotate'); if (r && !r.hidden && b) b.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("(() => { const S=window.__SW; if (S.state.phase !== 'DUNGEON') S.dispatch({type:'DUNGEON_TO_VILLAGE'}); })()")
    pg.wait_for_timeout(600)
    skip_overlays(pg)


def place(pg, x, z, sec=0.25):
    pg.evaluate("""([x,z,sec]) => { const d=window.__SW.dungeon; d.clearNavTarget && d.clearNavTarget(); d.setPlayerPos(x, z); d.clearNavTarget && d.clearNavTarget(); d.simulate(sec); }""", [x, z, sec])
    pg.wait_for_timeout(180)


def close_ui(pg):
    pg.keyboard.press('Escape'); pg.wait_for_timeout(140)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(120)


def run_view(p, base, name, vw, vh, mobile):
    t0 = time.time()

    def log(msg):
        print(f'[{name} {round(time.time() - t0, 1)}s] {msg}', flush=True)

    out = {'name': name, 'checks': [], 'errors': []}

    def chk(nm, cond, detail=''):
        out['checks'].append({'name': nm, 'ok': bool(cond), 'detail': str(detail)[:500]})
        print(('PASS ' if cond else 'FAIL ') + nm + ((' :: ' + str(detail)[:320]) if detail and not cond else ''), flush=True)

    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-extensions'])
    ctx = b.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    ctx.add_init_script("""(() => { for (const P of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) { if (!P) continue; for (const m of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) { if (typeof P.prototype[m] === 'function') { try { P.prototype[m] = function(){}; } catch(e){} } } } })();""")
    pg = ctx.new_page()
    pg.set_default_timeout(60000)
    pg.set_default_navigation_timeout(120000)
    pg.route('**/*.{mp4,mp3,webm,ogg,glb,gltf}', lambda r: r.abort())
    _PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')
    pg.route('**/*.{png,jpg,jpeg,webp,gif}', lambda r: r.fulfill(status=200, content_type='image/png', body=_PNG))
    pg.on('pageerror', lambda e: out['errors'].append('PAGEERROR ' + str(e)[:240]))
    pg.on('console', lambda m: out['errors'].append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    log('boot start')
    boot(pg, base)
    log('boot done')

    # ── A. 마을(floor 0) ──
    a = pg.evaluate("""() => { const tp=document.getElementById('dgTpBtn'); const rt=document.getElementById('dungeon'); const cs=tp?getComputedStyle(tp):null;
      return { floor: rt.dataset.floor, scene: rt.dataset.scene, exists: !!tp, hidden: tp?tp.hidden:null, disp: cs?cs.display:null }; }""")
    chk('A 마을(floor 0): data-scene=village · [마을] 귀환 버튼 숨김(hidden + display:none)', a['floor'] == '0' and a['scene'] == 'village' and a['exists'] and a['hidden'] is True and a['disp'] == 'none', a)

    # ── W. 마을에서 전투 스킬 휠·공격·회피 숨김 ──
    w = pg.evaluate("""() => { const sb=document.querySelector('.dg-skillbar'); const at=document.getElementById('dgAttack'); const dg=document.getElementById('dgDodge');
      const cs=(el)=>el?getComputedStyle(el):null; const r=sb?sb.getBoundingClientRect():null;
      return { sbDisp: cs(sb)?.display, sbVisible: !!(sb && sb.offsetParent && r && r.width>0), atDisp: cs(at)?.display, dgDisp: cs(dg)?.display }; }""")
    chk('W 마을 — 전투 스킬 휠·공격·회피 버튼 완전 숨김(display:none, 화면에 안 보임)', w['sbDisp'] == 'none' and w['sbVisible'] is False and w['atDisp'] == 'none' and w['dgDisp'] == 'none', w)

    # ── J. 가상 조이스틱 슬림화(모바일) ──
    if mobile:
        j = pg.evaluate("""() => { const el=document.getElementById('dgJoy'); if(!el) return null; const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
          return { disp: cs.display, w: Math.round(r.width), h: Math.round(r.height), border: parseFloat(cs.borderTopWidth) }; }""")
        chk('J 모바일 가상 조이스틱 슬림 — 지름 80~96px · 얇은 테두리(≤1.5px)', j and j['disp'] != 'none' and 80 <= j['w'] <= 96 and 80 <= j['h'] <= 96 and j['border'] <= 1.5, j)

    # ── B/D. 마을 상태 ──
    place(pg, 0, 12.3, 0.5)
    d = pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const v=d.villageV4||{}; const c=d.chokoGoddess||{}; const hud=d.hud||d; return { v4: { spec:v.townSpec, id:v.townId, counts:v.townCounts, stats:v.townStats, lights:v.townLights, mem:v.mem, tier:v.tier, shrine: v.shrine||null, villageLights: v.lights }, choko: { atlas: c.atlas||null, glb: c.glb||null, tris: c.tris||0, visible: !!c.visible, x: c.x, z: c.z }, townV43: d.townV43||null, villageNear: (window.__SW.dungeon.villageNear ? window.__SW.dungeon.villageNear() : null) }; }""")
    v4 = d['v4'] or {}
    pc = v4.get('counts') or {}
    chk('B 마을 v4.5 큰 실사 마을 — townId=town_v45_large · 건물 8 · 가로등 6 · 나무 17 · 물웅덩이 12 · 흙길 4 · 우물 1 · 포탈 1 · 성문 1 · 굴뚝 ≥7',
        v4.get('id') == 'town_v45_large' and 'v4.5' in (v4.get('spec') or '') and pc.get('buildings') == 8 and pc.get('lamps') == 6 and pc.get('trees') == 17
        and pc.get('puddles') == 12 and pc.get('roads') == 4 and pc.get('well') == 1 and pc.get('portal') == 1 and pc.get('gate') == 1 and (pc.get('chimneys') or 0) >= 7,
        {'id': v4.get('id'), 'spec': v4.get('spec'), 'counts': pc})
    tl = v4.get('lights') or []
    tl_on = [x for x in tl if x.get('on')]
    if mobile:
        chk('B 모바일 포인트라이트 예산 — 켜진 것: campfire 1개만(가로등 점광 꺼짐)', len(tl_on) == 1 and tl_on[0].get('kind') == 'campfire', tl)
    else:
        kinds_on = sorted(x.get('kind') for x in tl_on)
        chk('B 데스크톱 포인트라이트 예산 — lampCore 3(철제 가로등) + campfire 1', kinds_on == ['campfire', 'lampCore', 'lampCore', 'lampCore'], tl)
    shr = v4.get('shrine') or {}
    chk('B-2 초코 여신 성소(신전) — 광장 중심(0,0) · 단상·기둥 4·화로 2·포인트라이트 0 · tris ≤ 12k',
        shr.get('id') == 'goddess_shrine_v43' and (shr.get('counts') or {}).get('columns') == 4 and (shr.get('counts') or {}).get('braziers') == 2 and (shr.get('counts') or {}).get('lights') == 0
        and abs((shr.get('pos') or [99, 99])[0]) < 0.01 and abs((shr.get('pos') or [99, 99])[1]) < 0.01 and (shr.get('stats') or {}).get('tris', 99999) <= 12000, shr)
    t43 = d.get('townV43') or {}
    chk('C 히어로 글로우 표시 · shadowMap OFF · 마을 광장 보임', t43.get('heroGlow') is True and t43.get('shadowMap') is False and t43.get('townVisible') is True, t43)
    # v4.8.3 (?v=79) — 모바일 DPR 상한 1.25 → 1.5(발열 억제 선 · 1.35~1.5 유지)
    chk('C 픽셀비 상한 — 데스크톱 1.5 / 모바일 1.5', abs((t43.get('pixelRatioCap') or 0) - 1.5) < 0.001 and (t43.get('dpr') or 0) <= (t43.get('pixelRatioCap') or 0) + 0.001, t43)
    if mobile:
        br = t43.get('bloomRes') or [0, 0]
        halfW = vw * 1.5 / 2
        chk('C-2 모바일 iOS 안전모드 — antialias OFF · preserveDrawingBuffer OFF · HalfFloat 합성 RT · 블룸 1/2 해상도',
            t43.get('glAntialias') is False and t43.get('glPreserve') is False and t43.get('rtHalfFloat') is True and t43.get('rtComplete') is True and t43.get('bloomActive') is True and br[0] <= halfW + 2 and br[0] > 0, {'t43': t43, 'halfW': halfW})
    else:
        chk('C-2 데스크톱 렌더 설정 — antialias ON · HalfFloat 합성 RT(FBO 완결) · 블룸 ON',
            t43.get('glAntialias') is True and t43.get('rtHalfFloat') is True and t43.get('rtComplete') is True and t43.get('bloomActive') is True, t43)

    # ── D. 초코 여신 360° 아틀라스 ──
    def k_matches(ad):
        k = ad.get('k'); dg = ad.get('deg')
        if k is None or dg is None:
            return False
        d0 = abs(((float(dg) - int(k) * 10 + 540) % 360) - 180)
        return d0 <= 5.05

    at = (d.get('choko') or {}).get('atlas') or {}
    chk('D 초코 여신 360° 아틀라스 빌보드 — loaded · cells 36 · grid 6 · 곡면 아치 44~56° · k = round(deg/10)%36',
        at.get('loaded') is True and not at.get('failed') and at.get('cells') == 36 and at.get('grid') == 6 and 44 <= (at.get('arcDeg') or 0) <= 56 and k_matches(at), at)
    chk('D 초코 여신 GLB 미사용 — glb.loaded=false · 아틀라스 24 tris', not ((d.get('choko') or {}).get('glb') or {}).get('loaded') and at.get('tris') == 24, d.get('choko'))
    tgt1 = at.get('targetDeg')
    place(pg, 15.0, 12.0, 2.4)
    at2 = pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const c=d.chokoGoddess||{}; return c.atlas||null; }""") or {}
    tgt2 = at2.get('targetDeg')
    deg2 = at2.get('deg')
    moved = (tgt1 is not None and tgt2 is not None and abs(((tgt2 - tgt1 + 540) % 360) - 180) >= 10.0)
    follow = (deg2 is not None and tgt2 is not None and abs(((deg2 - tgt2 + 540) % 360) - 180) <= 2.5)
    chk('D 카메라 이동 시 방위각·방향 셀(k) 갱신', moved and follow and k_matches(at2) and at2.get('k') != at.get('k'), {'deg1': at.get('deg'), 'tgt1': tgt1, 'k1': at.get('k'), 'deg2': deg2, 'tgt2': tgt2, 'k2': at2.get('k')})

    # ── E. 시설 12종 + 여신 근접 판정 ──
    facs = pg.evaluate("""() => (window.__SW.dungeon.debug().villageFacilities || []).map(f => ({ id: f.id, x: f.x, z: f.z, r: f.r }))""")
    fac_map = {f['id']: f for f in facs}
    near_res = {}
    for fid in FACILITIES + ['choko']:
        f = fac_map.get(fid)
        if not f:
            near_res[fid] = {'missing': True}
            continue
        if fid == 'gate':
            place(pg, f['x'] + 3.15, f['z'], 0.25)  # 문턱(r+0.95=2.95) 밖, 근접(r+1.35=3.35) 안
        else:
            place(pg, f['x'], f['z'], 0.25)
        near_res[fid] = {'near': pg.evaluate("window.__SW.dungeon.villageNear()"), 'floor': pg.evaluate("document.getElementById('dungeon').dataset.floor")}
    bad_near = {k: v for k, v in near_res.items() if v.get('near') != k or v.get('floor') != '0'}
    chk('E 시설 12종(forge·alchemist·merchant·board·campfire·merc·portal·arena·stash·cube·appraise·gate) + 여신 모두 근접 판정 OK · 성문 문턱 자동출정 오발동 없음',
        len([f for f in FACILITIES if f in fac_map]) == 12 and not bad_near, {'bad': bad_near, 'facilities': sorted(fac_map.keys())})

    # ── E-2. 라벨 클릭 — 여신·대장간·연금술사·용병 길드 ──
    def label_click(fid):
        try:
            pg.wait_for_timeout(260)
            loc = pg.locator(f'#dgVLabels [data-village="{fid}"]').first
            if loc.count() > 0:
                loc.click(timeout=4000, force=True)
                pg.wait_for_timeout(320)
                return True
        except Exception as e:
            out['errors'].append('LABELCLICK ' + fid + ' ' + str(e)[:100])
        # 포인터 클릭이 안 닿은 경우 DOM click 폴백(root 'click' 리스너가 동일하게 처리한다)
        try:
            pg.evaluate("(id) => { const el=document.querySelector('#dgVLabels [data-village=\"'+id+'\"]'); if (el) el.click(); }", fid)
            pg.wait_for_timeout(320)
            return True
        except Exception as e:
            out['errors'].append('LABELCLICKJS ' + fid + ' ' + str(e)[:100])
            return False

    place(pg, 0, 4.2, 0.35)
    ok_click = label_click('choko')
    st_choko = pg.evaluate("""() => { const m=document.getElementById('dgModal'); return { open: !!(m && !m.hidden), txt: m ? (m.innerText||'').replace(/\\s+/g,' ').slice(0,120) : '' }; }""")
    chk('E-2 여신 라벨 클릭 — 초코 여신 대화 모달 열림', ok_click and st_choko['open'] is True and ('초코' in st_choko['txt']), st_choko)
    close_ui(pg)

    place(pg, -10.8, -4.4, 0.35)
    ok_click = label_click('forge')
    st_forge = pg.evaluate("""() => { const dr=document.getElementById('dgDrawer'); return { open: !!(dr && !dr.hidden), tab: dr ? (dr.dataset.tab||null) : null }; }""")
    chk('E-2 대장간 라벨 클릭 — 장비 드로어(equip) 열림', ok_click and st_forge['open'] is True and st_forge['tab'] == 'equip', st_forge)
    close_ui(pg)

    place(pg, 9.0, 4.2, 0.35)
    ok_click = label_click('alchemist')
    st_alc = pg.evaluate("""() => { const m=document.getElementById('dgModal'); return { open: !!(m && !m.hidden), txt: m ? (m.innerText||'').replace(/\\s+/g,' ').slice(0,100) : '' }; }""")
    chk('E-2 연금술사 라벨 클릭 — 물약 노점 모달 열림', ok_click and st_alc['open'] is True and len(st_alc['txt']) > 0, st_alc)
    close_ui(pg)

    place(pg, 8.0, -5.4, 0.35)
    ok_click = label_click('merc')
    st_merc = pg.evaluate("""() => { const m=document.getElementById('dgModal'); return { open: !!(m && !m.hidden), txt: m ? (m.innerText||'').replace(/\\s+/g,' ').slice(0,120) : '' }; }""")
    chk('E-2 용병 길드 라벨 클릭 — 선술집 모달 열림', ok_click and st_merc['open'] is True and len(st_merc['txt']) > 0, st_merc)
    close_ui(pg)

    # ── K. 전투(야외 필드): 스킬 휠 우하단 부채꼴 ──
    pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_ENTER_FIELD', act: 0 })")
    pg.wait_for_timeout(1400)
    skip_overlays(pg)
    pg.wait_for_timeout(300)
    k = pg.evaluate("""() => { const sb=document.querySelector('.dg-skillbar'); const at=document.getElementById('dgAttack'); const satk=document.querySelector('.dg-slots .dg-slot-attack');
      const cs=(el)=>el?getComputedStyle(el):null; const rect=(el)=>{ if(!el || cs(el).display==='none') return null; const r=el.getBoundingClientRect(); return {x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), r:Math.round(r.right), b:Math.round(r.bottom)}; };
      const vw=window.innerWidth, vh=window.innerHeight; const sl=[];
      for (const k of ['s1','s2','s3','s4','hp','mp']) { const el=document.querySelector('.dg-slots .dg-slot-'+k); const r=rect(el); sl.push({ k, r, vis: r && cs(el).visibility!=='hidden' && cs(el).opacity!=='0' }); }
      return { vw, vh, disp: cs(sb)?.display, sb: rect(sb), attackBtn: rect(at), slotAttack: rect(satk), slots: sl, floor: document.getElementById('dungeon').dataset.floor }; }""")
    sb = k.get('sb') or {}
    chk('K 전투(야외 필드) — 스킬 휠 표시 · 컨테이너가 화면 우하단 모서리에 고정(right≈vw, bottom≈vh)',
        k.get('disp') != 'none' and sb.get('w', 0) > 0 and abs(sb.get('r', 0) - k['vw']) <= 3 and abs(sb.get('b', 0) - k['vh']) <= 3, k)
    hub = k.get('attackBtn') if mobile else k.get('slotAttack')
    hub_ok = bool(hub) and (hub['r'] >= k['vw'] * 0.72) and (hub['y'] >= k['vh'] * 0.55) and (hub['r'] <= k['vw']) and (hub['b'] <= k['vh'])
    chk('K 공격 허브(기본 공격) — 화면 오른쪽 아래 모서리(엄지 동선)에 표시', hub_ok, {'mobile': mobile, 'attackBtn': k.get('attackBtn'), 'slotAttack': k.get('slotAttack'), 'vw': k['vw'], 'vh': k['vh']})
    sl = [s for s in (k.get('slots') or []) if s.get('r')]
    slots_ok = len(sl) == 6 and all((s['r']['x'] + s['r']['w'] / 2) >= k['vw'] * 0.5 and (s['r']['y'] + s['r']['h'] / 2) >= k['vh'] * 0.30 and s['r']['r'] <= k['vw'] and s['r']['b'] <= k['vh'] for s in sl)
    chk('K 스킬 4·물약 2 — 모두 화면 오른쪽 아래 영역(오른쪽 절반·아래 70%) 안에 들어옴', slots_ok, sl)

    # ── L. dispose 누수 0 — 마을→필드→마을 반복 ──
    def mem_now():
        return pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const v=d.villageV4; if (!(v && v.mem)) return {town:false}; return {g:v.mem.geometries,t:v.mem.textures,p:v.mem.programs,town:true, townStats:v.townStats||null}; }""")
    m_field1 = mem_now()
    chk('L 필드 전환 후 마을 에셋 정리(villageAssets=null → villageV4 null)', m_field1.get('town') is False, m_field1)
    cyc = []
    for i in range(4):
        pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' })")
        pg.wait_for_timeout(1100); skip_overlays(pg)
        mv = mem_now()
        cyc.append(mv)
        pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_ENTER_FIELD', act: 0 })")
        pg.wait_for_timeout(1000); skip_overlays(pg)
        mf = mem_now()
        if mf.get('town') is not False:
            out['errors'].append('LEAK field town still present')
    g_all = [c.get('g', 0) for c in cyc]
    t_all = [c.get('t', 0) for c in cyc]
    # 재진입마다 마을 밖 액터(히어로 등)의 비동기 재조립으로 홀/짝 회차가 번갈아 차이날 수 있어,
    # 같은 홀짝끼리(1↔3회차 · 2↔4회차) 비교해 순누적 증가만 본다. town 자체의 정확한 1회 해제는 L-D 단위 테스트가 증명한다.
    # 재진입마다 히어로 등 마을 밖 액터의 비동기 재조립으로 렌더러 카운트가 ±100까지 흔들린다(비누적).
    # 진짜 마을 누수(지오메트리 197/회)라면 4회차에 +591 이상으로 벌어지므로 밴드 비교로 잡고, 정밀 1회 해제는 L-D 단위 테스트가 증명한다.
    g_span = max(g_all) - min(g_all); t_span = max(t_all) - min(t_all)
    g_growth = g_all[-1] - g_all[0]; t_growth = t_all[-1] - t_all[0]
    t_stats = [c.get('townStats') for c in cyc]
    chk('L dispose 누수 0 — 마을→필드→마을 4회 반복: 필드마다 villageAssets 정리(null) · 재진입마다 마을 복원 · 렌더러 geometry/texture 수 누적 증가 없음(변동폭 ≤ 260/≤ 10 · 4회차-1회차 ≤ 260/≤ 10)',
        all(c.get('town') is True for c in cyc) and g_span <= 260 and t_span <= 10 and g_growth <= 260 and t_growth <= 10,
        {'cycles': cyc, 'span': [g_span, t_span], 'growth': [g_growth, t_growth]})
    chk('L-2 마을 재진입 시 town_v45 통계 일정(결정론) · townStats 존재', all(bool(s_) and s_.get('tris', 0) > 0 for s_ in t_stats) and len({json.dumps(s_, sort_keys=True) for s_ in t_stats}) == 1, t_stats[:2])

    # ── L-D. town_v45 dispose 단위 테스트(소유 자원 각 정확히 1회 해제 · 공유 캐시 0회 · 중복 0) ──
    if not mobile:
        pgd = ctx.new_page()
        pgd.on('pageerror', lambda e: out['errors'].append('DISPOSEPAGE ' + str(e)[:200]))
        try:
            pgd.goto(base + '/qa/town_v45_dispose_test.html', wait_until='load', timeout=90000)
            pgd.wait_for_function('window.__TV45 && window.__TV45.done', timeout=90000)
            dt = pgd.evaluate('window.__TV45')
            dres = dt.get('results') or []
            dbad = [r for r in dres if not r.get('ok')]
            chk('L-D town_v45 dispose 단위 테스트 — 지오메트리·own 재질·own 텍스처 각 정확히 1회 해제 · 공유 캐시 0회 · 중복 dispose 0 · 재생성 결정론 (' + str(dt.get('report')) + ')',
                len(dres) >= 6 and not dbad, {'report': dt.get('report'), 'bad': dbad[:3]})
        except Exception as e:
            chk('L-D town_v45 dispose 단위 테스트', False, str(e)[:300])
        pgd.close()

    errs = [e for e in out['errors'] if 'AudioContext' not in e and 'net::ERR_FAILED' not in e and 'ERR_ABORTED' not in e]
    chk('F 콘솔·페이지 에러 0', len(errs) == 0, errs[:6])
    ctx.close()
    b.close()
    return out


def main():
    which = [a for a in sys.argv[1:] if a in ('desktop', 'mobile')] or ['desktop']
    port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    results = []
    with sync_playwright() as p:
        for w in which:
            vw, vh, mobile = (844, 390, True) if w == 'mobile' else (1280, 720, False)
            results.append(run_view(p, base, w, vw, vh, mobile))
    all_ok = True
    for r in results:
        bad = [c for c in r['checks'] if not c['ok']]
        ok = not bad
        all_ok = all_ok and ok
        print(f"\n===== {r['name']} {'OK' if ok else 'FAIL'} ({len(r['checks']) - len(bad)}/{len(r['checks'])})")
        if bad:
            print(json.dumps(bad, ensure_ascii=False, indent=1)[:2500])
    print('TOTAL', 'PASS' if all_ok else 'FAIL', sum(1 for r in results for c in r['checks'] if c['ok']), '/', sum(len(r['checks']) for r in results))
    sys.exit(0 if all_ok else 1)


if __name__ == '__main__':
    main()
