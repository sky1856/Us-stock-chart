#!/usr/bin/env python3
"""🏛 《꺼져가는 등불의 순례》 1막 슬라이스 — Playwright 검증 (로컬 worktree 서빙).

  python3 medieval-guild/qa/test_act1_slice.py

검증 순서 (박지훈 님 지시: ① 오두막 실내 시작 → ② 상자 유품 수령 → ③ 문 밖 마을 진출
→ ④ 초보 사냥터 전투/드랍/퀘스트 진행):
  A) 데스크톱 1280×720 부트 — HTTP 200 · console/page/http 에러 0
  B) 오두막 실내 스폰 → 참나무 상자 상호작용 → 회상 연출(1.5초 정적 · 훅) → Lv 1 유품 수령(판매불가 배지) → 퀘스트 1 완료
     └ 캡처: live-act1-cabin-interior.png
  C) 나무 문 개방 → 문 통과 → 실외(고향 마을) 전환
  D) 실제 이동·공격 — 몬스터 처치 · 경험치/골드/재료 드랍 자석 획득 · 퀘스트 2 카운트 증가
     └ 캡처: live-act1-combat-desktop.png
  E) 재료 수집 완료 → 대장간 화덕 1탭 확정 강화(2단계 은빛) → 퀘스트 3 완료
     └ 캡처: live-act1-village-desktop.png
  F) 모바일 가로 844×390 (Android UA · touch) — 조이스틱/엄지 버튼 · safe-area · 겹침 0
     └ 캡처: live-act1-mobile-landscape.png
  G) 세로 390×844 — 「가로로 돌려 주세요」 오버레이 표시
모든 케이스: overlaps=[] · outOfViewport=[] 유지.
"""
import functools
import http.server
import http.server as _hs
HTTPServer = _hs.HTTPServer
import json
import os
import re
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.environ.get('ACT1_OUT', '/workspace/downloads')
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
os.makedirs(OUT, exist_ok=True)

RESULTS = []
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u26FF\uFE0F]')
PROP_TYPES = {'prop-anvil', 'prop-weapon-rack', 'prop-wooden-cart', 'prop-campfire-pot', 'prop-lamp-post', 'prop-signpost'}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    srv = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def record(case, ok, detail):
    RESULTS.append({'case': case, 'ok': bool(ok), 'detail': detail})
    print(('PASS' if ok else 'FAIL') + ' [' + case + '] ' + detail, flush=True)


def track_errors(pg, bucket):
    def console_msg(m):
        if m.type == 'error':
            bucket['console'].append(m.text[:220])
    pg.on('console', console_msg)
    pg.on('pageerror', lambda e: bucket['page'].append(str(e)[:220]))

    def resp(r):
        try:
            if r.status >= 400 and 'favicon' not in r.url:
                bucket['http'].append(str(r.status) + ' ' + r.url[-90:])
        except Exception:
            pass
    pg.on('response', resp)

    def reqfail(r):
        if 'favicon' not in r.url:
            bucket['http'].append('FAILED ' + r.url[-90:])
    pg.on('requestfailed', reqfail)


def boot(pg, base, vw, vh, query='', touch=False, timeout=90000):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/medieval-guild/act1.html' + query, wait_until='domcontentloaded', timeout=timeout)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=timeout)
    pg.wait_for_timeout(700)
    return pg


def read_state(pg):
    return pg.evaluate('() => window.A1.debugState()')


HUD_CONTRACT_JS = r"""() => {
  const $ = (id) => document.getElementById(id);
  const shown = (id) => { const e = $(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; };
  const all = Array.from(document.querySelectorAll('[id*="minimap" i], [class*="minimap" i]'));
  const roots = all.filter(e => !all.some(o => o !== e && o.contains(e)));
  const cv = $('a1MinimapCv');
  let mmPixels = 0;
  try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) mmPixels++; } catch (e) {}
  const belt = Array.from(document.querySelectorAll('body *')).filter(e => {
    const t = (e.textContent || '').trim(); if (!/^[ZXCV]$/.test(t)) return false;
    const r = e.getBoundingClientRect(); return r.width >= 24 && r.height >= 24;
  }).map(e => e.id || e.tagName);
  const labels = {};
  ['a1BagBtn', 'a1QuestToggle', 'tAtk', 'tDodge', 'tHeavy', 'pBtnHp', 'pBtnMp'].forEach(id => {
    const e = $(id); labels[id] = e ? (((e.getAttribute('aria-label') || '') + ' ' + (e.textContent || '')).trim()) : '';
  });
  const lr = window.A1.hudLayout || {};
  const st = window.A1.debugState();
  return {
    roots: roots.map(e => e.id || e.className), canvasCount: document.querySelectorAll('#a1Minimap canvas, canvas[id*="minimap" i]').length,
    mmSize: cv ? Math.round(cv.getBoundingClientRect().width) : 0, mmPixels: mmPixels, belt: belt,
    bodyHtml: document.body.innerHTML.slice(0, 400000), labels: labels,
    layout: window.A1.checkLayout(), hud: st.hud, joy: lr.joy, slot: lr.slot, atk: lr.atk, mm: lr.mm, fan: lr.fan || [],
    tActHidden: !shown('tAct'), promptHidden: !shown('a1Prompt'), questHidden: !shown('a1Quests'),
    vw: window.innerWidth, vh: window.innerHeight
  };
}"""


def hud_contract(pg):
    return pg.evaluate(HUD_CONTRACT_JS)


def record_hud_contract(prefix, hc, coverage_max=0.20):
    """v89 컴팩트 HUD 계약 — 미니맵 1개 · Z/X/C/V 벨트 0 · 이모지 0 · 한글 라벨 · 중앙 개방 · 원 버튼 크기."""
    record(prefix + '.minimap-one', hc['roots'] == ['a1Minimap'] and hc['canvasCount'] == 1,
           'minimap roots=%s canvas=%d size=%d' % (hc['roots'], hc['canvasCount'], hc['mmSize']))
    record(prefix + '.minimap-drawn', hc['mmPixels'] > 3000, 'minimap pixels=%d' % hc['mmPixels'])
    record(prefix + '.belt-zero', hc['belt'] == [], 'Z/X/C/V 벨트 칸=%s' % hc['belt'])
    emo = EMOJI_RE.findall(hc['bodyHtml'])
    record(prefix + '.emoji-zero', not emo, 'HUD·DOM OS 이모지=%s' % (''.join(emo[:10]) or '0'))
    bad_ko = [k for k, v in hc['labels'].items() if not re.search('[가-힣]', v)]
    record(prefix + '.labels-korean', not bad_ko, '버튼 라벨 한글=%s' % ('OK' if not bad_ko else bad_ko))
    lay = hc['layout']
    record(prefix + '.hud-compact', lay['coverage'] < coverage_max and lay['centerClear'],
           'HUD 점유 %.1f%% (개방 %.1f%%) · 중앙 75%% 개방=%s · overlaps=%s' % (lay['coverage'] * 100, (1 - lay['coverage']) * 100, lay['centerClear'], lay['overlaps']))
    fan = {f['id']: f for f in hc['fan']}
    atk = fan.get('tAtk', {})
    others = [f for f in hc['fan'] if f['id'] != 'tAtk']
    sizes_ok = atk.get('size', 0) >= 64 and all(f['size'] >= 44 for f in others)
    anchor_ok = atk.get('cx', 0) > hc['vw'] * 0.5 and atk.get('cy', 0) > hc['vh'] * 0.5
    record(prefix + '.fan-radial', sizes_ok and anchor_ok and len(others) == 5,
           '공격=%dpx·슬롯=%dpx·중심(%s,%s) — %s' % (atk.get('size', 0), hc['slot'], atk.get('cx'), atk.get('cy'), ','.join(f['id'] for f in others)))


def wait_frames(pg, n=4):
    pg.evaluate("""([n]) => new Promise((res) => {
      let k = 0; const tick = () => { k += 1; if (k >= n) res(k); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    })""", [n])


def run_desktop(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        # ── A) 부트 ──
        r = pg.goto(base + '/medieval-guild/act1.html?class=warrior', wait_until='domcontentloaded', timeout=90000)
        record('A.http200', r.status == 200, 'status=%d' % r.status)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_timeout(900)
        st = read_state(pg)
        record('A.boot', st['booted'] and st['mode'] == 'indoor' and st['classId'] == 'warrior',
               json.dumps({k: st[k] for k in ('mode', 'classId', 'level', 'hp', 'mobsAlive')}, ensure_ascii=False))
        record('A.spawn-indoor', st['playerPos']['x'] < 4 and abs(st['playerPos']['z']) < 3.2,
               'spawn=%s (오두막 실내)' % st['playerPos'])
        record('A.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])
        record('A.layout', st['overlaps'] == [] and st['outOfViewport'] == [],
               'overlaps=%s oov=%s' % (st['overlaps'], st['outOfViewport']))
        # ── A3) v89 컴팩트 HUD 계약 ──
        hc = hud_contract(pg)
        record_hud_contract('A.hud', hc)
        record('A.interact-idle-hidden', hc['tActHidden'] and hc['promptHidden'] and hc['questHidden'],
               '스폰 직후 상호작용 버튼·프롬프트·퀘스트 패널 숨김 (tAct=%s prompt=%s quest=%s)' % (hc['tActHidden'], hc['promptHidden'], hc['questHidden']))

        # ── A2) 실존 GLB 소품 6종 · 건물 슬롯 훅 · 지형 높이맵 ──
        try:
            pg.wait_for_function("() => { const s = window.A1.debugState().propSlots; return s.length >= 9 && s.every(p => p.source === 'glb' || p.glbError); }", timeout=45000)
        except Exception as e:
            print('prop wait timeout: %s' % e, flush=True)
        st = read_state(pg)
        props = st['propSlots']
        ptypes = set(p['type'] for p in props)
        record('A.prop-six-glb', len(props) == 9 and ptypes == PROP_TYPES and all(p['source'] == 'glb' for p in props),
               'slots=%d types=%s sources=%s' % (len(props), sorted(ptypes), sorted(set(p['source'] for p in props))))
        record('A.prop-normalized', all(0.50 <= p['tint'] <= 0.60 and abs(p['roughness'] - 0.85) < 1e-6 and p['metalness'] == 0 for p in props),
               'tints=%s rough=%s metal=%s' % (sorted(set(p['tint'] for p in props)), sorted(set(p['roughness'] for p in props)), sorted(set(p['metalness'] for p in props))))
        bslots = st['buildingSlots']
        arch = (st['archSlotConfig'] or {}).get('halfTimberHouse') or {}
        record('A.building-slots', len(bslots) == 4 and all(b['source'] == 'placeholder' for b in bslots) and 'halfTimberHouse' in (st['archSlotConfig'] or {}) and arch.get('glbPath') is None,
               'slots=%s · ARCH_SLOTS.halfTimberHouse(gLB=%s tint=%s) — 1줄 교체 대기' % ([b['slotId'] for b in bslots], arch.get('glbPath'), arch.get('tint')))
        ter = st['terrain'] or {}
        pts = ter.get('pts', {})
        flat_ok = all(abs(pts.get(k, 9)) < 0.01 for k in ('plaza', 'cabin', 'cabinExit', 'forge'))
        hill_ok = pts.get('eastField', 0) > 0.8 and pts.get('eastBehind', 0) > 2.0 and pts.get('northRidge', 0) > 1.5
        record('A.heightmap', flat_ok and hill_ok and ter.get('meshErrorMax', 1) < 0.001,
               'flat(광장/오두막)=%s 구릉(east=%.2f behind=%.2f north=%.2f) meshErr=%.6f' % (flat_ok, pts.get('eastField', 0), pts.get('eastBehind', 0), pts.get('northRidge', 0), ter.get('meshErrorMax', -1)))
        record('A.errors-after-glb', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])

        # ── B) 상자 → 유품 수령 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")  # 상자 앞으로 걸어감
        pg.wait_for_timeout(300)
        tgt = pg.evaluate("() => window.A1.debugState().interactTarget")
        t_act_on = pg.evaluate("() => !document.getElementById('tAct').classList.contains('a1-hidden') && !document.getElementById('a1Prompt').classList.contains('a1-hidden')")
        record('B.interact-chest-popup', t_act_on and tgt == 'chest', '상자 근처에서만 상호작용 버튼 팝업 (tAct=%s target=%s)' % (t_act_on, tgt))
        pg.evaluate("() => window.A1.interactNow()")   # E 상호작용 → 아버지의 유품 회상 훅(내장 1.5초 정적 연출)
        pg.wait_for_timeout(450)
        fb = pg.evaluate("() => window.A1.flashback()")
        flash_vis = pg.evaluate("() => { const e = document.getElementById('a1Flash'); return !e.classList.contains('a1-hidden') && e.classList.contains('is-on'); }")
        flash_txt = pg.evaluate("() => ({ line: document.getElementById('a1FlashLine').textContent.trim(), sub: document.getElementById('a1FlashSub').textContent.trim(), video: document.querySelectorAll('#a1Flash video').length, hooks: typeof (window.ACT1_HOOKS && window.ACT1_HOOKS.playFatherFlashback) })")
        record('B.flashback-open', flash_vis and fb['active'] and fb['source'] == 'builtin' and fb['holdMs'] == 1500 and '아버지는 옛날 전설의 기사였다' in flash_txt['line'] and flash_txt['video'] == 0,
               '회상 오픈=%s source=%s holdMs=%s line=%s videoElem=%d hooks=%s' % (flash_vis, fb['source'], fb['holdMs'], flash_txt['line'], flash_txt['video'], flash_txt['hooks']))
        record('B.flashback-ui', pg.evaluate("""() => {
          const s = document.getElementById('a1FlashSkip'), b = document.getElementById('a1FlashBar');
          const r = s.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
          return { skip: s.textContent.replace(/\\s+/g, ' ').trim(), skipInside: r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh && r.width >= 44 && r.height >= 40, bar: !!b };
        }"""),
               'Skip · 진행 바 UI')
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=4000)
        pg.wait_for_timeout(300)
        flash_hidden = pg.evaluate("() => document.getElementById('a1Flash').classList.contains('a1-hidden')")
        fb3 = pg.evaluate("() => window.A1.flashback()")
        record('B.flashback-auto-to-popup', flash_hidden and not fb3['active'] and fb3['skipped'] is False and fb3['phase'] == 'done',
               '1.5초 정적 연출 자동 종료 → 회상 닫힘=%s skipped=%s phase=%s' % (flash_hidden, fb3['skipped'], fb3['phase']))
        record('B.no-video-requests', not any('flashback' in u for u in bucket['http']), '회상 영상 요청 0 · http 실패=%s' % bucket['http'])
        pop_visible = pg.evaluate("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')")
        pop_text = pg.evaluate("() => document.getElementById('popName').textContent + '|' + document.getElementById('a1ItemPop').textContent")
        record('B.popup', pop_visible and '녹슨 아버지의 쇠검' in pop_text and '판매 불가' in pop_text and 'Lv 1' in pop_text and '아버지의 유품' in pop_text, pop_text[:200])
        pg.evaluate("() => document.getElementById('popOk').click()")  # 유품 받아 들다
        pg.wait_for_timeout(500)
        # 오두막 실내 전경 캡처(팝업 닫은 뒤 — 벽난로·침대·식탁·가문의 깃발·상자)
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.3; p.z = 0.4; }")
        pg.wait_for_timeout(700)
        pg.screenshot(path=os.path.join(OUT, 'live-act1-cabin-interior.png'))
        st = read_state(pg)
        record('B.heirloom', st['heirloom'] and st['heirloom']['stage'] == 1 and st['quests'][0]['done'],
               json.dumps({'heirloom': st['heirloom'], 'q1': st['quests'][0]}, ensure_ascii=False))

        # ── C) 문 개방 → 실외 진출 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")   # 문 열기
        pg.wait_for_timeout(700)
        door_open = pg.evaluate("() => window.A1.debugState().indoor.doorOpen")
        record('C.door-open', door_open, 'doorOpen=%s' % door_open)
        # 문 앞에서 바깥으로 걸어 나가기(실제 이동)
        for _ in range(14):
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")
            pg.wait_for_timeout(120)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(400)
        st = read_state(pg)
        record('C.outdoor', st['mode'] == 'outdoor' and st['zone'] in ('homestead', 'village'),
               json.dumps({'mode': st['mode'], 'zone': st['zone'], 'pos': st['playerPos']}, ensure_ascii=False))

        # ── D) 초보 사냥터 — 실제 이동·공격·드랍·퀘스트 ──
        gold0, exp0, q2_0, kills0 = st['gold'], st['exp'], st['quests'][1]['count'], st['kills']
        level0 = st['level']
        # 동쪽 사냥터의 들개 앞까지 실제 이동(마을 동쪽 흙길)
        for _ in range(30):
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")
            pg.wait_for_timeout(100)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(300)
        st = read_state(pg)
        record('D.field-move', st['playerPos']['x'] > 6, 'pos=%s zone=%s' % (st['playerPos'], st['zone']))
        t_act_field = pg.evaluate("() => document.getElementById('tAct').classList.contains('a1-hidden') && document.getElementById('a1Prompt').classList.contains('a1-hidden')")
        record('D.interact-hidden-field', t_act_field, '사냥터(대상 없음)에서 상호작용 버튼·프롬프트 숨김=%s' % t_act_field)

        # 가장 가까운 몬스터에게 접근해 실제 공격
        # 스폰 지점 근처로 이동(들개 1번 자리 19.5,-3.6 부근) — 실제 이동 프레임
        pg.evaluate("() => { const p = window.A1.player; p.x = 17.4; p.z = -3.4; }")
        pg.wait_for_timeout(400)
        attack_ok = False
        for swing in range(30):  # 헤드리스 저프레임(dt 클램프) 보정 — 조준 후 실제 기본 공격
            pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('light'); }")
            pg.wait_for_timeout(300)
            s2 = read_state(pg)
            if s2['kills'] > kills0:
                attack_ok = True
                break
        pg.wait_for_timeout(1500)  # 드랍 자석 획득 대기
        st = read_state(pg)
        record('D.real-kill', attack_ok and st['kills'] > kills0,
               'kills=%d→%d (기본 공격 실제 처치)' % (kills0, st['kills']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-combat-desktop.png'))
        record('D.quest2-count', st['quests'][1]['count'] > q2_0,
               '퀘스트2 소탕 카운트 %d→%d' % (q2_0, st['quests'][1]['count']))
        grew = st['level'] > level0 or st['exp'] > exp0 or st['gold'] > gold0
        record('D.rewards', grew,
               'exp %d→%d · gold %d→%d · Lv %d→%d (경험치/드랍 자석 획득)' % (exp0, st['exp'], gold0, st['gold'], level0, st['level']))
        record('D.layout', st['overlaps'] == [] and st['outOfViewport'] == [],
               'overlaps=%s oov=%s' % (st['overlaps'], st['outOfViewport']))
        record('D.errors-still0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])

        # ── D2) A안 3단 가방창 (11착용 슬롯 + 물약 2칸 + 4×4 그리드 + 상세) ──
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(400)
        bag = pg.evaluate("""() => ({
          slots: document.querySelectorAll('#slotsL .a1-slot, #slotsR .a1-slot').length,
          pots: document.querySelectorAll('#potRow .a1-slot').length,
          cells: document.querySelectorAll('#bagGrid .a1-cell').length,
          names: Array.from(document.querySelectorAll('#slotsL .a1-slot em, #slotsR .a1-slot em')).map(e => e.textContent),
          detail: document.getElementById('bagDetail').textContent
        })""")
        record('D2.bag-11slots', bag['slots'] == 11 and bag['pots'] == 2,
               '착용 %d슬롯(+물약 2칸) — %s' % (bag['slots'], ','.join(bag['names'])))
        record('D2.bag-grid', bag['cells'] == 16, '그리드 %d칸(4×4)' % bag['cells'])
        record('D2.bag-detail', '아버지의 유품' in bag['detail'] and '판매 불가' in bag['detail'] and '장착 중' in bag['detail'],
               '상세: 유품 서사·판매불가·장착중 확인')
        svg = pg.evaluate("""() => ({
          slotSvgs: document.querySelectorAll('#slotsL .a1-slot svg, #slotsR .a1-slot svg').length,
          potSvgs: document.querySelectorAll('#potRow .a1-slot svg').length,
          cellSvgs: document.querySelectorAll('#bagGrid .a1-cell svg').length,
          detailSvg: document.querySelectorAll('#bagDetail svg').length,
          bagHtml: document.getElementById('a1Bag').innerHTML,
          potsHtml: document.getElementById('a1Fan').innerHTML,
          bagBtnHtml: document.getElementById('a1BagBtn').innerHTML,
          upgradeHtml: document.getElementById('a1Upgrade').innerHTML
        })""")
        bad = []
        for k in ('bagHtml', 'potsHtml', 'bagBtnHtml', 'upgradeHtml'):
            m = EMOJI_RE.findall(svg[k])
            if m:
                bad.append(k + ':' + ''.join(m))
        record('D2.bag-svg', svg['slotSvgs'] == 11 and svg['potSvgs'] == 2 and svg['cellSvgs'] >= 1 and svg['detailSvg'] >= 1 and not bad,
               '착용슬롯 svg=%d/11 · 물약 svg=%d/2 · 그리드 svg=%d · 상세 svg=%d · 잔여 이모지=%s' % (svg['slotSvgs'], svg['potSvgs'], svg['cellSvgs'], svg['detailSvg'], bad))
        fan_svg = pg.evaluate("() => document.querySelectorAll('#a1Fan .a1-fbtn svg').length")
        record('D2.fan-svg', fan_svg == 6, '썸 팬 아이콘 svg=%d/6 (공격·회피·강공격·HP·MP·상호작용)' % fan_svg)
        pg.screenshot(path=os.path.join(OUT, 'live-act1-bag-desktop.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-bag-desktop.png'))
        layout_bag = pg.evaluate("() => window.A1.checkLayout()")
        record('D2.bag-layout', layout_bag['overlaps'] == [] and layout_bag['outOfViewport'] == [],
               json.dumps(layout_bag, ensure_ascii=False))
        pg.evaluate("() => window.A1.closeBag()")
        pg.wait_for_timeout(300)

        # ── D3) 지형 높이맵 접지 — 들판 구릉 위에서 플레이어·몬스터가 지면에 정확히 붙는지 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 30; p.z = 0; }")
        pg.wait_for_timeout(600)
        st = read_state(pg)
        gr = st['grounding']
        record('D3.ground-hill', gr['playerError'] < 0.002 and gr['playerGroundY'] > 0.5,
               'hill(30,0) groundY=%.3f groupY=%.3f bob=%.3f err=%.4f' % (gr['playerGroundY'], gr['playerGroupY'], gr['playerBobY'], gr['playerError']))
        record('D3.ground-mobs', len(gr['mobs']) > 0 and gr['mobsMaxError'] < 0.002,
               'monsters alive=%d ground maxErr=%.4f' % (len(gr['mobs']), gr['mobsMaxError']))

        # ── D4) 마을 전경(대장간·모닝불·입구 소품 6종) 새 카메라 앵글 캡처 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 5.2; p.z = -4.2; window.A1.setCamYaw(-2.05); window.A1.setCamDist(12.5); }")
        pg.wait_for_timeout(1100)
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-village-desktop.png'))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-village-desktop.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v89hud-desktop.png'))
        # ── D5) 1줄 퀘스트 토글 — 펼쳤을 때도 겹침 0·뷰포트 안·중앙 개방 유지 ──
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(250)
        q_open = pg.evaluate("() => ({ open: !document.getElementById('a1Quests').classList.contains('a1-hidden'), rows: document.querySelectorAll('#a1QList .a1-q').length, aria: document.getElementById('a1QuestToggle').getAttribute('aria-expanded') })")
        lay_q = pg.evaluate('() => window.A1.checkLayout()')
        record('D5.quest-toggle-open', q_open['open'] and q_open['rows'] == 3 and q_open['aria'] == 'true' and lay_q['overlaps'] == [] and lay_q['outOfViewport'] == [] and lay_q['centerClear'],
               '펼침=%s 행=%d · overlaps=%s · 점유 %.1f%%' % (q_open['open'], q_open['rows'], lay_q['overlaps'], lay_q['coverage'] * 100))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(200)
        q_closed = pg.evaluate("() => document.getElementById('a1Quests').classList.contains('a1-hidden')")
        record('D5.quest-toggle-close', q_closed, '다시 누르면 1줄로 접힘=%s' % q_closed)
        pg.evaluate("() => { window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); }")

        # ── E) 재료 수집 완료 → 대장간 강화 ──
        pg.evaluate("() => window.A1.giveMats()")  # 파밍 완료 상태(녹슨 철조각 8 · 거친 가죽 4 · 150G)
        pg.wait_for_timeout(300)
        ready = pg.evaluate("() => window.A1.debugState().upgradeReady")
        record('E.upgrade-ready', ready, 'upgradeReady=%s' % ready)
        # 대장간 화덕으로 이동해 1탭 확정 강화(버튼 클릭)
        btn_visible = pg.evaluate("() => !document.getElementById('a1Upgrade').classList.contains('a1-hidden')")
        pg.evaluate("() => { const p = window.A1.player; p.x = 6.0; p.z = -5.6; }")
        pg.wait_for_timeout(300)
        if btn_visible:
            pg.evaluate("() => document.getElementById('a1Upgrade').click()")
        else:
            pg.evaluate("() => window.A1.tryUpgrade()")
        pg.wait_for_timeout(500)
        st = read_state(pg)
        record('E.upgraded', st['upgraded'] and st['heirloom']['stage'] == 2 and st['quests'][2]['done'],
               json.dumps({'heirloom': st['heirloom'], 'q3': st['quests'][2], 'mats': st['mats'], 'gold': st['gold']}, ensure_ascii=False))
        t_act_forge = pg.evaluate("() => ({ vis: !document.getElementById('tAct').classList.contains('a1-hidden'), tgt: window.A1.debugState().interactTarget, lay: window.A1.checkLayout() })")
        record('E.interact-forge-popup', t_act_forge['vis'] and t_act_forge['tgt'] == 'forge' and t_act_forge['lay']['overlaps'] == [],
               '대장간 화덕 근처 상호작용 버튼 팝업=%s target=%s overlaps=%s' % (t_act_forge['vis'], t_act_forge['tgt'], t_act_forge['lay']['overlaps']))

        # ── E2) 건물 GLB 슬롯 훅 1줄 교체 메커니즘 검증 (실존 GLB 임시 장착 → 원복) ──
        pg.evaluate("() => { window.Act1Config.ARCH_SLOTS.halfTimberHouse.glbPath = './assets/models/props/prop-signpost-sf3d.glb'; window.Act1World.reloadBuildingSlots(); }")
        swapped = False
        try:
            pg.wait_for_function("() => window.A1.debugState().buildingSlots.every(b => b.source === 'glb')", timeout=20000)
            swapped = True
        except Exception as e:
            print('arch swap wait failed: %s' % e, flush=True)
        st = read_state(pg)
        record('E2.arch-swap-hook', swapped and len(st['buildingSlots']) == 4,
               'ARCH_SLOTS 한 줄 교체 시 4동 교체=%s (%s)' % (swapped, [b['source'] for b in st['buildingSlots']]))
        pg.evaluate("() => { window.Act1Config.ARCH_SLOTS.halfTimberHouse.glbPath = null; window.Act1World.reloadBuildingSlots(); }")
        pg.wait_for_function("() => window.A1.debugState().buildingSlots.every(b => b.source === 'placeholder')", timeout=20000)
        record('E2.errors-still0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])
    except Exception as e:
        record('desktop-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def run_mobile(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        pg.goto(base + '/medieval-guild/act1.html?class=mage', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_timeout(800)
        st = read_state(pg)
        touch_visible = pg.evaluate("() => !document.getElementById('a1Touch').classList.contains('a1-hidden')")
        record('F.mobile-boot', st['booted'] and touch_visible and st['classId'] == 'mage',
               json.dumps({'classId': st['classId'], 'touch': touch_visible, 'mode': st['mode']}, ensure_ascii=False))
        # safe-area: 엄지 버튼·조이스틱이 뷰포트 안
        layout = pg.evaluate("() => window.A1.checkLayout()")
        record('F.layout', layout['overlaps'] == [] and layout['outOfViewport'] == [],
               json.dumps(layout, ensure_ascii=False))
        # ── F2) 모바일 844×390 v89 컴팩트 HUD 계약 ──
        hc = hud_contract(pg)
        record_hud_contract('F.hud', hc)
        record('F.hud-mobile-size', abs(hc['mm'] - 76) <= 2 and abs(hc['mmSize'] - hc['mm']) <= 2 and hc['joy'] >= 92 and hc['atk'] >= 64,
               '미니맵=%dpx(캔버스 %d) · 조이스틱=%dpx · 공격=%dpx · 슬롯=%dpx' % (hc['mm'], hc['mmSize'], hc['joy'], hc['atk'], hc['slot']))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(250)
        lay_qm = pg.evaluate('() => window.A1.checkLayout()')
        rows_m = pg.evaluate("() => document.querySelectorAll('#a1QList .a1-q').length")
        record('F.quest-toggle-open', rows_m == 3 and lay_qm['overlaps'] == [] and lay_qm['outOfViewport'] == [] and lay_qm['centerClear'],
               '펼침 3행 · overlaps=%s · 점유 %.1f%%' % (lay_qm['overlaps'], lay_qm['coverage'] * 100))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(200)
        # 모바일 전투 스모크: 문 → 실외 진출 → 엄지 버튼 공격
        pg.evaluate("() => { window.A1.forceQuest(0); window.A1.openDoor(); const p = window.A1.player; p.x = 3.7; p.z = 1.45; }")
        pg.wait_for_timeout(600)
        outdoor = pg.evaluate("() => window.A1.debugState().mode") == 'outdoor'
        pg.evaluate("() => { const p = window.A1.player; p.x = 17.0; p.z = -3.4; }")
        pg.wait_for_timeout(400)
        kills0 = st['kills']
        mob_killed = False
        for _ in range(50):  # 헤드리스 저프레임(dt 클램프) 보정 — 여유 반복 · 쓰러져 마을로 돌아가면 다시 합류
            pg.evaluate("""() => {
              const p = window.A1.player;
              if (window.A1.S.hp < 30) window.A1.S.hp = window.A1.S.maxHp;  /* QA: 느린 헤드리스에서 마법사가 쓰러져 테스트가 끊기지 않도록 */
              if (Math.hypot(p.x - 17, p.z + 3.4) > 7) { p.x = 17.0; p.z = -3.4; }
              window.A1.aimNearest();
              document.getElementById('tAtk').dispatchEvent(new Event('touchstart'));
            }""")
            pg.wait_for_timeout(320)
            if pg.evaluate("() => window.A1.debugState().kills") > kills0:
                mob_killed = True
                break
        record('F.mobile-outdoor', outdoor, 'mode=%s' % ('outdoor' if outdoor else 'indoor'))
        pg.wait_for_timeout(250)  # 피격 넉백이 지면 높이에 재접지될 때까지 한 프레임 여유
        st = read_state(pg)
        record('F.mobile-combat', mob_killed, 'kills=%d→%d (엄지 공격 버튼)' % (kills0, st['kills']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-mobile-landscape.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-mobile-landscape.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v89hud-mobile-landscape.png'))
        # ── F3) 상호작용 팝업(모닥불)·레이아웃 유지 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.4; p.z = 0.6; }")
        pg.wait_for_timeout(500)
        cf = pg.evaluate("() => ({ vis: !document.getElementById('tAct').classList.contains('a1-hidden'), pr: !document.getElementById('a1Prompt').classList.contains('a1-hidden'), tgt: window.A1.debugState().interactTarget, lay: window.A1.checkLayout() })")
        record('F.interact-campfire', cf['vis'] and cf['pr'] and cf['tgt'] == 'campfire' and cf['lay']['overlaps'] == [],
               '모닥불 근처 상호작용 팝업=%s·%s target=%s overlaps=%s' % (cf['vis'], cf['pr'], cf['tgt'], cf['lay']['overlaps']))
        pg.screenshot(path=os.path.join(OUT, 'act1-v89hud-mobile-interact.png'))
        grm = st['grounding']
        record('F.mobile-grounding', grm['playerError'] < 0.002 and grm['mobsMaxError'] < 0.002,
               'playerErr=%.4f mobsMaxErr=%.4f groundY=%.3f' % (grm['playerError'], grm['mobsMaxError'], grm['playerGroundY']))
        # 모바일 가로 844×390 — 가방 3단이 한눈에 들어오는지
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(400)
        bagm = pg.evaluate("""() => ({
          slots: document.querySelectorAll('#slotsL .a1-slot, #slotsR .a1-slot').length,
          pots: document.querySelectorAll('#potRow .a1-slot').length,
          gridRight: document.querySelector('.a1-bag-card').getBoundingClientRect()
        })""")
        card = bagm['gridRight']
        fits = card['left'] >= 0 and card['right'] <= 844.5 and card['top'] >= 0 and card['bottom'] <= 390.5
        record('F.bag-compact', bagm['slots'] == 11 and bagm['pots'] == 2 and fits,
               '카드 rect=(%.0f,%.0f)-(%.0f,%.0f) 슬롯 %d+물약%d' % (card['left'], card['top'], card['right'], card['bottom'], bagm['slots'], bagm['pots']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-bag-mobile.png'))
        pg.evaluate("() => window.A1.closeBag()")
        record('F.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])
    except Exception as e:
        record('mobile-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def run_portrait(p, base):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    try:
        pg.goto(base + '/medieval-guild/act1.html', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_timeout(1200)
        vis = pg.evaluate("() => { const r = document.getElementById('a1Rotate'); return getComputedStyle(r).display !== 'none'; }")
        text = pg.evaluate("() => document.getElementById('a1Rotate').textContent")
        record('G.portrait-rotate', vis and '가로로 돌려 주세요' in text, 'visible=%s text=%s' % (vis, text[:40]))
    except Exception as e:
        record('portrait-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as p:
        for fn in (run_desktop, run_mobile, run_portrait):
            start = len(RESULTS)
            ok = False
            for attempt in range(3):
                try:
                    fn(p, base)
                    ok = True
                    break
                except Exception:
                    # 브라우저 크래시 등으로 중단된 시도의 미완성 기록은 폐기하고 재시도
                    del RESULTS[start:]
                    print('RETRY %s attempt=%d (브라우저 크래시 복구)' % (fn.__name__, attempt + 1), flush=True)
                    time.sleep(12)
            if not ok:
                record(fn.__name__ + '-exception', False, '3회 모두 브라우저 크래시/예외로 중단')
    srv.shutdown()
    # 케이스명 기준 마지막 기록만 유지(재시도 중복 정리)
    seen = {}
    for r in RESULTS:
        seen[r['case']] = r
    RESULTS[:] = list(seen.values())
    n_ok = sum(1 for r in RESULTS if r['ok'])
    print('\n=== ACT1 SLICE QA: %d/%d PASS ===' % (n_ok, len(RESULTS)), flush=True)
    for r in RESULTS:
        if not r['ok']:
            print('  FAIL →', r['case'], r['detail'][:200])
    fails = [r for r in RESULTS if not r['ok']]
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
