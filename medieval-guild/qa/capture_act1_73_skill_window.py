#!/usr/bin/env python3
"""1막 #73 검수 캡처 — 스킬 선택창(드래그 앤 드롭 + [슬롯 장착]) · 가방 실사 아이콘 250종 · 메뉴 4항목 (2026-12-28).

  python3 qa/capture_act1_73_skill_window.py                 (medieval-guild 폴더 — 데스크톱 + 모바일)
  UP73_SIDE=desktop python3 qa/capture_act1_73_skill_window.py

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · #73 스킬 선택창: 우상단 3번째 책 메달리온 → #hv3SkillPanel.is-open · 100% 한글(영문 단어 0 · 'Ultimate' 0 · '필살기')
      좌측 직업 스킬 격자 + 탭(직업/공통 오라: 65종 카탈로그 잠긴 미리보기) · 우측 상세 · [슬롯 장착]
      하단 부채꼴 슬롯 4칸(9시·10시·11시 + 12시 등불 필살기 고정) + 중앙 공격키
      · 탭 장착([슬롯 장착]): 카드 선택 → 슬롯 대상 선택 → [슬롯 장착] → loadout · HUD 부채꼴 버튼 · 실행 스킬(pressFanSlot) 반영
      · 마우스 드래그 앤 드롭: 카드 → 슬롯 drop → 장착 반영 · 터치 길게 눌러 드래그(CDP 터치 이벤트)
      · 고정 자리(12시 필살기 · 공격키)에 drop/장착 불가
  · 가방 실사 아이콘 250종: Act1BagIcons.verify() 250 · 250개 PNG 로컬 HTTP 200 · 가방 격자·장착·비교·상세·재료 칩 전부 img.gico 로드(깨진 img 0 · SVG 폴백 0)
  · 메뉴(#a1MenuPop): 수동 저장하기 · BGM/효과음 볼륨 슬라이더 · 오프닝 다시 보기 · 첫 화면으로(index.html)
  · 콘솔/페이지 오류 0

산출(→ /workspace/downloads):
  act1-skill-window-live.png / act1-skill-window-live-mobile.png
  act1-bag-real-icons-live.png / act1-bag-real-icons-live-mobile.png
  act1-menu-pop-live.png / act1-menu-pop-live-mobile.png
  act1-skill-window-aura-live.png
  /workspace/work/act1_73_probe.json
"""
import json, os, sys, time
from urllib.parse import quote
from urllib.request import urlopen

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H  # boot · on_console · start_server · CHROME · ARGS · UA 재사용
from playwright.sync_api import sync_playwright

DOWNLOADS = os.environ.get('UP73_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('UP73_PROBE', '/workspace/work/act1_73_probe.json')
ROOT = os.path.dirname(H.MG)   # repo root (medieval-guild 의 부모)
MG = H.MG
URL_PATH = '/medieval-guild/act1.html'

RESULTS = []


def _merge_probe(prev, results):
    res_by_name = {}
    order = []
    for r in prev.get('results', []) + results:
        if r['name'] not in res_by_name:
            order.append(r['name'])
        res_by_name[r['name']] = r
    res_all = [res_by_name[n] for n in order]
    prev['results'] = res_all
    prev['fails'] = ['%s — %s' % (r['name'], r['detail']) for r in res_all if not r['ok']]
    prev['pass'] = (len(prev['fails']) == 0)
    return prev


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:380], flush=True)
    # 진행 중 저장 — 시간 초과로 프로세스가 끝나도 결과가 남게
    try:
        pv = {}
        if os.path.exists(PROBE_JSON):
            pv = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
        pv = _merge_probe(pv, RESULTS)
        with open(PROBE_JSON, 'w', encoding='utf-8') as f:
            json.dump(pv, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def shot(pg, name, timeout=120000):
    p = os.path.join(DOWNLOADS, name)
    try:  # iOS 홈 화면 추가 팁(lsfs-tip · z 10050)은 캡처에서 제외
        pg.evaluate("() => { const t = document.getElementById('lsfs-tip'); if (t && t.parentNode) t.parentNode.removeChild(t); }")
    except Exception:
        pass
    pg.screenshot(path=p, timeout=timeout)
    return p


def safe_shot(pg, name, tries=2):
    # HEADLESS 부하가 큰 호스트에서 기능 검수만 다시 돌릴 때는 UP73_SKIP_SHOTS=1 로 캡처를 건너뛴다
    if os.environ.get('UP73_SKIP_SHOTS') == '1':
        return None
    # 헤드리스 SwiftShader 부하로 캡처가 간헐적으로 실패해도 QA 전체를 멈추지 않는다
    for i in range(tries):
        try:
            return shot(pg, name)
        except Exception as e:
            print('shot retry %s: %s' % (name, str(e)[:80]), flush=True)
            try:
                pg.wait_for_timeout(900)
            except Exception:
                pass
    return None


def latin_words(txt):
    import re
    words = re.findall(r'[A-Za-z]+', txt or '')
    # 단위 m(미터) 한 글자만 허용 — 두 글자 이상 영문 단어는 0 이어야 한다
    return [w for w in words if len(w) >= 2]


SW_STATE_JS = r"""() => {
  const p = document.getElementById('hv3SkillPanel');
  const fr = p.querySelector('.hv3-skillpanel__frame');
  const R = fr.getBoundingClientRect();
  const slots = Array.from(p.querySelectorAll('[data-sw-slot]')).map(e => ({ pos: e.getAttribute('data-sw-slot'), skill: e.getAttribute('data-skill'), fixed: e.getAttribute('data-fixed'), cls: e.className, label: e.getAttribute('aria-label'), rect: (() => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; })() }));
  const cards = Array.from(p.querySelectorAll('.hv3-skillpanel__row')).map(e => ({ id: e.getAttribute('data-sw-skill'), name: e.querySelector('b') ? e.querySelector('b').textContent : null, cls: e.className, img: (() => { const i = e.querySelector('img'); return i ? { src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 } : null; })() }));
  const imgs = Array.from(p.querySelectorAll('img')).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 }));
  const detail = document.getElementById('hv3SwDetail');
  const st = window.A1Hud && window.A1Hud.skillWindowState ? window.A1Hud.skillWindowState() : null;
  const A = window.A1 || {};
  return {
    open: p.classList.contains('is-open'), ariaHidden: p.getAttribute('aria-hidden'),
    frame: [Math.round(R.left), Math.round(R.top), Math.round(R.right), Math.round(R.bottom)],
    vw: innerWidth, vh: innerHeight, inView: R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5,
    frameBg: getComputedStyle(fr).backgroundImage.slice(0, 80),
    frameOverflow: { sh: fr.scrollHeight, ch: fr.clientHeight, sw: fr.scrollWidth, cw: fr.clientWidth },
    title: p.querySelector('.hv3-skillpanel__title b').textContent, cls: document.getElementById('hv3SkillClass').textContent,
    tabs: Array.from(p.querySelectorAll('.hv3-sw__tab')).map(e => ({ k: e.getAttribute('data-sw-tab'), label: e.textContent, on: e.classList.contains('on') })),
    cards: cards, cardsN: cards.length, cardsImgOk: cards.every(c => c.img && c.img.ok),
    slots: slots, detailText: detail ? detail.innerText : '', detailName: detail ? ((detail.querySelector('.hv3-sw__dname') || {}).textContent || '') : '',
    equipBtn: (() => { const b = document.getElementById('hv3SwEquip'); return b ? { text: b.textContent, disabled: b.disabled, cls: b.className } : null; })(),
    hint: (document.getElementById('hv3SwHint') || {}).textContent || '',
    note: (document.getElementById('hv3SwNote') || {}).textContent || '',
    innerText: p.innerText, imgsN: imgs.length, imgsBroken: imgs.filter(i => !i.ok).map(i => i.src),
    hud: { st: st, btn1: (() => { const b = document.getElementById('hv3-tSkill1'); const i = b ? b.querySelector('img') : null; return b ? { skill: b.getAttribute('data-skill-id'), src: i ? i.getAttribute('src') : null, aria: b.getAttribute('aria-label'), locked: b.classList.contains('is-locked') } : null; })(),
           heavy: (() => { const b = document.getElementById('tHeavy'); const i = b ? b.querySelector('img') : null; return b ? { skill: b.getAttribute('data-skill-id'), src: i ? i.getAttribute('src') : null, aria: b.getAttribute('aria-label'), locked: b.classList.contains('is-locked') } : null; })(),
           btn2: (() => { const b = document.getElementById('hv3-tSkill2'); const i = b ? b.querySelector('img') : null; return b ? { skill: b.getAttribute('data-skill-id'), src: i ? i.getAttribute('src') : null, aria: b.getAttribute('aria-label'), locked: b.classList.contains('is-locked') } : null; })() },
    loadout: A.skillWindowState ? A.skillWindowState().loadout : null,
    menuOpen: (window.A1 && window.A1.menuState) ? window.A1.menuState() : null
  };
}"""


def static_checks():
    ok = True
    bag_path = os.path.join(MG, 'src', 'act1', 'act1_bag_icons.js')
    cat_path = os.path.join(MG, 'src', 'act1', 'act1_skill_catalog.js')
    add('static-bag-icons-module-exists', os.path.exists(bag_path) and os.path.exists(cat_path), 'act1_bag_icons.js · act1_skill_catalog.js')
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    add('static-scripts-and-cache-busters',
        all(s in html for s in ['act1_bag_icons.js?v=2', 'act1_skill_catalog.js?v=1', 'act1_audio.js?v=4', 'act1_combat.js?v=23', 'act1_hud_v3.css?v=7', 'act1_hud_v3.js?v=11', 'onFanSlot']),
        'bag_icons v2 · skill_catalog v1 · audio v4 · combat v23 · css v7 · hud js v11 · onFanSlot')
    files = sorted(f[:-4] for f in os.listdir(os.path.join(MG, 'assets', 'icons', 'glb')) if f.endswith('.png'))
    add('static-bag-glb-png-250', len(files) == 250, 'assets/icons/glb/*.png = %d' % len(files))
    # 250개 PNG 로컬 HTTP 200
    files_list = files
    return files_list


def http_scan_all_icons(base, names):
    bad = []
    for n in names:
        try:
            with urlopen(base + '/medieval-guild/assets/icons/glb/' + n + '.png', timeout=8) as r:
                if r.status != 200 or not r.read(16):
                    bad.append(n)
        except Exception as e:
            bad.append(n + ':' + str(e)[:30])
    add('http-bag-glb-250-all-200', len(bad) == 0, '250 PNG HTTP 200 · 실패 %d %s' % (len(bad), bad[:4]))


def open_skills(pg):
    pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
    pg.wait_for_timeout(350)


def run_side(pw, base, mobile, fails, out):
    tag = 'mobile' if mobile else 'desktop'
    d = {}
    br = pw.chromium.launch(executable_path=H.CHROME, args=H.ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=H.MOBILE_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=H.DESKTOP_UA)
    errs = []
    pg = None
    _boot_err = None
    for _bi in range(3):
        # 재시도는 새 페이지에서 (중단된 첫 로드의 네트워크 잔향이 콘솔 오류로 섞이지 않게)
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e, _e=errs: _e.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m, _e=errs: H.on_console(_e, m))
        try:
            H.boot(pg, base, tag)
            _boot_err = None
            break
        except Exception as _be:
            _boot_err = _be
            print('[%s] boot retry %d: %s' % (tag, _bi + 1, str(_be)[:120]), flush=True)
            try:
                pg.close()
            except Exception:
                pass
            pg.wait_for_timeout(1500)
    if _boot_err is not None:
        raise _boot_err
    _t0 = time.time()

    def stage(s):
        print('[%s +%.1fs] %s' % (tag, time.time() - _t0, s), flush=True)
    part = os.environ.get('UP73_PART', 'all').strip() or 'all'

    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(300)
    pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} }")

    chk_fails = []

    def chk(cond, msg):
        if not cond:
            fails.append('[%s] %s' % (tag, msg))
            chk_fails.append(msg)

    # ── 0. 기준표 검증 ──
    reg = pg.evaluate("() => ({ bag: window.Act1BagIcons ? window.Act1BagIcons.verify() : null, bagCount: window.Act1BagIcons ? window.Act1BagIcons.COUNT : 0, cat: window.Act1SkillCatalog ? window.Act1SkillCatalog.COUNT : 0, catClasses: window.Act1SkillCatalog ? Object.keys(window.Act1SkillCatalog.CLASSES).map(k => k + ':' + window.Act1SkillCatalog.CLASSES[k].branches.reduce((n, b) => n + b.skills.length, 0)) : null, auras: window.Act1SkillCatalog ? window.Act1SkillCatalog.AURAS.length : 0 })")
    d['registry'] = reg
    add('[%s] registry-250-65' % tag, reg['bag'] and reg['bag']['count'] == 250 and reg['bag']['dupes'] == [] and reg['bag']['missing'] == [] and reg['cat'] == 65 and reg['auras'] == 5,
        '가방 아이콘 %s종(매핑 %s) · 스킬 %s종(직업별 %s + 오라 %s)' % (reg['bag'] and reg['bag']['count'], reg['bag'] and reg['bag']['mappedItems'], reg['cat'], reg['catClasses'], reg['auras']))

    if part in ('all', 'skills'):
        # ── 1. 스킬 선택창 열기 ──
        pg.evaluate("() => { const A = window.A1; A.S.unlocked.attack = true; A.S.unlocked.skillBook = true; A.updateHud(); A.closeMenu && A.closeMenu(); }")
        pg.wait_for_timeout(250)
        open_skills(pg)
        pg.wait_for_timeout(450)
        sw = pg.evaluate(SW_STATE_JS)
        d['skillsOpen'] = sw
        chk(sw['open'] and sw['ariaHidden'] == 'false', '스킬 선택창이 열리지 않음')
        chk(sw['inView'], '스킬 선택창 프레임이 화면 밖 frame=%s vw=%s vh=%s' % (sw['frame'], sw['vw'], sw['vh']))
        chk('linear-gradient' in (sw['frameBg'] or ''), '스킬 선택창 프레임 다크/앤틱골드 아님: %s' % sw['frameBg'])
        chk(sw['title'] == '스킬' and sw['cls'] == '전사', '제목/직업 %r %r' % (sw['title'], sw['cls']))
        chk([t['label'] for t in sw['tabs']] == ['전사', '공통 오라'], '탭 구성 %s' % ([t['label'] for t in sw['tabs']],))
        chk(sw['cardsN'] >= 20 and sw['cardsImgOk'] and not sw['imgsBroken'], '직업 스킬 격자 카드 %s · 아이콘 정상 %s · 깨진 %s' % (sw['cardsN'], sw['cardsImgOk'], sw['imgsBroken'][:3]))
        chk(all(c['name'] for c in sw['cards']), '카드 이름 누락')
        names = [c['name'] for c in sw['cards']]
        chk(all(n in names for n in ('기본 공격', '강공격', '회전 베기', '돌진 강타', '등불 각성기', '회피 구르기')), '1막 습득 스킬 6종 카드 누락: %s' % names[:10])
        chk(any(n == '방패 가격' for n in names) and any(n == '거신 처형' for n in names), '65종 잠긴 미리보기(전사 갈래) 카드 누락')
        # 100% 한글 — 영문 단어(2글자 이상) 0 · Ultimate 0 · 필살기 존재
        lw = latin_words(sw['innerText'])
        d['latinWords'] = lw
        chk(len(lw) == 0, '스킬 선택창에 영문 단어 존재: %s' % (lw[:8],))
        chk('Ultimate' not in sw['innerText'] and '필살기' in sw['innerText'], "'Ultimate' 금지 · '필살기' 표기 확인")
        # 하단 부채꼴 슬롯 4칸 + 공격키
        spos = [s['pos'] for s in sw['slots']]
        chk(spos == ['s208', 's166', 's124', 'ult', 'attack'], '하단 슬롯 구성 %s' % (spos,))
        ult = [s for s in sw['slots'] if s['pos'] == 'ult'][0]
        chk('고정' in (ult['label'] or '') or ult['fixed'] == '1', '12시 필살기 고정 표시 %s' % (ult,))
        chk('고정' in sw['innerText'], '고정 배지 문구 없음')
        chk(sw['equipBtn'] is not None and '슬롯 장착' in sw['equipBtn']['text'], '[슬롯 장착] 버튼 없음 %s' % (sw['equipBtn'],))
        chk('드래그' in (sw['hint'] or '') and '슬롯' in (sw['hint'] or ''), '하단 안내 문구 %r' % (sw['hint'],))
        chk('65종' in (sw['note'] or '') and '스킬책' in (sw['note'] or ''), '65종/스킬책 안내 %r' % (sw['note'],))
        if not mobile:
            d['shotSkill'] = safe_shot(pg, 'act1-skill-window-live.png')
        else:
            d['shotSkill'] = safe_shot(pg, 'act1-skill-window-live-mobile.png')
        add('[%s] skill-window-open-layout-korean' % tag, not [f for f in fails if f.startswith('[%s]' % tag)], '카드 %d · 탭 %s · 프레임 %s · 영문 단어 %s' % (sw['cardsN'], [t['label'] for t in sw['tabs']], sw['frame'], lw[:4]))

        # 공통 오라 탭 — 5종 잠긴 미리보기
        pg.evaluate("() => { const t = document.querySelector('.hv3-sw__tab[data-sw-tab=\"aura\"]'); if (t) t.click(); }")
        pg.wait_for_timeout(300)
        aura = pg.evaluate(SW_STATE_JS)
        d['auraTab'] = {'cardsN': aura['cardsN'], 'names': [c['name'] for c in aura['cards']], 'detail': aura['detailText'][:160]}
        chk(aura['cardsN'] == 5 and all(c['name'] for c in aura['cards']), '공통 오라 탭 카드 %s %s' % (aura['cardsN'], [c['name'] for c in aura['cards']]))
        chk(all('is-locked' in c['cls'] for c in aura['cards']), '공통 오라 미습득 잠금 표시')
        chk(aura['cardsImgOk'], '공통 오라 아이콘 로드 실패')
        if not mobile:
            d['shotAura'] = safe_shot(pg, 'act1-skill-window-aura-live.png')
        pg.evaluate("() => { const t = document.querySelector('.hv3-sw__tab[data-sw-tab=\"class\"]'); if (t) t.click(); }")
        pg.wait_for_timeout(250)

        # ── 2. 탭 장착: 카드 선택 → 슬롯 대상 선택 → [슬롯 장착] ──
        st0 = pg.evaluate("() => ({ l: window.A1.skillWindowState().loadout, hud: document.getElementById('tHeavy').getAttribute('data-skill-id') })")
        d['loadoutBefore'] = st0
        # 대상 슬롯 10시(s166) 선택 → 카드 '돌진 강타'(skill2) 선택 → [슬롯 장착]
        pg.evaluate("() => document.querySelector('[data-sw-slot=\"s166\"]').click()")
        pg.wait_for_timeout(200)
        pg.evaluate("() => { const c = document.querySelector('.hv3-sw__card[data-sw-skill=\"skill2\"]'); if (c) c.click(); }")
        pg.wait_for_timeout(200)
        sw2 = pg.evaluate(SW_STATE_JS)
        chk(sw2['detailName'] == '돌진 강타', '카드 선택 후 상세 이름 %r' % sw2['detailName'])
        chk(sw2['equipBtn'] and not sw2['equipBtn']['disabled'], '[슬롯 장착] 활성 상태 아님 %s' % (sw2['equipBtn'],))
        pg.evaluate("() => document.getElementById('hv3SwEquip').click()")
        pg.wait_for_timeout(350)
        sw3 = pg.evaluate(SW_STATE_JS)
        d['afterTapEquip'] = {'loadout': sw3['loadout'], 'hud': sw3['hud'], 'hint': sw3['hint']}
        chk(sw3['loadout']['s166'] == 'skill2' and sw3['loadout']['s124'] == 'heavy' and sw3['loadout']['s208'] == 'skill1', '[슬롯 장착] 결과 loadout %s' % (sw3['loadout'],))
        chk(sw3['hud']['heavy']['skill'] == 'skill2' and 'warrior_charge' in (sw3['hud']['heavy']['src'] or ''), 'HUD 10시 버튼이 skill2 로 안 바뀜 %s' % (sw3['hud']['heavy'],))
        chk(sw3['hud']['btn2']['skill'] == 'heavy' and 'warrior_slam' in (sw3['hud']['btn2']['src'] or ''), 'HUD 11시 버튼이 강공격으로 안 바뀜 %s' % (sw3['hud']['btn2'],))
        add('[%s] skill-equip-button-flow' % tag, sw3['loadout']['s166'] == 'skill2' and sw3['hud']['heavy']['skill'] == 'skill2', 'loadout %s · HUD 10시=%s · 11시=%s' % (sw3['loadout'], sw3['hud']['heavy']['skill'], sw3['hud']['btn2']['skill']))

        # ── 3. 실행 매핑: pressFanSlot('s166') 이 장착된 스킬(2)을 발동하는지 (같은 evaluate 안에서 잠시 전투 모드로) ──
        disp = pg.evaluate("""() => { const A = window.A1; const m = A.mode; const mp = A.S.mp;
          A.qaResetAttackStats && A.qaResetAttackStats(); A.player.skill1Cd = 0; A.player.skill2Cd = 0; A.player.heavyCd = 0; A.S.mp = A.S.maxMp;
          A.mode = 'east';
          const r = A.pressFanSlot('s166');
          const out = { r: r, cd: { s1: Math.round(A.player.skill1Cd * 100) / 100, s2: Math.round(A.player.skill2Cd * 100) / 100, heavy: Math.round(A.player.heavyCd * 100) / 100 } };
          A.mode = m; A.S.mp = mp; A.player.skill1Cd = 0; A.player.skill2Cd = 0; A.player.heavyCd = 0; A.player.pendingHits.length = 0;
          return out; }""")
        d['dispatchS166'] = disp
        chk(disp['cd']['s2'] > 0 and disp['cd']['s1'] == 0, "pressFanSlot('s166') → skill2 쿨다운 %s" % (disp,))
        disp2 = pg.evaluate("""() => { const A = window.A1; const m = A.mode; const mp = A.S.mp;
          A.qaResetAttackStats && A.qaResetAttackStats(); A.player.skill1Cd = 0; A.player.skill2Cd = 0; A.player.heavyCd = 0; A.S.mp = A.S.maxMp;
          A.mode = 'east';
          const r = A.pressFanSlot('s208');
          const out = { r: r, cd: { s1: Math.round(A.player.skill1Cd * 100) / 100, s2: Math.round(A.player.skill2Cd * 100) / 100, heavy: Math.round(A.player.heavyCd * 100) / 100 } };
          A.mode = m; A.S.mp = mp; A.player.skill1Cd = 0; A.player.skill2Cd = 0; A.player.heavyCd = 0; A.player.pendingHits.length = 0;
          return out; }""")
        d['dispatchS208'] = disp2
        chk(disp2['cd']['s1'] > 0, "pressFanSlot('s208') → skill1 쿨다운 %s" % (disp2,))
        add('[%s] skill-fan-slot-dispatch' % tag, disp['cd']['s2'] > 0 and disp2['cd']['s1'] > 0, 's166→skill2 %s · s208→skill1 %s' % (disp['cd'], disp2['cd']))

        # ── 4. 드래그 앤 드롭 (마우스) — 카드 '강공격' 을 9시(s208) 슬롯으로 ──
        stage('drag mouse')
        if not mobile:
            cbox = pg.evaluate("() => { const e = document.querySelector('.hv3-sw__card[data-sw-skill=\"heavy\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }")
            sbox = pg.evaluate("() => { const e = document.querySelector('[data-sw-slot=\"s208\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }")
            pg.mouse.move(cbox[0], cbox[1])
            pg.mouse.down()
            pg.mouse.move(cbox[0] + 12, cbox[1] + 6)
            pg.mouse.move(sbox[0], sbox[1])
            pg.wait_for_timeout(120)
            mid = pg.evaluate("() => ({ ghost: !!document.querySelector('.hv3-sw__ghost'), dropOk: !!document.querySelector('[data-sw-slot=\"s208\"].drop-ok'), dragging: document.getElementById('hv3SkillPanel').classList.contains('is-dragging') })")
            pg.mouse.up()
            pg.wait_for_timeout(350)
            sw4 = pg.evaluate(SW_STATE_JS)
            d['drag'] = {'mid': mid, 'loadout': sw4['loadout'], 'hud': sw4['hud'], 'hint': sw4['hint']}
            chk(mid['ghost'] and mid['dragging'], '드래그 고스트/드래그 상태 표시 없음 %s' % (mid,))
            chk(sw4['loadout']['s208'] == 'heavy' and sw4['loadout']['s124'] == 'skill1' and sw4['loadout']['s166'] == 'skill2', '드래그 드롭 장착 loadout %s' % (sw4['loadout'],))
            chk(sw4['hud']['btn1']['skill'] == 'heavy' and 'warrior_slam' in (sw4['hud']['btn1']['src'] or ''), '드래그 후 HUD 9시 버튼 %s' % (sw4['hud']['btn1'],))
            add('[%s] skill-drag-drop-equip' % tag, sw4['loadout']['s208'] == 'heavy' and sw4['hud']['btn1']['skill'] == 'heavy', '카드 「강공격」 → 9시 슬롯 drop → loadout %s · HUD 9시=%s' % (sw4['loadout'], sw4['hud']['btn1']['skill']))

        # ── 5. 고정 자리(12시 필살기)에 drop 시도 → 거부 ──
        stage('fixed slot drop')
        if not mobile:
            l0 = pg.evaluate("() => window.A1.skillWindowState().loadout")
            cbox = pg.evaluate("() => { const e = document.querySelector('.hv3-sw__card[data-sw-skill=\"skill2\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }")
            ubox = pg.evaluate("() => { const e = document.querySelector('[data-sw-slot=\"ult\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }")
            pg.mouse.move(cbox[0], cbox[1]); pg.mouse.down(); pg.mouse.move(cbox[0] + 10, cbox[1] + 5); pg.mouse.move(ubox[0], ubox[1]); pg.wait_for_timeout(100)
            dropNo = pg.evaluate("() => !!document.querySelector('[data-sw-slot=\"ult\"].drop-no')")
            pg.mouse.up(); pg.wait_for_timeout(300)
            l1 = pg.evaluate("() => ({ l: window.A1.skillWindowState().loadout, hint: document.getElementById('hv3SwHint').textContent })")
            d['fixedDrop'] = {'dropNo': dropNo, 'after': l1}
            chk(dropNo, '12시 필살기 슬롯 drop-no 표시 없음')
            chk(l1['l'] == l0, '고정 자리(12시 필살기) drop 인데 loadout 이 바뀜 %s → %s' % (l0, l1['l']))
            chk('고정' in (l1['hint'] or ''), '고정 자리 안내 문구 없음 %r' % (l1['hint'],))
            add('[%s] skill-fixed-slot-rejects-drop' % tag, dropNo and l1['l'] == l0, 'drop-no=%s · loadout 유지 %s · hint=%r' % (dropNo, l1['l'], l1['hint']))

        # ── 6. 잠긴 스킬(미습득) 장착 거부 ──
        rej = pg.evaluate("""() => { const A = window.A1; const before = A.skillWindowState().loadout;
          const r = A.equipSkillToSlot('cat:shield_bash', 's208');
          const r2 = A.equipSkillToSlot('ult', 's208');
          return { before, r: r, r2: r2, after: A.skillWindowState().loadout }; }""")
        d['lockedReject'] = rej
        chk(rej['r'] and rej['r']['ok'] is False and rej['after'] == rej['before'], '잠긴 스킬 장착 거부 실패 %s' % (rej,))
        chk(rej['r2'] and rej['r2']['ok'] is False, '12시 필살기 장착 거부 실패 %s' % (rej['r2'],))
        chk('고정' in (rej['r2'].get('reason') or ''), '고정 자리 거부 사유 문구 %r' % (rej['r2'].get('reason'),))
        add('[%s] skill-locked-and-fixed-reject' % tag, rej['r']['ok'] is False and rej['r2']['ok'] is False, '잠긴 스킬: %s · 고정 자리: %s' % (rej['r']['reason'], rej['r2']['reason']))

        # ── 6-1. 모바일 — CDP 터치로 길게 눌러 드래그 (카드 → 슬롯) ──
        if mobile:
            try:
                cbox = pg.evaluate("() => { const e = document.querySelector('.hv3-sw__card[data-sw-skill=\"basic\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }")
                sbox = pg.evaluate("() => { const e = document.querySelector('[data-sw-slot=\"s124\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }")
                cdp = ctx.new_cdp_session(pg)
                x0, y0 = cbox; x1, y1 = sbox
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y0, 'id': 1}]})
                armed = False
                for _w in range(12):
                    pg.wait_for_timeout(90)
                    armed = pg.evaluate("() => !!document.querySelector('.hv3-sw__card.is-dragarmed')")
                    if armed:
                        break
                steps = 8
                for i in range(1, steps + 1):
                    cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / steps, 'y': y0 + (y1 - y0) * i / steps, 'id': 1}]})
                    pg.wait_for_timeout(15)
                midt = pg.evaluate("() => ({ ghost: !!document.querySelector('.hv3-sw__ghost'), dropOk: !!document.querySelector('[data-sw-slot=\"s124\"].drop-ok') })")
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                pg.wait_for_timeout(350)
                lt = pg.evaluate("() => ({ l: window.A1.skillWindowState().loadout, hud: document.getElementById('hv3-tSkill2').getAttribute('data-skill-id') })")
                d['touchDrag'] = {'armed': armed, 'mid': midt, 'after': lt}
                chk(armed, '터치 길게 누르기 드래그 준비(is-dragarmed) 실패')
                chk(lt['l']['s124'] == 'basic' and lt['hud'] == 'basic', '터치 드래그 장착 실패 %s' % (lt,))
                add('[%s] skill-touch-drag-equip' % tag, armed and lt['l']['s124'] == 'basic', '길게 눌러 armed=%s · ghost=%s · drop-ok=%s · loadout %s' % (armed, midt['ghost'], midt['dropOk'], lt['l']))
            except Exception as e:
                d['touchDrag'] = {'err': str(e)[:200]}
                chk(False, '터치 드래그 테스트 예외 %s' % (str(e)[:120]))

        # 닫기
        pg.evaluate("() => document.getElementById('hv3SkillClose').click()")
        pg.wait_for_timeout(250)
        chk(not pg.evaluate("() => document.getElementById('hv3SkillPanel').classList.contains('is-open')"), '스킬 선택창 닫기 실패')

    if part in ('all', 'bag'):
        # ── 7. 가방 실사 아이콘 250종 실배선 ──
        stage('bag open')
        pg.evaluate("""() => { const A = window.A1; A.S.mats.rustIron = 3; A.S.mats.roughLeather = 2; A.S.potions.hp = 2; A.S.potions.mp = 1; A.updateHud();
          if (A.qaGrantCatalog) { ['u_quiver', 'r_bolt_case', 'u_tome', 'u_iron_helm', 'r_plate_cuirass', 'e_grimoire'].forEach(id => { try { A.qaGrantCatalog(id); } catch (e) {} }); }
          if (A.openBag) A.openBag(); }""")
        pg.wait_for_timeout(900)
        bag = pg.evaluate("""() => { const A = window.A1; const st = A.bagIconState ? A.bagIconState() : null;
          const bagEl = document.getElementById('a1Bag');
          const imgs = Array.from(bagEl.querySelectorAll('img.gico')).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, nw: i.naturalWidth }));
          const chips = Array.from(bagEl.querySelectorAll('.gbag-res img.chip-ico')).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 }));
          const grid = Array.from(bagEl.querySelectorAll('#bagGrid .gcell:not(.empty)')).map(c => ({ key: c.getAttribute('data-key'), glb: c.getAttribute('data-glb'), img: !!c.querySelector('img.gico'), svg: !!c.querySelector('.gico-svg') }));
          return { st: st, imgsN: imgs.length, broken: imgs.filter(i => !i.ok).map(i => i.src), cards: grid, chips: chips, bagOpen: !!A.bagOpen, svgGrid: grid.filter(g => g.svg).length, noImgGrid: grid.filter(g => !g.img).length }; }""")
        d['bag'] = bag
        chk(bag['bagOpen'], '가방이 열리지 않음')
        chk(bag['st'] and bag['st']['registry'] == 238 and bag['st']['verify'] and bag['st']['verify']['count'] == 238, '가방 아이콘 기준표 238 아님 %s' % (bag['st'] and bag['st']['verify'],))
        chk(bag['st']['noGlb'] == [], '실사 PNG 가 없는 가방 아이템: %s' % (bag['st']['noGlb'],))
        chk(bag['imgsN'] >= 10 and not bag['broken'], '가방 실사 이미지 %s개 중 깨진 %s' % (bag['imgsN'], bag['broken'][:4]))
        chk(len(bag['chips']) == 2 and all(c['ok'] for c in bag['chips']), '가방 머리 재료 칩 실사 아이콘 %s' % (bag['chips'],))
        chk(bag['svgGrid'] == 0 and bag['noImgGrid'] == 0, '가방 격자에 SVG/빈 아이콘 %d · %d' % (bag['svgGrid'], bag['noImgGrid']))
        add('[%s] bag-real-icons-250-wired' % tag, bag['imgsN'] >= 10 and not bag['broken'] and bag['svgGrid'] == 0 and bag['st']['noGlb'] == [],
            '기준표 %s · 가방 gico %d개(깨짐 %d) · 칩 %d · SVG 폴백 %d · 매핑 아이템 %s' % (bag['st']['registry'], bag['imgsN'], len(bag['broken']), len(bag['chips']), bag['svgGrid'], bag['st']['mappedItems']))
        if not mobile:
            d['shotBag'] = safe_shot(pg, 'act1-bag-real-icons-live.png')
        else:
            d['shotBag'] = safe_shot(pg, 'act1-bag-real-icons-live-mobile.png')
        pg.evaluate("() => { if (window.A1.closeBag) window.A1.closeBag(); }")
        pg.wait_for_timeout(350)

    if part in ('all', 'menu'):
        # ── 8. 메뉴 4항목 ──
        stage('menu open')
        pg.evaluate("() => { const A = window.A1; if (A.closeMenu) A.closeMenu(); document.getElementById('a1MenuSettings').click(); }")
        pg.wait_for_timeout(500)
        mn = pg.evaluate("""() => { const p = document.getElementById('a1MenuPop'); const r = p.getBoundingClientRect();
          const has = (id) => !!document.getElementById(id);
          return { open: window.A1.menuState().open, vis: !p.classList.contains('a1-hidden'), inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
            save: has('a1MpSaveBtn'), bgm: has('a1MpBgmVol'), sfx: has('a1MpSfxVol'), replay: has('a1MpReplayBtn'), home: has('a1MpHomeBtn'),
            labels: { save: (document.getElementById('a1MpSaveBtn') || {}).textContent, replay: (document.getElementById('a1MpReplayBtn') || {}).textContent, home: (document.getElementById('a1MpHomeBtn') || {}).textContent },
            vals: { bgm: (document.getElementById('a1MpBgmVol') || {}).value, sfx: (document.getElementById('a1MpSfxVol') || {}).value }, txt: p.innerText.slice(0, 400) }; }""")
        d['menu'] = mn
        chk(mn['open'] == 'menu' and mn['vis'] and mn['inView'], '메뉴 팝오버 열기 실패 %s' % ({k: mn[k] for k in ('open', 'vis', 'inView')},))
        chk(mn['save'] and '수동 저장하기' in (mn['labels']['save'] or ''), '수동 저장하기 버튼 없음 %s' % (mn['labels'],))
        chk(mn['bgm'] and mn['sfx'], 'BGM/효과음 볼륨 슬라이더 없음')
        chk(mn['replay'] and '오프닝 다시 보기' in (mn['labels']['replay'] or ''), '오프닝 다시 보기 버튼 없음')
        chk(mn['home'] and '첫 화면으로' in (mn['labels']['home'] or ''), '첫 화면으로 버튼 없음')
        if not mobile:
            d['shotMenu'] = safe_shot(pg, 'act1-menu-pop-live.png')
        else:
            d['shotMenu'] = safe_shot(pg, 'act1-menu-pop-live-mobile.png')

        # 8-1. 수동 저장하기
        stage('menu save')
        before = pg.evaluate("() => ({ last: (window.A1.saveState().last || null), n: window.A1.saveState().count })")
        pg.evaluate("() => document.getElementById('a1MpSaveBtn').click()")
        pg.wait_for_timeout(500)
        sv = pg.evaluate("() => ({ lastSave: window.A1.__lastManualSave || null, saveState: window.A1.saveState().last, count: window.A1.saveState().count, toast: (document.getElementById('hv3Toast') || {}).textContent || (document.getElementById('a1Toast') || {}).textContent || '', btn: (document.getElementById('a1MpSaveBtn') || {}).textContent || '' })")
        d['manualSave'] = {'before': before, 'after': sv}
        chk(sv['lastSave'] and sv['lastSave']['ok'] and sv['lastSave']['event'] == 'manual', '수동 저장 결과 %s' % (sv['lastSave'],))
        chk('완료' in (sv['toast'] or ''), '수동 저장 토스트 문구 %r' % (sv['toast'],))
        add('[%s] menu-manual-save' % tag, sv['lastSave'] and sv['lastSave']['ok'], 'savedAt=%s · toast=%r · btn=%r' % (sv['lastSave'] and sv['lastSave']['savedAt'], sv['toast'][:60], sv['btn']))

        # 8-2. 볼륨 슬라이더
        vol = pg.evaluate("""() => { const bg = document.getElementById('a1MpBgmVol'); const sf = document.getElementById('a1MpSfxVol');
          const set = (el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
          set(bg, 35); set(sf, 45);
          const a = window.Act1Audio.debugState();
          const out1 = { bgm: a.bgmVolume, sfx: a.sfxVolume, bgmLabel: document.getElementById('a1MpBgmVolVal').textContent, sfxLabel: document.getElementById('a1MpSfxVolVal').textContent, stored: a.volStored };
          set(bg, 100); set(sf, 100);
          const a2 = window.Act1Audio.debugState();
          return { mid: out1, restored: { bgm: a2.bgmVolume, sfx: a2.sfxVolume } }; }""")
        d['volume'] = vol
        chk(abs(vol['mid']['bgm'] - 0.35) < 0.01 and abs(vol['mid']['sfx'] - 0.45) < 0.01, '볼륨 슬라이더 → Act1Audio 반영 실패 %s' % (vol['mid'],))
        chk(vol['mid']['bgmLabel'] == '35%' and vol['mid']['sfxLabel'] == '45%', '볼륨 퍼센트 라벨 %s %s' % (vol['mid']['bgmLabel'], vol['mid']['sfxLabel']))
        add('[%s] menu-volume-sliders' % tag, abs(vol['mid']['bgm'] - 0.35) < 0.01 and abs(vol['mid']['sfx'] - 0.45) < 0.01, 'bgm=%s(%s) · sfx=%s(%s) → 복원 %s' % (vol['mid']['bgm'], vol['mid']['bgmLabel'], vol['mid']['sfx'], vol['mid']['sfxLabel'], vol['restored']))

        # 8-3. 오프닝 다시 보기
        stage('opening replay')
        pg.evaluate("() => document.getElementById('a1MpReplayBtn').click()")
        pg.wait_for_timeout(700)
        rp = pg.evaluate("() => window.A1.openingReplayState()")
        d['replay'] = rp
        chk(rp['open'] and rp['boxVisible'], '오프닝 다시 보기 오버레이가 열리지 않음 %s' % (rp,))
        chk('opening-trailer.mp4' in (rp['src'] or ''), '오프닝 영상 소스 %r' % (rp['src'],))
        chk(rp['bound'], '오프닝 다시 보기 버튼 바인딩 안 됨')
        if not mobile:
            try:
                d['shotReplay'] = safe_shot(pg, 'act1-opening-replay-live.png')
            except Exception:
                pass
        pg.evaluate("() => document.getElementById('a1ReplaySkip').click()")
        pg.wait_for_timeout(350)
        rp2 = pg.evaluate("() => window.A1.openingReplayState()")
        d['replayAfterSkip'] = {'open': rp2['open'], 'boxVisible': rp2['boxVisible'], 'skipped': rp2['skipped']}
        chk(rp2['open'] is False and rp2['boxVisible'] is False and rp2['skipped'] is True, '오프닝 다시 보기 건너뛰기/닫기 실패 %s' % (rp2,))
        add('[%s] menu-opening-replay' % tag, rp['open'] and rp2['open'] is False, 'open=%s src=%s video=%s → 건너뛰기 닫힘=%s' % (rp['open'], rp['src'], rp['video'], rp2['open'] is False))

        # 8-4. 첫 화면으로 — 마지막에 실행 (페이지 이동)
        stage('first screen')
        if os.environ.get('UP73_SKIP_HOME') != '1':
            pg.evaluate("() => { const A = window.A1; if (A.closeMenu) A.closeMenu(); document.getElementById('a1MenuSettings').click(); }")
            pg.wait_for_timeout(400)
            try:
                pg.evaluate("() => document.getElementById('a1MpHomeBtn').click()")
                pg.wait_for_url('**/index.html*', timeout=20000)
                pg.wait_for_timeout(400)
                home = pg.evaluate("() => ({ href: location.href, path: location.pathname, hasTitle: !!document.querySelector('.ov-title, #title, h1'), title: document.title })")
                d['home'] = home
                chk(home['path'].endswith('/index.html'), '첫 화면으로 이동 실패 %s' % (home,))
                add('[%s] menu-first-screen-navigate' % tag, home['path'].endswith('/index.html'), 'href=%s · title=%r' % (home['href'], home['title']))
            except Exception as e:
                d['home'] = {'err': str(e)[:200]}
                chk(False, '첫 화면으로 이동 예외 %s' % (str(e)[:120]))

    add('[%s] checks-%s' % (tag, part), len(chk_fails) == 0, '실패 %d건 %s' % (len(chk_fails), '; '.join(chk_fails))[:700])
    d['errors'] = errs[:8]
    if errs:
        fails.append('[%s] 콘솔/페이지 오류 %s' % (tag, errs[:4]))
    add('[%s] console-errors-%s' % (tag, part), len(errs) == 0, str(errs[:4])[:600] if errs else '콘솔/페이지 오류 0건')
    out[tag] = d
    ctx.close()
    br.close()


def main():
    t0 = time.time()
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = H.start_server(ROOT)
    base = 'http://127.0.0.1:%d' % port
    prev = {}
    if os.path.exists(PROBE_JSON):
        try:
            prev = json.load(open(PROBE_JSON, encoding='utf-8'))
        except Exception:
            prev = {}
    out = {}
    fails = []
    side = os.environ.get('UP73_SIDE', '').strip()
    part_env = os.environ.get('UP73_PART', 'all').strip() or 'all'
    names = static_checks()
    http_scan_all_icons(base, names)
    with sync_playwright() as pw:
        if side in ('', 'desktop'):
            run_side(pw, base, False, fails, out)
        if side in ('', 'mobile'):
            run_side(pw, base, True, fails, out)
    srv.shutdown()
    merged = dict(prev)
    for k, v in out.items():
        if isinstance(v, dict) and isinstance(merged.get(k), dict):
            mm2 = dict(merged[k]); mm2.update(v); merged[k] = mm2
        else:
            merged[k] = v
    # 결과는 이름 기준으로 교체 병합 → 실패 목록은 결과에서 파생 (part 재실행 시 이전 실패가 사라진다)
    res_by_name = {}
    order = []
    for r in prev.get('results', []) + RESULTS:
        if r['name'] not in res_by_name: order.append(r['name'])
        res_by_name[r['name']] = r
    res_all = [res_by_name[n] for n in order]
    fails_all = ['%s — %s' % (r['name'], r['detail']) for r in res_all if not r['ok']]
    merged['results'] = res_all
    merged['fails'] = fails_all
    merged['pass'] = (len(fails_all) == 0)
    out = merged
    out['elapsed'] = round(time.time() - t0, 1)
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('elapsed %.1fs' % (time.time() - t0))
    if out['fails']:
        print('❌ #73 FAIL %d건' % len(out['fails']))
        for x in out['fails']:
            print('  -', x)
        raise SystemExit(1)
    print('✅ #73 PASS — 스킬 선택창 · 가방 실사 아이콘 250종 · 메뉴 4항목')
    print('   probe:', PROBE_JSON)


if __name__ == '__main__':
    main()
