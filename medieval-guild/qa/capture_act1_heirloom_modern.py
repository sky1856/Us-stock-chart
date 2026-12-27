#!/usr/bin/env python3
"""1막 유품 획득 팝업·연출 모던 리뉴얼 검수 (2026-12-27).

  python3 qa/capture_act1_heirloom_modern.py          (medieval-guild 폴더에서)

검증 범위
  · 유품 획득 팝업(#a1ItemPop) — 실사 아이콘 PNG(가방과 동일 HEIRLOOM_GLB) 중앙 스테이지 · 등급 배지 · 이름 · 핵심 스탯 칩
  · 모바일 가로 844×390 세로 넘침 0 (카드·버튼 뷰포트 안, scrollHeight ≤ clientHeight)
  · 데스크톱 1440×900 · 모바일 844×390 · 모바일 2x(선명도 확인) 캡처
  · SFX heirloom — 기존 pickup(660→990Hz 단발) 대체: 오프라인 렌더 피크 < 1.0(클리핑 0) · ~1.75초 페이드아웃 · 5도/옥타브 화음 확인
산출(→ /workspace/downloads):
  act1-heirloom-modern-desktop.png
  act1-heirloom-modern-mobile.png
  act1-heirloom-modern-mobile-2x.png
"""
import functools, http.server, json, os, re, socketserver, threading
from urllib.parse import quote
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
DOWNLOADS = os.environ.get('HEIR_OUT', '/workspace/downloads')
PREFIX = os.environ.get('HEIR_PREFIX', 'act1-heirloom-modern')
PROBE_JSON = os.environ.get('HEIR_PROBE', '/workspace/work/act1_heirloom_modern_probe.json')
ROOT = os.environ.get('HEIR_ROOT') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MG = os.path.join(ROOT, 'medieval-guild')

HEIRLOOM = {
    'warrior': ('녹슨 아버지의 쇠검', 'wpn-longsword'),
    'mage': ('금 간 참나무 지팡이', 'wpn-staff'),
    'rogue': ('이빨 나간 쌍단검', 'wpn-dagger'),
    'ranger': ('느슨한 사냥 나무활', 'wpn-bow'),
}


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
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:800]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:400], flush=True)


def static_scan():
    """4직업 유품 아이콘 PNG 실재 · 가방과 동일 HEIRLOOM_GLB 매핑 · 팝업 마크업 계약."""
    combat = open(os.path.join(MG, 'src', 'act1', 'act1_combat.js'), encoding='utf-8').read()
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    m = re.search(r"var HEIRLOOM_GLB = \{([^}]+)\}", combat)
    pairs = dict(re.findall(r"(\w+): '(wpn-[a-z-]+)'", m.group(1))) if m else {}
    add('static-heirloom-glb-map', pairs == {k: v[1] for k, v in HEIRLOOM.items()}, 'HEIRLOOM_GLB=%s' % pairs)
    ok_img = True; miss = []
    for cls, (_, g) in HEIRLOOM.items():
        p = os.path.join(MG, 'assets', 'icons', 'glb', g + '.png')
        if not os.path.exists(p): ok_img = False; miss.append(g)
    add('static-icon-png-exists-4classes', ok_img, 'assets/icons/glb/*.png 누락=%s' % miss)
    add('static-popup-markup', all(s in html for s in ['id="popIcon"', 'a1-heir-stage', 'id="popSheen"', 'class="rarity"', 'id="popTier"', 'id="popOk"']) and 'act1_combat.js?v=12' in html and 'act1_audio.js?v=3' in html,
        'a1ItemPop 모던 마크업 + 캐시버스터 (combat v12 · audio v3)')
    add('static-no-inline-text-only', ("el('popName').innerHTML = icoSvg" not in combat) and ("el('popName').textContent = h.name" in combat) and ("sfx('heirloom')" in combat) and ("sfx('pickup');\n    questProgress" not in combat),
        '이름은 실사 아이콘과 분리(textContent) · 수령 SFX=heirloom')


def on_console(errs, m):
    if m.type != 'error': return
    if "GLTFLoader: Couldn't load texture blob" in m.text: return
    errs.append('console:' + m.text[:240])


def boot_to_popup(pg, base, cls='warrior', gender='m', name='아셀', tag=''):
    import time
    t0 = time.time()
    def mark(step):
        print('[%s +%.1fs] %s' % (tag or cls, time.time() - t0, step), flush=True)
    pg.goto(base + '/act1.html?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, quote(name)), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=150000, polling=300)
    mark('booted')
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
    mark('hero ready')
    pg.wait_for_timeout(400)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
    pg.wait_for_timeout(300)
    mark('wake done')
    # 침대 → 상자 앞 → 회상 시네마 → Skip → 상자 앞 복귀 → 상자 열기 → 유품 팝업
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
    pg.wait_for_timeout(350)
    started = False
    for _ in range(80):
        st = pg.evaluate("() => { const o = window.A1.opening(); return { active: o.chestCinema.active, phase: o.chestCinema.phase, done: o.cinemaDone, wake: o.wake.active, mode: window.A1.debugState().mode }; }")
        if st['active'] or st['done']:
            started = True; break
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(250)
    mark('chest cinema active=%s' % started)
    pg.wait_for_function("() => { const c = window.A1.opening().chestCinema; return !c.active || c.phase === 'cinema'; }", timeout=30000)
    mark('chest cinema reached cinema phase')
    pg.wait_for_timeout(250)
    pg.evaluate("() => { try { window.A1.skipFlashback(); } catch (e) {} }")
    pg.wait_for_function("() => { const c = window.A1.opening().chestCinema; return c.phase === 'return' || (!c.active && window.A1.opening().cinemaDone); }", timeout=15000)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=15000)
    pg.wait_for_timeout(300)
    mark('back to chest front')
    pre = pg.evaluate("() => { const s = window.Act1Audio.debugState().sfx; return { counts: Object.assign({}, s.counts), last: s.last }; }")
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=8000)
    mark('heirloom popup open')
    return pre


POPUP_JS = r"""() => {
  const pop = document.getElementById('a1ItemPop');
  const card = pop.querySelector('.a1-item-card');
  const stage = pop.querySelector('.a1-heir-stage');
  const img = document.getElementById('popIcon');
  const sheen = document.getElementById('popSheen');
  const ok = document.getElementById('popOk');
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
  const cs = getComputedStyle(card);
  const win = (e) => { const b = e.getBoundingClientRect(); return b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1; };
  return {
    vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
    visible: !pop.classList.contains('a1-hidden'),
    card: R(card), cardRadius: cs.borderRadius, cardFits: win(card), cardScrollOver: card.scrollHeight - card.clientHeight,
    cardBg: cs.backgroundImage.slice(0, 120), cardShadow: cs.boxShadow.slice(0, 120),
    backdrop: (getComputedStyle(pop).backdropFilter || getComputedStyle(pop).webkitBackdropFilter || ''),
    stage: R(stage), stagePos: getComputedStyle(stage).position,
    img: R(img), imgSrc: img.currentSrc || img.src, imgNatural: [img.naturalWidth, img.naturalHeight], imgComplete: img.complete,
    imgTransform: getComputedStyle(img.parentElement).transform,
    sheenMask: (getComputedStyle(sheen).webkitMaskImage || getComputedStyle(sheen).maskImage || '').slice(0, 140),
    sheenVar: sheen.style.getPropertyValue('--heir-mask'),
    rarity: pop.querySelector('.rarity').textContent.replace(/\s+/g, ' ').trim(),
    name: document.getElementById('popName').textContent.trim(),
    tier: document.getElementById('popTier').textContent.replace(/\s+/g, ' ').trim(),
    desc: document.getElementById('popDesc').textContent.trim(),
    unsell: pop.querySelector('.unsell').textContent.trim(),
    okText: ok.textContent.trim(), ok: R(ok), okInView: win(ok),
    popOver: pop.scrollHeight - pop.clientHeight,
    imgsInPop: pop.querySelectorAll('img').length,
  };
}"""


def pixel_stats(path, box):
    """아이콘 영역 캡처의 휘도 분산·하이라이트 비율 — '글자만 나오고'가 아닌 실사 아이콘 렌더 확인."""
    from PIL import Image
    import numpy as np
    im = Image.open(path).convert('RGB')
    x, y, w, h = box
    crop = im.crop((max(0, x), max(0, y), min(im.width, x + w), min(im.height, y + h)))
    a = np.asarray(crop).astype('float32')
    lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
    return {
        'w': crop.width, 'h': crop.height,
        'lum_mean': round(float(lum.mean()), 1), 'lum_std': round(float(lum.std()), 1),
        'bright_ratio': round(float((lum > 150).mean()), 3),
        'colored_ratio': round(float((a.max(axis=2) - a.min(axis=2) > 28).mean()), 3),
    }


def check_popup(pg, tag, shot_name, dsf=1):
    pg.wait_for_timeout(3900)   # 등장(0.74s) + 원근 회전 + 시머 광택 스윕(1.05s~) 중간
    m = pg.evaluate(POPUP_JS)
    shot_path = os.path.join(DOWNLOADS, shot_name)
    pg.screenshot(path=shot_path, timeout=120000)
    name_ok, gname = HEIRLOOM['warrior']
    add(tag + '-visible', m['visible'] and m['cardFits'] and m['okInView'], '카드=%s fits=%s OK버튼=%s 뷰포트=%dx%d dpr=%s' % (m['card'], m['cardFits'], m['ok'], m['vw'], m['vh'], m['dpr']))
    add(tag + '-icon-real-png', m['imgComplete'] and m['imgNatural'] == [256, 256] and (m['imgSrc'].split('/')[-1].split('?')[0] == gname + '.png') and m['img']['w'] >= (100 if m['vh'] <= 480 else 150),
        'img=%s src=%s natural=%s displayed=%spx' % (m['img'], m['imgSrc'].split('/')[-1], m['imgNatural'], m['img']['w']))
    add(tag + '-icon-centered-top', abs((m['img']['x'] + m['img']['w'] / 2) - m['card']['x'] - m['card']['w'] / 2) <= 2 and m['img']['y'] < m['card']['y'] + m['card']['h'] * 0.5,
        '아이콘 중심 x=%.0f (카드 중심 x=%.0f) · 아이콘 y=%d/%d' % (m['img']['x'] + m['img']['w'] / 2, m['card']['x'] + m['card']['w'] / 2, m['img']['y'], m['card']['y']))
    add(tag + '-content-contract', ('Lv 1 아버지의 유품' in m['rarity']) and (m['name'] == name_ok) and ('1단계 유품' in m['tier']) and ('+18' in m['tier']) and ('공격력 +0' not in m['tier']) and ('판매 불가' in m['unsell']) and (m['okText'] == '유품 받아 들다') and m['imgsInPop'] == 1,
        'rarity="%s" · name="%s" · tier="%s" · ok="%s" · imgs=%d' % (m['rarity'], m['name'], m['tier'], m['okText'], m['imgsInPop']))
    add(tag + '-sheen-mask-linked', ('wpn-longsword.png' in m['sheenMask']) and ('wpn-longsword.png' in m['sheenVar']), 'sheen mask=%s' % m['sheenMask'][:100])
    add(tag + '-depth-glass', ('gradient' in m['cardBg']) and ('rgb' in m['cardShadow']) and float(m['cardRadius'].replace('px', '') or 0) >= 14,
        'radius=%s · cardBg=%s · cardShadow=%s' % (m['cardRadius'], m['cardBg'][:60], m['cardShadow'][:70]))
    add(tag + '-no-overflow', m['cardScrollOver'] <= 1 and m['cardFits'] and m['okInView'], '카드 scroll-client=%s · cardFits=%s · okInView=%s' % (m['cardScrollOver'], m['cardFits'], m['okInView']))
    # 실사 아이콘 렌더 픽셀 검증 — 스크린샷 아이콘 영역 크롭
    b = m['img']
    st = pixel_stats(shot_path, (int(b['x'] * dsf), int(b['y'] * dsf), int(b['w'] * dsf), int(b['h'] * dsf)))
    add(tag + '-icon-pixels-rendered', st['lum_std'] >= 22 and st['bright_ratio'] >= 0.008, '아이콘 크롭 %dx%d · lum_mean=%.1f std=%.1f · 밝은 하이라이트 %.1f%%' % (st['w'], st['h'], st['lum_mean'], st['lum_std'], st['bright_ratio'] * 100))
    return m, st, shot_path


def run_desktop(pw, base, probe):
    errs = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: on_console(errs, m))
    pre = boot_to_popup(pg, base)
    m, st, path = check_popup(pg, 'desktop', PREFIX + '-desktop.png')
    probe['desktop'] = {'metrics': m, 'pixels': st}
    # 수령 → SFX heirloom 교체 확인
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=8000)
    pg.wait_for_timeout(300)
    post = pg.evaluate("() => { const s = window.Act1Audio.debugState().sfx; const st = window.A1.debugState(); return { counts: Object.assign({}, s.counts), names: s.names, last: s.last, heirloomStage: st.heirloom && st.heirloom.stage, popHidden: document.getElementById('a1ItemPop').classList.contains('a1-hidden') }; }")
    probe['desktop']['sfx_pre'] = pre; probe['desktop']['sfx_post'] = post
    add('sfx-heirloom-called-on-receive', (post['counts'].get('heirloom', 0) - pre['counts'].get('heirloom', 0)) == 1 and (post['counts'].get('pickup', 0) - pre['counts'].get('pickup', 0)) == 0 and 'heirloom' in post['names'] and post['last'] == 'heirloom',
        '수령 전 counts=%s → 후=%s (heirloom +1 · pickup +0)' % ({k: pre['counts'].get(k, 0) for k in ('chest', 'pickup', 'heirloom')}, {k: post['counts'].get(k, 0) for k in ('chest', 'pickup', 'heirloom')}))
    add('receive-flow-ok', post['heirloomStage'] == 1 and post['popHidden'], 'heirloom.stage=%s · popup hidden=%s' % (post['heirloomStage'], post['popHidden']))
    add('desktop-console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])
    ctx.close()
    return br


def run_mobile(pw, base, probe, dsf=1, prefix='mobile'):
    errs = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True, device_scale_factor=dsf)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:240]) if m.type == 'error' else None)
    boot_to_popup(pg, base, cls='warrior', gender='f', name='루나', tag=prefix)
    shot = PREFIX + ('-mobile.png' if dsf == 1 else '-mobile-2x.png')
    m, st, path = check_popup(pg, prefix, shot, dsf=dsf)
    probe[prefix] = {'metrics': m, 'pixels': st}
    add(prefix + '-844x390', m['vw'] == 844 and m['vh'] == 390 and m['dpr'] == dsf, '뷰포트 %dx%d · dpr=%s' % (m['vw'], m['vh'], m['dpr']))
    add(prefix + '-console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])
    ctx.close(); br.close()


AUDIO_PROBE_HTML = """<!doctype html><meta charset="utf-8"><body>
<script src="/medieval-guild/src/act1/act1_audio.js?v=3"></script>
</body>"""


def run_audio_probe(pw, base, probe):
    """act1_audio.js 의 heirloom 레시피를 OfflineAudioContext 로 실제 렌더 — 피크·클리핑·길이·5도/옥타브 화음 스펙트럼 검증."""
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 800, 'height': 600})
    pg = ctx.new_page()
    pg.route('**/qa-heirloom-audio-probe.html', lambda route: route.fulfill(status=200, content_type='text/html; charset=utf-8', body=AUDIO_PROBE_HTML))
    # 헤드리스 스킵(navigator.webdriver) 해제 + AudioContext → OfflineAudioContext(2.2초)
    pg.add_init_script("""
      Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
      (function () {
        const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        window.__offlineCtx = new Offline(1, Math.floor(48000 * 2.2), 48000);
        window.__offlineCtx.resume = function () { return Promise.resolve(); };
        window.__offlineCtx.suspend = function () { return Promise.resolve(); };
        window.AudioContext = function () { return window.__offlineCtx; };
        window.webkitAudioContext = undefined;
      })();
    """)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.goto(base + '/qa-heirloom-audio-probe.html', wait_until='load', timeout=30000)
    pg.wait_for_function("() => !!window.Act1Audio && !!window.Act1Audio.debugState", timeout=5000)
    res = pg.evaluate("""async () => {
      const A = window.Act1Audio, ac = window.__offlineCtx;
      const out = { version: A.version, names: A.debugState().sfx.names };
      // ① 음소거 존중 — 음소거 중에는 합성이 스케줄되지 않고 false 반환(카운트만 기록)
      A.setMuted(true);
      const mutedRet = A.sfx('heirloom');
      out.muted = { ret: mutedRet, muted: A.isMuted(), count: A.debugState().sfx.counts.heirloom || 0 };
      A.setMuted(false);
      // ② 음소거 해제 → heirloom 합성 (OfflineAudioContext 에 스케줄)
      const at = ac.currentTime;
      const ret = A.sfx('heirloom');
      out.sfxRet = ret; out.sfxLast = A.debugState().sfx.last;
      const buf = await ac.startRendering();
      const d = buf.getChannelData(0), sr = buf.sampleRate, n = d.length;
      let peak = 0, clipped = 0, sumSq = 0, lastLoud = 0;
      for (let i = 0; i < n; i++) {
        const v = d[i], av = Math.abs(v);
        if (av > peak) peak = av;
        if (av >= 0.999) clipped++;
        sumSq += v * v;
        if (av > 1e-4) lastLoud = i;
      }
      out.render = { sr, n, peak: Math.round(peak * 10000) / 10000, clipped, rms: Math.round(Math.sqrt(sumSq / n) * 10000) / 10000,
                     lastLoudSec: Math.round(lastLoud / sr * 1000) / 1000 };
      // ③ 구간별 RMS (드론 스웰 / 아르페지오·종 / 잔향 페이드아웃)
      const seg = (a, b) => { let s = 0; const i0 = Math.floor(a * sr), i1 = Math.min(n, Math.floor(b * sr)); for (let i = i0; i < i1; i++) s += d[i] * d[i]; return Math.round(Math.sqrt(s / Math.max(1, i1 - i0)) * 10000) / 10000; };
      out.segments = { '0.05-0.25': seg(0.05, 0.25), '0.30-0.70': seg(0.30, 0.70), '0.70-1.15': seg(0.70, 1.15), '1.15-1.50': seg(1.15, 1.50), '1.50-1.75': seg(1.50, 1.75), '1.75-2.0': seg(1.75, 2.0) };
      // 4초 이후 잔향 없음 확인용 마지막 0.2s
      out.tail_last = seg(2.0, 2.2);
      // ④ Goertzel 스펙트럼 — D1·D2·A2(5도)·D3·A3(5도)·D4(옥타브)·A4(5도)·D5(옥타브)·A5(5도)·D6(옥타브)
      const goertzel = (f) => { const w = 2 * Math.PI * f / sr, c = 2 * Math.cos(w); let s0 = 0, s1 = 0, s2 = 0; for (let i = 0; i < n; i++) { s0 = d[i] + c * s1 - s2; s2 = s1; s1 = s0; } return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / n; };
      out.spectrum = {};
      [[73.42, 'D1'], [146.83, 'D2/D3'], [220.0, 'A3(5도)'], [293.66, 'D4(옥타브)'], [440.0, 'A4(5도)'], [587.33, 'D5(옥타브)'], [880.0, 'A5(5도)'], [1174.66, 'D6(옥타브)'], [1760.0, 'A6']].forEach(function (p) { out.spectrum[p[1]] = Math.round(goertzel(p[0]) * 100000) / 100000; });
      out.silenceTailMax = (function () { let m = 0; for (let i = Math.floor(1.95 * sr); i < n; i++) m = Math.max(m, Math.abs(d[i])); return Math.round(m * 100000) / 100000; })();
      // ⑤ 비교 기준 — 기존 pickup(660→990Hz 단발) 피크
      try {
        const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const oc2 = new OC(1, Math.floor(48000 * 0.6), 48000);
        A.ac = oc2; A.noiseBuf = oc2.createBuffer(1, Math.floor(48000 * 0.4), 48000);
        A.sfx('pickup');
        const b2 = await oc2.startRendering();
        const d2 = b2.getChannelData(0); let pk2 = 0, loud2 = 0;
        for (let i = 0; i < d2.length; i++) { const av = Math.abs(d2[i]); if (av > pk2) pk2 = av; if (av > 1e-4) loud2 = i; }
        out.oldPickup = { peak: Math.round(pk2 * 10000) / 10000, lastLoudSec: Math.round(loud2 / b2.sampleRate * 1000) / 1000 };
      } catch (e) { out.oldPickup = { error: String(e && e.message || e) }; }
      return out;
    }""")
    probe['audio'] = res
    r = res.get('render', {})
    add('audio-heirloom-recipe-present', 'heirloom' in (res.get('names') or []) and res.get('sfxRet') is True and res.get('sfxLast') == 'heirloom', 'names=%s · sfx()=%s' % (res.get('names'), res.get('sfxRet')))
    add('audio-muted-respected', res.get('muted', {}).get('ret') is False and res.get('muted', {}).get('muted') is True, '음소거 중 sfx()=%s · count=%s (기록만)' % (res.get('muted', {}).get('ret'), res.get('muted', {}).get('count')))
    add('audio-no-clipping', r.get('peak', 9) < 0.99 and r.get('clipped') == 0, 'peak=%.4f (<1.0) · clipped samples=%s · rms=%.4f' % (r.get('peak', -1), r.get('clipped'), r.get('rms', -1)))
    add('audio-duration-fadeout-1.2-1.8s', 1.2 <= r.get('lastLoudSec', 0) <= 1.8 and res.get('silenceTailMax', 1) < 0.001, '마지막 가청 샘플 %.3fs · 1.95s 이후 최대진폭 %.5f' % (r.get('lastLoudSec', -1), res.get('silenceTailMax', -1)))
    add('audio-3d-layers', res['segments']['0.05-0.25'] > 0.01 and res['segments']['0.30-0.70'] > 0.04 and res['segments']['0.70-1.15'] > 0.008 and res['segments']['1.15-1.50'] > 0.001 and res['segments']['1.15-1.50'] < res['segments']['0.70-1.15'] < res['segments']['0.30-0.70'],
        '구간 RMS(드론 스웰 → 아르페지오·종 → 잔향 페이드아웃) %s' % json.dumps(res['segments']))
    add('audio-chord-fifth-octave', max(res['spectrum'].values()) > 0.0005 and all(res['spectrum'][k] > 0.0002 for k in ('D1', 'A3(5도)', 'D4(옥타브)', 'A4(5도)', 'D5(옥타브)', 'A5(5도)', 'D6(옥타브)')),
        'Goertzel %s' % json.dumps(res['spectrum'], ensure_ascii=False))
    op = res.get('oldPickup', {})
    add('audio-louder-than-old-pickup', r.get('peak', 0) > (op.get('peak') or 9) * 2 and (op.get('lastLoudSec') or 9) < 0.4,
        'heirloom peak=%.4f (%.2fs) vs 기존 pickup peak=%.4f (%.2fs)' % (r.get('peak', -1), r.get('lastLoudSec', -1), op.get('peak', -1), op.get('lastLoudSec', -1)))
    add('audio-probe-errors-zero', len(errs) == 0, json.dumps(errs[:4], ensure_ascii=False)[:300])
    ctx.close(); br.close()


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    probe = {'root': ROOT, 'prefix': PREFIX}
    only = os.environ.get('HEIR_ONLY', '')
    if not os.environ.get('HEIR_SKIP_STATIC'):
        static_scan()
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    with sync_playwright() as pw:
        if only in ('', 'desktop'):
            run_desktop(pw, base, probe)
        if only in ('', 'mobile'):
            run_mobile(pw, base, probe, dsf=1, prefix='mobile')
        if only in ('', 'mobile-2x') and (only == 'mobile-2x' or os.environ.get('HEIR_WITH_2X') == '1'):
            run_mobile(pw, base, probe, dsf=2, prefix='mobile-2x')
        if only in ('', 'audio'):
            run_audio_probe(pw, base, probe)
    srv.shutdown()
    try:
        with open(PROBE_JSON, 'w', encoding='utf-8') as fh:
            json.dump({'results': RESULTS, 'probe': probe}, fh, ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write error', e)
    fails = [r for r in RESULTS if not r['ok']]
    print('\n=== %d PASS / %d FAIL ===' % (len(RESULTS) - len(fails), len(fails)), flush=True)
    for f in fails:
        print('  FAIL ' + f['name'] + ' — ' + f['detail'][:300])


if __name__ == '__main__':
    main()
