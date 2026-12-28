#!/usr/bin/env python3
"""전직 창 v2 + 공유 창고 48칸 격자(종류별 폴더 탭 · 그룹 선택) 검수 — 2026-12-28.

  python3 qa/test_act1_job_change_v2_stash48.py

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · 전직 창 v2: 전사 진입 시 내 직업 계열 3장만 · 3D 2:3 일러스트 로드 · 카드 위 이름+한 단어 역할만 ·
       카드 클릭 → 하단 한 줄 설명(무기 · 특징 · 대표 스킬 2 · 최종 전직) 동적 변경 · 금빛 선택 발광 ·
       Lv.5 + NPC 마를렌 가드 유지 · [전직하기] 버튼으로 정본 promoteCharacter 커밋 ·
       스킬책 상점 탭 Batch 23 실사 책/두루마리 PNG 아이콘 유지 · 보유 스킬책 탭 아이콘 유지
  · 공유 창고 v2: 좌 내 가방 ↔ 우 공유 창고 6×4 격자 · 창고 1/2 페이지 = 48칸 · 종류별 색상 폴더 탭 4종 ·
       헤더 중복 필터 텍스트 0 · 단일 선택 하단 바(아이콘+이름+등급 배지+능력치/효과 1줄) ·
       [선택] 그룹 다중 선택(금빛 체크) → [전체 선택] → [N개 한 번에 맡기기/꺼내기] ·
       필터 ↔ 좌/우 동기화 · 새로고침 복원 · 24칸 세이브 → 48칸 자동 승계 · 25번째 칸 입고 성공
  · 콘솔 에러 0 · pageerror 0 · 다른 슬롯 파일 미수정

산출(→ /workspace/downloads):
  act1-job-change-v2-desktop.png · act1-job-change-v2-mobile.png
  act1-shared-stash-48grid-desktop.png · act1-shared-stash-48grid-mobile.png
  /workspace/work/act1_job_change_v2_stash48_probe.json
"""
import json, os, re, sys, time, functools, threading, shutil
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H
from playwright.sync_api import sync_playwright

DOWNLOADS = os.environ.get('UC_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('UC_PROBE', '/workspace/work/act1_job_change_v2_stash48_probe.json')
URL_PATH = '/medieval-guild/act1.html'
PROFILE_DESKTOP = os.environ.get('UC_PROFILE', '/workspace/work/qa_profile_jc_v2_desktop')
PROFILE_MOBILE = os.environ.get('UC_PROFILE_M', '/workspace/work/qa_profile_jc_v2_mobile')
QA_PORT = int(os.environ.get('UC_PORT', '47951'))
RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:360], flush=True)
    try:
        _merge_probe(RESULTS)
    except Exception:
        pass


def latin_words(txt):
    return [w for w in re.findall(r'[A-Za-z]+', txt or '') if len(w) >= 2]


def shot(pg, name, timeout=180000):
    p = os.path.join(DOWNLOADS, name)
    try:
        pg.evaluate("() => { const t = document.getElementById('lsfs-tip'); if (t && t.parentNode) t.parentNode.removeChild(t); }")
    except Exception:
        pass
    # 데스크톱은 가벼운 소형 뷰포트로 달리다가, 캡처 직전에만 1440×900 으로 키운다
    resized = False
    try:
        vs = pg.viewport_size
        if vs and vs.get('width', 0) < 1200 and vs.get('height', 0) > 500:
            pg.set_viewport_size({'width': 1440, 'height': 900})
            pg.wait_for_timeout(500)
            resized = True
    except Exception:
        resized = False
    pg.screenshot(path=p, timeout=timeout)
    if resized:
        try:
            pg.set_viewport_size({'width': 1024, 'height': 640})
            pg.wait_for_timeout(300)
        except Exception:
            pass
    return p


def make_err_hooks(pg):
    errs = []
    pg.on('pageerror', lambda e, _e=errs: _e.append('pageerror:' + str(e)[:400]))
    pg.on('console', lambda m, _e=errs: H.on_console(_e, m))
    return errs


def start_fixed_server(root):
    for p in range(QA_PORT, QA_PORT + 40):
        try:
            srv = H.ThreadedServer(('127.0.0.1', p), functools.partial(H.Quiet, directory=root))
        except OSError:
            continue
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        return srv, p
    raise RuntimeError('no free fixed port')


SERVER_PORT = QA_PORT


def launch_ctx(pw, mobile, profile):
    # 데스크톱도 소형 뷰포트(1024×640)로 달려 SwiftShader 부하를 줄이고, 캡처 때만 1440×900 으로 확장한다
    kw = dict(executable_path=H.CHROME, args=H.ARGS,
              viewport={'width': 844, 'height': 390} if mobile else {'width': 1024, 'height': 640},
              device_scale_factor=1, user_agent=H.MOBILE_UA if mobile else H.DESKTOP_UA)
    if mobile:
        kw['has_touch'] = True
        kw['is_mobile'] = True
    return pw.chromium.launch_persistent_context(profile, **kw)


def wait_game_ready(pg, tag, boot=True):
    t0 = time.time()
    if boot:
        pg.goto('http://127.0.0.1:%d%s?class=warrior&gender=m&name=%s&a1time=day&v3dscale=0.08' % (SERVER_PORT, URL_PATH, quote('아셀')),
                wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=200000, polling=400)
    tw = time.time()
    while time.time() - tw < 60:
        try:
            stw = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake || {}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch (e) {} } return { active: !!w.active, done: !!w.done, phase: o.phase }; } catch (e) { return { err: String(e && e.message || e) }; } }")
        except Exception:
            break
        if stw.get('err') or stw.get('done') or stw.get('phase') == 'free':
            break
        pg.wait_for_timeout(400)
    pg.wait_for_timeout(400)
    pg.wait_for_function("() => !!window.A1Hud && window.A1Hud.getMetrics && !!window.A1Hud.getMetrics()", timeout=90000, polling=250)
    try:
        pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} try { window.__A1_TIME_SCALE = 0.001; } catch (e) {} }")
    except Exception:
        pass
    pg.wait_for_timeout(1600)
    print('[%s] ready %.1fs' % (tag, time.time() - t0), flush=True)


JOB_UI_JS = r"""() => {
  const w = document.getElementById('a1JobWin');
  const fr = w ? w.querySelector('.jc-frame') : null;
  const R = fr ? fr.getBoundingClientRect() : null;
  const cards = Array.from(document.querySelectorAll('#a1JobWin .jc-v2-card')).map(c => {
    const img = c.querySelector('.jc-v2-art img');
    const cr = c.getBoundingClientRect();
    return { id: c.getAttribute('data-jc-branch'), role: c.getAttribute('data-jc-role'), cls: c.className,
      name: (c.querySelector('.jc-v2-name') || {}).textContent || '', roleTxt: (c.querySelector('.jc-v2-role') || {}).textContent || '',
      txt: c.innerText.replace(/\s+/g, ' ').trim(), img: img ? img.getAttribute('src') : null,
      imgOk: !!(img && img.complete && img.naturalWidth > 0), rect: [Math.round(cr.left), Math.round(cr.top), Math.round(cr.right), Math.round(cr.bottom)] };
  });
  const u = window.Act1JobChange.uiState();
  const btn = document.querySelector('#a1JobWin [data-jc-act="promote"], #a1JobWin [data-jc-act="change"]');
  const desc = document.querySelector('#a1JcDesc');
  return {
    open: u.open, visible: u.visible, tab: u.tab, sel: u.selBranch, cards: u.cards, texts: u.texts, confirm: u.confirm, note: u.note,
    descTxt: desc ? desc.innerText.replace(/\s+/g, ' ').trim() : '',
    descId: desc ? desc.getAttribute('data-jc-desc') : null,
    cardsDom: cards, btn: btn ? { act: btn.getAttribute('data-jc-act'), dis: btn.disabled, text: btn.textContent.trim() } : null,
    req: window.Act1JobChange.requirement(), h2: (document.querySelector('#a1JobWin .jc-v2-h') || {}).textContent || '',
    frame: R ? [Math.round(R.left), Math.round(R.top), Math.round(R.right), Math.round(R.bottom)] : null,
    vw: innerWidth, vh: innerHeight,
    inView: !!(R && R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5),
    overflow: fr ? { sh: fr.scrollHeight, ch: fr.clientHeight, sw: fr.scrollWidth, cw: fr.clientWidth } : null,
    tabs: Array.from(document.querySelectorAll('#a1JcTabs .jc-tab')).map(t => ({ k: t.getAttribute('data-jc-tab'), label: t.textContent.replace(/\s+/g, ' ').trim(), on: t.classList.contains('on') })),
  };
}"""

SHOP_UI_JS = r"""() => {
  const rows = Array.from(document.querySelectorAll('#a1JobWin .jc-row[data-jc-shop]')).map(r => {
    const img = r.querySelector('.pic img');
    return { id: r.getAttribute('data-jc-shop'), src: img ? img.getAttribute('src') : null, ok: !!(img && img.complete && img.naturalWidth > 0), txt: r.innerText.replace(/\s+/g, ' ').trim() };
  });
  const allImgs = Array.from(document.querySelectorAll('#a1JobWin .jc-row .pic img')).map(i => ({ src: i.getAttribute('src'), ok: !!(i.complete && i.naturalWidth > 0) }));
  const fr = document.querySelector('#a1JobWin .jc-frame');
  return { rows: rows, n: rows.length, allImgs: allImgs, sw: fr ? fr.scrollWidth : 0, cw: fr ? fr.clientWidth : 0, u: window.Act1JobChange.uiState() };
}"""

STASH_UI_JS = r"""() => {
  const w = document.getElementById('a1StashWin');
  const fr = w ? w.querySelector('.st-frame') : null;
  const R = fr ? fr.getBoundingClientRect() : null;
  const u = window.Act1SharedStash.uiState();
  const gridCarry = document.getElementById('a1StCarry');
  const gridStash = document.getElementById('a1StItems');
  const gs = gridCarry ? getComputedStyle(gridCarry) : null;
  const gs2 = gridStash ? getComputedStyle(gridStash) : null;
  const cell = (el) => ({ key: el.getAttribute('data-key'), side: el.getAttribute('data-side'), cls: el.className, has: el.getAttribute('data-has'), txt: el.innerText.replace(/\s+/g, ' ').trim(),
    img: el.querySelector('img') ? el.querySelector('img').getAttribute('src') : null, uid: el.getAttribute('data-uid') });
  const rectOf = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
  const ftabs = Array.from(document.querySelectorAll('#a1StTabs .st-ftab')).map(t => ({ k: t.getAttribute('data-st-tab'), label: t.textContent.trim(), cls: t.className, bg: getComputedStyle(t).backgroundImage, rect: rectOf(t) }));
  const head = document.querySelector('#a1StashWin .st-head');
  const panel = document.querySelector('#a1StashWin .st-panel');
  const footBtn = document.querySelector('#a1StashWin .st-actbtn');
  return {
    open: u.open, visible: u.visible, filter: u.filter, page: u.page, selectMode: u.selectMode, selSide: u.selSide, selCount: u.selCount,
    selCarry: u.selCarry, selStash: u.selStash, focus: u.focus, slots: u.slots, ledger: u.ledger, carryRows: u.carryRows, stashRows: u.stashRows,
    carryCells: u.carryCells, stashCells: u.stashCells, selectedCellCount: u.selectedCellCount, footText: u.footText, texts: u.texts, msg: u.msg, lastAction: u.lastAction,
    colsCarry: gs ? gs.gridTemplateColumns.split(' ').length : 0, colsStash: gs2 ? gs2.gridTemplateColumns.split(' ').length : 0,
    carry: Array.from(document.querySelectorAll('#a1StCarry .st-cell')).map(cell),
    stash: Array.from(document.querySelectorAll('#a1StItems .st-cell')).map(cell),
    ftabs: ftabs, pages: Array.from(document.querySelectorAll('#a1StPages .st-page')).map(p => ({ p: p.getAttribute('data-st-page'), txt: p.textContent.trim(), on: p.classList.contains('on'), rect: rectOf(p) })),
    selAllVis: (() => { const b = document.getElementById('a1StSelAll'); if (!b) return false; return getComputedStyle(b).display !== 'none'; })(),
    selAllTxt: (document.getElementById('a1StSelAll') || {}).textContent || '',
    selModeCls: (document.getElementById('a1StSelMode') || {}).className || '',
    footBtn: footBtn ? { text: footBtn.textContent.trim(), dis: footBtn.disabled, rect: rectOf(footBtn) } : null,
    headerHasFilterTabs: !!(head && head.querySelector('[data-st-tab]')),
    headerText: head ? head.innerText.replace(/\s+/g, ' ').trim() : '',
    frame: R ? [Math.round(R.left), Math.round(R.top), Math.round(R.right), Math.round(R.bottom)] : null,
    panelRect: rectOf(panel), gridRect: rectOf(gridStash), carryGridRect: rectOf(gridCarry), footRect: rectOf(document.getElementById('a1StFoot')),
    inView: !!(R && R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5),
    overflow: fr ? { sh: fr.scrollHeight, ch: fr.clientHeight, sw: fr.scrollWidth, cw: fr.clientWidth } : null,
    vw: innerWidth, vh: innerHeight,
    imgsBroken: Array.from(document.querySelectorAll('#a1StashWin img')).filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.getAttribute('src')).slice(0, 6),
  };
}"""


def static_checks():
    mg = H.MG
    html = open(os.path.join(mg, 'act1.html'), encoding='utf-8').read()
    add('static-wired-v3', all(s in html for s in ['act1_job_change.css?v=2', 'act1_job_change.js?v=3', 'act1_shared_stash.js?v=3']),
        'css?v=2 · job_change?v=3 · shared_stash?v=3')
    jc = open(os.path.join(mg, 'src', 'act1', 'act1_job_change.js'), encoding='utf-8').read()
    st = open(os.path.join(mg, 'src', 'act1', 'act1_shared_stash.js'), encoding='utf-8').read()
    add('static-promo-art-map', all(s in jc for s in ["assets/promotions/", "marksman: 'sharpshooter'", "blademaster: 'blade_dancer'", 'promotionArtUrl']), '10갈래 일러스트 매핑(marksman→sharpshooter · blademaster→blade_dancer)')
    add('static-max-slots-48', 'export const MAX_SLOTS = 48' in st and 'SLOTS_PER_PAGE = 24' in st and 'PAGE_COUNT = 2' in st and 'upgradeCanonSlots' in st, '48칸 2페이지 + 24칸→48칸 승계')
    add('static-batch-api', 'export function depositBatch' in st and 'export function withdrawBatch' in st and 'bookIconUrl' in st, '일괄 맡기기/꺼내기 + Batch 23 bookIconUrl 유지')
    bad = [k for k in ['eval(', 'new Function', 'fetch(', 'XMLHttpRequest'] if k in st or k in jc]
    add('static-no-danger', len(bad) == 0, 'danger=%s' % bad)
    try:
        import subprocess
        out = subprocess.run(['git', '-C', H.REPO, 'diff', '--name-only', 'origin/main'], capture_output=True, text=True, timeout=20).stdout
        changed = [l.strip() for l in out.splitlines() if l.strip()]
        allowed = {
            'medieval-guild/src/act1/act1_job_change.js', 'medieval-guild/src/act1/act1_job_change.css',
            'medieval-guild/src/act1/act1_shared_stash.js', 'medieval-guild/act1.html',
            'medieval-guild/qa/test_act1_job_change_v2_stash48.py',
        }
        extra = [c for c in changed if c not in allowed]
        forb = [c for c in changed if ('act1_companions' in c or 'act1_perf_lite' in c or c.startswith('medieval-guild/src/act2/'))]
        add('static-only-allowed-files', len(extra) == 0 and len(forb) == 0, 'changed=%s' % changed)
    except Exception as e:
        add('static-only-allowed-files', False, 'ERR:%s' % str(e)[:80])
    add('static-promo-assets-10', all(os.path.exists(os.path.join(mg, 'assets', 'promotions', n + '.png')) for n in ['shield_knight', 'berserker', 'lancer', 'ranger', 'sharpshooter', 'sage', 'archmage', 'assassin', 'blood_claw', 'blade_dancer']), 'assets/promotions 10장 존재')


def open_job_via_menu(pg):
    pg.evaluate("() => document.getElementById('a1MenuSettings').click()")
    pg.wait_for_timeout(380)
    pg.evaluate("() => { const b = document.getElementById('a1JcMenuBtn'); if (b) b.click(); }")
    pg.wait_for_timeout(450)


def run_desktop(pw, base, stage="job"):
    tag = "desktop"
    if stage == "job":
        shutil.rmtree(PROFILE_DESKTOP, ignore_errors=True)
        for suf in ('_bak_job', '_bak_stash'):
            shutil.rmtree(PROFILE_DESKTOP + suf, ignore_errors=True)
    ctx = launch_ctx(pw, False, PROFILE_DESKTOP)
    try:
        return _run_desktop_stage(ctx, tag, base, stage)
    except Exception:
        _merge_probe(RESULTS)
        raise
    finally:
        try:
            ctx.close()
        except Exception:
            pass


def _desktop_job(pg, tag, errs):

    init = pg.evaluate("() => ({ job: window.Act1JobChange ? window.Act1JobChange.info() : null, stash: window.Act1SharedStash ? window.Act1SharedStash.info() : null })")
    add('[%s] module-boot' % tag, bool(init['job']) and bool(init['stash']) and init['job']['catalogTotal'] == 65 and init['stash']['slots']['max'] == 48 and init['stash']['slots']['pages'] == 2,
        'job=%s stash=%s' % (init['job'] and init['job']['version'], init['stash'] and init['stash']['slots']))

    # ── 1. 전직 창 v2 — 메뉴 진입 · 내 직업 계열 3장만
    open_job_via_menu(pg)
    ui = pg.evaluate(JOB_UI_JS)
    ids = [c['id'] for c in ui['cardsDom']]
    add('[%s] job-v2-open-3class-cards' % tag, ui['visible'] and ui['cards'] == 3 and ids == ['shield_knight', 'berserker', 'lancer'] and ui['h2'].replace(' ', '') == '전사전직',
        'cards=%s h2=%s ids=%s' % (ui['cards'], ui['h2'], ids))
    add('[%s] job-v2-card-art-loaded' % tag, all(c['imgOk'] and c['img'] and '/assets/promotions/' in c['img'] for c in ui['cardsDom']),
        'imgs=%s' % [(c['id'], c['imgOk'], c['img']) for c in ui['cardsDom']])
    add('[%s] job-v2-card-text-name-role-only' % tag,
        all(c['name'] and c['roleTxt'] and len(c['txt'].split(' ')) <= 3 and c['role'] in ('방어', '광역', '돌진') for c in ui['cardsDom'])
        and [c['roleTxt'] for c in ui['cardsDom']] == ['방어', '광역', '돌진'],
        'cards=%s' % [(c['id'], c['name'], c['roleTxt'], c['txt']) for c in ui['cardsDom']])
    add('[%s] job-v2-only-my-class' % tag, not any(x in ui['texts'] for x in ['궁수', '마법사', '도적', '레인저', '명사수', '현자', '대마법사', '암살자', '혈조', '검무사']),
        'texts=%s' % ui['texts'].replace('\n', ' ')[:160])
    add('[%s] job-v2-default-select-first' % tag, ui['sel'] == 'shield_knight' and ui['cardsDom'][0]['cls'].find('sel') >= 0 and ui['descId'] == 'shield_knight',
        'sel=%s descId=%s' % (ui['sel'], ui['descId']))
    add('[%s] job-v2-desc-shield' % tag,
        all(x in ui['descTxt'] for x in ['한손검·도끼 + 방패', '방패로 막고 도발해 아군을 지키는 방벽', '대표 스킬', '방패 가격', '성채의 서약', '최종 전직', '성벽 수호기사']),
        'desc=%s' % ui['descTxt'][:200])
    lw = latin_words(ui['texts'] + ' ' + ui['confirm'] + ' ' + ui['note'])
    add('[%s] job-v2-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:6])
    add('[%s] job-v2-lv5-guard' % tag, ui['btn'] and ui['btn']['act'] == 'promote' and ui['btn']['dis'] is True and ui['btn']['text'] == '전직하기' and '레벨 1 / 5' in ui['confirm'],
        'btn=%s' % ui['btn'])

    # 카드 클릭 → 선택 발광 + 설명 동적 변경
    pg.evaluate("() => document.querySelector('#a1JobWin .jc-v2-card[data-jc-branch=\"berserker\"]').click()")
    pg.wait_for_timeout(300)
    ui2 = pg.evaluate(JOB_UI_JS)
    gid = [c['id'] for c in ui2['cardsDom'] if 'sel' in c['cls']]
    add('[%s] job-v2-card-click-desc-changes' % tag,
        ui2['sel'] == 'berserker' and gid == ['berserker'] and ui2['descId'] == 'berserker'
        and all(x in ui2['descTxt'] for x in ['양손 대검·도끼', '양손 대검으로 적을 휩쓰는 파괴자', '대지 가르기', '거신 처형', '혈풍의 파쇄자'])
        and '방패로 막고' not in ui2['descTxt'],
        'sel=%s desc=%s' % (ui2['sel'], ui2['descTxt'][:200]))

    # 스킬책 상점 탭 — Batch 23 책/두루마리 PNG 유지
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\"shop\"]').click()")
    pg.wait_for_timeout(400)
    shop = pg.evaluate(SHOP_UI_JS)
    book_rows = [r for r in shop['rows'] if r['src'] and 'b23-book-warrior-crimson' in r['src']]
    scroll_imgs = [i for i in shop['allImgs'] if i['src'] and 'b23-scroll-class-change' in i['src']]
    add('[%s] shop-tab-batch23-book-icons' % tag, shop['n'] == 9 and len(book_rows) == 9 and all(r['ok'] for r in book_rows) and len(scroll_imgs) == 1 and scroll_imgs[0]['ok'],
        'rows=%d book=%d scroll=%s broken=%s' % (shop['n'], len(book_rows), scroll_imgs, [r['id'] for r in shop['rows'] if not r['ok']]))
    add('[%s] shop-tab-no-weapon-icon-mix' % tag, not any(r['src'] and ('wpn-' in r['src'] or 'shield' in r['src']) for r in shop['allImgs']),
        'srcs=%s' % [r['src'].split('/')[-1] for r in shop['rows'][:3]])
    # 스킬책 구매 2권 + 전직 변경권 1장(스크롤 아이콘 확인용)
    pg.evaluate("() => { const A = window.A1; A.S.level = 5; A.S.gold = 3000; A.updateHud(); window.Act1JobChange.setTab('shop'); }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => document.querySelector('#a1JobWin [data-jc-act=\"buy-book\"][data-jc-arg=\"sk_shield_knight_shield_bash\"]').click()")
    pg.wait_for_timeout(400)
    pg.evaluate("() => document.querySelector('#a1JobWin [data-jc-act=\"buy-book\"][data-jc-arg=\"sk_shield_knight_iron_guard\"]').click()")
    pg.wait_for_timeout(400)
    pg.evaluate("() => document.querySelector('#a1JobWin [data-jc-act=\"buy-scroll\"]').click()")
    pg.wait_for_timeout(450)
    # 보유 스킬책 탭 아이콘 확인
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\"books\"]').click()")
    pg.wait_for_timeout(350)
    books_ui = pg.evaluate("""() => Array.from(document.querySelectorAll('#a1JobWin .jc-row[data-jc-book]')).map(r => { const i = r.querySelector('.pic img'); return { src: i ? i.getAttribute('src') : null, ok: !!(i && i.complete && i.naturalWidth > 0), txt: r.innerText.replace(/\\s+/g, ' ').trim() }; })""")
    add('[%s] books-tab-batch23-icons' % tag, len(books_ui) == 2 and all(b['src'] and 'b23-book-warrior-crimson' in b['src'] and b['ok'] for b in books_ui), 'rows=%s' % [(b['src'] or '').split('/')[-1] for b in books_ui])

    # ── 2. NPC 마를렌 전직 상담 → [전직하기] 활성 → 스크린샷 → 실제 버튼으로 전직 커밋
    pg.evaluate("""() => { const A = window.A1; A.mode = 'outdoor'; A.warp(8.0, 5.2); A.openNpcTalk('generalMerchant'); }""")
    pg.wait_for_timeout(400)
    npc = pg.evaluate("() => ({ jc: !!document.getElementById('npcActJobChange'), shop: !!document.getElementById('npcActSkillShop') })")
    pg.evaluate("""() => { const A = window.A1; A.mode = 'outdoor'; A.warp(8.0, 5.2); document.getElementById('npcActJobChange').click(); A.mode = 'indoor'; }""")
    pg.wait_for_timeout(400)
    ready = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); J.selectBranch('shield_knight'); const u = J.uiState(); const r = J.requirement(); const btn = document.querySelector('#a1JobWin [data-jc-act="promote"]'); const out = { confirm: u.confirm, req: r, btnDis: btn ? btn.disabled : null }; A.mode = 'indoor'; return out; }""")
    pg.wait_for_timeout(300)
    ui3 = pg.evaluate(JOB_UI_JS)
    add('[%s] job-v2-ready-at-npc' % tag, npc['jc'] and ready['req']['canPromote'] is True and ready['btnDis'] is False and ui3['btn'] and ui3['btn']['dis'] is False and ui3['btn']['text'] == '전직하기' and '접수됨' in ui3['confirm'] and '충족' in ui3['confirm'],
        'npc=%s btn=%s canPromote=%s confirm=%s' % (npc, ui3['btn'], ready['req']['canPromote'], ui3['confirm'][-90:]))
    # 스크린샷용 — outdoor NPC 접수 상태 유지(창은 indoor 위에 떠 있음). 배경은 어두운 오버레이.
    p = shot(pg, 'act1-job-change-v2-desktop.png')
    add('[%s] shot-job-v2-desktop' % tag, os.path.exists(p) and os.path.getsize(p) > 30000, p)
    prom = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); const btn = document.querySelector('#a1JobWin [data-jc-act="promote"]'); if (btn && !btn.disabled) btn.click(); A.mode = 'indoor'; return { info: J.info(), state: J.state() }; }""")
    hist = (prom['state'].get('job') or {}).get('history') or []
    add('[%s] job-v2-promote-committed' % tag, prom['info']['tier'] == 1 and prom['info']['branchId'] == 'shield_knight' and len(hist) == 1 and hist[0]['kind'] == 'PROMOTE_TIER_1',
        'tier=%s branch=%s hist=%s' % (prom['info']['tier'], prom['info']['branchName'], hist[:1]))
    # tier 1 — 현재 갈래 카드 cur · 다른 갈래 선택 시 [갈래 변경하기] 버튼
    pg.evaluate("() => window.Act1JobChange.setTab('job')")
    pg.wait_for_timeout(300)
    ui4 = pg.evaluate(JOB_UI_JS)
    cur_cards = [c['id'] for c in ui4['cardsDom'] if 'cur' in c['cls']]
    add('[%s] job-v2-after-promote-current-card' % tag, cur_cards == ['shield_knight'] and len(ui4['cardsDom']) == 3 and ui4['btn'] and ui4['btn']['act'] == 'change' and ui4['btn']['text'] == '현재 갈래' and ui4['btn']['dis'] is True,
        'cur=%s btn=%s' % (cur_cards, ui4['btn']))
    pg.evaluate("() => document.querySelector('#a1JobWin .jc-v2-card[data-jc-branch=\"lancer\"]').click()")
    pg.wait_for_timeout(250)
    ui5 = pg.evaluate(JOB_UI_JS)
    add('[%s] job-v2-change-tab-select' % tag, ui5['sel'] == 'lancer' and '창' in ui5['descTxt'] and '관통 찌르기' in ui5['descTxt'] and '철창의 선봉장' in ui5['descTxt'] and ui5['btn']['act'] == 'change' and ui5['btn']['dis'] is True,
        'sel=%s desc=%s btn=%s' % (ui5['sel'], ui5['descTxt'][:150], ui5['btn']))
    pg.evaluate("() => document.getElementById('a1JcClose').click()")
    pg.wait_for_timeout(200)

    # 저장 후 다음 단계(공유 창고)로 상태를 넘긴다
    pg.evaluate("() => { try { window.A1.saveNow(); } catch (e) {} }")
    pg.wait_for_timeout(700)


def _desktop_stash(pg, tag, errs):
    # ── 3. 공유 창고 48칸 격자 — 시드(장비·재료·스킬책·변경권)
    seed = pg.evaluate(r"""() => {
      const A = window.A1, J = window.Act1JobChange, S = window.Act1SharedStash;
      const g1 = A.qaGrantCatalog('u_leather_armor');
      const g2 = A.qaGrantCatalog('c_linen_tunic');
      A.S.mats.rustIron = 5; A.S.mats.roughLeather = 3; A.S.mats.herb = 2;
      A.updateHud();
      return { bp: A.S.backpack.map(x => x.name), mats: Object.assign({}, A.S.mats), job: J.info(), slots: S.slotsInfo() };
    }""")
    add('[%s] stash-seed-bag' % tag, len(seed['bp']) >= 2 and seed['mats']['rustIron'] == 5 and seed['job']['books'] == 2 and seed['job']['scrolls'] == 1,
        'bp=%s mats=%s books=%s scrolls=%s' % (seed['bp'], seed['mats'], seed['job']['books'], seed['job']['scrolls']))
    # 가방 → 공유 창고 버튼으로 열기
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(450)
    pg.evaluate("() => { const b = document.getElementById('a1BagStashBtn'); if (b) b.click(); }")
    pg.wait_for_timeout(500)
    sh = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-open-from-bag' % tag, sh['visible'] and sh['inView'] and sh['slots']['max'] == 48 and sh['slots']['pages'] == 2,
        'frame=%s slots=%s' % (sh['frame'], sh['slots']))
    add('[%s] stash-grid-6x4-24cells' % tag, sh['carryCells'] == 24 and sh['stashCells'] == 24 and sh['colsCarry'] == 6 and sh['colsStash'] == 6,
        'carryCells=%s stashCells=%s cols=%s/%s' % (sh['carryCells'], sh['stashCells'], sh['colsCarry'], sh['colsStash']))
    add('[%s] stash-folder-tabs-4-colored' % tag,
        [t['label'] for t in sh['ftabs']] == ['전체', '장비', '스킬책', '재료'] and all(t['k'] in t['cls'] for t in sh['ftabs'])
        and len(set(t['bg'] for t in sh['ftabs'])) == 4 and 'on' in [t for t in sh['ftabs'] if t['k'] == 'all'][0]['cls'],
        'tabs=%s uniqueBg=%d' % ([(t['label'], t['cls'].replace('st-ftab ', '')) for t in sh['ftabs']], len(set(t['bg'] for t in sh['ftabs']))))
    add('[%s] stash-header-no-duplicate-filter' % tag, sh['headerHasFilterTabs'] is False and not any(x in sh['headerText'] for x in ['전체', '장비', '스킬책', '재료']),
        'header=%s' % sh['headerText'])
    add('[%s] stash-pages-2' % tag, len(sh['pages']) == 2 and [p['txt'] for p in sh['pages']] == ['창고 1', '창고 2'] and sh['pages'][0]['on'] is True,
        'pages=%s' % [p['txt'] for p in sh['pages']])
    add('[%s] stash-no-broken-images' % tag, len(sh['imgsBroken']) == 0, 'broken=%s' % sh['imgsBroken'])
    lw = latin_words(sh['texts'])
    add('[%s] stash-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:6])

    # 단일 선택 하단 바 — 장비
    carry = sh['carry']
    gkey = next(c['key'] for c in carry if c['key'] and c['key'].startswith('g:'))
    pg.evaluate("(k) => document.querySelector('#a1StCarry .st-cell[data-key=\"' + k + '\"]').click()", gkey)
    pg.wait_for_timeout(250)
    s1 = pg.evaluate(STASH_UI_JS)
    add('[%s] single-select-gear-detail' % tag,
        s1['focus'] == {'side': 'carry', 'key': gkey} and s1['footBtn']['text'] == '맡기기' and s1['footBtn']['dis'] is False
        and any(x in s1['footText'] for x in ['방어 +', '공격 +', '능력치 없음']) and ('일반' in s1['footText'] or '고급' in s1['footText'] or '희귀' in s1['footText']),
        'focus=%s foot=%s' % (s1['focus'], s1['footText']))
    pg.evaluate("() => document.querySelector('#a1StashWin .st-actbtn').click()")
    pg.wait_for_timeout(450)
    s2 = pg.evaluate(STASH_UI_JS)
    after_g = pg.evaluate("() => ({ host: window.Act1SharedStash.state().host.items.map(h => ({ k: h.kind, key: h.key })), bp: window.A1.S.backpack.length })")
    add('[%s] single-deposit-gear' % tag, s2['slots']['used'] == 1 and s2['slots']['host'] == 1 and s2['stashRows'] == 1 and any(h['k'] == 'gear' for h in after_g['host']) and s2['focus'] is None,
        'slots=%s host=%s rows=%s' % (s2['slots'], after_g['host'], s2['stashRows']))

    # 단일 선택 — 스킬책 (직업·갈래 + 한 줄 효과)
    bkey = next(c['key'] for c in s2['carry'] if c['key'] and c['key'].startswith('b:'))
    pg.evaluate("(k) => document.querySelector('#a1StCarry .st-cell[data-key=\"' + k + '\"]').click()", bkey)
    pg.wait_for_timeout(250)
    s3 = pg.evaluate(STASH_UI_JS)
    add('[%s] single-select-book-detail' % tag,
        s3['focus'] and s3['focus']['key'] == bkey and s3['footBtn']['text'] == '맡기기'
        and '방패기사' in s3['footText'] and any(x in s3['footText'] for x in ['방패', '기절', '밀치기', '도발', '반격'])
        and ('b23-book-warrior-crimson' in (next(c for c in s3['carry'] if c['key'] == bkey)['img'] or '')),
        'foot=%s img=%s' % (s3['footText'], next(c for c in s3['carry'] if c['key'] == bkey)['img']))
    pg.evaluate("() => document.querySelector('#a1StashWin .st-actbtn').click()")
    pg.wait_for_timeout(450)
    s4 = pg.evaluate(STASH_UI_JS)
    add('[%s] single-deposit-book' % tag, s4['slots']['used'] == 2 and s4['slots']['canon'] == 1 and s4['ledger']['revision'] == 1 and s4['stashRows'] == 2,
        'slots=%s ledger=%s' % (s4['slots'], s4['ledger']))

    # 단일 선택 — 전직 변경권 (전용 두루마리 아이콘 + 효과 1줄)
    skey = next(c['key'] for c in s4['carry'] if c['key'] and c['key'].startswith('s:'))
    pg.evaluate("(k) => document.querySelector('#a1StCarry .st-cell[data-key=\"' + k + '\"]').click()", skey)
    pg.wait_for_timeout(250)
    s5 = pg.evaluate(STASH_UI_JS)
    scroll_cell = next(c for c in s5['carry'] if c['key'] == skey)
    add('[%s] single-select-scroll-detail' % tag,
        '전직 변경권' in s5['footText'] and '희귀' in s5['footText'] and '같은 직업 안에서 갈래 변경' in s5['footText']
        and 'b23-scroll-class-change' in (scroll_cell['img'] or ''),
        'foot=%s img=%s' % (s5['footText'], scroll_cell['img']))
    pg.evaluate("() => document.querySelector('#a1StashWin .st-actbtn').click()")
    pg.wait_for_timeout(450)
    s6 = pg.evaluate(STASH_UI_JS)
    add('[%s] single-deposit-scroll' % tag, s6['slots']['used'] == 3 and s6['slots']['canon'] == 2 and s6['stashRows'] == 3, 'slots=%s' % s6['slots'])

    # 단일 선택 — 재료 (보유 ×N · 강화/복구/요리 재료)
    mkey = next(c['key'] for c in s6['carry'] if c['key'] and c['key'].startswith('m:'))
    pg.evaluate("(k) => document.querySelector('#a1StCarry .st-cell[data-key=\"' + k + '\"]').click()", mkey)
    pg.wait_for_timeout(250)
    s7 = pg.evaluate(STASH_UI_JS)
    add('[%s] single-select-material-detail' % tag, '보유 ×' in s7['footText'] and '강화/복구/요리 재료' in s7['footText'], 'foot=%s' % s7['footText'])
    pg.evaluate("() => document.querySelector('#a1StashWin .st-actbtn').click()")
    pg.wait_for_timeout(450)
    s8 = pg.evaluate(STASH_UI_JS)
    add('[%s] single-deposit-material' % tag, s8['slots']['used'] == 4 and s8['slots']['host'] == 2 and s8['stashRows'] == 4, 'slots=%s' % s8['slots'])

    # 스킬책 탭 필터 — Batch 23 책 아이콘 + 좌우 동기화
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"book\"]').click()")
    pg.wait_for_timeout(350)
    f1 = pg.evaluate(STASH_UI_JS)
    book_cells = [c for c in f1['stash'] if c['has'] == '1']
    add('[%s] filter-book-sync-and-icons' % tag,
        f1['filter'] == 'book' and f1['stashRows'] == 2 and f1['carryRows'] == 1 and all(c['img'] and ('b23-book-' in c['img'] or 'b23-scroll-' in c['img']) for c in book_cells)
        and all(c['img'] and ('b23-book-' in c['img'] or 'b23-scroll-' in c['img']) for c in f1['carry'] if c['has'] == '1')
        and 'on' in next(t for t in f1['ftabs'] if t['k'] == 'book')['cls'],
        'stashCells=%s carryCells=%s imgs=%s' % (f1['stashRows'], f1['carryRows'], [c['img'].split('/')[-1] for c in book_cells]))
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"gear\"]').click()")
    pg.wait_for_timeout(300)
    f2 = pg.evaluate(STASH_UI_JS)
    add('[%s] filter-gear-sync' % tag, f2['filter'] == 'gear' and f2['stashRows'] == 1 and f2['carryRows'] == 1 and 'on' in next(t for t in f2['ftabs'] if t['k'] == 'gear')['cls'],
        'stash=%s carry=%s' % (f2['stashRows'], f2['carryRows']))
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"material\"]').click()")
    pg.wait_for_timeout(300)
    f3 = pg.evaluate(STASH_UI_JS)
    add('[%s] filter-material-sync' % tag, f3['filter'] == 'material' and f3['stashRows'] == 1 and f3['carryRows'] == 2, 'stash=%s carry=%s' % (f3['stashRows'], f3['carryRows']))
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"all\"]').click()")
    pg.wait_for_timeout(300)
    f4 = pg.evaluate(STASH_UI_JS)
    add('[%s] filter-all-back' % tag, f4['filter'] == 'all' and f4['stashRows'] == 4 and f4['page'] == 0, 'stash=%s' % f4['stashRows'])

    # 페이지 2 빈 상태 → 다시 창고 1
    pg.evaluate("() => document.querySelector('#a1StPages [data-st-page=\"1\"]').click()")
    pg.wait_for_timeout(300)
    pg2 = pg.evaluate(STASH_UI_JS)
    add('[%s] page2-empty-at-4items' % tag, pg2['page'] == 1 and pg2['stashRows'] == 0 and pg2['pages'][1]['on'] is True, 'page=%s rows=%s' % (pg2['page'], pg2['stashRows']))
    pg.evaluate("() => document.querySelector('#a1StPages [data-st-page=\"0\"]').click()")
    pg.wait_for_timeout(250)

    # ── 4. 그룹 선택 — [선택] → 2칸 → [2개 한 번에 꺼내기] → 스크린샷
    # 화면용으로 몇 개 더 맡겨 8칸 정도로
    pg.evaluate(r"""() => {
      const A = window.A1, J = window.Act1JobChange, S = window.Act1SharedStash;
      const bk = J.qaGrantBook('sk_berserker_whirlwind_arc'); S.depositBook(bk.uid);
      const g = A.qaGrantCatalog('r_plate_cuirass'); if (g) S.depositGear(A.S.backpack.length - 1);
      S.depositMaterial('roughLeather', 2);
      S.open(); S.setSelectMode(true);
    }""")
    pg.wait_for_timeout(450)
    sh2 = pg.evaluate(STASH_UI_JS)
    sc = [c['key'] for c in sh2['stash'] if c['has'] == '1'][:2]
    for k in sc:
        pg.evaluate("(k) => document.querySelector('#a1StItems .st-cell[data-key=\"' + k + '\"]').click()", k)
        pg.wait_for_timeout(220)
    sh3 = pg.evaluate(STASH_UI_JS)
    add('[%s] group-select-2-cells' % tag,
        sh3['selectMode'] is True and sh3['selCount'] == 2 and sh3['selectedCellCount'] == 2 and len(sh3['selStash']) == 2
        and all('sel' in c['cls'] for c in sh3['stash'] if c['key'] in sc) and '2개 선택됨' in sh3['footText'] and sh3['footBtn']['text'] == '2개 한 번에 꺼내기' and sh3['footBtn']['dis'] is False,
        'sel=%s count=%s foot=%s btn=%s' % (sh3['selStash'], sh3['selectedCellCount'], sh3['footText'], sh3['footBtn']))
    add('[%s] group-select-all-btn-visible' % tag, sh3['selAllVis'] is True and sh3['selAllTxt'].strip() == '전체 선택' and 'on' in sh3['selModeCls'], 'allVis=%s mode=%s' % (sh3['selAllVis'], sh3['selModeCls']))
    p = shot(pg, 'act1-shared-stash-48grid-desktop.png')
    add('[%s] shot-stash-desktop' % tag, os.path.exists(p) and os.path.getsize(p) > 30000, p)
    before = sh3['slots']
    pg.evaluate("() => document.querySelector('#a1StashWin .st-actbtn').click()")
    pg.wait_for_timeout(600)
    sh4 = pg.evaluate(STASH_UI_JS)
    add('[%s] group-withdraw-2' % tag, sh4['slots']['used'] == before['used'] - 2 and sh4['selCount'] == 0 and sh4['selectedCellCount'] == 0 and sh4['lastAction'] and sh4['lastAction']['act'] == 'withdraw-batch' and sh4['lastAction']['moved'] == 2,
        'before=%s after=%s last=%s' % (before, sh4['slots'], sh4['lastAction']))

    # [전체 선택] — 가방 쪽 전체 선택 → [N개 한 번에 맡기기]
    carry_cells0 = [c for c in sh4['carry'] if c['has'] == '1']
    pg.evaluate("() => { const c = document.querySelector('#a1StCarry .st-cell.has'); if (c) c.click(); }")
    pg.wait_for_timeout(200)
    pg.evaluate("() => document.getElementById('a1StSelAll').click()")
    pg.wait_for_timeout(300)
    sh5 = pg.evaluate(STASH_UI_JS)
    add('[%s] select-all-carry' % tag, sh5['selSide'] == 'carry' and sh5['selCount'] == len(carry_cells0) and sh5['selCount'] >= 4
        and ('%d개 한 번에 맡기기' % len(carry_cells0)) == sh5['footBtn']['text'] and '%d개 선택됨' % len(carry_cells0) in sh5['footText'],
        'carry=%d sel=%s btn=%s foot=%s' % (len(carry_cells0), sh5['selCount'], sh5['footBtn'], sh5['footText'][:120]))
    used_before = sh5['slots']['used']
    pg.evaluate("() => document.querySelector('#a1StashWin .st-actbtn').click()")
    pg.wait_for_timeout(800)
    sh6 = pg.evaluate(STASH_UI_JS)
    add('[%s] select-all-carry-deposit' % tag, sh6['slots']['used'] >= used_before + len(carry_cells0) - 1 and sh6['slots']['used'] <= used_before + len(carry_cells0) and sh6['carryRows'] == 0 and sh6['lastAction'] and sh6['lastAction']['act'] == 'deposit-batch' and sh6['lastAction']['moved'] == len(carry_cells0),
        'before=%s after=%s moved=%s carryRows=%s (같은 재료 스택 합치기 허용)' % (used_before, sh6['slots']['used'], sh6['lastAction'] and sh6['lastAction']['moved'], sh6['carryRows']))

    # 선택 모드 끄기 → 전체 선택 버튼 숨김
    pg.evaluate("() => document.getElementById('a1StSelMode').click()")
    pg.wait_for_timeout(250)
    sh7 = pg.evaluate(STASH_UI_JS)
    add('[%s] select-mode-off' % tag, sh7['selectMode'] is False and sh7['selAllVis'] is False, 'mode=%s allVis=%s' % (sh7['selectMode'], sh7['selAllVis']))
    # 닫고 저장
    pg.evaluate("() => document.getElementById('a1StClose').click()")
    pg.wait_for_timeout(300)
    pg.evaluate("() => { if (window.A1.bagOpen) window.A1.closeBag(); try { window.A1.saveNow(); } catch (e) {} }")
    pg.wait_for_timeout(600)



def _desktop_reload(pg, tag, errs):
    # ── 5. 새로고침 복원 (같은 프로필 · 같은 origin)
    rl = pg.evaluate("""() => { const J = window.Act1JobChange, S = window.Act1SharedStash; const raw = JSON.parse(window.localStorage.getItem('darksalt_shared_stash_v1') || '{}'); const a = S.info(); const r = S.reload(); const st = S.state(); return { job: J.info(), a: a, r: r, rawDigest: raw.canon && raw.canon.digest, canonMax: st.canon.maxSlots, used: r.slots.used }; }""")
    add('[%s] reload-job-restored' % tag, rl['job']['tier'] == 1 and rl['job']['branchId'] == 'shield_knight' and rl['job']['branchName'] == '방패기사',
        'tier=%s branch=%s' % (rl['job']['tier'], rl['job']['branchName']))
    add('[%s] reload-stash-restored' % tag, rl['a']['slots']['used'] == 10 and rl['used'] == 10 and rl['canonMax'] == 48
        and rl['a']['ledger']['digest'] == rl['rawDigest'] == rl['r']['ledger']['digest'] and rl['a']['ledger']['revision'] == rl['r']['ledger']['revision'],
        'used=%s max=%s rev=%s digest=%s/%s' % (rl['used'], rl['a']['slots']['max'], rl['r']['ledger']['revision'], rl['a']['ledger']['digest'], rl['r']['ledger']['digest']))

    # ── 6. 48칸 용량 — 30권 추가 맡기기(24칸 초과) · 창고 2페이지 표시
    cap = pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.Act1SharedStash;
      const ids = J.catalog().map(c => c.skillId);
      const out = { granted: 0, keys: [] };
      // 서로 다른 스킬책 30종 — qaGrantBook 으로 가방에 넣고 일괄 맡기기
      const uniq = [];
      for (const id of ids) { if (uniq.length >= 30) break; if (uniq.indexOf(id) >= 0) continue; uniq.push(id); }
      for (const id of uniq) { const g = J.qaGrantBook(id); if (g && g.ok) { out.granted += 1; out.keys.push('b:' + g.uid); } }
      const before = S.slotsInfo();
      const r = S.depositBatch(out.keys);
      const after = S.slotsInfo();
      return { granted: out.granted, before: before, r: r, after: after, canonMax: S.state().canon.maxSlots, canonN: S.state().canon.items.length };
    }""")
    add('[%s] capacity-gt24-deposit' % tag, cap['granted'] >= 30 and cap['r']['moved'] == 30 and cap['after']['used'] == cap['before']['used'] + 30 and cap['after']['canon'] > 24 and cap['canonMax'] == 48,
        'before=%s moved=%s after=%s canonMax=%s' % (cap['before']['used'], cap['r']['moved'], cap['after']['used'], cap['canonMax']))
    pg.evaluate("() => { window.Act1SharedStash.open(); }")
    pg.wait_for_timeout(500)
    pg.evaluate("() => document.querySelector('#a1StPages [data-st-page=\"1\"]').click()")
    pg.wait_for_timeout(350)
    p2 = pg.evaluate(STASH_UI_JS)
    add('[%s] page2-shows-48grid-items' % tag, p2['page'] == 1 and p2['stashRows'] > 0 and p2['stashCells'] == 24 and p2['slots']['used'] > 24,
        'page=%s rows=%s cells=%s used=%s' % (p2['page'], p2['stashRows'], p2['stashCells'], p2['slots']['used']))
    # 창고 2페이지 아이템 단일 선택 → 3D 책 아이콘
    first2 = next(c for c in p2['stash'] if c['has'] == '1')
    pg.evaluate("(k) => document.querySelector('#a1StItems .st-cell[data-key=\"' + k + '\"]').click()", first2['key'])
    pg.wait_for_timeout(250)
    p2s = pg.evaluate(STASH_UI_JS)
    add('[%s] page2-item-detail' % tag, p2s['focus'] and p2s['focus']['key'] == first2['key'] and 'b23-' in (first2['img'] or '') and '스킬책' in p2s['footText'],
        'img=%s foot=%s' % (first2['img'], p2s['footText'][:120]))
    pg.evaluate("() => document.getElementById('a1StClose').click()")
    pg.wait_for_timeout(250)

    # ── 7. 기존 24칸 세이브 → 48칸 자동 승계 (원장 재입고) + 25번째 입고 성공
    mig = pg.evaluate(r"""async () => {
      const L = await import('/medieval-guild/src/gemini/batch12_v1/shared_stash_ledger_v1.mjs');
      const J = window.Act1JobChange, S = window.Act1SharedStash;
      const accountId = 'acct_local_main';
      const chars = ['char_warrior', 'char_ranger', 'char_mage', 'char_rogue'];
      let st = L.createSharedStashState({ accountId, characterIds: chars, maxSlots: 24 }).state;
      const ids = J.catalog().map(c => c.skillId).slice(0, 24);
      const uids = [];
      for (let i = 0; i < 24; i++) {
        const sk = J.catalog().find(c => c.skillId === ids[i]);
        const uid = 'old_b' + (i + 1).toString(36);
        const r = L.depositToSharedStash(st, { accountId, characterId: 'char_warrior', txId: 'oldtx' + i, expectedRevision: st.revision, item: { itemUid: uid, itemId: sk.itemId, qty: 1 } });
        if (r && r.ok) { st = r.state; uids.push(uid); }
      }
      const ser = L.serializeSharedStash(st);
      const oldRaw = { v: 1, accountId, maxSlots: 24, canon: { revision: st.revision, digest: st.stateDigest, json: ser.json },
        host: { seq: 1, items: [{ uid: 'st_g1', kind: 'gear', key: 'u_leather_armor', name: '무두질 가죽 흉갑', qty: 1, depositedBy: 'char_warrior', snapshot: { id: 'u_leather_armor', name: '무두질 가죽 흉갑', rarity: 'uncommon', stats: { def: 12 } } }] },
        txSeq: 30, receiptSeq: 0, stats: { deposits: 24, withdrawals: 0, last: null }, updatedAt: Date.now() };
      window.localStorage.setItem('darksalt_shared_stash_v1', JSON.stringify(oldRaw));
      const info0 = S.reload();
      const after = S.state();
      const uidSetPreserved = uids.every(u => after.canon.items.some(it => it.itemUid === u));
      const orderPreserved = uids.every((u, i) => after.canon.items[i] && after.canon.items[i].itemUid === u);
      // 25번째 책 입고 — 기존 24칸 한도였다면 실패했을 칸
      const g = J.qaGrantBook('sk_shield_knight_citadel_judgment');
      const dep25 = S.depositBook(g.uid);
      const info25 = S.info();
      return { oldMax: 24, oldItems: 24, info0: info0, canonMax: after.canon.maxSlots, canonRev: after.canon.revision,
        preserved: uidSetPreserved, order: orderPreserved, hostN: after.host.items.length, hostKey: after.host.items[0] && after.host.items[0].key,
        digest: after.canon.stateDigest, dep25: dep25, used25: info25.slots.used, canon25: info25.slots.canon, max25: info25.slots.max };
    }""")
    add('[%s] migrate-24to48-preserves-items' % tag,
        mig['info0']['slots']['max'] == 48 and mig['canonMax'] == 48 and mig['preserved'] is True and mig['order'] is True
        and mig['hostN'] == 1 and mig['hostKey'] == 'u_leather_armor' and mig['canonRev'] == 24 and re.match(r'^[0-9a-f]{32}$', mig['digest'] or ''),
        'max=%s canonMax=%s preserved=%s order=%s host=%s rev=%s' % (mig['info0']['slots']['max'], mig['canonMax'], mig['preserved'], mig['order'], mig['hostKey'], mig['canonRev']))
    add('[%s] migrate-25th-deposit-ok' % tag, mig['dep25'].get('ok') is True and mig['used25'] == 26 and mig['canon25'] == 25 and mig['max25'] == 48,
        'dep25=%s used=%s canon=%s max=%s' % (str(mig['dep25'])[:140], mig['used25'], mig['canon25'], mig['max25']))
    # 다시 reload — 승계본 digest 대조 복원
    mig2 = pg.evaluate("() => { const S = window.Act1SharedStash; const a = S.info(); const st = S.state().canon; const r = S.reload(); return { before: a.ledger, after: r.ledger, canonMax: S.state().canon.maxSlots, used: S.slotsInfo().used }; }")
    add('[%s] migrate-persisted-reload' % tag, mig2['before']['digest'] == mig2['after']['digest'] and mig2['canonMax'] == 48 and mig2['used'] == 26,
        'digest=%s/%s max=%s used=%s' % (mig2['before']['digest'], mig2['after']['digest'], mig2['canonMax'], mig2['used']))

    # ── 8. 다른 직업 3종(궁수·마법사·도적) — 내 계열만 · 일러스트 매핑(sharpshooter/blade_dancer 포함)
    oth = pg.evaluate(r"""async () => {
      const A = window.A1, J = window.Act1JobChange;
      const expect = { ranger: ['ranger', 'marksman'], mage: ['sage', 'archmage'], rogue: ['assassin', 'blood_claw', 'blademaster'] };
      const out = {};
      for (const cls of ['ranger', 'mage', 'rogue']) {
        A.S.classId = cls; J.reload(); J.open({ atNpc: false, tab: 'job' });
        const imgs = Array.from(document.querySelectorAll('#a1JobWin .jc-v2-card img'));
        await Promise.all(imgs.map(im => (im.complete && im.naturalWidth > 0) ? Promise.resolve() : new Promise(res => { im.onload = res; im.onerror = res; setTimeout(res, 4000); })));
        const cards = Array.from(document.querySelectorAll('#a1JobWin .jc-v2-card')).map(c => ({ id: c.getAttribute('data-jc-branch'), role: c.getAttribute('data-jc-role'),
          art: (c.querySelector('img') || {}).getAttribute('src') || '', ok: !!(c.querySelector('img') && c.querySelector('img').complete && c.querySelector('img').naturalWidth > 0), txt: c.innerText.replace(/\s+/g, ' ').trim() }));
        const u = J.uiState();
        out[cls] = { ids: cards.map(c => c.id), cards: cards, desc: u.confirm.replace(/\s+/g, ' ').trim(), h2: (document.querySelector('#a1JobWin .jc-v2-h') || {}).textContent || '' };
        J.close();
      }
      A.S.classId = 'warrior'; J.reload();
      return out;
    }""")
    add('[%s] job-v2-other-classes-my-branches' % tag,
        oth['ranger']['ids'] == ['ranger', 'marksman'] and oth['mage']['ids'] == ['sage', 'archmage'] and oth['rogue']['ids'] == ['assassin', 'blood_claw', 'blademaster']
        and oth['ranger']['h2'].replace(' ', '') == '궁수전직' and oth['mage']['h2'].replace(' ', '') == '마법사전직' and oth['rogue']['h2'].replace(' ', '') == '도적전직',
        'ids=%s/%s/%s' % (oth['ranger']['ids'], oth['mage']['ids'], oth['rogue']['ids']))
    add('[%s] job-v2-other-classes-art-and-roles' % tag,
        [c['art'].split('/')[-1] for c in oth['ranger']['cards']] == ['ranger.png', 'sharpshooter.png'] and [c['role'] for c in oth['ranger']['cards']] == ['연사', '저격']
        and [c['art'].split('/')[-1] for c in oth['mage']['cards']] == ['sage.png', 'archmage.png'] and [c['role'] for c in oth['mage']['cards']] == ['지원', '폭격']
        and [c['art'].split('/')[-1] for c in oth['rogue']['cards']] == ['assassin.png', 'blood_claw.png', 'blade_dancer.png'] and [c['role'] for c in oth['rogue']['cards']] == ['암습', '출혈', '회전']
        and all(c['ok'] for cls in oth.values() for c in cls['cards']),
        'arts=%s/%s/%s ok=%s roles=%s' % ([c['art'].split('/')[-1] for c in oth['ranger']['cards']], [c['art'].split('/')[-1] for c in oth['mage']['cards']], [c['art'].split('/')[-1] for c in oth['rogue']['cards']],
          [c['ok'] for cls in oth.values() for c in cls['cards']], [[c['role'] for c in oth[k]['cards']] for k in ('ranger', 'mage', 'rogue')]))
    add('[%s] job-v2-other-classes-desc' % tag,
        all(x in oth['ranger']['desc'] for x in ['단궁 + 화살통', '빠른 연사와 도약', '연사 화살', '질풍 난사', '바람추적 사냥꾼'])
        and all(x in oth['mage']['desc'] for x in ['완드 + 마법서', '보호막과 룬', '마력 탄환', '대현자의 권능', '비전 서고장'])
        and all(x in oth['rogue']['desc'] for x in ['단검 + 단검 (쌍검)', '은신과 배후', '급소 찌르기', '밤의 처형', '그림자 송곳니']),
        'ranger=%s | mage=%s | rogue=%s' % (oth['ranger']['desc'][:120], oth['mage']['desc'][:100], oth['rogue']['desc'][:120]))



def _run_desktop_stage(ctx, tag, base, stage):
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    wait_game_ready(pg, tag, boot=True)
    if stage == "job":
        _desktop_job(pg, tag, errs)
    elif stage == "stash":
        _desktop_stash(pg, tag, errs)
    else:
        _desktop_reload(pg, tag, errs)
    errs_f = [e for e in errs if "GLTFLoader" not in e]
    add("[%s] console-errors-0" % tag, len(errs_f) == 0, "errors=%s" % errs_f[:6])
    add("[%s] pageerror-0" % tag, not any(e.startswith("pageerror") for e in errs), "errors=%s" % errs[:6])

def run_mobile(pw, base):
    tag = 'mobile'
    shutil.rmtree(PROFILE_MOBILE, ignore_errors=True)
    ctx = launch_ctx(pw, True, PROFILE_MOBILE)
    try:
        return _run_mobile_inner(ctx, tag, base)
    except Exception:
        _merge_probe(RESULTS)
        raise
    finally:
        try:
            ctx.close()
        except Exception:
            pass


def _run_mobile_inner(ctx, tag, base):
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    wait_game_ready(pg, tag, boot=True)

    # 전직 창 v2 (모바일 844×390)
    open_job_via_menu(pg)
    ui = pg.evaluate(JOB_UI_JS)
    add('[%s] job-v2-3cards-fit' % tag, ui['visible'] and ui['cards'] == 3 and ui['inView'] and ui['overflow'] and ui['overflow']['sw'] <= ui['overflow']['cw'] + 1
        and all(c['imgOk'] for c in ui['cardsDom']) and [c['id'] for c in ui['cardsDom']] == ['shield_knight', 'berserker', 'lancer'],
        'cards=%s frame=%s overflow=%s inView=%s' % (ui['cards'], ui['frame'], ui['overflow'], ui['inView']))
    add('[%s] job-v2-cards-inside-frame' % tag, all(c['rect'][0] >= ui['frame'][0] - 1 and c['rect'][2] <= ui['frame'][2] + 1 for c in ui['cardsDom']),
        'rects=%s frame=%s' % ([c['rect'] for c in ui['cardsDom']], ui['frame']))
    pg.evaluate("() => document.querySelector('#a1JobWin .jc-v2-card[data-jc-branch=\"berserker\"]').click()")
    pg.wait_for_timeout(300)
    ui2 = pg.evaluate(JOB_UI_JS)
    add('[%s] job-v2-click-desc' % tag, ui2['sel'] == 'berserker' and '대지 가르기' in ui2['descTxt'] and '혈풍의 파쇄자' in ui2['descTxt'] and ui2['btn'] and ui2['btn']['dis'] is True,
        'sel=%s desc=%s btn=%s' % (ui2['sel'], ui2['descTxt'][:140], ui2['btn']))
    lw = latin_words(ui2['texts'] + ' ' + ui2['confirm'] + ' ' + ui2['note'])
    add('[%s] job-v2-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:5])
    p = shot(pg, 'act1-job-change-v2-mobile.png')
    add('[%s] shot-job-v2-mobile' % tag, os.path.exists(p) and os.path.getsize(p) > 20000, p)
    # 상점 탭 가로 넘침 0 · 아이콘 유지
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\"shop\"]').click()")
    pg.wait_for_timeout(350)
    shop = pg.evaluate(SHOP_UI_JS)
    add('[%s] shop-tab-fit-books' % tag, shop['n'] == 9 and shop['sw'] <= shop['cw'] + 1 and all(r['ok'] for r in shop['rows'] if r['src'] and 'b23-book-' in r['src']),
        'rows=%d sw=%d cw=%d' % (shop['n'], shop['sw'], shop['cw']))
    pg.evaluate("() => document.getElementById('a1JcClose').click()")
    pg.wait_for_timeout(250)

    # 공유 창고 (모바일) — 시드 후 가방 버튼 진입
    pg.evaluate(r"""() => {
      const A = window.A1, J = window.Act1JobChange, S = window.Act1SharedStash;
      A.S.gold = 2000; A.updateHud();
      J.buyChangeScroll();
      J.qaGrantBook('sk_shield_knight_shield_bash');
      J.qaGrantBook('sk_berserker_whirlwind_arc');
      A.qaGrantCatalog('u_leather_armor'); A.qaGrantCatalog('c_linen_tunic');
      A.S.mats.rustIron = 5; A.S.mats.roughLeather = 4; A.S.mats.herb = 2; A.updateHud();
      S.depositBook(J.state().scrolls[Object.keys(J.state().scrolls)[0]].uid);
      S.depositBook(J.state().books[0].uid);
      S.depositMaterial('rustIron', 3);
      S.depositGear(A.S.backpack.length - 1);
    }""")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(450)
    pg.evaluate("() => { const b = document.getElementById('a1BagStashBtn'); if (b) b.click(); }")
    pg.wait_for_timeout(550)
    sh = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-open-fit' % tag, sh['visible'] and sh['inView'] and sh['slots']['max'] == 48 and sh['slots']['used'] == 4 and sh['carryCells'] == 24 and sh['stashCells'] == 24,
        'frame=%s slots=%s cells=%s/%s used=%s' % (sh['frame'], sh['slots'], sh['carryCells'], sh['stashCells'], sh['slots']['used']))
    add('[%s] stash-no-overflow' % tag, sh['overflow'] and sh['overflow']['sw'] <= sh['overflow']['cw'] + 1 and sh['overflow']['sh'] <= sh['overflow']['ch'] + 1,
        'overflow=%s' % sh['overflow'])
    add('[%s] stash-parts-in-frame' % tag,
        all(t['rect'][0] >= sh['frame'][0] - 1 and t['rect'][2] <= sh['frame'][2] + 1 for t in sh['ftabs'])
        and sh['footBtn']['rect'][2] <= sh['frame'][2] + 1 and sh['footBtn']['rect'][3] <= sh['frame'][3] + 1
        and sh['gridRect'][2] <= sh['panelRect'][2] + 1 and sh['carryGridRect'][0] >= sh['frame'][0] - 1,
        'ftabs=%s footBtn=%s frame=%s panel=%s grid=%s carryGrid=%s' % ([t['rect'] for t in sh['ftabs']], sh['footBtn']['rect'], sh['frame'], sh['panelRect'], sh['gridRect'], sh['carryGridRect']))
    add('[%s] stash-folder-tabs-and-pages' % tag, [t['label'] for t in sh['ftabs']] == ['전체', '장비', '스킬책', '재료'] and [p['txt'] for p in sh['pages']] == ['창고 1', '창고 2'] and sh['headerHasFilterTabs'] is False,
        'tabs=%s pages=%s' % ([t['label'] for t in sh['ftabs']], [p['txt'] for p in sh['pages']]))
    add('[%s] stash-no-broken-images' % tag, len(sh['imgsBroken']) == 0, 'broken=%s' % sh['imgsBroken'])
    lw = latin_words(sh['texts'])
    add('[%s] stash-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:6])
    # 선택 모드에서 창고 2칸 선택 → 2개 한 번에 꺼내기 + 스크린샷
    pg.evaluate("() => document.getElementById('a1StSelMode').click()")
    pg.wait_for_timeout(250)
    sh1 = pg.evaluate(STASH_UI_JS)
    keys = [c['key'] for c in sh1['stash'] if c['has'] == '1'][:2]
    for k in keys:
        pg.evaluate("(k) => document.querySelector('#a1StItems .st-cell[data-key=\"' + k + '\"]').click()", k)
        pg.wait_for_timeout(200)
    sh2 = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-group-select-2-mobile' % tag, sh2['selCount'] == 2 and sh2['selectedCellCount'] == 2 and '2개 선택됨' in sh2['footText'] and sh2['footBtn']['text'] == '2개 한 번에 꺼내기',
        'sel=%s foot=%s btn=%s' % (sh2['selCount'], sh2['footText'], sh2['footBtn']))
    p = shot(pg, 'act1-shared-stash-48grid-mobile.png')
    add('[%s] shot-stash-mobile' % tag, os.path.exists(p) and os.path.getsize(p) > 20000, p)
    # 필터 재료 탭 → 좌우 동기화
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"material\"]').click()")
    pg.wait_for_timeout(300)
    shm = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-filter-material-mobile' % tag, shm['filter'] == 'material' and shm['stashRows'] == 1 and shm['carryRows'] == 3, 'stash=%s carry=%s' % (shm['stashRows'], shm['carryRows']))
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"book\"]').click()")
    pg.wait_for_timeout(300)
    shb = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-filter-book-icons-mobile' % tag, shb['filter'] == 'book' and shb['stashRows'] == 2 and all('b23-' in (c['img'] or '') for c in shb['stash'] if c['has'] == '1'),
        'stash=%s' % [(c['img'] or '').split('/')[-1] for c in shb['stash'] if c['has'] == '1'])
    pg.evaluate("() => document.getElementById('a1StClose').click()")
    pg.wait_for_timeout(250)
    pg.evaluate("() => { if (window.A1.bagOpen) window.A1.closeBag(); }")
    pg.wait_for_timeout(200)

    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[%s] console-errors-0' % tag, len(errs_f) == 0, 'errors=%s' % errs_f[:6])
    add('[%s] pageerror-0' % tag, not any(e.startswith('pageerror') for e in errs), 'errors=%s' % errs[:6])


def _merge_probe(results):
    pv = {}
    if os.path.exists(PROBE_JSON):
        try:
            pv = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
        except Exception:
            pv = {}
    by_name = {}
    order = []
    for r in (pv.get('results') or []) + results:
        if r['name'] not in by_name:
            order.append(r['name'])
        by_name[r['name']] = r
    allr = [by_name[n] for n in order]
    out = {'results': allr, 'fails': ['%s — %s' % (r['name'], r['detail']) for r in allr if not r['ok']]}
    out['pass'] = len(out['fails']) == 0
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    return out


def main():
    global SERVER_PORT
    os.makedirs(os.path.dirname(PROBE_JSON), exist_ok=True)
    os.makedirs(DOWNLOADS, exist_ok=True)
    side = os.environ.get('UC_SIDE', '').strip().lower()
    if side in ('', 'static'):
        static_checks()
        _merge_probe(RESULTS)
    if side == 'static':
        pv = _merge_probe([])
        print('\n===== PASS=%s fails=%d =====' % (pv['pass'], len(pv['fails'])))
        for f in pv['fails'][:40]:
            print('FAIL:', f)
        sys.exit(0 if pv['pass'] else 1)
    srv, port = start_fixed_server(H.REPO)
    SERVER_PORT = port
    base = 'http://127.0.0.1:%d' % port
    print('server %s (고정 origin)' % base, flush=True)
    try:
        with sync_playwright() as pw:
            if side in ('', 'desktop', 'job', 'stash', 'reload'):
                stages = ['job', 'stash', 'reload'] if side in ('', 'desktop') else [side]
                for st in stages:
                    bak = PROFILE_DESKTOP + '_bak_' + st
                    if st == 'stash' and os.path.exists(PROFILE_DESKTOP + '_bak_job'):
                        shutil.rmtree(PROFILE_DESKTOP, ignore_errors=True); shutil.copytree(PROFILE_DESKTOP + '_bak_job', PROFILE_DESKTOP)
                    if st == 'reload' and os.path.exists(PROFILE_DESKTOP + '_bak_stash'):
                        shutil.rmtree(PROFILE_DESKTOP, ignore_errors=True); shutil.copytree(PROFILE_DESKTOP + '_bak_stash', PROFILE_DESKTOP)
                    for attempt in range(1, 5):
                        t0 = time.time()
                        try:
                            run_desktop(pw, base, st)
                            print('[desktop:%s] done %.1fs (attempt %d)' % (st, time.time() - t0, attempt), flush=True)
                            # 성공한 단계의 프로필을 스냅샷 — 다음 단계 재시도 시 오염된 상태를 않게
                            if st in ('job', 'stash'):
                                dst = PROFILE_DESKTOP + '_bak_' + st
                                shutil.rmtree(dst, ignore_errors=True)
                                try: shutil.copytree(PROFILE_DESKTOP, dst)
                                except Exception: pass
                            break
                        except Exception as e:
                            print('[desktop:%s] attempt %d failed after %.1fs: %s' % (st, attempt, time.time() - t0, str(e)[:200]), flush=True)
                            if st == 'stash' and os.path.exists(PROFILE_DESKTOP + '_bak_job'):
                                shutil.rmtree(PROFILE_DESKTOP, ignore_errors=True); shutil.copytree(PROFILE_DESKTOP + '_bak_job', PROFILE_DESKTOP)
                            if st == 'reload' and os.path.exists(PROFILE_DESKTOP + '_bak_stash'):
                                shutil.rmtree(PROFILE_DESKTOP, ignore_errors=True); shutil.copytree(PROFILE_DESKTOP + '_bak_stash', PROFILE_DESKTOP)
                            if attempt == 4 or os.environ.get('UC_NO_RETRY') == '1':
                                raise
            if side in ('', 'mobile'):
                for attempt in range(1, 5):
                    t0 = time.time()
                    try:
                        run_mobile(pw, base)
                        print('[mobile] done %.1fs (attempt %d)' % (time.time() - t0, attempt), flush=True)
                        break
                    except Exception as e:
                        print('[mobile] attempt %d failed after %.1fs: %s' % (attempt, time.time() - t0, str(e)[:200]), flush=True)
                        if attempt == 4 or os.environ.get('UC_NO_RETRY') == '1':
                            raise
    finally:
        try: srv.shutdown()
        except Exception: pass
    pv = _merge_probe(RESULTS)
    print('\n===== PASS=%s results=%d fails=%d =====' % (pv['pass'], len(pv['results']), len(pv['fails'])))
    for f in pv['fails'][:40]:
        print('FAIL:', f)
    sys.exit(0 if pv['pass'] else 1)


if __name__ == '__main__':
    main()
