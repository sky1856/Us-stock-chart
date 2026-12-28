#!/usr/bin/env python3
"""1막 마무리 ② — #19 여관 소문 & 떠돌이 상인 + #21 1막 기초 복구 5종 진화 검수 캡처 (2026-12-28).

  QP_PART=desktopA python3 qa/capture_act1_19_21_inn_growth.py   # 기초 복구 5종·기부·자동·저장·전(前) 캡처
  QP_PART=desktopB python3 qa/capture_act1_19_21_inn_growth.py   # 여관 소문·떠돌이 상인·상점·후(後) 캡처·몽타주
  QP_PART=mobile   python3 qa/capture_act1_19_21_inn_growth.py   # 모바일 844×390
  (기본값 all = static + desktopA + desktopB + mobile)

검증 범위 (헤드리스 Chromium — 실제 iPhone 실기기 검증 아님)
  · #19 여관 소문 — 여관 주인 대화창에 [여관 소문 듣기] 버튼 주입 · 1막 단계별 5~6종 순환 ·
    100% 한글 · "몹" 0건 · AI/네트워크 호출 0 · 다음 소문 · E/Esc 닫기
  · #19 떠돌이 상인 — 광장 남서쪽(-6.6,4.4) Batch 17 NPC .glb 3D + 좌판 소품 + 이름표 · 겹침 0 ·
    E/메달로 상점 열기 · 6종 목록(소모품·강화 재료·고급 장비·가끔 희귀) · 골드 연동 ·
    잔액 부족 / 중복(보유) 구매 / 연타 / 희귀 하루 한정 가드 · 실제 S.gold·S.potions·S.mats·장비 반영
  · #21 1막 기초 복구 5종 — 우물·가로등 / 대장간 화덕 / 여관 정비 / 동쪽 목책·망루 / 모닥불 성소
    레벨 0→1→2 시각 변화 · 1막 진행 자동 복구(퀘스트 단계) · 골드+재료 기부 복구 · localStorage 저장
    · 새로고침(이어하기) 복원 · 메뉴/여관 대화창 진입 버튼 · 기존 충돌체·NPC·주민 동선·포탈·모닥불 겹침 0
  · 콘솔 에러 0 · pageerror 0

산출(→ /workspace/downloads):
  act1-wandering-merchant-live.png       떠돌이 상인 3D + 상점 패널
  act1-inn-rumors-live.png               여관 소문 패널
  act1-village-growth-before-after.png   기초 복구 전(레벨 0) / 후(레벨 2) 5종 비교 몽타주
  act1-inn-growth-mobile.png             모바일 844×390 (상점 패널)
  /workspace/work/act1_19_21_probe.json
"""
import json, os, re, sys, time
from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import capture_act1_hud_unify as H
from playwright.sync_api import sync_playwright

DOWNLOADS = os.environ.get('QP_OUT', '/workspace/downloads')
PROBE_JSON = os.environ.get('QP_PROBE', '/workspace/work/act1_19_21_probe.json')
TMP = os.environ.get('QP_TMP', '/workspace/tmp/qa_inn_growth')
os.makedirs(TMP, exist_ok=True)
os.makedirs(DOWNLOADS, exist_ok=True)
MG = H.MG
ROOT = H.REPO
URL_PATH = '/medieval-guild/act1.html'
NET_FILTER = ('net::ERR_', 'AudioContext')
ARGS = [a for a in H.ARGS if not a.startswith('--js-flags')] + ['--js-flags=--max-old-space-size=1024']

ALL_RESULTS = []


def save_probe(extra=None):
    try:
        prev = {}
        if os.path.exists(PROBE_JSON):
            prev = json.load(open(PROBE_JSON, encoding='utf-8')) or {}
        seen = {}
        for r in (prev.get('results') or []):
            if isinstance(r, dict) and r.get('name'):
                seen[r['name']] = r
        for r in ALL_RESULTS:
            seen[r['name']] = r
        ALL_RESULTS[:] = list(seen.values())
        prev['results'] = ALL_RESULTS
        prev['fails'] = ['%s — %s' % (r['name'], r['detail']) for r in ALL_RESULTS if not r['ok']]
        prev['pass'] = len(prev['fails']) == 0
        prev['total'] = len(ALL_RESULTS)
        if extra:
            prev.update(extra)
        json.dump(prev, open(PROBE_JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    except Exception:
        pass


def add(name, ok, detail=''):
    name = re.sub(r'#\d+', '', name)     # 시도 번호(#1/#2) 제거 — 같은 검사는 최신 결과로 덮어쓴다
    rec = {'name': name, 'ok': bool(ok), 'detail': str(detail)[:1500]}
    for i, r in enumerate(ALL_RESULTS):
        if r['name'] == name:
            ALL_RESULTS[i] = rec
            break
    else:
        ALL_RESULTS.append(rec)
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:420], flush=True)
    save_probe()


def close_quiet(br):
    try:
        if br is not None:
            br.close()
    except Exception:
        pass


def shot(pg, name, timeout=90000, out_dir=None):
    p = os.path.join(out_dir or DOWNLOADS, name)
    pg.screenshot(path=p, timeout=timeout)
    return p


def latin_words(txt):
    return [w for w in re.findall(r'[A-Za-z]+', txt or '') if len(w) >= 2]


# ─────────────────────────────── 정적 검사 ───────────────────────────────
def static_checks():
    f1 = os.path.join(MG, 'src', 'act1', 'act1_inn_rumors.js')
    f2 = os.path.join(MG, 'src', 'act1', 'act1_village_growth.js')
    add('static-modules-exist', os.path.exists(f1) and os.path.exists(f2), 'act1_inn_rumors.js · act1_village_growth.js')
    html = open(os.path.join(MG, 'act1.html'), encoding='utf-8').read()
    add('static-script-wired-minimal',
        'act1_inn_rumors.js?v=1' in html and 'act1_village_growth.js?v=1' in html and html.count('act1_inn_rumors.js') == 1 and html.count('act1_village_growth.js') == 1,
        'act1.html 에 script 2줄만 추가(각 1회)')
    r = open(f1, encoding='utf-8').read()
    g = open(f2, encoding='utf-8').read()
    add('static-no-network-ai',
        len(re.findall(r'\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(', r + g)) == 0 and 'https://' not in (r + g) and 'http://' not in (r + g) and 'gemini' not in (r + g).lower() and 'generativelanguage' not in (r + g).lower(),
        'fetch/XHR/WebSocket/외부 URL/AI 호출 0 (오프라인 로컬)')
    add('static-merchant-reuses-batch17-glb',
        'b17-npc-plague-doctor-sf3d.glb' in r and os.path.exists(os.path.join(MG, 'assets', 'models', 'batch17', 'b17-npc-plague-doctor-sf3d.glb')) and ".png" not in r.split('MERCHANT = Object.freeze')[1].split('});')[0],
        'Batch 17 기존 NPC .glb 재사용 · MERCHANT 정의에 2D 누끼(png) 0')
    block = r.split('export const RUMORS = Object.freeze([')[1].split('\n]);')[0]
    texts = re.findall(r"text:\s*'([^']+)'", block)
    tags = re.findall(r"tag:\s*'([^']+)'", block)
    ranges = [(int(a), int(b)) for a, b in re.findall(r'min:\s*(\d+),\s*max:\s*(\d+)', block)]
    pri = [int(x) for x in re.findall(r'pri:\s*(\d+)', block)]
    add('static-rumors-count-15', len(texts) == 15 and len(tags) == 15 and len(ranges) == 15, '소문 %d종' % len(texts))
    alltxt = ' '.join(texts) + ' ' + ' '.join(tags)
    add('static-rumors-100pct-korean', len(latin_words(alltxt)) == 0, '영문 단어 %s' % (latin_words(alltxt)[:6],))
    add('static-rumors-no-mob-word', '몹' not in alltxt and '들짐승' in alltxt, '"몹" 0건 · "들짐승" 사용')
    per_stage = {}
    for st in range(0, 11):
        av = [i for i, (a, b) in enumerate(ranges) if a <= st <= b]
        av.sort(key=lambda i: (-pri[i], i))
        per_stage[st] = len(av[:6])
    add('static-rumors-5to6-per-stage', all(5 <= v <= 6 for v in per_stage.values()), '단계별 순환 수 %s' % (per_stage,))
    cats = set(tags)
    need = ['세계관', '보스', '숨은 비밀상자', '아덴성 왕 실종 단서']
    add('static-rumors-required-categories', all(c in cats for c in need), '분류 = %s' % (sorted(cats),))
    fac = re.findall(r"id:\s*'([a-z_]+)',\s*name:\s*'([^']+)'", g.split('export const FACILITIES')[1].split('\n]);')[0])
    add('static-growth-5-facilities', [f[0] for f in fac] == ['well_lamp', 'forge', 'inn', 'east_wall', 'shrine'],
        '5종 = %s' % ([f[1] for f in fac],))
    add('static-growth-storage-key', "darksalt_act1.village_growth_v1" in g and "darksalt_act1.inn_rumors_v1" in r, '전용 안전 키 2종')
    import subprocess
    try:
        ch = subprocess.run(['git', 'status', '--porcelain'], cwd=ROOT, capture_output=True, text=True, timeout=20).stdout
    except Exception:
        ch = ''
    forbidden = ['src/act2/', 'act2_arden.html', 'act1_dog_kitchen.', 'act1_arden_road_darkengine.js', 'act1_waypoint_ui.js', 'notes/act1-master-checklist.md']
    touched = [ln[3:].strip() for ln in ch.splitlines() if ln.strip()]
    bad = [t for t in touched if any(f in t for f in forbidden)]
    add('static-forbidden-files-untouched', len(bad) == 0, '변경 %s · 금지 파일 접촉 %s' % (touched[:8], bad))


# ─────────────────────────────── 공통 유틸 ───────────────────────────────
def dismiss_cinema(pg):
    try:
        act = pg.evaluate("() => { try { return !!(document.getElementById('a1FlashVideo') && !document.getElementById('a1FlashVideo').classList.contains('a1-hidden')); } catch (e) { return false; } }")
        if act:
            pg.evaluate("() => { const b = document.getElementById('a1FlashVideoSkip'); if (b) b.click(); }")
            pg.wait_for_timeout(350)
            return True
    except Exception:
        pass
    return False


def dismiss_popups(pg):
    """첫 마을 진입 때 뜨는 모닥불 강아지 선택창(#dkMeetLater 나중에) 등 — 캡처 방해 모달을 닫는다."""
    try:
        closed = pg.evaluate("() => { const b = document.getElementById('dkMeetLater'); if (!b) return false; const r = b.getBoundingClientRect(); if (r.width > 2 && r.height > 2) { b.click(); return true; } return false; }")
        if closed:
            pg.wait_for_timeout(350)
            return True
    except Exception:
        pass
    dismiss_cinema(pg)
    return False


def boot_page(pg, base, tag):
    """H.boot 와 같은 순서 — 타임아웃만 짧게 잡아 실패 시 빨리 다음 시도로."""
    t0 = time.time()

    def mark(s):
        print('[%s +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    pg.goto(base + URL_PATH + '?class=warrior&gender=m&name=%s&a1time=day&v3dscale=0.35' % quote('아셀'), wait_until='domcontentloaded', timeout=60000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=90000, polling=250)
    mark('booted')
    pg.wait_for_function("() => { const s = window.A1.debugState(); return s.hero && s.hero.ready === true; }", timeout=75000, polling=300)
    mark('hero ready')
    t_w = time.time()
    while time.time() - t_w < 45:
        try:
            stw = pg.evaluate("() => { try { const o = window.A1.opening(); const w = o.wake || {}; if (w.active && !w.done) { try { window.A1.skipWake('qa'); } catch (e) {} } return { active: !!w.active, done: !!w.done, phase: o.phase }; } catch (e) { return { err: String(e && e.message || e) }; } }")
        except Exception:
            break
        if stw.get('err') or stw.get('done') or stw.get('phase') == 'free':
            break
        pg.wait_for_timeout(400)
    mark('wake done')
    pg.wait_for_timeout(300)
    pg.wait_for_function("() => !!window.A1Hud && window.A1Hud.getMetrics && !!window.A1Hud.getMetrics()", timeout=20000, polling=200)
    mark('hud ready')


def travel_to(pg, zone, spawn):
    pg.wait_for_function("() => window.__A1EXT && window.__A1EXT.router && !window.__A1EXT.travel.busy", timeout=30000, polling=200)
    for _ in range(15):
        if pg.evaluate("([z, s]) => window.A1.zoneTravel(z, s, { via: 'qa' })", [zone, spawn]):
            return True
        pg.wait_for_timeout(400)
    return False


def enter_village(pg, tag):
    pg.evaluate("() => { try { window.A1.setPreloadPaused(true); } catch (e) {} }")
    travel_to(pg, 'village', 'default')
    try:
        pg.wait_for_function("() => window.A1.debugState().mode === 'outdoor' && window.__A1EXT && window.__A1EXT.travel.busy === false", timeout=30000, polling=300)
        print('[%s] village travel done' % tag, flush=True)
        pg.wait_for_timeout(300)
        pg.wait_for_function("() => { const v = window.Act1World.village; return v && v.ready === true && v.town && v.town.residentsState && v.town.residentsState().length === 5 && v.town.residentsState().every(r => r.status === 'glb'); }", timeout=75000, polling=350)
        print('[%s] village ready' % tag, flush=True)
        pg.wait_for_function("() => window.Act1InnRumors && window.Act1VillageGrowth && window.Act1VillageGrowth.info().ready === true && window.Act1InnRumors.info().merchant.status === 'glb'", timeout=40000, polling=350)
        print('[%s] modules ready' % tag, flush=True)
    except Exception as e_v:
        try:
            dg = pg.evaluate("() => { const v = window.Act1World.village; const A = window.A1; return { mode: A.mode, travel: window.__A1EXT ? window.__A1EXT.travel.busy : null, vr: v.ready, load: v.loading, err: v.error, town: !!v.town, res: (v.town && v.town.residentsState) ? v.town.residentsState().map(r => r.status).join(',') : 'none', vg: window.Act1VillageGrowth ? window.Act1VillageGrowth.info().ready : null, vgErr: window.Act1VillageGrowth ? window.Act1VillageGrowth.info().errors : null, ir: window.Act1InnRumors ? window.Act1InnRumors.info().merchant.status : null, irErr: window.Act1InnRumors ? window.Act1InnRumors.info().merchant.error : null }; }")
            print('[%s] enter_village diag: %s' % (tag, dg), flush=True)
        except Exception as e_d:
            print('[%s] enter_village diag failed: %s' % (tag, str(e_d)[:120]), flush=True)
        raise e_v
    pg.wait_for_timeout(400)
    dismiss_popups(pg)
    pg.wait_for_timeout(200)


def open_page(pw, base, mobile, tag):
    br = pw.chromium.launch(executable_path=H.CHROME, args=ARGS)
    if mobile:
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, user_agent=H.MOBILE_UA, has_touch=True, is_mobile=True)
    else:
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=H.DESKTOP_UA)
    pg = ctx.new_page()
    st = {'errs': [], 'net': []}

    def _c(m, _st=st):
        if m.type != 'error':
            return
        txt = m.text[:240]
        if "GLTFLoader: Couldn't load texture blob" in txt:
            return
        if any(f in txt for f in NET_FILTER):
            _st['net'].append(txt)
            return
        _st['errs'].append('console:' + txt)
    pg.on('pageerror', lambda e, _st=st: _st['errs'].append('pageerror:' + str(e)[:300]))
    pg.on('console', _c)
    pg.on('crash', lambda *a, _st=st: _st['errs'].append('page-crash'))
    boot_page(pg, base, tag)
    if mobile:
        pg.evaluate("() => { const r = document.documentElement.style; r.setProperty('--safe-left', '59px'); r.setProperty('--safe-right', '59px'); r.setProperty('--safe-bottom', '21px'); r.setProperty('--safe-top', '0px'); }")
        pg.evaluate("() => { try { window.A1.layoutHud(); } catch (e) {} }")
        pg.wait_for_timeout(250)
    return br, ctx, pg, st


def warp_near_npc(pg, npc_id, radius=1.65):
    """NPC 주위 360° 후보 중 충돌·안전지대 통과 지점으로 워프해 interactTarget 이 그 NPC 가 될 때까지 탐색."""
    cands = pg.evaluate("""([id, r]) => {
      const town = window.Act1World.village.town; const api = window.Act1World.village.api;
      const n = (town.villageNpcs || []).find(x => x.id === id);
      if (!n) return { err: 'no-npc', npcs: (town.villageNpcs || []).map(x => x.id) };
      const out = [];
      for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2; const x = n.x + Math.cos(a) * r, z = n.z + Math.sin(a) * r;
        if (api.isBlocked(x, z, 0.45)) continue; if (!api.isInVillageSafeZone(x, z, 0)) continue; out.push([+x.toFixed(2), +z.toFixed(2)]); }
      return { npc: { x: +n.x.toFixed(2), z: +n.z.toFixed(2) }, cands: out };
    }""", [npc_id, radius])
    for c in (cands.get('cands') or []):
        pg.evaluate("([x, z]) => window.A1.warp(x, z)", c)
        tgt = None
        for _ in range(6):
            pg.wait_for_timeout(280)
            tgt = pg.evaluate("() => window.A1.debugState().hud.interactTarget")
            if tgt == 'npc:' + npc_id:
                return {'x': c[0], 'z': c[1], 'target': tgt}
    return {'err': 'no-spot', 'cands': (cands.get('cands') or [])[:3], 'npc': cands.get('npc')}


def look_at(pg, tx, tz, back_dir, dist=3.4, side=0.0, cam=None):
    """카메라를 (tx,tz) 시설 쪽으로 돌린다 — 플레이어는 대상 앞 back_dir*dist (+측면 side)m 에 위치.
    시설이 화면 중앙(플레이어 바로 위쪽)에 오도록 dist 를 가깝게(3~5m) 잡고, 카메라 거리는 cam(기본 dist+3.4)."""
    camd = cam if cam else max(6.4, dist + 3.4)
    pg.evaluate("""([tx, tz, bx, bz, m, side, camd]) => {
      const L = Math.hypot(bx, bz) || 1; bx /= L; bz /= L;
      const px = tx + bx * m + (-bz) * side, pz = tz + bz * m + bx * side;
      const p = window.A1.player; p.x = px; p.z = pz; p.yaw = Math.atan2(tx - px, tz - pz);
      window.A1.setCamYaw(Math.atan2(px - tx, pz - tz));
      window.A1.setCamDist(camd);
      if (window.Act1World && window.Act1World.groundY) p.y = window.Act1World.groundY(px, pz);
    }""", [tx, tz, back_dir[0], back_dir[1], dist, side, camd])
    pg.wait_for_timeout(100)
    dismiss_popups(pg)
    pg.evaluate("() => { try { window.A1.forceVillageRender(); window.A1.forceVillageRender(); } catch (e) {} }")
    pg.wait_for_timeout(90)


def set_hud_visible(pg, on):
    """복구 전/후 비교 캡처는 HUD 를 숨겨 장면만 담는다(상점·소문 캡처는 HUD 그대로)."""
    pg.evaluate("""(on) => { const ids = ['a1HudV3', 'a1Toast', 'a1Prompt', 'a1NpcTalk', 'a1MerchAct', 'a1MerchPrompt', 'a1Zone', 'a1CamToggle', 'a1Quests', 'a1Minimap'];
      for (const id of ids) { const e = document.getElementById(id); if (e) e.style.visibility = on ? '' : 'hidden'; } }""", on)


VIEWS = [
    ('well', -5.5, 0.8, (0.675, 0.741), 2.4, 0.0),
    ('forge', 9.2, -7.9, (-0.62, 0.78), 2.9, 0.0),
    ('inn', -8.6, -8.4, (0.482, 0.876), 3.4, 1.2),
    ('east', 19.23, 2.57, (-0.9875, -0.1573), 4.6, 0.0),
    ('shrine', 1.45, 0.75, (-0.2, 0.98), 3.4, 0.0),
]


# ─────────────────────────────── PART desktopA — #21 기초 복구 ───────────────────────────────
def part_desktopA(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, False, tag + ':A')
    t0 = time.time()

    def stage(s):
        print('[%s A +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village')
        enter_village(pg, tag)
        info = pg.evaluate("() => ({ ir: window.Act1InnRumors.info(), vg: window.Act1VillageGrowth.info(), vgp: window.Act1VillageGrowth.placeInfo() })")
        save_probe({'info_initial': info})
        ir, vg = info['ir'], info['vg']
        add('[%s] modules-ready' % tag, ir['module'] == 'act1_inn_rumors' and vg['module'] == 'act1_village_growth' and vg['ready'] is True, 'ir=%s vg.ready=%s' % (ir['version'], vg['ready']))
        add('[%s] growth-rig-errors-0' % tag, len(vg['errors']) == 0, 'errors=%s' % (vg['errors'][:4],))
        add('[%s] merchant-glb-in-scene' % tag, ir['merchant']['status'] == 'glb' and ir['merchant']['inScene'] is True and ir['merchant']['hasLabel'] and ir['merchant']['hasProps'] and ir['merchant']['hasBlob'],
            'status=%s inScene=%s label=%s props=%s blob=%s mats=%s scale=%s foot=%s' % (ir['merchant']['status'], ir['merchant']['inScene'], ir['merchant']['hasLabel'], ir['merchant']['hasProps'], ir['merchant']['hasBlob'], ir['merchant']['mats'], ir['merchant']['scale'], ir['merchant']['footOffset']))
        add('[%s] merchant-position-fixed' % tag, abs(ir['merchant']['x'] + 6.6) < 1e-6 and abs(ir['merchant']['z'] - 4.4) < 1e-6 and ir['merchant']['height'] == 1.78,
            '상인 자리 (%.1f, %.1f) 높이 %.2f yaw %s' % (ir['merchant']['x'], ir['merchant']['z'], ir['merchant']['height'], ir['merchant']['yaw']))

        stage('overlap geometry')
        geo = pg.evaluate(r"""() => {
          const api = window.Act1World.village.api;
          const town = window.Act1World.village.town;
          const cfg = window.Act1Config;
          const M = window.Act1InnRumors.MERCHANT;
          const npcs = (town.villageNpcs || []).map(n => ({ id: n.id, x: n.x, z: n.z }));
          const res = (town.villageResidents || []).map(r => ({ id: r.id, route: r.route }));
          const g = cfg.GODDESS;
          const wp = window.A1.waypointState().spots.village;
          const per = window.A1.portalState().spot;
          const circles = api.COLLISION.circles;
          const dog = (town.layout && town.layout.dogWaypoints) || [];
          const signs = town.woodenSigns || {};
          function segD(px, pz, ax, az, bx, bz) { const vx = bx - ax, vz = bz - az; const L = vx * vx + vz * vz || 1; let t = ((px - ax) * vx + (pz - az) * vz) / L; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (ax + vx * t), pz - (az + vz * t)); }
          function routeD(x, z) { let m = 999, who = null; for (const r of res) { const rt = r.route || []; for (let i = 0; i < rt.length; i++) { const a = rt[i], b = rt[(i + 1) % rt.length]; const d = segD(x, z, a[0], a[1], b[0], b[1]); if (d < m) { m = d; who = r.id; } } } return { d: +m.toFixed(2), who: who }; }
          function dogD(x, z) { let m = 999; for (let i = 0; i < dog.length; i++) { const a = dog[i], b = dog[(i + 1) % dog.length]; m = Math.min(m, segD(x, z, a[0], a[1], b[0], b[1])); } return +m.toFixed(2); }
          function minNpc(x, z) { let m = 999, who = null; for (const n of npcs) { const d = Math.hypot(x - n.x, z - n.z); if (d < m) { m = d; who = n.id; } } return { d: +m.toFixed(2), who: who }; }
          function minCircle(x, z) { let m = 999, id = null; for (const c of circles) { const d = Math.hypot(x - c.x, z - c.z) - c.r; if (d < m) { m = d; id = c.id; } } return { d: +m.toFixed(2), id: id }; }
          const signD = (() => { let m = 999, k = null; for (const key of Object.keys(signs)) { const s = signs[key].anchor || {}; if (!isFinite(s.x)) continue; const d = Math.hypot(M.x - s.x, M.z - s.z); if (d < m) { m = d; k = key; } } return { d: +m.toFixed(2), key: k }; })();
          const out = { m: { x: M.x, z: M.z,
            minCircle: minCircle(M.x, M.z), minNpc: minNpc(M.x, M.z), route: routeD(M.x, M.z), routeSample: (res[0] && res[0].route ? res[0].route.length : -1), dog: dogD(M.x, M.z),
            goddess: +(Math.hypot(M.x - g.x, M.z - g.z) - 2.35).toFixed(2), wp: +Math.hypot(M.x - wp.x, M.z - wp.z).toFixed(2), per: +Math.hypot(M.x - per.x, M.z - per.z).toFixed(2),
            campfire: +(Math.hypot(M.x - 1.45, M.z - 0.75) - 1.0).toFixed(2), well: +(Math.hypot(M.x + 5.5, M.z - 0.8) - 1.35).toFixed(2),
            sign: signD, blocked: api.isBlocked(M.x, M.z, 0.45), safe: !!api.isInVillageSafeZone(M.x, M.z, 0) } };
          const stG = town.getScene().getObjectByName('GrowthShrineStones');
          let stoneMinGoddess = 999, stoneMaxR = 0, stoneN = 0;
          if (stG) { for (const ch of stG.children) { const s = ch.scale.x * 0.2; const wx = 1.45 + ch.position.x, wz = 0.75 + ch.position.z; stoneMinGoddess = Math.min(stoneMinGoddess, Math.hypot(wx - g.x, wz - g.z) - s); stoneMaxR = Math.max(stoneMaxR, Math.hypot(ch.position.x, ch.position.z) + s); stoneN++; } }
          out.shrine = { stoneN: stoneN, maxR: +stoneMaxR.toFixed(2), minGoddess: +stoneMinGoddess.toFixed(2) };
          const ew = window.Act1VillageGrowth._rig.rigs.east_wall;
          out.east = { gate: ew.gate, towers: ew.towers };
          out.growthColliders = (window.Act1World.colliders || []).filter(c => c.growth).map(c => ({ x: +c.x.toFixed(2), z: +c.z.toFixed(2), r: c.r, route: routeD(c.x, c.z), dog: dogD(c.x, c.z), npc: minNpc(c.x, c.z), circle: minCircle(c.x, c.z) }));
          out.names = { shrine: !!town.getScene().getObjectByName('GrowthShrine'), shrineStones: !!stG, inn: !!town.getScene().getObjectByName('GrowthInn'), forge: !!town.getScene().getObjectByName('GrowthForge'), well: !!town.getScene().getObjectByName('GrowthWellLamp'), east: !!town.getScene().getObjectByName('GrowthEastWall') };
          return out;
        }""")
        save_probe({'geometry': geo})
        m = geo['m']
        add('[%s] merchant-no-overlap' % tag,
            m['minCircle']['d'] >= 1.2 and m['minNpc']['d'] >= 4.0 and m['route']['d'] >= 2.0 and m['dog'] >= 1.2 and m['goddess'] >= 2.0 and m['wp'] >= 4.0 and m['per'] >= 4.0 and m['campfire'] >= 3.0 and m['well'] >= 1.2 and m['sign']['d'] >= 1.5 and m['blocked'] is None and m['safe'] is True,
            '상인 자리 — 충돌체 %s(%s) · NPC %s(%s) · 주민 %s(%s, 표본 %s점) · 파수견 %s · 여신 %s · 포탈 %s/%s · 모닥불 %s · 우물 %s · 간판 %s(%s) · 안전지대 %s' % (
                m['minCircle']['d'], m['minCircle']['id'], m['minNpc']['d'], m['minNpc']['who'], m['route']['d'], m['route']['who'], m['routeSample'], m['dog'], m['goddess'], m['wp'], m['per'], m['campfire'], m['well'], m['sign']['d'], m['sign']['key'], m['safe']))
        add('[%s] merchant-growth-spawn-colliders' % tag, len(geo['growthColliders']) >= 2 and all(c['route']['d'] >= 0.8 and c['npc']['d'] >= 2.0 for c in geo['growthColliders']),
            '스폰 제외 원 %d개 — %s' % (len(geo['growthColliders']), [(c['x'], c['z'], c['route']['d']) for c in geo['growthColliders']]))
        sh = geo['shrine']
        add('[%s] shrine-stones-clear' % tag, sh['stoneN'] >= 10 and sh['maxR'] <= 1.42 and sh['minGoddess'] >= 1.3,
            '성소 돌 %d개 · 최대 반경 %.2fm(모닥불 충돌 1.0 밖) · 여신 성소까지 %.2fm' % (sh['stoneN'], sh['maxR'], sh['minGoddess']))
        add('[%s] east-gate-towers-present' % tag, geo['east']['gate'] is not None and len(geo['east']['towers']) == 2 and abs(geo['east']['gate']['x'] - 19.23) < 0.1,
            '동쪽 문 (%.2f, %.2f) · 망루 2기 (%.2f, %.2f) / (%.2f, %.2f)' % (geo['east']['gate']['x'], geo['east']['gate']['z'], geo['east']['towers'][0]['x'], geo['east']['towers'][0]['z'], geo['east']['towers'][1]['x'], geo['east']['towers'][1]['z']))
        add('[%s] growth-groups-in-scene' % tag, all(geo['names'].values()), '%s' % (geo['names'],))

        stage('growth level 0 → before shots')
        pg.evaluate("() => { window.Act1VillageGrowth.setAllLevels(0); }")
        pg.wait_for_timeout(200)
        vg0 = pg.evaluate("() => window.Act1VillageGrowth.info()")
        add('[%s] growth-lv0-all-hidden' % tag, all(v['level'] == 0 for v in vg0['levels'].values()) and all(v == 0 for v in vg0['partsVisible'].values()),
            'levels=%s partsVisible=%s' % ({k: v['level'] for k, v in vg0['levels'].items()}, vg0['partsVisible']))
        set_hud_visible(pg, False)
        for key, tx, tz, bd, dist, side in VIEWS:
            look_at(pg, tx, tz, bd, dist, side)
            shot(pg, 'before_%s.png' % key, out_dir=TMP)
        set_hud_visible(pg, True)
        add('[%s] growth-before-shots' % tag, all(os.path.exists(os.path.join(TMP, 'before_%s.png' % k)) for k, *_ in VIEWS), '전(레벨 0) 캡처 5장 → %s' % TMP)

        stage('menu → growth panel → donate')
        pg.evaluate("() => { const S = window.A1.S; S.gold = 500; S.mats.rustIron = 12; S.mats.roughLeather = 12; S.mats.rawMeat = 8; S.mats.herb = 6; S.mats.mushroom = 6; window.A1.updateHud(); }")
        pg.wait_for_timeout(200)
        pg.evaluate("() => window.A1.toggleMenu('menu')")
        pg.wait_for_timeout(500)
        mb = pg.evaluate("() => { const b = document.getElementById('a1MpGrowthBtn'); return b ? { text: b.textContent, visible: !document.getElementById('a1MenuPop').classList.contains('a1-hidden') } : null; }")
        add('[%s] growth-menu-button-injected' % tag, mb is not None and '기초 복구' in mb['text'] and mb['visible'], '메뉴 팝오버 버튼 = %r' % (mb and mb['text'],))
        pg.evaluate("() => document.getElementById('a1MpGrowthBtn').click()")
        pg.wait_for_timeout(450)
        pstate = pg.evaluate(r"""() => {
          const p = document.getElementById('a1GrowthPanel');
          const R = p.getBoundingClientRect();
          const card = p.querySelector('.a1vg-card');
          const rows = Array.from(document.querySelectorAll('#a1vgList .a1vg-row')).map(e => ({ fac: e.getAttribute('data-fac'), lv: e.getAttribute('data-level'), cls: e.className,
            nm: (e.querySelector('.a1vg-lv') || {}).textContent || '', desc: (e.querySelector('.a1vg-desc') || {}).textContent || '',
            btn: e.querySelector('.a1vg-act') ? { text: e.querySelector('.a1vg-act').textContent.replace(/\s+/g, ' ').trim(), disabled: e.querySelector('.a1vg-act').disabled, donate: e.querySelector('.a1vg-act').getAttribute('data-donate') } : null }));
          return { open: !p.classList.contains('a1-hidden'), inView: R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5,
            overflow: { sh: card.scrollHeight, ch: card.clientHeight, sw: card.scrollWidth, cw: card.clientWidth }, text: p.innerText, rows: rows,
            prog: (document.getElementById('a1vgProgTxt') || {}).textContent, stageTxt: (document.getElementById('a1vgStageTxt') || {}).textContent, gold: (document.getElementById('a1vgGold') || {}).textContent,
            menuVisible: !document.getElementById('a1MenuPop').classList.contains('a1-hidden') };
        }""")
        save_probe({'panel': pstate})
        add('[%s] growth-panel-opens-5-rows' % tag, pstate['open'] and len(pstate['rows']) == 5 and [r['fac'] for r in pstate['rows']] == ['well_lamp', 'forge', 'inn', 'east_wall', 'shrine'] and pstate['inView'],
            '열림=%s 행5개 · inView=%s · prog=%r · gold=%r' % (pstate['open'], pstate['inView'], pstate['prog'], pstate['gold']))
        add('[%s] growth-panel-menu-closed' % tag, pstate['menuVisible'] is False, '복구 패널 열 때 메뉴 팝오버 닫힘')
        add('[%s] growth-panel-korean' % tag, len(latin_words(pstate['text'].replace('Lv.', '').replace('G', '').replace('G ', ' '))) <= 1, '영문 단어 %s' % (latin_words(pstate['text'])[:8],))
        add('[%s] growth-panel-ready-buttons' % tag, all(r['btn'] and r['btn']['disabled'] is False and r['btn']['donate'] == r['fac'] for r in pstate['rows']),
            '골드·재료 충분 → 5개 [기부해 복구] 활성')
        g0 = pg.evaluate("() => ({ gold: window.A1.S.gold, ri: window.A1.S.mats.rustIron })")
        pg.evaluate("() => document.querySelector('#a1vgList [data-donate=\"well_lamp\"]').click()")
        pg.wait_for_timeout(450)
        g1 = pg.evaluate("() => ({ gold: window.A1.S.gold, ri: window.A1.S.mats.rustIron, lv: window.Act1VillageGrowth.state().levels, info: window.Act1VillageGrowth.info() })")
        add('[%s] growth-donate-deducts-and-levels' % tag,
            g1['lv']['well_lamp'] == 1 and g1['gold'] == g0['gold'] - 50 and g1['ri'] == g0['ri'] - 3 and g1['info']['partsVisible']['well_lamp'] > 0,
            '우물·가로등 Lv.1 — 골드 %d→%d · 녹슨 철조각 %d→%d · 보이는 부품 %d' % (g0['gold'], g1['gold'], g0['ri'], g1['ri'], g1['info']['partsVisible']['well_lamp']))
        pg.wait_for_timeout(400)   # 기부 가드 0.6초 — 직전 클릭 잠금이 풀린 뒤 연타 검사
        r_dbl = pg.evaluate("() => { const G = window.Act1VillageGrowth; const t0 = Date.now(); const a = G.donate('forge'); const t1 = Date.now(); const b = G.donate('forge'); return { a: a.ok, b: b.ok, bReason: b.reason || null, dt: t1 - t0 }; }")
        add('[%s] growth-donate-double-click-guard' % tag, r_dbl['a'] is True and r_dbl['b'] is False and r_dbl['bReason'] == 'throttled', '연속 2회 → %s' % (r_dbl,))
        pg.evaluate("() => { window.A1.S.gold = 3; window.A1.updateHud(); window.Act1VillageGrowth.render(); }")
        pg.wait_for_timeout(250)
        low = pg.evaluate("() => { const c = window.Act1VillageGrowth.canDonate('inn'); const d = window.Act1VillageGrowth.donate('inn'); const b = document.querySelector('#a1vgList [data-fac=\"inn\"] .a1vg-act'); return { c: c, ok: d.ok, reason: d.reason, btnDisabled: b ? b.disabled : null, desc: (document.querySelector('#a1vgList [data-fac=\"inn\"] .a1vg-desc') || {}).textContent || '' }; }")
        add('[%s] growth-donate-insufficient-guard' % tag, low['c']['ok'] is False and low['ok'] is False and low['c']['lackGold'] > 0 and low['btnDisabled'] is True and '부족' in low['desc'],
            '잔액 3G → 잠금=%s · 부족=%sG · 설명 %r' % (low['btnDisabled'], low['c']['lackGold'], low['desc'][-60:]))
        pg.evaluate("() => { const S = window.A1.S; S.gold = 5000; S.mats.rustIron = 40; S.mats.roughLeather = 40; S.mats.rawMeat = 20; S.mats.herb = 20; S.mats.mushroom = 20; window.A1.updateHud(); window.Act1VillageGrowth.render(); }")
        pg.wait_for_timeout(750)
        prog = []
        for fid in ['well_lamp', 'forge', 'inn', 'east_wall', 'shrine']:
            for _ in range(2):
                pg.wait_for_timeout(700)   # 기부 가드 0.6초 통과용
                r = pg.evaluate("(id) => window.Act1VillageGrowth.donate(id)", fid)
                prog.append((fid, r.get('ok'), r.get('level')))
        vg2 = pg.evaluate("() => ({ info: window.Act1VillageGrowth.info(), st: window.Act1VillageGrowth.state(), saved: localStorage.getItem('darksalt_act1.village_growth_v1') })")
        add('[%s] growth-donate-all-to-lv2' % tag, vg2['info']['totalDone'] == 10 and all(v['level'] == 2 for v in vg2['info']['levels'].values()),
            '기부 10단계 완료 → %s · partsVisible %s' % (prog, vg2['info']['partsVisible']))
        add('[%s] growth-all-parts-visible' % tag, all(v > 0 for v in vg2['info']['partsVisible'].values()), '레벨 2 부품 수 %s' % (vg2['info']['partsVisible'],))
        st_json = json.loads(vg2['saved'] or '{}')
        add('[%s] growth-storage-persisted' % tag, st_json.get('levels', {}).get('well_lamp') == 2 and st_json.get('donated', {}).get('gold', 0) > 0 and st_json.get('v') == 1,
            'localStorage 키 저장 · levels=%s · donated.gold=%s' % (st_json.get('levels'), st_json.get('donated', {}).get('gold')))
        pg.evaluate("() => window.Act1VillageGrowth.close()")
        pg.wait_for_timeout(250)
        closed = pg.evaluate("() => ({ open: window.Act1VillageGrowth.isOpen(), hidden: document.getElementById('a1GrowthPanel').classList.contains('a1-hidden') })")
        add('[%s] growth-panel-close' % tag, closed['open'] is False and closed['hidden'] is True, '닫기 → %s' % (closed,))

        stage('quest-stage auto restore')
        # 빛기둥(광장 0,0.5 · 4m) 자동 강림을 피해 광장 밖으로 옮긴 뒤 퀘스트 단계를 조작한다
        pg.evaluate("() => { window.A1.warp(-3.0, 6.5); window.Act1VillageGrowth.setAllLevels(0); const q = window.A1.S.quest; for (let i = 0; i < q.length; i++) q[i].done = false; }")
        pg.wait_for_timeout(700)
        pg.evaluate("() => { const q = window.A1.S.quest; q[0].done = true; q[1].done = true; }")
        try:
            pg.wait_for_function("() => window.Act1VillageGrowth.state().levels.inn === 1", timeout=12000, polling=200)
        except Exception:
            pass
        a2 = pg.evaluate("() => window.Act1VillageGrowth.state().levels")
        add('[%s] growth-auto-stage2-inn' % tag, a2['inn'] == 1 and a2['well_lamp'] == 0 and a2['forge'] == 0, '2단계 완료 자동 복구 → %s' % (a2,))
        pg.evaluate("() => { const q = window.A1.S.quest; q[2].done = true; }")
        try:
            pg.wait_for_function("() => window.Act1VillageGrowth.state().levels.well_lamp === 1", timeout=12000, polling=200)
        except Exception:
            pass
        pg.wait_for_timeout(150)
        a3 = pg.evaluate("() => window.Act1VillageGrowth.state().levels")
        add('[%s] growth-auto-stage3-well-lamp' % tag, a3['well_lamp'] == 1 and a3['forge'] == 0, '3단계 완료 자동 복구 → %s' % (a3,))
        auto_log = pg.evaluate("() => window.Act1VillageGrowth.state().log.filter(l => l.kind === 'quest').map(l => l.id + ':' + l.lv)")
        add('[%s] growth-auto-log-records' % tag, 'inn:1' in auto_log and 'well_lamp:1' in auto_log, '자동 복구 기록 %s' % (auto_log,))
        # 자동 복구도 저장되는지
        add('[%s] growth-auto-persisted' % tag, pg.evaluate("() => JSON.parse(localStorage.getItem('darksalt_act1.village_growth_v1') || '{}').levels.well_lamp === 1"), '자동 복구 상태 localStorage 반영')
        # QA 가 건드린 퀘스트 완료 플래그 원복(여신 빛기둥 · 강림 컷신이 대화를 막지 않게)
        pg.evaluate("() => { const q = window.A1.S.quest; for (let i = 0; i < q.length; i++) q[i].done = false; }")
        pg.wait_for_timeout(250)
        dismiss_popups(pg)

        stage('innkeeper talk buttons')
        pg.evaluate("() => { window.Act1VillageGrowth.setAllLevels(2); }")
        spot = warp_near_npc(pg, 'innkeeper', 2.4)
        save_probe({'innkeeper_spot': spot})
        add('[%s] innkeeper-reachable' % tag, spot.get('target') == 'npc:innkeeper', '여관 주인 앞 자리 = %s' % (spot,))
        dismiss_cinema(pg)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.npcTalkState().open === true && window.A1.npcTalkState().id === 'innkeeper'", timeout=15000, polling=150)
        pg.wait_for_timeout(400)
        btns = pg.evaluate("() => Array.from(document.querySelectorAll('#npcTalkActions button')).map(b => ({ id: b.id, text: b.textContent.replace(/\\s+/g, ' ').trim() }))")
        add('[%s] innkeeper-talk-2-new-buttons' % tag, any(b['id'] == 'npcActInnRumor' for b in btns) and any(b['id'] == 'npcActVillageGrowth' for b in btns),
            '헬레나 대화 버튼 = %s' % ([b['text'] for b in btns],))
        # [마을 기초 복구] 버튼 → 복구 패널
        pg.evaluate("() => document.getElementById('npcActVillageGrowth').click()")
        pg.wait_for_timeout(400)
        add('[%s] growth-panel-from-innkeeper' % tag, pg.evaluate("() => window.Act1VillageGrowth.isOpen() === true && window.A1.npcTalkState().open === false"), '여관 대화창 [마을 기초 복구] → 패널 열림')
        # Esc 닫기
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))")
        pg.wait_for_timeout(250)
        add('[%s] growth-panel-Esc-closes' % tag, pg.evaluate("() => window.Act1VillageGrowth.isOpen() === false"), 'Esc → 복구 패널 닫힘')

        stage('reload → continue restore')
        pg.reload(wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.A1 && window.A1.booted === true && window.Act1VillageGrowth && window.Act1InnRumors", timeout=90000, polling=250)
        pg.wait_for_timeout(500)
        after = pg.evaluate("() => ({ lv: window.Act1VillageGrowth.state().levels, mode: window.Act1VillageGrowth.info().stage, bootMode: window.A1.saveState ? window.A1.saveState().bootMode : null, saved: !!localStorage.getItem('darksalt_act1.village_growth_v1') })")
        add('[%s] growth-restored-after-reload' % tag, after['lv'] == {'well_lamp': 2, 'forge': 2, 'inn': 2, 'east_wall': 2, 'shrine': 2} and after['saved'] is True,
            '새로고침(이어하기) 뒤 복구 단계 복원 = %s · bootMode=%s' % (after['lv'], after['bootMode']))
    finally:
        crashed = sys.exc_info()[0] is not None
        save_probe({'errors_A': st['errs'], 'net_A': st['net']})
        if not crashed:
            add('[%s] console-errors-0 (desktopA)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


# ─────────────────────────────── PART desktopB — #19 여관 소문 · 떠돌이 상인 ───────────────────────────────
def part_desktopB(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, False, tag + ':B')
    t0 = time.time()

    def stage(s):
        print('[%s B +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village')
        enter_village(pg, tag)
        ir = pg.evaluate("() => window.Act1InnRumors.info()")
        add('[%s] merchant-ready-B' % tag, ir['merchant']['status'] == 'glb' and ir['merchant']['inScene'] is True, '상인 %s · inScene=%s' % (ir['merchant']['status'], ir['merchant']['inScene']))

        # ───────── #19 여관 소문 ─────────
        stage('innkeeper talk → [여관 소문 듣기]')
        look_at(pg, -8.6, -8.4, (0.482, 0.876), 3.4, 1.2)      # 여관 앞 — 소문 패널 뒤로 여관이 보이도록
        spot = {'x': 'look_at', 'target': pg.evaluate("() => window.A1.debugState().hud.interactTarget")}
        if spot['target'] != 'npc:innkeeper':
            spot = warp_near_npc(pg, 'innkeeper', 2.4)
        save_probe({'innkeeper_spot_B': spot})
        dismiss_popups(pg)
        pg.evaluate("() => window.A1.interactNow()")
        pg.wait_for_function("() => window.A1.npcTalkState().open === true && window.A1.npcTalkState().id === 'innkeeper'", timeout=15000, polling=150)
        pg.wait_for_timeout(350)
        add('[%s] innkeeper-rumor-button-injected' % tag, pg.evaluate("() => !!document.getElementById('npcActInnRumor')"), '헬레나 대화창 버튼 주입')
        pg.evaluate("() => document.getElementById('npcActInnRumor').click()")
        pg.wait_for_timeout(450)
        rs0 = pg.evaluate("() => ({ st: window.Act1InnRumors.rumorState(), talkOpen: window.A1.npcTalkState().open })")
        add('[%s] rumors-open-from-innkeeper' % tag, rs0['st']['open'] is True and rs0['st']['dom']['visible'] is True and rs0['talkOpen'] is False and len(rs0['st']['dom']['line']) > 20,
            '소문 열림=%s · 대화창 닫힘=%s · 분류=%r · 순환 %d종' % (rs0['st']['open'], rs0['talkOpen'], rs0['st']['dom']['tag'], len(rs0['st']['rotation'])))
        add('[%s] rumors-rotation-5to6' % tag, 5 <= len(rs0['st']['rotation']) <= 6, '%d종 %s' % (len(rs0['st']['rotation']), [r['id'] for r in rs0['st']['rotation']]))
        rdom = pg.evaluate(r"""() => { const p = document.getElementById('a1InnRumors'); const card = p.querySelector('.a1ir-card'); const CR = card.getBoundingClientRect(); const R = p.getBoundingClientRect();
          const b = document.getElementById('a1irNext').getBoundingClientRect();
          return { open: !p.classList.contains('a1-hidden'), inView: R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5, cardInView: CR.left >= -0.5 && CR.top >= -0.5 && CR.right <= innerWidth + 0.5 && CR.bottom <= innerHeight + 0.5,
            overflow: { sh: card.scrollHeight, ch: card.clientHeight, sw: card.scrollWidth, cw: card.clientWidth }, nextH: Math.round(b.height), text: p.innerText, line: document.getElementById('a1irLine').textContent, tag: document.getElementById('a1irTag').textContent, note: document.getElementById('a1irNote').textContent }; }""")
        add('[%s] rumors-panel-fits' % tag, rdom['open'] and rdom['inView'] and rdom['cardInView'] and rdom['overflow']['sh'] <= rdom['overflow']['ch'] + 2 and rdom['nextH'] >= 36,
            'inView=%s overflow=%s 다음버튼높이=%d' % (rdom['inView'], rdom['overflow'], rdom['nextH']))
        add('[%s] rumors-panel-100pct-korean' % tag, len([w for w in latin_words(rdom['text']) if w not in ('Esc', 'E', 'G')]) == 0, '영문(키 표기 제외) %s' % ([w for w in latin_words(rdom['text']) if w not in ('Esc', 'E', 'G')][:6],))
        save_probe({'rumor_dom': {'tag': rdom['tag'], 'line': rdom['line'], 'note': rdom['note']}})
        first = rs0['st']['dom']['line']
        pg.evaluate("() => document.getElementById('a1irNext').click()")
        pg.wait_for_timeout(400)
        rs1 = pg.evaluate("() => window.Act1InnRumors.rumorState()")
        add('[%s] rumors-next-advances' % tag, rs1['dom']['line'] != first and rs1['cursor'] == rs0['st']['cursor'] + 1 and rs1['listened'] == rs0['st']['listened'] + 1,
            '다음 소문 — cursor %d→%d · 들은 수 %d→%d' % (rs0['st']['cursor'], rs1['cursor'], rs0['st']['listened'], rs1['listened']))
        pg.evaluate("() => { const l = document.getElementById('a1irLine'); l.textContent = window.Act1InnRumors.rumorState().rotation[0].text; document.getElementById('a1irTag').textContent = window.Act1InnRumors.rumorState().rotation[0].tag; }")
        pg.wait_for_timeout(120)
        shot(pg, 'act1-inn-rumors-live.png')
        add('[%s] rumors-shot' % tag, os.path.exists(os.path.join(DOWNLOADS, 'act1-inn-rumors-live.png')), 'act1-inn-rumors-live.png')
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
        pg.wait_for_timeout(300)
        add('[%s] rumors-E-closes' % tag, pg.evaluate("() => window.Act1InnRumors.rumorState().open") is False, 'E → 소문 닫힘')
        add('[%s] rumors-storage-persisted' % tag, pg.evaluate("() => !!localStorage.getItem('darksalt_act1.inn_rumors_v1') && window.Act1InnRumors.state().listened >= 2"), 'darksalt_act1.inn_rumors_v1 저장')
        rot_by_stage = {}
        for stg in [0, 3, 5, 7, 9, 10]:
            rot_by_stage[stg] = pg.evaluate("(st) => { const q = window.A1.S.quest; for (let i = 0; i < q.length; i++) q[i].done = i < st; return window.Act1InnRumors.rumorRotation(st).map(r => r.id); }", stg)
        pg.evaluate("() => { const q = window.A1.S.quest; for (let i = 0; i < q.length; i++) q[i].done = false; }")
        save_probe({'rot_by_stage': rot_by_stage})
        add('[%s] rumors-rotation-5to6-all-stages' % tag, all(5 <= len(v) <= 6 for v in rot_by_stage.values()), '단계별 %s' % ({k: len(v) for k, v in rot_by_stage.items()},))

        # ───────── #19 떠돌이 상인 ─────────
        stage('merchant prompt → shop')
        pg.evaluate("() => { window.A1.warp(-6.6, 5.9); window.Act1VillageGrowth.setAllLevels(2); }")
        pg.wait_for_timeout(500)
        dismiss_cinema(pg)
        pg.wait_for_function("() => window.Act1InnRumors.info().merchant.promptOn === true", timeout=12000, polling=150)
        pr0 = pg.evaluate("() => { const b = document.getElementById('a1MerchAct'), p = document.getElementById('a1MerchPrompt'); const r = b.getBoundingClientRect(); return { on: b.classList.contains('is-on'), prompt: p.classList.contains('is-on'), ptxt: p.textContent, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], info: window.Act1InnRumors.info().merchant }; }")
        add('[%s] merchant-prompt-appears-near' % tag, pr0['on'] and pr0['prompt'] and pr0['rect'][2] >= 44 and pr0['rect'][3] >= 44 and '떠돌이 상인' in pr0['ptxt'] and pr0['info']['near'] is True,
            '메달 %s · 프롬프트 %r · 거리 %.2f' % (pr0['rect'], pr0['ptxt'], pr0['info']['dist']))
        add('[%s] merchant-label-visible-near' % tag, pr0['info']['labelVisible'] is True, '이름표 표시=%s' % (pr0['info']['labelVisible'],))
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
        pg.wait_for_timeout(400)
        sh0 = pg.evaluate("() => window.Act1InnRumors.shopState()")
        add('[%s] merchant-E-opens-shop' % tag, sh0['open'] is True and len(sh0['offers']) == 6, 'E → 상점 열림 · %d종' % len(sh0['offers']))
        add('[%s] merchant-6-offers-correct' % tag, [o['key'] for o in sh0['offers']] == ['potion_hp', 'potion_mp', 'mat_iron', 'mat_leather', 'gear_uncommon', 'gear_rare'] and sh0['offers'][4]['type'] == 'gear' and sh0['offers'][4]['rarity'] == 'uncommon',
            '목록 = %s' % ([o['name'] for o in sh0['offers']],))
        dom0 = pg.evaluate(r"""() => { const p = document.getElementById('a1MerchPanel'); const card = p.querySelector('.a1mr-card'); const R = p.getBoundingClientRect();
          const imgs = Array.from(p.querySelectorAll('.a1mr-ico img')).map(i => ({ ok: i.complete && i.naturalWidth > 0, src: i.getAttribute('src') }));
          const svgs = p.querySelectorAll('.a1mr-ico svg').length;
          return { open: !p.classList.contains('a1-hidden'), inView: R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5,
            overflow: { sh: card.scrollHeight, ch: card.clientHeight, sw: card.scrollWidth, cw: card.clientWidth }, imgs: imgs, svgs: svgs,
            rows: Array.from(document.querySelectorAll('#a1mrList .a1mr-row')).map(e => ({ key: e.getAttribute('data-offer'), state: e.getAttribute('data-state'), name: (e.querySelector('.a1mr-nm') || {}).textContent || '', sub: (e.querySelector('.a1mr-sub') || {}).textContent || '', btn: (e.querySelector('.a1mr-buy') || {}).textContent || '', disabled: (e.querySelector('.a1mr-buy') || {}).disabled })),
            gold: (document.getElementById('a1mrGold') || {}).textContent || '', text: p.innerText, Sgold: window.A1.S.gold }; }""")
        save_probe({'shop_dom': dom0})
        add('[%s] shop-panel-in-view' % tag, dom0['open'] and dom0['inView'] and dom0['overflow']['sh'] <= dom0['overflow']['ch'] + 2, 'inView=%s overflow=%s' % (dom0['inView'], dom0['overflow']))
        add('[%s] shop-icons-present' % tag, dom0['svgs'] >= 4 and all(i['ok'] for i in dom0['imgs']), '컬러 SVG %d · 실사 PNG %s' % (dom0['svgs'], dom0['imgs']))
        add('[%s] shop-gold-linked' % tag, dom0['gold'].replace(' ', '') == '보유%dG' % dom0['Sgold'], '패널 %r ↔ S.gold %d' % (dom0['gold'], dom0['Sgold']))
        add('[%s] shop-100pct-korean' % tag, len([w for w in latin_words(dom0['text']) if w not in ('HP', 'MP', 'Esc', 'G')]) == 0, '영문(능력치·키 표기 제외) %s' % ([w for w in latin_words(dom0['text']) if w not in ('HP', 'MP', 'Esc', 'G')][:8],))

        pg.evaluate("() => { window.A1.S.gold = 600; window.A1.updateHud(); }")
        pg.wait_for_timeout(450)
        b0 = pg.evaluate("() => ({ gold: window.A1.S.gold, hp: window.A1.S.potions.hp | 0, ri: window.A1.S.mats.rustIron | 0 })")
        pg.evaluate("() => document.querySelector('#a1mrList [data-buy=\"potion_hp\"]').click()")
        pg.wait_for_timeout(560)
        b1 = pg.evaluate("() => ({ gold: window.A1.S.gold, hp: window.A1.S.potions.hp | 0 })")
        add('[%s] shop-buy-potion' % tag, b1['gold'] == b0['gold'] - 22 and b1['hp'] == b0['hp'] + 1, 'HP 물약 구매 — 골드 %d→%d · 물약 %d→%d' % (b0['gold'], b1['gold'], b0['hp'], b1['hp']))
        pg.evaluate("() => document.querySelector('#a1mrList [data-buy=\"mat_iron\"]').click()")
        pg.wait_for_timeout(560)
        b2 = pg.evaluate("() => ({ gold: window.A1.S.gold, ri: window.A1.S.mats.rustIron | 0 })")
        add('[%s] shop-buy-mats' % tag, b2['gold'] == b1['gold'] - 30 and b2['ri'] == b0['ri'] + 3, '녹슨 철조각 묶음 — 골드 %d→%d · 철조각 %d→%d' % (b1['gold'], b2['gold'], b0['ri'], b2['ri']))
        pg.wait_for_timeout(400)
        gb0 = pg.evaluate("() => ({ gold: window.A1.S.gold, offer: window.Act1InnRumors.shopState().offers[4] })")
        pg.evaluate("() => document.querySelector('#a1mrList [data-buy=\"gear_uncommon\"]').click()")
        pg.wait_for_timeout(560)
        gb1 = pg.evaluate("(gid) => ({ gold: window.A1.S.gold, owned: (window.A1.allOwnedGear() || []).some(it => it.id === gid) })", gb0['offer']['gearId'])
        add('[%s] shop-buy-gear-granted' % tag, gb1['gold'] == gb0['gold'] - gb0['offer']['price'] and gb1['owned'] is True, '%s 구매 — 골드 %d→%d · 보유 %s' % (gb0['offer']['name'], gb0['gold'], gb1['gold'], gb1['owned']))
        rowAfter = pg.evaluate("() => { const e = document.querySelector('#a1mrList [data-offer=\"gear_uncommon\"]'); const b = e.querySelector('.a1mr-buy'); return { state: e.getAttribute('data-state'), disabled: b.disabled, txt: b.textContent.replace(/\\s+/g, ' ').trim(), sub: e.querySelector('.a1mr-sub').textContent }; }")
        add('[%s] shop-gear-owned-guard-row' % tag, rowAfter['state'] == 'blocked' and rowAfter['disabled'] is True and '보유 중' in (rowAfter['txt'] + rowAfter['sub']), '보유 중 → 버튼 잠금 · %r' % (rowAfter['txt'],))
        dup = pg.evaluate("() => window.Act1InnRumors.buyOffer('gear_uncommon')")
        add('[%s] shop-gear-owned-guard-api' % tag, dup.get('ok') is False and dup.get('reason') == '보유 중', '중복 구매 시도 → %s' % (dup,))
        pg.evaluate("() => { window.A1.S.gold = 500; window.A1.updateHud(); }")
        pg.wait_for_timeout(560)
        dbl = pg.evaluate("() => { const a = window.Act1InnRumors.buyOffer('potion_mp'); const b = window.Act1InnRumors.buyOffer('potion_mp'); return { a: a.ok, b: b.ok, bReason: b.reason || null }; }")
        add('[%s] shop-double-click-guard' % tag, dbl['a'] is True and dbl['b'] is False and dbl['bReason'] == 'throttled', '연속 2회 → %s' % (dbl,))
        pg.evaluate("() => { window.A1.S.gold = 5; window.A1.updateHud(); }")
        pg.wait_for_timeout(450)
        poor = pg.evaluate("() => { const b = document.querySelector('#a1mrList [data-buy=\"potion_hp\"]'); const api = window.Act1InnRumors.buyOffer('potion_hp'); return { disabled: b.disabled, sub: b.parentElement.querySelector('.a1mr-sub').textContent, ok: api.ok, reason: api.reason }; }")
        add('[%s] shop-insufficient-gold-guard' % tag, poor['disabled'] is True and poor['ok'] is False and poor['reason'] == '골드 부족' and '골드 부족' in poor['sub'], '잔액 5G → %s' % (poor,))
        rare = pg.evaluate("() => { const A = window.Act1InnRumors; A.setForceRare(true); window.A1.S.gold = 2000; window.A1.updateHud(); return A.shopState().offers[5]; }")
        add('[%s] shop-rare-available-when-in-stock' % tag, rare['can'] is True and rare['price'] == 265 and rare['rarity'] == 'rare', '희귀 물건 = %s (%s G)' % (rare['name'], rare['price']))
        pg.wait_for_timeout(700)
        rb = pg.evaluate("() => { const r = window.Act1InnRumors.buyOffer('gear_rare'); return { r: r, after: window.Act1InnRumors.shopState().offers[5], soldDay: window.Act1InnRumors.shopState().soldRareDay }; }")
        add('[%s] shop-rare-buy-once-per-day' % tag, rb['r'].get('ok') is True and rb['after']['can'] is False and rb['after']['why'] == '오늘 품절' and len(rb['soldDay']) == 8,
            '희귀 구매 → %s · 재고 %s' % (rb['r'].get('detail'), rb['after']['why']))
        pg.wait_for_timeout(500)
        rb2 = pg.evaluate("() => window.Act1InnRumors.buyOffer('gear_rare')")
        add('[%s] shop-rare-soldout-guard' % tag, rb2.get('ok') is False and rb2.get('reason') == '오늘 품절', '재구매 시도 → %s' % (rb2,))
        rnone = pg.evaluate("() => { window.Act1InnRumors.setForceRare(false); const o = window.Act1InnRumors.shopState().offers[5]; window.Act1InnRumors.setForceRare(null); return o; }")
        add('[%s] shop-rare-sometimes-absent' % tag, rnone['soldOut'] is True and rnone['can'] is False and rnone['why'] == '오늘은 없음', '희귀 없는 날 → %r' % (rnone['name'],))
        pg.evaluate("() => { window.Act1InnRumors.setForceRare(true); }")
        pg.wait_for_timeout(350)
        pg.evaluate("() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true }))")
        pg.wait_for_timeout(300)
        add('[%s] shop-E-closes' % tag, pg.evaluate("() => window.Act1InnRumors.info().shopOpen") is False, 'E → 상점 닫힘')
        add('[%s] shop-storage-persisted' % tag, pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('darksalt_act1.inn_rumors_v1') || '{}'); return !!(s.shop && s.shop.bought >= 4 && s.shop.soldRareDay); }"), 'darksalt_act1.inn_rumors_v1 · bought·soldRareDay 저장')

        stage('capture merchant live')
        pg.evaluate("() => { window.A1.S.gold = 120; window.A1.updateHud(); window.Act1InnRumors.setForceRare(true); }")
        look_at(pg, -6.6, 4.4, (0.72, 0.7), 1.9, side=-1.55, cam=5.8)
        pg.wait_for_timeout(250)
        dismiss_cinema(pg)
        pg.evaluate("() => window.Act1InnRumors.openShop()")
        pg.wait_for_timeout(450)
        pg.evaluate("() => { window.A1.forceVillageRender(); }")
        pg.wait_for_timeout(250)
        shot(pg, 'act1-wandering-merchant-live.png')
        add('[%s] merchant-shot' % tag, os.path.exists(os.path.join(DOWNLOADS, 'act1-wandering-merchant-live.png')), 'act1-wandering-merchant-live.png')
        pg.evaluate("() => window.Act1InnRumors.closeShop()")
        pg.wait_for_timeout(200)

        stage('growth level 2 → after shots + montage')
        pg.evaluate("() => window.Act1VillageGrowth.setAllLevels(2)")
        pg.wait_for_timeout(250)
        vgA = pg.evaluate("() => window.Act1VillageGrowth.info()")
        add('[%s] growth-lv2-all-visible' % tag, all(v > 0 for v in vgA['partsVisible'].values()), 'partsVisible=%s' % (vgA['partsVisible'],))
        after_shots = {}
        set_hud_visible(pg, False)
        for key, tx, tz, bd, dist, side in VIEWS:
            look_at(pg, tx, tz, bd, dist, side)
            after_shots[key] = shot(pg, 'after_%s.png' % key, out_dir=TMP)
        set_hud_visible(pg, True)
        try:
            montage(after_shots, os.path.join(DOWNLOADS, 'act1-village-growth-before-after.png'))
            add('[%s] growth-montage-saved' % tag, os.path.exists(os.path.join(DOWNLOADS, 'act1-village-growth-before-after.png')), 'act1-village-growth-before-after.png')
        except Exception as e_m:
            add('[%s] growth-montage-saved' % tag, False, 'montage err: %s' % (e_m,))
    finally:
        crashed = sys.exc_info()[0] is not None
        save_probe({'errors_B': st['errs'], 'net_B': st['net']})
        if not crashed:
            add('[%s] console-errors-0 (desktopB)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


def montage(after_shots, out_path):
    from PIL import Image, ImageDraw, ImageFont
    keys = ['well', 'forge', 'inn', 'east', 'shrine']
    labels = {'well': '우물 · 가로등', 'forge': '대장간 화덕', 'inn': '여관 정비', 'east': '동쪽 목책 · 망루', 'shrine': '모닥불 성소'}
    cells = []
    for k in keys:
        bp = os.path.join(TMP, 'before_%s.png' % k)
        b = Image.open(bp).convert('RGB')
        a = Image.open(after_shots[k]).convert('RGB')
        cw, ch = 440, 275      # 1440×900 전체 프레임(16:10) 그대로 축소 — HUD 숨김 캡처
        cells.append((k, b.resize((cw, ch), Image.LANCZOS), a.resize((cw, ch), Image.LANCZOS)))
    pad, top, lab_h = 10, 66, 34
    W = pad + len(keys) * (cw + pad)
    Hh = top + 2 * (ch + lab_h + pad) + pad
    im = Image.new('RGB', (W, Hh), (13, 11, 9))
    dr = ImageDraw.Draw(im)
    try:
        f_big = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 26)
        f_mid = ImageFont.truetype('/workspace/.fonts/NanumGothic-Bold.ttf', 20)
        f_sm = ImageFont.truetype('/workspace/.fonts/NanumGothic-Regular.ttf', 14)
    except Exception:
        f_big = f_mid = f_sm = ImageFont.load_default()
    dr.text((pad + 4, 10), '1막 고향 마을 기초 복구 5종 — 복구 전(위) / 복구·진화 Lv.2(아래)', font=f_big, fill=(242, 220, 166))
    dr.text((pad + 4, 42), '우물·가로등 · 대장간 화덕 · 여관 정비 · 동쪽 목책·망루 · 모닥불 성소  (헤드리스 Chromium 캡처)', font=f_sm, fill=(170, 157, 131))
    for i, (k, b, a) in enumerate(cells):
        x = pad + i * (cw + pad)
        y1 = top
        im.paste(b, (x, y1))
        dr.rectangle([x, y1, x + cw - 1, y1 + ch - 1], outline=(120, 92, 46), width=2)
        dr.text((x + 8, y1 + 8), 'Lv.0 · 복구 전', font=f_sm, fill=(246, 220, 160))
        y2 = y1 + ch + pad
        dr.text((x + 2, y2), labels[k], font=f_mid, fill=(242, 220, 166))
        y3 = y2 + lab_h
        im.paste(a, (x, y3))
        dr.rectangle([x, y3, x + cw - 1, y3 + ch - 1], outline=(242, 220, 166), width=2)
        dr.text((x + 8, y3 + 8), 'Lv.2 · 복구 완료', font=f_sm, fill=(246, 220, 160))
    im.save(out_path, quality=92)


# ─────────────────────────────── PART mobile 844×390 ───────────────────────────────
def part_mobile(pw, base, tag):
    br, ctx, pg, st = open_page(pw, base, True, tag + ':M')
    t0 = time.time()

    def stage(s):
        print('[%s M +%.1fs] %s' % (tag, time.time() - t0, s), flush=True)
    try:
        stage('enter village (mobile)')
        enter_village(pg, tag)
        pg.evaluate("() => { window.A1.S.gold = 140; window.A1.updateHud(); window.Act1InnRumors.setForceRare(true); window.A1.warp(-6.6, 5.9); }")
        pg.wait_for_timeout(600)
        dismiss_cinema(pg)
        pg.wait_for_function("() => window.Act1InnRumors.info().merchant.promptOn === true", timeout=12000, polling=150)
        pr = pg.evaluate("() => { const b = document.getElementById('a1MerchAct'); const r = b.getBoundingClientRect(); return { on: b.classList.contains('is-on'), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], vw: innerWidth, vh: innerHeight }; }")
        add('[%s] mobile-merchant-medal-on-screen' % tag, pr['on'] and pr['rect'][2] >= 44 and pr['rect'][0] >= 0 and pr['rect'][1] >= 0 and pr['rect'][0] + pr['rect'][2] <= pr['vw'] and pr['rect'][1] + pr['rect'][3] <= pr['vh'], '메달 %s / %dx%d' % (pr['rect'], pr['vw'], pr['vh']))
        pg.evaluate("() => document.getElementById('a1MerchAct').click()")
        pg.wait_for_timeout(450)
        dm = pg.evaluate(r"""() => { const p = document.getElementById('a1MerchPanel'); const card = p.querySelector('.a1mr-card'); const R = p.getBoundingClientRect(); const CR = card.getBoundingClientRect();
          return { open: !p.classList.contains('a1-hidden'), inView: R.left >= -0.5 && R.top >= -0.5 && R.right <= innerWidth + 0.5 && R.bottom <= innerHeight + 0.5,
            cardInView: CR.left >= -0.5 && CR.top >= -0.5 && CR.right <= innerWidth + 0.5 && CR.bottom <= innerHeight + 0.5,
            overflow: { sh: card.scrollHeight, ch: card.clientHeight, sw: card.scrollWidth, cw: card.clientWidth }, rows: document.querySelectorAll('#a1mrList .a1mr-row').length }; }""")
        add('[%s] mobile-shop-panel-fits' % tag, dm['open'] and dm['inView'] and dm['cardInView'] and dm['rows'] == 6 and dm['overflow']['sw'] <= dm['overflow']['cw'] + 2,
            'inView=%s cardInView=%s overflow=%s rows=%d' % (dm['inView'], dm['cardInView'], dm['overflow'], dm['rows']))
        # 모바일 가로 안내 팁(가로 전체화면으로 즐기려면…)은 패널을 가리므로 캡처 직전에 숨긴다
        pg.evaluate("() => { for (const e of document.querySelectorAll('body > *')) { if (e.id && /a1GrowthPanel|a1MerchPanel|a1InnRumors/.test(e.id)) continue; if (e.textContent && e.textContent.indexOf('가로 전체화면으로 즐기려면') >= 0 && !e.querySelector('.a1mr-card')) e.style.display = 'none'; } }")
        pg.wait_for_timeout(150)
        shot(pg, 'act1-inn-growth-mobile.png')
        pg.evaluate("() => { window.Act1InnRumors.closeShop(); window.Act1InnRumors.openRumors(); }")
        pg.wait_for_timeout(400)
        rm = pg.evaluate(r"""() => { const p = document.getElementById('a1InnRumors'); const card = p.querySelector('.a1ir-card'); const CR = card.getBoundingClientRect();
          return { open: !p.classList.contains('a1-hidden'), cardInView: CR.left >= -0.5 && CR.top >= -0.5 && CR.right <= innerWidth + 0.5 && CR.bottom <= innerHeight + 0.5, overflow: { sh: card.scrollHeight, ch: card.clientHeight } }; }""")
        add('[%s] mobile-rumors-panel-fits' % tag, rm['open'] and rm['cardInView'], 'cardInView=%s overflow=%s' % (rm['cardInView'], rm['overflow']))
        pg.evaluate("() => window.Act1InnRumors.closeRumors()")
        pg.wait_for_timeout(200)
        pg.evaluate("() => { window.A1.S.gold = 100; window.A1.S.mats.rustIron = 6; window.Act1VillageGrowth.open(); }")
        pg.wait_for_timeout(400)
        gm = pg.evaluate(r"""() => { const p = document.getElementById('a1GrowthPanel'); const card = p.querySelector('.a1vg-card'); const CR = card.getBoundingClientRect();
          return { open: !p.classList.contains('a1-hidden'), cardInView: CR.left >= -0.5 && CR.top >= -0.5 && CR.right <= innerWidth + 0.5 && CR.bottom <= innerHeight + 0.5, overflow: { sh: card.scrollHeight, ch: card.clientHeight, sw: card.scrollWidth, cw: card.clientWidth }, rows: document.querySelectorAll('#a1vgList .a1vg-row').length }; }""")
        add('[%s] mobile-growth-panel-fits' % tag, gm['open'] and gm['cardInView'] and gm['rows'] == 5 and gm['overflow']['sw'] <= gm['overflow']['cw'] + 2, 'cardInView=%s overflow=%s' % (gm['cardInView'], gm['overflow']))
        shot(pg, 'act1-village-growth-mobile.png')
        pg.evaluate("() => window.Act1VillageGrowth.close()")
    finally:
        crashed = sys.exc_info()[0] is not None
        save_probe({'errors_M': st['errs'], 'net_M': st['net']})
        if not crashed:
            add('[%s] console-errors-0 (mobile)' % tag, len(st['errs']) == 0, 'errs=%s · net(별도)=%s' % (st['errs'][:4], st['net'][:4]))
        try:
            ctx.close()
        except Exception:
            pass
        close_quiet(br)


def main():
    part = (os.environ.get('QP_PART') or 'all').lower()
    tag = '19·21'
    static_checks()
    srv, port = H.start_server(ROOT)
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as pw:
        for name, fn in [('desktopa', part_desktopA), ('desktopb', part_desktopB), ('mobile', part_mobile)]:
            if part != name and part != 'all':
                continue
            ok = False
            for attempt in range(1, 3):
                try:
                    fn(pw, base, '%s#%d' % (tag, attempt))
                    ok = True
                    break
                except Exception as e:
                    msg = str(e)[:200]
                    print('[%s] %s attempt %d failed: %s' % (tag, name, attempt, msg), flush=True)
                    save_probe({'last_error': '%s#%d: %s' % (name, attempt, msg)})
                    if 'Timeout' not in msg and 'Timeout' not in type(e).__name__ and 'crash' not in msg.lower() and 'closed' not in msg.lower():
                        break
            if not ok:
                print('[%s] %s did not finish' % (tag, name), flush=True)
    srv.shutdown()
    fails = [r['name'] for r in ALL_RESULTS if not r['ok']]
    print('\n==== %d PASS / %d FAIL ====' % (len(ALL_RESULTS) - len(fails), len(fails)), flush=True)
    if fails:
        print('FAILS:', fails, flush=True)
    return 0 if not fails else 1


if __name__ == '__main__':
    sys.exit(main())
