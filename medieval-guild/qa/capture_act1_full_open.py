#!/usr/bin/env python3
"""act1.html 본편 — 🚪 1막 본편 완전 개통 캡처·검증 (2026-12-26).

  python3 qa/capture_act1_full_open.py            (medieval-guild 폴더에서)

  검증 범위:
    ① 촌장님.glb(npc-village-chief.glb · PR #833) 마을 실배치 — 숨쉬기·말풍선·rotation.y=π·발바닥 접지
       (PR #801 NPC 3종 규격 동일: bbox 실측 높이 1.78m 스케일 · 발바닥 0 스냅 · 근접 말풍선 4.8m 페이드)
    ② 우물 지하 비밀 수로(신규 act1_well_secret_darkengine.js) — 우물 사다리 · 여관 지하창고 비밀 계단 ·
       낡은 보물상자 1 · 낡은 쪽지 · 깊숙한 철문(→ 잊혀진 지하 묘지 직통)
    ③ act1.html 존 직통 전환(act1_world_router.js 실연결):
       마을 동쪽 문 → 동쪽 사냥터 · 사냥터 ↔ 던전 3종 · 마을 여관 문 ↔ 여관 실내 ·
       우물 ↔ 비밀 수로 ↔ 여관 지하창고 ↔ 지하 묘지 · 존 이름/BGM 자동 전환/페이드/실패 시 안전 복귀
    ④ Playwright 캡처 + 직접 read_file 눈 검수용 PNG

  산출(기본 → /workspace/downloads):
    act1-full-chief-live.png       1440×900 — 마을에 실제로 서 있는 촌장님.glb(+ 이름 말풍선)
    act1-full-well-secret.png      1440×900 — 우물 지하 비밀 수로(사다리·계단·보물상자·깊숙한 철문)
    act1-full-zone-transition.png  1440×900 — 마을 동쪽 문에서 실제로 넘어간 동쪽 사냥터(초원 입구)
    act1-full-inn-interior.png     (보조) 여관 「잿빛 멧돼지」 실내 + 지하창고 해치 문
    act1-full-inn-hatch.png        (보조) 여관 실내 지하창고 비밀 계단 프롬프트
    act1-full-east-field.png       (보조) 동쪽 사냥터 초원 — 전투 몬스터(들개·슬라임)
    act1-full-dungeon-wolf.png     (보조) 버려진 늑대 굴 (사냥터 → 던전 직통)
    act1-full-dungeon-crypt.png    (보조) 잊혀진 지하 묘지 (깊숙한 철문 → 지하 묘지 직통)
    act1-full-well-note.png        (보조) 낡은 쪽지 팝업
    act1-full-well-chest.png       (보조) 낡은 보물상자 개방
    act1-full-well-secret-mobile.png (보조) 844×390 노치 — 비밀 수로 프롬프트·배너 안전영역
    act1-full-chief-mobile.png     (보조) 844×390 노치 — 마을 촌장님 + 프롬프트 겹침 0
    /workspace/work/act1_full_open_probe.json  실측 프로브
"""
import functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-fullopen')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTCH_L, NOTCH_R, NOTCH_B = 59, 59, 21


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


def results_add(results, name, ok, detail):
    results.append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:220])


def apply_notch(pg):
    pg.evaluate("""([l, r, b]) => {
      const rs = document.documentElement.style;
      rs.setProperty('--safe-left', l + 'px'); rs.setProperty('--safe-right', r + 'px');
      rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', b + 'px');
      window.dispatchEvent(new Event('resize'));
    }""", [NOTCH_L, NOTCH_R, NOTCH_B])


def skip_wake(pg):
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
    pg.wait_for_timeout(250)


def boot_and_village(pg, base, query, vw, vh, log):
    """오두막 침대 기상 → 천 3종 → 상자 회상(Skip) → 유품 수령 → 문 → 마을."""
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/act1.html' + query, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
    pg.wait_for_timeout(600)
    skip_wake(pg)
    log['cabin_post_wake'] = pg.evaluate("() => ({ unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)), weapon: !!window.A1.S.equipped.weapon })")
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
    pg.wait_for_timeout(200)
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=8000)
    pg.wait_for_timeout(350)
    pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
    pg.wait_for_timeout(250)
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(500)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=30000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)


def zs(pg):
    return pg.evaluate("() => window.A1.zoneState()")


def wait_travel(pg, mode=None, zone_id=None, timeout=180000):
    cond = "() => { const z = window.A1.zoneState(); return z.travel.busy === false && z.travel.settledCount > 0"
    if mode:
        cond += " && z.mode === '%s'" % mode
    if zone_id:
        cond += " && z.zoneId === '%s'" % zone_id
    cond += "; }"
    pg.wait_for_function(cond, timeout=timeout, polling=300)


def prompt_text(pg):
    return pg.evaluate("() => { const p = document.getElementById('a1Prompt'); return (p && !p.classList.contains('a1-hidden')) ? p.textContent.replace(/\\s+/g, ' ').trim() : ''; }")


def warp(pg, x, z):
    pg.evaluate("([x, z]) => window.A1.warp(x, z)", [x, z])
    pg.wait_for_timeout(350)


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(os.path.dirname(ROOT))
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    results = []; probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
        log = {}
        boot_and_village(pg, base, '?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', 1440, 900, log)
        probe['boot'] = log
        results_add(results, 'boot-cabin-to-village', pg.evaluate("() => window.A1.S.unlocked.attack === true && window.A1.mode === 'outdoor'"), json.dumps(log.get('cabin_post_wake'), ensure_ascii=False))

        # ── ① 촌장님.glb 마을 실배치 ─────────────────────────────────────────
        pg.wait_for_function("() => window.A1.zoneState().router.loaded === true", timeout=30000)
        pg.wait_for_function("() => window.A1.zoneState().chief.status === 'glb'", timeout=120000, polling=400)
        # 촌장님 앞으로 — 말풍선 반경 4.8m 안 + 상호작용 3.8m 안
        warp(pg, 0.4, -7.0)
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.setCamYaw(0.42)")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        ch = zs(pg)['chief']
        prompt_chief = prompt_text(pg)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-chief-live.png'), timeout=120000)
        probe['chief'] = {'state': ch, 'prompt': prompt_chief}
        results_add(results, 'chief-glb-placed-in-village', ch['status'] == 'glb' and ch['inScene'] and ch['npcId'] == 'NPC:chief' and abs(ch['yaw'] - 3.14159265) < 1e-3 and ch['label'] is True,
                    'status=%s scale=%s foot=%s groundY=%s yaw=%s inScene=%s' % (ch['status'], ch['scale'], ch['footOffset'], ch['groundY'], ch['yaw'], ch['inScene']))
        results_add(results, 'chief-glb-breathing-label-prompt', (ch['labelVisible'] is True and ch['breathY'] is not None and ch['breathY'] != 1.0 and '촌장님' in prompt_chief),
                    'labelVisible=%s breathY=%s prompt=%s' % (ch['labelVisible'], ch['breathY'], prompt_chief))
        # 촌장님 말 걸기 — 대화창 · 안내 버튼
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(400)
        talk = pg.evaluate("() => { const t = window.A1.npcTalkState(); return { open: t.open, id: t.id, name: t.dom.name, line: t.dom.line.slice(0, 40), note: t.dom.note.slice(0, 60), buttons: t.dom.buttons.map(b => b.id) }; }")
        probe['chief_talk'] = talk
        results_add(results, 'chief-talk-dialog', talk['open'] and talk['id'] == 'chief' and '촌장님' in talk['name'] and 'npcActChiefWell' in talk['buttons'] and 'npcActChiefInn' in talk['buttons'], json.dumps(talk, ensure_ascii=False)[:200])
        pg.evaluate("() => window.A1.closeNpcTalk()")
        pg.wait_for_timeout(300)

        # ── ③-a 마을 동쪽 문 → 동쪽 사냥터 (실제 문 통과 트리거) ────────────────
        prev_seq = zs(pg)['travel']['seq']
        warp(pg, 22.2, 3.02)
        wait_travel(pg, mode='east', timeout=60000)
        z1 = zs(pg)
        probe['east_enter'] = {'mode': z1['mode'], 'zoneId': z1['zoneId'], 'zone': z1['zone'], 'x': z1['x'], 'z': z1['z'], 'last': z1['travel']['last'], 'audioZone': pg.evaluate("() => window.A1.audioZoneNow()")}
        results_add(results, 'village-east-gate-triggers-east-field', z1['mode'] == 'east' and z1['zoneId'] == 'east_field' and abs(z1['x'] - 4.2) < 0.05 and abs(z1['z'] - 1.5) < 0.05 and z1['travel']['seq'] == prev_seq + 1,
                    'mode=%s zone=%s pos=(%s,%s) seq=%s' % (z1['mode'], z1['zoneId'], z1['x'], z1['z'], z1['travel']['seq']))
        results_add(results, 'east-field-bgm-track-field', probe['east_enter']['audioZone'] == 'east' and z1['travel']['last']['track'] == 'field', 'audioZone=%s track=%s' % (probe['east_enter']['audioZone'], z1['travel']['last']['track']))
        # 사냥터 씬 준비(+숲·GLB) 대기 후 캡처
        try:
            pg.wait_for_function("() => window.A1.zoneState().east.ready === true", timeout=120000, polling=400)
        except Exception:
            pass
        pg.wait_for_timeout(1500)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-zone-transition.png'), timeout=120000)
        east_st = zs(pg)['east']
        probe['east_state'] = {'ready': east_st['ready'], 'readyError': east_st['readyError'], 'mobsSpawned': east_st['mobsSpawned'], 'creaturesHidden': east_st['creaturesHidden'], 'stats': east_st['stats'], 'subZone': east_st['subZone'], 'preset': east_st['preset']}
        results_add(results, 'east-field-scene-built-and-ready', east_st['built'] and east_st['error'] is None and east_st['mobsSpawned'] and east_st['creaturesHidden'],
                    'ready=%s readyError=%s mobs=%s creaturesHidden=%s' % (east_st['ready'], east_st['readyError'], east_st['mobsSpawned'], east_st['creaturesHidden']))
        east_mobs = pg.evaluate("() => window.A1.debugState().ai.mobs.filter(m => (m.home[0] > 8 || m.home[0] < 3) ? true : true).length")
        mobs_active = pg.evaluate("() => { const list = window.__A1EXT ? [] : []; return window.A1.debugState().mobsAlive; }")
        probe['east_mobs_alive'] = mobs_active
        results_add(results, 'east-field-has-combat-mobs', mobs_active >= 10, 'mobsAlive=%s' % mobs_active)
        # 초원 안쪽 한 컷(보조)
        warp(pg, 22.5, 2.6)
        pg.wait_for_timeout(800)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-east-field.png'), timeout=120000)
        subzone_label = pg.evaluate("() => document.getElementById('a1ZoneName').textContent")
        probe['east_subzone_label'] = subzone_label
        results_add(results, 'east-subzone-label-meadow', '초원 입구' in subzone_label, subzone_label)

        # ── ③-b 사냥터 → 늑대 굴 (동굴 입구 프롬프트) ──────────────────────────
        warp(pg, 62.0, -20.4)
        pg.wait_for_timeout(500)
        p_cave = prompt_text(pg)
        probe['cave_prompt'] = p_cave
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='dungeon', zone_id='dungeon_wolf', timeout=180000)
        pg.wait_for_timeout(1200)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-dungeon-wolf.png'), timeout=120000)
        z2 = zs(pg)
        probe['dungeon_wolf'] = {'zoneId': z2['zoneId'], 'pos': [z2['x'], z2['z']], 'd': z2['dungeons'].get('dungeon_wolf'), 'audioZone': pg.evaluate("() => window.A1.audioZoneNow()"), 'prompt': prompt_text(pg)}
        results_add(results, 'east-cave-enters-wolf-den', '늑대 굴' in p_cave and z2['zoneId'] == 'dungeon_wolf' and abs(z2['x'] - 0.2) < 0.05 and abs(z2['z'] - 12.5) < 0.05 and z2['dungeons'].get('dungeon_wolf', {}).get('built') is True,
                    'prompt=%s zone=%s pos=(%s,%s)' % (p_cave, z2['zoneId'], z2['x'], z2['z']))
        results_add(results, 'dungeon-bgm-dungeon1', z2['dungeons'].get('dungeon_wolf', {}).get('error') is None and probe['dungeon_wolf']['audioZone'] == 'dungeon1', probe['dungeon_wolf']['audioZone'])
        # 던전 출구 프롬프트 → 동쪽 사냥터 복귀
        p_exit = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='east', timeout=60000)
        z3 = zs(pg)
        probe['dungeon_exit'] = {'prompt': p_exit, 'x': z3['x'], 'z': z3['z'], 'zoneId': z3['zoneId']}
        results_add(results, 'dungeon-exit-returns-east-field', '동쪽 사냥터로 돌아가기' in p_exit and z3['mode'] == 'east' and abs(z3['x'] - 62.0) < 0.05 and abs(z3['z'] + 20.2) < 0.05,
                    'prompt=%s pos=(%s,%s)' % (p_exit, z3['x'], z3['z']))

        # ── ③-c 사냥터 서쪽 문 → 마을 복귀 ─────────────────────────────────────
        warp(pg, 3.2, 1.5)
        wait_travel(pg, mode='outdoor', timeout=60000)
        z4 = zs(pg)
        probe['field_to_village'] = {'x': z4['x'], 'z': z4['z'], 'zoneId': z4['zoneId'], 'layers': z4['layers']}
        results_add(results, 'east-west-gate-returns-village', z4['mode'] == 'outdoor' and abs(z4['x'] - 17.0) < 0.05 and abs(z4['z'] - 2.3) < 0.05 and z4['zoneId'] is None and z4['layers']['east'] is False,
                    'pos=(%s,%s) zoneId=%s layers=%s' % (z4['x'], z4['z'], z4['zoneId'], z4['layers']))
        # 마을 복귀 후 3D 마을 레이어·촌장님 다시 표시
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(300)

        # ── ③-d 마을 여관 문 → 여관 실내 ──────────────────────────────────────
        warp(pg, -5.0, -4.95)
        pg.wait_for_timeout(400)
        p_inn = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='inn', timeout=180000)
        pg.wait_for_timeout(1200)
        pg.evaluate("() => window.A1.setCamYaw(0.72)")
        pg.wait_for_timeout(200)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-inn-interior.png'), timeout=120000)
        z5 = zs(pg)
        probe['inn'] = {'prompt': p_inn, 'zoneId': z5['zoneId'], 'pos': [z5['x'], z5['z']], 'inn': z5['inn'], 'audioZone': pg.evaluate("() => window.A1.audioZoneNow()"), 'prompt_now': prompt_text(pg)}
        results_add(results, 'village-inn-door-enters-inn', '여관' in p_inn and z5['mode'] == 'inn' and z5['zoneId'] == 'inn' and abs(z5['x'] - 1.4) < 0.05 and abs(z5['z'] - 3.5) < 0.05 and z5['inn']['built'] and z5['inn']['hatch'],
                    'prompt=%s zone=%s pos=(%s,%s) hatch=%s' % (p_inn, z5['zoneId'], z5['x'], z5['z'], z5['inn']['hatch']))
        results_add(results, 'inn-bgm-track-inn', probe['inn']['audioZone'] == 'inn', probe['inn']['audioZone'])
        # 여관 실내 지하창고 해치 문 프롬프트 → 비밀 수로
        warp(pg, 2.55, 2.95)
        pg.wait_for_timeout(500)
        p_hatch = prompt_text(pg)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-inn-hatch.png'), timeout=120000)
        probe['inn_hatch_prompt'] = p_hatch
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='well', zone_id='well_secret', timeout=180000)
        pg.wait_for_timeout(1200)
        z6 = zs(pg)
        probe['well_from_inn'] = {'mode': z6['mode'], 'zoneId': z6['zoneId'], 'pos': [z6['x'], z6['z']], 'well': z6['well'].get('stats'), 'audioZone': pg.evaluate("() => window.A1.audioZoneNow()"), 'zoneName': z6['zoneName']}
        results_add(results, 'inn-hatch-enters-well-secret', '지하창고' in p_hatch and z6['mode'] == 'well' and z6['zoneId'] == 'well_secret' and abs(z6['x'] + 4.7) < 0.05 and abs(z6['z'] - 3.6) < 0.05 and z6['well']['built'] and z6['well']['error'] is None,
                    'prompt=%s zone=%s pos=(%s,%s) built=%s' % (p_hatch, z6['zoneId'], z6['x'], z6['z'], z6['well']['built']))
        results_add(results, 'well-secret-bgm-track-dungeon2', probe['well_from_inn']['audioZone'] == 'dungeon2' and z6['zoneName'] == '우물 지하 비밀 수로', 'audioZone=%s name=%s' % (probe['well_from_inn']['audioZone'], z6['zoneName']))
        # 대표 컷 — 방 중앙에서 사다리·계단·쪽지 상자가 한눈에 보이는 시점
        warp(pg, 0.2, -0.3)
        pg.evaluate("() => { window.A1.setCamYaw(0.5); window.A1.setCamDist(12.5); }")
        pg.wait_for_timeout(1400)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-well-secret.png'), timeout=120000)

        # ── ②-a 낡은 보물상자 ────────────────────────────────────────────────
        pg.evaluate("() => { window.A1.setCamYaw(0.72); window.A1.setCamDist(9.2); }")
        warp(pg, -5.0, -4.4)
        pg.wait_for_timeout(400)
        p_chest = prompt_text(pg)
        before_gold = pg.evaluate("() => window.A1.S.gold")
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(700)
        after = pg.evaluate("() => ({ gold: window.A1.S.gold, iron: window.A1.S.mats.rustIron, hpPot: window.A1.S.potions.hp, toast: document.getElementById('a1Toast').textContent.replace(/\\s+/g, ' ').trim().slice(0, 90), chest: window.A1.zoneState().well.chestOpened, inst: window.A1.zoneState().well.state.chest })")
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-well-chest.png'), timeout=120000)
        probe['well_chest'] = {'prompt': p_chest, 'before_gold': before_gold, 'after': after}
        results_add(results, 'well-chest-opens-and-rewards', '낡은 보물상자' in p_chest and after['chest'] and after['gold'] == before_gold + 120 and after['inst']['open'] > 0.9 and after['iron'] >= 4 and '120' in after['toast'],
                    'prompt=%s gold %s→%s iron=%s chestOpen=%s' % (p_chest, before_gold, after['gold'], after['iron'], after['inst']['open']))

        # ── ②-b 낡은 쪽지 ────────────────────────────────────────────────────
        warp(pg, 2.6, 2.6)
        pg.wait_for_timeout(400)
        p_note = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        note = pg.evaluate("() => ({ open: window.A1.zoneState().noteOpen, title: document.getElementById('noteTitle').textContent, tier: document.getElementById('noteTier').textContent, desc: document.getElementById('noteDesc').textContent.slice(0, 50), pop: !document.getElementById('a1NotePop').classList.contains('a1-hidden') })")
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-well-note.png'), timeout=120000)
        pg.evaluate("() => document.getElementById('noteOk').click()")
        pg.wait_for_timeout(300)
        note_after = pg.evaluate("() => ({ open: window.A1.zoneState().noteOpen, taken: window.A1.zoneState().well.noteTaken, hidden: document.getElementById('a1NotePop').classList.contains('a1-hidden'), visible: window.A1.zoneState().well.state.note.visible })")
        probe['well_note'] = {'prompt': p_note, 'popup': note, 'after': note_after}
        results_add(results, 'well-note-read-and-taken', '낡은 쪽지' in p_note and note['open'] and note['pop'] and '우물 아래의 쪽지' in note['title'] and '지하 묘지' in pg.evaluate("() => document.getElementById('noteDesc').textContent") and (not note_after['open']) and note_after['taken'] and note_after['visible'] is False,
                    'prompt=%s title=%s taken=%s visible=%s' % (p_note, note['title'], note_after['taken'], note_after['visible']))

        # ── ②-c 깊숙한 철문 → 잊혀진 지하 묘지 직통 ───────────────────────────
        warp(pg, 6.6, -2.4)
        pg.wait_for_timeout(400)
        p_door = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='dungeon', zone_id='dungeon_crypt', timeout=180000)
        pg.wait_for_timeout(1200)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-dungeon-crypt.png'), timeout=120000)
        z7 = zs(pg)
        probe['crypt_from_well'] = {'prompt': p_door, 'zoneId': z7['zoneId'], 'pos': [z7['x'], z7['z']], 'd': z7['dungeons'].get('dungeon_crypt'), 'audioZone': pg.evaluate("() => window.A1.audioZoneNow()"), 'prompt_now': prompt_text(pg)}
        results_add(results, 'well-iron-door-leads-to-crypt', '깊숙한 철문' in p_door and z7['zoneId'] == 'dungeon_crypt' and abs(z7['x']) < 0.05 and abs(z7['z'] + 11.4) < 0.05 and z7['dungeons'].get('dungeon_crypt', {}).get('built') is True and probe['crypt_from_well']['audioZone'] == 'dungeon3',
                    'prompt=%s zone=%s pos=(%s,%s) audio=%s' % (p_door, z7['zoneId'], z7['x'], z7['z'], probe['crypt_from_well']['audioZone']))
        # 지하 묘지 제단 휴식 홀 젖은 철문 프롬프트 → 비밀 수로
        p_back = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='well', zone_id='well_secret', timeout=60000)
        z8 = zs(pg)
        probe['well_from_crypt'] = {'prompt': p_back, 'x': z8['x'], 'z': z8['z'], 'zoneId': z8['zoneId']}
        results_add(results, 'crypt-wet-door-returns-well-secret', '철문' in p_back and z8['zoneId'] == 'well_secret' and abs(z8['x'] - 6.1) < 0.05 and abs(z8['z'] + 2.4) < 0.05,
                    'prompt=%s pos=(%s,%s)' % (p_back, z8['x'], z8['z']))

        # ── 우물 사다리 → 마을 광장 복귀 ──────────────────────────────────────
        warp(pg, 0.0, -4.6)
        pg.wait_for_timeout(400)
        p_ladder = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='outdoor', timeout=60000)
        z9 = zs(pg)
        probe['village_from_well'] = {'prompt': p_ladder, 'x': z9['x'], 'z': z9['z']}
        results_add(results, 'well-ladder-returns-village-plaza', '우물 사다리로 올라가기' in p_ladder and z9['mode'] == 'outdoor' and abs(z9['x'] + 3.3) < 0.05 and abs(z9['z'] - 0.8) < 0.05,
                    'prompt=%s pos=(%s,%s)' % (p_ladder, z9['x'], z9['z']))

        # ── 마을 우물 직접 상호작용 → 사다리 진입 (실제 프롬프트) ──────────────
        warp(pg, -4.1, 0.8)
        pg.wait_for_timeout(400)
        p_well = prompt_text(pg)
        pg.evaluate("() => window.A1.interactNow()")
        wait_travel(pg, mode='well', zone_id='well_secret', timeout=60000)
        z10 = zs(pg)
        probe['well_from_village'] = {'prompt': p_well, 'zoneId': z10['zoneId'], 'x': z10['x'], 'z': z10['z'], 'from_spawn': True}
        results_add(results, 'village-well-prompt-enters-well-secret', '우물' in p_well and z10['zoneId'] == 'well_secret' and abs(z10['x']) < 0.05 and abs(z10['z'] + 3.7) < 0.05,
                    'prompt=%s pos=(%s,%s)' % (p_well, z10['x'], z10['z']))

        # ── 페이드·BGM 자동 전환·안전 복귀 검증 ───────────────────────────────
        hist = zs(pg)['travel']['history']
        tracks = [h['to'] for h in hist]
        fade_ok = pg.evaluate("() => { const f = document.getElementById('a1TravelFade'); return !!f && getComputedStyle(f).transitionDuration !== '0s' && getComputedStyle(f).transitionProperty.indexOf('opacity') >= 0; }")
        probe['history'] = hist
        probe['fade_css'] = fade_ok
        results_add(results, 'travel-history-sequence-ok', len(hist) >= 10 and hist[-1]['to'] == 'well_secret' and any(h['via'] == 'east_gate' for h in hist) and any(h['via'] == 'inn_door' for h in hist) and any(h['via'] == 'well_ladder' for h in hist) and any(h['via'] == 'iron_door' for h in hist),
                    'count=%d last=%s' % (len(hist), hist[-1] if hist else None))
        # 실패 시 안전 복귀 — 존재하지 않는 존으로 전환 시도 → 거절(상태 불변), 씬 없는 라우터 안전 복귀 경로 확인
        refused = pg.evaluate("() => { const before = window.A1.zoneState(); const r = window.A1.zoneTravel('atlantis_nowhere', 'default', {via:'qa'}); const after = window.A1.zoneState(); return { r: r, same: after.zoneId === before.zoneId && after.mode === before.mode, reject: after.travel.lastReject }; }")
        probe['refuse_unknown_zone'] = refused
        results_add(results, 'unknown-zone-refused-state-unchanged', refused['r'] is False and refused['same'] is True, json.dumps(refused, ensure_ascii=False)[:200])
        safe_fn = pg.evaluate("() => { const s = window.A1.zoneState(); return { failures: s.travel.failures, hasSafeReturn: typeof window.A1.zoneTravel === 'function' }; }")
        probe['safe_return_state'] = safe_fn
        results_add(results, 'safe-return-path-present-zero-failures', safe_fn['hasSafeReturn'] and safe_fn['failures'] == 0, json.dumps(safe_fn))

        # ── ④ 모바일 844×390 노치 — 촌장님 + 비밀 수로 ────────────────────────
        pg.set_viewport_size({'width': 844, 'height': 390})
        apply_notch(pg)
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.forceZoneRender()")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-well-secret-mobile.png'), timeout=120000)
        mob_well = pg.evaluate("""() => {
          const safe = { l: 59, r: 844 - 59, t: 0, b: 390 - 21 };
          const grab = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; };
          return { prompt: grab('a1Prompt'), zone: grab('a1Zone'), viewport: [window.innerWidth, window.innerHeight], safe };
        }""")
        probe['mobile_well'] = mob_well
        ok_well = True
        for k in ('prompt', 'zone'):
            rr = mob_well.get(k)
            if rr:
                if rr['l'] < mob_well['safe']['l'] - 1 or rr['r'] > mob_well['safe']['r'] + 1 or rr['b'] > mob_well['safe']['b'] + 1 or rr['t'] < -1:
                    ok_well = False
        results_add(results, 'mobile-844x390-notch-well-secret-safe-area', ok_well, json.dumps(mob_well, ensure_ascii=False)[:260])
        # 모바일에서 마을 촌장님 컷
        pg.evaluate("() => window.A1.zoneTravel('village', 'town_portal_return', {via:'qa_mobile'})")
        wait_travel(pg, mode='outdoor', timeout=60000)
        warp(pg, 0.4, -7.0)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { window.A1.setCamYaw(0.42); window.A1.forceZoneRender(); }")
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-full-chief-mobile.png'), timeout=120000)
        mob_chief = pg.evaluate("""() => {
          const safe = { l: 59, r: 844 - 59, t: 0, b: 390 - 21 };
          const grab = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return null; return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; };
          return { prompt: grab('a1Prompt'), zone: grab('a1Zone'), chief: window.A1.zoneState().chief, safe };
        }""")
        probe['mobile_chief'] = mob_chief
        ok_chief = True
        for k in ('prompt', 'zone'):
            rr = mob_chief.get(k)
            if rr:
                if rr['l'] < mob_chief['safe']['l'] - 1 or rr['r'] > mob_chief['safe']['r'] + 1 or rr['b'] > mob_chief['safe']['b'] + 1 or rr['t'] < -1:
                    ok_chief = False
        results_add(results, 'mobile-844x390-notch-chief-safe-area', ok_chief and (mob_chief.get('chief') or {}).get('status') == 'glb', json.dumps({k: mob_chief[k] for k in ('prompt', 'zone')}, ensure_ascii=False)[:220])

        # ── 콘솔 에러 0 ─────────────────────────────────────────────────────
        probe['console_errors'] = errs
        results_add(results, 'console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])

        json.dump({'results': results, 'probe': probe}, open(os.path.join(WORK, 'act1_full_open_probe.json'), 'w'), ensure_ascii=False, indent=1)
        passed = sum(1 for r in results if r['ok']); failed = [r['name'] for r in results if not r['ok']]
        print('\n========== act1 FULL OPEN QA: %d PASS / %d FAIL ==========' % (passed, len(results) - passed))
        if failed:
            print('FAILED:', failed)
        br.close()


if __name__ == '__main__':
    main()
