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

  const menuStyle = menuBtns.map(el => { const cs = getComputedStyle(el); return { id: el.id, bg: cs.backgroundColor, bw: cs.borderTopWidth, bt: cs.borderTopStyle, shadow: cs.boxShadow }; });
  const orbitIds = ['tHeavy','hv3-tSkill1','hv3-tSkill2','hv3-tSkill3','tDodge','pBtnHp','pBtnMp'];
  const orbitTexts = orbitIds.map(id => {
    const el = document.getElementById(id);
    let text = null;
    if (el) { const c = el.cloneNode(true); c.querySelectorAll('.hv3-cbtn__cnt, .hv3-cbtn__cd').forEach(n => n.remove()); text = c.textContent.trim(); }
    return { id, text, aria: el ? el.getAttribute('aria-label') : null, hasSvg: !!(el && el.querySelector('svg')), hasCnt: !!(el && el.querySelector('.hv3-cbtn__cnt')) };
  });
  const atk = document.getElementById('tAtk');
  const atkCs = atk ? getComputedStyle(atk) : null;
  const atkInfo = atk ? { cls: atk.className, border: atkCs.borderTopColor, shadow: atkCs.boxShadow, bg: atkCs.backgroundImage } : null;
  const m = (window.__hud && window.__hud.getMetrics) ? window.__hud.getMetrics() : null;
  const st = document.getElementById('a1Stick'); const stCs = st ? getComputedStyle(st) : null;
  const expCs = document.getElementById('a1ExpBar') ? getComputedStyle(document.getElementById('a1ExpBar')) : null;
  return {
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    metrics: m ? { desk: m.desk, u: +m.u.toFixed(3), atk: m.atk, skill: m.skill, orbitR: m.orbitR, clusterInset: m.clusterInset, atkCx: Math.round(m.atkCx), atkCy: Math.round(m.atkCy), lvD: m.lvD, mmSize: m.mmSize, barW: m.barW, menuBtn: m.menuBtn, slotSize: m.slotSize, joyBase: m.joyBase, safe: m.safe } : null,
    items, slotRow: slotRowR, menuStyle, orbitTexts, atkInfo,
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
        chk(b['w'] >= 40 and b['h'] >= 40, '%s 터치 영역 < 40px (%.1f×%.1f)' % (k, b['w'], b['h']))
    chk(it['quest']['h'] >= 28 and it['quest']['w'] >= 40, '퀘스트 스트립 크기 %s×%s' % (it['quest']['w'], it['quest']['h']))
    chk(it['tAct']['hidden'], 'tAct(상호작용)는 기본 숨김')
    out[name]['touchTargets'] = tgt

    # ── 2. 겹침 0 ──
    #    ④ 원형 버튼들은 사각 바운딩박스가 아니라 원(반지름) 기준으로 간격을 잰다.
    import math
    cluster_ids = ['tAtk', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge', 'pBtnHp', 'pBtnMp']
    keys = ['lv', 'minimap', 'gold', 'menu0', 'menu1', 'menu2', 'menu3', 'quest',
            'slot0', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7',
            'tAtk', 'tHeavy', 'tDodge', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'pBtnHp', 'pBtnMp', 'exp']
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
    # ② 상단 중앙 골드 뱃지
    g = it['gold']
    chk(abs(g['cx'] - w / 2) <= 2.0, '골드 뱃지 중앙 정렬 아님 (cx %.1f / %.1f)' % (g['cx'], w / 2))
    chk(g['t'] < 60, '골드 뱃지가 상단이 아님 (t %.1f)' % g['t'])
    chk(m['texts']['gold'] == '23' and m['texts']['lv'] == 'Lv.1', '초기 텍스트 %s / %s' % (m['texts']['gold'], m['texts']['lv']))
    # ③ 우상단 실버 라인 아이콘 4개(네모 박스 0) + 바로 아래 퀘스트 1줄
    chk(m['menuCount'] == 4, '우상단 아이콘 %d개 (4 기대)' % m['menuCount'])
    for ms in m['menuStyle']:
        chk(ms['bg'] == 'rgba(0, 0, 0, 0)' and (ms['bw'] == '0px' or ms['bt'] == 'none') and ms['shadow'] == 'none', '메뉴 버튼에 네모 박스가 남음: %s' % ms)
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
        chk(ot['hasSvg'], '%s 버튼 아이콘 없음' % ot['id'])
        chk(ot['aria'], '%s 버튼 aria-label 없음' % ot['id'])
        if ot['id'] == 'pBtnHp' or ot['id'] == 'pBtnMp':
            chk(ot['hasCnt'], '%s 물약 수 뱃지 없음' % ot['id'])
    orbit_ids = ['tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge', 'pBtnHp', 'pBtnMp']
    for oid in orbit_ids:
        o = it[oid]
        chk(not o['hidden'], '%s 숨김' % oid)
        d = math.hypot(o['cx'] - atk['cx'], o['cy'] - atk['cy'])
        gap = d - (atk['w'] / 2 + o['w'] / 2)
        chk(gap >= 3.0, '%s 와 공격 버튼 간격 %.1fpx (<3)' % (oid, gap))
        chk(3.0 <= d - atk['w'] / 2 - o['w'] / 2, '%s 겹침' % oid)
    # ⑤ 하단 퀵슬롯 8칸 + EXP 바 + 숨은 조이스틱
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
    chk(_sx(st2['hpTf']) is not None and abs(_sx(st2['hpTf']) - 0.42) < 0.002 and abs(_sx(st2['mpTf']) - 0.25) < 0.002, 'HP/MP 필 %s / %s' % (st2['hpTf'], st2['mpTf']))
    chk(st2['hpAria'] == '42' and st2['mpAria'] == '25', 'HP/MP aria %s / %s' % (st2['hpAria'], st2['mpAria']))
    chk(st2['qCnt'] == '2/4' and st2['qCur'] == '고향의 아침', '퀘스트 갱신 %s %s' % (st2['qCnt'], st2['qCur']))
    chk(st2['potHp'] == '1' and st2['potMp'] == '0', '물약 수 갱신 %s / %s' % (st2['potHp'], st2['potMp']))
    chk(_sx(st2['expTf']) is not None and abs(_sx(st2['expTf']) - 0.5) < 0.002 and st2['expAria'] == '50', 'EXP 갱신 %s / %s' % (st2['expTf'], st2['expAria']))
    chk('cooling' in st2['cdAtk']['cls'] and st2['cdAtk']['text'] == '1.2' and st2['cdAtk']['cd'] == '0.500', '공격 쿨타임 %s' % (st2['cdAtk'],))
    chk('cooling' in st2['cdHeavy']['cls'] and st2['cdHeavy']['text'] == '0.6', '강공격 쿨타임 %s' % (st2['cdHeavy'],))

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
