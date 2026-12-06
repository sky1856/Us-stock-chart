/* ChoKo QUANT 가상사옥 — hq_mail
   ✉️ 인게임 메일함 (2026-12-01 회장님 지시)
   · 게스트·유저 메일함 — 상단 ✉️ 메일 + 안 읽은/미수령 빨간 배지 · 목록(보낸이·제목·시각·선물) · 본문 · [🎁 선물 받기]
   · 선물 수령 — 현금(G)=SHOP.earn(지갑) / 서적=📦 SHOP.bookBag / 아이템=SHOP.ck5[cat].own
   · 회장(개발자) 발송 — 👑 관리자 창 안 ✉️ 메일 발송 (전체 게스트 / 특정 1명 · 제목·본문·선물)
   · 저장 — Supabase hq_messages 의 전용 방(room='__mail__', role='mail')에 행 하나 = 메일 하나(JSON 본문).
     수령 완료는 role='mail_claim' 행 + 로컬 claimed 로 두 곳에 남긴다(다른 기기에서도 중복 수령 없음).
   · 자동 알림 — 스카우트(이적) · 지분 투자/M&A · 시즌 정산 같은 대표 이벤트는 local 메일로 바로 넣는다.
   · 이 파일은 '선언'만 담는다 — 실행문은 파일 끝 __HQ_BOOT 큐(hq_boot.js 가 순서대로 실행). */
'use strict';

var MAIL_ROOM = '__mail__';
var MAIL_LS_CLAIM = 'ckq.hq.mail.claim.v1';
var MAIL_LS_LOCAL = 'ckq.hq.mail.local.v1';
var MAIL = { rows: [], at: 0, busy: false, sel: '', sub: null, seen: {} };

function mailEsc(v) { return String(v == null ? '' : v).replace(/[<>&"]/g, function (c) { return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]; }); }
function mailNow() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
function mailNewId() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ── 로컬 저장(수령 완료 · 자동 알림) ─────────────────────────────────────── */
function mailClaimMap() {
  try { var o = JSON.parse(localStorage.getItem(MAIL_LS_CLAIM) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
}
function mailClaimSet(mid) {
  if (!mid) return;
  var m = mailClaimMap(); m[String(mid)] = 1;
  try { localStorage.setItem(MAIL_LS_CLAIM, JSON.stringify(m)); } catch (e) {}
}
function mailClaimed(mid) { return !!mailClaimMap()[String(mid)]; }
function mailLocalList() {
  try { var a = JSON.parse(localStorage.getItem(MAIL_LS_LOCAL) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function mailLocalSave(list) {
  try { localStorage.setItem(MAIL_LS_LOCAL, JSON.stringify((list || []).slice(-60))); } catch (e) {}
}

/* ── 메일 한 건 = {mid,to,from,title,body,gift,at} ─────────────────────────── */
function mailParseRow(r) {
  if (!r) return null;
  var t = String(r.text || '');
  var p = null;
  try { p = JSON.parse(t); } catch (e) { p = null; }
  if (!p || typeof p !== 'object') p = { title: '메일', body: t, gift: { kind: 'none' } };
  var mid = String(p.mid || p.id || ('r' + (r.id == null ? '' : r.id)));
  return { mid: mid, to: String(p.to || '전체'), from: String(p.from || r.sender || '초코퀀트'),
    title: String(p.title || '메일'), body: String(p.body || ''),
    gift: (p.gift && typeof p.gift === 'object') ? p.gift : { kind: 'none' },
    at: String(p.at || String(r.created_at || '').replace('T', ' ').slice(0, 16)) };
}
function mailMine(m) {
  if (!m) return false;
  var to = String(m.to || '전체').trim();
  if (to === '전체' || to === 'all' || to === '*') return true;
  var me = '';
  try { me = String(lbName() || ''); } catch (e) { me = ''; }
  if (me && to === me.trim()) return true;
  try { if (String(MY_NAME || '') && to === String(MY_NAME).trim()) return true; } catch (e) {}
  return false;
}
function mailAll() {
  var out = [], seen = {};
  var server = MAIL.rows || [];
  server.forEach(function (m) {
    if (!m || seen[m.mid]) return;
    seen[m.mid] = 1; out.push(m);
  });
  mailLocalList().forEach(function (m) {
    if (!m || !m.mid || seen[m.mid]) return;
    seen[m.mid] = 1; out.push(m);
  });
  out = out.filter(mailMine);
  out.sort(function (a, b) {
    var x = String(a.at || ''), y = String(b.at || '');
    if (x === y) return 0;
    return x < y ? 1 : -1;
  });
  return out;
}
function mailUnreadCount() {
  var n = 0;
  mailAll().forEach(function (m) { if (!mailClaimed(m.mid)) n++; });
  return n;
}

/* ── 배지 · 화면 ───────────────────────────────────────────────────────────── */
function paintMailBadge() {
  var n = 0;
  try { n = mailUnreadCount(); } catch (e) { n = 0; }
  Array.prototype.forEach.call(document.querySelectorAll('[data-mail-badge]'), function (el) {
    el.textContent = n > 99 ? '99+' : String(n);
    if (n > 0) { el.hidden = false; el.removeAttribute('hidden'); } else { el.hidden = true; el.setAttribute('hidden', 'hidden'); }
    el.setAttribute('aria-label', n > 0 ? '수령하지 않은 메일 ' + n + '건' : '새 메일 없음');
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-hq-mail]'), function (el) {
    el.classList.toggle('has-mail', n > 0);
    var t = n > 0 ? '✉️ 메일 — 수령하지 않은 메일 ' + n + '건' : '✉️ 메일함';
    el.setAttribute('title', t);
    el.setAttribute('aria-label', t);
  });
}
function mailGiftText(g) {
  if (!g || !g.kind || g.kind === 'none') return '';
  if (g.kind === 'cash') return '💵 ' + hqGold(hqNum(g.amount));
  if (g.kind === 'book') return '📗 ' + (g.nm || '경험치 책');
  if (g.kind === 'item') return '🎁 ' + (g.nm || '아이템');
  return '';
}
function mailListHTML() {
  var list = mailAll();
  if (!list.length) return '<li class="ml-empty">받은 메일이 없습니다 — 초코퀀트에서 보내는 알림이 여기로 옵니다.</li>';
  return list.map(function (m) {
    var un = !mailClaimed(m.mid);
    var g = mailGiftText(m.gift);
    return '<li><button type="button" class="ml-item' + (un ? ' unread' : '') + (MAIL.sel === m.mid ? ' on' : '') + '" data-mail-item="' + mailEsc(m.mid) + '">'
      + '<span class="ml-ic" aria-hidden="true">' + (g ? '🎁' : '✉️') + '</span>'
      + '<span class="ml-tx"><b>' + mailEsc(m.title) + '</b>'
      + '<em>' + mailEsc(m.from) + ' · ' + mailEsc(m.at || '') + '</em></span>'
      + (g ? '<i class="ml-gift">' + mailEsc(g) + '</i>' : '')
      + (un ? '<u class="ml-dot" aria-label="새 메일"></u>' : '')
      + '</button></li>';
  }).join('');
}
function mailDetailHTML() {
  var list = mailAll();
  var m = null;
  for (var i = 0; i < list.length; i++) if (list[i].mid === MAIL.sel) { m = list[i]; break; }
  if (!m) m = list[0];
  if (!m) return '<div class="ml-detail-empty">왼쪽에서 메일을 고르면 본문이 열립니다.</div>';
  MAIL.sel = m.mid;
  var claimed = mailClaimed(m.mid);
  var g = m.gift || { kind: 'none' };
  var hasGift = g.kind && g.kind !== 'none';
  return '<div class="ml-dh"><b>' + mailEsc(m.title) + '</b><em>' + mailEsc(m.from) + ' · ' + mailEsc(m.at || '') + ' · 받는 사람 ' + mailEsc(m.to || '전체') + '</em></div>'
    + '<div class="ml-body">' + mailEsc(m.body || '').replace(/\n/g, '<br>') + '</div>'
    + (hasGift
        ? '<div class="ml-giftbox"><span>' + mailEsc(mailGiftText(g)) + '</span>'
          + (claimed
              ? '<b class="ml-claimed">✅ 수령 완료</b>'
              : '<button type="button" class="ml-claim" data-mail-claim="' + mailEsc(m.mid) + '">🎁 선물 받기</button>')
          + '</div>'
        : '<div class="ml-nogift">' + (claimed ? '✅ 확인함' : '<button type="button" class="ml-claim ghost" data-mail-claim="' + mailEsc(m.mid) + '">✅ 확인</button>') + '</div>');
}
function paintMail() {
  var listEl = document.getElementById('mailList');
  if (listEl) listEl.innerHTML = mailListHTML();
  var bodyEl = document.getElementById('mailBody');
  if (bodyEl) bodyEl.innerHTML = mailDetailHTML();
  paintMailBadge();
}

/* ── 수령 — 현금 / 서적 / 아이템 ───────────────────────────────────────────── */
function mailGiveGift(g) {
  if (!g || !g.kind || g.kind === 'none') return '확인했습니다';
  if (g.kind === 'cash') {
    var amt = Math.round(hqNum(g.amount) * 100) / 100;
    if (!(amt > 0)) return '금액 0원';
    try { SHOP.earn = Math.round((hqNum(SHOP.earn) + amt) * 100) / 100; shopSave(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
    try { if (typeof paintWallet === 'function') paintWallet(); } catch (e) {}
    return '💵 ' + hqGold(amt) + ' 지갑에 입금';
  }
  if (g.kind === 'book') {
    var k = String(g.key || '');
    if (!k) return '서적 정보 없음';
    try { bagAdd(k, 1); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
    return '📦 ' + (g.nm || '경험치 책') + ' 1권을 서적 보관함에 넣었습니다';
  }
  if (g.kind === 'item') {
    var cat = String(g.cat || 'ceo'), key = String(g.key || '');
    if (!key) return '아이템 정보 없음';
    try { ck5Set(cat).own[key] = 1; shopSave(); } catch (e) {}
    try { paintShop(); } catch (e) {}
    try { if (typeof paintHall === 'function') paintHall(); } catch (e) {}
    return '🎁 ' + (g.nm || '아이템') + '을(를) 보유 목록에 넣었습니다';
  }
  return '확인했습니다';
}
function mailClaim(mid) {
  var list = mailAll(), m = null;
  for (var i = 0; i < list.length; i++) if (list[i].mid === mid) { m = list[i]; break; }
  if (!m) return;
  if (mailClaimed(mid)) { hqToast('이미 수령한 메일입니다', 'warn'); return; }
  var msg = '';
  try { msg = mailGiveGift(m.gift); } catch (e) { msg = '선물 처리 중 오류'; }
  mailClaimSet(mid);
  MAIL.sel = mid;
  paintMail();
  hqToast('✉️ ' + (m.title || '메일') + ' — ' + msg, 'ok');
  /* 수령 완료를 서버에도 남긴다(다른 기기에서 중복 수령 방지). 실패해도 로컬은 이미 완료. */
  try {
    if (typeof hqRestPost === 'function') {
      hqRestPost('/rest/v1/hq_messages', [{ room: MAIL_ROOM, sender: String(lbName() || '게스트'), role: 'mail_claim', text: String(mid) }])
        .then(function (ok) { if (!ok) MAIL.claimQueue = (MAIL.claimQueue || []).concat([mid]); });
    }
  } catch (e) {}
}

/* ── 서버 읽기(실시간 + REST) ──────────────────────────────────────────────── */
function mailFetch(done) {
  if (MAIL.busy) { if (done) setTimeout(done, 60); return; }
  if (typeof hqRestGet !== 'function') { if (done) done(); return; }
  MAIL.busy = true;
  var q1 = hqRestGet('/rest/v1/hq_messages?select=id,sender,role,text,created_at&room=eq.' + encodeURIComponent(MAIL_ROOM) + '&role=eq.mail&order=created_at.desc&limit=200');
  var q2 = hqRestGet('/rest/v1/hq_messages?select=text&room=eq.' + encodeURIComponent(MAIL_ROOM) + '&role=eq.mail_claim&order=created_at.desc&limit=500');
  Promise.all([q1, q2]).then(function (res) {
    MAIL.busy = false;
    MAIL.at = Date.now();
    var rows = Array.isArray(res[0]) ? res[0] : null;
    if (rows) {
      MAIL.rows = rows.map(mailParseRow).filter(Boolean);
      /* 서버 수령 완료 표시를 로컬에 합친다 */
      var claims = Array.isArray(res[1]) ? res[1] : [];
      var cm = mailClaimMap(), changed = false;
      claims.forEach(function (c) { var k = String((c && c.text) || ''); if (k && !cm[k]) { cm[k] = 1; changed = true; } });
      if (changed) { try { localStorage.setItem(MAIL_LS_CLAIM, JSON.stringify(cm)); } catch (e) {} }
      paintMail();
    }
    if (done) done();
  }).catch(function () { MAIL.busy = false; if (done) done(); });
}
function mailSubscribe() {
  try {
    if (MAIL.sub || typeof LIVE === 'undefined' || !LIVE.client) return;
    MAIL.sub = LIVE.client.channel('hq-mail-' + Date.now().toString(36))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'hq_messages', filter: 'room=eq.' + MAIL_ROOM }, function (payload) {
        var m = mailParseRow(payload && payload.new);
        if (!m || (payload && payload.new && payload.new.role !== 'mail')) return;
        if (!mailMine(m)) return;
        MAIL.rows = [m].concat((MAIL.rows || []).filter(function (x) { return x.mid !== m.mid; }));
        paintMail();
        hqToast('✉️ 새 메일 — ' + m.title + ' (' + m.from + ')', 'ok');
      })
      .subscribe(function () {});
  } catch (e) {}
}
function mailOpen() {
  MAIL.sel = MAIL.sel || '';
  /* 다른 창(게스트룸·상점 등)이 열려 있으면 닫고 메일함만 연다 — 창은 한 번에 하나 */
  try { if (typeof closeAllRooms === 'function') closeAllRooms(); } catch (e) {}
  paintMail();
  var m = document.getElementById('mailModal');
  if (m) { m.classList.add('open'); m.setAttribute('aria-hidden', 'false'); }
  mailFetch(function () { paintMail(); });
}
function mailClose() {
  var m = document.getElementById('mailModal');
  if (m) { m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }
}

/* ── 발송 (관리자 창) ──────────────────────────────────────────────────────── */
function mailBookOptions() {
  try {
    return (XPBOOKS || []).map(function (b) { return '<option value="' + mailEsc(b.k) + '" data-xp="' + hqNum(b.xp) + '">' + mailEsc(b.em + ' ' + b.nm) + '</option>'; }).join('');
  } catch (e) { return ''; }
}
function mailItemOptions() {
  var out = '';
  try {
    ['ceo', 'guest', 'mall'].forEach(function (cat) {
      (CK5_CAT[cat] || []).forEach(function (it) {
        out += '<option value="' + mailEsc(cat + ':' + it.k) + '">' + mailEsc((cat === 'ceo' ? '👑 ' : (cat === 'mall' ? '💼 ' : '🧳 ')) + it.nm) + '</option>';
      });
    });
  } catch (e) {}
  return out;
}
function mailTargetNames() {
  var out = [], seen = {};
  var add = function (n) { n = String(n == null ? '' : n).trim(); if (!n || seen[n] || n === '전체') return; seen[n] = 1; out.push(n); };
  try { add(lbName()); } catch (e) {}
  try { Object.keys(LIVE.peers || {}).forEach(function (k) { add((LIVE.peers[k] || {}).name); }); } catch (e) {}
  try { (LB.rows || LB.allRows || []).forEach(function (r) { add(r && r.name); }); } catch (e) {}
  try { (SHOP.people || []).forEach(function () {}); } catch (e) {}
  return out.slice(0, 60);
}
function mailPaintAdmin() {
  var to = document.getElementById('mailToName');
  var dl = document.getElementById('mailToList');
  if (dl) dl.innerHTML = mailTargetNames().map(function (n) { return '<option value="' + mailEsc(n) + '"></option>'; }).join('');
  var bk = document.getElementById('mailBookSel');
  if (bk && !bk.options.length) bk.innerHTML = mailBookOptions();
  var it = document.getElementById('mailItemSel');
  if (it && !it.options.length) it.innerHTML = mailItemOptions();
  mailPaintGiftRows();
}
function mailPaintGiftRows() {
  var k = (document.getElementById('mailGiftKind') || {}).value || 'none';
  var show = function (id, on) { var el = document.getElementById(id); if (el) { el.hidden = !on; el.style.display = on ? '' : 'none'; } };
  show('mailCashRow', k === 'cash');
  show('mailBookRow', k === 'book');
  show('mailItemRow', k === 'item');
}
function mailSend() {
  if (!adminMode()) { hqToast('👑 관리자 모드에서만 메일을 보낼 수 있습니다', 'warn'); return; }
  var scope = (document.getElementById('mailScope') || {}).value || 'all';
  var toName = String((document.getElementById('mailToName') || {}).value || '').trim();
  var to = scope === 'one' ? toName : '전체';
  if (scope === 'one' && !to) { hqToast('받는 게스트 이름을 적어 주세요', 'warn'); return; }
  var title = String((document.getElementById('mailTitleIn') || {}).value || '').trim();
  var body = String((document.getElementById('mailBodyIn') || {}).value || '').trim();
  if (!title) { hqToast('메일 제목을 적어 주세요', 'warn'); return; }
  if (!hqAcceptPlayerText(title, document.getElementById('mailTitleIn')) ||
      !hqAcceptPlayerText(body, document.getElementById('mailBodyIn')) ||
      (scope === 'one' && !hqAcceptPlayerText(to, document.getElementById('mailToName')))) return;
  if (!body) body = title;
  var kind = (document.getElementById('mailGiftKind') || {}).value || 'none';
  var gift = { kind: 'none' };
  if (kind === 'cash') {
    var amt = Math.max(0, Math.round(hqNum((document.getElementById('mailCashAmt') || {}).value)));
    if (!(amt > 0)) { hqToast('현금 금액을 적어 주세요', 'warn'); return; }
    gift = { kind: 'cash', amount: amt };
  } else if (kind === 'book') {
    var bs = document.getElementById('mailBookSel'), bopt = bs && bs.options[bs.selectedIndex];
    if (!bopt) { hqToast('보낼 서적을 골라 주세요', 'warn'); return; }
    var xp = bopt.getAttribute('data-xp');
    gift = { kind: 'book', key: bopt.value, nm: bopt.textContent.replace(/^\S+\s/, ''), xp: hqNum(xp) };
  } else if (kind === 'item') {
    var is = document.getElementById('mailItemSel'), iopt = is && is.options[is.selectedIndex];
    if (!iopt) { hqToast('보낼 아이템을 골라 주세요', 'warn'); return; }
    var p = String(iopt.value).split(':');
    gift = { kind: 'item', cat: p[0], key: p[1], nm: iopt.textContent.replace(/^\S+\s/, '') };
  }
  var m = { v: 1, mid: mailNewId(), to: to, from: String(lbName() || '초코퀀트'), title: title, body: body, gift: gift, at: mailNow() };
  hqToast('✉️ 메일 발송 중…', 'ok');
  var done = function (ok) {
    if (to !== '전체' && mailMine(m)) { /* 내 앞으로 보낸 메일은 바로 보이게 */ }
    var loc = mailLocalList().filter(function (x) { return x.mid !== m.mid; });
    loc.push(m); mailLocalSave(loc);
    paintMail();
    hqToast(ok ? '✉️ 메일 발송 완료 — ' + (to === '전체' ? '전체 게스트' : to) + (gift.kind !== 'none' ? ' · 🎁 선물 포함' : '')
               : '✉️ 메일을 서버에 올리지 못했습니다 — 이 기기에는 저장했습니다', ok ? 'ok' : 'warn');
    var t = document.getElementById('mailTitleIn'); if (t) t.value = '';
    var b = document.getElementById('mailBodyIn'); if (b) b.value = '';
    var g = document.getElementById('mailGiftKind'); if (g) { g.value = 'none'; mailPaintGiftRows(); }
    var a = document.getElementById('mailCashAmt'); if (a) a.value = '';
  };
  try {
    if (typeof hqRestPost === 'function') {
      hqRestPost('/rest/v1/hq_messages', [{ room: MAIL_ROOM, sender: m.from, role: 'mail', text: JSON.stringify(m) }]).then(done).catch(function () { done(false); });
      return;
    }
  } catch (e) {}
  done(false);
}

/* ── 자동 알림 — 대표가 알아야 할 이벤트 ───────────────────────────────────── */
function mailNotify(title, body, opt) {
  try {
    var m = { v: 1, mid: mailNewId(), to: String(lbName() || '나'), from: (opt && opt.from) || '초코퀀트 경영지원',
      title: String(title || '알림'), body: String(body || ''), gift: (opt && opt.gift) || { kind: 'none' }, at: mailNow() };
    var loc = mailLocalList();
    loc.push(m); mailLocalSave(loc);
    try { MAIL.rows = [m].concat(MAIL.rows || []); } catch (e) {}
    paintMailBadge();
    return m;
  } catch (e) { return null; }
}
/* 다른 대표에게 가는 메일 — 서버 메일함으로 보낸다(그 사람이 접속하면 실시간/새로고침에서 받는다) */
function mailSendTo(to, title, body, gift) {
  if (!to) return;
  var m = { v: 1, mid: mailNewId(), to: String(to), from: String(lbName() || '초코퀀트'), title: String(title || '알림'),
    body: String(body || ''), gift: gift || { kind: 'none' }, at: mailNow() };
  try {
    if (typeof hqRestPost === 'function') {
      hqRestPost('/rest/v1/hq_messages', [{ room: MAIL_ROOM, sender: m.from, role: 'mail', text: JSON.stringify(m) }]).catch(function () {});
    }
  } catch (e) {}
  return m;
}

/* ── 이벤트 · 부팅 ─────────────────────────────────────────────────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-hq-mail]')) { e.preventDefault(); mailOpen(); return; }
    if (t.closest('[data-mail-close]') || t.closest('#mailModal .hq-x')) { e.preventDefault(); mailClose(); return; }
    if (t.closest('#mailModal') && t.classList && t.id === 'mailModal') { mailClose(); return; }
    var it = t.closest('[data-mail-item]');
    if (it) { e.preventDefault(); MAIL.sel = it.getAttribute('data-mail-item'); paintMail(); return; }
    var cl = t.closest('[data-mail-claim]');
    if (cl) { e.preventDefault(); mailClaim(cl.getAttribute('data-mail-claim')); return; }
    if (t.closest('[data-mail-send]')) { e.preventDefault(); mailSend(); return; }
    var mf = t.closest('[data-mail-fetch]');
    if (mf) { e.preventDefault(); mailFetch(function () { paintMail(); }); hqToast('✉️ 메일함을 새로 불러왔습니다', 'ok'); return; }
  });
  /* 다른 방(게스트룸·상점…)을 열면 메일함은 닫는다 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest || t.closest('[data-hq-mail]')) return;
    if (t.closest('[data-room-open]')) { try { mailClose(); } catch (x) {} }
  }, true);
  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'mailGiftKind') mailPaintGiftRows();
    if (e.target && e.target.id === 'mailScope') {
      var row = document.getElementById('mailToOne');
      if (row) { row.hidden = e.target.value !== 'one'; row.style.display = e.target.value === 'one' ? '' : 'none'; }
    }
  });
  paintMailBadge();
  mailPaintAdmin();
  setTimeout(function () { mailFetch(function () { paintMailBadge(); }); }, 2600);
  setTimeout(function () { mailSubscribe(); }, 3600);
  /* 실시간 채널이 없을 때를 대비한 가벼운 폴링(2분) — 보고 있는 동안만 */
  setInterval(function () {
    try { if (document.hidden) return; } catch (e) {}
    mailFetch(function () { paintMailBadge(); });
  }, 120000);
  document.addEventListener('visibilitychange', function () {
    try { if (!document.hidden) mailFetch(function () { paintMailBadge(); }); } catch (e) {}
  });
});
