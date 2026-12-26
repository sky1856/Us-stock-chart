#!/usr/bin/env python3
"""act1.html 본편 — 마을 NPC 3종 말 걸기(대장장이 브란 · 잡화상 마를렌 · 여관 주인 헬레나) 실화면 캡처·검증.

  python3 qa/capture_act1_npc_talk.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-npc-talk-blacksmith.png   대장장이 브란 — 유품 강화/수리 안내 + 강화 가능 여부 · [유품 연마 · 강화] · [가방 열기]
  act1-npc-talk-merchant.png     잡화상 마를렌 — HP/MP 물약 골드 구매(실제 G 차감 · 수량 +1 · 부족 시 비활성)
  act1-npc-talk-innkeeper.png    여관 주인 헬레나 — 휴식(HP·MP 100% + 짧은 암전) + 2막/여관 실내 안내
  /workspace/work/act1_npc_talk_probe.json  실측 프로브

검증:
  A) 근접 상호작용(3.8m) — 좌표는 VILLAGE_NPCS(모듈) 와 1:1 · 3.6m 안 target='npc:<id>' + tAct/a1Prompt 표시 ·
     4.2m 밖 target=null + tAct 숨김 · 기존 닻(화덕) 우선 유지 · E 키 열기 / Esc 닫기 / 배경 클릭 닫기
  B) 대장장이 브란 — 강화 불가(재료 부족, 버튼 비활성) → 강화 가능(giveMats, 버튼 활성) → [유품 연마 · 강화] → 2단계 은빛 ·
     강화 완료 표시 · [가방 열기] → 가방 열림 + 대화창 닫힘
  C) 잡화상 마를렌 — HP 물약 25 G / MP 물약 20 G 구매: G 차감 · S.potions +1 · 부족 시 버튼 비활성 + '골드 부족' 안내 ·
     비활성 버튼 클릭 무효 · A1.npcBuy API 골드 부족 거부
  D) 여관 주인 헬레나 — [여관에서 쉬어 가기] → 짧은 암전(#a1RestFade.is-on) + HP·MP 100% 회복 · 완료 후 버튼 비활성 ·
     2막/여관 실내 안내 대사 · [여관 실내 안내] 토스트
  E) UI 톤·한글 — 대화창 텍스트 100% 한글(OS 이모지 0) · 데스크톱/모바일 노치(844×390 · L/R 59 · B 21) 카드가 안전영역 안 ·
     대화창 열림 중 HUD overlaps=[] · 닫고 나면 overlaps=[]/outOfViewport=[]
"""
import functools, http.server, json, os, re, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-npc-talk')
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
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u26FF\uFE0F]')
HANGUL_RE = re.compile('[가-힣]')
# 3.8m 이내이면서 기존 상호작용 닻(화덕 r2.35 · 우물 · 여신 · 모닥불)과 충돌체(r0.38) 밖인 발걸음 자리
# (카메라를 NPC 정면=광장 쪽에 두었을 때 주인공 왼쪽에 서고 NPC 가 오른쪽에 보이는 자리)
SPOTS = {
    'blacksmith': (4.54, -7.06),
    'generalMerchant': (5.29, 3.4),
    'innkeeper': (-9.96, -3.81),
}
# 3.8m 경계 검증용 — 대장장이 브란 복도 남쪽 직선 상 (3.6m 안 / 4.2m 밖 · 둘 다 충돌체 밖)
EDGE_IN = (8.143, -3.363)
EDGE_OUT = (8.143, -2.763)

STATE_JS = r"""() => {
  const $ = (id) => document.getElementById(id);
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const st = window.A1.debugState();
  const dlg = $('a1NpcTalk');
  return {
    mode: st.mode, pos: st.playerPos, target: st.interactTarget,
    tAct: !$('tAct').classList.contains('is-hidden'),
    promptVis: !$('a1Prompt').classList.contains('a1-hidden'),
    prompt: $('a1Prompt').textContent.replace(/\s+/g, ' ').trim(),
    talk: st.npcTalk, card: R($('npcTalkCard')), dlg: R(dlg),
    lay: window.A1.checkLayout(), vw: innerWidth, vh: innerHeight,
    hp: st.hp, maxHp: st.maxHp, mp: st.mp, maxMp: st.maxMp, gold: st.gold,
    layOverlaps: st.overlaps, layOov: st.outOfViewport,
    goldLabel: document.querySelector('.a1-nt-foot .a1-nt-gold') ? document.querySelector('.a1-nt-foot .a1-nt-gold').textContent.replace(/\s+/g, ' ').trim() : '',
    bodyText: $('npcTalkCard') ? $('npcTalkCard').textContent.replace(/\s+/g, ' ').trim() : ''
  };
}"""

AIM_NPC_JS = r"""([nx, nz, frac]) => {
  const cam = window.Act1World.cam, p = window.A1.player;
  const dist = 11.5;
  const gy = window.Act1World.groundY(p.x, p.z);
  const fovY = cam.fov * Math.PI / 180, aspect = innerWidth / innerHeight;
  const top = gy + 1.1 + 0.9; /* NPC 가슴~머리 높이를 겨냥 */
  /* NPC 정면은 광장(0, 0.5) 방향 — 카메라는 반드시 NPC 앞쪽(광장 쪽)에 둔다(뒤에서 보면 지붕에 가려짐) */
  const ux0 = 0 - nx, uz0 = 0.5 - nz, ul0 = Math.hypot(ux0, uz0) || 1, ux = ux0 / ul0, uz = uz0 / ul0;
  let best = null, bestErr = 1e9;
  for (let i = 0; i < 360; i++) {
    const th = i * Math.PI / 180;
    const cx = p.x + Math.sin(th) * dist, cz = p.z + Math.cos(th) * dist, cy = gy + 8.6;
    if ((cx - nx) * ux + (cz - nz) * uz < 3) continue;
    /* forward = normalize(player - cam) */
    let fx = p.x - cx, fy = (gy + 1.1) - cy, fz = p.z - cz;
    const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    /* right = normalize(cross(forward, up)) */
    let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const vx = nx - cx, vy = top - cy, vz = nz - cz;
    const depth = vx * fx + vy * fy + vz * fz;
    if (depth < 2) continue;
    const xr = (vx * rx + vz * rz) / depth;
    const f = 0.5 + 0.5 * (xr / (Math.tan(fovY / 2) * aspect));
    if (f < 0.25 || f > 0.95) continue;
    const err = Math.abs(f - frac);
    if (err < bestErr) { bestErr = err; best = { th, f }; }
  }
  if (best) window.A1.setCamYaw(best.th);
  const pl = window.A1.player; pl.yaw = Math.atan2(nx - pl.x, nz - pl.z);
  return best;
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
    """오두막 실내 → 상자 → 회상 Skip → 유품 수령 → 문 → 고향 마을 + 다크엔진 NPC 3종 로드 대기."""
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
    pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs && v.stats.npcs.placed === 3); }", timeout=120000, polling=300)


def skip_goddess_if_any(pg):
    """광장 자동 여신 강림 시네마가 떠 있으면 Skip."""
    try:
        pg.wait_for_function("() => { const g = window.A1.goddessShrine(); const o = document.getElementById('a1FlashVideo'); return g.active === true && !!o && !o.classList.contains('a1-hidden'); }", timeout=1500, polling=100)
    except Exception:
        return False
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
    pg.wait_for_timeout(300)
    return True


def warp(pg, x, z, wait=380):
    pg.evaluate("([x, z]) => { const p = window.A1.player; p.x = x; p.z = z; window.A1.setMoveVector(0, 0); }", [x, z])
    pg.wait_for_timeout(wait)
    skip_goddess_if_any(pg)


def state(pg):
    return pg.evaluate(STATE_JS)


def render_frame(pg):
    pg.evaluate("() => window.A1.forceVillageRender && window.A1.forceVillageRender()")
    pg.wait_for_timeout(220)


def run_desktop(pw, base):
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[desktop] ' + msg)
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: None if ('goddess-descent.mp4' in r.url and 'ABORT' in ((r.failure or '').upper())) else errs.append('reqfail:' + r.url[-80:] + ' ' + (r.failure or '')))
    boot_to_village(pg, base, '?class=warrior&a1time=day', 1440, 900)

    # ── 0) 좌표 기준표 — 모듈 VILLAGE_NPCS(동결) 와 대화창 NPC 좌표 1:1
    mod = pg.evaluate("""async () => {
      const mod = await import('./src/act1/act1_hometown_darkengine.js');
      return mod.VILLAGE_NPCS.map(n => ({ id: n.id, name: n.name, role: n.role, x: Math.round(n.x * 1000) / 1000, z: Math.round(n.z * 1000) / 1000 }));
    }""")
    talk0 = state(pg)['talk']
    same = len(mod) == 3 and len(talk0['npcs']) == 3 and all(
        abs(a['x'] - b['x']) < 0.002 and abs(a['z'] - b['z']) < 0.002 and a['name'] == b['name'] and a['id'] == b['id']
        for a, b in zip(mod, talk0['npcs']))
    chk(same and [n['name'] for n in talk0['npcs']][:3] == ['대장장이 브란', '잡화상 마를렌', '여관 주인 헬레나'] and all(n['name'] == '촌장님' for n in talk0['npcs'][3:]) and talk0['reach'] == 3.8,
        'NPC 기준표 불일치 %s / %s' % (mod, talk0['npcs']))
    probe['npcs'] = {'module': mod, 'talk': talk0['npcs'], 'reach': talk0['reach']}

    # ── 1) 대장장이 브란 — 3.6m 안 / 4.2m 밖 경계 · E 키 열기 · Esc 닫기
    warp(pg, *EDGE_IN)
    s_in = state(pg)
    warp(pg, *EDGE_OUT)
    s_out = state(pg)
    chk(s_in['target'] == 'npc:blacksmith' and s_in['tAct'] and s_in['promptVis'] and '대장장이 브란' in s_in['prompt'] and s_in['talk']['nearest'] and 3.5 < s_in['talk']['nearest']['dist'] < 3.7,
        '3.6m 안 상호작용 %s / %s' % (s_in['target'], s_in['prompt']))
    chk(s_out['target'] is None and not s_out['tAct'] and not s_out['promptVis'], '4.2m 밖 상호작용 제거 %s tAct=%s prompt=%s' % (s_out['target'], s_out['tAct'], s_out['promptVis']))
    probe['edge'] = {'in': {'target': s_in['target'], 'prompt': s_in['prompt'], 'dist': (s_in['talk']['nearest'] or {}).get('dist')}, 'out': {'target': s_out['target'], 'tAct': s_out['tAct']}}

    # 기존 닻(화덕) 우선 유지 — forgeApproach(5.72,-5.15) 는 브란 3.03m 안이지만 화덕 r2.35 안 → 'forge'
    warp(pg, 5.72, -5.15)
    s_forge = state(pg)
    chk(s_forge['target'] == 'forge', '화덕 닻 우선 깨짐: %s' % s_forge['target'])

    # 브란 상호작용 자리로 — E 키로 대화창 열기 → Esc 닫기
    warp(pg, *SPOTS['blacksmith'])
    s_b = state(pg)
    chk(s_b['target'] == 'npc:blacksmith' and s_b['tAct'] and s_b['promptVis'], '브란 자리 상호작용 %s' % s_b['target'])
    pg.keyboard.press('e')
    pg.wait_for_timeout(260)
    s_open = state(pg)
    chk(s_open['talk']['open'] and s_open['talk']['id'] == 'blacksmith' and s_open['talk']['dom']['visible'] and (not s_open['promptVis']), 'E 키로 브란 대화창 열기 실패 %s prompt=%s' % (s_open['talk']['open'], s_open['promptVis']))
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(220)
    s_closed = state(pg)
    chk((not s_closed['talk']['open']) and not s_closed['talk']['dom']['visible'] and s_closed['promptVis'] and s_closed['tAct'], 'Esc 로 대화창 닫기/프롬프트 복원 실패 prompt=%s tAct=%s' % (s_closed['promptVis'], s_closed['tAct']))

    # ── 2) 대장장이 브란 대화 — 강화 불가 → 강화 가능 → 강화 완료 → 가방 열기
    # ① 재료 부족 상태(강화 불가 · 버튼 비활성)
    pg.evaluate("() => { const S = window.A1.S; S.mats.rustIron = 2; S.mats.roughLeather = 1; S.gold = 40; window.A1.updateHud(); window.A1.openNpcTalk('blacksmith'); }")
    pg.wait_for_timeout(200)
    s_smith_ng = state(pg)
    btns_ng = {b['id']: b for b in s_smith_ng['talk']['dom']['buttons']}
    chk('강화 불가' in s_smith_ng['talk']['dom']['note'] and '2/8' in s_smith_ng['talk']['dom']['note'] and '1/4' in s_smith_ng['talk']['dom']['note'] and '40/150' in s_smith_ng['talk']['dom']['note'],
        '브란 재료 부족 안내 %s' % s_smith_ng['talk']['dom']['note'])
    chk(btns_ng.get('npcActSmithUpgrade') and btns_ng['npcActSmithUpgrade']['disabled'] and not btns_ng['npcActSmithBag']['disabled'],
        '브란 강화 불가 버튼 상태 %s' % btns_ng)
    chk('화덕' in s_smith_ng['talk']['dom']['line'] and '유품' in s_smith_ng['talk']['dom']['line'], '브란 안내 대사 %s' % s_smith_ng['talk']['dom']['line'][:40])
    pg.evaluate("() => window.A1.closeNpcTalk()")
    pg.wait_for_timeout(120)

    # ② 재료 지급(giveMats: 철 8 · 가죽 4 · 골드 150) → 카메라를 NPC 옆으로 → 강화 가능 상태 → 캡처
    pg.evaluate("() => window.A1.giveMats()")
    aim = pg.evaluate(AIM_NPC_JS, [mod[0]['x'], mod[0]['z'], 0.68])
    pg.wait_for_timeout(480)
    pg.evaluate("() => window.A1.openNpcTalk('blacksmith')")
    pg.wait_for_timeout(260)
    render_frame(pg)
    s_smith = state(pg)
    btns_ok = {b['id']: b for b in s_smith['talk']['dom']['buttons']}
    chk('강화 가능' in s_smith['talk']['dom']['note'] and btns_ok.get('npcActSmithUpgrade') and not btns_ok['npcActSmithUpgrade']['disabled'] and not btns_ok['npcActSmithBag']['disabled'],
        '브란 강화 가능 상태 %s / %s' % (s_smith['talk']['dom']['note'][:50], btns_ok))
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-npc-talk-blacksmith.png'), timeout=120000)
    card = s_smith['card']
    chk(card and card['l'] >= 0 and card['t'] >= 0 and card['r'] <= 1440 and card['b'] <= 900 and s_smith['lay']['overlaps'] == [],
        '브란 대화창 화면/겹침 %s overlaps=%s' % (card, s_smith['lay']['overlaps']))
    probe['blacksmith'] = {'aim': aim, 'note': s_smith['talk']['dom']['note'], 'buttons': s_smith['talk']['dom']['buttons'], 'card': card, 'text': s_smith['bodyText']}

    # ③ [유품 연마 · 강화] 클릭 → 2단계 은빛 · 강화 완료 표시 · 버튼 비활성
    pg.evaluate("() => document.getElementById('npcActSmithUpgrade').click()")
    pg.wait_for_timeout(350)
    s_smith_up = state(pg)
    st_up = pg.evaluate("() => { const s = window.A1.debugState(); return { heirloom: s.heirloom, upgraded: s.upgraded, mats: s.mats, gold: s.gold, talk: s.npcTalk }; }")
    btns_done = {b['id']: b for b in st_up['talk']['dom']['buttons']}
    chk(st_up['heirloom'] and st_up['heirloom']['stage'] == 2 and st_up['upgraded'] and st_up['talk']['upgrades'] == 1 and st_up['mats'] == {'rustIron': 0, 'roughLeather': 0} and st_up['gold'] == 0,
        '브란 강화 결과 %s' % json.dumps(st_up, ensure_ascii=False)[:200])
    chk('강화 완료' in st_up['talk']['dom']['note'] and btns_done.get('npcActSmithUpgrade') and btns_done['npcActSmithUpgrade']['disabled'],
        '브란 강화 완료 표시 %s / %s' % (st_up['talk']['dom']['note'][:50], btns_done))
    probe['blacksmith']['afterUpgrade'] = {'heirloom': st_up['heirloom'], 'upgrades': st_up['talk']['upgrades'], 'note': st_up['talk']['dom']['note']}

    # ④ [가방 열기] → 가방 열림 + 대화창 닫힘
    pg.evaluate("() => document.getElementById('npcActSmithBag').click()")
    pg.wait_for_timeout(350)
    s_bag = pg.evaluate("() => ({ bag: !!window.A1.bagOpen, bagVis: !document.getElementById('a1Bag').classList.contains('a1-hidden'), dlgVis: !document.getElementById('a1NpcTalk').classList.contains('a1-hidden'), talk: window.A1.npcTalkState() })")
    chk(s_bag['bag'] and s_bag['bagVis'] and (not s_bag['dlgVis']) and (not s_bag['talk']['open']) and s_bag['talk']['bagFromNpc'] == 1,
        '브란 [가방 열기] %s' % json.dumps({k: s_bag[k] for k in ('bag', 'bagVis', 'dlgVis')}, ensure_ascii=False))
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(250)

    # ── 3) 잡화상 마를렌 — 골드 구매
    pg.evaluate("() => { const S = window.A1.S; S.gold = 64; S.potions.hp = 2; S.potions.mp = 1; window.A1.updateHud(); }")
    warp(pg, *SPOTS['generalMerchant'])
    s_m = state(pg)
    chk(s_m['target'] == 'npc:generalMerchant' and s_m['tAct'], '마를렌 자리 상호작용 %s' % s_m['target'])
    aim_m = pg.evaluate(AIM_NPC_JS, [mod[1]['x'], mod[1]['z'], 0.68])
    pg.wait_for_timeout(480)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(260)
    render_frame(pg)
    s_mer = state(pg)
    btns_m = {b['id']: b for b in s_mer['talk']['dom']['buttons']}
    chk(s_mer['talk']['open'] and s_mer['talk']['id'] == 'generalMerchant' and btns_m.get('npcActBuyHp') and btns_m.get('npcActBuyMp') and (not btns_m['npcActBuyHp']['disabled']) and (not btns_m['npcActBuyMp']['disabled']),
        '마를렌 대화창/구매 버튼 %s' % btns_m)
    chk('25 G' in s_mer['bodyText'] and '20 G' in s_mer['bodyText'] and 'HP 물약' in s_mer['bodyText'] and 'MP 물약' in s_mer['bodyText'] and '64 G' in s_mer['goldLabel'],
        '마를렌 가격/보유 골드 표시 %s / %s' % (s_mer['goldLabel'], s_mer['bodyText'][:60]))
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-npc-talk-merchant.png'), timeout=120000)
    probe['merchant'] = {'aim': aim_m, 'note': s_mer['talk']['dom']['note'], 'buttons': s_mer['talk']['dom']['buttons'], 'card': s_mer['card'], 'goldLabel': s_mer['goldLabel'], 'text': s_mer['bodyText']}

    # HP 물약 구매: 64 → 39 G · HP 물약 2 → 3
    pg.evaluate("() => document.getElementById('npcActBuyHp').click()")
    pg.wait_for_timeout(260)
    b1 = pg.evaluate("() => { const st = window.A1.debugState(); return { gold: st.gold, potions: window.A1.S.potions, talk: st.npcTalk }; }")
    btns_m1 = {b['id']: b for b in b1['talk']['dom']['buttons']}
    chk(b1['gold'] == 39 and b1['potions']['hp'] == 3 and b1['potions']['mp'] == 1 and b1['talk']['buys'] == 1 and b1['talk']['buysBy']['hp'] == 1,
        'HP 물약 구매(64→39 G · hp 2→3) %s' % json.dumps(b1, ensure_ascii=False)[:160])
    chk((not btns_m1['npcActBuyHp']['disabled']) and (not btns_m1['npcActBuyMp']['disabled']), '39 G 일 때 두 물약 모두 구매 가능해야 %s' % btns_m1)

    # MP 물약 구매: 39 → 19 G · MP 물약 1 → 2 → 이제 19 G 로 둘 다 부족(25/20) → 비활성 + '골드 부족' 안내
    pg.evaluate("() => document.getElementById('npcActBuyMp').click()")
    pg.wait_for_timeout(260)
    b2 = pg.evaluate("() => { const st = window.A1.debugState(); return { gold: st.gold, potions: window.A1.S.potions, talk: st.npcTalk }; }")
    btns_m2 = {b['id']: b for b in b2['talk']['dom']['buttons']}
    chk(b2['gold'] == 19 and b2['potions']['mp'] == 2 and b2['talk']['buys'] == 2 and b2['talk']['buysBy']['mp'] == 1,
        'MP 물약 구매(39→19 G · mp 1→2) %s' % json.dumps(b2, ensure_ascii=False)[:160])
    chk(btns_m2['npcActBuyHp']['disabled'] and btns_m2['npcActBuyMp']['disabled'] and '골드 부족' in b2['talk']['dom']['note'] and '6 G 부족' in b2['talk']['dom']['note'] and '1 G 부족' in b2['talk']['dom']['note'],
        '골드 부족 비활성/안내 %s / %s' % (btns_m2, b2['talk']['dom']['note']))
    # 비활성 버튼 클릭 무효 · API 골드 부족 거부
    pg.evaluate("() => { document.getElementById('npcActBuyHp').click(); document.getElementById('npcActBuyMp').click(); }")
    pg.wait_for_timeout(150)
    b3 = pg.evaluate("() => { const st = window.A1.debugState(); const r = window.A1.npcBuy('hp'); return { gold: st.gold, potions: window.A1.S.potions, buys: st.npcTalk.buys, apiRet: r }; }")
    chk(b3['gold'] == 19 and b3['potions']['hp'] == 3 and b3['potions']['mp'] == 2 and b3['buys'] == 2 and b3['apiRet'] is False,
        '골드 부족 구매 차단 %s' % json.dumps(b3, ensure_ascii=False))
    probe['merchant']['purchase'] = {'afterHp': {'gold': b1['gold'], 'hp': b1['potions']['hp']}, 'afterMp': {'gold': b2['gold'], 'mp': b2['potions']['mp']}, 'poor': {'gold': b3['gold'], 'note': b2['talk']['dom']['note'], 'buttons': [btns_m2['npcActBuyHp']['disabled'], btns_m2['npcActBuyMp']['disabled']]}}
    # 배경(딤) 클릭으로 닫기
    pg.mouse.click(30, 450)
    pg.wait_for_timeout(200)
    chk(not state(pg)['talk']['open'], '배경 클릭으로 대화창 닫기 실패')

    # ── 4) 여관 주인 헬레나 — 휴식 + 2막/여관 실내 안내
    # 2026-12-26 HUD v3 #813 물약 자동 먹기(35% 이하) 이후 — 임계치(35%) 위이면서 가득 차지 않은 값으로 세팅
    pg.evaluate("() => { const S = window.A1.S; S.hp = 70; S.mp = 20; window.A1.updateHud(); }")
    warp(pg, *SPOTS['innkeeper'])
    s_i = state(pg)
    chk(s_i['target'] == 'npc:innkeeper' and s_i['tAct'] and '여관 주인 헬레나' in s_i['prompt'], '헬레나 자리 상호작용 %s %s' % (s_i['target'], s_i['prompt']))
    aim_i = pg.evaluate(AIM_NPC_JS, [mod[2]['x'], mod[2]['z'], 0.68])
    pg.wait_for_timeout(480)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(260)
    render_frame(pg)
    s_inn = state(pg)
    btns_i = {b['id']: b for b in s_inn['talk']['dom']['buttons']}
    chk(s_inn['talk']['open'] and s_inn['talk']['id'] == 'innkeeper' and '2막' in s_inn['talk']['dom']['line'] and '여관 실내' in s_inn['talk']['dom']['line'],
        '헬레나 2막/여관 실내 안내 대사 %s' % s_inn['talk']['dom']['line'][:60])
    chk(btns_i.get('npcActRest') and (not btns_i['npcActRest']['disabled']) and btns_i.get('npcActInnInfo') and 'HP 70/128' in s_inn['talk']['dom']['note'] and '100%' in s_inn['talk']['dom']['note'],
        '헬레나 휴식 버튼/기력 표시 %s / %s' % (btns_i, s_inn['talk']['dom']['note'][:50]))
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-npc-talk-innkeeper.png'), timeout=120000)
    probe['innkeeper'] = {'aim': aim_i, 'note': s_inn['talk']['dom']['note'], 'buttons': s_inn['talk']['dom']['buttons'], 'card': s_inn['card'], 'text': s_inn['bodyText']}

    # [여관에서 쉬어 가기] 클릭 → 암전 + HP·MP 100% 회복
    pg.evaluate("() => document.getElementById('npcActRest').click()")
    pg.wait_for_timeout(170)
    mid = pg.evaluate("() => { const t = window.A1.npcTalkState(); return { restActive: t.restActive, fadeOn: t.dom.restFadeOn }; }")
    chk(mid['restActive'] and mid['fadeOn'], '휴식 암전 미표시 %s' % json.dumps(mid, ensure_ascii=False))
    try:
        pg.wait_for_function("() => window.A1.npcTalkState().restActive === false", timeout=5000, polling=80)
    except Exception:
        pass
    pg.wait_for_timeout(150)
    s_rest = pg.evaluate("() => { const st = window.A1.debugState(); return { hp: st.hp, maxHp: st.maxHp, mp: st.mp, maxMp: st.maxMp, talk: st.npcTalk, fadeOn: st.npcTalk.dom.restFadeOn }; }")
    btns_r = {b['id']: b for b in s_rest['talk']['dom']['buttons']}
    chk(s_rest['hp'] == s_rest['maxHp'] and s_rest['mp'] == s_rest['maxMp'] and s_rest['talk']['rests'] == 1 and (not s_rest['fadeOn']) and btns_r['npcActRest']['disabled'],
        '헬레나 휴식 결과 %s' % json.dumps({'hp': s_rest['hp'], 'maxHp': s_rest['maxHp'], 'mp': s_rest['mp'], 'maxMp': s_rest['maxMp'], 'rests': s_rest['talk']['rests'], 'fadeOn': s_rest['fadeOn'], 'btnDis': btns_r['npcActRest']['disabled']}, ensure_ascii=False))
    chk('기력이 가득' in s_rest['talk']['dom']['note'], '휴식 후 기력 표시 %s' % s_rest['talk']['dom']['note'][:60])
    probe['innkeeper']['rest'] = {'duringFade': mid, 'hp': s_rest['hp'], 'maxHp': s_rest['maxHp'], 'mp': s_rest['mp'], 'maxMp': s_rest['maxMp'], 'rests': s_rest['talk']['rests'], 'note': s_rest['talk']['dom']['note']}
    # [여관 실내 안내] → 2막 안내 토스트 + 카운트
    pg.evaluate("() => document.getElementById('npcActInnInfo').click()")
    pg.wait_for_timeout(150)
    inn_info = pg.evaluate("() => ({ innInfos: window.A1.npcTalkState().innInfos, toast: document.getElementById('a1Toast').textContent })")
    chk(inn_info['innInfos'] == 1 and '2막' in inn_info['toast'] and '여관' in inn_info['toast'], '여관 실내 안내 토스트 %s' % json.dumps(inn_info, ensure_ascii=False)[:120])
    pg.evaluate("() => document.getElementById('npcTalkClose').click()")
    pg.wait_for_timeout(200)
    chk(not state(pg)['talk']['open'], '닫기(✕) 버튼 실패')

    # ── 5) UI 톤·한글 — 대화창 텍스트 100% 한글 · OS 이모지 0 · 닫은 뒤 HUD overlaps=[]/oov=[]
    text_all = ' '.join([probe['blacksmith']['text'], probe['merchant']['text'], probe['innkeeper']['text']])
    emo = EMOJI_RE.findall(text_all)
    chk(not emo and len(HANGUL_RE.findall(text_all)) > 60, '대화창 이모지/한글 검사 emoji=%s hangul=%d' % (emo[:6], len(HANGUL_RE.findall(text_all))))
    final = state(pg)
    chk(final['lay']['overlaps'] == [] and final['lay']['outOfViewport'] == [] and final['lay']['centerClear'], '닫은 뒤 HUD 겹침/이탈 %s / %s' % (final['lay']['overlaps'], final['lay']['outOfViewport']))
    style = pg.evaluate("""() => { const c = document.getElementById('npcTalkCard'), cs = getComputedStyle(c); const b = document.querySelector('.a1-nt-btn'); const bs = getComputedStyle(b); return { cardBg: cs.backgroundImage.slice(0, 120), border: cs.borderTopColor, btnBorder: bs.borderTopColor, radius: cs.borderTopLeftRadius, font: cs.fontFamily.slice(0, 40) }; }""")
    chk('226, 181, 106' in style['border'] or 'rgb(226, 181, 106)' in style['border'], '대화창 앤틱 골드 테두리 %s' % style)
    probe['style'] = style
    probe['openCounts'] = {'opens': final['talk']['opens'], 'closes': final['talk']['closes'], 'buys': final['talk']['buys'], 'rests': final['talk']['rests'], 'upgrades': final['talk']['upgrades'], 'bagFromNpc': final['talk']['bagFromNpc'], 'innInfos': final['talk']['innInfos']}
    if errs:
        fails.append('[desktop] 오류 %s' % errs[:5])
    ctx.close(); br.close()
    return probe, fails


def run_mobile(pw, base):
    probe = {}; fails = []
    def chk(cond, msg):
        if not cond:
            fails.append('[mobile] ' + msg)
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: None if ('goddess-descent.mp4' in r.url and 'ABORT' in ((r.failure or '').upper())) else errs.append('reqfail:' + r.url[-80:] + ' ' + (r.failure or '')))
    boot_to_village(pg, base, '?class=warrior&a1time=day', 844, 390)
    # 노치 시뮬레이션 — CSS env(safe-area-inset-*) 가 좌/우 59px · 아래 21px 인 가로 아이폰
    pg.evaluate("""([l, r, b]) => {
      const rs = document.documentElement.style;
      rs.setProperty('--safe-left', l + 'px'); rs.setProperty('--safe-right', r + 'px'); rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', b + 'px');
      const pr = document.getElementById('a1SafeProbe'); if (pr) pr.style.padding = '0px ' + r + 'px ' + b + 'px ' + l + 'px';
      window.A1.layoutHud(); window.A1.checkLayout();
    }""", [NOTCH_L, NOTCH_R, NOTCH_B])
    pg.wait_for_timeout(350)
    pg.evaluate("() => { const S = window.A1.S; S.gold = 64; S.potions.hp = 2; S.potions.mp = 1; window.A1.updateHud(); }")
    warp(pg, *SPOTS['generalMerchant'])
    s_m = state(pg)
    chk(s_m['target'] == 'npc:generalMerchant' and s_m['tAct'], '모바일 마를렌 상호작용 %s' % s_m['target'])
    pg.evaluate(AIM_NPC_JS, [s_m['talk']['npcs'][1]['x'], s_m['talk']['npcs'][1]['z'], 0.80])
    pg.wait_for_timeout(460)
    # tAct 버튼 탭으로 대화창 열기
    pg.tap('#tAct')
    pg.wait_for_timeout(300)
    skip_goddess_if_any(pg)
    s_open = state(pg)
    chk(s_open['talk']['open'] and s_open['talk']['id'] == 'generalMerchant', 'tAct 탭으로 대화창 열기 %s' % s_open['talk']['open'])
    pg.wait_for_timeout(250)
    render_frame(pg)
    s_dlg = state(pg)
    card = s_dlg['card']; dlg = s_dlg['dlg']
    in_safe = bool(card) and card['l'] >= NOTCH_L - 1 and card['r'] <= 844 - NOTCH_R + 1 and card['t'] >= -1 and card['b'] <= 390 - NOTCH_B + 1
    chk(in_safe, '모바일 노치 안전영역 밖 카드 %s' % card)
    chk(dlg and dlg['w'] == 844 and dlg['h'] == 390, '대화창 딤이 뷰포트를 꽉 채우지 않음 %s' % dlg)
    btns = {b['id']: b for b in s_dlg['talk']['dom']['buttons']}
    chk(btns.get('npcActBuyHp') and btns.get('npcActBuyMp') and (not btns['npcActBuyHp']['disabled']), '모바일 구매 버튼 %s' % btns)
    # 카드 안 버튼이 카드 밖으로 넘치지 않는지
    overflow = pg.evaluate("""() => {
      const c = document.getElementById('npcTalkCard').getBoundingClientRect();
      const bad = [];
      document.querySelectorAll('#npcTalkCard button, #npcTalkCard .a1-nt-line, #npcTalkCard .a1-nt-note').forEach((e) => { const r = e.getBoundingClientRect(); if (r.left < c.left - 0.5 || r.right > c.right + 0.5 || r.bottom > c.bottom + 0.5) bad.push(e.id || e.className); });
      return bad;
    }""")
    chk(overflow == [], '모바일 카드 밖 이탈 요소 %s' % overflow)
    # 모바일 구매 1회 — 터치 탭으로 실제 구매
    pg.tap('#npcActBuyMp')
    pg.wait_for_timeout(260)
    b1 = pg.evaluate("() => { const st = window.A1.debugState(); return { gold: st.gold, potions: window.A1.S.potions, buys: st.npcTalk.buys }; }")
    chk(b1['gold'] == 44 and b1['potions']['mp'] == 2 and b1['buys'] == 1, '모바일 MP 물약 구매 %s' % json.dumps(b1, ensure_ascii=False))
    pg.screenshot(path=os.path.join(WORK, 'act1_npc_talk_mobile_notch.png'), timeout=120000)
    pg.tap('#npcTalkClose')
    pg.wait_for_timeout(250)
    s_closed = state(pg)
    chk((not s_closed['talk']['open']) and s_closed['lay']['overlaps'] == [] and s_closed['lay']['outOfViewport'] == [], '모바일 닫은 뒤 HUD %s / %s' % (s_closed['lay']['overlaps'], s_closed['lay']['outOfViewport']))
    # 노치에서 여관 주인 대화도 카드가 안전영역 안인지
    warp(pg, *SPOTS['innkeeper'])
    pg.tap('#tAct')
    pg.wait_for_timeout(300)
    s_inn = state(pg)
    card2 = s_inn['card']
    in_safe2 = bool(card2) and card2['l'] >= NOTCH_L - 1 and card2['r'] <= 844 - NOTCH_R + 1 and card2['t'] >= -1 and card2['b'] <= 390 - NOTCH_B + 1 and s_inn['talk']['id'] == 'innkeeper'
    chk(in_safe2, '모바일 헬레나 카드 안전영역 %s' % card2)
    pg.tap('#npcTalkClose')
    pg.wait_for_timeout(200)
    probe['card'] = card
    probe['innCard'] = card2
    probe['purchase'] = b1
    if errs:
        fails.append('[mobile] 오류 %s' % errs[:5])
    ctx.close(); br.close()
    return probe, fails


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    probe = {'fails': []}
    with sync_playwright() as pw:
        d, f1 = run_desktop(pw, base)
        probe['desktop'] = d; probe['fails'] += f1
        m, f2 = run_mobile(pw, base)
        probe['mobile'] = m; probe['fails'] += f2
    srv.shutdown()
    with open(os.path.join(WORK, 'act1_npc_talk_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    print('shots:', os.path.join(DOWNLOADS, 'act1-npc-talk-blacksmith.png'), '|', os.path.join(DOWNLOADS, 'act1-npc-talk-merchant.png'), '|', os.path.join(DOWNLOADS, 'act1-npc-talk-innkeeper.png'), '|', os.path.join(WORK, 'act1_npc_talk_mobile_notch.png'))
    print('blacksmith:', json.dumps(probe['desktop'].get('blacksmith', {}).get('buttons'), ensure_ascii=False))
    print('merchant:', json.dumps(probe['desktop'].get('merchant', {}).get('buttons'), ensure_ascii=False))
    print('innkeeper:', json.dumps(probe['desktop'].get('innkeeper', {}).get('buttons'), ensure_ascii=False))
    print('counts:', json.dumps(probe['desktop'].get('openCounts'), ensure_ascii=False))
    if probe['fails']:
        print('❌ NPC TALK QA FAIL %d건' % len(probe['fails']))
        for x in probe['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ NPC TALK QA PASS — 대장장이 브란 · 잡화상 마를렌 · 여관 주인 헬레나 (데스크톱 1440×900 · 모바일 노치 844×390)')


if __name__ == '__main__':
    main()
