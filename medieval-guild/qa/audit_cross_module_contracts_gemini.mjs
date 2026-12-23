#!/usr/bin/env node
// audit_cross_module_contracts_gemini.mjs
// Read-only cross-module integrity audit harness for medieval-guild/ (src/rpg/, src/dungeon/, src/).
// Zero external dependencies, zero Math.random, zero writes to scanned files.
//
// 감사 도구 한계(명시):
//   - 이 도구는 ES 모듈 정적 import/동적 import 리터럴/Math.random/모듈 ID/브리지 ID를
//     렉서 수준(문자열·주석·정규식·템플릿 텍스트 마스킹)으로 검사하는 휴리스틱이다.
//   - 템플릿 리터럴 `...${expr}...`의 보간 표현식 expr은 executable 코드로 별도 스캔한다
//     (안의 문자열/주석/정규식은 그 안에서 다시 마스킹). 중첩 템플릿도 재귀 처리한다.
//   - 정적 분석이 불가능한 동적 표현식(변수 인자 import(spec), 템플릿 내 런타임 보간 등)은
//     codeMask에서 보이지 않으므로 import-dynamic-unknown warning으로 표시하고 수동 검수를 요구한다.
//   - eval / new Function / computed property로 숨긴 import·난수 사용은 탐지하지 못한다.
//   - 통과는 안전 인증이 아니라 미검출(unresolved)이며, 런타임/배선/기기 검증을 의미하지 않는다.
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

function isRegexStart(prev, lastWord) {
  if (lastWord && ['return', 'case', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'else', 'do', 'yield', 'await'].includes(lastWord)) {
    return true;
  }
  return prev === '' || '([{:;,=!?&|+-*%^~<>'.includes(prev);
}

// 문자열·템플릿·정규식·주석을 코드 토큰과 구분해 같은 길이의 마스크 두 개를 만든다.
//   noComments: 주석만 공백 처리(문자열 값 추출용, 인덱스/줄번호 보존)
//   codeMask  : 주석 + 문자열 + 템플릿 리터럴 텍스트 + 정규식 리터럴을 공백 처리(구조/키워드 탐지용)
// 템플릿 리터럴 안의 `${...}` 보간 표현식은 executable 코드이므로 codeMask에서 살리고
// 그 안의 문자열/주석/정규식/중첩 템플릿만 다시 마스킹한다(DOT #573 2차 반례).
// 따라서 생성기 템플릿 '텍스트' 안의 import 문장은 오탐되지 않지만,
// `${import('./missing.js')}` / `${Math.random()}` 같은 보간 내부 코드는 검출된다.
function buildMasks(src) {
  const n = src.length;
  const noComments = src.split('');
  const codeMask = src.split('');
  const blank = (arr, from, to) => {
    for (let k = from; k < to && k < n; k += 1) {
      const c = arr[k];
      if (c !== '\n' && c !== '\r') arr[k] = ' ';
    }
  };

  // 템플릿 리터럴 하나를 처리한다(pos = 여는 backtick). 텍스트는 codeMask에서 공백,
  // ${...} 보간식은 scanCode로 재귀 스캔해 실행 코드 토큰을 유지한다. 닫는 backtick 다음 인덱스 반환.
  function scanTemplate(pos) {
    blank(codeMask, pos, pos + 1);
    let i = pos + 1;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { blank(codeMask, i, i + 2); i += 2; continue; }
      if (c === '`') { blank(codeMask, i, i + 1); return i + 1; }
      if (c === '$' && src[i + 1] === '{') {
        blank(codeMask, i, i + 2);
        i += 2;
        const close = scanCode(i, true);
        if (close < n) { blank(codeMask, close, close + 1); i = close + 1; } else { i = close; }
        continue;
      }
      blank(codeMask, i, i + 1);
      i += 1;
    }
    return i;
  }

  // stopAtCloseBrace=true면 중첩 깊이 0의 '}'에서 멈춰 그 인덱스를 반환한다(보간식 종료).
  function scanCode(from, stopAtCloseBrace) {
    let i = from;
    let prev = '';
    let lastWord = '';
    let braceDepth = 0;
    while (i < n) {
      const ch = src[i];
      if (stopAtCloseBrace && ch === '}' && braceDepth === 0) return i;
      if (ch === '/' && src[i + 1] === '/') {
        const start = i;
        while (i < n && src[i] !== '\n') i += 1;
        blank(noComments, start, i);
        blank(codeMask, start, i);
        continue;
      }
      if (ch === '/' && src[i + 1] === '*') {
        const start = i;
        i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
        i = Math.min(n, i + 2);
        blank(noComments, start, i);
        blank(codeMask, start, i);
        continue;
      }
      if (ch === '\'' || ch === '"') {
        const q = ch;
        const start = i;
        i += 1;
        while (i < n) {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === q) { i += 1; break; }
          if (src[i] === '\n') break;
          i += 1;
        }
        blank(codeMask, start, i);
        prev = q; lastWord = '';
        continue;
      }
      if (ch === '`') {
        i = scanTemplate(i);
        prev = '`'; lastWord = '';
        continue;
      }
      if (ch === '/' && isRegexStart(prev, lastWord)) {
        const start = i;
        i += 1;
        let inClass = false;
        while (i < n) {
          const c = src[i];
          if (c === '\\') { i += 2; continue; }
          if (c === '[') inClass = true;
          else if (c === ']') inClass = false;
          else if (c === '/' && !inClass) { i += 1; break; }
          else if (c === '\n') break;
          i += 1;
        }
        while (i < n && /[a-z]/i.test(src[i])) i += 1;
        blank(codeMask, start, i);
        prev = ')'; lastWord = '';
        continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        let j = i;
        while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j += 1;
        lastWord = src.slice(i, j);
        prev = 'a';
        i = j;
        continue;
      }
      if (/\s/.test(ch)) { i += 1; continue; }
      if (stopAtCloseBrace) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}') braceDepth -= 1;
      }
      prev = ch; lastWord = ''; i += 1;
    }
    return i;
  }

  scanCode(0, false);
  return { noComments: noComments.join(''), codeMask: codeMask.join('') };
}

function lineOf(str, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (str.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function readQuotedLiteral(src, pos) {
  const q = src[pos];
  let i = pos + 1;
  let out = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      const nx = src[i + 1];
      out += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx === undefined ? '' : nx;
      i += 2;
      continue;
    }
    if (c === q) return { value: out, end: i + 1 };
    if (c === '\n') return null;
    out += c;
    i += 1;
  }
  return null;
}

function readStaticTemplate(src, pos) {
  let i = pos + 1;
  let out = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      const nx = src[i + 1];
      out += nx === undefined ? '' : nx;
      i += 2;
      continue;
    }
    if (c === '$' && src[i + 1] === '{') return null; // 동적 템플릿은 리터럴 경로가 아니다
    if (c === '`') return { value: out, end: i + 1 };
    out += c;
    i += 1;
  }
  return null;
}

function checkImportSpec(spec, file, line, root, importCount, push) {
  if (spec === 'three' || spec.startsWith('three/') || spec.startsWith('node:')) return;
  importCount.checked += 1;
  if (spec.startsWith('/')) {
    importCount.escape += 1;
    push('error', 'import-absolute', file, line, `absolute import path forbidden: ${spec}`);
    return;
  }
  if (!spec.startsWith('./') && !spec.startsWith('../')) {
    importCount.escape += 1;
    push('error', 'import-non-relative', file, line, `non-relative import forbidden: ${spec}`);
    return;
  }
  const resolved = path.resolve(path.dirname(file), spec);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    importCount.escape += 1;
    push('error', 'import-outside-root', file, line, `import escapes medieval-guild/: ${spec}`);
    return;
  }
  if (!fs.existsSync(resolved)) {
    importCount.broken += 1;
    push('error', 'import-broken', file, line, `missing import target: ${spec}`);
  }
}

function scanImports(file, noComments, codeMask, root, importCount, push) {
  const n = codeMask.length;
  let m;
  // 1a. 정적 import / export ... from (실제 코드 토큰에서만)
  const kwRe = /\b(?:import|export)\b/g;
  while ((m = kwRe.exec(codeMask)) !== null) {
    const idx = m.index;
    const kw = m[0];
    if (idx > 0 && codeMask[idx - 1] === '.') continue;
    let p = idx + kw.length;
    while (p < n && /\s/.test(codeMask[p])) p += 1;
    if (codeMask[p] === '(' || codeMask[p] === '.') continue; // 동적 import / import.meta는 별도
    const head = noComments.slice(idx, idx + 4000);
    let spec = null;
    if (kw === 'import') {
      const st = /^import\s+(?:[^;'"`]*?\sfrom\s+)?(['"])([^'"\n]+)\1/.exec(head);
      if (st) spec = st[2];
    } else {
      const st = /^export\s+[^;'"`]*?\sfrom\s+(['"])([^'"\n]+)\1/.exec(head);
      if (st) spec = st[2];
    }
    if (spec !== null) checkImportSpec(spec, file, lineOf(noComments, idx), root, importCount, push);
  }
  // 1b. 리터럴 동적 import('...') / import(`...`) (동적 템플릿 ${}는 제외)
  const dynRe = /\bimport\s*\(/g;
  while ((m = dynRe.exec(codeMask)) !== null) {
    const idx = m.index;
    if (idx > 0 && codeMask[idx - 1] === '.') continue;
    let p = idx + m[0].length;
    while (p < n && /\s/.test(noComments[p])) p += 1;
    const ch = noComments[p];
    let spec = null;
    if (ch === '\'' || ch === '"') {
      const lit = readQuotedLiteral(noComments, p);
      if (!lit) continue;
      let q = lit.end;
      while (q < n && /\s/.test(noComments[q])) q += 1;
      if (noComments[q] !== ')' && noComments[q] !== ',') continue;
      spec = lit.value;
    } else if (ch === '`') {
      const tpl = readStaticTemplate(noComments, p);
      if (!tpl) {
        push('warn', 'import-dynamic-unknown', file, lineOf(noComments, idx), 'dynamic import template expression is not statically analyzable (manual review required)');
        continue;
      }
      let q = tpl.end;
      while (q < n && /\s/.test(noComments[q])) q += 1;
      if (noComments[q] !== ')' && noComments[q] !== ',') continue;
      spec = tpl.value;
    } else {
      // 변수/표현식 인자는 정적 경로를 확정할 수 없다 → 명시적 unknown warning.
      push('warn', 'import-dynamic-unknown', file, lineOf(noComments, idx), 'dynamic import argument is not statically analyzable (manual review required)');
      continue;
    }
    checkImportSpec(spec, file, lineOf(noComments, idx), root, importCount, push);
  }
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
    const { noComments: clean, codeMask } = buildMasks(raw);
    const codeLines = codeMask.split(/\r?\n/);
    const base = path.basename(file);

    // 1. Imports / re-exports (정적 + 리터럴 동적 import, 실제 코드 토큰만)
    let m;
    scanImports(file, clean, codeMask, root, importCount, push);

    // 2. Math.random( (문자열/주석 제외한 코드 토큰만 검사)
    if (!RANDOM_ALLOW.has(base)) {
      codeLines.forEach((txt, idx) => {
        if (/Math\.random\s*\(/.test(txt)) {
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
  //    (BRIDGE_ID 정의가 0건이어도 literal bridgeId 참조는 누락으로 검출한다 — DOT #573)
  for (const ref of bridgeRefs) {
    if (!bridgeDefs.has(ref.value)) {
      const detail = bridgeDefs.size === 0
        ? 'no exported BRIDGE_ID definition exists'
        : `does not match any exported BRIDGE_ID (${[...bridgeDefs.keys()].join(', ')})`;
      push('error', 'bridge-id-mismatch', ref.file, ref.line,
        `bridgeId "${ref.value}" ${detail}`);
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

    // DOT #573 실반례 회귀: literal dynamic import / BRIDGE_ID 정의 0건 참조 누락 / 템플릿 생성기 오탐 제거
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-audit-v573-'));
    try {
      const rpg2 = path.join(tmp2, 'src', 'rpg');
      fs.mkdirSync(rpg2, { recursive: true });
      fs.writeFileSync(path.join(rpg2, 'ref_only.js'),
        "export const ENTRY = { bridgeId: 'missing' };\n");
      fs.writeFileSync(path.join(rpg2, 'dyn_bad.js'),
        "export async function load() { return import('./missing.js'); }\n");
      fs.writeFileSync(path.join(rpg2, 'dyn_ok_target.js'), 'export const ok = 1;\n');
      fs.writeFileSync(path.join(rpg2, 'dyn_ok.js'),
        "export async function load() { return import('./dyn_ok_target.js'); }\n");
      ok('DOT #573: detects literal bridgeId ref even when zero BRIDGE_ID definitions exist', () => {
        const r = auditRoot(tmp2);
        assert.equal(r.ok, false);
        assert.equal(r.counts.bridgeDefs, 0);
        assert.ok(r.findings.some((f) => f.rule === 'bridge-id-mismatch' && f.message.includes('missing')));
      });
      ok('DOT #573: detects literal dynamic import of missing file and accepts existing target', () => {
        const r = auditRoot(tmp2);
        assert.ok(r.findings.some((f) => f.rule === 'import-broken' && f.message.includes('./missing.js')));
        assert.equal(r.findings.some((f) => f.file && f.message.includes('dyn_ok_target.js')), false);
        assert.ok(r.imports.checked >= 2);
      });

      // 템플릿 생성기(block_factory_generator_v49.js 스타일)와 문자열 속 import 문장은 오탐 아님
      fs.unlinkSync(path.join(rpg2, 'dyn_bad.js'));
      fs.writeFileSync(path.join(rpg2, 'ref_only.js'),
        "export const ENTRY = { bridgeId: 'act1_to_act2_departure' };\n");
      fs.writeFileSync(path.join(rpg2, 'bridge_def.js'),
        "export const BRIDGE_ID = 'act1_to_act2_departure';\n");
      fs.writeFileSync(path.join(rpg2, 'gen_v49.js'),
        "export function catalogQa(bp) {\n" +
        "  return `import assert from 'node:assert/strict';\n" +
        "import { CATALOG } from '../src/rpg/${bp.fileBase}.js';\n" +
        "const s = \"import './not_a_real_import.js'\";\n" +
        "export const dyn = () => import(`../src/rpg/${bp.fileBase}.js`);`;\n" +
        "}\n");
      ok('DOT #573: template-literal generated imports and quoted strings are not false positives', () => {
        const r = auditRoot(tmp2);
        assert.equal(r.ok, true, JSON.stringify(r.findings));
        assert.equal(r.findings.some((f) => f.file === 'src/rpg/gen_v49.js'), false);
      });
      fs.writeFileSync(path.join(rpg2, 'real_bad_static.js'),
        "import { x } from './missing_static.js';\nexport const y = x;\n");
      ok('DOT #573: genuine static import in real code is still detected (no blanket ignore)', () => {
        const r = auditRoot(tmp2);
        assert.equal(r.ok, false);
        assert.ok(r.findings.some((f) => f.rule === 'import-broken' && f.message.includes('./missing_static.js')));
      });
    } finally {
      fs.rmSync(tmp2, { recursive: true, force: true });
    }

    // DOT #573 2차 반례: 템플릿 리터럴 ${...} 보간 내부 executable 코드 스캔 + unknown warning
    const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-audit-v573-2nd-'));
    try {
      const rpg3 = path.join(tmp3, 'src', 'rpg');
      fs.mkdirSync(rpg3, { recursive: true });
      fs.writeFileSync(path.join(rpg3, 'interp_import.js'),
        "export const x = `${import('./missing_interp.js')}`;\n");
      fs.writeFileSync(path.join(rpg3, 'interp_rand.js'),
        "export const y = `${Math.random()}`;\n");
      ok('DOT #573 2nd: template interpolation expressions are scanned as executable code', () => {
        const r = auditRoot(tmp3);
        assert.equal(r.ok, false);
        assert.ok(r.findings.some((f) => f.rule === 'import-broken' && f.message.includes('./missing_interp.js')));
        assert.ok(r.findings.some((f) => f.rule === 'determinism-math-random' && f.file === 'src/rpg/interp_rand.js'));
      });
      fs.unlinkSync(path.join(rpg3, 'interp_import.js'));
      fs.unlinkSync(path.join(rpg3, 'interp_rand.js'));
      fs.writeFileSync(path.join(rpg3, 'nested.js'),
        'export const t = (v) => `${`inner ${v}`}`;\n' +
        "export const txt = `Math.random() and import('./fake.js') are text`;\n" +
        'export const dyn = (spec) => import(spec);\n');
      ok('DOT #573 2nd: template text is not code, nested interpolation runs, non-literal dynamic import warns', () => {
        const r = auditRoot(tmp3);
        assert.equal(r.ok, true, JSON.stringify(r.findings));
        assert.equal(r.findings.some((f) => f.rule === 'determinism-math-random'), false);
        assert.equal(r.findings.some((f) => f.rule === 'import-broken'), false);
        assert.ok(r.findings.some((f) => f.rule === 'import-dynamic-unknown' && f.severity === 'warn'));
      });
    } finally {
      fs.rmSync(tmp3, { recursive: true, force: true });
    }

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
