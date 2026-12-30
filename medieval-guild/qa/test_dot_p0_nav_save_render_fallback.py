#!/usr/bin/env python3
"""DOT 04:30 P0 회귀 검증 — 장면 이동·저장 권위 / 렌더 NaN / GLB fallback (2026-12-30).

  python3 qa/test_dot_p0_nav_save_render_fallback.py            (전체)
  DOTP0_PART=act1|arden|cathedral|throne python3 qa/test_dot_p0_nav_save_render_fallback.py

검증 항목 (헤드리스 Chromium · swiftshader):
  act1 ① 8/10 관광(preview)은 WPS.ardenOuter 해금 0 · 저장 0 · preview URL
       ② 10/10 + saveNow 실패/throw → 이동 0 · ardenOuter 롤백 · 안내
       ③ 10/10 + 저장 성공 → journey URL · save envelope(캐릭터·동료·강아지·유품·퀘스트·거점) readback · reload 복원
       ④ 자동문 fade 중 위치/스폰 세대 변경 commit 취소 · 여관 모드 guard
       ⑤ 촌장 편지 autosave 실패 시 q1 완료 롤백(미수령) · 복구 후 저장 성공 시 완료
  arden ① keepDoor(알현실) — 명령서·서임 영수증 전 잠금 · 영수증 후 이동
       ② HEAD 대기 중 문 이탈 → 취소(200+700ms 타이머 강제 이동 0)
       ③ commit(700ms) 시점 권한 재검증 · 인계 저장 실패 시 이동 차단
       ④ 정상 대성당 진입 → 인계 상태 저장(from·outer·identity) + 실내 HUD Lv/이름 + 귀환 ?return= 보존
       ⑤ 귀환(?return=cathedralDoor) 시 외성 위치 복원
  cathedral/throne ① PointsMaterial opacity NaN 0 (정상 1/60 프레임 · update(NaN) 후에도 유한)
       ② invalid blocked 6/6(대성당) · 9/9(알현실)
       ③ GLB 전부 실패 → ready 가 정상 통과하지 않음(ok=false · degraded · fallback)
       ④ 대성당 altar 실패 + lantern 성공 → 대체 제단 1.22m(상면 2.22m) 위에 등불 안착(1.0m 불일치 0)
       ⑤ retryAssets() → 실패 자산 재시도 후 full 복구
       ⑥ dispose 중 늦게 도착한 GLB 재부착 0 (async 세대 가드)
"""
import functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-dotp0qa')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=768', '--mute-audio']
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
SAVE_KEY = 'darksalt_act1.auto.save_envelope_v1'
HANDOFF_KEY = 'darksalt_act2_handoff_v1'
STORY_KEY = 'darksalt_act2_story_v1'
RESULTS = []

def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; timeout = 10.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()

class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64

def start_server():
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=REPO))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:%d' % srv.server_address[1]

def new_page(pw, br, base, w=1024, h=640):
    ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, user_agent=UA)
    pg = ctx.new_page(); pg.set_default_timeout(120000)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:500]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:400]) if m.type == 'error' else None)
    return ctx, pg, errs

def reopen_page(ctx, errs, url=None):
    pg2 = ctx.new_page(); pg2.set_default_timeout(120000)
    pg2.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:500]))
    pg2.on('console', lambda m: errs.append('console:' + m.text[:400]) if m.type == 'error' else None)
    if url:
        pg2.goto(url, wait_until='domcontentloaded', timeout=120000)
    return pg2

def act1_boot(pg, base):
    url = base + '/medieval-guild/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day&v3dscale=0.25&v3dquality=low&a1preload=0'
    pg.goto(url, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    for _ in range(80):
        st = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake||{}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch(e){} } return { done:!!w.done, phase:o.phase }; } catch(e) { return {err:String(e)}; } }")
        if st.get('err') or st.get('done') or st.get('phase') == 'free':
            break
        pg.wait_for_timeout(300)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")

# ════════════════════════════════════════════════════════════════════════════
#  ACT1 — 1→2막 성문 이동 / 자동문 / 촌장 편지 저장
# ════════════════════════════════════════════════════════════════════════════
def part_act1(pw, br, base):
    ctx, pg, errs = new_page(pw, br, base, 800, 450)
    act1_boot(pg, base)
    print('[act1 boot ok]', flush=True)

    # ── ④ 자동문: fade 시작 후 위치 변경 · 스폰 세대 변경 · 여관 모드 guard ──
    s_door = pg.evaluate("""() => {
      const A = window.A1;
      A.mode = 'outdoor'; A.player.x = 30; A.player.z = 20; A.qaDoorTick(0.02);
      A.player.x = 1.86; A.player.z = -10.19;
      const b = A.doorAutoState();
      const go = A.qaDoorFadeGo('chief-in');
      A.player.x = 30; A.player.z = 20;                 /* 페이드 도중 순간 이동(스폰 세대 변화 없음) */
      const st = A.qaDoorTick(0.31);
      const afterMoved = { mode: A.mode, fade: st.fade, cancel: st.lastCancel, reject: st.lastReject, transitions: st.transitions, triggers: st.triggers, arm: st.arm };
      A.qaDoorTick(0.40);
      A.player.x = 1.86; A.player.z = -10.19;
      const go2 = A.qaDoorFadeGo('chief-in');
      A.qaDoorSpawnBump();                              /* 페이드 도중 새 스폰(부활·존 전환) */
      const st2 = A.qaDoorTick(0.31);
      const afterSpawn = { mode: A.mode, fade: st2.fade, cancel: st2.lastCancel, reject: st2.lastReject, transitions: st2.transitions };
      A.qaDoorTick(0.40);
      A.mode = 'outdoor'; A.player.x = 0; A.player.z = 0; A.qaDoorTick(0.02);
      const innOutOutdoor = A.qaDoorFadeGo('inn-out');   /* outdoor 에서 inn-out → mode 불일치 차단 */
      A.mode = 'inn';
      const innInInn = A.qaDoorFadeGo('inn-in');         /* inn 에서 inn-in → mode 불일치 차단 */
      A.mode = 'outdoor'; A.qaDoorTick(0.02);
      return { before: { transitions: b.transitions, triggers: b.triggers }, go: !!go, afterMoved, go2: !!go2, afterSpawn, innOutOutdoor: !!innOutOutdoor, innInInn: !!innInInn };
    }""")
    add('act1-door fade 중 위치 변경 → commit 취소(이동 0 · 카운터 롤백)',
        s_door['go'] is True and s_door['afterMoved']['mode'] == 'outdoor' and s_door['afterMoved']['fade']['active'] is False
        and (s_door['afterMoved']['cancel'] or {}).get('reason') == 'moved' and s_door['afterMoved']['transitions'] == s_door['before']['transitions']
        and s_door['afterMoved']['triggers'] == s_door['before']['triggers'],
        json.dumps({'go': s_door['go'], 'afterMoved': s_door['afterMoved']}, ensure_ascii=False)[:380])
    add('act1-door fade 중 스폰 세대 변경 → commit 취소(spawn_changed)',
        s_door['go2'] is True and s_door['afterSpawn']['mode'] == 'outdoor' and (s_door['afterSpawn']['cancel'] or {}).get('reason') == 'spawn_changed'
        and s_door['afterSpawn']['transitions'] == s_door['before']['transitions'],
        json.dumps(s_door['afterSpawn'], ensure_ascii=False)[:380])
    add('act1-door 여관 모드 guard — outdoor→inn-out · inn→inn-in 차단',
        s_door['innOutOutdoor'] is False and s_door['innInInn'] is False, f"inn-out@outdoor={s_door['innOutOutdoor']} inn-in@inn={s_door['innInInn']}")

    # ── ⑤ 촌장 편지: autosave 실패 시 q1 완료 롤백 / 복구 후 저장 성공 시 완료 ──
    s_letter = pg.evaluate("""() => {
      const A = window.A1; const KEY = 'darksalt_act1.auto.save_envelope_v1';
      A.forceQuest(0);
      const before = { q0: !!A.S.quest[0].done, q1: !!A.S.quest[1].done, received: A.debugState().letter.received, skillBook: !!A.S.unlocked.skillBook };
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (String(k).indexOf(KEY) === 0) throw new Error('qa_quota'); return orig.call(this, k, v); };
      const show1 = A.showLetterNow();
      const close1 = A.closeLetterNow(true);
      Storage.prototype.setItem = orig;
      const afterFail = { show: !!show1, close: !!close1, received: A.debugState().letter.received, q1: !!A.S.quest[1].done, q1count: A.S.quest[1].count, letter: !!A.S.letter,
        skillOpen: A.skillBookState().open, skillBook: !!A.S.unlocked.skillBook, popup: A.debugState().letter.popupOpen, exp: A.S.exp, level: A.S.level };
      /* 복구 후 재시도 — 저장 성공 시에만 편지·q1 확정 */
      const show2 = A.showLetterNow();
      const close2 = A.closeLetterNow(true);
      let payload = null; try { payload = JSON.parse(localStorage.getItem(KEY) || 'null'); payload = payload && payload.payload; } catch (e) {}
      const afterOk = { show: !!show2, close: !!close2, received: A.debugState().letter.received, q1: !!A.S.quest[1].done, q1count: A.S.quest[1].count,
        saved: payload ? { letter: payload.letter, chiefLetter: payload.chiefLetter, q1: payload.quest && payload.quest[1] } : null };
      try { A.closeSkillBookNow(true); } catch (e) {}
      return { before, afterFail, afterOk };
    }""")
    add('act1-letter 저장 실패 시 편지·q1 완료 롤백(수령 0)',
        s_letter['before']['q0'] is True and s_letter['before']['q1'] is False and s_letter['afterFail']['show'] is True and s_letter['afterFail']['close'] is False
        and s_letter['afterFail']['received'] is False and s_letter['afterFail']['q1'] is False and s_letter['afterFail']['letter'] is False
        and s_letter['afterFail']['skillOpen'] is False and s_letter['afterFail']['skillBook'] is False,
        json.dumps(s_letter['afterFail'], ensure_ascii=False)[:400])
    add('act1-letter 저장 복구 후 재시도 → 편지·q1 완료 + 저장본 readback',
        s_letter['afterOk']['close'] is True and s_letter['afterOk']['received'] is True and s_letter['afterOk']['q1'] is True
        and bool(s_letter['afterOk']['saved']) and s_letter['afterOk']['saved']['letter'] is True and s_letter['afterOk']['saved']['chiefLetter'] is True
        and bool(s_letter['afterOk']['saved']['q1'] and s_letter['afterOk']['saved']['q1'].get('done') is True),
        json.dumps(s_letter['afterOk'], ensure_ascii=False)[:400])

    # ── ② 10/10 + saveNow 실패/throw → 이동 0 · ardenOuter 롤백 ──
    s_gatefail = pg.evaluate("""() => {
      const A = window.A1;
      for (let i = 0; i < 10; i++) { if (i !== 9) A.S.quest[i].done = true; }
      A.S.quest[9].done = true; A.S.act1Done = true;
      const orig = A.saveNow; window.__origSaveNow = orig;
      const n0 = A.ardenGateState().navigations;
      A.saveNow = () => ({ ok: false, reason: 'qa_fail' });
      const g1 = A.ardenGateGo();
      const st1 = A.ardenGateState();
      const r1 = { go: !!g1, navigations: st1.navigations, navDelta: st1.navigations - n0, waypointUnlocked: st1.waypointUnlocked, lastBlocked: st1.lastBlocked, lastNav: st1.lastNav, navLock: st1.navLock };
      A.saveNow = () => { throw new Error('qa_throw'); };
      const g2 = A.ardenGateGo();
      const st2 = A.ardenGateState();
      const r2 = { go: !!g2, navigations: st2.navigations, waypointUnlocked: st2.waypointUnlocked, blocked: st2.blocked, lastBlocked: st2.lastBlocked, navLock: st2.navLock };
      A.saveNow = orig;
      let wp = null; try { const j = JSON.parse(localStorage.getItem('darksalt_act1.auto.save_envelope_v1') || 'null'); wp = j && j.payload && j.payload.waypoints; } catch (e) {}
      return { n0: n0, r1: r1, r2: r2, savedWaypoints: wp, journeyOpen: st2.journeyOpen };
    }""")
    add('act1-gate 10/10 + saveNow=false → 이동 0 · ardenOuter 롤백 · save_failed',
        s_gatefail['journeyOpen'] is True and s_gatefail['r1']['go'] is False and s_gatefail['r1']['navDelta'] == 0 and s_gatefail['r1']['waypointUnlocked'] is False
        and (s_gatefail['r1']['lastBlocked'] or {}).get('reason') == 'qa_fail' and (s_gatefail['savedWaypoints'] or {}).get('ardenOuter') is not True,
        json.dumps(s_gatefail['r1'], ensure_ascii=False)[:380])
    add('act1-gate 10/10 + saveNow throw → 이동 0 · ardenOuter 롤백',
        s_gatefail['r2']['go'] is False and s_gatefail['r2']['navigations'] == s_gatefail['r1']['navigations'] and s_gatefail['r2']['waypointUnlocked'] is False
        and s_gatefail['r2']['blocked'] >= 2,
        json.dumps(s_gatefail['r2'], ensure_ascii=False)[:380])
    pg.wait_for_timeout(1900)   # navLock 해제 대기

    # ── ① 8/10 관광(preview) — 저장 0 · 해금 0 · preview URL ──
    s_prev = pg.evaluate("""() => {
      const A = window.A1;
      for (let i = 0; i < 8; i++) { A.S.quest[i].done = true; }
      A.S.quest[8].done = false; A.S.quest[9].done = false; A.S.act1Done = false;
      const st0 = A.ardenGateState();
      const go = A.ardenGateGo();
      const st = A.ardenGateState();
      let wp = null; try { const j = JSON.parse(localStorage.getItem('darksalt_act1.auto.save_envelope_v1') || 'null'); wp = j && j.payload && j.payload.waypoints; } catch (e) {}
      return { go: !!go, journeyOpen: st.journeyOpen, questOpen: st.questOpen, nav: st.lastNav, waypointUnlocked: st.waypointUnlocked, previews: st.previews, savedWaypoints: wp };
    }""")
    add('act1-gate 8/10 관광 → preview 모드 · ardenOuter 해금 0 · 저장 0',
        s_prev['go'] is True and s_prev['journeyOpen'] is False and s_prev['questOpen'] is False and (s_prev['nav'] or {}).get('mode') == 'preview'
        and (s_prev['nav'] or {}).get('preview') is True and 'preview=1' in (s_prev['nav'] or {}).get('href', '') and (s_prev['nav'] or {}).get('url', '').endswith('act2_arden.html')
        and s_prev['waypointUnlocked'] is False and (s_prev['savedWaypoints'] or {}).get('ardenOuter') is not True,
        json.dumps(s_prev, ensure_ascii=False)[:420])
    try:
        pg.wait_for_url('**/act2_arden.html?preview=1*', timeout=30000); arrived_prev = True
    except Exception as e:
        arrived_prev = False; print('preview nav wait', str(e)[:120], flush=True)
    prev_url = pg.url
    add('act1-gate 8/10 [아덴 외성 구경하기] → act2_arden.html?preview=1 착지', arrived_prev and 'preview=1' in prev_url, prev_url.split('/')[-1])
    if arrived_prev:
        try: pg.close()
        except Exception: pass
        pg = reopen_page(ctx, errs, prev_url)
        try:
            pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=120000, polling=300)
        except Exception as e:
            print('preview act2 ready wait', str(e)[:120], flush=True)
        prev_info = pg.evaluate("() => { const i = window.__ARDEN_INFO__(); return { preview: i.preview, hud: i.hud, identity: i.identity, handoff: localStorage.getItem('darksalt_act2_handoff_v1'), url: location.search }; }")
        add('act1-gate preview 착지 화면 — 미리보기 칩 표시 · 인계 기록 없음 · 실제 저장본 유지',
            prev_info['preview'] is True and prev_info['hud']['modeChip'] is True and prev_info['handoff'] is None and 'preview=1' in prev_info['url']
            and prev_info['hud']['lv'] == 'Lv.' + str(prev_info['identity']['level']) and prev_info['identity']['source'] == 'act1_save',
            json.dumps(prev_info, ensure_ascii=False)[:420])
        try: pg.close()
        except Exception: pass
        pg = reopen_page(ctx, errs)

    # ── ③ 10/10 + 저장 성공 → journey URL · save envelope readback · reload 복원 ──
    act1_boot(pg, base)
    print('[act1 boot #2 ok]', flush=True)
    s_j = pg.evaluate("""() => {
      const A = window.A1;
      for (let i = 0; i < 10; i++) { A.S.quest[i].done = true; A.S.quest[i].count = 1; }
      A.S.quest[9].done = true; A.S.act1Done = true;
      const compBefore = localStorage.getItem('darksalt_act1.companions_v1');
      const go = A.ardenGateGo();
      const st = A.ardenGateState();
      let p = null; try { p = JSON.parse(localStorage.getItem('darksalt_act1.auto.save_envelope_v1') || 'null'); p = p && p.payload; } catch (e) {}
      const env = p ? { heroName: p.heroName, classId: p.classId, level: p.level, heirloom: p.heirloom, letter: p.letter, chiefLetter: p.chiefLetter,
        quest9: p.quest && p.quest[9], questDone: Array.isArray(p.quest) ? p.quest.filter(q => q && q.done).length : 0,
        waypoints: p.waypoints, location: p.location, dogKitchen: p.dogKitchen !== undefined, backpack: Array.isArray(p.backpack) } : null;
      const compAfter = localStorage.getItem('darksalt_act1.companions_v1');
      return { go: !!go, nav: st.lastNav, waypointUnlocked: st.waypointUnlocked, journeys: st.journeys, env: env, companionsPreserved: compBefore === compAfter };
    }""")
    env = s_j['env'] or {}
    add('act1-gate 10/10 + 저장 성공 → journey 모드 · ardenOuter 해금 · navigations',
        s_j['go'] is True and (s_j['nav'] or {}).get('mode') == 'journey' and (s_j['nav'] or {}).get('journey') is True and 'journey=1' in (s_j['nav'] or {}).get('href', '')
        and s_j['waypointUnlocked'] is True and (s_j['nav'] or {}).get('url', '').endswith('act2_arden.html'),
        json.dumps({'go': s_j['go'], 'nav': s_j['nav'], 'waypointUnlocked': s_j['waypointUnlocked']}, ensure_ascii=False)[:380])
    add('act1-gate 저장본 readback — 동일 캐릭터·동료/강아지·유품·퀘스트(10/10)·거점 해금·귀환 앵커',
        env.get('heroName') == '아셀' and env.get('classId') == 'warrior' and env.get('level') is not None and bool(env.get('heirloom'))
        and env.get('letter') is True and env.get('chiefLetter') is True and bool(env.get('quest9') and env['quest9'].get('done') is True)
        and env.get('questDone') == 10 and (env.get('waypoints') or {}).get('ardenOuter') is True
        and bool(env.get('location')) and env.get('dogKitchen') is True and s_j.get('companionsPreserved') is True,
        json.dumps({'questDone': env.get('questDone'), 'comp': s_j.get('companionsPreserved'), 'wp': env.get('waypoints'), 'loc': env.get('location')}, ensure_ascii=False)[:480])
    try:
        pg.wait_for_url('**/act2_arden.html?journey=1*', timeout=30000); arrived_j = True
    except Exception as e:
        arrived_j = False; print('journey nav wait', str(e)[:120], flush=True)
    j_url = pg.url
    add('act1-gate 10/10 [아덴 외성으로 들어가기] → act2_arden.html?journey=1 착지', arrived_j and 'journey=1' in j_url, j_url.split('/')[-1])
    if arrived_j:
        try: pg.close()
        except Exception: pass
        pg = reopen_page(ctx, errs, j_url)
        try: pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=120000, polling=300)
        except Exception as e: print('journey act2 ready wait', str(e)[:120], flush=True)
        ji = pg.evaluate("() => { const i = window.__ARDEN_INFO__(); return { preview: i.preview, hud: i.hud, identity: i.identity, url: location.search }; }")
        add('act1-gate journey 착지 화면 — 미리보기 아님 · 실제 캐릭터 HUD(아셀 · 실제 Lv)',
            ji['preview'] is False and ji['hud']['modeChip'] is False and ji['identity']['source'] == 'act1_save' and ji['identity']['heroName'] == '아셀'
            and ji['hud']['name'] == '아셀' and ji['hud']['lv'] == 'Lv.' + str(ji['identity']['level']),
            json.dumps(ji, ensure_ascii=False)[:380])
        try: pg.close()
        except Exception: pass
        pg = reopen_page(ctx, errs)

    # reload 검증 — 1막 재접속 시 저장본 복원 (거점 해금·퀘스트 10/10 유지)
    act1_boot(pg, base)
    print('[act1 boot #3 ok]', flush=True)
    rl = pg.evaluate("""() => { const A = window.A1; const sv = A.saveState(); const w = A.waypointState(); let p = null; try { p = JSON.parse(localStorage.getItem('darksalt_act1.auto.save_envelope_v1') || 'null'); p = p && p.payload; } catch (e) {}
      return { restored: sv.restored, restoredZone: sv.restoredZone, wp: w.list, q9: !!A.S.quest[9].done, letter: A.debugState().letter.received,
        heroName: p ? p.heroName : null, level: A.S.level, headerName: (document.getElementById('a1HeroName') || {}).textContent || null }; }""")
    wl = rl.get('wp') or []
    aouter = next((x for x in wl if x.get('id') == 'arden_outer'), {})
    add('act1-gate reload 복원 — ardenOuter 해금·퀘스트 10/10·편지·캐릭터 유지',
        rl['restored'] is True and rl['q9'] is True and rl['letter'] is True and aouter.get('discovered') is True and rl['heroName'] == '아셀',
        json.dumps(rl, ensure_ascii=False)[:420])
    add('act1 콘솔·페이지 오류 0', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False)[:300])
    ctx.close()

# ════════════════════════════════════════════════════════════════════════════
#  ARDEN — 왕좌/대성당 문 전환 경쟁 차단 · 스토리 잠금 · 인계 상태
# ════════════════════════════════════════════════════════════════════════════
def part_arden(pw, br, base):
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    ctx.add_init_script("""(() => {
      try {
        if (!localStorage.getItem('darksalt_act1.auto.save_envelope_v1')) {
          const payload = { heroName: '아셀', level: 33, classId: 'warrior', gender: 'm', heirloom: { stage: 2 }, letter: true, chiefLetter: true };
          payload.quest = [];
          for (let i = 0; i < 10; i++) payload.quest.push({ count: 1, done: true });
          payload.waypoints = { village: true, watchtower: true, ardenOuter: true };
          payload.location = { zoneId: 'gate_hill_road', x: 160.8, z: 1.2, yaw: 1.57 };
          const env = { format: 'save_envelope_v1', version: 1, slot: 'auto', checksum: 'qa', payload: payload };
          localStorage.setItem('darksalt_act1.auto.save_envelope_v1', JSON.stringify(env));
        }
      } catch (e) {}
    })()""")
    pg.goto(base + '/medieval-guild/act2_arden.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=180000, polling=300)
    pg.evaluate("() => { try { localStorage.removeItem('darksalt_act2_handoff_v1'); localStorage.removeItem('darksalt_act2_story_v1'); } catch(e) {} window.__ARDEN_STORY__.reset(); }")
    pg.reload(wait_until='domcontentloaded'); pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=180000, polling=300)
    boot = pg.evaluate("() => { const i = window.__ARDEN_INFO__(); return { preview: i.preview, hud: i.hud, identity: i.identity, story: i.story, throneAccess: i.throneAccess }; }")
    add('arden 부팅 — 실제 인계 캐릭터 HUD(아셀 · Lv.33) · story 초기 잠금',
        boot['identity']['source'] == 'act1_save' and boot['identity']['heroName'] == '아셀' and boot['hud']['lv'] == 'Lv.33' and boot['hud']['name'] == '아셀'
        and boot['hud']['modeChip'] is False and boot['throneAccess'] is False,
        json.dumps(boot, ensure_ascii=False)[:380])

    # ① keepDoor(알현실) — 명령서·서임 영수증 전 잠금
    lock = pg.evaluate("""() => {
      const A = window.__ARDEN__; const S = window.__ARDEN_STORY__;
      window.__ARDEN_TELEPORT__(0, -28.4); window.__ARDEN_SIM__(2, 1/30);
      const poi = window.__ARDEN_INFO__().activePoi;
      window.__ARDEN_INTERACT__(); window.__ARDEN_INTERACT__();
      return { poi: poi, portal: window.__ARDEN_PORTAL_STATE__(), dlg: document.getElementById('dlgText').textContent };
    }""")
    pg.wait_for_timeout(1200)
    lock2 = pg.evaluate("() => ({ url: location.pathname.split('/').pop(), portal: window.__ARDEN_PORTAL_STATE__(), dlg: document.getElementById('dlgText').textContent, dlgOpen: window.__ARDEN_INFO__().dialogOpen })")
    add('arden keepDoor — 공주 명령서·서임 영수증 전 잠금(HEAD 아님 · 이동 0 · 안내)',
        lock['poi'] == 'keepDoor' and 'act2_throne_room' not in lock2['url'] and lock2['portal']['used'] == 0 and lock2['portal']['locked'] == 'act2_throne_room.html'
        and lock2['portal']['blockedCount'] >= 1 and lock2['portal']['attempts'] == 1 and lock2['dlgOpen'] is True and ('명령서' in lock2['dlg'] or '서임' in lock2['dlg']),
        json.dumps({'poi': lock['poi'], 'state': lock2['portal'], 'dlg': lock2['dlg'][:80]}, ensure_ascii=False)[:460])
    pg.evaluate("() => { window.__ARDEN_TELEPORT__(0, 20); window.__ARDEN_SIM__(1, 1/30); }")
    pg.wait_for_timeout(120)
    leave = pg.evaluate("() => window.__ARDEN_PORTAL_STATE__()")
    add('arden 잠금 대화 중 문 이탈 → 시도 취소·busy 해제',
        leave['cancelled'] >= 1 and leave['busy'] is False and (leave['lastCancel'] or {}).get('reason') in ('left_poi', 'out_of_range'),
        json.dumps({'cancelled': leave['cancelled'], 'lastCancel': leave['lastCancel'], 'busy': leave['busy']}, ensure_ascii=False)[:300])

    # ② HEAD 대기 중 문 이탈 → 200 이 늦게 와도 700ms 타이머 강제 이동 0
    pending_heads = []
    def head_cathedral(route):
        pending_heads.append(route)   # 응답을 붙잡아 둔다(HEAD 대기 상태 재현)
    pg.route('**/act2_cathedral.html', head_cathedral)
    pg.evaluate("""() => { window.__ARDEN_TELEPORT__(-8.05, 6.0); window.__ARDEN_SIM__(2, 1/30); }""")
    poi_c = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    pg.evaluate("() => { window.__ARDEN_INTERACT__(); window.__ARDEN_INTERACT__(); }")
    pg.wait_for_timeout(250)
    mid = pg.evaluate("() => window.__ARDEN_PORTAL_STATE__()")
    pg.evaluate("() => { window.__ARDEN_TELEPORT__(0, 20); window.__ARDEN_SIM__(2, 1/30); }")   # HEAD 대기 중 문 이탈
    pg.wait_for_timeout(120)
    after_leave = pg.evaluate("() => window.__ARDEN_PORTAL_STATE__()")
    for r in pending_heads:
        try: r.fulfill(status=200, content_type='text/html', body='<!doctype html><html></html>')
        except Exception: pass
    pg.wait_for_timeout(1200)   # 200 + 700ms commit 타이머가 지나도
    late = pg.evaluate("() => ({ url: location.pathname.split('/').pop(), search: location.search, portal: window.__ARDEN_PORTAL_STATE__() })")
    add('arden HEAD 대기 중 문 이탈 → 늦은 200·700ms 타이머에도 이동 0 (취소 token)',
        poi_c == 'cathedralDoor' and mid['phase'] == 'head' and late['url'] == 'act2_arden.html' and 'act2_cathedral' not in late['search'] and late['portal']['committed'] == 0
        and late['portal']['used'] == 0 and late['portal']['cancelled'] >= 1,
        json.dumps({'poi': poi_c, 'mid': {'phase': mid['phase'], 'attempts': mid['attempts']}, 'afterLeave': after_leave['lastCancel'], 'late': {'url': late['url'], 'portal': late['portal']}}, ensure_ascii=False)[:460])
    try: pg.unroute('**/act2_cathedral.html', head_cathedral)
    except Exception: pass

    # ③ commit(700ms) 시점 권한 재검증 — 영수증 부여 후 대기 중 회수 → commit 차단
    pg.evaluate("""() => {
      window.__ARDEN_STORY__.reset(); window.__ARDEN_STORY__.grant('princessOrder'); window.__ARDEN_STORY__.grant('sealReceipt');
      window.__ARDEN_TELEPORT__(0, -28.4); window.__ARDEN_SIM__(2, 1/30);
    }""")
    acc = pg.evaluate("() => ({ access: window.__ARDEN_STORY__.hasThroneAccess(), poi: window.__ARDEN_INFO__().activePoi })")
    pg.evaluate("() => { window.__ARDEN_INTERACT__(); window.__ARDEN_INTERACT__(); }")
    pg.wait_for_timeout(220)   # HEAD 200 → 700ms commit 대기 진입
    mid2 = pg.evaluate("() => window.__ARDEN_PORTAL_STATE__()")
    pg.evaluate("() => window.__ARDEN_STORY__.reset()")   # commit 직전 권한 회수
    pg.wait_for_timeout(900)
    revoke = pg.evaluate("() => ({ url: location.pathname.split('/').pop(), portal: window.__ARDEN_PORTAL_STATE__(), dlg: document.getElementById('dlgText').textContent })")
    add('arden commit(700ms) 시점 권한 재검증 — 대기 중 영수증 회수 → 이동 0 · story_locked',
        acc['access'] is True and acc['poi'] == 'keepDoor' and 'act2_throne_room' not in revoke['url'] and revoke['portal']['used'] == 0
        and revoke['portal']['committed'] == 0 and (revoke['portal']['lastBlocked'] or {}).get('code') == 'story_locked' and (revoke['portal']['lastBlocked'] or {}).get('phase') == 'commit',
        json.dumps({'acc': acc, 'mid': {'phase': mid2['phase'], 'attempts': mid2['attempts']}, 'portal': revoke['portal'], 'dlg': revoke['dlg'][:60]}, ensure_ascii=False)[:460])
    pg.evaluate("() => { window.__ARDEN_TELEPORT__(0, 20); window.__ARDEN_SIM__(1, 1/30); }")
    pg.wait_for_timeout(120); pg.wait_for_timeout(100)

    # ④ 인계 저장 실패 시 commit 차단
    pg.evaluate("() => { window.__ARDEN_TELEPORT__(-8.05, 6.0); window.__ARDEN_SIM__(2, 1/30); }")
    pg.evaluate("""() => {
      window.__qaOrigSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (String(k) === 'darksalt_act2_handoff_v1') throw new Error('qa_quota'); return window.__qaOrigSet.call(this, k, v); };
      window.__ARDEN_INTERACT__(); window.__ARDEN_INTERACT__();
    }""")
    pg.wait_for_timeout(1000)
    savefail = pg.evaluate("""() => { const s = window.__ARDEN_PORTAL_STATE__(); const d = document.getElementById('dlgText').textContent; Storage.prototype.setItem = window.__qaOrigSet; return { url: location.pathname.split('/').pop(), portal: s, dlg: d, dlgOpen: window.__ARDEN_INFO__().dialogOpen }; }""")
    add('arden 인계 저장 실패(quota) → commit 차단 · 이동 0 · 안내',
        'act2_cathedral' not in savefail['url'] and savefail['portal']['committed'] == 0 and savefail['portal']['saveFails'] >= 1
        and (savefail['portal']['lastBlocked'] or {}).get('code') == 'handoff_save_failed' and '인계' in savefail['dlg'],
        json.dumps({'portal': savefail['portal'], 'dlg': savefail['dlg'][:70], 'dlgOpen': savefail['dlgOpen']}, ensure_ascii=False)[:460])
    pg.evaluate("() => { window.__ARDEN_TELEPORT__(0, 20); window.__ARDEN_SIM__(1, 1/30); }")
    pg.wait_for_timeout(150)

    # ⑤ 정상 대성당 진입 → 인계 저장 · 실내 HUD · 귀환 앵커
    pg.evaluate("() => { window.__ARDEN_TELEPORT__(-8.05, 6.0); window.__ARDEN_SIM__(2, 1/30); }")
    pg.evaluate("() => { window.__ARDEN_INTERACT__(); window.__ARDEN_INTERACT__(); }")
    try:
        pg.wait_for_url('**/act2_cathedral.html?from=cathedralDoor*', timeout=20000); moved = True
    except Exception as e:
        moved = False; print('cathedral nav wait', str(e)[:120], flush=True)
    add('arden 대성당 정문 정상 진입 → act2_cathedral.html?from=cathedralDoor', moved, pg.url.split('/')[-1][:80])
    if moved:
        pg.wait_for_function("() => window.__CATHEDRAL__ && window.__CATHEDRAL__.ready === true", timeout=120000, polling=300)
        ci = pg.evaluate("() => { const i = window.__CATHEDRAL_INFO__(); return { ui: { exitHref: i.ui.exitHref, lv: i.ui.lv, heroName: i.ui.heroName }, handoff: JSON.parse(localStorage.getItem('darksalt_act2_handoff_v1') || 'null') }; }")
        hf = ci['handoff'] or {}
        add('대성당 인계 — HUD 실제 캐릭터(Lv.33 · 아셀) · 귀환 ?return=cathedralDoor · 인계 상태 저장',
            ci['ui']['lv'] == 'Lv.33' and ci['ui']['heroName'] == '아셀' and 'act2_arden.html?return=cathedralDoor' in ci['ui']['exitHref']
            and hf.get('from') == 'cathedralDoor' and hf.get('preview') is False and abs((hf.get('outer') or {}).get('x', 99) - (-8.05)) < 0.05
            and abs((hf.get('outer') or {}).get('z', 99) - 6.0) < 0.05 and (hf.get('identity') or {}).get('heroName') == '아셀' and (hf.get('identity') or {}).get('level') == 33,
            json.dumps(ci, ensure_ascii=False)[:480])
        # 귀환 — raw URL 아님(?return=) → 외성 위치 복원
        pg.click('#btnExit')
        try:
            pg.wait_for_url('**/act2_arden.html?return=cathedralDoor*', timeout=20000); back = True
        except Exception as e:
            back = False; print('return nav wait', str(e)[:120], flush=True)
        if back:
            pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=120000, polling=300)
            ri = pg.evaluate("() => { const i = window.__ARDEN_INFO__(); return { player: i.player, preview: i.preview, url: location.search, p: window.__ARDEN__ }; }")
            add('대성당 나가기 → act2_arden.html?return=cathedralDoor · 외성 위치 복원 · 미리보기 아님',
                back and 'return=cathedralDoor' in ri['url'] and ri['preview'] is False and abs(ri['player']['x'] - (-8.05)) < 0.2 and abs(ri['player']['z'] - 6.0) < 0.2,
                json.dumps(ri, ensure_ascii=False)[:360])

    # ⑥ preview 모드 + 영수증 보유 → keepDoor 는 preview_locked (외성 탐방은 허용)
    pg.evaluate("() => { window.__ARDEN_STORY__.grant('princessOrder'); window.__ARDEN_STORY__.grant('sealReceipt'); }")
    pg.goto(base + '/medieval-guild/act2_arden.html?manual=1&clean=1&preview=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=120000, polling=300)
    pv = pg.evaluate("""() => {
      window.__ARDEN_TELEPORT__(0, -28.4); window.__ARDEN_SIM__(2, 1/30);
      window.__ARDEN_INTERACT__(); window.__ARDEN_INTERACT__();
      return { preview: window.__ARDEN_INFO__().preview, hud: window.__ARDEN_INFO__().hud, portal: window.__ARDEN_PORTAL_STATE__(), dlg: document.getElementById('dlgText').textContent };
    }""")
    add('arden preview(미리보기) — 칩 표시 · 영수증 있어도 알현실은 preview_locked · 대성당 일반 방문 구분 유지',
        pv['preview'] is True and pv['hud']['modeChip'] is True and pv['portal']['locked'] == 'act2_throne_room.html' and pv['portal']['used'] == 0
        and (pv['portal']['lastBlocked'] or {}).get('code') == 'preview_locked',
        json.dumps({'preview': pv['preview'], 'hud': pv['hud'], 'portal': pv['portal']}, ensure_ascii=False)[:420])
    add('arden 콘솔·페이지 오류 0', len([e for e in errs if 'act2_cathedral.html' not in e]) == 0, json.dumps(errs[:5], ensure_ascii=False)[:300])
    ctx.close()

# ════════════════════════════════════════════════════════════════════════════
#  CATHEDRAL / THRONE — NaN guard · invalid blocked · GLB fallback/degraded/retry · dispose 세대
# ════════════════════════════════════════════════════════════════════════════
def _nan_probe(pg, step_fn, scene_ref, world_ref):
    return pg.evaluate("""([stepFn, sceneRef, worldRef]) => {
      const step = window[stepFn], S = window[sceneRef], W = window[worldRef];
      for (let i = 0; i < 6; i++) step(1, 1/60, false);
      const scan = () => { const out = []; S.traverse(o => { if (o.isPoints && o.material) out.push({ name: o.name || o.material.name || 'pts', opacity: o.material.opacity, finite: Number.isFinite(o.material.opacity) }); }); return out; };
      const before = scan();
      W.update(NaN); W.update(Infinity); W.update(-Infinity); W.update(-1);
      for (let i = 0; i < 4; i++) step(1, 1/60, false);
      const after = scan();
      return { before, after, time: W.time, beforeBad: before.filter(p => !p.finite || p.opacity <= 0), afterBad: after.filter(p => !p.finite || p.opacity <= 0), timeFinite: Number.isFinite(W.time) };
    }""", [step_fn, scene_ref, world_ref])

def part_cathedral(pw, br, base):
    # C1 정상 — NaN 0 · invalid blocked 6/6
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    pg.goto(base + '/medieval-guild/act2_cathedral.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__CATHEDRAL__ && window.__CATHEDRAL__.ready === true", timeout=180000, polling=300)
    st = pg.evaluate("() => { const i = window.__CATHEDRAL_INFO__(); return { status: i.stats.assetStatus, degraded: i.stats.degraded, readyState: i.stats.readyState, glbLoaded: i.stats.glbLoaded, glbFailed: i.stats.glbFailed, ground: i.stats.ground.filter(g => ['altar', 'lantern', 'brazier-L', 'brazier-R', 'priest'].includes(g.id)) }; }")
    add('대성당 정상 로드 — assetStatus ok/full · 자산 4종 GLB',
        st['status']['ok'] is True and st['status']['degraded'] is False and st['readyState'] == 'full' and sorted(st['glbLoaded']) == ['altar', 'brazier', 'lantern', 'priest'] and st['status']['perAsset']['altar']['status'] == 'glb',
        json.dumps(st['status'], ensure_ascii=False)[:380])
    g = {x['id']: x for x in st['ground']}
    add('대성당 정상 높이 — 제단 1.22m(상면 2.22) · 등불 0.84m(2.22 위)',
        abs(g['altar']['height'] - 1.22) < 0.03 and abs(g['altar']['maxY'] - 2.22) < 0.03 and abs(g['lantern']['height'] - 0.84) < 0.03 and abs(g['lantern']['surfaceY'] - 2.22) < 0.03 and abs(g['lantern']['delta']) <= 0.03,
        json.dumps({k: {kk: g[k][kk] for kk in ('minY', 'surfaceY', 'delta', 'maxY', 'height')} for k in ('altar', 'lantern')}, ensure_ascii=False)[:320])
    nan = _nan_probe(pg, '__CATHEDRAL_STEP__', '__CATHEDRAL_SCENE__', '__CATHEDRAL_WORLD__')
    add('대성당 PointsMaterial opacity NaN 0 — 정상 1/60 프레임 + update(NaN/Infinity/-1) 후에도 유한',
        len(nan['before']) >= 2 and len(nan['beforeBad']) == 0 and len(nan['after']) >= 2 and len(nan['afterBad']) == 0 and nan['timeFinite'] is True,
        json.dumps({'n': len(nan['before']), 'beforeBad': nan['beforeBad'][:3], 'after': nan['after'][:4], 'afterBad': nan['afterBad'][:3], 'time': nan['time']}, ensure_ascii=False)[:380])
    blk = pg.evaluate("""() => { const W = window.__CATHEDRAL_WORLD__; const cases = [[NaN, 0], [0, NaN], [NaN, NaN], [Infinity, 0], [0, -Infinity], [undefined, undefined]];
      const res = cases.map(([x, z]) => !!W.blocked(x, z)); return { res, pass: res.filter(Boolean).length, total: cases.length, validWall: !!W.blocked(50, 0), validCenter: !!W.blocked(0, 0) }; }""")
    add('대성당 invalid blocked 6/6 차단 + 정상 좌표 판정 유지',
        blk['pass'] == 6 and blk['total'] == 6 and blk['validWall'] is True and blk['validCenter'] is False,
        json.dumps(blk, ensure_ascii=False)[:260])
    add('대성당 정상 콘솔·페이지 오류 0', len(errs) == 0, json.dumps(errs[:4], ensure_ascii=False)[:240])
    ctx.close()

    # C2 altar 실패 + lantern 성공 → 대체 제단 1.22m(상면 2.22) 위 등불 안착 · retry → full
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    def route_altar(route):
        try: route.abort()
        except Exception: pass
    pg.route('**/b16-prop-stone-altar-sf3d.glb', route_altar)
    pg.goto(base + '/medieval-guild/act2_cathedral.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__CATHEDRAL__ && window.__CATHEDRAL__.ready === true", timeout=180000, polling=300)
    a = pg.evaluate("""() => { const i = window.__CATHEDRAL_INFO__(); const h = window.__CATHEDRAL_HEIGHTS__(); const g = i.stats.ground;
      return { status: i.stats.assetStatus, degraded: i.stats.degraded, readyState: i.stats.readyState, ground: g.filter(x => ['altar', 'lantern', 'altar-candles'].includes(x.id)), altarCount: g.filter(x => x.id === 'altar').length, heights: h.filter(x => ['altar', 'lantern'].includes(x.id)) }; }""")
    g2 = {}
    for x in a['ground']: g2.setdefault(x['id'], []).append(x)
    alt = (g2.get('altar') or [{}])[0]; lan = (g2.get('lantern') or [{}])[0]
    ht = {x['id']: x.get('height') for x in a['heights']}
    add('대성당 altar 실패 → degraded(정상 통과 아님) · lantern 는 GLB 유지',
        a['status']['ok'] is False and a['degraded'] is True and a['readyState'] == 'degraded' and a['status']['perAsset']['altar']['status'] == 'fallback'
        and a['status']['perAsset']['lantern']['status'] == 'glb' and 'altar' in (a['status']['failed'] or {}) and 'altar' in a['status']['fallback'],
        json.dumps({'ok': a['status']['ok'], 'degraded': a['degraded'], 'state': a['readyState'], 'perAsset': a['status']['perAsset'], 'failed': list((a['status']['failed'] or {}).keys())}, ensure_ascii=False)[:420])
    add('대성당 altar 실패 + lantern 성공 — 대체 제단 1.22m(상면 2.22) 위 등불 0.84m 안착(1.0m 불일치 0)',
        abs(alt.get('height', 0) - 1.22) < 0.05 and abs(alt.get('maxY', 0) - 2.22) < 0.05 and abs(alt.get('delta', 9)) <= 0.03
        and abs(lan.get('height', 0) - 0.84) < 0.05 and abs(lan.get('surfaceY', 0) - 2.22) < 0.05 and abs(lan.get('minY', 0) - alt.get('maxY', 0)) < 0.05 and abs(lan.get('delta', 9)) <= 0.03
        and abs((ht.get('altar') or 0) - 1.22) < 0.05 and abs((ht.get('lantern') or 0) - 0.84) < 0.05 and a['altarCount'] == 1,
        json.dumps({'altar': alt, 'lantern': lan, 'heights': ht}, ensure_ascii=False)[:420])
    pg.unroute('**/b16-prop-stone-altar-sf3d.glb', route_altar)
    ret = pg.evaluate("async () => { const r = await window.__CATHEDRAL_RETRY_ASSETS__(); const i = window.__CATHEDRAL_INFO__(); const g = i.stats.ground.filter(x => ['altar', 'lantern'].includes(x.id)); return { r: { ok: r.ok, degraded: r.degraded, state: r.state, loaded: r.loaded, failed: r.failed, fallback: r.fallback, retries: r.retries }, degraded: i.stats.degraded, ground: g, altarCount: g.filter(x => x.id === 'altar').length, heights: window.__CATHEDRAL_HEIGHTS__().filter(x => ['altar', 'lantern'].includes(x.id)) }; }")
    rg = {x['id']: x for x in ret['ground']}
    rht = {x['id']: x.get('height') for x in ret['heights']}
    add('대성당 retryAssets() — 실패 자산 재시도 → full 복구 · 대체 제거 · 중복 0',
        ret['r']['ok'] is True and ret['r']['degraded'] is False and ret['r']['state'] == 'full' and 'altar' in ret['r']['loaded'] and not ret['r']['failed'] and not ret['r']['fallback']
        and ret['r']['retries'] == 1 and ret['degraded'] is False and ret['altarCount'] == 1 and abs(rg['altar']['height'] - 1.22) < 0.03 and abs(rg['lantern']['delta']) <= 0.03
        and abs(rht['altar'] - 1.22) < 0.03 and abs(rht['lantern'] - 0.84) < 0.03,
        json.dumps(ret, ensure_ascii=False)[:460])
    add('대성당 실패 주입 — 페이지 오류 0', len([e for e in errs if e.startswith('pageerror:')]) == 0, json.dumps(errs[:4], ensure_ascii=False)[:260])
    ctx.close()

    # C3 GLB 전부 실패 → degraded + fallback · retry → full
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    def route_all(route):
        try: route.abort()
        except Exception: pass
    pg.route('**/*.glb', route_all)
    pg.goto(base + '/medieval-guild/act2_cathedral.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__CATHEDRAL__ && window.__CATHEDRAL__.ready === true", timeout=180000, polling=300)
    f = pg.evaluate("""() => { const i = window.__CATHEDRAL_INFO__(); const g = i.stats.ground; return { status: i.stats.assetStatus, degraded: i.stats.degraded, readyState: i.stats.readyState, fallbackCount: i.stats.fallbackCount,
      ground: g.filter(x => ['altar', 'lantern', 'brazier-L', 'brazier-R', 'priest', 'candelabra-L', 'lectern'].includes(x.id)), bad: g.filter(x => Math.abs(x.delta) > 0.03), heights: window.__CATHEDRAL_HEIGHTS__().filter(x => ['altar', 'lantern', 'brazier-L', 'brazier-R'].includes(x.id)) }; }""")
    hts = {x['id']: x.get('height') for x in f['heights']}
    add('대성당 GLB 전부 실패 — ready 정상 통과 아님(ok=false · degraded · 필수 대체 · 선택 missing)',
        f['status']['ok'] is False and f['degraded'] is True and f['readyState'] == 'degraded' and f['status']['loaded'] == [] and len(f['status']['failed']) == 4
        and set(f['status']['fallback']) == {'altar', 'lantern', 'brazier'} and f['status']['missing'] == ['priest'] and f['fallbackCount'] >= 3,
        json.dumps({'status': f['status'], 'fallbackCount': f['fallbackCount']}, ensure_ascii=False)[:460])
    ids = {x['id'] for x in f['ground']}
    add('대성당 전부 실패 — 대체 제단/등불/화로 2기 바닥 밀착 · 높이 1.22/0.84/2.05 유지',
        {'altar', 'lantern', 'brazier-L', 'brazier-R', 'candelabra-L', 'lectern'}.issubset(ids) and len(f['bad']) == 0
        and abs((hts.get('altar') or 0) - 1.22) < 0.05 and abs((hts.get('lantern') or 0) - 0.84) < 0.05 and abs((hts.get('brazier-L') or 0) - 2.05) < 0.05,
        json.dumps({'ids': sorted(ids), 'bad': f['bad'][:3], 'heights': hts}, ensure_ascii=False)[:380])
    pg.unroute('**/*.glb', route_all)
    ret2 = pg.evaluate("async () => { const r = await window.__CATHEDRAL_RETRY_ASSETS__(); const i = window.__CATHEDRAL_INFO__(); const g = i.stats.ground; return { ok: r.ok, degraded: r.degraded, state: r.state, loaded: r.loaded, fallback: r.fallback, missing: r.missing, glbs: i.stats.glbs, altarCount: g.filter(x => x.id === 'altar').length, lanternCount: g.filter(x => x.id === 'lantern').length, bad: g.filter(x => Math.abs(x.delta) > 0.03).length }; }")
    add('대성당 전부 실패 → retryAssets() → full 복구 · 대체 제거 · 중복 0',
        ret2['ok'] is True and ret2['degraded'] is False and ret2['state'] == 'full' and sorted(ret2['loaded']) == ['altar', 'brazier', 'lantern', 'priest']
        and not ret2['fallback'] and not ret2['missing'] and ret2['glbs'] == 5 and ret2['altarCount'] == 1 and ret2['lanternCount'] == 1 and ret2['bad'] == 0,
        json.dumps(ret2, ensure_ascii=False)[:420])
    add('대성당 전부 실패 주입 — 페이지 오류 0', len([e for e in errs if e.startswith('pageerror:')]) == 0, json.dumps(errs[:4], ensure_ascii=False)[:260])
    ctx.close()

    # C4 dispose 중 늦은 GLB 재부착 0
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    cdp = ctx.new_cdp_session(pg)
    cdp.send('Network.enable')
    cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 1500, 'downloadThroughput': 40 * 1024 * 1024, 'uploadThroughput': 40 * 1024 * 1024})
    pg.goto(base + '/medieval-guild/act2_cathedral.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    early = pg.evaluate("() => { const W = window.__CATHEDRAL_WORLD__; const d = window.__CATHEDRAL_DISPOSE__(); return { hasWorld: !!W, loaded: W ? W.getStats().glbLoaded : null, disposed: d }; }")
    pg.wait_for_timeout(5000)
    late = pg.evaluate("() => { const W = window.__CATHEDRAL_WORLD__; const pg = W.group.getObjectByName('CathedralPropsGLB'); const st = W.getStats(); const as = W.assetStatus(); return { loaded: st.glbLoaded || [], failed: Object.keys(st.glbFailed || {}), propsChildren: pg ? pg.children.length : -1, disposed: as.disposed, fallback: st.glbFallback || [], state: as.state }; }")
    add('대성당 dispose 중 늦게 도착한 GLB 재부착 0 (async 세대 가드)',
        early['hasWorld'] is True and early['loaded'] == [] and early['disposed'] is True and late['loaded'] == [] and late['propsChildren'] == 0 and late['disposed'] is True,
        json.dumps({'early': early, 'late': late}, ensure_ascii=False)[:380])
    add('대성당 dispose 테스트 — 페이지 오류 0', len([e for e in errs if e.startswith('pageerror:')]) == 0, json.dumps(errs[:4], ensure_ascii=False)[:260])
    ctx.close()

def part_throne(pw, br, base):
    # T1 정상 — NaN 0 · invalid blocked 9/9 · normal full
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    pg.goto(base + '/medieval-guild/act2_throne_room.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__THRONE__ && window.__THRONE__.ready === true", timeout=180000, polling=300)
    st = pg.evaluate("() => { const i = window.__THRONE_INFO__(); return { status: i.stats.assetStatus, degraded: i.stats.degraded, readyState: i.stats.readyState, glbLoaded: i.stats.glbLoaded, glbs: i.stats.glbs }; }")
    add('알현실 정상 로드 — assetStatus ok/full · GLB 3종',
        st['status']['ok'] is True and st['status']['degraded'] is False and st['readyState'] == 'full' and sorted(st['glbLoaded']) == ['brazier', 'crest', 'guard'] and st['glbs'] == 5,
        json.dumps(st, ensure_ascii=False)[:380])
    nan = _nan_probe(pg, '__THRONE_STEP__', '__THRONE_SCENE__', '__THRONE_WORLD__')
    add('알현실 PointsMaterial opacity NaN 0 — 정상 1/60 프레임 + update(NaN/Infinity/-1) 후에도 유한',
        len(nan['before']) >= 2 and len(nan['beforeBad']) == 0 and len(nan['after']) >= 2 and len(nan['afterBad']) == 0 and nan['timeFinite'] is True,
        json.dumps({'n': len(nan['before']), 'beforeBad': nan['beforeBad'][:3], 'after': nan['after'][:4], 'afterBad': nan['afterBad'][:3], 'time': nan['time']}, ensure_ascii=False)[:380])
    blk = pg.evaluate("""() => { const W = window.__THRONE_WORLD__; const cases = [[NaN, 0], [0, NaN], [NaN, NaN], [Infinity, 0], [0, -Infinity], [-Infinity, 0], [0, Infinity], [undefined, undefined], [null, 0]];
      const res = cases.map(([x, z]) => !!W.blocked(x, z)); return { res, pass: res.filter(Boolean).length, total: cases.length, validWall: !!W.blocked(60, 0), validCenter: !!W.blocked(0, 0) }; }""")
    add('알현실 invalid blocked 9/9 차단 + 정상 좌표 판정 유지',
        blk['pass'] == 9 and blk['total'] == 9 and blk['validWall'] is True and blk['validCenter'] is False,
        json.dumps(blk, ensure_ascii=False)[:280])
    add('알현실 정상 콘솔·페이지 오류 0', len(errs) == 0, json.dumps(errs[:4], ensure_ascii=False)[:240])
    ctx.close()

    # T2 전부 실패 → fallback/degraded + retry → full
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    def route_all_t(route):
        try: route.abort()
        except Exception: pass
    pg.route('**/*.glb', route_all_t)
    pg.goto(base + '/medieval-guild/act2_throne_room.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function("() => window.__THRONE__ && window.__THRONE__.ready === true", timeout=180000, polling=300)
    f = pg.evaluate("""() => { const i = window.__THRONE_INFO__(); const g = i.stats.ground; const T = window.__THRONE_THREE__; const W = window.__THRONE_WORLD__;
      const fb = {}; W.group.getObjectByName('ThronePropsGLB').children.forEach(c => { if (c.name && c.name.indexOf('Fallback') >= 0) { const b = new T.Box3().setFromObject(c); fb[c.name] = { minY: +b.min.y.toFixed(3), maxY: +b.max.y.toFixed(3), height: +(b.max.y - b.min.y).toFixed(3) }; } });
      return { status: i.stats.assetStatus, degraded: i.stats.degraded, readyState: i.stats.readyState, fallbackCount: i.stats.fallbackCount, fallbackBoxes: fb,
      ground: g.filter(x => ['brazier-L', 'brazier-R', 'guard-L', 'guard-R', 'crest', 'throne'].includes(x.id)), bad: g.filter(x => Math.abs(x.delta) > 0.03) }; }""")
    gid = {}
    for x in f['ground']: gid[x['id']] = x
    fb = f['fallbackBoxes']
    add('알현실 GLB 전부 실패 — ready 정상 통과 아님(ok=false · degraded · 필수 대체 · 선택 missing)',
        f['status']['ok'] is False and f['degraded'] is True and f['readyState'] == 'degraded' and f['status']['loaded'] == [] and len(f['status']['failed']) == 3
        and set(f['status']['fallback']) == {'brazier', 'guard'} and f['status']['missing'] == ['crest'] and f['fallbackCount'] >= 2,
        json.dumps({'status': f['status'], 'fallbackCount': f['fallbackCount']}, ensure_ascii=False)[:460])
    add('알현실 전부 실패 — 대체 화로 2.32m · 근위 1.82m 바닥 밀착',
        all(k in gid for k in ('brazier-L', 'brazier-R', 'guard-L', 'guard-R', 'throne')) and len(f['bad']) == 0
        and abs(fb.get('ThroneBrazierFallback-L', {}).get('height', 0) - 2.32) < 0.06 and abs(fb.get('ThroneBrazierFallback-R', {}).get('height', 0) -2.32) < 0.06
        and abs(fb.get('ThroneGuardFallback-L', {}).get('height', 0) - 1.82) < 0.06 and abs(fb.get('ThroneGuardFallback-R', {}).get('height', 0) - 1.82) < 0.06
        and abs(fb.get('ThroneGuardFallback-L', {}).get('minY', 0) - 0.72) < 0.03 and abs(fb.get('ThroneBrazierFallback-L', {}).get('minY', 1) - 0) < 0.03,
        json.dumps({'fallbackBoxes': fb, 'bad': f['bad'][:3]}, ensure_ascii=False)[:400])
    pg.unroute('**/*.glb', route_all_t)
    ret = pg.evaluate("async () => { const r = await window.__THRONE_RETRY_ASSETS__(); const i = window.__THRONE_INFO__(); const g = i.stats.ground; return { ok: r.ok, degraded: r.degraded, state: r.state, loaded: r.loaded, fallback: r.fallback, missing: r.missing, glbs: i.stats.glbs, bad: g.filter(x => Math.abs(x.delta) > 0.03).length, brazierCount: g.filter(x => x.id === 'brazier-L').length, guardCount: g.filter(x => x.id === 'guard-L').length }; }")
    add('알현실 전부 실패 → retryAssets() → full 복구 · 대체 제거 · 중복 0',
        ret['ok'] is True and ret['degraded'] is False and ret['state'] == 'full' and sorted(ret['loaded']) == ['brazier', 'crest', 'guard']
        and not ret['fallback'] and not ret['missing'] and ret['glbs'] == 5 and ret['bad'] == 0 and ret['brazierCount'] == 1 and ret['guardCount'] == 1,
        json.dumps(ret, ensure_ascii=False)[:420])
    add('알현실 전부 실패 주입 — 페이지 오류 0', len([e for e in errs if e.startswith('pageerror:')]) == 0, json.dumps(errs[:4], ensure_ascii=False)[:260])
    ctx.close()

    # T3 dispose 중 늦은 GLB 재부착 0
    ctx, pg, errs = new_page(pw, br, base, 1024, 640)
    cdp = ctx.new_cdp_session(pg)
    cdp.send('Network.enable')
    cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 1500, 'downloadThroughput': 40 * 1024 * 1024, 'uploadThroughput': 40 * 1024 * 1024})
    pg.goto(base + '/medieval-guild/act2_throne_room.html?manual=1&clean=1', wait_until='domcontentloaded', timeout=120000)
    early = pg.evaluate("() => { const W = window.__THRONE_WORLD__; const d = window.__THRONE_DISPOSE__(); return { hasWorld: !!W, loaded: W ? W.getStats().glbLoaded : null, disposed: d }; }")
    pg.wait_for_timeout(5000)
    late = pg.evaluate("() => { const W = window.__THRONE_WORLD__; const pgp = W.group.getObjectByName('ThronePropsGLB'); const st = W.getStats(); const as = W.assetStatus(); return { loaded: st.glbLoaded || [], failed: Object.keys(st.glbFailed || {}), propsChildren: pgp ? pgp.children.length : -1, disposed: as.disposed, fallback: st.glbFallback || [], state: as.state }; }")
    add('알현실 dispose 중 늦게 도착한 GLB 재부착 0 (async 세대 가드)',
        early['hasWorld'] is True and early['loaded'] == [] and early['disposed'] is True and late['loaded'] == [] and late['propsChildren'] == 0 and late['disposed'] is True,
        json.dumps({'early': early, 'late': late}, ensure_ascii=False)[:380])
    add('알현실 dispose 테스트 — 페이지 오류 0', len([e for e in errs if e.startswith('pageerror:')]) == 0, json.dumps(errs[:4], ensure_ascii=False)[:260])
    ctx.close()

def main():
    part = os.environ.get('DOTP0_PART', 'all').strip().lower()
    base = start_server()
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        try:
            if part in ('all', 'act1'): part_act1(pw, br, base)
            if part in ('all', 'arden'): part_arden(pw, br, base)
            if part in ('all', 'cathedral'): part_cathedral(pw, br, base)
            if part in ('all', 'throne'): part_throne(pw, br, base)
        finally:
            try: br.close()
            except Exception: pass
    fails = [r for r in RESULTS if not r['ok']]
    try:
        out = os.environ.get('DOTP0_OUT', '/workspace/work/dot_p0_nav_save_render_fallback_probe.json')
        json.dump({'part': part, 'results': RESULTS, 'pass': len(RESULTS) - len(fails), 'fail': len(fails)}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write err', e)
    print('\n=== DOT P0 [%s] %d/%d PASS · fails=%s ===' % (part, len(RESULTS) - len(fails), len(RESULTS), [f['name'] for f in fails]), flush=True)
    raise SystemExit(1 if fails else 0)

if __name__ == '__main__':
    main()
