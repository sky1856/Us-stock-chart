#!/usr/bin/env python3
"""act1.html 본편 — 원조 《다크 솔트》 장비 가방 + GLB 실사 아이콘 28종 + 8단계 등급 반투명 유리 박스 캡처·검증.

  python3 qa/capture_act1_original_bag.py            (medieval-guild 폴더에서)

산출(기본 → /workspace/downloads):
  act1-original-bag-desktop.png   1440×900 — 원조 3단 가방 + 금빛 회전 원판 3D 주인공 + 8단계 등급 유리 박스 + .glb 실사 아이콘 28종
  act1-original-bag-initial.png   1440×900 — 실제 1막 초기 상태(천 상의·천 바지·천 신발 3종만 일반 등급 장착)
  act1-original-bag-mobile.png    844×390 (노치 safe-area 59/59/21) — 안전영역 겹침·이탈 0
  act1-original-bag-hud-mobile.png 844×390 — 가방 닫은 전투 HUD(우하단 스킬 5개 엄지 호 186°~274.4°)
  /workspace/work/act1_original_bag_probe.json  실측 프로브

검증:
  A) 8단계 등급 팔레트(일반·고급(브론즈)·희귀·영웅·세트·전설·유니크·신화) — 반투명 유리광(backdrop-filter blur · 반투명 등급 틴트 · 선명한 등급 테두리)
  B) .glb 실사 아이콘 28종 전원 존재·로드(naturalWidth>0) · 24칸 격자(6×4) 쪽 넘김 · 등급/부위 필터 · 자동장착 · 일괄 분해
  C) 1막 초기 규칙 — 천 상의·천 바지·천 신발 3종 일반 등급만 장착 · 나머지 9슬롯 빈 슬롯
  D) 스탯 비교 표(현재 → 교체 후 + 증감 배지) · 특수 옵션 · 황금 [장착]/[분해]
  E) 모바일 844×390 노치 안전영역 59/59/21 — 카드·라벨·격자 이탈 0 · 겹침 0
  F) HUD 엄지 호 — 스킬 5개 186°~274.4°(9시→12시) · 3시~6시 스킬 0 · 이웃 간격 ≥ 8px · 터치 ≥ 44px · overlaps/oov 0 · 퀘스트 패널 펼침 겹침 0
"""
import functools, http.server, json, math, os, re, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-origbag')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
        '--disable-dev-shm-usage', '--disable-gpu-watchdog', '--js-flags=--max-old-space-size=1536']
DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
DOWNLOADS = '/workspace/downloads'
WORK = '/workspace/work'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTCH_L, NOTCH_R, NOTCH_B = 59, 59, 21
EMOJI_RE = re.compile('[\U0001F000-\U0001FAFF\u2600-\u26FF\uFE0F]')

EXPECT_RARITY = {
    'common': '#6B6B6B', 'uncommon': '#C29B61', 'rare': '#3B82F6', 'epic': '#A855F7',
    'set': '#10D97E', 'legendary': '#F5C542', 'unique': '#FF6D1A', 'mythic': '#E53935',
}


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


def apply_notch(pg):
    pg.evaluate("""([l, r, b]) => {
      const rs = document.documentElement.style;
      rs.setProperty('--safe-left', l + 'px'); rs.setProperty('--safe-right', r + 'px');
      rs.setProperty('--safe-top', '0px'); rs.setProperty('--safe-bottom', b + 'px');
      window.dispatchEvent(new Event('resize'));
    }""", [NOTCH_L, NOTCH_R, NOTCH_B])


def boot_cabin(pg, base, query, vw, vh):
    pg.set_viewport_size({'width': vw, 'height': vh})
    pg.goto(base + '/act1.html' + query, wait_until='domcontentloaded', timeout=90000)
    pg.wait_for_function('window.A1 && window.A1.booted === true', timeout=120000, polling=300)
    pg.wait_for_timeout(500)
    pg.evaluate("() => { const w = window.A1.opening().wake; if (w.active) window.A1.skipWake('qa'); }")
    pg.wait_for_function("() => { const w = window.A1.opening().wake; return w.done === true && w.active === false; }", timeout=15000)
    pg.wait_for_timeout(300)


BAG_MEASURE_JS = r"""() => {
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, t: Math.round(r.top * 10) / 10, r: Math.round(r.right * 10) / 10, b: Math.round(r.bottom * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; };
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const frame = q('#a1Bag .gbag-frame');
  const sheet = q('#a1Bag .gbag-sheet');
  const slots = qa('#bagSlots .gslot').map(n => ({ slot: n.getAttribute('data-slot'), cls: n.className, lbl: n.querySelector('.lbl') ? n.querySelector('.lbl').textContent.trim() : '', plate: R(n.querySelector('.plate')), label: R(n.querySelector('.lbl')), img: (() => { const im = n.querySelector('img.gico'); return im ? { src: im.getAttribute('src'), ok: im.complete && im.naturalWidth > 0 } : null; })() }));
  const cells = qa('#bagGrid .gcell').map(n => ({ cls: n.className, key: n.getAttribute('data-key'), rar: n.getAttribute('data-rarity'), glb: n.getAttribute('data-glb'), box: R(n), img: (() => { const im = n.querySelector('img.gico'); return im ? { src: im.getAttribute('src'), ok: im.complete && im.naturalWidth > 0, nw: im.naturalWidth } : null; })() }));
  const imgAll = qa('#a1Bag img.gico').map(im => ({ src: im.getAttribute('src'), ok: im.complete && im.naturalWidth > 0, nw: im.naturalWidth, nh: im.naturalHeight }));
  const bg = (el) => el ? getComputedStyle(el) : null;
  const cell0 = q('#bagGrid .gcell:not(.empty)');
  const cellStyle = cell0 ? { bgImage: bg(cell0).backgroundImage.slice(0, 300), backdrop: (bg(cell0).backdropFilter || bg(cell0).webkitBackdropFilter || ''), shadow: bg(cell0).boxShadow.slice(0, 240), borderColor: bg(cell0).getPropertyValue('--rc').trim() } : null;
  const slotFilled = q('#bagSlots .gslot.filled');
  const slotStyle = slotFilled ? { backdrop: bg(slotFilled.querySelector('.plate-in')).backdropFilter || bg(slotFilled.querySelector('.plate-in')).webkitBackdropFilter || '', bgImage: bg(slotFilled.querySelector('.plate-in')).backgroundImage.slice(0, 200) } : null;
  const frameR = R(frame), sheetR = R(sheet);
  const inSafe = sheetR && sheetR.l >= 0 && sheetR.t >= 0 && sheetR.r <= innerWidth + 0.5 && sheetR.b <= innerHeight + 0.5;
  /* 라벨이 플레이트와 겹치는지 · 같은 열 다음 슬롯과 겹치는지 */
  let labelOverlap = 0, labelNextGapMin = 99;
  const cols = { L: qa('#bagSlots .col-l .gslot'), R: qa('#bagSlots .col-r .gslot') };
  Object.keys(cols).forEach(k => {
    const arr = cols[k];
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i].querySelector('.plate').getBoundingClientRect(), l = arr[i].querySelector('.lbl').getBoundingClientRect();
      if (Math.min(p.bottom, l.bottom) - Math.max(p.top, l.top) > 0.01 && Math.min(p.right, l.right) - Math.max(p.left, l.left) > 0) labelOverlap++;
      if (arr[i + 1]) { const nx = arr[i + 1].getBoundingClientRect(); const g = nx.top - l.bottom; if (g < labelNextGapMin) labelNextGapMin = g; }
    }
  });
  /* 영역 간 겹침 — 좌 무대 / 중 목록 / 우 상세 · 헤더/푸터 */
  const regions = {};
  [['stage', '.gbag-stage'], ['inv', '.gbag-inv'], ['tip', '.gbag-tipframe'], ['head', '.gbag-head'], ['foot', '.gbag-foot'], ['grid', '#bagGrid'], ['salvage', '#bagSalvage'], ['acts', '.gbag-acts'], ['filters', '.gbag-filters'], ['pager', '.gbag-pager'], ['baghead', '.gbag-baghead']].forEach(([k, s]) => { regions[k] = R(q('#a1Bag ' + s)); });
  const rectOverlap = (a, b) => { if (!a || !b) return 0; const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l), iy = Math.min(a.b, b.b) - Math.max(a.t, b.t); return ix > 0.5 && iy > 0.5 ? Math.round(ix * iy) : 0; };
  const regionOverlaps = [];
  const keys = Object.keys(regions);
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    if ((keys[i] === 'stage' || keys[i] === 'inv' || keys[i] === 'tip' || keys[i] === 'head' || keys[i] === 'foot') && (keys[j] === 'stage' || keys[j] === 'inv' || keys[j] === 'tip' || keys[j] === 'head' || keys[j] === 'foot')) { const o = rectOverlap(regions[keys[i]], regions[keys[j]]); if (o) regionOverlaps.push(keys[i] + '~' + keys[j] + ':' + o); }
  }
  /* 스크롤 넘침(세로 내용이 카드 밖으로) */
  const scrollOver = [];
  qa('#a1Bag .gbag-inv > *, #a1Bag .gbag-stage > *, #a1Bag .gbag-tipframe > *').forEach(n => { const r = n.getBoundingClientRect(); if (r.bottom > sheetR.b + 0.5 || r.right > sheetR.r + 0.5 || r.left < sheetR.l - 0.5 || r.top < sheetR.t - 0.5) scrollOver.push((n.id || n.className).toString().slice(0, 40)); });
  const slot0 = q('#bagSlots .gslot');
  const hp = window.Act1BagHeroPreview ? window.Act1BagHeroPreview.info() : null;
  return {
    bagOpen: !!window.A1.bagOpen, state: window.A1.bagState(),
    text: q('#a1Bag .gbag-sheet').innerText.replace(/\s+/g, ' ').trim().slice(0, 1200),
    emoji: (q('#a1Bag').innerHTML.match(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{FE0F}]/gu) || []).length,
    frame: frameR, sheet: sheetR, inSafe, vw: innerWidth, vh: innerHeight,
    slots, cells, imgAll, cellStyle, slotStyle, labelOverlap, labelNextGapMin, regions, regionOverlaps, scrollOver,
    detail: q('#bagDetail') ? q('#bagDetail').innerText.replace(/\s+/g, ' ').trim().slice(0, 800) : '',
    tipFrameClass: q('#bagTipFrame') ? q('#bagTipFrame').className : '',
    hero: hp ? { state: hp.state, frames: hp.frames, canvasInBag: hp.canvasInBag, size: hp.size, rigReady: !!(hp.rig && hp.rig.ready) } : null,
    gridCols: (() => { const cs = q('#bagGrid') ? getComputedStyle(q('#bagGrid')) : null; return cs ? cs.gridTemplateColumns.split(' ').length : 0; })(),
    cellCount: qa('#bagGrid .gcell').length, emptyCount: qa('#bagGrid .gcell.empty').length,
    filtersRarity: qa('#bagRarityFilters .fchip').map(b => b.textContent.trim()),
    filtersSlot: qa('#bagSlotFilters .fchip').map(b => b.textContent.trim()),
    page: q('#bagPage') ? q('#bagPage').textContent : '',
    tipActs: qa('#bagDetail .gbag-tipacts .gbtn').map(b => ({ txt: b.textContent.replace(/\s+/g, ' ').trim(), disabled: !!b.disabled, id: b.id })),
  };
}
"""

HUD_ARC_JS = r"""() => {
  const R = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left * 10) / 10, t: Math.round(r.top * 10) / 10, r: Math.round(r.right * 10) / 10, b: Math.round(r.bottom * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, cx: Math.round((r.left + r.right) / 2 * 10) / 10, cy: Math.round((r.top + r.bottom) / 2 * 10) / 10 }; };
  const ids = ['tAtk', 'tDodge', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3', 'pBtnHp', 'pBtnMp', 'hv3SlotRow', 'a1QuestToggle', 'a1Quests', 'a1Minimap'];
  const out = {};
  ids.forEach(id => { const e = document.getElementById(id); out[id] = e ? R(e) : null; });
  out.skillMeta = ['tDodge', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3'].map(id => { const e = document.getElementById(id); return { id, deg: parseFloat(e.getAttribute('data-deg')), orbitR: parseFloat(e.getAttribute('data-orbit-r')) }; });
  const atk = out.tAtk;
  const skills = ['tDodge', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3'].map(id => ({ id, ...out[id] }));
  /* 공격 중심 기준 실제 각도(화면 좌표 · y 아래 +) */
  out.angles = skills.map(s => { const a = Math.atan2(s.cy - atk.cy, s.cx - atk.cx) * 180 / Math.PI; return { id: s.id, deg: Math.round(((a + 360) % 360) * 10) / 10, dx: Math.round((s.cx - atk.cx) * 10) / 10, dy: Math.round((s.cy - atk.cy) * 10) / 10 }; });
  /* 이웃 버튼 간 최소 간격(원 기준) */
  let minGap = 999, gaps = [];
  const all = [{ id: 'tAtk', ...atk }, ...skills, { id: 'pBtnHp', ...out.pBtnHp }, { id: 'pBtnMp', ...out.pBtnMp }];
  for (let i = 0; i < skills.length; i++) for (let j = i + 1; j < skills.length; j++) { const d = Math.hypot(skills[i].cx - skills[j].cx, skills[i].cy - skills[j].cy) - (skills[i].w / 2 + skills[j].w / 2); gaps.push({ a: skills[i].id, b: skills[j].id, gap: Math.round(d * 10) / 10 }); if (d < minGap) minGap = d; }
  let minAtkGap = 999;
  skills.forEach(s => { const d = Math.hypot(s.cx - atk.cx, s.cy - atk.cy) - (s.w / 2 + atk.w / 2); if (d < minAtkGap) minAtkGap = d; });
  out.minGap = Math.round(minGap * 10) / 10; out.gaps = gaps; out.minAtkGap = Math.round(minAtkGap * 10) / 10;
  out.lay = window.A1.checkLayout();
  out.insets = window.A1.hudLayout && window.A1.hudLayout.viewport ? window.A1.hudLayout.viewport.safe : null;
  out.vw = innerWidth; out.vh = innerHeight;
  out.rightSideSkills = out.angles.filter(a => a.deg > 275.5 && a.deg < 355 || a.deg >= 0 && a.deg < 185).map(a => a.id + ':' + a.deg);
  out.questVisible = !document.getElementById('a1Quests').classList.contains('a1-hidden');
  return out;
}
"""


def record(results, name, ok, detail):
    results.append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + ' — ' + str(detail))


def wait_bag_hero(pg, timeout=60000):
    try:
        pg.wait_for_function("() => window.Act1BagHeroPreview && window.Act1BagHeroPreview.state === 'ready' && window.Act1BagHeroPreview.frames >= 4", timeout=timeout, polling=300)
        pg.wait_for_timeout(600)
        return True
    except Exception:
        return False


def main():
    os.makedirs(DOWNLOADS, exist_ok=True)
    srv, port = start_server(os.path.dirname(ROOT))
    base = 'http://127.0.0.1:%d/medieval-guild' % port
    results = []
    probe = {}
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path=CHROME, args=ARGS)
        # ════════ 1) 데스크톱 1440×900 — 8단계 등급 · 28종 샘플 가방 ════════
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs.append('console:' + m.text[:220]) if m.type == 'error' else None)
        pg.on('requestfailed', lambda r: errs.append('reqfail:' + r.url[-90:] + ' ' + (r.failure or '')) if 'favicon' not in r.url else None)
        boot_cabin(pg, base, '?class=warrior&gender=m&name=%EC%95%84%EC%85%80', 1440, 900)

        cat = pg.evaluate("() => ({ catalog: window.A1.bagCatalog(), glbs: window.A1.bagGlbList() })")
        probe['catalog'] = cat
        glbs = set(cat['glbs'])
        cat_ids = set(c['glb'] for c in cat['catalog'])
        record(results, 'catalog-28-glb', len(cat['glbs']) == 28 and len(cat['catalog']) == 28 and glbs == cat_ids, 'glb %d종 · 도감 %d종 · 1:1=%s' % (len(cat['glbs']), len(cat['catalog']), glbs == cat_ids))
        files_ok = all(os.path.isfile(os.path.join(ROOT, 'assets', 'icons', 'glb', g + '.png')) for g in cat['glbs'])
        record(results, 'catalog-files-exist', files_ok, 'assets/icons/glb/*.png 28/28 존재')
        rar_counts = {}
        for c in cat['catalog']: rar_counts[c['rarity']] = rar_counts.get(c['rarity'], 0) + 1
        probe['rarityCounts'] = rar_counts
        record(results, 'catalog-8-rarities', set(rar_counts.keys()) == set(EXPECT_RARITY.keys()), json.dumps(rar_counts, ensure_ascii=False))

        # 8단계 등급 팔레트 실제 CSS 색
        palette = pg.evaluate("""() => { const out = {}; ['common','uncommon','rare','epic','set','legendary','unique','mythic'].forEach(k => { const d = document.createElement('div'); d.className = 'r-' + k; document.getElementById('a1Bag').appendChild(d); const cs = getComputedStyle(d); out[k] = { rc: cs.getPropertyValue('--rc').trim().toUpperCase(), rt: cs.getPropertyValue('--rt').trim(), hi: cs.getPropertyValue('--rhi').trim() }; d.remove(); }); return out; }""")
        probe['palette'] = palette
        pal_ok = all(palette[k]['rc'] == EXPECT_RARITY[k].upper() for k in EXPECT_RARITY)
        record(results, 'palette-8-tiers', pal_ok, json.dumps({k: palette[k]['rc'] for k in EXPECT_RARITY}, ensure_ascii=False))

        # 6단계 등급 대표 시안 6종 이름·등급 확인 (rarity-boxes-preview 1:1)
        by_name = {c['name']: c for c in cat['catalog']}
        rep = [('거친 리넨 튜닉', 'common'), ('참나무 전투 도끼', 'uncommon'), ('강철 판금 흉갑', 'rare'), ('고대 달의 마법서', 'epic'), ('등불 은장 아뮬렛', 'legendary'), ('꺼져가는 불씨 반지', 'mythic')]
        rep_ok = all(n in by_name and by_name[n]['rarity'] == r for n, r in rep)
        record(results, 'preview-6-representatives', rep_ok, ', '.join('%s=%s' % (n, by_name.get(n, {}).get('rarity')) for n, _ in rep))

        # 6단계 샘플 가방 열기
        st0 = pg.evaluate("() => window.A1.previewAllRarities()")
        hero_ok = wait_bag_hero(pg)
        pg.wait_for_timeout(700)
        m = pg.evaluate(BAG_MEASURE_JS)
        probe['desktop_preview'] = m
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-original-bag-desktop.png'), timeout=120000)

        record(results, 'desktop-preview-open', m['bagOpen'] and m['state']['preview'] and m['state']['items'] == 28, 'preview=%s items=%d equipped=%s' % (m['state']['preview'], m['state']['items'], ','.join(m['state']['equipped'])))
        record(results, 'desktop-preview-rarities', m['state']['rarities'] == {k: rar_counts[k] for k in EXPECT_RARITY}, json.dumps(m['state']['rarities'], ensure_ascii=False))
        filled = [s for s in m['slots'] if 'filled' in s['cls']]
        empty = [s for s in m['slots'] if 'empty' in s['cls']]
        slot_rar = sorted(set(re.search(r'r-(\w+)', s['cls']).group(1) for s in filled))
        record(results, 'desktop-slots-12', len(m['slots']) == 12 and len(filled) == 10 and len(empty) == 2 and slot_rar == sorted(['common', 'uncommon', 'rare', 'epic', 'set', 'legendary', 'mythic']), '슬롯 12(%d 착용/%d 빈) · 슬롯 등급=%s' % (len(filled), len(empty), slot_rar))
        glb_imgs = [i for i in m['imgAll'] if i['src'].startswith('./assets/icons/glb/')]
        bad_imgs = [i['src'] for i in glb_imgs if not i['ok'] or i['nw'] != 256]
        record(results, 'desktop-glb-icons-loaded', len(glb_imgs) >= 20 and not bad_imgs, 'gico img %d개(전부 256×256 로드=%s) 실패=%s' % (len(glb_imgs), not bad_imgs, bad_imgs[:3]))
        cell_glbs = [c['glb'] for c in m['cells'] if c['glb']]
        record(results, 'desktop-grid-24', m['cellCount'] == 24 and m['gridCols'] == 6 and len(cell_glbs) >= 20 and m['emptyCount'] == 24 - len(cell_glbs), '칸=%d (열 %d) · 아이콘 칸 %d · 빈칸 %d · 쪽=%s' % (m['cellCount'], m['gridCols'], len(cell_glbs), m['emptyCount'], m['page']))
        page1_rars = sorted(set(c['rar'] for c in m['cells'] if c['rar']))
        record(results, 'desktop-page1-8-rarities', page1_rars == sorted(EXPECT_RARITY.keys()), '1쪽 등급=%s' % page1_rars)
        cs = m['cellStyle'] or {}; ss = m['slotStyle'] or {}
        glass_ok = ('gradient' in (cs.get('bgImage') or '') and 'rgba(' in (cs.get('bgImage') or '') and 'blur' in (cs.get('backdrop') or '') and 'inset' in (cs.get('shadow') or []) and 'blur' in (ss.get('backdrop') or '') and 'rgba(' in (ss.get('bgImage') or ''))
        record(results, 'glass-translucent', glass_ok, 'cell bg=%s · backdrop=%s · slot backdrop=%s' % ((cs.get('bgImage') or '')[:70], cs.get('backdrop'), ss.get('backdrop')))
        record(results, 'desktop-safe-no-overflow', m['inSafe'] and not m['regionOverlaps'] and not m['scrollOver'] and m['labelOverlap'] == 0 and m['labelNextGapMin'] >= 0.5, 'sheet=%s inSafe=%s · 영역겹침=%s · 넘침=%s · 라벨겹침=%d 여유=%.1f' % (m['sheet'], m['inSafe'], m['regionOverlaps'], m['scrollOver'], m['labelOverlap'], m['labelNextGapMin']))
        record(results, 'desktop-hero3d', hero_ok and m['hero'] and m['hero']['state'] == 'ready' and m['hero']['canvasInBag'] and m['hero']['rigReady'], json.dumps(m['hero'], ensure_ascii=False) if m['hero'] else 'no hero info')
        record(results, 'desktop-emoji-zero', m['emoji'] == 0 and not EMOJI_RE.findall(m['text']), 'OS 이모지=%d' % m['emoji'])
        record(results, 'desktop-detail-compare', ('현재 장착' in m['detail'] and '특수 옵션' in m['detail'] and '치명·공격 +96' in m['detail'] and '신화' in m['detail']) and any(b['txt'].startswith('장착') for b in m['tipActs']), '상세=%s · 버튼=%s' % (m['detail'][:110], [b['txt'] for b in m['tipActs']]))
        record(results, 'desktop-filters', len(m['filtersRarity']) == 9 and len(m['filtersSlot']) == 5, '등급 필터 %d(전체+8) · 부위 필터 %d' % (len(m['filtersRarity']), len(m['filtersSlot'])))

        # ── 상호작용 검증 — 필터·쪽 넘김·장착 비교·자동장착·일괄 분해 ──
        pg.evaluate("() => document.querySelector('#bagPageNext').click()")
        pg.wait_for_timeout(250)
        m2 = pg.evaluate(BAG_MEASURE_JS)
        record(results, 'desktop-page2', m2['page'].startswith('2 /') and len([c for c in m2['cells'] if c['glb']]) == 4, '쪽=%s · 2쪽 아이콘 칸 %d' % (m2['page'], len([c for c in m2['cells'] if c['glb']])))
        pg.evaluate("() => document.querySelector('#bagPagePrev').click()")
        pg.evaluate("() => { const b = Array.from(document.querySelectorAll('#bagRarityFilters .fchip')).find(x => x.getAttribute('data-rarity') === 'mythic'); b.click(); }")
        pg.wait_for_timeout(250)
        m3 = pg.evaluate(BAG_MEASURE_JS)
        record(results, 'desktop-filter-mythic', m3['state']['filterCount'] == 1 and len([c for c in m3['cells'] if c['glb']]) == 1 and m3['state']['rarityFilter'] == 'mythic', '신화 필터 → %d칸' % len([c for c in m3['cells'] if c['glb']]))
        pg.evaluate("() => { const b = Array.from(document.querySelectorAll('#bagRarityFilters .fchip')).find(x => x.getAttribute('data-rarity') === 'all'); b.click(); }")
        pg.wait_for_timeout(150)
        # 셀 선택 → 상세 비교가 바뀌는지 (전설 아뮬렛)
        pg.evaluate("() => { const c = Array.from(document.querySelectorAll('#bagGrid .gcell')).find(x => x.getAttribute('data-key') === 'gear:l_lantern_amulet'); if (c) c.click(); }")
        pg.wait_for_timeout(250)
        dsel = pg.evaluate("() => ({ sel: window.A1.bagState().selected, detail: document.getElementById('bagDetail').innerText.replace(/\\s+/g, ' ').slice(0, 300), cls: document.getElementById('bagTipFrame').className })")
        record(results, 'desktop-select-detail', dsel['sel'] == 'gear:l_lantern_amulet' and '등불 은장 아뮬렛' in dsel['detail'] and '현재 장착' in dsel['detail'] and 't-legendary' in dsel['cls'], '선택=%s · 프레임=%s · %s' % (dsel['sel'], dsel['cls'], dsel['detail'][:90]))
        # 자동장착 — 미착용 최강 장비로 교체되는지 (서약의 은빛 대검 unique 공격력 58 > 마법서 52)
        auto = pg.evaluate("() => { const before = window.A1.equipmentSnapshot().weapon; const ch = window.A1.bagAutoEquip(); const after = window.A1.equipmentSnapshot().weapon; return { before: before && before.id, after: after && after.id, changed: ch, atk: window.A1.S.atk }; }")
        record(results, 'desktop-auto-equip', auto['after'] == 'e_warhammer' and auto['before'] == 'e_grimoire' and len(auto['changed'] or []) >= 1 and auto['atk'] > 140, json.dumps(auto, ensure_ascii=False))
        # 일괄 분해 — 미착용·하급(일반~영웅)만, 세트·전설·유니크·신화 제외
        bulk = pg.evaluate("() => { const before = window.A1.bagState(); const cands = window.A1.S.backpack.filter(g => ['common','uncommon','rare','epic'].indexOf(String(g.rarity)) >= 0).length; const gold = window.A1.S.gold; const got = window.A1.bagBulkDismantle(); const after = window.A1.bagState(); return { cands, got, gold0: gold, gold1: window.A1.S.gold, items0: before.items, items1: after.items, rar1: after.rarities }; }")
        record(results, 'desktop-bulk-dismantle', bulk['got'] > 0 and bulk['gold1'] == bulk['gold0'] + bulk['got'] and bulk['items1'] == bulk['items0'] - bulk['cands'] and bulk['rar1']['set'] == rar_counts['set'] and bulk['rar1']['legendary'] == 1 and bulk['rar1']['unique'] == rar_counts['unique'] and bulk['rar1']['mythic'] == 1, json.dumps(bulk, ensure_ascii=False)[:220])

        # 미리보기 종료 → 초기 상태 복원 확인
        restored = pg.evaluate("() => { window.A1.exitPreviewRarities(); window.A1.closeBag(); const s = window.A1.S; const hp = window.Act1BagHeroPreview ? window.Act1BagHeroPreview.info() : null; return { bag: !!window.A1.bagOpen, preview: window.A1.bagState().preview, eq: Object.keys(s.equipped).filter(k => s.equipped[k]), gold: s.gold, hpRunning: hp ? hp.running : null, sleepCount: hp ? hp.sleepCount : null }; }")
        record(results, 'preview-exit-restore', (not restored['bag']) and (not restored['preview']) and restored['eq'] == ['armor', 'pants', 'boots'] and restored['hpRunning'] is False and (restored['sleepCount'] or 0) >= 1, json.dumps(restored, ensure_ascii=False))

        # ════════ 2) 실제 1막 초기 상태 가방 (천 3종만 장착 · 유품 수령 전) ════════
        pg.evaluate("() => window.A1.openBag()")
        pg.wait_for_timeout(400)
        mi = pg.evaluate(BAG_MEASURE_JS)
        probe['desktop_initial'] = mi
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-original-bag-initial.png'), timeout=120000)
        fi = [s for s in mi['slots'] if 'filled' in s['cls']]
        gear_cells = [c for c in mi['cells'] if 'r-common' in c['cls']]
        record(results, 'initial-3-cloth', mi['state']['items'] == 5 and sorted(mi['state']['equipped']) == ['armor', 'boots', 'pants'] and len(fi) == 3 and all('r-common' in s['cls'] for s in fi) and mi['state']['rarities']['common'] == 3 and mi['state']['rarities']['rare'] == 2 and mi['state']['preview'] is False, 'items=%d(장비 3+물약 2) · 장착=%s · 등급=%s' % (mi['state']['items'], mi['state']['equipped'], mi['state']['rarities']))
        record(results, 'initial-grid-3', len(gear_cells) == 3 and mi['emptyCount'] == 19, '천 장비 칸 %d · 빈칸 %d' % (len(gear_cells), mi['emptyCount']))
        record(results, 'initial-safe', mi['inSafe'] and not mi['regionOverlaps'] and not mi['scrollOver'] and mi['labelOverlap'] == 0, 'inSafe=%s · 겹침=%s · 넘침=%s · 라벨겹침=%d' % (mi['inSafe'], mi['regionOverlaps'], mi['scrollOver'], mi['labelOverlap']))
        record(results, 'initial-detail-cloth', ('천' in mi['detail'] and '기준' in mi['detail'] or '현재 장착' in mi['detail']) and '장착 중' in mi['detail'], mi['detail'][:110])
        pg.evaluate("() => window.A1.closeBag()")
        pg.wait_for_timeout(250)
        record(results, 'desktop-errors', not errs, json.dumps(errs[:4], ensure_ascii=False)[:400])
        ctx.close()

        # ════════ 3) 모바일 844×390 (노치 safe-area 59/59/21) ════════
        ctx = br.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=2, user_agent=IPHONE_UA, has_touch=True, is_mobile=True)
        pg = ctx.new_page(); errs_m = []
        pg.on('pageerror', lambda e: errs_m.append('pageerror:' + str(e)[:300]))
        pg.on('console', lambda m: errs_m.append('console:' + m.text[:220]) if m.type == 'error' else None)
        boot_cabin(pg, base, '?class=warrior&gender=m&name=%EC%95%84%EC%85%80', 844, 390)
        apply_notch(pg)
        pg.wait_for_timeout(300)
        st_m = pg.evaluate("() => window.A1.previewAllRarities()")
        hero_m = wait_bag_hero(pg)
        pg.wait_for_timeout(700)
        mm = pg.evaluate(BAG_MEASURE_JS)
        probe['mobile_bag'] = mm
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-original-bag-mobile.png'), timeout=120000)
        safe = {'l': NOTCH_L, 't': 0, 'r': 844 - NOTCH_R, 'b': 390 - NOTCH_B}
        sh = mm['sheet']
        in_safe = sh['l'] >= safe['l'] - 0.5 and sh['r'] <= safe['r'] + 0.5 and sh['t'] >= safe['t'] - 0.5 and sh['b'] <= safe['b'] + 0.5
        record(results, 'mobile-safe-area', in_safe, 'sheet=(%.1f,%.1f)-(%.1f,%.1f) vs safe=(59,0)-(785,369)' % (sh['l'], sh['t'], sh['r'], sh['b']))
        record(results, 'mobile-bag-complete', mm['bagOpen'] and mm['state']['items'] == 28 and mm['cellCount'] == 24 and mm['gridCols'] == 6 and len([s for s in mm['slots'] if 'filled' in s['cls']]) == 10, 'items=%d · 칸=%d · 착용=%d' % (mm['state']['items'], mm['cellCount'], len([s for s in mm['slots'] if 'filled' in s['cls']])))
        record(results, 'mobile-bag-no-overlap', not mm['regionOverlaps'] and not mm['scrollOver'] and mm['labelOverlap'] == 0 and mm['labelNextGapMin'] >= 0.2, '영역겹침=%s · 넘침=%s · 라벨겹침=%d 여유=%.1f' % (mm['regionOverlaps'], mm['scrollOver'], mm['labelOverlap'], mm['labelNextGapMin']))
        record(results, 'mobile-hero3d', hero_m and mm['hero'] and mm['hero']['state'] == 'ready' and mm['hero']['canvasInBag'], json.dumps(mm['hero'], ensure_ascii=False) if mm['hero'] else 'no hero')
        record(results, 'mobile-emoji-zero', mm['emoji'] == 0 and not EMOJI_RE.findall(mm['text']), 'OS 이모지=%d' % mm['emoji'])

        # ── 가방 닫고 전투 HUD 엄지 호 검증 ──
        pg.evaluate("() => { window.A1.exitPreviewRarities(); window.A1.closeBag(); }")
        pg.wait_for_timeout(500)
        arc = pg.evaluate(HUD_ARC_JS)
        probe['mobile_hud_arc'] = arc
        pg.screenshot(path=os.path.join(DOWNLOADS, 'act1-original-bag-hud-mobile.png'), timeout=120000)
        angs = [a['deg'] for a in arc['angles']]
        arc_ok = all(185 - 0.5 <= d <= 276 for d in angs) and len(arc['rightSideSkills']) == 0
        record(results, 'hud-arc-angles', arc_ok, '스킬 각도(공격 중심)=%s · 오른쪽/아래 스킬=%s' % ([(a['id'], a['deg']) for a in arc['angles']], arc['rightSideSkills']))
        record(results, 'hud-arc-gap', arc['minGap'] >= 8.0 and arc['minAtkGap'] >= 2.0, '스킬끼리 최소 간격=%.1fpx · 공격-스킬 최소=%.1fpx' % (arc['minGap'], arc['minAtkGap']))
        sizes_ok = all(min(arc[k]['w'], arc[k]['h']) >= 44 for k in ['tDodge', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3']) and arc['tAtk']['w'] >= 64
        record(results, 'hud-arc-touch', sizes_ok, '스킬 크기=%s · 공격=%s' % ([arc[k]['w'] for k in ['tDodge', 'tHeavy', 'hv3-tSkill1', 'hv3-tSkill2', 'hv3-tSkill3']], arc['tAtk']['w']))
        atk = arc['tAtk']
        atk_safe = atk['r'] <= 844 - NOTCH_R + 0.5 and atk['b'] <= 390 - NOTCH_B + 0.5 and atk['l'] >= NOTCH_L and atk['t'] >= 0
        record(results, 'hud-atk-safe', atk_safe, '공격 rect=(%.1f,%.1f)-(%.1f,%.1f) vs safe(59,0)-(785,369)' % (atk['l'], atk['t'], atk['r'], atk['b']))
        record(results, 'hud-layout-clean', arc['lay']['overlaps'] == [] and arc['lay']['outOfViewport'] == [] and arc['lay']['centerClear'], 'overlaps=%s · oov=%s · centerClear=%s' % (arc['lay']['overlaps'], arc['lay']['outOfViewport'], arc['lay']['centerClear']))
        # 퀘스트 패널 펼침 — 겹침 0
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(300)
        arc_q = pg.evaluate(HUD_ARC_JS)
        probe['mobile_hud_quest_open'] = arc_q
        record(results, 'hud-quest-panel-open', arc_q['questVisible'] and arc_q['lay']['overlaps'] == [] and arc_q['lay']['outOfViewport'] == [], 'overlaps=%s · oov=%s · panel=%s' % (arc_q['lay']['overlaps'], arc_q['lay']['outOfViewport'], arc_q['a1Quests']))
        pg.evaluate("() => document.getElementById('a1QuestToggle').click()")
        pg.wait_for_timeout(200)
        record(results, 'mobile-errors', not errs_m, json.dumps(errs_m[:4], ensure_ascii=False)[:400])
        ctx.close()
        br.close()
    srv.shutdown()

    fails = [r for r in results if not r['ok']]
    probe['results'] = results
    probe['summary'] = {'pass': len(results) - len(fails), 'fail': len(fails)}
    with open(os.path.join(WORK, 'act1_original_bag_probe.json'), 'w', encoding='utf-8') as f:
        json.dump(probe, f, ensure_ascii=False, indent=1)
    print('\n=== SUMMARY: %d PASS / %d FAIL ===' % (len(results) - len(fails), len(fails)))
    for r in fails:
        print('FAIL', r['name'], '—', r['detail'])
    return 0 if not fails else 1


if __name__ == '__main__':
    raise SystemExit(main())
