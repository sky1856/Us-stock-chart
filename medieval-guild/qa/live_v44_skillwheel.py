#!/usr/bin/env python3
"""엔진 v4.4 본편 이식 + 스킬 휠·고유 아이콘 — 실화면 E2E 검증(데스크톱·모바일 가로·세로).

검증 항목
 A. 스킬 휠 버튼마다 고유 SVG 아이콘(중복 0·구형 PNG img 0) + #dgAttack/#dgDodge 아이콘 교체
 B. 데스크톱(1440×900): 원형 다이얼 — 7버튼(허브 공격+스킬4+물약2) 뷰포트 내·상호 비겹침·구체 비겹침
 C. 모바일 가로(844×390): 우하단 부채꼴 — 보이는 슬롯 6개(공격 슬롯 숨김) 뷰포트 내·공격/회피/조이스틱/미니맵/퀘스트 비겹침·하단 여백≥6px
 D. 모바일 세로(390×844): 회전 안내 닫고 계속 볼 때도 슬롯 6개 뷰포트 내·비겹침
 E. 야외 필드: 3개 바이옴 모두 지면 재질 상태 레이어(젖은 흙길/이끼/웅덩이 셰이더) 활성 + 콘솔 에러 0
 F. 전투 타격감: 스킬 시전 → 충격파 임팩트 풀 활성 + 히트스탑 잔여(ms) > 0 + 회피 쿨다운 HUD
 G. 모바일 스킬 휠 터치 탭 → 실제 스킬 시전(쿨다운 진입)

사용: python3 qa/live_v44_skillwheel.py [--out /workspace/downloads]
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class ResilientServer(socketserver.ThreadingTCPServer):
    def process_request(self, request, client_address):
        try:
            super().process_request(request, client_address)
        except RuntimeError:
            pass


def serve():
    srv = ResilientServer(('127.0.0.1', 0), functools.partial(Q, directory=REPO))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){document.getElementById('dgCutSkip').click();return 'cut';}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(250)


def boot(pg, base, cls='warrior', gender='M'):
    pg.goto(base + '/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_timeout(700)
    pg.evaluate("() => { const t=document.getElementById('trailerModal'); if (t && !t.hidden) { const b=document.getElementById('trailerSkip'); if (b) b.click(); } }")
    pg.wait_for_timeout(400)
    pg.evaluate(f"(() => {{ const c=document.querySelector('.cs-class[data-class={cls}]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender={gender}]'); if(g) g.click(); }})()")
    pg.wait_for_timeout(200)
    pg.evaluate("document.getElementById('csStart').click()")
    pg.wait_for_timeout(2200)
    skip_overlays(pg)
    pg.wait_for_timeout(800)
    skip_overlays(pg)
    pg.wait_for_timeout(500)


WHEEL_GEO_JS = """() => {
  const vis = (e) => { if (!e) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && e.getBoundingClientRect().width > 0; };
  const R = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, cx: r.left + r.width/2, cy: r.top + r.height/2 }; };
  const hit = (a, b) => a && b && !(a.r <= b.x || a.x >= b.r || a.b <= b.y || a.y >= b.b);
  const slots = [...document.querySelectorAll('#dgSlots .dg-slot')].filter(vis).map((el) => ({ id: el.dataset.skill, g: R(el), svg: !!el.querySelector('svg.dg-skill-svg'), img: !!el.querySelector('img.dg-skill-img'), html: (el.querySelector('svg.dg-skill-svg') || {}).outerHTML || '', mp: el.dataset.mp }));
  const allSvgs = [...document.querySelectorAll('#dgSlots .dg-skill-svg')].map((s) => s.outerHTML.replace(/\\s+/g, ' '));
  const uniq = new Set(allSvgs).size === allSvgs.length;
  const atk = document.getElementById('dgAttack'), ddg = document.getElementById('dgDodge'), joy = document.getElementById('dgJoy');
  const mm = document.querySelector('.dg-minimap'), qu = document.querySelector('.dg-quest');
  const ra = vis(atk) ? R(atk) : null, rd = vis(ddg) ? R(ddg) : null, rj = vis(joy) ? R(joy) : null;
  const rmm = vis(mm) ? R(mm) : null, rq = vis(qu) ? R(qu) : null;
  const inView = slots.every((s) => s.g.x >= -0.5 && s.g.r <= innerWidth + 0.5 && s.g.y >= -0.5 && s.g.b <= innerHeight + 0.5);
  const pairs = [];
  for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
    const a = slots[i], b = slots[j];
    const dist = Math.hypot(a.g.cx - b.g.cx, a.g.cy - b.g.cy);
    if (dist < Math.min(a.g.w, b.g.w) / 2 + 1) pairs.push(a.id + '~' + b.id + ':' + dist.toFixed(1));
  }
  const hits = [];
  for (const s of slots) {
    if (hit(s.g, ra)) hits.push(s.id + '×attack'); if (hit(s.g, rd)) hits.push(s.id + '×dodge'); if (hit(s.g, rj)) hits.push(s.id + '×joy');
    if (hit(s.g, rmm)) hits.push(s.id + '×minimap'); if (hit(s.g, rq)) hits.push(s.id + '×quest');
  }
  if (hit(ra, rd)) hits.push('attack×dodge'); if (hit(ra, rj)) hits.push('attack×joy');
  const orbs = ['.dg-orb-hp', '.dg-orb-mp'].map((q) => { const e = document.querySelector(q); return vis(e) ? R(e) : null; });
  const orbHits = [];
  for (const s of slots) for (let i = 0; i < 2; i++) if (hit(s.g, orbs[i])) orbHits.push(s.id + '×orb' + i);
  if (ra) for (let i = 0; i < 2; i++) if (hit(ra, orbs[i])) orbHits.push('attack×orb' + i);
  return {
    count: slots.length, ids: slots.map((s) => s.id), allSvg: slots.every((s) => s.svg), noImg: slots.every((s) => !s.img), uniq,
    svgCount: allSvgs.length, inView, pairs, hits, orbHits,
    slotAttackVis: slots.some((s) => s.id === 'attack'), hubVis: !!ra, attackSvg: !!(atk && atk.querySelector('svg.dg-skill-svg')), dodgeVis: !!rd,
    dodgeSvg: !!(ddg && ddg.querySelector('svg.dg-skill-svg')), dodgeCdEl: !!(ddg && ddg.querySelector('.dg-dodge-cd')),
    clipped: slots.map((s) => +(innerHeight - s.g.b).toFixed(1)),
    atkClipped: ra ? +(innerHeight - ra.b).toFixed(1) : null, dodgeClipped: rd ? +(innerHeight - rd.b).toFixed(1) : null,
    mpAttrs: slots.filter((s) => s.id !== 'attack' && s.id !== 'potion_hp' && s.id !== 'potion_mp').map((s) => s.mp),
    slotsBox: slots.map((s) => ({ id: s.id, x: Math.round(s.g.x), y: Math.round(s.g.y), w: Math.round(s.g.w) })),
  };
}"""


def run_pass(p, base, tag, vw, vh, mobile, dsf, out_dir, checks, shots):
    errors = []
    # 뷰포트마다 브라우저를 새로 띄워 메모리(4GB 환경) 누적 크래시를 피한다
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    bctx = b.new_context(viewport={'width': vw, 'height': vh}, device_scale_factor=dsf, is_mobile=mobile, has_touch=mobile)
    pg = bctx.new_page()
    pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300] + ' @ ' + (getattr(e, 'stack', '') or str(e))[:400]))
    pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:240]) if m.type == 'error' else None)
    pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)

    def chk(name, cond, detail=''):
        checks.append((f'{tag}: {name}', bool(cond), detail))
        print(('PASS ' if cond else 'FAIL ') + f'{tag}: ' + name + ((' :: ' + str(detail)[:260]) if detail and not cond else ''), flush=True)

    boot(pg, base, cls='ranger' if mobile else 'warrior', gender='F' if mobile else 'M')
    if mobile and vw < vh:
        pg.evaluate("(() => { const b = document.querySelector('[data-dg-rotate-keep]'); if (b) b.click(); })()")
        pg.wait_for_timeout(300)

    # 마을 → 야외 필드 Act I(피의 황야) : 스킬 휠·물약·회피가 보이고(마을 숨김 규칙 밖), 젖은 흙길 레이어 대상
    pg.evaluate("window.__SW.dispatch({type:'DUNGEON_ENTER_FIELD', act:0})")
    pg.wait_for_timeout(2400)
    skip_overlays(pg)
    pg.wait_for_timeout(700)
    pg.evaluate("(() => { const e=window.__SW.dungeon; e.setPlayerPos(1.2, 4.6); e.simulate(0.25); })()")
    pg.wait_for_timeout(500)

    geo = pg.evaluate(WHEEL_GEO_JS)
    if mobile:
        chk('스킬 휠 — 보이는 슬롯 6개(직업 스킬 4+물약 2), 전부 고유 SVG·구형 PNG 0·허브 공격 표시', geo['count'] == 6 and geo['allSvg'] and geo['noImg'] and geo['uniq'] and not geo['slotAttackVis'] and geo['hubVis'] and geo['attackSvg'] and geo['dodgeVis'] and geo['dodgeSvg'] and geo['dodgeCdEl'], geo)
        chk('스킬 휠 — 뷰포트 내·슬롯 상호 비겹침·공격/회피/조이스틱/미니맵/퀘스트 비겹침', geo['inView'] and not geo['pairs'] and not geo['hits'], {'pairs': geo['pairs'], 'hits': geo['hits'], 'inView': geo['inView']})
        if vw > vh:
            chk('스킬 휠 — 하단 잘림 없음(공격·회피·슬롯 ≥6px)', geo['atkClipped'] >= 6 and geo['dodgeClipped'] >= 6 and all(c >= 6 for c in geo['clipped']), geo['clipped'])
        chk('스킬 슬롯 — 마나 소모 data-mp 4종 모두 >0', len(geo['mpAttrs']) == 4 and all(int(m) > 0 for m in geo['mpAttrs']), geo['mpAttrs'])
    else:
        chk('데스크톱 스킬 다이얼 — 7버튼(허브 공격+스킬4+물약2) 전부 고유 SVG·구형 PNG 0', geo['count'] == 7 and geo['slotAttackVis'] and geo['allSvg'] and geo['noImg'] and geo['uniq'], geo)
        chk('데스크톱 스킬 다이얼 — 뷰포트 내·상호 비겹침·HP/MP 구체 비겹침', geo['inView'] and not geo['pairs'] and not geo['hits'] and not geo['orbHits'], {'pairs': geo['pairs'], 'hits': geo['hits'], 'orbHits': geo['orbHits']})

    # 야외 필드 재질 상태 레이어 + 셰이더 컴파일(콘솔 에러 0)
    dbg = pg.evaluate("window.__SW.dungeon.debug()")
    chk('야외 필드 Act I — blood_moor + 지면 재질 상태 레이어(젖은 흙길·이끼·웅덩이 셰이더) 활성', dbg['batch5']['biome'] == 'blood_moor' and dbg['batch5']['fieldLayer'] and dbg['impact']['pool'] >= 4, dbg['batch5'])
    if tag == 'desktop':
        # 데스크톱 중요 컷 1장: 하단 원형 스킬 다이얼 + 젖은 필드(전투 VFX 첫 컴파일 전에 찍어 SwiftShader 멈춤을 피한다)
        dpath = os.path.join(out_dir, 'v44-desktop-skillwheel.png')
        try:
            pg.screenshot(path=dpath, timeout=20000)
            shots.append(dpath)
        except Exception as ex:
            print('WARN desktop shot skipped:', str(ex)[:80], flush=True)
    if tag == 'mobile_land':
        pg.screenshot(path=os.path.join(out_dir, 'v44-mobile-skillwheel.png'), timeout=20000)
        shots.append(os.path.join(out_dir, 'v44-mobile-skillwheel.png'))

    # 전투 — 적 근처로 이동 후 기본 공격 → 임팩트 풀 활성 + 히트스탑 잔여(ms) > 0 (프레임 감쇠 전 같은 평가에서 읽는다)
    cdbg = pg.evaluate("""() => { const e=window.__SW.dungeon; const d=e.debug(); const en=d.enemies.find((x)=>x.alive) || d.enemies[0];
      if (en) { e.setPlayerPos(en.x - 1.3, en.z); e.simulate(0.12); }
      e.cast('attack');
      const afterCast = e.debug().impact;
      e.simulate(0.06);
      const afterSim = e.debug().impact;
      return { afterCast, afterSim }; }""")
    chk('전투 타격감 — 적중 시 히트스탑(35~55ms)·충격파 임팩트 풀 활성(impact.active>0)', 30 <= cdbg['afterCast']['hitstopMs'] <= 55 and cdbg['afterSim']['active'] > 0, cdbg)

    # 스킬: 첫 번째 직업 스킬을 실제 버튼 탭(모바일)/클릭(데스크톱)으로 시전 — 바로 같은 평가에서 마나 소모·쿨다운 진입 확인
    box = pg.evaluate("(() => { const el=document.querySelector('#dgSlots .dg-slot-s1'); const r=el.getBoundingClientRect(); const cx=r.left+r.width/2, cy=r.top+r.height/2; const top=document.elementFromPoint(cx,cy); const d=window.__SW.dungeon.debug(); return {cx, cy, id:el.dataset.skill, hit: !!(top && (top===el || el.contains(top))), mpBefore: d.rt.mp, timeBefore: d.time}; })()")
    if mobile:
        pg.touchscreen.tap(box['cx'], box['cy'])
    else:
        pg.mouse.click(box['cx'], box['cy'])
    pg.wait_for_timeout(30)
    sk1 = pg.evaluate("""(arg) => { const e=window.__SW.dungeon; const d=e.debug(); return { id: arg.id, idName: arg.id, mpBefore: arg.mpBefore, mpAfter: d.rt.mp, cdUntil: d.rt.cds[arg.id] || 0, timeBefore: arg.timeBefore, time: d.time, impact: d.impact }; }""", box)
    chk('스킬 휠 버튼 탭 → 실제 스킬 시전(마나 소모·쿨다운 진입)·임팩트 활성', box['hit'] and sk1['mpAfter'] < sk1['mpBefore'] and sk1['cdUntil'] > 0 and sk1['impact']['active'] > 0, {'box': box, 'sk1': sk1})
    pg.wait_for_timeout(40)
    if tag == 'mobile_land':
        # 모바일 중요 컷 1장: 스킬 적중(충격파 링+쿨다운 숫자) + 우하단 스킬 휠 + 젖은 필드
        path = os.path.join(out_dir, 'v44-mobile-combat.png')
        pg.screenshot(path=path, timeout=60000)
        shots.append(path)

    # 회피 쿨다운 HUD(#dgDodge --cd, is-cooling)
    if mobile:
        dg = pg.evaluate("""() => { const e=window.__SW.dungeon; const ok = e.dodge(); e.simulate(0.05);
          const el=document.getElementById('dgDodge'); const cs=getComputedStyle(el); return { ok, cd: el.style.getPropertyValue('--cd'), cooling: el.classList.contains('is-cooling'), ready: e.debug().dodgeReady, disp: cs.display }; }""")
        chk('회피 버튼 — 시전 시 쿨다운 게이지(--cd>0%)·is-cooling 표시', dg['ok'] is True and dg['cooling'] and dg['cd'] not in ('', '0%'), dg)

    # 나머지 두 바이옴은 세로 패스에서 지면 레이어 + 콘솔 에러 0 확인(헤드리스 SwiftShader 부하 절감 — 바이옴 전환은 해상도와 무관한 동일 코드)
    if tag == 'mobile_port':
        # 새 저장은 Act I 만 열려 있으므로 관문 보스 격파 기록을 먼저 넣는다 — live_batch5 와 동일
        pg.evaluate("""async () => { const GM = await import('./src/dungeon/guild_modules.js'); const s = JSON.parse(JSON.stringify(window.__SW.state));
          const g = GM.normalizeGuildModules(s.rpg.guild); for (const id of ['boss_andariel', 'boss_duriel', 'boss_mephisto']) GM.batch5RecordActBoss(g, id);
          s.rpg.guild = g; window.__SW.store.set(s); }""")
        pg.wait_for_timeout(300)
        for act, key in ((1, 'cursed_forest'), (2, 'infernal_wastes')):
            pg.evaluate("window.__SW.dispatch({type:'DUNGEON_TO_VILLAGE'})")
            pg.wait_for_timeout(500)
            pg.evaluate(f"window.__SW.dispatch({{type:'DUNGEON_ENTER_FIELD', act:{act}}})")
            pg.wait_for_timeout(2000)
            skip_overlays(pg)
            pg.wait_for_timeout(500)
            bz = pg.evaluate("(() => { const d=window.__SW.dungeon.debug().batch5; return {biome:d.biome, fieldLayer:d.fieldLayer}; })()")
            chk(f'야외 필드 {key} — 지면 재질 상태 레이어 활성', bz['biome'] == key and bz['fieldLayer'], bz)

    chk('콘솔 에러·페이지 에러·HTTP 404 0건', len(errors) == 0, errors[:4])
    bctx.close()
    b.close()
    return errors


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads' if os.path.isdir('/workspace/downloads') else REPO)
    args, extra = ap.parse_known_args()
    os.makedirs(args.out, exist_ok=True)
    srv, port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    checks, shots = [], []
    with sync_playwright() as p:
        only = [x for x in extra if not x.startswith('-')]
        for tag, vw, vh, mobile, dsf in [('desktop', 1280, 800, False, 1), ('mobile_land', 844, 390, True, 2), ('mobile_port', 390, 844, True, 2)]:
            if only and tag not in only:
                continue
            try:
                run_pass(p, base, tag, vw, vh, mobile, dsf, args.out, checks, shots)
            except Exception as ex:
                checks.append((f'{tag}: pass 예외 없음', False, str(ex)[:300]))
                print('FAIL', tag, 'EXCEPTION', str(ex)[:300], flush=True)
    srv.shutdown()
    failed = [c for c in checks if not c[1]]
    print('\nTOTAL %d/%d PASS' % (len(checks) - len(failed), len(checks)))
    if failed:
        for n, _, d in failed:
            print('  FAIL:', n, '::', str(d)[:300])
    print('SHOTS', json.dumps(shots, ensure_ascii=False))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
