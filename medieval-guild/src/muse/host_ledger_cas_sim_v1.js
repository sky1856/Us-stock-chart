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
// v2.0.0 hardening (DOT counterexamples):
// - One canonical receipt per accountId+encounterId+rewardKind. A second
//   receiptId for the same canonical key never mints a second claim /
//   token / payout: an identical scope converges on the canonical entry,
//   a differing scope holds. rewardKind defaults to 'default' when
//   omitted, so omitting it cannot split one reward into two receipts;
//   distinct rewards in one encounter must name distinct rewardKinds.
// - Stash return requires a host-issued, single-use transition proof
//   bound to the exact transition (op, itemUid, itemId, quantity,
//   from/to status, accountId, characterId, itemRevision). An unrelated
//   boss-reward receipt authorizes nothing. Consumed return receipts
//   are permanent: reuse holds and the item's return history is
//   append-only, never overwritten.
// - Fresh restore is never self-authorizing. A snapshot is only a
//   claim; restoring requires an authority expectation (ledger
//   revision, snapshot digest, and the complete entry/item/proof
//   records) obtained from the real host readback, compared in full.
//   Without it the result is RESTORE_UNVERIFIED_CANDIDATE with no
//   ledger; a mismatch holds. Self-reported flags/digests inside the
//   snapshot are not authority.
//
// Pure ESM, zero imports. All inputs are treated as hostile: inputs are
// snapshotted through own-property descriptors (getters are never
// invoked), extra/forged fields and omitted fields HOLD, Proxy traps
// that throw or reenter fail closed, and every check runs before any
// mutation so a rejected call leaves state byte-identical.

export const BLOCK_META = Object.freeze({
  blockId: 'host-ledger-cas-sim-v1',
  version: '2.0.0',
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
const SNAPSHOT_VERSION = 2;
const DEFAULT_REWARD_KIND = 'default';
const RETURN_OP = 'RETURN_FROM_STASH';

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
function isNullableId(v) {
  return v === null || isId(v);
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
function rewardKindOf(s) {
  return s.rewardKind === undefined ? DEFAULT_REWARD_KIND : s.rewardKind;
}
function validRewardKind(s) {
  return s.rewardKind === undefined || isId(s.rewardKind);
}

// Non-cryptographic simulation hash for token storage. A real host must
// issue unguessable tokens and store only a cryptographic digest; this
// hash exists only so the simulated snapshot never carries a raw token.
function simHash16(text, seed) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ Math.imul(seed + 1, 0x9e3779b1);
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
function simTokenDigest(token) {
  return simHash16(token, 0);
}
// Simulation snapshot digest (64 hex). A real host must use a
// cryptographic digest/MAC delivered over its authority channel; the
// digest value only proves something when the EXPECTED digest comes
// from that channel, never from the snapshot being restored.
function simSnapshotDigestOf(canonicalText) {
  return [0, 1, 2, 3].map((seed) => simHash16(canonicalText, seed * 7919)).join('');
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
    rewardKind: e.rewardKind,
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
    itemId: it.itemId,
    accountId: it.accountId,
    characterId: it.characterId,
    quantity: it.quantity,
    status: it.status,
    itemRevision: it.itemRevision,
    returnReceiptId: it.returnReceiptId,
    returnHistory: Object.freeze([...it.returnHistory]),
  });
}

function proofView(p) {
  return Object.freeze({
    proofId: p.proofId,
    op: p.op,
    itemUid: p.itemUid,
    itemId: p.itemId,
    accountId: p.accountId,
    characterId: p.characterId,
    quantity: p.quantity,
    fromStatus: p.fromStatus,
    toStatus: p.toStatus,
    itemRevision: p.itemRevision,
    issuedLedgerRevision: p.issuedLedgerRevision,
    consumed: p.consumed,
    consumedLedgerRevision: p.consumedLedgerRevision,
  });
}

const CLAIM_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'rewardKind', 'amount', 'expectedLedgerRevision'];
const CLAIM_REQUIRED = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount'];
const SCOPE_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'rewardKind', 'amount'];
const TOKEN_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'rewardKind', 'expectedEntryRevision', 'expectedLedgerRevision'];
const TOKEN_REQUIRED = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'expectedEntryRevision'];
const PAY_FIELDS = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'rewardKind', 'amount', 'claimToken', 'expectedEntryRevision', 'expectedLedgerRevision'];
const PAY_REQUIRED = ['receiptId', 'payloadDigest', 'accountId', 'encounterId', 'amount', 'claimToken', 'expectedEntryRevision'];

function validClaimShape(s) {
  return s !== null
    && isId(s.receiptId) && isDigest(s.payloadDigest)
    && isId(s.accountId) && isId(s.encounterId) && validRewardKind(s) && isAmount(s.amount)
    && (s.expectedLedgerRevision === undefined || isRevision(s.expectedLedgerRevision));
}
function validScopeShape(s, withAmount) {
  return s !== null
    && isId(s.receiptId) && isDigest(s.payloadDigest)
    && isId(s.accountId) && isId(s.encounterId) && validRewardKind(s)
    && (!withAmount || isAmount(s.amount));
}
function scopeMatches(entry, s, withAmount) {
  return entry.payloadDigest === s.payloadDigest
    && entry.accountId === s.accountId
    && entry.encounterId === s.encounterId
    && entry.rewardKind === rewardKindOf(s)
    && (!withAmount || entry.amount === s.amount);
}
function canonicalKey(accountId, encounterId, rewardKind) {
  return accountId + '\u0000' + encounterId + '\u0000' + rewardKind;
}

// ---------- simulated ledger ----------

function buildLedger(state) {
  // state: { ledgerRevision, nextTokenSeq, entries: Map, items: Map, proofs: Map }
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
  function findCanonical(s) {
    const key = canonicalKey(s.accountId, s.encounterId, rewardKindOf(s));
    for (const e of state.entries.values()) {
      if (canonicalKey(e.accountId, e.encounterId, e.rewardKind) === key) return e;
    }
    return null;
  }
  // A non-canonical receiptId presented against an existing canonical
  // entry (token issue / pay / readback) holds and names the canonical
  // receipt, instead of looking retryable and minting a second path.
  function canonicalAliasHold(s) {
    const canonical = findCanonical(s);
    if (!canonical) return null;
    return result(false, 'CANONICAL_RECEIPT_HOLD', state.ledgerRevision, {
      entry: entryView(canonical),
      canonicalReceiptId: canonical.receiptId,
    });
  }
  function ownerMatches(item, s) {
    return item.accountId === s.accountId
      && item.itemId === (s.itemId === undefined ? null : s.itemId)
      && item.characterId === (s.characterId === undefined ? null : s.characterId);
  }
  function validOwnerShape(s) {
    return isId(s.accountId)
      && (s.itemId === undefined || isId(s.itemId))
      && (s.characterId === undefined || isId(s.characterId));
  }

  const api = {
    simulatedReadLedgerRevision() {
      return guard(() => result(true, 'LEDGER_REVISION', state.ledgerRevision));
    },

    // Insert-if-absent claim, canonical per account+encounter+rewardKind.
    // receiptId is globally unique, and the canonical key is unique too:
    // swapping only the receiptId converges on (identical scope) or
    // holds against (differing scope) the one canonical entry, so the
    // same encounter reward can never be claimed/tokened/paid twice.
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
        const canonical = findCanonical(s);
        if (canonical) {
          if (scopeMatches(canonical, s, true)) {
            const status = canonical.status === 'PAID' ? 'ALREADY_PAID' : 'ALREADY_CLAIMED_UNPAID';
            return result(true, status, state.ledgerRevision, {
              entry: entryView(canonical),
              canonicalReceiptId: canonical.receiptId,
            });
          }
          return result(false, 'CANONICAL_RECEIPT_HOLD', state.ledgerRevision, {
            entry: entryView(canonical),
            canonicalReceiptId: canonical.receiptId,
          });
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
          rewardKind: rewardKindOf(s),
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

    // Exactly one claim token is ever issued per canonical entry.
    // Re-issuing is held; a lost token is a host recovery problem, not
    // a reason to mint a second spendable token.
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
        if (!entry) return canonicalAliasHold(s)
          || result(false, 'UNCONFIRMED_RETRYABLE', state.ledgerRevision);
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
    // that token against any other entry or proof is TOKEN_REUSED_HOLD.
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
        if (!entry) return canonicalAliasHold(s)
          || result(false, 'UNCONFIRMED_RETRYABLE', state.ledgerRevision);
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
        // Token consumed/issued for a different entry or transition
        // proof: reuse attempt.
        for (const other of state.entries.values()) {
          if (other !== entry && other.tokenDigest !== null && presented === other.tokenDigest) {
            return result(false, 'TOKEN_REUSED_HOLD', state.ledgerRevision, { entry: entryView(entry) });
          }
        }
        for (const proof of state.proofs.values()) {
          if (presented === proof.tokenDigest) {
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
    // holds instead of guessing. A non-canonical receiptId for an
    // existing canonical key holds and names the canonical receipt.
    simulatedClassifyReadbackAfterAckLoss(input) {
      return guard(() => {
        const s = snapshotPlain(input, SCOPE_FIELDS, CLAIM_REQUIRED);
        if (!validScopeShape(s, true) || reentrantSeen) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const entry = state.entries.get(s.receiptId);
        if (!entry) return canonicalAliasHold(s)
          || result(true, 'UNCONFIRMED_RETRYABLE', state.ledgerRevision);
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
          ['itemUid', 'itemId', 'accountId', 'characterId', 'quantity', 'expectedLedgerRevision'],
          ['itemUid', 'accountId', 'quantity']);
        if (s === null || !isId(s.itemUid) || !validOwnerShape(s) || !isQuantity(s.quantity)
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
          if (ownerMatches(existing, s) && existing.quantity === s.quantity
            && existing.status === 'ACTIVE') {
            return result(true, 'ALREADY_REGISTERED', state.ledgerRevision, { item: itemView(existing) });
          }
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(existing) });
        }
        if (revisionConflict(s.expectedLedgerRevision) || !canBump()) {
          return result(false, revisionConflict(s.expectedLedgerRevision) ? 'REVISION_CONFLICT' : 'HOLD', state.ledgerRevision);
        }
        const item = {
          itemUid: s.itemUid,
          itemId: s.itemId === undefined ? null : s.itemId,
          accountId: s.accountId,
          characterId: s.characterId === undefined ? null : s.characterId,
          quantity: s.quantity,
          status: 'ACTIVE', itemRevision: 1, returnReceiptId: null, returnHistory: [],
        };
        state.items.set(s.itemUid, item);
        state.ledgerRevision += 1;
        return result(true, 'REGISTERED', state.ledgerRevision, { item: itemView(item) });
      });
    },

    simulatedStashItemUid(input) {
      return guard(() => {
        const s = snapshotPlain(input,
          ['itemUid', 'itemId', 'accountId', 'characterId', 'expectedItemRevision', 'expectedLedgerRevision'],
          ['itemUid', 'accountId', 'expectedItemRevision']);
        if (s === null || !isId(s.itemUid) || !validOwnerShape(s)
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
        if (!ownerMatches(item, s)) {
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

    // Host issuance of the single-use authority transition proof for a
    // stash return. The proof binds the exact transition tuple (op,
    // itemUid, itemId, quantity, from/to, accountId, characterId,
    // itemRevision); only one unconsumed proof exists per item at a
    // time, and it is spendable only for that one transition.
    simulatedIssueTransitionProof(input) {
      return guard(() => {
        const fields = ['op', 'itemUid', 'itemId', 'accountId', 'characterId', 'quantity', 'expectedItemRevision', 'expectedLedgerRevision'];
        const s = snapshotPlain(input, fields, ['op', 'itemUid', 'accountId', 'quantity', 'expectedItemRevision']);
        if (s === null || s.op !== RETURN_OP || !isId(s.itemUid) || !validOwnerShape(s)
          || !isQuantity(s.quantity)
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
        if (!ownerMatches(item, s) || item.quantity !== s.quantity) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.status !== 'STASHED') {
          return result(false, 'NOT_STASHED_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        for (const proof of state.proofs.values()) {
          if (proof.itemUid === item.itemUid && proof.op === RETURN_OP && !proof.consumed) {
            return result(false, 'PROOF_ALREADY_ISSUED_HOLD', state.ledgerRevision, {
              item: itemView(item), proof: proofView(proof),
            });
          }
        }
        if (s.expectedItemRevision !== item.itemRevision || revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { item: itemView(item) });
        }
        if (!canBump() || state.nextTokenSeq >= Number.MAX_SAFE_INTEGER - 1) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        const seq = state.nextTokenSeq;
        state.nextTokenSeq += 1;
        const proofId = 'proof-' + seq;
        const token = 'simproof_' + seq + '_' + simTokenDigest(
          proofId + '|' + RETURN_OP + '|' + item.itemUid + '|' + item.itemRevision + '|' + Math.random(),
        );
        state.ledgerRevision += 1;
        const proof = {
          proofId,
          op: RETURN_OP,
          itemUid: item.itemUid,
          itemId: item.itemId,
          accountId: item.accountId,
          characterId: item.characterId,
          quantity: item.quantity,
          fromStatus: 'STASHED',
          toStatus: 'ACTIVE',
          itemRevision: item.itemRevision,
          issuedLedgerRevision: state.ledgerRevision,
          consumed: false,
          consumedLedgerRevision: null,
          tokenDigest: simTokenDigest(token),
        };
        state.proofs.set(proofId, proof);
        return result(true, 'TRANSITION_PROOF_ISSUED', state.ledgerRevision, {
          item: itemView(item),
          proof: proofView(proof),
          transitionProof: token,
        });
      });
    },

    // Stash return is NOT a revival: the UID never went terminal. It
    // requires the host-issued transition proof bound to this exact
    // transition; an unrelated (e.g. boss-reward) receipt, a proof for
    // another item/revision/owner, or an already-consumed proof all
    // hold. Consumption is permanent and the return history is
    // append-only, so earlier returns can never be erased or replayed.
    simulatedReturnItemUidFromStash(input) {
      return guard(() => {
        const fields = ['itemUid', 'itemId', 'accountId', 'characterId', 'quantity', 'proofId', 'transitionProof', 'expectedItemRevision', 'expectedLedgerRevision'];
        const s = snapshotPlain(input, fields,
          ['itemUid', 'accountId', 'quantity', 'proofId', 'transitionProof', 'expectedItemRevision']);
        if (s === null || !isId(s.itemUid) || !validOwnerShape(s) || !isQuantity(s.quantity)
          || !isId(s.proofId) || typeof s.transitionProof !== 'string'
          || s.transitionProof.length < 1 || s.transitionProof.length > 256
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
        if (!ownerMatches(item, s) || item.quantity !== s.quantity) {
          return result(false, 'MISMATCH_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        if (item.status !== 'STASHED') {
          return result(false, 'NOT_STASHED_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        const proof = state.proofs.get(s.proofId);
        if (!proof) {
          return result(false, 'PROOF_BINDING_HOLD', state.ledgerRevision, { item: itemView(item) });
        }
        if (proof.consumed) {
          return result(false, 'RECEIPT_CONSUMED_HOLD', state.ledgerRevision, {
            item: itemView(item), proof: proofView(proof),
          });
        }
        const bound = proof.op === RETURN_OP
          && proof.itemUid === item.itemUid
          && proof.itemId === item.itemId
          && proof.accountId === item.accountId
          && proof.characterId === item.characterId
          && proof.quantity === item.quantity
          && proof.quantity === s.quantity
          && proof.fromStatus === 'STASHED'
          && proof.toStatus === 'ACTIVE'
          && proof.itemRevision === item.itemRevision
          && proof.itemRevision === s.expectedItemRevision
          && simTokenDigest(s.transitionProof) === proof.tokenDigest;
        if (!bound) {
          return result(false, 'PROOF_BINDING_HOLD', state.ledgerRevision, {
            item: itemView(item), proof: proofView(proof),
          });
        }
        if (revisionConflict(s.expectedLedgerRevision)) {
          return result(false, 'REVISION_CONFLICT', state.ledgerRevision, { item: itemView(item) });
        }
        if (!canBump() || item.itemRevision >= Number.MAX_SAFE_INTEGER - 1) {
          return result(false, 'HOLD', state.ledgerRevision);
        }
        item.status = 'ACTIVE';
        item.itemRevision += 1;
        state.ledgerRevision += 1;
        proof.consumed = true;
        proof.consumedLedgerRevision = state.ledgerRevision;
        item.returnReceiptId = proof.proofId;
        item.returnHistory.push(proof.proofId);
        return result(true, 'RETURNED_FROM_STASH', state.ledgerRevision, {
          item: itemView(item), proof: proofView(proof),
        });
      });
    },

    // Permanent consumed return receipts, oldest first. Entries are
    // never removed or overwritten by later returns.
    simulatedListConsumedReturnReceipts() {
      return guard(() => result(true, 'CONSUMED_RETURN_RECEIPTS', state.ledgerRevision, {
        consumedReturnReceipts: Object.freeze(
          [...state.proofs.values()].filter((p) => p.consumed).map(proofView),
        ),
      }));
    },

    // Partial sale keeps the UID alive with reduced quantity; selling
    // the full remaining quantity is the terminal transition.
    simulatedSellItemUid(input) {
      return guard(() => {
        const fields = ['itemUid', 'itemId', 'accountId', 'characterId', 'sellQuantity', 'expectedItemRevision', 'expectedLedgerRevision'];
        const s = snapshotPlain(input, fields, ['itemUid', 'accountId', 'sellQuantity', 'expectedItemRevision']);
        if (s === null || !isId(s.itemUid) || !validOwnerShape(s) || !isQuantity(s.sellQuantity)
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
        if (!ownerMatches(item, s) || item.status !== 'ACTIVE' || s.sellQuantity > item.quantity) {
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
        const snapshot = serializeState(state);
        return result(true, 'SERIALIZED', state.ledgerRevision, {
          snapshot,
          snapshotDigest: digestOfState(state),
        });
      });
    },

    // Restoring into a live (non-empty) instance is held: an older
    // snapshot must never rewind a ledger that already paid. Restoring
    // into a fresh instance still requires the authority expectation
    // (see restoreSimulatedHostLedgerCas); without it the snapshot is
    // only an unverified candidate and nothing is restored.
    simulatedRestoreFromSnapshot(input, expectation) {
      return guard(() => {
        if (state.ledgerRevision !== 0 || state.entries.size !== 0
          || state.items.size !== 0 || state.proofs.size !== 0) {
          return result(false, 'STALE_RESTORE_HOLD', state.ledgerRevision);
        }
        const checked = checkRestore(input, expectation);
        if (checked.status !== 'RESTORED') return checked;
        if (reentrantSeen) return result(false, 'HOLD', state.ledgerRevision);
        state.ledgerRevision = checked.parsed.ledgerRevision;
        state.nextTokenSeq = checked.parsed.nextTokenSeq;
        state.entries = checked.parsed.entries;
        state.items = checked.parsed.items;
        state.proofs = checked.parsed.proofs;
        return result(true, 'RESTORED', state.ledgerRevision);
      });
    },
  };

  return Object.freeze(api);
}

// Canonical plain-record forms, shared by serialize, digest and the
// authority-expectation comparison so all three cover exactly the
// complete records (no field can hide outside the digest).
function entryRecord(e) {
  return {
    receiptId: e.receiptId,
    payloadDigest: e.payloadDigest,
    accountId: e.accountId,
    encounterId: e.encounterId,
    rewardKind: e.rewardKind,
    amount: e.amount,
    status: e.status,
    entryRevision: e.entryRevision,
    tokenIssued: e.tokenIssued,
    tokenConsumed: e.tokenConsumed,
    tokenDigest: e.tokenDigest,
  };
}
function itemRecord(it) {
  return {
    itemUid: it.itemUid,
    itemId: it.itemId,
    accountId: it.accountId,
    characterId: it.characterId,
    quantity: it.quantity,
    status: it.status,
    itemRevision: it.itemRevision,
    returnReceiptId: it.returnReceiptId,
    returnHistory: [...it.returnHistory],
  };
}
function proofRecord(p) {
  return {
    proofId: p.proofId,
    op: p.op,
    itemUid: p.itemUid,
    itemId: p.itemId,
    accountId: p.accountId,
    characterId: p.characterId,
    quantity: p.quantity,
    fromStatus: p.fromStatus,
    toStatus: p.toStatus,
    itemRevision: p.itemRevision,
    issuedLedgerRevision: p.issuedLedgerRevision,
    consumed: p.consumed,
    consumedLedgerRevision: p.consumedLedgerRevision,
    tokenDigest: p.tokenDigest,
  };
}
const ENTRY_FIELDS = Object.keys(entryRecord({
  receiptId: '', payloadDigest: '', accountId: '', encounterId: '', rewardKind: '',
  amount: 0, status: '', entryRevision: 0, tokenIssued: false, tokenConsumed: false, tokenDigest: null,
}));
const ITEM_FIELDS = Object.keys(itemRecord({
  itemUid: '', itemId: null, accountId: '', characterId: null, quantity: 0,
  status: '', itemRevision: 0, returnReceiptId: null, returnHistory: [],
}));
const PROOF_FIELDS = Object.keys(proofRecord({
  proofId: '', op: '', itemUid: '', itemId: null, accountId: '', characterId: null,
  quantity: 0, fromStatus: '', toStatus: '', itemRevision: 0, issuedLedgerRevision: 0,
  consumed: false, consumedLedgerRevision: null, tokenDigest: '',
}));

function serializeState(state) {
  return {
    kind: SNAPSHOT_KIND,
    version: SNAPSHOT_VERSION,
    simulated: true,
    verified: false,
    applied: false,
    ledgerRevision: state.ledgerRevision,
    nextTokenSeq: state.nextTokenSeq,
    entries: [...state.entries.values()].map(entryRecord),
    items: [...state.items.values()].map(itemRecord),
    transitionProofs: [...state.proofs.values()].map(proofRecord),
  };
}

function canonicalRecordsText(state) {
  const byKey = (key) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);
  return JSON.stringify({
    kind: SNAPSHOT_KIND,
    version: SNAPSHOT_VERSION,
    ledgerRevision: state.ledgerRevision,
    nextTokenSeq: state.nextTokenSeq,
    entries: [...state.entries.values()].map(entryRecord).sort(byKey('receiptId')),
    items: [...state.items.values()].map(itemRecord).sort(byKey('itemUid')),
    transitionProofs: [...state.proofs.values()].map(proofRecord).sort(byKey('proofId')),
  });
}
function digestOfState(state) {
  return simSnapshotDigestOf(canonicalRecordsText(state));
}

// Public digest helper for the authority channel: the host readback
// publishes this digest (with the revision and complete records) and
// restore compares the candidate snapshot against it. Computing the
// digest of one's own forged snapshot proves nothing by itself.
export function simulatedSnapshotDigest(snapshot) {
  let parsed = null;
  try {
    parsed = parseSnapshot(snapshot);
  } catch {
    parsed = null;
  }
  if (parsed === null) return null;
  return digestOfState(parsed);
}

function parseSnapshot(input) {
  const fields = ['kind', 'version', 'simulated', 'verified', 'applied', 'ledgerRevision', 'nextTokenSeq', 'entries', 'items', 'transitionProofs'];
  const s = snapshotPlain(input, fields, fields);
  if (s === null) return null;
  if (s.kind !== SNAPSHOT_KIND || s.version !== SNAPSHOT_VERSION) return null;
  if (s.simulated !== true || s.verified !== false || s.applied !== false) return null;
  if (!isRevision(s.ledgerRevision)) return null;
  if (!Number.isSafeInteger(s.nextTokenSeq) || s.nextTokenSeq < 1
    || s.nextTokenSeq >= Number.MAX_SAFE_INTEGER) return null;

  const rawEntries = snapshotArray(s.entries, 100000);
  const rawItems = snapshotArray(s.items, 100000);
  const rawProofs = snapshotArray(s.transitionProofs, 100000);
  if (rawEntries === null || rawItems === null || rawProofs === null) return null;

  const entries = new Map();
  const canonicalKeys = new Set();
  const tokenDigests = new Set();
  let issuedTokenCount = 0;
  for (const raw of rawEntries) {
    const e = snapshotPlain(raw, ENTRY_FIELDS, ENTRY_FIELDS);
    if (e === null) return null;
    if (!isId(e.receiptId) || !isDigest(e.payloadDigest) || !isId(e.accountId)
      || !isId(e.encounterId) || !isId(e.rewardKind) || !isAmount(e.amount)) return null;
    if (e.status !== 'CLAIMED_UNPAID' && e.status !== 'PAID') return null;
    if (typeof e.tokenIssued !== 'boolean' || typeof e.tokenConsumed !== 'boolean') return null;
    // Token/status/revision consistency: paid implies exactly one
    // consumed token at entryRevision 2; unpaid implies nothing
    // consumed at entryRevision 1; a digest exists iff a token was
    // issued. Forged combinations hold the whole restore.
    if (e.status === 'PAID' && (!e.tokenIssued || !e.tokenConsumed || e.entryRevision !== 2)) return null;
    if (e.status === 'CLAIMED_UNPAID' && (e.tokenConsumed || e.entryRevision !== 1)) return null;
    if (e.tokenIssued !== (typeof e.tokenDigest === 'string' && /^[a-f0-9]{16}$/.test(e.tokenDigest))) return null;
    if (!e.tokenIssued && e.tokenDigest !== null) return null;
    if (entries.has(e.receiptId)) return null;
    // One canonical receipt per account+encounter+rewardKind, also in
    // a restored snapshot: two receiptIds for one canonical key hold.
    const key = canonicalKey(e.accountId, e.encounterId, e.rewardKind);
    if (canonicalKeys.has(key)) return null;
    canonicalKeys.add(key);
    if (e.tokenDigest !== null) {
      if (tokenDigests.has(e.tokenDigest)) return null;
      tokenDigests.add(e.tokenDigest);
      issuedTokenCount += 1;
    }
    entries.set(e.receiptId, e);
  }

  const items = new Map();
  for (const raw of rawItems) {
    const it = snapshotPlain(raw, ITEM_FIELDS, ITEM_FIELDS);
    if (it === null) return null;
    if (!isId(it.itemUid) || !isNullableId(it.itemId) || !isId(it.accountId)
      || !isNullableId(it.characterId)) return null;
    if (!isRevision(it.itemRevision) || it.itemRevision < 1) return null;
    if (it.status !== 'ACTIVE' && it.status !== 'STASHED' && it.status !== 'FULLY_SOLD_TERMINAL') return null;
    if (it.status === 'FULLY_SOLD_TERMINAL') {
      if (it.quantity !== 0) return null;
    } else if (!isQuantity(it.quantity)) return null;
    if (!isNullableId(it.returnReceiptId)) return null;
    const history = snapshotArray(it.returnHistory, 100000);
    if (history === null) return null;
    for (const proofId of history) if (!isId(proofId)) return null;
    if (new Set(history).size !== history.length) return null;
    if (it.returnReceiptId !== (history.length ? history[history.length - 1] : null)) return null;
    // Each recorded return needed a stash + return pair of revisions.
    const minItemRevision = 1 + 2 * history.length
      + (it.status === 'STASHED' || it.status === 'FULLY_SOLD_TERMINAL' ? 1 : 0);
    if (it.itemRevision < minItemRevision) return null;
    if (items.has(it.itemUid)) return null;
    items.set(it.itemUid, { ...it, returnHistory: history });
  }

  const proofs = new Map();
  const historyOwner = new Map();
  for (const it of items.values()) {
    for (const proofId of it.returnHistory) {
      if (historyOwner.has(proofId)) return null;
      historyOwner.set(proofId, it.itemUid);
    }
  }
  const unconsumedByItem = new Set();
  for (const raw of rawProofs) {
    const p = snapshotPlain(raw, PROOF_FIELDS, PROOF_FIELDS);
    if (p === null) return null;
    if (!isId(p.proofId) || p.op !== RETURN_OP || !isId(p.itemUid)
      || !isNullableId(p.itemId) || !isId(p.accountId) || !isNullableId(p.characterId)
      || !isQuantity(p.quantity) || p.fromStatus !== 'STASHED' || p.toStatus !== 'ACTIVE'
      || !isRevision(p.itemRevision) || p.itemRevision < 1
      || !isRevision(p.issuedLedgerRevision) || p.issuedLedgerRevision < 1
      || p.issuedLedgerRevision > s.ledgerRevision
      || typeof p.consumed !== 'boolean'
      || typeof p.tokenDigest !== 'string' || !/^[a-f0-9]{16}$/.test(p.tokenDigest)) return null;
    if (p.consumed) {
      if (!isRevision(p.consumedLedgerRevision)
        || p.consumedLedgerRevision <= p.issuedLedgerRevision
        || p.consumedLedgerRevision > s.ledgerRevision) return null;
    } else if (p.consumedLedgerRevision !== null) return null;
    if (proofs.has(p.proofId)) return null;
    if (tokenDigests.has(p.tokenDigest)) return null;
    tokenDigests.add(p.tokenDigest);
    issuedTokenCount += 1;
    // The proof must bind the actual item record it claims to move.
    const item = items.get(p.itemUid);
    if (!item || item.itemId !== p.itemId || item.accountId !== p.accountId
      || item.characterId !== p.characterId) return null;
    if (p.consumed) {
      // Consumed exactly once, recorded in that item's permanent
      // history, at an itemRevision the return has since moved past.
      if (historyOwner.get(p.proofId) !== p.itemUid) return null;
      if (p.itemRevision >= item.itemRevision) return null;
    } else {
      if (historyOwner.has(p.proofId)) return null;
      if (item.status !== 'STASHED' || p.itemRevision !== item.itemRevision
        || p.quantity !== item.quantity) return null;
      if (unconsumedByItem.has(p.itemUid)) return null;
      unconsumedByItem.add(p.itemUid);
    }
    proofs.set(p.proofId, p);
  }
  // Every history entry is a consumed proof; revisions strictly rise.
  for (const it of items.values()) {
    let lastRevision = 0;
    for (const proofId of it.returnHistory) {
      const p = proofs.get(proofId);
      if (!p || !p.consumed || p.itemUid !== it.itemUid) return null;
      if (p.itemRevision <= lastRevision) return null;
      lastRevision = p.itemRevision;
    }
  }

  if (s.nextTokenSeq !== issuedTokenCount + 1) return null;

  // Ledger revision must exactly equal the mutation count still
  // visible in the records (claims, token issues, pays, item
  // transitions, proof issues). An inflated revision over empty or
  // partial records is forged, however self-consistent it looks.
  let mutationCount = proofs.size;
  for (const e of entries.values()) {
    mutationCount += 1 + (e.tokenIssued ? 1 : 0) + (e.status === 'PAID' ? 1 : 0);
  }
  for (const it of items.values()) mutationCount += it.itemRevision;
  if (s.ledgerRevision !== mutationCount) return null;

  return {
    ledgerRevision: s.ledgerRevision,
    nextTokenSeq: s.nextTokenSeq,
    entries,
    items,
    proofs,
  };
}

// Authority expectation: what the real host readback says the ledger
// is. All of it is required — revision, snapshot digest, next token
// sequence, and the complete entry/item/proof records — and all of it
// is compared. Missing expectation => unverified candidate only;
// malformed expectation => HOLD; any divergence => mismatch HOLD.
const EXPECTATION_FIELDS = [
  'expectedLedgerRevision', 'expectedSnapshotDigest', 'expectedNextTokenSeq',
  'expectedEntries', 'expectedItems', 'expectedTransitionProofs',
];

function canonicalExpectedRecords(raw, fields, key, recordOf) {
  const arr = snapshotArray(raw, 100000);
  if (arr === null) return null;
  const records = [];
  for (const item of arr) {
    const rec = snapshotPlain(item, fields, fields);
    if (rec === null) return null;
    if (fields === ITEM_FIELDS) {
      const history = snapshotArray(rec.returnHistory, 100000);
      if (history === null) return null;
      rec.returnHistory = history;
    }
    records.push(recordOf(rec));
  }
  records.sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0));
  return JSON.stringify(records);
}

function checkRestore(snapshot, expectation) {
  let parsed = null;
  try {
    parsed = parseSnapshot(snapshot);
  } catch {
    parsed = null;
  }
  if (parsed === null) return result(false, 'HOLD', 0);
  if (expectation === undefined || expectation === null) {
    // No authority expectation: the snapshot is a self-report, never
    // authority. It stays an unverified candidate; no ledger is made.
    return result(false, 'RESTORE_UNVERIFIED_CANDIDATE', parsed.ledgerRevision, {
      candidateLedgerRevision: parsed.ledgerRevision,
      candidateSnapshotDigest: digestOfState(parsed),
    });
  }
  const exp = snapshotPlain(expectation, EXPECTATION_FIELDS, EXPECTATION_FIELDS);
  if (exp === null || !isRevision(exp.expectedLedgerRevision)
    || typeof exp.expectedSnapshotDigest !== 'string'
    || !/^[a-f0-9]{64}$/.test(exp.expectedSnapshotDigest)
    || !Number.isSafeInteger(exp.expectedNextTokenSeq) || exp.expectedNextTokenSeq < 1) {
    return result(false, 'HOLD', 0);
  }
  const byKey = (key) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);
  const expectedEntries = canonicalExpectedRecords(exp.expectedEntries, ENTRY_FIELDS, 'receiptId', entryRecord);
  const expectedItems = canonicalExpectedRecords(exp.expectedItems, ITEM_FIELDS, 'itemUid', itemRecord);
  const expectedProofs = canonicalExpectedRecords(exp.expectedTransitionProofs, PROOF_FIELDS, 'proofId', proofRecord);
  if (expectedEntries === null || expectedItems === null || expectedProofs === null) {
    return result(false, 'HOLD', 0);
  }
  const actualEntries = JSON.stringify([...parsed.entries.values()].map(entryRecord).sort(byKey('receiptId')));
  const actualItems = JSON.stringify([...parsed.items.values()].map(itemRecord).sort(byKey('itemUid')));
  const actualProofs = JSON.stringify([...parsed.proofs.values()].map(proofRecord).sort(byKey('proofId')));
  if (exp.expectedLedgerRevision !== parsed.ledgerRevision
    || exp.expectedNextTokenSeq !== parsed.nextTokenSeq
    || exp.expectedSnapshotDigest !== digestOfState(parsed)
    || expectedEntries !== actualEntries
    || expectedItems !== actualItems
    || expectedProofs !== actualProofs) {
    return result(false, 'RESTORE_AUTHORITY_MISMATCH_HOLD', 0);
  }
  return { status: 'RESTORED', parsed };
}

export function createSimulatedHostLedgerCas() {
  return buildLedger({
    ledgerRevision: 0,
    nextTokenSeq: 1,
    entries: new Map(),
    items: new Map(),
    proofs: new Map(),
  });
}

// Reconnect entry point. `expectation` must come from the authority
// readback (revision + snapshot digest + complete records), never
// from the snapshot itself. Without it: RESTORE_UNVERIFIED_CANDIDATE
// and no ledger. With a matching expectation: RESTORED (still
// simulated, verified:false, applied:false).
export function restoreSimulatedHostLedgerCas(snapshot, expectation) {
  let checked = null;
  try {
    checked = checkRestore(snapshot, expectation);
  } catch {
    checked = null;
  }
  if (checked === null) return result(false, 'HOLD', 0);
  if (checked.status !== 'RESTORED') return checked;
  const ledger = buildLedger(checked.parsed);
  return result(true, 'RESTORED', checked.parsed.ledgerRevision, { ledger });
}
