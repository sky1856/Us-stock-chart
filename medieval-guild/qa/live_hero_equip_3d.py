#!/usr/bin/env python3
"""⚔️ 가방 3D 영웅 v2 — 실제 3D 영웅 + 6.5~7등신 비율 + v4.6 자체 화염·오라 · 실화면(live) QA

  python3 qa/live_hero_equip_3d.py [--out /workspace/downloads] [--no-shots] [--only all|preview|desktop|mobile]

1) qa/hero_equip_3d_preview.html (독립 뷰어 2개) — 헤드리스 Chromium(SwiftShader WebGL)
   · 부팅·콘솔 에러 0
   · 실제 3D 영웅(hero3d_v43 createHero3D) 4직업·성별 리그 조립(tris 8k~15k · 스킨드 메시)
   · 6.5~7등신 비율 리거(hero_proportions_v48) — 머리 0.78배·다리/허리 연장·슬림화 적용
   · 전설/속성 무기 → v4.6 무기 엣지 화염(createFlameCore style:'weapon') · 캐릭터 오라(createAuraEffect)
   · 속성 5종(화염·냉기·번개·암흑·신성) 각각 오라 element·화염 프리셋 매핑 + 머리 픽셀 차이(maxHeadDiff) 0
   · 등급 5단계 → hero3d setEquip(armorGrade/legendary) 매핑 · 일반 장비는 VFX 없음
   · 자동 회전(step) · 마우스 드래그 · CDP 터치 드래그 · 임시 뷰어 dispose 1회 해제
2) 본편 가방 실화면 — 실제 게임 부팅 → 가방(장비) 열기 → 2D 종이인형 자리에 3D 영웅 뷰어 확인
   · 데스크톱 1280×800 — 장비창 + 3D 영웅 + 전설 화염 무기/오라 · 컬럼 겹침 0 · 스크린샷
   · 모바일 390×844 — 슬롯 버튼 겹침 0 · 무대 안에 수납 · 스크린샷
   · 장비 장착/해제 즉시 반영 · 드래그 회전 · 닫기 시 정지/재열기 재개 · 콘솔 에러 0
출력: downloads/bag-hero-3d-v47-desktop.png · downloads/bag-hero-3d-v47-mobile.png (+ 비교 컷)
"""
import argparse
import functools
import hashlib
import http.server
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

PRESET_BY_ELEMENT = {'flame': 'inferno', 'frost': 'soul', 'arcane': 'cursed', 'shadow': 'cursed', 'holy': 'holy'}
CLASS_WEAPON = {'warrior': 'greatsword', 'archer': 'bow', 'mage': 'staff', 'assassin': 'dagger'}
RIGHT_SPEC_JS = "{ classId: 'warrior', gender: 'M', head: { style: 'crown', rarity: 'legendary', element: 'flame' }, torso: { style: 'paladin', rarity: 'legendary', element: 'flame' }, handR: { style: 'greatsword', rarity: 'legendary', element: 'flame' }, handL: { style: 'shield', rarity: 'legendary', element: 'flame', auraTrigger: false } }"
VIEWER_JS = "async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); return v ? v.debug() : null; }"
LUMA_JS = """async () => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); const gl = v.renderer.getContext(); const W = v.canvas.width, H = v.canvas.height; v.render();
  const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); let s = 0, nz = 0;
  for (let i = 0; i < buf.length; i += 4) { const l = (buf[i] + buf[i+1] + buf[i+2]) / 3; s += l; if (l > 24) nz += 1; }
  return { luma: Math.round(s / (W * H) * 10) / 10, lit: nz, total: W * H, lost: gl.isContextLost() }; }"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def launch_browser(p, args, tries=6, delay=6):
    """샌드박스 스레드 한도(pthread_create EAGAIN)로 런치가 튕길 때를 대비한 재시도 런처."""
    last = None
    for i in range(tries):
        try:
            return p.chromium.launch(executable_path=CHROME, args=args, timeout=180000)
        except Exception as e:  # noqa: BLE001
            last = e
            print('launch retry %d/%d: %s' % (i + 1, tries, str(e)[:120]), flush=True)
            time.sleep(delay)
    raise last


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def safe_screenshot(pg, path, timeout=30000, tries=8):
    """스레드 한도(샌드박스)로 playwright 파일 쓰기 스레드 생성이 튕길 때 재시도하는 스크린샷."""
    last = None
    for i in range(tries):
        try:
            pg.screenshot(path=path, timeout=timeout)
            return True
        except RuntimeError as e:  # can't start new thread
            last = e
            print('screenshot retry %d/%d: %s' % (i + 1, tries, str(e)[:80]), flush=True)
            time.sleep(3)
    raise last


def canvas_hash(pg, which):
    url = pg.evaluate("(w) => { const v = w === 'R' ? window.__HEQ.viewerR : window.__HEQ.viewerL; v.render(); return v.canvas.toDataURL('image/png'); }", which)
    return hashlib.sha256(url.encode('utf-8')).hexdigest()[:16], len(url)


def canvas_luma(pg, which):
    return pg.evaluate("""(w) => { const v = w === 'R' ? window.__HEQ.viewerR : window.__HEQ.viewerL;
      const c = document.createElement('canvas'); c.width = v.canvas.width; c.height = v.canvas.height;
      const g = c.getContext('2d'); g.drawImage(v.canvas, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
      let s = 0, nz = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i+1] + d[i+2]) / 3; s += l; if (l > 24) nz += 1; }
      return { luma: Math.round(s / (d.length / 4) * 10) / 10, lit: nz, total: d.length / 4 }; }""", which)


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){const s=document.getElementById('dgCutSkip'); if(s){s.click();return 'cut';}}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(260)


def boot_game_and_open_bag(pg, base):
    """게임 부팅 → 전사/남 선택 → 마을 진입 → 전설 화염 장비 세트 착용 → 가방(장비) 열기."""
    pg.goto(base + '/', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(900)
    pg.evaluate("document.getElementById('trailerSkip').click()")
    pg.wait_for_timeout(350)
    pg.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("document.getElementById('csStart').click()")
    pg.wait_for_timeout(2400)
    skip_overlays(pg)
    pg.wait_for_timeout(700)
    skip_overlays(pg)
    pg.wait_for_timeout(400)
    # QA: 헤드리스 SwiftShader 에서 게임 루프와 뷰어 루프가 동시에 돌면 과부하·컨텍스트 손실이 나므로
    #     가방 검사 중에는 엔진 RAF 루프를 멈춰 둔다(틱이 일어난 뒤에는 각 단계에서 다시 leave()). 상태·UI는 그대로 동작.
    pg.evaluate("() => { try { if (window.__SW.dungeon && window.__SW.dungeon.leave) window.__SW.dungeon.leave(); } catch (e) { /* noop */ } }")
    # 세로 화면 회전 안내가 떠 있으면 '세로로 계속 보기'로 닫는다(가방 열기 전).
    try:
        pg.evaluate("() => { const rk = document.querySelector('[data-dg-rotate-keep]'); if (rk && rk.offsetParent !== null) rk.click(); }")
        pg.wait_for_timeout(150)
    except Exception:
        pass
    pg.evaluate("""() => { const dg = window.__SW.state.rpg.dungeon; const push = (u, id, lv) => dg.inventory.push({ uid: u, itemId: id, lv: lv || 0 });
      push('bag1', 'dg_l_hellfire', 3); push('bag2', 'dg_l_crown', 1); push('bag3', 'dg_l_cuirass', 1); push('bag4', 'dg_r_ember', 2);
      push('bag5', 'dg_c_sword', 0); push('bag6', 'dg_c_gloves', 0); push('bag7', 'dg_l_signet', 2); push('bag8', 'dg_l_treads', 2);
      push('bag9', 'dg_c_helm', 0); push('bag10', 'dg_c_mail', 0);
      dg.equipped.weapon = 'bag1'; dg.equipped.helmet = 'bag2'; dg.equipped.armor = 'bag3'; dg.equipped.gloves = 'bag6';
      dg.equipped.ring = 'bag7'; dg.equipped.boots = 'bag8';
      window.__SW.store.set(JSON.parse(JSON.stringify(window.__SW.state)));
      try { window.__SW.dungeon.leave(); } catch (e) { /* noop */ } }""")
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('[data-dg=inventory]').click()")
    pg.wait_for_timeout(600)
    opened = True
    try:
        pg.wait_for_function("!!document.querySelector('.dg-hero-view canvas')", timeout=20000)
    except Exception as e:  # noqa: BLE001
        diag = pg.evaluate("""() => { const hv = document.querySelector('.dg-hero-view'); const dr = document.getElementById('dgDrawer'); return { drawerHidden: dr && dr.hidden, tab: dr && dr.dataset.tab, hasHeroView: !!hv, hvClass: hv && hv.className, hasCanvas: !!(hv && hv.querySelector('canvas')), drawerText: dr ? dr.innerText.slice(0, 160) : null, modalHidden: document.getElementById('dgModal') && document.getElementById('dgModal').hidden, phase: window.__SW && window.__SW.state.phase }; }""")
        print('BAG OPEN WAIT FAILED:', diag, str(e)[:200], flush=True)
        opened = False
    pg.wait_for_timeout(900)
    return opened


def bag_layout(pg):
    return pg.evaluate("""() => {
      const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
      const stage = document.querySelector('.dg-hero-stage');
      const phase = document.querySelector('.dg-hero-view canvas');
      const drawer = document.getElementById('dgDrawer');
      const stageR = R(stage);
      const slots = [...document.querySelectorAll('.dg-hero-stage .dg-eq-slot')].map(R);
      let l = 0; for (let i = 0; i < slots.length; i += 1) for (let j = i + 1; j < slots.length; j += 1) if (slots[i] && slots[j]) { const a = slots[i], b = slots[j]; const inter = !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1); if (inter) l += 1; }
      const inside = slots.filter((s) => s && stageR && s.left >= stageR.left - 1 && s.right <= stageR.right + 1 && s.top >= stageR.top - 1 && s.bottom <= stageR.bottom + 1).length;
      const cols = ['.dg-bag-hero', '.dg-bag-mid', '.dg-bag-right'].map((s) => R(document.querySelector(s)));
      let colOverlap = 0; for (let i = 0; i < cols.length; i += 1) for (let j = i + 1; j < cols.length; j += 1) if (cols[i] && cols[j]) { const a = cols[i], b = cols[j]; if (!(a.right <= b.left + 1.5 || b.right <= a.left + 1.5 || a.bottom <= b.top + 1.5 || b.bottom <= a.top + 1.5)) colOverlap += 1; }
      const inv = document.querySelector('.dg-inv-grid');
      const invR = R(inv);
      const midR = R(document.querySelector('.dg-bag-mid'));
      const invOverflow = !!(invR && midR && (invR.right > midR.right + 2 || invR.left < midR.left - 2));
      const cells = [...document.querySelectorAll('.dg-inv-cell')].map(R).filter((c) => c && c.w > 0);
      const dgR = R(drawer);
      return { stage: stageR, canvas: R(phase), slots, slotOverlaps: l, slotsInsideStage: inside, slotCount: slots.length,
               cols, colOverlap, invR, midR, invOverflow, drawer: dgR, cells: cells.length, cellMinW: cells.length ? Math.min(...cells.map((c) => c.w)) : 0,
               spriteGone: !document.querySelector('.dg-hero-sprite'), win: [window.innerWidth, window.innerHeight] };
    }""")


def qa_preview(browser, base, check, errors, args):
    ctx = browser.new_context(viewport={'width': 1180, 'height': 860}, device_scale_factor=1, has_touch=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PREVIEW PAGEERROR ' + str(e)[:400]))
    pg.on('console', lambda m: errors.append('PREVIEW CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
    warns = []
    pg.on('console', lambda m: warns.append(m.text[:200]) if ('WebGL' in m.text and 'ReadPixels' not in m.text) or ('context' in m.text.lower() and 'ReadPixels' not in m.text) else None)
    pg.goto(base + '/qa/hero_equip_3d_preview.html', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function('window.__HEQ && (window.__HEQ.ok || window.__HEQ.error)', timeout=120000)
    err = pg.evaluate('window.__HEQ.error')
    if err:
        print('PREVIEW BOOT ERROR', err[:1500])
        ctx.close()
        return

    d0 = pg.evaluate('({L: window.__HEQ.viewerL.debug(), R: window.__HEQ.viewerR.debug()})')
    # QA 중에는 RAF 자동 루프를 멈추고 명시적 step/render 로만 그린다(SwiftShader 부하 축소)
    pg.evaluate('window.__HEQ.stop()')
    dL, dR = d0['L'], d0['R']
    print('PREVIEW L:', {k: dL[k] for k in ['meshes', 'skinned', 'heroClass', 'equip', 'envApplied']}, 'tris', dL['hero']['tris'] if dL['hero'] else None)
    print('PREVIEW R:', {k: dR[k] for k in ['meshes', 'skinned', 'heroClass', 'equip', 'envApplied']}, 'tris', dR['hero']['tris'] if dR['hero'] else None)
    check('프리뷰 부팅 — 실제 3D 영웅 리그(스킨드 메시) 좌/우', bool(dL['hero'] and dR['hero']) and dL['hero']['active'] and dR['hero']['active'] and dL['skinned'] > 0 and dR['skinned'] > 0 and 8000 <= dL['hero']['tris'] <= 15000 and 8000 <= dR['hero']['tris'] <= 15000)
    check('환경맵 적용', dL['envApplied'] and dR['envApplied'])
    check('비율 리거 적용(머리 0.78배 · 다리/허리 연장 · 슬림)', bool(dL['proportions'] and dR['proportions']) and dL['proportions']['preset']['headScale'] == 0.78 and dL['proportions']['preset']['thighStretch'] > 1 and dL['proportions']['preset']['waistStretch'] > 1 and dL['proportions']['preset']['torsoScaleXZ'] < 1 and 'Head' in dL['proportions']['nodes'] and dL['proportions']['liftY'] > 0.05)
    check('일반 장비(L): 화염·오라 없음 · 영웅 프리셋 없음', len(dL['flames']) == 0 and dL['aura'] is None and dL['plan']['trigger']['active'] is False and all(v == '' for v in dL['hero']['equip'].values()))
    check('전설+화염(R): v4.6 무기 화염(createFlameCore weapon 리본 3 + 불씨)', len(dR['flames']) == 1 and dR['flames'][0]['style'] == 'weapon' and dR['flames'][0]['preset'] == 'inferno' and dR['flames'][0]['stats']['ribbons'] == 3 and dR['flames'][0]['stats']['particles'] > 0 and dR['flames'][0]['stats']['cards'] == 0)
    check('전설+화염(R): v4.6 오라(발밑 링 + 등뒤 레이어 · motes)', bool(dR['aura']) and dR['aura']['element'] == 'flame' and dR['aura']['target'] == 'character' and dR['aura']['stats']['layers'] == 2 and dR['aura']['stats']['particles'] > 0)
    check('전설+화염(R): hero3d 5소켓 프리셋 장착(왕관·용비늘·화염대검·황금방패)', dR['hero']['equip'] == {'HelmetSocket': 'crown_helm', 'L_PauldronSocket': 'dragon_pauldron', 'R_PauldronSocket': 'dragon_pauldron', 'R_SwordSocket': 'flame_sword', 'L_ShieldSocket': 'gold_kite_shield'})
    lumaL, lumaR = canvas_luma(pg, 'L'), canvas_luma(pg, 'R')
    hL0, _ = canvas_hash(pg, 'L'); hR0, _ = canvas_hash(pg, 'R')
    check('캔버스에 영웅 실제 렌더(밝은 픽셀 존재)', lumaL['lit'] > 400 and lumaR['lit'] > 400 and lumaR['luma'] > lumaL['luma'], {'L': lumaL, 'R': lumaR})
    check('일반 vs 전설+화염 캔버스 픽셀 상이', hL0 != hR0, f'{hL0} vs {hR0}')
    if not args.no_shots:
        pg.evaluate('window.__HEQ.setYaw("L", 0.46); window.__HEQ.setYaw("R", 0.20); window.__HEQ.step(10, 1/60)')
        out_cmp = os.path.join(args.out, 'hero-equip-3d-v47-compare.png')
        safe_screenshot(pg, out_cmp, timeout=30000)
        print('SHOT', out_cmp, flush=True)

    # 속성 5종 → 오라 element · 화염 프리셋 · 머리 픽셀 차이(maxHeadDiff) 0
    head_diffs = {}
    for el in ['flame', 'frost', 'arcane', 'shadow', 'holy']:
        plan = pg.evaluate("""(el) => { const H = window.__HEQ; const p = H.setR({ classId: 'warrior', gender: 'M', handR: { style: 'greatsword', rarity: 'legendary', element: el } }); H.step(6, 1 / 60); return { trigger: p.trigger, flame: p.flame }; }""", el)
        hd = pg.evaluate("window.__HEQ.measureHeadDiff('R')")
        dbg = pg.evaluate('window.__HEQ.viewerR.debug()')
        head_diffs[el] = hd['diff']
        check(f'속성 {el}: 오라 {el} · 화염 프리셋 {PRESET_BY_ELEMENT[el]} · 머리 가림 0', plan['trigger']['auraElement'] == el and plan['flame']['preset'] == PRESET_BY_ELEMENT[el] and bool(dbg['aura']) and dbg['aura']['element'] == el and hd['hasAura'] and hd['diff'] == 0, {'src': plan['trigger']['source'], 'headDiff': hd['diff'], 'px': hd.get('px')})
    check('오라 5종 모두 머리(얼굴) 픽셀 차이 0 (maxHeadDiff 0)', all(v == 0 for v in head_diffs.values()), head_diffs)

    # 4직업·성별 — 실제 영웅 리그 교체 + 무기 화염 부착 (여성은 리그 내부 클래스명이 f+직업)
    print('LOST after elements:', pg.evaluate('({L: window.__HEQ.viewerL.debug().contextLost, R: window.__HEQ.viewerR.debug().contextLost})'), flush=True)
    for cls, gender in [('warrior', 'M'), ('archer', 'F'), ('mage', 'M'), ('assassin', 'F')]:
        r = pg.evaluate("""([cls, gender, weapon]) => { const H = window.__HEQ;
          const p = H.setR({ classId: cls, gender: gender, handR: { style: weapon, rarity: 'legendary', element: 'flame' } }); H.step(4, 1 / 60);
          const d = H.viewerR.debug(); return { hero: d.hero, flames: d.flames, aura: d.aura && d.aura.element, prop: d.proportions && d.proportions.preset.headScale }; }""", [cls, gender, CLASS_WEAPON[cls]])
        exp_flames = 2 if cls == 'assassin' else 1
        cls_ok = r['hero']['baseCls'] == cls and (r['hero']['cls'] == cls or r['hero']['cls'] == 'f' + cls)
        check(f'{cls}/{gender}: 영웅 리그 교체 · 화염 {exp_flames}소켓 · 비율 0.78', cls_ok and r['hero']['gender'] == gender and 8000 <= r['hero']['tris'] <= 15000 and len(r['flames']) == exp_flames and r['aura'] == 'flame' and r['prop'] == 0.78, {'tris': r['hero']['tris'], 'cls': r['hero']['cls'], 'flames': [f['socket'] for f in r['flames']]})

    # 등급 → hero3d setEquip 매핑 / 일반·희귀는 VFX 없음 (투구·몸통·무기 등급을 함께 올린다)
    print('LOST after classes:', pg.evaluate('({L: window.__HEQ.viewerL.debug().contextLost, R: window.__HEQ.viewerR.debug().contextLost})'), flush=True)
    for rarity, exp_grade, exp_flame in [('common', 'common', 0), ('rare', 'rare', 0), ('legendary', 'legendary', 1)]:
        r = pg.evaluate("""([rarity]) => { const H = window.__HEQ; const p = H.setR({ classId: 'warrior', gender: 'M', head: { style: 'crown', rarity: rarity }, torso: { style: 'paladin', rarity: rarity }, handR: { style: 'greatsword', rarity: rarity } }); H.step(3, 1 / 60); const d = H.viewerR.debug(); return { equip: d.equip, flames: d.flames.length, aura: !!d.aura, hero: d.hero.equip }; }""", [rarity])
        check(f'등급 {rarity}: hero3d armorGrade {exp_grade} · 화염 {exp_flame} · 오라 {exp_flame}', r['equip']['armorGrade'] == exp_grade and r['flames'] == exp_flame and (1 if r['aura'] else 0) == exp_flame, r)

    # 자동 완만한 턴
    yaw_a = pg.evaluate('window.__HEQ.viewerL.getYaw()')
    pg.evaluate("() => { window.__HEQ.viewerL.setAutoRotate(true); for (let i = 0; i < 30; i += 1) window.__HEQ.viewerL.step(1 / 60); }")
    yaw_b = pg.evaluate('window.__HEQ.viewerL.getYaw()')
    pg.evaluate('window.__HEQ.viewerL.setAutoRotate(false)')
    check('자동 회전: 0.5초에 yaw 약 +0.27rad', 0.15 < (yaw_b - yaw_a) < 0.45, f'{yaw_a:.3f} → {yaw_b:.3f}')

    # 마우스 드래그 360°
    pg.evaluate('window.__HEQ.setR(%s)' % RIGHT_SPEC_JS)
    box = pg.locator('#canvasL').bounding_box()
    cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    yaw0 = pg.evaluate('window.__HEQ.viewerL.getYaw()')
    pg.mouse.move(cx, cy); pg.mouse.down()
    for i in range(1, 13):
        pg.mouse.move(cx + i * 14, cy); pg.wait_for_timeout(10)
    pg.mouse.up()
    yaw1 = pg.evaluate('window.__HEQ.viewerL.getYaw()')
    dm = pg.evaluate('window.__HEQ.viewerL.debug()')
    check('마우스 드래그: 360° yaw 회전', abs(yaw1 - yaw0) > 0.8 and dm['dragMoves'] > 0 and dm['dragging'] is False, f'{yaw0:.2f} → {yaw1:.2f}, moves={dm["dragMoves"]}')

    # 터치 드래그 (CDP touch events)
    boxR = pg.locator('#canvasR').bounding_box()
    tx, ty = boxR['x'] + boxR['width'] / 2, boxR['y'] + boxR['height'] / 2
    yawR0 = pg.evaluate('window.__HEQ.viewerR.getYaw()')
    cdp = ctx.new_cdp_session(pg)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': tx, 'y': ty, 'id': 1}]})
    for i in range(1, 13):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': tx - i * 12, 'y': ty, 'id': 1}]})
        pg.wait_for_timeout(10)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    yawR1 = pg.evaluate('window.__HEQ.viewerR.getYaw()')
    dmR = pg.evaluate('window.__HEQ.viewerR.debug()')
    check('터치 드래그: yaw 회전', abs(yawR1 - yawR0) > 0.6 and dmR['dragMoves'] > 0, f'{yawR0:.2f} → {yawR1:.2f}, moves={dmR["dragMoves"]}')
    pg.evaluate('window.__HEQ.setYaw("R", 0.18)'); pg.evaluate('window.__HEQ.setYaw("L", 0.52)')

    # dispose 1회 해제
    print('LOST before dispose:', pg.evaluate('({L: window.__HEQ.viewerL.debug().contextLost, R: window.__HEQ.viewerR.debug().contextLost})'), flush=True)
    t = pg.evaluate('window.__HEQ.testDispose()')
    print('LOST after dispose:', pg.evaluate('({L: window.__HEQ.viewerL.debug().contextLost, R: window.__HEQ.viewerR.debug().contextLost})'), flush=True)
    print('disposeTest:', {k: t[k] for k in ['planOk', 'd1', 'd2']}, 'after1.mem', t['after1']['memory'])
    check('임시 뷰어: 전설 세트 적용(영웅·화염·오라)', t['planOk'] is True and t['before']['hero']['active'] is True and len(t['before']['flames']) >= 1 and t['before']['aura'] is not None)
    check('dispose 1차: 자원 해제', t['d1']['alreadyDisposed'] is False and t['d1']['disposed'] > 10)
    check('dispose 후 뷰어 지오메트리 0 복귀 (공유 영웅 텍스처·재질 캐시는 유지)', t['after1']['memory']['geometries'] == 0 and t['after1']['memory']['textures'] <= t['before']['memory']['textures'], {'before': t['before']['memory'], 'after': t['after1']['memory']})
    check('dispose 2차: 중복 해제 없음', t['d2']['alreadyDisposed'] is True and t['d2']['disposed'] == 0 and t['d2']['disposeCalls'] == 2)

    if warns:
        print('PREVIEW WebGL warnings:', warns[:8], flush=True)
    ctx.close()


def qa_desktop(browser, base, check, errors, args):
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('DESKTOP PAGEERROR ' + str(e)[:400]))
    pg.on('console', lambda m: errors.append('DESKTOP CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
    if not boot_game_and_open_bag(pg, base):
        print('DESKTOP boot/bag open failed — errors:', errors[:8], flush=True)
        ctx.close(); return
    dbg = pg.evaluate(VIEWER_JS)
    lay = bag_layout(pg)
    check('데스크톱: 가방 열기 → .dg-hero-view 캔버스에 3D 영웅 뷰어 연결(2D 종이인형 교체)', bool(dbg) and dbg['hero']['active'] is True and lay['spriteGone'] is True)
    if dbg:
        print('DESKTOP viewer:', {k: dbg[k] for k in ['heroClass', 'heroGender', 'equip', 'envApplied', 'sizes']}, 'tris', dbg['hero']['tris'], 'flames', len(dbg['flames']), 'aura', (dbg['aura'] or {}).get('element'))
    check('데스크톱: 실제 3D 영웅(전사) + 전설 화염 대검 + 화염 오라', bool(dbg) and dbg['hero']['cls'] == 'warrior' and 8000 <= dbg['hero']['tris'] <= 15000 and len(dbg['flames']) == 1 and dbg['flames'][0]['preset'] == 'inferno' and bool(dbg['aura']) and dbg['aura']['element'] == 'flame' and dbg['equip']['weaponKind'] == 'greatsword' and dbg['equip']['legendary'] is True, (dbg or {}).get('plan', {}).get('trigger'))
    check('데스크톱: 6.5~7등신 비율 리거 적용(머리 0.78배)', bool(dbg and dbg['proportions']) and dbg['proportions']['preset']['headScale'] == 0.78 and dbg['proportions']['liftY'] > 0.05 and 'Head' in dbg['proportions']['nodes'], (dbg or {}).get('proportions'))
    luma = pg.evaluate(LUMA_JS)
    check('데스크톱: 뷰어 캔버스에 영웅이 실제로 그려짐(밝은 픽셀)', luma['lit'] > 300, luma)
    print('DESKTOP layout:', {k: lay[k] for k in ['stage', 'slotCount', 'slotOverlaps', 'slotsInsideStage', 'colOverlap', 'invOverflow', 'drawer', 'cellMinW', 'spriteGone']})
    check('데스크톱: 가방 3단 컬럼 서로 겹침 0 (영웅 무대 · 격자 · 상세)', lay['colOverlap'] == 0 and lay['invOverflow'] is False and lay['slotCount'] == 6 and lay['slotOverlaps'] == 0 and lay['slotsInsideStage'] == 6)

    # 대표 스크린샷 — 장비창 연 상태 + 3D 영웅 + 전설 화염 무기/오라 (상호작용 테스트 전에 먼저 촬영)
    pg.evaluate("async () => { const v = (await import('./src/dungeon_ui.js')).getBagHeroViewer(); v.setAutoRotate(false); v.setYaw(0.55); v.render(); }")
    pg.wait_for_timeout(500)
    if not args.no_shots:
        out_d = os.path.join(args.out, 'bag-hero-3d-v47-desktop.png')
        safe_screenshot(pg, out_d, timeout=30000)
        print('SHOT', out_d, flush=True)

    # 장비 장착/해제 즉시 반영 — 희귀 무기(잿불 장검) 로 교체 → 검 외형 · 그 후 전부 해제 → VFX 없음
    pg.evaluate("() => { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: 'bag4' }); try { window.__SW.dungeon.leave(); } catch (e) { /* noop */ } }")
    pg.wait_for_timeout(650)
    d_eq = pg.evaluate(VIEWER_JS)
    check('데스크톱: 무기 교체(전설 → 희귀 잿불 장검) 즉시 반영', bool(d_eq) and d_eq['equip']['weaponKind'] == 'sword' and d_eq['equip']['armorGrade'] == 'legendary' and len(d_eq['flames']) == 1 and d_eq['flames'][0]['preset'] == 'inferno' and d_eq['plan']['trigger']['hasLegendary'] is True, (d_eq or {}).get('equip'))
    pg.evaluate("() => { const dg = window.__SW.state.rpg.dungeon; for (const s of ['weapon','helmet','armor','gloves','ring','boots']) { if (dg.equipped[s]) window.__SW.dispatch({ type: 'DUNGEON_UNEQUIP', slot: s }); } try { window.__SW.dungeon.leave(); } catch (e) { /* noop */ } }")
    pg.wait_for_timeout(650)
    d_un = pg.evaluate(VIEWER_JS)
    check('데스크톱: 전설 장비 전부 해제 → 일반 세트 · 화염/오라 0', bool(d_un) and len(d_un['flames']) == 0 and d_un['aura'] is None and d_un['equip']['legendary'] is False and d_un['equip']['armorGrade'] == 'common' and d_un['plan']['trigger']['active'] is False, (d_un or {}).get('equip'))
    pg.evaluate("""() => { const eq = { weapon: 'bag1', helmet: 'bag2', armor: 'bag3', gloves: 'bag6', ring: 'bag7', boots: 'bag8' }; for (const [slot, uid] of Object.entries(eq)) window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid }); try { window.__SW.dungeon.leave(); } catch (e) { /* noop */ } }""")
    pg.wait_for_timeout(750)
    d_re = pg.evaluate(VIEWER_JS)
    check('데스크톱: 전설 화염 세트 재장착 → 3D 영웅 + 화염·오라 복귀', bool(d_re) and len(d_re['flames']) == 1 and bool(d_re['aura']) and d_re['aura']['element'] == 'flame' and d_re['equip']['legendary'] is True)

    # 드래그 회전
    cb = pg.locator('.dg-hero-view canvas').bounding_box()
    mx, my = cb['x'] + cb['width'] / 2, cb['y'] + cb['height'] / 2
    y0 = pg.evaluate("async () => (await import('./src/dungeon_ui.js')).getBagHeroViewer().getYaw()")
    pg.mouse.move(mx, my); pg.mouse.down()
    for i in range(1, 11):
        pg.mouse.move(mx + i * 8, my); pg.wait_for_timeout(12)
    pg.mouse.up()
    y1 = pg.evaluate("async () => (await import('./src/dungeon_ui.js')).getBagHeroViewer().getYaw()")
    check('데스크톱: 가방 3D 영웅 드래그 360° 회전', abs(y1 - y0) > 0.4, f'{y0:.2f} → {y1:.2f}')

    # 닫기 → 정지 / 다시 열기 → 재개
    pg.evaluate("document.querySelector('.dg-dr-close').click()")
    pg.wait_for_timeout(300)
    st_closed = pg.evaluate("async () => { const v = (await import('./src/dungeon_ui.js')).getBagHeroViewer(); return v ? { running: v.debug().running } : null; }")
    check('데스크톱: 가방 닫으면 뷰어 정지(RAF 중단)', st_closed is not None and st_closed['running'] is False, st_closed)
    pg.evaluate("document.querySelector('[data-dg=inventory]').click()")
    pg.wait_for_timeout(700)
    st_open = pg.evaluate("async () => { const v = (await import('./src/dungeon_ui.js')).getBagHeroViewer(); const d = v.debug(); return { running: d.running, hero: d.hero.active, canvasInView: v.canvas.parentNode && v.canvas.parentNode.classList.contains('dg-hero-view') }; }")
    check('데스크톱: 다시 열면 재개 · 캔버스 재부착 · 같은 뷰어(단일 인스턴스)', st_open['running'] is True and st_open['hero'] is True and st_open['canvasInView'] is True, st_open)
    ctx.close()


def qa_mobile(browser, base, check, errors, args):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append('MOBILE PAGEERROR ' + str(e)[:400]))
    pg.on('console', lambda m: errors.append('MOBILE CONSOLE ' + m.text[:400]) if m.type == 'error' else None)
    if not boot_game_and_open_bag(pg, base):
        print('MOBILE boot/bag open failed — errors:', errors[:8], flush=True)
        ctx.close(); return
    dbg = pg.evaluate(VIEWER_JS)
    lay = bag_layout(pg)
    print('MOBILE layout:', {k: lay[k] for k in ['stage', 'canvas', 'slotCount', 'slotOverlaps', 'slotsInsideStage', 'colOverlap', 'invOverflow', 'drawer', 'win']})
    print('MOBILE slots:', lay['slots'])
    check('모바일 390×844: 가방에 3D 영웅 뷰어 연결', bool(dbg) and dbg['hero']['active'] is True and lay['canvas'] is not None and lay['canvas']['w'] >= 240 and lay['canvas']['h'] >= 240, lay.get('canvas'))
    check('모바일 390×844: 슬롯 버튼 6개 무대 안 수납 · 서로 겹침 0', lay['slotCount'] == 6 and lay['slotOverlaps'] == 0 and lay['slotsInsideStage'] == 6, {'slots': lay['slotCount'], 'overlaps': lay['slotOverlaps'], 'inside': lay['slotsInsideStage']})
    check('모바일 390×844: 3단 → 1열 스택 · 컬럼 겹침 0 · 격자 넘침 0', lay['colOverlap'] == 0 and lay['invOverflow'] is False and lay['drawer']['right'] <= lay['win'][0] + 1 and lay['drawer']['left'] >= -1, {'cols': lay['cols']})
    check('모바일 390×844: 2D 종이인형 제거 · 3D 영웅 렌더(화염·오라)', lay['spriteGone'] is True and bool(dbg) and len(dbg['flames']) == 1 and bool(dbg['aura']))
    luma = pg.evaluate(LUMA_JS)
    check('모바일 390×844: 뷰어 캔버스에 영웅이 실제로 그려짐', luma['lit'] > 300, luma)
    pg.evaluate("async () => { const v = (await import('./src/dungeon_ui.js')).getBagHeroViewer(); v.setAutoRotate(false); v.setYaw(0.55); v.render(); }")
    pg.wait_for_timeout(500)
    if not args.no_shots:
        out_m = os.path.join(args.out, 'bag-hero-3d-v47-mobile.png')
        safe_screenshot(pg, out_m, timeout=30000)
        print('SHOT', out_m, flush=True)
    cb = lay['canvas']
    tx, ty = (cb['left'] + cb['right']) / 2, (cb['top'] + cb['bottom']) / 2
    y0 = pg.evaluate("async () => (await import('./src/dungeon_ui.js')).getBagHeroViewer().getYaw()")
    cdp = ctx.new_cdp_session(pg)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': tx, 'y': ty, 'id': 1}]})
    for i in range(1, 11):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': tx - i * 7, 'y': ty, 'id': 1}]})
        pg.wait_for_timeout(12)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    y1 = pg.evaluate("async () => (await import('./src/dungeon_ui.js')).getBagHeroViewer().getYaw()")
    check('모바일 390×844: 터치 드래그로 3D 영웅 회전', abs(y1 - y0) > 0.3, f'{y0:.2f} → {y1:.2f}')
    ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads')
    ap.add_argument('--no-shots', action='store_true')
    ap.add_argument('--only', choices=['all', 'preview', 'desktop', 'mobile'], default='all')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    srv, port = start_server()
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    errors = []
    checks = []
    t0 = [time.time()]

    def check(name, cond, extra=''):
        checks.append((name, bool(cond)))
        print(('PASS ' if cond else 'FAIL ') + '[+%ds] ' % int(time.time() - t0[0]) + name + ((' | ' + str(extra)[:400]) if extra else ''), flush=True)

    try:
        with sync_playwright() as p:
            browser = launch_browser(p, ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog'])
            try:
                if args.only in ('all', 'preview'):
                    qa_preview(browser, base, check, errors, args)
                if args.only in ('all', 'desktop'):
                    qa_desktop(browser, base, check, errors, args)
                if args.only in ('all', 'mobile'):
                    qa_mobile(browser, base, check, errors, args)
            finally:
                browser.close()
    finally:
        srv.shutdown()

    print('console/page errors', len(errors), errors[:8])
    failed = [c for c in checks if not c[1]]
    print('TOTAL %d/%d PASS · errors %d' % (len(checks) - len(failed), len(checks), len(errors)))
    return 0 if (not failed and not errors) else 1


if __name__ == '__main__':
    sys.exit(main())
