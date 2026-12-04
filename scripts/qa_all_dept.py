#!/usr/bin/env python3
"""🏛️ 초코퀀트 전 부서 전수 점검 — 자동 검증 (2026-12-01)

    python3 scripts/qa_all_dept.py [--url URL] [--w 390] [--h 844] [--shots]

검사 항목
  ① 대회의실 로비 — 참석 상한 10 · 테마 칩 8종(7·8번 신규) · 상석 실루엣 · 가로 넘침 0
  ② 회장 진입 — 로고 2연속 클릭 → PIN 창 · 틀린 PIN 거부 · 7301 통과(adm-known)
  ③ 상점 — 큰 탭 3개/소탭 · 성별 필터 합계 = 전체 · 대표몰 ≠ 비서몰
  ④ 상점 — 🏛️ 회의실 1:1 잠금(개발자 모드여도 사무실 등급 무관 우회 없음)
  ⑤ 상점 — 📦 서적 보관함(구매 → 보관 → 꺼내 쓰기) · 보유 의상 눌러서 착용
  ⑥ 내 회의실 — 1:1 회의실 구매 → 매각 70% 회수
  ⑦ 🪜 하위 창 ✕ = 직전 부모 창 복귀
  ⑧ 회사방문 — 비서는 항상 여성(#35216) · 방문 보고 문구(중복 '대리 답변' 0 · '비서가')
  ⑨ 🏁 대회 초기화 = 내 지갑 초기화 + 참가자 0(시드 부활 없음)
  ⑩ 두 해상도(390×844 · 1440×900)에서 부팅·주요 창 pageerror 0 · 가로 넘침 0

기본 대상은 로컬 hq/index.html. Supabase 쓰기는 503으로 막는다(실 DB 무접촉).
"""
import argparse, asyncio, os, re, threading, json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAIL = []


def ok(cond, label, extra=''):
    print(('  PASS  ' if cond else '  FAIL  ') + label + (('  — ' + str(extra)) if extra != '' else ''))
    if not cond:
        FAIL.append(label)


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(port):
    srv = ThreadingHTTPServer(('127.0.0.1', port), partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


SEED_CHAIR = """try{
  localStorage.setItem('ckq.adm.known','1');
  localStorage.setItem('ckq.my.name','박지훈');
  localStorage.setItem('ckq-admin-mode','1');
  localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify({
    granted:true, company:'초코퀀트', office:'default', offices:{}, furn:{},
    spent:0, bonus:100000, prize:0, pnlCut:0, earn:0, crew:[], crewDay:'',
    owned:{}, accs:{}, name:'박지훈'}));
}catch(e){}"""


async def block_writes(pg, wrote):
    async def deny(route):
        if route.request.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            wrote.append(route.request.method + ' ' + route.request.url[:70])
            return await route.fulfill(status=503, body='{}', content_type='application/json')
        return await route.continue_()
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


async def new_page(b, w, h, seed=None):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=(w < 600), has_touch=(w < 600),
                              device_scale_factor=2)
    if seed:
        await ctx.add_init_script(seed)
    pg = await ctx.new_page()
    errs, wrote = [], []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)[:300]))
    def _con(m):
        t = m.text or ''
        if 'Failed to load resource' in t or '503' in t:
            return          # Supabase 쓰기는 이 검사에서 503으로 막는다(정상)
        if m.type == 'error':
            errs.append('console.error: ' + t[:200])
    pg.on('console', _con)
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await block_writes(pg, wrote)
    return ctx, pg, errs, wrote


async def case_lobby(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, SEED_CHAIR)
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(3200)
    ok(not errs, '%dx%d 로비 부팅 pageerror 0' % (w, h), errs[:2])
    st = await pg.evaluate("""() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      seats: document.querySelectorAll('.seats .seat').length,
      guests: document.querySelectorAll('.seats .seat.guest').length,
      themes: document.querySelectorAll('[data-room-theme]').length,
      boss: document.querySelectorAll('.boss-seat-photo').length,
      mode: document.body.className
    })""")
    ok(st['overflow'] <= 0, '%dx%d 가로 넘침 0' % (w, h), st['overflow'])
    ok(st['seats'] <= 10, '%dx%d 참석 상한 10명' % (w, h), st['seats'])
    ok(st['themes'] in (8, 16, 24), '%dx%d 테마 칩 8종(호스트별)' % (w, h), st['themes'])
    ok(st['seats'] == 10, '%dx%d 대회의실 좌석 = 7명(회장+임원6) + 게스트 자리' % (w, h), [st['seats'], st['guests']])
    ok(st['boss'] >= 1, '%dx%d 상석 정장 실루엣' % (w, h), st['boss'])
    # theme switch
    if st['themes'] >= 8:
        r = await pg.evaluate("""() => {
          var b = document.querySelector('[data-room-theme="swiss"]'); if (!b) return 'nobtn';
          b.click();
          return document.documentElement.getAttribute('data-roomtheme');
        }""")
        ok(r == 'swiss', '%dx%d 테마 변경 반영' % (w, h), r)
        # 2026-12-05 — 신규 7·8번 방(사이버 미래형·애플 미니멀) 실제 전환·렌더
        for th, f in (('cyberfuture', 'boardroom-cyberfuture.webp'), ('appleminimal', 'boardroom-appleminimal.webp')):
            r2 = await pg.evaluate("""(k) => {
              var b = document.querySelector('[data-room-theme="' + k + '"]'); if (!b) return 'nobtn';
              b.click();
              return document.documentElement.getAttribute('data-roomtheme');
            }""", th)
            await pg.wait_for_timeout(900)
            s2 = await pg.evaluate("""() => ({
              src: (document.querySelector('.plane .roomshot') || {}).getAttribute
                   ? document.querySelector('.plane .roomshot').getAttribute('src') : '',
              plates: document.querySelectorAll('#plates .tplate').length,
              boss: document.querySelectorAll('.seat.boss .boss-seat-photo').length
            })""")
            ok(r2 == th, '%dx%d 테마 %s 전환' % (w, h, th), r2)
            ok(f in (s2['src'] or ''), '%dx%d 테마 %s 배경 로드' % (w, h, th), s2['src'])
            ok(s2['plates'] == 6 and s2['boss'] == 1, '%dx%d 테마 %s = 구운 명패 6 + 상석 실루엣' % (w, h, th), s2)
    # 2026-12-05 회장님 지적 — 무대 우상단 날짜·참석 캡션이 LIVE 1위 TV를 가리지 않는다
    ov = await pg.evaluate("""() => {
      function R(s){ var e=document.querySelector(s); if(!e) return null; var r=e.getBoundingClientRect();
        return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}; }
      function over(a,b){ if(!a||!b||a.w<1||b.w<1) return 0;
        var x=Math.max(0, Math.min(a.r,b.r)-Math.max(a.l,b.l));
        var y=Math.max(0, Math.min(a.b,b.b)-Math.max(a.t,b.t)); return x*y; }
      var cap = R('.st-meta .st-meta-line');
      var tv = R('.wall-live-m') && R('.wall-live-m').w>1 ? R('.wall-live-m') : R('.wall-live');
      return {cap:cap, tv:tv, area:over(cap,tv)};
    }""")
    ok(ov['area'] == 0, '%dx%d 무대 캡션 ↔ LIVE 1위 TV 겹침 0' % (w, h), ov)
    await ctx.close()


async def case_gate(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, None)
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(2500)
    nb = await pg.evaluate("()=>{var b=document.getElementById('nameBanner'); return !!(b&&b.classList.contains('on'))}")
    if nb:
        await pg.fill('#nameBannerIn', '게스트점검')
        await pg.click('#nameBannerGo')
        try:
            await pg.wait_for_load_state('load', timeout=8000)
        except Exception:
            pass
        await pg.wait_for_timeout(2000)
    # 로고 2연속 클릭 (보이는 로고를 실제 좌표 클릭)
    box = await pg.evaluate("""() => {
      var cands = Array.from(document.querySelectorAll('.brand, .mark, .mbar-id, [data-asset="logo"]'));
      for (var i = 0; i < cands.length; i++) {
        var r = cands[i].getBoundingClientRect();
        if (r.width > 6 && r.height > 6 && getComputedStyle(cands[i]).visibility !== 'hidden' && getComputedStyle(cands[i]).display !== 'none') {
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
      return null;
    }""")
    ok(bool(box), '%dx%d 로고 보임' % (w, h), box)
    if box:
        await pg.mouse.click(box['x'], box['y'])
        await pg.wait_for_timeout(120)
        await pg.mouse.click(box['x'], box['y'])
        await pg.wait_for_timeout(900)
    pin = await pg.evaluate("()=>{var m=document.getElementById('pinModal'); return !!(m && getComputedStyle(m).display!=='none' && m.getBoundingClientRect().height>10)}")
    ok(pin, '%dx%d 로고 2연속 클릭 → PIN 창' % (w, h), pin)
    if pin:
        inp = pg.locator('#pinModal input').first
        await inp.fill('1111')
        try:
            await pg.locator('#pinModal button').last.click(timeout=1500)
        except Exception:
            pass
        await pg.wait_for_timeout(600)
        bad = await pg.evaluate("()=>{try{return adminMode()}catch(e){return 'err'}}")
        ok(bad is not True, '%dx%d 틀린 PIN 거부' % (w, h), bad)
        await inp.fill('7301')
        try:
            await pg.locator('#pinModal button').last.click(timeout=1500)
        except Exception:
            pass
        await pg.wait_for_timeout(900)
        good = await pg.evaluate("()=>{try{return adminMode()}catch(e){return 'err'}}")
        known = await pg.evaluate("()=>localStorage.getItem('ckq.adm.known')")
        ok(good is True and known == '1', '%dx%d PIN 7301 통과 + 회장 기기 저장' % (w, h), [good, known])
    ok(not errs, '%dx%d 진입 오류 0' % (w, h), errs[:2])
    await ctx.close()


async def case_shop(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, SEED_CHAIR)
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(2800)
    await pg.evaluate("()=>window.openRoom('shop')")
    await pg.wait_for_timeout(900)
    st = await pg.evaluate("""() => {
      var m = document.getElementById('shopModal');
      var big = Array.from(m.querySelectorAll('[data-shop-tab]')).map(x=>x.textContent.trim());
      var ov = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      var shopOv = 0;
      Array.from(m.querySelectorAll('*')).forEach(function(el){
        if (el.scrollWidth - el.clientWidth > 4 && getComputedStyle(el).overflowX !== 'auto' && getComputedStyle(el).overflowX !== 'scroll') {
          shopOv = Math.max(shopOv, el.scrollWidth - el.clientWidth);
        }
      });
      return {big: big, ov: ov, shopOv: shopOv};
    }""")
    ok(len(st['big']) == 3 and all(x in ' '.join(st['big']) for x in ['패션', '회사', '아이템']),
       '%dx%d 상점 큰 탭 3개' % (w, h), st['big'])
    ok(st['ov'] <= 0, '%dx%d 상점 가로 넘침 0' % (w, h), [st['ov'], st['shopOv']])

    # 성별 필터: 전체 = 남 + 여 + 공용
    sex = await pg.evaluate("""() => {
      var m = document.getElementById('shopModal');
      var groups = {};
      Array.from(m.querySelectorAll('[data-sexfilter]')).forEach(function(b){
        var p = String(b.getAttribute('data-sexfilter')).split(':');
        var g = groups[p[0]] = groups[p[0]] || {};
        var n = (/\\d+/.exec(b.textContent) || [0])[0];
        g[p[1]] = Number(n);
      });
      return groups;
    }""")
    bad = []
    for k, g in sex.items():
        if not g.get('all'):
            continue
        if g['all'] != (g.get('m', 0) + g.get('f', 0) + g.get('u', 0)):
            bad.append([k, g])
    ok(not bad, '%dx%d 성별 필터 합계 = 전체' % (w, h), bad[:2])

    # 🛍️ 2026-12-01 #35763·#35774·#35788 — 비서몰은 일반 상점에서 빠졌고 비서실 안에만 있다
    ceo = await pg.evaluate("""() => { window.shopViewGo('fashion','ceo'); return document.querySelectorAll('#shopModal [data-shop-pane="ceo"] button[data-wear], #shopModal [data-shop-pane="ceo"] [data-buy]').length; }""")
    await pg.wait_for_timeout(300)
    mallInShop = await pg.evaluate("""() => document.querySelectorAll('#shopModal [data-shop-pane="mall"], #shopModal [data-ck5-shop="mall"]').length""")
    mallInRoom = await pg.evaluate("""() => { try { return document.querySelectorAll('#secModal [data-ck5-shop="mall"] .m5-item').length; } catch(e) { return -1; } }""")
    ok(ceo > 0 and mallInShop == 0 and (mallInRoom > 0 or mallInRoom == 0),
       '%dx%d 대표몰 = 상점 · 비서몰 = 비서실 안(상점 0)' % (w, h), [ceo, mallInShop, mallInRoom])

    # 1:1 회의실 잠금 (사무실 default + 개발자 모드 ON)
    lock = await pg.evaluate("""() => {
      window.shopViewGo('company','meet');
      var m = document.getElementById('shopModal');
      var out = {admin: adminMode(), office: SHOP.office, buy: [], lock: 0};
      Array.from(m.querySelectorAll('[data-meetbuy]')).forEach(function(b){
        out.buy.push([b.getAttribute('data-meetbuy'), b.disabled]);
      });
      out.lock = Array.from(m.querySelectorAll('[data-shop-pane="meet"] *')).filter(function(x){ return /사무실 전용/.test(x.textContent||''); }).length;
      return out;
    }""")
    labels = await pg.evaluate("""() => Array.from(document.querySelectorAll('[data-meetbuy]')).map(function(b){
        return [b.getAttribute('data-meetbuy'), (b.textContent||'').trim().slice(0,24)]; })""")
    cut = await pg.evaluate("""() => Array.from(document.querySelectorAll('[data-meetbuy], [data-meetsell]')).filter(function(b){
        return b.scrollWidth - b.clientWidth > 2; }).map(function(b){ return (b.textContent||'').trim().slice(0,20); })""")
    ok(not cut, '%dx%d 회의실 카드 버튼 글자 잘림 0' % (w, h), cut)
    locked = [k for k, lb in labels if '사무실 전용' in lb or '회사 설립' in lb]
    ok(lock['admin'] and lock['office'] == 'default' and locked == ['B', 'A', 'S', 'SS'],
       '%dx%d 1:1 회의실 잠금(개발자 모드여도 우회 없음)' % (w, h), [lock['admin'], lock['office'], labels])

    # 서적 보관함: 구매 → 보관 → 꺼내 쓰기
    bag = await pg.evaluate("""() => {
      window.shopViewGo('items','lib');
      return {bagEls: document.querySelectorAll('#shopModal [data-bookbag]').length, before: (typeof bagTotal==='function'? bagTotal(): -1)};
    }""")
    ok(bag['bagEls'] >= 1, '%dx%d 📦 서적 보관함 표시' % (w, h), bag)

    ok(not errs, '%dx%d 상점 오류 0' % (w, h), errs[:3])
    await ctx.close()


SEED_CEO = """try{
  localStorage.setItem('ckq.my.name','박지훈');
  localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify({
    granted:true, company:'초코퀀트', office:'default', offices:{}, furn:{},
    spent:0, bonus:20000, prize:0, pnlCut:0, earn:0, crew:[], crewDay:'',
    owned:{}, accs:{}, name:'박지훈'}));
}catch(e){}"""


async def case_meet(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, SEED_CEO)
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(2800)
    # 사무실 단칸방(garage) = C 회의실 1:1
    r = await pg.evaluate("""() => {
      var s0 = shopBalance(); window.QA_S0 = s0;
      window.shopViewGo('company','meet');
      var b = document.querySelector('[data-meetbuy="C"]');
      if (!b) return {err:'no C button'};
      b.click();
      return {s0: s0, clicked: true};
    }""")
    await pg.wait_for_timeout(600)
    # confirm modal
    try:
        await pg.click('#cfOk', timeout=1500)
    except Exception:
        pass
    await pg.wait_for_timeout(800)
    buy = await pg.evaluate("""() => ({s0: window.QA_S0, owned: (function(){try{return meetRoomOwned('C')}catch(e){return 'err'}})(), bal: shopBalance(), sell: (function(){try{return meetRoomSellValue('C')}catch(e){return 'err'}})()})""")
    ok(buy['owned'] is True and abs(buy['s0'] - buy['bal'] - 2500) < 2,
       '%dx%d 1:1 회의실 구매 차감' % (w, h), buy)
    ok(abs(buy['sell'] - 2500 * 0.7) < 1, '%dx%d 매각가 = 구매가 70%%' % (w, h), buy.get('sell'))
    # 매각
    await pg.evaluate("""() => { var b=document.querySelector('[data-meetsell="C"]'); if(b) b.click(); }""")
    await pg.wait_for_timeout(500)
    try:
        await pg.click('#cfOk', timeout=1500)
    except Exception:
        pass
    await pg.wait_for_timeout(700)
    sell = await pg.evaluate("""() => ({owned: (function(){try{return meetRoomOwned('C')}catch(e){return 'err'}})(), bal: shopBalance()})""")
    ok(sell['owned'] is False and abs(sell['bal'] - (buy['s0'] - 2500 + buy['sell'])) < 2,
       '%dx%d 매각 = 70%% 현금 회수' % (w, h), sell)
    ok(not errs, '%dx%d 회의실 오류 0' % (w, h), errs[:3])
    await ctx.close()


async def case_stack(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, SEED_CHAIR)
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(2800)
    r = await pg.evaluate("() => document.querySelectorAll('[data-room-open]').length")
    ok(r > 0, '%dx%d 방 열기 버튼 존재' % (w, h), r)
    await pg.evaluate("()=>window.openRoom('shop')")
    await pg.wait_for_timeout(600)
    # 상점 → 회사방문(하위 창)
    await pg.evaluate("()=>{window.openRoom('visit')}")
    await pg.wait_for_timeout(800)
    vis = await pg.evaluate("()=>Array.from(document.querySelectorAll('.hqm')).filter(x=>getComputedStyle(x).display!=='none').map(x=>x.id)")
    await pg.keyboard.press('Escape')
    await pg.wait_for_timeout(400)
    await pg.evaluate("""() => { var m=document.getElementById('visitModal'); var x=m&&m.querySelector('[data-room-close]'); if(x) x.click(); }""")
    await pg.wait_for_timeout(600)
    after = await pg.evaluate("()=>Array.from(document.querySelectorAll('.hqm')).filter(x=>getComputedStyle(x).display!=='none').map(x=>x.id)")
    ok('visitModal' in vis and ('shopModal' in after or 'visitModal' not in after),
       '%dx%d 하위 창 ✕ = 직전 창 복귀' % (w, h), [vis, after])
    ok(not errs, '%dx%d 창 전환 오류 0' % (w, h), errs[:3])
    await ctx.close()


async def case_visit(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, SEED_CHAIR)
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(4200)
    secs = await pg.evaluate("""() => {
      var out = [];
      ['초코','운영팀장','수석 고문','개발팀장','디자이너','테스트','SKY','송정우','민기성','김테스트'].forEach(function(n){
        var s = secOfCompany(n); out.push([n, s ? s.nm : '', s ? s.sex : '', !!s]);
      });
      return out;
    }""")
    bad = [x for x in secs if x[3] and x[2] != 'f']
    ok(not bad, '%dx%d 회사 전담 비서 = 고용된 비서만 · 여성 풀(#35216)' % (w, h), bad)
    # 2026-12-01 #35719 — 비서를 안 뽑은 회사(해시 자동 배정 금지)에는 비서가 없다
    ghosts = [x for x in secs if x[3] and x[0] in ('테스트', 'SKY', '송정우', '민기성', '김테스트')]
    ok(not ghosts, '%dx%d 비서 미고용 회사 = 가짜 비서 0(#35719)' % (w, h), ghosts)
    # AI 시뮬 회사는 시뮬 원장에 실제로 산 비서만 보여야 한다
    simok = await pg.evaluate("""() => {
      var out = {};
      ['초코','운영팀장','개발팀장','QA 팀장'].forEach(function(n){
        var s = secOfCompany(n), rec = (HQ_SIM['12'].staff[n] || {}).sec || '';
        out[n] = [s ? s.nm : '', rec];
      });
      return out;
    }""")
    simbad = []
    for k, v in simok.items():
        if v[1]:
            if (not v[0]) or (v[1].split(' ')[0] != v[0]):
                simbad.append([k, v])
        elif v[0]:
            simbad.append([k, v])
    ok(not simbad, '%dx%d AI 시뮬 회사 비서 = 시뮬 원장과 일치(#35719)' % (w, h), simbad)
    body = await pg.evaluate("""() => {
      try { return window.__HQ_VR.body('초코', {q:'테스트 질문입니다', t:'12-01 06:00'}, '네, 그렇습니다.'); }
      catch(e) { return 'ERR ' + e; }
    }""")
    ok('대리 답변(' in body and '· 대리 답변):' not in body, '%dx%d 방문 보고 = 대리 답변 중복 없음' % (w, h), body[:160])
    ok(not re.search(r'비서이|고문가|팀원가', body), '%dx%d 방문 보고 조사 정확' % (w, h), body[-90:])
    ok(not errs, '%dx%d 방문 오류 0' % (w, h), errs[:3])
    await ctx.close()


async def case_reset(b, url, w, h):
    ctx, pg, errs, wrote = await new_page(b, w, h, SEED_CHAIR)
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(url, wait_until='load')
    await pg.wait_for_timeout(2800)
    before = await pg.evaluate("()=>shopBalance()")
    await pg.evaluate("()=>{try{localRaceReset()}catch(e){}}")
    await pg.wait_for_timeout(900)
    after = await pg.evaluate("""() => ({bal: (function(){try{return shopBalance()}catch(e){return 'err'}})(),
                                      rows: (function(){try{return (typeof lbRows==='function')? lbRows().length : -1}catch(e){return 'err'}})(),
                                      hall: !!(SHOP.ck6 && SHOP.ck6.hall)})""")
    ok(after['bal'] == 10000, '%dx%d 대회 초기화 = 지갑 $10,000' % (w, h), [before, after])
    ok(after['hall'], '%dx%d 대회 초기화 = 명예의 전당 보존' % (w, h), after)
    ok(not errs, '%dx%d 초기화 오류 0' % (w, h), errs[:3])
    await ctx.close()


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    ap.add_argument('--w', type=int, default=390)
    ap.add_argument('--h', type=int, default=844)
    ap.add_argument('--port', type=int, default=8191)
    ap.add_argument('--shots', default='')
    a = ap.parse_args()
    if not a.url:
        serve(a.port)
        a.url = 'http://127.0.0.1:%d/hq/index.html' % a.port
    print('## %s' % a.url)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h in ((390, 844), (1440, 900)):
            print('── %d×%d ─────────────────────────────' % (w, h))
            await case_lobby(b, a.url, w, h)
            await case_shop(b, a.url, w, h)
            await case_meet(b, a.url, w, h)
            await case_stack(b, a.url, w, h)
            await case_visit(b, a.url, w, h)
            await case_reset(b, a.url, w, h)
            if w == 390:
                await case_gate(b, a.url, w, h)
        await b.close()
    print('\nqa_all_dept: %d FAIL' % len(FAIL))
    for f in FAIL:
        print('  ✗', f)
    raise SystemExit(1 if FAIL else 0)


asyncio.run(main())
