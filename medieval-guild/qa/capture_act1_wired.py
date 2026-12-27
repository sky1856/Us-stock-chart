#!/usr/bin/env python3
"""act1.html 본편 통합 배선(#843 · #844 + 회색 몹 공중부양 · 모바일 유품 팝업 수정) 캡처·검증 (2026-12-26).

  python3 qa/capture_act1_wired.py

  검증 범위 (PR #843 · PR #844 6모듈 —— window.Act1Wired 실배선):
    · #1 레벨업 자유 스탯(+3점) · #2 이동 속도 · #3 공격 속도 (player_stats_speed.js)
    · #4 자동 저장·이어하기 · #5 가벼운 사망·부활 (save_and_respawn.js)
    · #7 가로 전체화면 · #10 2.5초 앤틱골드 서임 배너 (landscape_fullscreen · rank_ceremony)
    · #5 군마 호루라기·탑승 175%·질주 210%·마상 베기·안장 가방 +12칸 (mount_system)
    · #9 선공/비선공 & 몰림 방지 AI (enemy_ai_balance) — 들쥐·슬라임 비선공 / 늑대·고블린 선공, 상한 2, 리쉬 12~14m
    · 시각 버그 ①: 마을 안전지대 회색 임시 몹 0 + 사냥터 .glb 몹 지면 접지(minY=0)
    · 시각 버그 ②: 모바일 844×390 유품 팝업 세로 넘침 0
    · 2026-12-27 수정 검증:
        - 동쪽 사냥터 전 몹 .glb 부착 · 절차 상자 폴백 숨김(같은 타입 2번째 이후 몹 GLB 로딩 경합 수정)
        - wolf-2 스폰 (59.0, −2.5) — 안전지대 밖·수관 밖 열린 잔디
        - 유품 팝업 "1단계 유품 · 공격력 +18" 표기 = 실제 스탯(equipBonus atk +18) 일치

  산출(기본 → /workspace/downloads · WIRED_PREFIX 로 파일 접두어 변경 가능):
    act1-wired-stats-bag.png       1440×900 — 가방/캐릭터 창 스탯 분배(+버튼) + 이동/공격 속도 표시
    act1-wired-village-clean.png   1440×900 — 마을 3인칭 백뷰 — 지붕·하늘 위 회색 몹 0
    act1-wired-east-field-mobs.png 1440×900 — 동쪽 사냥터 .glb 몹 접지 + 선공 추격
    act1-wired-mobile-heirloom.png  844×390 — 모바일 유품 팝업 넘침 0
    act1-wired-rank-ceremony.png   1440×900 — 2.5초 앤틱골드 명조 서임 배너 실발동
    /workspace/work/act1_wired_probe.json  실측 프로브
"""
import functools, http.server, json, os, socketserver, threading
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = os.environ.get('WIRED_OUT', '/workspace/downloads')
WIRED_PREFIX = os.environ.get('WIRED_PREFIX', 'act1-wired')
PROBE_JSON = os.environ.get('WIRED_PROBE', os.path.join('/workspace/work', 'act1_wired_probe.json'))
WORK = '/workspace/work'
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()

class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64

def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

RESULTS = []
def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:400]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:260], flush=True)

def go_east(pg):
    for _ in range(80):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
        if ok: break
        pg.wait_for_timeout(250)
    pg.wait_for_function("() => window.A1.debugState().mode === 'east'", timeout=90000, polling=300)
    pg.wait_for_function("() => window.A1.debugState().ai.mobs.filter(m => m.zone === 'east').length >= 8", timeout=30000, polling=300)

def go_village(pg):
    for _ in range(40):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('village', 'fromField', { via: 'west_gate' }); } catch (e) { return false; } }")
        if ok: break
        pg.wait_for_timeout(250)
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=60000, polling=300)

def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    errs = []
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        errs_all = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        def _on_console(m):
            if m.type != 'error':
                return
            errs_all.append(m.text[:240])
            # r147 GLTFLoader 의 텍스처 blob 디코드 경합 경고(헤드리스 전용 · 로드 성공 폴백 있음)는 오류로 치지 않는다
            if "GLTFLoader: Couldn't load texture blob" in m.text:
                return
            errs.append('console:' + m.text[:240])
        pg.on('console', _on_console)
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
        pg.wait_for_timeout(300)
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=10000)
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
        # 문 열고 마을로
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=30000)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(800)
        try:
            pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=120000, polling=300)
        except Exception:
            pass

        # ── ① 마을 3인칭 백뷰 — 지붕·하늘 위 회색 임시 몹 0 ──
        # (여신 성소 (4.0,0.35) 반경 4m 밖에서 촬영 — 광장 중앙에 서면 강림 시네마가 자동 재생된다)
        pg.evaluate("() => { const p = window.A1.player; p.x = -1.6; p.z = 2.6; p.yaw = -2.62; window.A1.setCamView(0); window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(1800)
        vc = pg.evaluate("""() => { const s = window.A1.debugState(); const vis = []; window.Act1World.scene.traverse(o => { if (o.parent && o.parent.visible) return; });
          return { cam: s.camView, mode: s.mode, pos: s.playerPos, villageMobs: s.ai.mobs.filter(m => m.zone === 'village').length,
                   activeGroundMobs: s.grounding.mobs.length, mobsAlive: s.mobsAlive,
                   floating: s.ai.mobs.filter(m => m.zone === 'village' && m.state !== 'dead').length }; }""")
        probe['village_clean'] = vc
        add('village-no-village-mobs', vc['villageMobs'] == 0 and vc['activeGroundMobs'] == 0, json.dumps(vc, ensure_ascii=False)[:220])
        pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-village-clean.png'), timeout=120000)
        pg.evaluate("() => window.A1.setCamView(1)")

        # ── ② PR #844 #1-#3 · #5 · #9 · #10 — 동쪽 사냥터 존에서 실배선 검증 ──
        go_east(pg)
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.mobs.filter(m => m.zone === 'east' && m.glb).length >= 6", timeout=30000, polling=300)
        except Exception:
            pass
        pg.wait_for_timeout(600)
        em = pg.evaluate("""() => { const s = window.A1.debugState(); const E = window.Act1Wired.enemyAI;
          return { mobs: s.ai.mobs.filter(m => m.zone === 'east').map(m => ({ et: m.enemyType, glb: m.glb, st: m.state, x: m.x, z: m.z })),
                   groundErr: s.grounding.mobsMaxError, groundN: s.grounding.mobs.length, cap: s.ai.chaserCap,
                   passive: E.PASSIVE_TYPES, aggro: E.AGGRESSIVE_TYPES }; }""")
        probe['east_spawn'] = em
        add('east-glb-mobs-grounded', len(em['mobs']) == 10 and em['groundN'] == 10 and em['groundErr'] < 0.002 and sum(1 for m in em['mobs'] if m['glb']) >= 6,
            '동쪽 사냥터 몹 %d · glb %d · 접지 maxErr=%.4f' % (len(em['mobs']), sum(1 for m in em['mobs'] if m['glb']), em['groundErr']))

        # 2026-12-27 — 같은 타입 2번째 이후 몹 GLB 로딩 경합 수정: .glb 있는 타입(들쥐·어린 늑대·고블린) 7마리 전부 mobGlb 부착 + 절차 상자 폴백 숨김
        try:
            pg.wait_for_function("""() => { const out = []; window.Act1World.scene.traverse(o => { if (!o.isGroup || !o.userData || !o.userData.parts) return; let p = o.parent, inner = false; while (p) { if (p.userData && p.userData.parts) { inner = true; break; } p = p.parent; } if (inner) return; let glb = false; o.children.forEach(c => { if (c.name === 'mobGlb') glb = true; }); out.push(glb); }); return out.length >= 10 && out.filter(Boolean).length >= 7; }""", timeout=15000, polling=250)
        except Exception:
            pass
        gl = pg.evaluate("""() => { const out = []; window.Act1World.scene.traverse(o => { if (!o.isGroup || !o.userData || !o.userData.parts) return; let p = o.parent, inner = false; while (p) { if (p.userData && p.userData.parts) { inner = true; break; } p = p.parent; } if (inner) return; let glb = false, procVis = null; o.children.forEach(c => { if (c.name === 'mobGlb') glb = true; else if (c.type === 'Group') procVis = c.visible; }); const q = o.getWorldPosition(new window.THREE.Vector3()); out.push({ x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, glb: glb, procVisible: procVis }); }); return out; }""")
        probe['east_glb_attach'] = gl
        gl_ok = sum(1 for m in gl if m['glb'] and m['procVisible'] is False)
        gl_proc_ok = sum(1 for m in gl if (not m['glb']) and m['procVisible'] is True)
        add('east-mobs-all-glb-no-box-fallback', len(gl) == 10 and gl_ok == 7 and gl_proc_ok == 3,
            '몹 루트 %d · mobGlb 부착+폴백 숨김 %d/7 · GLB 없는 잿빛 슬라임 절차 메쉬 유지 %d/3 · 폴백 잔존 %d' % (len(gl), gl_ok, gl_proc_ok, sum(1 for m in gl if m['glb'] and m['procVisible'] is not False)))
        w2 = [m for m in gl if abs(m['x'] - 59.0) < 0.05 and abs(m['z'] + 2.5) < 0.05]
        add('east-wolf2-open-ground-spawn', len(w2) == 1 and w2[0]['glb'] is True,
            'wolf-2 홈 (59.0, −2.5) 열린 잔디 — 안전지대(68.6, −3.4 r 7.4) 밖 · 수관 밖 · glb=%s' % (w2[0]['glb'] if w2 else None))

        # 레벨업(+3점) + 자동 서임 배너 — exp 60(×2 곡선) 바로 앞에서 들쥐 1마리 처치
        lv0 = pg.evaluate("() => { window.A1.S.exp = 55; return { lv: window.A1.S.level, exp: window.A1.S.exp, pts: window.A1.statsState().stats.unspentPoints }; }")
        pg.evaluate("() => window.A1.cheatKillNearest(1)")
        pg.wait_for_function("() => window.A1.S.level >= 2", timeout=6000, polling=100)
        pg.wait_for_timeout(850)
        cer = pg.evaluate("() => ({ stat: window.A1.statsState().stats, rank: window.A1.rankCeremonyState(), toast: document.getElementById('a1Toast').textContent.replace(/\\s+/g,' ').trim(), expanded: window.A1.debugState().wiredRank })")
        probe['levelup_ceremony'] = cer
        add('levelup-stat-points-3', cer['stat']['level'] == 2 and cer['stat']['unspentPoints'] == 3 and cer['stat']['earnedPoints'] == 3 and cer['stat']['stats']['str'] == 5,
            'Lv%d · earned=%d · unspent=%d · stats=%s' % (cer['stat']['level'], cer['stat']['earnedPoints'], cer['stat']['unspentPoints'], cer['stat']['stats']))
        add('rank-ceremony-auto', cer['rank']['active'] is True and cer['rank']['bannerVisible'] is True and cer['rank']['title'] == '수습 순례 기사' and cer['rank']['durationMs'] == 2500,
            json.dumps(cer['rank'], ensure_ascii=False)[:200])
        pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-rank-ceremony.png'), timeout=120000)
        pg.wait_for_timeout(2300)
        cer_end = pg.evaluate("() => window.A1.rankCeremonyState()")
        add('rank-ceremony-ends-2.5s', cer_end['active'] is False and cer_end['bannerVisible'] is False, json.dumps(cer_end, ensure_ascii=False)[:160])

        # 군마 — 호루라기 → 도착 → 탑승(175%) → 질주(210%) → 마상 베기 → 안장 가방 +12칸 → 하차
        wh = pg.evaluate("() => { const p = window.A1.player; p.x = 20; p.z = 1.5; p.yaw = 0; const r = window.A1.onSlot(5); return { r: r && { ok: r.ok, state: r.state, reason: r.reason }, mode: window.A1.debugState().mode, ms: window.A1.mountState() && window.A1.mountState().state, hp: window.A1.S.hp }; }")
        probe['mount_whistle'] = wh
        print('MOUNT-WHISTLE', json.dumps(wh, ensure_ascii=False)[:300], flush=True)
        try:
            pg.wait_for_function("() => { const m = window.A1.mountState(); return !!m && (m.state === 'summoned' || m.state === 'mounted'); }", timeout=25000, polling=150)
        except Exception as e:
            print('MOUNT-TIMEOUT-STATE', pg.evaluate("() => { const m = window.A1.mountState(), s = window.A1.debugState(); return JSON.stringify({ state: m.state, now: m.now, cd: m.cooldowns, mode: s.mode, hp: s.hp, dead: s.dead, frames: s.frames, pos: s.playerPos, bag: window.A1.bagOpen, fps: Math.round(s.fps || 0), flashback: s.flashback, menu: s.menu || null }); }"), flush=True)
            print('FRAMES-3S', pg.evaluate("() => new Promise(res => { const f0 = window.A1.debugState().frames, n0 = window.A1.mountState().now; setTimeout(() => res(JSON.stringify({ df: window.A1.debugState().frames - f0, dn: window.A1.mountState().now - n0, lock: window.A1.debugState().loopLock, sk: !document.getElementById('a1SkillBookPop').classList.contains('a1-hidden'), rl: !document.getElementById('a1RelicPop').classList.contains('a1-hidden'), rel: window.A1.relicState && window.A1.relicState() })), 2500); })"), flush=True)
            print('ERRS', json.dumps(errs[:6], ensure_ascii=False)[:600], flush=True)
            raise
        pg.wait_for_timeout(300)
        mt1 = pg.evaluate("() => { window.A1.onSlot(5); return window.A1.mountState(); }")
        probe['mount_mounted'] = {'state': mt1['state'], 'mounted': mt1['mounted'], 'speed': mt1['speed'], 'saddleBag': mt1['saddleBag']}
        add('mount-whistle-mount-175', mt1['mounted'] is True and abs(mt1['speed']['speed'] - 7.497) < 0.02 and mt1['speed']['percent'] > 170 and mt1['saddleBag']['bonus'] == 12,
            '탑승 state=%s speed=%s (%.3f m/s) 안장가방 +%d' % (mt1['state'], mt1['speed']['percent'], mt1['speed']['speed'], mt1['saddleBag']['bonus']))
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(500)
        cap_txt = pg.evaluate("() => ({ cap: document.getElementById('bagCap').textContent, bagCap: window.A1.debugState().wiredMount.saddleBag })")
        add('mount-saddle-bag-36', cap_txt['cap'] == '36', '가방 칸 표시=%s (24 + 안장 12)' % cap_txt['cap'])
        pg.evaluate("() => window.A1.closeBag()")
        pg.wait_for_timeout(250)
        ch = pg.evaluate("() => { const r = window.A1.mountCharge(); return { ok: !!(r && r.ok), speed: window.A1.mountState().speed }; }")
        add('mount-charge-210', ch['ok'] and abs(ch['speed']['percent'] - 210) < 0.6, '질주 돌진 percent=%s speed=%.3f ok=%s' % (ch['speed']['percent'], ch['speed']['speed'], ch['ok']))
        pg.wait_for_timeout(2200)
        sl0 = pg.evaluate("() => window.A1.mountState().counts.slash")
        pg.evaluate("() => window.A1.pressAttack('light')")
        pg.wait_for_timeout(250)
        sl1 = pg.evaluate("() => ({ slash: window.A1.mountState().counts.slash, cd: window.A1.mountState().cooldowns.slashRemainingMs, st: window.A1.mountState().state })")
        add('mount-mounted-slash', sl1['slash'] == sl0 + 1 and sl1['st'] == 'mounted', '탑승 중 기본 공격 → 마상 베기 부채꼴 판정 slash %d→%d (쿨 %sms)' % (sl0, sl1['slash'], round(sl1['cd'])))
        dm = pg.evaluate("() => { window.A1.onSlot(5); return window.A1.mountState().state; }")
        add('mount-dismount', dm == 'summoned', '하차 → state=%s' % dm)
        pg.wait_for_timeout(200)

        # 선공/비선공·몹 선공 추격 + 사냥터 .glb 몹 캡처 (어린 늑대 71.8,3.0 — 인식 8.5m)
        pg.evaluate("() => { const p = window.A1.player; p.x = 71.2; p.z = 7.8; p.yaw = 0; window.A1.setCamYaw(0.6); window.A1.setCamView(1); const S = window.A1.S; S.hp = S.maxHp; S.mp = S.maxMp; }")
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.chasers >= 1", timeout=14000, polling=200)
        except Exception:
            pass
        pg.wait_for_timeout(1200)
        ef = pg.evaluate("""() => { const s = window.A1.debugState(); const en = s.ai.engine || {};
          return { chasers: s.ai.chasers, cap: s.ai.chaserCap, states: s.ai.states,
                   mobs: s.ai.mobs.filter(m => m.zone === 'east').map(m => ({ et: m.enemyType, glb: m.glb, st: m.state, x: m.x, z: m.z })),
                   stagger: (en.enemies || []).filter(e => e.aggro).map(e => e.staggerMs), groundErr: s.grounding.mobsMaxError }; }""")
        probe['east_aggro'] = ef
        add('ai-field-aggro-cap2', 1 <= ef['chasers'] <= 2 and ef['cap'] == 2 and any(m['et'] == 'young_wolf' and m['st'] in ('chase', 'attack') for m in ef['mobs']) and ef['groundErr'] < 0.002,
            '선공 추격 %d/%s · states=%s · stagger=%s · 접지Err=%.4f' % (ef['chasers'], ef['cap'], ef['states'], ef['stagger'], ef['groundErr']))
        pg.evaluate("() => { const p = window.A1.player; p.x = 70.4; p.z = 6.2; p.yaw = 0.4; window.A1.setCamYaw(0.5); }")
        pg.wait_for_timeout(700)
        pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-east-field-mobs.png'), timeout=120000)

        # 비선공 — 들쥐 옆에 서 있어도 대기
        pass_target = pg.evaluate("""() => { const s = window.A1.debugState(); const p = s.playerPos; const ms = s.ai.mobs.filter(m => m.zone === 'east' && (m.enemyType === 'field_mouse' || m.enemyType === 'ash_slime'));
          if (!ms.length) return null; ms.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const m = ms[0]; const pl = window.A1.player; const d = Math.hypot(m.x - p.x, m.z - p.z) || 1;
          pl.x = m.x + (p.x - m.x) / d * 1.8; pl.z = m.z + (p.z - m.z) / d * 1.8; window.A1.S.hp = window.A1.S.maxHp; return { id: m.aiId, et: m.enemyType, x: m.x, z: m.z }; }""")
        pg.wait_for_timeout(1800)
        pas_info = pg.evaluate("(tid) => { const s = window.A1.debugState(); const m = s.ai.mobs.filter(mm => mm.aiId === tid)[0]; return { st: m ? m.state : null, chasers: s.ai.chasers } }", pass_target['id'])
        add('ai-passive-idle-near', pass_target is not None and pas_info['st'] == 'idle' and pas_info['chasers'] == 0, '비선공 %s 곁 1.8m에 서 있어도 상태=%s · 추격 %d' % (pass_target and pass_target['et'], pas_info['st'], pas_info['chasers']))

        # #5 가벼운 사망 · 부활 — 체크포인트(모닥불 야영지)에서 HP/MP 풀 회복, 손실 0
        before = pg.evaluate("() => { const s = window.A1.debugState(); return { gold: s.gold, eq: s.equipped, hp: s.hp, re: window.A1.respawnState() }; }")
        pg.evaluate("() => window.A1.simulateDeath()")
        pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.A1.debugState().hp === window.A1.debugState().maxHp && window.A1.respawnState().respawnCount >= 1", timeout=8000, polling=150)
        pg.wait_for_timeout(400)
        after = pg.evaluate("() => { const s = window.A1.debugState(); return { gold: s.gold, eq: s.equipped, hp: s.hp, maxHp: s.maxHp, mp: s.mp, maxMp: s.maxMp, pos: s.playerPos, mode: s.mode, re: window.A1.respawnState() }; }")
        probe['respawn'] = {'before': before['re'], 'after': after['re'], 'after': { 'hp': after['hp'], 'maxHp': after['maxHp'], 'pos': after['pos'] }}
        add('respawn-light-no-loss', after['hp'] == after['maxHp'] and after['mp'] == after['maxMp'] and after['gold'] == before['gold'] and after['eq'] == before['eq'] and after['re']['losses'] == {'equipmentLost': 0, 'relicLost': 0, 'goldLost': 0} and after['pos']['x'] == 68.6,
            'hp=%d/%d mp=%d/%d gold=%d(전 %d) pos=%s losses=%s cp=%s' % (after['hp'], after['maxHp'], after['mp'], after['maxMp'], after['gold'], before['gold'], after['pos'], after['re']['losses'], (after['re']['activeCheckpoint'] or {}).get('id')))

        # #4 자동 저장 — 퀘스트·레벨업·존 이동·부활 순간마다 저장
        sv = pg.evaluate("() => window.A1.saveState()")
        probe['save'] = sv
        add('autosave-count', sv['count'] >= 3 and (sv['last'] or {}).get('event') is not None, '자동 저장 %d회 · 마지막=%s' % (sv['count'], json.dumps(sv['last'], ensure_ascii=False)[:140]))

        # 이어하기 — 같은 컨텍스트에서 새로고침 → 저장본 복원
        pg.reload(wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        pg.wait_for_timeout(600)
        rs = pg.evaluate("() => ({ st: window.A1.debugState().wiredSave, lv: window.A1.S.level, exp: window.A1.S.exp, pts: window.A1.statsState().stats.unspentPoints, stats: window.A1.statsState().stats.stats, heirloom: window.A1.debugState().heirloom, q0: window.A1.debugState().quests[0].done, eq: window.A1.debugState().equipped.weapon && window.A1.debugState().equipped.weapon.id, mode: window.A1.debugState().mode })")
        probe['resume'] = rs
        add('resume-after-reload', rs['st']['resumed'] is True and rs['lv'] == 2 and rs['pts'] == 3 and rs['stats']['str'] == 5 and rs['q0'] is True and rs['eq'] == 'heirloom' and rs['heirloom'] and rs['heirloom']['stage'] == 1,
            '이어하기 resumed=%s Lv=%d exp=%s unspent=%s stats=%s 유품=%s q0=%s' % (rs['st']['resumed'], rs['lv'], rs['exp'], rs['pts'], rs['stats'], rs['heirloom'] and rs['heirloom']['name'], rs['q0']))

        # ── ③ 가방/캐릭터 창 — 스탯 + 분배 · 이동/공격 속도 1:1 표시 (분배 클릭 후 캡처) ──
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        pg.wait_for_timeout(400)
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(500)
        bs0 = pg.evaluate("() => ({ unspent: document.getElementById('csUnspent').textContent, str: document.getElementById('csValStr').textContent, move: document.getElementById('csMoveSpeed').textContent, atk: document.getElementById('csAtkSpeed').textContent, derived: document.getElementById('csDerived').textContent, st: window.A1.statsState() })")
        # 실제 '+' 버튼 클릭 2회 — 힘 +1 · 체력 +1
        pg.evaluate("() => { document.querySelector('.cs-plus[data-stat=\"str\"]').click(); }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => { document.querySelector('.cs-plus[data-stat=\"vit\"]').click(); }")
        pg.wait_for_timeout(400)
        bs1 = pg.evaluate("() => ({ unspent: document.getElementById('csUnspent').textContent, str: document.getElementById('csValStr').textContent, vit: document.getElementById('csValVit').textContent, move: document.getElementById('csMoveSpeed').textContent, atk: document.getElementById('csAtkSpeed').textContent, derived: document.getElementById('csDerived').textContent, st: window.A1.statsState(), btnDisabled: document.querySelector('.cs-plus[data-stat=\"dex\"]').disabled })")
        probe['stats_bag'] = {'before': bs0, 'after': bs1}
        add('stats-allocate-plus-button', bs0['unspent'] == '3' and bs1['unspent'] == '1' and bs1['str'] == '6' and bs1['vit'] == '6' and bs1['st']['stats']['allocated']['str'] == 1 and bs1['st']['stats']['allocated']['vit'] == 1 and bs1['st']['maxHp'] > bs0['st']['maxHp'] and bs1['st']['atk'] > bs0['st']['atk'] and bs1['btnDisabled'] is False,
            '클릭 전 %s → 후 %s · 힘 %s→%s 체력 %s→%s · maxHp %s→%s atk %s→%s' % (bs0['unspent'], bs1['unspent'], bs0['str'], bs1['str'], bs0['st']['stats']['stats']['vit'], bs1['vit'], bs0['st']['maxHp'], bs1['st']['maxHp'], bs0['st']['atk'], bs1['st']['atk']))
        add('stats-speed-display-single-formula', '이동 속도 104%' in bs1['move'] and 'm/s' in bs1['move'] and '공격 속도 100%' in bs1['atk'] and '한손검' in bs1['atk'] and abs(bs1['st']['playerSpeed'] - 4.368) < 0.002 and abs(bs1['st']['atkCdBase'] - 0.58) < 0.002,
            '표시 이속="%s" 공속="%s" · player.speed=%.3f atkCd=%.3f' % (bs1['move'], bs1['atk'], bs1['st']['playerSpeed'], bs1['st']['atkCdBase']))
        pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-stats-bag.png'), timeout=120000)
        pg.evaluate("() => window.A1.closeBag()")
        pg.wait_for_timeout(200)
        probe['console_all'] = errs_all[:20]
        add('desktop-console-errors-zero', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False)[:240])
        ctx.close()

        # ── ④ 모바일 844×390 — 유품 팝업 세로 넘침 0 ──
        errs_m = []
        mctx = br.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True, device_scale_factor=1)
        mpg = mctx.new_page()
        mpg.on('pageerror', lambda e: errs_m.append('pageerror:' + str(e)[:300]))
        mpg.on('console', lambda m: errs_m.append('console:' + m.text[:240]) if m.type == 'error' else None)
        mpg.goto(base + '/act1.html?class=warrior&gender=f&name=%EB%A3%A8%EB%82%98', wait_until='domcontentloaded', timeout=90000)
        mpg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        mpg.wait_for_timeout(700)
        mpg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
        mpg.wait_for_timeout(500)
        mpg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
        mpg.wait_for_timeout(400)
        try:
            mpg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=8000)
        except Exception:
            mpg.evaluate("() => window.A1.interactNow()")
            mpg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        try:
            mpg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=8000)
        except Exception:
            pass
        mpg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        mpg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=20000)
        mpg.wait_for_timeout(350)
        mpg.evaluate("() => window.A1.interactNow()")
        mpg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        mpg.wait_for_timeout(450)
        pop = mpg.evaluate("""() => { const p = document.getElementById('a1ItemPop'); const c = p.querySelector('.a1-item-card'); const r = c.getBoundingClientRect();
          return { name: document.getElementById('popName').textContent.trim(), tier: document.getElementById('popTier').textContent.replace(/\\s+/g, ' ').trim(), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], fits: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, scroll: c.scrollHeight, client: c.clientHeight, vw: innerWidth, vh: innerHeight, okInView: (() => { const b = document.getElementById('popOk').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight + 1; })() }; }""")
        probe['mobile_heirloom'] = pop
        add('mobile-heirloom-fits-844x390', pop['fits'] is True and pop['okInView'] is True and pop['vh'] == 390 and '녹슨 아버지의 쇠검' in pop['name'],
            'rect=%s fits=%s ok버튼 뷰포트 안=%s scroll=%d client=%d' % (pop['rect'], pop['fits'], pop['okInView'], pop['scroll'], pop['client']))
        add('mobile-heirloom-tier-atk-18', '1단계 유품' in pop.get('tier', '') and '+18' in pop.get('tier', '') and '공격력 +0' not in pop.get('tier', ''),
            '유품 팝업 등급줄="%s" (기획서 1단계 공격력 +18)' % pop.get('tier'))
        mpg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-mobile-heirloom.png'), timeout=120000)
        # 수령 후 실제 스탯 일치 — 공격력 = 기본 + 유품 +18
        mpg.evaluate("() => document.getElementById('popOk').click()")
        mpg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=8000)
        mpg.wait_for_timeout(300)
        st_h = mpg.evaluate("() => { const d = window.A1.debugState(); const w = window.A1.S.equipped.weapon || {}; return { atk: d.atk, base: window.Act1Config.CLASSES[d.classId].base.atk, wStats: w.stats || null, wKind: w.kind || null, tierAtk: Array.prototype.slice.call(window.Act1Config.TIER_ATK) }; }")
        probe['mobile_heirloom_stat'] = st_h
        add('heirloom-stage1-atk-18-matches-stats', abs(st_h['atk'] - (st_h['base'] + 18)) < 0.05 and (st_h['wStats'] or {}).get('atk') == 18 and st_h['wKind'] == 'heirloom' and st_h['tierAtk'][0] == 18,
            '공격력 %.1f = 기본 %s + 유품 %s · TIER_ATK=%s' % (st_h['atk'], st_h['base'], (st_h['wStats'] or {}).get('atk'), st_h['tierAtk']))
        add('mobile-console-errors-zero', len(errs_m) == 0, json.dumps(errs_m[:5], ensure_ascii=False)[:240])
        mctx.close()
        br.close()
    srv.shutdown()
    os.makedirs(WORK, exist_ok=True)
    json.dump({'results': RESULTS, 'probe': probe}, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    passed = sum(1 for r in RESULTS if r['ok'])
    print('\n========== act1 WIRED QA: %d PASS / %d FAIL ==========' % (passed, len(RESULTS) - passed), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print(' FAILED →', r['name'], r['detail'][:200])

if __name__ == '__main__':
    main()
