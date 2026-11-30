#!/usr/bin/env python3
"""🏛️ 사무실 사다리 기능 검증 — 사무실별로 실제 해금/정원이 갈리는지 (2026-11-30)

    python3 scripts/qa_office_gate.py

사무실을 garage / wall($3,000) / sky($7,000) 로 바꿔 새로 열면서 확인한다.
  · 정원 = 단칸방 5 · 월가 15 · 오션뷰 30
  · 고문 정원 = 월가 1 · 오션뷰 2
  · 가구 잠금 = 월가에서 황소상·소파 해금(아쿠아리움·바 잠금) · 오션뷰에서 6종 전부 해금 · 단칸방은 4종 잠금
  · 🔴 US 비서·고문 = 월가·단칸방에서는 잠금 · 오션뷰에서만 해금
supabase 쓰기는 라우트에서 503 차단.
"""
import asyncio
import json
import os
import re

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

LIVE = 'https://sky1856.github.io/Us-stock-chart/hq/'
FAIL = []
WROTE = []


def ok(cond, label, extra=''):
    print(('  PASS  ' if cond else '  FAIL  ') + label + (('  — ' + str(extra)) if extra != '' else ''))
    if not cond:
        FAIL.append(label)


SEED = """(office) => {
  try {
    localStorage.setItem('ckq.my.name', '김테스트');
    localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify({
      granted: true, company: '테스트 퀀트', office: office, offices: {}, furn: {},
      spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0, crew: [], crewDay: '',
      owned: {}, accs: {}, name: '김테스트'
    }));
  } catch (e) {}
}"""

READ = r"""() => {
  var cap = document.querySelector('[data-crew-cap]');
  var gf = document.querySelector('[data-guide-furn]');
  var adv = document.querySelector('#shopModal [data-adv-shop] .ins-act');
  var sec = document.querySelector('#shopModal [data-sec-shop] .ins-act');
  var locks = document.querySelectorAll('#shopModal [data-sec-shop] .m5-lock').length
            + document.querySelectorAll('#shopModal [data-adv-shop] .m5-lock').length;
  var locked = [];
  Array.prototype.forEach.call(gf ? gf.querySelectorAll('span') : [], function (s) {
    if (s.textContent.indexOf('🔒') >= 0) locked.push(s.textContent.replace(/[\s🔒]+/g, ' ').trim());
  });
  return {
    capText: cap ? cap.textContent.trim() : '',
    guide: gf ? gf.textContent.replace(/\s+/g, '') : '',
    locked: locked,
    advNote: adv ? adv.textContent.replace(/\s+/g, ' ').trim() : '',
    secNote: sec ? sec.textContent.replace(/\s+/g, ' ').trim() : '',
    usLocks: locks
  };
}"""


async def run_office(b, office):
    ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))

    async def deny(route):
        if route.request.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            WROTE.append(route.request.method + ' ' + route.request.url[:80])
            return await route.fulfill(status=503, body='{}', content_type='application/json')
        return await route.continue_()
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)
    await pg.add_init_script('window.__OFFICE = %s;' % json.dumps(office))
    await pg.add_init_script("""
      try {
        var o = window.__OFFICE;
        localStorage.setItem('ckq.my.name', '김테스트');
        localStorage.setItem('ckq.hq.wallet.v1', JSON.stringify({
          granted: true, company: '테스트 퀀트', office: o, offices: {}, furn: {},
          spent: 0, bonus: 0, prize: 0, pnlCut: 0, earn: 0, crew: [], crewDay: '',
          owned: {}, accs: {}, name: '김테스트'
        }));
      } catch (e) {}
    """)
    await pg.goto(LIVE, wait_until='load', timeout=240000)
    await pg.wait_for_timeout(4200)
    await pg.evaluate("() => window.__CK4.openRoom('shop')")
    await pg.wait_for_timeout(1400)
    d = await pg.evaluate(READ)
    await ctx.close()
    return d, errs


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for office in ('garage', 'wall', 'sky'):
            d, errs = await run_office(b, office)
            print('\n[%s]' % office)
            print('     정원 %s · US 잠금 %d개' % (d['capText'], d['usLocks']))
            print('     잠금 가구 %s' % (d['locked'],))
            print('     가구안내 %s' % d['guide'][-120:])
            print('     고문 %s' % d['advNote'][:110])
            exp_cap = {'garage': '5', 'wall': '15', 'sky': '30'}[office]
            ok(('정원 %s명' % exp_cap) in d['capText'], '%s 팀원 정원 = %s명' % (office, exp_cap), d['capText'])
            n_lock = len(d['locked'])
            want_lock = {'garage': 4, 'wall': 2, 'sky': 0}[office]
            ok(n_lock == want_lock, '%s 잠금 가구 %d종' % (office, want_lock), d['locked'])
            if office == 'wall':
                ok(all('아쿠아리움' in x or '바' in x for x in d['locked']), 'wall 잠금 = 아쿠아리움·바', d['locked'])
            if office == 'garage':
                ok(any('황소' in x for x in d['locked']) and any('소파' in x for x in d['locked']),
                   'garage 잠금에 황소상·소파 포함', d['locked'])
            want_adv = {'garage': '/1명', 'wall': '/1명', 'sky': '/2명'}[office]
            ok(want_adv in d['advNote'], '%s 고문 정원 = %s' % (office, want_adv), d['advNote'][:100])
            us_locked = office != 'sky'
            ok((d['usLocks'] > 0) == us_locked, '%s 🔴 US %s' % (office, '잠금' if us_locked else '해금'), d['usLocks'])
            ok(not errs, '%s pageerror 0건' % office, errs[:2])
        await b.close()
    print('\nsupabase 쓰기 %d건 — 전부 503 차단' % len(WROTE))
    print('\nqa_office_gate: %s' % ('ALL PASS' if not FAIL else '%d FAIL — %s' % (len(FAIL), FAIL)))
    return 1 if FAIL else 0


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
