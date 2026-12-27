#!/usr/bin/env python3
"""act1.html 오두막 — 침대 확장·기상 자세·기상 컷신 HUD 숨김 실화면 캡처·검증 (2026-12-26 IMG_3634 "침대가 작아").

  python3 qa/capture_act1_cabin_bed_fix.py      (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-cabin-bed-fix.png          데스크톱 1440×900 — 기상 컷신(누운 자세) · 확장 침대(2.52×1.36m) · HUD 숨김
  /workspace/work/act1_cabin_bed_fix_mobile.png   모바일 가로 844×390 노치 — 같은 컷신
  /workspace/work/act1_cabin_bed_fix_probe.json   실측 프로브

검증:
  A) 침대 크기 — 기준표 BED(act1_cabin_interior_darkengine) 길이 1.92→2.52(+0.60) · 폭 1.16→1.36(+0.20) · 씬에 반영(A1.cabinBed)
  B) 누운 자세 — 머리(뼈 DEF-head)가 베개(z −2.30..−1.84 · 상면 y 0.705) 위 · 발·발끝이 발치판(zF −0.04) 안쪽 여유 ≥ 0.30m · root 통짜 회전 없음(group rot.x=0, 관절 포즈 rig.setWakePose) — 2026-12-27
  C) 충돌 — 침대 두 원(bed·bedFoot) · 기상 착지(1.20,0.00) 는 어떤 충돌체에도 안 걸림(hit 0) · 침대 발치 영역은 막힘
  D) HUD 숨김 — 기상 컷신 동안 body.a1-wake-cine · #hud-v3-root opacity 0 · #a1Zone opacity 0 ·
     Skip/착지 순간 클래스 해제 → 0.55s 페이드 인 뒤 opacity 1 · overlaps=[]/outOfViewport=[] · 영역 배너 복귀
  E) 오류 0 (console/page)
"""
import functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-npc-talk')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
        '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'

WAKE_JS = r"""() => {
  const A = window.A1, T = window.THREE, p = A.player;
  const hud = document.getElementById('hud-v3-root'), zone = document.getElementById('a1Zone');
  const rig = p.heroRig; rig.group.updateMatrixWorld(true);
  const v = new T.Vector3(); const bones = {};
  rig.group.traverse(x => {
    if (x.isBone && /^(DEF-head|DEF-neck|DEF-hips|DEF-footL|DEF-footR|DEF-toeL|DEF-toeR)$/.test(x.name)) {
      x.getWorldPosition(v); bones[x.name] = [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
    }
  });
  return {
    wake: A.opening().wake, pos: { x: p.x, z: p.z }, groupPos: p.group.position.toArray().map(n => +n.toFixed(3)),
    rot: [p.group.rotation.x, p.group.rotation.y, p.group.rotation.z],
    bed: A.cabinBed(), bodyClass: document.body.className,
    hudOpacity: hud ? +getComputedStyle(hud).opacity : null,
    hudPE: hud ? getComputedStyle(hud).pointerEvents : null,
    zoneOpacity: zone ? +getComputedStyle(zone).opacity : null,
    promptOpacity: (() => { const e = document.getElementById('a1Prompt'); return e ? +getComputedStyle(e).opacity : null; })(),
    bones: bones, standBlend: rig.standInfo ? rig.standInfo().blend : null,
    colliders: (window.Act1World.cabinInfo().anchors && window.Act1World.cabinInfo().colliders) || null
  };
}"""

COLLIDE_JS = r"""() => {
  const W = window.Act1World;
  const probe = (x, z) => { const r = W.indoorCollide(x, z); return { x: +r.x.toFixed(3), z: +r.z.toFixed(3), hit: !!r.hit }; };
  const info = W.cabinInfo();
  return {
    colliders: info.colliders,
    atWake: probe(1.20, 0.00),
    oldWake: probe(1.32, -0.78),
    nearChest: probe(-0.15, -0.3),
    bedFootArea: probe(2.3, -0.3),
    bedHeadCorner: probe(1.7, -2.5),
    corridor: probe(1.5, 0.5),
    door: probe(2.4, 1.45)
  };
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


def boot_to_wake(pg, base, vw, vh):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=40)
    pg.wait_for_timeout(120)
    # 기상 컷신을 처음부터 다시 재생해 누운 자세 스틸 컷을 결정론적으로 잡는다
    pg.evaluate("() => window.A1.replayWake()")
    pg.wait_for_timeout(60)


def run_desktop(pw, base):
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond: fails.append('[desktop] ' + msg)
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-80:]))
    boot_to_wake(pg, base, 1440, 900)
    w = pg.evaluate(WAKE_JS)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-cabin-bed-fix.png'), timeout=120000)
    mod = pg.evaluate("""async () => { const M = await import('./src/act1/act1_cabin_interior_darkengine.js'); return M.ANCHORS.bed; }""")
    bed = w['bed'] or {}
    bones = w['bones']
    head = bones.get('DEF-head'); fL = bones.get('DEF-footL'); fR = bones.get('DEF-footR'); tL = bones.get('DEF-toeL'); tR = bones.get('DEF-toeR')
    probe.update({
        'bed': bed, 'modBed': mod, 'wake': w['wake'], 'pos': w['pos'], 'groupPos': w['groupPos'], 'rot': w['rot'], 'bones': bones, 'standBlend': w['standBlend'],
        'hudOpacity': w['hudOpacity'], 'hudPE': w['hudPE'], 'zoneOpacity': w['zoneOpacity'], 'bodyClass': w['bodyClass']
    })
    # A) 침대 크기 — 길이 +0.60 · 폭 +0.20
    chk(bool(bed) and abs(bed.get('length', 0) - 2.52) < 0.005 and abs(bed.get('width', 0) - 1.36) < 0.005 and abs((bed.get('zF', 0) - bed.get('zH', 0)) - 2.52) < 0.005 and abs((bed.get('x1', 0) - bed.get('x0', 0)) - 1.36) < 0.005,
        '침대 기준표 %s' % bed)
    chk(bool(mod) and abs(mod.get('length', 0) - 2.52) < 0.005 and abs(mod.get('width', 0) - 1.36) < 0.005 and mod.get('length', 0) - 1.92 >= 0.55 and mod.get('width', 0) - 1.16 >= 0.195,
        '모듈 BED 기준표 %s' % mod)
    # B) 누운 자세 — 머리가 베개 위 · 발이 발치판 안쪽
    chk(bool(head) and -2.30 <= head[2] <= -1.84 and head[1] >= 0.72, '머리 뼈가 베개 위가 아님 %s' % (head,))
    chk(all(b is not None for b in (fL, fR, tL, tR)) and all(bed.get('zF', -0.04) - b[2] >= 0.30 for b in (fL, fR, tL, tR)),
        '발이 발치판 안쪽 여유 부족 %s %s %s %s' % (fL, fR, tL, tR))
    chk(all(bed.get('x0', 0) + 0.05 <= b[0] <= bed.get('x1', 3) - 0.05 for b in (fL, fR, tL, tR)), '발이 침대 폭 밖 %s %s %s %s' % (fL, fR, tL, tR))
    hipsB = bones.get('DEF-hips')
    chk(abs(w['pos']['x'] - 2.325) < 0.01 and abs(w['pos']['z'] + 0.52) < 0.01 and abs(w['groupPos'][1]) < 0.01 and abs(w['rot'][0]) < 0.001 and abs(w['rot'][2]) < 0.001,
        '누운 자세 기준점 불일치 pos=%s gp=%s rot=%s' % (w['pos'], w['groupPos'], w['rot']))
    chk(bool(hipsB) and 0.60 <= hipsB[1] <= 0.76 and -1.60 <= hipsB[2] <= -1.25,
        '누운 골반(관절 포즈) 위치 이상 %s' % (hipsB,))
    chk(abs(w['rot'][1]) < 0.01, '누운 자세 yaw %s' % w['rot'][1])
    # D) HUD 숨김 — 컷신 중
    chk(w['wake']['active'] and w['wake']['hudHidden'] and 'a1-wake-cine' in (w['bodyClass'] or '') and w['hudOpacity'] == 0 and w['hudPE'] == 'none' and w['zoneOpacity'] == 0,
        '기상 컷신 중 HUD 숨김 실패 class=%s hud=%s zone=%s' % (w['bodyClass'], w['hudOpacity'], w['zoneOpacity']))
    chk(w.get('promptOpacity') == 0, '기상 컷신 중 상호작용 프롬프트 노출 %s' % w.get('promptOpacity'))
    sk = pg.evaluate("""() => {
      const r = { skip: window.A1.skipWake('qa') };
      r.classNow = document.body.className; r.hudNow = +getComputedStyle(document.getElementById('hud-v3-root')).opacity;
      return r;
    }""")
    try:
        pg.wait_for_function("() => +getComputedStyle(document.getElementById('hud-v3-root')).opacity >= 0.99", timeout=12000, polling=100)
    except Exception:
        pass
    pg.wait_for_timeout(200)
    after = pg.evaluate("""() => { const A = window.A1, p = A.player; const st = A.debugState(); const hud = document.getElementById('hud-v3-root'), zone = document.getElementById('a1Zone');
      return { class: document.body.className, hud: +getComputedStyle(hud).opacity, hudPE: getComputedStyle(hud).pointerEvents, zone: +getComputedStyle(zone).opacity,
        pos: { x: +p.x.toFixed(3), z: +p.z.toFixed(3) }, wake: st.opening.wake, lay: A.checkLayout(), zoneName: st.zoneName, mode: st.mode }; }""")
    pg.wait_for_timeout(500)
    after2 = pg.evaluate("""() => { const p = window.A1.player; return { x: +p.x.toFixed(3), z: +p.z.toFixed(3), hud: +getComputedStyle(document.getElementById('hud-v3-root')).opacity }; }""")
    col = pg.evaluate(COLLIDE_JS)
    probe['after'] = after; probe['after2'] = after2; probe['collide'] = col; probe['skip'] = sk
    chk(sk['skip'] is True and 'a1-wake-cine' not in (sk['classNow'] or '') and sk['hudNow'] < 0.05, '스킵 직후 클래스 해제/페이드 시작 %s' % sk)
    chk(abs(after['hud'] - 1) < 0.02 and after['hudPE'] != 'none' and 'a1-wake-cine' not in (after['class'] or ''), '착지 뒤 HUD 페이드 인 실패 %s' % after)
    chk(abs(after['pos']['x'] - 1.20) < 0.02 and abs(after['pos']['z'] - 0.00) < 0.02 and abs(after2['x'] - 1.20) < 0.02 and abs(after2['z'] - 0.00) < 0.02,
        '기상 착지(1.20,0.00) 불일치 %s → %s' % (after['pos'], after2))
    chk(after['lay']['overlaps'] == [] and after['lay']['outOfViewport'] == [], '착지 뒤 HUD 겹침/이탈 %s %s' % (after['lay']['overlaps'], after['lay']['outOfViewport']))
    chk(after['zone'] > 0.5 and after['zoneName'] == '외진 오두막', '착지 뒤 영역 배너 복귀 %s (%s)' % (after['zone'], after['zoneName']))
    # C) 충돌 — 침대 두 원 · 기상 착지 안전 · 확장 발치 영역 막힘
    chk(col['colliders'] == 13 and col['atWake']['hit'] is False and abs(col['atWake']['x'] - 1.20) < 0.01 and abs(col['atWake']['z'] - 0.00) < 0.01,
        '기상 착지가 충돌체에 걸림 %s' % col)
    chk(col['bedFootArea']['hit'] and col['bedHeadCorner']['hit'] and col['corridor']['hit'] is False, '침대 충돌 커버리지 %s' % {k: col[k] for k in ('bedFootArea', 'bedHeadCorner', 'corridor')})
    if errs: fails.append('[desktop] 오류 %s' % errs[:4])
    ctx.close(); br.close()
    return probe, fails


def run_mobile(pw, base):
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond: fails.append('[mobile] ' + msg)
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    boot_to_wake(pg, base, 844, 390)
    w = pg.evaluate(WAKE_JS)
    pg.screenshot(path=os.path.join(WORK, 'act1_cabin_bed_fix_mobile.png'), timeout=120000)
    chk(w['wake']['active'] and w['hudOpacity'] == 0 and w['zoneOpacity'] == 0 and w.get('promptOpacity') == 0 and 'a1-wake-cine' in (w['bodyClass'] or ''), '모바일 컷신 중 HUD 숨김 %s %s %s' % (w['hudOpacity'], w['zoneOpacity'], w['bodyClass']))
    head = (w['bones'] or {}).get('DEF-head')
    chk(bool(head) and -2.30 <= head[2] <= -1.84 and head[1] >= 0.72, '모바일 머리 뼈 %s' % (head,))
    pg.evaluate("() => window.A1.skipWake('qa')")
    try:
        pg.wait_for_function("() => +getComputedStyle(document.getElementById('hud-v3-root')).opacity >= 0.99", timeout=12000, polling=100)
    except Exception:
        pass
    pg.wait_for_timeout(200)
    after = pg.evaluate("""() => { const A = window.A1, p = A.player, st = A.debugState(); return { hud: +getComputedStyle(document.getElementById('hud-v3-root')).opacity, pos: { x: +p.x.toFixed(3), z: +p.z.toFixed(3) }, lay: A.checkLayout() }; }""")
    chk(abs(after['hud'] - 1) < 0.02 and abs(after['pos']['x'] - 1.20) < 0.02 and abs(after['pos']['z'] - 0.00) < 0.02 and after['lay']['overlaps'] == [] and after['lay']['outOfViewport'] == [],
        '모바일 착지 뒤 HUD/자리 %s' % after)
    probe = {'wake': w['wake'], 'hudOpacity': w['hudOpacity'], 'after': after, 'bones': w['bones']}
    if errs: fails.append('[mobile] 오류 %s' % errs[:4])
    ctx.close(); br.close()
    return probe, fails


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    probe = {'fails': []}
    with sync_playwright() as pw:
        d, f1 = run_desktop(pw, base)
        probe['desktop'] = d; probe['fails'] += f1
        m, f2 = run_mobile(pw, base)
        probe['mobile'] = m; probe['fails'] += f2
    srv.shutdown()
    with open(os.path.join(WORK, 'act1_cabin_bed_fix_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    print('shots:', os.path.join(DOWNLOADS, 'act1-cabin-bed-fix.png'), '|', os.path.join(WORK, 'act1_cabin_bed_fix_mobile.png'))
    b = probe['desktop'].get('bed', {})
    print('bed:', json.dumps({'length': b.get('length'), 'width': b.get('width'), 'lie': b.get('lie'), 'wake': b.get('wake'), 'wakeCam': b.get('wakeCam')}, ensure_ascii=False))
    print('bones:', json.dumps(probe['desktop'].get('bones'), ensure_ascii=False))
    if probe['fails']:
        print('❌ CABIN BED FIX QA FAIL %d건' % len(probe['fails']))
        for x in probe['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ CABIN BED FIX QA PASS — 침대 2.52×1.36m · 머리 베개 위 · 발 발치판 안 · 기상 컷신 HUD 숨김/페이드 인')


if __name__ == '__main__':
    main()
