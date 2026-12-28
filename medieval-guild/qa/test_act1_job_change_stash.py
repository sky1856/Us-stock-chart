#!/usr/bin/env python3
"""Batch 12 (PR #868) 본편 통합 검수 — 10갈래 고정 전직 · 스킬책 65종 · 계정 공유 창고 (2026-12-28).

  python3 qa/test_act1_job_change_stash.py                 (데스크톱 + 모바일)
  UC_SIDE=desktop python3 qa/test_act1_job_change_stash.py (한쪽만 — 프로브 병합)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · 정본 모듈: src/gemini/batch12_v1 (PR #868 v1.6.0) — 전직 10갈래 / 스킬 65종 / 스킬책 규칙 / 상점·드랍 원장 / 공유 창고 원장
  · ① 10갈래 전직 UI(#a1JobWin): 메뉴 · 잡화상 마를렌 대화 버튼 진입 · 10카드 · 100% 한글 · 잠금 사유 ·
       Lv.5 + NPC 거리 증거 → promoteCharacter 정본 후보 커밋 · 전직 변경권 + NPC → changePromotionWithScroll
       (창고 입고/출고 외부 전이 영수증 체인 포함) · 이전 갈래 스킬 초기화 · 공통 오라 유지
  · ② 스킬책 65종: 상점(purchaseFromShop — 일반 120 G · 고급 320 G · 변경권 1,500 G) vs 드랍(rollDropBook —
       field=희귀 · dungeon=희귀/영웅 · boss=희귀/영웅/전설) 분리 · 타 직업 wrong_class · 다른 갈래 wrong_branch ·
       공통 오라 allowed · 중복 강화(applySkillBook) · 보스 보상 S.skillBooks → 정본 드랍 변환
  · ③ #73 스킬 선택창 연동: 탭 '열 갈래 65종'(65장) · 직업 탭(전직 스킬 포함) · 공통 오라 5장 ·
       잠금 조건 문구 · 깨진 이미지 0
  · ④ 공유 창고(#a1StashWin · darksalt_shared_stash_v1): 스킬책·변경권 정본 원장(serialize/restore digest) +
       장비·재료 호스트 보관 · 맡기기/꺼내기 · 24칸 제한 · 재로드 복원 · 변경권 왕복 계보
  · 콘솔 에러 0 · pageerror 0

산출(→ /workspace/downloads):
  act1-job-change-10tree-ui.png / act1-job-change-10tree-ui-mobile.png
  act1-shared-stash-ui.png / act1-shared-stash-ui-mobile.png
  act1-skill-window-branches-live.png
  /workspace/work/act1_job_change_stash_probe.json
"""
import json, os, re, sys, time
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H  # boot · on_console · CHROME · ARGS · UA 재사용
from playwright.sync_api import sync_playwright

DOWNLOADS = os.environ.get('UC_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('UC_PROBE', '/workspace/work/act1_job_change_stash_probe.json')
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
    try:
        pv = {}
        if os.path.exists(PROBE_JSON):
            pv = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
        pv = _merge_probe(pv, RESULTS)
        with open(PROBE_JSON, 'w', encoding='utf-8') as f:
            json.dump(pv, f, ensure_ascii=False, indent=1)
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
    pg.screenshot(path=p, timeout=timeout)
    return p


def safe_shot(pg, name, tries=2):
    if os.environ.get('UC_SKIP_SHOTS') == '1':
        return None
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


def travel_to(pg, zone, spawn):
    pg.wait_for_function("() => window.__A1EXT && window.__A1EXT.router && !window.__A1EXT.travel.busy", timeout=90000, polling=200)
    ok = False
    for _ in range(15):
        ok = pg.evaluate("([z, s]) => window.A1.zoneTravel(z, s, { via: 'qa' })", [zone, spawn])
        if ok:
            break
        pg.wait_for_timeout(500)
    return ok


def enter_village(pg):
    try:
        pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} }")
    except Exception:
        pass
    ok = travel_to(pg, 'village', 'default')
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT && window.__A1EXT.travel.busy === false", timeout=150000, polling=300)
    pg.wait_for_timeout(500)
    return ok



PROFILE_DESKTOP = os.environ.get('UC_PROFILE', '/workspace/work/uc_profile_desktop')
PROFILE_MOBILE = os.environ.get('UC_PROFILE_M', '/workspace/work/uc_profile_mobile')


def boot_game(pg, base, tag):
    """가벼운 부트 — 3D 배율 최소(v3dscale=0.15) · 기상 컷 스킵 · HUD 준비까지 (헤드리스 메모리 절약)."""
    t0 = time.time()

    def mark(s):
        print('[%s +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)

    pg.goto(base + URL_PATH + '?class=warrior&gender=m&name=%s&a1time=day&v3dscale=0.15' % quote('아셀'), wait_until='domcontentloaded', timeout=120000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=240000, polling=400)
    mark('booted')
    tw = time.time()
    while time.time() - tw < 90:
        try:
            stw = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake || {}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch (e) {} } return { active: !!w.active, done: !!w.done, phase: o.phase }; } catch (e) { return { err: String(e && e.message || e) }; } }")
        except Exception as e:
            print('[%s] wake poll err: %s' % (tag, str(e)[:80]), flush=True)
            break
        if stw.get('err') or stw.get('done') or stw.get('phase') == 'free':
            break
        pg.wait_for_timeout(400)
    mark('wake done')
    pg.wait_for_timeout(300)
    pg.wait_for_function("() => !!window.A1Hud && window.A1Hud.getMetrics && !!window.A1Hud.getMetrics()", timeout=90000, polling=250)
    mark('hud ready')


def launch_ctx(pw, mobile):
    """지속 프로필 컨텍스트 — localStorage 가 셸 호출 사이에도 남아 단계 분할·재방문 검증이 가능하다."""
    prof = PROFILE_MOBILE if mobile else PROFILE_DESKTOP
    kw = dict(executable_path=H.CHROME, args=H.ARGS, viewport={'width': 844, 'height': 390} if mobile else {'width': 1440, 'height': 900},
              device_scale_factor=1, user_agent=H.MOBILE_UA if mobile else H.DESKTOP_UA)
    if mobile:
        kw['has_touch'] = True
        kw['is_mobile'] = True
    ctx = pw.chromium.launch_persistent_context(prof, **kw)
    return ctx


QA_PORT = int(os.environ.get('UC_PORT', '47911'))


def start_fixed_server(root):
    """고정 포트(47911~) 서버 — localStorage 는 origin(host:port) 단위라, 단계(a·b·c·d·stash·reload) 사이에
    같은 origin 이어야 지속 프로필의 저장본이 그대로 보인다 (H.start_server 는 매번 랜덤 포트)."""
    import functools, threading
    for p in range(QA_PORT, QA_PORT + 40):
        try:
            srv = H.ThreadedServer(('127.0.0.1', p), functools.partial(H.Quiet, directory=root))
        except OSError:
            continue
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        return srv, p
    raise RuntimeError('no free fixed port for QA server')


def static_checks():
    html = open(os.path.join(H.MG, 'act1.html'), encoding='utf-8').read()
    add('static-wired-scripts',
        all(s in html for s in ['act1_job_change.js?v=1', 'act1_shared_stash.js?v=1', 'act1_job_change.css?v=1', 'act1_hud_v3.js?v=13']),
        'act1_job_change.js · act1_shared_stash.js · act1_job_change.css · hud v13')
    mods = ['job_promotion_tree_v1.mjs', 'skill_catalog_65_v1.mjs', 'skill_book_rules_v1.mjs', 'skill_shop_drop_ledger_v1.mjs', 'shared_stash_ledger_v1.mjs']
    base = os.path.join(H.MG, 'src', 'gemini', 'batch12_v1')
    add('static-batch12-canon-modules', all(os.path.exists(os.path.join(base, m)) for m in mods), base)
    for f in ['src/act1/act1_job_change.js', 'src/act1/act1_shared_stash.js']:
        src = open(os.path.join(H.MG, f), encoding='utf-8').read()
        bad = [k for k in ['eval(', 'new Function', 'innerHTML = html.replace', 'fetch(', 'XMLHttpRequest'] if k in src]
        add('static-no-danger-%s' % os.path.basename(f), len(bad) == 0, 'danger=%s' % bad)
    # 다른 슬롯 파일(직업 외형 3종 · 동료 2종)은 이 작업의 변경분에 없다 — origin/main 대비 diff 로 확인
    try:
        import subprocess
        out = subprocess.run(['git', '-C', H.REPO, 'diff', '--name-only', 'origin/main...HEAD'], capture_output=True, text=True, timeout=20).stdout
        forb = ['act1_class_motion.js', 'act1_hero_mixamo.js', 'act1_class_gear_visual.js', 'act1_companions.js', 'act1_companions.css']
        touched = sorted(set(f for f in forb for line in out.splitlines() if f in line))
    except Exception as e:
        touched = ['ERR:' + str(e)[:60]]
    add('static-untouched-other-slots', len(touched) == 0, '내 변경분에 다른 슬롯 파일 0 — touched=%s' % touched)


INFO_JS = r"""() => {
  const J = window.Act1JobChange, S = window.Act1SharedStash;
  const info = J ? J.info() : null;
  return {
    job: info, stash: S ? S.info() : null,
    catalog: J ? J.catalog().length : 0, branches: J ? J.branches().length : 0,
    keys: { job: info ? info.storageKey : null, stash: S ? S.info().storageKey : null },
    ids: J ? J.branches().map(b => b.id) : [],
  };
}"""


def open_menu(pg):
    pg.evaluate("() => document.getElementById('a1MenuSettings').click()")
    pg.wait_for_timeout(420)


def menu_buttons(pg):
    return pg.evaluate(r"""() => {
      const pop = document.getElementById('a1MenuPop');
      return { vis: !!(pop && !pop.classList.contains('a1-hidden')), jc: !!document.getElementById('a1JcMenuBtn'), st: !!document.getElementById('a1JcStashMenuBtn'),
        jcText: (document.getElementById('a1JcMenuBtn') || {}).textContent || '', stText: (document.getElementById('a1JcStashMenuBtn') || {}).textContent || '' };
    }""")


JOB_UI_JS = r"""() => {
  const w = document.getElementById('a1JobWin');
  const fr = w ? w.querySelector('.jc-frame') : null;
  const R = fr ? fr.getBoundingClientRect() : null;
  const cards = Array.from(document.querySelectorAll('#a1JobWin .jc-card')).map(c => ({ id: c.getAttribute('data-jc-branch'), cls: c.className, txt: c.innerText }));
  const u = window.Act1JobChange.uiState();
  const btns = Array.from(document.querySelectorAll('#a1JobWin [data-jc-act]')).map(b => ({ act: b.getAttribute('data-jc-act'), arg: b.getAttribute('data-jc-arg'), dis: b.disabled, text: b.textContent }));
  const tabs = Array.from(document.querySelectorAll('#a1JcTabs .jc-tab')).map(t => ({ k: t.getAttribute('data-jc-tab'), label: t.textContent, on: t.classList.contains('on') }));
  return {
    open: u.open, visible: u.visible, tab: u.tab, sel: u.selBranch, cards: u.cards, texts: u.texts, body: u.texts, confirm: u.confirm, note: u.note, msg: u.msg,
    cardsDom: cards, btns: btns, tabs: tabs, req: window.Act1JobChange.requirement(), info: window.Act1JobChange.info(),
    frame: R ? [Math.round(R.left), Math.round(R.top), Math.round(R.right), Math.round(R.bottom)] : null,
    vw: innerWidth, vh: innerHeight, inView: !!(R && R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5),
    overflow: fr ? { sh: fr.scrollHeight, ch: fr.clientHeight, sw: fr.scrollWidth, cw: fr.clientWidth } : null,
  };
}"""

STASH_UI_JS = r"""() => {
  const w = document.getElementById('a1StashWin');
  const fr = w ? w.querySelector('.st-frame') : null;
  const R = fr ? fr.getBoundingClientRect() : null;
  const u = window.Act1SharedStash.uiState();
  const rows = Array.from(document.querySelectorAll('#a1StashWin .st-item')).map(e => ({ uid: e.getAttribute('data-st-uid'), cls: e.className, txt: e.innerText.replace(/\s+/g, ' ').trim(), btn: (e.querySelector('button') || {}).textContent || '' }));
  return {
    open: u.open, visible: u.visible, filter: u.filter, msg: u.msg, slots: u.slots, ledger: u.ledger, carryRows: u.carryRows, stashRows: u.stashRows,
    texts: u.texts, rows: rows, info: window.Act1SharedStash.info(),
    frame: R ? [Math.round(R.left), Math.round(R.top), Math.round(R.right), Math.round(R.bottom)] : null,
    vw: innerWidth, vh: innerHeight, inView: !!(R && R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5),
    tabs: Array.from(document.querySelectorAll('#a1StTabs .st-tab')).map(t => ({ k: t.getAttribute('data-st-tab'), label: t.textContent, on: t.classList.contains('on') })),
  };
}"""


def make_err_hooks(pg):
    errs = []
    pg.on('pageerror', lambda e, _e=errs: _e.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m, _e=errs: H.on_console(_e, m))
    return errs


def boot_stage(pw, base, tag):
    ctx = launch_ctx(pw, False)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    boot_game(pg, base, tag)
    return ctx, pg, errs


def stage_end(ctx, errs, tag):
    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[%s] console-errors-0' % tag, len(errs_f) == 0, 'errors=%s' % errs_f[:5])
    add('[%s] pageerror-0' % tag, not any(e.startswith('pageerror') for e in errs), 'errors=%s' % errs[:5])
    # localStorage(LevelDB) 기록이 디스크로 내려앉을 시간을 준 뒤 닫는다 — 다음 단계(이어하기)가 최신 저장본을 보도록
    try:
        (ctx.pages[0] if ctx.pages else None).wait_for_timeout(700)
    except Exception:
        time.sleep(0.7)
    try:
        ctx.close()
    except Exception:
        pass
    return {'tag': tag}


def run_stage_a(pw, base):
    """A — 모듈 부팅 · 메뉴 진입 · 전직 창(10카드 · 한글 · 잠금)"""
    tag = 'desktop'
    ctx, pg, errs = boot_stage(pw, base, tag)
    # ── 1. 모듈 부팅 · 정본 카탈로그
    init = pg.evaluate(INFO_JS)
    j = init['job'] or {}
    add('[%s] module-boot-api' % tag, bool(j) and init['stash'] and j.get('catalogTotal') == 65 and init['catalog'] == 65 and init['branches'] == 10,
        'catalog=%s branches=%s ids=%s' % (init['catalog'], init['branches'], init['ids']))
    add('[%s] module-hooks' % tag, j.get('hooks', {}).get('skillWindow') is True and j.get('hooks', {}).get('hud') is True,
        'hooks=%s storageKey=%s' % (j.get('hooks'), j.get('storageKey')))
    add('[%s] storage-keys' % tag, j.get('storageKey') == 'darksalt_act1.job_change_v1' and init['stash'].get('storageKey') == 'darksalt_shared_stash_v1',
        'job=%s stash=%s' % (j.get('storageKey'), init['stash'].get('storageKey')))
    add('[%s] stash-fresh-init' % tag, init['stash'].get('ledger', {}).get('revision') == 0 and init['stash'].get('slots', {}).get('max') == 24 and init['stash'].get('ledger', {}).get('moduleId') == 'shared_stash_ledger_v1',
        'ledger=%s slots=%s' % (init['stash'].get('ledger'), init['stash'].get('slots')))

    # ── 2. 메뉴 주입 → 전직 창 (메뉴 진입, NPC 아님)
    open_menu(pg)
    mb = menu_buttons(pg)
    add('[%s] menu-injected-buttons' % tag, mb['vis'] and mb['jc'] and mb['st'], 'jc=%s st=%s' % (mb.get('jcText'), mb.get('stText')))
    pg.evaluate("() => document.getElementById('a1JcMenuBtn').click()")
    pg.wait_for_timeout(450)
    ui = pg.evaluate(JOB_UI_JS)
    add('[%s] job-window-open-from-menu' % tag, ui['visible'] and ui['tab'] == 'job' and ui['cards'] == 10 and ui['inView'],
        'cards=%s frame=%s inView=%s' % (ui['cards'], ui['frame'], ui['inView']))
    lw = latin_words(ui['texts'] + ' ' + ui['confirm'] + ' ' + ui['note'])
    add('[%s] job-window-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:6])
    card_ids = [c['id'] for c in ui['cardsDom']]
    add('[%s] job-window-10-branches' % tag,
        set(card_ids) == {'shield_knight', 'berserker', 'lancer', 'ranger', 'marksman', 'sage', 'archmage', 'assassin', 'blood_claw', 'blademaster'},
        'ids=%s' % card_ids)
    pg.evaluate("() => document.querySelector('#a1JobWin .jc-card[data-jc-branch=\"shield_knight\"]').click()")
    pg.wait_for_timeout(300)
    ui = pg.evaluate(JOB_UI_JS)
    pb = [b for b in ui['btns'] if b['act'] == 'promote']
    add('[%s] promote-locked-without-npc-level' % tag, len(pb) == 1 and pb[0]['dis'] is True and ('레벨' in ui['confirm']) and ('마를렌' in ui['confirm']),
        'btn=%s confirm=%s' % (pb[:1], ui['confirm'][:160]))
    pg.evaluate("() => document.getElementById('a1JcClose').click()")
    pg.wait_for_timeout(200)

    return stage_end(ctx, errs, tag)


def run_stage_b(pw, base):
    """B — 잡화상 마를렌 대화 게이트 → 전직 창 → [이 갈래로 1차 전직] (promoteCharacter 커밋)"""
    tag = 'npc'
    ctx, pg, errs = boot_stage(pw, base, tag)
    info0 = pg.evaluate("() => window.Act1JobChange.info()")
    add('[%s] pre-state-unpromoted' % tag, info0['tier'] == 0 and info0['branchId'] is None, 'tier=%s lv=%s gold=%s' % (info0['tier'], info0['level'], info0['gold']))
    # ── 3. 마을 NPC 대화 게이트 — 마을 3D 전체 로드(무거움) 없이 outdoor 게이트 + 잡화상 마를렌 좌표로 대화창을 연다
    #    (헤드리스 절약: outdoor 상태는 evaluate 안에서만 잠깐 켜고 같은 호출 안에서 원복 → 프레임 사이 마을 렌더 0)
    opened = pg.evaluate("""() => { const A = window.A1; A.mode = 'outdoor'; A.warp(8.0, 5.2); A.S.level = 5; A.S.gold = 2000; A.updateHud(); const ok = A.openNpcTalk('generalMerchant'); return { ok: !!ok, open: !!A.npcTalkState().open, dist: window.Act1JobChange.npcDistanceNow(), x: A.player.x, z: A.player.z, lv: A.S.level, gold: A.S.gold }; }""")
    pg.wait_for_timeout(350)
    add('[%s] npc-dialog-open-at-merchant' % tag, opened['ok'] and opened['open'] and opened['dist'] is not None and opened['dist'] <= 5 and opened['lv'] == 5 and opened['gold'] == 2000, str(opened))
    npc = pg.evaluate(r"""() => {
      const act = document.getElementById('npcTalkActions'); const dlg = document.getElementById('a1NpcTalk');
      return { open: !!window.A1.npcTalkState().open, dlgVis: !!(dlg && !dlg.classList.contains('a1-hidden')),
        jc: !!document.getElementById('npcActJobChange'), shop: !!document.getElementById('npcActSkillShop'),
        labels: act ? Array.from(act.querySelectorAll('button')).map(b => b.id + ':' + b.innerText.replace(/\s+/g, ' ').trim()) : [] };
    }""")
    add('[%s] npc-merchant-injected-buttons' % tag, npc['open'] and npc['jc'] and npc['shop'] and npc['dlgVis'], 'labels=%s' % npc['labels'])
    # 대화창의 [전직 상담 · 열 갈래] 버튼 클릭(실제 버튼) → 전직 창 열림(atNpc=true) → 같은 evaluate 안에서 indoor 복귀
    at_npc_open = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; document.getElementById('npcActJobChange').click(); A.mode = 'indoor'; const u = J.uiState(); const r = J.requirement(); return { open: u.open, visible: u.visible, atNpc: r.atNpc, npcTalkOpen: !!A.npcTalkState().open, mode: A.mode }; }""")
    add('[%s] job-window-open-at-npc' % tag, at_npc_open['open'] and at_npc_open['visible'] and at_npc_open['atNpc'] is True and at_npc_open['npcTalkOpen'] is False, str(at_npc_open))
    # 갈래 선택 → (NPC 좌표에서) 조건 재평가 · 확인 바 렌더 후 indoor 복귀 — DOM 은 '전직 가능' 상태로 남는다
    ready = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); J.selectBranch('shield_knight'); const u = J.uiState(); const btn = document.querySelector('#a1JobWin [data-jc-act="promote"]'); const out = { sel: u.selBranch, confirm: u.confirm, btnDis: btn ? btn.disabled : null, req: J.requirement() }; A.mode = 'indoor'; return out; }""")
    add('[%s] promote-ready-confirm' % tag, ready['btnDis'] is False and '방패기사' in ready['confirm'] and '성벽 수호기사' in ready['confirm'] and ready['req']['canPromote'] is True,
        'btnDis=%s req=%s confirm=%s' % (ready['btnDis'], ready['req'], ready['confirm'][:180]))
    # (전직 창 캡처는 shotjob 단계에서 따로 — 헤드리스에서 스크린샷이 느려도 전직 커밋을 막지 않게)
    # [이 갈래로 1차 전직] 클릭 — 같은 evaluate 안에서 NPC 좌표(outdoor) → 정본 promoteCharacter 커밋 → indoor 복귀
    prom = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); const btn = document.querySelector('#a1JobWin [data-jc-act="promote"]'); if (btn && !btn.disabled) btn.click(); A.mode = 'indoor'; return { info: J.info(), state: J.state(), ui: J.uiState() }; }""")
    st1 = prom['state']
    hist = (st1.get('job') or {}).get('history') or []
    add('[%s] promote-committed' % tag,
        st1['job']['promotionTier'] == 1 and st1['job']['branchId'] == 'shield_knight' and st1['job']['revision'] == 1 and len(hist) == 1
        and hist[0]['kind'] == 'PROMOTE_TIER_1' and hist[0]['questId'] == 'promotion_shield_knight' and hist[0]['npcId'] == 'npc_promotion_warrior'
        and prom['info']['branchName'] == '방패기사' and prom['info']['tier'] == 1,
        'tier=%s branch=%s rev=%s hist=%s' % (st1['job']['promotionTier'], st1['job']['branchId'], st1['job']['revision'], hist[:1]))
    add('[%s] promote-history-closed-evidence' % tag, len(hist) == 1 and isinstance(hist[0].get('distanceM'), (int, float)) and hist[0]['distanceM'] <= 5 and hist[0]['questReceiptId'],
        'distanceM=%s receipt=%s' % (hist[0].get('distanceM') if hist else None, hist[0].get('questReceiptId') if hist else None))
    add('[%s] promote-state-persisted' % tag, pg.evaluate("() => !!(window.localStorage.getItem('darksalt_act1.job_change_v1') || '').includes('PROMOTE_TIER_1')"), 'localStorage job_change_v1')
    # 게임 자체 저장도 함께 남긴다(실제 자동 저장과 같은 경로) — 다음 단계 '이어하기' 부팅에서 bootMode=new 로 덮이지 않게
    sv = pg.evaluate("() => { try { const r = window.A1.saveNow(); return { ok: true, r: r && (r.ok !== undefined ? r.ok : true), mode: (window.A1.saveState().bootMode || null) }; } catch (e) { return { err: String(e && e.message || e) }; } }")
    add('[%s] game-save-after-promote' % tag, not sv.get('err'), str(sv)[:160])

    return stage_end(ctx, errs, tag)



def run_stage_shotjob(pw, base):
    """S — 전직 창 캡처 전용 (전직 전 상태 · NPC 접수 후 '전직 가능' 확인 바) — 상태 변경 없음"""
    tag = 'shotjob'
    ctx, pg, errs = boot_stage(pw, base, tag)
    info0 = pg.evaluate("() => window.Act1JobChange.info()")
    pg.evaluate("""() => { const A = window.A1; A.mode = 'outdoor'; A.warp(8.0, 5.2); A.S.level = 5; A.S.gold = 2000; A.updateHud(); A.openNpcTalk('generalMerchant'); }""")
    pg.wait_for_timeout(400)
    pg.evaluate("""() => { const A = window.A1; document.getElementById('npcActJobChange').click(); A.mode = 'indoor'; }""")
    pg.wait_for_timeout(300)
    ready = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); J.selectBranch('shield_knight'); const u = J.uiState(); const btn = document.querySelector('#a1JobWin [data-jc-act="promote"]'); const out = { confirm: u.confirm, btnDis: btn ? btn.disabled : null, req: J.requirement() }; A.mode = 'indoor'; return out; }""")
    add('[%s] shot-ready-state' % tag, info0['tier'] == 0 and ready['btnDis'] is False and ready['req']['canPromote'] is True,
        'tier=%s btnDis=%s req=%s' % (info0['tier'], ready['btnDis'], str(ready['req'])[:140]))
    path = safe_shot(pg, 'act1-job-change-10tree-ui.png')
    ok_shot = bool(path and os.path.exists(path) and os.path.getsize(path) > 30000)
    add('[%s] shot-job-change-saved' % tag, ok_shot, path)
    return stage_end(ctx, errs, tag)


def run_stage_c(pw, base):
    """C — 스킬책 상점(상점/드랍 분리) · 보유 스킬책 학습 · 타 직업/다른 갈래 차단 · 중복 강화"""
    tag = 'shop'
    ctx, pg, errs = boot_stage(pw, base, tag)
    info0 = pg.evaluate("() => window.Act1JobChange.info()")
    add('[%s] pre-state-promoted' % tag, info0['tier'] == 1 and info0['branchId'] == 'shield_knight' and info0['level'] == 5 and info0['gold'] == 2000,
        'tier=%s branch=%s lv=%s gold=%s' % (info0['tier'], info0['branchId'], info0['level'], info0['gold']))
    pg.evaluate("() => { document.getElementById('a1MenuSettings').click(); }")
    pg.wait_for_timeout(420)
    pg.evaluate("() => { const b = document.getElementById('a1JcMenuBtn'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    pg.evaluate("() => { const b = document.querySelector('#a1JcTabs [data-jc-tab=\"shop\"]'); if (b) b.click(); }")
    pg.wait_for_timeout(300)
    # ── 4. 스킬책 상점 (purchaseFromShop — 상점/드랍 분리)
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\"shop\"]').click()")
    pg.wait_for_timeout(350)
    shop = pg.evaluate(r"""() => {
      const rows = Array.from(document.querySelectorAll('#a1JobWin .jc-row[data-jc-shop]')).map(r => ({ id: r.getAttribute('data-jc-shop'), txt: r.innerText.replace(/\s+/g, ' ').trim() }));
      const scrollBtn = document.querySelector('#a1JobWin [data-jc-act="buy-scroll"]');
      const u = window.Act1JobChange.uiState();
      return { rows: rows, n: rows.length, scrollBtn: scrollBtn ? { dis: scrollBtn.disabled } : null, texts: u.texts, confirm: u.confirm, note: u.note };
    }""")
    add('[%s] shop-tab-rows' % tag, shop['n'] == 9 and all(r['id'].startswith('sk_') for r in shop['rows']) and shop['scrollBtn'] is not None,
        'rows=%d ids=%s' % (shop['n'], [r['id'].split('_')[-2] + '_' + r['id'].split('_')[-1] for r in shop['rows']][:9]))
    lw = latin_words(shop['texts'] + shop['confirm'] + shop['note'])
    add('[%s] shop-tab-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:5])
    # 구매: 방패 강타(120 G) · 철벽 태세(120 G) · 전직 변경권(1,500 G)
    pg.evaluate("() => document.querySelector('#a1JobWin [data-jc-act=\"buy-book\"][data-jc-arg=\"sk_shield_knight_shield_bash\"]').click()")
    pg.wait_for_timeout(450)
    pg.evaluate("() => document.querySelector('#a1JobWin [data-jc-act=\"buy-book\"][data-jc-arg=\"sk_shield_knight_iron_guard\"]').click()")
    pg.wait_for_timeout(450)
    pg.evaluate("() => document.querySelector('#a1JobWin [data-jc-act=\"buy-scroll\"]').click()")
    pg.wait_for_timeout(500)
    after_buy = pg.evaluate("() => ({ info: window.Act1JobChange.info(), gold: window.A1.S.gold, books: window.Act1JobChange.state().books, scrolls: window.Act1JobChange.state().scrolls })")
    add('[%s] shop-buy-books-and-scroll' % tag,
        after_buy['gold'] == 260 and len(after_buy['books']) == 2 and window_scroll_count(after_buy['scrolls']) == 1
        and after_buy['books'][0]['itemId'] == 'skill_book:sk_shield_knight_shield_bash' and after_buy['info']['stats']['buys'] == 3,
        'gold=%s books=%s scrolls=%s' % (after_buy['gold'], [b['itemId'] for b in after_buy['books']], list(after_buy['scrolls'].values())))
    notsold = pg.evaluate("() => window.Act1JobChange.buySkillBook('sk_shield_knight_bastion_charge')")
    add('[%s] shop-rejects-drop-only-book' % tag, notsold.get('ok') is False and notsold.get('error') == 'NOT_SOLD_IN_SHOP', str(notsold)[:200])
    poorgold = pg.evaluate("() => { const g = window.A1.S.gold; window.A1.S.gold = 10; const r = window.Act1JobChange.buySkillBook('sk_berserker_war_cry'); window.A1.S.gold = g; return r; }")
    add('[%s] shop-rejects-insufficient-gold' % tag, poorgold.get('ok') is False and poorgold.get('error') == 'INSUFFICIENT_GOLD', str(poorgold)[:160])

    # ── 5. 보유 스킬책 → 학습 · 타 직업/다른 갈래 차단 · 중복 강화
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\"books\"]').click()")
    pg.wait_for_timeout(350)
    books_ui = pg.evaluate(r"""() => {
      const rows = Array.from(document.querySelectorAll('#a1JobWin .jc-row[data-jc-book]')).map(r => ({ uid: r.getAttribute('data-jc-book'), txt: r.innerText.replace(/\s+/g, ' ').trim(), dis: (r.querySelector('button') || {}).disabled }));
      const u = window.Act1JobChange.uiState();
      return { rows: rows, n: rows.length, texts: u.texts, confirm: u.confirm, note: u.note };
    }""")
    add('[%s] books-tab-rows' % tag, books_ui['n'] == 2 and all(r['dis'] is False for r in books_ui['rows']), 'rows=%s' % books_ui['rows'])
    sb_uid = [b['uid'] for b in after_buy['books'] if b['itemId'] == 'skill_book:sk_shield_knight_shield_bash'][0]
    pg.evaluate("(uid) => document.querySelector('#a1JobWin [data-jc-act=\"learn\"][data-jc-arg=\"' + uid + '\"]').click()", sb_uid)
    pg.wait_for_timeout(500)
    learned = pg.evaluate("() => ({ st: window.Act1JobChange.skillStateOf('sk_shield_knight_shield_bash'), books: window.Act1JobChange.state().books, skills: window.Act1JobChange.state().skills })")
    add('[%s] learn-first-book' % tag, learned['st']['level'] == 1 and learned['st']['learned'] is True and len(learned['books']) == 1 and learned['skills']['sk_shield_knight_shield_bash']['level'] == 1,
        'state=%s books=%s' % (learned['st'], [b['itemId'] for b in learned['books']]))

    # 타 갈래 · 타 직업 · 공통 오라 · 중복 강화
    others = pg.evaluate(r"""() => {
      const J = window.Act1JobChange; const out = {};
      const g1 = J.qaGrantBook('sk_berserker_war_cry'); out.wrongBranch = J.learnBook(g1.uid);
      const g2 = J.qaGrantBook('sk_sage_arcane_dart'); out.wrongClass = J.learnBook(g2.uid); out.sageUid = g2.uid;
      const g3 = J.qaGrantBook('aura_flame'); out.aura = J.learnBook(g3.uid);
      const g4 = J.qaGrantBook('sk_shield_knight_shield_bash'); out.dup = J.learnBook(g4.uid);
      out.canWrongBranch = J.canLearn('sk_berserker_war_cry');
      out.canWrongClass = J.canLearn('sk_sage_arcane_dart');
      out.canAura = J.canLearn('aura_frost');
      out.canRare = J.canLearn('sk_shield_knight_bastion_charge');
      out.states = { sb: J.skillStateOf('sk_shield_knight_shield_bash'), aura: J.skillStateOf('aura_flame') };
      out.info = J.info();
      return out;
    }""")
    add('[%s] learn-blocks-wrong-branch' % tag, others['wrongBranch'].get('ok') is False and others['wrongBranch'].get('error') == 'wrong_branch' and others['canWrongBranch'].get('reason') == 'wrong_branch',
        'learn=%s canUse=%s' % (str(others['wrongBranch'])[:140], str(others['canWrongBranch'])[:120]))
    add('[%s] learn-blocks-wrong-class' % tag, others['wrongClass'].get('ok') is False and others['wrongClass'].get('error') == 'wrong_class' and others['canWrongClass'].get('reason') == 'wrong_class',
        'learn=%s canUse=%s' % (str(others['wrongClass'])[:140], str(others['canWrongClass'])[:120]))
    add('[%s] learn-shared-aura-allowed' % tag, others['aura'].get('ok') is True and others['aura'].get('action') == 'learned' and others['canAura'].get('allowed') is True and others['states']['aura']['level'] == 1,
        'aura=%s state=%s' % (str(others['aura'])[:140], others['states']['aura']))
    add('[%s] learn-duplicate-upgrades' % tag, others['dup'].get('ok') is True and others['dup'].get('action') == 'upgraded' and others['states']['sb']['level'] == 2 and abs(others['states']['sb']['power'] - 1.12) < 1e-9,
        'dup=%s sb=%s' % (str(others['dup'])[:160], others['states']['sb']))
    add('[%s] rarest-book-can-learn-not-sold' % tag, others['canRare'].get('allowed') is True and others['canRare'].get('reason') == 'class_match', str(others['canRare'])[:160])

    return stage_end(ctx, errs, tag)


def run_stage_d(pw, base):
    """D — #73 스킬 선택창 연동(열 갈래 65종 · 공통 오라 · 잠금 조건 문구 · 상세)"""
    tag = 'skillwin'
    ctx, pg, errs = boot_stage(pw, base, tag)
    # ── 6. #73 스킬 선택창 연동 (열 갈래 65종 탭 · 잠금 조건)
    pg.evaluate("() => { const b = document.getElementById('a1JcClose'); if (b) b.click(); }")
    pg.wait_for_timeout(200)
    pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
    pg.wait_for_timeout(500)
    sw0 = pg.evaluate(r"""() => {
      const p = document.getElementById('hv3SkillPanel');
      return { open: p.classList.contains('is-open'), tabs: Array.from(p.querySelectorAll('.hv3-sw__tab')).map(t => t.textContent),
        cardsN: p.querySelectorAll('.hv3-skillpanel__row').length,
        names: Array.from(p.querySelectorAll('.hv3-skillpanel__row b')).map(b => b.textContent).slice(0, 30),
        imgsBroken: Array.from(p.querySelectorAll('img')).filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.getAttribute('src')).slice(0, 5),
        innerText: p.innerText };
    }""")
    add('[%s] skill-window-tabs-3' % tag, sw0['open'] and len(sw0['tabs']) == 3 and '열 갈래 65종' in sw0['tabs'][2],
        'tabs=%s cards=%s' % (sw0['tabs'], sw0['cardsN']))
    add('[%s] skill-window-class-tab-has-job-skills' % tag, sw0['cardsN'] == 24 and ('방패 가격' in sw0['innerText'] or '방패 가격' in ' '.join(sw0['names'])) and '성스러운 강타' in sw0['innerText'],
        'cards=%d names=%s' % (sw0['cardsN'], sw0['names'][:10]))
    add('[%s] skill-window-no-broken-images' % tag, len(sw0['imgsBroken']) == 0, 'broken=%s' % sw0['imgsBroken'])
    pg.evaluate("() => { const t = Array.from(document.querySelectorAll('#hv3SkillPanel .hv3-sw__tab')).find(x => x.textContent.includes('열 갈래')); if (t) t.click(); }")
    pg.wait_for_timeout(450)
    sw1 = pg.evaluate(r"""() => {
      const p = document.getElementById('hv3SkillPanel');
      const cards = Array.from(p.querySelectorAll('.hv3-skillpanel__row')).map(e => ({ id: e.getAttribute('data-sw-skill'), name: e.querySelector('b').textContent, tag: (e.querySelector('.hv3-sw__branchtag') || {}).textContent || '', st: e.querySelector('.hv3-sw__cardtag').textContent, locked: e.classList.contains('is-locked') }));
      return { n: cards.length, cards: cards, innerText: p.innerText,
        broken: Array.from(p.querySelectorAll('img')).filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.getAttribute('src')).slice(0, 5) };
    }""")
    add('[%s] skill-window-branches-tab-65' % tag, sw1['n'] == 65 and len(sw1['broken']) == 0, 'cards=%d broken=%s' % (sw1['n'], sw1['broken']))
    ta_card = [c for c in sw1['cards'] if c['id'] == 'job:sk_sage_arcane_dart'][0] if any(c['id'] == 'job:sk_sage_arcane_dart' for c in sw1['cards']) else None
    sb_card = [c for c in sw1['cards'] if c['id'] == 'job:sk_shield_knight_shield_bash'][0] if any(c['id'] == 'job:sk_shield_knight_shield_bash' for c in sw1['cards']) else None
    au_card = [c for c in sw1['cards'] if c['id'] == 'job:aura_flame'][0] if any(c['id'] == 'job:aura_flame' for c in sw1['cards']) else None
    add('[%s] skill-window-tags-learned-vs-ta' % tag,
        bool(ta_card and sb_card and au_card) and ta_card['locked'] is True and sb_card['locked'] is False and au_card['locked'] is False
        and ('타 직업' in ta_card['tag'] or '타 직업' in ta_card['st']) and '레벨 2' in sb_card['st'],
        'ta=%s sb=%s aura=%s' % (ta_card and (ta_card['tag'], ta_card['st']), sb_card and (sb_card['tag'], sb_card['st']), au_card and (au_card['tag'], au_card['st'])))
    # 타 직업 카드 상세 → 잠금 사유
    pg.evaluate("() => document.querySelector('#hv3SkillPanel [data-sw-skill=\"job:sk_sage_arcane_dart\"]').click()")
    pg.wait_for_timeout(350)
    det = pg.evaluate("() => ({ txt: document.getElementById('hv3SwDetail').innerText, btn: (() => { const b = document.getElementById('hv3SwEquip'); return b ? { dis: b.disabled } : null; })() })")
    add('[%s] skill-window-ta-detail-lock' % tag, ('타 직업 전용' in det['txt']) and ('습득 불가' in det['txt']) and det['btn'] and det['btn']['dis'] is True,
        'detail=%s' % det['txt'].replace('\n', ' ')[:200])
    # 공통 오라 탭 5장
    pg.evaluate("() => { const t = Array.from(document.querySelectorAll('#hv3SkillPanel .hv3-sw__tab')).find(x => x.textContent.includes('공통 오라')); if (t) t.click(); }")
    pg.wait_for_timeout(350)
    sw2 = pg.evaluate("() => Array.from(document.querySelectorAll('#hv3SkillPanel .hv3-skillpanel__row')).map(e => e.querySelector('b').textContent + '|' + e.querySelector('.hv3-sw__cardtag').textContent)")
    add('[%s] skill-window-aura-tab-5' % tag, len(sw2) == 5 and any('화염의 가호' in x for x in sw2), 'auras=%s' % sw2)
    pg.evaluate("() => { const t = Array.from(document.querySelectorAll('#hv3SkillPanel .hv3-sw__tab')).find(x => x.textContent.includes('열 갈래')); if (t) t.click(); }")
    pg.wait_for_timeout(400)
    # 배운 전직 스킬 카드 상세 — 1막 열람 전용 문구 · 위력 배수
    pg.evaluate("() => document.querySelector('#hv3SkillPanel [data-sw-skill=\"job:sk_shield_knight_shield_bash\"]').click()")
    pg.wait_for_timeout(350)
    det2 = pg.evaluate("() => ({ txt: document.getElementById('hv3SwDetail').innerText, btn: (() => { const b = document.getElementById('hv3SwEquip'); return b ? { dis: b.disabled } : null; })() })")
    add('[%s] skill-window-job-detail-learned' % tag, '방패 가격' in det2['txt'] and '레벨 2' in det2['txt'] and '×1.12' in det2['txt'] and '1막 열람 전용' in det2['txt'] and det2['btn'] and det2['btn']['dis'] is True,
        'detail=%s' % det2['txt'].replace('\n', ' ')[:200])
    if not MOBILE_ONLY:
        safe_shot(pg, 'act1-skill-window-branches-live.png')
    lw = latin_words(pg.evaluate("() => document.getElementById('hv3SkillPanel').innerText"))
    add('[%s] skill-window-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:6])
    pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
    pg.wait_for_timeout(300)

    return stage_end(ctx, errs, tag)


def run_stage_stash(pw, base):
    """이어하기(같은 지속 프로필 · 새 페이지) — 저장된 전직 상태 위에서 공유 창고 → 전직 변경 → 드랍."""
    tag = 'stash'
    ctx = launch_ctx(pw, False)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    boot_game(pg, base, tag)
    p0 = pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.Act1SharedStash;
      return { job: J.info(), stash: S.info(), books: J.state().books.map(b => ({ uid: b.uid, itemId: b.itemId })),
        scrollUids: Object.keys(J.state().scrolls).filter(k => J.state().scrolls[k].qty === 1),
        skills: J.state().skills, atNpc: J.requirement().atNpc };
    }""")
    add('[%s] persisted-job-after-reload' % tag, p0['job']['tier'] == 1 and p0['job']['branchId'] == 'shield_knight' and p0['job']['jobRevision'] == 1
        and p0['job']['learned'] == 2
        and p0['skills'].get('sk_shield_knight_shield_bash', {}).get('level') == 2 and p0['skills'].get('aura_flame', {}).get('level') == 1,
        'job=%s/%s rev=%s skills=%s' % (p0['job']['tier'], p0['job']['branchName'], p0['job']['jobRevision'], list(p0['skills'].keys())))
    add('[%s] persisted-books-after-reload' % tag, len(p0['books']) == 3 and len(p0['scrollUids']) == 1 and p0['atNpc'] is False
        and any(b['itemId'] == 'skill_book:sk_sage_arcane_dart' for b in p0['books']),
        'books=%s scrolls=%d atNpc=%s' % ([b['itemId'] for b in p0['books']], len(p0['scrollUids']), p0['atNpc']))
    sage_uid = [b['uid'] for b in p0['books'] if b['itemId'] == 'skill_book:sk_sage_arcane_dart'][0]

    # ── 7. 공유 창고 — 가방 버튼 → 맡기기/꺼내기 (스킬책·변경권 정본 원장 + 장비·재료 호스트)
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(500)
    bag_btn = pg.evaluate("() => { const b = document.getElementById('a1BagStashBtn'); return { exists: !!b, text: b ? b.textContent : '', bagOpen: !!window.A1.bagOpen }; }")
    add('[%s] bag-stash-button' % tag, bag_btn['exists'] and bag_btn['bagOpen'], str(bag_btn))
    pg.evaluate("() => document.getElementById('a1BagStashBtn').click()")
    pg.wait_for_timeout(450)
    sh0 = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-window-open' % tag, sh0['visible'] and sh0['inView'] and sh0['slots']['used'] == 0 and sh0['slots']['max'] == 24,
        'frame=%s slots=%s' % (sh0['frame'], sh0['slots']))
    lw = latin_words(sh0['texts'])
    add('[%s] stash-window-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:6])

    scroll_uids = pg.evaluate("() => Object.keys(window.Act1JobChange.state().scrolls).filter(k => window.Act1JobChange.state().scrolls[k].qty === 1)")
    suid = scroll_uids[0]
    # 7-1 변경권 맡기기 (정본 원장)
    pg.evaluate("(uid) => document.querySelector('#a1StashWin [data-st-act=\"deposit-item\"][data-st-arg=\"' + uid + '\"]').click()", suid)
    pg.wait_for_timeout(450)
    sh1 = pg.evaluate(STASH_UI_JS)
    st1 = pg.evaluate("() => ({ scrolls: window.Act1JobChange.state().scrolls, books: window.Act1JobChange.state().books })")
    sc = st1['scrolls'].get(suid) or {}
    add('[%s] stash-deposit-scroll-canon-ledger' % tag,
        sh1['slots']['canon'] == 1 and sh1['slots']['used'] == 1 and sh1['ledger']['revision'] == 1 and sc.get('qty') == 0 and sc.get('ledgerRevision') == 1
        and len(sc.get('receipts') or []) == 1 and sc['receipts'][0]['kind'] == 'stash_deposit',
        'slots=%s ledger=%s scroll=%s' % (sh1['slots'], sh1['ledger'], sc))
    add('[%s] stash-rows-scroll' % tag, sh1['stashRows'] == 1 and '전직 변경권' in sh1['texts'] and sh1['carryRows'] >= 1, 'stashRows=%s carryRows=%s' % (sh1['stashRows'], sh1['carryRows']))

    # 7-2 장비 맡기기 (가방 미착용 장비)
    gear = pg.evaluate(r"""() => {
      const A = window.A1; const g = A.qaGrantCatalog('u_leather_armor');
      return { granted: g, bp: A.S.backpack.length, name: A.S.backpack.length ? A.S.backpack[A.S.backpack.length - 1].name : null, idx: A.S.backpack.length - 1 };
    }""")
    pg.wait_for_timeout(200)
    pg.evaluate("() => window.Act1SharedStash.open()")   # 가방에 든 장비가 목록에 뜨도록 창 다시 그리기
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const b = document.querySelector('#a1StashWin [data-st-act=\"deposit-gear\"]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    after_gear = pg.evaluate("() => ({ bp: window.A1.S.backpack.length, host: window.Act1SharedStash.state().host.items })")
    add('[%s] stash-deposit-gear-host' % tag, gear['granted'] and after_gear['bp'] == gear['bp'] - 1 and len(after_gear['host']) == 1 and after_gear['host'][0]['kind'] == 'gear',
        'before=%s after=%s host=%s' % (gear, after_gear['bp'], after_gear['host']))

    # 7-3 재료 맡기기
    pg.evaluate("() => { window.A1.S.mats.rustIron = 5; window.A1.updateHud(); window.Act1SharedStash.open(); }")
    pg.wait_for_timeout(300)
    pg.evaluate("() => { const b = document.querySelector('#a1StashWin [data-st-act=\"deposit-mat\"]'); if (b) b.click(); }")
    pg.wait_for_timeout(450)
    after_mat = pg.evaluate("() => ({ iron: window.A1.S.mats.rustIron, host: window.Act1SharedStash.state().host.items, ui: window.Act1SharedStash.uiState() })")
    mats_host = [h for h in after_mat['host'] if h['kind'] == 'material']
    add('[%s] stash-deposit-material-host' % tag, after_mat['iron'] == 0 and len(mats_host) == 1 and mats_host[0]['key'] == 'rustIron' and mats_host[0]['qty'] == 5 and after_mat['ui']['slots']['used'] == 3,
        'iron=%s host=%s slots=%s' % (after_mat['iron'], [(h['kind'], h['key'], h['qty']) for h in after_mat['host']], after_mat['ui']['slots']))
    sh2 = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-3-items-24-slot' % tag, sh2['slots']['used'] == 3 and sh2['slots']['free'] == 21 and sh2['stashRows'] == 3,
        'slots=%s rows=%d' % (sh2['slots'], sh2['stashRows']))
    if not MOBILE_ONLY:
        safe_shot(pg, 'act1-shared-stash-ui.png')
    elif MOBILE_ONLY:
        safe_shot(pg, 'act1-shared-stash-ui-mobile.png')

    # 7-4 꺼내기: 변경권(원장 왕복 영수증) → 장비 → 재료
    pg.evaluate("(uid) => document.querySelector('#a1StashWin [data-st-act=\"withdraw-canon\"][data-st-arg=\"' + uid + '\"]').click()", suid)
    pg.wait_for_timeout(450)
    wd = pg.evaluate("() => ({ scrolls: window.Act1JobChange.state().scrolls, ui: window.Act1SharedStash.uiState(), ledger: window.Act1SharedStash.ledger() })")
    sc2 = wd['scrolls'].get(suid) or {}
    rk = [r['kind'] for r in (sc2.get('receipts') or [])]
    add('[%s] stash-withdraw-scroll-lineage' % tag, sc2.get('qty') == 1 and sc2.get('ledgerRevision') == 2 and rk == ['stash_deposit', 'stash_withdraw'] and wd['ui']['slots']['canon'] == 0 and wd['ledger']['revision'] == 2,
        'scroll=%s ledgerRev=%s' % ({k: sc2.get(k) for k in ('qty', 'ledgerRevision')}, wd['ledger']['revision']))
    pg.evaluate("() => Array.from(document.querySelectorAll('#a1StashWin [data-st-act=\"withdraw-gear\"]'))[0].click()")
    pg.wait_for_timeout(400)
    pg.evaluate("() => Array.from(document.querySelectorAll('#a1StashWin [data-st-act=\"withdraw-mat\"]'))[0].click()")
    pg.wait_for_timeout(400)
    back = pg.evaluate("() => ({ bp: window.A1.S.backpack.length, iron: window.A1.S.mats.rustIron, host: window.Act1SharedStash.state().host.items, ui: window.Act1SharedStash.uiState() })")
    add('[%s] stash-withdraw-gear-material' % tag, back['bp'] == gear['bp'] and back['iron'] == 5 and len(back['host']) == 0 and back['ui']['slots']['used'] == 0,
        'bp=%s iron=%s host=%s slots=%s' % (back['bp'], back['iron'], back['host'], back['ui']['slots']))

    # 7-5 타 직업 스킬책(마법사 비전 탄환) 맡기기 — 부캐 전달용 (꺼내지 않고 보관)
    # sage_uid — 재방문(이어하기) 상태의 마법사 스킬책 uid
    pg.evaluate("(uid) => document.querySelector('#a1StashWin [data-st-act=\"deposit-item\"][data-st-arg=\"' + uid + '\"]').click()", sage_uid)
    pg.wait_for_timeout(450)
    sh3 = pg.evaluate(STASH_UI_JS)
    disp = pg.evaluate("() => window.Act1JobChange.displayName('sk_sage_arcane_dart')")
    add('[%s] stash-deposit-cross-class-book' % tag, sh3['slots']['canon'] == 1 and sh3['ledger']['revision'] == 3 and disp in sh3['texts'] and '마법사' in sh3['texts'],
        'slots=%s ledger=%s disp=%s texts=%s' % (sh3['slots'], sh3['ledger'], disp, sh3['texts'].replace('\n', ' ')[:200]))
    # 필터 탭
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"book\"]').click()")
    pg.wait_for_timeout(300)
    shf = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-filter-book' % tag, shf['filter'] == 'book' and shf['stashRows'] == 1 and shf['carryRows'] >= 1, 'stashRows=%s carryRows=%s' % (shf['stashRows'], shf['carryRows']))
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"all\"]').click()")
    pg.wait_for_timeout(250)

    # ── 8. 영속성: localStorage 스냅샷 · 재로드 복원 (digest 대조)
    persist = pg.evaluate(r"""() => {
      const raw = window.localStorage.getItem('darksalt_shared_stash_v1') || '';
      const rawj = window.localStorage.getItem('darksalt_act1.job_change_v1') || '';
      let parsed = null; try { parsed = JSON.parse(raw); } catch (e) {}
      const before = { stash: window.Act1SharedStash.info(), job: window.Act1JobChange.info() };
      const r1 = window.Act1SharedStash.reload();
      const r2 = window.Act1JobChange.reload();
      return { rawLen: raw.length, rawjLen: rawj.length,
        canonInRaw: !!(parsed && parsed.canon && typeof parsed.canon.json === 'string' && parsed.canon.json.includes('shared_stash_ledger_v1')),
        before: before, afterStash: r1, afterJob: r2, hostHost: (parsed && parsed.host) ? parsed.host.items.length : -1 };
    }""")
    add('[%s] persist-keys' % tag, persist['rawLen'] > 200 and persist['rawjLen'] > 100 and persist['canonInRaw'] is True, 'stash=%s job=%s canonInRaw=%s' % (persist['rawLen'], persist['rawjLen'], persist['canonInRaw']))
    add('[%s] persist-reload-restores' % tag,
        persist['afterStash']['slots']['used'] == persist['before']['stash']['slots']['used'] == 1
        and persist['afterStash']['ledger']['revision'] == persist['before']['stash']['ledger']['revision'] == 3
        and persist['afterStash']['ledger']['digest'] == persist['before']['stash']['ledger']['digest']
        and persist['afterJob']['tier'] == 1 and persist['afterJob']['branchId'] == 'shield_knight' and persist['afterJob']['revision'] == persist['before']['job']['revision'],
        'stash led=%s/%s job=%s/%s' % (persist['afterStash']['ledger'], persist['before']['stash']['ledger'], persist['afterJob']['branchId'], persist['before']['job']['branchId']))

    # ── 9. 전직 변경권으로 갈래 변경 (광전사) — 창고 왕복 계보 영수증 체인 포함
    pg.evaluate("() => document.getElementById('a1StClose').click()")
    pg.wait_for_timeout(350)
    pg.evaluate("() => { if (window.A1.bagOpen) window.A1.closeBag(); }")
    pg.wait_for_timeout(250)
    pg.evaluate("""() => { const A = window.A1; A.mode = 'outdoor'; A.warp(8.5, 5.2); A.openNpcTalk('generalMerchant'); }""")
    pg.wait_for_timeout(400)
    reo = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; document.getElementById('npcActJobChange').click(); A.mode = 'indoor'; const u = J.uiState(); const i = J.info(); return { open: u.open, visible: u.visible, tier: i.tier, scrolls: i.scrolls }; }""")
    add('[%s] job-window-reopen-at-npc' % tag, reo['open'] and reo['visible'] and reo['tier'] == 1 and reo['scrolls'] == 1, str(reo))
    ready2 = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); J.selectBranch('berserker'); const u = J.uiState(); const btn = document.querySelector('#a1JobWin [data-jc-act="change"]'); const out = { confirm: u.confirm, btnDis: btn ? btn.disabled : null, req: J.requirement() }; A.mode = 'indoor'; return out; }""")
    add('[%s] change-confirm-ready' % tag, ready2['btnDis'] is False and '광전사' in ready2['confirm'] and '방패기사' in ready2['confirm'] and ready2['req']['canChange'] is True,
        'btnDis=%s confirm=%s' % (ready2['btnDis'], ready2['confirm'][:200]))
    same = pg.evaluate("() => window.Act1JobChange.changeBranch('shield_knight')")   # 아직 방패기사 → '같은 갈래' 거부
    add('[%s] change-rejects-same-branch' % tag, same.get('ok') is False and same.get('error') == 'SAME_BRANCH_NO_CHANGE', str(same)[:160])
    chg = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); const btn = document.querySelector('#a1JobWin [data-jc-act="change"]'); if (btn && !btn.disabled) btn.click(); A.mode = 'indoor'; return { state: J.state(), info: J.info(), aura: J.skillStateOf('aura_flame'), oldSkill: J.skillStateOf('sk_shield_knight_shield_bash'), ui: J.uiState() }; }""")
    hist2 = (chg['state'].get('job') or {}).get('history') or []
    last = hist2[-1] if len(hist2) >= 2 else {}
    ext = last.get('scrollExternalTransitions') or []
    ext_kinds = [r['kind'] for r in ext]
    add('[%s] change-committed-with-stash-lineage' % tag,
        chg['info']['branchId'] == 'berserker' and chg['info']['branchName'] == '광전사' and chg['state']['job']['revision'] == 2 and len(hist2) == 2
        and last.get('kind') == 'CHANGE_BRANCH' and last.get('fromBranchId') == 'shield_knight' and last.get('toBranchId') == 'berserker'
        and ext_kinds == ['stash_deposit', 'stash_withdraw'] and last.get('scrollExternalLedgerRevision') == 2 and last.get('scrollRemainingQty') == 0,
        'branch=%s rev=%s hist=%d last=%s ext=%s' % (chg['info']['branchName'], chg['state']['job']['revision'], len(hist2), {k: last.get(k) for k in ('kind', 'fromBranchId', 'toBranchId', 'scrollRemainingQty', 'scrollExternalLedgerRevision')}, ext_kinds))
    add('[%s] change-reset-policy' % tag,
        chg['aura']['level'] == 1 and chg['oldSkill']['level'] == 0 and chg['info']['scrolls'] == 0
        and chg['state']['job']['consumedScrollItemUids'] and suid in chg['state']['job']['consumedScrollItemUids'],
        'aura=%s old=%s scrolls=%s consumed=%s' % (chg['aura']['level'], chg['oldSkill']['level'], chg['info']['scrolls'], chg['state']['job']['consumedScrollItemUids']))
    no_scroll = pg.evaluate("""() => { const A = window.A1, J = window.Act1JobChange; A.mode = 'outdoor'; A.warp(8.0, 5.2); const r = J.changeBranch('lancer'); A.mode = 'indoor'; return r; }""")
    wrong_cls = pg.evaluate("() => window.Act1JobChange.changeBranch('sage')")
    add('[%s] change-guards' % tag, no_scroll.get('error') == 'CHANGE_SCROLL_REQUIRED' and wrong_cls.get('error') == 'BRANCH_CLASS_MISMATCH',
        'noScroll=%s wrongClass=%s' % (no_scroll.get('error'), wrong_cls.get('error')))
    pg.evaluate("() => document.getElementById('a1JcClose').click()")
    pg.wait_for_timeout(200)

    # ── 10. 드랍 분리 규칙 (rollDropBook) · 보스 보상 S.skillBooks 변환
    drops = pg.evaluate(r"""() => {
      const J = window.Act1JobChange;
      const a = J.rollDrop('field');
      const b = J.rollDrop('field', { rarity: 'legendary' });
      const c = J.rollDrop('dungeon', { rarity: 'epic' });
      const d = J.rollDrop('boss', { rarity: 'legendary' });
      return { field: a, fieldLegendary: b, dungeonEpic: c, bossLegendary: d, info: J.info() };
    }""")
    add('[%s] drop-field-rare' % tag, drops['field'].get('ok') is True and drops['field'].get('rarity') == 'rare' and drops['field'].get('itemId', '').startswith(('skill_book:', 'aura_book:')),
        str(drops['field'])[:200])
    add('[%s] drop-field-rejects-legendary' % tag, drops['fieldLegendary'].get('ok') is False and drops['fieldLegendary'].get('error') == 'EMPTY_DROP_POOL', str(drops['fieldLegendary'])[:160])
    add('[%s] drop-dungeon-epic-and-boss-legendary' % tag, drops['dungeonEpic'].get('ok') is True and drops['dungeonEpic'].get('rarity') == 'epic' and drops['bossLegendary'].get('ok') is True and drops['bossLegendary'].get('rarity') == 'legendary',
        'dungeon=%s boss=%s' % (drops['dungeonEpic'].get('skillId'), drops['bossLegendary'].get('skillId')))
    boss = pg.evaluate(r"""() => {
      const J = window.Act1JobChange; const S = window.A1.S;
      const before = J.info().books;
      S.skillBooks.push({ id: 'class_rare_warrior', name: '전사의 희귀 스킬책', kind: 'class', at: Date.now() });
      S.skillBooks.push({ id: 'aura_common', name: '공통 보조 오라 책', kind: 'aura', at: Date.now() });
      window.A1.updateHud();
      const after = J.info(); const st = J.state();
      const tail = st.books.slice(-3).map(b => b.itemId);
      return { before, afterBooks: after.books, tail, last: after.stats.last, drops: after.stats.drops };
    }""")
    add('[%s] boss-legacy-books-converted-to-canon' % tag, boss['afterBooks'] == boss['before'] + 2 and any(x.startswith('skill_book:sk_') for x in boss['tail']) and any(x.startswith('aura_book:aura_') for x in boss['tail']),
        'before=%s after=%s tail=%s' % (boss['before'], boss['afterBooks'], boss['tail']))
    # 최종 상태 저장
    final = pg.evaluate("() => ({ job: window.Act1JobChange.info(), stash: window.Act1SharedStash.info() })")

    # ── 11. 콘솔 에러 0 · pageerror 0
    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[%s] console-errors-0' % tag, len(errs_f) == 0, 'errors=%s' % errs_f[:5])
    add('[%s] pageerror-0' % tag, not any(e.startswith('pageerror') for e in errs), 'errors=%s' % errs[:5])

    out = {'tag': tag, 'final': final, 'pass': (not [r for r in RESULTS if not r['ok'] and ('[%s]' % tag) in r['name']])}
    try:
        ctx.close()
    except Exception:
        pass
    return out


def window_scroll_count(scrolls):
    return sum(1 for k, v in (scrolls or {}).items() if isinstance(v, dict) and v.get('qty') == 1 and not v.get('consumed'))


def run_mobile(pw, base):
    tag = 'mobile'
    ctx = launch_ctx(pw, True)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    boot_game(pg, base, tag)

    init = pg.evaluate(INFO_JS)
    add('[%s] module-boot-api' % tag, bool(init['job']) and init['catalog'] == 65 and init['branches'] == 10, 'catalog=%s branches=%s' % (init['catalog'], init['branches']))
    open_menu(pg)
    mb = menu_buttons(pg)
    add('[%s] menu-injected-buttons' % tag, mb['vis'] and mb['jc'] and mb['st'], 'jc=%s st=%s' % (mb.get('jc'), mb.get('st')))
    pg.evaluate("() => document.getElementById('a1JcMenuBtn').click()")
    pg.wait_for_timeout(500)
    pg.evaluate("() => document.querySelector('#a1JobWin .jc-card[data-jc-branch=\"shield_knight\"]').click()")
    pg.wait_for_timeout(400)
    ui = pg.evaluate(JOB_UI_JS)
    add('[%s] job-window-10cards-fit' % tag, ui['visible'] and ui['cards'] == 10 and ui['inView'] and ui['overflow'] and ui['overflow']['sw'] <= ui['overflow']['cw'] + 1,
        'cards=%s frame=%s inView=%s overflow=%s' % (ui['cards'], ui['frame'], ui['inView'], ui['overflow']))
    lw = latin_words(ui['texts'] + ' ' + ui['confirm'] + ' ' + ui['note'])
    add('[%s] job-window-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:5])
    safe_shot(pg, 'act1-job-change-10tree-ui-mobile.png')
    # 상점 탭도 폭 넘침 0
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\"shop\"]').click()")
    pg.wait_for_timeout(350)
    shop = pg.evaluate("() => ({ rows: document.querySelectorAll('#a1JobWin .jc-row[data-jc-shop]').length, sw: document.querySelector('#a1JobWin .jc-frame').scrollWidth, cw: document.querySelector('#a1JobWin .jc-frame').clientWidth })")
    add('[%s] shop-tab-fit' % tag, shop['rows'] == 9 and shop['sw'] <= shop['cw'] + 1, str(shop))
    pg.evaluate("() => document.getElementById('a1JcClose').click()")
    pg.wait_for_timeout(250)

    # 공유 창고 — API 로 책·재료 보관 후 가방 버튼 → 창 (모바일 844×390)
    prep = pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.Act1SharedStash;
      const g = J.qaGrantBook('sk_sage_arcane_dart');
      const d1 = S.depositBook(g.uid);
      window.A1.S.mats.rustIron = 4; window.A1.updateHud();
      const d2 = S.depositMaterial('rustIron', 3);
      const g2 = window.A1.qaGrantCatalog('u_leather_armor');
      return { d1: !!d1.ok, d2: !!d2.ok, host: S.state().host.items.length, bp: window.A1.S.backpack.length };
    }""")
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.openBag()")
    pg.wait_for_timeout(500)
    bag_btn = pg.evaluate("() => !!document.getElementById('a1BagStashBtn')")
    pg.evaluate("() => document.getElementById('a1BagStashBtn').click()")
    pg.wait_for_timeout(550)
    sh = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-open-fit' % tag, bag_btn and sh['visible'] and sh['inView'] and sh['slots']['used'] == 2 and sh['stashRows'] == 2,
        'frame=%s slots=%s rows=%s' % (sh['frame'], sh['slots'], sh['stashRows']))
    lw = latin_words(sh['texts'])
    add('[%s] stash-window-korean' % tag, len(lw) == 0, 'latin=%s' % lw[:5])
    safe_shot(pg, 'act1-shared-stash-ui-mobile.png')
    # 탭 전환 1회 (장비 필터)
    pg.evaluate("() => document.querySelector('#a1StTabs [data-st-tab=\"material\"]').click()")
    pg.wait_for_timeout(300)
    shm = pg.evaluate(STASH_UI_JS)
    add('[%s] stash-filter-material' % tag, shm['filter'] == 'material' and shm['stashRows'] == 1, 'stashRows=%s carryRows=%s' % (shm['stashRows'], shm['carryRows']))
    pg.evaluate("() => document.getElementById('a1StClose').click()")
    pg.wait_for_timeout(300)
    pg.evaluate("() => { if (window.A1.bagOpen) window.A1.closeBag(); }")
    pg.wait_for_timeout(200)

    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[%s] console-errors-0' % tag, len(errs_f) == 0, 'errors=%s' % errs_f[:5])
    add('[%s] pageerror-0' % tag, not any(e.startswith('pageerror') for e in errs), 'errors=%s' % errs[:5])
    out = {'tag': tag, 'pass': (not [r for r in RESULTS if not r['ok'] and ('[%s]' % tag) in r['name']])}
    try:
        ctx.close()
    except Exception:
        pass
    return out


def run_stage_reload(pw, base):
    """최종 재방문(새 페이지 · 같은 지속 프로필) — localStorage 로 전직·공유 창고 상태가 그대로 복원되는지.
    부트만 필요(마을 이동 0) → 가볍다."""
    tag = 'reload'
    ctx = launch_ctx(pw, False)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    boot_game(pg, base, tag)
    r = pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.Act1SharedStash;
      const j0 = J.info(), s0 = S.info();
      const raw = window.localStorage.getItem('darksalt_shared_stash_v1') || '';
      const rawj = window.localStorage.getItem('darksalt_act1.job_change_v1') || '';
      const r1 = S.reload(), r2 = J.reload();
      return { j0: j0, s0: s0, afterStash: r1, afterJob: r2, rawLen: raw.length, rawjLen: rawj.length,
        ledger: S.state().canon, stashItems: S.listStash('all').map(x => x.name + '|' + x.kind) };
    }""")
    add('[%s] job-state-restored' % tag, r['j0']['tier'] == 1 and r['j0']['branchId'] == 'berserker' and r['j0']['branchName'] == '광전사' and r['j0']['jobRevision'] == 2,
        'tier=%s branch=%s rev=%s' % (r['j0']['tier'], r['j0']['branchName'], r['j0']['jobRevision']))
    add('[%s] job-reload-digest-stable' % tag, r['afterJob']['revision'] == r['j0']['revision'] and r['afterJob']['books'] == r['j0']['books'] and r['afterJob']['learned'] == r['j0']['learned'],
        'rev=%s books=%s learned=%s' % (r['afterJob']['revision'], r['afterJob']['books'], r['afterJob']['learned']))
    add('[%s] stash-state-restored' % tag, r['s0']['slots']['used'] == 1 and r['s0']['ledger']['revision'] == 3 and r['afterStash']['ledger']['digest'] == r['s0']['ledger']['digest']
        and r['ledger']['moduleId'] == 'shared_stash_ledger_v1' and any('스킬책' in x for x in r['stashItems']),
        'slots=%s ledgerRev=%s digest=%s items=%s' % (r['s0']['slots'], r['s0']['ledger']['revision'], r['s0']['ledger']['digest'], r['stashItems']))
    add('[%s] persisted-keys' % tag, r['rawLen'] > 200 and r['rawjLen'] > 100, 'stash=%s job=%s' % (r['rawLen'], r['rawjLen']))
    # 재방문 직후 스킬 선택창도 그대로 (지속 상태 반영)
    pg.evaluate("() => document.getElementById('a1MenuQuests').click()")
    pg.wait_for_timeout(500)
    sw = pg.evaluate(r"""() => { const p = document.getElementById('hv3SkillPanel'); const t = Array.from(p.querySelectorAll('.hv3-sw__tab')).find(x => x.textContent.includes('열 갈래')); if (t) t.click(); return { open: p.classList.contains('is-open'), tabs: p.querySelectorAll('.hv3-sw__tab').length }; }""")
    pg.wait_for_timeout(450)
    sw2 = pg.evaluate("() => { const p = document.getElementById('hv3SkillPanel'); return { n: p.querySelectorAll('.hv3-skillpanel__row').length, txt: p.innerText.slice(0, 200) }; }")
    add('[%s] skill-window-after-reload' % tag, sw['open'] and sw2['n'] == 65, 'cards=%s' % sw2['n'])
    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[%s] console-errors-0' % tag, len(errs_f) == 0, 'errors=%s' % errs_f[:5])
    try:
        ctx.close()
    except Exception:
        pass
    return {'tag': tag}


MOBILE_ONLY = False


def main():
    global MOBILE_ONLY
    os.makedirs(os.path.dirname(PROBE_JSON), exist_ok=True)
    side = os.environ.get('UC_SIDE', '').strip().lower()
    static_checks()
    srv, port = start_fixed_server(H.REPO)
    base = 'http://127.0.0.1:%d' % port
    print('server %s (고정 origin)' % base, flush=True)
    with sync_playwright() as pw:
        try:
            if side in ('', 'a'):
                run_stage_a(pw, base)
            if side in ('', 'b'):
                run_stage_b(pw, base)
            if side in ('', 'shotjob'):
                run_stage_shotjob(pw, base)
            if side in ('', 'c'):
                run_stage_c(pw, base)
            if side in ('', 'd'):
                run_stage_d(pw, base)
            if side in ('', 'stash'):
                run_stage_stash(pw, base)
            if side in ('', 'reload'):
                run_stage_reload(pw, base)
            if side in ('', 'mobile'):
                run_mobile(pw, base)
        finally:
            try:
                srv.shutdown()
            except Exception:
                pass
    pv = {}
    if os.path.exists(PROBE_JSON):
        pv = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
    fails = pv.get('fails', [])
    print('\n===== PASS=%s fails=%d =====' % (pv.get('pass'), len(fails)))
    for f in fails[:40]:
        print('FAIL:', f)
    sys.exit(0 if pv.get('pass') else 1)


if __name__ == '__main__':
    main()
