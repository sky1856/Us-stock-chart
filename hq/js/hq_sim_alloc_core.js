/* Read-only team allocation preview. Integer US cents; no wallet, market, network or storage access. */
(function (root) {
  'use strict';
  var MAX_CENTS = 100000000000, MAX_BPS = 10000, MAX_MEMBERS = 100, MAX_ORDERS = 10000;
  var ID = /^[a-zA-Z0-9_-]{1,96}$/;
  function isAmount(n) { return Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS; }
  function isId(id) { return typeof id === 'string' && ID.test(id); }

  /* Independently validate ckqCrewAllocation.snapshot() before allowing hypothetical fills. */
  function verifiedSnapshot(total, snapshot) {
    if (!isAmount(total)) throw Error('invalid_total');
    if (!snapshot || !Array.isArray(snapshot.teamCents) || snapshot.teamCents.length > MAX_MEMBERS
        || !isAmount(snapshot.cashCents)) throw Error('invalid_allocation');

    var balances = Object.create(null), weights = 0, assigned = 0;
    var members = Array.from(snapshot.teamCents, function (row) {
      if (!row || !isId(row.id) || balances[row.id] || !Number.isSafeInteger(row.bps)
          || row.bps < 0 || row.bps > MAX_BPS || !isAmount(row.cents)
          || Math.floor(total * row.bps / MAX_BPS) !== row.cents) throw Error('invalid_member');
      weights += row.bps;
      assigned += row.cents;
      var member = {id: row.id, bps: row.bps, budgetCents: row.cents, remainingCents: row.cents, spentCents: 0};
      balances[member.id] = member;
      return member;
    });
    if (weights > MAX_BPS || assigned + snapshot.cashCents !== total) throw Error('allocation_mismatch');
    return {balances: balances, members: members, available: assigned, reserved: snapshot.cashCents};
  }

  /* Buys are checked in input order; a too-large buy is filled only up to its local bounds. */
  function preview(options) {
    var o = options || {};
    var total = o.totalCents, plan = verifiedSnapshot(total, o.allocation);
    var maxOrder = o.orderLimitCents === undefined ? total : o.orderLimitCents;
    if (!isAmount(maxOrder)) throw Error('invalid_order_limit');
    var orders = o.orders === undefined ? [] : o.orders;
    if (!Array.isArray(orders) || orders.length > MAX_ORDERS) throw Error('invalid_orders');
    var available = plan.available, spent = 0;
    var fills = Array.from(orders, function (row, index) {
      var id = row && isId(row.id) ? row.id : null;
      var wanted = row && isAmount(row.amountCents) ? row.amountCents : null;
      var result = {index: index, id: id, requestedCents: wanted, filledCents: 0, status: 'skipped', limits: []};
      if (!id || wanted === null || wanted === 0) { result.limits.push('invalid_order'); return result; }
      var member = plan.balances[id];
      if (!member) { result.limits.push('unknown_member'); return result; }
      var used = Math.min(wanted, maxOrder, member.remainingCents, available);
      if (wanted > maxOrder) result.limits.push('order_cap');
      if (wanted > member.remainingCents) result.limits.push('member_cap');
      if (wanted > available) result.limits.push('cash_cap');
      result.filledCents = used;
      result.status = used === wanted ? 'filled' : used ? 'partial' : 'skipped';
      member.remainingCents -= used;
      member.spentCents += used;
      available -= used;
      spent += used;
      return result;
    });
    return {mode: 'preview', totalCents: total, spentCents: spent, availableCents: available,
      reservedCashCents: plan.reserved, cashCents: plan.reserved + available,
      members: plan.members, orders: fills};
  }

  var api = Object.freeze({preview: preview});
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root) Object.defineProperty(root, 'ckqSimAllocation', {value: api});
})(typeof window === 'object' ? window : null);
