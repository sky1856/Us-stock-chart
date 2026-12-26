#!/usr/bin/env python3
"""act1.html 본편 — ⚔️ 타격감 5대 공식 + 1막 3단계 해금(등불=필살기) + 🌀 디아블로 귀환 포탈 실연결 캡처·검증.

  python3 qa/capture_act1_hitfeel_ult_portal.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-hitfeel-ult-desktop.png    1440×900 — 12시 필살기 100% 발광 + 등불 심판의 낙하(치명타/필살기 데미지 팝업 + 화이트 플래시 + 스파크/빛기둥)
  act1-lantern-unlock.png         1440×900 — 초코여신 13.5초 강림 시네마 직후 《여신의 등불》 1단계 하사 & 12시 필살기 점화·해금
  act1-portal-live.png            1440×900 — 고향 마을 광장 본편 안에 실제로 열린 디아블로 스타일 귀환 포탈(+한글 명패)
  act1-portal-field.png           (보조) 동쪽 초원 사냥터 — 「고향 마을 귀환 포탈」
  act1-ult-cast-desktop.png       (보조) 12시 필살기 《등불 심판의 낙하》 발동 순간
  act1-skillbook-popup.png        (보조) 촌장님 「아버지의 기본 기술서」 수령 팝업
  act1-bag-relic.png              (보조) 가방 — 《여신의 등불》 신화 프레임 전용 성물
  act1-hitfeel-ult-mobile.png     (보조) 844×390 노치 — 12시 필살기 100% 발광 · 겹침/이탈 0
  /workspace/work/act1_hitfeel_ult_probe.json  실측 프로브

검증:
  A) 1막 3단계 스토리 ↔ 스킬 해금 — ① 침대 기상~유품 무기 → 큰 원(기본 공격) 활성화
     ② 촌장집: 편지 → 「아버지가 너에게 남긴 마지막 기술서다」 기본 기술서 → 9시 주력 스킬 해금·등록 (전: 잠금 실루엣 + 안내)
     ③ 광장 성소: 13.5초 강림 시네마 → 《여신의 등불》1단계(꺼져가는 불씨, relic-lantern-stage1.png) → 12시 필살기 점화·해금 (전: 잠금 실루엣)
     · 가방 연계: 전용 성물 칸(신화 프레임 · relic:goddess_lantern · 부위 필터 '성물')
  B) 타격감 5대 공식 — 히트스톱 30/55/90ms · 방향성 쉐이크 · 줌 펀치 · 화이트 플래시 80ms · 스파크 · 슬래시 잔상
     · 데미지 팝업 일반/치명타/필살기 · SFX 레이어링 기록 · 등불 불씨 0→100% → 12시 버튼 금빛/진홍빛 발광 → 탭 시 《등불 심판의 낙하》 + 게이지 소모
  C) PR #821 귀환 포탈 — 탐험 퀵슬롯(4번칸) · P 키 → 주인공 앞 푸른 차원 균열(portal.open())
     → 진입(isPlayerInside)/버튼 → 마을 광장 귀환(0, 4.2) ↔ 직전 사냥터 왕복 · 재소환 시 이전 포탈 소멸 · 한글 툴팁
  D) 모바일 844×390 노치(59/59/21) — HUD 겹침/이탈 0 · 12시 발광 버튼 안전영역 안 · 잠금 실루엣
"""
import functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-hitfeel')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTCH_L, NOTCH_R, NOTCH_B = 59, 59, 21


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


def results_add(results, name, ok, detail):
    results.append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail))


def apply_notch(pg):
    pg.evaluate("""([l, r, b]) => {
      const rs = document.documentElement.style;
      rs.setProperty('--safe-left', l + 'px'); rs.setProperty('--safe-right', r + 'px');
      rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', b + 'px');
      window.dispatchEvent(new Event('resize'));
    }""", [NOTCH_L, NOTCH_R, NOTCH_B])


def skip_wake(pg):
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=15000)
    pg.wait_for_timeout(250)


def boot_and_village(pg, base, query, vw, vh, log):
    """오두막 침대 기상 → 천 3종 → 상자 회상(Skip) → 유품 수령 → 문 → 마을."""
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/act1.html' + query, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
    pg.wait_for_timeout(600)
    # ① 침대 기상 직후 (유품 수령 전) — 모든 스킬 잠금 실루엣
    log['cabin_pre_wake'] = pg.evaluate("""() => ({
      unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)),
      atkLocked: document.getElementById('tAtk').classList.contains('is-locked'),
      s1Locked: document.getElementById('hv3-tSkill1').classList.contains('is-locked'),
      ultLocked: document.getElementById('hv3-tSkill3').classList.contains('is-locked'),
      s1Aria: document.getElementById('hv3-tSkill1').getAttribute('aria-label'),
      ultAria: document.getElementById('hv3-tSkill3').getAttribute('aria-label'),
      equippedCloth: Object.keys(window.A1.S.equipped).filter(k => window.A1.S.equipped[k]),
      hudHidden: !!document.body.classList.contains('a1-wake-cine')
    })""")
    skip_wake(pg)
    log['cabin_post_wake'] = pg.evaluate("""() => ({
      unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)),
      atkLocked: document.getElementById('tAtk').classList.contains('is-locked'),
      weapon: !!window.A1.S.equipped.weapon
    })""")
    # ② 상자 클로즈업 → 20초 아버지 회상(Skip) → 상자 앞 복귀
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
    pg.wait_for_timeout(200)
    log['heirloom_popup_open'] = pg.evaluate("() => ({ pop: !document.getElementById('a1ItemPop').classList.contains('a1-hidden'), name: document.getElementById('popName').textContent, unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)) })")
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=8000)
    pg.wait_for_timeout(350)
    log['after_heirloom'] = pg.evaluate("""() => ({
      unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)),
      atkLocked: document.getElementById('tAtk').classList.contains('is-locked'),
      weapon: (window.A1.equipmentSnapshot().weapon || {}).name || null,
      heirloomStage: window.A1.S.heirloom && window.A1.S.heirloom.stage || null,
      s1Locked: document.getElementById('hv3-tSkill1').classList.contains('is-locked'),
      ultLocked: document.getElementById('hv3-tSkill3').classList.contains('is-locked')
    })""")
    pg.wait_for_function("() => window.A1.debugState().cabin.chestOpen > 0.85", timeout=30000)
    pg.wait_for_timeout(250)
    # 문 → 마을
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(500)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=20000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready && v.stats && v.stats.npcs); }", timeout=120000, polling=300)


def skip_goddess_cinema(pg, timeout_first=4000, timeout_play=6000):
    """여신 강림 시네마가 떠 있으면 Skip → 페이드아웃까지."""
    try:
        pg.wait_for_function("() => { const g = window.A1.goddessShrine(); const o = document.getElementById('a1FlashVideo'); return g.active === true && !!o && !o.classList.contains('a1-hidden'); }", timeout=timeout_first, polling=100)
    except Exception:
        return False
    try:
        pg.wait_for_function("() => { const v = document.getElementById('a1FlashVideoEl'); return !!v && v.currentTime > 0.05; }", timeout=timeout_play, polling=100)
    except Exception:
        pass
    pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    try:
        pg.wait_for_function("() => window.A1.goddessShrine().active === false && document.getElementById('a1FlashVideo').classList.contains('a1-hidden')", timeout=12000, polling=100)
    except Exception:
        pass
    return True


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(os.path.dirname(ROOT))
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    results = []; probe = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)

        # ════════════════════════════════════════════════════════════════════
        # 1) 데스크톱 1440×900 — 스토리 해금 3단계 → 가방 성물 → 타격감 → 필살기 → 포탈
        # ════════════════════════════════════════════════════════════════════
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:400]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:260]) if m.type == 'error' else None)
        pg.on('requestfailed', lambda r: None if ('goddess-descent.mp4' in r.url and 'ABORT' in ((r.failure or '').upper())) else errs.append('reqfail:' + r.url[-90:] + ' ' + (r.failure or '')))
        log = {}
        boot_and_village(pg, base, '?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', 1440, 900, log)
        probe['story_log'] = log

        pre = log['cabin_pre_wake']; post = log['cabin_post_wake']; hei = log['heirloom_popup_open']; aft = log['after_heirloom']
        results_add(results, 'story-1-cabin-wake-locks', (pre['unlocked'] == {'attack': False, 'skillBook': False, 'ult': False} and pre['atkLocked'] and pre['s1Locked'] and pre['ultLocked'] and sorted(pre['equippedCloth']) == ['armor', 'boots', 'pants'] and pre['hudHidden'] is True), json.dumps(pre, ensure_ascii=False))
        results_add(results, 'story-1-wake-unlocks-nothing', (post['unlocked'] == {'attack': False, 'skillBook': False, 'ult': False} and post['atkLocked'] and post['weapon'] is False), json.dumps(post, ensure_ascii=False))
        results_add(results, 'story-1-heirloom-weapon-auto-equip', (hei['pop'] and hei['unlocked']['attack'] is False and aft['unlocked']['attack'] is True and aft['atkLocked'] is False and aft['weapon'] == '녹슨 아버지의 쇠검' and aft['heirloomStage'] == 1 and aft['s1Locked'] and aft['ultLocked']), 'heirloom=%s · after=%s' % (json.dumps(hei, ensure_ascii=False), json.dumps(aft, ensure_ascii=False)))

        # ── ② 촌장집: 편지 → 「아버지가 너에게 남긴 마지막 기술서다」 → 기본 기술서 → 9시 주력 스킬 해금
        pg.evaluate("() => { window.A1.warp(2.0, -11.0); }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.enterChiefNow()")
        pg.wait_for_function("() => window.A1.mode === 'chief'", timeout=8000)
        pg.wait_for_timeout(500)
        pg.evaluate("() => { window.A1.warp(0.62, -1.0); }")
        pg.wait_for_timeout(300)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => !document.getElementById('a1LetterPop').classList.contains('a1-hidden')", timeout=6000)
        letter_txt = pg.evaluate("() => document.getElementById('letterDesc').textContent.slice(0, 40)")
        pg.evaluate("() => document.getElementById('letterOk').click()")
        pg.wait_for_function("() => !document.getElementById('a1SkillBookPop').classList.contains('a1-hidden')", timeout=6000)
        pg.wait_for_timeout(250)
        sb = pg.evaluate("""() => ({
          open: !document.getElementById('a1SkillBookPop').classList.contains('a1-hidden'),
          name: document.getElementById('skillBookName').textContent,
          tier: document.getElementById('skillBookTier').textContent,
          desc: document.getElementById('skillBookDesc').textContent,
          unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)),
          s1Locked: document.getElementById('hv3-tSkill1').classList.contains('is-locked'),
          s1Aria: document.getElementById('hv3-tSkill1').getAttribute('aria-label'),
          title: document.querySelector('#a1SkillBookPop .rarity').textContent.replace(/\\s+/g, ' ').trim()
        })""")
        probe['skillbook_popup'] = sb
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-skillbook-popup.png'), timeout=120000)
        results_add(results, 'story-2-chief-skillbook-popup', (sb['open'] and '아버지의 기본 기술서' in sb['name'] and '9시 주력 스킬' in sb['tier'] and '아버지가 너에게 남긴 마지막 기술서다' in sb['desc'] and sb['unlocked']['skillBook'] is False and sb['s1Locked'] is True and '기본 기술서' in sb['title']), 'name=%s · tier=%s · desc=%s' % (sb['name'], sb['tier'], sb['desc'][:70]))
        pg.evaluate("() => document.getElementById('skillBookOk').click()")
        pg.wait_for_function("() => window.A1.S.unlocked.skillBook === true", timeout=6000)
        pg.wait_for_timeout(300)
        sb2 = pg.evaluate("""() => ({
          open: !document.getElementById('a1SkillBookPop').classList.contains('a1-hidden'),
          unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)),
          s1Locked: document.getElementById('hv3-tSkill1').classList.contains('is-locked'),
          skills: window.A1.debugState().story.skills,
          toasts: Array.from(document.querySelectorAll('#a1Toast .a1-toast')).map(n => n.textContent.replace(/\\s+/g, ' ').trim()),
          ultLocked: document.getElementById('hv3-tSkill3').classList.contains('is-locked'),
          letterReceived: window.A1.debugState().letter.received
        })""")
        probe['skillbook_received'] = sb2
        results_add(results, 'story-2-skillbook-unlocks-9oclock', (sb2['open'] is False and sb2['unlocked']['skillBook'] is True and sb2['s1Locked'] is False and sb2['letterReceived'] is True and sb2['ultLocked'] is True and any('9시 주력 스킬' in t and '해금' in t for t in sb2['toasts'])), json.dumps(sb2, ensure_ascii=False))
        # 촌장집 밖으로
        pg.evaluate("() => window.A1.enterChiefNow()")
        pg.wait_for_function("() => window.A1.mode === 'outdoor'", timeout=8000)
        pg.wait_for_timeout(400)

        # ── ③ 광장 성소: 13.5초 강림 시네마 → 《여신의 등불》 1단계 → 12시 필살기 점화·해금
        pg.evaluate("() => { window.A1.warp(4.0, 1.6); }")
        played = skip_goddess_cinema(pg, timeout_first=12000, timeout_play=8000)
        try:
            pg.wait_for_function("() => !document.getElementById('a1RelicPop').classList.contains('a1-hidden')", timeout=15000)
        except Exception:
            pass
        pg.wait_for_timeout(350)
        rl = pg.evaluate("""() => {
          const img = document.getElementById('relicIcon');
          const ult = document.getElementById('hv3-tSkill3');
          return {
            cinemaPlayed: !!window.__qa_cinema, popOpen: !document.getElementById('a1RelicPop').classList.contains('a1-hidden'),
            name: document.getElementById('relicName').textContent, tier: document.getElementById('relicTier').textContent,
            desc: document.getElementById('relicDesc').textContent.slice(0, 60),
            iconSrc: img && img.getAttribute('src'), iconOk: !!(img && img.complete && img.naturalWidth > 0), iconNw: img ? img.naturalWidth : 0,
            unlocked: JSON.parse(JSON.stringify(window.A1.S.unlocked)), relic: window.A1.relicState(),
            ultCls: ult.className, ultLocked: ult.classList.contains('is-locked'), ultThr: (ult.querySelector('.hv3-cbtn__thr--ult') || {}).getAttribute ? ult.querySelector('.hv3-cbtn__thr--ult').getAttribute('data-val') : null,
            toasts: Array.from(document.querySelectorAll('#a1Toast .a1-toast')).map(n => n.textContent.replace(/\\s+/g, ' ').trim()),
            blessings: window.A1.goddessShrine().blessings, descents: window.A1.goddessShrine().descents
          };
        }""")
        probe['lantern_unlock'] = rl
        # 캡처 정리 — 직전 토스트 3개(강림·축복·서브퀘스트)는 rl['toasts'] 에 기록돼 있고, 그림은 《여신의 등불》 점화 토스트만 남긴다
        pg.evaluate("() => { Array.from(document.querySelectorAll('#a1Toast .a1-toast')).forEach(n => { if (n.textContent.indexOf('여신의 등불') < 0) n.remove(); }); }")
        pg.wait_for_timeout(120)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-lantern-unlock.png'), timeout=120000)
        results_add(results, 'story-3-goddess-lantern-unlock', (rl['popOpen'] and rl['name'] == '여신의 등불' and '꺼져가는 불씨' in rl['tier'] and rl['iconOk'] and rl['iconNw'] == 256 and 'relic-lantern-stage1.png' in (rl['iconSrc'] or '') and rl['unlocked']['ult'] is True and rl['relic']['owned'] is True and rl['ultLocked'] is False and ('hv3-cbtn--ult' in rl['ultCls']) and rl['ultThr'] == '0%' and any('여신의 등불' in t and '점화' in t for t in rl['toasts'])), 'pop=%s tier=%s icon=%s(%s) unlocked=%s ultCls=%s thr=%s toasts=%s' % (rl['popOpen'], rl['tier'], rl['iconSrc'], rl['iconNw'], rl['unlocked'], rl['ultCls'], rl['ultThr'], rl['toasts']))
        pg.evaluate("() => document.getElementById('relicOk').click()")
        pg.wait_for_function("() => document.getElementById('a1RelicPop').classList.contains('a1-hidden')", timeout=5000)
        pg.wait_for_timeout(250)

        # ── 가방 연계: 《여신의 등불》 전용 성물(신화 프레임)
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(900)
        bag = pg.evaluate("""() => {
          const st = window.A1.bagState();
          const cell = Array.from(document.querySelectorAll('#bagGrid .gcell')).find(c => c.getAttribute('data-key') === 'relic:goddess_lantern');
          if (cell) cell.click();
          const det = document.getElementById('bagDetail');
          const img = cell ? cell.querySelector('img.gico') : null;
          return {
            items: st.items, rarities: st.rarities, equipped: st.equipped,
            slotsLen: document.querySelectorAll('#bagSlots .gslot').length,
            cellCls: cell ? cell.className : null, cellGlb: cell ? cell.getAttribute('data-glb') : null,
            imgOk: !!(img && img.complete && img.naturalWidth > 0), imgNw: img ? img.naturalWidth : 0,
            filtersSlot: Array.from(document.querySelectorAll('#bagSlotFilters .fchip')).map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
            detail: det ? det.innerText.replace(/\\s+/g, ' ').trim().slice(0, 420) : '', tipCls: document.getElementById('bagTipFrame').className,
            detailImg: !!(det && det.querySelector('img.gico') && det.querySelector('img.gico').naturalWidth > 0)
          };
        }""")
        probe['bag_relic'] = bag
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-bag-relic.png'), timeout=120000)
        results_add(results, 'bag-relic-mythic-slot', (bag['cellCls'] and 'r-mythic' in bag['cellCls'] and bag['cellGlb'] == 'relic-lantern-stage1' and bag['imgOk'] and bag['imgNw'] == 256 and any(f.startswith('성물') for f in bag['filtersSlot']) and '여신의 등불' in bag['detail'] and '신화' in bag['detail'] and '성물' in bag['detail'] and 't-mythic' in bag['tipCls'] and bag['slotsLen'] == 12), 'cell=%s glb=%s img=%s(%s) filters=%s tips=%s · detail=%s' % (bag['cellCls'], bag['cellGlb'], bag['imgOk'], bag['imgNw'], bag['filtersSlot'][-2:], bag['tipCls'], bag['detail'][:110]))
        pg.evaluate("() => window.A1.closeBag()")
        pg.wait_for_timeout(300)

        # ── 타격감 5대 공식: 동쪽 초원에서 몹 2마리 소환(HP 5000으로 강화해 한 방에 죽지 않게)
        pg.evaluate("() => { window.A1.warp(21.0, 2.0); }")
        pg.wait_for_timeout(500)
        spawn = pg.evaluate("""() => {
          const p = window.A1.player; p.yaw = Math.PI / 2;   // +X (동쪽)
          const a = window.A1.spawnMob('dog', p.x + 1.9, p.z);
          const b = window.A1.spawnMob('dog', p.x + 2.6, p.z + 0.5);
          if (a) { a.maxHp = 4000; a.hp = 4000; }
          if (b) { b.maxHp = 4000; b.hp = 4000; }
          window.__qaMobs = [a, b];
          window.__qaCritOld = window.A1.S.crit; window.A1.S.crit = 0;
          window.__qaGauge = window.A1.S.ultGauge;
          return { spawned: [!!a, !!b], critOld: window.__qaCritOld, gauge: window.__qaGauge, pos: { x: p.x, z: p.z } };
        }""")
        probe['spawn'] = spawn
        results_add(results, 'hitfeel-mobs-spawned', spawn['spawned'] == [True, True], json.dumps(spawn, ensure_ascii=False))
        pg.wait_for_timeout(300)

        # ① 평타(비치명) — 히트스톱 30ms · 화이트 플래시 80ms · 스파크 · 팝업 'normal'
        before = pg.evaluate("() => { const h = window.A1.hitfeelState(); return { hits: h.hits, fx: h.fxActive, shake: h.shake.count, sfx: h.sfx.total }; }")
        pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('light'); }")
        pg.wait_for_function("(n) => window.A1.hitfeelState().hits > n", arg=before['hits'], timeout=8000, polling=50)
        hl = pg.evaluate("""() => { const h = window.A1.hitfeelState(); const m = window.__qaMobs.find(x => x.hp < x.maxHp) || window.__qaMobs[0]; return { lastHit: h.lastHit, hitstop: h.hitstop, flashT: m.flashT || 0, flashes: h.flashes, fx: h.fxActive, shake: h.shake, sfx: h.sfx.last, counts: h.sfx.counts }; }""")
        pg.wait_for_timeout(500)
        probe['light_hit'] = hl
        results_add(results, 'hitfeel-light-hitstop-30ms-flash80', (hl['lastHit']['kind'] == 'light' and hl['lastHit']['crit'] is False and hl['lastHit']['hitstopMs'] == 30 and hl['lastHit']['flashMs'] == 80 and hl['hitstop']['light'] == 30 and hl['hitstop']['heavy'] == 55 and hl['hitstop']['crit'] == 90 and hl['hitstop']['ult'] == 90 and hl['flashes'] >= 1 and hl['fx'] >= before['fx'] + 3 and hl['shake']['count'] > 0), json.dumps(hl, ensure_ascii=False)[:420])

        # ② 강공격 — 히트스톱 55ms
        b2 = pg.evaluate("() => window.A1.hitfeelState().hits")
        pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('heavy'); }")
        pg.wait_for_function("(n) => window.A1.hitfeelState().hits > n", arg=b2, timeout=10000, polling=50)
        hv = pg.evaluate("() => { const h = window.A1.hitfeelState(); return { lastHit: h.lastHit, shake: h.shake, counts: h.sfx.counts }; }")
        pg.wait_for_timeout(900)
        probe['heavy_hit'] = hv
        results_add(results, 'hitfeel-heavy-hitstop-55ms', (hv['lastHit']['kind'] == 'heavy' and hv['lastHit']['crit'] is False and hv['lastHit']['hitstopMs'] == 55 and hv['counts'].get('heavy_hit', 0) >= 1), json.dumps(hv, ensure_ascii=False)[:320])

        # ③ 치명타(확률 100%) — 히트스톱 90ms + 'crit' 데미지 팝업 바운스 + 금속 공명 레이어
        b3 = pg.evaluate("() => { window.A1.S.crit = 1; return window.A1.hitfeelState().hits; }")
        pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('light'); }")
        pg.wait_for_function("(n) => window.A1.hitfeelState().hits > n", arg=b3, timeout=8000, polling=50)
        ch = pg.evaluate("() => { const h = window.A1.hitfeelState(); const e = document.querySelector('.a1-dmg.crit'); return { lastHit: h.lastHit, counts: h.sfx.counts, crits: h.crits, dmgEl: e ? e.textContent : null, anim: e ? getComputedStyle(e).animationName : null, fontSize: e ? getComputedStyle(e).fontSize : null }; }")
        pg.wait_for_timeout(500)
        probe['crit_hit'] = ch
        results_add(results, 'hitfeel-crit-hitstop-90ms-popup', (ch['lastHit']['crit'] is True and ch['lastHit']['hitstopMs'] == 90 and ch['counts'].get('crit', 0) >= 1 and ch['dmgEl'] is not None and ch['anim'] == 'a1dmgCrit' and ch['fontSize'] == '24px'), json.dumps(ch, ensure_ascii=False)[:360])
        pg.evaluate("() => { window.A1.S.crit = window.__qaCritOld; }")

        # ④ 등불 불씨 게이지 0 → 100% → 12시 버튼 금빛/진홍빛 발광
        pg.evaluate("() => window.A1.qaSetUltGauge(0)")
        charge_before = pg.evaluate("() => window.A1.S.ultGauge")
        b4 = pg.evaluate("() => window.A1.hitfeelState().hits")
        pg.evaluate("() => { window.A1.aimNearest(); window.A1.pressAttack('light'); }")
        pg.wait_for_function("(n) => window.A1.hitfeelState().hits > n", arg=b4, timeout=8000, polling=50)
        g1 = pg.evaluate("() => ({ gauge: window.A1.S.ultGauge, thr: document.querySelector('#hv3-tSkill3 .hv3-cbtn__thr--ult').getAttribute('data-val'), cls: document.getElementById('hv3-tSkill3').className })")
        pg.wait_for_timeout(500)
        results_add(results, 'ult-gauge-charges-on-hit', (charge_before == 0 and g1['gauge'] > 0 and g1['gauge'] < 100 and g1['thr'] == str(int(round(g1['gauge']))) + '%' and 'is-ult-charging' in g1['cls']), json.dumps(g1, ensure_ascii=False))
        pg.evaluate("() => window.A1.qaSetUltGauge(100)")
        pg.wait_for_timeout(400)
        ready = pg.evaluate("""() => { const e = document.getElementById('hv3-tSkill3'); const cs = getComputedStyle(e); return { cls: e.className, thr: e.querySelector('.hv3-cbtn__thr--ult').getAttribute('data-val'), ultVar: e.style.getPropertyValue('--ult'), anim: cs.animationName, shadow: cs.boxShadow.slice(0, 160), border: cs.borderTopColor, aria: e.getAttribute('aria-label') }; }""")
        probe['ult_ready'] = ready
        results_add(results, 'ult-100-ready-glow', ('is-ult-ready' in ready['cls'] and ready['thr'] == '100%' and ready['ultVar'] == '1.000' and 'hv3UltReady' in ready['anim'] and '발동 가능' in ready['aria']), json.dumps(ready, ensure_ascii=False)[:360])

        # ⑤ 메인 캐처: 12시 필살기 100% 발광 상태에서 치명타 적중 → 치명타 데미지 팝업 + 화이트 플래시 + 스파크
        #    (헤드리스 스크린샷 지연 ~1초 보정 — 이 컷에서만 치명타 팝업 수명·화이트 플래시 길이를 잠시 늘려 담고, 곧바로 원복한다. 실제 값은 80ms · 1.25초)
        pg.evaluate("""() => {
          window.A1.qaSetFlashMs(650);
          window.__qaST = window.setTimeout;
          window.setTimeout = function (fn, ms) { return window.__qaST(fn, ms === 1250 ? 9000 : ms); };
          const st = document.createElement('style'); st.id = 'qaSlowCrit';
          st.textContent = '.a1-dmg.crit{animation-duration:9s !important}';
          document.head.appendChild(st);
        }""")
        hero = pg.evaluate("""async () => {
          window.A1.S.crit = 1;
          window.A1.aimNearest();
          window.A1.pressAttack('light');
          await new Promise((res) => { const t0 = performance.now(); const iv = setInterval(() => { if (document.querySelector('.a1-dmg.crit') || performance.now() - t0 > 6000) { clearInterval(iv); res(); } }, 8); });
          const h = window.A1.hitfeelState();
          const m = window.__qaMobs.find(x => (x.flashT || 0) > 0) || window.__qaMobs[0];
          const e = document.querySelector('.a1-dmg.crit');
          const ult = document.getElementById('hv3-tSkill3');
          const cs = getComputedStyle(ult);
          return { lastHit: h.lastHit, flashT: m.flashT || 0, fx: h.fxActive, shake: h.shake.count, ultCls: ult.className, ultThr: ult.querySelector('.hv3-cbtn__thr--ult').getAttribute('data-val'), ultAnim: cs.animationName, ultShadow: cs.boxShadow.slice(0, 120), dmgCrit: e ? e.textContent : null, dmgCritAnim: e ? getComputedStyle(e).animationName : null, gauge: window.A1.S.ultGauge };
        }""")
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-hitfeel-ult-desktop.png'), timeout=120000)
        probe['hitfeel_ult_hero'] = hero
        results_add(results, 'hitfeel-ult-hero-shot-state', (hero['lastHit']['crit'] is True and hero['lastHit']['hitstopMs'] == 90 and hero['flashT'] > 0 and hero['dmgCrit'] is not None and hero['dmgCritAnim'] == 'a1dmgCrit' and hero['gauge'] == 100 and 'is-ult-ready' in hero['ultCls'] and hero['ultThr'] == '100%' and hero['ultAnim'] == 'hv3UltReady' and hero['fx'] >= 8), json.dumps(hero, ensure_ascii=False)[:520])
        pg.evaluate("() => { window.A1.S.crit = window.__qaCritOld; window.A1.qaSetFlashMs(80); window.setTimeout = window.__qaST; const st = document.getElementById('qaSlowCrit'); if (st) st.remove(); Array.from(document.querySelectorAll('.a1-dmg.crit')).forEach(n => n.remove()); }")
        pg.wait_for_timeout(1400)

        # ⑥ 12시 필살기 탭 → 《등불 심판의 낙하》 광역 폭발 + 게이지 소모 + 줌 펀치 + 치명타/필살기 팝업 + 화이트 플래시/스파크
        b5 = pg.evaluate("() => window.A1.hitfeelState().hits")
        cast0 = pg.evaluate("() => { const f0 = window.A1.debugState().frames; window.A1.aimNearest(); const ok = window.A1.pressSkill(3); return { ok: ok, frames0: f0, gauge: window.A1.S.ultGauge, ults: window.A1.hitfeelState().ults }; }")
        pg.wait_for_function("(n) => window.A1.hitfeelState().hits > n", arg=b5, timeout=5000, polling=30)
        pg.wait_for_function("(f) => window.A1.debugState().frames > f + 0", arg=cast0['frames0'], timeout=8000, polling=30)
        ult = pg.evaluate("""() => { const h = window.A1.hitfeelState(); const m = window.__qaMobs.find(x => (x.flashT || 0) > 0) || window.__qaMobs[0]; return {
          lastHit: h.lastHit, hits: h.hits, ults: h.ults, gauge: h.gauge, shake: h.shake, zoom: h.zoom, sfx: h.sfx.counts,
          flashT: m.flashT || 0, flashes: h.flashes, fx: h.fxActive,
          dmgUlt: Array.from(document.querySelectorAll('.a1-dmg.ult')).map(n => n.textContent),
          flashCls: document.getElementById('a1UltFlash').className,
          ultCls: document.getElementById('hv3-tSkill3').className, thr: document.querySelector('#hv3-tSkill3 .hv3-cbtn__thr--ult').getAttribute('data-val'),
          toasts: Array.from(document.querySelectorAll('#a1Toast .a1-toast')).map(n => n.textContent.replace(/\\s+/g, ' ').trim())
        }; }""")
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-ult-cast-desktop.png'), timeout=120000)
        probe['ult_cast'] = dict(cast0, **ult)
        results_add(results, 'ult-cast-aoe-gaugespend', (cast0['ok'] is True and cast0['gauge'] == 0 and ult['ults'] == 1 and ult['lastHit']['kind'] == 'ult' and ult['lastHit']['crit'] is True and ult['lastHit']['hitstopMs'] == 90 and ult['gauge']['lastSpend'] == 100 and ult['gauge']['value'] == 0 and len(ult['dmgUlt']) >= 1 and ult['flashes'] >= 1 and ult['zoom']['count'] >= 1 and ult['zoom']['lastAmt'] == 9 and ult['sfx'].get('ult_cast', 0) >= 1 and ult['sfx'].get('ult_impact', 0) >= 1 and ult['thr'] == '0%'), json.dumps(ult, ensure_ascii=False)[:520])
        pg.wait_for_timeout(900)

        # ── PR #821 귀환 포탈: 탐험 퀵슬롯(4번칸) → 소환 → 진입 → 마을 광장 귀환 → 재진입 → 직전 사냥터 복귀
        pg.evaluate("() => { window.A1.warp(25.0, 1.6); window.A1.player.yaw = Math.PI / 2; window.A1.setCamYaw(Math.PI / 2 + Math.PI); window.A1.setCamDist(8.5); }")
        pg.wait_for_timeout(800)
        cast_bl = pg.evaluate("() => window.A1.portalState().casts")
        pg.evaluate("() => { const slots = document.querySelectorAll('#hv3SlotRow .hv3-slot'); slots[4].click(); }")
        pg.wait_for_function("() => window.A1.portalState().loaded === true", timeout=15000, polling=100)
        pg.wait_for_function("() => { const p = window.A1.portalState(); return p.phase === 'open' && p.openness >= 0.99; }", timeout=15000, polling=100)
        pg.wait_for_timeout(400)
        pg.evaluate("() => { window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(350)
        ps = pg.evaluate("""() => {
          const p = window.A1.portalState(); const lbl = document.getElementById('a1PortalTag');
          const s = window.Act1World.village.town.getScene();
          return Object.assign({}, p, {
            portalCountInScene: s.children.filter(c => c.name === 'DiabloPortal').length,
            tagDom: lbl ? { text: lbl.textContent, display: getComputedStyle(lbl).display, left: lbl.style.left, top: lbl.style.top } : null
          });
        }""")
        probe['portal_open'] = ps
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-portal-field.png'), timeout=120000)
        results_add(results, 'portal-summon-slot4-open', (ps['loaded'] and ps['open'] and ps['mode'] == 'toTown' and ps['label'] == '고향 마을 귀환 포탈' and ps['scene'] is True and ps['portalCountInScene'] == 1 and ps['casts'] == cast_bl + 1 and ps['info'] and ps['info']['sparks'] == 190 and ps['info']['triangles'] >= 8 and ps['info']['lightIntensity'] > 0 and ps['at'] and abs(ps['at']['x'] - 26.45) < 0.2 and abs(ps['at']['z'] - 1.6) < 0.2 and ps['tagDom'] and ps['tagDom']['text'] == '고향 마을 귀환 포탈' and ps['tagDom']['display'] != 'none'), json.dumps({k: ps.get(k) for k in ['open', 'phase', 'openness', 'mode', 'label', 'at', 'casts', 'portalCountInScene', 'tagDom', 'info']}, ensure_ascii=False)[:520])
        # 진입 → 마을 광장 귀환
        pg.evaluate("() => { const p = window.A1.portalState(); window.A1.warp(p.at.x, p.at.z); }")
        pg.wait_for_function("() => window.A1.portalState().trips >= 1", timeout=8000, polling=80)
        pg.wait_for_timeout(500)
        back = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, mode: window.A1.portalState().mode, anchor: window.A1.portalState().anchor, trips: window.A1.portalState().trips, label: window.A1.portalState().label, zone: window.A1.debugState().zone, lastTrip: window.A1.portalState().lastTrip, safe: !!window.Act1World.isInVillageSafeZone(window.A1.player.x, window.A1.player.z, 0), tag: document.getElementById('a1PortalTag').textContent })")
        probe['portal_return_town'] = back
        results_add(results, 'portal-enter-returns-village-plaza', (back['trips'] == 1 and abs(back['pos']['x'] - 0.0) < 0.05 and abs(back['pos']['z'] - 4.2) < 0.05 and back['mode'] == 'toField' and back['label'] == '직전 사냥터로 돌아가는 포탈' and back['tag'] == '직전 사냥터로 돌아가는 포탈' and back['safe'] is True and back['anchor'] and abs(back['anchor']['x'] - 25.0) < 0.1), json.dumps(back, ensure_ascii=False)[:420])
        # 마을에서 재진입 → 직전 사냥터 복귀
        pg.wait_for_function("() => window.A1.portalState().graceT <= 0", timeout=6000, polling=100)
        pg.evaluate("() => { const p = window.A1.portalState(); window.A1.warp(p.at.x, p.at.z); }")
        pg.wait_for_function("() => window.A1.portalState().trips >= 2", timeout=8000, polling=80)
        pg.wait_for_timeout(500)
        back2 = pg.evaluate("() => ({ pos: window.A1.debugState().playerPos, mode: window.A1.portalState().mode, label: window.A1.portalState().label, trips: window.A1.portalState().trips, lastTrip: window.A1.portalState().lastTrip, zone: window.A1.debugState().zone })")
        probe['portal_return_field'] = back2
        results_add(results, 'portal-reenter-returns-field-anchor', (back2['trips'] == 2 and abs(back2['pos']['x'] - 25.0) < 0.6 and abs(back2['pos']['z'] - 1.6) < 0.6 and back2['mode'] == 'toTown' and back2['label'] == '고향 마을 귀환 포탈'), json.dumps(back2, ensure_ascii=False)[:360])
        # P 키 재소환 → 새 포탈 생성 시 이전 포탈 자동 소멸 (씬에 1개)
        c_before = pg.evaluate("() => window.A1.portalState().casts")
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true }))")
        pg.wait_for_function("(n) => window.A1.portalState().casts > n", arg=c_before, timeout=8000, polling=100)
        pg.wait_for_function("() => { const p = window.A1.portalState(); return p.phase === 'open' && p.openness >= 0.99; }", timeout=15000, polling=100)
        pg.wait_for_timeout(300)
        resum = pg.evaluate("() => { const s = window.Act1World.village.town.getScene(); const p = window.A1.portalState(); return { casts: p.casts, portalCountInScene: s.children.filter(c => c.name === 'DiabloPortal').length, open: p.open, mode: p.mode }; }")
        probe['portal_resummon'] = resum
        results_add(results, 'portal-P-key-resummon-disposes-old', (resum['casts'] == c_before + 1 and resum['portalCountInScene'] == 1 and resum['open'] is True and resum['mode'] == 'toTown'), json.dumps(resum, ensure_ascii=False))
        # 상호작용 버튼 경로(E) 확인 — 포탈 근처 outdoorTarget = 'portal'
        pg.evaluate("() => { const p = window.A1.portalState(); window.A1.warp(p.at.x - 1.1, p.at.z); }")
        pg.wait_for_timeout(400)
        itgt = pg.evaluate("() => ({ target: window.A1.debugState().interactTarget, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim(), visible: !document.getElementById('a1Prompt').classList.contains('a1-hidden') })")
        probe['portal_interact'] = itgt
        results_add(results, 'portal-interact-prompt', (itgt['target'] == 'portal' and '차원 귀환 포탈' in itgt['prompt'] and itgt['visible']), json.dumps(itgt, ensure_ascii=False))
        # E 키 상호작용으로 진입
        pg.wait_for_function("() => window.A1.portalState().graceT <= 0", timeout=6000, polling=100)
        tr0 = pg.evaluate("() => window.A1.portalState().trips")
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
        try:
            pg.wait_for_function("(n) => window.A1.portalState().trips > n", arg=tr0, timeout=6000, polling=100)
            results_add(results, 'portal-interact-key-enters', True, 'trips %s → %s' % (tr0, pg.evaluate('() => window.A1.portalState().trips')))
        except Exception:
            results_add(results, 'portal-interact-key-enters', False, 'trips stayed %s' % tr0)

        # ── 마을 광장 클린 컷: portal-live 대표 캡처 (마을 안전지대 → 「직전 사냥터로 돌아가는 포탈」) ──
        pg.evaluate("() => { window.A1.warp(0.4, 5.6); window.A1.player.yaw = Math.PI; window.A1.setCamYaw(0); window.A1.setCamDist(8.0); }")
        pg.wait_for_timeout(900)
        pg.evaluate("() => window.A1.portalSummon()")
        pg.wait_for_function("() => { const p = window.A1.portalState(); return p.phase === 'open' && p.openness >= 0.99; }", timeout=15000, polling=100)
        pg.wait_for_timeout(400)
        pg.evaluate("() => { window.A1.forceVillageRender(); window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(350)
        pv = pg.evaluate("() => { const p = window.A1.portalState(); const t = document.getElementById('a1PortalTag'); return { mode: p.mode, label: p.label, at: p.at, scene: p.scene, tag: { text: t.textContent, display: getComputedStyle(t).display, left: t.style.left, top: t.style.top } }; }")
        probe['portal_village_shot'] = pv
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-portal-live.png'), timeout=120000)
        results_add(results, 'portal-village-plaza-shot', (pv['mode'] == 'toField' and pv['label'] == '직전 사냥터로 돌아가는 포탈' and pv['scene'] is True and pv['tag']['text'] == '직전 사냥터로 돌아가는 포탈' and pv['tag']['display'] != 'none'), json.dumps(pv, ensure_ascii=False)[:360])

        results_add(results, 'desktop-errors', not errs, json.dumps(errs[:6], ensure_ascii=False)[:500])
        ctx.close()

        # ════════════════════════════════════════════════════════════════════
        # 2) 모바일 가로 844×390 (노치 59/59/21) — HUD 안전영역 · 12시 발광 · 겹침 0
        # ════════════════════════════════════════════════════════════════════
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
        pg = ctx.new_page(); errs_m = []
        pg.on('pageerror', lambda e: errs_m.append('pageerror:' + str(e)[:400]))
        pg.on('console', lambda m: errs_m.append('console:' + m.text[:260]) if m.type == 'error' else None)
        logm = {}
        boot_and_village(pg, base, '?class=warrior&gender=m&name=%EC%95%84%EC%85%80&a1time=day', 844, 390, logm)
        apply_notch(pg)
        pg.wait_for_timeout(350)
        # 스토리 해금을 API 로 빠르게 재현 (촌장 기술서 → 여신의 등불) 후 100% 발광
        pg.evaluate("() => { window.A1.showSkillBookNow(); window.A1.closeSkillBookNow(true); window.A1.showRelicNow(); window.A1.closeRelicNow(); window.A1.qaSetUltGauge(100); window.A1.S.crit = 1; }")
        pg.wait_for_timeout(500)
        # 전투 자세를 위해 초원으로 이동 후 몹 소환 → 필살기 순간 캡처
        pg.evaluate("() => { window.A1.warp(21.0, 2.0); window.A1.player.yaw = Math.PI / 2; }")
        pg.wait_for_timeout(600)
        pg.evaluate("""() => { const p = window.A1.player; const a = window.A1.spawnMob('dog', p.x + 1.9, p.z); const b = window.A1.spawnMob('dog', p.x + 2.6, p.z + 0.5); if (a) { a.maxHp = 4000; a.hp = 4000; } if (b) { b.maxHp = 4000; b.hp = 4000; } window.__qaMobs = [a, b]; window.A1.aimNearest(); }""")
        pg.wait_for_timeout(400)
        mh = pg.evaluate("""() => {
          const R = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, t: Math.round(r.top * 10) / 10, r: Math.round(r.right * 10) / 10, b: Math.round(r.bottom * 10) / 10, w: Math.round(r.width), h: Math.round(r.height) }; };
          const ult = document.getElementById('hv3-tSkill3'); const s1 = document.getElementById('hv3-tSkill1');
          const lay = window.A1.checkLayout();
          const cls = { ult: ult.className, s1: s1.className, atk: document.getElementById('tAtk').className };
          return { vw: innerWidth, vh: innerHeight, ult: R(ult), s1: R(s1), atk: R(document.getElementById('tAtk')), dodge: R(document.getElementById('tDodge')), heavy: R(document.getElementById('tHeavy')), s2: R(document.getElementById('hv3-tSkill2')), cls: cls, lay: lay, meta: window.A1.hudMeta, thr: ult.querySelector('.hv3-cbtn__thr--ult').getAttribute('data-val'), tile: (() => { const r = ult.querySelector('.hv3-cbtn__lock').style.backgroundImage; return r; })() };
        }""")
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-hitfeel-ult-mobile.png'), timeout=120000)
        probe['mobile'] = mh
        safe = {'l': NOTCH_L, 't': 0, 'r': 844 - NOTCH_R, 'b': 390 - NOTCH_B}
        in_safe = all(mh[k]['l'] >= safe['l'] - 1 and mh[k]['r'] <= safe['r'] + 1 and mh[k]['t'] >= -1 and mh[k]['b'] <= safe['b'] + 1 for k in ['ult', 's1', 'atk', 'dodge', 'heavy', 's2'])
        results_add(results, 'mobile-hud-safe-no-overlap', (mh['vw'] == 844 and in_safe and mh['lay']['overlaps'] == [] and mh['lay']['outOfViewport'] == [] and mh['lay']['centerClear']), 'ult=%s · overlaps=%s · oov=%s · centerClear=%s' % (mh['ult'], mh['lay']['overlaps'][:3], mh['lay']['outOfViewport'], mh['lay']['centerClear']))
        results_add(results, 'mobile-ult-ready-visible', ('hv3-cbtn--ult' in mh['cls']['ult'] and 'is-ult-ready' in mh['cls']['ult'] and mh['thr'] == '100%' and 'is-locked' not in mh['cls']['ult'] and 'is-locked' not in mh['cls']['s1'] and 'is-locked' not in mh['cls']['atk']), json.dumps(mh['cls'], ensure_ascii=False))
        results_add(results, 'mobile-errors', not errs_m, json.dumps(errs_m[:5], ensure_ascii=False)[:400])
        ctx.close()
        br.close()
    srv.shutdown()

    fails = [r for r in results if not r['ok']]
    probe['results'] = results
    probe['summary'] = {'pass': len(results) - len(fails), 'fail': len(fails)}
    with open(os.path.join(WORK, 'act1_hitfeel_ult_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    print('\n=== SUMMARY: %d PASS / %d FAIL ===' % (len(results) - len(fails), len(fails)))
    for r in fails:
        print('FAIL', r['name'], '—', r['detail'])
    return 0 if not fails else 1


if __name__ == '__main__':
    raise SystemExit(main())
