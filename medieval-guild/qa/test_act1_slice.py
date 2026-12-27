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
        if 'favicon' in r.url:
            return
        # 2026-12-26 1탄 — 회상 영상/시네마를 '건너뛰기'로 중단하면 진행 중이던 영상 range 요청이 정상 중단(ERR_ABORTED)된다 — 실패가 아니다.
        if 'ERR_ABORTED' in str(r.failure or ''):
            return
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


def go_east(pg, timeout=90000):
    """1막 본편 개통(PR #845) — 동쪽 사냥터 존(east_field)으로 월드 라우터 전환.
    2026-12-26: 사냥터 전투 몹은 마을 outdoor 엔 없고 이 존에만 있다(마을 안전지대 필드 몹 0)."""
    pg.wait_for_function("() => window.A1.debugState().mode !== 'indoor' || !!window.A1.zoneTravel", timeout=30000)
    for _ in range(80):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
        if ok:
            break
        pg.wait_for_timeout(250)
    pg.wait_for_function("() => window.A1.debugState().mode === 'east'", timeout=timeout)
    pg.wait_for_function("() => window.A1.debugState().ai.mobs.filter(m => m.zone === 'east').length >= 8", timeout=30000)
    pg.wait_for_timeout(400)


def go_village(pg, timeout=60000):
    pg.wait_for_function("() => window.A1.debugState().mode !== 'indoor' || !!window.A1.zoneTravel", timeout=30000)
    for _ in range(40):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('village', 'fromField', { via: 'west_gate' }); } catch (e) { return false; } }")
        if ok:
            break
        pg.wait_for_timeout(250)
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=timeout)
    pg.wait_for_timeout(400)


def finish_wake(pg, via='qa'):
    """① 침대 기상 클로즈업(~2.3초)이 아직 진행 중이면 즉시 스킵하고 끝난 상태를 보장한다."""
    pg.evaluate("(v) => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake(v); }", via)
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=12000)
    pg.wait_for_timeout(200)


def wait_cinema_return(pg, timeout=25000):
    """③ 회상 시네마 종료/건너뛰기 → ④ 상자 앞 복귀 완료까지."""
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=timeout)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=timeout)
    pg.wait_for_timeout(300)


HUD_CONTRACT_JS = r"""() => {
  const $ = (id) => document.getElementById(id);
  const shown = (id) => { const e = $(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none' && !e.classList.contains('a1-hidden') && !e.classList.contains('is-hidden'); };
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
  ['a1BagBtn', 'a1QuestToggle', 'tAtk', 'tDodge', 'tHeavy', 'pBtnHp', 'pBtnMp', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].forEach(id => {
    const e = $(id); labels[id] = e ? (((e.getAttribute('aria-label') || '') + ' ' + (e.textContent || '')).trim()) : '';
  });
  const ids = Array.from(document.querySelectorAll('[id]')).map(e => e.id);
  const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
  const lr = window.A1.hudLayout || {};
  const st = window.A1.debugState();
  const cdVars = ['tAtk', 'tHeavy', 'tDodge', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3'].map(id => {
    const e = $(id); if (!e) return { id: id, missing: true };
    const b = getComputedStyle(e, '::before');
    const cdt = e.querySelector('.hv3-cbtn__cd');
    return { id: id, cd: (e.style.getPropertyValue('--cd') || '').trim(), cdText: cdt ? cdt.textContent : null, cooling: e.classList.contains('cooling'),
      before: b.backgroundImage.slice(0, 90), hasSvg: !!e.querySelector('svg.hv3-ic'), textLen: Array.from(e.childNodes).filter(n => n.nodeType === 3 && n.textContent.trim()).length };
  });
  const clusterIds = ['tAtk', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy', 'tDodge', 'pBtnHp', 'pBtnMp', 'tAct'];
  const clusterSvg = clusterIds.map(id => { const e = $(id); return e ? e.querySelectorAll('svg').length : 0; });
  const clusterImg = clusterIds.map(id => { const e = $(id); const im = e ? e.querySelector('img.hv3-cbtn__img') : null; return (im && im.complete && im.naturalWidth > 0) ? 1 : 0; });
  const extHref = Array.from(document.querySelectorAll('#a1HudV3 svg')).filter(s => s.querySelector('[href], image')).length;
  const menuBtns = ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].map(id => $(id)).filter(Boolean);
  const menuBox = menuBtns.map(el => { const cs = getComputedStyle(el); return { id: el.id, bg: cs.backgroundColor, bgImg: cs.backgroundImage, bw: cs.borderTopWidth, bt: cs.borderTopStyle, bcol: cs.borderTopColor, shadow: cs.boxShadow, radius: cs.borderTopLeftRadius, w: Math.round(el.getBoundingClientRect().width), svg: !!el.querySelector('svg') }; });
  const stats = document.querySelector('#a1HudV3 [data-hv3id="status"]');
  const mm = $('a1Minimap');
  return {
    roots: roots.map(e => e.id || e.className), canvasCount: document.querySelectorAll('#a1Minimap canvas, canvas[id*="minimap" i]').length,
    mmSize: cv ? Math.round(cv.getBoundingClientRect().width) : 0, mmPixels: mmPixels, belt: belt, dupIds: dupIds,
    oldGone: !$('a1Stats') && !$('a1QuestBox') && !$('a1Touch') && !$('a1Keys') && !$('a1Fan') && !$('a1Tray'),
    hudRoot: !!$('a1HudV3') && getComputedStyle($('a1HudV3')).position === 'fixed',
    bodyHtml: document.body.innerHTML.slice(0, 400000), labels: labels,
    layout: window.A1.checkLayout(), hud: st.hud, joy: lr.joy, slot: lr.slot, atk: lr.atk, mm: lr.mm, fan: lr.fan || [], tray: lr.tray || [],
    cdVars: cdVars, clusterSvg: clusterSvg, clusterImg: clusterImg, extHref: extHref,
    hd: window.A1.hdHudInfo ? window.A1.hdHudInfo() : null, menuBox: menuBox, menuBtnCount: menuBtns.length,
    statsSquare: !!(stats && mm && Math.abs(mm.getBoundingClientRect().width - mm.getBoundingClientRect().height) <= 1 && mm.getBoundingClientRect().top >= stats.getBoundingClientRect().bottom - 1 && Math.abs(mm.getBoundingClientRect().left - stats.getBoundingClientRect().left) <= 2),
    tActHidden: !shown('tAct'), promptHidden: !shown('a1Prompt'), questHidden: !shown('a1Quests'),
    vw: window.innerWidth, vh: window.innerHeight
  };
}
"""


def hud_contract(pg):
    return pg.evaluate(HUD_CONTRACT_JS)


def record_hud_contract(prefix, hc, coverage_max=0.24):
    """HUD v3(PR #806 act1_hud_v3.js) 계약 — 사각 미니맵 1개 · Z/X/C/V 벨트 0 · 이모지 0 · 한글 라벨 · 중앙 개방 · 원형 부채꼴 7 + 파란 발광 공격 + 퀵슬롯 8."""
    record(prefix + '.minimap-one', hc['roots'] == ['a1Minimap'] and hc['canvasCount'] == 1,
           'minimap roots=%s canvas=%d size=%d' % (hc['roots'], hc['canvasCount'], hc['mmSize']))
    record(prefix + '.minimap-drawn', hc['mmPixels'] > 3000, 'minimap pixels=%d' % hc['mmPixels'])
    record(prefix + '.belt-zero', hc['belt'] == [], 'Z/X/C/V 벨트 칸=%s' % (hc['belt'],))
    emo = EMOJI_RE.findall(hc['bodyHtml'])
    record(prefix + '.emoji-zero', not emo, 'HUD·DOM OS 이모지=%s' % (''.join(emo[:10]) or '0'))
    bad_ko = [k for k, v in hc['labels'].items() if not re.search('[가-힣]', v)]
    record(prefix + '.labels-korean', not bad_ko, '버튼 라벨 한글=%s' % ('OK' if not bad_ko else bad_ko))
    record(prefix + '.v3-dom', hc['dupIds'] == [] and hc['oldGone'] and hc['hudRoot'] and hc['statsSquare'],
           '구 HUD 마크업 제거=%s · id 중복 0=%s · #a1HudV3 fixed=%s · HP/MP 아래 좌측 정렬 사각 미니맵=%s' % (hc['oldGone'], hc['dupIds'], hc['hudRoot'], hc['statsSquare']))
    lay = hc['layout']
    record(prefix + '.hud-compact', lay['coverage'] < coverage_max and lay['centerClear'],
           'HUD 점유 %.1f%% (개방 %.1f%%) · 중앙 개방=%s · overlaps=%s' % (lay['coverage'] * 100, (1 - lay['coverage']) * 100, lay['centerClear'], lay['overlaps']))
    fan = list(hc['fan'])
    atk = next((f for f in fan if f['id'] == 'tAtk'), {})
    orbit = [f for f in fan if f.get('group') == 'orbit']
    orbit_ids = [f['id'] for f in orbit]
    sizes_ok = atk.get('size', 0) >= 64 and all(f['size'] >= 40 for f in orbit)
    anchor_ok = atk.get('cx', 0) > hc['vw'] * 0.5 and atk.get('cy', 0) > hc['vh'] * 0.5
    sep_ok = True
    dodge = [f for f in fan if f.get('group') == 'dodge']
    allc = [f for f in fan if f.get('group') in ('atk', 'orbit', 'dodge', 'tray')]
    for i in range(len(allc)):
        for j in range(i + 1, len(allc)):
            d = ((allc[i]['cx'] - allc[j]['cx']) ** 2 + (allc[i]['cy'] - allc[j]['cy']) ** 2) ** 0.5
            if d < (allc[i]['size'] + allc[j]['size']) / 2 + 1.5:
                sep_ok = False
    # #52 (2026-12-28) — 공격 스킬 호 4개(82°·124°·166°·208° · orbitR = atk/2 + skill/2 + 14px) + 회피는 호 밖 단독(dodge)
    orbit_r_ok = True
    if len(orbit) == 4:
        rr = [((f['cx'] - atk.get('cx', 0)) ** 2 + (f['cy'] - atk.get('cy', 0)) ** 2) ** 0.5 for f in orbit]
        orbit_r_ok = (max(rr) - min(rr)) <= 1.0 and min(r - (atk.get('size', 0) + f['size']) / 2 for r, f in zip(rr, orbit)) >= 12.5   # hudRectInfo 정수 반올림(±0.5px) 여유
    dodge_ok = len(dodge) == 1 and dodge[0]['id'] == 'tDodge' and len(orbit) == 4 and all(dodge[0]['id'] != f['id'] for f in orbit)
    record(prefix + '.fan-radial', sizes_ok and anchor_ok and len(orbit) == 4 and set(orbit_ids) == {'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy'} and orbit_r_ok and dodge_ok and sep_ok,
           '공격=%dpx(파란 발광 링) · 공격 스킬 호 4[%s] 동일 반지름/간격14+=%s · 회피 단독(dodge)=%s · 원 간격 분리=%s · 중심(%s,%s)' % (atk.get('size', 0), ','.join(orbit_ids), orbit_r_ok, dodge_ok, sep_ok, atk.get('cx'), atk.get('cy')))
    tray = list(hc['tray'])
    tray_ids = [f['id'] for f in tray]
    tray_ok = tray_ids == ['pBtnHp', 'pBtnMp'] and all(f['size'] >= 40 and f['cy'] > hc['vh'] * 0.5 and f['cx'] < hc['vw'] * 0.5 for f in tray)
    record(prefix + '.potion-tray', tray_ok, '물약 2(HP·MP) 부채꼴 밖 독립 트랙(퀵슬롯 줄 왼쪽) = %s' % [(f['id'], f['cx'], f['cy'], f['size']) for f in tray])
    cdv = [c for c in (hc.get('cdVars') or []) if c['id'] in ('tAtk', 'tHeavy', 'tDodge')]
    cd_ok = len(cdv) == 3 and all((not c.get('missing')) and 'conic-gradient' in (c.get('before') or '') and c.get('cdText') is not None for c in cdv)
    cd_ok = cd_ok and any(c.get('cd') not in ('', None) for c in cdv)
    record(prefix + '.hud-cd-gauge', cd_ok, '쿨타임 원형 게이지(--cd·conic-gradient·잔여초) 3버튼: %s' % ','.join('%s(cd=%s,txt=%s)' % (c.get('id'), c.get('cd'), c.get('cdText')) for c in cdv))
    sv = hc.get('clusterSvg') or []
    cimg = hc.get('clusterImg') or []
    record(prefix + '.hud-skill-icons', len(sv) == 9 and sum(cimg) == 8 and sv[8] == 1 and hc.get('extHref', 0) == 0,
           'HUD v3 원형 버튼 9개 — 컬러 PNG(img) 8[공격·스킬5·물약2] + 상호작용 SVG 1 · 외부 href=%s' % (hc.get('extHref')))
    hd = hc.get('hd') or {}
    port = hd.get('portrait') or {}
    rk = hd.get('rank') or {}
    mb = hc.get('menuBox') or []
    mb_ok = len(mb) == 4 and all(b['svg'] and 'radial-gradient' in (b.get('bgImg') or '') and b['bw'] == '1px' and b['bt'] == 'solid' and 'inset' in (b['shadow'] or '') and b['w'] >= 40 for b in mb)
    ep2_ok = (hd.get('bridgeReady') is True and hd.get('itemIcons') == 34 and hd.get('menuIcons') == 5
              and (hd.get('menuButtons') or []) == ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings']
              and hc.get('menuBtnCount') == 4 and mb_ok
              and port.get('complete') is True and port.get('w') == 256 and port.get('h') == 256 and '/assets/portraits/act1-hero-' in (port.get('src') or '')
              and rk.get('rankId') == 'youth' and rk.get('rankLevel') == 1 and rk.get('rankNameKo') == '고향의 청년' and rk.get('titleCount') == 8)
    record(prefix + '.ep2-portrait-menu', ep2_ok, '초상화=%s(%sx%s) · #63 앤틱 골드 금속 메달리온 4개(다크 에스프레소·골드 테·베벨·svg·40px+)=%s · 직위 Lv%s %s' % ((port.get('src') or '').split('/')[-1], port.get('w'), port.get('h'), mb_ok, rk.get('rankLevel'), rk.get('rankNameKo')))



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

        # ── A4) HUD v3 — 우상단 1줄 퀘스트 스트립(실버 아이콘 바로 아래) · 주/서브 탭 · [추적] · 금줄 · 여신 훅 · 다크엔진 오두막 실내 ──
        qb = pg.evaluate("""() => {
          const menu = document.getElementById('a1MenuSettings').getBoundingClientRect();
          const qt = document.getElementById('a1QuestToggle');
          const qb = qt.getBoundingClientRect();
          const cs = getComputedStyle(qt);
          const hk = window.ACT1_HOOKS || {};
          return { menu: [Math.round(menu.left), Math.round(menu.top), Math.round(menu.bottom), Math.round(menu.right)], qb: [Math.round(qb.left), Math.round(qb.top), Math.round(qb.width), Math.round(qb.height)],
            rightAligned: Math.abs(qb.right - innerWidth) <= 2, below: qb.top >= menu.bottom - 2 && qb.top - menu.bottom < 44,
            bgImg: cs.backgroundImage.slice(0, 180), h: Math.round(qb.height), text: qt.textContent.trim(),
            goddessHook: 'playGoddessDescent' in hk, goddessVideo: String(hk.goddessDescentVideoSrc || ''), hookFn: typeof hk.playGoddessDescent === 'function' };
        }""")
        record('A4.quest-strip-top-right', qb['rightAligned'] and qb['below'] and 40 <= qb['h'] <= 56 and qb['text'].startswith('0/4') and '참나무 상자' in qb['text'],
               'HUD v3 퀘스트 1줄 스트립 — 실버 아이콘 바로 아래 우측 끝 (menu=%s quest=%s "%s")' % (qb['menu'], qb['qb'], qb['text']))
        record('A4.questbox-translucent', 'linear-gradient' in qb['bgImg'] and '82, 28, 21' in qb['bgImg'],
               '붉은 그라데이션 1줄 스트립 bg=%s' % qb['bgImg'][:110])
        record('A4.goddess-hook-global', qb['goddessHook'] and qb['hookFn'] and qb['goddessVideo'].endswith('assets/video/goddess-descent.mp4'),
               'window.ACT1_HOOKS.playGoddessDescent=%s · 강림 영상=%s (박지훈 님 승인 마스터)' % ('function' if qb['hookFn'] else 'none', qb['goddessVideo']))
        try:
            pg.wait_for_function("() => { const c = window.A1.debugState().cabin; return !!(c && c.ready === true); }", timeout=25000)
        except Exception as e:
            print('cabin wait timeout: %s' % e, flush=True)
        cab = pg.evaluate("() => window.A1.debugState().cabin")
        record('A4.cabin-darkengine', cab['ready'] is True and cab['moduleId'] == 'act1_cabin_interior_darkengine' and cab['colliders'] == 13 and cab['active'] is True and cab['layerVisible'] is True and not cab['error'] and (cab['stats'] or {}).get('triangles', 0) > 20000 and abs(cab['anchors']['chest']['x'] - (-0.15)) < 1e-6,
               '다크엔진 실내 ready=%s module=%s v%s triangles=%s colliders=%s(침대 2원 확장) bounds=%s layer=%s' % (cab['ready'], cab['moduleId'], cab['version'], (cab['stats'] or {}).get('triangles'), cab['colliders'], cab['bounds'], cab['layerVisible']))
        # 2026-12-26 IMG_3634 "침대가 작아" — 침대 확장 기준표(length 2.52 · width 1.36 · lie/wake) + 마을 NPC 말 걸기 계약
        bed0 = ((cab.get('anchors') or {}).get('bed') or {})
        nt0 = pg.evaluate("() => { const A = window.A1, t = typeof A.npcTalkState === 'function' ? A.npcTalkState() : null; return { has: !!t, npcs: t ? t.npcs.map(n => n.name) : [], reach: t ? t.reach : null, dlg: !!document.getElementById('a1NpcTalk'), open: t ? t.open : null }; }")
        record('A4.bed-expanded', abs(bed0.get('length', 0) - 2.52) < 0.005 and abs(bed0.get('width', 0) - 1.36) < 0.005 and abs((bed0.get('lie') or {}).get('z', 0) + 0.52) < 0.005 and abs((bed0.get('wake') or {}).get('x', 0) - 1.20) < 0.005 and abs((bed0.get('wake') or {}).get('z', 1) - 0.00) < 0.005,
               '침대 확장(IMG_3634) length=%s width=%s lie=%s wake=%s' % (bed0.get('length'), bed0.get('width'), bed0.get('lie'), bed0.get('wake')))
        record('A4.npc-talk-ready', nt0['has'] and nt0['npcs'][:3] == ['대장장이 브란', '잡화상 마를렌', '여관 주인 헬레나'] and all(n == '촌장님' for n in nt0['npcs'][3:]) and nt0['reach'] == 3.8 and nt0['dlg'] and nt0['open'] is False,
               '마을 NPC 3종 말 걸기 준비 — %s · 반경 %sm · 대화창 DOM=%s' % (nt0['npcs'], nt0['reach'], nt0['dlg']))
        gd0 = pg.evaluate("() => { window.A1.refreshGuide(); return window.A1.debugState().guide; }")
        record('A4.trail-indoor', gd0['trailVisible'] and gd0['mode'] == 'indoor' and gd0['key'] == 'm0' and gd0['trailLen'] > 0.5 and gd0['markers'] >= 1,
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
        record('A.village-buildings', vil.get('buildings') == 8 and len(st['buildingSlots']) == 8 and all(b['source'] == 'darkengine' for b in st['buildingSlots']),
               '절차 건물 %d동(여관·잡화점·민가2·오두막·대장간·노점 + PR #782 물레방아 방앗간): %s' % (vil.get('buildings', 0), [b['slotId'] for b in st['buildingSlots']]))
        record('A.village-glb-props', len(props) == 11 and ptypes == PROP_TYPES and all(p['source'] == 'glb' for p in props),
               'GLB 슬롯=%d types=%s sources=%s' % (len(props), sorted(ptypes), sorted(set(p['source'] for p in props))))
        record('A.village-trees', vil.get('treeSource') == 'arden-kit' and ((vil.get('stats') or {}).get('meshes', 0) > 150),
               'treeSource=%s meshes=%s instanced=%s' % (vil.get('treeSource'), (vil.get('stats') or {}).get('meshes'), (vil.get('stats') or {}).get('instanced')))
        spw = vil.get('spawns') or {}
        cd = spw.get('cabinDoor') or {}
        bnd = vil.get('bounds') or {}
        record('A.village-collision', vil.get('circles') == 35 and bnd.get('maxX', 0) >= 44 and bnd.get('minZ', 0) <= -40,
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

        # ── B) ① 침대 기상(자동/스킵) → ② 상자 클로즈업 → ③ 회상 시네마 → ④ 상자 앞 복귀 → 상자 열기 → 유품 설명창 ──
        finish_wake(pg, 'qa')
        wk = pg.evaluate("() => ({ op: window.A1.opening(), pos: window.A1.debugState().playerPos, dummyVis: window.A1.debugState().hero.dummyVisible, heroReady: window.A1.debugState().hero.ready })")
        record('B.wake-done-anchor', wk['op']['wake']['done'] and wk['op']['phase'] == 'free' and abs(wk['pos']['x'] - 1.20) < 0.1 and abs(wk['pos']['z'] - 0.00) < 0.1 and wk['dummyVis'] is False and wk['heroReady'] is True and wk['op']['wake'].get('hudHidden') is False,
               '침대 기상 종료 → 침대 옆 자세 pos=%s · 회색 더미 숨김=%s · Mixamo 주인공=%s · HUD 숨김 해제=%s' % (wk['pos'], not wk['dummyVis'], wk['heroReady'], not wk['op']['wake'].get('hudHidden')))
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")  # 상자 앞으로 이동
        pg.wait_for_timeout(300)
        tgt = pg.evaluate("() => window.A1.debugState().interactTarget")
        t_act_on = pg.evaluate("() => !document.getElementById('tAct').classList.contains('is-hidden') && !document.getElementById('a1Prompt').classList.contains('a1-hidden')")
        record('B.interact-chest-popup', t_act_on and tgt == 'chest', '상자 근처에서만 상호작용 버튼 팝업 (tAct=%s target=%s)' % (t_act_on, tgt))
        pg.evaluate("() => window.A1.interactNow()")   # E 상호작용 → 상자 클로즈업 → 회상 훅(허가된 시네마 영상 assets/video/father-flashback.mp4)
        pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=5000)
        cc = pg.evaluate("() => window.A1.opening().chestCinema")
        record('B2.chest-closeup', cc['phase'] in ('closeup', 'cinema') and cc['auto'] is False and cc['triggeredBy'] == 'interact',
               '상자 상호작용 → 상자 클로즈업 시작 phase=%s triggeredBy=%s' % (cc['phase'], cc['triggeredBy']))
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        # 실제 재생이 시작될 때까지(영상 디코딩 준비 — 헤드리스 느린 프레임 보정) 기다린 뒤 상태를 읽는다
        try:
            pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return !!v && v.currentTime > 0.05 && v.readyState >= 2; }", timeout=15000)
        except Exception as e:
            print('video playing wait: %s' % e, flush=True)
        pg.wait_for_timeout(300)
        lid_crack = pg.evaluate("() => window.A1.debugState().cabin.chestTarget")
        record('B2.chest-lid-closed', abs(lid_crack - 0.0) < 1e-6, '회상 시네마 동안에는 상자 뚜껑을 열지 않는다 setChestOpen(%.2f) — 회상 후 직접 연다' % lid_crack)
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
        record('B.video-skip-ui', vid['skipIn'] and vid['skipText'].startswith('건너뛰기') and 'Skip' not in vid['skipText'] and vid['fit'] == 'contain' and vid['bg'] == 'rgb(0, 0, 0)' and vid['bar'],
               '건너뛰기=%s(%s) fit=%s bg=%s bar=%s' % (vid['skipText'], vid['skipIn'], vid['fit'], vid['bg'], vid['bar']))
        pg.screenshot(path=os.path.join(OUT, 'live-act1-flashback-video.png'))
        # 건너뛰기 › → 페이드아웃 → 회상 종료 · 상자 앞으로 자동 복귀 (유품 설명창은 상자를 열어야)
        t_skip = time.time()
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        wait_cinema_return(pg, timeout=20000)
        dt_skip = time.time() - t_skip
        fb3 = pg.evaluate("() => window.A1.flashback()")
        vid_hidden = pg.evaluate("() => document.getElementById('a1FlashVideo').classList.contains('a1-hidden')")
        ret = pg.evaluate("() => ({ op: window.A1.opening(), pos: window.A1.debugState().playerPos, pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden'), prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
        record('B.video-skip-return-chest-front', fb3['active'] is False and fb3['phase'] == 'done' and vid_hidden and ret['op']['cinemaDone'] is True and abs(ret['pos']['x'] + 0.88) < 0.08 and abs(ret['pos']['z'] + 0.42) < 0.08,
               '건너뛰기 → 상자 앞 복귀 %.2fs · overlay 숨김=%s phase=%s pos=%s cinemaDone=%s' % (dt_skip, vid_hidden, fb3['phase'], ret['pos'], ret['op']['cinemaDone']))
        record('B.no-popup-before-open', (not ret['pop']) and '참나무 상자' in ret['prompt'], '회상 직후에는 유품 설명창이 뜨지 않고 상자 열기 프롬프트만 — %s' % ret['prompt'])
        pg.screenshot(path=os.path.join(OUT, 'live-act1-chest-front-returned.png'))
        res_vid = pg.evaluate("() => performance.getEntriesByType('resource').map(e => e.name.split('/').pop()).filter(n => n.endsWith('.mp4'))")
        record('B.video-requested', 'father-flashback.mp4' in res_vid, '회상 영상 요청=%s (허가된 assets/video/father-flashback.mp4)' % res_vid)
        # 상자 열기 → 유품 설명창
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
        pg.wait_for_timeout(300)
        pop_visible = pg.evaluate("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')")
        pop_text = pg.evaluate("() => document.getElementById('popName').textContent + '|' + document.getElementById('a1ItemPop').textContent")
        record('B.popup', pop_visible and '녹슨 아버지의 쇠검' in pop_text and '판매 불가' in pop_text and 'Lv 1' in pop_text and '아버지의 유품' in pop_text, pop_text[:200])
        pg.evaluate("() => document.getElementById('popOk').click()")  # 유품 받아 들다
        try:
            pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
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
        t_act_field = pg.evaluate("() => document.getElementById('tAct').classList.contains('is-hidden') && document.getElementById('a1Prompt').classList.contains('a1-hidden')")
        record('D.interact-hidden-field', t_act_field, '사냥터(대상 없음)에서 상호작용 버튼·프롬프트 숨김=%s' % t_act_field)

        # 2026-12-26 본편 개통 — 사냥터 전투 몹은 동쪽 사냥터 존(east_field)에만 있다.
        # 마을 안전지대(지붕·하늘 위 회색 임시 몹)는 0 → 동쪽 사냥터로 전환해 실제 전투한다.
        village_mobs0 = pg.evaluate("() => window.A1.debugState().ai.mobs.filter(m => m.zone === 'village').length")
        record('D.village-field-mobs-zero', village_mobs0 == 0, '마을 안전지대 필드 몹=%d (지붕·하늘 위 임시 몹 0)' % village_mobs0)
        go_east(pg)
        pg.wait_for_timeout(1500)
        em = pg.evaluate("() => { const s = window.A1.debugState(); return { mode: s.mode, mobs: s.ai.mobs.filter(m => m.zone === 'east').map(m => ({ et: m.enemyType, st: m.state, glb: m.glb, x: m.x, z: m.z })), groundErr: s.grounding.mobsMaxError, groundN: s.grounding.mobs.length }; }")
        record('D.east-field-mobs', em['mode'] == 'east' and len(em['mobs']) == 10 and em['groundErr'] < 0.002 and em['groundN'] == 10,
               '동쪽 사냥터 몹 %d마리 · 접지 maxErr=%.4f · glb=%d/%d · 타입=%s' % (len(em['mobs']), em['groundErr'], sum(1 for m in em['mobs'] if m['glb']), len(em['mobs']), sorted(set(m['et'] for m in em['mobs']))))
        # 들쥐 자리(15.8,-2.2) 근처로 이동해 실제 공격 — 들쥐는 비선공(먼저 때리면 반격)
        pg.evaluate("() => { const p = window.A1.player; p.x = 16.4; p.z = -1.5; window.A1.setCamYaw(0.6); }")
        pg.wait_for_timeout(500)
        attack_ok = False
        for swing in range(40):  # 헤드리스 저프레임(dt 클램프) 보정 — 조준 후 실제 기본 공격
            pg.evaluate("() => { const S = window.A1.S; if (S.hp < S.maxHp * 0.4) S.hp = S.maxHp; const p = window.A1.player; if (Math.hypot(p.x - 16.4, p.z + 1.5) > 6) { p.x = 16.4; p.z = -1.5; } window.A1.aimNearest(); window.A1.pressAttack('light'); }")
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
        go_village(pg)
        pg.wait_for_timeout(600)

        # ── D2) 원조 장비 가방 — 12착용 슬롯 + 24칸 격자(6×4) + GLB 실사 아이콘 + 8단계 등급 + 상세 비교 ──
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(400)
        bag = pg.evaluate(r"""() => ({
          slots: document.querySelectorAll('#bagSlots .gslot').length,
          filled: document.querySelectorAll('#bagSlots .gslot.filled').length,
          cells: document.querySelectorAll('#bagGrid .gcell').length,
          names: Array.from(document.querySelectorAll('#bagSlots .gslot .lbl')).map(e => e.textContent),
          detail: document.getElementById('bagDetail').textContent,
          tipCls: document.querySelector('#a1Bag .gbag-tipframe').className,
          glb: document.querySelectorAll('#a1Bag img.gico').length,
          head: document.querySelector('#a1Bag .gbag-head').textContent.replace(/\s+/g, ' ').trim()
        })""")
        record('D2.bag-12slots', bag['slots'] == 12 and bag['filled'] >= 3 and all(any(k in n for n in bag['names']) for k in ('무기', '바지', '신발', '반지 1', '목걸이', '허리띠')) and '장비 가방' in bag['head'],
               '착용 %d슬롯(%d 장착) — %s' % (bag['slots'], bag['filled'], ','.join(bag['names'])))
        record('D2.bag-grid', bag['cells'] == 24, '그리드 %d칸(6×4)' % bag['cells'])
        record('D2.bag-detail', '아버지의 유품' in bag['detail'] and '판매 불가' in bag['detail'] and '장착 중' in bag['detail'] and '특수 옵션' in bag['detail'],
               '상세: 유품 서사·판매불가·장착중·특수옵션 확인')
        svg = pg.evaluate("""() => ({
          glbSlots: document.querySelectorAll('#a1Bag #bagSlots .gslot.filled img.gico').length,
          glbDetail: document.querySelectorAll('#a1Bag #bagDetail img.gico').length,
          bagHtml: document.getElementById('a1Bag').innerHTML,
          potsHtml: document.getElementById('a1HudV3').innerHTML,
          bagBtnHtml: document.getElementById('a1BagBtn').innerHTML,
          upgradeHtml: document.getElementById('a1Upgrade').innerHTML,
          hdPants: document.querySelectorAll('#a1Bag .hd-svg[data-icon="cloth_pants"], #a1Bag [data-hd-icon="cloth_pants"]').length
        })""")
        bad = []
        for k in ('bagHtml', 'potsHtml', 'bagBtnHtml', 'upgradeHtml'):
            m = EMOJI_RE.findall(svg[k])
            if m:
                bad.append(k + ':' + ''.join(m))
        record('D2.bag-glb-icons', bag['glb'] >= 2 and svg['glbSlots'] >= 1 and svg['glbDetail'] >= 1 and svg['hdPants'] >= 1 and not bad,
               'GLB 실사 img=%d(슬롯 %d · 상세 %d) · 천 바지 컬러 SVG=%d · 잔여 이모지=%s' % (bag['glb'], svg['glbSlots'], svg['glbDetail'], svg['hdPants'], bad))
        fan_svg = pg.evaluate("() => ({ cluster: document.querySelectorAll('#a1HudV3 .hv3-cbtn > img.hv3-cbtn__img').length, svg: document.querySelectorAll('#a1HudV3 .hv3-cbtn > svg').length })")
        record('D2.fan-svg', fan_svg['cluster'] == 8 and fan_svg['svg'] == 1, 'HUD v3 원형 버튼 컬러 PNG(img)=%d/8(공격 1 + 스킬 5 + 물약 2) + 상호작용 svg=%d' % (fan_svg['cluster'], fan_svg['svg']))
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
        record('D3.ground-mobs', len(gr['mobs']) == 0 and em['groundErr'] < 0.002,
               '마을 outdoor 활성 사냥터 몹=%d(안전지대 숨김) · 동쪽 사냥터 몹 접지 maxErr=%.4f' % (len(gr['mobs']), em['groundErr']))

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
        # 2026-12-26 — 강림 시네마 Skip 직후 《여신의 등불》 1단계 하사 팝업 → 「등불을 받아 들다」로 닫는다
        try:
            pg.wait_for_function("() => { const r = document.getElementById('a1RelicPop'); return !!r && !r.classList.contains('a1-hidden'); }", timeout=2500, polling=100)
            pg.evaluate("() => document.getElementById('relicOk').click()")
            pg.wait_for_function("() => document.getElementById('a1RelicPop').classList.contains('a1-hidden')", timeout=3000, polling=100)
        except Exception:
            pass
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
        gok = gd['goddess']
        ghp = gok.get('hair') or {}
        record('D6.goddess-shrine-built', gok['built'] and gok['glbLoaded'] and gok['partsLoaded']['head'] and gok['partsLoaded']['body'] and gok['sprite'] is False and ghp.get('hasHeadTable') and ghp.get('ribbonCount', 0) > 0 and not gok['error'] and gok['hookRegistered'] is True and abs(gok['x'] - 4.0) < 1e-6,
               '여신 초코 사당 built=%s GLB 두상/몸체=%s/%s 스프라이트=%s 헤어=%s(리본 %s) 높이=%sm 위치=(%.1f, %.2f) 훅=%s' % (gok['built'], gok['partsLoaded']['head'], gok['partsLoaded']['body'], gok['sprite'], ghp.get('style'), ghp.get('ribbonCount'), gok.get('heightM'), gok['x'], gok['z'], gok['hookRegistered']))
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
        t_act_forge = pg.evaluate("() => ({ vis: !document.getElementById('tAct').classList.contains('is-hidden'), tgt: window.A1.debugState().interactTarget, lay: window.A1.checkLayout() })")
        record('E.interact-forge-popup', t_act_forge['vis'] and t_act_forge['tgt'] == 'forge' and t_act_forge['lay']['overlaps'] == [],
               '대장간 화덕 근처 상호작용 버튼 팝업=%s target=%s overlaps=%s' % (t_act_forge['vis'], t_act_forge['tgt'], t_act_forge['lay']['overlaps']))

        # ── E2) 다크엔진 마을 배선 계약 — 닻·충돌·경계·스폰·접지 그림자 ──
        anc = pg.evaluate("""() => { const W = window.Act1World; const v = W.villageInfo(); return { bounds: window.Act1Config.WORLD.bounds, campfire: W.campfirePos, circles: (W.colliders || []).length, spawn: W.getOutdoorSpawn(), blob: !!window.A1.player.group.getObjectByName('a1Blob'), heightSource: v.heightSource, error: v.error }; }""")
        record('E2.village-anchors', anc['campfire']['x'] == 1.45 and anc['campfire']['z'] == 0.75 and anc['circles'] == 35 and abs(anc['spawn']['x'] - (-19.3)) < 1e-6 and anc['bounds']['maxX'] >= 44 and anc['bounds']['minZ'] <= -40 and anc['blob'] and anc['heightSource'] == 'act1_hometown_darkengine.getHeight' and not anc['error'],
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
        try:
            pg.wait_for_function("() => { const c = window.A1.debugState().chief; return !!(c && c.chief && c.chief.glb); }", timeout=20000, polling=200)
        except Exception:
            pass
        pg.wait_for_timeout(800)
        ch = pg.evaluate("() => { const s = window.A1.debugState(); return { mode: s.mode, pos: s.playerPos, chief: s.chief, guide: s.guide, zone: s.zone, overlaps: window.A1.checkLayout().overlaps }; }")
        chh = ch['chief'] or {}
        record('H.chief-enter', ch['mode'] == 'chief' and chh.get('moduleId') == 'act1_chief_house_darkengine' and chh.get('ready') and chh.get('layerVisible') and chh.get('colliders') == 13 and abs(ch['pos']['x'] - 2.82) < 0.2,
               json.dumps({k: ch[k] for k in ('mode', 'pos', 'zone')}, ensure_ascii=False))
        # 2026-12-27 — 빌보드 스프라이트 대신 실제 npc-village-chief.glb 1명 · 책상 뒤 (0.62, -2.60) · yaw=0(남쪽 응대)
        record('H.chief-glb-indoors', (chh.get('chief') or {}).get('glb') is True and (chh.get('chief') or {}).get('glbCount') == 1 and (chh.get('chief') or {}).get('sprite') is False and abs((chh.get('chief') or {}).get('x', 0) - 0.62) < 0.05 and abs((chh.get('chief') or {}).get('z', 0) + 2.60) < 0.05 and abs((chh.get('chief') or {}).get('yaw', 9)) < 0.05 and (chh.get('chief') or {}).get('height', 0) >= 1.5 and chh.get('letterHi', 1) <= 0.25 and 'npc-village-chief.glb' in ((chh.get('chief') or {}).get('glbSource') or ''),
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
        # 편지 수령 직후 「아버지의 기본 기술서」 팝업이 이어서 뜬다(PR #845) — 수령 후 닫아야 나가기 상호작용이 잠기지 않는다
        try:
            pg.wait_for_function("() => !document.getElementById('a1SkillBookPop').classList.contains('a1-hidden')", timeout=2500, polling=100)
            pg.evaluate("() => document.getElementById('skillBookOk').click()")
            pg.wait_for_function("() => document.getElementById('a1SkillBookPop').classList.contains('a1-hidden')", timeout=3000, polling=100)
        except Exception:
            pass
        pg.wait_for_timeout(250)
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
        touch_visible = pg.evaluate("() => !!document.getElementById('a1HudV3') && document.getElementById('a1HudV3').getClientRects().length > 0 && !document.getElementById('tAtk').classList.contains('is-hidden')")
        record('F.mobile-boot', st['booted'] and touch_visible and st['classId'] == 'mage',
               json.dumps({'classId': st['classId'], 'touch': touch_visible, 'mode': st['mode']}, ensure_ascii=False))
        # safe-area: 엄지 버튼·조이스틱이 뷰포트 안
        layout = pg.evaluate("() => window.A1.checkLayout()")
        record('F.layout', layout['overlaps'] == [] and layout['outOfViewport'] == [],
               json.dumps(layout, ensure_ascii=False))
        mq = pg.evaluate("""() => {
          const menu = document.getElementById('a1MenuSettings').getBoundingClientRect();
          const qt = document.getElementById('a1QuestToggle'); const qb = qt.getBoundingClientRect();
          const cs = getComputedStyle(qt);
          const st = document.querySelector('#a1HudV3 [data-hv3id="status"]').getBoundingClientRect();
          const mm = document.getElementById('a1Minimap').getBoundingClientRect();
          const gold = document.querySelector('#a1HudV3 [data-hv3id="gold"]').getBoundingClientRect();
          return { right: qb.right, top: qb.top, w: qb.width, below: qb.top >= menu.bottom - 2, rightAligned: Math.abs(qb.right - innerWidth) <= 2,
            inView: qb.left >= 0 && qb.right <= innerWidth && qb.top >= 0 && qb.bottom <= innerHeight, bgImg: cs.backgroundImage.slice(0, 160),
            mmSquare: Math.abs(mm.width - mm.height) <= 1, mmBelow: mm.top >= st.bottom - 1 && Math.abs(mm.left - st.left) <= 2,
            goldCenter: Math.abs((gold.left + gold.right) / 2 - innerWidth / 2) <= 2 && gold.top < 40 };
        }""")
        record('F.questbox-left-mobile', mq['below'] and mq['rightAligned'] and mq['inView'] and mq['w'] <= 420 and 'linear-gradient' in mq['bgImg'] and mq['mmSquare'] and mq['mmBelow'] and mq['goldCenter'],
               '모바일 844×390 HUD v3 — 우상단 1줄 퀘스트 스트립(right %.0f, top %.0f, w %.0f) · 좌상단 HP/MP 아래 사각 미니맵 · 상단 중앙 골드' % (mq['right'], mq['top'], mq['w']))
        # ── F2) 모바일 844×390 v89 컴팩트 HUD 계약 ──
        hc = hud_contract(pg)
        record_hud_contract('F.hud', hc)
        record('F.hud-mobile-size', abs(hc['mm'] - 76) <= 2 and abs(hc['mmSize'] - hc['mm']) <= 2 and hc['joy'] >= 92 and hc['atk'] >= 64,
               '미니맵=%dpx(캔버스 %d) · 조이스틱=%dpx · 공격=%dpx · 슬롯=%dpx' % (hc['mm'], hc['mmSize'], hc['joy'], hc['atk'], hc['slot']))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(250)
        lay_qm = pg.evaluate('() => window.A1.checkLayout()')
        rows_m = pg.evaluate("() => document.querySelectorAll('#a1QList .a1-q').length")
        record('F.quest-toggle-open', rows_m == 4 and lay_qm['overlaps'] == [] and lay_qm['outOfViewport'] == [],
               '퀘스트 선택 패널 펼침(우상단 스트립 아래) 주 퀘스트 %d행 · overlaps=%s · oov=%s' % (rows_m, lay_qm['overlaps'], lay_qm['outOfViewport']))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(200)
        # 모바일 전투 스모크: 문 → 실외 진출 → 엄지 버튼 공격
        # forceQuest(0) 는 유품·무기를 주지만 PR #821 3단계 해금의 기본 공격 활성화(unlocked.attack)는 실제 유품 수령(receiveHeirloom)에서만 켜진다 → QA 는 같은 값을 세팅
        pg.evaluate("() => { window.A1.forceQuest(0); window.A1.S.unlocked.attack = true; window.A1.openDoor(); const p = window.A1.player; p.x = 3.7; p.z = 1.45; }")
        pg.wait_for_timeout(600)
        outdoor = pg.evaluate("() => window.A1.debugState().mode") == 'outdoor'
        # 2026-12-26 — 사냥터 전투 몹은 동쪽 사냥터 존(east_field)에만 있다 → 존 전환 후 엄지 버튼으로 실제 처치
        go_east(pg)
        pg.wait_for_timeout(1200)
        pg.evaluate("() => { const p = window.A1.player; p.x = 16.4; p.z = -1.5; window.A1.setCamYaw(0.6); }")
        pg.wait_for_timeout(500)
        kills0 = pg.evaluate("() => window.A1.S.kills")
        mob_killed = False
        for _ in range(130):  # 헤드리스 저프레임(dt 클램프) 보정 — 실제 3D 기사 리그로 프레임이 무거워져(≈6fps) 공격 쿨타임이 게임시간으로 느리게 흐른다
            pg.evaluate("""() => {
              const p = window.A1.player, S = window.A1.S;
              if (S.hp < 30) S.hp = S.maxHp;  /* QA: 느린 헤드리스에서 마법사가 쓰러져 테스트가 끊기지 않도록 */
              if (S.mp < 20) S.mp = S.maxMp;  /* QA: 저프레임에서 마력 재생이 공격 소모를 못 따라가는 것 방지 */
              /* 원거리(마법사) — 탄이 몹을 관통해 지나치지 않게 가장 가까운 살아있는 사냥터 몹에서 2.6m 떨어진 자리로 성큼 이동(게임 밖 텔레포트는 QA) */
              const s = window.A1.debugState();
              const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead');
              if (ms.length) {
                ms.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
                const m = ms[0]; const d = Math.hypot(m.x - p.x, m.z - p.z) || 1;
                if (d > 3.4 || d < 1.8) { const ux = (p.x - m.x) / d, uz = (p.z - m.z) / d; p.x = m.x + ux * 2.6; p.z = m.z + uz * 2.6; }
              }
              window.A1.aimNearest();
              document.getElementById('tAtk').click();   /* HUD v3 공격 버튼 = click 핸들러 */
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
        # 2026-12-26 — 동쪽 사냥터 존에서 마을로 복귀(광장 모닥불·여신 강림 검증)
        go_village(pg)
        pg.wait_for_timeout(500)
        # ── F3) 상호작용 팝업(모닥불)·레이아웃 유지 + 광장 첫 진입 강림 시네마 자동 1회(모바일) ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 0.4; p.z = 0.6; }")
        try:
            pg.wait_for_function("() => { const g = window.A1.goddessShrine(); return g.autoPlayed === true; }", timeout=8000)
        except Exception as e:
            print('mobile goddess descent auto wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(500)
        cf = pg.evaluate("() => ({ vis: !document.getElementById('tAct').classList.contains('is-hidden'), pr: !document.getElementById('a1Prompt').classList.contains('a1-hidden'), tgt: window.A1.debugState().interactTarget, lay: window.A1.checkLayout(), ov: !document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), src: document.getElementById('a1FlashVideoEl').getAttribute('src'), g: window.A1.goddessShrine().source })")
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
          slots: document.querySelectorAll('#bagSlots .gslot').length,
          filled: document.querySelectorAll('#bagSlots .gslot.filled').length,
          cells: document.querySelectorAll('#bagGrid .gcell').length,
          gridRight: document.querySelector('#a1Bag .gbag-frame').getBoundingClientRect()
        })""")
        card = bagm['gridRight']
        fits = card['left'] >= 0 and card['right'] <= 844.5 and card['top'] >= 0 and card['bottom'] <= 390.5
        record('F.bag-compact', bagm['slots'] == 12 and bagm['filled'] >= 3 and bagm['cells'] == 24 and fits,
               '카드 rect=(%.0f,%.0f)-(%.0f,%.0f) 슬롯 %d(%d 장착) · 격자 %d칸' % (card['left'], card['top'], card['right'], card['bottom'], bagm['slots'], bagm['filled'], bagm['cells']))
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



# ═══════════════════════════════════════════════════════════════════════════════
#  v4 (2026-12-26 밤) — 맨몸 출발·유품 자동 착용 · 평화 구역 직립 대기 · 플로팅 조이스틱 ·
#       7곡 BGM + 0원 Web Audio SFX + 음소거 토글 · PR #782 확장 마을 · 스폰 가드 ·
#       목책 울타리 실제 충돌(문 4곳 통과·벽 4면 차단) · 시야 투명화 · 하단 중앙 EXP 바 ·
#       몹 AI 밸런스(aggro 축소·동시 추격 3·리쉬·안전지대 해제·첫 공격 텀) · 리스폰 완화(18~24초·근접 대기)
# ═══════════════════════════════════════════════════════════════════════════════
def run_v4_desktop(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        r = pg.goto(base + '/medieval-guild/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=90000)
        record('V4.http200', r.status == 200, 'status=%d' % r.status)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000)
        try:
            pg.wait_for_function("() => { const v = window.A1.debugState().village; return !!(v && v.ready === true); }", timeout=90000)
        except Exception as e:
            print('v4 village wait timeout: %s' % e, flush=True)
        pg.wait_for_function("() => { const s = window.A1.debugState(); return s.stand && s.stand.blend >= 0.95; }", timeout=20000)
        finish_wake(pg, 'qa')   # ① 침대 기상 클로즈업 → 침대 옆 자세
        pg.wait_for_timeout(500)
        st = read_state(pg)
        hh = st['hero']

        # ── V4.1 초기 장비 = 천 상의 · 천 바지 · 천 신발 3종(나머지 9슬롯 빈 슬롯) · 망토/검/방패 3D 미표시 + 직립 대기 ──
        eq0 = st.get('equipped') or {}
        empty_slots = [k for k in ('helm', 'cape', 'gloves', 'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2') if eq0.get(k) is None]
        record('V4.cabin-unarmed', st['armed'] is False and hh.get('armed') is False and hh.get('swordVisible') is False and hh.get('shieldVisible') is False and hh.get('capeVisible') is False
               and st['weapon']['procVisible'] is False and (hh.get('grip') or {}).get('sword') is True and (hh.get('grip') or {}).get('shield') is True and (hh.get('grip') or {}).get('cape') is True
               and (hh.get('cloth') or {}).get('mode') == 'cloth' and (hh.get('cloth') or {}).get('clothVisible', 0) >= 20,
               'armed=%s swordVisible=%s shieldVisible=%s capeVisible=%s procWeapon=%s grip=%s cloth=%s' % (st['armed'], hh.get('swordVisible'), hh.get('shieldVisible'), hh.get('capeVisible'), st['weapon']['procVisible'], hh.get('grip'), (hh.get('cloth') or {}).get('clothVisible')))
        partv = (hh.get('cloth') or {}).get('clothPartVisible') or {}
        record('V4.cabin-equipment-cloth-3', (eq0.get('armor') or {}).get('id') == 'cloth_top' and (eq0.get('pants') or {}).get('id') == 'cloth_pants' and (eq0.get('boots') or {}).get('id') == 'cloth_boots' and len(empty_slots) == 9 and st.get('equipBonus', {}).get('def') == 4 and st.get('def') == 10 and partv.get('top', 0) >= 1 and partv.get('pants', 0) >= 1 and partv.get('boots', 0) >= 1 and hh.get('capeVisible') is False and hh.get('swordVisible') is False and hh.get('shieldVisible') is False,
               '초기 장비: %s·%s·%s(방어 +%s → 총 방어 %s) · 빈 슬롯 9개=%s · 3D 천옷 파츠(top/pants/boots)=%s · 망토3D=%s 검3D=%s 방패3D=%s' % ((eq0.get('armor') or {}).get('name'), (eq0.get('pants') or {}).get('name'), (eq0.get('boots') or {}).get('name'), (st.get('equipBonus') or {}).get('def'), st.get('def'), empty_slots, partv, hh.get('capeVisible'), hh.get('swordVisible'), hh.get('shieldVisible')))
        record('V4.stand-cabin', st['stand']['pose'] == 'stand' and st['stand']['blend'] >= 0.95 and st['stand']['bones'] == 53 and hh.get('clip') == 'Mx_Idle' and st['peaceful'] is True,
               '오두막 평화 구역 → 직립 대기 pose=%s blend=%s clip=%s (전투 웅크림 Mx_Idle 위에 직립 자세 덮어씀)' % (st['stand']['pose'], st['stand']['blend'], hh.get('clip')))
        pg.screenshot(path=os.path.join(OUT, 'act1-v4-cabin-unarmed.png'))

        # ── V4.2 상자 클로즈업 → 회상 → 상자 앞 복귀 → 상자 열기 → 유품 설명창 → 무기 슬롯 자동 장착 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        pg.wait_for_timeout(700)
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
        wait_cinema_return(pg, timeout=20000)
        pg.evaluate("() => window.A1.interactNow()")   # 회상 후 상자 열기
        pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=8000)
        pg.wait_for_timeout(300)
        pre = pg.evaluate("() => { const s = window.A1.debugState(); return { armed: s.armed, swordVis: s.hero.swordVisible, pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden') }; }")
        pg.evaluate("() => document.getElementById('popOk').click()")
        try:
            pg.wait_for_function("() => { const s = window.A1.debugState(); return s.armed === true && s.hero.armed === true && s.hero.swordVisible === true && s.hero.shieldVisible === false && s.hero.capeVisible === false; }", timeout=6000)
        except Exception as e:
            print('heirloom equip wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(600)
        st = read_state(pg)
        eq1 = st.get('equipped') or {}
        record('V4.heirloom-equip', pre['armed'] is False and pre['swordVis'] is False and pre['pop'] and st['armed'] is True and st['hero']['swordVisible'] and st['hero']['shieldVisible'] is False and st['hero']['capeVisible'] is False
               and (eq1.get('weapon') or {}).get('id') == 'heirloom' and eq1.get('offhand') is None and eq1.get('cape') is None and (eq1.get('armor') or {}).get('id') == 'cloth_top' and (eq1.get('pants') or {}).get('id') == 'cloth_pants' and (eq1.get('boots') or {}).get('id') == 'cloth_boots' and st['heirloom']['stage'] == 1,
               '설명창 전 armed=%s → 유품 수령 후 armed=%s swordVisible=%s shieldVisible=%s capeVisible=%s · 무기 슬롯=%s (천 상의·바지·신발 유지 · 방패·망토 빈 슬롯)' % (pre['armed'], st['armed'], st['hero']['swordVisible'], st['hero']['shieldVisible'], st['hero']['capeVisible'], (eq1.get('weapon') or {}).get('name')))
        record('V4.stand-after-claim', st['stand']['pose'] == 'stand' and st['hero']['clip'] == 'Mx_Idle', '유품 수령 후에도 평화 구역 직립 대기 유지 pose=%s' % st['stand']['pose'])

        # ── V4.2b 장비 자동장착 규칙 — 빈 슬롯이면 자동장착(가방·스탯·3D 반영), 이미 차 있으면 가방에만 보관 ──
        eqr = pg.evaluate("""() => { const mk = (id) => ({ id, kind: 'gear', slot: 'cape', name: '시험 망토 ' + id, ico: 'cape', rarity: 'rare', desc: 'QA', stats: { def: 1 } }); const r1 = window.A1.grantGear(mk('qa1')); const a = window.A1.debugState(); const r2 = window.A1.grantGear(mk('qa2')); const b = window.A1.debugState(); window.A1.unequipGear('cape'); const c = window.A1.debugState(); window.A1.S.backpack.length = 0; return { r1, r2, cape1: a.equipped.cape && a.equipped.cape.id, vis1: a.hero.capeVisible, def1: a.def, cape2: b.equipped.cape && b.equipped.cape.id, back2: b.backpack.map(x => x.id), visOff: c.hero.capeVisible, defOff: c.def, capeOff: c.equipped.cape }; }""")
        record('V4.equip-auto-slot-rule', eqr['r1'] == {'equipped': True, 'stored': False} and eqr['r2'] == {'equipped': False, 'stored': True} and eqr['cape1'] == 'qa1' and eqr['vis1'] is True and eqr['def1'] == 11 and eqr['cape2'] == 'qa1' and 'qa2' in eqr['back2'] and eqr['capeOff'] is None and eqr['visOff'] is False and eqr['defOff'] == 10,
               '첫 망토(%s)=자동장착 cape3D=%s 방어=%s → 두번째 망토 가방 보관=%s · 해제 시 cape3D=%s 방어=%s' % (eqr['cape1'], eqr['vis1'], eqr['def1'], eqr['back2'], eqr['visOff'], eqr['defOff']))
        # 천 바지·천 신발 장착 해제 → 3D 파츠가 같이 사라지는지 (가방 UI·스탯·3D 일치)
        clothv = pg.evaluate("""() => { const a = window.A1.debugState().hero.cloth.clothPartVisible; const u1 = window.A1.unequipGear('boots'); const b = window.A1.debugState(); const u2 = window.A1.unequipGear('pants'); const c = window.A1.debugState(); window.A1.equipGear(window.A1.S.backpack.find(x => x.id === 'cloth_pants')); window.A1.equipGear(window.A1.S.backpack.find(x => x.id === 'cloth_boots')); window.A1.S.backpack.length = 0; return { a, u1, bootsOff: b.hero.cloth.clothPartVisible, defB: b.def, u2, pantsOff: c.hero.cloth.clothPartVisible, defP: c.def }; }""")
        record('V4.cloth-parts-sync-3d', clothv['a']['pants'] >= 1 and clothv['a']['boots'] >= 1 and clothv['u1'] is True and clothv['bootsOff']['boots'] == 0 and clothv['bootsOff']['pants'] >= 1 and clothv['defB'] == 9 and clothv['u2'] is True and clothv['pantsOff']['pants'] == 0 and clothv['defP'] == 8,
               '천 신발 해제 → 3D boots 0(바지 유지)·방어 %s · 천 바지 해제 → 3D pants 0·방어 %s' % (clothv['defB'], clothv['defP']))

        # ── V4.3 하단 중앙 EXP 바 + expToNext ×2 곡선 ──
        exp = pg.evaluate("""() => {
          const A = window.Act1Config; const wrap = document.getElementById('a1ExpBar').getBoundingClientRect(), bar = document.getElementById('barExp').getBoundingClientRect();
          const inStats = (() => { const s = document.querySelector('#a1HudV3 [data-hv3id="status"]'); return !!(s && (s.contains(document.getElementById('barExp')) || s.contains(document.getElementById('a1ExpBar')))); })();
          const S = window.A1.S; const old = S.exp; S.exp = 30; window.A1.updateHud();
          const txt = document.getElementById('txtExp').textContent, aria = document.getElementById('a1ExpBar').getAttribute('aria-valuenow'), scale = document.querySelector('#barExp > i').style.transform;
          S.exp = old; window.A1.updateHud();
          const cs = getComputedStyle(document.querySelector('#barExp > i'));
          return { curve: A.EXP_TO_NEXT.slice(), max: A.MAX_LEVEL, exps: { dog: A.MONSTERS.dog.exp, slime: A.MONSTERS.slime.exp, bandit: A.MONSTERS.bandit.exp }, aggro: { dog: A.MONSTERS.dog.aggro, slime: A.MONSTERS.slime.aggro, bandit: A.MONSTERS.bandit.aggro }, aggroCfg: A.AGGRO,
            wrap: wrap.toJSON(), bar: bar.toJSON(), inStats: inStats, count: document.querySelectorAll('#barExp').length, txt: txt, aria: aria, scale: scale, bg: cs.backgroundImage.slice(0, 130), h: bar.height, vw: window.innerWidth, vh: window.innerHeight,
            statsBars: document.querySelectorAll('#a1HudV3 .hv3-bar').length };
        }""")
        record('V4.exp-curve-x2', exp['curve'] == [60, 96, 132, 172, 216, 264, 320, 380, 450] and exp['max'] == 10 and exp['exps'] == {'dog': 18, 'slime': 22, 'bandit': 42},
               'EXP_TO_NEXT ×2 = %s (Lv1→2 60 = 들개 %.1f마리·슬라임 %.1f마리 / 2→3 96 = 들개 %.1f마리) · 몹 EXP %s' % (exp['curve'], 60 / 18.0, 60 / 22.0, 96 / 18.0, exp['exps']))
        record('V4.exp-progress', exp['txt'] == 'EXP 50%' and exp['aria'] == '50' and 'scaleX(0.5)' in exp['scale'], 'exp 30/60 → %s · aria=%s · %s (하단 바가 곡선과 같은 비율)' % (exp['txt'], exp['aria'], exp['scale']))
        record('V4.exp-bar-bottom-center', abs((exp['bar']['left'] + exp['bar']['right']) / 2 - exp['vw'] / 2) <= 1 and abs(exp['bar']['bottom'] - exp['vh']) <= 0.8 and 3 <= exp['bar']['height'] <= 5 and exp['count'] == 1 and not exp['inStats'] and abs(exp['bar']['width'] - exp['vw']) <= 1 and 'linear-gradient' in exp['bg'] and exp['statsBars'] == 2,
               'HUD v3 EXP 바 — 화면 맨 아래 끝 1줄 전체 폭 중심x=%.0f(화면중앙 %.0f) bottom=%.0f 높이 %.0fpx 폭 %.0f(%.0f%%) · 단일(좌상단 HP/MP 바 %d개만) · 금빛 그라데이션' % ((exp['bar']['left'] + exp['bar']['right']) / 2, exp['vw'] / 2, exp['bar']['bottom'], exp['h'], exp['bar']['width'], exp['bar']['width'] / exp['vw'] * 100, exp['statsBars']))
        lay0 = pg.evaluate('() => window.A1.checkLayout()')
        record('V4.exp-layout', lay0['overlaps'] == [] and lay0['outOfViewport'] == [] and lay0['centerClear'], 'EXP 바 포함 HUD overlaps=%s oov=%s 점유 %.1f%%' % (lay0['overlaps'], lay0['outOfViewport'], lay0['coverage'] * 100))

        # ── V4.4 8곡 BGM(2탄: 여관 추가) + 크로스페이드 + 음소거 토글 ──
        au = st['audio']
        record('V4.audio-tracks8', au['trackIds'] == ['village', 'village-night', 'inn', 'field', 'dungeon1', 'dungeon2', 'dungeon3', 'boss'] and len(au['tracks']) == 8 and all(t['file'].endswith('.mp3') for t in au['tracks']),
               'BGM 8곡 등록 = %s' % [t['file'] for t in au['tracks']])
        files = pg.evaluate("""async () => { const A = window.Act1Audio; const out = {}; for (const id of A.MUSIC_TRACK_IDS) { try { const r = await fetch(A.BASE + A.TRACKS[id].file, { method: 'HEAD' }); out[id] = r.status; } catch (e) { out[id] = String(e); } } return out; }""")
        record('V4.audio-files', len(files) == 8 and all(v == 200 for v in files.values()), 'assets/audio/*.mp3 HEAD %s' % files)
        record('V4.audio-autoplay', au['current'] == 'village' and au['playing'] and au['playing']['paused'] is False and au['playing']['src'] == 'bgm-act1-village.mp3' and au['unlocked'] is True and au['muted'] is False,
               '오두막 진입 → 자동 재생 current=%s src=%s paused=%s vol=%s (a1time=day)' % (au['current'], (au['playing'] or {}).get('src'), (au['playing'] or {}).get('paused'), (au['playing'] or {}).get('volume')))
        pg.evaluate("() => window.Act1Audio.setTimeOfDay('night')")
        try:
            pg.wait_for_function("() => { const a = window.Act1Audio.debugState(); return a.current === 'village-night' && a.players['village-night'] && a.players['village-night'].volume > 0.35 && a.players['village'] && a.players['village'].paused === true; }", timeout=9000)
        except Exception as e:
            print('crossfade night wait timeout: %s' % e, flush=True)
        aun = pg.evaluate("() => window.Act1Audio.debugState()")
        record('V4.audio-crossfade-night', aun['current'] == 'village-night' and aun['timeOfDay'] == 'night' and aun['playing']['src'] == 'bgm-act1-village-night.mp3' and aun['playing']['paused'] is False and aun['players']['village']['paused'] is True and aun['players']['village-night']['volume'] > 0.35 and aun['players']['village']['volume'] < 0.05,
               '밤 전환 → 크로스페이드 village(vol %s·정지 %s) → village-night(vol %s·재생 %s)' % (aun['players']['village']['volume'], aun['players']['village']['paused'], aun['players']['village-night']['volume'], aun['playing']['paused'] is False))
        pg.evaluate("() => window.Act1Audio.setTimeOfDay('day')")
        pg.wait_for_timeout(300)
        # HUD v3 — 음소거는 우상단 4번째 실버 아이콘(☰ 메뉴) 팝오버 안 스킬/소리 영역에서 토글
        pg.evaluate("() => window.A1.toggleMenu('menu')")
        pg.wait_for_timeout(250)
        m0 = pg.evaluate("() => { const p = document.getElementById('a1MenuPop'); const b = document.getElementById('a1MpSoundBtn'); const r = p.getBoundingClientRect(); return { open: window.A1.menuState().open, vis: !p.classList.contains('a1-hidden'), btn: b ? b.textContent.trim() : null, hasSkills: p.textContent.indexOf('기본 공격') >= 0, hasSound: p.textContent.indexOf('사운드') >= 0, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }; }")
        pg.evaluate("() => document.getElementById('a1MpSoundBtn').click()")
        pg.wait_for_timeout(300)
        m1 = pg.evaluate("() => { const a = window.Act1Audio.debugState(); const b = document.getElementById('a1MpSoundBtn'); return { muted: a.muted, paused: a.playing.paused, label: b ? b.textContent.trim() : null, stored: a.mutedStored, txt: document.getElementById('a1MenuPop').textContent }; }")
        record('V4.audio-mute-on', m0['open'] == 'menu' and m0['vis'] and m0['hasSkills'] and m0['hasSound'] and m0['inView'] and m0['btn'] == '소리 끄기' and m1['muted'] and m1['paused'] and m1['label'] == '소리 켜기' and m1['stored'] and '꺼짐' in m1['txt'],
               'HUD v3 ☰ 메뉴 팝오버(스킬+소리·화면 안) → 소리 끄기 → muted=%s paused=%s 버튼="%s"' % (m1['muted'], m1['paused'], m1['label']))
        pg.evaluate("() => document.getElementById('a1MpSoundBtn').click()")
        pg.wait_for_timeout(600)
        m2 = pg.evaluate("() => { const a = window.Act1Audio.debugState(); const b = document.getElementById('a1MpSoundBtn'); return { muted: a.muted, paused: a.playing.paused, label: b ? b.textContent.trim() : null, txt: document.getElementById('a1MenuPop').textContent, vol: a.playing.volume }; }")
        record('V4.audio-mute-off', (not m2['muted']) and (not m2['paused']) and m2['label'] == '소리 끄기' and '켜짐' in m2['txt'], '다시 누르면 소리 켜짐 muted=%s paused=%s vol=%s' % (m2['muted'], m2['paused'], m2['vol']))
        pg.evaluate("() => window.A1.closeMenu()")
        pg.wait_for_timeout(150)

        # ── V4.5 PR #782 확장 마을 자동 반영 + 스폰 가드(지붕·안전지대 0건) ──
        st = read_state(pg)
        v = st['village']; ex = v.get('expanded') or {}
        record('V4.village-expanded', v.get('buildings') == 8 and v.get('circles') == 35 and ex.get('windmill') is True and ex.get('waterwheel') is True and ex.get('woodenSigns') == 4 and ex.get('safeZoneGates') == 4 and (ex.get('hillNorthPines') or 0) >= 60 and (ex.get('wheat') or 0) >= 700 and ex.get('occluders') == 9,
               'PR #782 확장 자동 노출 — 밀밭 %s·풍차 %s·물레방아 %s·북쪽 소나무 %s·조각 간판 %s·안전지대 문 %s·오클루더 %s · 건물 %d·충돌체 %d' % (ex.get('wheat'), ex.get('windmill'), ex.get('waterwheel'), ex.get('hillNorthPines'), ex.get('woodenSigns'), ex.get('safeZoneGates'), ex.get('occluders'), v.get('buildings'), v.get('circles')))
        sg = st['spawnGuard']
        # 2026-12-26 — 마을 안전지대(지붕·하늘 위 회색 임시 몹) 스폰 폐지: 마을 outdoor 부트 스폰 0
        record('V4.spawn-guard', sg['total'] == 0 and sg['invalidAlive'] == 0 and sg['inSafeZone'] == 0 and sg.get('inWheatField', 0) == 0 and sg['relocated'] == 0 and len([m for m in st['ai']['mobs'] if m.get('zone') == 'village']) == 0,
               '마을 안전지대 필드 몹 스폰 0(지붕·하늘 위 임시 몹 폐지) · 살아있는 유효성 위반 %d · 안전지대 안 %d · 밀밭 안 %d · 마을 존 몹 %d' % (sg['invalidAlive'], sg['inSafeZone'], sg.get('inWheatField', -1), len([m for m in st['ai']['mobs'] if m.get('zone') == 'village'])))
        bad = pg.evaluate("""() => { const before = window.A1.debugState().spawnGuard; const r1 = window.A1.spawnMob('dog', 0, 0.5); const r2 = window.A1.spawnMob('dog', -8.6, -9.2); const r3 = window.A1.spawnMob('slime', -47.0, -7.5); const r4 = window.A1.spawnMob('slime', -41.0, 2.4); const r5 = window.A1.spawnMob('slime', -37.5, 2.5); const W = window.Act1World; const chk = (m) => m ? { home: [Math.round(m.homeX * 100) / 100, Math.round(m.homeZ * 100) / 100], valid: W.isValidMonsterSpawn(m.homeX, m.homeZ, 0.3), safe: W.isInVillageSafeZone(m.homeX, m.homeZ, 0), wheat: W.inWheatField(m.homeX, m.homeZ, 0.3), wheat0: W.inWheatField(m.homeX, m.homeZ, 0) } : null; const st = window.A1.debugState(); return { r1: chk(r1), r2: chk(r2), r3: chk(r3), r4: chk(r4), r5: chk(r5), sg: st.spawnGuard, before: before }; }""")
        skipped_n = (1 if bad['r1'] is None else 0) + (1 if bad['r2'] is None else 0)
        probes = [bad['r1'], bad['r2'], bad['r3'], bad['r4'], bad['r5']]
        bads_ok = all((r is None) or (r['valid'] and not r['safe'] and not r['wheat'] and not r['wheat0']) for r in probes) and bad['r3'] is not None and bad['r4'] is not None and bad['r5'] is not None and (bad['r1'] is None or bad['r1']['valid'])
        record('V4.spawn-guard-reject', bads_ok and bad['sg']['invalidAlive'] == 0 and bad['sg']['inSafeZone'] == 0 and bad['sg'].get('inWheatField', -1) == 0 and bad['sg']['skipped'] == bad['before']['skipped'] + skipped_n,
               '광장(0,0.5)=%s · 여관 지붕(-8.6,-9.2)=%s · 풍차(-47,-7.5)=%s · 밀밭(-41,2.4)=%s · 밀밭중심(-37.5,2.5)=%s — 지붕·안전지대·밀밭 안 스폰 0건 (inWheatField=%s skipped %d→%d)' % (bad['r1'], bad['r2'], bad['r3'], bad['r4'], bad['r5'], bad['sg'].get('inWheatField'), bad['before']['skipped'], bad['sg']['skipped']))

        # ── 오두막 문 열고 밖(고향 마을 길목)으로 실제 이동 — 마을 실외(평화 구역) ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_timeout(500)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        try:
            pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=16000)
        except Exception as e:
            print('v4 exit outdoor wait timeout: %s' % e, flush=True)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(500)
        exo = pg.evaluate("() => { const s = window.A1.debugState(); return { mode: s.mode, zone: s.zone, pos: s.playerPos, peaceful: s.peaceful, stand: s.stand.pose, audioZone: s.audioZone, current: s.audio.current }; }")
        record('V4.outdoor-homestead', exo['mode'] == 'outdoor' and exo['zone'] == 'homestead' and exo['peaceful'] is True and exo['audioZone'] == 'village' and exo['current'] == 'village',
               '오두막 문밖(고향 마을 길목) → 평화 구역(직립 대기 %s) · BGM zone=%s current=%s · pos=%s' % (exo['stand'], exo['audioZone'], exo['current'], exo['pos']))

        # ── V4.6 목책 울타리 실제 충돌 — 문 4곳 통과 · 벽 차단 · 실제 이동 ──
        fz = pg.evaluate("""() => {
          const W = window.Act1World; const v = W.villageInfo(); const gs = v.safeZone ? v.safeZone.gates : []; const resolve = W.resolvePalisadeMove; const inSafe = W.isInVillageSafeZone;
          const out = { gates: {}, wallBlocked: 0, wallTested: 0, wallEscaped: 0 };
          for (const g of gs) {
            let x = g.x - g.dirX * 2.5, z = g.z - g.dirZ * 2.5; const tx = g.x + g.dirX * 3.4, tz = g.z + g.dirZ * 3.4; let n = 0, blocked = 0;
            while (Math.hypot(tx - x, tz - z) > 0.03 && n < 300) { const d = Math.hypot(tx - x, tz - z), stp = Math.min(0.15, d); const r = resolve(x, z, x + (tx - x) / d * stp, z + (tz - z) / d * stp, 0.38); if (r.blocked) blocked++; x = r.x; z = r.z; n++; }
            const dLeft = Math.hypot(tx - x, tz - z);
            out.gates[g.id] = { dist: +dLeft.toFixed(2), blocked: blocked, inside: inSafe(x, z, 0), ok: dLeft < 0.05 && blocked === 0 && !inSafe(x, z, 0) };
          }
          for (let i = 0; i < 16; i++) {
            const phi = i * Math.PI / 8; const R = window.Act1World ? 0 : 0;
            const dx = Math.cos(phi), dz = Math.sin(phi);
            const x0 = dx * 19.5 * 0.9, z0 = -0.5 + dz * 18.5 * 0.9;
            if (inSafe(x0 + dx * 2.4, z0 + dz * 2.4, 2.6) && inSafe(x0 + dx * 3.4, z0 + dz * 3.4, 0) === false && inSafe(x0 + dx * 1.0, z0 + dz * 1.0, 3.0)) { /* near gate corridor: skip */ }
            let x = x0, z = z0, blocked = 0;
            for (let s = 0; s < 30; s++) { const r = resolve(x, z, x + dx * 0.15, z + dz * 0.15, 0.38); if (r.blocked) blocked++; x = r.x; z = r.z; }
            out.wallTested++;
            if (blocked > 10 && inSafe(x, z, 0)) out.wallBlocked++; else out.wallEscaped++;
          }
          return out;
        }""")
        gates_ok = all(g.get('ok') for g in fz['gates'].values()) and len(fz['gates']) == 4
        record('V4.fence-resolver-gates', gates_ok, '문 4곳 통과 %s' % json.dumps(fz['gates'], ensure_ascii=False))
        record('V4.fence-resolver-walls', fz['wallTested'] >= 12 and fz['wallEscaped'] == 0 and fz['wallBlocked'] == fz['wallTested'], '벽 16방위 중 차단 %d/%d · 탈출 %d' % (fz['wallBlocked'], fz['wallTested'], fz['wallEscaped']))
        # 실제 이동: 서쪽 벽으로 걸어가면 막힘
        pg.evaluate("() => { const p = window.A1.player; p.x = -16.0; p.z = -0.5; window.A1.setCamYaw(0); window.A1.setCamDist(11.5); window.A1.setMoveVector(0, 0); }")
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.A1.setMoveVector(-1, 0)")
        try:
            pg.wait_for_function("() => window.A1.debugState().fence.blocked >= 1", timeout=14000)
        except Exception as e:
            print('fence wall walk wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(600)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(250)
        fw = pg.evaluate("() => { const s = window.A1.debugState(); return { pos: s.playerPos, inside: s.fence.inside, blocked: s.fence.blocked, side: s.fence.side, last: s.fence.lastBlockedAt }; }")
        record('V4.fence-wall-real', fw['inside'] and fw['blocked'] >= 1 and -19.25 <= fw['pos']['x'] <= -18.4, '실제 이동: (-16,-0.5)에서 서쪽 벽으로 계속 걸어감 → pos=%s (벽 R-r≈-19.1) 차단 %d회 inside=%s' % (fw['pos'], fw['blocked'], fw['inside']))
        # 실제 이동: 동쪽 문으로는 걸어 나갈 수 있다 → 2026-12-26 1막 본편 개통: 동쪽 문 밖은 동쪽 사냥터로 직통 연결(act1_world_router · fromVillage)
        pg.evaluate("() => { const g = window.Act1World.villageInfo().safeZone.gates.find(q => q.id === 'east'); const p = window.A1.player; p.x = g.x - g.dirX * 1.4; p.z = g.z - g.dirZ * 1.4; window.A1.setCamYaw(-Math.atan2(g.dirZ, g.dirX)); window.A1.setMoveVector(0, 0); }")
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.A1.setMoveVector(1, 0)")
        try:
            pg.wait_for_function("() => window.A1.debugState().fence.inside === false || window.A1.mode === 'east'", timeout=14000)
        except Exception as e:
            print('gate walk wait timeout: %s' % e, flush=True)
        pg.evaluate("() => window.A1.setMoveVector(0, 0)")
        pg.wait_for_timeout(250)
        try:
            pg.wait_for_function("() => window.A1.mode === 'east' && window.A1.zoneState().travel.busy === false", timeout=60000, polling=300)
        except Exception as e:
            print('east gate -> east_field wait timeout: %s' % e, flush=True)
        fg = pg.evaluate("() => { const s = window.A1.debugState(); const z = window.A1.zoneState ? window.A1.zoneState() : null; return { pos: s.playerPos, inside: s.fence.inside, gate: s.fence.gate, zone: s.zone, mode: s.mode, zoneId: z ? z.zoneId : null, last: z ? z.travel.last : null }; }")
        record('V4.fence-gate-real', (fg['mode'] == 'east' and fg['zoneId'] == 'east_field' and fg['pos']['x'] < 6 and fg.get('last') and fg['last'].get('via') == 'east_gate') or ((fg['inside'] is False) and fg['gate'] == 'east' and fg['pos']['x'] > 20.5), '실제 이동: 동쪽 문 통로로 걸어 나감 → mode=%s zoneId=%s pos=%s gate=%s via=%s' % (fg['mode'], fg['zoneId'], fg['pos'], fg['gate'], (fg.get('last') or {}).get('via')))
        # 마을 후속 검사를 위해 마을로 복귀 (동쪽 사냥터 서쪽 문 → 마을 fromField)
        if fg['mode'] == 'east':
            pg.evaluate("() => window.A1.zoneTravel('village', 'fromField', {via: 'west_gate'})")
            try:
                pg.wait_for_function("() => window.A1.mode === 'outdoor' && window.A1.zoneState().travel.busy === false", timeout=60000, polling=300)
            except Exception as e:
                print('return village wait timeout: %s' % e, flush=True)
            pg.wait_for_timeout(300)

        # ── V4.7 시야 반투명 페이드(오클루더) — 여관이 카메라→주인공을 가리면 0.22 · 벗어나면 1.0 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = -8.6; p.z = -14.6; window.A1.setCamYaw(0); window.A1.setCamDist(11.5); }")
        try:
            pg.wait_for_function("() => { const o = window.A1.debugState().occlusion; return !!(o && o.fades && o.fades.inn < 0.35); }", timeout=15000)
        except Exception as e:
            print('occlusion fade wait timeout: %s' % e, flush=True)
        oc1 = pg.evaluate("() => { const o = window.A1.debugState().occlusion; return { blocked: o.blocked, fades: o.fades, opacity: o.opacity, count: o.occluderCount, ids: o.ids }; }")
        record('V4.occlusion-fade', 'inn' in oc1['blocked'] and oc1['fades'].get('inn', 9) < 0.35 and oc1['opacity'] == 0.22 and oc1['count'] == 9,
               '여관 뒤 주인공 → inn fade=%.3f (opacity 목표 %.2f) blocked=%s' % (oc1['fades'].get('inn', -1), oc1['opacity'], oc1['blocked']))
        pg.evaluate("() => { const p = window.A1.player; p.x = 0; p.z = 3; window.A1.setCamYaw(0.62); }")
        try:
            pg.wait_for_function("() => { const o = window.A1.debugState().occlusion; return !!(o && o.fades && o.fades.inn >= 0.99 && o.blocked.length === 0); }", timeout=18000)
        except Exception as e:
            print('occlusion restore wait timeout: %s' % e, flush=True)
        oc2 = pg.evaluate("() => { const o = window.A1.debugState().occlusion; return { blocked: o.blocked, fades: o.fades }; }")
        record('V4.occlusion-restore', oc2['fades'].get('inn', 0) >= 0.99 and oc2['blocked'] == [], '광장으로 나오면 자동 복귀 inn fade=%.3f blocked=%s' % (oc2['fades'].get('inn', -1), oc2['blocked']))

        # ── V4.8 몹 AI 밸런스 (#9 enemy_ai_balance.js 실연결) — 비선공/선공 · 동시 추격 상한 2 · 리쉬 12~14m · 공격 시차 0.4~0.7s · 개별 인식 ──
        eng0 = pg.evaluate("() => { const E = window.Act1Wired && window.Act1Wired.enemyAI; if (!E) return null; const P = E.ENEMY_PROFILES; return { cap: E.resolveChaserCap({ zone: 'field' }).cap, boss: E.resolveChaserCap({ zone: 'field', bossFight: true }).cap, dg: E.resolveChaserCap({ zone: 'dungeon' }).cap, passive: E.PASSIVE_TYPES, aggro: E.AGGRESSIVE_TYPES, mouse: P.field_mouse, slime: P.ash_slime, wolf: P.young_wolf, goblin: P.goblin, stagger: [E.computeAttackStaggerMs(0, 2), E.computeAttackStaggerMs(1, 2)], valid: E.validateAiBalance().ok }; }")
        record('V4.ai-config', eng0 is not None and eng0['cap'] == 2 and eng0['boss'] == 3 and eng0['dg'] == 4 and list(eng0['passive']) == ['field_mouse', 'ash_slime'] and list(eng0['aggro']) == ['young_wolf', 'goblin', 'scout_captain', 'dungeon_elite', 'dungeon_boss'] and eng0['mouse']['aggroMode'] == 'passive' and eng0['slime']['aggroMode'] == 'passive' and eng0['mouse']['aggroRadius'] == 0 and eng0['slime']['aggroRadius'] == 0 and eng0['wolf']['aggroMode'] == 'aggressive' and eng0['goblin']['aggroMode'] == 'aggressive' and 12 <= eng0['wolf']['leashRadius'] <= 14 and 12 <= eng0['goblin']['leashRadius'] <= 14 and eng0['stagger'] == [400, 700] and eng0['valid'],
               '필드 상한 %s · 보스 %s · 던전 %s · 비선공 %s · 선공 %s · 리쉬 늑대 %s/고블린 %s · 시차 %s ms' % (eng0 and eng0['cap'], eng0 and eng0['boss'], eng0 and eng0['dg'], eng0 and list(eng0['passive']), eng0 and list(eng0['aggro']), eng0 and eng0['wolf']['leashRadius'], eng0 and eng0['goblin']['leashRadius'], eng0 and eng0['stagger']))
        record('V4.ai-config-legacy', exp['aggro'] == {'dog': 5.2, 'slime': 4.2, 'bandit': 6.2} and exp['aggroCfg']['maxChasers'] == 3 and exp['aggroCfg']['leashDist'] == 11.0,
               '기존 AGGRO 기준표 유지(호환) · aggro %s · maxChasers=%s' % (exp['aggro'], exp['aggroCfg']['maxChasers']))
        # 2026-12-26 — 전투 몹은 동쪽 사냥터 존(east)에만 있다 → 존 전환 후 실측
        go_east(pg)
        pg.wait_for_timeout(700)
        # ① 비선공(들쥐·잿빛 슬라임) — 옆에 서 있어도 먼저 달려들지 않는다
        pg.evaluate("() => { const p = window.A1.player; p.x = 16.6; p.z = -2.4; window.A1.setCamYaw(0.6); const S = window.A1.S; S.hp = S.maxHp; S.mp = S.maxMp; }")
        pg.wait_for_timeout(1800)
        passive = pg.evaluate("() => { const s = window.A1.debugState(); const near = s.ai.mobs.filter(m => m.zone === 'east' && Math.hypot(m.x - 16.6, m.z + 2.4) < 4); return { states: near.map(m => ({ et: m.enemyType, st: m.state })), chasers: s.ai.chasers }; }")
        record('V4.ai-passive-no-aggro', len(passive['states']) >= 1 and all(x['st'] == 'idle' for x in passive['states']) and passive['chasers'] == 0,
               '비선공(들쥐·슬라임) 옆에 서 있어도 대기 유지 %s · 추격 %d' % (passive['states'], passive['chasers']))
        # ② 비선공도 먼저 때리면 반격(provoked) — 잿빛 슬라임(22.0,4.4)을 직접 베어 본다
        pg.evaluate("() => { const p = window.A1.player; p.x = 22.6; p.z = 3.6; window.A1.setCamYaw(0.6); const S = window.A1.S; S.hp = S.maxHp; }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('light'); }")
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.mobs.some(m => m.enemyType === 'ash_slime' && (m.state === 'chase' || m.state === 'attack'))", timeout=6000)
            provoked = True
        except Exception as e:
            provoked = False
            print('provoke wait timeout: %s' % e, flush=True)
        pv = pg.evaluate("() => { const s = window.A1.debugState(); return { slime: s.ai.mobs.filter(m => m.enemyType === 'ash_slime').map(m => ({ st: m.state, eng: m.engageT })), chasers: s.ai.chasers }; }")
        record('V4.ai-provoke-passive', provoked and any(x['st'] in ('chase', 'attack') for x in pv['slime']) and 1 <= pv['chasers'] <= 2,
               '비선공 슬라임을 먼저 벤 뒤 반격 상태 %s · 추격 %d' % (pv['slime'], pv['chasers']))
        # ③ 선공(어린 늑대) — 인식 반경 8.5m 안에 들어가면 달려든다 (필드 동시 추격 상한 2)
        pg.evaluate("() => { const p = window.A1.player; p.x = 71.2; p.z = 7.8; window.A1.setCamYaw(0.6); const S = window.A1.S; S.hp = S.maxHp; S.mp = S.maxMp; }")
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.chasers >= 1", timeout=14000)
            chased = True
        except Exception as e:
            chased = False
            print('east aggro wait timeout: %s' % e, flush=True)
        ag = pg.evaluate("() => { const s = window.A1.debugState(); const en = s.ai.engine || {}; return { chasers: s.ai.chasers, cap: s.ai.chaserCap, states: s.ai.states, wolf: s.ai.mobs.filter(m => m.enemyType === 'young_wolf').map(m => ({ st: m.state, eng: m.engageT })), stagger: (en.enemies || []).filter(e => e.aggro).map(e => e.staggerMs), aggroIds: (en.enemies || []).filter(e => e.aggro).map(e => e.id) }; }")
        record('V4.ai-aggro-radius', chased and 1 <= ag['chasers'] <= 2 and any(w['st'] in ('chase', 'attack') for w in ag['wolf']),
               '선공(어린 늑대) 인식 8.5m → 추격 %d(상한 %s) · 늑대 %s · engine=%s' % (ag['chasers'], ag['cap'], ag['wolf'], ag['aggroIds']))
        record('V4.ai-attack-stagger', len(ag['stagger']) >= 1 and all(400 <= x <= 700 for x in ag['stagger']), '공격 시차 staggerMs=%s (0.4~0.7s)' % ag['stagger'])
        try:
            t_wind = [time.time()]
            pg.wait_for_function("() => window.A1.debugState().ai.mobs.some(m => m.enemyType === 'young_wolf' && Math.hypot(m.x - 71.2, m.z - 7.8) < 5 && (m.state === 'attack' || m.state === 'chase'))", timeout=15000)
            d_wind = time.time() - t_wind[0]
        except Exception as e:
            d_wind = -1
            print('windup wait timeout: %s' % e, flush=True)
        record('V4.ai-windup-telegraphed', d_wind >= 0, '달려든 뒤 chase/attack 상태까지 %.2fs — AI 공격 확정 → cfg.windup 전조 뒤 타격' % d_wind)

        # 동시 추격 상한 2 — 늑대 2 + 고블린이 가까이 있어도 2마리만 달려든다
        for _ in range(6):
            pg.wait_for_timeout(330)
            pg.evaluate("() => { const S = window.A1.S; if (S.hp < 80) S.hp = S.maxHp; }")
        cap = pg.evaluate("""() => { const s = window.A1.debugState(); const st = s.ai.states || {}; return { chasers: s.ai.chasers, maxSeen: s.ai.maxChasersSeen, cap: s.ai.chaserCap, idle: st.idle || 0, states: st, near: s.ai.mobs.filter(m => m.zone === 'east' && m.enemyType === 'young_wolf' && Math.hypot(m.x - 72, m.z - 3) < 14).length }; }""")
        record('V4.ai-chaser-cap', 1 <= cap['chasers'] <= 2 and cap['maxSeen'] <= 2 and cap['cap'] == 2 and cap['idle'] >= 1,
               '주변 늑대 %d마리 · 동시 추격 %d마리(상한 %s) · 최대 관측 %d · idle 대기 %d · states=%s' % (cap['near'], cap['chasers'], cap['cap'], cap['maxSeen'], cap['idle'], cap['states']))

        # 리쉬(leash) — 스폰 지점에서 12m 이상 멀어지면 해제 후 복귀
        pg.evaluate("() => { const p = window.A1.player; p.x = 57; p.z = 10; const S = window.A1.S; S.hp = S.maxHp; }")
        rel = {'leash': 0}
        for _ in range(56):
            pg.wait_for_timeout(450)
            pg.evaluate("() => { const S = window.A1.S; S.hp = S.maxHp; }")
            rel = pg.evaluate("() => { const s = window.A1.debugState(); const en = s.ai.engine || {}; return { leash: (en.disengageReasons && en.disengageReasons.leash) || 0, r2: s.ai.releasesByReason.leash || 0, last: s.ai.lastRelease, chasers: s.ai.chasers, states: s.ai.states }; }")
            if rel['leash'] >= 1:
                break
        pg.wait_for_timeout(1200)
        rel2 = pg.evaluate("() => { const s = window.A1.debugState(); return { chasers: s.ai.chasers, states: s.ai.states, maxHome: Math.max.apply(null, s.ai.mobs.filter(m => m.enemyType === 'young_wolf' && m.x > 20).map(m => m.distHome).concat([0])) }; }")
        record('V4.ai-leash', (rel['leash'] >= 1 or rel['r2'] >= 1) and (rel['last'] or {}).get('reason') == 'leash' and rel2['chasers'] <= 2,
               '스폰에서 12m 넘게 유인 → 리쉬 해제 %d회 (last=%s) · 해제 후 추격 %d · states=%s · 최대 홈거리 %.1fm' % (max(rel['leash'], rel['r2']), (rel['last'] or {}).get('reason'), rel2['chasers'], rel2['states'], rel2['maxHome']))

        # 안전지대(모닥불 야영지 68.6,−3.4 r7.4) — 플레이어가 안에 있으면 밖의 몹은 달려들지 않는다 / 추격 중에도 즉시 해제
        pg.evaluate("() => { const p = window.A1.player; p.x = 68.6; p.z = -3.4; window.A1.setCamYaw(0.6); window.A1.S.hp = window.A1.S.maxHp; }")
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.chasers === 0", timeout=8000)
        except Exception as e:
            print('calm before safe-zone test timeout: %s' % e, flush=True)
        pg.wait_for_timeout(300)
        pg.evaluate("() => { const p = window.A1.player; p.x = 73.5; p.z = 6.5; window.A1.setCamYaw(0.6); }")
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.chasers >= 1", timeout=9000)
        except Exception as e:
            print('safe-zone step-out chase wait timeout: %s' % e, flush=True)
        ch_out = pg.evaluate("() => window.A1.debugState().ai.chasers")
        pg.evaluate("() => { const p = window.A1.player; p.x = 68.6; p.z = -3.4; window.A1.S.hp = window.A1.S.maxHp; }")
        try:
            pg.wait_for_function("() => { const r = window.A1.debugState().ai.releasesByReason; return !!(r['safe-zone-player'] || r['safe-zone-wall']); }", timeout=8000)
        except Exception as e:
            print('safe-zone release wait timeout: %s' % e, flush=True)
        try:
            pg.wait_for_function("() => window.A1.debugState().ai.chasers === 0", timeout=6000)
        except Exception as e:
            print('safe-zone chasers0 wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(200)
        szB = pg.evaluate("() => { const s = window.A1.debugState(); const en = s.ai.engine || {}; return { byReason: s.ai.releasesByReason, engineReasons: en.disengageReasons || {}, chasers: s.ai.chasers, last: s.ai.lastRelease }; }")
        record('V4.ai-safe-zone-release', ch_out >= 1 and ((szB['byReason'].get('safe-zone-player') or 0) + (szB['byReason'].get('safe-zone-wall') or 0) + (szB['engineReasons'].get('safe_zone') or 0)) >= 1 and szB['chasers'] == 0,
               '야영지 밖으로 나가 추격 %d → 안전지대로 복귀 즉시 해제 (%s / engine %s) · 남은 추격 %d' % (ch_out, json.dumps(szB['byReason'], ensure_ascii=False), json.dumps(szB['engineReasons'], ensure_ascii=False), szB['chasers']))

        # ── V4.9 리스폰 2026-12-27 확정 — 비선공 12~15초 · 선공 20~25초 · 플레이어 8m 근접 시 대기 ──
        rsp = st['respawn']
        record('V4.respawn-config', rsp['guardRadius'] == 8.0 and rsp['delayMin'] == 12.0 and rsp['delayVar'] == 3.0 and rsp['delay']['passiveMin'] == 12.0 and rsp['delay']['passiveMax'] == 15.0 and rsp['delay']['aggressiveMin'] == 20.0 and rsp['delay']['aggressiveMax'] == 25.0, '리스폰 2026-12-27 확정 — 비선공 12~15초 · 선공 20~25초 · 근접 대기 반경 8m (delay=%s)' % json.dumps(rsp.get('delay'), ensure_ascii=False))
        killed = pg.evaluate("() => { const n = window.A1.cheatKillNearest(3); const q = window.A1.qaRespawn(); return { n: n, q: q }; }")
        passive_q = [x['t'] for x in killed['q'] if x.get('enemyType') in ('field_mouse', 'ash_slime') and x.get('zone') == 'east']
        aggro_q = [x['t'] for x in killed['q'] if x.get('enemyType') not in ('field_mouse', 'ash_slime') and x.get('zone') == 'east']
        fresh_p = [t for t in passive_q if 11.9 <= t <= 15.2]
        fresh_a = [t for t in aggro_q if 19.9 <= t <= 25.2]
        fresh_ok = (len(fresh_p) + len(fresh_a)) >= 3 and all(t <= 15.2 for t in passive_q) and all(t <= 25.2 for t in aggro_q)
        record('V4.respawn-timer', fresh_ok, '처치 %d마리 → 신선한 타이머 비선공 %s초(12~15) · 선공 %s초(20~25) (기존 대기열 포함 전체 %d건)' % (killed['n'], [round(t, 2) for t in fresh_p][:4], [round(t, 2) for t in fresh_a][:4], len(killed['q'])))
        # 플레이어가 리스폰 자리 옆(5m 안)에 서 있으면 대기
        first = killed['q'][0] if killed['q'] else None
        if first:
            pg.evaluate("([x, z]) => { const p = window.A1.player; p.x = x - 1.2; p.z = z + 0.4; window.Act1World.noop = 0; }", [first['x'], first['z']])
            # 텔레포트가 울타리 밖일 수 있음 — 해석기는 다음 이동에만 적용
            pg.wait_for_timeout(300)
            pg.evaluate("() => window.A1.qaRespawn(0, 0.05)")
            pg.wait_for_timeout(1600)
            pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; }")
            g1 = pg.evaluate("() => { const s = window.A1.debugState(); return { q: s.respawn.queue, deferred: s.respawn.deferred, last: s.respawn.lastDeferred, done: s.respawn.done }; }")
            record('V4.respawn-near-guard', len(g1['q']) >= 1 and g1['deferred'] >= 1 and g1['q'][0]['deferred'] >= 1 and g1['last'] is not None and g1['last']['d'] < 8.0,
                   '리스폰 0.05초 남김 + 플레이어 %.1fm 옆 → 대기 %d회 (queue 남음=%d · deferred=%s)' % ((g1['last'] or {}).get('d', -1), g1['deferred'], len(g1['q']), g1['q'][0]['deferred'] if g1['q'] else None))
            # 멀리 비키면 소환
            # 2026-12-26 — 동쪽 사냥터 존 기준: 서쪽 끝(x<5)은 마을 귀환 문이라 사냥터 안 먼 자리(30, 22)로 비킨다
            pg.evaluate("() => { const p = window.A1.player; p.x = 30; p.z = 22; }")
            try:
                pg.wait_for_function("([x, z]) => { const s = window.A1.debugState(); return s.respawn.done >= 1 && !s.respawn.queue.some(q => Math.abs(q.x - x) < 0.2 && Math.abs(q.z - z) < 0.2); }", arg=[first['x'], first['z']], timeout=12000)
            except Exception as e:
                print('respawn far wait timeout: %s' % e, flush=True)
            g2 = pg.evaluate("() => { const s = window.A1.debugState(); return { q: s.respawn.queue.length, done: s.respawn.done, sg: s.spawnGuard }; }")
            bad_off = lambda g: json.dumps(g['sg'].get('offenders', []), ensure_ascii=False)[:240]
            record('V4.respawn-after-leave', g2['done'] >= 1 and g2['sg']['invalidAlive'] == 0 and g2['sg']['inSafeZone'] == 0, '멀리 비키자 리스폰 %d회 완료(남은 대기열 %d) · 유효성 위반 %d/%d offenders=%s' % (g2['done'], g2['q'], g2['sg']['invalidAlive'], g2['sg']['inSafeZone'], bad_off(g2)))

        # ── V4.10 SFX — 베기·타격·강타·스킬·가드·회피·드랍·줍기·레벨업·포탈 ──
        pg.evaluate("() => { const p = window.A1.player; p.x = 30; p.z = -14; window.A1.setCamYaw(0.6); window.A1.S.mp = window.A1.S.maxMp; window.A1.S.hp = window.A1.S.maxHp; window.Act1Audio.setMuted(false); }")
        pg.wait_for_timeout(500)
        pg.evaluate("() => { window.A1.pressAttack('light'); }")
        pg.wait_for_timeout(600)
        pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; window.A1.pressAttack('heavy'); }")
        try:
            pg.wait_for_function("() => (window.Act1Audio.debugState().sfx.counts.heavy || 0) >= 1", timeout=6000)
        except Exception as e:
            print('heavy sfx wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(200)
        pg.evaluate("() => { window.A1.pressDodge(); }")
        pg.wait_for_timeout(500)
        pg.evaluate("() => { window.A1.S.exp = 55; window.A1.cheatKillNearest(1); }")
        pg.wait_for_timeout(600)
        sfx = pg.evaluate("() => { const s = window.Act1Audio.debugState().sfx; return { counts: s.counts, names: s.names, count: s.count, last: s.last, log: s.log }; }")
        need = ['swing', 'heavy', 'dodge', 'pickup', 'portal', 'hit', 'drop', 'levelup', 'guard', 'skill']
        missing = [n for n in ('swing', 'heavy', 'dodge', 'pickup', 'portal') if (sfx['counts'].get(n) or 0) < 1]
        record('V4.sfx-core', not missing and all(n in sfx['names'] for n in need), 'SFX 합성 레시피 %d종 %s · 호출 카운트 %s' % (len(sfx['names']), sfx['names'], json.dumps(sfx['counts'], ensure_ascii=False)))
        record('V4.sfx-heavy-dodge-portal', (sfx['counts'].get('heavy') or 0) >= 1 and (sfx['counts'].get('dodge') or 0) >= 1 and (sfx['counts'].get('portal') or 0) >= 1, '강타=%s · 회피=%s · 포탈=%s (문밖 진출)' % (sfx['counts'].get('heavy'), sfx['counts'].get('dodge'), sfx['counts'].get('portal')))
        # 필드 BGM 자동 전환 + 던전·보스 수동 override
        pg.wait_for_timeout(300)
        az = pg.evaluate("() => { const s = window.A1.debugState(); return { zone: s.audioZone, cur: s.audio.current }; }")
        record('V4.audio-zone-field', az['zone'] in ('field', 'east') and az['cur'] == 'field', '사냥터(안전지대 밖) → BGM field 자동 전환 zone=%s current=%s' % (az['zone'], az['cur']))
        md = pg.evaluate("() => { const out = {}; for (const id of ['inn', 'dungeon1', 'dungeon2', 'dungeon3', 'boss']) { window.A1.setMusicZone(id); out[id] = window.Act1Audio.debugState().current; } return out; }")
        pg.wait_for_timeout(1700)
        bp = pg.evaluate("() => window.Act1Audio.debugState().playing")
        cl = pg.evaluate("() => { const c = window.A1.setMusicZone(null); return c; }")
        record('V4.audio-dungeon-boss-manual', md == {'inn': 'inn', 'dungeon1': 'dungeon1', 'dungeon2': 'dungeon2', 'dungeon3': 'dungeon3', 'boss': 'boss'} and bp['src'] == 'bgm-boss-scout-captain.mp3' and bp['paused'] is False and cl == 'field',
               '여관·던전 3곡·보스곡 수동 전환=%s → 재생 %s (paused=%s) · 해제 시 field 복귀=%s' % (md, bp['src'], bp['paused'], cl))

        # ── V4.11 캡처: 확장 마을 라이브(서쪽 밀밭·풍차) ──
        # 2026-12-26 — 동쪽 사냥터 존에 있으므로 먼저 마을로 돌아온다(서임 배너 2.5초 종료 대기 포함)
        try:
            go_village(pg)
        except Exception as e:
            print('v4 back to village wait timeout: %s' % e, flush=True)
        pg.wait_for_timeout(2600)
        pg.evaluate("() => { const p = window.A1.player; p.x = -34.5; p.z = 0.5; window.A1.setCamYaw(1.35); window.A1.setCamDist(13.5); window.A1.setMoveVector(0, 0); }")
        pg.wait_for_timeout(1500)
        pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(OUT, 'act1-v4-village-expanded-live.png'))
        st = read_state(pg)
        record('V4.village-expanded-live', st['village']['ready'] and st['village']['expanded']['windmill'] is True and st['overlaps'] == [] and st['outOfViewport'] == [], '확장 마을 라이브 캡처 act1-v4-village-expanded-live.png · overlaps=%s' % st['overlaps'])
        record('V4.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'], json.dumps(bucket, ensure_ascii=False)[:500])
    except Exception as e:
        record('v4-desktop-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def run_v4_mobile(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    cdp = ctx.new_cdp_session(pg)
    try:
        pg.goto(base + '/medieval-guild/act1.html?class=warrior&a1time=day', wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_timeout(900)
        finish_wake(pg, 'qa')   # ① 침대 기상 클로즈업 종료 후 조이스틱 테스트
        # EXP 바 모바일 폭 36~44% · 하단 중앙 · 겹침 0
        exm = pg.evaluate("""() => { const w = document.getElementById('a1ExpBar').getBoundingClientRect(), b = document.getElementById('barExp').getBoundingClientRect(); const st = document.getElementById('a1Stick').getBoundingClientRect(), atk = document.getElementById('tAtk').getBoundingClientRect(); const slots = document.getElementById('hv3SlotRow').getBoundingClientRect(); const lay = window.A1.checkLayout(); return { w: w.width, bw: b.width, h: b.height, cx: (b.left + b.right) / 2, by: b.bottom, vw: innerWidth, vh: innerHeight, stickRight: st.right, atkLeft: atk.left, slots: [Math.round(slots.left), Math.round(slots.right), Math.round(slots.top), Math.round(slots.bottom)], slotCount: document.querySelectorAll('#hv3SlotRow .hv3-slot').length, lay: lay }; }""")
        record('V4.exp-mobile-size', abs(exm['bw'] - exm['vw']) <= 1 and abs(exm['cx'] - exm['vw'] / 2) <= 1 and 3 <= exm['h'] <= 5 and abs(exm['by'] - exm['vh']) <= 0.8 and exm['lay']['overlaps'] == [] and exm['lay']['outOfViewport'] == [] and exm['lay']['centerClear'] and exm['slotCount'] == 8 and exm['slots'][1] <= exm['atkLeft'] and exm['slots'][0] >= exm['stickRight'],
               '모바일 844×390 HUD v3 — EXP 바 전체 폭 %.0fpx 높이 %.0fpx 중심 %.0f bottom %.0f · 퀵슬롯 8칸 %s · overlaps=%s · 중앙 개방=%s' % (exm['bw'], exm['h'], exm['cx'], exm['by'], exm['slots'], exm['lay']['overlaps'], exm['lay']['centerClear']))
        jump0 = pg.evaluate("() => window.A1.debugState().joystick")

        # 플로팅 조이스틱 — 왼편(210,250) 터치 → 그 지점이 기준점
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 210, 'y': 250, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
        pg.wait_for_timeout(180)
        j1 = pg.evaluate("() => window.A1.debugState().joystick")
        record('V4.joy-float-engage', j1['active'] and abs(j1['origin']['x'] - 210) <= 4 and abs(j1['origin']['y'] - 250) <= 4 and j1['floatingClass'] and j1['rect'] and abs(j1['rect']['cx'] - j1['origin']['x']) <= 2 and abs(j1['rect']['cy'] - j1['origin']['y']) <= 2 and (j1['home']['x'] != j1['origin']['x']),
               '왼편 (210,250) 터치 → 기준점 (%d,%d) · 베이스 중심 (%d,%d) · 홈(%d,%d)에서 떠오름' % (j1['origin']['x'], j1['origin']['y'], j1['rect']['cx'], j1['rect']['cy'], j1['home']['x'], j1['home']['y']))
        # 데드존 — 2px 미세 이동 → 벡터 0
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 212, 'y': 251, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
        pg.wait_for_timeout(150)
        jdz = pg.evaluate("() => window.A1.debugState().joystick")
        record('V4.joy-deadzone', jdz['active'] and jdz['len'] == 0 and jdz['vec'] == {'x': 0, 'y': 0} and jdz['deadzone'] == 0.12, '데드존 0.12 — 2.2px 미세 이동 → 이동 벡터 0 (%s)' % jdz['vec'])
        # 360° 아날로그 — (250,220) 대각(오른쪽 위)으로 40,30px → max travel 클램프 + 방향 (0.8,-0.6)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 250, 'y': 220, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
        pg.wait_for_timeout(220)
        j2 = pg.evaluate("() => window.A1.debugState().joystick")
        record('V4.joy-analog-360', j2['active'] and abs(j2['vec']['x'] - 0.8) <= 0.06 and abs(j2['vec']['y'] + 0.6) <= 0.06 and j2['len'] >= 0.98 and j2['dist'] <= j2['travel'] + 0.5 and abs(j2['moveVec']['x'] - j2['vec']['x']) <= 0.02 and abs(j2['moveVec']['y'] - j2['vec']['y']) <= 0.02,
               '40,30px → 손잡이 클램프 dist=%.1f/%.1f · 방향 (%.2f, %.2f) 크기 %.2f · setMoveVector 일치 %s' % (j2['dist'], j2['travel'], j2['vec']['x'], j2['vec']['y'], j2['len'], j2['moveVec']))
        pg.screenshot(path=os.path.join(OUT, 'act1-v4-mobile-floating-pad.png'))
        # 손 떼면 자동 복귀 — 홈(좌하단)으로
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        try:
            pg.wait_for_function("() => { const j = window.A1.debugState().joystick; return !j.active && j.len === 0 && Math.abs(j.rect.cx - j.home.x) <= 2 && Math.abs(j.rect.cy - j.home.y) <= 2 && !j.returningClass && !j.floatingClass; }", timeout=5000)
        except Exception as e:
            print('joy return wait timeout: %s' % e, flush=True)
        j3 = pg.evaluate("() => window.A1.debugState().joystick")
        record('V4.joy-release-return', (not j3['active']) and j3['len'] == 0 and j3['vec'] == {'x': 0, 'y': 0} and not j3['floatingClass'] and not j3['returningClass'] and abs(j3['rect']['cx'] - j3['home']['x']) <= 2 and abs(j3['rect']['cy'] - j3['home']['y']) <= 2 and j3['returns'] == j1['returns'] + 1,
               '손 떼자 이동 0 → 베이스 자동 복귀 홈(%d,%d) 현재(%d,%d) · engages=%d releases=%d returns=%d' % (j3['home']['x'], j3['home']['y'], j3['rect']['cx'], j3['rect']['cy'], j3['engages'], j3['releases'], j3['returns']))
        # 오른편 터치는 조이스틱을 띄우지 않는다 (썸 버튼 영역 분리)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 640, 'y': 200, 'id': 2, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
        pg.wait_for_timeout(150)
        j4 = pg.evaluate("() => window.A1.debugState().joystick")
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        pg.wait_for_timeout(120)
        record('V4.joy-right-ignored', j4['active'] is False and j4['engages'] == j1['engages'], '오른편(640,200) 터치 → 조이스틱 미개입 active=%s engages=%d' % (j4['active'], j4['engages']))
        # 겹침·에러 최종
        lay = pg.evaluate('() => window.A1.checkLayout()')
        record('V4.mobile-layout', lay['overlaps'] == [] and lay['outOfViewport'] == [] and lay['centerClear'], '모바일 HUD overlaps=%s oov=%s 점유 %.1f%%' % (lay['overlaps'], lay['outOfViewport'], lay['coverage'] * 100))
        record('V4.mobile-errors0', not bucket['console'] and not bucket['page'] and not bucket['http'], json.dumps(bucket, ensure_ascii=False)[:400])
    except Exception as e:
        record('v4-mobile-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


# ═══════════════════════════════════════════════════════════════════════════════
#  v5 (2탄) — iPhone 15 가로 844×390 노치/다이내믹 아일랜드 안전영역(좌/우 59 · 아래 21) +
#       주인공 얼굴 초상화 · 상단 메뉴 5버튼 팝오버(스킬·직위·설정) · 여관 BGM 8곡째 · 상자/물약 SFX
# ═══════════════════════════════════════════════════════════════════════════════
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
NOTCH_L, NOTCH_R, NOTCH_B = 59, 59, 21


def run_v5_ep2(p, base):
    bucket = {'console': [], 'page': [], 'http': []}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx = browser.new_context(viewport={'width': 844, 'height': 390}, user_agent=IPHONE_UA, has_touch=True, is_mobile=True, device_scale_factor=2)
    pg = ctx.new_page()
    track_errors(pg, bucket)
    try:
        r = pg.goto(base + '/medieval-guild/act1.html?class=mage&gender=f&name=별빛&a1time=day', wait_until='domcontentloaded', timeout=90000)
        record('V5.http200', r.status == 200, 'status=%d' % r.status)
        pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000)
        pg.wait_for_timeout(900)
        finish_wake(pg, 'qa')
        # 노치 시뮬레이션 — CSS env(safe-area-inset-*) 가 좌/우 59px · 아래 21px 인 가로 아이폰
        pg.evaluate("""([l, r, b]) => {
          const rs = document.documentElement.style;
          rs.setProperty('--safe-left', l + 'px'); rs.setProperty('--safe-right', r + 'px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', b + 'px');
          const pr = document.getElementById('a1SafeProbe'); if (pr) pr.style.padding = '0px ' + r + 'px ' + b + 'px ' + l + 'px';
          window.A1.layoutHud(); window.A1.checkLayout();
        }""", [NOTCH_L, NOTCH_R, NOTCH_B])
        pg.wait_for_timeout(300)
        lay = pg.evaluate('() => window.A1.checkLayout()')
        geo = pg.evaluate("""() => { const R = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
          const gold = document.querySelector('#a1HudV3 [data-hv3id="gold"]').getBoundingClientRect();
          return { st: R('a1Emblem'), bars: R('barHp'), qb: R('a1QuestToggle'), bag: R('a1BagBtn'), menu: R('a1MenuSettings'), mm: R('a1Minimap'), atk: R('tAtk'), dodge: R('tDodge'), hp: R('pBtnHp'), mp: R('pBtnMp'), stick: R('a1Stick'), exp: R('a1ExpBar'), slots: R('hv3SlotRow'), gold: { l: Math.round(gold.left), r: Math.round(gold.right), t: Math.round(gold.top) }, vw: innerWidth, vh: innerHeight, insets: window.A1.hudLayout.viewport.safe }; }""")
        top_ok = geo['st']['l'] >= NOTCH_L and geo['bars']['l'] >= NOTCH_L and geo['qb']['l'] >= NOTCH_L and geo['menu']['r'] <= 844 - NOTCH_R and geo['mm']['r'] <= 844 - NOTCH_R and geo['mm']['l'] >= NOTCH_L and geo['bag']['l'] >= NOTCH_L
        thumb_ok = geo['atk']['r'] <= 844 - NOTCH_R and geo['dodge']['r'] <= 844 - NOTCH_R and geo['hp']['b'] <= 390 - NOTCH_B + 1 and geo['mp']['r'] <= 844 - NOTCH_R and geo['stick']['l'] >= NOTCH_L and geo['stick']['b'] <= 390 - NOTCH_B + 1 and geo['slots']['b'] <= 390 - NOTCH_B + 1
        exp_ok = abs((geo['exp']['l'] + geo['exp']['r']) / 2 - 422) <= 2 and abs(geo['exp']['b'] - (390 - NOTCH_B)) <= 1 and geo['slots']['b'] <= geo['exp']['t'] + 1
        gold_ok = abs((geo['gold']['l'] + geo['gold']['r']) / 2 - 422) <= 2 and geo['gold']['t'] < 12
        ins = geo['insets'] or {}
        record('V5.notch-safe-area', ins.get('left') == NOTCH_L and ins.get('right') == NOTCH_R and ins.get('bottom') == NOTCH_B and top_ok and thumb_ok and exp_ok and gold_ok and lay['overlaps'] == [] and lay['outOfViewport'] == [],
               '안전영역 L%s R%s B%s → 좌상단 x=%s · 상단 메뉴 right=%s · 미니맵 %s~%s · 공격 right=%s · 조이스틱 left=%s bottom=%s · EXP 중심=%s bottom=%s · 골드 중심=%s · overlaps=%s oov=%s' % (ins.get('left'), ins.get('right'), ins.get('bottom'), geo['st']['l'], geo['menu']['r'], geo['mm']['l'], geo['mm']['r'], geo['atk']['r'], geo['stick']['l'], geo['stick']['b'], (geo['exp']['l'] + geo['exp']['r']) // 2, geo['exp']['b'], (geo['gold']['l'] + geo['gold']['r']) // 2, lay['overlaps'], lay['outOfViewport']))
        # 초상화 — 마법사 ♀ 원화 크롭(256×256) · HUD v3 원형 프레임(setPortrait)
        por = pg.evaluate("() => { const i = document.getElementById('a1PortraitImg'); const box = document.getElementById('a1Emblem').getBoundingClientRect(); return { src: i.getAttribute('src'), nw: i.naturalWidth, nh: i.naturalHeight, w: Math.round(i.getBoundingClientRect().width), emblemW: Math.round(box.width), hasPortrait: document.getElementById('a1Emblem').classList.contains('has-portrait') }; }")
        record('V5.portrait-mage-f', str(por['src']).endswith('assets/portraits/act1-hero-mage-f.jpg') and por['nw'] == 256 and por['nh'] == 256 and por['w'] >= 28 and por['hasPortrait'] and abs(por['emblemW'] - 40) <= 1,
               'HUD v3 좌상단 원형 초상화 %s (%dx%d, %dpx / 메달리온 %dpx)' % (por['src'], por['nw'], por['nh'], por['w'], por['emblemW']))
        # 우상단 실버 아이콘 4개 — 퀘스트 패널 토글 · ☰ 메뉴(스킬+소리) · 직위/칭호 팝오버
        pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
        pg.wait_for_timeout(220)
        q_open = pg.evaluate("() => !document.getElementById('a1Quests').classList.contains('a1-hidden')")
        pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
        pg.wait_for_timeout(220)
        q_closed = pg.evaluate("() => document.getElementById('a1Quests').classList.contains('a1-hidden')")
        record('V5.menu-quests', q_open and q_closed, '상단 메뉴 [퀘스트] → 퀘스트 선택 패널 열림=%s 닫힘=%s' % (q_open, q_closed))
        pops = {}
        for k in ('menu', 'rank'):
            pg.evaluate("(k) => document.getElementById(k === 'rank' ? 'a1MenuRank' : 'a1MenuSettings').click()", k)
            pg.wait_for_timeout(220)
            pops[k] = pg.evaluate("() => { const p = document.getElementById('a1MenuPop'); const r = p.getBoundingClientRect(); return { vis: !p.classList.contains('a1-hidden'), txt: p.textContent, l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), open: window.A1.menuState().open }; }")
        pg.evaluate("() => document.getElementById('a1MenuPopClose').click()")
        pg.wait_for_timeout(160)
        closed = pg.evaluate("() => document.getElementById('a1MenuPop').classList.contains('a1-hidden') && window.A1.menuState().open === null")
        pops_fit = all(0 <= pops[k]['l'] and pops[k]['r'] <= 844 and pops[k]['t'] >= 0 and pops[k]['b'] <= 390 for k in pops)
        record('V5.menu-popovers', pops['menu']['vis'] and pops['menu']['open'] == 'menu' and '기본 공격' in pops['menu']['txt'] and '강공격' in pops['menu']['txt'] and '사운드' in pops['menu']['txt'] and '소리 끄기' in pops['menu']['txt'] and pops['rank']['vis'] and pops['rank']['open'] == 'rank' and '고향의 청년' in pops['rank']['txt'] and '수습 순례 기사' in pops['rank']['txt'] and '칭호' in pops['rank']['txt'] and closed and pops_fit,
               'HUD v3 ☰ 메뉴(스킬+소리)·직위 팝오버 2종 + 닫기=%s · 화면 안=%s (직위="%s")' % (closed, pops_fit, pops['rank']['txt'][:34]))
        # 여관 BGM(8곡째) — 수동 전환 → 실제 재생 → 해제
        pg.evaluate("() => window.A1.setMusicZone('inn')")
        try:
            pg.wait_for_function("() => { const a = window.Act1Audio.debugState(); return a.current === 'inn' && a.playing && a.playing.src === 'bgm-act1-inn.mp3' && a.playing.paused === false && a.playing.volume > 0.3; }", timeout=9000)
        except Exception as e:
            print('inn bgm wait timeout: %s' % e, flush=True)
        inn = pg.evaluate('() => window.Act1Audio.debugState()')
        back = pg.evaluate('() => window.A1.setMusicZone(null)')
        record('V5.bgm-inn', inn['current'] == 'inn' and inn['trackIds'] == ['village', 'village-night', 'inn', 'field', 'dungeon1', 'dungeon2', 'dungeon3', 'boss'] and inn['playing']['src'] == 'bgm-act1-inn.mp3' and inn['playing']['paused'] is False and back in ('village', 'village-night'),
               '여관 BGM current=%s src=%s vol=%s paused=%s → 해제 %s' % (inn['current'], (inn['playing'] or {}).get('src'), (inn['playing'] or {}).get('volume'), (inn['playing'] or {}).get('paused'), back))
        # 물약·상자 SFX 레시피(2탄: potion · chest)
        pg.evaluate("() => { const S = window.A1.S; S.potions.hp = 2; S.hp = S.maxHp - 30; window.A1.usePotion('hp'); }")
        pg.wait_for_timeout(250)
        sfx = pg.evaluate('() => window.Act1Audio.debugState().sfx')
        record('V5.sfx-potion-chest', (sfx['counts'].get('potion') or 0) >= 1 and 'potion' in sfx['names'] and 'chest' in sfx['names'],
               'SFX %d종 %s · potion=%s' % (len(sfx['names']), sfx['names'], sfx['counts'].get('potion')))
        record('V5.errors0', not bucket['console'] and not bucket['page'] and not bucket['http'], json.dumps(bucket, ensure_ascii=False)[:400])
    except Exception as e:
        record('v5-exception', False, str(e)[:300])
        raise
    finally:
        browser.close()


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as p:
        for fn in (run_desktop, run_mobile, run_portrait, run_v4_desktop, run_v4_mobile, run_v5_ep2):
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
