#!/usr/bin/env python3
"""⚔️🎬 ?v=93 — 타격감 혁명(Hit-feel) + 원테이크 시네마틱 진입 헤드리스 WebGL 스모크(로컬 worktree 서빙).

  python3 medieval-guild/qa/live_v93_hitfeel_cinematic.py [--only all|entry|skip|reduced|dungeon|lifecycle]

검증
  A) entry(기본): '모험 시작' 후 첫 마을 화면 → 원테이크 진입 카메라 워킹(active · elapsed>0 · FOV>48 하강/줌인
     · 골든 비네팅 표시) → 1.1s 종료(active=false · FOV 48 복귀 · 오버레이 숨김 · stats.completed≥1) · 콘솔 에러 0
  B) skip: 진입 워킹 도중 입력(keydown) → 즉시 해제(skips≥1 · active=false · 오버레이 숨김 · FOV 복귀)
  C) reduced: prefers-reduced-motion 컨텍스트 → 즉시 완료(reduced≥1 · 워킹 없음 · FOV 48 · 셰이크 비활성)
  D) dungeon: 1층 전투 진입 → 실제 기본 공격(cast('attack')) → 히트스톱 트리거/동결 · 방향 셰이크 · 적 피격 플래시
     (materialsFlashed>0) 확인 → 프레임 진행 후 플래시 100% 복원(active=0 · restored≥materialsFlashed) · 크리티컬 슬로우 계측
  E) lifecycle: 진입 워킹 중 leave → cine.reset·오버레이 숨김·스킵 리스너 0·FOV 복귀 → 재입장(enter) 워킹 재시작
     → 층 이동(DUNGEON_WARP 1) 즉시 해제·FOV 44 복귀·리스너 0 → 마을 복귀 → dispose 후 DOM 제거·DARKSALT_HITFEEL 해제
  ※ 동결(frozen) 중에는 update()가 멈추므로, 개막 스토리 모달/컷신은 기존 스킵 버튼으로 넘긴 뒤 시뮬레이션한다.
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
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog']


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


def start_server():
    # 단일 스레드 서버 — 저자원 환경(스레드 한도)에서도 스모크가 안정적으로 돈다.
    srv = http.server.HTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def boot_to_title(pg, base):
    pg.goto(base + '/medieval-guild/', wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=120000)
    pg.wait_for_timeout(900)
    try:
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(350)
    except Exception:
        pass


def start_game(pg):
    pg.evaluate("document.getElementById('csStart').click()")


def skip_overlays(pg, n=14):
    """개막 컷신 MP4 · 던전 모달 · 1막 모달을 기존 스킵/진행 버튼으로 넘긴다(테스트 보조)."""
    for _ in range(n):
        r = pg.evaluate("""() => {
          const cut=document.getElementById('dgCutscene');
          if(cut && !cut.hidden){ const s=document.getElementById('dgCutSkip'); if(s){ s.click(); return 'cut'; } return 'cut-wait'; }
          const m=document.getElementById('dgModal');
          if(m && !m.hidden && getComputedStyle(m).display !== 'none'){
            const nx=m.querySelector('[data-dg-act=beat-next]'); if(nx){ nx.click(); return 'beat'; }
            const ch=m.querySelector('[data-dg-act=beat-choice]'); if(ch){ ch.click(); return 'choice'; }
            const btn=Array.from(m.querySelectorAll('button')).find(b=>/계속|닫기|확인|Continue/.test(b.textContent||'')); if(btn){ btn.click(); return 'btn'; }
            return 'modal-stuck';
          }
          if(window.__SW && window.__SW.dungeon){ try { if(!window.__SW.dungeon.debug().frozen) return 'none'; } catch(e){} }
          return 'frozen';
        }""")
        if r == 'none':
            return True
        pg.wait_for_timeout(280)
    return False


def read_state(pg):
    return pg.evaluate("""() => {
      const d = window.__SW.dungeon; let dbg = null;
      try { dbg = d.debug(); } catch (e) { return { err: String(e && e.message || e) }; }
      return {
        floor: dbg.floor, theme: dbg.theme, frozen: dbg.frozen,
        fov: dbg.camera ? dbg.camera.fov : null,
        camY: dbg.camera ? dbg.camera.y : null,
        entry: dbg.entry, hitfeel: dbg.hitfeel,
        hfGlobal: !!window.DARKSALT_HITFEEL,
        overlay: (() => { const el = document.querySelector('.dc93-entry-vignette'); return el ? { hidden: !!el.hidden, display: el.style.display, opacity: el.style.opacity } : null; })(),
      };
    }""")


def run_case(p, base, name, reduced=False):
    out = {'name': name}
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    ctx_args = {'viewport': {'width': 1440, 'height': 900}}
    if reduced:
        ctx_args['reduced_motion'] = 'reduce'
    ctx = browser.new_context(**ctx_args)
    pg = ctx.new_page()
    errors = []
    pg.on('console', lambda m: errors.append('console:' + m.text[:200]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror:' + str(e)[:200]))
    try:
        boot_to_title(pg, base)
        start_game(pg)
        pg.wait_for_timeout(160)
        out['after_click'] = read_state(pg)
        ok_skip = skip_overlays(pg)
        out['unfrozen'] = ok_skip
        out['after_skip_overlays'] = read_state(pg)

        if name == 'entry' or name == 'skip':
            # 시뮬레이션으로 진입 워킹 진행(저프레임 SwiftShader 대응 — update() 를 직접 1/60 로 돌린다)
            pg.evaluate("window.__SW.dungeon.simulate(0.35)")
            pg.wait_for_timeout(60)
            mid = read_state(pg)
            out['mid'] = mid
            if name == 'skip':
                pg.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))")
                pg.wait_for_timeout(80)
                out['after_input'] = read_state(pg)
            else:
                pg.evaluate("window.__SW.dungeon.simulate(1.2)")
                pg.wait_for_timeout(60)
                out['after_walk'] = read_state(pg)
        elif name == 'reduced':
            pg.evaluate("window.__SW.dungeon.simulate(0.35)")
            pg.wait_for_timeout(60)
            out['after_walk'] = read_state(pg)
        elif name == 'dungeon':
            pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
            pg.wait_for_timeout(400)
            skip_overlays(pg)
            pg.wait_for_timeout(300)
            out['dungeon_state'] = read_state(pg)
            hit = pg.evaluate("""() => {
              const d = window.__SW.dungeon; const dbg = d.debug();
              const enemies = (dbg.enemies || []).filter(e => e.alive);
              if (!enemies.length) return { error: 'no-enemies', enemies: (dbg.enemies || []).length };
              const en = enemies[0];
              d.setPlayerPos(en.x - 1.1, en.z);
              d.simulate(0.05);
              const before = d.hitfeel();
              const res = d.cast('attack');
              const after = d.hitfeel();
              return {
                cast: res && res.ok !== undefined ? res.ok : res,
                enemyNear: { x: en.x, z: en.z }, before: { hits: before.hits, flash: before.flash, triggers: before.hitstop.triggers },
                hit: { hits: after.hits, hitstop: after.hitstop, shake: after.shake, flash: after.flash, rings: after.rings, hitsCount: after.hits },
              };
            }""")
            out['hit'] = hit
            # 프레임 진행으로 플래시/히트스톱 회수 확인(rAF 실제 루프)
            pg.evaluate("""() => new Promise((res) => {
              let k = 0; const tick = () => { k += 1; const h = window.__SW.dungeon.hitfeel();
                if ((h.flash.active === 0 && h.hitstop.remainingMs === 0) || k > 360) res(k); else requestAnimationFrame(tick); };
              requestAnimationFrame(tick);
            })""")
            out['after_frames'] = read_state(pg)
            # 정책 검증용 단발 크리티컬 프로브 — 앞선 타격이 우연히 크리티컬이었어도 슬로우 재무장 쿨다운 잔상 없이 측정하도록 resetFx 후 요청
            out['crit_probe'] = pg.evaluate("""() => { window.DARKSALT_HITFEEL.resetFx(); return window.DARKSALT_HITFEEL.onHit({ kind: 'crit', dir: { x: 1, y: 0, z: 0 }, power: 1.2 }); }""")
            out['after_crit'] = read_state(pg)
        elif name == 'lifecycle':
            # ① 진입 워킹 중 leave → 카메라 워킹·오버레이·리스너 잔류 0
            pg.evaluate("window.__SW.dungeon.simulate(0.30)")
            pg.wait_for_timeout(60)
            out['life_mid'] = read_state(pg)
            out['life_leave'] = pg.evaluate("""() => {
              const d = window.__SW.dungeon; const fovBefore = d.debug().camera ? d.debug().camera.fov : null;
              d.leave();
              try { d.simulate(0.05); } catch (e) {}
              const dbg = d.debug(); const ov = document.querySelector('.dc93-entry-vignette');
              return { active: d.active, fovBefore, fov: dbg.camera ? dbg.camera.fov : null, entry: dbg.entry,
                overlayDom: ov ? { hidden: !!ov.hidden, display: ov.style.display, opacity: ov.style.opacity } : null };
            }""")
            # ② 재입장(enter) → 워킹 재시작 → 층 이동(DUNGEON_WARP 1) 즉시 해제·FOV 44 복귀·리스너 0
            pg.evaluate("window.__SW.dungeon.enter(window.__SW.state)")
            pg.evaluate("window.__SW.dungeon.simulate(0.30)")
            pg.wait_for_timeout(60)
            out['life_reenter'] = read_state(pg)
            pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_WARP', floor: 1 })")
            pg.wait_for_timeout(350)
            skip_overlays(pg)
            pg.wait_for_timeout(120)
            out['life_floor'] = pg.evaluate("""() => {
              const d = window.__SW.dungeon; try { d.simulate(0.05); } catch (e) {}
              const dbg = d.debug(); const ov = document.querySelector('.dc93-entry-vignette');
              const bd = document.querySelector('.dc93-bossintro');
              return { floor: dbg.floor, frozen: dbg.frozen, entry: dbg.entry, fov: dbg.camera ? dbg.camera.fov : null,
                overlayDom: ov ? { hidden: !!ov.hidden, display: ov.style.display, opacity: ov.style.opacity } : null,
                bossDom: bd ? { hidden: !!bd.hidden, display: bd.style.display } : null };
            }""")
            # ③ 마을 복귀(같은 엔진 syncState) → 진입 워킹 잔류 0 · FOV 48 기준 복귀
            pg.evaluate("window.__SW.dispatch({ type: 'DUNGEON_TO_VILLAGE' })")
            pg.wait_for_timeout(320)
            out['life_village'] = pg.evaluate("""() => {
              const d = window.__SW.dungeon; try { d.simulate(0.05); } catch (e) {}
              const dbg = d.debug();
              return { floor: dbg.floor, entry: dbg.entry, fov: dbg.camera ? dbg.camera.fov : null };
            }""")
            # ④ 재입장 워킹 중 → dispose → DOM 제거 · window.DARKSALT_HITFEEL 해제 · 리스너 0
            pg.evaluate("window.__SW.dungeon.leave()")
            pg.evaluate("window.__SW.dungeon.enter(window.__SW.state)")
            pg.evaluate("window.__SW.dungeon.simulate(0.20)")
            pg.wait_for_timeout(60)
            out['life_before_dispose'] = read_state(pg)
            out['life_dispose'] = pg.evaluate("""() => {
              const d = window.__SW.dungeon; let err = null; let after = null;
              try { d.dispose(); } catch (e) { err = String(e && e.message || e); }
              try { const e2 = d.entryV93(); after = { skipInputActive: e2 ? e2.skipInputActive : null, unbindAttached: e2 ? e2.unbindAttached : null, bossUnbindAttached: e2 ? e2.bossUnbindAttached : null, cineActive: e2 && e2.cine ? e2.cine.active : null, overlay: e2 ? e2.overlay : null }; } catch (e) { after = { error: String(e && e.message || e) }; }
              return { err, after, overlayInDom: !!document.querySelector('.dc93-entry-vignette'), bossInDom: !!document.querySelector('.dc93-bossintro'),
                hitfeelGlobal: window.DARKSALT_HITFEEL == null ? null : !!window.DARKSALT_HITFEEL };
            }""")
        out['errors'] = errors[:8]
    except Exception as e:
        out['exception'] = str(e)[:300]
        out['errors'] = errors[:8]
    finally:
        try:
            ctx.close(); browser.close()
        except Exception:
            pass
    return out


def main():
    only = 'all'
    if '--only' in sys.argv:
        only = sys.argv[sys.argv.index('--only') + 1]
    T0 = time.time()
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    fails = []
    results = []

    def chk(cond, label):
        if not cond:
            fails.append(label)

    with sync_playwright() as p:
        if only in ('all', 'entry'):
            r = run_case(p, base, 'entry'); results.append(r)
            chk('exception' not in r, 'entry: 예외 없음')
            chk(len(r.get('errors') or []) == 0, 'entry: 콘솔/페이지 에러 0')
            mid = r.get('mid') or {}; e = mid.get('entry') or {}
            chk(e.get('cine', {}).get('active') is True, 'entry: 진입 워킹 active(중간)')
            chk(e.get('cine', {}).get('elapsedMs', 0) > 30, 'entry: 워킹 진행(elapsed>30ms)')
            chk((mid.get('fov') or 0) > 48.2, 'entry: FOV>48 (줌인 워킹) fov=' + str(mid.get('fov')))
            chk(e.get('overlay') is True, 'entry: 골든 비네팅 오버레이 표시')
            chk(r.get('overlay') is None or not r.get('overlay').get('hidden'), 'entry: 오버레이 DOM 표시')
            w = r.get('after_walk') or {}; we = w.get('entry') or {}
            chk(we.get('cine', {}).get('active') is False, 'entry: 1.1s 후 워킹 종료')
            chk(abs((w.get('fov') or 0) - 48) < 0.2, 'entry: 종료 후 FOV 48 복귀 fov=' + str(w.get('fov')))
            chk(we.get('overlay') is False, 'entry: 종료 후 오버레이 숨김')
            chk((we.get('stats') or {}).get('plays', 0) >= 1 and (we.get('cine') or {}).get('completed', 0) >= 1, 'entry: stats plays/completed plays=' + str((we.get('stats') or {}).get('plays')) + ' completed=' + str((we.get('cine') or {}).get('completed')))
            chk((w.get('hitfeel') or {}).get('hitstop', {}).get('bands', {}).get('crit', {}).get('max') == 75, 'entry: debug().hitfeel 구간표 계측')

        if only in ('all', 'skip'):
            r = run_case(p, base, 'skip'); results.append(r)
            chk('exception' not in r, 'skip: 예외 없음')
            chk(len(r.get('errors') or []) == 0, 'skip: 콘솔/페이지 에러 0')
            mid = r.get('mid') or {}; e = mid.get('entry') or {}
            chk(e.get('cine', {}).get('active') is True, 'skip: 입력 전 워킹 active')
            a = r.get('after_input') or {}; ae = a.get('entry') or {}
            chk(ae.get('cine', {}).get('active') is False, 'skip: 입력 즉시 워킹 해제')
            chk((ae.get('stats') or {}).get('skips', 0) >= 1, 'skip: stats.skips≥1')
            chk(ae.get('overlay') is False, 'skip: 오버레이 숨김')
            chk(abs((a.get('fov') or 0) - 48) < 0.2, 'skip: FOV 48 복귀 fov=' + str(a.get('fov')))

        if only in ('all', 'reduced'):
            r = run_case(p, base, 'reduced', reduced=True); results.append(r)
            chk('exception' not in r, 'reduced: 예외 없음')
            chk(len(r.get('errors') or []) == 0, 'reduced: 콘솔/페이지 에러 0')
            w = r.get('after_walk') or {}; we = w.get('entry') or {}
            chk(we.get('cine', {}).get('active') is False, 'reduced: 워킹 없음(즉시 완료)')
            chk((we.get('stats') or {}).get('reduced', 0) >= 1, 'reduced: stats.reduced≥1')
            chk(we.get('overlay') is False, 'reduced: 오버레이 없음')
            chk(abs((w.get('fov') or 0) - 48) < 0.2, 'reduced: FOV 48 fov=' + str(w.get('fov')))
            chk(((w.get('hitfeel') or {}).get('shake') or {}).get('disabled') is True, 'reduced: hitfeel 셰이크 비활성')
            chk((w.get('hitfeel') or {}).get('reducedMotion') is True, 'reduced: hitfeel.reducedMotion true')

        if only in ('all', 'dungeon'):
            r = run_case(p, base, 'dungeon'); results.append(r)
            chk('exception' not in r, 'dungeon: 예외 없음')
            chk(len(r.get('errors') or []) == 0, 'dungeon: 콘솔/페이지 에러 0')
            ds = r.get('dungeon_state') or {}
            chk(ds.get('floor') == 1, 'dungeon: 1층 진입 floor=' + str(ds.get('floor')))
            hit = r.get('hit') or {}
            chk('error' not in hit, 'dungeon: 적 존재·공격 수행 ' + str(hit.get('error', '')))
            ah = (hit.get('hit') or {})
            chk((ah.get('hits') or {}).get('total', 0) >= 1, 'dungeon: 타격 계측 total≥1')
            chk((ah.get('hitstop') or {}).get('triggers', 0) >= 1, 'dungeon: 히트스톱 트리거≥1')
            chk((ah.get('hitstop') or {}).get('frozenFrames', 0) >= 1 or (ah.get('hitstop') or {}).get('remainingMs', 0) > 0, 'dungeon: 히트스톱 실제 동결')
            chk(((ah.get('shake') or {}).get('triggers') or 0) >= 1, 'dungeon: 방향 셰이크 트리거≥1')
            chk((ah.get('flash') or {}).get('materialsFlashed', 0) >= 1, 'dungeon: 적 피격 플래시 재질≥1')
            af = (r.get('after_frames') or {}).get('hitfeel') or {}
            fl = af.get('flash') or {}
            chk(fl.get('active') == 0, 'dungeon: 프레임 후 플래시 종료 active=0')
            chk(fl.get('restored', 0) >= fl.get('materialsFlashed', 1), 'dungeon: 플래시 원본 100% 복원 restored≥materialsFlashed ' + str(fl.get('restored')) + '/' + str(fl.get('materialsFlashed')))
            chk((af.get('hitstop') or {}).get('remainingMs') == 0, 'dungeon: 히트스톱 잔여 0 회복')
            cp = r.get('crit_probe') or {}
            chk(cp.get('hitstopMs') == 64 and cp.get('slowMs') == 90 and cp.get('crit') is True, 'dungeon: 크리티컬 64ms + 슬로우 90ms')
            ac = (r.get('after_crit') or {}).get('hitfeel') or {}
            chk((ac.get('hitstop') or {}).get('critSlowStarted', 0) >= 1, 'dungeon: 크리티컬 슬로우 계측≥1')

        if only in ('all', 'lifecycle'):
            r = run_case(p, base, 'lifecycle'); results.append(r)
            chk('exception' not in r, 'lifecycle: 예외 없음')
            chk(len(r.get('errors') or []) == 0, 'lifecycle: 콘솔/페이지 에러 0')
            lm = (r.get('life_mid') or {}).get('entry') or {}
            chk((lm.get('cine') or {}).get('active') is True and lm.get('skipInputActive') == 1, 'lifecycle: 진입 중 active · 스킵 리스너 1묶음')
            lv = r.get('life_leave') or {}; lve = lv.get('entry') or {}
            chk(lv.get('active') is False, 'lifecycle: leave 후 엔진 비활성')
            chk((lve.get('cine') or {}).get('active') is False and (lve.get('cine') or {}).get('elapsedMs') == 0, 'lifecycle: leave 후 cine.reset(elapsed 0 · 비활성)')
            chk(lve.get('overlay') is False and (lv.get('overlayDom') or {}).get('hidden') is True, 'lifecycle: leave 후 오버레이 숨김(DOM hidden)')
            chk(lve.get('skipInputActive') == 0 and lve.get('unbindAttached') is False and lve.get('bossUnbindAttached') is False, 'lifecycle: leave 후 스킵 리스너 0')
            chk(abs((lv.get('fov') or 0) - 48) < 0.2, 'lifecycle: leave 후 카메라 FOV 48 복귀 fov=' + str(lv.get('fov')))
            lr = r.get('life_reenter') or {}; lre = lr.get('entry') or {}
            chk((lre.get('cine') or {}).get('active') is True and lre.get('skipInputActive') == 1, 'lifecycle: 재입장(enter) 워킹 재시작 · 리스너 1묶음')
            chk((lr.get('fov') or 0) > 48.2, 'lifecycle: 재입장 워킹 FOV>48 fov=' + str(lr.get('fov')))
            lf = r.get('life_floor') or {}; lfe = lf.get('entry') or {}
            chk(lf.get('floor') == 1, 'lifecycle: 층 이동 floor=1')
            chk((lfe.get('cine') or {}).get('active') is False and (lfe.get('cine') or {}).get('elapsedMs') == 0, 'lifecycle: 층 이동 후 워킹 즉시 해제(elapsed 0)')
            chk(lfe.get('overlay') is False and lfe.get('skipInputActive') == 0 and lfe.get('unbindAttached') is False and lfe.get('bossUnbindAttached') is False, 'lifecycle: 층 이동 후 오버레이·리스너 0')
            chk(abs((lf.get('fov') or 0) - 44) < 0.2, 'lifecycle: 층 이동 후 던전 FOV 44 복귀(카메라 잔류 0) fov=' + str(lf.get('fov')))
            chk((lf.get('bossDom') is None) or (lf.get('bossDom') or {}).get('hidden') is True, 'lifecycle: 층 이동 후 보스 레터박스 DOM 숨김')
            lvv = r.get('life_village') or {}; lvve = lvv.get('entry') or {}
            chk(lvv.get('floor') == 0 and (lvve.get('cine') or {}).get('active') is False and lvve.get('skipInputActive') == 0, 'lifecycle: 마을 복귀 후 워킹·리스너 잔류 0')
            chk(abs((lvv.get('fov') or 0) - 48) < 0.2, 'lifecycle: 마을 복귀 FOV 48 fov=' + str(lvv.get('fov')))
            lb = (r.get('life_before_dispose') or {}).get('entry') or {}
            chk((lb.get('cine') or {}).get('active') is True and lb.get('skipInputActive') == 1, 'lifecycle: dispose 전 워킹 active · 리스너 1묶음')
            ld = r.get('life_dispose') or {}
            chk(ld.get('err') is None, 'lifecycle: dispose 예외 없음 ' + str(ld.get('err')))
            chk(ld.get('overlayInDom') is False and ld.get('bossInDom') is False, 'lifecycle: dispose 후 오버레이/보스 DOM 제거')
            chk(ld.get('hitfeelGlobal') is None, 'lifecycle: dispose 후 window.DARKSALT_HITFEEL 해제')
            la = ld.get('after') or {}
            # dispose 직후 debug() 는 renderer/V49 정리로 예외가 날 수 있다 — 가능할 때만 리스너 0 추가 확인(핵심은 DOM 제거·전역 해제).
            chk(('error' in la) or (la.get('skipInputActive') == 0 and la.get('unbindAttached') is False and la.get('bossUnbindAttached') is False and la.get('cineActive') is False), 'lifecycle: dispose 후 리스너 0 · 워킹 비활성 after=' + json.dumps(la, ensure_ascii=False))

    summary = {'only': only, 'elapsed_s': round(time.time() - T0, 1), 'fails': fails,
               'cases': [{k: v for k, v in r.items() if k in ('name', 'unfrozen', 'exception', 'errors')} for r in results]}
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    # 증빙 로그(성공·실패 무관) — 진입 워킹·타격감 계측 핵심 수치
    for r in results:
        if r.get('name') in ('entry', 'skip', 'reduced'):
            mid = r.get('mid') or {}; w = r.get('after_walk') or r.get('after_input') or {}
            me = mid.get('entry') or {}; we = w.get('entry') or {}
            print('[evidence %s] mid: active=%s elapsed=%s fov=%s overlay=%s | end: active=%s fov=%s overlay=%s plays=%s completed=%s skips=%s reduced=%s' % (
                r.get('name'), (me.get('cine') or {}).get('active'), (me.get('cine') or {}).get('elapsedMs'), mid.get('fov'), me.get('overlay'),
                (we.get('cine') or {}).get('active'), w.get('fov'), we.get('overlay'), (we.get('stats') or {}).get('plays'), (we.get('cine') or {}).get('completed'),
                (we.get('stats') or {}).get('skips'), (we.get('stats') or {}).get('reduced')))
        if r.get('name') == 'lifecycle':
            lm = r.get('life_mid') or {}; lv = r.get('life_leave') or {}; lr = r.get('life_reenter') or {}; lf = r.get('life_floor') or {}
            print('[evidence lifecycle] mid(active=%s skipIn=%s) leave(active=%s elapsed=%s skipIn=%s overlay=%s fov=%s) reenter(active=%s skipIn=%s fov=%s) floor=%s(active=%s skipIn=%s fov=%s overlayDomHidden=%s) dispose(overlayInDom=%s global=%s after=%s)' % (
                ((lm.get('entry') or {}).get('cine') or {}).get('active'), (lm.get('entry') or {}).get('skipInputActive'),
                ((lv.get('entry') or {}).get('cine') or {}).get('active'), ((lv.get('entry') or {}).get('cine') or {}).get('elapsedMs'), (lv.get('entry') or {}).get('skipInputActive'), (lv.get('entry') or {}).get('overlay'), lv.get('fov'),
                ((lr.get('entry') or {}).get('cine') or {}).get('active'), (lr.get('entry') or {}).get('skipInputActive'), lr.get('fov'),
                lf.get('floor'), ((lf.get('entry') or {}).get('cine') or {}).get('active'), (lf.get('entry') or {}).get('skipInputActive'), lf.get('fov'), (lf.get('overlayDom') or {}).get('hidden'),
                (r.get('life_dispose') or {}).get('overlayInDom'), (r.get('life_dispose') or {}).get('hitfeelGlobal'), json.dumps((r.get('life_dispose') or {}).get('after'), ensure_ascii=False)))
        if r.get('name') == 'dungeon':
            hit = (r.get('hit') or {}).get('hit') or {}; af = (r.get('after_frames') or {}).get('hitfeel') or {}
            print('[evidence dungeon] hit hits=%s hitstop=%s shake=%s flash=%s rings=%s | after_frames flash(active=%s restored=%s flashed=%s) hitstop(rem=%s frozenFrames=%s totalFrozenMs=%s) | crit=%s' % (
                hit.get('hits'), json.dumps((hit.get('hitstop') or {}), ensure_ascii=False) if hit else None,
                (hit.get('shake') or {}).get('triggers') if hit else None, (hit.get('flash') or {}).get('materialsFlashed') if hit else None,
                (hit.get('rings') or {}).get('spawned') if hit else None,
                (af.get('flash') or {}).get('active'), (af.get('flash') or {}).get('restored'), (af.get('flash') or {}).get('materialsFlashed'),
                (af.get('hitstop') or {}).get('remainingMs'), (af.get('hitstop') or {}).get('frozenFrames'), (af.get('hitstop') or {}).get('totalFrozenMs'),
                json.dumps(r.get('crit_probe'), ensure_ascii=False)))
    if fails:
        print('\nFAIL ' + str(len(fails)))
        for f in fails:
            print(' - ' + f)
        srv.shutdown()
        raise SystemExit(1)
    print('\nLIVE v93 HITFEEL/CINEMATIC SMOKE PASS (' + only + ')')
    srv.shutdown()


if __name__ == '__main__':
    main()
