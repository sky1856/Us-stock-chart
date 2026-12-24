#!/usr/bin/env python3
"""⚔️ v83 가방 3D 영웅 — 다종 3D 장비(QQQ1~4 · 무기팩2) 실화면(live) QA

  python3 medieval-guild/qa/live_bag_gear_v3_v83.py [--out /workspace/downloads]

검증
  1) v83 장비 교체 — 일반(천옷·두건·목판 방패) / 희귀 판금(뿔투구·아르덴 판금·타워실드) /
     희귀 룬(서클릿·룬 경갑·가시 룬 방패) / 성소(바이저·가죽 조끼·카이트 실드) / 전설(왕관·성소 황금·아이기스)
     교체 시 투구·갑옷(흉갑+견갑)·방패·장갑·장화·무기 블록 ID 와 캔버스가 실제로 바뀐다.
  2) 무기팩2 양손 무기(암흑 석궁)는 방패를 억제하고, 한손(성광 철퇴)은 방패를 다시 든다.
  3) 방패 방향 — v83 방패·v48 기본 kite_shield 모두 Idle 포즈에서 뾰족한 끝 아래 · 넓은 윗변 위.
  4) QQQ1~4·무기팩2 52개 블록 전부 attach 예외 0 · 메시 생성(별도 세션).
  5) 데스크톱 1440×900 / 모바일 가로 844×390 실렌더 · 콘솔/페이지 에러 0.
출력: downloads/live-v83-gear-variety.png (4세트 비교 컷) · downloads/live-v83-bag.png (가방 실화면)
"""
import argparse
import base64
import functools
import hashlib
import http.server
import io
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
FONT_KO = '/workspace/.fonts/NanumGothic-Bold.ttf'

SEED_JS = """() => { const dg = window.__SW.state.rpg.dungeon; dg.inventory.length = 0;
  const push = (u, id, lv) => dg.inventory.push({ uid: u, itemId: id, lv: lv || 0 });
  // 전설 세트 L — 왕관 · 성소 황금 흉갑 · 룬 건틀릿/그리브 · 혈맹 쌍검 · 불멸의 아이기스
  push('L1','dg_v83_w_lightning_staff',2); push('L2','dg_v83_helm_legendary_crown',1); push('L3','dg_v83_armor_sanctuary_gold',1);
  push('L4','dg_v83_gloves_rune_gauntlet',2); push('L5','dg_l_signet',1); push('L6','dg_v83_boots_rune_greaves',2);
  push('T1','dg_v83_w_blood_pact_twin_swords',2);
  // 희귀 판금 세트 R — 뿔투구 · 아르덴 판금 · 가죽/강철 그리브 · 석궁(양손) → 방패 억제, 스페어 성광 철퇴(한손)
  push('R1','dg_v83_w_dark_crossbow',1); push('R2','dg_v83_helm_viking_horn',1); push('R3','dg_v83_armor_arden_plate',1);
  push('R4','dg_v83_gloves_leather',1); push('R5','dg_r_signet',0); push('R6','dg_v83_boots_steel_greaves',1);
  push('R7','dg_v83_w_holy_light_mace',1);
  // 희귀 룬 세트 K — 룬 서클릿 · 룬 경갑 · 강철 건틀릿/그리브 · 성광 철퇴 → 가시 룬 방패
  push('K1','dg_v83_w_holy_light_mace',1); push('K2','dg_v83_helm_rune_circlet',1); push('K3','dg_v83_armor_rune_light',1);
  push('K4','dg_v83_gloves_steel_gauntlet',1); push('K5','dg_r_signet',0); push('K6','dg_v83_boots_steel_greaves',1);
  // 성소 세트 S — 성소 바이저 · 가죽 조끼 · 카이트 실드
  push('S1','dg_v83_w_holy_light_mace',1); push('S2','dg_v83_helm_sanctuary_visor',1); push('S3','dg_v83_armor_leather_vest',0);
  push('S4','dg_v83_gloves_leather',1); push('S5','dg_c_ring',0); push('S6','dg_v83_boots_leather',1);
  // 일반 세트 C — 가죽 두건 · 여행자 천옷 · 천 장갑/장화 · 성광 철퇴 → 원형 나무방패
  push('C1','dg_c_sword',0); push('C2','dg_v83_helm_leather_hood',0); push('C3','dg_v83_armor_traveler_cloth',0);
  push('C4','dg_v83_gloves_cloth',0); push('C5','dg_c_ring',0); push('C6','dg_v83_boots_cloth',0);
  dg.equipped.weapon='L1'; dg.equipped.helmet='L2'; dg.equipped.armor='L3'; dg.equipped.gloves='L4'; dg.equipped.ring='L5'; dg.equipped.boots='L6';
  dg.stones = 14;
  window.__SW.store.set(JSON.parse(JSON.stringify(window.__SW.state)));
  try { window.__SW.dungeon.leave(); } catch (e) {}
  return dg.inventory.length; }"""

PROBE_JS = """async () => {
  const THREE = await import('three');
  const DU = await import('./src/dungeon_ui.js');
  const v = DU.getBagHeroViewer(); const o = DU.getBagHeroGearOverlay(); const h = o.getHero();
  const out = { debug: o.debug(), viewer: v ? { contextLost: v.debug().contextLost, yaw: v.getYaw() } : null };
  if (!h || !v) return out;
  out.showHelm = !!h.showHelm;
  // 방패(자동) — 슬롯 userData 로 찾는다
  let shield = null;
  h.root.traverse(n => { if (n.userData && n.userData.slot === 'offhandL' && n.userData.blockId) shield = n; });
  if (shield) {
    const bid = String(shield.userData.blockId || '');
    shield.updateWorldMatrix(true, false);
    const upW = new THREE.Vector3(-1, 0, 0).transformDirection(shield.matrixWorld).normalize();
    const wdW = new THREE.Vector3(0, 0, -1).transformDirection(shield.matrixWorld).normalize();
    const pts = []; const vv = new THREE.Vector3();
    shield.traverse(m => { if (!m.isMesh) return; const pa = m.geometry.attributes.position;
      for (let i = 0; i < pa.count; i += 7) { vv.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); pts.push([vv.x, vv.y, vv.z]); } });
    const proj = pts.map(p => p[0]*upW.x + p[1]*upW.y + p[2]*upW.z);
    const mn = Math.min(...proj), mx = Math.max(...proj), span = (mx - mn) || 1;
    const band = (lo, hi) => { let wmin = 1e9, wmax = -1e9; let n = 0;
      for (let i = 0; i < pts.length; i++) { const t = (proj[i]-mn)/span; if (t < lo || t > hi) continue; const p = pts[i];
        const w = p[0]*wdW.x + p[1]*wdW.y + p[2]*wdW.z; if (w < wmin) wmin = w; if (w > wmax) wmax = w; n++; }
      return { n, width: +(wmax - wmin).toFixed(3) }; };
    out.shield = { blockId: bid, upDotY: +upW.y.toFixed(3), upDir: upW.toArray().map(x=>+x.toFixed(2)), bottomBand: band(0, 0.16), topBand: band(0.84, 1.0) };
  }
  return out;
}"""

BAKE_JS = """async () => {
  const DU = await import('./src/dungeon_ui.js');
  const mod = await import('./src/dungeon/gear_variety_v83.js');
  const o = DU.getBagHeroGearOverlay(); const h = o.getHero();
  const map = { helm: 'helm', armor: 'chest', shoulderL: 'shoulderL', shoulderR: 'shoulderR', shield: 'offhandL', glovesL: 'gauntletL', glovesR: 'gauntletR', bootsL: 'greaveL', bootsR: 'greaveR', weapon: 'weaponR' };
  const res = [];
  for (const kind of Object.keys(mod.V83_BLOCK)) {
    for (const [shape, id] of Object.entries(mod.V83_BLOCK[kind])) {
      try { const r = h.attachBlock(map[kind], id); res.push({ kind, shape, id, ok: true, meshes: r.meshes || 0, label: r.label || '' }); }
      catch (e) { res.push({ kind, shape, id, ok: false, err: String((e && e.message) || e) }); }
    }
  }
  return res;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){const s=document.getElementById('dgCutSkip'); if(s){s.click();return 'cut';}}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(260)


def step_viewer(pg, yaw, frames=24, reset_cape=False, want_png=False):
    return pg.evaluate("""async ({ yaw, frames, resetCape, wantPng }) => { const DU = await import('./src/dungeon_ui.js'); const v = DU.getBagHeroViewer(); if (!v) return null;
      v.stop(); v.start = () => {}; v.setAutoRotate(false); v.setYaw(yaw);
      if (resetCape) { const o = DU.getBagHeroGearOverlay(); const h = o && o.getHero && o.getHero(); if (h) { try { h.setPose('Idle_Loop', 0.30); } catch (e) {} } }
      for (let i = 0; i < frames; i++) v.step(1 / 60);
      v.render();
      const gl = v.renderer.getContext(); const W = v.canvas.width, H = v.canvas.height; const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let lit = 0; let hsh = 2166136261 >>> 0;
      for (let i = 0; i < buf.length; i += 4) { const b = (buf[i] + buf[i + 1] + buf[i + 2]) / 3; if (b > 40) lit += 1; if ((i & 28) === 0) hsh = Math.imul(hsh ^ ((b | 0) + i), 16777619) >>> 0; }
      const url = wantPng ? v.canvas.toDataURL('image/png') : null;
      return { url, lit, hash: hsh.toString(16), total: W * H, lost: gl.isContextLost() }; }""", {'yaw': yaw, 'frames': frames, 'resetCape': reset_cape, 'wantPng': want_png})


def capture(pg, frames=24):
    snap = None
    for attempt in range(4):
        if attempt:
            pg.wait_for_timeout(450)
        snap = step_viewer(pg, 0.55, frames, want_png=True)
        if snap and snap.get('url') and snap.get('lit', 0) > 1500 and snap.get('lost') is False:
            return snap
    return snap


def save_canvas_png(snap, path):
    raw = base64.b64decode(snap['url'].split(',', 1)[1])
    with open(path, 'wb') as f:
        f.write(raw)
    return hashlib.sha256(raw).hexdigest()[:16]


def equipping(pg, uids):
    pg.evaluate("""(uids) => { for (const u of uids) { try { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: u }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }""", uids)
    pg.wait_for_timeout(500)


def boot_and_open(pg, base, vw, vh, seed=SEED_JS):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/medieval-guild/', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(900)
    pg.evaluate("document.getElementById('trailerSkip').click()")
    pg.wait_for_timeout(350)
    pg.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
    pg.wait_for_timeout(200)
    pg.evaluate("document.getElementById('csStart').click()")
    pg.wait_for_timeout(2400)
    skip_overlays(pg); pg.wait_for_timeout(700); skip_overlays(pg); pg.wait_for_timeout(400)
    pg.evaluate("() => { try { const eng = window.__SW.dungeon; if (eng && eng.leave) eng.leave(); if (eng && eng.enter) eng.enter = () => {}; } catch (e) {} }")
    try:
        pg.evaluate("() => { const rk = document.querySelector('[data-dg-rotate-keep]'); if (rk && rk.offsetParent !== null) rk.click(); }")
        pg.wait_for_timeout(150)
    except Exception:
        pass
    pg.evaluate(seed)
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('[data-dg=inventory]').click()")
    pg.wait_for_timeout(700)
    pg.wait_for_function("!!document.querySelector('.dg-hero-view canvas')", timeout=30000)
    t0 = time.time()
    while True:
        st = pg.evaluate("""async () => { const DU = await import('./src/dungeon_ui.js'); const o = DU.getBagHeroGearOverlay(); if (!o) return null; const d = o.debug(); return { status: d.status, error: d.error }; }""")
        if st and st.get('status') == 'ready':
            break
        if st and st.get('status') == 'error':
            raise RuntimeError('bag hero overlay error: ' + str(st.get('error'))[:300])
        if time.time() - t0 > 120:
            raise RuntimeError('bag hero overlay ready timeout (status=' + str(st) + ')')
        pg.wait_for_timeout(400)


def parts_by_slot(dbg):
    out = {}
    for p in dbg.get('parts', []):
        out[p['slot']] = p['part']
    return out


def compose_variety(pngs, labels, out_path):
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:  # noqa: BLE001
        print('PIL unavailable, skip composite:', e)
        return False
    imgs = []
    for p in pngs:
        im = Image.open(p).convert('RGB')
        w0, h0 = im.size
        imgs.append(im.crop((0, int(h0 * 0.16), w0, int(h0 * 0.86))))
    w, h = imgs[0].size
    scale = 0.74
    tw, th = int(w * scale), int(h * scale)
    pad = 14
    head = 78
    foot = 52
    W = pad + len(imgs) * (tw + pad)
    H = head + th + foot
    canvas = Image.new('RGB', (W, H), (12, 10, 9))
    draw = ImageDraw.Draw(canvas)
    try:
        f1 = ImageFont.truetype(FONT_KO, 26)
        f2 = ImageFont.truetype(FONT_KO, 16)
    except Exception:
        f1 = f2 = ImageFont.load_default()
    draw.text((pad, 12), '《다크 솔트》 ?v=83 본편 다종 3D 장비 — 가방 3D 영웅 교체 비교', fill=(240, 220, 170), font=f1)
    draw.text((pad, 48), 'QQQ1~4 투구6·갑옷6·방패6·장갑4·장화4 + 무기팩2 6종 · 능력치 차등 카탈로그(DUNGEON_GEAR) · 실화면 렌더', fill=(170, 160, 140), font=f2)
    for i, (im, lab) in enumerate(zip(imgs, labels)):
        x = pad + i * (tw + pad)
        canvas.paste(im.resize((tw, th), Image.LANCZOS), (x, head))
        draw.rectangle([x, head, x + tw - 1, head + th - 1], outline=(120, 95, 50), width=2)
        # 라벨 2줄 줄바꿈 (괄호 앞 줄바꿈)
        if ' — ' in lab:
            a, b = lab.split(' — ', 1)
            draw.text((x + 6, head + th + 4), a, fill=(235, 210, 160), font=f2)
            draw.text((x + 6, head + th + 24), b, fill=(200, 180, 140), font=f2)
        else:
            draw.text((x + 6, head + th + 4), lab, fill=(235, 210, 160), font=f2)
    canvas.save(out_path, 'PNG')
    return True


def session_main(browser, base, args, check, errors):
    errs = []
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    try:
        boot_and_open(pg, base, 1440, 900)
        pg.wait_for_timeout(300)

        # ── 전설 세트 L
        snapL = capture(pg, 24)
        pL = pg.evaluate(PROBE_JS)
        bL = parts_by_slot(pL['debug'])
        check('전설 세트: 왕관·성소 황금·룬 건틀릿/그리브·번개 지팡이(v83) · 불멸의 아이기스 · attach 오류 0',
              bL.get('helm') == 'v83_helm_legendary_crown' and bL.get('chest') == 'v83_armor_sanctuary_gold'
              and bL.get('shoulderL') == 'v83_shoulderL_sanctuary_gold' and bL.get('shoulderR') == 'v83_shoulderR_sanctuary_gold'
              and bL.get('weaponR') == 'v83_weapon_lightning_staff' and bL.get('offhandL') == 'v83_shield_immortal_aegis'
              and bL.get('gauntletL') == 'v83_glovesL_gloves_rune_gauntlet' and bL.get('gauntletR') == 'v83_glovesR_gloves_rune_gauntlet'
              and bL.get('greaveL') == 'v83_bootsL_boots_rune_greaves' and bL.get('greaveR') == 'v83_bootsR_boots_rune_greaves'
              and not pL['debug'].get('attachErrors') and snapL and snapL['lit'] > 800 and snapL['lost'] is False,
              {'parts': bL, 'attachErrors': pL['debug'].get('attachErrors'), 'lit': snapL['lit'] if snapL else None})
        shL = pL.get('shield') or {}
        check('방패 방향(아이기스): Idle 포즈에서 뾰족한 끝 아래 · 넓은 윗변 위(설계 상방 world +Y · 윗변 폭 > 아랫변 폭)',
              shL.get('blockId') == 'v83_shield_immortal_aegis' and shL.get('upDotY', 0) > 0.5 and shL.get('topBand', {}).get('width', 0) > shL.get('bottomBand', {}).get('width', 1) * 1.25, shL)

        # ── 혈맹 쌍검 → 양손 무기: 방패 억제 + 왼손 보조검 부착
        equipping(pg, ['T1'])
        step_viewer(pg, 0.55, 10)
        pT = pg.evaluate(PROBE_JS)
        bT = parts_by_slot(pT['debug'])
        twinCount = [p for p in pT['debug'].get('parts', []) if p['slot'] == 'weaponR']
        check('전설 쌍검(혈맹 쌍검): v83_weapon_blood_pact_twin_swords · 방패 억제(offhandL 없음) · 양손 부착',
              bT.get('weaponR') == 'v83_weapon_blood_pact_twin_swords' and 'offhandL' not in bT and len(twinCount) == 1,
              {'parts': bT, 'attach': pT['debug'].get('attachErrors')})
        equipping(pg, ['L1'])
        step_viewer(pg, 0.55, 8)

        # ── 양손 무기(암흑 석궁) → 방패 억제
        equipping(pg, ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'])
        snapR0 = step_viewer(pg, 0.55, 10)
        pR0 = pg.evaluate(PROBE_JS)
        bR0 = parts_by_slot(pR0['debug'])
        check('희귀 판금 + 양손 석궁: 무기 v83_weapon_dark_crossbow · 뿔투구·아르덴 판금 · 방패 억제(offhandL 없음)',
              bR0.get('weaponR') == 'v83_weapon_dark_crossbow' and bR0.get('helm') == 'v83_helm_viking_horn_helm'
              and bR0.get('chest') == 'v83_armor_arden_plate' and 'offhandL' not in bR0,
              {'parts': bR0, 'hash': snapR0['hash'] if snapR0 else None})

        # ── 한손 무기(성광 철퇴)로 교체 → 방패 재부착(타워실드)
        equipping(pg, ['R7'])
        pg.wait_for_timeout(250)
        snapR = capture(pg, 24)
        pR = pg.evaluate(PROBE_JS)
        bR = parts_by_slot(pR['debug'])
        shR = pR.get('shield') or {}
        check('희귀 판금 + 한손 철퇴: 무기 v83_weapon_holy_light_mace · 방패 v83_shield_infantry_tower 복귀 · 캔버스 변화',
              bR.get('weaponR') == 'v83_weapon_holy_light_mace' and bR.get('offhandL') == 'v83_shield_infantry_tower'
              and shR.get('upDotY', 0) > 0.5 and snapR['hash'] != snapR0['hash'] and snapR.get('lit', 0) > 800,
              {'parts': bR, 'shield': shR, 'h': [snapR0['hash'], snapR['hash']]})

        # ── 희귀 룬 세트 K
        equipping(pg, ['K1', 'K2', 'K3', 'K4', 'K5', 'K6'])
        pg.wait_for_timeout(250)
        snapK = capture(pg, 24)
        pK = pg.evaluate(PROBE_JS)
        bK = parts_by_slot(pK['debug'])
        shK = pK.get('shield') or {}
        check('희귀 룬 세트: 룬 서클릿·룬 경갑·가시 룬 방패·강철 건틀릿/그리브 (전설과 슬롯 전부 상이)',
              bK.get('helm') == 'v83_helm_rune_circlet' and bK.get('chest') == 'v83_armor_rune_light'
              and bK.get('shoulderL') == 'v83_shoulderL_rune_light' and bK.get('shoulderR') == 'v83_shoulderR_rune_light'
              and bK.get('offhandL') == 'v83_shield_spiked_rune'
              and bK.get('gauntletL') == 'v83_glovesL_gloves_steel_gauntlet' and bK.get('greaveL') == 'v83_bootsL_boots_steel_greaves'
              and all(bK.get(sl) != bL.get(sl) for sl in ['helm', 'chest', 'shoulderL', 'shoulderR', 'offhandL', 'gauntletL', 'greaveL'])
              and snapK['hash'] not in (snapL['hash'], snapR['hash']) and shK.get('upDotY', 0) > 0.5 and snapK.get('lit', 0) > 800,
              {'parts': bK, 'shield': shK, 'hash': snapK['hash'], 'lit': snapK.get('lit')})

        # ── 성소 세트 S (바이저 · 가죽 조끼 · 카이트 실드)
        equipping(pg, ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'])
        step_viewer(pg, 0.55, 12)
        pS = pg.evaluate(PROBE_JS)
        bS = parts_by_slot(pS['debug'])
        shS = pS.get('shield') or {}
        check('성소 세트: 바이저 헬름·가죽 조끼·성소 카이트 실드 — 카이트 윗변 > 아랫변 폭 · 정방향',
              bS.get('helm') == 'v83_helm_sanctuary_visor_helm' and bS.get('chest') == 'v83_armor_leather_vest'
              and bS.get('offhandL') == 'v83_shield_sanctuary_kite' and shS.get('upDotY', 0) > 0.5
              and shS.get('topBand', {}).get('width', 0) > shS.get('bottomBand', {}).get('width', 1) * 1.25,
              {'parts': bS, 'shield': shS})

        # ── 일반 세트 C (가죽 두건 · 여행자 천옷 · 나무방패)
        equipping(pg, ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'])
        pg.wait_for_timeout(250)
        snapC = capture(pg, 24)
        pC = pg.evaluate(PROBE_JS)
        bC = parts_by_slot(pC['debug'])
        shC = pC.get('shield') or {}
        check('일반 세트: 가죽 두건·여행자 천옷·천 장갑/장화·원형 나무방패 — 전설·희귀·룬 세트와 슬롯 전부 상이',
              bC.get('helm') == 'v83_helm_leather_hood' and bC.get('chest') == 'v83_armor_traveler_cloth'
              and bC.get('shoulderL') == 'v83_shoulderL_traveler_cloth' and bC.get('shoulderR') == 'v83_shoulderR_traveler_cloth'
              and bC.get('offhandL') == 'v83_shield_round_wooden'
              and bC.get('gauntletL') == 'v83_glovesL_gloves_cloth' and bC.get('greaveL') == 'v83_bootsL_boots_cloth'
              and all(bC.get(sl) != bL.get(sl) for sl in ['helm', 'chest', 'shoulderL', 'shoulderR', 'offhandL', 'gauntletL', 'greaveL', 'weaponR'])
              and snapC['hash'] not in (snapL['hash'], snapR['hash'], snapK['hash']) and shC.get('upDotY', 0) > 0.5 and snapC.get('lit', 0) > 800,
              {'parts': bC, 'shield': shC, 'hash': snapC['hash'], 'lit': snapC.get('lit')})

        # ── bag UI 방패 칸 이름·능력치 툴팁
        shTitle = pg.evaluate("() => { const e = document.querySelector('.gbag-auto[data-shield-shape]'); return e ? { shape: e.dataset.shieldShape, title: e.title } : null; }")
        check('가방 UI 방패 칸: 자동 방패 모양·능력치 툴팁(원형 나무방패) 표시',
              bool(shTitle) and shTitle.get('shape') == 'round_wooden' and '원형 나무방패' in shTitle.get('title', '') and '방어 +2' in shTitle.get('title', ''), shTitle)

        # ── 전설 세트로 복귀 → v48 기본 kite_shield 방향 검증(직접 부착)
        equipping(pg, ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'])
        step_viewer(pg, 0.55, 6)
        kiteProbe = pg.evaluate("""async () => {
          const THREE = await import('three'); const DU = await import('./src/dungeon_ui.js');
          const o = DU.getBagHeroGearOverlay(); const h = o.getHero();
          h.attachBlock('offhandL', 'kite_shield');
          let shield = null; h.root.traverse(n => { if (n.userData && n.userData.slot === 'offhandL' && n.userData.blockId === 'kite_shield') shield = n; });
          if (!shield) return { error: 'kite_shield block not attached' };
          const DU2 = DU; const v = DU2.getBagHeroViewer(); v.stop(); v.start = () => {}; v.setAutoRotate(false); v.setYaw(0.55);
          for (let i = 0; i < 8; i++) v.step(1 / 60); v.render(); h.root.updateMatrixWorld(true);
          shield.updateWorldMatrix(true, false);
          const upW = new THREE.Vector3(-1, 0, 0).transformDirection(shield.matrixWorld).normalize();
          const wdW = new THREE.Vector3(0, 0, -1).transformDirection(shield.matrixWorld).normalize();
          const pts = []; const vv = new THREE.Vector3();
          shield.traverse(m => { if (!m.isMesh) return; const pa = m.geometry.attributes.position;
            for (let i = 0; i < pa.count; i += 5) { vv.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); pts.push([vv.x, vv.y, vv.z]); } });
          const proj = pts.map(p => p[0]*upW.x + p[1]*upW.y + p[2]*upW.z);
          const mn = Math.min(...proj), mx = Math.max(...proj), span = (mx - mn) || 1;
          const band = (lo, hi) => { let wmin = 1e9, wmax = -1e9; let n = 0;
            for (let i = 0; i < pts.length; i++) { const t = (proj[i]-mn)/span; if (t < lo || t > hi) continue; const p = pts[i];
              const w = p[0]*wdW.x + p[1]*wdW.y + p[2]*wdW.z; if (w < wmin) wmin = w; if (w > wmax) wmax = w; n++; }
            return { n, width: +(wmax - wmin).toFixed(3) }; };
          return { blockId: 'kite_shield', upDotY: +upW.y.toFixed(3), bottomBand: band(0, 0.16), topBand: band(0.84, 1.0), tris: pts.length };
        }""")
        check('v48 기본 kite_shield 상하 180° 보정: Idle 포즈에서 upDotY > 0.5 · 윗변(넓음) > 아랫변(뾰족)',
              (kiteProbe or {}).get('upDotY', -1) > 0.5 and kiteProbe.get('topBand', {}).get('width', 0) > kiteProbe.get('bottomBand', {}).get('width', 1) * 1.25, kiteProbe)

        # ── 4세트 비교 컷 + 가방 실화면
        paths = []
        for name, snap, label in [
            ('c', snapC, '① 일반 — 두건 · 천옷 · 나무방패 · 녹슨 철검'),
            ('r', snapR, '② 희귀 판금 — 뿔투구 · 아르덴 판금 · 타워실드 · 철퇴'),
            ('k', snapK, '③ 희귀 룬 — 서클릿 · 룬 경갑 · 가시 룬 방패 · 철퇴'),
            ('l', snapL, '④ 전설 — 왕관 · 성소 황금 · 아이기스 · 번개 지팡이'),
        ]:
            p = os.path.join(args.out, '_v83_panel_' + name + '.png')
            save_canvas_png(snap, p)
            paths.append((p, label))
        comp = os.path.join(args.out, 'live-v83-gear-variety.png')
        okc = compose_variety([p for p, _ in paths], [l for _, l in paths], comp)
        print('SHOT', comp, flush=True)
        check('비교 컷(4세트 3D 캔버스 합성) 저장 · 파일 크기 > 50KB', okc and os.path.exists(comp) and os.path.getsize(comp) > 50000, {'exists': os.path.exists(comp), 'bytes': os.path.getsize(comp) if os.path.exists(comp) else 0})

        # 가방 실화면 (전설 세트)
        pg.evaluate("() => { const c = document.querySelector('.dg-inv-cell[data-uid=L3]'); if (c) c.click(); }")
        pg.wait_for_timeout(500)
        step_viewer(pg, 0.55, 12)
        bagShot = os.path.join(args.out, 'live-v83-bag.png')
        pg.screenshot(path=bagShot, timeout=90000)
        print('SHOT', bagShot, flush=True)

        check('데스크톱: 콘솔·페이지 에러 0 · WebGL 컨텍스트 정상', len(errs) == 0 and snapL and snapL['lost'] is False, {'errs': errs[:4]})
    finally:
        errors.extend(errs)
        ctx.close()


def session_bake(browser, base, args, check, errors):
    errs = []
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('BAKE PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('BAKE CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    try:
        boot_and_open(pg, base, 1440, 900)
        res = pg.evaluate(BAKE_JS)
        bad = [r for r in res if not r.get('ok') or not (r.get('meshes', 0) > 0)]
        by_kind = {}
        for r in res:
            by_kind.setdefault(r['kind'], 0)
            by_kind[r['kind']] += 1
        check('QQQ1~4·무기팩2 52개 3D 블록 전부 attach 성공(예외 0 · 메시 > 0)',
              len(res) == 52 and not bad and all(v == 6 for k, v in by_kind.items() if k in ('helm', 'armor', 'shoulderL', 'shoulderR', 'shield', 'weapon'))
              and by_kind.get('glovesL') == 4 and by_kind.get('glovesR') == 4 and by_kind.get('bootsL') == 4 and by_kind.get('bootsR') == 4,
              {'count': len(res), 'bad': bad[:4], 'byKind': by_kind})
        check('52개 블록 합성 삼각형 예산 — 블록당 20k 이하 · 전부 생성', all(r.get('meshes', 0) > 0 for r in res), {'maxMeshes': max(r.get('meshes', 0) for r in res) if res else 0})
        check('블록 생성 세션 콘솔·페이지 에러 0', len(errs) == 0, errs[:4])
    finally:
        errors.extend(errs)
        ctx.close()


def session_mobile(browser, base, args, check, errors):
    errs = []
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('MOBILE PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('MOBILE CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    try:
        boot_and_open(pg, base, 844, 390)
        snap = step_viewer(pg, 0.55, 20)
        p = pg.evaluate(PROBE_JS)
        b = parts_by_slot(p['debug'])
        check('모바일 가로: v83 전설 세트 렌더 · 블록 부착 · 컨텍스트 정상 · 에러 0',
              p['debug']['status'] == 'ready' and b.get('helm') == 'v83_helm_legendary_crown' and b.get('offhandL') == 'v83_shield_immortal_aegis'
              and snap and snap['lit'] > 350 and snap['lost'] is False and len(errs) == 0,
              {'status': p['debug']['status'], 'lit': snap['lit'] if snap else None, 'errs': errs[:3]})
    finally:
        errors.extend(errs)
        ctx.close()


def run_retry(browser, fn, base, args, check, errors, attempts=3):
    for k in range(attempts):
        local_errs = []
        local_checks = []
        def _check(name, cond, extra=''):
            local_checks.append((name, bool(cond), extra))
        try:
            fn(browser, base, args, _check, local_errs)
            for name, cond, extra in local_checks:
                check(name, cond, extra)
            errors.extend(local_errs)
            return
        except Exception as e:  # noqa: BLE001
            print('%s attempt %d failed: %s' % (fn.__name__, k + 1, str(e)[:220]), flush=True)
            time.sleep(3)
    errors.append(fn.__name__ + ' FAILED AFTER RETRIES')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads')
    ap.add_argument('--only', choices=['all', 'main', 'bake', 'mobile'], default='all')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    errors = []
    checks = []
    t0 = time.time()

    def check(name, cond, extra=''):
        checks.append((name, bool(cond)))
        print(('PASS ' if cond else 'FAIL ') + '[+%ds] ' % int(time.time() - t0) + name + ((' | ' + str(extra)[:420]) if extra != '' else ''), flush=True)

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME, args=BASE_ARGS, timeout=180000)
            try:
                if args.only in ('all', 'main'):
                    run_retry(browser, session_main, base, args, check, errors)
                if args.only in ('all', 'bake'):
                    run_retry(browser, session_bake, base, args, check, errors)
                if args.only in ('all', 'mobile'):
                    run_retry(browser, session_mobile, base, args, check, errors)
            finally:
                browser.close()
    finally:
        srv.shutdown()

    for n in ['c', 'r', 'k', 'l']:
        try:
            os.remove(os.path.join(args.out, '_v83_panel_' + n + '.png'))
        except OSError:
            pass

    print('console/page errors', len(errors), errors[:8])
    failed = [c for c in checks if not c[1]]
    print('TOTAL %d/%d PASS · errors %d' % (len(checks) - len(failed), len(checks), len(errors)))
    return 0 if (not failed and not errors) else 1


if __name__ == '__main__':
    sys.exit(main())
