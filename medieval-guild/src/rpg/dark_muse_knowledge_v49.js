// Dark Muse Engine v3.0.8 — knowledge distillation layer (v49 naming per
// DarkChoco integration spec). Everything learned building this engine and
// the game modules, distilled into structured knowledge the engine itself
// can apply: each entry is rule + counterexample/example + check plan.
// Covers the DOT counterexample catalog, duplicate-payout prevention and
// receipt atomicity, decimal-silver precision (287.20896), save cap
// 100,000 chars / ledger 1,000, probability sums of exactly 100%, input
// safety (getter non-execution, sparse/prototype rejection), mobile
// budgets (96/128MB, 390px), the DarkChoco spec (BLOCK_META, import 0,
// fail-closed, idempotent dispose), parallel-block / LOCK / merge rules,
// and failure classification (429 / approval denial: never retry).
// New work gets an auto-applied checklist generated from this knowledge.
// Pure logic, no DOM, no Math.random, import 0: merging changes no game
// behavior until staged wiring. Knowledge proposes; approval rules decide.
export const ENGINE_VERSION = '3.0.8';
export const CATALOG_VERSION = ENGINE_VERSION;
export const MODULE_ID = 'dark_muse_knowledge';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  entries: 512, checklist: 512, elements: 4096, textChars: 2000,
  saveMaxChars: 100000, ledgerMaxEntries: 1000,
  mobileLiteVramMb: 96, mobileVramMb: 128, portraitWidthPx: 390,
  touchTargetMinPx: 44,
});

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

// Descriptor-only snapshot: throwing getters never execute; sparse arrays,
// prototype keys, non-finite or huge numbers are rejected (distilled rule).
function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  if (typeof value !== 'object' || depth > 32 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > LIMITS.elements) return undefined;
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
    const keys = Object.keys(value);
    if (keys.length > LIMITS.elements) return undefined;
    const out = {};
    for (const k of keys) {
      if (BAD_KEYS.has(k)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) return undefined;
      const v = snapshot(d.value, depth + 1, seen);
      if (v === undefined && d.value !== undefined) return undefined;
      out[k] = v;
    }
    return Object.freeze(out);
  } catch { return undefined; } finally { seen.delete(value); }
}
const isId = (v) => typeof v === 'string' && ID_RE.test(v);

// ---------------------------------------------------------------------------
// The distilled knowledge base. Each entry: id, category, rule, example
// (the counterexample or concrete case that taught it), check (how a new
// block proves compliance), appliesTo tags for checklist generation.
// ---------------------------------------------------------------------------
const entry = (id, category, rule, example, check, appliesTo) => Object.freeze({
  id, category, rule, example, check, appliesTo: Object.freeze(appliesTo),
});

export const KNOWLEDGE = Object.freeze([
  // --- payout / receipt atomicity -------------------------------------------
  entry('pay-exactly-once', 'payout',
    'Reward plus receipt/processed ID must be saved atomically; reconnect, double-click and retransmission pay exactly once.',
    'Boss loot re-claimed after continue paid twice before runId+dropId matching was enforced.',
    'Test: same receipt twice -> second paid:0, balance unchanged.',
    ['reward', 'settlement', 'save', 'realtime']),
  entry('pay-duplicate-zero', 'payout',
    'Duplicate reward rerun returns paid:0 and separates the requested amount as requested; balance never changes.',
    'Duplicate rerun once reported paid equal to the original amount while balance stayed flat.',
    'Test: rerun result paid===0 and requested===original amount.',
    ['reward', 'settlement']),
  entry('pay-query-never-pays', 'payout',
    'Query/preview functions never pay; payout requires a canonical record, not a caller-supplied claim.',
    'A preview path that accepted an external receiptId could mint rewards without a real defeat record.',
    'Test: query block in an assembly cannot change silver; forged record pays 0.',
    ['reward', 'query', 'assembly']),
  entry('pay-internal-receipt-id', 'payout',
    'Settlement keys are generated internally from canonical records; never trust an external receiptId.',
    'External receiptId bypass: caller invents a fresh ID each time and defeats dedupe.',
    'Test: externally supplied receiptId is rejected or ignored.',
    ['reward', 'settlement']),
  entry('pay-shared-ledger-foreign', 'payout',
    'Shared receipt ledgers ignore other systems receipts instead of misclassifying them as forged; malformed own-namespace receipts still fail closed.',
    'A shared ledger flagged another systems valid receipt as forgery and blocked legitimate payout.',
    'Test: foreign receipt ignored; malformed own receipt -> ok:false, paid 0.',
    ['reward', 'save', 'ledger']),
  entry('pay-success-must-be-saveable', 'payout',
    'A success plan must be saveable: check ledger capacity, serialized save size and safe-integer overflow before returning ok:true.',
    'ok:true returned for a payout whose receipt no longer fit the 1,000-entry ledger.',
    'Test: full ledger -> ok:false before any balance change.',
    ['reward', 'save', 'ledger']),
  entry('pay-no-substitute-rng', 'payout',
    'Invalid RNG causes no substitute payout; forged or incomplete records pay 0.',
    'Falling back to a default roll on invalid RNG paid rewards that were never earned.',
    'Test: invalid RNG -> ok:false, paid 0, no fallback roll.',
    ['reward', 'rng']),

  // --- silver precision / economy -------------------------------------------
  entry('silver-decimal-exact', 'economy',
    'Decimal silver stays exact in the ledger (e.g. 287.20896); screen display is integer-only. Ledger units carry eight decimal places.',
    'Rounding 287.20896 to cents silently destroyed player balance precision.',
    'Test: 287.20896 round-trips exactly; display value is an integer.',
    ['economy', 'reward', 'save']),
  entry('silver-canonical-form', 'economy',
    'Use one canonical form (integer units or decimal string) for silver everywhere; mixed forms double-count.',
    'Counter-sum ledger merge counted the same silver on two devices twice.',
    'Test: merge of two device ledgers equals the transaction-ID set union.',
    ['economy', 'save', 'sync']),
  entry('probability-sum-100', 'economy',
    'Probability tables sum to exactly 100%; anything else is rejected, never normalized silently.',
    'A drop table summing to 99.9% quietly taxed every roll.',
    'Test: table at 99.9 or 100.1 -> ok:false.',
    ['economy', 'drop', 'gacha']),
  entry('economy-verdict-two-signals', 'economy',
    'Inflation verdicts use both flow ratio and money-supply growth; price inflation needs a price index, otherwise null.',
    'Ratio 0.9 looked safe while 30-day money supply grew +300% (100->400).',
    'Test: ratio 0.9 + supply +300% -> inflation-risk; no price index -> priceInflationPct null.',
    ['economy', 'balance']),

  // --- save / capacity --------------------------------------------------------
  entry('save-cap-100k', 'save',
    'Save serialize and restore limits match: 100,000 chars, ledger 1,000 entries. Enforce in both directions.',
    'Serialize allowed what restore rejected, bricking the save on reload.',
    'Test: 100,001-char save rejected on both serialize and restore.',
    ['save', 'ledger']),
  entry('save-preserve-on-corruption', 'save',
    'Read a valid backup before a corrupt original; on failure preserve both saves, never overwrite.',
    'Continue path risked destroying the only copy of a save when the original was corrupt.',
    'Test: corrupt original + valid backup -> backup loads, both files preserved.',
    ['save', 'recovery']),
  entry('save-version-vector-merge', 'save',
    'Conflict merge uses version vectors and receipt union; balance disagreement that cannot be reconciled is needsReview, never auto-confirmed.',
    'Two devices each earned different rewards 100->110; auto-merge would have invented or destroyed silver.',
    'Test: divergent balances -> needsReview:true, no automatic confirmation.',
    ['save', 'sync']),

  // --- input safety (DOT counterexample catalog) ------------------------------
  entry('input-getter-never-runs', 'input-safety',
    'Snapshot inputs through property descriptors only; throwing getters and accessors are never executed, including via destructuring before checks.',
    'Destructuring an input ran a throwing getter before validation could reject it.',
    'Test: throwing getter input -> ok:false and getter call count 0.',
    ['input', 'module']),
  entry('input-sparse-prototype-reject', 'input-safety',
    'Reject sparse arrays/holes, prototype keys (constructor, __proto__), non-array tags, null/undefined parts.',
    'Sparse array holes slipped past length checks and produced undefined entries downstream.',
    'Test: [1,,3], {constructor:1}, null part -> ok:false.',
    ['input', 'module']),
  entry('input-huge-number-reject', 'input-safety',
    'Reject non-finite and Number.MAX_VALUE-scale inputs; cap magnitudes at safe-integer bounds.',
    'Number.MAX_VALUE budget input overflowed allocation math into negative sizes.',
    'Test: Infinity, NaN, 1e308 -> ok:false.',
    ['input', 'module', 'budget']),
  entry('input-duplicate-id-reject', 'input-safety',
    'Duplicate IDs and duplicate sources are rejected, never silently deduped when identity matters.',
    'Duplicate catalog IDs made registry lookups return the wrong block.',
    'Test: duplicate id registration -> ok:false.',
    ['input', 'registry', 'catalog']),
  entry('input-numeric-name-reject', 'input-safety',
    'Names/descriptions that are numeric or empty are rejected where a real label is required.',
    'Numeric item names rendered as bare numbers and broke search/display contracts.',
    'Test: name 42 or "" -> ok:false.',
    ['input', 'catalog', 'ui']),
  entry('input-evidence-required', 'input-safety',
    'A finding without evidence tokens (observed file/location/excerpt) is hold with confidence 0, never reportable; catalog examples never substitute for evidence.',
    'Review findings cited catalog examples instead of observed code and looked proven when they were not.',
    'Test: finding without evidence -> status hold, reportable false.',
    ['review', 'audit']),
  entry('input-feedback-idempotent', 'input-safety',
    'Feedback/learning updates carry reviewId+feedbackId and apply once; retransmission is a no-op, missing ID fails closed.',
    'Retransmitted feedback double-adjusted learning weights.',
    'Test: same feedback twice -> weight changes once.',
    ['review', 'learning']),

  // --- mobile / rendering budgets ---------------------------------------------
  entry('mobile-vram-cap', 'mobile',
    'VRAM hard caps: mobile-lite 96MB, mobile 128MB. Essential does not mean exempt: over cap means approved downscale or load deferral.',
    'Two essential 64MB textures planned into a 96MB budget at full size with ok:true.',
    'Test: essentials over cap -> overBudget with downscale/defer plan, never plain ok.',
    ['render', 'mobile', 'texture']),
  entry('mobile-390px-touch', 'mobile',
    '390px portrait is the reference screen: touch targets at least 44px, 8px spacing, no overlap or off-screen controls, no scroll-dependent primary actions.',
    'Post-draw button sat under the bottom bar and needed scroll on iPhone.',
    'Test: layout audit at 390px finds no overlap/off-screen/small target.',
    ['ui', 'mobile']),
  entry('mobile-verts-budget', 'mobile',
    'Mobile vertex/mesh budgets never exceed desktop budgets; LOD and DPR scale down first.',
    'A mobile profile shipped more verts than desktop and tanked frame rate.',
    'Test: mobile verts > desktop verts -> ok:false.',
    ['render', 'mobile']),
  entry('render-dispose-idempotent', 'render',
    'dispose() is idempotent and re-call safe; shared/instance dispose collisions in either order leak 0 resources.',
    'Disposing a shared resource twice freed memory still used by a live instance.',
    'Test: dispose twice and in both orders -> leak count 0, no throw.',
    ['render', 'lifecycle']),
  entry('render-flash-accessibility', 'mobile',
    'Flash effects respect grade caps and reduced-motion/flash-off settings; alternatives are outline/icon/text cues, never a stronger flash.',
    'Heavy impact flash exceeded the medium grade cap for photosensitive players.',
    'Test: flash grade capped; reduced-motion plan has no flash.',
    ['ui', 'accessibility', 'feedback']),

  // --- DarkChoco integration spec ----------------------------------------------
  entry('spec-block-meta', 'spec',
    'Every module declares BLOCK_META = freeze({id, version, kind, deps}); pure blocks are input->return, lifecycle blocks implement init/update/dispose.',
    'Modules without BLOCK_META could not be registered by the bridge adapter.',
    'Test: BLOCK_META frozen, kind pure|lifecycle, deps frozen array.',
    ['module', 'integration']),
  entry('spec-import-zero', 'spec',
    'No direct block-to-block import; inject deps (including THREE) through constructor/context. Hidden imports break the registry.',
    'Two v49 modules directly imported v47 modules, creating hidden dependencies the pipeline could not see.',
    'Test: source audit finds 0 import statements.',
    ['module', 'integration', 'render']),
  entry('spec-fail-closed', 'spec',
    'Errors return {ok:false, reason}; no indiscriminate throw across module boundaries.',
    'Throw-based modules (17-80 throws each) needed an adapter before Dark Muse integration.',
    'Test: invalid input returns ok:false instead of throwing.',
    ['module', 'integration']),
  entry('spec-deterministic', 'spec',
    'Same input/seed -> same output. Math.random and DOM access are forbidden in logic modules; RNG is injected.',
    'A Math.random call in a logic block made QA irreproducible.',
    'Test: source audit finds no Math.random/DOM; rerun output identical.',
    ['module', 'rng', 'qa']),
  entry('spec-version-distinct', 'spec',
    'Every module version is distinct and semantic; identical versions across batches hide updates.',
    'Seven DarkChoco modules all declared 49.0.0, so updates were indistinguishable.',
    'Test: manifest version-consistency check passes with unique versions.',
    ['module', 'integration', 'release']),
  entry('spec-pipeline-registration', 'spec',
    'New subsystems must register in the pipeline stages; unregistered modules cannot auto-bind (register returns false).',
    'v4.9.5-v4.9.11 subsystems (21) were never registered; pipeline coverage was 47.5%.',
    'Test: audit reports 0 unregistered subsystems.',
    ['integration', 'render']),
  entry('spec-qa-per-block', 'spec',
    'One independent Node QA file per block; lifecycle blocks also test dispose idempotency, determinism and budget caps.',
    'Blocks without independent QA hid counterexamples until DOT review.',
    'Test: QA file exists and passes; counterexample regressions included.',
    ['qa', 'module']),

  // --- collaboration / process ---------------------------------------------------
  entry('process-lock-first', 'process',
    'Check latest main and PR #1 before work; post [LOCK] before starting, [SCREEN REQ] before merging a UI PR. Parallel blocks must not touch the same files.',
    'Parallel workers editing overlapping files tangled branches and wasted approval cards.',
    'Checklist: LOCK posted, file set disjoint from running blocks.',
    ['process', 'parallel']),
  entry('process-merge-gate', 'process',
    'Merge only on DOT explicit approval (engine: DOT + AstraGPT final approval, then bridge check, then core-first batch). ACK, module pass and re-review pass are not merge approval.',
    'Module QA passes were repeatedly mistaken for merge approval.',
    'Checklist: explicit approval recorded before any merge.',
    ['process', 'merge', 'release']),
  entry('process-new-files-only', 'process',
    'Engine/module work adds new files only and modifies no main-game files until staged adapter wiring; merging then changes no game behavior.',
    'Touching main files early would have tangled with CHOCO engine updates.',
    'Test: PR diff shows added files only, 0 modified main files.',
    ['process', 'integration', 'module']),
  entry('process-version-report', 'process',
    'State the semantic engine version in every update report; file/spec numbers (v49) are not engine versions.',
    '"Suddenly v49?" — spec numbers confused with engine versions.',
    'Checklist: DONE comment states version like v3.0.0.',
    ['process', 'release']),
  entry('process-share-with-choco', 'process',
    'Share finished engine work with CHOCO in PR #1; CHOCO runs the review program after DarkChoco updates and shares results.',
    'Unshared tools never got run; shared audit findings were adopted from v4.9.14.',
    'Checklist: DONE comment includes CHOCO share.',
    ['process', 'review']),
  entry('process-no-private-data', 'process',
    'Never post personal information, private paths, ledgers/original data or auth keys to the public repo.',
    'Public repo: anything posted is world-readable forever.',
    'Checklist: comment/PR contains no private data.',
    ['process', 'security']),

  // --- failure classification ------------------------------------------------------
  entry('fail-429-stop', 'failure',
    'HTTP 429 is a hard stop for that provider in this attempt: no retry, no parallel workaround, no lower-rate continuation. Finish locally, upload sequentially later.',
    'Parallel GitHub calls drew 429s that blocked uploads; sequential calls went through.',
    'Checklist: on 429, stop and report local completion state.',
    ['failure', 'process', 'upload']),
  entry('fail-approval-no-retry', 'failure',
    'Approval denial/expiry is final for that attempt: never bypass, fake or immediately retry the same write. Batch writes to cut approval cards.',
    'Approval cards are the bottleneck; there is no always-allow and no legitimate bypass.',
    'Checklist: denied write reported with stopping point, not retried.',
    ['failure', 'process', 'upload']),
  entry('fail-audit-states-distinct', 'failure',
    'Audit not-run, audit failed and no-findings are three distinct states; an empty finding list is never posted as pass before audit completion is confirmed.',
    'Empty findings posted as pass would have hidden an audit that never ran.',
    'Test: unconfirmed audit -> hold-audit-unconfirmed, not pass.',
    ['failure', 'audit', 'review']),
  entry('fail-safety-block-ask', 'failure',
    'A safety-blocked comment is unprocessed, never no-news: stop the watermark before it and ask the user before reading/executing.',
    'Advancing past a blocked comment silently dropped the assignment inside it.',
    'Checklist: blocked ID reported, watermark held.',
    ['failure', 'process']),
  entry('fail-partial-delta-cursor', 'failure',
    'Partial deltas carry deferredIds and a resume cursor; the ack baseline advances only on a complete delta.',
    'A partial delta returned toTick:10 while half the changes were deferred, losing them on ack.',
    'Test: partial delta ackTick stays at base; cursor resumes to completion.',
    ['realtime', 'sync', 'failure']),
  entry('fail-path-normalize', 'failure',
    'Normalize repo paths before overlap checks (./, //, backslash, other/../); root escape fails closed.',
    'src/rpg/./rules.js and src/rpg/rules.js were treated as different files and ran in parallel.',
    'Test: equivalent paths collide; ../ escape rejected.',
    ['process', 'parallel', 'input']),
]);

export const KNOWLEDGE_CATEGORIES = Object.freeze(
  [...new Set(KNOWLEDGE.map((e) => e.category))].sort(),
);

// Query the distilled knowledge by category and/or tag.
export function queryKnowledge(input) {
  const s = snapshot(input ?? {});
  if (s === undefined || s === null || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { category, tag } = s;
  if (category !== undefined && !isId(category)) return fail('invalid-category');
  if (tag !== undefined && !isId(tag)) return fail('invalid-tag');
  const hits = KNOWLEDGE.filter((e) =>
    (category === undefined || e.category === category) &&
    (tag === undefined || e.appliesTo.includes(tag)));
  return ok({ count: hits.length, entries: Object.freeze(hits.map((e) => e.id)) });
}

// Generate the auto-applied checklist for a new piece of work from its tags.
// Unknown tags fail closed instead of silently producing an empty checklist.
export function planChecklist(input) {
  const s = snapshot(input);
  if (s === undefined || s === null || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const tags = s.tags;
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > 64) return fail('invalid-tags');
  const knownTags = new Set(KNOWLEDGE.flatMap((e) => e.appliesTo));
  for (const t of tags) {
    if (!isId(t)) return fail('invalid-tag');
    if (!knownTags.has(t)) return fail('unknown-tag', { tag: t });
  }
  const always = KNOWLEDGE.filter((e) => e.category === 'process' || e.category === 'failure');
  const tagged = KNOWLEDGE.filter((e) => e.appliesTo.some((t) => tags.includes(t)));
  const seen = new Set();
  const items = [];
  for (const e of [...tagged, ...always]) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    items.push(Object.freeze({ id: e.id, category: e.category, rule: e.rule, check: e.check }));
    if (items.length > LIMITS.checklist) return fail('checklist-too-large');
  }
  return ok({ catalogVersion: CATALOG_VERSION, tags: Object.freeze([...tags]), requiredIds: Object.freeze(items.map((i) => i.id)), count: items.length, items: Object.freeze(items) });
}

// Evaluate checklist evidence (v3.0.6, AstraGPT #486 review):
// self-reported evidence alone NEVER yields verdict 'pass'. All-pass with
// well-formed evidenceRef but no verified gate is 'self-reported'.
// Final 'pass' requires a gate object pinning catalogVersion, tags and the
// canonical required-ID set (recomputed from tags), PR number, full 40-hex
// commit SHA and testId + passing test result, plus explicit DOT and
// GPT/ASTRA approvals each bound to that same PR/commit/version/testId.
// Every evidenceRef must match the pinned PR/commit/testId, so invented
// evidence, short/old commits, deleted required items and forged IDs hold.
// Approvals and the test result are claims, not proof: each must match a
// verified record fetched from GitHub by the caller (review comment ID +
// PR + commit + reviewer + decision; test record ID + PR + commit +
// testId + counts). Hand-written DOT/ASTRA approvals with no matching
// verified record hold as unverified-approval / unverified-test-result.
// This pure module cannot fetch GitHub itself; no records = no final pass.
const FULL_SHA_RE = /^[0-9a-f]{40}$/;
const CATALOG_IDS = new Set(KNOWLEDGE.map((e) => e.id));
export const KNOWLEDGE_IDS = Object.freeze([...CATALOG_IDS]);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export function evaluateChecklist(input) {
  const s = snapshot(input);
  if (s === undefined || s === null || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { items, results } = s;
  if (!Array.isArray(items) || items.length === 0) return fail('invalid-items');
  if (!Array.isArray(results)) return fail('invalid-results');
  const byId = new Map();
  for (const r of results) {
    if (!r || typeof r !== 'object' || !isId(r.id)) return fail('invalid-result');
    if (byId.has(r.id)) return fail('duplicate-result', { id: r.id });
    byId.set(r.id, r);
  }
  const holds = [];
  const failures = [];
  const reasons = [];
  const itemIds = new Set();
  for (const item of items) {
    if (!item || typeof item !== 'object' || !isId(item.id)) return fail('invalid-item');
    if (itemIds.has(item.id)) return fail('duplicate-item', { id: item.id });
    itemIds.add(item.id);
    if (!CATALOG_IDS.has(item.id)) { holds.push(item.id); reasons.push(`unknown-catalog-id:${item.id}`); continue; }
    const r = byId.get(item.id);
    if (!r || r.status === 'not-run' || r.status === 'skipped') { holds.push(item.id); reasons.push(`not-run:${item.id}`); continue; }
    if (r.status === 'pass') {
      const ev = typeof r.evidence === 'string' ? r.evidence.trim() : '';
      if (ev.length === 0 || r.evidence.length > LIMITS.textChars) { holds.push(item.id); reasons.push(`missing-evidence:${item.id}`); continue; }
      const ref = r.evidenceRef;
      const validRef = ref && typeof ref === 'object' && !Array.isArray(ref)
        && Number.isSafeInteger(ref.pr) && ref.pr > 0
        && typeof ref.commit === 'string' && FULL_SHA_RE.test(ref.commit)
        && isId(ref.testId);
      if (!validRef) { holds.push(item.id); reasons.push(`invalid-evidence-ref:${item.id}`); }
      continue;
    }
    if (r.status === 'fail') { failures.push(item.id); continue; }
    return fail('invalid-status', { id: item.id });
  }
  const warnings = [];
  for (const r of results) {
    if (itemIds.has(r.id)) continue;
    if (!['pass', 'fail', 'not-run', 'skipped'].includes(r.status)) return fail('invalid-status', { id: r.id });
    warnings.push(Object.freeze({ id: r.id, status: r.status, reason: 'unexpected-result' }));
  }
  if (warnings.length > 0) reasons.push('unexpected-result');
  if (failures.length > 0) return ok({ verdict: 'fail', finalPass: false, failures: Object.freeze(failures), holds: Object.freeze(holds), warnings: Object.freeze(warnings), reasons: Object.freeze(reasons) });
  if (holds.length > 0 || warnings.length > 0) return ok({ verdict: 'hold', finalPass: false, holds: Object.freeze(holds), warnings: Object.freeze(warnings), reasons: Object.freeze(reasons) });

  // All submitted items pass with well-formed refs. Without a verified
  // gate this is only self-reported, however convincing the strings look.
  const gate = s.gate;
  const meta = gate ?? s.checklist;
  if (meta === undefined) {
    return ok({ verdict: 'self-reported', finalPass: false, count: items.length, warnings: Object.freeze([]), reasons: Object.freeze(['no-verified-gate']) });
  }
  const gateReasons = [];
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) gateReasons.push('invalid-gate');
  else {
    if (meta.catalogVersion !== CATALOG_VERSION) gateReasons.push('catalog-version-mismatch');
    const planned = Array.isArray(meta.tags) ? planChecklist({ tags: meta.tags }) : fail('invalid-tags');
    if (!planned.ok) gateReasons.push('invalid-gate-tags');
    else {
      if (!Array.isArray(meta.requiredIds) || !meta.requiredIds.every(isId)
        || new Set(meta.requiredIds).size !== meta.requiredIds.length
        || !sameSet([...meta.requiredIds], [...planned.requiredIds])) gateReasons.push('required-ids-mismatch');
      const missing = planned.requiredIds.filter((id) => !itemIds.has(id));
      if (missing.length > 0) gateReasons.push(`missing-required:${missing.join(',')}`);
      const extra = [...itemIds].filter((id) => !planned.requiredIds.includes(id));
      if (extra.length > 0) gateReasons.push(`extra-items:${extra.join(',')}`);
    }
  }
  if (gate === undefined) {
    // Canonical checklist supplied but no reviewer gate: deletion/forgery
    // above holds; a clean set is still only self-reported.
    if (gateReasons.length > 0) return ok({ verdict: 'hold', finalPass: false, holds: Object.freeze([]), warnings: Object.freeze([]), reasons: Object.freeze(gateReasons) });
    return ok({ verdict: 'self-reported', finalPass: false, count: items.length, warnings: Object.freeze([]), reasons: Object.freeze(['no-verified-gate']) });
  }
  if (gate && typeof gate === 'object' && !Array.isArray(gate)) {
    if (!Number.isSafeInteger(gate.pr) || gate.pr <= 0) gateReasons.push('invalid-gate-pr');
    if (typeof gate.commit !== 'string' || !FULL_SHA_RE.test(gate.commit)) gateReasons.push('invalid-gate-commit');
    if (!isId(gate.testId)) gateReasons.push('invalid-gate-test-id');
    const tr = gate.testResult;
    if (!tr || typeof tr !== 'object' || tr.status !== 'pass'
      || !Number.isSafeInteger(tr.passed) || !Number.isSafeInteger(tr.total)
      || tr.total <= 0 || tr.passed !== tr.total) gateReasons.push('test-result-not-pass');
    for (const item of items) {
      const ref = byId.get(item.id).evidenceRef;
      if (ref.pr !== gate.pr || ref.commit !== gate.commit || ref.testId !== gate.testId) {
        gateReasons.push(`evidence-ref-mismatch:${item.id}`);
      }
    }
    // Authority separation (AstraGPT re-review): approvals/testResult in
    // the input are CLAIMS. Records supplied inside the input are equally
    // self-reported -- forging claims + records together (even reusing one
    // commentId) must never yield finalPass. This layer checks internal
    // consistency only; final authority lives in evaluateFinalPass, which
    // accepts records solely from a deps-injected trusted lookup.
    if ('verifiedRecords' in gate) gateReasons.push('self-reported-verified-records');
    const approvals = Array.isArray(gate.approvals) ? gate.approvals : [];
    const claimBy = (names) => approvals.filter((a) => a && typeof a === 'object'
      && names.includes(a.reviewer) && a.decision === 'approve'
      && Number.isSafeInteger(a.commentId) && a.commentId > 0
      && a.pr === gate.pr && a.commit === gate.commit
      && a.catalogVersion === CATALOG_VERSION && a.testId === gate.testId);
    const dotClaims = claimBy(['DOT']);
    const gptClaims = claimBy(['GPT', 'ASTRA', 'ASTRAGPT']);
    if (dotClaims.length === 0) gateReasons.push('missing-dot-approval');
    if (gptClaims.length === 0) gateReasons.push('missing-gpt-approval');
    const claimIds = approvals.filter((a) => a && Number.isSafeInteger(a.commentId)).map((a) => a.commentId);
    if (new Set(claimIds).size !== claimIds.length) gateReasons.push('duplicate-approval-comment-id');
    if (tr && Number.isSafeInteger(tr.commentId) && claimIds.includes(tr.commentId)) {
      gateReasons.push('comment-id-reused-for-test-result');
    }
  }
  if (gateReasons.length > 0) return ok({ verdict: 'hold', finalPass: false, holds: Object.freeze([]), warnings: Object.freeze([]), reasons: Object.freeze(gateReasons) });
  return ok({ verdict: 'consistent', finalPass: false, authority: 'external-trust-layer', count: items.length, warnings: Object.freeze([]), reasons: Object.freeze(['final-authority-external']) });
}

// Final authority: separated from internal consistency. Records are
// accepted ONLY from deps.fetchVerifiedRecords, a trusted lookup injected
// by the caller (e.g. real GitHub API reads performed outside the engine).
// The engine never trusts records carried in the evaluated input, and a
// missing/throwing lookup fails closed. Whoever injects the lookup owns
// its trustworthiness -- that responsibility cannot live inside pure logic.
// AstraGPT review (2026-12-22): the lookup may be async (real GitHub
// reads are), and approval state is the LATEST record per reviewer group:
// a later opposition/revocation record blocks finalPass even when an
// earlier approval exists. Use evaluateFinalPassAsync for async lookups;
// the sync entry holds (never passes) if handed a thenable.
const OPPOSING_DECISIONS = new Set(['reject', 'revoke', 'revoked', 'hold', 'request-changes', 'oppose']);
function trustHold(reason) {
  return ok({ verdict: 'hold', finalPass: false, authority: 'external-trust-layer', holds: Object.freeze([]), warnings: Object.freeze([]), reasons: Object.freeze([reason]) });
}
function resolveTrustLookup(deps) {
  try {
    const d = deps && typeof deps === 'object' ? Object.getOwnPropertyDescriptor(deps, 'fetchVerifiedRecords') : undefined;
    const fn = d && 'value' in d ? d.value : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch { return undefined; }
}
function isThenable(v) {
  try {
    return !!v && (typeof v === 'object' || typeof v === 'function')
      && typeof Object.getOwnPropertyDescriptor(v, 'then')?.value === 'function';
  } catch { return false; }
}
function finalizeWithRecords(base, gate, raw) {
  const records = snapshot(raw);
  if (!Array.isArray(records) || records.length === 0) return trustHold('unverified-records');
  const ids = records.map((r) => (r && Number.isSafeInteger(r.commentId) ? r.commentId : -1));
  if (ids.includes(-1) || new Set(ids).size !== ids.length) return trustHold('duplicate-record-comment-id');
  const valid = (r) => r && typeof r === 'object' && !Array.isArray(r)
    && r.pr === gate.pr && r.commit === gate.commit && r.testId === gate.testId;
  // Latest-state rule: per reviewer group, the record with the greatest
  // commentId decides. A later reject/revoke/hold/request-changes (kind
  // 'approval' with opposing decision, or kind 'revocation') supersedes
  // any earlier approval; an approval after an opposition restores it.
  const groups = [['dot', ['DOT']], ['gpt', ['GPT', 'ASTRA', 'ASTRAGPT']]];
  for (const [label, names] of groups) {
    const relevant = records.filter((r) => valid(r) && names.includes(r.reviewer)
      && (r.kind === 'approval' || r.kind === 'revocation'));
    for (const r of relevant) {
      const known = r.kind === 'revocation' || r.decision === 'approve' || OPPOSING_DECISIONS.has(r.decision);
      if (!known) return trustHold(`unknown-approval-decision:${label}`);
      if (r.kind === 'approval' && r.catalogVersion !== CATALOG_VERSION && r.decision === 'approve') {
        return trustHold(`approval-version-mismatch:${label}`);
      }
    }
    if (relevant.length > 0) {
      const latest = relevant.reduce((a, b) => (b.commentId > a.commentId ? b : a));
      if (latest.kind === 'revocation' || OPPOSING_DECISIONS.has(latest.decision)) {
        return trustHold(`approval-revoked-or-opposed:${label}`);
      }
      // Final approval binds to the LATEST valid record per group: an
      // older claimed approval does not carry finalPass once a newer
      // approval record exists; the claim must name that latest record.
      const claims = Array.isArray(gate.approvals) ? gate.approvals : [];
      const bound = claims.some((a) => a && a.commentId === latest.commentId
        && a.reviewer === latest.reviewer && a.decision === 'approve');
      if (!bound) return trustHold(`approval-not-latest-valid:${label}`);
    }
  }
  const recorded = (a) => records.some((r) => valid(r) && r.kind === 'approval'
    && r.commentId === a.commentId && r.reviewer === a.reviewer
    && r.decision === 'approve' && r.catalogVersion === CATALOG_VERSION);
  const approvals = Array.isArray(gate.approvals) ? gate.approvals : [];
  const has = (names) => approvals.some((a) => a && names.includes(a.reviewer) && recorded(a));
  if (!has(['DOT'])) return trustHold('unverified-dot-approval');
  if (!has(['GPT', 'ASTRA', 'ASTRAGPT'])) return trustHold('unverified-gpt-approval');
  const tr = gate.testResult;
  // Latest-record rule for tests too (AstraGPT 2026-12-22): the newest
  // test record decides, and its status string alone is not enough --
  // total/passed counts must show a full pass (e.g. status 'pass' with
  // 1/2 passed blocks, even when an older record fully passed). Final
  // approval binds to that latest record: the claimed testResult must
  // name it exactly (commentId + counts), never an earlier record.
  const testRecords = records.filter((r) => valid(r) && r.kind === 'test-result');
  if (testRecords.length === 0) return trustHold('unverified-test-result');
  const latestTest = testRecords.reduce((a, b) => (b.commentId > a.commentId ? b : a));
  const fullPass = latestTest.status === 'pass'
    && Number.isSafeInteger(latestTest.passed) && Number.isSafeInteger(latestTest.total)
    && latestTest.total > 0 && latestTest.passed === latestTest.total;
  if (!fullPass) return trustHold('latest-test-result-not-full-pass');
  if (latestTest.commentId !== tr.commentId
    || latestTest.passed !== tr.passed || latestTest.total !== tr.total) {
    return trustHold('test-result-not-latest-valid');
  }
  return ok({ verdict: 'pass', finalPass: true, authority: 'external-trust-layer', count: base.count, warnings: Object.freeze([]), reasons: Object.freeze([]) });
}
function finalPassSetup(input, deps) {
  const base = evaluateChecklist(input);
  if (!base.ok || base.verdict !== 'consistent') return { early: base };
  const fetchRecords = resolveTrustLookup(deps);
  if (!fetchRecords) return { early: trustHold('no-trust-layer') };
  const snap = snapshot(input);
  const gate = snap.gate;
  const commonInput = snap.commonVerification !== undefined
    ? snap.commonVerification : { pr: gate.pr, commit: gate.commit };
  return { base, gate, fetchRecords, commonInput };
}
export function evaluateFinalPass(input, deps) {
  const ctx = finalPassSetup(input, deps);
  if (ctx.early) return ctx.early;
  let raw;
  try {
    raw = ctx.fetchRecords(Object.freeze({ pr: ctx.gate.pr, commit: ctx.gate.commit, testId: ctx.gate.testId, catalogVersion: CATALOG_VERSION }));
  } catch { return trustHold('trust-lookup-failed'); }
  if (isThenable(raw)) return trustHold('async-trust-lookup-use-async-entry');
  return requireCommonVerification(finalizeWithRecords(ctx.base, ctx.gate, raw), ctx, deps);
}
export async function evaluateFinalPassAsync(input, deps) {
  const ctx = finalPassSetup(input, deps);
  if (ctx.early) return ctx.early;
  let raw;
  try {
    raw = await ctx.fetchRecords(Object.freeze({ pr: ctx.gate.pr, commit: ctx.gate.commit, testId: ctx.gate.testId, catalogVersion: CATALOG_VERSION }));
  } catch { return trustHold('trust-lookup-failed'); }
  return requireCommonVerification(finalizeWithRecords(ctx.base, ctx.gate, raw), ctx, deps);
}
// Merge judgement must pass through the common verification engine
// (Astra 2026-12-22): a local pass alone never grants finalPass.
function requireCommonVerification(result, ctx, deps) {
  if (!result || result.finalPass !== true) return result;
  const verdict = evaluateFinalViaCommonVerification(ctx.commonInput, deps);
  if (!(verdict.ok === true && verdict.consistent === true
    && verdict.finalPass === true && verdict.mergeAllowed === true)) {
    return trustHold(verdict.reason === 'common-verification-missing'
      ? 'common-verification-required' : 'common-verification-not-pass');
  }
  return ok({ ...result, via: 'common-verification-v4.1.2' });
}

// Add a newly learned rule: structured, deduplicated, capped. Learning
// never overwrites existing knowledge silently.
export function planKnowledgeAdd(input) {
  const s = snapshot(input);
  if (s === undefined || s === null || typeof s !== 'object' || Array.isArray(s)) return fail('invalid-input');
  const { id, category, rule, example, check, appliesTo } = s;
  if (!isId(id)) return fail('invalid-id');
  if (KNOWLEDGE.some((e) => e.id === id)) return fail('duplicate-id', { id });
  if (!KNOWLEDGE_CATEGORIES.includes(category)) return fail('invalid-category');
  for (const [name, v] of [['rule', rule], ['example', example], ['check', check]]) {
    if (typeof v !== 'string' || v.length === 0 || v.length > LIMITS.textChars) return fail(`invalid-${name}`);
  }
  if (!Array.isArray(appliesTo) || appliesTo.length === 0 || appliesTo.length > 16) return fail('invalid-applies-to');
  for (const t of appliesTo) if (!isId(t)) return fail('invalid-tag');
  if (KNOWLEDGE.length >= LIMITS.entries) return fail('knowledge-full');
  return ok({
    entry: entry(id, category, rule, example, check, [...appliesTo]),
    note: 'proposal only; appending to KNOWLEDGE ships in a reviewed PR',
  });
}

// Self-audit of the knowledge base itself: unique ids, complete fields,
// every category non-empty, core distilled constants present.
export function auditKnowledge() {
  const ids = new Set();
  for (const e of KNOWLEDGE) {
    if (ids.has(e.id)) return fail('duplicate-id', { id: e.id });
    ids.add(e.id);
    if (!e.rule || !e.example || !e.check || e.appliesTo.length === 0) return fail('incomplete-entry', { id: e.id });
  }
  const mustHave = [
    'pay-exactly-once', 'silver-decimal-exact', 'save-cap-100k',
    'probability-sum-100', 'input-getter-never-runs', 'mobile-vram-cap',
    'spec-block-meta', 'spec-import-zero', 'spec-fail-closed',
    'process-merge-gate', 'fail-429-stop', 'fail-approval-no-retry',
  ];
  for (const id of mustHave) if (!ids.has(id)) return fail('missing-core-knowledge', { id });
  return ok({
    entries: KNOWLEDGE.length,
    categories: KNOWLEDGE_CATEGORIES,
    constants: Object.freeze({
      saveMaxChars: LIMITS.saveMaxChars,
      ledgerMaxEntries: LIMITS.ledgerMaxEntries,
      mobileLiteVramMb: LIMITS.mobileLiteVramMb,
      mobileVramMb: LIMITS.mobileVramMb,
      portraitWidthPx: LIMITS.portraitWidthPx,
    }),
  });
}

// Common verification adapter (Astra item 3): duplicate verification logic
// is replaced by delegation to the shared v4.1.2 common verification
// module (dark_muse_verification), injected via deps per import-0 spec.
// Same verification data must yield the same verdict in every consumer.
export const COMMON_VERIFICATION_ADAPTER = Object.freeze({
  contractId: 'dark-muse-common-verification',
  contractVersion: '4.1.2',
  moduleId: 'dark_muse_verification',
  entrypoints: Object.freeze(['evaluateCommonVerification', 'evaluateFinalApproval']),
  delegation: 'deps.verification',
  internalFinalPass: false,
});
function resolveCommonVerification(deps) {
  if (!deps || typeof deps !== 'object' || Array.isArray(deps)) return null;
  const d = Object.getOwnPropertyDescriptor(deps, 'verification');
  if (!d || !('value' in d)) return null; // getter never runs
  const v = d.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  // Injected module identity/version must match the adapter contract
  // exactly (Astra 2026-12-22): a different module or version is refused.
  const idD = Object.getOwnPropertyDescriptor(v, 'MODULE_ID');
  const verD = Object.getOwnPropertyDescriptor(v, 'MODULE_VERSION');
  if (!idD || !('value' in idD) || idD.value !== COMMON_VERIFICATION_ADAPTER.moduleId) return null;
  if (!verD || !('value' in verD) || verD.value !== COMMON_VERIFICATION_ADAPTER.contractVersion) return null;
  const out = {};
  for (const k of ['evaluateCommonVerification', 'evaluateFinalApproval']) {
    const fd = Object.getOwnPropertyDescriptor(v, k);
    if (!fd || !('value' in fd) || typeof fd.value !== 'function') return null;
    out[k] = fd.value;
  }
  return out;
}
function normalizeCommonVerdict(raw, finalAuthority) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const s = {};
  for (const k of ['ok', 'consistent', 'finalPass', 'mergeAllowed', 'reason', 'reasons', 'contract', 'contractVersion']) {
    const d = Object.getOwnPropertyDescriptor(raw, k);
    if (d && !('value' in d)) return null;
    s[k] = d ? d.value : undefined;
  }
  if (typeof s.ok !== 'boolean') return null;
  if (s.contract !== COMMON_VERIFICATION_ADAPTER.contractId) return null;
  if (s.contractVersion !== COMMON_VERIFICATION_ADAPTER.contractVersion) return null;
  // Contradictory verdicts are malformed, never honoured (Astra
  // 2026-12-22): ok:false / consistent:false with finalPass or
  // mergeAllowed true, or consistent without ok, is refused outright.
  if ((s.finalPass === true || s.mergeAllowed === true) && !(s.ok === true && s.consistent === true)) return null;
  if (s.ok === false && s.consistent === true) return null;
  // Final authority only when every required condition holds together.
  const allPass = s.ok === true && s.consistent === true
    && s.finalPass === true && s.mergeAllowed === true;
  return Object.freeze({
    ok: s.ok,
    consistent: s.consistent === true,
    // Internal delegation never grants final authority by itself.
    finalPass: finalAuthority === true && allPass,
    mergeAllowed: finalAuthority === true && allPass,
    reason: typeof s.reason === 'string' ? s.reason : undefined,
    reasons: Array.isArray(s.reasons) ? Object.freeze([...s.reasons]) : Object.freeze([]),
    contract: COMMON_VERIFICATION_ADAPTER.contractId,
    contractVersion: COMMON_VERIFICATION_ADAPTER.contractVersion,
    via: 'common-verification-v4.1.2',
  });
}
export function evaluateViaCommonVerification(input, deps) {
  const v = resolveCommonVerification(deps);
  if (!v) return Object.freeze({ ok: false, reason: 'common-verification-missing', consistent: false, finalPass: false, mergeAllowed: false });
  let raw;
  try { raw = v.evaluateCommonVerification(input); } catch { return Object.freeze({ ok: false, reason: 'common-verification-failed', consistent: false, finalPass: false, mergeAllowed: false }); }
  const verdict = normalizeCommonVerdict(raw, false);
  if (!verdict) return Object.freeze({ ok: false, reason: 'common-verification-malformed-verdict', consistent: false, finalPass: false, mergeAllowed: false });
  return verdict;
}
export function evaluateFinalViaCommonVerification(input, deps) {
  const v = resolveCommonVerification(deps);
  if (!v) return Object.freeze({ ok: false, reason: 'common-verification-missing', consistent: false, finalPass: false, mergeAllowed: false });
  let raw;
  try { raw = v.evaluateFinalApproval(input, deps); } catch { return Object.freeze({ ok: false, reason: 'common-verification-failed', consistent: false, finalPass: false, mergeAllowed: false }); }
  const verdict = normalizeCommonVerdict(raw, true);
  if (!verdict) return Object.freeze({ ok: false, reason: 'common-verification-malformed-verdict', consistent: false, finalPass: false, mergeAllowed: false });
  return verdict;
}
