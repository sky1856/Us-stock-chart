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
        - 잿빛 슬라임 .glb 교체(10/10 .glb) · 필드 리스폰 12~15/20~25초 · 8m 근접 대기 · 리쉬 복귀 무적·HP 100% 리셋
        - 적 공격 바닥 붉은 전조 + 구르기 무적 프레임 · 드랍 등급별 빛기둥·자석·100% 제거 · 무기 사거리/각도·보조 잠금·소프트 자동 타겟/링
        - 던전 전투·리셋(자동 리스폰 없음 · 포탈 왕복 · 메뉴 「던전 초기화」 · 입구 이탈) · 촌장님.glb 실내 이동(마을 실외 제거)

  구간 분할(헤드리스 장시간 실행/크래시 복구용): WIRED_SEGMENT=desktop|desktop-fast|dungeon|mobile · WIRED_ATTEMPTS=재시도 횟수(기본 4)
  기본값(비우면) 은 전체(데스크톱+모바일) 풀 시퀀스.

  산출(기본 → /workspace/downloads · WIRED_PREFIX 로 파일 접두어 변경 가능):
    act1-wired-stats-bag.png       1440×900 — 가방/캐릭터 창 스탯 분배(+버튼) + 이동/공격 속도 표시
    act1-wired-village-clean.png   1440×900 — 마을 3인칭 백뷰 — 지붕·하늘 위 회색 몹 0
    act1-wired-east-field-mobs.png 1440×900 — 동쪽 사냥터 .glb 몹 접지 + 선공 추격
    act1-wired-mobile-heirloom.png  844×390 — 모바일 유품 팝업 넘침 0
    act1-wired-rank-ceremony.png   1440×900 — 2.5초 앤틱골드 명조 서임 배너 실발동
    /workspace/work/act1_wired_probe.json  실측 프로브
"""
import functools, http.server, json, os, socketserver, threading, time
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
SEG = os.environ.get('WIRED_SEGMENT', '')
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

def run_dungeon_desktop(pg, add, probe):
        # ══════════ 2026-12-27 — 던전 전투·리셋 규칙 (진행 중 자동 리스폰 없음 · 포탈 왕복 · 입구/메뉴 초기화) ══════════
        def go_dung(minmobs=4):
            for _ in range(60):
                ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('dungeon_wolf', 'fromField', { via: 'cave' }); } catch (e) { return false; } }")
                if ok: break
                pg.wait_for_timeout(250)
            pg.wait_for_function("() => window.A1.debugState().mode === 'dungeon' && window.A1.zoneState().travel.busy === false", timeout=90000, polling=250)
            pg.wait_for_function("(n) => window.A1.dungeonState().mobCount >= n", arg=minmobs, timeout=20000, polling=250)
            try:
                pg.wait_for_function("(n) => window.A1.dungeonState().mobs.filter(m => m.glb).length >= n", arg=minmobs, timeout=30000, polling=300)
            except Exception:
                pass
            pg.wait_for_timeout(400)
            pg.evaluate("() => { const S = window.A1.S; S.hp = S.maxHp; S.mp = S.maxMp; }")

        def go_east_back():
            pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=90000, polling=250)
            pg.wait_for_timeout(300)
            pg.evaluate("() => { const S = window.A1.S; S.hp = S.maxHp; S.mp = S.maxMp; }")

        go_dung()
        dg0 = pg.evaluate("() => window.A1.dungeonState()")
        dg0_glb = sum(1 for m in dg0['mobs'] if m['glb'])
        add('dungeon-mobs-glb-no-auto-respawn', dg0['inDungeon'] and dg0['mobCount'] == 4 and dg0['bossCount'] == 1 and dg0_glb == 4 and dg0['respawnQueued'] == 0 and dg0['glbActorsHidden'] is True and dg0['bossDefeated'] is False and dg0['portalActive'] is False,
            '버려진 늑대 굴 진입 — 몹 %d(대장 %d) · glb %d/4 · 리스폰 대기 %d · 정적 배우 숨김=%s' % (dg0['mobCount'], dg0['bossCount'], dg0_glb, dg0['respawnQueued'], dg0['glbActorsHidden']))
        # 일반 몹 1 제거 → 자동 리스폰 없음 확인
        nk = pg.evaluate("""() => { const A = window.A1; const d = A.dungeonState(); const m = d.mobs.find(x => !x.boss); if (!m) return null;
          A.qaSetMobHp(m.aiId, 1); A.qaHurtMob(m.aiId, 999); return A.dungeonState(); }""")
        pg.wait_for_timeout(1500)
        dg1 = pg.evaluate("() => window.A1.dungeonState()")
        add('dungeon-no-auto-respawn', nk is not None and dg1['mobCount'] == 3 and dg1['bossCount'] == 1 and dg1['respawnQueued'] == 0 and dg1['bossDefeated'] is False,
            '일반 몹 1 처치 후 1.5초 — 남은 몹 %d(대장 %d) · 리스폰 대기 %d · 보스 생존' % (dg1['mobCount'], dg1['bossCount'], dg1['respawnQueued']))
        # 대장 생존 중 귀환 포탈 왕복 → 진행 유지
        pt = dg1.get('portal') or {}
        pg.evaluate("([x, z]) => { const p = window.A1.player; p.x = x; p.z = z; window.A1.S.hp = window.A1.S.maxHp; }", [pt.get('x', 0), pt.get('z', 0)])
        pg.wait_for_timeout(350)
        ptgt = pg.evaluate("() => window.A1.debugState().interactTarget")
        pg.evaluate("() => window.A1.interactNow()")
        go_east_back()
        lv1 = pg.evaluate("() => window.A1.dungeonState().lastPortalLeave")
        go_dung(1)
        dg2 = pg.evaluate("() => window.A1.dungeonState()")
        add('dungeon-portal-keep-progress-boss-alive', ptgt == 'dungeonPortal' and lv1 is not None and lv1.get('bossDead') is False and lv1.get('progressKept') is True and dg2['mobCount'] == 3 and dg2['bossCount'] == 1 and dg2['bossDefeated'] is False and dg2['resets'] == dg0['resets'],
            '상호작용=%s · 대장 생존 포탈 이탈 kept=%s → 재진입 몹 %d(처치 전 4) · 리셋 %d회 유지' % (ptgt, (lv1 or {}).get('progressKept'), dg2['mobCount'], dg2['resets']))
        # 대장 처치 → 포탈 개방 → 포탈로 나가면 던전 전체 리셋
        bk = pg.evaluate("""() => { const A = window.A1; const d = A.dungeonState(); const b = d.mobs.find(x => x.boss); if (!b) return null;
          A.qaSetMobHp(b.aiId, 1); A.qaHurtMob(b.aiId, 9999); return A.dungeonState(); }""")
        pg.wait_for_timeout(400)
        add('dungeon-boss-defeat-opens-portal', bk is not None and bk['bossDefeated'] is True and bk['portalActive'] is True and bk['bossCount'] == 0,
            '대장 「잿빛 송곳니」 격파 → bossDefeated=%s · portalActive=%s · 남은 대장 %d' % (bk and bk['bossDefeated'], bk and bk['portalActive'], bk and bk['bossCount']))
        pt2 = (bk or {}).get('portal') or pt
        pg.evaluate("([x, z]) => { const p = window.A1.player; p.x = x; p.z = z; window.A1.S.hp = window.A1.S.maxHp; }", [pt2.get('x', 0), pt2.get('z', 0)])
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.A1.interactNow()")
        go_east_back()
        lv2 = pg.evaluate("() => window.A1.dungeonState().lastPortalLeave")
        go_dung(1)
        dg3 = pg.evaluate("() => window.A1.dungeonState()")
        add('dungeon-portal-reset-after-boss', lv2 is not None and lv2.get('bossDead') is True and lv2.get('progressKept') is False and dg3['mobCount'] == 4 and dg3['bossCount'] == 1 and dg3['bossDefeated'] is False and dg3['portalActive'] is False and dg3['resets'] == dg2['resets'] + 1 and dg3.get('lastResetReason') == 'portal_after_boss',
            '대장 처치 후 포탈 이탈 bossDead=%s kept=%s → 재진입 몹 %d(대장 %d) · 보스 %s · 리셋 %d회(%s)' % ((lv2 or {}).get('bossDead'), (lv2 or {}).get('progressKept'), dg3['mobCount'], dg3['bossCount'], dg3['bossDefeated'], dg3['resets'], dg3.get('lastResetReason')))
        # 메뉴 「던전 초기화」 버튼 → 즉시 전체 리셋/부활
        mk = pg.evaluate("""() => { const A = window.A1; const d = A.dungeonState(); const m = d.mobs.find(x => !x.boss); if (m) { A.qaSetMobHp(m.aiId, 1); A.qaHurtMob(m.aiId, 999); }
          A.toggleMenu('menu'); const b = document.getElementById('a1MpDungeonResetBtn'); const r = b ? b.getBoundingClientRect() : null;
          return { before: A.dungeonState().mobCount, btn: !!b, label: b ? b.textContent : null, rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] : null, vw: innerWidth, vh: innerHeight }; }""")
        pg.wait_for_timeout(250)
        pg.evaluate("() => { const b = document.getElementById('a1MpDungeonResetBtn'); if (b) b.click(); }")
        pg.wait_for_timeout(450)
        dg4 = pg.evaluate("() => ({ d: window.A1.dungeonState(), menu: window.A1.menuState() })")
        mrect = mk.get('rect') or [0, 0, 0, 0]
        btn_fit = mk['btn'] and mrect[0] >= 0 and mrect[1] >= 0 and mrect[2] <= mk['vw'] + 1 and mrect[3] <= mk['vh'] + 1
        add('dungeon-menu-reset-button', mk['before'] == 3 and btn_fit and '던전 초기화' in (mk['label'] or '') and dg4['d']['mobCount'] == 4 and dg4['d']['bossCount'] == 1 and dg4['d']['resets'] == dg3['resets'] + 1 and dg4['d'].get('lastResetReason') == 'menu' and dg4['menu']['visible'] is False,
            '메뉴 버튼 "%s" rect=%s(뷰포트 %dx%d) · 처치 후 몹%d → 초기화 몹%d(대장 %d) · 리셋 %d회(%s) · 메뉴 닫힘=%s' % (mk['label'], mk['rect'], mk['vw'], mk['vh'], mk['before'], dg4['d']['mobCount'], dg4['d']['bossCount'], dg4['d']['resets'], dg4['d'].get('lastResetReason'), not dg4['menu']['visible']))
        # 입구로 걸어 나감 → 전체 리셋/부활
        ek = pg.evaluate("""() => { const A = window.A1; const d = A.dungeonState(); const m = d.mobs.find(x => !x.boss); if (m) { A.qaSetMobHp(m.aiId, 1); A.qaHurtMob(m.aiId, 999); }
          const p = A.player; p.x = 0.2; p.z = 12.5; A.S.hp = A.S.maxHp; return A.dungeonState().mobCount; }""")
        pg.wait_for_timeout(300)
        e_tgt = pg.evaluate("() => window.A1.debugState().interactTarget")
        pg.evaluate("() => window.A1.interactNow()")
        go_east_back()
        go_dung(1)
        dg5 = pg.evaluate("() => window.A1.dungeonState()")
        add('dungeon-entrance-exit-reset', ek == 3 and e_tgt == 'dungeonExit' and dg5['mobCount'] == 4 and dg5['bossCount'] == 1 and dg5['resets'] == dg4['d']['resets'] + 1 and dg5.get('lastResetReason') == 'entrance',
            '입구 상호작용=%s · 처치 후 몹%d → 이탈·재진입 몹%d(대장 %d) · 리셋 %d회(%s)' % (e_tgt, ek, dg5['mobCount'], dg5['bossCount'], dg5['resets'], dg5.get('lastResetReason')))

def _run_once():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    errs = []
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        if SEG != 'mobile':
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
            # 2026-12-27 — 촌장님.glb: 마을 실외 0명 → 촌장집 실내 책상 뒤 (0.62,-2.60) yaw=0 .glb 1명 (12/25 "건물 안으로 들어가서 촌장 만나")
            vchief = pg.evaluate("""() => { const t = window.Act1World.village && window.Act1World.village.town; let names = []; if (t && t.getScene) t.getScene().traverse(o => { if (o && o.name && /chief/i.test(o.name) && !/^ChiefHouse/.test(o.name)) names.push(o.name); }); const c = window.A1.debugState().chief || {}; return { sceneNames: names, chiefActive: !!c.active, chiefSpot: c.chiefSpot, glb: c.chief ? c.chief.glb : null }; }""")
            pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-village-clean.png'), timeout=120000)
            try:
                pg.wait_for_function("() => { const c = window.A1.debugState().chief; return !!(c && c.ready === true); }", timeout=60000, polling=300)
            except Exception:
                pass
            pg.evaluate("() => window.A1.enterChiefNow()")
            try:
                pg.wait_for_function("() => window.A1.debugState().mode === 'chief' && (() => { const c = window.A1.debugState().chief; return !!(c && c.chief && c.chief.glb === true); })()", timeout=30000, polling=200)
            except Exception:
                pass
            pg.wait_for_timeout(600)
            chf = pg.evaluate("""() => { const s = window.A1.debugState(); const c = s.chief || {}; const g = c.chief || {}; let glbNodes = 0, spriteNodes = 0, facing = null; const sc = window.Act1World.chief3d && window.Act1World.chief3d.scene; if (sc) sc.traverse(o => { if (o.name === 'ChiefGlb') { glbNodes++; facing = Math.round((o.rotation.y % (Math.PI * 2)) * 1000) / 1000; } if (o.name === 'ChiefSprite') spriteNodes++; }); return { mode: s.mode, camera: !!c.active, x: g.x, z: g.z, yaw: g.yaw, height: g.height, sprite: g.sprite, glb: g.glb, glbCount: g.glbCount, glbStatus: g.glbStatus, glbError: g.glbError, glbSource: g.glbSource, glbNodes: glbNodes, spriteNodes: spriteNodes, facing: facing, chiefSpot: c.chiefSpot }; }""")
            probe['chief_house_glb'] = {'outdoor': vchief, 'indoor': chf}
            add('chief-glb-moved-indoors', len(vchief['sceneNames']) == 0 and vchief['chiefActive'] is False and chf['mode'] == 'chief' and chf['glb'] is True and chf['glbCount'] == 1 and chf['sprite'] is False and chf['glbNodes'] == 1 and chf['spriteNodes'] == 0 and abs((chf['x'] or 0) - 0.62) < 0.05 and abs((chf['z'] or 0) + 2.60) < 0.05 and abs(chf['yaw'] or 0) < 0.05 and abs((chf.get('facing') or 0) - 3.142) < 0.02,
                '마을 실외 NPC %s · 촌장집 실내 GLB 노드 %d(스프라이트 %d) · (%s, %s) yaw=%s · 모델 방향 %s(π=남쪽 응대) · h=%s · source=%s' % (vchief['sceneNames'], chf['glbNodes'], chf['spriteNodes'], chf['x'], chf['z'], chf['yaw'], chf.get('facing'), chf['height'], chf['glbSource']))
            pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-chief-house-glb.png'), timeout=120000)
            pg.evaluate("() => window.A1.enterChiefNow()")
            try:
                pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=15000)
            except Exception:
                pass
            pg.wait_for_timeout(300)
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
            add('east-glb-mobs-grounded', len(em['mobs']) == 10 and em['groundN'] == 10 and em['groundErr'] < 0.002 and sum(1 for m in em['mobs'] if m['glb']) == 10,
                '동쪽 사냥터 몹 %d · glb %d/10 · 접지 maxErr=%.4f' % (len(em['mobs']), sum(1 for m in em['mobs'] if m['glb']), em['groundErr']))
    
            # 2026-12-27 — 잿빛 슬라임 .glb 교체 → 동쪽 사냥터 몹 10/10 전부 mobGlb 부착 + 절차 상자 폴백 숨김
            try:
                pg.wait_for_function("""() => { const out = []; window.Act1World.scene.traverse(o => { if (!o.isGroup || !o.userData || !o.userData.parts) return; let p = o.parent, inner = false; while (p) { if (p.userData && p.userData.parts) { inner = true; break; } p = p.parent; } if (inner) return; let glb = false; o.children.forEach(c => { if (c.name === 'mobGlb') glb = true; }); out.push(glb); }); return out.length >= 10 && out.filter(Boolean).length >= 10; }""", timeout=15000, polling=250)
            except Exception:
                pass
            gl = pg.evaluate("""() => { const out = []; window.Act1World.scene.traverse(o => { if (!o.isGroup || !o.userData || !o.userData.parts) return; let p = o.parent, inner = false; while (p) { if (p.userData && p.userData.parts) { inner = true; break; } p = p.parent; } if (inner) return; let glb = false, procVis = null; o.children.forEach(c => { if (c.name === 'mobGlb') glb = true; else if (c.type === 'Group') procVis = c.visible; }); const q = o.getWorldPosition(new window.THREE.Vector3()); out.push({ x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, glb: glb, procVisible: procVis }); }); return out; }""")
            probe['east_glb_attach'] = gl
            gl_ok = sum(1 for m in gl if m['glb'] and m['procVisible'] is False)
            gl_proc_ok = sum(1 for m in gl if (not m['glb']) and m['procVisible'] is True)
            add('east-mobs-all-glb-no-box-fallback', len(gl) == 10 and gl_ok == 10 and gl_proc_ok == 0,
                '몹 루트 %d · mobGlb 부착+폴백 숨김 %d/10 · 절차 폴백 잔존 %d' % (len(gl), gl_ok, sum(1 for m in gl if m['glb'] and m['procVisible'] is not False)))
            add('east-ash-slime-glb', sum(1 for m in gl if m['glb'] and m['procVisible'] is False) == 10 and sum(1 for m in em['mobs'] if m['et'] == 'ash_slime' and m['glb']) == 3,
                '잿빛 슬라임 %d/3 .glb 부착 (b16-mob-ash-slime-sf3d.glb · h=1.0)' % sum(1 for m in em['mobs'] if m['et'] == 'ash_slime' and m['glb']))
            w2 = [m for m in gl if abs(m['x'] - 59.0) < 0.05 and abs(m['z'] + 2.5) < 0.05]
            add('east-wolf2-open-ground-spawn', len(w2) == 1 and w2[0]['glb'] is True,
                'wolf-2 홈 (59.0, −2.5) 열린 잔디 — 안전지대(68.6, −3.4 r 7.4) 밖 · 수관 밖 · glb=%s' % (w2[0]['glb'] if w2 else None))
    
            pg.evaluate("() => { window.__A1_SNAP = window.A1.qaProgressSnap(); window.A1.qaNoExp = true; }")
            # ══════════ 2026-12-27 — 무기 분류·사거리/각도·보조 잠금 + 소프트 자동 타겟팅/타겟 링 ══════════
            wr = pg.evaluate("() => window.A1.weaponRules()")
            rules = wr['rules']
            wr_ok = (rules['dagger']['reach'] == 2.2 and rules['dagger']['arcDeg'] == 85 and rules['twin_dagger']['reach'] == 2.2 and rules['twin_dagger']['arcDeg'] == 85
                     and rules['one_hand_sword']['reach'] == 2.7 and rules['one_hand_sword']['arcDeg'] == 115
                     and rules['two_hand']['reach'] == 3.4 and rules['two_hand']['arcDeg'] == 135 and rules['two_hand']['twoHanded'] is True and rules['two_hand']['offhand'] == []
                     and all(11.0 <= rules[k]['reach'] <= 14.0 and rules[k]['ranged'] for k in ('bow', 'crossbow', 'wand', 'staff')))
            add('weapon-reach-arc-table', wr_ok,
                '단검/쌍검 %.1fm·%d° · 한손검 %.1fm·%d° · 양손 %.1fm·%d° · 원거리 활%.0f/석궁%.0f/완드%.0f/지팡이%.1fm' % (rules['dagger']['reach'], rules['dagger']['arcDeg'], rules['one_hand_sword']['reach'], rules['one_hand_sword']['arcDeg'], rules['two_hand']['reach'], rules['two_hand']['arcDeg'], rules['bow']['reach'], rules['crossbow']['reach'], rules['wand']['reach'], rules['staff']['reach']))
    
            ws0 = pg.evaluate("() => ({ st: window.A1.qaWeaponState(), spec: window.A1.qaWeaponSpec(false) })")
            pg.evaluate("() => { window.A1.setMoveVector(0, 0); window.A1.qaResetCooldowns(); window.A1.lastSlashFx = null; window.A1.pressAttack('light'); }")
            try:
                pg.wait_for_function("() => !!window.A1.lastSlashFx", timeout=8000, polling=100)
            except Exception:
                pass
            lsf = pg.evaluate("() => window.A1.lastSlashFx")
            add('weapon-heirloom-sword-reach-2.7-115', ws0['st']['weaponClass'] == 'one_hand_sword' and abs(ws0['spec']['range'] - 2.7) < 0.001 and ws0['spec']['arcDeg'] == 115 and bool(lsf) and abs(lsf['range'] - 2.7) < 0.01 and lsf['arcDeg'] == 115 and abs(ws0['st']['atkCdBase'] - 0.58) < 0.002,
                '전사 유품=한손검 · 판정 사거리 %.1fm/각도 %d° · 시각 베기 이펙트 range=%.2f arcDeg=%s · 공속 %.2f초' % (ws0['spec']['range'], ws0['spec']['arcDeg'], (lsf or {}).get('range', -1), (lsf or {}).get('arcDeg'), ws0['st']['atkCdBase']))
            pg.wait_for_timeout(800)
    
            eq_flow = pg.evaluate("""() => {
              const A = window.A1, out = {};
              A.qaGrantCatalog('c_iron_shield');
              out.shieldOn = A.qaEquipCatalog('c_iron_shield');
              out.s1 = A.qaWeaponState();
              A.qaGrantCatalog('u_greatsword');
              out.gsEquip = A.qaEquipCatalog('u_greatsword');
              out.s2 = A.qaWeaponState();
              out.spec2 = A.qaWeaponSpec(false);
              A.qaGrantCatalog('u_wood_shield');
              out.shieldBlocked = A.qaEquipCatalog('u_wood_shield');
              out.s3 = A.qaWeaponState();
              A.qaGrantCatalog('u_bow');
              out.bowEquip = A.qaEquipCatalog('u_bow');
              out.specBow = A.qaWeaponSpec(false);
              out.shieldOnBow = A.qaEquipCatalog('c_iron_shield');
              A.qaGrantCatalog('u_quiver');
              out.quiverOnBow = A.qaEquipCatalog('u_quiver');
              out.s4 = A.qaWeaponState();
              const heirloom = A.allOwnedGear().find(g => g && g.kind === 'heirloom');
              out.heirloomBack = heirloom ? A.equipGear(heirloom) : false;
              out.s5 = A.qaWeaponState();
              return out;
            }""")
            probe['weapon_equip_flow'] = eq_flow
            eq_ok = (eq_flow['shieldOn'] is True and eq_flow['s1']['offhandId'] == 'c_iron_shield' and eq_flow['s1']['offhandCheck'] and eq_flow['s1']['offhandCheck']['ok'] is True
                     and eq_flow['gsEquip'] is True and eq_flow['s2']['weaponClass'] == 'two_hand' and eq_flow['s2']['offhandId'] is None and 'c_iron_shield' in eq_flow['s2']['backpackIds']
                     and abs(eq_flow['spec2']['range'] - 3.4) < 0.001 and eq_flow['spec2']['arcDeg'] == 135 and abs(eq_flow['spec2']['dmgMul'] - 1.15) < 0.001
                     and eq_flow['shieldBlocked'] is False and eq_flow['s3']['offhandId'] is None
                     and eq_flow['bowEquip'] is True and eq_flow['s2']['twoHanded'] is True and eq_flow['specBow']['ranged'] is True and 11.0 <= eq_flow['specBow']['range'] <= 14.0
                     and eq_flow['shieldOnBow'] is False and eq_flow['quiverOnBow'] is True and eq_flow['s4']['offhandKind'] == 'quiver' and eq_flow['s4']['offhandId'] == 'u_quiver'
                     and eq_flow['heirloomBack'] is True and eq_flow['s5']['weaponClass'] == 'one_hand_sword' and eq_flow['s5']['offhandId'] is None)
            add('weapon-equip-formula-offhand-lock', eq_ok,
                '한손검+방패=%.s → 대검=%.s(방패 자동해제·보조 %.1fm/%d°·x%.2f) → 방패 재장착=%s → 활=%.s(%.1fm) → 활+방패=%s → 활+화살통=%.s(%s) → 유품 복귀=%s(%s)' % (
                    eq_flow['shieldOn'], eq_flow['gsEquip'], eq_flow['spec2']['range'], eq_flow['spec2']['arcDeg'], eq_flow['spec2']['dmgMul'], eq_flow['shieldBlocked'], eq_flow['bowEquip'], eq_flow['specBow']['range'], eq_flow['shieldOnBow'], eq_flow['quiverOnBow'], eq_flow['s4']['offhandKind'], eq_flow['heirloomBack'], eq_flow['s5']['weaponClass']))
            pg.wait_for_timeout(250)
    
            # 소프트 자동 타겟: 반대 방향을 보고 있어도 (사거리+1.8m) 최근접 적으로 조준 → 명중 · 발밑 호박빛 타겟 링
            at0 = pg.evaluate("""() => { const A = window.A1, s = A.debugState(); const p = A.player;
               const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === 'field_mouse');
               if (!ms.length) return null;
               ms.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
               const m = ms[0]; p.x = m.x + 2.2; p.z = m.z; p.yaw = Math.PI / 2; A.S.hp = A.S.maxHp; A.setMoveVector(0, 0);
               return { id: m.aiId, x: m.x, z: m.z }; }""")
            pg.wait_for_timeout(400)
            ring0 = pg.evaluate("() => window.A1.autoAimState()")
            tid0 = ring0['ring'].get('targetId')
            pg.evaluate("() => { window.A1.setMoveVector(0, 0); window.A1.qaResetCooldowns(); }")
            pg.wait_for_timeout(150)
            ring0 = pg.evaluate("() => window.A1.autoAimState()")
            tid0 = ring0['ring'].get('targetId')
            pre = pg.evaluate("""() => { const A = window.A1, p = A.player; const r = A.autoAimState(); const m = r.ring.targetId ? A.qaMobById(r.ring.targetId) : null; if (!m) return null;
              const before = { id: m.aiId, exp: Math.atan2(m.x - p.x, m.z - p.z), yawBefore: p.yaw, hpBefore: m.hp, ringTid: r.ring.targetId, dist: r.ring.dist };
              A.pressAttack('light'); return before; }""")
            pg.wait_for_timeout(80)
            aim1 = pg.evaluate("() => { const r = window.A1.autoAimState(); const p = window.A1.player; return { r: r, yaw: p.yaw }; }")
            try:
                pg.wait_for_function("(a) => { const m = window.A1.qaMobById(a[0]); return !m || m.state === 'dead' || m.hp < a[1]; }", arg=[pre['id'], pre['hpBefore']], timeout=9000, polling=100)
            except Exception:
                pass
            mob_after = pg.evaluate("(id) => window.A1.qaMobById(id)", pre['id']) if pre else None
            import math
            yaw_diff = abs(math.atan2(math.sin(aim1['yaw'] - pre['exp']), math.cos(aim1['yaw'] - pre['exp']))) if pre else 9
            yaw_ok = bool(pre) and yaw_diff < 0.2 and pre['yawBefore'] != aim1['yaw']
            hit_ok = bool(mob_after) and (mob_after['state'] == 'dead' or mob_after['hp'] < pre['hpBefore'])
            ring_mesh = aim1['r'].get('targetRingMesh')
            add('soft-auto-target-aim-and-ring', bool(tid0) and pre is not None and pre['ringTid'] == tid0 and aim1['r']['last'].get('applied') is True and aim1['r']['last'].get('targetId') == pre['id'] and aim1['r']['last'].get('reason') == 'aimed' and yaw_ok and hit_ok and ring0['ring'].get('visible') is True and ring0['ring'].get('color') == '#f2c15a' and bool(ring_mesh) and ring_mesh.get('visible') is True and ring_mesh.get('blending') == 2,
                '대상 %s · 링 target=%s dist=%s · 조준 applied=%s reason=%s · yaw %.2f→%.2f(기대 %.2f · Δ%.2f) · 명중 hp %s→%s state=%s · 링 visible=%s color=%s additive=%s opacity=%s' % (tid0, ring0['ring'].get('targetId'), (pre or {}).get('dist'), aim1['r']['last'].get('applied'), aim1['r']['last'].get('reason'), (pre or {}).get('yawBefore', 9), aim1['yaw'], (pre or {}).get('exp', 9), yaw_diff, (pre or {}).get('hpBefore'), (mob_after or {}).get('hp'), (mob_after or {}).get('state'), ring0['ring'].get('visible'), ring0['ring'].get('color'), (ring_mesh or {}).get('blending'), (ring_mesh or {}).get('opacity')))
            pg.wait_for_timeout(700)
    
            # 스틱을 적 반대 방향으로 꾹 당기면 수동 조준 우선(소프트 예외)
            sk0 = pg.evaluate("""() => { const A = window.A1, s = A.debugState(); const p = A.player;
               const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === 'field_mouse');
               if (!ms.length) return null;
               ms.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
               const m = ms[0]; p.x = m.x + 2.0; p.z = m.z; A.S.hp = A.S.maxHp; A.setMoveVector(0, 0); return { id: m.aiId }; }""")
            pg.wait_for_timeout(250)
            mvj = None
            mvt = {'dot': 0.0, 'tid': None}
            import math as _m
            for sd in ([1, 0], [-1, 0], [0, 1], [0, -1]):
                pg.evaluate("(v) => window.A1.setMoveVector(v[0], v[1])", sd)
                pg.wait_for_timeout(90)
                mvt = pg.evaluate("() => { const A = window.A1; const p = A.player; const w = A.qaMoveInputWorld(); const r = A.debugState().autoAim.ring; const m = r && r.targetId ? A.qaMobById(r.targetId) : null; const dx = m ? m.x - p.x : 0, dz = m ? m.z - p.z : 0; const dl = Math.hypot(dx, dz) || 1; return { dot: (w.x * dx + w.z * dz) / dl, w: w, tid: r ? r.targetId : null }; }")
                if mvt['dot'] < -0.35:
                    mvj = mvt; break
            skips0 = pg.evaluate("() => window.A1.autoAimState().skips")
            pg.evaluate("() => { window.A1.qaResetCooldowns(); window.A1.pressAttack('light'); }")
            pg.wait_for_timeout(120)
            sk1 = pg.evaluate("() => window.A1.autoAimState()")
            pg.evaluate("() => window.A1.setMoveVector(0, 0)")
            mvd = mvj or mvt
            add('soft-auto-target-stick-override', sk0 is not None and bool(mvj) and mvj['dot'] < -0.35 and sk1['last'].get('applied') is False and sk1['last'].get('reason') == 'stick_override' and sk1['skips'] == skips0 + 1 and (sk1.get('lastSkip') or {}).get('reason') == 'stick_override',
                '스틱 반대 방향 dot=%.2f → last=%s · skips %s→%s (링 대상=%s)' % (mvd['dot'], sk1['last'].get('reason'), skips0, sk1['skips'], mvd.get('tid')))
            pg.wait_for_timeout(800)
    
            # ── 2026-12-27 — 드랍 등급별 반투명 빛기둥 (#8): 일반/고급 없음 · 희귀 가는 빛 · 전설+ 앤틱골드 + 자석 흡입 + 획득 즉시 100% 제거 ──
            pg.evaluate("() => { window.A1.qaClearDrops(); const p = window.A1.player; p.x = 30; p.z = -12; const S = window.A1.S; S.hp = S.maxHp; }")
            pg.wait_for_timeout(300)
            dr = pg.evaluate("""() => { const A = window.A1;
              const out = {};
              out.gold = A.qaSpawnDrop('gold', 7, 'auto', 6, 0);
              out.mat = A.qaSpawnDrop('mat', 'rustIron', 'auto', 6, 2);
              out.pot = A.qaSpawnDrop('pot', 'hp', 'auto', 6, -2);
              out.leg = A.qaSpawnDrop('gear', 'qaLegend', 'legendary', 6, 4);
              out.myth = A.qaSpawnDrop('gear', 'qaMyth', 'mythic', 6, -4);
              return out; }""")
            pg.wait_for_timeout(350)
            ds1 = pg.evaluate("() => window.A1.dropState()")
            by_val = { str(it['val']): it for it in ds1['items'] }
            pillars_ok = (len(ds1['items']) == 5 and ('rustIron' in by_val) and by_val.get('rustIron', {}).get('pillarKind') is None and by_val.get('7', {}).get('pillarKind') is None
                          and by_val.get('hp', {}).get('pillarKind') == 'rare-thin' and by_val.get('hp', {}).get('color') == '#3B82F6'
                          and by_val.get('qaLegend', {}).get('pillarKind') == 'antique-gold' and by_val.get('qaLegend', {}).get('color') == '#F5C542'
                          and by_val.get('qaMyth', {}).get('pillarKind') == 'antique-gold' and by_val.get('qaMyth', {}).get('color') == '#E53935')
            add('drop-pillar-by-rarity', pillars_ok, '드랍 %d개 · 금/재료 기둥없음=%s/%s · 물약(희귀)=%s(%s) · 전설=%s(%s) · 신화=%s(%s)' % (len(ds1['items']), by_val.get('7', {}).get('pillarKind'), by_val.get('rustIron', {}).get('pillarKind'), by_val.get('hp', {}).get('pillarKind'), by_val.get('hp', {}).get('color'), by_val.get('qaLegend', {}).get('pillarKind'), by_val.get('qaLegend', {}).get('color'), by_val.get('qaMyth', {}).get('pillarKind'), by_val.get('qaMyth', {}).get('color')))
            # ── 캡처: 동쪽 사냥터 잿빛 슬라임 .glb + 희귀/전설 드랍 빛기둥 + 호박빛 타겟 링 (열린 잔디 · slime-1 부근) ──
            sl_shot = pg.evaluate("""() => { const A = window.A1; const sl = A.debugState().ai.mobs.filter(m => m.enemyType === 'ash_slime' && m.state !== 'dead')[0]; if (!sl) return null;
               A.qaClearDrops(); const p = A.player; p.x = sl.x; p.z = sl.z + 2.9; p.yaw = Math.PI; A.setMoveVector(0, 0); A.setCamYaw(0.62); A.qaResetCooldowns(); return { x: sl.x, z: sl.z, id: sl.aiId }; }""")
            pg.wait_for_timeout(1500)
            if sl_shot:
                pg.evaluate("(a) => { const A = window.A1; const p = A.player; A.qaSpawnDrop('pot', 'hp', 'auto', a.x - 2.2 - p.x, a.z - 0.3 - p.z); A.qaSpawnDrop('gear', 'qaLegend', 'legendary', a.x + 2.4 - p.x, a.z - 0.2 - p.z); }", sl_shot)
                pg.wait_for_timeout(450)
                pg.evaluate("() => { window.A1.forceZoneRender(); }")
                pg.wait_for_timeout(450)
            pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-slime-reset-fx-desktop.png'), timeout=120000)
            probe['slime_shot'] = pg.evaluate("() => ({ drops: window.A1.dropState().items, aim: window.A1.autoAimState().ring, slimes: window.A1.debugState().ai.mobs.filter(m => m.enemyType === 'ash_slime').map(m => ({ glb: m.glb, x: m.x, z: m.z })) })")
            # 자석 흡입 + 획득 즉시 잔여물 100% 제거
            pg.evaluate("() => window.A1.qaClearDrops()")
            pg.wait_for_timeout(150)
            pg.evaluate("() => { window.A1.qaSpawnDrop('pot', 'hp', 'auto', 2.6, 0.3); }")
            try:
                pg.wait_for_function("() => window.A1.dropState().count === 0", timeout=8000, polling=100)
            except Exception:
                pass
            ds2 = pg.evaluate("() => window.A1.dropState()")
            add('drop-magnet-pickup-cleanup-100', ds2['count'] == 0 and ds2['orphans']['dropPillar'] == 0 and ds2['orphans']['dropItem'] == 0 and bool(ds2.get('lastCollect')) and ds2['lastCollect'].get('removed') == 100 and ds2['lastCollect'].get('pillarKind') == 'rare-thin',
                '희귀 물약 자석 흡입 → 남은 드랍 %d · 씬 잔여물 빛기둥 %d/아이템 %d · lastCollect=%s' % (ds2['count'], ds2['orphans']['dropPillar'], ds2['orphans']['dropItem'], json.dumps(ds2.get('lastCollect'), ensure_ascii=False)[:140]))
    
            # ── 2026-12-27 — 필드 리스폰 타이머(비선공 12~15초 · 선공 20~25초) + 8m 근접 스폰 금지 ──
            rcfg = pg.evaluate("() => window.A1.debugState().respawn")
            add('respawn-timer-config-2026-12-27', rcfg['guardRadius'] == 8.0 and rcfg['delay']['passiveMin'] == 12.0 and rcfg['delay']['passiveMax'] == 15.0 and rcfg['delay']['aggressiveMin'] == 20.0 and rcfg['delay']['aggressiveMax'] == 25.0,
                '비선공 %.0f~%.0f초 · 선공 %.0f~%.0f초 · 근접 스폰 금지 반경 %.0fm' % (rcfg['delay']['passiveMin'], rcfg['delay']['passiveMax'], rcfg['delay']['aggressiveMin'], rcfg['delay']['aggressiveMax'], rcfg['guardRadius']))
            kp = pg.evaluate("""() => { const A = window.A1, s = A.debugState();
              const pick = (et) => s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === et)[0];
              const sl = pick('ash_slime') || pick('field_mouse'); const wf = pick('young_wolf') || pick('goblin');
              if (!sl || !wf) return null;
              A.qaSetMobHp(sl.aiId, 1); A.qaHurtMob(sl.aiId, 999);
              A.qaSetMobHp(wf.aiId, 1); A.qaHurtMob(wf.aiId, 999);
              return { passiveId: sl.aiId, passiveType: sl.enemyType, aggroId: wf.aiId, aggroType: wf.enemyType, q: A.qaRespawn() }; }""")
            pq = [x for x in (kp or {}).get('q', []) if x.get('enemyType') == (kp or {}).get('passiveType')]
            aq = [x for x in (kp or {}).get('q', []) if x.get('enemyType') == (kp or {}).get('aggroType')]
            add('respawn-timers-passive-12-15-aggressive-20-25', kp is not None and len(pq) == 1 and len(aq) == 1 and 11.9 <= pq[0]['t'] <= 15.2 and 19.9 <= aq[0]['t'] <= 25.2,
                '비선공 %s 리스폰 %.2f초(12~15) · 선공 %s 리스폰 %.2f초(20~25)' % ((kp or {}).get('passiveType'), pq[0]['t'] if pq else -1, (kp or {}).get('aggroType'), aq[0]['t'] if aq else -1))
            # 8m 근접 가드: 타이머 0.05초로 당기고 플레이어를 그 자리 7m 옆에 둔 뒤 지연 확인
            kg = None
            if aq:
                kg = pg.evaluate("""(x) => { const A = window.A1; const q = A.qaRespawn(); const idx = q.findIndex(it => it.enemyType === x.et); A.qaRespawn(idx, 0.05);
                   const p = A.player; p.x = x.px + 7.0; p.z = x.pz; A.S.hp = A.S.maxHp; return idx; }""", {'et': aq[0]['enemyType'], 'px': aq[0]['x'], 'pz': aq[0]['z']})
                pg.wait_for_timeout(1500)
                gd = pg.evaluate("() => { const s = window.A1.debugState(); const d = s.respawn.lastDeferred; return { deferred: s.respawn.deferred, last: d, still: s.respawn.queue.some(q => q.enemyType === 'young_wolf' || q.enemyType === 'goblin') }; }")
                add('respawn-guard-8m-near', kg is not None and gd['deferred'] >= 1 and gd['last'] is not None and gd['last']['d'] < 8.0 and gd['last']['d'] >= 6.0, '리스폰 0.05초 + 플레이어 %.1fm 옆 → 지연 %d회 (반경 8m)' % ((gd['last'] or {}).get('d', -1), gd['deferred']))
                pg.evaluate("() => { const p = window.A1.player; p.x = 30; p.z = 22; window.A1.S.hp = window.A1.S.maxHp; }")
                pg.wait_for_timeout(700)
    
            # ── 2026-12-27 — 리쉬 복귀 중 무적 + 도착 시 HP 100% 리셋 ── (헤드리스 저프레임 가속: 게임 시간 4배)
            pg.evaluate("() => { window.__A1_TIME_SCALE = 5.5; }")
            lw = pg.evaluate("""() => { const A = window.A1, s = A.debugState(); const p = A.player;
               const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === 'young_wolf');
               if (!ms.length) return null;
               ms.sort((a, b) => Math.hypot(a.x - 70, a.z - 3) - Math.hypot(b.x - 70, b.z - 3));
               const m = ms[0];
               A.qaSetMobHp(m.aiId, 18);
               p.x = m.home[0] - 3.0; p.z = m.home[1]; A.S.hp = A.S.maxHp;   /* 인식 8.5m 안 · 야영지 안전지대 밖 → 추격 유도 */
               return { id: m.aiId, home: m.home, maxHp: m.maxHp }; }""")
            try:
                pg.wait_for_function("(id) => { const m = window.A1.qaMobById(id); return !!m && (m.state === 'chase' || m.state === 'attack'); }", arg=lw['id'], timeout=10000, polling=100)
            except Exception:
                pass
            pg.wait_for_timeout(400)
            pg.evaluate("(h) => { const p = window.A1.player; p.x = h[0] - 16.0; p.z = h[1]; window.A1.S.hp = window.A1.S.maxHp; }", lw['home'])
            try:
                pg.wait_for_function("(id) => { const m = window.A1.qaMobById(id); return !!m && m.state === 'return'; }", arg=lw['id'], timeout=22000, polling=100)
            except Exception:
                pass
            ret1 = pg.evaluate("(id) => window.A1.qaMobById(id)", lw['id'])
            inv = pg.evaluate("(id) => window.A1.qaHurtMob(id, 12)", lw['id'])
            inv_state = pg.evaluate("(id) => window.A1.qaMobById(id)", lw['id'])
            try:
                pg.wait_for_function("(id) => { const m = window.A1.qaMobById(id); return !!m && m.state === 'idle'; }", arg=lw['id'], timeout=22000, polling=120)
            except Exception:
                pass
            ret2 = pg.evaluate("(id) => window.A1.qaMobById(id)", lw['id'])
            pg.evaluate("() => { window.__A1_TIME_SCALE = 1; }")
            add('leash-return-invulnerable-full-heal', lw is not None and ret1 is not None and ret1['state'] == 'return' and inv is not None and inv['after'] == inv['before'] and ret2 is not None and ret2['state'] == 'idle' and ret2['hp'] == ret2['maxHp'],
                '리쉬 12~14m 이탈 → state=%s(hp %s) · 복귀 중 타격 12 → hp %s→%s(무적) · 도착 state=%s hp %s/%s(100%% 리셋)' % ((ret1 or {}).get('state'), (ret1 or {}).get('hp'), (inv or {}).get('before'), (inv or {}).get('after'), (ret2 or {}).get('state'), (ret2 or {}).get('hp'), (ret2 or {}).get('maxHp')))
            rs = pg.evaluate("() => { window.A1.qaNoExp = false; const r = window.A1.qaProgressRestore(window.__A1_SNAP); window.A1.qaResetCooldowns(); return r; }")
            probe['progress_restored_after_qa_kills'] = rs
    
            # 레벨업(+3점) + 자동 서임 배너 — exp 60(×2 곡선) 바로 앞에서 들쥐 1마리 처치
            lv0 = pg.evaluate("() => { window.A1.S.exp = 55; return { lv: window.A1.S.level, exp: window.A1.S.exp, pts: window.A1.statsState().stats.unspentPoints }; }")
            cer = pg.evaluate("""() => { window.A1.cheatKillNearest(1); return { stat: window.A1.statsState().stats, rank: window.A1.rankCeremonyState(), toast: document.getElementById('a1Toast').textContent.replace(/\\s+/g,' ').trim(), expanded: window.A1.debugState().wiredRank }; }""")
            probe['levelup_ceremony'] = cer
            add('levelup-stat-points-3', cer['stat']['level'] == 2 and cer['stat']['unspentPoints'] == 3 and cer['stat']['earnedPoints'] == 3 and cer['stat']['stats']['str'] == 5,
                'Lv%d · earned=%d · unspent=%d · stats=%s' % (cer['stat']['level'], cer['stat']['earnedPoints'], cer['stat']['unspentPoints'], cer['stat']['stats']))
            add('rank-ceremony-auto', cer['rank']['active'] is True and cer['rank']['bannerVisible'] is True and cer['rank']['title'] == '수습 순례 기사' and cer['rank']['durationMs'] == 2500,
                json.dumps(cer['rank'], ensure_ascii=False)[:200])
            pg.screenshot(path=os.path.join(DOWNLOADS, WIRED_PREFIX + '-rank-ceremony.png'), timeout=120000)
            try:
                pg.wait_for_function("() => window.A1.rankCeremonyState().active === false", timeout=6000, polling=80)
            except Exception:
                pass
            pg.wait_for_timeout(150)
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
    
            # ── 2026-12-27 #6 — 적 공격 바닥 붉은 전조(텔레그래프) → 구르기 무적 프레임과 연동 확인 ──
            try:
                pg.wait_for_function("() => window.A1.telegraphState().active >= 1", timeout=9000, polling=60)
                tele_on = True
            except Exception:
                tele_on = False
            if not tele_on:
                # 헤드리스 저프레임에서 늑대가 아직 공격까지 못 온 경우 — onAttack 과 같은 경로(전조+pendingDmgT)를 직접 발동
                pg.evaluate("() => window.A1.qaForceTelegraph()")
                pg.wait_for_timeout(120)
                tele_on = True
            tg1 = pg.evaluate("() => window.A1.telegraphState()")
            pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; window.A1.qaResetCooldowns(); window.A1.pressDodge(); }")
            pg.wait_for_timeout(30)
            dod = pg.evaluate("() => { const t = window.A1.telegraphState(); const b = window.A1.qaHurtPlayer(20); return { ifr: t.playerIframeT, hurt: b, tg: t.active }; }")
            try:
                pg.wait_for_function("() => window.A1.telegraphState().playerIframeT <= 0", timeout=12000, polling=60)
            except Exception:
                pass
            pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; }")
            hurt2 = pg.evaluate("() => window.A1.qaHurtPlayer(20)")
            pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; }")
            one = (tg1['list'] or [{}])[0]
            add('enemy-telegraph-and-dodge-iframe', tele_on and bool(one) and one.get('color') == '#ff3b1f' and one.get('ringColor') == '#ff5a2a' and 1.0 <= one.get('radius', 0) <= 2.6 and one.get('fillOpacity', 0) > 0.1 and dod['ifr'] > 0.15 and dod['hurt']['blocked'] is True and dod['hurt']['before'] == dod['hurt']['after'] and hurt2['blocked'] is False and hurt2['after'] < hurt2['before'],
                '바닥 붉은 전조 %d개 (radius=%s · color=%s · fill=%.2f) → 구르기 iframe=%.2f초 중 피해 20 → %s→%s(차단=%s) · iframe 종료 후 피해 20 → %s→%s(차단=%s)' % (tg1['active'], one.get('radius'), one.get('color'), one.get('fillOpacity', 0), dod['ifr'], dod['hurt']['before'], dod['hurt']['after'], dod['hurt']['blocked'], hurt2['before'], hurt2['after'], hurt2['blocked']))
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
    
            if SEG != 'desktop-fast':
                run_dungeon_desktop(pg, add, probe)
                probe['console_all'] = errs_all[:20]
                add('desktop-console-errors-zero', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False)[:240])
            ctx.close()

        if SEG != 'desktop':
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
            # ── 2026-12-27 — 모바일 844×390 가로 던전 + «던전 초기화» 메뉴 캡처(넘침 0) ──
            for _ in range(60):
                ok = mpg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
                if ok: break
                mpg.wait_for_timeout(250)
            mpg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=120000, polling=300)
            mpg.wait_for_timeout(500)
            for _ in range(60):
                ok = mpg.evaluate("() => { try { return !!window.A1.zoneTravel('dungeon_wolf', 'fromField', { via: 'cave' }); } catch (e) { return false; } }")
                if ok: break
                mpg.wait_for_timeout(250)
            mpg.wait_for_function("() => window.A1.debugState().mode === 'dungeon' && window.A1.dungeonState().mobCount >= 4", timeout=120000, polling=300)
            mpg.wait_for_timeout(900)
            mpg.evaluate("() => { const A = window.A1; A.S.hp = A.S.maxHp; A.toggleMenu('menu'); }")
            mpg.wait_for_timeout(500)
            mm = mpg.evaluate("""() => { const pop = document.getElementById('a1MenuPop'); const b = document.getElementById('a1MpDungeonResetBtn'); const r = pop.getBoundingClientRect(); const br = b ? b.getBoundingClientRect() : null; const de = document.documentElement;
              return { open: !pop.classList.contains('a1-hidden'), btn: !!b, label: b ? b.textContent : null, pop: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], btnRect: br ? [Math.round(br.left), Math.round(br.top), Math.round(br.right), Math.round(br.bottom)] : null, vw: innerWidth, vh: innerHeight, sw: de.scrollWidth, sh: de.scrollHeight, dungeon: window.A1.dungeonState(), overlaps: window.A1.checkLayout ? window.A1.checkLayout().overlaps : null }; }""")
            probe['mobile_dungeon_reset'] = mm
            mpop = mm['pop']; mbr = mm['btnRect'] or [0, 0, 0, 0]
            pop_fit = mm['open'] and mpop[0] >= 0 and mpop[1] >= 0 and mpop[2] <= mm['vw'] + 1 and mpop[3] <= mm['vh'] + 1
            btn_in = mm['btn'] and mbr[0] >= 0 and mbr[1] >= 0 and mbr[2] <= mm['vw'] + 1 and mbr[3] <= mm['vh'] + 1
            add('mobile-dungeon-reset-menu-844x390', mm['dungeon']['inDungeon'] and mm['vw'] == 844 and mm['vh'] == 390 and pop_fit and btn_in and '던전 초기화' in (mm['label'] or '') and mm['sw'] <= mm['vw'] + 1 and mm['sh'] <= mm['vh'] + 1,
                '844×390 던전 + 메뉴 — 팝오버 %s 뷰포트 %dx%d · 버튼 "%s" rect=%s · scroll %dx%d · 겹침=%s' % (mm['pop'], mm['vw'], mm['vh'], mm['label'], mm['btnRect'], mm['sw'], mm['sh'], mm['overlaps']))
            mpg.screenshot(path=os.path.join(DOWNLOADS, 'act1-dungeon-reset-mobile.png'), timeout=120000)
            add('mobile-console-errors-zero', len(errs_m) == 0, json.dumps(errs_m[:5], ensure_ascii=False)[:240])
            mctx.close()
        br.close()
    srv.shutdown()
    os.makedirs(WORK, exist_ok=True)
    dedup = {}
    for r in RESULTS:
        dedup[r['name']] = r
    RESULTS[:] = list(dedup.values())
    json.dump({'results': RESULTS, 'probe': probe}, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    passed = sum(1 for r in RESULTS if r['ok'])
    print('\n========== act1 WIRED QA: %d PASS / %d FAIL ==========' % (passed, len(RESULTS) - passed), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print(' FAILED →', r['name'], r['detail'][:200])

def _run_dungeon_only():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    probe = {}
    errs = []
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:240]) if (m.type == 'error' and "GLTFLoader: Couldn't load texture blob" not in m.text) else None)
        pg.goto(base + '/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); window.A1.forceQuest(0); window.A1.S.unlocked.attack = true; }")
        pg.wait_for_timeout(400)
        for _ in range(80):
            ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
            if ok: break
            pg.wait_for_timeout(250)
        pg.wait_for_function("() => window.A1.debugState().mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=120000, polling=300)
        pg.wait_for_timeout(400)
        run_dungeon_desktop(pg, add, probe)
        add('desktop-console-errors-zero', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False)[:240])
        ctx.close(); br.close()
    srv.shutdown()
    dedup = {}
    for r in RESULTS:
        dedup[r['name']] = r
    RESULTS[:] = list(dedup.values())
    json.dump({'results': RESULTS, 'probe': probe}, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    passed = sum(1 for r in RESULTS if r['ok'])
    print('\n========== act1 WIRED DUNGEON QA: %d PASS / %d FAIL ==========' % (passed, len(RESULTS) - passed), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print(' FAILED →', r['name'], r['detail'][:200])

def main():
    attempts = int(os.environ.get('WIRED_ATTEMPTS', '4'))
    fn = _run_dungeon_only if SEG == 'dungeon' else _run_once
    last_err = None
    for i in range(1, attempts + 1):
        try:
            fn()
            last_err = None
            break
        except Exception as e:
            last_err = e
            print('ATTEMPT %d failed (브라우저 크래시 등 — 재시도): %s' % (i, str(e)[:240]), flush=True)
            time.sleep(2)
    if last_err is not None:
        raise last_err

if __name__ == '__main__':
    main()
