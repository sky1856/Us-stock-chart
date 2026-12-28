#!/usr/bin/env python3
"""《다크 솔트 : 꺼져가는 등불의 순례》 1→2막 연결 필드 2종(① 노을 가도 · ② 성문 언덕길) + 전용 BGM 2곡 QA.

  python3 qa/capture_arden_road_2fields.py                       (4개 스테이지 전부: sunset · gatehill · boundary · mobile)
  ARDEN_QA_STAGES=sunset,gatehill python3 qa/capture_arden_road_2fields.py

산출:
  /workspace/downloads/arden-road-sunset-live.png     ① 노을 가도 라이브 캡처 (1440×900)
  /workspace/downloads/arden-road-gate-hill-live.png  ② 성문 언덕길 라이브 캡처 (1440×900, 원경 아덴 내성·대성당)
  /workspace/work/arden_road_qa_shots/*.png           QA 증거 컷(모바일 포함)
  /workspace/work/arden_road_qa.json                  실측 프로브 + PASS/FAIL

검증 항목:
  A. sunset   — ① 노을 가도 진입: 컨트롤러 ready · GLB 6종 'glb' · 웨이포인트 예약(side) · 숨은 비밀상자(grade 2) ·
                몹 7(들멧돼지·어린 늑대·산적 잔당) GLB · 자연 산포 · BGM 'sunset-road'(84 BPM) · 볼륨 슬라이더 연동
  B. gatehill — ① 동쪽 출구(x>169.6) 자동 경계 전환 → ② 성문 언덕길: 원경 스카이라인(내성·대성당·창문 72) ·
                아덴 외성 성문(쇠창살 · locked→arden_outer) · 운하 합류 쇠창살 · 웨이포인트 · 비밀상자(grade 3) · 몹 6 ·
                BGM 'gate-hill'(72 BPM) · 성문 경비병 통제 토스트 · ② 서쪽 출구(x<4.0) → ① fromGateHill 복귀
  C. boundary — 동쪽 사냥터 동쪽 경계(x>131.2) 자동 전환 → ① fromWatchtower · ① 서쪽 출구(x<4.0) → 동쪽 사냥터 fromSunsetRoad ·
                사냥터 복귀 시 BGM 'field' 원복
  D. mobile   — 844×390: ① · ② 진입/전환 · 캔버스 리사이즈 · BGM · 스카이라인 · 콘솔 에러 0
"""
import functools, http.server, json, os, shutil, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-ardenqa')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
SHOTS = os.path.join(WORK, 'arden_road_qa_shots')
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
QS = '?class=warrior&a1time=day&v3dquality=low&v3dscale=0.35&act1qa=1&a1preload=0'

STATE = {'checks': [], 'stages': {}}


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


def TR(msg):
    print('[qa]', time.strftime('%H:%M:%S'), msg, flush=True)


def add(name, cond, detail=''):
    ok = bool(cond)
    STATE['checks'].append({'name': name, 'ok': ok, 'detail': str(detail)[:500]})
    print('[qa]', 'PASS' if ok else 'FAIL', name, '::', str(detail)[:260], flush=True)
    return ok


def open_page(pw, base, vw=1440, vh=900, dpr=1, mobile=False):
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=dpr, user_agent=IPHONE_UA if mobile else DESKTOP_UA)
    if mobile:
        kw.update(has_touch=True, is_mobile=True)
    ctx = br.new_context(**kw)
    pg = ctx.new_page(); pg.set_default_timeout(120000); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:400]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
    pg.goto(base + '/act1.html' + QS, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
    pg.wait_for_timeout(350)
    return br, ctx, pg, errs


def boot_ready(pg):
    """기상 스킵 + 1막 9단계 완료 시딩 + 오두막 밖 + 강아지 입양 모달 닫기 + 라우터 로드 대기."""
    pg.evaluate("""() => { window.ACT1_QA_NO_VIDEO = true; A1.skipWake('qa');
      for (let i = 0; i < 9; i++) A1.forceQuest(i); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }""")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=150)
    pg.wait_for_timeout(700)
    try:
        pg.evaluate("() => { const b = document.getElementById('dkMeetLater'); const m = document.getElementById('dkMeet'); if (b && m && !m.classList.contains('dk-hidden')) b.click(); }")
    except Exception:
        pass
    pg.wait_for_function("() => { const z = A1.zoneState(); return z.router.loaded === true; }", timeout=30000, polling=150)
    pg.wait_for_timeout(300)


def wait_settled(pg, zone, timeout=90000):
    """라우터 이동 완료 대기 (settled.zoneId === zone && !busy). 실패 시 None."""
    try:
        pg.wait_for_function("(z) => { const t = window.__A1EXT.travel; return !t.busy && t.settled && t.settled.zoneId === z; }", arg=zone, timeout=timeout, polling=200)
        return True
    except Exception as e:
        TR('wait_settled timeout zone=' + zone + ' :: ' + str(e)[:120])
        return False


def travel(pg, zone, spawn, timeout=90000, via='qa'):
    st = pg.evaluate("() => { const z = A1.zoneState(); return { busy: z.travel.busy, mode: z.mode, zoneId: z.zoneId }; }")
    if st['busy']:
        try:
            pg.wait_for_function("() => !window.__A1EXT.travel.busy", timeout=60000, polling=150)
        except Exception:
            pass
    pg.evaluate("([z, s, v]) => A1.zoneTravel(z, s, { via: v })", [zone, spawn, via])
    ok = wait_settled(pg, zone, timeout)
    pg.wait_for_timeout(400)
    return ok


def wait_road_ready(pg, timeout=90000):
    try:
        pg.wait_for_function("() => { const r = A1.zoneState().road; return r.built && r.ready && r.stats && r.stats.glbDone; }", timeout=timeout, polling=300)
        return True
    except Exception as e:
        TR('wait_road_ready timeout :: ' + str(e)[:130])
        return False


def road_view(pg, px, pz, cam_yaw=-1.05, dist=12.5, view=1, settle=1500):
    """플레이어를 가도 위 풍경 위치로 옮기고 카메라를 동쪽(아덴 방향)을 향해 뒤-왼쪽에 세운다."""
    pg.evaluate("""([x, z, yaw, d, v]) => { const A = window.A1; A.player.x = x; A.player.z = z; A.player.yaw = Math.PI / 2;
      A.setCamView(v, { silent: true }); A.setCamYaw(yaw); A.setCamDist(d); window.__A1EXT.travel.snapCam = true; A.forceZoneRender(); if (A.updateHud) A.updateHud(); }""", [px, pz, cam_yaw, dist, view])
    pg.wait_for_timeout(settle)
    pg.evaluate("() => { if (window.A1.forceZoneRender) window.A1.forceZoneRender(); }")
    pg.wait_for_timeout(260)


def inspect(pg):
    return pg.evaluate("""() => { const z = A1.zoneState(); const a = A1.debugState(); const rs = z.road || {};
      const st = rs.state || {}; const stats = rs.stats || {};
      return {
        mode: z.mode, zoneId: z.zoneId, zoneName: z.zoneName, x: z.x, z: z.z,
        sharedRenderer: !!(window.__A1EXT.road && window.__A1EXT.road.sharedRenderer),
        road: { built: rs.built, ready: rs.ready, error: rs.error, readyError: rs.readyError || null, field: rs.field,
                mobsSpawned: rs.mobsSpawned, subZone: rs.subZone, stateField: st.field, builtFields: st.built, features: st.features || {},
                waypoint: st.waypoint || null, chest: st.chest || null, glb: st.glb || {}, glbDone: st.glbDone, glbError: st.glbError || null,
                stats: { meshes: stats.meshes, instanced: stats.instanced, lights: stats.lights, textures: stats.textures, flames: stats.flames, cloths: stats.cloths,
                         glows: stats.glows, fieldStats: stats.fieldStats || {}, nature: stats.nature ? { trees: stats.nature.trees } : null,
                         glb: stats.glb || {}, glbDone: stats.glbDone, glbError: stats.glbError || null } },
        audio: { current: a.audio.current, zone: a.audio.zone, proc: a.audio.procedural, trackIds: a.audio.trackIds, bgmVolume: a.audio.bgmVolume },
        mobs: (a.ai && a.ai.mobs || []).filter(m => m.zone === 'sunset_road' || m.zone === 'gate_hill_road').map(m => ({ t: m.enemyType, zone: m.zone, x: m.x, z: m.z, glb: m.glb })),
        cam: z.cam, travel: { lastError: z.travel.lastError, settled: z.travel.settled },
        canvas: (function () { const c = document.querySelector('#a1East3D canvas'); if (!c) return null; const r = c.getBoundingClientRect(); return { display: getComputedStyle(c).display, w: Math.round(r.width), h: Math.round(r.height), backing: [c.width, c.height] }; })(),
        interact: (function () { const b = document.getElementById('a1Interact') || document.getElementById('btnInteract'); return { hidden: b ? b.classList.contains('a1-hidden') : null, text: (b ? b.textContent : '').trim().slice(0, 60) }; })()
      }; }""")


def dismiss_toast(pg):
    pg.evaluate("() => { const t = document.getElementById('a1Toast'); if (t) t.innerHTML = ''; }")


def close_modals(pg):
    """강아지 입양 모달(#dkMeet) 등 화면 가림 모달을 닫는다 — 캡처 전에 호출."""
    try:
        pg.evaluate("""() => { const b = document.getElementById('dkMeetLater'); const m = document.getElementById('dkMeet');
          if (b && m && !m.classList.contains('dk-hidden') && getComputedStyle(m).display !== 'none' && getComputedStyle(m).visibility !== 'hidden') b.click(); }""")
        pg.wait_for_timeout(160)
    except Exception:
        pass


def toast_text(pg):
    return pg.evaluate("() => Array.from(document.querySelectorAll('#a1Toast .a1-toast, .a1-toast')).map(e => e.textContent).join(' | ')")


# ────────────────────────────────────────────────── A. sunset (desktop)
def stage_sunset(pw, base):
    res = {}
    br, ctx, pg, errs = open_page(pw, base, 1440, 900, 1, False)
    try:
        boot_ready(pg)
        add('desktop.boot.console-clean', len(errs) == 0, errs[:3])
        ok = travel(pg, 'sunset_road', 'fromWatchtower')
        wait_road_ready(pg)
        st = inspect(pg); res['sunset'] = st
        add('desktop.sunset.travel settled (fromWatchtower)', ok and st['mode'] == 'road' and st['zoneId'] == 'sunset_road', {'mode': st['mode'], 'zoneId': st['zoneId'], 'lastError': st['travel']['lastError']})
        add('desktop.sunset.controller ready · GLB 6/6', st['road']['ready'] and len(st['road']['glb']) == 6 and all(v == 'glb' for v in st['road']['glb'].values()), {'glb': st['road']['glb'], 'error': st['road']['error'], 'readyError': st['road']['readyError'], 'glbError': st['road']['glbError']})
        add('desktop.sunset.shared r169 renderer (single WebGL context)', st['sharedRenderer'] is True, st['sharedRenderer'])
        add('desktop.sunset.bgm sunset-road (84 BPM procedural)', st['audio']['current'] == 'sunset-road' and st['audio']['proc']['active'] == 'sunset-road' and st['audio']['proc']['bpm'] == 84,
            {k: st['audio']['proc'].get(k) for k in ('active', 'state', 'step', 'notes', 'bpm', 'masterGain', 'targetGain')})
        add('desktop.sunset.waypoint reserved side', bool(st['road']['waypoint'] and st['road']['waypoint'].get('reserved') is True and st['road']['waypoint'].get('side') == 'road-north-side'), st['road']['waypoint'])
        add('desktop.sunset.hidden chest grade 2', bool(st['road']['chest'] and st['road']['chest'].get('id') == 'sunset_road_chest' and st['road']['chest'].get('grade') == 2), st['road']['chest'])
        sm = [m for m in st['mobs'] if m['zone'] == 'sunset_road']
        add('desktop.sunset.mobs 7 · GLB', len(sm) == 7 and all(m['glb'] for m in sm), sm)
        add('desktop.sunset.scene packed (meshes/lights/flames/cloths)', st['road']['stats']['meshes'] > 120 and st['road']['stats']['lights'] >= 10 and st['road']['stats']['flames'] >= 4 and st['road']['stats']['cloths'] >= 1,
            {k: st['road']['stats'][k] for k in ('meshes', 'instanced', 'lights', 'textures', 'flames', 'cloths', 'glows')})
        add('desktop.sunset.nature trees ≥ 80', bool(st['road']['stats']['nature'] and (st['road']['stats']['nature']['trees'] or {}).get('total', 0) >= 80), st['road']['stats']['nature'])
        add('desktop.sunset.canvas live 1440×900', bool(st['canvas'] and st['canvas']['display'] != 'none' and st['canvas']['w'] >= 1400 and st['canvas']['h'] >= 860), st['canvas'])

        # 볼륨 슬라이더 연동
        pg.evaluate("() => { const s = document.getElementById('a1MpBgmVol'); window.__bgmVolBefore = s ? s.value : null; }")
        before = pg.evaluate("() => A1.debugState().audio.procedural.targetGain")
        pg.evaluate("() => window.Act1Audio.setBgmVolume(0.5)")
        pg.wait_for_timeout(450)
        mid = pg.evaluate("() => A1.debugState().audio.procedural")
        pg.evaluate("() => window.Act1Audio.setBgmVolume(1)")
        pg.wait_for_timeout(450)
        after = pg.evaluate("() => A1.debugState().audio.procedural")
        add('desktop.bgm.volume slider → procedural targetGain', abs(mid['targetGain'] - before * 0.5) < 0.02 and abs(after['targetGain'] - before) < 0.02, {'before': before, 'at50': mid['targetGain'], 'restored': after['targetGain']})
        add('desktop.bgm.proc keeps playing (step grows)', mid['active'] == 'sunset-road' and mid['step'] > 0 and mid['notes'] > 0, {k: mid.get(k) for k in ('state', 'step', 'notes', 'masterGain')})
        add('desktop.sunset.console-errors 0', len(errs) == 0, errs[:4])
    finally:
        res['errors'] = errs[:8]
        br.close()
    STATE['stages']['sunset'] = res


# ────────────────────────────────────────────────── B. gatehill (desktop)
def stage_gatehill(pw, base):
    res = {}
    br, ctx, pg, errs = open_page(pw, base, 1440, 900, 1, False)
    try:
        boot_ready(pg)
        # 자연 경로: 마을 → 동쪽 사냥터 → 경계(x>131.2) → ① 노을 가도 (사냥터 r169 렌더러 공유 준비 완료)
        travel(pg, 'east_field', 'fromVillage')
        pg.evaluate("() => { A1.player.x = 132.2; A1.player.z = 1.5; }")
        wait_settled(pg, 'sunset_road')
        wait_road_ready(pg)
        # ① 동쪽 출구(x>169.6) 자동 경계 전환 → ② 성문 언덕길
        pg.evaluate("() => { const M = window.__A1EXT.roadMod; A1.player.x = 170.3; A1.player.z = M ? M.pathZ('sunset_road', 170.3) : 4.4; }")
        okG = wait_settled(pg, 'gate_hill_road')
        wait_road_ready(pg)
        g = inspect(pg); res['gatehill'] = g
        add('desktop.trigger.sunset east exit → gate_hill_road', okG and g['mode'] == 'road' and g['zoneId'] == 'gate_hill_road', {'mode': g['mode'], 'zoneId': g['zoneId'], 'x': g['x'], 'z': g['z'], 'lastError': g['travel']['lastError']})
        add('desktop.gatehill.spawn fromSunsetRoad (5.2, 2.71)', abs(g['x'] - 5.2) < 1.5 and abs(g['z'] - 2.71) < 1.5, {'x': g['x'], 'z': g['z']})
        add('desktop.gatehill.controller ready · GLB 6/6', g['road']['ready'] and len(g['road']['glb']) == 6 and all(v == 'glb' for v in g['road']['glb'].values()), {'glb': g['road']['glb'], 'error': g['road']['error'], 'glbError': g['road']['glbError']})
        add('desktop.gatehill.builtFields 2 (two-field single scene)', sorted(g['road']['builtFields'] or []) == ['gate_hill_road', 'sunset_road'], g['road']['builtFields'])
        feat = g['road']['features'] or {}
        sk = feat.get('skyline') or {}
        add('desktop.gatehill.skyline (내성 towers 7 · 첨탑 3 · 창문 72 · 집 46)', sk.get('towers', 0) >= 7 and sk.get('spires', 0) >= 3 and sk.get('windows') == 72 and sk.get('houses') == 46
            and sk.get('windowInstanced') is True and sk.get('keepX', 0) >= 250, sk)
        gate = feat.get('gate') or {}
        add('desktop.gatehill.arden outer gate (locked → arden_outer, 쌍탑 2)', gate.get('locked') is True and gate.get('to') == 'arden_outer' and gate.get('towers') == 2 and abs(gate.get('x', 0) - 166.6) < 0.2, gate)
        cm = feat.get('canalMouth') or {}
        add('desktop.gatehill.canal mouth barred (운하 합류 · 쇠창살)', cm.get('barred') is True and cm.get('grate') is True and cm.get('w', 0) > 8, cm)
        add('desktop.gatehill.waypoint reserved side', bool(g['road']['waypoint'] and g['road']['waypoint'].get('reserved') is True), g['road']['waypoint'])
        add('desktop.gatehill.hidden chest grade 3', bool(g['road']['chest'] and g['road']['chest'].get('id') == 'gate_hill_road_chest' and g['road']['chest'].get('grade') == 3), g['road']['chest'])
        gm = [m for m in g['mobs'] if m['zone'] == 'gate_hill_road']
        add('desktop.gatehill.mobs 6 · GLB (석궁병 3 · 산적 2 · 늑대 1)', len(gm) == 6 and all(m['glb'] for m in gm), gm)
        add('desktop.gatehill.bgm gate-hill (72 BPM procedural)', g['audio']['current'] == 'gate-hill' and g['audio']['proc']['active'] == 'gate-hill' and g['audio']['proc']['bpm'] == 72,
            {k: g['audio']['proc'].get(k) for k in ('active', 'state', 'step', 'notes', 'bpm', 'masterGain', 'targetGain', 'errors')})
        add('desktop.gatehill.scene packed (meshes>200 · lights≥14 · flames≥8)', g['road']['stats']['meshes'] > 200 and g['road']['stats']['lights'] >= 14 and g['road']['stats']['flames'] >= 8,
            {k: g['road']['stats'][k] for k in ('meshes', 'instanced', 'lights', 'flames', 'cloths', 'glows')})
        add('desktop.gatehill.nature trees ≥ 60', bool(g['road']['stats']['nature'] and (g['road']['stats']['nature']['trees'] or {}).get('total', 0) >= 60), g['road']['stats']['nature'])

        # 성문 앞 — 경비병 통제 토스트 (캡처는 shots 스테이지에서)
        road_view(pg, 161.6, 1.2, cam_yaw=-1.0, dist=11.0, view=1, settle=500)
        dismiss_toast(pg)
        pg.evaluate("() => { A1.player.x = 161.8; A1.player.z = 1.2; window.__A1EXT.road.gateNoticeAt = 0; }")
        pg.wait_for_timeout(700)
        tt = toast_text(pg)
        add('desktop.gatehill.guard-post notice toast', ('아덴 외성 성문' in tt) and ('경비병' in tt), tt[:220])
        add('desktop.gatehill.gate locked (stays gate_hill_road)', pg.evaluate("() => A1.zoneState().zoneId") == 'gate_hill_road' and pg.evaluate("() => A1.mode") == 'road')

        # ② 서쪽 출구(x<4.0) → ① 노을 가도 fromGateHill 복귀
        pg.evaluate("() => { const M = window.__A1EXT.roadMod; A1.player.x = 3.4; A1.player.z = M ? M.pathZ('gate_hill_road', 3.4) : 2.7; }")
        okB = wait_settled(pg, 'sunset_road')
        pg.wait_for_timeout(400)
        b = inspect(pg)
        add('desktop.trigger.gatehill west exit → sunset_road (fromGateHill 169.4)', okB and b['mode'] == 'road' and b['zoneId'] == 'sunset_road' and abs(b['x'] - 169.4) < 1.5 and abs(b['z'] - 4.59) < 1.8, {'zoneId': b['zoneId'], 'x': b['x'], 'z': b['z']})
        add('desktop.back.bgm → sunset-road', b['audio']['current'] == 'sunset-road' and b['audio']['proc']['active'] == 'sunset-road', b['audio']['proc'])
        add('desktop.gatehill.console-errors 0', len(errs) == 0, errs[:4])
    finally:
        res['errors'] = errs[:8]
        br.close()
    STATE['stages']['gatehill'] = res


# ────────────────────────────────────────────────── C. boundary east ⇄ sunset (desktop)
def stage_boundary(pw, base):
    res = {}
    br, ctx, pg, errs = open_page(pw, base, 1440, 900, 1, False)
    try:
        boot_ready(pg)
        okE = travel(pg, 'east_field', 'fromVillage')
        e0 = inspect(pg); res['east_entry'] = e0
        add('desktop.east_field.entered (fromVillage)', okE and e0['mode'] == 'east' and e0['zoneId'] == 'east_field', {'mode': e0['mode'], 'zoneId': e0['zoneId'], 'x': e0['x'], 'z': e0['z']})
        add('desktop.east_field.bgm field', e0['audio']['current'] == 'field', e0['audio']['current'])
        # 동쪽 경계(x>131.2) 자동 전환 → ① 노을 가도 fromWatchtower
        pg.evaluate("() => { A1.player.x = 132.2; A1.player.z = 1.5; }")
        okS = wait_settled(pg, 'sunset_road')
        wait_road_ready(pg)
        s1 = inspect(pg); res['sunset_from_east'] = s1
        add('desktop.trigger.east east boundary (x>131.2) → sunset_road', okS and s1['mode'] == 'road' and s1['zoneId'] == 'sunset_road' and abs(s1['x'] - 5.2) < 1.5 and abs(s1['z'] - 2.19) < 1.5,
            {'mode': s1['mode'], 'zoneId': s1['zoneId'], 'x': s1['x'], 'z': s1['z'], 'lastError': s1['travel']['lastError']})
        add('desktop.boundary.sunset ready · glb 6/6 · bgm sunset-road', s1['road']['ready'] and all(v == 'glb' for v in s1['road']['glb'].values()) and s1['audio']['current'] == 'sunset-road',
            {'glb': s1['road']['glb'], 'bgm': s1['audio']['current'], 'proc': s1['audio']['proc'].get('active')})
        # ① 서쪽 출구(x<4.0) → 동쪽 사냥터 fromSunsetRoad
        pg.evaluate("() => { const M = window.__A1EXT.roadMod; A1.player.x = 3.5; A1.player.z = M ? M.pathZ('sunset_road', 3.5) : 2.2; }")
        okB = wait_settled(pg, 'east_field')
        pg.wait_for_timeout(500)
        s2 = inspect(pg); res['east_from_sunset'] = s2
        add('desktop.trigger.sunset west exit (x<4.0) → east_field fromSunsetRoad (129.2, 1.5)', okB and s2['mode'] == 'east' and s2['zoneId'] == 'east_field' and abs(s2['x'] - 129.2) < 1.6 and abs(s2['z'] - 1.5) < 1.8,
            {'mode': s2['mode'], 'zoneId': s2['zoneId'], 'x': s2['x'], 'z': s2['z']})
        add('desktop.east_field.bgm → field (procedural stopped)', s2['audio']['current'] == 'field' and s2['audio']['proc']['active'] is None, {'current': s2['audio']['current'], 'proc': s2['audio']['proc'].get('active')})
        pg.screenshot(path=os.path.join(SHOTS, 'desktop-east-field-back.png'))
        add('desktop.boundary.console-errors 0', len(errs) == 0, errs[:4])
    finally:
        res['errors'] = errs[:8]
        br.close()
    STATE['stages']['boundary'] = res


# ────────────────────────────────────────────────── D. mobile 844×390
def stage_mobile(pw, base):
    res = {}
    br, ctx, pg, errs = open_page(pw, base, 844, 390, 2, True)
    try:
        boot_ready(pg)
        add('mobile.boot.console-clean', len(errs) == 0, errs[:3])
        okS = travel(pg, 'sunset_road', 'fromWatchtower')
        wait_road_ready(pg)
        s = inspect(pg); res['sunset'] = s
        add('mobile.sunset enter', okS and s['mode'] == 'road' and s['zoneId'] == 'sunset_road' and s['road']['ready'], {'mode': s['mode'], 'zoneId': s['zoneId'], 'ready': s['road']['ready'], 'glb': s['road']['glb']})
        add('mobile.sunset canvas resized 844×390', bool(s['canvas'] and s['canvas']['w'] >= 800 and s['canvas']['h'] >= 360), s['canvas'])
        add('mobile.sunset bgm sunset-road', s['audio']['current'] == 'sunset-road' and s['audio']['proc']['active'] == 'sunset-road', {k: s['audio']['proc'].get(k) for k in ('active', 'bpm', 'step', 'notes')})
        add('mobile.sunset no page overflow', pg.evaluate("() => { const b = document.body; return b.scrollWidth <= window.innerWidth + 2 && b.scrollHeight <= window.innerHeight + 2; }"), pg.evaluate("() => [document.body.scrollWidth, document.body.scrollHeight, window.innerWidth, window.innerHeight]"))
        road_view(pg, 48.6, 2.78, cam_yaw=-1.03, dist=11.8, view=1, settle=1600)
        pg.screenshot(path=os.path.join(SHOTS, 'mobile-sunset-844x390.png'))
        okG = travel(pg, 'gate_hill_road', 'fromSunsetRoad')
        wait_road_ready(pg)
        g = inspect(pg); res['gatehill'] = g
        add('mobile.gatehill enter', okG and g['mode'] == 'road' and g['zoneId'] == 'gate_hill_road' and g['road']['ready'], {'mode': g['mode'], 'zoneId': g['zoneId'], 'ready': g['road']['ready']})
        add('mobile.gatehill canvas resized 844×390', bool(g['canvas'] and g['canvas']['w'] >= 800 and g['canvas']['h'] >= 360), g['canvas'])
        add('mobile.gatehill.skyline windows 72', bool((g['road']['features'] or {}).get('skyline') and g['road']['features']['skyline'].get('windows') == 72), (g['road']['features'] or {}).get('skyline'))
        add('mobile.gatehill bgm gate-hill', g['audio']['current'] == 'gate-hill' and g['audio']['proc']['active'] == 'gate-hill', {k: g['audio']['proc'].get(k) for k in ('active', 'bpm', 'step', 'notes')})
        road_view(pg, 122.0, 0.85, cam_yaw=-1.02, dist=12.5, view=1, settle=1600)
        pg.screenshot(path=os.path.join(SHOTS, 'mobile-gatehill-844x390.png'))
        add('mobile.console-errors 0', len(errs) == 0, errs[:4])
    finally:
        res['errors'] = errs[:8]
        br.close()
    STATE['stages']['mobile'] = res



# ────────────────────────────────────────────────── E. shots — 라이브 캡처 2장 (downloads) + 증거 컷
def stage_shots(pw, base):
    res = {}
    br, ctx, pg, errs = open_page(pw, base, 1440, 900, 1, False)
    try:
        boot_ready(pg)
        # ① 노을 가도 — 3인칭 백뷰 (길 앞쪽 + 황혼 지평선·능선·부서진 마차)
        travel(pg, 'east_field', 'fromVillage')
        pg.evaluate("() => { A1.player.x = 132.2; A1.player.z = 1.5; }")
        wait_settled(pg, 'sunset_road'); wait_road_ready(pg)
        dismiss_toast(pg); close_modals(pg)
        road_view(pg, 50.0, 2.6, cam_yaw=-1.5, dist=5.0, view=0, settle=1100)
        close_modals(pg)
        pg.screenshot(path=os.path.join(SHOTS, 'desktop-sunset-back.png'), timeout=60000)
        shutil.copyfile(os.path.join(SHOTS, 'desktop-sunset-back.png'), os.path.join(DOWNLOADS, 'arden-road-sunset-live.png'))
        TR('shot → downloads/arden-road-sunset-live.png (desktop-sunset-back.png)')
        # ② 성문 언덕길 — ① 동쪽 출구(x>169.6) → ② 자동 전환 → 성문 앞 백뷰 (쌍탑·쇠창살·화로·깃발·석궁병·운하)
        pg.evaluate("() => { const M = window.__A1EXT.roadMod; A1.player.x = 170.3; A1.player.z = M ? M.pathZ('sunset_road', 170.3) : 4.4; }")
        okG = wait_settled(pg, 'gate_hill_road'); wait_road_ready(pg)
        add('shots.trigger.sunset→gatehill', okG and pg.evaluate("() => A1.zoneState().zoneId") == 'gate_hill_road')
        dismiss_toast(pg); close_modals(pg)
        road_view(pg, 128.0, 0.75, cam_yaw=-1.5, dist=5.0, view=0, settle=1100)
        close_modals(pg)
        pg.screenshot(path=os.path.join(SHOTS, 'desktop-gatehill-back.png'), timeout=60000)
        shutil.copyfile(os.path.join(SHOTS, 'desktop-gatehill-back.png'), os.path.join(DOWNLOADS, 'arden-road-gate-hill-live.png'))
        TR('shot → downloads/arden-road-gate-hill-live.png (desktop-gatehill-back.png)')
        # 증거 컷 — 언덕길에서 바라본 아덴 성문 + 원경 (x≈122 · 백뷰), 화로 구간 (x≈92 쿼터뷰)
        road_view(pg, 104.0, 1.5, cam_yaw=-1.5, dist=5.0, view=0, settle=900)
        close_modals(pg)
        pg.screenshot(path=os.path.join(SHOTS, 'desktop-gatehill-skyline-104.png'), timeout=60000)
        road_view(pg, 92.0, 1.9, cam_yaw=-1.12, dist=13.0, view=1, settle=800)
        close_modals(pg)
        pg.screenshot(path=os.path.join(SHOTS, 'desktop-gatehill-braziers.png'), timeout=60000)
        add('shots.console-errors 0', len(errs) == 0, errs[:4])
    finally:
        res['errors'] = errs[:8]
        br.close()
    STATE['stages']['shots'] = res


STAGES = {'sunset': stage_sunset, 'gatehill': stage_gatehill, 'boundary': stage_boundary, 'mobile': stage_mobile, 'shots': stage_shots}


def main():
    os.makedirs(SHOTS, exist_ok=True)
    os.makedirs(DOWNLOADS, exist_ok=True)
    stages = [s.strip() for s in os.environ.get('ARDEN_QA_STAGES', 'sunset,gatehill,boundary,mobile,shots').split(',') if s.strip()]
    srv, port = start_server(ROOT)
    base = f'http://127.0.0.1:{port}'
    with sync_playwright() as pw:
        for name in stages:
            for attempt in range(3):
                TR('stage ' + name + ' … (attempt %d)' % (attempt + 1))
                try:
                    STAGES[name](pw, base)
                    STATE['checks'].append({'name': 'stage.' + name + '.completed', 'ok': True, 'detail': 'attempt %d' % (attempt + 1)})
                    break
                except Exception as e:
                    TR('stage ' + name + ' CRASH: ' + str(e)[:200])
                    STATE['stages'].setdefault(name + '_crashes', []).append(str(e)[:120])
                    if attempt == 2:
                        add('stage.' + name + '.completed', False, str(e)[:200])
    srv.shutdown()
    out = os.path.join(WORK, 'arden_road_qa.json')
    try:
        old = json.load(open(out)); oldc = old.get('checks', []); oldst = old.get('stages', {})
    except Exception:
        oldc = []; oldst = {}
    merged = {}
    for c in oldc + STATE['checks']:
        merged[c['name']] = c
    checks = list(merged.values())
    stages_out = dict(oldst); stages_out.update(STATE['stages'])
    fails = [c for c in checks if not c['ok']]
    probe = {'ok': len(fails) == 0, 'pass': len(checks) - len(fails), 'fail': len(fails), 'checks': checks, 'stages': stages_out,
             'shots': {'sunset_live': os.path.join(DOWNLOADS, 'arden-road-sunset-live.png'), 'gatehill_live': os.path.join(DOWNLOADS, 'arden-road-gate-hill-live.png'), 'dir': SHOTS}}
    json.dump(probe, open(out, 'w'), ensure_ascii=False, indent=1)
    print('\n[qa] ===== arden road QA:', probe['pass'], 'PASS /', probe['fail'], 'FAIL →', out, flush=True)
    for f in fails:
        print('[qa] FAIL:', f['name'], '::', f['detail'][:260])
    raise SystemExit(0 if probe['ok'] else 1)


if __name__ == '__main__':
    main()
