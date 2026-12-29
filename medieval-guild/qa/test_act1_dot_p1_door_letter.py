#!/usr/bin/env python3
"""DOT 04:30 P1 「진행·문 (#940/#945)」 회귀 검증 — 2026-12-29 (#83).

  python3 qa/test_act1_dot_p1_door_letter.py

DOT 반례 4건을 최신 main 수정본에서 그대로 재현·검증한다 (헤드리스 Chromium · 800×450 경량):
  ① 페이드 시작 후 LETTER_POP.open=true → commit 직전 재검증으로 전환 차단 + 롤백(카운터 원복 · 페이드 해제 · 재무장)
  ② 전환 후 다른 mode 로 바뀌면 arm=false 영구 유지 → 모드/스폰 세대별 재무장으로 해소
  ③ fade.done=true 이지만 active(페이드 아웃 잔여)인 동안 재접수 → 차단
  ④ q0(유품) 미완료에도 grantChiefLetter→questProgress(1) 완료 → 촌장 만남·편지·기술서 모두 유품/q0 선행 + 저장 보장
  + 전환 실패(월드 훅 부재) 시 실패 복귀(롤백·fails) 및 mode 불일치 commit 취소
"""
import functools, http.server, json, os, socketserver, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-dotp1')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=768', '--mute-audio']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
PROBE = os.environ.get('QA_DOTP1_OUT', '/workspace/work/wt-83-full-through/qa_dot_p1_door_letter_probe.json')
SAVE_KEY = 'darksalt_act1.auto.save_envelope_v1'
RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:360], flush=True)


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


def main():
    base = start_server()
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 800, 'height': 450}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); pg.set_default_timeout(120000)
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
        url = base + '/medieval-guild/act1.html?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day&v3dscale=0.25&v3dquality=low&a1preload=0'
        pg.goto(url, wait_until='domcontentloaded', timeout=180000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=200)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
        for _ in range(80):
            st = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake||{}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch(e){} } return { active:!!w.active, done:!!w.done, phase:o.phase }; } catch(e) { return {err:String(e)}; } }")
            if st.get('err') or st.get('done') or st.get('phase') == 'free':
                break
            pg.wait_for_timeout(300)
        pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")   # 문 타이머는 A1.qaDoorTick 으로만 결정적으로 진행
        print('[boot ok]', flush=True)

        # ── ④ q0(유품) 미완료 게이트 — 새 게임 직후(상자 안 열음)
        s1 = pg.evaluate("""() => {
          const A = window.A1;
          const before = { q0: !!A.S.quest[0].done, q1: !!A.S.quest[1].done, heirloom: !!A.S.heirloom, letterReceived: A.debugState().letter.received, skillBook: !!A.S.unlocked.skillBook };
          const show = A.showLetterNow();
          const afterShow = { popup: A.debugState().letter.popupOpen, letterOpen: !!A.letterOpen, received: A.debugState().letter.received, q1: !!A.S.quest[1].done };
          const closeRes = A.closeLetterNow(true);
          const afterClose = { skillOpen: A.skillBookState().open, skillBook: !!A.S.unlocked.skillBook, received: A.debugState().letter.received, q1: !!A.S.quest[1].done };
          /* 촌장집 자동 문으로 입장해도 유품 전에는 만남·편지 0 */
          A.mode = 'outdoor'; A.player.x = 1.86; A.player.z = -10.19;
          const go = A.qaDoorFadeGo('chief-in');
          const st = A.qaDoorTick(0.31);
          const meet = A.chiefMeetState();
          const adv = A.chiefDlgAdvance('qa');
          const show2 = A.showLetterNow();
          const afterChief = { mode: A.mode, meetActive: meet.active, meetRan: meet.ran, letterReceived: A.debugState().letter.received, q1: !!A.S.quest[1].done, popup: A.debugState().letter.popupOpen, adv: !!adv, show2: show2 };
          /* 빠져나오기 */
          A.qaDoorTick(0.40);
          const out = A.qaDoorFadeGo('chief-out');
          A.qaDoorTick(0.31);
          const modeAfterOut = A.mode;
          A.qaDoorTick(0.40);
          return { before, show: !!show, afterShow, closeRes: !!closeRes, afterClose, go: !!go, st: { fade: st.fade, arm: st.arm }, afterChief, out: !!out, modeAfterOut, mode: A.mode };
        }""")
        add('gate-q0-incomplete-no-letter-popup', s1['before']['q0'] is False and s1['before']['heirloom'] is False and s1['show'] is False and s1['afterShow']['popup'] is False and s1['afterShow']['received'] is False and s1['afterShow']['q1'] is False,
            'q0=%s heirloom=%s showLetter=%s popup=%s received=%s q1=%s' % (s1['before']['q0'], s1['before']['heirloom'], s1['show'], s1['afterShow']['popup'], s1['afterShow']['received'], s1['afterShow']['q1']))
        add('gate-q0-incomplete-close-accept-no-skillbook', s1['closeRes'] is False and s1['afterClose']['skillOpen'] is False and s1['afterClose']['skillBook'] is False and s1['afterClose']['received'] is False and s1['afterClose']['q1'] is False,
            'closeLetter=%s skillOpen=%s skillBook=%s received=%s q1=%s' % (s1['closeRes'], s1['afterClose']['skillOpen'], s1['afterClose']['skillBook'], s1['afterClose']['received'], s1['afterClose']['q1']))
        add('gate-q0-incomplete-chief-house-no-meet', s1['go'] is True and s1['afterChief']['mode'] == 'chief' and s1['afterChief']['meetActive'] is False and s1['afterChief']['meetRan'] == 0 and s1['afterChief']['letterReceived'] is False and s1['afterChief']['q1'] is False and s1['afterChief']['popup'] is False and s1['afterChief']['adv'] is False and s1['afterChief']['show2'] is False,
            'door=%s mode=%s meetActive=%s ran=%s letter=%s q1=%s popup=%s adv=%s show2=%s' % (s1['go'], s1['afterChief']['mode'], s1['afterChief']['meetActive'], s1['afterChief']['meetRan'], s1['afterChief']['letterReceived'], s1['afterChief']['q1'], s1['afterChief']['popup'], s1['afterChief']['adv'], s1['afterChief']['show2']))
        add('gate-q0-incomplete-chief-exit-ok', s1['out'] is True and s1['modeAfterOut'] == 'outdoor' and s1['mode'] == 'outdoor', 'out=%s -> %s' % (s1['out'], s1['modeAfterOut']))

        # ── ④ 유품(q0) 후: 촌장 만남 → 편지 → 퀘스트 2단계 → 저장 보장
        pg.evaluate("""() => {
          const A = window.A1;
          A.forceQuest(0);
          A.mode = 'outdoor'; A.player.x = 0; A.player.z = 0;
          A.qaDoorTick(0.02);            /* 문 재무장(문 반경 밖) */
          A.player.x = 1.86; A.player.z = -10.19;
          window.__qaGo = A.qaDoorFadeGo('chief-in');
          A.qaDoorTick(0.31);            /* commit → enterChiefHouse → startChiefMeet */
          A.qaDoorTick(0.40);            /* 페이드 아웃 잔여 종료 */
        }""")
        s2a = pg.evaluate("() => { const m = window.A1.chiefMeetState(); return { go: window.__qaGo, mode: window.A1.mode, active: m.active, ran: m.ran, phase: m.phase, q0: !!window.A1.S.quest[0].done, letter: window.A1.debugState().letter.received }; }")
        add('q0-done-chief-meet-starts', s2a['go'] is True and s2a['q0'] is True and s2a['mode'] == 'chief' and s2a['active'] is True and s2a['ran'] == 1 and s2a['letter'] is False,
            'go=%s q0=%s mode=%s meetActive=%s ran=%s phase=%s letter=%s' % (s2a['go'], s2a['q0'], s2a['mode'], s2a['active'], s2a['ran'], s2a['phase'], s2a['letter']))
        # 대사창 → 마지막 줄 → 완주 (시간 4배로 최종화 대기)
        pg.evaluate("() => { const A = window.A1; A.qaSeekChiefMeet(2.0); A.chiefDlgSetLine(3, true); A.chiefDlgAdvance('qa'); window.__A1_TIME_SCALE = 4; }")
        pg.wait_for_function("() => window.A1.chiefMeetState().done === true", timeout=60000, polling=100)
        pg.evaluate("() => { window.__A1_TIME_SCALE = 0; }")
        s2b = pg.evaluate("""() => {
          const A = window.A1;
          const raw = localStorage.getItem('%s');
          let payload = null; try { payload = raw ? (JSON.parse(raw).payload || null) : null; } catch (e) {}
          const q = A.debugState().quests;
          return { done: A.chiefMeetState().done, letterOpen: !!A.letterOpen, popup: A.debugState().letter.popupOpen, received: A.debugState().letter.received,
            q1done: !!q[1].done, qbar: [document.getElementById('a1QCnt').textContent, document.getElementById('a1QCur').textContent],
            saveLast: A.saveState().last, payload: payload ? { letter: payload.letter, chiefLetter: payload.chiefLetter, q1: payload.quest && payload.quest[1], skillBook: payload.unlocked && payload.unlocked.skillBook, hasKey: true } : { hasKey: false } };
        }""" % SAVE_KEY)
        add('q0-done-chief-meet-grants-letter-q2', s2b['done'] is True and s2b['letterOpen'] is True and s2b['popup'] is True and s2b['received'] is True and s2b['q1done'] is True and s2b['qbar'][0] == '2/10',
            'done=%s letterOpen=%s received=%s q1=%s qbar=%s' % (s2b['done'], s2b['letterOpen'], s2b['received'], s2b['q1done'], s2b['qbar']))
        add('q0-done-letter-saved-to-localStorage', bool(s2b['payload'].get('hasKey')) and s2b['payload'].get('letter') is True and s2b['payload'].get('chiefLetter') is True and bool(s2b['payload'].get('q1') and s2b['payload']['q1'].get('done') is True) and (s2b['saveLast'] or {}).get('event') == 'quest',
            'saveLast=%s payload=%s' % ((s2b['saveLast'] or {}).get('event'), json.dumps(s2b['payload'], ensure_ascii=False)[:220]))
        # 편지 닫기(수락) → 기술서 팝업 → 수락 → 저장
        s2c = pg.evaluate("""() => {
          const A = window.A1;
          A.closeLetterNow(true);
          const sbOpen = A.skillBookState().open;
          A.closeSkillBookNow(true);
          let payload = null; try { payload = JSON.parse(localStorage.getItem('%s') || 'null'); payload = payload && payload.payload; } catch (e) {}
          return { sbOpen, unlocked: !!A.S.unlocked.skillBook, savedSkillBook: !!(payload && payload.unlocked && payload.unlocked.skillBook), saveLast: (A.saveState().last || {}).event };
        }""" % SAVE_KEY)
        add('q0-done-skillbook-follows-and-saves', s2c['sbOpen'] is True and s2c['unlocked'] is True and s2c['savedSkillBook'] is True and s2c['saveLast'] == 'quest',
            'skillPopup=%s unlocked=%s saved=%s last=%s' % (s2c['sbOpen'], s2c['unlocked'], s2c['savedSkillBook'], s2c['saveLast']))

        # ── ① 페이드 시작 후 LETTER_POP.open=true → commit 재검증 차단·롤백
        s3 = pg.evaluate("""() => {
          const A = window.A1;
          A.mode = 'indoor'; A.player.x = 0; A.player.z = 0;
          A.qaDoorTick(0.02);                                  /* seenMode=indoor → 재무장 */
          const before = A.doorAutoState();
          const go = A.qaDoorFadeGo('cabin-out');              /* 페이드 시작 */
          const midFade = A.doorAutoState();
          const pop = A.showLetterNow();                       /* 페이드 중 LETTER_POP.open=true */
          const st = A.qaDoorTick(0.31);                       /* commit 시점 */
          const after = A.doorAutoState();
          const res = { go: !!go, mid: { active: midFade.fade.active, done: midFade.fade.done, kind: midFade.fade.kind }, pop: !!pop, letterOpen: !!A.letterOpen,
            mode: A.mode, fade: after.fade, cancelled: after.cancelled, lastCancel: after.lastCancel, triggersBefore: before.triggers, triggersAfter: after.triggers,
            lastKindBefore: before.lastKind, lastKindAfter: after.lastKind, arm: after.arm, transitionsBefore: before.transitions, transitionsAfter: after.transitions };
          A.closeLetterNow(false);                             /* 편지 팝업 닫기(수락 안 함) */
          res.letterClosed = !A.letterOpen && !A.debugState().letter.popupOpen;
          A.qaDoorTick(0.40);                                  /* 롤백 쿨타임 소진 */
          res.armAfterTick = A.doorAutoState().arm;
          return res;
        }""")
        add('p1-1-fade-start-then-letter-popup-blocks-commit', s3['go'] is True and s3['mid']['active'] is True and s3['mid']['done'] is False and s3['pop'] is True and s3['mode'] == 'indoor' and s3['fade']['active'] is False and s3['transitionsAfter'] == s3['transitionsBefore'],
            'go=%s mid=%s pop=%s mode=%s fade=%s transitions %s->%s' % (s3['go'], s3['mid'], s3['pop'], s3['mode'], s3['fade'], s3['transitionsBefore'], s3['transitionsAfter']))
        add('p1-1-abort-rolls-back-counters-and-rearms', s3['cancelled'] >= 1 and (s3['lastCancel'] or {}).get('reason') == 'blocked' and s3['triggersAfter'] == s3['triggersBefore'] and s3['lastKindAfter'] == s3['lastKindBefore'] and s3['letterClosed'] is True and s3['arm'] is True and s3['armAfterTick'] is True,
            'cancelled=%s reason=%s triggers %s->%s lastKind %s->%s letterClosed=%s arm=%s→%s' % (s3['cancelled'], (s3['lastCancel'] or {}).get('reason'), s3['triggersBefore'], s3['triggersAfter'], s3['lastKindBefore'], s3['lastKindAfter'], s3['letterClosed'], s3['arm'], s3['armAfterTick']))

        # ── ③ fade.done=true 이지만 active 인 동안 재접수 차단 (+ 성공 전환 후 재장전)
        s4 = pg.evaluate("""() => {
          const A = window.A1;
          const go = A.qaDoorFadeGo('cabin-out');
          const st1 = A.qaDoorTick(0.31);                      /* commit → outdoor, fade.done=true · active=true */
          const doneActive = { fade: st1.fade, mode: A.mode, triggers: st1.triggers, transitions: st1.transitions };
          const re1 = A.qaDoorFadeGo('cabin-in');              /* active 인 동안 재접수 → false */
          const re2 = A.qaDoorFadeGo('cabin-out');             /* mode 불일치 + active → false */
          const afterRe = A.doorAutoState();
          A.qaDoorTick(0.40);                                  /* 페이드 아웃 잔여 종료 */
          const ended = A.doorAutoState();
          const armState = { arm: ended.arm, rearmAt: ended.rearmAt, mode: A.mode, x: Math.round(A.player.x * 100) / 100, z: Math.round(A.player.z * 100) / 100 };
          return { go: !!go, doneActive, re1: !!re1, re2: !!re2, sameKind: afterRe.fade.kind, triggersUnchanged: afterRe.triggers === doneActive.triggers, afterReTransitions: afterRe.transitions,
            fadeEnded: ended.fade, armState };
        }""")
        add('p1-3-fade-done-but-active-rejects-reentry', s4['go'] is True and s4['doneActive']['fade']['done'] is True and s4['doneActive']['fade']['active'] is True and s4['doneActive']['mode'] == 'outdoor' and s4['re1'] is False and s4['re2'] is False and s4['sameKind'] == 'cabin-out' and s4['triggersUnchanged'] is True and s4['afterReTransitions'] == s4['doneActive']['transitions'],
            'done/active=%s/%s mode=%s reentry(cabin-in)=%s reentry(cabin-out)=%s kind=%s triggersSame=%s' % (s4['doneActive']['fade']['done'], s4['doneActive']['fade']['active'], s4['doneActive']['mode'], s4['re1'], s4['re2'], s4['sameKind'], s4['triggersUnchanged']))
        add('p1-3-after-exit-disarmed-until-walking-out', s4['fadeEnded']['active'] is False and s4['armState']['arm'] is False and (s4['armState']['rearmAt'] or {}).get('mode') == 'outdoor' and s4['armState']['mode'] == 'outdoor',
            'fade=%s arm=%s rearmAt=%s pos=(%s,%s)' % (s4['fadeEnded'], s4['armState']['arm'], s4['armState']['rearmAt'], s4['armState']['x'], s4['armState']['z']))

        # ── ② 전환 후 다른 mode 로 바뀌면 arm=false 영구 유지 → 모드/스폰 세대별 재무장
        s5 = pg.evaluate("""() => {
          const A = window.A1;                                 /* 직전: mode=outdoor, arm=false, rearmAt.mode=outdoor */
          const start = A.doorAutoState();
          A.mode = 'east';
          const t1 = A.qaDoorTick(0.016);
          const afterEast = { arm: t1.arm, rearmAt: t1.rearmAt, seenMode: t1.seenMode, modeGen: t1.modeGen, armInEast: t1.arm };
          A.mode = 'outdoor';                                  /* 같은 자리(문 앞 스폰)로 돌아오면 다시 문 반경 기준 재장전 */
          const t2 = A.qaDoorTick(0.016);
          const backOutdoor = { arm: t2.arm, rearmAt: t2.rearmAt };
          A.player.x = -17.0; A.player.z = 16.0;               /* 문 반경 밖으로 걸어 나감 */
          const t3 = A.qaDoorTick(0.016);
          const walkedOut = { arm: t3.arm, rearmAt: t3.rearmAt };
          /* 스폰 세대: 문 앞(반경 안)에 선 상태에서 다른 자리로 새 스폰 */
          A.mode = 'indoor'; A.player.x = 3.2; A.player.z = 1.45;
          const t4 = A.qaDoorTick(0.016);
          const indoorsAtDoor = { arm: t4.arm, rearmAt: t4.rearmAt, spawnGen: t4.spawnGen };
          A.player.x = 0; A.player.z = 0; A.qaDoorSpawnBump();
          const t5 = A.qaDoorTick(0.016);
          const respawned = { arm: t5.arm, rearmAt: t5.rearmAt, spawnGen: t5.spawnGen, seenSpawnGen: t5.seenSpawnGen };
          return { startArm: start.arm, startRearm: start.rearmAt, afterEast, backOutdoor, walkedOut, indoorsAtDoor, respawned };
        }""")
        add('p1-2-mode-switch-rearms-not-stuck', s5['startArm'] is False and (s5['startRearm'] or {}).get('mode') == 'outdoor' and s5['afterEast']['arm'] is True and s5['afterEast']['rearmAt'] is None and s5['afterEast']['seenMode'] == 'east',
            'start(arm=%s rearm=%s) → mode=east → arm=%s rearmAt=%s seenMode=%s modeGen=%s' % (s5['startArm'], (s5['startRearm'] or {}).get('mode'), s5['afterEast']['arm'], s5['afterEast']['rearmAt'], s5['afterEast']['seenMode'], s5['afterEast']['modeGen']))
        add('p1-2-rearm-by-position-and-spawn-gen', s5['backOutdoor']['arm'] is False and (s5['backOutdoor']['rearmAt'] or {}).get('mode') == 'outdoor' and s5['walkedOut']['arm'] is True and s5['walkedOut']['rearmAt'] is None and s5['indoorsAtDoor']['arm'] is False and s5['respawned']['arm'] is True and s5['respawned']['spawnGen'] > s5['indoorsAtDoor']['spawnGen'],
            'back(arm=%s) → walkedOut(arm=%s) → indoor@door(arm=%s) → spawnBump+far(arm=%s gen %s→%s)' % (s5['backOutdoor']['arm'], s5['walkedOut']['arm'], s5['indoorsAtDoor']['arm'], s5['respawned']['arm'], s5['indoorsAtDoor']['spawnGen'], s5['respawned']['spawnGen']))

        # ── 전환 실패 복귀 (월드 훅 부재) + mode 불일치 commit 취소
        s6 = pg.evaluate("""() => {
          const A = window.A1, W = window.Act1World;
          A.mode = 'outdoor'; A.player.x = 0; A.player.z = 0;
          A.qaDoorTick(0.016);                                 /* 재무장 */
          const before = A.doorAutoState();
          const orig = W.enterChiefHouse;
          W.enterChiefHouse = null;
          const go = A.qaDoorFadeGo('chief-in');
          const st = A.qaDoorTick(0.31);
          const afterFail = { mode: A.mode, fade: st.fade, fails: st.fails, cancelled: st.cancelled, lastCancel: st.lastCancel, lastError: st.lastError, triggers: st.triggers, lastKind: st.lastKind, arm: st.arm, transitions: st.transitions };
          W.enterChiefHouse = orig;
          /* mode 불일치: outdoor 에서 chief-in 페이드 시작 → 중간에 mode=east */
          const go2 = A.qaDoorFadeGo('chief-in');
          A.mode = 'east';
          const st2 = A.qaDoorTick(0.31);
          const afterMismatch = { mode: A.mode, fade: st2.fade, cancelled: st2.cancelled, lastCancel: st2.lastCancel, triggers: st2.triggers, arm: st2.arm };
          A.mode = 'outdoor'; A.player.x = 0; A.player.z = 0; A.qaDoorTick(0.40);
          /* 정상 자동 문 회귀: indoor 문 앞으로 걸어가면 자동 cabin-out */
          A.mode = 'indoor'; A.player.x = 0; A.player.z = 0; A.qaDoorTick(0.02);
          A.player.x = 3.2; A.player.z = 1.45;
          const st3 = A.qaDoorTick(0.016);
          const autoTrig = { fade: st3.fade, mode: A.mode, triggers: st3.triggers };
          const st4 = A.qaDoorTick(0.31);
          const autoDone = { mode: A.mode, fade: st4.fade, triggers: st4.triggers };
          A.qaDoorTick(0.40);
          return { before: { triggers: before.triggers, lastKind: before.lastKind, transitions: before.transitions }, go: !!go, afterFail, go2: !!go2, afterMismatch, autoTrig, autoDone, restored: typeof W.enterChiefHouse === 'function' };
        }""")
        add('p1-fail-transition-rolls-back', s6['go'] is True and s6['afterFail']['mode'] == 'outdoor' and s6['afterFail']['fade']['active'] is False and s6['afterFail']['fails'] >= 1 and s6['afterFail']['cancelled'] >= 1 and (s6['afterFail']['lastCancel'] or {}).get('reason') == 'transition_failed' and (s6['afterFail']['lastError'] or {}).get('reason') == 'transition_failed' and s6['afterFail']['triggers'] == s6['before']['triggers'] and s6['afterFail']['lastKind'] == s6['before']['lastKind'] and s6['afterFail']['transitions'] == s6['before']['transitions'] and s6['afterFail']['arm'] is True and s6['restored'] is True,
            'go=%s mode=%s fade=%s fails=%s cancel=%s triggers %s->%s lastKind %s->%s arm=%s' % (s6['go'], s6['afterFail']['mode'], s6['afterFail']['fade'], s6['afterFail']['fails'], s6['afterFail']['lastCancel'], s6['before']['triggers'], s6['afterFail']['triggers'], s6['before']['lastKind'], s6['afterFail']['lastKind'], s6['afterFail']['arm']))
        add('p1-fail-mode-mismatch-aborts', s6['go2'] is True and s6['afterMismatch']['mode'] == 'east' and s6['afterMismatch']['fade']['active'] is False and (s6['afterMismatch']['lastCancel'] or {}).get('reason') == 'mode_mismatch' and s6['afterMismatch']['arm'] is True,
            'go2=%s mode=%s fade=%s cancel=%s' % (s6['go2'], s6['afterMismatch']['mode'], s6['afterMismatch']['fade'], s6['afterMismatch']['lastCancel']))
        add('regression-auto-door-normal-flow', s6['autoTrig']['fade']['active'] is True and s6['autoTrig']['fade']['kind'] == 'cabin-out' and s6['autoDone']['mode'] == 'outdoor',
            'autoTrig=%s → autoDone mode=%s fade=%s' % (s6['autoTrig']['fade'], s6['autoDone']['mode'], s6['autoDone']['fade']))
        add('console-pageerror-zero', len(errs) == 0, json.dumps(errs[:5], ensure_ascii=False)[:300])

        ctx.close(); br.close()
    fails = [r for r in RESULTS if not r['ok']]
    try:
        json.dump({'results': RESULTS, 'pass': len(RESULTS) - len(fails), 'fail': len(fails), 'side': 'desktop'}, open(PROBE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write err', e)
    print('\n=== DOT P1 진행·문 %d/%d PASS · fails=%s ===' % (len(RESULTS) - len(fails), len(RESULTS), [f['name'] for f in fails]), flush=True)
    raise SystemExit(1 if fails else 0)


if __name__ == '__main__':
    main()
