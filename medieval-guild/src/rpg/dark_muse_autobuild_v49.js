// Dark Muse Engine v2.8.1 — autonomous build layer (v49 naming per
// DarkChoco integration spec). Goal (user directive 2026-12-22): the engine
// itself turns CHOCO's assignment text into a build plan, without Muse in
// the loop for each step: instruction parsing (block name, files, rules,
// prohibitions), blueprint generation (block-factory template selection +
// parameters), code+QA generation planning, a self-review loop
// (audit -> fix proposal -> re-audit, bounded iterations), and an approval
// gate. The gate is explicit: big decisions, main-game edits, and merges
// escalate to human/DOT approval; approval-card bypass and automatic merge
// are forbidden, always. Auto-executable scope is only new-file block
// generation + QA + audit proposals. Pure logic, no DOM, no Math.random,
// import 0 (deps injected): merging changes no game behavior until staged
// wiring. Every output is a plan object; executing writes stays with the
// caller under the existing approval rules.
export const ENGINE_VERSION = '2.8.1';
export const MODULE_ID = 'dark_muse_autobuild';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  textChars: 20000, items: 256, elements: 4096, loopMax: 5, historyMax: 1000,
});
export const AUTO_SCOPE = Object.freeze([
  'parse-instruction', 'generate-blueprint', 'plan-code-qa', 'self-audit',
  'propose-fix', 'record-history',
]);
export const APPROVAL_REQUIRED = Object.freeze([
  'merge', 'edit-main-game', 'delete-save-data', 'remove-feature',
  'spend-money', 'publish', 'change-economy-rules', 'external-send',
  'bypass-approval-card',
]);
// Common severity/audit spec shared with #473 autoreview (DOT 7917824607):
// blocker/major block, minor/info do not; legacy error/high map to
// blocker/major. An unregistered severity never auto-passes: it holds.
export const SEVERITIES = Object.freeze(['blocker', 'major', 'minor', 'info']);
export const LEGACY_SEVERITY = Object.freeze({ error: 'blocker', high: 'major', warn: 'minor', low: 'info' });
export const TEMPLATES = Object.freeze(['catalog', 'reward', 'assembly', 'pure-logic', 'lifecycle']);
const STOP_WORDS = Object.freeze(['중단', '빼', '그만해도 되겠다', 'stop', 'halt']);

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,255}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

// Descriptor-only snapshot: throwing getters never execute; sparse arrays,
// prototype keys, non-finite/huge numbers rejected.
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
      seen.delete(value);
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
    seen.delete(value);
    return Object.freeze(out);
  } catch { return undefined; }
}
const snapInput = (input) => {
  const s = snapshot(input);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
};
const isId = (v) => typeof v === 'string' && ID_RE.test(v);
const fnv = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
};

// 1. Instruction parsing: CHOCO assignment text -> structured spec.
// Deterministic extraction only; anything ambiguous is flagged, not guessed.
export function parseInstruction(input) {
  const s = snapInput(input);
  if (!s || typeof s.text !== 'string' || !s.text.trim() || s.text.length > LIMITS.textChars) {
    return fail('invalid-instruction');
  }
  const text = s.text;
  const stopped = STOP_WORDS.some((w) => text.includes(w));
  const files = [...new Set((text.match(/[\w./-]+\.(?:js|md|html|json)/g) || [])
    .map((f) => f.replace(/^\.\//, ''))
    .filter((f) => !f.includes('..') && f.length <= 256))].slice(0, LIMITS.items);
  const blockMatch = text.match(/\b([A-Z]{2,4}\d{1,2})\b/) || text.match(/블록\s*[:：]?\s*([\w-]+)/);
  const rules = [];
  if (/순수|pure/i.test(text)) rules.push('pure');
  if (/lifecycle|dispose/i.test(text)) rules.push('lifecycle-dispose');
  if (/결정론|deterministic|Math\.random\s*금지/.test(text)) rules.push('deterministic');
  if (/fail-closed|실패\s*시\s*거부/.test(text)) rules.push('fail-closed');
  if (/import\s*0|직접\s*import\s*금지/.test(text)) rules.push('import-0');
  const prohibitions = [];
  if (/본편\s*(수정\s*)?금지|기존\s*파일\s*수정\s*금지/.test(text)) prohibitions.push('no-main-edit');
  if (/머지\s*금지|merge\s*금지/i.test(text)) prohibitions.push('no-merge');
  if (/삭제\s*금지/.test(text)) prohibitions.push('no-delete');
  const wantsMerge = /머지해|merge해|본체에\s*반영/.test(text) && !prohibitions.includes('no-merge');
  const wantsMainEdit = /(index\.html|dungeon3d\.js|town_v45\.js).{0,20}(수정|고쳐)/.test(text);
  return ok({
    block: blockMatch ? blockMatch[1] : null,
    files: Object.freeze(files),
    rules: Object.freeze(rules),
    prohibitions: Object.freeze(prohibitions),
    stopped,
    needsApproval: Object.freeze([
      ...(wantsMerge ? ['merge'] : []),
      ...(wantsMainEdit ? ['edit-main-game'] : []),
    ]),
    fingerprint: fnv(text),
    ambiguous: !blockMatch && files.length === 0,
  });
}

// 2. Blueprint generation: parsed spec -> block-factory template + params.
export function planBlueprint(input) {
  const s = snapInput(input);
  if (!s || !s.spec || typeof s.spec !== 'object') return fail('invalid-spec');
  const spec = s.spec;
  if (spec.stopped) return fail('stopped', { escalate: 'stop-directive' });
  if (spec.ambiguous) return fail('ambiguous-instruction', { escalate: 'clarify' });
  const text = typeof s.hint === 'string' ? s.hint : '';
  let template = 'pure-logic';
  if (/보상|reward|은화|지급/.test(text)) template = 'reward';
  else if (/카탈로그|catalog|목록|상점/.test(text)) template = 'catalog';
  else if (/조립|assembly|파이프라인/.test(text)) template = 'assembly';
  else if ((spec.rules || []).includes('lifecycle-dispose')) template = 'lifecycle';
  const blockId = isId(spec.block || '') ? spec.block.toLowerCase() : `block_${spec.fingerprint || 'unknown'}`;
  const named = (spec.files || []).filter((f) => !f.includes('qa/'));
  if (named.length > 0 && !named.some((f) => f.startsWith('medieval-guild/src/rpg/') || f.startsWith('medieval-guild/src/dungeon/'))) {
    return fail('path-out-of-scope', { escalate: 'edit-main-game', srcFile: named[0] });
  }
  const srcFile = (spec.files || []).find((f) => f.includes('src/')) || `medieval-guild/src/rpg/${blockId}_v49.js`;
  const qaFile = (spec.files || []).find((f) => f.includes('qa/')) || `medieval-guild/qa/test_${blockId}_v49.js`;
  if (!srcFile.startsWith('medieval-guild/src/rpg/') && !srcFile.startsWith('medieval-guild/src/dungeon/')) {
    return fail('path-out-of-scope', { escalate: 'edit-main-game', srcFile });
  }
  return ok({
    template,
    blockId,
    files: Object.freeze([srcFile, qaFile]),
    params: Object.freeze({
      kind: template === 'lifecycle' ? 'lifecycle' : 'pure',
      importZero: true, failClosed: true, deterministic: true,
      duplicatePaidZero: template === 'reward',
      decimalSilverExact: template === 'reward',
    }),
    autoExecutable: true,
  });
}

// 3. Code+QA generation plan (plan only; writing stays approval-gated).
export function planGeneration(input) {
  const s = snapInput(input);
  if (!s || !s.blueprint || !TEMPLATES.includes(s.blueprint.template)) return fail('invalid-blueprint');
  const bp = s.blueprint;
  return ok({
    steps: Object.freeze([
      Object.freeze({ step: 'lock', auto: false, note: 'PR #1 [LOCK] comment is a write: approval card required' }),
      Object.freeze({ step: 'generate-module', auto: true, file: bp.files[0] }),
      Object.freeze({ step: 'generate-qa', auto: true, file: bp.files[1] }),
      Object.freeze({ step: 'run-qa', auto: true }),
      Object.freeze({ step: 'self-audit', auto: true }),
      Object.freeze({ step: 'open-pr', auto: false, note: 'branch/push/PR are writes: approval card required, no bypass' }),
      Object.freeze({ step: 'request-review', auto: false, note: 'DOT review before any merge' }),
      Object.freeze({ step: 'merge', auto: false, note: 'never automatic: explicit DOT/human approval only' }),
    ]),
    template: bp.template,
  });
}

// 4. Self-review loop: audit findings -> fix proposals -> re-audit, bounded.
// deps.audit(source) injected (v1.1.0 contract); missing audit = fail-closed,
// empty findings without a completed audit never counts as pass.
export function planSelfReview(input, deps) {
  const s = snapInput(input);
  if (!s || !Array.isArray(s.rounds) || s.rounds.length > LIMITS.loopMax) return fail('invalid-rounds');
  const audit = deps && typeof deps.audit === 'function' ? deps.audit : null;
  if (!audit) return fail('audit-deps-missing', { status: 'hold-audit-unconfirmed' });
  const history = [];
  for (let i = 0; i < s.rounds.length; i++) {
    const round = s.rounds[i];
    if (!round || typeof round.source !== 'string') return fail('invalid-round-source');
    let result;
    try { result = audit(round.source); } catch { return fail('audit-failed', { round: i }); }
    if (!result || result.completed !== true || !Array.isArray(result.findings)) {
      return fail('audit-unconfirmed', { round: i, status: 'hold-audit-unconfirmed' });
    }
    const graded = result.findings.map((f) => (f && typeof f === 'object'
      ? (SEVERITIES.includes(f.severity) ? f.severity : LEGACY_SEVERITY[f.severity] || null) : null));
    if (graded.includes(null)) {
      return fail('unknown-severity', { round: i, status: 'hold-unknown-severity', next: 'human-review' });
    }
    const blocking = result.findings.filter((f, j) => graded[j] === 'blocker' || graded[j] === 'major');
    history.push(Object.freeze({ round: i, findings: result.findings.length, blocking: blocking.length }));
    if (blocking.length === 0) {
      return ok({ status: 'clean', roundsUsed: i + 1, history: Object.freeze(history), next: 'request-dot-review' });
    }
    if (i === s.rounds.length - 1 || i === LIMITS.loopMax - 1) {
      return ok({
        status: 'escalate', roundsUsed: i + 1, history: Object.freeze(history),
        next: 'human-review', reason: 'blocking-findings-remain',
        fixProposals: Object.freeze(blocking.map((f) => Object.freeze({
          check: typeof f.check === 'string' ? f.check : 'unknown',
          suggestion: typeof f.suggestion === 'string' ? f.suggestion : 'manual fix required',
        }))),
      });
    }
  }
  return ok({ status: 'continue', history: Object.freeze(history), next: 'apply-fix-proposals' });
}

// 5. Approval gate: classify an intended action. Auto scope is narrow;
// merges/main edits/big decisions always escalate. Bypass never allowed.
export function approvalGate(input) {
  const s = snapInput(input);
  if (!s || typeof s.action !== 'string') return fail('invalid-action');
  if (s.action === 'bypass-approval-card' || s.action === 'auto-merge') {
    return ok({ decision: 'forbidden', action: s.action, reason: 'approval bypass and automatic merge are never allowed' });
  }
  if (AUTO_SCOPE.includes(s.action)) return ok({ decision: 'auto', action: s.action });
  if (APPROVAL_REQUIRED.includes(s.action)) {
    return ok({ decision: 'needs-approval', action: s.action, approver: s.action === 'merge' ? 'dot-explicit' : 'human' });
  }
  return ok({ decision: 'needs-approval', action: s.action, approver: 'human', reason: 'unknown action defaults to approval' });
}

// 6. Execution history: idempotent append by instruction fingerprint.
export function recordRun(input) {
  const s = snapInput(input);
  if (!s || !isId(s.fingerprint || '') || !Array.isArray(s.history) || s.history.length > LIMITS.historyMax) {
    return fail('invalid-history');
  }
  const seen = s.history.some((h) => h && h.fingerprint === s.fingerprint && h.status === s.status);
  if (seen) return ok({ appended: false, duplicate: true, history: s.history });
  const entry = Object.freeze({
    fingerprint: s.fingerprint,
    status: typeof s.status === 'string' ? s.status.slice(0, 64) : 'unknown',
    block: isId(s.block || '') ? s.block : null,
  });
  const next = [...s.history, entry].slice(-LIMITS.historyMax);
  return ok({ appended: true, duplicate: false, history: Object.freeze(next) });
}

// Full autonomous cycle plan: parse -> blueprint -> generation -> gate.
// Stops/escalates instead of guessing; never plans a merge as auto.
export function planAutobuildCycle(input) {
  const parsed = parseInstruction(input);
  if (!parsed.ok) return parsed;
  if (parsed.stopped) return ok({ status: 'stopped', parsed, next: 'halt-immediately' });
  if (parsed.needsApproval.length > 0) {
    return ok({ status: 'escalate', parsed, next: 'request-approval', actions: parsed.needsApproval });
  }
  const blueprint = planBlueprint({ spec: parsed, hint: snapInput(input)?.text || '' });
  if (!blueprint.ok) return ok({ status: 'escalate', parsed, next: blueprint.escalate || 'clarify', reason: blueprint.reason });
  const generation = planGeneration({ blueprint });
  return ok({
    status: 'planned', parsed, blueprint, generation,
    autoSteps: Object.freeze(generation.steps.filter((st) => st.auto).map((st) => st.step)),
    gatedSteps: Object.freeze(generation.steps.filter((st) => !st.auto).map((st) => st.step)),
    merge: 'never-automatic',
  });
}
