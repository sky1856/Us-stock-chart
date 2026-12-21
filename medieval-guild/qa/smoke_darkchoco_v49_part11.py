#!/usr/bin/env python3
"""《다크 솔트》 다크초코 3D 엔진 v4.9.9 (차기 11탄) — Playwright + 실제 three.js r147 WebGL2 실렌더 스모크 1컷.

  python3 medieval-guild/qa/smoke_darkchoco_v49_part11.py \\
      [--shot /workspace/downloads/darkchoco-v49-part11.png]

qa/v49_part11_preview.html 을 열어 r147(tools/darkchoco-v4/vendor/three.min.js) WebGL2 로
  · ① EdgeBevelSoftenerV49 — 일반 대조군 vs stone(성벽 석조)·plaster(회벽 가옥)·iron(대장간 철물) dFdx/dFdy 곡률 베벨 하이라이트 + 미세 소프트닝
  · ② PainterlyToneColorV49 — 일반 대조군 vs dawn·dusk·amber_hearth·misty_arden 감성 화법 색온도·LUT
  · ③ MobileLiteFXAAV49 — 왼쪽 FXAA 없음 vs 오른쪽 1패스 FXAA 3.11 + 미세 적응형 선명화 (대각선 지붕·첨탑·실루엣)
  · ④ 통합 — stone 베벨 + amber_hearth 감성 화법 + crisp 초경량 FXAA (아르덴 마을 모퉁이)
을 1920×1080 한 장으로 렌더·저장하고 검증한다.
  · 콘솔/페이지 에러 0 · GL 에러 0 · 셰이더 프로그램 진단 0 · three REVISION "147" · WebGL2
  · bevel: 3매니저 attached 3(벽·기둥·지붕) · compiled ≥1 · drawCalls 0 · textures 0 · mappedUniforms 7 · plain 0 · toggle diff · 호흡 모션 · 프리셋 교체 diff
  · tone: 4매니저 attached 5 · compiled ≥1 · drawCalls 0 · textures 0 · mappedUniforms 7 · plain 0 · toggle diff · 하이라이트 웜 증가 / 그림자 쿨 증가 / 채도 절제 · 펄스 모션 · 프리셋 교체 diff
  · fxaa: RT 1장 480×540 · UnsignedByte 기본 · ShaderMaterial NoBlending · 평면 대조(disabled diff≈0) · FXAA diff · 계단 에너지 감소 · 외곽 대비 유지 · 프리셋 교체 · halfFloat:true → HalfFloatType(1016)
  · combined: 세 모듈 토글 각각 diff · matKeys 모두 패치 · dispose 후 전 재질 원복·대조군 미패치·RT/쿼드 해제·8보고서 멱등
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))  # medieval-guild/


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shot', default='/workspace/downloads/darkchoco-v49-part11.png')
    ap.add_argument('--width', type=int, default=1920)
    ap.add_argument('--height', type=int, default=1080)
    ap.add_argument('--timeout', type=int, default=300)
    args = ap.parse_args()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--renderer-process-limit=1'])
        ctx = browser.new_context(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:800]))
        page.on('console', lambda m: console_errors.append(m.text[:800]) if m.type == 'error' else None)
        page.goto(f'{base}/qa/v49_part11_preview.html', wait_until='load', timeout=120000)
        page.wait_for_function('window.__V49 && (window.__V49.ready || window.__V49.error)', timeout=args.timeout * 1000, polling=120)
        err = page.evaluate('window.__V49.error')
        if err:
            print('BOOT ERROR:', err[:6000])
            browser.close()
            srv.shutdown()
            return 1
        info = page.evaluate('window.__V49.info')
        print('INFO', json.dumps({k: v for k, v in info.items() if k != 'cells'}, ensure_ascii=False))
        print('BEVEL_INFO', json.dumps({
            'matKeys': info['cells']['bevel']['matKeys'],
            'rois': {k: v['stats'] for k, v in info['cells']['bevel']['rois'].items()},
            'managers': {k: {'state': {kk: v['state'][kk] for kk in ('preset', 'edgeGain', 'intensity', 'enabled', 'time', 'attached', 'compiled')}, 'stats': v['stats']} for k, v in info['cells']['bevel']['managers'].items()},
        }, ensure_ascii=False))
        print('TONE_INFO', json.dumps({
            'matKeys': info['cells']['tone']['matKeys'],
            'rois': {k: {'stats': v['stats'], 'tone': v['tone']} for k, v in info['cells']['tone']['rois'].items()},
            'managers': {k: {'state': {kk: v['state'][kk] for kk in ('preset', 'saturation', 'warmStrength', 'coolStrength', 'veilStrength', 'enabled', 'time', 'attached', 'compiled')}, 'stats': v['stats']} for k, v in info['cells']['tone']['managers'].items()},
        }, ensure_ascii=False))
        print('FXAA_INFO', json.dumps({
            'raw': info['cells']['fxaa']['raw'], 'fxaa': info['cells']['fxaa']['fxaa'],
            'rt': info['cells']['fxaa']['rt'], 'material': info['cells']['fxaa']['material'],
            'state': info['cells']['fxaa']['state'], 'stats': info['cells']['fxaa']['stats'],
        }, ensure_ascii=False))
        print('COMBINED_INFO', json.dumps({
            'matKeys': info['cells']['combined']['matKeys'], 'roi': info['cells']['combined']['roi']['stats'],
            'bevel': {'state': {kk: info['cells']['combined']['bevel']['state'][kk] for kk in ('preset', 'enabled', 'attached', 'compiled')}, 'stats': info['cells']['combined']['bevel']['stats']},
            'tone': {'state': {kk: info['cells']['combined']['tone']['state'][kk] for kk in ('preset', 'enabled', 'attached', 'compiled')}, 'stats': info['cells']['combined']['tone']['stats']},
            'fxaa': {'state': {kk: info['cells']['combined']['fxaa']['state'][kk] for kk in ('preset', 'enabled', 'width', 'height', 'renders')}, 'stats': info['cells']['combined']['fxaa']['stats']},
        }, ensure_ascii=False))

        bevel_p = page.evaluate('window.__V49.probeBevel()')
        print('PROBE_BEVEL', json.dumps({k: bevel_p[k] for k in ('baseDiff', 'motion', 'stoneToIron')}, ensure_ascii=False))
        print('PROBE_BEVEL_STATS', json.dumps({k: {'on': bevel_p['onStats'][k], 'off': bevel_p['offStats'][k]} for k in bevel_p['onStats']}, ensure_ascii=False))

        tone_p = page.evaluate('window.__V49.probeTone()')
        print('PROBE_TONE', json.dumps({k: tone_p[k] for k in ('baseDiff', 'motion', 'masked', 'dawnSwap')}, ensure_ascii=False))
        print('PROBE_TONE_STATS', json.dumps({k: {'on': tone_p['onTone'][k], 'off': tone_p['offTone'][k]} for k in tone_p['onTone']}, ensure_ascii=False))

        fxaa_p = page.evaluate('window.__V49.probeFxaa()')
        print('PROBE_FXAA', json.dumps({k: fxaa_p[k] for k in ('diff', 'subDiff', 'rawAlias', 'fxAlias', 'mobileAlias', 'mobileDiff', 'toggleDisabledDiff', 'halfFloatProbe', 'rt')}, ensure_ascii=False))

        comb_p = page.evaluate('window.__V49.probeCombined()')
        print('PROBE_COMBINED', json.dumps({k: comb_p[k] for k in ('onStats', 'fxaaOff', 'toneOff', 'bevelOff')}, ensure_ascii=False))

        if args.shot:
            os.makedirs(os.path.dirname(os.path.abspath(args.shot)), exist_ok=True)
            page.evaluate('window.__V49.freeze = true')
            page.evaluate('window.__V49.renderAll()')
            page.screenshot(path=args.shot, timeout=120000)
            print('SHOT', args.shot, os.path.getsize(args.shot))
        disp = page.evaluate('window.__V49.disposeAll()')
        gl_after = page.evaluate('window.__V49._debug.renderer.getContext().getError()')
        browser.close()
    srv.shutdown()

    fails = []

    def num(d, k, default=0.0):
        v = (d or {}).get(k)
        return default if v is None else v

    def want(name, cond, detail=''):
        if not cond:
            fails.append(name + ((' :: ' + str(detail)) if detail != '' else ''))

    if errors:
        fails.append('PAGE ERRORS: %s' % errors[:3])
    if console_errors:
        fails.append('CONSOLE ERRORS: %s' % console_errors[:3])
    want('three r147', info.get('revision') == '147', info.get('revision'))
    want('webgl2', info.get('webgl2') is True)
    want('glError 0', info.get('glError') in (0, None), info.get('glError'))
    want('glError after dispose 0', gl_after in (0, None), gl_after)
    want('programDiagnostics empty', info.get('programDiagnostics') == [], info.get('programDiagnostics'))
    want('programs >= 8', (info.get('programs') or 0) >= 8, info.get('programs'))

    cells = info.get('cells') or {}
    for key in ('bevel', 'tone', 'fxaa', 'combined'):
        c = cells.get(key) or {}
        full = c.get('full') or {}
        want(key + ': cell not blank (mean>=8 std>=10)', (full.get('mean') or 0) >= 8 and (full.get('std') or 0) >= 10, full)
        want(key + ': not blown out (mean<=160)', (full.get('mean') or 0) <= 160, full)

    # ── ① bevel ──
    bv = cells.get('bevel') or {}
    bmk = bv.get('matKeys') or {}
    want('bevel matKeys: plain NOT patched · stone/plaster/iron patched (wall·pillar·roof)', bmk.get('plain') is False and bmk.get('stone') is True and bmk.get('plaster') is True and bmk.get('iron') is True, bmk)
    for key in ('stone', 'plaster', 'iron'):
        m = (bv.get('managers') or {}).get(key) or {}
        st = m.get('state') or {}
        sg = m.get('stats') or {}
        want('bevel %s: preset · attached >=3 · compiled >=1 · enabled · drawCalls 0 · lights 0 · textures 0 · mappedUniforms 9' % key,
             st.get('preset') == key and (st.get('attached') or 0) >= 3 and (st.get('compiled') or 0) >= 1 and st.get('enabled') is True
             and sg.get('drawCallsAdded') == 0 and sg.get('lightsAdded') == 0 and sg.get('textures') == 0 and sg.get('mappedUniforms') == 9 and sg.get('halfFloatUsed') is False, (st, sg))
    broi = bv.get('rois') or {}
    for k in ('plain', 'stone', 'plaster', 'iron'):
        r = broi.get(k) or {}
        want('bevel ROI %s not blank (mean>=8 std>=10)' % k, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    bbd = bevel_p.get('baseDiff') or {}
    want('bevel probe: ON/OFF diff stone>=1.0 · plaster>=0.9 · iron>=1.2 · plain 0',
         num(bbd.get('stone'), 'meanAbs') >= 1.0 and num(bbd.get('plaster'), 'meanAbs') >= 0.9 and num(bbd.get('iron'), 'meanAbs') >= 1.2 and num(bbd.get('plain'), 'meanAbs') < 0.3,
         {k: (v.get('meanAbs'), v.get('changedFrac')) for k, v in bbd.items()})
    bmo = bevel_p.get('motion') or {}
    want('bevel probe: breath motion visible (stone>=0.05 · plaster>=0.04 · iron>=0.06)', num(bmo.get('stone'), 'meanAbs') >= 0.05 and num(bmo.get('plaster'), 'meanAbs') >= 0.04 and num(bmo.get('iron'), 'meanAbs') >= 0.06, bmo)
    bons = bevel_p.get('onStats') or {}
    boff = bevel_p.get('offStats') or {}
    for k in ('stone', 'plaster', 'iron'):
        want('bevel probe: ON brightens %s ROI (mean up >= 0.15)' % k, num(bons.get(k), 'mean') >= num(boff.get(k), 'mean') + 0.15, (num(boff.get(k), 'mean'), num(bons.get(k), 'mean')))
    want('bevel probe: plain control unchanged in ON (mean delta < 0.3)', abs(num(bons.get('plain'), 'mean') - num(boff.get('plain'), 'mean')) < 0.3, (num(boff.get('plain'), 'mean'), num(bons.get('plain'), 'mean')))
    bsi = bevel_p.get('stoneToIron') or {}
    want('bevel probe: setPreset stone→iron changes bay visibly (diff>=0.5 · state iron)', num(bsi.get('diff'), 'meanAbs') >= 0.5 and (bsi.get('state') or {}).get('preset') == 'iron', bsi)
    bst = bevel_p.get('states') or {}
    want('bevel states restored: enabled true · time 0.8 · attached >=3 · preset stone/plaster/iron',
         all((bst.get(k) or {}).get('enabled') is True and abs(num((bst.get(k) or {}), 'time') - 0.8) < 1e-6 and ((bst.get(k) or {}).get('attached') or 0) >= 3 and (bst.get(k) or {}).get('preset') == k for k in ('stone', 'plaster', 'iron')),
         {k: ((v or {}).get('preset'), (v or {}).get('enabled'), (v or {}).get('time'), (v or {}).get('attached')) for k, v in bst.items()})

    # ── ② tone ──
    tn = cells.get('tone') or {}
    tmk = tn.get('matKeys') or {}
    want('tone matKeys: plain NOT patched · dawn/dusk/amber_hearth/misty_arden patched (5 mats)', tmk.get('plain') is False and all(tmk.get(k) is True for k in ('dawn', 'dusk', 'amber_hearth', 'misty_arden')), tmk)
    for key in ('dawn', 'dusk', 'amber_hearth', 'misty_arden'):
        m = (tn.get('managers') or {}).get(key) or {}
        st = m.get('state') or {}
        sg = m.get('stats') or {}
        want('tone %s: preset · attached 5 · compiled >=1 · enabled · drawCalls 0 · lights 0 · textures 0 · mappedUniforms 7' % key,
             st.get('preset') == key and st.get('attached') == 5 and (st.get('compiled') or 0) >= 1 and st.get('enabled') is True
             and sg.get('drawCallsAdded') == 0 and sg.get('lightsAdded') == 0 and sg.get('textures') == 0 and sg.get('mappedUniforms') == 7 and sg.get('halfFloatUsed') is False, (st, sg))
    troi = tn.get('rois') or {}
    for k in ('plain', 'dawn', 'dusk', 'amber_hearth', 'misty_arden'):
        r = troi.get(k) or {}
        want('tone ROI %s not blank (mean>=8 std>=10)' % k, num(r.get('stats'), 'mean') >= 8 and num(r.get('stats'), 'std') >= 10, r.get('stats'))
    tbd = tone_p.get('baseDiff') or {}
    want('tone probe: ON/OFF diff dawn>=2.5 · dusk>=2.5 · amber_hearth>=2.5 · misty_arden>=3.0 · plain 0',
         num(tbd.get('dawn'), 'meanAbs') >= 2.5 and num(tbd.get('dusk'), 'meanAbs') >= 2.5 and num(tbd.get('amber_hearth'), 'meanAbs') >= 2.5 and num(tbd.get('misty_arden'), 'meanAbs') >= 3.0 and num(tbd.get('plain'), 'meanAbs') < 0.3,
         {k: (v.get('meanAbs'), v.get('changedFrac')) for k, v in tbd.items()})
    ton = tone_p.get('onTone') or {}
    toff = tone_p.get('offTone') or {}
    tmask = tone_p.get('masked') or {}
    for k in ('dawn', 'dusk', 'amber_hearth', 'misty_arden'):
        mk = tmask.get(k) or {}
        want('tone probe: %s warms highlight mask (OFF-mask hiWarm ON > OFF + 0.8)' % k, num(mk, 'hiWarmOn') >= num(mk, 'hiWarmOff') + 0.8 and (mk.get('hiN') or 0) > 1000, mk)
        want('tone probe: %s cools shadow mask (OFF-mask shCool ON > OFF + 0.8)' % k, num(mk, 'shCoolOn') >= num(mk, 'shCoolOff') + 0.8 and (mk.get('shN') or 0) > 500, mk)
        want('tone probe: %s saturation restrained (masked sat ON <= OFF + 0.01)' % k, num(mk, 'satOn') <= num(mk, 'satOff') + 0.01, mk)
    want('tone probe: plain control unchanged in ON (tone mean delta < 0.3)', abs(num(ton.get('plain'), 'mean') - num(toff.get('plain'), 'mean')) < 0.3, (num(toff.get('plain'), 'mean'), num(ton.get('plain'), 'mean')))
    tmo = tone_p.get('motion') or {}
    want('tone probe: pulse motion visible (dawn>=0.1 · dusk>=0.08 · amber>=0.08 · misty>=0.08)', num(tmo.get('dawn'), 'meanAbs') >= 0.1 and num(tmo.get('dusk'), 'meanAbs') >= 0.08 and num(tmo.get('amber_hearth'), 'meanAbs') >= 0.08 and num(tmo.get('misty_arden'), 'meanAbs') >= 0.08, tmo)
    tsw = tone_p.get('dawnSwap') or {}
    want('tone probe: setPreset dawn→misty_arden changes bay visibly (diff>=0.5 · state misty_arden)', num(tsw.get('diff'), 'meanAbs') >= 0.5 and (tsw.get('state') or {}).get('preset') == 'misty_arden', tsw)
    tst = tone_p.get('states') or {}
    want('tone states restored: enabled · time 0.6 · attached 5 · presets', all((tst.get(k) or {}).get('enabled') is True and abs(num((tst.get(k) or {}), 'time') - 0.6) < 1e-6 and (tst.get(k) or {}).get('attached') == 5 and (tst.get(k) or {}).get('preset') == k for k in ('dawn', 'dusk', 'amber_hearth', 'misty_arden')), tst)

    # ── ③ fxaa ──
    fx = cells.get('fxaa') or {}
    fst = fx.get('state') or {}
    fsg = fx.get('stats') or {}
    frt = fx.get('rt') or {}
    fmat = fx.get('material') or {}
    want('fxaa info: RT 1장 480×540 UnsignedByte · 1 pass · drawCalls 1 · textures 1 · quad 4 verts/2 tris · halfFloat false',
         frt.get('isWebGLRenderTarget') is True and frt.get('width') == 480 and frt.get('height') == 540 and frt.get('type') == 'UnsignedByteType'
         and fsg.get('renderTargets') == 1 and fsg.get('passes') == 1 and fsg.get('drawCallsAdded') == 1 and fsg.get('textures') == 1
         and fsg.get('quadVerts') == 4 and fsg.get('quadTris') == 2 and fsg.get('halfFloatUsed') is False, (frt, fsg))
    want('fxaa material: ShaderMaterial · NoBlending(0) · depthTest/Write false · toneMapped false', fmat.get('isShaderMaterial') is True and fmat.get('blending') == 0
         and fmat.get('depthTest') is False and fmat.get('depthWrite') is False and fmat.get('toneMapped') is False, fmat)
    want('fxaa state: balanced · enabled · 480×540 · renders >= 1', fst.get('preset') == 'balanced' and fst.get('enabled') is True and fst.get('width') == 480 and fst.get('height') == 540 and (fst.get('renders') or 0) >= 1, fst)
    for side in ('raw', 'fxaa'):
        r = fx.get(side) or {}
        s = r.get('stats') or {}
        want('fxaa %s ROI not blank (mean>=8 std>=10)' % side, num(s, 'mean') >= 8 and num(s, 'std') >= 10, s)
    raw_alias = fx.get('raw', {}).get('alias') or {}
    fx_alias = fx.get('fxaa', {}).get('alias') or {}
    want('fxaa info: FXAA reduces staircase energy vs raw (alias lower by >=5% · hardSteps lower by >=5%)',
         num(fx_alias, 'alias') > 0 and num(fx_alias, 'alias') <= num(raw_alias, 'alias') * 0.95 and num(fx_alias, 'hardSteps') <= num(raw_alias, 'hardSteps') * 0.95, (raw_alias, fx_alias))
    want('fxaa info: edge contrast preserved by adaptive sharpen (fxaa >= raw*0.85)', num(fx_alias, 'edgeContrast') >= num(raw_alias, 'edgeContrast') * 0.85, (num(raw_alias, 'edgeContrast'), num(fx_alias, 'edgeContrast')))
    fdiff = fxaa_p.get('diff') or {}
    want('fxaa probe: raw vs FXAA differs on edges (meanAbs>=0.4 · changedFrac 0.005~0.35)', num(fdiff, 'meanAbs') >= 0.4 and 0.005 <= num(fdiff, 'changedFrac') <= 0.35, fdiff)
    fsub = fxaa_p.get('subDiff') or {}
    want('fxaa probe: all 3 diagonal ROIs change (roof/spire/silhouette diff >= 0.4)', all(num(fsub.get(k), 'meanAbs') >= 0.4 for k in ('roof', 'spire', 'silhouette')), fsub)
    fdis = fxaa_p.get('toggleDisabledDiff') or {}
    want('fxaa probe: disabled → right half identical to raw direct render (meanAbs < 0.2)', num(fdis, 'meanAbs') < 0.2, fdis)
    fpa = fxaa_p.get('fxAlias') or {}
    fma = fxaa_p.get('mobileAlias') or {}
    fmd = fxaa_p.get('mobileDiff') or {}
    want('fxaa probe: preset swap balanced→mobile changes output (diff>=0.05) & still reduces alias', num(fmd, 'meanAbs') >= 0.05 and num(fma, 'alias') <= num(raw_alias, 'alias') * 0.95, (fmd, fma))
    hfp = fxaa_p.get('halfFloatProbe') or {}
    want('fxaa probe: halfFloat:true → HalfFloatType(1016) RT · stats halfFloatUsed true · dispose report',
         hfp.get('type') == 1016 and hfp.get('isHalfFloat') is True and (hfp.get('stats') or {}).get('halfFloatUsed') is True and (hfp.get('report') or {}).get('disposed') is True and (hfp.get('report') or {}).get('renderTargets') == 1, hfp)

    # ── ④ combined ──
    cb = cells.get('combined') or {}
    cmk = cb.get('matKeys') or {}
    want('combined matKeys: all 5 combined materials patched (bevel+tone)', all(cmk.get(k) is True for k in ('stone', 'pillar', 'roof', 'glow', 'slate')), cmk)
    for key in ('bevel', 'tone', 'fxaa'):
        m = cb.get(key) or {}
        st = m.get('state') or {}
        sg = m.get('stats') or {}
        if key == 'fxaa':
            ok = st.get('enabled') is True and st.get('preset') == 'crisp' and st.get('width') == 960 and st.get('height') == 540 and sg.get('renderTargets') == 1 and sg.get('passes') == 1 and sg.get('halfFloatUsed') is False
        else:
            want_name = 'combined %s: enabled · attached >=5 · compiled >=1 · drawCalls 0 · textures 0' % key
            ok = st.get('enabled') is True and (st.get('attached') or 0) >= 5 and (st.get('compiled') or 0) >= 1 and sg.get('drawCallsAdded') == 0 and sg.get('textures') == 0
            want(want_name, ok, (st, sg))
            continue
        want('combined %s: enabled · crisp · 960×540 · RT 1 · pass 1 · halfFloat false' % key, ok, (st, sg))
    cp = comb_p.get('onStats') or {}
    want('combined ROI not blank (mean>=8 std>=10)', num(cp, 'mean') >= 8 and num(cp, 'std') >= 10, cp)
    cfo = comb_p.get('fxaaOff') or {}
    cto = comb_p.get('toneOff') or {}
    cbo = comb_p.get('bevelOff') or {}
    want('combined probe: FXAA toggle changes visible (diff>=0.4)', num(cfo, 'meanAbs') >= 0.4, cfo)
    want('combined probe: tone toggle changes visible (diff>=1.5)', num(cto.get('diff'), 'meanAbs') >= 1.5, cto)
    want('combined probe: bevel toggle changes visible (diff>=0.6)', num(cbo.get('diff'), 'meanAbs') >= 0.6, cbo)
    cst = comb_p.get('states') or {}
    want('combined states restored: all enabled · bevel stone · tone amber_hearth · fxaa crisp',
         (cst.get('bevel') or {}).get('enabled') is True and (cst.get('bevel') or {}).get('preset') == 'stone'
         and (cst.get('tone') or {}).get('enabled') is True and (cst.get('tone') or {}).get('preset') == 'amber_hearth'
         and (cst.get('fxaa') or {}).get('enabled') is True and (cst.get('fxaa') or {}).get('preset') == 'crisp', {k: ((v or {}).get('enabled'), (v or {}).get('preset')) for k, v in cst.items()})

    # ── disposeAll ──
    rep = disp.get('reports') or []
    want('dispose: 11 reports (bevel 3 · tone 4 · fxaa 2 · combined bevel+tone 2)', len(rep) == 11, len(rep))
    for r in rep:
        rp = r.get('report') or {}
        kind = r.get('kind') or ''
        if kind.startswith('bevel_'):
            want('dispose %s: disposed · materials >=3 · textures 0 · drawCalls 0 · halfFloatUsed false · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 3 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        elif kind.startswith('tone_'):
            want('dispose %s: disposed · materials >=5 · textures 0 · drawCalls 0 · halfFloatUsed false · errors 0' % kind,
                 rp.get('disposed') is True and (rp.get('materials') or 0) >= 5 and rp.get('textures') == 0 and rp.get('drawCallsAdded') == 0 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        elif kind.startswith('fxaa_'):
            want('dispose %s: disposed · renderTargets 1 · geometries 1 · materials 1 · textures 1 · errors 0' % kind,
                 rp.get('disposed') is True and rp.get('renderTargets') == 1 and rp.get('geometries') == 1 and rp.get('materials') == 1 and rp.get('textures') == 1 and rp.get('halfFloatUsed') is False and rp.get('errors') == 0, r)
        else:  # combined_* (bevel/tone stacked → 17 meshes/materials)
            want('dispose %s: disposed · materials >=5 · errors 0' % kind, rp.get('disposed') is True and (rp.get('materials') or 0) >= 5 and rp.get('errors') == 0, r)
    want('dispose: idempotent & all disposed', disp.get('secondIdentical') is True and disp.get('allDisposed') is True, disp)
    want('dispose: bevel/tone/combined materials restored · plain never patched · FXAA quad scenes emptied',
         disp.get('bevelMaterialsRestored') is True and disp.get('bevelPlainNeverPatched') is True
         and disp.get('toneMaterialsRestored') is True and disp.get('tonePlainNeverPatched') is True
         and disp.get('combinedMaterialsRestored') is True and disp.get('fxaaScenesEmptied') is True, disp)

    if fails:
        print('\nFAILURES (%d):' % len(fails))
        for f in fails:
            print(' -', f)
        print('SMOKE FAIL')
        return 1
    print('\nSMOKE OK')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
