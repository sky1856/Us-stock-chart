#!/usr/bin/env python3
"""v2 클린 슬레이트 재정비 — Playwright(Chromium headless) 실화면 캡처 + 콘솔 에러 0 + HUD 겹침 0 검증.
실행: python3 medieval-guild/qa/capture_v2_reboot.py [repo-root]
출력: /workspace/downloads/v2-reboot-title.png · v2-reboot-title-class.png · v2-reboot-village-desktop.png · v2-reboot-village-mobile.png
"""
import json, os, sys, threading, time, functools
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

REPO = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = '/workspace/downloads'
PORT = 8137

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    handler = functools.partial(Quiet, directory=REPO)
    srv = ThreadingHTTPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

URL = f'http://127.0.0.1:{PORT}/medieval-guild/index.html'

HUD_RECT_JS = """
() => {
  const els = Array.from(document.querySelectorAll('#hud [data-hud], #hud .door-btn, #hud .hud-link'));
  const rects = els.filter(e => e.offsetParent !== null).map(e => {
    const r = e.getBoundingClientRect();
    return { el: e, name: e.dataset.hud || e.dataset.door || (e.textContent||'').trim().slice(0,10), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) };
  });
  const overlaps = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue; // 부모-자식 컨테이너 관계는 제외
    const ix = Math.min(a.r, b.r) - Math.max(a.x, b.x);
    const iy = Math.min(a.b, b.b) - Math.max(a.y, b.y);
    if (ix > 1 && iy > 1) overlaps.push([a.name, b.name, ix, iy]);
  }
  const vw = window.innerWidth, vh = window.innerHeight;
  const out = rects.filter(r => r.x < -1 || r.y < -1 || r.r > vw + 1 || r.b > vh + 1).map(r => r.name);
  return { vw, vh, count: rects.length, rects: rects.map(({el, ...rest}) => rest), overlaps, outOfViewport: out, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight };
}
"""

def run_flow(page, tag, pick_id, shot_village, shot_class=None, shot_title=None):
    logs = {'console_errors': [], 'page_errors': [], 'request_failed': []}
    page.on('console', lambda m: logs['console_errors'].append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: logs['page_errors'].append(str(e)))
    page.on('requestfailed', lambda r: logs['request_failed'].append(r.url + ' :: ' + (r.failure or '')))
    resp = page.goto(URL, wait_until='load', timeout=60000)
    page.wait_for_function('() => !!window.__v2', timeout=30000)
    page.wait_for_timeout(400)
    if shot_title:
        page.screenshot(path=os.path.join(OUT, shot_title))
    page.click('#btn-start')
    page.wait_for_function('() => window.__v2 && window.__v2.phase === "charselect" && !document.getElementById("charSelect").hidden', timeout=10000)
    page.wait_for_timeout(900)
    # 1단계 노을 절벽 단체 화면 → 첫 히트박스(전사) 클릭으로 2단계 상세 진입
    page.evaluate('() => document.querySelector(".cs-g-hot[data-class=\\"warrior\\"]").click()')
    page.wait_for_function('() => document.getElementById("charSelect").getAttribute("data-stage") === "detail"', timeout=10000)
    page.wait_for_timeout(500)
    # 4직업 모두 클릭 → 실시간 동료 3인 고유 확인 (4직업 중복 ZERO)
    party_checks = []
    for cid in ['warrior', 'mage', 'rogue', 'ranger']:
        page.wait_for_timeout(420)  # iOS 고스트 click 방지 350ms 디바운스 간격
        page.evaluate('(c) => document.querySelector("#csSelect .cs-class[data-class=\\"" + c + "\\"]").click()', cid)
        page.wait_for_timeout(120)
        comp = page.eval_on_selector_all('#csPartyLine .cs-pl-chip', 'els => els.map(e => e.dataset.class)')
        live = page.evaluate('() => window.__v2.party.partyIds')
        party_checks.append({'pick': cid, 'companions': comp, 'liveParty': live, 'uniqueCompanions': len(set(comp)) == 3 and cid not in comp and len(comp) == 3, 'uniqueLive': len(set(live)) == 4})
    page.evaluate('(c) => document.querySelector("#csSelect .cs-class[data-class=\\"" + c + "\\"]").click()', pick_id)
    page.wait_for_timeout(650)
    if shot_class:
        page.screenshot(path=os.path.join(OUT, shot_class))
    page.click('#csStart')
    page.wait_for_function('() => window.__v2 && window.__v2.phase === "cabin"', timeout=10000)   # 3) 오두막 프롤로그(아버지의 유품)
    page.wait_for_timeout(700)
    page.click('#cabinGo')                                                                           # [모험 시작] → 4) 마을
    page.wait_for_function('() => window.__v2 && window.__v2.phase === "village"', timeout=15000)
    page.evaluate('async () => { await window.__v2.ready(); }')
    page.wait_for_timeout(2500)
    # 두 번째 프레임 안정 대기
    page.wait_for_function('() => window.__v2Scene && window.__v2Scene.state().frames > 12', timeout=60000)
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(OUT, shot_village))
    state = page.evaluate('() => window.__v2.state()')
    hud = page.evaluate(HUD_RECT_JS)
    # 문 버튼(여관) → 준비 토스트 (#727) — 같은 태스크에서 클릭과 토스트 상태를 함께 읽는다(SW 렌더 지연 회피)
    toast = page.evaluate('() => { document.querySelector(\'[data-door="inn"]\').click(); const t = document.getElementById("toast"); return { text: t.textContent, shown: t.classList.contains("show") }; }')
    page.wait_for_timeout(300)
    page.click('#btn-reset-view')
    page.wait_for_timeout(1200)
    zone_state = page.evaluate('() => window.__v2Scene.state()')
    links = page.eval_on_selector_all('#hud .hud-link[href]', 'els => els.map(e => e.getAttribute("href"))')
    return {'tag': tag, 'pick': pick_id, 'status': resp.status, 'partyChecks': party_checks, 'state': state, 'hud': hud, 'toast': toast, 'links': links, 'zone_state': zone_state, 'logs': logs}


def extra_zone_shots(page, tag):
    """검수용 구역별 확대 컷 — /workspace/tmp/v2-zone-<tag>-<zone>.png (납품 파일 아님)"""
    os.makedirs('/workspace/tmp', exist_ok=True)
    for zone in ('center', 'west', 'east', 'southwest', 'southeast'):
        page.evaluate(f'() => window.__v2Scene.setPresetForTest("{zone}")')
        page.wait_for_function('() => window.__v2Scene.state().frames > %d' % 0, timeout=5000)
        page.wait_for_timeout(1600)
        page.screenshot(path=f'/workspace/tmp/v2-zone-{tag}-{zone}.png')

def main():
    serve()
    from playwright.sync_api import sync_playwright
    report = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        # 데스크톱 1280×720
        ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
        ctx.add_init_script("try{localStorage.setItem('darksalt.v2.openingTrailerSeen','1')}catch(e){}")   # 재방문 상태(타이틀부터) — 첫 접속 트레일러는 live_v2_opening_flow.py
        page = ctx.new_page()
        report['desktop'] = run_flow(page, 'desktop', 'warrior', 'v2-reboot-village-desktop.png', shot_class='v2-reboot-title-class.png', shot_title='v2-reboot-title.png')
        extra_zone_shots(page, 'desktop')
        ctx.close()
        # 아이폰 가로 844×390
        ctx2 = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                   user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
        ctx2.add_init_script("try{localStorage.setItem('darksalt.v2.openingTrailerSeen','1')}catch(e){}")
        page2 = ctx2.new_page()
        report['mobile'] = run_flow(page2, 'mobile', 'mage', 'v2-reboot-village-mobile.png')
        ctx2.close()
        browser.close()
    with open('/workspace/downloads/v2-reboot-report.json', 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    for tag in ('desktop', 'mobile'):
        r = report[tag]
        print(f'== {tag} == HTTP {r["status"]} · console_errors={len(r["logs"]["console_errors"])} page_errors={len(r["logs"]["page_errors"])} request_failed={len(r["logs"]["request_failed"])}')
        print('  partyChecks:', all(c['uniqueCompanions'] and c['uniqueLive'] for c in r['partyChecks']), [c['companions'] for c in r['partyChecks']])
        print('  assets:', {k: r['state']['assets'][k] for k in ('total', 'glb', 'fallback')} if r['state'].get('assets') else None, 'errors:', r['state']['assets']['errors'] if r['state'].get('assets') else None)
        print('  scene:', r['state'].get('scene'))
        print('  hud:', {'vw': r['hud']['vw'], 'vh': r['hud']['vh'], 'count': r['hud']['count'], 'overlaps': r['hud']['overlaps'], 'outOfViewport': r['hud']['outOfViewport'], 'scrollW': r['hud']['scrollW'], 'scrollH': r['hud']['scrollH']})
        print('  toast:', r['toast'], 'links:', r['links'])
        if r['logs']['console_errors']: print('  console:', r['logs']['console_errors'][:10])
        if r['logs']['page_errors']: print('  pageerrors:', r['logs']['page_errors'][:10])
        if r['logs']['request_failed']: print('  reqfailed:', r['logs']['request_failed'][:10])

if __name__ == '__main__':
    main()
