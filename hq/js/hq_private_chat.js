/* Room-local composer and notes. This module never calls public chat or the network. */
var HQ_PRIVATE_SPACE = '', HQ_PRIVATE_DRAFT = Object.create(null), HQ_PRIVATE_STORE = Object.create(null);
function hqPrivateScope() {
  var cl = document.body.classList;
  return cl.contains('meet-alt') ? 'meeting' : cl.contains('office-alt') ? 'office' : '';
}
function hqPrivateKey(scope) {
  var base = 'main';
  try { base = walletKeyOf(curSlot()); } catch (e) {}
  var room = null;
  if (scope === 'meeting') { try { room = meetRoom(); } catch (e) {} }
  return 'ckq.private-chat.v1:' + base + ':' + scope + (room ? ':' + room.k : '');
}
function hqPrivateRows(scope) {
  var k = hqPrivateKey(scope);
  if (!HQ_PRIVATE_STORE[k]) {
    try {
      var r = JSON.parse(localStorage.getItem(k) || '[]');
      HQ_PRIVATE_STORE[k] = Array.isArray(r) ? r.slice(-50) : [];
    } catch (e) { HQ_PRIVATE_STORE[k] = []; }
  }
  return HQ_PRIVATE_STORE[k];
}
function hqPrivateAdd(scope, text) {
  var k = hqPrivateKey(scope), rows = hqPrivateRows(scope);
  rows.push({who:'나',text:text.slice(0, 800),kind:'me'});
  if (rows.length > 50) rows.shift();
  try { localStorage.setItem(k, JSON.stringify(rows)); } catch (e) {}
}
function hqPrivateDraw() {
  var scope = hqPrivateScope(), panel = document.getElementById('hqPrivateThread'), log = document.getElementById('hqPrivateRows');
  if (!panel || !log) return;
  panel.hidden = !scope;
  if (!scope) { log.textContent = ''; return; }
  var title = document.getElementById('hqPrivateTitle');
  if (title) title.textContent = scope === 'office' ? '내 사무실 · 비공개' : '내 회의실 · 비공개';
  var rows = hqPrivateRows(scope).slice(-15);
  if (scope === 'meeting' && typeof meetState === 'function') {
    try {
      rows = rows.concat((meetState().log || []).filter(function (row) { return row && row.kind !== 'sys'; }).slice(-24));
    } catch (e) {}
  }
  log.innerHTML = rows.map(function (r) {
    return '<div class="hq-private-row'+ (r.kind === 'me' ? ' own' : '') +'"><b>' + esc(r.who || '') + '</b><span>' + esc(r.text || '') + '</span></div>';
  }).join('') || '<p>' + (scope === 'office' ? '이 사무실에만 남는 대화입니다. 비서 이름을 부르면 비서실로 연결돼요.' : '회의 발언과 이 방에 남긴 메시지가 여기에 표시돼요.') + '</p>';
  log.scrollTop = log.scrollHeight;
}
function hqPrivatePlaceholder() {
  var scope = hqPrivateScope(), box = document.getElementById('input');
  if (!scope || !box) return false;
  var label = scope === 'office' ? '내 사무실에 메시지 남기기' : '내 회의실에 메시지 남기기';
  if (box.placeholder !== label) box.placeholder = label;
  return true;
}
function hqPrivateSync() {
  var scope = hqPrivateScope(), box = document.getElementById('input');
  var key = scope ? hqPrivateKey(scope) : 'hq';
  if (!box) return;
  if (key !== HQ_PRIVATE_SPACE) {
    if (HQ_PRIVATE_SPACE) HQ_PRIVATE_DRAFT[HQ_PRIVATE_SPACE] = box.value;
    box.value = HQ_PRIVATE_DRAFT[key] || '';
    box.style.height = '';
    HQ_PRIVATE_SPACE = key;
    if (scope) {
      try { if (document.body.classList.contains('screen-open')) closeScreen(); } catch (e) {}
      try { dockChatToScreen(false); } catch (e) {}
    } else { try { paintComposerHint(); } catch (e) {} }
    hqPrivateDraw();
  }
  if (scope) document.body.setAttribute('data-ckq-private-chat',scope);
  else document.body.removeAttribute('data-ckq-private-chat');
  hqPrivatePlaceholder();
}
function hqPrivateSecretaryRequest(text, name) {
  var clauses = [name];
  if (name.length >= 3) clauses.push(name.slice(1));
  var prefixes = ['비서님'];
  clauses.forEach(function (n) { prefixes.push(n + ' 비서님', n + ' 비서', n + '님', n); });
  prefixes.sort(function (a,b) { return b.length-a.length; });
  for (var i=0; i<prefixes.length; i++) {
    var a = prefixes[i];
    if (text.slice(0,a.length) === a && (!text[a.length] || /[\s,!?.:，]/.test(text[a.length]))) {
      return {rest:text.slice(a.length).replace(/^[\s,!?.:，]+/,'')};
    }
  }
  return null;
}
function hqPrivateSubmit(value) {
  var scope = hqPrivateScope();
  if (!scope) return false;
  var text = String(value || '').trim(), box = document.getElementById('input');
  if (!text) return true;
  if (typeof MEET_GUEST !== 'undefined' && MEET_GUEST) { hqToast('참관 모드의 질문은 방문자 창을 이용해 주세요', 'warn'); return true; }
  if (scope === 'office') {
    var sec = typeof mySec === 'function' ? mySec() : null;
    var request = sec && hqPrivateSecretaryRequest(text, sec.nm);
    if (request) {
      var old = document.getElementById('secQIn'), preserved = old && String(old.value || '').trim();
      openRoom('sec');
      var secBox = document.getElementById('secQIn'), modal = document.getElementById('secModal');
      if (!secBox || !modal || !modal.classList.contains('open')) return true;
      if (request.rest.length > 120 || (preserved && request.rest)) {
        hqToast('사무실 입력에 원문을 남겨두었습니다. 비서실의 작성 중인 내용을 먼저 확인해 주세요.', 'ok');
      } else {
        if (request.rest) secBox.value = request.rest;
        if (box) box.value = '';
      }
      secBox.focus();
      return true;
    }
  }
  if (scope === 'meeting' && typeof MEET_RUN !== 'undefined' && MEET_RUN) {
    if (MEET_RUN.paused && /^\s*(계속|진행|이어|네[, ]?계속|ㄱㄱ)/.test(text)) meetResume();
    else if (MEET_RUN.busy && !MEET_RUN.paused) meetPauseByChat(text);
    else hqPrivateAdd(scope, text);
  } else { hqPrivateAdd(scope, text); }
  if (box) { box.value = ''; box.style.height = ''; }
  hqPrivateDraw();
  return true;
}
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  var box = document.getElementById('input'), file = document.getElementById('filePick');
  if (typeof MutationObserver === 'function') {
    new MutationObserver(hqPrivateSync).observe(document.body,{attributes:true,attributeFilter:['class']});
    if (box) new MutationObserver(hqPrivatePlaceholder).observe(box,{attributes:true,attributeFilter:['placeholder']});
  }
  if (file) file.addEventListener('change', function (e) {
    if (!hqPrivateScope()) return;
    e.stopImmediatePropagation(); this.value = '';
  }, true);
  hqPrivateSync();
});
