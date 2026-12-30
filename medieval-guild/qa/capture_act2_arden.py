#!/usr/bin/env python3
"""act2_arden.html — 《다크 솔트》 2막 아덴성 외곽 대도시 3.6.0 캡처 + QA (2026-12-30).
  3.6.0 = @MUSE Batch 31 10종 실배치(광장·내성·포부르 · 걸이 꽃바구니 벽부 · solid proxy 9종) + DOT 04:30 P0/P1 외성 보완
          (외성 강 (114,0) 지면 -3.5m 물속 통과 차단 · 분수 fallback 물판 1.40m ↔ 기단 상단 1.57m 매몰 수정 · Batch 30 소품 13·수목 35 solid proxy(줄기/수관 분리 · 아치 개구부 유지) ·
           Batch 30 전멸 시 degraded 상태 · dispose Set 기반 1회 해제). 신규 단언: 강 경계·분수 fallback · B30/B31 충돌체 · dispose(1회) · 주입 QA(분수 실패 / B30 전멸).
  3.5.1 = 왕실 고급 문장 깃발 교체 — 512×768 알파 컷아웃 절차 캔버스(딥 로열 블루 벨벳 다마스크 · 이중 앤티크 골드 브로케이드 보더 · 제비꼬리 + 금술 프린지·태슬 ·
          4분할 고딕 방패[아주르 백합 3 / 궬 람판트 사자] + 음영 골드 고딕 왕관·보석 4 + 등불 불꽃 피니얼 + 황금 월계수 화환 + 아칸서스 만틀링 + 모토 리본 LUX IN TENEBRIS)
          · 8×9 세그먼트 천 19기 + 버텍스 셰이더 바람 물결(arden-banner-cloth-v1 · uBannerTime) · 다크 오크 깃대 + 황금 크로스바 + 금빛 창끝/보석 피니얼.
  산출(3.5.1 신규): act2-arden-banner-heraldry-gate.png · act2-arden-banner-heraldry-front.png · act2-arden-banner-heraldry-crest.png(문장 텍스처 단독) · act2-arden-banner-heraldry-keep.png · act2-arden-banner-heraldry-before-after.png
  3.4.1 = 아덴 대성당 정문 포탈 — 첨두(고딕) 아치 문틀·아치볼트·기둥·다크 오크 양여닫이 문짝(징 40발·문고리 2)·장미 메달리온·계단 2단·벽부 등롱 2기·POI cathedralDoor → act2_cathedral.html 실제 이동.
  3.4.0 = 성벽 순찰로(allure) 석재 계단 4곳(외성 2 · 내성 2) + 성벽 위 도보 높이장/충돌 + 내성 본관 왕도 대문(keepDoor) → act2_throne_room.html 포탈.
  3.3.1 = 내성 둔턱·주변 집 파묻힘 수정(부르가주 24 + 인필 6, 둔턱 기슭 밖 여유 ≥2.19m) + 내성 본관 왕도 대문(아치 문틀·다크 오크 양여닫이·징·문고리·문장·계단 2단·등롱 2기·POI keepDoor).

  python3 qa/capture_act2_arden.py                (medieval-guild 폴더에서)
  python3 qa/capture_act2_arden.py --shots overview,street
  python3 qa/capture_act2_arden.py --qa-only

산출(기본 → /workspace/downloads, 이전 기준선 act2-arden-mound-grass-* · wall-stairs-* 는 덮지 않고 보존):
  act2-arden-cathedral-door.png          3.4.1 영웅이 대성당 정문 앞에 선 근접 샷 (첨두 아치 문틀 · 다크 오크 문짝 · 장미 메달리온 · 계단 · 등롱)
  act2-arden-wall-stairs-outer.png       3.4.0 외성벽 계단(남문 뒤 동측 츠빙거 · 28.6°→45.4°)
  act2-arden-wall-stairs-inner.png       3.4.0 내성벽 계단(서쪽 빈 통로 끝 · 279.4°→261.0°)
  act2-arden-wall-stairs-walkway-view.png 3.4.0 영웅이 외성벽 상단 순찰로에 서서 성안을 내려다보는 전경(게임 카메라)
  act2-arden-wall-stairs-overview.png    3.4.0 항공 위치 샷(성벽 계단 4곳)
  act2-arden-wall-stairs-sheet.png       3.4.0 4컷 시트(외성 계단 · 내성 계단 · 성벽 위 순찰로 전경 · 항공 위치)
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
import argparse, functools, http.server, json, math, os, socketserver, threading, time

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
    # 3.4.0 성벽 순찰로 계단 4컷 (외성 계단 · 내성 계단 · 성벽 위 순찰로 전경 · 항공 위치)
    ('wallstair_outer', 'wallstair_outer', 1440, 900, False, 'act2-arden-wall-stairs-outer'),
    ('wallstair_inner', 'wallstair_inner', 1440, 900, False, 'act2-arden-wall-stairs-inner'),
    ('wallstair_walkway', 'game', 1440, 900, False, 'act2-arden-wall-stairs-walkway-view'),
    ('wallstair_overview', 'stairs_aerial', 1440, 900, False, 'act2-arden-wall-stairs-overview'),
    # 3.4.1 대성당 정문 포탈 — 영웅이 문 앞에 선 근접 샷
    ('cathedraldoor', 'cathedraldoor', 1440, 900, False, 'act2-arden-cathedral-door'),
    # 3.5.1 왕실 고급 문장 깃발 — 바비칸 성문(IMG_3648 구도) · 문장 클로즈업(+텍스처 단독 저장) · 정면 전경 · 천수각 대형 배너
    ('bannergate', 'banner_gate', 1440, 900, False, 'act2-arden-banner-heraldry-gate'),
    ('bannercrest', 'banner_close', 1440, 900, False, 'act2-arden-banner-heraldry-crest'),
    ('bannerfront', 'front', 1440, 900, False, 'act2-arden-banner-heraldry-front'),
    ('bannerkeep', 'banner_keep', 1440, 900, False, 'act2-arden-banner-heraldry-keep'),
]
BANNER_BEFORE_DIR = '/workspace/work/_flag_before'
BANNER_BEFORE_PHOTO = '/workspace/attachments/2026-12-30/IMG_3648-9a786225ec9b4637a46788ddb223f69a.jpg'
# 3.4.0 성벽 위 순찰로 전경 컷: 영웅이 외성 동측 계단 꼭대기에서 이어진 순찰로(θ 40.5° · r 67.7 · y 10.25)에 서서 성안을 내려다본다
WALL_WALKWAY_SHOT = {'x': 43.95, 'z': 51.49, 'yaw': 3.85, 'camYaw': 0.707, 'camPitch': 0.55, 'camDist': 18.0}
WALL_STAIR_SHEET = [
    ('act2-arden-wall-stairs-outer.png', '① 외성벽 계단 · 남문 뒤 동측 츠빙거 (28.6°→45.4° · 36단 · 27.0°)'),
    ('act2-arden-wall-stairs-inner.png', '② 내성벽 계단 · 서쪽 빈 통로 끝 (279.4°→261.0° · 40단 · 43.7°)'),
    ('act2-arden-wall-stairs-walkway-view.png', '③ 성벽 위 순찰로 전경 — 영웅이 외성벽 상단에서 성안을 내려다봄'),
    ('act2-arden-wall-stairs-overview.png', '④ 항공 위치 — 성벽 순찰로 계단 4곳 (외성 2 · 내성 2)'),
]
# ── 3.4.0 성벽 계단 도보 검증용 스티어링 JS (계단 중심선을 접선 방향으로 따라 올라 순찰로까지 보행) ──
CLIMB_STEER_JS = """([thB, thT, sign, topY, walkR, sub, dt]) => {
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (let i = 0; i < sub; i++) {
    const p = window.__ARDEN_INFO__().player;
    const th = Math.atan2(p.x, p.z), r = Math.hypot(p.x, p.z);
    const past = sign > 0 ? wrap(th - thT) : wrap(thT - th);
    let yaw;
    if (past <= 0 && p.y < topY - 0.45) yaw = sign > 0 ? th - Math.PI / 2 : th + Math.PI / 2;   // 계단 접선(오르막)
    else if (r < walkR - 0.30) yaw = th + Math.PI;                                                // 꼭대기 → 바깥(순찰로)으로
    else yaw = sign > 0 ? th - Math.PI / 2 : th + Math.PI / 2;                                    // 순찰로 접선
    window.__ARDEN_LOOK__(yaw);
    window.__ARDEN_SIM__(1, dt);
  }
  const p = window.__ARDEN_INFO__().player, r = Math.hypot(p.x, p.z);
  return { x: p.x, z: p.z, y: p.y, r: +r.toFixed(2), thDeg: +(((Math.atan2(p.x, p.z) * 180 / Math.PI) % 360 + 360) % 360).toFixed(2), zone: p.zone };
}"""
WALKWAY_WALK_JS = """([sign, sub, dt]) => {
  for (let i = 0; i < sub; i++) {
    const p = window.__ARDEN_INFO__().player;
    const th = Math.atan2(p.x, p.z);
    window.__ARDEN_LOOK__(sign > 0 ? th + Math.PI / 2 : th - Math.PI / 2);   // 순찰로를 반대 방향(길게 뻗은 쪽)으로 걷는다
    window.__ARDEN_SIM__(1, dt);
  }
  const p = window.__ARDEN_INFO__().player, r = Math.hypot(p.x, p.z);
  return { x: p.x, z: p.z, y: p.y, r: +r.toFixed(2), thDeg: +(((Math.atan2(p.x, p.z) * 180 / Math.PI) % 360 + 360) % 360).toFixed(2) };
}"""
PUSH_JS = """([yaw, sub, dt]) => {
  window.__ARDEN_LOOK__(yaw);
  for (let i = 0; i < sub; i++) window.__ARDEN_SIM__(1, dt);
  const p = window.__ARDEN_INFO__().player, r = Math.hypot(p.x, p.z);
  return { x: p.x, z: p.z, y: p.y, r: +r.toFixed(2), thDeg: +(((Math.atan2(p.x, p.z) * 180 / Math.PI) % 360 + 360) % 360).toFixed(2) };
}"""


def _wrap_pi(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


# IMG_3646 구도: 영웅이 본관 정문 계단 바로 앞(계단 충돌 앞면 -30.10 + 0.42)에 서서 북쪽(문)을 바라본다
KEEP_DOOR_SHOT = {'pos': (0.0, -29.72), 'yaw': 3.14159}
# 3.4.1 대성당 정문 샷: 영웅이 계단 충돌 앞면(-8.06 · 계단 앞 -8.50 + 영웅 반지름 0.42)에 서서 서쪽(정문)을 바라본다
CATHEDRAL_DOOR_SHOT = {'pos': (-8.06, 6.0), 'yaw': -1.5708}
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
    # 3.4.0: 왕도 대문 포탈의 HEAD 존재 확인(act2_throne_room.html 미배포 시 404)은 기대된 탐침 — 콘솔/HTTP 오류 집계에서 따로 센다
    def _is_portal_probe(url):
        return 'act2_throne_room.html' in url
    def _console(m):
        if m.type != 'error':
            return
        loc = ((m.location or {}).get('url') or '')
        if _is_portal_probe(loc) and '404' in m.text:
            bucket['portal_probe_404'] = bucket.get('portal_probe_404', 0) + 1
            return
        bucket['console'].append({'type': m.type, 'text': m.text[:500]})
    def _response(r):
        if r.status < 400:
            return
        if r.request.method == 'HEAD' and _is_portal_probe(r.url):
            bucket['portal_probe_404'] = bucket.get('portal_probe_404', 0) + 1
            return
        bucket['http_errors'].append(str(r.status) + ' ' + r.url[:300])
    pg.on('console', _console)
    pg.on('pageerror', lambda e: bucket['pageerrors'].append(str(e)[:800]))
    pg.on('requestfailed', lambda r: bucket['requestfailed'].append(r.url[:300] + ' ' + str(r.failure or '')))
    pg.on('response', _response)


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
        if sid == 'wallstair_walkway':
            # 3.4.0: 영웅이 외성 동측 계단 꼭대기에서 이어진 순찰로에 서서 성안을 내려다본다 (게임 카메라 — 해자 바깥 상공에서 성안 쪽으로)
            W = WALL_WALKWAY_SHOT
            pg.evaluate(f"() => window.__ARDEN_TELEPORT__({W['x']}, {W['z']}, {W['yaw']})")
            pg.evaluate(f"() => window.__ARDEN_LOOK__({W['camYaw']}, {W['camPitch']}, {W['camDist']})")
            pg.evaluate("() => window.__ARDEN_SIM__(70, 1/30)")   # 카메라 추적(tx/ty/tz) 안정화
            pg.wait_for_timeout(2900)   # 구역 배너 소거
        if sid in ('wallstair_outer', 'wallstair_inner'):
            pg.wait_for_timeout(2900)   # 구역 배너(2.6s) 소거 뒤 깨끗한 샷
        if sid == 'cathedraldoor':
            # 3.4.1: 영웅이 대성당 정문 계단 앞에 서고, 동쪽 광장 상공에서 정문을 정면으로 본다
            pg.evaluate(f"() => window.__ARDEN_TELEPORT__({CATHEDRAL_DOOR_SHOT['pos'][0]}, {CATHEDRAL_DOOR_SHOT['pos'][1]}, {CATHEDRAL_DOOR_SHOT['yaw']})")
            pg.wait_for_timeout(2900)   # 구역 배너(2.6s) 소거 뒤 깨끗한 샷
        pg.evaluate("() => { window.__ARDEN_STEP__(2, 0.05); }")
        shot_s = round(time.time() - t1, 1)
        pg.wait_for_timeout(180)
        path = f'{DOWNLOADS}/{fname}.png'
        pg.screenshot(path=path, timeout=240000)
        if sid == 'bannercrest':
            # 3.5.1: 왕실 문장 텍스처(512×768) 단독 클로즈업 PNG 추출
            try:
                du = pg.evaluate("() => { const w = window.__ARDEN_WORLD__; const t = w && w.mats && w.mats.banner && w.mats.banner.map; return t && t.image && t.image.toDataURL ? t.image.toDataURL('image/png') : null; }")
                if du:
                    import base64 as _b64
                    open(f'{DOWNLOADS}/act2-arden-banner-heraldry-crest-texture.png', 'wb').write(_b64.b64decode(du.split(',', 1)[1]))
                    print('banner crest texture saved', flush=True)
            except Exception as e:
                print('crest texture extract failed', e, flush=True)
        info = pg.evaluate("() => window.__ARDEN_INFO__()")
        st = info['stats']
        markers = None
        if sid == 'wallstair_overview':
            # 3.4.0: 계단 4곳의 화면 좌표를 카메라 투영으로 뽑아 시트에 번호 마커를 찍는다
            markers = pg.evaluate("""() => {
              const cam = window.__ARDEN_CAMERA__, T = window.__ARDEN_THREE__;
              cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
              const stairs = window.__ARDEN_INFO__().stats.stage34.wallStairs.stairs;
              return stairs.map((s) => {
                const tm = ((s.thBottomDeg + s.thTopDeg) / 2) * Math.PI / 180;
                const p = new T.Vector3(Math.sin(tm) * s.rCenter, s.topY * 0.55, Math.cos(tm) * s.rCenter).project(cam);
                return { id: s.id, x: Math.round((p.x * 0.5 + 0.5) * innerWidth), y: Math.round((-p.y * 0.5 + 0.5) * innerHeight), front: p.z < 1 && isFinite(p.x) && isFinite(p.y) };
              });
            }""")
        shot = {'id': sid, 'path': path, 'ready_s': ready_s, 'shot_s': shot_s, 'size': [w, h],
                'errors': info['errors'][:6],
                'stats': {k: st.get(k) for k in ('tris', 'houses', 'burgageLots', 'towers', 'pois', 'glbs', 'glbTris', 'windmills', 'wheatFields')},
                'render': st.get('render'), 'perf': st.get('perf')}
        if markers:
            shot['markers'] = markers
        out['shots'].append(shot)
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
    check('포부르 풍차 2기 · 밀밭 3곳 · POI 12곳 (랜드마크 11 + 대성당 정문 포탈)', st.get('windmills') == 2 and st.get('wheatFields') == 3 and st.get('pois', 0) == 12,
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
          w35.get('ashlarRoughnessMap') is True and w35.get('ashlarIrregular') is True and (w35.get('sootBands') or 0) >= 20 and st.get('version') == '3.6.0',
          f"v{st.get('version')} rough {w35.get('ashlarRoughnessMap')} rows {w35.get('ashlarRows')} sootBands {w35.get('sootBands')} damp {w35.get('dampShader')}")
    s33 = st.get('stage33') or {}
    mg = s33.get('moundGrass') or {}
    check('3.3 내성 둔턱 잔디 — 옹벽 전용 재질 mound(잔디·흙 PBR + 월드좌표 블렌드) · 바위 덩어리 rock 유지 · 작은 잔디 포기만(큰 조각·관목 0)',
          st.get('version') == '3.6.0' and mg.get('skirtParts') == 1 and mg.get('rockBoulders') == 12 and mg.get('materialName') == 'arden_citadel_mound_grass'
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
    check('3.3.1 내성 본관 정문 POI(keepDoor · 왕성 알현실) 등재 — 본관 정면 앞 · POI 12곳(랜드마크 11 + 대성당 정문)',
          kpoi.get('id') == 'keepDoor' and kpoi.get('x') == 0.0 and abs((kpoi.get('z') or 0) + 29.4) < 0.01 and kpoi.get('r') == 3.0 and st.get('pois') == 12,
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

    # ── 3.4.0 내성 본관 왕도 대문 → act2_throne_room.html 포탈 ──
    kp = pg.evaluate("() => window.__ARDEN_INFO__().poiPrompt")
    check('3.4.0 왕도 대문 포탈 — 1차 [E] 확인 대사 뒤 프롬프트 전환(「왕성 알현실로 들어가기 · 이동」)',
          kp.get('show') is True and '알현' in (kp.get('name') or '') and kp.get('hint') == '이동',
          f"prompt show {kp.get('show')} name {kp.get('name')} hint {kp.get('hint')}")
    pg.keyboard.press('KeyE')   # 2차 [E] → usePortal — 스토리 영수증 전에는 잠금(DOT 04:30 P0)
    pg.wait_for_timeout(1200)
    ps_lock = pg.evaluate("() => window.__ARDEN_PORTAL_STATE__()")
    dlg2 = pg.evaluate("() => ({ open: window.__ARDEN_INFO__().dialogOpen, text: document.getElementById('dlgText').textContent })")
    check('3.4.0 [DOT P0] 왕도 대문 — 공주 명령서·서임 영수증 전 잠금(HEAD 아님 · 이동 0)',
          'act2_throne_room' not in pg.url and ps_lock.get('used') == 0 and ps_lock.get('locked') == 'act2_throne_room.html' and ps_lock.get('blockedCount', 0) >= 1
          and dlg2['open'] and ('명령서' in dlg2['text'] or '서임' in dlg2['text']),
          f"url {pg.url.split('/')[-1][:40]} locked {ps_lock.get('locked')} used {ps_lock.get('used')} blocked {ps_lock.get('blockedCount')} dlg {dlg2['text'][:60]}")
    # 잠금 대화 타이머 정리 → 스토리 영수증(공주 명령서 + 서임) 부여 → 재시도 → 실제 이동
    pg.wait_for_timeout(4000)
    pg.evaluate("() => { window.__ARDEN_STORY__.reset(); window.__ARDEN_STORY__.grant('princessOrder'); window.__ARDEN_STORY__.grant('sealReceipt'); }")
    pg.evaluate("() => window.__ARDEN_TELEPORT__(0, -28.4)")
    pg.keyboard.down('KeyW'); pg.evaluate("() => window.__ARDEN_SIM__(45, 1/30)"); pg.keyboard.up('KeyW')
    pg.keyboard.press('KeyE')
    pg.keyboard.press('KeyE')
    pg.wait_for_timeout(1700)
    if 'act2_throne_room' in pg.url:
        check('3.4.0 [DOT P0] 왕도 대문 — 명령서·서임 영수증 후 2차 [E] → act2_throne_room.html 실제 이동', True, f"navigated → {pg.url.split('/')[-1][:60]}")
        goto(pg, f'{base}/{PAGE}?manual=1'); wait_ready(pg, 300)
    else:
        ps = pg.evaluate("() => window.__ARDEN_PORTAL_STATE__()")
        check('3.4.0 [DOT P0] 왕도 대문 — 영수증 후 2차 [E] → act2_throne_room.html 실제 이동(HEAD 200)', False,
              f"url {pg.url.split('/')[-1][:50]} state {ps}")

    # ── 3.4.1 아덴 대성당 정문 → act2_cathedral.html 포탈 ──
    cdd = st.get('cathedralDoor') or {}
    check('3.4.1 아덴 대성당 정문 — 첨두 아치 문틀(5.0×7.7 · 개구부 2.4 · 스프링 3.5 · 정점 6.03) · 아치볼트 띠 0.36 · 기둥 2 · 다크 오크 양여닫이 문짝(경첩 띠 6 · 징 40발 · 문고리 2) · 계단 2단(상면 0.79/1.13 · 앞 끝 -8.50) · 장미 메달리온 · 등롱 2 · 통행 충돌',
          cdd.get('installed') is True and cdd.get('pointedArch') is True and cdd.get('leafCount') == 2 and cdd.get('bands') == 6
          and (cdd.get('studs') or 0) == 40 and cdd.get('knockers') == 2 and cdd.get('columns') == 2 and cdd.get('steps') == 2
          and cdd.get('lanterns') == 2 and cdd.get('collider') is True
          and cdd.get('portalW') == 5.0 and cdd.get('portalH') == 7.7 and cdd.get('archW') == 2.4 and cdd.get('springY') == 3.5
          and abs((cdd.get('apexY') or 0) - 6.03) < 0.01 and abs((cdd.get('springAbsY') or 0) - 3.95) < 0.01
          and abs((cdd.get('xWall') or 0) + 9.8) < 0.01 and abs((cdd.get('xFrame') or 0) + 9.3) < 0.01
          and abs((cdd.get('stepTopY') or [0, 0])[0] - 0.79) < 0.01 and abs((cdd.get('stepTopY') or [0, 0])[1] - 1.13) < 0.01
          and abs((cdd.get('stepFrontX') or 0) + 8.5) < 0.01 and (cdd.get('roseMedallion') or {}).get('r') == 0.56,
          f"installed {cdd.get('installed')} archW {cdd.get('archW')} portal {cdd.get('portalW')}x{cdd.get('portalH')} apex {cdd.get('apexY')} leaves {cdd.get('leafCount')} studs {cdd.get('studs')} bands {cdd.get('bands')} steps {cdd.get('stepTopY')} front {cdd.get('stepFrontX')} lanterns {cdd.get('lanterns')} rose {cdd.get('roseMedallion')}")
    cpoi = cdd.get('poi') or {}
    check('3.4.1 대성당 정문 POI(cathedralDoor · 아덴 대성당 문) 등재 — 문 앞(-8.0, 6.0 · r 1.5) · portal act2_cathedral.html · 「대성당으로 들어가기」 · POI 12곳',
          cpoi.get('id') == 'cathedralDoor' and cpoi.get('x') == -8.0 and abs((cpoi.get('z') or 0) - 6.0) < 0.01 and cpoi.get('r') == 1.5
          and cpoi.get('portal') == 'act2_cathedral.html' and cpoi.get('portalLabel') == '대성당으로 들어가기' and st.get('pois') == 12,
          f"poi {cpoi} total {st.get('pois')}")
    # 문 앞 접근 — 광장(-6.0, 6.0)에서 서쪽(W · cam.yaw π/2)으로 걸어 계단 충돌 앞(x ≈ -8.06)에 정지 · cathedralDoor POI 활성
    pg.evaluate("() => window.__ARDEN_LOOK__(Math.PI / 2, 0.52, 13.5)")
    pg.evaluate("() => window.__ARDEN_TELEPORT__(-6.0, 6.0)")
    pg.evaluate("() => window.__ARDEN_SIM__(1, 1/30)")
    poi_c0 = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    pg.keyboard.down('KeyW'); cdt = pg.evaluate("() => window.__ARDEN_SIM__(90, 1/60)"); pg.keyboard.up('KeyW')
    poi_c = pg.evaluate("() => window.__ARDEN_INFO__().activePoi")
    check('3.4.1 대성당 정문 앞 — 계단·문틀 충돌로 통과 불가(충돌 박스 앞 끝 -8.48 + 영웅 반지름 0.42 = 경계 -8.06 · 계단 앞 끝 -8.50) · 접근 시 cathedral(랜드마크) → 문 앞 cathedralDoor POI 로 자연 전환',
          poi_c == 'cathedralDoor' and poi_c0 == 'cathedral' and -8.08 <= cdt['x'] <= -7.98 and abs(cdt['y'] - 0.45) < 0.05,
          f"x -6.0 → {cdt['x']} y {cdt['y']} activePoi {poi_c} (접근 전 {poi_c0})")
    pg.keyboard.press('KeyE')
    cdlg = pg.evaluate("() => ({ open: window.__ARDEN_INFO__().dialogOpen, name: document.getElementById('dlgName').textContent, text: document.getElementById('dlgText').textContent })")
    cpr = pg.evaluate("() => window.__ARDEN_INFO__().poiPrompt")
    check('3.4.1 대성당 정문 1차 [E] — 안내 대사 「대성당 입구」 · 프롬프트 전환(「대성당으로 들어가기 · 이동」)',
          cdlg['open'] and '대성당' in cdlg['text'] and '이동' in cdlg['text'] and cpr.get('show') is True
          and cpr.get('name') == '대성당으로 들어가기' and cpr.get('hint') == '이동',
          cdlg['name'] + ' / ' + cdlg['text'][:56].replace('\n', ' ') + f" · prompt {cpr}")
    pg.keyboard.press('KeyE')   # 2차 [E] → usePortal (HEAD 200 확인 후 이동)
    pg.wait_for_timeout(1700)
    moved = 'act2_cathedral' in pg.url
    check('3.4.1 대성당 정문 2차 [E] → act2_cathedral.html 실제 이동', moved, f"navigated → {pg.url.split('/')[-1][:70]}")
    if moved:
        goto(pg, f'{base}/{PAGE}?manual=1'); wait_ready(pg, 300)
        pg.evaluate("() => window.__ARDEN_LOOK__(0, 0.52, 13.5)")

    # ── 3.5.0 @MUSE Batch 30 수목·정원·조경 교체 (절차 각진 나무 0기 → SF3D .glb 10종 InstancedMesh) ──
    b30 = (st.get('stage4') or {}).get('batch30') or {}
    b30t = b30.get('byType') or {}
    check('3.5.0 Batch 30 GLB 10종 로드 — royal-oak·cypress·pine·courtyard-shrub·flower-planter·garden-bench·trimmed-hedge·stone-arch-trellis·angel-statue·wooden-fence-gate',
          b30.get('glbLoaded') == 10 and len(b30.get('glbFailed') or []) == 0
          and set(b30.get('glbKeys') or []) == {'oak', 'pine', 'cypress', 'shrub', 'planter', 'bench', 'hedge', 'trellis', 'statue', 'fence'},
          f"loaded {b30.get('glbLoaded')} failed {b30.get('glbFailed')} keys {b30.get('glbKeys')}")
    check('3.5.0 각진 저폴리 나무·덤불(icosahedron·cone) 0기 — 절차 수목 인스턴스 전면 철거 · SF3D .glb InstancedMesh 10콜 교체 (48기 · 29,070 tris)',
          b30.get('legacyAngularTrees') == 0 and b30.get('instances') == 48 and b30.get('tris') == 29070
          and (st.get('trees') or {}).get('angularLegacy') == 0
          and all(k in b30t for k in ('oak', 'pine', 'cypress', 'shrub', 'planter', 'bench', 'hedge', 'trellis', 'statue', 'fence')),
          f"legacy {b30.get('legacyAngularTrees')} inst {b30.get('instances')} tris {b30.get('tris')} byType {b30t}")
    check('3.5.0 수목 35기 — oak 8 · pine 11 · cypress 7 · shrub 9 (외곽 숲·바비칸 진입로·츠빙거 회랑·성안 중정·광장 북 모서리) · 정원 소품 13기 (planter 4 · bench 3 · hedge 2 · trellis 1 · statue 1 · fence 2)',
          b30t.get('oak') == 8 and b30t.get('pine') == 11 and b30t.get('cypress') == 7 and b30t.get('shrub') == 9
          and b30t.get('planter') == 4 and b30t.get('bench') == 3 and b30t.get('hedge') == 2 and b30t.get('trellis') == 1
          and b30t.get('statue') == 1 and b30t.get('fence') == 2
          and (b30.get('tree') or {}).get('count') == 35 and (b30.get('decor') or {}).get('count') == 13,
          f"byType {b30t} tree {b30.get('tree')} decor {b30.get('decor')}")
    check('3.5.0 bottom-center 정규화(normalizeProp 오프셋 반환) · 전 인스턴스 바닥 밀착 0.000m',
          b30.get('bottomGapM') == 0 and all(isinstance(v, list) and len(v) == 3 for v in (b30.get('heights') or {}).values())
          and len(b30.get('heights') or {}) == 10,
          f"bottomGap {b30.get('bottomGapM')}m heights {b30.get('heights')}")
    check('3.5.0 충돌 · NPC · 문 겹침 0 — 정원 소품 최소 여유 0.50m↑ · 수목(줄기) 최소 여유 0.45m↑ (충돌원·박스·OBB·가옥 처마 전수 · 3.6.0 줄기 반경 기준)',
          (b30.get('decor') or {}).get('minGapM', -1) >= 0.50 and (b30.get('tree') or {}).get('minGapM', -1) >= 0.45,
          f"decor min {((b30.get('decor') or {}).get('minGapM'))}m {((b30.get('decor') or {}).get('worst'))} · tree min {((b30.get('tree') or {}).get('minGapM'))}m {((b30.get('tree') or {}).get('worst'))}")
    # ── 3.6.0 (DOT 04:30 P1) Batch 30 solid proxy — 소품 13 · 수목 35(줄기) · 트레일리스 기둥 2(개구부 유지) · 목책 문 2 · 수관/줄기 분리 ──
    b30c = b30.get('colliders') or {}
    b30s = b30.get('solid') or {}
    check('3.6.0 Batch 30 solid proxy 등록 — 원형 45 + 박스 2(목책 문 2 · 트레일리스 기둥 2) · 반경 내 38기 중심 전수 blocked() (미차단 0)',
          b30c.get('circles') == 45 and b30c.get('boxes') == 2 and b30c.get('trellisLegs') == 2 and b30c.get('fenceBoxes') == 2
          and b30c.get('total') == 47 and b30s.get('checked') == 38 and b30s.get('blocked') == 38 and len(b30s.get('miss') or []) == 0,
          f"colliders {b30c} solid checked {b30s.get('checked')} blocked {b30s.get('blocked')} miss {b30s.get('miss')}")
    tr = b30.get('trunkR') or {}
    cr = b30.get('canopyR') or {}
    cn = b30.get('canopy') or {}
    check('3.6.0 트렁크 ↔ 수관 분리 — 줄기 충돌 oak 1.15m · pine 0.34 · cypress 0.22 · shrub 1.14 / 수관 반폭 oak 4.20m · pine 2.75 (수관–건물 여유 별도 기록)',
          tr.get('oak') == 1.15 and tr.get('pine') == 0.34 and tr.get('cypress') == 0.22 and tr.get('shrub') == 1.14
          and cr.get('oak') == 4.20 and cr.get('pine') == 2.75 and cr.get('cypress') == 1.06 and cr.get('shrub') == 1.14
          and cn.get('overlapCount') == 3 and (cn.get('minGapM') or 0) <= -1.0 and (cn.get('minGapM') or 0) >= -1.5,
          f"trunk {tr} canopy {cr} canopyGap {cn}")
    # 실제 blocked() 실측 — 38기 중심 + 트레일리스 아치 개구부 중심(통로 유지) + 기둥 2곳
    bsolid = pg.evaluate("""() => {
      const w = window.__ARDEN_WORLD__, st = window.__ARDEN_INFO__().stats;
      const b30 = st.stage4.batch30, spots = b30.spots || {};
      const rows = [];
      for (const key of Object.keys(spots)) {
        if (!['oak','pine','cypress','shrub','planter','bench','hedge','trellis','statue','fence'].includes(key)) continue;
        spots[key].forEach((sp, i) => {
          const x = sp[0], z = sp[1], yOff = sp[4] || 0;
          if (Math.hypot(x, z) > w.layout.WORLD_R) return;
          if (key === 'shrub' && yOff > 0) return;
          rows.push({ key, i, x, z, blocked: w.blocked(x, z) });
        });
      }
      const tp = b30.trellisPassage || {};
      const legs = w.circles.filter((c) => Math.abs(c.z + 9.9) < 0.01 && (Math.abs(c.x - (-4.30)) < 0.02 || Math.abs(c.x - (-6.05)) < 0.02));
      return { count: rows.length, blocked: rows.filter((r) => r.blocked).length, miss: rows.filter((r) => !r.blocked).slice(0, 5),
        passage: { x: tp.centerX, z: tp.centerZ, centerBlocked: w.blocked(tp.centerX, tp.centerZ), legs: legs.map((c) => ({ x: c.x, r: c.r, blocked: w.blocked(c.x, c.z) })) } };
    }""")
    check('3.6.0 blocked() 실측 — Batch 30 38기 중심 전부 차단 · 아치 트레일리스 개구부 중심(-4.99,-9.9) 통행 가능(blocked false) · 기둥 2곳 차단',
          bsolid.get('count') == 38 and bsolid.get('blocked') == 38
          and (bsolid.get('passage') or {}).get('centerBlocked') is False and len((bsolid.get('passage') or {}).get('legs') or []) == 2
          and all(l.get('blocked') is True for l in ((bsolid.get('passage') or {}).get('legs') or [])),
          f"samples {bsolid.get('blocked')}/{bsolid.get('count')} miss {bsolid.get('miss')} passage {bsolid.get('passage')}")
    # ── 3.5.1 왕실 고급 문장 깃발 (512×768 알파 컷아웃 텍스처 · 8×9 세그먼트 천 19기 · 버텍스 셰이더 바람 물결 · 크로스바/피니얼/깃대) ──
    bh = (st.get('stage451') or {}).get('bannerHeraldry') or {}
    bt = bh.get('texture') or {}
    bw = bh.get('wave') or {}
    check('3.5.1 왕실 고급 문장 배너 텍스처 — 512×768 RGBA 알파 컷아웃(alphaTest 0.45) · 딥 로열 블루 벨벳 다마스크(주름·직조 Weave) · 이중 앤티크 골드 브로케이드 보더 · 제비꼬리 + 금술 프린지/태슬',
          bt.get('name') == 'arden_banner_map' and bt.get('w') == 512 and bt.get('h') == 768 and bt.get('alphaCutout') is True
          and abs((bt.get('alphaTest') or 0) - 0.45) < 1e-6 and bt.get('tail') == 'swallowtail' and 'gold' in str(bt.get('fringe'))
          and 'brocade' in str(bt.get('border')) and 'damask' in str(bt.get('folds')),
          f"tex {bt.get('name')} {bt.get('w')}x{bt.get('h')} alphaCutout {bt.get('alphaCutout')} alphaTest {bt.get('alphaTest')} tail {bt.get('tail')} fringe {bt.get('fringe')} border {bt.get('border')}")
    check('3.5.1 중앙 왕실 문장 — 4분할 고딕 방패(람판트 사자 · 백합 3) + 금장 테두리·보석 + 3D 음영 골드 고딕 왕관(보석 4) + 등불 불꽃 피니얼 + 황금 월계수 화환 + 아칸서스 만틀링 + 모토 리본 LUX IN TENEBRIS (막대기 Y·세모 왕관 0)',
          bt.get('shield') == 'quartered gothic escutcheon' and 'rampant lion' in (bt.get('charges') or []) and 'fleur-de-lis x3' in (bt.get('charges') or [])
          and 'gothic gold' in str(bt.get('crown')) and bt.get('crownGems') == 4 and 'lantern flame' in str(bt.get('finial'))
          and bt.get('wreath') == 'gold laurel' and bt.get('mantling') == 'acanthus fronds' and bt.get('ribbon') == 'LUX IN TENEBRIS'
          and bh.get('legacyStickCrest') == 0,
          f"shield {bt.get('shield')} charges {bt.get('charges')} crown {bt.get('crown')} gems {bt.get('crownGems')} finial {bt.get('finial')} wreath {bt.get('wreath')} mantling {bt.get('mantling')} ribbon {bt.get('ribbon')} legacy {bh.get('legacyStickCrest')}")
    check('3.5.1 깃발 19기 일괄 교체(성문 4 · 탑 6 · 츠빙거 6 · 천수각 1 · 대성당 2) — 8×9 세그먼트 천(144 tris ×19 = 2,736) · 황금 크로스바 19 · 금빛 창끝/보석 피니얼 19 · 다크 오크 깃대 19',
          bh.get('instances') == 19 and bh.get('segments') == [8, 9] and bh.get('trisPerBanner') == 144 and bh.get('panelTris') == 2736
          and bh.get('crossbars') == 19 and bh.get('finials') == 19 and bh.get('poles') == 19
          and bh.get('poleMaterial') == 'oakDark' and bh.get('crossbarMaterial') == 'gold' and bh.get('finialMaterial') == 'gold',
          f"inst {bh.get('instances')} seg {bh.get('segments')} tris/banner {bh.get('trisPerBanner')} panelTris {bh.get('panelTris')} bars {bh.get('crossbars')} finials {bh.get('finials')} poles {bh.get('poles')}")
    wv = pg.evaluate("() => { const w = window.__ARDEN_WORLD__; const u0 = w.bannerUniforms ? w.bannerUniforms.value : -1; window.__ARDEN_STEP__(5, 1/30); const u1 = w.bannerUniforms ? w.bannerUniforms.value : -1; return { u0: u0, u1: u1, t: w.state.time }; }")
    check('3.5.1 바람 물결 버텍스 셰이더 — arden-banner-cloth-v1 · uBannerTime 실시간 구동(상단 크로스바 고정 → 하단 사인파) · 공유 배너 머티리얼 1장(드로우콜 +0)',
          bw.get('applied') is True and bw.get('shader') == 'arden-banner-cloth-v1' and bw.get('uniform') == 'uBannerTime'
          and wv['u0'] >= 0 and wv['u1'] > wv['u0'] and bw.get('anchor') == 'top-crossbar' and 'top' in str(bw.get('anchor')),
          f"shader {bw.get('shader')} applied {bw.get('applied')} anchor {bw.get('anchor')} uBannerTime {wv['u0']} → {wv['u1']} (state.time {wv['t']})")
    check('3.5.1/3.6.0 성능 예산 유지 — 드로우콜 150↓ · 삼각형 400k↓ · 텍스처 VRAM 60MB↓ (3.5.1 → 3.6.0: 드로우콜 82→92 · 게임 뷰 삼각형 316,452→328,752 · VRAM 60.0→59.9MB[Batch 31 10종 160px +1.3 · B30 oak 384·pine/planter 256 재분배] · 배너 512×768 2.0MB 유지)',
          st['render']['calls'] <= 150 and st['render']['triangles'] <= 400000 and st['perf']['textureVram']['mb'] <= 60.0
          and (st['perf']['textureVram']['mb'] - bt.get('vramMB', 0)) <= 58.5 and st.get('version') == '3.6.0'
          and bt.get('w') == 512 and bt.get('h') == 768,
          f"calls {st['render']['calls']} tris {st['render']['triangles']} tex {st['perf']['textureVram']['mb']}MB (banner {bt.get('vramMB')}MB) v{st.get('version')}")

    # ── 3.6.0 @MUSE Batch 31 10종 실배치 (광장·내성·포부르 · 걸이 꽃바구니 벽부 · solid proxy 9종) ──
    b31 = (st.get('stage5') or {}).get('batch31') or {}
    b31p = b31.get('props') or []
    b31by = {pr['key']: pr for pr in b31p}
    keys31 = {'breadRack', 'board', 'dovecote', 'basket', 'hayBale', 'potionShelf', 'carriage', 'trough', 'weaponRack', 'wheelbarrow'}
    check('3.6.0 Batch 31 GLB 10종 로드 — 빵집 진열대·게시판·비둘기장·걸이 꽃바구니·짚단 더미·물약 진열장·왕실 의전 마차·석조 음수대·왕실 무기 거치대·나무 손수레 (10/10 · 12,300 tris)',
          b31.get('glbLoaded') == 10 and len(b31.get('glbFailed') or []) == 0 and set(b31.get('glbKeys') or []) == keys31
          and b31.get('instances') == 10 and b31.get('tris') == 12300
          and all(b31by.get(k, {}).get('height') for k in keys31),
          f"loaded {b31.get('glbLoaded')} failed {b31.get('glbFailed')} inst {b31.get('instances')} tris {b31.get('tris')} keys {b31.get('glbKeys')}")
    check('3.6.0 Batch 31 바닥 밀착 0.000m(bottom-center 정규화) · 걸이 꽃바구니 1종만 벽부 장착(지면 위 2.45m · 지면 충돌 없음)',
          b31.get('bottomGapM') == 0 and len(b31.get('heights') or {}) == 10 and b31.get('wallMounts') == 1
          and b31by.get('basket', {}).get('wall') is True and abs((b31by.get('basket', {}).get('y') or 0) - 2.90) < 0.01
          and b31by.get('basket', {}).get('centerBlocked') is False and b31by.get('basket', {}).get('collider', {}).get('type') == 'none',
          f"bottomGap {b31.get('bottomGapM')} heights {len(b31.get('heights') or {})} wallMounts {b31.get('wallMounts')} basket {b31by.get('basket')}")
    check('3.6.0 Batch 31 solid proxy 9종(원형 8 + 왕실 마차 OBB 1 · hw 1.12 × hd 1.66 · 길이축 남북) · 배치 9기 중심 blocked() 실측',
          (b31.get('colliders') or {}).get('circles') == 8 and (b31.get('colliders') or {}).get('obbs') == 1 and (b31.get('colliders') or {}).get('total') == 9
          and sum(1 for pr in b31p if pr.get('centerBlocked') is True) == 9
          and b31by.get('carriage', {}).get('collider', {}).get('type') == 'obb'
          and (b31by.get('carriage', {}).get('collider', {}).get('axisAzDeg') == 0),
          f"colliders {b31.get('colliders')} blocked {sum(1 for pr in b31p if pr.get('centerBlocked') is True)}/9 carriage {b31by.get('carriage', {}).get('collider')}")
    check('3.6.0 Batch 31 배치 — NPC·문(POI)·기존 소품 간섭 0 · 최소 여유 0.02m(길드홀 서벽 물약 진열장 벽 접촉) · POI 여유 ≥ 0.5m',
          (b31.get('minGapM') or -1) >= 0.0 and (b31.get('worstGap') or {}).get('key') == 'potionShelf'
          and (b31by.get('potionShelf', {}).get('gapM') or -1) >= 0.0,
          f"minGap {b31.get('minGapM')}m worst {b31.get('worstGap')} gaps " + ' '.join(f"{k}:{b31by.get(k, {}).get('gapM')}" for k in keys31))
    pclr = pg.evaluate("""() => {
      const w = window.__ARDEN_WORLD__, st = window.__ARDEN_INFO__().stats;
      const props = (st.stage5.batch31.props || []), pois = w.pois;
      let best = 1e9, worst = null;
      for (const pr of props) for (const p of pois) { const g = Math.hypot(pr.x - p.x, pr.z - p.z) - p.r; if (g < best) { best = g; worst = { prop: pr.key, poi: p.id, gap: +g.toFixed(2) }; } }
      const ws = w.blocked(10.42, 2.0) && w.blocked(4.7, 19.9) && w.blocked(5.6, -26.8) && w.blocked(89.8, 23.2) && w.blocked(92.0, -8.0) && w.blocked(9.0, -0.6) && w.blocked(-3.15, 13.65) && w.blocked(-87.5, 25.6) && w.blocked(30.8, 90.6);
      return { best: +best.toFixed(2), worst, live: ws };
    }""")
    check('3.6.0 Batch 31 POI(문·랜드마크) 간섭 0 — 전 소품↔POI 최소 여유 ≥ 0.5m · 9기 중심 live blocked()',
          (pclr.get('best') or -1) >= 0.5 and pclr.get('live') is True,
          f"min POI gap {pclr.get('best')}m {pclr.get('worst')} live {pclr.get('live')}")
    wb = (st.get('stage36') or {}).get('waterBoundary') or {}
    check('3.6.0 DOT P0 — 외성 강 (114,0) 지면 -3.5m 물속 통과 차단(수역 경계) · 강 시료 8점 전부 차단 · 도개교 2곳은 여전히 보행 가능',
          (wb.get('riverCenter114_0') or {}).get('blocked') is True and abs((wb.get('riverCenter114_0') or {}).get('ground') or 0 + 3.5) < 0.01 if False else ((wb.get('riverCenter114_0') or {}).get('blocked') is True and (wb.get('riverCenter114_0') or {}).get('ground') == -3.5)
          and wb.get('allSamplesBlocked') is True and wb.get('allBridgesWalkable') is True,
          f"114,0 {wb.get('riverCenter114_0')} allBlocked {wb.get('allSamplesBlocked')} bridges {[(b['x'], b['z'], b['blocked'], b['ground']) for b in (wb.get('bridges') or [])]}")
    # 실제 도보 — 포부르 동쪽 (98,12)에서 강 쪽(동)으로 전진: 물속(기단 -3.5m)에 들어가지 않고 수면 위에서 멈춘다
    pg.evaluate("() => window.__ARDEN_TELEPORT__(98.0, 12.0, 0)")
    pg.evaluate("() => window.__ARDEN_LOOK__(-Math.PI / 2, 0.52, 13.5)")
    pg.keyboard.down('KeyW'); rw = pg.evaluate("() => window.__ARDEN_SIM__(120, 1/30)"); pg.keyboard.up('KeyW')
    check('3.6.0 외성 강 도보 차단 — (98,12)에서 동쪽으로 4초 전진해도 물속(강바닥 -3.5m) 미진입 · 수면 경계(y ≥ -1.4)에서 정지 · x < 104',
          rw['x'] < 104.0 and rw['y'] > -1.4 and rw['x'] > 99.0,
          f"x 98 → {rw['x']} y {rw['y']} (수면 -1.1 · 강바닥 -3.5)")
    pg.evaluate("() => window.__ARDEN_LOOK__(0.0, 0.52, 13.5)")
    # ── 3.4.0 성벽 순찰로(allure) 석재 계단 4곳 (외성 2 · 내성 2) ──
    s34 = st.get('stage34') or {}
    wsw = s34.get('wallStairs') or {}
    stairs = wsw.get('stairs') or []
    byid = {s['id']: s for s in stairs}
    check('3.4.0 성벽 순찰로 석재 계단 4곳 배치 — 외성벽 2(outer_east 28.6↗45.4° · outer_west 331.4↗314.6° · 36단 · 27.0°) · 내성벽 2(inner_west 279.4↗261.0° · inner_se 20.6↗39.3° · 40단 · 43.2°↑) · 성벽 안쪽 면 밀착(폭 2.2m)',
          wsw.get('count') == 4 and sum(1 for s in stairs if s['wall'] == 'outer') == 2 and sum(1 for s in stairs if s['wall'] == 'inner') == 2
          and all(s['steps'] == (36 if s['wall'] == 'outer' else 40) for s in stairs)
          and all(s['width'] == 2.2 for s in stairs)
          and all(abs(s['rOuterEdge'] - (68 - 1.4 if s['wall'] == 'outer' else 50 - 1.6)) < 0.01 for s in stairs)
          and all(abs(s['innerEdgeR'] - (s['rIn'] - 2.2)) < 0.01 for s in stairs)
          and abs(byid['outer_east']['topY'] - 10.25) < 0.01 and abs(byid['outer_west']['topY'] - 10.25) < 0.01
          and abs(byid['inner_west']['topY'] - 14.95) < 0.01 and abs(byid['inner_se']['topY'] - 14.95) < 0.01
          and 26.0 <= byid['outer_east']['slopeDeg'] <= 28.0 and 26.0 <= byid['outer_west']['slopeDeg'] <= 28.0
          and 42.0 <= byid['inner_west']['slopeDeg'] <= 44.5 and 42.0 <= byid['inner_se']['slopeDeg'] <= 44.5,
          ' '.join(f"{s['id']}:{s['thBottomDeg']}→{s['thTopDeg']}° {s['steps']}단 {s['runM']}m {s['slopeDeg']}° r[{s['innerEdgeR']},{s['rOuterEdge']}] top {s['topY']}" for s in stairs))
    check('3.4.0 성벽 계단 겹침 0 — 발판 둘레 363샘플×4곳 전수 실측(충돌원·박스·OBB·부르가주 처마·대성당·탑·텐트·화로) 최소 여유 ≥ 0.70m',
          wsw.get('overlapCount') == 0 and (wsw.get('minClearanceM') or -1) >= 0.70 and all((s.get('minClearanceM') or -1) >= 0.70 for s in stairs),
          f"overlap {wsw.get('overlapCount')} min {wsw.get('minClearanceM')}m " + ' '.join(f"{s['id']}:{s['minClearanceM']}m(최근접 {s['worst']['kind']})" for s in stairs))
    ww = s34.get('wallWalk') or {}
    ow, iw = ww.get('outer') or {}, ww.get('inner') or {}
    check('3.4.0 성벽 상단 순찰로 폭·높이 — 외성 r 66.6~68.805(흉벽 안쪽 · 폭 2.205m · topY 10.25) · 내성 r 48.4~51.005(폭 2.605m · topY 14.95) · 걸을 수 있는 순찰로 호 길이(외성 42.5m · 내성 16.7m↑)',
          abs(ow.get('rIn', 0) - 66.6) < 0.01 and abs(ow.get('crenelIn', 0) - 68.805) < 0.001 and abs(ow.get('topY', 0) - 10.25) < 0.01
          and abs(iw.get('rIn', 0) - 48.4) < 0.01 and abs(iw.get('crenelIn', 0) - 51.005) < 0.001 and abs(iw.get('topY', 0) - 14.95) < 0.01
          and (byid['outer_east']['walkway']['lengthM'] >= 42.0 and byid['outer_west']['walkway']['lengthM'] >= 42.0)
          and (byid['inner_west']['walkway']['lengthM'] >= 16.5 and byid['inner_se']['walkway']['lengthM'] >= 16.5),
          ' '.join(f"{s['id']}:{s['walkway']['fromDeg']}~{s['walkway']['toDeg']}° {s['walkway']['lengthM']}m" for s in stairs))
    # 높이장(getGroundY) — 계단 램프 4곳 + 순찰로 topY + 지상 벽체 차단 + 순찰로 밖 낙하/흉벽 차단
    gh = pg.evaluate("""() => {
      const w = window.__ARDEN_WORLD__; const R = Math.PI / 180;
      const P = (r, deg) => w.groundHeight(Math.sin(deg * R) * r, Math.cos(deg * R) * r);
      const B = (r, deg, y) => w.blocked(Math.sin(deg * R) * r, Math.cos(deg * R) * r, y);
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const stairs = window.__ARDEN_INFO__().stats.stage34.wallStairs.stairs;
      const rows = stairs.map((s) => { const sg = s.thTopDeg > s.thBottomDeg ? 1 : -1;
        const b = s.walkway; const midDeg = (b.fromDeg + b.toDeg) / 2;
        const nearFrom = Math.abs(wrap((s.thBottomDeg - b.fromDeg) * R)) < Math.abs(wrap((b.toDeg - s.thBottomDeg) * R));
        const dropDeg = nearFrom ? b.fromDeg + 0.15 : b.toDeg - 0.15;   // 계단 발판(입구 쪽) 밖 순찰로 끝 — 낙하/흉벽 차단 시험점
        return { id: s.id, bottom: +P(s.rCenter, s.thBottomDeg + sg * 0.02).toFixed(2), mid: +P(s.rCenter, (s.thBottomDeg + s.thTopDeg) / 2).toFixed(2),
          topEdge: +P(s.rCenter, s.thTopDeg - sg * 0.02).toFixed(2), topY: s.topY,
          walk: +P(b.walkR, midDeg).toFixed(2), dropDeg: +dropDeg.toFixed(2), walkR: b.walkR,
          bWalk: B(b.walkR, midDeg, s.topY), bWalk2: B(b.walkR, dropDeg, s.topY),
          bParapet: B(b.walkR + 1.0, dropDeg, s.topY), bInnerDrop: B(b.walkR - 1.6, dropDeg, s.topY),
          bGroundWall: B(b.walkR, midDeg, 0.45), bGroundWall2: B(b.walkR, dropDeg, 0.45) }; });
      return rows;
    }""")
    gh_ok = len(gh) == 4
    for row in gh:
        exp_mid = 0.45 + 0.5 * (row['topY'] - 0.45)
        gh_ok = gh_ok and abs(row['bottom'] - 0.45) < 0.12 and abs(row['mid'] - exp_mid) < 0.15 and abs(row['topEdge'] - row['topY']) < 0.25 \
            and abs(row['walk'] - row['topY']) < 0.01 and row['bWalk'] is False and row['bWalk2'] is False \
            and row['bParapet'] is True and row['bInnerDrop'] is True and row['bGroundWall'] is True and row['bGroundWall2'] is True
    check('3.4.0 높이장(getGroundY) — 계단 4곳 램프(0.45→10.25 / 0.45→14.95 선형) · 순찰로 topY · 흉벽(여장)/안쪽 낙하 차단 · 지상 벽체 고체', gh_ok,
          ' '.join(f"{r['id']}[{r['bottom']}→{r['mid']}→{r['topEdge']}/{r['topY']} walk {r['walk']} b({int(r['bWalk'])},{int(r['bParapet'])},{int(r['bInnerDrop'])},{int(r['bGroundWall'])})]" for r in gh))
    # 실제 도보 상승 — 4곳 전부 계단을 걸어 올라 성벽 위 높이에 도달 → 순찰로 보행 → 낙하 차단
    climb = []
    gh_by_id = {r['id']: r for r in gh}
    pg.keyboard.down('KeyW')
    for sid in ('outer_east', 'outer_west', 'inner_west', 'inner_se'):
        s = byid[sid]; sg = 1 if s['thTopDeg'] > s['thBottomDeg'] else -1
        thB = _wrap_pi(math.radians(s['thBottomDeg'])); thT = _wrap_pi(math.radians(s['thTopDeg']))
        startDeg = s['thBottomDeg'] - sg * 0.6
        sx = math.sin(math.radians(startDeg)) * s['rCenter']; sz = math.cos(math.radians(startDeg)) * s['rCenter']
        pg.evaluate("([x, z]) => window.__ARDEN_TELEPORT__(x, z)", [sx, sz])
        pg.evaluate("() => window.__ARDEN_LOOK__(0, 0.52, 13.5)")
        pg.evaluate("() => window.__ARDEN_SIM__(1, 1/30)")
        pg.evaluate(CLIMB_STEER_JS, [thB, thT, sg, s['topY'], s['walkway']['walkR'], 120, 1/30])
        top = pg.evaluate(CLIMB_STEER_JS, [thB, thT, sg, s['topY'], s['walkway']['walkR'], 170, 1/30])
        back = pg.evaluate(WALKWAY_WALK_JS, [sg, 150, 1/30])
        dth = abs(_wrap_pi(math.radians(back['thDeg']) - math.radians(top['thDeg'])))
        walked = dth * s['walkway']['walkR']
        # 낙하/흉벽 차단 — 계단 꼭대기 반대쪽 순찰로 끝(계단 발판 밖)에서 안쪽·바깥쪽으로 밀어 본다
        dd = gh_by_id[sid]['dropDeg']; wr = s['walkway']['walkR']
        tx = math.sin(math.radians(dd)) * wr; tz = math.cos(math.radians(dd)) * wr
        pg.evaluate("([x, z]) => window.__ARDEN_TELEPORT__(x, z)", [tx, tz])
        pg.evaluate("() => window.__ARDEN_SIM__(1, 1/30)")
        th_now = math.atan2(tx, tz)
        pin = pg.evaluate(PUSH_JS, [th_now, 20, 1/30])
        pout = pg.evaluate(PUSH_JS, [th_now + math.pi, 20, 1/30])
        w = ww.get(s['wall']) or {}
        r_in_min = w.get('rIn', 0) + 0.20; r_out_max = w.get('crenelIn', 99) - 0.38
        ok = (abs(top['y'] - s['topY']) < 0.05 and abs(top['r'] - s['walkway']['walkR']) <= 0.40 and walked >= 12.0
              and abs(pin['y'] - s['topY']) < 0.05 and pin['r'] >= r_in_min and pin['r'] <= s['walkway']['walkR'] + 0.05
              and abs(pout['y'] - s['topY']) < 0.05 and pout['r'] <= r_out_max and pout['r'] >= s['walkway']['walkR'] - 0.05)
        climb.append((sid, ok, top, back, walked, pin, pout))
    pg.keyboard.up('KeyW')
    pg.evaluate("() => window.__ARDEN_LOOK__(0.0, 0.52, 13.5)")   # 이후 이동 테스트는 cam.yaw 0 기준
    check('3.4.0 실제 도보 상승 — 계단 4곳 전부 걸어 올라 성벽 위 높이(topY) 도달 · 순찰로 보행 12m↑ · 안쪽 낙하/바깥 흉벽 추락 차단',
          len(climb) == 4 and all(c[1] for c in climb),
          ' '.join(f"{c[0]}:y {c[2]['y']}→r {c[2]['r']} 순찰 {c[4]:.1f}m · push r {c[5]['r']}~{c[6]['r']}" for c in climb))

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
    # ── 3.6.0 dispose — Set 기반 1회 해제 (B30 geo 10종 2회 dispose 수정 · B31 10종 · Points/공유 재질·텍스처 포함 · 2회 호출 무해) ──
    disp = pg.evaluate("""() => {
      const w = window.__ARDEN_WORLD__, T = window.__ARDEN_THREE__;
      const b30 = [], b31 = [];
      w.group.traverse((o) => {
        if (o.isInstancedMesh && o.name && o.name.startsWith('B30_')) b30.push(o.geometry.uuid);
        if (o.isMesh && o.name && o.name.startsWith('B31_')) b31.push(o.geometry.uuid);
      });
      const counts = {}; const orig = T.BufferGeometry.prototype.dispose;
      T.BufferGeometry.prototype.dispose = function () { counts[this.uuid] = (counts[this.uuid] || 0) + 1; return orig.call(this); };
      const r1 = w.dispose(); const r2 = w.dispose();
      T.BufferGeometry.prototype.dispose = orig;
      const vals = Object.values(counts);
      return { total: vals.length, max: vals.length ? Math.max(...vals) : 0, dup: vals.filter((v) => v > 1).length,
        b30: b30.length, b30Once: b30.filter((u) => counts[u] === 1).length, b31: b31.length, b31Once: b31.filter((u) => counts[u] === 1).length,
        geos: r1 && r1.geometries, mats: r1 && r1.materials, tex: r1 && r1.textures, secondNoop: !!(r2 && r2.alreadyDisposed === true) };
    }""")
    check('3.6.0 dispose Set 기반 1회 해제 — 지오메트리 중복 dispose 0 (B30 10/10 · B31 10/10 각 1회) · 재질·텍스처·Points 포함 · 2회 호출 무해',
          disp.get('max') == 1 and disp.get('dup') == 0 and disp.get('b30') == 10 and disp.get('b30Once') == 10
          and disp.get('b31') == 10 and disp.get('b31Once') == 10 and (disp.get('mats') or 0) > 0 and (disp.get('tex') or 0) > 0
          and disp.get('secondNoop') is True,
          f"geos {disp.get('geos')} mats {disp.get('mats')} tex {disp.get('tex')} max {disp.get('max')} dup {disp.get('dup')} b30 {disp.get('b30Once')}/{disp.get('b30')} b31 {disp.get('b31Once')}/{disp.get('b31')} 2ndNoop {disp.get('secondNoop')}")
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


def run_injection_qa(pw, base, out):
    """3.6.0 주입 QA — ① 분수 GLB 실패 → 절차 폴백이 기단 위로 lift(FX 앵커 정합) ② Batch 30 전부 실패 → degraded 상태."""
    inj = {'checks': [], 'passed': 0, 'failed': 0}
    def check(name, ok, detail=''):
        inj['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:260]})
        inj['passed' if ok else 'failed'] += 1
        print(('PASS' if ok else 'FAIL'), '[inject]', name, '·', str(detail)[:170], flush=True)
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    # ① 분수 GLB 실패 → 절차 폴백 lift(1.12m): 폴백 물판 y=2.52 > 기단 상단 1.57 (기존 y=1.40 매몰)
    ctx = br.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    pg.route('**/b27-arden-town-fountain.glb', lambda route: route.abort())
    goto(pg, f'{base}/{PAGE}?manual=1'); wait_ready(pg, 300)
    st = pg.evaluate("() => window.__ARDEN_INFO__().stats")
    s3 = st.get('stage3') or {}
    fp = (st.get('stage35') or {}).get('fountainPlinth') or {}
    ff = (st.get('stage36') or {}).get('fountainFallback') or {}
    discs = fp.get('discs') or [{}]
    jet = fp.get('jet') or {}
    floor_y = pg.evaluate("() => { const w = window.__ARDEN_WORLD__; const g = w.group.children.find((o) => o.name === 'ArdenFountainFallback'); return g ? g.position.y : null; }")
    check('3.6.0 [주입] 분수 GLB 실패 → 절차 폴백 분수 기단 위로 lift 1.12m · 폴백 물판 y 2.52 > 기단 상단 1.57 (기존 1.40 매몰 수정) · FX 앵커(물판·물줄기) 동기화',
          s3.get('fountainFxAnchor') == 'procedural' and fp.get('fxAnchor') == 'procedural'
          and fp.get('fallbackLiftM') == 1.12 and abs((floor_y if floor_y is not None else -1) - 1.12) < 0.001
          and abs((fp.get('topY') or 0) - 1.57) < 0.005
          and (discs[0].get('y') or 0) > (fp.get('topY') or 99) and abs((discs[0].get('y') or 0) - 2.52) < 0.005
          and fp.get('fxLowerAbovePlinth') is True and fp.get('fallbackWaterDiscAbovePlinth') is True
          and ff.get('mode') == 'procedural-fallback' and ff.get('lowerDiscAbovePlinth') is True
          and abs((jet.get('yLower') or 0) - 2.53) < 0.01 and (jet.get('y') or 0) > (jet.get('yUpper') or 99),
          f"anchor {s3.get('fountainFxAnchor')} lift {fp.get('fallbackLiftM')} floorY {floor_y} plinthTop {fp.get('topY')} disc0 {discs[0]} jet {jet}")
    ctx.close()
    # ② Batch 30 GLB 전부 실패 → degraded (조용한 0기 ready 금지)
    ctx = br.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    pg.route('**/assets/models/batch30/*.glb', lambda route: route.abort())
    goto(pg, f'{base}/{PAGE}?manual=1'); wait_ready(pg, 300)
    info = pg.evaluate("() => window.__ARDEN_INFO__()")
    st = info['stats']; b30 = (st.get('stage4') or {}).get('batch30') or {}; stt = st.get('status') or {}
    asb30 = (stt.get('assets') or {}).get('b30') or {}
    asb31 = (stt.get('assets') or {}).get('b31') or {}
    check('3.6.0 [주입] Batch 30 로더 전부 실패 → degraded 상태 (ready 유지 · stats.degraded=true · status.state=degraded · b30.degraded=true · 0기 · 충돌 0 · B31 은 정상 10/10)',
          info['ready'] is True and st.get('degraded') is True and stt.get('state') == 'degraded' and 'batch30:all-failed' in (stt.get('reasons') or [])
          and b30.get('glbLoaded') == 0 and len(b30.get('glbFailed') or []) == 10 and b30.get('degraded') is True and b30.get('state') == 'degraded'
          and asb30.get('loaded') == 0 and asb30.get('degraded') is True and (b30.get('colliders') or {}).get('total') == 0
          and asb31.get('loaded') == 10 and asb31.get('degraded') is False and asb31.get('state') == 'ok' and (st.get('stage5') or {}).get('batch31', {}).get('glbLoaded') == 10,
          f"ready {info['ready']} degraded {st.get('degraded')} state {stt.get('state')} reasons {stt.get('reasons')} b30 {b30.get('glbLoaded')}/fail {len(b30.get('glbFailed') or [])} state {b30.get('state')} colliders {(b30.get('colliders') or {}).get('total')} b31 {asb31.get('loaded')}")
    ctx.close(); br.close()
    out['injection'] = inj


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
    d.text((pad, 12), '아덴성 내성 둔턱·주변 집 겹침 수정  |  v3.3.0 (before)  →  v3.4.0 (after)', font=f_head, fill=(255, 236, 200))
    rows = [('BEFORE  v3.3.0  ·  둔턱 좌우 집 4채 파묻힘 (최소 -6.13m)', 1, (255, 150, 130)),
            ('AFTER   v3.4.0  ·  둔턱↔주택 겹침 0 · 최소 여유 +2.19m', 2, (150, 255, 170))]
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


def build_wall_stairs_sheet(out=None):
    """3.4.0 성벽 순찰로 계단 4컷 시트(2×2) → downloads/act2-arden-wall-stairs-sheet.png (항공 컷에는 계단 4곳 번호 마커)"""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('wall-stairs sheet skipped: PIL missing', e); return None
    cw, ch, pad, head, lab = 960, 600, 18, 64, 46
    W = pad + 2 * (cw + pad); H = head + 2 * (lab + ch + pad) + 8
    sheet = Image.new('RGB', (W, H), (18, 16, 14)); d = ImageDraw.Draw(sheet)
    def font(sz, bold=True):
        for fp in ('/workspace/.fonts/NanumGothic-Bold.ttf' if bold else '/workspace/.fonts/NanumGothic-Regular.ttf',
                   '/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf'):
            try: return ImageFont.truetype(fp, sz)
            except Exception: pass
        return ImageFont.load_default()
    f_head, f_lab, f_col, f_mk = font(32), font(21), font(18, False), font(26)
    d.text((pad, 14), '아덴성 성밸 순찰로(allure) 석재 계단 4곳  |  v3.4.0 (2026-12-29)', font=f_head, fill=(255, 236, 200))
    mk = {}
    if out:
        for s in out.get('shots') or []:
            if s.get('id') == 'wallstair_overview' and s.get('markers'):
                for m in s['markers']:
                    mk[m['id']] = m
    order = {'outer_east': '1', 'outer_west': '2', 'inner_west': '3', 'inner_se': '4'}
    for i, (fn, label) in enumerate(WALL_STAIR_SHEET):
        r, c = divmod(i, 2)
        x0 = pad + c * (cw + pad); y0 = head + r * (lab + ch + pad)
        d.text((x0 + 2, y0 + 10), label, font=f_lab, fill=(255, 232, 180))
        y1 = y0 + lab
        d.rectangle((x0, y1, x0 + cw, y1 + ch), outline=(76, 68, 58))
        fp = f'{DOWNLOADS}/{fn}'
        if os.path.exists(fp):
            im = Image.open(fp).convert('RGB')
            sx = cw / im.size[0]; sy = ch / im.size[1]
            if im.size != (cw, ch): im = im.resize((cw, ch), Image.LANCZOS)
            sheet.paste(im, (x0, y1))
            if fn.endswith('overview.png') and mk:
                for sid, n in order.items():
                    m = mk.get(sid)
                    if not m or not m.get('front'): continue
                    mx = x0 + int(m['x'] * sx); my = y1 + int(m['y'] * sy)
                    d.ellipse((mx - 22, my - 22, mx + 22, my + 22), outline=(255, 210, 90), width=5)
                    d.ellipse((mx - 16, my - 16, mx + 16, my + 16), fill=(30, 20, 8))
                    d.text((mx, my - 1), n, font=f_mk, fill=(255, 226, 150), anchor='mm')
        else:
            d.text((x0 + 12, y1 + 12), 'missing: ' + fn, font=f_col, fill=(220, 90, 90))
    outp = f'{DOWNLOADS}/act2-arden-wall-stairs-sheet.png'
    sheet.save(outp); print('wall-stairs sheet', outp, sheet.size, flush=True)
    return outp


def build_banner_sheet():
    """3.5.1 왕실 고급 문장 깃발 before/after 시트 → downloads/act2-arden-banner-heraldry-before-after.png
       위: v3.5.0 기존 막대기 Y·세모 왕관 깃발(IMG_3648 실캡처 · 기준선 front · 기존 배너 컷) /
       아래: v3.5.1 신규 왕실 문장(gate · front · 512×768 문장 텍스처 단독)."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:
        print('banner sheet skipped: PIL missing', e); return None
    cw, ch, pad, head, lab = 620, 388, 16, 64, 40
    cols = 3
    W = pad + cols * (cw + pad); H = head + 2 * (lab + ch + pad) + 10
    sheet = Image.new('RGB', (W, H), (16, 14, 12)); d = ImageDraw.Draw(sheet)
    def font(sz, bold=True):
        for fp in ('/workspace/.fonts/NanumGothic-Bold.ttf' if bold else '/workspace/.fonts/NanumGothic-Regular.ttf',
                   '/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf'):
            try: return ImageFont.truetype(fp, sz)
            except Exception: pass
        return ImageFont.load_default()
    f_head, f_lab, f_col = font(30), font(21), font(17, False)
    d.text((pad, 14), '아덴성 왕실 깃발 — 막대기 문장 → 중세 고급 왕실 문장  |  v3.5.0 (before) → v3.5.1 (after)', font=f_head, fill=(255, 236, 200))
    cols_lab = ['① 바비칸 성문 (IMG_3648 구도)', '② 정면 전경 (바비칸 · 이중 성벽 · 내성)', '③ 문장 클로즈업']
    rows = [('BEFORE  v3.5.0 · 막대기 Y + 세모 왕관 아이콘 · 단색 판자 천', (255, 150, 130)),
            ('AFTER   v3.5.1 · 로열 블루 다마스크 + 골드 브로케이드 · 4분할 방패(사자·백합) · 고딕 왕관·등불 + 월계수 + 금술', (150, 255, 170))]
    before_png = f'{BANNER_BEFORE_DIR}/gate.png'; before_front = f'{BANNER_BEFORE_DIR}/front.png'
    def paste_cover(fp, x0, y1, box=None):
        if not os.path.exists(fp):
            d.text((x0 + 12, y1 + 12), 'missing: ' + os.path.basename(fp), font=f_col, fill=(220, 90, 90)); return
        im = Image.open(fp).convert('RGB')
        if box: im = im.crop(box)
        sw, sh = im.size
        k = max(cw / sw, ch / sh)
        nw, nh = max(cw, int(round(sw * k))), max(ch, int(round(sh * k)))
        im = im.resize((nw, nh), Image.LANCZOS)
        lx, ly = (nw - cw) // 2, (nh - ch) // 2
        sheet.paste(im.crop((lx, ly, lx + cw, ly + ch)), (x0, y1))
    def paste_contain(fp, x0, y1, box=None, bg=(24, 30, 48)):
        d.rectangle((x0, y1, x0 + cw, y1 + ch), fill=bg)
        if not os.path.exists(fp):
            d.text((x0 + 12, y1 + 12), 'missing: ' + os.path.basename(fp), font=f_col, fill=(220, 90, 90)); return
        im = Image.open(fp).convert('RGBA')
        if box: im = im.crop(box)
        sw, sh = im.size
        k = min((cw - 24) / sw, (ch - 16) / sh)
        nw, nh = int(round(sw * k)), int(round(sh * k))
        im = im.resize((nw, nh), Image.LANCZOS)
        sheet.paste(im, (x0 + (cw - nw) // 2, y1 + (ch - nh) // 2), im)
    for ri, (label, color) in enumerate(rows):
        y0 = head + ri * (lab + ch + pad)
        d.text((pad, y0 + 8), label, font=f_lab, fill=color)
        for ci in range(cols):
            x0 = pad + ci * (cw + pad); y1 = y0 + lab
            d.rectangle((x0, y1, x0 + cw, y1 + ch), outline=(76, 68, 58))
            if ri == 0 and ci == 0:
                paste_cover(BANNER_BEFORE_PHOTO, x0, y1)
            elif ri == 1 and ci == 0:
                paste_cover(f'{DOWNLOADS}/act2-arden-mound-house-gate.png', x0, y1)
            elif ri == 0 and ci == 1:
                paste_cover(before_front, x0, y1)
            elif ri == 1 and ci == 1:
                paste_cover(f'{DOWNLOADS}/act2-arden-banner-heraldry-front.png', x0, y1)
            elif ri == 0 and ci == 2:
                paste_contain(before_png, x0, y1, box=(690, 0, 830, 170))
            else:
                paste_contain(f'{DOWNLOADS}/act2-arden-banner-heraldry-crest-texture.png', x0, y1)
            d.rectangle((x0 + 6, y1 + 6, x0 + 6 + 268, y1 + 30), fill=(0, 0, 0))
            d.text((x0 + 12, y1 + 9), cols_lab[ci], font=f_col, fill=(240, 230, 210))
    outp = f'{DOWNLOADS}/act2-arden-banner-heraldry-before-after.png'
    sheet.save(outp); print('banner sheet', outp, sheet.size, flush=True)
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
            if not wanted or any(s[0] in wanted for s in SHOTS if s[0] in ('citadel', 'overview', 'market')):
                build_before_after()
            if not wanted or any(s[0].startswith('wallstair_') for s in SHOTS if s[0] in wanted):
                build_wall_stairs_sheet(out)
            if not wanted or any(s[0] in wanted for s in SHOTS if s[0] in ('bannergate', 'bannercrest', 'bannerfront')):
                build_banner_sheet()
        if not args.no_qa:
            run_qa(pw, base, out)
        if not args.no_qa:
            run_mobile_qa(pw, base, out)
        if not args.no_qa:
            run_injection_qa(pw, base, out)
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
    inj = out.get('injection')
    if inj:
        print(f"INJECTION QA {inj['passed']}/{inj['passed'] + inj['failed']} PASS")
    srv.shutdown()


if __name__ == '__main__':
    main()
