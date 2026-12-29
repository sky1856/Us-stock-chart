#!/usr/bin/env python3
"""act2_arden.html — 《다크 솔트》 2막 아덴성 외곽 대도시 3.3.1 캡처 + QA (2026-12-29).
  3.3.1 = 내성 둔턱·주변 집 파묻힘 수정(부르가주 24 + 인필 6, 둔턱 기슭 밖 여유 ≥2.19m) + 내성 본관 왕도 대문(아치 문틀·다크 오크 양여닫이·징·문고리·문장·계단 2단·등롱 2기·POI keepDoor).

  python3 qa/capture_act2_arden.py                (medieval-guild 폴더에서)
  python3 qa/capture_act2_arden.py --shots overview,street
  python3 qa/capture_act2_arden.py --qa-only

산출(기본 → /workspace/downloads, 3.3.0 기준선 act2-arden-mound-grass-*.png 는 덮지 않고 보존):
  act2-arden-mound-house-overview.png   데스크톱 1440×900 항공 전체샷 (성안 + 해자 + 성밖 포부르)
  act2-arden-mound-house-street.png     데스크톱 1440×900 바비칸 → 시장 거리 시점
  act2-arden-mound-house-mobile.png     모바일 844×390 실화면 (HUD·미니맵·조이스틱)
  act2-arden-mound-house-gate.png       바비칸 쌍탑 성문 + 도개교 + 성밖 가도
  act2-arden-mound-house-market.png     중앙 시장 광장
  act2-arden-mound-house-citadel.png    절벽 위 내성 성채 (천수각·망루·석조 계단·잔디 둔턱 · 둔턱 좌우 집 파묻힘 0)
  act2-arden-mound-house-keep-door.png  내성 본관 왕도 대문 앞 영웅 (IMG_3646 구도 · 백회암 아치 + 다크 오크 문짝 + 계단 + 등롱)
  act2-arden-mound-house-dock.png       포부르 강변 부두
  act2-arden-mound-house-front.png      정면 3/4 전경 (바비칸·이중 성벽·내성)
  act2-arden-mound-house-windmill.png   풍차 언덕 + 입체 밀밭 3곳
  act2-arden-mound-house-before-after.png  3.3.0(위) ↔ 3.3.1(아래) citadel·overview·market 3쌍 비교 시트
  /workspace/work/arden_outer_city_probe.json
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
PAGE = 'act2_arden.html'

SHOTS = [
    # id, cam preset, w, h, mobile, filename  (3.3.0 기준선 act2-arden-mound-grass-* 는 before 로 보존, 3.3.1 산출은 act2-arden-mound-house-*)
    ('overview', 'overview', 1440, 900, False, 'act2-arden-mound-house-overview'),
    ('street', 'street', 1440, 900, False, 'act2-arden-mound-house-street'),
    ('mobile', 'street', 844, 390, True, 'act2-arden-mound-house-mobile'),
    ('gate', 'gate', 1440, 900, False, 'act2-arden-mound-house-gate'),
    ('market', 'market', 1440, 900, False, 'act2-arden-mound-house-market'),
    ('citadel', 'citadel', 1440, 900, False, 'act2-arden-mound-house-citadel'),
    ('keepdoor', 'keepdoor', 1440, 900, False, 'act2-arden-mound-house-keep-door'),
    ('dock', 'dock', 1440, 900, False, 'act2-arden-mound-house-dock'),
    ('front', 'front', 1440, 900, False, 'act2-arden-mound-house-front'),
    ('windmill', 'windmill', 1440, 900, False, 'act2-arden-mound-house-windmill'),
]
# IMG_3646 구도: 영웅이 본관 정문 계단 바로 앞(계단 충돌 앞면 -30.10 + 0.42)에 서서 북쪽(문)을 바라본다
KEEP_DOOR_SHOT = {'pos': (0.0, -29.72), 'yaw': 3.14159}
BEFORE_AFTER = [('citadel', 'act2-arden-mound-grass-citadel.png', 'act2-arden-mound-house-citadel.png'),
                ('overview', 'act2-arden-mound-grass-overview.png', 'act2-arden-mound-house-overview.png'),
                ('market', 'act2-arden-mound-grass-market.png', 'act2-arden-mound-house-market.png')]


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
        except Exception as e:  # 공유 GPU 호스트 간헐 ERR_ABORTED
            last = e
            time.sleep(2.0)
    raise last


def wait_ready(pg, timeout_s=300):
    pg.wait_for_function("() => window.__ARDEN__ && window.__ARDEN__.ready === true", timeout=timeout_s * 1000)


def run_shots(pw, base, wanted, out):
    for sid, cam, w, h, mobile, fname in SHOTS:
        if wanted and sid not in wanted:
            continue
        bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1,
                             user_agent=MOBILE_UA if mobile else DESKTOP_UA, has_touch=mobile)
        pg = ctx.new_page()
        attach(pg, bucket)
        t0 = time.time()
        goto(pg, f'{base}/{PAGE}?manual=1&clean=1&cam={cam}' + ('&touch=1' if mobile else ''))
        try:
            wait_ready(pg, 300)
        except Exception as e:
            bucket['ready_timeout'] = str(e)[:200]
        ready_s = round(time.time() - t0, 1)
        t1 = time.time()
        if sid == 'keepdoor':
            # IMG_3646 구도: 영웅이 본관 정문 앞에 서고, 남쪽 상공(내성 문루 지봉 너머)에서 문짝·계단·등롱·배너를 한 방에 본다
            pg.evaluate(f"() => window.__ARDEN_TELEPORT__({KEEP_DOOR_SHOT['pos'][0]}, {KEEP_DOOR_SHOT['pos'][1]}, {KEEP_DOOR_SHOT['yaw']})")
            pg.wait_for_timeout(2900)   # 구역 배너(2.6s)가 사라진 뒤 깨끗한 정문 샷
        pg.evaluate("() => { window.__ARDEN_STEP__(2, 0.05); }")
        shot_s = round(time.time() - t1, 1)
        pg.wait_for_timeout(180)
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        info = pg.evaluate("() => window.__ARDEN_INFO__()")
        st = info['stats']
        out['shots'].append({'id': sid, 'path': path, 'ready_s': ready_s, 'shot_s': shot_s, 'size': [w, h],
                             'errors': info['errors'][:6],
                             'stats': {k: st.get(k) for k in ('tris', 'houses', 'burgageLots', 'towers', 'pois', 'glbs', 'glbTris', 'windmills', 'wheatFields')},
                             'render': st.get('render'), 'perf': st.get('perf')})
        for k in ('console', 'pageerrors', 'requestfailed', 'http_errors'):
            out[k].extend([dict(e, shot=sid) if isinstance(e, dict) else f'{sid}: {e}' for e in bucket[k]])
        print('shot', sid, path, 'ready', ready_s, 's · shot', shot_s, 's · tris', st.get('tris'), 'calls', (st.get('render') or {}).get('calls'), 'errors', len(info['errors']), flush=True)
        ctx.close(); br.close()


def run_qa(pw, base, out):
    """데스크톱 1440×900 — 중세도시학 배치·이동·충돌·계단·시점·상호작용·오디오 검증."""
    qa = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        qa['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:260]})
        qa['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), name, '·', str(detail)[:170], flush=True)

    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?manual=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__ARDEN_INFO__()")
    st = info['stats']
    check('ready · 콘솔 0 · pageerror 0 · HTTP 4xx/5xx 0', len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0 and len(bucket['http_errors']) == 0,
          f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])} http {len(bucket['http_errors'])} fail {len(bucket['requestfailed'])}")
    check('중세도시학 데이터 모듈 배선 (Batch 13) — 부르가주 필지 24 (3.3.1 둔턱 회피 재배치)', st.get('urbanismModule') == 'dark_salt_arden_urbanism_data_v1' and st.get('burgageLots') == 24,
          f"{st.get('urbanismModule')} v{st.get('urbanismVersion')} lots {st.get('burgageLots')}")
    check('이중 성벽 탑 24기 (외성 8 · 내성 12 · 내성 망루 4)', st.get('towers') == 24, f"towers {st.get('towers')}")
    check('가옥 40채+ (부르가주 24 + 인필 6 + 포부르 민가·창고·마구간)', st.get('houses', 0) >= 40, f"houses {st.get('houses')}")
    check('포부르 풍차 2기 · 밀밭 3곳 · POI 9+', st.get('windmills') == 2 and st.get('wheatFields') == 3 and st.get('pois', 0) >= 9,
          f"windmills {st.get('windmills')} fields {st.get('wheatFields')} pois {st.get('pois')}")
    check('성능 예산: 드로우콜 150↓ · 삼각형 40만↓ · 텍스처 60MB↓', (st['render']['calls'] <= 150 and st['render']['triangles'] <= 400000 and st['perf']['textureVram']['mb'] <= 60),
          f"calls {st['render']['calls']} tris {st['render']['triangles']} (stat {st['tris']}) tex {st['perf']['textureVram']['mb']}MB geo {st['render']['geometries']}")
    check('GLB NPC 4종 512 다운스케일', st.get('glbs') == 4 and st.get('glbTris', 0) > 50000 and st['perf']['glbTexDownscaled'] >= 4,
          f"glbs {st.get('glbs')} glbTris {st.get('glbTris')} downscaled {st['perf']['glbTexDownscaled']} capMB {st['perf']['glbTexCapMB']}")
    dt = st.get('detail') or {}
    check('2단계 디테일 — 밀 이삭 1000+ · 창문 쿼드 400+ · 인필 6동 · 츠빙거 천막 8 · 화로 8 · 분수 FX',
          dt.get('detailStage') == 2 and dt.get('wheatTufts', 0) >= 1000 and dt.get('windowQuads', 0) >= 400 and dt.get('infillHouses') == 6
          and dt.get('zwingerTents') == 8 and dt.get('zwingerBraziers') == 8 and dt.get('fountainSpray', 0) >= 80 and dt.get('fountainWaterMats') == 2,
          f"stage {dt.get('detailStage')} tufts {dt.get('wheatTufts')} win {dt.get('windowQuads')} infill {dt.get('infillHouses')} tents {dt.get('zwingerTents')} braziers {dt.get('zwingerBraziers')} spray {dt.get('fountainSpray')} mats {dt.get('fountainWaterMats')}")
    check('2단계 조명·소품 — 가로등 16+ · 글로우 포인트 34+ · 빛풀 30+ · 부두 소품', dt.get('lanterns', 0) >= 16 and dt.get('glowPoints', 0) >= 34 and dt.get('lightPools', 0) >= 30 and (dt.get('dockProps') or 0) >= 10,
          f"lanterns {dt.get('lanterns')} glow {dt.get('glowPoints')} pools {dt.get('lightPools')} dock {dt.get('dockProps')}")
    check('안전 구역: 우하단 전투 버튼 0 · 미니맵 표시 · 오버플로 0', info['ui']['combatButtons'] == 0 and info['ui']['minimapVisible'] and info['ui']['minimapSize'][0] >= 90 and info['ui']['scrollW'] <= info['ui']['innerW'],
          f"combat {info['ui']['combatButtons']} minimap {info['ui']['minimapSize']} scrollW {info['ui']['scrollW']}/{info['ui']['innerW']}")
    check('hero 리그 · 클립 로드', info['player']['heroOk'], f"clip {info['player']['heroClip']} head {info['player']['head']}")
    s3 = st.get('stage3') or {}
    check('3단계 GLB 소품 16+ 인스턴스 · 11종 로드 · 절차 폴백 전부 제거', s3.get('glbProps', 0) >= 16 and s3.get('glbPropKeys') == 11 and len(s3.get('fallbackRemaining') or []) == 0,
          f"props {s3.get('glbProps')} keys {s3.get('glbPropKeys')} tris {s3.get('glbPropTris')} fallback {s3.get('fallbackRemaining')}")
    check('3단계 GLB 분수 FX 재앵커 (GLB 분수 + GLSL 잔물결·물줄기)', s3.get('fountainFxAnchor') == 'glb' and dt.get('fountainSpray', 0) >= 80 and dt.get('fountainWaterMats') == 2,
          f"anchor {s3.get('fountainFxAnchor')} spray {dt.get('fountainSpray')} mats {dt.get('fountainWaterMats')}")
    s35 = st.get('stage35') or {}
    npc = s35.get('npcClearance') or {}
    # NPC 충돌 여유: scholar 1.30m(성당 충돌박스 · 노점박스 2.95m) · captain 0.37m(바비칸 탑 기단 옆 — 겹침 아님) · guardL 0.79 · innerGuard 0.71
    check('3.5 보정 — 부두 흰 돛 판(절차 범선) 0 · NPC 4명 소품·충돌 겹침 0 (scholar 이동)',
          s35.get('dockProceduralShips') == 0 and (s35.get('npcClearanceMin') or -1) >= 0.30 and (npc.get('ArdenScholar') or 0) >= 1.0
          and (s35.get('scholar') or {}).get('x') == -8.0 and (s35.get('scholar') or {}).get('z') == 9.2,
          f"ships {s35.get('dockProceduralShips')} scholar {s35.get('scholar')} npc clearance {npc}")
    fp = s35.get('fountainPlinth') or {}
    check('3.5 보정 — 분수 팔각 화강암 기단 2단 · GLSL 잔물결/물줄기 FX 앵커 정합',
          fp.get('tiers') == 2 and fp.get('fxAnchor') == 'glb' and fp.get('fxLowerAbovePlinth') is True and len(fp.get('discs') or []) == 2
          and (fp.get('jet') or {}).get('yUpper', 0) > (fp.get('topY') or 99) and (fp.get('jet') or {}).get('y', 0) > (fp.get('jet') or {}).get('yUpper', 99),
          f"tiers {fp.get('tiers')} bottomY {fp.get('bottomY')} topY {fp.get('topY')} discs {fp.get('discs')} jet {fp.get('jet')}")
    w35 = s35.get('weathering') or {}
    check('3.5 보정 — 성벽 풍화 PBR (비정형 애쉴러 · roughnessMap · 파라펫 그을음 AO 밴드 · 하단 습기 셰이더)',
          w35.get('ashlarRoughnessMap') is True and w35.get('ashlarIrregular') is True and (w35.get('sootBands') or 0) >= 20 and st.get('version') == '3.3.1',
          f"v{st.get('version')} rough {w35.get('ashlarRoughnessMap')} rows {w35.get('ashlarRows')} sootBands {w35.get('sootBands')} damp {w35.get('dampShader')}")
    s33 = st.get('stage33') or {}
    mg = s33.get('moundGrass') or {}
    check('3.3 내성 둔턱 잔디 — 옹벽 전용 재질 mound(잔디·흙 PBR + 월드좌표 블렌드) · 바위 덩어리 rock 유지 · 작은 잔디 포기만(큰 조각·관목 0)',
          st.get('version') == '3.3.1' and mg.get('skirtParts') == 1 and mg.get('rockBoulders') == 12 and mg.get('materialName') == 'arden_citadel_mound_grass'
          and mg.get('shader') == 'arden-mound-grass-v1' and mg.get('mapTex') is True and mg.get('bumpMap') is True and 100 <= (mg.get('tufts') or 0) <= 200 and mg.get('shrubs') == 0,
          f"v{st.get('version')} skirt {mg.get('skirtParts')} boulders {mg.get('rockBoulders')} mat {mg.get('materialName')} shader {mg.get('shader')} tex {mg.get('texMeanRGB')} tufts {mg.get('tufts')}")
    pw = s33.get('pureWhite') or {}
    am = pw.get('ashlarMeanRGB') or [0, 0, 0]
    check('3.3 완전 백색성 — 백회석 화이트 팔레트(평균 휘도 0.57→0.80 · 쿨톤 B≥R) · 얇은 쿨그레이 줄눈(0.042m) · bump/roughnessMap·풍화 유지',
          (pw.get('ashlarLuma') or 0) >= 0.78 and am[2] >= am[0] and pw.get('jointHalfWidthM', 9) <= 0.045 and pw.get('roughnessMap') is True and pw.get('bumpScaleStone', 0) >= 2.4
          and len(pw.get('stoneColor') or []) == 3 and min(pw.get('stoneColor') or [0]) >= 0.99,
          f"ashlar mean {am} luma {pw.get('ashlarLuma')} joint {pw.get('jointColorRGB')} w {pw.get('jointHalfWidthM')} rough {pw.get('roughnessMap')} bump {pw.get('bumpScaleStone')}")
    # ── 3.3.1 회귀 단언: 둔턱 ↔ 주변 주택 겹침 0 (전 둘레 처마 바깥 박스 전수 검사) ──
    mh = st.get('moundHouse') or {}
    check('3.3.1 둔턱 ↕ 주변 주택 겹침 0 — 부르가주+인필 30채 처마 바깥 박스 전수 · 최소 여유 1.5m 이상 (v3.3.0 4채 파묻힘 · 최소 -6.13m → 3.3.1 겹침 0 · +2.19m)',
          mh.get('checked') == 30 and mh.get('overlapCount') == 0 and (mh.get('minClearance') or -1) >= 1.5,
          f"checked {mh.get('checked')} overlap {mh.get('overlapCount')} minClearance {mh.get('minClearance')}m worst {mh.get('worst')}")
    # ── 3.3.1 내성 본관 왕도 대문 ──
    kd = st.get('keepDoor') or {}
    check('3.3.1 내성 본관 왕도 대문 — 백회암 아치 문틀(4.9×6.3 · 열폭 3.3 · 스프링 3.7) · 다크 오크 양여닫이 문짝(징 40발 · 문고리 2) · 계단 2단 · 벽부 등롱 2기 · 통행 충돌',
          kd.get('installed') is True and kd.get('leafCount') == 2 and (kd.get('studs') or 0) >= 30 and kd.get('steps') == 2 and kd.get('lanterns') == 2
          and kd.get('archW') == 3.3 and kd.get('portalW') == 4.9 and kd.get('portalH') == 6.3 and kd.get('springY') == 3.7
          and abs((kd.get('crownY') or 0) - 13.85) < 0.01 and kd.get('collider') is True
          and abs((kd.get('zWall') or 0) + 32.0) < 0.01 and abs((kd.get('zFace') or 0) + 30.93) < 0.01
          and abs((kd.get('stepTopY') or [0, 0])[0] - 8.84) < 0.01 and abs((kd.get('stepTopY') or [0, 0])[1] - 9.18) < 0.01,
          f"installed {kd.get('installed')} archW {kd.get('archW')} portal {kd.get('portalW')}x{kd.get('portalH')} crownY {kd.get('crownY')} leaves {kd.get('leafCount')} studs {kd.get('studs')} steps {kd.get('stepTopY')} lanterns {kd.get('lanterns')} zFace {kd.get('zFace')}")
    kpoi = kd.get('poi') or {}
    check('3.3.1 내성 본관 정문 POI(keepDoor · 왕성 알현실) 등재 — 본관 정면 앞 · POI 11곳',
          kpoi.get('id') == 'keepDoor' and kpoi.get('x') == 0.0 and abs((kpoi.get('z') or 0) + 29.4) < 0.01 and kpoi.get('r') == 3.0 and st.get('pois', 0) >= 11,
          f"poi {kpoi} total {st.get('pois')}")
    # 문 앞 접근 → 계단 충돌로 막힘 + POI 안내 + 상호작용 대사
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, -28.4)")
    pg.keyboard.down('KeyW'); pd = pg.evaluate("() => window.__ARDEN_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    poi_k = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    check('3.3.1 본관 정문 앞 — 계단·문틀 충돌로 통과 불가(계단 앞 -30.11 + 영웅 반지름 0.42 = z ≈ -29.69) · keepDoor POI 활성',
          poi_k == 'keepDoor' and -30.0 < pd['z'] <= -29.5 and pd['y'] > 8.4,
          f"z -28.4 → {pd['z']} y {pd['y']} activePoi {poi_k}")
    pg.keyboard.press('KeyE')
    kdlg = pg.evaluate("() => ({ open: window.__ARDEN_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })")
    check('3.3.1 본관 정문 상호작용 대사 「왕성 알현실 · 준비 중」',
          kdlg['open'] and '알현' in kdlg['text'] and '준비 중' in kdlg['text'], kdlg['name'] + ' / ' + kdlg['text'][:70].replace('\n', ' '))
    # 이후 이동 테스트는 진입 스폰(0,97.5 · yaw π) 기준 → 되돌려 놓는다
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, 97.5, Math.PI)")
    pg.wait_for_timeout(200)

    # ── WASD 이동 : 진입 스폰(바비칸 앞 전초 0, 97.5) 에서 W(북쪽) → 바비칸 아치 통과 ──
    p0 = pg.evaluate("() => window.__ARDEN_SIM__(1, 0.033)")
    pg.keyboard.down('KeyW'); p1 = pg.evaluate("() => window.__ARDEN_SIM__(40, 1/30)"); pg.keyboard.up('KeyW')
    check('WASD 이동 — 바비칸 전초에서 북쪽 전진', p0['z'] > 96 and p1['z'] < 94.0, f"z {p0['z']} → {p1['z']} (clip {pg.evaluate('() => window.__ARDEN_INFO__().player.heroClip')})")
    pg.keyboard.down('KeyW'); p2 = pg.evaluate("() => window.__ARDEN_SIM__(60, 1/30)"); pg.keyboard.up('KeyW')
    check('바비칸 성문 아치 통과 → 남쪽 도개교 위', p2['z'] < 86.5 and p2['z'] > 80.0, f"z {p1['z']} → {p2['z']} zone {pg.evaluate('() => window.__ARDEN_INFO__().player.zone')}")
    pg.keyboard.down('ShiftLeft'); pg.keyboard.down('KeyW'); p3 = pg.evaluate("() => window.__ARDEN_SIM__(90, 1/30)"); pg.keyboard.up('KeyW'); pg.keyboard.up('ShiftLeft')
    check('Shift 질주 — 외성문 → 츠빙거 진입 (city 구역)', p3['z'] < 68 and pg.evaluate("() => window.__ARDEN_INFO__().player.zone") == 'city', f"z {p2['z']} → {p3['z']} zone {pg.evaluate('() => window.__ARDEN_INFO__().player.zone')}")
    pg.keyboard.down('KeyW'); p4 = pg.evaluate("() => window.__ARDEN_SIM__(125, 1/30)"); pg.keyboard.up('KeyW')
    check('내성문 통과 → 대가로(High Street) 진입', p4['z'] < 47, f"z {p3['z']} → {p4['z']}")
    # 부르가주 OBB 충돌 — burgage_08 (8.8, 35.4 · 67도) 정면으로 북진
    pg.evaluate("() => window.__ARDEN_TELEPORT__(10.4, 43.0)")
    pg.keyboard.down('KeyW'); pe = pg.evaluate("() => window.__ARDEN_SIM__(60, 1/30)"); pg.keyboard.up('KeyW')
    check('부르가주 OBB 충돌 — 집 정면 벽에 막힘', pe['z'] > 40.8 and pe['z'] < 42.6, f"z 43.0 → {pe['z']} (전면 벽 41.3 + 제티)")

    # ── 해자 충돌 : 도개교 밖 해자 띠로 진입 불가 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(14.0, 88.0)")
    pg.keyboard.down('KeyW'); pm = pg.evaluate("() => window.__ARDEN_SIM__(60, 1/30)"); pg.keyboard.up('KeyW')
    check('해자 충돌 — 도개교 밖에서 해자 수면 진입 차단', pm['z'] > 81.5, f"z 88 → {pm['z']} (해자 외곽 84)")
    # ── 성벽 고리 충돌 : 츠빙거에서 내성벽 통과 불가 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(22.0, 59.0)")
    pg.keyboard.down('KeyW'); pw1 = pg.evaluate("() => window.__ARDEN_SIM__(60, 1/30)"); pg.keyboard.up('KeyW')
    check('내성벽 고리 충돌 — 츠빙거에서 성문 밖 벽 통과 불가', pw1['z'] > 46.0, f"z 59 → {pw1['z']}")
    # ── 내성 계단 : 남문(0,-11) → W 로 계단 상승 → 내성 구역 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, -10.8)")
    pg.keyboard.down('KeyW'); ps = pg.evaluate("() => window.__ARDEN_SIM__(110, 1/30)"); pg.keyboard.up('KeyW')
    zinfo = pg.evaluate("() => window.__ARDEN_INFO__().player")
    check('내성 석조 계단 상승 — 지면 +8.0m↑ · citadel 구역', ps['y'] > 8.0 and ps['z'] < -17.5 and zinfo['zone'] == 'citadel',
          f"z -10.8 → {ps['z']} y {ps['y']} zone {zinfo['zone']}")

    # ── 상호작용 : 바비칸 경비병 / 광장 분수 ──
    pg.evaluate("() => window.__ARDEN_TELEPORT__(2.2, 86.4)"); pg.evaluate("() => window.__ARDEN_SIM__(3, 0.033)")
    poi = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    check('바비칸 성문 경비병 POI 감지', poi == 'gate', f"activePoi {poi}")
    pg.keyboard.press('KeyE')
    dlg = pg.evaluate("() => ({ open: window.__ARDEN_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })")
    check('경비병 대사 「성문 통제」', dlg['open'] and '통제' in dlg['text'], dlg['name'] + ' / ' + dlg['text'][:56].replace('\n', ' '))
    pg.evaluate("() => window.__ARDEN_TELEPORT__(3.4, 8.0)"); pg.evaluate("() => window.__ARDEN_SIM__(3, 0.033)")
    poi2 = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    check('중앙 시장 광장 분수 POI', poi2 == 'fountain', f"activePoi {poi2}")

    # ── 카메라 360° 드래그 · 3뷰 순환 · 프리셋 API ──
    v0 = pg.evaluate("() => window.__ARDEN_VIEW__()")
    pg.mouse.move(760, 470); pg.mouse.down(); pg.mouse.move(930, 492, steps=6); pg.mouse.up()
    pg.evaluate("() => window.__ARDEN_STEP__(1, 0.016)")
    v1 = pg.evaluate("() => window.__ARDEN_VIEW__()")
    check('카메라 드래그 360° 회전', abs(v1['yaw'] - v0['yaw']) > 0.3 and abs(v1['pitch'] - v0['pitch']) > 0.01, f"yaw {v0['yaw']} → {v1['yaw']} pitch {v0['pitch']} → {v1['pitch']}")
    pg.click('#btnCam'); c1 = pg.evaluate("() => window.__ARDEN_INFO__().camera.view")
    pg.click('#btnCam'); c2 = pg.evaluate("() => window.__ARDEN_INFO__().camera.view")
    lab = pg.evaluate("() => document.getElementById('camState').textContent")
    check('시점 3뷰 순환 버튼', c1 != c2 and lab.endswith('/3'), f"views → {c1} → {c2} label {lab}")
    pr = pg.evaluate("() => ({ a: window.__ARDEN_SET_CAM__('street'), g: window.__ARDEN_SET_CAM__('game'), o: window.__ARDEN_SET_CAM__('overview') })")
    check('프리셋 API street / game / overview', pr['a'] == 'preset:street' and pr['g'] == 'game' and pr['o'] == 'preset:overview', str(pr))
    pg.evaluate("() => window.__ARDEN_SET_CAM__('game')")

    # ── 미니맵 → 전체 지도 ──
    pg.click('#minimapBtn'); mopen = pg.evaluate("() => document.getElementById('fullMap').classList.contains('show')")
    mm = pg.evaluate("() => { const c=document.getElementById('fullMapCanvas'); const x=c.getContext('2d').getImageData(320,320,1,1).data; return [x[0],x[1],x[2],x[3]]; }")
    pg.click('#fullMap'); mclosed = pg.evaluate("() => !document.getElementById('fullMap').classList.contains('show')")
    check('미니맵 → 전체 지도(원형 도시) 열기/닫기', mopen and mclosed and not (mm[0] == 0 and mm[1] == 0 and mm[2] == 0), f"open {mopen} close {mclosed} centerRGBA {mm}")

    # ── BGM (제스처 후 AudioContext running · 마디 스케줄) ──
    pg.click('#btnBgm'); pg.click('#btnBgm')
    pg.keyboard.press('KeyW'); pg.keyboard.press('KeyS')
    pg.wait_for_timeout(2200)
    au = pg.evaluate("() => window.__ARDEN_AUDIO__ ? window.__ARDEN_AUDIO__.getState() : null")
    check('BGM 프로시저럴 Web Audio — running · 마디/음 발행', bool(au) and au.get('ctxState') == 'running' and au.get('bars', 0) > 0 and au.get('notes', 0) > 0,
          f"state {au.get('ctxState') if au else None} bars {au.get('bars') if au else 0} notes {au.get('notes') if au else 0} zone {au.get('zone') if au else None}")
    # 내성 구역 → BGM inner 크로스페이드
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, -30)"); pg.evaluate("() => window.__ARDEN_SIM__(3, 0.033)")
    au2 = pg.evaluate("() => window.__ARDEN_AUDIO__.getState()")
    check('내성 구역 전환 → BGM inner 크로스페이드', pg.evaluate("() => window.__ARDEN_INFO__().player.zone") == 'citadel' and au2.get('zone') == 'inner', f"zone {pg.evaluate('() => window.__ARDEN_INFO__().player.zone')} audio {au2.get('zone')}")

    info3 = pg.evaluate("() => window.__ARDEN_INFO__()")
    check('최종 콘솔·페이지 오류 0', len(info3['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0,
          f"err {len(info3['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    out['qa'] = qa
    out['console'].extend(bucket['console']); out['pageerrors'].extend(bucket['pageerrors'])
    out['requestfailed'].extend(bucket['requestfailed']); out['http_errors'].extend(bucket['http_errors'])
    ctx.close(); br.close()


def run_mobile_qa(pw, base, out):
    """모바일 844×390 — ready · 오류 0 · 오버플로 0 · HUD/조이스틱."""
    m = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        m['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:220]})
        m['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), '[mobile]', name, '·', str(detail)[:150], flush=True)
    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=MOBILE_UA, has_touch=True)
    pg = ctx.new_page(); attach(pg, bucket)
    goto(pg, f'{base}/{PAGE}?touch=1')
    wait_ready(pg, 300)
    info = pg.evaluate("() => window.__ARDEN_INFO__()")
    ui = info['ui']
    check('ready · 콘솔 0 · pageerror 0', info['ready'] and len(info['errors']) == 0 and len(bucket['console']) == 0 and len(bucket['pageerrors']) == 0, f"err {len(info['errors'])} console {len(bucket['console'])} page {len(bucket['pageerrors'])}")
    check('오버플로 0 · HUD 안전 구역', ui['scrollW'] <= ui['innerW'] and ui['combatButtons'] == 0 and ui['minimapVisible'], f"scrollW {ui['scrollW']} innerW {ui['innerW']} minimap {ui['minimapSize']} combat {ui['combatButtons']}")
    joy = pg.evaluate("() => document.getElementById('joyZone').classList.contains('on')")
    check('모바일 조이스틱 표시 · hero 리그 로드', joy and info['player']['heroOk'], f"joy {joy} hero {info['player']['heroOk']} clip {info['player']['heroClip']}")
    out['mobile'] = m
    out['console'].extend([dict(e, shot='mobile') if isinstance(e, dict) else f'mobile: {e}' for e in bucket['console']])
    out['pageerrors'].extend([f'mobile: {e}' for e in bucket['pageerrors']])
    out['http_errors'].extend([f'mobile: {e}' for e in bucket['http_errors']])
    ctx.close(); br.close()


def build_before_after():
    """3.3.0(before, act2-arden-mound-grass-*) ↔ 3.3.1(after, act2-arden-mound-house-*) 비교 시트 → downloads/act2-arden-mound-house-before-after.png"""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('before-after sheet skipped: PIL missing', e); return None
    cw, ch, pad, head, lab = 720, 450, 16, 56, 46
    cols = len(BEFORE_AFTER)
    W = pad + cols * (cw + pad); H = head + 2 * (lab + ch + pad) + 8
    sheet = Image.new('RGB', (W, H), (20, 18, 16)); d = ImageDraw.Draw(sheet)
    def font(sz, bold=True):
        for fp in ('/workspace/.fonts/NanumGothic-Bold.ttf' if bold else '/workspace/.fonts/NanumGothic-Regular.ttf',
                   '/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf'):
            try: return ImageFont.truetype(fp, sz)
            except Exception: pass
        return ImageFont.load_default()
    f_head, f_lab, f_col = font(28), font(20), font(18, False)
    d.text((pad, 12), '아덴성 내성 둔턱·주변 집 겹침 수정  |  v3.3.0 (before)  →  v3.3.1 (after)', font=f_head, fill=(255, 236, 200))
    rows = [('BEFORE  v3.3.0  ·  둔턱 좌우 집 4채 파묻힘 (최소 -6.13m)', 1, (255, 150, 130)),
            ('AFTER   v3.3.1  ·  둔턱↔주택 겹침 0 · 최소 여유 +2.19m', 2, (150, 255, 170))]
    names = {'citadel': 'citadel · 내성 성채', 'overview': 'overview · 항공 전체', 'market': 'market · 시장 광장'}
    for ri, (label, col, color) in enumerate(rows):
        y0 = head + ri * (lab + ch + pad)
        d.text((pad, y0 + 10), label, font=f_lab, fill=color)
        for ci, (cid, bfn, afn) in enumerate(BEFORE_AFTER):
            fp = f'{DOWNLOADS}/{bfn if col == 1 else afn}'
            x0 = pad + ci * (cw + pad); y1 = y0 + lab
            d.rectangle((x0, y1, x0 + cw, y1 + ch), outline=(70, 64, 56))
            if os.path.exists(fp):
                im = Image.open(fp).convert('RGB')
                if im.size != (cw, ch): im = im.resize((cw, ch), Image.LANCZOS)
                sheet.paste(im, (x0, y1))
            else:
                d.text((x0 + 12, y1 + 12), 'missing: ' + os.path.basename(fp), font=f_col, fill=(220, 90, 90))
            d.rectangle((x0 + 6, y1 + 6, x0 + 6 + 200, y1 + 30), fill=(0, 0, 0))
            d.text((x0 + 12, y1 + 8), names.get(cid, cid), font=f_col, fill=(240, 230, 210))
    outp = f'{DOWNLOADS}/act2-arden-mound-house-before-after.png'
    sheet.save(outp); print('before-after sheet', outp, sheet.size, flush=True)
    return outp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--probe', default='/workspace/work/arden_outer_city_probe.json')
    ap.add_argument('--shots', default='')
    ap.add_argument('--qa-only', action='store_true')
    ap.add_argument('--no-qa', action='store_true')
    ap.add_argument('--no-shots', action='store_true')
    args = ap.parse_args()
    wanted = [s for s in args.shots.split(',') if s]

    srv, port = start_server(args.root)
    base = f'http://127.0.0.1:{port}'
    out = {'base': base, 'shots': [], 'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': [], 'qa': None, 'mobile': None}
    with sync_playwright() as pw:
        if not args.no_shots and not args.qa_only:
            run_shots(pw, base, wanted, out)
            if not wanted or any(s[0] in wanted for s in SHOTS):
                build_before_after()
        if not args.no_qa:
            run_qa(pw, base, out)
        if not args.no_qa:
            run_mobile_qa(pw, base, out)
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
