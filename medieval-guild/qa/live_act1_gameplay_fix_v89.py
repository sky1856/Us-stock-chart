#!/usr/bin/env python3
"""live_act1_gameplay_fix_v89.py — ?v=89 1막 게임성 보완 라이브 실화면 스모크(헤드리스 Chromium/SwiftShader).

저장소 루트에서 실행: python3 medieval-guild/qa/live_act1_gameplay_fix_v89.py [--out /workspace/tmp/act1-fix-v89]

검증(실제 화면·DOM·상태):
  M10  Lv.1 신규 캐릭터 액트 지도 → ACT II·III 잠금 표시 · 잠긴 핀 클릭 시 toast 안내 + 층 이동 없음
       1층 정화(boss_andariel) → ACT II 해금 / 2층 정화(boss_duriel) → ACT III 해금
  M9   killAll(디버그 처치) 전후 V48.damage.spawns 델타 0 (×999 대미지 숫자 미생성) · 보스 격파 순간에도 0
  L2   선택지 beat-reply 가 겹따옴표(““) 없이 한 겹 “…” 로 표시
  L4   광폭화(hurtBossTo 0.4) 중 ✔ → 보스 격파 직후에도 ✔ 유지(◇ 50% 이하 광폭화 대비 로 되돌아가지 않음)
  L5   3층 던전 → 마을 귀환 후 상단 막 표기 '제1막 · 거점' (제3막 · 거점 아님)
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))  # medieval-guild 의 부모(Us-stock-chart 체크아웃 루트)
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    handler = functools.partial(Quiet, directory=REPO_ROOT)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    srv.daemon_threads = True
    srv.request_queue_size = 64
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def main():
    out_dir = '/workspace/tmp/act1-fix-v89'
    if '--out' in sys.argv:
        out_dir = sys.argv[sys.argv.index('--out') + 1]
    os.makedirs(out_dir, exist_ok=True)
    R = {'checks': [], 'replies': [], 'steps': {}}
    def ck(name, cond, detail=''):
        R['checks'].append({'name': name, 'ok': bool(cond), 'detail': str(detail)[:300]})
        json.dump(R, open(out_dir + '/live.json', 'w'), ensure_ascii=False, indent=1)
        print(('PASS ' if cond else 'FAIL ') + name + ((' — ' + str(detail)[:200]) if detail and not cond else ''), flush=True)

    srv, port = start_server()
    url = f'http://127.0.0.1:{port}/medieval-guild/index.html?v=89live'
    logs = {'console_error': [], 'pageerror': [], 'http_fail': []}
    with sync_playwright() as p:
        bp = p.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = bp.new_context(viewport={'width': 1280, 'height': 800})
        # 오프라인 스모크 — 외부 폰트/CDN 요청이 DOMContentLoaded 를 붙잡지 않게 로컬 외 요청은 끊는다.
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(f'http://127.0.0.1:{port}/') or route.request.url.startswith(('data:', 'blob:')) else route.abort())
        pg = ctx.new_page()
        pg.set_default_timeout(30000)
        pg.on('pageerror', lambda e: logs['pageerror'].append(str(e)[:400]))
        pg.on('console', lambda m: logs['console_error'].append(m.text[:300]) if m.type == 'error' else None)
        pg.on('response', lambda r: logs['http_fail'].append(f'{r.status} {r.url[:160]}') if r.status >= 400 else None)
        try:
            t0 = time.time()
            pg.goto(url, wait_until='domcontentloaded', timeout=90000)
            pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=120000)
            R['steps']['boot'] = round(time.time() - t0, 1)
            pg.wait_for_timeout(600)
            if not pg.evaluate("document.getElementById('trailerModal').hidden"):
                pg.evaluate("document.getElementById('trailerSkip').click()")
                pg.wait_for_timeout(300)
            pg.evaluate("() => { const n=document.getElementById('csNew'); if(n && !document.getElementById('csBranch').hidden) n.click(); }")
            pg.wait_for_timeout(300)
            pg.evaluate("() => { const c=document.querySelector('.cs-class[data-class=warrior]'); if(c) c.click(); const g=document.querySelector('.cs-gbtn[data-gender=M]'); if(g) g.click(); }")
            pg.wait_for_timeout(200)
            t1 = time.time()
            pg.evaluate("document.getElementById('csStart').click()")
            pg.wait_for_function("window.__SW.dungeon && window.__SW.dungeon.debug && window.__SW.dungeon.debug().active === true", timeout=180000)
            R['steps']['start_to_active'] = round(time.time() - t1, 1)
            pg.wait_for_timeout(800)

            DBG = "(() => { try { return window.__SW.dungeon.debug(); } catch(e) { return { err: String(e) }; } })()"
            def floor():
                return pg.evaluate(DBG).get('floor')
            def dmg_stats():
                d = pg.evaluate(DBG)
                return (d.get('v48') or {}).get('damage') or {}
            def defeated():
                return pg.evaluate("() => ((window.__SW.state.rpg.guild.b5 && window.__SW.state.rpg.guild.b5.townField.defeatedBosses) || [])")

            def handle_overlays(pick_choice=False, n=30):
                """컷신·비트 모달을 넘긴다. pick_choice=True 면 선택지가 있는 비트에서 첫 선택지를 눌러 reply 를 기록."""
                picked = False
                for _ in range(n):
                    st = pg.evaluate("""() => {
                      const cut=document.getElementById('dgCutscene'); if(cut && !cut.hidden){ const s=document.getElementById('dgCutSkip'); if(s){ s.click(); return 'cut'; } }
                      const m=document.getElementById('dgModal'); if(m && !m.hidden && getComputedStyle(m).display!=='none'){
                        const ch=m.querySelector('[data-dg-act=beat-choice]');
                        if(ch) return 'choice';
                        const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){ nx.click(); return 'beat'; }
                        const b=Array.from(m.querySelectorAll('button')).find(b=>/계속|닫기|확인|돌아가기/.test(b.textContent||'')); if(b){ b.click(); return 'btn'; }
                        return 'modal';
                      }
                      return 'none';
                    }""")
                    if st == 'none':
                        break
                    if st == 'choice':
                        if pick_choice and not picked:
                            pg.evaluate("document.querySelector('#dgModal [data-dg-act=beat-choice]').click()")
                            pg.wait_for_timeout(350)
                            rep = pg.evaluate("(() => { const e=document.querySelector('#dgModal .dg-beat-reply'); return e ? e.textContent : null; })()")
                            if rep:
                                R['replies'].append(rep)
                            picked = True
                            pg.wait_for_timeout(200)
                        else:
                            pg.evaluate("document.querySelector('#dgModal [data-dg-act=beat-choice]').click()")
                            pg.wait_for_timeout(350)
                        pg.evaluate("(() => { const nx=document.querySelector('#dgModal [data-dg-act=beat-next]'); if(nx) nx.click(); else { const b=Array.from(document.querySelectorAll('#dgModal button')).find(b=>/계속|닫기/.test(b.textContent||'')); if(b) b.click(); } })()")
                        pg.wait_for_timeout(350)
                        continue
                    pg.wait_for_timeout(400)

            handle_overlays()

            # ── S1. 마을: 상단 막 표기 · 액트 지도 잠금 ──
            top0 = pg.evaluate("document.getElementById('dgAct').textContent")
            R['steps']['village_top'] = top0
            ck('L5: 마을 초기 상단 막 표기 = 제1막 · 거점', top0 == '제1막 · 거점', top0)

            pg.evaluate("document.querySelector('.dg-tb[data-dg=actmap]').click()")
            pg.wait_for_timeout(500)
            def read_actmap():
                return pg.evaluate("""() => {
                  const m = document.getElementById('dgModal');
                  const cards = [...m.querySelectorAll('.dg-am-card')].map((c) => ({
                    head: (c.querySelector('.dg-am-card-head') || {}).textContent || '',
                    cls: c.className,
                    lock: (c.querySelector('.dg-am-lock') || {}).textContent || null,
                    go: !!c.querySelector('[data-dg-act=actmap-go]'),
                    goAct: (c.querySelector('[data-dg-act=actmap-go]') || {dataset:{}}).dataset.act || null,
                    text: (c.innerText || '').replace(/\\s+/g, ' ').slice(0, 160)
                  }));
                  const pins = [...m.querySelectorAll('.dg-am-pin')].map((p) => ({ act: p.dataset.act, locked: p.classList.contains('is-locked'), title: p.getAttribute('title') || '' }));
                  return { open: !m.hidden, cards, pins };
                }""")
            am0 = read_actmap()
            R['steps']['actmap_fresh'] = am0
            ck('M10: 신규 캐릭터 액트 지도 열림 · 카드 4 · 핀 4', am0['open'] and len(am0['cards']) == 4 and len(am0['pins']) == 4)
            ck('M10: ACT I 카드만 즉시 출정 버튼(go) 있음', am0['cards'][0]['go'] and am0['cards'][0]['goAct'] == 'act1')
            ck('M10: ACT II 카드 잠금 — 즉시 출정 버튼 없음 · "제1막을 완료하면 열립니다."', (not am0['cards'][1]['go']) and '제1막을 완료하면 열립니다.' in (am0['cards'][1]['lock'] or ''), am0['cards'][1])
            ck('M10: ACT III 카드 잠금 — 즉시 출정 버튼 없음 · "제2막을 완료하면 열립니다."', (not am0['cards'][2]['go']) and '제2막을 완료하면 열립니다.' in (am0['cards'][2]['lock'] or ''), am0['cards'][2])
            ck('M10: ACT IV(균열) 카드 잠금 유지', (not am0['cards'][3]['go']) and '아즈고라스' in (am0['cards'][3]['lock'] or ''), am0['cards'][3])
            ck('M10: ACT II·III 핀 is-locked + title 에 잠금 문구', am0['pins'][1]['locked'] and am0['pins'][2]['locked'] and '제1막을 완료하면 열립니다.' in am0['pins'][1]['title'] and '제2막을 완료하면 열립니다.' in am0['pins'][2]['title'], am0['pins'])
            ck('M10: ACT I 핀은 잠금 아님', (not am0['pins'][0]['locked']))

            # 잠긴 핀(ACT III) 클릭 시도 → toast 안내 + 층 이동 없음(잠금 로직이 실제로 막는지)
            pg.evaluate("document.querySelector('.dg-am-pin[data-act=act3]').click()")
            pg.wait_for_timeout(450)
            toastTxt = pg.evaluate("(document.getElementById('toast') || {}).textContent || ''")
            stillVillage = pg.evaluate("window.__SW.state.rpg.dungeon.activeRun.floor") == 0
            modalOpen = pg.evaluate("!document.getElementById('dgModal').hidden")
            R['steps']['locked_pin_click'] = {'toast': toastTxt, 'stillVillage': stillVillage, 'modalOpen': modalOpen}
            ck('M10: 잠긴 ACT III 핀 클릭 → "제2막을 완료하면 열립니다." 안내 · 마을(0층) 유지', '제2막을 완료하면 열립니다.' in toastTxt and stillVillage, toastTxt)
            ck('M10: 잠긴 클릭 후에도 액트 지도 모달 유지', modalOpen)
            try:
                pg.screenshot(path=out_dir + '/actmap-locked.png', timeout=15000)
            except Exception:
                pass

            # ── S2. ACT I(1층) 출정 → debug killAll: 대미지 숫자 미생성 · boss_andariel 기록 ──
            pg.evaluate("document.querySelector('.dg-am-card [data-dg-act=actmap-go][data-act=act1]').click()")
            pg.wait_for_function("window.__SW.dungeon.debug().floor === 1", timeout=180000)
            pg.wait_for_timeout(900)
            handle_overlays(pick_choice=True)
            ds0 = dmg_stats()
            pg.evaluate("window.__SW.dungeon.killAll()")
            pg.wait_for_timeout(900)
            ds1 = dmg_stats()
            def1 = defeated()
            cleared1 = pg.evaluate("(() => { const r = window.__SW.state.rpg.dungeon.activeRun; return { cleared: !!r.floorCleared, bossDefeated: !!r.bossDefeated }; })()")
            R['steps']['floor1_killall'] = {'spawns0': ds0.get('spawns'), 'spawns1': ds1.get('spawns'), 'active': ds1.get('active'), 'rejected0': ds0.get('rejected'), 'rejected1': ds1.get('rejected'), 'defeated': def1, 'run': cleared1}
            ck('M9: 1층 killAll 전후 V48.damage.spawns 델타 0 (×999 대미지 숫자 없음)', ds0.get('spawns') == ds1.get('spawns'), R['steps']['floor1_killall'])
            ck('M10: 1층 정화 → 게이트 원장에 boss_andariel 기록', 'boss_andariel' in def1, def1)
            ck('M10: 1층 정화 후 floorCleared', cleared1['cleared'])
            handle_overlays(pick_choice=False)
            pg.wait_for_timeout(300)

            # 1층 정화 후 — 던전 안에서 액트 지도를 열어 ACT II 해금 확인
            pg.evaluate("document.querySelector('.dg-tb[data-dg=actmap]').click()")
            pg.wait_for_timeout(500)
            am1 = read_actmap()
            R['steps']['actmap_after_f1'] = am1
            ck('M10: 1층 정화 후 ACT II 카드 해금(즉시 출정 버튼)', am1['cards'][1]['go'] and am1['cards'][1]['goAct'] == 'act2' and not am1['pins'][1]['locked'], am1['cards'][1])
            ck('M10: 1층 정화 후에도 ACT III 는 잠금', (not am1['cards'][2]['go']) and '제2막을 완료하면 열립니다.' in (am1['cards'][2]['lock'] or ''))
            pg.evaluate("document.querySelector('#dgModal [data-dg-act=modal-close]').click()")
            pg.wait_for_timeout(300)

            # ── S3. 2층(던전 포탈 내려가기 — 마을 재로딩 없이) → killAll → boss_duriel ──
            pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_DESCEND' })")
            pg.wait_for_function("window.__SW.dungeon.debug().floor === 2", timeout=180000)
            pg.wait_for_timeout(900)
            handle_overlays(pick_choice=True)
            ds2a = dmg_stats()
            pg.evaluate("window.__SW.dungeon.killAll()")
            pg.wait_for_timeout(900)
            ds2b = dmg_stats()
            def2 = defeated()
            R['steps']['floor2_killall'] = {'spawnsBefore': ds2a.get('spawns'), 'spawnsAfter': ds2b.get('spawns'), 'defeated': def2}
            ck('M9: 2층 killAll 도 대미지 숫자 스폰 0', ds2a.get('spawns') == ds2b.get('spawns'))
            ck('M10: 2층 정화 → boss_duriel 기록', 'boss_duriel' in def2, def2)
            handle_overlays(pick_choice=False)

            # ── S4. 3층(보스) — L2 선택 대사 · L4 광폭화 체크 · M9 보스 격파 순간 ──
            pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_DESCEND' })")
            pg.wait_for_function("window.__SW.dungeon.debug().floor === 3", timeout=180000)
            pg.wait_for_timeout(900)
            handle_overlays(pick_choice=True)
            top3 = pg.evaluate("document.getElementById('dgAct').textContent")
            R['steps']['floor3_top'] = top3
            ck('L5 전제: 3층 던전 상단 표기 = ACT III', top3 == 'ACT III', top3)

            # L2 — 수집된 선택 대사 reply 가 겹따옴표 없이 한 겹 “…” 인지
            bad = [r for r in R['replies'] if ('““' in r or '””' in r or not (r.startswith('“') and r.endswith('”')))]
            R['steps']['beat_replies'] = R['replies']
            ck('L2: 선택 대사 beat-reply 겹따옴표 없음(수집 ' + str(len(R['replies'])) + '건)', len(R['replies']) >= 1 and len(bad) == 0, bad[:3])

            # L4 — 광폭화 진입(✔) → 보스 격파 후에도 ✔ 유지
            qtxt = "(() => { const q=document.getElementById('dgQuest'); return q ? q.innerText.replace(/\\s+/g, ' ') : ''; })()"
            q_before = pg.evaluate(qtxt)
            pg.evaluate("window.__SW.dungeon.hurtBossTo(0.4)")
            pg.evaluate("window.__SW.dungeon.simulate(0.6)")
            pg.wait_for_timeout(700)
            q_enrage = pg.evaluate(qtxt)
            R['steps']['quest_before'] = q_before[:200]
            R['steps']['quest_enraged'] = q_enrage[:200]
            ck('L4: 광폭화(50% 이하) 진입 시 체크리스트 = ✔ 광폭화 페이즈 돌파', '✔ 광폭화 페이즈 돌파' in q_enrage, q_enrage[:200])

            ds3a = dmg_stats()
            pg.evaluate("window.__SW.dungeon.killAll()")
            pg.wait_for_timeout(900)
            pg.evaluate("window.__SW.dungeon.simulate(0.2)")
            pg.wait_for_timeout(500)
            ds3b = dmg_stats()
            q_after = pg.evaluate(qtxt)
            def3 = defeated()
            R['steps']['boss_killall'] = {'spawnsBefore': ds3a.get('spawns'), 'spawnsAfter': ds3b.get('spawns'), 'active': ds3b.get('active'), 'questAfter': q_after[:200], 'defeated': def3}
            ck('M9: 보스 killAll 순간에도 V48.damage 스폰 델타 0 (41,891·80,437 류 숫자 폭주 없음)', ds3a.get('spawns') == ds3b.get('spawns'), R['steps']['boss_killall'])
            ck('L4: 보스 격파 직후에도 ✔ 광폭화 페이즈 돌파 유지(◇ 50% 이하 광폭화 대비 로 안 돌아감)', '✔ 광폭화 페이즈 돌파' in q_after and '◇ 50% 이하 광폭화 대비' not in q_after, q_after[:200])

            # L5 — 3층(제3막)에서 마을 귀환 후 상단 표기 정확히 리셋
            handle_overlays(pick_choice=False)
            pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' })")
            pg.wait_for_function("window.__SW.dungeon.debug().floor === 0", timeout=120000)
            pg.wait_for_timeout(800)
            topBack = pg.evaluate("document.getElementById('dgAct').textContent")
            floorNameBack = pg.evaluate("document.getElementById('dgFloorName').textContent")
            R['steps']['village_top_after_act3'] = {'act': topBack, 'floorName': floorNameBack}
            ck("L5: 3막 던전 → 마을 귀환 후 상단 표기 = '제1막 · 거점' (제3막 · 거점 아님)", topBack == '제1막 · 거점' and '아르덴 성 거점' in floorNameBack, R['steps']['village_top_after_act3'])
        except Exception as e:
            R['error'] = repr(e)[:500]
            print('ERROR', repr(e)[:500], flush=True)
            try:
                pg.screenshot(path=out_dir + '/error.png', timeout=60000)
            except Exception:
                pass
        R['logs'] = {k: v[:10] for k, v in logs.items()}
        R['log_counts'] = {k: len(v) for k, v in logs.items()}
        bp.close()
    json.dump(R, open(out_dir + '/live.json', 'w'), ensure_ascii=False, indent=1)
    passed = sum(1 for c in R['checks'] if c['ok'])
    print(f"\nRESULT {passed}/{len(R['checks'])} PASS · logs {R['log_counts']}", flush=True)


if __name__ == '__main__':
    main()
