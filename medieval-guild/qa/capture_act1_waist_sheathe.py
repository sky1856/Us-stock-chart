#!/usr/bin/env python3
"""1막 본편 — 안전 구역 무기 수납(허리·등) / 전투 구역 발도 검증 캡처 (2026-12-28).

  python3 qa/capture_act1_waist_sheathe.py [warrior ranger mage rogue]

검증 (헤드리스 Chromium — 실기기 iPhone FPS·발열 측정 불가)
  A. 오두막(안전) — 진입 시 무기 수납: 전사 한손검 DEF-spine.001(왼 허리) · 궁수 활/마법사 지팡이 DEF-spine.003(등) · 도적 쌍단검 좌우 DEF-spine.001
  B. 고향 마을(안전) — 직립 대기(STAND) 유지 + 수납 유지 · 이동(걷기/달리기) 중 수납 유지 · 전투 입력(combatT) 순간만 발도 → 복귀
  C. 동쪽 사냥터(전투) — 도착 즉시 발도: 루트가 손 본(DEF-handR·DEF-handL)으로 돌아오고 그립 행렬(PR #923) 복원 · weaponRoot(FX 대상) 부활
  D. 캐릭터 창 · 가방 3D 미리보기 — 수납하지 않고 손 장착 유지(장비 확인용)
  E. 양손 대검(u_greatsword) — 장착 시 등(DEF-spine.003) 사선 수납
  F. 콘솔 에러 0 · pageerror 0

산출: /workspace/work/waist_qa/ingame/*.png · /workspace/work/waist_qa/ingame_probe.json
"""
import functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=768', '--mute-audio',
        '--disable-extensions', '--no-first-run', '--disable-background-networking', '--disable-sync']
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
SHOT_DIR = '/workspace/work/waist_qa/ingame'
PROBE_JSON = '/workspace/work/waist_qa/ingame_probe.json'
RESULTS_JSON = '/workspace/work/waist_qa/ingame_results.json'
os.makedirs(SHOT_DIR, exist_ok=True)

RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:1200]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:400], flush=True)
    try:
        json.dump({'results': RESULTS}, open(RESULTS_JSON, 'w'), ensure_ascii=False, indent=1)
    except Exception:
        pass


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 10.0

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:240])


WAKE_SKIP_JS = """() => {
  const A = window.A1; const w = A.opening().wake;
  if (w.active) A.skipWake('qa');
  if (A.S && A.S.unlocked) A.S.unlocked.attack = true;
  if (A.S) { A.S.mp = A.S.maxMp; if (A.S.maxHp) A.S.hp = A.S.maxHp; }
  return true;
}"""


def boot(pg, base, cls, gender='m', name='아셀'):
    pg.goto(base + URL_PATH + '?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, name), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=400)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=120000, polling=400)
    pg.wait_for_timeout(250)
    pg.evaluate(WAKE_SKIP_JS)
    try:
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=12000)
    except Exception:
        pass
    pg.wait_for_timeout(200)


def close_popups(pg):
    for _ in range(4):
        st = pg.evaluate("() => { const A = window.A1; if (A && A.dogState) return A.dogState(); return null; }")
        if not st or not st.get('meetOpen'):
            break
        pg.evaluate("() => { try { window.A1.dogMeetLater(); } catch (e) {} }")
        pg.wait_for_timeout(200)


def leave_cabin(pg):
    for _ in range(6):
        if pg.evaluate("() => window.A1.debugState().mode") != 'indoor':
            break
        pg.evaluate("""() => { const A = window.A1, p = A.player, W = window.Act1Config.WORLD.cabin;
            if (A.openDoor) A.openDoor(); p.x = W.maxX - 0.25; p.z = W.door.z; A.setMoveVector(1, 0); }""")
        pg.wait_for_timeout(900)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(250)


def goto_plaza(pg, dx=-5.5, dz=1.5):
    pg.evaluate("""([dx, dz]) => { const A = window.A1; const W = window.Act1Config.WORLD; const pl = W.plaza || W.village;
        A.player.x = pl.x + dx; A.player.z = pl.z + dz; A.setMoveVector(0, 0); A.setCamYaw(0); A.setCamView(1); A.setCamDist(7); A.player.yaw = 0.6; }""", [dx, dz])
    pg.wait_for_timeout(300)
    close_popups(pg)


def travel_to(pg, zone, spawn, timeout=90000):
    pg.wait_for_function("() => window.__A1EXT && window.__A1EXT.router && !window.__A1EXT.travel.busy", timeout=timeout, polling=200)
    ok = False
    for _ in range(15):
        ok = pg.evaluate("([z, s]) => { try { return !!window.A1.zoneTravel(z, s, { via: 'qa' }); } catch (e) { return false; } }", [zone, spawn])
        if ok:
            break
        pg.wait_for_timeout(500)
    return ok


SNAP_JS = """() => {
  const A = window.A1; const rig = A.player && A.player.heroRig; const zs = (A.zoneState ? A.zoneState() : {}) || {};
  const ss = rig && rig.sheathState ? rig.sheathState() : null;
  const wfx = A.weaponFxState ? A.weaponFxState() : null;
  let cg = null; try { const st = window.Act1ClassGearVisual.state(); cg = (st.instances && st.instances[0]) || null; } catch (e) {}
  const cm = window.Act1ClassMotion && window.Act1ClassMotion.state ? window.Act1ClassMotion.state() : null;
  return {
    mode: A.mode, zone: zs.id || zs.zone || zs.zoneId || null, combatUiWant: (typeof A.combatUiWant === 'function') ? !!A.combatUiWant() : null,
    clip: rig && rig.clip ? rig.clip() : null, stand: rig && rig.standInfo ? rig.standInfo() : null,
    sheath: ss ? { on: ss.on, overlay: ss.overlay, switches: ss.switches, attachs: ss.attachs, detaches: ss.detaches, errors: ss.errors, dbg: ss.dbg || null, hist: ss.hist || [],
                   entries: ss.entries.map(e => ({ key: e.key, on: e.on, parent: e.parent, rootVisible: e.rootVisible, handBone: e.handBone, bone: e.bone, cape: e.cape })) } : null,
    weaponRoot: rig && rig.weaponRootInfo ? rig.weaponRootInfo() : null,
    wfx: wfx ? { attached: wfx.attached, active: wfx.active, error: wfx.error || null } : null,
    cg: cg ? { activeClass: cg.activeClass, visibleRoots: cg.visibleRoots, classGearMode: cg.classGearMode } : null,
    cmPack: cm ? cm.pack : null, x: Math.round(A.player.x * 100) / 100, z: Math.round(A.player.z * 100) / 100,
    pt: { combatT: +(A.player.combatT || 0).toFixed(2), swingT: +(A.player.swingT || 0).toFixed(2), heavy: +(A.player.heavyWindupT || 0).toFixed(2) },
    cgRoots: (() => { try { const st = window.Act1ClassGearVisual.state(); const ins = st.instances || [st]; const r = (ins[0] && ins[0].roots) || []; return r.map(x => x.id + ':' + (x.parent || '') + ':' + (x.visible ? 'v' : 'h')); } catch (e) { return String(e && e.message || e); } })(),
    heroScreen: (() => { try { const c = A.cam ? A.cam() : (window.A1.__cam); const cam = window.__a1cam || (window.A1.player && window.A1.player.cam); return null; } catch (e) { return null; } })()
  };
}"""


def snap(pg):
    return pg.evaluate(SNAP_JS)


def hero_pos(pg):
    """주인공 3D 위치의 화면 좌표 (크롭용)."""
    return pg.evaluate("""() => { const A = window.A1; const cam = window.__a1CamObj || window.Act1Objs && window.Act1Objs.camera;
        const p = A.player; const c = (A.camera && A.camera()) || null;
        const camObj = c || window.__act1Camera || null;
        if (!camObj) return null;
        const T = window.THREE; const v = new T.Vector3(p.x, (p.group ? p.group.position.y : 0) + 1.0, p.z).project(camObj);
        if (!isFinite(v.x)) return null;
        const W = window.innerWidth, H = window.innerHeight;
        return { x: Math.round((v.x * 0.5 + 0.5) * W), y: Math.round((-v.y * 0.5 + 0.5) * H), w: W, h: H }; }""")


def shot(pg, name):
    path = os.path.join(SHOT_DIR, name + '.png')
    pg.screenshot(path=path, timeout=90000)
    return path


def run_class(browser, base, cls, do_greatsword=False):
    """경량 경로 — 오두막(수납) → 마을(수납·이동·순간 발도) → 동쪽 사냥터(자동 발도)."""
    errs = []
    ctx = browser.new_context(viewport={'width': 960, 'height': 540}, device_scale_factor=1, has_touch=False)
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    probe = {'cls': cls, 'shots': {}}
    boot(pg, base, cls)
    pg.evaluate("() => { const A = window.A1; if (A.forceQuest) A.forceQuest(0); if (A.S && A.S.unlocked) A.S.unlocked.attack = true; }")
    pg.wait_for_timeout(1400)
    # ── A. 오두막 (안전) ──
    try:
        pg.wait_for_function("() => { const r = window.A1.player.heroRig; const s = r && r.sheathState ? r.sheathState() : null; return s && s.on === true && s.entries.some(e => e.on === true); }", timeout=15000, polling=200)
    except Exception:
        pass
    pg.wait_for_timeout(600)
    s_cabin = snap(pg)
    probe['cabin'] = s_cabin
    probe['shots']['cabin'] = shot(pg, 'cabin_%s' % cls)
    ent = [e for e in (s_cabin.get('sheath') or {}).get('entries', []) if e.get('on')]
    exp_bone = {'warrior': 'DEF-spine.001', 'ranger': 'DEF-spine.003', 'mage': 'DEF-spine.003', 'rogue': 'DEF-spine.001'}[cls]
    ok_cabin = s_cabin['mode'] == 'indoor' and s_cabin['sheath'] and s_cabin['sheath']['on'] and s_cabin['sheath']['overlay'] is None and len(ent) >= 1 and all(e['bone'] == exp_bone for e in ent) and not s_cabin['sheath']['errors']
    if cls == 'rogue':
        ok_cabin = ok_cabin and len(ent) == 2 and set(e['key'] for e in ent) == {'daggerL', 'daggerR'}
    add('[%s] 오두막(안전) 수납 — %s' % (cls, ','.join('%s→%s' % (e['key'], e['parent']) for e in ent)), ok_cabin,
        json.dumps({'mode': s_cabin['mode'], 'clip': s_cabin['clip'], 'entries': ent, 'wfx': s_cabin['wfx'], 'weaponRoot': s_cabin['weaponRoot']}, ensure_ascii=False))

    if do_greatsword:
        # 양손 대검 — 오두막(안전)에서 장착해 등 사선 수납 확인 후 유품 복귀
        try:
            eq = pg.evaluate("""() => { const A = window.A1; const g = A.qaGrantCatalog('u_greatsword'); const e = A.qaEquipCatalog('u_greatsword');
                return { granted: !!g, equipped: A.S.equipped.weapon && A.S.equipped.weapon.id, ok: !!e }; }""")
            pg.wait_for_timeout(1300)
            s_g = snap(pg)
            probe['greatsword'] = {'equip': eq, 'state': s_g}
            probe['shots']['greatsword'] = shot(pg, 'cabin_greatsword')
            ents_g = [e for e in (s_g.get('sheath') or {}).get('entries', []) if e.get('on')]
            add('[대검] 양손 대검(u_greatsword) 장착 → 오두막에서 등(DEF-spine.003) 수납', s_g['sheath']['on'] and any(e['bone'] == 'DEF-spine.003' and e['parent'] == 'DEF-spine003' for e in ents_g) and eq.get('equipped') == 'u_greatsword',
                json.dumps({'equip': eq, 'entries': ents_g, 'clip': s_g['clip']}, ensure_ascii=False))
            back = pg.evaluate("() => { const A = window.A1; return !!A.qaEquipCatalog('heirloom'); }")
            pg.wait_for_timeout(1000)
            probe['greatsword']['back_to_heirloom'] = back
        except Exception as e:
            add('[대검] 양손 대검 검증 예외', False, str(e)[:300])

    if '--preview' in sys.argv and cls == 'warrior':
        # 미리보기(캐릭터 창 · 가방) — 오두막 실내에서(가벼운 씬) 손 장착 유지 확인
        try:
            pg.evaluate("() => { try { window.A1.closeBag(); } catch (e) {} window.Act1CharWindow.open(); }")
            pg.wait_for_timeout(1900)
            ci = pg.evaluate("() => window.Act1CharWindow.info()")
            probe['charwin'] = ci
            probe['shots']['charwin'] = shot(pg, 'charwin_%s' % cls)
            pg.evaluate("() => window.Act1CharWindow.close()")
            pg.wait_for_timeout(300)
        except Exception as e:
            probe['charwin'] = {'error': str(e)[:200]}
        try:
            pg.evaluate("() => window.A1.openBag()")
            pg.wait_for_timeout(2000)
            probe['shots']['bag'] = shot(pg, 'bag_%s' % cls)
            pg.evaluate("() => window.A1.closeBag()")
            pg.wait_for_timeout(300)
        except Exception as e:
            probe['bag'] = {'error': str(e)[:200]}
        add('[%s] 캐릭터 창 · 가방 미리보기 캡처 (손 장착 유지)' % cls, bool(probe.get('charwin')) and not probe.get('charwin', {}).get('error'),
            json.dumps({'charwin_state': (probe.get('charwin') or {}).get('state'), 'rig_ready': ((probe.get('charwin') or {}).get('rig') or {}).get('ready'), 'rig_swordVisible': ((probe.get('charwin') or {}).get('rig') or {}).get('swordVisible')}, ensure_ascii=False))

    # ── B. 고향 마을 (안전) ──
    leave_cabin(pg)
    try:
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=20000, polling=200)
    except Exception:
        pass
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=45000, polling=400)
    except Exception:
        pass
    pg.wait_for_timeout(600)
    close_popups(pg)
    goto_plaza(pg, dx=-5.5, dz=1.5)
    pg.wait_for_timeout(1300)
    s_v = snap(pg)
    probe['village'] = s_v
    probe['shots']['village'] = shot(pg, 'village_%s' % cls)
    ent_v = [e for e in (s_v.get('sheath') or {}).get('entries', []) if e.get('on')]
    add('[%s] 고향 마을 정지 — 수납 유지 · clip %s · combatUiWant %s' % (cls, s_v['clip'], s_v['combatUiWant']),
        s_v['mode'] == 'outdoor' and s_v['sheath']['on'] and len(ent_v) >= 1 and s_v['combatUiWant'] is False,
        json.dumps({'mode': s_v['mode'], 'combatUiWant': s_v['combatUiWant'], 'on': s_v['sheath']['on'], 'clip': s_v['clip'], 'stand': s_v['stand'], 'entries': ent_v}, ensure_ascii=False))

    # 이동 중 수납 유지 (마을 달리기)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_timeout(650)
    s_move = snap(pg)
    probe['village_move'] = s_move
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    ent_m = [e for e in (s_move.get('sheath') or {}).get('entries', []) if e.get('on')]
    add('[%s] 마을 이동 중 — clip %s · 수납 유지' % (cls, s_move['clip']), s_move['sheath']['on'] and len(ent_m) >= 1,
        json.dumps({'clip': s_move['clip'], 'entries': ent_m}, ensure_ascii=False))

    # 안전 구역 전투 입력 → 순간 발도 → 복귀
    pg.wait_for_timeout(500)
    pg.evaluate("() => { window.A1.player.combatT = 1.5; window.A1.player.swingT = 0.3; }")
    pg.wait_for_timeout(120)
    s_draw = snap(pg)
    probe['village_draw'] = s_draw
    try:
        pg.wait_for_function("() => { const r = window.A1.player.heroRig; const s = r.sheathState(); return s.on === true && s.entries.some(e => e.on === true); }", timeout=9000, polling=200)
    except Exception:
        pass
    s_back = snap(pg)
    probe['village_resheath'] = s_back
    add('[%s] 마을 전투 입력 → 발도 → 수납 복귀' % cls,
        (not s_draw['sheath']['on']) and any(e['on'] is False for e in s_draw['sheath']['entries']) and s_back['sheath']['on'] is True,
        json.dumps({'draw_on': s_draw['sheath']['on'], 'draw_parents': [e['parent'] for e in s_draw['sheath']['entries']], 'back_on': s_back['sheath']['on'], 'clip': s_draw['clip'], 'pt_draw': s_draw.get('pt'), 'pt_back': s_back.get('pt'), 'back_entries': s_back['sheath']['entries'], 'cg': s_back.get('cg'), 'cgRoots': s_back.get('cgRoots'), 'errors': s_back['sheath']['errors']}, ensure_ascii=False))

    # ── C. 동쪽 사냥터 — 도착(마을 안전선 안 = 안전 구역) → 안전선 밖(x>5)으로 이동 = 전투 구역 자동 발도 ──
    ok_travel = travel_to(pg, 'east_field', 'fromVillage')
    try:
        pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.__A1EXT && window.__A1EXT.travel.busy === false", timeout=60000, polling=250)
    except Exception:
        pass
    pg.wait_for_timeout(1300)
    s_e0 = snap(pg)
    probe['east_gate_safe'] = s_e0
    add('[%s] 동쪽 사냥터 진입 직후(마을 안전선 안) — 안전 구역 수납 유지' % cls,
        ok_travel and s_e0['mode'] == 'east' and s_e0['combatUiWant'] is False and s_e0['sheath']['on'] is True and any(e['on'] for e in s_e0['sheath']['entries']),
        json.dumps({'x': s_e0['x'], 'z': s_e0['z'], 'combatUiWant': s_e0['combatUiWant'], 'entries': s_e0['sheath']['entries']}, ensure_ascii=False))
    pg.evaluate("() => { const A = window.A1; A.warp(14, 0); A.setCamView(1); A.setCamYaw(0); A.setCamDist(7); }")
    pg.wait_for_timeout(1100)
    s_e = snap(pg)
    probe['east'] = s_e
    probe['shots']['east'] = shot(pg, 'east_%s' % cls)
    ents_e = (s_e.get('sheath') or {}).get('entries', [])
    on_any = any(e['on'] is True for e in ents_e)
    back_in_hand = all((e['parent'] == e['handBone']) for e in ents_e if e['rootVisible'])
    add('[%s] 동쪽 사냥터 전투 구역(x=%s) — 자동 발도 · clip %s' % (cls, s_e['x'], s_e['clip']),
        s_e['mode'] == 'east' and s_e['combatUiWant'] is True and s_e['sheath']['on'] is False and not on_any and back_in_hand and bool(s_e['weaponRoot']),
        json.dumps({'x': s_e['x'], 'combatUiWant': s_e['combatUiWant'], 'entries': ents_e, 'weaponRoot': s_e['weaponRoot'], 'wfx': s_e['wfx']}, ensure_ascii=False))

    add('[%s] 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False))
    probe['console_errors'] = errs
    ctx.close()
    return probe


def main():
    from playwright.sync_api import sync_playwright
    classes = [a for a in sys.argv[1:] if not a.startswith('-')] or ['warrior', 'ranger', 'mage', 'rogue']
    if '--preview' in sys.argv and classes == ['warrior', 'ranger', 'mage', 'rogue']:
        classes = ['warrior']
    srv, port = start_server(REPO)
    base = 'http://127.0.0.1:%d' % port
    probes = {}
    t0 = time.time()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
        for cls in classes:
            probe = None
            for attempt in range(3):
                try:
                    probe = run_class(browser, base, cls, do_greatsword=(cls == 'warrior'))
                    break
                except Exception as e:
                    print('   retry %s attempt %d — %s' % (cls, attempt + 1, str(e)[:120]), flush=True)
                    probe = {'cls': cls, 'error': str(e)[:400]}
                    try:
                        browser.close()
                    except Exception:
                        pass
                    browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                    pg_dummy = None
                    pg = None
            if probe is not None and not probe.get('error'):
                add('[%s] 실행 완료' % cls, True, 'attempts=%d' % (attempt + 1))
            else:
                add('[%s] 실행 예외 (3회 재시도 실패)' % cls, False, (probe or {}).get('error', ''))
            probes[cls] = probe or {}
            json.dump({'results': RESULTS, 'probes': probes}, open(PROBE_JSON, 'w'), ensure_ascii=False, indent=1)
            print('--- %s done (%.0fs)' % (cls, time.time() - t0), flush=True)
        browser.close()
    srv.shutdown()
    npass = sum(1 for r in RESULTS if r['ok'])
    print('\nTOTAL %d / %d PASS (%.0fs)' % (npass, len(RESULTS), time.time() - t0), flush=True)
    json.dump({'results': RESULTS, 'probes': probes}, open(PROBE_JSON, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
