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

  const menuStyle = menuBtns.map(el => { const cs = getComputedStyle(el); const svg = el.querySelector('svg'); const sr = svg ? svg.getBoundingClientRect() : null;
    return { id: el.id, bg: cs.backgroundColor, bgImg: cs.backgroundImage, bw: cs.borderTopWidth, bt: cs.borderTopStyle, bcol: cs.borderTopColor,
      radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, svgW: sr ? +sr.width.toFixed(1) : null, svgH: sr ? +sr.height.toFixed(1) : null,
      svgStroke: svg ? Array.from(svg.querySelectorAll('[stroke]')).map(n => n.getAttribute('stroke')).slice(0, 8) : [],
      svgFill: svg ? Array.from(svg.querySelectorAll('[fill]')).map(n => n.getAttribute('fill')).slice(0, 8) : [] }; });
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
  const topLeft = {
    oct: lvFrame ? getComputedStyle(lvFrame).clipPath : null,
    rivets: lvEl ? lvEl.querySelectorAll('.hv3-lv__rivet').length : 0,
    lvText: lvText ? lvText.textContent : null,
    lvTextRect: lvText ? R(lvText) : null,
    hpVal: hpValEl ? hpValEl.textContent : null, mpVal: mpValEl ? mpValEl.textContent : null,
    hpValSize: hpValEl ? +parseFloat(getComputedStyle(hpValEl).fontSize).toFixed(1) : null,
    hpIco: !!(document.querySelector('#barHp .hv3-bar__ico svg')), mpIco: !!(document.querySelector('#barMp .hv3-bar__ico svg')),
    ticks: document.querySelectorAll('.hv3-bar__ticks').length,
    cmp: Array.from(document.querySelectorAll('.hv3-mini-cmp')).map(e => e.textContent.trim()),
    miniLabel: miniLabel ? miniLabel.textContent.trim() : null,
    miniLabelRect: miniLabel ? R(miniLabel) : null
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
    # ①-2 확정 2안 좌상단 — 팔각 금속 초상화 프레임 · 리본 Lv · 테이퍼드 HP/MP 바(수치·아이콘·눈금) · N/E/S/W 미니맵
    tl = m['topLeft']
    chk('polygon(' in (tl['oct'] or ''), '초상화 프레임이 팔각 clip-path 아님: %s' % (tl['oct'],))
    chk(tl['rivets'] == 4, '초상화 다이아몬드 징 %s개 (4 기대)' % tl['rivets'])
    chk(tl['lvText'] == 'Lv.1', 'Lv 배지 텍스트 %r' % (tl['lvText'],))
    chk(tl['hpVal'] == '100/100' and tl['mpVal'] == '60/60', 'HP/MP 수치 표시 %s / %s' % (tl['hpVal'], tl['mpVal']))
    chk(tl['hpValSize'] and tl['hpValSize'] >= 8, 'HP 수치 글자 크기 %s' % tl['hpValSize'])
    chk(tl['hpIco'] and tl['mpIco'] and tl['ticks'] == 2, 'HP/MP 아이콘·눈금 %s %s %s' % (tl['hpIco'], tl['mpIco'], tl['ticks']))
    chk(tl['cmp'] == ['N', 'E', 'S', 'W'], '미니맵 나침반 각인 %s' % (tl['cmp'],))
    chk(tl['miniLabel'] == '작은 고향 마을', '미니맵 한글 라벨 %r' % (tl['miniLabel'],))
    # ② 상단 중앙 골드 뱃지
    g = it['gold']
    chk(abs(g['cx'] - w / 2) <= 2.0, '골드 뱃지 중앙 정렬 아님 (cx %.1f / %.1f)' % (g['cx'], w / 2))
    chk(g['t'] < 60, '골드 뱃지가 상단이 아님 (t %.1f)' % g['t'])
    chk(m['texts']['gold'] == '23' and m['texts']['lv'] == 'Lv.1', '초기 텍스트 %s / %s' % (m['texts']['gold'], m['texts']['lv']))
    # ③ 우상단 #63 앤틱 골드 금속 메달리온 4개(다크 에스프레소 배경 + 골드 테 + 베벨·그림자) + 바로 아래 퀘스트 1줄
    chk(m['menuCount'] == 4, '우상단 아이콘 %d개 (4 기대)' % m['menuCount'])
    for ms in m['menuStyle']:
        chk('radial-gradient' in (ms.get('bgImg') or ''), '#63 메뉴 메달리온 배경 그라데이션 없음: %s' % (ms.get('bgImg', ''))[:80])
        chk(ms['bw'] == '1px' and ms['bt'] == 'solid', '#63 메뉴 메달리온 골드 테 없음: %s %s' % (ms['bw'], ms['bt']))
        chk(ms['radius'] == '50%', '#63 메뉴 메달리온 원형 아님: %s' % ms['radius'])
        chk(ms['shadow'] != 'none' and 'inset' in ms['shadow'], '#63 메뉴 메달리온 베벨/그림자 없음: %s' % (ms['shadow'] or '')[:80])
        chk(ms['svgW'] is not None and 22 <= ms['svgW'] <= 30, '#63 메뉴 글리프 크기 %s (22~30 기대)' % ms['svgW'])
        chk(any('hv3-gold-metal' in (x or '') or 'hv3-gold-hi' in (x or '') for x in (ms['svgStroke'] + ms['svgFill'])), '#63 메뉴 글리프가 앤틱 골드 그라데이션 아님: %s' % ((ms['svgStroke'] + ms['svgFill'])[:4],))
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
        chk(not ot['hasSvg'], '%s 에 구형 라인 SVG 잔존' % ot['id'])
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
    chk(dod['w'] >= 40 and aut['w'] >= 36, '회피 %s / AUTO %s 크기 부족' % (dod['w'], aut['w']))
    out[name]['standalone'] = {'dodgeAtkGap': round(d_atk, 1), 'dodgeFanGap': round(d_fan, 1), 'slotAutoGap': round(gap_slot_auto, 1), 'autoDodgeGap': round(gap_auto_dodge, 1)}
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
    exp_hits = {'attack': 1, 'heavy': 1, 'dodge': 1, 'skill1': 1, 'skill2': 1, 'skill3': 1, 'potionHp': 1, 'potionMp': 1, 'bag': 1, 'rank': 1, 'quest': 2, 'menu': 1}
    for k, v in exp_hits.items():
        chk(hits.get(k) == v, '콜백 %s %s회 (기대 %d)' % (k, hits.get(k), v))
    out[name]['hits'] = hits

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
