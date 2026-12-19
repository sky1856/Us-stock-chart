#!/usr/bin/env python3
"""핫픽스 E2E — 보스 미수령 전리품 '이어하기' 복구 (#169 후속, Dot 종합 검토 1번).

실제 본편 페이지(medieval-guild/index.html)를 헤드리스 Chromium으로 열어:
  1) 본편 리듀서로 보스 격파 직후 저장본을 만든다(미수령·일부 수령·전부 수령).
  2) 각 저장본으로 [이어하기]를 실행 → 마을 복귀 후 남은 전리품이 정확히 1회 복구되는지 실측.
  3) [이어하기]를 두 번 연속 실행 + 저장 후 다시 불러와 [이어하기] 재실행 → 중복 지급 0건.
  4) 콘솔·페이지 에러 0건.

사용: python3 medieval-guild/qa/e2e_continue_loot.py
  (저장소 루트에서 단일 스레드 HTTPServer를 스스로 띄운다.)
"""
import copy
import functools
import http.server
import json
import os
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SAVE_KEY = 'sw:save:v1'


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_server():
    # 환경 주의: 로컬 HTTP 서버는 단일 스레드 HTTPServer.
    handler = functools.partial(QuietHandler, directory=ROOT)
    srv = http.server.HTTPServer(('127.0.0.1', 0), handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def storage_state_for(origin, save_raw):
    return {
        'cookies': [],
        'origins': [{
            'origin': origin,
            'localStorage': [
                {'name': 'ds:trailerSeen:v1', 'value': '1'},
                {'name': SAVE_KEY, 'value': save_raw},
            ],
        }],
    }


def wait_save_screen(pg, base):
    pg.goto(base + '/', wait_until='load', timeout=90000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
    pg.wait_for_function(
        "!document.getElementById('charSelect').hidden && !document.getElementById('csBranch').hidden"
        " && !document.getElementById('csContinue').hidden", timeout=30000)
    pg.wait_for_timeout(300)


def snapshot_js(pg):
    return pg.evaluate("""() => {
        const s = window.__SW.state; const dg = s.rpg.dungeon; const r = dg.activeRun;
        return {
            phase: s.phase,
            floor: r ? r.floor : null,
            title: r ? r.title : null,
            pending: r && Array.isArray(r.pendingDrops) ? r.pendingDrops.length : -1,
            victoryDrops: r && Array.isArray(r.victoryDrops) ? r.victoryDrops.length : -1,
            silver: s.silver,
            stones: dg.stones,
            inv: dg.inventory.length,
            invUids: dg.inventory.map((it) => it && it.uid),
            gems: Object.values(dg.gems || {}).reduce((a, b) => a + (Number(b) || 0), 0),
            legendary: dg.legendary,
            xp: s.rpg.chars.asel.xp,
            trust: s.trust,
            awe: s.awe,
            clears: dg.clears,
            bossKills: dg.bossKills,
            wins: s.rpg.totals.wins,
            receipt: Array.isArray(dg.pendingLootReceipts) ? dg.pendingLootReceipts.reduce((a, r) => a + ((r && Array.isArray(r.drops)) ? r.drops.length : 0), 0) : 0,
            victoryReceipts: Array.isArray(dg.pendingVictoryReceipts) ? dg.pendingVictoryReceipts.length : 0,
        };
    }""")


def save_snapshot(sv):
    dg = sv['rpg']['dungeon']
    r = dg.get('activeRun') or {}
    pending = r.get('pendingDrops') or []
    return {
        'phase': sv.get('phase'),
        'floor': r.get('floor'),
        'title': r.get('title'),
        'pending': len(pending),
        'victoryDrops': len(r.get('victoryDrops') or []),
        'silver': sv.get('silver'),
        'stones': dg.get('stones', 0),
        'inv': len(dg.get('inventory') or []),
        'gems': sum(int(v or 0) for v in (dg.get('gems') or {}).values()),
        'legendary': dg.get('legendary', 0),
        'xp': sv['rpg']['chars']['asel']['xp'],
        'trust': sv.get('trust'),
        'awe': sv.get('awe'),
        'clears': dg.get('clears', 0),
        'bossKills': dg.get('bossKills', 0),
        'wins': ((sv.get('rpg') or {}).get('totals') or {}).get('wins', 0),
        'receipt': sum(len((r or {}).get('drops') or []) for r in (dg.get('pendingLootReceipts') or [])) if dg.get('pendingLootReceipts') else (len((dg.get('pendingLootReceipt') or {}).get('drops') or []) if dg.get('pendingLootReceipt') else 0),
        'victoryReceipts': len(dg.get('pendingVictoryReceipts') or []),
    }


def drop_gain(drop):
    """applyDropToState 와 같은 규칙의 기대 증가량."""
    legend = drop.get('legend')
    item_id = drop.get('itemId')
    gain = {
        'silver': max(0, int(drop.get('silver') or 0)),
        'stones': max(0, int(drop.get('stones') or 0)),
        'items': 1 if (legend or item_id) else 0,
        'gems': 1 if drop.get('gemId') else 0,
        'legendary': 0,
    }
    if legend:
        if str(legend.get('rarity', 'legendary')) == 'legendary':
            gain['legendary'] = 1
    elif item_id and str(drop.get('grade') or '') == 'legendary':
        gain['legendary'] = 1
    return gain


def expected_after_continue(before_snap, drops, reward):
    """이어하기 = 미수령 드롭 정산 + 미정산 보스 승리 확정 정산(DUNGEON_VICTORY 와 같은 규칙, Dot #185 리뷰 1)."""
    exp = dict(before_snap)
    exp['phase'] = 'DUNGEON'
    exp['floor'] = 0
    exp['title'] = '아르덴 성 거점'
    exp['pending'] = 0
    exp['victoryDrops'] = 0
    exp['receipt'] = 0
    exp['victoryReceipts'] = 0
    for d in drops:
        g = drop_gain(d)
        exp['silver'] = round(exp['silver'] + g['silver'], 6)
        exp['stones'] = exp['stones'] + g['stones']
        exp['inv'] = exp['inv'] + g['items']
        exp['gems'] = exp['gems'] + g['gems']
        exp['legendary'] = exp['legendary'] + g['legendary']
    # 레이드 격파 보상(은화·신뢰/위압 — 상한 100·합 상한은 applyRep 와 같은 클램프)
    exp['silver'] = round(exp['silver'] + reward['silver'], 6)
    t = min(100, exp['trust'] + reward['trust'])
    a = min(100, exp['awe'] + reward['awe'])
    cap = reward.get('repCap', 160)
    if t + a > cap:
        over = t + a - cap
        share = t / (t + a or 1)
        t -= over * share
        a -= over * (1 - share)
    exp['trust'] = round(t)
    exp['awe'] = round(a)
    exp['clears'] = exp['clears'] + 1
    exp['bossKills'] = exp['bossKills'] + 1
    exp['wins'] = exp['wins'] + 1
    return exp


def main():
    srv, port = start_server()
    origin = f'http://127.0.0.1:{port}'
    base = origin + '/medieval-guild'
    results = []
    errors = []

    def chk(name, cond, detail=''):
        results.append((name, bool(cond), detail))
        print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)[:500]) if (detail != '' and not cond) else ''), flush=True)

    def attach_errors(pg, tag):
        pg.on('pageerror', lambda e: errors.append(f'{tag}: PAGEERROR {str(e)[:240]}'))
        pg.on('console', lambda m: errors.append(f'{tag}: CONSOLE {m.text[:240]}')
              if (m.type == 'error' and 'ERR_FAILED' not in m.text and 'AudioContext' not in m.text) else None)

    with sync_playwright() as p:
        def new_browser():
            return p.chromium.launch(executable_path=CHROME, args=[
                '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
                '--autoplay-policy=no-user-gesture-required'])

        # ── 0) 본편 리듀서로 실제 보스 격파 저장본 3종 생성 ──────────────────────────────
        b = new_browser()
        ctx = b.new_context(viewport={'width': 1280, 'height': 900})
        pg = ctx.new_page()
        attach_errors(pg, 'setup')
        pg.route('**/*.{mp4,mp3,webm,ogg}', lambda r: r.abort())
        pg.goto(base + '/', wait_until='load', timeout=90000)
        pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=90000)
        pg.wait_for_timeout(900)
        if pg.is_visible('#trailerSkip'):
            pg.evaluate("document.getElementById('trailerSkip').click()")
            pg.wait_for_timeout(300)
        pg.evaluate("document.getElementById('csStart').click()")
        pg.wait_for_function("window.__SW.state.phase === 'DUNGEON' && window.__SW.state.rpg.dungeon.activeRun.floor === 0", timeout=30000)
        pg.wait_for_timeout(300)
        generated = pg.evaluate("""async () => {
            const SW = window.__SW;
            const out = {};
            const Rules = await import('/medieval-guild/src/dungeon/rules.js');
            const repCap = SW.ctx && SW.ctx.B && SW.ctx.B.rep ? SW.ctx.B.rep.cap : undefined;
            out.raidReward = { silver: Rules.RAID_REWARD.silver, trust: Rules.RAID_REWARD.trust, awe: Rules.RAID_REWARD.awe, repCap };
            const snapRaw = () => localStorage.getItem('sw:save:v1');
            SW.dispatch({ type: 'DUNGEON_WARP', floor: 3 });
            // 보스 직전 잡몹 1마리(바닥 드롭 d1) → 아즈고라스 격파(바닥 드롭 d2) — pendingDrops 2개, 승리 정산 전
            SW.dispatch({ type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'e2e-cont-k1' });
            SW.dispatch({ type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'e2e-cont-boss' });
            const r = SW.state.rpg.dungeon.activeRun;
            out.unclaimed2 = snapRaw();
            out.pending2 = r.pendingDrops.map((d) => ({ id: d.id, enemyType: d.enemyType, silver: d.silver, stones: d.stones, itemId: d.itemId, grade: d.grade, gemId: d.gemId || null, legend: d.legend ? { uid: d.legend.uid, name: d.legend.name, rarity: d.legend.rarity } : null }));
            // 일부 수령 — 첫 번째 드롭(d1)만 수령
            const d1 = r.pendingDrops[0];
            SW.dispatch({ type: 'DUNGEON_PICKUP', dropId: d1.id });
            out.partial = snapRaw();
            out.partialPending = SW.state.rpg.dungeon.activeRun.pendingDrops.map((d) => d.id);
            out.partialVictoryDrops = SW.state.rpg.dungeon.activeRun.victoryDrops.length;
            // 전부 수령 — 남은 드롭(d2)도 수령
            const d2 = SW.state.rpg.dungeon.activeRun.pendingDrops[0];
            SW.dispatch({ type: 'DUNGEON_PICKUP', dropId: d2.id });
            out.all = snapRaw();
            out.allPending = SW.state.rpg.dungeon.activeRun.pendingDrops.length;
            out.allVictoryDrops = SW.state.rpg.dungeon.activeRun.victoryDrops.length;
            out.runState = { bossDefeated: SW.state.rpg.dungeon.activeRun.bossDefeated, victory: SW.state.rpg.dungeon.activeRun.victory };
            return out;
        }""")
        ctx.close()
        b.close()

        raid_reward = generated['raidReward']
        save_unclaimed2 = json.loads(generated['unclaimed2'])
        save_partial = json.loads(generated['partial'])
        save_all = json.loads(generated['all'])
        # 닷 재현 형태: 보스 격파 후 미수령 전리품 1개만 남긴 저장본(보스 드롭 d2만 pending 으로)
        save_unclaimed1 = copy.deepcopy(save_unclaimed2)
        save_unclaimed1['rpg']['dungeon']['activeRun']['pendingDrops'] = [
            copy.deepcopy([d for d in save_unclaimed2['rpg']['dungeon']['activeRun']['pendingDrops']
                           if d.get('enemyType') == 'azgorath'][0])
        ]

        scenarios = [
            ('미수령(1개·닷 재현)', save_unclaimed1),
            ('미수령(2개)', save_unclaimed2),
            ('일부 수령(2개 중 1개)', save_partial),
            ('전부 수령(2개 중 2개)', save_all),
        ]

        # ── 1) 각 시나리오: 이어하기 → 연속 2회 → 저장 후 재이어하기 ─────────────────────
        for label, sv in scenarios:
            raw = json.dumps(sv, ensure_ascii=False)
            dg = sv['rpg']['dungeon']
            r = dg['activeRun']
            pending = r.get('pendingDrops') or []
            before = save_snapshot(sv)
            exp = expected_after_continue(before, pending, raid_reward)
            pending_ids = {d['id'] for d in pending}
            base_uids = {it['uid'] for it in dg.get('inventory') or []}
            prep_ok = (r.get('bossDefeated') is True and r.get('victory') is False
                       and ((label.startswith('전부') and len(pending) == 0 and len(r.get('victoryDrops') or []) == 2)
                            or (not label.startswith('전부') and len(pending) >= 1)))
            chk(f'{label}: 준비 — 보스 격파·승리 정산 전 저장본(pending={len(pending)}, victoryDrops={len(r.get("victoryDrops") or [])}, victory={r.get("victory")})',
                prep_ok, before)

            # 새 컨텍스트(저장본만 있는 깨끗한 브라우저)로 이어하기 화면 진입
            b1 = new_browser()
            ctx1 = b1.new_context(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True,
                                  storage_state=storage_state_for(origin, raw))
            pg1 = ctx1.new_page()
            attach_errors(pg1, label + '/이어하기1')
            pg1.route('**/*.{mp4,mp3,webm,ogg}', lambda rt: rt.abort())
            wait_save_screen(pg1, base)

            # 실제 UI 버튼 [#csContinue] 클릭 = 이어하기 #1
            pg1.click('#csContinue')
            pg1.wait_for_function("window.__SW.state.phase === 'DUNGEON' && window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor === 0", timeout=30000)
            pg1.wait_for_timeout(250)
            s1 = snapshot_js(pg1)
            chk(f'{label}: 이어하기 후 마을 복귀 · pending → 0 (소실 아님)',
                s1['phase'] == 'DUNGEON' and s1['floor'] == 0 and s1['title'] == '아르덴 성 거점' and s1['pending'] == 0, s1)
            ok1 = (abs(s1['silver'] - exp['silver']) < 1e-6 and s1['stones'] == exp['stones']
                   and s1['inv'] == exp['inv'] and s1['gems'] == exp['gems']
                   and s1['legendary'] == exp['legendary'] and s1['xp'] == exp['xp']
                   and s1['trust'] == exp['trust'] and s1['awe'] == exp['awe']
                   and s1['clears'] == exp['clears'] and s1['bossKills'] == exp['bossKills']
                   and s1['wins'] == exp['wins'] and s1['receipt'] == 0)
            chk(f'{label}: 미수령 전리품 + 미정산 보스 승리 확정(레이드 보상 포함) 정확히 1회 복구 (은화 {before["silver"]}→{s1["silver"]}, 장비 {before["inv"]}→{s1["inv"]}, 강화석 {before["stones"]}→{s1["stones"]}, 보석 {before["gems"]}→{s1["gems"]}, clears {before["clears"]}→{s1["clears"]}, bossKills {before["bossKills"]}→{s1["bossKills"]}, 신뢰 {before["trust"]}→{s1["trust"]})',
                ok1 and s1['clears'] == 1 and s1['bossKills'] == 1, {'expected': exp, 'actual': s1})
            new_uids = [u for u in s1['invUids'] if u not in base_uids]
            chk(f'{label}: 복구 장비 uid 중복 없음 · 가방 uid 유일', len(set(s1['invUids'])) == len(s1['invUids']) and len(new_uids) == exp['inv'] - before['inv'], {'new_uids': new_uids, 'uids': s1['invUids']})

            # 이어하기 #2 — 같은 저장본(이어하기는 저장본을 덮지 않는다)으로 즉시 한 번 더 실행
            ok_dispatch2 = pg1.evaluate("() => window.__SW.dispatch({ type: 'CONTINUE' })")
            pg1.wait_for_timeout(200)
            s2 = snapshot_js(pg1)
            dup2 = (s2['silver'] == s1['silver'] and s2['stones'] == s1['stones'] and s2['inv'] == s1['inv']
                    and s2['gems'] == s1['gems'] and s2['legendary'] == s1['legendary'] and s2['xp'] == s1['xp']
                    and s2['pending'] == 0 and s2['trust'] == s1['trust'] and s2['awe'] == s1['awe']
                    and s2['clears'] == s1['clears'] and s2['bossKills'] == s1['bossKills'] and s2['wins'] == s1['wins'])
            chk(f'{label}: 이어하기 2회 연속 — 이미 받은 보상 중복 지급 0건', ok_dispatch2 is True and dup2, {'first': s1, 'second': s2})

            # 실제 저장 경로(beforeunload → main.js persist)로 저장 후, 저장본의 pending 0 확인
            pg1.evaluate("() => window.dispatchEvent(new Event('beforeunload'))")
            pg1.wait_for_timeout(200)
            saved_after = pg1.evaluate("() => localStorage.getItem('sw:save:v1')")
            sav = json.loads(saved_after)
            sav_snap = save_snapshot(sav)
            chk(f'{label}: 이어하기 결과 저장본 — pending 0 · 영수증 0 · 복구 보상 유지',
                sav_snap['pending'] == 0 and sav_snap['receipt'] == 0 and abs(sav_snap['silver'] - s1['silver']) < 1e-6
                and sav_snap['stones'] == s1['stones'] and sav_snap['inv'] == s1['inv']
                and sav_snap['gems'] == s1['gems'] and sav_snap['clears'] == 1 and sav_snap['bossKills'] == 1, sav_snap)
            ctx1.close()
            b1.close()

            # 저장된 결과로 앱을 새로 열어 [#csContinue] 재클릭 = 이어하기 #3(저장·재로드 경로)
            b2 = new_browser()
            ctx2 = b2.new_context(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True,
                                  storage_state=storage_state_for(origin, saved_after))
            pg2 = ctx2.new_page()
            attach_errors(pg2, label + '/재이어하기')
            pg2.route('**/*.{mp4,mp3,webm,ogg}', lambda rt: rt.abort())
            wait_save_screen(pg2, base)
            pg2.click('#csContinue')
            pg2.wait_for_function("window.__SW.state.phase === 'DUNGEON' && window.__SW.state.rpg.dungeon.activeRun && window.__SW.state.rpg.dungeon.activeRun.floor === 0", timeout=30000)
            pg2.wait_for_timeout(250)
            s3 = snapshot_js(pg2)
            dup3 = (s3['silver'] == s1['silver'] and s3['stones'] == s1['stones'] and s3['inv'] == s1['inv']
                    and s3['gems'] == s1['gems'] and s3['legendary'] == s1['legendary'] and s3['xp'] == s1['xp']
                    and s3['pending'] == 0 and s3['trust'] == s1['trust'] and s3['awe'] == s1['awe']
                    and s3['clears'] == s1['clears'] and s3['bossKills'] == s1['bossKills'] and s3['wins'] == s1['wins'])
            chk(f'{label}: 저장 후 새로 열어 이어하기 — 복구 보상 유지 · 중복 지급 0건', dup3, {'first': s1, 'reloaded': s3})
            ctx2.close()
            b2.close()

    srv.shutdown()
    errs_clean = [e for e in errors if e.strip()]
    chk('콘솔/페이지 에러 0건', len(errs_clean) == 0, errs_clean[:8])
    ok_all = all(ok for _, ok, _ in results)
    print(f'\nTOTAL {sum(1 for _, ok, _ in results if ok)}/{len(results)} PASS · 콘솔/페이지 에러 {len(errs_clean)}건', flush=True)
    if errs_clean:
        print('ERRORS:', json.dumps(errs_clean[:20], ensure_ascii=False))
    sys.exit(0 if ok_all else 1)


if __name__ == '__main__':
    main()
