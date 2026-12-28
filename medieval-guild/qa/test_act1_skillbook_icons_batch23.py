#!/usr/bin/env python3
"""IMG_3639 수정 검수 — 공유 창고·스킬책 상점·보유 스킬책 스킬책/오라 책/전직 변경권 아이콘 = Batch 23 실사 PNG (2026-12-28).

  python3 qa/test_act1_skillbook_icons_batch23.py                 (데스크톱 1440×900 + 모바일 844×390)
  UC_SIDE=desktop python3 qa/test_act1_skillbook_icons_batch23.py

검증 범위 (헤드리스 Chromium — 실기기 iPhone FPS·발열 측정 아님)
  · bookIconUrl(65종 스킬책 전수 · 오라 책 5종 · 전직 변경권 · 선택권): 무기/방패 아이콘 0 — 직업별 b23-book-* ·
    속성별 b23-aura-* · 전설 b23-book-legend-gold · 전직 변경권 b23-scroll-class-change
  · 공유 창고(#a1StashWin): 내 소지품 · 보관 칸 모든 줄 img src/naturalWidth>0, 줄 텍스트 무기명 0
  · 스킬책 상점 탭: 모든 스킬책 줄 = 직업 책 · 변경권 줄 = 두루마리, 깨진 이미지 0
  · 보유 스킬책 탭: 직업·오라·전설 책 + 변경권 두루마리, 깨진 이미지 0
  · 콘솔 에러 0 · pageerror 0

산출(→ /workspace/downloads):
  act1-shared-stash-book-icons-fixed.png · act1-skill-shop-book-icons-fixed.png
"""
import json, os, re, sys, time
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H  # boot · on_console · CHROME · ARGS · UA 재사용
from playwright.sync_api import sync_playwright

DOWNLOADS = os.environ.get('UC_OUT', '/workspace/downloads')
URL_PATH = '/medieval-guild/act1.html'
PROBE_JSON = os.environ.get('UC_PROBE', '/workspace/work/act1_skillbook_icons_b23_probe.json')

RESULTS = []
BOOK_ALLOWED = {
    'b23-book-warrior-crimson', 'b23-book-archer-forest', 'b23-book-mage-sapphire', 'b23-book-rogue-obsidian',
    'b23-book-legend-gold', 'b23-book-mythic-crimson',
    'b23-aura-flame', 'b23-aura-frost', 'b23-aura-lightning', 'b23-aura-holy', 'b23-aura-venom',
    'b23-scroll-class-change', 'con-skill-book',
}


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:900]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:380], flush=True)


def shot(pg, name):
    p = os.path.join(DOWNLOADS, name)
    try:
        pg.evaluate("() => { const t = document.getElementById('lsfs-tip'); if (t && t.parentNode) t.parentNode.removeChild(t); }")
    except Exception:
        pass
    pg.screenshot(path=p, timeout=180000)
    return p


def boot_game(pg, base, tag, cls='warrior'):
    t0 = time.time()

    def mark(s):
        print('[%s +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)

    pg.goto(base + URL_PATH + '?class=%s&gender=m&name=%s&a1time=day&v3dscale=0.15&mode=new' % (cls, quote('아셀')),
            wait_until='domcontentloaded', timeout=120000)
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
    pg.wait_for_function("() => !!(window.Act1JobChange && window.Act1SharedStash)", timeout=60000, polling=250)
    mark('modules ready')


def make_err_hooks(pg):
    errs = []
    pg.on('pageerror', lambda e, _e=errs: _e.append('pageerror:' + str(e)[:300]))
    pg.on('console', lambda m, _e=errs: H.on_console(_e, m))
    return errs


def launch_ctx(pw, mobile, tag):
    prof = os.environ.get('UC_PROFILE_M' if mobile else 'UC_PROFILE') or ('/workspace/work/uc_profile_b23icons_%s' % tag)
    kw = dict(executable_path=H.CHROME, args=H.ARGS, viewport={'width': 844, 'height': 390} if mobile else {'width': 1440, 'height': 900},
              device_scale_factor=1, user_agent=H.MOBILE_UA if mobile else H.DESKTOP_UA)
    if mobile:
        kw['has_touch'] = True
        kw['is_mobile'] = True
    return pw.chromium.launch_persistent_context(prof, **kw)


def start_fixed_server(root):
    import functools, threading
    port0 = int(os.environ.get('UC_PORT', '47961'))
    for p in range(port0, port0 + 40):
        try:
            srv = H.ThreadedServer(('127.0.0.1', p), functools.partial(H.Quiet, directory=root))
        except OSError:
            continue
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        return srv, p
    raise RuntimeError('no free fixed port for QA server')


ROWS_JS = r"() => Array.from(document.querySelectorAll('#a1StashWin .st-item')).map(e => { const im = e.querySelector('.pic img'); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), src: im ? im.getAttribute('src') : null, w: im ? im.naturalWidth : 0, h: im ? im.naturalHeight : 0, cls: e.className, uid: e.getAttribute('data-st-uid') }; })"

JOBROWS_JS = r"() => Array.from(document.querySelectorAll('#a1JobWin .jc-row')).map(e => { const im = e.querySelector('.pic img'); return { txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 80), src: im ? im.getAttribute('src') : null, w: im ? im.naturalWidth : 0, h: im ? im.naturalHeight : 0, cls: e.className }; })"


def icon_base(src):
    if not src:
        return ''
    return re.sub(r'\.png($|\?.*)', '', src.split('/')[-1])


def verify_dp_rows(tag, rows, label):
    bad_src = [r for r in rows if icon_base(r['src']) not in BOOK_ALLOWED]
    broken = [r for r in rows if not (r['w'] > 0 and r['h'] > 0)]
    add('[%s] %s-all-book-icons' % (tag, label), len(rows) > 0 and len(bad_src) == 0,
        'rows=%d srcs=%s' % (len(rows), [icon_base(r['src']) for r in rows]))
    add('[%s] %s-no-broken-images' % (tag, label), len(rows) > 0 and len(broken) == 0,
        'broken=%s' % [(r['txt'][:20], r['src']) for r in broken][:4])


def run_desktop(pw, base):
    tag = 'desktop'
    ctx = launch_ctx(pw, False, tag)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    boot_game(pg, base, tag, 'warrior')

    # ── 1. bookIconUrl 전수 매핑 (65종 + 변경권 + 선택권)
    cat = pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.A1.S;
      const out = { skills: [], scroll: J.bookIconUrl('promotion_change_scroll'), choice: J.bookIconUrl('skill_book_choice:common'), seen: {} };
      J.catalog().forEach(s => { if (out.seen[s.itemId]) return; out.seen[s.itemId] = 1; out.skills.push({ id: s.skillId, itemId: s.itemId, cat: s.category, rarity: s.rarity, cls: s.hostBaseClass, el: s.element, url: J.bookIconUrl(s.itemId) }); });
      return out;
    }""")
    skills = cat['skills']
    exp_ok = True
    mism = []
    for s in skills:
        b = icon_base(s['url'])
        if s['cat'] == 'shared_aura':
            e = 'b23-aura-' + s['el']
        elif s['rarity'] == 'legendary':
            e = 'b23-book-legend-gold'
        elif s['rarity'] == 'mythic':
            e = 'b23-book-mythic-crimson'
        else:
            e = {'warrior': 'b23-book-warrior-crimson', 'ranger': 'b23-book-archer-forest', 'mage': 'b23-book-mage-sapphire', 'rogue': 'b23-book-rogue-obsidian'}.get(s['cls'], '???')
        if s['cat'] != 'shared_aura' and (not s['cls']):
            mism.append(('NULL_CLS', s))
        if b != e:
            exp_ok = False
            mism.append((s['id'], b, e))
    add('[desktop] book-icon-map-65-all-batch23', len(skills) == 65 and exp_ok, 'count=%d mismatches=%s' % (len(skills), mism[:6]))
    add('[desktop] book-icon-scroll', icon_base(cat['scroll']) == 'b23-scroll-class-change', cat['scroll'])
    add('[desktop] book-icon-choice-book', icon_base(cat['choice']) == 'con-skill-book', cat['choice'])
    # 무기/방패 아이콘 0
    weapon_like = [s for s in skills if icon_base(s['url']) not in BOOK_ALLOWED]
    add('[desktop] book-icon-no-weapon-shield', len(weapon_like) == 0, 'weaponLike=%s' % weapon_like[:4])

    # ── 2. 공유 창고 재현 — 스킬책·오라 책·전설 책·변경권·타 직업 책 시드
    seed = pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.Act1SharedStash, A = window.A1;
      A.S.gold = 6000;
      const granted = {};
      // 보유(내 소지품) — IMG_3639 재현 3종 + 오라 책 + 변경권
      ['sk_shield_knight_iron_guard', 'sk_berserker_whirlwind_arc', 'sk_sage_arcane_dart', 'aura_flame', 'aura_venom'].forEach(id => { const g = J.qaGrantBook(id); granted[id] = g; });
      const sc = J.buyChangeScroll();
      // 보관 칸(공유 창고) — 전사 희귀·전설, 궁수, 마법사, 도적, 오라 서리/신성, 변경권 1장
      const stored = ['sk_shield_knight_bastion_charge', 'sk_berserker_crimson_execution', 'sk_ranger_snap_shot', 'sk_archmage_star_bolt', 'sk_assassin_quick_stab', 'aura_frost', 'aura_holy'];
      const deps = [];
      stored.forEach(id => { const g = J.qaGrantBook(id); const d = S.depositBook(g.uid); deps.push({ id: id, ok: !!d.ok, err: d.error || null }); });
      const scUids = Object.keys(J.state().scrolls).filter(k => J.state().scrolls[k].qty === 1 && !J.state().scrolls[k].consumed);
      const sd = S.depositBook(scUids[0]);
      deps.push({ id: 'scroll', ok: !!sd.ok, err: sd.error || null });
      return { granted: Object.keys(granted).length, scrollBuy: !!sc.ok, deps: deps };
    }""")
    add('[desktop] seed-grant-deposit', seed['granted'] == 5 and seed['scrollBuy'] and all(d['ok'] for d in seed['deps']),
        'seed=%s' % json.dumps(seed, ensure_ascii=False)[:300])

    pg.evaluate("() => window.Act1SharedStash.open()")
    pg.wait_for_timeout(700)
    st = pg.evaluate(r"""() => ({ ui: window.Act1SharedStash.uiState(), carry: Array.from(document.querySelectorAll('#a1StashWin #a1StCarry .st-item')).map(e => { const im = e.querySelector('.pic img'); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), src: im ? im.getAttribute('src') : null, w: im ? im.naturalWidth : 0, h: im ? im.naturalHeight : 0, cls: e.className }; }), stash: Array.from(document.querySelectorAll('#a1StashWin #a1StItems .st-item')).map(e => { const im = e.querySelector('.pic img'); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), src: im ? im.getAttribute('src') : null, w: im ? im.naturalWidth : 0, h: im ? im.naturalHeight : 0, cls: e.className }; }) })""")
    carry, stash = st['carry'], st['stash']
    add('[desktop] stash-open-visible', st['ui']['visible'] and st['ui']['slots']['used'] == 8, 'slots=%s rows=%d/%d' % (st['ui']['slots'], len(carry), len(stash)))
    verify_dp_rows('desktop', carry, 'stash-carry')
    verify_dp_rows('desktop', stash, 'stash-stored')
    # 기대 매핑 세부
    cmap = {r['txt']: icon_base(r['src']) for r in carry}
    smap = {r['txt']: icon_base(r['src']) for r in stash}
    det = {'carry': cmap, 'stash': smap}
    ok_detail = (
        any('「철벽 태세」' in k and v == 'b23-book-warrior-crimson' for k, v in cmap.items())
        and any('「피의 함성」' in k and v == 'b23-book-warrior-crimson' for k, v in cmap.items())
        and any('「마력 탄환」' in k and v == 'b23-book-mage-sapphire' for k, v in cmap.items())
        and any('화염의 가호' in k and v == 'b23-aura-flame' for k, v in cmap.items())
        and any('독기의 장막' in k and v == 'b23-aura-venom' for k, v in cmap.items())
        and any('전직 변경권' in k and v == 'b23-scroll-class-change' for k, v in smap.items())
        and any('「성스러운 강타」' in k and v == 'b23-book-warrior-crimson' for k, v in smap.items())
        and any('「거신 처형」' in k and v == 'b23-book-legend-gold' for k, v in smap.items())
        and any('「연사 화살」' in k and v == 'b23-book-archer-forest' for k, v in smap.items())
        and any('「화염구」' in k and v == 'b23-book-mage-sapphire' for k, v in smap.items())
        and any(v == 'b23-book-rogue-obsidian' for k, v in smap.items())
        and any('서리' in k and v == 'b23-aura-frost' for k, v in smap.items())
        and any('신성의 성막' in k and v == 'b23-aura-holy' for k, v in smap.items())
    )
    add('[desktop] stash-icon-mapping-detail', ok_detail, json.dumps(det, ensure_ascii=False)[:500])
    # 무기/방패 아이콘 잔존 0 (철벽 태세 → 방패 b18-eq-paladin-greatshield 등)
    weapon_names = ['shield', 'claymore', 'wand', 'staff', 'bow', 'dagger', 'orb', 'claw', 'twinblade', 'wpn']
    leaked = [r for r in carry + stash if any(w in (r['src'] or '') for w in weapon_names)]
    add('[desktop] stash-no-weapon-shield-icons', len(leaked) == 0, 'leaked=%s' % [(r['txt'][:18], r['src']) for r in leaked][:4])
    p1 = shot(pg, 'act1-shared-stash-book-icons-fixed.png')
    print('SHOT', p1, flush=True)

    # ── 3. 스킬책 상점 탭
    pg.evaluate("() => window.Act1SharedStash.close()")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.Act1JobChange.open({ tab: 'shop' })")
    pg.wait_for_timeout(600)
    shop = pg.evaluate(JOBROWS_JS)
    shop_books = [r for r in shop if 'G' in r['txt'] and '스킬책' not in r['txt'][:0]]
    # 변경권 줄 분리
    scroll_rows = [r for r in shop if '전직 변경권' in r['txt']]
    book_rows = [r for r in shop if '전직 변경권' not in r['txt']]
    add('[desktop] shop-rows', len(book_rows) == 9 and len(scroll_rows) == 1, 'books=%d scroll=%d' % (len(book_rows), len(scroll_rows)))
    verify_dp_rows('desktop', book_rows, 'shop-books')
    add('[desktop] shop-books-class-icon', all(icon_base(r['src']) == 'b23-book-warrior-crimson' for r in book_rows),
        'srcs=%s' % sorted(set(icon_base(r['src']) for r in book_rows)))
    add('[desktop] shop-scroll-icon', all(icon_base(r['src']) == 'b23-scroll-class-change' for r in scroll_rows) and all(r['w'] > 0 for r in scroll_rows),
        'srcs=%s' % [icon_base(r['src']) for r in scroll_rows])
    p2 = shot(pg, 'act1-skill-shop-book-icons-fixed.png')
    print('SHOT', p2, flush=True)

    # ── 4. 보유 스킬책 탭 (변경권 1장 추가 구매 후 — 변경권 줄까지 확인)
    pg.evaluate("() => { window.A1.S.gold = 3000; window.Act1JobChange.buyChangeScroll(); }")
    pg.wait_for_timeout(200)
    pg.evaluate("() => document.querySelector('#a1JcTabs [data-jc-tab=\\\"books\\\"]').click()")
    pg.wait_for_timeout(500)
    books = pg.evaluate(JOBROWS_JS)
    scroll_rows2 = [r for r in books if '전직 변경권' in r['txt']]
    book_rows2 = [r for r in books if '전직 변경권' not in r['txt']]
    add('[desktop] owned-books-rows', len(book_rows2) >= 3 and len(scroll_rows2) == 1, 'books=%d scroll=%d' % (len(book_rows2), len(scroll_rows2)))
    verify_dp_rows('desktop', books, 'owned-books')
    add('[desktop] owned-books-scroll-icon', all(icon_base(r['src']) == 'b23-scroll-class-change' for r in scroll_rows2),
        'srcs=%s' % [icon_base(r['src']) for r in scroll_rows2])
    pg.evaluate("() => window.Act1JobChange.close()")
    pg.wait_for_timeout(200)

    # ── 5. 다른 직업 상점 확인 (궁수·마법사·도적 — 직업별 새 컨텍스트)
    for cls, exp in [('ranger', 'b23-book-archer-forest'), ('mage', 'b23-book-mage-sapphire'), ('rogue', 'b23-book-rogue-obsidian')]:
        c2 = launch_ctx(pw, False, 'cls_' + cls)
        p2 = c2.pages[0] if c2.pages else c2.new_page()
        e2 = make_err_hooks(p2)
        try:
            boot_game(p2, base, cls, cls)
            r = p2.evaluate(r"""() => { const J = window.Act1JobChange; J.open({ tab: 'shop' }); return { classId: J.info().classId }; }""")
            p2.wait_for_timeout(500)
            rows = p2.evaluate(JOBROWS_JS)
            brs = [x for x in rows if '전직 변경권' not in x['txt']]
            add('[desktop] shop-%s-class-book-icon' % cls, r['classId'] == cls and len(brs) >= 6 and all(icon_base(x['src']) == exp and x['w'] > 0 for x in brs),
                'cls=%s n=%d srcs=%s' % (r['classId'], len(brs), sorted(set(icon_base(x['src']) for x in brs))))
            add('[desktop] %s-console-errors-0' % cls, len([e for e in e2 if 'GLTFLoader' not in e]) == 0, 'errors=%s' % e2[:4])
            p2.evaluate("() => window.Act1JobChange.close()")
        finally:
            try:
                c2.close()
            except Exception:
                pass

    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[desktop] console-errors-0', len(errs_f) == 0, 'errors=%s' % errs_f[:5])
    add('[desktop] pageerror-0', not any(e.startswith('pageerror') for e in errs), 'errors=%s' % errs[:5])
    try:
        ctx.close()
    except Exception:
        pass


def run_mobile(pw, base):
    tag = 'mobile'
    ctx = launch_ctx(pw, True, tag)
    pg = ctx.pages[0] if ctx.pages else ctx.new_page()
    errs = make_err_hooks(pg)
    boot_game(pg, base, tag, 'mage')
    pg.evaluate(r"""() => {
      const J = window.Act1JobChange, S = window.Act1SharedStash, A = window.A1;
      A.S.gold = 6000;
      ['sk_sage_arcane_dart', 'sk_sage_mana_ward', 'aura_flame'].forEach(id => J.qaGrantBook(id));
      ['sk_archmage_star_bolt', 'sk_archmage_astral_nova', 'aura_frost', 'aura_venom'].forEach(id => { const g = J.qaGrantBook(id); S.depositBook(g.uid); });
      const sc = J.buyChangeScroll();
      const scUids = Object.keys(J.state().scrolls).filter(k => J.state().scrolls[k].qty === 1 && !J.state().scrolls[k].consumed);
      if (scUids.length) S.depositBook(scUids[0]);
    }""")
    pg.evaluate("() => window.Act1SharedStash.open()")
    pg.wait_for_timeout(700)
    carry = pg.evaluate(r"() => Array.from(document.querySelectorAll('#a1StashWin #a1StCarry .st-item')).map(e => { const im = e.querySelector('.pic img'); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), src: im ? im.getAttribute('src') : null, w: im ? im.naturalWidth : 0, h: im ? im.naturalHeight : 0 }; })")
    stash = pg.evaluate(r"() => Array.from(document.querySelectorAll('#a1StashWin #a1StItems .st-item')).map(e => { const im = e.querySelector('.pic img'); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), src: im ? im.getAttribute('src') : null, w: im ? im.naturalWidth : 0, h: im ? im.naturalHeight : 0 }; })")
    verify_dp_rows('mobile', carry, 'stash-carry')
    verify_dp_rows('mobile', stash, 'stash-stored')
    cm = {r['txt']: icon_base(r['src']) for r in carry}
    sm = {r['txt']: icon_base(r['src']) for r in stash}
    add('[mobile] stash-mage-icons', any('마력 탄환' in k and v == 'b23-book-mage-sapphire' for k, v in cm.items()) and any('보호의 막' in k and v == 'b23-book-mage-sapphire' for k, v in cm.items()) and any('화염의 가호' in k and v == 'b23-aura-flame' for k, v in cm.items()) and any(v == 'b23-aura-venom' for k, v in sm.items()) and any(v == 'b23-scroll-class-change' for k, v in sm.items()),
        'carry=%s stash=%s' % (cm, sm))
    pg.evaluate("() => window.Act1SharedStash.close()")
    pg.wait_for_timeout(200)
    pg.evaluate("() => window.Act1JobChange.open({ tab: 'shop' })")
    pg.wait_for_timeout(500)
    rows = pg.evaluate(JOBROWS_JS)
    brs = [x for x in rows if '전직 변경권' not in x['txt']]
    srs = [x for x in rows if '전직 변경권' in x['txt']]
    add('[mobile] shop-mage-icons', len(brs) >= 6 and all(icon_base(x['src']) == 'b23-book-mage-sapphire' and x['w'] > 0 for x in brs) and all(icon_base(x['src']) == 'b23-scroll-class-change' for x in srs),
        'n=%d srcs=%s scroll=%s' % (len(brs), sorted(set(icon_base(x['src']) for x in brs)), [icon_base(x['src']) for x in srs]))
    add('[mobile] shop-no-broken', all(x['w'] > 0 for x in rows), 'broken=%s' % [x['txt'][:16] for x in rows if not x['w'] > 0])
    pg.evaluate("() => window.Act1JobChange.close()")
    errs_f = [e for e in errs if 'GLTFLoader' not in e]
    add('[mobile] console-errors-0', len(errs_f) == 0, 'errors=%s' % errs_f[:5])
    add('[mobile] pageerror-0', not any(e.startswith('pageerror') for e in errs), 'errors=%s' % errs[:5])
    try:
        ctx.close()
    except Exception:
        pass


def main():
    os.makedirs(os.path.dirname(PROBE_JSON), exist_ok=True)
    side = os.environ.get('UC_SIDE', '').strip().lower()
    srv, port = start_fixed_server(H.REPO)
    base = 'http://127.0.0.1:%d' % port
    print('server %s' % base, flush=True)
    with sync_playwright() as pw:
        try:
            if side in ('', 'desktop'):
                run_desktop(pw, base)
            if side in ('', 'mobile'):
                run_mobile(pw, base)
        finally:
            try:
                srv.shutdown()
            except Exception:
                pass
    fails = [r for r in RESULTS if not r['ok']]
    out = {'results': RESULTS, 'fails': ['%s — %s' % (r['name'], r['detail']) for r in fails], 'pass': len(fails) == 0}
    with open(PROBE_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('\n===== PASS=%s fails=%d =====' % (out['pass'], len(fails)))
    for f in out['fails'][:30]:
        print('FAIL:', f)
    sys.exit(0 if out['pass'] else 1)


if __name__ == '__main__':
    main()
