#!/usr/bin/env node
// Dark Muse Engine v2.9.1 — standalone CLI entry point for CHOCO.
// Usage:
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --instruction instruction.txt --out out/
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --text "block: my_block pure" --out out/ [--dry-run]
// Writes generated skeleton code + QA + dark_muse_run_report.json under --out.
// --dry-run writes nothing and only prints the report JSON.
// Generated plan() is a skeleton: instructed rules are NOT implemented.
import fs from 'node:fs';
import path from 'node:path';
import { parseCliArgs, runStandalone, buildRunReport } from '../src/rpg/dark_muse_standalone_runner_v49.js';

function holdReport(reason) {
  const r = buildRunReport({ status: 'hold', reason });
  return r.ok ? r.json : JSON.stringify({ status: 'hold', reason, mergeAllowed: false });
}

const args = parseCliArgs(process.argv.slice(2));
if (!args.ok) {
  console.log(holdReport(args.reason));
  process.exitCode = 1;
} else {
  let instructionText = args.instructionText;
  if (instructionText === null) {
    try {
      instructionText = fs.readFileSync(path.resolve(process.cwd(), args.instructionFile), 'utf8');
    } catch {
      console.log(holdReport('instruction-file-unreadable'));
      process.exitCode = 1;
      instructionText = null;
    }
  }
  if (instructionText !== null) {
    const result = runStandalone({ instructionText });
    if (!result.ok) {
      console.log(holdReport(result.reason || 'run-failed'));
      process.exitCode = 1;
    } else if (args.dryRun) {
      console.log(result.reportJson);
      if (result.status !== 'ok') process.exitCode = 1;
    } else {
      const outRoot = path.resolve(process.cwd(), args.outDir);
      for (const f of result.files) {
        const dest = path.join(outRoot, f.path);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, f.content);
      }
      fs.mkdirSync(outRoot, { recursive: true });
      fs.writeFileSync(path.join(outRoot, 'dark_muse_run_report.json'), `${result.reportJson}\n`);
      console.log(result.reportJson);
      if (result.status !== 'ok') process.exitCode = 1;
    }
  }
}
