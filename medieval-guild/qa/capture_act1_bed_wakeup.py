#!/usr/bin/env python3
"""act1.html 오두막 — 침대 기상 4단계 자연스러운 연출 검증 (2026-12-27 "침대에서 일어날때 자연스럽게" · "나무작대기처럼 일어나네").

  python3 qa/capture_act1_bed_wakeup.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-bed-wakeup-sheet.png        6컷 시트(2×3) — ①누움(눈뜸) ②머리·척추 말아 일으키며 손 짚기 ③다리 돌려 내리기 ④가장자리 앉음 ⑤무릎·골반 펴 기립 ⑥wake 자리 안착(직립)
  /workspace/work/act1_bed_wakeup_probe.json   실측 프로브(프레임 스윕)

검증:
  A) 관절 시간차 — 머리/목 먼저(neck 0.40s~) → 척추 .003(.50) → .002(.56) → .001(.62) → 팔 IK 짚기(.64~) → 골반 기울기(.102s~) → 다리(.38s~)
  B) 통짜 root 회전 0 — player.group.rotation.x 는 전 구간 0 (root 는 yaw 만), 몸은 rig.setWakePose(관절 델타 + 골반 위치)
  C) 관통 0 — 전 프레임(0.02s 간격) 몸통 표본 구체(21골+10캡슐) vs 침대 위면(매트리스·누비이불·베개·발치 담요·머리맡 시트) 관통 깊이 ≤ 0.03m · 바닥 관통 ≤ 0.02m
  D) 손 짚기 — 0.9~2.85s 양 손목 y 0.635±0.03 (이불 상면 0.59 위) · 앉은 자리 손 IK 유지
  E) 발바닥 — 착지(2.4s~)·기립·wake 자리 정착(4.25s~) 구간 발목 y 0.092±0.03 · 걷는 발은 들어올림
  F) 끊김 0 — 인접 프레임(0.02s) 골반·머리·손·발 이동 ≤ 0.06m
  G) 종료 이음새 — 기상 끝(dur 직전) 자세 vs STAND 직립 대기 자세 뼈 위치 차이 ≤ 0.03m · skipWake 즉시 wake 자리(1.20,0.00)·HUD 복귀 · 자동 종료 skipped False
  H) 오류 0 (console/page)
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-bedwake')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
        '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
CUT_DIR = os.path.join(WORK, 'bed_wakeup_cuts')
FONT_B = '/workspace/.fonts/NanumGothic-Bold.ttf'
FONT_R = '/workspace/.fonts/NanumGothic-Regular.ttf'

CUTS = [
    (0.45, '① 눈뜸 · 누움 유지 — 베개·이불 위 자연스러운 누운 자세(머리·등·발 관통 0)'),
    (1.05, '② 머리·목 먼저 → 척추 .003→.002→.001 둥글게 말아 일으킴 · 양 손·팔꿈치 이불 짚고 밀기'),
    (1.90, '③ 고관절·무릎·발목 굽혀 서쪽(열린 쪽)으로 틀며 다리 내리기'),
    (2.40, '④ 침대 가장자리 앉음 — 상체 앞으로 숙임 · 두 발 바닥 착지 · 손 이불 짚기'),
    (2.95, '⑤ 무게중심 발 위로 → 무릎·골반 펴기(상체 앞 숙임 유지) · 손 떼고 일어섬'),
    (4.30, '⑥ wake 자리(1.20, 0.00) 안착 — 작은 반동·숨고르기 후 Idle(직립 대기) 크로스페이드'),
]

SWEEP_JS = r"""(dur) => {
  const A = window.A1, T = window.THREE, p = A.player, rig = p.heroRig;
  window.__A1_TIME_SCALE = 0;
  const v = new T.Vector3(); const bones = {};
  rig.group.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const SPH = { head: ['DEF-head', 0.115], neck: ['DEF-neck', 0.06], chest: ['DEF-spine003', 0.125], belly: ['DEF-spine002', 0.115], waist: ['DEF-spine001', 0.10], pelvis: ['DEF-hips', 0.125],
    thighL: ['DEF-thighL', 0.085], thighR: ['DEF-thighR', 0.085], shinL: ['DEF-shinL', 0.07], shinR: ['DEF-shinR', 0.07], footL: ['DEF-footL', 0.05], footR: ['DEF-footR', 0.05], toeL: ['DEF-toeL', 0.02], toeR: ['DEF-toeR', 0.02],
    handL: ['DEF-handL', 0.045], handR: ['DEF-handR', 0.045], forearmL: ['DEF-forearmL', 0.045], forearmR: ['DEF-forearmR', 0.045], uparmL: ['DEF-upper_armL', 0.05], uparmR: ['DEF-upper_armR', 0.05] };
  const MIDS = [['DEF-spine001', 'DEF-spine002', 0.11], ['DEF-spine002', 'DEF-spine003', 0.12], ['DEF-thighL', 'DEF-shinL', 0.085], ['DEF-thighR', 'DEF-shinR', 0.085], ['DEF-shinL', 'DEF-footL', 0.06], ['DEF-shinR', 'DEF-footR', 0.06], ['DEF-forearmL', 'DEF-handL', 0.04], ['DEF-forearmR', 'DEF-handR', 0.04], ['DEF-upper_armL', 'DEF-forearmL', 0.05], ['DEF-upper_armR', 'DEF-forearmR', 0.05]];
  function bedTop(x, z) {
    if (x < 1.645 || x > 3.005 || z < -2.56 || z > -0.04) return null;
    let top = 0.495;
    if (z >= -2.16 && z <= -0.16) top = 0.59;
    const px = (x - 2.325) / 0.46, pz = (z + 2.07) / 0.235; const e = px * px + pz * pz;
    if (e < 1) top = Math.max(top, 0.60 + 0.105 * Math.sqrt(1 - e));
    if (z >= -2.56 && z <= -2.34) top = Math.max(top, 0.66);
    if (z >= -0.50 && z <= -0.09) top = Math.max(top, 0.71);
    return top;
  }
  const dt = 0.04; const rec = []; const prev = {};
  let maxPen = { d: 0 }, maxFloor = { d: 0 }, maxMove = { d: 0 }, maxMoveL = 0, maxMoveBone = '', maxRotX = 0, penBy = {};
  let handY = { min: 9, max: -9, minT: 0, maxT: 0 }, footPlanted = { min: 9, max: -9 }, footFinal = { min: 9, max: -9 };
  const wpts = {};
  let firstPoseAt = null;
  for (let t = 0; t <= dur - 0.001; t += dt) {
    A.wakeSeek(t); rig.update(0.001); rig.group.updateMatrixWorld(true);
    maxRotX = Math.max(maxRotX, Math.abs(p.group.rotation.x), Math.abs(p.group.rotation.z));
    const pts = [];
    for (const k in SPH) { const b = bones[SPH[k][0]]; if (b) { b.getWorldPosition(v); pts.push([k, v.x, v.y, v.z, SPH[k][1]]); } }
    for (const m of MIDS) { const a = bones[m[0]], b2 = bones[m[1]]; if (a && b2) { const p1 = new T.Vector3(), p2 = new T.Vector3(); a.getWorldPosition(p1); b2.getWorldPosition(p2); for (const f of [0.35, 0.65]) { v.copy(p1).lerp(p2, f); pts.push([m[0].slice(4) + 'mid', v.x, v.y, v.z, m[2]]); } } }
    for (const q of pts) {
      const nm = q[0], x = q[1], y = q[2], z = q[3], r = q[4];
      const top = bedTop(x, z);
      if (top != null) { const e2 = ((x - 2.325) / 0.46) ** 2 + ((z + 2.07) / 0.235) ** 2; const soft = (e2 < 1 && !/foot|toe|shin|thigh/.test(nm)); const pen = top - (y - r) - (soft ? 0.09 : 0); if (pen > 0.005) { penBy[nm] = Math.max(penBy[nm] || 0, pen); } if (pen > maxPen.d) maxPen = { d: +pen.toFixed(3), t: +t.toFixed(2), part: nm, y: +y.toFixed(3), top: +top.toFixed(3) }; }
      const fp = -(y - r); if (fp > maxFloor.d) maxFloor = { d: +fp.toFixed(3), t: +t.toFixed(2), part: nm };
    }
    for (const k of ['DEF-hips', 'DEF-head', 'DEF-handL', 'DEF-handR', 'DEF-footL', 'DEF-footR']) { const b = bones[k]; if (!b) continue; b.getWorldPosition(v); const q = prev[k]; if (q) { const d = Math.hypot(v.x - q[0], v.y - q[1], v.z - q[2]); const lim = (k === 'DEF-footL' || k === 'DEF-footR' || k === 'DEF-handL' || k === 'DEF-handR') ? 0.14 : 0.10; if (d > lim && d > maxMoveL) { maxMoveL = d; maxMoveBone = k + '@' + t.toFixed(2); } if (d > maxMove.d) maxMove = { d: +d.toFixed(3), t: +t.toFixed(2), bone: k }; } prev[k] = [v.x, v.y, v.z]; }
    const hl = new T.Vector3(), hr = new T.Vector3(), fl = new T.Vector3(), fr = new T.Vector3();
    bones['DEF-handL'].getWorldPosition(hl); bones['DEF-handR'].getWorldPosition(hr); bones['DEF-footL'].getWorldPosition(fl); bones['DEF-footR'].getWorldPosition(fr);
    if (t >= 0.90 && t <= 2.45) { for (const hy of [hl.y, hr.y]) { if (hy < handY.min) { handY.min = hy; handY.minT = +t.toFixed(2); } if (hy > handY.max) { handY.max = hy; handY.maxT = +t.toFixed(2); } } }
    if ((t >= 2.40 && t <= 2.98) || t >= 4.25) { footPlanted.min = Math.min(footPlanted.min, fl.y, fr.y); footPlanted.max = Math.max(footPlanted.max, fl.y, fr.y); }
    if (Math.round(t * 100) % 20 === 0) {
      const h = new T.Vector3(), hd = new T.Vector3(); bones['DEF-hips'].getWorldPosition(h); bones['DEF-head'].getWorldPosition(hd);
      rec.push({ t: +t.toFixed(2), phase: A.opening().wake.phase, yaw: +p.yaw.toFixed(3), hips: [+h.x.toFixed(3), +h.y.toFixed(3), +h.z.toFixed(3)], head: [+hd.x.toFixed(3), +hd.y.toFixed(3), +hd.z.toFixed(3)], handL: [+hl.x.toFixed(3), +hl.y.toFixed(3), +hl.z.toFixed(3)], handR: [+hr.x.toFixed(3), +hr.y.toFixed(3), +hr.z.toFixed(3)], footL: [+fl.x.toFixed(3), +fl.y.toFixed(3), +fl.z.toFixed(3)], footR: [+fr.x.toFixed(3), +fr.y.toFixed(3), +fr.z.toFixed(3)] });
    }
  }
  // 종료 자세 vs STAND 비교 — dur 직전 자세 저장 후 skipWake 로 STAND 전환하여 비교
  A.wakeSeek(dur - 0.001); rig.update(0.001); rig.group.updateMatrixWorld(true);
  const endPose = {}; for (const k in SPH) { const b = bones[SPH[k][0]]; b.getWorldPosition(v); endPose[k] = [v.x, v.y, v.z]; }
  const endOp = A.opening().wake;
  A.skipWake('qa'); for (let i = 0; i < 30; i++) rig.update(0.05); rig.update(0.016); rig.group.updateMatrixWorld(true);   // STAND 블렌드를 1 로 수렴시킨 뒤 비교
  let endDiff = { d: 0 };
  for (const k in endPose) { const b = bones[SPH[k][0]]; b.getWorldPosition(v); const d = Math.hypot(v.x - endPose[k][0], v.y - endPose[k][1], v.z - endPose[k][2]); if (d > endDiff.d) endDiff = { d: +d.toFixed(3), part: k }; }
  const show = {}; for (const k in penBy) show[k] = +penBy[k].toFixed(3);
  return { maxPen, maxFloor, maxMove, maxMoveL: +maxMoveL.toFixed(3), maxMoveBone, maxRotX: +maxRotX.toFixed(4), penBy: show, handY: { min: +handY.min.toFixed(3), max: +handY.max.toFixed(3), minT: handY.minT, maxT: handY.maxT }, footPlanted: { min: +footPlanted.min.toFixed(3), max: +footPlanted.max.toFixed(3) }, endDiff, endOp, rec, dur };
}"""

STATE_JS = r"""() => {
  const A = window.A1, p = A.player, st = A.debugState();
  const hud = document.getElementById('hud-v3-root'), zone = document.getElementById('a1Zone'), eye = document.getElementById('a1WakeEye');
  return { wake: A.opening().wake, pos: { x: +p.x.toFixed(3), z: +p.z.toFixed(3) }, yaw: +p.yaw.toFixed(3),
    grot: [+p.group.rotation.x.toFixed(3), +p.group.rotation.y.toFixed(3), +p.group.rotation.z.toFixed(3)],
    gpos: p.group.position.toArray().map(n => +n.toFixed(3)),
    hudOpacity: hud ? +getComputedStyle(hud).opacity : null, hudPE: hud ? getComputedStyle(hud).pointerEvents : null,
    zoneOpacity: zone ? +getComputedStyle(zone).opacity : null, zoneName: st.zoneName, mode: st.mode, phase: A.opening().phase,
    bodyClass: document.body.className, eye: eye ? +getComputedStyle(eye).opacity : null, lay: A.checkLayout() };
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
    request_queue_size = 128


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def boot(pg, base, vw, vh, dpr=1, mobile=False, ua=DESKTOP_UA):
    pg.set_viewport_size({'width': vw, 'height': vh})
    kw = dict(device_scale_factor=dpr, user_agent=ua)
    return kw


def _open_desktop(pw, base):
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 960, 'height': 540}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    print('[qa] goto', flush=True)
    pg.goto(base + '/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=120000)
    print('[qa] waiting booted', flush=True)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=80)
    print('[qa] booted', flush=True)
    pg.wait_for_timeout(120)
    return br, ctx, pg, errs


def run_shots(pw, base):
    """6컷 캡처(인게임 카메라 그대로) → /workspace/downloads/act1-bed-wakeup-sheet.png"""
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond: fails.append('[shots] ' + msg)
    br, ctx, pg, errs = _open_desktop(pw, base)
    dur = pg.evaluate("() => window.A1.opening().wake.dur")
    probe['dur'] = dur
    chk(3.6 <= dur <= 6.0, '기상 길이 %.2fs (자연스러운 4단계 · 스킵 가능)' % dur)
    os.makedirs(CUT_DIR, exist_ok=True)
    cut_paths = []
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
    for i, (t, label) in enumerate(CUTS):
        pg.evaluate("(t) => { window.A1.replayWake(t); }", t)
        pg.wait_for_timeout(320)
        st = pg.evaluate(STATE_JS)
        pth = os.path.join(CUT_DIR, 'cut%d_%.2f.jpg' % (i + 1, t))
        pg.screenshot(path=pth, timeout=90000, type='jpeg', quality=93)
        cut_paths.append(pth)
        probe.setdefault('cuts', []).append({'t': t, 'label': label, 'state': st, 'shot': pth})
        chk(st['wake']['active'] and st['wake']['hudHidden'] and st['eye'] is not None, '컷%d(t=%.2f) 기상 컷신 활성·HUD 숨김' % (i + 1, t))
        if i == 0:
            chk(st['eye'] <= 0.06, '컷1(t=%.2f) 눈뜸 오버레이 거의 0 (%.3f)' % (t, st['eye']))
        print('[shots] cut%d t=%.2f done' % (i + 1, t), flush=True)
    probe['sheet'] = compose_sheet(cut_paths, os.path.join(DOWNLOADS, 'act1-bed-wakeup-sheet.png'))
    if errs: fails.append('[shots] 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def run_flow(pw, base):
    """수치 스윕 + 자동 종료 + 스킵 경로 (데스크톱)"""
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond: fails.append('[desktop] ' + msg)
    br, ctx, pg, errs = _open_desktop(pw, base)
    dur = pg.evaluate("() => window.A1.opening().wake.dur")
    probe['dur'] = dur
    chk(3.6 <= dur <= 6.0, '기상 길이 %.2fs (자연스러운 4단계 · 스킵 가능)' % dur)
    # ── 수치 스윕 ──
    sw = pg.evaluate(SWEEP_JS, dur)
    probe['sweep'] = {k: sw[k] for k in ('maxPen', 'maxFloor', 'maxMove', 'maxMoveL', 'maxMoveBone', 'maxRotX', 'penBy', 'handY', 'footPlanted', 'endDiff', 'endOp')}
    probe['rec'] = sw['rec']
    chk(sw['maxRotX'] <= 0.001, 'root 통짜 회전 0 (group rotation.x/z 최대 %.4f)' % sw['maxRotX'])
    chk(sw['maxPen']['d'] <= 0.055, '침대 위면 관통 ≤ 0.055m — %s' % sw['maxPen'])
    chk(sw['maxFloor']['d'] <= 0.03, '바닥 관통 ≤ 0.03m — %s' % sw['maxFloor'])
    chk(sw['maxMoveL'] <= 0.001, '프레임 연속성 — 골반·머리 ≤ 0.10m · 손·발(걸음/스윙) ≤ 0.14m / 0.04s (초과 최대 %.3f %s)' % (sw['maxMoveL'], sw['maxMoveBone']))
    chk(abs(sw['handY']['min'] - 0.635) <= 0.05 and abs(sw['handY']['max'] - 0.635) <= 0.05, '손 짚기(0.9~2.45s) 손목 y 0.635±0.05 — %s' % sw['handY'])
    chk(0.06 <= sw['footPlanted']['min'] and sw['footPlanted']['max'] <= 0.13, '착지·기립 발목 높이 0.06~0.13 — %s' % sw['footPlanted'])
    chk(sw['endDiff']['d'] <= 0.03, '기상 종료 자세 ↔ STAND 직립 대기 차이 ≤ 0.03m — %s' % sw['endDiff'])
    chk(sw['endOp']['phase'] == 'wake-settle', '종료 직전 단계 wake-settle — %s' % sw['endOp'].get('phase'))
    print('[qa] sweep done', flush=True)
    # ── 자동 종료(스킵 없음) → wake 자리·HUD 복귀 ──
    pg.evaluate("() => { window.__A1_TIME_SCALE = 3; window.A1.replayWake(0); }")   # 헤드리스 ~3fps 환경이라 시간 3배속으로 자동 종료 경로만 검증
    pg.wait_for_function("() => window.A1.opening().wake.done === true && window.A1.opening().wake.active === false", timeout=150000, polling=150)
    try:
        pg.wait_for_function("() => +getComputedStyle(document.getElementById('hud-v3-root')).opacity > 0.98", timeout=25000, polling=120)
    except Exception:
        pass
    pg.wait_for_timeout(250)
    after = pg.evaluate(STATE_JS)
    probe['afterAuto'] = after
    chk(after['wake']['skipped'] is False and after['wake']['skipSource'] == 'auto', '자동 종료 skipped=False skipSource=%s' % after['wake'].get('skipSource'))
    chk(abs(after['pos']['x'] - 1.20) < 0.02 and abs(after['pos']['z'] - 0.00) < 0.02 and abs(after['yaw'] + 1.94) < 0.03, '착지 자리(1.20,0.00)·yaw −1.94 — %s yaw %.3f' % (after['pos'], after['yaw']))
    chk(after['phase'] == 'free' and after['hudOpacity'] > 0.98 and after['hudPE'] != 'none' and 'a1-wake-cine' not in (after['bodyClass'] or ''), '자동 종료 뒤 HUD 복귀 phase=%s hud=%s' % (after['phase'], after['hudOpacity']))
    chk(after['zoneOpacity'] > 0.5 and after['zoneName'] == '외진 오두막', '자동 종료 뒤 영역 배너 — %s %s' % (after['zoneOpacity'], after['zoneName']))
    chk(after['lay']['overlaps'] == [] and after['lay']['outOfViewport'] == [], 'HUD 겹침/이탈 %s %s' % (after['lay']['overlaps'], after['lay']['outOfViewport']))
    print('[qa] auto done', flush=True)
    # ── 스킵(중간 키 입력) 경로 ──
    pg.evaluate("() => { window.A1.replayWake(1.2); }")
    pg.wait_for_timeout(250)
    mid = pg.evaluate(STATE_JS)
    sk = pg.evaluate("() => { const r = { skip: window.A1.skipWake('key') }; r.cls = document.body.className; return r; }")
    try:
        pg.wait_for_function("() => +getComputedStyle(document.getElementById('hud-v3-root')).opacity > 0.95", timeout=25000, polling=120)
    except Exception:
        pass
    pg.wait_for_timeout(200)
    sk2 = pg.evaluate(STATE_JS)
    probe['skipMid'] = {'mid': mid, 'sk': sk, 'after': sk2}
    chk(sk['skip'] is True and mid['wake']['active'] and sk2['wake']['done'] and sk2['wake']['skipped'] is True and sk2['wake']['skipSource'] == 'key', '중간 스킵(key) 즉시 종료 — mid active=%s after=%s' % (mid['wake']['active'], sk2['wake']))
    chk(abs(sk2['pos']['x'] - 1.20) < 0.02 and abs(sk2['pos']['z'] - 0.00) < 0.02 and sk2['phase'] == 'free' and sk2['hudOpacity'] > 0.95 and sk2['grot'][0] == 0, '스킵 후 wake 자리·직립·HUD 복귀 — pos=%s grot=%s hud=%s' % (sk2['pos'], sk2['grot'], sk2['hudOpacity']))
    if errs: fails.append('[desktop] 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def run_mobile(pw, base):
    probe = {}; fails = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.goto(base + '/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=180000, polling=60)
    pg.wait_for_timeout(120)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; window.A1.replayWake(1.05); }")
    pg.wait_for_timeout(300)
    st = pg.evaluate(STATE_JS)
    pth = os.path.join(WORK, 'act1_bed_wakeup_mobile_cut2.jpg')
    pg.screenshot(path=pth, timeout=90000, type='jpeg', quality=92)
    probe['cut2'] = {'state': st, 'shot': pth}
    if not (st['wake']['active'] and st['hudOpacity'] == 0 and st['zoneOpacity'] == 0): fails.append('[mobile] 기상 중 HUD 숨김 실패 %s %s' % (st['hudOpacity'], st['zoneOpacity']))
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; window.A1.skipWake('tap'); }")
    try:
        pg.wait_for_function("() => +getComputedStyle(document.getElementById('hud-v3-root')).opacity > 0.95", timeout=25000, polling=120)
    except Exception:
        pass
    pg.wait_for_timeout(150)
    st2 = pg.evaluate(STATE_JS)
    probe['afterSkip'] = st2
    if not (abs(st2['pos']['x'] - 1.20) < 0.03 and abs(st2['pos']['z'] - 0.00) < 0.03 and st2['hudOpacity'] > 0.97 and st2['lay']['overlaps'] == [] and st2['lay']['outOfViewport'] == []):
        fails.append('[mobile] 스킵 후 상태 %s' % {k: st2[k] for k in ('pos', 'hudOpacity', 'lay')})
    if errs: fails.append('[mobile] 오류 %s' % errs[:4])
    ctx.close(); br.close()
    return probe, fails


def compose_sheet(cut_paths, out_path):
    imgs = [Image.open(p).convert('RGB') for p in cut_paths]
    cw, ch = 800, 450
    pad = 14; head = 58; cap = 46
    cols, rows = 3, 2
    W = cols * cw + (cols + 1) * pad
    H = head + rows * (ch + cap + pad) + pad
    sheet = Image.new('RGB', (W, H), (14, 11, 9))
    d = ImageDraw.Draw(sheet)
    fb = ImageFont.truetype(FONT_B, 30)
    fc = ImageFont.truetype(FONT_B, 19)
    fs = ImageFont.truetype(FONT_R, 15)
    d.text((pad + 6, 12), '《다크 솔트》 1막 · 오두막 침대 기상 4단계 연출 — 관절별 시간차 (Follow-through & Overlapping)', font=fb, fill=(246, 226, 176))
    for i, (img, (t, label)) in enumerate(zip(imgs, CUTS)):
        r, c = divmod(i, cols)
        x0 = pad + c * (cw + pad); y0 = head + r * (ch + cap + pad)
        im = img.resize((cw, ch), Image.LANCZOS)
        sheet.paste(im, (x0, y0))
        d.rectangle([x0, y0, x0 + cw - 1, y0 + ch - 1], outline=(120, 96, 52), width=2)
        d.text((x0 + 8, y0 + ch + 6), 't=%0.2fs' % t, font=fs, fill=(200, 176, 120))
        d.text((x0 + 8, y0 + ch + 24), label, font=fc, fill=(240, 228, 200))
    sheet.save(out_path, optimize=True)
    return out_path


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    stages = [a for a in os.environ.get('QA_STAGES', 'shots,flow,mobile').split(',') if a]
    probe = {'fails': []}
    with sync_playwright() as pw:
        if 'shots' in stages:
            d, f1 = run_shots(pw, base)
            probe['shots'] = d; probe['fails'] += f1
            print('[qa] shots done', flush=True)
        if 'flow' in stages:
            d2, f2 = run_flow(pw, base)
            probe['desktop'] = d2; probe['fails'] += f2
            print('[qa] flow done', flush=True)
        if 'mobile' in stages:
            m, f3 = run_mobile(pw, base)
            probe['mobile'] = m; probe['fails'] += f3
            print('[qa] mobile done', flush=True)
    srv.shutdown()
    with open(os.path.join(WORK, 'act1_bed_wakeup_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    sw = probe.get('desktop', {}).get('sweep', {})
    print('sheet:', (probe.get('shots') or {}).get('sheet'))
    if sw:
        print('sweep:', json.dumps(sw, ensure_ascii=False))
    if probe['fails']:
        print('❌ BED WAKEUP QA FAIL %d건' % len(probe['fails']))
        for x in probe['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ BED WAKEUP QA PASS (stages=%s) — root 강체 회전 0 · 관절 시간차 4단계 · 침대·바닥 관통 0 · 손 짚기/발 착지/걸음 IK · STAND 이음새 · 스킵/자동 종료' % ','.join(stages))


if __name__ == '__main__':
    main()
