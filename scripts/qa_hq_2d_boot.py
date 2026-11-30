#!/usr/bin/env python3
"""🐛 2D 모드 새로고침 멈춤 — 부팅 회귀 QA (390×844 · Supabase 차단 · 쓰기 0)

    python3 scripts/qa_hq_2d_boot.py [--url URL] [--shot PREFIX]

검사 항목
  ① `localStorage['choko-hq-mode'] = '2d'` 로 새로고침해도 pageerror 0건
  ② 2D 채팅 화면이 정상 부팅(#chat 에 말풍선이 있고, body 가 2d 모드)
  ③ 날짜 구분선(`.daydiv`)이 오늘 날짜로 채워진다 (CK6_DOW 폴백 확인)
  ④ 2D → 3D → 2D 재전환도 에러 0
  ⑤ 390px 가로 넘침 0

기본 대상은 로컬 `hq/index.html`. 라이브는 `--url https://sky1856.github.io/Us-stock-chart/hq/index.html`.
"""
import argparse
import asyncio
import os
import re
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8161
BASE = 'http://127.0.0.1:%d/' % PORT
FAIL = []


def ok(cond, label, extra=''):
    print(('  PASS  ' if cond else '  FAIL  ') + label + (('  — ' + str(extra)) if extra != '' else ''))
    if not cond:
        FAIL.append(label)


def serve():
    h = partial(SimpleHTTPRequestHandler, directory=ROOT)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), h)
    srv.log_message = lambda *a, **k: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def block_supabase(pg):
    async def deny(route):
        return await route.fulfill(status=503, body='{}', content_type='application/json')
    await pg.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'), deny)


SNAP = r"""() => {
  const chat = document.getElementById('chat');
  const day = chat ? chat.querySelector('.daydiv') : null;
  return {
    bodyCls: document.body.className,
    mode2d: !document.body.classList.contains('mode3d'),
    bubbles: chat ? chat.querySelectorAll('.msg').length : -1,
    day: day ? (day.textContent || '').trim() : '',
    bootGone: !document.getElementById('bootLoad'),
    sw: document.documentElement.scrollWidth, iw: innerWidth
  };
}"""


async def boot(b, url, shot_prefix):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pg = await ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    await block_supabase(pg)
    await pg.goto(url, wait_until='load', timeout=240000)
    # 1차 부팅(기본 3D) 후 2D 로 저장하고 새로고침 — 사용자가 겪은 그 경로
    await pg.wait_for_timeout(2500)
    s3d = await pg.evaluate(SNAP)
    errs3d = list(errs)
    errs.clear()
    await pg.evaluate("() => { localStorage.setItem('choko-hq-mode', '2d'); }")
    await pg.reload(wait_until='load', timeout=240000)
    await pg.wait_for_timeout(3500)
    if shot_prefix:
        await pg.screenshot(path=shot_prefix + '_2d.png')
    return ctx, pg, errs, (s3d, errs3d)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default=None)
    ap.add_argument('--shot', default=os.path.join(ROOT, '_qa_2d_boot'))
    a = ap.parse_args()
    url = a.url or (BASE + 'hq/index.html')
    if not a.url:
        serve()

    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, pg, errs, (s3d, errs3d) = await boot(b, url, a.shot)

        print('\n[0] 390×844 — 기본(3D) 부팅 회귀 확인')
        real3d = [e for e in errs3d if 'Failed to load resource' not in e]
        for e in real3d:
            print('     ! ' + e)
        ok(s3d['bodyCls'].find('mode3d') >= 0, 'body 가 3D 모드로 부팅', s3d['bodyCls'])
        ok(not real3d, '기본 3D 부팅 에러 0건', real3d[:4])

        print('\n[1] 390×844 — choko-hq-mode=2d 새로고침')
        s = await pg.evaluate(SNAP)
        ok(s['bootGone'], '부팅 완료(bootLoad 사라짐)', s['bootGone'])
        real = [e for e in errs if 'Failed to load resource' not in e]
        print('   (전체 수집: %d건 — 네트워크 503 %d건)' % (len(errs), len(errs) - len(real)))
        for e in real:
            print('     ! ' + e)
        ok(not real, 'pageerror/콘솔에러 0건', real[:4])
        ok(s['mode2d'], 'body 가 2D 모드로 부팅', s['bodyCls'])
        ok(s['bubbles'] > 0, '2D 채팅 말풍선 렌더', s['bubbles'])
        ok(s['day'] != '', '날짜 구분선 표시', s['day'])
        ok(re.search(r'요일', s['day']) is not None, '날짜에 요일까지 채워짐(CK6_DOW)', s['day'])
        ok(s['sw'] <= s['iw'] + 1, '390px 가로 넘침 0', (s['sw'], s['iw']))

        print('\n[2] 2D → 3D → 2D 재전환')
        errs.clear()
        await pg.evaluate("() => { localStorage.setItem('choko-hq-mode', '3d'); }")
        await pg.reload(wait_until='load', timeout=240000)
        await pg.wait_for_timeout(2500)
        await pg.evaluate("() => { localStorage.setItem('choko-hq-mode', '2d'); }")
        await pg.reload(wait_until='load', timeout=240000)
        await pg.wait_for_timeout(3000)
        s2 = await pg.evaluate(SNAP)
        real2 = [e for e in errs if 'Failed to load resource' not in e]
        for e in real2:
            print('     ! ' + e)
        ok(not real2, '재전환 후 에러 0건', real2[:4])
        ok(s2['mode2d'] and s2['bubbles'] > 0, '재전환 후 2D 채팅 정상', (s2['mode2d'], s2['bubbles']))
        await ctx.close()
        await b.close()

    print('\n' + ('ALL PASS' if not FAIL else 'FAILED: ' + ' | '.join(FAIL)))
    return 0 if not FAIL else 1


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
