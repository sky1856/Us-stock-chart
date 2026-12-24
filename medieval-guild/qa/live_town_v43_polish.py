#!/usr/bin/env python3
"""마을 v4.3 폴리시 실화면 회귀 검증 — 원화풍 물웅덩이 · 성벽 안개 · 시인성/최적화 · [마을] 버튼 숨김 · NPC [대화] 강조 · 360° 아틀라스 여신.

검증 항목
 A. 마을(floor 0): 상단 [마을] 귀환 버튼 숨김(hidden + display:none) / 야외 필드 진입 시 표시
 B. 광장 v4.3: 물웅덩이 16(수채 그림 텍스처) + 글린트 16 · 성벽 안개 4겹+구름 2 · Batch4 볼류메트릭 안개 OFF · 안개 밀도 완화
 C. 시인성·최적화: 히어로 글로우(발밑 풀·링 + 쿨 림 후광) 표시 · shadowMap OFF · 픽셀비 상한(데스크톱 1.5 / 모바일 1.25)
 D. 초코 여신 360° 아틀라스 빌보드: loaded · 36방향 · 곡면 아치 45~55° · k = round(deg/10)%36 · 카메라 이동 시 방향 전환 · glb.loaded=false
 D-2. 여신 성소: 단상·기둥 4·화로 2·포인트라이트 0 · (−7.2, 1.0) · tris ≤ 12k\n E. NPC [대화] 강조: 대장장이(브란) 근처 → dgVillageAct.talk-near · dgInteract.talk·'💬 대화' 태그 · .dg-vlabel.near.talk / 거래소(비대화) 근처는 미적용
 F. 콘솔·페이지 에러 0

사용: python3 qa/live_town_v43_polish.py [desktop|mobile ...]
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
    pg.wait_for_timeout(160)


def run_view(p, base, name, vw, vh, mobile):
    t0 = time.time()

    def log(msg):
        print(f'[{name} {round(time.time() - t0, 1)}s] {msg}', flush=True)

    out = {'name': name, 'checks': [], 'errors': []}

    def chk(nm, cond, detail=''):
        out['checks'].append({'name': nm, 'ok': bool(cond), 'detail': str(detail)[:400]})
        print(('PASS ' if cond else 'FAIL ') + nm + ((' :: ' + str(detail)[:300]) if detail and not cond else ''), flush=True)

    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-extensions'])
    ctx = b.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    # 소프트웨어 WebGL 렌더 부하 제거 — 상태·UI 검증에는 영향 없음(드로우 콜만 no-op)
    ctx.add_init_script("""(() => { for (const P of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) { if (!P) continue; for (const m of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) { if (typeof P.prototype[m] === 'function') { try { P.prototype[m] = function(){}; } catch(e){} } } } })();""")
    pg = ctx.new_page()
    pg.set_default_timeout(60000)
    pg.set_default_navigation_timeout(120000)
    pg.route('**/*.{mp4,mp3,webm,ogg,glb,gltf}', lambda r: r.abort())
    # 이미지(텍스처)도 1×1 PNG 로 대체 — 소프트웨어 WebGL·저사양 호스트에서 3072² WebP 디코드/업로드 비용만 덜어낸다(상태 로직 검증에는 영향 없음)
    _PNG = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082')
    pg.route('**/*.{png,jpg,jpeg,webp,gif}', lambda r: r.fulfill(status=200, content_type='image/png', body=_PNG))
    pg.on('pageerror', lambda e: out['errors'].append('PAGEERROR ' + str(e)[:240]))
    pg.on('console', lambda m: out['errors'].append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    log('boot start')
    boot(pg, base)
    log('boot done')

    # ── A. 마을: [마을] 버튼 숨김 ──
    a = pg.evaluate("""() => { const tp=document.getElementById('dgTpBtn'); const rt=document.getElementById('dungeon'); const cs=tp?getComputedStyle(tp):null;
      return { floor: rt.dataset.floor, scene: rt.dataset.scene, exists: !!tp, hidden: tp?tp.hidden:null, disp: cs?cs.display:null }; }""")
    chk('A 마을(floor 0): 상단 [마을] 귀환 버튼 숨김 (hidden + display:none)', a['floor'] == '0' and a['exists'] and a['hidden'] is True and a['disp'] == 'none', a)

    # ── B/C/D. 마을 상태 ──
    place(pg, 0, 7.3, 0.4)
    d = pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const v=d.villageV4||{}; const c=d.chokoGoddess||{}; return { v4: { spec:v.plazaSpec, counts:v.plazaCounts, townId:v.townId, townLights:v.townLights||[], fogVisible:v.fogVisible, lights:v.lights, mem:v.mem, tier:v.tier, shrine: v.shrine||null }, lights: d.lights, shader: d.shaderFx, townV43: d.townV43, choko: { atlas: c.atlas||null, glb: c.glb||null, tris: c.tris||0, visible: !!c.visible } }; }""")
    v4 = d['v4'] or {}
    pc = v4.get('counts') or {}
    chk('B 마을 v4.5 큰 실사 마을 — town_v45_large · 건물 8 · 가로등 6 · 물웅덩이 12 · 흙길 4 · 우물 1 (v4.3 광장·파란 물웅덩이 대체)',
        'v4.5' in (v4.get('spec') or '') and v4.get('townId') == 'town_v45_large' and pc.get('buildings') == 8 and pc.get('lamps') == 6 and pc.get('puddles') == 12 and pc.get('roads') == 4 and pc.get('well') == 1, {'spec': v4.get('spec'), 'id': v4.get('townId'), 'counts': pc})
    tl = v4.get('townLights') or []
    tl_on = sorted(x.get('kind') for x in tl if x.get('on'))
    if mobile:
        chk('B 모바일 포인트라이트 예산 — campfire 1개만(가로등 점광 꺼짐)', tl_on == ['campfire'], tl)
    else:
        chk('B 데스크톱 포인트라이트 예산 — lampCore 3 + campfire 1', tl_on == ['campfire', 'lampCore', 'lampCore', 'lampCore'], tl)
    shr = v4.get('shrine') or {}
    chk('B-2 초코 여신 성소(신전) — 단상·기둥 4·화로 2·포인트라이트 0 · 광장 중심(0,0) · 가벼운 트라이(≤12k)',
        shr.get('id') == 'goddess_shrine_v43' and (shr.get('counts') or {}).get('columns') == 4 and (shr.get('counts') or {}).get('braziers') == 2 and (shr.get('counts') or {}).get('lights') == 0
        and abs((shr.get('pos') or [9, 9])[0]) < 0.01 and abs((shr.get('pos') or [9, 9])[1]) < 0.01 and (shr.get('stats') or {}).get('tris', 99999) <= 12000, shr)
    sh = d.get('shader') or {}
    chk('B Batch4 볼류메트릭 안개 OFF + 마을 안개 밀도 ≤ 0.003 (시야 확보)', sh.get('fogVis') is False and (d.get('lights') or {}).get('fog', 9) <= 0.003, {'shader': sh, 'lights': d.get('lights')})
    t43 = d.get('townV43') or {}
    chk('C 히어로 글로우 표시(발밑 풀·링 + 쿨 림 후광) · shadowMap OFF', t43.get('heroGlow') is True and t43.get('shadowMap') is False, t43)
    chk('C 픽셀비 상한 — 데스크톱 1.5 / 모바일 1.25', abs((t43.get('pixelRatioCap') or 0) - (1.25 if mobile else 1.5)) < 0.001 and (t43.get('dpr') or 0) <= (t43.get('pixelRatioCap') or 0) + 0.001, t43)
    if mobile:
        br = t43.get('bloomRes') or [0, 0]
        halfW = vw * 1.25 / 2
        chk('C-2 모바일 iOS 검은 깜박임 대비 — antialias OFF · preserveDrawingBuffer OFF · HalfFloat 합성 RT(FBO 완결 검증 통과) · 블룸 해상도 1/2',
            t43.get('glAntialias') is False and t43.get('glPreserve') is False and t43.get('rtHalfFloat') is True and t43.get('rtComplete') is True and t43.get('bloomActive') is True and br[0] <= halfW + 2 and br[0] > 0, {'t43': t43, 'halfW': halfW})
    else:
        chk('C-2 데스크톱 렌더 설정 — antialias ON · HalfFloat 합성 RT 유지(FBO 완결 검증 통과)',
            t43.get('glAntialias') is True and t43.get('rtHalfFloat') is True and t43.get('rtComplete') is True and t43.get('bloomActive') is True, t43)

    # ── D. 초코 여신 360° 아틀라스 ──
    def k_matches(a):
        k = a.get('k'); dg = a.get('deg')
        if k is None or dg is None: return False
        d0 = abs(((float(dg) - int(k) * 10 + 540) % 360) - 180)
        return d0 <= 5.05
    at = (d.get('choko') or {}).get('atlas') or {}
    chk('D 초코 여신 360° 아틀라스 빌보드 — loaded · cells 36 · grid 6 · 곡면 아치 45~55° · k = round(deg/10)%36',
        at.get('loaded') is True and not at.get('failed') and at.get('cells') == 36 and at.get('grid') == 6 and 44 <= (at.get('arcDeg') or 0) <= 56 and k_matches(at), at)
    chk('D 초코 여신 GLB(39k tris) 미사용 — glb.loaded=false · 아틀라스 24 tris', not ((d.get('choko') or {}).get('glb') or {}).get('loaded') and at.get('tris') == 24, d.get('choko'))
    deg1 = at.get('deg'); tgt1 = at.get('targetDeg')
    # 카메라를 크게 움직인다(광장 남쪽 → 동북쪽 끝) — 초코 여신을 보는 방위각이 크게 바뀌어 방향 셀(k)도 바뀌어야 한다
    place(pg, 15.0, 12.0, 2.4)
    at2 = pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const c=d.chokoGoddess||{}; return c.atlas||null; }""") or {}
    deg2 = at2.get('deg'); tgt2 = at2.get('targetDeg')
    moved = (tgt1 is not None and tgt2 is not None and abs(((tgt2 - tgt1 + 540) % 360) - 180) >= 10.0)
    follow = (deg2 is not None and tgt2 is not None and abs(((deg2 - tgt2 + 540) % 360) - 180) <= 2.5)
    chk('D 카메라 이동 시 방위각·방향 셀(k) 갱신 — 화면이 바뀌면 36방향 UV 도 따라 돈다',
        moved and follow and k_matches(at2) and at2.get('k') != at.get('k'), {'deg1': deg1, 'tgt1': tgt1, 'k1': at.get('k'), 'deg2': deg2, 'tgt2': tgt2, 'k2': at2.get('k')})

    # ── E. NPC [대화] 강조 ──
    place(pg, -10.8, -5.9 + 1.6, 0.1)  # v4.5 — 대장간 앵커(-10.8,-5.9)
    e1 = pg.evaluate("""() => { const v=document.getElementById('dgVillageAct'); const it=document.getElementById('dgInteract'); const lb=document.querySelector('#dgVLabels .dg-vlabel.near');
      return { near: window.__SW.dungeon.villageNear(), vactCls: v.className, vactTxt: (v.innerText||'').replace(/\\s+/g,' ').trim(), interCls: it.className, interHidden: it.hidden, interTxt: (it.innerText||'').replace(/\\s+/g,' ').trim(), nearId: lb?lb.dataset.village:null, nearCls: lb?lb.className:null }; }""")
    chk('E 대장장이(브란) 근처 — [대화] 강조: dgVillageAct.talk-near + 💬 + dgInteract.talk·태그 + .dg-vlabel.near.talk',
        e1['near'] == 'forge' and 'talk-near' in e1['vactCls'] and '대화' in e1['vactTxt'] and '🤝' not in e1['vactTxt']
        and ('talk' in e1['interCls'].split()) and not e1['interHidden'] and '대화' in e1['interTxt'] and e1['nearId'] == 'forge' and 'talk' in e1['nearCls'].split(), e1)
    place(pg, 11.2, 9.0 + 2.0, 0.1)  # v4.5 — 상인 거래소 앵커(11.2,9.0)
    e2 = pg.evaluate("""() => { const v=document.getElementById('dgVillageAct'); const it=document.getElementById('dgInteract'); const lb=document.querySelector('#dgVLabels .dg-vlabel.near');
      return { near: window.__SW.dungeon.villageNear(), vactCls: v.className, vactTxt: (v.innerText||'').replace(/\\s+/g,' ').trim(), interCls: it.className, nearCls: lb?lb.className:null }; }""")
    chk('E 상인 거래소(비대화 시설) 근처 — 대화 강조 미적용(일반 상호작용 유지)',
        e2['near'] == 'merchant' and 'talk-near' not in e2['vactCls'] and 'talk' not in e2['interCls'].split() and '대화' not in e2['vactTxt'] and e2['nearCls'] is not None and 'talk' not in e2['nearCls'].split(), e2)

    # ── G. 초코 여신 안내 말풍선 — 좌측 상단·반투명·작고 컴팩트 + [×] 닫기/[다시 열기] ──
    tut = pg.evaluate("""() => { const t=document.getElementById('dgTut'); const line=document.getElementById('dgTutLine'); const b=document.querySelector('#dgTut .dg-tut-bubble'); const mn=document.getElementById('dgTutMin');
      if (!t || t.hidden) return { hidden: true };
      const r=t.getBoundingClientRect(); const cs=getComputedStyle(b); const rr=mn?mn.getBoundingClientRect():null;
      const top = rr ? document.elementFromPoint(rr.x+rr.width/2, rr.y+rr.height/2) : null;
      return { hidden:false, left:Math.round(r.x), top:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), bg: cs.backgroundColor, font: getComputedStyle(line).fontSize, clamp: getComputedStyle(line).webkitLineClamp, minW: rr?Math.round(rr.width):0, minHit: !!(top && mn && (top===mn || mn.contains(top))), minText: mn?mn.textContent:'' }; }""")
    chk('G 초코 여신 안내 — 좌측 상단(top<270) · 컴팩트(w≤250) · 반투명(rgba alpha≤0.7) · 1~2줄 클램프',
        (not tut.get('hidden')) and tut['left'] < 260 and tut['top'] < 270 and tut['w'] <= 250 and 'rgba' in (tut.get('bg') or '') and float((tut.get('bg') or 'rgba(0,0,0,1)').rsplit(',', 1)[1].rstrip(')')) <= 0.7 and tut.get('clamp') in ('2', '1'), tut)
    chk('G 안내 [×] 닫기 버튼 — 보이고(≥18px) 히트테스트 가능', tut.get('minW', 0) >= 18 and tut.get('minHit') is True and '×' in (tut.get('minText') or ''), tut)
    # [×] 탭 → 말풍선 완전히 접힘 + 미니 아이콘만 남는다(닫힘 상태 기억)
    mr = pg.evaluate("(() => { const mn=document.getElementById('dgTutMin'); const r=mn.getBoundingClientRect(); return {cx:r.x+r.width/2, cy:r.y+r.height/2}; })()")
    if mobile:
        pg.touchscreen.tap(mr['cx'], mr['cy'])
    else:
        pg.mouse.click(mr['cx'], mr['cy'])
    pg.wait_for_timeout(250)
    min1 = pg.evaluate("""() => { const t=document.getElementById('dgTut'); const ro=document.getElementById('dgTutReopen'); const b=document.querySelector('#dgTut .dg-tut-bubble'); let ls=null; try { ls=localStorage.getItem('dg.tutMin'); } catch(e){}
      const rr=ro?ro.getBoundingClientRect():null; return { isMin: t.classList.contains('is-min'), bubbleShown: !!(b && b.offsetParent), reopenShown: !!(ro && ro.offsetParent), reopenW: rr?Math.round(rr.width):0, ls }; }""")
    chk('G [×] 탭 — 말풍선 완전히 접힘 · 미니 아이콘만 표시 · 닫힘 상태 저장(localStorage dg.tutMin=1)',
        min1['isMin'] is True and min1['bubbleShown'] is False and min1['reopenShown'] is True and min1['reopenW'] >= 28 and min1['ls'] == '1', min1)
    rr2 = pg.evaluate("(() => { const ro=document.getElementById('dgTutReopen'); const r=ro.getBoundingClientRect(); return {cx:r.x+r.width/2, cy:r.y+r.height/2}; })()")
    if mobile:
        pg.touchscreen.tap(rr2['cx'], rr2['cy'])
    else:
        pg.mouse.click(rr2['cx'], rr2['cy'])
    pg.wait_for_timeout(250)
    min2 = pg.evaluate("(() => { const t=document.getElementById('dgTut'); const b=document.querySelector('#dgTut .dg-tut-bubble'); let ls=null; try { ls=localStorage.getItem('dg.tutMin'); } catch(e){} return { isMin: t.classList.contains('is-min'), bubbleShown: !!(b && b.offsetParent), ls, hidden: t.hidden }; })()")
    chk('G 미니 아이콘 탭 — 안내 다시 펼침 · 저장 해제', min2['isMin'] is False and min2['bubbleShown'] is True and min2['ls'] is None, min2)

    # ── H. 상단 메뉴 터치 응답 — ::after 히트박스 확장(±6px) + 연속 터치 열고 닫기 ──
    hb = pg.evaluate("""() => { const out={}; const sels=['inventory','guild','adventure','settings','actmap'];
      for (const k of sels) { const el=document.querySelector('.dg-topbar [data-dg='+k+']'); if(!el){ out[k]={missing:true}; continue; }
        const r=el.getBoundingClientRect(); const cx=r.x+r.width/2, cy=r.y+r.height/2;
        const inside=(x,y)=>{ const t=document.elementFromPoint(x,y); return !!(t && (t===el || el.contains(t))); };
        const af=getComputedStyle(el,'::after');
        out[k]={ x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), cx, cy,
          hitC: inside(cx,cy), hitUp: inside(cx, cy-8), hitDn: inside(cx, cy+8), afterContent: af.content, afterH: af.height }; }
      return out; }""")
    chk(('H 상단 메뉴 버튼 — 중심·위아래 ±8px 모두 버튼이 받도록 투명 히트박스(::after) 확장' if mobile else 'H 상단 메뉴 버튼 — 중심·위아래 ±8px 히트테스트 모두 버튼'),
        all((not v.get('missing')) and v.get('hitC') and v.get('hitUp') and v.get('hitDn') and ((not mobile) or v.get('afterContent') not in (None, 'none')) for v in hb.values()), hb)
    seq = [('inventory', 'drawer', 'equip'), ('guild', 'drawer', 'guild'), ('adventure', 'drawer', 'adventure'), ('settings', 'sheet', None), ('actmap', 'modal', None)]
    seq_out = []
    seq_ok = True
    for key, kind, tab in seq:
        r0 = hb.get(key) or {}
        if mobile:
            pg.touchscreen.tap(r0.get('cx', 0), r0.get('cy', 0))
        else:
            pg.mouse.click(r0.get('cx', 0), r0.get('cy', 0))
        pg.wait_for_timeout(180)
        st = pg.evaluate("""(kind) => { const sh=document.getElementById('sheet'); const dr=document.getElementById('dgDrawer'); const md=document.getElementById('dgModal');
          if (kind==='drawer') return { open: dr && !dr.hidden, tab: dr ? (dr.dataset.tab||null) : null };
          if (kind==='sheet') return { open: sh && !sh.hidden };
          return { open: md && !md.hidden }; }""", kind)
        ok = bool(st.get('open')) and (tab is None or st.get('tab') == tab)
        seq_out.append({'key': key, 'ok': ok, 'state': st})
        seq_ok = seq_ok and ok
        pg.keyboard.press('Escape'); pg.wait_for_timeout(160)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(120)
    chk('H 상단 메뉴 연속 터치 — [장비]·[길드]·[모험] 드로어 · [설정] 시트 · [액트 지도] 모달 차례로 열림', seq_ok, seq_out)

    # ── A-2. 야외 필드에서는 [마을] 버튼이 다시 보인다 ──
    pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_ENTER_FIELD', act: 0 })")
    pg.wait_for_timeout(900)
    skip_overlays(pg)
    a2 = pg.evaluate("""() => { const tp=document.getElementById('dgTpBtn'); const rt=document.getElementById('dungeon'); const cs=tp?getComputedStyle(tp):null; return { floor: rt.dataset.floor, scene: rt.dataset.scene, hidden: tp?tp.hidden:null, disp: cs?cs.display:null }; }""")
    chk('A-2 야외 필드(floor ≠ 0) — [마을] 귀환 버튼 다시 표시(hidden=false · display≠none)', a2['floor'] != '0' and a2['hidden'] is False and a2['disp'] != 'none', a2)

    errs = [e for e in out['errors'] if 'AudioContext' not in e and 'net::ERR_FAILED' not in e and 'ERR_ABORTED' not in e]
    chk('F 콘솔·페이지 에러 0', len(errs) == 0, errs[:5])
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
            print(json.dumps(bad, ensure_ascii=False, indent=1)[:2000])
    print('TOTAL', 'PASS' if all_ok else 'FAIL', sum(1 for r in results for c in r['checks'] if c['ok']), '/', sum(len(r['checks']) for r in results))
    sys.exit(0 if all_ok else 1)


if __name__ == '__main__':
    main()
