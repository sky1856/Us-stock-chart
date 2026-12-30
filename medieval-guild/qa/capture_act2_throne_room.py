#!/usr/bin/env python3
"""act2_throne_room.html — 《다크 솔트》 2막 아덴 왕성 알현실 3D 씬 캡처 + QA (2026-12-30).

  python3 qa/capture_act2_throne_room.py                 (medieval-guild 폴더에서)
  python3 qa/capture_act2_throne_room.py --shots overview,princess
  python3 qa/capture_act2_throne_room.py --qa-only

산출(기본 → /workspace/downloads) — v3.7 (3.7차: 깃발 전면 교체 — PR #990 동일 512×768 왕실 고급 문장 · 공유 arden_royal_heraldry.js · 실내 미세 흔들림 셰이더 · 12기 통일):
  act2-throne-room-banner-before-after.png   위: v3.6 구형 문양(256×512 단순 금 왕관+등불) / 아래: v3.7 왕실 고급 문장 (overview·aisle·hall)
  act2-throne-room-v3-6-overview.png     데스크톱 1440×900 — 기준 시안과 같은 3인칭 정면 구도(기본 시점 2/3)
  act2-throne-room-v3-6-princess.png     공주님 근접 + 한글 알현 대화창
  act2-throne-room-v3-6-mobile.png       모바일 가로 844×390 실화면 (HUD·조이스틱)
  act2-throne-room-v3-6-closeup.png      정면(0.000°) 왕좌 클로즈업 (프리셋 princess)
  act2-throne-room-v3-6-compare.png      좌: 기준 시안 / 우: 3.6차 실구현 비교 시트
  act2-throne-room-v3-6-compare-refs.png 좌: 창 시안(gold-arch) / 우: 3.6 overview · 좌하: 왕좌 시안 / 우하: 3.6 closeup
  act2-throne-room-v3-6-before-after.png 위: v3.5(PR #981) / 아래: v3.6 (overview·princess·closeup 3쌍)
  act2-throne-room-v3-6-hall.png / -aisle.png  프리셋 컷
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
    ('overview', 1440, 900, False, 'act2-throne-room-v3-6-overview'),
    ('princess', 1440, 900, False, 'act2-throne-room-v3-6-princess'),
    ('mobile', 844, 390, True, 'act2-throne-room-v3-6-mobile'),
    ('hall', 1440, 900, False, 'act2-throne-room-v3-6-hall'),
    ('aisle', 1440, 900, False, 'act2-throne-room-v3-6-aisle'),
    ('closeup', 1440, 900, False, 'act2-throne-room-v3-6-closeup'),
]
# v3.5 (PR #981) 스냅샷 — 전/후 비교 시트 상단 (원본 downloads/v3-5 는 덮지 않는다)
V35_SNAP = '/workspace/work/v35_snapshot'
V35_SHOTS = {'overview': 'act2-throne-room-v3-5-overview.png', 'princess': 'act2-throne-room-v3-5-princess.png', 'closeup': 'act2-throne-room-v3-5-closeup.png'}
REF_WINDOW = os.path.join(DOWNLOADS, 'throne-window-option-2-gold-arch.png')
REF_THRONE = os.path.join(DOWNLOADS, 'throne-option-1-royal-blue-gold.png')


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
    check('건축 기준표 — 열주 10기(5쌍) · 아케이드 아치 10 · 창 11(뒷벽 3 + 측랑 8) · 배너 12(뒷벽 2 + 열주 4 + 측랑 6) · 스콘스 10 · 계단 4단',
          st.get('columns') == 10 and st.get('arches') == 10 and st.get('windows') == 11 and st.get('banners') == 12 and st.get('sconces') == 10 and st.get('steps') == 4,
          f"cols {st.get('columns')} arches {st.get('arches')} win {st.get('windows')} banners {st.get('banners')} sconces {st.get('sconces')} steps {st.get('steps')}")
    check('보유 .glb 재사용 — v3.6: 왕좌 SF3D GLB 미로드(다크엔진 절차) · 화로 2 · 근위 2 · 인장함 로드(실패 0) · glbTris 9.5만~10만(97,300)',
          set(['brazier', 'guard', 'crest']).issubset(set(st.get('glbLoaded') or [])) and 'throne' not in (st.get('glbLoaded') or []) and (st.get('glbFailed') or {}) == {}
          and st.get('glbs') == 5 and st.get('guards') == 2 and st.get('braziers') == 2 and 95000 <= st.get('glbTris', 0) <= 100000,
          f"glbs {st.get('glbs')} glbTris {st.get('glbTris')} loaded {st.get('glbLoaded')} guards {st.get('guards')} braziers {st.get('braziers')} failed {st.get('glbFailed')}")
    check('v3.5 공주님 조립 — princess-arden-v6 두상+몸체 · 다크엔진 헤어(긴웨이브 · 다크 에스프레소 흑갈색) · 풍성한 볼륨(hasHairVol) · 사파이어 티아라 · 로열블루 망토',
          pv.get('ok') and pv.get('hasHair') and pv.get('hasHairVol') and pv.get('hasCrown') and pv.get('hasMantle') and (pv.get('hairState') or {}).get('ribbonCount', 0) > 0 and (pv.get('hairState') or {}).get('style') == 'long' and (pv.get('hairState') or {}).get('color') == 'espresso',
          f"ok {pv.get('ok')} hair {pv.get('hasHair')} vol {pv.get('hasHairVol')} crown {pv.get('hasCrown')} mantle {pv.get('hasMantle')} tris {pv.get('tris')} hairState {(pv.get('hairState') or {}).get('style')}/{(pv.get('hairState') or {}).get('color')}/ribbons {(pv.get('hairState') or {}).get('ribbonCount')}")
    # ── v3: 바닥 밀착 전수 검사 (모듈 소품 + 공주 + 플레이어) — 바닥 단독 방패 제거 ──
    gr = pg.evaluate("() => window.__THRONE_GROUND__()")
    need = ['guard-L', 'guard-R', 'throne', 'brazier-L', 'brazier-R', 'crest', 'crest-table', 'princess', 'player',
            'planter-L1', 'planter-L2', 'planter-L3', 'planter-R1', 'planter-R2', 'planter-R3', 'banner-stand-L', 'banner-stand-R',
            'stanchion-L1', 'stanchion-L5', 'stanchion-R1', 'stanchion-R5']
    got = [x['id'] for x in gr]
    bad = [x for x in gr if abs(x['delta']) > 0.03]
    maxd = max(abs(x['delta']) for x in gr) if gr else 99
    check('전 소품·인형·풍성함 소품 바닥 밀착 — |bbox.min.y − surfaceY| ≤ 0.03m (근위 2 · 왕좌 · 화로 2 · 인장함 · 탁자 · 공주 · 플레이어 + 화분 6 · 배너 스탠드 2 · 스탠천 10) · 바닥 단독 방패 0',
          len(gr) >= 27 and all(k in got for k in need) and not bad and not any(str(x).startswith('shield') for x in got),
          f"items {len(gr)} maxΔ {maxd:.4f}m bad {[(x['id'], x['delta']) for x in bad][:4]} · " + ' '.join(f"{x['id']}:{x['delta']:+.3f}" for x in gr[:14]))
    out['ground'] = gr
    # ── v3: 공주/영웅/근위/왕좌 실측 키 비교 + 왕좌 정렬·매트 벨벳 ──
    hts = pg.evaluate("() => window.__THRONE_HEIGHTS__()")
    out['heights'] = hts
    tp = st.get('thronePlacement') or {}
    check('v3.6 다크엔진 절차 왕좌 정렬·비율 — x=0 정중앙 · rotY=0.000° 정면 · 높이 2.28m(2.25~2.32) · 폭 ~1.40m(1.36~1.46) · 깊이 ~1.15m(1.06~1.24) · 바닥 밀착 0.000m · engine darkengine-procedural',
          tp.get('x') == 0 and tp.get('rotY') == 0 and tp.get('anchorRotY') == 0 and tp.get('anchorRotX') == 0 and tp.get('anchorRotZ') == 0
          and 2.25 <= tp.get('height', 0) <= 2.32 and 1.36 <= tp.get('width', 0) <= 1.46 and 1.06 <= tp.get('depth', 0) <= 1.24 and abs(tp.get('centerX', 9)) < 0.005
          and abs((hts.get('throne') or {}).get('x', 9)) < 0.001 and abs((hts.get('throne') or {}).get('rotY', 9)) < 0.001 and abs((hts.get('throne') or {}).get('height', 0) - 2.28) < 0.03
          and tp.get('engine') == 'darkengine-procedural' and abs(tp.get('bottomY', 9) - 0.72) <= 0.01,
          f"x {tp.get('x')} rotY {tp.get('rotY')} anchorRotY {tp.get('anchorRotY')} h {tp.get('height')}m w {tp.get('width')} d {tp.get('depth')} centerX {tp.get('centerX')} bottomY {tp.get('bottomY')} engine {tp.get('engine')} · api {hts.get('throne')}")
    check('v3.6 다크엔진 왕좌 3재질 — 로열 블루 벨벳 MeshPhysical roughness 0.93 · sheen 0.72 · metalness 0.02 · 다이아 터프팅 맵 · 금장 metalness 0.85/roughness 0.30 · 백석 ivory 0.56/0.02',
          0.90 <= tp.get('velvetRoughness', 0) <= 0.95 and tp.get('velvetMetalness', 9) <= 0.05 and 0.70 <= tp.get('velvetSheen', 0) <= 0.80 and tp.get('velvetHasMap') and tp.get('velvetTexName') == 'throne_velvet_tufted_map'
          and tp.get('velvetColor') == 'royal_blue' and tp.get('goldMetalness', 0) >= 0.80 and 0.25 <= tp.get('goldRoughness', 0) <= 0.35 and tp.get('stoneMetalness', 9) <= 0.05 and 0.50 <= tp.get('stoneRoughness', 0) <= 0.65,
          f"velvet {tp.get('velvetRoughness')}/{tp.get('velvetMetalness')} sheen {tp.get('velvetSheen')} map {tp.get('velvetHasMap')} {tp.get('velvetTexName')} {tp.get('velvetColor')} · gold {tp.get('goldMetalness')}/{tp.get('goldRoughness')} · stone {tp.get('stoneMetalness')}/{tp.get('stoneRoughness')}")
    thr = pg.evaluate("() => window.__THRONE_THRONE__()")
    out['throne_v3_6'] = thr
    sym = (tp.get('symmetry') or {})
    tm = thr.get('mats') or {}
    check('v3.6 다크엔진 왕좌 좌우 100% 대칭·삼각형 절감 — 미러 정점 매칭 1.000 · bboxSymX 0 · centroidX≈0 · 2,500~5,500 tris(SF3D 18,888 대비 −80%+) · SF3D 왕좌 GLB 미로드',
          thr.get('ok') and sym.get('mirrorRatio', 0) >= 0.995 and sym.get('bboxSymX', 9) <= 0.003 and abs(sym.get('centroidX', 9)) <= 0.002
          and 2500 <= tp.get('tris', 0) <= 5500 and tp.get('tris', 99999) < 18888 and thr.get('sf3dThroneLoaded') is False
          and (tm.get('throne_darkengine_royal_velvet') or {}).get('type') == 'MeshPhysicalMaterial' and (tm.get('throne_darkengine_royal_velvet') or {}).get('bumpIsMap') is True,
          f"sym {sym} · tris {tp.get('tris')} {tp.get('perKey')} · meshes {[(m.get('name'), m.get('tris')) for m in thr.get('meshes', [])]} · sf3dLoaded {thr.get('sf3dThroneLoaded')}")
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
    # ── v3.6: 맑은 통유리(다이아 납창 0) + 야외 파노라마 백드롭 + 골드 고딕 트레이서리 ──
    gm = st.get('glassMat') or {}; sp = st.get('sunPatchTex') or {}; bm = st.get('backdropMat') or {}; od = st.get('outdoor') or {}; tc = st.get('tracery') or {}; gs = st.get('glassSheenMat') or {}
    v36 = pg.evaluate("() => window.__THRONE_V36__()")
    out['v36_check'] = v36
    check('v3.6 맑은 통유리(감옥 납창 0) — 유리 MeshPhysical transparent opacity 0.16 · clearcoat 1.0 · roughness 0.05 · 맵 없음(무늬 0) · 광택 시트(대각선 반짝임) · glassStyle clear-transparent-open-view · 종 11창',
          gm.get('type') == 'MeshPhysicalMaterial' and gm.get('name') == 'throne_clear_open_glass' and gm.get('transparent') is True and gm.get('opacity', 9) <= 0.30 and gm.get('opacity', 0) >= 0.05
          and gm.get('clearcoat', 0) >= 0.8 and gm.get('roughness', 9) <= 0.10 and gm.get('hasMap') is False and gm.get('emissiveMap') is False
          and st.get('glassStyle') == 'clear-transparent-open-view' and st.get('windows') == 11 and v36.get('glassMeshes', 0) == 1 and v36.get('diamondMats', 9) == 0
          and gs.get('name') == 'throne_glass_sheen' and gs.get('hasMap') is True and gs.get('mapName') == 'throne_glass_sheen' and 0.05 <= gs.get('opacity', 0) <= 0.6,
          f"glassMat {gm} · sheen {gs} · style {st.get('glassStyle')} · windows {st.get('windows')} · glassTris {v36.get('glassTris')} · diamondMats {v36.get('diamondMats')}")
    bd = v36.get('backdrop') or {}; bmap = bd.get('map') or {}; bstats = bmap.get('stats') or {}
    check('v3.6 창밖 야외 풍경 투명 투과 — 통유리 2.3cm 뒤 아치 백드롭 11창(뒷벽 3+측랑 8) · 1024×512 파노라마 · 코발트 하늘·구름 11·능선 3·아덴성 성곽(탑 6)·초록 숲(32%+) · MeshBasic sky',
          bm.get('name') == 'throne_outdoor_clear_sky' and bm.get('mapName') == 'throne_outdoor_atlas' and bd.get('name') == 'ThroneHall:backdrop'
          and bmap.get('name') == 'throne_outdoor_atlas' and bmap.get('w') == 1024 and bmap.get('h') == 512 and st.get('outdoorQuads') == 11 and bd.get('cast') is False
          and od.get('castle') is True and od.get('forest') is True and od.get('clouds', 0) >= 8 and od.get('ridges', 0) == 3
          and od.get('greenPct', 0) >= 22 and od.get('bluePct', 0) >= 35 and od.get('whitePct', 0) >= 8 and (bstats.get('castle') is True),
          f"backdropMat {bm} · mesh {bd.get('name')} tris {bd.get('tris')} map {bmap.get('name')} {bmap.get('w')}x{bmap.get('h')} · quads {st.get('outdoorQuads')} · outdoor {od}")
    check('v3.6 고딕 트레이서리 — 하부/중부는 얇은 샴페인 골드 멀리언 12줄·트랜섬만(흑철 창살 0) · 상부 첨두 아치 2 서브 아치 6 + 로제트 링 55 + 쿼트레포일 · champagne metal 0.62/rough 0.34',
          tc.get('windowIronBars', 9) == 0 and tc.get('diamondLattice', 9) == 0 and tc.get('mullions') == 12 and tc.get('subArches') == 6 and tc.get('rings', 0) >= 50
          and (v36.get('mats') or {}).get('throne_champagne_gold_tracery', {}).get('metalness', 0) >= 0.5 and (v36.get('mats') or {}).get('throne_champagne_gold_tracery', {}).get('roughness', 9) <= 0.45
          and st.get('perKey', {}).get('iron', 9999) < 1000 and st.get('perKey', {}).get('champagne', 0) >= 3000,
          f"tracery {tc} · ironTris {st.get('perKey', {}).get('iron')} · champagneTris {st.get('perKey', {}).get('champagne')} · mat {(v36.get('mats') or {}).get('throne_champagne_gold_tracery')}")
    sc_chk = pg.evaluate("""() => { const out = { stainedMats: 0, stainedMeshes: 0, archMesh: null, archMat: null, archVerts: 0, archAdd: null, archMap: null };
      const S = window.__THRONE_SCENE__; S.traverse((o) => { if (o.isMesh) { const ml = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ml) { if (m && /stained/i.test(m.name || '')) out.stainedMats += 1; } if (/stained/i.test(o.name || '')) out.stainedMeshes += 1; } });
      const a = S.getObjectByName('ThroneSunArchPatches'); if (a) { out.archMesh = a.name; out.archMat = a.material.name; out.archVerts = a.geometry.attributes.position.count; out.archAdd = a.material.blending === window.__THRONE_THREE__.AdditiveBlending; out.archMap = a.material.map ? a.material.map.name : null; }
      return out; }""")
    out['stained_check'] = sc_chk
    check('v3.6 스테인드글라스 0 + 바닥 아치 햇살 패치 — 다이아 격자 그림자 0(lattice 0) · 멀리언 2 + 트랜섬 1 · ThroneSunArchPatches 8장 · 골든-화이트 가산 · spring 0.56',
          sc_chk.get('stainedMats', 9) == 0 and sc_chk.get('stainedMeshes', 9) == 0 and st.get('rainbowPatches', 9) == 0 and st.get('sunArchPatches', 0) >= 6
          and sc_chk.get('archMesh') == 'ThroneSunArchPatches' and sc_chk.get('archMat') == 'throne_sunpatch_arch' and sc_chk.get('archAdd') and sc_chk.get('archMap') == 'throne_sunpatch_arch' and sc_chk.get('archVerts', 0) >= 40
          and abs(sp.get('spring', 0) - 0.56) < 0.001 and sp.get('lattice', 9) == 0 and sp.get('mullions') == 2 and sp.get('transoms') == 1,
          f"stained mats {sc_chk.get('stainedMats')} meshes {sc_chk.get('stainedMeshes')} · rainbow {st.get('rainbowPatches')} · sunArch {st.get('sunArchPatches')} · archMesh {sc_chk.get('archMesh')}/{sc_chk.get('archMat')} add {sc_chk.get('archAdd')} verts {sc_chk.get('archVerts')} · sunPatch {sp}")
    # ── v3.6: 알현실 풍성함 소품 (샹들리에 2 · 화분 6 · 배너 스탠드 2 · 태피스트리 2 · 스탠천 10 + 로프 8) ──
    dc = st.get('decor') or {}; ch = st.get('chandelier') or {}
    check('v3.6 알현실 풍성함 소품 4종 — 천장 금장 2단 샹들리에 2기(z −2·−11 · 체인 15.36 · 촛불 20 · 앰버 글로우) · 왕실 화분 6기 · 단상 배너 스탠드 2기 · 측벽 태피스트리 2장 · 스탠천 10기+벨벳 로프 8',
          dc.get('chandeliers') == 2 and dc.get('chandelierCandles') == 20 and dc.get('planters') == 6 and dc.get('bannerStands') == 2 and dc.get('tapestries') == 2 and dc.get('stanchions') == 10 and dc.get('ropes') == 8
          and ch.get('count') == 2 and ch.get('bottomY', 0) >= 8.5 and ch.get('chainTopY', 0) >= 15.2 and st.get('banners') == 12 and st.get('perKey', {}).get('leaf', 0) >= 300
          and (v36.get('mats') or {}).get('throne_planter_leaf_deepgreen', {}).get('roughness', 0) >= 0.8,
          f"decor {dc} · chandelier {ch} · banners {st.get('banners')} · leafTris {st.get('perKey', {}).get('leaf')} · leafMat {(v36.get('mats') or {}).get('throne_planter_leaf_deepgreen')}")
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
    # ── v3.7: 왕실 고급 문장 깃발 통일 (PR #990 동일 512×768 · 공유 머티리얼 1장 · 실내 미세 흔들림) ──
    bh = st.get('bannerHeraldry') or {}
    bscene = pg.evaluate("""() => { const S = window.__THRONE_SCENE__; const out = { meshes: 0, matNames: [], texNames: [], texW: 0, texH: 0, alphaTest: 0, doubleSide: false, hasShader: false, cacheKey: '', mapUuid: '', verts: 0, uvMax: [0, 0], userData: null };
      S.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'throne_banner') { out.meshes += 1; const m = o.material; out.matNames.push(m.name); out.alphaTest = m.alphaTest; out.doubleSide = m.side === window.__THRONE_THREE__.DoubleSide; out.hasShader = typeof m.onBeforeCompile === 'function'; out.cacheKey = m.customProgramCacheKey ? m.customProgramCacheKey() : ''; if (m.map) { out.texNames.push(m.map.name); out.texW = m.map.image.width; out.texH = m.map.image.height; out.mapUuid = m.map.uuid; out.userData = m.map.userData || null; } out.verts = o.geometry.attributes.position.count; } });
      return out; }""")
    out['banner_check'] = bscene
    bwave = pg.evaluate("() => { window.__THRONE_STEP__(2, 0.016, false); return window.__THRONE_INFO__().stats.bannerHeraldry.indoor.value; }")
    bsh = bh.get('shared') or {}; bin = bh.get('indoor') or {}; bpan = bh.get('panels') or {}; bg = bh.get('geometry') or {}
    check('v3.7 왕실 고급 문장 깃발 통일 — PR #990 동일 512×768 알파 컷아웃 텍스처 1장(공유) · 12기(뒷벽 2 · 열주 4 · 측랑 6 · 스탠드 2) 전부 같은 머티리얼 1메시(드로우콜 +0) · 구형 256×512 문양 0 · 8×9 세그먼트 천(144 tris) · 금 크로스바/구슬',
          bh.get('texture') == 'throne_banner_royal_heraldry' and bh.get('w') == 512 and bh.get('h') == 768 and bh.get('alphaCutout') is True and bh.get('alphaTest', 0) >= 0.4
          and bsh.get('materialCount') == 1 and bsh.get('textureCount') == 1 and bsh.get('drawCallsAdded') == 0
          and bh.get('banners') == 12 and bpan.get('backWall') == 2 and bpan.get('naveColumns') == 4 and bpan.get('aisleWalls') == 6 and bpan.get('stands') == 2
          and bscene.get('meshes') == 1 and bscene.get('texW') == 512 and bscene.get('texH') == 768 and bscene.get('texNames') == ['throne_banner_royal_heraldry']
          and bscene.get('doubleSide') is True and bscene.get('alphaTest', 0) >= 0.4 and (bscene.get('userData') or {}).get('source', '').startswith('PR #990')
          and bg.get('clothSegX') == 8 and bg.get('clothSegY') == 9 and bg.get('clothTrisPerPanel') == 144 and bscene.get('verts', 0) >= 1300 * 3,
          f"heraldry {bh.get('texture')} {bh.get('w')}x{bh.get('h')} alpha {bh.get('alphaCutout')}/{bh.get('alphaTest')} shared {bsh} panels {bpan} geo {bg} · scene {bscene.get('meshes')} mesh {bscene.get('texNames')} {bscene.get('texW')}x{bscene.get('texH')} ds {bscene.get('doubleSide')} verts {bscene.get('verts')}")
    check('v3.7 실내 미세 바람 셰이더 — PR #990 동일 버텍스 셰이더를 amplitude 0.16 · speed 0.55 로 감쇠(정적 주름 음영 위주) · uBannerTime 매 프레임 갱신 · material.onBeforeCompile 적용 · indoor cacheKey',
          bin.get('waveShader') is True and (bh.get('materialType') == 'MeshStandardMaterial') and bscene.get('hasShader') is True and 'indoor' in str(bin.get('cacheKey', ''))
          and bin.get('uniform') == 'uBannerTime' and 0.05 <= bin.get('amplitude', 9) <= 0.25 and 0.3 <= bin.get('speed', 9) <= 0.8 and bin.get('style') == 'subtle-indoor-air-drift'
          and bscene.get('cacheKey', '').endswith('-indoor-v1') and bwave > 0,
          f"indoor {bin} · wave t {bwave} · scene shader {bscene.get('hasShader')} key {bscene.get('cacheKey')} · mat {bh.get('material')} {bh.get('materialType')} emissive {bh.get('emissive')}")
    check('GLB 텍스처 다운스케일 · VRAM 상한', pf.get('glbTexDownscaled', 0) >= 5 and pf.get('glbTexCap') == 512 and pf.get('glbTexCapMB', 99) <= 26,
          f"glb downscaled {pf.get('glbTexDownscaled')} cap {pf.get('glbTexCap')} capMB {pf.get('glbTexCapMB')} vramList {len((pf.get('textureVram') or {}).get('list', []))}")
    # 안전 구역 UI
    check('좌상단 HUD(순례자 · Lv.26) · 우상단 3버튼(BGM·시점·나가기) · 전투 버튼 0 · 오버플로 0',
          ui['hudRight'] == 3 and ui['exitVisible'] and ui['exitText'] == '아덴성으로 나가기' and ui['combatButtons'] == 0 and ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'],
          f"hudRight {ui['hudRight']} exit '{ui['exitText']}' combat {ui['combatButtons']} scroll {ui['scrollW']}x{ui['scrollH']} / {ui['innerW']}x{ui['innerH']} bgm '{ui['bgmLabel']}' cam '{ui['camLabel']}'")
    check('나가기 버튼 → act2_arden.html 링크(귀환 앵커 ?return= 보존)', (ui['exitHref'] or '').split('?')[0].endswith('act2_arden.html') and 'return=' in (ui['exitHref'] or ''), f"href {ui['exitHref']}")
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
    msg = info['stats']
    mgm = msg.get('glassMat') or {}; mod = msg.get('outdoor') or {}; mdd = msg.get('decor') or {}
    check('모바일 v3.6 맑은 통유리 + 야외 풍경 백드롭 + 아치 햇살 패치 — transparent 0.16 · diamond 0 · outdoor castle/forest · sunArchPatches 6+ · lattice 0',
          mgm.get('name') == 'throne_clear_open_glass' and mgm.get('transparent') is True and mgm.get('hasMap') is False and msg.get('glassStyle') == 'clear-transparent-open-view'
          and mod.get('castle') is True and mod.get('forest') is True and msg.get('outdoorQuads') == 11 and msg.get('sunArchPatches', 0) >= 6 and msg.get('rainbowPatches', 9) == 0 and (msg.get('sunPatchTex') or {}).get('lattice', 9) == 0,
          f"glassMat {mgm} · outdoor {mod} · quads {msg.get('outdoorQuads')} · sunArch {msg.get('sunArchPatches')} · rainbow {msg.get('rainbowPatches')}")
    mthr = pg.evaluate("() => window.__THRONE_THRONE__()")
    msym = (msg.get('thronePlacement') or {}).get('symmetry') or {}
    mdecor = mdd
    check('모바일 v3.6 다크엔진 왕좌 대칭·풍성함 소품 — 미러 비율 1.000 · bboxSymX 0 · engine darkengine-procedural · 샹들리에 2 · 화분 6 · 배너 스탠드 2 · 스탠천 10 · 로프 8 · 배너 12',
          mthr.get('ok') and msym.get('mirrorRatio', 0) >= 0.995 and msym.get('bboxSymX', 9) <= 0.003 and (msg.get('thronePlacement') or {}).get('engine') == 'darkengine-procedural'
          and mdecor.get('chandeliers') == 2 and mdecor.get('planters') == 6 and mdecor.get('bannerStands') == 2 and mdecor.get('stanchions') == 10 and mdecor.get('ropes') == 8 and msg.get('banners') == 12,
          f"sym {msym} · decor {mdecor} · banners {msg.get('banners')} · tris {msg.get('tris')}")
    mbh = msg.get('bannerHeraldry') or {}
    check('모바일 v3.7 왕실 고급 문장 깃발 — 512×768 텍스처 1장 · 12기 · 미세 흔들림 amplitude 0.16', mbh.get('texture') == 'throne_banner_royal_heraldry' and mbh.get('w') == 512 and mbh.get('h') == 768 and mbh.get('banners') == 12 and (mbh.get('indoor') or {}).get('amplitude') == 0.16 and (mbh.get('indoor') or {}).get('waveShader') is True,
          f"heraldry {mbh.get('texture')} {mbh.get('w')}x{mbh.get('h')} banners {mbh.get('banners')} indoor {mbh.get('indoor')}")
    r = info['stats']['render']; pf = info['stats']['perf']; vram = (pf.get('textureVram') or {}).get('mb', 999)
    check('모바일 성능 예산 — 콜 ≤120 · 삼각형 ≤300,000 · VRAM ≤50MB', r['calls'] <= 120 and r['triangles'] <= 300000 and vram <= 50, f"calls {r['calls']} tris {r['triangles']} vram {vram}MB")
    out['mobile'] = m
    out['console'].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in bucket['console']])
    out['pageerrors'].extend([f'mobile: {e}' for e in bucket['pageerrors']])
    out['http_errors'].extend([f'mobile: {e}' for e in bucket['http_errors']])
    ctx.close(); br.close()


def build_compare(out):
    """좌: 기준 시안 (arden-throne-3-honest-webgl.png) / 우: 3.6차 실구현 (act2-throne-room-v3-6-overview.png) 비교 시트."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('compare skip (PIL 없음):', e)
        return None
    ref_p, impl_p = REF_IMG, f'{DOWNLOADS}/act2-throne-room-v3-6-overview.png'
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
    d.text((pad * 2 + r2.width, 20), '3.6차 패스(v3.6) — act2_throne_room.html (1440×900 · 기본 시점 2/3)', font=f_title, fill=(255, 232, 178))
    sheet.paste(r2, (pad, head)); sheet.paste(i2, (pad * 2 + r2.width, head))
    d.rectangle([pad - 1, head - 1, pad + r2.width, head + H], outline=(214, 168, 92), width=2)
    d.rectangle([pad * 2 + r2.width - 1, head - 1, pad * 2 + r2.width + i2.width, head + H], outline=(214, 168, 92), width=2)
    d.text((pad, head + H + 6), 'downloads/arden-throne-3-honest-webgl.png (1344×756)', font=f_sub, fill=(190, 170, 132))
    d.text((pad * 2 + r2.width, head + H + 6), 'downloads/act2-throne-room-v3-6-overview.png · 다크엔진 대칭 왕좌·맑은 통유리+야외 풍경·골드 트레이서리·샹들리에/화분/스탠천', font=f_sub, fill=(190, 170, 132))
    outp = f'{DOWNLOADS}/act2-throne-room-v3-6-compare.png'
    sheet.save(outp)
    print('compare sheet', outp, sheet.size, flush=True)
    return outp


def build_compare_refs(out):
    """2×2 기준 시안 대조 — 상: 창 시안(gold-arch) / v3.6 overview · 하: 왕좌 시안(royal-blue-gold) / v3.6 closeup."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('compare-refs skip (PIL 없음):', e)
        return None
    pairs = [
        ('창 시안 — throne-window-option-2-gold-arch.png', REF_WINDOW, 'v3.6 overview — 맑은 통유리 + 야외 풍경 + 골드 고딕 트레이서리', f'{DOWNLOADS}/act2-throne-room-v3-6-overview.png'),
        ('왕좌 시안 — throne-option-1-royal-blue-gold.png', REF_THRONE, 'v3.6 closeup — 다크엔진 절차 왕좌 (0.000° 정면 · 좌우 대칭)', f'{DOWNLOADS}/act2-throne-room-v3-6-closeup.png'),
    ]
    for cap, p1, c2, p2 in pairs:
        if not (os.path.exists(p1) and os.path.exists(p2)):
            print('compare-refs skip (이미지 없음)', p1, p2); return None
    CW = 640
    def fit(im):
        return im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)
    pad, head, gap, sub = 24, 70, 18, 30
    rows = []
    for cap, p1, c2, p2 in pairs:
        a, b = fit(Image.open(p1).convert('RGB')), fit(Image.open(p2).convert('RGB'))
        hh = max(a.height, b.height)
        rows.append((cap, c2, a, b, hh))
    W = pad * 2 + CW * 2 + gap
    H = pad + sum(head + r[4] + sub + gap for r in rows)
    sheet = Image.new('RGB', (W, H), (18, 14, 10)); d = ImageDraw.Draw(sheet)
    try:
        f_t = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 22); f_s = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 15)
    except Exception:
        f_t = ImageFont.load_default(); f_s = ImageFont.load_default()
    y = pad
    for cap, c2, a, b, hh in rows:
        d.text((pad, y), cap, font=f_t, fill=(255, 232, 178)); d.text((pad + CW + gap, y), c2, font=f_t, fill=(255, 232, 178)); y += head
        sheet.paste(a, (pad, y)); sheet.paste(b, (pad + CW + gap, y))
        d.rectangle([pad - 1, y - 1, pad + a.width, y + a.height], outline=(214, 168, 92), width=2)
        d.rectangle([pad + CW + gap - 1, y - 1, pad + CW + gap + b.width, y + b.height], outline=(214, 168, 92), width=2)
        y += hh + gap
    outp = f'{DOWNLOADS}/act2-throne-room-v3-6-compare-refs.png'
    sheet.save(outp); print('compare-refs sheet', outp, sheet.size, flush=True)
    return outp


def build_before_after(out):
    """위: v3.5 (PR #981) / 아래: v3.6 — overview · princess · closeup 3쌍 비교 시트."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('before-after skip (PIL 없음):', e)
        return None
    cols = [('overview', 'overview 1440×900'), ('princess', 'princess 1440×900'), ('closeup', 'closeup 1440×900')]
    imgs = []
    for key, label in cols:
        p1 = f'{V35_SNAP}/{V35_SHOTS[key]}'
        if not os.path.exists(p1):
            p1 = f'{DOWNLOADS}/{V35_SHOTS[key]}'
        p2 = f'{DOWNLOADS}/act2-throne-room-v3-6-{key}.png'
        if not (os.path.exists(p1) and os.path.exists(p2)):
            print('before-after skip (이미지 없음)', p1, p2); return None
        imgs.append((Image.open(p1).convert('RGB'), Image.open(p2).convert('RGB'), label))
    CW = 560
    def fit(im):
        return im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)
    rows = [(0, 'v3.5 (PR #981) — 검은 다이아 납창(감옥 창살) · 창밖 단색 하늘 · 3/4 시안을 GLB로 바꿔 20~30° 틀어진 SF3D 왕좌 · 썰렁한 홀'),
            (1, 'v3.6 — 통유리(납창 0)+야외 풍경·골드 트레이서리 · 다크엔진 대칭 정면 왕좌 · 샹들리에·화분·배너 스탠드·스탠천/로프')]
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
    outp = f'{DOWNLOADS}/act2-throne-room-v3-6-before-after.png'
    sheet.save(outp); print('before-after sheet', outp, sheet.size, flush=True)
    return outp


def build_banner_before_after(out):
    """위: v3.6 구형 문양(256×512 단순 금 왕관+등불) / 아래: v3.7 PR #990 동일 왕실 고급 문장 — overview · aisle · hall 3쌍."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('banner-before-after skip (PIL 없음):', e)
        return None
    cols = [('overview', 'overview 1440×900'), ('aisle', 'aisle 1440×900'), ('hall', 'hall 1440×900')]
    before_dir = '/workspace/work/banner_before'
    imgs = []
    for key, label in cols:
        p1 = f'{before_dir}/act2-throne-room-v3-6-{key}.png'
        p2 = f'{DOWNLOADS}/act2-throne-room-v3-6-{key}.png'
        if not (os.path.exists(p1) and os.path.exists(p2)):
            print('banner-before-after skip (이미지 없음)', p1, p2); return None
        imgs.append((Image.open(p1).convert('RGB'), Image.open(p2).convert('RGB'), label))
    CW = 560
    def fit(im):
        return im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)
    rows = [(0, '교체 전 — v3.6 구형 256×512 천: 단순 로열 블루 + 평면 금 왕관 + 등불 문장 (외곽 PR #990 이전 수준)'),
            (1, '교체 후 — v3.7 PR #990 동일 512×768 왕실 고급 문장 (4분할 고딕 방패·사자/백합·음영 왕관·월계수·LUX IN TENEBRIS·제비꼬리 금술 · 실내 미세 흔들림 amplitude 0.16)')]
    crops = [[fit(t[0]) for t in imgs], [fit(t[1]) for t in imgs]]
    pad, head, gap = 24, 78, 18
    rowH = [max(c.height for c in crops[r]) for r in range(2)]
    W = pad * 2 + CW * 3 + gap * 2
    H = head + sum(rowH) + gap * 2 + 64 + pad
    sheet = Image.new('RGB', (W, H), (18, 14, 10)); d = ImageDraw.Draw(sheet)
    try:
        f_t = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 22); f_s = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 15)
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
    outp = f'{DOWNLOADS}/act2-throne-room-banner-before-after.png'
    sheet.save(outp); print('banner before-after sheet', outp, sheet.size, flush=True)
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
        out['compare_refs'] = build_compare_refs(out)
        out['before_after'] = build_before_after(out)
        out['banner_before_after'] = build_banner_before_after(out)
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
