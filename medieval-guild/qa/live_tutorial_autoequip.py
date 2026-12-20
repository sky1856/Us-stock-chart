#!/usr/bin/env python3
"""《다크 솔트》 초코 여신 튜토리얼 가이드 + 가방 [⚡ 자동장착] 실화면 E2E 검증.

헤드리스 Chromium(SwiftShader WebGL)으로 실제 게임을 시작해 확인한다:
  1) 왼쪽 초코 여신 초상화+다크골드 말풍선 가이드 배치(데스크톱 1440×900·모바일 844×390)
     — 좌상단 인물 HUD·좌하단 생명력 구슬/조이스틱과 겹침 0, 화면 안에 완전히 들어옴
  2) 15Hz HUD 갱신 중 강제 setNavTarget 미호출·플레이어 위치 고정(조작을 빼앗지 않음)
  3) [장비 열기] → 가방 열림 시 가이드 자동 숨김 · 모달 열림 시 자동 숨김
  4) [⚡ 자동장착] — 슬롯별 최고 전투력 장비 일괄 교체 · 더 강한 현 장착 유지 · 약한 후보 미장착 · 재클릭 멱등
  5) [성문 이동] 1회 길찾기(호출 1회) → 수동 조작(setMove) 즉시 취소 · 이후 15Hz 갱신에도 재호출 0
  6) [건너뛰기] → 가이드 완전 숨김 · 미착용 초보 장비/Act I 게시판 비강제 안내(강제 이동 0)
캡처 2컷: downloads/tutorial-autoequip-preview.png(데스크톱) · downloads/tutorial-autoequip-mobile.png(모바일)
사용: python3 qa/live_tutorial_autoequip.py [--out /workspace/downloads]
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SKIP_SHOTS = False


PARSE_HTML = '''<!doctype html><html lang="ko"><meta charset="utf-8"><title>glb parse</title>
<script type="importmap">{"imports":{"three":"./vendor/three/three.module.min.js","three/addons/":"./vendor/three/addons/"}}</script>
<script type="module">
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
window.__GP = { done: false, ok: false };
new GLTFLoader().load('./assets/models/choko-goddess.glb', (gltf) => {
  let meshes = 0; const mats = []; const meshNames = []; const texs = new Set(); let tris = 0;
  gltf.scene.traverse((o) => { if (o.isMesh) { meshes += 1; meshNames.push(o.name || ''); const g = o.geometry; tris += g && g.index ? g.index.count / 3 : (g && g.attributes.position ? g.attributes.position.count / 3 : 0);
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) { if (!m) continue; mats.push(m.name); for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap']) if (m[k] && m[k].isTexture) texs.add(m[k]); } } });
  const seenG = new Set(), seenM = new Set(), seenT = new Set(); const texDims = []; let gd = 0, md = 0, td = 0;
  gltf.scene.traverse((o) => { if (!o.isMesh) return; if (o.geometry && !seenG.has(o.geometry)) { seenG.add(o.geometry); gd += 1; }
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) { if (!m || seenM.has(m)) continue; seenM.add(m); md += 1; for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap']) if (m[k] && m[k].isTexture && !seenT.has(m[k])) { seenT.add(m[k]); td += 1; const im = m[k].image || {}; texDims.push((im.width || 0) + 'x' + (im.height || 0)); } } });
  window.__GP = { done: true, ok: true, meshes, meshNames, mats: mats.sort(), tex: texs.size, texDims, tris: Math.round(tris), disposePlan: { gd, md, td } };
}, undefined, (e) => { window.__GP = { done: true, ok: false, err: String(e && e.message || e).slice(0, 200) }; });
</script></html>'''


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.split('?')[0] == '/medieval-guild/__glbparse.html':
            data = PARSE_HTML.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()


def serve():
    # 호스트 스레드 한도가 빡빡할 때도 요청이 끊기지 않도록 단일 스레드 서버(HTTP/1.0)로 띄운다.
    srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def shot(pg, path):
    if SKIP_SHOTS:
        return True
    for _ in range(3):
        try:
            pg.wait_for_timeout(200)
            pg.screenshot(path=path, timeout=20000)
            return True
        except Exception:
            pg.wait_for_timeout(400)
    return False


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){document.getElementById('dgCutSkip').click();return 'cut';}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(300)


BOXES_JS = """() => {
  const box = (sel) => { const el = document.querySelector(sel); if (!el) return null;
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return null;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null;
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; };
  return { vw: window.innerWidth, vh: window.innerHeight,
    tut: box('#dgTut'), port: box('#dgTut .dg-tut-port'), bubble: box('#dgTut .dg-tut-bubble'), act: box('#dgTutAct'), skip: box('#dgTutSkip'),
    mhud: box('#dgMHud'), party: box('#dgParty'), hpOrb: box('#dgHpOrb'), joy: box('#dgJoy'), topbar: box('.dg-topbar'), vact: box('#dgVillageAct') };
}"""


def overlaps(a, b):
    if not a or not b:
        return False
    return min(a['r'], b['r']) - max(a['x'], b['x']) > 1 and min(a['b'], b['b']) - max(a['y'], b['y']) > 1


def start_game(pg, base):
    pg.goto(base + '/', wait_until='load', timeout=120000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=120000)
    pg.wait_for_timeout(900)
    pg.evaluate("() => { const t=document.getElementById('trailerSkip'); if (t) t.click(); }")
    pg.wait_for_timeout(450)
    pg.evaluate("() => { const b=document.querySelector('.cs-sprite[data-class=warrior][data-gender=M]'); if (b) b.click(); const s=document.getElementById('csStart'); if (s) s.click(); }")
    pg.wait_for_timeout(2200)
    skip_overlays(pg)
    pg.wait_for_timeout(900)
    skip_overlays(pg)
    pg.wait_for_timeout(700)


def install_nav_spy(pg):
    pg.evaluate("""() => {
      const e = window.__SW.dungeon; window.__navCalls = [];
      if (!e || e.__navSpy) return;
      const orig = e.setNavTarget.bind(e);
      e.setNavTarget = (x, z) => { window.__navCalls.push([x, z]); return orig(x, z); };
      e.__navSpy = true;
    }""")


GUIDE_STATE_JS = """() => { const el=document.getElementById('dgTut'); const act=document.getElementById('dgTutAct'); const img=document.getElementById('dgTutPortrait');
  return { hidden: !!el.hidden, step: el.dataset.step || '', mode: el.dataset.mode || '', text: document.getElementById('dgTutLine') ? document.getElementById('dgTutLine').innerText : '',
    badge: document.getElementById('dgTutStep') ? document.getElementById('dgTutStep').innerText : '', badgeHidden: document.getElementById('dgTutStep') ? !!document.getElementById('dgTutStep').hidden : null,
    actHidden: act ? !!act.hidden : null, actLabel: act ? act.innerText : '', actMode: act ? (act.dataset.dgMode || '') : '',
    skipHidden: document.getElementById('dgTutSkip') ? !!document.getElementById('dgTutSkip').hidden : null,
    imgOk: !!(img && img.complete && img.naturalWidth > 0), imgSrc: img ? img.getAttribute('src') : '' }; }"""


def parse_glb_real(p, base):
    """같은 출처의 렌더 없는 도우미 페이지에서 실제 GLTFLoader로 choko-goddess.glb를 파싱해 구조를 확인한다.
    게임 페이지(SwiftShader WebGL)와 동시에 띄우면 메모리가 빡빡해 브라우저가 죽을 수 있어 별도 경량 브라우저로 실행한다."""
    b2 = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage'])
    ctx = b2.new_context()
    pg = ctx.new_page()
    try:
        pg.goto(base + '/__glbparse.html', wait_until='load', timeout=60000)
        pg.wait_for_function('window.__GP && window.__GP.done', timeout=60000)
        res = pg.evaluate('window.__GP')
    finally:
        b2.close()
    return res


def run_desktop(b, base, out, chk, glb=None):
    errors = []
    ctx = b.new_context(viewport={'width': 1440, 'height': 900})
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
    start_game(pg, base)
    install_nav_spy(pg)

    st = pg.evaluate("() => ({phase: window.__SW.state.phase, floor: window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor, tut: window.__SW.state.rpg.guild.b6.tutorial})")
    chk('desktop: 새 게임 시작 → 거점 마을(floor 0)·튜토리얼 1단계', st['phase'] == 'DUNGEON' and st['floor'] == 0 and st['tut']['step'] == 1, st)

    # 초코 여신 멀티뷰 GLB(1-프리미티브 PBR_BodyMV · 1024² 텍스처 1장 · 39,472트라이) — 실게임 로드 + 브라우저 GLTFLoader 실제 파싱 확인
    try:
        pg.wait_for_function("() => { const d = window.__SW.dungeon.debug(); return !!(d.chokoGoddess && d.chokoGoddess.glb && d.chokoGoddess.glb.loaded); }", timeout=20000)
    except Exception:
        pass
    cg = pg.evaluate("() => { const d = window.__SW.dungeon.debug(); const c = d.chokoGoddess || {}; return { glb: c.glb || null, visible: !!c.visible, tris: c.tris || 0 }; }")
    chk('desktop: 초코 여신 멀티뷰 GLB 실게임 로드 — loaded·failed 아님·삼각형 39,472', bool(cg['glb'] and cg['glb'].get('loaded') and not cg['glb'].get('failed') and 39000 <= (cg['glb'].get('tris') or 0) <= 40000), cg)
    chk('desktop: 브라우저 GLTFLoader 실제 파싱 — 멀티뷰 1-프리미티브(메시 1·재질 PBR_BodyMV·텍스처 1024² 1장·39,472트라이·해제 대상 지오 1/재질 1/텍스처 1)',
        bool(glb) and glb.get('ok') and glb.get('meshes') == 1 and glb.get('mats') == ['PBR_BodyMV'] and glb.get('tex') == 1
        and glb.get('texDims') == ['1024x1024'] and glb.get('tris') == 39472 and glb.get('disposePlan') == {'gd': 1, 'md': 1, 'td': 1}, glb)

    pg.wait_for_timeout(600)
    g = pg.evaluate(GUIDE_STATE_JS)
    chk('desktop: 초코 여신 가이드 표시 — 1/3 · 초보 장비 안내 · [장비 열기] · [건너뛰기] · 초상화 로드',
        (not g['hidden']) and g['step'] == '1' and '초보 장비' in g['text'] and g['badge'] == '1 / 3' and g['actLabel'] == '장비 열기' and g['actMode'] == 'equip' and (not g['actHidden']) and (not g['skipHidden']) and g['imgOk'] and 'sprite-choko-goddess.png' in g['imgSrc'], g)

    bx = pg.evaluate(BOXES_JS)
    ov = {k: overlaps(bx['tut'], bx[k]) for k in ('mhud', 'party', 'hpOrb', 'joy', 'topbar', 'vact')}
    inside = bx['tut'] and bx['tut']['x'] >= 0 and bx['tut']['y'] >= 0 and bx['tut']['r'] <= bx['vw'] and bx['tut']['b'] <= bx['vh']
    left_side = bx['tut'] and bx['tut']['r'] <= bx['vw'] * 0.42
    chk('desktop: 가이드 배치 — 화면 왼쪽·화면 안·HUD(인물 HUD·파티·생명력 구슬·조이스틱·상단바)와 겹침 0', inside and left_side and not any(ov.values()), {'tut': bx['tut'], 'ov': ov})

    shot(pg, os.path.join(out, 'tutorial-autoequip-preview.png'))

    # 2) 15Hz 갱신 중 강제 setNavTarget 미호출 · 플레이어 고정
    p0 = pg.evaluate("() => window.__SW.dungeon.playerPos()")
    pg.evaluate("() => { window.__navCalls.length = 0; }")
    pg.wait_for_timeout(1600)
    idle = pg.evaluate("() => ({calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState(), pos: window.__SW.dungeon.playerPos()})")
    moved = abs(idle['pos']['x'] - p0['x']) + abs(idle['pos']['z'] - p0['z'])
    chk('desktop: 15Hz 갱신 1.6초 동안 setNavTarget 강제 호출 0 · 길찾기 비활성 · 플레이어 위치 고정',
        len(idle['calls']) == 0 and (not idle['nav'].get('active')) and moved < 0.05, {'calls': idle['calls'], 'nav': idle['nav'], 'moved': round(moved, 3)})

    # 3) [장비 열기] → 가방 열림 + 가이드 자동 숨김
    pg.evaluate("() => document.getElementById('dgTutAct').click()")
    pg.wait_for_timeout(450)
    op = pg.evaluate("() => ({hidden: document.getElementById('dgTut').hidden, drawerHidden: document.getElementById('dgDrawer').hidden, tab: document.getElementById('dgDrawer').dataset.tab, autoBtn: !!document.querySelector('#dgDrawer [data-dg-act=auto-equip]'), autoTxt: (document.querySelector('#dgDrawer [data-dg-act=auto-equip]') || {}).innerText || ''})")
    chk('desktop: [장비 열기] → 가방 [장비] 탭 열림 · 가이드 자동 숨김 · [⚡ 자동장착] 버튼 표시',
        op['hidden'] and (not op['drawerHidden']) and op['tab'] == 'equip' and op['autoBtn'] and '자동장착' in op['autoTxt'], op)

    # 4) 자동장착 — 강/약 후보·현 장착 유지 시나리오
    setup = pg.evaluate("""() => {
      const s = JSON.parse(JSON.stringify(window.__SW.state));
      const dg = s.rpg.dungeon; dg.inventory = Array.isArray(dg.inventory) ? dg.inventory : [];
      const has = (u) => dg.inventory.some((it) => it && it.uid === u);
      const add = (uid, itemId) => { if (!has(uid)) dg.inventory.push({ uid, itemId, lv: 0 }); };
      add('ta_l_weapon', 'dg_l_hellfire'); add('ta_c_weapon', 'dg_c_sword');
      add('ta_l_helm', 'dg_l_crown'); add('ta_c_helm', 'dg_c_helm');
      add('ta_l_armor', 'dg_l_cuirass'); add('ta_r_armor', 'dg_r_plate');
      add('ta_l_ring', 'dg_l_signet');
      add('ta_r_boots', 'dg_r_striders'); add('ta_best_boots', 'dg_l_treads');
      dg.equipped = { weapon: null, helmet: null, armor: null, gloves: null, ring: null, boots: 'ta_best_boots' };
      window.__SW.store.set(s);
      return { inv: dg.inventory.map((it) => it.uid), eq: dg.equipped };
    }""")
    pg.wait_for_timeout(400)
    pg.evaluate("() => document.querySelector('#dgDrawer [data-dg-act=auto-equip]').click()")
    pg.wait_for_timeout(500)
    res = pg.evaluate("""() => { const s = window.__SW.state; const dg = s.rpg.dungeon;
      return { eq: { ...dg.equipped }, toast: document.getElementById('toast').innerText, tut: { ...s.rpg.guild.b6.tutorial },
        autoBtn: !!document.querySelector('#dgDrawer [data-dg-act=auto-equip]'), drawerHidden: document.getElementById('dgDrawer').hidden }; }""")
    eq = res['eq']
    noviceGloves = [u for u in setup['inv'] if u.startswith('nv')]
    chk('desktop: [⚡ 자동장착] — 슬롯별 최고 장비 일괄 교체(무기·투구·갑옷·반지·장갑) · 더 강한 현 장착 부츠 유지 · 약한 후보 미장착',
        eq.get('weapon') == 'ta_l_weapon' and eq.get('helmet') == 'ta_l_helm' and eq.get('armor') == 'ta_l_armor' and eq.get('ring') == 'ta_l_ring'
        and any(eq.get(k) in noviceGloves for k in ['gloves']) and eq.get('boots') == 'ta_best_boots'
        and 'ta_c_weapon' not in eq.values() and 'ta_c_helm' not in eq.values() and 'ta_r_armor' not in eq.values() and 'ta_r_boots' not in eq.values(),
        {'eq': eq, 'noviceGloves': noviceGloves})
    chk('desktop: 자동장착 토스트 — 교체 부위 수·이름·전투력 상승 표시', '자동장착' in res['toast'] and '5부위 교체' in res['toast'] and '전투력 +' in res['toast'], res['toast'])

    # 재클릭 멱등 — 이미 최고 장비뿐이면 아무것도 바뀌지 않는다
    pg.evaluate("() => document.querySelector('#dgDrawer [data-dg-act=auto-equip]').click()")
    pg.wait_for_timeout(350)
    res2 = pg.evaluate("() => ({ eq: { ...window.__SW.state.rpg.dungeon.equipped }, toast: document.getElementById('toast').innerText })")
    chk('desktop: 자동장착 재클릭 멱등 — 장착 변화 0 · "가장 좋습니다" 안내', res2['eq'] == eq and '가장 좋습니다' in res2['toast'], res2)

    # 가이드 숨김 유지(가방 열림 중 15Hz 갱신 포함)
    pg.wait_for_timeout(500)
    chk('desktop: 가방 열림 중 가이드 숨김 유지', pg.evaluate("() => document.getElementById('dgTut').hidden"))

    # 가방 닫기 → 튜토리얼 2단계 가이드
    pg.evaluate("() => document.querySelector('#dgDrawer .dg-dr-close').click()")
    pg.wait_for_timeout(500)
    g2 = pg.evaluate(GUIDE_STATE_JS)
    chk('desktop: 첫 장착 후 2/3 단계 — 잿빛 성문 안내 · [성문 이동] 버튼',
        (not g2['hidden']) and g2['step'] == '2' and '성문' in g2['text'] and g2['actLabel'] == '성문 이동' and g2['actMode'] == 'gate' and g2['badge'] == '2 / 3', g2)

    # 5) [성문 이동] 1회 길찾기 → 수동 조작 즉시 취소
    pg.evaluate("() => { window.__navCalls.length = 0; }")
    p1 = pg.evaluate("() => window.__SW.dungeon.playerPos()")
    pg.evaluate("() => document.getElementById('dgTutAct').click()")
    pg.wait_for_timeout(160)
    pg.evaluate("() => window.__SW.dungeon.simulate(0.3)")
    nav1 = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState(), pos: window.__SW.dungeon.playerPos() })")
    pg.wait_for_timeout(900)
    nav2 = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState(), pos: window.__SW.dungeon.playerPos() })")
    chk('desktop: [성문 이동] 클릭 시에만 1회 길찾기 호출(목표 ≈ 서쪽 성문 -16.45,1.3) · 15Hz 갱신 중 반복 호출 0 · 자동 이동',
        len(nav1['calls']) == 1 and abs(nav1['calls'][0][0] + 16.45) < 0.05 and abs(nav1['calls'][0][1] - 1.3) < 0.05 and nav1['nav'].get('active')
        and len(nav2['calls']) == 1 and nav2['nav'].get('active')
        and (abs(nav2['pos']['x'] - p1['x']) + abs(nav2['pos']['z'] - p1['z'])) > 0.4,
        {'nav1': nav1, 'nav2': nav2, 'p1': p1})
    dist_before = nav2['nav'].get('dist')
    # 수동 조작 — 조이스틱/키 입력과 같은 엔진 경로(setMove)
    pg.evaluate("() => { window.__SW.dungeon.setMove(0.7, -0.4); window.__SW.dungeon.simulate(0.3); }")
    pg.wait_for_timeout(120)
    nav3 = pg.evaluate("() => ({ nav: window.__SW.dungeon.navState(), pos: window.__SW.dungeon.playerPos() })")
    pg.evaluate("() => window.__SW.dungeon.setMove(0, 0)")
    pg.wait_for_timeout(700)
    nav4 = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState(), pos: window.__SW.dungeon.playerPos() })")
    chk('desktop: 유저 수동 조작 즉시 길찾기 취소 — navTarget 해제 · 플레이어가 입력대로 이동 · 이후 재호출 0',
        (not nav3['nav'].get('active')) and (not nav4['nav'].get('active')) and len(nav4['calls']) == 1
        and (abs(nav3['pos']['x'] - nav2['pos']['x']) + abs(nav3['pos']['z'] - nav2['pos']['z'])) > 0.1,
        {'nav2': nav2['nav'], 'nav3': nav3, 'nav4': nav4, 'dist_before': dist_before})

    # 6) [건너뛰기] → 가이드 완전 숨김, 이후 15Hz 갱신에도 안 뜸 · 강제 이동 0
    pg.evaluate("() => document.getElementById('dgTutSkip').click()")
    pg.wait_for_timeout(200)
    sk0 = pg.evaluate("() => ({ hidden: document.getElementById('dgTut').hidden, tut: { ...window.__SW.state.rpg.guild.b6.tutorial } })")
    pg.evaluate("() => { window.__navCalls.length = 0; }")
    pg.wait_for_timeout(1200)
    sk1 = pg.evaluate("() => ({ hidden: document.getElementById('dgTut').hidden, calls: window.__navCalls.slice() })")
    chk('desktop: [건너뛰기] → 튜토리얼 skipped·step 0 · 1.2초 갱신에도 가이드 숨김 유지 · setNavTarget 0',
        sk0['hidden'] and sk0['tut'].get('skipped') and sk0['tut'].get('step') == 0 and sk1['hidden'] and len(sk1['calls']) == 0, {'sk0': sk0, 'sk1': sk1})

    # 7) 튜토리얼 종료 후 비강제 안내 — 미착용 초보 장비 → Act I 게시판
    #   (성문 이동 테스트로 야외 필드에 들어갔을 수 있으므로 거점 마을로 복귀한 뒤 확인한다)
    back = pg.evaluate("() => { const s = window.__SW.state; const r = s.rpg.dungeon.activeRun; if (s.phase === 'DUNGEON' && r && r.floor !== 0) { window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); return true; } return false; }")
    pg.wait_for_timeout(500)
    skip_overlays(pg)
    pg.wait_for_timeout(300)
    chk('desktop: 비강제 안내 전 거점 마을(floor 0) 확인', pg.evaluate("() => window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor === 0"), {'returned': back})
    pg.evaluate("""() => { const s = JSON.parse(JSON.stringify(window.__SW.state)); const t = s.rpg.guild.b6.tutorial;
      t.skipped = false; t.completed = true; t.step = 0; t.noviceGranted = true;
      const dg = s.rpg.dungeon; const nv = dg.inventory.find((it) => it && it.novice);
      if (nv) dg.equipped[nv.novice === 'helm' ? 'helmet' : nv.novice === 'gloves' ? 'gloves' : 'weapon'] = null;
      window.__SW.store.set(s); }""")
    pg.wait_for_timeout(350)
    g3 = pg.evaluate(GUIDE_STATE_JS)
    pg.evaluate("() => { window.__navCalls.length = 0; }")
    pg.wait_for_timeout(900)
    idle3 = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState() })")
    chk('desktop: 튜토리얼 후 미착용 초보 장비 안내 — 같은 스타일 · [장비 열기] · 강제 setNavTarget 0',
        (not g3['hidden']) and g3['mode'] == 'equip' and '초보 장비 획득' in g3['text'] and g3['actLabel'] == '장비 열기' and g3['badgeHidden']
        and len(idle3['calls']) == 0 and not idle3['nav'].get('active'), {'g3': g3, 'idle3': idle3})

    pg.evaluate("""() => { const s = JSON.parse(JSON.stringify(window.__SW.state)); const dg = s.rpg.dungeon;
      for (const it of dg.inventory) if (it && it.novice) it.novice = '';
      window.__SW.store.set(s); }""")
    pg.wait_for_timeout(200)
    acc = pg.evaluate("() => { const r = window.__SW.dispatch({ type: 'B6_STORY_ACCEPT', questId: 'act1_q1_monastery_bell' }); return { r, status: window.__SW.state.rpg.guild.b6.story.questStatus }; }")
    pg.wait_for_timeout(450)
    g4 = pg.evaluate(GUIDE_STATE_JS)
    pg.evaluate("() => { window.__navCalls.length = 0; }")
    pg.wait_for_timeout(900)
    idle4 = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState() })")
    chk('desktop: 튜토리얼 후 Act I 게시판 안내 — 같은 스타일 · [게시판 이동] · 강제 setNavTarget 0',
        (not g4['hidden']) and g4['mode'] == 'board' and 'Act I' in g4['text'] and g4['actLabel'] == '게시판 이동' and g4['skipHidden']
        and len(idle4['calls']) == 0 and not idle4['nav'].get('active'), {'g4': g4, 'idle4': idle4})
    # [게시판 이동] 버튼도 눌렀을 때만 1회
    pg.evaluate("() => document.getElementById('dgTutAct').click()")
    pg.wait_for_timeout(200)
    bn = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState() })")
    chk('desktop: [게시판 이동] 클릭 시에만 1회 길찾기(목표 ≈ -13.0,7.15)', len(bn['calls']) == 1 and abs(bn['calls'][0][0] + 13.0) < 0.05 and abs(bn['calls'][0][1] - 7.15) < 0.05 and bn['nav'].get('active'), bn)

    # 8) 모달 열림 시 가이드 자동 숨김
    pg.evaluate("() => { const b = document.querySelector('.dg-tb[data-dg=actmap]'); if (b) b.click(); }")
    pg.wait_for_timeout(400)
    mh = pg.evaluate("() => ({ hidden: document.getElementById('dgTut').hidden, modalHidden: document.getElementById('dgModal').hidden })")
    pg.evaluate("() => { const b = document.querySelector('#dgModal [data-dg-act=modal-close]'); if (b) b.click(); }")
    pg.wait_for_timeout(500)
    mh2 = pg.evaluate("() => ({ hidden: document.getElementById('dgTut').hidden, modalHidden: document.getElementById('dgModal').hidden })")
    chk('desktop: 모달(액트 지도) 열림 시 가이드 자동 숨김 · 닫으면 복귀', mh['hidden'] and (not mh['modalHidden']) and (not mh2['hidden']) and mh2['modalHidden'], {'open': mh, 'closed': mh2})

    # 9) PC 키보드 F 공격 — 1회 길찾기 즉시 취소(navTarget 해제) · attack 발동 · 이후 재시작 없음
    pg.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
    pg.wait_for_timeout(500)
    skip_overlays(pg)
    pg.wait_for_timeout(400)
    fpre = pg.evaluate("() => { const d = window.__SW.dungeon.debug(); return { floor: d.floor, floorId: d.floorId, active: d.active, frozen: d.frozen }; }")
    pg.evaluate("""() => { const p = window.__SW.dungeon.playerPos(); window.__navCalls.length = 0; window.__SW.dungeon.setNavTarget(p.x + 3, p.z + 2.5); }""")
    pg.wait_for_timeout(180)
    f0 = pg.evaluate("() => ({ nav: window.__SW.dungeon.navState(), calls: window.__navCalls.slice() })")
    ff = pg.evaluate("""() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true }));
      const navRightAfter = window.__SW.dungeon.navState();
      const dbg = window.__SW.dungeon.debug();
      const cdAttack = dbg.cds && dbg.cds.attack ? dbg.cds.attack : 0;
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', key: 'f', bubbles: true }));
      return { nav: navRightAfter, cdAttack, rt: !!dbg.rt };
    }""")
    pg.evaluate("() => window.__SW.dungeon.simulate(0.5)")
    pg.wait_for_timeout(600)
    f1 = pg.evaluate("() => ({ nav: window.__SW.dungeon.navState(), calls: window.__navCalls.slice() })")
    chk('desktop: PC 키보드 F 공격 — 1회 길찾기 즉시 취소(navTarget 해제) · attack 발동 · 이후 재시작·재호출 0',
        fpre['floor'] == 1 and fpre['active'] and (not fpre['frozen'])
        and f0['nav'].get('active') and len(f0['calls']) == 1
        and (not ff['nav'].get('active')) and ff['rt'] and ff['cdAttack'] > 0
        and (not f1['nav'].get('active')) and len(f1['calls']) == 1,
        {'fpre': fpre, 'f0': f0, 'ff': ff, 'f1': f1})
    pg.evaluate("() => window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' })")
    pg.wait_for_timeout(300)

    chk('desktop: 콘솔 에러·페이지 에러·HTTP 4xx/5xx 0', len(errors) == 0, errors[:5])
    ctx.close()
    return errors


def run_mobile(b, base, out, chk):
    errors = []
    ctx = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
    start_game(pg, base)
    install_nav_spy(pg)
    pg.wait_for_timeout(600)
    g = pg.evaluate(GUIDE_STATE_JS)
    chk('mobile 844×390: 가이드 표시 — 1/3 · 초상화 로드 · [장비 열기] · [건너뛰기]',
        (not g['hidden']) and g['step'] == '1' and '초보 장비' in g['text'] and g['actLabel'] == '장비 열기' and g['imgOk'] and not g['skipHidden'], g)
    bx = pg.evaluate(BOXES_JS)
    ov = {k: overlaps(bx['tut'], bx[k]) for k in ('mhud', 'party', 'hpOrb', 'joy', 'topbar', 'vact')}
    inside = bx['tut'] and bx['tut']['x'] >= 0 and bx['tut']['y'] >= 0 and bx['tut']['r'] <= bx['vw'] and bx['tut']['b'] <= bx['vh']
    left_side = bx['tut'] and bx['tut']['r'] <= bx['vw'] * 0.5
    chk('mobile 844×390: 가이드 배치 — 좌측·화면 안·인물 HUD/파티/조이스틱과 겹침 0', inside and left_side and not any(ov.values()), {'tut': bx['tut'], 'mhud': bx['mhud'], 'party': bx['party'], 'joy': bx['joy'], 'ov': ov})
    shot(pg, os.path.join(out, 'tutorial-autoequip-mobile.png'))
    pg.evaluate("() => { window.__navCalls.length = 0; }")
    pg.wait_for_timeout(1200)
    idle = pg.evaluate("() => ({ calls: window.__navCalls.slice(), nav: window.__SW.dungeon.navState() })")
    chk('mobile 844×390: 15Hz 갱신 중 강제 setNavTarget 0 · 길찾기 비활성', len(idle['calls']) == 0 and not idle['nav'].get('active'), idle)
    pg.evaluate("() => document.getElementById('dgTutSkip').click()")
    pg.wait_for_timeout(700)
    sk = pg.evaluate("() => ({ hidden: document.getElementById('dgTut').hidden, tut: { ...window.__SW.state.rpg.guild.b6.tutorial }, calls: window.__navCalls.slice() })")
    chk('mobile 844×390: [건너뛰기] → 가이드 숨김 · skipped · 추가 setNavTarget 0', sk['hidden'] and sk['tut'].get('skipped') and len(sk['calls']) == 0, sk)
    chk('mobile 844×390: 콘솔 에러·페이지 에러·HTTP 4xx/5xx 0', len(errors) == 0, errors[:5])
    ctx.close()
    return errors


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads' if os.path.isdir('/workspace/downloads') else os.path.join(ROOT, 'downloads'))
    ap.add_argument('--only', choices=['desktop', 'mobile'], default=None, help='한 뷰포트만 실행(호스트 부하 높을 때 분할 실행용)')
    ap.add_argument('--skip-shots', action='store_true', help='스크린샷 재촬영 생략(비용·시간 절약)')
    args = ap.parse_args()
    global SKIP_SHOTS
    SKIP_SHOTS = bool(args.skip_shots)
    os.makedirs(args.out, exist_ok=True)
    srv, port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    checks = []

    def chk(name, cond, detail=''):
        checks.append((name, bool(cond), detail))
        print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)[:400]) if detail and not cond else ''), flush=True)

    with sync_playwright() as p:
        glb_parse = parse_glb_real(p, base) if args.only in (None, 'desktop') else None
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        run_desktop(b, base, args.out, chk, glb_parse) if args.only in (None, 'desktop') else None
        run_mobile(b, base, args.out, chk) if args.only in (None, 'mobile') else None
        b.close()
    srv.shutdown()
    passed = sum(1 for _, ok, _ in checks if ok)
    print(f'TOTAL {passed}/{len(checks)} PASS')
    sys.exit(0 if passed == len(checks) else 1)


if __name__ == '__main__':
    main()
