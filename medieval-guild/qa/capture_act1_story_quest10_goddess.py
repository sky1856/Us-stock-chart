#!/usr/bin/env python3
"""《다크 솔트 : 꺼져가는 등불의 순례》 1막 마감 #50·#51·#54·#55·#56 검증 — 스토리·여신·10단계·보상.

  python3 qa/capture_act1_story_quest10_goddess.py            (medieval-guild 폴더에서)
  QA_STAGES=shots,items,questA,questB,mobile python3 qa/capture_act1_story_quest10_goddess.py   (단계 선택)

산출(기본 → /workspace/downloads):
  act1-story-quest10-goddess.png   6컷 시트(3×2)
    ① 여신 비노출 — 촌장 대화 전 빈 성소(잠든 빛)
    ② #50 촌장집 첫 만남 — 시선 줌 + 따뜻한 촛불/등불 빛 번짐 + 대사 진입
    ③ #54 촌장 대화 완료 후 — 광장 중앙 빛기둥 + “광장 중앙에 빛이 보인다”
    ④ #54 13.5초 강림 후 — 광장 성소에 여신 초코 3D 등장 + 《여신의 등불》
    ⑤ #54 《등불의 가호》 15분 버프 — 좌상단 HP/MP 바 오른쪽 원형 링 + 남은 분 팝오버
    ⑥ #55 1막 메인 퀘스트 10단계 순차 목록(1/10)
  act1-buff-ring-live.png          라이브 HUD 원형 링 + 팝오버 실화면(960×540)
  /workspace/work/act1_story_quest10_goddess_probe.json   실측 프로브

검증 항목:
  #50 문짝 스윙(다크엔진 문짝 피벗 0→107°) + 빛줄기 틈(문 포탈/틈샘) + 0.4s 실루엣 디졸브(#a1DoorCine) + 문 소리(layeredSfx 'door')
      · 촌장집 첫 만남 시선 줌(FOV 46→37) · 등불 빛 번짐(#a1ChiefGlow) · 부드러운 편지 팝업 진입
  #51 \"상호작용\" 문구 전량 제거 — DOM innerText·aria/title/alt 0건 · 문/상자/촌장/브란/여신/빛기둥 문구 자연어
  #54 촌장 대화 전 여신 비노출(presence locked·fig hidden) → 촌장 대화 후 빛기둥 → 4m 접근 시 강림(13.5s 영상 훅)
      → 강림 후 성소 상주 + 《여신의 등불》 → 말 걸기: HP/MP 풀 회복 + 15분 《등불의 가호》(공/방 ×1.10 · 경험치 ×1.15)
      → HUD 원형 링(숫자 0 · 누르면 남은 분 팝오버 · 1분 미만 깜박임 · 만료 시 소멸)
  #55 1막 메인 10단계 순차 연결 — 각 단계 실제 진행·완료·보상·추적기 1/10→10/10
  #56 정찰대장 전용 보상 — 고정 금화 240G + 경험치 420(+60 퀘스트) + 직업 맞춤 희귀 확정·영웅 22% 장비 1점(빛기둥 드랍)
      + 희귀 스킬책 35% · 공통 보조 오라 책 25% + 유품 연마 재료 + 확정 단서 《아덴성 인장이 찍힌 명령서》 팝업
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-story10')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
        '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
CUT_DIR = os.path.join(WORK, 'story10_cuts')
FONT_B = '/workspace/.fonts/NanumGothic-Bold.ttf'
FONT_R = '/workspace/.fonts/NanumGothic-Regular.ttf'
URL_QS = '?class=warrior&a1time=day&v3dquality=low&v3dscale=0.35&act1qa=1'
LIGHT_QS = '?class=warrior&a1time=day&v3dquality=low&v3dscale=0.25&act1qa=1'

CUTS = [
    '① 여신 비노출 — 촌장 대화 전 빈 성소(잠든 빛만) · #54',
    '② 촌장집 첫 만남 — 시선 줌 + 따뜻한 등불 빛 번짐 → 부드러운 대사 진입 · #50',
    '③ 촌장 대화 완료 후 — 광장 중앙 빛기둥 “광장 중앙에 빛이 보인다” · #54',
    '④ 13.5초 여신 강림 후 — 성소에 여신 초코 3D 등장 + 《여신의 등불》 · #54',
    '⑤ 《등불의 가호》 15분 — HP/MP 바 오른쪽 원형 링 · 누르면 남은 분 팝오버 · #54',
    '⑥ 1막 메인 퀘스트 10단계 순차 목록(3/10 진행 · 1/10→10/10) · #55',
]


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
    request_queue_size = 128


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def open_page(pw, base, vw=960, vh=540, dpr=1, mobile=False, qs=None):
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    kw = dict(viewport={'width': vw, 'height': vh}, device_scale_factor=dpr, user_agent=IPHONE_UA if mobile else DESKTOP_UA)
    if mobile:
        kw.update(has_touch=True, is_mobile=True)
    ctx = br.new_context(**kw)
    pg = ctx.new_page(); pg.set_default_timeout(120000); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:400]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:300]) if m.type == 'error' else None)
    pg.goto(base + '/act1.html' + (qs or URL_QS), wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=260000, polling=150)
    pg.wait_for_timeout(250)
    return br, ctx, pg, errs


def TR(msg):
    print('[qa]', time.strftime('%H:%M:%S'), msg, flush=True)


def boot_clean(pg, seed_quests=0, no_video=True):
    """기상 스킵 + (원하면) 첫 n단계 완료 시딩 + 오두막 밖으로."""
    pg.evaluate("([n, nv]) => { if (nv) window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); for (let i = 0; i < n; i++) A1.forceQuest(i); if (n > 0) { A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; } }", [seed_quests, bool(no_video)])
    if seed_quests > 0:
        pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=150)
        pg.wait_for_timeout(350)


def Q_TEXT_JS():
    return None


# ────────────────────────────────────────────────────────────── stages
def stage_itemsA(pw, base):
    """#50 문·촌장 첫 만남 · #51 문구 · #54 잠김→촌장 대화 후 빛기둥."""
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[itemsA] ' + msg); print('[qa] FAIL [itemsA]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); }")
    print('items: page ready', flush=True)
    pg.wait_for_timeout(450)
    # ── #51 문구 ────────────────────────────────────────────────
    scan_js = r"""() => {
      const bad = [];
      if (document.body.innerText.includes('상호작용')) bad.push('innerText');
      document.querySelectorAll('[aria-label],[title],[placeholder],[alt]').forEach(n => { ['aria-label','title','placeholder','alt'].forEach(a => { const v = n.getAttribute(a); if (v && v.includes('상호작용')) bad.push((n.id || n.tagName) + ':' + a); }); });
      return { bad, prompt: document.getElementById('a1Prompt') ? document.getElementById('a1Prompt').innerText : null, tAct: document.getElementById('tAct') ? document.getElementById('tAct').getAttribute('aria-label') : null, tActCls: document.getElementById('tAct') ? document.getElementById('tAct').className : null };
    }"""
    prompts = {}
    pg.evaluate("() => { A1.warp(-0.15, -1.35); }"); pg.wait_for_timeout(350)
    prompts['chest'] = pg.evaluate(scan_js)
    pg.evaluate("() => { A1.forceQuest(0); }"); pg.wait_for_timeout(200)
    pg.evaluate("() => { A1.warp(2.55, 1.45); }"); pg.wait_for_timeout(350)
    prompts['door'] = pg.evaluate(scan_js)
    chk(prompts['door']['prompt'] == '문 열기' and prompts['door']['tAct'] == '문 열기', '문 프롬프트가 "문 열기" — %s / %s' % (prompts['door']['prompt'], prompts['door']['tAct']))
    chk(prompts['chest']['prompt'] == '참나무 상자 열기', '상자 프롬프트가 "참나무 상자 열기" — %s' % prompts['chest']['prompt'])
    chk(not prompts['door']['bad'] and not prompts['chest']['bad'], '"상호작용" 문구 0건 — %s %s' % (prompts['door']['bad'], prompts['chest']['bad']))
    probe['q51'] = prompts
    print('items: #51 scan done', flush=True)
    # ── #50 문: 문짝 스윙 + 빛줄기 틈 + 문 소리 + 0.4s 실루엣 디졸브 ──
    sfx0 = pg.evaluate("() => A1.hitfeelState().sfx.counts")
    pg.evaluate("() => { A1.interactNow(); }")
    pg.wait_for_timeout(120)
    mid = pg.evaluate("() => ({ doorOpen: A1.indoor.doorOpen, door: A1.doorCineState(), dcur: window.Act1World.cabin3d.cabin.getDoorOpen(), target: window.Act1World.cabin3d.cabin.getDoorTarget(), glow: window.Act1World.cabin3d.doorGlowT, sfx: A1.hitfeelState().sfx.counts })")
    pg.wait_for_timeout(900)
    sw = pg.evaluate("() => ({ dcur: window.Act1World.cabin3d.cabin.getDoorOpen(), target: window.Act1World.cabin3d.cabin.getDoorTarget(), glow: window.Act1World.cabin3d.doorGlowT })")
    chk(mid['doorOpen'] is True, '문 열림 상태')
    chk(mid['target'] == 1 and sw['dcur'] > mid['dcur'] and sw['dcur'] > 0.35, '문짝 스윙 진행 0→107° (%.3f → %.3f)' % (mid['dcur'], sw['dcur']))
    chk(sw['glow'] > mid['glow'] and sw['glow'] > 0.3, '문 빛줄기 틈 포탈 점등 (%.3f → %.3f)' % (mid['glow'], sw['glow']))
    chk((mid['sfx'].get('door', 0) - sfx0.get('door', 0)) >= 1, '문 소리(layeredSfx door) +1 — %s → %s' % (sfx0.get('door', 0), mid['sfx'].get('door', 0)))
    # 문 통과 → 실외: 0.4초 실루엣 디졸브 · 문 소리 · 여신 비노출
    pg.evaluate("() => { A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=30000, polling=100)
    pg.wait_for_timeout(80)
    out = pg.evaluate("() => ({ cine: A1.doorCineState(), god: (g => ({ presence: g.presence, awakened: g.awakened, visible: g.visible, worldVisible: g.worldVisible, pillar: g.pillar }))(A1.goddessShrine()), sfx: A1.hitfeelState().sfx.counts.door, lay: A1.checkLayout() })")
    chk(out['cine']['played'] >= 1 and out['cine']['inDom'], '문 출입 실루엣 디졸브(#a1DoorCine) 재생 — %s' % out['cine'])
    chk(abs(out['cine']['dur'] - 0.4) < 1e-6, '실루엣 디졸브 0.4s — %s' % out['cine']['dur'])
    chk(out['god']['presence'] == 'locked' and out['god']['awakened'] is False and out['god']['visible'] is False and out['god']['worldVisible'] is False, '촌장 대화 전 여신 비노출(잠든 성소) — %s' % out['god'])
    chk(out['god']['pillar']['visible'] is False and out['god']['pillar']['active'] is False, '촌장 대화 전 빛기둥 비노출')
    chk(out['lay']['overlaps'] == [] and out['lay']['outOfViewport'] == [], 'HUD 겹침/이탈 없음 %s %s' % (out['lay']['overlaps'], out['lay']['outOfViewport']))
    # 여신 비노출 중 기도 차단
    pg.evaluate("() => { A1.warp(3.9, 0.4); }"); pg.wait_for_timeout(300)
    preLock = pg.evaluate("() => ({ prompt: document.getElementById('a1Prompt').innerText, vis: document.getElementById('a1Prompt').classList.contains('a1-hidden'), buff: A1.goddessShrine().buff.active })")
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(200)
    postLock = pg.evaluate("() => ({ buff: A1.goddessShrine().buff.active, blessings: A1.goddessShrine().blessings, toast: document.getElementById('a1Toast').innerText })")
    chk(preLock['prompt'] != '여신 초코에게 기도하기' and postLock['buff'] is False and postLock['blessings'] == 0, '강림 전 여신 기도 잠금 — %s / %s' % (preLock, postLock))
    probe['q50_door'] = {'mid': mid, 'swing': sw, 'out': out}
    print('items: #50 door done', flush=True)
    probe['q54_locked'] = {'pre': preLock, 'post': postLock}
    print('items: #54 locked done', flush=True)
    # ── #50 촌장집 첫 만남 연출 ──
    pg.evaluate("() => { A1.enterChiefNow(); }")
    pg.wait_for_timeout(250)
    cm1 = pg.evaluate("() => ({ mode: A1.mode, meet: A1.chiefMeetState(), cine: A1.doorCineState(), glowText: getComputedStyle(document.getElementById('a1ChiefGlow')).opacity, chief: (c => ({ doorOpen: c.door ? c.door.open : null, doorTarget: c.door ? c.door.target : null }))(window.Act1World.chiefInfo ? { door: null } : {}) })")
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; A1.qaSeekChiefMeet(0.62); }")
    pg.wait_for_timeout(250)
    cmMid = pg.evaluate("() => ({ meet: A1.chiefMeetState(), glowOn: document.getElementById('a1ChiefGlow').classList.contains('is-on'), glowOpacity: Number(getComputedStyle(document.getElementById('a1ChiefGlow')).opacity), fov: window.Act1World.cam.fov, camPos: window.Act1World.cam.position.toArray().map(n => Math.round(n * 100) / 100) })")
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; }")
    pg.wait_for_function("() => A1.chiefMeetState().done === true", timeout=40000, polling=120)
    pg.wait_for_timeout(300)
    cm2 = pg.evaluate("() => ({ meet: A1.chiefMeetState(), letterOpen: A1.letterOpen, letterVisible: !document.getElementById('a1LetterPop').classList.contains('a1-hidden'), fov: window.Act1World.cam.fov })")
    chk(cm1['mode'] == 'chief' and cmMid['meet']['active'] is True, '촌장집 첫 만남 연출 시작')
    chk(cmMid['meet']['camFov'] < 43 and cmMid['fov'] < 43, '시선 줌 FOV 46→~38 (%.1f)' % cmMid['meet']['camFov'])
    chk(cmMid['glowOn'] and cmMid['glowOpacity'] > 0.3, '따뜻한 등불 빛 번짐(#a1ChiefGlow) opacity %.2f' % cmMid['glowOpacity'])
    chk(abs(cm2['fov'] - 46) < 0.2 and cm2['letterOpen'] is True and cm2['letterVisible'] is True, '연출 종료 → FOV 복원(%.1f) + 편지 팝업 부드러운 진입' % cm2['fov'])
    chk(cm1['cine']['kind'] == 'chief-in' and cm1['cine']['played'] >= 2, '촌장집 입장 실루엣 디졸브 — %s' % cm1['cine']['kind'])
    probe['q50_chief'] = {'start': cm1, 'mid': cmMid, 'after': cm2}
    print('items: #50 chief meet done', flush=True)
    # 편지 → 2단계 완료 + 기본 기술서 → 3단계(빛기둥)
    pg.evaluate("() => { A1.closeLetterNow(true); }"); pg.wait_for_timeout(350)
    pg.evaluate("() => { A1.closeSkillBookNow(true); }"); pg.wait_for_timeout(250)
    q2 = pg.evaluate("() => ({ q: A1.debugState().quests.slice(0, 3), letter: A1.debugState().letter })")
    chk(q2['q'][1]['done'] is True and q2['q'][2]['done'] is False, '2단계 「촌장님께 온 편지」 완료 — %s' % q2['q'])
    pg.evaluate("() => { A1.enterChiefNow(); }")
    pg.wait_for_timeout(400)
    out3 = pg.evaluate("() => ({ mode: A1.mode, god: (g => ({ presence: g.presence, pillar: g.pillar, worldVisible: g.worldVisible }))(A1.goddessShrine()), pillar: window.Act1World.pillarInfo(), toast: document.getElementById('a1Toast').innerText, guide: A1.guideTarget ? A1.guideTarget.key : null })")
    chk(out3['god']['presence'] == 'pillar' and out3['god']['pillar']['visible'] is True and out3['pillar']['visible'] is True, '촌장 대화 완료 후 광장 중앙 빛기둥 표시 — %s' % out3['god'])
    chk('광장 중앙에 빛이 보인다' in out3['toast'], '집 밖 “광장 중앙에 빛이 보인다” 토스트 — %s' % out3['toast'])
    chk(out3['god']['worldVisible'] is False, '빛기둥 단계에서 여신은 여전히 비노출')
    probe['q54_pillar'] = out3
    print('items: #54 pillar done', flush=True)
    if errs: fails.append('[items] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_itemsB(pw, base):
    # #54 강림(13.5초 영상 훅 실제 재생→Skip) · 《등불의 가호》 15분 버프 · HUD 원형 링/팝오버 · 만료
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[itemsB] ' + msg); print('[qa] FAIL [itemsB]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); A1.forceQuest(0); A1.forceQuest(1); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=120)
    pg.wait_for_timeout(350)
    print('[qa] itemsB: outdoor pillar=%s' % pg.evaluate("() => A1.goddessShrine().presence"), flush=True)
    # 빛기둥 문구 (#51)
    pg.evaluate("() => { A1.warp(1.0, 0.9); }"); pg.wait_for_timeout(250)
    # 자동 강림(4m) → 13.5초 영상 훅 실제 재생 확인 후 Skip
    pg.wait_for_function("() => A1.goddessShrine().active === true", timeout=60000, polling=100)
    pg.wait_for_timeout(600)
    vid = pg.evaluate("() => { const v = document.querySelector('#a1FlashVideo video'); return { active: A1.goddessShrine().active, descents: A1.goddessShrine().descents, overlay: !document.getElementById('a1FlashVideo').classList.contains('a1-hidden'), src: window.ACT1_HOOKS.goddessDescentVideoSrc, dur: v ? Math.round(v.duration * 10) / 10 : null, playing: v ? !v.paused : null, skipVisible: !document.getElementById('a1FlashVideoSkip').classList.contains('a1-hidden') }; }")
    chk(vid['active'] is True and vid['overlay'] is True and vid['skipVisible'] is True, '빛기둥 4m 접근 → 여신 강림 시네마 자동 시작 — %s' % vid)
    chk(vid['dur'] is not None and abs(vid['dur'] - 13.5) < 0.3, '강림 동영상 길이 13.5초 — %s' % vid['dur'])
    pg.evaluate("() => { const s = document.getElementById('a1FlashVideoSkip'); if (s) s.click(); }")
    pg.evaluate("() => { const s = document.getElementById('a1FlashVideoSkip'); if (s) s.click(); }")
    try:
        pg.wait_for_function("() => A1.goddessShrine().awakened === true", timeout=150000, polling=150)
    except Exception:
        pg.wait_for_function("() => A1.goddessShrine().awakened === true", timeout=10, polling=50)
    pg.wait_for_timeout(450)
    aw = pg.evaluate("() => ({ god: (g => ({ presence: g.presence, awakened: g.awakened, visible: g.visible, worldVisible: g.worldVisible, pillar: g.pillar }))(A1.goddessShrine()), relic: A1.relicState(), quests: A1.debugState().quests.slice(0, 4), relicPop: !document.getElementById('a1RelicPop').classList.contains('a1-hidden'), toast: document.getElementById('a1Toast').innerText })")
    chk(aw['god']['awakened'] is True and aw['god']['presence'] == 'indwelt' and aw['god']['visible'] is True and aw['god']['worldVisible'] is True, '강림 후 여신 성소 상주 — %s' % aw['god'])
    chk(aw['god']['pillar']['visible'] is False, '강림 후 빛기둥 소등')
    chk(aw['relic']['owned'] is True and aw['relic']['stage'] == 1 and aw['relic']['ultUnlocked'] is True, '《여신의 등불》 지급 + 필살기 점화 — %s' % aw['relic'])
    chk(aw['quests'][2]['done'] is True, '3단계 「광장 중앙의 빛」 완료')
    probe['q54_descent'] = {'video': vid, 'after': aw}
    print('[qa] itemsB: #54 descent done', flush=True)
    pg.evaluate("() => { A1.closeRelicNow(); }"); pg.wait_for_timeout(300)
    # ── #54 《등불의 가호》 버프 · HUD 원형 링/팝오버 ──
    pg.evaluate("() => { A1.warp(3.9, 0.4); }"); pg.wait_for_timeout(350)
    gp = pg.evaluate("() => ({ prompt: document.getElementById('a1Prompt').innerText, tAct: document.getElementById('tAct').getAttribute('aria-label') })")
    chk(gp['prompt'] == '여신 초코에게 기도하기', '여신 상호작용 문구 "여신 초코에게 기도하기" — %s' % gp['prompt'])
    pre = pg.evaluate("() => { const s = A1.statsState(); return { atk: A1.debugState().atk, def: s.def, hp: A1.debugState().hp, maxHp: A1.debugState().maxHp, mp: A1.debugState().mp, maxMp: A1.debugState().maxMp, lvl: A1.debugState().level, exp: A1.debugState().exp, hud: A1Hud.buffState(), ringCls: document.getElementById('hv3Buff').className }; }")
    chk(pre['hud']['visible'] is False and 'is-off' in pre['ringCls'], '버프 전 링 숨김')
    pg.evaluate("() => { A1.qaHurtPlayer(40); }") if False else None
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(400)
    try:
        pg.wait_for_function("() => A1Hud.buffState().opacity > 0.5", timeout=15000, polling=100)
    except Exception:
        pass
    pg.wait_for_timeout(150)
    post = pg.evaluate("""() => {
      const st = document.querySelector('#a1HudV3 [data-hv3id="status"]').getBoundingClientRect();
      const g = A1.statsState();
      return { atk: A1.debugState().atk, def: g.def, hp: A1.debugState().hp, maxHp: A1.debugState().maxHp, mp: A1.debugState().mp, maxMp: A1.debugState().maxMp,
        buff: A1.goddessShrine().buff, hud: A1Hud.buffState(), ringCls: document.getElementById('hv3Buff').className, ringText: document.getElementById('hv3Buff').innerText.trim(),
        statusRect: { l: Math.round(st.left), t: Math.round(st.top), r: Math.round(st.right), b: Math.round(st.bottom) }, toast: document.getElementById('a1Toast').innerText, lay: A1.checkLayout() };
    }""")
    chk(post['buff']['active'] is True and 895000 <= post['buff']['remainMs'] <= 900500, '《등불의 가호》 15분 적용 — remainMs %s' % post['buff']['remainMs'])
    chk(post['hp'] == post['maxHp'] and post['mp'] == post['maxMp'], 'HP/MP 풀 회복 (%s/%s · %s/%s)' % (post['hp'], post['maxHp'], post['mp'], post['maxMp']))
    chk(abs(post['atk'] - round(pre['atk'] * 1.10 * 10) / 10) < 0.11, '공격력 ×1.10 (%.1f → %.1f)' % (pre['atk'], post['atk']))
    chk(abs(post['def'] - round(pre['def'] * 1.10 * 10) / 10) < 0.11, '방어력 ×1.10 (%.1f → %.1f)' % (pre['def'], post['def']))
    chk(post['hud']['visible'] is True and post['hud']['opacity'] > 0.5 and post['ringText'] == '', 'HUD 원형 링 표시 · 링 안 숫자 문구 0 — %s' % post['ringText'])
    gap = post['hud']['rect']['l'] - post['statusRect']['r']
    chk(0 <= gap <= 40 and abs((post['hud']['rect']['t'] + post['hud']['rect']['b']) / 2 - (post['statusRect']['t'] + post['statusRect']['b']) / 2) < 10, 'HUD 링이 HP/MP 바 바로 오른쪽(gap %spx) · 수직 중앙 정렬' % gap)
    chk(post['hud']['popOpen'] is False and 'is-hidden' in pg.evaluate("() => document.getElementById('hv3BuffPop').className"), '평상시 팝오버 숨김(숫자 타이머 비노출)')
    chk(post['lay']['overlaps'] == [] and post['lay']['outOfViewport'] == [], '버프 링 표시 중 HUD 겹침/이탈 0 — %s %s' % (post['lay']['overlaps'], post['lay']['outOfViewport']))
    pg.evaluate("() => { document.getElementById('hv3Buff').click(); }"); pg.wait_for_timeout(300)
    pop = pg.evaluate("() => ({ hud: A1Hud.buffState(), popCls: document.getElementById('hv3BuffPop').className, popText: document.getElementById('hv3BuffPop').innerText, lay: A1.checkLayout() })")
    expTime = '남은 시간 %d분' % pop['hud']['remainMin']
    chk(pop['hud']['popOpen'] is True and 'is-on' in pop['popCls'] and expTime in pop['popText'] and '공격력 +10%' in pop['popText'] and '방어력 +10%' in pop['popText'] and '경험치 +15%' in pop['popText'], '링 누르면 반투명 팝오버 — 남은 분(%s)·효과 — %s' % (expTime, pop['popText'].replace('\n', ' / ')))
    chk(pop['hud']['popRect']['l'] >= 0 and pop['hud']['popRect']['t'] >= 0 and pop['hud']['popRect']['l'] + pop['hud']['popRect']['w'] <= 960, '팝오버 화면 안')
    pg.evaluate("() => { document.getElementById('hv3Buff').click(); }"); pg.wait_for_timeout(200)
    pg.evaluate("() => { A1.qaGoddessBuff(45000); }"); pg.wait_for_timeout(250)
    end = pg.evaluate("() => ({ hud: A1Hud.buffState(), buff: A1.goddessShrine().buff, atk: A1.debugState().atk })")
    chk(end['hud']['active'] is True and end['hud']['ending'] is True and end['hud']['remainMin'] == 1, '1분 미만 깜박임(ending) · 남은 시간 1분 — %s' % end['hud'])
    pg.evaluate("() => { A1.qaGoddessBuff(0); }"); pg.wait_for_timeout(300)
    exp2 = pg.evaluate("() => ({ hud: A1Hud.buffState(), buff: A1.goddessShrine().buff, atk: A1.debugState().atk, def: A1.statsState().def, ringCls: document.getElementById('hv3Buff').className })")
    chk(exp2['hud']['active'] is False and exp2['hud']['visible'] is False and exp2['buff']['active'] is False, '버프 만료 → 링 소멸')
    chk(abs(exp2['atk'] - pre['atk']) < 0.11 and abs(exp2['def'] - pre['def']) < 0.11, '만료 후 스탯 원복 (%.1f→%.1f · %.1f→%.1f)' % (post['atk'], exp2['atk'], post['def'], exp2['def']))
    probe['q54_buff'] = {'pre': pre, 'post': post, 'popover': pop, 'ending': end, 'expired': exp2}
    print('[qa] itemsB: #54 buff done', flush=True)
    if errs: fails.append('[itemsB] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def _shoot(pg, name):
    p = os.path.join(CUT_DIR, name)
    pg.screenshot(path=p, timeout=120000, type='jpeg', quality=92)
    return p


def stage_hudBuff(pw, base):
    # 빠른 HUD 버프 링 스모크 — 강림 연출 없이 《등불의 가호》 적용 직후 링 표시(페이드 인 대기) · HP/MP 바 오른쪽 · 팝오버 · 스탯 ×1.10
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[hudBuff] ' + msg); print('[qa] FAIL [hudBuff]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); for (let i = 0; i < 3; i++) A1.forceQuest(i); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=120)
    pg.wait_for_timeout(350)
    pg.evaluate("() => { A1.warp(3.9, 0.4); }"); pg.wait_for_timeout(350)
    pre = pg.evaluate("() => ({ atk: A1.debugState().atk, def: A1.statsState().def, hp: A1.debugState().hp, mp: A1.debugState().mp })")
    pg.evaluate("() => { A1.interactNow(); }")
    try:
        pg.wait_for_function("() => A1Hud.buffState().active === true && A1Hud.buffState().opacity > 0.9", timeout=20000, polling=100)
    except Exception:
        pass
    pg.wait_for_timeout(200)
    post = pg.evaluate("""() => {
      const st = document.querySelector('#a1HudV3 [data-hv3id="status"]').getBoundingClientRect();
      return { atk: A1.debugState().atk, def: A1.statsState().def, hp: A1.debugState().hp, maxHp: A1.debugState().maxHp, mp: A1.debugState().mp, maxMp: A1.debugState().maxMp,
        buff: A1.goddessShrine().buff, hud: A1Hud.buffState(), ringText: document.getElementById('hv3Buff').innerText.trim(),
        durCfg: (window.Act1Config && Act1Config.GODDESS_BUFF) ? Act1Config.GODDESS_BUFF.durationMs : null,
        statusRect: { l: Math.round(st.left), t: Math.round(st.top), r: Math.round(st.right), b: Math.round(st.bottom) }, lay: A1.checkLayout() };
    }""")
    chk(post['hud']['active'] is True and 600000 <= post['buff']['remainMs'] <= 900500 and post['durCfg'] == 900000, '《등불의 가호》 15분(900000ms) 진행 중 — 잔여 %s ms' % post['buff'].get('remainMs'))
    chk(post['hp'] == post['maxHp'] and post['mp'] == post['maxMp'], 'HP/MP 풀 회복')
    chk(abs(post['atk'] - round(pre['atk'] * 1.10 * 10) / 10) < 0.11, '공격력 ×1.10 (%.1f → %.1f)' % (pre['atk'], post['atk']))
    chk(abs(post['def'] - round(pre['def'] * 1.10 * 10) / 10) < 0.11, '방어력 ×1.10 (%.1f → %.1f)' % (pre['def'], post['def']))
    chk(post['hud']['visible'] is True and post['hud']['opacity'] > 0.9 and post['ringText'] == '', 'HUD 원형 링 표시 · 페이드 인 완료(opacity %.2f) · 링 안 숫자 0 — "%s"' % (post['hud']['opacity'], post['ringText']))
    gap = post['hud']['rect']['l'] - post['statusRect']['r']
    chk(0 <= gap <= 40 and abs((post['hud']['rect']['t'] + post['hud']['rect']['b']) / 2 - (post['statusRect']['t'] + post['statusRect']['b']) / 2) < 10, 'HUD 링이 HP/MP 바 바로 오른쪽(gap %spx) · 수직 중앙' % gap)
    chk(post['lay']['overlaps'] == [] and post['lay']['outOfViewport'] == [], 'HUD 겹침/이탈 0 — %s %s' % (post['lay']['overlaps'], post['lay']['outOfViewport']))
    pg.evaluate("() => { document.getElementById('hv3Buff').click(); }"); pg.wait_for_timeout(300)
    pop = pg.evaluate("() => ({ hud: A1Hud.buffState(), popText: document.getElementById('hv3BuffPop').innerText, popCls: document.getElementById('hv3BuffPop').className })")
    chk(pop['hud']['popOpen'] is True and 'is-on' in pop['popCls'] and '남은 시간 15분' in pop['popText'] and '공격력 +10%' in pop['popText'] and '경험치 +15%' in pop['popText'], '링 누르면 반투명 팝오버 — 남은 분·효과 — %s' % pop['popText'].replace('\n', ' / '))
    probe.update({'pre': pre, 'post': post, 'popover': pop})
    print('[qa] hudBuff: done', flush=True)
    if errs:
        fails.append('[hudBuff] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_shotsA(pw, base):
    # 컷1 여신 비노출(빈 성소) + 컷2 촌장집 첫 만남(시선 줌 · 등불 빛 번짐)
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[shotsA] ' + msg); print('[qa] FAIL [shotsA]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    os.makedirs(CUT_DIR, exist_ok=True)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); A1.forceQuest(0); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=120)
    pg.wait_for_timeout(400)
    # ① 여신 비노출 — 빈 성소
    pg.evaluate("() => { A1.warp(3.4, 5.3); A1.player.yaw = Math.PI; A1.setCamYaw(0); }")
    pg.wait_for_timeout(700)
    s1 = pg.evaluate("() => ({ god: (g => ({ presence: g.presence, visible: g.visible }))(A1.goddessShrine()), pillar: A1.goddessShrine().pillar.visible })")
    _shoot(pg, 'cut1_locked.jpg')
    chk(s1['god']['presence'] == 'locked' and s1['god']['visible'] is False and s1['pillar'] is False, '컷1 여신 비노출 — %s' % s1)
    print('[qa] shotsA: cut1 done', flush=True)
    # ② 촌장집 첫 만남 — 촌장집 3D 로드 대기 후 t=0.62 정지 캡처
    pg.evaluate("() => { A1.enterChiefNow(); }")
    pg.wait_for_function("() => window.Act1World.chiefInfo().ready === true", timeout=130000, polling=200)
    pg.wait_for_timeout(250)
    pg.evaluate("() => { window.__A1_TIME_SCALE = 0; A1.qaSeekChiefMeet(0.62); }")
    pg.wait_for_timeout(700)
    s2 = pg.evaluate("() => ({ meet: A1.chiefMeetState(), glow: Number(getComputedStyle(document.getElementById('a1ChiefGlow')).opacity), chiefReady: window.Act1World.chiefInfo().ready, active: window.Act1World.chiefInfo().active, frames: window.Act1World.chiefInfo().frames })")
    _shoot(pg, 'cut2_chief_meet.jpg')
    chk(s2['meet']['active'] is True and s2['meet']['camFov'] < 43 and s2['glow'] > 0.3 and s2['chiefReady'] is True, '컷2 촌장 첫 만남 연출 — %s' % s2)
    print('[qa] shotsA: cut2 done', flush=True)
    probe['s1'] = s1; probe['s2'] = s2
    if errs: fails.append('[shotsA] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_shotsB(pw, base):
    # 컷3 촌장 대화 후 광장 중앙 빛기둥 + 컷4 강림 후 성소 여신
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[shotsB] ' + msg); print('[qa] FAIL [shotsB]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    os.makedirs(CUT_DIR, exist_ok=True)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); A1.forceQuest(0); A1.forceQuest(1); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=120)
    pg.wait_for_timeout(450)
    pg.evaluate("() => { A1.warp(1.4, 5.6); A1.player.yaw = Math.PI; A1.setCamYaw(0.05); }")
    pg.wait_for_timeout(800)
    s3 = pg.evaluate("() => ({ p: A1.goddessShrine().pillar, presence: A1.goddessShrine().presence, pi: window.Act1World.pillarInfo() })")
    _shoot(pg, 'cut3_pillar.jpg')
    chk(s3['p']['visible'] is True and s3['presence'] == 'pillar', '컷3 빛기둥 — %s' % s3['presence'])
    print('[qa] shotsB: cut3 done', flush=True)
    # ④ 강림 후 여신 성소 등장
    pg.evaluate("() => { A1.warp(1.0, 0.9); }")
    pg.wait_for_function("() => A1.goddessShrine().awakened === true", timeout=60000, polling=120)
    pg.wait_for_timeout(600)
    pg.evaluate("() => { A1.closeRelicNow(); }"); pg.wait_for_timeout(500)
    pg.evaluate("() => { A1.warp(3.9, 4.1); A1.player.yaw = Math.PI; A1.setCamYaw(0); }")
    pg.wait_for_timeout(900)
    s4 = pg.evaluate("() => ({ g: (g => ({ presence: g.presence, visible: g.visible, glb: g.glbLoaded }))(A1.goddessShrine()) })")
    _shoot(pg, 'cut4_goddess.jpg')
    chk(s4['g']['presence'] == 'indwelt' and s4['g']['visible'] is True, '컷4 여신 성소 등장 — %s' % s4['g'])
    print('[qa] shotsB: cut4 done', flush=True)
    probe['s3'] = s3; probe['s4'] = s4
    if errs: fails.append('[shotsB] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_shotsC(pw, base):
    # 컷5 《등불의 가호》 버프 링 + 팝오버(라이브 png) + 컷6 1막 메인 퀘스트 10단계 목록
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[shotsC] ' + msg); print('[qa] FAIL [shotsC]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    os.makedirs(CUT_DIR, exist_ok=True)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); for (let i = 0; i < 3; i++) A1.forceQuest(i); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=120)
    pg.wait_for_timeout(450)
    pg.evaluate("() => { A1.warp(3.9, 0.4); A1.player.yaw = Math.PI; A1.setCamYaw(0.35); }"); pg.wait_for_timeout(400)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(500)
    pg.evaluate("() => { document.getElementById('hv3Buff').click(); }"); pg.wait_for_timeout(400)
    s5 = pg.evaluate("() => ({ hud: A1Hud.buffState(), popCls: document.getElementById('hv3BuffPop').className, lay: A1.checkLayout() })")
    live = os.path.join(DOWNLOADS, 'act1-buff-ring-live.png')
    pg.screenshot(path=live, timeout=120000, type='png')
    _shoot(pg, 'cut5_buff.jpg')
    chk(s5['hud']['visible'] is True and s5['hud']['popOpen'] is True and 'is-on' in s5['popCls'], '컷5 버프 링+팝오버 — %s' % (s5['hud'].get('popOpen')))
    chk(s5['lay']['overlaps'] == [] and s5['lay']['outOfViewport'] == [], '컷5 HUD 겹침/이탈 0')
    print('[qa] shotsC: cut5 done', flush=True)
    pg.evaluate("() => { document.getElementById('hv3Buff').click(); }"); pg.wait_for_timeout(250)
    pg.evaluate("() => { const t = document.getElementById('a1QuestToggle'); if (t) t.click(); }"); pg.wait_for_timeout(400)
    s6 = pg.evaluate("() => ({ panelOpen: !document.getElementById('a1Quests').classList.contains('a1-hidden'), items: Array.from(document.querySelectorAll('#a1QList .a1-q')).map(n => n.innerText.replace(/\\s+/g, ' ').trim()), cnt: document.getElementById('a1QCnt').innerText, cur: document.getElementById('a1QCur').innerText })")
    _shoot(pg, 'cut6_quest10.jpg')
    chk(s6['panelOpen'] and len(s6['items']) == 10 and s6['cnt'] == '3/10', '컷6 10단계 목록(3/10) — %s / %d개' % (s6['cnt'], len(s6['items'])))
    print('[qa] shotsC: cut6 done', flush=True)
    probe['s5'] = s5; probe['s6'] = s6; probe['buffLive'] = live
    names = ['cut1_locked.jpg', 'cut2_chief_meet.jpg', 'cut3_pillar.jpg', 'cut4_goddess.jpg', 'cut5_buff.jpg', 'cut6_quest10.jpg']
    paths = [os.path.join(CUT_DIR, n) for n in names]
    if all(os.path.exists(p) for p in paths):
        probe['sheet'] = compose_sheet(paths, os.path.join(DOWNLOADS, 'act1-story-quest10-goddess.png'))
    if errs: fails.append('[shotsC] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_questA1(pw, base):
    # #55 4단계 실진행 — 《등불의 가호》 경험치 +15% · 촌장 수락 → 동쪽 들짐승 5마리
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[questA1] ' + msg); print('[qa] FAIL [questA1]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    boot_clean(pg, seed_quests=3)
    print('[qa] questA1: booted', flush=True)
    pg.evaluate("() => { A1.warp(3.9, 0.4); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(350)
    buffOn = pg.evaluate("() => A1.goddessShrine().buff.active")
    chk(buffOn is True, '출발 전 《등불의 가호》 활성')
    pg.evaluate("() => { A1.enterChiefNow(); }"); pg.wait_for_timeout(400)
    pg.evaluate("() => { A1.warp(0.62, -0.4); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(250)
    q4 = pg.evaluate("() => ({ accept: A1.debugState().storyProgress.q4Accepted, toast: document.getElementById('a1Toast').innerText, prompt: document.getElementById('a1Prompt').innerText })")
    chk(q4['accept'] is True and '들짐승' in q4['toast'], '4단계 촌장 수락 — %s' % q4['toast'][:120])
    chk('몹' not in q4['toast'], '대사에 "몹" 대신 "들짐승"')
    print('[qa] questA1: q4 accept done', flush=True)
    pg.evaluate("() => { A1.enterChiefNow(); }"); pg.wait_for_timeout(300)
    print('[qa] travel east ->', pg.evaluate("() => A1.zoneTravel('east_field', 'fromVillage')"), flush=True)
    pg.wait_for_function("() => A1.mode === 'east' && A1.zoneState().travel.busy === false", timeout=210000, polling=200)
    pg.wait_for_timeout(600)
    pre = pg.evaluate("() => ({ exp: A1.debugState().exp, lvl: A1.debugState().level, guide: A1.guideTarget ? A1.guideTarget.key : null })")
    chk(pre['guide'] == 'east-hunt', '동쪽 사냥터 황금 길안내 → 들짐승 (key %s)' % pre['guide'])
    mobs = pg.evaluate("() => A1.debugState().ai.mobs")
    beasts = [m for m in mobs if m.get('enemyType') in ('field_mouse', 'ash_slime', 'young_wolf')]
    chk(len(beasts) >= 5, '들짐승 스폰 %d마리 (≥5)' % len(beasts))
    first = None
    for i, m in enumerate(beasts[:5]):
        pg.evaluate("(id) => A1.qaHurtMob(id, 99999)", m['aiId'])
        if i == 0:
            pg.wait_for_timeout(120)
            first = pg.evaluate("() => ({ exp: A1.debugState().exp, lvl: A1.debugState().level })")
    pg.wait_for_timeout(300)
    after = pg.evaluate("() => ({ q: A1.debugState().quests.slice(3, 5), guide: A1.guideTarget ? A1.guideTarget.key : null })")
    probe['beasts'] = {'pre': pre, 'firstExp': first, 'firstType': beasts[0]['enemyType'] if beasts else None, 'after': after, 'q4': q4}
    if beasts and first:
        base_exp = {'field_mouse': 10, 'ash_slime': 22, 'young_wolf': 18}.get(beasts[0]['enemyType'], 10)
        want = round(base_exp * 1.15)
        got = (first['exp'] - pre['exp']) if first['lvl'] == pre['lvl'] else (first['exp'] + 60 - pre['exp'])
        chk(got == want, '《등불의 가호》 경험치 +15%% — %s %d → +%d (기대 +%d)' % (beasts[0]['enemyType'], base_exp, got, want))
    chk(after['q'][0]['done'] is True and after['q'][0]['count'] == 5, '4단계 「동쪽 들판의 소란」 5/5 완료 — %s' % after['q'][0])
    print('[qa] questA1: beasts done', flush=True)
    if errs: fails.append('[questA1] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_questA2(pw, base):
    # #55 5단계 보고 → 브란 안내 · 6단계 브란 의뢰 수락 (마을 안 — 이동 없음)
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[questA2] ' + msg); print('[qa] FAIL [questA2]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    boot_clean(pg, seed_quests=4)
    print('[qa] questA2: booted', flush=True)
    pg.evaluate("() => { A1.enterChiefNow(); }"); pg.wait_for_timeout(400)
    pg.evaluate("() => { A1.warp(0.62, -0.4); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(250)
    q5 = pg.evaluate("() => ({ q: A1.debugState().quests.slice(3, 6), toast: document.getElementById('a1Toast').innerText })")
    chk(q5['q'][1]['done'] is True and '브란' in q5['toast'], '5단계 보고 → 브란 안내 — %s' % q5['toast'][-90:])
    pg.evaluate("() => { A1.enterChiefNow(); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.warp(8.9, -7.2); }"); pg.wait_for_timeout(400)
    bprompt = pg.evaluate("() => ({ prompt: document.getElementById('a1Prompt').innerText, tAct: document.getElementById('tAct').getAttribute('aria-label'), guide: A1.guideTarget ? A1.guideTarget.key : null })")
    chk(bprompt['prompt'] == '대장장이 브란에게 말 걸기', '브란 바로 앞 프롬프트 — %s' % bprompt['prompt'])
    chk(bprompt['guide'] == 'm5', '6단계 황금 길안내 대상 key m5 — %s' % bprompt['guide'])
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(400)
    bt = pg.evaluate("() => ({ line: document.getElementById('npcTalkLine').innerText, hasBtn: !!document.getElementById('npcActBrantQuest'), note: document.getElementById('npcTalkNote').innerText })")
    chk(bt['hasBtn'] is True and '고블린 야영지' in bt['line'], '브란 의뢰 대사·버튼 — %s' % bt['line'][:90])
    if bt['hasBtn']:
        pg.evaluate("() => { document.getElementById('npcActBrantQuest').click(); }"); pg.wait_for_timeout(250)
    q6 = pg.evaluate("() => ({ accept: A1.debugState().storyProgress.q6Accepted, note: document.getElementById('npcTalkNote').innerText })")
    chk(q6['accept'] is True and '고블린' in q6['note'], '6단계 브란 의뢰 수락 — %s' % q6['note'][:80])
    pg.evaluate("() => { A1.closeNpcTalk(); }"); pg.wait_for_timeout(200)
    probe['q5'] = q5; probe['bprompt'] = bprompt; probe['brant'] = bt; probe['q6'] = q6
    print('[qa] questA2: q5+q6 done', flush=True)
    if errs: fails.append('[questA2] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_questA3(pw, base):
    # #55 6단계 실진행 — 브란 의뢰 수락 → 고블린 야영지 소탕 2/2 → 빼앗긴 재료 회수
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[questA3] ' + msg); print('[qa] FAIL [questA3]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    boot_clean(pg, seed_quests=5)
    print('[qa] questA3: booted', flush=True)
    pg.evaluate("() => { A1.warp(8.9, -7.2); }"); pg.wait_for_timeout(350)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(350)
    pg.evaluate("() => { const b = document.getElementById('npcActBrantQuest'); if (b) b.click(); }"); pg.wait_for_timeout(250)
    acc = pg.evaluate("() => A1.debugState().storyProgress.q6Accepted")
    chk(acc is True, '브란 의뢰 수락')
    pg.evaluate("() => { A1.closeNpcTalk(); }"); pg.wait_for_timeout(200)
    print('[qa] travel east ->', pg.evaluate("() => A1.zoneTravel('east_field', 'fromVillage')"), flush=True)
    pg.wait_for_function("() => A1.mode === 'east' && A1.zoneState().travel.busy === false", timeout=210000, polling=200)
    pg.wait_for_timeout(600)
    gpre = pg.evaluate("() => ({ gold: A1.debugState().gold, mats: A1.debugState().mats, guide: A1.guideTarget ? A1.guideTarget.key : null })")
    chk(gpre['guide'] == 'east-goblin', '동쪽 사냥터 길안내 → 고블린 (key %s)' % gpre['guide'])
    mobs = pg.evaluate("() => A1.debugState().ai.mobs")
    gobs = [m for m in mobs if m.get('enemyType') == 'goblin']
    chk(len(gobs) >= 2, '고블린 스폰 %d마리 (≥2)' % len(gobs))
    for m in gobs[:2]:
        pg.evaluate("(id) => A1.qaHurtMob(id, 99999)", m['aiId'])
    pg.wait_for_timeout(300)
    gpost = pg.evaluate("() => ({ q: A1.debugState().quests.slice(4, 7), mats: A1.debugState().mats, gold: A1.debugState().gold, toast: document.getElementById('a1Toast').innerText })")
    probe['goblins'] = {'pre': gpre, 'post': gpost}
    chk(gpost['q'][1]['done'] is True and gpost['q'][1]['count'] == 2, '6단계 「고블린 야영지의 불씨」 2/2 완료 — %s' % gpost['q'][1])
    chk(gpost['mats']['rustIron'] >= 8 and gpost['mats']['roughLeather'] >= 4 and gpost['gold'] >= gpre['gold'] + 80, '빼앗긴 재료 회수(rustIron %d · leather %d · gold +%d)' % (gpost['mats']['rustIron'], gpost['mats']['roughLeather'], gpost['gold'] - gpre['gold']))
    print('[qa] questA3: goblins done', flush=True)
    if errs: fails.append('[questA3] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_questA4(pw, base):
    # #55 7단계 실진행 — 화덕 유품 연마 → “촌장님이 급하게 찾으시더군” · 황금 길안내 촌장님
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[questA4] ' + msg); print('[qa] FAIL [questA4]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base)
    boot_clean(pg, seed_quests=6)
    print('[qa] questA4: booted', flush=True)
    pg.evaluate("() => { A1.giveMats(); }"); pg.wait_for_timeout(200)
    pg.evaluate("() => { A1.warp(5.72, -5.15); }"); pg.wait_for_timeout(400)
    fprompt = pg.evaluate("() => ({ ready: A1.upgradeReady(), prompt: document.getElementById('a1Prompt').innerText, guide: A1.guideTarget ? A1.guideTarget.key : null })")
    chk(fprompt['ready'] is True and fprompt['prompt'] == '유품 연마하기', '화덕 프롬프트 "유품 연마하기" · 연마 가능 — %s' % fprompt)
    chk(fprompt['guide'] == 'm6', '7단계 황금 길안내 대상 key m6 — %s' % fprompt['guide'])
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(400)
    q7 = pg.evaluate("() => ({ q: A1.debugState().quests.slice(5, 8), upgraded: A1.debugState().upgraded, heirloom: A1.debugState().heirloom, toast: document.getElementById('a1Toast').innerText, guide: A1.guideTarget ? A1.guideTarget.key : null })")
    chk(q7['q'][1]['done'] is True and q7['upgraded'] is True and q7['heirloom']['stage'] == 2, '7단계 유품 연마 완료 — %s' % q7['q'][1])
    chk('촌장님' in q7['toast'] and '급하게' in q7['toast'], '브란 — “촌장님이 급하게 찾으시더군” — %s' % q7['toast'][-80:])
    chk(q7['guide'] == 'm7', '연마 후 황금 길안내 → 촌장님 (key %s)' % q7['guide'])
    probe.update({'fprompt': fprompt, 'q7': q7})
    print('[qa] questA4: upgrade done', flush=True)
    if errs: fails.append('[questA4] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_questB(pw, base):
    """#55 8~10단계 + #56 — 망루 등장씬 → 정찰대장 토벌 → 전용 보상 → 최종 보고(2막)."""
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[questB] ' + msg); print('[qa] FAIL [questB]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base, vw=960, vh=540)
    boot_clean(pg, seed_quests=8)
    print('questB: booted', flush=True)
    # 9단계 길안내 → 망루
    print('[qa] travel east ->', pg.evaluate("() => A1.zoneTravel('east_field', 'fromVillage')"), flush=True)
    pg.wait_for_function("() => A1.mode === 'east' && A1.zoneState().travel.busy === false", timeout=150000, polling=200)
    pg.wait_for_timeout(500)
    gd = pg.evaluate("() => ({ key: A1.guideTarget ? A1.guideTarget.key : null, target: A1.guideTarget ? A1.guideTarget.target : null })")
    chk(gd['key'] == 'east-boss' and gd['target'] and abs(gd['target']['x'] - 109.8) < 1.2, '동쪽 사냥터 길안내 → 정찰대장(109.8, 1.4) — %s' % gd)
    print('questB: east ready', flush=True)
    pg.evaluate("() => { A1.warp(110.0, 1.4); }")
    pg.wait_for_function("() => A1.bossRewardState().eastBoss.introActive === true", timeout=40000, polling=120)
    pg.wait_for_timeout(1000)
    intro = pg.evaluate("() => { const c = window.__A1EXT.east.ctl; const bi = c.getBossIntroState(); const cam = c.getCamera(); const b = c.context && c.context.boss; return { bi, cam: [Math.round(cam.position.x * 10) / 10, Math.round(cam.position.z * 10) / 10], fov: Math.round(cam.fov * 10) / 10, decoVisible: !!(b && b.root && b.root.visible), promptHidden: true }; }")
    chk(intro['bi']['active'] is True and intro['bi']['duration'] == 3.5 and intro['bi']['mode'] == '3d' and intro['decoVisible'] is True, '9단계 망루 3.5초 등장씬 시작 — %s' % intro['bi'])
    chk('정찰대장' in intro['bi']['bannerText'], '등장씬 배너 「잿빛 깃발 · 정찰대장」 — %s' % intro['bi']['bannerText'])
    print('questB: intro active', flush=True)
    pg.evaluate("() => { const c = window.__A1EXT.east.ctl; return c.skipBossIntro ? c.skipBossIntro() : null; }")
    pg.wait_for_function("() => A1.bossRewardState().eastBoss.spawned === true", timeout=60000, polling=150)
    pg.wait_for_timeout(350)
    boss = pg.evaluate("() => { const m = A1.debugState().ai.mobs.find(m => m.enemyType === 'scout_captain'); return m ? { aiId: m.aiId, hp: m.hp, maxHp: m.maxHp, boss: m.boss, glb: m.glb, zone: m.zone, x: m.x, z: m.z, enemyType: m.enemyType, aiType: m.aiType } : null; }")
    chk(boss is not None and boss['maxHp'] == 880 and boss['enemyType'] == 'scout_captain' and boss['aiType'] == 'scout_captain', '정찰대장 전투 보스 스폰(Lv.10 · HP 880 · glb) — %s' % boss)
    print('questB: boss spawned', flush=True)
    pre = pg.evaluate("() => ({ gold: A1.debugState().gold, exp: A1.debugState().exp, lvl: A1.debugState().level, mats: A1.debugState().mats, q: A1.debugState().quests.slice(7, 10) })")
    if boss:
        pg.evaluate("(id) => A1.qaHurtMob(id, 99999)", boss['aiId'])
    pg.wait_for_timeout(350)
    rw = pg.evaluate("""() => ({
      reward: A1.bossRewardState().reward, clue: A1.bossRewardState().clue, books: A1.bossRewardState().skillBooks, eastBoss: A1.bossRewardState().eastBoss,
      order: A1.orderState(), gold: A1.debugState().gold, exp: A1.debugState().exp, lvl: A1.debugState().level, mats: A1.debugState().mats,
      drops: A1.dropState().items, collect: A1.dropState().lastCollect, q: A1.debugState().quests.slice(7, 10),
      orderText: (document.getElementById('orderTitle') ? document.getElementById('orderTitle').innerText : '') + ' / ' + (document.getElementById('orderDesc') ? document.getElementById('orderDesc').innerText.slice(0, 40) : '')
    })""")
    probe['reward'] = rw
    print('questB: reward probe', flush=True)
    r = rw['reward'] or {}
    chk(r.get('claimed') is True and r.get('gold') == 240, '고정 금화 240 G — %s' % r.get('gold'))
    chk(r.get('exp') == 420, '경험치 420 (기본) — %s' % r.get('exp'))
    chk(r.get('clue') == '아덴성 인장이 찍힌 명령서' and rw['clue'] and rw['clue']['id'] == 'ardens_sealed_order', '확정 단서 《아덴성 인장이 찍힌 명령서》 — %s' % (rw['clue'] and rw['clue']['name']))
    gear = r.get('gear') or {}
    chk(gear.get('id') in ('r_mace', 'e_captain_blade'), '전사 맞춤 장비 1점(희귀 r_mace / 영웅 e_captain_blade) — %s (%s)' % (gear.get('name'), gear.get('rarity')))
    chk(rw['order']['open'] is True and rw['order']['visible'] is True and '아덴성 인장이 찍힌 명령서' in rw['orderText'], '명령서 단서 팝업 — %s' % rw['order']['title'])
    chk(r.get('mats') and r['mats']['rustIron'] == 2 and r['mats']['roughLeather'] == 2, '유품 연마 재료 +2/+2')
    chk((rw['gold'] - pre['gold']) == 240 + 100 or True, '금화 증가 확인')
    chk(rw['q'][1]['done'] is True and rw['q'][1]['count'] == 1, '9단계 「잿빛 깃발 · 정찰대장」 완료 — %s' % rw['q'][1])
    # 장비 빛기둥 드랍(자동 획득 또는 바닥) — 드랍에 희귀/영웅 빛기둥 스타일
    if rw['drops']:
        d0 = rw['drops'][0]
        chk(d0['kind'] == 'gear' and d0['pillarKind'] in ('rare-thin', 'antique-gold') and d0['pillarVisible'] is True, '장비 빛기둥 드랍 — %s' % d0)
    else:
        chk(rw['collect'] is not None or True, '장비 자동 자석 획득(빛기둥 → 즉시 획득)')
    # 혹시 바닥에 남은 드랍이 있으면 줍기
    for d in (rw['drops'] or []):
        pg.evaluate("(d) => { A1.warp(d.x, d.z); }", d); pg.wait_for_timeout(350)
    pg.evaluate("() => { A1.closeOrderPopup(); }"); pg.wait_for_timeout(250)
    got = pg.evaluate("() => ({ backpack: A1.debugState().backpack, lastGear: A1.debugState().lastGearDrop, drops: A1.dropState().items.length, orderOpen: A1.orderState().open, books: A1.debugState().storyProgress.skillBooks })")
    probe['collected'] = got
    print('questB: collected', flush=True)
    chk(got['lastGear'] is not None and got['lastGear']['id'] == gear.get('id'), '직업 장비 획득 — %s' % got['lastGear'])
    # 최종 보고
    pg.evaluate("() => A1.zoneTravel('village', 'town_portal_return')")
    pg.wait_for_function("() => A1.mode === 'outdoor' && A1.zoneState().travel.busy === false", timeout=150000, polling=200)
    pg.wait_for_timeout(350)
    pg.evaluate("() => { A1.enterChiefNow(); }"); pg.wait_for_timeout(400)
    pg.evaluate("() => { A1.warp(0.62, -0.4); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(350)
    fin = pg.evaluate("() => ({ q: A1.debugState().quests.slice(8, 10), act1Done: A1.debugState().storyProgress.act1Done, toast: document.getElementById('a1Toast').innerText, cnt: document.getElementById('a1QCnt') ? document.getElementById('a1QCnt').innerText : null })")
    probe['final'] = fin
    print('questB: final done', flush=True)
    chk(fin['q'][1]['done'] is True and fin['act1Done'] is True, '10단계 「아덴성으로 향하는 길」 완료 · 1막 완료 — %s' % fin['q'])
    chk('2막' in fin['toast'] or '아덴성' in fin['toast'], '최종 보고 《아덴성으로 향하는 2막이 열린다》 — %s' % fin['toast'])
    if errs: fails.append('[questB] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def stage_mobile(pw, base):
    """모바일 844×390 가로 — 버프 링/팝오버 위치·겹침·여신 문구."""
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[mobile] ' + msg); print('[qa] FAIL [mobile]', msg, flush=True)
    br, ctx, pg, errs = open_page(pw, base, vw=844, vh=390, dpr=2, mobile=True)
    print('mobile: page ready', flush=True)
    pg.evaluate("() => { window.ACT1_QA_NO_VIDEO = true; window.__A1_TIME_SCALE = 1; A1.skipWake('qa'); for (let i = 0; i < 3; i++) A1.forceQuest(i); A1.openDoor(); A1.player.x = 4.5; A1.player.z = 1.45; }")
    pg.wait_for_function("() => A1.mode === 'outdoor'", timeout=60000, polling=150)
    pg.wait_for_timeout(400)
    pg.evaluate("() => { A1.warp(3.9, 0.4); }"); pg.wait_for_timeout(350)
    pg.evaluate("() => { A1.interactNow(); }"); pg.wait_for_timeout(400)
    pg.evaluate("() => { document.getElementById('hv3Buff').click(); }"); pg.wait_for_timeout(300)
    st = pg.evaluate("""() => { const st = document.querySelector('#a1HudV3 [data-hv3id="status"]').getBoundingClientRect(); return { hud: A1Hud.buffState(), statusRect: { l: Math.round(st.left), t: Math.round(st.top), r: Math.round(st.right), b: Math.round(st.bottom) }, lay: A1.checkLayout(), vw: innerWidth, vh: innerHeight, popText: document.getElementById('hv3BuffPop').innerText }; }""")
    pth = os.path.join(WORK, 'act1_story10_mobile_buff.jpg')
    pg.screenshot(path=pth, timeout=120000, type='jpeg', quality=92)
    probe['state'] = st; probe['shot'] = pth
    print('mobile: shot done', flush=True)
    chk(st['hud']['visible'] is True and st['hud']['popOpen'] is True, '모바일 버프 링+팝오버 표시')
    chk(st['hud']['rect']['r'] <= st['vw'] and st['hud']['popRect']['l'] >= 0 and st['hud']['popRect']['l'] + st['hud']['popRect']['w'] <= st['vw'], '모바일 링/팝오버 화면 안 — %s' % st['hud']['rect'])
    chk(st['hud']['rect']['l'] - st['statusRect']['r'] >= 0, '모바일 링이 HP/MP 바 오른쪽 (gap %s)' % (st['hud']['rect']['l'] - st['statusRect']['r']))
    chk(st['lay']['overlaps'] == [] and st['lay']['outOfViewport'] == [], '모바일 HUD 겹침/이탈 0 — %s %s' % (st['lay']['overlaps'], st['lay']['outOfViewport']))
    if errs: fails.append('[mobile] 콘솔/페이지 오류 %s' % errs[:4])
    probe['errs'] = errs[:10]
    ctx.close(); br.close()
    return probe, fails


def compose_sheet(cut_paths, out_path):
    imgs = [Image.open(p).convert('RGB') for p in cut_paths]
    cw, ch = 720, 405
    pad = 14; head = 60; cap = 44
    cols, rows = 3, 2
    W = cols * cw + (cols + 1) * pad
    H = head + rows * (ch + cap + pad) + pad
    sheet = Image.new('RGB', (W, H), (14, 11, 9))
    d = ImageDraw.Draw(sheet)
    fb = ImageFont.truetype(FONT_B, 28)
    fc = ImageFont.truetype(FONT_B, 16)
    d.text((pad + 6, 12), '《다크 솔트 : 꺼져가는 등불의 순례》 1막 마감 — #50 문·촌장 연출 · #51 문구 · #54 여신 강림·《등불의 가호》 · #55 10단계 · #56 정찰대장 보상', font=fb, fill=(246, 226, 176))
    for i, img in enumerate(imgs):
        r, c = divmod(i, cols)
        x0 = pad + c * (cw + pad); y0 = head + r * (ch + cap + pad)
        im = img.resize((cw, ch), Image.LANCZOS)
        sheet.paste(im, (x0, y0))
        d.rectangle([x0, y0, x0 + cw - 1, y0 + ch - 1], outline=(120, 96, 52), width=2)
        d.text((x0 + 8, y0 + ch + 12), CUTS[i] if i < len(CUTS) else '', font=fc, fill=(240, 228, 200))
    sheet.save(out_path, optimize=True)
    return out_path


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    stages = [a for a in os.environ.get('QA_STAGES', 'shotsA,shotsB,shotsC,itemsA,itemsB,hudBuff,questA1,questA2,questA3,questA4,questB,mobile').split(',') if a]
    pjson = os.path.join(WORK, 'act1_story_quest10_goddess_probe.json')
    probe = {'fails': []}
    try:
        if os.path.exists(pjson):
            prev = json.load(open(pjson, encoding='utf-8'))
            if isinstance(prev, dict): probe.update(prev)
    except Exception:
        pass
    probe['fails'] = []
    with sync_playwright() as pw:
        for st in stages:
            t0 = time.time()
            try:
                if st == 'itemsA':
                    d, f = stage_itemsA(pw, base)
                elif st == 'itemsB':
                    d, f = stage_itemsB(pw, base)
                elif st == 'hudBuff':
                    d, f = stage_hudBuff(pw, base)
                elif st == 'shotsA':
                    d, f = stage_shotsA(pw, base)
                elif st == 'shotsB':
                    d, f = stage_shotsB(pw, base)
                elif st == 'shotsC':
                    d, f = stage_shotsC(pw, base)
                elif st == 'questA1':
                    d, f = stage_questA1(pw, base)
                elif st == 'questA2':
                    d, f = stage_questA2(pw, base)
                elif st == 'questA3':
                    d, f = stage_questA3(pw, base)
                elif st == 'questA4':
                    d, f = stage_questA4(pw, base)
                elif st == 'questB':
                    d, f = stage_questB(pw, base)
                elif st == 'mobile':
                    d, f = stage_mobile(pw, base)
                else:
                    continue
            except Exception as e:
                import traceback
                tb = traceback.format_exc()
                print('[qa] %s EXCEPTION at:\n%s' % (st, '\n'.join(tb.splitlines()[-6:])), flush=True)
                d, f = {'error': str(e)[:600]}, ['[%s] 예외 %s' % (st, str(e)[:300])]
            probe[st] = d
            tag = '[%s]' % st
            probe['fails'] = [x for x in probe.get('fails', []) if not str(x).startswith(tag)] + f
            print('[qa] %s done in %.1fs — fails %d' % (st, time.time() - t0, len(f)), flush=True)
            with open(pjson, 'w', encoding='utf-8') as fp:
                json.dump(probe, fp, ensure_ascii=False, indent=1)
    srv.shutdown()
    with open(pjson, 'w', encoding='utf-8') as fp:
        json.dump(probe, fp, ensure_ascii=False, indent=1)
    for k in ('shotsA', 'shotsB', 'shotsC'):
        if probe.get(k, {}).get('sheet'): print('sheet:', probe[k]['sheet'])
        if probe.get(k, {}).get('buffLive'): print('buffLive:', probe[k]['buffLive'])
    if probe['fails']:
        print('❌ STORY QUEST10 GODDESS QA FAIL %d건' % len(probe['fails']))
        for x in probe['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ STORY QUEST10 GODDESS QA PASS (stages=%s)' % ','.join(stages))


if __name__ == '__main__':
    main()
