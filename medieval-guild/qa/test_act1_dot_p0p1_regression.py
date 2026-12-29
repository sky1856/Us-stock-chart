#!/usr/bin/env python3
"""DOT 04:30 통합 재검수 P0(저장·경제) · 독립 P1(성능·수명) 회귀 검증 (헤드리스 Chromium).

  python3 qa/test_act1_dot_p0p1_regression.py

  A. act1_shared_stash — depositGear/withdrawGear(persistStash/saveNow 실패 → 롤백 · ok:false · 복제/유실 0)
       · 재료·스킬책도 같은 트랜잭션
       · 일괄 이동 UID 기반 + 중복 요청 차단 (동일 키 2회 → 다른 장비 2개 이동하던 반례)
       · ?mode=new / 새 캐릭터 시작에도 계정 공용 창고 보존
  B. act1_inn_rumors 상점 buyOffer — saveNow/saveState 실패 → 롤백·ok:false
       · 자정 경계: 옛 화면 선택(itemId·price·day)과 실제 구매 재검증(offer-changed) → 새 날짜 재렌더 후 정상 구매
  C. act1_perf_lite — 공유 texture 3 slot: 매핑 테이블로 전 참조 교체 후 1회만 dispose · VRAM 5.3MB(집계 일치)
       · UV channel/transform/mip 보존 · enabled=false 전환 시 shadowMap.autoUpdate 원본 복구
  D. act1_companions 용병 쇼케이스 — A→B→A 빠른 전환 중 stale B 실패 / 옛 A 성공 무시 (실제 act1.html 부트)

  실기기 iPhone FPS·발열은 미측정(헤드리스 Chromium 한정).
"""
import json, os, re, sys, time, functools, http.server, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-dot')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
        '--js-flags=--max-old-space-size=1536', '--mute-audio', '--disable-extensions', '--no-first-run',
        '--disable-background-networking', '--disable-sync']
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
PROBE = os.environ.get('UC_PROBE', '/workspace/work/act1_dot_p0p1_regression_probe.json')
HARNESS = '/medieval-guild/qa/dot_p0p1_harness.html'
ACT1 = '/medieval-guild/act1.html'
RESULTS = []


def add(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)[:800]})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail)[:340], flush=True)


class Q(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0'); super().end_headers()


class TS(socketserver.ThreadingTCPServer):
    allow_reuse_address = True; daemon_threads = True; request_queue_size = 64


def start_server():
    srv = TS(('127.0.0.1', 0), functools.partial(Q, directory=os.path.dirname(MG)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def merge_out(out):
    for it in out or []:
        add(it['name'], it.get('ok'), it.get('detail', ''))


# ═══════════════════════════════════════════════════════════════════════════
# A. 공유 창고 — P0 저장·경제
# ═══════════════════════════════════════════════════════════════════════════
STASH_SETUP = r"""
async () => {
  const { createSaveEnvelope } = await import('../src/act1/save_and_respawn.js');
  const charKey = 'darksalt_act1.auto.save_envelope_v1';
  window.__faults = { saveNowFail:false, stashWriteFail:false, jobWriteFail:false };
  const store = new Map(); window.__store = store;
  window.__ls = {
    getItem(k){ return store.has(k) ? store.get(k) : null; },
    setItem(k,v){
      if (k === 'darksalt_shared_stash_v1' && window.__faults.stashWriteFail) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      if (k === 'darksalt_act1.job_change_v1' && window.__faults.jobWriteFail) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      store.set(k, String(v));
    },
    removeItem(k){ store.delete(k); },
    clear(){ store.clear(); }
  };
  Object.defineProperty(window, 'localStorage', { value: window.__ls, configurable: true });
  const S = {
    classId:'warrior', level:5, gold:500, exp:0, kills:0,
    mats:{ rustIron:5, roughLeather:0, rawMeat:0, herb:0, mushroom:0, steelIngot:0, blueCrystal:0 },
    potions:{ hp:2, mp:1 }, backpack:[], skillBooks:[], quest:[],
    equipped:{ weapon:null, offhand:null, helm:null, armor:null, pants:null, gloves:null, boots:null, cape:null, amulet:null, ring1:null, ring2:null },
    dead:false
  };
  window.__S = S;
  window.__bootMode = null;
  Object.defineProperty(window, '__charSave', {
    configurable: true,
    get(){ const raw = store.get(charKey); return raw ? JSON.stringify(JSON.parse(raw).payload) : null; },
    set(value){ store.set(charKey, JSON.stringify(createSaveEnvelope(JSON.parse(value), { slot:'auto', savedAt:Date.now() }))); }
  });
  window.A1 = {
    S, mode:'outdoor', bagOpen:false, booted:false, player:{x:0,z:0},
    toast(){}, updateHud(){}, openBag(){}, closeBag(){}, recalcStats(){},
    saveState(){ return { bootMode: window.__bootMode || null }; },
    economySnapshot(){
      if (window.__faults.saveNowFail) throw new Error('snapshot failed');
      return { v:1, backpack: S.backpack.map(function(it){ return it && it.id; }), gold: S.gold,
        mats: JSON.parse(JSON.stringify(S.mats)), potions: JSON.parse(JSON.stringify(S.potions)) };
    },
    saveNow(){
      window.__charSave = JSON.stringify(this.economySnapshot());
      return { ok:true };
    },
    allOwnedGear(){ return S.backpack.slice(); }
  };
  window.Act1Wired = { stats: { resetStats(){ return { ok:true }; } } };
  return true;
}
"""

STASH_JS = r"""
async () => {
  const S = window.__S, ST = window.ST, J = window.J, F = window.__faults, store = window.__store;
  const out = []; const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 600) });
  const stashRaw = () => JSON.parse(store.get('darksalt_shared_stash_v1') || 'null');
  const charSaved = () => JSON.parse(window.__charSave || 'null');
  const gearA = { id:'u_battleaxe', name:'전투 도끼', slot:'weapon', rarity:'rare', stats:{atk:12} };
  const gearB = { id:'u_spear', name:'창', slot:'weapon', rarity:'uncommon', stats:{atk:9} };
  const gearC = { id:'r_mace', name:'철퇴', slot:'weapon', rarity:'rare', stats:{atk:15} };

  /* ── 1. depositGear: 창고 저장 실패 → 메모리/캐릭터 원복·ok:false ── */
  ST.qaResetAll(); S.backpack = [gearA]; S.mats.rustIron = 5;
  window.__charSave = JSON.stringify({ backpack:['u_battleaxe'], gold:S.gold, mats:JSON.parse(JSON.stringify(S.mats)), potions:JSON.parse(JSON.stringify(S.potions)) });
  F.stashWriteFail = true;
  let r = ST.depositGear(0);
  let raw = stashRaw();
  add('stash-depositGear-writefail-okfalse', r.ok === false && r.error === 'STASH_SAVE_FAILED', JSON.stringify(r));
  add('stash-depositGear-writefail-rollback-memory', S.backpack.length === 1 && S.backpack[0] === gearA && ST.state().host.items.length === 0 && ST.slotsInfo().used === 0, 'bp=' + S.backpack.length + ' host=' + ST.state().host.items.length);
  add('stash-depositGear-writefail-rollback-storage', !!(raw && raw.host && raw.host.items.length === 0), JSON.stringify(raw && raw.host));
  add('stash-depositGear-writefail-rollback-charsave', JSON.stringify(charSaved().backpack) === JSON.stringify(['u_battleaxe']), JSON.stringify(charSaved().backpack));
  F.stashWriteFail = false;
  r = ST.depositGear(0); raw = stashRaw();
  add('stash-depositGear-success', r.ok === true && S.backpack.length === 0 && ST.state().host.items.length === 1 && raw.host.items.length === 1 && JSON.stringify(charSaved().backpack) === JSON.stringify([]), 'ok=' + r.ok + ' bp=' + S.backpack.length + ' rawHost=' + raw.host.items.length);

  /* ── 2. withdrawGear: 캐릭터 저장 실패 / 창고 저장 실패 → 롤백 ── */
  const hg = ST.state().host.items[0].uid;
  const charBefore = window.__charSave;
  F.saveNowFail = true;
  r = ST.withdrawGear(hg);
  add('stash-withdrawGear-savefail-okfalse', r.ok === false && r.error === 'SAVE_FAILED', JSON.stringify(r));
  add('stash-withdrawGear-savefail-rollback', S.backpack.length === 0 && ST.state().host.items.length === 1 && stashRaw().host.items.length === 1 && window.__charSave === charBefore, 'bp=' + S.backpack.length + ' host=' + ST.state().host.items.length);
  F.saveNowFail = false;
  F.stashWriteFail = true;
  r = ST.withdrawGear(hg);
  add('stash-withdrawGear-writefail-okfalse', r.ok === false && r.error === 'STASH_SAVE_FAILED', JSON.stringify(r));
  add('stash-withdrawGear-writefail-rollback', S.backpack.length === 0 && ST.state().host.items.length === 1 && stashRaw().host.items.length === 1 && JSON.stringify(charSaved().backpack) === JSON.stringify([]), 'bp=' + S.backpack.length + ' host=' + ST.state().host.items.length + ' ch=' + JSON.stringify(charSaved().backpack));
  F.stashWriteFail = false;
  r = ST.withdrawGear(hg);
  add('stash-withdrawGear-success', r.ok === true && S.backpack.length === 1 && ST.state().host.items.length === 0 && stashRaw().host.items.length === 0 && JSON.stringify(charSaved().backpack) === JSON.stringify(['u_battleaxe']), 'ok=' + r.ok + ' bp=' + S.backpack.length);

  /* ── 3. 재료·스킬책도 같은 트랜잭션 ── */
  S.mats.rustIron = 5;
  F.saveNowFail = true;
  r = ST.depositMaterial('rustIron', 5);
  add('stash-depositMaterial-savefail-rollback', r.ok === false && r.error === 'SAVE_FAILED' && S.mats.rustIron === 5 && ST.state().host.items.length === 0, JSON.stringify(r) + ' iron=' + S.mats.rustIron);
  F.saveNowFail = false;
  F.stashWriteFail = true;
  r = ST.depositMaterial('rustIron', 5);
  add('stash-depositMaterial-writefail-rollback', r.ok === false && r.error === 'STASH_SAVE_FAILED' && S.mats.rustIron === 5 && ST.state().host.items.length === 0 && stashRaw().host.items.length === 0, JSON.stringify(r) + ' iron=' + S.mats.rustIron);
  F.stashWriteFail = false;
  r = ST.depositMaterial('rustIron', 5);
  const matUid = ST.state().host.items[0] && ST.state().host.items[0].uid;
  add('stash-depositMaterial-success', r.ok === true && S.mats.rustIron === 0 && ST.state().host.items.length === 1 && ST.state().host.items[0].qty === 5, JSON.stringify(r));
  F.stashWriteFail = true;
  r = ST.withdrawMaterial(matUid, null);
  add('stash-withdrawMaterial-writefail-rollback', r.ok === false && S.mats.rustIron === 0 && ST.state().host.items.length === 1 && ST.state().host.items[0].qty === 5 && stashRaw().host.items.length === 1, JSON.stringify(r) + ' iron=' + S.mats.rustIron);
  F.stashWriteFail = false;
  r = ST.withdrawMaterial(matUid, null);
  add('stash-withdrawMaterial-success', r.ok === true && S.mats.rustIron === 5 && ST.state().host.items.length === 0, JSON.stringify(r));

  const gb = J.qaGrantBook('sk_shield_knight_shield_bash');
  const bookUid = gb && gb.uid;
  const jobRawBefore = store.get('darksalt_act1.job_change_v1');
  const canonBefore = ST.info().slots.canon;
  F.saveNowFail = true;
  r = ST.depositBook(bookUid);
  add('stash-depositBook-savefail-rollback', r.ok === false && r.error === 'SAVE_FAILED' && J.state().books.some(b => b.uid === bookUid) && ST.info().slots.canon === canonBefore && store.get('darksalt_act1.job_change_v1') === jobRawBefore, JSON.stringify(r));
  F.saveNowFail = false;
  F.jobWriteFail = true;
  r = ST.depositBook(bookUid);
  add('stash-depositBook-jobfail-rollback', r.ok === false && r.error === 'SAVE_FAILED' && r.reason === 'job_save_failed' && J.state().books.some(b => b.uid === bookUid) && ST.info().slots.canon === canonBefore && store.get('darksalt_act1.job_change_v1') === jobRawBefore, JSON.stringify(r));
  F.jobWriteFail = false;
  r = ST.depositBook(bookUid);
  add('stash-depositBook-success', r.ok === true && ST.info().slots.canon === canonBefore + 1 && !J.state().books.some(b => b.uid === bookUid), JSON.stringify(r));
  F.stashWriteFail = true;
  r = ST.withdrawCanonical(bookUid);
  add('stash-withdrawBook-writefail-rollback', r.ok === false && r.error === 'STASH_SAVE_FAILED' && ST.info().slots.canon === canonBefore + 1 && !J.state().books.some(b => b.uid === bookUid), JSON.stringify(r));
  F.stashWriteFail = false;
  r = ST.withdrawCanonical(bookUid);
  add('stash-withdrawBook-success', r.ok === true && ST.info().slots.canon === canonBefore && J.state().books.some(b => b.uid === bookUid), JSON.stringify(r));

  /* ── 4. 일괄 이동 — UID 기반·중복 요청 차단 ── */
  ST.qaResetAll(); S.backpack = [gearA, gearB, gearC]; S.mats.rustIron = 3; F.saveNowFail = false; F.jobWriteFail = false; F.stashWriteFail = false;
  const carried = ST.listCarried('gear');
  const keyOf = (name) => { const v = carried.filter(x => x.name === name)[0]; return v ? v.key : null; };
  const ka = keyOf('전투 도끼'), kb = keyOf('창'), kc = keyOf('철퇴');
  add('stash-batch-keys-uid', carried.length === 3 && carried.every(v => typeof v.uid === 'string' && v.uid.length > 0 && v.key === 'g:' + v.uid) && new Set(carried.map(v => v.uid)).size === 3, JSON.stringify(carried.map(v => [v.name, v.key])));
  let br = ST.depositBatch([ka, ka]);
  add('stash-batch-duplicate-key-blocked', br.moved === 1 && br.duplicates === 1 && br.failed === 0 && ST.state().host.items.length === 1 && ST.state().host.items[0].key === 'u_battleaxe' && S.backpack.map(x => x.id).join(',') === 'u_spear,r_mace', JSON.stringify(br) + ' bp=' + S.backpack.map(x => x.id).join(','));
  br = ST.depositBatch([ka]);
  add('stash-batch-repeat-old-key-no-wrong-item', br.ok === false && br.moved === 0 && br.error === 'ITEM_NOT_FOUND' && ST.state().host.items.length === 1 && S.backpack.map(x => x.id).join(',') === 'u_spear,r_mace', JSON.stringify(br) + ' bp=' + S.backpack.map(x => x.id).join(','));
  br = ST.depositBatch([kc, kb]);
  const hostKeys = ST.state().host.items.map(h => h.key).sort().join(',');
  add('stash-batch-uid-maps-exact-after-shift', br.moved === 2 && br.failed === 0 && hostKeys === 'r_mace,u_battleaxe,u_spear' && S.backpack.length === 0, JSON.stringify(br) + ' host=' + hostKeys);
  const suids = ST.listStash('gear').map(v => v.uid);
  let wb = ST.withdrawBatch([suids[0], suids[0]]);
  add('stash-withdrawBatch-duplicate-blocked', wb.moved === 1 && wb.duplicates === 1 && wb.failed === 0 && ST.state().host.items.length === 2 && S.backpack.length === 1, JSON.stringify(wb));
  wb = ST.withdrawBatch([suids[1], suids[2]]);
  add('stash-withdrawBatch-uid-exact', wb.moved === 2 && wb.failed === 0 && ST.state().host.items.length === 0 && S.backpack.length === 3, JSON.stringify(wb));
  /* 기존 단일 API(숫자 인덱스) 호환 */
  ST.qaResetAll(); S.backpack = [gearA, gearB];
  r = ST.depositGear(1);
  add('stash-depositGear-legacy-index-compat', r.ok === true && ST.state().host.items.length === 1 && ST.state().host.items[0].key === 'u_spear' && S.backpack.map(x => x.id).join(',') === 'u_battleaxe', JSON.stringify(r) + ' bp=' + S.backpack.map(x => x.id).join(','));
  /* 종료 — 테스트 중 늦게 도는 setTimeout(loadStash) 대비 현재 상태 재저장 */
  window.__stashFaultsOff = true;
  return out;
}
"""


def run_stash_tests(br, base):
    ctx = br.new_context(viewport={'width': 900, 'height': 600})
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.goto(base + HARNESS, wait_until='domcontentloaded')
    pg.evaluate(STASH_SETUP)
    pg.evaluate("async () => { window.J = (await import('../src/act1/act1_job_change.js')).default; window.ST = (await import('../src/act1/act1_shared_stash.js')).default; await new Promise(r => setTimeout(r, 30)); return true; }")
    out = pg.evaluate(STASH_JS)
    merge_out(out)
    ui_out = pg.evaluate(r"""
    () => {
      const S = window.__S, ST = window.ST, F = window.__faults;
      const out = []; const add = (n, o, d) => out.push({ name: n, ok: !!o, detail: String(d == null ? '' : d).slice(0, 600) });
      const gearA = { id:'u_battleaxe', name:'전투 도끼', slot:'weapon', rarity:'rare', stats:{atk:12} };
      const gearB = { id:'u_spear', name:'창', slot:'weapon', rarity:'uncommon', stats:{atk:9} };
      const gearC = { id:'r_mace', name:'철퇴', slot:'weapon', rarity:'rare', stats:{atk:15} };
      window.J.qaResetAll(); ST.qaResetAll(); Object.keys(S.mats).forEach(k => { S.mats[k] = 0; }); S.backpack = [gearA, gearB, gearC]; F.stashWriteFail = false; F.saveNowFail = true;
      ST.open();
      document.querySelectorAll('#a1StCarry .st-cell.has')[0].click();
      document.querySelector('#a1StashWin .st-actbtn').click();
      let ui = ST.uiState();
      add('stash-ui-single-deposit-savefail-reflected', ui.lastAction && ui.lastAction.ok === false && S.backpack.length === 3 && ST.state().host.items.length === 0 && ui.msg.indexOf('실패') >= 0, JSON.stringify(ui.lastAction) + ' msg=' + ui.msg);
      F.saveNowFail = false;
      document.querySelectorAll('#a1StCarry .st-cell.has')[0].click();
      document.querySelector('#a1StashWin .st-actbtn').click();
      ui = ST.uiState();
      add('stash-ui-single-deposit-success', ui.lastAction && ui.lastAction.ok === true && S.backpack.length === 2 && ST.state().host.items.length === 1 && ST.state().host.items[0].key === 'u_battleaxe', JSON.stringify(ui.lastAction));
      ST.setSelectMode(true);
      document.querySelector('#a1StCarry .st-cell.has').click();
      document.getElementById('a1StSelAll').click();
      document.querySelector('#a1StashWin .st-actbtn').click();
      ui = ST.uiState();
      add('stash-ui-batch-deposit-uid', ui.lastAction && ui.lastAction.ok === true && ui.lastAction.moved === 2 && S.backpack.length === 0 && ST.state().host.items.length === 3, JSON.stringify(ui.lastAction));
      ST.close();
      return out;
    }""")
    merge_out(ui_out)
    add('stash-no-pageerror', len(errs) == 0, '; '.join(errs[:3]))
    ctx.close()


def run_stash_newchar_preserve(br, base):
    """?mode=new / 새 캐릭터 시작이 계정 공용 창고를 지우지 않는지 — 실제 localStorage(같은 origin)로 페이지 재진입."""
    ctx = br.new_context(viewport={'width': 900, 'height': 600})
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    setup = r"""
    (bootMode) => {
      window.__bootMode = bootMode || null;
      const S = { classId:'warrior', level:5, gold:0, mats:{rustIron:0}, potions:{hp:0,mp:0}, backpack:[], skillBooks:[], quest:[],
        equipped:{ weapon:null, offhand:null, helm:null, armor:null, pants:null, gloves:null, boots:null, cape:null, amulet:null, ring1:null, ring2:null } };
      window.__S = S;
      window.A1 = { S, mode:'outdoor', bagOpen:false, booted:false, toast(){}, updateHud(){},
        saveState(){ return { bootMode: window.__bootMode }; },
        economySnapshot(){ return { v:1, backpack:S.backpack.map(item => item.id), gold:S.gold, mats:{...S.mats} }; },
        allOwnedGear(){ return S.backpack.slice(); } };
      window.Act1Wired = { stats: { resetStats(){ return { ok:true }; } } };
      return true;
    }
    """
    # 1) 첫 캐릭터(세이브 없음) — 창고에 장비 1개 맡김
    pg.goto(base + HARNESS, wait_until='domcontentloaded')
    pg.evaluate("() => { try { localStorage.clear(); } catch(e) {} return true; }")
    pg.evaluate(setup, None)
    pg.evaluate("async () => { window.J = (await import('../src/act1/act1_job_change.js')).default; window.ST = (await import('../src/act1/act1_shared_stash.js')).default; await new Promise(r => setTimeout(r, 30)); return true; }")
    first = pg.evaluate(r"""
    () => {
      const ST = window.ST, S = window.__S;
      ST.qaResetAll();
      S.backpack = [{ id:'u_battleaxe', name:'전투 도끼', slot:'weapon', rarity:'rare', stats:{atk:12} }];
      const r = ST.depositGear(0);
      return { r: r, used: ST.info().slots.used, raw: JSON.parse(localStorage.getItem('darksalt_shared_stash_v1') || 'null') };
    }""")
    add('stash-newchar-setup', first['r'].get('ok') is True and first['used'] == 1 and first['raw'] and first['raw']['host']['items'][0]['key'] == 'u_battleaxe', json.dumps(first['r'], ensure_ascii=False))
    # 2) 새 캐릭터 시작 — URL ?mode=new + A1.saveState().bootMode='new' (새 모듈 인스턴스로 재부트)
    pg.goto(base + HARNESS + '?mode=new', wait_until='domcontentloaded')
    pg.evaluate(setup, 'new')
    pg.evaluate("async () => { window.J = (await import('../src/act1/act1_job_change.js')).default; window.ST = (await import('../src/act1/act1_shared_stash.js')).default; await new Promise(r => setTimeout(r, 30)); return true; }")
    second = pg.evaluate(r"""
    async () => {
      await new Promise(r => setTimeout(r, 800));
      const ST = window.ST;
      const st = ST.state();
      const raw = JSON.parse(localStorage.getItem('darksalt_shared_stash_v1') || 'null');
      return { query: location.search, bootMode: window.A1.saveState().bootMode, info: ST.info(), hostItems: st.host.items.map(h => ({ key: h.key, name: h.name })), rawHost: raw && raw.host ? raw.host.items.map(h => h.key) : null, keyPresent: !!localStorage.getItem('darksalt_shared_stash_v1') };
    }""")
    add('stash-newchar-preserve-mode-new', second['query'] == '?mode=new' and second['bootMode'] == 'new' and second['info']['slots']['used'] == 1 and len(second['hostItems']) == 1 and second['hostItems'][0]['key'] == 'u_battleaxe' and second['rawHost'] == ['u_battleaxe'] and second['keyPresent'] is True,
        json.dumps(second['hostItems'], ensure_ascii=False) + ' used=' + str(second['info']['slots']['used']) + ' rawHost=' + str(second['rawHost']))
    pg.evaluate("() => { try { localStorage.clear(); } catch(e) {} return true; }")
    add('stash-newchar-no-pageerror', len(errs) == 0, '; '.join(errs[:3]))
    ctx.close()


# ═══════════════════════════════════════════════════════════════════════════
# B. 떠돌이 상인 오르반 — P0 저장·경제 + 자정 재검증
# ═══════════════════════════════════════════════════════════════════════════
SHOP_SETUP = r"""
async () => {
  const { createSaveEnvelope } = await import('../src/act1/save_and_respawn.js');
  const charKey = 'darksalt_act1.auto.save_envelope_v1';
  window.__faults = { saveNowFail:false, shopWriteFail:false };
  const store = new Map(); window.__store = store;
  window.__ls = {
    getItem(k){ return store.has(k) ? store.get(k) : null; },
    setItem(k,v){
      if (k === 'darksalt_act1.inn_rumors_v1' && window.__faults.shopWriteFail) { const e = new Error('quota'); e.name='QuotaExceededError'; throw e; }
      store.set(k, String(v));
    },
    removeItem(k){ store.delete(k); }, clear(){ store.clear(); }
  };
  Object.defineProperty(window, 'localStorage', { value: window.__ls, configurable: true });
  const RealDate = Date;
  window.__RealDate = RealDate;
  window.__now = new RealDate(2026, 11, 29, 23, 59, 0).getTime();
  class FakeDate extends RealDate {
    constructor(...a){ if (a.length === 0) super(window.__now); else super(...a); }
    static now(){ return window.__now; }
  }
  window.Date = FakeDate;

  const uPool = ['u_iron_helm','u_leather_armor','u_wool_cloak','u_battleaxe','u_spear','u_bow','u_staff','u_wood_shield'];
  const rPool = ['r_plate_cuirass','r_gauntlets','r_crossbow','r_mace','r_wand'];
  const slotMap = { u_iron_helm:'helm', u_leather_armor:'armor', u_wool_cloak:'cape', u_battleaxe:'weapon', u_spear:'weapon', u_bow:'weapon', u_staff:'weapon', u_wood_shield:'offhand',
    r_plate_cuirass:'armor', r_gauntlets:'gloves', r_crossbow:'weapon', r_mace:'weapon', r_wand:'weapon' };
  const catalog = uPool.concat(rPool).map(function(id, i){
    const defensive = /helm|armor|shield|gauntlets/.test(id);
    return { id: id, name: '시험 장비 ' + id, sig: (defensive ? '방어 +' : '공격 +') + (10 + i), rarity: id.charAt(0) === 'r' ? 'rare' : 'uncommon',
      icon: './assets/icons/glb/eq-cloth-tunic.png', stats: defensive ? { def: 5 + i } : { atk: 10 + i }, slot: slotMap[id] };
  });
  window.__catalog = catalog;
  const S = { classId:'warrior', level:5, gold:1000, exp:0, kills:0, dead:false,
    mats:{ rustIron:1, roughLeather:1, rawMeat:0, herb:0, mushroom:0, steelIngot:0, blueCrystal:0 },
    potions:{ hp:1, mp:1 }, backpack:[], skillBooks:[], quest:[],
    equipped:{ weapon:null, offhand:null, helm:null, armor:null, pants:null, gloves:null, boots:null, cape:null, amulet:null, ring1:null, ring2:null } };
  window.__S = S;
  Object.defineProperty(window, '__charSave', {
    configurable: true,
    get(){ const raw = store.get(charKey); return raw ? JSON.stringify(JSON.parse(raw).payload) : null; },
    set(value){ store.set(charKey, JSON.stringify(createSaveEnvelope(JSON.parse(value), { slot:'auto', savedAt:Date.now() }))); }
  });
  window.A1 = {
    S, mode:'outdoor', booted:false, bagOpen:false, npcTalkOpen:false, charWinOpen:false, questOpen:false,
    player:{ x:-6.6, z:6.0 }, toast(){}, updateHud(){}, recalcStats(){},
    saveState(){ return { bootMode: null }; },
    economySnapshot(){
      if (window.__faults.saveNowFail) throw new Error('snapshot failed');
      return { v:1, gold: S.gold, potions: JSON.parse(JSON.stringify(S.potions)), mats: JSON.parse(JSON.stringify(S.mats)),
        backpack: S.backpack.map(function(it){ return it && it.id; }),
        equipped: Object.keys(S.equipped).reduce(function(m,k){ m[k] = S.equipped[k] ? S.equipped[k].id : null; return m; }, {}) };
    },
    saveNow(){
      window.__charSave = JSON.stringify(this.economySnapshot());
      return { ok:true };
    },
    bagCatalog(){ return catalog; },
    allOwnedGear(){ const l = []; Object.keys(S.equipped).forEach(function(k){ if (S.equipped[k]) l.push(S.equipped[k]); }); S.backpack.forEach(function(it){ l.push(it); }); return l; },
    qaGrantCatalog(id){
      const c = catalog.filter(function(x){ return x.id === id; })[0]; if (!c) return null;
      const it = JSON.parse(JSON.stringify(c));
      if (it.slot && !S.equipped[it.slot]) { S.equipped[it.slot] = it; return { equipped:true, stored:false }; }
      S.backpack.push(it); return { equipped:false, stored:true };
    },
    opening(){ return null; }, menuState(){ return { visible:false }; }, npcTalkState(){ return { open:false }; }
  };
  return true;
}
"""

SHOP_JS = r"""
async () => {
  const IR = window.IR, S = window.__S, F = window.__faults, store = window.__store, RD = window.__RealDate;
  const out = []; const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 600) });
  const rawShop = () => JSON.parse(store.get('darksalt_act1.inn_rumors_v1') || 'null');
  const ownedIds = () => { const ids = []; Object.keys(S.equipped).forEach(k => { if (S.equipped[k]) ids.push(S.equipped[k].id); }); S.backpack.forEach(it => ids.push(it.id)); return ids; };
  IR.setForceRare(null);

  /* ── 1. 생명력 물약 — saveNow 실패 → 롤백·ok:false ── */
  S.gold = 1000; S.potions.hp = 1; S.potions.mp = 1; S.backpack = []; Object.keys(S.equipped).forEach(k => { S.equipped[k] = null; });
  IR.openShop();
  window.__now += 1000;
  F.saveNowFail = true;
  let r = IR.buyOffer('potion_hp');
  add('shop-buy-potion-savefail-okfalse', r.ok === false && r.reason === 'save-failed', JSON.stringify(r));
  add('shop-buy-potion-savefail-rollback', S.gold === 1000 && S.potions.hp === 1 && !(rawShop() && rawShop().shop && rawShop().shop.bought >= 1), 'gold=' + S.gold + ' hp=' + S.potions.hp + ' bought=' + (rawShop() && rawShop().shop && rawShop().shop.bought));
  F.saveNowFail = false;
  window.__now += 1000;
  r = IR.buyOffer('potion_hp');
  add('shop-buy-potion-success', r.ok === true && S.gold === 978 && S.potions.hp === 2 && rawShop().shop.bought === 1 && JSON.parse(window.__charSave).gold === 978, JSON.stringify(r) + ' gold=' + S.gold);

  /* ── 2. 일반 장비 — saveNow 실패 → 롤백·ok:false ── */
  const day1 = IR.shopState().day;
  const gu = IR.shopState().offers.filter(o => o.key === 'gear_uncommon')[0];
  window.__now += 1000;
  F.saveNowFail = true;
  r = IR.buyOffer('gear_uncommon', { gearId: gu.gearId, price: gu.price, day: day1 });
  add('shop-buy-gear-savefail-okfalse', r.ok === false && r.reason === 'save-failed', JSON.stringify(r));
  add('shop-buy-gear-savefail-rollback', S.gold === 978 && ownedIds().indexOf(gu.gearId) < 0 && rawShop().shop.bought === 1 && JSON.parse(window.__charSave).gold === 978, 'gold=' + S.gold + ' owned=' + ownedIds().join(',') + ' bought=' + rawShop().shop.bought);
  F.saveNowFail = false;
  window.__now += 1000;
  r = IR.buyOffer('gear_uncommon', { gearId: gu.gearId, price: gu.price, day: day1 });
  add('shop-buy-gear-success', r.ok === true && S.gold === 978 - gu.price && ownedIds().indexOf(gu.gearId) >= 0 && rawShop().shop.bought === 2, JSON.stringify(r) + ' gold=' + S.gold);

  /* ── 3. 상점 상태 저장 실패 → 캐릭터·상점 모두 롤백 ── */
  window.__now += 1000;
  F.shopWriteFail = true;
  const goldPre = S.gold, mpPre = S.potions.mp | 0, boughtPre = rawShop().shop.bought;
  r = IR.buyOffer('potion_mp');
  add('shop-buy-shopwritefail-okfalse', r.ok === false && r.reason === 'shop-save-failed', JSON.stringify(r));
  add('shop-buy-shopwritefail-rollback', S.gold === goldPre && (S.potions.mp | 0) === mpPre && JSON.parse(window.__charSave).gold === goldPre && JSON.parse(window.__charSave).potions.mp === mpPre && rawShop().shop.bought === boughtPre, 'gold=' + S.gold + '/' + goldPre + ' mp=' + S.potions.mp + '/' + mpPre + ' char=' + window.__charSave);
  F.shopWriteFail = false;
  window.__now += 1000;
  r = IR.buyOffer('potion_mp');
  add('shop-buy-mp-success', r.ok === true && S.gold === goldPre - 18 && (S.potions.mp | 0) === mpPre + 1 && rawShop().shop.bought === boughtPre + 1, JSON.stringify(r));

  /* ── 4. 희귀 한정 — 상점 저장 실패 시 soldRareDay 확정 안 됨 ── */
  S.gold = 2000;
  window.A1.saveNow();
  IR.setForceRare(true);
  const rr = IR.shopState().offers.filter(o => o.key === 'gear_rare')[0];
  const rareDay = IR.shopState().day;
  window.__now += 1000;
  F.shopWriteFail = true;
  r = IR.buyOffer('gear_rare', { gearId: rr.gearId, price: rr.price, day: rareDay });
  add('shop-rare-shopwritefail-okfalse', r.ok === false && r.reason === 'shop-save-failed', JSON.stringify(r));
  add('shop-rare-shopwritefail-rollback', S.gold === 2000 && ownedIds().indexOf(rr.gearId) < 0 && (rawShop().shop.soldRareDay || '') === '' && JSON.parse(window.__charSave).gold === 2000, 'gold=' + S.gold + ' sold=' + (rawShop().shop.soldRareDay || '') + ' owned=' + ownedIds().join(','));
  F.shopWriteFail = false;
  window.__now += 1000;
  r = IR.buyOffer('gear_rare', { gearId: rr.gearId, price: rr.price, day: rareDay });
  add('shop-rare-success-soldout-day', r.ok === true && S.gold === 2000 - 265 && ownedIds().indexOf(rr.gearId) >= 0 && rawShop().shop.soldRareDay === rareDay, JSON.stringify(r) + ' sold=' + rawShop().shop.soldRareDay);

  /* ── 5. 자정 경계 — 옛 화면 선택(day1·itemId·price)으로 산 구매 차단 + 새 날짜 재검증 ── */
  const shownGear = IR.shopState().offers.filter(o => o.key === 'gear_uncommon')[0];
  const oldDay = IR.shopState().day;
  const boughtBeforeMid = rawShop().shop.bought;
  const goldMid = S.gold;
  window.__now = new RD(2026, 11, 30, 0, 0, 5).getTime();
  const newDay = IR.shopState().day;
  r = IR.buyOffer('gear_uncommon', { gearId: shownGear.gearId, price: shownGear.price, day: oldDay });
  add('shop-midnight-stale-click-rejected', r.ok === false && r.reason === 'offer-changed' && newDay === '20261230' && oldDay === '20261229' && S.gold === goldMid && rawShop().shop.bought === boughtBeforeMid, JSON.stringify(r) + ' day=' + newDay + ' gold=' + S.gold);
  add('shop-midnight-rerender-new-day', (document.getElementById('a1mrDay') || {}).textContent.indexOf('12월 30일') >= 0, (document.getElementById('a1mrDay') || {}).textContent);

  /* 화면 스냅샷(day2)이 낡은 채로 expect 없이 API 로 구매해도 차단 */
  const boughtAfterMid = rawShop().shop.bought;
  window.__now = new RD(2026, 11, 31, 0, 0, 5).getTime();
  r = IR.buyOffer('gear_uncommon');
  add('shop-midnight-view-stale-no-expect-rejected', r.ok === false && r.reason === 'offer-changed' && IR.shopState().day === '20261231' && S.gold === goldMid && rawShop().shop.bought === boughtAfterMid, JSON.stringify(r) + ' gold=' + S.gold);
  add('shop-day3-rerender-day', (document.getElementById('a1mrDay') || {}).textContent.indexOf('12월 31일') >= 0, (document.getElementById('a1mrDay') || {}).textContent);

  const day3Gear = IR.shopState().offers.filter(o => o.key === 'gear_uncommon')[0];
  if (ownedIds().indexOf(day3Gear.gearId) >= 0) {
    S.backpack = S.backpack.filter(it => it.id !== day3Gear.gearId);
    Object.keys(S.equipped).forEach(k => { if (S.equipped[k] && S.equipped[k].id === day3Gear.gearId) S.equipped[k] = null; });
  }
  window.__now += 1000;
  r = IR.buyOffer('gear_uncommon', { gearId: day3Gear.gearId, price: day3Gear.price, day: '20261231' });
  add('shop-day3-buy-after-rerender', r.ok === true && S.gold === goldMid - day3Gear.price && ownedIds().indexOf(day3Gear.gearId) >= 0 && rawShop().shop.day === '20261231' && rawShop().shop.bought === boughtAfterMid + 1, JSON.stringify(r) + ' gold=' + S.gold);
  return out;
}
"""


def run_shop_tests(br, base):
    ctx = br.new_context(viewport={'width': 900, 'height': 600})
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.goto(base + HARNESS, wait_until='domcontentloaded')
    pg.evaluate(SHOP_SETUP)
    pg.evaluate("async () => { window.IR = (await import('../src/act1/act1_inn_rumors.js')).default; await new Promise(r => setTimeout(r, 30)); return true; }")
    out = pg.evaluate(SHOP_JS)
    merge_out(out)
    add('shop-no-pageerror', len(errs) == 0, '; '.join(errs[:3]))
    ctx.close()


# ═══════════════════════════════════════════════════════════════════════════
# C. act1_perf_lite — 공유 texture 매핑·1회 dispose · shadow autoUpdate 복구
# ═══════════════════════════════════════════════════════════════════════════
PERF_JS = r"""
async () => {
  const out = []; const add = (name, ok, detail) => out.push({ name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 600) });
  const THREE = await import('../vendor/three/three.module.min.js');
  const api = (await import('../src/act1/act1_perf_lite.js')).default;
  window.__perfApi = api; window.__perfThree = THREE;
  if (typeof api.optimizeGltfTextures !== 'function' || typeof api.setEnabled !== 'function') {
    ['perf-shared-all-slots-replaced','perf-shared-single-dispose','perf-shared-downscaled-1024','perf-shared-uv-mip-preserved','perf-shared-stats-counted-once','perf-shared-vram-matches',
     'perf-unique-3-downscaled','perf-unique-3-dispose-once-each','perf-small-kept-aniso-clamped','perf-disabled-no-downscale','perf-shadow-auto-disabled-when-on','perf-shadow-auto-restored-when-off',
     'perf-shadow-auto-reapplied-on-reenable','perf-shadow-original-false-preserved'].forEach(function (n) { add(n, false, 'baseline: optimizeGltfTextures/setEnabled API 없음 (수정 전)'); });
    return out;
  }

  const srcCanvas = document.createElement('canvas'); srcCanvas.width = srcCanvas.height = 2048;
  const sg = srcCanvas.getContext('2d'); sg.fillStyle = '#7a4a2a'; sg.fillRect(0, 0, 2048, 2048);
  const smallCanvas = document.createElement('canvas'); smallCanvas.width = smallCanvas.height = 1024;
  smallCanvas.getContext('2d').fillRect(0, 0, 1024, 1024);

  function texFrom(canvas) { const t = new THREE.Texture(canvas); t.needsUpdate = true; return t; }
  function gltfOf(root) { return { scene: root, scenes: [root] }; }

  /* ── 1. 공유 texture 3 slot (한 재질 + 다른 재질) ── */
  const tex = texFrom(srcCanvas);
  tex.channel = 1; tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false; tex.offset.set(0.25, 0.5); tex.repeat.set(2, 3); tex.center.set(0.5, 0.5); tex.rotation = 0.3;
  tex.matrixAutoUpdate = false; tex.updateMatrix();
  tex.anisotropy = 8; tex.colorSpace = THREE.SRGBColorSpace; tex.premultiplyAlpha = true; tex.unpackAlignment = 2;
  let disposeCount = 0; tex.addEventListener('dispose', function () { disposeCount += 1; });
  const mat1 = new THREE.MeshBasicMaterial({ map: tex });
  mat1.normalMap = tex; mat1.roughnessMap = tex;
  const mat2 = new THREE.MeshBasicMaterial({ map: tex }); mat2.emissiveMap = tex;
  const root1 = new THREE.Group();
  root1.add(new THREE.Mesh(new THREE.BufferGeometry(), mat1));
  root1.add(new THREE.Mesh(new THREE.BufferGeometry(), mat2));
  api.optimizeGltfTextures(gltfOf(root1), 'assets/test/shared-glm.glb', THREE);
  const rep = mat1.map;
  add('perf-shared-all-slots-replaced', !!rep && rep !== tex && mat1.map !== tex && mat1.normalMap === rep && mat1.roughnessMap === rep && mat2.map === rep && mat2.emissiveMap === rep,
      'map=' + (mat1.map && mat1.map.uuid) + ' normal=' + (mat1.normalMap && mat1.normalMap.uuid) + ' rough=' + (mat1.roughnessMap && mat1.roughnessMap.uuid) + ' m2=' + (mat2.map && mat2.map.uuid));
  add('perf-shared-single-dispose', disposeCount === 1, 'dispose=' + disposeCount);
  add('perf-shared-downscaled-1024', rep && rep.image && rep.image.width === 1024 && rep.image.height === 1024, rep && rep.image && (rep.image.width + 'x' + rep.image.height));
  add('perf-shared-uv-mip-preserved', rep && rep.channel === 1 && rep.flipY === false && rep.wrapS === THREE.RepeatWrapping && rep.wrapT === THREE.MirroredRepeatWrapping
      && rep.magFilter === THREE.NearestFilter && rep.minFilter === THREE.LinearFilter && rep.generateMipmaps === false && rep.matrixAutoUpdate === false
      && Math.abs(rep.offset.x - 0.25) < 1e-9 && Math.abs(rep.offset.y - 0.5) < 1e-9 && Math.abs(rep.repeat.x - 2) < 1e-9 && Math.abs(rep.repeat.y - 3) < 1e-9
      && Math.abs(rep.rotation - 0.3) < 1e-9 && rep.anisotropy === 4 && rep.colorSpace === THREE.SRGBColorSpace && rep.premultiplyAlpha === true && rep.unpackAlignment === 2,
      JSON.stringify({ channel: rep && rep.channel, flipY: rep && rep.flipY, gen: rep && rep.generateMipmaps, min: rep && rep.minFilter, rot: rep && rep.rotation, aniso: rep && rep.anisotropy, premul: rep && rep.premultiplyAlpha, unpack: rep && rep.unpackAlignment }));
  const st1 = api.texStats();
  const rec1 = st1.byFile['shared-glm.glb'];
  add('perf-shared-stats-counted-once', !!rec1 && rec1.source === 1 && rec1.downscaled === 1 && rec1.cap === 1024 && rec1.srcMB === 21.3 && rec1.capMB === 5.3, JSON.stringify(rec1));
  const vram1 = api.textureVram(root1);
  add('perf-shared-vram-matches', vram1.textures === 1 && vram1.mb === 5.3, JSON.stringify(vram1));

  /* ── 2. 공유되지 않은 2048 texture 3장 → 각각 교체·각 1회 dispose ── */
  const d2 = [0, 0, 0]; const uniq = [];
  for (let i = 0; i < 3; i++) {
    const t = texFrom(srcCanvas); uniq.push(t);
    t.addEventListener('dispose', function () { d2[i] += 1; });
  }
  const mat3 = new THREE.MeshBasicMaterial({ map: uniq[0] }); mat3.normalMap = uniq[1]; mat3.roughnessMap = uniq[2];
  const root2 = new THREE.Group(); root2.add(new THREE.Mesh(new THREE.BufferGeometry(), mat3));
  const stBefore2 = api.texStats();
  api.optimizeGltfTextures(gltfOf(root2), 'assets/test/unique-glm.glb', THREE);
  const stAfter2 = api.texStats();
  add('perf-unique-3-downscaled', stAfter2.downscaled - stBefore2.downscaled === 3 && mat3.map !== uniq[0] && mat3.normalMap !== uniq[1] && mat3.roughnessMap !== uniq[2] && new Set([mat3.map.uuid, mat3.normalMap.uuid, mat3.roughnessMap.uuid]).size === 3,
      'delta=' + (stAfter2.downscaled - stBefore2.downscaled));
  add('perf-unique-3-dispose-once-each', d2[0] === 1 && d2[1] === 1 && d2[2] === 1, JSON.stringify(d2));

  /* ── 3. 1024 이하 소형 공유 texture — 그대로 유지·anisotropy 4 상한만 ── */
  const small = texFrom(smallCanvas); small.anisotropy = 8; let smallDispose = 0;
  small.addEventListener('dispose', function () { smallDispose += 1; });
  const mat4 = new THREE.MeshBasicMaterial({ map: small }); mat4.normalMap = small;
  const root3 = new THREE.Group(); root3.add(new THREE.Mesh(new THREE.BufferGeometry(), mat4));
  const stBefore3 = api.texStats();
  api.optimizeGltfTextures(gltfOf(root3), 'assets/test/small-glm.glb', THREE);
  const stAfter3 = api.texStats();
  add('perf-small-kept-aniso-clamped', mat4.map === small && mat4.normalMap === small && small.anisotropy === 4 && smallDispose === 0 && stAfter3.source - stBefore3.source === 1 && stAfter3.downscaled - stBefore3.downscaled === 0,
      'dispose=' + smallDispose + ' aniso=' + small.anisotropy);

  /* ── 4. enabled=false → 다운스케일 안 함 ── */
  api.setEnabled(false);
  const tOff = texFrom(srcCanvas); let offDispose = 0; tOff.addEventListener('dispose', function () { offDispose += 1; });
  const matOff = new THREE.MeshBasicMaterial({ map: tOff });
  const rootOff = new THREE.Group(); rootOff.add(new THREE.Mesh(new THREE.BufferGeometry(), matOff));
  api.optimizeGltfTextures(gltfOf(rootOff), 'assets/test/off-glm.glb', THREE);
  add('perf-disabled-no-downscale', matOff.map === tOff && offDispose === 0, 'same=' + (matOff.map === tOff) + ' dispose=' + offDispose);
  api.setEnabled(true);

  /* ── 5. shadowMap.autoUpdate — 경량화 중 끄고, enabled=false 면 원래 값으로 복구 ── */
  const renderer = {
    shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false },
    domElement: { parentElement: { id: 'qaCanvas1' }, className: 'qa' },
    info: { render: { calls: 1, triangles: 2, points: 0, lines: 0 }, memory: { geometries: 1, textures: 1 }, programs: [1, 2] },
    shadowPasses: 0,
    render(scene, camera) { if (this.shadowMap.needsUpdate) { this.shadowPasses += 1; this.shadowMap.needsUpdate = false; } }
  };
  api.adopt(renderer, 'qa-shadow');
  renderer.render({}, {});
  const autoAfterOn = renderer.shadowMap.autoUpdate;
  renderer.render({}, {}); renderer.render({}, {}); renderer.render({}, {});
  const passesPerf = renderer.shadowPasses;
  api.setEnabled(false);
  renderer.render({}, {});
  add('perf-shadow-auto-disabled-when-on', autoAfterOn === false && passesPerf <= 3, 'auto=' + autoAfterOn + ' passes=' + passesPerf);
  add('perf-shadow-auto-restored-when-off', renderer.shadowMap.autoUpdate === true && renderer.shadowMap.needsUpdate === false, 'auto=' + renderer.shadowMap.autoUpdate + ' needs=' + renderer.shadowMap.needsUpdate);
  api.setEnabled(true);
  renderer.render({}, {});
  add('perf-shadow-auto-reapplied-on-reenable', renderer.shadowMap.autoUpdate === false, 'auto=' + renderer.shadowMap.autoUpdate);
  api.setEnabled(false); renderer.render({}, {});

  /* 원래 autoUpdate=false 였던 렌더러는 해제해도 false 유지 */
  const rendererFalse = {
    shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false },
    domElement: { parentElement: { id: 'qaCanvas2' }, className: 'qa' },
    info: { render: { calls: 1, triangles: 2, points: 0, lines: 0 }, memory: { geometries: 1, textures: 1 }, programs: [] },
    render() {}
  };
  api.adopt(rendererFalse, 'qa-shadow-false');
  api.setEnabled(true); rendererFalse.render({}, {}); const keptOff = rendererFalse.shadowMap.autoUpdate;
  api.setEnabled(false); rendererFalse.render({}, {});
  add('perf-shadow-original-false-preserved', keptOff === false && rendererFalse.shadowMap.autoUpdate === false, 'kept=' + keptOff + ' after=' + rendererFalse.shadowMap.autoUpdate);
  return out;
}
"""


def run_perf_tests(br, base):
    ctx = br.new_context(viewport={'width': 900, 'height': 600})
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.goto(base + HARNESS, wait_until='domcontentloaded')
    out = pg.evaluate(PERF_JS)
    merge_out(out)
    add('perf-no-pageerror', len(errs) == 0, '; '.join(errs[:3]))
    ctx.close()


# ═══════════════════════════════════════════════════════════════════════════
# D. 용병 쇼케이스 — A→B→A 빠른 전환 stale 콜백 (실제 act1.html 부트)
# ═══════════════════════════════════════════════════════════════════════════
def run_showcase_tests(br, base):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900})
    pg = ctx.new_page(); pg.set_default_timeout(120000)
    errs = []
    pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
    pg.goto(base + ACT1 + '?class=warrior&a1time=day&v3dquality=low&v3dscale=0.35&act1qa=1', wait_until='domcontentloaded', timeout=180000)
    pg.wait_for_function('window.A1 && window.A1.booted === true && window.Act1Companions && window.Act1Companions.state().inited === true', timeout=300000, polling=300)
    pg.wait_for_timeout(600)
    pg.evaluate("() => { try { A1.skipWake('qa'); } catch(e) {} try { A1.setPreloadPaused(true); } catch(e) {} return true; }")
    pg.wait_for_timeout(300)

    init = pg.evaluate(r"""
    () => {
      window.__origLoader = window.THREE.GLTFLoader;
      window.__loads = [];
      window.THREE.GLTFLoader = function () {
        this.load = function (url, onLoad, onProgress, onError) { window.__loads.push({ url: String(url), onLoad: onLoad, onError: onError }); };
      };
      window.__makeGltf = function () {
        const T = window.THREE;
        const g = new T.Group();
        const m = new T.Mesh(new T.BoxGeometry(0.4, 1.8, 0.4), new T.MeshBasicMaterial({ color: 0xaa7744 }));
        m.position.y = 0.9; g.add(m);
        return { scene: g, scenes: [g] };
      };
      const C = window.Act1Companions;
      C.qaSetGold(1200);
      C.qaOpenHall({ previewUnlock: true });
      C.hallPause3D();
      const s0 = C.hallState().showcase;
      return { loads: window.__loads.map(l => l.url), showcase: s0, selected: C.hallState().selected };
    }""")
    add('showcase-open-starts-warrior-load', len(init['loads']) == 1 and 'merc-shield-warrior.glb' in init['loads'][0] and init['selected'] == 'merc_warrior',
        json.dumps(init['loads']) + ' selected=' + str(init['selected']))

    # A → B → A 빠른 전환
    step = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      C.hallSelect('merc_archer'); C.hallPause3D();
      const afterB = C.hallState().showcase;
      C.hallSelect('merc_warrior'); C.hallPause3D();
      const backA = C.hallState().showcase;
      return { loads: window.__loads.map(l => l.url), afterB: afterB, backA: backA };
    }""")
    add('showcase-rapid-aba-no-duplicate-load', len(step['loads']) == 2 and 'merc-longbow-archer.glb' in step['loads'][1] and sorted(step['backA'].get('pending') or []) == ['merc_archer', 'merc_warrior'] and step['backA'].get('loadingId') == 'merc_warrior' and step['backA'].get('currentId') is None,
        'loads=' + str(len(step['loads'])) + ' pending=' + str(step['backA'].get('pending')) + ' loadingId=' + str(step['backA'].get('loadingId')))

    # stale B 실패 → 현재(A) 상태·오류 오염 없음
    stale_b = pg.evaluate(r"""
    () => {
      window.__loads[1].onError(new Error('net'));
      return window.Act1Companions.hallState().showcase;
    }""")
    add('showcase-stale-b-failure-no-pollution', stale_b.get('error') is None and stale_b.get('state') == 'loading' and stale_b.get('loadingId') == 'merc_warrior' and stale_b.get('currentId') is None
        and (stale_b.get('pending') or []) == ['merc_warrior'] and (stale_b.get('cached') or []) == [] and (stale_b.get('loadErrors') or {}).get('merc_archer') == 'glb-load-failed:merc_archer',
        json.dumps(stale_b, ensure_ascii=False))

    # A 성공 → 현재 선택 A ready
    a_ok = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      window.__loads[0].onLoad(window.__makeGltf());
      const s = C.hallState().showcase;
      const modelRef = C._showcase.model === C._showcase.cache.merc_warrior;
      const dataState = document.getElementById('cpHallStage3d').getAttribute('data-state');
      window.__warriorModel = C._showcase.model;
      return { s, modelRef, dataState };
    }""")
    add('showcase-old-a-success-ready', a_ok['s'].get('state') == 'ready' and a_ok['s'].get('currentId') == 'merc_warrior' and a_ok['s'].get('loadingId') is None and (a_ok['s'].get('cached') or []) == ['merc_warrior'] and (a_ok['s'].get('pending') or []) == [] and a_ok['s'].get('error') is None and a_ok['modelRef'] and a_ok['dataState'] == 'ready',
        json.dumps(a_ok['s'], ensure_ascii=False) + ' dataState=' + str(a_ok['dataState']))

    # B 늦은 성공(실패 처리된 토큰) → stale 무시, 현재 모델 유지
    b_late = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      window.__loads[1].onLoad(window.__makeGltf());
      const s = C.hallState().showcase;
      return { s, sameModel: C._showcase.model === window.__warriorModel, hasB: !!C._showcase.cache.merc_archer };
    }""")
    add('showcase-late-b-success-ignored', b_late['sameModel'] and not b_late['hasB'] and b_late['s'].get('currentId') == 'merc_warrior' and b_late['s'].get('state') == 'ready' and (b_late['s'].get('cached') or []) == ['merc_warrior'],
        json.dumps(b_late['s'], ensure_ascii=False))

    # 닫기 → 다시 열기(진행 중 요청 무효화) → 옛 A(mage) 성공 도착은 무시
    stale_success = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      C.closeHall();
      C.qaOpenHall({ previewUnlock: true, select: 'merc_mage' }); C.hallPause3D();
      const l1 = window.__loads.length;
      C.closeHall();
      C.qaOpenHall({ previewUnlock: true, select: 'merc_mage' }); C.hallPause3D();
      const l2 = window.__loads.length;
      window.__loads[l1 - 1].onLoad(window.__makeGltf());   // 취소된 옛 요청의 늦은 성공
      const s = C.hallState().showcase;
      return { l1, l2, s, hasMage: !!C._showcase.cache.merc_mage };
    }""")
    add('showcase-stale-success-after-cancel-ignored', stale_success['l2'] == stale_success['l1'] + 1 and not stale_success['hasMage'] and stale_success['s'].get('state') == 'loading' and stale_success['s'].get('currentId') != 'merc_mage' and (stale_success['s'].get('pending') or []) == ['merc_mage'] and (stale_success['s'].get('cached') or []) == ['merc_warrior'],
        'l1=' + str(stale_success['l1']) + ' l2=' + str(stale_success['l2']) + ' ' + json.dumps(stale_success['s'], ensure_ascii=False))

    mage_ok = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      window.__loads[window.__loads.length - 1].onLoad(window.__makeGltf());
      const s = C.hallState().showcase;
      return { s, modelRef: C._showcase.model === C._showcase.cache.merc_mage };
    }""")
    add('showcase-new-mage-success-ready', mage_ok['s'].get('state') == 'ready' and mage_ok['s'].get('currentId') == 'merc_mage' and (mage_ok['s'].get('pending') or []) == [] and mage_ok['modelRef'] and sorted(mage_ok['s'].get('cached') or []) == ['merc_mage', 'merc_warrior'],
        json.dumps(mage_ok['s'], ensure_ascii=False))

    # B 실패 → A(캐시) 즉시 ready → 그 뒤 B 실패 도착해도 현재(A) 유지
    b_fail_after_a = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      C.hallSelect('merc_healer'); C.hallPause3D();
      const li = window.__loads.length - 1;
      C.hallSelect('merc_warrior'); C.hallPause3D();
      const readyA = C.hallState().showcase;
      window.__loads[li].onError(new Error('net2'));
      const s = C.hallState().showcase;
      return { readyA: readyA, s: s, sameModel: C._showcase.model === C._showcase.cache.merc_warrior, loadIndex: li };
    }""")
    add('showcase-cached-return-ready', b_fail_after_a['readyA'].get('state') == 'ready' and b_fail_after_a['readyA'].get('currentId') == 'merc_warrior' and (b_fail_after_a['readyA'].get('pending') or []) == ['merc_healer'],
        json.dumps(b_fail_after_a['readyA'], ensure_ascii=False))
    add('showcase-healer-failure-keeps-a-ready', b_fail_after_a['s'].get('state') == 'ready' and b_fail_after_a['s'].get('error') is None and b_fail_after_a['s'].get('currentId') == 'merc_warrior' and b_fail_after_a['sameModel'] and (b_fail_after_a['s'].get('loadErrors') or {}).get('merc_healer') == 'glb-load-failed:merc_healer',
        json.dumps(b_fail_after_a['s'], ensure_ascii=False))

    # 실패한 id 다시 선택 → 새 요청으로 재시도 성공
    retry = pg.evaluate(r"""
    () => {
      const C = window.Act1Companions;
      const before = window.__loads.length;
      C.hallSelect('merc_healer'); C.hallPause3D();
      const during = C.hallState().showcase;
      const afterReq = window.__loads.length;
      if (afterReq > before) window.__loads[afterReq - 1].onLoad(window.__makeGltf());
      const s = C.hallState().showcase;
      return { during: during, before: before, afterReq: afterReq, s: s };
    }""")
    add('showcase-failed-id-retry', retry['afterReq'] == retry['before'] + 1 and retry['s'].get('state') == 'ready' and retry['s'].get('currentId') == 'merc_healer' and retry['s'].get('error') is None and (retry['s'].get('pending') or []) == [],
        json.dumps(retry['s'], ensure_ascii=False))

    pg.evaluate("() => { try { window.Act1Companions.closeHall(); } catch(e) {} try { window.THREE.GLTFLoader = window.__origLoader; } catch(e) {} return true; }")
    add('showcase-no-pageerror', len(errs) == 0, '; '.join(errs[:4]))
    ctx.close()


def main():
    srv, port = start_server()
    base = 'http://127.0.0.1:%d' % port
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        try:
            for fn in (run_stash_tests, run_stash_newchar_preserve, run_shop_tests, run_perf_tests, run_showcase_tests):
                try:
                    fn(br, base)
                except Exception as e:
                    add(fn.__name__ + '-crashed', False, (type(e).__name__ + ': ' + str(e))[:400])
        finally:
            try: br.close()
            except Exception: pass
    fails = [r for r in RESULTS if not r['ok']]
    out = {'pass': len(fails) == 0, 'total': len(RESULTS), 'passed': len(RESULTS) - len(fails), 'fails': [f['name'] + ' — ' + f['detail'] for f in fails], 'results': RESULTS,
           'limitation': '실기기 iPhone FPS·발열 미측정(헤드리스 Chromium 한정)'}
    try:
        os.makedirs(os.path.dirname(PROBE), exist_ok=True)
        open(PROBE, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, indent=1))
        print('probe:', PROBE)
    except Exception as e:
        print('probe write fail', e)
    print('\n===== DOT P0/P1 REGRESSION PASS=%s (%d/%d) =====' % (out['pass'], out['passed'], out['total']))
    for f in fails:
        print('FAIL:', f)
    sys.exit(0 if out['pass'] else 1)


if __name__ == '__main__':
    main()
