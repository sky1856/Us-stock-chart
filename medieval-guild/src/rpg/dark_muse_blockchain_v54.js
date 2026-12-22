// Dark Muse Engine v0.9.0 — blockchain concepts layer (v54)
// Pure deterministic planning/verification. This is NOT a cryptocurrency,
// consensus network, wallet, or cryptographic signature implementation.
// fingerprint() is a fast non-cryptographic digest for local tamper-evidence
// planning; production anchoring must inject SHA-256/WebCrypto + signatures.
export const ENGINE_VERSION = '0.9.0';
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const BLOCKCHAIN_SOURCES = Object.freeze([
  'https://thedatascientist.com/distributed-ledger-technology-cryptographic-architecture-merkle-trees-byzantine-fault-tolerance-and-python-implementation/',
  'https://university.kurz.fyi/system-design/system-design-concepts/merkle-trees',
  'https://biglup.io/en/learn/utxo-and-account-models.html',
  'https://chainscorelabs.com/differences/protocol-architecture-and-network-design/state-model-architectures/double-spend-prevention-in-utxo-vs-account-models-key-differences',
]);
export const LIMITS = Object.freeze({ blocks: 4096, txPerBlock: 1024, leaves: 65536, utxos: 100000, amount: Number.MAX_SAFE_INTEGER });
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.utxos) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const v = snapshot(d.value, depth + 1, seen);
        if (v === undefined && d.value !== undefined) return undefined;
        out.push(v);
      }
      return Object.freeze(out);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[key] = v;
    }
    return Object.freeze(out);
  } finally { seen.delete(value); }
}
function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
export function fingerprint(text) {
  if (typeof text !== 'string' || text.length > 1000000) return null;
  let out = '';
  for (let lane = 0; lane < 4; lane++) {
    let h1 = (0xdeadbeef ^ lane) >>> 0, h2 = (0x41c6ce57 ^ (lane * 0x9e3779b9)) >>> 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text.charCodeAt(i) + lane;
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    out += (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}
const leafHash = leaf => fingerprint(`leaf:${canonical(leaf)}`);
const nodeHash = (l, r) => fingerprint(`node:${l}:${r}`);
function levels(leaves) {
  let level = leaves.map(leafHash); const all = [level];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(nodeHash(level[i], level[i + 1] ?? level[i]));
    level = next; all.push(level);
  }
  return all;
}
export function merkleRoot(input) {
  const leaves = snapshot(input);
  if (!Array.isArray(leaves) || leaves.length < 1 || leaves.length > LIMITS.leaves) return fail('leaves-shape');
  return ok({ root: levels(leaves).at(-1)[0], leafCount: leaves.length });
}
export function merkleProof(input, index) {
  const leaves = snapshot(input);
  if (!Array.isArray(leaves) || !Number.isSafeInteger(index) || index < 0 || index >= leaves.length) return fail('proof-shape');
  const all = levels(leaves); const proof = []; let idx = index;
  for (let d = 0; d < all.length - 1; d++) {
    const sib = idx ^ 1;
    proof.push(Object.freeze({ hash: all[d][sib] ?? all[d][idx], side: sib < idx ? 'left' : 'right' }));
    idx >>= 1;
  }
  return ok({ root: all.at(-1)[0], index, proof: Object.freeze(proof) });
}
export function verifyMerkleProof(leafInput, proofInput, root) {
  const leaf = snapshot(leafInput), proof = snapshot(proofInput);
  if (leaf === undefined || !Array.isArray(proof) || proof.length > 17 || !HASH_RE.test(root || '')) return fail('proof-shape');
  let h = leafHash(leaf);
  for (const step of proof) {
    if (!step || !HASH_RE.test(step.hash || '') || !['left', 'right'].includes(step.side)) return fail('proof-shape');
    h = step.side === 'left' ? nodeHash(step.hash, h) : nodeHash(h, step.hash);
  }
  return h === root ? ok({ verified: true }) : fail('proof-mismatch', { verified: false });
}
function validTx(tx) {
  return tx && ID_RE.test(tx.id || '') && ID_RE.test(tx.from || '') && ID_RE.test(tx.to || '')
    && Number.isSafeInteger(tx.amount) && tx.amount > 0 && Number.isSafeInteger(tx.nonce) && tx.nonce >= 0;
}
function blockHash(b) { return fingerprint(`block:${b.height}:${b.prevHash}:${b.merkleRoot}:${b.timestamp}:${b.work}`); }
export function genesisBlock(timestamp = 0) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) return fail('timestamp-shape');
  const root = merkleRoot([{ id: 'genesis' }]).root;
  const b = { height: 0, prevHash: '0'.repeat(64), merkleRoot: root, timestamp, work: 1, txs: Object.freeze([]) };
  return ok({ block: Object.freeze({ ...b, hash: blockHash(b) }) });
}
export function verifyChain(input) {
  const chain = snapshot(input);
  if (!Array.isArray(chain) || chain.length < 1 || chain.length > LIMITS.blocks) return fail('chain-shape');
  const txIds = new Set(); let totalWork = 0;
  for (let i = 0; i < chain.length; i++) {
    const b = chain[i];
    if (!b || b.height !== i || !HASH_RE.test(b.prevHash || '') || !HASH_RE.test(b.merkleRoot || '') || !HASH_RE.test(b.hash || '')
      || !Number.isSafeInteger(b.timestamp) || b.timestamp < 0 || !Number.isSafeInteger(b.work) || b.work <= 0
      || !Array.isArray(b.txs) || b.txs.length > LIMITS.txPerBlock) return fail('block-shape', { height: i });
    if (i === 0 && b.prevHash !== '0'.repeat(64)) return fail('genesis-prev', { height: i });
    if (i > 0 && (b.prevHash !== chain[i - 1].hash || b.timestamp < chain[i - 1].timestamp)) return fail('chain-link', { height: i });
    for (const tx of b.txs) {
      if (!validTx(tx) || txIds.has(tx.id)) return fail('tx-invalid-or-duplicate', { height: i });
      txIds.add(tx.id);
    }
    const expectedRoot = b.txs.length ? merkleRoot(b.txs).root : merkleRoot([{ id: 'genesis' }]).root;
    if (b.merkleRoot !== expectedRoot || b.hash !== blockHash(b)) return fail('block-tampered', { height: i });
    totalWork += b.work;
    if (!Number.isSafeInteger(totalWork)) return fail('work-overflow');
  }
  return ok({ height: chain.length - 1, tip: chain.at(-1).hash, totalWork, txCount: txIds.size });
}
export function planAppendBlock(chainInput, txsInput, optionsInput = {}) {
  const chain = snapshot(chainInput), txs = snapshot(txsInput), options = snapshot(optionsInput);
  const verified = verifyChain(chain);
  if (!verified.ok) return verified;
  if (!Array.isArray(txs) || txs.length > LIMITS.txPerBlock || !options) return fail('append-shape');
  const timestamp = options.timestamp ?? chain.at(-1).timestamp;
  const work = options.work ?? 1;
  if (!Number.isSafeInteger(timestamp) || timestamp < chain.at(-1).timestamp || !Number.isSafeInteger(work) || work <= 0) return fail('append-shape');
  const existing = new Set(chain.flatMap(b => b.txs.map(t => t.id)));
  for (const tx of txs) if (!validTx(tx) || existing.has(tx.id)) return fail('tx-invalid-or-duplicate');
  const root = txs.length ? merkleRoot(txs).root : merkleRoot([{ id: 'genesis' }]).root;
  const draft = { height: chain.length, prevHash: chain.at(-1).hash, merkleRoot: root, timestamp, work, txs };
  const block = Object.freeze({ ...draft, hash: blockHash(draft) });
  return ok({ block, nextChain: Object.freeze([...chain, block]), atomicSave: Object.freeze(['chain']) });
}
export function planCommitment(valueInput, nonce) {
  const value = snapshot(valueInput);
  if (value === undefined || typeof nonce !== 'string' || nonce.length < 8 || nonce.length > 256) return fail('commitment-shape');
  return ok({ commitment: fingerprint(`commit:${nonce}:${canonical(value)}`) });
}
export function verifyCommitment(valueInput, nonce, commitment) {
  const planned = planCommitment(valueInput, nonce);
  if (!planned.ok || !HASH_RE.test(commitment || '')) return fail('commitment-shape', { verified: false });
  return planned.commitment === commitment ? ok({ verified: true }) : fail('commitment-mismatch', { verified: false });
}
export function planUtxoSpend(utxosInput, inputsInput, outputsInput) {
  const utxos = snapshot(utxosInput), inputs = snapshot(inputsInput), outputs = snapshot(outputsInput);
  if (!Array.isArray(utxos) || !Array.isArray(inputs) || !Array.isArray(outputs) || !inputs.length || !outputs.length) return fail('utxo-shape');
  const byId = new Map();
  for (const u of utxos) {
    if (!u || !ID_RE.test(u.id || '') || !ID_RE.test(u.owner || '') || !Number.isSafeInteger(u.amount) || u.amount <= 0 || byId.has(u.id)) return fail('utxo-shape');
    byId.set(u.id, u);
  }
  const spent = new Set(); let inputSum = 0;
  for (const id of inputs) {
    if (typeof id !== 'string' || spent.has(id) || !byId.has(id)) return fail('double-spend-or-missing');
    spent.add(id); inputSum += byId.get(id).amount;
    if (!Number.isSafeInteger(inputSum)) return fail('amount-overflow');
  }
  let outputSum = 0;
  for (const o of outputs) {
    if (!o || !ID_RE.test(o.owner || '') || !Number.isSafeInteger(o.amount) || o.amount <= 0) return fail('utxo-shape');
    outputSum += o.amount;
    if (!Number.isSafeInteger(outputSum)) return fail('amount-overflow');
  }
  if (outputSum > inputSum) return fail('insufficient-inputs');
  const txId = fingerprint(`utxo-tx:${canonical({ inputs, outputs })}`).slice(0, 32);
  const created = outputs.map((o, i) => Object.freeze({ id: `${txId}:${i}`, owner: o.owner, amount: o.amount }));
  const nextUtxos = Object.freeze([...utxos.filter(u => !spent.has(u.id)), ...created]);
  return ok({ txId, fee: inputSum - outputSum, spent: Object.freeze([...spent]), created: Object.freeze(created), nextUtxos, atomicSave: Object.freeze(['utxos']) });
}
export function planAccountTransfer(senderInput, recipientInput, txInput) {
  const sender = snapshot(senderInput), recipient = snapshot(recipientInput), tx = snapshot(txInput);
  if (!sender || !recipient || !tx || !ID_RE.test(sender.id || '') || !ID_RE.test(recipient.id || '') || sender.id === recipient.id
    || !Number.isSafeInteger(sender.balance) || sender.balance < 0 || !Number.isSafeInteger(recipient.balance) || recipient.balance < 0
    || !Number.isSafeInteger(sender.nonce) || sender.nonce < 0 || tx.from !== sender.id || tx.to !== recipient.id
    || !Number.isSafeInteger(tx.amount) || tx.amount <= 0 || !Number.isSafeInteger(tx.nonce)) return fail('account-shape');
  if (tx.nonce !== sender.nonce) return fail('nonce-replay-or-gap', { expectedNonce: sender.nonce });
  if (sender.nonce >= Number.MAX_SAFE_INTEGER) return fail('nonce-overflow', { senderBalance: sender.balance, recipientBalance: recipient.balance });
  if (tx.amount > sender.balance) return fail('insufficient-balance');
  const nextRecipientBalance = recipient.balance + tx.amount;
  if (!Number.isSafeInteger(nextRecipientBalance)) return fail('amount-overflow');
  return ok({
    nextSender: Object.freeze({ ...sender, balance: sender.balance - tx.amount, nonce: sender.nonce + 1 }),
    nextRecipient: Object.freeze({ ...recipient, balance: nextRecipientBalance }),
    atomicSave: Object.freeze(['sender', 'recipient']),
  });
}
export function chooseFork(chainsInput) {
  const chains = snapshot(chainsInput);
  if (!Array.isArray(chains) || !chains.length || chains.length > 64) return fail('fork-shape');
  const candidates = [];
  chains.forEach((chain, index) => {
    const v = verifyChain(chain);
    if (v.ok) candidates.push({ index, tip: v.tip, height: v.height, totalWork: v.totalWork });
  });
  if (!candidates.length) return fail('no-valid-chain');
  candidates.sort((a, b) => b.totalWork - a.totalWork || b.height - a.height || a.tip.localeCompare(b.tip));
  return ok({ chosen: Object.freeze(candidates[0]), validCount: candidates.length });
}
export function planFinality(chainInput, hash, requiredConfirmations = 6) {
  const chain = snapshot(chainInput);
  const verified = verifyChain(chain);
  if (!verified.ok) return verified;
  if (!HASH_RE.test(hash || '') || !Number.isSafeInteger(requiredConfirmations) || requiredConfirmations < 1 || requiredConfirmations > 1000) return fail('finality-shape');
  const index = chain.findIndex(b => b.hash === hash);
  if (index < 0) return fail('block-not-found');
  const confirmations = chain.length - index;
  return ok({ confirmations, finalized: confirmations >= requiredConfirmations, remaining: Math.max(0, requiredConfirmations - confirmations) });
}
export function stateRoot(accountsInput) {
  const accounts = snapshot(accountsInput);
  if (!Array.isArray(accounts) || !accounts.length || accounts.length > LIMITS.utxos) return fail('state-shape');
  const ids = new Set();
  for (const a of accounts) {
    if (!a || !ID_RE.test(a.id || '') || ids.has(a.id) || !Number.isSafeInteger(a.balance) || a.balance < 0 || !Number.isSafeInteger(a.nonce) || a.nonce < 0) return fail('state-shape');
    ids.add(a.id);
  }
  const sorted = [...accounts].sort((a, b) => a.id.localeCompare(b.id));
  return ok({ root: merkleRoot(sorted).root, accountCount: sorted.length });
}
