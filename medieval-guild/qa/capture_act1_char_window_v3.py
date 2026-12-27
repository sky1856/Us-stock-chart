#!/usr/bin/env python3
"""1막 #74 캐릭터 창 v3 · 3D 360° 회전 · 단일 전투 공식 검수 캡처 — 2026-12-28.

  python3 qa/capture_act1_char_window_v3.py                 (medieval-guild 폴더에서 — 데스크톱 + 모바일)
  CW_SIDE=desktop python3 qa/capture_act1_char_window_v3.py  (한쪽만 — 프로브 병합)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · 열기 버튼: 우상단 2번째 투구 메달리온(hud-helm.png) 실제 클릭 → 캐릭터 창 v3 오픈 · 다시 Esc 닫기 · 가방 통합
  · 구조: 상단 이름·직업·레벨 · 직위 · 칭호 [없음 ▾] · 좌 5칸(투구·갑옷·장갑·허리띠·장화) + 우 5칸(무기·보조/방패·목걸이·반지1·반지2) + 발밑 등불 = 11칸
          · 중앙 실제 게임 3D 캐릭터 360° 드래그 회전 + 자동 회전 · 장착 장비·무기 실시간 반영 · 실사 아이콘 PNG
          · 추천 (직업별) 배지 · 4대 기본 스탯 [-]/[+] → 하단 7대 전투 능력치 2열 초록색 실시간 미리보기 → [확정]/[취소]
  · 단일 전투 공식(act1_combat_formula.js): 방어력 경감 상한 75% · 기본 치명타 8% / 150% (1:2) · 스탯 매핑 · 최종 피해 · 캐릭터 시트
  · 데스크톱 1440×900 · 모바일 844×390(노치 safe-area 59/59/21) 오버플로 0 · 콘솔 에러 0

산출(→ /workspace/downloads):
  act1-char-window-v3-desktop.png  · act1-char-window-v3-mobile.png
  act1-char-window-v3-desktop-preview.png · act1-char-window-v3-mobile-preview.png
  act1-char-window-v3-title-pop.png · act1-char-window-v3-title-pop-mobile.png
  /workspace/work/act1_char_window_v3_probe.json
"""
import argparse, functools, http.server, json, os, socketserver, threading, time
from urllib.parse import quote

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=768']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
DOWNLOADS = os.environ.get('CW_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('CW_PROBE', '/workspace/work/act1_char_window_v3_probe.json')
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
REPO = os.path.dirname(MG)
URL_PATH = '/medieval-guild/act1.html'
GREEN = 'rgb(125, 255, 160)'

RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:380], flush=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.0'   # keep-alive 미사용 — 유휴 연결 종료로 인한 ERR_SOCKET_NOT_CONNECTED 콘솔 오류 방지
    timeout = 30.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def static_scan():
    mg = MG
    ok_files = all(os.path.exists(os.path.join(mg, p)) for p in (
        'src/act1/act1_combat_formula.js', 'src/act1/act1_char_window.js', 'src/act1/act1_char_window.css'))
    add('static-files-exist', ok_files, 'formula · char_window.js · char_window.css')
    html = open(os.path.join(mg, 'act1.html'), encoding='utf-8').read()
    add('static-act1-includes', all(s in html for s in (
        'act1_char_window.css?v=4', 'act1_char_window.js?v=4', 'act1_combat.js?v=22', 'act1_wired_bridge.js?v=4', 'act1_hero_mixamo.js?v=7',
        'window.Act1CharWindow.toggle()', 'src/act1/act1_char_window.js')), 'css/js/cache-buster/onRank hook')
    js = open(os.path.join(mg, 'src/act1/act1_char_window.js'), encoding='utf-8').read()
    add('static-11-slot-labels', all(s in js for s in ('투구', '갑옷', '장갑', '허리띠', '장화', '무기', '보조/방패', '목걸이', '반지 1', '반지 2', '등불')) and 'cwSlotRelic' in js,
        '좌 5 + 우 5 + 발밑 등불 라벨')
    add('static-no-os-emoji-glyph-code', not any(ch in js for ch in ('🐺', '🏮', '🍺', '🛡', '🌅', '🐕', '✨')), '아이콘은 인라인 SVG(currentColor)')
    css = open(os.path.join(mg, 'src/act1/act1_char_window.css'), encoding='utf-8').read()
    add('static-target-text-green', '#7dffa0' in css and '.cw-dnew' in css and '.cw-preview' not in css, '초록색 미리보기 규격')
    combat = open(os.path.join(mg, 'src/act1/act1_combat.js'), encoding='utf-8').read()
    add('static-combat-single-formula', all(s in combat for s in ('computeCharacterSheet', 'computeFinalDamage', 'applyDefense', 'A1.charWindowApply', 'A1.charWindowPreview', 'A1.charWindowData')), '전투 피해·스탯 표시 = 단일 전투 공식')
    bridge = open(os.path.join(mg, 'src/act1/act1_wired_bridge.js'), encoding='utf-8').read()
    add('static-wired-combatFormula', 'combatFormula' in bridge and "from './act1_combat_formula.js?v=1'" in bridge, 'Act1Wired.combatFormula')


def on_console(errs, m):
    if m.type != 'error': return
    if "GLTFLoader: Couldn't load texture blob" in m.text: return
    try: loc = (m.location or {}).get('url', '')
    except Exception: loc = ''
    errs.append('console:' + m.text[:200] + (' @ ' + loc[:160] if loc else ''))


def boot(pg, base, tag=''):
    t0 = time.time()
    def mark(s): print('[%s +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    pg.goto(base + URL_PATH + '?class=warrior&gender=m&name=%s&a1time=day&v3dscale=0.25&a1preload=0&act1qa=1' % quote('아셀'), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=300)
    mark('booted')
    try: pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} }")
    except Exception: pass
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=150000, polling=300)
    mark('hero ready')
    t_w = time.time()
    while time.time() - t_w < 60:
        try:
            stw = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake || {}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch (e) {} } return { active: !!w.active, done: !!w.done, phase: o.phase }; } catch (e) { return { err: String(e && e.message || e) }; } }")
        except Exception as e:
            print('[%s] wake poll err: %s' % (tag, str(e)[:80]), flush=True); break
        if stw.get('err') or stw.get('done') or stw.get('phase') == 'free':
            break
        pg.wait_for_timeout(350)
    mark('wake done')
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => !!window.A1Hud && window.A1Hud.getMetrics && !!window.A1Hud.getMetrics()", timeout=30000, polling=200)
    mark('hud ready')
    # PR #897 — 부팅 직후 동행 강아지 「모닥불 곁의 강아지」 모달(#dkMeet)이 뜨면 [나중에] 로 닫고 HUD 조작을 이어 간다
    try:
        dis = pg.evaluate("() => { const m = document.getElementById('dkMeet'); if (m && !m.classList.contains('dk-hidden')) { const b = document.getElementById('dkMeetLater'); if (b) { b.click(); return 'dkMeetLater'; } } return null; }")
        if dis:
            print('[%s] dismissed modal: %s' % (tag, dis), flush=True); pg.wait_for_timeout(450)
    except Exception as e:
        print('[%s] modal dismiss skip: %s' % (tag, str(e)[:80]), flush=True)


STRUCT_JS = r"""() => {
  const R = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { l:+b.left.toFixed(1), t:+b.top.toFixed(1), r:+b.right.toFixed(1), b:+b.bottom.toFixed(1), w:+b.width.toFixed(1), h:+b.height.toFixed(1), cx:+((b.left+b.right)/2).toFixed(1), cy:+((b.top+b.bottom)/2).toFixed(1) }; };
  const q = s => document.querySelector(s), qa = s => Array.from(document.querySelectorAll(s));
  const ov = q('#a1CharWin'); if (!ov) return { missing: true };
  const frame = q('#a1CharWin .cw-frame'), sheet = q('#a1CharWin .cw-sheet'), body = q('#a1CharWin .cw-body');
  const colL = q('#cwColL'), colR = q('#cwColR'), hero = q('#cwHero'), relic = q('#cwSlotRelic');
  const right = q('#a1CharWin .cw-right'), left = q('#a1CharWin .cw-left');
  const reach = (sel) => { const e = q(sel); if (!e) return false; const b = e.getBoundingClientRect(); const p = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(p && (p === e || p.closest(sel) === e)); };
  const slots = qa('#a1CharWin .cw-slot').map(e => { const img = e.querySelector('img.gico'); const r = R(e); return { id: e.getAttribute('data-slot'), label: (e.querySelector('.cw-lbl') || {}).textContent, filled: e.classList.contains('filled'), cls: e.className, aria: e.getAttribute('aria-label'), rect: r, img: img ? { src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0, nw: img.naturalWidth } : null, svg: !!e.querySelector('.gico-svg svg') }; });
  const statRows = qa('#a1CharWin .cw-statrow').map(e => ({ k: e.getAttribute('data-stat'), name: (e.querySelector('.cw-sname') || {}).textContent, val: (e.querySelector('.cw-sval') || {}).textContent, next: (e.querySelector('.cw-snext') || {}).textContent || null,
    plus: (() => { const b = e.querySelector('.cw-pm--plus'); const p = document.elementFromPoint(b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2, b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2); return { disabled: b.disabled, rect: R(b), reach: !!(p && p.closest('.cw-pm--plus') === b) }; })(),
    minus: (() => { const b = e.querySelector('.cw-pm--minus'); return { disabled: b.disabled, rect: R(b) }; })() }));
  const derived = qa('#a1CharWin .cw-drow').map(e => ({ k: e.getAttribute('data-derived'), label: (e.querySelector('.cw-dl') || {}).textContent, text: (e.querySelector('.cw-dvwrap') || {}).textContent, rect: R(e),
    dv: e.querySelector('.cw-dv') ? e.querySelector('.cw-dv').textContent : null, dnew: e.querySelector('.cw-dnew') ? e.querySelector('.cw-dnew').textContent : null, dold: e.querySelector('.cw-dold') ? e.querySelector('.cw-dold').textContent : null, ddelta: e.querySelector('.cw-ddelta') ? e.querySelector('.cw-ddelta').textContent : null,
    newColor: e.querySelector('.cw-dnew') ? getComputedStyle(e.querySelector('.cw-dnew')).color : null, deltaColor: e.querySelector('.cw-ddelta') ? getComputedStyle(e.querySelector('.cw-ddelta')).color : null,
    wrapClip: (() => { const w = e.querySelector('.cw-dvwrap'); return w ? { sw: w.scrollWidth, cw: w.clientWidth } : null; })() }));
  const btnOk = q('#cwConfirm'), btnNo = q('#cwCancel');
  const csOv = getComputedStyle(ov);
  const rootCs = getComputedStyle(document.documentElement);
  const titlePop = q('#cwTitlePop');
  return {
    missing: false, open: !ov.classList.contains('a1-hidden'), display: csOv.display, ariaLabel: ov.getAttribute('aria-label'),
    frame: R(frame), sheet: R(sheet), body: R(body), left: R(left), right: R(right), colL: R(colL), colR: R(colR), hero: R(hero), heroCanvas: R(q('#cwHero canvas')), relic: R(relic),
    vw: innerWidth, vh: innerHeight,
    safe: { l: parseFloat(rootCs.getPropertyValue('--safe-left')) || 0, r: parseFloat(rootCs.getPropertyValue('--safe-right')) || 0, b: parseFloat(rootCs.getPropertyValue('--safe-bottom')) || 0, t: parseFloat(rootCs.getPropertyValue('--safe-top')) || 0 },
    overflow: { sheet: [sheet.scrollWidth, sheet.clientWidth, sheet.scrollHeight, sheet.clientHeight], right: [right.scrollWidth, right.clientWidth, right.scrollHeight, right.clientHeight], left: [left.scrollWidth, left.clientWidth, left.scrollHeight, left.clientHeight] },
    titleBtn: { text: q('#cwTitleBtn').textContent, expanded: q('#cwTitleBtn').getAttribute('aria-expanded'), rect: R(q('#cwTitleBtn')), reach: reach('#cwTitleBtn') },
    titleName: q('#cwTitleName').textContent, rank: q('#cwRank').textContent, rankPrev: q('#cwRank').previousElementSibling.textContent,
    identity: { name: q('#cwName').textContent, cls: q('#cwClass').textContent, lv: q('#cwLevel').textContent, rect: R(q('#a1CharWin .cw-id')) },
    slotLabelsL: qa('#cwColL .cw-lbl').map(e => e.textContent), slotLabelsR: qa('#cwColR .cw-lbl').map(e => e.textContent),
    slots, statRows, derived, reco: q('#cwReco').textContent, recoData: q('#cwReco').getAttribute('data-reco'),
    points: q('#cwPoints').textContent, unspentShown: q('#cwUnspent').textContent, pendShown: q('#cwPend').textContent,
    confirm: { disabled: btnOk.disabled, rect: R(btnOk), text: btnOk.textContent, reach: reach('#cwConfirm') },
    cancel: { disabled: btnNo.disabled, rect: R(btnNo), text: btnNo.textContent, reach: reach('#cwCancel') },
    notice: q('#cwNotice').textContent, noticeWarn: q('#cwNotice').classList.contains('is-warn'),
    titlePop: { hidden: titlePop.classList.contains('a1-hidden'), rect: R(titlePop), count: q('#cwTitleCount').textContent,
      rows: qa('#cwTitleList .cw-tp-row').map(e => ({ title: e.getAttribute('data-title'), unlocked: e.getAttribute('data-unlocked') === '1', equipped: e.classList.contains('equipped'), name: (e.querySelector('.cw-tp-name') || {}).textContent, passive: (e.querySelector('.cw-tp-passive') || {}).textContent, cond: (e.querySelector('.cw-tp-cond') || {}).textContent,
        btn: (() => { const b = e.querySelector('.cw-tp-btn'); if (!b) return null; const r = b.getBoundingClientRect(); const p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { text: b.textContent, disabled: b.disabled, act: b.getAttribute('data-act'), rect: R(b), reach: !!(p && p.closest('.cw-tp-btn') === b) }; })() })) },
    foot: q('#cwFoot').textContent
  };
}"""


def click_sel(pg, sel, scroll=True):
    """요소를 화면 가운데로 스크롤한 뒤 실제 마우스 좌표 클릭 — 도달 가능 여부까지 확인."""
    info = pg.evaluate("""([sel, scroll]) => { const e = document.querySelector(sel); if (!e) return { ok: false, why: 'missing' };
      if (scroll) { try { e.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (err) {} }
      const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const p = document.elementFromPoint(x, y); const hit = p && (p === e || p.closest(sel) === e || e.contains(p));
      return { ok: hit, x, y, w: +b.width.toFixed(1), h: +b.height.toFixed(1), top: p ? (p.id || p.className || p.tagName) : null, disabled: !!e.disabled }; }""", [sel, scroll])
    if not info.get('ok'):
        raise RuntimeError('click_sel unreachable: %s %s' % (sel, info))
    print('  [click] %s @ %.0f,%.0f (%sx%s)' % (sel, info['x'], info['y'], info['w'], info['h']), flush=True)
    pg.mouse.click(info['x'], info['y'])
    return info


def shot(pg, name, timeout=30000):
    # 호스트가 바쁠 때 캡처가 길게 멈추는 경우가 있어 짧은 타임아웃으로 재시도한다
    p = os.path.join(DOWNLOADS, name)
    last = None
    for attempt in range(3):
        try:
            pg.screenshot(path=p, timeout=timeout, animations='disabled')
            return p
        except Exception as e:
            last = e
            print('  [shot retry %d] %s — %s' % (attempt + 1, name, str(e)[:120]), flush=True)
            try: pg.wait_for_timeout(500)
            except Exception: pass
    raise last


FORMULA_JS = r"""() => {
  const CF = window.Act1Wired && window.Act1Wired.combatFormula;
  const out = [];
  const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail: detail === undefined ? '' : JSON.stringify(detail) });
  if (!CF) { add('module-loaded', false, 'Act1Wired.combatFormula 없음'); return out; }
  add('module-loaded · validate', CF.validateCombatFormula().ok === true, CF.validateCombatFormula());
  add('기본 치명타 8% / 150%', CF.CRIT.baseChancePct === 8 && CF.CRIT.baseDamagePct === 150, CF.CRIT);
  const c0 = CF.computeCritProfile({ dex: 5 });
  add('Lv.1 기본 스탯(민첩 5) 치명타 8% / 150%', c0.chancePct === 8 && c0.damagePct === 150 && c0.damageMult === 1.5, c0);
  const c1 = CF.computeCritProfile({ dex: 15 });
  add('민첩 +10 → 치명타 +5%(13%) · 1:2 황금비 피해 160%', c1.chancePct === 13 && c1.damagePct === 160, c1);
  const c2 = CF.computeCritProfile({ dex: 400 });
  add('치명타 확률 상한 60% · 피해 254%', c2.chancePct === 60 && c2.capped === true && c2.damagePct === 254, c2);
  const d1 = CF.computeDefenseReduction(100, 1);
  add('방어력 경감 원신식 — 방어 100 / 공격자 Lv.1 = 100/210 = 47.62%', d1.pct === 47.62 && d1.capped === false && d1.levelTerm === 110, d1);
  const d2 = CF.computeDefenseReduction(300, 10);
  add('방어력 경감 — 방어 300 / 공격자 Lv.10 = 300/500 = 60%', d2.pct === 60 && d2.capped === false, d2);
  const d3 = CF.computeDefenseReduction(100000, 1);
  add('방어력 경감 상한 75% — 방어 100000 → 75% 고정(capped)', d3.pct === 75 && d3.rate === 0.75 && d3.capped === true, d3);
  const d4 = CF.computeDefenseReduction(0, 1);
  add('방어력 0 → 경감 0%', d4.pct === 0 && d4.capped === false, d4);
  const ap1 = CF.applyDefense(100, 100000, 1);
  add('applyDefense — 100 피해 · 방어 100000 → 25 (상한 75%)', ap1.damage === 25, ap1);
  const ap2 = CF.applyDefense(5, 10, 1);
  add('applyDefense — 최소 피해 1 보장', CF.applyDefense(1, 1e9, 1).damage === 1 && ap2.damage >= 1, [ap2.damage, CF.applyDefense(1, 1e9, 1).damage]);
  const sStr = CF.computeStatContributions({ str: 6, dex: 5, int: 5, vit: 5 }, 'warrior');
  add('힘 +1 → 공격력 +2', sStr.attack === 2 && sStr.attackFromStr === 2, sStr);
  const sVit = CF.computeStatContributions({ str: 5, dex: 5, int: 5, vit: 6 }, 'warrior');
  add('체력 +1 → 생명력 +12 · 방어력 +1', sVit.maxHp === 12 && sVit.defense === 1, sVit);
  const sInt = CF.computeStatContributions({ str: 5, dex: 5, int: 6, vit: 5 }, 'warrior');
  add('지능 +1 → 마나 +8 · 마법 스킬 증폭 +1% (전사 공격력 +0)', sInt.maxMp === 8 && sInt.magicAmpPct === 1 && sInt.attack === 0, sInt);
  const sIntM = CF.computeStatContributions({ str: 5, dex: 5, int: 6, vit: 5 }, 'mage');
  add('마법사 지능 +1 → 공격력 +2 함께', sIntM.attack === 2 && sIntM.attackFromInt === 2, sIntM);
  const sDexR = CF.computeStatContributions({ str: 5, dex: 6, int: 5, vit: 5 }, 'ranger');
  const sDexG = CF.computeStatContributions({ str: 5, dex: 6, int: 5, vit: 5 }, 'rogue');
  const sDexW = CF.computeStatContributions({ str: 5, dex: 6, int: 5, vit: 5 }, 'warrior');
  add('궁수·도적 민첩 +1 → 공격력 +2 함께 · 전사는 +0', sDexR.attack === 2 && sDexG.attack === 2 && sDexW.attack === 0, [sDexR.attack, sDexG.attack, sDexW.attack]);
  const dexDerived = CF.computeCharacterSheet({ classId: 'warrior', level: 1, stats: { str: 5, dex: 6, int: 5, vit: 5 }, classBase: { hp: 128, mp: 40, atk: 17, def: 6 }, growth: { hp: 15, mp: 4, atk: 2.6, def: 1.15 } });
  add('민첩 +1 → 치명타 +0.5%(8.5%) · 공속 +1%(101%) · 회피 +0.4%(0.4%)', dexDerived.critChancePct === 8.5 && dexDerived.critDamagePct === 151 && dexDerived.attackSpeedPct === 101 && dexDerived.dodgePct === 0.4 && dexDerived.attackPower === 17, dexDerived);
  const dodgeCap = CF.computeDodgePct({ dex: 200 });
  add('회피 상한 35%', dodgeCap.pct === 35 && dodgeCap.capped === true, dodgeCap);
  const aspdCap = CF.computeAttackSpeedPct({ dex: 200, gloveBonusPct: 10 });
  add('공격 속도 상한 180%', aspdCap.pct === 180 && aspdCap.capped === true, aspdCap);
  const baseSheet = CF.computeCharacterSheet({ classId: 'warrior', level: 1, stats: { str: 5, dex: 5, int: 5, vit: 5 }, classBase: { hp: 128, mp: 40, atk: 17, def: 6 }, growth: { hp: 15, mp: 4, atk: 2.6, def: 1.15 }, equip: { def: 4, hp: 0, critPct: 0, atk: 0 } });
  add('Lv.1 전사 기본 시트 — 공격력 17 · 방어력 10 · 생명력 128 · 마나 40 · 치명타 8%/150% · 회피 0% · 공속 100%', baseSheet.attackPower === 17 && baseSheet.defense === 10 && baseSheet.maxHp === 128 && baseSheet.maxMp === 40 && baseSheet.critChancePct === 8 && baseSheet.critDamagePct === 150 && baseSheet.dodgePct === 0 && baseSheet.attackSpeedPct === 100, baseSheet);
  const fd = CF.computeFinalDamage({ baseAtk: 17, weaponAtk: 18, skillCoef: 1, mainStatMult: 1.05, bonusPctSum: 0.1, gradeMult: 1.2, elementMult: 1.1, weaknessMult: 1.25, crit: true, critDamagePct: 150, defense: 50, attackerLevel: 3 });
  add('최종 피해 공식 — 35×1.05×1.1×1.2×1.1×1.25×1.5 = 100.05 → 방어 50(27.78%) → 72', fd.damage === 72 && fd.reduction.pct === 27.78, fd);
  const fdNoCrit = CF.computeFinalDamage({ baseAtk: 17, weaponAtk: 18, skillCoef: 1, mainStatMult: 1.05, bonusPctSum: 0.1, gradeMult: 1.2, elementMult: 1.1, weaknessMult: 1.25, crit: false, defense: 50, attackerLevel: 3 });
  add('최종 피해 비치명타 — 66.70 → 48', fdNoCrit.damage === 48, fdNoCrit);
  const fdCap = CF.computeFinalDamage({ baseAtk: 17, weaponAtk: 18, skillCoef: 1, mainStatMult: 1.05, bonusPctSum: 0.1, gradeMult: 1.2, elementMult: 1.1, weaknessMult: 1.25, crit: true, critDamagePct: 150, defense: 1000000, attackerLevel: 3 });
  add('최종 피해 · 방어력 상한 75% 적용 — 100.05 → 25', fdCap.damage === 25 && fdCap.reduction.capped === true && fdCap.reduction.pct === 75, fdCap);
  return out;
}"""

CROSS_JS = r"""async () => {
  const CF = window.Act1Wired.combatFormula;
  const PSS = await import('/medieval-guild/src/act1/player_stats_speed.js?v=2');
  const d = PSS.computeDerivedStats({ str: 5, dex: 15, int: 5, vit: 15 }, 1);
  const out = [];
  const add = (n, ok, det) => out.push({ name: n, ok: !!ok, detail: JSON.stringify(det) });
  const c = CF.computeCritProfile({ dex: 15 });
  const dg = CF.computeDodgePct({ dex: 15 });
  const as = CF.computeAttackSpeedPct({ dex: 15 });
  add('player_stats_speed 1:1 — 치명타 13% · 160% · 회피 4% · 공속 110% · HP 220 · 방어 14', d.critChancePct === c.chancePct && d.critDamagePct === c.damagePct && d.dodgeChancePct === dg.pct && d.attackSpeedPct === as.pct && d.maxHp === 220 && d.defense === 14, { d, c, dg, as });
  const asCap = PSS.computeAttackSpeed({ weaponType: 'dagger', gloveGrade: 'mythic', atkSpeedBonus: 0.8 });
  add('공속 상한 180%(player_stats_speed) — 1.8배 · 0.24초 하한', asCap.atkSpeedMult === 1.8 && asCap.percent === 180 && asCap.capped === true && asCap.effectiveCd === 0.24, asCap);
  return out;
}"""


def run_side(pw, base, mobile, fails, out):
    tag = 'mobile' if mobile else 'desktop'
    d = {}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=MOBILE_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
    pg = ctx.new_page()
    # 외부 요청(웹폰트 등)은 로컬 서버 응답을 막고 hang 시킬 수 있어 차단 — 로컬 자산만 로드
    try:
        # 외부 웹폰트만 빈 응답으로 즉시 대체 (모든 요청을 파이썬 경유시키지 않는다 — 로컬 자산은 브라우저가 직접 받는다)
        pg.route('**fonts.googleapis.com**', lambda route: route.fulfill(status=200, content_type='text/css', body=''))
        pg.route('**fonts.gstatic.com**', lambda route: route.fulfill(status=204, body=''))
    except Exception:
        pass
    errs = []
    pg.on('pageerror', lambda e: (errs.append('pageerror:' + str(e)[:300]), print('[%s] PAGEERROR %s' % (tag, str(e)[:260]), flush=True)))
    pg.on('crash', lambda: print('[%s] !!! PAGE CRASH' % tag, flush=True))
    pg.on('console', lambda mm: on_console(errs, mm))
    boot(pg, base, tag)
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(400)
    pg.evaluate("() => { try { window.A1.forceZoneRender(); } catch (e) {} }")
    pg.wait_for_timeout(500)

    _t0 = time.time()
    PARTIAL = PROBE_JSON + '.partial.json'
    def flush_progress():
        try:
            with open(PARTIAL, 'w', encoding='utf-8') as f:
                json.dump({'tag': tag, 'phase': os.environ.get('CW_PHASE', 'all'), 'at': time.strftime('%H:%M:%S'),
                           'checks': len(RESULTS), 'fails': [x for x in fails if x.startswith('[%s]' % tag)], 'results': RESULTS, 'side': d}, f, ensure_ascii=False, indent=1)
        except Exception:
            pass
    def stage(s):
        print('[%s +%.1fs] %s' % (tag, time.time() - _t0, s), flush=True); flush_progress()
    def chk(cond, msg):
        print(('PASS ' if cond else 'FAIL ') + '[%s] ' % tag + msg, flush=True)
        if not cond: fails.append('[%s] %s' % (tag, msg))
        RESULTS.append({'name': '[%s] ' % tag + msg[:140], 'ok': bool(cond), 'detail': msg[:600], 'phase': os.environ.get('CW_PHASE', 'all')})
        flush_progress()

    phase = os.environ.get('CW_PHASE', 'all').strip() or 'all'
    def want_open(): return phase in ('all', 'open')
    def want_stats(): return phase in ('all', 'stats')

    # ── A. 단일 전투 공식 단위 테스트 (데스크톱에서 1회) ──
    if not mobile and want_open():
        stage('A formula unit tests')
        fres = pg.evaluate(FORMULA_JS)
        d['formula'] = fres
        for r in fres: add('formula:' + r['name'], r['ok'], r['detail'])
        cres = pg.evaluate(CROSS_JS)
        d['formulaCross'] = cres
        for r in cres: add('formula:' + r['name'], r['ok'], r['detail'])

    # ── B. 투구 메달리온 = 2번째 버튼 → 실제 클릭으로 오픈 ──
    stage('B helm medallion open')
    menu = pg.evaluate("""() => { const ids = ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings']; const btns = ids.map(id => document.getElementById(id));
      const m = btns[1]; const img = m ? m.querySelector('img.hv3-mbtn__img') : null; const r = m ? m.getBoundingClientRect() : null;
      const p = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return { order: ['a1BagBtn', 'a1MenuRank', 'a1MenuQuests', 'a1MenuSettings'].filter(id => document.getElementById(id)), helmSrc: img ? img.getAttribute('src') : null, helmOk: !!(img && img.complete && img.naturalWidth === 256), aria: m ? m.getAttribute('aria-label') : null, reach: !!(p && p.closest('#a1MenuRank')), rect: m ? [r.left, r.top, r.width, r.height] : null }; }""")
    d['helmBtn'] = menu
    chk(menu['order'][1] == 'a1MenuRank' and menu['helmSrc'] and 'hud-helm.png' in menu['helmSrc'] and menu['helmOk'] and menu['reach'],
        '우상단 2번째 투구 메달리온(hud-helm.png 256) 도달 가능 %s' % (menu,))
    pre_attack = pg.evaluate("() => ({ attacks: window.A1.attackStats ? window.A1.attackStats().attempts : -1, px: window.A1.player.x, pz: window.A1.player.z })")
    click_sel(pg, '#a1MenuRank')
    # 열림 직후 3D 리그 생성(GL B 파싱)으로 메인 스레드가 바쁠 수 있어 넉넉히 기다린다
    pg.wait_for_function("() => window.Act1CharWindow && window.Act1CharWindow.state().open === true", timeout=60000, polling=250)
    stage('B opened — waiting 3D')
    pg.wait_for_function("() => window.Act1CharWindow.info().state === 'ready'", timeout=120000, polling=300)
    # 2026-12-28 눈 검수 — 분리형 머리(head GLB) 가 붙어 보일 때까지 대기 (머리 없는 주인공 방지)
    pg.wait_for_function("() => { const i = window.Act1CharWindow.info(); const gi = i.rig && i.rig.grip; return !!(i.headReady && gi && gi.headAttached === true && gi.headVisible === true && i.head && i.head.attached && i.head.visible && i.head.visibleMeshes > 0); }", timeout=120000, polling=300)
    pg.wait_for_timeout(500)
    ostate = pg.evaluate("() => ({ open: window.Act1CharWindow.state().open, flag: window.A1.charWinOpen, bagOpen: !!window.A1.bagOpen, menu: window.A1.menuState(), info: window.Act1CharWindow.info() })")
    d['openState'] = ostate
    chk(ostate['open'] and ostate['flag'] is True and ostate['bagOpen'] is False, '투구 메달리온 클릭 → 캐릭터 창 오픈 + A1.charWinOpen %s' % (ostate,))
    chk(ostate['info']['state'] == 'ready' and ostate['info']['canvasInWin'] and ostate['info']['rig'] and ostate['info']['rig']['ready'], '3D 주인공 프리뷰 ready · 캔버스 표시 %s' % (ostate['info'],))
    hi = ostate['info'].get('head') or {}
    gi0 = (ostate['info']['rig'] or {}).get('grip') or {}
    chk(ostate['info'].get('headReady') is True and hi.get('attached') is True and hi.get('visible') is True and hi.get('visibleMeshes', 0) > 0 and gi0.get('headAttached') is True and gi0.get('headVisible') is True,
        '3D 주인공 머리(head) 부착·표시 — head 메시 %s개 · attached=%s visible=%s' % (hi.get('visibleMeshes'), hi.get('attached'), hi.get('visible')))

    if phase == 'stats':
        # 통계·칭호·최종 캡처 단계 — 장비·등불만 즉시 세팅하고 3D 루프 정지(회전 검증은 open 단계)
        pg.evaluate("""() => { const A = window.A1;
          A.grantGear({ id:'heirloom', kind:'heirloom', slot:'weapon', name:'녹슨 아버지의 쇠검', ico:'sword', rarity:'legendary', stage:1, stats:{ atk: 18 }, desc:'아버지의 유품', opt: [] });
          A.qaEquipCatalog('u_iron_helm'); A.qaEquipCatalog('l_lantern_amulet'); A.qaEquipCatalog('m_ember_ring'); A.qaEquipCatalog('s_kite_shield');
          A.showRelicNow(); A.closeRelicNow();
          window.Act1CharWindow.pause3D(); window.Act1CharWindow.refresh();
        }""")
        pg.wait_for_timeout(300)

    if want_open():
        # ── C. 구조 (기본 상태) ──
        stage('C structure')
        st = pg.evaluate(STRUCT_JS)
        d['struct0'] = st
        chk(st['open'] and st['ariaLabel'] == '캐릭터', '캐릭터 창 표시/aria %s' % (st['ariaLabel'],))
        chk(st['identity']['name'] == '아셀' and st['identity']['cls'] == '전사' and st['identity']['lv'] == 'Lv.1', '상단 이름·직업·레벨 %s' % (st['identity'],))
        chk(st['slotLabelsL'] == ['투구', '갑옷', '장갑', '허리띠', '장화'], '좌측 5칸 투구·갑옷·장갑·허리띠·장화 %s' % (st['slotLabelsL'],))
        chk(st['slotLabelsR'] == ['무기', '보조/방패', '목걸이', '반지 1', '반지 2'], '우측 5칸 무기·보조/방패·목걸이·반지 1·반지 2 %s' % (st['slotLabelsR'],))
        smap0 = {s['id']: s for s in st['slots']}
        chk(len(st['slots']) == 11 and 'relic' in smap0 and smap0['relic']['label'] == '등불', '총 11칸 + 발밑 등불 %s' % ([s['label'] for s in st['slots']],))
        # 좌·우 열 배치 & 영웅 가운데 & 등불 발밑
        chk(st['colL']['r'] <= st['hero']['l'] + 2 and st['hero']['r'] <= st['colR']['l'] + 2, '좌 5칸 < 중앙 3D < 우 5칸 열 배치 colL.r %.1f hero.l %.1f hero.r %.1f colR.l %.1f' % (st['colL']['r'], st['hero']['l'], st['hero']['r'], st['colR']['l']))
        chk(abs(st['relic']['cx'] - st['hero']['cx']) <= 3 and st['relic']['t'] >= st['hero']['b'] - 40, '발밑 중앙 등불 슬롯 relic cx %.1f hero cx %.1f' % (st['relic']['cx'], st['hero']['cx']))
        chk(st['rankPrev'].strip() == '직위:' and st['rank'] == '고향의 청년', '직위 표시 %s %s' % (st['rankPrev'], st['rank']))
        chk('칭호' in st['titleBtn']['text'] and st['titleName'] == '없음' and st['titleBtn']['expanded'] == 'false' and st['titleBtn']['reach'], '칭호: 없음 ▾ 드롭다운 %s' % (st['titleBtn'],))
        chk([r['name'] for r in st['statRows']] == ['힘', '민첩', '지능', '체력'], '4대 기본 스탯 이름 %s' % ([r['name'] for r in st['statRows']],))
        chk(all(r['val'] == '5' for r in st['statRows']) and all(r['plus']['reach'] and r['minus']['disabled'] for r in st['statRows']), '기본 스탯 5/5/5/5 · [-] 비활성 · [+] 도달 %s' % ([r['val'] for r in st['statRows']],))
        chk(all(r['plus']['disabled'] for r in st['statRows']), '미분배 0점이면 [+] 전부 비활성 %s' % ([r['plus']['disabled'] for r in st['statRows']],))
        chk(st['reco'] == '추천 (전사): 힘 · 체력' and st['recoData'] == 'str,vit', '직업별 추천 배지 %r' % (st['reco'],))
        chk([r['label'] for r in st['derived']] == ['공격력', '방어력', '생명력', '마나', '치명타', '공격 속도', '회피'], '하단 7대 전투 능력치 순서 %s' % ([r['label'] for r in st['derived']],))
        dv0 = {r['k']: r['text'] for r in st['derived']}
        chk(dv0.get('atk') == '17' and dv0.get('def') == '10' and dv0.get('hp') == '128' and dv0.get('mp') == '40' and dv0.get('crit') == '8% / 150%' and dv0.get('aspd') == '100%' and dv0.get('dodge') == '0%',
            'Lv.1 7대 전투 수치 — 공격력17 · 방어10 · 생명128 · 마나40 · 치명타 8%%/150%% · 공속100%% · 회피0%% %s' % (dv0,))
        # 2열 정렬: atk/def 같은 줄, hp/mp, crit/aspd, dodge 단독 왼쪽
        rows = {r['k']: r['rect'] for r in st['derived']}
        chk(abs(rows['atk']['t'] - rows['def']['t']) < 1.5 and rows['def']['l'] > rows['atk']['l'] and abs(rows['hp']['t'] - rows['mp']['t']) < 1.5 and abs(rows['crit']['t'] - rows['aspd']['t']) < 1.5 and rows['dodge']['t'] > rows['crit']['t'] and abs(rows['dodge']['l'] - rows['atk']['l']) < 2,
            '7대 전투 능력치 2열 정렬 (공격력|방어력 / 생명력|마나 / 치명타|공격 속도 / 회피) %s' % (rows,))
        chk(st['confirm']['disabled'] and st['cancel']['disabled'], '[확정]/[취소] 초기 비활성')
        # 화면 안 / safe-area / 오버플로 0
        sf = st['safe']
        chk(st['frame']['l'] >= sf['l'] - 0.5 and st['frame']['t'] >= sf['t'] - 0.5 and st['frame']['r'] <= st['vw'] - sf['r'] + 0.5 and st['frame']['b'] <= st['vh'] - sf['b'] + 0.5,
            '프레임 화면·safe-area 안 (frame %s safe %s)' % (st['frame'], sf))
        ov = st['overflow']
        chk(ov['sheet'][0] <= ov['sheet'][1] + 1 and ov['sheet'][2] <= ov['sheet'][3] + 1 and ov['right'][0] <= ov['right'][1] + 1 and ov['right'][2] <= ov['right'][3] + 1 and ov['left'][0] <= ov['left'][1] + 1 and ov['left'][2] <= ov['left'][3] + 1,
            '스크롤 오버플로 0 %s' % (ov,))
        chk(st['confirm']['reach'] and st['cancel']['reach'] and st['titleBtn']['reach'], '주요 버튼 중심 도달 가능')
        # 장비 빈 슬롯 실루엣 / 천 상의·천 신발 아이콘
        sl = {s['id']: s for s in st['slots']}
        chk(sl['armor']['filled'] and sl['boots']['filled'] and sl['armor']['img'] and sl['armor']['img']['ok'] and 'eq-cloth-tunic' in sl['armor']['img']['src'], '천 상의 실사 PNG 아이콘 %s' % (sl['armor'],))
        chk(sl['helm']['filled'] is False and sl['helm']['svg'] and sl['relic']['filled'] is False and sl['relic']['svg'], '빈 슬롯 실루엣(투구·등불) %s %s' % (sl['helm'], sl['relic']))

        # ── D. 3D 360° 회전 (드래그 · 자동 회전) ──
        stage('D 3D rotation')
        # 헤드리스 SwiftShader 부하 절감 — 루프를 잠시 멈추고 드래그·자동 회전을 직접 구동/확인한다 (실제 앱에서는 열림 동안 rAF 루프 상시)
        inf0 = pg.evaluate("() => { const A = window.Act1CharWindow; A.pause3D(); A.setAutoRotate(false); return A.info(); }")
        cbox = st['heroCanvas']
        pg.mouse.move(cbox['cx'], cbox['cy'])
        pg.mouse.down()
        pg.mouse.move(cbox['cx'] + 50, cbox['cy'], steps=4)
        pg.mouse.move(cbox['cx'] + 140, cbox['cy'], steps=5)
        pg.mouse.up()
        pg.wait_for_timeout(150)
        inf1 = pg.evaluate("() => { const A = window.Act1CharWindow; const r = A.stepOnce(0.016); return Object.assign(A.info(), { step: r }); }")
        d['drag'] = {'before': inf0['yaw'], 'after': inf1['yaw'], 'frames0': inf0['frames'], 'frames1': inf1['frames']}
        chk(abs(inf1['yaw'] - inf0['yaw']) > 1.5, '3D 드래그 360° 회전 — yaw %.3f → %.3f (Δ %.3f)' % (inf0['yaw'], inf1['yaw'], inf1['yaw'] - inf0['yaw']))
        chk(inf1['frames'] > inf0['frames'] and inf1['frames'] >= 1, '3D 렌더 프레임 진행 %d → %d' % (inf0['frames'], inf1['frames']))
        # 자동 회전 — 마지막 드래그 2.4초 뒤부터 (2.6초 대기 후 stepOnce 로 6프레임 구동)
        pg.wait_for_timeout(2600)
        y0 = pg.evaluate("() => { const A = window.Act1CharWindow; A.setAutoRotate(true); return A.stepOnce(0.05).yaw; }")
        y1 = pg.evaluate("() => { const A = window.Act1CharWindow; for (let i = 0; i < 5; i++) A.stepOnce(0.05); return A.info().yaw; }")
        d['autoRotate'] = {'y0': y0, 'y1': y1}
        chk(abs(y1 - y0) > 0.05, '3D 자동 회전 — yaw %.3f → %.3f (stepOnce 5프레임)' % (y0, y1))
        pg.evaluate("() => { const A = window.Act1CharWindow; A.setYaw(0.42); A.setAutoRotate(true); }")

        # ── E. 장착 장비 반영 (실사 PNG 우선) + 3D 외형 동기화 ──
        stage('E gear + relic')
        pg.evaluate("""() => { const A = window.A1;
          A.grantGear({ id:'heirloom', kind:'heirloom', slot:'weapon', name:'녹슨 아버지의 쇠검', ico:'sword', rarity:'legendary', stage:1, stats:{ atk: 18 }, desc:'아버지의 유품', opt: [] });
          A.qaEquipCatalog('u_iron_helm'); A.qaEquipCatalog('l_lantern_amulet'); A.qaEquipCatalog('m_ember_ring'); A.qaEquipCatalog('s_kite_shield');
          A.showRelicNow(); A.closeRelicNow();
          window.Act1CharWindow.refresh();
        }""")
        pg.evaluate("() => { const A = window.Act1CharWindow; for (let i = 0; i < 2; i++) A.stepOnce(0.016); }")
        st2 = pg.evaluate(STRUCT_JS)
        d['structGear'] = st2
        sl2 = {s['id']: s for s in st2['slots']}
        chk(sl2['weapon']['filled'] and sl2['weapon']['name'] if 'name' in sl2['weapon'] else (sl2['weapon']['filled'] and '녹슨 아버지의 쇠검' in sl2['weapon']['aria']), '무기 슬롯 유품 표시 %s' % (sl2['weapon'],))
        chk(sl2['helm']['filled'] and sl2['helm']['img'] and sl2['helm']['img']['ok'] and 'eq-iron-helm' in sl2['helm']['img']['src'], '투구 슬롯 실사 PNG %s' % (sl2['helm'],))
        chk(sl2['weapon']['img'] and sl2['weapon']['img']['ok'] and sl2['weapon']['img']['src'].endswith('wpn-longsword.png'), '무기 슬롯 유품 실사 PNG %s' % (sl2['weapon']['img'],))
        badbook = ('wpn-grimoire', 'tome', 'book', 'skill-book')
        chk(sl2['weapon']['img'] and not any(b in sl2['weapon']['img']['src'] for b in badbook), '무기 슬롯에 책(마법서·스킬책) 아이콘 매핑 0 — 실제 검 실사 PNG %s' % (sl2['weapon']['img'],))
        wmap = pg.evaluate("() => { const B = window.Act1BagIcons; const out = {}; ['warrior','mage','rogue','ranger'].forEach(c => { out[c] = B && B.resolve ? B.resolve({ kind:'heirloom', id:'heirloom' }, { classId: c }) : null; }); return out; }")
        d['weaponClassMap'] = wmap
        chk(wmap == {'warrior': 'wpn-longsword', 'mage': 'wpn-staff', 'rogue': 'wpn-dagger', 'ranger': 'wpn-bow'}, '직업별 유품 무기 실사 아이콘 매핑 — 전사 장검 · 마법사 지팡이 · 도적 단검 · 궁수 활 %s' % (wmap,))
        chk(sl2['relic']['filled'] and sl2['relic']['img'] and sl2['relic']['img']['ok'] and 'relic-lantern' in sl2['relic']['img']['src'], '발밑 등불 슬롯 — 여신의 등불 PNG %s' % (sl2['relic'],))
        chk(sl2['amulet']['filled'] and sl2['amulet']['img'] and sl2['ring1']['filled'] and sl2['ring1']['img'] and sl2['offhand']['filled'] and sl2['offhand']['img'] and sl2['offhand']['img']['ok'], '목걸이·반지 1·보조/방패 실사 PNG %s %s %s' % (sl2['amulet']['img'], sl2['ring1']['img'], sl2['offhand']['img']))
        inf3 = pg.evaluate("() => { const A = window.Act1CharWindow; A.stepOnce(0.016); A.stepOnce(0.016); return A.info(); }")
        d['rigEquip'] = {'sig': inf3['equipSig'], 'rig': inf3['rig']}
        esig = inf3['equipSig'].split('|')
        chk('heirloom:heirloom' in esig and 'h' in esig and 'o' in esig and 'am' in esig and 'r1' in esig and inf3['rig']['ready'],
            '3D 리그 장비 반영 — equipSig %s · rig %s' % (inf3['equipSig'], inf3['rig']))
        chk(inf3['rig'] and inf3['rig'].get('swordVisible') is True and inf3['rig'].get('shieldVisible') is True, '3D 무기·방패 표시 sword=%s shield=%s' % (inf3['rig'] and inf3['rig'].get('swordVisible'), inf3['rig'] and inf3['rig'].get('shieldVisible')))
        pg.evaluate("() => { try { window.Act1CharWindow.pause3D(); } catch (e) {} }")   # 헤드리스 부하 절감 — 스탯/칭호 단계에서는 3D 루프 정지
        # 스탯 반영: 공격력 17 + 18(유품) + 8(아뮬렛) + 56(반지) = 99
        dv2 = {r['k']: r['text'] for r in st2['derived']}
        chk(dv2.get('atk') == '99' and dv2.get('def') == '77' and dv2.get('crit') == '23% / 180%' and dv2.get('hp') == '176',
            '장비 반영 7대 수치 — 공격력 17+18+8+56=99 · 방어 77 · 치명타 23%%/180%% · 생명력 176(+48) %s' % (dv2,))
        # 양손 무기(대검) 장착 → 보조/방패 슬롯 잠금 (#74 체크리스트 '양손 시 잠금')
        lockst = pg.evaluate("""() => { const A = window.A1; A.qaUnequip('weapon'); A.qaEquipCatalog('u_greatsword'); window.Act1CharWindow.refresh(); const s = window.Act1CharWindow.state().data.slots.find(x => x.id === 'offhand'); const el = document.querySelector('#cwColR .cw-slot[data-slot="offhand"]'); return { weapon: (A.S.equipped.weapon || {}).name || null, offhand: A.S.equipped.offhand ? A.S.equipped.offhand.name : null, slot: s, cls: el ? el.className : null, aria: el ? el.getAttribute('aria-label') : null, lbl: el ? el.querySelector('.cw-lbl').textContent : null, lockSvg: !!(el && el.querySelector('.cw-lock svg')) }; }""")
        d['offhandLock'] = lockst
        chk(lockst['weapon'] and lockst['offhand'] is None and lockst['slot'] and lockst['slot'].get('locked') is True and 'locked' in (lockst['cls'] or '') and '양손 무기' in (lockst['aria'] or '') and '잠김' in (lockst['lbl'] or '') and lockst['lockSvg'],
            '양손 무기(대검) 장착 → 보조/방패 슬롯 잠금 표시(자물쇠 · 양손 무기 — 보조 슬롯 잠금) %s' % (lockst,))
        # 원래 장비(유품 장검 + 카이트 실드) 복원
        pg.evaluate("() => { const A = window.A1; A.qaEquipCatalog('heirloom'); A.qaEquipCatalog('s_kite_shield'); window.Act1CharWindow.refresh(); }")
        rest = pg.evaluate("() => ({ weapon: (window.A1.S.equipped.weapon || {}).name || null, offhand: (window.A1.S.equipped.offhand || {}).name || null, atk: window.Act1CharWindow.state().data.sheet.attackPower })")
        d['restored'] = rest
        chk(rest['weapon'] == '녹슨 아버지의 쇠검' and rest['offhand'] and rest['atk'] == 99, '장비 복원 — 유품 장검 + 방패 · 공격력 99 %s' % (rest,))


    if phase == 'open':
        d['errors'] = errs[:8]
        if errs: fails.append('[%s] 콘솔/페이지 오류 %s' % (tag, errs[:4]))
        out[tag] = d
        ctx.close(); br.close()
        return

    # ── F. 레벨업 포인트 → [+] 초록색 실시간 미리보기 → [확정]/[취소] ──
    stage('F stats preview')
    pg.evaluate("() => { window.Act1Wired.stats.levelUp(2); window.A1.S.level = 3; window.A1.S.exp = 0; window.A1.recalcStats(); window.A1.updateHud(); window.Act1CharWindow.refresh(); }")
    pg.wait_for_timeout(500)
    st3 = pg.evaluate(STRUCT_JS)
    d['structLv3'] = st3
    base_dv = {r['k']: r['text'] for r in st3['derived']}
    chk(st3['unspentShown'] == '6' and all(not r['plus']['disabled'] for r in st3['statRows']), 'Lv.3 남은 포인트 6 · [+] 활성 %s %s' % (st3['unspentShown'], [r['plus']['disabled'] for r in st3['statRows']]))
    atk0 = float(st3['derived'][0]['text'])  # 104.2? level3: 17+2.6*2=22.2 +82 = 104.2
    hp0 = int(st3['derived'][2]['text'])
    def0 = float(st3['derived'][1]['text'])
    crit0 = st3['derived'][4]['text']
    chk(abs(atk0 - 104.2) < 1e-6 and hp0 == 206 and def0 == 77 and crit0 == '23% / 180%', 'Lv.3 기준값 공격력 104.2 · 방어 77 · 생명 206 · 치명 23%%/180%% (값 %s)' % (base_dv,))

    # [+] 힘 클릭 (실제 좌표)
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="str"] .cw-pm--plus')
    pg.wait_for_timeout(200)
    s1 = pg.evaluate(STRUCT_JS)
    d['previewStr'] = {r['k']: r for r in s1['derived']}
    atkRow = [r for r in s1['derived'] if r['k'] == 'atk'][0]
    chk(s1['statRows'][0]['val'] == '5' and s1['statRows'][0]['next'] == '→ 6' and s1['unspentShown'] == '5' and '−1' in s1['pendShown'], '힘 [+] → 5 → 6 · 잔여 5 %s %s' % (s1['statRows'][0], s1['points']))
    chk(atkRow['dold'] == '104.2' and atkRow['dnew'] == '106.2' and atkRow['ddelta'] == '(+2)' and atkRow['newColor'] == GREEN and atkRow['deltaColor'] == GREEN,
        '힘 +1 → 공격력 104.2 → 106.2 (+2) 초록색 미리보기 %s' % (atkRow,))
    chk(s1['confirm']['disabled'] is False and s1['cancel']['disabled'] is False, '[확정]/[취소] 활성화')
    # [+] 체력 → 생명력 +12 · 방어력 +1
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="vit"] .cw-pm--plus')
    pg.wait_for_timeout(150)
    # [+] 민첩 → 치명타 +0.5% / +1% · 공속 +1% · 회피 +0.4%
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="dex"] .cw-pm--plus')
    pg.wait_for_timeout(150)
    # [+] 지능 → 마나 +8
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="int"] .cw-pm--plus')
    pg.wait_for_timeout(250)
    s2 = pg.evaluate(STRUCT_JS)
    d['previewAll'] = {r['k']: r for r in s2['derived']}
    dd = {r['k']: r for r in s2['derived']}
    chk(dd['atk']['dnew'] == '106.2' and dd['atk']['ddelta'] == '(+2)' and dd['def']['dnew'] == '78' and dd['def']['ddelta'] == '(+1)' and dd['hp']['dnew'] == '218' and dd['hp']['ddelta'] == '(+12)',
        '체력 +1 → 생명력 206→218(+12) · 방어력 77→78(+1) %s %s' % (dd['hp'], dd['def']))
    chk(dd['mp']['dnew'] == '56' and dd['mp']['ddelta'] == '(+8)', '지능 +1 → 마나 48 → 56 (+8) %s' % (dd['mp'],))
    chk(dd['crit']['dold'] == '23% / 180%' and dd['crit']['dnew'] == '23.5% / 181%' and dd['crit']['ddelta'] == '(+0.5% / +1%)' and dd['crit']['newColor'] == GREEN,
        '민첩 +1 → 치명타 23%%/180%% → 23.5%%/181%% (+0.5%% / +1%%) %s' % (dd['crit'],))
    chk(dd['aspd']['dold'] == '100%' and dd['aspd']['dnew'] == '101%' and dd['aspd']['ddelta'] == '(+1%)' and dd['dodge']['dnew'] == '0.4%' and dd['dodge']['ddelta'] == '(+0.4%)',
        '민첩 +1 → 공격 속도 101%% (+1%%) · 회피 0.4%% (+0.4%%) %s %s' % (dd['aspd'], dd['dodge']))
    chk(all(r['newColor'] == GREEN for r in s2['derived'] if r['dnew']) and s2['unspentShown'] == '2' and s2['statRows'][0]['next'] == '→ 6' and s2['statRows'][3]['next'] == '→ 6', '미리보기 전부 초록색 · 잔여 2점 표시')
    clips = [(r['k'], r['wrapClip']) for r in s2['derived'] if r['wrapClip'] and r['wrapClip']['sw'] > r['wrapClip']['cw'] + 1]
    d['previewClip'] = clips
    chk(not clips, '미리보기 텍스트가 능력치 행 밖으로 넘치지 않음(옆 열 겹침 0) %s' % (clips,))
    # 미리보기 단계 캡처
    d['previewShot'] = shot(pg, 'act1-char-window-v3-%s-preview.png' % tag)
    # [-] 힘 1점 되돌리기
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="str"] .cw-pm--minus')
    pg.wait_for_timeout(200)
    s3 = pg.evaluate(STRUCT_JS)
    chk(s3['statRows'][0]['next'] is None and s3['statRows'][0]['val'] == '5' and [r for r in s3['derived'] if r['k'] == 'atk'][0]['dnew'] is None and s3['unspentShown'] == '3',
        '[-] 힘 되돌리기 → 미리보기 취소(5 · 공격력 원복) %s' % (s3['statRows'][0],))
    # [취소] → 전부 원복
    click_sel(pg, '#cwCancel')
    pg.wait_for_timeout(250)
    s4 = pg.evaluate(STRUCT_JS)
    chk(s4['unspentShown'] == '6' and s4['confirm']['disabled'] and s4['cancel']['disabled'] and all(r['dnew'] is None and r['dv'] is not None for r in s4['derived']) and all(r['next'] is None and r['val'] == '5' for r in s4['statRows']),
        '[취소] → 포인트 6 복귀 · 미리보기 0 · 능력치 원복')
    chk('취소' in s4['notice'], '[취소] 안내 문구 %r' % (s4['notice'],))
    # 다시 힘+1 · 체력+1 → [확정] → 영구 반영
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="str"] .cw-pm--plus')
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="vit"] .cw-pm--plus')
    pg.wait_for_timeout(200)
    pre_apply = pg.evaluate("() => ({ st: window.Act1Wired.stats.getState().stats, un: window.Act1Wired.stats.getState().unspentPoints, atk: window.A1.S.atk, maxHp: window.A1.S.maxHp, def: window.A1.S.def, hp: window.A1.S.hp })")
    click_sel(pg, '#cwConfirm')
    pg.wait_for_timeout(400)
    s5 = pg.evaluate(STRUCT_JS)
    post_apply = pg.evaluate("() => ({ st: window.Act1Wired.stats.getState().stats, un: window.Act1Wired.stats.getState().unspentPoints, atk: window.A1.S.atk, maxHp: window.A1.S.maxHp, def: window.A1.S.def, sheet: window.A1.S.sheet ? { atk: window.A1.S.sheet.attackPower, def: window.A1.S.sheet.defense, hp: window.A1.S.sheet.maxHp, crit: window.A1.S.sheet.critChancePct } : null, save: !!localStorage.getItem('darksalt_act1.auto.save_envelope_v1') })")
    d['apply'] = {'pre': pre_apply, 'post': post_apply}
    chk(post_apply['st']['str'] == 6 and post_apply['st']['vit'] == 6 and post_apply['un'] == 4 and abs(post_apply['atk'] - (pre_apply['atk'] + 2)) < 1e-6 and post_apply['def'] == pre_apply['def'] + 1 and post_apply['maxHp'] == pre_apply['maxHp'] + 12,
        '[확정] → 힘 6 · 체력 6 · 잔여 4 · 공격력 +2 · 방어력 +1 · 생명력 +12 영구 반영 %s → %s' % (pre_apply, post_apply))
    chk(s5['statRows'][0]['val'] == '6' and s5['statRows'][3]['val'] == '6' and s5['unspentShown'] == '4' and s5['confirm']['disabled'] and s5['cancel']['disabled'] and all(r['dnew'] is None for r in s5['derived']) and '확정' in s5['notice'],
        '[확정] 후 DOM — 6/6 · 잔여 4 · 미리보기 0 · 안내 %r' % (s5['notice'],))
    chk(s5['derived'][0]['text'] == '106.2' and s5['derived'][1]['text'] == '78' and s5['derived'][2]['text'] == '218', '확정 후 수치 공격력 106.2 · 방어 78 · 생명 218 %s' % ([r['text'] for r in s5['derived']],))
    chk(post_apply['save'] is True, '[확정] 자동 저장 기록 존재')
    # 남은 4점 전부 소모 → [+] 비활성 확인
    for _ in range(4):
        click_sel(pg, '#cwStatList .cw-statrow[data-stat="vit"] .cw-pm--plus')
        pg.wait_for_timeout(80)
    pg.wait_for_timeout(200)
    s6 = pg.evaluate(STRUCT_JS)
    chk(s6['unspentShown'] == '0' and all(r['plus']['disabled'] for r in s6['statRows']) and not s6['confirm']['disabled'], '잔여 0점 → [+] 전부 비활성 · 확정 대기 %s' % ([r['plus']['disabled'] for r in s6['statRows']],))
    click_sel(pg, '#cwCancel')
    pg.wait_for_timeout(200)

    # ── G. 칭호 선택 팝업 — 해금된 칭호 자유 선택 · 효과 미리보기 · [착용/해제] ──
    stage('G title popup')
    pg.evaluate("() => { try { window.Act1HudBridge.unlockTitle('dog_hunter'); window.Act1HudBridge.unlockTitle('lantern_lighter'); } catch (e) {} window.Act1CharWindow.refresh(); }")
    pg.wait_for_timeout(250)
    click_sel(pg, '#cwTitleBtn', scroll=False)
    pg.wait_for_timeout(300)
    t0s = pg.evaluate(STRUCT_JS)
    tp = t0s['titlePop']
    d['titlePop'] = tp
    chk(not tp['hidden'] and t0s['titleBtn']['expanded'] == 'true', '칭호 버튼 클릭 → 선택 팝업 열림')
    chk(tp['count'] == '해금 2 / 8' and len(tp['rows']) == 9, '칭호 8종 + 없음 행 · 해금 2/8 %s / %d' % (tp['count'], len(tp['rows'])))
    rmap = {r['title']: r for r in tp['rows']}
    chk(rmap['__none__']['btn']['text'] == '해제' and rmap['__none__']['equipped'] is True, '현재 칭호 없음(장착 중) %s' % (rmap['__none__']['btn'],))
    chk(rmap['dog_hunter']['unlocked'] and rmap['dog_hunter']['btn']['text'] == '착용' and rmap['dog_hunter']['btn']['act'] == 'equip' and '야수형 적에게 주는 피해 +5%' in rmap['dog_hunter']['passive'] and '들개 10마리' in rmap['dog_hunter']['cond'],
        '해금 칭호 행 — 효과 미리보기 + [착용] + 조건 %s' % (rmap['dog_hunter'],))
    chk((not rmap['dawn_knight']['unlocked']) and rmap['dawn_knight']['btn']['text'] == '잠김' and rmap['dawn_knight']['btn']['disabled'] and '여명의 유품' in rmap['dawn_knight']['cond'],
        '잠긴 칭호 행 — 잠김 비활성 + 조건 안내 %s' % (rmap['dawn_knight'],))
    # 팝업 화면 안 배치
    pf = t0s['frame']; pr = tp['rect']
    chk(pr['l'] >= pf['l'] - 1 and pr['r'] <= pf['r'] + 1 and pr['t'] >= pf['t'] - 1 and pr['b'] <= pf['b'] + 1, '칭호 팝업이 창 프레임 안 pr %s frame %s' % (pr, pf))
    # 해금 칭호 [착용] 실제 클릭
    click_sel(pg, '#cwTitleList .cw-tp-row[data-title="dog_hunter"] .cw-tp-btn')
    pg.wait_for_timeout(350)
    t1s = pg.evaluate(STRUCT_JS)
    d['titleEquip'] = {'titleName': t1s['titleName'], 'notice': t1s['notice'], 'rows': {r['title']: r for r in t1s['titlePop']['rows']}['dog_hunter']}
    chk(t1s['titleName'] == '들개 사냥꾼' and '칭호 장착' in t1s['notice'] and {r['title']: r for r in t1s['titlePop']['rows']}['dog_hunter']['equipped'] is True and {r['title']: r for r in t1s['titlePop']['rows']}['dog_hunter']['btn']['text'] == '해제',
        '해금 칭호 [착용] → 칭호: 들개 사냥꾼 · [해제] 전환 %s' % (d['titleEquip'],))
    d['titlePopShot'] = shot(pg, 'act1-char-window-v3-title-pop%s.png' % ('-mobile' if mobile else ''))
    # [해제] → 없음
    click_sel(pg, '#cwTitleList .cw-tp-row[data-title="dog_hunter"] .cw-tp-btn')
    pg.wait_for_timeout(300)
    t2s = pg.evaluate(STRUCT_JS)
    chk(t2s['titleName'] == '없음' and '해제' in t2s['notice'], '[해제] → 칭호: 없음 %r' % (t2s['titleName'],))
    # 최종 캡처용으로 다시 착용 + 팝업 닫기
    click_sel(pg, '#cwTitleList .cw-tp-row[data-title="dog_hunter"] .cw-tp-btn')
    pg.wait_for_timeout(250)
    click_sel(pg, '#cwTitlePopClose', scroll=False)
    pg.wait_for_timeout(250)

    # ── H. 최종 캡처 (장비 + 칭호 + 초록색 미리보기) ──
    stage('H final capture')
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="str"] .cw-pm--plus')
    click_sel(pg, '#cwStatList .cw-statrow[data-stat="vit"] .cw-pm--plus')
    pg.wait_for_timeout(250)
    pg.evaluate("() => { const A = window.Act1CharWindow; A.setYaw(0.42); for (let i = 0; i < 3; i++) A.stepOnce(0.016); }")
    pg.wait_for_timeout(200)
    stf = pg.evaluate(STRUCT_JS)
    d['final'] = {'derived': [(r['k'], r['text'], r['newColor']) for r in stf['derived']], 'titleName': stf['titleName'], 'notice': stf['notice']}
    chk(stf['titlePop']['hidden'] and stf['titleName'] == '들개 사냥꾼' and all(r['newColor'] == GREEN for r in stf['derived'] if r['dnew']), '최종 상태 — 칭호 표시 · 초록색 미리보기')
    livef = pg.evaluate("() => { const i = window.Act1CharWindow.info(); const m = document.querySelector('#a1CharWin .cw-hero-msg'); return { live: document.querySelector('#a1CharWin .cw-hero').classList.contains('is-live'), msgDisp: m ? getComputedStyle(m).display : null, head: i.head, rigHead: !!(i.rig && i.rig.grip && i.rig.grip.headAttached) }; }")
    d['finalLive'] = livef
    chk(livef['live'] is True and livef['msgDisp'] == 'none' and livef['head']['visibleMeshes'] > 0, '최종 캡처 — 로딩 문구 숨김(is-live) · 머리 메시 표시 %s' % (livef,))
    clipf = [(r['k'], r['wrapClip']) for r in stf['derived'] if r['wrapClip'] and r['wrapClip']['sw'] > r['wrapClip']['cw'] + 1]
    d['finalClip'] = clipf
    chk(not clipf, '최종 캡처 — 미리보기 텍스트 넘침 0 %s' % (clipf,))
    pg.wait_for_timeout(120)
    d['finalShot'] = shot(pg, 'act1-char-window-v3-%s.png' % tag)
    chk(os.path.exists(d['finalShot']) and os.path.getsize(d['finalShot']) > 20000, '최종 캡처 저장 %s' % d['finalShot'])
    pg.evaluate("() => { try { window.Act1CharWindow.pause3D(); } catch (e) {} }")
    click_sel(pg, '#cwCancel')
    pg.wait_for_timeout(200)

    # ── I. 닫기(Esc) · 다시 열기 · 가방 통합 ──
    stage('I close / integrate')
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(300)
    closed = pg.evaluate("() => ({ open: window.Act1CharWindow.state().open, flag: window.A1.charWinOpen, hidden: document.getElementById('a1CharWin').classList.contains('a1-hidden'), info: window.Act1CharWindow.info().running })")
    d['closed'] = closed
    chk(closed['open'] is False and closed['flag'] is False and closed['hidden'] and closed['info'] is False, 'Esc → 닫힘 · charWinOpen false · 3D 루프 정지 %s' % (closed,))
    # 게임 루프가 다시 도는지 (한 프레임 진행)
    pg.wait_for_timeout(300)
    # 다시 열기 → 가방 호출 시 캐릭터 창이 닫히고 가방이 열림 (통합)
    click_sel(pg, '#a1MenuRank')
    pg.wait_for_timeout(350)
    pg.evaluate("() => { try { window.Act1CharWindow.pause3D(); } catch (e) {} }")
    chk(pg.evaluate("() => window.Act1CharWindow.state().open === true && window.A1.charWinOpen === true"), '투구 메달리온 다시 클릭 → 재오픈')
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(400)
    integ = pg.evaluate("() => ({ charOpen: window.Act1CharWindow.state().open, charFlag: !!window.A1.charWinOpen, bagOpen: !!window.A1.bagOpen, bagHidden: document.getElementById('a1Bag').classList.contains('a1-hidden') })")
    d['bagIntegrate'] = integ
    chk(integ['charOpen'] is False and integ['charFlag'] is False and integ['bagOpen'] is True and integ['bagHidden'] is False, '가방 열기 → 캐릭터 창 자동 닫힘 + 가방 표시 %s' % (integ,))
    pg.evaluate("() => window.A1.closeBag()")
    pg.wait_for_timeout(250)

    # 캐릭터 창이 열린 동안 이동·공격 입력 잠금
    click_sel(pg, '#a1MenuRank')
    pg.wait_for_timeout(350)
    pg.evaluate("() => { try { window.Act1CharWindow.pause3D(); } catch (e) {} }")
    before = pg.evaluate("() => ({ x: window.A1.player.x, z: window.A1.player.z, atk: window.A1.attackStats ? window.A1.attackStats().attempts : -1 })")
    pg.keyboard.down('KeyW'); pg.wait_for_timeout(450); pg.keyboard.up('KeyW')
    pg.keyboard.press('Space'); pg.wait_for_timeout(150)
    after = pg.evaluate("() => ({ x: window.A1.player.x, z: window.A1.player.z, atk: window.A1.attackStats ? window.A1.attackStats().attempts : -1 })")
    d['inputLock'] = {'before': before, 'after': after}
    chk(abs(after['x'] - before['x']) < 1e-6 and abs(after['z'] - before['z']) < 1e-6 and after['atk'] == before['atk'], '캐릭터 창 열린 동안 이동·공격 입력 잠금 %s → %s' % (before, after))
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(200)

    d['errors'] = errs[:8]
    if errs: fails.append('[%s] 콘솔/페이지 오류 %s' % (tag, errs[:4]))
    out[tag] = d
    ctx.close(); br.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=REPO)
    args = ap.parse_args()
    static_scan()
    srv, port = start_server(args.root)
    base = 'http://127.0.0.1:%d' % port
    fails = []; out = {}
    side = os.environ.get('CW_SIDE', '').strip()
    phase = os.environ.get('CW_PHASE', 'all').strip() or 'all'
    prev = {}
    if (side or phase != 'all') and os.path.exists(PROBE_JSON):
        try: prev = json.load(open(PROBE_JSON, encoding='utf-8'))
        except Exception: prev = {}
    t0 = time.time()
    with sync_playwright() as pw:
        if side in ('', 'desktop'):
            run_side(pw, base, False, fails, out)
        if side in ('', 'mobile'):
            run_side(pw, base, True, fails, out)
    srv.shutdown()
    if side or phase != 'all':
        merged = dict(prev)
        fails_by = dict(prev.get('failsBy', {}))
        for k, v in out.items():
            if isinstance(v, dict) and isinstance(merged.get(k), dict):
                mm2 = dict(merged[k]); mm2.update(v); merged[k] = mm2
            else:
                merged[k] = v
        tag_key = (side or 'all') + ':' + phase
        fails_by[tag_key] = fails
        fails = [f for vals in fails_by.values() for f in vals]
        out = merged
        out['failsBy'] = fails_by
    out['fails'] = fails; out['pass'] = (len(fails) == 0); out['elapsed'] = round(time.time() - t0, 1)
    # 병합 모드 — 이전 실행(다른 단계)의 결과를 (단계, 이름) 키로 합친다
    merged_res = {}
    for r in (out.get('results') or []) + RESULTS:
        merged_res[(r.get('phase', 'all'), r.get('name', ''))] = r
    out['results'] = list(merged_res.values())
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('elapsed %.1fs' % (time.time() - t0))
    if fails:
        print('❌ CHAR WINDOW v3 FAIL %d건' % len(fails))
        for x in fails: print('  -', x)
        raise SystemExit(1)
    print('✅ CHAR WINDOW v3 PASS — #74 투구 메달리온 오픈 · 11칸 · 3D 360° 회전 · 칭호 · 스탯 미리보기/확정/취소 · 단일 전투 공식')
    print('   probe:', PROBE_JSON)


if __name__ == '__main__':
    main()
