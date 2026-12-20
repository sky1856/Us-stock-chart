#!/usr/bin/env python3
"""마을 v4.3 폴리시 실화면 회귀 검증 — 원화풍 물웅덩이 · 성벽 안개 · 시인성/최적화 · [마을] 버튼 숨김 · NPC [대화] 강조 · 360° 아틀라스 여신.

검증 항목
 A. 마을(floor 0): 상단 [마을] 귀환 버튼 숨김(hidden + display:none) / 야외 필드 진입 시 표시
 B. 광장 v4.3: 물웅덩이 16(수채 그림 텍스처) + 글린트 16 · 성벽 안개 4겹+구름 2 · Batch4 볼류메트릭 안개 OFF · 안개 밀도 완화
 C. 시인성·최적화: 히어로 글로우(발밑 풀·링 + 쿨 림 후광) 표시 · shadowMap OFF · 픽셀비 상한(데스크톱 1.5 / 모바일 1.25)
 D. 초코 여신 360° 아틀라스 빌보드: loaded · 36방향 · 곡면 아치 45~55° · k = round(deg/10)%36 · 카메라 이동 시 방향 전환 · glb.loaded=false
 E. NPC [대화] 강조: 대장장이(브란) 근처 → dgVillageAct.talk-near · dgInteract.talk·'💬 대화' 태그 · .dg-vlabel.near.talk / 거래소(비대화) 근처는 미적용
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
        pg.evaluate("document.querySelector('.cs-sprite[data-class=warrior][data-gender=M]').click()")
        pg.wait_for_timeout(200)
        pg.evaluate("() => { const i=document.getElementById('csNameInput'); i.value='아셀'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        pg.evaluate("document.getElementById('csStart').click()")
        pg.wait_for_timeout(2400)
    for _ in range(3):
        skip_overlays(pg)
        pg.wait_for_timeout(350)
    pg.evaluate("(() => { const b=document.querySelector('[data-dg-rotate-keep]'); const r=document.getElementById('dgRotate'); if (r && !r.hidden && b) b.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("(() => { const ts=document.querySelector('.dg-tut-skip'); if (ts && ts.offsetParent !== null) ts.click(); })()")
    pg.wait_for_timeout(300)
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
    d = pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const v=d.villageV4||{}; const c=d.chokoGoddess||{}; return { v4: { spec:v.plazaSpec, counts:v.plazaCounts, fogVisible:v.fogVisible, lights:v.lights, mem:v.mem, tier:v.tier }, lights: d.lights, shader: d.shaderFx, townV43: d.townV43, choko: { atlas: c.atlas||null, glb: c.glb||null, tris: c.tris||0, visible: !!c.visible } }; }""")
    v4 = d['v4'] or {}
    pc = v4.get('counts') or {}
    chk('B 광장 v4.3 — 물웅덩이 16 + 글린트 16 · 수채 원화풍 그림 텍스처(v4.3 spec)',
        'v4.3' in (v4.get('spec') or '') and pc.get('puddles') == 16 and pc.get('puddleGlints') == 16, {'spec': v4.get('spec'), 'counts': pc})
    if mobile:
        chk('B 모바일 — 성벽 안개 숨김(모바일 티어) · 물웅덩이/글린트 유지', v4.get('fogVisible') is False and pc.get('puddles') == 16, v4)
    else:
        chk('B 데스크톱 — 원경 성벽 층진 안개 4겹 + 구름 2 표시(fogVisible true)', v4.get('fogVisible') is True and pc.get('fogLayers') == 4 and pc.get('fogPuffs') == 2, pc)
    sh = d.get('shader') or {}
    chk('B Batch4 볼류메트릭 안개 OFF + 마을 안개 밀도 ≤ 0.003 (시야 확보)', sh.get('fogVis') is False and (d.get('lights') or {}).get('fog', 9) <= 0.003, {'shader': sh, 'lights': d.get('lights')})
    t43 = d.get('townV43') or {}
    chk('C 히어로 글로우 표시(발밑 풀·링 + 쿨 림 후광) · shadowMap OFF', t43.get('heroGlow') is True and t43.get('shadowMap') is False, t43)
    chk('C 픽셀비 상한 — 데스크톱 1.5 / 모바일 1.25', abs((t43.get('pixelRatioCap') or 0) - (1.25 if mobile else 1.5)) < 0.001 and (t43.get('dpr') or 0) <= (t43.get('pixelRatioCap') or 0) + 0.001, t43)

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
    place(pg, 16.0, -12.0, 2.4)
    at2 = pg.evaluate("""() => { const d=window.__SW.dungeon.debug(); const c=d.chokoGoddess||{}; return c.atlas||null; }""") or {}
    deg2 = at2.get('deg'); tgt2 = at2.get('targetDeg')
    moved = (tgt1 is not None and tgt2 is not None and abs(((tgt2 - tgt1 + 540) % 360) - 180) >= 10.0)
    follow = (deg2 is not None and tgt2 is not None and abs(((deg2 - tgt2 + 540) % 360) - 180) <= 2.5)
    chk('D 카메라 이동 시 방위각·방향 셀(k) 갱신 — 화면이 바뀌면 36방향 UV 도 따라 돈다',
        moved and follow and k_matches(at2) and at2.get('k') != at.get('k'), {'deg1': deg1, 'tgt1': tgt1, 'k1': at.get('k'), 'deg2': deg2, 'tgt2': tgt2, 'k2': at2.get('k')})

    # ── E. NPC [대화] 강조 ──
    place(pg, -12.35, -5.85 + 2.3, 0.1)
    e1 = pg.evaluate("""() => { const v=document.getElementById('dgVillageAct'); const it=document.getElementById('dgInteract'); const lb=document.querySelector('#dgVLabels .dg-vlabel.near');
      return { near: window.__SW.dungeon.villageNear(), vactCls: v.className, vactTxt: (v.innerText||'').replace(/\\s+/g,' ').trim(), interCls: it.className, interHidden: it.hidden, interTxt: (it.innerText||'').replace(/\\s+/g,' ').trim(), nearId: lb?lb.dataset.village:null, nearCls: lb?lb.className:null }; }""")
    chk('E 대장장이(브란) 근처 — [대화] 강조: dgVillageAct.talk-near + 💬 + dgInteract.talk·태그 + .dg-vlabel.near.talk',
        e1['near'] == 'forge' and 'talk-near' in e1['vactCls'] and '대화' in e1['vactTxt'] and '🤝' not in e1['vactTxt']
        and ('talk' in e1['interCls'].split()) and not e1['interHidden'] and '대화' in e1['interTxt'] and e1['nearId'] == 'forge' and 'talk' in e1['nearCls'].split(), e1)
    place(pg, 13.65, 5.85 + 2.4, 0.1)
    e2 = pg.evaluate("""() => { const v=document.getElementById('dgVillageAct'); const it=document.getElementById('dgInteract'); const lb=document.querySelector('#dgVLabels .dg-vlabel.near');
      return { near: window.__SW.dungeon.villageNear(), vactCls: v.className, vactTxt: (v.innerText||'').replace(/\\s+/g,' ').trim(), interCls: it.className, nearCls: lb?lb.className:null }; }""")
    chk('E 상인 거래소(비대화 시설) 근처 — 대화 강조 미적용(일반 상호작용 유지)',
        e2['near'] == 'merchant' and 'talk-near' not in e2['vactCls'] and 'talk' not in e2['interCls'].split() and '대화' not in e2['vactTxt'] and e2['nearCls'] is not None and 'talk' not in e2['nearCls'].split(), e2)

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
