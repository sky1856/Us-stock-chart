// 전체 QA 실행 + ../../manifest.json 생성. node medieval-guild/qa/run_all.mjs
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const MODULES = [
  'hometown_block_build_v1', 'party_squad_formation_v1',
  'siege_weapons_v1', 'world_map_routes_v1',
];
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const modules = [];
let total = 0; let passed = 0;
for (const id of MODULES) {
  const qaPath = path.join(here, `test_${id}.mjs`);
  let out; let exitCode = 0;
  try {
    out = execFileSync(process.execPath, [qaPath, '--json'], { encoding: 'utf8' });
  } catch (e) { out = e.stdout || ''; exitCode = e.status ?? 1; }
  const parsed = JSON.parse(out.trim().split('\n').pop());
  const p = parsed.results.filter((r) => r.pass).length;
  total += parsed.results.length; passed += p;
  modules.push({
    module: id, version: '1.0.0',
    files: [
      { path: `medieval-guild/modules/${id}.js`, sha256: sha256(path.join(root, 'medieval-guild', 'modules', `${id}.js`)) },
      { path: `medieval-guild/qa/test_${id}.mjs`, sha256: sha256(qaPath) },
    ],
    qa: { total: parsed.results.length, passed: p, failed: parsed.results.length - p, exitCode },
    results: parsed.results,
  });
  console.log(`${id}: ${p}/${parsed.results.length}`);
}
const manifest = {
  batch: 'batch-20261225-b', generatedAt: new Date().toISOString(), node: process.version,
  localOnly: true, github: false, deterministic: true, failClosed: true,
  summary: { modules: MODULES.length, total, passed, failed: total - passed },
  modules,
};
fs.writeFileSync(path.join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`TOTAL ${passed}/${total} -> manifest.json`);
process.exit(passed === total ? 0 : 1);
