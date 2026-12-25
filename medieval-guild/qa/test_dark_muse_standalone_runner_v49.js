import assert from 'node:assert';
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BLOCK_META, CHOCO_RUN_GUIDE, ENGINE_VERSION, PIPELINE_STAGES, SAFETY_RULES,
  auditSources, buildBlueprint, buildRunReport, generateArtifacts,
  parseCliArgs, parseInstruction, runStandalone,
} from '../src/rpg/dark_muse_standalone_runner_v49.js';

let n = 0; const t = (name, fn) => { fn(); n += 1; console.log(`ok ${n} ${name}`); };

t('meta', () => {
  assert.equal(ENGINE_VERSION, '2.9.5');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(SAFETY_RULES.autoMerge, false);
  assert.equal(SAFETY_RULES.outputOverwrite, false);
  assert.equal(SAFETY_RULES.holdWritesFiles, false);
  assert.equal(SAFETY_RULES.approvalBypass, false);
  assert.equal(PIPELINE_STAGES.length, 5);
});
t('cli file mode', () => {
  const r = parseCliArgs(['--instruction', 'instruction.txt', '--out', 'out']);
  assert.equal(r.ok, true); assert.equal(r.writesFiles, true);
});
t('cli text dry-run', () => {
  const r = parseCliArgs(['--text', 'block: my_block', '--out', 'out', '--dry-run']);
  assert.equal(r.ok, true); assert.equal(r.writesFiles, false);
});
t('cli rejects both sources', () => {
  assert.equal(parseCliArgs(['--instruction', 'a.txt', '--text', 'x', '--out', 'out']).ok, false);
});
t('cli rejects path escape', () => {
  assert.equal(parseCliArgs(['--instruction', '../secret.txt', '--out', 'out']).ok, false);
  assert.equal(parseCliArgs(['--text', 'block: a', '--out', '/tmp/x']).ok, false);
  assert.equal(parseCliArgs(['--text', 'block: a', '--out', 'C:\\x']).ok, false);
});
t('cli rejects unknown flag', () => {
  assert.equal(parseCliArgs(['--merge', '--out', 'out']).ok, false);
});
t('parse pure block', () => {
  const r = parseInstruction('block: reward_ledger pure logic please');
  assert.equal(r.ok, true); assert.equal(r.kind, 'pure'); assert.equal(r.requiresApproval, false);
});
t('parse lifecycle block', () => {
  const r = parseInstruction('블록: town_render lifecycle init dispose');
  assert.equal(r.ok, true); assert.equal(r.kind, 'lifecycle');
});
t('parse main edit needs approval', () => {
  const r = parseInstruction('block: x1 edit index.html');
  assert.equal(r.requiresApproval, true);
});
t('parse empty fails closed', () => {
  assert.equal(parseInstruction('').ok, false);
  assert.equal(parseInstruction(null).ok, false);
  assert.equal(parseInstruction('no id here').ok, false);
});
t('blueprint paths', () => {
  const b = buildBlueprint(parseInstruction('block: reward_ledger'));
  assert.equal(b.modulePath, 'medieval-guild/src/rpg/reward_ledger_v49.js');
  assert.equal(b.qaPath, 'medieval-guild/qa/test_reward_ledger_v49.js');
});
t('blueprint blocks approval', () => {
  assert.equal(buildBlueprint(parseInstruction('block: x1 머지해')).ok, false);
});
t('generate deterministic', () => {
  const b = buildBlueprint(parseInstruction('block: reward_ledger'));
  const a1 = generateArtifacts(b); const a2 = generateArtifacts(b);
  assert.equal(a1.files[0].content, a2.files[0].content);
  assert.ok(a1.files[0].content.includes('BLOCK_META'));
  assert.ok(!/Math\.random/.test(a1.files[0].content));
});
t('generate lifecycle dispose', () => {
  const b = buildBlueprint(parseInstruction('block: town_render lifecycle'));
  const a = generateArtifacts(b);
  assert.ok(a.files[0].content.includes('dispose'));
});
t('audit catches violations', () => {
  const r = auditSources([{ path: 'medieval-guild/src/rpg/bad_v49.js', content: 'import x from "y"; Math.random(); throw new Error();' }]);
  assert.equal(r.passed, false); assert.ok(r.findings.length >= 3);
});
t('audit passes generated', () => {
  const b = buildBlueprint(parseInstruction('block: reward_ledger'));
  const a = generateArtifacts(b);
  assert.equal(auditSources(a.files).passed, true);
});
t('generated tree ships scoped package.json for Node 20 ESM', () => {
  const b = buildBlueprint(parseInstruction('block: reward_ledger'));
  const a = generateArtifacts(b);
  assert.deepEqual(a.files.map((f) => f.path), [
    'medieval-guild/src/rpg/reward_ledger_v49.js',
    'medieval-guild/qa/test_reward_ledger_v49.js',
    'medieval-guild/src/rpg/package.json',
    'medieval-guild/qa/package.json',
  ]);
  for (const f of a.files.filter((x) => x.path.endsWith('/package.json'))) {
    assert.equal(JSON.parse(f.content).type, 'module');
  }
  // 반례: type이 module이 아닌 package.json은 감사에서 걸린다.
  const bad = auditSources([{ path: 'medieval-guild/qa/package.json', content: '{"type":"commonjs"}' }]);
  assert.equal(bad.passed, false);
  assert.equal(bad.findings[0].check, 'package-type');
  const broken = auditSources([{ path: 'medieval-guild/qa/package.json', content: 'not json' }]);
  assert.equal(broken.passed, false);
});
t('run ok end to end', () => {
  const r = runStandalone({ instructionText: 'block: reward_ledger pure' });
  assert.equal(r.status, 'ok'); assert.equal(r.files.length, 4);
  const report = JSON.parse(r.reportJson);
  assert.equal(report.mergeAllowed, false);
  assert.equal(report.engineVersion, '2.9.5');
});
t('run hold on bad instruction', () => {
  const r = runStandalone({ instructionText: 'hello' });
  assert.equal(r.status, 'hold'); assert.equal(r.files.length, 0);
});
t('run hold on approval gate', () => {
  const r = runStandalone({ instructionText: 'block: x1 본편 수정' });
  assert.equal(r.status, 'hold'); assert.equal(r.stage, 'blueprint');
});
t('report hold default', () => {
  const r = buildRunReport({ status: 'weird' });
  assert.equal(JSON.parse(r.json).status, 'hold');
});
t('guide commands', () => {
  assert.ok(CHOCO_RUN_GUIDE.commands[0].includes('--instruction'));
  assert.ok(CHOCO_RUN_GUIDE.rules.some((x) => x.includes('no auto-merge')));
});
t('getter not executed', () => {
  let touched = false;
  const evil = {}; Object.defineProperty(evil, 'instructionText', { enumerable: true, get() { touched = true; return 'block: a'; } });
  assert.equal(runStandalone(evil).ok, false);
  assert.equal(touched, false);
});
t('sparse and proto rejected', () => {
  const sparse = []; sparse.length = 3;
  assert.equal(parseCliArgs(sparse).ok, false);
  assert.equal(runStandalone(JSON.parse('{"__proto__":{"x":1}}')).ok, false);
});
t('huge number rejected', () => {
  assert.equal(buildRunReport({ status: 'ok', blockId: 1e400 }).ok, false);
});


t('generated plan is skeleton', () => {
  const b = buildBlueprint(parseInstruction('block: reward_ledger'));
  const a = generateArtifacts(b);
  assert.ok(a.files[0].content.includes('skeleton-not-implemented'));
  assert.ok(a.files[0].content.includes('NOT implemented'));
  const r = runStandalone({ instructionText: 'block: reward_ledger' });
  const report = JSON.parse(r.reportJson);
  assert.equal(report.implementation, 'skeleton');
  assert.equal(report.rulesImplemented, false);
});
t('cli e2e writes files and dry-run writes nothing', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const cli = path.join(here, '..', 'tools', 'dark_muse_runner_v49.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const out = path.join(tmp, 'out');
    execFileSync(process.execPath, [cli, '--text', 'block: reward_ledger pure', '--out', 'out'], { cwd: tmp, encoding: 'utf8' });
    assert.ok(fs.existsSync(path.join(out, 'medieval-guild/src/rpg/reward_ledger_v49.js')));
    assert.ok(fs.existsSync(path.join(out, 'medieval-guild/qa/test_reward_ledger_v49.js')));
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'medieval-guild/src/rpg/package.json'), 'utf8')).type, 'module');
    assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'medieval-guild/qa/package.json'), 'utf8')).type, 'module');
    const report = JSON.parse(fs.readFileSync(path.join(out, 'dark_muse_run_report.json'), 'utf8'));
    assert.equal(report.status, 'ok');
    assert.equal(report.rulesImplemented, false);
    const dry = execFileSync(process.execPath, [cli, '--text', 'block: other_block', '--out', 'dry', '--dry-run'], { cwd: tmp, encoding: 'utf8' });
    assert.equal(fs.existsSync(path.join(tmp, 'dry')), false);
    assert.equal(JSON.parse(dry).status, 'ok');
    const inst = path.join(tmp, 'instruction.txt');
    fs.writeFileSync(inst, 'block: file_block pure');
    execFileSync(process.execPath, [cli, '--instruction', 'instruction.txt', '--out', 'out2'], { cwd: tmp, encoding: 'utf8' });
    assert.ok(fs.existsSync(path.join(tmp, 'out2/medieval-guild/src/rpg/file_block_v49.js')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---- v2.9.4 real Node E2E: output collision / atomic publish policy ----
const cliPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'dark_muse_runner_v49.mjs');
const runCli = (cwd, args, nodeArgs = []) => spawnSync(process.execPath, [...nodeArgs, cliPath, ...args], { cwd, encoding: 'utf8' });
const listFiles = (root, base = root) => fs.readdirSync(root, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? listFiles(path.join(root, e.name), base) : [path.relative(base, path.join(root, e.name))]))
  .sort();
const stagingLeftovers = (dir) => fs.readdirSync(dir).filter((x) => x.startsWith('.dark-muse-staging-'));

t('e2e success report matches files and stdout', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const r = runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const stdoutReport = JSON.parse(r.stdout);
    const fileReport = JSON.parse(fs.readFileSync(path.join(tmp, 'job1/dark_muse_run_report.json'), 'utf8'));
    assert.deepEqual(fileReport, stdoutReport);
    assert.equal(fileReport.engineVersion, '2.9.5');
    assert.equal(fileReport.status, 'ok');
    assert.equal(fileReport.rulesImplemented, false);
    assert.equal(fileReport.implementation, 'skeleton');
    assert.equal(fileReport.successMeaning, 'skeleton-generated-only');
    assert.deepEqual(listFiles(path.join(tmp, 'job1')),
      [...fileReport.files, 'dark_muse_run_report.json'].sort());
    const mod = fs.readFileSync(path.join(tmp, 'job1/medieval-guild/src/rpg/reward_ledger_v49.js'), 'utf8');
    assert.ok(mod.includes('skeleton-not-implemented'));
    const genQa = execFileSync(process.execPath, [path.join(tmp, 'job1/medieval-guild/qa/test_reward_ledger_v49.js')], { encoding: 'utf8' });
    assert.ok(genQa.includes('PASS reward_ledger'));
    assert.deepEqual(stagingLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e existing out dir rejected, previous files untouched', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']).status, 0);
    const before = Object.fromEntries(listFiles(path.join(tmp, 'job1'))
      .map((f) => [f, fs.readFileSync(path.join(tmp, 'job1', f), 'utf8')]));
    const r = runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']);
    assert.equal(r.status, 1);
    const report = JSON.parse(r.stdout);
    assert.equal(report.status, 'hold'); assert.equal(report.reason, 'out-exists');
    assert.equal(report.rulesImplemented, false);
    for (const [f, content] of Object.entries(before)) {
      assert.equal(fs.readFileSync(path.join(tmp, 'job1', f), 'utf8'), content, f);
    }
    assert.deepEqual(stagingLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e existing out file and broken symlink rejected', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    fs.writeFileSync(path.join(tmp, 'afile'), 'sentinel');
    let r = runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'afile']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).reason, 'out-exists');
    assert.equal(fs.readFileSync(path.join(tmp, 'afile'), 'utf8'), 'sentinel');
    fs.symlinkSync(path.join(tmp, 'no-such-target'), path.join(tmp, 'broken'));
    r = runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'broken']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).reason, 'out-exists');
    assert.equal(fs.existsSync(path.join(tmp, 'no-such-target')), false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e symlink out and symlink parent rejected', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    fs.mkdirSync(path.join(tmp, 'real'));
    fs.writeFileSync(path.join(tmp, 'real/keep.txt'), 'keep');
    fs.symlinkSync(path.join(tmp, 'real'), path.join(tmp, 'link'));
    let r = runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'link']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).reason, 'out-exists');
    r = runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'link/job1']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).reason, 'out-parent-symlink');
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'real')), ['keep.txt']);
    assert.equal(fs.readFileSync(path.join(tmp, 'real/keep.txt'), 'utf8'), 'keep');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e hold and dry-run are stdout only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    let r = runCli(tmp, ['--text', 'block: x1 본편 수정', '--out', 'job1']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).status, 'hold');
    assert.equal(fs.existsSync(path.join(tmp, 'job1')), false);
    // hold must not overwrite an existing report either
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'job2']).status, 0);
    const before = fs.readFileSync(path.join(tmp, 'job2/dark_muse_run_report.json'), 'utf8');
    r = runCli(tmp, ['--text', 'hello', '--out', 'job2']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).status, 'hold');
    assert.equal(fs.readFileSync(path.join(tmp, 'job2/dark_muse_run_report.json'), 'utf8'), before);
    r = runCli(tmp, ['--text', 'block: other_block', '--out', 'job3', '--dry-run']);
    assert.equal(r.status, 0); assert.equal(JSON.parse(r.stdout).status, 'ok');
    assert.equal(fs.existsSync(path.join(tmp, 'job3')), false);
    assert.deepEqual(stagingLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e mid-write ENOSPC leaves no partial result, previous intact', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'prev']).status, 0);
    const prevReport = fs.readFileSync(path.join(tmp, 'prev/dark_muse_run_report.json'), 'utf8');
    const preload = path.join(tmp, 'fail-second-write.mjs');
    fs.writeFileSync(preload, [
      "import fs from 'node:fs';",
      'const orig = fs.writeFileSync; let count = 0;',
      'fs.writeFileSync = (...a) => { count += 1;',
      "  if (count === 2) { const e = new Error('ENOSPC simulated'); e.code = 'ENOSPC'; throw e; }",
      '  return orig(...a); };',
    ].join('\n'));
    const r = runCli(tmp, ['--text', 'block: other_block', '--out', 'job1'], ['--import', preload]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const report = JSON.parse(r.stdout);
    assert.equal(report.status, 'hold');
    assert.equal(report.reason, 'publish-failed-ENOSPC');
    assert.equal(fs.existsSync(path.join(tmp, 'job1')), false);
    assert.deepEqual(stagingLeftovers(tmp), []);
    assert.equal(fs.readFileSync(path.join(tmp, 'prev/dark_muse_run_report.json'), 'utf8'), prevReport);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e nested out needs existing real parent', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    fs.mkdirSync(path.join(tmp, 'runs'));
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'runs/job1']).status, 0);
    assert.ok(fs.existsSync(path.join(tmp, 'runs/job1/dark_muse_run_report.json')));
    const r = runCli(tmp, ['--text', 'block: reward_ledger', '--out', 'missing/job1']);
    assert.equal(r.status, 1); assert.equal(JSON.parse(r.stdout).reason, 'out-parent-missing');
    assert.equal(fs.existsSync(path.join(tmp, 'missing')), false);
    const esc = runCli(tmp, ['--text', 'block: reward_ledger', '--out', '../escape']);
    assert.equal(esc.status, 1); assert.equal(JSON.parse(esc.stdout).status, 'hold');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// Concurrent runs racing for the same --out: exactly one publishes, the
// loser holds, and the published tree is coherent (winner only, no mixing).
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const launch = (block) => new Promise((resolve) => {
      const child = spawn(process.execPath, [cliPath, '--text', `block: ${block} pure`, '--out', 'job1'], { cwd: tmp });
      let out = ''; let err = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { err += d; });
      child.on('close', (status) => resolve({ block, status, out, err }));
    });
    const results = await Promise.all([launch('alpha_block'), launch('beta_block')]);
    const winners = results.filter((r) => r.status === 0);
    const losers = results.filter((r) => r.status === 1);
    assert.equal(winners.length, 1, JSON.stringify(results));
    assert.equal(losers.length, 1, JSON.stringify(results));
    assert.equal(JSON.parse(losers[0].out).status, 'hold');
    const winner = winners[0];
    const report = JSON.parse(fs.readFileSync(path.join(tmp, 'job1/dark_muse_run_report.json'), 'utf8'));
    assert.deepEqual(report, JSON.parse(winner.out));
    assert.equal(report.blockId, winner.block);
    assert.equal(report.rulesImplemented, false);
    assert.deepEqual(listFiles(path.join(tmp, 'job1')), [...report.files, 'dark_muse_run_report.json'].sort());
    assert.equal(fs.existsSync(path.join(tmp, `job1/medieval-guild/src/rpg/${losers[0].block}_v49.js`)), false);
    assert.deepEqual(stagingLeftovers(tmp), []);
    n += 1; console.log(`ok ${n} e2e concurrent same out exactly one publishes`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}


// v2.9.4 (AstraGPT item 2): lock separate from the out directory, held
// across staging and the final rename on the real filesystem.
const lockNameFor = (base) => `.dark-muse-lock-${crypto.createHash('sha256').update(base).digest('hex').slice(0, 32)}`;
const lockLeftovers = (dir) => fs.readdirSync(dir).filter((x) => x.startsWith('.dark-muse-lock-'));

t('e2e pre-existing lock holds and stays untouched, no out created', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const lock = path.join(tmp, lockNameFor('job1'));
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'owner'), 'other-owner');
    const r = runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']);
    assert.equal(r.status, 1);
    assert.equal(JSON.parse(r.stdout).reason, 'out-locked');
    assert.equal(fs.existsSync(path.join(tmp, 'job1')), false);
    assert.equal(fs.readFileSync(path.join(lock, 'owner'), 'utf8'), 'other-owner');
    assert.deepEqual(stagingLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e lock released after publish; rerun sees out-exists not out-locked', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']).status, 0);
    assert.deepEqual(lockLeftovers(tmp), []);
    const r = runCli(tmp, ['--text', 'block: other_block pure', '--out', 'job1']);
    assert.equal(r.status, 1);
    assert.equal(JSON.parse(r.stdout).reason, 'out-exists');
    assert.deepEqual(lockLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// Many-way real-filesystem race: 8 concurrent processes, same --out.
// Exactly one publishes a coherent tree; every loser holds; no lock or
// staging remains afterwards.
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const launch = (i) => new Promise((resolve) => {
      const child = spawn(process.execPath, [cliPath, '--text', `block: racer_${i} pure`, '--out', 'job1'], { cwd: tmp });
      let out = ''; let err = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { err += d; });
      child.on('close', (status) => resolve({ i, status, out, err }));
    });
    const results = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(launch));
    const winners = results.filter((r) => r.status === 0);
    const losers = results.filter((r) => r.status === 1);
    assert.equal(winners.length, 1, JSON.stringify(results));
    assert.equal(losers.length, 7, JSON.stringify(results));
    for (const loser of losers) {
      const reason = JSON.parse(loser.out).reason;
      assert.ok(reason === 'out-locked' || reason === 'out-exists', reason);
    }
    const report = JSON.parse(fs.readFileSync(path.join(tmp, 'job1/dark_muse_run_report.json'), 'utf8'));
    assert.equal(report.blockId, `racer_${winners[0].i}`);
    assert.deepEqual(listFiles(path.join(tmp, 'job1')), [...report.files, 'dark_muse_run_report.json'].sort());
    assert.deepEqual(stagingLeftovers(tmp), []);
    assert.deepEqual(lockLeftovers(tmp), []);
    n += 1; console.log(`ok ${n} e2e 8-way concurrent same out exactly one publishes, lock held to rename`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// v2.9.4 (AstraGPT re-review item 2): owner-record write failure right
// after lock mkdir must not leave an empty lock blocking reruns.
t('e2e owner-record write failure cleans own lock, rerun succeeds', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const preload = path.join(tmp, 'fail-first-write.mjs');
    fs.writeFileSync(preload, [
      "import fs from 'node:fs';",
      'const orig = fs.writeFileSync; let count = 0;',
      'fs.writeFileSync = (...a) => { count += 1;',
      "  if (count === 1) { const e = new Error('ENOSPC simulated'); e.code = 'ENOSPC'; throw e; }",
      '  return orig(...a); };',
    ].join('\n'));
    const r = runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1'], ['--import', preload]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(JSON.parse(r.stdout).reason, 'publish-failed-ENOSPC');
    assert.equal(fs.existsSync(path.join(tmp, 'job1')), false);
    assert.deepEqual(lockLeftovers(tmp), []);
    assert.deepEqual(stagingLeftovers(tmp), []);
    // Rerun is not blocked by a leftover empty lock.
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']).status, 0);
    assert.deepEqual(lockLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

t('e2e partial owner-record write cleans own lock, rerun succeeds', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dark-muse-'));
  try {
    const preload = path.join(tmp, 'partial-first-write.mjs');
    fs.writeFileSync(preload, [
      "import fs from 'node:fs';",
      'const orig = fs.writeFileSync; let count = 0;',
      'fs.writeFileSync = (fd, data, ...rest) => { count += 1;',
      "  if (count === 1) { orig(fd, String(data).slice(0, 4)); const e = new Error('ENOSPC simulated'); e.code = 'ENOSPC'; throw e; }",
      '  return orig(fd, data, ...rest); };',
    ].join('\n'));
    const r = runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1'], ['--import', preload]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(fs.existsSync(path.join(tmp, 'job1')), false);
    assert.deepEqual(lockLeftovers(tmp), []);
    assert.equal(runCli(tmp, ['--text', 'block: reward_ledger pure', '--out', 'job1']).status, 0);
    assert.deepEqual(lockLeftovers(tmp), []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

console.log(`PASS ${n}/${n}`);
