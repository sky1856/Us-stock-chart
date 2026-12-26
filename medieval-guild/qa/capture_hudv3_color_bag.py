#!/usr/bin/env python3
"""act1.html 본편 — HUD v3 컬러 스킬 아이콘 + 스킬/물약 분리 + 퀵슬롯 3그룹 + 가방 최신 A안 캡처·검증.

  python3 qa/capture_hudv3_color_bag.py     (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  hudv3-color-sep-desktop.png   act1.html 1440×900 — 컬러 스킬 PNG + 스킬 부채꼴(5) / 물약 독립 트랙(2) / 퀵슬롯 3그룹
  hudv3-color-sep-mobile.png    act1.html 844×390 + 노치(L/R 59 · B 21) — 같은 HUD
  bag-diablo-a-live.png         act1.html 가방 최신 A안 — #bagHero 3D 주인공 + 라벨 14/14 겹침 0
  /workspace/work/act1_hudv3_color_bag_probe.json  실측 프로브

검증:
  A) 컬러 스킬/물약 PNG(assets/skills/*.png) — 모든 클러스터 버튼 img 로드 · object-fit:cover · 구 라인 SVG 0
  B) 스킬 부채꼴 5개만(위·왼·오른쪽) — 서로 간격 10px+ · 공격과 8px+ / 물약 2개는 부채꼴 밖 퀵슬롯 줄 왼쪽 트랙
  C) 퀵슬롯 3그룹 × 2칸(요리 · 비약 · 탐험) + 숨김 2칸(DOM/ID 유지) + 그룹 사이 골드 헤어라인 2
  D) 자동 먹기 — 물약 기본 ON + 35% 임계 라벨 · ↓ 스와이프(요리 슬롯 / 물약 버튼) 토글 + 한글 토스트
  E) 겹침 0 · 안전영역 준수 · 중앙 개방 (A1.checkLayout)
  F) 가방 — 3D 주인공 ready · 라벨 14/14 겹침 0 · A안 앤틱 골드 프레임/탭 헤더/등급 테두리/황금 CTA 스타일 실측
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
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), cx: Math.round((r.left + r.right) / 2), cy: Math.round((r.top + r.bottom) / 2) }; };
  const ids = Array.from(document.querySelectorAll('[id]')).map(e => e.id);
  const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
  const shown = (id) => { const e = $(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none' && !e.classList.contains('is-hidden') && !e.classList.contains('a1-hidden'); };
  const cluster = ['tAtk', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tHeavy', 'tDodge', 'pBtnHp', 'pBtnMp', 'tAct'];
  const icons = cluster.map(id => { const e = $(id); const img = e ? e.querySelector('img.hv3-cbtn__img') : null; return { id, hasImg: !!img, src: img ? img.getAttribute('src') : null, ok: !!(img && img.complete && img.naturalWidth > 0), cover: img ? getComputedStyle(img).objectFit : null, svg: e ? e.querySelectorAll('svg').length : 0, text: e ? (function () { const c = e.cloneNode(true); c.querySelectorAll('.hv3-cbtn__cnt, .hv3-cbtn__cd, .hv3-cbtn__thr').forEach(n => n.remove()); return c.textContent.trim(); })() : null, aria: e ? e.getAttribute('aria-label') : null }; });
  const grpEls = Array.from(document.querySelectorAll('#hv3SlotRow .hv3-slotgrp'));
  const groups = grpEls.map(g => { const lab = g.querySelector('.hv3-slotgrp__label'); const au = g.querySelector('.hv3-slotgrp__auto'); return { key: g.getAttribute('data-group'), label: lab ? lab.textContent.trim() : '', auto: g.classList.contains('is-auto'), badgeOp: au ? +parseFloat(getComputedStyle(au).opacity).toFixed(2) : null, slots: g.querySelectorAll('.hv3-slot').length, rect: R(g) }; });
  const seps = Array.from(document.querySelectorAll('#hv3SlotRow .hv3-slotsep')).map(s => R(s));
  const slotEls = Array.from(document.querySelectorAll('#hv3SlotRow .hv3-slot'));
  const visSlots = slotEls.filter(s => !s.classList.contains('is-hidden') && s.getBoundingClientRect().width > 0).length;
  const potInfo = ['pBtnHp', 'pBtnMp'].map(id => { const e = $(id); const th = e ? e.querySelector('.hv3-cbtn__thr') : null; const cnt = e ? e.querySelector('.hv3-cbtn__cnt') : null; return { id, auto: !!(e && e.classList.contains('hv3-auto')), thr: th ? (th.getAttribute('data-val') || '') : null, thrOp: th ? +parseFloat(getComputedStyle(th).opacity).toFixed(2) : null, cnt: cnt ? cnt.textContent : null }; });
  const hud = window.A1Hud;
  return {
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    hudRoot: !!$('a1HudV3'), version: window.A1Hud && window.A1Hud.MODULE_VERSION,
    dupIds: dupIds, oldGone: !$('a1Stats') && !$('a1QuestBox') && !$('a1Touch') && !$('a1Keys') && !$('a1Fan') && !$('a1Tray'),
    rects: { atk: R($('tAtk')), tHeavy: R($('tHeavy')), s1: R($('hv3-tSkill1')), s2: R($('hv3-tSkill2')), s3: R($('hv3-tSkill3')), dodge: R($('tDodge')), hp: R($('pBtnHp')), mp: R($('pBtnMp')), slotRow: R($('hv3SlotRow')), exp: R($('a1ExpBar')), minimap: R($('a1Minimap')), gold: R(document.querySelector('#a1HudV3 [data-hv3id="gold"]')), quest: R($('a1QuestToggle')), ring: R($('hv3ClusterRing')) },
    icons: icons, groups: groups, seps: seps, visSlots: visSlots, totalSlots: slotEls.length, potInfo: potInfo,
    metrics: (() => { const m = hud.getMetrics(); return { desk: m.desk, u: +m.u.toFixed(3), atk: m.atk, skill: m.skill, orbitR: m.orbitR, clusterInset: m.clusterInset, atkCx: Math.round(m.atkCx), atkCy: Math.round(m.atkCy), pot: m.pot, potGap: m.potGap, slotSize: m.slotSize, slotsBottom: m.slotsBottom, slotRowW: m.slotRowW, slotRowLeft: m.slotRowLeft, safe: m.safe }; })(),
    auto: { state: hud.autoUseState(), thrHp: hud.getAutoThreshold('hp'), thrMp: hud.getAutoThreshold('mp') },
    layout: window.A1.checkLayout(), meta: window.A1.hudMeta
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


def circle_gap(a, b):
    d = math.hypot(a['cx'] - b['cx'], a['cy'] - b['cy'])
    return round(d - (a['w'] / 2 + b['w'] / 2), 1)


def check_hud(out, tag, hc, fails, w, h, safe=None):
    sL, sR, sB = (safe['l'], safe['r'], safe['b']) if safe else (0, 0, 0)
    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (tag, msg))
    chk(hc['hudRoot'] and hc['version'] == '1.1.0', 'HUD v3 루트/버전 %s' % hc['version'])
    chk(hc['dupIds'] == [], 'id 중복 %s' % hc['dupIds'][:6])
    chk(hc['oldGone'], '구 HUD 마크업 잔존')
    icons = {i['id']: i for i in hc['icons']}
    for cid in ('tAtk', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge', 'pBtnHp', 'pBtnMp'):
        ic = icons[cid]
        chk(ic['hasImg'] and ic['ok'], '%s 컬러 PNG 아이콘 없음/깨짐 %s' % (cid, ic['src']))
        chk('/assets/skills/' in (ic['src'] or '') and str(ic['src']).endswith('.png'), '%s 아이콘 경로가 assets/skills PNG 아님 %s' % (cid, ic['src']))
        chk(ic['cover'] == 'cover', '%s object-fit %s' % (cid, ic['cover']))
        chk(ic['svg'] == 0, '%s 구형 라인 SVG 잔존' % cid)
        chk(ic['text'] == '' and ic['aria'], '%s 글자 0/aria %s %s' % (cid, ic['text'], ic['aria']))
    chk('/basic_attack.png' in icons['tAtk']['src'], '기본 공격 아이콘 %s' % icons['tAtk']['src'])
    chk('/hp_potion.png' in icons['pBtnHp']['src'] and '/mp_potion.png' in icons['pBtnMp']['src'], '물약 아이콘 %s %s' % (icons['pBtnHp']['src'], icons['pBtnMp']['src']))
    r = hc['rects']
    rc = {k: r[k] for k in ('atk', 'tHeavy', 'dodge', 'hp', 'mp', 'slotRow', 'exp', 'minimap', 'gold', 'quest')}
    rc.update({'hv3-tSkill1': r['s1'], 'hv3-tSkill2': r['s2'], 'hv3-tSkill3': r['s3'], 'tDodge': r['dodge']})
    r = rc
    fan_ids = ['tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge']
    fgaps = []
    for i in range(len(fan_ids)):
        for j in range(i + 1, len(fan_ids)):
            g = circle_gap(r[fan_ids[i]], r[fan_ids[j]])
            fgaps.append({'a': fan_ids[i], 'b': fan_ids[j], 'gap': g})
            chk(g >= 10.0, '스킬 부채꼴 간격 %s~%s %.1f (<10)' % (fan_ids[i], fan_ids[j], g))
    atk_gaps = {oid: circle_gap(r[oid], r['atk']) for oid in fan_ids}
    for oid, g in atk_gaps.items():
        chk(g >= 8.0, '%s ↔ 공격 간격 %.1f (<8)' % (oid, g))
    out[tag]['fanGaps'] = fgaps
    out[tag]['atkGaps'] = atk_gaps
    # 물약 2개 — 부채꼴 밖 독립 트랙 (퀵슬롯 줄 왼쪽 · 하단 정렬)
    for pid in ('hp', 'mp'):
        o = r[pid]
        d = math.hypot(o['cx'] - r['atk']['cx'], o['cy'] - r['atk']['cy'])
        chk(d > hc['metrics']['orbitR'] + 60, '%s 물약이 아직 스킬 부채꼴 근처(%0.1fpx)' % (pid, d))
        chk(abs(o['b'] - r['slotRow']['b']) <= 1.5, '%s 물약 하단 정렬 아님 (%s vs %s)' % (pid, o['b'], r['slotRow']['b']))
    chk(8.0 <= r['slotRow']['l'] - r['hp']['r'] <= 24.0, 'HP 물약 ↔ 퀵슬롯 줄 간격 %.1f (8~24)' % (r['slotRow']['l'] - r['hp']['r']))
    chk(r['hp']['l'] - r['mp']['r'] >= 6, 'HP↔MP 물약 간격 %.1f' % (r['hp']['l'] - r['mp']['r']))
    # 자동 먹기 기본값
    chk(hc['auto']['state']['hp'] and hc['auto']['state']['mp'], '물약 자동 기본 ON 아님 %s' % (hc['auto']['state'],))
    chk(not hc['auto']['state']['cook'] and not hc['auto']['state']['elixir'] and not hc['auto']['state']['explore'], '슬롯 그룹 자동 기본 OFF 아님 %s' % (hc['auto']['state'],))
    chk(abs(hc['auto']['thrHp'] - 0.35) < 1e-6 and abs(hc['auto']['thrMp'] - 0.35) < 1e-6, '물약 자동 임계 %s/%s' % (hc['auto']['thrHp'], hc['auto']['thrMp']))
    for pi in hc['potInfo']:
        chk(pi['auto'] and pi['thr'] == '35%' and pi['thrOp'] >= 0.9, '%s 자동 표시/35%% 라벨 %s' % (pi['id'], pi))
        chk(pi['cnt'] not in (None, ''), '%s 수량 배지 없음' % pi['id'])
    # 퀵슬롯 3그룹 × 2칸 + 숨김 2칸 + 헤어라인 2
    chk(hc['totalSlots'] == 8 and hc['visSlots'] == 6, '퀵슬롯 표시 %s / 전체 %s' % (hc['visSlots'], hc['totalSlots']))
    chk([g['key'] for g in hc['groups']] == ['cook', 'elixir', 'explore'], '그룹 순서 %s' % [g['key'] for g in hc['groups']])
    for g, want in zip(hc['groups'], ('요리', '비약', '탐험')):
        chk(want in g['label'] and '↓' in g['label'], '그룹 라벨 %s (기대 ↓%s)' % (g['label'], want))
        chk(g['slots'] == 2, '%s 그룹 칸 %d' % (g['key'], g['slots']))
        chk(not g['auto'], '%s 자동 기본 OFF 아님' % g['key'])
    chk(len(hc['seps']) == 2 and all(0.5 <= s['w'] <= 2.5 and s['h'] >= 20 for s in hc['seps']), '그룹 헤어라인 %s' % (hc['seps'],))
    chk(hc['groups'][0]['rect']['r'] < hc['seps'][0]['l'] and hc['seps'][0]['r'] < hc['groups'][1]['rect']['l'] and hc['groups'][1]['rect']['r'] < hc['seps'][1]['l'] and hc['seps'][1]['r'] < hc['groups'][2]['rect']['l'], '그룹↔구분선 겹침')
    # 겹침 0 · 화면 이탈 0 · 중앙 개방
    lay = hc['layout']
    chk(lay['overlaps'] == [], '겹침 %s' % lay['overlaps'][:6])
    chk(lay['outOfViewport'] == [], '화면 이탈 %s' % lay['outOfViewport'][:6])
    chk(lay['centerClear'], '중앙 개방 위반 %s' % lay.get('centerHits'))
    oov = []
    for k in ('atk', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'tDodge', 'hp', 'mp', 'slotRow', 'minimap', 'gold', 'quest'):
        rr = r[k]
        if rr['l'] < sL - 1 or rr['r'] > w - sR + 1 or rr['t'] < -1 or rr['b'] > h - sB + 1:
            oov.append('%s%s' % (k, rr))
    chk(oov == [], '안전영역 이탈 %s' % oov)
    chk(abs(r['exp']['l']) <= 1 and abs(r['exp']['r'] - w) <= 1 and abs(r['exp']['b'] - (h - sB)) <= 1 and 2 <= r['exp']['h'] <= 5, 'EXP 바 %s' % (r['exp'],))
    chk(r['slotRow']['t'] > h * 0.8, '퀵슬롯 줄이 중앙 개방 영역 침범 top=%s (cc.b=%s)' % (r['slotRow']['t'], h * 0.8))
    out[tag]['hud'] = hc


def swipe_js(sel):
    return ("""() => {
      const el = document.querySelector(""" + json.dumps(sel) + """);
      const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const mk = (t, cx, cy) => new PointerEvent(t, { pointerType: 'touch', pointerId: 41, clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: true });
      el.dispatchEvent(mk('pointerdown', x, y));
      window.dispatchEvent(mk('pointermove', x, y + 14));
      window.dispatchEvent(mk('pointermove', x, y + 32));
      window.dispatchEvent(mk('pointerup', x, y + 32));
      const toast = document.getElementById('hv3Toast');
      const g = el.closest('.hv3-slotgrp');
      return { grpAuto: g ? g.classList.contains('is-auto') : null, toast: toast ? toast.textContent : '', toastOn: toast ? toast.classList.contains('is-on') : null,
               state: window.A1Hud.autoUseState(), hpClass: document.getElementById('pBtnHp').className };
    }""")


def run_auto_live(pg, tag, out, fails):
    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (tag, msg))
    sw1 = pg.evaluate(swipe_js('#hv3-q0'))
    out[tag]['autoSwipeCookOn'] = sw1
    chk(sw1['grpAuto'] is True and sw1['state']['cook'] is True, '요리 슬롯 ↓ 스와이프 → AUTO ON 실패 %s' % (sw1,))
    chk(sw1['toast'] == '자동 먹기 켜짐' and sw1['toastOn'], '토스트 %r' % (sw1['toast'],))
    pg.wait_for_timeout(150)
    sw2 = pg.evaluate(swipe_js('#hv3-q0'))
    chk(sw2['grpAuto'] is False and sw2['state']['cook'] is False and sw2['toast'] == '자동 먹기 꺼짐', '요리 슬롯 ↓ 스와이프 → AUTO OFF 실패 %s' % (sw2,))
    pg.wait_for_timeout(500)
    swp = pg.evaluate(swipe_js('#pBtnHp'))
    out[tag]['autoSwipePotOff'] = swp
    chk(swp['state']['hp'] is False and 'hv3-auto' not in swp['hpClass'] and swp['toast'] == '자동 먹기 꺼짐', 'HP 물약 ↓ 스와이프 → OFF 실패 %s' % (swp,))
    pg.wait_for_timeout(500)
    swp2 = pg.evaluate(swipe_js('#pBtnHp'))
    chk(swp2['state']['hp'] is True and 'hv3-auto' in swp2['hpClass'] and swp2['toast'] == '자동 먹기 켜짐', 'HP 물약 ↓ 스와이프 → ON 복귀 실패 %s' % (swp2,))
    pg.wait_for_timeout(1400)


BAG_DESIGN_JS = r"""() => {
  const cs = (el, pseudo) => el ? getComputedStyle(el, pseudo || null) : null;
  const card = document.querySelector('#a1Bag .a1-bag-card');
  const head = document.querySelector('#a1Bag .a1-bag-head');
  const headB = document.querySelector('#a1Bag .a1-bag-head b');
  const left = document.querySelector('#a1Bag .a1-bag-left');
  const mid = document.querySelector('#a1Bag .a1-bag-mid');
  const right = document.querySelector('#a1Bag .a1-bag-right');
  const hero = document.getElementById('bagHero');
  const grid = document.getElementById('bagGrid');
  const cells = Array.from(grid.querySelectorAll('.a1-cell'));
  const gold = cells.find(c => c.classList.contains('r-gold'));
  const blue = cells.find(c => c.classList.contains('r-blue'));
  const common = cells.find(c => c.classList.contains('r-common'));
  const btnP = document.querySelector('#bagDetail .a1-btn.primary');
  const bg = (el) => el ? cs(el).backgroundImage.slice(0, 120) : null;
  const R = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const txt = document.getElementById('a1Bag').innerText || '';
  return {
    card: card ? { rect: R(card), bg: bg(card), border: cs(card).borderTopColor, radius: cs(card).borderTopLeftRadius, before: bg(card, '::before'), after: bg(card, '::after'), afterContent: cs(card, '::after').content } : null,
    head: head ? { rect: R(head), bg: bg(head), h: Math.round(head.getBoundingClientRect().height) } : null,
    headB: headB ? { text: headB.textContent.trim(), after: bg(headB, '::after'), color: cs(headB).color } : null,
    panels: { left: left ? { corner: bg(left, '::before'), pad: cs(left).padding } : null, mid: mid ? { corner: bg(mid, '::before') } : null, right: right ? { corner: bg(right, '::before'), display: cs(right).display, cols: cs(right).gridTemplateColumns } : null },
    hero: hero ? { rect: R(hero), bg: bg(hero), canvas: hero.querySelectorAll('canvas').length, radius: cs(hero).borderTopLeftRadius } : null,
    cells: { n: cells.length, gold: gold ? { border: cs(gold).borderTopColor, shadow: cs(gold).boxShadow.slice(0, 80) } : null, blue: blue ? { border: cs(blue).borderTopColor } : null, common: common ? { border: cs(common).borderTopColor } : null },
    cta: btnP ? { text: btnP.textContent.trim(), bg: bg(btnP), color: cs(btnP).color } : null,
    korean: { bagTitle: (headB ? headB.textContent : ''), cta: btnP ? btnP.textContent.trim() : '', hasHangul: /[가-힣]/.test(txt) },
    detailText: (document.getElementById('bagDetail').innerText || '').slice(0, 200)
  };
}"""


def run_bag(pg, tag, out, fails, shot, safe=None, w=None, h=None):
    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (tag, msg))
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_function("() => window.Act1BagHeroPreview && window.Act1BagHeroPreview.info().state === 'ready' && window.Act1BagHeroPreview.info().frames > 2", timeout=90000, polling=300)
    pg.evaluate("() => { const P = window.Act1BagHeroPreview; P.setAutoRotate(false); P.setYaw(0.34); }")
    pg.wait_for_timeout(900)
    if shot:
        pg.screenshot(path=shot, timeout=120000)
    bag_measure = pg.evaluate(MEASURE_BAG_JS)
    bag_info = pg.evaluate("() => window.Act1BagHeroPreview.info()")
    design = pg.evaluate(BAG_DESIGN_JS)
    out[tag]['bag'] = {'measure': bag_measure, 'state': bag_info.get('state'), 'rigReady': (bag_info.get('rig') or {}).get('ready'), 'swordVisible': (bag_info.get('rig') or {}).get('swordVisible'), 'cloth': (bag_info.get('rig') or {}).get('cloth', {}).get('clothPartVisible'), 'canvasInBag': bag_info.get('canvasInBag'), 'design': design}
    chk(bag_measure['bad'] == 0 and bag_measure['total'] == 14, '가방 라벨 14/14 겹침 0 실패 %s' % (bag_measure,))
    chk(bag_info.get('state') == 'ready' and (bag_info.get('rig') or {}).get('ready') and bag_info.get('canvasInBag'), '가방 3D 주인공 %s' % bag_info.get('state'))
    d = design
    chk(d['card'] is not None and d['card']['after'] and 'linear-gradient' in (d['card']['after'] or ''), '카드 모서리 프레임 없음')
    chk(d['card']['before'] and 'linear-gradient' in d['card']['before'], '상단 골드 하이라이트 바 없음')
    chk(d['head'] and d['head']['h'] >= 30 and 'linear-gradient' in (d['head']['bg'] or ''), '탭 스타일 헤더 %s' % (d['head'],))
    chk(d['headB'] and d['headB']['after'] and 'gradient' in (d['headB']['after'] or ''), '탭 골드 언더라인 없음')
    chk(d['panels']['left']['corner'] and 'linear-gradient' in d['panels']['left']['corner'] and 'linear-gradient' in (d['panels']['mid']['corner'] or '') and 'linear-gradient' in (d['panels']['right']['corner'] or ''), '3패널 골드 코너 브래킷 없음')
    chk(d['panels']['right']['display'] == 'grid', '상세 패널 그리드 아님 %s' % d['panels']['right']['display'])
    chk(d['hero']['canvas'] >= 1 and 'radial-gradient' in (d['hero']['bg'] or ''), '가방 3D 히어로 배경/캔버스')
    chk(d['cells']['n'] == 16 and d['cells']['gold'] and 'rgb(240, 196, 101)' in d['cells']['gold']['border'], '유품 황금 테두리 %s' % (d['cells']['gold'],))
    chk(d['cells']['blue'] and 'rgb(79, 138, 223)' in d['cells']['blue']['border'], '희귀 파랑 테두리 %s' % (d['cells']['blue'],))
    chk(d['cta'] and 'linear-gradient' in (d['cta']['bg'] or ''), '황금 CTA %s' % (d['cta'],))
    chk(d['korean']['hasHangul'] and '가방' in d['korean']['bagTitle'], '한글 헤더 %s' % (d['korean'],))
    if safe is not None:
        cr = d['card']['rect']
        chk(cr['l'] >= safe['l'] - 1 and cr['r'] <= w - safe['r'] + 1 and cr['t'] >= -1 and cr['b'] <= h - safe['b'] + 1, '모바일 가방 카드 안전영역 이탈 %s' % (cr,))
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(250)


def run_desktop(pw, base):
    out = {'desktop': {}}; fails = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-80:]))
    boot_to_village(pg, base, '?class=warrior&a1time=day', 1440, 900)
    pg.evaluate("() => { const p = window.A1.player; p.x = 1.4; p.z = 3.2; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); window.A1.trackQuest('m1'); }")
    pg.wait_for_timeout(900)
    skip_goddess_if_any(pg)
    pg.evaluate("() => { window.A1.S.hp = window.A1.S.maxHp; window.A1.S.mp = window.A1.S.maxMp; window.A1.setCamYaw(0.62); window.A1.setCamDist(11.5); }")
    pg.wait_for_timeout(400)
    set_cam_yaw(pg, 0.62)
    pg.wait_for_timeout(600)
    pg.evaluate("() => window.A1.forceVillageRender()")
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => Array.from(document.querySelectorAll('img.hv3-cbtn__img')).every(i => i.complete && i.naturalWidth > 0)", timeout=10000)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'hudv3-color-sep-desktop.png'), timeout=120000)
    hc = pg.evaluate(HUD_JS); check_hud(out, 'desktop', hc, fails, 1440, 900)
    run_auto_live(pg, 'desktop', out, fails)
    # 가방 최신 A안 + 3D 주인공 + 라벨 14/14
    run_bag(pg, 'desktop', out, fails, os.path.join(DOWNLOADS, 'bag-diablo-a-live.png'))
    if errs:
        fails.append('[desktop] 오류 %s' % errs[:4])
    ctx.close(); br.close()
    return out, fails


def run_mobile(pw, base):
    out = {'mobile': {}}; fails = []
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
    pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-80:]))
    boot_to_village(pg, base, '?class=warrior&a1time=day', 844, 390)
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
    pg.wait_for_timeout(350)
    pg.wait_for_function("() => Array.from(document.querySelectorAll('img.hv3-cbtn__img')).every(i => i.complete && i.naturalWidth > 0)", timeout=10000)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'hudv3-color-sep-mobile.png'), timeout=120000)
    hc = pg.evaluate(HUD_JS); check_hud(out, 'mobile', hc, fails, 844, 390, {'l': NOTCH_L, 'r': NOTCH_R, 'b': NOTCH_B})
    run_auto_live(pg, 'mobile', out, fails)
    run_bag(pg, 'mobile', out, fails, os.path.join(WORK, 'hudv3-color-bag-mobile-check.png'), {'l': NOTCH_L, 'r': NOTCH_R, 'b': NOTCH_B}, 844, 390)
    if errs:
        fails.append('[mobile] 오류 %s' % errs[:4])
    ctx.close(); br.close()
    return out, fails


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--part', default='all', choices=['all', 'desktop', 'mobile'], help='한 화면만 캡처(리소스 한계로 나눠 돌릴 때)')
    args = ap.parse_args()
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    probe_path = os.path.join(WORK, 'act1_hudv3_color_bag_probe.json')
    probe = {'fails': []}
    if args.part != 'all' and os.path.exists(probe_path):
        try:
            probe = json.load(open(probe_path, encoding='utf-8'))
        except Exception:
            probe = {'fails': []}
        probe.pop(args.part, None)
        probe['fails'] = [f for f in probe.get('fails', []) if not f.startswith('[%s]' % args.part)]
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as pw:
        if args.part in ('all', 'desktop'):
            d, f1 = run_desktop(pw, base); probe.update(d); probe['fails'] += f1
        if args.part in ('all', 'mobile'):
            m, f2 = run_mobile(pw, base); probe.update(m); probe['fails'] += f2
    srv.shutdown()
    with open(probe_path, 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    print('shots:', os.path.join(DOWNLOADS, 'hudv3-color-sep-desktop.png'), '|', os.path.join(DOWNLOADS, 'hudv3-color-sep-mobile.png'), '|', os.path.join(DOWNLOADS, 'bag-diablo-a-live.png'))
    for tag in ('desktop', 'mobile'):
        if tag not in probe or 'bag' not in probe[tag]:
            continue
        b = probe[tag]['bag']
        print('[%s] bag labels=%s bad=%s state=%s rig=%s canvas=%s auto=%s visSlots=%s groups=%s' % (
            tag, b['measure']['total'], b['measure']['bad'], b['state'], b['rigReady'], b['canvasInBag'],
            probe[tag]['hud']['auto']['state'], probe[tag]['hud']['visSlots'], [g['label'] for g in probe[tag]['hud']['groups']]))
    if probe['fails']:
        print('❌ HUD v3 COLOR/BAG QA FAIL %d건' % len(probe['fails']))
        for x in probe['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ HUD v3 COLOR/BAG QA PASS — 컬러 스킬 PNG · 스킬/물약 분리 · 퀵슬롯 3그룹 · 자동 먹기 · 가방 A안 · 3D/라벨 14/14')


if __name__ == '__main__':
    main()
