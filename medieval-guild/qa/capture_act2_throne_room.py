#!/usr/bin/env python3
"""act2_throne_room.html — 《다크 솔트》 2막 아덴 왕성 알현실 3D 씬 캡처 + QA (2026-12-30).

  python3 qa/capture_act2_throne_room.py                 (medieval-guild 폴더에서)
  python3 qa/capture_act2_throne_room.py --shots overview,princess
  python3 qa/capture_act2_throne_room.py --qa-only

산출(기본 → /workspace/downloads) — v3.5 (3.5차: 새 왕좌·새 사파이어 티아라·풍성한 헤어 볼륨·맑은 투명 고딕 유리창):
  act2-throne-room-v3-5-overview.png     데스크톱 1440×900 — 기준 시안과 같은 3인칭 정면 구도(기본 시점 2/3)
  act2-throne-room-v3-5-princess.png     공주님 근접 + 한글 알현 대화창
  act2-throne-room-v3-5-mobile.png       모바일 가로 844×390 실화면 (HUD·조이스틱)
  act2-throne-room-v3-5-compare.png      좌: 기준 시안 / 우: 3.5차 실구현 비교 시트
  act2-throne-room-v3-5-before-after.png 위: v3(PR #980) / 아래: v3.5 (overview·princess·closeup 3쌍)
  act2-throne-room-v3-5-hall.png / -aisle.png / -closeup.png  프리셋 컷
  /workspace/work/act2_throne_room_probe.json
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
REF_IMG = os.path.join(DOWNLOADS, 'arden-throne-3-honest-webgl.png')
PAGE = 'act2_throne_room.html'

SHOTS = [
    ('overview', 1440, 900, False, 'act2-throne-room-v3-5-overview'),
    ('princess', 1440, 900, False, 'act2-throne-room-v3-5-princess'),
    ('mobile', 844, 390, True, 'act2-throne-room-v3-5-mobile'),
    ('hall', 1440, 900, False, 'act2-throne-room-v3-5-hall'),
    ('aisle', 1440, 900, False, 'act2-throne-room-v3-5-aisle'),
    ('closeup', 1440, 900, False, 'act2-throne-room-v3-5-closeup'),
]
# v3 (PR #980) 스냅샷 — 전/후 비교 시트 상단 (원본 downloads/v3 는 덮지 않는다)
V3_SNAP = '/workspace/work/v3_snapshot'
V3_SHOTS = {'overview': 'act2-throne-room-v3-overview.png', 'princess': 'act2-throne-room-v3-princess.png', 'closeup': 'act2-throne-room-v3-closeup.png'}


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
    pg.wait_for_function("() => window.__THRONE__ && window.__THRONE__.ready === true", timeout=timeout_s * 1000)


def run_shots(pw, base, wanted, out):
    for sid, w, h, mobile, fname in SHOTS:
        if wanted and sid not in wanted:
            continue
        bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1,
                             user_agent=MOBILE_UA if mobile else DESKTOP_UA, has_touch=mobile)
        pg = ctx.new_page(); attach(pg, bucket)
        t0 = time.time()
        camq = {'overview': '2', 'princess': '1', 'mobile': '2', 'hall': 'hall', 'aisle': 'aisle', 'closeup': 'princess'}[sid]
        goto(pg, f'{base}/{PAGE}?manual=1&clean=1&cam={camq}' + ('&touch=1' if mobile else ''))
        try:
            wait_ready(pg, 300)
        except Exception as e:
            bucket['ready_timeout'] = str(e)[:200]
        ready_s = round(time.time() - t0, 1)
        t1 = time.time()
        if sid == 'overview':
            # 시안처럼 붉은 망토 기사가 카펫을 따라 왕좌로 걸어 들어가는 순간
            pg.keyboard.down('KeyW'); pg.evaluate("() => { window.__THRONE_STEP__(8, 1/30, true); }"); pg.keyboard.up('KeyW')
        elif sid == 'princess':
            pg.evaluate("() => { window.__THRONE_TELEPORT__(-1.35, -17.4); window.__THRONE_STEP__(4, 1/30, true); }")
            pg.evaluate("() => window.__THRONE_INTERACT__()")
            pg.evaluate("() => { window.__THRONE_STEP__(1, 1/30, false); }")
            pg.wait_for_timeout(420)
        elif sid == 'mobile':
            pg.evaluate("() => { window.__THRONE_STEP__(2, 1/30, true); }")
        else:
            pg.evaluate("() => { window.__THRONE_STEP__(1, 1/30, true); }")
        shot_s = round(time.time() - t1, 1)
        pg.wait_for_timeout(160)
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        info = pg.evaluate("() => window.__THRONE_INFO__()")
        hts = pg.evaluate("() => window.__THRONE_HEIGHTS__ ? window.__THRONE_HEIGHTS__() : null")
        st = info['stats']
        out['shots'].append({'id': sid, 'path': path, 'ready_s': ready_s, 'shot_s': shot_s, 'size': [w, h],
                             'errors': info['errors'][:6],
                             'stats': {k: st.get(k) for k in ('tris', 'columns', 'arches', 'banners', 'windows', 'sconces', 'braziers', 'guards', 'glbs', 'glbTris', 'pois')},
                             'render': st.get('render'), 'perf': st.get('perf'), 'princess': info['princess'], 'dialogOpen': info['dialogOpen'], 'heights': hts})
        for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
            out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
        print('shot', sid, path, 'ready', ready_s, 's · shot', shot_s, 's · tris', st.get('tris'), 'calls', (st.get('render') or {}).get('calls'),
              'renderTris', (st.get('render') or {}).get('triangles'), 'vram', (st.get('perf') or {}).get('textureVram', {}).get('mb'), 'errors', len(info['errors']), flush=True)
        ctx.close(); br.close()


def run_qa(pw, base, out):
    """데스크톱 1440×900 — 건축·GLB 재사용·공주 조립·성능 예산·이동·충돌·계단·알현 대화·나가기 버튼·시점·BGM 검증."""
    qa = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        qa['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:300]})
        qa['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), name, '·', str(detail)[:190], flush=True)

    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?manual=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__THRONE_INFO__()")
    st = info['stats']; ui = info['ui']; pv = info['princess']; pf = st['perf']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 4xx/5xx 0',
          len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])} fail {len(bucket['requestfailed'])} {info['errors'][:2]}")
    check('건축 기준표 — 열주 10기(5쌍) · 아케이드 아치 10 · 창 11(뒷벽 3 + 측랑 8) · 배너 10 · 스콘스 10 · 계단 4단',
          st.get('columns') == 10 and st.get('arches') == 10 and st.get('windows') == 11 and st.get('banners') == 10 and st.get('sconces') == 10 and st.get('steps') == 4,
          f"cols {st.get('columns')} arches {st.get('arches')} win {st.get('windows')} banners {st.get('banners')} sconces {st.get('sconces')} steps {st.get('steps')}")
    check('보유 .glb 재사용 — 새 왕좌(v3.5) · 화로 2 · 근위 2 · 인장함 로드(실패 0) · glbTris 11만+',
          set(['throne', 'brazier', 'guard', 'crest']).issubset(set(st.get('glbLoaded') or [])) and not st.get('glbFailed') and st.get('glbs') == 6 and st.get('guards') == 2 and st.get('braziers') == 2 and st.get('glbTris', 0) >= 110000,
          f"glbs {st.get('glbs')} tris {st.get('glbTris')} guards {st.get('guards')} braziers {st.get('braziers')} failed {st.get('glbFailed')}")
    check('v3.5 공주님 조립 — princess-arden-v6 두상+몸체 · 다크엔진 헤어(긴웨이브 · 다크 에스프레소 흑갈색) · 풍성한 볼륨(hasHairVol) · 사파이어 티아라 · 로열블루 망토',
          pv.get('ok') and pv.get('hasHair') and pv.get('hasHairVol') and pv.get('hasCrown') and pv.get('hasMantle') and (pv.get('hairState') or {}).get('ribbonCount', 0) > 0 and (pv.get('hairState') or {}).get('style') == 'long' and (pv.get('hairState') or {}).get('color') == 'espresso',
          f"ok {pv.get('ok')} hair {pv.get('hasHair')} vol {pv.get('hasHairVol')} crown {pv.get('hasCrown')} mantle {pv.get('hasMantle')} tris {pv.get('tris')} hairState {(pv.get('hairState') or {}).get('style')}/{(pv.get('hairState') or {}).get('color')}/ribbons {(pv.get('hairState') or {}).get('ribbonCount')}")
    # ── v3: 바닥 밀착 전수 검사 (모듈 소품 + 공주 + 플레이어) — 바닥 단독 방패 제거 ──
    gr = pg.evaluate("() => window.__THRONE_GROUND__()")
    need = ['guard-L', 'guard-R', 'throne', 'brazier-L', 'brazier-R', 'crest', 'crest-table', 'princess', 'player']
    got = [x['id'] for x in gr]
    bad = [x for x in gr if abs(x['delta']) > 0.03]
    maxd = max(abs(x['delta']) for x in gr) if gr else 99
    check('전 소품·인형 바닥 밀착 — |bbox.min.y − surfaceY| ≤ 0.03m (근위 2 · 왕좌 · 화로 2 · 인장함 · 탁자 · 공주 · 플레이어) · 바닥 단독 방패 0',
          len(gr) >= 9 and all(k in got for k in need) and not bad and not any(str(x).startswith('shield') for x in got),
          f"items {len(gr)} maxΔ {maxd:.4f}m bad {[(x['id'], x['delta']) for x in bad][:4]} · " + ' '.join(f"{x['id']}:{x['delta']:+.3f}" for x in gr))
    out['ground'] = gr
    # ── v3: 공주/영웅/근위/왕좌 실측 키 비교 + 왕좌 정렬·매트 벨벳 ──
    hts = pg.evaluate("() => window.__THRONE_HEIGHTS__()")
    out['heights'] = hts
    tp = st.get('thronePlacement') or {}
    check('v3.5 새 왕좌 정렬·비율 — x=0 정중앙 · rotY=0 정면 수직(기울기 0) · 높이 2.25~2.32m(2.28m) · 바닥 밀착 0.000m · glb royalblue',
          tp.get('x') == 0 and tp.get('rotY') == 0 and tp.get('anchorRotY') == 0 and 2.25 <= tp.get('height', 0) <= 2.32 and abs(tp.get('centerX', 9)) < 0.005
          and abs((hts.get('throne') or {}).get('x', 9)) < 0.001 and abs((hts.get('throne') or {}).get('rotY', 9)) < 0.001 and abs((hts.get('throne') or {}).get('height', 0) - 2.28) < 0.03
          and 'royalblue' in (tp.get('glb') or ''),
          f"x {tp.get('x')} rotY {tp.get('rotY')} anchorRotY {tp.get('anchorRotY')} h {tp.get('height')}m w {tp.get('width')} d {tp.get('depth')} centerX {tp.get('centerX')} glb {tp.get('glb')} · api {hts.get('throne')}")
    check('v3.5 새 왕좌 로열 블루 벨벳 매트 — 벨벳 roughness 0.90~0.95(0.93) · metalness ≤0.05 · 금장 0.82/0.36 · 백석 0.58/0.02 · 커버리지 벨벳 4%+·백석 20%+',
          0.90 <= tp.get('velvetRoughness', 0) <= 0.95 and tp.get('velvetMetalness', 9) <= 0.05 and tp.get('velvetColor') == 'royal_blue' and tp.get('velvetCoverage', 0) >= 4
          and tp.get('goldMetalness', 0) >= 0.80 and tp.get('stoneMetalness', 9) <= 0.05 and 0.50 <= tp.get('stoneRoughness', 0) <= 0.65 and tp.get('stoneCoverage', 0) >= 20 and tp.get('matteTextures', 0) >= 1,
          f"velvet rough {tp.get('velvetRoughness')} metal {tp.get('velvetMetalness')} cov {tp.get('velvetCoverage')}% {tp.get('velvetColor')} · gold {tp.get('goldMetalness')}/{tp.get('goldRoughness')} cov {tp.get('goldCoverage')}% · stone {tp.get('stoneMetalness')}/{tp.get('stoneRoughness')} cov {tp.get('stoneCoverage')}% · tex {tp.get('matteTextures')}")
    pp = hts.get('princess') or {}; hp = hts.get('hero') or {}; gd = hts.get('guards') or []
    g_ok = len(gd) == 2 and all(1.80 <= g.get('height', 0) <= 1.85 for g in gd)
    check('v3.5 공주 키·스케일 보정 — 티아라 제외 1.70m(1.68~1.72) · 발끝 min.y 0.72 · x=0 정중앙 · 티아라 미리 착석(머리 꼭대기 아래에서 엶) · 퇴행 0',
          1.68 <= pp.get('heightExclCrown', 0) <= 1.72 and abs(pp.get('footY', 9) - 0.72) <= 0.03 and abs(pp.get('x', 9)) < 0.001 and bool(pp.get('crownSeated')) and pp.get('crownMinY', 9) <= pp.get('topExclCrown', -9) - 0.005,
          f"heightExclCrown {pp.get('heightExclCrown')}m (incl tiara {pp.get('height')}m) footY {pp.get('footY')} x {pp.get('x')} tiara {pp.get('crownMinY')}~{pp.get('crownMaxY')} vs hairTop {pp.get('hairTopY')}/{pp.get('hairMaxY')} seated {pp.get('crownSeated')}")
    check('v3.5 키 비교 — 공주 1.70m(티아라 제외) · 영웅 1.80m · 근위 1.82m · 왕좌 2.28m (공주/왕좌 0.75 비율 · 왕좌 등받이가 어깨·머리를 감쌈)',
          1.78 <= hp.get('height', 0) <= 1.83 and g_ok and 2.20 <= (hts.get('throne') or {}).get('height', 0) <= 2.35 and 0.70 <= pp.get('heightExclCrown', 0) / max(0.01, (hts.get('throne') or {}).get('height', 1)) <= 0.80,
          f"princess {pp.get('heightExclCrown')}m · hero {hp.get('height')}m · guards {[g.get('height') for g in gd]}m · throne {(hts.get('throne') or {}).get('height')}m · ratio {pp.get('heightExclCrown', 0) / max(0.01, (hts.get('throne') or {}).get('height', 1)):.3f}")
    # ── v3.5: 새 사파이어 티아라 착석 + 풍성한 헤어 볼륨 (실측 __THRONE_HAIR__) ──
    hr = pg.evaluate("() => window.__THRONE_HAIR__()")
    out['hair_v3_5'] = hr
    ti = hr.get('tiara') or {}; tm = (ti.get('mats') or [{}])[0]
    check('v3.5 새 사파이어 슬림 골드 티아라 — 시안 1안 SF3D GLB · 금장 metalness ≥0.70/roughness ≤0.35 · 폭 0.17~0.22m(0.19m) · 머리 위로 솟은 실루엣(꼭대기 ≥ 머리 꼭대기 +0.05m) · 파묻힘 0(밴드가 머리 꼭대기 아래 착석) · x≈0',
          bool(ti.get('exists')) and tm.get('metalness', 0) >= 0.70 and tm.get('roughness', 9) <= 0.35 and tm.get('hasMap') and 0.17 <= ti.get('width', 0) <= 0.22
          and 0.12 <= ti.get('height', 0) <= 0.22 and abs(ti.get('centerX', 9)) <= 0.02 and ti.get('minY', 9) <= pp.get('topExclCrown', -9) - 0.005 and ti.get('maxY', 0) >= pp.get('hairMaxY', 9) + 0.05,
          f"tiara {ti.get('group')} w {ti.get('width')}m h {ti.get('height')}m d {ti.get('depth')}m centerX {ti.get('centerX')} y {ti.get('minY')}~{ti.get('maxY')} vs hairMaxY {pp.get('hairMaxY')} scale {ti.get('scale')} tiltX {ti.get('tiltX')} mat {tm.get('type')} metal {tm.get('metalness')} rough {tm.get('roughness')} map {tm.get('hasMap')}")
    vo = hr.get('volume') or {}; hm = hr.get('material') or {}; sl = hr.get('silhouette') or {}; hc = hr.get('hairColor') or {}
    check('v3.5 공주 풍성한 헤어 볼륨 — 두피 볼륨 캡(+0.03~0.08m 실루엣) + 3D 볼륨 락 10+가닥(앞머리·긴 옆머리·뒷머리) · 다크 에스프레소(#2a1c15) · PBR map+bump · roughness 0.55~0.68(0.62) · 볼륨 폭 0.22m+/깊이 0.32m+',
          vo.get('exists') and vo.get('locks', 0) >= 10 and 0.03 <= vo.get('capThickMax', 0) <= 0.08 and 0.55 <= hm.get('roughness', 0) <= 0.68
          and hm.get('metalness', 9) <= 0.05 and hm.get('hasMap') and hm.get('hasBump') and hc.get('espresso') == '#2a1c15'
          and 0.22 <= sl.get('volWidth', 0) <= 0.30 and 0.32 <= sl.get('volDepth', 0) <= 0.45,
          f"vol {vo} · mat {hm.get('type')} rough {hm.get('roughness')} metal {hm.get('metalness')} map {hm.get('hasMap')}/{hm.get('hasBump')} · color {hc.get('espresso')} (state {(hc.get('state') or {}).get('color')}) · silhouette {sl}")
    # ── v3: 망토 천 질감 · 공주 망토 모음 · 공주/영웅/근위/왕좌 실측 ──
    hd = pg.evaluate("() => window.__THRONE_HERO__()")
    cm = hd.get('cloakMat') or {}; mm = hd.get('mantleMat') or {}; mbb = hd.get('mantleBB') or {}
    check('v3 망토 천 질감 — 영웅·공주 망토 MeshPhysicalMaterial + sheen 벨벳 + map/bumpMap/roughnessMap 직물 PBR · 판금 브러시드+금장',
          cm.get('type') == 'MeshPhysicalMaterial' and mm.get('type') == 'MeshPhysicalMaterial' and cm.get('sheen', 0) >= 0.5 and mm.get('sheen', 0) >= 0.5
          and cm.get('hasMap') and cm.get('hasBump') and cm.get('hasRoughnessMap') and mm.get('hasMap') and mm.get('hasBump') and mm.get('hasRoughnessMap')
          and cm.get('metalness', 9) <= 0.05 and mm.get('metalness', 9) <= 0.05 and hd.get('steelMeshes', 0) >= 12 and hd.get('goldTrim', 0) >= 4,
          f"cloak {cm.get('type')} sheen {cm.get('sheen')} sheenR {cm.get('sheenRoughness')} maps {cm.get('hasMap')}/{cm.get('hasBump')}/{cm.get('hasRoughnessMap')} · mantle {mm.get('type')} sheen {mm.get('sheen')} maps {mm.get('hasMap')}/{mm.get('hasBump')}/{mm.get('hasRoughnessMap')} steel {hd.get('steelMeshes')} goldTrim {hd.get('goldTrim')}")
    check('v3 공주 파란 망토 모음 — 어깨 뒤로 우아하게 흐르는 좁은 폭(≤1.35m · 이전 1.68m) · 세로 주름·물결 밑단',
          mbb.get('width', 9) <= 1.35 and mbb.get('width', 0) >= 0.95 and mbb.get('height', 0) >= 1.30 and hd.get('roll', 0) >= 1 and hd.get('sabaton', 0) == 2,
          f"mantle bbox w {mbb.get('width')}m h {mbb.get('height')}m d {mbb.get('depth')}m (v2 1.68m) · roll {hd.get('roll')} sabaton {hd.get('sabaton')}")
    # ── v3: 플레이어 망토·판금 장화 ──
    hd = pg.evaluate("() => window.__THRONE_HERO__()")
    check('v3 플레이어 — 곡면 드레이프 붉은 벨벳 망토(34×20 격자 · 주름 · 물결 밑단) + 어깨 롤 + 판금 사바톤 2',
          hd.get('hasCloak') and hd.get('cloakTris', 0) >= 1000 and hd.get('sabaton') == 2 and hd.get('roll', 0) >= 1,
          f"cloak {hd.get('hasCloak')} tris {hd.get('cloakTris')} verts {hd.get('cloakDrapeVerts')} roll {hd.get('roll')} sabaton {hd.get('sabaton')} bb {hd.get('cloakBB')}")
    out['hero_v3'] = hd
    # ── v3: ashlar 톤 (부드러운 회반죽·대리석 벽) + AO 데칼 ──
    am = st.get('ashlarMeanRGB') or [0, 0, 0]
    check('v3 백회암 벽 톤(맑은 쿨 화이트 · B≥R · 평균 명도 0.80+) + 간접 AO 그라데이션 데칼 60쿼드+',
          am[2] >= am[0] - 0.002 and sum(am) / 3 >= 0.80 and st.get('aoQuads', 0) >= 60,
          f"ashlarMeanRGB {am} luma {sum(am)/3:.3f} ashlarRough {st.get('ashlarRough')} aoQuads {st.get('aoQuads')} floorMeanRGB {st.get('floorMeanRGB')}")
    # ── v3: 벽면 입체 장식 ──
    check('v3 벽면 딱딱함 해소 — 장식 필레스터 2 · 아치 벽감 2 · 벽부 방패 2(3D 두께·바닥 단독 제거) · 다도 패널 40+ · 스콘스 벽면 광원 풀 10',
          st.get('pilasters', 0) >= 2 and st.get('niches', 0) >= 2 and st.get('wallShields', 0) >= 2 and st.get('dadoPanels', 0) >= 40 and st.get('sconceGlowPools', 0) == 10,
          f"pilasters {st.get('pilasters')} niches {st.get('niches')} wallShields {st.get('wallShields')} dadoPanels {st.get('dadoPanels')} sconceGlowPools {st.get('sconceGlowPools')}")
    # ── v3.5: 맑은 투명 고딕 유리창 (스테인드글라스 완전 제거) + 아치형 창살 햇살 패치 ──
    gm = st.get('glassMat') or {}; ga = st.get('glassAtlas') or {}; sp = st.get('sunPatchTex') or {}
    check('v3.5 맑은 투명 고딕 유리창 — 스테인드글라스 제거(색유리 0): 유리 MeshPhysicalMaterial daylight · emissive 0.68 · clearcoat 0.80 · roughness 0.10 · 하늘 톤(평균 채도 ≤0.25 · B≥R · 명도 0.60+) · 종 11창',
          gm.get('type') == 'MeshPhysicalMaterial' and gm.get('name') == 'throne_clear_glass_daylight' and gm.get('emissiveIntensity', 0) >= 0.60 and gm.get('clearcoat', 0) >= 0.6 and gm.get('roughness', 9) <= 0.15
          and ga.get('style') == 'clear-daylight-diamond' and ga.get('stained', 9) == 0 and ga.get('meanSat', 9) <= 0.25 and (ga.get('meanRGB') or [9, 0, 0])[2] >= (ga.get('meanRGB') or [9, 0, 0])[0] - 0.01 and sum(ga.get('meanRGB') or [0, 0, 0]) / 3 >= 0.60 and st.get('windows') == 11,
          f"glassMat {gm} · atlas {ga} · windows {st.get('windows')}")
    sc_chk = pg.evaluate("""() => { const out = { stainedMats: 0, stainedMeshes: 0, archMesh: null, archMat: null, archVerts: 0, archAdd: null, archMap: null };
      const S = window.__THRONE_SCENE__; S.traverse((o) => { if (o.isMesh) { const ml = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ml) { if (m && /stained/i.test(m.name || '')) out.stainedMats += 1; } if (/stained/i.test(o.name || '')) out.stainedMeshes += 1; } });
      const a = S.getObjectByName('ThroneSunArchPatches'); if (a) { out.archMesh = a.name; out.archMat = a.material.name; out.archVerts = a.geometry.attributes.position.count; out.archAdd = a.material.blending === window.__THRONE_THREE__.AdditiveBlending; out.archMap = a.material.map ? a.material.map.name : null; }
      return out; }""")
    out['stained_check'] = sc_chk
    check('v3.5 스테인드글라스 완전 제거 + 바닥 아치형 창살 햇살 패치 — 색유리 재질·반사 메시 0(rainbowPatches 0) · ThroneSunArchPatches(첨두 아치 + 멸리언·격자 그림자 · 골든-화이트 · 가산) 8장 · spring 0.56',
          sc_chk.get('stainedMats', 9) == 0 and sc_chk.get('stainedMeshes', 9) == 0 and st.get('rainbowPatches', 9) == 0 and st.get('sunArchPatches', 0) >= 6
          and sc_chk.get('archMesh') == 'ThroneSunArchPatches' and sc_chk.get('archMat') == 'throne_sunpatch_arch' and sc_chk.get('archAdd') and sc_chk.get('archMap') == 'throne_sunpatch_arch' and sc_chk.get('archVerts', 0) >= 40 and abs(sp.get('spring', 0) - 0.56) < 0.001,
          f"stained mats {sc_chk.get('stainedMats')} meshes {sc_chk.get('stainedMeshes')} · rainbow {st.get('rainbowPatches')} · sunArch {st.get('sunArchPatches')} · archMesh {sc_chk.get('archMesh')}/{sc_chk.get('archMat')} add {sc_chk.get('archAdd')} verts {sc_chk.get('archVerts')} · spring {sp.get('spring')}")
    # ── v3: 폴리시드 대리석 바닥 ──
    fr = st.get('floorRough') or {}; fm = st.get('floorMat') or {}
    check('v3 바닥 폴리시드 대리석 — roughnessMap 0.16~0.30(mean 0.22) · clearcoat 0.38 · PMREM 반사 · 흑금 다이아몬드 인레이 100+',
          0.16 <= fr.get('min', 9) <= 0.18 and 0.26 <= fr.get('max', 9) <= 0.31 and 0.18 <= fr.get('mean', 9) <= 0.26 and fm.get('type') == 'MeshPhysicalMaterial' and fm.get('clearcoat', 0) >= 0.3 and fm.get('envMapIntensity', 0) >= 0.9 and st.get('floorInlay', 0) >= 100,
          f"floorRough {fr} · floorMat {fm} · floorInlay {st.get('floorInlay')} · floorMeanRGB {st.get('floorMeanRGB')}")
    r = st['render']; vram = (pf.get('textureVram') or {}).get('mb', 999)
    check('성능 예산(정적 프레임) — 드로우콜 ≤120 · 렌더 삼각형 ≤300,000 · 텍스처 VRAM ≤50MB',
          r['calls'] <= 120 and r['triangles'] <= 300000 and vram <= 50,
          f"calls {r['calls']} tris {r['triangles']} (stat {st.get('tris')}) vram {vram}MB tex {r['textures']} geo {r['geometries']} downscaled {pf.get('glbTexDownscaled')}/{pf.get('heroDownscaled')}")
    i_sh = pg.evaluate("() => { window.__THRONE_STEP__(1, 0.016, true); return window.__THRONE_INFO__(); }")
    r2 = i_sh['stats']['render']
    check('성능 예산(그림자 갱신 프레임 포함) — 드로우콜 ≤120 · 렌더 삼각형 ≤300,000',
          r2['calls'] <= 120 and r2['triangles'] <= 300000,
          f"calls {r2['calls']} tris {r2['triangles']} (+shadow)")
    check('GLB 텍스처 다운스케일 · VRAM 상한', pf.get('glbTexDownscaled', 0) >= 8 and pf.get('glbTexCap') == 512 and pf.get('glbTexCapMB', 99) <= 26,
          f"glb downscaled {pf.get('glbTexDownscaled')} cap {pf.get('glbTexCap')} capMB {pf.get('glbTexCapMB')} vramList {len((pf.get('textureVram') or {}).get('list', []))}")
    # 안전 구역 UI
    check('좌상단 HUD(순례자 · Lv.26) · 우상단 3버튼(BGM·시점·나가기) · 전투 버튼 0 · 오버플로 0',
          ui['hudRight'] == 3 and ui['exitVisible'] and ui['exitText'] == '아덴성으로 나가기' and ui['combatButtons'] == 0 and ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'],
          f"hudRight {ui['hudRight']} exit '{ui['exitText']}' combat {ui['combatButtons']} scroll {ui['scrollW']}x{ui['scrollH']} / {ui['innerW']}x{ui['innerH']} bgm '{ui['bgmLabel']}' cam '{ui['camLabel']}'")
    check('나가기 버튼 → act2_arden.html 링크', (ui['exitHref'] or '').endswith('act2_arden.html'), f"href {ui['exitHref']}")
    check('hero 리그 · 클립 로드 (붉은 망토 기사)', info['player']['heroOk'] and info['player']['heroClip'] == 'Idle_Loop' and info['player']['head'],
          f"clip {info['player']['heroClip']} head {info['player']['head']}")

    # ── WASD 이동 : 스폰(0, 4.6) 에서 W(북쪽 · 왕좌 방향) 전진 ──
    p0 = pg.evaluate("() => window.__THRONE_SIM__(1, 0.033)")
    pg.keyboard.down('KeyW'); p1 = pg.evaluate("() => window.__THRONE_SIM__(60, 1/30)"); pg.keyboard.up('KeyW')
    check('WASD 이동 — 카펫을 따라 왕좌(북쪽)로 전진', p0['z'] > 2.4 and p1['z'] < -4.0, f"z {p0['z']} → {p1['z']} (clip {pg.evaluate('() => window.__THRONE_INFO__().player.heroClip')})")
    pg.keyboard.down('ShiftLeft'); pg.keyboard.down('KeyW'); p2 = pg.evaluate("() => window.__THRONE_SIM__(30, 1/30)"); pg.keyboard.up('KeyW'); pg.keyboard.up('ShiftLeft')
    check('Shift 질주 — 이동 속도 6.1m/s', p2['speed'] >= 5.9 and p2['z'] < p1['z'] - 4.5, f"z {p1['z']} → {p2['z']} speed {p2['speed']}")

    # ── 열주 충돌 (6.4, 4.5) r 1.08 ──
    pg.evaluate("() => window.__THRONE_TELEPORT__(6.4, 7.2)")
    pg.keyboard.down('KeyW'); pc = pg.evaluate("() => window.__THRONE_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    check('열주 충돌 — 기둥 정면으로 막힘', 5.42 <= pc['z'] <= 5.95 and abs(pc['x'] - 6.4) < 0.05, f"z 7.2 → {pc['z']} x {pc['x']} (기둥 중심 z 4.5 + r 1.08)")
    # ── 외벽 충돌 ──
    pg.evaluate("() => window.__THRONE_TELEPORT__(10.0, 8.0)")
    pg.keyboard.down('KeyD'); pw = pg.evaluate("() => window.__THRONE_SIM__(45, 1/30)"); pg.keyboard.up('KeyD')
    check('측랑 외벽 충돌 — 벽 안쪽(11.28)에서 멈춤', 11.15 <= pw['x'] <= 11.32, f"x 10.0 → {pw['x']}")
    # ── 단상 계단 상승 ──
    pg.evaluate("() => window.__THRONE_TELEPORT__(0.0, -11.6)")
    pg.keyboard.down('KeyW'); ps = pg.evaluate("() => window.__THRONE_SIM__(70, 1/30)"); pg.keyboard.up('KeyW')
    check('단상 4단 계단 상승 — 지면 0.72m · 단상 위', ps['y'] > 0.70 and ps['z'] < -16.3, f"z -11.6 → {ps['z']} y {ps['y']}")
    # ── 왕좌/공주 앞 차단 ──
    pg.evaluate("() => window.__THRONE_TELEPORT__(0.0, -18.6)")
    pg.keyboard.down('KeyW'); pt = pg.evaluate("() => window.__THRONE_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    check('공주님 앞 정지 — 몸통 관통 0', pt['z'] > -20.08 and pt['z'] < -19.6 and abs(pt['y'] - 0.72) < 0.02, f"z -18.6 → {pt['z']} y {pt['y']}")

    # ── 공주 알현 POI + 대화 3줄 순환 ──
    pg.evaluate("() => window.__THRONE_TELEPORT__(-1.0, -17.3)")
    pg.evaluate("() => window.__THRONE_SIM__(4, 1/30)")
    poi = pg.evaluate("() => window.__THRONE_INFO__().activePoi")
    check('공주님 POI 감지 (알현 프롬프트)', poi == 'princess', f"activePoi {poi} prompt {pg.evaluate('() => document.getElementById(\"poiPrompt\").classList.contains(\"show\")')}")
    pg.keyboard.press('KeyE')
    d1 = pg.evaluate("() => ({ open: window.__THRONE_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent, more: document.getElementById('dlgMore').textContent })")
    pg.keyboard.press('KeyE')
    d2 = pg.evaluate("() => ({ text: document.getElementById('dlgText').textContent, n: window.__THRONE_INFO__().talkCount })")
    pg.keyboard.press('KeyE')
    d3 = pg.evaluate("() => ({ text: document.getElementById('dlgText').textContent, n: window.__THRONE_INFO__().talkCount })")
    check('알현 대화 — 한글 3줄 순환 (환영 인사 → 사라진 왕 → 조사 권유)', d1['open'] and d1['name'] == '아덴의 공주' and '환영' in d1['text'] and ('사라지' in d2['text']) and ('조사' in d3['text']) and d1['text'] != d2['text'] and d2['text'] != d3['text'],
          f"{d1['name']} / {d1['text'][:34].replace(chr(10),' ')} … n {d3['n']}")
    # ── 인장함 · 화로 POI ──
    pg.evaluate("() => { window.__THRONE_TELEPORT__(3.55, -19.9); window.__THRONE_SIM__(3, 1/30); }")
    poi_c = pg.evaluate("() => window.__THRONE_INFO__().activePoi")
    pg.keyboard.press('KeyE')
    dc = pg.evaluate("() => ({ open: window.__THRONE_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })")
    pg.evaluate("() => { window.__THRONE_TELEPORT__(3.6, -12.6); window.__THRONE_SIM__(3, 1/30); }")
    poi_b = pg.evaluate("() => window.__THRONE_INFO__().activePoi")
    check('부가 POI — 왕실 문장 인장함 · 알현실 화로', poi_c == 'crest' and dc['open'] and '봉랍' in dc['text'] and poi_b == 'brazier',
          f"crest {poi_c} '{dc['name']}' / brazier {poi_b}")

    # ── 카메라 360° 드래그 · 3뷰 순환 · 프리셋 ──
    pg.evaluate("() => window.__THRONE_TELEPORT__(0, 4.6)")
    v0 = pg.evaluate("() => window.__THRONE_VIEW__()")
    pg.mouse.move(760, 470); pg.mouse.down(); pg.mouse.move(930, 492, steps=6); pg.mouse.up()
    pg.evaluate("() => window.__THRONE_STEP__(1, 0.016, false)")
    v1 = pg.evaluate("() => window.__THRONE_VIEW__()")
    check('카메라 드래그 360° 회전', abs(v1['yaw'] - v0['yaw']) > 0.3 and abs(v1['pitch'] - v0['pitch']) > 0.01, f"yaw {v0['yaw']} → {v1['yaw']} pitch {v0['pitch']} → {v1['pitch']}")
    pg_eval = pg.evaluate
    pg_eval("() => window.__THRONE_ORBIT__(0.0, 0.0)")
    pg.click('#btnCam'); c1 = pg.evaluate("() => window.__THRONE_INFO__().camera.view")
    pg.click('#btnCam'); c2 = pg.evaluate("() => window.__THRONE_INFO__().camera.view")
    lab = pg.evaluate("() => document.getElementById('camState').textContent")
    check('시점 3뷰 순환 버튼', c1 != c2 and lab.endswith('/3') and c1 in (1, 2, 3) and c2 in (1, 2, 3), f"views → {c1} → {c2} label {lab}")
    pr = pg.evaluate("() => ({ a: window.__THRONE_SET_CAM__('overview'), g: window.__THRONE_SET_CAM__('game'), h: window.__THRONE_SET_CAM__('hall'), x: window.__THRONE_SET_CAM__('nope') })")
    check('프리셋 API overview / game / hall / 미존재 null', pr['a'] == 'preset:overview' and pr['g'] == 'game' and pr['h'] == 'preset:hall' and pr['x'] is None, str(pr))
    pg.evaluate("() => window.__THRONE_SET_CAM__('game')")

    # ── BGM (제스처 후 AudioContext running · inner 구역) ──
    pg.click('#btnBgm'); pg.click('#btnBgm')
    pg.keyboard.press('KeyW'); pg.keyboard.press('KeyS')
    pg.wait_for_timeout(4300)
    au = pg.evaluate("() => window.__THRONE_AUDIO__ ? window.__THRONE_AUDIO__.getState() : null")
    check('BGM 프로시저럴 Web Audio (내성 성채 · 합창·오르간) — running · 마디/음 발행', bool(au) and au.get('ctxState') == 'running' and au.get('bars', 0) > 0 and au.get('notes', 0) > 0 and au.get('zone') == 'inner',
          f"state {au.get('ctxState') if au else None} bars {au.get('bars') if au else 0} notes {au.get('notes') if au else 0} zone {au.get('zone') if au else None}")

    info3 = pg.evaluate("() => window.__THRONE_INFO__()")
    check('최종 콘솔·페이지 오류 0', len(info3['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0,
          f"err {len(info3['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    out['qa'] = qa
    out['qa_info'] = {'stats': info3['stats'], 'ui': info3['ui'], 'princess': info3['princess']}
    out['console'].extend(bucket['console']); out['pageerrors'].extend(bucket['pageerrors'])
    out['requestfailed'].extend(bucket['requestfailed']); out['http_errors'].extend(bucket['http_errors'])
    ctx.close(); br.close()


def run_mobile_qa(pw, base, out):
    """모바일 844×390 — ready · 오류 0 · 오버플로 0 · 조이스틱 · HUD · 알현 대화 가시성."""
    m = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        m['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:240]})
        m['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), '[mobile]', name, '·', str(detail)[:160], flush=True)
    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=MOBILE_UA, has_touch=True)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?touch=1&manual=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__THRONE_INFO__()")
    ui = info['ui']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 0', info['ready'] and len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])}")
    check('오버플로 0 · 가로 HUD 안전 구역 · 조이스틱 표시 · 전투 버튼 0', ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'] and ui['joyOn'] and ui['combatButtons'] == 0 and ui['hudRight'] == 3 and ui['exitVisible'],
          f"scroll {ui['scrollW']}x{ui['scrollH']} / {ui['innerW']}x{ui['innerH']} joy {ui['joyOn']} hud {ui['hudRight']} exit {ui['exitVisible']}")
    check('hero · 공주 조립 (모바일)', info['player']['heroOk'] and info['princess']['ok'] and info['princess']['hasHair'], f"hero {info['player']['heroOk']} princess {info['princess']['ok']}")
    gap = ui.get('hudGap') or {}
    check('모바일 상단 여백 — 좌상단 MP 바 우측 끝 ↔ ◀ 아덴성으로 나가기 버튼 좌측 간격 120px+ (겹침 0)', gap.get('gap', -1) >= 120 and gap.get('vitalsRight', 9999) < gap.get('exitLeft', 0),
          f"gap {gap.get('gap')}px (vitals right {gap.get('vitalsRight')}px · exit {gap.get('exitLeft')}~{gap.get('exitRight')}px · view {ui['innerW']}x{ui['innerH']})")
    mg = pg.evaluate("() => window.__THRONE_GROUND__().filter(x => x.id === 'guard-L' || x.id === 'guard-R').map(x => ({id:x.id, delta:x.delta}))")
    check('모바일 근위 기사 2명 단상 밀착 (파묻힘 0)', len(mg) == 2 and all(abs(x['delta']) <= 0.03 for x in mg), str(mg))
    # 모바일 알현 대화창 화면 안에 들어오는지
    pg.evaluate("() => { window.__THRONE_TELEPORT__(-1.3, -17.4); window.__THRONE_STEP__(4, 1/30, false); }")
    pg.evaluate("() => window.__THRONE_INTERACT__()")
    pg.wait_for_timeout(380)
    rect = pg.evaluate("() => { const d = document.getElementById('dialog'); const r = d.getBoundingClientRect(); return { open: d.classList.contains('show'), x: r.left, y: r.top, w: r.width, h: r.height, iw: innerWidth, ih: innerHeight }; }")
    check('모바일 알현 대화창 — 화면 안 · 잘림 0', rect['open'] and rect['x'] >= 0 and rect['y'] >= 0 and rect['x'] + rect['w'] <= rect['iw'] + 0.5 and rect['y'] + rect['h'] <= rect['ih'] + 0.5,
          f"rect {rect['x']:.0f},{rect['y']:.0f} {rect['w']:.0f}x{rect['h']:.0f} view {rect['iw']}x{rect['ih']}")
    hts = pg.evaluate("() => window.__THRONE_HEIGHTS__()")
    hd = pg.evaluate("() => window.__THRONE_HERO__()")
    pp = hts.get('princess') or {}; hp = hts.get('hero') or {}; gd = hts.get('guards') or []; tr = hts.get('throne') or {}
    check('모바일 v3.5 키·정렬 — 공주 티아라 제외 1.68~1.72m · 영웅 1.78~1.83m · 근위 2명 1.80~1.85m · 왕좌 2.25~2.32m · x=0',
          1.68 <= pp.get('heightExclCrown', 0) <= 1.72 and abs(pp.get('footY', 9) - 0.72) <= 0.03 and 1.78 <= hp.get('height', 0) <= 1.83 and len(gd) == 2 and all(1.80 <= g.get('height', 0) <= 1.85 for g in gd) and 2.25 <= tr.get('height', 0) <= 2.32 and abs(tr.get('x', 9)) < 0.001,
          f"princess {pp.get('heightExclCrown')}m · hero {hp.get('height')}m · guards {[g.get('height') for g in gd]}m · throne {tr.get('height')}m x {tr.get('x')}")
    cm = hd.get('cloakMat') or {}; mm = hd.get('mantleMat') or {}; mbb = hd.get('mantleBB') or {}
    check('모바일 v3.5 망토 — 영웅·공주 MeshPhysicalMaterial sheen + 직물 map/bump/rough 맵 · 공주 망토 폭 ≤1.35m',
          cm.get('type') == 'MeshPhysicalMaterial' and mm.get('type') == 'MeshPhysicalMaterial' and cm.get('sheen', 0) >= 0.5 and mm.get('sheen', 0) >= 0.5 and cm.get('hasBump') and mm.get('hasBump') and mbb.get('width', 9) <= 1.35,
          f"cloak {cm.get('type')} sheen {cm.get('sheen')} · mantle {mm.get('type')} sheen {mm.get('sheen')} w {mbb.get('width')}m")
    mh = pg.evaluate("() => window.__THRONE_HAIR__()")
    mvo = mh.get('volume') or {}; mti = mh.get('tiara') or {}
    check('모바일 v3.5 풍성한 헤어 볼륨 + 사파이어 티아라 — 볼륨 락 10+ · 두피 캡 두께 0.03~0.08 · roughness 0.55~0.68 · 티아라 존재·폭 0.17~0.22m',
          bool(mvo.get('exists')) and mvo.get('locks', 0) >= 10 and 0.03 <= mvo.get('capThickMax', 0) <= 0.08 and 0.55 <= (mh.get('material') or {}).get('roughness', 0) <= 0.68 and bool(mti.get('exists')) and 0.17 <= mti.get('width', 0) <= 0.22,
          f"vol {mvo} · rough {(mh.get('material') or {}).get('roughness')} · tiara {mti.get('width')}m h {mti.get('height')}m")
    mg2 = info['stats'].get('glassAtlas') or {}
    check('모바일 v3.5 맑은 투명 고딕 유리창 + 아치 햇살 패치 — 스테인드글라스 0 · meanSat ≤0.25 · sunArchPatches 6+ · rainbowPatches 0',
          mg2.get('style') == 'clear-daylight-diamond' and mg2.get('stained', 9) == 0 and mg2.get('meanSat', 9) <= 0.25 and info['stats'].get('sunArchPatches', 0) >= 6 and info['stats'].get('rainbowPatches', 9) == 0,
          f"atlas {mg2} · sunArch {info['stats'].get('sunArchPatches')} · rainbow {info['stats'].get('rainbowPatches')}")
    r = info['stats']['render']; pf = info['stats']['perf']; vram = (pf.get('textureVram') or {}).get('mb', 999)
    check('모바일 성능 예산 — 콜 ≤120 · 삼각형 ≤300,000 · VRAM ≤50MB', r['calls'] <= 120 and r['triangles'] <= 300000 and vram <= 50, f"calls {r['calls']} tris {r['triangles']} vram {vram}MB")
    out['mobile'] = m
    out['console'].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in bucket['console']])
    out['pageerrors'].extend([f'mobile: {e}' for e in bucket['pageerrors']])
    out['http_errors'].extend([f'mobile: {e}' for e in bucket['http_errors']])
    ctx.close(); br.close()


def build_compare(out):
    """좌: 기준 시안 (arden-throne-3-honest-webgl.png) / 우: 3.5차 실구현 (act2-throne-room-v3-5-overview.png) 비교 시트."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('compare skip (PIL 없음):', e)
        return None
    ref_p, impl_p = REF_IMG, f'{DOWNLOADS}/act2-throne-room-v3-5-overview.png'
    if not (os.path.exists(ref_p) and os.path.exists(impl_p)):
        print('compare skip (이미지 없음)'); return None
    ref = Image.open(ref_p).convert('RGB'); impl = Image.open(impl_p).convert('RGB')
    H = 720
    def fit(im):
        return im.resize((round(im.width * H / im.height), H), Image.LANCZOS)
    r2, i2 = fit(ref), fit(impl)
    pad, head, sub = 26, 86, 30
    W = pad * 3 + r2.width + i2.width
    Hc = head + H + sub + pad
    sheet = Image.new('RGB', (W, Hc), (18, 14, 10))
    d = ImageDraw.Draw(sheet)
    try:
        f_title = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 30)
        f_sub = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 17)
    except Exception:
        f_title = ImageFont.load_default(); f_sub = ImageFont.load_default()
    d.text((pad, 20), '기준 시안 — 3안 · 다크엔진 WebGL 실구현 기준', font=f_title, fill=(255, 232, 178))
    d.text((pad * 2 + r2.width, 20), '3.5차 패스(v3.5) — act2_throne_room.html (1440×900 · 기본 시점 2/3)', font=f_title, fill=(255, 232, 178))
    sheet.paste(r2, (pad, head)); sheet.paste(i2, (pad * 2 + r2.width, head))
    d.rectangle([pad - 1, head - 1, pad + r2.width, head + H], outline=(214, 168, 92), width=2)
    d.rectangle([pad * 2 + r2.width - 1, head - 1, pad * 2 + r2.width + i2.width, head + H], outline=(214, 168, 92), width=2)
    d.text((pad, head + H + 6), 'downloads/arden-throne-3-honest-webgl.png (1344×756)', font=f_sub, fill=(190, 170, 132))
    d.text((pad * 2 + r2.width, head + H + 6), 'downloads/act2-throne-room-v3-5-overview.png · 새 왕좌·새 티아라·풍성한 헤어 볼륨·맑은 투명 고딕 유리창·아치 햇살 패치', font=f_sub, fill=(190, 170, 132))
    outp = f'{DOWNLOADS}/act2-throne-room-v3-5-compare.png'
    sheet.save(outp)
    print('compare sheet', outp, sheet.size, flush=True)
    return outp


def build_before_after(out):
    """위: v3 (PR #980) / 아래: v3.5 — overview · princess · closeup 3쌍 비교 시트."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('before-after skip (PIL 없음):', e)
        return None
    cols = [('overview', 'overview 1440×900'), ('princess', 'princess 1440×900'), ('closeup', 'closeup 1440×900')]
    imgs = []
    for key, label in cols:
        p1 = f'{V3_SNAP}/{V3_SHOTS[key]}'
        if not os.path.exists(p1):
            p1 = f'{DOWNLOADS}/{V3_SHOTS[key]}'
        p2 = f'{DOWNLOADS}/act2-throne-room-v3-5-{key}.png'
        if not (os.path.exists(p1) and os.path.exists(p2)):
            print('before-after skip (이미지 없음)', p1, p2); return None
        imgs.append((Image.open(p1).convert('RGB'), Image.open(p2).convert('RGB'), label))
    CW = 560
    def fit(im):
        return im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)
    rows = [(0, 'v3 (PR #980) — 스테인드글라스 성인·모자이크 · 붉은 벨벳 옛 왕좌 · 납작한 금관 테 · 얇은 머리 · 무지개 바닥 패치'),
            (1, 'v3.5 — 맑은 투명 고딕 유리창(낮 하늘·구름·흑철 납창) · 새 왕좌 · 새 사파이어 티아라 · 풍성한 흑갈색 헤어 볼륨 · 아치 햇살 패치')]
    crops = [[fit(t[0]) for t in imgs], [fit(t[1]) for t in imgs]]
    pad, head, gap = 24, 78, 18
    rowH = [max(c.height for c in crops[r]) for r in range(2)]
    W = pad * 2 + CW * 3 + gap * 2
    H = head + sum(rowH) + gap * 2 + 64 + pad
    sheet = Image.new('RGB', (W, H), (18, 14, 10)); d = ImageDraw.Draw(sheet)
    try:
        f_t = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 24); f_s = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 15)
    except Exception:
        f_t = ImageFont.load_default(); f_s = ImageFont.load_default()
    y = 16
    for r in range(2):
        d.text((pad, y), rows[r][1], font=f_t, fill=(255, 232, 178)); y += head - 18
        for ci, c in enumerate(crops[r]):
            x = pad + ci * (CW + gap)
            sheet.paste(c, (x, y)); d.rectangle([x - 1, y - 1, x + c.width, y + c.height], outline=(214, 168, 92), width=2)
        y += rowH[r] + gap
    for ci, (_, label) in enumerate(cols):
        d.text((pad + ci * (CW + gap), H - 34), label, font=f_s, fill=(190, 170, 132))
    outp = f'{DOWNLOADS}/act2-throne-room-v3-5-before-after.png'
    sheet.save(outp); print('before-after sheet', outp, sheet.size, flush=True)
    return outp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default='/workspace/work/act2_throne_room_probe.json')
    ap.add_argument('--shots', default='')
    ap.add_argument('--qa-only', action='store_true')
    ap.add_argument('--no-qa', action='store_true')
    ap.add_argument('--no-shots', action='store_true')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'qa': None, 'mobile': None, 'compare': None, 'before_after': None}
    with sync_playwright() as pw:
        if not args.no_shots and not args.qa_only:
            run_shots(pw, base, wanted, out)
        if not args.no_qa:
            run_qa(pw, base, out)
        if not args.no_qa:
            run_mobile_qa(pw, base, out)
    if not args.no_shots and not args.qa_only:
        out['compare'] = build_compare(out)
        out['before_after'] = build_before_after(out)
    try:
        with open(args.probe, 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write failed', e)
    qa = out.get('qa'); m = out.get('mobile')
    if qa:
        print(f"QA {qa['passed']}/{qa['passed'] + qa['failed']} PASS · console {len(out['console'])} pageerrors {len(out['pageerrors'])} http {len(out['http_errors'])}")
    if m:
        print(f"MOBILE QA {m['passed']}/{m['passed'] + m['failed']} PASS")
    srv.shutdown()


if __name__ == '__main__':
    main()
