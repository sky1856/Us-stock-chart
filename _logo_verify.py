#!/usr/bin/env python3
"""👑 로고 2연속 클릭 → PIN 7301 → 회장 모드 실측 (로컬/라이브 공용)

usage: python3 _logo_verify.py [url] [prefix]
  · 새 컨텍스트 = 미인증 기기(시크릿창) 조건
  · 서버 DB 쓰기(POST/PATCH/PUT/DELETE)는 전부 차단하고 GET 만 통과 — 테스트가 서버에 흔적을 남기지 않는다
"""
import sys, json
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/hq/index.html'
PFX = sys.argv[2] if len(sys.argv) > 2 else 'browser/logo_verify'

STATE = """() => {const m=document.getElementById('pinModal');
 const t=[...document.querySelectorAll('.toast')].map(x=>x.textContent.trim()).filter(Boolean);
 return {pinOpen:!!(m&&m.classList.contains('open')), pinTitle:(document.getElementById('pinTitle')||{}).textContent||'',
   admOn:document.body.classList.contains('adm-on'), admKnown:document.body.classList.contains('adm-known'),
   name:(window.MY_NAME||localStorage.getItem('ckq.my.name')||''), toasts:t.slice(-2)};}"""


def guard(route, req):
    if req.method in ('POST', 'PATCH', 'PUT', 'DELETE'):
        route.fulfill(status=200, content_type='application/json', body='[]')
    else:
        route.continue_()


def enter(pg, name='테스터'):
    try:
        if pg.locator('#nameBannerIn').is_visible():
            pg.fill('#nameBannerIn', name)
            pg.click('#nameBannerGo')
            pg.wait_for_timeout(900)
    except Exception as e:
        print('  gate:', str(e)[:120])


def dbl(pg, sel, gap=200):
    el = pg.locator(sel).first
    el.click()
    pg.wait_for_timeout(gap)
    el.click()
    pg.wait_for_timeout(600)


results = {}
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])

    def newpage(w=1440, h=900, mobile=False):
        c = b.new_context(viewport={'width': w, 'height': h},
                          is_mobile=mobile, has_touch=mobile,
                          user_agent=('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' if mobile else None))
        c.route('**/rest/v1/**', guard)
        pg = c.new_page()
        pg.goto(URL, wait_until='networkidle')
        pg.wait_for_timeout(1600)
        enter(pg)
        return c, pg

    # ⓪ 1회 클릭만으로는 안 열린다(컨텍스트 A) / 1.7초 간격 2회도 안 열린다(컨텍스트 B) — 오탐 방지
    c, pg = newpage()
    pg.locator('.room-head .mark img').first.click(); pg.wait_for_timeout(500)
    results['single_click'] = pg.evaluate(STATE)['pinOpen']
    c.close()
    c, pg = newpage()
    el = pg.locator('.room-head .mark img').first
    el.click(); pg.wait_for_timeout(1700); el.click(); pg.wait_for_timeout(500)
    results['slow_two_clicks'] = pg.evaluate(STATE)['pinOpen']
    print('⓪ 1회 클릭 PIN열림:', results['single_click'], '· 1.7초 간격 2회 PIN열림:', results['slow_two_clicks'])
    c.close()

    # ① PC 3D — 방 헤더 로고 그림 2연속 클릭 → PIN → 7301 → 회장 모드
    c, pg = newpage()
    print('① PC(3D) 시작:', json.dumps(pg.evaluate(STATE), ensure_ascii=False))
    dbl(pg, '.room-head .mark img')
    st = pg.evaluate(STATE); results['pc_mark'] = st
    print('  로고 2클릭 후:', json.dumps(st, ensure_ascii=False))
    pg.screenshot(path=PFX + '_1_pc_pin.png')
    if st['pinOpen']:
        pg.click('#pinGo'); pg.wait_for_timeout(200)
        results['empty_pin_err'] = pg.text_content('#pinErr')
        pg.fill('#pinIn', '1111'); pg.click('#pinGo'); pg.wait_for_timeout(300)
        results['bad_pin_err'] = pg.text_content('#pinErr')
        pg.fill('#pinIn', '7301'); pg.click('#pinGo'); pg.wait_for_timeout(1200)
        results['after_pin'] = pg.evaluate(STATE)
        print('  빈 PIN →', results['empty_pin_err'], '/ 틀린 PIN →', results['bad_pin_err'])
        print('  7301 입력 후:', json.dumps(results['after_pin'], ensure_ascii=False))
        pg.screenshot(path=PFX + '_2_pc_after_pin.png')
        dbl(pg, '.room-head .mark img')
        results['already_on'] = pg.evaluate(STATE)
        print('  ON 상태에서 2클릭:', json.dumps(results['already_on'], ensure_ascii=False))
    c.close()

    # ② 사이드바 'ChoKo QUANT' 글자 — ☰ 참여자 패널을 열어 .brand 를 화면에 띄운 뒤 2연속 클릭
    c, pg = newpage()
    opened = False
    for sel in ['[data-side-open]', '#sideToggle']:
        try:
            pg.locator(sel + ':visible').first.click(); pg.wait_for_timeout(700); opened = True; break
        except Exception:
            continue
    vis = pg.locator('.brand .brand-txt').first.is_visible()
    print('② 사이드바 열림:', opened, '· .brand-txt 보임:', vis)
    if vis:
        dbl(pg, '.brand .brand-txt')
        results['brand_text'] = pg.evaluate(STATE)
        print('  글자 2클릭 후:', json.dumps(results['brand_text'], ensure_ascii=False))
        pg.screenshot(path=PFX + '_3_side_brand_text.png')
    c.close()

    # ③ 모바일 — 상단 바 로고 2연속 클릭 → PIN → 7301
    c, pg = newpage(393, 695, mobile=True)
    print('③ 모바일 시작:', json.dumps(pg.evaluate(STATE), ensure_ascii=False))
    dbl(pg, '.mbar .mark img')
    results['mobile'] = pg.evaluate(STATE)
    print('  2클릭 후:', json.dumps(results['mobile'], ensure_ascii=False))
    pg.screenshot(path=PFX + '_4_mobile.png')
    if results['mobile']['pinOpen']:
        pg.fill('#pinIn', '7301'); pg.click('#pinGo'); pg.wait_for_timeout(1100)
        results['mobile_after_pin'] = pg.evaluate(STATE)
        print('  7301 후:', json.dumps(results['mobile_after_pin'], ensure_ascii=False))
        pg.screenshot(path=PFX + '_5_mobile_after.png')
    c.close()
    b.close()

print('\nSUMMARY', json.dumps(results, ensure_ascii=False))
