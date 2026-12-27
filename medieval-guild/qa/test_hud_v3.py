#!/usr/bin/env python3
"""1막 확정 시안 1:1 전투 HUD v3 (act1_hud_v3.css/js · hud-v3-preview.html) Playwright QA.

    python3 qa/test_hud_v3.py            (medieval-guild 폴더에서)

· 데스크톱 1440×900 · 모바일 노치 가로 844×390 (safe L/R 59px · B 21px) 두 화면을
  실제 Chromium 으로 열어 레이아웃 실측(겹침 0 · 화면/안전영역 이탈 0 · 터치영역 40px+),
  확정 시안 구조(5대 골자) · 버튼 콜백 · 상태 갱신 API · 쿨타임 · 플로팅 조이스틱을 검증하고
  스크린샷을 저장한다.

산출(기본 → /workspace/downloads):
  hud-v3-desktop.png           데스크톱 1440×900
  hud-v3-mobile-notch.png      모바일 노치 844×390 (safe L/R 59 · B 21)
  hud-v3-mobile-joystick.png   모바일 노치 — 플로팅 조이스틱이 떠오른 순간
  /workspace/work/hud_v3_qa_probe.json  실측값 전체

종료코드 0 = 전부 PASS.
"""
import argparse, functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
PAGE = '/hud-v3-preview.html'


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


MEASURE_JS = r"""() => {
  const R = (el) => { const b = el.getBoundingClientRect(); return { l:+b.left.toFixed(1), t:+b.top.toFixed(1), r:+b.right.toFixed(1), b:+b.bottom.toFixed(1), w:+b.width.toFixed(1), h:+b.height.toFixed(1), cx:+((b.left+b.right)/2).toFixed(1), cy:+((b.top+b.bottom)/2).toFixed(1) }; };
  const items = {};
  const add = (key, sel) => {
    const el = (typeof sel === 'string') ? document.querySelector(sel) : sel;
    if (!el) return null;
    const cs = getComputedStyle(el);
    const b = R(el);
    b.hidden = el.classList.contains('is-hidden') || cs.display === 'none';
    b.opacity = +parseFloat(cs.opacity).toFixed(2);
    items[key] = b;
    return el;
  };
  add('status', '.hv3-status'); add('lv', '#a1Emblem'); add('bars', '.hv3-bars'); add('barHp', '#barHp'); add('barMp', '#barMp');
  add('minimap', '#a1Minimap'); add('gold', '[data-hv3id="gold"]'); add('menu', '#a1MiniWrap');
  const menuBtns = Array.from(document.querySelectorAll('.hv3-mbtn'));
  menuBtns.forEach((el, i) => add('menu' + i, el));
  add('quest', '#a1QuestToggle');
  const slots = Array.from(document.querySelectorAll('.hv3-slot'));
  slots.forEach((el, i) => add('slot' + i, el));
  const slotRow = document.querySelector('#hv3SlotRow');
  const slotRowR = slotRow ? R(slotRow) : null;
  ['tAtk','tHeavy','tDodge','hv3-tSkill1','hv3-tSkill2','hv3-tSkill3','pBtnHp','pBtnMp','tAct'].forEach(id => add(id, '#' + id));
  add('exp', '#a1ExpBar'); add('stick', '#a1Stick'); add('ring', '#hv3ClusterRing');
  add('hv3AutoHunt', '#hv3AutoHunt');

  const menuStyle = menuBtns.map(el => { const cs = getComputedStyle(el); const img = el.querySelector('img.hv3-mbtn__img'); const ir = img ? img.getBoundingClientRect() : null; const ic = img ? getComputedStyle(img) : null;
    return { id: el.id, bg: cs.backgroundColor, bgImg: cs.backgroundImage, bw: cs.borderTopWidth, bt: cs.borderTopStyle, bcol: cs.borderTopColor,
      radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, filter: cs.filter, svgCount: el.querySelectorAll('svg').length,
      img: img ? { src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0, nw: img.naturalWidth, nh: img.naturalHeight,
        w: ir ? +ir.width.toFixed(1) : null, h: ir ? +ir.height.toFixed(1) : null, radius: ic.borderTopLeftRadius, fit: ic.objectFit, op: +parseFloat(ic.opacity).toFixed(2) } : null }; });
  const orbitIds = ['tHeavy','hv3-tSkill1','hv3-tSkill2','hv3-tSkill3','tDodge','pBtnHp','pBtnMp'];
  const orbitTexts = orbitIds.map(id => {
    const el = document.getElementById(id);
    let text = null;
    const img = el ? el.querySelector('img.hv3-cbtn__img') : null;
    if (el) { const c = el.cloneNode(true); c.querySelectorAll('.hv3-cbtn__cnt, .hv3-cbtn__cd, .hv3-cbtn__thr').forEach(n => n.remove()); text = c.textContent.trim(); }
    return { id, text, aria: el ? el.getAttribute('aria-label') : null,
      hasImg: !!img, imgSrc: img ? img.getAttribute('src') : null,
      imgOk: !!(img && img.complete && img.naturalWidth > 0),
      imgCover: img ? getComputedStyle(img).objectFit : null,
      hasSvg: !!(el && el.querySelector('svg')), hasCnt: !!(el && el.querySelector('.hv3-cbtn__cnt')) };
  });
  const atkEl = document.getElementById('tAtk');
  const atkImg = atkEl ? atkEl.querySelector('img.hv3-cbtn__img') : null;
  const atkImgInfo = atkImg ? { src: atkImg.getAttribute('src'), ok: atkImg.complete && atkImg.naturalWidth > 0, cover: getComputedStyle(atkImg).objectFit } : null;
  const grpEls = Array.from(document.querySelectorAll('#hv3SlotRow .hv3-slotgrp'));
  const groups = grpEls.map(g => { const r = R(g); const lab = g.querySelector('.hv3-slotgrp__label'); const au = g.querySelector('.hv3-slotgrp__auto');
    return { key: g.getAttribute('data-group'), label: lab ? lab.textContent.trim() : '', auto: g.classList.contains('is-auto'),
      autoBadgeShown: au ? +parseFloat(getComputedStyle(au).opacity).toFixed(2) : null,
      visibleSlots: g.querySelectorAll('.hv3-slot').length, l: r.l, r: r.r, cx: r.cx, w: r.w }; });
  const seps = Array.from(document.querySelectorAll('#hv3SlotRow .hv3-slotsep')).map(s => { const r = R(s); return { w: r.w, h: r.h, l: r.l, r: r.r }; });
  const slotEls = Array.from(document.querySelectorAll('#hv3SlotRow .hv3-slot'));
  const visSlots = slotEls.filter(s => !s.classList.contains('is-hidden')).length;
  const potInfo = ['pBtnHp','pBtnMp'].map(id => { const e = document.getElementById(id); const th = e ? e.querySelector('.hv3-cbtn__thr') : null;
    return { id, auto: !!(e && e.classList.contains('hv3-auto')), thr: th ? (th.getAttribute('data-val') || '') : null, thrOp: th ? +parseFloat(getComputedStyle(th).opacity).toFixed(2) : null,
      autoAfter: e ? getComputedStyle(e, '::after').content : null }; });
  const atk = document.getElementById('tAtk');
  const orbitRaw = ['hv3-tSkill3','hv3-tSkill2','tHeavy','hv3-tSkill1','tDodge','tAct'].map(id => { const e = document.getElementById(id);
    return { id, deg: e ? e.getAttribute('data-deg') : null, orbitR: e ? e.getAttribute('data-orbit-r') : null, placement: e ? e.getAttribute('data-placement') : null }; });
  const atkCs = atk ? getComputedStyle(atk) : null;
  const atkInfo = atk ? { cls: atk.className, border: atkCs.borderTopColor, shadow: atkCs.boxShadow, bg: atkCs.backgroundImage } : null;
  const lvEl = document.getElementById('a1Emblem');
  const lvFrame = lvEl ? lvEl.querySelector('.hv3-lv__frame') : null;
  const lvText = document.getElementById('a1LvBadge');
  const hpValEl = document.getElementById('hv3HpVal'), mpValEl = document.getElementById('hv3MpVal');
  const miniLabel = document.querySelector('.hv3-mini-label');
  const lvCs = lvEl ? getComputedStyle(lvEl) : null;
  const porEl = document.getElementById('a1PortraitImg');
  const mmEl = document.getElementById('a1Minimap'); const mmCs = mmEl ? getComputedStyle(mmEl) : null;
  const mmR = mmEl ? R(mmEl) : null;
  let mmPixA = null;
  try { const cv = document.getElementById('a1MinimapCv'); const cx = cv.getContext('2d'); const d8 = cx.getImageData(6, 6, 1, 1).data; mmPixA = d8[3]; } catch (e) {}
  const topLeft = {
    oct: lvFrame ? getComputedStyle(lvFrame).clipPath : null,
    frameClip: lvFrame ? getComputedStyle(lvFrame).clipPath : null,
    frameRadius: lvFrame ? getComputedStyle(lvFrame).borderTopLeftRadius : null,
    lvRadius: lvCs ? lvCs.borderTopLeftRadius : null,
    lvD: lvEl ? +R(lvEl).w.toFixed(1) : null,
    rivets: lvEl ? lvEl.querySelectorAll('.hv3-lv__rivet').length : 0,
    lvText: lvText ? lvText.textContent : null,
    lvTextRect: lvText ? R(lvText) : null,
    portraitTransform: porEl ? getComputedStyle(porEl).transform : null,
    portraitRadius: porEl ? getComputedStyle(porEl).borderTopLeftRadius : null,
    hpVal: hpValEl ? hpValEl.textContent : null, mpVal: mpValEl ? mpValEl.textContent : null,
    hpValSize: hpValEl ? +parseFloat(getComputedStyle(hpValEl).fontSize).toFixed(1) : null,
    hpIco: !!(document.querySelector('#barHp .hv3-bar__ico svg')), mpIco: !!(document.querySelector('#barMp .hv3-bar__ico svg')),
    ticks: document.querySelectorAll('.hv3-bar__ticks').length,
    cmpCount: document.querySelectorAll('.hv3-mini-cmp').length,
    cmp: Array.from(document.querySelectorAll('.hv3-mini-cmp')).map(e => e.textContent.trim()),
    miniLabel: miniLabel ? miniLabel.textContent.trim() : null,
    mmTag: mmEl ? mmEl.tagName : null,
    mmRadius: mmCs ? mmCs.borderTopLeftRadius : null,
    mmRadiusPct: (mmCs && mmR && mmR.w > 0) ? +(parseFloat(mmCs.borderTopLeftRadius) / mmR.w * 100).toFixed(1) : null,
    mmBorderW: mmCs ? parseFloat(mmCs.borderTopWidth) : null,
    mmPointer: mmCs ? mmCs.pointerEvents : null,
    mmPixAlpha: mmPixA,
    ultFrame: (() => { const u = document.getElementById('hv3-tSkill3'); const f = u ? u.querySelector('svg.hv3-ultframe') : null;
      return f ? { exists: true, pts: f.querySelectorAll('g.hv3-ultframe__pts path').length, rings: f.querySelectorAll('circle').length,
        diamonds4: (() => { const pts = f.querySelectorAll('g.hv3-ultframe__pts path'); if (pts.length !== 4) return false;
          const bb = Array.from(pts).map(p => p.getBBox()); const hasTop = bb.some(b => b.y < 2), hasBot = bb.some(b => b.y + b.height > 98), hasL = bb.some(b => b.x < 2), hasR = bb.some(b => b.x + b.width > 98);
          return hasTop && hasBot && hasL && hasR; })() } : { exists: false, pts: 0, rings: 0, diamonds4: false }; })(),
    ultAura: !!document.querySelector('#hv3-tSkill3 .hv3-ult-aura'),
    ultEmber: !!document.querySelector('#hv3-tSkill3 .hv3-ult-ember'),
    autoMedal: (() => { const a = document.getElementById('hv3AutoHunt'); const svg = a ? a.querySelector('svg.hv3-autohunt__medal') : null;
      return { hasSvg: !!svg, arrows: svg ? svg.querySelectorAll('g.hv3-autohunt__arrows path').length : 0, heads: svg ? svg.querySelectorAll('g.hv3-autohunt__heads polygon').length : 0,
        studs: svg ? svg.querySelectorAll('g:not(.hv3-autohunt__arrows):not(.hv3-autohunt__heads) path').length : 0, hasDot: !!(a && a.querySelector('.hv3-autohunt__dot')) }; })()
  };
  const m = (window.__hud && window.__hud.getMetrics) ? window.__hud.getMetrics() : null;
  const st = document.getElementById('a1Stick'); const stCs = st ? getComputedStyle(st) : null;
  const expCs = document.getElementById('a1ExpBar') ? getComputedStyle(document.getElementById('a1ExpBar')) : null;
  return {
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    metrics: m ? { desk: m.desk, u: +m.u.toFixed(3), atk: m.atk, skill: m.skill, orbitR: m.orbitR, clusterInset: m.clusterInset, atkCx: Math.round(m.atkCx), atkCy: Math.round(m.atkCy), lvD: m.lvD, mmSize: m.mmSize, barW: m.barW, menuBtn: m.menuBtn, slotSize: m.slotSize, joyBase: m.joyBase, safe: m.safe } : null,
    items, slotRow: slotRowR, menuStyle, orbitTexts, atkInfo, atkImg: atkImgInfo, groups, seps, visSlots, totalSlots: slotEls.length, potInfo, topLeft, orbitRaw,
    menuCount: menuBtns.length, slotCount: slots.length,
    texts: {
      lv: document.getElementById('a1LvBadge').textContent,
      gold: document.getElementById('a1Gold').textContent,
      qCnt: document.getElementById('a1QCnt').textContent,
      qCur: document.getElementById('a1QCur').textContent,
      expHiddenLabel: document.getElementById('txtExp').textContent,
      expVisibleText: (document.getElementById('a1ExpBar').innerText || '').trim()
    },
    stick: { cls: st ? st.className : null, opacity: stCs ? +parseFloat(stCs.opacity).toFixed(2) : null, on: !!(st && st.classList.contains('is-on')) },
    expStyle: expCs ? { bottom: expCs.bottom, height: expCs.height } : null,
    overflow: { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight }
  };
}"""


def overlap(a, b):
    ix = min(a['r'], b['r']) - max(a['l'], b['l'])
    iy = min(a['b'], b['b']) - max(a['t'], b['t'])
    return (ix, iy) if (ix > 1.5 and iy > 1.5) else None


def run_suite(pg, base, w, h, mobile, safe, fails, out):
    """한 화면(데스크톱/모바일) 검증 + 캡처."""
    pg.goto(base + PAGE, wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function('() => window.__hudV3Ready === true', timeout=20000)
    # #72 원형 초상화 메달 검증 — 실게임과 같은 초상화(전사 남)를 넣어 얼굴 확대 크롭·하단 Lv.1 배지까지 실측
    pg.evaluate("() => window.__hud.setPortrait('./assets/portraits/act1-hero-warrior-m.jpg')")
    pg.wait_for_function("() => { const i = document.getElementById('a1PortraitImg'); return i && i.complete && i.naturalWidth > 0; }", timeout=10000)
    pg.wait_for_timeout(220)
    if mobile:
        # 실기기 safe-area 와 동일한 CSS 변수(노치 L/R 59 · 홈바 B 21)를 주입하고 재배치
        pg.evaluate("(s) => { const r = document.documentElement.style; r.setProperty('--safe-left', s.l + 'px'); r.setProperty('--safe-right', s.r + 'px'); r.setProperty('--safe-bottom', s.b + 'px'); r.setProperty('--safe-top', s.t + 'px'); window.__hud.layout(); }", safe)
        pg.wait_for_timeout(220)
    name = 'mobile' if mobile else 'desktop'
    shot = os.path.join(DOWNLOADS, 'hud-v3-mobile-notch.png' if mobile else 'hud-v3-desktop.png')
    pg.screenshot(path=shot, timeout=60000)
    m = pg.evaluate(MEASURE_JS)
    out[name] = {'path': shot, 'measure': m}
    if mobile:
        # 2026-12-28 확정 — 우하단 공격 스킬 호(4개·orbitR = atk/2 + skill/2 + 14px) + 분리된 회피·AUTO 확대 크롭(2× 실측 캡처에서)
        try:
            from PIL import Image as _Im
            _im = _Im.open(shot); _d = _im.width / 844.0
            _mt = (m.get('metrics') or {})
            _x0 = int(max(0, (m['items']['hv3AutoHunt']['l'] if 'hv3AutoHunt' in m['items'] else 560) - 14) * _d)
            _y0 = int(max(0, (m['items']['tAtk']['t'] - (m['items']['tAtk']['w'] / 2) - 52)) * _d)
            _c = _im.crop((_x0, _y0, _im.width, _im.height))
            _c = _c.resize((int(_c.width * 1.5), int(_c.height * 1.5)), _Im.LANCZOS)
            _c.save(os.path.join(DOWNLOADS, 'act1-hud-polish-fan-crop.png'))
        except Exception as _e:
            fails.append('[mobile] fan crop: %s' % _e)

    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (name, msg))

    it = m['items']
    sL, sR, sB = (safe['l'], safe['r'], safe['b']) if mobile else (0, 0, 0)

    # ── 0. 오류/넘침 ──
    chk(len(out[name].get('errors', [])) == 0, '콘솔/페이지 오류: %s' % out[name].get('errors'))
    chk(m['overflow']['sw'] <= w + 1 and m['overflow']['sh'] <= h + 1, '문서 스크롤 넘침 %s' % (m['overflow'],))

    # ── 1. 터치 영역 40px+ (보이는 버튼 전부) ──
    btn_ids = ['menu0', 'menu1', 'menu2', 'menu3', 'tAtk', 'tHeavy', 'tDodge', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'pBtnHp', 'pBtnMp']
    tgt = []
    for k in btn_ids:
        b = it.get(k)
        chk(b is not None and not b['hidden'], '%s 없음/숨김' % k)
        if not b: continue
        mn = min(b['w'], b['h'])
        tgt.append((k, round(mn, 1)))
        # 2026-12-27 디자인 확정 — 물약 1·2 는 옆 퀵슬롯 칸(34px)과 균형 높이로 축소(36px) → 최소 34px
        min_touch = 34 if k in ('pBtnHp', 'pBtnMp') else 40
        chk(b['w'] >= min_touch and b['h'] >= min_touch, '%s 터치 영역 < %dpx (%.1f×%.1f)' % (k, min_touch, b['w'], b['h']))
    chk(it['quest']['h'] >= 28 and it['quest']['w'] >= 40, '퀘스트 스트립 크기 %s×%s' % (it['quest']['w'], it['quest']['h']))
    chk(it['tAct']['hidden'], 'tAct(상호작용)는 기본 숨김')
    out[name]['touchTargets'] = tgt

    # ── 2. 겹침 0 ──
    #    ④ 원형 버튼들은 사각 바운딩박스가 아니라 원(반지름) 기준으로 간격을 잰다.
    import math
    cluster_ids = ['tAtk', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge', 'pBtnHp', 'pBtnMp']
    keys = ['lv', 'minimap', 'gold', 'menu0', 'menu1', 'menu2', 'menu3', 'quest',
            'slot0', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7',
            'tAtk', 'tHeavy', 'tDodge', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'pBtnHp', 'pBtnMp', 'hv3AutoHunt', 'exp']
    overlaps = []
    for i in range(len(keys)):
        a = it.get(keys[i])
        if not a or a['hidden']: continue
        for j in range(i + 1, len(keys)):
            b = it.get(keys[j])
            if not b or b['hidden']: continue
            if keys[i] in cluster_ids and keys[j] in cluster_ids:
                continue  # 원 간격 검사로 대체
            ov = overlap(a, b)
            if ov: overlaps.append('%s~%s:%.1fx%.1f' % (keys[i], keys[j], ov[0], ov[1]))
    # 원형 버튼 쌍 전부 — 중심 거리 − (r1+r2) ≥ 3px
    circle_gaps = []
    for i in range(len(cluster_ids)):
        a = it[cluster_ids[i]]
        if a['hidden']: continue
        for j in range(i + 1, len(cluster_ids)):
            b = it[cluster_ids[j]]
            if b['hidden']: continue
            d = math.hypot(a['cx'] - b['cx'], a['cy'] - b['cy'])
            gap = d - (a['w'] / 2 + b['w'] / 2)
            circle_gaps.append({'a': cluster_ids[i], 'b': cluster_ids[j], 'gap': round(gap, 1)})
            if gap < 3.0:
                overlaps.append('circle %s~%s gap %.1f' % (cluster_ids[i], cluster_ids[j], gap))
    out[name]['circleGaps'] = circle_gaps
    out[name]['overlaps'] = overlaps
    chk(len(overlaps) == 0, 'HUD 겹침 %d건: %s' % (len(overlaps), overlaps[:8]))

    # ── 3. 화면/안전영역 이탈 0 ──
    oov = []
    for k in keys:
        b = it.get(k)
        if not b or b['hidden']: continue
        if k == 'exp':
            continue  # EXP 바는 맨 아래 끝 전체 폭(별도 검사)
        if b['l'] < sL - 0.6 or b['r'] > w - sR + 0.6 or b['t'] < -0.6 or b['b'] > h - sB + 0.6:
            oov.append('%s:[%.1f,%.1f,%.1f,%.1f]' % (k, b['l'], b['t'], b['r'], b['b']))
    out[name]['outOfSafe'] = oov
    chk(len(oov) == 0, '안전영역/화면 이탈 %d건: %s' % (len(oov), oov[:8]))

    # EXP 바 — 맨 아래 끝 1줄 금색 (홈바 safe-area 위)
    e = it['exp']
    chk(abs(e['l']) <= 0.6 and abs(e['r'] - w) <= 0.6, 'EXP 바 전체 폭 아님 (%.1f~%.1f / vw %d)' % (e['l'], e['r'], w))
    chk(e['h'] <= 4.6, 'EXP 바 두께 %.1fpx (>4.6)' % e['h'])
    chk(abs(e['b'] - (h - sB)) <= 0.8, 'EXP 바 bottom %.1f ≠ vh-sB %.1f' % (e['b'], h - sB))

    # ── 4. 확정 시안 5대 골자 구조 ──
    # ① 좌상단: Lv 메달리온 + HP/MP 바 → 바로 아래 사각 미니맵
    st = it['lv']; bhp = it['barHp']; bmp = it['barMp']; mm = it['minimap']
    chk(st['l'] < sL + 80 and st['t'] < 60, 'Lv 메달리온이 좌상단 아님 (%s,%s)' % (st['l'], st['t']))
    chk(bhp['l'] <= st['r'] + 2 and bhp['t'] < st['cy'] and bmp['t'] > bhp['b'] - 0.5, 'HP/MP 바가 메달리온 오른쪽 위·아래 배치가 아님')
    chk(abs(mm['w'] - mm['h']) <= 1.0, '미니맵 정사각 아님 %.1f×%.1f' % (mm['w'], mm['h']))
    chk(mm['t'] >= it['bars']['b'] - 0.5 and mm['t'] >= st['b'] + 4, '미니맵이 HP/MP 바 바로 아래가 아님 (gap %.1f)' % (mm['t'] - st['b']))
    chk(abs(mm['l'] - st['l']) <= 2.0, '미니맵 좌측 정렬 아님 (%.1f vs %.1f)' % (mm['l'], st['l']))
    chk(mm['b'] <= h - sB, '미니맵 세로 이탈')
    # ①-2 #72 좌상단 통일 — 원형 앤틱 골드 초상화 메달(기존보다 +15~20% 확대 · 얼굴 확대 크롭) + 하단 Lv.1 배지 + 루비/사파이어 바
    tl = m['topLeft']
    chk(tl['frameClip'] in ('none', None), '#72 초상화 프레임이 원형이 아님(팔각 clip-path 잔존): %s' % (tl['frameClip'],))
    chk(tl['lvRadius'] == '50%' and tl['frameRadius'] == '50%', '#72 초상화 메달 원형 아님 radius %s / %s' % (tl['lvRadius'], tl['frameRadius']))
    chk(tl['rivets'] == 4, '초상화 다이아몬드 징 %s개 (4 기대)' % tl['rivets'])
    lv_min = 62 if not mobile else 46
    chk(tl['lvD'] is not None and tl['lvD'] >= lv_min, '#72 초상화 메달 %.1fpx (< %d — 기존보다 15~20%% 확대 기대)' % (tl['lvD'] or 0, lv_min))
    chk(tl['portraitRadius'] == '50%', '#72 초상화 이미지 원형 아님 %s' % tl['portraitRadius'])
    chk(tl['portraitTransform'] not in (None, 'none', 'matrix(1, 0, 0, 1, 0, 0)'), '#72 초상화 확대 크롭(scale) 없음: %s' % (tl['portraitTransform'],))
    chk(tl['lvText'] == 'Lv.1', 'Lv 배지 텍스트 %r' % (tl['lvText'],))
    chk(tl['lvTextRect'] is not None and tl['lvTextRect']['t'] >= it['lv']['b'] - it['lv']['h'] * 0.35 and tl['lvTextRect']['b'] > it['lv']['b'] - 1, '#72 Lv.1 배지가 메달 하단에 걸쳐 있지 않음 %s vs lv.b %.1f' % (tl['lvTextRect'], it['lv']['b']))
    chk(tl['lvTextRect']['b'] <= mm['t'] - 1, '#72 Lv.1 배지가 미니맵과 겹침/붙음 badge.b %.1f mm.t %.1f' % (tl['lvTextRect']['b'], mm['t']))
    gap_badge_mm = mm['t'] - tl['lvTextRect']['b']
    chk(2.0 <= gap_badge_mm <= 22.0, '#72 Lv.1 배지 ↔ 미니맵 세로 간격 %.1fpx (2~22 기대)' % gap_badge_mm)
    chk(tl['hpVal'] == '100/100' and tl['mpVal'] == '60/60', 'HP/MP 수치 표시 %s / %s' % (tl['hpVal'], tl['mpVal']))
    chk(tl['hpValSize'] and tl['hpValSize'] >= 8, 'HP 수치 글자 크기 %s' % tl['hpValSize'])
    chk(tl['hpIco'] and tl['mpIco'] and tl['ticks'] == 2, 'HP/MP 아이콘·눈금 %s %s %s' % (tl['hpIco'], tl['mpIco'], tl['ticks']))
    # ①-3 #71 반투명 미니맵 — 둥근 네모 · 얇은 경계선 · N/E/S/W 0 · 터치 가능(전체 지도)
    chk(tl['cmpCount'] == 0 and tl['cmp'] == [], '#71 N/E/S/W 나침반 알약 잔존 %d개 %s' % (tl['cmpCount'], tl['cmp']))
    chk(tl['miniLabel'] is None, '#71 미니맵 라벨 잔존 %r' % (tl['miniLabel'],))
    chk(tl['mmRadiusPct'] is not None and 8.0 <= tl['mmRadiusPct'] <= 26.0, '#71 미니맵 둥근 네모 반경 %.1f%%' % (tl['mmRadiusPct'] or 0))
    chk(tl['mmBorderW'] is not None and tl['mmBorderW'] <= 1.05, '#71 미니맵 경계선 두께 %.2fpx (얇은 1px 기대)' % (tl['mmBorderW'] or 0))
    chk(tl['mmPixAlpha'] is not None and 40 <= tl['mmPixAlpha'] <= 190, '#71 미니맵 반투명 아님 — 캔버스 픽셀 알파 %s (40~190 기대)' % tl['mmPixAlpha'])
    chk(tl['mmPointer'] == 'auto', '#71 미니맵 터치 불가 pointer-events %s' % tl['mmPointer'])
    out[name]['minimapStyle'] = {k: tl[k] for k in ('mmRadiusPct', 'mmBorderW', 'mmPixAlpha', 'mmPointer', 'lvD', 'lvTextRect')}
    # ② 상단 중앙 골드 뱃지
    g = it['gold']
    chk(abs(g['cx'] - w / 2) <= 2.0, '골드 뱃지 중앙 정렬 아님 (cx %.1f / %.1f)' % (g['cx'], w / 2))
    chk(g['t'] < 60, '골드 뱃지가 상단이 아님 (t %.1f)' % g['t'])
    chk(m['texts']['gold'] == '23' and m['texts']['lv'] == 'Lv.1', '초기 텍스트 %s / %s' % (m['texts']['gold'], m['texts']['lv']))
    # ③ 우상단 실사 3D 앤틱 골드 메달리온 4종 (assets/icons/hud/hud-*.png 256×256 투명 RGBA) + 바로 아래 퀘스트 1줄
    menuWant = {'a1BagBtn': 'hud-bag.png', 'a1MenuRank': 'hud-helm.png', 'a1MenuQuests': 'hud-codex.png', 'a1MenuSettings': 'hud-menu.png'}
    chk(m['menuCount'] == 4, '우상단 아이콘 %d개 (4 기대)' % m['menuCount'])
    for ms in m['menuStyle']:
        im = ms.get('img')
        chk(im is not None and im['ok'] and im['nw'] == 256 and im['nh'] == 256, '상단 메달리온 PNG 256×256 로드 실패: %s' % (im,))
        chk(im is not None and ('/assets/icons/hud/' + menuWant.get(ms['id'], '?')) in (im['src'] or ''), '상단 메달리온 PNG 경로 %s (기대 %s)' % (im and im['src'], menuWant.get(ms['id'])))
        chk(im is not None and im['fit'] == 'contain' and im['radius'] == '50%' and im['op'] >= 0.99, '상단 메달리온 img 규격 %s' % (im,))
        chk(ms['bw'] == '0px' and ms['bgImg'] == 'none' and ms['shadow'] == 'none' and ms['svgCount'] == 0, '중복 테두리/배경/SVG 잔존: %s' % ({k: ms[k] for k in ('bw', 'bgImg', 'shadow', 'svgCount')},))
        chk(ms['radius'] == '50%' and 'drop-shadow' in (ms['filter'] or ''), '메달리온 버튼 원형/그림자 %s / %s' % (ms['radius'], ms['filter'][:60]))
        bi = it.get('menu' + str(m['menuStyle'].index(ms)))
        chk(im is not None and bi is not None and abs(im['w'] - bi['w']) <= 1.0 and abs(im['h'] - bi['h']) <= 1.0, '메달리온 img 가 버튼을 꽉 채우지 않음 %s vs %s' % ((im and im['w']), bi and bi['w']))
    mb = [it['menu0'], it['menu1'], it['menu2'], it['menu3']]
    chk(all(mb[i]['r'] <= mb[i + 1]['l'] + 0.5 for i in range(3)), '메뉴 아이콘 가로 순서/간격 겹침')
    chk(abs(mb[3]['r'] - (w - sR)) <= 32, '메뉴 우측 정렬 이탈 (%.1f vs %.1f)' % (mb[3]['r'], w - sR))
    q = it['quest']
    chk(abs(q['r'] - (w - sR)) <= 1.0, '퀘스트 스트립 우측 끝 정렬 아님 (%.1f vs %.1f)' % (q['r'], w - sR))
    chk(q['t'] >= mb[0]['b'] - 0.5, '퀘스트 스트립이 아이콘 바로 아래가 아님 (q.t %.1f / menu.b %.1f)' % (q['t'], mb[0]['b']))
    chk(m['texts']['qCnt'] == '1/4' and m['texts']['qCur'] == '촌장님의 편지', '퀘스트 1줄 텍스트 %s %s' % (m['texts']['qCnt'], m['texts']['qCur']))
    # ④ 우하단 전투 클러스터 — 파란 발광 링 공격 + 원형 7버튼(아이콘만)
    atk = it['tAtk']; mt = m['metrics']
    chk('hv3-cbtn--atk' in (m['atkInfo']['cls'] or ''), '공격 버튼 클래스 아님')
    chk('160, 222, 255' in (m['atkInfo']['border'] or '') or '112, 192, 255' in (m['atkInfo']['shadow'] or ''), '공격 버튼 파란 발광 링 색이 아님: %s / %s' % (m['atkInfo']['border'], m['atkInfo']['shadow'][:90]))
    chk(atk['w'] >= (64 if mobile else 84), '공격 버튼 크기 %.1f (< %d)' % (atk['w'], 64 if mobile else 84))
    for ot in m['orbitTexts']:
        chk(ot['text'] == '', '%s 버튼에 글자가 남음: %r' % (ot['id'], ot['text']))
        chk(ot['hasImg'] and ot['imgOk'], '%s 컬러 PNG 아이콘 없음/깨짐: %s' % (ot['id'], ot['imgSrc']))
        # 스킬 아이콘 = 저장소 PNG(스킬/무기 glb 실사 아이콘 모두 허용 — 필살기 《등불 각성기》는 relic-lantern PNG)
        chk(('/assets/skills/' in (ot['imgSrc'] or '')) or ('/assets/icons/glb/' in (ot['imgSrc'] or '')), '%s 아이콘이 저장소 PNG 아님: %s' % (ot['id'], ot['imgSrc']))
        chk(ot['imgCover'] == 'cover', '%s 아이콘 object-fit %s (cover 기대)' % (ot['id'], ot['imgCover']))
        if ot['id'] != 'hv3-tSkill3':
            chk(not ot['hasSvg'], '%s 에 구형 라인 SVG 잔존' % ot['id'])
        else:
            chk(ot['hasSvg'], '#68 필살기 등불 전용 프레임 SVG 없음')
        chk(ot['aria'], '%s 버튼 aria-label 없음' % ot['id'])
        if ot['id'] == 'pBtnHp' or ot['id'] == 'pBtnMp':
            chk(ot['hasCnt'], '%s 물약 수 뱃지 없음' % ot['id'])
    chk(m['atkImg'] and m['atkImg']['ok'] and '/assets/skills/basic_attack.png' in (m['atkImg']['src'] or ''), '기본 공격 컬러 PNG 아님: %s' % (m['atkImg'],))
    # ① 공격 스킬 호 — 2026-12-28 확정: 4개만(82°·124°·166°·208° · 42° 등간격) · orbitR = atk/2 + skill/2 + 14px
    #    → 공격↔스킬 외곽 간격 14~22px · 4개 모두 같은 반지름(오차 ≤ 0.5px) · 서로 겹침 0
    fan_ids = ['hv3-tSkill3', 'hv3-tSkill2', 'tHeavy', 'hv3-tSkill1']
    fan_degs = [82, 124, 166, 208]
    fan_r = []
    for oid, want_deg in zip(fan_ids, fan_degs):
        o = it[oid]
        chk(not o['hidden'], '%s 숨김' % oid)
        d = math.hypot(o['cx'] - atk['cx'], o['cy'] - atk['cy'])
        fan_r.append(d)
        gap = d - (atk['w'] / 2 + o['w'] / 2)
        chk(13.5 <= gap <= 22.5, '%s ↔ 공격 외곽 간격 %.2fpx (14~22 기대)' % (oid, gap))
        ang = math.degrees(math.atan2(atk['cy'] - o['cy'], o['cx'] - atk['cx'])) % 360
        chk(abs(ang - want_deg) <= 0.6, '%s 각도 %.1f° (%.0f° 기대)' % (oid, ang, want_deg))
    r_avg = sum(fan_r) / len(fan_r)
    chk(max(abs(r - r_avg) for r in fan_r) <= 0.5, '부채꼴 4개 반지름 오차 >0.5px: %s' % [round(r, 2) for r in fan_r])
    chk(abs(r_avg - mt['orbitR']) <= 0.5, 'orbitR 실측 %.2f ≠ metrics %s' % (r_avg, mt['orbitR']))
    want_orbit = math.ceil(atk['w'] / 2 + it['tHeavy']['w'] / 2 + 14 * (1.071 if not mobile else 1.0) - 0.01)
    chk(abs(mt['orbitR'] - want_orbit) <= 1, 'orbitR %s (atk/2+skill/2+14 = %s 기대)' % (mt['orbitR'], want_orbit))
    for i in range(len(fan_ids)):
        for j in range(i + 1, len(fan_ids)):
            a = it[fan_ids[i]]; b = it[fan_ids[j]]
            gap = math.hypot(a['cx'] - b['cx'], a['cy'] - b['cy']) - (a['w'] / 2 + b['w'] / 2)
            chk(gap >= 5.0, '스킬 부채꼴 간격 %s~%s %.1fpx (<5)' % (fan_ids[i], fan_ids[j], gap))
    out[name]['fanRadii'] = [round(r, 2) for r in fan_r]
    out[name]['orbitRaw'] = m['orbitRaw']
    # ①-2 #52 회피 — 호에서 완전히 분리된 단독 버튼(하단 슬롯 줄 오른쪽 · AUTO 와 나란히) · AUTO 는 그 왼쪽
    sr0 = m['slotRow']
    dod = it['tDodge']; aut = it['hv3AutoHunt']
    chk(not dod['hidden'] and not aut['hidden'], '회피/AUTO 숨김')
    chk(m['orbitRaw'][4]['placement'] == 'standalone-bottom' and m['orbitRaw'][4]['deg'] is None, '회피 버튼이 호 좌표(data-deg)에 남아 있음: %s' % (m['orbitRaw'][4],))
    d_atk = math.hypot(dod['cx'] - atk['cx'], dod['cy'] - atk['cy']) - (atk['w'] / 2 + dod['w'] / 2)
    chk(d_atk >= 40.0, '회피 ↔ 공격 버튼 간격 %.1fpx (호에서 분리된 단독 버튼 기대 ≥40)' % d_atk)
    d_fan = min(math.hypot(dod['cx'] - it[fid]['cx'], dod['cy'] - it[fid]['cy']) - (dod['w'] / 2 + it[fid]['w'] / 2) for fid in fan_ids)
    chk(d_fan >= 6.0, '회피 ↔ 공격 스킬 호 간격 %.1fpx (<6)' % d_fan)
    chk(abs(dod['b'] - sr0['b']) <= 1.0, '회피가 하단 슬롯 줄 기준선과 정렬 아님 (%.1f vs %.1f)' % (dod['b'], sr0['b']))
    chk(abs(aut['b'] - sr0['b']) <= 1.0, 'AUTO 가 하단 슬롯 줄 기준선과 정렬 아님 (%.1f vs %.1f)' % (aut['b'], sr0['b']))
    gap_slot_auto = aut['l'] - sr0['r']
    chk(8.0 <= gap_slot_auto <= 20.0, '퀵슬롯 줄 ↔ AUTO 간격 %.1fpx (8~20 기대)' % gap_slot_auto)
    gap_auto_dodge = dod['l'] - aut['r']
    chk(6.0 <= gap_auto_dodge <= 18.0, 'AUTO ↔ 회피 간격 %.1fpx (6~18 기대)' % gap_auto_dodge)
    chk(dod['w'] >= 40 and aut['w'] >= 32, '회피 %s / AUTO %s 크기 부족' % (dod['w'], aut['w']))
    # #69 AUTO 메달리온 — 회피/스킬보다 15~20% 아담
    auto_ratio = aut['w'] / dod['w']
    chk(0.78 <= auto_ratio <= 0.88, '#69 AUTO 크기 비 %.3f (회피/스킬 대비 15~20%% 작아야 — 0.78~0.88)' % auto_ratio)
    am = m['topLeft']['autoMedal']
    chk(am['hasSvg'] and am['arrows'] == 2 and am['heads'] == 2 and am['studs'] == 4, '#69 AUTO 앤틱 브론즈 메달 SVG(화살표 2·촉 2·징 4) 아님: %s' % (am,))
    chk(not am['hasDot'], '#69 AUTO 평면 회색 점(.hv3-autohunt__dot) 잔존')
    out[name]['standalone'] = {'dodgeAtkGap': round(d_atk, 1), 'dodgeFanGap': round(d_fan, 1), 'slotAutoGap': round(gap_slot_auto, 1), 'autoDodgeGap': round(gap_auto_dodge, 1), 'autoRatio': round(auto_ratio, 3)}
    # ② 물약 2개 — 부채꼴 밖 독립 트랙(퀵슬롯 줄 바로 왼쪽 · 하단 정렬)
    sr0 = m['slotRow']
    for pid in ('pBtnHp', 'pBtnMp'):
        o = it[pid]
        chk(not o['hidden'], '%s 숨김' % pid)
        d = math.hypot(o['cx'] - atk['cx'], o['cy'] - atk['cy'])
        chk(d > m['metrics']['orbitR'] + 40, '%s 가 아직 스킬 부채꼴 반경 안(%0.1fpx)' % (pid, d))
        chk(abs(o['b'] - sr0['b']) <= 1.5, '%s 하단 정렬 아님 (%.1f vs %.1f)' % (pid, o['b'], sr0['b']))
    gap_row = sr0['l'] - it['pBtnHp']['r']
    chk(8.0 <= gap_row <= 24.0, 'HP 물약 ↔ 퀵슬롯 줄 간격 %.1fpx (8~24 기대)' % gap_row)
    gap_pot = it['pBtnHp']['l'] - it['pBtnMp']['r']
    chk(gap_pot >= 6.0, 'HP↔MP 물약 간격 %.1fpx (<6)' % gap_pot)
    chk(it['pBtnHp']['w'] >= 34 and it['pBtnMp']['w'] >= 34, '물약 버튼 34px 미만')
    # ③ 물약 자동 먹기 기본값 ON + 35% 임계 라벨 힌트
    for pi in m['potInfo']:
        chk(pi['auto'], '%s hv3-auto 금색 링 기본 OFF' % pi['id'])
        chk(pi['thr'] == '35%', '%s 임계 라벨 %s (35%% 기대)' % (pi['id'], pi['thr']))
        chk(pi['thrOp'] >= 0.9, '%s 35%% 라벨 미표시 opacity %s' % (pi['id'], pi['thrOp']))
    # ④ 하단 중앙 퀵슬롯 — 용도별 3그룹 × 2칸 (요리 · 비약 · 탐험) + 숨김 2칸
    chk(m['totalSlots'] == 8 and m['visSlots'] == 6, '퀵슬롯 표시 %s / 전체 %s (6 / 8 기대)' % (m['visSlots'], m['totalSlots']))
    chk(len(m['groups']) == 3, '퀵슬롯 그룹 %d (3 기대)' % len(m['groups']))
    chk([g['key'] for g in m['groups']] == ['cook', 'elixir', 'explore'], '퀵슬롯 그룹 순서 %s' % [g['key'] for g in m['groups']])
    for grp, want in zip(m['groups'], ('요리', '비약', '탐험')):
        chk(want in grp['label'], '그룹 라벨 %s (기대 %s)' % (grp['label'], want))
        chk(grp['visibleSlots'] == 2, '%s 그룹 칸 수 %d' % (grp['key'], grp['visibleSlots']))
        chk(not grp['auto'], '%s 그룹 자동 먹기 기본 OFF 아님' % grp['key'])
    chk(len(m['seps']) == 2 and all(s['w'] >= 0.5 and s['w'] <= 2.5 and s['h'] >= 20 for s in m['seps']), '그룹 구분 헤어라인 %s' % (m['seps'],))
    chk(m['groups'][0]['r'] < m['seps'][0]['l'] and m['seps'][0]['r'] < m['groups'][1]['l'] and m['groups'][1]['r'] < m['seps'][1]['l'] and m['seps'][1]['r'] < m['groups'][2]['l'], '그룹↔구분선 순서 겹침 %s' % (m['groups'],))
    # ⑤ 하단 퀵슬롯 6칸 표시(+숨김 2) + EXP 바 + 숨은 조이스틱
    chk(m['slotCount'] == 8, '퀵슬롯 %d칸 (8 기대)' % m['slotCount'])
    sr = m['slotRow']
    chk(abs(sr['cx'] - w / 2) <= 2.0, '퀵슬롯 줄 중앙 정렬 아님 (cx %.1f / %.1f)' % (sr['cx'], w / 2))
    for i in range(8):
        sl = it['slot%d' % i]
        chk(abs(sl['w'] - sl['h']) <= 0.6, '퀵슬롯 %d 정사각 아님' % i)
    chk(m['stick']['opacity'] == 0 and not m['stick']['on'], '플로팅 조이스틱이 기본에 보임: %s' % (m['stick'],))

    # 데스크톱 시안 비율 추가 확인 (1440×900 상대 위치)
    if not mobile:
        chk(mm['w'] >= 120, '데스크톱 미니맵 크기 %.1f (<120)' % mm['w'])
        chk(atk['w'] >= 96 and atk['w'] <= 120, '데스크톱 공격 버튼 크기 %.1f (96~120)' % atk['w'])
        chk(g['h'] >= 26 and g['h'] <= 40, '데스크톱 골드 뱃지 높이 %.1f' % g['h'])
        chk(q['h'] >= 40 and q['h'] <= 56, '데스크톱 퀘스트 높이 %.1f' % q['h'])
        chk(it['slot0']['w'] >= 38 and it['slot0']['w'] <= 52, '데스크톱 퀵슬롯 크기 %.1f' % it['slot0']['w'])
    else:
        chk(mm['w'] >= 60, '모바일 미니맵 크기 %.1f (<60)' % mm['w'])
        chk(atk['w'] >= 64, '모바일 공격 버튼 크기 %.1f (<64)' % atk['w'])

    # ── 5. 콜백 바인딩 ──
    hits = pg.evaluate("""() => {
      const click = (id) => { const el = document.getElementById(id); if (el) el.click(); };
      ['tAtk','tHeavy','tDodge','hv3-tSkill1','hv3-tSkill2','hv3-tSkill3','pBtnHp','pBtnMp','a1BagBtn','a1MenuRank','a1MenuQuests','a1MenuSettings','a1QuestToggle'].forEach(click);
      return JSON.parse(JSON.stringify(window.__hudV3Hits));
    }""")
    exp_hits = {'attack': 1, 'heavy': 1, 'dodge': 1, 'skill1': 1, 'skill2': 1, 'skill3': 1, 'potionHp': 1, 'potionMp': 1, 'bag': 1, 'rank': 1, 'quest': 1, 'menu': 1}
    for k, v in exp_hits.items():
        chk(hits.get(k) == v, '콜백 %s %s회 (기대 %d)' % (k, hits.get(k), v))
    out[name]['hits'] = hits

    # ── 5-2. 우상단 3번째 책 메달리온 = 스킬 패널 (2026-12-28 확정 "책은 스킬이지") · 퀘스트는 퀘스트 배너에서 ──
    sp = pg.evaluate("""() => { const b = document.getElementById('a1MenuQuests'); const p = document.getElementById('hv3SkillPanel');
      return { open: p.classList.contains('is-open'), aria: b.getAttribute('aria-label'), title: b.getAttribute('title'), data: b.getAttribute('data-hv3'),
        rows: p.querySelectorAll('.hv3-skillpanel__row').length, cls: document.getElementById('hv3SkillClass').textContent,
        future: p.querySelector('.hv3-skillpanel__future').textContent, names: Array.from(p.querySelectorAll('.hv3-skillpanel__row b')).map(e => e.textContent),
        imgs: Array.from(p.querySelectorAll('.hv3-skillpanel__row img')).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 })),
        pc: getComputedStyle(p.querySelector('.hv3-skillpanel__frame')).backgroundImage.slice(0, 70),
        pr: (() => { const r = p.querySelector('.hv3-skillpanel__frame').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; })(),
        questBtn: !!document.getElementById('a1QuestToggle') }; }""")
    out[name]['skillsPanel'] = sp
    chk(sp['open'] is True, '책 메달리온 클릭 → 스킬 패널이 열리지 않음')
    chk(sp['aria'] == '스킬' and sp['title'] == '스킬' and sp['data'] == 'skills', '3번째 책 버튼이 스킬 버튼이 아님 aria=%r title=%r data=%r' % (sp['aria'], sp['title'], sp['data']))
    chk(sp['rows'] >= 6, '스킬 패널 목록 행 수 %s (6 기대)' % sp['rows'])
    chk('기본 공격' in sp['names'] and '회피 구르기' in sp['names'] and any('등불' in n for n in sp['names']), '스킬 패널 장착 스킬 이름 %s' % (sp['names'],))
    chk('65종' in (sp['future'] or '') and '스킬책' in (sp['future'] or ''), '스킬 패널 65종/스킬책 확장 안내 누락: %r' % ((sp['future'] or '')[:80],))
    chk('linear-gradient' in (sp['pc'] or ''), '스킬 패널 다크/앤틱골드 프레임 아님: %s' % (sp['pc'],))
    chk(sp['pr']['l'] >= -0.6 and sp['pr']['r'] <= w + 0.6 and sp['pr']['t'] >= -0.6 and sp['pr']['b'] <= h + 0.6, '스킬 패널이 화면 밖 %s' % (sp['pr'],))
    chk(sp['questBtn'] is True, '퀘스트 배너(a1QuestToggle)가 사라짐')
    if not mobile:
        pg.screenshot(path=os.path.join(DOWNLOADS, 'hud-v3-desktop-skills.png'), timeout=60000)
    pg.evaluate("() => document.getElementById('hv3SkillClose').click()")
    pg.wait_for_timeout(200)
    chk(pg.evaluate("() => !window.__hud.isSkillsOpen() && !document.getElementById('hv3SkillPanel').classList.contains('is-open')"), '스킬 패널 닫기 실패')
    # 퀘스트 배너 클릭은 여전히 퀘스트 콜백(quest)만 호출한다
    qh = pg.evaluate("() => { document.getElementById('a1QuestToggle').click(); return { q: window.__hudV3Hits.quest, skills: window.__hud.isSkillsOpen() }; }")
    chk(qh['q'] == 2 and qh['skills'] is False, '퀘스트 배너 클릭이 퀘스트만 열지 않음 %s' % (qh,))

    # ── 6. 상태 갱신 API ──
    st2 = pg.evaluate("""() => {
      const h = window.__hud;
      h.update({ hp: 42, maxHp: 100, mp: 15, maxMp: 60, gold: 123, level: 3, expPct: 50,
                 quest: { index: 2, total: 4, title: '고향의 아침' }, potions: { hp: 1, mp: 0 } });
      h.setCooldown('attack', 0.5, 1.2);
      h.setCooldown('heavy', 0.25, 0.6);
      const g = (id) => document.getElementById(id);
      return {
        lv: g('a1LvBadge').textContent, gold: g('a1Gold').textContent,
        hpTxt: g('txtHp').textContent, mpTxt: g('txtMp').textContent,
        hpTf: g('barHp').querySelector('i').style.transform, mpTf: g('barMp').querySelector('i').style.transform,
        hpAria: g('barHp').getAttribute('aria-valuenow'), mpAria: g('barMp').getAttribute('aria-valuenow'),
        qCnt: g('a1QCnt').textContent, qCur: g('a1QCur').textContent,
        potHp: g('pCntHp').textContent, potMp: g('pCntMp').textContent,
        hpVal: g('hv3HpVal').textContent, mpVal: g('hv3MpVal').textContent,
        expTf: g('barExp').querySelector('i').style.transform, expAria: g('a1ExpBar').getAttribute('aria-valuenow'),
        cdAtk: { cls: g('tAtk').className, text: g('tAtk').querySelector('.hv3-cbtn__cd').textContent, cd: g('tAtk').style.getPropertyValue('--cd') },
        cdHeavy: { cls: g('tHeavy').className, text: g('tHeavy').querySelector('.hv3-cbtn__cd').textContent }
      };
    }""")
    out[name]['stateApi'] = st2
    import re as _re
    def _sx(v):
        mm = _re.search(r'scaleX\(([-0-9.]+)\)', v or '')
        return float(mm.group(1)) if mm else None
    chk(st2['lv'] == 'Lv.3', 'level 갱신 %s' % st2['lv'])
    chk(st2['gold'] == '123', 'gold 갱신 %s' % st2['gold'])
    chk(st2['hpTxt'] == 'HP 42 / 100' and st2['mpTxt'] == 'MP 15 / 60', 'HP/MP 텍스트 %s / %s' % (st2['hpTxt'], st2['mpTxt']))
    chk(st2['hpVal'] == '42/100' and st2['mpVal'] == '15/60', 'HP/MP 수치 표시 갱신 %s / %s' % (st2.get('hpVal'), st2.get('mpVal')))
    chk(_sx(st2['hpTf']) is not None and abs(_sx(st2['hpTf']) - 0.42) < 0.002 and abs(_sx(st2['mpTf']) - 0.25) < 0.002, 'HP/MP 필 %s / %s' % (st2['hpTf'], st2['mpTf']))
    chk(st2['hpAria'] == '42' and st2['mpAria'] == '25', 'HP/MP aria %s / %s' % (st2['hpAria'], st2['mpAria']))
    chk(st2['qCnt'] == '2/4' and st2['qCur'] == '고향의 아침', '퀘스트 갱신 %s %s' % (st2['qCnt'], st2['qCur']))
    chk(st2['potHp'] == '1' and st2['potMp'] == '0', '물약 수 갱신 %s / %s' % (st2['potHp'], st2['potMp']))
    chk(_sx(st2['expTf']) is not None and abs(_sx(st2['expTf']) - 0.5) < 0.002 and st2['expAria'] == '50', 'EXP 갱신 %s / %s' % (st2['expTf'], st2['expAria']))
    chk('cooling' in st2['cdAtk']['cls'] and st2['cdAtk']['text'] == '1.2' and st2['cdAtk']['cd'] == '0.500', '공격 쿨타임 %s' % (st2['cdAtk'],))
    chk('cooling' in st2['cdHeavy']['cls'] and st2['cdHeavy']['text'] == '0.6', '강공격 쿨타임 %s' % (st2['cdHeavy'],))

    # ── 6-2. #53 미습득 스킬 빈 원(locked) — 자물쇠/검은 소용돌이 아이콘 0 · 테두리만 은은한 조용한 빈 원 ──
    lock = pg.evaluate("""() => {
      const h = window.__hud;
      h.setSkillLocks({ attack: false, skill1: true, ult: true });
      const q = (id) => document.getElementById(id);
      const info = (id) => { const e = q(id); const img = e.querySelector('img.hv3-cbtn__img'); const lk = e.querySelector('.hv3-cbtn__lock');
        const cs = getComputedStyle(e);
        return { cls: e.className, aria: e.getAttribute('aria-label'), ariaDisabled: e.getAttribute('aria-disabled'),
          imgOp: img ? +parseFloat(getComputedStyle(img).opacity).toFixed(2) : null,
          lockDisplay: lk ? getComputedStyle(lk).display : null,
          borderColor: cs.borderTopColor, bgImg: cs.backgroundImage.slice(0, 80), boxShadow: cs.boxShadow.slice(0, 80) }; };
      return { skill1: info('hv3-tSkill1'), ult: info('hv3-tSkill3'), attack: info('tAtk') };
    }""")
    out[name]['lockedEmpty'] = lock
    for k2 in ('skill1', 'ult'):
        L = lock[k2]
        chk('is-locked' in L['cls'], '#53 %s 잠금 클래스 없음' % k2)
        chk(L['imgOp'] == 0, '#53 %s 잠금 칸에 아이콘이 남음 opacity %s' % (k2, L['imgOp']))
        chk(L['lockDisplay'] == 'none', '#53 %s 자물쇠 배지가 남음 display %s' % (k2, L['lockDisplay']))
        chk('rgba(176, 164, 138' in (L['borderColor'] or ''), '#53 %s 빈 원 테두리 색 %s' % (k2, L['borderColor']))
        chk(L['ariaDisabled'] == 'true' and '빈 자리' in (L['aria'] or ''), '#53 %s 잠금 aria %r' % (k2, L['aria']))
    chk('is-locked' not in lock['attack']['cls'] and lock['attack']['imgOp'] == 1, '#53 공격 버튼이 잠금으로 보임(해제 상태여야 함) %s' % (lock['attack'],))
    pg.evaluate("() => window.__hud.setSkillLocks({ attack: false, skill1: false, ult: false })")
    pg.wait_for_timeout(80)

    # ── 6-1. #68 12시 필살기 《등불》 전용 프레임 + 충전 발광 단계 ──
    ULT_SNAP = """() => { const e = document.getElementById('hv3-tSkill3');
      const aura = e.querySelector('.hv3-ult-aura'), frame = e.querySelector('svg.hv3-ultframe'), ember = e.querySelector('.hv3-ult-ember');
      return { cls: e.className, ult: e.style.getPropertyValue('--ult'), thr: e.querySelector('.hv3-cbtn__thr--ult').getAttribute('data-val'),
        auraOp: +parseFloat(getComputedStyle(aura).opacity).toFixed(2), frameOp: +parseFloat(getComputedStyle(frame).opacity).toFixed(2),
        emberOp: +parseFloat(getComputedStyle(ember).opacity).toFixed(2), frameFilter: getComputedStyle(frame).filter,
        readyAnim: getComputedStyle(e).animationName, frameAnim: getComputedStyle(frame).animationName }; }"""
    ultst = {}
    pg.evaluate("() => window.__hud.setUlt(0, 'charging')"); pg.wait_for_timeout(380)
    ultst['zero'] = pg.evaluate(ULT_SNAP)
    pg.evaluate("() => window.__hud.setUlt(62, 'charging')"); pg.wait_for_timeout(380)
    ultst['mid'] = pg.evaluate(ULT_SNAP)
    pg.evaluate("() => window.__hud.setUlt(100, 'ready')"); pg.wait_for_timeout(420)
    ultst['ready'] = pg.evaluate(ULT_SNAP)
    pg.evaluate("() => { window.__hud.setSkillLocks({ ult: true }); window.__hud.setUlt(0, 'locked'); }"); pg.wait_for_timeout(420)
    ultst['locked'] = pg.evaluate(ULT_SNAP)
    pg.evaluate("() => { window.__hud.setSkillLocks({ ult: false }); window.__hud.setUlt(0, 'charging'); }"); pg.wait_for_timeout(320)
    out[name]['ultStates'] = ultst
    tl0 = m['topLeft']
    chk(tl0['ultFrame']['exists'] and tl0['ultFrame']['pts'] == 4 and tl0['ultFrame']['diamonds4'], '#68 등불 전용 프레임 4방향 다이아몬드 아님: %s' % (tl0['ultFrame'],))
    chk(tl0['ultFrame']['rings'] >= 3, '#68 등불 프레임 이중 링 부족 circles=%s' % tl0['ultFrame']['rings'])
    chk(tl0['ultAura'] and tl0['ultEmber'], '#68 등불 후광/불광 레이어 없음')
    chk('is-ult-charging' in ultst['zero']['cls'] and ultst['zero']['ult'] == '0.000', '#68 0%% 충전 상태 %s' % (ultst['zero'],))
    chk(ultst['zero']['auraOp'] <= 0.03 and ultst['zero']['emberOp'] <= 0.03, '#68 0%% 인데 후광이 켜짐 aura %s ember %s' % (ultst['zero']['auraOp'], ultst['zero']['emberOp']))
    chk(0.30 <= ultst['zero']['frameOp'] <= 0.55, '#68 0%% 프레임 밝기 %.2f (어두운 0.42 기대)' % ultst['zero']['frameOp'])
    chk(ultst['mid']['ult'] == '0.620' and 0.30 <= ultst['mid']['auraOp'] <= 0.50 and 0.28 <= ultst['mid']['emberOp'] <= 0.62 and 0.72 <= ultst['mid']['frameOp'] <= 0.86,
        '#68 62%% 충전 불광 단계 %s' % (ultst['mid'],))
    chk('is-ult-ready' in ultst['ready']['cls'] and ultst['ready']['ult'] == '1.000' and ultst['ready']['thr'] == '100%', '#68 100%% 준비 상태 %s' % (ultst['ready'],))
    chk(ultst['ready']['auraOp'] >= 0.70 and ultst['ready']['frameOp'] >= 0.99, '#68 100%% 금빛 후광 %.2f / 프레임 %.2f' % (ultst['ready']['auraOp'], ultst['ready']['frameOp']))
    chk('drop-shadow' in (ultst['ready']['frameFilter'] or '') and 'hv3UltReady' in (ultst['ready']['readyAnim'] or '') and 'hv3UltFrameGlow' in (ultst['ready']['frameAnim'] or ''), '#68 100%% 일렁임/발광 애니 없음 %s / %s / %s' % (ultst['ready']['frameFilter'][:60], ultst['ready']['readyAnim'], ultst['ready']['frameAnim']))
    chk(ultst['locked']['frameOp'] <= 0.02 and ultst['locked']['auraOp'] <= 0.02, '#68 잠금 상태에 장식 프레임이 보임 frame %.2f aura %.2f' % (ultst['locked']['frameOp'], ultst['locked']['auraOp']))

    # ── 6-1b. #69 AUTO 앤틱 브론즈 메달리온 — OFF 차분한 브론즈 / ON 금빛 회전 화살표 링 발광 ──
    AUTO_SNAP = """() => { const a = document.getElementById('hv3AutoHunt'); const ar = a.querySelector('.hv3-autohunt__arrows'); const hd = a.querySelector('.hv3-autohunt__heads'); const cs = getComputedStyle(a); const ac = getComputedStyle(ar);
      return { cls: a.className, arrowOp: +parseFloat(ac.opacity).toFixed(2), arrowColor: ac.color, arrowAnim: ac.animationName, headOp: +parseFloat(getComputedStyle(hd).opacity).toFixed(2),
        border: cs.borderTopColor, bg: cs.backgroundImage.slice(0, 80), shadow: cs.boxShadow.slice(0, 120), textColor: getComputedStyle(a.querySelector('b')).color }; }"""
    autost = {}
    pg.evaluate("() => window.__hud.setAutoHunt({ enabled: false, active: false, state: 'off', autoUlt: false })"); pg.wait_for_timeout(360)
    autost['off'] = pg.evaluate(AUTO_SNAP)
    pg.evaluate("() => window.__hud.setAutoHunt({ enabled: true, active: false, state: 'searching', autoUlt: false })"); pg.wait_for_timeout(360)
    autost['on'] = pg.evaluate(AUTO_SNAP)
    pg.evaluate("() => window.__hud.setAutoHunt({ enabled: true, active: true, state: 'hunting', autoUlt: false })"); pg.wait_for_timeout(360)
    autost['active'] = pg.evaluate(AUTO_SNAP)
    pg.evaluate("() => window.__hud.setAutoHunt({ enabled: false, active: false, state: 'off', autoUlt: false })"); pg.wait_for_timeout(200)
    out[name]['autoHuntStates'] = autost
    chk(autost['off']['arrowOp'] <= 0.05 and autost['off']['headOp'] <= 0.05, '#69 AUTO OFF 인데 화살표 링이 보임 %s' % (autost['off'],))
    chk('is-on' in autost['on']['cls'] and autost['on']['arrowOp'] >= 0.9 and autost['on']['headOp'] >= 0.9, '#69 AUTO ON 금빛 화살표 링 발광 %s' % (autost['on'],))
    chk('hv3AutoRingSpin' in (autost['on']['arrowAnim'] or ''), '#69 AUTO ON 회전 애니메이션 없음 %s' % (autost['on']['arrowAnim'],))
    chk('255, 210, 122' in (autost['on']['arrowColor'] or '') or '255, 210' in (autost['on']['arrowColor'] or ''), '#69 AUTO ON 화살표 금빛 아님 %s' % (autost['on']['arrowColor'],))
    chk('is-active' in autost['active']['cls'] and autost['active']['arrowOp'] >= 0.99, '#69 AUTO 사냥 중 상태 %s' % (autost['active'],))
    chk('radial-gradient' in (autost['off']['bg'] or '') and 'rgba(190, 140, 80' in (autost['off']['border'] or ''), '#69 AUTO OFF 차분한 브론즈 메달 아님 %s / %s' % (autost['off']['border'], autost['off']['bg']))

    # 동적 상호작용 버튼(tAct) + 퀵슬롯 채움 + 초상화
    dyn = pg.evaluate("""() => {
      const h = window.__hud;
      h.setInteract(true);
      h.setSlots([{ count: 3 }, { icon: '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#c9a44c"/></svg>', count: 5 }]);
      const ta = document.getElementById('tAct');
      const b = ta.getBoundingClientRect();
      const visible = !ta.classList.contains('is-hidden') && b.width >= 40;
      ta.click();
      const q0 = document.getElementById('hv3-q0');
      const filled = q0.classList.contains('is-filled') && q0.textContent.indexOf('3') >= 0;
      return { visible, w: b.width, h: b.height, left: b.left, top: b.top, right: b.right, bottom: b.bottom, interactHits: window.__hudV3Hits.interact, filled };
    }""")
    out[name]['dynamic'] = dyn
    chk(dyn['visible'] and dyn['w'] >= 40 and dyn['h'] >= 40, '상호작용 버튼 표시/크기 %s' % (dyn,))
    chk(dyn['right'] <= w - sR + 0.6 and dyn['bottom'] <= h - sB + 0.6, '상호작용 버튼 안전영역 이탈 %s' % (dyn,))
    chk(dyn['interactHits'] == 1, '상호작용 콜백 %s' % dyn['interactHits'])
    chk(dyn['filled'], '퀵슬롯 채움 실패')

    # ── 7. 플로팅 조이스틱 (터치한 지점에 떠오름 → 이동 → 손 떼면 숨김) ──
    #     쇼케이스 캡처용으로 상태를 확정 시안 초기값으로 되돌린다.
    pg.evaluate("""() => {
      const h = window.__hud;
      h.update({ level: 1, hp: 100, maxHp: 100, mp: 60, maxMp: 60, gold: 23, expPct: 62,
                 quest: { index: 1, total: 4, title: '촌장님의 편지' }, potions: { hp: 2, mp: 1 }, interact: false });
      h.setCooldown('attack', 0, 0); h.setCooldown('heavy', 0, 0); h.setSlots([]);
    }""")
    pg.wait_for_timeout(120)
    ptype = 'touch' if mobile else 'mouse'
    j0 = pg.evaluate("""([px, py, ptype]) => {
      const mk = (type, x, y) => new PointerEvent(type, { pointerType: ptype, pointerId: 7, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
      document.body.dispatchEvent(mk('pointerdown', px, py));
      const st = document.getElementById('a1Stick');
      return { on: st.classList.contains('is-on'), state: window.__hud.joyState() };
    }""", [sL + 120, h * 0.72, ptype])
    pg.wait_for_timeout(300)
    j0r = pg.evaluate("() => { const st = document.getElementById('a1Stick'); const r = st.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, opacity: parseFloat(getComputedStyle(st).opacity) }; }")
    j0['rect'] = j0r
    j1 = pg.evaluate("""([px, py, ptype]) => {
      const mk = (type, x, y) => new PointerEvent(type, { pointerType: ptype, pointerId: 7, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
      document.body.dispatchEvent(mk('pointermove', px + 46, py - 34));
      const st = document.getElementById('a1Stick');
      const kn = document.getElementById('a1StickKnob');
      return { on: st.classList.contains('is-on'), opacity: parseFloat(getComputedStyle(st).opacity), state: window.__hud.joyState(), knob: kn.style.transform };
    }""", [sL + 120, h * 0.72, ptype])
    pg.wait_for_timeout(120)
    out[name]['joystick'] = {'engaged': j0, 'moved': j1}
    chk(j0['on'] and j0['state']['active'], '조이스틱 터치해도 안 뜸 %s' % (j0,))
    chk(j0['rect']['w'] >= 80 and abs((j0['rect']['l'] + j0['rect']['w'] / 2) - (sL + 120)) <= 12, '조이스틱이 터치 지점에 안 뜸 %s' % (j0['rect'],))
    chk(j1['opacity'] >= 0.95, '조이스틱 페이드인 opacity %.2f' % j1['opacity'])
    chk(j1['state']['active'] and (abs(j1['state']['vec']['x']) + abs(j1['state']['vec']['y'])) > 0.2, '조이스틱 이동 벡터 0 %s' % j1['state'])
    chk('translate(' in (j1['knob'] or ''), '조이스틱 노브 이동 없음')
    if mobile:
        jshot = os.path.join(DOWNLOADS, 'hud-v3-mobile-joystick.png')
        pg.screenshot(path=jshot, timeout=60000)
        out[name]['joystickShot'] = jshot
    j2 = pg.evaluate("""([ptype]) => {
      const mk = (type, x, y) => new PointerEvent(type, { pointerType: ptype, pointerId: 7, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
      document.body.dispatchEvent(mk('pointerup', 300, 300));
      const st = document.getElementById('a1Stick');
      return { on: st.classList.contains('is-on'), state: window.__hud.joyState() };
    }""", [ptype])
    pg.wait_for_timeout(280)
    j3 = pg.evaluate("() => ({ opacity: parseFloat(getComputedStyle(document.getElementById('a1Stick')).opacity) })")
    out[name]['joystick']['released'] = {'immediate': j2, 'afterFadeOpacity': j3['opacity']}
    chk(not j2['on'] and not j2['state']['active'], '조이스틱 손 떼도 안 꺼짐 %s' % (j2,))
    chk(j3['opacity'] <= 0.05, '조이스틱 페이드아웃 opacity %.2f' % j3['opacity'])

    # ── 8. 자동 먹기 — ↓ 스와이프(요리 슬롯 hv3-q0) · 물약 버튼 · 기본 임계 35% ──
    auto0 = pg.evaluate("""() => {
      const h = window.__hud;
      return { cook: h.getAutoUse('cook'), elixir: h.getAutoUse('elixir'), explore: h.getAutoUse('explore'), hp: h.getAutoUse('hp'), mp: h.getAutoUse('mp'),
               thrHp: h.getAutoThreshold('hp'), thrMp: h.getAutoThreshold('mp'), state: h.autoUseState() };
    }""")
    out[name]['autoDefault'] = auto0
    chk(auto0['cook'] is False and auto0['elixir'] is False and auto0['explore'] is False, '슬롯 그룹 자동 먹기 기본값 OFF 아님 %s' % (auto0,))
    chk(auto0['hp'] is True and auto0['mp'] is True, '물약 자동 먹기 기본값 ON 아님 %s' % (auto0,))
    chk(abs(auto0['thrHp'] - 0.35) < 1e-6 and abs(auto0['thrMp'] - 0.35) < 1e-6, '물약 자동 임계 기본값 %s / %s' % (auto0['thrHp'], auto0['thrMp']))

    def swipe_down(sel):
        return pg.evaluate("""(sel) => {
          const el = document.querySelector(sel);
          const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
          const mk = (type, cx, cy) => new PointerEvent(type, { pointerType: 'touch', pointerId: 21, clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: true });
          el.dispatchEvent(mk('pointerdown', x, y));
          window.dispatchEvent(mk('pointermove', x, y + 12));
          window.dispatchEvent(mk('pointermove', x, y + 32));
          window.dispatchEvent(mk('pointerup', x, y + 32));
          const g = el.closest('.hv3-slotgrp');
          const toast = document.getElementById('hv3Toast');
          return { cls: el.className, grpAuto: g ? g.classList.contains('is-auto') : null,
                   toast: toast ? toast.textContent : '', toastOn: toast ? toast.classList.contains('is-on') : null,
                   cook: window.__hud.getAutoUse('cook'), hp: window.__hud.getAutoUse('hp'),
                   ls: (() => { try { return localStorage.getItem('hv3.autoUse.v1'); } catch (e) { return null; } })() };
        }""", sel)

    pg.wait_for_timeout(120)
    sw1 = swipe_down('#hv3-q0')
    out[name]['swipeCookOn'] = sw1
    chk(sw1['grpAuto'] is True and sw1['cook'] is True, '요리 슬롯 ↓ 스와이프 → AUTO ON 실패 %s' % (sw1,))
    chk(sw1['toast'] == '자동 먹기 켜짐' and sw1['toastOn'], '자동 먹기 켜짐 토스트 %r' % (sw1['toast'],))
    chk(sw1['ls'] is not None and '"cook":true' in sw1['ls'], 'localStorage 저장 %s' % (sw1['ls'],))
    pg.wait_for_timeout(280)
    badge = pg.evaluate("""() => { const g = document.querySelector('#hv3SlotRow .hv3-slotgrp[data-group=\"cook\"]');
      const b = g.querySelector('.hv3-slotgrp__auto'); const ring = g.querySelector('.hv3-slotgrp__ring');
      return { badgeOp: +parseFloat(getComputedStyle(b).opacity).toFixed(2), ringOp: +parseFloat(getComputedStyle(ring).opacity).toFixed(2), badgeText: b.textContent.trim() }; }""")
    out[name]['autoBadge'] = badge
    chk(badge['badgeOp'] >= 0.9 and badge['ringOp'] >= 0.9 and badge['badgeText'] == '자동', '자동 켜짐 표시(배지·링) %s' % (badge,))
    pg.wait_for_timeout(120)
    sw2 = swipe_down('#hv3-q0')
    out[name]['swipeCookOff'] = sw2
    chk(sw2['grpAuto'] is False and sw2['cook'] is False and sw2['toast'] == '자동 먹기 꺼짐', '요리 슬롯 ↓ 스와이프 재차 → AUTO OFF 실패 %s' % (sw2,))
    swp = swipe_down('#pBtnHp')
    out[name]['swipePotOff'] = swp
    chk(swp['hp'] is False and swp['toast'] == '자동 먹기 꺼짐', 'HP 물약 ↓ 스와이프 → AUTO OFF 실패 %s' % (swp,))
    pg.wait_for_timeout(500)
    swp2 = swipe_down('#pBtnHp')
    out[name]['swipePotOn'] = swp2
    chk(swp2['hp'] is True and swp2['toast'] == '자동 먹기 켜짐', 'HP 물약 ↓ 스와이프 재차 → AUTO ON 실패 %s' % (swp2,))

    # 모바일: 오른쪽 절반 터치는 조이스틱을 열지 않는다 (멀티터치 분리)
    if mobile:
        right = pg.evaluate("""() => {
          const mk = (type, x, y) => new PointerEvent(type, { pointerType: 'touch', pointerId: 8, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true });
          document.body.dispatchEvent(mk('pointerdown', innerWidth * 0.8, innerHeight * 0.5));
          const on = document.getElementById('a1Stick').classList.contains('is-on');
          document.body.dispatchEvent(mk('pointerup', innerWidth * 0.8, innerHeight * 0.5));
          return on;
        }""")
        chk(not right, '오른쪽 절반 터치에 조이스틱이 열림')
        out[name]['joystickRightBlocked'] = not right

    # ── 9. #71 미니맵 터치 → 전체 지도 모달 ──
    pg.evaluate("() => { window.__hud.setMapCurrent('village', '작은 고향 마을'); }")
    pg.evaluate("() => document.getElementById('a1Minimap').click()")
    pg.wait_for_timeout(420)
    mapo = pg.evaluate("""() => { const m = document.getElementById('hv3MapModal'); const img = document.getElementById('hv3MapImg'); const pin = document.getElementById('hv3MapPin');
      const stage = img ? img.getBoundingClientRect() : null; const pr = pin ? pin.getBoundingClientRect() : null; const cs = getComputedStyle(m);
      return { open: m.classList.contains('is-open'), display: cs.display, ariaHidden: m.getAttribute('aria-hidden'), pointer: cs.pointerEvents,
        imgSrc: img ? img.getAttribute('src') : null, imgOk: !!(img && img.complete && img.naturalWidth > 0), imgW: img ? img.naturalWidth : 0, imgH: img ? img.naturalHeight : 0,
        stage: stage ? { l: +stage.left.toFixed(1), t: +stage.top.toFixed(1), r: +stage.right.toFixed(1), b: +stage.bottom.toFixed(1) } : null,
        pin: pr ? { l: +pr.left.toFixed(1), t: +pr.top.toFixed(1), r: +pr.right.toFixed(1), b: +pr.bottom.toFixed(1) } : null,
        loc: document.getElementById('hv3MapLoc').textContent, title: m.querySelector('.hv3-mapmodal__title b').textContent,
        modalRect: (() => { const r = m.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; })() }; }""")
    out[name]['mapOpen'] = mapo
    chk(mapo['open'] and mapo['display'] == 'flex' and mapo['ariaHidden'] == 'false', '#71 미니맵 터치로 전체 지도가 열리지 않음 %s' % (mapo,))
    chk(mapo['imgOk'] and mapo['imgW'] == 1344 and mapo['imgH'] == 756, '#71 전체 지도 이미지(v4 1344×756) 로드 실패 %s' % ({k: mapo[k] for k in ('imgSrc', 'imgOk', 'imgW', 'imgH')},))
    chk(mapo['stage'] and mapo['stage']['l'] >= -0.6 and mapo['stage']['r'] <= w + 0.6 and mapo['stage']['t'] >= -0.6 and mapo['stage']['b'] <= h + 0.6, '#71 전체 지도가 화면 밖 %s' % (mapo['stage'],))
    chk(mapo['pin'] and mapo['stage'] and mapo['pin']['l'] >= mapo['stage']['l'] and mapo['pin']['r'] <= mapo['stage']['r'] and mapo['pin']['t'] >= mapo['stage']['t'] and mapo['pin']['b'] <= mapo['stage']['b'], '#71 현재 위치 핀이 지도 밖 %s' % (mapo['pin'],))
    chk('작은 고향 마을' in (mapo['loc'] or ''), '#71 현재 위치 라벨 %r' % (mapo['loc'],))
    pg.evaluate("() => document.getElementById('hv3MapClose').click()")
    pg.wait_for_timeout(220)
    mapc = pg.evaluate("() => ({ open: document.getElementById('hv3MapModal').classList.contains('is-open'), api: window.__hud.isMapOpen() })")
    chk(not mapc['open'] and not mapc['api'], '#71 전체 지도 닫기 실패 %s' % (mapc,))
    pg.evaluate("() => { window.__hud.openMap(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); }")
    pg.wait_for_timeout(160)
    chk(not pg.evaluate("() => window.__hud.isMapOpen()"), '#71 Escape 로 전체 지도 닫기 실패')
    if not mobile:
        pg.evaluate("() => window.__hud.openMap()"); pg.wait_for_timeout(320)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'hud-v3-desktop-map.png'), timeout=60000)
        pg.evaluate("() => window.__hud.closeMap()")

    # ── 10. #70 안전 구역 전투 버튼 자동 숨김 — 공격·스킬·회피·AUTO 만 숨기고 상호작용·물약·퀵슬롯 유지 ──
    SAFE_SNAP = """() => { const q = (id) => document.getElementById(id); const cs = (id) => { const e = q(id); const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { op: +parseFloat(c.opacity).toFixed(2), vis: c.visibility, pe: c.pointerEvents, w: Math.round(r.width), h: Math.round(r.height), cx: +((r.left + r.right) / 2).toFixed(1), cy: +((r.top + r.bottom) / 2).toFixed(1), disp: c.display }; };
      const lab = q('hv3ActLabel');
      return { mode: document.getElementById('a1HudV3').getAttribute('data-combat'), api: window.__hud.getCombatMode(),
        atk: cs('tAtk'), ult: cs('hv3-tSkill3'), sk2: cs('hv3-tSkill2'), heavy: cs('tHeavy'), sk1: cs('hv3-tSkill1'), dodge: cs('tDodge'), auto: cs('hv3AutoHunt'), ring: cs('hv3ClusterRing'),
        act: cs('tAct'), pot: cs('pBtnHp'), slot: cs('hv3-q0'), actLabel: lab ? lab.textContent : null, actLabelDisp: lab ? getComputedStyle(lab).display : null,
        actAria: q('tAct').getAttribute('aria-label'), actPlacement: q('tAct').getAttribute('data-placement'), mAtk: window.__hud.getMetrics().atk, mSkill: window.__hud.getMetrics().skill }; }"""
    # 안전 구역 — 평소 우하단 완전 비움 (interact false)
    pg.evaluate("() => { window.__hud.setSkillLocks({ attack: false, skill1: false, ult: false }); window.__hud.setInteract(false); window.__hud.setCombatMode(false); }")
    pg.wait_for_timeout(430)
    safe0 = pg.evaluate(SAFE_SNAP)
    out[name]['safeEmpty'] = safe0
    chk(safe0['mode'] == 'safe' and safe0['api'] is False, '#70 안전 구역 데이터 상태 %s / %s' % (safe0['mode'], safe0['api']))
    for k in ('atk', 'ult', 'sk2', 'heavy', 'sk1', 'dodge', 'auto', 'ring'):
        chk(safe0[k]['op'] <= 0.02 and safe0[k]['pe'] == 'none', '#70 안전 구역에서 %s 가 그대로 보임/터치됨 %s' % (k, safe0[k]))
    chk(safe0['act']['op'] <= 0.02 and safe0['act']['vis'] == 'hidden' and safe0['act']['pe'] == 'none', '#70 안전 구역에서 대상 없을 때 상호작용 메달이 숨겨있지 않음 %s' % (safe0['act'],))
    # NPC·문·상자 앞 — 그 자리(우하단 공격 자리)에 상황별 원형 메달 1개 + 라벨
    pg.evaluate("() => window.__hud.setInteract(true, '대화')")
    pg.wait_for_timeout(950)
    saf = pg.evaluate(SAFE_SNAP)
    out[name]['safeZone'] = saf
    chk(saf['act']['op'] >= 0.99 and saf['act']['vis'] == 'visible' and saf['act']['pe'] != 'none', '#70 안전 구역에서 상호작용 메달이 나타나지 않음 %s' % (saf['act'],))
    chk(saf['actLabel'] == '대화' and saf['actLabelDisp'] == 'block' and '대화' in (saf['actAria'] or ''), '#70 안전 구역 컨텍스트 라벨 [대화] %r disp=%s aria=%r' % (saf['actLabel'], saf['actLabelDisp'], saf['actAria']))
    chk(abs(saf['act']['cx'] - saf['atk']['cx']) <= 1.0 and abs(saf['act']['cy'] - saf['atk']['cy']) <= 1.0, '#70 안전 구역 메달이 우하단 공격 자리(%.1f,%.1f)가 아님 (%.1f,%.1f)' % (saf['atk']['cx'], saf['atk']['cy'], saf['act']['cx'], saf['act']['cy']))
    chk(abs(saf['act']['w'] - saf['mAtk']) <= 1.0 and abs(saf['act']['h'] - saf['mAtk']) <= 1.0, '#70 안전 구역 메달 지름 %.1f (공격 버튼 자리 %.1f 기대)' % (saf['act']['w'], saf['mAtk']))
    chk(saf['actPlacement'] == 'safe-context', '#70 안전 구역 메달 배치 표식 %r' % (saf['actPlacement'],))
    for lbl in ('열기', '들어가기', '나가기', '가호', '이동'):
        l0 = pg.evaluate("(l) => { window.__hud.setInteract(true, l); return document.getElementById('hv3ActLabel').textContent; }", lbl)
        chk(l0 == lbl, '#70 컨텍스트 라벨 %r 반영 실패 %r' % (lbl, l0))
    pg.evaluate("() => window.__hud.setInteract(true, '대화')")
    pg.evaluate("() => { window.__hud.setInteract(false); }")
    pg.wait_for_timeout(950)
    chk(pg.evaluate("() => { const e = document.getElementById('tAct'); return +parseFloat(getComputedStyle(e).opacity).toFixed(2) === 0 && getComputedStyle(e).pointerEvents === 'none'; }"), '#70 안전 구역 상호작용 대상 이탈 시 메달 페이드 아웃 실패')
    chk(saf['pot']['op'] >= 0.99 and saf['slot']['op'] >= 0.99, '#70 안전 구역에서 물약/퀵슬롯이 숨겨짐 %s / %s' % (saf['pot'], saf['slot']))
    pg.evaluate("() => { window.__hud.setCombatMode(true); window.__hud.setInteract(false); }")
    pg.wait_for_timeout(900)
    cmb = pg.evaluate(SAFE_SNAP)
    out[name]['combatZone'] = cmb
    chk(cmb['mode'] == 'combat' and cmb['api'] is True, '#70 전투 구역 복귀 상태 %s / %s' % (cmb['mode'], cmb['api']))
    for k in ('atk', 'ult', 'sk2', 'heavy', 'sk1', 'dodge', 'auto', 'ring'):
        chk(cmb[k]['op'] >= 0.99 and cmb[k]['vis'] == 'visible', '#70 전투 구역 복귀 실패 %s %s' % (k, cmb[k]))
    # 전투 구역의 상호작용 버튼은 기존처럼 호 바깥 128° · 라벨 숨김
    pg.evaluate("() => window.__hud.setInteract(true, '대화')")
    pg.wait_for_timeout(700)
    cmb2 = pg.evaluate(SAFE_SNAP)
    chk(cmb2['actLabelDisp'] == 'none' and abs(cmb2['act']['w'] - cmb2['mSkill']) <= 1.0, '#70 전투 구역 상호작용 버튼은 라벨 없는 호 버튼이어야 함 %s / w %s' % (cmb2['actLabelDisp'], cmb2['act']['w']))
    pg.evaluate("() => window.__hud.setInteract(false)")
    pg.wait_for_timeout(200)
    # 미니맵 터치가 조이스틱을 열지 않는다 (버튼)
    chk(pg.evaluate("() => document.getElementById('a1Minimap').tagName === 'BUTTON'"), '#71 미니맵이 버튼 요소가 아님')


def run_auto_suite(pw, base, fails, out):
    """자동 먹기(물약 35% 임계) — qa/hudv3_auto_harness.html 에서 onAutoPotion / onAutoUseChange 콜백 검증."""
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda mm: errs.append('console:' + mm.text[:200]) if mm.type == 'error' else None)
    pg.goto(base + '/qa/hudv3_auto_harness.html', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function('() => window.__hudV3Ready === true', timeout=20000)
    pg.wait_for_timeout(150)

    def chk(cond, msg):
        if not cond:
            fails.append('[auto] ' + msg)

    def hits():
        return pg.evaluate("() => JSON.parse(JSON.stringify(window.__hudV3Hits))")

    info = pg.evaluate("""() => { const h = window.__hud; return { thrHp: h.getAutoThreshold('hp'), thrMp: h.getAutoThreshold('mp'), hpOn: h.getAutoUse('hp'), mpOn: h.getAutoUse('mp'),
      hpAutoClass: document.getElementById('pBtnHp').classList.contains('hv3-auto'), thr: document.getElementById('pBtnHp').querySelector('.hv3-cbtn__thr').getAttribute('data-val') }; }""")
    out['auto'] = {'initial': info}
    chk(abs(info['thrHp'] - 0.35) < 1e-6 and abs(info['thrMp'] - 0.35) < 1e-6, '기본 임계 35%% 아님 %s' % (info,))
    chk(info['hpOn'] and info['mpOn'] and info['hpAutoClass'] and info['thr'] == '35%', '물약 자동 기본 ON/35%% 라벨 %s' % (info,))

    # 1) hp 50% → 미트리거
    pg.evaluate("() => window.__hud.update({ hp: 50, maxHp: 100 })")
    pg.wait_for_timeout(150)
    h1 = hits()
    chk(h1['autoPotion'] == [], 'HP 50%% 에서 자동 사용이 터짐 %s' % (h1['autoPotion'],))

    # 2) hp 34% → onAutoPotion('hp') 1회
    pg.evaluate("() => window.__hud.update({ hp: 34 })")
    pg.wait_for_timeout(150)
    h2 = hits()
    chk(h2['autoPotion'] == ['hp'], 'HP 34%% → onAutoPotion(hp) 미트리거 %s' % (h2['autoPotion'],))

    # 3) 연속 호출 방지(쿨타임) — 즉시 다시 낮아도 추가 호출 0
    pg.evaluate("() => window.__hud.update({ hp: 20 })")
    pg.wait_for_timeout(200)
    h3 = hits()
    chk(h3['autoPotion'] == ['hp'], '쿨타임 중 중복 호출 %s' % (h3['autoPotion'],))

    # 4) mp 50% → 미트리거
    pg.evaluate("() => window.__hud.update({ mp: 30, maxMp: 60 })")
    pg.wait_for_timeout(120)
    chk(hits()['autoPotion'] == ['hp'], 'MP 50%% 에서 자동 사용이 터짐 %s' % (hits()['autoPotion'],))

    # 5) 쿨타임(1.5s) 경과 후 hp 20% 재트리거
    pg.wait_for_timeout(1650)
    pg.evaluate("() => window.__hud.update({ hp: 20 })")
    pg.wait_for_timeout(150)
    h5 = hits()
    chk(h5['autoPotion'] == ['hp', 'hp'], '쿨타임 후 HP 재트리거 실패 %s' % (h5['autoPotion'],))

    # 6) 재고 0 → 미트리거
    pg.evaluate("() => window.__hud.update({ potions: { hp: 0, mp: 2 } })")
    pg.wait_for_timeout(1650)
    pg.evaluate("() => window.__hud.update({ hp: 10 })")
    pg.wait_for_timeout(150)
    chk(hits()['autoPotion'] == ['hp', 'hp'], '재고 0 인데 자동 사용이 터짐 %s' % (hits()['autoPotion'],))

    # 7) mp 35%(21/60) → onAutoPotion('mp')
    pg.evaluate("() => window.__hud.update({ mp: 21 })")
    pg.wait_for_timeout(150)
    h7 = hits()
    chk(h7['autoPotion'] == ['hp', 'hp', 'mp'], 'MP 35%% → onAutoPotion(mp) 미트리거 %s' % (h7['autoPotion'],))

    # 8) 임계치 변경 setAutoThreshold('hp', 0.5) → 저장 · 45% 에서 트리거
    th = pg.evaluate("""() => { const h = window.__hud; h.setAutoThreshold('hp', 0.5); h.update({ hp: 100, mp: 60, potions: { hp: 2, mp: 2 } });
      return { v: h.getAutoThreshold('hp'), ls: (() => { try { return localStorage.getItem('hv3.autoThreshold.v1'); } catch (e) { return null; } })(), label: document.getElementById('pBtnHp').querySelector('.hv3-cbtn__thr').getAttribute('data-val') }; }""")
    out['auto']['threshold'] = th
    chk(abs(th['v'] - 0.5) < 1e-6 and '"hp":0.5' in (th['ls'] or '') and th['label'] == '50%', 'setAutoThreshold 저장/라벨 %s' % (th,))
    pg.wait_for_timeout(1650)
    pg.evaluate("() => window.__hud.update({ hp: 45 })")
    pg.wait_for_timeout(150)
    h8 = hits()
    chk(h8['autoPotion'] == ['hp', 'hp', 'mp', 'hp'], '임계 50%% 에서 HP 45%% 트리거 실패 %s' % (h8['autoPotion'],))

    # 9) 자동 OFF → 미트리거 + onAutoUseChange 콜백
    pg.evaluate("() => window.__hud.setAutoUse('hp', false)")
    pg.wait_for_timeout(1650)
    pg.evaluate("() => window.__hud.update({ hp: 10 })")
    pg.wait_for_timeout(150)
    h9 = hits()
    chk(h9['autoPotion'] == ['hp', 'hp', 'mp', 'hp'], '자동 OFF 인데 자동 사용이 터짐 %s' % (h9['autoPotion'],))
    chk(['hp', False] in h9['autoUse'], 'onAutoUseChange(hp,false) 콜백 미호출 %s' % (h9['autoUse'],))
    # 10) 물약 버튼 ↓ 스와이프 → 다시 ON + 콜백 + 토스트
    sw = pg.evaluate("""() => { const el = document.getElementById('pBtnHp'); const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const mk = (t, cx, cy) => new PointerEvent(t, { pointerType: 'touch', pointerId: 31, clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: true });
      el.dispatchEvent(mk('pointerdown', x, y)); window.dispatchEvent(mk('pointermove', x, y + 32)); window.dispatchEvent(mk('pointerup', x, y + 32));
      return { on: window.__hud.getAutoUse('hp'), toast: document.getElementById('hv3Toast').textContent, cls: el.className }; }""")
    out['auto']['swipePotion'] = sw
    chk(sw['on'] is True and sw['toast'] == '자동 먹기 켜짐' and 'hv3-auto' in sw['cls'], '물약 ↓ 스와이프 ON 실패 %s' % (sw,))
    h10 = hits()
    chk(['hp', True] in h10['autoUse'], 'onAutoUseChange(hp,true) 콜백 미호출 %s' % (h10['autoUse'],))
    # 11) 임계치 안전 범위 clamp
    cl = pg.evaluate("() => { const h = window.__hud; h.setAutoThreshold('mp', 1.5); const hi = h.getAutoThreshold('mp'); h.setAutoThreshold('mp', 0.01); const lo = h.getAutoThreshold('mp'); h.setAutoThreshold('mp', 0.35); return { hi, lo }; }")
    chk(abs(cl['hi'] - 0.95) < 1e-6 and abs(cl['lo'] - 0.05) < 1e-6, '임계치 clamp %s' % (cl,))

    out['auto']['hits'] = hits()
    if errs:
        fails.append('[auto] 오류 %s' % (errs[:4],))
    ctx.close(); br.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default='/workspace/work/hud_v3_qa_probe.json')
    args = ap.parse_args()
    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    fails = []
    out = {}
    with sync_playwright() as pw:
        # ── 데스크톱 1440×900 ──
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda mm: errs.append('console:' + mm.text[:200]) if mm.type == 'error' else None)
        pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[:160]))
        run_suite(pg, base, 1440, 900, False, None, fails, out)
        out['desktop']['errors'] = errs[:8]
        if errs:
            fails.append('[desktop] 오류 %s' % errs[:4])
        ctx.close(); br.close()

        # ── 모바일 노치 가로 844×390 (safe L/R 59 · B 21) ──
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=MOBILE_UA, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        errs2 = []
        pg.on('pageerror', lambda e: errs2.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda mm: errs2.append('console:' + mm.text[:200]) if mm.type == 'error' else None)
        pg.on('requestfailed', lambda r: errs2.append('reqfail:' + r.url[:160]))
        run_suite(pg, base, 844, 390, True, {'l': 59, 'r': 59, 'b': 21, 't': 0}, fails, out)
        out['mobile']['errors'] = errs2[:8]
        if errs2:
            fails.append('[mobile] 오류 %s' % errs2[:4])
        ctx.close(); br.close()
        # ── 자동 먹기 (물약 35% 임계 · onAutoPotion / onAutoUseChange) ──
        run_auto_suite(pw, base, fails, out)
    srv.shutdown()

    out['fails'] = fails
    out['pass'] = (len(fails) == 0)
    with open(args.probe, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    for name in ('desktop', 'mobile'):
        mm = out[name]['measure']
        print(f"[{name}] viewport={mm['viewport']} metrics={mm['metrics']}")
        print(f"[{name}] overlaps={len(out[name]['overlaps'])} outOfSafe={len(out[name]['outOfSafe'])} errs={len(out[name]['errors'])}")
    if fails:
        print('❌ QA FAIL %d건' % len(fails))
        for x in fails:
            print('  -', x)
        raise SystemExit(1)
    print('✅ HUD v3 QA PASS — 데스크톱 1440×900 · 모바일 노치 844×390')
    print('   shots:', out['desktop']['path'], '|', out['mobile']['path'], '|', out['mobile'].get('joystickShot'))
    print('   probe:', args.probe)


if __name__ == '__main__':
    main()
