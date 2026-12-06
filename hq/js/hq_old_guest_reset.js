/* One-time approved Dec 6 guest reset, before local character boot.
 * Never clear the origin, touch scanner investments, or write server records. */
(function (storage) {
  'use strict';
  var cutoff = Date.parse('2026-12-06T11:36:16.392Z');
  var done = 'ckq.local-guest-reset.20261206T113616Z';
  var mainWallet = 'ckq.hq.wallet.v1', slotKey = 'ckq.hq.slot', slotsKey = 'ckq.hq.slots';
  var names = ['박지훈','박지훈회장','초코','수석고문','개발팀장','운영팀장','qa팀장','디자이너','닷','닷(gpt)','닷(시뮬)','chatgpt(dot)','chatgpt(닷)'];
  function key(name) {
    return String(name || '').normalize('NFKC').replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g,'').toLowerCase();
  }
  function person(value) { return value && typeof value==='object' && !Array.isArray(value) ? value : null; }
  function read(k) { try { return JSON.parse(storage.getItem(k) || 'null'); } catch (_) { return null; } }
  function time(value) {
    if (typeof value==='number') return Number.isFinite(value) ? value : NaN;
    return typeof value==='string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : NaN;
  }
  function older(value) { var n=time(value); return n>0 && n<cutoff; }
  function protectedRecord(record) {
    if(!record)return false;
    return names.indexOf(key(record.name))>=0||record.isChairman===true||record.is_chairman===true
      ||typeof record.serverCharacterId==='string'||typeof record.canonical_character_id==='string';
  }
  function wipeSlot(suffix) {
    storage.removeItem('ckq.hq.invest.v1'+suffix);
    storage.removeItem('ckq.crewalloc.v1.'+mainWallet+suffix);
    storage.removeItem(mainWallet+suffix);
  }
  try {
    if (!storage || storage.getItem(done)==='1') return;
    var active=storage.getItem(slotKey)||'main';
    var main=person(read(mainWallet)), self=person(read('ckq.guest.self'));
    var saved=storage.getItem('ckq.my.name')||'';
    var chairDevice=!!storage.getItem('ckq-admin-pin-hash')||storage.getItem('ckq.adm.known')==='1';
    var sameSelf = self && key(self.name) && key(self.name)===key((main&&main.name)||saved);
    var oldMain = main && older(main.at) || sameSelf && older(self.at);
    var compatibleName = !!key((main&&main.name)||saved||self&&self.name);
    if (main && saved && key(main.name) && key(saved)!==key(main.name)) compatibleName = false;
    if (!chairDevice && !protectedRecord(main) && !protectedRecord(self) && names.indexOf(key(saved))<0 &&
        oldMain && compatibleName) {
      wipeSlot('');
      storage.removeItem('ckq.my.name');
      storage.removeItem('ckq.my.name.skip');
      storage.removeItem('ckq.guest.self');
      storage.removeItem('ckq.spoke');
    } else if (!main && !saved && !chairDevice && self && !protectedRecord(self) && older(self.at)) {
      storage.removeItem('ckq.guest.self');
    }
    var slots=read(slotsKey);
    if (Array.isArray(slots)) {
      var stayed=slots.filter(function (slot) {
        if (!person(slot) || !/^c[a-z0-9]{1,24}$/.test(slot.id || '') || !key(slot.name)
            || protectedRecord(slot) || !older(slot.at)) return true;
        var suffix='.'+slot.id, wallet=person(read(mainWallet+suffix));
        if (protectedRecord(wallet) || wallet && key(wallet.name) && key(slot.name)!==key(wallet.name)) return true;
        wipeSlot(suffix);
        if (active===slot.id) storage.setItem(slotKey,'main');
        return false;
      });
      if (stayed.length!==slots.length) storage.setItem(slotsKey,JSON.stringify(stayed));
    }
    storage.setItem(done,'1');
  } catch (_) { /* Storage unavailable: never widen the deletion scope. */ }
})(function () { try { return window.localStorage; } catch (_) { return null; } }());
