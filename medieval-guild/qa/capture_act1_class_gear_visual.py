#!/usr/bin/env python3
"""타 직업 3종(궁수·마법사·도적) 전용 시작 외형·무기 3D + 마법사 투사체 고급화 — 본편 실화면 검증 캡처.

  python3 qa/capture_act1_class_gear_visual.py                 전체(권장: 단계별 여러 번 호출)
  python3 qa/capture_act1_class_gear_visual.py class:ranger    한 직업만
  python3 qa/capture_act1_class_gear_visual.py mobile:mage · sheet

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님 · 실기기 FPS/발열 측정 불가)
  A. 직업별 시작 외형·무기(act1_class_gear_visual.js)
     · 궁수=활(wpn-bow, 왼손)+화살통 · 마법사=지팡이(wpn-staff, 오른손) · 도적=쌍단검(wpn-dagger, 양손)
     · 직업 색 팔레트 · 전사 기본 장검 숨김 · 전사(warrior) 회귀 0(장검 그대로)
     · 무기 FX(glb_toolkit v2.4)가 직업 무기 루트에 붙는지 (활=활시위 · 지팡이=상단 오브 · 단검=dagger)
  B. 대기/이동/공격 3×3 실화면 시트 (1440×900)
  C. 가방 · 캐릭터 창 3D 미리보기 일치 — 같은 직업 외형·무기·본(손 소켓)이 미리보기 리그에도 붙는지 + 캡처
  D. 마법사 기본 공격 투사체 고급화 — 글로우 코어·트레일·피격 파문 실화면 + 카운터(hitfeelState.spellProjectile)
  E. 모바일 844×390 — 부착·공격 · 콘솔 에러 0 · pageerror 0

산출:
  /workspace/downloads/act1-3jobs-gear-visual-sheet.png   궁수·마법사·도적 대기/이동/공격 3×3 시트
  /workspace/downloads/act1-mage-projectile-v2.png        마법사 고급화 투사체 발사/비행/피격 확대
  /workspace/work/act1_class_gear_visual_probe.json       전체 측정 로그
"""
import functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536', '--mute-audio',
        '--disable-extensions', '--no-first-run', '--disable-background-networking', '--disable-sync']
DOWNLOADS = '/workspace/downloads'
PROBE_JSON = '/workspace/work/act1_class_gear_visual_probe.json'
SHOT_DIR = '/workspace/work/class_gear_qa/ingame_shots'
SHEET = os.path.join(DOWNLOADS, 'act1-3jobs-gear-visual-sheet.png')
PROJ_SHEET = os.path.join(DOWNLOADS, 'act1-mage-projectile-v2.png')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
os.makedirs(SHOT_DIR, exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 8.0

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
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:1200]})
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
  if (A.S && A.S.unlocked) A.S.unlocked.attack = true;
  return true;
}"""


def boot(pg, base, cls, gender='m', name='아셀'):
    pg.goto(base + URL_PATH + '?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, name), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=400)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=140000, polling=400)
    pg.wait_for_timeout(250)
    pg.evaluate(WAKE_SKIP_JS)
    try:
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=15000)
    except Exception:
        try:
            pg.evaluate(WAKE_SKIP_JS)
            pg.wait_for_timeout(600)
        except Exception:
            pass
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const A = window.A1; if (A.S) { A.S.unlocked.attack = true; A.S.mp = A.S.maxMp; } }")
    pg.wait_for_timeout(150)


def grant_heirloom(pg):
    """유품 획득(무기 자동 장착) — 실제 경로(forceQuest(0) = 오두막 상자 퀘스트 완료와 같은 처리). 실외로 나온 뒤 호출한다."""
    pg.evaluate("() => { const A = window.A1; if (A.forceQuest) A.forceQuest(0); if (A.S) { A.S.unlocked.attack = true; A.S.mp = A.S.maxMp; } }")
    pg.wait_for_timeout(400)


def leave_cabin(pg):
    for _ in range(5):
        if pg.evaluate("() => window.A1.debugState().mode") != 'indoor':
            break
        pg.evaluate("""() => { const A = window.A1, p = A.player, W = window.Act1Config.WORLD.cabin;
            if (A.openDoor) A.openDoor(); p.x = W.maxX - 0.25; p.z = W.door.z; A.setMoveVector(1, 0); }""")
        pg.wait_for_timeout(900)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(200)


def goto_plaza(pg, dx=-9.5, dz=3.0):
    pg.evaluate("""([dx, dz]) => { const A = window.A1; const W = window.Act1Config.WORLD; const pl = W.plaza || W.village;
        A.player.x = pl.x + dx; A.player.z = pl.z + dz; A.setMoveVector(0, 0); A.setCamYaw(0); A.setCamView(1); A.setCamDist(7); }""", [dx, dz])
    pg.wait_for_timeout(300)
    close_popups(pg)


def close_popups(pg):
    for _ in range(4):
        st = pg.evaluate("() => { const A = window.A1; if (A && A.dogState) return A.dogState(); return null; }")
        if not st or not st.get('meetOpen'):
            break
        pg.evaluate("() => { try { window.A1.dogMeetLater(); } catch (e) {} }")
        pg.wait_for_timeout(200)
    pg.wait_for_timeout(120)


def gear_state(pg):
    return pg.evaluate("() => (window.Act1ClassGearVisual ? window.Act1ClassGearVisual.state() : null)")


def wait_class_gear(pg, timeout_s=30, min_visible=1):
    """무기 .glb 로드·부착 완료까지 — 본편 리그(인스턴스 0)의 보이는 루트가 min_visible 이상."""
    t0 = time.time()
    st = None
    while time.time() - t0 < timeout_s:
        try:
            st = pg.evaluate("() => { const v = window.Act1ClassGearVisual; if (!v) return null; const s = v.state(); return s.instances[0] || null; }")
            if st and st.get('visibleRoots', 0) >= min_visible and st.get('attaches', 0) >= min_visible:
                return st
        except Exception:
            pass
        pg.wait_for_timeout(500)
    return st


def hero_screen(pg):
    return pg.evaluate("""() => { const A = window.A1, p = A.player, cam = window.Act1World.cam, T = window.THREE;
        if (!cam) return null; const v = new T.Vector3(p.x, (A.mode === 'outdoor' || A.mode === 'east') ? (p.group.position.y + 1.05) : 0.95, p.z).project(cam);
        return { x: Math.round((v.x * 0.5 + 0.5) * window.innerWidth), y: Math.round((-v.y * 0.5 + 0.5) * window.innerHeight), w: window.innerWidth, h: window.innerHeight }; }""")


def shoot(pg, name, clip=None):
    """스크린샷 — clip 이 있으면 그 영역만(히어로 중심 620×620 크롭을 미리 잘라 캡처 → 헤드리스 부하↓).
    페이지 뷰포트는 그대로 1440×900 이다."""
    path = os.path.join(SHOT_DIR, name)
    last = None
    for _ in range(4):
        try:
            if clip:
                pg.screenshot(path=path, timeout=120000, clip=clip, type='png')
            else:
                pg.screenshot(path=path, timeout=120000)
            return path
        except Exception as e:
            last = e
            pg.wait_for_timeout(800)
    print('   shoot failed:', name, last, flush=True)
    return None


def hero_clip(pos, size=620):
    if not pos:
        return None
    x = max(0, min(1440 - size, int(pos.get('x', 720)) - size // 2))
    y = max(0, min(900 - size, int(pos.get('y', 500)) - int(size * 0.54)))
    return {'x': x, 'y': y, 'width': size, 'height': size}


def rig_snap(pg):
    return pg.evaluate("""() => { const A = window.A1, p = A.player, rig = p.heroRig;
        const g = rig.gaitInfo ? rig.gaitInfo() : null; const cm = window.Act1ClassMotion.state();
        return { clip: rig.clip ? rig.clip() : null, oneShot: rig.isOneShot ? rig.isOneShot() : null, actionTs: rig.actionTimeScale ? rig.actionTimeScale() : null,
                 gait: g, pack: cm.pack, translated: cm.translated, cmClip: cm.clip, mode: A.mode, dead: !!A.S.dead, x: p.x, z: p.z,
                 weaponSpd: cm.weaponSpd, classId: cm.classId }; }""")


def settle(pg, timeout=3000):
    try:
        pg.wait_for_function("() => { const A = window.A1, p = A.player, rig = p.heroRig; return !!rig && !rig.isOneShot() && (p.iframeT || 0) <= 0 && A.S.dead !== true && (rig.clip() || '').indexOf('Idle') >= 0; }", timeout=timeout, polling=120)
    except Exception:
        pass


DRAFT_DIR = '/workspace/work/class_gear_qa'


def draft_path(cls):
    return os.path.join(DRAFT_DIR, 'draft_%s.json' % cls)


def load_draft(cls):
    try:
        with open(draft_path(cls), encoding='utf-8') as f:
            d = json.load(f)
        if isinstance(d, dict):
            d.setdefault('shots', {}); d.setdefault('previews', {})
            return d
    except Exception:
        pass
    return {'shots': {}, 'previews': {}}


def save_draft(cls, d):
    try:
        with open(draft_path(cls), 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False)
    except Exception:
        pass


def capture_states(pg, prefix, draft=None):
    draft = draft if draft is not None else load_draft(prefix)
    shots = draft.setdefault('shots', {'__cls': prefix})
    shots['__cls'] = prefix
    """대기 · 이동 · 기본 공격 3컷 — 3인칭 백뷰(dist 5.2)에서 카메라를 정면(camYaw 0 · player.yaw 0)으로."""
    T0 = time.time()
    close_popups(pg)
    pg.wait_for_timeout(600)
    print('   [t] cs start', flush=True)
    pg.evaluate("() => { const A = window.A1; A.setMoveVector(0, 0); A.setCamView(0); A.setCamDist(5.2); A.setCamYaw(0); A.player.yaw = 0; if (A.player.group) A.player.group.rotation.y = 0; }")
    print('   [t] cam set %.0fs' % (time.time() - T0), flush=True)
    pg.wait_for_timeout(900)
    close_popups(pg)
    if not (shots.get('idle') and shots['idle'].get('shot') and os.path.exists(shots['idle']['shot'])):
        print('   [t] idle snap %.0fs' % (time.time() - T0), flush=True)
        st = rig_snap(pg); pos = hero_screen(pg); cl = hero_clip(pos)
        shots['idle'] = {'shot': shoot(pg, prefix + '_idle.png', cl), 'state': st, 'pos': pos, 'clip': cl}
        print('   [t] idle shot %.0fs' % (time.time() - T0), flush=True)
        save_draft(prefix, draft)
    print('   [draft] idle ok', flush=True)
    if not (shots.get('run') and shots['run'].get('shot') and os.path.exists(shots['run']['shot'])):
        pg.evaluate("() => { const A = window.A1; A.setMoveVector(0, 1); }")
        pg.wait_for_timeout(650)
        st = rig_snap(pg); pos = hero_screen(pg); cl = hero_clip(pos)
        shots['run'] = {'shot': shoot(pg, prefix + '_run.png', cl), 'state': st, 'pos': pos, 'clip': cl}
        print('   [t] run shot %.0fs' % (time.time() - T0), flush=True)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(350)
        save_draft(prefix, draft)
    print('   [draft] run ok', flush=True)
    if not (shots.get('attack') and shots['attack'].get('shot') and os.path.exists(shots['attack']['shot'])):
        pg.evaluate("""() => { const A = window.A1; const pl = window.Act1Config.WORLD.plaza || window.Act1Config.WORLD.village;
            if (A.warp) A.warp(pl.x - 9.5, pl.z + 3.0);
            A.setCamYaw(0); A.player.yaw = 0; if (A.player.group) A.player.group.rotation.y = 0; A.qaResetCooldowns(); }""")
        pg.wait_for_timeout(450)
        pg.evaluate("() => { const A = window.A1; A.player.yaw = 0; if (A.player.group) A.player.group.rotation.y = 0; A.qaResetCooldowns(); if (A.S) { A.S.mp = A.S.maxMp; A.S.hp = A.S.maxHp; } A.pressAttack('light'); }")
        pg.evaluate("""() => { const A = window.A1;
            if (window.__cgHold) clearInterval(window.__cgHold);
            window.__cgHold = setInterval(() => { try { A.qaResetCooldowns(); if (A.S) A.S.mp = A.S.maxMp; A.pressAttack('light'); } catch (e) {} }, 460); }""")
        pg.wait_for_timeout(220)
        st = rig_snap(pg); pos = hero_screen(pg); cl = hero_clip(pos)
        shots['attack'] = {'shot': shoot(pg, prefix + '_attack.png', cl), 'state': st, 'pos': pos, 'clip': cl}
        print('   [t] attack shot %.0fs' % (time.time() - T0), flush=True)
        pg.evaluate("() => { if (window.__cgHold) clearInterval(window.__cgHold); window.__cgHold = null; window.A1.setMoveVector(0, 0); }")
        pg.wait_for_timeout(500)
        save_draft(prefix, draft)
    print('   [draft] attack ok', flush=True)
    return {k: v for k, v in shots.items() if k != '__cls'}


def capture_previews(pg, prefix, cls, draft=None):
    """캐릭터 창 · 가방 3D 미리보기 — 같은 직업 외형·무기가 미리보기 리그에도 붙는지. (1440×900)"""
    draft = draft if draft is not None else load_draft(prefix)
    pv = draft.setdefault('previews', {})
    out = pv
    pg.wait_for_timeout(300)
    close_popups(pg)
    pg.evaluate("""() => { const A = window.A1; const pl = window.Act1Config.WORLD.plaza || window.Act1Config.WORLD.village;
        if (A.warp) A.warp(pl.x - 9.5, pl.z + 3.0); A.setCamView(1); A.setCamYaw(0); A.setCamDist(7); A.setMoveVector(0, 0); }""")
    pg.wait_for_timeout(400)
    # ── 캐릭터 창 ──
    if out.get('charwin') and out['charwin'].get('shot') and os.path.exists(out['charwin']['shot']):
        print('   [draft] charwin skip', flush=True)
    else:
      try:
        pg.evaluate("() => { window.Act1CharWindow.open(); }")
        pg.wait_for_timeout(1200)
        for _ in range(40):
            info = pg.evaluate("() => window.Act1CharWindow.info()")
            inst = pg.evaluate("() => window.Act1ClassGearVisual.state().instances")
            cw = [i for i in inst if i.get('attached')][1] if len(inst) > 1 else None
            if info.get('state') == 'ready' and info.get('headReady') and cw and cw.get('visibleRoots', 0) >= 1:
                break
            pg.wait_for_timeout(500)
        pg.wait_for_timeout(600)
        out['charwin'] = {'shot': shoot(pg, prefix + '_charwin.png'), 'info': pg.evaluate("() => window.Act1CharWindow.info()"), 'gear': pg.evaluate("() => { const s = window.Act1ClassGearVisual.state().instances; return s[1] || null; }")}
        pg.evaluate("() => window.Act1CharWindow.close()")
        pg.wait_for_timeout(500)
        save_draft(prefix, draft)
      except Exception as e:
        out['charwin'] = {'error': str(e)[:300]}
    # ── 가방 ──
    if out.get('bag') and out['bag'].get('shot') and os.path.exists(out['bag']['shot']):
        print('   [draft] bag skip', flush=True)
    else:
      try:
        pg.evaluate("() => { const A = window.A1; if (A.openBag) A.openBag(); }")
        pg.wait_for_timeout(1200)
        for _ in range(40):
            info = pg.evaluate("() => window.Act1BagHeroPreview.info ? window.Act1BagHeroPreview.info() : null")
            inst = pg.evaluate("() => window.Act1ClassGearVisual.state().instances")
            bg = inst[2] if len(inst) > 2 else None
            if info and info.get('state') == 'ready' and info.get('headReady') and bg and bg.get('visibleRoots', 0) >= 1:
                break
            pg.wait_for_timeout(500)
        pg.wait_for_timeout(600)
        out['bag'] = {'shot': shoot(pg, prefix + '_bag.png'), 'info': pg.evaluate("() => window.Act1BagHeroPreview.info ? window.Act1BagHeroPreview.info() : null"), 'gear': pg.evaluate("() => { const s = window.Act1ClassGearVisual.state().instances; return s[2] || null; }")}
        pg.evaluate("() => { const A = window.A1; if (A.closeBag) A.closeBag(); }")
        pg.wait_for_timeout(500)
        save_draft(prefix, draft)
      except Exception as e:
        out['bag'] = {'error': str(e)[:300]}
    return out


def find_scene_obj(pg, names):
    return pg.evaluate("""(names) => { const sc = window.Act1World && window.Act1World.scene; if (!sc) return null;
        for (const n of names) { const o = sc.getObjectByName(n); if (o) return n; }
        const found = []; sc.traverse(o => { if (o.name && names.some(n => o.name.indexOf(n) === 0)) found.push(o.name); });
        return found.length ? found[0] : null; }""", names)


def proj_screen(pg, js_obj):
    """장면 안의 오브젝트 월드 좌표 → 화면 픽셀 + 카메라 거리."""
    return pg.evaluate("""(name) => { const sc = window.Act1World.scene, cam = window.Act1World.cam, T = window.THREE;
        let o = null; sc.traverse(x => { if (!o && x.name && x.name.indexOf(name) === 0) o = x; });
        if (!o) return null;
        const v = new T.Vector3(); o.getWorldPosition(v);
        const d = v.distanceTo(cam.position);
        const p = v.clone().project(cam);
        return { x: Math.round((p.x * 0.5 + 0.5) * window.innerWidth), y: Math.round((-p.y * 0.5 + 0.5) * window.innerHeight), dist: Math.round(d * 100) / 100, name: o.name }; }""", js_obj)


def mage_projectile_test(pg, prefix):
    """마법사 기본 공격 투사체 고급화 — 필드 몹에게 실제 발사 → 비행(글로우 코어 + 꼬리) · 피격(파문) 캡처 + 카운터.
    실화면 그대로 두고, rAF 프레임만 잠가(일시정지 후크) 비행·피격 순간을 캡처한다(게임 코드는 무수정)."""
    out = {}
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const A = window.A1; if (A.warp) A.warp(26, 4); A.setMoveVector(0, 0); }")
    pg.wait_for_timeout(1200)
    close_popups(pg)
    target = pg.evaluate("""() => { const A = window.A1, st = A.debugState(); const list = (st.ai && st.ai.mobs) || [];
        const me = st.playerPos; let best = null, bd = 1e9;
        for (const m of list) { if (m.state === 'dead') continue; const d = Math.hypot(m.x - me.x, m.z - me.z); if (d < bd) { bd = d; best = m; } }
        if (!best) return null;
        const dx = me.x - best.x, dz = me.z - best.z, dl = Math.hypot(dx, dz) || 1;
        A.warp(best.x + (dx / dl) * 7.5, best.z + (dz / dl) * 7.5);
        A.player.yaw = Math.atan2(best.x - A.player.x, best.z - A.player.z);
        if (A.player.group) A.player.group.rotation.y = A.player.yaw;
        A.setCamView(0); A.setCamYaw(A.player.yaw + Math.PI + 0.5); A.setCamDist(5.2);
        A.qaResetCooldowns(); if (A.S) { A.S.mp = A.S.maxMp; A.S.hp = A.S.maxHp; }
        return { id: best.aiId || best.type, x: best.x, z: best.z, dist: Math.round(bd * 100) / 100, hp: best.hp }; }""")
    out['target'] = target
    pg.wait_for_timeout(900)
    close_popups(pg)
    # rAF 일시정지 후크 — 비행 거리·피격 파문이 나타난 순간 게임 루프를 멈춘다
    pg.evaluate("""() => {
      if (!window.__cgOrigRAF) {
        window.__cgOrigRAF = window.requestAnimationFrame.bind(window);
        window.__cgQ = []; window.__cgPause = false;
        window.requestAnimationFrame = function (cb) { if (window.__cgPause) { window.__cgQ.push(cb); return 0; } return window.__cgOrigRAF(cb); };
      }
      window.__cgWatch = null;
      window.__cgStartWatch = function (mode, dist) {
        window.__cgPause = false;
        const w = window.__cgWatch = { mode: mode, dist: dist || 2.4, done: false };
        const orig = window.__cgOrigRAF;
        (function watch() {
          if (window.__cgWatch !== w || w.done) return;
          const sc = window.Act1World.scene, A = window.A1;
          if (mode === 'flight') {
            let o = null; sc.traverse(x => { if (!o && x.name === 'SpellProjectile_arcane') o = x; });
            if (o) { const d = Math.hypot(o.position.x - A.player.x, o.position.z - A.player.z); if (d >= w.dist) { w.done = true; window.__cgPause = true; return; } }
          } else if (mode === 'ripple') {
            let rp = null; sc.traverse(x => { if (!rp && x.name === 'SpellRipple') rp = x; });
            if (rp) { w.done = true; window.__cgPause = true; return; }
          }
          orig(watch);
        })();
      };
      window.__cgResume = function () { window.__cgPause = false; const q = window.__cgQ.splice(0); for (const cb of q) window.__cgOrigRAF(cb); return q.length; };
    }""")
    before = pg.evaluate("() => window.A1.hitfeelState().spellProjectile")
    # ── 비행 컷 ──
    pg.evaluate("""() => { window.__cgStartWatch('flight', 3.0); const A = window.A1; A.qaResetCooldowns(); if (A.S) A.S.mp = A.S.maxMp; A.pressAttack('light'); }""")
    for _ in range(100):
        try:
            if pg.evaluate("() => !!(window.__cgWatch && window.__cgWatch.done)"):
                break
        except Exception:
            pass
        pg.wait_for_timeout(40)
    out['flightPaused'] = pg.evaluate("() => window.__cgPause === true")
    flight = proj_screen(pg, 'SpellProjectile_arcane')
    out['flightPos'] = flight
    out['flightShot'] = shoot(pg, prefix + '_proj_flight.png')
    pg.evaluate("() => window.__cgResume()")
    pg.wait_for_timeout(250)
    # ── 피격 파문 컷 ──
    pg.evaluate("""() => { window.__cgStartWatch('ripple'); const A = window.A1; A.qaResetCooldowns(); if (A.S) A.S.mp = A.S.maxMp; A.pressAttack('light'); }""")
    for _ in range(100):
        try:
            if pg.evaluate("() => !!(window.__cgWatch && window.__cgWatch.done)"):
                break
        except Exception:
            pass
        pg.wait_for_timeout(40)
    out['ripplePaused'] = pg.evaluate("() => window.__cgPause === true")
    ripple = proj_screen(pg, 'SpellRipple')
    out['ripplePos'] = ripple
    out['rippleShot'] = shoot(pg, prefix + '_proj_ripple.png')
    pg.evaluate("() => window.__cgResume()")
    pg.wait_for_timeout(400)
    # ── 연사(카운터 누적 — 꼬리 파편·피격 파문) ──
    pg.evaluate("""() => { const A = window.A1; if (window.__pjHold) clearInterval(window.__pjHold);
        window.__pjHold = setInterval(() => { try { A.qaResetCooldowns(); if (A.S) A.S.mp = A.S.maxMp; A.pressAttack('light'); } catch (e) {} }, 420); }""")
    pg.wait_for_timeout(2600)
    pg.evaluate("() => { if (window.__pjHold) clearInterval(window.__pjHold); window.__pjHold = null; window.A1.setMoveVector(0, 0); }")
    pg.wait_for_timeout(400)
    after = pg.evaluate("() => window.A1.hitfeelState().spellProjectile")
    out['before'] = before
    out['after'] = after
    out['wfx'] = pg.evaluate("() => { const w = window.A1.weaponFxState ? window.A1.weaponFxState() : null; return w ? { attached: w.attached, active: w.active, type: w.type, element: w.element, error: w.error, rootBone: w.rootBone } : null; }")
    return out


def run_class(browser, base, cls, sheet=False):
    errs = []
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, has_touch=False)   # 데스크톱 1440×900 — 부팅부터 이 크기(헤드리스 SwiftShader 에서 리사이즈 크래시 회피)
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    probe = {'class': cls}
    T0 = time.time()
    boot(pg, base, cls)
    leave_cabin(pg)
    print('   [t] boot+leave %.0fs' % (time.time() - T0), flush=True)
    grant_heirloom(pg)
    print('   [t] grant %.0fs' % (time.time() - T0), flush=True)
    exp_weapon = {'ranger': 'wpn-bow', 'mage': 'wpn-staff', 'rogue': 'wpn-dagger', 'warrior': None}[cls]
    exp_style = 'warrior' if cls == 'warrior' else cls
    exp_vis = 0 if cls == 'warrior' else (2 if cls == 'ranger' else (2 if cls == 'rogue' else 1))
    cg0 = wait_class_gear(pg, 30, exp_vis if exp_vis > 0 else 0)
    hero = pg.evaluate("() => window.A1.debugState().hero")
    wfx = pg.evaluate("() => { const w = window.A1.weaponFxState ? window.A1.weaponFxState() : null; return w ? { attached: w.attached, active: w.active, type: w.type, element: w.element, rarity: w.rarity, error: w.error, rootBone: w.rootBone, weaponName: w.weaponName } : null; }")
    probe['boot'] = {'classGear': cg0, 'hero': hero, 'wfx': wfx}
    print('\n=== class=%s style=%s weaponKey=%s roots=%s wfx=%s' % (cls, (cg0 or {}).get('styleSet'), (cg0 or {}).get('weaponKey'), [(r['id'], r['visible'], r['parent']) for r in ((cg0 or {}).get('roots') or [])], wfx), flush=True)

    if cls == 'warrior':
        add('[%s] 전사 회귀 0 — 기본 장검 그대로(장검 표시 · classGear 개입 0)' % cls,
            bool(hero.get('swordVisible')) and (cg0 or {}).get('visibleRoots') == 0 and (cg0 or {}).get('modeSet') is False and (cg0 or {}).get('styleSet') == 'warrior',
            json.dumps({'swordVisible': hero.get('swordVisible'), 'style': (cg0 or {}).get('styleSet'), 'vis': (cg0 or {}).get('visibleRoots'), 'wfx': wfx}, ensure_ascii=False))
    else:
        roots = (cg0 or {}).get('roots') or []
        vis = [r for r in roots if r.get('visible')]
        ok = (cg0 or {}).get('weaponKey') == exp_weapon and (cg0 or {}).get('styleSet') == exp_style and (cg0 or {}).get('visibleRoots') == exp_vis and not hero.get('swordVisible') and (cg0 or {}).get('modeSet') is True
        add('[%s] 직업 외형·무기 부착 — %s · 색 %s · 장검 숨김 · 보이는 루트 %d' % (cls, exp_weapon, exp_style, exp_vis), ok,
            json.dumps({'vis': [(r['id'], r['parent']) for r in vis], 'swordVisible': hero.get('swordVisible'), 'style': (cg0 or {}).get('styleSet'), 'errors': (cg0 or {}).get('errors')}, ensure_ascii=False))
        if cls == 'ranger':
            add('[ranger] 화살통 등 부착 + 활은 왼손(DEF-handL)', (cg0 or {}).get('quiverOn') is True and any(r['id'].startswith('quiver') and r['parent'] == 'DEF-spine003' for r in vis) and any(r['id'].startswith('main') and r['parent'] == 'DEF-handL' for r in vis), json.dumps([(r['id'], r['parent']) for r in vis], ensure_ascii=False))
        if cls == 'mage':
            add('[mage] 지팡이 오른손(DEF-handR) 부착', any(r['id'].startswith('main') and r['parent'] == 'DEF-handR' for r in vis), json.dumps([(r['id'], r['parent']) for r in vis], ensure_ascii=False))
        if cls == 'rogue':
            add('[rogue] 쌍단검 양손 분리(DEF-handR · DEF-handL)', sorted(r['parent'] for r in vis) == ['DEF-handL', 'DEF-handR'], json.dumps([(r['id'], r['parent']) for r in vis], ensure_ascii=False))
        # 무기 FX — 직업 무기 루트에 붙는지(활=시위 · 지팡이=staff · 단검=dagger)
        exp_type = {'ranger': 'bow', 'mage': 'staff', 'rogue': 'dagger'}[cls]
        add('[%s] 무기 FX 가 직업 무기 루트에 부착 — type %s (오류 0)' % (cls, exp_type), bool(wfx) and wfx.get('attached') is True and not wfx.get('error') and wfx.get('type') == exp_type, json.dumps(wfx, ensure_ascii=False))

    # 마을 광장 → 3컷 캡처
    print('   [t] checks %.0fs' % (time.time() - T0), flush=True)
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=60000, polling=500)
    except Exception:
        pass
    goto_plaza(pg)
    print('   [t] plaza %.0fs' % (time.time() - T0), flush=True)
    settle(pg)
    if sheet:
        draft = load_draft(cls)
        probe['shots'] = capture_states(pg, cls, draft)
        for st in ('idle', 'run', 'attack'):
            s = (probe['shots'].get(st) or {}).get('state') or {}
            print('   shot', st, s.get('clip'), 'pos', (probe['shots'].get(st) or {}).get('pos'), flush=True)
        if cls == 'mage':
            probe['projectile'] = mage_projectile_test(pg, cls)
            pj = probe['projectile']
            af = pj.get('after') or {}
            add('[mage] 기본 공격이 고급화 투사체(arcane)를 발사 · 글로우 코어 + 꼬리 파편 생성', (af.get('fired') or 0) > 0 and (af.get('trails') or 0) >= 8 and pj.get('flightPos') is not None,
                json.dumps({'before': pj.get('before'), 'after': af, 'flight': pj.get('flightPos')}, ensure_ascii=False))
            add('[mage] 피격 시 마법 파문(확산 껍질 + 섬광 + 지면 링) 발생', (af.get('ripples') or 0) > 0 and pj.get('ripplePos') is not None,
                json.dumps({'ripples': af.get('ripples'), 'ripple': pj.get('ripplePos'), 'target': pj.get('target')}, ensure_ascii=False))
    add('[%s] 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
    probe['console_errors'] = errs
    ctx.close()
    return probe


def run_preview(browser, base, cls):
    """캐릭터 창 · 가방 3D 미리보기 일치 검증(별도 단계 — 한 번에 한 직업 + 두 미리보기)."""
    errs = []
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, has_touch=False)
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    probe = {'class': cls}
    exp_weapon = {'ranger': 'wpn-bow', 'mage': 'wpn-staff', 'rogue': 'wpn-dagger', 'warrior': None}[cls]
    exp_style = 'warrior' if cls == 'warrior' else cls
    exp_vis = 0 if cls == 'warrior' else (2 if cls in ('ranger', 'rogue') else 1)
    boot(pg, base, cls)
    leave_cabin(pg)
    grant_heirloom(pg)
    wait_class_gear(pg, 30, exp_vis if exp_vis > 0 else 0)
    pv = capture_previews(pg, cls, cls)
    probe['previews'] = pv
    cw = pv.get('charwin') or {}
    bg = pv.get('bag') or {}
    add('[%s] 캐릭터 창 3D 미리보기 일치(외형·무기·본)' % cls,
        bool(cw.get('gear')) and cw['gear'].get('activeClass') == cls and cw['gear'].get('weaponKey') == exp_weapon and cw['gear'].get('styleSet') == exp_style and (cls == 'warrior' or cw['gear'].get('visibleRoots', 0) >= 1) and not cw['gear'].get('errors'),
        json.dumps({'weaponKey': cw.get('gear', {}).get('weaponKey'), 'style': cw.get('gear', {}).get('styleSet'), 'vis': cw.get('gear', {}).get('visibleRoots'), 'roots': [(r['id'], r['parent']) for r in (cw.get('gear', {}).get('roots') or []) if r.get('visible')], 'state': (cw.get('info') or {}).get('state'), 'err': cw.get('error')}, ensure_ascii=False))
    add('[%s] 가방 3D 미리보기 일치(외형·무기·본)' % cls,
        bool(bg.get('gear')) and bg['gear'].get('activeClass') == cls and bg['gear'].get('weaponKey') == exp_weapon and bg['gear'].get('styleSet') == exp_style and (cls == 'warrior' or bg['gear'].get('visibleRoots', 0) >= 1) and not bg['gear'].get('errors'),
        json.dumps({'weaponKey': bg.get('gear', {}).get('weaponKey'), 'style': bg.get('gear', {}).get('styleSet'), 'vis': bg.get('gear', {}).get('visibleRoots'), 'roots': [(r['id'], r['parent']) for r in (bg.get('gear', {}).get('roots') or []) if r.get('visible')], 'state': (bg.get('info') or {}).get('state'), 'err': bg.get('error')}, ensure_ascii=False))
    add('[%s] 미리보기 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
    probe['console_errors'] = errs
    ctx.close()
    return probe


def run_mobile(browser, base, cls):
    errs = []
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True,
                              user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
    pg = ctx.new_page()
    pg.on('console', lambda m: on_console(errs, m))
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:240]))
    probe = {'class': cls}
    boot(pg, base, cls)
    leave_cabin(pg)
    grant_heirloom(pg)
    exp_vis = 2 if cls in ('ranger', 'rogue') else 1
    cg = wait_class_gear(pg, 30, exp_vis)
    hero = pg.evaluate("() => window.A1.debugState().hero")
    add('[모바일 844×390 %s] 직업 외형·무기 부착 — %s · 장검 숨김' % (cls, (cg or {}).get('weaponKey')),
        bool(cg) and (cg.get('visibleRoots') == exp_vis and cg.get('styleSet') == cls and not hero.get('swordVisible')), json.dumps({'vis': cg.get('visibleRoots') if cg else None, 'roots': [(r['id'], r['parent']) for r in ((cg or {}).get('roots') or []) if r.get('visible')], 'sword': hero.get('swordVisible')}, ensure_ascii=False))
    goto_plaza(pg)
    settle(pg)
    pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); if (A.S) { A.S.mp = A.S.maxMp; A.S.hp = A.S.maxHp; } A.pressAttack('light'); }")
    pg.wait_for_timeout(180)
    snap = rig_snap(pg)
    cm = pg.evaluate("() => window.A1.classMotionState()")
    exp = ((cm or {}).get('actions') or {}).get('cast' if cls in ('ranger', 'mage') else 'attack')
    add('[모바일 %s] 기본 공격 클립 재생 + 직업 모션 유지' % cls, snap.get('clip') == exp and snap.get('pack') == {'ranger': 'archer', 'mage': 'mage', 'rogue': 'rogue', 'warrior': 'knight'}[cls], json.dumps({'clip': snap.get('clip'), 'expected': exp, 'pack': snap.get('pack')}, ensure_ascii=False))
    probe['shot'] = shoot(pg, 'mobile_%s.png' % cls)
    add('[모바일 %s] 콘솔 에러 0 · pageerror 0' % cls, len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False))
    probe['console_errors'] = errs
    ctx.close()
    return probe


def build_sheet(probes):
    from PIL import Image, ImageDraw, ImageFont
    FONT = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf'
    FONTB = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf'
    f_title = ImageFont.truetype(FONTB, 34)
    f_head = ImageFont.truetype(FONT, 25)
    f_cap = ImageFont.truetype(FONT, 18)
    f_small = ImageFont.truetype(FONT, 15)
    TILE = 420; PAD = 16; HEAD = 148; COLW = TILE + PAD; ROWH = TILE + 62
    jobs = [('ranger', '궁수', '활(wpn-bow) + 화살통 · 숲녹', '#a8c37a'), ('mage', '마법사', '지팡이(wpn-staff) · 수정빛 청람', '#8fb4e8'), ('rogue', '도적', '쌍단검(wpn-dagger) · 어두운 색', '#d08a7a')]
    states = [('idle', '대기'), ('run', '이동'), ('attack', '기본 공격')]
    W = PAD + COLW * 3; H = HEAD + ROWH * 3 + PAD
    sheet = Image.new('RGB', (W, H), (18, 14, 11)); d = ImageDraw.Draw(sheet)
    d.text((PAD + 6, 16), '《꺼져가는 등불의 순례》 1막 — 직업별 전용 시작 외형·무기 (궁수 · 마법사 · 도적)', font=f_title, fill=(230, 190, 117))
    d.text((PAD + 6, 62), '본편 act1.html 실화면 · 아버지의 유품(직업 무기) 장착 · 헤드리스 Chromium 1440×900 (실기기 iPhone FPS·발열 측정 불가)', font=f_small, fill=(184, 168, 144))
    for ci, (key, label, sub, col) in enumerate(jobs):
        d.text((PAD + ci * COLW + 6, HEAD - 42), '%s' % label, font=f_head, fill=col)
        d.text((PAD + ci * COLW + 10 + f_head.getlength(label), HEAD - 34), sub, font=f_small, fill=(184, 168, 144))
    for ri, (st, stLabel) in enumerate(states):
        for ci, (key, label, sub, col) in enumerate(jobs):
            p = probes.get(key) or {}
            shot = ((p.get('shots') or {}).get(st) or {})
            path = shot.get('shot')
            x0 = PAD + ci * COLW + PAD // 2; y0 = HEAD + ri * ROWH + 4
            if path and os.path.exists(path):
                im = Image.open(path).convert('RGB')
                if shot.get('clip') or max(im.size) <= 620:
                    tile = im.resize((TILE, TILE), Image.LANCZOS)
                else:
                    hp = shot.get('pos') or {}
                    hx = hp.get('x', im.width // 2); hy = hp.get('y', int(im.height * 0.52))
                    cw = 620
                    left = max(0, min(im.width - cw, hx - cw // 2)); top = max(0, min(im.height - cw, hy - int(cw * 0.54)))
                    tile = im.crop((left, top, left + cw, top + cw)).resize((TILE, TILE), Image.LANCZOS)
                sheet.paste(tile, (x0, y0))
            d.rectangle([x0, y0, x0 + TILE, y0 + TILE], outline=(70, 56, 40), width=1)
            s = shot.get('state') or {}
            clip = s.get('clip') or '—'
            g = s.get('gait') or {}
            extra = ''
            if st == 'run' and g.get('timeScale'):
                extra = '×%s (nat %.2f · ratio %.2f)' % (('%.2f' % g.get('timeScale')), g.get('natSpeed') or 0, g.get('ratio') or 0)
            d.text((x0 + 3, y0 + TILE + 5), '%s · %s' % (stLabel, clip), font=f_cap, fill=(246, 239, 226))
            if extra:
                d.text((x0 + 3, y0 + TILE + 28), extra, font=f_small, fill=(230, 190, 117))
    sheet.save(SHEET, optimize=True)
    print('sheet →', SHEET, sheet.size, flush=True)
    return SHEET


def build_proj_sheet(mage_probe):
    from PIL import Image, ImageDraw, ImageFont
    if not mage_probe:
        return None
    pj = mage_probe.get('projectile') or {}
    FONT = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf'
    FONTB = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf'
    f_title = ImageFont.truetype(FONTB, 30); f_cap = ImageFont.truetype(FONT, 19); f_small = ImageFont.truetype(FONT, 15)
    TILE = 460; PAD = 14
    cuts = [('flightShot', pj.get('flightPos'), '발사 · 비행 — 속성 글로우 코어(3층 광휘) + 회전 수정 파편'), ('rippleShot', pj.get('ripplePos'), '명중 — 작은 마법 파문(확산 껍질 + 순간 섬광 + 지면 링)')]
    W = PAD + (TILE + PAD) * len(cuts); H = 104 + TILE + 74
    im = Image.new('RGB', (W, H), (18, 14, 11)); d = ImageDraw.Draw(im)
    d.text((PAD + 4, 14), '마법사 기본 공격 투사체 고급화 — 비전 탄환(arcane) v2', font=f_title, fill=(230, 190, 117))
    af = pj.get('after') or {}
    d.text((PAD + 4, 58), 'act1.html 실화면 · 발사 %s · 꼬리 파편 %s · 피격 파문 %s · 확대 크롭 (헤드리스 Chromium 1440×900 · 실기기 FPS/발열 측정 불가)' % (af.get('fired'), af.get('trails'), af.get('ripples')), font=f_small, fill=(184, 168, 144))
    for i, (key, pos, cap) in enumerate(cuts):
        path = pj.get(key)
        x0 = PAD + i * (TILE + PAD); y0 = 98
        if path and os.path.exists(path):
            src = Image.open(path).convert('RGB')
            if pos:
                cw = 300
                left = max(0, min(src.width - cw, int(pos.get('x', src.width // 2)) - cw // 2)); top = max(0, min(src.height - cw, int(pos.get('y', src.height // 2)) - cw // 2))
                crop = src.crop((left, top, left + cw, top + cw)).resize((TILE, TILE), Image.LANCZOS)
            else:
                cw = 620; left = max(0, src.width // 2 - cw // 2); top = max(0, src.height // 2 - cw // 2)
                crop = src.crop((left, top, left + cw, top + cw)).resize((TILE, TILE), Image.LANCZOS)
            im.paste(crop, (x0, y0))
        d.rectangle([x0, y0, x0 + TILE, y0 + TILE], outline=(70, 56, 40), width=1)
        d.text((x0 + 2, y0 + TILE + 6), cap, font=f_cap, fill=(246, 239, 226))
    im.save(PROJ_SHEET, optimize=True)
    print('projectile sheet →', PROJ_SHEET, im.size, flush=True)
    return PROJ_SHEET


ALL_STEPS = ['class:ranger', 'class:mage', 'class:rogue', 'class:warrior', 'preview:ranger', 'preview:mage', 'preview:rogue', 'preview:warrior', 'mobile:ranger', 'mobile:mage', 'mobile:rogue', 'sheet']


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
    order = [r['name'] for r in probe.get('results', [])]
    for r in RESULTS:
        by[r['name']] = r
        if r['name'] not in order:
            order.append(r['name'])
    probe['results'] = [by[n] for n in order]


def run():
    steps = sys.argv[1:] or ALL_STEPS
    probe = load_probe()
    srv, port = start_server(REPO)
    base = 'http://127.0.0.1:%d' % port
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        for step in steps:
            kind, _, val = step.partition(':')
            for attempt in range(1, 5):
                try:
                    RESULTS.clear()
                    if kind == 'class':
                        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                        try:
                            probe['probes'][val] = run_class(browser, base, val, sheet=val in ('ranger', 'mage', 'rogue'))
                        finally:
                            browser.close()
                        probe['results'] = [r for r in probe.get('results', []) if ('[%s]' % val) not in r['name'] and ('[모바일 %s]' % val) not in r['name']]
                        merge_results(probe)
                    elif kind == 'preview':
                        browser = pw.chromium.launch(executable_path=CHROME, args=ARGS, headless=True)
                        try:
                            pv = run_preview(browser, base, val)
                        finally:
                            browser.close()
                        pr = probe.setdefault('previews', {})
                        pr[val] = pv
                        probe['results'] = [r for r in probe.get('results', []) if not (r['name'].startswith('[%s]' % val) and ('미리보기' in r['name']))]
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
                        build_proj_sheet((probe.get('probes') or {}).get('mage') or {})
                    save_probe(probe)
                    break
                except Exception as e:
                    print('STEP ATTEMPT FAILED', step, attempt, str(e)[:200], flush=True)
                    save_probe(probe)
                    if attempt >= 4:
                        import traceback; traceback.print_exc()
    srv.shutdown()
    res = probe.get('results', [])
    ok = sum(1 for r in res if r['ok']); bad = len(res) - ok
    print('\n════════ PASS %d / FAIL %d (total %d) ════════' % (ok, bad, len(res)), flush=True)
    print('probe → ' + PROBE_JSON, flush=True)
    return bad


if __name__ == '__main__':
    raise SystemExit(1 if run() else 0)
