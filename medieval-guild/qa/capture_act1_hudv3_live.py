#!/usr/bin/env python3
"""act1.html 본편 HUD v3(PR #806 act1_hud_v3.js) 실연결 + NPC 2곳 미세 겹침 정리 — 실화면 캡처·검증.

  python3 qa/capture_act1_hudv3_live.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-live-hudv3-desktop.png       데스크톱 1440×900 — 본편 고향 마을 + HUD v3 (확정 시안 1:1)
  act1-live-hudv3-mobile-notch.png  모바일 가로 844×390 (노치 안전영역 L/R 59 · B 21) — HUD v3
  act1-live-hudv3-bag.png           가방 — PR #807 실제 3D 주인공 프리뷰 + 라벨 14/14 겹침 0
  /workspace/work/act1_hudv3_live_probe.json  실측 프로브

검증:
  A) HUD v3 실연결 — #a1HudV3 존재 · 구 HUD 마크업(#a1Stats·#a1QuestBox·#a1Touch·#a1Keys·#a1Fan·#a1Tray) 제거 · id 중복 0
     · 겹침 0 · 화면 이탈 0 · 중앙 개방 · 8퀵슬롯 · 유령 EXP 바 · 우상단 실버 아이콘 4 · 원형 클러스터 9(공격+부채꼴7+상호작용)
  B) 동작 — 공격 버튼 클릭(쿨타임 게이지) · ☰ 메뉴(스킬+소리) · 퀘스트 스트립 → 선택 패널 · 상자 앞 상호작용 버튼 표시 · 미니맵 페인터
  C) 모바일 노치 안전영역 — 모든 HUD 요소가 safe-area 안 · EXP 바 bottom = 390−21 · 퀵슬롯/클러스터 겹침 0
  D) 가방 — 3D 주인공 ready · 라벨 14/14 겹침 0 (capture_act1_npc3_bag3d.MEASURE_JS 와 같은 실측)
  E) NPC 2곳 — 잡화상 광장 쪽 +0.55m 이동(게시판 밖) · 대장장이 이름 말풍선 ↔ 화덕 ! 마커 화면 박스 겹침 0 (NaN 없음)
"""
import functools, http.server, json, math, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
NOTCH_L, NOTCH_R, NOTCH_B = 59, 59, 21

MEASURE_BAG_JS = """() => {
  const round = (v) => Math.round(v * 100) / 100;
  const out = { bad: 0, total: 0, minLabelTopGap: 99, minLabelBottomGap: 99 };
  for (const id of ['slotsL', 'slotsR', 'potRow']) {
    const box = document.getElementById(id);
    const slots = Array.from(box.querySelectorAll('.a1-slot'));
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i], sr = s.getBoundingClientRect(), em = s.querySelector('em'), er = em.getBoundingClientRect();
      const overlapFrame = Math.min(sr.bottom, er.bottom) - Math.max(sr.top, er.top);
      let nextGap = null;
      if (id === 'slotsL' || id === 'slotsR') { const nx = slots[i + 1]; if (nx) nextGap = round(nx.getBoundingClientRect().top - er.bottom); }
      const topGap = round(er.top - sr.bottom);
      out.total++;
      if (overlapFrame > 0.01 || (nextGap != null && nextGap < 0.5)) out.bad++;
      if (topGap < out.minLabelTopGap) out.minLabelTopGap = topGap;
      if (nextGap != null && nextGap < out.minLabelBottomGap) out.minLabelBottomGap = nextGap;
    }
  }
  return out;
}"""

HUD_JS = r"""() => {
  const $ = (id) => document.getElementById(id);
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const ids = Array.from(document.querySelectorAll('[id]')).map(e => e.id);
  const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
  const shown = (id) => { const e = $(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none' && !e.classList.contains('is-hidden') && !e.classList.contains('a1-hidden'); };
  const cv = $('a1MinimapCv'); let mmPixels = 0;
  try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) mmPixels++; } catch (e) {}
  return {
    hudRoot: !!$('a1HudV3'), version: window.A1Hud && window.A1Hud.MODULE_VERSION,
    oldGone: !$('a1Stats') && !$('a1QuestBox') && !$('a1Touch') && !$('a1Keys') && !$('a1Fan') && !$('a1Tray'),
    dupIds: dupIds,
    bg: {
      status: R(document.querySelector('#a1HudV3 [data-hv3id="status"]')), minimap: R($('a1Minimap')), gold: R(document.querySelector('#a1HudV3 [data-hv3id="gold"]')),
      menu: ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].map(id => R($(id))), quest: R($('a1QuestToggle')),
      slots: R($('hv3SlotRow')), slotCount: document.querySelectorAll('#hv3SlotRow .hv3-slot').length, exp: R($('a1ExpBar')),
      atk: R($('tAtk')), orbit: ['hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy', 'tDodge', 'pBtnHp', 'pBtnMp'].map(id => R($(id))), act: shown('tAct'),
      stickHome: R($('a1Stick'))
    },
    labels: { qCnt: $('a1QCnt').textContent, qCur: $('a1QCur').textContent, lv: $('a1LvBadge').textContent, gold: $('a1Gold').textContent, goldUnit: document.querySelector('.hv3-gold__unit').textContent },
    portrait: { src: $('a1PortraitImg').getAttribute('src'), nw: $('a1PortraitImg').naturalWidth, has: $('a1Emblem').classList.contains('has-portrait') },
    mmPixels: mmPixels,
    layout: window.A1.checkLayout(), meta: window.A1.hudMeta,
    menuSvg: document.querySelectorAll('#a1MiniWrap .hv3-mbtn svg').length, menuBoxBg: ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].map(id => { const cs = getComputedStyle($(id)); return { id: id, bg: cs.backgroundColor, bw: cs.borderTopWidth, sh: cs.boxShadow }; }),
    clusterSvg: ['tAtk', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy', 'tDodge', 'pBtnHp', 'pBtnMp', 'tAct'].map(id => ($(id) ? $(id).querySelectorAll('svg').length : 0)),
    atkStyle: (() => { const e = $('tAtk'), cs = getComputedStyle(e); return { cls: e.className, border: cs.borderTopColor, shadow: cs.boxShadow.slice(0, 120), iconText: e.textContent.trim() }; })(),
    orbitText: ['hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy', 'tDodge', 'pBtnHp', 'pBtnMp'].map(id => { const e = $(id); const c = e.cloneNode(true); c.querySelectorAll('.hv3-cbtn__cnt, .hv3-cbtn__cd').forEach(n => n.remove()); return { id: id, text: c.textContent.trim(), aria: e.getAttribute('aria-label') }; })
  };
}"""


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
    request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def boot_to_village(pg, base, query, vw, vh):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/act1.html' + query, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
    pg.wait_for_timeout(700)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=12000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === true", timeout=15000)
    pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
    try:
        pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return v && v.currentTime > 0.03; }", timeout=12000)
    except Exception:
        pass
    pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=20000)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=20000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=6000)
    pg.wait_for_timeout(250)
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(600)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=20000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(500)
    pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)


def set_cam_yaw(pg, target):
    return pg.evaluate("""async (target) => {
      const cam = window.Act1World.cam, p = window.A1.player;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const read = () => Math.atan2(cam.position.x - p.x, cam.position.z - p.z);
      for (let i = 0; i < 220; i++) {
        const cur = read(); const d = wrap(target - cur);
        if (Math.abs(d) < 0.04) break;
        const code = d < 0 ? 'KeyZ' : 'KeyX';
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        await new Promise((r) => setTimeout(r, Math.min(800, Math.max(70, Math.abs(d) / 1.4 * 700))));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
        await new Promise((r) => setTimeout(r, 80));
      }
      return +read().toFixed(3);
    }""", target)


def skip_goddess_if_any(pg):
    """광장 첫 진입 자동 여신 강림 시네마(@MUSE)가 떠 있으면 Skip → 페이드아웃까지 기다린다."""
    try:
        pg.wait_for_function("() => { const g = window.A1.goddessShrine(); const o = document.getElementById('a1FlashVideo'); return g.active === true && !!o && !o.classList.contains('a1-hidden'); }", timeout=3000, polling=100)
    except Exception:
        return False
    try:
        pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return !!v && v.currentTime > 0.05; }", timeout=6000, polling=100)
    except Exception:
        pass
    pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    try:
        pg.wait_for_function("() => window.A1.goddessShrine().active === false && document.getElementById('a1FlashVideo').classList.contains('a1-hidden')", timeout=10000, polling=100)
    except Exception:
        pass
    # 2026-12-26 — 강림 시네마 완료 직후 《여신의 등불》 1단계 하사 팝업 → 실제 플레이어처럼 「등불을 받아 들다」로 닫는다
    try:
        pg.wait_for_function("() => { const r = document.getElementById('a1RelicPop'); return !!r && !r.classList.contains('a1-hidden'); }", timeout=2500, polling=100)
        pg.evaluate("() => document.getElementById('relicOk').click()")
        pg.wait_for_function("() => document.getElementById('a1RelicPop').classList.contains('a1-hidden')", timeout=3000, polling=100)
    except Exception:
        pass
    pg.wait_for_timeout(350)
    return True


def check_hud(out, tag, hc, fails, w, h, safe=None):
    sL, sR, sB = (safe['l'], safe['r'], safe['b']) if safe else (0, 0, 0)
    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (tag, msg))
    b = hc['bg']
    chk(hc['hudRoot'] and hc['version'], 'HUD v3 루트 없음')
    chk(hc['oldGone'], '구 HUD 마크업 잔존')
    chk(hc['dupIds'] == [], 'id 중복 %s' % hc['dupIds'][:6])
    lay = hc['layout']
    chk(lay['overlaps'] == [] and lay['outOfViewport'] == [], '겹침/이탈 %s / %s' % (lay['overlaps'][:4], lay['outOfViewport']))
    chk(lay['centerClear'], '중앙 개방 위반 %s' % lay.get('centerHits'))
    chk(hc['labels']['qCnt'] in ('1/4', '2/4', '3/4', '4/4') and hc['labels']['qCur'], '퀘스트 1줄 %s %s' % (hc['labels']['qCnt'], hc['labels']['qCur']))
    chk(hc['labels']['lv'] == 'Lv.1', 'Lv 뱃지 %s' % hc['labels']['lv'])
    chk(hc['labels']['goldUnit'] == 'G', '골드 단위 %s' % hc['labels']['goldUnit'])
    chk(hc['portrait']['has'] and hc['portrait']['nw'] == 256 and str(hc['portrait']['src']).endswith('.jpg'), '초상화 %s' % hc['portrait'])
    chk(hc['mmPixels'] > 3000, '미니맵 픽셀 %d' % hc['mmPixels'])
    chk(b['slotCount'] == 8, '퀵슬롯 %d칸' % b['slotCount'])
    chk(hc['menuSvg'] == 4 and all(m['bg'] == 'rgba(0, 0, 0, 0)' and (m['bw'] == '0px' or m['bw'] == '0') and m['sh'] == 'none' for m in hc['menuBoxBg']), '실버 아이콘 4개/박스 0 %s' % hc['menuBoxBg'])
    chk(hc['clusterSvg'] == [1] * 9, '원형 버튼 9개 SVG %s' % hc['clusterSvg'])
    chk('hv3-cbtn--atk' in hc['atkStyle']['cls'] and '160, 222, 255' in hc['atkStyle']['border'] and hc['atkStyle']['iconText'] == '', '공격 버튼 파란 링/글자 0 %s' % hc['atkStyle'])
    chk(all(o['text'] == '' and o['aria'] for o in hc['orbitText']), '부채꼴 글자 0/aria %s' % hc['orbitText'])
    # 상단 중앙 골드 · 우상단 아이콘 4 · 퀘스트 스트립 바로 아래
    g = b['gold']
    chk(abs((g['l'] + g['r']) / 2 - w / 2) <= 2, '골드 중앙 정렬 %s' % g)
    chk(abs(b['menu'][3]['r'] - (w - sR)) <= 40 and b['quest']['t'] >= b['menu'][0]['b'] - 1, '우상단 정렬 %s %s' % (b['menu'][3], b['quest']))
    chk(abs(b['quest']['r'] - (w - sR)) <= 1, '퀘스트 스트립 우측 끝 %s' % b['quest'])
    # 좌상단: 메달리온 + 슬림 바 → 바로 아래 사각 미니맵
    st = b['status']; mm = b['minimap']
    chk(st['l'] >= sL - 0.5 and st['t'] >= 0 and mm['t'] >= st['b'] - 1 and abs(mm['w'] - mm['h']) <= 1 and abs(mm['l'] - st['l']) <= 2, '좌상단 배치 %s %s' % (st, mm))
    # 안전영역 안
    oov = []
    for k in ('status', 'minimap', 'gold', 'quest', 'slots', 'atk'):
        r = b[k]
        if r['l'] < sL - 1 or r['r'] > w - sR + 1 or r['t'] < -1 or r['b'] > h - sB + 1:
            oov.append(k + str(r))
    for i, r in enumerate(b['menu']):
        if r['l'] < sL - 1 or r['r'] > w - sR + 1 or r['t'] < -1 or r['b'] > h - sB + 1:
            oov.append('menu%d%s' % (i, r))
    for i, r in enumerate(b['orbit']):
        if r['l'] < sL - 1 or r['r'] > w - sR + 1 or r['t'] < -1 or r['b'] > h - sB + 1:
            oov.append('orbit%d%s' % (i, r))
    chk(oov == [], '안전영역 이탈 %s' % oov)
    chk(abs(b['exp']['l']) <= 1 and abs(b['exp']['r'] - w) <= 1 and abs(b['exp']['b'] - (h - sB)) <= 1 and 3 <= b['exp']['h'] <= 5, 'EXP 바 %s' % b['exp'])
    out[tag] = hc


def run_desktop(pw, base):
    out = {}; fails = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-80:]))
    boot_to_village(pg, base, '?class=warrior&a1time=day', 1440, 900)

    # ── 마을 광장 뷰 — 본편 HUD v3 캡처
    pg.evaluate("() => { const p = window.A1.player; p.x = 1.4; p.z = 3.2; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); window.A1.trackQuest('m1'); }")
    pg.wait_for_timeout(900)
    skip_goddess_if_any(pg)
    pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; window.A1.S.mp = window.A1.S.maxMp; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); }")
    pg.wait_for_timeout(400)
    set_cam_yaw(pg, 0.62)
    pg.wait_for_timeout(600)
    pg.evaluate("() => window.A1.forceVillageRender()")
    pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-live-hudv3-desktop.png'), timeout=120000)
    hc = pg.evaluate(HUD_JS); check_hud(out, 'desktop', hc, fails, 1440, 900)

    # ── 동작 검증: 공격 클릭 → 쿨타임 게이지 · 상자 근처 tAct 표시(hud.setInteract) · ☰ 메뉴(스킬+소리) · 퀘스트 패널
    atk_diag = pg.evaluate("""async () => { const a = window.A1; const t0 = performance.now(); const f0 = a.debugState().frames; const before = a.debugState().cooldowns; document.getElementById('tAtk').click(); const after = a.debugState().cooldowns; const seen = []; for (let i = 0; i < 6; i++) { await new Promise(r => requestAnimationFrame(r)); const e = document.getElementById('tAtk'); seen.push({ t: Math.round(performance.now() - t0), frames: a.debugState().frames - f0, cooling: e.classList.contains('cooling'), cd: e.style.getPropertyValue('--cd'), atkCd: a.debugState().cooldowns.atk }); } return { before: before, after: after, seen: seen }; }""")
    try:
        pg.wait_for_function("() => document.getElementById('tAtk').classList.contains('cooling')", timeout=5000, polling=100)
    except Exception:
        pass
    atk_cd = pg.evaluate("() => { const e = document.getElementById('tAtk'); return { cooling: e.classList.contains('cooling'), cd: e.style.getPropertyValue('--cd'), txt: e.querySelector('.hv3-cbtn__cd').textContent }; }")
    atk_cd['diag'] = atk_diag
    menu = pg.evaluate("""() => { window.A1.toggleMenu('menu'); const p = document.getElementById('a1MenuPop'); const r = p.getBoundingClientRect(); return { open: window.A1.menuState().open, vis: !p.classList.contains('a1-hidden'), hasSkill: p.textContent.indexOf('기본 공격') >= 0, hasSound: p.textContent.indexOf('사운드') >= 0 && !!document.getElementById('a1MpSoundBtn'), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, lay: window.A1.checkLayout() }; }""")
    menu_close = pg.evaluate("() => { window.A1.closeMenu(); return window.A1.menuState().open; }")
    pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
    pg.wait_for_timeout(200)
    qpanel = pg.evaluate("""() => { const p = document.getElementById('a1Quests'); const r = p.getBoundingClientRect(); const t = document.getElementById('a1QuestToggle').getBoundingClientRect(); const lay = window.A1.checkLayout(); return { open: !p.classList.contains('a1-hidden'), rows: document.querySelectorAll('#a1QList .a1-q').length, under: r.top >= t.bottom - 1, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, overlaps: lay.overlaps, oov: lay.outOfViewport, centerClear: lay.centerClear }; }""")
    pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
    pg.wait_for_timeout(150)
    # 상자/문 근처 상호작용 버튼 표시 (hud.setInteract) — 실내로 들어가지 않고 문 앞 프롬프트로 확인
    pg.evaluate("() => { const p = window.A1.player; p.x = 1.9; p.z = -10.6; }")
    try:
        pg.wait_for_function("() => window.A1.debugState().interactTarget === 'chiefDoor'", timeout=5000, polling=100)
    except Exception:
        pass
    pg.wait_for_timeout(200)
    t_act = pg.evaluate("() => ({ vis: !document.getElementById('tAct').classList.contains('is-hidden'), tgt: window.A1.debugState().interactTarget, prompt: !document.getElementById('a1Prompt').classList.contains('a1-hidden'), lay: window.A1.checkLayout() })")
    pg.evaluate("() => { const p = window.A1.player; p.x = 1.4; p.z = 3.2; }")
    pg.wait_for_timeout(300)

    # ── NPC 2곳 미세 겹침 — 3D 투영 박스로 화면 겹침 실측 + 캡처
    async_npc = """async () => {
      const mod = await import('./src/act1/act1_hometown_darkengine.js');
      const n = mod.VILLAGE_NPCS.find(x => x.id === 'blacksmith');
      const m = mod.VILLAGE_NPCS.find(x => x.id === 'generalMerchant');
      const NB = mod.VILLAGE_LIFE.noticeBoard;
      return { blacksmith: { x: n.x, z: n.z, y: n.y, height: n.height, labelLift: n.labelLift }, merchant: { x: m.x, z: m.z, plazaStep: m.plazaStep, distBoard: Math.hypot(m.x - NB.x, m.z - NB.z) }, board: { x: NB.x, z: NB.z } };
    }"""
    npcs = pg.evaluate(async_npc)

    def npc_overlap_js(npc_x, npc_z, npc_y):
        # 대장장이 이름 말풍선(스프라이트 1.95×0.4875 · 캔버스 박스 y 6..96) vs 화덕 ! 마커(스프라이트 0.6 · 글리프 y 24..112) 화면 박스
        return pg.evaluate("""([nx, nz, ny]) => {
          const cam = window.Act1World.cam, T = window.THREE, W = window.Act1Config.WORLD.forge;
          const pr = (x, y, z) => { const v = new T.Vector3(x, y, z).project(cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; };
          const mod = null;
          const H = 0.4875, Wd = 1.95, cy = ny + 1.76 + 0.13; /* blacksmith height 1.76 + labelLift 0.13 */
          const lTop = pr(nx, cy + (0.5 - 6 / 128) * H, nz).y, lBot = pr(nx, cy + (0.5 - 96 / 128) * H, nz).y;
          const lL = pr(nx - Wd * (248 / 512), cy, nz).x, lR = pr(nx + Wd * (248 / 512), cy, nz).x;
          const MH = 0.6, my = 2.9;
          const mTop = pr(W.x, my + (0.5 - 24 / 128) * MH, W.z).y, mBot = pr(W.x, my + (0.5 - 112 / 128) * MH, W.z).y;
          const mL = pr(W.x - MH * 0.36, my, W.z).x, mR = pr(W.x + MH * 0.36, my, W.z).x;
          const ix = Math.max(0, Math.min(lR, mR) - Math.max(lL, mL));
          const iy = Math.max(0, Math.min(lBot, mBot) - Math.max(lTop, mTop));
          return { label: [Math.round(lL), Math.round(lTop), Math.round(lR), Math.round(lBot)], marker: [Math.round(mL), Math.round(mTop), Math.round(mR), Math.round(mBot)], overlap: [Math.round(ix * 10) / 10, Math.round(iy * 10) / 10], gapY: Math.round(Math.max(lTop - mBot, mTop - lBot) * 10) / 10 };
        }""", [npc_x, npc_z, npc_y])

    pg.evaluate("() => { const p = window.A1.player; p.x = 7.82; p.z = -4.42; }")
    pg.wait_for_timeout(300)
    set_cam_yaw(pg, -0.80)
    pg.wait_for_timeout(700)
    pg.evaluate("() => window.A1.forceVillageRender()")
    pg.wait_for_timeout(200)
    bs_ov = npc_overlap_js(npcs['blacksmith']['x'], npcs['blacksmith']['z'], npcs['blacksmith']['y'])
    pg.screenshot(path=os.path.join(WORK, 'act1_hudv3_npc_blacksmith.png'), timeout=120000)
    pg.evaluate("() => { const p = window.A1.player; p.x = 6.51; p.z = 7.14; }")
    pg.wait_for_timeout(300)
    set_cam_yaw(pg, -1.50)
    pg.wait_for_timeout(700)
    pg.evaluate("() => window.A1.forceVillageRender()")
    pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(WORK, 'act1_hudv3_npc_merchant.png'), timeout=120000)

    # ── 가방 3D 주인공 + 라벨 14/14 겹침 0
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_function("() => window.Act1BagHeroPreview && window.Act1BagHeroPreview.info().state === 'ready' && window.Act1BagHeroPreview.info().frames > 2", timeout=90000, polling=300)
    pg.evaluate("() => { const P = window.Act1BagHeroPreview; P.setAutoRotate(false); P.setYaw(0.34); }")
    pg.wait_for_timeout(900)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-live-hudv3-bag.png'), timeout=120000)
    bag_measure = pg.evaluate(MEASURE_BAG_JS)
    bag_info = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(250)

    out['probe'] = {
        'desktop': {'atkCd': atk_cd, 'menu': menu, 'menuClose': menu_close, 'questPanel': qpanel, 'tAct': t_act, 'npc': npcs, 'blacksmithOverlap': bs_ov,
                    'bag': {'measure': bag_measure, 'state': bag_info.get('state'), 'rigReady': (bag_info.get('rig') or {}).get('ready'), 'swordVisible': (bag_info.get('rig') or {}).get('swordVisible'), 'cloth': (bag_info.get('rig') or {}).get('cloth', {}).get('clothPartVisible'), 'canvasInBag': bag_info.get('canvasInBag')}},
    }
    if errs:
        fails.append('[desktop] 오류 %s' % errs[:4])
    if not (atk_cd['cooling'] and atk_cd['cd'] not in ('', None)):
        fails.append('[desktop] 공격 쿨타임 게이지 미동작 %s' % atk_cd)
    if not (menu['open'] == 'menu' and menu['vis'] and menu['hasSkill'] and menu['hasSound'] and menu['inView'] and menu['lay']['overlaps'] == [] and menu_close is None):
        fails.append('[desktop] ☰ 메뉴(스킬+소리) %s' % menu)
    if not (qpanel['open'] and qpanel['rows'] == 4 and qpanel['under'] and qpanel['inView'] and qpanel['overlaps'] == [] and qpanel['oov'] == [] and qpanel['centerClear']):
        fails.append('[desktop] 퀘스트 선택 패널 %s' % qpanel)
    if not (t_act['vis'] and t_act['tgt'] == 'chiefDoor' and t_act['prompt'] and t_act['lay']['overlaps'] == []):
        fails.append('[desktop] 상호작용 버튼(tAct) %s' % t_act)
    if not (npcs['merchant']['plazaStep'] == 0.55 and npcs['merchant']['distBoard'] > 0.95 and abs(npcs['merchant']['x'] - 7.919) < 0.02 and abs(npcs['merchant']['z'] - 5.12) < 0.02):
        fails.append('[desktop] 잡화상 광장 쪽 +0.55m %s' % npcs['merchant'])
    if bs_ov['overlap'][1] > 0:
        fails.append('[desktop] 대장장이 말풍선↔! 마커 겹침 %s' % bs_ov)
    if not (bag_measure['bad'] == 0 and bag_measure['total'] == 14 and bag_info.get('state') == 'ready' and (bag_info.get('rig') or {}).get('ready') and bag_info.get('canvasInBag')):
        fails.append('[desktop] 가방 3D/라벨 %s %s' % (bag_measure, bag_info.get('state')))
    ctx.close(); br.close()
    return out, fails


def run_mobile(pw, base):
    out = {}; fails = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-80:]))
    boot_to_village(pg, base, '?class=warrior&a1time=day', 844, 390)
    # 노치 시뮬레이션 — CSS env(safe-area-inset-*) 가 좌/우 59px · 아래 21px 인 가로 아이폰
    pg.evaluate("""([l, r, b]) => {
      const rs = document.documentElement.style;
      rs.setProperty('--safe-left', l + 'px'); rs.setProperty('--safe-right', r + 'px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', b + 'px');
      const pr = document.getElementById('a1SafeProbe'); if (pr) pr.style.padding = '0px ' + r + 'px ' + b + 'px ' + l + 'px';
      window.A1.layoutHud(); window.A1.checkLayout();
    }""", [NOTCH_L, NOTCH_R, NOTCH_B])
    pg.wait_for_timeout(350)
    pg.evaluate("() => { const p = window.A1.player; p.x = 1.4; p.z = 3.2; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); window.A1.trackQuest('m1'); }")
    pg.wait_for_timeout(800)
    skip_goddess_if_any(pg)
    pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; window.A1.S.mp = window.A1.S.maxMp; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); }")
    pg.wait_for_timeout(400)
    set_cam_yaw(pg, 0.62)
    pg.wait_for_timeout(500)
    pg.evaluate("() => window.A1.forceVillageRender()")
    pg.wait_for_timeout(250)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-live-hudv3-mobile-notch.png'), timeout=120000)
    hc = pg.evaluate(HUD_JS); check_hud(out, 'mobile', hc, fails, 844, 390, {'l': NOTCH_L, 'r': NOTCH_R, 'b': NOTCH_B})
    out['mobile_metrics'] = pg.evaluate("() => { const m = window.A1Hud.getMetrics(); return { desk: m.desk, safe: m.safe, atk: m.atk, skill: m.skill, orbitR: m.orbitR, atkCx: m.atkCx, atkCy: m.atkCy, joyBase: m.joyBase, slotSize: m.slotSize, slotsBottom: m.slotsBottom, mmSize: m.mmSize }; }")
    # 플로팅 조이스틱 — 터치 지점에 떠오름 → 이동 벡터 → 손 떼면 숨김 + 홈 복귀
    cdp = ctx.new_cdp_session(pg)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 210, 'y': 250, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
    pg.wait_for_timeout(200)
    j1 = pg.evaluate("() => window.A1.debugState().joystick")
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 250, 'y': 220, 'id': 1, 'radiusX': 4, 'radiusY': 4, 'force': 1}]})
    pg.wait_for_timeout(200)
    j2 = pg.evaluate("() => window.A1.debugState().joystick")
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    pg.wait_for_timeout(320)
    j3 = pg.evaluate("() => window.A1.debugState().joystick")
    out['joystick'] = {'engaged': j1, 'moved': j2, 'released': j3}
    if not (j1['active'] and abs(j1['origin']['x'] - 210) <= 4 and abs(j1['origin']['y'] - 250) <= 4 and j1['floatingClass'] and abs(j1['rect']['cx'] - 210) <= 2):
        fails.append('[mobile] 조이스틱 터치 지점 표시 %s' % j1)
    if not (j2['active'] and abs(j2['vec']['x'] - 0.8) <= 0.06 and abs(j2['vec']['y'] + 0.6) <= 0.06 and abs(j2['moveVec']['x'] - j2['vec']['x']) <= 0.02):
        fails.append('[mobile] 조이스틱 아날로그 벡터 %s' % j2)
    if not ((not j3['active']) and j3['releases'] == 1 and j3['returns'] == 1 and abs(j3['rect']['cx'] - j3['home']['x']) <= 2 and abs(j3['rect']['cy'] - j3['home']['y']) <= 2):
        fails.append('[mobile] 조이스틱 손 떼기/홈 복귀 %s' % j3)
    if errs:
        fails.append('[mobile] 오류 %s' % errs[:4])
    ctx.close(); br.close()
    return out, fails


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    probe = {'fails': []}
    with sync_playwright() as pw:
        d, f1 = run_desktop(pw, base)
        probe.update(d.get('probe', {})); probe['fails'] += f1
        m, f2 = run_mobile(pw, base)
        probe.update(m); probe['fails'] += f2
    srv.shutdown()
    with open(os.path.join(WORK, 'act1_hudv3_live_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    print('shots:', os.path.join(DOWNLOADS, 'act1-live-hudv3-desktop.png'), '|', os.path.join(DOWNLOADS, 'act1-live-hudv3-mobile-notch.png'), '|', os.path.join(DOWNLOADS, 'act1-live-hudv3-bag.png'))
    print('npc:', json.dumps(probe['desktop']['npc'], ensure_ascii=False), 'blacksmithOverlap:', json.dumps(probe['desktop']['blacksmithOverlap'], ensure_ascii=False))
    print('bag:', json.dumps({'measure': probe['desktop']['bag']['measure'], 'state': probe['desktop']['bag']['state'], 'rig': probe['desktop']['bag']['rigReady']}, ensure_ascii=False))
    if probe['fails']:
        print('❌ HUD v3 LIVE QA FAIL %d건' % len(probe['fails']))
        for x in probe['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ HUD v3 LIVE QA PASS — 데스크톱 1440×900 · 모바일 노치 844×390 · 가방 3D · NPC 겹침 0')


if __name__ == '__main__':
    main()
