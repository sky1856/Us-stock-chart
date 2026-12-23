// Dark Muse Engine v2.9.5 — standalone runner layer (v49 naming per
// DarkChoco integration spec). Lets CHOCO run the engine in his own
// environment with plain Node: instruction file/text in, generated
// block + QA + audit report files out, zero external dependencies, no
// Muse approval card in the loop. Pure logic, no DOM, no Math.random,
// import 0: file IO stays with the caller's thin Node entry shim, this
// module only plans/parses/generates/audits deterministically.
// Auto-merge and approval bypass are explicitly out of scope: merging
// still needs DOT (+AstraGPT) explicit approval.
// v2.9.5 (Node 20 ESM): generated .js module+QA ship with scoped
// package.json ({"type":"module"}) in src/rpg and qa, so the fresh
// --out tree runs on Node 20 without ESM syntax detection. The repo
// itself carries the same two scoped files; no root/medieval-guild
// package.json (that scope would also cover CJS vendor files).
export const ENGINE_VERSION = '2.9.5';
export const MODULE_ID = 'dark_muse_standalone_runner';
export const MODULE_VERSION = ENGINE_VERSION;
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa', integration: 'not-verified', device: 'not-verified' });
export const LIMITS = Object.freeze({
  instructionChars: 20000, argvMax: 32, stringMax: 256, findingsMax: 128,
  auditRoundsMax: 3, reportCharsMax: 100000,
});
export const PIPELINE_STAGES = Object.freeze([
  'parse-instruction', 'blueprint', 'generate-code-qa', 'self-audit', 'write-report',
]);
export const SAFETY_RULES = Object.freeze({
  autoMerge: false, approvalBypass: false, mainGameEdit: false,
  outputOverwrite: false, holdWritesFiles: false, dryRunWritesFiles: false,
  mergeGate: 'DOT+AstraGPT explicit approval required',
  externalDeps: 0, deterministic: true,
});

const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_RE = /^[a-z][a-z0-9_]{0,63}$/;
const fail = (reason, extra = {}) => Object.freeze({ ok: false, reason, payout: 0, ...extra });
const ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });

function snapshot(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return typeof value === 'string' && value.length > LIMITS.instructionChars ? undefined : value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : undefined;
  }
  if (typeof value !== 'object' || depth > 16 || seen.has(value)) return undefined;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > 4096) return undefined;
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) return undefined;
        const s = snapshot(d.value, depth + 1, seen);
        if (s === undefined && d.value !== undefined) return undefined;
        out.push(s);
      }
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) {
      if (BAD_KEYS.has(key)) return undefined;
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) return undefined;
      const s = snapshot(d.value, depth + 1, seen);
      if (s === undefined && d.value !== undefined) return undefined;
      out[key] = s;
    }
    return out;
  } catch { return undefined; }
}

const isSafeRelPath = (p) => typeof p === 'string' && p.length > 0 && p.length <= LIMITS.stringMax
  && !p.startsWith('/') && !p.includes('\\') && !/^[A-Za-z]:/.test(p)
  && p.split('/').every((seg) => seg !== '..' && seg !== '');

// CLI contract for CHOCO's Node entry shim:
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --instruction <file> --out <dir>
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --text "<instruction>" --out <dir> [--dry-run]
export function parseCliArgs(argvInput) {
  const argv = snapshot(argvInput);
  if (!Array.isArray(argv) || argv.length === 0 || argv.length > LIMITS.argvMax) return fail('argv-invalid');
  let instructionFile = null; let instructionText = null; let outDir = null; let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (typeof a !== 'string') return fail('argv-invalid');
    if (a === '--dry-run') { dryRun = true; continue; }
    if (a === '--instruction' || a === '--text' || a === '--out') {
      const v = argv[i + 1];
      if (typeof v !== 'string' || v.length === 0 || v.length > LIMITS.instructionChars) return fail('argv-value-missing', { flag: a });
      if (a === '--instruction') instructionFile = v;
      else if (a === '--text') instructionText = v;
      else outDir = v;
      i += 1; continue;
    }
    return fail('argv-unknown-flag', { flag: a.slice(0, 64) });
  }
  if ((instructionFile === null) === (instructionText === null)) return fail('instruction-source-exactly-one');
  if (instructionFile !== null && !isSafeRelPath(instructionFile)) return fail('instruction-path-unsafe');
  if (outDir !== null) outDir = outDir.replace(/\/+$/, '');
  if (outDir === null || outDir === '.' || !isSafeRelPath(outDir)) return fail('out-dir-unsafe');
  return ok({ instructionFile, instructionText, outDir, dryRun, writesFiles: !dryRun });
}

// Deterministic instruction parsing: block id, kind, forbidden flags.
export function parseInstruction(textInput) {
  const text = snapshot(textInput);
  if (typeof text !== 'string' || text.trim().length === 0) return fail('instruction-empty');
  const idMatch = text.match(/block[:\s]+([a-z][a-z0-9_]{0,63})/i) || text.match(/블록[:\s]*([a-z][a-z0-9_]{0,63})/i);
  const blockId = idMatch ? idMatch[1].toLowerCase() : null;
  if (!blockId || !ID_RE.test(blockId)) return fail('block-id-not-found');
  const kind = /lifecycle|init|dispose|렌더|render/i.test(text) ? 'lifecycle' : 'pure';
  const touchesMain = /index\.html|dungeon3d\.js|town_v45\.js|본편\s*수정/.test(text);
  const wantsMerge = /머지해|merge\s+it|바로\s*반영/.test(text);
  return ok({
    blockId, kind,
    requiresApproval: touchesMain || wantsMerge,
    approvalReasons: Object.freeze([
      ...(touchesMain ? ['main-game-edit'] : []),
      ...(wantsMerge ? ['merge-request'] : []),
    ]),
  });
}

export function buildBlueprint(parsedInput) {
  const p = snapshot(parsedInput);
  if (!p || p.ok !== true || !ID_RE.test(p.blockId || '')) return fail('parsed-invalid');
  if (p.requiresApproval) return fail('approval-required', { approvalReasons: p.approvalReasons || [] });
  const base = `${p.blockId}_v49`;
  return ok({
    blockId: p.blockId, kind: p.kind === 'lifecycle' ? 'lifecycle' : 'pure',
    modulePath: `medieval-guild/src/rpg/${base}.js`,
    qaPath: `medieval-guild/qa/test_${base}.js`,
    reportPath: 'dark_muse_run_report.json',
    deps: Object.freeze([]),
  });
}

// Deterministic code+QA generation (template, escaped ids only).
export function generateArtifacts(blueprintInput) {
  const b = snapshot(blueprintInput);
  if (!b || b.ok !== true || !ID_RE.test(b.blockId || '')) return fail('blueprint-invalid');
  const id = b.blockId; const kind = b.kind === 'lifecycle' ? 'lifecycle' : 'pure';
  const lifecycle = kind === 'lifecycle'
    ? `\nexport function createBlock(deps = {}) {\n  let disposed = false;\n  return Object.freeze({\n    init() { return disposed ? fail('disposed') : ok(); },\n    update() { return disposed ? fail('disposed') : ok(); },\n    dispose() { disposed = true; return ok(); },\n  });\n}\n` : '';
  const code = `// Generated by Dark Muse Engine v${ENGINE_VERSION} standalone runner.\n// SKELETON ONLY: instructed game rules are NOT implemented yet.\nexport const IMPLEMENTATION_STATUS = 'skeleton-not-implemented';\nexport const MODULE_ID = '${id}';\nexport const MODULE_VERSION = '49.0.0';\nexport const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: '${kind}', deps: Object.freeze([]) });\nconst fail = (reason) => Object.freeze({ ok: false, reason, payout: 0 });\nconst ok = (extra = {}) => Object.freeze({ ok: true, payout: 0, ...extra });\nexport function plan(input) {\n  if (!input || typeof input !== 'object') return fail('input-invalid');\n  return fail('skeleton-not-implemented');\n}\n${lifecycle}`;
  const qa = `import assert from 'node:assert';\nimport { BLOCK_META, plan } from '../src/rpg/${id}_v49.js';\nassert.equal(BLOCK_META.id, '${id}');\nassert.equal(plan(null).ok, false);\nassert.equal(plan({}).ok, false);\nassert.equal(plan({}).reason, 'skeleton-not-implemented');\nconsole.log('PASS ${id}');\n`;
  const esmPackageJson = '{\n  "type": "module"\n}\n';
  return ok({
    files: Object.freeze([
      Object.freeze({ path: b.modulePath, content: code }),
      Object.freeze({ path: b.qaPath, content: qa }),
      Object.freeze({ path: 'medieval-guild/src/rpg/package.json', content: esmPackageJson }),
      Object.freeze({ path: 'medieval-guild/qa/package.json', content: esmPackageJson }),
    ]),
  });
}

// Self-audit of generated sources against the DarkChoco contract.
export function auditSources(filesInput) {
  const files = snapshot(filesInput);
  if (!Array.isArray(files) || files.length === 0) return fail('files-invalid');
  const findings = [];
  for (const f of files) {
    if (!f || typeof f.path !== 'string' || typeof f.content !== 'string') return fail('file-invalid');
    const src = f.content;
    if (f.path === 'package.json' || f.path.endsWith('/package.json')) {
      let parsed = null;
      try { parsed = JSON.parse(src); } catch { parsed = null; }
      if (!parsed || parsed.type !== 'module') findings.push({ check: 'package-type', path: f.path });
      if (findings.length > LIMITS.findingsMax) return fail('findings-overflow');
      continue;
    }
    const isQa = f.path.includes('/qa/');
    if (!isQa && !src.includes('BLOCK_META')) findings.push({ check: 'block-meta', path: f.path });
    if (/Math\.random\s*\(/.test(src)) findings.push({ check: 'math-random', path: f.path });
    if (!isQa && /^\s*import\s/m.test(src)) findings.push({ check: 'hidden-import', path: f.path });
    if (/throw\s+new/.test(src)) findings.push({ check: 'throw-convention', path: f.path });
    if (findings.length > LIMITS.findingsMax) return fail('findings-overflow');
  }
  return ok({ findings: Object.freeze(findings.map((x) => Object.freeze(x))), passed: findings.length === 0 });
}

export function buildRunReport(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object') return fail('report-input-invalid');
  const report = {
    engine: 'dark-muse', engineVersion: ENGINE_VERSION,
    status: s.status === 'ok' ? 'ok' : 'hold',
    blockId: typeof s.blockId === 'string' ? s.blockId : null,
    files: Array.isArray(s.files) ? s.files.filter((x) => typeof x === 'string') : [],
    findings: Array.isArray(s.findings) ? s.findings : [],
    reason: typeof s.reason === 'string' ? s.reason : null,
    mergeAllowed: false, mergeGate: SAFETY_RULES.mergeGate,
    implementation: 'skeleton', rulesImplemented: false,
    successMeaning: 'skeleton-generated-only',
    verification: VERIFICATION_LEVELS,
  };
  const json = JSON.stringify(report, null, 2);
  if (json.length > LIMITS.reportCharsMax) return fail('report-too-large');
  return ok({ report: Object.freeze(report), json });
}

// One-shot pipeline plan: parse -> blueprint -> generate -> audit -> report.
// Any failure yields a fail-closed hold report, never a partial success.
export function runStandalone(input) {
  const s = snapshot(input);
  if (!s || typeof s !== 'object') return fail('input-invalid');
  const parsed = parseInstruction(s.instructionText);
  if (!parsed.ok) {
    const r = buildRunReport({ status: 'hold', reason: parsed.reason });
    return ok({ status: 'hold', stage: 'parse-instruction', reason: parsed.reason, reportJson: r.ok ? r.json : null, files: Object.freeze([]) });
  }
  const blueprint = buildBlueprint(parsed);
  if (!blueprint.ok) {
    const r = buildRunReport({ status: 'hold', blockId: parsed.blockId, reason: blueprint.reason });
    return ok({ status: 'hold', stage: 'blueprint', reason: blueprint.reason, approvalReasons: blueprint.approvalReasons || Object.freeze([]), reportJson: r.ok ? r.json : null, files: Object.freeze([]) });
  }
  const generated = generateArtifacts(blueprint);
  if (!generated.ok) return fail('generate-failed');
  const audit = auditSources(generated.files);
  if (!audit.ok || !audit.passed) {
    const r = buildRunReport({ status: 'hold', blockId: parsed.blockId, reason: 'self-audit-findings', findings: audit.ok ? audit.findings : [] });
    return ok({ status: 'hold', stage: 'self-audit', findings: audit.ok ? audit.findings : Object.freeze([]), reportJson: r.ok ? r.json : null, files: Object.freeze([]) });
  }
  const r = buildRunReport({ status: 'ok', blockId: parsed.blockId, files: generated.files.map((f) => f.path), findings: [] });
  if (!r.ok) return fail('report-failed');
  return ok({
    status: 'ok', stage: 'write-report', blockId: parsed.blockId, kind: parsed.kind,
    files: generated.files, reportPath: blueprint.reportPath, reportJson: r.json,
    nextStep: 'CHOCO uploads with his own tools; merge only after DOT+AstraGPT explicit approval',
  });
}

export const CHOCO_RUN_GUIDE = Object.freeze({
  title: 'Dark Muse Engine v2.9.5 standalone runner — CHOCO guide',
  requirements: Object.freeze(['Node 20+', 'no npm install (zero external dependencies)', 'scoped package.json type:module in src/rpg and qa (no ESM syntax-detection reliance)']),
  commands: Object.freeze([
    'node medieval-guild/tools/dark_muse_runner_v49.mjs --instruction instruction.txt --out out-job1',
    'node medieval-guild/tools/dark_muse_runner_v49.mjs --text "block: my_block pure logic" --out out-job1',
    'node medieval-guild/tools/dark_muse_runner_v49.mjs --text "block: my_block" --out out-job1 --dry-run',
    'node out-job1/medieval-guild/qa/test_my_block_v49.js',
  ]),
  outputs: Object.freeze([
    'medieval-guild/src/rpg/<block>_v49.js',
    'medieval-guild/qa/test_<block>_v49.js',
    'medieval-guild/src/rpg/package.json + medieval-guild/qa/package.json ({"type":"module"}, Node 20 ESM)',
    'dark_muse_run_report.json (success only; hold/dry-run print to stdout and write nothing)',
  ]),
  rules: Object.freeze([
    'status hold = do not upload; fix instruction or request approval',
    'main-game edits and merges always need approval; no auto-merge',
    'deterministic: same instruction -> same files',
    'generated plan is a skeleton: instructed rules are not implemented (rulesImplemented:false)',
    '--dry-run writes nothing and only prints the report',
    '--out must be a new per-job directory: an existing file/dir/symlink is rejected, never overwritten',
    '--out parent must already exist as a real directory (no symlink path components)',
    'files are staged privately and published by one rename; a failed run leaves previous results untouched',
    'status ok means skeleton generation succeeded only (rulesImplemented:false)',
    'generated QA runs as-is on Node 20: node out-job1/medieval-guild/qa/test_my_block_v49.js (scoped package.json included; do not add a root or medieval-guild package.json)',
  ]),
});
