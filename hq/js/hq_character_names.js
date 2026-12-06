/* Name checks for legacy character screens. Ownership is always checked separately. */
(function (w) {
  'use strict';
  var saving = false;
  function key(value) { return String(value == null ? '' : value).normalize('NFKC').replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g, '').toLowerCase(); }
  function currentWallet() {
    try { return JSON.parse(localStorage.getItem(walletKeyOf(curSlot())) || 'null'); }
    catch (_) { return null; }
  }
  function reserved(value, active) {
    var target = key(value);
    if (!target) return false;
    var names = [];
    try {
      var main = JSON.parse(localStorage.getItem(walletKeyOf('main')) || 'null');
      if (main && active !== 'main') names.push(main.name);
      slotList().forEach(function (slot) {
        if (!slot || slot.id === active) return;
        names.push(slot.name);
        try { var own = JSON.parse(localStorage.getItem(walletKeyOf(slot.id)) || 'null'); if (own) names.push(own.name); } catch (_) {}
      });
    } catch (_) {}
    try { (LB.rows || []).forEach(function (row) { if (row) names.push(row.name); }); } catch (_) {}
    try { Object.keys(PEOPLE).forEach(function (id) { if (id !== 'me' && PEOPLE[id]) names.push(PEOPLE[id].name); }); } catch (_) {}
    return names.some(function (n) { return key(n) === target; });
  }
  function report(context, message) {
    if (context === 'main') {
      var note = document.getElementById('nameBannerErr');
      if (note) note.textContent = message;
    }
    if (typeof hqToast === 'function') hqToast(message, 'warn');
  }
  async function check(call, context, supplied) {
    if (saving) return;
    var raw = typeof hqNameTrim === 'function' ? hqNameTrim(supplied) : String(supplied || '').trim();
    if (!raw || (typeof hqNameLong === 'function' && hqNameLong(raw)) || (context === 'main' && raw.length < 2)) return call(supplied);
    var slot = curSlot(), own = currentWallet();
    // Editing appearance under a stable existing local name doesn't claim a new name.
    var provisional = typeof guestSelf === 'function' ? guestSelf() : null;
    if (context === 'main' && own && own.granted && raw === own.name && !(provisional && provisional.provisional)) return call(supplied);
    if (context === 'slot' && typeof adminMode === 'function' && !adminMode()) return call(supplied);
    if (reserved(raw, context === 'main' ? slot : null))
      return report(context, '이미 사용 중인 캐릭터 이름입니다. 다른 이름을 적어 주세요.');
    saving = true;
    try {
      // First entry is checked atomically by the device wallet server, including retries.
      if (context === 'main' && w.ckqDeviceWallet && w.ckqDeviceWallet.isFirstEntry()) return await call(supplied);
      var r = await fetch(SB_URL + '/rest/v1/rpc/ckq_character_name_in_use', {
        method: 'POST', signal: AbortSignal.timeout(7000),
        headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
        body: JSON.stringify({ p_display_name: raw })
      });
      if (!r.ok) throw Error('name_check');
      var inUse = await r.json();
      if (slot !== curSlot()) return;
      if (inUse === true || reserved(raw, context === 'main' ? slot : null))
        return report(context, '이미 사용 중인 캐릭터 이름입니다. 다른 이름을 적어 주세요.');
      if (inUse !== false) throw Error('name_check');
      var current = document.getElementById(context === 'main' ? 'nameBannerIn' : 'slotNameIn');
      if (current && typeof hqNameTrim === 'function' && hqNameTrim(current.value) !== raw) return;
      call(supplied);
    } catch (_) { report(context, '이름을 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); }
    finally { saving = false; }
  }
  if (typeof w.applyMyName === 'function') {
    var originalName = w.applyMyName;
    w.applyMyName = function (value) { return check(originalName, 'main', value); };
  }
  if (typeof w.slotCreate === 'function') {
    var originalSlot = w.slotCreate;
    w.slotCreate = function (value) { return check(originalSlot, 'slot', value); };
  }
  if (typeof w.inviteGuest === 'function') {
    var originalInvite = w.inviteGuest;
    w.inviteGuest = function (name, role) {
      return reserved(name, null) || (typeof lbName === 'function' && key(name) === key(lbName())) ? false : originalInvite(name, role);
    };
  }
})(window);
