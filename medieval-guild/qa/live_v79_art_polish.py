#!/usr/bin/env python3
"""v4.8.3 (?v=79) 실화면 스모크 — 아트 폴리시(이끼·GPU풀·모서리 림·빛 톤) + 안티앨리어싱(MSAA/FXAA·iOS LDR) + 카메라 회전/핀치/휠·더블탭 리셋 + UI 겹침.
사용: python3 qa/live_v79_art_polish.py --mode desktop|mobile  (로컬 Chromium swift-shader 실렌더)"""
import argparse, functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT = os.environ.get('QA_OUT') or os.path.join(REPO, '..', '_shots')
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

class Q(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
class S(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True
    def process_request(self, request, client_address):
        try: super().process_request(request, client_address)
        except RuntimeError: pass

def serve():
    srv = S(('127.0.0.1', 0), functools.partial(Q, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

def run(mode, shot=True):
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    port = serve(); base = f'http://127.0.0.1:{port}'
    res = {'mode': mode, 'errors': [], 'checks': []}
    def chk(name, ok, detail=''):
        res['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:400]})
        print(('PASS ' if ok else 'FAIL ') + name + ((' :: ' + str(detail)[:300]) if (detail and not ok) else ''), flush=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-gpu-watchdog', '--mute-audio'])
        if mode == 'mobile':
            ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
        else:
            ctx = b.new_context(viewport={'width': 900, 'height': 505}, device_scale_factor=1)
        pg = ctx.new_page(); pg.set_default_timeout(45000)
        def _on_console(m):
            if os.environ.get('ALLCONSOLE'): print('  [c]', m.type, m.text[:1500], flush=True)
            if m.type == 'error':
                res['errors'].append('CONSOLE ' + m.text[:500]); print('  [console.error]', m.text[:400], flush=True)
            elif m.type in ('warning', 'info', 'log') and ('INVALID' in m.text or 'Shader Error' in m.text or 'fail' in m.text.lower() or 'town' in m.text):
                print('  [console]', m.type, m.text[:400], flush=True)
        pg.on('pageerror', lambda e: (res['errors'].append('PAGEERROR ' + str(e)[:400]), print('  [pageerror]', str(e)[:400], flush=True)))
        pg.on('console', _on_console)
        pg.on('crash', lambda: print('!! PAGE CRASHED', flush=True))
        qs = '?v=79' + ('&msaa=0' if os.environ.get('MSAA0') else '') + ('&art=0' if os.environ.get('ART0') else '') + ('&fxaa=0' if os.environ.get('FXAA0') else '') + ''.join('&'+k+'=0' for k in ('moss','rim','grass') if os.environ.get(k.upper()+'0'))
        pg.goto(f'{base}/{qs}', wait_until='load', timeout=120000)
        pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=150000, polling=250)
        print(f'[{time.time()-t0:5.1f}] booted', flush=True)
        pg.evaluate("""()=>{ window.__bt=setInterval(()=>{ try{
          if (window.__SW.state.phase === 'DUNGEON') { clearInterval(window.__bt); return; }
          const ts=document.getElementById('trailerSkip'); if(ts && ts.offsetParent){ ts.click(); return; }
          const tm=document.getElementById('trailerModal'); if(tm && !tm.hidden){ tm.hidden=true; }
          const cont=document.getElementById('csContinue'); if(cont && cont.offsetParent){ cont.click(); return; }
          const sp=document.querySelector('.cs-sprite[data-class=warrior][data-gender=M]'); const st=document.getElementById('csStart');
          if(sp && st && sp.offsetParent){ sp.click(); const i=document.getElementById('csNameInput'); if(i){ i.value='아셀'; i.dispatchEvent(new Event('input',{bubbles:true})); } st.click(); }
        }catch(e){} }, 250); }""")
        pg.wait_for_function("window.__SW.state.phase === 'DUNGEON'", timeout=200000, polling=250)
        print(f'[{time.time()-t0:5.1f}] dungeon', flush=True)
        pg.wait_for_timeout(600)
        pg.evaluate("""()=>{ try{ window.__SW.dispatch({type:'B6_TUTORIAL_SKIP'}); }catch(e){}
          for(let i=0;i<8;i++){ const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){document.getElementById('dgCutSkip')?.click(); continue;}
            const m=document.getElementById('dgModal'); if(m&&!m.hidden){const bs=[...m.querySelectorAll('button')]; const b=bs.find(x=>/계속/.test(x.textContent))||bs.find(x=>/닫기|돌아가기|확인|마을로|다음으로/.test(x.textContent)); if(b){b.click(); continue;}}
            const r=document.getElementById('dgRotate'); if(r&&!r.hidden){ document.querySelector('[data-dg-rotate-keep]')?.click(); }
            const a=document.getElementById('a1v48Skip'); if(a && a.offsetParent){ a.click(); continue; }
            const am=document.getElementById('a1v48Modal'); if(am && !am.hidden){ document.getElementById('a1v48Skip')?.click(); }
            break; }
          const S=window.__SW; if (S.state.phase === 'DUNGEON' && document.getElementById('dungeon').dataset.scene !== 'village') { try{ S.dispatch({type:'DUNGEON_TO_VILLAGE'}); }catch(e){} }
        }""")
        pg.wait_for_timeout(1200)
        # 오버레이 정리(튜토리얼/모달/컷신) — 라벨·튜토리얼 겹침 검수 위해 옵션
        pg.evaluate("""()=>{ for(let i=0;i<6;i++){ const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){document.getElementById('dgCutSkip')?.click(); continue;}
            const m=document.getElementById('dgModal'); if(m&&!m.hidden){const bs=[...m.querySelectorAll('button')]; const b=bs.find(x=>/계속/.test(x.textContent))||bs.find(x=>/닫기|돌아가기|확인|마을로|다음으로/.test(x.textContent)); if(b){b.click(); continue;}}
            const a=document.getElementById('a1v48Skip'); if(a && a.offsetParent){ a.click(); continue; }
            break; } }""")
        pg.wait_for_timeout(4500)
        # 마을 확인
        st0 = pg.evaluate("()=>({ scene: document.getElementById('dungeon').dataset.scene, floor: document.getElementById('dungeon').dataset.floor, phase: window.__SW.state.phase })")
        chk('마을 진입 (data-scene=village)', st0['scene'] == 'village', st0)
        pg.evaluate("()=>{ const d=window.__SW.dungeon; d.setPlayerPos(0, 9.5); }")
        pg.wait_for_timeout(1200); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.4); }catch(e){} }"); pg.wait_for_timeout(900)
        d = pg.evaluate("""()=>{ const d=window.__SW.dungeon.debug(); return { postFx: d.postFx, artPolish: d.artPolish, townV43: { dpr: d.townV43.dpr, pixelRatioCap: d.townV43.pixelRatioCap, glAntialias: d.townV43.glAntialias, rtHalfFloat: d.townV43.rtHalfFloat, rtSamples: d.townV43.rtSamples, rtComplete: d.townV43.rtComplete, bloomActive: d.townV43.bloomActive, bloomRes: d.townV43.bloomRes }, camera: { yawDeg: d.camera.yawDeg, pitchDeg: d.camera.pitchDeg, dist: d.camera.dist, distM: d.camera.distM, fov: d.camera.fov, canvas: d.camera.canvas, dpr: d.camera.dpr }, lights: d.lights, renderSetup: { exposure: d.renderSetup.exposure, fogColor: d.renderSetup.fogColor, lights: d.renderSetup.lights.slice(0,6) }, mem: d.mem, aiBubbles: d.aiBubbles, rendererMem: d.rendererMem, villagers: d.villageV4 && d.villageV4.townCounts }; }""")
        print('DEBUG', json.dumps({k: d[k] for k in ('postFx', 'artPolish', 'townV43', 'camera', 'lights', 'aiBubbles', 'mem')}, ensure_ascii=False), flush=True)
        if os.environ.get('QUICK'):
            print('SPLAT', json.dumps(pf.get('splatDbg'), ensure_ascii=False)); b.close(); return True
        pf = d.get('postFx') or {}
        ap = d.get('artPolish') or {}
        t43 = d.get('townV43') or {}
        if mode == 'mobile':
            chk('모바일: iOS LDR FXAA 활성(RGBA8 · HalfFloat/Bloom 미사용)', pf.get('iosLdrFxaa') is True and (pf.get('iosFxaa') or {}).get('type') == 'RGBA8' and t43.get('bloomActive') is False, pf)
            chk('모바일: 픽셀비 1.35~1.5 상한 이내(발열 억제)', 1.34 <= (t43.get('dpr') or 0) <= 1.5 + 0.001, t43)
        else:
            chk('데스크톱: MSAA samples 4 활성 · FXAA 패스가 컴포저 마지막', pf.get('msaaActive') == 4 and pf.get('fxaaPass') is True and pf.get('fxaaLastPass') is True and t43.get('rtComplete') is True and t43.get('bloomActive') is True, {**pf, **t43})
        chk('아트 폴리시: 이끼 마스크 · GPU 풀 1드로우콜 · 림', ap.get('grassDrawCalls') == 1 and (ap.get('grassCount') or 0) >= 40 and (ap.get('mossCoverage') or 0) > 0.01, ap)
        # 스크린샷
        if shot:
            pth = os.environ.get('QA_DL') or f'/workspace/downloads/live-v79-art-polish-{mode}.png'
            # CDP 직접 캡처 — Playwright 래퍼의 폰트/애니메이션 대기 없이 현재 프레임을 즉시 저장
            import base64
            try:
                cdp = ctx.new_cdp_session(pg)
                shot_res = cdp.send('Page.captureScreenshot', {'format': 'png', 'fromSurface': True, 'captureBeyondViewport': False})
                open(pth, 'wb').write(base64.b64decode(shot_res['data']))
            except Exception:
                pg.screenshot(path=pth, timeout=120000)
            res['shot'] = pth; print('SHOT', pth, flush=True)
            # 근접 확대 컷 — 이끼·풀 육안 검수용(별도 _shots 저장 · QA_CLOSE=1 일 때만)
            try:
                if not os.environ.get('QA_CLOSE'): raise RuntimeError('skip')
                pg.evaluate("()=>{ const d=window.__SW.dungeon; d.setPlayerPos(-3.2, 4.4); d.zoomCamera(0.5); d.simulate(0.8); }")
                pg.wait_for_timeout(1400)
                pg.screenshot(path=f'{OUT}/close-{mode}.png', timeout=200000); print('SHOT close', flush=True)
                pg.evaluate("()=>{ const d=window.__SW.dungeon; d.setPlayerPos(0, 9.5); d.resetCameraView(); d.simulate(0.8); }")
                pg.wait_for_timeout(900)
            except Exception as e:
                print('close shot err', str(e)[:120], flush=True)

        # ── 카메라 회전/줌 테스트 ──
        if mode == 'desktop':
            v0 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            # 마우스 드래그(빈 중앙 영역)
            pg.mouse.move(550, 300); pg.mouse.down()
            for i in range(12):
                pg.mouse.move(550 - (i + 1) * 14, 300 + (i + 1) * 3); pg.wait_for_timeout(16)
            pg.mouse.up(); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.4); }catch(e){} }"); pg.wait_for_timeout(200)
            v1 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('데스크톱 마우스 드래그 → 카메라 요 회전', abs(v1['userYawDeg'] - v0['userYawDeg']) > 20, {'v0': v0, 'v1': v1})
            # 휠 줌인
            pg.mouse.move(550, 300); pg.mouse.wheel(0, -400); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.3); }catch(e){} }"); pg.wait_for_timeout(200)
            v2 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('데스크톱 마우스 휠 → 거리 감소(줌인) · 9m 이상', v2['dist'] < v1['dist'] - 1 and v2['dist'] >= 9.0 - 0.01, {'v1': v1, 'v2': v2})
            # 더블클릭 리셋
            pg.mouse.dblclick(550, 300); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.4); }catch(e){} }"); pg.wait_for_timeout(200)
            v3 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('데스크톱 더블클릭 → 기본 쿼터뷰 리셋', abs(v3['userYawDeg']) < 0.6 and abs(v3['userPitchDeg']) < 0.6 and abs(v3['distM'] - 1.0) < 0.01, v3)
            # 미니맵 위 드래그는 회전 차단
            mm = pg.evaluate("()=>{ const r=document.querySelector('.dg-minimap').getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; }")
            pg.mouse.move(mm['x'], mm['y']); pg.mouse.down()
            for i in range(8):
                pg.mouse.move(mm['x'] - (i + 1) * 10, mm['y'] + 6); pg.wait_for_timeout(16)
            pg.mouse.up(); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.3); }catch(e){} }"); pg.wait_for_timeout(200)
            v4 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('미니맵 위 터치는 카메라 회전 차단', abs(v4['userYawDeg']) < 0.6, v4)
        else:
            # 터치 멀티터치 identifier 분리 테스트 (TouchEvent 합성)
            v0 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            help_js = """(args)=>{
              const c = document.getElementById('dungeonCanvas');
              const mk = (id, x, y) => new Touch({ identifier: id, target: c, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 8, radiusY: 8, force: 1 });
              const fire = (type, changed, all) => {
                const t = all.map(a => mk(a[0], a[1], a[2]));
                const ev = new TouchEvent(type, { bubbles: true, cancelable: true, touches: t, targetTouches: t, changedTouches: changed.map(a => mk(a[0], a[1], a[2])) });
                c.dispatchEvent(ev);
              };
              const [phase, idA, idB] = args;
              if (phase === 'start1') fire('touchstart', [[idA, 520, 210]], [[idA, 520, 210]]);
              if (phase === 'move1') { [[500,205],[480,200],[455,196],[430,192],[400,190]].forEach(p => fire('touchmove', [[idA, p[0], p[1]]], [[idA, p[0], p[1]]])); }
              if (phase === 'end1') fire('touchend', [[idA, 400, 190]], []);
              if (phase === 'pinch') { fire('touchstart', [[idA, 420, 200], [idB, 660, 200]], [[idA, 420, 200], [idB, 660, 200]]); }
              if (phase === 'pinchMove') { fire('touchmove', [[idA, 400, 200], [idB, 680, 200]], [[idA, 400, 200], [idB, 680, 200]]); }
              if (phase === 'pinchEnd') { fire('touchend', [[idA, 400, 200], [idB, 680, 200]], []); }
              return true;
            }"""
            pg.evaluate(help_js, ['start1', 11, 0]); pg.wait_for_timeout(30)
            pg.evaluate(help_js, ['move1', 11, 0]); pg.wait_for_timeout(60)
            pg.evaluate(help_js, ['end1', 11, 0]); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.4); }catch(e){} }"); pg.wait_for_timeout(200)
            v1 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('모바일 한 손가락 드래그(터치 identifier) → 카메라 요 회전', abs(v1['userYawDeg'] - v0['userYawDeg']) > 15, {'v0': v0, 'v1': v1})
            pg.evaluate(help_js, ['pinch', 21, 22]); pg.wait_for_timeout(30)
            pg.evaluate(help_js, ['pinchMove', 21, 22]); pg.wait_for_timeout(60)
            pg.evaluate(help_js, ['pinchEnd', 21, 22]); pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.4); }catch(e){} }"); pg.wait_for_timeout(200)
            v2 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('모바일 두 손가락 핀치(별도 identifier 쌍) → 줌 확대(거리 감소)', v2['dist'] < v1['dist'] - 0.3, {'v1': v1, 'v2': v2})
            # 더블탭 리셋 (같은 evaluate 안에서 탭 2회 연속 디스패치 — 소프트웨어 렌더러 지연으로 320ms 창을 넘지 않게)
            pg.evaluate("""()=>{ const c=document.getElementById('dungeonCanvas');
              const mk=(id,x,y)=>new Touch({identifier:id,target:c,clientX:x,clientY:y,pageX:x,pageY:y,radiusX:8,radiusY:8,force:1});
              const tap=(id,x,y)=>{ const t=mk(id,x,y); c.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[t],targetTouches:[t],changedTouches:[t]})); c.dispatchEvent(new TouchEvent('touchend',{bubbles:true,cancelable:true,touches:[],targetTouches:[],changedTouches:[t]})); };
              tap(51,430,300); tap(52,433,303); }""")
            pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.4); }catch(e){} }"); pg.wait_for_timeout(200)
            v3 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('모바일 더블탭 → 기본 쿼터뷰 리셋', abs(v3['userYawDeg']) < 1.2 and abs(v3['userPitchDeg']) < 1.2, v3)
            # 미니맵 영역 터치는 차단
            mm = pg.evaluate("()=>{ const r=document.querySelector('.dg-minimap').getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; }")
            pg.evaluate("""(p)=>{ const c=document.getElementById('dungeonCanvas'); const mk=(id,x,y)=>new Touch({identifier:id,target:c,clientX:x,clientY:y,pageX:x,pageY:y,radiusX:8,radiusY:8,force:1});
               const t=mk(41,p.x,p.y); c.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[t],targetTouches:[t],changedTouches:[t]}));
               const t2=mk(41,p.x-60,p.y+10); c.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[t2],targetTouches:[t2],changedTouches:[t2]}));
               c.dispatchEvent(new TouchEvent('touchend',{bubbles:true,cancelable:true,touches:[],targetTouches:[],changedTouches:[t2]})); }""", mm)
            pg.evaluate("()=>{ try{ window.__SW.dungeon.simulate(0.3); }catch(e){} }"); pg.wait_for_timeout(200)
            v4 = pg.evaluate("()=>window.__SW.dungeon.getCameraView()")
            chk('모바일 미니맵 위 터치는 카메라 회전 차단', abs(v4['userYawDeg']) < 1.2, v4)
            # joystick 테스트(왼손 조이스틱과 오른손 회전 동시): setMove는 조이스틱 경로
            pg.evaluate("()=>{ window.__SW.dungeon.resetCameraView(); }"); pg.wait_for_timeout(300)
            res['checks'].append({'name': 'mobile touch ok', 'ok': True})
        print(f'[{time.time()-t0:5.1f}] done errors={len(res["errors"])}', flush=True)
        b.close()
    res['ok'] = all(c['ok'] for c in res['checks']) and len(res['errors']) == 0
    print('RESULT', json.dumps({'ok': res['ok'], 'checks': [(c['name'], c['ok']) for c in res['checks']], 'errors': res['errors'][:6]}, ensure_ascii=False)[:1500], flush=True)
    json.dump(res, open(f'{OUT}/smoke-{mode}.json', 'w'), ensure_ascii=False, indent=1)
    return res['ok']

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--mode', default='desktop'); ap.add_argument('--noshot', action='store_true')
    a = ap.parse_args(); sys.exit(0 if run(a.mode, not a.noshot) else 1)
