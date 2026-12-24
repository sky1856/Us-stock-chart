#!/usr/bin/env python3
"""🛡️ v81 가방 3D 영웅 — UAL 7등신 + 고급 장비 v2 (gear_detail_v2) 실화면(live) QA

  python3 medieval-guild/qa/live_bag_gear_v2_v81.py [--out /workspace/downloads] [--only all|hero|swap|mobile]

검증
  1) 가방 열기 → UAL 7등신 영웅 + 고급 장비 v2 블록(투구·흉갑/폴드·벨트·견갑 2·카이트 실드·대검) 장착
  2) 카이트 실드 방향 — Idle 포즈에서 뾰족한 끝 아래 · 넓은 윗변 위 (설계 상방 축 world +Y)
  3) 천 물리 망토(ClothChainV49) 길이 — 종아리/무릎 아래까지, 바닥에 닿지 않고 등 뒤로 흐름
  4) 장비 장착/해제 전환 — 전설 세트 → 희귀 검 장착 → 전체 해제 → 일반 세트 → 전설 세트 복귀
  5) 데스크톱 1440×900 / 모바일 가로 844×390 실렌더 + 콘솔 에러 0
출력: downloads/live-v81-bag-gear.png · downloads/live-v81-bag-gear-back.png · downloads/live-v81-bag-gear-mobile.png
"""
import argparse
import base64
import hashlib
import functools
import http.server
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')   # SwiftShader 스레드 수 제한(샌드박스 프로세스 한도 보호)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']

SEED_JS = """() => { const dg = window.__SW.state.rpg.dungeon; dg.inventory.length = 0;
  const push = (u, id, lv, extra) => dg.inventory.push(Object.assign({ uid: u, itemId: id, lv: lv || 0 }, extra || {}));
  push('eq1', 'dg_l_hellfire', 3); push('eq2', 'dg_l_crown', 1); push('eq3', 'dg_l_cuirass', 1);
  push('eq4', 'dg_l_grip', 2); push('eq5', 'dg_l_signet', 2); push('eq6', 'dg_l_treads', 2);
  push('bag1', 'dg_r_ember', 2); push('bag8', 'dg_c_sword', 0); push('bag9', 'dg_c_helm', 0);
  push('bag10', 'dg_c_mail', 0); push('bag11', 'dg_c_gloves', 0); push('bag12', 'dg_c_ring', 0); push('bag13', 'dg_c_boots', 0);
  dg.equipped.weapon = 'eq1'; dg.equipped.helmet = 'eq2'; dg.equipped.armor = 'eq3'; dg.equipped.gloves = 'eq4'; dg.equipped.ring = 'eq5'; dg.equipped.boots = 'eq6';
  dg.stones = 14; dg.gems = { ruby: 2, sapphire: 1, emerald: 0, topaz: 0, amethyst: 0, diamond: 0 };
  dg.inventory[0].runes = []; dg.inventory[0].socketCount = 2;
  window.__SW.store.set(JSON.parse(JSON.stringify(window.__SW.state)));
  try { window.__SW.dungeon.leave(); } catch (e) {}
  return dg.inventory.length; }"""

PROBE_JS = """async () => {
  const THREE = await import('three');
  const DU = await import('./src/dungeon_ui.js');
  const v = DU.getBagHeroViewer(); const o = DU.getBagHeroGearOverlay(); const h = o.getHero();
  const out = { debug: o.debug() };
  out.viewer = { contextLost: v.debug().contextLost, yaw: v.getYaw() };
  if (!h) return out;
  out.showHelm = !!h.showHelm;
  // ── 방패 방향 — 설계 상방(그룹 로컬 -X, Mx 반전 후)의 world 방향 + 상/하 폭 비교
  let shield = null; h.root.traverse(n => { if (n.name === 'GD2_shield_v2') shield = n; });
  if (shield) {
    shield.updateWorldMatrix(true, false);
    const upW = new THREE.Vector3(-1, 0, 0).transformDirection(shield.matrixWorld).normalize();
    const wdW = new THREE.Vector3(0, 0, -1).transformDirection(shield.matrixWorld).normalize();
    const pts = []; const vv = new THREE.Vector3();
    shield.traverse(m => { if (!m.isMesh) return; const pa = m.geometry.attributes.position;
      for (let i = 0; i < pa.count; i += 5) { vv.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); pts.push([vv.x, vv.y, vv.z]); } });
    const proj = pts.map(p => p[0]*upW.x + p[1]*upW.y + p[2]*upW.z);
    const mn = Math.min(...proj), mx = Math.max(...proj), span = mx - mn || 1;
    const band = (lo, hi) => { let wmin = 1e9, wmax = -1e9; let n = 0;
      for (let i = 0; i < pts.length; i++) { const t = (proj[i]-mn)/span; if (t < lo || t > hi) continue; const p = pts[i];
        const w = p[0]*wdW.x + p[1]*wdW.y + p[2]*wdW.z; if (w < wmin) wmin = w; if (w > wmax) wmax = w; n++; }
      return { n, width: +(wmax - wmin).toFixed(3) }; };
    out.shield = { upDotY: +upW.y.toFixed(3), upDir: upW.toArray().map(x=>+x.toFixed(2)), bottomBand: band(0, 0.16), topBand: band(0.84, 1.0) };
  }
  // ── 망토(천 물리) 바운딩 박스
  let cape = null; h.root.traverse(n => { if (n.name && String(n.name).indexOf('cape_v49_mesh') >= 0) cape = n; });
  if (cape) { const bb = new THREE.Box3().setFromObject(cape); out.cape = { minY: +bb.min.y.toFixed(3), maxY: +bb.max.y.toFixed(3), minZ: +bb.min.z.toFixed(3), maxZ: +bb.max.z.toFixed(3) }; }
  return out;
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
    """뷰어 rAF 정지 상태에서 고정 yaw 로 frames 프레임(천 물리·애니메이션 안정화) 후 렌더.
    픽셀 버퍼에서 해시·밝은 픽셀 수를 뽑고(want_png=True 일 때만 PNG dataURL 생성 — 메모리 절약)."""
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


def save_canvas_png(snap, path):
    raw = base64.b64decode(snap['url'].split(',', 1)[1])
    with open(path, 'wb') as f:
        f.write(raw)
    return hashlib.sha256(raw).hexdigest()[:16]


def boot_and_open(pg, base, vw, vh):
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
    pg.evaluate(SEED_JS)
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('[data-dg=inventory]').click()")
    pg.wait_for_timeout(700)
    pg.wait_for_function("!!document.querySelector('.dg-hero-view canvas')", timeout=30000)
    # UAL 7등신 영웅 로드 + 첫 장착 완료 대기 (evaluate 가 Promise 를 기다린다)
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


def layout_js():
    return """() => { const Q = (s) => document.querySelector(s); const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
      const inter = (a, b) => a && b && !(a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1);
      const cols = ['.dg-bag-hero', '.dg-bag-mid', '.dg-bag-right'].map((s) => R(Q(s)));
      let colOverlap = 0; for (let i = 0; i < cols.length; i += 1) for (let j = i + 1; j < cols.length; j += 1) if (inter(cols[i], cols[j])) colOverlap += 1;
      const stage = R(Q('.dg-hero-stage')); const canvas = R(Q('.dg-hero-view canvas'));
      const slots = [...document.querySelectorAll('.gbag-slot')].map(R);
      let slotOverlap = 0; for (let i = 0; i < slots.length; i += 1) for (let j = i + 1; j < slots.length; j += 1) if (inter(slots[i], slots[j])) slotOverlap += 1;
      const slotsInside = slots.filter((s) => s && stage && s.l >= stage.l - 2 && s.r <= stage.r + 2 && s.t >= stage.t - 4 && s.b <= stage.b + 4).length;
      const cells = [...document.querySelectorAll('.dg-inv-cell')].map(R).filter((c) => c && c.w > 0);
      const grid = R(Q('.dg-inv-grid')); const mid = R(Q('.dg-bag-mid'));
      return { win: [innerWidth, innerHeight], drawer: R(Q('#dgDrawer')), cols, colOverlap, stage, canvas, slots: slots.length, slotOverlap, slotsInside,
        cells: cells.length, grid, mid, gridOverflow: !!(grid && mid && (grid.r > mid.r + 2 || grid.l < mid.l - 2)),
        bodyScroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], tab: Q('#dgDrawer').dataset.tab }; }"""


def run_desktop_hero(pg, base, args, check, errs):
    boot_and_open(pg, base, 1440, 900)
    lay = pg.evaluate(layout_js())
    check('데스크톱: 가방 드로어 equip 탭 · 3열 겹침 0 · 8슬롯 무대 안 · 24칸 격자',
          lay['tab'] == 'equip' and lay['colOverlap'] == 0 and lay['slots'] == 8 and lay['slotOverlap'] == 0 and lay['slotsInside'] == 8 and lay['cells'] == 24,
          {k: lay[k] for k in ['cols', 'slots', 'slotOverlap', 'slotsInside', 'cells']})
    check('데스크톱: 3D 영웅 캔버스 크기(≥240×400)', lay['canvas'] and lay['canvas']['w'] >= 240 and lay['canvas']['h'] >= 400, lay['canvas'])

    snap0 = step_viewer(pg, 0.55, 30)
    probe = pg.evaluate(PROBE_JS)
    dbg = probe['debug']
    parts = dbg.get('parts', [])
    slots = dbg.get('slots', {})
    check('가방 3D 영웅: UAL 7등신(v49) 로드 · warrior · 고급 장비 v2 블록 7슬롯 + 장갑/부츠',
          dbg['status'] == 'ready' and dbg['heroClass'] == 'warrior' and slots.get('helm') == 1 and slots.get('chest') == 1 and slots.get('belt') == 1
          and slots.get('shoulderL') == 1 and slots.get('shoulderR') == 1 and slots.get('weaponR') == 1 and slots.get('offhandL') == 1
          and slots.get('gauntletL') == 1 and slots.get('gauntletR') == 1 and slots.get('greaveL') == 1 and slots.get('greaveR') == 1
          and any(x['part'] == 'warrior_helm_gd2' for x in parts) and any(x['part'] == 'warrior_cuirass_gd2' for x in parts)
          and any(x['part'] == 'warrior_pauldron_gd2_L' for x in parts) and any(x['part'] == 'warrior_shield_gd2' for x in parts)
          and any(x['part'] == 'warrior_greatsword_gd2' for x in parts),
          {'status': dbg['status'], 'slots': slots, 'parts': [(x['slot'], x['part'], x['kind']) for x in parts]})
    check('가방 3D 영웅: 박스 영웅 숨김 · 고급 장비 블록 attach 오류 0 · 실렌더 밝은 픽셀',
          dbg.get('boxHidden') and len(dbg.get('attachErrors', [])) == 0 and snap0 and snap0['lit'] > 800 and snap0['lost'] is False,
          {'boxHidden': dbg.get('boxHidden'), 'attachErrors': dbg.get('attachErrors'), 'lit': snap0['lit'] if snap0 else None})
    sh = probe.get('shield') or {}
    check('카이트 실드 방향: Idle 포즈에서 뾰족한 끝 아래 · 넓은 윗변 위 (설계 상방 world +Y · 윗변 폭 > 아랫변 폭)',
          sh.get('upDotY', 0) > 0.5 and sh.get('topBand', {}).get('width', 0) > sh.get('bottomBand', {}).get('width', 1) * 1.4, sh)
    cape = probe.get('cape') or {}
    check('천 물리 망토: 종아리/무릎 아래까지 길게(최저 y ≤ 0.45) · 바닥에 닿지 않음(y ≥ 0.05) · 등 뒤로 흐름(z 최소 < -0.25)',
          bool(cape) and cape.get('minY', 9) <= 0.45 and cape.get('minY', 0) >= 0.05 and cape.get('minZ', 0) < -0.25, cape)

    pg.wait_for_timeout(250)
    shot_d = os.path.join(args.out, 'live-v81-bag-gear.png')
    pg.screenshot(path=shot_d, timeout=90000)
    print('SHOT', shot_d, flush=True)
    check('데스크톱: 콘솔·페이지 에러 0 · WebGL 컨텍스트 정상', len(errs) == 0 and snap0 and snap0['lost'] is False, {'errs': errs[:4], 'lost': snap0['lost'] if snap0 else None})


def run_desktop_back(pg, base, args, check, errs):
    """후면 컷 — yaw 를 뒤로 돌리고 망토 체인을 그 자세에서 리셋 후 안정화 → 망토 길이·방패 걸침 확인."""
    boot_and_open(pg, base, 1440, 900)
    snap_back = step_viewer(pg, 3.14159 - 0.42, 34, reset_cape=True, want_png=True)
    shot_back = os.path.join(args.out, 'live-v81-bag-gear-back.png')
    save_canvas_png(snap_back, shot_back)
    print('SHOT', shot_back, flush=True)
    pb = pg.evaluate(PROBE_JS)
    cape_b = pb.get('cape') or {}
    sh_b = pb.get('shield') or {}
    check('후면 렌더: 망토가 등 뒤로 길게(최저 y ≤ 0.50) 흐리고 화면 밖으로 잘리지 않음 · 바닥에 닿지 않음',
          snap_back and snap_back['lit'] > 400 and cape_b.get('minY', 9) <= 0.50 and cape_b.get('minY', 0) >= 0.05,
          {'lit': snap_back['lit'] if snap_back else None, 'cape': cape_b})
    check('후면 렌더: 방패 방향 유지(상방 world +Y) · 콘솔·페이지 에러 0 · 컨텍스트 정상',
          sh_b.get('upDotY', 0) > 0.5 and len(errs) == 0 and snap_back and snap_back['lost'] is False,
          {'shield': sh_b, 'errs': errs[:4]})


def run_desktop_swap(pg, base, args, check, errs):
    boot_and_open(pg, base, 1440, 900)
    snap0 = step_viewer(pg, 0.55, 8)
    probe0 = pg.evaluate(PROBE_JS)
    p0 = probe0['debug']
    hash_leg = snap0['hash']

    # ① 희귀 잿불 장검(한손검) 장착 → 무기 블록이 longsword(v48) 로 교체
    pg.evaluate("(() => { const c = document.querySelector('.dg-inv-cell[data-uid=bag1]'); if (c) c.click(); })()")
    pg.wait_for_timeout(400)
    pg.evaluate("document.querySelector('.gbag-equipbtn[data-dg-act=equip]').click()")
    pg.wait_for_timeout(700)
    snap_sword = step_viewer(pg, 0.55, 4)
    p_sword = pg.evaluate(PROBE_JS)
    hash_sword = snap_sword['hash']
    wpart = [x for x in p_sword['debug']['parts'] if x['slot'] == 'weaponR']
    check('장착 ①: 희귀 잿불 장검(한손검) 장착 → 무기 블록 대검 v2 → v48 장검(longsword) 교체 · 캔버스 변화',
          bool(wpart) and wpart[0]['part'] == 'longsword' and wpart[0]['kind'] == 'sword' and hash_sword != hash_leg,
          {'weapon': wpart[:1], 'h': [hash_leg, hash_sword]})

    # ② 전체 해제 → 빈손·민머리·맨몸(방패만 유지)
    pg.evaluate("() => { for (const sl of ['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']) { try { window.__SW.dispatch({ type: 'DUNGEON_UNEQUIP', slot: sl }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    snap_none = step_viewer(pg, 0.55, 4)
    p_none = pg.evaluate(PROBE_JS)
    hash_none = snap_none['hash']
    none_slots = p_none['debug']['slots']
    check('해제 ②: 전부 해제 → 투구·갑옷(4)·무기·장갑·부츠 제거(민머리·빈손) · 방패(자동)만 유지 · showHelm false · 캔버스 변화',
          list(none_slots.keys()) == ['offhandL'] and none_slots.get('offhandL') == 1 and p_none.get('showHelm') is False
          and hash_none != hash_sword and hash_none != hash_leg, {'slots': none_slots, 'showHelm': p_none.get('showHelm'), 'h': hash_none})

    # ③ 일반 세트 장착
    pg.evaluate("() => { for (const u of ['bag8', 'bag9', 'bag10', 'bag11', 'bag12', 'bag13']) { try { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: u }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    snap_com = step_viewer(pg, 0.55, 4)
    p_com = pg.evaluate(PROBE_JS)
    hash_com = snap_com['hash']
    com_slots = p_com['debug']['slots']
    check('장착 ③: 일반 세트(녹슨 철검·묘지 순찰 투구·낡은 사슬 갑옷·장갑·부츠) → 투구·갑옷 4·무기(longsword)·장갑 2·부츠 2·방패 재부착 · 캔버스 변화',
          com_slots.get('helm') == 1 and com_slots.get('chest') == 1 and com_slots.get('belt') == 1 and com_slots.get('shoulderL') == 1 and com_slots.get('weaponR') == 1
          and com_slots.get('gauntletL') == 1 and com_slots.get('greaveL') == 1 and com_slots.get('offhandL') == 1 and p_com.get('showHelm') is True
          and hash_com not in (hash_none, hash_leg), {'slots': com_slots, 'h': hash_com})

    # ④ 전설 세트 복귀 → 대검 v2·투구 v2 복원
    pg.evaluate("() => { for (const u of ['eq1', 'eq2', 'eq3', 'eq4', 'eq5', 'eq6']) { try { window.__SW.dispatch({ type: 'DUNGEON_EQUIP', uid: u }); } catch (e) {} } try { window.__SW.dungeon.leave(); } catch (e) {} }")
    pg.wait_for_timeout(800)
    snap_bk = step_viewer(pg, 0.55, 6)
    p_bk = pg.evaluate(PROBE_JS)
    hash_bk = snap_bk['hash']
    bk_parts = p_bk['debug']['parts']
    check('복귀 ④: 전설 세트 재장착 → 고급 대검 v2·투구 v2 복원 · 방패 유지 · 캔버스 변화',
          any(x['part'] == 'warrior_greatsword_gd2' for x in bk_parts) and any(x['part'] == 'warrior_helm_gd2' for x in bk_parts)
          and p_bk['debug']['slots'].get('offhandL') == 1 and hash_bk not in (hash_com, hash_none, hash_sword),
          {'h': hash_bk, 'com': hash_com, 'none': hash_none, 'sword': hash_sword, 'weapon': [x['part'] for x in bk_parts if x['slot'] == 'weaponR'], 'ctxLost': p_bk['viewer']['contextLost']})
    sh2 = (p_bk.get('shield') or {})
    check('복귀 ④: 방패 방향 유지(상방 world +Y · 윗변 넓음)', sh2.get('upDotY', 0) > 0.5 and sh2.get('topBand', {}).get('width', 0) > sh2.get('bottomBand', {}).get('width', 1) * 1.4, sh2)
    check('데스크톱(교체): 콘솔·페이지 에러 0 · WebGL 컨텍스트 정상', len(errs) == 0 and p_bk['viewer']['contextLost'] is False, {'errs': errs[:4], 'ctxLost': p_bk['viewer']['contextLost']})


def run_mobile(pg, base, args, check, errs):
    boot_and_open(pg, base, 844, 390)
    lay_m = pg.evaluate(layout_js())
    check('모바일 가로: 3열 겹침 0 · 8슬롯 무대 안 · 24칸 · 페이지 스크롤 없음',
          lay_m['colOverlap'] == 0 and lay_m['slots'] == 8 and lay_m['slotOverlap'] == 0 and lay_m['slotsInside'] == 8 and lay_m['cells'] == 24 and lay_m['bodyScroll'] == [844, 390],
          {k: lay_m[k] for k in ['cols', 'slots', 'cells', 'bodyScroll']})
    check('모바일 가로: 3D 영웅 캔버스(≥200×240)', lay_m['canvas'] and lay_m['canvas']['w'] >= 200 and lay_m['canvas']['h'] >= 240, lay_m['canvas'])
    snap_m = step_viewer(pg, 0.55, 24)
    pm = pg.evaluate(PROBE_JS)
    check('모바일 가로: UAL 7등신 + 고급 장비 v2 렌더 · 방패 방향 유지 · 컨텍스트 정상',
          pm['debug']['status'] == 'ready' and pm['debug']['heroClass'] == 'warrior' and snap_m and snap_m['lit'] > 400 and snap_m['lost'] is False
          and (pm.get('shield') or {}).get('upDotY', 0) > 0.5,
          {'status': pm['debug']['status'], 'lit': snap_m['lit'] if snap_m else None, 'shield': pm.get('shield')})
    pg.wait_for_timeout(250)
    shot_m = os.path.join(args.out, 'live-v81-bag-gear-mobile.png')
    pg.screenshot(path=shot_m, timeout=90000)
    print('SHOT', shot_m, flush=True)
    check('모바일 가로: 콘솔·페이지 에러 0', len(errs) == 0, errs[:4])


def session(browser, base, mode, args, check, errors, attempts=3):
    for k in range(attempts):
        errs = []
        ctx = None
        try:
            if mode == 'mobile':
                ctx = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True)
            else:
                ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(mode.upper() + ' PAGEERROR ' + str(e)[:300]))
            pg.on('console', lambda m: errs.append(mode.upper() + ' CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
            if mode == 'hero':
                run_desktop_hero(pg, base, args, check, errs)
            elif mode == 'back':
                run_desktop_back(pg, base, args, check, errs)
            elif mode == 'swap':
                run_desktop_swap(pg, base, args, check, errs)
            else:
                run_mobile(pg, base, args, check, errs)
            errors.extend(errs)
            ctx.close()
            return
        except Exception as e:  # noqa: BLE001
            print('%s attempt %d failed: %s' % (mode, k + 1, str(e)[:240]), flush=True)
            try:
                if ctx:
                    ctx.close()
            except Exception:  # noqa: BLE001
                pass
            time.sleep(3)
    errors.append(mode.upper() + ' SESSION FAILED AFTER RETRIES')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads')
    ap.add_argument('--only', choices=['all', 'hero', 'back', 'swap', 'mobile'], default='all')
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
                if args.only in ('all', 'hero'):
                    session(browser, base, 'hero', args, check, errors)
                if args.only in ('all', 'back'):
                    session(browser, base, 'back', args, check, errors)
                if args.only in ('all', 'swap'):
                    session(browser, base, 'swap', args, check, errors)
                if args.only in ('all', 'mobile'):
                    session(browser, base, 'mobile', args, check, errors)
            finally:
                browser.close()
    finally:
        srv.shutdown()

    for tmp in ['.v81_tmp_leg.png', '.v81_tmp_sword.png', '.v81_tmp_none.png', '.v81_tmp_com.png', '.v81_tmp_bk.png']:
        try:
            os.remove(os.path.join(args.out, tmp))
        except OSError:
            pass

    print('console/page errors', len(errors), errors[:8])
    failed = [c for c in checks if not c[1]]
    print('TOTAL %d/%d PASS · errors %d' % (len(checks) - len(failed), len(checks), len(errors)))
    return 0 if (not failed and not errors) else 1


if __name__ == '__main__':
    sys.exit(main())
