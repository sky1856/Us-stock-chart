#!/usr/bin/env python3
"""🔒 본사 공식 사명 중복 창업 방지 가드 — 브라우저 검증 (2026-12-06, 회장님 승인 #43063)

    python3 scripts/qa_company_name_guard.py

로컬 worktree 를 그대로 띄워(127.0.0.1) 실제 창업 모달을 조작한다. supabase 쓰기는 라우트에서 차단.

검증 (390×844 모바일 · 1440×900 데스크톱):
  · '초코 퀀트' · 'Choko-Quant' · 'ＣＨＯＫＯＱＵＡＮＴ' · '초코퀀트 본사' → 입력 중 빨간 테두리 + 안내,
    창업 버튼을 눌러도 회사가 만들어지지 않고 안내 토스트
  · '정우 퀀트' → 정상 창업 (팀장 할인 $2,000)
  · 회사명 변경(창업 후 회사방) — 'Choko-Quant' 차단 · '문현 퀀트' 통과
  · 콘솔 에러 0 · 가로 넘침 0
스크린샷: downloads/사명가드-390.png, downloads/사명가드-1440.png
"""
import asyncio
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8137
BASE = 'http://127.0.0.1:%d/hq/' % PORT
SHOTS = os.path.join(os.path.dirname(os.path.dirname(ROOT)), 'downloads')
FAIL = []

WALLET = {
    "granted": True, "name": "김테스트", "company": "", "office": "default",
    "offices": {}, "furn": {}, "crew": [], "owned": {}, "accs": {},
    "spent": 0, "bonus": 0, "prize": 6000, "pnlCut": 0, "earn": 0, "cashAdj": 0,
    "at": "2026-12-01T00:00:00.000Z",
}
SEED = ("(() => { try {"
        " const w = " + json.dumps(WALLET) + ";"
        " localStorage.setItem('ckq.my.name','김테스트');"
        " localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify(w));"
        " localStorage.removeItem('ckq-admin-pin-hash');"
        " localStorage.removeItem('ckq.hq.wallet.v1.sub');"
        "} catch (e) {} })()")


def ok(cond, label, extra=''):
    print(('  PASS  ' if cond else '  FAIL  ') + label + (('  — ' + str(extra)) if extra != '' else ''))
    if not cond:
        FAIL.append(label)


def serve():
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), handler)
    srv.log_message = lambda *a, **k: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


STATE = """() => {
  var box = null;
  Array.prototype.forEach.call(document.querySelectorAll('[data-company-box]'), function (b) {
    if (!box && b.offsetParent !== null) box = b;
  });
  var inp = box ? box.querySelector('[data-co-in]') : null;
  var warn = box ? box.querySelector('[data-co-warn]') : null;
  var btn = box ? box.querySelector('[data-cofound]') : null;
  var t = document.querySelector('.toast');
  return {
    hasBox: !!box,
    inputVisible: !!(inp && inp.offsetParent !== null),
    inputValue: inp ? inp.value : null,
    badMark: !!(inp && inp.getAttribute('data-co-bad')),
    warnShown: !!(warn && !warn.hidden && warn.offsetParent !== null),
    warnText: warn ? warn.textContent : '',
    toast: t ? String(t.textContent || '') : '',
    company: (typeof SHOP !== 'undefined') ? String(SHOP.company || '') : null,
    spent: (typeof SHOP !== 'undefined') ? Number(SHOP.spent || 0) : null,
    sw: document.documentElement.scrollWidth, iw: window.innerWidth
  };
}"""


async def dismiss_name_gate(pg):
    """첫 입장 이름 배너를 닫는다.

    QA 는 supabase 를 막고 돌리므로 '입장하기'의 서버 이름 확인이 실패해 배너가 남는다.
    이름은 이미 init script 로 저장돼 있으므로(ckq.my.name=김테스트) 배너만 내린다 — 가드 검증과 무관한 앞단계.
    """
    try:
        if await pg.locator('#nameBanner.on').count():
            await pg.evaluate("() => { var n = document.getElementById('nameBanner'); if (n) n.classList.remove('on'); window.__nameGate = false; }")
            await pg.wait_for_timeout(250)
            return True
    except Exception as exc:
        print('  note  이름 배너 처리 실패: ' + str(exc)[:120])
    return False


async def open_shop_page(b, w, h):
    ctx = await b.new_context(viewport={'width': w, 'height': h},
                              is_mobile=(w < 500), has_touch=(w < 500), device_scale_factor=1)
    await ctx.route('**/*.supabase.co/**', lambda route: asyncio.ensure_future(route.abort()))
    pg = await ctx.new_page()
    await pg.add_init_script(SEED)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    await pg.goto(BASE, wait_until='load')
    await pg.wait_for_function("() => !document.getElementById('bootLoad')", timeout=180000)
    await pg.wait_for_timeout(2500)
    await dismiss_name_gate(pg)
    await pg.evaluate("() => openRoom('shop', { nav: true })")
    await pg.wait_for_timeout(900)
    await dismiss_name_gate(pg)
    # 모바일은 [▾ 지갑·회사 상세]가 접혀 있다 — 펼쳐서 회사명 칸을 보이게 한다
    vis = await pg.evaluate("() => { var b=null; Array.prototype.forEach.call(document.querySelectorAll('[data-company-box]'),function(x){if(!b&&x.offsetParent!==null)b=x;}); return !!b; }")
    if not vis:
        try:
            await pg.click('[data-shop-sum]', timeout=3000)
            await pg.wait_for_timeout(500)
        except Exception:
            pass
    return ctx, pg, errs


async def fill_name(pg, name):
    inp = pg.locator('[data-company-box] [data-co-in]:visible').first
    if await inp.count() == 0:
        return False
    await inp.fill(name)
    await pg.wait_for_timeout(220)
    return True


async def click_found(pg):
    await pg.locator('[data-company-box] [data-cofound]:visible').first.click()


async def run_width(b, w, h, shot_name):
    print('\n[%dx%d]' % (w, h))
    ctx, pg, errs = await open_shop_page(b, w, h)
    st = await pg.evaluate(STATE)
    ok(st['hasBox'], '창업 모달 = 회사명 칸 표시', st['inputValue'])
    if not st['hasBox']:
        await ctx.close()
        return

    blocked = ['초코 퀀트', 'Choko-Quant', 'ＣＨＯＫＯＱＵＡＮＴ', '초코퀀트 본사', 'chokoquantleague']
    for name in blocked:
        await fill_name(pg, name)
        st = await pg.evaluate(STATE)
        ok(st['badMark'] and st['warnShown'], '입력 중 차단 표시 «%s»' % name, st['warnText'][:40])
        await click_found(pg)
        await pg.wait_for_timeout(320)
        st = await pg.evaluate(STATE)
        ok(st['company'] == '' and st['spent'] == 0, '창업 차단 «%s»' % name,
           'company=%r spent=%r' % (st['company'], st['spent']))
        ok('공식 사명' in st['toast'], '차단 안내 문구 «%s»' % name, st['toast'][:70])
        if name == '초코 퀀트':
            os.makedirs(SHOTS, exist_ok=True)
            await pg.screenshot(path=os.path.join(SHOTS, shot_name))
            print('  shot  ' + os.path.join(SHOTS, shot_name))

    await fill_name(pg, '정우 퀀트')
    st = await pg.evaluate(STATE)
    ok(not st['badMark'] and not st['warnShown'], '일반 사명 = 경고 없음')
    await click_found(pg)
    await pg.wait_for_timeout(600)
    st = await pg.evaluate(STATE)
    ok(st['company'] == '정우 퀀트' and st['spent'] == 2000, '일반 사명 정상 창업(팀장 할인 $2,000)',
       'company=%r spent=%r' % (st['company'], st['spent']))

    # 회사명 변경 — 창업 후 [🏢 내 회사](company) 방의 이름 변경 버튼과 같은 함수(companyRename)
    await pg.evaluate("() => { window.prompt = function () { return 'Choko-Quant'; }; }")
    await pg.evaluate("() => companyRename()")
    await pg.wait_for_timeout(300)
    st = await pg.evaluate(STATE)
    ok(st['company'] == '정우 퀀트', '사명 변경 차단 «Choko-Quant»', 'company=%r' % st['company'])
    await pg.evaluate("() => { window.prompt = function () { return '문현 퀀트'; }; }")
    await pg.evaluate("() => companyRename()")
    await pg.wait_for_timeout(300)
    st = await pg.evaluate(STATE)
    ok(st['company'] == '문현 퀀트', '일반 사명 변경 통과', 'company=%r' % st['company'])

    st = await pg.evaluate(STATE)
    ok(st['sw'] <= st['iw'] + 1, '가로 넘침 없음', 'scrollWidth=%s innerWidth=%s' % (st['sw'], st['iw']))
    bad = [e for e in errs if 'supabase' not in e.lower() and 'failed to fetch' not in e.lower()
           and 'net::ERR' not in e and 'ERR_FAILED' not in e]
    ok(len(bad) == 0, '콘솔 에러 0', ' | '.join(bad[:3]))
    await ctx.close()


async def main():
    srv = serve()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        await run_width(b, 390, 844, '사명가드-390.png')
        await run_width(b, 1440, 900, '사명가드-1440.png')
        await b.close()
    srv.shutdown()
    print('\ncompany name guard QA: ' + ('ALL PASS' if not FAIL else str(len(FAIL)) + ' FAIL'))
    print(json.dumps({'fails': FAIL}, ensure_ascii=False))
    raise SystemExit(1 if FAIL else 0)


if __name__ == '__main__':
    asyncio.run(main())
