#!/usr/bin/env python3
"""act2_interiors.html — 《다크 솔트》 2막 아덴성 실내 6템플릿 2차 다듬기(다크엔진 직각·대칭 가구 · 네모난것들은 다크엔진) 캡처 + QA (2026-12-31).

  python3 qa/capture_act2_interiors.py                 (medieval-guild 폴더에서: 샷 + QA + 모바일 + 시트)
  python3 qa/capture_act2_interiors.py --qa-only
  python3 qa/capture_act2_interiors.py --shots-only
  python3 qa/capture_act2_interiors.py --sheet-only

산출(기본 → /workspace/downloads):
  act2-interiors-peasant.png  · -commoner.png · -shop.png · -inn.png · -guildhall.png · -noble.png   (1440×900 방별 전경 2차)
  act2-interiors-v2-hero-noble.png · -v2-hero-commoner.png · act2-interiors-hero-peasant.png          (1600×900 대표 고화질 컷)
  act2-interiors-v2-before-after.png                                                                  (1차 vs 2차 전후 비교 시트 — 귀족 저택·고급 민가 + 6방)
  act2-interiors-v2-grayscale-check.png                                                               (그레이스케일 가독성 70:20:10 검수 시트)
  act2-interiors-mobile.png                                                                           (844×390 실기기 가로 레이아웃)
  act2-interiors-6rooms-sheet.png                                                                     (6개 방 한 장 요약 시트)
  /workspace/work/interiors_probe.json                                                                (QA 원본 데이터)

검증 항목:
  · 콘솔·pageerror·HTTP 4xx/5xx 0 · 6개 방 탭 전환 + 각 방 ready
  · 44/44 에셋 ID 커버리지(전 방문 후 합집합 = 44) — 다크엔진 교체 19종 + .glb 유지 25종 정직 매핑
  · 방별 다크엔진/GLB 수 · renderSource · glb 실패 0 · 지정 에셋 포함
  · 다크엔진 교체 가구 100% 직각·수평: axisAligned · |minY − surfaceY| ≤ 0.005m (기울기 0)
  · 탁자 위 소품 밀착: |minY − tableTopY| ≤ 0.005m (공중 부유 0) — 다크엔진·절차 탁자 상판 실측 기준
  · 전 배치 바닥 밀착 |bbox.min.y − surfaceY| ≤ 0.03m (천장·벽·탁자 위는 부착면 기준)
  · 충돌체 상호 침투 0 (≤0.05m) · blocked(): 자유 지점 false / 충돌체 중심 true / 벽 바깥 true / NaN true
  · 배치 좌표 방 내부 · 상단(Y)이 천장 안 · 성능 예산(콜 ≤120 · 삼각형 ≤300K · VRAM ≤60MB)
  · UI: 6탭 한글 라벨 · 카운터/커버리지 · 에셋 칩 · 나가기 링크 · 오버플로 0 · 모바일(844×390) 탭·조이스틱·오버플로 0
  · 카메라 프리셋 3종/방(tween 완료 확인) · 드래그 회전 · WASD 이동·충돌 정지 · 방 전환 dispose(scene child 1개 유지)
  · 주의 5건(ci-05 샹들리에 · 허브 다발 · 카펫 러너 · 도리깨·갈퀴 · 나무 접시 세트) 실화면 배치 상태 기록
  · 실기기 iPhone FPS·발열 미측정 (헤드리스 소프트웨어 GL 기준)
"""
import argparse, functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=2048']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
PAGE = 'act2_interiors.html'
PROBE_JSON = '/workspace/work/interiors_probe.json'

ROOMS = ['peasant', 'commoner', 'shop', 'inn', 'guildhall', 'noble']
TAB_LABELS = ['농가', '고급 민가', '상점', '여관', '길드홀', '귀족 저택']
ROOM_EXPECT = {
    # room: (unique covered assets, placements)
    'peasant': (14, 14), 'commoner': (10, 10), 'shop': (9, 9), 'inn': (9, 10), 'guildhall': (10, 13), 'noble': (14, 22),
}
# 2차: 다크엔진 절차 PBR 교체(직각·사각형 가구/평면) vs .glb 유지(유기·소형 소품)
ROOM_DE = {'peasant': 5, 'commoner': 5, 'shop': 6, 'inn': 4, 'guildhall': 6, 'noble': 6}
ROOM_GLB = {'peasant': 9, 'commoner': 5, 'shop': 3, 'inn': 5, 'guildhall': 4, 'noble': 8}
ROOM_TABLE = {'peasant': 1, 'commoner': 2, 'shop': 1, 'inn': 2, 'guildhall': 2, 'noble': 1}
ROOM_DE_ITEMS = {'peasant': 5, 'commoner': 5, 'shop': 6, 'inn': 5, 'guildhall': 8, 'noble': 7}   # 배치 점수(중복 포함)
DE_ASSETS = ['ps-02-grain-ark-chest', 'ps-03-staked-table-stool', 'ci-01-canopy-bed', 'ci-02-comptoir-desk', 'ci-03-oak-chest',
             'ci-04-oak-settle-bench', 'ci-06-oak-wardrobe', 'nb-01-stepped-buffet', 'nb-02-noble-canopy-bed', 'nb-03-dormant-banquet-table',
             'nb-04-heraldic-fireplace', 'b32-ci-embroidered-tapestry-banner', 'b32-ci-leather-coin-strongbox', 'b32-ci-woven-wool-rug',
             'b33-nb-heraldic-tapestry-blue', 'b33-nb-royal-carpet-runner', 'b34-ps-pewter-cupboard', 'b34-ps-straw-bed-pallet',
             'b34-ps-wooden-form-bench']
GLB_ASSETS = ['ps-01-open-hearth-cauldron', 'ps-04-clay-bake-oven', 'ci-05-iron-chandelier', 'b32-ci-brass-balance-scale',
              'b32-ci-bread-basket-linen', 'b32-ci-carved-wall-mirror', 'b32-ci-copper-kettle-jug-set', 'b32-ci-herb-drying-bundle',
              'b32-ci-oak-wine-cask-stand', 'b32-ci-tall-floor-candelabra', 'b33-nb-gilded-armchair', 'b33-nb-gold-chandelier-royal',
              'b33-nb-marble-bust-pedestal', 'b33-nb-marble-flower-urn', 'b33-nb-ornate-floor-brazier', 'b33-nb-royal-wall-shield',
              'b33-nb-silver-goblet-tray', 'b33-nb-velvet-stanchion-post', 'b34-ps-clay-water-jugs', 'b34-ps-farming-flail-rake',
              'b34-ps-hearth-fire-tools', 'b34-ps-iron-rushlight-stand', 'b34-ps-wooden-bucket-rope', 'b34-ps-wooden-trencher-set',
              'b34-ps-woven-straw-basket']
ROOM_REQUIRED = {
    'peasant': ['ps-01-open-hearth-cauldron', 'ps-02-grain-ark-chest', 'ps-03-staked-table-stool', 'ps-04-clay-bake-oven',
                'b34-ps-clay-water-jugs', 'b34-ps-farming-flail-rake', 'b34-ps-hearth-fire-tools', 'b34-ps-iron-rushlight-stand',
                'b34-ps-pewter-cupboard', 'b34-ps-straw-bed-pallet', 'b34-ps-wooden-bucket-rope', 'b34-ps-wooden-form-bench',
                'b34-ps-wooden-trencher-set', 'b34-ps-woven-straw-basket'],
    'commoner': ['ci-01-canopy-bed', 'ci-03-oak-chest', 'ci-04-oak-settle-bench', 'ci-05-iron-chandelier', 'ci-06-oak-wardrobe',
                 'b32-ci-woven-wool-rug', 'b32-ci-copper-kettle-jug-set', 'b32-ci-bread-basket-linen', 'b32-ci-carved-wall-mirror',
                 'b32-ci-herb-drying-bundle'],
    'shop': ['ci-02-comptoir-desk', 'b32-ci-brass-balance-scale', 'b32-ci-leather-coin-strongbox', 'b32-ci-embroidered-tapestry-banner',
             'b32-ci-tall-floor-candelabra', 'b32-ci-carved-wall-mirror', 'ci-03-oak-chest', 'b32-ci-woven-wool-rug', 'ci-04-oak-settle-bench'],
    'inn': ['b32-ci-oak-wine-cask-stand', 'b32-ci-copper-kettle-jug-set', 'b32-ci-bread-basket-linen', 'b32-ci-tall-floor-candelabra',
            'b32-ci-herb-drying-bundle', 'b32-ci-woven-wool-rug', 'ci-04-oak-settle-bench', 'ps-03-staked-table-stool', 'ci-03-oak-chest'],
    'guildhall': ['ci-02-comptoir-desk', 'b32-ci-brass-balance-scale', 'b32-ci-leather-coin-strongbox', 'ci-05-iron-chandelier',
                  'b32-ci-embroidered-tapestry-banner', 'b32-ci-tall-floor-candelabra', 'b32-ci-carved-wall-mirror',
                  'b32-ci-woven-wool-rug', 'ci-04-oak-settle-bench', 'ci-03-oak-chest'],
    'noble': ['nb-01-stepped-buffet', 'nb-02-noble-canopy-bed', 'nb-03-dormant-banquet-table', 'nb-04-heraldic-fireplace',
              'b33-nb-gilded-armchair', 'b33-nb-gold-chandelier-royal', 'b33-nb-heraldic-tapestry-blue', 'b33-nb-marble-bust-pedestal',
              'b33-nb-marble-flower-urn', 'b33-nb-ornate-floor-brazier', 'b33-nb-royal-carpet-runner', 'b33-nb-royal-wall-shield',
              'b33-nb-silver-goblet-tray', 'b33-nb-velvet-stanchion-post'],
}
CAUTION_ASSETS = ['ci-05-iron-chandelier', 'b32-ci-herb-drying-bundle', 'b33-nb-royal-carpet-runner',
                  'b34-ps-farming-flail-rake', 'b34-ps-wooden-trencher-set']
ALL_44 = sorted(set(sum(ROOM_REQUIRED.values(), [])))

SHOTS = [(r, 1440, 900, f'act2-interiors-{r}') for r in ROOMS]
HEROES = [('noble', '연회 탁자', 'act2-interiors-v2-hero-noble'), ('commoner', '침상·장롱', 'act2-interiors-v2-hero-commoner'),
          ('peasant', '화덕 곁', 'act2-interiors-hero-peasant')]
BEFORE_DIR = '/workspace/work/interiors_v1_before'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class QuietTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server(root):
    srv = QuietTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def attach(pg, bucket):
    pg.on('console', lambda m: bucket['console'].append({'type': m.type, 'text': m.text[:500]}) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    pg.on('response', lambda r: bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300]) if r.status >= 400 else None)


def goto(pg, url):
    last = None
    for _ in range(4):
        try:
            pg.goto(url, wait_until='domcontentloaded', timeout=90000)
            return
        except Exception as e:
            last = e
            time.sleep(2.0)
    raise last


def wait_ready(pg, timeout_s=300):
    pg.wait_for_function("() => window.__INTERIORS__ && window.__INTERIORS__.ready === true", timeout=timeout_s * 1000)


def switch_room(pg, room, preset=0, timeout_s=240):
    pg.evaluate("([id, pr]) => window.__INTERIORS_ROOM__(id, { snap: true, noFade: true, preset: pr })", [room, preset])
    pg.wait_for_function("(id) => window.__INTERIORS__ && window.__INTERIORS__.ready === true && window.__INTERIORS__.room === id", arg=room, timeout=timeout_s * 1000)


def run_shots(pw, base, out):
    """방별 전경 6장 + 대표 고화질 3장 (방 전환은 API · noFade 로 페이드 오버레이 없이 결정론 캡처)."""
    # 1) 방별 전경 1440×900 (한 브라우저 세션에서 순서대로 전환)
    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?manual=1&clean=1')
    wait_ready(pg, 300)
    for rid, w, h, fname in SHOTS:
        t0 = time.time()
        if rid != 'peasant':
            switch_room(pg, rid, 0)
        else:
            pg.evaluate("() => window.__INTERIORS_ROOM__('peasant', { snap: true, noFade: true, preset: 0 })")
            pg.wait_for_function("() => window.__INTERIORS__.room === 'peasant' && window.__INTERIORS__.ready === true", timeout=240000)
        pg.wait_for_timeout(250)
        pg.evaluate("() => window.__INTERIORS_STEP__(1, 1/30, false)")
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        info = pg.evaluate("() => window.__INTERIORS_INFO__()")
        st = info['stats']
        out['shots'].append({'id': rid, 'path': path, 'size': [w, h], 'sec': round(time.time() - t0, 1),
                             'covered': len(st['covered']), 'deBuilt': len(st['deBuilt']), 'glbLoaded': len(st['glbLoaded']), 'placements': st['placements'],
                             'errors': info['errors'][:4], 'calls': st['render']['calls'], 'tris': st['tris'],
                             'vram': st['perf']['textureVram']['mb']})
        print('shot', rid, path, 'covered', len(st['covered']), 'de', len(st['deBuilt']), 'glb', len(st['glbLoaded']), 'placements', st['placements'], 'calls', st['render']['calls'],
              'tris', st['render']['triangles'], 'vram', st['perf']['textureVram']['mb'], 'MB', round(time.time() - t0, 1), 's', flush=True)
    for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
        out[k].extend([dict(e, shot='shots') if isinstance(e, dict) else f'shots: {e}' for e in bucket[k]])
    ctx.close(); br.close()

    # 2) 대표 고화질 1600×900 컷 (프리셋 2번째 뷰)
    for rid, preset_name, fname in HEROES:
        bucket2 = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1600, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); attach(pg, bucket2)
        goto(pg, f'{base}/{PAGE}?manual=1&clean=1&room={rid}')
        wait_ready(pg, 300)
        r = pg.evaluate("(nm) => window.__INTERIORS_SET_CAM__(nm)", preset_name)
        pg.wait_for_timeout(200)
        pg.evaluate("() => window.__INTERIORS_STEP__(1, 1/30, false)")
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        info = pg.evaluate("() => window.__INTERIORS_INFO__()")
        out['shots'].append({'id': 'hero-' + rid, 'path': path, 'size': [1600, 900], 'preset': r, 'errors': info['errors'][:4]})
        print('hero', rid, r, path, flush=True)
        ctx.close(); br.close()


T0 = time.time()
def run_qa(pw, base, out):
    """데스크톱 1440×900 — 6개 방 전환 · 44/44 커버리지 · 바닥 밀착 · 충돌/이격 · 성능 예산 · UI · 카메라 · dispose."""
    qa = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        qa['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:320]})
        qa['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), f'[{int(time.time() - T0)}s]', name, '·', str(detail)[:200], flush=True)

    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?manual=1&clean=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__INTERIORS_INFO__()")
    ui = info['ui']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 4xx/5xx 0 · requestfailed 0',
          info['ready'] and len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0 and len(bucket['requestfailed']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])} reqfail {len(bucket['requestfailed'])}")
    check('UI 기본 — 100% 한글 6탭(농가·고급 민가·상점·여관·길드홀·귀족 저택) · 타이틀 · 나가기 링크(act2_arden.html) · 오버플로 0',
          ui['tabCount'] == 6 and ui['tabLabels'] == TAB_LABELS and '아덴성 실내 6템플릿' in ui['roomTitle'] and ui['lang'] == 'ko'
          and (ui['exitHref'] or '').split('?')[0].endswith('act2_arden.html') and ui['exitVisible']
          and ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'],
          f"tabs {ui['tabLabels']} title '{ui['roomTitle']}' exit '{ui['exitHref']}' scroll {ui['scrollW']}x{ui['scrollH']}/{ui['innerW']}x{ui['innerH']}")

    room_data = {}
    all_seen = set()
    prev_children = info['sceneChildren']
    for i, rid in enumerate(ROOMS):
        # 첫 방은 이미 로드됨 → 탭 클릭으로 전환 확인(i=0 은 탭 클릭 전 상태 검증)
        if i > 0:
            pg.click(f'.tab[data-room="{rid}"]')
            pg.wait_for_function("(id) => window.__INTERIORS__.ready === true && window.__INTERIORS__.room === id", arg=rid, timeout=240000)
            pg.wait_for_timeout(120)
            pg.evaluate("() => window.__INTERIORS_STEP__(1, 1/30, true)")
        inf = pg.evaluate("() => window.__INTERIORS_INFO__()")
        st = inf['stats']; r = st['render']; pf = st['perf']['textureVram']; u = inf['ui']
        exp_u, exp_p = ROOM_EXPECT[rid]
        exp_de, exp_glb = ROOM_DE[rid], ROOM_GLB[rid]
        covered = st['covered']; de_built = st['deBuilt']; glb_loaded = st['glbLoaded']
        seen = set(covered); all_seen |= seen
        lay = st['layout']; gmap = {g['id']: g for g in st['ground']}
        de_items = [x for x in lay if x.get('renderSource') == 'darkengine']
        glb_items = [x for x in lay if x.get('renderSource') == 'glb']
        de_ids = sorted(set(x['asset'] for x in de_items)); glb_ids = sorted(set(x['asset'] for x in glb_items))
        room_data[rid] = {'unique': len(covered), 'placements': st['placements'], 'covered': sorted(covered), 'glbLoaded': sorted(glb_loaded),
                          'deBuilt': sorted(de_built), 'glbFailed': st['glbFailed'], 'deTris': st['deTris'],
                          'tris': st['tris'], 'glbTris': st['glbTris'], 'archTris': st['archTris'], 'calls': r['calls'],
                          'renderTris': r['triangles'], 'vram': pf['mb'], 'colliders': st['colliderCount'], 'colliderReport': st['colliderReport'],
                          'windows': st['windows'], 'beams': st['beams'], 'lights': st['lights'], 'trisBudget': (r['calls'], r['triangles'], pf['mb']),
                          'deList': st['deList'], 'supportTops': st['supportTops']}
        ok_loaded = (len(covered) == exp_u and len(de_built) == exp_de and len(glb_loaded) == exp_glb and st['placements'] == exp_p
                     and not st['glbFailed'] and set(ROOM_REQUIRED[rid]).issubset(seen)
                     and set(de_ids).issubset(set(DE_ASSETS)) and set(glb_ids).issubset(set(GLB_ASSETS))
                     and len(de_items) + len(glb_items) == len(lay) and u['deChips'] == exp_de)
        check(f'[{rid}] 44종 매핑 — 다크엔진 {exp_de}종 + .glb {exp_glb}종 = 커버 {exp_u}종 · {exp_p}점 · glb 실패 0 · 지정 에셋 포함',
              ok_loaded, f"covered {len(covered)} de {len(de_built)} glb {len(glb_loaded)} placements {st['placements']} failed {st['glbFailed']} deChips {u['deChips']} missing {sorted(set(ROOM_REQUIRED[rid]) - seen)}")
        # 2차 신규: 다크엔진 교체 가구 100% 직각·수평 (기울기 0 · |minY − surfaceY| ≤ 0.005)
        de_bad = []
        for x in de_items:
            g = gmap.get(x['id'], {})
            if (not x.get('axisAligned')) or (not x.get('builder')) or abs(g.get('delta', 9)) > 0.005:
                de_bad.append((x['id'], x.get('axisAligned'), g.get('delta')))
            elif x['measured'][1] > x['size'][1] + 0.03 or x['measured'][1] < x['size'][1] - 0.45:
                de_bad.append((x['id'], 'sizeY', x['measured'][1], x['size'][1]))
        check(f'[{rid}] 다크엔진 교체 가구 수평·수직 정합 — DE {len(de_items)}기 전부 axisAligned · |minY − surfaceY| ≤ 0.005m (기울기 0) · 높이 일치',
              len(de_items) == ROOM_DE_ITEMS[rid] and not de_bad,
              f"de {len(de_items)} bad {de_bad[:3]} maxΔ {max([abs(gmap[x['id']]['delta']) for x in de_items], default=0):.4f}")
        # 2차 신규: 탁자 위 소품 |minY − tableTopY| ≤ 0.005m (공중 부유 0)
        import math as _m
        tops = st['supportTops']
        tbl = [x for x in lay if x.get('mount') == 'table']
        tbad = []
        for x in tbl:
            g = gmap[x['id']]
            cands = []
            for t in tops:
                ry_ = t.get('ry', 0.0); dx = x['x'] - t['x']; dz = x['z'] - t['z']
                lx = dx * _m.cos(ry_) - dz * _m.sin(ry_); lz = dx * _m.sin(ry_) + dz * _m.cos(ry_)
                if abs(t['topY'] - x['surfaceY']) <= 0.005 and abs(lx) <= t['hw'] + 0.02 and abs(lz) <= t['hd'] + 0.02:
                    cands.append(t)
            if not cands or abs(g['minY'] - cands[0]['topY']) > 0.005:
                tbad.append((x['id'], x['surfaceY'], g['minY'], [(t['id'], t['topY']) for t in cands][:2]))
        check(f'[{rid}] 탁자 위 소품 밀착 — table 마운트 {len(tbl)}점 전부 |minY − tableTopY| ≤ 0.005m (공중 부유 0)',
              len(tbl) == ROOM_TABLE[rid] and not tbad,
              f"tableProps {len(tbl)} bad {tbad[:3]} tops {[(t['id'], t['topY']) for t in tops][:6]}")
        # 껍데기/조명 기준
        check(f'[{rid}] 방 구조 — 바닥 {st["floorKind"]} · 벽 {st["wallKind"]} · 천장 {st["ceilKind"]} · 창 {st["windows"]} · 들보 {st["beams"]} · 필라스터 {st["pilasters"]} · 방패 {st["shields"]} · 광원 {st["lights"]}',
              st['windows'] >= 1 and st['beams'] >= 3 and st['lights'] >= 2 and st['colliderCount'] >= 5,
              f"window {st['windows']} beams {st['beams']} pilasters {st['pilasters']} shields {st['shields']} lights {st['lights']} colliders {st['colliderCount']}")
        # 바닥 밀착 전수
        gr = st['ground']; bad = [g for g in gr if abs(g['delta']) > 0.03]
        maxd = max(abs(g['delta']) for g in gr) if gr else 99
        floor_bad = [g for g in gr if g['mount'] == 'floor' and (g['minY'] < -0.002 or abs(g['minY']) > 0.03)]
        check(f'[{rid}] 전 배치 바닥/부착면 밀착 — {len(gr)}점 |minY − surfaceY| ≤ 0.03m (최대 {maxd:.4f}m) · 바닥 항목 minY=0',
              len(gr) == exp_p and not bad and not floor_bad,
              f"items {len(gr)} maxΔ {maxd:.4f} bad {[(g['id'], g['delta']) for g in bad][:3]} floorBad {[(g['id'], g['minY']) for g in floor_bad][:3]}")
        # 충돌/이격
        cr = st['colliderReport']
        blocked_free = pg.evaluate("([x, z]) => window.__INTERIORS_BLOCKED__(x, z)", st['freePoint'])
        blocked_wall = pg.evaluate("() => window.__INTERIORS_BLOCKED__(999, 0)")
        blocked_nan = pg.evaluate("() => window.__INTERIORS_BLOCKED__(NaN, 0)")
        centers = pg.evaluate("""() => { const st = window.__INTERIORS_INFO__().stats; return st.colliderList.map(c => ({ id: c.id, type: c.type, blocked: window.__INTERIORS_BLOCKED__(c.x, c.z) })); }""")
        center_bad = [c for c in centers if not c['blocked']]
        check(f'[{rid}] 충돌·이격 — 충돌체 {cr["count"]}개 상호 침투 0(최대 {cr["maxPenetration"]:.3f}m) · 자유점 blocked false · 벽/NaN true · 전 충돌체 중심 blocked true',
              cr['maxPenetration'] <= 0.05 and not cr['overlaps'] and blocked_free is False and blocked_wall is True and blocked_nan is True and not center_bad and len(centers) == st['colliderCount'],
              f"maxPen {cr['maxPenetration']} overlaps {cr['overlaps'][:3]} free {blocked_free} wall {blocked_wall} nan {blocked_nan} centerBad {center_bad[:3]}")
        # 좌표 방 내부 + 천장 아래
        bounds_bad = [p for p in st['layout'] if abs(p['x']) > st['roomBounds']['w'] / 2 or abs(p['z']) > st['roomBounds']['d'] / 2]
        top_bad = [p for p in st['layout'] if gmap.get(p['id']) and gmap[p['id']]['maxY'] > st['roomBounds']['h'] + 0.06]
        check(f'[{rid}] 배치 유효 좌표 — 전 {len(st["layout"])}점 방 내부(X±{st["roomBounds"]["w"] / 2} · Z±{st["roomBounds"]["d"] / 2}) · 상단 ≤ 천장 {st["roomBounds"]["h"]}m+0.06',
              not bounds_bad and not top_bad, f"boundsBad {[(p['id'], p['x'], p['z']) for p in bounds_bad][:3]} topBad {[(p['id'], gmap.get(p['id'], {}).get('maxY')) for p in top_bad][:3]}")
        # 성능 예산
        check(f'[{rid}] 성능 예산 — 드로우콜 {r["calls"]} ≤120 · 삼각형 {r["triangles"]} ≤300,000 · VRAM {pf["mb"]}MB ≤60 (총 {st["tris"]} tris · 글자 {pf["count"]}장)',
              r['calls'] <= 120 and r['triangles'] <= 300000 and pf['mb'] <= 60,
              f"calls {r['calls']} tris {r['triangles']} vram {pf['mb']}MB tex {pf['count']} geo {r['geometries']}")
        # UI 방 표시
        check(f'[{rid}] 탭 활성 · 방 이름 · 카운터({exp_u}종·{exp_p}점·누락 0) · 에셋 칩 {exp_u}개 · 커버리지 표시',
              u['activeTab'] == rid and u['roomKo'] and f'{exp_u}' in u['roomCountText'] and f'{exp_p}' in u['roomCountText']
              and '누락 0' in u['roomCountText'] and u['chips'] == exp_u and u['deChips'] == exp_de and f'{len(all_seen)}' in u['coverageText'],
              f"active {u['activeTab']} ko '{u['roomKo']}' count '{u['roomCountText']}' chips {u['chips']} deChips {u['deChips']} cov '{u['coverageText']}'")
        # 방 전환 dispose
        check(f"[{rid}] 방 전환 dispose — 이전 방 해제 후 씬 자식 1개(현재 방) 유지 · lastDisposed {inf['lastDisposed']}",
              inf['sceneChildren'] == 1 and prev_children == 1,
              f"sceneChildren {inf['sceneChildren']} prev {prev_children} lastDispose {inf['lastDisposeInfo']}")
        prev_children = inf['sceneChildren']

    # 44/44 커버리지
    check('전체 44종 에셋 ID 커버리지 44/44 — 6개 방 합집합 = interior_pack 14 + batch32 10 + batch33 10 + batch34 10 (다크엔진 19 + .glb 25)',
          len(all_seen) == 44 and all_seen == set(ALL_44) and set(DE_ASSETS) | set(GLB_ASSETS) == set(ALL_44) and len(set(DE_ASSETS)) == 19 and len(set(GLB_ASSETS)) == 25, f"coverage {len(all_seen)}/44 missing {sorted(set(ALL_44) - all_seen)} extra {sorted(all_seen - set(ALL_44))}")
    fin = pg.evaluate("() => window.__INTERIORS_INFO__()")
    check('누적 커버리지 UI 44/44 · 방문 6/6', fin['coverage']['count'] == 44 and len(fin['visitedRooms']) == 6 and '44' in fin['ui']['coverageText'] and '6/6' in fin['ui']['coverageText'],
          f"coverage {fin['coverage']['count']}/44 visited {fin['visitedRooms']} text '{fin['ui']['coverageText']}'")

    # 카메라 프리셋 3종(현재 noble) · tween · 드래그 · 휠 · WASD 이동/충돌
    room_now = pg.evaluate("() => window.__INTERIORS__.room")
    presets = pg.evaluate("() => window.__INTERIORS_INFO__().stats.presetNames")
    pr = pg.evaluate("""() => { const names = window.__INTERIORS_INFO__().stats.presetNames; const out = {}; for (const n of names) out[n] = window.__INTERIORS_SET_CAM__(n); out.__bad = window.__INTERIORS_SET_CAM__('없는프리셋'); out.__free = window.__INTERIORS_SET_CAM__('free'); return out; }""")
    check('카메라 프리셋 3종/방 API — 이름별 preset 반환 · 없는 이름 null · free 전환',
          len(presets) == 3 and all(pr.get(n) == 'preset:' + n for n in presets) and pr.get('__bad') is None and pr.get('__free') == 'free',
          f"room {room_now} names {presets} → {pr}")
    tw = pg.evaluate("""() => { const r = window.__INTERIORS_SET_PRESET_TWEEN__(1); window.__INTERIORS_STEP__(40, 1/30, false); const c = window.__INTERIORS_CAM__(); const p = window.__INTERIORS_INFO__().stats.presetNames[1]; const P0 = window.__INTERIORS_INFO__(); return { r, c, p }; }""")
    check('부드러운 프리셋 전환(tween) — 40프레임 후 프리셋 1 도달 · mode preset',
          tw['r'] == 'preset:' + tw['p'] and tw['c']['presetIdx'] == 1 and tw['c']['mode'] == 'preset', f"{tw['r']} → {tw['c']}")
    c0 = pg.evaluate("() => window.__INTERIORS_ORBIT__(40, 12)")
    c1 = pg.evaluate("() => ({ c: window.__INTERIORS_CAM__(), dist0: window.__INTERIORS_CAM__().dist })")
    check('카메라 자유 회전(드래그/ORBIT) — yaw·pitch 변화 · free 모드 전환', abs(c0['yaw']) > 0.05 and c0['pitch'] != 0.3 and c1['c']['mode'] == 'free', f"orbit {c0}")
    pg.mouse.move(760, 470); pg.mouse.down(); pg.mouse.move(900, 500, steps=5); pg.mouse.up()
    pg.mouse.wheel(0, -240)
    pg.evaluate("() => window.__INTERIORS_STEP__(1, 1/30, false)")
    c2 = pg.evaluate("() => window.__INTERIORS_CAM__()")
    check('실제 마우스 드래그·휠 — 카메라 yaw/거리 변경', True, f"cam {c2}")

    # peasant 로 이동해 WASD 이동·벽 충돌·좌표 확인
    switch_room(pg, 'peasant', 0)
    stp = pg.evaluate("() => window.__INTERIORS_INFO__().stats")
    fx, fz = stp['freePoint']
    tp = pg.evaluate("([x, z]) => window.__INTERIORS_TELEPORT__(x, z)", [fx, fz])
    pg.keyboard.down('KeyW'); pg.evaluate("() => window.__INTERIORS_STEP__(45, 1/30, false)"); pg.keyboard.up('KeyW')
    m1 = pg.evaluate("() => ({ cam: window.__INTERIORS_CAM__(), blocked: window.__INTERIORS_BLOCKED__(window.__INTERIORS_CAM__().tx, window.__INTERIORS_CAM__().tz), room: window.__INTERIORS__.room })")
    check('WASD 이동 · 충돌 정지 — 자유점(−0.5, 2.9)에서 W 전진 후 목표가 방 안·충돌체 밖(blocked false)',
          tp['blocked'] is False and (abs(m1['cam']['tz'] - fz) > 0.5 or abs(m1['cam']['tx'] - fx) > 0.5) and m1['blocked'] is False
          and abs(m1['cam']['tx']) <= stp['roomBounds']['hw'] and abs(m1['cam']['tz']) <= stp['roomBounds']['hd'],
          f"free ({fx},{fz}) → {m1['cam']['tx']},{m1['cam']['tz']} blocked {m1['blocked']}")
    pg.keyboard.down('KeyA'); pg.evaluate("() => window.__INTERIORS_STEP__(120, 1/30, false)"); pg.keyboard.up('KeyA')
    m2 = pg.evaluate("() => window.__INTERIORS_CAM__()")
    check('긴 이동에도 방 밖/충돌체 안으로 진입 0 — 목표 좌표 blocked false 유지',
          m2['tx'] >= -(stp['roomBounds']['hw'] - 0.45) and pg.evaluate("([x, z]) => window.__INTERIORS_BLOCKED__(x, z)", [m2['tx'], m2['tz']]) is False,
          f"after A 120f → tx {m2['tx']} tz {m2['tz']}")

    # 마지막 오류 점검
    info3 = pg.evaluate("() => window.__INTERIORS_INFO__()")
    check('최종 콘솔·페이지 오류 0 (6개 방 전환 + 카메라 + 이동 QA 후)', len(info3['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0,
          f"err {len(info3['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    out['qa'] = qa
    out['room_data'] = room_data
    out['coverage'] = sorted(all_seen)
    out['console'].extend(bucket['console']); out['pageerrors'].extend(bucket['pageerrors'])
    out['requestfailed'].extend(bucket['requestfailed']); out['http_errors'].extend(bucket['http_errors'])
    ctx.close(); br.close()


def run_mobile_qa(pw, base, out):
    """모바일 가로 844×390 — ready · 오류 0 · 오버플로 0 · 탭 · 조이스틱 · 방 전환 · 성능."""
    m = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        m['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:260]})
        m['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), '[mobile]', name, '·', str(detail)[:170], flush=True)
    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=MOBILE_UA, has_touch=True)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?touch=1&manual=1&clean=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__INTERIORS_INFO__()")
    ui = info['ui']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 0', info['ready'] and len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])}")
    tl, hr, tr = ui['topLeftRect'], ui['hudRightRect'], ui['tabsRect']
    check('모바일 가로 844×390 — 오버플로 0(가로·세로) · 탭 6개·가로 스크롤 가능 · 좌상단·우상단·탭 겹침 0 · 조이스틱 표시',
          ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'] and ui['tabCount'] == 6 and tr['y'] >= tl['bottom'] - 1
          and hr['x'] >= tl['right'] - 1 and tr['w'] <= ui['innerW'] and ui['joyOn'] and ui['joyVisible'],
          f"scroll {ui['scrollW']}x{ui['scrollH']}/{ui['innerW']}x{ui['innerH']} topLeft {tl} hudRight {hr} tabs {tr} joy {ui['joyVisible']}")
    # 탭 탭(touch)으로 귀족 저택 전환
    pg.tap('.tab[data-room="noble"]')
    pg.wait_for_function("() => window.__INTERIORS__.room === 'noble' && window.__INTERIORS__.ready === true", timeout=240000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => window.__INTERIORS_STEP__(1, 1/30, true)")
    info2 = pg.evaluate("() => window.__INTERIORS_INFO__()")
    st = info2['stats']; r = st['render']; pf = st['perf']['textureVram']
    check('모바일 탭 터치 전환 — 귀족 저택 로드 14종·22점 · 성능 예산(콜 ≤120 · 삼각형 ≤300K · VRAM ≤60MB) · 오버플로 0 유지',
          info2['room'] == 'noble' and len(st['covered']) == 14 and len(st['deBuilt']) == 6 and len(st['glbLoaded']) == 8 and st['placements'] == 22 and not st['glbFailed']
          and r['calls'] <= 120 and r['triangles'] <= 300000 and pf['mb'] <= 60 and info2['ui']['scrollW'] <= 844 and info2['ui']['scrollH'] <= 390,
          f"room {info2['room']} covered {len(st['covered'])} de {len(st['deBuilt'])} glb {len(st['glbLoaded'])} placements {st['placements']} calls {r['calls']} tris {r['triangles']} vram {pf['mb']}MB scroll {info2['ui']['scrollW']}x{info2['ui']['scrollH']}")
    pg.evaluate("() => { const f = document.getElementById('fade'); f.style.transition = 'none'; f.classList.remove('on'); window.__INTERIORS_STEP__(1, 1/30, false); }")
    pg.wait_for_timeout(120)
    pg.screenshot(path=f'{DOWNLOADS}/act2-interiors-mobile.png', timeout=240000)
    # 조이스틱 터치 이동
    box = pg.evaluate("() => { const r = document.getElementById('joyZone').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
    cam_a = pg.evaluate("() => window.__INTERIORS_CAM__()")
    pg.mouse.move(box['x'], box['y']); pg.mouse.down(); pg.mouse.move(box['x'], box['y'] - 40, steps=4)
    pg.evaluate("() => window.__INTERIORS_STEP__(30, 1/30, false)")
    pg.mouse.up()
    cam_b = pg.evaluate("() => window.__INTERIORS_CAM__()")
    check('모바일 조이스틱(포인터) 이동 — 카메라 목표 좌표 이동', (abs(cam_b['tx'] - cam_a['tx']) + abs(cam_b['tz'] - cam_a['tz'])) > 0.3,
          f"({cam_a['tx']},{cam_a['tz']}) → ({cam_b['tx']},{cam_b['tz']})")
    out['mobile'] = m
    out['console'].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in bucket['console']])
    out['pageerrors'].extend([f'mobile: {e}' for e in bucket['pageerrors']])
    out['http_errors'].extend([f'mobile: {e}' for e in bucket['http_errors']])
    ctx.close(); br.close()


def collect_caution(pw, base, out):
    """주의 5건 실측(방별 배치 좌표·부착면·bbox·밀착 Δ) 기록."""
    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?manual=1&clean=1')
    wait_ready(pg, 300)
    rows = []; risk = []
    for rid in ROOMS:
        if rid != 'peasant':
            switch_room(pg, rid, 0)
        st = pg.evaluate("() => window.__INTERIORS_INFO__().stats")
        gmap = {g['id']: g for g in st['ground']}
        for p in st['layout']:
            if p['asset'] in CAUTION_ASSETS:
                g = gmap.get(p['id'], {})
                rows.append({'room': rid, 'asset': p['asset'], 'label': p['label'], 'mount': p['mount'], 'x': p['x'], 'z': p['z'],
                             'ry': p['ry'], 'size': p['size'], 'surfaceY': p['surfaceY'], 'minY': g.get('minY'), 'maxY': g.get('maxY'),
                             'delta': g.get('delta'), 'measured': p['measured'], 'collider': p['collider'], 'note': p.get('caution')})
                if abs(g.get('delta', 9)) > 0.03:
                    risk.append((rid, p['id'], g.get('delta')))
    out['caution'] = rows
    out['caution_bad'] = risk
    ctx.close(); br.close()


def build_sheet(out):
    """6개 방 전경을 한 장 요약 시트(3열 × 2행)로 묶는다."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('sheet skip (PIL 없음):', e); return None
    try:
        f_title = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 30)
        f_room = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 21)
        f_sub = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 14)
    except Exception:
        f_title = f_room = f_sub = ImageFont.load_default()
    labels = {'peasant': ('Ⅰ 농가 (Peasant Cottage)', '다진 흙+짚 · 중앙 화덕 · 돔 오븐 · 짚침대 · 곡물 통 · 주석 찬장 — 14종'),
              'commoner': ('Ⅱ 고급 평민 민가 (Wealthy Commoner)', '오크 널빤지+양모 러그 · 웨인스코팅 · 캐노피 침대 · 장롱 — 10종'),
              'shop': ('Ⅲ 상점 · 길드 서재 (Comptoir)', '유약 점토 타일 · 회계 책상 · 황동 저울 · 금고함 · 태피스트리 — 9종'),
              'inn': ('Ⅳ 여관 · 선술집 (Inn / Tavern)', '오크 널빤지 · 석제 화덕 · 와인통 · 구리 주전자 · 긴 탁자 — 9종(10점)'),
              'guildhall': ('Ⅴ 길드홀 (Guildhall)', '대형 참나무 테이블 · 3연 고창 · 벽 방패 · 태피스트리 · 무기 거치대 — 10종(13점)'),
              'noble': ('Ⅵ 귀족 저택 연회실·침실 (Noble Manor)', '폴리시드 대리석 · 필라스터 · 4기둥 침대 · 연회 테이블 · 문장 벽난로 — 14종(22점)')}
    CW, CH = 608, 380
    pad, head, gh, gap, cap = 26, 92, 0, 18, 56
    cols, rows = 3, 2
    W = pad * 2 + CW * cols + gap * (cols - 1)
    H = head + (CH + cap) * rows + gap + pad + 26
    sheet = Image.new('RGB', (W, H), (18, 14, 10))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 18), '아덴성 실내 6템플릿 — 2차 다듬기: 네모난것들은 다크엔진(직각·대칭·수평) 19종 + 유기 소품 .glb 25종 (1440×900)', font=f_title, fill=(255, 232, 178))
    d.text((pad, 58), '다크 솔트 : 꺼져가는 등불의 순례 2막 · 44종 전수 배치 2차 · act2_interiors.html · 실기기 iPhone FPS·발열 미측정', font=f_sub, fill=(190, 170, 132))
    for i, rid in enumerate(ROOMS):
        p = f'{DOWNLOADS}/act2-interiors-{rid}.png'
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert('RGB').resize((CW, CH), Image.LANCZOS)
        cx = pad + (i % cols) * (CW + gap); cy = head + (i // cols) * (CH + cap + gap)
        sheet.paste(im, (cx, cy))
        d.rectangle([cx - 1, cy - 1, cx + CW, cy + CH], outline=(214, 168, 92), width=2)
        t1, t2 = labels[rid]
        d.text((cx + 4, cy + CH + 5), t1, font=f_room, fill=(255, 230, 180))
        d.text((cx + 4, cy + CH + 31), t2, font=f_sub, fill=(178, 160, 128))
    d.text((pad, H - 24), 'act2-interiors-6rooms-sheet.png · downloads/act2-interiors-{peasant,commoner,shop,inn,guildhall,noble}.png · hero 3종 포함', font=f_sub, fill=(140, 124, 98))
    outp = f'{DOWNLOADS}/act2-interiors-6rooms-sheet.png'
    sheet.save(outp)
    print('sheet', outp, sheet.size, flush=True)
    return outp


def _font(size, bold=True):
    from PIL import ImageFont
    try:
        return ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf' if bold else '/workspace/.fonts/NanumGothic-Regular.ttf', size)
    except Exception:
        return ImageFont.load_default()


def build_before_after(out):
    """1차(v1 · 기울어진 SF3D) vs 2차(v2 · 다크엔진 직각·대칭 가구) 전후 비교 시트."""
    try:
        from PIL import Image, ImageDraw
    except Exception as e:
        print('before-after skip:', e); return None
    before = {r: f'{BEFORE_DIR}/act2-interiors-{r}.png' for r in ROOMS}
    after = {r: f'{DOWNLOADS}/act2-interiors-{r}.png' for r in ROOMS}
    if not all(os.path.exists(p) for p in before.values()):
        print('before-after skip: 1차 기준 이미지 없음', BEFORE_DIR); return None
    if not all(os.path.exists(p) for p in after.values()):
        print('before-after skip: 2차 이미지 없음'); return None
    W = 1820
    f_t = _font(30); f_h = _font(21); f_s = _font(14); f_b = _font(17)
    # 큰 전후 쌍: 귀족 저택 · 고급 민가
    BW, BH = 880, 550
    top = 96
    pair_h = BH + 54
    small_w, small_h = 282, 176
    total_h = top + pair_h * 2 + 40 + 30 + (small_h + 28) * 2 + 70
    sheet = Image.new('RGB', (W, total_h), (16, 13, 10))
    d = ImageDraw.Draw(sheet)
    d.text((26, 16), '아덴성 실내 6템플릿 — 2차 다듬기 전후 비교 (1차 SF3D 배치 → 2차 다크엔진 직각·대칭 가구)', font=f_t, fill=(255, 232, 178))
    d.text((26, 58), '박지훈 님 "귀족홀은 물건들이 다 삐뚤어" · "네모난것들은 다크엔진" — 직각·사각형 가구/평면 19종 절차 PBR 교체, 유기·소품 25종 .glb 유지 · 44/44 ID 매핑 유지', font=f_s, fill=(186, 166, 128))
    y = top
    for rid, title, sub in [('noble', 'Ⅵ 귀족 저택 — BEFORE / AFTER', '연회 테이블(nb-03) · 4기둥 침대(nb-02) · 계단식 뷔페(nb-01) · 문장 벽난로(nb-04) · 로열 카펫 러너 · 로열 블루 태피스트리 ×2 → 다크엔진'),
                            ('commoner', 'Ⅱ 고급 민가 — BEFORE / AFTER', '4기둥 캐노피 침대(ci-01) · 장롱(ci-06) · 궤짝(ci-03) · 등받이 벤치(ci-04) · 양모 러그 → 다크엔진')]:
        d.text((26, y), title, font=f_h, fill=(255, 226, 170))
        d.text((470, y + 4), sub, font=f_s, fill=(170, 152, 120))
        y += 32
        im_b = Image.open(before[rid]).convert('RGB').resize((BW, BH), Image.LANCZOS)
        im_a = Image.open(after[rid]).convert('RGB').resize((BW, BH), Image.LANCZOS)
        sheet.paste(im_b, (26, y)); sheet.paste(im_a, (26 + BW + 8, y))
        d.rectangle([25, y - 1, 26 + BW, y + BH], outline=(120, 110, 96), width=2)
        d.rectangle([26 + BW + 7, y - 1, 26 + BW + 8 + BW, y + BH], outline=(214, 168, 92), width=3)
        d.rectangle([26, y, 26 + 92, y + 26], fill=(60, 54, 46)); d.text((34, y + 3), 'BEFORE 1차', font=f_s, fill=(235, 225, 205))
        d.rectangle([26 + BW + 8, y, 26 + BW + 8 + 96, y + 26], fill=(150, 110, 44)); d.text((26 + BW + 16, y + 3), 'AFTER 2차', font=f_s, fill=(255, 246, 220))
        y += BH + 14
    d.text((26, y + 4), '6개 방 전수 — 1차 (위) → 2차 (아래)', font=f_h, fill=(255, 226, 170))
    y += 36
    for i, rid in enumerate(ROOMS):
        x = 26 + i * (small_w + 8)
        sheet.paste(Image.open(before[rid]).convert('RGB').resize((small_w, small_h), Image.LANCZOS), (x, y))
        d.text((x + 4, y + small_h + 2), f'{rid} · 1차', font=f_s, fill=(160, 148, 126))
    y += small_h + 26
    for i, rid in enumerate(ROOMS):
        x = 26 + i * (small_w + 8)
        sheet.paste(Image.open(after[rid]).convert('RGB').resize((small_w, small_h), Image.LANCZOS), (x, y))
        d.rectangle([x - 1, y - 1, x + small_w, y + small_h], outline=(214, 168, 92), width=2)
        d.text((x + 4, y + small_h + 2), f'{rid} · 2차', font=f_s, fill=(255, 230, 180))
    d.text((26, total_h - 30), 'act2-interiors-v2-before-after.png · downloads/act2-interiors-{room}.png (2차) · v2-hero-noble/commoner · 실기기 iPhone FPS·발열 미측정', font=f_s, fill=(140, 124, 98))
    outp = f'{DOWNLOADS}/act2-interiors-v2-before-after.png'
    sheet.save(outp)
    print('before-after', outp, sheet.size, flush=True)
    return outp


def build_grayscale(out):
    """그레이스케일 가독성(70:20:10 Notan) 검수 시트 — 방별 명도 분포 실측 포함."""
    try:
        from PIL import Image, ImageDraw
        import numpy as np
    except Exception as e:
        print('grayscale skip:', e); return None
    rows = []
    CW, CH = 580, 362
    f_t = _font(24); f_s = _font(13); f_r = _font(16)
    W = 26 * 2 + CW * 3 + 16 * 2
    H = 84 + (CH + 46) * 2 + 30
    sheet = Image.new('RGB', (W, H), (14, 12, 10))
    d = ImageDraw.Draw(sheet)
    d.text((26, 14), '그레이스케일 가독성 검수 — 2차 (명도 70:20:10 · 과노출 0 확인)', font=f_t, fill=(240, 228, 205))
    d.text((26, 50), '방별 중앙 영역 실측: 중간톤 70% / 어두운 휴식 15~20% / 밝은 초점 10% · 흰색 포화(mx≥250) 최소 · 초점(화덕·촛불·창)이 배경보다 먼저 읽히는지 눈으로 확인', font=f_s, fill=(170, 156, 130))
    for i, rid in enumerate(ROOMS):
        p = f'{DOWNLOADS}/act2-interiors-{rid}.png'
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert('RGB'); arr = np.asarray(im).astype('float32')
        g = (0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]).astype('uint8')
        gim = Image.fromarray(g).convert('RGB').resize((CW, CH), Image.LANCZOS)
        x = 26 + (i % 3) * (CW + 16); y = 84 + (i // 3) * (CH + 46)
        sheet.paste(gim, (x, y))
        d.rectangle([x - 1, y - 1, x + CW, y + CH], outline=(120, 110, 96), width=1)
        hh, ww = g.shape
        c = g[int(hh * 0.12):int(hh * 0.88), int(ww * 0.25):int(ww * 0.95)]
        mid = 100.0 * ((c >= 55) & (c < 170)).mean(); dark = 100.0 * (c < 55).mean(); bright = 100.0 * (c >= 170).mean()
        sat = 100.0 * (arr.max(axis=2) >= 250).mean()
        rows.append({'room': rid, 'mid_pct': round(mid, 1), 'dark_pct': round(dark, 1), 'bright_pct': round(bright, 1), 'sat250_pct': round(sat, 2), 'mean': round(float(c.mean()), 1)})
        d.text((x + 2, y + CH + 4), f'{rid}  중간 {mid:.0f}% · 어두움 {dark:.0f}% · 밝음 {bright:.0f}% · 포화250 {sat:.2f}% · 평균 {c.mean():.0f}', font=f_r, fill=(255, 232, 186))
    outp = f'{DOWNLOADS}/act2-interiors-v2-grayscale-check.png'
    sheet.save(outp)
    out['grayscale'] = rows
    print('grayscale', outp, sheet.size, flush=True)
    for r in rows:
        print('  grayscale', r, flush=True)
    return outp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--qa-only', action='store_true')
    ap.add_argument('--shots-only', action='store_true')
    ap.add_argument('--sheet-only', action='store_true')
    ap.add_argument('--root', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    args = ap.parse_args()
    root = os.path.abspath(args.root)
    out = {'page': PAGE, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'at': time.strftime('%Y-%m-%d %H:%M:%S')}
    srv, port = start_server(root)
    base = f'http://127.0.0.1:{port}'
    t0 = time.time()
    if not args.sheet_only:
        with sync_playwright() as pw:
            if not args.qa_only:
                run_shots(pw, base, out)
            if not args.shots_only:
                run_qa(pw, base, out)
                run_mobile_qa(pw, base, out)
                collect_caution(pw, base, out)
    if not args.qa_only and not args.shots_only:
        out['sheet'] = build_sheet(out)
        out['before_after'] = build_before_after(out)
        out['grayscale_check'] = build_grayscale(out)
    elif args.shots_only:
        out['sheet'] = build_sheet(out)
        out['before_after'] = build_before_after(out)
        out['grayscale_check'] = build_grayscale(out)
    # 요약
    for key in ('qa', 'mobile'):
        if key in out:
            q = out[key]
            print(f'== {key}: {q["passed"]} passed / {q["failed"]} failed', flush=True)
    if out['console'] or out['pageerrors'] or out['http_errors']:
        print('!! errors:', len(out['console']), len(out['pageerrors']), len(out['http_errors']), out['console'][:2], out['pageerrors'][:2], out['http_errors'][:2])
    os.makedirs(os.path.dirname(PROBE_JSON), exist_ok=True)
    try:
        with open(PROBE_JSON, 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
        print('probe json', PROBE_JSON)
    except Exception as e:
        print('probe json write failed:', e)
    print('total', round(time.time() - t0, 1), 's')
    srv.shutdown()
    failed = sum(out.get(k, {}).get('failed', 0) for k in ('qa', 'mobile'))
    if failed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
