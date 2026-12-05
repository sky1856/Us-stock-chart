/* Private room composer. Only the current casual message goes to hq-ai; histories and notes stay local. */
var HQ_PRIVATE_SPACE = '', HQ_PRIVATE_DRAFT = Object.create(null), HQ_PRIVATE_STORE = Object.create(null), HQ_PRIVATE_PENDING = Object.create(null), HQ_PRIVATE_LAST = Object.create(null);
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
function hqPrivateAdd(key, text, who, kind) {
  var rows = HQ_PRIVATE_STORE[key] || (HQ_PRIVATE_STORE[key] = []);
  rows.push({who:who || '나',text:text.slice(0, 800),kind:kind || 'me'});
  while (rows.length > 50) rows.shift();
  try { localStorage.setItem(key, JSON.stringify(rows)); } catch (e) {}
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
      rows = (meetState().log || []).filter(function (row) { return row && row.kind !== 'sys'; }).slice(-16).concat(rows);
    } catch (e) {}
  }
  log.innerHTML = rows.map(function (r) {
    return '<div class="hq-private-row'+ (r.kind === 'me' ? ' own' : '') +'"><b>' + esc(r.who || '') + '</b><span>' + esc(r.text || '') + '</span></div>';
  }).join('') || '<p>' + (scope === 'office' ? '비서·고문과 일상 대화를 할 수 있어요. 일상 대화는 Gemini로 연결되고, ‘메모:’로 시작하면 내 기기에만 남아요.' : '참석한 비서·고문과 일상 대화를 할 수 있어요. 일상 대화는 Gemini로 연결되고, ‘메모:’로 시작하면 내 기기에만 남아요.') + '</p>';
  var pending = HQ_PRIVATE_PENDING[hqPrivateKey(scope)];
  if (pending) log.insertAdjacentHTML('beforeend','<p role="status">' + esc(pending) + ' 답변 중…</p>');
  log.scrollTop = log.scrollHeight;
}
function hqPrivatePlaceholder() {
  var scope = hqPrivateScope(), box = document.getElementById('input');
  if (!scope || !box) return false;
  var label = '일상 대화(Gemini) · 메모: 내 기기에 저장';
  box.title = '일상 대화는 Gemini로 연결돼요. 메모:로 시작하면 내 기기에만 저장됩니다.';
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
  else { document.body.removeAttribute('data-ckq-private-chat'); box.removeAttribute('title'); }
  hqPrivatePlaceholder();
}
function hqPrivateStaff(scope) {
  if (scope === 'meeting') {
    if (typeof meetInvited !== 'function') return [];
    return meetInvited().filter(function (m) { return m.kind === 'sec' || m.kind === 'adv'; });
  }
  var sec = typeof mySec === 'function' ? mySec() : null;
  var list = sec ? [{id:sec.id,nm:sec.nm,kind:'sec'}] : [];
  if (typeof advHired === 'function') {
    list = list.concat(advHired().map(function (a) { return {id:a.id,nm:a.nm,kind:'adv'}; }));
  }
  return list;
}
function hqPrivatePick(text, staff, previous) {
  var t = text.replace(/[\s@,.!?，。！？]/g,'');
  var hit = staff.find(function (p) {
    var name = String(p.nm || '').replace(/\s/g,'');
    return name && (t.indexOf(name) >= 0 || (name.length >= 3 && t.indexOf(name.slice(1) + '님') >= 0));
  });
  if (hit) return hit;
  if (/비서님|비서야|^비서/.test(t)) return staff.find(function (p) { return p.kind === 'sec'; }) || null;
  if (/고문님|고문아|^고문/.test(t)) return staff.find(function (p) { return p.kind === 'adv'; }) || null;
  return (previous && staff.find(function (p) { return p.id === previous; })) || staff.find(function (p) { return p.kind === 'sec'; }) || staff[0] || null;
}
function hqPrivateCasualReply(staff, text) {
  var clean = text.replace(/[\s,.!?，。！？@]/g,'').replace(/비서님|고문님|비서야|고문아/g,'');
  var name = String(staff.nm || '').replace(/\s/g,'');
  if (name) clean = clean.split(name + '님').join('').split(name).join('');
  if (!clean || /^(안녕|안녕하세요|반갑습니다|반가워요|좋은아침|좋은아침이에요|저왔어요)$/.test(clean)) {
    return Promise.resolve('안녕하세요! 오늘도 반갑습니다.');
  }
  if (/^(고마워요|고마워|감사합니다|수고했어요|수고했어)$/.test(clean)) return Promise.resolve('감사합니다. 편하게 말씀해 주세요.');
  if (/브리핑|자산\s*현황|업무\s*지시|일정\s*(등록|잡아)|리스크\s*점검|투자\s*전략|종목\s*추천|주문\s*넣|결론\s*카드/.test(text)) {
    return Promise.resolve(staff.kind === 'sec' ? '업무 이야기는 비서실에서 자세히 도와드릴게요.' : '전략이나 투자 분석은 전략실에서 자세히 이야기해요.');
  }
  if (typeof hqBadWordCheck === 'function' && hqBadWordCheck(text).blocked) {
    return Promise.resolve('서로 존중하는 말로 다시 이야기해 주세요.');
  }
  if (typeof fetch !== 'function' || typeof hqAIUrl !== 'function' || typeof SB_KEY === 'undefined' || !SB_KEY) return Promise.resolve(null);
  return new Promise(function (resolve) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(null); }, 12000);
    function finish(r) { clearTimeout(timer); resolve(r); }
    // Use casual staff, not the advisor research route. It must not forward this text to web search.
    var context = (staff.kind === 'sec' ? '전담 비서' : '전략 고문') + ' 캐릭터의 가벼운 일상 대화입니다. 한국어 존댓말 한두 문장으로 자연스럽게 답하고 업무 수행이나 투자를 약속하지 마세요.';
    try {
      fetch(hqAIUrl(), {
        method:'POST', headers:{'Content-Type':'application/json','apikey':SB_KEY,'Authorization':'Bearer ' + SB_KEY},
        signal:ctl ? ctl.signal : undefined,
        body:JSON.stringify({mode:'negotiate',kind:'consult',actionType:'chat',rank:'게임 동료',crewName:staff.nm,
          context:context,message:text.slice(0,300),debug:true})
      }).then(function (r) { if (!r.ok) throw new Error('reply'); return r.json(); })
        .then(function (d) { finish(d && d.model && d.model !== 'fallback' && typeof d.reply === 'string' ? d.reply.trim().slice(0,420) : null); }, function () { finish(null); });
    } catch (e) { finish(null); }
  });
}
function hqPrivateSubmit(value) {
  var scope = hqPrivateScope();
  if (!scope) return false;
  var text = String(value || '').trim(), box = document.getElementById('input');
  if (!text) return true;
  if (typeof MEET_GUEST !== 'undefined' && MEET_GUEST) { hqToast('참관 모드의 질문은 방문자 창을 이용해 주세요', 'warn'); return true; }
  var key = hqPrivateKey(scope);
  hqPrivateRows(scope);
  var note = /^(?:메모\s*[:：]|\/메모(?:\s|$))/.test(text);
  var run = scope === 'meeting' && typeof MEET_RUN !== 'undefined' ? MEET_RUN : null;
  function clear() { if (box) { box.value = ''; box.style.height = ''; } }
  if (!note && run && run.paused && /^(계속|진행|이어|네[, ]?계속|ㄱㄱ)/.test(text)) {
    meetResume(); clear(); hqPrivateDraw(); return true;
  }
  if (!note && run && run.busy && !run.paused) {
    meetPauseByChat(text); clear(); hqPrivateDraw(); return true;
  }
  var staff = note ? null : hqPrivatePick(text, hqPrivateStaff(scope), HQ_PRIVATE_LAST[key]);
  var missing = !note && !staff && /비서님|고문님|^(?:비서|고문)(?:\s|$)/.test(text);
  if (staff && HQ_PRIVATE_PENDING[key]) {
    hqToast('앞선 답변을 기다리는 중이에요. 지금 입력은 그대로 남겨뒀습니다.', 'warn');
    return true;
  }
  hqPrivateAdd(key, text);
  clear();
  if (missing) hqPrivateAdd(key, '지금 이 방에는 부르신 비서나 고문이 없어요.', '방 안내', 'staff');
  if (staff) {
    HQ_PRIVATE_PENDING[key] = staff.nm;
    HQ_PRIVATE_LAST[key] = staff.id;
    hqPrivateCasualReply(staff,text).then(function (answer) {
      delete HQ_PRIVATE_PENDING[key];
      hqPrivateAdd(key, answer || '지금은 일상 대화 연결이 원활하지 않아요. 잠시 뒤 다시 말씀해 주세요.', staff.nm, 'staff');
      if (hqPrivateScope() === scope && hqPrivateKey(scope) === key) hqPrivateDraw();
    });
  }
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
