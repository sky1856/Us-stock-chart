import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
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
  assert.equal(ENGINE_VERSION, '2.9.1');
  assert.equal(BLOCK_META.kind, 'pure');
  assert.equal(Object.isFrozen(BLOCK_META), true);
  assert.equal(SAFETY_RULES.autoMerge, false);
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
t('run ok end to end', () => {
  const r = runStandalone({ instructionText: 'block: reward_ledger pure' });
  assert.equal(r.status, 'ok'); assert.equal(r.files.length, 2);
  const report = JSON.parse(r.reportJson);
  assert.equal(report.mergeAllowed, false);
  assert.equal(report.engineVersion, '2.9.1');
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
console.log(`PASS ${n}/${n}`);
