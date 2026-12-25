// 전체 QA 실행. node medieval-guild/qa/run_all.mjs [--json] [--out <path>]
// - root manifest.json은 코디네이터 소유: 읽지도 쓰지도 않는다.
//   기본은 파일 무쓰기(stdout만), --out 지정 시에만 쓰며 root manifest 경로는 거부.
// - 종료코드: 자식 QA의 실제 exitCode를 반영한다. 자식이 0이 아닌 코드로
//   종료하면 그 코드(최초 발생)로, 신호/파싱실패/실패건이면 1로 종료한다.
//   자식이 전부 통과 JSON을 내고도 비정상 종료하면 통과로 처리하지 않는다.
// - 결정론: 시간/난수 없음. 같은 트리에서는 같은 출력.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const rootManifest = path.resolve(root, 'manifest.json');
const MODULES = [
  'hometown_block_build_v1', 'party_squad_formation_v1',
  'siege_weapons_v1', 'world_map_routes_v1',
];
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const requireCjs = createRequire(import.meta.url);

// 인자 파싱(fail-closed: 미지 인자/값 누락 거부)
const argv = process.argv.slice(2);
let jsonOut = false;
let outPath = null;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--json') jsonOut = true;
  else if (argv[i] === '--out' && i + 1 < argv.length) { outPath = argv[i + 1]; i += 1; }
  else { console.error(`unknown argument: ${argv[i]}`); process.exit(2); }
}
if (outPath !== null && path.resolve(outPath) === rootManifest) {
  console.error('refusing to overwrite root manifest.json (coordinator-owned)');
  process.exit(2);
}

const modules = [];
let total = 0;
let passed = 0;
let firstChildExitCode = 0;
let runnerFailed = false;

for (const id of MODULES) {
  const qaPath = path.join(here, `test_${id}.mjs`);
  const modulePath = path.join(root, 'medieval-guild', 'modules', `${id}.js`);
  const child = spawnSync(process.execPath, [qaPath, '--json'], { encoding: 'utf8' });
  const exitCode = typeof child.status === 'number' ? child.status : null;
  const signal = child.signal || null;
  if (exitCode !== null && exitCode !== 0 && firstChildExitCode === 0) firstChildExitCode = exitCode;
  if (signal || child.error) runnerFailed = true;

  let results = [];
  let parseError = null;
  try {
    const lastLine = String(child.stdout || '').trim().split('\n').pop();
    const parsed = JSON.parse(lastLine);
    if (!parsed || parsed.module !== id || !Array.isArray(parsed.results)
      || parsed.results.some((r) => !r || typeof r.name !== 'string' || typeof r.pass !== 'boolean')) {
      throw new Error('unexpected QA JSON shape');
    }
    results = parsed.results;
  } catch (e) {
    parseError = String((e && e.message) || e);
    runnerFailed = true;
  }
  if (results.length === 0) runnerFailed = true;

  const p = results.filter((r) => r.pass).length;
  total += results.length;
  passed += p;
  let version = null;
  try { version = requireCjs(modulePath).VERSION || null; } catch { runnerFailed = true; }
  modules.push({
    module: id,
    version,
    files: [
      { path: `medieval-guild/modules/${id}.js`, sha256: sha256(modulePath) },
      { path: `medieval-guild/qa/test_${id}.mjs`, sha256: sha256(qaPath) },
    ],
    qa: {
      total: results.length, passed: p, failed: results.length - p,
      exitCode, signal, parseError,
    },
    results,
  });
  console.log(`${id}: ${p}/${results.length} (exitCode=${exitCode}${signal ? ` signal=${signal}` : ''})`);
}

const failed = total - passed;
const ok = !runnerFailed && firstChildExitCode === 0 && failed === 0 && total > 0;
const report = {
  batch: 'batch-20261225-b',
  node: process.version,
  localOnly: true,
  github: false,
  deterministic: true,
  failClosed: true,
  rootManifestTouched: false,
  runner: {
    path: 'medieval-guild/qa/run_all.mjs',
    sha256: sha256(fileURLToPath(import.meta.url)),
  },
  summary: { modules: MODULES.length, total, passed, failed, ok },
  modules,
};
if (outPath !== null) {
  fs.writeFileSync(path.resolve(outPath), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`QA report -> ${outPath}`);
}
if (jsonOut) console.log(JSON.stringify(report));
console.log(`TOTAL ${passed}/${total} ${ok ? 'PASS' : 'FAIL'}`);

// 실제 자식 exitCode 우선 반영, 그 외 실패는 1
process.exit(ok ? 0 : (firstChildExitCode !== 0 ? firstChildExitCode : 1));
