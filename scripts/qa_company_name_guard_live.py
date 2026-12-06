#!/usr/bin/env python3
"""라이브(https://sky1856.github.io/Us-stock-chart/hq/) 사명 가드 확인 — 읽기 전용.

supabase 요청은 전부 abort 하므로 서버 쓰기는 0건이다. 차단되는 이름만 시도하고
정상 창업은 클릭하지 않는다(라이브 DB에 행을 만들지 않기 위해).
"""
import asyncio
import json
import os

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

LIVE = 'https://sky1856.github.io/Us-stock-chart/hq/'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = os.path.join(os.path.dirname(os.path.dirname(ROOT)), 'downloads', '사명가드-라이브-390.png')
W = {"granted": True, "name": "김테스트", "company": "", "office": "default", "offices": {}, "furn": {},
     "crew": [], "owned": {}, "accs": {}, "spent": 0, "bonus": 0, "prize": 6000, "pnlCut": 0, "earn": 0,
     "cashAdj": 0}
SEED = ("(() => { try { const w = %s; localStorage.setItem('ckq.my.name','김테스트');"
        " localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify(w));"
        " localStorage.removeItem('ckq-admin-pin-hash'); } catch (e) {} })()" % json.dumps(W))
STATE = """() => {
  var box = null;
  Array.prototype.forEach.call(document.querySelectorAll('[data-company-box]'), function (b) {
    if (!box && b.offsetParent !== null) box = b;
  });
  var inp = box ? box.querySelector('[data-co-in]') : null;
  var warn = box ? box.querySelector('[data-co-warn]') : null;
  var t = document.querySelector('.toast');
  return { bad: !!(inp && inp.getAttribute('data-co-bad')), warn: !!(warn && !warn.hidden),
           company: String(SHOP.company || ''), spent: Number(SHOP.spent || 0),
           toast: t ? String(t.textContent || '') : '' };
}"""
fails = []
def ok(c, l, e=''):
    print(('  PASS  ' if c else '  FAIL  ') + l + (('  — ' + str(e)) if e else ''))
    if not c: fails.append(l)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        hits = []
        async def block(route):
            hits.append(route.request.url[:80])
            await route.abort()
        await ctx.route('**supabase**', block)
        await ctx.route('**/*.supabase.co/**', block)
        pg = await ctx.new_page()
        await pg.add_init_script(SEED)
        await pg.goto(LIVE, wait_until='load')
        await pg.wait_for_function("() => !document.getElementById('bootLoad')", timeout=180000)
        print('version loaded; supabase blocked attempts:', len(hits))
        await pg.wait_for_timeout(2500)
        try:
            if await pg.locator('#nameBanner.on').count():
                await pg.evaluate("() => { var n=document.getElementById('nameBanner'); if(n) n.classList.remove('on'); window.__nameGate=false; }")
        except Exception:
            pass
        await pg.evaluate("() => openRoom('shop', { nav: true })")
        await pg.wait_for_timeout(1200)
        await pg.evaluate("() => { try { if (typeof closeMorning === 'function') closeMorning(); } catch (e) {} }")
        await pg.wait_for_timeout(300)
        try:
            if await pg.locator('#nameBanner.on').count():
                await pg.evaluate("() => { var n=document.getElementById('nameBanner'); if(n) n.classList.remove('on'); window.__nameGate=false; }")
        except Exception:
            pass
        vis = await pg.evaluate("() => { var b=null; Array.prototype.forEach.call(document.querySelectorAll('[data-company-box]'),function(x){if(!b&&x.offsetParent!==null)b=x;}); return !!b; }")
        if not vis:
            try:
                await pg.click('[data-shop-sum]'); await pg.wait_for_timeout(500)
            except Exception:
                pass
        inp = pg.locator('[data-company-box] [data-co-in]:visible').first
        ok(await inp.count() == 1, '라이브 창업 모달 = 회사명 칸')
        for name in ['초코퀀트', '초코 퀀트', 'Choko-Quant', 'ＣＨＯＫＯＱＵＡＮＴ', '초코퀀트 본사']:
            await inp.fill(name)
            await pg.wait_for_timeout(250)
            st = await pg.evaluate(STATE)
            ok(st['bad'] and st['warn'], '라이브 입력 중 차단 «%s»' % name)
            await pg.locator('[data-company-box] [data-cofound]:visible').first.click()
            await pg.wait_for_timeout(350)
            st = await pg.evaluate(STATE)
            ok(st['company'] == '' and st['spent'] == 0 and '공식 사명' in st['toast'],
               '라이브 창업 차단 «%s»' % name, 'company=%r toast=%s' % (st['company'], st['toast'][:40]))
        os.makedirs(os.path.dirname(SHOT), exist_ok=True)
        await pg.screenshot(path=SHOT)
        print('  shot  ' + SHOT)
        ok(all('supabase' in h for h in hits), '라이브 supabase 요청 = 전부 abort(서버 쓰기 0건)', str(len(hits)) + '건 차단')
        await b.close()
    print('\nlive guard: ' + ('ALL PASS' if not fails else str(len(fails)) + ' FAIL'))
    raise SystemExit(1 if fails else 0)

asyncio.run(main())
