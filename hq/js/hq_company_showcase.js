/* ChoKo QUANT 가상사옥 — 유리 진열장(골동품 전시·회수)
   ─────────────────────────────────────────────────────────────────────────
   · 보유 골동품은 현재 지갑(관리자 테스트 또는 게스트)의 서버 원장을 읽는다: `ckq-antique-store` 의 action:'inventory'
     → owned[] { item_id, sku, title, exhibited, listed_lot_id }.
     (기기 지갑 자격 = localStorage ckq.game.device-wallet.v1 + ckq.game.device-character.v1)
   · 서버에는 전시 필드(owned_items.exhibited_company_id)만 있고 전시를 쓰는
     RPC/엣지 액션이 아직 없다. 그래서 '어느 골동품을 진열장에 올렸는지'는
     이 기기에 저장한다 — ckq.game.showcase.exhibit.v1:<character_id>.
     · 서버가 exhibited:true 로 알려 주면 그 값을 그대로 채택한다.
     · 사용자가 회수한 물건을 서버가 아직 전시 중이라고 하면 되살아나지 않도록
       dismissed 목록에 남긴다.
   · 내 회사(companyModal) 카드의 진열장에는 액션 버튼을 딱 하나만 둔다.
     비어 있으면 '골동품 넣기', 전시 중이면 '골동품 빼기' — 둘 다 같은 창을 연다.
   · 대표실(사무실 배경 위) 진열장 자리에도 전시품이 얹혀 보이고, 그 자리를
     누르면 같은 창이 열린다. 좌표는 방별 이미지 비율(CASE_POS)로 잡는다.
   · 머니 표기는 항상 골드(G)다. */
(function (w, d) {
  'use strict';

  var API = 'https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-antique-store';
  var PUBLISHABLE = 'sb_publishable_eQ0nKLJQIjJ2ZKNukvex3A_uMWUDADA';
  var CHOICE = 'ckq.game.showcase.exhibit.v1';
  var CACHE = 'ckq.game.showcase.inventory.v1';
  var UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  var GRADE = { common: '일반', uncommon: '고급', rare: '희귀' };

  /* sku → [글리프, 등급, 이름] — 서버가 title 을 주지 않을 때의 대체값 */
  var ITEM = {
    'old-postcard': ['✉', 'common', '초대 사옥 기념엽서'], 'seal-stamp': ['◈', 'common', '봉인 인장'],
    'brass-bookmark': ['♧', 'common', '황동 책갈피'], 'wood-card-case': ['▣', 'common', '나무 명함함'],
    'ceramic-desk-tray': ['◌', 'common', '도자기 문구 받침'], 'linen-guestbook': ['▤', 'common', '린넨 방명록'],
    'brass-paper-clip': ['⌇', 'common', '황동 서류 집게'], 'oak-letter-opener': ['✧', 'common', '참나무 편지개봉기'],
    'vintage-ink-blotter': ['▦', 'common', '빈티지 잉크 흡수지'], 'retro-key-tag': ['◇', 'common', '옛 사옥 열쇠표'],
    'wooden-coaster': ['◎', 'common', '자작나무 컵받침'], 'pressed-flower-frame': ['❀', 'common', '압화 액자'],
    'leather-ticket-holder': ['▥', 'common', '가죽 승차권 지갑'], 'antique-calling-bell': ['♢', 'common', '옛날 안내 데스크 종'],
    'ledger-pencil-box': ['✎', 'common', '회계실 나무 필통'], 'brass-compass': ['✥', 'uncommon', '황동 나침반'],
    'brass-telescope': ['◉', 'uncommon', '황동 단안 망원경'], 'ceramic-desk-clock': ['◷', 'uncommon', '청화 도자기 탁상시계'],
    'old-market-map': ['▧', 'uncommon', '구시가지 상권 지도'], 'walnut-document-box': ['▣', 'uncommon', '호두나무 문서함'],
    'leaded-glass-card-holder': ['◈', 'uncommon', '스테인드글라스 카드꽂이'], 'leather-visitor-ledger': ['▤', 'uncommon', '가죽 표지 방문자 명부'],
    'engine-turn-lighter-box': ['◇', 'uncommon', '기하 무늬 황동 소품함'], 'railway-pocket-calendar': ['▦', 'uncommon', '철도 회사 포켓 달력'],
    'enamel-office-sign': ['▥', 'uncommon', '법랑 사무실 명패'], 'silver-inkwell': ['✒', 'rare', '은제 잉크병'],
    'silver-fountain-pen': ['✒', 'rare', '은제 만년필'], 'art-deco-desk-clock': ['◴', 'rare', '아르데코 탁상시계'],
    'crystal-compass': ['✥', 'rare', '수정 덮개 나침반'], 'mother-of-pearl-case': ['◈', 'rare', '자개 문서함'],
    'founder-pocketwatch': ['◷', 'rare', '창립자의 황금 회중시계']
  };

  /* Each fixed SKU uses a real-object tile from the common transparent artwork atlas. */
  var ART_SKUS = [
    'old-postcard','seal-stamp','brass-bookmark','wood-card-case','ceramic-desk-tray','linen-guestbook','brass-paper-clip',
    'oak-letter-opener','vintage-ink-blotter','retro-key-tag','wooden-coaster','pressed-flower-frame','leather-ticket-holder',
    'antique-calling-bell','ledger-pencil-box','brass-compass','brass-telescope','ceramic-desk-clock','old-market-map',
    'walnut-document-box','leaded-glass-card-holder','leather-visitor-ledger','engine-turn-lighter-box','railway-pocket-calendar','enamel-office-sign',
    'silver-inkwell','silver-fountain-pen','art-deco-desk-clock','crystal-compass','mother-of-pearl-case','founder-pocketwatch'
  ];

  // Nontransparent pixel bounds in the atlas, for a snug fit behind wide glass.
  var ART_BOUNDS = [
    [2,16,156,87],[183,2,113,116],[341,2,117,116],[482,5,156,109],[642,13,156,94],[802,7,156,105],
    [13,122,133,116],[162,139,156,82],[322,122,156,115],[482,140,156,80],[647,122,146,116],[835,122,89,116],
    [2,246,156,107],[180,242,119,116],[322,248,156,103],[508,242,104,116],[642,247,156,106],[825,242,109,116],
    [4,362,151,116],[162,368,156,104],[327,362,145,116],[493,362,134,116],[642,364,156,112],[827,362,105,116],
    [2,513,156,54],[176,482,127,116],[322,496,156,87],[483,482,154,116],[658,482,124,116],[802,492,156,96],
    [13,602,134,116]
  ];

  /* Image-relative cabinet bounds and center of the top of each display stand. */
  var CASE_POS = {
    garage: { x0:.257, x1:.380, y0:.355, y1:.486, standX:.320, standY:.452, glassY:.455, wide:true },
    wall:   { x0:.362, x1:.508, y0:.433, y1:.595, standX:.435, standY:.536, glassY:.541, wide:true },
    sky:    { x0:.824, x1:.929, y0:.480, y1:.591, standX:.878, standY:.555, glassY:.560, wide:true },
    cyber:  { x0:.803, x1:.966, y0:.679, y1:.812, standX:.882, standY:.768, glassY:.772, wide:true },
    salon:  { x0:.862, x1:.961, y0:.463, y1:.750, standX:.912, standY:.568, glassY:.570, plaqueY:.609, wide:true, physics:true }
  };

  var items = null;        /* 마지막으로 확인한 보유 목록 */
  var choice = null;       /* { item_id, sku, title, at } | null */
  var dismissed = [];      /* 이 기기에서 회수한 item_id (서버가 아직 전시 중이어도 되살리지 않는다) */
  var loading = false;
  var note = '';
  var lastLayout = '';
  var placement = null, placementFrame = 0, placementNode = null;
  var placementStep = 1 / 120;

  function stopPlacement(dropPending) {
    if (placementFrame) w.cancelAnimationFrame(placementFrame);
    placementFrame = 0;
    if (placementNode) {
      placementNode.style.removeProperty('--case-place-x');
      placementNode.style.removeProperty('--case-place-y');
      placementNode.style.removeProperty('--case-place-depth');
      placementNode.classList.remove('co-stage-placing');
    }
    placementNode = null;
    if (dropPending) placement = null;
  }
  /* A short, visual-only inset placement. A projected artwork box stays inside
     the surveyed glass at every step; contact with the shelf is damped. */
  function releasePlacement(el, glass, kx, ky) {
    if (!placement || !glass || !choice || placement.id !== choice.item_id) return;
    var m = modal();
    if (m && m.classList.contains('open')) return; // don't run behind the picker
    if (el.hidden || !w.requestAnimationFrame || d.hidden ||
        (w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      stopPlacement(true); return;
    }
    var node = el.querySelector('.co-stage-ic .co-antique-art');
    if (!node) { stopPlacement(true); return; }
    var artwork = el.querySelector('.co-stage-ic').getBoundingClientRect();
    var cx = (artwork.left + artwork.right) / 2;
    var cy = (artwork.top + artwork.bottom) / 2;
    var halfW = artwork.width / 2, halfH = artwork.height / 2;
    if (halfH < 5 || !Number.isFinite(cx + cy) || artwork.left < glass.left - .75 ||
        artwork.right > glass.right + .75 || artwork.top < glass.top - .75 ||
        artwork.bottom > glass.bottom + .75) { stopPlacement(true); return; }
    placement = null;
    placementNode = node;
    var depth = .83;
    var x = clamp(cx - Math.min(halfW * .22, 13), glass.left + halfW * depth, glass.right - halfW * depth);
    var y = clamp(cy - Math.min(halfH * .45, 17), glass.top + halfH * depth, glass.bottom - halfH * depth);
    var vx = 0, vy = 0, speed = Math.max(130, halfH * 15);
    var t = 0, previous = null, remainder = 0, contact = false;
    var reduced = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)');
    function render() {
      node.style.setProperty('--case-place-x', ((x - cx) * kx).toFixed(3) + 'px');
      node.style.setProperty('--case-place-y', ((y - cy) * ky).toFixed(3) + 'px');
      node.style.setProperty('--case-place-depth', depth.toFixed(4));
    }
    function frame(now) {
      if (d.hidden || el.hidden || !node.isConnected || (reduced && reduced.matches)) { stopPlacement(false); return; }
      if (previous !== null) remainder += Math.min(.045, (now - previous) / 1000);
      previous = now;
      while (remainder >= placementStep) {
        var dt = placementStep;
        remainder -= dt; t += dt;
        depth = 1 - .17 * Math.pow(1 - Math.min(1, t / .28), 2);
        vx += (110 * (cx - x) - 18 * vx) * dt;
        vy += speed * dt;
        x += vx * dt; y += vy * dt;
        var left = glass.left + halfW * depth, right = glass.right - halfW * depth;
        if (x < left || x > right) { x = clamp(x, left, right); vx *= -.15; }
        var ceiling = glass.top + halfH * depth, shelf = glass.bottom - halfH * depth;
        if (y < ceiling) { y = ceiling; vy = Math.max(0, vy); }
        if (y >= shelf) { y = shelf; vy = Math.abs(vy) > 17 ? -.18 * Math.abs(vy) : 0; contact = true; }
      }
      if (t >= .65 || (t >= .34 && contact && Math.abs(x - cx) < .35 && Math.abs(y - cy) < .35 && Math.abs(vy) < 4)) {
        stopPlacement(false); return;
      }
      render();
      placementFrame = w.requestAnimationFrame(frame);
    }
    node.classList.add('co-stage-placing');
    render();
    placementFrame = w.requestAnimationFrame(frame);
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isAdminCase() {
    try { return typeof w.adminMode === 'function' && w.adminMode() === true; }
    catch (_) { return false; }
  }
  function auth() {
    try {
      var admin = isAdminCase();
      var key = localStorage.getItem(admin ? 'ckq.game.blind-admin.device.v1' : 'ckq.game.device-wallet.v1');
      var ch = localStorage.getItem(admin ? 'ckq.game.blind-admin.character.v1' : 'ckq.game.device-character.v1');
      if (/^[a-f0-9]{64}$/.test(key || '') && UUID.test(ch || '')) {
        return { device_key: key, character_id: ch, wallet_scope: admin ? 'admin-test' : 'guest',
          slot: admin ? 'admin-test:' + ch : ch };
      }
    } catch (_) {}
    return null;
  }
  function sameWallet(a, b) {
    return !a || !b ? a === b : a.slot === b.slot && a.device_key === b.device_key;
  }
  var current = null;
  function activeWallet() {
    var a = auth();
    if (!sameWallet(a, current)) {
      stopPlacement(true);
      current = a; pending = null; items = null; loading = false; note = '';
      choice = null; dismissed = [];
    }
    return a;
  }
  function storeKey(base, ch) { return base + ':' + ch; }
  function readStore(base, ch) {
    try {
      var x = JSON.parse(localStorage.getItem(storeKey(base, ch)) || 'null');
      return x && typeof x === 'object' ? x : null;
    } catch (_) { return null; }
  }
  function writeStore(base, ch, value) {
    try { localStorage.setItem(storeKey(base, ch), JSON.stringify(value)); return true; } catch (_) { return false; }
  }
  function loadChoice(ch) {
    var x = readStore(CHOICE, ch);
    choice = null; dismissed = [];
    if (!x) return;
    var it = x.item;
    if (it && UUID.test(it.item_id || '')) choice = { item_id: it.item_id, sku: String(it.sku || ''), title: String(it.title || ''), at: String(it.at || '') };
    if (Array.isArray(x.dismissed)) dismissed = x.dismissed.filter(function (id) { return UUID.test(id || ''); });
  }
  function saveChoice(ch) {
    return writeStore(CHOICE, ch, { item: choice, dismissed: dismissed });
  }
  function meta(sku, title) {
    var m = ITEM[sku];
    return {
      icon: (m && m[0]) || '◇',
      grade: (m && m[1]) || '',
      gradeKo: (m && GRADE[m[1]]) || '',
      title: title || (m && m[2]) || '골동품'
    };
  }
  function itemName(x) { return meta(x && x.sku, x && x.title).title; }
  function artifact(sku, glyph) {
    var tile = ART_SKUS.indexOf(sku);
    return tile < 0 ? esc(glyph) : '<span class="co-antique-art" aria-hidden="true" data-art-tile="'+tile+
      '" style="background-position:'+((tile % 6)*20)+'% '+(Math.floor(tile/6)*20)+'%"></span>';
  }
  /* 받침에 따라 을/를 — '시계을(를)' 같은 어색한 문구를 만들지 않는다 */
  function eul(word) {
    var t = String(word || '').trim();
    if (!t) return '을';
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xac00 || c > 0xd7a3) return '을';
    return (c - 0xac00) % 28 ? '을' : '를';
  }

  function menuKey() { try { return String((w.SHOP && w.SHOP.office) || 'default'); } catch (_) { return 'default'; } }

  /* ── 보유 목록 ─────────────────────────────────────────────────────── */
  function normalize(owned) {
    var out = [];
    (Array.isArray(owned) ? owned : []).forEach(function (x) {
      if (!x || !UUID.test(x.item_id || '')) return;
      out.push({
        item_id: x.item_id,
        sku: String(x.sku || ''),
        title: String(x.title || ''),
        exhibited: x.exhibited === true,
        listed: typeof x.listed_lot_id === 'string' && UUID.test(x.listed_lot_id)
      });
    });
    return out;
  }
  async function fetchInventory(a) {
    var key = PUBLISHABLE;
    var r = await fetch(API, {
      method: 'POST', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(9000),
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key },
      body: JSON.stringify({ action: 'inventory', catalog_version: 2, device_key: a.device_key, character_id: a.character_id, wallet_scope: a.wallet_scope })
    });
    if (!r.ok) throw Error('http');
    var v = await r.json();
    if (!v || v.status !== 'ready' || v.wallet_scope !== a.wallet_scope || !Array.isArray(v.owned)) throw Error('shape');
    return normalize(v.owned);
  }
  function reconcile(list, a) {
    loadChoice(a.slot);
    var byId = {};
    list.forEach(function (x) { byId[x.item_id] = x; });
    var ch = choice;
    if (ch && (!byId[ch.item_id] || byId[ch.item_id].listed)) {
      note = byId[ch.item_id] ? '전시하던 골동품이 경매에 출품되어 진열장에서 내렸습니다.' : '전시하던 골동품을 보유 목록에서 찾지 못해 진열장을 비웠습니다.';
      choice = null;
      saveChoice(a.slot);
    } else if (ch) {
      /* 서버가 준 최신 이름으로 맞춘다 */
      var live = byId[ch.item_id];
      if (live && live.title && live.title !== ch.title) { ch.title = live.title; saveChoice(a.slot); }
    }
    if (!choice) {
      var srv = list.filter(function (x) { return x.exhibited && !x.listed && dismissed.indexOf(x.item_id) === -1; })[0];
      if (srv) {
        choice = { item_id: srv.item_id, sku: srv.sku, title: srv.title, at: new Date().toISOString() };
        saveChoice(a.slot);
      }
    }
    items = list;
  }
  function cachedInventory(a) {
    var x = readStore(CACHE, a.slot);
    if (!x || !Array.isArray(x.owned)) return null;
    return normalize(x.owned);
  }
  function saveCache(list, a) {
    writeStore(CACHE, a.slot, { at: new Date().toISOString(), owned: list });
  }

  var pending = null;
  function refresh(quiet) {
    var a = activeWallet();
    if (pending) return pending;
    if (!a) { paint(); fillSheet(); return Promise.resolve(); }
    loading = true;
    if (!quiet) note = '';
    paint(); fillSheet();
    var task = fetchInventory(a).then(function (list) {
      if (!sameWallet(a, activeWallet()) || pending !== task) return;
      saveCache(list, a);
      reconcile(list, a);
    }).catch(function () {
      if (!sameWallet(a, activeWallet()) || pending !== task) return;
      var cached = cachedInventory(a);
      if (cached) { reconcile(cached, a); note = '서버에 연결하지 못해 이 기기에 남아 있던 보유 목록을 보여 줍니다.'; }
      else note = '보유 골동품을 불러오지 못했습니다. 잠시 뒤 다시 확인해 주세요.';
    }).finally(function () {
      if (pending !== task) return;
      activeWallet();
      loading = false; pending = null;
      paint(); fillSheet(); layoutStage();
    });
    pending = task;
    return task;
  }

  function pick(item) {
    var a = activeWallet();
    if (!a || !item || !(items || []).includes(item) || item.listed || !UUID.test(item.item_id || '')) return;
    stopPlacement(true);
    var key = menuKey();
    if (CASE_POS[key] && CASE_POS[key].physics) placement = { id: item.item_id, office: key };
    choice = { item_id: item.item_id, sku: item.sku, title: item.title, at: new Date().toISOString() };
    dismissed = dismissed.filter(function (id) { return id !== item.item_id; });
    saveChoice(a.slot);
    note = itemName(item) + eul(itemName(item)) + ' 진열장에 전시했습니다.';
    paint(); fillSheet(); layoutStage();
  }
  function remove() {
    var a = activeWallet();
    if (!a || !choice) return;
    stopPlacement(true);
    dismissed = dismissed.indexOf(choice.item_id) === -1 ? dismissed.concat([choice.item_id]) : dismissed;
    note = itemName(choice) + eul(itemName(choice)) + ' 진열장에서 회수했습니다.';
    choice = null;
    saveChoice(a.slot);
    paint(); fillSheet(); layoutStage();
  }

  /* ── 내 회사 카드 ──────────────────────────────────────────────────── */
  function card() { return d.querySelector('[data-company-showcase]'); }
  function paint() {
    activeWallet();
    var box = card();
    if (!box) return;
    var fig = box.querySelector('.co-case-display');
    var kicker = box.querySelector('.co-case-kicker');
    var copy = box.querySelector('.co-case-copy > p');
    var btn = box.querySelector('[data-case-open]');
    var ex = choice;
    var m = ex ? meta(ex.sku, ex.title) : null;
    if (fig) {
      if (ex) {
        fig.innerHTML = '<span class="co-case-glyph">' + artifact(choice.sku,m.icon) + '</span><em class="co-case-plate">' + esc(m.title) + '</em>';
        fig.classList.add('is-full');
      } else {
        fig.innerHTML = '<span>◇</span>';
        fig.classList.remove('is-full');
      }
    }
    if (kicker) kicker.textContent = '회사 컬렉션 · ' + (ex ? '1' : '0') + ' / 1';
    if (copy) {
      copy.innerHTML = ex
        ? '<strong>' + esc(m.title) + '</strong>' + (m.gradeKo ? ' · ' + m.gradeKo : '') + ' · 전시 중입니다.'
        : '<strong>비어 있음</strong> · 회사당 골동품 한 점을 전시하는 공간입니다.';
    }
    if (btn) {
      btn.hidden = false;
      btn.textContent = ex ? '골동품 빼기' : '골동품 넣기';
      btn.setAttribute('aria-label', ex ? m.title + '을 진열장에서 빼기' : '진열장에 전시할 골동품 고르기');
      btn.disabled = loading;
      btn.title = loading ? '보유 골동품을 확인하는 중입니다' : (ex ? '전시를 빼거나 다른 골동품으로 바꿉니다' : '보유한 골동품을 진열장에 전시합니다');
    }
  }

  /* ── 선택 창 ───────────────────────────────────────────────────────── */
  function modal() { return d.getElementById('showcaseModal'); }
  function canViewSalon3D() {
    // The released model is the founder-office postcard, not a stand-in for other antiques.
    return menuKey() === 'salon' && d.body.classList.contains('office-alt') &&
      !d.body.classList.contains('meet-alt') && !!choice && choice.sku === 'old-postcard';
  }
  function closeSalon3D(m) {
    var host = m.querySelector('[data-case-3d-host]');
    var button = m.querySelector('[data-case-3d-toggle]');
    if (!host || !button) return;
    if (host.firstChild) host.replaceChildren();
    host.hidden = true;
    button.textContent = '3D로 자세히 보기';
    button.setAttribute('aria-expanded', 'false');
  }
  function syncSalon3D(m) {
    var panel = m.querySelector('[data-case-3d]');
    if (!panel) return;
    var shown = m.classList.contains('open') && canViewSalon3D();
    if (panel.hidden !== !shown) panel.hidden = !shown;
    if (!shown && !m.querySelector('[data-case-3d-host]').hidden) closeSalon3D(m);
  }
  function toggleSalon3D(m) {
    if (!m.classList.contains('open') || !canViewSalon3D()) return;
    var button = m.querySelector('[data-case-3d-toggle]');
    var host = m.querySelector('[data-case-3d-host]');
    if (!host.hidden) { closeSalon3D(m); return; }
    var frame = d.createElement('iframe');
    frame.title = '초대 사옥 기념엽서 · 3D 진열장';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.src = new URL('salon-showcase-3d.html?v=4#embed', d.baseURI).href;
    host.replaceChildren(frame);
    host.hidden = false;
    button.textContent = '3D 보기 접기';
    button.setAttribute('aria-expanded', 'true');
  }
  function ensureModal() {
    var m = modal();
    if (m) return m;
    m = d.createElement('div');
    m.className = 'hqm';
    m.id = 'showcaseModal';
    m.setAttribute('aria-hidden', 'true');
    m.innerHTML = '<div class="hqsheet" role="dialog" aria-modal="true" aria-labelledby="showcaseTitle" tabindex="-1">'
      + '<div class="hq-h"><span class="em" aria-hidden="true">🏛️</span><b id="showcaseTitle">유리 진열장</b><em>보유 골동품 전시 · 회수</em>'
      + '<button class="hq-x" type="button" data-case-close aria-label="닫기">✕</button></div>'
      + '<div class="hq-body"><p class="case-note" data-case-note role="status"></p>'
      + '<div data-case-current></div>'
      + '<div class="case-3d" data-case-3d hidden><button type="button" class="case-act case-3d-toggle" data-case-3d-toggle aria-expanded="false" aria-controls="salonCaseViewer">3D로 자세히 보기</button>'
      + '<div class="case-3d-host" data-case-3d-host id="salonCaseViewer" hidden></div></div>'
      + '<h4 class="case-sub">보유 골동품 <span data-case-count></span></h4>'
      + '<ul class="case-list" data-case-list></ul>'
      + '<p class="case-foot">전시는 이 기기에 저장됩니다. 경매에 출품한 골동품은 진열할 수 없고, 진열 중인 골동품은 경매에 올릴 수 없습니다.</p>'
      + '</div></div>';
    d.body.appendChild(m);
    m.addEventListener('click', function (e) {
      if (e.target === m) closeSheet();
      var x = e.target.closest('[data-case-close]');
      if (x) { e.preventDefault(); closeSheet(); }
      var view3D = e.target.closest('[data-case-3d-toggle]');
      if (view3D) { e.preventDefault(); toggleSalon3D(m); return; }
      var rm = e.target.closest('[data-case-remove]');
      if (rm) { e.preventDefault(); remove(); }
      var pk = e.target.closest('[data-case-pick]');
      if (pk) {
        e.preventDefault();
        var id = pk.getAttribute('data-case-pick');
        var hit = (items || []).filter(function (it) { return it.item_id === id; })[0];
        if (hit) pick(hit);
      }
    });
    return m;
  }
  function openSheet() {
    var m = ensureModal();
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    fillSheet();
    refresh(true); /* 화면을 열 때마다 보유 목록을 새로 확인한다 */
    var sheet = m.querySelector('.hqsheet');
    if (sheet) { try { sheet.focus({ preventScroll: true }); } catch (_) {} }
  }
  function closeSheet() {
    var m = modal();
    if (!m) return;
    closeSalon3D(m);
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
    if (placement) layoutStage();
  }
  function fillSheet() {
    var m = modal();
    if (!m) return;
    var noteEl = m.querySelector('[data-case-note]');
    var curEl = m.querySelector('[data-case-current]');
    var listEl = m.querySelector('[data-case-list]');
    var cntEl = m.querySelector('[data-case-count]');
    var a = activeWallet();
    syncSalon3D(m);
    if (noteEl) {
      var missing = isAdminCase() ? '관리자창에서 테스트 G 지갑을 먼저 연결해 주세요.' : '가상사옥에서 게스트 지갑을 먼저 연결해 주세요.';
      noteEl.textContent = a ? (loading ? '보유 골동품을 확인하는 중입니다…' : note || (a.wallet_scope === 'admin-test' ? '관리자 테스트 G 지갑의 보유품입니다.' : '')) : missing;
      noteEl.hidden = !noteEl.textContent;
    }
    if (curEl) {
      if (choice) {
        var cm = meta(choice.sku, choice.title);
        curEl.innerHTML = '<div class="case-cur"><span class="case-ic" aria-hidden="true">' + artifact(choice.sku,cm.icon) + '</span>'
          + '<span class="case-tx"><b>' + esc(cm.title) + '</b><i>' + (cm.gradeKo || '보유') + ' · 전시 중</i></span>'
          + '<button type="button" class="case-act case-take" data-case-remove>전시 빼기</button></div>';
      } else {
        curEl.innerHTML = '<div class="case-cur is-empty"><span class="case-ic" aria-hidden="true">◇</span>'
          + '<span class="case-tx"><b>진열장이 비어 있습니다</b><i>아래 보유 골동품에서 한 점을 골라 전시하세요.</i></span></div>';
      }
    }
    if (listEl) {
      listEl.replaceChildren();
      var list = items || [];
      var shown = 0;
      list.forEach(function (it) {
        if (choice && it.item_id === choice.item_id) return;
        var li = d.createElement('li');
        var mm = meta(it.sku, it.title);
        li.className = 'case-row';
        var ic = d.createElement('span'); ic.className = 'case-ic'; ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = artifact(it.sku,mm.icon);
        var tx = d.createElement('span'); tx.className = 'case-tx';
        var b = d.createElement('b'); b.textContent = mm.title;
        var i = d.createElement('i'); i.textContent = (mm.gradeKo || '보유') + (it.listed ? ' · 경매 출품 중' : ' · 보유 중');
        tx.append(b, i);
        li.append(ic, tx);
        var act = d.createElement('button');
        act.type = 'button'; act.className = 'case-act'; act.textContent = '전시';
        act.setAttribute('data-case-pick', it.item_id);
        act.setAttribute('aria-label', mm.title + '을 진열장에 전시');
        if (it.listed) { act.disabled = true; act.textContent = '전시 불가'; act.title = '경매에 출품한 골동품은 진열할 수 없습니다'; }
        li.append(act);
        listEl.append(li);
        shown++;
      });
      if (!shown) {
        var empty = d.createElement('li');
        empty.className = 'case-row is-empty';
        empty.textContent = items ? '전시할 수 있는 다른 골동품이 없습니다.' : !a ? '지갑 연결 후 보유품이 표시됩니다.' : loading ? '보유 골동품을 확인하고 있습니다.' : '표시할 보유 목록이 없습니다.';
        listEl.append(empty);
      }
      if (cntEl) cntEl.textContent = items ? '(' + shown + '점)' : '';
    }
  }

  /* ── 대표실 무대 위 진열장 ─────────────────────────────────────────────
     · 무대 사진은 두 곳에 그려진다 — 본사/사무실 무대(.plane .roomshot)와
       내 회의실 무대(#meetStage #msBg). 보이는 쪽에만 얹는다.
     · 좌표 계산은 **화면에 그려진 사진 사각형** 기준이라 3D 변형·크롭이 있어도 맞는다.
     · 사진 속 진열장을 기준으로 하되, 작은 화면에서도 누를 수 있는 크기로 표시한다. */
  function stageScene() { return d.getElementById('scene'); }
  function stageCandidates() {
    var out = [];
    var ms = d.getElementById('meetStage'), bg = d.getElementById('msBg');
    if (ms && bg) out.push({ host: ms, img: bg });
    var pl = d.getElementById('plane'), shot = pl && pl.querySelector('.roomshot');
    if (pl && shot) out.push({ host: pl, img: shot });
    return out;
  }
  function ensureStage() {
    var scene = stageScene();
    if (!scene) return null;
    var el = scene.querySelector('[data-co-stage-case]');
    if (!el) {
      el = d.createElement('button');
      el.type = 'button';
      el.className = 'co-stage-case';
      el.setAttribute('data-co-stage-case', '');
      el.innerHTML = '<span class="co-stage-ic" aria-hidden="true"></span><span class="co-stage-plate"></span>';
      el.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openSheet(); });
      scene.appendChild(el);
    }
    return el;
  }
  function ratio(str, fallback) {
    var m = /(-?\d+(?:\.\d+)?)%/.exec(String(str || ''));
    return m ? Number(m[1]) / 100 : fallback;
  }
  function intersect(a, b) {
    return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  }
  function area(r) {
    return Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function rect(x, y, W, H) { return { left:x, top:y, right:x + W, bottom:y + H }; }
  function blockingRects(scene) {
    var blocked = [];
    /* Use the inner silhouette rather than the wide transparent canvas of the room character. */
    var actors = scene.querySelectorAll('#officeOwner, #hqOfficeSecretary, #msLead, #msFigure');
    actors.forEach(function (actor) {
      if (actor.hidden || !actor.getClientRects().length) return;
      var b = (actor.querySelector('img') || actor).getBoundingClientRect();
      var padding = b.width * 0.225;
      var core = { left:b.left + padding, right:b.right - padding,
        top:b.top + b.height * .20, bottom:b.bottom };
      if (area(core)) blocked.push(core);
    });
    scene.querySelectorAll('button:not([data-co-stage-case]), .ms-lock, #msCard, #hqOfficeSecretaryChoice').forEach(function (control) {
      if (control.hidden || !control.getClientRects().length) return;
      var s = w.getComputedStyle(control);
      if (s.visibility === 'hidden' || s.pointerEvents === 'none') return;
      var b = control.getBoundingClientRect();
      if (area(b)) blocked.push(b);
    });
    return blocked;
  }
  var labelMeasure = null;
  function canvasMeasure(label, fontSize) {
    labelMeasure = labelMeasure || d.createElement('canvas').getContext('2d');
    if (!labelMeasure) return label.length * fontSize;
    labelMeasure.font = '700 '+fontSize+'px system-ui, sans-serif';
    return labelMeasure.measureText(label).width;
  }
  function layoutStage() {
    var m = modal();
    if (m && m.classList.contains('open')) syncSalon3D(m);
    var scene = stageScene();
    var el = ensureStage();
    if (!el) return;
    var key = menuKey();
    var pos = CASE_POS[key], glass = null;
    if (placement && placement.office !== key) stopPlacement(true);
    function hide() { if (!el.hidden) el.hidden = true; if (placementNode) stopPlacement(false); }
    if (!pos || !scene) { hide(); return; }
    var sr = scene.getBoundingClientRect();
    if (sr.height < 40 || sr.width < 40) { hide(); return; }
    var list = stageCandidates(), img = null, visible = null;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var src = c.img.getAttribute('src') || '';
      if (src.indexOf('office-' + key) === -1 || !c.img.naturalWidth || !c.img.naturalHeight) continue;
      var h = c.host.getBoundingClientRect();
      var r = intersect(intersect(h, sr), c.img.getBoundingClientRect());
      if (r.right - r.left < 40 || r.bottom - r.top < 40) continue;
      img = c.img; visible = r; break;
    }
    if (!img) { hide(); return; }
    /* Convert the cabinet from photo coordinates to scene pixels. A flat overlay keeps a
       usable finger target even when the picture is perspective-transformed or tightly cropped. */
    var ir = img.getBoundingClientRect();
    var W = img.offsetWidth || img.clientWidth, H = img.offsetHeight || img.clientHeight;
    if (!W || !H) { hide(); return; }
    var iw = img.naturalWidth, ih = img.naturalHeight;
    var style = w.getComputedStyle(img);
    var sc = style.objectFit === 'contain' ? Math.min(W / iw,H / ih) : Math.max(W / iw,H / ih);
    var photoW = style.objectFit === 'fill' ? W : iw * sc;
    var photoH = style.objectFit === 'fill' ? H : ih * sc;
    var op = String(style.objectPosition || '50% 50%').split(' ');
    var px = ratio(op[0], .5), py = ratio(op[1], .5);
    var dx = (W - photoW) * px, dy = (H - photoH) * py;
    var kx = ir.width / W, ky = ir.height / H;
    var cabinet = rect(ir.left + (dx + pos.x0 * photoW) * kx,
      ir.top + (dy + pos.y0 * photoH) * ky,
      (pos.x1 - pos.x0) * photoW * kx, (pos.y1 - pos.y0) * photoH * ky);
    /* Never substitute an edge badge for a cropped cabinet. The mobile photo
       framing keeps the physical cabinet visible and the item on its pedestal. */
    var shown = intersect(cabinet, visible);
    var standX = ir.left + (dx + pos.standX * photoW) * kx;
    var standY = ir.top + (dy + pos.standY * photoH) * ky;
    if (shown.right - shown.left < (cabinet.right - cabinet.left) * .75 ||
        standX < shown.left || standX > shown.right || standY < shown.top || standY > shown.bottom) { hide(); return; }
    var tileIndex = choice ? ART_SKUS.indexOf(choice.sku) : -1;
    var photoItem = tileIndex >= 0, tightArt = null;
    var shownWidth = shown.right - shown.left;
    var artRoom = Math.min((standY - shown.top - 3) / .74, 2 * (standX - shown.left - 2), 2 * (shown.right - standX - 2));
    var iconSize = photoItem ? Math.max(10,Math.floor(Math.min(shownWidth * .91, artRoom, 54)))
      : clamp(Math.round((cabinet.right - cabinet.left) * .42),16,30);
    /* Mount the engraved plate low on the pedestal; in shallow cabinets it
       shares the top of the stand, so both the piece and plate fit behind glass. */
    var inset = Math.max(2, (shown.right - shown.left) * .10);
    var innerLeft = shown.left + inset, innerRight = shown.right - inset;
    var labelWidth = Math.max(0, Math.min(choice ? 88 : 72,innerRight - innerLeft));
    var labelLeft = clamp(standX - labelWidth / 2,innerLeft,innerRight - labelWidth);
    var labelFont = clamp(labelWidth / 6, 7, 9);
    var minLabelHeight = Math.ceil(labelFont * 1.08 + 2);
    var labelFloor = shown.bottom - 1;
    var spare = labelFloor - standY - minLabelHeight;
    var labelTop = Math.min(labelFloor - minLabelHeight,standY + Math.min(11, Math.max(0, spare) * .72));
    var labelHeight = Math.min(minLabelHeight * 2,labelFloor - labelTop);
    var hasLabelRoom = labelWidth >= 17 && labelTop >= shown.top + 1;
    var iconHeight = photoItem ? Math.round(iconSize * .74) : iconSize;
    var footY = choice && hasLabelRoom ? Math.min(standY+(photoItem?3:0),labelTop - 2) : standY;
    var cx = standX, cy = footY - (choice ? iconHeight / 2 : 12);
    if (pos.wide) {
      // Fit the artwork and engraved plate into the visible glass opening, not the furniture's outer frame.
      var clearance = Math.max(1.4, Math.min(5, shownWidth * .027));
      var glassTop = shown.top + clearance;
      var glassBottom = shown.bottom - clearance;
      var displayFloor = pos.glassY ? Math.min(glassBottom, ir.top + (dy + pos.glassY * photoH) * ky) : glassBottom;
      cx = (shown.left + shown.right) / 2;
      var interiorWidth = shownWidth - 2 * clearance;
      labelWidth = Math.min(122, pos.plaqueY ? Math.max(interiorWidth, photoW * kx * .135) : interiorWidth);
      labelLeft = cx - labelWidth / 2;
      var caption = choice ? itemName(choice) : '골동품 전시';
      labelFont = clamp(labelWidth / 8, pos.plaqueY ? 7.5 : 7, 12);
      var measure = canvasMeasure(caption, labelFont);
      if (measure > labelWidth - 5) {
        labelFont = Math.max(pos.plaqueY ? 7.5 : 6.5, labelFont * (labelWidth - 5) / measure);
      }
      minLabelHeight = labelHeight = Math.ceil(labelFont * 1.08 + 2);
      if (canvasMeasure(caption, labelFont) > labelWidth - 5 &&
          glassBottom - glassTop >= labelHeight * 3) {
        labelHeight = Math.ceil(labelFont * 2.16 + 2);
      }
      labelTop = pos.plaqueY
        ? Math.max(shown.top, Math.min(glassBottom - labelHeight, ir.top + (dy + pos.plaqueY * photoH) * ky))
        : glassBottom - labelHeight;
      var objectBottom = Math.min(displayFloor - (pos.plaqueY ? Math.min(3, shownWidth * .038) : 0), labelTop - 1);
      var pictureHeight = objectBottom - glassTop;
      if (labelWidth < 20 || pictureHeight < 8) { hide(); return; }
      hasLabelRoom = true;
      if (photoItem) {
        var bounds = ART_BOUNDS[tileIndex];
        var scale = Math.min(interiorWidth / bounds[2], pictureHeight / bounds[3], 1.4);
        tightArt = [bounds[0],bounds[1],scale];
        iconSize = bounds[2] * scale;
        iconHeight = bounds[3] * scale;
      } else {
        iconSize = iconHeight = Math.floor(Math.min(24, pictureHeight));
      }
      cy = objectBottom - iconHeight / 2;
      if (pos.physics && photoItem) {
        glass = { left: shown.left + clearance, right: shown.right - clearance, top: glassTop, bottom: objectBottom };
      }
    }
    var size = pos.wide ? clamp(Math.round(Math.min(shownWidth, 76)),46,76)
      : clamp(Math.round(cabinet.right - cabinet.left),46,54);
    if (visible.right - visible.left < size || visible.bottom - visible.top < size) { hide(); return; }
    var blocked = blockingRects(scene);
    function overlaps(r) { return blocked.some(function (b) { return area(intersect(r,b)) > 0; }); }
    var target = null;
    /* A slight adjustment keeps the hit box off a character or control while still touching
       the same cabinet. The overlay disappears only when there is no safe nearby placement. */
    var nudges = [[0,0],[0,-10],[0,10],[-10,0],[10,0],[0,-18],[0,18],[-18,0],[18,0],[-12,-12],[12,-12],[-12,12],[12,12]];
    for (var n = 0; n < nudges.length; n++) {
      var tx = clamp(cx + nudges[n][0] - size / 2, visible.left, visible.right - size);
      var ty = clamp(cy + nudges[n][1] - size / 2, visible.top, visible.bottom - size);
      var box = rect(tx,ty,size,size);
      if (cx >= box.left + 7 && cx <= box.right - 7 && cy >= box.top + 7 && cy <= box.bottom - 7 && !overlaps(box)) { target = box; break; }
    }
    if (!target) { hide(); return; }
    var stageW = scene.clientWidth || sr.width, stageH = scene.clientHeight || sr.height;
    var sx = stageW / sr.width, sy = stageH / sr.height;
    var proposedLabel = rect(labelLeft,labelTop,labelWidth,labelHeight);
    // Size the brass plate to the cabinet, not to the caption. Long titles
    // stay available in the button label and detail view without swelling the plate.
    if (pos.plaqueY) {
      labelWidth = shownWidth * .55;
      labelHeight = clamp(shownWidth * .124, 5, 14);
      labelFont = clamp(labelHeight * .51, 3, 7);
      labelLeft = standX - labelWidth / 2;
      labelTop = ir.top + (dy + pos.plaqueY * photoH) * ky - labelHeight / 2;
      proposedLabel = rect(labelLeft, labelTop, labelWidth, labelHeight);
      hasLabelRoom = !!choice && labelWidth >= 16 && area(intersect(proposedLabel, visible)) >= area(proposedLabel) - .05;
      minLabelHeight = labelHeight;
    }
    var label = hasLabelRoom && labelHeight >= minLabelHeight - .01 && !overlaps(proposedLabel) ? proposedLabel : null;
    if (el.parentNode !== scene) scene.appendChild(el);
    var a = auth();
    var mm = choice && meta(choice.sku,choice.title);
    var labelText = mm ? mm.title : (a ? '골동품 전시' : '진열장');
    var layout = [target.left - sr.left,target.top - sr.top,size,sx,sy,cx,cy,label && label.left,
      label && label.top,labelWidth,labelHeight,labelFont,iconSize,iconHeight,!!pos.wide,!!mm,labelText,mm && mm.icon,choice && choice.sku,!!photoItem].join('|');
    if (layout === lastLayout && !el.hidden) {
      releasePlacement(el, glass, sx, sy); return;
    }
    if (placementNode) stopPlacement(false);
    lastLayout = layout;
    el.hidden = false;
    el.style.left = (target.left - sr.left) * sx + 'px';
    el.style.top = (target.top - sr.top) * sy + 'px';
    el.style.width = size * sx + 'px';
    el.style.height = size * sy + 'px';
    el.style.setProperty('--case-pin-x', clamp((cx-target.left)*sx,7,(size-7)*sx)+'px');
    el.style.setProperty('--case-pin-y', clamp((cy-target.top)*sy,7,(size-7)*sy)+'px');
    el.style.setProperty('--case-icon', iconSize+'px');
    var ic = el.querySelector('.co-stage-ic');
    var plate = el.querySelector('.co-stage-plate');
    el.classList.toggle('is-empty', !mm);
    el.classList.toggle('is-wide-case', !!pos.wide);
    el.classList.toggle('is-recessed-case', !!pos.plaqueY);
    if (pos.plaqueY && glass) {
      el.style.setProperty('--case-glass-x', (glass.left - target.left) * sx + 'px');
      el.style.setProperty('--case-glass-y', (glass.top - target.top) * sy + 'px');
      el.style.setProperty('--case-glass-width', (glass.right - glass.left) * sx + 'px');
      el.style.setProperty('--case-glass-height', (glass.bottom - glass.top) * sy + 'px');
    }
    ic.style.height = photoItem || pos.wide ? iconHeight+'px' : '';
    ic.innerHTML = artifact(choice && choice.sku,mm ? mm.icon : '+');
    if (tightArt) {
      var tile = ic.firstElementChild, scale = tightArt[2];
      tile.style.backgroundSize = (960 * scale)+'px '+(720 * scale)+'px';
      tile.style.backgroundPosition = (-tightArt[0] * scale)+'px '+(-tightArt[1] * scale)+'px';
    }
    plate.textContent = labelText;
    plate.hidden = !label;
    if (label) {
      plate.style.left = (label.left - target.left) * sx + 'px';
      plate.style.top = (label.top - target.top) * sy + 'px';
      plate.style.width = labelWidth * sx + 'px';
      plate.style.height = pos.plaqueY ? labelHeight * sy + 'px' : '';
      plate.style.maxHeight = labelHeight * sy + 'px';
      plate.style.fontSize = labelFont+'px';
      plate.classList.toggle('is-single',labelHeight < Math.ceil(labelFont * 2.16 + 2));
    }
    el.setAttribute('aria-label', mm ? '진열장 · ' + mm.title + ' 전시 중 — 눌러서 바꾸거나 빼기'
      : '빈 유리 진열장 — 눌러서 골동품 전시');
    el.title = mm ? mm.title + ' · 진열장 관리' : '빈 유리 진열장 · 골동품 전시하기';
    releasePlacement(el, glass, sx, sy);
  }

  /* ── 연결 ──────────────────────────────────────────────────────────── */
  function initCard() {
    var box = card();
    if (!box) return;
    if (!box.querySelector('[data-case-open]')) {
      var actions = box.querySelector('.co-case-actions');
      var link = box.querySelector('.co-case-link');
      if (!actions) {
        actions = d.createElement('div');
        actions.className = 'co-case-actions';
        if (link && link.parentNode) link.parentNode.insertBefore(actions, link);
        else (box.querySelector('.co-case-copy') || box).appendChild(actions);
        if (link) actions.appendChild(link);
      }
      var btn = d.createElement('button');
      btn.type = 'button';
      btn.className = 'co-case-btn';
      btn.setAttribute('data-case-open', '');
      btn.hidden = true;
      btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openSheet(); });
      actions.insertBefore(btn, actions.firstChild);
    }
    paint();
  }
  function boot() {
    initCard();
    ensureModal();
    fillSheet();
    paint();
    layoutStage();
    if (auth()) refresh(true);
    d.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      var m = modal();
      if (m && m.classList.contains('open')) { e.preventDefault(); closeSheet(); }
    });
    if (w.MutationObserver) {
      var mo = new MutationObserver(function () { layoutStage(); });
      ['.roomshot', '#msBg'].forEach(function (sel) {
        var shot = d.querySelector(sel);
        if (shot) {
          mo.observe(shot, { attributes: true, attributeFilter: ['src', 'style'] });
          shot.addEventListener('load', layoutStage);
        }
      });
      mo.observe(d.body, { attributes: true, attributeFilter: ['class'] });
    }
    var t = 0;
    w.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(layoutStage, 120); });
    w.addEventListener('orientationchange', function () { setTimeout(layoutStage, 260); });
    function onWalletChange() { if (activeWallet() && !items) refresh(true); else { paint(); fillSheet(); layoutStage(); } }
    w.addEventListener('ckq-device-wallet-updated', onWalletChange);
    w.addEventListener('ckq-admin-blind-wallet', onWalletChange);
    w.addEventListener('storage', function (e) { if (!e.key || /^ckq\.game\.(device-|blind-admin\.)/.test(e.key)) onWalletChange(); });
    /* 사무실을 바꾸면 배경이 곧바로 바뀌므로 몇 번 더 맞춰 본다 */
    setInterval(function () {
      if (d.hidden) return;
      if (!sameWallet(current, auth())) onWalletChange();
      else layoutStage();
    }, 1600);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else boot();

  w.ckqShowcase = {
    open: openSheet,
    close: closeSheet,
    state: function () { activeWallet(); return { choice: choice, items: items, loading: loading, note: note }; },
    refresh: function () { return refresh(true); }
  };
})(window, document);
