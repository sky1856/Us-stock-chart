#!/usr/bin/env python3
"""🐛 검수 — 초코여신 강림 영상 종료 후 '광장 성소 앞 그 자리' 유지 (오두막 침대 귀환 버그 수정 · 2026-12-28).

  python3 qa/qa_act1_goddess_descent_stay.py <fresh|skip|end>     (medieval-guild 폴더에서)

검증
  fresh : 저장본 없는 ?mode=new 첫 여정 → 오두막 침대 기상(정상 흐름 유지)
  skip  : 광장 성소 빛기둥 4m 진입 → 강림 영상 '건너뛰기' → 위치·존·여신·《여신의 등불》 유지 + 여신 기도 → 《등불의 가호》 15분 링 → 재로드(같은 ?mode=new URL) → 그 자리 복원
  end   : 강림 영상 '끝까지 재생(ended)' → 같은 확인 (캡처: /workspace/downloads/act1-goddess-cutscene-end-fixed.png)
"""
import functools, http.server, json, os, socketserver, sys, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SEG = sys.argv[1] if len(sys.argv) > 1 else 'fresh'
PROBE = '/workspace/work/qa_goddess_descent_stay_%s.json' % SEG
BASE_Q = 'mode=new&class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day'
ANCHOR = (1.2, 2.2)     # 빛기둥(0, 0.5) 4m 안 · 여신(4.0, 0.35) 말걸기 반경 2.35m 밖 — 영상 시작 직전 자리


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


RESULTS = []
def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:500]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:320], flush=True)


def on_console(errs, m):
    if m.type != 'error': return
    if "GLTFLoader: Couldn't load texture blob" in m.text: return
    errs.append('console:' + m.text[:240])


def snap(pg):
    return pg.evaluate("""() => { const A = window.A1; const d = A.debugState(); const o = A.opening(); const sv = A.saveState();
        const g = A.goddessShrine(); const r = A.relicState ? A.relicState() : {}; const b = (window.A1Hud && window.A1Hud.buffState) ? window.A1Hud.buffState() : null;
        const st = A.goddessDescentStand ? A.goddessDescentStand() : null;
        return { mode: d.mode, zone: d.zone, zoneName: d.zoneName, x: Math.round(d.playerPos.x * 100) / 100, z: Math.round(d.playerPos.z * 100) / 100,
            wakeActive: !!o.wake.active, wakeDone: !!o.wake.done, openingPhase: o.phase, loopLock: d.loopLock, level: A.S.level, godDone: A.S.quest.map(q => !!q.done),
            tracked: A.S.tracked, awakened: !!g.awakened, presence: g.presence, active: !!g.active, descents: g.descents,
            relicOwned: !!r.owned, relicOpen: !!r.open, ultUnlocked: !!r.ultUnlocked, buff: g.buff, hudBuff: b ? { active: b.active, visible: b.visible, remainMin: b.remainMin, label: b.label } : null,
            stand: st, resumed: sv.resumed, bootMode: sv.bootMode, restored: sv.restored, restoredZone: sv.restoredZone, restoredPos: sv.restoredPos,
            keptSave: sv.keptSave, restoreReason: sv.restoreReason, hasSave: !!(sv.save && sv.save.hasSave) }; }""")


def boot_fresh(pg, base):
    pg.goto(base + '/act1.html?' + BASE_Q, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=180000, polling=300)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
    pg.wait_for_timeout(600)


def play_to_village(pg):
    """첫 여정: 침대 기상 → 상자(회상 Skip) → 유품 → 문 → 마을 → 촌장 편지 완료(빛기둥 활성)."""
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
    pg.wait_for_timeout(350)
    pg.evaluate("() => window.A1.interactNow()")
    try:
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=30000)
        pg.wait_for_timeout(300)
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    except Exception:
        pass
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=60000)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=30000)
    pg.wait_for_timeout(300)
    for _try in range(4):
        pg.evaluate("() => window.A1.interactNow()")
        try:
            pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
            break
        except Exception:
            pg.wait_for_timeout(500)
    pg.wait_for_timeout(200)
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=10000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(500)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=40000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(600)
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=180000, polling=300)
    except Exception as e:
        print('village ready timeout', e, flush=True)
    pg.evaluate("() => window.A1.forceQuest(1)")   # 촌장 편지 완료 → 빛기둥/강림 활성
    pg.wait_for_timeout(600)


def run_descent(pg, base, mode):
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: on_console(errs, m))
    boot_fresh(pg, base)
    s0 = snap(pg)
    add('%s-first-journey-wake-in-cabin' % mode, s0['mode'] == 'indoor' and s0['wakeActive'] is True and s0['zoneName'] == '외진 오두막' and abs(s0['x'] - 2.33) < 0.05,
        '저장본 없는 ?mode=new → mode=%s wake=%s zone=%s pos=(%s,%s)' % (s0['mode'], s0['wakeActive'], s0['zoneName'], s0['x'], s0['z']))
    play_to_village(pg)
    pg.evaluate("(a) => { const p = window.A1.player; p.x = a[0]; p.z = a[1]; p.yaw = Math.PI; window.A1.setMoveVector(0, 0); }", list(ANCHOR))
    pg.wait_for_function("() => window.A1.goddessShrine().active === true", timeout=15000, polling=100)
    pre = snap(pg)
    pg.wait_for_timeout(900)
    vid = pg.evaluate("() => { const v = document.getElementById('a1FlashVideoEl'); return { src: v.getAttribute('src'), dur: Math.round((v.duration || 0) * 100) / 100, t: Math.round(v.currentTime * 100) / 100, paused: v.paused, err: v.error ? v.error.code : null }; }")
    add('%s-descent-video-playing' % mode, pre['active'] and pre['presence'] == 'pillar' and 'goddess-descent.mp4' in (vid['src'] or '') and vid['dur'] > 10 and vid['paused'] is False,
        '빛기둥 자동 트리거 — active=%s presence=%s · 영상 %s dur=%ss t=%ss paused=%s' % (pre['active'], pre['presence'], vid['src'], vid['dur'], vid['t'], vid['paused']))
    if mode == 'end':
        pg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); const v = document.getElementById('a1FlashVideoEl'); return s.settled === true && v.ended === true; }", timeout=60000, polling=150)
        endinfo = pg.evaluate("() => { const v = document.getElementById('a1FlashVideoEl'); return { dur: v.duration, t: v.currentTime, ended: v.ended, paused: v.paused }; }")
        add('end-video-played-to-ended', endinfo['ended'] is True and abs(endinfo['t'] - endinfo['dur']) < 0.2, 'ended=%s t=%.2f/%.2f' % (endinfo['ended'], endinfo['t'], endinfo['dur']))
    else:
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    pg.wait_for_function("() => window.A1.goddessShrine().active === false", timeout=20000, polling=100)
    pg.wait_for_timeout(900)
    post = snap(pg)
    add('%s-after-video-stays-at-shrine' % mode,
        post['mode'] == 'outdoor' and post['zone'] == 'village' and abs(post['x'] - ANCHOR[0]) < 0.05 and abs(post['z'] - ANCHOR[1]) < 0.05
        and post['wakeActive'] is False and post['openingPhase'] == 'free' and post['awakened'] is True and post['presence'] == 'indwelt',
        'mode=%s zone=%s pos=(%s,%s) 시작=(%s,%s) wake=%s phase=%s awakened=%s presence=%s' % (post['mode'], post['zone'], post['x'], post['z'], ANCHOR[0], ANCHOR[1], post['wakeActive'], post['openingPhase'], post['awakened'], post['presence']))
    add('%s-relic-popup-and-ult' % mode, post['relicOpen'] is True and post['relicOwned'] is True and post['ultUnlocked'] is True and post['godDone'][2] is True,
        '《여신의 등불》 팝업=%s 보유=%s 12시 해금=%s · 3단계 완료=%s · 다음 추적=%s' % (post['relicOpen'], post['relicOwned'], post['ultUnlocked'], post['godDone'][2], post['tracked']))
    # 팝업 닫기 → 《여신의 등불》 받아 들다
    pg.evaluate("() => document.getElementById('relicOk').click()")
    pg.wait_for_function("() => window.A1.relicState().open === false", timeout=8000)
    pg.wait_for_timeout(500)
    # 모닥불 옆(빛기둥 4m 안)이라 첫 만남 강아지 모달(#dkMeet)이 열릴 수 있다 — 캡처 전에 '나중에' 로 닫는다(기존 기능)
    try:
        if pg.evaluate("() => { const m = document.getElementById('dkMeet'); return !!m && !m.classList.contains('dk-hidden'); }"):
            pg.evaluate("() => document.getElementById('dkMeetLater').click()")
            pg.wait_for_timeout(300)
    except Exception:
        pass
    # 강림 후 광장 성소 앞 정지 화면 캡처 (영상 직후 자리 그대로 · 여신 성소 · 다음 퀘스트 스트립)
    pg.evaluate("() => { const p = window.A1.player; p.yaw = Math.atan2(4.0 - p.x, 0.35 - p.z); window.A1.setCamView(1); window.A1.setCamYaw(-0.62); window.A1.setCamDist(8.5); window.A1.setMoveVector(0, 0); window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(1500)
    pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(600)
    if mode == 'end':
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-goddess-cutscene-end-fixed.png'), timeout=120000)
    # 여신에게 말 걸기 → HP/MP 회복 + 《등불의 가호》 15분 링
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.3; p.yaw = Math.atan2(4.0 - 2.6, 0.35 - 1.3); window.A1.setMoveVector(0, 0); }")
    pg.wait_for_timeout(600)
    tgt = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim() })")
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(600)
    after_pray = snap(pg)
    add('%s-pray-goddess-15min-ring' % mode,
        after_pray['buff']['active'] is True and after_pray['hudBuff'] and after_pray['hudBuff']['visible'] is True and after_pray['hudBuff']['remainMin'] == 15 and after_pray['hudBuff']['label'] == '등불의 가호',
        'target=%s "%s" → 가호 active=%s 남은 %s분 · HUD 링 visible=%s label=%s' % (tgt['tgt'], tgt['pr'], after_pray['buff']['active'], after_pray['hudBuff']['remainMin'] if after_pray['hudBuff'] else None, after_pray['hudBuff']['visible'] if after_pray['hudBuff'] else None, after_pray['hudBuff']['label'] if after_pray['hudBuff'] else None))
    if mode == 'end':
        pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-goddess-buff-ring-after-pray.png'), timeout=120000)
    # ── 실기기 재로드 재현: 같은 URL(?mode=new) 을 다시 부팅해도 오두막 침대가 아니라 그 자리로 복원 + 가호 15분 링 유지
    pre_reload = after_pray
    pg.goto(base + '/act1.html?' + BASE_Q, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=180000, polling=300)
    pg.wait_for_timeout(2500)
    rl = snap(pg)
    lvl_ok = rl['level'] == pre_reload['level'] and rl['godDone'][0:3] == pre_reload['godDone'][0:3]
    add('%s-reload-same-mode-new-url-restores-shrine' % mode,
        rl['mode'] == 'outdoor' and rl['zone'] == 'village' and rl['wakeActive'] is False and rl['restored'] is True and rl['restoredZone'] == 'village'
        and abs(rl['x'] - pre_reload['x']) < 0.3 and abs(rl['z'] - pre_reload['z']) < 0.3 and lvl_ok and rl['relicOwned'] is True and rl['awakened'] is True and rl['hasSave'] is True,
        '재부팅(mode=new URL) → mode=%s zone=%s pos=(%s,%s) wake=%s restored=%s zone=%s keptSave=%s Lv%s→Lv%s relic=%s awakened=%s hasSave=%s' % (rl['mode'], rl['zone'], rl['x'], rl['z'], rl['wakeActive'], rl['restored'], rl['restoredZone'], rl['keptSave'], pre_reload['level'], rl['level'], rl['relicOwned'], rl['awakened'], rl['hasSave']))
    add('%s-reload-keeps-15min-buff-ring' % mode,
        rl['buff']['active'] is True and rl['hudBuff'] and rl['hudBuff']['visible'] is True and rl['hudBuff']['label'] == '등불의 가호' and rl['hudBuff']['remainMin'] >= 14,
        '가호 active=%s 남은 %s분 · HUD 링 visible=%s' % (rl['buff']['active'], rl['hudBuff']['remainMin'] if rl['hudBuff'] else None, rl['hudBuff']['visible'] if rl['hudBuff'] else None))
    add('%s-console-errors-zero' % mode, len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])
    return {'initial': s0, 'pre': pre, 'post': post, 'after_pray': after_pray, 'reload': rl, 'errs': errs[:6]}


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv = TS(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = 'http://127.0.0.1:%d/medieval-guild' % srv.server_address[1]
    probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        if SEG == 'fresh':
            errs = []
            pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
            pg.on('console', lambda m: on_console(errs, m))
            boot_fresh(pg, base)
            s0 = snap(pg)
            add('fresh-first-journey-wake-in-cabin', s0['mode'] == 'indoor' and s0['wakeActive'] is True and s0['openingPhase'] == 'wake' and s0['zoneName'] == '외진 오두막' and s0['level'] == 1 and s0['hasSave'] is False,
                '저장본 없는 ?mode=new → mode=%s wake=%s phase=%s zone=%s Lv%s hasSave=%s' % (s0['mode'], s0['wakeActive'], s0['openingPhase'], s0['zoneName'], s0['level'], s0['hasSave']))
            # 기상 컷신이 정상 종료되는지 (자동 4.45초)
            pg.wait_for_function("() => window.A1.opening().wake.active === false && window.A1.opening().wake.done === true", timeout=150000, polling=250)
            pg.wait_for_timeout(400)
            s1 = snap(pg)
            add('fresh-wake-ends-at-bedside', s1['mode'] == 'indoor' and s1['openingPhase'] == 'free' and s1['zoneName'] == '외진 오두막',
                '기상 컷신 종료 → mode=%s phase=%s zone=%s pos=(%s,%s)' % (s1['mode'], s1['openingPhase'], s1['zoneName'], s1['x'], s1['z']))
            add('fresh-console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])
            probe = {'after_boot': s0, 'after_wake': s1}
        else:
            probe = run_descent(pg, base, SEG)
        ctx.close()
        br.close()
    try:
        with open(PROBE, 'w', encoding='utf-8') as fh:
            json.dump({'results': RESULTS, 'probe': probe}, fh, ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write error', e)
    fails = [r for r in RESULTS if not r['ok']]
    print('\n=== [%s] %d PASS / %d FAIL ===' % (SEG, len(RESULTS) - len(fails), len(fails)), flush=True)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
