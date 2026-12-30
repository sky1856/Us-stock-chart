#!/usr/bin/env python3
"""1막 실기기(IMG_3649, iPhone 가로 844×390) 4건 핫픽스 검증 — 2026-12-31.

  python3 qa/test_act1_hotfix_4items.py

박지훈 님이 실제 iPhone 에서 짚은 1막 버그 4건을 헤드리스 Chromium(SwiftShader)으로 검증한다.

  ① 여신 초코 하반신 과노출 — 허리 아래 드레스가 하얗게 날아가던 문제
     · 원인: 카메라를 향한 가산(Additive) 스프라이트 후광이 허리 높이(y=height*0.55) 평면에 떠서,
       그 평면보다 먼 치마에는 가산 빛이 덧씌워지고(카메라에 가까운 상반신은 몸체가 가려 정상) 허리에서 딱 잘린 듯 과노출.
     · 수정: 후광을 지면에 눕힌 가산 Plane(rotation.x=-π/2, y=0.022)으로 교체 — 치마·몸체는 깊이 판정으로 그대로 가려진다.
     · 검증: 성소 씬그래프(스프라이트 0 · 지면 Plane · 가산 · depthWrite false) + 실화면 픽셀(후광 on/off 치마 휘도 차 ≤ 8 · 과노출 흰 픽셀 0).
  ② 촌장집 입장 클로즈업 건너뜀
     · 문 자동 출입 검은 페이드가 걷힌 뒤(!DOOR_AUTO.fade.active)에만 startChiefMeet('enter') 시작(예약 → onDoorFadeEnd).
     · advanceChiefMeet dt 클램프(프레임당 최대 0.05s) — 1.5s 스파이크를 넣어도 1.15s 줌인이 1~2프레임에 날아가지 않는다.
     · 진입/대화 시작 직후 0.4s(+줌인 'in' 구간) 터치 관통 가드 — chiefDlgAdvance/chiefDlgSkip 무시(단 src==='qa' 명시 호출은 예외).
  ③ 상단 글자 겹침 — 《등불의 가호》 1줄 토스트가 강아지 배지·가호 링·[📷 2/3] 알약·퀘스트 박스와 겹치거나 바짝 붙던 문제
     · placeToastHost 가 토스트 실제 폭을 상단 HUD 요소 rect 와 대조해 겹치면 그 아래(여백 6px)로 내려 앉힌다.
     · 검증: 844×390 · 1280×720 에서 토스트 ↔ 상단 아이콘/퀘스트 박스 겹침 0 · 최소 여백 ≥ 2px.
  ④ 양손 핀치/클로즈 시 왼쪽 이동 조이스틱 오작동
     · 활성 포인터/손가락 ≥ 2 즉시 joystick 숨김 + 이동 입력 0 + 제스처 락(모든 손가락이 떼질 때까지 + 260ms 쿨다운).
     · 검증: 포인터 이벤트(2손가락 → 1손가락 → 다시 2 → 0) + CDP 실제 2손가락 터치 시퀀스.

★ 한계: 실기기 iPhone 최종 확인 · FPS · 발열은 헤드리스로 측정하지 않는다(SwiftShader 검증 완료).
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-hotfix4')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright
from PIL import Image

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024', '--mute-audio']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
OUT_DIR = os.environ.get('QA_HOTFIX4_OUT', '/workspace/work/act1_hotfix4_shots')
PROBE_JSON = os.environ.get('QA_HOTFIX4_PROBE', '/workspace/work/act1_hotfix4_probe.json')
os.makedirs(OUT_DIR, exist_ok=True)
URL_TAIL = '?class=warrior&gender=m&name=%EC%95%84%EC%84%B8&a1time=day&v3dscale=0.25&v3dquality=low&a1preload=0'
RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:1400]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:460], flush=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 15.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server():
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d' % srv.server_address[1]


def new_page(br, base, vw, vh, mobile):
    kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=2 if mobile else 1, user_agent=MOBILE_UA if mobile else DESKTOP_UA)
    if mobile:
        kw.update(has_touch=True, is_mobile=True)
    ctx = br.new_context(**kw)
    pg = ctx.new_page(); pg.set_default_timeout(120000)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
    pg.goto(base + '/medieval-guild/act1.html' + URL_TAIL, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    return ctx, pg, errs


def rect_overlap(a, b):
    return not (a['right'] <= b['left'] or b['right'] <= a['left'] or a['bottom'] <= b['top'] or b['bottom'] <= a['top'])


def gap_between(a, b):
    """두 rect 사이 최소 간격(px). 겹치면 음수."""
    dx = max(a['left'] - b['right'], b['left'] - a['right'])
    dy = max(a['top'] - b['bottom'], b['top'] - a['bottom'])
    return max(dx, dy)


def wait_no_toast(pg, timeout=12000):
    pg.wait_for_function("() => !document.querySelector('#a1Toast .a1-toast')", timeout=timeout, polling=100)


def wait_toast_text(pg, sub, timeout=14000):
    pg.wait_for_function("""(s) => { const d = document.querySelector('#a1Toast .a1-toast'); if (!d) return false;
      const cs = getComputedStyle(d); return d.textContent.indexOf(s) >= 0 && !d.classList.contains('is-out') && (parseFloat(cs.opacity || '0') || 0) > 0.9; }""",
        arg=sub, timeout=timeout, polling=100)
    pg.wait_for_timeout(380)   # a1toastIn(.2s) 완료 여유


# ══════════════════════════════════════════════════════════════ ① 여신 하반신 과노출
def section_goddess(pg, probe):
    pg.evaluate("""() => {
      window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1;
      A1.skipWake('qa');
      if (!A1.S.quest[0].done) A1.forceQuest(0);
      if (A1.S.quest[1] && !A1.S.quest[1].done) A1.forceQuest(1);   /* 빛기둥 → 여신 강림 트리거 */
      try { A1.dogAdopt('kongi', '공이'); } catch (e) {}
      A1.openDoor();
    }""")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=150)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const m = document.getElementById('dkMeet'); if (m && !m.classList.contains('dk-hidden')) { const b = document.getElementById('dkMeetLater'); if (b) b.click(); } }")
    pg.evaluate("() => { A1.warp(1.0, 0.9); }")
    pg.wait_for_function("() => A1.goddessShrine().awakened === true", timeout=90000, polling=150)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { try { A1.closeRelicNow(); } catch (e) {} }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const m = document.getElementById('dkMeet'); if (m && !m.classList.contains('dk-hidden')) { const b = document.getElementById('dkMeetLater'); if (b) b.click(); } }")
    pg.wait_for_function("() => A1.goddessShrine().glbLoaded === true", timeout=60000, polling=150)
    # 성소 앞 고정 카메라(여신 전신 클로즈업)
    pg.evaluate("""() => { const p = window.A1.player; p.x = 2.5; p.z = 1.4; p.yaw = Math.atan2(4.0 - 2.5, 0.35 - 1.4);
      A1.setCamView(1); A1.setCamYaw(-0.62); A1.setCamDist(8.0); A1.forceVillageRender && A1.forceVillageRender(); }""")
    pg.wait_for_timeout(1800)
    pg.evaluate("() => { A1.forceVillageRender && A1.forceVillageRender(); }")
    pg.wait_for_timeout(900)

    sg = pg.evaluate("""() => {
      const G = window.Act1World.goddess3d, W = window.Act1World, C = window.Act1Config.GODDESS;
      let visibleSprites = 0, meshes = 0;
      if (G.grp) G.grp.traverse(o => { if (o.isSprite && o.visible) visibleSprites++; if (o.isMesh && o.visible) meshes++; });
      const a = G.aura, m = a && a.material;
      const cam = W.camera; cam.updateMatrixWorld(true);
      const V3 = cam.position.constructor;
      const gy = W.groundY ? W.groundY(C.x, C.z) : 0;
      const pr = (x, y, z) => { const v = new V3(x, y, z).project(cam); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; };
      const mid = pr(C.x, gy + 0.55, C.z), edge = pr(C.x + 0.5, gy + 0.55, C.z), top = pr(C.x, gy + 1.1, C.z);
      const halfW = Math.abs(edge.x - mid.x) * 0.62;   /* 0.31m 반폭 */
      return {
        awake: !!G.awakened, figVisible: !!(G.fig && G.fig.visible), meshes, visibleSprites,
        aura: a ? { isSprite: !!a.isSprite, isMesh: !!a.isMesh, name: a.name || '', rotX: Math.round(a.rotation.x * 1000) / 1000,
          posY: Math.round(a.position.y * 1000) / 1000, blending: m.blending, additive: m.blending === 2, depthWrite: !!m.depthWrite,
          depthTest: !!m.depthTest, visible: !!a.visible, opacity: Math.round(m.opacity * 100) / 100, hasMap: !!m.map } : null,
        box: { x0: Math.round(mid.x - halfW), x1: Math.round(mid.x + halfW), y0: Math.round(top.y), y1: Math.round(mid.y + Math.abs(mid.y - top.y) * 0.35) },
        screen: { mid, edge, top, vw: innerWidth, vh: innerHeight }
      };
    }""")
    probe['goddess_scene'] = sg
    au = sg.get('aura') or {}
    add('1.goddess-aura-ground-plane-not-billboard-sprite',
        sg['awake'] and sg['figVisible'] and sg['visibleSprites'] == 0 and au.get('isMesh') is True and au.get('isSprite') is False
        and abs(au.get('rotX', 0) + 1.5708) < 0.02 and 0 <= au.get('posY', 9) <= 0.1 and au.get('additive') is True
        and au.get('depthWrite') is False and au.get('depthTest') is True and au.get('visible') is True and au.get('hasMap') is True,
        'visibleSprites=%s aura=%s' % (sg['visibleSprites'], json.dumps(au, ensure_ascii=False)))

    on_path = os.path.join(OUT_DIR, 'goddess_after_aura_on.png')
    off_path = os.path.join(OUT_DIR, 'goddess_after_aura_off.png')
    pg.screenshot(path=on_path)
    pg.evaluate("() => { const G = window.Act1World.goddess3d; G.aura.visible = false; if (window.A1.forceVillageRender) window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(700)
    pg.screenshot(path=off_path)
    pg.evaluate("() => { const G = window.Act1World.goddess3d; G.aura.visible = true; if (window.A1.forceVillageRender) window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(400)

    def skirt_stats(path, box, dsf):
        im = Image.open(path).convert('RGB')
        x0, y0, x1, y1 = [int(round(v * dsf)) for v in (box['x0'], box['y0'], box['x1'], box['y1'])]
        x0 = max(0, x0); y0 = max(0, y0); x1 = min(im.width, x1); y1 = min(im.height, y1)
        if x1 - x0 < 4 or y1 - y0 < 4:
            return None
        px = list(im.crop((x0, y0, x1, y1)).getdata())
        lum = [(r * 0.299 + g * 0.587 + b * 0.114) for (r, g, b) in px]
        near_white = sum(1 for (r, g, b) in px if min(r, g, b) >= 235) / float(len(px))
        return {'lum': round(sum(lum) / len(lum), 2), 'nearWhite': round(near_white, 4), 'n': len(px), 'box': [x0, y0, x1, y1]}

    dsf = 2
    st_on = skirt_stats(on_path, sg['box'], dsf)
    st_off = skirt_stats(off_path, sg['box'], dsf)
    probe['goddess_skirt'] = {'on': st_on, 'off': st_off}
    ok = bool(st_on and st_off) and st_on['n'] >= 400
    add('1.goddess-skirt-no-blowout-with-aura',
        ok and abs(st_on['lum'] - st_off['lum']) <= 8.0 and st_on['nearWhite'] <= st_off['nearWhite'] + 0.01 and st_on['nearWhite'] < 0.03,
        '치마 박스 안: 후광 on lum=%s nearWhite=%s vs off lum=%s nearWhite=%s (Δlum=%s ≤ 8) · box=%s' % (
            st_on and st_on['lum'], st_on and st_on['nearWhite'], st_off and st_off['lum'], st_off and st_off['nearWhite'],
            round(abs(st_on['lum'] - st_off['lum']), 2) if (st_on and st_off) else None, sg['box']))
    return sg


# ══════════════════════════════════════════════════════════════ ② 촌장집 클로즈업 건너뜀
def section_chief(pg, probe):
    pg.evaluate("""() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); A1.forceQuest(0); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }""")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=150)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const m = document.getElementById('dkMeet'); if (m && !m.classList.contains('dk-hidden')) { const b = document.getElementById('dkMeetLater'); if (b) b.click(); } }")
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")   # 문 타이머·연출은 QA 틱으로만 결정적으로 진행
    r = pg.evaluate("""() => {
      const A = window.A1;
      A.mode = 'outdoor'; A.player.x = 0; A.player.z = 0;
      A.qaDoorTick(0.02);                      /* 문 재무장(문 반경 밖) */
      A.player.x = 1.86; A.player.z = -10.19;  /* 촌장집 문 앞(자동 문 반경) */
      const go = A.qaDoorFadeGo('chief-in');
      const st1 = A.qaDoorTick(0.31);          /* commit → enterChiefHouse (검은 페이드 한창) */
      const m1 = A.chiefMeetState(); const pend1 = A.chiefMeetPending(); const d1 = A.doorAutoState();
      const st2 = A.qaDoorTick(0.40);          /* 페이드 아웃 끝(0.66s) → onDoorFadeEnd → startChiefMeet */
      const m2 = A.chiefMeetState(); const pend2 = A.chiefMeetPending(); const d2 = A.doorAutoState();
      return { go: !!go, st1: st1.fade, st2: st2.fade, mode1: A.mode,
        m1: { active: m1.active, phase: m1.phase, ran: m1.ran, source: m1.source }, pend1,
        m2: { active: m2.active, phase: m2.phase, ran: m2.ran, source: m2.source, t: m2.t, dlgVisible: m2.dlgVisible }, pend2, d2: d2.fade };
    }""")
    probe['chief_fade_gate'] = r
    add('2.chief-meet-not-started-during-door-fade',
        r['go'] and r['m1']['active'] is False and r['m1']['ran'] == 0 and r['pend1'] == 'enter' and r['st1']['active'] is True and r['mode1'] == 'chief',
        'commit 직후(fade.t=%s active=%s): meet active=%s ran=%s pending=%s mode=%s' % (r['st1']['t'], r['st1']['active'], r['m1']['active'], r['m1']['ran'], r['pend1'], r['mode1']))
    add('2.chief-meet-starts-after-fade-ends',
        r['st2']['active'] is False and r['m2']['active'] is True and r['m2']['phase'] == 'in' and r['m2']['ran'] == 1 and r['m2']['source'] == 'enter' and r['pend2'] is None and r['m2']['dlgVisible'] is False,
        'fade 끝(fade.active=%s): meet active=%s phase=%s ran=%s source=%s pending=%s 대사창=%s' % (r['st2']['active'], r['m2']['active'], r['m2']['phase'], r['m2']['ran'], r['m2']['source'], r['pend2'], r['m2']['dlgVisible']))

    # ── dt 스파이크(1.5s) 주입 — 1~2프레임에 줌인이 날아가지 않고 프레임당 0.05s 만 진행
    #    + 대화 진입 직후 0.4s 터치 관통 가드(같은 evaluate 안에서 즉시 — 벽시계 지연 없이)
    spike = pg.evaluate("""() => {
      const A = window.A1; const log = [];
      const s0 = A.chiefMeetState();
      for (let i = 1; i <= 5; i++) { const s = A.qaChiefMeetTick(1.5); log.push({ i, t: s.t, phase: s.phase, dtClamps: s.dtClamps, dtMax: s.dtMax }); }
      const s5 = A.chiefMeetState();
      for (let i = 6; i <= 22; i++) A.qaChiefMeetTick(1.5);   /* 22틱(1.10s)까지는 여전히 줌인('in') */
      const s22 = A.chiefMeetState();
      const s23 = A.qaChiefMeetTick(1.5);                       /* 23틱째(1.15s)에 대화('talk') 진입 */
      /* 대화 시작 직후 가드 — 같은 동기 흐름에서 즉시 호출 */
      const g0 = A.chiefMeetState();
      const advTap = A.chiefDlgAdvance('tap');
      const skipTap = A.chiefDlgSkip('tap');
      const g1 = A.chiefMeetState();
      const advQa = A.chiefDlgAdvance('qa');       /* 명시적 QA 호출은 예외 */
      const g2 = A.chiefMeetState();
      return { s0: { t: s0.t, phase: s0.phase }, log, s5: { t: s5.t, phase: s5.phase, dtClamps: s5.dtClamps, dtMax: s5.dtMax },
        s22: { t: s22.t, phase: s22.phase }, s23: { t: s23.t, phase: s23.phase, dlgVisible: s23.dlgVisible, guardRemainMs: s23.guardRemainMs, guardActive: s23.guardActive },
        skips23: s23.skips, completes23: s23.completes, done23: s23.done,
        guard: { remain0: g0.guardRemainMs, active0: g0.guardActive, advTap, skipTap, blocked: g1.guardBlocks, touchBlocked: g1.touchBlocked,
          stillActive: g1.active, skips: g1.skips, done: g1.done, phase1: g1.phase, advQa, lineDone: g2.lineDone, line: g2.line, done2: g2.done, phase2: g2.phase, guardBlocks2: g2.guardBlocks } };
    }""")
    probe['chief_dt_spike'] = spike
    add('2.chief-dt-spike-clamped-1.5s-adds-0.05s-per-frame',
        spike['s0']['phase'] == 'in' and spike['s5']['phase'] == 'in' and abs(spike['s5']['t'] - 0.25) < 0.001 and spike['s5']['dtClamps'] == 5 and abs(spike['s5']['dtMax'] - 1.5) < 1e-6
        and len(spike['log']) == 5 and all(x['phase'] == 'in' for x in spike['log']),
        'dt=1.5 ×5 → t=%s phase=%s dtClamps=%s dtMax=%s (프레임당 +0.05)' % (spike['s5']['t'], spike['s5']['phase'], spike['s5']['dtClamps'], spike['s5']['dtMax']))
    add('2.chief-zoom-completes-after-23-clamped-frames-not-skipped',
        spike['s22']['phase'] == 'in' and abs(spike['s22']['t'] - 1.10) < 0.001 and spike['s23']['phase'] == 'talk' and spike['skips23'] == 0 and spike['completes23'] == 0 and spike['done23'] is False,
        '22틱 t=%s phase=%s → 23틱 phase=%s 대사창=%s skips=%s completes=%s done=%s' % (spike['s22']['t'], spike['s22']['phase'], spike['s23']['phase'], spike['s23']['dlgVisible'], spike['skips23'], spike['completes23'], spike['done23']))
    guard = spike['guard']
    probe['chief_guard'] = guard
    add('2.chief-guard-blocks-touch-advance-skip-0.4s-after-talk',
        guard['remain0'] > 0 and guard['active0'] is True and guard['advTap'] is False and guard['skipTap'] is False and guard['blocked'] >= 2
        and guard['stillActive'] is True and guard['skips'] == 0 and guard['done'] is False and guard['phase1'] == 'talk',
        '가드 잔여 %sms · advance(tap)=%s skip(tap)=%s → guardBlocks=%s touchBlocked=%s skips=%s stillActive=%s' % (guard['remain0'], guard['advTap'], guard['skipTap'], guard['blocked'], guard['touchBlocked'], guard['skips'], guard['stillActive']))
    add('2.chief-guard-exempts-explicit-qa-call', guard['advQa'] is True and guard['lineDone'] is True,
        'chiefDlgAdvance(qa)=%s lineDone=%s line=%s' % (guard['advQa'], guard['lineDone'], guard['line']))
    # 가드가 끝난 뒤(실시간 0.45s) 터치 진행·건너뛰기가 다시 동작
    pg.wait_for_timeout(460)
    after = pg.evaluate("""() => {
      const A = window.A1; const s0 = A.chiefMeetState();
      const adv = A.chiefDlgAdvance('tap');
      const s1 = A.chiefMeetState();
      const skip = A.chiefDlgSkip('tap');
      const s2 = A.chiefMeetState();
      return { guardRemain: s0.guardRemainMs, adv, line0: s0.line, line1: s1.line, skip, phase: s2.phase, skipped: s2.skipped, skips: s2.skips, done: s2.done, outcome: s2.outcome };
    }""")
    probe['chief_after_guard'] = after
    add('2.chief-after-guard-touch-advance-and-skip-work',
        after['adv'] is True and after['line1'] == after['line0'] + 1 and after['skip'] is True and after['phase'] == 'out' and after['skipped'] is True and after['skips'] == 1,
        '0.46s 뒤 advance(tap)=%s line %s→%s · skip(tap)=%s phase=%s skipped=%s' % (after['adv'], after['line0'], after['line1'], after['skip'], after['phase'], after['skipped']))
    fin = pg.evaluate("""() => {
      const A = window.A1; for (let i = 0; i < 16; i++) A.qaChiefMeetTick(0.05);   /* 0.75s 복귀 */
      const s = A.chiefMeetState();
      return { done: s.done, active: s.active, outcome: s.outcome, letterOpen: !!A.letterOpen, runSent: (A.chiefMeetPending && A.chiefMeetPending()) };
    }""")
    probe['chief_finalize'] = fin
    add('2.chief-skip-finalizes-and-grants-letter', fin['done'] is True and fin['active'] is False and fin['outcome'] == 'skip' and fin['letterOpen'] is True,
        'done=%s outcome=%s letterOpen=%s' % (fin['done'], fin['outcome'], fin['letterOpen']))
    pg.evaluate("""() => { try { const b = document.getElementById('letterOk'); if (b) b.click(); } catch (e) {} try { const b2 = document.getElementById('skillBookOk'); if (b2) b2.click(); } catch (e) {} window.__A1_TIME_SCALE = 1; try { A1.enterChiefNow(); } catch (e3) {} }""")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=30000, polling=150)
    pg.wait_for_timeout(300)


# ══════════════════════════════════════════════════════════════ ③ 상단 글자 겹침
MEASURE_JS = r"""() => {
  const box = (sel) => { const e = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!e) return null;
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const vis = r.width > 1 && r.height > 1 && cs.display !== 'none' && cs.visibility !== 'hidden' && (parseFloat(cs.opacity || '1') || 0) > 0.05;
    return { left: Math.round(r.left * 10) / 10, top: Math.round(r.top * 10) / 10, right: Math.round(r.right * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, vis: vis }; };
  const out = { vw: innerWidth, vh: innerHeight, items: {} };
  const sels = { toast: '#a1Toast .a1-toast', status: '#a1HudV3 [data-hv3id="status"]', dog: '#dkBadge', buff: '#hv3Buff', gold: '#a1HudV3 [data-hv3id="gold"]', cam: '#a1CamToggle', menu: '#a1MiniWrap', quest: '#a1QuestToggle', minimap: '#a1Minimap', zone: '#a1Zone' };
  for (const k in sels) { const b = box(sels[k]); if (b) out.items[k] = b; }
  out.toastText = (document.querySelector('#a1Toast .a1-toast') || {}).textContent || '';
  return out;
}"""


def prep_hud_state(pg):
    """실기기 IMG_3649 와 같은 상단 상태: 강아지 배지 · 가호 링 · 3/10 긴 퀘스트 제목 · 지역 배너 없음."""
    pg.evaluate("""() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); A1.forceQuest(0); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }""")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=150)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
    pg.evaluate("""() => { try { A1.dogAdopt('kongi', '공이'); } catch (e) {} }""")
    pg.wait_for_timeout(300)
    try:
        wait_no_toast(pg, timeout=8000)   # 강아지 동행 시작 토스트 소진
    except Exception:
        pass
    pg.evaluate("() => { A1.qaGoddessBuff(15 * 60 * 1000); }")   # 링은 켜고, 버프 토스트는 직접 띄운다
    pg.wait_for_timeout(400)
    pg.evaluate("""() => {
      const c = document.getElementById('a1QCnt'), t = document.getElementById('a1QCur'), s = document.getElementById('a1QSub');
      if (c) c.textContent = '3/10'; if (t) t.textContent = '동쪽 들판의 소란 0/5'; if (s) s.textContent = '진행 중';
      const z = document.getElementById('a1Zone'); if (z) { z.style.opacity = '0'; z.classList.add('a1-hidden'); }
      const m = document.getElementById('dkMeet'); if (m && !m.classList.contains('dk-hidden')) { const b = document.getElementById('dkMeetLater'); if (b) b.click(); }
    }""")
    pg.wait_for_timeout(300)


def wait_toast_settled(pg, timeout=8000):
    pg.wait_for_function("""() => { const d = document.querySelector('#a1Toast .a1-toast'); if (!d) return false; const cs = getComputedStyle(d); return (parseFloat(cs.opacity || '0') || 0) > 0.9; }""", timeout=timeout, polling=100)
    pg.wait_for_timeout(420)   # a1toastIn(.2s) 종료 여유


def check_toast_vs_hud(pg, tag):
    m = pg.evaluate(MEASURE_JS)
    t = m['items'].get('toast')
    obs = ['status', 'dog', 'buff', 'gold', 'cam', 'menu', 'quest', 'minimap']
    overlaps = []; gaps = {}
    for k in obs:
        v = m['items'].get(k)
        if not v or not v['vis']:
            continue
        if t and t['vis'] and rect_overlap(t, v):
            overlaps.append(k)
        gaps[k] = round(gap_between(t, v), 1) if (t and t['vis']) else None
    return m, overlaps, gaps


def section_hud(pg, vw, vh, tag, probe):
    prep_hud_state(pg)
    m0 = pg.evaluate(MEASURE_JS)
    ring_on = bool(m0['items'].get('buff', {}).get('vis'))
    dog_on = bool(m0['items'].get('dog', {}).get('vis'))
    # ① 실기기 버프 줄: 《등불의 가호》 — 15분 · 공격력 +10% · 방어력 +10% · 경험치 +15%
    try:
        wait_no_toast(pg, timeout=8000)
    except Exception:
        pass
    pg.evaluate("() => { A1.toast(A1.icoSvg('lantern') + ' 《등불의 가호》 — 15분 · 공격력 +10% · 방어력 +10% · 경험치 +15%'); }")
    wait_toast_text(pg, '등불의 가호')
    m1, ov1, gaps1 = check_toast_vs_hud(pg, tag)
    probe['hud_' + tag] = {'active': {'ring': ring_on, 'dog': dog_on, 'measure': m1, 'overlaps': ov1, 'gaps': gaps1}}
    pg.screenshot(path=os.path.join(OUT_DIR, 'hud_%s_after.png' % tag))
    t1 = m1['items'].get('toast') or {}
    inside = t1.get('left', -1) >= 0 and t1.get('top', -1) >= 0 and t1.get('right', 9e9) <= vw and t1.get('bottom', 9e9) <= vh
    add('3.%s-toast-vs-top-hud-overlap-zero' % tag,
        ring_on and dog_on and t1.get('vis') is True and len(ov1) == 0 and inside and all(v is not None and v >= 2.0 for v in gaps1.values()),
        'link=%s dog=%s toast=[%s..%s, %s..%s] 겹침=%s 최소여백=%s' % (ring_on, dog_on, t1.get('left'), t1.get('right'), t1.get('top'), t1.get('bottom'), ov1,
            {k: v for k, v in gaps1.items()}))
    # ② 지역 안내 배너(#a1Zone)가 떠 있는 동안에도 배너·상단 요소와 겹침 0
    wait_no_toast(pg)
    pg.evaluate("""() => { const z = document.getElementById('a1Zone'); if (z) { z.classList.remove('a1-hidden'); z.style.display = 'block'; z.style.opacity = '1'; }
      A1.toast('작은 고향 마을 — 여관 · 대장간 · 우물 · 모닥불'); }""")
    pg.wait_for_function("() => (parseFloat(getComputedStyle(document.getElementById('a1Zone')).opacity || '0') || 0) > 0.9", timeout=6000, polling=100)
    wait_toast_text(pg, '작은 고향 마을')
    m2 = pg.evaluate(MEASURE_JS)
    t2 = m2['items'].get('toast') or {}; z2 = m2['items'].get('zone') or {}
    ov_zone = bool(t2.get('vis') and z2.get('vis') and rect_overlap(t2, z2))
    ov2 = [k for k in ('status', 'dog', 'buff', 'gold', 'cam', 'menu', 'quest', 'minimap')
           if m2['items'].get(k, {}).get('vis') and t2.get('vis') and rect_overlap(t2, m2['items'][k])]
    probe['hud_' + tag]['zoneVisible'] = {'measure': m2, 'ovZone': ov_zone, 'overlaps': ov2}
    add('3.%s-toast-below-zone-banner-no-overlap' % tag,
        t2.get('vis') is True and z2.get('vis') is True and ov_zone is False and len(ov2) == 0,
        'toast=[%s..%s, %s..%s] zone=[%s..%s, %s..%s] 겹침=%s/%s' % (t2.get('left'), t2.get('right'), t2.get('top'), t2.get('bottom'),
            z2.get('left'), z2.get('right'), z2.get('top'), z2.get('bottom'), ov_zone, ov2))
    pg.evaluate("() => { const z = document.getElementById('a1Zone'); if (z) { z.style.opacity = '0'; } }")


# ══════════════════════════════════════════════════════════════ ④ 핀치/클로즈 ↔ 이동 조이스틱
def section_pinch(pg, ctx, probe):
    try:
        wait_no_toast(pg, timeout=8000)   # 남은 토스트 소진
    except Exception:
        pass
    # ── (a) 포인터 이벤트 시퀀스: 1손가락 → 2손가락 → 1손가락 → 2 → 0 → 재개입
    seq = pg.evaluate("""async () => {
      const A = window.A1, H = window.A1Hud;
      const mk = (type, id, x, y) => new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 11 });
      const fire = (type, id, x, y) => document.body.dispatchEvent(mk(type, id, x, y));
      const stick = () => document.getElementById('a1Stick');
      const snap = () => { const j = A.joyInfo(); return { active: j.active, stickOn: stick().classList.contains('is-on'), moveVec: j.moveVec, locked: j.touchLocked, pointers: j.touchPointers, interrupts: j.mtInterrupts }; };
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const out = {};
      fire('pointerdown', 11, 120, 300); fire('pointermove', 11, 176, 262);
      out.single = snap();
      fire('pointerdown', 12, 432, 236);          /* 두 번째 손가락 — 핀치 시작 */
      out.twoFingers = snap();
      fire('pointermove', 11, 200, 250);
      out.twoFingersMove = snap();
      fire('pointerup', 12, 432, 236);            /* 한 손가락만 남김 */
      fire('pointermove', 11, 150, 290);
      out.oneLeft = snap();
      await sleep(320);
      out.oneLeftAfterCooldown = snap();
      fire('pointerdown', 13, 210, 250);          /* 남은 손가락 위에 새 손가락 */
      out.againTwo = snap();
      fire('pointerup', 11, 150, 290); fire('pointerup', 13, 210, 250);
      out.none = snap();
      await sleep(320);
      out.afterCooldown = snap();
      fire('pointerdown', 14, 120, 300); fire('pointermove', 14, 176, 262);
      out.reengage = snap();
      fire('pointerup', 14, 176, 262);
      out.end = snap();
      return out;
    }""")
    probe['pinch_pointer_seq'] = seq
    add('4.pinch-first-finger-engages-joystick-baseline',
        seq['single']['active'] is True and seq['single']['stickOn'] is True and abs(seq['single']['moveVec']['x']) + abs(seq['single']['moveVec']['y']) > 0.2,
        '1손가락: active=%s stickOn=%s moveVec=%s' % (seq['single']['active'], seq['single']['stickOn'], seq['single']['moveVec']))
    add('4.pinch-second-finger-hides-joystick-and-zeroes-move-immediately',
        seq['twoFingers']['active'] is False and seq['twoFingers']['stickOn'] is False and seq['twoFingers']['moveVec'] == {'x': 0, 'y': 0}
        and seq['twoFingers']['locked'] is True and seq['twoFingers']['pointers'] == 2 and seq['twoFingers']['interrupts'] >= 1
        and seq['twoFingersMove']['active'] is False and seq['twoFingersMove']['moveVec'] == {'x': 0, 'y': 0},
        '2손가락: active=%s stickOn=%s moveVec=%s locked=%s pointers=%s interrupts=%s / move 후 %s' % (
            seq['twoFingers']['active'], seq['twoFingers']['stickOn'], seq['twoFingers']['moveVec'], seq['twoFingers']['locked'], seq['twoFingers']['pointers'], seq['twoFingers']['interrupts'], seq['twoFingersMove']['moveVec']))
    add('4.pinch-one-finger-left-keeps-gesture-lock-after-cooldown',
        seq['oneLeft']['active'] is False and seq['oneLeft']['locked'] is True and seq['oneLeft']['pointers'] == 1
        and seq['oneLeftAfterCooldown']['locked'] is True and seq['oneLeftAfterCooldown']['active'] is False and seq['oneLeftAfterCooldown']['stickOn'] is False
        and seq['againTwo']['active'] is False and seq['againTwo']['locked'] is True,
        '1손가락 남음: locked=%s active=%s · 320ms 뒤 locked=%s active=%s · 새 손가락 locked=%s active=%s' % (
            seq['oneLeft']['locked'], seq['oneLeft']['active'], seq['oneLeftAfterCooldown']['locked'], seq['oneLeftAfterCooldown']['active'], seq['againTwo']['locked'], seq['againTwo']['active']))
    add('4.pinch-all-up-releases-lock-and-single-finger-reengages',
        seq['none']['pointers'] == 0 and seq['afterCooldown']['locked'] is False and seq['reengage']['active'] is True and seq['reengage']['stickOn'] is True
        and abs(seq['reengage']['moveVec']['x']) + abs(seq['reengage']['moveVec']['y']) > 0.2 and seq['end']['active'] is False and seq['end']['moveVec'] == {'x': 0, 'y': 0},
        '전부 뗌 pointers=%s → 320ms 뒤 locked=%s → 다시 1손가락 active=%s stickOn=%s moveVec=%s → 뗌 active=%s moveVec=%s' % (
            seq['none']['pointers'], seq['afterCooldown']['locked'], seq['reengage']['active'], seq['reengage']['stickOn'], seq['reengage']['moveVec'], seq['end']['active'], seq['end']['moveVec']))

    # ── (b) CDP 실제 2손가락 터치(핀치: 벌렸다가 오므림)
    cdp = ctx.new_cdp_session(pg)

    def touch(typ, pts):
        cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': [{'x': float(x), 'y': float(y), 'id': i} for (i, x, y) in pts]})

    def snap():
        return pg.evaluate("() => { const j = A1.joyInfo(); return { active: j.active, stickOn: document.getElementById('a1Stick').classList.contains('is-on'), moveVec: j.moveVec, locked: j.touchLocked, pointers: j.touchPointers, touchPoints: j.touchPoints, interrupts: j.mtInterrupts }; }")
    cdp_seq = {}
    touch('touchStart', [(1, 120, 300)])
    pg.wait_for_timeout(80)
    touch('touchMove', [(1, 160, 270)])
    pg.wait_for_timeout(80)
    cdp_seq['one'] = snap()
    touch('touchStart', [(1, 160, 270), (2, 430, 250)])   # 두 번째 손가락
    pg.wait_for_timeout(80)
    cdp_seq['two'] = snap()
    for k in range(3):
        touch('touchMove', [(1, 160 - k * 12, 270), (2, 430 + k * 12, 250)])
        pg.wait_for_timeout(40)
    cdp_seq['twoMove'] = snap()
    touch('touchEnd', [])
    pg.wait_for_timeout(450)
    cdp_seq['ended'] = snap()
    touch('touchStart', [(3, 130, 300)])
    pg.wait_for_timeout(80)
    touch('touchMove', [(3, 170, 270)])
    pg.wait_for_timeout(80)
    cdp_seq['reengage'] = snap()
    touch('touchEnd', [])
    pg.wait_for_timeout(120)
    cdp_seq['final'] = snap()
    probe['pinch_cdp_seq'] = cdp_seq
    add('4.pinch-real-cdp-two-finger-touch-hides-joystick',
        cdp_seq['one']['active'] is True and cdp_seq['one']['stickOn'] is True and abs(cdp_seq['one']['moveVec']['x']) + abs(cdp_seq['one']['moveVec']['y']) > 0.2
        and cdp_seq['two']['active'] is False and cdp_seq['two']['stickOn'] is False and cdp_seq['two']['moveVec'] == {'x': 0, 'y': 0}
        and cdp_seq['twoMove']['active'] is False and cdp_seq['twoMove']['moveVec'] == {'x': 0, 'y': 0}
        and cdp_seq['ended']['active'] is False and cdp_seq['reengage']['active'] is True and cdp_seq['final']['active'] is False,
        'CDP touch: 1손 %s(mv=%s,ptr=%s) → 2손 %s(mv=%s,locked=%s,ptr=%s,tp=%s) → 2손 move %s → end %s(locked=%s,ptr=%s,tp=%s) → 재개입 %s(locked=%s,ptr=%s) → 끝 %s' % (
            cdp_seq['one']['active'], cdp_seq['one']['moveVec'], cdp_seq['one']['pointers'], cdp_seq['two']['active'], cdp_seq['two']['moveVec'], cdp_seq['two']['locked'], cdp_seq['two']['pointers'], cdp_seq['two']['touchPoints'],
            cdp_seq['twoMove']['active'], cdp_seq['ended']['active'], cdp_seq['ended']['locked'], cdp_seq['ended']['pointers'], cdp_seq['ended']['touchPoints'],
            cdp_seq['reengage']['active'], cdp_seq['reengage']['locked'], cdp_seq['reengage']['pointers'], cdp_seq['final']['active']))


def main():
    base = start_server()
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)

        # ── 모바일 844×390 — ① 여신 → ② 촌장집 (같은 세션: 강아지 동행·q0 진행 상태 공유)
        mctx, mpg, merrs = new_page(br, base, 844, 390, True)
        print('[mobile boot ok]', flush=True)
        section_chief(mpg, probe)        # 먼저: 촌장집(유품 q0 완료 상태 · 편지 수령 전)
        section_goddess(mpg, probe)      # 이어서: 여신 강림 → 성소 클로즈업
        add('console-errors-mobile-main-zero', len(merrs) == 0, merrs[:5])
        mctx.close()

        # ── 모바일 844×390 새 세션 — ③ 상단 겹침(모바일) → ④ 핀치/조이스틱
        mctx2, mpg2, merrs2 = new_page(br, base, 844, 390, True)
        print('[mobile2 boot ok]', flush=True)
        section_hud(mpg2, 844, 390, 'mobile', probe)
        section_pinch(mpg2, mctx2, probe)
        add('console-errors-mobile-hud-zero', len(merrs2) == 0, merrs2[:5])
        mctx2.close()

        # ── 데스크톱 1280×720 — ③ 상단 겹침(데스크톱)
        dctx, dpg, derrs = new_page(br, base, 1280, 720, False)
        print('[desktop boot ok]', flush=True)
        section_hud(dpg, 1280, 720, 'desktop', probe)
        add('console-errors-desktop-zero', len(derrs) == 0, derrs[:5])
        dctx.close()
        br.close()

    pass_n = sum(1 for r in RESULTS if r['ok'])
    try:
        json.dump({'results': RESULTS, 'pass': pass_n, 'total': len(RESULTS), 'probe': probe}, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass
    ok_all = pass_n == len(RESULTS)
    print('\n=== HOTFIX 4 ITEMS %d/%d %s ===' % (pass_n, len(RESULTS), 'PASS' if ok_all else 'FAIL'), flush=True)
    return 0 if ok_all else 1


if __name__ == '__main__':
    raise SystemExit(main())
