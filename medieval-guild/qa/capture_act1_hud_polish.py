#!/usr/bin/env python3
"""1막 HUD 마감 검수 캡처 — #52 · #53 · #59 · #61 · #62 · #63 (2026-12-28).

  python3 qa/capture_act1_hud_polish.py            (medieval-guild 폴더에서)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · #61  신규 스킬 액션 아이콘 8종(assets/skills/*.png 256×256 원형 컷) + CLASS_SKILL_ICONS 4직업 매핑 교체
  · #59  탐험 4번(귀환 포탈) 아이콘 → assets/skills/portal_return.png
  · #52  공격 스킬 호 4개(82°·124°·166°·208° · 42° 등간격 · orbitR = atk/2 + skill/2 + 14px)
         + 회피 버튼은 호에서 분리해 하단 슬롯 줄 오른쪽(AUTO 왼쪽) 단독 배치
  · #53  미습득 스킬 칸 = 조용한 빈 원(자물쇠·아이콘 0)
  · #62  카메라 시점 2/3 버튼 → 우상단 아이콘 줄 [가방] 왼쪽 컴팩트 [📷 2/3] 알약
  · #63  우상단 4개 아이콘 = 다크 에스프레소 메달리온 + 앤틱 골드 금속 글리프
  · 데스크톱 1440×900 · 모바일 844×390(노치 시뮬 safe L/R 59 · B 21) 실화면 캡처 + 퀘스트 패널 펼침 충돌 0

산출(→ /workspace/downloads):
  act1-hud-polish-desktop.png         데스크톱 1440×900 실화면
  act1-hud-polish-mobile.png          모바일 844×390 노치 시뮬 실화면
  act1-hud-polish-mobile-locked.png   모바일 — 미습득 스킬 빈 원(#53) 상태
  act1-hud-polish-fan-crop-live.png   모바일 우하단 부채꼴 확대 크롭(실화면 1× → 1.6×) — 2× 선명 크롭은 test_hud_v3.py 가 act1-hud-polish-fan-crop.png 로 생성
  act1-hud-polish-icons-sheet.png     신규 아이콘 시트(교체 전 → 교체 후)
  /workspace/work/act1_hud_polish_probe.json  전체 실측 로그
"""
import functools, http.server, json, os, re, socketserver, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
DOWNLOADS = os.environ.get('HP_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('HP_PROBE', '/workspace/work/act1_hud_polish_probe.json')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'

NEW_ICONS = ['warrior_charge', 'warrior_slam', 'mage_slam', 'rogue_slam', 'rogue_shadow', 'ranger_slam', 'ranger_pierce', 'portal_return']
OLD_WEAPON = ['b18-wpn-blood-claymore', 'my-flame-greatsword', 'wpn-staff', 'b11-wpn-assassin-twin', 'b22-wpn-twinblade-shadow', 'b11-wpn-bone-bow', 'b21-ammo-silver-arrow', 'b22-wpn-orb-sapphire']
EXPECT_MAP = {
    'warrior': {'heavy': 'warrior_slam.png', 'skill1': 'whirlwind.png', 'skill2': 'warrior_charge.png'},
    'mage': {'heavy': 'mage_slam.png', 'skill1': 'fireball.png', 'skill2': 'frost_meteor.png'},
    'rogue': {'heavy': 'rogue_slam.png', 'skill1': 'rogue_shadow.png', 'skill2': 'poison_dagger.png'},
    'ranger': {'heavy': 'ranger_slam.png', 'skill1': 'ranger_pierce.png', 'skill2': 'multishot.png'},
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


RESULTS = []
def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:800]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:400], flush=True)


def static_scan():
    from PIL import Image
    sk_dir = os.path.join(MG, 'assets', 'skills')
    ok_all = True; info = {}
    for n in NEW_ICONS:
        p = os.path.join(sk_dir, n + '.png')
        if not os.path.exists(p):
            ok_all = False; info[n] = 'missing'; continue
        im = Image.open(p).convert('RGBA')
        a = im.split()[3]
        corner = a.getpixel((2, 2)); center = a.getpixel((128, 128))
        info[n] = {'size': im.size, 'cornerA': corner, 'centerA': center}
        if im.size != (256, 256) or corner > 4 or center < 250:
            ok_all = False
    add('static-icons-8-256-circular', ok_all, json.dumps(info, ensure_ascii=False)[:500])

    combat = open(os.path.join(MG, 'src', 'act1', 'act1_combat.js'), encoding='utf-8').read()
    m = re.search(r'var CLASS_SKILL_ICONS = \{(.*?)\n  \};', combat, re.S)
    body = m.group(1) if m else ''
    got = {}
    for cls in ('warrior', 'mage', 'rogue', 'ranger'):
        mm = re.search(cls + r":\s*\{([^}]+)\}", body)
        if not mm: continue
        got[cls] = dict(re.findall(r"(\w+):\s*'\./assets/skills/([^']+)'", mm.group(1)))
    add('static-class-skill-map-no-weapons', got == EXPECT_MAP, 'CLASS_SKILL_ICONS=%s' % json.dumps(got, ensure_ascii=False)[:500])
    add('static-no-glb-weapon-in-map', 'assets/icons/glb' not in body, 'CLASS_SKILL_ICONS 에서 무기 아이템 PNG 제거')
    miss = [v for cls in got.values() for v in cls.values() if not os.path.exists(os.path.join(sk_dir, v))]
    add('static-map-files-exist', not miss, '누락=%s' % miss)

    add('static-portal-icon-wired', "assets/skills/portal_return.png" in combat and 'b22-wpn-orb-sapphire.png' not in combat,
        '탐험 4번 귀환 포탈 → portal_return.png')
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    add('static-cache-busters', all(s in html for s in ['act1_hud_v3.css?v=4', 'act1_hud_v3.js?v=7', 'act1_combat.js?v=13']),
        'css v4 · hud js v7 · combat v13')


def on_console(errs, m):
    if m.type != 'error': return
    if "GLTFLoader: Couldn't load texture blob" in m.text: return
    errs.append('console:' + m.text[:240])


def boot(pg, base, tag=''):
    t0 = time.time()
    def mark(s): print('[%s +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    pg.goto(base + URL_PATH + '?class=warrior&gender=m&name=%s&a1time=day' % quote('아셀'), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=300)
    mark('booted')
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    mark('hero ready')
    try:
        pg.wait_for_function("() => { const o = window.A1.opening(); return o.wake.active === true || o.wake.done === true || o.phase === 'free'; }", timeout=30000, polling=150)
    except Exception as e:
        print('[%s] wake-start wait: %s' % (tag, str(e)[:100]), flush=True)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    try:
        pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true || (!w.active && window.A1.opening().phase === 'free'); }", timeout=90000, polling=200)
    except Exception as e:
        print('[%s] wake-done wait: %s' % (tag, str(e)[:100]), flush=True)
        pg.evaluate("() => { try { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); } catch (e) {} }")
        pg.wait_for_timeout(600)
    pg.wait_for_timeout(300)
    mark('wake done')


MEASURE_JS = r"""() => {
  const R = (el) => { const b = el.getBoundingClientRect(); return { l:+b.left.toFixed(2), t:+b.top.toFixed(2), r:+b.right.toFixed(2), b:+b.bottom.toFixed(2), w:+b.width.toFixed(2), h:+b.height.toFixed(2), cx:+((b.left+b.right)/2).toFixed(2), cy:+((b.top+b.bottom)/2).toFixed(2) }; };
  const q = (id) => document.getElementById(id);
  const items = {};
  ['tAtk','hv3-tSkill3','hv3-tSkill2','tHeavy','hv3-tSkill1','tDodge','hv3AutoHunt','a1CamToggle','a1BagBtn','a1MenuRank','a1MenuQuests','a1MenuSettings','a1QuestToggle','pBtnHp','pBtnMp','hv3SlotRow','a1Minimap','a1Quests'].forEach(id => { const e = q(id); if (e) items[id] = R(e); });
  const m = window.A1Hud.getMetrics();
  const imgInfo = (id) => { const e = q(id); const img = e && e.querySelector('img.hv3-cbtn__img'); if (!img) return null;
    const cs = getComputedStyle(img); return { src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0, nw: img.naturalWidth, fit: cs.objectFit, op: +parseFloat(cs.opacity).toFixed(2), deg: e.getAttribute('data-deg'), orbitR: e.getAttribute('data-orbit-r'), placement: e.getAttribute('data-placement') }; };
  const sk = {}; ['tAtk','hv3-tSkill3','hv3-tSkill2','tHeavy','hv3-tSkill1','tDodge'].forEach(id => { sk[id] = imgInfo(id); });
  const lockOf = (id) => { const e = q(id); if (!e) return null; const lk = e.querySelector('.hv3-cbtn__lock'); const cs = getComputedStyle(e);
    return { cls: e.className, aria: e.getAttribute('aria-label'), ariaDisabled: e.getAttribute('aria-disabled'), imgOp: sk[id] ? sk[id].op : null, lockDisplay: lk ? getComputedStyle(lk).display : null, border: cs.borderTopColor }; };
  const p4 = q('hv3-q4'); const p4img = p4 ? p4.querySelector('img') : null;
  const portalSlot = p4img ? { src: p4img.getAttribute('src'), ok: p4img.complete && p4img.naturalWidth > 0, nw: p4img.naturalWidth } : null;
  const menu = ['a1BagBtn','a1MenuRank','a1MenuQuests','a1MenuSettings'].map(id => { const e = q(id); const cs = getComputedStyle(e); const svg = e.querySelector('svg'); const sr = svg ? svg.getBoundingClientRect() : null;
    return { id, bgImg: cs.backgroundImage.slice(0, 70), bw: cs.borderTopWidth, bcol: cs.borderTopColor, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, svgW: sr ? +sr.width.toFixed(1) : null,
      gold: svg ? Array.from(svg.querySelectorAll('[fill],[stroke]')).some(n => ((n.getAttribute('fill') || '') + (n.getAttribute('stroke') || '')).indexOf('hv3-gold') >= 0) : false }; });
  const cam = q('a1CamToggle'); const camCs = cam ? getComputedStyle(cam) : null; const lbl = q('a1CamLabel'); const lblCs = lbl ? getComputedStyle(lbl) : null;
  const camInfo = cam ? { display: camCs.display, w: cam.offsetWidth, h: cam.offsetHeight, idx: (q('a1CamIdx') || {}).textContent, labelDisplay: lblCs ? lblCs.display : null, label: lbl ? lbl.textContent : null, aria: cam.getAttribute('aria-label'), bg: camCs.backgroundImage.slice(0, 50), border: camCs.borderTopColor } : null;
  const layout = window.A1.checkLayout();
  const st = window.A1.debugState();
  const dbg = { wm: window.Act1World ? window.Act1World.mode : null, vi: (window.Act1World && window.Act1World.villageInfo) ? (() => { const v = window.Act1World.villageInfo(); return { ready: v.ready, error: v.error || null }; })() : null,
    cabinCls: (q('a1Cabin3D') || {}).className, villageCls: (q('a1Village3D') || {}).className, zoneCls: (q('a1Zone3D') || {}).className, eastCls: (q('a1East3D') || {}).className,
    vcanvas: (() => { const c = document.querySelector('#a1Village3D canvas'); return c ? [c.width, c.height] : null; })(), ccanvas: (() => { const c = document.querySelector('#a1Cabin3D canvas'); return c ? [c.width, c.height] : null; })() };
  return { dbg, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, items,
    metrics: m ? { desk: m.desk, u: +m.u.toFixed(3), atk: m.atk, skill: m.skill, orbitR: m.orbitR, clusterInset: m.clusterInset, atkCx: m.atkCx, atkCy: m.atkCy, dodgeCx: m.dodgeCx, dodgeCy: m.dodgeCy, dodgeR: m.dodgeR, autoCx: m.autoCx, autoCy: m.autoCy, autoR: m.autoR, slotRowLeft: m.slotRowLeft, slotRowW: m.slotRowW, safe: m.safe } : null,
    skills: sk, locks: { skill1: lockOf('hv3-tSkill1'), ult: lockOf('hv3-tSkill3'), attack: lockOf('tAtk') }, portalSlot, menu, cam: camInfo, layout,
    state: { mode: st.mode, q0: st.quests[0], hero: st.hero } };
}"""


def overlap(a, b):
    ix = min(a['r'], b['r']) - max(a['l'], b['l'])
    iy = min(a['b'], b['b']) - max(a['t'], b['t'])
    return (ix, iy) if (ix > 0.5 and iy > 0.5) else None


def check_measure(tag, d, mobile, fails, out):
    import math
    it = d['items']; mt = d['metrics']; cam = d['cam']
    def chk(cond, msg):
        if not cond: fails.append('[%s] %s' % (tag, msg))
    out[tag] = d

    # ── #61 스킬 아이콘 (전사 기본: tHeavy=warrior_slam, skill2=warrior_charge, skill1=whirlwind, attack=basic_attack)
    want = {'tAtk': 'basic_attack.png', 'tHeavy': 'warrior_slam.png', 'hv3-tSkill2': 'warrior_charge.png', 'hv3-tSkill1': 'whirlwind.png', 'hv3-tSkill3': 'relic-lantern-stage1.png', 'tDodge': 'dash.png'}
    for k, fn in want.items():
        s = d['skills'].get(k)
        chk(s is not None and s['ok'] and fn in (s['src'] or ''), '#61 %s 아이콘 %s (기대 %s)' % (k, s, fn))
        chk(s is not None and '/assets/icons/glb/b' not in (s['src'] or '') and 'my-flame-greatsword' not in (s['src'] or ''), '#61 %s 에 무기 아이템 PNG 잔존: %s' % (k, s and s['src']))

    # ── #59 귀환 포탈 아이콘
    p = d['portalSlot']
    chk(p is not None and p['ok'] and 'portal_return.png' in (p['src'] or ''), '#59 탐험 4번 포탈 아이콘 %s' % (p,))

    # ── #52 공격 스킬 호 4개 + 회피 분리
    atk = it['tAtk']; fan_ids = ['hv3-tSkill3', 'hv3-tSkill2', 'tHeavy', 'hv3-tSkill1']; fan_deg = [82, 124, 166, 208]
    radii = []
    for oid, wd in zip(fan_ids, fan_deg):
        o = it[oid]; s = d['skills'][oid]
        r = math.hypot(o['cx'] - atk['cx'], o['cy'] - atk['cy']); radii.append(r)
        gap = r - (atk['w'] / 2 + o['w'] / 2)
        chk(13.5 <= gap <= 22.5, '#52 %s ↔ 공격 외곽 간격 %.2f (14~22 기대)' % (oid, gap))
        ang = math.degrees(math.atan2(atk['cy'] - o['cy'], o['cx'] - atk['cx'])) % 360
        chk(abs(ang - wd) <= 0.6, '#52 %s 각도 %.1f° (%.0f° 기대)' % (oid, ang, wd))
        chk(s and s['deg'] == str(wd), '#52 %s data-deg %s' % (oid, s and s['deg']))
    chk(max(abs(r - sum(radii) / 4) for r in radii) <= 0.5, '#52 반지름 오차 >0.5px: %s' % [round(r, 2) for r in radii])
    for i in range(4):
        for j in range(i + 1, 4):
            a = it[fan_ids[i]]; b = it[fan_ids[j]]
            gap = math.hypot(a['cx'] - b['cx'], a['cy'] - b['cy']) - (a['w'] / 2 + b['w'] / 2)
            chk(gap >= 5.0, '#52 스킬 간격 %s~%s %.2fpx (<5)' % (fan_ids[i], fan_ids[j], gap))
    dod = it['tDodge']; aut = it['hv3AutoHunt']; sr = it['hv3SlotRow']
    chk(d['skills']['tDodge']['deg'] is None and d['skills']['tDodge']['placement'] == 'standalone-bottom', '#52 회피가 호 좌표에 남음: %s' % (d['skills']['tDodge'],))
    d_atk = math.hypot(dod['cx'] - atk['cx'], dod['cy'] - atk['cy']) - (atk['w'] / 2 + dod['w'] / 2)
    d_fan = min(math.hypot(dod['cx'] - it[f]['cx'], dod['cy'] - it[f]['cy']) - (dod['w'] / 2 + it[f]['w'] / 2) for f in fan_ids)
    chk(d_atk >= 40.0, '#52 회피↔공격 간격 %.1f (<40)' % d_atk)
    chk(d_fan >= 6.0, '#52 회피↔스킬 호 간격 %.1f (<6)' % d_fan)
    chk(abs(dod['b'] - sr['b']) <= 1.2, '#52 회피 하단 기준선 정렬 %.1f vs %.1f' % (dod['b'], sr['b']))
    chk(abs(aut['b'] - sr['b']) <= 1.2, '#52 AUTO 하단 기준선 정렬 %.1f vs %.1f' % (aut['b'], sr['b']))
    g_sa = aut['l'] - sr['r']; g_ad = dod['l'] - aut['r']
    chk(8.0 <= g_sa <= 20.0, '#52 슬롯줄↔AUTO 간격 %.1f (8~20)' % g_sa)
    chk(6.0 <= g_ad <= 18.0, '#52 AUTO↔회피 간격 %.1f (6~18)' % g_ad)
    out[tag + '_gaps'] = {'fanRadii': [round(x, 2) for x in radii], 'dodgeAtk': round(d_atk, 1), 'dodgeFan': round(d_fan, 1), 'slotAuto': round(g_sa, 1), 'autoDodge': round(g_ad, 1)}

    # ── #62 카메라 토글 — 우상단 아이콘 줄 [가방] 왼쪽 컴팩트 [📷 2/3] 알약
    bag = it['a1BagBtn']; ct = it['a1CamToggle']
    chk(cam is not None and cam['display'] != 'none', '#62 카메라 토글 미표시')
    chk(ct['r'] <= bag['l'] - 3, '#62 카메라 토글 우측 %.1f ≥ 가방 좌측 %.1f (가방 왼쪽에 있어야)' % (ct['r'], bag['l']))
    chk(abs(ct['cy'] - bag['cy']) <= 1.5, '#62 카메라 토글 세로 중심 %.1f vs 가방 %.1f (같은 줄)' % (ct['cy'], bag['cy']))
    chk(ct['t'] >= 0 and ct['w'] <= 96, '#62 컴팩트 알약 아님 w=%.1f' % ct['w'])
    chk(cam['idx'] == '2/3', '#62 표시 %r' % cam['idx'])
    chk(cam['labelDisplay'] == 'none', '#62 긴 라벨 텍스트가 남음 display=%s' % cam['labelDisplay'])
    chk(cam['aria'] and ('기본 쿼터뷰' in cam['aria']), '#62 aria-label 유지 %r' % cam['aria'])
    qb = it['a1QuestToggle']
    chk(not overlap(ct, qb), '#62 카메라 토글이 퀘스트 배너와 겹침 %s' % (overlap(ct, qb),))
    for mid in ('a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'):
        chk(not overlap(ct, it[mid]), '#62 카메라 토글이 %s 와 겹침' % mid)
    chk(ct['l'] >= mt['safe']['left'] - 0.5, '#62 카메라 토글이 좌측 안전영역 밖')

    # ── #63 메뉴 4개 메달리온
    for mm in d['menu']:
        chk('radial-gradient' in (mm['bgImg'] or ''), '#63 %s 메달리온 배경 없음' % mm['id'])
        chk(mm['bw'] == '1px' and mm['bcol'].startswith('rgba(222, 186, 116'), '#63 %s 골드 테 %s %s' % (mm['id'], mm['bw'], mm['bcol']))
        chk(mm['radius'] == '50%' and 'inset' in mm['shadow'], '#63 %s 원형/베벨 %s' % (mm['id'], mm['radius']))
        chk(mm['gold'], '#63 %s 글리프가 앤틱 골드 그라데이션 아님' % mm['id'])
        chk(mm['svgW'] is not None and 22 <= mm['svgW'] <= 30, '#63 %s 글리프 크기 %s' % (mm['id'], mm['svgW']))

    # ── 전체 겹침/화면이탈 0
    lay = d['layout']
    chk(len(lay.get('overlaps', [])) == 0, 'A1.checkLayout overlaps %s' % (lay.get('overlaps', [])[:6],))
    chk(len(lay.get('outOfViewport', [])) == 0, 'A1.checkLayout outOfViewport %s' % (lay.get('outOfViewport', []),))
    # 아이콘 PNG 모두 로드
    chk(all(v and v['ok'] for v in d['skills'].values()), '스킬 이미지 로드 실패 %s' % [k for k, v in d['skills'].items() if not (v and v['ok'])])


def make_icons_sheet():
    from PIL import Image, ImageDraw, ImageFont
    font_path = '/workspace/.fonts/NanumGothic-Bold.ttf'
    def F(sz):
        try: return ImageFont.truetype(font_path, sz)
        except Exception: return ImageFont.load_default()
    W = 8 * 96 + 40; H = 430
    im = Image.new('RGB', (W, H), (26, 22, 17))
    dr = ImageDraw.Draw(im)
    sk = os.path.join(MG, 'assets', 'skills'); glb = os.path.join(MG, 'assets', 'icons', 'glb')
    names_after = ['warrior_charge', 'warrior_slam', 'mage_slam', 'rogue_slam', 'rogue_shadow', 'ranger_slam', 'ranger_pierce', 'portal_return']
    labels = ['전사 돌진강타', '전사 강공격', '마법사 강공격', '도적 강공격', '도적 그림자연격', '궁수 강공격', '궁수 관통사격', '귀환 포탈']
    def disc(cx, cy, r, img, ring=(214, 178, 106)):
        dr.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(22, 18, 14), outline=ring, width=2)
        if img:
            t = img.resize((int(r * 2 - 4), int(r * 2 - 4)), Image.LANCZOS)
            im.paste(t, (int(cx - r + 2), int(cy - r + 2)), t)
    dr.text((20, 12), '교체 전 — 무기 아이템 PNG (칼 그림만 반복 / 임시 오브)', font=F(20), fill=(200, 188, 160))
    for i, n in enumerate(OLD_WEAPON):
        cx = 68 + i * 96
        p = os.path.join(glb, n + '.png')
        img = Image.open(p).convert('RGBA') if os.path.exists(p) else None
        disc(cx, 92, 42, img, ring=(120, 110, 96))
    dr.text((20, 150), '교체 후 — #61 신규 스킬 액션 아이콘 + #59 귀환 포탈 (256×256 원형)', font=F(20), fill=(246, 220, 160))
    for i, n in enumerate(names_after):
        cx = 68 + i * 96
        img = Image.open(os.path.join(sk, n + '.png')).convert('RGBA')
        disc(cx, 232, 42, img)
        _f = F(12); _tw = dr.textlength(labels[i], font=_f)
        dr.text((cx - _tw / 2, 282), labels[i], font=_f, fill=(236, 226, 204))
        _f2 = F(9); _tw2 = dr.textlength(n, font=_f2)
        dr.text((cx - _tw2 / 2, 300), n, font=_f2, fill=(160, 150, 130))
    # 실제 버튼 크기(42px) 축소 확인 줄
    dr.text((20, 326), '실제 모바일 스킬 버튼 크기 42px 미리보기', font=F(16), fill=(200, 188, 160))
    for i, n in enumerate(names_after):
        cx = 68 + i * 96
        disc(cx, 384, 21, Image.open(os.path.join(sk, n + '.png')).convert('RGBA'))
    outp = os.path.join(DOWNLOADS, 'act1-hud-polish-icons-sheet.png')
    im.save(outp)
    return outp


def run_side(pw, base, mobile, fails, out):
    tag = 'mobile' if mobile else 'desktop'
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=float(os.environ.get('HP_DPR', '1')), user_agent=ANDROID_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda mm: on_console(errs, mm))
    boot(pg, base, tag)
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
    # 배경 — 오두막 실내 기준(헤드리스 SwiftShader 에서 야외 마을 3D 는 부하가 커 크래시가 잦다) · HUD 레이아웃 재정렬
    pg.evaluate("() => { try { window.A1.forceZoneRender(); } catch (e) {} try { window.A1.layoutHud(); } catch (e) {} }")
    pg.wait_for_timeout(500)
    # ── 1) 미습득(잠금) 상태 — #53 조용한 빈 원 ──
    lock = pg.evaluate("""() => { const h = window.A1Hud; h.setSkillLocks({ attack: false, skill1: true, ult: true }); h.setUlt(0, 'locked'); return true; }""")
    pg.wait_for_timeout(250)
    dlock = pg.evaluate(MEASURE_JS)
    out[tag + '_locked'] = {'locks': dlock['locks'], 'cam': dlock['cam']}
    for k in ('skill1', 'ult'):
        L = dlock['locks'][k]
        if not L: fails.append('[%s] #53 %s 없음' % (tag, k)); continue
        if 'is-locked' not in L['cls']: fails.append('[%s] #53 %s 잠금 클래스 없음' % (tag, k))
        if L['imgOp'] != 0: fails.append('[%s] #53 %s 잠금 칸에 아이콘 남음 opacity %s' % (tag, k, L['imgOp']))
        if L['lockDisplay'] != 'none': fails.append('[%s] #53 %s 자물쇠 배지 남음 %s' % (tag, k, L['lockDisplay']))
        if 'rgba(176, 164, 138' not in (L['border'] or ''): fails.append('[%s] #53 %s 빈 원 테두리 %s' % (tag, k, L['border']))
        if L['ariaDisabled'] != 'true' or ('빈 자리' not in (L['aria'] or '') and '잠김' not in (L['aria'] or '')): fails.append('[%s] #53 %s aria %r' % (tag, k, L['aria']))
    if mobile:
        sh = os.path.join(DOWNLOADS, 'act1-hud-polish-mobile-locked.png')
        pg.screenshot(path=sh, timeout=60000)
        out[tag + '_locked']['shot'] = sh
    # ── 2) 해금 상태(기본 검수 화면) — 전 직업 스킬 아이콘·호 배치·토글·메뉴 확인 ──
    pg.evaluate("""() => { const A = window.A1; if (A.S && A.S.unlocked) { A.S.unlocked.attack = true; A.S.unlocked.skillBook = true; A.S.unlocked.ult = true; }
      window.A1Hud.setSkillLocks({ attack: false, skill1: false, ult: false }); if (window.A1.qaSetUltGauge) window.A1.qaSetUltGauge(62); A.updateHud(); try { A.layoutHud(); } catch (e) {} }""")
    pg.wait_for_timeout(500)
    d = pg.evaluate(MEASURE_JS)
    check_measure(tag, d, mobile, fails, out)
    shot = os.path.join(DOWNLOADS, 'act1-hud-polish-mobile.png' if mobile else 'act1-hud-polish-desktop.png')
    pg.screenshot(path=shot, timeout=60000)
    out[tag]['shot'] = shot
    # ── 3) 퀘스트 패널 펼침 — #62 충돌 0 ──
    qp = pg.evaluate("""() => { try { window.A1.toggleQuests(); } catch (e) { return { err: String(e) }; } return { open: !!window.A1.questOpen }; }""")
    pg.wait_for_timeout(350)
    d2 = pg.evaluate("""() => { const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l:+b.left.toFixed(1), t:+b.top.toFixed(1), r:+b.right.toFixed(1), b:+b.bottom.toFixed(1), hidden: el.classList.contains('a1-hidden') || getComputedStyle(el).display === 'none' }; };
      const cam = R(document.getElementById('a1CamToggle')); const qs = R(document.getElementById('a1Quests')); const lay = window.A1.checkLayout();
      return { cam, qs, overlaps: lay.overlaps, out: lay.outOfViewport }; }""")
    out[tag + '_questPanel'] = {'open': qp, 'rects': d2}
    if d2['qs'] and not d2['qs']['hidden']:
        ov = overlap(d2['cam'], d2['qs'])
        if ov: fails.append('[%s] #62 퀘스트 패널 펼침 시 카메라 토글 겹침 %s' % (tag, ov))
        if not mobile:
            pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-hud-polish-desktop-quest-open.png'), timeout=60000)
    if d2['overlaps']:
        fails.append('[%s] 퀘스트 패널 펼침 overlaps %s' % (tag, d2['overlaps'][:6]))
    pg.evaluate("() => { try { if (window.A1.questOpen) window.A1.toggleQuests(); } catch (e) {} }")
    pg.wait_for_timeout(200)
    # ── 4) 모바일 부채꼴 확대 크롭 ──
    if mobile:
        mt = d['metrics']
        x0 = max(0, int(mt['autoCx'] - mt['autoR'] - 18)); y0 = max(0, int(mt['atkCy'] - mt['orbitR'] - mt['skill'] / 2 - 40))
        clip = {'x': x0, 'y': y0, 'width': 844 - x0, 'height': 390 - y0}
        raw = os.path.join('/workspace/tmp', 'act1_hud_polish_fan_raw.png')
        pg.screenshot(path=raw, clip=clip, timeout=60000)
        from PIL import Image
        im = Image.open(raw)
        im = im.resize((int(im.width * 1.6), int(im.height * 1.6)), Image.LANCZOS)
        crop_path = os.path.join(DOWNLOADS, 'act1-hud-polish-fan-crop-live.png')
        im.save(crop_path)
        out[tag]['fanCrop'] = crop_path
    out[tag]['errors'] = errs[:8]
    if errs: fails.append('[%s] 콘솔/페이지 오류 %s' % (tag, errs[:4]))
    ctx.close(); br.close()


def main():
    static_scan()
    srv, port = start_server(REPO)
    base = 'http://127.0.0.1:%d' % port
    fails = []
    out = {}
    side = os.environ.get('HP_SIDE', '').strip()
    prev = {}
    if side and os.path.exists(PROBE_JSON):
        try: prev = json.load(open(PROBE_JSON, encoding='utf-8'))
        except Exception: prev = {}
    t0 = time.time()
    with sync_playwright() as pw:
        if side in ('', 'desktop'):
            run_side(pw, base, False, fails, out)
        if side in ('', 'mobile'):
            run_side(pw, base, True, fails, out)
    srv.shutdown()
    if side:
        # 한쪽만 돌릴 때는 이전 프로브와 병합(다른 쪽 결과·fails 보존)
        merged = dict(prev)
        merged.update(out)
        prev_fails = [f for f in prev.get('fails', []) if ('[%s]' % ('mobile' if side == 'desktop' else 'desktop')) in f]
        fails = prev_fails + fails
        out = merged
    try:
        out['iconsSheet'] = make_icons_sheet()
    except Exception as e:
        fails.append('icons sheet: %s' % e)
    out['fails'] = fails
    out['pass'] = (len(fails) == 0)
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('elapsed %.1fs' % (time.time() - t0))
    if fails:
        print('❌ HUD POLISH FAIL %d건' % len(fails))
        for x in fails: print('  -', x)
        raise SystemExit(1)
    print('✅ HUD POLISH PASS — #52·#53·#59·#61·#62·#63 (데스크톱 1440×900 · 모바일 844×390 노치 시뮬)')
    print('   probe:', PROBE_JSON)


if __name__ == '__main__':
    main()
