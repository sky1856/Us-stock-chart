#!/usr/bin/env python3
"""act1.html — 2026-12-28 #64 1막 스킬 이펙트·타격감(흔들림 0)·음향 업그레이드 검증·캡처.

  박지훈 님 확정 규칙 (#64):
    · 화면 흔들림(screen shake) = 0! · 카메라 완전 고정(줌 펀치 0)
    · 방향성 검기 궤적(Shader 크레센트) + 속성별 충격파 링/파편(불꽃·서리·번개·독기·성광·강철)
    · 찰나 역경직(hit-stop): 약타 30ms · 강타/스킬 50ms · 치명타 60ms · 필살기 70ms
    · 맞은 몹만 hit wobble(0.12s 떨림·찌그러짐·타격 방향 반동) + 짧은 흰 플래시(80ms)
    · 치명타 금색 데미지 팝업(크게 · '치명타' 라벨)
    · 3단 타격음 whoosh → thud → clang + 연타 피치 변주 + 무기별(검/대검/활/마법/도적)·속성별 변주

  산출:
    /workspace/downloads/act1-hitfeel-vfx-desktop.png   1440×900 — 치명타 금색 팝업 + 검기 궤적 + 속성 충격파/파편
    /workspace/downloads/act1-hitfeel-vfx-mobile.png     844×390 — 모바일(노치) 같은 순간
    /workspace/work/act1_hitfeel_vfx_64_probe.json        실측 프로브
"""
import functools, http.server, json, os, socketserver, threading, time, re

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-64')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536',
        '--disable-background-networking', '--disable-sync', '--no-first-run', '--mute-audio', '--disable-extensions']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = '/workspace/work/wt-act1-64-hitfeel'
MG = os.path.join(ROOT, 'medieval-guild')
PROBE_PATH = os.path.join(WORK, 'act1_hitfeel_vfx_64_probe.json')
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
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:520], flush=True)
    try:
        with open(PROBE_PATH, 'w', encoding='utf-8') as f:
            json.dump({'results': RESULTS, 'elapsed': round(time.time() - _T0, 1)}, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def wait_js(pg, expr, timeout, label='wait'):
    """Playwright wait_for_function 대신 파이썬 폴링 — 페이지 내 예외·전환 중 오류에 끊기지 않는다"""
    t0 = time.time(); last = None
    while time.time() - t0 < timeout:
        try:
            last = pg.evaluate("() => { try { return !!(" + expr + "); } catch (e) { return 'ERR:' + String(e && (e.message || e)); } }")
        except Exception as e:
            print('[%s] evaluate error: %s' % (label, str(e)[:140]), flush=True)
            raise
        if last is True:
            return True
        time.sleep(0.3)
    print('[%s] TIMEOUT after %ds — last=%s' % (label, timeout, str(last)[:200]), flush=True)
    return False


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:260])


HELPERS_JS = r"""
() => {
  window.__qaSleep = (ms) => new Promise(r => setTimeout(r, ms));
  window.__qaPlace = (near) => {
    const A = window.A1, p = A.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
    const list = window.__qaMobs || [];
    const set = (m, dx, dz) => { if (!m) return; m.hp = m.maxHp; m.state = 'idle'; m.stunT = 1e9; m.pendingDmgT = 0; m.deadT = 0; m.group.position.x = p.x + dx; m.group.position.z = p.z + dz; if (m.group.scale) m.group.scale.setScalar(1); };
    set(list[0], near || 1.8, 0.05); set(list[1], 9.0, 1.0);
    if (A.aimNearest) A.aimNearest();
  };
  window.__qaSample = (trigger, ms, minAfter) => new Promise(resolve => {
    const A = window.A1, cam = window.Act1World.cam;
    const h0 = A.hitfeelState();
    const baseHits = h0.hits, baseSlow = h0.hitstop.slowFrames;
    let cam0 = null;
    const mobs = window.__qaMobs || [];
    let camMax = 0, maxOff = 0, minSy = 9, maxFlash = 0, activeSeen = 0, hitAt = -1, slowSeen = 0, maxFlashPeak = 0, framesAfter = 0, critDom = null, mobAfterHit = null;
    const needAfter = (minAfter == null ? 10 : minAfter);
    const t0 = performance.now();
    trigger();
    function tick() {
      const dt = performance.now() - t0;
      const h = A.hitfeelState();
      if (!cam0) cam0 = { x: cam.position.x, y: cam.position.y, z: cam.position.z, fov: cam.fov };
      const dx = cam.position.x - cam0.x, dy = cam.position.y - cam0.y, dz = cam.position.z - cam0.z, df = cam.fov - cam0.fov;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + Math.abs(df);
      if (d > camMax) camMax = d;
      if (h.hits > baseHits) { if (hitAt < 0) { hitAt = Math.round(dt); mobAfterHit = mobs[0] ? A.mobHitState(mobs[0].aiId) : null; } framesAfter++; }
      if (h.hitstop.slowFrames > baseSlow) slowSeen++;
      for (const m of mobs) {
        const st = A.mobHitState(m.aiId);
        if (!st) continue;
        if (st.wobbleState && st.wobbleState.active) {
          const o = Math.hypot(st.bodyOffset[0], st.bodyOffset[1]);
          if (o > maxOff) maxOff = o;
          if (st.bodyScaleY < minSy) minSy = st.bodyScaleY;
        }
        if (st.wobbleActive) activeSeen++;
        if (st.flashT > maxFlash) maxFlash = st.flashT;
        if (st.flashPeak > maxFlashPeak) maxFlashPeak = st.flashPeak;
      }
      if (!critDom && window.__qaCritDom) { const cd = window.__qaCritDom(); if (cd) critDom = cd; }
      const doneFrames = hitAt >= 0 ? framesAfter >= needAfter : dt >= 25000;
      if (dt < ms || !doneFrames) requestAnimationFrame(tick);
      else resolve({ hitAt: hitAt, framesAfter: framesAfter, camMax: Math.round(camMax * 1e6) / 1e6, maxOffset: Math.round(maxOff * 1000) / 1000, minScaleY: Math.round(minSy * 1000) / 1000, maxFlashT: Math.round(maxFlash * 1000) / 1000, maxFlashPeak: maxFlashPeak, wobbleActiveSeen: activeSeen, slowSeen: slowSeen, critDom: critDom, mobAfterHit: mobAfterHit, state: A.hitfeelState(), mob: (mobs[0] ? A.mobHitState(mobs[0].aiId) : null), mob2: (mobs[1] ? A.mobHitState(mobs[1].aiId) : null) });
    }
    requestAnimationFrame(tick);
  });
  window.__qaCritDom = () => {
    const e = document.querySelector('.a1-dmg.crit');
    if (!e) return null;
    const cs = getComputedStyle(e), bs = getComputedStyle(e, '::before');
    return { text: e.textContent, cls: e.className, dataCrit: e.getAttribute('data-crit'), dataKind: e.getAttribute('data-kind'), color: cs.color, fontSize: cs.fontSize, fontWeight: cs.fontWeight, anim: cs.animationName, beforeContent: bs.content, beforeColor: bs.color, rect: (() => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })() };
  };
  return true;
}
"""


def boot_desktop(pg, base, cls='warrior'):
    pg.goto(base + '/act1.html?class=%s&gender=m&name=%%EC%%95%%84%%EC%%85%%B8&a1time=day&a1preload=0' % cls, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=240000, polling=300)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
    pg.wait_for_timeout(300)
    stage('wake-done')
    if os.environ.get('FAKE_EAST') == '1':
        # 경량 로직 검증 — 오두막 밖(마을·동쪽 사냥터) 대용량 3D 모듈을 로드하지 않고 전투 존 상태만 동쪽으로 전환(평지 y=0)
        r = pg.evaluate("() => { try { const A = window.A1, W = window.Act1World; A.forceQuest(0); if (!A.S.unlocked.attack) { A.S.unlocked.attack = true; A.updateHud(); } if (window.Act1Audio && window.Act1Audio.setMuted) window.Act1Audio.setMuted(true); A.mode = 'east'; W.groundY = function () { return 0; }; const p = A.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2; A.setCamYaw(0.62); A.setCamDist(11.5); return { mode: A.mode, pos: [p.x, p.z] }; } catch (e) { return { err: String(e && (e.stack || e.message) || e) }; } }")
        print('fake-east-in-cabin:', r, flush=True)
        pg.wait_for_timeout(800)
        stage('fake-east-ready')
        return
    # QA 지름길 — 상자 회상 시네마(느린 소프트 렌더)를 건너뛰고 유품·기본 공격 해금 + 문 열고 마을로
    pg.evaluate("() => { const A = window.A1; A.forceQuest(0); if (!A.S.unlocked.attack) { A.S.unlocked.attack = true; A.updateHud(); } A.openDoor(); A.warp(2.6, 1.45); }")
    pg.wait_for_timeout(250)
    stage('heirloom-got')
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    if not wait_js(pg, "window.A1.debugState().mode === 'outdoor'", 90000, 'exit-outdoor'):
        print('EXIT-DOOR STATE:', pg.evaluate("() => { let ds = null, dse = null; try { const d = A1.debugState(); ds = { mode: d.mode, pos: d.playerPos, frames: d.frames, lock: d.loopLock, opening: d.opening && d.opening.phase }; } catch (e) { dse = String(e && (e.stack || e.message) || e).slice(0, 500); } return { mode: A1.mode, ds: ds, dse: dse, mv: A1.joyInfo().moveVec }; }"), flush=True)
        raise RuntimeError('exit door timeout')
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(500)
    stage('outdoor')


def go_east(pg):
    if os.environ.get('FAKE_EAST') == '1':
        stage('east-ready-fake')
        return
    ok = False
    for _ in range(240):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
        if ok:
            break
        pg.wait_for_timeout(500)
    print('zoneTravel accepted:', ok, flush=True)
    if not wait_js(pg, "window.A1.debugState().mode === 'east'", 150000, 'mode-east'):
        raise RuntimeError('east mode timeout')
    stage('mode-east')
    wait_js(pg, "window.A1.zoneState().east.ready === true", 60000, 'east-ready')
    wait_js(pg, "window.A1.debugState().ai.mobs.filter(m => m.zone === 'east').length >= 4", 30000, 'east-mobs')
    pg.wait_for_timeout(500)
    stage('east-ready')


def setup_arena(pg):
    pg.evaluate("""() => {
      const A = window.A1;
      if (!A.S.unlocked.skillBook) { A.showSkillBookNow(); A.closeSkillBookNow(true); }
      if (!A.S.unlocked.ult) { A.showRelicNow(); A.closeRelicNow(); }
      A.S.qaNoExp = true; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp;
      const p = A.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
      A.setCamYaw(0.62); A.setCamDist(11.5); A.qaResetCooldowns();
      window.__qaCritOld = A.S.crit; A.S.crit = 0;
    }""")
    pg.wait_for_timeout(700)
    sp = pg.evaluate("""() => {
      const p = window.A1.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
      const a = window.A1.spawnMob('dog', p.x + 1.9, p.z, 'east', 'young_wolf');
      const b = window.A1.spawnMob('dog', p.x + 9.0, p.z + 1.0, 'east', 'young_wolf');
      if (a) { a.maxHp = 6000; a.hp = 6000; }
      if (b) { b.maxHp = 6000; b.hp = 6000; }
      window.__qaMobs = [a, b];
      window.__qaGaugeOld = window.A1.S.ultGauge;
      return { spawned: [!!a, !!b], ids: [a && a.aiId, b && b.aiId], x: p.x, z: p.z };
    }""")
    pg.wait_for_timeout(350)
    return sp


def static_checks():
    src = open(os.path.join(MG, 'src', 'act1', 'act1_combat.js'), encoding='utf-8').read()
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    no_shake = ('addShake(' not in src) and ('zoomPunch(' not in src) and ('HF.shakeCount++' not in src)
    add('source-no-screen-shake-call', no_shake, 'addShake=%d zoomPunch=%d HF.shakeCount++=%d' % (src.count('addShake('), src.count('zoomPunch('), src.count('HF.shakeCount++')))
    has_vals = all(s in src for s in ['light: 0.030', 'heavy: 0.050', 'skill: 0.050', 'crit: 0.060', 'ult: 0.070', 'SLASH_FS', 'crescentShader', 'tickMobWobble', 'hfPlayWhoosh', 'hfPlayImpact', 'hfPlayClang', 'hfNextPitch'])
    add('source-hitfeel-implementation-present', has_vals, 'hitstop 30/50/50/60/70 · shader slash · wobble · 3-layer audio · pitch')
    crit_css = ('.a1-dmg.crit{color:#ffe07a' in html) and ('치명타' in html) and ('a1critHalo' in html) and ('act1_combat.js?v=18' in html)
    add('source-crit-gold-css-and-cache-bust', crit_css, 'crit gold #ffe07a · label 치명타 · halo · combat v18')


def run_warrior(pg, probe, errs):
    base_cfg = pg.evaluate("() => window.A1.hitfeelConfig()")
    probe['config'] = base_cfg
    ok_cfg = (base_cfg['hitstopMs'] == {'light': 30, 'heavy': 50, 'skill': 50, 'crit': 60, 'ult': 70} and
              set(['steel', 'fire', 'frost', 'lightning', 'poison', 'holy']).issubset(set(base_cfg['elements'].keys())) and
              base_cfg['wobbleMs'] == 120 and base_cfg['flashMs'] == 80 and base_cfg['shakeAmp'] == 0 and base_cfg['zoomAmt'] == 0 and
              base_cfg['skillElements'].get('fireburst') == 'fire' and base_cfg['skillElements'].get('frostnova') == 'frost' and
              base_cfg['skillElements'].get('shadowcombo') == 'poison' and base_cfg['skillElements'].get('piercing') == 'lightning')
    add('64-config-hitstop-elements', ok_cfg, json.dumps({'hitstopMs': base_cfg['hitstopMs'], 'els': list(base_cfg['elements'].keys()), 'wobbleMs': base_cfg['wobbleMs'], 'shakeAmp': base_cfg['shakeAmp'], 'zoomAmt': base_cfg['zoomAmt']}, ensure_ascii=False))

    sh0 = pg.evaluate("() => window.A1.hitfeelState()")
    # ── 1) 평타(비치명) — hit-stop 30ms · wobble 120ms · flash 80ms · steel 파편/충격파 · whoosh+thud ──
    s1 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaPlace(); A.S.crit = 0; A.qaResetCooldowns(); A.pressAttack('light'); }, 90, 10)")
    probe['light'] = s1
    st = s1['state']
    lh = st['lastHit']
    add('64-light-hitstop-30ms', lh['kind'] == 'light' and lh['crit'] is False and lh['hitstopMs'] == 30 and st['hitstop']['events'] >= sh0['hitstop']['events'] + 1 and st['hitstop']['slowFrames'] >= sh0['hitstop']['slowFrames'] + 1 and s1['slowSeen'] >= 1,
        'lastHit=%s · events=%d→%d · slowFrames=%d→%d' % (json.dumps(lh), sh0['hitstop']['events'], st['hitstop']['events'], sh0['hitstop']['slowFrames'], st['hitstop']['slowFrames']))
    add('64-light-hit-wobble-only-mob-0.12s', lh.get('wobbleMs') == 120 and s1['wobbleActiveSeen'] >= 1 and s1['maxOffset'] > 0.005 and s1['minScaleY'] < 0.999 and s1['maxFlashT'] > 0 and s1['maxFlashPeak'] == 0.9,
        'wobbleActiveSeen=%d maxOffset=%.3f minScaleY=%.3f maxFlashT=%.3f peak=%s' % (s1['wobbleActiveSeen'], s1['maxOffset'], s1['minScaleY'], s1['maxFlashT'], s1['maxFlashPeak']))
    mob_after = pg.evaluate("() => ({ a: window.A1.mobHitState(window.__qaMobs[0].aiId), b: window.A1.mobHitState(window.__qaMobs[1].aiId) })")
    probe['mob_after_light'] = mob_after
    add('64-wobble-restores-after-0.12s', mob_after['a']['wobbleActive'] is False and abs(mob_after['a']['bodyOffset'][0]) < 0.001 and abs(mob_after['a']['bodyOffset'][1]) < 0.001 and abs(mob_after['a']['bodyScaleY'] - 1) < 0.001 and mob_after['a']['bodyOffset'] == [0, 0] and mob_after['a']['flashMats'] == 0,
        'after=%s' % json.dumps(mob_after['a'], ensure_ascii=False)[:260])
    add('64-flash-isolated-to-hit-mob', mob_after['b']['flashT'] == 0 and mob_after['b']['flashMats'] == 0 and mob_after['b']['wobbleActive'] is False,
        'other mob flashT=%s wobble=%s (must be 0/False)' % (mob_after['b']['flashT'], mob_after['b']['wobbleActive']))
    add('64-light-vfx-slash-shockwave-particles', st['vfx']['slashes'] >= sh0['vfx']['slashes'] + 1 and st['vfx']['shockwaves'] >= sh0['vfx']['shockwaves'] + 1 and st['vfx']['particles'] >= sh0['vfx']['particles'] + 8 and (st['vfx']['byElement'].get('steel', 0) >= sh0['vfx']['byElement'].get('steel', 0) + 1) and lh.get('element') == 'steel',
        'slashes=%d→%d shockwaves=%d→%d particles=%d→%d byEl=%s lastVfx=%s' % (sh0['vfx']['slashes'], st['vfx']['slashes'], sh0['vfx']['shockwaves'], st['vfx']['shockwaves'], sh0['vfx']['particles'], st['vfx']['particles'], st['vfx']['byElement'], json.dumps(st['vfx']['last'], ensure_ascii=False)[:140]))
    sf = st['sfx']
    add('64-light-sfx-whoosh-thud-sword-steel', sf['stages']['whoosh'] >= sh0['sfx']['stages']['whoosh'] + 1 and sf['stages']['thud'] >= sh0['sfx']['stages']['thud'] + 1 and sf['detail'].get('whoosh:sword:steel', 0) >= 1 and sf['detail'].get('thud:sword:steel', 0) >= 1 and sf['byFamily'].get('sword', 0) >= 1,
        'stages=%s detail=%s byFamily=%s lastDetail=%s' % (json.dumps(sf['stages']), json.dumps(sf['detail'], ensure_ascii=False), json.dumps(sf['byFamily']), json.dumps(sf['lastDetail'], ensure_ascii=False)))
    add('64-camera-shake-zero-light', s1['camMax'] == 0 and st['shake']['amp'] == 0 and st['shake']['count'] == 0 and st['shake']['fixed'] is True,
        'camMaxDelta=%s shake=%s' % (s1['camMax'], json.dumps(st['shake'])))

    # ── 2) 연타 피치 변주 — 4연속 평타 ──
    for i in range(4):
        pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaPlace(); A.S.crit = 0; A.qaResetCooldowns(); A.pressAttack('light'); }, 40, 1)")
    p2 = pg.evaluate("() => { const h = window.A1.hitfeelState(); return { pitchLog: h.sfx.pitchLog, combo: h.sfx.combo, counts: h.sfx.counts, detail: h.sfx.detail }; }")
    probe['pitch_combo'] = p2
    pl = p2['pitchLog']
    add('64-sfx-pitch-varies-on-combo', len(pl) >= 6 and len(set(pl[-6:])) >= 3 and p2['combo'] >= 2 and p2['counts'].get('hit', 0) >= 5,
        'pitchLog(last6)=%s · combo=%s · hits=%s' % (pl[-6:], p2['combo'], p2['counts'].get('hit')))
    # ── 3) 치명타 — hit-stop 60ms · 금색 팝업 · clang · 1.15 flash ──
    s3 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaPlace(); A.S.crit = 1; A.qaResetCooldowns(); A.pressAttack('light'); }, 90, 10)")
    crit_dom = s3.get('critDom')
    probe['crit'] = {'sample': {k: s3[k] for k in ('camMax', 'maxOffset', 'minScaleY', 'maxFlashT', 'maxFlashPeak', 'wobbleActiveSeen', 'slowSeen')}, 'lastHit': s3['state']['lastHit'], 'sfx': s3['state']['sfx'], 'dom': crit_dom}
    c3 = s3['state']
    add('64-crit-hitstop-60ms-and-clang', c3['lastHit']['crit'] is True and c3['lastHit']['hitstopMs'] == 60 and c3['sfx']['stages']['clang'] >= 1 and c3['sfx']['detail'].get('clang:sword:steel', 0) >= 1 and s3['maxFlashPeak'] == 1.15,
        'lastHit=%s stages=%s detail=%s' % (json.dumps(c3['lastHit']), json.dumps(c3['sfx']['stages']), json.dumps({k: v for k, v in c3['sfx']['detail'].items() if 'clang' in k}, ensure_ascii=False)))
    ok_dom = (crit_dom is not None and crit_dom['anim'] == 'a1dmgCrit' and crit_dom['color'] == 'rgb(255, 224, 122)' and crit_dom['fontWeight'] == '900' and float(crit_dom['fontSize'].replace('px', '')) >= 27 and '치명타' in crit_dom['beforeContent'] and crit_dom['dataKind'] == 'crit' and crit_dom['dataCrit'] == '1')
    add('64-crit-gold-popup-large-label', ok_dom, json.dumps(crit_dom, ensure_ascii=False))
    add('64-camera-shake-zero-crit', s3['camMax'] == 0 and c3['shake']['amp'] == 0, 'camMaxDelta=%s shake=%s' % (s3['camMax'], json.dumps(c3['shake'])))
    # ── 4) 강공격 — hit-stop 50ms ──
    s4 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaPlace(); A.S.crit = 0; A.qaResetCooldowns(); A.pressAttack('heavy'); }, 80, 3)")
    probe['heavy'] = {'hitAt': s4['hitAt'], 'camMax': s4['camMax'], 'lastHit': s4['state']['lastHit'], 'maxOffset': s4['maxOffset'], 'minScaleY': s4['minScaleY']}
    add('64-heavy-hitstop-50ms-wobble', s4['state']['lastHit']['kind'] == 'heavy' and s4['state']['lastHit']['hitstopMs'] == 50 and s4['maxOffset'] > 0.005 and s4['camMax'] == 0,
        'lastHit=%s hitAt=%sms camMax=%s maxOffset=%.3f minScaleY=%.3f' % (json.dumps(s4['state']['lastHit']), s4['hitAt'], s4['camMax'], s4['maxOffset'], s4['minScaleY']))
    # ── 5) 주력 스킬(회전 베기 AOE) — hit-stop 50ms · 속성 충격파 링(steel) ──
    s5 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaPlace(); A.S.crit = 0; A.S.mp = A.S.maxMp; A.qaResetCooldowns(); A.pressSkill(1); }, 80, 3)")
    probe['skill1'] = {'hitAt': s5['hitAt'], 'camMax': s5['camMax'], 'lastHit': s5['state']['lastHit'], 'vfx': s5['state']['vfx'], 'sfx': s5['state']['sfx']}
    sh5 = s5['state']
    add('64-skill-hitstop-50ms-element-ring', sh5['lastHit']['kind'] == 'skill' and sh5['lastHit']['hitstopMs'] == 50 and sh5['lastHit']['element'] == 'steel' and sh5['vfx']['byElement'].get('steel', 0) >= 1 and s5['camMax'] == 0,
        'lastHit=%s lastVfx=%s camMax=%s' % (json.dumps(sh5['lastHit']), json.dumps(sh5['vfx']['last'], ensure_ascii=False)[:200], s5['camMax']))
    # ── 6) 필살기 — hit-stop 70ms · 카메라 고정(줌 0) · holy ──
    s6 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaPlace(); A.S.crit = 0; A.qaSetUltGauge(100); A.pressSkill(3); }, 80, 3)")
    probe['ult'] = {'hitAt': s6['hitAt'], 'camMax': s6['camMax'], 'lastHit': s6['state']['lastHit'], 'zoom': s6['state']['zoom'], 'shake': s6['state']['shake'], 'vfx': s6['state']['vfx'], 'sfx': s6['state']['sfx']}
    sh6 = s6['state']
    add('64-ult-hitstop-70ms-holy-camera-fixed', sh6['lastHit']['kind'] == 'ult' and sh6['lastHit']['hitstopMs'] == 70 and sh6['lastHit']['element'] == 'holy' and s6['camMax'] == 0 and sh6['zoom']['count'] == 0 and sh6['zoom']['lastAmt'] == 0 and sh6['zoom']['fixed'] is True and sh6['shake']['amp'] == 0,
        'lastHit=%s camMax=%s zoom=%s shake=%s' % (json.dumps(sh6['lastHit']), s6['camMax'], json.dumps(sh6['zoom']), json.dumps(sh6['shake'])))
    pg.evaluate("() => { window.A1.qaSetUltGauge(0); }")

    # ── 7) 속성별 VFX 팔레트 — 실제 소환 함수 경로로 6속성 색·형태 구분 검증 ──
    pal = pg.evaluate("""async () => {
      const A = window.A1, sc = window.Act1World.scene, T = window.THREE;
      const out = {};
      for (const el of ['steel', 'fire', 'frost', 'lightning', 'poison', 'holy']) {
        window.__qaPlace(1.6); A.player.yaw = Math.PI / 2;
        A.qaTestVfx(el, 'skill');
        const sl = sc.children.filter(o => o.name === 'slashFx').pop();
        const ring = sc.children.filter(o => o.name === 'HitShockwave').pop();
        const shapes = {};
        sc.children.forEach(o => { if (o.isMesh && o.geometry && o.material && o.material.color && o.material.color.getHexString && o.material.blending === T.AdditiveBlending && o.name !== 'slashFx' && o.name !== 'HitShockwave' && o.name !== 'UltBeamOuter' && o.name !== 'UltBeamCore' && o.name !== 'UltGroundGlow') { const g = o.geometry.type + ':' + (o.geometry.parameters ? (o.geometry.parameters.radiusTop || o.geometry.parameters.radius || o.geometry.parameters.width || '' ) : ''); shapes[g] = '#' + o.material.color.getHexString(); } });
        out[el] = { slashType: sl ? sl.material.type : null, slashColorA: sl ? '#' + sl.material.uniforms.uColorA.value.getHexString() : null, slashColorB: sl ? '#' + sl.material.uniforms.uColorB.value.getHexString() : null, slashStyle: A.lastSlashFx && A.lastSlashFx.style, ringName: ring ? ring.name : null, ringColor: ring ? '#' + ring.material.color.getHexString() : null, shapes: shapes, lastVfx: A.hitfeelState().vfx.last };
      }
      return out;
    }""")
    probe['vfx_elements'] = pal
    cfg_el = base_cfg['elements']
    ok_pal = True
    details = []
    for el in ['steel', 'fire', 'frost', 'lightning', 'poison', 'holy']:
        d = pal.get(el) or {}
        want_ring = cfg_el[el]['ring']
        want_a = cfg_el[el]['main']
        cols = set(d.get('shapes', {}).values())
        has_col = any(c in cols for c in [cfg_el[el]['main'], cfg_el[el]['hot'], cfg_el[el]['dark']])
        lastv = d.get('lastVfx') or {}
        good = (d.get('slashType') == 'ShaderMaterial' and d.get('slashStyle') == 'crescentShader' and d.get('slashColorA') == want_a and d.get('ringName') == 'HitShockwave' and d.get('ringColor') == want_ring and lastv.get('color') == want_a and lastv.get('hot') == cfg_el[el]['hot'] and has_col)
        if not good:
            ok_pal = False
        details.append('%s:%s/%s/%s' % (el, d.get('slashColorA'), d.get('ringColor'), list(cols)[:3]))
    add('64-element-vfx-6-palettes-shader-ring-particles', ok_pal, ' | '.join(details))
    ring_colors = set((pal.get(el) or {}).get('ringColor') for el in ['steel', 'fire', 'frost', 'lightning', 'poison', 'holy'])
    shape_types = set()
    for el in ['steel', 'fire', 'frost', 'lightning', 'poison', 'holy']:
        for k in (pal.get(el) or {}).get('shapes', {}):
            shape_types.add(k.split(':')[0])
    add('64-element-vfx-distinct-rings-and-shapes', len(ring_colors) >= 6 and len(shape_types) >= 4, 'ringColors=%s shapes=%s' % (sorted(ring_colors), sorted(shape_types)))

    # ── 8) 전체 카메라 고정 — 공격 종합 후 상태 재확인 ──
    fin = pg.evaluate("() => window.A1.hitfeelState()")
    add('64-final-state-shake-zoom-zero', fin['shake']['count'] == 0 and fin['shake']['amp'] == 0 and fin['zoom']['count'] == 0 and fin['cameraFixed'] is True and fin['hitstop']['events'] >= 8,
        'shake=%s zoom=%s hitstopEvents=%d wobbles=%d slashes=%d shockwaves=%d particles=%d' % (json.dumps(fin['shake']), json.dumps(fin['zoom']), fin['hitstop']['events'], fin['wobble']['count'], fin['vfx']['slashes'], fin['vfx']['shockwaves'], fin['vfx']['particles']))
    probe['final'] = {k: fin[k] for k in ('hitstop', 'wobble', 'vfx', 'sfx', 'shake', 'zoom', 'hits', 'crits', 'flash')}
    add('64-console-errors-zero-warrior', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:320])
    return fin


def shoot(pg, path, crit_state_js):
    pg.evaluate("""(cssSel) => {
      if (!window.__qaST) window.__qaST = window.setTimeout;
      window.setTimeout = function (fn, ms) { return window.__qaST(fn, ms === 1280 ? 9000 : ms); };
      let st = document.getElementById('qaSlowCrit64');
      if (!st) { st = document.createElement('style'); st.id = 'qaSlowCrit64'; st.textContent = '.a1-dmg.crit{animation-duration:9s !important}.a1-dmg.crit::after{animation-duration:9s !important}'; document.head.appendChild(st); }
    }""", '.a1-dmg.crit')
    # 몹을 시야 앞으로 정렬 — 카메라가 보는 방향(+X 쪽)에 두 마리
    pg.evaluate("""() => {
      const A = window.A1, p = A.player;
      A.S.crit = 1; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.qaResetCooldowns();
      const m = window.__qaMobs[0];
      if (m && m.state !== 'dead') { m.group.position.x = p.x + 1.75; m.group.position.z = p.z + 0.15; m.hp = Math.max(200, m.maxHp); m.state = 'idle'; window.__qaMobs[1].group.position.x = p.x + 2.7; window.__qaMobs[1].group.position.z = p.z - 0.65; window.__qaMobs[1].hp = Math.max(200, window.__qaMobs[1].maxHp); window.__qaMobs[1].state = 'idle'; }
      p.yaw = Math.PI / 2; if (p.group) p.group.rotation.y = p.yaw;
      A.aimNearest();
    }""")
    pg.wait_for_timeout(200)
    base = pg.evaluate("() => window.A1.hitfeelState().hits")
    pg.evaluate("() => { window.__shotBase = window.A1.hitfeelState().hits; window.__A1_TIME_SCALE = 0.42; const A = window.A1; A.S.crit = 1; A.aimNearest(); A.pressAttack('light'); }")
    cond = "(() => { const A = window.A1, sc = window.Act1World.scene; if (A.hitfeelState().hits <= window.__shotBase) return false; const sl = sc.children.filter(o => o.name === 'slashFx').pop(); if (!sl || !sl.material || !sl.material.uniforms || !sl.material.uniforms.uProg) return false; const u = sl.material.uniforms.uProg.value; return u >= 0.30 && u <= 0.85; })()"
    if not wait_js(pg, cond, 120000, 'shot-freeze'):
        pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
    pg.wait_for_timeout(120)
    shot_state = pg.evaluate("""() => { const A = window.A1; const h = A.hitfeelState(); const sc = window.Act1World.scene;
      const sl = sc.children.filter(o => o.name === 'slashFx').pop(); const rings = sc.children.filter(o => o.name === 'HitShockwave' || o.name === 'ShockwaveRing').length;
      const sp = sc.children.filter(o => o.isMesh && o.material && o.material.blending === window.THREE.AdditiveBlending && o.name !== 'slashFx' && o.name !== 'HitShockwave' && o.name !== 'ShockwaveRing' && o.name !== 'UltBeamOuter' && o.name !== 'UltBeamCore').length;
      return { hits: h.hits, lastHit: h.lastHit, slashUProg: sl ? Math.round(sl.material.uniforms.uProg.value * 1000) / 1000 : null, rings: rings, fxActive: h.fxActive, dmgCrit: window.__qaCritDom(), particles: sp };
    }""")
    pg.screenshot(path=path, timeout=120000)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; const A = window.A1; if (window.__qaCritOld != null) A.S.crit = window.__qaCritOld; }")
    pg.wait_for_timeout(300)
    return shot_state


def run_mage(base, br, probe_mage):
    """실제 mage 클래스 — fireburst(불꽃) · frostnova(서리) · 기본기 번개 실경로 확인."""
    ctx = br.new_context(viewport={'width': 1024, 'height': 600}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: on_console(errs, m))
    try:
        boot_desktop(pg, base, 'mage')
        pg.evaluate(HELPERS_JS)
        go_east(pg)
        pg.evaluate("""() => {
          const A = window.A1;
          if (!A.S.unlocked.skillBook) { A.showSkillBookNow(); A.closeSkillBookNow(true); }
          if (!A.S.unlocked.ult) { A.showRelicNow(); A.closeRelicNow(); }
          A.S.qaNoExp = true; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.S.crit = 0;
          const p = A.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2; A.setCamYaw(0.62); A.setCamDist(11.5); A.qaResetCooldowns();
        }""")
        pg.wait_for_timeout(700)
        sp = pg.evaluate("""() => {
          const p = window.A1.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
          const a = window.A1.spawnMob('dog', p.x + 3.4, p.z, 'east', 'young_wolf');
          const b = window.A1.spawnMob('dog', p.x + 3.9, p.z + 0.8, 'east', 'young_wolf');
          if (a) { a.maxHp = 6000; a.hp = 6000; }
          if (b) { b.maxHp = 6000; b.hp = 6000; }
          window.__qaMobs = [a, b];
          return { ids: [a && a.aiId, b && b.aiId] };
        }""")
        pg.wait_for_timeout(300)
        pg.evaluate("""() => {
          window.__qaMagePlace = () => { const A = window.A1, p = A.player; p.x = 34.5; p.z = 1.5; p.yaw = Math.PI / 2;
            const a = window.__qaMobs[0], b = window.__qaMobs[1];
            if (a) { a.hp = a.maxHp; a.state = 'idle'; a.stunT = 1e9; a.pendingDmgT = 0; a.group.position.x = p.x + 3.2; a.group.position.z = p.z; }
            if (b) { b.hp = b.maxHp; b.state = 'idle'; b.stunT = 1e9; b.pendingDmgT = 0; b.group.position.x = p.x + 3.7; b.group.position.z = p.z + 0.8; }
            if (A.aimNearest) A.aimNearest(); };
          window.__qaMagePlace();
        }""")
        # 기본 공격 — 마법(대지팡이) 기본기 = 번개 파편
        m0 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaMagePlace(); A.S.crit = 0; A.qaResetCooldowns(); A.pressAttack('light'); }, 1100, 12)")
        # 화염 폭발 (skill1)
        pg.wait_for_timeout(200)
        m1 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaMagePlace(); A.S.crit = 0; A.S.mp = A.S.maxMp; A.qaResetCooldowns(); A.pressSkill(1); }, 1300, 12)")
        # 서리 파동 (skill2)
        pg.wait_for_timeout(200)
        m2 = pg.evaluate("() => window.__qaSample(() => { const A = window.A1; window.__qaMagePlace(); A.S.crit = 0; A.S.mp = A.S.maxMp; A.qaResetCooldowns(); A.pressSkill(2); }, 800, 12)")
        res = {'basic': {'lastHit': m0['state']['lastHit'], 'vfx': m0['state']['vfx']['last'], 'sfx': m0['state']['sfx']['lastDetail'], 'camMax': m0['camMax']},
               'fire': {'lastHit': m1['state']['lastHit'], 'vfx': m1['state']['vfx']['last'], 'sfx': m1['state']['sfx']['lastDetail'], 'camMax': m1['camMax'], 'detail': m1['state']['sfx']['detail']},
               'frost': {'lastHit': m2['state']['lastHit'], 'vfx': m2['state']['vfx']['last'], 'sfx': m2['state']['sfx']['lastDetail'], 'camMax': m2['camMax'], 'detail': m2['state']['sfx']['detail']}}
        probe_mage.update(res)
        add('64-mage-basic-lightning', res['basic']['lastHit'] and res['basic']['lastHit'].get('element') == 'lightning' and res['basic']['sfx'] and res['basic']['sfx']['family'] == 'magic' and res['basic']['sfx']['element'] == 'lightning' and res['basic']['camMax'] == 0,
            json.dumps(res['basic'], ensure_ascii=False)[:420])
        add('64-mage-fireburst-fire', res['fire']['lastHit'] and res['fire']['lastHit'].get('element') == 'fire' and res['fire']['vfx'] and res['fire']['vfx'].get('element') == 'fire' and res['fire']['detail'].get('thud:magic:fire', 0) >= 1 and res['fire']['camMax'] == 0,
            json.dumps(res['fire'], ensure_ascii=False)[:420])
        add('64-mage-frostnova-frost', res['frost']['lastHit'] and res['frost']['lastHit'].get('element') == 'frost' and res['frost']['vfx'] and res['frost']['vfx'].get('element') == 'frost' and res['frost']['detail'].get('thud:magic:frost', 0) >= 1 and res['frost']['camMax'] == 0,
            json.dumps(res['frost'], ensure_ascii=False)[:420])
        add('64-console-errors-zero-mage', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:320])
    except Exception as e:
        probe_mage['error'] = str(e)[:500]
        add('64-mage-real-skill-path', False, 'exception: ' + str(e)[:400])
    finally:
        try: ctx.close()
        except Exception: pass


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    static_checks()
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 400, 'height': 225}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: on_console(errs, m))
        stage('goto')
        try:
            boot_desktop(pg, base, 'warrior')
        except Exception as be:
            print('BOOT FAIL:', str(be)[:200], 'errs=', errs[:6], flush=True)
            try:
                print('STATE:', pg.evaluate("() => ({ a1: !!window.A1, booted: window.A1 && window.A1.booted, err: window.A1 && window.A1._bootError, wait: window.A1 && window.A1.bootWait ? window.A1.bootWait() : null })"), flush=True)
            except Exception as e2:
                print('STATE ERR:', str(e2)[:200], flush=True)
            raise
        pg.evaluate(HELPERS_JS)
        stage('go-east')
        go_east(pg)
        stage('arena')
        sp = setup_arena(pg)
        probe['arena'] = sp
        add('64-arena-mobs-spawned', sp['spawned'] == [True, True], json.dumps(sp))
        stage('warrior-tests')
        # 렌더 비용 제거 — 로직·계측 테스트는 CPU 루프만 돌도록 renderer.render 를 잠시 스텁(카메라 행렬은 갱신)
        pg.evaluate("() => { const w = window.Act1World; if (!window.__qaRender) { window.__qaRender = w.renderer.render; w.renderer.render = function () { try { w.cam.updateMatrixWorld(true); w.scene.updateMatrixWorld(true); } catch (e) {} }; } }")
        run_warrior(pg, probe, errs)
        # 모바일 844×390 레이아웃 검사(노치) — 렌더 복원 후 DOM 배치만 확인
        pg.evaluate("() => { if (window.__qaRender) { window.Act1World.renderer.render = window.__qaRender; } }")
        pg.set_viewport_size({'width': 844, 'height': 390})
        pg.evaluate("() => { const rs = document.documentElement.style; rs.setProperty('--safe-left', '59px'); rs.setProperty('--safe-right', '59px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', '21px'); window.dispatchEvent(new Event('resize')); try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(900)
        lay = pg.evaluate("() => window.A1.checkLayout()")
        probe['mobile_layout'] = lay
        add('64-mobile-844x390-layout-no-overlap', lay['overlaps'] == [] and lay['outOfViewport'] == [] and lay['centerClear'] is True,
            'overlaps=%s oov=%s coverage=%.3f' % (lay['overlaps'], lay['outOfViewport'], lay['coverage']))
        if os.environ.get('SKIP_SHOTS') != '1':
            stage('shots-desktop')
            pg.set_viewport_size({'width': 1440, 'height': 900})
            pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
            pg.wait_for_timeout(1800)
            shot_d = shoot(pg, os.path.join(DOWNLOADS, 'act1-hitfeel-vfx-desktop.png'), None)
            probe['shot_desktop'] = shot_d
            add('64-shot-desktop-crit-popup-and-slash-frozen', shot_d['dmgCrit'] is not None and shot_d['slashUProg'] is not None and shot_d['rings'] >= 1 and shot_d['particles'] >= 6,
                json.dumps(shot_d, ensure_ascii=False)[:420])
            stage('shots-mobile')
            pg.set_viewport_size({'width': 844, 'height': 390})
            pg.evaluate("() => { const rs = document.documentElement.style; rs.setProperty('--safe-left', '59px'); rs.setProperty('--safe-right', '59px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', '21px'); window.dispatchEvent(new Event('resize')); try { window.A1.layoutHud(); } catch (e) {} }")
            pg.wait_for_timeout(900)
            shot_m = shoot(pg, os.path.join(DOWNLOADS, 'act1-hitfeel-vfx-mobile.png'), None)
            probe['shot_mobile'] = shot_m
            add('64-shot-mobile-crit-popup-and-slash-frozen', shot_m['dmgCrit'] is not None and shot_m['slashUProg'] is not None and shot_m['rings'] >= 1 and shot_m['particles'] >= 6,
                json.dumps(shot_m, ensure_ascii=False)[:300])
            pg.evaluate("() => { const st = document.getElementById('qaSlowCrit64'); if (st) st.remove(); if (window.__qaST) window.setTimeout = window.__qaST; document.querySelectorAll('.a1-dmg.crit').forEach(n => n.remove()); }")
        ctx.close()

        if os.environ.get('SKIP_MAGE') != '1':
            stage('mage-page')
            probe_mage = {}
            run_mage(base, br, probe_mage)
            probe['mage'] = probe_mage
        br.close()
    errs_all = len(errs)
    passed = sum(1 for r in RESULTS if r['ok']); total = len(RESULTS)
    print('\n==== #64 RESULT %d/%d PASS · elapsed %.1fs ====' % (passed, total, time.time() - _T0), flush=True)
    probe['summary'] = {'passed': passed, 'total': total, 'results': RESULTS}
    with open(PROBE_PATH, 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    return 0 if passed == total else 1


if __name__ == '__main__':
    raise SystemExit(main())
