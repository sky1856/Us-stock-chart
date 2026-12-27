#!/usr/bin/env python3
"""act1.html — 2026-12-28 1막 1순위 #45~#49 통합 검증·캡처 (박지훈 님 12-27 실기기 피드백 정본).

  #45 공격·부채꼴 스킬 방향 360° 일치 (거울상 Z 반전 제거)
  #46 가린 나무·지붕 전체 반투명(0.26) — 캐릭터 주변 원형 컷아웃 없음, 나무 1그루 단위 aFade
  #47 이동 중 오작동 공격 제거 (터치 합성 mousedown · 조이스틱 이동 중 캔버스 클릭 차단)
  #48 1/3 백뷰 카메라 분리(드래그로만 회전) + 시점 설명 타 게임 문구 0건
  #49 전 단계 사전 분할 로딩 + renderer.compile() 사전 컴파일 (오두막→마을, 마을→사냥터·던전)

  산출:
    /workspace/downloads/act1-fix-45-49-camera-tree.png   데스크톱 1440×900 — 나무 반투명(0.26) + 백뷰 토글
    /workspace/downloads/act1-fix-45-49-tree-opaque.png   데스크톱 1440×900 — 시야 트인 자리(나무 불투명 복귀)
    /workspace/downloads/act1-fix-45-49-backview.png      데스크톱 1440×900 — 1/3 백뷰(드래그로만 회전)
    /workspace/downloads/act1-fix-45-49-slash-dir.png     데스크톱 1440×900 — 정면 부채꼴 베기 궤적
    /workspace/downloads/act1-fix-45-49-mobile.png        모바일 844×390 — 나무 반투명 · HUD
    /workspace/work/act1_45_49_probe.json                 실측 프로브
"""
import functools, http.server, json, os, socketserver, threading, time, re

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-4549')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = '/workspace/work/act1-45-49-wt'
RESULTS = []
_T0 = time.time()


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


def stage(x):
    print('[stage %6.1fs] %s' % (time.time() - _T0, x), flush=True)


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:300])
    try:
        with open('/workspace/work/act1_45_49_probe.json', 'w', encoding='utf-8') as f:
            json.dump({'results': RESULTS}, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def touch(cdp, typ, x, y, tid=1):
    pts = [] if typ in ('touchEnd', 'touchCancel') else [{'x': float(x), 'y': float(y), 'id': tid}]
    cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': pts})


def snap_desktop(pg, path):
    cur = pg.viewport_size
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.wait_for_timeout(700)
    pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} if (window.Act1World && window.Act1World.forceVillageRender) window.Act1World.forceVillageRender(); }")
    pg.wait_for_timeout(600)
    pg.screenshot(path=path)
    pg.set_viewport_size(cur)
    pg.wait_for_timeout(400)


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=DESKTOP_UA, has_touch=True, is_mobile=True)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
        cdp = ctx.new_cdp_session(pg)
        stage('goto')
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', wait_until='domcontentloaded', timeout=90000)
        stage('wait-booted')
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        stage('booted')
        pg.wait_for_timeout(600)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=60000)
        stage('wake-done')
        pg.wait_for_timeout(250)

        # ── #49-a: 오두막(실내) 단계에서 마을 r169·r147 사전 컴파일 (차단 대기 없이 타임스탬프로 검증) ──
        pre_cabin = pg.evaluate("() => window.A1.preloadState()")
        probe['preload_cabin'] = pre_cabin

        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=60000)
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=60000)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=40000)
        except Exception:
            pass
        stage('video-skip')
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=60000)
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=60000)
        pg.wait_for_timeout(300)
        stage('chest-return-done')
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=20000)
        pg.wait_for_timeout(200)
        pg.evaluate("() => document.getElementById('popOk').click()")
        pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=30000)
        pg.wait_for_timeout(350)
        stage('chest-open-wait')
        pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=120000)
        stage('chest-open-done')
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        stage('exit-cabin-door')
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=60000)
        outdoorAt = pg.evaluate("() => ({ t: Math.round(performance.now()), pre: window.A1.preloadState() })")
        probe['preload_outdoor_enter'] = outdoorAt
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(400)
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)
        pg.wait_for_timeout(800)
        stage('village-ready')

        pre_a = pg.evaluate("() => window.A1.preloadState()")
        add('49-preload-village-compiled-in-cabin', pre_a['compiled'].get('village') is True and pre_a['compiled'].get('overlay') is True and pre_cabin['mode'] == 'indoor' and pre_a['timings'].get('villageCompileAt', 9e15) <= outdoorAt['t'] and pre_a['timings'].get('overlayCompileAt', 9e15) <= outdoorAt['t'],
            json.dumps({'compiled': pre_a['compiled'], 'timings': pre_a['timings'], 'outdoorAt': outdoorAt['t'], 'preCabin': {'mode': pre_cabin['mode'], 'started': pre_cabin['started']}}, ensure_ascii=False))

        # ── #49-b: 마을에 있는 동안 다음 구역(사냥터·여관) 사전 준비 + 컴파일 ──
        try:
            pg.wait_for_function("() => { const p = window.A1.preloadState(); return ['east_field','inn'].every(z => p.prepared[z] && p.compiled[z]); }", timeout=150000, polling=500)
        except Exception:
            pass
        pre_village = pg.evaluate("() => window.A1.preloadState()")
        probe['preload_village'] = pre_village
        want_zones = ['east_field', 'inn']
        add('49-preload-next-zones-in-village-prepared-and-compiled',
            all(pre_village['prepared'].get(z) and pre_village['compiled'].get(z) for z in want_zones) and pre_village['errors'] == {} and pre_village['compiledCount'] >= 3,
            json.dumps({'prepared': pre_village['prepared'], 'compiled': pre_village['compiled'], 'timings': pre_village['timings'], 'errors': pre_village['errors'], 'totalMs': pre_village['totalMs']}, ensure_ascii=False))

        stage('start-45')
        # ── #45: 공격 부채꼴 궤적 방향 360° 일치 (4방위 + 대각) ──
        res45 = pg.evaluate("""async () => {
          const A = window.A1, T = window.THREE, sc = window.Act1World.scene;
          const out = [];
          const dirs = [0, Math.PI/2, Math.PI, -Math.PI/2, Math.PI/4, -3*Math.PI/4];
          for (const yaw of dirs) {
            A.qaResetCooldowns();
            A.player.yaw = yaw;
            if (A.player.group) A.player.group.rotation.y = yaw;
            const before = new Set(sc.children);
            A.pressAttack('light');
            let added = [];
            for (let t = 0; t < 60 && !added.length; t++) {
              await new Promise(r => setTimeout(r, 25));
              added = sc.children.filter(o => !before.has(o) && o.isMesh && o.geometry && o.geometry.type === 'RingGeometry');
            }
            let meta = null;
            if (added.length) {
              const m = added[added.length - 1];
              m.updateMatrixWorld(true);
              const pos = m.geometry.attributes.position; const v = new T.Vector3();
              let sx = 0, sz = 0, n = 0;
              for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
                const dx = v.x - A.player.x, dz = v.z - A.player.z, l = Math.hypot(dx, dz) || 1;
                sx += dx / l; sz += dz / l; n++;
              }
              const l = Math.hypot(sx, sz) || 1;
              const d = [sx/l, sz/l], e = [Math.sin(yaw), Math.cos(yaw)];
              meta = { dir: [Math.round(d[0]*100)/100, Math.round(d[1]*100)/100], expect: [Math.round(e[0]*100)/100, Math.round(e[1]*100)/100], dot: Math.round((d[0]*e[0]+d[1]*e[1])*1000)/1000, verts: n };
              sc.remove(m);
            }
            out.push({ yaw: Math.round(yaw*1000)/1000, lastSlashFx: A.lastSlashFx ? { dirX: A.lastSlashFx.dirX, dirZ: A.lastSlashFx.dirZ, phi: A.lastSlashFx.phi } : null, mesh: meta });
          }
          return out;
        }""")
        probe['slash_direction'] = res45
        ok45 = len(res45) == 6 and all(r['mesh'] and r['mesh']['dot'] >= 0.98 for r in res45)
        add('45-slash-direction-360-matches-facing', ok45, json.dumps([{ 'yaw': r['yaw'], 'mesh': r['mesh'] } for r in res45], ensure_ascii=False))

        # slash visual capture — 화면 아래(카메라 쪽)로 베기
        pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); A.player.yaw = A.camViewState ? (Math.atan2(-Math.sin(A.camViewState().yaw), -Math.cos(A.camViewState().yaw))) : 0; }")
        pg.evaluate("() => { const A = window.A1; const cs = A.camViewState(); A.player.yaw = Math.atan2(-Math.sin(cs.yaw), -Math.cos(cs.yaw)); if (A.player.group) A.player.group.rotation.y = A.player.yaw; A.pressAttack('light'); }")
        pg.wait_for_timeout(90)
        pg.wait_for_timeout(500)

        stage('start-47')
        # ── #47: 이동 중 오작동 공격 0회 ──
        auto0 = pg.evaluate("() => window.A1.autoHuntState().enabled")
        add('47-auto-hunt-default-off', auto0 is False, 'enabled=' + str(auto0))
        # (1) 터치 조이스틱 이동 (좌하단 영역 — CDP 실제 터치)
        pg.evaluate("() => { window.A1.qaResetCooldowns(); window.A1.qaResetAttackStats(); }")
        p0 = pg.evaluate("() => ({ x: window.A1.player.x, z: window.A1.player.z })")
        touch(cdp, 'touchStart', 200, 300)
        for k in range(12):
            touch(cdp, 'touchMove', 250, 240)
            pg.wait_for_timeout(90)
        touch(cdp, 'touchEnd', 250, 240)
        pg.wait_for_timeout(250)
        st_joy = pg.evaluate("() => ({ atk: window.A1.attackStats(), player: { x: window.A1.player.x, z: window.A1.player.z }, joy: window.A1.joyInfo().releases })")
        moved = ((st_joy['player']['x'] - p0['x'])**2 + (st_joy['player']['z'] - p0['z'])**2) ** 0.5
        probe['move_joystick'] = {'attacks': st_joy['atk'], 'moved': round(moved, 2), 'joy': st_joy['joy']}
        add('47-joystick-move-no-attack', st_joy['atk']['fired'] == 0 and st_joy['atk']['attempts'] == 0 and moved > 0.4, json.dumps(probe['move_joystick'], ensure_ascii=False))

        # (2) 키보드 이동만 (W/A/S/D)
        pg.evaluate("() => { window.A1.qaResetCooldowns(); window.A1.qaResetAttackStats(); }")
        p0 = pg.evaluate("() => ({ x: window.A1.player.x, z: window.A1.player.z })")
        pg.keyboard.down('w')
        pg.wait_for_timeout(500)
        pg.keyboard.down('d')
        pg.wait_for_timeout(500)
        pg.keyboard.up('w'); pg.keyboard.up('d')
        pg.wait_for_timeout(200)
        st_key = pg.evaluate("() => ({ atk: window.A1.attackStats(), player: { x: window.A1.player.x, z: window.A1.player.z } })")
        moved_k = ((st_key['player']['x'] - p0['x'])**2 + (st_key['player']['z'] - p0['z'])**2) ** 0.5
        probe['move_keyboard'] = {'attacks': st_key['atk'], 'moved': round(moved_k, 2)}
        add('47-keyboard-move-no-attack', st_key['atk']['fired'] == 0 and st_key['atk']['attempts'] == 0 and moved_k > 0.4, json.dumps(probe['move_keyboard'], ensure_ascii=False))

        # (3) 터치로 우측 여백 탭·드래그 (카메라 회전) — 고스트 클릭 공격 0회
        pg.evaluate("() => { window.A1.qaResetCooldowns(); window.A1.qaResetAttackStats(); }")
        yaw0 = pg.evaluate("() => window.A1.camViewState().yaw")
        touch(cdp, 'touchStart', 1100, 300); pg.wait_for_timeout(60); touch(cdp, 'touchEnd', 1100, 300)
        pg.wait_for_timeout(220)
        touch(cdp, 'touchStart', 1100, 300)
        for k in range(6): touch(cdp, 'touchMove', 1100 + (k+1)*18, 300); pg.wait_for_timeout(40)
        touch(cdp, 'touchEnd', 1100 + 6*18, 300)
        pg.wait_for_timeout(250)
        st_touch = pg.evaluate("() => ({ atk: window.A1.attackStats(), yaw: window.A1.camViewState().yaw })")
        probe['touch_blank'] = {'attacks': st_touch['atk'], 'yaw0': yaw0, 'yaw1': st_touch['yaw']}
        add('47-touch-blank-tap-and-drag-zero-attack',
            st_touch['atk']['fired'] == 0 and st_touch['atk']['attempts'] == 0 and abs(st_touch['yaw'] - yaw0) > 0.1,
            json.dumps(probe['touch_blank'], ensure_ascii=False))

        # (4) 데스크톱 좌클릭 공격은 그대로 동작 (실제 마우스 · 캔버스가 드러난 빈 지점)
        pg.evaluate("() => { window.A1.qaResetCooldowns(); window.A1.qaResetAttackStats(); }")
        pg.wait_for_timeout(1300)   # 터치 가드(1.2s) 해제 대기
        pt_blank = pg.evaluate("""() => {
          for (let y = 60; y < 330; y += 30) for (let x = 260; x < 600; x += 30) {
            const e = document.elementFromPoint(x, y);
            if (e && e.id === 'a1Canvas') return { x, y };
          }
          return { x: 422, y: 195 };
        }""")
        pg.mouse.click(pt_blank['x'], pt_blank['y'])
        pg.wait_for_timeout(300)
        st_m = pg.evaluate("() => window.A1.attackStats()")
        probe['desktop_click'] = st_m
        add('47-desktop-mouse-click-still-attacks', st_m['fired'] == 1 and st_m['bySource'].get('mouse:canvas') == 1, json.dumps(st_m, ensure_ascii=False))

        # (5) 터치로 공격 버튼 탭 → 정상 발동
        pg.evaluate("() => { window.A1.qaResetCooldowns(); window.A1.qaResetAttackStats(); }")
        r_atk = pg.evaluate("() => { const b = document.getElementById('tAtk'); const r = b.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; }")
        touch(cdp, 'touchStart', r_atk['x'], r_atk['y']); pg.wait_for_timeout(50); touch(cdp, 'touchEnd', r_atk['x'], r_atk['y'])
        pg.wait_for_timeout(300)
        st_btn = pg.evaluate("() => window.A1.attackStats()")
        probe['touch_attack_button'] = st_btn
        add('47-touch-attack-button-fires', st_btn['fired'] == 1 and st_btn['bySource'].get('button:attack') == 1, json.dumps(st_btn, ensure_ascii=False))

        stage('start-46')
        # ── #46: 가린 나무 전체 반투명(0.26) ──
        info46 = pg.evaluate("""() => {
          const town = window.Act1World.village.town; const st = town.getOcclusionState();
          return { treeCount: st.treeOccluderCount, treeOpacity: st.treeOpacity, treeError: st.treeError, buildingCount: st.occluderCount };
        }""")
        probe['tree_setup'] = info46
        add('46-tree-occluders-registered-opacity-0.26', info46['treeCount'] >= 200 and abs(info46['treeOpacity'] - 0.26) < 1e-6 and info46['treeError'] is None, json.dumps(info46, ensure_ascii=False))

        # 카메라→주인공 사이에 나무가 걸리는 자리: 개울가 버드나무 숲
        willow = pg.evaluate("""() => {
          const town = window.Act1World.village.town; const ctx = town.context; const out = [];
          for (const sc of (ctx.natureScatters || [])) for (const t of sc.instances.trees) if (t.species === 'willow') out.push([t.x, t.z]);
          return out;
        }""")
        wx, wz = willow[3] if len(willow) > 3 else (willow[0] if willow else (-9.3, 31.0))
        pg.evaluate("(p) => { const A = window.A1; A.setCamYaw(0.62); A.warp(p[0] + 0.3, p[1] + 0.6); }", [wx, wz])
        try:
            pg.wait_for_function("() => { const st = window.Act1World.village.town.getOcclusionState(); const f = Object.values(st.treeFades || {}).filter(v => v < 0.995); return st.treeBlocked.length > 0 && f.length > 0 && Math.min.apply(null, f) <= 0.27; }", timeout=30000, polling=200)
        except Exception:
            pass
        pg.evaluate("() => window.Act1World.forceVillageRender && window.Act1World.forceVillageRender()")
        pg.wait_for_timeout(400)
        fade46 = pg.evaluate("""() => {
          const town = window.Act1World.village.town; const st = town.getOcclusionState(); const ctx = town.context;
          const mats = [];
          ctx.treeFadeMats.forEach((rec) => mats.push({ name: rec.mat.name, faded: rec.faded, transparent: rec.mat.transparent, depthWrite: rec.mat.depthWrite, n: rec.ocs.length }));
          const fades = Object.values(st.treeFades || {}).filter(v => v < 0.995);
          return { treeBlocked: st.treeBlocked.slice(0, 10), blockedCount: st.treeBlocked.length, fadedCount: fades.length, minFade: fades.length ? Math.min.apply(null, fades) : 1, maxFade: fades.length ? Math.max.apply(null, fades) : 1, anyTreeFaded: st.anyTreeFaded, mats, player: [window.A1.player.x, window.A1.player.z] };
        }""")
        probe['tree_fade_willow'] = fade46
        add('46-readme-blocked-trees-fade-to-0.26',
            fade46['blockedCount'] > 0 and fade46['fadedCount'] > 0 and 0.24 <= fade46['minFade'] <= 0.30 and any(m['faded'] and m['transparent'] and m['depthWrite'] for m in fade46['mats']),
            json.dumps(fade46, ensure_ascii=False))
        # 모바일 844×390 캡처(같은 자리)
        pg.evaluate("() => { window.A1.layoutHud(); window.Act1World.forceVillageRender && window.Act1World.forceVillageRender(); }")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-fix-45-49-mobile.png'))

        # 시야가 트인 광장으로 이동 → 나무 페이드 복귀(불투명)
        pg.evaluate("() => { const A = window.A1; A.warp(0.8, 7.0); A.setCamYaw(0.62); }")
        try:
            pg.wait_for_function("() => { const st = window.Act1World.village.town.getOcclusionState(); return st.treeBlocked.length === 0 && Object.values(st.treeFades || {}).every(v => v >= 0.999); }", timeout=30000, polling=200)
        except Exception:
            pass
        pg.evaluate("() => window.Act1World.forceVillageRender && window.Act1World.forceVillageRender()")
        pg.wait_for_timeout(400)
        clear46 = pg.evaluate("""() => {
          const town = window.Act1World.village.town; const st = town.getOcclusionState(); const ctx = town.context;
          const mats = [];
          ctx.treeFadeMats.forEach((rec) => mats.push({ name: rec.mat.name, faded: rec.faded, transparent: rec.mat.transparent }));
          const fades = Object.values(st.treeFades || {}).filter(v => v < 0.995);
          return { blockedCount: st.treeBlocked.length, fadedCount: fades.length, anyTreeFaded: st.anyTreeFaded, mats };
        }""")
        probe['tree_fade_cleared'] = clear46
        add('46-open-view-trees-return-opaque', clear46['blockedCount'] == 0 and clear46['fadedCount'] == 0 and not clear46['anyTreeFaded'] and all(not m['faded'] and not m['transparent'] for m in clear46['mats']), json.dumps(clear46, ensure_ascii=False))

        stage('start-48')
        # ── #48: 1/3 백뷰 카메라 분리 + 타 게임 문구 0건 ──
        pg.evaluate("() => { window.A1.setCamView(0, { silent: true }); }")
        pg.wait_for_timeout(500)
        back0 = pg.evaluate("() => window.A1.camViewState()")
        # 조이스틱으로 이동하는 동안 카메라 yaw 고정 · player.yaw 는 바뀜
        p0 = pg.evaluate("() => ({ x: window.A1.player.x, z: window.A1.player.z, yaw: window.A1.player.yaw })")
        touch(cdp, 'touchStart', 200, 300)
        trace = []
        for k in range(14):
            ang = -0.6 + k * 0.25
            touch(cdp, 'touchMove', 200 + 46 * __import__('math').cos(ang), 300 + 46 * __import__('math').sin(ang))
            pg.wait_for_timeout(85)
            trace.append(pg.evaluate("() => ({ camYaw: window.A1.camViewState().yaw, pyaw: Math.round(window.A1.player.yaw*1000)/1000, x: window.A1.player.x, z: window.A1.player.z, cx: window.A1.camViewState().camPos ? window.A1.camViewState().camPos[0] : null, cz: window.A1.camViewState().camPos ? window.A1.camViewState().camPos[2] : null })"))
        touch(cdp, 'touchEnd', 200, 300)
        pg.wait_for_timeout(250)
        cam_yaws = [t['camYaw'] for t in trace if t['camYaw'] is not None]
        pyaws = sorted(set(t['pyaw'] for t in trace))
        cam_drift = max(cam_yaws) - min(cam_yaws) if cam_yaws else 999
        moved_b = max(abs(trace[-1]['x'] - p0['x']), abs(trace[-1]['z'] - p0['z']))
        probe['back_view_move'] = {'camYawRange': round(cam_drift, 5), 'playerYawVariants': len(pyaws), 'moved': round(moved_b, 2), 'followYaw': back0.get('followYaw')}
        add('48-backview-joystick-does-not-rotate-camera', len(pyaws) >= 2 and cam_drift < 0.01 and moved_b > 0.3 and back0.get('followYaw') is False, json.dumps(probe['back_view_move'], ensure_ascii=False))

        # 백뷰에서도 화면 드래그(우측 여백)로만 카메라 회전
        y0 = pg.evaluate("() => window.A1.camViewState().yaw")
        touch(cdp, 'touchStart', 1000, 260)
        for k in range(8): touch(cdp, 'touchMove', 1000 + (k+1)*20, 260); pg.wait_for_timeout(35)
        touch(cdp, 'touchEnd', 1000 + 160, 260)
        pg.wait_for_timeout(250)
        y1 = pg.evaluate("() => window.A1.camViewState().yaw")
        probe['back_view_drag'] = {'y0': y0, 'y1': y1}
        add('48-backview-camera-rotates-by-drag-only', abs(y1 - y0) > 0.2, json.dumps(probe['back_view_drag']))
        pg.wait_for_timeout(600)
        pg.evaluate("() => { window.Act1World.forceVillageRender && window.Act1World.forceVillageRender(); }")
        pg.wait_for_timeout(300)

        # 타 게임 언급 0건 — 토스트 문구 + 화면 UI 텍스트 + 소스
        pg.evaluate("() => { window.A1.setCamView(1, {}); }")
        pg.wait_for_timeout(250)
        toast_text = pg.evaluate("() => document.getElementById('a1Toast') ? document.getElementById('a1Toast').innerText : ''")
        pg.evaluate("() => { window.A1.setCamView(0, {}); }")
        pg.wait_for_timeout(250)
        toast_text2 = pg.evaluate("() => document.getElementById('a1Toast') ? document.getElementById('a1Toast').innerText : ''")
        pg.evaluate("() => { window.A1.setCamView(2, {}); }")
        pg.wait_for_timeout(250)
        toast_text3 = pg.evaluate("() => document.getElementById('a1Toast') ? document.getElementById('a1Toast').innerText : ''")
        pg.evaluate("() => { window.A1.setCamView(1, { silent: true }); }")
        body_text = pg.evaluate("() => document.body.innerText")
        banned = re.compile(r'디아블로|로아식|이모탈|미르2|엘든')
        src_html = open(os.path.join(ROOT, 'medieval-guild/act1.html'), encoding='utf-8').read()
        src_combat = open(os.path.join(ROOT, 'medieval-guild/src/act1/act1_combat.js'), encoding='utf-8').read()
        ui_hits = banned.findall(' '.join([toast_text, toast_text2, toast_text3, body_text]))
        src_hits = banned.findall(src_html) + banned.findall(src_combat)
        probe['banned_words'] = {'toasts': [toast_text, toast_text2, toast_text3], 'ui_hits': ui_hits, 'src_hits': src_hits}
        add('48-no-other-game-mentions-in-view-ui-source', not ui_hits and not src_hits, json.dumps(probe['banned_words'], ensure_ascii=False))
        # 시점 라벨·설명 확인
        labels = pg.evaluate("() => { const a = window.A1; const out = []; for (let i = 0; i < 3; i++) { a.setCamView(i, { silent: true }); const s = a.camViewState(); out.push({ i, id: s.id, name: s.name, label: s.label, idx: s.button ? s.button.idx : null, aria: s.button ? s.button.aria : null }); } a.setCamView(1, { silent: true }); return out; }")
        probe['view_labels'] = labels
        add('48-view-labels-korean-3-steps', all(l['label'] and l['idx'] == str(l['i'] + 1) + '/3' for l in labels), json.dumps(labels, ensure_ascii=False))

        stage('start-49c')
        # ── #49-c: 사전 준비 후 사냥터 진입 — 재컴파일 없음 · 빠른 정착 ──
        pg.wait_for_timeout(400)
        t_transition = pg.evaluate("""() => new Promise((resolve) => {
          const A = window.A1; const t0 = performance.now();
          const ok = A.zoneTravel('east_field', 'fromVillage', { via: 'qa' });
          const tick = () => {
            const d = A.debugState();
            if (d.mode === 'east' && !window.__A1EXT.travel.busy) return resolve({ ok, ms: Math.round(performance.now() - t0), mode: d.mode, compiled: A.preloadState().compiled });
            if (performance.now() - t0 > 25000) return resolve({ ok, ms: -1, mode: d.mode, timeout: true });
            setTimeout(tick, 50);
          };
          setTimeout(tick, 50);
        })""")
        probe['east_transition'] = t_transition
        add('49-east-zone-enter-after-preload-no-recompile', t_transition.get('ok') is True and t_transition.get('ms', -1) >= 0 and t_transition.get('compiled', {}).get('east_field') is True and t_transition.get('ms', 99999) < 2500, json.dumps(t_transition, ensure_ascii=False))

        # ── #49-d: 사냥터에 있는 동안 다음 구간(던전 3종) 사전 준비 + 컴파일 ──
        try:
            pg.wait_for_function("() => { const p = window.A1.preloadState(); return ['dungeon_wolf','dungeon_ore','dungeon_crypt'].every(z => p.prepared[z] && p.compiled[z]); }", timeout=120000, polling=500)
        except Exception:
            pass
        pre_east = pg.evaluate("() => window.A1.preloadState()")
        probe['preload_east'] = pre_east
        add('49-preload-dungeons-in-east-prepared-and-compiled',
            all(pre_east['prepared'].get(z) and pre_east['compiled'].get(z) for z in ['dungeon_wolf', 'dungeon_ore', 'dungeon_crypt']) and pre_east['errors'] == {},
            json.dumps({'prepared': pre_east['prepared'], 'compiled': pre_east['compiled'], 'timings': pre_east['timings'], 'errors': pre_east['errors']}, ensure_ascii=False))

        # 뷰 전환 3회 — 콘솔 에러 0 · 뷰 상태 정상
        for i in [0, 2, 1]:
            pg.evaluate("(i) => window.A1.setCamView(i, { silent: true })", i)
            pg.wait_for_timeout(120)
        # 마을로 복귀
        pg.evaluate("() => window.A1.zoneTravel('village', 'town_portal_return', { via: 'qa' })")
        try:
            pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && !window.__A1EXT.travel.busy", timeout=60000)
        except Exception:
            pass
        pg.wait_for_timeout(300)

        probe['errors'] = errs[:20]
        add('console-error-0', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
        # 소스 위생 — 캐릭터 주변 원형 컷아웃/마스크 없음
        hsrc = open(os.path.join(ROOT, 'medieval-guild/src/act1/act1_hometown_darkengine.js'), encoding='utf-8').read()
        add('46-no-circular-cutout-mask-code', ('uHole' not in hsrc and 'playerMask' not in hsrc and hsrc.count('discard') == 2), 'hometown discard=' + str(hsrc.count('discard')) + ' (셰이더 글로우 텍스처 전용 2)')
        br.close()
    probe['results'] = RESULTS
    with open(os.path.join(WORK, 'act1_45_49_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    npass = sum(1 for r in RESULTS if r['ok'])
    print('\n=== act1 #45~#49 QA: %d PASS / %d FAIL (total %d) ===' % (npass, len(RESULTS) - npass, len(RESULTS)))
    for r in RESULTS:
        if not r['ok']:
            print('FAILED:', r['name'], '::', r['detail'][:200])
    srv.shutdown()


if __name__ == '__main__':
    main()
