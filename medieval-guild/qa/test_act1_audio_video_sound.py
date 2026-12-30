#!/usr/bin/env python3
"""1막 유품 동영상 · 효과음 iOS 오디오 수정 검증 (2026-12-31).

  python3 qa/test_act1_audio_video_sound.py

박지훈 님이 실제 iPhone 에서 짚은 두 소리 버그를 헤드리스 Chromium 으로 검증한다.
  ① 「배경음에 아버지유품 동영상 소리안남」 — playCinema('father') 자동재생 차단 시 음소거 폴백 +
     #a1FlashVideoSound(🔊 소리 켜기) 즉시 표시 → 버튼 클릭/영상 본문 탭 → muted=false · volume=1 · play() → BGM 덕킹 복원
  ② 「효과음 소리안남」 — Act1Audio iOS audioSession='playback' · audioSession.type 적용 · ac.state==='running' 일 때만 unlocked ·
     1-sample 무음 버퍼 언락 · interrupted 복구 카운터 · sfxVolume 이중 곱셈 제거(마스터 1회) · SFX 마스터 부스트 2.0× + 리미터

  · A. 초기화·진단 필드(audioSessionType · sfxMasterGain · lastSfxError · interruptedRecoveries) + audioSession='playback' 설정
  · A2. 컨텍스트 suspend → 제스처 없이 unlocked=false → 실제 마우스 제스처 → running·unlocked=true (1-sample prime)
  · A3. 'interrupted' 상태 시뮬레이션 → unlocked=false → 'running' 복귀 → interruptedRecoveries++
  · B. sfxVolume=0.5 일 때 버스/노드 이중 곱셈 없음(1.05 버스·0.045 노드 그대로, 0.0225/0.525 없음 · sfxMasterGain=1.0)
  · C. qaForceSynth=true 로 모든 SFX 레시피 20종 예외 0
  · D. playCinema('father') 1회차 play() 거부 → muted=true 폴백 · 🔊 소리 켜기 표시 → 클릭 → muted=false·volume=1 → ended → BGM 덕킹 복원
  · D2. 영상 본문 탭으로 음소거 해제 → Skip → done({skipped:true}) · BGM 복원
  · D3. 취소(cancelFatherFlashback) → 오버레이·버튼 숨김 · BGM 복원
  · E. 데스크톱 1280×720 · 모바일 844×390 — #a1FlashVideoSound ↔ #a1FlashVideoSkip 겹침 0 · safe-area 안 → /workspace/downloads/act1-audio-video-fix-verify.png

★ 한계: 실기기 iPhone 청음 · 무음 스위치 물리 토글 · iOS Safari 실제 'interrupted'(전화 수신) 는 측정하지 않는다(헤드리스 검증 완료).
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-act1audio')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
# 주의: --autoplay-policy=no-user-gesture-required 를 넣지 않는다 — iOS 처럼 자동재생 차단 상태를 그대로 만든다.
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1024', '--mute-audio']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
OUT_DIR = os.environ.get('QA_AUDIO_OUT', '/workspace/work/act1_audio_video_fix_shots')
VERIFY_PNG = os.environ.get('QA_AUDIO_VERIFY_PNG', '/workspace/downloads/act1-audio-video-fix-verify.png')
PROBE_JSON = os.environ.get('QA_AUDIO_PROBE', '/workspace/work/act1_audio_video_sound_probe.json')
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(VERIFY_PNG), exist_ok=True)
RECIPES = ['swing', 'hit', 'heavy', 'skill', 'guard', 'dodge', 'step', 'drop', 'pickup', 'potion', 'chest', 'levelup', 'portal', 'hurt', 'door', 'forge', 'heirloom', 'ui', 'quest', 'doorpass']
RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:1200]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)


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


URL_TAIL = '?class=warrior&gender=m&name=%EC%95%84%EC%84%B8&a1time=day&v3dscale=0.25&v3dquality=low&a1preload=0'


def boot(pg, base):
    pg.goto(base + '/medieval-guild/act1.html' + URL_TAIL, wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function("() => !!(window.Act1Audio && window.ACT1_HOOKS && typeof window.ACT1_HOOKS.playFatherFlashback === 'function')", timeout=120000, polling=200)
    pg.wait_for_function("() => !!(window.Act1Audio && window.Act1Audio.ac)", timeout=30000, polling=100)


def rect_overlap(a, b):
    return not (a['right'] <= b['left'] or b['right'] <= a['left'] or a['bottom'] <= b['top'] or b['bottom'] <= a['top'])


def measure_layout(pg):
    return pg.evaluate("""() => {
      const box = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect();
        return { id, left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height),
          visible: !e.classList.contains('a1-hidden') && r.width > 0 && r.height > 0, text: String(e.textContent || '').replace(/\\s+/g, ' ').trim() }; };
      return { vw: innerWidth, vh: innerHeight, sound: box('a1FlashVideoSound'), skip: box('a1FlashVideoSkip'), overlayOn: document.getElementById('a1FlashVideo').classList.contains('is-on') };
    }""")


def compose_verify(desk_path, mob_path, extra_lines):
    try:
        font_b = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 26)
        font_s = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 19)
    except Exception:
        font_b = font_s = ImageFont.load_default()
    d = Image.open(desk_path).convert('RGB')
    m = Image.open(mob_path).convert('RGB')
    W = 1280
    d2 = d.resize((W, int(d.height * W / d.width)))
    m_scale = min(1.0, (W - 40) / m.width)
    m2 = m.resize((int(m.width * m_scale), int(m.height * m_scale)))
    pad = 24
    foot_h = 36 + 28 * len(extra_lines) + 20
    H = 56 + d2.height + 20 + 56 + m2.height + foot_h
    canvas = Image.new('RGB', (W, H), (14, 12, 10))
    dr = ImageDraw.Draw(canvas)
    y = 14
    dr.text((24, y), '1막 유품 동영상 · 효과음 iOS 오디오 수정 — 헤드리스 검증 (2026-12-31)', font=font_b, fill=(246, 214, 143))
    y += 42
    canvas.paste(d2, (0, y))
    y += d2.height + 12
    dr.text((24, y), '데스크톱 1280×720 — 음소거 폴백 시 좌하단 「🔊 소리 켜기」 · 우상단 「건너뛰기 ›」 겹침 0', font=font_s, fill=(232, 217, 187))
    y += 34
    x = (W - m2.width) // 2
    canvas.paste(m2, (x, y))
    y += m2.height + 12
    dr.text((24, y), '모바일 844×390 (iPhone 가로 · safe-area) — 「🔊 소리 켜기」 ↔ 「건너뛰기 ›」 겹침 0', font=font_s, fill=(232, 217, 187))
    y += 34
    for line in extra_lines:
        dr.text((24, y), line, font=font_s, fill=(200, 190, 170))
        y += 28
    canvas.save(VERIFY_PNG)
    return VERIFY_PNG


def main():
    base = start_server()
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)

        # ══════════════════════════ 데스크톱 1280×720 ══════════════════════════
        ctx = br.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); pg.set_default_timeout(60000)
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
        boot(pg, base)
        print('[desktop boot ok]', flush=True)

        # ── A. 초기화 · 진단 필드 · audioSession='playback'
        sA = pg.evaluate("""() => {
          const A = window.Act1Audio;
          const d0 = A.debugState();
          let mocked = null, err = null;
          try {
            Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
            mocked = A.applyAudioSession();
          } catch (e) { err = String(e); }
          const d1 = A.debugState();
          return { version: d0.version, hasVersion: /^1\\.4\\./.test(String(d0.version)),
            keys: ['audioSessionType','sfxMasterGain','sfxMasterBoost','lastSfxError','interruptedRecoveries','unlockTicks','bgmDuck','ctxState'].filter(k => k in d0),
            gestureBound: d0.gestureBound, audioSession0: d0.audioContext ? d0.audioContext.state : null,
            mocked, err, audioSessionType: d1.audioSessionType, sessionTypeNow: (navigator.audioSession && navigator.audioSession.type) || null,
            master0: d0.sfxMasterGain, boost: d0.sfxMasterBoost,
            initialUnlocked: d0.unlocked, initialCtx: d0.ctxState };
        }""")
        add('A.init-debug-fields', sA['hasVersion'] and len(sA['keys']) == 8 and sA['gestureBound'] is True and sA['boost'] == 2.0,
            'version=%s fields=%s gestureBound=%s boost=%s' % (sA['version'], sA['keys'], sA['gestureBound'], sA['boost']))
        add('A.audioSession-playback', sA['mocked'] == 'playback' and sA['sessionTypeNow'] == 'playback' and sA['audioSessionType'] == 'playback',
            'applyAudioSession=%s navigator.audioSession.type=%s debug=%s err=%s' % (sA['mocked'], sA['sessionTypeNow'], sA['audioSessionType'], sA['err']))
        add('A.initial-sfxMasterGain', abs((sA['master0'] or 0) - 2.0) < 1e-6,
            '초기 sfxVolume=1 → sfxMasterGain=%s (SFX_MASTER_GAIN %s)' % (sA['master0'], sA['boost']))

        # ── A2. suspend → 제스처 없음 unlocked=false → 실제 마우스 제스처 → running · unlocked=true (1-sample prime)
        s_susp = pg.evaluate("""async () => {
          const A = window.Act1Audio, ac = A.ac;
          if (ac.state === 'running') { try { await ac.suspend(); } catch (e) {} }
          await new Promise(r => setTimeout(r, 120));
          return { state: ac.state, unlocked: A.unlocked, pending: A.unlockPending, ctxState: A.ctxState, ticks: A.unlockTicks,
            wasInitiallySuspendedAtBoot: window.__bootCtxState };
        }""")
        pre_unlocked = s_susp['unlocked']
        pg.mouse.click(640, 360)   # 신뢰된 사용자 제스처 (캔버스 중앙)
        try:
            pg.wait_for_function("() => { const A = window.Act1Audio; return A.ac.state === 'running' && A.unlocked === true; }", timeout=6000, polling=100)
            got = True
        except Exception:
            got = False
        s_run = pg.evaluate("""() => { const A = window.Act1Audio; const d = A.debugState(); return { state: A.ac.state, unlocked: d.unlocked, pending: d.unlockPending, ticks: d.unlockTicks, ctxState: d.ctxState }; }""")
        add('A2.suspended-then-gesture-unlock', s_susp['state'] == 'suspended' and pre_unlocked is False and got and s_run['state'] == 'running' and s_run['unlocked'] is True and s_run['ticks'] >= 1,
            'suspend 후 unlocked=%s pending=%s → 클릭 후 state=%s unlocked=%s unlockTicks=%s' % (pre_unlocked, s_susp['pending'], s_run['state'], s_run['unlocked'], s_run['ticks']))

        # ── A3. 'interrupted' 상태 시뮬레이션 — onstatechange 복구 로직
        s_int = pg.evaluate("""() => {
          const A = window.Act1Audio, ac = A.ac;
          let fake = 'interrupted';
          const before = A.interruptedRecoveries;
          Object.defineProperty(ac, 'state', { configurable: true, get() { return fake; } });
          try {
            if (ac.onstatechange) ac.onstatechange();
            const mid = { unlocked: A.unlocked, ctxState: A.ctxState, pending: A.unlockPending };
            fake = 'running';
            if (ac.onstatechange) ac.onstatechange();
            const after = { unlocked: A.unlocked, ctxState: A.ctxState, rec: A.interruptedRecoveries, ticks: A.unlockTicks };
            return { before, mid, after };
          } finally { delete ac.state; }
        }""")
        add('A3.interrupted-recovery', s_int['mid']['unlocked'] is False and s_int['mid']['ctxState'] == 'interrupted' and s_int['after']['unlocked'] is True and s_int['after']['rec'] == s_int['before'] + 1,
            'interrupted → unlocked=%s ctxState=%s → running → unlocked=%s interruptedRecoveries %s→%s' % (s_int['mid']['unlocked'], s_int['mid']['ctxState'], s_int['after']['unlocked'], s_int['before'], s_int['after']['rec']))

        # ── B. sfxVolume=0.5 이중 곱셈 없음 — pickup(웜 버스 1.05 · 노드 0.04/0.045/0.04/0.01)
        sB = pg.evaluate("""() => {
          const A = window.Act1Audio;
          A.qaForceSynth = true;
          A.setSfxVolume(0.5);
          const proto = window.AudioContext.prototype;
          const orig = proto.createGain;
          const log = [];
          proto.createGain = function () {
            const g = orig.call(this);
            const rec = { exp: [], val: [] };
            log.push(rec);
            try {
              const st = g.gain.setValueAtTime.bind(g.gain), er = g.gain.exponentialRampToValueAtTime.bind(g.gain);
              g.gain.setValueAtTime = function (v, t) { rec.val.push(Number(v)); return st(v, t); };
              g.gain.exponentialRampToValueAtTime = function (v, t) { rec.exp.push(Number(v)); return er(v, t); };
            } catch (err) {}
            return g;
          };
          let ret = null, err = null;
          try { ret = A.sfx('pickup'); } catch (e) { err = String(e); }
          proto.createGain = orig;
          const peaks = log.map(r => Math.max.apply(null, r.exp.filter(v => isFinite(v) && v > 0).concat([0]))).filter(v => v > 0);
          const sets = log.map(r => r.val.length ? r.val[0] : 0).filter(v => v > 0);
          const d = A.debugState();
          const has = (v) => peaks.some(p => Math.abs(p - v) < 1e-4);
          const dbl = peaks.filter(p => [0.02, 0.0225, 0.005, 0.525].some(bad => Math.abs(p - bad) < 1e-4));
          return { ret, err, peaks: peaks.map(v => +v.toFixed(4)), has105: sets.some(v => Math.abs(v - 1.05) < 1e-4), has045: has(0.045), has04: has(0.04), has001: has(0.01),
            doubled: dbl.map(v => +v.toFixed(4)), master: d.sfxMasterGain, sfxVol: d.sfxVolume, err2: d.lastSfxError };
        }""")
        add('B.no-double-sfxVolume', sB['ret'] is True and sB['has105'] and sB['has045'] and sB['has04'] and sB['has001'] and len(sB['doubled']) == 0 and abs(sB['master'] - 1.0) < 1e-6,
            'sfxVolume=0.5 → 버스 1.05=%s · 노드 0.045=%s 0.04=%s 0.01=%s · 이중곱 값=%s · sfxMasterGain=%s peaks=%s' % (sB['has105'], sB['has045'], sB['has04'], sB['has001'], sB['doubled'], sB['master'], sB['peaks'][:9]))

        # ── C. 모든 SFX 레시피 20종 — 예외 0
        pg.evaluate("() => { const A = window.Act1Audio; A.setSfxVolume(1); A.qaForceSynth = true; A.synthErrorCount = 0; A.lastSfxError = null; }")
        sC = pg.evaluate("""(names) => {
          const A = window.Act1Audio;
          const res = {};
          for (const n of names) { try { res[n] = A.sfx(n); } catch (e) { res[n] = 'throw:' + e; } }
          const d = A.debugState();
          return { res, synthErrorCount: d.synthErrorCount, lastSfxError: d.lastSfxError, ctxState: d.audioContext ? d.audioContext.state : null,
            countsOk: names.every(n => (d.sfx.counts[n] || 0) >= 1), master: d.sfxMasterGain, names: d.sfx.names.length };
        }""", RECIPES)
        bad = [k for k, v in sC['res'].items() if v is not True]
        add('C.all-recipes-no-exception', len(bad) == 0 and sC['synthErrorCount'] == 0 and sC['lastSfxError'] is None and sC['countsOk'] and sC['ctxState'] == 'running',
            '20종 ret=%s · 실패=%s · synthErrorCount=%s lastSfxError=%s ctx=%s master=%s' % (sum(1 for v in sC['res'].values() if v is True), bad, sC['synthErrorCount'], sC['lastSfxError'], sC['ctxState'], sC['master']))

        # ── D. 시네마 — BGM 먼저 재생(마을) 후 father flashback
        pg.evaluate("() => { const A = window.Act1Audio; A.setMuted(false); A.setZone('village'); A.setMusic('village'); A.vol.village = 1; A.setBgmVolume(1); }")
        try:
            pg.wait_for_function("() => { const p = window.Act1Audio.debugState().players.village; return !!p && p.volume > 0.40 && !p.paused; }", timeout=15000, polling=150)
            bgm_ok = True
        except Exception:
            bgm_ok = False
        bgm_before = pg.evaluate("() => { const A = window.Act1Audio; A.vol.village = 1; A.setBgmVolume(1); const d = A.debugState(); return { p: d.players.village, duck: d.bgmDuck }; }")
        add('D.bgm-playing-before-cinema', bgm_ok and bgm_before['duck'] == 1 and bgm_before['p'] and bgm_before['p']['volume'] > 0.40,
            'village BGM volume=%s paused=%s duck=%s' % (bgm_before['p'] and bgm_before['p']['volume'], bgm_before['p'] and bgm_before['p']['paused'], bgm_before['duck']))

        pg.evaluate("""() => {
          const v = document.getElementById('a1FlashVideoEl');
          if (!window.__origPlay) window.__origPlay = v.play.bind(v);
          window.__playCalls = []; window.__rejectNextPlay = true;
          v.play = function () {
            window.__playCalls.push({ muted: !!v.muted, volume: v.volume });
            if (window.__rejectNextPlay) { window.__rejectNextPlay = false; return Promise.reject(new DOMException('play blocked by autoplay policy', 'NotAllowedError')); }
            return window.__origPlay();
          };
          window.__cinemaDone = null; window.__cinemaErr = null;
          window.__cinemaP = window.ACT1_HOOKS.playFatherFlashback(function (r) { window.__cinemaDone = r; }, {});
          if (window.__cinemaP && window.__cinemaP.catch) window.__cinemaP.catch(function (e) { window.__cinemaErr = String(e && e.message || e); });
        }""")
        try:
            pg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); return s.active && s.muted === true && s.soundBtnVisible === true; }", timeout=6000, polling=100)
            fb_ok = True
        except Exception:
            fb_ok = False
        sD = pg.evaluate("""() => { const s = window.ACT1_HOOKS.cinemaState(); const b = document.getElementById('a1FlashVideoSound'); const v = document.getElementById('a1FlashVideoEl'); const d = window.Act1Audio.debugState();
          return { s, calls: window.__playCalls.slice(), btnText: b ? b.textContent.trim() : null, btnHidden: b ? b.classList.contains('a1-hidden') : null, pressed: b ? b.getAttribute('aria-pressed') : null,
            vMuted: v.muted, vVol: v.volume, duck: d.bgmDuck, bgmVol: d.players.village ? d.players.village.volume : null, overlayOn: document.getElementById('a1FlashVideo').classList.contains('is-on') }; }""")
        add('D.fallback-muted-sound-button', fb_ok and sD['s']['active'] and sD['s']['muted'] is True and sD['s']['audioMode'] == 'muted' and sD['btnHidden'] is False and '소리 켜기' in (sD['btnText'] or '') and sD['pressed'] == 'false' and len(sD['calls']) >= 2 and sD['calls'][0]['muted'] is False and sD['calls'][1]['muted'] is True,
            'playCalls=%s muted=%s audioMode=%s btn="%s" pressed=%s' % (sD['calls'], sD['vMuted'], sD['s']['audioMode'], sD['btnText'], sD['pressed']))
        add('D.bgm-ducked-during-cinema', abs(sD['duck'] - 0.15) < 1e-6 and sD['bgmVol'] is not None and abs(sD['bgmVol'] - 0.42 * 0.15) < 0.012,
            'bgmDuck=%s village volume=%s (기대 0.063 = 0.42×0.15)' % (sD['duck'], sD['bgmVol']))

        # 소리 켜기 버튼 클릭 → muted=false · volume=1
        pg.evaluate("() => { window.__playCalls.length = 0; }")
        pg.click('#a1FlashVideoSound')
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); const s = window.ACT1_HOOKS.cinemaState(); return v.muted === false && v.volume === 1 && s.soundPressed === 'true'; }", timeout=5000, polling=100)
            un_ok = True
        except Exception:
            un_ok = False
        sD2 = pg.evaluate("""() => { const s = window.ACT1_HOOKS.cinemaState(); const v = document.getElementById('a1FlashVideoEl'); const b = document.getElementById('a1FlashVideoSound');
          return { s, vMuted: v.muted, vVol: v.volume, btnText: b.textContent.trim(), calls: window.__playCalls.slice(), sessionType: (navigator.audioSession && navigator.audioSession.type) || null, err: window.__cinemaErr }; }""")
        add('D.click-sound-button-unmutes', un_ok and sD2['vMuted'] is False and sD2['vVol'] == 1 and '소리 끄기' in sD2['btnText'] and sD2['s']['audioMode'] == 'sound' and len(sD2['calls']) >= 1 and sD2['calls'][-1]['muted'] is False and sD2['calls'][-1]['volume'] == 1 and sD2['sessionType'] == 'playback',
            'muted=%s volume=%s btn="%s" audioMode=%s playCall=%s audioSession=%s' % (sD2['vMuted'], sD2['vVol'], sD2['btnText'], sD2['s']['audioMode'], sD2['calls'][-1] if sD2['calls'] else None, sD2['sessionType']))

        # 토글: 다시 누르면 음소거 → 또 누르면 소리 켜짐
        pg.click('#a1FlashVideoSound')
        pg.wait_for_function("() => document.getElementById('a1FlashVideoEl').muted === true && window.ACT1_HOOKS.cinemaState().soundPressed === 'false'", timeout=4000, polling=80)
        t1 = pg.evaluate("() => ({ muted: document.getElementById('a1FlashVideoEl').muted, text: document.getElementById('a1FlashVideoSound').textContent.trim() })")
        pg.click('#a1FlashVideoSound')
        pg.wait_for_function("() => document.getElementById('a1FlashVideoEl').muted === false && window.ACT1_HOOKS.cinemaState().soundPressed === 'true'", timeout=4000, polling=80)
        t2 = pg.evaluate("() => ({ muted: document.getElementById('a1FlashVideoEl').muted, text: document.getElementById('a1FlashVideoSound').textContent.trim() })")
        add('D.sound-toggle-roundtrip', t1['muted'] is True and '소리 켜기' in t1['text'] and t2['muted'] is False and '소리 끄기' in t2['text'],
            '1차 클릭 → muted=%s "%s" · 2차 클릭 → muted=%s "%s"' % (t1['muted'], t1['text'], t2['muted'], t2['text']))

        # ended → 종료 → BGM 복원
        pg.evaluate("() => document.getElementById('a1FlashVideoEl').dispatchEvent(new Event('ended'))")
        try:
            pg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); return s.active === false && s.settled === true; }", timeout=4000, polling=80)
            ended_ok = True
        except Exception:
            ended_ok = False
        try:
            pg.wait_for_function("() => window.__cinemaDone && window.__cinemaDone.skipped === false", timeout=4000, polling=80)
            done_ok = True
        except Exception:
            done_ok = False
        pg.wait_for_timeout(650)
        sE = pg.evaluate("""() => { const d = window.Act1Audio.debugState(); const b = document.getElementById('a1FlashVideoSound');
          return { duck: d.bgmDuck, bgmVol: d.players.village ? d.players.village.volume : null, btnHidden: b.classList.contains('a1-hidden'), overlayHidden: document.getElementById('a1FlashVideo').classList.contains('a1-hidden'),
            done: window.__cinemaDone, s: window.ACT1_HOOKS.cinemaState() }; }""")
        add('D.ended-restores-bgm', ended_ok and done_ok and sE['duck'] == 1 and sE['bgmVol'] is not None and sE['bgmVol'] > 0.40 and sE['btnHidden'] is True and sE['overlayHidden'] is True,
            'settled=%s done=%s bgmDuck=%s village volume=%s (복원) 버튼 숨김=%s 오버레이 숨김=%s' % (ended_ok, sE['done'], sE['duck'], sE['bgmVol'], sE['btnHidden'], sE['overlayHidden']))

        # ── D2. 영상 본문 탭으로 음소거 해제 → Skip
        pg.evaluate("""() => {
          window.__playCalls.length = 0; window.__rejectNextPlay = true; window.__cinemaDone = null;
          window.__cinemaP = window.ACT1_HOOKS.playFatherFlashback(function (r) { window.__cinemaDone = r; }, {});
        }""")
        pg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); return s.active && s.muted === true && s.soundBtnVisible === true; }", timeout=6000, polling=100)
        pg.wait_for_timeout(250)
        pg.mouse.click(640, 360)   # 영상 본문 탭 (가운데)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); const s = window.ACT1_HOOKS.cinemaState(); return v.muted === false && v.volume === 1 && s.soundPressed === 'true'; }", timeout=5000, polling=100)
            tap_ok = True
        except Exception:
            tap_ok = False
        sTap = pg.evaluate("() => { const v = document.getElementById('a1FlashVideoEl'); const s = window.ACT1_HOOKS.cinemaState(); return { muted: v.muted, vol: v.volume, pressed: s.soundPressed, mode: s.audioMode }; }")
        add('D2.video-body-tap-unmutes', tap_ok and sTap['muted'] is False and sTap['vol'] == 1 and sTap['pressed'] == 'true',
            '영상 본문 탭 → muted=%s volume=%s pressed=%s audioMode=%s' % (sTap['muted'], sTap['vol'], sTap['pressed'], sTap['mode']))
        # Skip 버튼 클릭
        pg.click('#a1FlashVideoSkip')
        try:
            pg.wait_for_function("() => window.__cinemaDone && window.__cinemaDone.skipped === true", timeout=4000, polling=80)
            skip_done = True
        except Exception:
            skip_done = False
        pg.wait_for_timeout(650)
        sSkip = pg.evaluate("""() => { const d = window.Act1Audio.debugState(); const b = document.getElementById('a1FlashVideoSound');
          return { duck: d.bgmDuck, bgmVol: d.players.village ? d.players.village.volume : null, btnHidden: b.classList.contains('a1-hidden'), overlayHidden: document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), s: window.ACT1_HOOKS.cinemaState() }; }""")
        add('D2.skip-restores-bgm', skip_done and sSkip['s']['active'] is False and sSkip['duck'] == 1 and sSkip['bgmVol'] is not None and sSkip['bgmVol'] > 0.40 and sSkip['btnHidden'] and sSkip['overlayHidden'],
            'skip done=%s bgmDuck=%s village volume=%s 버튼 숨김=%s 오버레이 숨김=%s' % (skip_done, sSkip['duck'], sSkip['bgmVol'], sSkip['btnHidden'], sSkip['overlayHidden']))

        # ── D3. 취소(cancelFatherFlashback) → 오버레이·버튼 숨김 · BGM 복원
        pg.evaluate("""() => {
          window.__playCalls.length = 0; window.__rejectNextPlay = true; window.__cinemaDone = null;
          window.__cinemaP = window.ACT1_HOOKS.playFatherFlashback(function (r) { window.__cinemaDone = r; }, {});
        }""")
        pg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); return s.active && s.muted === true && s.soundBtnVisible === true; }", timeout=6000, polling=100)
        pg.evaluate("() => window.ACT1_HOOKS.cancelFatherFlashback()")
        pg.wait_for_timeout(120)
        sCancel = pg.evaluate("""() => { const d = window.Act1Audio.debugState(); const b = document.getElementById('a1FlashVideoSound');
          return { duck: d.bgmDuck, bgmVol: d.players.village ? d.players.village.volume : null, btnHidden: b.classList.contains('a1-hidden'), overlayHidden: document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), s: window.ACT1_HOOKS.cinemaState() }; }""")
        add('D3.cancel-restores-bgm', sCancel['s']['active'] is False and sCancel['duck'] == 1 and sCancel['bgmVol'] is not None and sCancel['bgmVol'] > 0.40 and sCancel['btnHidden'] and sCancel['overlayHidden'],
            'cancel → active=%s bgmDuck=%s village volume=%s 버튼 숨김=%s 오버레이 숨김=%s' % (sCancel['s']['active'], sCancel['duck'], sCancel['bgmVol'], sCancel['btnHidden'], sCancel['overlayHidden']))

        # ── E-1. 데스크톱 레이아웃 캡처 (음소거 폴백 상태)
        pg.evaluate("""() => {
          window.__playCalls.length = 0; window.__rejectNextPlay = true; window.__cinemaDone = null;
          window.__cinemaP = window.ACT1_HOOKS.playFatherFlashback(function (r) { window.__cinemaDone = r; }, {});
        }""")
        pg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); return s.active && s.muted === true && s.soundBtnVisible === true && document.getElementById('a1FlashVideo').classList.contains('is-on'); }", timeout=6000, polling=100)
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v.readyState >= 2 && v.currentTime > 0.03; }", timeout=12000, polling=150)
            vid_ok = True
        except Exception:
            vid_ok = False
        pg.wait_for_timeout(350)
        desk_layout = measure_layout(pg)
        desk_path = os.path.join(OUT_DIR, 'act1-audio-video-desktop-1280x720.png')
        pg.screenshot(path=desk_path)
        pg.evaluate("() => window.ACT1_HOOKS.cancelFatherFlashback()")
        pg.wait_for_timeout(120)
        sd, sk = desk_layout['sound'], desk_layout['skip']
        add('E.desktop-layout-no-overlap', bool(vid_ok and sd and sk and sd['visible'] and sk['visible']) and not rect_overlap(sd, sk)
            and sd['left'] >= 0 and sd['top'] >= 0 and sd['right'] <= desk_layout['vw'] and sd['bottom'] <= desk_layout['vh']
            and sk['left'] >= 0 and sk['top'] >= 0 and sk['right'] <= desk_layout['vw'] and sk['bottom'] <= desk_layout['vh']
            and sd['height'] >= 44 and '소리 켜기' in sd['text'] and '건너뛰기' in sk['text'],
            '1280×720 sound=%s skip=%s 겹침=%s videoPlaying=%s' % (sd, sk, bool(sd and sk and rect_overlap(sd, sk)), vid_ok))
        add('E.desktop-no-console-errors', len(errs) == 0, 'pageerror/console.error=%s' % (errs[:4],))
        ctx.close()

        # ══════════════════════════ 모바일 844×390 (iPhone 가로) ══════════════════════════
        mctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=MOBILE_UA)
        mpg = mctx.new_page(); mpg.set_default_timeout(60000)
        merrs = []
        mpg.on('pageerror', lambda e: merrs.append('pageerror:' + str(e)[:300]))
        mpg.on('console', lambda m: merrs.append('console:' + m.text[:300]) if m.type == 'error' else None)
        boot(mpg, base)
        print('[mobile boot ok]', flush=True)
        mpg.evaluate("""() => {
          const v = document.getElementById('a1FlashVideoEl');
          window.__origPlay = v.play.bind(v); window.__playCalls = []; window.__rejectNextPlay = true;
          v.play = function () {
            window.__playCalls.push({ muted: !!v.muted, volume: v.volume });
            if (window.__rejectNextPlay) { window.__rejectNextPlay = false; return Promise.reject(new DOMException('play blocked', 'NotAllowedError')); }
            return window.__origPlay();
          };
          window.__cinemaP = window.ACT1_HOOKS.playFatherFlashback(function () {}, {});
          if (window.__cinemaP && window.__cinemaP.catch) window.__cinemaP.catch(function () {});
        }""")
        mpg.wait_for_function("() => { const s = window.ACT1_HOOKS.cinemaState(); return s.active && s.muted === true && s.soundBtnVisible === true && document.getElementById('a1FlashVideo').classList.contains('is-on'); }", timeout=8000, polling=100)
        try:
            mpg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v.readyState >= 2 && v.currentTime > 0.03; }", timeout=12000, polling=150)
            mvid_ok = True
        except Exception:
            mvid_ok = False
        mpg.wait_for_timeout(350)
        mob_layout = measure_layout(mpg)
        mob_path = os.path.join(OUT_DIR, 'act1-audio-video-mobile-844x390.png')
        mpg.screenshot(path=mob_path)
        ms, mk = mob_layout['sound'], mob_layout['skip']
        add('E.mobile-layout-no-overlap', bool(mvid_ok and ms and mk and ms['visible'] and mk['visible']) and not rect_overlap(ms, mk)
            and ms['left'] >= 0 and ms['top'] >= 0 and ms['right'] <= mob_layout['vw'] and ms['bottom'] <= mob_layout['vh']
            and mk['left'] >= 0 and mk['top'] >= 0 and mk['right'] <= mob_layout['vw'] and mk['bottom'] <= mob_layout['vh']
            and ms['height'] >= 44 and '소리 켜기' in ms['text'] and '건너뛰기' in mk['text'],
            '844×390 sound=%s skip=%s 겹침=%s videoPlaying=%s' % (ms, mk, bool(ms and mk and rect_overlap(ms, mk)), mvid_ok))
        # 모바일에서도 버튼 탭 → 소리 켜짐 (터치 제스처)
        try:
            mpg.tap('#a1FlashVideoSound')
            mpg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); const s = window.ACT1_HOOKS.cinemaState(); return v.muted === false && v.volume === 1 && s.soundPressed === 'true'; }", timeout=5000, polling=100)
            mtap_ok = True
        except Exception:
            mtap_ok = False
        mst = mpg.evaluate("() => { const v = document.getElementById('a1FlashVideoEl'); const s = window.ACT1_HOOKS.cinemaState(); return { muted: v.muted, vol: v.volume, pressed: s.soundPressed, label: s.soundLabel }; }")
        add('E.mobile-tap-sound-button-unmutes', mtap_ok and mst['muted'] is False and mst['vol'] == 1 and mst['pressed'] == 'true',
            '844×390 탭 → muted=%s volume=%s pressed=%s label=%s' % (mst['muted'], mst['vol'], mst['pressed'], mst['label']))
        add('E.mobile-no-console-errors', len(merrs) == 0, 'pageerror/console.error=%s' % (merrs[:4],))
        mctx.close()
        br.close()

    # ── 검증 이미지 합성
    pass_n = sum(1 for r in RESULTS if r['ok'])
    lines = [
        '검증 %d/%d PASS — 데스크톱 1280×720: sound↔skip 겹침 0 · 모바일 844×390: sound↔skip 겹침 0' % (pass_n, len(RESULTS)),
        'Act1Audio v%s · audioSession=%s · sfxMasterGain(2.0×) · 한 번만 곱하는 sfxVolume · 20종 SFX 예외 0' % (sA['version'], 'playback(iOS 모사)'),
        '실기기 iPhone 최종 청음 · 무음 스위치 물리 토글은 미측정(헤드리스 검증 완료)',
    ]
    try:
        compose_verify(os.path.join(OUT_DIR, 'act1-audio-video-desktop-1280x720.png'), os.path.join(OUT_DIR, 'act1-audio-video-mobile-844x390.png'), lines)
        print('verify image → ' + VERIFY_PNG, flush=True)
    except Exception as e:
        print('compose_verify failed: %s' % e, flush=True)

    try:
        json.dump({'results': RESULTS, 'pass': pass_n, 'total': len(RESULTS), 'verifyPng': VERIFY_PNG,
                   'desktopLayout': desk_layout, 'mobileLayout': mob_layout, 'recipeDetail': sC}, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass
    ok_all = pass_n == len(RESULTS)
    print('\n=== RESULT %d/%d %s ===' % (pass_n, len(RESULTS), 'PASS' if ok_all else 'FAIL'), flush=True)
    return 0 if ok_all else 1


if __name__ == '__main__':
    raise SystemExit(main())
