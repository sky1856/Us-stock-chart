#!/usr/bin/env python3
"""1막 마지막 배선 검수 — 광장 성소 초코여신 .glb(3파츠) · AUTO 자동사냥 · 무기 FX · 촌장집 문구 · 슬라임 스폰 (2026-12-27).

  python3 qa/capture_act1_goddess_auto_fx.py            (medieval-guild 폴더에서 · GAF_SEGMENT 로 구간 분할)

검증 범위
  · #35 — 광장 성소 초코여신 2D 누끼 빌보드 제거 → 여신 v3 3파츠 .glb(두상+몸체+다크엔진 헤어) · act1 소스 *-sprite.png 0건
  · #26 — AUTO 자동사냥(기본 OFF · 가까운 적 추적+기본 공격 · 주력 스킬 쿨+MP≥20% 자동 · 필살기 기본 OFF 옵션 ON ·
          HP<35% 물약 자동 · 조이스틱 수동 우선 · 마을/안전지대 자동 정지)
  · #24/#28 — glb_toolkit v2.4 attachWeaponFX() 본편 무기 소켓(DEF-hand.R) 실연결 (등급별 영웅~신화 ON · 5속성 · setBoost)
  · 보너스 — 촌장집 안 「촌장님과 대화하기」/ 문 앞 「마을로 나가기」 · 동쪽 사냥터 슬라임 스폰-스킬버튼 겹침 확인

구간: GAF_SEGMENT = goddess | auto | mobile · 비우면 전체
산출(→ /workspace/downloads):
  act1-goddess-glb-live.png    광장 성소 여신 초코 .glb 실화면
  act1-auto-hunt-live.png      AUTO ON 자동사냥(기본 공격 + 주력 스킬 자동 시전)
  act1-weapon-fx-live.png      유니크(서약의 은빛 대검 · 신성) 무기 FX
  act1-weapon-fx-epic-live.png 영웅(전쟁 망치 · 신성) 무기 FX
"""
import functools, http.server, json, os, re, socketserver, threading, time
os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
DOWNLOADS = os.environ.get('GAF_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('GAF_PROBE', '/workspace/work/act1_goddess_auto_fx_probe.json')
SEG = os.environ.get('GAF_SEGMENT', '')
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MG = os.path.join(ROOT, 'medieval-guild')


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server(root):
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


RESULTS = []
def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:600]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:300], flush=True)


def source_scan():
    """act1 소스 전체에서 2D 누끼 캐릭터 잔재 0건 — *-sprite.png / billboard / 누끼."""
    files = ['act1.html']
    sd = os.path.join(MG, 'src', 'act1')
    for fn in sorted(os.listdir(sd)):
        if fn.endswith('.js') or fn.endswith('.css'):
            files.append(os.path.join('src', 'act1', fn))
    pat = re.compile(r'-sprite\.png|sprite\.png|billboard|누끼', re.I)
    hits = []
    for rel in files:
        p = os.path.join(MG, rel)
        if not os.path.exists(p): continue
        with open(p, encoding='utf-8', errors='ignore') as fh:
            for i, line in enumerate(fh, 1):
                if pat.search(line):
                    hits.append('%s:%d: %s' % (rel, i, line.strip()[:120]))
    add('source-act1-2d-cutout-remnants-zero', len(hits) == 0, 'act1 소스 %d개 파일 · *-sprite.png/billboard/누끼 잔재 %d건 %s' % (len(files), len(hits), hits[:4]))
    # 여신 성소 사당이 실제 3파츠 .glb 정본을 가리키는지
    cfg = open(os.path.join(MG, 'src', 'act1', 'act1_config.js'), encoding='utf-8').read()
    ok = ('goddess-choco-v3-head-sf3d.glb' in cfg and 'goddess-choco-v3-body-sf3d.glb' in cfg and 'spriteTex' not in cfg)
    add('source-goddess-config-3part-glb', ok, 'ACT1.GODDESS parts = head/body sf3d .glb · spriteTex 제거')


def on_console(errs, m):
    if m.type != 'error':
        return
    if "GLTFLoader: Couldn't load texture blob" in m.text:
        return
    errs.append('console:' + m.text[:240])


def boot_desktop(pg, base, cls='warrior', gender='m', name='아셀'):
    pg.goto(base + '/act1.html?class=%s&gender=%s&name=%s&a1time=day' % (cls, gender, name), wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=150000, polling=300)
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=90000, polling=300)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=20000)
    pg.wait_for_timeout(300)
    # 참나무 상자 → 회상 시네마 Skip → 유품 수령
    pg.evaluate("() => { const p = window.A1.player; p.x = -0.15; p.z = -0.3; p.yaw = Math.PI; }")
    pg.wait_for_timeout(350)
    pg.evaluate("() => window.A1.interactNow()")
    try:
        pg.wait_for_function("() => { const o = document.getElementById('a1FlashVideo'); return !!o && !o.classList.contains('a1-hidden') && o.classList.contains('is-on'); }", timeout=20000)
        pg.wait_for_timeout(300)
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    except Exception:
        pass
    pg.wait_for_function("() => window.A1.opening().chestCinema.phase === 'return'", timeout=30000)
    pg.wait_for_function("() => window.A1.opening().chestCinema.active === false", timeout=20000)
    pg.wait_for_timeout(300)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_function("() => !document.getElementById('a1ItemPop').classList.contains('a1-hidden')", timeout=8000)
    pg.wait_for_timeout(200)
    pg.evaluate("() => document.getElementById('popOk').click()")
    pg.wait_for_function("() => window.A1.S.unlocked.attack === true", timeout=8000)
    pg.wait_for_timeout(300)
    # 문 열고 마을로
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.6; p.z = 1.45; }")
    pg.wait_for_timeout(250)
    pg.evaluate("() => window.A1.interactNow()")
    pg.wait_for_timeout(500)
    pg.evaluate("() => window.A1.setMoveVector(1, 0)")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=40000)
    pg.evaluate("() => window.A1.setMoveVector(0, 0)")
    pg.wait_for_timeout(600)
    try:
        pg.wait_for_function("() => { const v = window.Act1World && window.Act1World.villageInfo ? window.Act1World.villageInfo() : null; return !!(v && v.ready); }", timeout=150000, polling=300)
    except Exception:
        pass


def go_east(pg):
    for _ in range(80):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'east_gate' }); } catch (e) { return false; } }")
        if ok: break
        pg.wait_for_timeout(250)
    pg.wait_for_function("() => window.A1.debugState().mode === 'east'", timeout=120000, polling=300)
    pg.wait_for_function("() => window.A1.debugState().ai.mobs.filter(m => m.zone === 'east').length >= 8", timeout=30000, polling=300)
    pg.wait_for_timeout(500)


def go_village(pg):
    for _ in range(40):
        ok = pg.evaluate("() => { try { return !!window.A1.zoneTravel('village', 'fromField', { via: 'west_gate' }); } catch (e) { return false; } }")
        if ok: break
        pg.wait_for_timeout(250)
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=90000, polling=300)
    pg.wait_for_function("() => window.A1.zoneState().travel.busy === false", timeout=60000, polling=250)
    pg.wait_for_timeout(400)


# ══════════════════════════════════════════════════════════════════════════════
# ① 여신 .glb(3파츠) + ② 촌장집 문구
# ══════════════════════════════════════════════════════════════════════════════
def run_goddess_chief(pg, probe, errs):
    # 여신 v3 3파츠 조립 대기 (두상+몸체 .glb + 헤어 테이블) — 모델 정보는 WORLD.goddessInfo()
    pg.wait_for_function("() => { const g = window.Act1World.goddessInfo(); return g.glbLoaded === true && g.hair && g.hair.ribbonCount > 0; }", timeout=60000, polling=300)
    g = pg.evaluate("() => window.Act1World.goddessInfo()")
    probe['goddess'] = g
    add('goddess-3part-glb-loaded', g['glbLoaded'] and g['partsLoaded']['head'] and g['partsLoaded']['body'] and g['sprite'] is False and g['texLoaded'] is False and not g['error'] and g['errors'] == [] and g['source'] == 'glb',
        'source=%s GLB 두상/몸체=%s/%s · sprite=%s · 오류=%s' % (g['source'], g['partsLoaded']['head'], g['partsLoaded']['body'], g['sprite'], g['errors']))
    add('goddess-hair-darkengine', bool(g.get('hair')) and g['hair'].get('hasHeadTable') is True and g['hair'].get('ribbonCount', 0) > 0 and g['hair'].get('color') == 'platinum' and g['hair'].get('style') == 'long',
        '헤어=%s · 리본 %s가닥 · 두상 테이블=%s' % (json.dumps(g.get('hair'), ensure_ascii=False), g['hair'].get('ribbonCount'), g['hair'].get('hasHeadTable')))
    add('goddess-glb-scaled-grounded', abs((g.get('heightM') or 0) - 2.85) < 0.05 and abs((g.get('scale') or 0) - 1.7) < 0.35,
        '조립 스케일 x%.3f → 사당 키 %.2fm (발 y=0 접지)' % (g.get('scale') or 0, g.get('heightM') or 0))
    # 씬에 스프라이트 노드 0 · 3D 조립체 노드 존재
    nodes = pg.evaluate("""() => { const G = window.Act1World.goddess3d; let meshes = 0, spriteNames = []; const root = G.grp;
        if (root) root.traverse(o => { if (o.isMesh) meshes++; if (o.isSprite && o.visible) spriteNames.push(o.name || 'sprite'); });
        return { meshes, visibleSprites: spriteNames, figVisible: !!(G.fig && G.fig.visible), figScale: G.fig ? G.fig.scale.x : null, faceYaw: G.fig ? G.fig.rotation.y : null, hair: !!(G.hair && G.hair.group && G.hair.group.parent) }; }""")
    probe['goddess_scene'] = nodes
    add('goddess-scene-3d-mesh-no-visible-sprite', nodes['meshes'] >= 2 and len(nodes['visibleSprites']) == 0 and nodes['figVisible'] and nodes['hair'],
        '사당 씬 메시 %d · 보이는 스프라이트 %d · 조각 회전 %.2f rad · 헤어 부착=%s' % (nodes['meshes'], len(nodes['visibleSprites']), nodes['faceYaw'] or 0, nodes['hair']))

    # ── 캡처: 광장 성소 여신 .glb — 사당 앞에서 여신을 바라보는 구도 ──
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.9; p.z = 0.95; p.yaw = Math.atan2(4.0 - 2.9, 0.35 - 0.95); window.A1.setCamView(1); window.A1.setCamYaw(Math.atan2(2.9 - 4.0, 0.95 - 0.35)); window.A1.setCamDist(8.5); window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    # 사당 반경 4m 진입 → 13.5초 강림 시네마 자동 1회(필요 시 Skip) → 《여신의 등불》 팝업 닫기
    try:
        pg.wait_for_function("() => window.A1.goddessShrine().active === true", timeout=8000, polling=100)
        pg.wait_for_timeout(500)
        pg.evaluate("() => document.getElementById('a1FlashVideoSkip').click()")
    except Exception:
        pass
    pg.wait_for_function("() => window.A1.goddessShrine().active === false", timeout=15000, polling=100)
    pg.wait_for_timeout(500)
    if pg.evaluate("() => !!(window.A1.relicState && window.A1.relicState().open)"):
        pg.evaluate("() => window.A1.closeRelicNow()")
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const p = window.A1.player; p.x = 2.5; p.z = 1.4; p.yaw = Math.atan2(4.0 - 2.5, 0.35 - 1.4); window.A1.setCamView(1); window.A1.setCamYaw(-0.62); window.A1.setCamDist(8.0); window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(1800)
    pg.evaluate("() => { window.A1.forceVillageRender && window.A1.forceVillageRender(); }")
    pg.wait_for_timeout(800)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-goddess-glb-live.png'), timeout=120000)
    shot = pg.evaluate("""() => { const s = window.A1.debugState(); const p = s.playerPos; const g = window.Act1World.goddessInfo();
        return { mode: s.mode, pos: p, dG: Math.round(Math.hypot(p.x - g.x, p.z - g.z) * 100) / 100, glb: g.glbLoaded, hair: g.hair && g.hair.ribbonCount, prompt: document.getElementById('a1Prompt').textContent.replace(/\\s+/g, ' ').trim(), tgt: s.interactTarget, lock: s.loopLock }; }""")
    probe['goddess_shot'] = shot
    add('goddess-live-shot', shot['mode'] == 'outdoor' and shot['glb'] and shot['hair'] and shot['hair'] > 0 and shot['dG'] <= g['r'] and shot['tgt'] == 'goddess' and '여신' in shot['prompt'],
        '모드=%s · 여신까지 %.2fm(반경 %.2f) · target=%s 프롬프트="%s" · lock=%s' % (shot['mode'], shot['dG'], g['r'], shot['tgt'], shot['prompt'], shot['lock']))

    # ── ② 촌장집 안 문구 — 「촌장님과 대화하기」 / 문 앞 「마을로 나가기」 ──
    pg.evaluate("() => window.A1.enterChiefNow()")
    pg.wait_for_function("() => window.A1.debugState().mode === 'chief'", timeout=30000, polling=200)
    try:
        pg.wait_for_function("() => { const c = window.A1.debugState().chief; return !!(c && c.ready === true); }", timeout=60000, polling=300)
    except Exception:
        pass
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const p = window.A1.player; p.x = 0.62; p.z = -1.2; p.yaw = Math.PI; }")
    pg.wait_for_timeout(500)
    c_near = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
    pg.evaluate("() => { const p = window.A1.player; p.x = 4.0; p.z = 1.515; p.yaw = Math.PI / 2; }")
    pg.wait_for_timeout(500)
    d_near = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
    probe['chief_prompts'] = {'chief': c_near, 'door': d_near}
    add('chief-house-indoor-prompts', c_near['tgt'] == 'chief' and '촌장님과 대화하기' in c_near['pr'] and d_near['tgt'] == 'chiefDoor' and '마을로 나가기' in d_near['pr'] and '들어가기' not in d_near['pr'].replace('마을로 나가기', ''),
        '촌장 앞 tgt=%s "%s" · 문 앞 tgt=%s "%s"' % (c_near['tgt'], c_near['pr'], d_near['tgt'], d_near['pr']))
    # 밖으로 → 촌장집 문 앞에서는 다시 「촌장집에 들어가기」
    pg.evaluate("() => window.A1.enterChiefNow()")
    pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor'", timeout=30000, polling=200)
    pg.wait_for_timeout(400)
    pg.evaluate("() => { const p = window.A1.player; const W = window.Act1Config.WORLD.chiefHouse; p.x = W.doorX + 0.9; p.z = W.doorZ + 1.4; }")
    pg.wait_for_timeout(500)
    out_near = pg.evaluate("() => ({ tgt: window.A1.debugState().interactTarget, pr: document.getElementById('a1Prompt').textContent.replace(/\\s+/g,' ').trim() })")
    probe['chief_prompts']['outside'] = out_near
    add('chief-house-outdoor-prompt', out_near['tgt'] == 'chiefDoor' and '촌장집에 들어가기' in out_near['pr'],
        '밖 문 앞 tgt=%s "%s"' % (out_near['tgt'], out_near['pr']))
    add('goddess-console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])


# ══════════════════════════════════════════════════════════════════════════════
# ③ AUTO 자동사냥 + 무기 FX (동쪽 사냥터)
# ══════════════════════════════════════════════════════════════════════════════
def run_auto_weapon(pg, probe, errs):
    # ── A. 마을 광장(안전지대) — 기본 OFF · HUD 버튼 · 레이아웃 ──
    pg.evaluate("() => { const p = window.A1.player; p.x = 0.0; p.z = 2.6; p.yaw = 0; window.A1.S.hp = window.A1.S.maxHp; window.A1.setMoveVector(0, 0); }")
    pg.wait_for_timeout(400)
    st0 = pg.evaluate("() => window.A1.autoHuntState()")
    hud0 = pg.evaluate("() => ({ btn: !!document.getElementById('hv3AutoHunt'), pressed: document.getElementById('hv3AutoHunt').getAttribute('aria-pressed'), hud: window.A1Hud.getAutoHunt(), lay: window.A1.checkLayout() })")
    probe['auto_default'] = {'state': st0, 'hud': hud0}
    add('auto-default-off', st0['enabled'] is False and st0['state'] == 'off' and st0['autoUlt'] is False and st0['casts']['basic'] == 0 and st0['casts']['skill1'] == 0 and hud0['btn'] and hud0['pressed'] == 'false' and hud0['hud']['enabled'] is False,
        '기본 enabled=%s state=%s autoUlt=%s · HUD 버튼=%s pressed=%s' % (st0['enabled'], st0['state'], st0['autoUlt'], hud0['btn'], hud0['pressed']))
    add('hud-layout-no-overlap-with-auto-btn', hud0['lay']['overlaps'] == [] and hud0['lay']['outOfViewport'] == [] and hud0['lay']['centerClear'],
        'overlaps=%s oov=%s centerClear=%s coverage=%.3f' % (hud0['lay']['overlaps'], hud0['lay']['outOfViewport'], hud0['lay']['centerClear'], hud0['lay']['coverage']))

    # 마을(안전지대)에서 HUD AUTO 버튼 클릭 → 켜지지만 자동 정지
    pg.evaluate("() => document.getElementById('hv3AutoHunt').click()")
    pg.wait_for_timeout(1000)
    safe = pg.evaluate("() => window.A1.autoHuntState()")
    probe['auto_safe_zone'] = safe
    add('auto-button-click-safe-zone-stop', safe['enabled'] is True and safe['state'] == 'paused' and safe['reason'] == 'safe-zone' and safe['casts']['basic'] == 0 and safe['casts']['skill1'] == 0 and safe['safeBlocks'] > 0,
        'HUD 클릭 → enabled=%s · 마을 안전지대 state=%s reason=%s · 공격 %d회(0이어야) · 정지 %d프레임' % (safe['enabled'], safe['state'], safe['reason'], safe['casts']['basic'], safe['safeBlocks']))

    # ── B. 동쪽 사냥터로 이동 (9시 주력 스킬·12시 필살기 해금) ──
    go_east(pg)
    pg.evaluate("() => { const A = window.A1; if (!A.S.unlocked.skillBook) { A.showSkillBookNow(); A.closeSkillBookNow(true); } if (!A.S.unlocked.ult) { A.showRelicNow(); A.closeRelicNow(); } A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.S.potions.hp = 5; A.qaNoExp = true; }")
    pg.wait_for_timeout(400)
    east_gate = pg.evaluate("() => ({ a: window.A1.autoHuntState(), s: (() => { const d = window.A1.debugState(); return { pos: d.playerPos, mode: d.mode }; })() })")
    probe['auto_east_gate'] = east_gate
    add('auto-east-arrival-safe-line-stop', east_gate['a']['enabled'] is True and east_gate['a']['state'] == 'paused' and east_gate['a']['reason'] == 'safe-zone',
        '동쪽 사냥터 도착 pos=%s mode=%s → state=%s reason=%s (입구 안전선 x<5)' % (east_gate['s']['pos'], east_gate['s']['mode'], east_gate['a']['state'], east_gate['a']['reason']))

    # ── C. 슬라임 초기 스폰 vs 우하단 스킬 버튼 영역 (PR #874 캡처와 같은 카메라 · 같은 자리 · 몹 전원 생존 상태) ──
    #    (화면 측정 중 AUTO 가 몹을 잡지 않도록 잠시 끈다 → 측정 후 다시 켬)
    pg.evaluate("() => window.A1.setAutoHunt(false)")
    pg.wait_for_timeout(200)
    sl = pg.evaluate("""() => { const A = window.A1; const m0 = A.debugState().ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === 'ash_slime');
        if (!m0.length) return null;
        const sl = m0[0]; const p = A.player; p.x = sl.x; p.z = sl.z + 2.9; p.yaw = Math.PI; A.setMoveVector(0, 0); A.setCamYaw(0.62); A.setCamView(1); A.setCamDist(11.5); A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp;
        return { id: sl.aiId, x: sl.x, z: sl.z }; }""")
    pg.wait_for_timeout(1900)
    sl_pos = pg.evaluate("""() => { const A = window.A1; const cam = window.Act1World.camera; const V = window.THREE.Vector3;
        const out = []; const ms = A.debugState().ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead');
        const ids = ['tAtk','hv3-tSkill1','tHeavy','hv3-tSkill2','tDodge','hv3-tSkill3','pBtnHp','pBtnMp'];
        const rects = {}; ids.forEach(id => { const e = document.getElementById(id); if (e) { const r = e.getBoundingClientRect(); rects[id] = { l: r.left, t: r.top, r: r.right, b: r.bottom }; } });
        ms.forEach(m => { const x = m.x, z = m.z; const gy = window.Act1World.groundY ? window.Act1World.groundY(x, z) : 0; const v = new V(x, gy + 0.5, z); v.project(cam);
           const sx = Math.round((v.x + 1) / 2 * window.innerWidth), sy = Math.round((1 - v.y) / 2 * window.innerHeight);
           let hitBtn = null; for (const k in rects) { const r = rects[k]; if (sx >= r.l - 10 && sx <= r.r + 10 && sy >= r.t - 10 && sy <= r.b + 10) hitBtn = k; }
           out.push({ type: m.enemyType, id: m.aiId, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, sx, sy, hitBtn }); });
        return { vw: window.innerWidth, vh: window.innerHeight, alive: ms.length, slimes: ms.filter(m => m.enemyType === 'ash_slime').length, mobs: out }; }""")
    probe['slime_screen'] = sl_pos
    hidden = [m for m in (sl_pos or {}).get('mobs', []) if m['hitBtn'] and m['type'] == 'ash_slime']
    add('slime-not-behind-skill-buttons', sl_pos is not None and sl_pos['slimes'] == 3 and len(hidden) == 0,
        'PR #874 카메라 · 생존 몹 %d(슬라임 %d) · 스킬 버튼 영역(±10px)에 걸린 슬라임 %d마리 %s' % ((sl_pos or {}).get('alive', -1), (sl_pos or {}).get('slimes', -1), len(hidden), json.dumps(hidden, ensure_ascii=False)[:260]))
    # 슬라임 화면 좌표(참고)
    probe['slime_positions'] = [m for m in (sl_pos or {}).get('mobs', []) if m['type'] == 'ash_slime']
    pg.evaluate("() => window.A1.setAutoHunt(true)")
    pg.wait_for_timeout(150)

    # ── D. AUTO 자동사냥 — 추적 → 기본 공격 + 주력 스킬(9~11시) 자동 시전 ──
    pg.evaluate("""() => { const A = window.A1, p = A.player, s = A.debugState();
        const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === 'field_mouse' && Math.hypot(m.x - 26, m.z - 2) < 16);
        ms.sort((a, b) => Math.hypot(a.x - 26, a.z - 2) - Math.hypot(b.x - 26, b.z - 2));
        const m = ms[0]; p.x = m.x + 9.5; p.z = m.z; p.yaw = -Math.PI / 2; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.setMoveVector(0, 0); A.qaResetCooldowns(); return { id: m.aiId, x: m.x, z: m.z }; }""")
    try:
        pg.wait_for_function("() => { const a = window.A1.autoHuntState(); return a.casts.basic >= 1 && a.casts.skill1 >= 1; }", timeout=45000, polling=200)
    except Exception as e:
        print('auto hunt wait timeout: %s' % e, flush=True)
    a1 = pg.evaluate("() => ({ a: window.A1.autoHuntState(), s: (() => { const d = window.A1.debugState(); return { pos: d.playerPos, mode: d.mode, lock: d.loopLock, hp: d.hp, mp: d.mp, unlocked: window.A1.S.unlocked }; })() })")
    probe['auto_hunt'] = a1
    add('auto-approach-and-attack', a1['a']['enabled'] and a1['a']['casts']['basic'] >= 1 and a1['a']['state'] in ('hunting', 'searching') and (a1['a']['casts']['skill1'] + a1['a']['casts']['skill2']) >= 1,
        'AUTO ON — 추적 후 기본 공격 %d회 · 주력 스킬 %d/%d회 · state=%s(%s) · 대상=%s(%sm) · pos=%s mode=%s' % (a1['a']['casts']['basic'], a1['a']['casts']['skill1'], a1['a']['casts']['skill2'], a1['a']['state'], a1['a']['reason'], a1['a']['targetType'], a1['a']['targetDist'], a1['s']['pos'], a1['s']['mode']))
    add('auto-main-skill-mp20-rule', a1['a']['mpSkillMinPct'] == 20 and a1['a']['casts']['skill1'] >= 1 and a1['a']['casts']['skill2'] >= 1,
        '주력 스킬 자동 시전 — MP 기준 %d%% · 9시 %d회 / 11시 %d회' % (a1['a']['mpSkillMinPct'], a1['a']['casts']['skill1'], a1['a']['casts']['skill2']))

    # ── F. AUTO ON 캡처 (아직 몹이 남아 있는 동안 — 기본 공격 + 주력 스킬 자동 시전 장면) ──
    pg.evaluate("""() => { const A = window.A1, p = A.player, s = A.debugState();
        const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead' && m.enemyType === 'ash_slime');
        ms.sort((a, b) => Math.hypot(a.x - 22.0, a.z - 4.4) - Math.hypot(b.x - 22.0, b.z - 4.4));
        const m = ms[0]; p.x = m.x - 1.2; p.z = m.z + 2.35; p.yaw = Math.atan2(m.x - p.x, m.z - p.z); A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.setMoveVector(0, 0);
        A.setCamYaw(0.62); A.setCamView(1); A.setCamDist(9.5); A.qaResetCooldowns(); return { id: m.aiId, x: m.x, z: m.z }; }""")
    try:
        pg.wait_for_function("() => { const a = window.A1.autoHuntState(); return a.state === 'hunting' && a.casts.basic >= 1; }", timeout=20000, polling=100)
    except Exception as e:
        print('auto shot wait timeout: %s' % e, flush=True)
    pg.wait_for_timeout(400)
    pg.evaluate("() => { window.A1.qaResetCooldowns(); }")
    try:
        pg.wait_for_function("() => window.A1.autoHuntState().reason.indexOf('cast-skill') === 0", timeout=6000, polling=50)
    except Exception as e:
        print('auto shot skill-cast wait timeout: %s' % e, flush=True)
    pg.wait_for_timeout(140)
    pg.evaluate("() => { window.A1.forceZoneRender && window.A1.forceZoneRender(); }")
    pg.wait_for_timeout(100)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-auto-hunt-live.png'), timeout=120000)
    shot = pg.evaluate("() => ({ a: window.A1.autoHuntState(), fx: window.A1.lastSlashFx || null, btn: window.A1Hud.getAutoHunt(), btnCls: document.getElementById('hv3AutoHunt').className })")
    probe['auto_shot'] = shot
    add('auto-live-shot-hunting', shot['a']['state'] == 'hunting' and shot['a']['enabled'] and shot['btn']['enabled'] is True and shot['btn']['active'] is True and 'is-on' in shot['btnCls'] and 'is-active' in shot['btnCls'],
        'AUTO ON · state=%s(%s) · HUD=%s · 버튼 class=%s' % (shot['a']['state'], shot['a']['reason'], json.dumps(shot['btn'], ensure_ascii=False), shot['btnCls']))

    # ── E. MP < 20% → 주력 스킬 자동 시전 중단(기본 공격만) — MP 를 10% 로 고정 ──
    pg.evaluate("() => { const A = window.A1; A.S.mp = A.S.maxMp * 0.10; A.qaResetCooldowns(); window.__gafLowMp = setInterval(() => { window.A1.S.mp = window.A1.S.maxMp * 0.10; }, 60); }")
    pg.wait_for_timeout(120)
    s_before = pg.evaluate("() => window.A1.autoHuntState().casts")
    pg.wait_for_timeout(4200)
    s_after = pg.evaluate("() => ({ c: window.A1.autoHuntState().casts, mp: window.A1.S.mp })")
    pg.evaluate("() => { clearInterval(window.__gafLowMp); window.A1.S.mp = window.A1.S.maxMp; }")
    probe['auto_low_mp'] = {'before': s_before, 'after': s_after}
    add('auto-no-skill-below-20mp', s_after['c']['skill1'] == s_before['skill1'] and s_after['c']['skill2'] == s_before['skill2'] and (s_after['c']['basic'] > s_before['basic'] or s_after['c']['skill1'] + s_after['c']['skill2'] == s_before['skill1'] + s_before['skill2']),
        'MP 10%% 고정(%s/%.0f) — 주력 스킬 시전 %d→%d · 기본 공격 %d→%d' % (round(s_after['mp']), 40, s_before['skill1'], s_after['c']['skill1'], s_before['basic'], s_after['c']['basic']))

    # ── HP < 35% → 회복 물약 자동 사용 ──
    pg.evaluate("() => { const A = window.A1; A.S.potions.hp = 3; A.S.hp = A.S.maxHp * 0.3; }")
    try:
        pg.wait_for_function("() => window.A1.autoHuntState().casts.potion >= 1", timeout=15000, polling=120)
    except Exception as e:
        print('auto potion wait timeout: %s' % e, flush=True)
    pot = pg.evaluate("() => ({ a: window.A1.autoHuntState(), hp: window.A1.S.hp, maxHp: window.A1.S.maxHp, potions: window.A1.S.potions.hp, last: window.A1.autoHuntState().last })")
    probe['auto_potion'] = pot
    add('auto-hp-35-potion', pot['a']['casts']['potion'] >= 1 and pot['a']['hpPotionMaxPct'] == 35 and pot['hp'] > pot['maxHp'] * 0.35,
        'HP 30%% → 물약 자동 %d회 · hp %.0f/%.0f · 남은 물약 %d' % (pot['a']['casts']['potion'], pot['hp'], pot['maxHp'], pot['potions']))

    # ── 필살기(12시) 기본 자동 OFF → 옵션 ON 시 발동 ──
    pg.evaluate("""() => { const A = window.A1, p = A.player, s = A.debugState();
        const safe = (x, z) => (x < 5.0) || (Math.hypot(x - 68.6, z + 3.4) <= 8.6);
        const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead');
        if (ms.length) { ms.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const m = ms[0];
          for (const c of [[3,0],[-3,0],[0,3],[0,-3],[2.4,2.4],[-2.4,-2.4]]) { if (!safe(m.x + c[0], m.z + c[1])) { p.x = m.x + c[0]; p.z = m.z + c[1]; break; } } }
        A.S.ultGauge = 100; A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.qaResetCooldowns(); }""")
    pg.wait_for_timeout(4000)
    ult_off = pg.evaluate("() => window.A1.autoHuntState()")
    add('auto-ult-default-off', ult_off['autoUlt'] is False and ult_off['casts']['ult'] == 0, '필살기 자동 기본 OFF · gauge 100%% 에서도 발동 %d회' % ult_off['casts']['ult'])
    pg.evaluate("""() => { const A = window.A1, p = A.player, s = A.debugState();
        const safe = (x, z) => (x < 5.0) || (Math.hypot(x - 68.6, z + 3.4) <= 8.6);
        const ms = s.ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead');
        if (ms.length) { ms.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); const m = ms[0];
          for (const c of [[3,0],[-3,0],[0,3],[0,-3],[2.4,2.4],[-2.4,-2.4]]) { if (!safe(m.x + c[0], m.z + c[1])) { p.x = m.x + c[0]; p.z = m.z + c[1]; break; } } }
        A.S.ultGauge = 100; A.setAutoUlt(true); }""")
    try:
        pg.wait_for_function("() => window.A1.autoHuntState().casts.ult >= 1", timeout=15000, polling=120)
    except Exception as e:
        print('auto ult wait timeout: %s' % e, flush=True)
    ult_on = pg.evaluate("() => window.A1.autoHuntState()")
    add('auto-ult-option-on-casts', ult_on['autoUlt'] is True and ult_on['casts']['ult'] >= 1, '옵션 ON → 12시 필살기 자동 발동 %d회' % ult_on['casts']['ult'])
    pg.evaluate("() => window.A1.setAutoUlt(false)")

    # ── 조이스틱/스틱 터치 → 수동 우선 ──
    mb0 = pg.evaluate("() => window.A1.autoHuntState().manualBlocks")
    pg.evaluate("() => window.A1.onHudJoystick({ active: true, x: 0.8, y: 0, len: 0.8 })")
    pg.wait_for_timeout(500)
    man = pg.evaluate("() => window.A1.autoHuntState()")
    add('auto-manual-joystick-priority', man['state'] == 'manual' and man['reason'] == 'manual-input' and man['manualBlocks'] > mb0 and man['manualT'] > 0,
        '조이스틱 터치 → state=%s reason=%s manualT=%s초 · 자동 정지 %d프레임' % (man['state'], man['reason'], man['manualT'], man['manualBlocks']))
    pg.evaluate("() => window.A1.onHudJoystick({ active: false, x: 0, y: 0, len: 0 })")
    try:
        pg.wait_for_function("() => window.A1.autoHuntState().state !== 'manual'", timeout=8000, polling=100)
    except Exception as e:
        print('auto resume after joystick timeout: %s' % e, flush=True)
    pg.evaluate("() => window.A1.toggleAutoHunt(false)")
    pg.wait_for_timeout(300)
    off = pg.evaluate("() => window.A1.autoHuntState()")
    add('auto-toggle-off', off['enabled'] is False and off['state'] == 'off', 'AUTO 다시 끔 → enabled=%s state=%s' % (off['enabled'], off['state']))

    # ══════════ 무기 FX (glb_toolkit v2.4 attachWeaponFX) ══════════
    pg.evaluate("() => { const A = window.A1; A.S.hp = A.S.maxHp; A.setMoveVector(0, 0); A.qaResetCooldowns(); }")
    pg.wait_for_timeout(300)
    wfx0 = pg.evaluate("() => window.A1.weaponFxState()")
    probe['weaponfx_heirloom_stage1'] = wfx0
    add('weaponfx-wired-v24', wfx0['wired'] is True and wfx0['attached'] is True and wfx0['rootBone'] in ('DEF-handR', 'DEF-hand.R') and wfx0['weaponId'] == 'heirloom',
        'Act1Wired.weaponFX=%s · 부착=%s · 소켓 본=%s · 유품=%s' % (wfx0['wired'], wfx0['attached'], wfx0['rootBone'], wfx0['weaponName']))
    add('weaponfx-heirloom-stage1-off', wfx0['active'] is False and wfx0['rarity'] == 'common',
        '유품 1단계(녹슨 쇠검) rarity=%s active=%s (일반~희귀 OFF)' % (wfx0['rarity'], wfx0['active']))

    # 무기 FX 캡처용 빈 잔디 자리 찾기 — 살아있는 몹 전부에서 7m+ 떨어진 east 초원 자리
    clear_spots = pg.evaluate("""() => { const A = window.A1; const ms = A.debugState().ai.mobs.filter(m => m.zone === 'east' && m.state !== 'dead');
        const cands = []; for (let x = 20; x <= 34; x += 2) for (let z = -4; z <= 8; z += 2) { const d = Math.min(...ms.map(m => Math.hypot(m.x - x, m.z - z))); cands.push({ x, z, d: Math.round(d * 10) / 10 }); }
        cands.sort((a, b) => b.d - a.d); return cands.slice(0, 4); }""")
    probe['fx_clear_spots'] = clear_spots
    spot = clear_spots[0] if clear_spots else {'x': 24.0, 'z': 1.0}

    def fx_pose():
        # 3인칭 백뷰 4.6m — 검을 든 손과 칼날 발광이 크게 보이는 구도 (유휴 자세 = 상시 발광)
        pg.evaluate("(sp) => { const A = window.A1, p = A.player; p.x = sp.x; p.z = sp.z; p.yaw = 0.62; A.setMoveVector(0, 0); A.setCamView(0); A.setCamDist(4.6); A.S.hp = A.S.maxHp; A.S.mp = A.S.maxMp; A.qaResetCooldowns(); }", spot)
        pg.wait_for_timeout(1500)

    # 영웅 등급 — 전쟁 망치(epic · holy 성광)
    pg.evaluate("() => { const A = window.A1; A.qaGrantCatalog('e_warhammer'); A.qaEquipCatalog('e_warhammer'); }")
    try:
        pg.wait_for_function("() => { const w = window.A1.weaponFxState(); return w.weaponId === 'e_warhammer' && w.attached && w.rarity === 'epic'; }", timeout=10000, polling=120)
    except Exception as e:
        print('epic fx wait timeout: %s' % e, flush=True)
    fx_pose()
    wx_e = pg.evaluate("() => window.A1.weaponFxState()")
    probe['weaponfx_epic'] = wx_e
    add('weaponfx-epic-on-holy', wx_e['weaponId'] == 'e_warhammer' and wx_e['attached'] and wx_e['active'] is True and wx_e['rarity'] == 'epic' and wx_e['element'] == 'holy' and wx_e['type'] == 'blade' and wx_e['drawCalls'] is not None and wx_e['drawCalls'] <= 5 and wx_e['updates'] > 0,
        '전쟁 망치(영웅) → type=%s(%s) · element=%s · colors=%s · layers=%s · drawCalls=%s · boost=%s' % (wx_e['type'], wx_e['typeSource'], wx_e['element'], json.dumps(wx_e['colors'], ensure_ascii=False), wx_e['layers'], wx_e['drawCalls'], wx_e['boost']))
    pg.evaluate("() => { window.A1.forceZoneRender && window.A1.forceZoneRender(); }")
    pg.wait_for_timeout(80)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-weapon-fx-epic-live.png'), timeout=120000)

    # 유니크 등급 — 서약의 은빛 대검(unique · holy 성광) → 대표 캡처 act1-weapon-fx-live.png
    pg.evaluate("() => { const A = window.A1; A.qaGrantCatalog('u_greatsword'); A.qaEquipCatalog('u_greatsword'); A.qaResetCooldowns(); }")
    try:
        pg.wait_for_function("() => { const w = window.A1.weaponFxState(); return w.weaponId === 'u_greatsword' && w.attached && w.rarity === 'unique'; }", timeout=10000, polling=120)
    except Exception as e:
        print('unique fx wait timeout: %s' % e, flush=True)
    fx_pose()
    wx_u = pg.evaluate("() => window.A1.weaponFxState()")
    probe['weaponfx_unique'] = wx_u
    add('weaponfx-unique-on-holy', wx_u['weaponId'] == 'u_greatsword' and wx_u['attached'] and wx_u['active'] is True and wx_u['rarity'] == 'unique' and wx_u['element'] == 'holy' and wx_u['type'] == 'blade' and wx_u['drawCalls'] <= 5 and wx_u['attaches'] >= 2 and wx_u['detaches'] >= 1,
        '서약의 은빛 대검(유니크) → element=%s · layers=%s · drawCalls=%s · attach %d/ detach %d' % (wx_u['element'], wx_u['layers'], wx_u['drawCalls'], wx_u['attaches'], wx_u['detaches']))
    pg.evaluate("() => { window.A1.forceZoneRender && window.A1.forceZoneRender(); }")
    pg.wait_for_timeout(80)
    pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-weapon-fx-live.png'), timeout=120000)
    # 공격 순간 setBoost 고조 (평타 → 0→1) · 이후 유휴로 복귀
    pg.evaluate("() => { const A = window.A1; A.qaResetCooldowns(); A.pressAttack('light'); }")
    pg.wait_for_timeout(70)
    wx_b = pg.evaluate("() => window.A1.weaponFxState()")
    probe['weaponfx_boost'] = {'boost': wx_b['boost'], 'active': wx_b['active']}
    add('weaponfx-setboost-on-attack', wx_b['boost'] >= 0.3, '평타 순간 setBoost → boost=%.2f (대기 0 → 공격 시 1 상승 중)' % wx_b['boost'])
    pg.wait_for_timeout(900)

    # 일반 등급 무기 → OFF · 유품 4단계 → 전설 황금 ON · 5단계 → 유니크 화염 ON
    pg.evaluate("() => { const A = window.A1; A.qaGrantCatalog('c_squire_sword'); A.qaEquipCatalog('c_squire_sword'); }")
    pg.wait_for_timeout(500)
    wx_c = pg.evaluate("() => window.A1.weaponFxState()")
    add('weaponfx-common-off', wx_c['weaponId'] == 'c_squire_sword' and wx_c['active'] is False and wx_c['rarity'] == 'common', '수습 기사의 장검(일반) → active=%s rarity=%s' % (wx_c['active'], wx_c['rarity']))

    pg.evaluate("() => { const A = window.A1; const it = A.allOwnedGear().find(g => g && g.kind === 'heirloom'); if (it) A.equipGear(it); A.S.heirloom = { stage: 4 }; }")
    pg.wait_for_timeout(500)
    wx_h4 = pg.evaluate("() => window.A1.weaponFxState()")
    add('weaponfx-heirloom-stage4-legendary', wx_h4['rarity'] == 'legendary' and wx_h4['active'] is True and wx_h4['element'] == 'holy', '유품 4단계(등불을 품은 성검) → rarity=%s element=%s active=%s' % (wx_h4['rarity'], wx_h4['element'], wx_h4['active']))
    pg.evaluate("() => { window.A1.S.heirloom = { stage: 5 }; }")
    pg.wait_for_timeout(500)
    wx_h5 = pg.evaluate("() => window.A1.weaponFxState()")
    add('weaponfx-heirloom-stage5-unique-flame', wx_h5['rarity'] == 'unique' and wx_h5['active'] is True and wx_h5['element'] == 'flame', '유품 5단계(여명의 대성검) → rarity=%s element=%s active=%s' % (wx_h5['rarity'], wx_h5['element'], wx_h5['active']))

    add('auto-weapon-console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])


# ══════════════════════════════════════════════════════════════════════════════
# ④ 모바일 844×390 — AUTO 버튼 배치·겹침·여신 .glb 로드
# ══════════════════════════════════════════════════════════════════════════════
def run_mobile(pg, probe, errs):
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=150000, polling=300)
    pg.wait_for_timeout(600)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_timeout(500)
    lay = pg.evaluate("() => { const L = window.A1.checkLayout(); const b = document.getElementById('hv3AutoHunt').getBoundingClientRect(); return { lay: L, auto: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }, vw: window.innerWidth, vh: window.innerHeight }; }")
    probe['mobile_layout'] = lay
    try:
        pg.screenshot(path=os.environ.get('GAF_MOBILE_SHOT', '/workspace/work/qa_mobile_auto.png'), timeout=120000)
    except Exception:
        pass
    inView = lay['auto']['x'] >= 0 and lay['auto']['y'] >= 0 and lay['auto']['x'] + lay['auto']['w'] <= lay['vw'] and lay['auto']['y'] + lay['auto']['h'] <= lay['vh']
    add('mobile-auto-btn-layout', lay['vw'] == 844 and lay['vh'] == 390 and inView and lay['lay']['overlaps'] == [] and lay['lay']['outOfViewport'] == [] and lay['lay']['centerClear'],
        '844×390 AUTO 버튼 %s · overlaps=%s oov=%s centerClear=%s' % (lay['auto'], lay['lay']['overlaps'], lay['lay']['outOfViewport'], lay['lay']['centerClear']))
    # AUTO 버튼 터치 크기 (모바일 터치 기준 높이 ≥ 34px)
    # 2026-12-27 — 컴팩트 원형 AUTO 미니 버튼(≈42×42) · 우하단 부채꼴 바깥 여백
    add('mobile-auto-btn-touch-size', lay['auto']['h'] >= 36 and lay['auto']['w'] >= 36, 'AUTO 버튼 크기 %d×%d' % (lay['auto']['w'], lay['auto']['h']))
    # 여신 .glb 로드 (모바일에서도)
    try:
        pg.wait_for_function("() => { const g = window.A1.goddessShrine(); return g.glbLoaded === true; }", timeout=30000, polling=300)
        gm = pg.evaluate("() => { const g = window.A1.goddessShrine(); return { glb: g.glbLoaded, hair: g.hair && g.hair.ribbonCount, err: g.errors }; }")
        add('mobile-goddess-glb-loaded', gm['glb'] and gm['hair'] > 0 and not gm['err'], '모바일 여신 GLB 두상+몸체 · 헤어 %s가닥' % gm['hair'])
    except Exception as e:
        add('mobile-goddess-glb-loaded', False, 'timeout %s' % str(e)[:120])
    add('mobile-console-errors-zero', len(errs) == 0, json.dumps(errs[:6], ensure_ascii=False)[:300])


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    probe = {}
    if SEG in ('', 'source'):
        source_scan()
    if SEG in ('source',):
        print(json.dumps({'results': RESULTS}, ensure_ascii=False)[:2000]); return
    srv, port = start_server(ROOT)
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        if SEG in ('', 'goddess'):
            errs = []
            ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
            pg.on('console', lambda m: on_console(errs, m))
            boot_desktop(pg, base)
            run_goddess_chief(pg, probe, errs)
            ctx.close()
        if SEG in ('', 'auto'):
            errs = []
            ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
            pg.on('console', lambda m: on_console(errs, m))
            boot_desktop(pg, base)
            run_auto_weapon(pg, probe, errs)
            ctx.close()
        if SEG in ('', 'mobile'):
            errs_m = []
            mctx = br.new_context(viewport={'width': 844, 'height': 390}, user_agent=ANDROID_UA, has_touch=True, is_mobile=True, device_scale_factor=1)
            mpg = mctx.new_page()
            mpg.on('pageerror', lambda e: errs_m.append('pageerror:' + str(e)[:300]))
            mpg.on('console', lambda m: errs_m.append('console:' + m.text[:240]) if m.type == 'error' else None)
            mpg.goto(base + '/act1.html?class=warrior&gender=f&name=%EB%A3%A8%EB%82%98', wait_until='domcontentloaded', timeout=90000)
            run_mobile(mpg, probe, errs_m)
            mctx.close()
        br.close()
    try:
        with open(PROBE_JSON, 'w', encoding='utf-8') as fh:
            json.dump({'results': RESULTS, 'probe': probe}, fh, ensure_ascii=False, indent=1)
    except Exception as e:
        print('probe write error', e)
    fails = [r for r in RESULTS if not r['ok']]
    print('\n=== %d PASS / %d FAIL ===' % (len(RESULTS) - len(fails), len(fails)), flush=True)


if __name__ == '__main__':
    main()
