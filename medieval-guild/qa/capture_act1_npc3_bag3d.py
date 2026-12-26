#!/usr/bin/env python3
"""act1.html 실화면 캡처·검증 — ① 고향 마을 NPC 3종 .glb 실배치 ② 가방 가운데 3D 주인공 프리뷰.

  python3 qa/capture_act1_npc3_bag3d.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-npc3-village-live.png        대장장이·잡화상·여관 주인 실게임 3패널 (640×480 ×3 = 1920×480)
  act1-bag-3d-hero.png              데스크톱 1280×720 가방 — 가운데 실제 3D 주인공(천 상의·바지·신발 + 유품 검)
  act1-bag-3d-hero-crop.png         #bagHero 영역 확대 크롭
  act1-bag-3d-hero-mobile.png       모바일 가로 844×390(노치 safe-area 시뮬레이션) 가방
  /workspace/work/act1_npc3_<id>.png           NPC 개별 실화면
  /workspace/work/act1_npc3_bag3d_probe.json   실측 프로브

검증:
  A) NPC 3종 — villageInfo().stats.npcs.glaced === 3 · glb 'glb' · 근접 말풍선 labelsVisible >= 1
  B) 가방 3D — Act1BagHeroPreview.info(): state 'ready' · rig.ready · cloth(상의/바지/신발) · swordVisible
     · 드래그 360° 회전(yaw 변화) · 장착 해제/재장착 실시간 반영 · 가방 닫힘 시 루프 정지(절전) 후 재개
  C) 라벨 겹침 0 — 슬롯 라벨(em) vs 슬롯 프레임 실측(capture_act1_bag_labels.py 와 같은 MEASURE_JS)
"""
import argparse, functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright
from PIL import Image

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'

MEASURE_JS = """() => {
  const round = (v) => Math.round(v * 100) / 100;
  const out = { bad: 0, total: 0, minLabelTopGap: 99, minLabelBottomGap: 99 };
  for (const id of ['slotsL', 'slotsR', 'potRow']) {
    const box = document.getElementById(id);
    const slots = Array.from(box.querySelectorAll('.a1-slot'));
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i], sr = s.getBoundingClientRect(), em = s.querySelector('em'), er = em.getBoundingClientRect();
      const overlapFrame = Math.min(sr.bottom, er.bottom) - Math.max(sr.top, er.top);
      let nextGap = null;
      if (id === 'slotsL' || id === 'slotsR') { const nx = slots[i + 1]; if (nx) nextGap = round(nx.getBoundingClientRect().top - er.bottom); }
      const topGap = round(er.top - sr.bottom);
      out.total++;
      if (overlapFrame > 0.01 || (nextGap != null && nextGap < 0.5)) out.bad++;
      if (topGap < out.minLabelTopGap) out.minLabelTopGap = topGap;
      if (nextGap != null && nextGap < out.minLabelBottomGap) out.minLabelBottomGap = nextGap;
    }
  }
  const card = document.querySelector('#a1Bag .a1-bag-card').getBoundingClientRect();
  const hero = document.getElementById('bagHero').getBoundingClientRect();
  const body = document.querySelector('#a1Bag .a1-bag-body');
  out.card = [round(card.left), round(card.top), round(card.right), round(card.bottom)];
  out.hero = [round(hero.left), round(hero.top), round(hero.right), round(hero.bottom)];
  out.cardInViewport = card.left >= 0 && card.top >= 0 && card.right <= innerWidth + 0.5 && card.bottom <= innerHeight + 0.5;
  out.bodyScroll = [body.scrollHeight, body.clientHeight, body.scrollWidth, body.clientWidth];
  out.viewport = [innerWidth, innerHeight];
  return out;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def boot_to_village(pg, base):
    """오두막 기상 스킵 → 상자 → 회상 시네마 스킵 → 유품 수령 → 문 밖 고향 마을."""
    pg.goto(base + '/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
    pg.wait_for_timeout(700)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=12000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=15000)
    pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
    try:
        pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=12000)
    except Exception:
        pass
    pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=20000)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=20000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
    pg.wait_for_timeout(250)
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(600)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=20000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(500)


def wait_village_ready(pg):
    pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)


def set_cam_yaw(pg, target):
    """게임 카메라 궤도(camYaw = atan2(cam.x-player.x, cam.z-player.z)) 를 Z·X 키로 목표값까지 돌린다."""
    return pg.evaluate("""async (target) => {
      const cam = window.Act1World.cam, p = window.A1.player;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const read = () => Math.atan2(cam.position.x - p.x, cam.position.z - p.z);
      for (let i = 0; i < 220; i++) {
        const cur = read(); const d = wrap(target - cur);
        if (Math.abs(d) < 0.04) break;
        const code = d < 0 ? 'KeyZ' : 'KeyX';
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        await new Promise((r) => setTimeout(r, Math.min(800, Math.max(70, Math.abs(d) / 1.4 * 700))));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
        await new Promise((r) => setTimeout(r, 80));
      }
      return +read().toFixed(3);
    }""", target)


def npc_shot(pg, px, pz, cam_yaw, out_path, tag):
    """플레이어를 NPC 옆(시선 수직)에 세우고 카메라 궤도를 돌려 NPC 가 가려지지 않게 찍는다."""
    pg.evaluate("([x, z]) => { const p = window.A1.player; p.x = x; p.z = z; }", [px, pz])
    pg.wait_for_timeout(300)
    got = set_cam_yaw(pg, cam_yaw)
    try:
        pg.wait_for_function("() => { const v = window.Act1World.villageInfo(); return v.stats.npcs.labelsVisible >= 1; }", timeout=20000, polling=300)
    except Exception:
        pass
    pg.wait_for_timeout(1000)
    pg.screenshot(path=out_path, timeout=120000)
    info = pg.evaluate("""(tag) => {
      const v = window.Act1World.villageInfo(); const n = v.stats.npcs;
      const cam = window.Act1World.cam, T = window.THREE;
      const out = { placed: n.placed, glb: n.glb, labels: n.labels, labelsVisible: n.labelsVisible, breath: n.breath, list: n.list, screen: {} };
      for (const it of n.list) {
        const w = new T.Vector3(it.x, it.y + it.height * 0.55, it.z).project(cam);
        const w2 = new T.Vector3(it.x, it.y + it.height + 0.34, it.z).project(cam);
        out.screen[it.id] = { x: Math.round((w.x + 1) / 2 * innerWidth), y: Math.round((1 - w.y) / 2 * innerHeight), label: [Math.round((w2.x + 1) / 2 * innerWidth), Math.round((1 - w2.y) / 2 * innerHeight)], ndcZ: Math.round(w.z * 1000) / 1000 };
      }
      return out;
    }""", tag)
    info['camYaw'] = got
    return info


def open_bag(pg):
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_function("() => window.Act1BagHeroPreview && window.Act1BagHeroPreview.info && window.Act1BagHeroPreview.info().state === 'ready' && window.Act1BagHeroPreview.info().frames > 2", timeout=90000, polling=300)


def run_desktop(pw, base):
    out = {}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:200]) if m.type == 'error' else None)
    boot_to_village(pg, base)
    wait_village_ready(pg)

    npcs = pg.evaluate("() => window.Act1World.villageInfo().stats.npcs")
    out['npcs_stats_boot'] = npcs

    # 3패널 — 플레이어를 NPC 옆(시선 수직)에 세우고 카메라 궤도를 NPC 정면 쪽으로 돌려 찍는다
    panels = []
    shots = {}
    for nid, px, pz, cy in [('blacksmith', 7.82, -4.42, -0.80), ('generalMerchant', 6.51, 7.14, -1.50), ('innkeeper', -4.82, -4.14, 0.35)]:
        p = os.path.join(WORK, 'act1_npc3_%s.png' % nid)
        info = npc_shot(pg, px, pz, cy, p, nid)
        shots[nid] = {'path': p, 'stats': info}
        # 중앙 640×480 크롭 → 3패널 합성
        im = Image.open(p).convert('RGB')
        w, h = im.size
        cw, ch = 640, 480
        crop = im.crop(((w - cw) // 2, (h - ch) // 2 - 20, (w - cw) // 2 + cw, (h - ch) // 2 - 20 + ch))
        panels.append(crop)
        sc = info.get('screen', {})
        print('npc', nid, 'labelsVisible', info.get('labelsVisible'), 'screen', json.dumps(sc, ensure_ascii=False), flush=True)
    sheet = Image.new('RGB', (640 * 3, 480), (12, 10, 8))
    for i, pnl in enumerate(panels):
        sheet.paste(pnl, (640 * i, 0))
    out['village_sheet'] = os.path.join(DOWNLOADS, 'act1-npc3-village-live.png')
    sheet.save(out['village_sheet'])
    out['npc_shots'] = shots

    # ── B) 가방 3D 주인공 프리뷰 (데스크톱)
    open_bag(pg)
    pg.evaluate("() => { const P = window.Act1BagHeroPreview; P.setAutoRotate(false); P.setYaw(0.34); }")
    pg.wait_for_timeout(1200)
    info_before = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-bag-3d-hero.png'), timeout=120000)
    hb = pg.evaluate("() => { const r = document.getElementById('bagHero').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }")
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-bag-3d-hero-crop.png'),
                  clip={'x': max(0, hb[0] - 200), 'y': max(0, hb[1] - 12), 'width': (hb[2] - hb[0]) + 400, 'height': min(720, (hb[3] - hb[1]) + 24)}, timeout=120000)
    pg.screenshot(path=os.path.join(WORK, 'act1_bag_hero3d_elem.png'),
                  clip={'x': hb[0], 'y': hb[1], 'width': hb[2] - hb[0], 'height': hb[3] - hb[1]}, timeout=120000)
    measure = pg.evaluate(MEASURE_JS)

    # 드래그 360° 회전 — 캔버스 가운데에서 오른쪽으로 60px 드래그
    cbox = pg.evaluate("() => { const r = document.querySelector('#bagHero canvas.a1-hero3d-canvas').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }")
    yaw0 = pg.evaluate("() => window.Act1BagHeroPreview.info().yaw")
    pg.mouse.move(cbox[0], cbox[1])
    pg.mouse.down()
    pg.mouse.move(cbox[0] + 30, cbox[1], steps=6)
    pg.mouse.move(cbox[0] + 60, cbox[1], steps=6)
    mid = pg.evaluate("() => ({ yaw: window.Act1BagHeroPreview.info().yaw, dragging: window.Act1BagHeroPreview.info().dragging })")
    pg.mouse.up()
    pg.wait_for_timeout(200)
    after_drag = pg.evaluate("() => ({ yaw: window.Act1BagHeroPreview.info().yaw, dragging: window.Act1BagHeroPreview.info().dragging })")

    # 장착 해제/재장착 실시간 반영 — 천 상의/바지/신발(armor·pants·boots) · 유품 무기(weapon)
    def rig_snap():
        return pg.evaluate("() => { const i = window.Act1BagHeroPreview.info(); return { eq: i.rig.equipped, cloth: i.rig.cloth.clothPartVisible, sword: i.rig.swordVisible, sig: i.equipSig, canvasInBag: i.canvasInBag }; }")
    out_before = rig_snap()
    pg.evaluate("() => { const A = window.A1; ['armor', 'pants', 'boots', 'weapon'].forEach((s) => A.unequipGear(s)); }")
    pg.wait_for_timeout(600)
    out_unequipped = rig_snap()
    pg.evaluate("""() => { const A = window.A1; const own = A.allOwnedGear();
      for (const id of ['cloth_top', 'cloth_pants', 'cloth_boots']) { const it = own.find((g) => g.id === id); if (it) A.equipGear(it); }
      const w = own.find((g) => g.kind === 'heirloom'); if (w) A.equipGear(w);
    }""")
    pg.wait_for_timeout(600)
    out_re = rig_snap()
    equip_test = {'before': out_before, 'unequipped': out_unequipped, 're': out_re}
    info_after_eq = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    pg.evaluate("() => { const P = window.Act1BagHeroPreview; P.setYaw(0.34); P.setAutoRotate(false); }")
    pg.wait_for_timeout(500)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-bag-3d-hero.png'), timeout=120000)

    # 가방 닫힘 → 루프 정지(절전) · 다시 열기 → 재개
    f0 = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(500)
    c1 = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    pg.wait_for_timeout(500)
    c2 = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_function("() => window.Act1BagHeroPreview.info().frames > %d" % (c2['frames'] + 3), timeout=30000, polling=300)
    r1 = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    sleep_test = {'beforeClose': {'running': f0['running'], 'frames': f0['frames'], 'sleep': f0['sleepCount']},
                  'closed': {'running': c1['running'], 'frames': c1['frames'], 'sleep': c1['sleepCount']},
                  'stillClosed': {'running': c2['running'], 'frames': c2['frames']},
                  'reopened': {'running': r1['running'], 'frames': r1['frames'], 'canvasInBag': r1['canvasInBag'], 'state': r1['state']}}

    out['desktop'] = {'info_before': info_before, 'info_after_eq': info_after_eq, 'measure': measure,
                      'drag': {'yaw0': yaw0, 'mid': mid, 'after': after_drag}, 'equipTest': equip_test, 'sleepTest': sleep_test,
                      'errors': errs[:8]}
    print('desktop bag', json.dumps({'state': info_before['state'], 'size': info_before['size'], 'rig': {k: info_before['rig'][k] for k in ('ready', 'armed', 'swordVisible', 'capeVisible', 'mixamoClips')}, 'cloth': info_before['rig']['cloth'], 'labelsBad': measure['bad']}, ensure_ascii=False), flush=True)
    print('drag', json.dumps(out['desktop']['drag'], ensure_ascii=False), flush=True)
    print('equip', json.dumps(equip_test, ensure_ascii=False)[:700], flush=True)
    print('sleep', json.dumps(sleep_test, ensure_ascii=False), flush=True)
    ctx.close(); br.close()
    return out


def run_mobile(pw, base):
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=MOBILE_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:200]) if m.type == 'error' else None)
    boot_to_village(pg, base)
    wait_village_ready(pg)
    pg.evaluate("() => { document.documentElement.style.setProperty('--safe-left', '59px'); document.documentElement.style.setProperty('--safe-right', '59px'); }")
    pg.wait_for_timeout(200)
    open_bag(pg)
    pg.evaluate("() => { const P = window.Act1BagHeroPreview; P.setAutoRotate(false); P.setYaw(0.34); }")
    pg.wait_for_timeout(900)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-bag-3d-hero-mobile.png'), timeout=120000)
    info = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    m = pg.evaluate(MEASURE_JS)
    # 터치 드래그(포인터 이벤트) — 터치로도 360° 회전
    cbox = pg.evaluate("() => { const r = document.querySelector('#bagHero canvas.a1-hero3d-canvas').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }")
    y0 = pg.evaluate("() => window.Act1BagHeroPreview.info().yaw")
    pg.mouse.move(cbox[0], cbox[1]); pg.mouse.down(); pg.mouse.move(cbox[0] - 40, cbox[1], steps=8); pg.mouse.up()
    pg.wait_for_timeout(200)
    y1 = pg.evaluate("() => window.Act1BagHeroPreview.info().yaw")
    print('mobile bag', json.dumps({'state': info['state'], 'size': info['size'], 'bad': m['bad'], 'cardInViewport': m['cardInViewport'], 'hero': m['hero'], 'dragDelta': round(y1 - y0, 3)}, ensure_ascii=False), flush=True)
    ctx.close(); br.close()
    return {'info': info, 'measure': m, 'dragDelta': round(y1 - y0, 3), 'errors': errs[:8]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default=os.path.join(WORK, 'act1_npc3_bag3d_probe.json'))
    ap.add_argument('--only', default='')
    args = ap.parse_args()
    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {}
    with sync_playwright() as pw:
        if args.only in ('', 'desktop'):
            out['desktop_run'] = run_desktop(pw, base)
        if args.only in ('', 'mobile'):
            out['mobile_run'] = run_mobile(pw, base)
    srv.shutdown()
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('probe →', args.probe)


if __name__ == '__main__':
    main()
