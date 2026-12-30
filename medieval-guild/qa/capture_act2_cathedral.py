#!/usr/bin/env python3
"""act2_cathedral.html — 《다크 솔트》 2막 아덴성 대성당 3D 씬 캡처 + QA (2026-12-30).

  python3 qa/capture_act2_cathedral.py                 (medieval-guild 폴더에서)
  python3 qa/capture_act2_cathedral.py --shots overview,altar
  python3 qa/capture_act2_cathedral.py --qa-only

산출(기본 → /workspace/downloads) — v1.2 (왕실 고급 문장 깃발 26기 통일 · PR #990 동일 512×768 · arden_royal_heraldry.js 공유):
  act2-cathedral-banner-before-after.png  위: v1.1 깃발 0 / 아래: v1.2 왕실 고급 문장 깃발 26기 (overview·altar·aisle)
  act2-cathedral-overview.png   데스크톱 1440×900 — 기준 시안과 같은 3인칭 정면 구도(기본 시점 2/3)
  act2-cathedral-altar.png      제단·황금 등불·쌍둥이 랜싯창·장미창 근접
  act2-cathedral-mobile.png     모바일 가로 844×390 실화면 (HUD·조이스틱)
  act2-cathedral-compare.png    좌: 기준 시안 2안 / 우: 실구현 비교 시트
  act2-cathedral-rose.png / -nave.png / -aisle.png / -priest.png  프리셋·대화 컷
  /workspace/work/act2_cathedral_probe.json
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
REF_IMG = os.path.join(DOWNLOADS, 'arden-cathedral-2-honest-webgl.png')
PAGE = 'act2_cathedral.html'

SHOTS = [
    ('overview', 1440, 900, False, 'act2-cathedral-overview'),
    ('altar', 1440, 900, False, 'act2-cathedral-altar'),
    ('mobile', 844, 390, True, 'act2-cathedral-mobile'),
    ('rose', 1440, 900, False, 'act2-cathedral-rose'),
    ('nave', 1440, 900, False, 'act2-cathedral-nave'),
    ('aisle', 1440, 900, False, 'act2-cathedral-aisle'),
    ('priest', 1440, 900, False, 'act2-cathedral-priest'),
]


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
    pg.wait_for_function("() => window.__CATHEDRAL__ && window.__CATHEDRAL__.ready === true", timeout=timeout_s * 1000)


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
        camq = {'overview': '2', 'altar': 'altar', 'mobile': '2', 'rose': 'rose', 'nave': 'nave', 'aisle': 'aisle', 'priest': '1'}[sid]
        goto(pg, f'{base}/{PAGE}?manual=1&clean=1&cam={camq}' + ('&touch=1' if mobile else ''))
        try:
            wait_ready(pg, 300)
        except Exception as e:
            bucket['ready_timeout'] = str(e)[:200]
        ready_s = round(time.time() - t0, 1)
        t1 = time.time()
        if sid == 'overview':
            # 시안처럼 붉은 망토 기사가 중앙 통로를 따라 제단으로 걸어 들어가는 순간
            pg.keyboard.down('KeyW'); pg.evaluate("() => { window.__CATHEDRAL_STEP__(9, 1/30, true); }"); pg.keyboard.up('KeyW')
        elif sid == 'priest':
            pg.evaluate("() => { window.__CATHEDRAL_TELEPORT__(-1.35, -14.75); window.__CATHEDRAL_STEP__(4, 1/30, true); }")
            pg.evaluate("() => window.__CATHEDRAL_INTERACT__()")
            pg.evaluate("() => { window.__CATHEDRAL_STEP__(1, 1/30, false); }")
            pg.wait_for_timeout(420)
        elif sid == 'mobile':
            pg.evaluate("() => { window.__CATHEDRAL_STEP__(2, 1/30, true); }")
        else:
            pg.evaluate("() => { window.__CATHEDRAL_STEP__(1, 1/30, true); }")
        shot_s = round(time.time() - t1, 1)
        pg.wait_for_timeout(160)
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        info = pg.evaluate("() => window.__CATHEDRAL_INFO__()")
        st = info['stats']
        out['shots'].append({'id': sid, 'path': path, 'ready_s': ready_s, 'shot_s': shot_s, 'size': [w, h],
                             'errors': info['errors'][:6],
                             'stats': {k: st.get(k) for k in ('tris', 'columns', 'arches', 'vaultBays', 'ribs', 'windows', 'rose', 'lancets', 'aisleWindows', 'clereWindows', 'sconces', 'pews', 'candelabras', 'braziers', 'glbs', 'glbTris', 'pois')},
                             'render': st.get('render'), 'perf': st.get('perf'), 'dialogOpen': info['dialogOpen']})
        for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
            out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
        print('shot', sid, path, 'ready', ready_s, 's · shot', shot_s, 's · tris', st.get('tris'), 'calls', (st.get('render') or {}).get('calls'),
              'renderTris', (st.get('render') or {}).get('triangles'), 'vram', (st.get('perf') or {}).get('textureVram', {}).get('mb'), 'errors', len(info['errors']), flush=True)
        ctx.close(); br.close()


def run_qa(pw, base, out):
    """데스크톱 1440×900 — 건축·GLB 재사용·바닥 밀착·성능 예산·이동·충돌·계단·대화·나가기 버튼·시점·BGM 검증."""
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
    info = pg.evaluate("() => window.__CATHEDRAL_INFO__()")
    st = info['stats']; ui = info['ui']; pf = st['perf']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 4xx/5xx 0',
          len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])} fail {len(bucket['requestfailed'])} {info['errors'][:2]}")
    check('건축 기준표 — 열주 10기(5쌍) · 아케이드 아치 8 · 볼트 6베이 · 리브 50+ · 창 19(장미 1 + 랜싯 2 + 측랑 8 + 고창 8) · 스콘스 16 · 계단 4단',
          st.get('columns') == 10 and st.get('arches') == 8 and st.get('vaultBays') == 6 and st.get('ribs', 0) >= 50 and st.get('windows') == 19
          and st.get('rose') == 1 and st.get('lancets') == 2 and st.get('aisleWindows') == 8 and st.get('clereWindows') == 8 and st.get('sconces') == 16 and st.get('steps') == 4,
          f"cols {st.get('columns')} arches {st.get('arches')} bays {st.get('vaultBays')} ribs {st.get('ribs')} win {st.get('windows')} (rose {st.get('rose')} lancet {st.get('lancets')} aisle {st.get('aisleWindows')} clere {st.get('clereWindows')}) sconces {st.get('sconces')} steps {st.get('steps')}")
    check('가구·성물 기준표 — 다크 오크 긴 의자 36기(신랑 20 + 측랑 16) · 금 촛대 2기 · 보조 화로 2기',
          st.get('pews') == 36 and st.get('candelabras') == 2 and st.get('braziers') == 2,
          f"pews {st.get('pews')} candelabras {st.get('candelabras')} braziers {st.get('braziers')}")
    # ── v1.2: 왕실 고급 문장 깃발 통일 (PR #990 동일 512×768 · 알현실 v3.7 과 동일 문장 · 공유 머티리얼 1장) ──
    bh = st.get('bannerHeraldry') or {}
    bscene = pg.evaluate("""() => { const S = window.__CATHEDRAL_SCENE__; const out = { meshes: 0, matNames: [], texNames: [], texW: 0, texH: 0, alphaTest: 0, doubleSide: false, hasShader: false, cacheKey: '', verts: 0, userData: null };
      S.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'cathedral_banner') { out.meshes += 1; const m = o.material; out.matNames.push(m.name); out.alphaTest = m.alphaTest; out.doubleSide = m.side === window.__CATHEDRAL_THREE__.DoubleSide; out.hasShader = typeof m.onBeforeCompile === 'function'; out.cacheKey = m.customProgramCacheKey ? m.customProgramCacheKey() : ''; if (m.map) { out.texNames.push(m.map.name); out.texW = m.map.image.width; out.texH = m.map.image.height; out.userData = m.map.userData || null; } out.verts = o.geometry.attributes.position.count; } });
      return out; }""")
    out['banner_check'] = bscene
    bwave = pg.evaluate("() => { window.__CATHEDRAL_STEP__(2, 0.016, false); return window.__CATHEDRAL_INFO__().stats.bannerHeraldry.indoor.value; }")
    bsh = bh.get('shared') or {}; bin = bh.get('indoor') or {}; bpan = bh.get('panels') or {}; bg = bh.get('geometry') or {}
    check('v1.2 왕실 고급 문장 깃발 통일 — PR #990 동일 512×768 알파 컷아웃 텍스처 1장(공유) · 26기(뒷벽 2 · 열주 10 · 측랑 6 · 스팬드럴 8) 전부 같은 머티리얼 1메시(드로우콜 +1) · 8×9 세그먼트 천(144 tris) · 금 크로스바/구슬',
          bh.get('texture') == 'cathedral_banner_royal_heraldry' and bh.get('w') == 512 and bh.get('h') == 768 and bh.get('alphaCutout') is True and bh.get('alphaTest', 0) >= 0.4
          and bsh.get('materialCount') == 1 and bsh.get('textureCount') == 1 and bsh.get('drawCallsAdded') == 1
          and bh.get('banners') == 26 and st.get('banners') == 26 and bpan.get('backWall') == 2 and bpan.get('columns') == 10 and bpan.get('aisleWalls') == 6 and bpan.get('spandrels') == 8
          and bscene.get('meshes') == 1 and bscene.get('texW') == 512 and bscene.get('texH') == 768 and bscene.get('texNames') == ['cathedral_banner_royal_heraldry']
          and bscene.get('doubleSide') is True and bscene.get('alphaTest', 0) >= 0.4 and (bscene.get('userData') or {}).get('source', '').startswith('PR #990')
          and bg.get('clothSegX') == 8 and bg.get('clothSegY') == 9 and bg.get('clothTrisPerPanel') == 144 and bscene.get('verts', 0) >= 26 * 144 * 3,
          f"heraldry {bh.get('texture')} {bh.get('w')}x{bh.get('h')} alpha {bh.get('alphaCutout')}/{bh.get('alphaTest')} shared {bsh} panels {bpan} banners {st.get('banners')} geo {bg} · scene {bscene.get('meshes')} mesh {bscene.get('texNames')} {bscene.get('texW')}x{bscene.get('texH')} verts {bscene.get('verts')}")
    check('v1.2 실내 미세 바람 셰이더 — PR #990 동일 버텍스 셰이더 amplitude 0.16 · speed 0.55 (정적 주름 음영 위주) · uBannerTime 매 프레임 갱신 · material.onBeforeCompile 적용',
          bin.get('waveShader') is True and bh.get('materialType') == 'MeshStandardMaterial' and bscene.get('hasShader') is True and 'indoor' in str(bin.get('cacheKey', ''))
          and bin.get('uniform') == 'uBannerTime' and 0.05 <= bin.get('amplitude', 9) <= 0.25 and 0.3 <= bin.get('speed', 9) <= 0.8 and bin.get('style') == 'subtle-indoor-air-drift'
          and bscene.get('cacheKey', '').endswith('-indoor-v1') and bwave > 0,
          f"indoor {bin} · wave t {bwave} · scene shader {bscene.get('hasShader')} key {bscene.get('cacheKey')} · mat {bh.get('material')} {bh.get('materialType')} emissive {bh.get('emissive')}")
    check('보유 .glb 재사용 — 석제 제단·황금 등불·대사제·화로 2 로드(실패 0) · glbTris 11만+',
          set(['altar', 'lantern', 'priest', 'brazier']).issubset(set(st.get('glbLoaded') or [])) and not st.get('glbFailed') and st.get('glbs') == 5 and st.get('braziers') == 2 and st.get('glbTris', 0) >= 110000,
          f"glbs {st.get('glbs')} tris {st.get('glbTris')} braziers {st.get('braziers')} failed {st.get('glbFailed')}")
    # ── 바닥 밀착 전수 검사 (모듈 소품 + 의자 36 + 촛대·독서대·제단 촛대 + 플레이어) ──
    gr = pg.evaluate("() => window.__CATHEDRAL_GROUND__()")
    got = [x['id'] for x in gr]
    need = ['altar', 'lantern', 'priest', 'brazier-L', 'brazier-R', 'candelabra-L', 'candelabra-R', 'lectern', 'altar-candles',
            'pew-nave-L-1', 'pew-nave-R-10', 'pew-aisle-L-8', 'pew-aisle-R-1', 'player']
    bad = [x for x in gr if abs(x['delta']) > 0.03]
    maxd = max(abs(x['delta']) for x in gr) if gr else 99
    check('전 오브젝트 바닥 밀착 — |bbox.min.y − surfaceY| ≤ 0.03m (제단·등불·대사제·화로 2·촛대 2·독서대·제단 촛대·의자 36·플레이어)',
          len(gr) >= 45 and all(k in got for k in need) and not bad,
          f"items {len(gr)} maxΔ {maxd:.4f}m bad {[(x['id'], x['delta']) for x in bad][:4]} · " + ' '.join(f"{x['id']}:{x['delta']:+.3f}" for x in gr if not x['id'].startswith('pew-')))
    out['ground'] = gr
    # ── 플레이어 망토·판금 장화 (알현실 v2 표준 계승) ──
    hd = pg.evaluate("() => window.__CATHEDRAL_HERO__()")
    check('플레이어 — 곡면 드레이프 붉은 망토(26×16 격자 · 주름 · 둥근 밑단) + 어깨 롤 + 판금 사바톤 2',
          hd.get('hasCloak') and hd.get('cloakTris', 0) >= 700 and hd.get('sabaton') == 2 and hd.get('roll', 0) >= 1,
          f"cloak {hd.get('hasCloak')} tris {hd.get('cloakTris')} verts {hd.get('cloakDrapeVerts')} roll {hd.get('roll')} sabaton {hd.get('sabaton')} bb {hd.get('cloakBB')}")
    out['hero_v2'] = hd
    # ── v3 표준 ① 망토 벨벳/직조 PBR + 브러시드 메탈 PBR ──
    cm = hd.get('cloakMat') or {}; sm = hd.get('steelMat') or {}; gm = hd.get('goldTrimMat') or {}; bm = hd.get('bootMat') or {}
    check('표준① 망토 벨벳/직조 PBR — 직조 map·bumpMap·roughnessMap(0.90~0.95) + sheen 벨벳 광택 · 브러시드 메탈 PBR(강철 어깨·팔·금장·장화)',
          bool(cm.get('map') and cm.get('bumpMap') and cm.get('roughnessMap')) and cm.get('type') == 'MeshPhysicalMaterial' and (cm.get('sheen') or 0) >= 0.3
          and 0.895 <= (cm.get('roughMin') or 0) and (cm.get('roughMax') or 9) <= 0.955
          and all(bool(x.get('map') and x.get('bumpMap') and x.get('roughnessMap')) for x in (sm, gm, bm)) and (sm.get('metalness') or 0) >= 0.7 and (sm.get('roughMin') or 9) <= 0.34,
          f"cloak {cm.get('type')} map {cm.get('map')} bump {cm.get('bumpMap')} roughMap {cm.get('roughnessMap')} rough {cm.get('roughMin')}~{cm.get('roughMax')} sheen {cm.get('sheen')} · steel {sm.get('name')} metalness {sm.get('metalness')} rough {sm.get('roughMin')}~{sm.get('roughMax')} · gold {gm.get('name')} · boot {bm.get('name')}")
    # ── v3 표준 ② 실측 높이 비교표 ──
    ht = pg.evaluate("() => window.__CATHEDRAL_HEIGHTS__()")
    out['heights'] = ht
    hm = {x['id']: x.get('height') for x in ht}
    hok = (hm.get('player') is not None and 1.74 <= hm['player'] <= 1.86 and hm.get('priest') is not None and 1.70 <= hm['priest'] <= 1.80
           and hm.get('altar') is not None and 1.10 <= hm['altar'] <= 1.22 and hm.get('lantern') is not None and 0.75 <= hm['lantern'] <= 0.86
           and hm.get('pew-nave-L-1') is not None and 0.89 <= hm['pew-nave-L-1'] <= 1.01 and hm.get('pew-aisle-L-1') is not None and 0.89 <= hm['pew-aisle-L-1'] <= 1.01
           and hm.get('candelabra-L') is not None and 1.65 <= hm['candelabra-L'] <= 1.80)
    check('표준② 실척 비율 기준표 — 영웅 1.80±0.06 · 대사제 1.75±0.05 · 석제 제단 1.10~1.22 · 황금 등불 0.75~0.86 · 긴 의자 0.95±0.06 · 금 촛대 1.65~1.80m',
          hok, ' '.join(f"{x['id']}={x.get('height')}" for x in ht if x.get('height') is not None))
    # ── v3 표준 ③④⑤ — 스테인드글라스·벽면·폴리시드 대리석 ──
    tm = st.get('texMetrics') or {}; fl = tm.get('floor') or {}
    check('표준③ 스테인드글라스 보석 톤·흑철 납선·역광 — 유리 전용 재질(emissive 1.02) + 역광 헤일로 19 + 컬러 빛 패치 9 + 소프트 햇살(과노출 0)',
          tm.get('glassMat') == 'MeshPhysicalMaterial' and (tm.get('glassEmissive') or 0) >= 0.95 and st.get('glassHalo') == 19 and st.get('glassPatches', 0) >= 8 and st.get('windows') == 19,
          f"glassMat {tm.get('glassMat')} emissive {tm.get('glassEmissive')} halo {st.get('glassHalo')} patches {st.get('glassPatches')} windows {st.get('windows')} perfKeys {st.get('perKey')}")
    check('표준④ 벽면 딱딱함 해소 — 얇은 줄눈 ashlar(map luma·B≥R) + 장식 필라스터 20 + 다도 패널 50+ + 코니스 몰딩 + 스콘스 벽면 광원 풀 16',
          st.get('pilasters', 0) >= 20 and st.get('dadoPanels', 0) >= 50 and st.get('sconceGlowPools', 0) == 16 and st.get('sconces') == 16,
          f"pilasters {st.get('pilasters')} dado {st.get('dadoPanels')} sconcePools {st.get('sconceGlowPools')} sconces {st.get('sconces')} ashlar {st.get('ashlarMeanRGB')}")
    check('표준⑤ 폴리시드 대리석 바닥 — MeshPhysical clearcoat + roughnessMap 0.16~0.30 + 로열 다이아몬드 인레이 100+ + 중앙 통로 레일',
          tm.get('floorMat') == 'MeshPhysicalMaterial' and (tm.get('floorClearcoat') or 0) >= 0.3 and fl.get('roughMin') is not None and 0.15 <= fl['roughMin'] <= 0.19 and 0.275 <= fl['roughMax'] <= 0.32
          and st.get('floorInlay', 0) >= 100,
          f"floorMat {tm.get('floorMat')} clearcoat {tm.get('floorClearcoat')} rough {fl.get('roughMin')}~{fl.get('roughMax')} mean {fl.get('roughMean')} inlay {st.get('floorInlay')} floorMeanRGB {st.get('floorMeanRGB')}")
    # ── ashlar 톤 (아덴성 v3.3.0 쿨 화이트) + AO 데칼 ──
    am = st.get('ashlarMeanRGB') or [0, 0, 0]
    check('백회암 ashlar v3.3.0 톤(맑은 쿨 화이트 · B≥R · 평균 명도 0.80+) + 간접 AO 그라데이션 데칼 90쿼드+',
          am[2] >= am[0] - 0.002 and sum(am) / 3 >= 0.80 and st.get('aoQuads', 0) >= 90,
          f"ashlarMeanRGB {am} luma {sum(am)/3:.3f} aoQuads {st.get('aoQuads')} floorMeanRGB {st.get('floorMeanRGB')} oakMeanRGB {st.get('oakMeanRGB')}")
    r = st['render']; vram = (pf.get('textureVram') or {}).get('mb', 999)
    check('성능 예산(정적 프레임) — 드로우콜 ≤120 · 렌더 삼각형 ≤300,000 · 텍스처 VRAM ≤50MB',
          r['calls'] <= 120 and r['triangles'] <= 300000 and vram <= 50,
          f"calls {r['calls']} tris {r['triangles']} (stat {st.get('tris')} + glb {st.get('glbTris')}) vram {vram}MB tex {r['textures']} geo {r['geometries']} downscaled {pf.get('glbTexDownscaled')}/{pf.get('heroDownscaled')}")
    i_sh = pg.evaluate("() => { window.__CATHEDRAL_STEP__(1, 0.016, true); return window.__CATHEDRAL_INFO__(); }")
    r2 = i_sh['stats']['render']
    check('성능 예산(그림자 갱신 프레임 포함) — 드로우콜 ≤120 · 렌더 삼각형 ≤300,000',
          r2['calls'] <= 120 and r2['triangles'] <= 300000,
          f"calls {r2['calls']} tris {r2['triangles']} (+shadow)")
    check('GLB 텍스처 다운스케일 · VRAM 상한', pf.get('glbTexDownscaled', 0) >= 6 and pf.get('glbTexCap') == 512 and pf.get('glbTexCapMB', 99) <= 16,
          f"glb downscaled {pf.get('glbTexDownscaled')} cap {pf.get('glbTexCap')} capMB {pf.get('glbTexCapMB')} vramList {len((pf.get('textureVram') or {}).get('list', []))}")
    # 안전 구역 UI
    check('좌상단 HUD(순례자 · Lv.26) · 우상단 3버튼(BGM·시점·나가기) · 전투 버튼 0 · 오버플로 0',
          ui['hudRight'] == 3 and ui['exitVisible'] and ui['exitText'] == '아덴성으로 나가기' and ui['combatButtons'] == 0 and ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'],
          f"hudRight {ui['hudRight']} exit '{ui['exitText']}' combat {ui['combatButtons']} scroll {ui['scrollW']}x{ui['scrollH']} / {ui['innerW']}x{ui['innerH']} bgm '{ui['bgmLabel']}' cam '{ui['camLabel']}'")
    check('나가기 버튼 → act2_arden.html 링크(귀환 앵커 ?return= 보존)', (ui['exitHref'] or '').split('?')[0].endswith('act2_arden.html') and 'return=' in (ui['exitHref'] or ''), f"href {ui['exitHref']}")
    check('hero 리그 · 클립 로드 (붉은 망토 기사)', info['player']['heroOk'] and info['player']['heroClip'] == 'Idle_Loop' and info['player']['head'],
          f"clip {info['player']['heroClip']} head {info['player']['head']}")

    # ── WASD 이동 : 스폰(0, 5.6) 에서 W(북쪽 · 제단 방향) 전진 ──
    p0 = pg.evaluate("() => window.__CATHEDRAL_SIM__(1, 0.033)")
    pg.keyboard.down('KeyW'); p1 = pg.evaluate("() => window.__CATHEDRAL_SIM__(60, 1/30)"); pg.keyboard.up('KeyW')
    check('WASD 이동 — 중앙 통로를 따라 제단(북쪽)으로 전진', p0['z'] > 5.4 and p1['z'] < -1.6, f"z {p0['z']} → {p1['z']} (clip {pg.evaluate('() => window.__CATHEDRAL_INFO__().player.heroClip')})")
    pg.keyboard.down('ShiftLeft'); pg.keyboard.down('KeyW'); p2 = pg.evaluate("() => window.__CATHEDRAL_SIM__(30, 1/30)"); pg.keyboard.up('KeyW'); pg.keyboard.up('ShiftLeft')
    check('Shift 질주 — 이동 속도 6.1m/s', p2['speed'] >= 5.9 and p2['z'] < p1['z'] - 4.5, f"z {p1['z']} → {p2['z']} speed {p2['speed']}")

    # ── 열주 충돌 (5.9, 2.5) r 1.16 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(5.9, 8.0)")
    pg.keyboard.down('KeyW'); pc = pg.evaluate("() => window.__CATHEDRAL_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    check('열주 충돌 — 기둥 정면으로 막힘', 3.55 <= pc['z'] <= 3.95 and abs(pc['x'] - 5.9) < 0.05, f"z 8.0 → {pc['z']} x {pc['x']} (기둥 중심 z 2.5 + r 1.16)")
    # ── 외벽 충돌 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(8.2, -6.3)")
    pg.keyboard.down('KeyD'); pw = pg.evaluate("() => window.__CATHEDRAL_SIM__(45, 1/30)"); pg.keyboard.up('KeyD')
    check('측랑 외벽 충돌 — 벽 안쪽(9.88)에서 멈춤', 9.75 <= pw['x'] <= 9.95, f"x 8.2 → {pw['x']}")
    # ── 단상 4단 계단 상승 → 제단 앞 정지 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(0.0, -10.2)")
    pg.keyboard.down('KeyW'); ps = pg.evaluate("() => window.__CATHEDRAL_SIM__(70, 1/30)"); pg.keyboard.up('KeyW')
    check('단상 4단 계단 상승 — 지면 0.72m · 제단 앞 정지', ps['y'] > 0.70 and -16.45 <= ps['z'] <= -15.6, f"z -10.2 → {ps['z']} y {ps['y']}")
    # ── 제단 몸통 차단 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(0.0, -15.3)")
    pg.keyboard.down('KeyW'); pt = pg.evaluate("() => window.__CATHEDRAL_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    check('석제 제단 앞 정지 — 몸통 관통 0', pt['z'] >= -16.45 and pt['z'] <= -15.9 and abs(pt['y'] - 0.72) < 0.02, f"z -15.3 → {pt['z']} y {pt['y']}")
    # ── 의자 차단 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(-0.9, 9.0)")
    pg.keyboard.down('KeyA'); ppew = pg.evaluate("() => window.__CATHEDRAL_SIM__(30, 1/30)"); pg.keyboard.up('KeyA')
    check('성당 긴 의자 차단 — 중앙 통로 밖(의자)으로 못 들어감', -1.56 <= ppew['x'] <= -1.28, f"x -0.9 → {ppew['x']} (의자 안쪽 끝 -1.42)")

    # ── 대사제 POI + 한글 3줄 대화 순환 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(-1.35, -14.75)")
    pg.evaluate("() => window.__CATHEDRAL_SIM__(4, 1/30)")
    poi = pg.evaluate("() => window.__CATHEDRAL_INFO__().activePoi")
    check('대사제 POI 감지 (상호작용 프롬프트)', poi == 'priest', f"activePoi {poi} prompt {pg.evaluate('() => document.getElementById(\"poiPrompt\").classList.contains(\"show\")')}")
    pg.keyboard.press('KeyE')
    d1 = pg.evaluate("() => ({ open: window.__CATHEDRAL_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent, more: document.getElementById('dlgMore').textContent })")
    pg.keyboard.press('KeyE')
    d2 = pg.evaluate("() => ({ text: document.getElementById('dlgText').textContent, n: window.__CATHEDRAL_INFO__().talkCount })")
    pg.keyboard.press('KeyE')
    d3 = pg.evaluate("() => ({ text: document.getElementById('dlgText').textContent, n: window.__CATHEDRAL_INFO__().talkCount })")
    check('대사제 대화 — 한글 3줄 순환 (환영 → 사라진 왕의 밤 → 축복·불씨)',
          d1['open'] and d1['name'] == '대성당 대사제' and '환영' in d1['text'] and ('마지막 예배' in d2['text']) and ('축복' in d3['text'] or '불씨' in d3['text']) and d1['text'] != d2['text'] and d2['text'] != d3['text'],
          f"{d1['name']} / {d1['text'][:34].replace(chr(10),' ')} … n {d3['n']}")
    # ── 황금 성물 등불 제단 POI ──
    pg.evaluate("() => { window.__CATHEDRAL_TELEPORT__(0.95, -15.6); window.__CATHEDRAL_SIM__(3, 1/30); }")
    poi_a = pg.evaluate("() => window.__CATHEDRAL_INFO__().activePoi")
    pg.keyboard.press('KeyE')
    da = pg.evaluate("() => ({ open: window.__CATHEDRAL_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })")
    check('황금 성물 등불 제단 POI — 축복 안내 대화', poi_a == 'altar' and da['open'] and da['name'] == '황금 성물 등불 제단' and '축복' in da['text'],
          f"altar {poi_a} '{da['name']}' / {da['text'][:30].replace(chr(10),' ')}")

    # ── 카메라 360° 드래그 · 3뷰 순환 · 프리셋 ──
    pg.evaluate("() => window.__CATHEDRAL_TELEPORT__(0, 5.6)")
    v0 = pg.evaluate("() => window.__CATHEDRAL_VIEW__()")
    pg.mouse.move(760, 470); pg.mouse.down(); pg.mouse.move(930, 492, steps=6); pg.mouse.up()
    pg.evaluate("() => window.__CATHEDRAL_STEP__(1, 0.016, false)")
    v1 = pg.evaluate("() => window.__CATHEDRAL_VIEW__()")
    check('카메라 드래그 360° 회전', abs(v1['yaw'] - v0['yaw']) > 0.3 and abs(v1['pitch'] - v0['pitch']) > 0.01, f"yaw {v0['yaw']} → {v1['yaw']} pitch {v0['pitch']} → {v1['pitch']}")
    pg.click('#btnCam'); c1 = pg.evaluate("() => window.__CATHEDRAL_INFO__().camera.view")
    pg.click('#btnCam'); c2 = pg.evaluate("() => window.__CATHEDRAL_INFO__().camera.view")
    lab = pg.evaluate("() => document.getElementById('camState').textContent")
    check('시점 3뷰 순환 버튼', c1 != c2 and lab.endswith('/3') and c1 in (1, 2, 3) and c2 in (1, 2, 3), f"views → {c1} → {c2} label {lab}")
    pr = pg.evaluate("() => ({ a: window.__CATHEDRAL_SET_CAM__('overview'), g: window.__CATHEDRAL_SET_CAM__('game'), h: window.__CATHEDRAL_SET_CAM__('altar'), r: window.__CATHEDRAL_SET_CAM__('rose'), n: window.__CATHEDRAL_SET_CAM__('nave'), s: window.__CATHEDRAL_SET_CAM__('aisle'), x: window.__CATHEDRAL_SET_CAM__('nope') })")
    check('프리셋 API overview / game / altar / rose / nave / aisle / 미존재 null',
          pr['a'] == 'preset:overview' and pr['g'] == 'game' and pr['h'] == 'preset:altar' and pr['r'] == 'preset:rose' and pr['n'] == 'preset:nave' and pr['s'] == 'preset:aisle' and pr['x'] is None, str(pr))
    pg.evaluate("() => window.__CATHEDRAL_SET_CAM__('game')")

    # ── BGM (제스처 후 AudioContext running · inner 구역) ──
    pg.click('#btnBgm'); pg.click('#btnBgm')
    pg.keyboard.press('KeyW'); pg.keyboard.press('KeyS')
    pg.wait_for_timeout(4300)
    au = pg.evaluate("() => window.__CATHEDRAL_AUDIO__ ? window.__CATHEDRAL_AUDIO__.getState() : null")
    check('BGM 프로시저럴 Web Audio (내성 성채 · 합창·오르간) — running · 마디/음 발행', bool(au) and au.get('ctxState') == 'running' and au.get('bars', 0) > 0 and au.get('notes', 0) > 0 and au.get('zone') == 'inner',
          f"state {au.get('ctxState') if au else None} bars {au.get('bars') if au else 0} notes {au.get('notes') if au else 0} zone {au.get('zone') if au else None}")

    info3 = pg.evaluate("() => window.__CATHEDRAL_INFO__()")
    check('최종 콘솔·페이지 오류 0', len(info3['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0,
          f"err {len(info3['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    out['qa'] = qa
    out['qa_info'] = {'stats': info3['stats'], 'ui': info3['ui']}
    out['console'].extend(bucket['console']); out['pageerrors'].extend(bucket['pageerrors'])
    out['requestfailed'].extend(bucket['requestfailed']); out['http_errors'].extend(bucket['http_errors'])
    ctx.close(); br.close()


def run_mobile_qa(pw, base, out):
    """모바일 844×390 — ready · 오류 0 · 오버플로 0 · 조이스틱 · HUD · 대사제 대화 가시성 · 성능."""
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
    info = pg.evaluate("() => window.__CATHEDRAL_INFO__()")
    ui = info['ui']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 0', info['ready'] and len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])}")
    check('오버플로 0 · 가로 HUD 안전 구역 · 조이스틱 표시 · 전투 버튼 0', ui['scrollW'] <= ui['innerW'] and ui['scrollH'] <= ui['innerH'] and ui['joyOn'] and ui['combatButtons'] == 0 and ui['hudRight'] == 3 and ui['exitVisible'],
          f"scroll {ui['scrollW']}x{ui['scrollH']} / {ui['innerW']}x{ui['innerH']} joy {ui['joyOn']} hud {ui['hudRight']} exit {ui['exitVisible']}")
    check('hero 로드 (모바일)', info['player']['heroOk'], f"hero {info['player']['heroOk']}")
    gap = ui.get('hudGap') or {}
    check('모바일 상단 여백 — 좌상단 MP 바 우측 끝 ↔ ◀ 아덴성으로 나가기 버튼 좌측 간격 100px+ (겹침 0)', gap.get('gap', -1) >= 100 and gap.get('vitalsRight', 9999) < gap.get('exitLeft', 0),
          f"gap {gap.get('gap')}px (vitals right {gap.get('vitalsRight')}px · exit {gap.get('exitLeft')}~{gap.get('exitRight')}px · view {ui['innerW']}x{ui['innerH']})")
    mg = pg.evaluate("() => window.__CATHEDRAL_GROUND__().filter(x => ['altar', 'lantern', 'priest', 'brazier-L', 'brazier-R'].includes(x.id))")
    check('모바일 소품 5종 바닥 밀착 (파묻힘 0)', len(mg) == 5 and all(abs(x['delta']) <= 0.03 for x in mg), str([(x['id'], x['delta']) for x in mg]))
    # 모바일 대사제 대화창 화면 안에 들어오는지
    pg.evaluate("() => { window.__CATHEDRAL_TELEPORT__(-1.35, -14.75); window.__CATHEDRAL_STEP__(4, 1/30, false); }")
    pg.evaluate("() => window.__CATHEDRAL_INTERACT__()")
    pg.wait_for_timeout(380)
    rect = pg.evaluate("() => { const d = document.getElementById('dialog'); const r = d.getBoundingClientRect(); return { open: d.classList.contains('show'), x: r.left, y: r.top, w: r.width, h: r.height, iw: innerWidth, ih: innerHeight, name: document.getElementById('dlgName').textContent }; }")
    check('모바일 대사제 대화창 — 화면 안 · 잘림 0', rect['open'] and rect['x'] >= 0 and rect['y'] >= 0 and rect['x'] + rect['w'] <= rect['iw'] + 0.5 and rect['y'] + rect['h'] <= rect['ih'] + 0.5 and rect['name'] == '대성당 대사제',
          f"rect {rect['x']:.0f},{rect['y']:.0f} {rect['w']:.0f}x{rect['h']:.0f} view {rect['iw']}x{rect['ih']}")
    mbh = info['stats'].get('bannerHeraldry') or {}
    check('모바일 v1.2 왕실 고급 문장 깃발 — 512×768 텍스처 1장 · 26기 · 미세 흔들림 amplitude 0.16', mbh.get('texture') == 'cathedral_banner_royal_heraldry' and mbh.get('w') == 512 and mbh.get('h') == 768 and mbh.get('banners') == 26 and (mbh.get('indoor') or {}).get('amplitude') == 0.16 and (mbh.get('indoor') or {}).get('waveShader') is True,
          f"heraldry {mbh.get('texture')} {mbh.get('w')}x{mbh.get('h')} banners {mbh.get('banners')} indoor {mbh.get('indoor')}")
    r = info['stats']['render']; pf = info['stats']['perf']; vram = (pf.get('textureVram') or {}).get('mb', 999)
    check('모바일 성능 예산 — 콜 ≤120 · 삼각형 ≤300,000 · VRAM ≤50MB', r['calls'] <= 120 and r['triangles'] <= 300000 and vram <= 50, f"calls {r['calls']} tris {r['triangles']} vram {vram}MB")
    out['mobile'] = m
    out['console'].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in bucket['console']])
    out['pageerrors'].extend([f'mobile: {e}' for e in bucket['pageerrors']])
    out['http_errors'].extend([f'mobile: {e}' for e in bucket['http_errors']])
    ctx.close(); br.close()


def build_compare(out):
    """좌: 기준 시안 (arden-cathedral-2-honest-webgl.png) / 우: 실구현 (act2-cathedral-overview.png) 비교 시트."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('compare skip (PIL 없음):', e)
        return None
    ref_p, impl_p = REF_IMG, f'{DOWNLOADS}/act2-cathedral-overview.png'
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
    d.text((pad, 20), '기준 시안 — 2안 · 다크엔진 WebGL 실구현 기준', font=f_title, fill=(255, 232, 178))
    d.text((pad * 2 + r2.width, 20), '실구현 — act2_cathedral.html (1440×900 · 기본 시점 2/3)', font=f_title, fill=(255, 232, 178))
    sheet.paste(r2, (pad, head)); sheet.paste(i2, (pad * 2 + r2.width, head))
    d.rectangle([pad - 1, head - 1, pad + r2.width, head + H], outline=(214, 168, 92), width=2)
    d.rectangle([pad * 2 + r2.width - 1, head - 1, pad * 2 + r2.width + i2.width, head + H], outline=(214, 168, 92), width=2)
    d.text((pad, head + H + 6), 'downloads/arden-cathedral-2-honest-webgl.png (1344×756)', font=f_sub, fill=(190, 170, 132))
    d.text((pad * 2 + r2.width, head + H + 6), 'downloads/act2-cathedral-overview.png · 쿨 화이트 백회암 · 리브 그로인 볼트 · 장미창 · 제단 등불 · 다크 오크 의자', font=f_sub, fill=(190, 170, 132))
    outp = f'{DOWNLOADS}/act2-cathedral-compare.png'
    sheet.save(outp)
    print('compare sheet', outp, sheet.size, flush=True)
    return outp


def build_banner_before_after(out):
    """위: v1.1 깃발 0(성당 단독) / 아래: v1.2 PR #990 동일 왕실 고급 문장 깃발 26기 — overview · altar · aisle 3쌍."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('banner-before-after skip (PIL 없음):', e)
        return None
    cols = [('overview', 'overview 1440×900'), ('altar', 'altar 1440×900'), ('aisle', 'aisle 1440×900')]
    before_dir = '/workspace/work/banner_before'
    imgs = []
    for key, label in cols:
        p1 = f'{before_dir}/act2-cathedral-{key}.png'
        p2 = f'{DOWNLOADS}/act2-cathedral-{key}.png'
        if not (os.path.exists(p1) and os.path.exists(p2)):
            print('banner-before-after skip (이미지 없음)', p1, p2); return None
        imgs.append((Image.open(p1).convert('RGB'), Image.open(p2).convert('RGB'), label))
    CW = 560
    def fit(im):
        return im.resize((CW, round(im.height * CW / im.width)), Image.LANCZOS)
    rows = [(0, '교체 전 — v1.1 대성당: 깃발·배너 0기 (성당 고유 요소만 — 장미창·스테인드글라스 랜싯·제단·등불·의자)'),
            (1, '교체 후 — v1.2 PR #990 동일 512×768 왕실 고급 문장 26기 (뒷벽 제단 양옆 2 · 신랑 열주 10 · 측랑 외벽 6 · 아케이드 스팬드럴 8 · 실내 미세 흔들림 amplitude 0.16)')]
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
    outp = f'{DOWNLOADS}/act2-cathedral-banner-before-after.png'
    sheet.save(outp); print('banner before-after sheet', outp, sheet.size, flush=True)
    return outp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default='/workspace/work/act2_cathedral_probe.json')
    ap.add_argument('--shots', default='')
    ap.add_argument('--qa-only', action='store_true')
    ap.add_argument('--no-qa', action='store_true')
    ap.add_argument('--no-shots', action='store_true')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'qa': None, 'mobile': None, 'compare': None}
    with sync_playwright() as pw:
        if not args.no_shots and not args.qa_only:
            run_shots(pw, base, wanted, out)
        if not args.no_qa:
            run_qa(pw, base, out)
            run_mobile_qa(pw, base, out)
    if not args.no_shots and not args.qa_only:
        out['compare'] = build_compare(out)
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
