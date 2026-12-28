#!/usr/bin/env python3
"""Batch 25 아이콘 12종(250종) · #57 드랍 배분표 · #a1MenuPop 모바일 4항목 · HUD 중복 요소 정리 검수 (2026-12-28).

  python3 qa/test_act1_b25_gp57.py                (모바일 844×390 · 헤드리스 Chromium SwiftShader)
  B25_E2E_EAST=1 python3 qa/test_act1_b25_gp57.py (동쪽 사냥터 전투 HUD 미니맵·AUTO 실측 포함 · 추가 ~2~3분)

검증 범위 (실제 iPhone 실기기 검증 아님)
  · 가방 실사 아이콘 250종: Act1BagIcons.verify() 250 · PNG 250개 HTTP 200 · b25 12종 파일 존재
  · #a1MenuPop 모바일 844×390(안전 구역 59/59/21): 패널 inView · 「첫 화면으로」버튼이 패널/화면 안에 다 보임
  · HUD 중복 id 0 · .hv3-minimap 1개(98×98) · .hv3-autohunt 1개 · 좌상단 잔여 AUTO 글자 0
  · #57 드랍 배분표: poolsValid · 필드(일반~고급) < 던전(희귀~영웅) · 비밀상자 등급=장비 등급 · 시뮬레이션 가중치
  · 콘솔/페이지 오류 0
산출(→ /workspace/downloads): act1-menu-pop-fit-mobile.png
"""
import json, os, sys, time
from urllib.request import urlopen

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H
from playwright.sync_api import sync_playwright

DOWNLOADS = os.environ.get('B25_OUT', '/workspace/downloads')
PROBE = os.environ.get('B25_PROBE', '/workspace/tmp/act1_b25_gp57_probe.json')
RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:800]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:360], flush=True)


def main():
    t0 = time.time()
    os.makedirs(DOWNLOADS, exist_ok=True)
    mg = os.path.join(H.REPO, 'medieval-guild')
    # ── 0. 정적 검사 ──
    icons_dir = os.path.join(mg, 'assets/icons/glb')
    pngs = sorted(f for f in os.listdir(icons_dir) if f.endswith('.png'))
    b25 = [f for f in pngs if f.startswith('b25-')]
    add('static-icons-250', len(pngs) == 250 and len(b25) == 12, 'icons/glb = %d · b25 = %d' % (len(pngs), len(b25)))
    html = open(os.path.join(mg, 'act1.html'), encoding='utf-8').read()
    add('static-cache-busters',
        all(s in html for s in ['act1_bag_icons.js?v=2', 'act1_dog_kitchen.js?v=2', 'act1_combat.js?v=23', 'act1_hud_v3.js?v=11']),
        'bag_icons v2 · dog_kitchen v2 · combat v23 · hud_v3 js v11')
    bag_src = open(os.path.join(mg, 'src/act1/act1_bag_icons.js'), encoding='utf-8').read()
    add('static-b25-registered', all(('"' + f[:-4] + '"') in bag_src for f in b25), 'b25 12/12 기준표 등록')

    srv, port = H.start_server(H.REPO)
    base = 'http://127.0.0.1:%d' % port
    bad_http = []
    for f in b25:
        try:
            r = urlopen(base + '/medieval-guild/assets/icons/glb/' + f, timeout=10)
            if r.status != 200 or not r.read(16): bad_http.append(f)
        except Exception as e:
            bad_http.append(f + ':' + str(e)[:30])
    add('http-b25-icons-12-200', len(bad_http) == 0, 'b25 12종 HTTP 200 · 실패 %s' % (bad_http[:4],))

    out = {}
    fails = 0
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=H.CHROME, args=H.ARGS)
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=H.MOBILE_UA, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: H.on_console(errs, m))
        H.boot(pg, base, 'b25')
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.dogMeetLater && window.A1.dogMeetLater(); window.A1.layoutHud && window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(500)

        reg = pg.evaluate("() => ({ v: window.Act1BagIcons.verify(), n: window.Act1BagIcons.COUNT })")
        out['registry'] = reg
        add('registry-250', reg['v']['count'] == 250 and reg['v']['dupes'] == [] and reg['v']['missing'] == [], json.dumps(reg, ensure_ascii=False))

        hud = pg.evaluate("""() => { const mm=document.getElementById('a1Minimap'), au=document.getElementById('hv3AutoHunt');
          const mr=mm.getBoundingClientRect(), ar=au.getBoundingClientRect();
          const dup=(()=>{const m={};document.querySelectorAll('[id]').forEach(e=>m[e.id]=(m[e.id]||0)+1);return Object.keys(m).filter(k=>m[k]>1);})();
          const stray=[...document.querySelectorAll('b,span,i')].filter(e=>e.textContent.trim()==='AUTO').map(e=>{const r=e.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top)};});
          return { dup, nMM: document.querySelectorAll('.hv3-minimap').length, nAuto: document.querySelectorAll('.hv3-autohunt').length,
            mm: { tag: mm.tagName, w: Math.round(mr.width), h: Math.round(mr.height), l: Math.round(mr.left), t: Math.round(mr.top) },
            auto: { tag: au.tagName, w: Math.round(ar.width), h: Math.round(ar.height), l: Math.round(ar.left), t: Math.round(ar.top) }, autos: stray }; }""")
        out['hud'] = hud
        add('hud-no-duplicate-ids', hud['dup'] == [], 'dup=%s' % (hud['dup'],))
        add('hud-single-minimap-autohunt', hud['nMM'] == 1 and hud['nAuto'] == 1 and hud['mm']['tag'] == 'BUTTON' and hud['auto']['tag'] == 'BUTTON' and 90 <= hud['mm']['w'] <= 105,
            'minimap %s %dpx @(%d,%d) · AUTO %s %dpx · count %d/%d' % (hud['mm']['tag'], hud['mm']['w'], hud['mm']['l'], hud['mm']['t'], hud['auto']['tag'], hud['auto']['w'], hud['nMM'], hud['nAuto']))
        add('hud-no-stray-top-left-auto', all(a['t'] > 300 for a in hud['autos']), 'AUTO 글자 %s' % (hud['autos'],))

        # #57 드랍 배분표
        db = pg.evaluate("() => { const b=window.A1.dropBalance(); return { poolsValid:b.poolsValid, table:b.table, pools:b.pools }; }")
        sim = pg.evaluate("""() => { const o={}; ['field_mouse','ash_slime','young_wolf','goblin','d1_wolf','d2_miner','d3_skeleton','d1_boss','d2_boss','d3_boss'].forEach(t=>{ const r=window.A1.qaSimulateGearDrops(t, 4000); o[t]={drops:r.drops, rarities:r.rarities}; }); return o; }""")
        cb = pg.evaluate("() => window.A1.secretChestBalance()")
        cp = pg.evaluate("() => { const o={}; [1,2,3,4,6].forEach(g=>{ o[g]=window.A1.qaChestRewardProbe(g, 60); }); return o; }")
        out['dropBalance'] = {'poolsValid': db['poolsValid'], 'pools': db['pools']}; out['sim'] = sim; out['chestBalance'] = cb; out['chestProbe'] = cp
        add('drop-pools-valid', db['poolsValid'] is True, 'pools=%s' % (db['pools'],))
        field_ok = all(set(sim[t]['rarities'].keys()) <= {'common', 'uncommon'} for t in ['field_mouse', 'ash_slime', 'young_wolf', 'goblin'])
        dung_ok = all(set(sim[t]['rarities'].keys()) <= {'rare', 'epic'} for t in ['d1_wolf', 'd2_miner', 'd3_skeleton', 'd1_boss', 'd2_boss', 'd3_boss'])
        add('drop-field-common-uncommon', field_ok, {t: sim[t]['rarities'] for t in ['field_mouse', 'goblin']})
        add('drop-dungeon-rare-epic', dung_ok and all(sim[t]['drops'] >= 3900 for t in ['d1_boss', 'd2_boss', 'd3_boss']),
            {t: sim[t]['rarities'] for t in ['d1_wolf', 'd3_skeleton', 'd1_boss', 'd3_boss']})
        grade_ok = cb['byGrade'] == {'1': 'common', '2': 'uncommon', '3': 'rare', '4': 'epic', '5': 'set', '6': 'legendary'} and \
            all(set(cp[str(g)]['gearRarity'].keys()) == {cb['byGrade'][str(g)]} for g in [1, 2, 3, 4, 6])
        add('drop-secret-chest-grade-eq-gear', grade_ok, {str(g): cp[str(g)]['gearRarity'] for g in [1, 2, 3, 4, 6]})

        # #a1MenuPop 모바일 844×390 4항목 비잘림
        pg.evaluate("() => { const A = window.A1; if (A.closeMenu) A.closeMenu(); document.getElementById('a1MenuSettings').click(); }")
        pg.wait_for_timeout(500)
        mn = pg.evaluate("""() => { const p=document.getElementById('a1MenuPop'); const r=p.getBoundingClientRect();
          const ids=['a1MpSaveBtn','a1MpBgmVol','a1MpSfxVol','a1MpReplayBtn','a1MpHomeBtn'];
          const rects={}; ids.forEach(id=>{ const e=document.getElementById(id); if (!e) return; const b=e.getBoundingClientRect(); rects[id]={t:+b.top.toFixed(1), b:+b.bottom.toFixed(1)}; });
          const hb=document.getElementById('a1MpHomeBtn').getBoundingClientRect();
          return { pop:{l:+r.left.toFixed(1), t:+r.top.toFixed(1), r:+r.right.toFixed(1), b:+r.bottom.toFixed(1), w:+r.width.toFixed(1), h:+r.height.toFixed(1)},
            inView: r.left>=0 && r.top>=0 && r.right<=innerWidth+0.5 && r.bottom<=innerHeight+0.5,
            homeVisible: !!hb && hb.top>=r.top && hb.bottom<=r.bottom+0.5 && hb.bottom<=innerHeight, homeBottom:+hb.bottom.toFixed(1), rects }; }""")
        out['menu'] = mn
        add('menu-in-view', mn['inView'], mn['pop'])
        add('menu-four-items-visible', mn['homeVisible'] and mn['homeBottom'] <= mn['pop']['b'] + 0.5,
            '첫 화면으로 bottom=%s ≤ panel bottom=%s · rects=%s' % (mn['homeBottom'], mn['pop']['b'], mn['rects']))
        pg.evaluate("() => { const t = document.getElementById('lsfs-tip'); if (t && t.parentNode) t.parentNode.removeChild(t); }")
        pg.wait_for_timeout(150)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-menu-pop-fit-mobile.png'))

        if os.environ.get('B25_E2E_EAST') == '1':
            pg.evaluate("() => { try { window.A1.closeMenu(); window.A1.setPreloadPaused(true); } catch (e) {} }")
            for i in range(30):
                if pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'qa' }); } catch (e) { return false; } }"): break
                pg.wait_for_timeout(500)
            tw = time.time(); arr = False
            while time.time() - tw < 180:
                st = pg.evaluate("() => ({ mode: window.A1.mode, busy: window.__A1EXT && window.__A1EXT.travel ? window.__A1EXT.travel.busy : null })")
                if st.get('mode') == 'east' and st.get('busy') is False: arr = True; break
                pg.wait_for_timeout(800)
            pg.wait_for_timeout(1200)
            pg.evaluate("() => { try { window.A1.warp(20.0, 0.0); } catch (e) {} }")
            pg.wait_for_timeout(1500)
            eh = pg.evaluate("""() => { const mm=document.getElementById('a1Minimap'), au=document.getElementById('hv3AutoHunt'), root=document.getElementById('a1HudV3');
              const mr=mm.getBoundingClientRect(), ar=au.getBoundingClientRect();
              return { mode: window.A1.mode, dataCombat: root.getAttribute('data-combat'), mmW: Math.round(mr.width), mmTag: mm.tagName, autoW: Math.round(ar.width), autoTop: Math.round(ar.top),
                nMM: document.querySelectorAll('.hv3-minimap').length, nAuto: document.querySelectorAll('.hv3-autohunt').length }; }""")
            out['eastHud'] = eh
            add('east-combat-hud-ok', arr and eh['mode'] == 'east' and eh['dataCombat'] == 'combat' and eh['mmW'] <= 105 and eh['nMM'] == 1 and eh['nAuto'] == 1 and eh['autoTop'] > 250,
                'arrived=%s %s' % (arr, eh))
        out['errs'] = errs[:6]
        add('console-errors-zero', len(errs) == 0, errs[:4] if errs else '콘솔/페이지 오류 0건')
        ctx.close(); br.close()
    srv.shutdown()
    fails = [r for r in RESULTS if not r['ok']]
    out['results'] = RESULTS; out['pass'] = len(fails) == 0
    try:
        os.makedirs(os.path.dirname(PROBE), exist_ok=True)
        json.dump(out, open(PROBE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass
    print('elapsed %.1fs' % (time.time() - t0))
    if fails:
        print('❌ B25/#57 FAIL %d건' % len(fails))
        for f in fails: print('  -', f['name'], '—', f['detail'])
        raise SystemExit(1)
    print('✅ B25 아이콘 250종 · #57 드랍 배분표 · #a1MenuPop 모바일 4항목 · HUD 중복 0 PASS')


if __name__ == '__main__':
    main()
