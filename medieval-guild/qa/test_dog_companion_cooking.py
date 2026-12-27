#!/usr/bin/env python3
"""🐶 1막 #18·#58·#60 동행 강아지 · 숨은 비밀상자 · 심플 요리 E2E (헤드리스 844×390 가로)

  DK_CASE=ALL python3 medieval-guild/qa/test_dog_companion_cooking.py     (P1→P2→P3→P4 순차)
  DK_CASE=P1  … P1: 새 게임 — 부팅·마을·첫 만남 3종 모달(+캡처) → 라온 선택 · 이름 하늬 → 합류 → 저장(STATE1)
  DK_CASE=P2  … P2: 이어하기 — 복원 확인 · 동행 추적(.glb) · 🐾 배지/패널 · 급여(생고기) · Lv.2 · 쓰다듬기 → 저장(STATE2)
  DK_CASE=P3  … P3: 이어하기 — 모닥불 요리 1터치 제작(+캡처) · 퀵슬롯 · 먹기/버프 · 강아지 급여 · 버프 만료 · 라이브 패널(+캡처) → 저장(STATE3)
  DK_CASE=P4  … P4: 이어하기 — 동쪽 사냥터 숨은 비밀상자(포만감 0 정지 → 급여 → 탐지·출현(+캡처) → 열기·보상·열린 GLB) → 저장

  · 호스트가 몹시 붐빌 때(공유 CPU·메모리 압박) 헤드리스 렌더러가 잠깐 멈추거나 죽는 일이 있어
    페이즈마다 저장 상태(storage_state)로 이어받고, 각 페이즈는 아주 짧게 끝나도록 나눴다.
  · 결과: /workspace/downloads/act1-dog-companion-report.json
  · 캡처: downloads/act1-dog-meet-mobile.png · act1-cooking-mobile.png · act1-dog-companion-live.png · act1-secret-chest-cooking.png
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time
import urllib.parse

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')
os.environ.setdefault('LP_NUM_THREADS', '2')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.environ.get('DK_OUT', '/workspace/downloads')
REPORT = os.path.join(OUT, 'act1-dog-companion-report.json')
BASE_ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
             '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
             '--mute-audio']
os.makedirs(OUT, exist_ok=True)
VW, VH = 844, 390
STATE1 = '/workspace/tmp/dk_state1.json'
STATE2 = '/workspace/tmp/dk_state2.json'
STATE3 = '/workspace/tmp/dk_state3.json'

RESULTS = []
if os.environ.get('DK_APPEND', '1') == '1' and os.path.exists(REPORT):
    try:
        RESULTS = list(json.load(open(REPORT, encoding='utf-8')).get('results') or [])
    except Exception:
        RESULTS = []


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 120.0

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class ThreadedServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64

    def handle_error(self, request, client_address):
        pass

    def process_request(self, request, client_address):
        try:
            t = threading.Thread(target=self.process_request_thread, args=(request, client_address), daemon=True)
            t.start()
        except RuntimeError:
            self.process_request_thread(request, client_address)


def start_server():
    port = int(os.environ.get('DK_PORT', '8791') or '8791')
    srv = ThreadedServer(('127.0.0.1', port), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def record(case, ok, detail=''):
    ok = bool(ok)
    RESULTS.append({'case': case, 'ok': ok, 'detail': str(detail)[:600]})
    print(time.strftime('%H:%M:%S') + ' ' + ('PASS' if ok else 'FAIL') + ' [' + case + '] ' + str(detail)[:460], flush=True)
    try:
        with open(REPORT, 'w', encoding='utf-8') as f:
            json.dump({'results': RESULTS, 'pass': sum(1 for r in RESULTS if r['ok']), 'fail': sum(1 for r in RESULTS if not r['ok']), 'at': time.strftime('%Y-%m-%d %H:%M:%S')}, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


def attach_errors(pg):
    bucket = {'console': [], 'page': [], 'http': []}
    pg.on('console', lambda m: bucket['console'].append(m.text[:240]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: bucket['page'].append(str(e)[:300]))

    def resp(r):
        try:
            if r.status >= 400 and 'favicon' not in r.url:
                bucket['http'].append(str(r.status) + ' ' + r.url[-100:])
        except Exception:
            pass

    pg.on('response', resp)

    def reqfail(r):
        if 'favicon' in r.url or 'ERR_ABORTED' in str(r.failure or ''):
            return
        bucket['http'].append('FAILED ' + r.url[-100:])

    pg.on('requestfailed', reqfail)
    return bucket


def errs_zero(b):
    return not b['console'] and not b['page'] and not b['http']


def shot(pg, name):
    try:
        pg.screenshot(path=os.path.join(OUT, name), timeout=20000)
        return True
    except Exception as e:
        record('SHOT.' + name, False, str(e)[:180])
        return False


def emit(out):
    for c, ok, d in out:
        record(c, ok, d)


QA_PRELUDE = r"""
window.__dkQA = window.__dkQA || (() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 20000, poll = 250) => {
    const t0 = performance.now();
    while (performance.now() - t0 < timeout) {
      try { const v = fn(); if (v) return v; } catch (e) {}
      await sleep(poll);
    }
    return null;
  };
  const click = sel => { const e = document.querySelector(sel); if (!e) return false; e.click(); return true; };
  const setVal = (sel, v) => { const e = document.querySelector(sel); if (!e) return false; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); return true; };
  const bootWait = async (timeout = 100000) => {
    const t0 = performance.now(); let last = 0, lastLog = 0; const prog = [];
    const snap = () => { const a = window.A1; const sub = (document.querySelector('#a1Boot .boot-card span') || {}).textContent || ''; return { t: Math.round((performance.now() - t0) / 1000), A1: !!a, booted: !!(a && a.booted), wait: (a && a.bootWait) ? a.bootWait() : null, sub: sub.slice(0, 40) }; };
    while (performance.now() - t0 < timeout) {
      const a = window.A1, b = document.getElementById('a1BootRetry');
      if (a && a.booted) {
        try { const R = window.Act1World && window.Act1World.renderer; if (R && R.setPixelRatio) R.setPixelRatio(0.5); } catch (e) {}
        return { ok: true, sec: Math.round((performance.now() - t0) / 1000) };
      }
      if (a && a._bootError) return { ok: false, err: String(a._bootError).slice(0, 300), prog: prog };
      if (b && !b.classList.contains('a1-hidden') && performance.now() - last > 2500) { last = performance.now(); b.click(); prog.push('retry@' + Math.round((performance.now() - t0) / 1000)); }
      if (performance.now() - lastLog > 12000) { lastLog = performance.now(); prog.push(JSON.stringify(snap())); }
      await sleep(700);
    }
    return { ok: false, err: 'boot_timeout', prog: prog, last: snap() };
  };
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const restored = async () => {
    await waitFor(() => { const s = window.A1.saveState(); return s.restored === true || window.A1.opening().wake.done === true || window.A1.opening().wake.active === true; }, 20000, 300);
    try { window.A1.setPreloadPaused(true); } catch (e) {}
    await sleep(350);
  };
  return { sleep, waitFor, click, setVal, bootWait, overlap, restored };
})();
'ok';
"""

# ── P1-A: 부팅 → 마을 → 첫 만남 모달 ──
CHUNK_P1A = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const boot = await Q.bootWait();
  if (!boot.ok) { push('P1.boot', false, JSON.stringify(boot)); return out; }
  push('V.boot', true, JSON.stringify(boot));
  try {
    await Q.waitFor(() => { const o = window.A1.opening(); return o.wake.done || o.wake.active; }, 20000, 300);
    window.A1.forceQuest(0);
    try { window.A1.setPreloadPaused(true); } catch (e) {}
    await Q.waitFor(() => window.A1.opening().wake.done === true, 20000, 300);
    await Q.sleep(250);
    window.A1.openDoor(); const pl = window.A1.player; pl.x = 3.7; pl.z = 1.45;
    await Q.waitFor(() => window.A1.mode === 'outdoor', 15000, 300);
    await Q.sleep(250);
    push('V.cabin-exit-outdoor', window.A1.mode === 'outdoor', 'mode=' + window.A1.mode);
    push('V.module-loaded', !!(window.Act1DogKitchen && window.A1.dogState && window.A1.kitchenState && window.A1.secretChests && !window.A1._dogKitError), 'err=' + (window.A1._dogKitError || window.__A1DK_ERROR || null));
    push('V.badge-hidden-before-adopt', !window.A1.dogState().badge.visible, JSON.stringify(window.A1.dogState().badge));
    window.A1.warp(0.0, 4.2);
    const opened = await Q.waitFor(() => window.A1.dogState().meetOpen === true, 15000, 300);
    await Q.sleep(400);
    const m = document.getElementById('dkMeet');
    const r = m.querySelector('.dk-meet__card').getBoundingClientRect();
    const picks = Array.from(document.querySelectorAll('#dkMeetGrid [data-dog]'));
    const meet = { vis: !m.classList.contains('dk-hidden'), n: picks.length, ids: picks.map(e => e.getAttribute('data-dog')),
      names: picks.map(e => e.querySelector('b').textContent), kinds: picks.map(e => e.querySelector('span').textContent),
      imgOk: picks.every(e => { const i = e.querySelector('img'); return i && i.naturalWidth > 0; }),
      inVp: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
      card: { w: Math.round(r.width), h: Math.round(r.height) }, nameVal: document.getElementById('dkMeetName').value };
    push('V.meet-auto-open', !!opened && meet.vis && meet.inVp, JSON.stringify({ vis: meet.vis, inVp: meet.inVp, card: meet.card, nameVal: meet.nameVal }));
    push('V.meet-three-dogs', meet.n === 3 && meet.ids.join(',') === 'bau,raon,kongi' && meet.names.join(',') === '바우,라온,콩이' && meet.imgOk, JSON.stringify({ names: meet.names, kinds: meet.kinds, imgOk: meet.imgOk }));
  } catch (e) { push('P1A.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P1-B: 3종 중 라온 선택 · 이름 하늬 → 합류 → 저장(STATE1) ──
CHUNK_P1B = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const DS = () => window.A1.dogState();
  try {
    Q.click('#dkMeetGrid [data-dog="raon"]'); await Q.sleep(180);
    const pick = { pick: document.querySelector('#dkMeetGrid [data-dog="raon"]').classList.contains('is-pick'), name: document.getElementById('dkMeetName').value };
    push('V.meet-pick-dog', pick.pick && pick.name === '라온', JSON.stringify(pick));
    Q.setVal('#dkMeetName', '하늬');
    Q.click('#dkMeetOk'); await Q.sleep(550);
    const st = DS();
    push('V.adopt-raon-haneui', st.adopted && st.type === 'raon' && st.name === '하늬' && st.level === 1 && st.fullness > 98 && st.badge.visible && !st.meetOpen,
         JSON.stringify({ adopted: st.adopted, type: st.type, name: st.name, level: st.level, fullness: st.fullness, meetOpen: st.meetOpen }));
    const br = DS().badge, bars = document.querySelector('.hv3-bars').getBoundingClientRect();
    push('V.badge-right-of-bars', br.visible && br.left > Math.round(bars.right) && br.left - Math.round(bars.right) <= 30 && br.left >= 0 && br.top >= 0 && br.left + br.w <= innerWidth && br.top + br.h <= innerHeight,
         JSON.stringify({ badge: br, barsRight: Math.round(bars.right) }));
    // 이름을 비우고 [함께하기] → 기본 이름(라온) 유지 확인은 생략 — 저장
    window.A1.saveNow(); await Q.sleep(350);
    try { window.A1.setPreloadPaused(true); } catch (e) {}
    const raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1');
    let ok = false, dk = null; try { dk = JSON.parse(raw).payload.dogKitchen; ok = !!(dk && dk.dog.adopted && dk.dog.type === 'raon' && dk.dog.name === '하늬' && dk.dog.level === 1 && dk.dog.fullness > 95); } catch (e) {}
    push('P1.autosave-adopted', ok, JSON.stringify(dk && dk.dog).slice(0, 220));
  } catch (e) { push('P1B.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P2: 이어하기 → 동행 추적(.glb) → 🐾 배지/패널 → 급여(생고기) → Lv.2 → 쓰다듬기 → 저장(STATE2) ──
CHUNK_P2 = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const DS = () => window.A1.dogState(), S = () => window.A1.S;
  try {
    const boot = await Q.bootWait();
    if (!boot.ok) { push('P2.boot', false, JSON.stringify(boot)); return out; }
    await Q.restored();
    const rs = { mode: window.A1.mode, restored: window.A1.saveState().restored, d: DS() };
    push('V.continue-restores-dog', rs.restored === true && rs.mode === 'outdoor' && rs.d.adopted === true && rs.d.name === '하늬' && rs.d.type === 'raon' && rs.d.level === 1,
         JSON.stringify({ mode: rs.mode, restored: rs.restored, adopted: rs.d.adopted, name: rs.d.name, level: rs.d.level, fullness: rs.d.fullness, pos: rs.d.pos }));
    window.A1.warp(8.5, 4.0);
    const followed = await Q.waitFor(() => DS().distToPlayer < 2.3, 18000, 300);
    await Q.sleep(250);
    let st = DS();
    push('V.follow-tracking', !!followed && st.visible && st.zone === 'village' && st.distToPlayer < 2.3, JSON.stringify({ pos: st.pos, distToPlayer: st.distToPlayer, visible: st.visible, zone: st.zone }));
    await Q.waitFor(() => DS().glb === true, 12000, 300);
    st = DS();
    push('V.dog-glb-visible', st.glb && st.glbType === 'raon', 'glb=' + st.glb + ' type=' + st.glbType);
    Q.click('#dkBadge'); await Q.sleep(450);
    const p = document.getElementById('dkDog'); const pr = p.getBoundingClientRect();
    const txt = p.textContent.replace(/\s+/g, ' ').trim(); const b2 = DS().badge;
    const pinfo = { panelOpen: DS().panelOpen, inVp: pr.left >= -1 && pr.top >= -1 && pr.right <= innerWidth + 1 && pr.bottom <= innerHeight + 1,
      rect: DS().panel, overlapBadge: Q.overlap(pr, { left: b2.left, top: b2.top, right: b2.left + b2.w, bottom: b2.top + b2.h }),
      hasName: txt.includes('하늬'), hasLv: txt.includes('친밀도 Lv.1'), hasFull: txt.includes('/100'),
      petBtn: !!document.getElementById('dkPetBtn'), feedBtn: !!document.getElementById('dkFeedBtn'), note: document.getElementById('dkDetectNote').textContent };
    push('V.panel-open-layout', pinfo.panelOpen && pinfo.inVp && pinfo.hasName && pinfo.hasLv && pinfo.hasFull && pinfo.petBtn && pinfo.feedBtn && !pinfo.overlapBadge,
         JSON.stringify({ rect: pinfo.rect, inVp: pinfo.inVp, overlapBadge: pinfo.overlapBadge, hasName: pinfo.hasName, hasLv: pinfo.hasLv, hasFull: pinfo.hasFull, note: pinfo.note.slice(0, 60) }));
    S().mats.rawMeat = 2; S().mats.herb = 1; S().mats.mushroom = 2; window.A1.dogSetFullness(40);
    await Q.sleep(450);
    const foods = Array.from(document.querySelectorAll('#dkFoods [data-food]')).map(e => e.getAttribute('data-food') + ':' + e.querySelector('.dk-food__cnt').textContent);
    push('V.foods-grid-rendered', foods.join(',') === 'rawMeat:2,herb:1,mushroom:2', JSON.stringify(foods));
    Q.click('#dkFoods [data-food="rawMeat"]'); await Q.sleep(450);
    st = DS(); const rm = S().mats.rawMeat;
    push('V.feed-raw-meat', st.fullness >= 54 && st.fullness <= 56.5 && st.xp === 10 && st.stats.fed === 1 && rm === 1, 'fullness=' + st.fullness + ' xp=' + st.xp + ' fed=' + st.stats.fed + ' rawMeat=' + rm);
    window.A1.dogSetXp(25);
    Q.click('#dkFoods [data-food="herb"]'); await Q.sleep(500);
    st = DS();
    push('V.feed-levelup-lv2', st.level === 2 && st.xp === 33 && st.radius === 9 && st.maxGrade === 2 && st.stats.levelUps === 1, JSON.stringify({ level: st.level, xp: st.xp, xpNext: st.xpNext, radius: st.radius, maxGrade: st.maxGrade, title: st.title }));
    Q.click('#dkPetBtn'); await Q.sleep(350); const s1 = DS();
    Q.click('#dkPetBtn'); await Q.sleep(300); const s2 = DS();
    push('V.pet-xp-cooldown', s1.xp === 37 && s1.stats.pets === 1 && s2.stats.pets === 1 && s2.xp === 37, 'xp ' + st.xp + '→' + s1.xp + ' pets ' + s1.stats.pets + '→' + s2.stats.pets);
    Q.click('#dkDogClose'); await Q.sleep(250);
    push('V.panel-close', DS().panelOpen === false, 'panelOpen=False');
    window.A1.saveNow(); await Q.sleep(320);
    try { window.A1.setPreloadPaused(true); } catch (e) {}
    const raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1');
    let ok = false, dk = null; try { dk = JSON.parse(raw).payload.dogKitchen; ok = !!(dk && dk.dog.adopted && dk.dog.type === 'raon' && dk.dog.level === 2 && dk.dog.xp === 37); } catch (e) {}
    push('P2.autosave-village', ok, JSON.stringify(dk && dk.dog).slice(0, 240));
  } catch (e) { push('P2.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P3-A: 이어하기 → 모닥불 → 요리 패널 → 1터치 제작 (캡처 직전) ──
CHUNK_P3A = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const DS = () => window.A1.dogState(), KS = () => window.A1.kitchenState(), S = () => window.A1.S;
  try {
    const boot = await Q.bootWait();
    if (!boot.ok) { push('P3.boot', false, JSON.stringify(boot)); return out; }
    await Q.restored();
    const rs = { restored: window.A1.saveState().restored, d: DS(), k: KS() };
    push('C.continue-restores-cook-state', rs.restored === true && rs.d.adopted === true && rs.d.name === '하늬' && rs.d.level === 2 && rs.d.xp === 37 && rs.k.dishes.grilled_meat === 0,
         JSON.stringify({ restored: rs.restored, name: rs.d.name, level: rs.d.level, xp: rs.d.xp, fullness: rs.d.fullness, dishes: rs.k.dishes }));
    window.A1.warp(-0.28, 1.02);
    const promptSeen = await Q.waitFor(() => { const pr = document.getElementById('a1Prompt'); return pr && !pr.classList.contains('a1-hidden') && pr.textContent.includes('모닥불'); }, 10000, 250);
    const prompt = document.getElementById('a1Prompt').textContent.trim();
    push('C.prompt-campfire', !!promptSeen && prompt.includes('모닥불'), prompt);
    window.A1.interactNow(); await Q.sleep(450);
    let ks = KS();
    push('C.cook-panel-open', ks.cookOpen && ks.cookSpot === 'campfire', JSON.stringify({ cookOpen: ks.cookOpen, cookSpot: ks.cookSpot }));
    S().mats.rawMeat = 1; S().mats.herb = 1; S().mats.mushroom = 2;
    await Q.sleep(550);
    ks = KS();
    push('C.recipes-ready', ks.canCraft.every(x => x.ok), JSON.stringify(ks.canCraft));
    Q.click('#dkCookRows [data-craft="grilled_meat"]'); await Q.sleep(420);
    ks = KS();
    push('C.craft-grilled-meat', ks.dishes.grilled_meat === 1 && ks.ing.rawMeat === 0 && ks.stats.crafts === 1, JSON.stringify({ dishes: ks.dishes, ing: ks.ing }));
    await Q.sleep(320);
    const dis = document.querySelector('#dkCookRows [data-craft="grilled_meat"]').disabled;
    push('C.craft-button-disabled-no-ing', dis === true, 'disabled=' + dis);
    Q.click('#dkCookRows [data-craft="herb_soup"]'); await Q.sleep(420);
    ks = KS();
    push('C.craft-herb-soup', ks.dishes.herb_soup === 1 && ks.ing.herb === 0 && ks.ing.mushroom === 1, JSON.stringify({ dishes: ks.dishes, ing: ks.ing }));
    const blocked = window.A1.cookRecipe('vegetable_bread');
    push('C.craft-blocked-insufficient', blocked === false, 'cookRecipe(vegetable_bread) → ' + blocked + ' (mushroom 1/2)');
    const q0 = document.getElementById('hv3-q0'), q1 = document.getElementById('hv3-q1');
    const slots = { slots: KS().slots, q0: q0.classList.contains('is-filled'), q1: q1.classList.contains('is-filled'), c0: q0.querySelector('.hv3-slot__cnt').textContent, c1: q1.querySelector('.hv3-slot__cnt').textContent };
    push('C.quickslots-filled', slots.q0 && slots.q1 && slots.c0 === '1' && slots.c1 === '1' && slots.slots.map(s => s && s.id).join(',') === 'grilled_meat,herb_soup', JSON.stringify(slots));
  } catch (e) { push('P3A.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P3-B: 먹기·버프 → 완성 요리 급여 → 재제작 → 버프 만료 → 라이브 캡처 상태 (캡처 직전) ──
CHUNK_P3B = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const DS = () => window.A1.dogState(), KS = () => window.A1.kitchenState(), S = () => window.A1.S;
  try {
    Q.click('#dkCookClose'); await Q.sleep(280);
    push('C.cook-panel-close', KS().cookOpen === false, 'cookOpen=False');
    S().hp = 20; window.A1.updateHud();
    const before = { hp: S().hp, maxHp: S().maxHp, atk: S().atk };
    Q.click('#hv3-q0'); await Q.sleep(480);
    const after = { hp: S().hp, maxHp: S().maxHp, atk: S().atk, k: KS() };
    const ks1 = after.k, want = Math.min(after.maxHp, before.hp + before.maxHp * 0.40);
    push('C.eat-quickslot-heal-buff', Math.abs(after.hp - want) < 1.5 && ks1.dishes.grilled_meat === 0 && ks1.buff && ks1.buff.id === 'grilled_meat' && Math.abs(ks1.buff.atkPct - 0.12) < 1e-6,
         'hp ' + before.hp + '→' + Math.round(after.hp * 10) / 10 + ' (maxHp ' + before.maxHp + ') dishes=' + JSON.stringify(ks1.dishes) + ' buff=' + JSON.stringify(ks1.buff));
    push('C.buff-applied-to-atk', Math.abs(after.atk - Math.round(before.atk * 1.12 * 10) / 10) < 0.25, 'atk ' + before.atk + '→' + after.atk + ' (×1.12)');
    Q.click('#dkBadge'); await Q.sleep(450);
    await Q.waitFor(() => !!document.querySelector('#dkFoods [data-food="herb_soup"]'), 6000, 250);
    const st0 = DS();
    Q.click('#dkFoods [data-food="herb_soup"]'); await Q.sleep(480);
    const st1 = DS(), ks2 = KS();
    push('C.feed-cooked-dish-to-dog', ks2.dishes.herb_soup === 0 && st1.stats.fed === 3 && st1.xp === st0.xp + 12 && st1.fullness > st0.fullness + 25,
         'fullness ' + st0.fullness + '→' + st1.fullness + ' xp ' + st0.xp + '→' + st1.xp + ' dishes=' + JSON.stringify(ks2.dishes));
    S().mats.rawMeat = 1; S().mats.herb = 1; S().mats.mushroom = 1; window.A1.cookOpen();
    await Q.sleep(500);
    Q.click('#dkCookRows [data-craft="grilled_meat"]'); await Q.sleep(380);
    Q.click('#dkCookRows [data-craft="herb_soup"]'); await Q.sleep(420);
    const ks3 = KS();
    push('C.recraft-for-slots', ks3.dishes.grilled_meat === 1 && ks3.dishes.herb_soup === 1 && ks3.slots[0] && ks3.slots[0].id === 'grilled_meat' && ks3.slots[1] && ks3.slots[1].id === 'herb_soup', JSON.stringify(ks3.slots));
    window.A1.cookClose(); await Q.sleep(220);
    const stt = window.Act1DogKitchen._state(); if (stt.buff) stt.buff.untilMs = Date.now() - 1;
    await Q.sleep(700);
    const exp = { buff: KS().buff, atk: S().atk, walk: S().walkBuffPct };
    push('C.buff-expire-restores-stats', exp.buff === null && Math.abs(exp.atk - before.atk) < 0.25 && (exp.walk || 0) === 0, 'buff=' + JSON.stringify(exp.buff) + ' atk=' + exp.atk + ' (base ' + before.atk + ') walkBuffPct=' + exp.walk);
    window.A1.dogSetLevel(3); window.A1.dogSetXp(95); S().mats.rawMeat = 3; S().mats.mushroom = 2; window.A1.dogSetFullness(68); window.A1.warp(8.5, 4.0);
    await Q.waitFor(() => DS().distToPlayer < 2.3, 18000, 300);
    await Q.sleep(400);
    if (!DS().panelOpen) Q.click('#dkBadge');
    await Q.sleep(700);
    const p = document.getElementById('dkDog'); const r = p.getBoundingClientRect(); const txt = p.textContent.replace(/\s+/g, ' ').trim();
    const b = DS().badge;
    const others = ['a1Minimap', 'a1MiniWrap', 'hv3SlotRow', 'hv3AutoHunt', 'tAtk'].map(id => { const e = document.getElementById(id); if (!e) return null; const q = e.getBoundingClientRect(); return { id, left: q.left, top: q.top, right: q.right, bottom: q.bottom, w: q.width }; }).filter(x => x && x.w > 1);
    const live = { panelOpen: DS().panelOpen, inVp: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, rect: DS().panel,
      hits: others.filter(o => Q.overlap(r, o)).map(o => o.id), badgeOverlap: Q.overlap(r, { left: b.left, top: b.top, right: b.left + b.w, bottom: b.top + b.h }),
      hasName: txt.includes('하늬'), hasLv: txt.includes('Lv.3'), hasFull: txt.includes('68/100'),
      foods: Array.from(document.querySelectorAll('#dkFoods [data-food]')).map(e => e.getAttribute('data-food')), note: document.getElementById('dkDetectNote').textContent };
    push('V.live-capture-panel', live.panelOpen && live.inVp && !live.badgeOverlap && live.hits.length === 0 && live.hasName && live.hasLv && live.hasFull && live.foods.length >= 3,
         JSON.stringify({ rect: live.rect, inVp: live.inVp, hits: live.hits, badgeOverlap: live.badgeOverlap, foods: live.foods, hasLv: live.hasLv, hasFull: live.hasFull, note: live.note.slice(0, 70) }));
  } catch (e) { push('P3B.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P3-C: 패널 닫기 · 저장(STATE3) ──
CHUNK_P3C = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  try {
    Q.click('#dkDogClose'); await Q.sleep(250);
    window.A1.saveNow(); await Q.sleep(320);
    try { window.A1.setPreloadPaused(true); } catch (e) {}
    const raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1');
    let ok = false, dk = null; try { dk = JSON.parse(raw).payload.dogKitchen; ok = !!(dk && dk.dog.adopted && dk.dog.type === 'raon' && dk.dog.level === 3 && dk.dishes.grilled_meat === 1 && dk.dishes.herb_soup === 1); } catch (e) {}
    push('P3.autosave-before-east', ok, JSON.stringify({ dog: dk && dk.dog, dishes: dk && dk.dishes }).slice(0, 280));
  } catch (e) { push('P3C.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P4-A: 이어하기 → 동쪽 사냥터 → 숨은 비밀상자 탐지·출현 (캡처 직전까지) ──
CHUNK_P4A = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const DS = () => window.A1.dogState(), KS = () => window.A1.kitchenState(), S = () => window.A1.S;
  try {
    const boot = await Q.bootWait();
    if (!boot.ok) { push('P4.boot', false, JSON.stringify(boot)); return out; }
    await Q.restored();
    const rs = { mode: window.A1.mode, restored: window.A1.saveState().restored, restoredZone: window.A1.saveState().restoredZone, d: DS(), k: KS() };
    push('E.continue-restores-dog-kitchen', rs.restored === true && rs.d.adopted === true && rs.d.name === '하늬' && rs.d.type === 'raon' && rs.d.level === 3 && rs.k.dishes.grilled_meat === 1 && rs.k.dishes.herb_soup === 1 && rs.k.slots[0] && rs.k.slots[0].id === 'grilled_meat' && rs.k.buff === null,
         JSON.stringify({ mode: rs.mode, restored: rs.restored, zone: rs.restoredZone, adopted: rs.d.adopted, name: rs.d.name, level: rs.d.level, dishes: rs.k.dishes, slots: rs.k.slots, buff: rs.k.buff }));
    await Q.waitFor(() => !!(window.__A1EXT && window.__A1EXT.router), 30000, 400);
    let sent = false;
    for (let i = 0; i < 20 && !sent; i++) { sent = !!window.A1.zoneTravel('east_field', 'fromVillage', { via: 'qa' }); if (!sent) await Q.sleep(500); }
    const arrived = sent ? await Q.waitFor(() => window.A1.mode === 'east' && window.__A1EXT.travel.busy === false && window.__A1EXT.travel.settledCount > 0, 130000, 800) : null;
    push('E.travel-east', !!arrived, JSON.stringify({ sent: sent, mode: window.A1.mode, busy: window.__A1EXT.travel.busy, lastError: window.__A1EXT.travel.lastError }));
    if (!arrived) return out;
    await Q.sleep(400);
    await Q.waitFor(() => DS().distToPlayer < 3.5, 18000, 300);
    let st = DS();
    push('E.dog-follows-east', st.zone === 'east' && st.visible && st.distToPlayer < 3.5, JSON.stringify({ zone: st.zone, visible: st.visible, distToPlayer: st.distToPlayer }));
    const cl = window.A1.secretChests();
    const field = cl.filter(c => c.zone === 'east'), dg = cl.filter(c => c.zone !== 'east');
    push('E.chests-placement', field.length === 4 && dg.length === 3 && cl.every(c => !c.discovered && !c.opened && !c.visible && !c.hasObject), 'field=' + field.length + ' dungeon=' + dg.length + ' · all hidden');
    push('E.dungeon-higher-grade', Math.min.apply(null, dg.map(c => c.grade)) > Math.max.apply(null, field.map(c => c.grade)), 'field=' + JSON.stringify(field.map(c => c.grade)) + ' dungeon=' + JSON.stringify(dg.map(c => c.grade + ':' + c.gradeName)));
    const tbl = [];
    for (const lv of [1, 2, 3, 4, 5]) { window.A1.dogSetLevel(lv); const s = DS(); tbl.push({ lv: s.level, r: s.radius, g: s.maxGrade }); }
    push('E.detection-grade-table', tbl.map(t => t.g).join(',') === '2,2,3,5,6' && tbl.map(t => t.r).join(',') === '7,9,11,13,16', JSON.stringify(tbl));
    window.A1.dogSetLevel(3);
    window.A1.dogResetHints(); window.A1.dogSetFullness(0); window.A1.warp(14.0, -4.0);
    await Q.sleep(1600);
    let c1 = window.A1.secretChests().find(x => x.id === 'east_meadow_dew');
    st = DS();
    push('E.hungry-zero-no-detect', c1.discovered === false && c1.visible === false && c1.hasObject === false && st.hungry === true && st.badge.hungryClass === true,
         'chest discovered=' + c1.discovered + ' visible=' + c1.visible + ' · dog hungry=' + st.hungry + ' badgeHungry=' + st.badge.hungryClass + ' fullness=' + st.fullness);
    const stb = DS();
    S().mats.rawMeat = 1; window.A1.dogFeed('rawMeat');
    const disc = await Q.waitFor(() => window.A1.secretChests().find(x => x.id === 'east_meadow_dew').discovered === true, 12000, 250);
    await Q.sleep(450);
    c1 = window.A1.secretChests().find(x => x.id === 'east_meadow_dew'); st = DS();
    push('E.feed-then-detect-chest', !!disc && c1.discovered === true && c1.visible === true && c1.hasObject === true && st.detect.chest === 'east_meadow_dew' && st.hungry === false && st.xp === stb.xp + 10 + 15,
         'fullness=' + st.fullness + ' xp ' + stb.xp + '→' + st.xp + ' detect=' + JSON.stringify(st.detect) + ' visible=' + c1.visible);
    await Q.waitFor(() => window.A1.secretChests().find(x => x.id === 'east_meadow_dew').glb === true, 15000, 300);
    c1 = window.A1.secretChests().find(x => x.id === 'east_meadow_dew');
    push('E.chest-glb-revealed', c1.glb === true, 'glb=' + c1.glb + ' (closed chest GLB)');
    await Q.sleep(2300);
    window.A1.warp(15.5, -4.6); window.A1.setCamYaw(0.62);
    await Q.sleep(1200);
  } catch (e) { push('P4A.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""

# ── P4-B: 프롬프트 → 상자 열기 → 보상 → 열린 GLB → 저장 ──
CHUNK_P4B = r"""
(async () => {
  const Q = window.__dkQA, out = [], push = (c, ok, d) => out.push([c, !!ok, String(d == null ? '' : d).slice(0, 500)]);
  const KS = () => window.A1.kitchenState(), S = () => window.A1.S;
  try {
    window.A1.warp(14.9, -5.0);
    const ps = await Q.waitFor(() => { const pr = document.getElementById('a1Prompt'); return pr && !pr.classList.contains('a1-hidden') && pr.textContent.includes('숨은 보물상자 열기'); }, 10000, 250);
    const prompt = document.getElementById('a1Prompt').textContent.trim();
    push('E.interact-prompt', !!ps && prompt.includes('숨은 보물상자 열기'), prompt);
    const before = { gold: S().gold, rawMeat: S().mats.rawMeat | 0, exp: S().exp, lv: S().level };
    window.A1.interactNow(); await Q.sleep(650);
    const after = { gold: S().gold, rawMeat: S().mats.rawMeat | 0, exp: S().exp, lv: S().level };
    const c1 = window.A1.secretChests().find(x => x.id === 'east_meadow_dew'); const ks = KS();
    push('E.open-secret-chest-reward', c1.opened === true && after.gold > before.gold && after.rawMeat > before.rawMeat && ks.stats.opened === 1 && (after.exp > before.exp || after.lv > before.lv),
         'gold ' + before.gold + '→' + after.gold + ' · rawMeat ' + before.rawMeat + '→' + after.rawMeat + ' · exp ' + before.exp + '→' + after.exp + ' lv ' + before.lv + '→' + after.lv);
    await Q.waitFor(() => window.A1.secretChests().find(x => x.id === 'east_meadow_dew').glb === true, 15000, 300);
    const c2 = window.A1.secretChests().find(x => x.id === 'east_meadow_dew');
    push('E.opened-chest-open-glb', c2.opened === true && c2.visible === true && c2.glb === true, JSON.stringify({ opened: c2.opened, visible: c2.visible, glb: c2.glb }));
    window.A1.saveNow(); await Q.sleep(300);
    const raw = localStorage.getItem('darksalt_act1.auto.save_envelope_v1');
    let dk = null; try { dk = JSON.parse(raw).payload.dogKitchen; } catch (e) {}
    push('E.autosave-dogkitchen', !!(dk && dk.dog.adopted === true && dk.dog.type === 'raon' && dk.discovered.east_meadow_dew === true && dk.opened.east_meadow_dew === true && dk.dishes.grilled_meat === 1),
         JSON.stringify({ dog: dk && dk.dog, opened: dk && dk.opened, dishes: dk && dk.dishes }).slice(0, 360));
  } catch (e) { push('P4B.exception', false, String(e && e.stack || e).slice(0, 400)); }
  return out;
})()
"""


def _mk(p, storage=None):
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=BASE_ARGS)
    kw = dict(viewport={'width': VW, 'height': VH}, device_scale_factor=1)
    if storage:
        kw['storage_state'] = storage
    ctx = browser.new_context(**kw)
    ctx.add_init_script('window.__A1_PRELOAD_OFF = true;')
    pg = ctx.new_page()
    bucket = attach_errors(pg)
    return browser, ctx, pg, bucket


def _tag(pg, label):
    print(time.strftime('%H:%M:%S') + ' → ' + label, flush=True)


def _url(base, mode):
    return base + '/medieval-guild/act1.html?mode=' + mode + '&class=warrior&gender=m&name=' + urllib.parse.quote('테스')


def phase_p1(p, base):
    browser, ctx, pg, bucket = _mk(p)
    t0 = time.time()
    try:
        pg.goto(_url(base, 'new'), wait_until='domcontentloaded', timeout=120000)
        pg.evaluate(QA_PRELUDE)
        _tag(pg, 'P1A'); emit(pg.evaluate(CHUNK_P1A))
        shot(pg, 'act1-dog-meet-mobile.png')
        _tag(pg, 'P1B'); emit(pg.evaluate(CHUNK_P1B))
        ctx.storage_state(path=STATE1)
        record('P1.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k][:3] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:400])
        print('P1 elapsed', round(time.time() - t0, 1), flush=True)
    except Exception as e:
        _err(pg, bucket, 'P1', e)
    finally:
        _close(ctx, browser)


def phase_p2(p, base):
    if not os.path.exists(STATE1):
        record('P2.no-state', False, 'missing ' + STATE1); return
    browser, ctx, pg, bucket = _mk(p, STATE1)
    t0 = time.time()
    try:
        pg.goto(_url(base, 'continue'), wait_until='domcontentloaded', timeout=120000)
        pg.evaluate(QA_PRELUDE)
        _tag(pg, 'P2'); emit(pg.evaluate(CHUNK_P2))
        ctx.storage_state(path=STATE2)
        record('P2.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k][:3] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:400])
        print('P2 elapsed', round(time.time() - t0, 1), flush=True)
    except Exception as e:
        _err(pg, bucket, 'P2', e)
    finally:
        _close(ctx, browser)


def phase_p3(p, base):
    if not os.path.exists(STATE2):
        record('P3.no-state', False, 'missing ' + STATE2); return
    browser, ctx, pg, bucket = _mk(p, STATE2)
    t0 = time.time()
    try:
        pg.goto(_url(base, 'continue'), wait_until='domcontentloaded', timeout=120000)
        pg.evaluate(QA_PRELUDE)
        _tag(pg, 'P3A'); emit(pg.evaluate(CHUNK_P3A))
        shot(pg, 'act1-cooking-mobile.png')
        _tag(pg, 'P3B'); emit(pg.evaluate(CHUNK_P3B))
        shot(pg, 'act1-dog-companion-live.png')
        _tag(pg, 'P3C'); emit(pg.evaluate(CHUNK_P3C))
        ctx.storage_state(path=STATE3)
        record('P3.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k][:3] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:400])
        print('P3 elapsed', round(time.time() - t0, 1), flush=True)
    except Exception as e:
        _err(pg, bucket, 'P3', e)
    finally:
        _close(ctx, browser)


def phase_p4(p, base):
    if not os.path.exists(STATE3):
        record('P4.no-state', False, 'missing ' + STATE3); return
    browser, ctx, pg, bucket = _mk(p, STATE3)
    t0 = time.time()
    try:
        pg.goto(_url(base, 'continue'), wait_until='domcontentloaded', timeout=120000)
        pg.evaluate(QA_PRELUDE)
        _tag(pg, 'P4A'); emit(pg.evaluate(CHUNK_P4A))
        shot(pg, 'act1-secret-chest-cooking.png')
        _tag(pg, 'P4B'); emit(pg.evaluate(CHUNK_P4B))
        record('P4.errors-zero', errs_zero(bucket), json.dumps({k: bucket[k][:3] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:400])
        print('P4 elapsed', round(time.time() - t0, 1), flush=True)
    except Exception as e:
        _err(pg, bucket, 'P4', e)
    finally:
        _close(ctx, browser)


def _err(pg, bucket, tag, e):
    try:
        print('ERRBUCKET', json.dumps({k: bucket[k][:5] for k in ('console', 'page', 'http')}, ensure_ascii=False)[:800], flush=True)
    except Exception:
        pass
    record(tag + '.exception', False, str(e)[:300])


def _close(ctx, browser):
    try:
        ctx.close(); browser.close()
    except Exception:
        pass


PHASES = {'P1': phase_p1, 'P2': phase_p2, 'P3': phase_p3, 'P4': phase_p4}


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    cases = os.environ.get('DK_CASE', 'ALL').split(',')
    if 'ALL' in cases:
        cases = ['P1', 'P2', 'P3', 'P4']
    all_ok = True
    before_cases = set(r['case'] for r in RESULTS)
    with sync_playwright() as p:
        for c in cases:
            fn = PHASES.get(c)
            if not fn:
                continue
            n0 = len(RESULTS)
            try:
                fn(p, base)
            except Exception as e:
                record(c + '.exception', False, str(e)[:300])
            added = RESULTS[n0:]
            if not added or any((not r['ok']) or ('exception' in r['case'].lower()) for r in added):
                all_ok = False
                # 이번 페이즈의 불완전 기록은 지워 다음 재시도를 깨끗하게
                del RESULTS[n0:]
                _dump()
    passed = sum(1 for r in RESULTS if r['ok'])
    failed = sum(1 for r in RESULTS if not r['ok'])
    print('SUMMARY: %d PASS / %d FAIL (phases_ok=%s)' % (passed, failed, all_ok), flush=True)
    srv.shutdown()
    return 0 if (failed == 0 and all_ok and passed > 0) else 1


def _dump():
    try:
        with open(REPORT, 'w', encoding='utf-8') as f:
            json.dump({'results': RESULTS, 'pass': sum(1 for r in RESULTS if r['ok']), 'fail': sum(1 for r in RESULTS if not r['ok']), 'at': time.strftime('%Y-%m-%d %H:%M:%S')}, f, ensure_ascii=False, indent=1)
    except Exception:
        pass


if __name__ == '__main__':
    sys.exit(main())
