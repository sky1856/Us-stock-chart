#!/usr/bin/env python3
"""1막 마무리 ③ (#16) — 궁수 · 마법사 · 도적 · 양손 대검 Mixamo 모션 본편 연결 검증 캡처.

  python3 qa/capture_act1_class_motion.py          (medieval-guild 폴더에서)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님 · 실기기 FPS/발열 측정 불가)
  A. 직업별 팩 로드 — ?class=ranger→archer(Ax_) · mage→mage(Mg_) · rogue→rogue(Rg_) · warrior→knight(Mx_ 번역 0)
     · 양손 대검(u_greatsword) 장착 → greatsword(Gs_) 우선 전환
  B. 동작별 클립 — 대기 · 걷기 · 달리기 · 기본 공격 · 스킬1/2 · 강공격 · 회피 · 피격 · 사망 이 직업의 서로 다른 클립으로 재생
  C. 보폭 동기화(PR #880) — 이동 중 클립/ timeScale 이 실측 자연 속도와 동기화 · speed/(natSpeed×timeScale) = 0.95~1.05
  D. 회귀 — 무기 FX(PR #878) 부착 · 공격 방향 360° 일치(PR #887) 유지
  E. 모바일 844×390 — 팩 로드·공격 클립 재생 · 콘솔 에러 0 · pageerror 0

산출:
  /workspace/downloads/act1-class-motion-3jobs-sheet.png   궁수 · 마법사 · 도적 대기/이동/공격 비교 시트
  /workspace/downloads/act1-class-motion-greatsword.png    양손 대검 전환 실화면(보조)
  /workspace/work/act1_class_motion_probe.json             전체 측정 로그
"""
import functools, http.server, json, os, socketserver, statistics, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536', '--mute-audio',
        '--disable-extensions', '--no-first-run', '--disable-background-networking', '--disable-sync']
DOWNLOADS = '/workspace/downloads'
PROBE_JSON = '/workspace/work/act1_class_motion_probe.json'
SHOT_DIR = '/workspace/work/class_motion_qa/shots'
SHEET = os.path.join(DOWNLOADS, 'act1-class-motion-3jobs-sheet.png')
GS_SHOT = os.path.join(DOWNLOADS, 'act1-class-motion-greatsword.png')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
os.makedirs(SHOT_DIR, exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:240])


WAKE_SKIP_JS = """() => {
  const A = window.A1;
  const w = A.opening().wake;
  if (w.active) A.skipWake('qa');
  if (A.S && A.S.unlocked) A.S.unlocked.attack = true;   /* QA — 오프닝 상자 회상 없이 기본 공격 경로 확인 */
  return true;
}"""


def boot(pg, base, cls, gender='m', name='아셀'):
    pg.goto(base + URL_PATH + '?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, name), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=400)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=120000, polling=400)
    pg.wait_for_timeout(250)
    pg.evaluate(WAKE_SKIP_JS)
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=12000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const A = window.A1; if (A.S && A.S.unlocked) A.S.unlocked.attack = true; if (A.S) A.S.mp = A.S.maxMp; }")
    pg.wait_for_timeout(200)


def leave_cabin(pg):
    for _ in range(5):
        if pg.evaluate("() => window.A1.debugState().mode") != 'indoor':
            break
        pg.evaluate("""() => { const A = window.A1, p = A.player, W = window.Act1Config.WORLD.cabin;
            if (A.openDoor) A.openDoor(); p.x = W.maxX - 0.25; p.z = W.door.z; A.setMoveVector(1, 0); }""")
        pg.wait_for_timeout(900)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(200)


def goto_plaza(pg, dx=-5.5, dz=1.5):
    pg.evaluate("""([dx, dz]) => { const A = window.A1; const W = window.Act1Config.WORLD; const pl = W.plaza || W.village;
        A.player.x = pl.x + dx; A.player.z = pl.z + dz; A.setMoveVector(0, 0); A.setCamYaw(0); A.setCamView(1); A.setCamDist(7); }""", [dx, dz])
    pg.wait_for_timeout(300)
    close_popups(pg)


def close_popups(pg):
    """모닥불 강아지 첫 만남 모달(#18) 등 화면을 가리는 팝업을 QA 훅으로 닫는다."""
    for _ in range(4):
        st = pg.evaluate("() => { const A = window.A1; if (A && A.dogState) return A.dogState(); return null; }")
        if not st or not st.get('meetOpen'):
            break
        pg.evaluate("() => { try { window.A1.dogMeetLater(); } catch (e) {} }")
        pg.wait_for_timeout(200)
    pg.wait_for_timeout(120)


def cm_state(pg):
    return pg.evaluate("() => window.A1.classMotionState ? window.A1.classMotionState() : (window.Act1ClassMotion ? window.Act1ClassMotion.state() : null)")


def rig_snap(pg):
    return pg.evaluate("""() => { const A = window.A1, p = A.player, rig = p.heroRig;
        const g = rig.gaitInfo ? rig.gaitInfo() : null; const cm = window.Act1ClassMotion.state();
        return { clip: rig.clip ? rig.clip() : null, oneShot: rig.isOneShot ? rig.isOneShot() : null, actionTs: rig.actionTimeScale ? rig.actionTimeScale() : null,
                 gait: g, pack: cm.pack, translated: cm.translated, cmClip: cm.clip, mode: A.mode, dead: !!A.S.dead, x: p.x, z: p.z,
                 weaponSpd: cm.weaponSpd, classId: cm.classId }; }""")


def settle(pg, timeout=2500):
    """원샷·무적(iframe)·사망이 끝나 대기로 돌아올 때까지 — 헤드리스 저fps에서 게임 시간이 벽시계보다 느리다."""
    try:
        pg.wait_for_function("() => { const A = window.A1, p = A.player, rig = p.heroRig; return !!rig && !rig.isOneShot() && (p.iframeT || 0) <= 0 && A.S.dead !== true && (rig.clip() || '').indexOf('Idle') >= 0; }", timeout=timeout, polling=120)
    except Exception:
        pass


def probe_action(pg, trigger_js, wait_ms=60):
    """실제 입력 경로(버튼·스킬·회피·피격)로 원샷을 발동하고 리그가 실제로 재생한 클립을 읽는다."""
    settle(pg)
    pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); if (A.S) { A.S.mp = A.S.maxMp; A.S.hp = A.S.maxHp; } A.player.iframeT = 0; }")
    pg.evaluate(trigger_js)
    pg.wait_for_timeout(wait_ms)
    return rig_snap(pg)


SAMPLER_ON = """() => { const A = window.A1, p = A.player;
  window.__cm = { on: true, frames: [] }; let last = performance.now();
  function tick(){ if (!window.__cm.on) return; const now = performance.now(); const dt = (now - last) / 1000; last = now;
    const rig = p.heroRig; const g = (rig && rig.gaitInfo) ? rig.gaitInfo() : null;
    window.__cm.frames.push({ t: Math.round(now), dt: dt, x: p.x, z: p.z, mode: A.mode, speed: A.S.speed,
      actual: p.moveSpeedActual || 0, intended: p.moveSpeedIntent || 0,
      clip: (rig && rig.clip) ? rig.clip() : null, ts: g ? g.timeScale : null, nat: g ? g.natSpeed : null,
      ratio: g ? g.ratio : null, run: g ? !!g.run : null, actionTs: (rig && rig.actionTimeScale) ? rig.actionTimeScale() : null });
    requestAnimationFrame(tick); }
  requestAnimationFrame(tick); }"""


def measure_gait(pg, label, hold_ms=1100, direction=(1, 0)):
    settle(pg)   # 직전 원샷(회피·공격)이 끝나고 기본 자세로 돌아온 뒤 측정 — 한 클립이 회피·질주에 같이 쓰여도 오염 0
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(150)
    pg.evaluate(SAMPLER_ON)
    pg.wait_for_timeout(30)
    pg.evaluate("([x, y]) => window.A1.setMoveVector(x, y)", [direction[0], direction[1]])
    pg.wait_for_timeout(hold_ms)
    frames = pg.evaluate("() => { window.__cm.on = false; return window.__cm.frames; }")
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    inst = []
    for a, b in zip(frames, frames[1:]):
        dt = (b['t'] - a['t']) / 1000.0
        if dt <= 0.001:
            continue
        dist = ((b['x'] - a['x']) ** 2 + (b['z'] - a['z']) ** 2) ** 0.5
        inst.append({'dt': dt, 'v': dist / dt, 'v_game': b['actual'], 'speed': b['speed'], 'intended': b['intended'], 'clip': b['clip'],
                     'ts': b['ts'], 'nat': b['nat'], 'ratio': b['ratio'], 'actionTs': b['actionTs'], 'run': b['run'], 'mode': b['mode']})
    mv = [r for r in inst if r['intended'] > 0.3]
    free = [r for r in mv if r['v_game'] >= 0.9 * r['intended'] and r['intended'] > 0.5]
    use = free if len(free) >= 3 else mv
    if not use:
        return {'label': label, 'ok': False, 'reason': 'no_move_frames', 'frames': len(inst)}
    actual = statistics.median([r['v_game'] for r in use])
    ts = statistics.median([r['actionTs'] or r['ts'] or 0 for r in use])
    nat = statistics.median([r['nat'] for r in use])
    ratio_snap = statistics.median([r['ratio'] for r in use])
    clip = max(set([r['clip'] for r in use]), key=[r['clip'] for r in use].count)
    live_ratio = (actual / (nat * ts)) if nat and ts else None
    out = {'label': label, 'ok': True, 'frames': len(use), 'mode': use[0]['mode'], 'speed_cfg': round(statistics.median([r['speed'] for r in use]), 3),
           'intended': round(statistics.median([r['intended'] for r in use]), 3), 'actual_measured': round(actual, 3),
           'clip': clip, 'timeScale': round(ts, 3), 'natSpeed': round(nat, 3), 'ratio_speed_over_nat_ts': round(ratio_snap, 3),
           'ratio_actual_over_nat_ts': round(live_ratio, 3) if live_ratio else None}
    print('  [' + label + '] ' + json.dumps(out, ensure_ascii=False), flush=True)
    return out


def hero_screen(pg):
    return pg.evaluate("""() => { const A = window.A1, p = A.player, cam = window.Act1World.cam, T = window.THREE;
        if (!cam) return null; const v = new T.Vector3(p.x, (A.mode === 'outdoor' || A.mode === 'east') ? (p.group.position.y + 1.05) : 0.95, p.z).project(cam);
        return { x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth), y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight), w: window.innerWidth, h: window.innerHeight }; }""")


def shoot(pg, name):
    path = os.path.join(SHOT_DIR, name)
    last = None
    for _ in range(4):
        try:
            pg.screenshot(path=path, timeout=120000)
            return path
        except Exception as e:   # 헤드리스 SwiftShader 스크린샷은 가끔 실패한다 — 잠시 후 재시도
            last = e
            pg.wait_for_timeout(800)
    print('   shoot failed:', name, last, flush=True)
    return None


def capture_states(pg, prefix):
    """대기 · 달리기 · 기본 공격 3컷 — 실제 게임 루프가 그 클립을 재생 중일 때 찍는다.
    3인칭 백뷰 스펙(dist 5.2 · height 2.2)에서 카메라를 정면(camYaw 0 · player.yaw 0)에 두어 주인공 정면을 크게 담는다."""
    shots = {}
    close_popups(pg)
    pg.set_viewport_size({'width': 1440, 'height': 900})   # 데스크톱 1440×900 실화면 캡처
    pg.wait_for_timeout(600)
    pg.evaluate("() => { const A = window.A1; A.setMoveVector(0, 0); A.setCamView(0); A.setCamDist(5.2); A.setCamYaw(0); A.player.yaw = 0; if (A.player.group) A.player.group.rotation.y = 0; }")
    pg.wait_for_timeout(900)
    close_popups(pg)
    # 대기
    st = rig_snap(pg); pos = hero_screen(pg)
    shots['idle'] = {'shot': shoot(pg, prefix + '_idle.png'), 'state': st, 'pos': pos}
    # 달리기 — 카메라(정면) 쪽으로 달려오는 구도
    pg.evaluate("() => { const A = window.A1; A.setMoveVector(0, 1); }")
    pg.wait_for_timeout(650)
    st = rig_snap(pg); pos = hero_screen(pg)
    shots['run'] = {'shot': shoot(pg, prefix + '_run.png'), 'state': st, 'pos': pos}
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(350)
    # 기본 공격 — 시작 자리(맑은 배경)로 되돌려 정면 구도 유지
    pg.evaluate("""() => { const A = window.A1; const pl = window.Act1Config.WORLD.plaza || window.Act1Config.WORLD.village;
        if (A.warp) A.warp(pl.x - 9.5, pl.z + 3.0);
        A.setCamYaw(0); A.player.yaw = 0; if (A.player.group) A.player.group.rotation.y = 0; A.qaResetCooldowns(); }""")
    pg.wait_for_timeout(450)
    # 기본 공격 — 정면으로 돌리고 스크린샷이 걸리는 동안에도 공격 클립이 살아 있게 다시 발동해 둔다
    pg.evaluate("() => { const A = window.A1; A.player.yaw = 0; if (A.player.group) A.player.group.rotation.y = 0; A.qaResetCooldowns(); if (A.S) { A.S.mp = A.S.maxMp; A.S.hp = A.S.maxHp; } A.pressAttack('light'); }")
    pg.evaluate("""() => { const A = window.A1;
        if (window.__cmHold) clearInterval(window.__cmHold);
        window.__cmHold = setInterval(() => { try { A.qaResetCooldowns(); if (A.S) A.S.mp = A.S.maxMp; A.pressAttack('light'); } catch (e) {} }, 420); }""")
    pg.wait_for_timeout(220)
    st = rig_snap(pg); pos = hero_screen(pg)
    shots['attack'] = {'shot': shoot(pg, prefix + '_attack.png'), 'state': st, 'pos': pos}
    pg.evaluate("() => { if (window.__cmHold) clearInterval(window.__cmHold); window.__cmHold = null; window.A1.setMoveVector(0, 0); }")
    pg.wait_for_timeout(500)
    pg.set_viewport_size({'width': 480, 'height': 270})
    pg.wait_for_timeout(300)
    return shots


def run_class(browser, base, cls, gender='m', sheet=False):
    errs = []
    ctx = browser.new_context(viewport={'width': 480, 'height': 270}, device_scale_factor=1, has_touch=False)
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    probe = {'class': cls}
    boot(pg, base, cls, gender)
    cm0 = cm_state(pg)
    probe['boot'] = cm0
    print('\n=== class=%s pack=%s idle=%s clips=%s ===' % (cls, (cm0 or {}).get('pack'), (cm0 or {}).get('idle'), (cm0 or {}).get('clipsRegistered')), flush=True)
    expected_pack = {'warrior': 'knight', 'ranger': 'archer', 'mage': 'mage', 'rogue': 'rogue'}[cls]
    add('[%s] 팩 로드 — %s (%s)' % (cls, expected_pack, (cm0 or {}).get('idle')),
        cm0 and cm0['pack'] == expected_pack and cm0['translated'] == (expected_pack != 'knight') and cm0['error'] is None and cm0['clip'] == cm0['idle'],
        json.dumps({'pack': cm0.get('pack'), 'clip': cm0.get('clip'), 'idle': cm0.get('idle'), 'clips': cm0.get('clipsRegistered'), 'injected': cm0.get('injected')}, ensure_ascii=False))
    act = cm0['actions']

    # ── 마을 광장으로 ──
    leave_cabin(pg)
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=60000, polling=500)
    except Exception:
        pass
    goto_plaza(pg)
    probe['mode_after_leave'] = pg.evaluate("() => window.A1.debugState().mode")
    settle(pg)

    # ── A. 동작별 클립 (실제 입력 경로) ──
    actions = {}
    actions['light'] = probe_action(pg, "() => window.A1.pressAttack('light')", 60)
    exp_light = act['cast'] if cls in ('ranger', 'mage') else act['attack']
    add('[%s] 기본 공격 → %s' % (cls, exp_light), actions['light']['clip'] == exp_light, actions['light']['clip'])

    pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); if (A.S) { A.S.unlocked.skillBook = true; A.S.mp = A.S.maxMp; } }")
    settle(pg)
    pg.evaluate("() => window.A1.pressSkill(1)")
    pg.wait_for_timeout(60)
    actions['skill1'] = rig_snap(pg)
    exp_s1 = {'warrior': act['combo'], 'mage': act['cast'], 'rogue': act['attack2'], 'ranger': act['cast']}[cls]
    add('[%s] 스킬1 → %s' % (cls, exp_s1), actions['skill1']['clip'] == exp_s1, actions['skill1']['clip'])

    settle(pg)
    pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); if (A.S) A.S.mp = A.S.maxMp; }")
    pg.evaluate("() => window.A1.pressSkill(2)")
    pg.wait_for_timeout(60)
    actions['skill2'] = rig_snap(pg)
    exp_s2 = {'warrior': act['heavy'], 'mage': act['cast'], 'rogue': act['attack'], 'ranger': act['cast']}[cls]
    add('[%s] 스킬2 → %s' % (cls, exp_s2), actions['skill2']['clip'] == exp_s2, actions['skill2']['clip'])

    actions['heavy'] = probe_action(pg, "() => window.A1.pressAttack('heavy')", 80)
    exp_heavy = act['combo'] if cls == 'rogue' else act['heavy']
    add('[%s] 강공격 → %s' % (cls, exp_heavy), actions['heavy']['clip'] == exp_heavy, actions['heavy']['clip'])

    actions['dodge'] = probe_action(pg, "() => window.A1.pressDodge()", 60)
    add('[%s] 회피 → %s' % (cls, act['dodge']), actions['dodge']['clip'] == act['dodge'], actions['dodge']['clip'])

    actions['hurt'] = probe_action(pg, "() => window.A1.qaHurtPlayer(3)", 60)
    add('[%s] 피격 → %s' % (cls, act['hurt']), actions['hurt']['clip'] == act['hurt'], actions['hurt']['clip'])

    pg.wait_for_timeout(400)
    pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); if (A.S) { A.S.hp = A.S.maxHp; } }")
    actions['death'] = probe_action(pg, "() => window.A1.qaHurtPlayer(99999)", 100)
    add('[%s] 사망 → %s' % (cls, act['death']), actions['death']['clip'] == act['death'] and actions['death']['dead'] is True, json.dumps({'clip': actions['death']['clip'], 'dead': actions['death']['dead']}))
    probe['actions'] = {k: {'clip': v['clip'], 'actionTs': v['actionTs'], 'oneShot': v['oneShot']} for k, v in actions.items()}

    # 부활 대기
    try:
        pg.wait_for_function("() => window.A1.debugState().hero && window.A1.S && window.A1.S.dead !== true", timeout=15000, polling=300)
    except Exception:
        pass
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const A = window.A1; if (A.S) { A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; } A.setMoveVector(0, 0); }")

    # ── B. 보폭 동기화 — 실내(걷기) · 야외(달리기) ──
    # 야외: 광장 이동
    settle(pg)
    goto_plaza(pg, dx=-5.5, dz=1.5)
    m_run = measure_gait(pg, '[%s] 야외 마을 이동' % cls, 1000, (1, 0))
    probe['gait_outdoor'] = m_run
    add('[%s] 야외 이동 — %s ×%s · 비율 0.95~1.05' % (cls, m_run.get('clip'), m_run.get('timeScale')),
        m_run.get('ok') and m_run['clip'] == cm0['run'] and 0.95 <= (m_run.get('ratio_speed_over_nat_ts') or 0) <= 1.05,
        json.dumps(m_run, ensure_ascii=False))

    # 걷기 클립 — 마을에서 조이스틱 부분 입력(×0.5 → 1.77 m/s < 2.6 m/s 전환 → 걷기 클립 + 같은 공식)
    settle(pg)
    goto_plaza(pg, dx=-5.5, dz=1.5)
    m_walk = measure_gait(pg, '[%s] 마을 걷기(조이스틱 50%%)' % cls, 1000, (0.5, 0))
    probe['gait_walk_partial'] = m_walk
    add('[%s] 걷기(부분 입력 50%%) — %s ×%s · 비율 0.95~1.05' % (cls, m_walk.get('clip'), m_walk.get('timeScale')),
        m_walk.get('ok') and m_walk['clip'] == cm0['walk'] and 0.95 <= (m_walk.get('ratio_speed_over_nat_ts') or 0) <= 1.05,
        json.dumps(m_walk, ensure_ascii=False))

    # ── C. 시트 캡처 (궁수·마법사·도적) — 시작 직후 무장 없는 상태 그대로 (직업 모션만 보이게) ──
    leave_cabin(pg)
    goto_plaza(pg, dx=-9.5, dz=3.0)
    settle(pg)
    if sheet:
        probe['shots'] = capture_states(pg, cls)
        for st in ('idle', 'run', 'attack'):
            s = probe['shots'][st]['state']
            print('   shot', st, s['clip'], (s.get('gait') or {}).get('timeScale'), 'pos', probe['shots'][st].get('pos'), flush=True)
        pg.evaluate("() => { const A = window.A1; A.setCamView(1); A.setCamYaw(0); A.setCamDist(7); }")
        pg.wait_for_timeout(200)

    # ── D. 회귀: 무기 FX(PR #878) · 공격 방향 360°(PR #887) ──
    goto_plaza(pg, dx=-5.5, dz=1.5)
    settle(pg)
    pg.evaluate("() => { const A = window.A1; if (A.forceQuest) A.forceQuest(0); }")   # 유품 무기 지급·자동 장착
    pg.wait_for_timeout(600)
    wfx = pg.evaluate("() => window.A1.weaponFxState ? window.A1.weaponFxState() : null")
    probe['weaponFx'] = {k: wfx.get(k) for k in ('attached', 'active', 'type', 'element', 'rarity', 'error', 'weaponName')} if wfx else None
    add('[%s] 무기 FX 부착(PR #878) — attached·error 없음' % cls, bool(wfx) and wfx.get('attached') is True and not wfx.get('error'),
        json.dumps(probe['weaponFx'], ensure_ascii=False))

    res360 = pg.evaluate("""() => { const A = window.A1; const out = [];
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          A.player.yaw = yaw; if (A.player.group) A.player.group.rotation.y = yaw;
          A.qaTestVfx('steel', 'skill');
          const s = A.lastSlashFx; const dx = Math.sin(yaw), dz = Math.cos(yaw);
          out.push({ yaw: Math.round(yaw * 1000) / 1000, dirX: s ? s.dirX : null, dirZ: s ? s.dirZ : null, dot: s ? Math.round((s.dirX * dx + s.dirZ * dz) * 1000) / 1000 : null });
        }
        return out; }""")
    probe['dir360'] = res360
    add('[%s] 공격 방향 360° 일치(PR #887) — 4방위 dot ≥ 0.99' % cls, len(res360) == 4 and all((r['dot'] or 0) >= 0.99 for r in res360), json.dumps(res360, ensure_ascii=False))

    add('[%s] 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
    probe['console_errors'] = errs
    ctx.close()
    return probe


def run_greatsword(browser, base):
    """전사가 양손 대검(u_greatsword)을 장착하면 greatsword(Gs_) 팩으로 전환 — 유지되는지 확인."""
    errs = []
    ctx = browser.new_context(viewport={'width': 480, 'height': 270}, device_scale_factor=1, has_touch=False)
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    boot(pg, base, 'warrior')
    before = cm_state(pg)
    eq = pg.evaluate("""() => { const A = window.A1; const g = A.qaGrantCatalog('u_greatsword'); const e = A.qaEquipCatalog('u_greatsword');
        return { granted: !!g, equipped: A.S.equipped.weapon && A.S.equipped.weapon.id, ok: !!e }; }""")
    try:   # 대검 팩 JSON 은 장착 순간 비동기로 받는다 — 전환 완료까지 대기(최대 20초)
        pg.wait_for_function("() => { const m = window.Act1ClassMotion.state(); return m.pack === 'greatsword' && m.clip === 'Gs_Idle'; }", timeout=20000, polling=200)
    except Exception:
        pass
    after = cm_state(pg)
    print('\n=== greatsword equip', json.dumps(eq, ensure_ascii=False), '→ pack', after.get('pack'), after.get('clip'), flush=True)
    add('[대검] 양손 대검 장착 → greatsword 팩 전환 (Gs_Idle)', before['pack'] == 'knight' and after['pack'] == 'greatsword' and after['clip'] == 'Gs_Idle' and after['translated'] is True,
        json.dumps({'eq': eq, 'pack': after.get('pack'), 'clip': after.get('clip'), 'idle': after.get('idle'), 'injected': after.get('injected')}, ensure_ascii=False))
    act = after['actions']
    leave_cabin(pg)
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=60000, polling=500)
    except Exception:
        pass
    goto_plaza(pg)
    light = probe_action(pg, "() => window.A1.pressAttack('light')", 200)
    heavy = probe_action(pg, "() => window.A1.pressAttack('heavy')", 240)
    dodge = probe_action(pg, "() => window.A1.pressDodge()", 160)
    add('[대검] 기본 공격 → %s · 강공격 → %s · 회피 → %s' % (act['attack'], act['heavy'], act['dodge']),
        light['clip'] == act['attack'] and heavy['clip'] == act['heavy'] and dodge['clip'] == act['dodge'],
        json.dumps({'light': light['clip'], 'heavy': heavy['clip'], 'dodge': dodge['clip']}, ensure_ascii=False))
    m_run = measure_gait(pg, '[대검] 야외 마을 이동', 1100, (1, 0))
    add('[대검] 야외 이동 — %s ×%s · 비율 0.95~1.05' % (m_run.get('clip'), m_run.get('timeScale')),
        m_run.get('ok') and m_run['clip'] == 'Gs_Run' and 0.95 <= (m_run.get('ratio_speed_over_nat_ts') or 0) <= 1.05, json.dumps(m_run, ensure_ascii=False))
    pg.evaluate("() => { const A = window.A1; if (A.S) { A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; } A.setMoveVector(0, 0); A.qaResetCooldowns(); }")
    pg.wait_for_timeout(300)
    sh = capture_states(pg, 'greatsword')
    add('[대검] 콘솔 에러 0 · pageerror 0', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
    ctx.close()
    return {'equip': eq, 'before': before, 'after': after, 'light': light, 'heavy': heavy, 'dodge': dodge, 'gait': m_run,
            'shots': sh, 'console_errors': errs}


def run_mobile(browser, base, cls):
    errs = []
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True,
                              user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    boot(pg, base, cls)
    cm0 = cm_state(pg)
    add('[모바일 844×390 %s] 팩 로드 — %s (%s)' % (cls, cm0.get('pack'), cm0.get('clip')),
        cm0['pack'] == {'warrior': 'knight', 'ranger': 'archer', 'mage': 'mage', 'rogue': 'rogue'}[cls] and cm0['clip'] == cm0['idle'] and cm0['error'] is None,
        json.dumps({'pack': cm0.get('pack'), 'clip': cm0.get('clip'), 'idle': cm0.get('idle')}, ensure_ascii=False))
    leave_cabin(pg)
    goto_plaza(pg)
    act = cm0['actions']
    light = probe_action(pg, "() => window.A1.pressAttack('light')", 200)
    exp = act['cast'] if cls in ('ranger', 'mage') else act['attack']
    add('[모바일 %s] 기본 공격 → %s' % (cls, exp), light['clip'] == exp, light['clip'])
    add('[모바일 %s] 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
    ctx.close()
    return {'boot': cm0, 'light': light, 'console_errors': errs}


def build_sheet(probes):
    """궁수 · 마법사 · 도적 대기/이동/공격 3×3 비교 시트 (실화면 크롭 + 클립·timeScale 캡션)"""
    from PIL import Image, ImageDraw, ImageFont
    FONT = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf'
    FONTB = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf'
    f_title = ImageFont.truetype(FONTB, 34)
    f_head = ImageFont.truetype(FONT, 25)
    f_cap = ImageFont.truetype(FONT, 18)
    f_small = ImageFont.truetype(FONT, 15)
    TILE = 420
    PAD = 16
    HEAD = 112
    COLW = TILE + PAD
    ROWH = TILE + 62
    jobs = [('ranger', '궁수', 'Ax_', '#a8c37a'), ('mage', '마법사', 'Mg_', '#8fb4e8'), ('rogue', '도적', 'Rg_', '#d08a7a')]
    states = [('idle', '대기'), ('run', '이동'), ('attack', '기본 공격')]
    W = PAD + COLW * 3
    H = HEAD + ROWH * 3 + PAD
    sheet = Image.new('RGB', (W, H), (18, 14, 11))
    d = ImageDraw.Draw(sheet)
    d.text((PAD + 6, 16), '《꺼져가는 등불의 순례》 1막 — 직업별 Mixamo 모션 (궁수 · 마법사 · 도적)', font=f_title, fill=(230, 190, 117))
    d.text((PAD + 6, 62), '본편 act1.html 실화면 · 대기 / 이동 / 기본 공격 · 헤드리스 Chromium 1440×900 (실기기 iPhone FPS·발열 측정 불가)', font=f_small, fill=(184, 168, 144))

    for ci, (key, label, prefix, col) in enumerate(jobs):
        p = probes.get(key) or {}
        d.text((PAD + ci * COLW + 6, HEAD - 34), '%s  (%s · Mixamo 16클립)' % (label, prefix), font=f_head, fill=col)

    for ri, (st, stLabel) in enumerate(states):
        for ci, (key, label, prefix, col) in enumerate(jobs):
            p = probes.get(key) or {}
            shot = ((p.get('shots') or {}).get(st) or {})
            path = shot.get('shot')
            x0 = PAD + ci * COLW + PAD // 2
            y0 = HEAD + ri * ROWH + 4
            if path and os.path.exists(path):
                im = Image.open(path).convert('RGB')
                wpn = shot.get('state', {}).get('pack', key)
                # 주인공 화면 좌표 중심 크롭
                hp = shot.get('pos') or {}
                hx = hp.get('x')
                hy = hp.get('y')
                if hx is None:
                    hx, hy = im.width // 2, int(im.height * 0.52)
                cw = 620
                left = max(0, min(im.width - cw, hx - cw // 2))
                top = max(0, min(im.height - cw, hy - int(cw * 0.54)))
                tile = im.crop((left, top, left + cw, top + cw)).resize((TILE, TILE), Image.LANCZOS)
                sheet.paste(tile, (x0, y0))
            d.rectangle([x0, y0, x0 + TILE, y0 + TILE], outline=(70, 56, 40), width=1)
            s = shot.get('state') or {}
            clip = s.get('clip') or '—'
            extra = ''
            g = s.get('gait') or {}
            if st == 'run' and g.get('timeScale'):
                extra = '  ×%s (nat %.2f · ratio %.2f)' % (('%.2f' % g.get('timeScale')), g.get('natSpeed') or 0, g.get('ratio') or 0)
            elif st == 'attack' and s.get('actionTs'):
                extra = '  ×%s' % ('%.2f' % s.get('actionTs'))
            d.text((x0 + 3, y0 + TILE + 5), '%s · %s' % (stLabel, clip), font=f_cap, fill=(246, 239, 226))
            if extra:
                d.text((x0 + 3, y0 + TILE + 28), extra.strip(), font=f_small, fill=(230, 190, 117))
    sheet.save(SHEET, optimize=True)
    print('sheet →', SHEET, sheet.size, flush=True)
    return SHEET


def load_probe():
    if os.path.exists(PROBE_JSON):
        try:
            with open(PROBE_JSON, encoding='utf-8') as f:
                d = json.load(f)
            if isinstance(d, dict):
                d.setdefault('results', []); d.setdefault('probes', {}); d.setdefault('mobile', {})
                return d
        except Exception:
            pass
    return {'results': [], 'probes': {}, 'mobile': {}}


def save_probe(probe):
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)


def merge_results(probe):
    by = {r['name']: r for r in probe.get('results', [])}
    for r in RESULTS:
        by[r['name']] = r
    order = [r['name'] for r in probe.get('results', [])]
    for r in RESULTS:
        if r['name'] not in order:
            order.append(r['name'])
    probe['results'] = [by[n] for n in order]


def build_greatsword(gs):
    """양손 대검 전환 보조 컷 — 대기 · 달리기 · 기본 공격 3컷 가로 스트립"""
    from PIL import Image, ImageDraw, ImageFont
    if not gs or not gs.get('shots'):
        return None
    FONT = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf'
    f_cap = ImageFont.truetype(FONT, 20); f_small = ImageFont.truetype(FONT, 16)
    TILE = 460; PAD = 12
    W = PAD + (TILE + PAD) * 3; H = TILE + 78
    im = Image.new('RGB', (W, H), (18, 14, 11)); d = ImageDraw.Draw(im)
    labels = {'idle': '대기', 'run': '달리기', 'attack': '기본 공격'}
    for i, st in enumerate(('idle', 'run', 'attack')):
        sh = (gs.get('shots') or {}).get(st) or {}
        path = sh.get('shot')
        x0 = PAD + i * (TILE + PAD); y0 = PAD
        if path and os.path.exists(path):
            src = Image.open(path).convert('RGB')
            pos = sh.get('pos') or {}
            hx = pos.get('x', src.width // 2); hy = pos.get('y', int(src.height * 0.55))
            cw = 640
            left = max(0, min(src.width - cw, hx - cw // 2)); top = max(0, min(src.height - cw, hy - int(cw * 0.56)))
            im.paste(src.crop((left, top, left + cw, top + cw)).resize((TILE, TILE), Image.LANCZOS), (x0, y0))
        clip = ((sh.get('state') or {}).get('clip')) or '—'
        d.text((x0 + 2, y0 + TILE + 6), '양손 대검 · %s  %s' % (labels[st], clip), font=f_cap, fill=(246, 239, 226))
        d.text((x0 + 2, y0 + TILE + 32), 'act1.html · u_greatsword 장착 → greatsword 팩(Gs_)', font=f_small, fill=(230, 190, 117))
    im.save(GS_SHOT, optimize=True)
    print('greatsword shot →', GS_SHOT, flush=True)
    return GS_SHOT


ALL_STEPS = ['class:ranger', 'class:mage', 'class:rogue', 'class:warrior', 'greatsword',
             'mobile:ranger', 'mobile:mage', 'mobile:rogue', 'sheet']


def run():
    """단계별 실행 — 상자 부하(메모리·CPU) 때문에 한 단계씩 나눠 돌린다.
      python3 qa/capture_act1_class_motion.py                 전체(권장: 단계별로 여러 번 호출)
      python3 qa/capture_act1_class_motion.py class:ranger    한 직업만
      python3 qa/capture_act1_class_motion.py greatsword · mobile:mage · sheet
    결과는 /workspace/work/act1_class_motion_probe.json 에 누적된다."""
    steps = sys.argv[1:] or ALL_STEPS
    probe = load_probe()
    srv, port = start_server(REPO)
    base = 'http://127.0.0.1:%d' % port
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        for step in steps:
            kind, _, val = step.partition(':')
            for attempt in range(1, 4):   # 헤드리스 렌더러가 상자 메모리 압박으로 죽으면(Target crashed) 새 브라우저로 다시 시도
                try:
                    RESULTS.clear()
                    if kind == 'class':
                        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                        try:
                            probe['probes'][val] = run_class(browser, base, val, sheet=val in ('ranger', 'mage', 'rogue'))
                        finally:
                            browser.close()
                        merge_results(probe)
                    elif kind == 'greatsword':
                        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                        try:
                            probe['greatsword'] = run_greatsword(browser, base)
                        finally:
                            browser.close()
                        probe['results'] = [r for r in probe.get('results', []) if not r['name'].startswith('[대검]')]
                        merge_results(probe)
                    elif kind == 'mobile':
                        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                        try:
                            probe['mobile'][val] = run_mobile(browser, base, val)
                        finally:
                            browser.close()
                        merge_results(probe)
                    elif kind == 'sheet':
                        build_sheet(probe.get('probes') or {})
                        build_greatsword(probe.get('greatsword') or {})
                    save_probe(probe)
                    break
                except Exception as e:
                    print('STEP ATTEMPT FAILED', step, attempt, str(e)[:160], flush=True)
                    save_probe(probe)
                    if attempt >= 3:
                        import traceback; traceback.print_exc()
    srv.shutdown()
    res = probe.get('results', [])
    ok = sum(1 for r in res if r['ok']); bad = len(res) - ok
    print('\n════════ PASS %d / FAIL %d (total %d) ════════' % (ok, bad, len(res)), flush=True)
    print('probe → ' + PROBE_JSON, flush=True)
    return bad


if __name__ == '__main__':
    raise SystemExit(1 if run() else 0)
