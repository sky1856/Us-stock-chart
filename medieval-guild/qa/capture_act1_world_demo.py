#!/usr/bin/env python3
"""act1-world-demo.html — 1막 월드 라우터(PR #808 act1_world_router.js) 실연결 통합 검증 + 캡처.

  python3 qa/capture_act1_world_demo.py            (medieval-guild 폴더에서)

무엇을 검증하나 — 라우터 createWorldRouter({ hooks }) 에 실제 3D 씬 4종을 물려 한 페이지에서
7개 존(village ↔ inn ↔ east_field ↔ dungeon_wolf/ore/crypt + town_portal_return)이
실제로 전환되는지 실브라우저(Chromium headless · SwiftShader WebGL)로 실증한다.

  A. 부팅 — 고향 마을(village) 3D 씬(act1_hometown_darkengine.createHometown3D) 실로드 · 직립/안전지대 ·
     BGM village · 스폰 default(0, 4.2) · 6단계 훅 순서(onFadeOut→onBgm→onStance→onSafeZone→onSpawn→onFadeIn)
  B. 마을 → 여관 — act1_inn_interior_darkengine.createDarkEngineInnInterior · preset overview ·
     BGM inn(village→inn) · 실내 안전지대 · 스폰 fromVillage(1.4, 3.5) · 페이드 240/320ms 실관측
  C. 여관 → 마을(fromInn) → 동쪽 사냥터 — act1_east_field_darkengine.createEastFieldScene · preset meadow ·
     BGM field · 전투 자세·위험 구역(몬스터/공격 차단 OFF · 안전선 x≤5 · 야영지 1곳) · 스폰 fromVillage(4.2, 1.5, yaw 90°)
  D. 사냥터 → 던전 3종 — act1_dungeons_darkengine.createDungeonScene(wolf_den/ore_vein/forgotten_crypt) ·
     BGM dungeon1/2/3 · 던전별 프리셋(rest/junction/nave) · 입구 복귀 스폰(fromDungeon_wolf 62,−20.2 · ore 98,−18.2 · crypt 128,−16.2)
  E. 마을 귀환 포탈(town_portal_return) — 사냥터 실제 반환 포탈 상태기계(onReturnToVillage) → router.returnToTown →
     마을 광장(0, 4.2) · BGM village · 재진입 router.reenterLastZone → portal_return(기억 앵커 · remembered:true)
  F. 던전 귀환 포탈 — 던전 보스 격파 → 포탈 개방(defeatBoss/activatePortal/returnToTown) → 마을 → 재진입(portal_return)
  G. BGM 8곡 — village · village-night(밤) · inn · field · dungeon1 · dungeon2 · dungeon3 · boss(보스전) 전부 실전환
  H. HUD 배지·네비게이션 — 존 카드 · BGM/자세/안전지대/스폰/전환 배지 · 링크 버튼(라우터 links) · 화면 이탈 0 · 겹침 0
  I. 오류 0 — pageerror/console error/requestfailed 0 · __WD.errors 0 · __WD.windowErrors 0

산출:
  /workspace/downloads/world-demo-village.png       고향 마을 (village · createHometown3D)
  /workspace/downloads/world-demo-inn.png           여관 「잿빛 멧돼지」 (inn · createDarkEngineInnInterior)
  /workspace/downloads/world-demo-east-field.png    동쪽 초보 사냥터 (east_field · createEastFieldScene)
  /workspace/downloads/world-demo-dungeon.png       버려진 늑대 굴 (dungeon_wolf · createDungeonScene)
  /workspace/work/act1_world_demo_probe.json        실측 프로브
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
VW, VH = 1440, 900

# QA 쿼리 — manual=1(자동 rAF 없이 __WD.step 으로만 렌더 → 소프트웨어 GL 에서도 결정적·빠름) ·
#            quality=high · shadows=1 · scale=1 (캡처를 실제 사용 품질로)
QUERY = '?manual=1&quality=high&shadows=1&scale=1'

HOOK_ORDER = ['onFadeOut', 'onBgm', 'onStance', 'onSafeZone', 'onSpawn', 'onFadeIn']
TRACKS8 = ['village', 'village-night', 'inn', 'field', 'dungeon1', 'dungeon2', 'dungeon3', 'boss']

HUD_BOXES_JS = r"""() => {
  const R = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const box = (id) => R(id);
  const ov = (a, b) => (!!a && !!b) ? Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t)) : 0;
  const card = box('wdZoneCard'), badges = box('wdBadges'), nav = box('wdNav'), log = box('wdLog');
  const W = innerWidth, H = innerHeight;
  const inside = (r) => !!r && r.l >= -1 && r.t >= -1 && r.r <= W + 1 && r.b <= H + 1;
  const navBtns = Array.from(document.querySelectorAll('#wdNav button')).map((b) => ({ to: b.dataset.to || null, spawn: b.dataset.spawn || null, via: b.dataset.via || null, portal: b.dataset.portal || null, text: b.textContent }));
  const badgeText = (id) => { const e = document.getElementById(id); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const stagesOn = Array.from(document.querySelectorAll('.wd-stage')).filter((e) => e.classList.contains('is-on')).map((e) => e.id);
  const canvases = { village: document.querySelectorAll('#wdStage-village canvas').length, east: document.querySelectorAll('#wdStage-east-field canvas').length, interior: document.querySelectorAll('#wdStage-interior canvas').length };
  return {
    card, badges, nav, log, inside: [inside(card), inside(badges), inside(nav), inside(log)],
    overlap: { cardBadges: ov(card, badges), cardLog: ov(card, log), logNav: ov(log, nav), badgesNav: ov(badges, nav) },
    zoneName: document.getElementById('wdZoneName').textContent, zoneSub: document.getElementById('wdZoneSub').textContent,
    scene: document.getElementById('wdScene').textContent,
    badges: { bgm: badgeText('wdBgm'), bgmSub: badgeText('wdBgmSub'), stance: badgeText('wdStance'), stanceSub: badgeText('wdStanceSub'), safe: badgeText('wdSafe'), safeSub: badgeText('wdSafeSub'), spawnTag: badgeText('wdSpawnTag'), spawnPos: badgeText('wdSpawnPos'), seq: badgeText('wdSeq'), seqSub: badgeText('wdSeqSub') },
    navBtns, stagesOn, canvases,
    fadeOpacity: parseFloat(getComputedStyle(document.getElementById('wdFade')).opacity) || 0,
    logLines: Array.from(document.querySelectorAll('#wdLog div')).map((d) => d.textContent)
  };
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def info(pg):
    return pg.evaluate('() => window.__WD.info()')


def go(pg, zone, spawn, via, timeout=240000):
    """__WD.go(zone, spawn, {via}) → settledSeq 증가 + busy 해제 대기 → info() 반환"""
    seq0 = pg.evaluate('() => window.__WD.seq')
    res = pg.evaluate('([z, s, v]) => window.__WD.go(z, s, { via: v })', [zone, spawn, via])
    pg.wait_for_function('(s) => window.__WD.settledSeq > s && window.__WD.busy === false', arg=seq0, timeout=timeout, polling=150)
    return res


def start_fade_probe(pg):
    pg.evaluate("""() => {
      window.__fadeProbe = { max: 0, n: 0 };
      const el = document.getElementById('wdFade');
      if (window.__fadeTimer) clearInterval(window.__fadeTimer);
      window.__fadeTimer = setInterval(() => {
        const o = parseFloat(getComputedStyle(el).opacity) || 0;
        if (o > window.__fadeProbe.max) window.__fadeProbe.max = o;
        window.__fadeProbe.n++;
      }, 15);
    }""")


def stop_fade_probe(pg):
    r = pg.evaluate("() => { const p = window.__fadeProbe || { max: 0, n: 0 }; if (window.__fadeTimer) clearInterval(window.__fadeTimer); window.__fadeTimer = 0; return p; }")
    return r


def near(a, b, eps=1e-6):
    return abs(a - b) <= eps


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    srv, port = start_server(root)
    base = 'http://127.0.0.1:%d' % port
    probe = {'fails': [], 'steps': [], 'shots': {}, 'tracks': []}
    fails = probe['fails']

    def chk(cond, msg, detail=None):
        if not cond:
            fails.append(msg + ((' :: ' + json.dumps(detail, ensure_ascii=False)[:400]) if detail is not None else ''))

    def rec(tag, i, t0):
        sp = i.get('spawn') or {}
        spx = [round(sp['x'], 3), round(sp['z'], 3)] if ('x' in sp and 'z' in sp) else None
        probe['steps'].append({'tag': tag, 'zone': i.get('zoneId'), 'spawnTag': i.get('spawnTag'), 'preset': i.get('preset'),
                               'bgm': (i.get('bgm') or {}).get('current'), 'stance': i.get('stance'), 'safe': i.get('safe'),
                               'spawn': spx, 'sec': round(time.time() - t0, 2)})

    def last_transition(i):
        tr = [t for t in i.get('transitions', []) if t.get('ok')]
        return tr[-1] if tr else None

    def check_transition_common(i, zone, spawn_tag, preset, stance, safe, blocked, bgm_from, bgm_to, tag):
        tr = last_transition(i)
        chk(tr is not None and tr['to'] == zone and tr['spawnTag'] == spawn_tag, '[%s] 마지막 전환 to/spawnTag %s' % (tag, tr and (tr['to'], tr['spawnTag'])))
        chk(tr is not None and tr.get('hooks') == HOOK_ORDER, '[%s] 6단계 훅 순서 %s' % (tag, tr and tr.get('hooks')))
        chk(tr is not None and tr.get('fadeOutMs') == 240 and tr.get('fadeInMs') == 320, '[%s] 페이드 240/320ms %s' % (tag, tr and (tr.get('fadeOutMs'), tr.get('fadeInMs'))))
        chk(tr is not None and tr['bgm'] and tr['bgm']['track'] == bgm_to and tr['bgm']['prevTrack'] == bgm_from and tr['bgm'].get('crossfadeMs') == 1400,
            '[%s] BGM %s→%s · crossfade 1400 %s' % (tag, bgm_from, bgm_to, tr and tr.get('bgm')))
        chk(i['zoneId'] == zone and i['spawnTag'] == spawn_tag, '[%s] zone/spawnTag %s/%s' % (tag, i['zoneId'], i['spawnTag']))
        chk(i['preset'] == preset, '[%s] 프리셋 %s != %s' % (tag, i['preset'], preset))
        chk(i['stance'] == stance and i['peace'] == (stance == 'upright'), '[%s] 자세 %s/%s' % (tag, i['stance'], i['peace']))
        chk(i['safe'] is safe and i['monstersBlocked'] is blocked and i['attackBlocked'] is blocked, '[%s] 안전지대 %s %s/%s' % (tag, i['safe'], i['monstersBlocked'], i['attackBlocked']))
        chk(i['bgm']['current'] == bgm_to, '[%s] BGM 현재 %s != %s' % (tag, i['bgm']['current'], bgm_to))
        rt = i.get('router') or {}
        chk(rt.get('zoneId') == zone and rt.get('spawnTag') == spawn_tag, '[%s] router 상태 불일치 %s %s' % (tag, rt.get('zoneId'), rt.get('spawnTag')))
        chk(rt.get('flags', {}).get('safe') == safe and rt.get('flags', {}).get('stance') == stance, '[%s] router flags %s' % (tag, rt.get('flags')))

    def check_spawn(i, x, z, yaw=None, tag=''):
        sp = i.get('spawn') or {}
        chk(near(sp.get('x', 1e9), x, 1e-4) and near(sp.get('z', 1e9), z, 1e-4), '[%s] 스폰 좌표 (%s,%s) != (%s,%s)' % (tag, sp.get('x'), sp.get('z'), x, z), sp)
        if yaw is not None:
            chk(near(sp.get('yaw', 1e9), yaw, 1e-4), '[%s] 스폰 yaw %s != %s' % (tag, sp.get('yaw'), yaw))

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': VW, 'height': VH}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console.error:' + m.text[:220]) if m.type == 'error' else None)
        pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-90:] + ' ' + str(r.failure)))

        # ── A. 부팅 — 고향 마을 ───────────────────────────────────────────────
        t0 = time.time()
        pg.goto(base + '/act1-world-demo.html' + QUERY, wait_until='domcontentloaded', timeout=90000)
        pg.wait_for_function('() => window.__WD && window.__WD.ready === true', timeout=240000, polling=200)
        i = info(pg)
        rec('boot', i, t0)
        probe['bootSec'] = round(time.time() - t0, 2)
        chk(i['zoneId'] == 'village' and i['spawnTag'] == 'default', 'A 부팅 존', (i['zoneId'], i['spawnTag']))
        check_transition_common(i, 'village', 'default', 'square', 'upright', True, True, 'village', 'village', 'A boot')
        check_spawn(i, 0.0, 4.2, 3.141592653589793, 'A boot')
        chk((i['safeArea'] or {}).get('type') == 'palisade' and (i['safeArea'] or {}).get('gates') == 4, 'A 목책 안전지대(문 4곳)', i.get('safeArea'))
        chk(i['stage'] == 'village' and i['scenes']['village']['built'] and not i['scenes']['village']['error'], 'A 마을 씬 built', i['scenes']['village'].get('error'))
        chk(i['scenes']['village']['module'].endswith('act1_hometown_darkengine.js') and i['scenes']['village']['api'] == 'createHometown3D', 'A 마을 씬 모듈', i['scenes']['village'].get('module'))
        pg.wait_for_function('() => window.__WD.scenes.village.ready === true', timeout=180000, polling=200)
        pg.evaluate('() => window.__WD.step(8)')
        i = info(pg)
        chk(i['scenes']['village']['ready'] is True and not i['scenes']['village']['error'], 'A 마을 씬 ready', i['scenes']['village'].get('error'))
        vst = i['scenes']['village'].get('stats') or {}
        chk((vst.get('meshes') or 0) > 100 and (vst.get('buildings') or 0) >= 8 and i['scenes']['village'].get('trees') == 'arden-kit', 'A 마을 씬 통계', {k: vst.get(k) for k in ('meshes', 'buildings', 'trees', 'treeSource')})
        chk(i['scenes']['village'].get('glb') is not None, 'A 마을 GLB 상태 없음')
        chk(i['frames'] >= 9, 'A 프레임 렌더', i['frames'])

        # ── H. HUD — 마을 ──
        hud = pg.evaluate(HUD_BOXES_JS)
        probe['hud_village'] = hud
        chk(all(hud['inside']), 'H 마을 HUD 화면 이탈', hud['inside'])
        chk(hud['overlap']['cardBadges'] == 0 and hud['overlap']['cardLog'] == 0 and hud['overlap']['logNav'] == 0 and hud['overlap']['badgesNav'] == 0, 'H 마을 HUD 겹침', hud['overlap'])
        chk(hud['zoneName'] == '작은 고향 마을' and '목책' in hud['zoneSub'], 'H 마을 존 카드', (hud['zoneName'], hud['zoneSub']))
        chk('createHometown3D' in hud['scene'] and 'preset square' in hud['scene'], 'H 마을 씬 라벨', hud['scene'])
        chk('village' in hud['badges']['bgm'] and '작은 고향 마을' in hud['badges']['bgm'], 'H BGM 배지', hud['badges']['bgm'])
        chk(hud['badges']['stance'] == '직립 대기' and '평화 구역' in hud['badges']['stanceSub'], 'H 자세 배지', hud['badges'])
        chk(hud['badges']['safe'] == '안전지대' and '몬스터 차단 ON' in hud['badges']['safeSub'] and '공격 차단 ON' in hud['badges']['safeSub'], 'H 안전지대 배지', hud['badges'])
        chk('default' in hud['badges']['spawnTag'] and 'x 0.00' in hud['badges']['spawnPos'] and 'z 4.20' in hud['badges']['spawnPos'] and 'yaw 180' in hud['badges']['spawnPos'], 'H 스폰 배지', hud['badges'])
        chk(hud['stagesOn'] == ['wdStage-village'] and hud['canvases']['village'] == 1, 'H 마을 무대/캔버스', (hud['stagesOn'], hud['canvases']))
        nav_tos = sorted([b['to'] for b in hud['navBtns'] if b['to']])
        chk(nav_tos == ['east_field', 'inn'], 'H 마을 링크 버튼(여관·사냥터)', hud['navBtns'])
        chk(hud['fadeOpacity'] < 0.01, 'A 도착 후 페이드 0', hud['fadeOpacity'])
        chk(len(hud['logLines']) >= 1 and 'village' in hud['logLines'][0], 'H 전환 기록', hud['logLines'])
        pg.screenshot(path=os.path.join(DOWNLOADS, 'world-demo-village.png'), timeout=120000)
        probe['shots']['village'] = os.path.join(DOWNLOADS, 'world-demo-village.png')

        # ── B. 마을 → 여관 (링크 to_inn · fromVillage) ────────────────────────
        start_fade_probe(pg)
        t0 = time.time()
        go(pg, 'inn', 'fromVillage', 'to_inn')
        i = info(pg)
        rec('inn', i, t0)
        fade = stop_fade_probe(pg)
        probe['fade_inn'] = fade
        chk(fade['max'] >= 0.95, 'B 페이드 오버레이 실관측 최대 < 0.95', fade)
        check_transition_common(i, 'inn', 'fromVillage', 'overview', 'upright', True, True, 'village', 'inn', 'B inn')
        check_spawn(i, 1.40, 3.50, 3.141592653589793, 'B inn')
        chk((i['safeArea'] or {}).get('type') == 'interior', 'B 실내 안전지대', i.get('safeArea'))
        chk(i['scenes']['inn']['built'] and not i['scenes']['inn']['error'] and i['scenes']['inn']['module'].endswith('act1_inn_interior_darkengine.js') and i['scenes']['inn']['api'] == 'createDarkEngineInnInterior', 'B 여관 씬 모듈', i['scenes']['inn'].get('error'))
        ist = i['scenes']['inn'].get('stats') or {}
        chk((ist.get('meshes') or 0) > 20 and (ist.get('triangles') or 0) > 1000, 'B 여관 씬 통계', {k: ist.get(k) for k in ('meshes', 'triangles')})
        pg.evaluate('() => window.__WD.step(2)')
        hud = pg.evaluate(HUD_BOXES_JS)
        probe['hud_inn'] = hud
        chk(hud['stagesOn'] == ['wdStage-interior'] and hud['canvases']['interior'] == 1, 'B 실내 무대 전환', (hud['stagesOn'], hud['canvases']))
        chk(hud['zoneName'] == '여관 「잿빛 멧돼지」' and 'createDarkEngineInnInterior' in hud['scene'], 'B 여관 존 카드', (hud['zoneName'], hud['scene']))
        chk('inn' in hud['badges']['bgm'] and hud['badges']['stance'] == '직립 대기' and hud['badges']['safe'] == '안전지대', 'B 여관 배지', hud['badges'])
        chk([b['to'] for b in hud['navBtns'] if b['to']] == ['village'] and hud['navBtns'][0]['spawn'] == 'fromInn', 'B 여관 링크(마을·fromInn)', hud['navBtns'])
        chk(all(hud['inside']) and hud['overlap']['cardBadges'] == 0, 'B 여관 HUD 레이아웃', (hud['inside'], hud['overlap']))
        pg.screenshot(path=os.path.join(DOWNLOADS, 'world-demo-inn.png'), timeout=120000)
        probe['shots']['inn'] = os.path.join(DOWNLOADS, 'world-demo-inn.png')

        # ── C. 여관 → 마을(fromInn) → 동쪽 사냥터(fromVillage) ────────────────
        t0 = time.time()
        go(pg, 'village', 'fromInn', 'inn_door')
        i = info(pg)
        rec('village<inn', i, t0)
        check_transition_common(i, 'village', 'fromInn', 'square', 'upright', True, True, 'inn', 'village', 'C village(fromInn)')
        check_spawn(i, -4.85, -4.97, 0.7254, 'C village(fromInn)')

        start_fade_probe(pg)
        t0 = time.time()
        go(pg, 'east_field', 'fromVillage', 'to_east_field')
        i = info(pg)
        rec('east_field', i, t0)
        fade = stop_fade_probe(pg)
        probe['fade_east'] = fade
        chk(fade['max'] >= 0.95, 'C 페이드 실관측 < 0.95', fade)
        check_transition_common(i, 'east_field', 'fromVillage', 'meadow', 'combat', False, False, 'village', 'field', 'C east_field')
        check_spawn(i, 4.2, 1.5, 1.5707963267948966, 'C east_field')
        sa = i.get('safeArea') or {}
        chk(sa.get('type') == 'field' and sa.get('safeLineX') == 5.0 and len(sa.get('camps') or []) == 1, 'C 사냥터 안전선/야영지', sa)
        chk(i['scenes']['east_field']['built'] and i['scenes']['east_field']['module'].endswith('act1_east_field_darkengine.js') and i['scenes']['east_field']['api'] == 'createEastFieldScene', 'C 사냥터 씬 모듈', i['scenes']['east_field'].get('error'))
        pg.wait_for_function('() => window.__WD.scenes.east_field.ready === true', timeout=180000, polling=200)
        pg.evaluate('() => window.__WD.step(8)')
        i = info(pg)
        est = i['scenes']['east_field'].get('stats') or {}
        chk((est.get('meshes') or 0) > 50, 'C 사냥터 씬 통계', {k: est.get(k) for k in ('meshes', 'lights', 'trees')})
        hud = pg.evaluate(HUD_BOXES_JS)
        probe['hud_east'] = hud
        chk(hud['stagesOn'] == ['wdStage-east-field'] and hud['canvases']['east'] == 1, 'C 사냥터 무대', (hud['stagesOn'], hud['canvases']))
        chk(hud['zoneName'] == '동쪽 초보 사냥터' and 'createEastFieldScene' in hud['scene'] and 'preset meadow' in hud['scene'], 'C 사냥터 존 카드', (hud['zoneName'], hud['scene']))
        chk(hud['badges']['stance'] == '전투 자세' and hud['badges']['safe'] == '위험 구역' and '몬스터 차단 OFF' in hud['badges']['safeSub'] and '안전선 x≤5' in hud['badges']['safeSub'], 'C 사냥터 배지', hud['badges'])
        chk('field' in hud['badges']['bgm'] and '초보 사냥터' in hud['badges']['bgm'], 'C field BGM 배지', hud['badges']['bgm'])
        east_nav = sorted([b['to'] for b in hud['navBtns'] if b['to']])
        chk(east_nav == ['dungeon_crypt', 'dungeon_ore', 'dungeon_wolf', 'village'], 'C 사냥터 링크 버튼', hud['navBtns'])
        chk(any(b['portal'] == 'return' for b in hud['navBtns']), 'C 사냥터 귀환 포탈 버튼', hud['navBtns'])
        chk(all(hud['inside']) and hud['overlap']['cardBadges'] == 0 and hud['overlap']['logNav'] == 0, 'C 사냥터 HUD 레이아웃', (hud['inside'], hud['overlap']))
        pg.screenshot(path=os.path.join(DOWNLOADS, 'world-demo-east-field.png'), timeout=120000)
        probe['shots']['east_field'] = os.path.join(DOWNLOADS, 'world-demo-east-field.png')

        # ── D. 사냥터 → 던전 3종 ──────────────────────────────────────────────
        start_fade_probe(pg)
        t0 = time.time()
        go(pg, 'dungeon_wolf', 'fromField', 'cave_wolf')
        i = info(pg)
        rec('dungeon_wolf', i, t0)
        fade = stop_fade_probe(pg)
        probe['fade_dungeon'] = fade
        chk(fade['max'] >= 0.95, 'D 던전 페이드 실관측 < 0.95', fade)
        check_transition_common(i, 'dungeon_wolf', 'fromField', 'rest', 'combat', False, False, 'field', 'dungeon1', 'D dungeon_wolf')
        check_spawn(i, 0.2, 12.5, 3.141592653589793, 'D dungeon_wolf')
        dwp = i['scenes']['dungeon_wolf']
        chk(dwp['built'] and dwp['module'].endswith('act1_dungeons_darkengine.js') and dwp['api'] == 'createDungeonScene' and dwp['dungeonId'] == 'wolf_den', 'D 늑대 굴 씬 모듈', dwp.get('error'))
        dwst = dwp.get('stats') or {}
        chk((dwst.get('meshes') or 0) > 50 and (dwst.get('triangles') or 0) > 1000, 'D 늑대 굴 씬 통계', {k: dwst.get(k) for k in ('meshes', 'triangles')})
        try:
            pg.wait_for_function('() => window.__WD.scenes.dungeon_wolf.glb !== null', timeout=90000, polling=200)
        except Exception:
            pass
        pg.evaluate('() => window.__WD.step(10)')
        i = info(pg)
        probe['glb'] = {k: v.get('glb') for k, v in i['scenes'].items() if k.startswith('dungeon_')}
        probe['glb_wolf_stats'] = {k: (i['scenes']['dungeon_wolf'].get('stats') or {}).get(k) for k in ('glbLoaded', 'glbActors', 'glbDone')}
        probe['glb_wolf_error'] = i['scenes']['dungeon_wolf'].get('glbError')
        chk(probe['glb'].get('dungeon_wolf') is not None, 'D 늑대 굴 GLB 상태(loadGlbs) 미완료', probe['glb'])
        chk(not probe['glb_wolf_error'], 'D 늑대 굴 GLB 오류', probe['glb_wolf_error'])
        hud = pg.evaluate(HUD_BOXES_JS)
        probe['hud_dungeon'] = hud
        chk(hud['stagesOn'] == ['wdStage-interior'] and hud['canvases']['interior'] == 1, 'D 던전 무대', (hud['stagesOn'], hud['canvases']))
        chk(hud['zoneName'] == '버려진 늑대 굴' and 'createDungeonScene' in hud['scene'] and 'preset rest' in hud['scene'], 'D 던전 존 카드', (hud['zoneName'], hud['scene']))
        chk('dungeon1' in hud['badges']['bgm'], 'D dungeon1 BGM 배지', hud['badges']['bgm'])
        dnav = [b for b in hud['navBtns']]
        chk(any(b['to'] == 'east_field' and b['spawn'] == 'fromDungeon_wolf' and b['via'] == 'dungeon_exit' for b in dnav) and any(b['portal'] == 'return' for b in dnav), 'D 던전 링크/귀환 포탈 버튼', dnav)
        chk(all(hud['inside']) and hud['overlap']['cardBadges'] == 0, 'D 던전 HUD 레이아웃', (hud['inside'], hud['overlap']))
        pg.screenshot(path=os.path.join(DOWNLOADS, 'world-demo-dungeon.png'), timeout=120000)
        probe['shots']['dungeon'] = os.path.join(DOWNLOADS, 'world-demo-dungeon.png')

        # 늑대 굴 → 사냥터(fromDungeon_wolf: 62, −20.2 · pinehill)
        t0 = time.time()
        go(pg, 'east_field', 'fromDungeon_wolf', 'dungeon_exit')
        i = info(pg)
        rec('east<wolf', i, t0)
        check_transition_common(i, 'east_field', 'fromDungeon_wolf', 'pinehill', 'combat', False, False, 'dungeon1', 'field', 'D east(fromDungeon_wolf)')
        check_spawn(i, 62.0, -20.2, 0.0, 'D east(fromDungeon_wolf)')

        # 광맥 굴 — dungeon2 · junction
        t0 = time.time()
        go(pg, 'dungeon_ore', 'fromField', 'cave_ore')
        i = info(pg)
        rec('dungeon_ore', i, t0)
        check_transition_common(i, 'dungeon_ore', 'fromField', 'junction', 'combat', False, False, 'field', 'dungeon2', 'D dungeon_ore')
        check_spawn(i, 0.4, 12.6, 3.141592653589793, 'D dungeon_ore')
        chk(i['scenes']['dungeon_ore']['built'] and i['scenes']['dungeon_ore']['dungeonId'] == 'ore_vein', 'D 광맥 굴 씬', i['scenes']['dungeon_ore'].get('error'))
        t0 = time.time()
        go(pg, 'east_field', 'fromDungeon_ore', 'dungeon_exit')
        i = info(pg)
        rec('east<ore', i, t0)
        check_transition_common(i, 'east_field', 'fromDungeon_ore', 'watchtower', 'combat', False, False, 'dungeon2', 'field', 'D east(fromDungeon_ore)')
        check_spawn(i, 98.0, -18.2, 0.0, 'D east(fromDungeon_ore)')

        # 지하 묘지 — dungeon3 · nave
        t0 = time.time()
        go(pg, 'dungeon_crypt', 'fromField', 'cave_crypt')
        i = info(pg)
        rec('dungeon_crypt', i, t0)
        check_transition_common(i, 'dungeon_crypt', 'fromField', 'nave', 'combat', False, False, 'field', 'dungeon3', 'D dungeon_crypt')
        check_spawn(i, 0.2, 12.2, 3.141592653589793, 'D dungeon_crypt')
        chk(i['scenes']['dungeon_crypt']['built'] and i['scenes']['dungeon_crypt']['dungeonId'] == 'forgotten_crypt', 'D 지하 묘지 씬', i['scenes']['dungeon_crypt'].get('error'))
        pg.evaluate('() => window.__WD.step(4)')
        pg.screenshot(path=os.path.join(WORK, 'world-demo-dungeon-crypt.png'), timeout=120000)
        t0 = time.time()
        go(pg, 'east_field', 'fromDungeon_crypt', 'dungeon_exit')
        i = info(pg)
        rec('east<crypt', i, t0)
        check_transition_common(i, 'east_field', 'fromDungeon_crypt', 'watchtower', 'combat', False, False, 'dungeon3', 'field', 'D east(fromDungeon_crypt)')
        check_spawn(i, 128.0, -16.2, 0.0, 'D east(fromDungeon_crypt)')

        # ── E. 마을 귀환 포탈 — 사냥터 반환 포탈 상태기계 → village(town_portal_return) ──
        t0 = time.time()
        r = pg.evaluate('() => window.__WD.returnToTown()')
        probe['east_return_res'] = r
        chk(bool(r and r.get('ok')), 'E 사냥터 반환 포탈 진입 실패', r)
        pg.wait_for_function('(s) => window.__WD.settledSeq > s && window.__WD.busy === false', arg=i['seq'], timeout=240000, polling=150)
        i = info(pg)
        rec('village<portal', i, t0)
        check_transition_common(i, 'village', 'town_portal_return', 'square', 'upright', True, True, 'field', 'village', 'E village(town_portal_return)')
        check_spawn(i, 0.0, 4.2, 3.141592653589793, 'E village(town_portal_return)')
        chk(i['scenes']['east_field']['onReturnToVillage'] >= 1, 'E 사냥터 onReturnToVillage 콜백', i['scenes']['east_field']['onReturnToVillage'])
        vr = (i.get('router') or {}).get('villageReturn') or {}
        chk(vr.get('fromZoneId') == 'east_field', 'E villageReturn.fromZoneId', vr)
        hud = pg.evaluate(HUD_BOXES_JS)
        probe['hud_village_return'] = hud
        chk(any(b['portal'] == 'reenter' for b in hud['navBtns']), 'E 마을 재진입 버튼', hud['navBtns'])
        chk('town_portal_return' in hud['badges']['spawnTag'], 'E town_portal_return 배지', hud['badges']['spawnTag'])

        # 재진입 — router.reenterLastZone() → east_field portal_return (기억 앵커 128, −16.2)
        t0 = time.time()
        r = pg.evaluate('() => window.__WD.reenter()')
        chk(bool(r and r.get('ok')), 'E reenterLastZone 실패', r)
        pg.wait_for_function('(s) => window.__WD.settledSeq > s && window.__WD.busy === false', arg=i['seq'], timeout=240000, polling=150)
        i = info(pg)
        rec('east<portal_return', i, t0)
        check_transition_common(i, 'east_field', 'portal_return', 'drops', 'combat', False, False, 'village', 'field', 'E east(portal_return)')
        check_spawn(i, 128.0, -16.2, 0.0, 'E east(portal_return)')
        chk((i.get('spawn') or {}).get('remembered') is True, 'E portal_return remembered:true', i.get('spawn'))
        chk((i.get('router') or {}).get('returnAnchor', {}).get('zoneId') == 'east_field', 'E returnAnchor 기록', (i.get('router') or {}).get('returnAnchor'))

        # ── F. 던전 귀환 포탈 — 늑대 굴 보스 격파 → 포탈 → 마을 → 재진입(portal_return) ──
        t0 = time.time()
        go(pg, 'dungeon_wolf', 'fromField', 'cave_wolf')
        i = info(pg)
        rec('dungeon_wolf#2', i, t0)
        t0 = time.time()
        r = pg.evaluate('() => window.__WD.returnToTown()')
        probe['dungeon_return_res'] = r
        chk(bool(r and r.get('ok')) and r.get('portalId') == 'wolfDenPortal' and r.get('bossDefeated') is True, 'F 던전 귀환 포탈 실패', r)
        pg.wait_for_function('(s) => window.__WD.settledSeq > s && window.__WD.busy === false', arg=i['seq'], timeout=240000, polling=150)
        i = info(pg)
        rec('village<dungeon', i, t0)
        check_transition_common(i, 'village', 'town_portal_return', 'square', 'upright', True, True, 'dungeon1', 'village', 'F village(town_portal_return)')
        dwp = i['scenes']['dungeon_wolf']
        chk(dwp.get('bossDefeated') is True and dwp.get('portalActive') is True and dwp.get('returnCount') == 1, 'F 던전 보스 격파·포탈 개방·반환 1회', {k: dwp.get(k) for k in ('bossDefeated', 'portalActive', 'returnCount')})
        vr = (i.get('router') or {}).get('villageReturn') or {}
        chk(vr.get('fromZoneId') == 'dungeon_wolf' and vr.get('portalId') == 'wolfDenPortal', 'F villageReturn(던전)', vr)

        t0 = time.time()
        pg.evaluate('() => window.__WD.reenter()')
        pg.wait_for_function('(s) => window.__WD.settledSeq > s && window.__WD.busy === false', arg=i['seq'], timeout=240000, polling=150)
        i = info(pg)
        rec('dungeon<portal_return', i, t0)
        check_transition_common(i, 'dungeon_wolf', 'portal_return', 'boss', 'combat', False, False, 'village', 'dungeon1', 'F dungeon_wolf(portal_return)')
        check_spawn(i, 0.2, 12.5, 3.141592653589793, 'F dungeon_wolf(portal_return)')
        chk((i.get('spawn') or {}).get('remembered') is True, 'F portal_return remembered:true', i.get('spawn'))

        # ── G. BGM 8곡 — village-night(밤) · boss(보스전) ──────────────────────
        t0 = time.time()
        go(pg, 'village', 'default', 'to_cabin_gate_qa')
        i = info(pg)
        rec('village#2', i, t0)
        r = pg.evaluate('() => window.__WD.setTime("night")')
        i = info(pg)
        chk(bool(r and r.get('ok')) and r.get('track') == 'village-night' and i['bgm']['current'] == 'village-night', 'G 밤 BGM village-night', (r, i['bgm']['current']))
        r = pg.evaluate('() => window.__WD.setTime("day")')
        i = info(pg)
        chk(bool(r and r.get('ok')) and i['bgm']['current'] == 'village', 'G 낮 BGM village 복귀', (r, i['bgm']['current']))
        go(pg, 'dungeon_wolf', 'fromField', 'cave_wolf')
        i = info(pg)
        rec('dungeon_wolf#3', i, t0)
        r = pg.evaluate('() => window.__WD.setBoss(true)')
        i = info(pg)
        chk(bool(r and r.get('ok')) and r.get('track') == 'boss' and i['bgm']['current'] == 'boss', 'G 보스전 BGM boss', (r, i['bgm']['current']))
        r = pg.evaluate('() => window.__WD.setBoss(false)')
        i = info(pg)
        chk(bool(r and r.get('ok')) and i['bgm']['current'] == 'dungeon1', 'G 보스전 해제 → dungeon1', (r, i['bgm']['current']))

        tracks = [c['to'] for c in i['bgm']['changes']]
        probe['tracks'] = tracks
        probe['tracks_unique'] = sorted(set(tracks), key=lambda x: TRACKS8.index(x) if x in TRACKS8 else 99)
        chk(all(t in tracks for t in TRACKS8), 'G BGM 8곡 전부 실현', {'missing': [t for t in TRACKS8 if t not in tracks], 'seen': probe['tracks_unique']})
        trans_cf = [c for c in i['bgm']['changes'] if c['reason'] == 'transition']
        probe['bgm_transition_crossfade'] = sorted(set(c['crossfadeMs'] for c in trans_cf))
        chk(all(c['crossfadeMs'] == 1400 for c in trans_cf), 'G 전환 BGM 크로스페이드 1400ms', probe['bgm_transition_crossfade'])
        chk(i['bgm']['playing'] is True and i['bgm']['blocked'] == 0, 'G BGM 실제 재생(autoplay 허용 QA)', {k: i['bgm'].get(k) for k in ('playing', 'blocked', 'needsGesture')})

        # ── H. HUD — 전환 기록·페이드 이벤트·프리셋 전환 훅 ──
        fe = i['fadeEvents']
        probe['fade_durations'] = sorted(set((e['phase'], e['durationMs']) for e in fe))
        chk(all(e['durationMs'] == (240 if e['phase'] == 'fade_out' else 320) for e in fe), 'H fadeEvents 240/320', probe['fade_durations'])
        ok_tr_total = i.get('transitionTotal', 0) - i.get('rejectCount', 0)
        probe['fade_counts'] = [i.get('fadeOutCount'), i.get('fadeInCount'), ok_tr_total]
        chk(i.get('fadeOutCount') == ok_tr_total and i.get('fadeInCount') == ok_tr_total, 'H fade_out/in 수 = 전환 수', probe['fade_counts'])
        try:
            pg.wait_for_function("() => (parseFloat(getComputedStyle(document.getElementById('wdFade')).opacity) || 0) < 0.01", timeout=5000, polling=50)
        except Exception:
            pass
        hud_final = pg.evaluate(HUD_BOXES_JS)
        probe['hud_final'] = {'zoneName': hud_final['zoneName'], 'badges': hud_final['badges'], 'navBtns': hud_final['navBtns'], 'stagesOn': hud_final['stagesOn'], 'logLines': hud_final['logLines'], 'inside': hud_final['inside'], 'overlap': hud_final['overlap'], 'fadeOpacity': hud_final['fadeOpacity']}
        chk(all(hud_final['inside']), 'H 최종 HUD 화면 이탈', hud_final['inside'])
        chk(hud_final['fadeOpacity'] < 0.01, 'H 최종 페이드 0', hud_final['fadeOpacity'])
        # 모든 전환 기록의 훅 순서
        all_tr = [t for t in i['transitions'] if t.get('ok')]
        chk(all(t.get('hooks') == HOOK_ORDER for t in all_tr), 'H 전체 전환 훅 순서', [t.get('hooks') for t in all_tr if t.get('hooks') != HOOK_ORDER][:2])
        # 거부(방어) — 잘못된 존은 거부되고 상태 유지
        rej = pg.evaluate('() => window.__WD.go("nowhere_zone", "default", { via: "qa" })')
        chk(bool(rej) and rej.get('ok') is False and rej.get('reason') == 'unknown_zone', 'H 알 수 없는 존 거부', rej)
        i2 = info(pg)
        chk(i2['zoneId'] == 'dungeon_wolf' and i2['busy'] is False, 'H 거부 후 상태 유지', (i2['zoneId'], i2['busy']))

        # ── I. 오류 0 ──
        chk(i2['errors'] == [], 'I __WD.errors', i2['errors'][:5])
        chk(i2['windowErrors'] == [], 'I __WD.windowErrors', i2['windowErrors'][:5])
        chk(errs == [], 'I 페이지 오류/콘솔 error/실패 요청', errs[:6])
        probe['page_errors'] = errs[:12]

        # ── 캡처 파일 확인 ──
        for k, p in probe['shots'].items():
            chk(os.path.exists(p) and os.path.getsize(p) > 40000, '캡처 파일 %s' % k, p if os.path.exists(p) else 'missing')
            if os.path.exists(p):
                probe['shots'][k] = {'path': p, 'bytes': os.path.getsize(p)}

        probe['transitions'] = [{'seq': t.get('seq'), 'from': t.get('from'), 'to': t.get('to'), 'spawnTag': t.get('spawnTag'), 'via': t.get('via'), 'bgm': (t.get('bgm') or {}).get('track'), 'stance': t.get('stance'), 'safe': t.get('safe'), 'hooks': len(t.get('hooks') or [])} for t in all_tr]
        probe['scenes'] = {k: {'built': v.get('built'), 'ready': v.get('ready'), 'error': v.get('error'), 'preset': v.get('preset'), 'buildMs': v.get('buildMs')} for k, v in i2['scenes'].items()}
        probe['bgm_changes'] = [(c['to'], c['reason']) for c in i2['bgm']['changes']]
        ctx.close()
        br.close()
    srv.shutdown()

    with open(os.path.join(WORK, 'act1_world_demo_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)

    print('shots:', json.dumps(probe['shots'], ensure_ascii=False))
    print('steps:', len(probe['steps']), '| tracks:', probe.get('tracks_unique'))
    print('glb:', json.dumps(probe.get('glb'), ensure_ascii=False))
    if fails:
        print('❌ WORLD DEMO QA FAIL %d건' % len(fails))
        for x in fails:
            print('  -', x)
        raise SystemExit(1)
    print('✅ WORLD DEMO QA PASS — 7개 존(village↔inn↔east_field↔dungeon 3종 + town_portal_return) 실제 3D 전환 · BGM 8곡 · 오류 0')


if __name__ == '__main__':
    main()
