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
PROP_TYPES = {'prop-anvil', 'prop-weaponRack', 'prop-woodenCart', 'prop-campfirePot', 'prop-lampPost', 'prop-signpost'}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'   # keep-alive — HTTP/1.0 연결 종료 경쟁으로 인한 간헐적 ERR_EMPTY_RESPONSE 방지
    timeout = 5.0

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server():
    # 회상 시네마 영상(assets/video/father-flashback.mp4) 스트리밍 중에도 다른 요청이 막히지 않도록 스레드 서버
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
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
  const cdVars = ['tAtk', 'tHeavy', 'tDodge', 'pBtnHp', 'pBtnMp'].map(id => {
    const e = $(id); if (!e) return { id: id, missing: true };
    const b = getComputedStyle(e, '::before'), a = getComputedStyle(e, '::after');
    const cdt = e.querySelector('.a1-cd');
    return { id: id, cd: (e.style.getPropertyValue('--cd') || '').trim(), cdText: cdt ? cdt.textContent : null, cooling: e.classList.contains('cooling'),
      before: b.backgroundImage.slice(0, 80), after: a.backgroundImage.slice(0, 80), mask: (b.webkitMaskImage || b.maskImage || '').slice(0, 60) };
  });
  const svgs = Array.from(document.querySelectorAll('#a1Fan .a1-fbtn svg, #a1Tray .a1-fbtn svg'));
  const skillGrads = { sword: document.querySelectorAll('#tAtk svg linearGradient, #tAtk svg radialGradient').length,
    flame: document.querySelectorAll('#tHeavy svg linearGradient, #tHeavy svg radialGradient').length,
    dodge: document.querySelectorAll('#tDodge svg linearGradient, #tDodge svg radialGradient').length,
    hp: document.querySelectorAll('#pBtnHp svg linearGradient, #pBtnHp svg radialGradient').length,
    mp: document.querySelectorAll('#pBtnMp svg linearGradient, #pBtnMp svg radialGradient').length,
    extHref: svgs.filter(s => s.querySelector('[href], image')).length };
  return {
    roots: roots.map(e => e.id || e.className), canvasCount: document.querySelectorAll('#a1Minimap canvas, canvas[id*="minimap" i]').length,
    mmSize: cv ? Math.round(cv.getBoundingClientRect().width) : 0, mmPixels: mmPixels, belt: belt,
    bodyHtml: document.body.innerHTML.slice(0, 400000), labels: labels,
    layout: window.A1.checkLayout(), hud: st.hud, joy: lr.joy, slot: lr.slot, atk: lr.atk, mm: lr.mm, fan: lr.fan || [], tray: lr.tray || [],
    fanSvg: document.querySelectorAll('#a1Fan .a1-fbtn svg').length, traySvg: document.querySelectorAll('#a1Tray .a1-fbtn svg').length,
    cdVars: cdVars, skillGrads: skillGrads,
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
    # v3: 부채꼴 아크는 순수 전투 버튼만(회피·강공격·상호작용) — 대칭 호 + 버튼 간 겹침 없음(중심 거리 >= 반지름 합 - 1)
    arc = list(hc['fan'])
    arc_sep = True
    for i in range(len(arc)):
        for j in range(i + 1, len(arc)):
            d = ((arc[i]['cx'] - arc[j]['cx']) ** 2 + (arc[i]['cy'] - arc[j]['cy']) ** 2) ** 0.5
            if d < (arc[i]['size'] + arc[j]['size']) / 2 - 1:
                arc_sep = False
    arc_ids = [f['id'] for f in others]
    record(prefix + '.fan-radial', sizes_ok and anchor_ok and len(others) == 3 and arc_sep and set(arc_ids) == {'tDodge', 'tHeavy', 'tAct'},
           '공격=%dpx·슬롯=%dpx·중심(%s,%s) — 아크 [%s] 분리=%s' % (atk.get('size', 0), hc['slot'], atk.get('cx'), atk.get('cy'), ','.join(arc_ids), arc_sep))
    # v3: HP·MP 물약 2연슬롯 트레이 — 부채꼴에서 분리, 공격 버튼 왼쪽 아래, 아크·조이스틱과 겹침 0
    tray = list(hc['tray'])
    tray_ids = [f['id'] for f in tray]
    tray_ok = tray_ids == ['pBtnHp', 'pBtnMp'] and all(f['size'] >= 44 and f['cx'] > hc['vw'] * 0.5 and f['cy'] > hc['vh'] * 0.5 for f in tray)
    tray_left_of_atk = bool(tray) and atk.get('cx', 0) - atk.get('size', 0) / 2 > max(f['cx'] for f in tray) + 4
    tray_sep = True
    for t in tray:
        for a in arc:
            d = ((t['cx'] - a['cx']) ** 2 + (t['cy'] - a['cy']) ** 2) ** 0.5
            if d < (t['size'] + a['size']) / 2 - 1:
                tray_sep = False
    j = hc.get('joy') or 0
    if j:
        jx, jy, js = 10 + j / 2, hc['vh'] - 14 - j / 2, j
        for t in tray:
            d = ((t['cx'] - jx) ** 2 + (t['cy'] - jy) ** 2) ** 0.5
            if d < (t['size'] + js) / 2:
                tray_sep = False
    record(prefix + '.potion-tray', tray_ok and tray_left_of_atk and tray_sep,
           '트레이=%s · 공격 왼쪽=%s · 분리=%s' % ([(f['id'], f['cx'], f['cy'], f['size']) for f in tray], tray_left_of_atk, tray_sep))
    # v3: 앤틱골드 이중 베젤(::after conic-gradient + mask) · 쿨타임 원형 게이지(::before conic-gradient + --cd 0..1 + .a1-cd)
    cdv = hc.get('cdVars') or []
    cd_ok = len(cdv) == 5 and all((not c.get('missing')) and 'conic-gradient' in (c.get('before') or '') and 'conic-gradient' in (c.get('after') or '') and c.get('cdText') is not None for c in cdv)
    cd_ok = cd_ok and any(c.get('cd') not in ('', None) for c in cdv)
    record(prefix + '.hud-cd-gauge', cd_ok, '쿨타임 게이지·이중 베젤 5버튼: %s' % ','.join('%s(cd=%s)' % (c.get('id'), c.get('cd')) for c in cdv))
    # v3: 다층 그라데이션 스킬 아이콘(인라인 SVG · 외부 CDN 0)
    sg = hc.get('skillGrads') or {}
    grad_ok = sg.get('sword', 0) >= 3 and sg.get('flame', 0) >= 3 and sg.get('dodge', 0) >= 2 and sg.get('hp', 0) >= 3 and sg.get('mp', 0) >= 3 and sg.get('extHref', 1) == 0
    record(prefix + '.hud-skill-icons', grad_ok and hc.get('fanSvg') == 4 and hc.get('traySvg') == 2, '그라데이션=%s · 아크svg=%d/4 · 트레이svg=%d/2' % (sg, hc.get('fanSvg', -1), hc.get('traySvg', -1)))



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

        # ── A4) v2 신규 — 좌상단 반투명 퀘스트 추적기(HP/MP 바 아래) · 주/서브 탭 · [추적] · 금줄 · 여신 훅 · 다크엔진 오두막 실내 ──
        qb = pg.evaluate("""() => {
          const st = document.getElementById('a1Stats').getBoundingClientRect();
          const qb = document.getElementById('a1QuestToggle').getBoundingClientRect();
          const cs = getComputedStyle(document.getElementById('a1QuestToggle'));
          const hk = window.ACT1_HOOKS || {};
          return { st: [Math.round(st.left), Math.round(st.top), Math.round(st.bottom)], qb: [Math.round(qb.left), Math.round(qb.top), Math.round(qb.width), Math.round(qb.height)],
            left: Math.abs(qb.left - st.left) < 6, below: qb.top >= st.bottom - 2 && qb.top - st.bottom < 16,
            bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter || '', border: cs.borderTopColor,
            goddessHook: 'playGoddessDescent' in hk, goddessVideo: String(hk.goddessDescentVideoSrc || ''), hookFn: typeof hk.playGoddessDescent === 'function' };
        }""")
        record('A4.questbox-top-left', qb['left'] and qb['below'],
               '퀘스트 추적기 HP/MP 바 바로 아래 좌상단 (stats=%s quest=%s)' % (qb['st'], qb['qb']))
        record('A4.questbox-translucent', 'rgba(14, 12, 18, 0.48)' in qb['bg'] and 'blur' in qb['blur'] and '201, 164, 76' in qb['border'],
               '반투명 흑요석 유리 bg=%s blur=%s border=%s' % (qb['bg'], qb['blur'], qb['border']))
        record('A4.goddess-hook-global', qb['goddessHook'] and qb['hookFn'] and qb['goddessVideo'].endswith('assets/video/goddess-descent.mp4'),
               'window.ACT1_HOOKS.playGoddessDescent=%s · 강림 영상=%s (박지훈 님 승인 마스터)' % ('function' if qb['hookFn'] else 'none', qb['goddessVideo']))
        try:
            pg.wait_for_function("() => { const c = window.A1.debugState().cabin; return !!(c && c.ready === true); }", timeout=25000)
        except Exception as e:
            print('cabin wait timeout: %s' % e, flush=True)
        cab = pg.evaluate("() => window.A1.debugState().cabin")
        record('A4.cabin-darkengine', cab['ready'] is True and cab['moduleId'] == 'act1_cabin_interior_darkengine' and cab['colliders'] == 12 and cab['active'] is True and cab['layerVisible'] is True and not cab['error'] and (cab['stats'] or {}).get('triangles', 0) > 20000 and abs(cab['anchors']['chest']['x'] - (-0.15)) < 1e-6,
               '다크엔진 실내 ready=%s module=%s v%s triangles=%s colliders=%s bounds=%s layer=%s' % (cab['ready'], cab['moduleId'], cab['version'], (cab['stats'] or {}).get('triangles'), cab['colliders'], cab['bounds'], cab['layerVisible']))
        gd0 = pg.evaluate("() => { window.A1.refreshGuide(); return window.A1.debugState().guide; }")
        record('A4.trail-indoor', gd0['trailVisible'] and gd0['mode'] == 'indoor' and gd0['key'] == 'm0' and gd0['trailLen'] > 1.5 and gd0['markers'] >= 1,
               '금줄(실내) → 참나무 상자 · 길이 %.1fm · 마커 %d · key=%s' % (gd0['trailLen'], gd0['markers'], gd0['key']))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(250)
        sel = pg.evaluate("""() => ({
          tabs: Array.from(document.querySelectorAll('.a1-qtab')).map(e => e.textContent.trim()),
          rows: document.querySelectorAll('#a1QList .a1-q').length,
          tracked: (document.querySelector('#a1QList .a1-q.tracked .tx') || {}).textContent || '',
          trk: (document.querySelector('#a1QList .a1-q .trk') || {}).textContent || '',
          lay: window.A1.checkLayout()
        })""")
        record('A4.quest-selector-tabs', sel['tabs'] == ['주 퀘스트', '서브 퀘스트'] and sel['rows'] == 4 and sel['trk'] == '추적' and '오두막의 참나무 상자' in sel['tracked'] and sel['lay']['overlaps'] == [] and sel['lay']['centerClear'],
               '퀘스트 선택기 탭=%s 주 퀘스트 %d행 · 추적중=%s · overlaps=%s' % (sel['tabs'], sel['rows'], sel['tracked'], sel['lay']['overlaps']))
        pg.evaluate("() => document.getElementById('a1TabSub').click()")
        pg.wait_for_timeout(250)
        sub = pg.evaluate("() => ({ rows: Array.from(document.querySelectorAll('#a1QList .a1-q .tx')).map(e => e.textContent), on: document.getElementById('a1TabSub').classList.contains('on') })")
        record('A4.quest-subtab', sub['on'] and len(sub['rows']) == 3 and '광장의 여신 초코' in sub['rows'],
               '서브 퀘스트 탭=%s · %s' % (sub['on'], sub['rows']))
        pg.evaluate("() => { const row = document.querySelector('#a1QList .a1-q'); row.click(); }")
        pg.wait_for_timeout(300)
        tr = pg.evaluate("() => { const s = window.A1.debugState(); return { tracked: s.tracked, explicit: s.trackedExplicit, guide: s.guide, hidden: document.getElementById('a1Quests').classList.contains('a1-hidden'), cur: document.getElementById('a1QCur').textContent }; }")
        record('A4.track-select', tr['explicit'] == 's0' and tr['tracked'] and tr['tracked']['key'] == 's0' and tr['guide']['key'] == 's0' and tr['hidden'] and '여신' in tr['cur'],
               '[추적] 선택 → %s · 금줄 key=%s · 패널 닫힘=%s · 1줄="%s"' % (tr['tracked'], tr['guide']['key'], tr['hidden'], tr['cur']))
        pg.evaluate("() => window.A1.trackQuest('m0')")
        pg.wait_for_timeout(200)

        # ── A2) 다크엔진 3D 고향 마을 — 절차 건물 7동 · GLB 6종 11슬롯 · 실사 숲 · 충돌/스폰/높이 단일 기준 ──
        try:
            pg.wait_for_function("() => { const v = window.A1.debugState().village; return !!(v && v.ready === true && v.glb && Object.keys(v.glb).length === 6 && Object.values(v.glb).every(x => x === 'glb')); }", timeout=60000)
        except Exception as e:
            print('village wait timeout: %s' % e, flush=True)
        st = read_state(pg)
        vil = st['village'] or {}
        props = st['propSlots']
        ptypes = set(p['type'] for p in props)
        record('A.village-ready', vil.get('ready') is True and vil.get('hasRenderer') is True and vil.get('externalCamera') is True and not vil.get('error'),
               'ready=%s renderer=%s externalCamera=%s quality=%s scale=%s' % (vil.get('ready'), vil.get('hasRenderer'), vil.get('externalCamera'), vil.get('quality'), vil.get('renderScale')))
        record('A.village-buildings', vil.get('buildings') == 7 and len(st['buildingSlots']) == 7 and all(b['source'] == 'darkengine' for b in st['buildingSlots']),
               '절차 건물 %d동: %s' % (vil.get('buildings', 0), [b['slotId'] for b in st['buildingSlots']]))
        record('A.village-glb-props', len(props) == 11 and ptypes == PROP_TYPES and all(p['source'] == 'glb' for p in props),
               'GLB 슬롯=%d types=%s sources=%s' % (len(props), sorted(ptypes), sorted(set(p['source'] for p in props))))
        record('A.village-trees', vil.get('treeSource') == 'arden-kit' and ((vil.get('stats') or {}).get('meshes', 0) > 150),
               'treeSource=%s meshes=%s instanced=%s' % (vil.get('treeSource'), (vil.get('stats') or {}).get('meshes'), (vil.get('stats') or {}).get('instanced')))
        spw = vil.get('spawns') or {}
        cd = spw.get('cabinDoor') or {}
        bnd = vil.get('bounds') or {}
        record('A.village-collision', vil.get('circles') == 17 and bnd.get('maxX', 0) >= 44 and bnd.get('minZ', 0) <= -40,
               'circles=%s bounds=%s' % (vil.get('circles'), bnd))
        record('A.village-spawn-cabinDoor', abs(cd.get('x', 0) - (-19.3)) < 1e-6 and abs(cd.get('z', 0) - 16.0) < 1e-6 and abs((cd.get('yaw') or 0) - 1.5707963) < 1e-4 and all(spw.get(k) is not None for k in ('cabinDoor', 'squareCenter', 'forge', 'fieldExit')),
               'SPAWNS.cabinDoor=%s · 4곳=%s' % (json.dumps(cd, ensure_ascii=False), sorted(spw.keys())))
        ter = st['terrain'] or {}
        pts = ter.get('pts', {})
        flat_ok = all(abs(pts.get(k, 9)) < 0.01 for k in ('plaza', 'cabin', 'cabinExit', 'forge'))
        hill_ok = pts.get('eastField', 0) > 0.8 and pts.get('eastBehind', 0) > 2.0 and pts.get('northRidge', 0) > 1.5
        parity = vil.get('heightParity')
        record('A.heightmap', flat_ok and hill_ok and 0 <= ter.get('meshErrorMax', 9) < 0.001 and ter.get('heightSource') == 'act1_hometown_darkengine.getHeight' and parity is not None and parity < 1e-9,
               'flat(광장/오두막)=%s 구릉(east=%.2f behind=%.2f north=%.2f) meshErr=%s src=%s parity=%s' % (flat_ok, pts.get('eastField', 0), pts.get('eastBehind', 0), pts.get('northRidge', 0), ter.get('meshErrorMax'), ter.get('heightSource'), parity))
        record('A.errors-after-glb', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])

        # ── B) 상자 → 아버지의 회상 시네마 영상(ACT1_HOOKS.playFatherFlashback) → Skip → 유품 수령 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")  # 상자 앞으로 걸어감
        pg.wait_for_timeout(300)
        tgt = pg.evaluate("() => window.A1.debugState().interactTarget")
        t_act_on = pg.evaluate("() => !document.getElementById('tAct').classList.contains('a1-hidden') && !document.getElementById('a1Prompt').classList.contains('a1-hidden')")
        record('B.interact-chest-popup', t_act_on and tgt == 'chest', '상자 근처에서만 상호작용 버튼 팝업 (tAct=%s target=%s)' % (t_act_on, tgt))
        pg.evaluate("() => window.A1.interactNow()")   # E 상호작용 → 회상 훅(허가된 시네마 영상 assets/video/father-flashback.mp4)
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=6000)
        pg.wait_for_timeout(900)
        lid_crack = pg.evaluate("() => window.A1.debugState().cabin.chestTarget")
        record('B2.chest-lid-crack', abs(lid_crack - 0.42) < 1e-6, '상자 상호작용 → 회상 시작과 동시에 setChestOpen(%.2f) 살짝 열림' % lid_crack)
        fb = pg.evaluate("() => window.A1.flashback()")
        vid = pg.evaluate(r"""() => { const o = document.getElementById('a1FlashVideo'), v = document.getElementById('a1FlashVideoEl'), s = document.getElementById('a1FlashVideoSkip'), b = document.getElementById('a1FlashVideoBar');
          const r = o.getBoundingClientRect(), sr = s.getBoundingClientRect();
          return { full: Math.round(r.width) + 'x' + Math.round(r.height), src: v.getAttribute('src'), paused: v.paused, muted: v.muted,
            t: Math.round(v.currentTime * 100) / 100, dur: Math.round((v.duration || 0) * 100) / 100, ready: v.readyState, err: v.error ? v.error.code : null,
            skipText: s.textContent.replace(/\s+/g, ' ').trim(), skipIn: sr.left >= 0 && sr.top >= 0 && sr.right <= innerWidth && sr.bottom <= innerHeight && sr.width >= 44 && sr.height >= 40,
            fit: getComputedStyle(v).objectFit, bg: getComputedStyle(o).backgroundColor, builtinHidden: document.getElementById('a1Flash').classList.contains('a1-hidden'), bar: !!b }; }""")
        record('B.hook-video-open', fb['active'] and fb['source'] == 'hook' and fb['hookRegistered'] is True and fb['phase'] == 'running' and vid['builtinHidden'],
               'source=%s hookRegistered=%s phase=%s builtinHidden=%s' % (fb['source'], fb['hookRegistered'], fb['phase'], vid['builtinHidden']))
        record('B.video-overlay', vid['full'] == '1280x720' and str(vid['src']).endswith('assets/video/father-flashback.mp4') and (not vid['paused']) and vid['ready'] >= 2 and vid['err'] is None and vid['t'] > 0.05 and vid['dur'] > 15,
               json.dumps(vid, ensure_ascii=False))
        record('B.video-skip-ui', vid['skipIn'] and vid['skipText'].startswith('Skip') and vid['fit'] == 'contain' and vid['bg'] == 'rgb(0, 0, 0)' and vid['bar'],
               'Skip=%s(%s) fit=%s bg=%s bar=%s' % (vid['skipText'], vid['skipIn'], vid['fit'], vid['bg'], vid['bar']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-flashback-video.png'))
        # Skip › → ~0.5s 페이드아웃 → Lv 1 아버지의 유품 팝업
        t_skip = time.time()
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=5000)
        dt_skip = time.time() - t_skip
        pg.wait_for_timeout(350)
        fb3 = pg.evaluate("() => window.A1.flashback()")
        vid_hidden = pg.evaluate("() => document.getElementById('a1FlashVideo').classList.contains('a1-hidden')")
        record('B.video-skip-to-popup', fb3['active'] is False and fb3['phase'] == 'done' and vid_hidden and 0.3 <= dt_skip <= 3.0,
               'Skip → 팝업 %.2fs · 회상 overlay 숨김=%s phase=%s' % (dt_skip, vid_hidden, fb3['phase']))
        res_vid = pg.evaluate("() => performance.getEntriesByType('resource').map(e => e.name.split('/').pop()).filter(n => n.endsWith('.mp4'))")
        record('B.video-requested', 'father-flashback.mp4' in res_vid, '회상 영상 요청=%s (허가된 assets/video/father-flashback.mp4)' % res_vid)
        pop_visible = pg.evaluate("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')")
        pop_text = pg.evaluate("() => document.getElementById('popName').textContent + '|' + document.getElementById('a1ItemPop').textContent")
        record('B.popup', pop_visible and '녹슨 아버지의 쇠검' in pop_text and '판매 불가' in pop_text and 'Lv 1' in pop_text and '아버지의 유품' in pop_text, pop_text[:200])
        pg.evaluate("() => document.getElementById('popOk').click()")  # 유품 받아 들다
        try:
            pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=12000)
        except Exception as e:
            print('chest open wait timeout: %s' % e, flush=True)
        lid_open = pg.evaluate("() => window.A1.debugState().cabin")
        record('B2.chest-lid-open', lid_open['chestTarget'] == 1 and lid_open['chestOpen'] > 0.85,
               '유품 수령 → setChestOpen(1) 뚜껑 활짝 (target=%s open=%s)' % (lid_open['chestTarget'], lid_open['chestOpen']))
        pg.wait_for_timeout(500)
        # 오두막 실내 전경 캡처(팝업 닫은 뒤 — 벽난로·침대·식탁·가문의 깃발·상자)
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.3; p.z = 0.4; }")
        pg.wait_for_timeout(700)
        pg.screenshot(path=os.path.join(OUT, 'live-act1-cabin-interior.png'))
        st = read_state(pg)
        record('B.heirloom', st['heirloom'] and st['heirloom']['stage'] == 1 and st['quests'][0]['done'],
               json.dumps({'heirloom': st['heirloom'], 'q1': st['quests'][0]}, ensure_ascii=False))

        # ── C) 문 개방 → 실외 진출 — 모듈 SPAWNS.cabinDoor(-19.3, 16.0) 에 선다 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.A1.interactNow()")   # 문 열기
        pg.wait_for_timeout(700)
        door_open = pg.evaluate("() => window.A1.debugState().indoor.doorOpen")
        record('C.door-open', door_open, 'doorOpen=%s' % door_open)
        # 문 앞에서 바깥으로 걸어 나가기(실제 이동)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=20000)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(500)
        st = read_state(pg)
        record('C.outdoor', st['mode'] == 'outdoor' and st['zone'] == 'homestead',
               json.dumps({'mode': st['mode'], 'zone': st['zone'], 'pos': st['playerPos']}, ensure_ascii=False))
        record('C.outdoor-spawn-cabinDoor', abs(st['playerPos']['x'] - (-19.3)) < 1.2 and abs(st['playerPos']['z'] - 16.0) < 1.2 and st['grounding']['playerError'] < 0.002,
               '문밖 스폰=%s groundErr=%s' % (st['playerPos'], st['grounding']['playerError']))

        # ── D) 초보 사냥터 — 실제 이동·공격·드랍·퀘스트 ──
        gold0, exp0, q2_0, kills0 = st['gold'], st['exp'], st['quests'][1]['count'], st['kills']
        level0 = st['level']
        # 문밖(SPAWNS.cabinDoor)에서 동쪽으로 실제 이동 — 이제 문밖이 마을 진입 흙길 시작점이다
        pg.evaluate("() => window.A1.setCamYaw(0)")
        for _ in range(60):
            pg.evaluate("() => window.A1.setMoveVector(1, 0)")
            pg.wait_for_timeout(100)
            if pg.evaluate("() => window.A1.debugState().playerPos.x") > -13.5:
                break
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(300)
        st = read_state(pg)
        record('D.field-move', st['playerPos']['x'] > -13.5, '문밖 스폰(-19.3,16)에서 동쪽으로 실제 이동 → pos=%s zone=%s' % (st['playerPos'], st['zone']))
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
        fan_svg = pg.evaluate("() => ({ arc: document.querySelectorAll('#a1Fan .a1-fbtn svg').length, tray: document.querySelectorAll('#a1Tray .a1-fbtn svg').length })")
        record('D2.fan-svg', fan_svg['arc'] == 4 and fan_svg['tray'] == 2, '썸 아크 아이콘 svg=%d/4 · 물약 트레이 svg=%d/2 (공격·회피·강공격·상호작용 / HP·MP)' % (fan_svg['arc'], fan_svg['tray']))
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
        # ── D4) 마을 광장 첫 진입 → 여신 초코 강림 시네마 자동 1회(@MUSE 승인 goddess-descent.mp4) ──
        # 2026-12-25 지시: 자동 강림은 마을 입구가 아니라 광장 중앙 여신 성소 반경 ~4m 도달 시 —
        #  (1) 성소에서 먼 사냥터에 있을 때는 아직 재생되지 않았아야 하고
        far_g = pg.evaluate("() => { const g = window.A1.goddessShrine(), s = window.A1.debugState(); return { auto: g.autoPlayed, descents: g.descents, dG: Math.round(Math.hypot(s.playerPos.x - 4.0, s.playerPos.z - 0.35) * 10) / 10 }; }")
        record('D4.auto-not-at-entrance', far_g['auto'] is False and far_g['descents'] == 0 and far_g['dG'] > 4.0,
               '광장 밖(여신까지 %.1fm)에서는 강림 미재생 auto=%s descents=%s' % (far_g['dG'], far_g['auto'], far_g['descents']))
        #  (2) 성소 바로 앞(4.6, -2.6 → 여신까지 3.0m)으로 가면 자동 1회 재생
        pg.evaluate("() => { const p = window.A1.player; p.x = 4.6; p.z = -2.6; window.A1.setCamYaw(-2.05); window.A1.setCamDist(12.5); }")
        try:
            pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=10000)
        except Exception as e:
            print('goddess descent auto wait timeout: %s' % e, flush=True)
        # 실제 3D 기사 리그로 프레임이 무거워져 영상 디코딩 시작이 늦을 수 있다 — 재생 시각이 흐를 때까지 기다린다
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.12; }", timeout=8000)
        except Exception as e:
            print('goddess video currentTime wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(300)
        gdv = pg.evaluate(r"""() => { const o = document.getElementById('a1FlashVideo'), v = document.getElementById('a1FlashVideoEl'), s = document.getElementById('a1FlashVideoSkip'), g = window.A1.goddessShrine();
          const r = o.getBoundingClientRect(); return { full: Math.round(r.width) + 'x' + Math.round(r.height), src: v.getAttribute('src'), paused: v.paused, muted: v.muted, t: Math.round(v.currentTime * 100) / 100, dur: Math.round((v.duration || 0) * 100) / 100, ready: v.readyState, err: v.error ? v.error.code : null, label: o.getAttribute('aria-label'), skip: s.textContent.replace(/\s+/g, ' ').trim(), autoPlayed: g.autoPlayed, descents: g.descents, source: g.source, active: g.active }; }""")
        record('D4.goddess-descent-auto', gdv['full'] == '1280x720' and str(gdv['src']).endswith('assets/video/goddess-descent.mp4') and (not gdv['paused']) and gdv['ready'] >= 2 and gdv['err'] is None and gdv['t'] > 0.05 and gdv['dur'] > 10 and gdv['autoPlayed'] and gdv['descents'] == 1 and gdv['source'] == 'auto' and gdv['active'],
               '광장 첫 진입 → 강림 시네마 자동 1회 source=%s %s/%ss dur=%s ready=%s label=%s' % (gdv['source'], gdv['t'], gdv['dur'], gdv['dur'], gdv['ready'], gdv['label']))
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-goddess-descent.png'))
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        try:
            pg.wait_for_function("() => { const g = window.A1.goddessShrine(); return g.active === false && document.getElementById('a1FlashVideo').classList.contains('a1-hidden'); }", timeout=8000)
        except Exception as e:
            print('goddess descent skip wait timeout: %s' % e, flush=True)
        gd_after = pg.evaluate("() => { const g = window.A1.goddessShrine(); return { active: g.active, autoSkipped: g.autoSkipped, hidden: document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), descents: g.descents }; }")
        record('D4.goddess-descent-once', gd_after['active'] is False and gd_after['autoSkipped'] and gd_after['hidden'] and gd_after['descents'] == 1,
               'Skip → 페이드아웃 후 닫힘 hidden=%s autoSkipped=%s descents=%d (자동은 1회만)' % (gd_after['hidden'], gd_after['autoSkipped'], gd_after['descents']))
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.forceVillageRender()")
        pg.wait_for_timeout(250)
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-village-desktop.png'))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-village-desktop.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v89hud-desktop.png'))
        # ── D5) 1줄 퀘스트 토글 — 펼쳤을 때도 겹침 0·뷰포트 안·중앙 개방 유지 ──
        pg.evaluate("() => { const tm = document.getElementById('a1TabMain'); if (tm) tm.click(); }")
        pg.wait_for_timeout(200)
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(250)
        q_open = pg.evaluate("() => ({ open: !document.getElementById('a1Quests').classList.contains('a1-hidden'), rows: document.querySelectorAll('#a1QList .a1-q').length, aria: document.getElementById('a1QuestToggle').getAttribute('aria-expanded') })")
        lay_q = pg.evaluate('() => window.A1.checkLayout()')
        record('D5.quest-toggle-open', q_open['open'] and q_open['rows'] == 4 and q_open['aria'] == 'true' and lay_q['overlaps'] == [] and lay_q['outOfViewport'] == [] and lay_q['centerClear'],
               '펼침=%s 행=%d · overlaps=%s · 점유 %.1f%%' % (q_open['open'], q_open['rows'], lay_q['overlaps'], lay_q['coverage'] * 100))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(200)
        q_closed = pg.evaluate("() => document.getElementById('a1Quests').classList.contains('a1-hidden')")
        record('D5.quest-toggle-close', q_closed, '다시 누르면 1줄로 접힘=%s' % q_closed)
        pg.evaluate("() => { window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); }")

        # ── D6) 여신 초코 사당(광장 모닥불 곁) · 금줄(황금 등불 안내 길) · 축복 ──
        pg.evaluate("() => { window.A1.trackQuest('m1'); const p = window.A1.player; p.x = 3.0; p.z = 1.6; }")
        pg.wait_for_timeout(600)
        gd = pg.evaluate("() => { window.A1.refreshGuide(); const s = window.A1.debugState(); return { guide: s.guide, goddess: s.goddess, tgt: s.interactTarget, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim() }; }")
        record('D6.goddess-shrine-built', gd['goddess']['built'] and gd['goddess']['texLoaded'] and not gd['goddess']['error'] and gd['goddess']['glbPath'] is None and gd['goddess']['hookRegistered'] is True and abs(gd['goddess']['x'] - 4.0) < 1e-6,
               '여신 초코 사당 built=%s 텍스처=%s glbPath=%s 위치=(%.1f, %.2f) 훅=%s' % (gd['goddess']['built'], gd['goddess']['texLoaded'], gd['goddess']['glbPath'], gd['goddess']['x'], gd['goddess']['z'], gd['goddess']['hookRegistered']))
        record('D6.trail-outdoor', gd['guide']['trailVisible'] and gd['guide']['mode'] == 'outdoor' and gd['guide']['key'] == 'm1' and gd['guide']['trailLen'] > 5 and gd['guide']['markers'] >= 1,
               '금줄(실외) → 초보 사냥터 · 길이 %.1fm · 마커 %d · key=%s' % (gd['guide']['trailLen'], gd['guide']['markers'], gd['guide']['key']))
        record('D6.goddess-interact-popup', gd['tgt'] == 'goddess' and '여신' in gd['prompt'],
               '여신 초코 근처 상호작용 팝업 target=%s prompt=%s' % (gd['tgt'], gd['prompt']))
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-goddess-shrine-desktop.png'))
        pg.evaluate("() => { const S = window.A1.S; S.hp = 5; S.mp = 1; }")
        pg.evaluate("() => window.A1.interactNow()")
        # 자동 강림을 Skip 했으므로 사당 기도에서 다시 보여 준다 → Skip → ~0.5s 페이드 → 축복
        try:
            pg.wait_for_function("() => { const g = window.A1.goddessShrine(); const o = document.getElementById('a1FlashVideo'); return g.source === 'shrine' && g.active && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=6000)
        except Exception as e:
            print('goddess descent shrine wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(700)
        rep = pg.evaluate("() => ({ src: document.getElementById('a1FlashVideoEl').getAttribute('src'), paused: document.getElementById('a1FlashVideoEl').paused, g: window.A1.goddessShrine() })")
        record('D6.goddess-descent-replay', str(rep['src']).endswith('assets/video/goddess-descent.mp4') and rep['paused'] is False and rep['g']['source'] == 'shrine' and rep['g']['descents'] == 2,
               '사당 기도 → 건너뛴 강림 시네마 다시 보기 source=%s descents=%d' % (rep['g']['source'], rep['g']['descents']))
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        try:
            pg.wait_for_function("() => { const g = window.A1.goddessShrine(); return g.active === false && g.blessings >= 1; }", timeout=8000)
        except Exception as e:
            print('goddess blessing wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(300)
        bl = pg.evaluate("() => { const S = window.A1.S, g = window.A1.goddessShrine(), st = window.A1.debugState(); return { hp: S.hp, maxHp: S.maxHp, mp: S.mp, maxMp: S.maxMp, toast: document.getElementById('a1Toast').textContent, blessings: g.blessings, source: g.source, subDone: g.subDone, sub: st.subQuests[0] }; }")
        record('D6.goddess-blessing-full', bl['hp'] == bl['maxHp'] and bl['mp'] == bl['maxMp'] and bl['blessings'] == 1,
               '여신 축복 → HP/MP 완전 회복 hp=%d/%d mp=%d/%d · 축복 %d회' % (bl['hp'], bl['maxHp'], bl['mp'], bl['maxMp'], bl['blessings']))
        record('D6.goddess-blessing-msg', '그 등불은 아직 꺼지지 않았어. 내가 네 길을 비춰 줄게.' in bl['toast'],
               '축복 메시지: %s' % bl['toast'][-70:])
        record('D6.goddess-subquest', bl['subDone'] and bl['sub']['done'],
               '서브 퀘스트 완료 — %s' % bl['sub'])
        record('D6.errors-still0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])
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

        # ── E2) 다크엔진 마을 배선 계약 — 닻·충돌·경계·스폰·접지 그림자 ──
        anc = pg.evaluate("""() => { const W = window.Act1World; const v = W.villageInfo(); return { bounds: window.Act1Config.WORLD.bounds, campfire: W.campfirePos, circles: (W.colliders || []).length, spawn: W.getOutdoorSpawn(), blob: !!window.A1.player.group.getObjectByName('a1Blob'), heightSource: v.heightSource, error: v.error }; }""")
        record('E2.village-anchors', anc['campfire']['x'] == 1.45 and anc['campfire']['z'] == 0.75 and anc['circles'] == 17 and abs(anc['spawn']['x'] - (-19.3)) < 1e-6 and anc['bounds']['maxX'] >= 44 and anc['bounds']['minZ'] <= -40 and anc['blob'] and anc['heightSource'] == 'act1_hometown_darkengine.getHeight' and not anc['error'],
               json.dumps(anc, ensure_ascii=False))
        record('E2.errors-still0', not bucket['console'] and not bucket['page'] and not bucket['http'],
               json.dumps(bucket, ensure_ascii=False)[:400])

        # ── H) 실제 3D 주인공(Mixamo 17종 · viewer-apose v12) + 촌장집 실내 + 촌장님 빌보드 + 「아버지의 편지」 + 황금 리본 길잡이 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 18.5; p.z = -3.0; }")
        pg.wait_for_timeout(500)
        try:
            pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=60000)
        except Exception:
            pass
        hst = pg.evaluate("() => { const s = window.A1.debugState(); const r = window.A1.player.heroRig; return { hero: s.hero, fig: !!r && window.A1.player.fig === r.group, gender: window.A1.player.fig.userData.gender, hair: !!window.A1.player.fig.userData.hair, procWeaponVisible: window.A1.player.weapon ? window.A1.player.weapon.visible : null }; }")
        hh = hst['hero'] or {}
        record('H.hero-mixamo-ready', hh.get('ready') is True and hh.get('engine') == 'act1_hero_mixamo' and hh.get('mixamoClips') == 17 and hh.get('clips', 0) >= 60 and hh.get('bones') == 53 and not hh.get('error'),
               json.dumps({k: hh.get(k) for k in ('ready', 'engine', 'clips', 'mixamoClips', 'bones', 'error')}, ensure_ascii=False))
        record('H.hero-replaces-dummy', hst['fig'] and hst['gender'] in ('m', 'f') and (bool(hst['hair']) == (hst['gender'] == 'f')) and hst['procWeaponVisible'] is False,
               '더미→3D 기사 교체=%s · 절차 검 숨김=%s · gender=%s · hair=%s' % (hst['fig'], hst['procWeaponVisible'], hst['gender'], hst['hair']))
        record('H.hero-assets', (hh.get('cloth') or {}).get('mode') == 'cloth' and (hh.get('cloth') or {}).get('armorMeshes') == 0 and (hh.get('cloth') or {}).get('clothVisible', 0) >= 20 and hh.get('cape') and (hh.get('grip') or {}).get('sword') and (hh.get('grip') or {}).get('shield') and (hh.get('grip') or {}).get('head') and (hh.get('shield') or {}).get('topTiltDeg', 9) < 2.5,
               json.dumps({'cloth': hh.get('cloth'), 'grip': hh.get('grip'), 'shield': hh.get('shield')}, ensure_ascii=False)[:280])
        pg.evaluate("() => window.A1.pressAttack('light')")
        pg.wait_for_timeout(160)
        h_atk = pg.evaluate("() => { const h = window.A1.debugState().hero; return { clip: h.clip, one: h.oneShot }; }")
        record('H.hero-attack-clip', h_atk['clip'] in ('Mx_Slash_Down', 'Mx_Cast_Spell') and h_atk['one'] == h_atk['clip'], json.dumps(h_atk))
        pg.wait_for_timeout(900)
        pg.evaluate("() => window.A1.pressDodge()")
        pg.wait_for_timeout(150)
        h_dodge = pg.evaluate("() => { const h = window.A1.debugState().hero; return h.oneShot || h.clip; }")
        record('H.hero-dodge-clip', h_dodge in ('Roll', 'Mx_Run'), '회피 클립=%s' % h_dodge)
        try:
            pg.wait_for_function("() => { const h = window.A1.debugState().hero; return !h.oneShot; }", timeout=8000)
        except Exception:
            pass
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        try:
            pg.wait_for_function("() => window.A1.debugState().hero.clip === 'Mx_Walk'", timeout=5000)
        except Exception:
            pass
        h_walk = pg.evaluate("() => window.A1.debugState().hero.clip")
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        record('H.hero-walk-clip', h_walk == 'Mx_Walk', '이동 클립=%s' % h_walk)
        # 황금 리본 길잡이 — CatmullRom GLSL 2겹 리본 + 미세 입자 16 · 점/다이아몬드 0
        pg.evaluate("() => { const p = window.A1.player; p.x = 1.0; p.z = 3.0; window.A1.trackQuest('m1'); }")
        pg.wait_for_timeout(700)
        gd = pg.evaluate("() => { window.A1.refreshGuide(); return window.A1.debugState().guide; }")
        record('H.guide-ribbon', bool(gd) and gd.get('trailVisible') and gd.get('ribbonType') == 'catmull-glsl-2layer' and gd.get('ribbonLayers') == 2 and gd.get('particles') == 16 and gd.get('dots') == 0 and gd.get('floatBand') == [0.55, 0.95] and gd.get('ribbonSegs', 0) >= 8,
               json.dumps(gd, ensure_ascii=False)[:300])
        # 촌장집 문 → 실내 진입
        pg.evaluate("() => window.A1.trackQuest('m3')")
        pg.evaluate("() => { const p = window.A1.player; p.x = 1.9; p.z = -10.6; }")
        pg.wait_for_timeout(500)
        d_chief = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim(), g: window.A1.debugState().guide.key, t: window.A1.debugState().guide.trailVisible })")
        record('H.chiefdoor-prompt', d_chief['tgt'] == 'chiefDoor' and '촌장집' in d_chief['pr'] and d_chief['g'] == 'm3' and d_chief['t'],
               json.dumps(d_chief, ensure_ascii=False))
        try:
            pg.wait_for_function("() => { const c = window.A1.debugState().chief; return c && c.ready === true; }", timeout=40000)
        except Exception:
            pass
        pg.evaluate("() => window.A1.interactNow()")
        try:
            pg.wait_for_function("() => window.A1.debugState().mode === 'chief'", timeout=10000)
        except Exception:
            pass
        pg.wait_for_timeout(800)
        ch = pg.evaluate("() => { const s = window.A1.debugState(); return { mode: s.mode, pos: s.playerPos, chief: s.chief, guide: s.guide, zone: s.zone, overlaps: window.A1.checkLayout().overlaps }; }")
        chh = ch['chief'] or {}
        record('H.chief-enter', ch['mode'] == 'chief' and chh.get('moduleId') == 'act1_chief_house_darkengine' and chh.get('ready') and chh.get('layerVisible') and chh.get('colliders') == 13 and abs(ch['pos']['x'] - 2.82) < 0.2,
               json.dumps({k: ch[k] for k in ('mode', 'pos', 'zone')}, ensure_ascii=False))
        record('H.chief-billboard', (chh.get('chief') or {}).get('sprite') and (chh.get('chief') or {}).get('texLoaded') and abs((chh.get('chief') or {}).get('x', 0) - 0.62) < 0.05 and (chh.get('chief') or {}).get('height', 0) >= 1.5 and chh.get('letterHi', 1) <= 0.25,
               json.dumps(chh.get('chief'), ensure_ascii=False))
        record('H.chief-guide-indoor', ch['guide']['mode'] == 'indoor' and ch['guide']['key'] == 'm3' and ch['guide']['ribbonLayers'] == 2 and ch['overlaps'] == [],
               json.dumps(ch['guide'], ensure_ascii=False)[:240])
        # 촌장님 상호작용 → 「아버지의 편지」 팝업 → 수령 → 주퀘스트 done
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.85; p.z = -0.4; }")
        pg.wait_for_timeout(500)
        c_near = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
        record('H.chief-npc-prompt', c_near['tgt'] == 'chief' and '촌장' in c_near['pr'], json.dumps(c_near, ensure_ascii=False))
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        lg = pg.evaluate("() => ({ pop: !document.getElementById('a1LetterPop').classList.contains('a1-hidden'), txt: document.getElementById('letterName').textContent + ' / ' + document.getElementById('letterDesc').textContent.slice(0, 30), hi: window.A1.debugState().chief.letterHiTarget, open: window.A1.debugState().letter.popupOpen, received: window.A1.debugState().letter.received })")
        record('H.letter-popup', lg['pop'] and '아버지의 편지' in lg['txt'] and lg['hi'] == 1 and lg['open'] and not lg['received'],
               json.dumps(lg, ensure_ascii=False))
        pg.evaluate("() => document.getElementById('letterOk').click()")
        pg.wait_for_timeout(500)
        la = pg.evaluate("() => { const s = window.A1.debugState(); return { received: s.letter.received, q4: s.quests[3], tracked: s.tracked, pop: !document.getElementById('a1LetterPop').classList.contains('a1-hidden'), hi: s.chief.letterHi }; }")
        record('H.letter-receive-quest', la['received'] and la['q4']['done'] and not la['pop'] and not (la['tracked'] and la['tracked']['key'] == 'm3') and la['hi'] >= 0.9,
               json.dumps(la, ensure_ascii=False))
        # 나가기 → 실외 복귀(촌장집 앞)
        pg.evaluate("() => { const p = window.A1.player; p.x = 3.1; p.z = 1.5; }")
        pg.wait_for_timeout(400)
        d_out = pg.evaluate("() => window.A1.debugState().interactTarget")
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(600)
        ex = pg.evaluate("() => { const s = window.A1.debugState(); return { mode: s.mode, pos: s.playerPos, zone: s.zone, chiefActive: s.chief.active, layer: s.chief.layerVisible, overlaps: window.A1.checkLayout().overlaps }; }")
        record('H.chief-exit', d_out == 'chiefDoor' and ex['mode'] == 'outdoor' and abs(ex['pos']['x'] - 1.86) < 0.15 and abs(ex['pos']['z'] - (-10.19)) < 0.2 and not ex['chiefActive'] and not ex['layer'],
               json.dumps(ex, ensure_ascii=False))
        record('H.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'],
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
        mq = pg.evaluate("() => { const st = document.getElementById('a1Stats').getBoundingClientRect(), qb = document.getElementById('a1QuestToggle').getBoundingClientRect(); return { left: qb.left, top: qb.top, w: qb.width, below: qb.top >= st.bottom - 2, inView: qb.left >= 0 && qb.right <= innerWidth && qb.top >= 0 && qb.bottom <= innerHeight, bg: getComputedStyle(document.getElementById('a1QuestToggle')).backgroundColor }; }")
        record('F.questbox-left-mobile', mq['below'] and mq['inView'] and mq['left'] < 20 and mq['w'] <= 200 and 'rgba(14, 12, 18, 0.48)' in mq['bg'],
               '모바일 가로 좌상단 반투명 퀘스트 추적기 (%.0f,%.0f) w=%.0f bg=%s' % (mq['left'], mq['top'], mq['w'], mq['bg']))
        # ── F2) 모바일 844×390 v89 컴팩트 HUD 계약 ──
        hc = hud_contract(pg)
        record_hud_contract('F.hud', hc)
        record('F.hud-mobile-size', abs(hc['mm'] - 76) <= 2 and abs(hc['mmSize'] - hc['mm']) <= 2 and hc['joy'] >= 92 and hc['atk'] >= 64,
               '미니맵=%dpx(캔버스 %d) · 조이스틱=%dpx · 공격=%dpx · 슬롯=%dpx' % (hc['mm'], hc['mmSize'], hc['joy'], hc['atk'], hc['slot']))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(250)
        lay_qm = pg.evaluate('() => window.A1.checkLayout()')
        rows_m = pg.evaluate("() => document.querySelectorAll('#a1QList .a1-q').length")
        record('F.quest-toggle-open', rows_m == 4 and lay_qm['overlaps'] == [] and lay_qm['outOfViewport'] == [] and lay_qm['centerClear'],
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
        for _ in range(130):  # 헤드리스 저프레임(dt 클램프) 보정 — 실제 3D 기사 리그로 프레임이 무거워져(≈6fps) 공격 쿨타임이 게임시간으로 느리게 흐른다
            pg.evaluate("""() => {
              const p = window.A1.player, S = window.A1.S;
              if (S.hp < 30) S.hp = S.maxHp;  /* QA: 느린 헤드리스에서 마법사가 쓰러져 테스트가 끊기지 않도록 */
              if (S.mp < 20) S.mp = S.maxMp;  /* QA: 저프레임에서 마력 재생이 공격 소모를 못 따라가는 것 방지 */
              if (Math.hypot(p.x - 17, p.z + 3.4) > 7) { p.x = 17.0; p.z = -3.4; }
              window.A1.aimNearest();
              document.getElementById('tAtk').dispatchEvent(new Event('touchstart'));
            }""")
            pg.wait_for_timeout(320)
            if pg.evaluate("() => window.A1.debugState().kills") > kills0:
                mob_killed = True
                break
        if not mob_killed:
            print('MOBILE-COMBAT-DIAG', pg.evaluate("() => { const s = window.A1.debugState(); return { mode: s.mode, pos: s.playerPos, hp: s.hp, mp: s.mp, kills: s.kills, hero: s.hero.clip, frames: s.frames, fps: Math.round(s.fps || 0), mobsAlive: s.mobsAlive, proj: s.projectiles }; }"), flush=True)
        record('F.mobile-outdoor', outdoor, 'mode=%s' % ('outdoor' if outdoor else 'indoor'))
        pg.wait_for_timeout(250)  # 피격 넉백이 지면 높이에 재접지될 때까지 한 프레임 여유
        st = read_state(pg)
        record('F.mobile-combat', mob_killed, 'kills=%d→%d (엄지 공격 버튼)' % (kills0, st['kills']))
        pg.evaluate("() => window.A1.forceVillageRender()")
        pg.wait_for_timeout(250)
        pg.screenshot(path=os.path.join(OUT, 'live-act1-mobile-landscape.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v2-mobile-landscape.png'))
        pg.screenshot(path=os.path.join(OUT, 'act1-v89hud-mobile-landscape.png'))
        # ── F3) 상호작용 팝업(모닥불)·레이아웃 유지 + 광장 첫 진입 강림 시네마 자동 1회(모바일) ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.4; p.z = 0.6; }")
        try:
            pg.wait_for_function("() => { const g = window.A1.goddessShrine(); return g.autoPlayed === true; }", timeout=8000)
        except Exception as e:
            print('mobile goddess descent auto wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(500)
        cf = pg.evaluate("() => ({ vis: !document.getElementById('tAct').classList.contains('a1-hidden'), pr: !document.getElementById('a1Prompt').classList.contains('a1-hidden'), tgt: window.A1.debugState().interactTarget, lay: window.A1.checkLayout(), ov: !document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), src: document.getElementById('a1FlashVideoEl').getAttribute('src'), g: window.A1.goddessShrine().source })")
        record('F.interact-campfire', cf['vis'] and cf['pr'] and cf['tgt'] == 'campfire' and cf['lay']['overlaps'] == [],
               '모닥불 근처 상호작용 팝업=%s·%s target=%s overlaps=%s' % (cf['vis'], cf['pr'], cf['tgt'], cf['lay']['overlaps']))
        record('F.goddess-descent-auto-mobile', cf['ov'] and str(cf['src']).endswith('assets/video/goddess-descent.mp4') and cf['g'] == 'auto',
               '모바일 광장 진입 → 강림 시네마 자동 오버레이=%s source=%s src=%s' % (cf['ov'], cf['g'], cf['src']))
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        try:
            pg.wait_for_function("() => window.A1.goddessShrine().active === false", timeout=8000)
        except Exception as e:
            print('mobile goddess descent skip wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(200)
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
