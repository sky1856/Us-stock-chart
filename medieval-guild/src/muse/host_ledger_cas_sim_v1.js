// host_ledger_cas_sim_v1.js
//
// SIMULATED authoritative-host CAS / ledger contract model.
// This is NOT a real host, NOT a server ledger, and NOT an authority:
// it only pins the contract a real host must implement (insert-if-absent
// claim, single CLAIMED_UNPAID -> PAID CAS, revision CAS, ACK-loss
// readback classification, single-use claim token, terminal item-UID
// revival block) so client/adapter code and reviewers can test against
// it. Every result carries simulated:true, verified:false, applied:false.
//
// Pure ESM, zero imports. All inputs are treated as hostile: inputs are
// snapshotted through own-property descriptors (getters are never
// invoked), extra/forged fields and omitted fields HOLD, Proxy traps
// that throw or reenter fail closed, and every check runs before any
// mutation so a rejected call leaves state byte-identical.

export const BLOCK_META = Object.freeze({
  blockId: 'host-ledger-cas-sim-v1',
  version: '1.0.0',
  simulated: true,
  isRealHost: false,
  hostAuthority: false,
  verified: false,
  applied: false,
  mergeAllowed: false,
  baseMain: '8bdcc7b7',
  note: 'Contract simulation only. A real host must provide durable insert-if-absent, CAS, token issuance and readback; nothing here proves host behaviour.',
});

export const SIM_ENTRY_STATUS = Object.freeze({
  CLAIMED_UNPAID: 'CLAIMED_UNPAID',
  PAID: 'PAID',
});

export const SIM_READBACK_CLASS = Object.freeze({
  UNCONFIRMED_RETRYABLE: 'UNCONFIRMED_RETRYABLE',
  CLAIMED_UNPAID: 'CLAIMED_UNPAID',
  ALREADY_PAID: 'ALREADY_PAID',
  MISMATCH_HOLD: 'MISMATCH_HOLD',
});

export const SIM_ITEM_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  STASHED: 'STASHED',
  FULLY_SOLD_TERMINAL: 'FULLY_SOLD_TERMINAL',
});

const MAX_ID_LEN = 128;
const MAX_AMOUNT = 1000000000000;
const MAX_QUANTITY = 1000000000;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const DIGEST_RE = /^[a-f0-9]{16,128}$/;
const SNAPSHOT_KIND = 'host-ledger-cas-sim-snapshot';
const SNAPSHOT_VERSION = 1;

// ---------- hostile-input snapshot helpers ----------

// Snapshot a plain object through descriptors. Returns null on any
// anomaly: non-object, array, foreign prototype, symbol keys, extra
// (forged) fields, omitted required fields, non-enumerable fields, or
// accessor descriptors (getters are never invoked). Proxy traps that
// throw are caught and fail closed.
function snapshotPlain(input, allowed, required) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return null;
    if (Object.getOwnPropertySymbols(input).length !== 0) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const keys = Object.keys(descriptors);
    for (const key of keys) {
      if (!allowed.includes(key)) return null;
      const d = descriptors[key];
      if (!('value' in d)) return null; // getter/setter: never invoke
      if (d.enumerable !== true) return null;
    }
    for (const key of required) {
      if (!Object.prototype.hasOwnProperty.call(descriptors, key)) return null;
    }
    const out = {};
    for (const key of keys) out[key] = descriptors[key].value;
    return out;
  } catch {
    return null;
  }
}

// Snapshot an array of plain items without invoking getters.
function snapshotArray(input, maxLen) {
  try {
    if (!Array.isArray(input)) return null;
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const lenDesc = descriptors.length;
    if (!lenDesc || !('value' in lenDesc)) return null;
    const len = lenDesc.value;
    if (!Number.isSafeInteger(len) || len < 0 || len > maxLen) return null;
    if (Object.getOwnPropertySymbols(input).length !== 0) return null;
    const out = [];
    for (const key of Object.keys(descriptors)) {
      if (key === 'length') continue;
      if (!/^(0|[1-9][0-9]*)$/.test(key)) return null;
      const idx = Number(key);
      if (idx >= len) return null;
      const d = descriptors[key];
      if (!('value' in d) || d.enumerable !== true) return null;
      out[idx] = d.value;
    }
    if (out.length !== len) return null;
    for (let i = 0; i < len; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(out, i)) return null; // sparse
    }
    return out;
  } catch {
    return null;
  }
}

function isId(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= MAX_ID_LEN && ID_RE.test(v);
}
function isDigest(v) {
  return typeof v === 'string' && DIGEST_RE.test(v);
}
function isAmount(v) {
  return Number.isSafeInteger(v) && v >= 1 && v <= MAX_AMOUNT;
}
function isQuantity(v) {
  return Number.isSafeInteger(v) && v >= 1 && v <= MAX_QUANTITY;
}
function isRevision(v) {
  return Number.isSafeInteger(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER;
}

// Non-cryptographic simulation hash for token storage. A real host must
// issue unguessable tokens and store only a cryptographic digest; this
// hash exists only so the simulated snapshot never carries a raw token.
function simTokenDigest(token) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < token.length; i += 1) {
    const ch = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function result(ok, status, ledgerRevision, extra) {
  return Object.freeze(Object.assign({
    ok,
    status,
    simulated: true,
    verified: false,
    applied: false,
    ledgerRevision,
  }, extra || {}));
}

function entryView(e) {
  return Object.freeze({
    receiptId: e.receiptId,
    payloadDigest: e.payloadDigest,
    accountId: e.accountId,
    encounterId: e.encounterId,
    amount: e.amount,
    status: e.status,
    entryRevision: e.entryRevision,
    tokenIssued: e.tokenIssued,
    tokenConsumed: e.tokenConsumed,
  });
}

function itemView(it) {
  return Object.freeze({
    itemUid: it.itemUid,
    accountId: it.accountId,
    quantity: it.quantity,
    status: it.status,
    itemRevision: it.itemRevision,
    returnReceiptId: it.returnReceiptId,
  });
}

const CLAIM_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount', 'expectedLedgerRevision'];
const CLAIM_REQUIRED = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount'];
const SCOPE_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount'];
const TOKEN_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'expectedEntryRevision', 'expectedLedgerRevision'];
const TOKEN_REQUIRED = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'expectedEntryRevision'];
const PAY_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount', 'claimToken', 'expectedEntryRevision', 'expectedLedgerRevision'];
const PAY_REQUIRED = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount', 'claimToken', 'expectedEntryRevision'];

function validClaimShape(s) {
  return s !== null
    && isId(s.receiptId) && isDigest(s.payloadDigest)
    && isId(s.accountId) && isId(s.encounterId) && isAmount(s.amount)
    && (s.expectedLedgerRevision === undefined || isRevision(s.expectedLedgerRevision));
}
function validScopeShape(s, withAmount) {
  return s !== null
    && isId(s.receiptId) && isDigest(s.payloadDigest)
    && isId(s.accountId) && isId(s.encounterId)
    && (!withAmount || isAmount(s.amount));
}
function scopeMatches(entry, s, withAmount) {
  return entry.payloadDigest === s.payloadDigest
    && entry.accountId === s.accountId
    && entry.encounterId === s.encounterId
    && (!withAmount || entry.amount === s.amount);
}

// ---------- simulated ledger ----------

function buildLedger(state) {
  // state: { ledgerRevision, nextTokenSeq, entries: Map, items: Map }
  let busy = false;
  let reentrantSeen = false;

  // Every public method runs through guard(): a nested call (only
  // reachable via a hostile Proxy trap / getter during snapshotting)
  // is held and poisons the outer call, which then aborts before any
  // mutation. No caller callback ever runs inside a mutation.
  function guard(fn) {
    if (busy) {
      reentrantSeen = true;
      return result(false, 'REENTRANT_HOLD', state.ledgerRevision);
    }
    busy = true;
    reentrantSeen = false;
    try {
      const out = fn();
      if (reentrantSeen) return result(false, 'REENTRANT_HOLD', state.ledgerRevision);
      return out;
    } catch {
      return result(false, 'HOLD', state.ledgerRevision);
    } finally {
      busy = false;
      reentrantSeen = false;
    }
  }

  function revisionConflict(expected) {
    return expected !== undefined && expected !== state.ledgerRevision;
  }
  function canBump() {
    return state.ledgerRevision < Number.MAX_SAFE_INTEGER - 1;
  }

  const api = {
    simulatedReadLedgerRevision() {
      return guard(() => result(true, 'LEDGER_REVISION', state.ledgerRevision));
    },

    // Insert-if-absent claim. receiptId is globally unique in the
    // simulation: the same receiptId under a different account /
    // encounter / digest / amount is MISMATCH_HOLD, never a second
    // entry, so cross-scope replay cannot mint twice.
    simulatedClaim(input) {
      return guard(() => {
        const s = snapshotPlain(input, CLAIM_FIELDS, CLAIM_REQUIRED);
        if (!validClaimShape(s) || reentrantSeen) return result(false, 'HOLD', state.ledgerRevision);
        const existing = state.entries.get(s.receiptId);
        if (existing) {
          if (!scopeMatches(existing, s, true)) {
            return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { entry: entryView(existing) });
          }
          const status = existing.status === 'PAID' ? 'ALREADY_PAID' : 'ALREADY_CLAIMED_UNPAID';
          return result(true, status, state.ledgerRevision, { entry: entryView(existing) });
        }
        if (revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision);
        }
        if (!canBump()) return result(false, 'HOLD', state.ledgerRevision);
        const entry = {
          receiptId: s.receiptId,
          payloadDigest: s.payloadDigest,
          accountId: s.accountId,
          encounterId: s.encounterId,
          amount: s.amount,
          status: 'CLAIMED_UNPAID',
          entryRevision: 1,
          tokenIssued: false,
          tokenConsumed: false,
          tokenDigest: null,
        };
        state.entries.set(s.receiptId, entry);
        state.ledgerRevision += 1;
        return result(true, 'CLAIMED_UNPAID', state.ledgerRevision, { entry: entryView(entry) });
      });
    },

    // Exactly one claim token is ever issued per entry. Re-issuing is
    // held; a lost token is a host recovery problem, not a reason to
    // mint a second spendable token.
    simulatedIssueClaimToken(input) {
      return guard(() => {
        const s = snapshotPlain(input, TOKEN_FIELDS, TOKEN_REQUIRED);
        if (s === null || !validScopeShape(s, false)
          || !isRevision(s.expectedEntryRevision) || s.expectedEntryRevision < 1
          || (s.expectedLedgerRevision !== undefined && !isRevision(s.expectedLedgerRevision))
          || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const entry = state.entries.get(s.receiptId);
        if (!entry) return result(false, 'UNCONFIRMED_RETRYABLE', state.ledgerRevision);
        if (!scopeMatches(entry, s, false)) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { entry: entryView(entry) });
        }
        if (entry.status === 'PAID') {
          return result(true, 'ALREADY_PAID', state.ledgerRevision, { entry: entryView(entry) });
        }
        if (entry.tokenIssued) {
          return result(false, 'TOKEN_ALREADY_ISSUED_HOLD', state.ledgerRevision, { entry: entryView(entry) });
        }
        if (s.expectedEntryRevision !== entry.entryRevision || revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { entry: entryView(entry) });
        }
        if (!canBump() || state.nextTokenSeq >= Number.MAX_SAFE_INTEGER - 1) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const seq = state.nextTokenSeq;
        state.nextTokenSeq += 1;
        const token = 'simtok_' + seq + '_' + simTokenDigest(
          entry.receiptId + '|' + entry.accountId + '|' + entry.encounterId + '|' + seq + '|' + Math.random(),
        );
        entry.tokenIssued = true;
        entry.tokenDigest = simTokenDigest(token);
        state.ledgerRevision += 1;
        return result(true, 'TOKEN_ISSUED', state.ledgerRevision, {
          entry: entryView(entry),
          claimToken: token,
        });
      });
    },

    // The single CLAIMED_UNPAID -> PAID CAS. Preconditions, all checked
    // before mutation: scope/digest/amount match, entry still unpaid,
    // expectedEntryRevision (and optional expectedLedgerRevision)
    // match, and the presented token is this entry's one issued token.
    // A duplicate pay carrying the same consumed token and matching
    // scope is ALREADY_PAID (idempotent readback, no second payout);
    // that token against any other entry is TOKEN_REUSED_HOLD.
    simulatedPayCas(input) {
      return guard(() => {
        const s = snapshotPlain(input, PAY_FIELDS, PAY_REQUIRED);
        if (!validClaimShape(s) || typeof s.claimToken !== 'string'
          || s.claimToken.length < 1 || s.claimToken.length > 256
          || !isRevision(s.expectedEntryRevision) || s.expectedEntryRevision < 1
          || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const entry = state.entries.get(s.receiptId);
        if (!entry) return result(false, 'UNCONFIRMED_RETRYABLE', state.ledgerRevision);
        if (!scopeMatches(entry, s, true)) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { entry: entryView(entry) });
        }
        const presented = simTokenDigest(s.claimToken);
        if (entry.status === 'PAID') {
          if (entry.tokenDigest !== null && presented === entry.tokenDigest) {
            return result(true, 'ALREADY_PAID', state.ledgerRevision, { entry: entryView(entry) });
          }
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { entry: entryView(entry) });
        }
        // Token consumed/issued for a different entry: reuse attempt.
        for (const other of state.entries.values()) {
          if (other !== entry && other.tokenDigest !== null && presented === other.tokenDigest) {
            return result(false, 'TOKEN_REUSED_HOLD', state.ledgerRevision, { entry: entryView(entry) });
          }
        }
        if (!entry.tokenIssued || entry.tokenConsumed || presented !== entry.tokenDigest) {
          return result(false, 'TOKEN_HOLD', state.ledgerRevision, { entry: entryView(entry) });
        }
        if (s.expectedEntryRevision !== entry.entryRevision || revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { entry: entryView(entry) });
        }
        if (!canBump() || entry.entryRevision >= Number.MAX_SAFE_INTEGER - 1) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        entry.status = 'PAID';
        entry.tokenConsumed = true;
        entry.entryRevision += 1;
        state.ledgerRevision += 1;
        return result(true, 'PAID', state.ledgerRevision, { entry: entryView(entry) });
      });
    },

    // ACK-loss readback classification. Absence proves nothing landed
    // in this simulation, so the claim is retryable; a matching unpaid
    // entry may proceed to the pay CAS; a matching paid entry is
    // already paid exactly once; any scope/digest/amount divergence
    // holds instead of guessing.
    simulatedClassifyReadbackAfterAckLoss(input) {
      return guard(() => {
        const s = snapshotPlain(input, SCOPE_FIELDS, SCOPE_FIELDS);
        if (!validScopeShape(s, true) || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const entry = state.entries.get(s.receiptId);
        if (!entry) return result(true, 'UNCONFIRMED_RETRYABLE', state.ledgerRevision);
        if (!scopeMatches(entry, s, true)) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { entry: entryView(entry) });
        }
        const status = entry.status === 'PAID' ? 'ALREADY_PAID' : 'CLAIMED_UNPAID';
        return result(true, status, state.ledgerRevision, { entry: entryView(entry) });
      });
    },

    simulatedGetEntry(input) {
      return guard(() => {
        const s = snapshotPlain(input, ['receiptId'], ['receiptId']);
        if (s === null || !isId(s.receiptId) || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const entry = state.entries.get(s.receiptId);
        if (!entry) return result(true, 'NOT_FOUND', state.ledgerRevision);
        return result(true, entry.status, state.ledgerRevision, { entry: entryView(entry) });
      });
    },

    // ----- item UID lifecycle: stash return vs terminal full sale -----

    simulatedRegisterItemUid(input) {
      return guard(() => {
        const s = snapshotPlain(input,
          ['itemUid', 'accountId', 'quantity', 'expectedLedgerRevision'],
          ['itemUid', 'accountId', 'quantity']);
        if (s === null || !isId(s.itemUid) || !isId(s.accountId) || !isQuantity(s.quantity)
          || (s.expectedLedgerRevision !== undefined && !isRevision(s.expectedLedgerRevision))
          || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const existing = state.items.get(s.itemUid);
        if (existing) {
          // A fully sold UID is terminal: repurchase / re-register of
          // the same UID is blocked for every account and quantity.
          if (existing.status === 'FULLY_SOLD_TERMINAL') {
            return result(false, 'TERMINAL_UID_REVIVAL_BLOCKED', state.ledgerRevision, { item: itemView(existing) });
          }
          if (existing.accountId === s.accountId && existing.quantity === s.quantity
            && existing.status === 'ACTIVE') {
            return result(true, 'ALREADY_REGISTERED', state.ledgerRevision, { item: itemView(existing) });
          }
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(existing) });
        }
        if (revisionConflict(s.expectedLedgerRevision) || !canBump()) {
          return result(false, revisionConflict(s.expectedLedgerRevision) ? 'REVISION_CONFLICT' : 'HOLD', state.ledgerRevision);
        }
        const item = {
          itemUid: s.itemUid, accountId: s.accountId, quantity: s.quantity,
          status: 'ACTIVE', itemRevision: 1, returnReceiptId: null,
        };
        state.items.set(s.itemUid, item);
        state.ledgerRevision += 1;
        return result(true, 'REGISTERED', state.ledgerRevision, { item: itemView(item) });
      });
    },

    simulatedStashItemUid(input) {
      return guard(() => {
        const s = snapshotPlain(input,
          ['itemUid', 'accountId', 'expectedItemRevision', 'expectedLedgerRevision'],
          ['itemUid', 'accountId', 'expectedItemRevision']);
        if (s === null || !isId(s.itemUid) || !isId(s.accountId)
          || !isRevision(s.expectedItemRevision) || s.expectedItemRevision < 1
          || (s.expectedLedgerRevision !== undefined && !isRevision(s.expectedLedgerRevision))
          || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const item = state.items.get(s.itemUid);
        if (!item) return result(false, 'NOT_FOUND_HOLD', state.ledgerRevision);
        if (item.status === 'FULLY_SOLD_TERMINAL') {
          return result(false, 'TERMINAL_UID_REVIVAL_BLOCKED', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.accountId !== s.accountId) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.status === 'STASHED') {
          return result(true, 'ALREADY_STASHED', state.ledgerRevision, { item: itemView(item) });
        }
        if (s.expectedItemRevision !== item.itemRevision || revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { item: itemView(item) });
        }
        if (!canBump()) return result(false, 'HOLD', state.ledgerRevision);
        item.status = 'STASHED';
        item.itemRevision += 1;
        state.ledgerRevision += 1;
        return result(true, 'STASHED', state.ledgerRevision, { item: itemView(item) });
      });
    },

    // Stash return is NOT a revival: the UID never went terminal. It
    // still requires same account, same quantity, a matching host
    // receipt entry (receiptId + payloadDigest + account scope), an
    // unused return receipt, and item/ledger revision CAS.
    simulatedReturnItemUidFromStash(input) {
      return guard(() => {
        const fields = ['itemUid', 'accountId', 'quantity', 'receiptId', 'payloadDigest', 'expectedItemRevision', 'expectedLedgerRevision'];
        const s = snapshotPlain(input, fields, fields.slice(0, 6));
        if (s === null || !isId(s.itemUid) || !isId(s.accountId) || !isQuantity(s.quantity)
          || !isId(s.receiptId) || !isDigest(s.payloadDigest)
          || !isRevision(s.expectedItemRevision) || s.expectedItemRevision < 1
          || (s.expectedLedgerRevision !== undefined && !isRevision(s.expectedLedgerRevision))
          || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const item = state.items.get(s.itemUid);
        if (!item) return result(false, 'NOT_FOUND_HOLD', state.ledgerRevision);
        if (item.status === 'FULLY_SOLD_TERMINAL') {
          return result(false, 'TERMINAL_UID_REVIVAL_BLOCKED', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.accountId !== s.accountId || item.quantity !== s.quantity) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.status !== 'STASHED') {
          return result(false, 'NOT_STASHED_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        const receipt = state.entries.get(s.receiptId);
        if (!receipt || receipt.payloadDigest !== s.payloadDigest || receipt.accountId !== s.accountId) {
          return result(false, 'RECEIPT_BINDING_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        for (const other of state.items.values()) {
          if (other.returnReceiptId === s.receiptId) {
            return result(false, 'RECEIPT_BINDING_HOLD', state.ledgerRevision, { item: itemView(item) });
          }
        }
        if (s.expectedItemRevision !== item.itemRevision || revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { item: itemView(item) });
        }
        if (!canBump()) return result(false, 'HOLD', state.ledgerRevision);
        item.status = 'ACTIVE';
        item.returnReceiptId = s.receiptId;
        item.itemRevision += 1;
        state.ledgerRevision += 1;
        return result(true, 'RETURNED_FROM_STASH', state.ledgerRevision, { item: itemView(item) });
      });
    },

    // Partial sale keeps the UID alive with reduced quantity; selling
    // the full remaining quantity is the terminal transition.
    simulatedSellItemUid(input) {
      return guard(() => {
        const fields = ['itemUid', 'accountId', 'sellQuantity', 'expectedItemRevision', 'expectedLedgerRevision'];
        const s = snapshotPlain(input, fields, fields.slice(0, 4));
        if (s === null || !isId(s.itemUid) || !isId(s.accountId) || !isQuantity(s.sellQuantity)
          || !isRevision(s.expectedItemRevision) || s.expectedItemRevision < 1
          || (s.expectedLedgerRevision !== undefined && !isRevision(s.expectedLedgerRevision))
          || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const item = state.items.get(s.itemUid);
        if (!item) return result(false, 'NOT_FOUND_HOLD', state.ledgerRevision);
        if (item.status === 'FULLY_SOLD_TERMINAL') {
          return result(false, 'TERMINAL_UID_REVIVAL_BLOCKED', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.accountId !== s.accountId || item.status !== 'ACTIVE' || s.sellQuantity > item.quantity) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        if (s.expectedItemRevision !== item.itemRevision || revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { item: itemView(item) });
        }
        if (!canBump()) return result(false, 'HOLD', state.ledgerRevision);
        item.quantity -= s.sellQuantity;
        item.itemRevision += 1;
        state.ledgerRevision += 1;
        if (item.quantity === 0) {
          item.status = 'FULLY_SOLD_TERMINAL';
          return result(true, 'FULLY_SOLD_TERMINAL', state.ledgerRevision, { item: itemView(item) });
        }
        return result(true, 'PARTIALLY_SOLD', state.ledgerRevision, { item: itemView(item) });
      });
    },

    simulatedGetItemUid(input) {
      return guard(() => {
        const s = snapshotPlain(input, ['itemUid'], ['itemUid']);
        if (s === null || !isId(s.itemUid) || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const item = state.items.get(s.itemUid);
        if (!item) return result(true, 'NOT_FOUND', state.ledgerRevision);
        return result(true, item.status, state.ledgerRevision, { item: itemView(item) });
      });
    },

    // ----- reconnect: serialize / restore -----

    simulatedSerialize() {
      return guard(() => {
        const snapshot = {
          kind: SNAPSHOT_KIND,
          version: SNAPSHOT_VERSION,
          simulated: true,
          verified: false,
          applied: false,
          ledgerRevision: state.ledgerRevision,
          nextTokenSeq: state.nextTokenSeq,
          entries: Array.from(state.entries.values(), (e) => ({
            receiptId: e.receiptId,
            payloadDigest: e.payloadDigest,
            accountId: e.accountId,
            encounterId: e.encounterId,
            amount: e.amount,
            status: e.status,
            entryRevision: e.entryRevision,
            tokenIssued: e.tokenIssued,
            tokenConsumed: e.tokenConsumed,
            tokenDigest: e.tokenDigest,
          })),
          items: Array.from(state.items.values(), (it) => ({
            itemUid: it.itemUid,
            accountId: it.accountId,
            quantity: it.quantity,
            status: it.status,
            itemRevision: it.itemRevision,
            returnReceiptId: it.returnReceiptId,
          })),
        };
        return result(true, 'SERIALIZED', state.ledgerRevision, { snapshot });
      });
    },

    // Restoring into a live (non-empty) instance is held: an older
    // snapshot must never rewind a ledger that already paid. Reconnect
    // uses restoreSimulatedHostLedgerCas() into a fresh instance.
    simulatedRestoreFromSnapshot(input) {
      return guard(() => {
        if (state.ledgerRevision !== 0 || state.entries.size !== 0 || state.items.size !== 0) {
          return result(false, 'STALE_RESTORE_HOLD', state.ledgerRevision);
        }
        const parsed = parseSnapshot(input);
        if (parsed === null || reentrantSeen) return result(false, 'HOLD', state.ledgerRevision);
        state.ledgerRevision = parsed.ledgerRevision;
        state.nextTokenSeq = parsed.nextTokenSeq;
        state.entries = parsed.entries;
        state.items = parsed.items;
        return result(true, 'RESTORED', state.ledgerRevision);
      });
    },
  };

  return Object.freeze(api);
}

function parseSnapshot(input) {
  const fields = ['kind', 'version', 'simulated', 'verified', 'applied', 'ledgerRevision', 'nextTokenSeq', 'entries', 'items'];
  const s = snapshotPlain(input, fields, fields);
  if (s === null) return null;
  if (s.kind !== SNAPSHOT_KIND || s.version !== SNAPSHOT_VERSION) return null;
  if (s.simulated !== true || s.verified !== false || s.applied !== false) return null;
  if (!isRevision(s.ledgerRevision)) return null;
  if (!Number.isSafeInteger(s.nextTokenSeq) || s.nextTokenSeq < 1
    || s.nextTokenSeq >= Number.MAX_SAFE_INTEGER) return null;

  const rawEntries = snapshotArray(s.entries, 100000);
  const rawItems = snapshotArray(s.items, 100000);
  if (rawEntries === null || rawItems === null) return null;

  const entries = new Map();
  const tokenDigests = new Set();
  const entryFields = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount', 'status', 'entryRevision', 'tokenIssued', 'tokenConsumed', 'tokenDigest'];
  for (const raw of rawEntries) {
    const e = snapshotPlain(raw, entryFields, entryFields);
    if (e === null) return null;
    if (!isId(e.receiptId) || !isDigest(e.payloadDigest) || !isId(e.accountId)
      || !isId(e.encounterId) || !isAmount(e.amount)) return null;
    if (e.status !== 'CLAIMED_UNPAID' && e.status !== 'PAID') return null;
    if (!isRevision(e.entryRevision) || e.entryRevision < 1) return null;
    if (typeof e.tokenIssued !== 'boolean' || typeof e.tokenConsumed !== 'boolean') return null;
    // Token/status consistency: paid implies exactly one consumed
    // token; unpaid implies nothing consumed; a digest exists iff a
    // token was issued. Forged combinations hold the whole restore.
    if (e.status === 'PAID' && (!e.tokenIssued || !e.tokenConsumed)) return null;
    if (e.status === 'CLAIMED_UNPAID' && e.tokenConsumed) return null;
    if (e.tokenIssued !== (typeof e.tokenDigest === 'string' && /^[a-f0-9]{16}$/.test(e.tokenDigest))) return null;
    if (!e.tokenIssued && e.tokenDigest !== null) return null;
    if (entries.has(e.receiptId)) return null;
    if (e.tokenDigest !== null) {
      if (tokenDigests.has(e.tokenDigest)) return null;
      tokenDigests.add(e.tokenDigest);
    }
    entries.set(e.receiptId, e);
  }
  if (s.nextTokenSeq <= tokenDigests.size) return null;

  const items = new Map();
  const returnReceipts = new Set();
  const itemFields = ['itemUid', 'accountId', 'quantity', 'status', 'itemRevision', 'returnReceiptId'];
  for (const raw of rawItems) {
    const it = snapshotPlain(raw, itemFields, itemFields);
    if (it === null) return null;
    if (!isId(it.itemUid) || !isId(it.accountId)) return null;
    if (!isRevision(it.itemRevision) || it.itemRevision < 1) return null;
    if (it.status !== 'ACTIVE' && it.status !== 'STASHED' && it.status !== 'FULLY_SOLD_TERMINAL') return null;
    if (it.status === 'FULLY_SOLD_TERMINAL') {
      if (it.quantity !== 0) return null;
    } else if (!isQuantity(it.quantity)) return null;
    if (it.returnReceiptId !== null && !isId(it.returnReceiptId)) return null;
    if (it.returnReceiptId !== null) {
      if (returnReceipts.has(it.returnReceiptId)) return null;
      returnReceipts.add(it.returnReceiptId);
      const receipt = entries.get(it.returnReceiptId);
      if (!receipt || receipt.accountId !== it.accountId) return null;
    }
    if (items.has(it.itemUid)) return null;
    items.set(it.itemUid, it);
  }

  // Ledger revision must at least cover every recorded mutation that
  // is still visible (claims, token issues, pays, item transitions).
  let minRevision = 0;
  for (const e of entries.values()) {
    minRevision += 1 + (e.tokenIssued ? 1 : 0) + (e.status === 'PAID' ? 1 : 0);
  }
  for (const it of items.values()) minRevision += it.itemRevision;
  if (s.ledgerRevision < minRevision) return null;

  return {
    ledgerRevision: s.ledgerRevision,
    nextTokenSeq: s.nextTokenSeq,
    entries,
    items,
  };
}

export function createSimulatedHostLedgerCas() {
  return buildLedger({
    ledgerRevision: 0,
    nextTokenSeq: 1,
    entries: new Map(),
    items: new Map(),
  });
}

// Reconnect entry point. Returns { ok:true, status:'RESTORED', ledger }
// or a HOLD result with no ledger: a forged/inconsistent snapshot never
// produces a half-restored instance.
export function restoreSimulatedHostLedgerCas(snapshot) {
  let parsed = null;
  try {
    parsed = parseSnapshot(snapshot);
  } catch {
    parsed = null;
  }
  if (parsed === null) return result(false, 'HOLD', 0);
  const ledger = buildLedger(parsed);
  return result(true, 'RESTORED', parsed.ledgerRevision, { ledger });
}
