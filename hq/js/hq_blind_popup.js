/* HQ entry point only. The blind page owns all G wallet, chart and order state. */
(function () {
  'use strict';
  var buttons = document.querySelectorAll('[data-hq-blind-open]');
  if (!buttons.length) return;
  function targetUrl() {
    var path = new URL('blind-paper.html', window.location.href);
    path.searchParams.set('v','20261207-stableorder1');
    try {
      var admin = typeof adminMode === 'function' && adminMode();
      var key = localStorage.getItem('ckq.game.blind-admin.device.v1') || '';
      var id = localStorage.getItem('ckq.game.blind-admin.character.v1') || '';
      if (admin && /^[0-9a-f]{64}$/.test(key) && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
        path.searchParams.set('admin', '1');
      }
    } catch (_) {}
    return path;
  }
  var dialog = document.createElement('dialog');
  dialog.className = 'hq-paper-dialog';
  dialog.setAttribute('aria-labelledby', 'hqBlindPopupTitle');
  dialog.innerHTML = '<header class="hq-paper-head"><div><h2 id="hqBlindPopupTitle">블라인드 모의투자</h2><p>종목 A–J · 게임머니(G) 전용</p></div><button type="button">닫기</button></header><div class="hq-paper-state" role="status"></div>';
  var close = dialog.querySelector('button');
  var status = dialog.querySelector('[role="status"]');
  var opener, frame, timer;
  document.body.append(dialog);
  close.addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('close', function () {
    clearTimeout(timer);
    if (frame) frame.remove();
    frame = null;
    if (opener && opener.isConnected) opener.focus();
  });
  function unavailable(next, url) {
    if (!dialog.open || frame !== next) return;
    clearTimeout(timer);
    next.remove();
    frame = null;
    status.hidden = false;
    status.textContent = '창을 불러오지 못했어요. ';
    var link = document.createElement('a');
    link.href = url.href;
    link.textContent = '블라인드 모의투자 페이지 열기';
    status.append(link);
  }
  buttons.forEach(function (button) {
    button.addEventListener('click', function (event) {
      var url = targetUrl();
      if (button.tagName === 'A' && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) {
        button.href = url.href;
        return;
      }
      if (typeof dialog.showModal !== 'function') {
        event.preventDefault();
        window.location.assign(url.href);
        return;
      }
      event.preventDefault();
      if (dialog.open) return;
      opener = button;
      status.textContent = '블라인드 모의투자를 불러오는 중…';
      status.hidden = false;
      var next = document.createElement('iframe');
      next.className = 'hq-paper-frame';
      next.title = '블라인드 모의투자 — 게임머니 G';
      next.hidden = true;
      next.addEventListener('load', function () {
        if (!dialog.open || frame !== next) return;
        try {
          var doc = next.contentDocument;
          if (!doc || next.contentWindow.location.origin !== url.origin || !doc.getElementById('blind-status')) return unavailable(next, url);
          var back = doc.querySelector('nav .hq-back');
          if (back) back.addEventListener('click', function (e) { e.preventDefault(); dialog.close(); });
          clearTimeout(timer);
          next.hidden = false;
          status.hidden = true;
        } catch (e) { unavailable(next, url); }
      });
      frame = next;
      dialog.showModal();
      next.src = url.href;
      timer = setTimeout(function () { unavailable(next, url); }, 15000);
      dialog.append(next);
      close.focus();
    });
  });
})();
