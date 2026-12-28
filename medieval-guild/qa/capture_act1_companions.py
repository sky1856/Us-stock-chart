#!/usr/bin/env python3
"""1막 1번 동료 동행 AI & 2막 2번 동료 · 용병 고용소 기반 — 헤드리스 Chromium 검증 캡처.

  python3 qa/capture_act1_companions.py          (medieval-guild 폴더에서)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님 · 실기기 FPS/발열 측정 불가)
  A. 1막 1번 동료 합류 이벤트 — 9단계 「잿빛 깃발 · 정찰대장」 토벌(forceQuest 8) → 합류 모달 → [동행을 시작한다]
     · 기존 .glb 재사용(왕실 기사 / 장궁 용병) · 2D 누끼 0 · 직업 중복 금지(전사 플레이어 → 궁수, 그 외 → 전사)
  B. 실전 동행 AI — 추적 · 주변 적 자동 타깃 · 기본 공격 · 보조 스킬 · 대사(로컬 풀) · 좌상단 미니 파티 초상화 칩
  C. HP 관리 — 몹 공격 피격 → 쓰러짐 → 전투 종료/안전 구역 자동 회복(영구 사망 0)
  D. 명령 3종 — 집중 공격 / 방어 / 대기 (팝오버 · 저장)
  E. 2막 2번 동료 정의 + 용병 고용소 패널 — 고용/해제 · 파티 슬롯 최대 3동료 · 골드 연동 · 부족/가득 가드 · 100% 한글
     · 2막 개방 전에는 '아덴 외성 여관에서 개방' 안내 + QA 미리보기 훅
  F. 자동 저장·이어하기 복원 (`darksalt_act1.companions_v1`) · `?mode=new` 초기화
  G. 레이아웃 겹침 0 — 데스크톱 1440×900 · 모바일 844×390 (🐾 강아지 배지 · 《등불의 가호》 링 · 미니맵 · HUD checkLayout)
  H. 콘솔 에러 0 · pageerror 0

산출:
  /workspace/downloads/act1-companion-party-live.png   1번 동료 동행·전투 지원·좌상단 파티 초상화 실화면 (1440×900)
  /workspace/downloads/act1-mercenary-hall-ui.png      2막 용병 고용소 카드 UI 프리뷰 (1440×900)
  /workspace/downloads/act1-companion-mobile.png       모바일 844×390 레이아웃 겹침 0
  /workspace/work/act1_companions_qa.json              측정 로그
"""
import base64, functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-cp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
        '--js-flags=--max-old-space-size=1024', '--mute-audio', '--disable-extensions', '--no-first-run',
        '--disable-background-networking', '--disable-sync']
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
REPORT = os.path.join(WORK, 'act1_companions_qa.json')
SHOT_LIVE = os.path.join(DOWNLOADS, 'act1-companion-party-live.png')
SHOT_HALL = os.path.join(DOWNLOADS, 'act1-mercenary-hall-ui.png')
SHOT_MOBILE = os.path.join(DOWNLOADS, 'act1-companion-mobile.png')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
URL_PATH = '/medieval-guild/act1.html'
KEY = 'darksalt_act1.companions_v1'
SAVED_3 = {"v": 1, "joined": {"c1": True, "c2": False}, "c1Class": "warrior", "c2Class": None,
           "hired": ["merc_warrior", "merc_archer"], "stance": "focus", "updatedAt": 1798443600000}
SAVED_1 = {"v": 1, "joined": {"c1": True, "c2": False}, "c1Class": "warrior", "c2Class": None,
           "hired": [], "stance": "focus", "updatedAt": 1798443600000}


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True


def J(v): return json.dumps(v, ensure_ascii=False)
def log(*a): print(round(time.time() - T0, 1), *a, flush=True)


def start_server():
    srv = TS(('127.0.0.1', 0), functools.partial(Q, directory=MG))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def cdp_shot(ctx, pg, path):
    cdp = ctx.new_cdp_session(pg)
    r = cdp.send('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': False})
    open(path, 'wb').write(base64.b64decode(r['data']))
    try: cdp.detach()
    except Exception: pass


def wait_outdoor(pg, budget=90):
    """침대 기상 컷신을 건너뛰고 오두막 문 밖(마을)까지 — 느린 헤드리스에서도 폴링으로 버틴다."""
    t0 = time.time()
    while time.time() - t0 < budget:
        time.sleep(1.0)
        try:
            st = pg.evaluate("() => ({ mode: A1.mode, wake: A1.opening ? A1.opening().wake.active : null })")
            if st['mode'] == 'outdoor': return True
            if st['wake']:
                pg.evaluate("() => { A1.skipWake('qa'); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
        except Exception:
            pass
    return False


def wait_party_glb(pg, budget=40):
    t0 = time.time(); par = None
    while time.time() - t0 < budget:
        pg.wait_for_timeout(500)
        par = pg.evaluate("() => Act1Companions.party().map(p=>({id:p.id,name:p.name,cls:p.cls,glb:p.glbState,vis:p.visible,d:p.distToPlayer,hp:p.hp,maxHp:p.maxHp}))")
        if par and all(p['glb'] == 'ok' and p['vis'] for p in par): return par
    return par


T0 = time.time()
report = {'startedAt': time.strftime('%Y-%m-%d %H:%M:%S'), 'tests': {}, 'console': [], 'shots': {}}


def main():
    srv, port = start_server()
    base = f'http://127.0.0.1:{port}{URL_PATH}'
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)

        # ─────────────────────────────────────────────────────────────────
        # 1) 데스크톱 1440×900 — 합류 → 전투 → 레이아웃 → HP → 명령 → 용병 고용소
        # ─────────────────────────────────────────────────────────────────
        ctx = br.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page(); pg.set_default_timeout(120000); errs = []
        pg.on('pageerror', lambda e: (errs.append('pageerror:' + str(e)[:300]), log('PAGEERR', str(e)[:300])))
        pg.on('console', lambda m: (errs.append('console:' + m.text[:300]), log('CONSOLE', m.text[:300])) if m.type == 'error' else None)
        pg.goto(f'{base}?class=mage&a1time=day&v3dquality=low&v3dscale=0.35&act1qa=1', wait_until='domcontentloaded', timeout=180000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=300000, polling=300); log('booted desktop')
        pg.wait_for_timeout(900)
        pg.evaluate("""() => { window.ACT1_QA_NO_VIDEO = true; A1.skipWake('qa'); for (let i = 0; i < 8; i++) A1.forceQuest(i); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }""")
        if not wait_outdoor(pg, 60):
            pg.evaluate("() => { A1.skipWake('qa'); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
            assert wait_outdoor(pg, 90), '마을 진입 실패'
        pg.wait_for_timeout(900)
        pg.evaluate("() => A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' })")
        pg.wait_for_function("() => { const t = window.__A1EXT.travel; return t.settled && t.settled.zoneId === 'east_field'; }", timeout=180000, polling=250)
        pg.wait_for_timeout(900)
        pg.evaluate("() => { try { A1.dogAdopt('bau', '바우'); } catch(e) {} A1.qaGoddessBuff(15*60*1000); }")
        pg.wait_for_timeout(500)
        # A. 합류 이벤트
        pg.evaluate("() => A1.forceQuest(8)")
        pg.wait_for_function("() => { const d = document.getElementById('cpJoin'); return d && !d.classList.contains('cp-hidden'); }", timeout=90000, polling=250)
        pg.wait_for_timeout(300)
        join = pg.evaluate("() => ({ kicker: document.getElementById('cpJoinKicker').textContent, name: document.getElementById('cpJoinName').textContent, role: document.getElementById('cpJoinRole').textContent, quote: document.getElementById('cpJoinQuote').textContent })")
        pg.evaluate("() => document.getElementById('cpJoinOk').click()")
        pg.wait_for_function("() => Act1Companions.state().joined.c1 === true", timeout=10000, polling=100)
        pg.wait_for_timeout(900)
        after_join = pg.evaluate("() => { const s = Act1Companions.state(); const p = Act1Companions.party()[0]; return { joined: s.joined, c1Class: s.c1Class, name: p.name, cls: p.cls, glb: p.glbState, dist: p.distToPlayer, chips: Act1Companions.chips().map(c => c.cid) }; }")
        log('A JOIN', J(join), J(after_join))
        # B. 전투 — 고블린 야영지
        pg.evaluate("() => { A1.warp(56.5, 3.4); Act1Companions.qaSnap(); }")
        t0 = time.time(); comb = None
        while time.time() - t0 < 45:
            pg.wait_for_timeout(250)
            s = pg.evaluate("() => { const st = Act1Companions.state(); const p = Act1Companions.party()[0] || {}; return { strikes: st.stats.strikes, hits: st.stats.hits, skills: st.stats.skills, kills: st.stats.kills, target: p.targetId, dist: p.distToPlayer, hp: p.hp, glb: p.glbState }; }")
            if s['strikes'] >= 2: comb = s; break
        pg.wait_for_timeout(120)
        log('B COMBAT', J(comb))
        try: cdp_shot(ctx, pg, SHOT_LIVE); report['shots']['live'] = SHOT_LIVE
        except Exception as e: log('shot live fail', str(e)[:120])
        combat_stats = pg.evaluate("() => ({ st: Act1Companions.state().stats, party: Act1Companions.party().map(p => ({ id: p.id, x: p.x, z: p.z, d: p.distToPlayer, target: p.targetId, hits: p.stats.hits, skills: p.stats.skills, hp: p.hp, maxHp: p.maxHp })), speech: document.getElementById('cpSpeech').innerText.replace(/\\s+/g, ' ') })")
        log('B STATS', J(combat_stats))
        # G. 데스크톱 레이아웃 겹침
        lay = pg.evaluate("() => Act1Companions.qaLayout()")
        a1lay = pg.evaluate("() => A1.checkLayout()")
        log('G LAYOUT desktop', J(lay['issues']), 'A1', J(a1lay))
        # C. HP 관리
        pg.evaluate("() => Act1Companions.qaHealAll()")
        hp0 = pg.evaluate("() => Act1Companions.party()[0].hp")
        for _ in range(3):
            pg.evaluate("() => Act1Companions.qaForceStrike(40)"); pg.wait_for_timeout(650)
        hp1 = pg.evaluate("() => Act1Companions.party()[0].hp")
        pg.evaluate("() => Act1Companions.qaSimulateDown('c1')"); pg.wait_for_timeout(300)
        down = pg.evaluate("() => ({ down: Act1Companions.party()[0].down, chipDown: !!document.querySelector('.cp-chip.is-down') })")
        pg.evaluate("() => A1.cheatKillNearest(12)")
        t0 = time.time(); rev = None
        while time.time() - t0 < 16:
            pg.wait_for_timeout(400)
            rev = pg.evaluate("() => ({ down: Act1Companions.party()[0].down, hp: Act1Companions.party()[0].hp, maxHp: Act1Companions.party()[0].maxHp, st: Act1Companions.state().stats })")
            if not rev['down']: break
        log('C HP', J({'hp0': hp0, 'hpAfter3Strikes': hp1, 'down': down, 'after': rev}))
        # D. 명령 3종
        pg.evaluate("() => document.querySelector('.cp-chip[data-cid=\"c1\"]').click()"); pg.wait_for_timeout(250)
        pop = pg.evaluate("() => ({ open: !document.getElementById('cpPop').classList.contains('cp-hidden'), rect: Act1Companions.domRects().pop })")
        pg.evaluate("() => document.querySelector('.cp-pop__cmd[data-cmd=\"defend\"]').click()"); pg.wait_for_timeout(200)
        d1 = pg.evaluate("() => ({ st: Act1Companions.state().stance, chip: document.querySelector('.cp-chip[data-cid=\"c1\"]').getAttribute('data-stance') })")
        pg.evaluate("() => document.querySelector('.cp-pop__cmd[data-cmd=\"wait\"]').click()"); pg.wait_for_timeout(150)
        d2 = pg.evaluate("() => Act1Companions.state().stance")
        pg.evaluate("() => document.querySelector('.cp-pop__cmd[data-cmd=\"focus\"]').click()"); pg.wait_for_timeout(150)
        pg.evaluate("() => document.querySelector('.cp-chip[data-cid=\"c1\"]').click()"); pg.wait_for_timeout(120)
        log('D COMMANDS', J({'pop': pop, 'defend': d1, 'wait': d2}))
        # E. 용병 고용소 (QA 미리보기 · 골드 연동)
        pg.evaluate("() => { Act1Companions.qaSetGold(1200); Act1Companions.qaOpenHall({ previewUnlock: true }); }"); pg.wait_for_timeout(400)
        try: cdp_shot(ctx, pg, SHOT_HALL); report['shots']['hall'] = SHOT_HALL
        except Exception as e: log('shot hall fail', str(e)[:120])
        seq = {}
        seq['hire_warrior'] = pg.evaluate("() => Act1Companions.hire('merc_warrior')"); pg.wait_for_timeout(300)
        seq['hire_archer'] = pg.evaluate("() => Act1Companions.hire('merc_archer')"); pg.wait_for_timeout(300)
        seq['hire_mage_full'] = pg.evaluate("() => Act1Companions.hire('merc_mage')"); pg.wait_for_timeout(200)
        seq['notice_full'] = pg.evaluate("() => (document.querySelector('#cpHall .cp-hall__notice') || {}).innerText")
        seq['dismiss_warrior'] = pg.evaluate("() => Act1Companions.dismiss('merc_warrior')"); pg.wait_for_timeout(250)
        seq['hire_mage'] = pg.evaluate("() => Act1Companions.hire('merc_mage')"); pg.wait_for_timeout(300)
        seq['gold'] = pg.evaluate("() => A1.S.gold")
        seq['slots'] = pg.evaluate("() => Array.from(document.querySelectorAll('#cpHall .cp-slot')).map(s => s.innerText.replace(/\\s+/g, ' '))")
        pg.evaluate("() => Act1Companions.qaSetGold(10)"); pg.wait_for_timeout(150)
        seq['hire_poor'] = pg.evaluate("() => Act1Companions.hire('merc_healer')"); pg.wait_for_timeout(150)
        seq['notice_poor'] = pg.evaluate("() => (document.querySelector('#cpHall .cp-hall__notice') || {}).innerText")
        pg.evaluate("() => Act1Companions.closeHall()"); pg.wait_for_timeout(150)
        pg.evaluate("() => A1.forceQuest(9)"); pg.wait_for_timeout(200)
        seq['unlocked_after_act1Done'] = pg.evaluate("() => { Act1Companions.openHall(); const u = Act1Companions.state().hall.unlocked; Act1Companions.closeHall(); return u; }")
        log('E HALL', J(seq))
        report['tests']['desktop'] = {'join': join, 'afterJoin': after_join, 'combat': comb, 'combatStats': combat_stats,
                                      'layoutIssues': lay['issues'], 'a1Layout': a1lay, 'hp': {'hp0': hp0, 'hpAfter3Strikes': hp1, 'down': down, 'after': rev},
                                      'commands': {'pop': pop, 'defend': d1, 'wait': d2},
                                      'hall': seq, 'chips': lay['chips'], 'consoleErrors': errs[:8]}
        ctx.close()

        # ─────────────────────────────────────────────────────────────────
        # 2) 모바일 844×390 — 복원된 1번 동료 + 칩 2열 · 겹침 0 캡처
        # ─────────────────────────────────────────────────────────────────
        ctx2 = br.new_context(viewport={'width': 844, 'height': 390}, has_touch=True)
        ctx2.add_init_script("try{ localStorage.setItem('" + KEY + "', " + json.dumps(json.dumps(SAVED_1)) + "); }catch(e){}")
        pg2 = ctx2.new_page(); pg2.set_default_timeout(120000); errs2 = []
        pg2.on('pageerror', lambda e: (errs2.append('pageerror:' + str(e)[:300]), log('PAGEERR mobile', str(e)[:300])))
        pg2.on('console', lambda m: (errs2.append('console:' + m.text[:300]), log('CONSOLE mobile', m.text[:300])) if m.type == 'error' else None)
        pg2.goto(f'{base}?class=mage&a1time=day&v3dquality=low&v3dscale=0.5&act1qa=1', wait_until='domcontentloaded', timeout=180000)
        pg2.wait_for_function('window.A1 && window.A1.booted === true', timeout=300000, polling=300); log('booted mobile')
        pg2.wait_for_timeout(1000)
        pg2.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; A1.skipWake('qa'); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
        if not wait_outdoor(pg2, 60):
            pg2.evaluate("() => { A1.skipWake('qa'); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
            wait_outdoor(pg2, 90)
        pg2.wait_for_timeout(1500)
        pg2.evaluate("() => { try { A1.dogAdopt('bau', '바우'); } catch(e) {} A1.qaGoddessBuff(15*60*1000); }")
        par2 = wait_party_glb(pg2, 40)
        log('mobile party', J(par2))
        pg2.evaluate("() => { A1.warp(-1.5, 5.5); Act1Companions.qaSnap(); }")
        for _ in range(8):
            pg2.wait_for_timeout(2500)
            try:
                if pg2.evaluate("() => (Act1Companions.party()[0] || {}).distToPlayer") is not None:
                    if pg2.evaluate("() => Act1Companions.party()[0].distToPlayer") < 3: break
            except Exception: pass
        pg2.evaluate("() => Act1Companions.showSpeech('c1', '좋은 아침이야. 발자국이 광장 쪽으로 이어진다.')")
        pg2.wait_for_timeout(700)
        lay2 = pg2.evaluate("() => Act1Companions.qaLayout()")
        a1lay2 = pg2.evaluate("() => A1.checkLayout()")
        log('G LAYOUT mobile', J(lay2['issues']), 'A1', J(a1lay2))
        try: cdp_shot(ctx2, pg2, SHOT_MOBILE); report['shots']['mobile'] = SHOT_MOBILE
        except Exception as e: log('shot mobile fail', str(e)[:120])
        report['tests']['mobile'] = {'party': par2, 'layoutIssues': lay2['issues'], 'a1Layout': a1lay2,
                                     'chips': lay2['chips'], 'rects': {k: lay2['rects'][k] for k in ('speech', 'gold', 'dogBadge', 'buff', 'minimap', 'status', 'quest')},
                                     'consoleErrors': errs2[:8]}
        ctx2.close()

        # ─────────────────────────────────────────────────────────────────
        # 3) ?mode=new 초기화
        # ─────────────────────────────────────────────────────────────────
        ctx3 = br.new_context(viewport={'width': 800, 'height': 600})
        ctx3.add_init_script("try{ localStorage.setItem('" + KEY + "', " + json.dumps(json.dumps(SAVED_3)) + "); }catch(e){}")
        pg3 = ctx3.new_page(); pg3.set_default_timeout(120000); errs3 = []
        pg3.on('pageerror', lambda e: errs3.append('pageerror:' + str(e)[:300]))
        pg3.on('console', lambda m: errs3.append('console:' + m.text[:300]) if m.type == 'error' else None)
        pg3.goto(f'{base}?class=mage&act1qa=1&v3dquality=low&v3dscale=0.15&mode=new', wait_until='domcontentloaded', timeout=180000)
        pg3.wait_for_function('window.A1 && window.A1.booted === true', timeout=300000, polling=300); log('booted mode=new')
        pg3.wait_for_timeout(700)
        newst = pg3.evaluate("() => ({ state: (function(){ const s = Act1Companions.state(); return { joined: s.joined, hired: s.hired, party: s.party, c1Class: s.c1Class }; })(), key: localStorage.getItem('" + KEY + "'), chips: Act1Companions.chips().length })")
        log('F MODE=NEW', J(newst))
        report['tests']['modeNew'] = {'after': newst, 'consoleErrors': errs3[:8]}
        ctx3.close()
        br.close()
    srv.shutdown()
    report['console'] = {'desktopErrs': errs[:8]}
    report['finishedAt'] = time.strftime('%Y-%m-%d %H:%M:%S')
    open(REPORT, 'w').write(J(report))
    print('REPORT', REPORT, flush=True)


if __name__ == '__main__':
    main()
