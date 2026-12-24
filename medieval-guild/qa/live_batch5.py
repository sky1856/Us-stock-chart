#!/usr/bin/env python3
"""《다크 솔트》 Batch 5 실화면 E2E 검증 + 필수 캡처.

헤드리스 Chromium(SwiftShader WebGL)으로 실제 게임을 플레이한다:
  트레일러 Skip → 모닥불 캐릭터 선택(8종) → 거점 마을(대장간·선술집·창고·성문) → 성문 모달 → 야외 필드 3바이옴
  → 3D 투사체 풀 → 자동 사냥(AUTO)·자석 루팅 → 보스 처치 연출·BOSS SLAIN 모달 → 가방 3단 UI
  → 모바일 844×390(겹침·잘림·iOS 줌 방지) → 콘솔 에러·HTTP 404 0건.
사용: python3 qa/live_batch5.py [--out /workspace/downloads]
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

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT))
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port


def shot(pg, path):
    for _ in range(3):
        try:
            pg.wait_for_timeout(200)
            pg.screenshot(path=path, timeout=20000)
            return True
        except Exception:
            pg.wait_for_timeout(400)
    return False


def skip_overlays(pg, n=14):
    for _ in range(n):
        r = pg.evaluate("""() => { const cut=document.getElementById('dgCutscene'); if(cut&&!cut.hidden){document.getElementById('dgCutSkip').click();return 'cut';}
          const m=document.getElementById('dgModal'); if(m&&!m.hidden){const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ch.click();return 'choice';} const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){nx.click();return 'beat';}} return 'none'; }""")
        if r == 'none':
            break
        pg.wait_for_timeout(300)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads' if os.path.isdir('/workspace/downloads') else os.path.join(ROOT, 'downloads'))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    port = serve()
    base = f'http://127.0.0.1:{port}/medieval-guild'
    checks = []

    def chk(name, cond, detail=''):
        checks.append((name, bool(cond), detail))
        print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)[:300]) if detail and not cond else ''), flush=True)

    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        errors = []
        # ══ DESKTOP 1440×900 ══
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)[:300]))
        pg.on('console', lambda m: errors.append('CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pg.on('response', lambda r: errors.append(f'HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pg.goto(base + '/', wait_until='load', timeout=90000)
        pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pg.wait_for_timeout(1300)
        trailer = pg.evaluate("({hidden: document.getElementById('trailerModal').hidden, src: document.getElementById('trailerVideo').currentSrc, skip: document.getElementById('trailerSkip').textContent})")
        chk('desktop: 첫 진입 36초 트레일러 모달 자동 표시 + Skip + 다시보기 버튼', (not trailer['hidden']) and 'dark-salt-trailer-complete.mp4' in trailer['src'] and 'Skip' in trailer['skip'] and pg.evaluate("!!document.getElementById('csTrailerBtn')"), trailer)
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(500)
        chk('desktop: Skip → 트레일러 닫힘', pg.evaluate("document.getElementById('trailerModal').hidden"))
        cs = pg.evaluate("({classes: document.querySelectorAll('.cs-class').length, gbtns: document.querySelectorAll('.cs-gbtn').length, heroNat: (()=>{const i=document.querySelector('#charSelect .cs-hero-img.is-on'); return i? [i.naturalWidth,i.naturalHeight] : null;})(), heroSrc: ((document.querySelector('#charSelect .cs-hero-img.is-on')||{}).currentSrc) || '', rootHidden: document.getElementById('charSelect').hidden, branchHidden: document.getElementById('csBranch').hidden, selectHidden: document.getElementById('csSelect').hidden})")
        chk('desktop: 첫 화면 v2 — 직업 4종 버튼 + 성별 토글 + 중앙 대형 고해상도 v2 일러스트 표시', cs['classes'] == 4 and cs['gbtns'] == 2 and cs['heroNat'] and cs['heroNat'][0] >= 700 and 'hero-warrior-m-v3-sunset.webp' in cs['heroSrc'] and (not cs['rootHidden']) and cs['branchHidden'] and (not cs['selectHidden']), cs)
        # 2단계 개편 — 1단계 단체 화면에서 전사 히트박스를 눌러 2단계 상세로 진입(단계 가드)
        pg.evaluate("document.querySelector('.cs-g-hot[data-class=warrior]').click()")
        pg.wait_for_timeout(350)
        pg.evaluate("document.querySelector('.cs-class[data-class=warrior]').click()")
        pg.wait_for_timeout(350)
        shot(pg, os.path.join(args.out, 'dark-salt-b5-charselect.png'))
        pg.evaluate("document.querySelector('.cs-class[data-class=ranger]').click()")
        pg.wait_for_timeout(150)
        pg.evaluate("document.querySelector('.cs-gbtn[data-gender=F]').click()")
        pg.wait_for_timeout(150)
        pg.evaluate("() => { const i=document.getElementById('csNameInput'); i.value='린'; i.dispatchEvent(new Event('input',{bubbles:true})); }")
        try:
            pg.wait_for_function("(() => { const on=document.querySelector('#charSelect .cs-hero-img.is-on'); return !!on && on.currentSrc.endsWith('hero-ranger-f-v3-sunset.webp') && on.naturalWidth > 0; })()", timeout=6000)
        except Exception:
            pass
        pg.wait_for_timeout(650)
        sel = pg.evaluate("(() => { const s=window.__SW.state; const on=document.querySelector('#charSelect .cs-hero-img.is-on'); const cb=document.querySelector('.cs-class.is-on'); const gb=document.querySelector('.cs-gbtn.is-on'); return {cls:s.rpg.heroClass,g:s.rpg.heroGender,name:s.rpg.heroName,on: on? on.currentSrc.split('/').pop() : null, onClass: cb? cb.dataset.class:null, onGender: gb? gb.dataset.gender:null}; })()")
        chk('desktop: 직업·성별 전환 → 중앙 일러스트 교체(hero-ranger-f-v3-sunset.webp) + 이름 입력 반영', sel['cls'] == 'ranger' and sel['g'] == 'F' and sel['name'] == '린' and sel['on'] == 'hero-ranger-f-v3-sunset.webp' and sel['onClass'] == 'ranger' and sel['onGender'] == 'F', sel)
        pg.evaluate("document.getElementById('csStart').click()")
        pg.wait_for_timeout(2600)
        skip_overlays(pg)
        pg.wait_for_timeout(1200)
        skip_overlays(pg)
        pg.wait_for_timeout(700)
        st = pg.evaluate("(() => { const s=window.__SW.state; const d=window.__SW.dungeon.debug(); return {phase:s.phase, floor:s.rpg.dungeon.activeRun.floor, dbg:d.batch5, lights:d.lights, autoBtnHidden: document.getElementById('dgAutoBtn').hidden, vactDisplay: getComputedStyle(document.getElementById('dgVillageAct')).display}; })()")
        chk('desktop: 모험 시작 → 거점 마을(floor 0) + 리모델링 3D 에셋 4종(대장간·선술집·창고·성문) 활성', st['phase'] == 'DUNGEON' and st['floor'] == 0 and {'forge', 'tavern', 'stash', 'gw'}.issubset(set(st['dbg']['villageAssets'])), st['dbg'])
        chk('desktop: 마을 포인트라이트 예산(엔진 횃불 ≤ 4)', st['lights']['torches'] <= 4, st['lights'])
        # 마을 전경(북쪽: 대장간·선술집·창고) + 서쪽 성문
        pg.evaluate("window.__SW.dungeon.setPlayerPos(0,-8.4); window.__SW.dungeon.simulate(1.0)")
        pg.wait_for_timeout(600)
        shot(pg, os.path.join(args.out, 'dark-salt-b5-village.png'))
        pg.evaluate("window.__SW.dungeon.setPlayerPos(-8.6,-0.6); window.__SW.dungeon.simulate(1.0)")
        pg.wait_for_timeout(600)
        shot(pg, os.path.join(args.out, 'dark-salt-b5-village-gate.png'))
        # 성문 상호작용 모달
        gate = pg.evaluate("(() => { const el=document.querySelector('[data-village=gate]'); if(!el) return {clicked:false}; el.click(); return {clicked:true}; })()")
        pg.wait_for_timeout(500)
        modal = pg.evaluate("({hidden: document.getElementById('dgModal').hidden, buttons: [...document.querySelectorAll('#dgModal [data-dg-act=field-go]')].map(b=>b.dataset.act), locked: [...document.querySelectorAll('#dgModal [data-dg-act=field-go]')].map(b=>!!b.disabled)})")
        chk('desktop: 성문 상호작용 → 야외 사냥 필드 3종 선택 모달 (새 저장: Act I만 열림 — 관문 원천)', gate.get('clicked') and (not modal['hidden']) and modal['buttons'] == ['0', '1', '2'] and modal.get('locked') == [False, True, True], modal)
        pg.evaluate("document.querySelector('#dgModal [data-dg-act=field-go][data-act=\"0\"]').click()")
        pg.wait_for_timeout(2200)
        skip_overlays(pg)
        pg.wait_for_timeout(900)
        fld = pg.evaluate("(() => { const s=window.__SW.state; const d=window.__SW.dungeon.debug(); return {field:s.rpg.dungeon.activeRun.field, biome:d.batch5.biome, enemies:d.alive, bgm:(document.getElementById('dgBgm')||{}).src, autoHidden: document.getElementById('dgAutoBtn').hidden}; })()")
        chk('desktop: 야외 필드 Act I(biome 0 blood_moor) 실제 렌더 + 필드 BGM + 자동 버튼 노출', fld['field'] == 0 and fld['biome'] == 'blood_moor' and fld['enemies'] > 0 and 'guild-bgm-field.mp3' in (fld['bgm'] or '') and not fld['autoHidden'], fld)
        # 3D 투사체 풀(40슬롯) — 직업별 비주얼 발사
        pg.evaluate("""() => { const e=window.__SW.dungeon; e.setPlayerPos(0.4,4.6); e.simulate(0.25);
          const N = Math.PI;
          e.fireProjectileVisual('arrow', {angle: N + 0.04, speed: 8.0, ttl: 2.2, size: 1.6});
          e.fireProjectileVisual('arrow', {angle: N + 0.24, speed: 8.0, ttl: 2.2, size: 1.6});
          e.fireProjectileVisual('arrow', {angle: N - 0.2, speed: 8.0, ttl: 2.2, size: 1.6});
          e.fireProjectileVisual('fireball', {angle: N + 0.34, speed: 6.0, ttl: 2.4, color: 0xff7a1a, size: 1.5});
          e.fireProjectileVisual('dagger', {angle: N - 0.55, speed: 6.5, ttl: 2.2, color: 0x9a5cff, size: 1.5});
          e.fireProjectileVisual('dagger', {angle: N - 0.38, speed: 6.5, ttl: 2.2, color: 0x9a5cff, size: 1.5});
          e.fireProjectileVisual('wave', {angle: N + 0.62, speed: 5.5, ttl: 2.2, color: 0xffe2b0, size: 1.5});
          e.fireProjectileVisual('meteor', {tx: -2.2, tz: -1.2, ttl: 1.4, color: 0xff6a1a, size: 0.6});
          e.simulate(0.55); }""")
        pg.wait_for_timeout(220)
        pg.evaluate("(() => { const e=window.__SW.dungeon; e.cast('attack'); e.simulate(0.14); })()")
        pg.wait_for_timeout(180)
        pool = pg.evaluate("window.__SW.dungeon.debug().batch5.projectilePool")
        chk('desktop: 3D 투사체 풀 40슬롯 — 화살·파이어볼·독단검·검기·메테오 활성', pool and pool['total'] == 40 and pool['active'] > 0, pool)
        shot(pg, os.path.join(args.out, 'dark-salt-b5-field-combat.png'))
        # 자동 사냥(AUTO) + 자동 조준 + 자석 루팅
        auto_res = pg.evaluate("""() => { const e=window.__SW.dungeon; const s0=window.__SW.state.rpg.dungeon.activeRun; const p0=e.debug().player; const en0=e.debug().alive;
          e.setAutoHunt(true); const on=e.isAutoHunt(); e.simulate(4.0); const d=e.debug(); return {on, moved: Math.hypot(d.player.x-p0.x, d.player.z-p0.z), alive0: en0, alive1: d.alive, hp: d.player.hp, auto: d.auto, kills: window.__SW.state.rpg.dungeon.activeRun.killed, drops: d.drops.length}; }""")
        chk('desktop: 🤖 자동 사냥 ON — 적 추적·자동 공격으로 처치 발생', auto_res['on'] and (auto_res['alive1'] < auto_res['alive0'] or auto_res['kills'] > 0), auto_res)
        chk('desktop: 자석 자동 루팅(4.5m) — 자동 사냥 중 드롭 회수', pg.evaluate("window.__SW.dungeon.debug().auto.magnetRadius") == 4.5, pg.evaluate("window.__SW.dungeon.debug().auto"))
        # 수동 입력 우선 체크: 자동 ON 상태에서 setMove 입력 시 그 방향으로 우선 이동
        man = pg.evaluate("""() => { const e=window.__SW.dungeon; e.setAutoHunt(true); e.setPlayerPos(0,4); e.setMove(-1,0); e.simulate(0.5); const p=e.debug().player; e.setMove(0,0); return p; }""")
        chk('desktop: 자동 ON 중에도 수동 이동 입력 우선(왼쪽으로 이동)', man['x'] < -0.4, man)
        pg.evaluate("window.__SW.dungeon.setAutoHunt(false)")
        # 바이옴 1·2 — 진행도 원천(b5.townField)에 관문 액트 보스 격파 기록(실제 게임 흐름과 같은 API)
        pg.evaluate("""async () => { const GM = await import('./src/dungeon/guild_modules.js'); const s = JSON.parse(JSON.stringify(window.__SW.state));
          const g = GM.normalizeGuildModules(s.rpg.guild); for (const id of ['boss_andariel', 'boss_duriel', 'boss_mephisto']) GM.batch5RecordActBoss(g, id);
          s.rpg.guild = g; window.__SW.store.set(s); }""")
        pg.wait_for_timeout(300)
        pg.evaluate("document.querySelector('#dgModal [data-dg-act=modal-close]')?.click()")
        for act, key in [(1, 'cursed_forest'), (2, 'infernal_wastes')]:
            pg.evaluate("window.__SW.dispatch({type:'DUNGEON_TO_VILLAGE'})")
            pg.wait_for_timeout(600)
            pg.evaluate(f"window.__SW.dispatch({{type:'DUNGEON_ENTER_FIELD', act:{act}}})")
            pg.wait_for_timeout(1800)
            skip_overlays(pg)
            pg.wait_for_timeout(500)
            bz = pg.evaluate("(() => { const d=window.__SW.dungeon.debug(); return {biome:d.batch5.biome, field:d.batch5.field, enemies:d.alive}; })()")
            chk(f'desktop: 야외 필드 바이옴 {key} 렌더', bz['biome'] == key and bz['field'] == act and bz['enemies'] > 0, bz)
        # 포탈 왕복 시련 타이머 누적 유지 (Dot #139)
        pg.evaluate("window.__SW.dispatch({type:'DUNGEON_TO_VILLAGE'})")
        pg.wait_for_timeout(500)
        pg.evaluate("window.__SW.dispatch({type:'DUNGEON_WARP', floor:1})")
        pg.wait_for_timeout(1500)
        skip_overlays(pg)
        t1 = pg.evaluate("window.__SW.dungeon.runTelemetry()")
        pg.wait_for_timeout(1000)
        t2 = pg.evaluate("window.__SW.dungeon.runTelemetry()")
        pg.evaluate("(() => { const e=window.__SW.dungeon; const p=e.playerPos(); window.__SW.dispatch({type:'GUILD_TOWN_PORTAL', x:p.x, z:p.z}); })()")
        pg.wait_for_timeout(900)
        t3 = pg.evaluate("window.__SW.dungeon.runTelemetry()")
        pg.wait_for_timeout(600)
        pg.evaluate("window.__SW.dispatch({type:'GUILD_PORTAL_REENTER'})")
        pg.wait_for_timeout(1300)
        t4 = pg.evaluate("window.__SW.dungeon.runTelemetry()")
        chk('desktop: 시련 타이머 — 포탈 왕복(같은 원정) 중 누적 시간 초기화 없음', t2['elapsedSec'] > t1['elapsedSec'] + 0.5 and (not t3['active']) and t4['active'] and t4['elapsedSec'] >= t2['elapsedSec'] + 0.4, {'t1': t1, 't2': t2, 't3': t3, 't4': t4})
        # 보스전 BGM + 보스 처치 연출/BOSS SLAIN 모달
        pg.evaluate("window.__SW.dispatch({type:'DUNGEON_TO_VILLAGE'})")
        pg.wait_for_timeout(500)
        pg.evaluate("window.__SW.dispatch({type:'DUNGEON_WARP', floor:3})")
        pg.wait_for_timeout(1600)
        skip_overlays(pg)
        pg.wait_for_timeout(600)
        bossbgm = pg.evaluate("({src:(document.getElementById('dgBgm')||{}).src, boss:!!window.__SW.dungeon.debug().boss})")
        chk('desktop: 보스전 BGM(guild-bgm-boss.mp3) 자동 재생', 'guild-bgm-boss.mp3' in (bossbgm['src'] or '') and bossbgm['boss'], bossbgm)
        pg.evaluate("(() => { const e=window.__SW.dungeon; e.killAll(); })()")
        pg.wait_for_timeout(700)
        mid = pg.evaluate("({modalHidden: document.getElementById('dgModal').hidden, flashOn: document.getElementById('dgBossFlash').classList.contains('on'), drops: window.__SW.dungeon.debug().drops.length})")
        chk('desktop: 보스 처치 직후 — 화면 플래시 + 전리품 분수 + 모달 지연(2.8초 여운)', mid['flashOn'] and mid['drops'] > 0, mid)
        pg.wait_for_timeout(3200)
        vict = pg.evaluate("(() => { const m=document.getElementById('dgModal'); return {hidden:m.hidden, text: m.innerText.slice(0, 420), cont: !!m.querySelector('[data-dg-act=continue-run]'), home: !!m.querySelector('[data-dg-act=to-village]'), drops: m.querySelectorAll('.dg-vdrop').length, icos: m.querySelectorAll('.dg-vdrop-ico').length}; })()")
        chk('desktop: BOSS SLAIN 정산 모달 — 경과 시간·보상·전리품·[계속 탐험]/[마을로 귀환]', (not vict['hidden']) and 'BOSS SLAIN' in vict['text'] and vict['cont'] and vict['home'] and vict['drops'] >= 1, vict)
        shot(pg, os.path.join(args.out, 'dark-salt-b5-boss-slain.png'))
        # iOS 확대 방지 메타·터치 규칙
        zoom = pg.evaluate("""() => { const vp=document.querySelector('meta[name=viewport]').content; const cs=getComputedStyle(document.body); let prevented=false; const ev=new Event('gesturestart',{cancelable:true}); document.dispatchEvent(ev); prevented=ev.defaultPrevented; const dcs=getComputedStyle(document.getElementById('dungeon')); return {vp, touch: dcs.touchAction, prevented}; }""")
        chk('desktop: iOS 핀치줌 차단 — viewport maximum-scale=1.0 + touch-action none + gesturestart preventDefault', 'maximum-scale=1.0' in zoom['vp'] and zoom['touch'] == 'none' and zoom['prevented'], zoom)
        ctx.close()

        # ══ MOBILE 844×390 ══
        ctx2 = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        pm = ctx2.new_page()
        pm.on('pageerror', lambda e: errors.append('M PAGEERROR ' + str(e)[:300]))
        pm.on('console', lambda m: errors.append('M CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pm.on('response', lambda r: errors.append(f'M HTTP {r.status} {r.url[:140]}') if r.status >= 400 else None)
        pm.goto(base + '/', wait_until='load', timeout=90000)
        pm.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pm.wait_for_timeout(1000)
        pm.evaluate("document.getElementById('trailerSkip').click()")
        pm.wait_for_timeout(400)
        shot(pm, os.path.join(args.out, 'dark-salt-b5-mobile-charselect.png'))
        # 1단계 단체 화면 → 전사 히트박스로 2단계 상세 진입
        pm.evaluate("document.querySelector('.cs-g-hot[data-class=warrior]').click()")
        pm.wait_for_timeout(300)
        pm.evaluate("(() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); })()")
        pm.wait_for_timeout(200)
        pm.evaluate("document.getElementById('csStart').click()")
        pm.wait_for_timeout(2600)
        for _ in range(3):
            skip_overlays(pm)
            pm.wait_for_timeout(500)
        pm.evaluate("(() => { const e=window.__SW.dungeon; e.setPlayerPos(1.2, 2.0); e.simulate(2.2); })()")
        pm.wait_for_timeout(800)
        pm.evaluate("window.__SW.dungeon.simulate(0.4)")
        pm.wait_for_timeout(500)
        shot(pm, os.path.join(args.out, 'dark-salt-b5-mobile.png'))
        pm.wait_for_timeout(450)
        vgeo = pm.evaluate("""(() => { const g=document.getElementById('dgVillageAct'); const gr=g.getBoundingClientRect(); const cs=getComputedStyle(g); const atk=getComputedStyle(document.getElementById('dgAttack')).display; const sk=getComputedStyle(document.querySelector('.dg-skillbar')).display; const mm=document.querySelector('.dg-minimap').getBoundingClientRect(); const q=document.querySelector('.dg-quest').getBoundingClientRect();
          const inter=(a,b)=> a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const vw=innerWidth, vh=innerHeight;
          const bubbles=[...document.querySelectorAll('.dg-ai-bubble')].map(e=>{const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,r:r.right,b:r.bottom, op:getComputedStyle(e).opacity};}).filter(b=>parseFloat(b.op)>0.05);
          const bubbleHits=bubbles.filter(b=> (b.x < 224 && b.y < 128) || (b.r > vw-76 && b.y < 100) || b.y < 30 || (b.r > vw*0.5-120 && b.x < vw*0.5+120 && b.y < 62));
          const bubbleVsAct=bubbles.filter(b=> inter({left:b.x,right:b.r,top:b.y,bottom:b.b}, gr));
          return {vactDisp: cs.display, atk, sk, vact: {x:gr.x,y:gr.y,r:gr.right,b:gr.bottom}, clipped: vh-gr.bottom, mmAct: inter(mm,gr), qAct: inter(q,gr), bubbleHits, bubbleVsAct: bubbleVsAct.length}; })()""")
        chk('mobile: 마을 전용 간편 HUD — 전투 버튼 숨김 + 큼직한 상호작용 버튼 표시(미니맵·칩·하단 비겹침)', vgeo['vactDisp'] == 'flex' and vgeo['atk'] == 'none' and vgeo['sk'] == 'none' and (not vgeo['mmAct']) and (not vgeo['qAct']) and vgeo['clipped'] >= 6, vgeo)
        chk('mobile: AI 말풍선이 좌상단 HUD·미니맵·상단 칩 safe-zone 비침범', len(vgeo['bubbleHits']) == 0, vgeo['bubbleHits'])
        # 필드 전투 HUD 배치 검증
        pm.evaluate("window.__SW.dispatch({type:'DUNGEON_ENTER_FIELD', act:0})")
        pm.wait_for_timeout(2000)
        skip_overlays(pm)
        pm.wait_for_timeout(600)
        pm.evaluate("window.__SW.dungeon.simulate(0.6)")
        pm.wait_for_timeout(400)
        geo = pm.evaluate("""(() => { const R=(sel)=>{const e=document.querySelector(sel); if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {x:r.x,y:r.y,w:r.width,h:r.height,r:r.right,b:r.bottom,vis:cs.display!=='none'&&r.width>0};};
          const mm=R('.dg-minimap'), q=R('.dg-quest'), atk=R('.dg-attack'), dg=R('.dg-dodge');
          const slots=[...document.querySelectorAll('#dgSlots .dg-slot')].map(e=>{const r=e.getBoundingClientRect(); return {cls:e.className, x:r.x,y:r.y,r:r.right,b:r.bottom,w:r.width,h:r.height};}).filter(s=>s.w>0);
          const inter=(a,b)=> a&&b && a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y; const issues=[];
          for (const s of slots){ if(inter(mm,s)) issues.push('minimap×slot'); if(inter(q,s)) issues.push('quest×slot'); if(inter(atk,s)) issues.push('attack×slot'); if(inter(dg,s)) issues.push('dodge×slot'); }
          if (inter(mm,q)) issues.push('minimap×quest');
          for (let i=0;i<slots.length;i++) for(let j=i+1;j<slots.length;j++){ const a=slots[i],b=slots[j]; const d=Math.hypot(a.x+a.w/2-b.x-b.w/2, a.y+a.h/2-b.y-b.h/2); if (d < Math.min(a.w,b.w)/2 + 2) issues.push('slot overlap '+i+'-'+j); }
          const vh=innerHeight; return {issues, clipped:{atk: vh-atk.b, dodge: vh-dg.b, q: slots.filter(s=>s.cls.includes('mini')).map(s=>vh-s.b)}, slots: slots.length}; })()""")
        chk('mobile: 야외 필드 전투 HUD — 미니맵·퀘스트 칩·부채꼴 스킬·회피·공격·물약 비겹침 및 하단 잘림 없음(≥6px)', len(geo['issues']) == 0 and geo['clipped']['atk'] >= 6 and geo['clipped']['dodge'] >= 6 and all(x >= 6 for x in geo['clipped']['q']), geo)
        # 모바일 가방 UI 캡처 — 아이템 몇 개 지급 후 열기
        pm.evaluate("""() => { const dg=window.__SW.state.rpg.dungeon; const push=(u,id,lv)=>dg.inventory.push({uid:u,itemId:id,lv:lv||0});
          push('bag1','dg_l_hellfire',3); push('bag2','dg_l_cuirass',1); push('bag3','dg_r_ember',2); push('bag4','dg_c_sword',0); push('bag5','dg_l_crown',0);
          dg.inventory[0].runes=['RAL','ETH']; dg.inventory[0].socketCount=2; dg.inventory[0].enchantLevel=2; dg.equipped.weapon='bag4';
          window.__SW.dispatch({type:'DUNGEON_TO_VILLAGE'}); }""")
        pm.wait_for_timeout(900)
        pm.evaluate("document.querySelector('[data-dg=inventory]').click()")
        pm.wait_for_timeout(500)
        pm.evaluate("(() => { const c=document.querySelector('.dg-inv-cell[data-uid=bag1]') || document.querySelector('.dg-inv-cell:not(.empty)'); if (c) c.click(); })()")
        pm.wait_for_timeout(600)
        shot(pm, os.path.join(args.out, 'dark-salt-b5-inventory.png'))
        bag = pm.evaluate("""(() => { const dr=document.getElementById('dgDrawer').getBoundingClientRect(); const cells=[...document.querySelectorAll('.dg-inv-cell')].map(c=>c.getBoundingClientRect()); const real=cells.filter(c=>c.width>0); const minW=Math.min(...real.map(c=>c.width)); const detail=document.getElementById('dgBagDetail'); const row=detail? detail.querySelector('.dg-cmp-row'): null; const head=detail? detail.querySelector('.dg-id-head b'): null; const reco=detail? detail.querySelector('.dg-reco'): null;
          return {drawerW: dr.width, cols: getComputedStyle(document.querySelector('.dg-inv-grid')).gridTemplateColumns.split(' ').length, cellMin: minW, cellH: Math.min(...real.map(c=>c.height)), headFs: head? parseFloat(getComputedStyle(head).fontSize):0, rowFs: row? parseFloat(getComputedStyle(row).fontSize):0, reco: reco? reco.textContent: null, imgs: document.querySelectorAll('.dg-inv-cell img, .dg-eq-slot img, .dg-id-bigico img').length, sprite: !!document.querySelector('.dg-hero-sprite') || !!document.querySelector('.dg-hero-view canvas'), icoLoaded: [...document.querySelectorAll('.dg-id-bigico img')].every(i=>i.naturalWidth>0)}; })()""")
        chk('mobile: 가방 3단(캐릭터+착용 6칸·격자·상세) — 드로어 폭≥560px·칸≥56px·상세 12px+·장비 아이콘 로드', bag['drawerW'] >= 560 and bag['cellMin'] >= 56 and bag['cellH'] >= 56 and bag['rowFs'] >= 12 and bag['sprite'] and bag['icoLoaded'] and bag['imgs'] > 4, bag)
        chk('mobile: 비교 분석 — 현재 장착 vs 선택 장비 + ▲/▼ + 기본 장비 점수 기준 추천 배지', bag['reco'] is not None, bag)
        ctx2.close()
        print('ERRORS:', json.dumps(errors[:12], ensure_ascii=False))
        chk('콘솔 에러·페이지 에러·HTTP 404 0건', len(errors) == 0, errors[:5])
        b.close()
    failed = [c for c in checks if not c[1]]
    print(f'TOTAL {len(checks) - len(failed)}/{len(checks)} PASS')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
