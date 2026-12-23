#!/usr/bin/env node
// audit_cross_module_contracts_gemini.mjs
// Read-only cross-module integrity audit harness for medieval-guild/ (src/rpg/, src/dungeon/, src/).
// Zero external dependencies, zero Math.random, zero writes to scanned files.
//
// Usage:
//   node medieval-guild/qa/audit_cross_module_contracts_gemini.mjs [--root <medieval-guild-path>] [--json] [--strict]
//   node medieval-guild/qa/audit_cross_module_contracts_gemini.mjs --selftest
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');
const RANDOM_ALLOW = new Set(['rng.js', 'world3d.js', 'audio.js']);

function listCodeFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isFile() && /\.(js|mjs)$/.test(ent.name)) out.push(full);
  }
  return out.sort();
}

function stripCommentsAndBlank(src) {
  // Simple state-agnostic removal sufficient for static export/import/constant checks.
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}


function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

export function auditRoot(rootDir) {
  const root = path.resolve(rootDir);
  const srcDir = path.join(root, 'src');
  const files = [
    ...listCodeFiles(srcDir),
    ...listCodeFiles(path.join(srcDir, 'rpg')),
    ...listCodeFiles(path.join(srcDir, 'dungeon')),
  ];

  const findings = [];
  const push = (severity, rule, file, line, message) => {
    findings.push({
      severity,
      rule,
      file: path.relative(root, file).replaceAll('\\', '/'),
      line,
      message,
    });
  };

  const moduleIds = new Map();       // id -> [{file, line}]
  const blockMetaIds = new Map();    // id -> [{file, line}]
  const bridgeDefs = new Map();      // BRIDGE_ID value -> [{file, line}]
  const bridgeRefs = [];             // {value, file, line}
  const zoneDefs = { toZone: [], arrivalZone: [] };
  const questRefs = { activates: [], firstStages: [] };
  const npcIds = new Map();          // npcId -> {file, line}
  const importCount = { checked: 0, broken: 0, escape: 0 };

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    const clean = stripCommentsAndBlank(raw);
    const lines = raw.split(/\r?\n/);
    const base = path.basename(file);

    // 1. Imports / re-exports
    const impRe = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    let m;
    while ((m = impRe.exec(clean)) !== null) {
      const spec = m[1];
      if (spec === 'three' || spec.startsWith('three/') || spec.startsWith('node:')) continue;
      importCount.checked += 1;
      const line = clean.slice(0, m.index).split(/\r?\n/).length;
      if (spec.startsWith('/')) {
        importCount.escape += 1;
        push('error', 'import-absolute', file, line, `absolute import path forbidden: ${spec}`);
        continue;
      }
      if (!spec.startsWith('./') && !spec.startsWith('../')) {
        importCount.escape += 1;
        push('error', 'import-non-relative', file, line, `non-relative import forbidden: ${spec}`);
        continue;
      }
      const resolved = path.resolve(path.dirname(file), spec);
      if (!resolved.startsWith(root + path.sep) && resolved !== root) {
        importCount.escape += 1;
        push('error', 'import-outside-root', file, line, `import escapes medieval-guild/: ${spec}`);
        continue;
      }
      if (!fs.existsSync(resolved)) {
        importCount.broken += 1;
        push('error', 'import-broken', file, line, `missing import target: ${spec}`);
      }
    }

    // 2. Math.random(
    if (!RANDOM_ALLOW.has(base)) {
      lines.forEach((txt, idx) => {
        if (/Math\.random\s*\(/.test(txt) && !txt.trim().startsWith('//')) {
          push('error', 'determinism-math-random', file, idx + 1, 'Math.random() usage forbidden in pure/engine modules');
        }
      });
    }

    // 3. MODULE_ID / BLOCK_META.id
    let modId = null;
    const modMatch = clean.match(/export\s+const\s+MODULE_ID\s*=\s*['"]([^'"]+)['"]/);
    if (modMatch) {
      modId = modMatch[1].trim();
      const line = clean.slice(0, modMatch.index).split(/\r?\n/).length;
      if (!modId) {
        push('error', 'module-id-blank', file, line, 'MODULE_ID must not be blank');
      } else {
        if (!moduleIds.has(modId)) moduleIds.set(modId, []);
        moduleIds.get(modId).push({ file: path.relative(root, file).replaceAll('\\', '/'), line });
      }
    }

    const bmMatch = clean.match(/export\s+const\s+BLOCK_META\s*=\s*(?:Object\.freeze\s*\(\s*)?\{([\s\S]*?)\}/);
    if (bmMatch) {
      const bmBody = bmMatch[1];
      const bmLine = clean.slice(0, bmMatch.index).split(/\r?\n/).length;
      const idInBm = bmBody.match(/\bid\s*:\s*['"]([^'"]+)['"]/);
      const idIsVar = /\bid\s*:\s*MODULE_ID\b/.test(bmBody);
      if (idInBm) {
        const bId = idInBm[1].trim();
        if (!bId) {
          push('error', 'block-meta-id-blank', file, bmLine, 'BLOCK_META.id must not be blank');
        } else {
          if (!blockMetaIds.has(bId)) blockMetaIds.set(bId, []);
          blockMetaIds.get(bId).push({ file: path.relative(root, file).replaceAll('\\', '/'), line: bmLine });
          if (modId && bId !== modId) {
            push('error', 'block-meta-id-mismatch', file, bmLine, `BLOCK_META.id (${bId}) !== MODULE_ID (${modId})`);
          }
        }
      } else if (idIsVar && modId) {
        if (!blockMetaIds.has(modId)) blockMetaIds.set(modId, []);
        blockMetaIds.get(modId).push({ file: path.relative(root, file).replaceAll('\\', '/'), line: bmLine });
      }
    }

    // 4. BRIDGE_ID definition & bridgeId literal references
    const bDefRe = /export\s+const\s+BRIDGE_ID\s*=\s*['"]([^'"]*)['"]/g;
    while ((m = bDefRe.exec(clean)) !== null) {
      const val = m[1];
      const line = clean.slice(0, m.index).split(/\r?\n/).length;
      if (!val.trim()) {
        push('error', 'bridge-id-blank', file, line, 'BRIDGE_ID must not be blank');
      } else {
        if (!bridgeDefs.has(val)) bridgeDefs.set(val, []);
        bridgeDefs.get(val).push({ file: path.relative(root, file).replaceAll('\\', '/'), line });
      }
    }

    const bRefRe = /\bbridgeId\s*:\s*['"]([^'"]*)['"]/g;
    while ((m = bRefRe.exec(clean)) !== null) {
      const val = m[1];
      const line = clean.slice(0, m.index).split(/\r?\n/).length;
      if (!val.trim()) {
        push('error', 'bridge-id-ref-blank', file, line, 'bridgeId reference must not be blank');
      } else {
        bridgeRefs.push({ value: val, file, line });
      }
    }

    // 4b. Cross-act zone / quest / NPC ID collection (DOT #557 mapping candidates)
    const tz = clean.match(/export\s+const\s+TO_ZONE_ID\s*=\s*['"]([^'"]+)['"]/);
    if (tz) zoneDefs.toZone.push({ value: tz[1], file, line: clean.slice(0, tz.index).split(/\r?\n/).length });
    const az = clean.match(/\barrivalZoneId\s*:\s*['"]([^'"]+)['"]/);
    if (az) zoneDefs.arrivalZone.push({ value: az[1], file, line: clean.slice(0, az.index).split(/\r?\n/).length });
    const aq = clean.match(/export\s+const\s+ARRIVAL_QUEST_ID\s*=\s*['"]([^'"]+)['"]/);
    if (aq) questRefs.activates.push({ value: aq[1], file, line: clean.slice(0, aq.index).split(/\r?\n/).length });
    const fsRe = /REQUIRED_STAGE_IDS\s*=\s*(?:Object\.freeze\s*\(\s*)?\[\s*['"]([^'"]+)['"]/g;
    while ((m = fsRe.exec(clean)) !== null) {
      questRefs.firstStages.push({ value: m[1], file, line: clean.slice(0, m.index).split(/\r?\n/).length });
    }
    const npcRe = /\b(?:CAPTAIN_NPC_ID\s*=|id\s*:)\s*['"](captain_[a-z0-9_]+)['"]/g;
    while ((m = npcRe.exec(clean)) !== null) {
      if (!npcIds.has(m[1])) npcIds.set(m[1], { file, line: clean.slice(0, m.index).split(/\r?\n/).length });
    }

  }


  // 5. Duplicate MODULE_ID / BLOCK_META.id
  for (const [id, locs] of moduleIds) {
    if (locs.length > 1) {
      push('error', 'duplicate-module-id', path.join(root, locs[0].file), locs[0].line,
        `duplicate MODULE_ID "${id}" in: ${locs.map((l) => l.file).join(', ')}`);
    }
  }
  for (const [id, locs] of blockMetaIds) {
    if (locs.length > 1) {
      push('warn', 'duplicate-block-meta-id', path.join(root, locs[0].file), locs[0].line,
        `duplicate BLOCK_META.id "${id}" in: ${locs.map((l) => l.file).join(', ')}`);
    }
  }

  // 6. Cross-check bridgeId references against defined BRIDGE_ID values
  if (bridgeDefs.size > 0) {
    for (const ref of bridgeRefs) {
      if (!bridgeDefs.has(ref.value)) {
        push('error', 'bridge-id-mismatch', ref.file, ref.line,
          `bridgeId "${ref.value}" does not match any exported BRIDGE_ID (${[...bridgeDefs.keys()].join(', ')})`);
      }
    }
  }


  // 7. DOT #557 cross-act mapping checks (warn-level, non-blocking unless --strict)
  for (const tz of zoneDefs.toZone) {
    for (const az of zoneDefs.arrivalZone) {
      if (tz.value !== az.value) {
        push('warn', 'act-zone-mapping-mismatch', az.file, az.line,
          `TO_ZONE_ID "${tz.value}" !== arrivalZoneId "${az.value}" (explicit parent/sub zone mapping needed)`);
      }
    }
  }
  for (const aq of questRefs.activates) {
    for (const st of questRefs.firstStages) {
      if (aq.value !== st.value) {
        push('warn', 'act-quest-stage-mapping-mismatch', st.file, st.line,
          `ARRIVAL_QUEST_ID "${aq.value}" !== first stage "${st.value}" (explicit quest/stage mapping needed)`);
      }
    }
  }
  const npcList = [...npcIds.keys()].sort();
  for (let i = 0; i < npcList.length; i += 1) {
    for (let j = i + 1; j < npcList.length; j += 1) {
      if (levenshtein(npcList[i], npcList[j]) <= 1) {
        const loc = npcIds.get(npcList[j]);
        push('warn', 'npc-id-near-duplicate', loc.file, loc.line,
          `near-duplicate NPC id "${npcList[i]}" vs "${npcList[j]}" (alias/typo/distinct NPC check needed)`);
      }
    }
  }

  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warn');
  return {
    root: root.replaceAll('\\', '/'),
    scannedFiles: files.length,
    imports: importCount,
    counts: {
      moduleIds: moduleIds.size,
      blockMetaIds: blockMetaIds.size,
      bridgeDefs: bridgeDefs.size,
      bridgeRefs: bridgeRefs.length,
      errors: errors.length,
      warnings: warnings.length,
    },
    ok: errors.length === 0,
    findings,
  };
}

function runSelfTest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-audit-'));
  let passed = 0;
  const ok = (name, fn) => { fn(); passed += 1; console.log(`PASS [${passed}] ${name}`); };
  try {
    const rpg = path.join(tmp, 'src', 'rpg');
    const dungeon = path.join(tmp, 'src', 'dungeon');
    fs.mkdirSync(rpg, { recursive: true });
    fs.mkdirSync(dungeon, { recursive: true });

    // Clean baseline
    fs.writeFileSync(path.join(rpg, 'bridge.js'),
      "export const MODULE_ID = 'bridge_a';\nexport const BLOCK_META = Object.freeze({ id: MODULE_ID, version: '1.0.0', deps: [] });\nexport const BRIDGE_ID = 'act1_to_act2_departure';\n");
    fs.writeFileSync(path.join(rpg, 'harbor.js'),
      "import { BRIDGE_ID } from './bridge.js';\nexport const HARBOR_ENTRY = { bridgeId: 'act1_to_act2_departure' };\nexport { BRIDGE_ID };\n");
    ok('Clean fixture passes with 0 errors and 0 warnings', () => {
      const r = auditRoot(tmp);
      assert.equal(r.ok, true);
      assert.equal(r.counts.errors, 0);
      assert.equal(r.counts.warnings, 0);
    });

    // Broken import + outside import
    fs.writeFileSync(path.join(dungeon, 'bad_imp.mjs'),
      "import { x } from './does_not_exist.js';\nimport { y } from '../../../outside.js';\n");
    ok('Detects broken relative import and outside-root import', () => {
      const r = auditRoot(tmp);
      assert.equal(r.ok, false);
      assert.ok(r.findings.some((f) => f.rule === 'import-broken'));
      assert.ok(r.findings.some((f) => f.rule === 'import-outside-root'));
    });

    // bridgeId mismatch + blank bridgeId
    fs.writeFileSync(path.join(rpg, 'bad_bridge.js'),
      "export const ENTRY = { bridgeId: 'act1_to_act2_bridge_v44' };\nexport const EMPTY = { bridgeId: '   ' };\n");
    ok('Detects mismatched and blank bridgeId references', () => {
      const r = auditRoot(tmp);
      assert.ok(r.findings.some((f) => f.rule === 'bridge-id-mismatch' && f.message.includes('act1_to_act2_bridge_v44')));
      assert.ok(r.findings.some((f) => f.rule === 'bridge-id-ref-blank'));
    });

    // Duplicate MODULE_ID & BLOCK_META mismatch
    fs.writeFileSync(path.join(rpg, 'dup_id.js'),
      "export const MODULE_ID = 'bridge_a';\nexport const BLOCK_META = Object.freeze({ id: 'wrong_id' });\n");
    ok('Detects duplicate MODULE_ID and BLOCK_META.id mismatch', () => {
      const r = auditRoot(tmp);
      assert.ok(r.findings.some((f) => f.rule === 'duplicate-module-id'));
      assert.ok(r.findings.some((f) => f.rule === 'block-meta-id-mismatch'));
    });

    // Math.random violation vs allowed rng.js
    fs.writeFileSync(path.join(rpg, 'rng.js'), 'export const r = () => Math.random();\n');
    fs.writeFileSync(path.join(rpg, 'bad_rng.js'), 'export const r = () => Math.random();\n');
    ok('Flags Math.random() in non-allowlisted file only', () => {
      const r = auditRoot(tmp);
      const randFindings = r.findings.filter((f) => f.rule === 'determinism-math-random');
      assert.equal(randFindings.length, 1);
      assert.equal(randFindings[0].file, 'src/rpg/bad_rng.js');
    });

    // Non-relative & absolute import
    fs.writeFileSync(path.join(dungeon, 'bad_pkg.mjs'),
      "import foo from 'lodash';\nimport bar from '/etc/passwd';\n");
    ok('Flags non-relative package import and absolute path import', () => {
      const r = auditRoot(tmp);
      assert.ok(r.findings.some((f) => f.rule === 'import-non-relative'));
      assert.ok(r.findings.some((f) => f.rule === 'import-absolute'));
    });

    // Clean check after removing bad files + local downloaded medieval-guild check
    for (const f of [
      path.join(dungeon, 'bad_imp.mjs'),
      path.join(rpg, 'bad_bridge.js'),
      path.join(rpg, 'dup_id.js'),
      path.join(rpg, 'bad_rng.js'),
      path.join(dungeon, 'bad_pkg.mjs'),
    ]) fs.unlinkSync(f);
    ok('Restored clean fixture returns ok=true again', () => {
      const r = auditRoot(tmp);
      assert.equal(r.ok, true);
      assert.equal(r.counts.errors, 0);
    });

    // DOT #557 mapping candidates (warn-level)
    fs.writeFileSync(path.join(rpg, 'map_a.js'),
      "export const TO_ZONE_ID = 'act2_harbor';\nexport const ARRIVAL_QUEST_ID = 'harbor_arrival';\nexport const CAPTAIN_NPC_ID = 'captain_sella';\n");
    fs.writeFileSync(path.join(rpg, 'map_b.js'),
      "export const HARBOR = { arrivalZoneId: 'harbor_arrival' };\nexport const REQUIRED_STAGE_IDS = Object.freeze(['h1_arrival_seal']);\nexport const NPC = { id: 'captain_sela' };\n");
    ok('Flags DOT #557 zone/quest/near-duplicate NPC mapping warnings', () => {
      const r = auditRoot(tmp);
      assert.equal(r.ok, true);
      assert.ok(r.findings.some((f) => f.rule === 'act-zone-mapping-mismatch'));
      assert.ok(r.findings.some((f) => f.rule === 'act-quest-stage-mapping-mismatch'));
      assert.ok(r.findings.some((f) => f.rule === 'npc-id-near-duplicate'));
    });

    console.log(`\nSELFTEST PASSED: ${passed}/${passed}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  if (args.includes('--selftest')) {
    runSelfTest();
    process.exit(0);
  }
  const jsonMode = args.includes('--json');
  const strict = args.includes('--strict');
  const rootIdx = args.indexOf('--root');
  const targetRoot = rootIdx >= 0 && args[rootIdx + 1] ? args[rootIdx + 1] : DEFAULT_ROOT;
  const report = auditRoot(targetRoot);
  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`AUDIT ${report.ok ? 'OK' : 'FAIL'} — files=${report.scannedFiles}, errors=${report.counts.errors}, warnings=${report.counts.warnings}, bridgeDefs=${report.counts.bridgeDefs}, bridgeRefs=${report.counts.bridgeRefs}`);
    for (const f of report.findings) {
      console.log(`  [${f.severity.toUpperCase()}] ${f.rule} @ ${f.file}:${f.line} — ${f.message}`);
    }
  }
  if (!report.ok || (strict && report.counts.warnings > 0)) process.exit(1);
}
