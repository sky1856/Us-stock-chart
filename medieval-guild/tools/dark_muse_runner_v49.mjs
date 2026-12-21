#!/usr/bin/env node
// Dark Muse Engine v2.9.2 — standalone CLI entry point for CHOCO.
// Usage:
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --instruction instruction.txt --out out-job1
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --text "block: my_block pure" --out out-job1 [--dry-run]
// Output policy (v2.9.2, AstraGPT hold fix): --out must be a NEW per-job
// directory that does not exist yet (existing file/dir/symlink, including a
// broken symlink, is rejected and never overwritten). Its parent must
// already exist as a real directory: no symlink component in the out path
// and the resolved parent must stay inside the working directory. Files are
// written with 'wx' into a private staging directory in the same parent and
// published by a single rename only after code+QA+report are complete; the
// out name is claimed atomically (mkdir) for the whole run so concurrent
// runs cannot both publish (no existsSync-then-write TOCTOU). Any failure
// removes only this run's staging/claim and leaves previous results
// untouched. hold and --dry-run print the report to stdout only and write
// nothing. Generated plan() is a skeleton: instructed rules are NOT
// implemented (rulesImplemented:false); status ok means skeleton generation
// succeeded, nothing more.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseCliArgs, runStandalone, buildRunReport } from '../src/rpg/dark_muse_standalone_runner_v49.js';

function holdReport(reason) {
  const r = buildRunReport({ status: 'hold', reason });
  return r.ok ? r.json : JSON.stringify({ status: 'hold', reason, mergeAllowed: false, rulesImplemented: false });
}

function printHold(reason) {
  console.log(holdReport(reason));
  process.exitCode = 1;
}

const errCode = (e) => (e && typeof e.code === 'string' && /^[A-Z0-9_]+$/.test(e.code) ? e.code : 'UNKNOWN');

// Resolve and validate the out path without creating anything.
// Returns { parent, outRoot } or { reason }.
function resolveOut(cwd, outDir) {
  const segments = outDir.split('/').filter((seg) => seg !== '.');
  if (segments.length === 0 || segments.some((seg) => seg === '..' || seg === '')) {
    return { reason: 'out-dir-unsafe' };
  }
  let cursor = cwd;
  for (let i = 0; i < segments.length - 1; i += 1) {
    cursor = path.join(cursor, segments[i]);
    let st;
    try { st = fs.lstatSync(cursor); } catch (e) {
      return { reason: e && e.code === 'ENOENT' ? 'out-parent-missing' : `out-parent-${errCode(e)}` };
    }
    if (st.isSymbolicLink()) return { reason: 'out-parent-symlink' };
    if (!st.isDirectory()) return { reason: 'out-parent-not-directory' };
  }
  const parent = cursor;
  const outRoot = path.join(parent, segments[segments.length - 1]);
  // Containment: resolved parent must be the cwd or inside it.
  let cwdReal; let parentReal;
  try { cwdReal = fs.realpathSync(cwd); parentReal = fs.realpathSync(parent); } catch (e) {
    return { reason: `out-parent-${errCode(e)}` };
  }
  if (parentReal !== cwdReal && !parentReal.startsWith(cwdReal + path.sep)) {
    return { reason: 'out-parent-outside-workdir' };
  }
  // Existing out of any kind (file, directory, symlink incl. broken) is
  // rejected; lstat does not follow symlinks. The atomic mkdir claim in
  // publish() re-checks this under concurrency.
  try {
    fs.lstatSync(outRoot);
    return { reason: 'out-exists' };
  } catch (e) {
    if (!e || e.code !== 'ENOENT') return { reason: `out-${errCode(e)}` };
  }
  return { parent, outRoot };
}

function writeExclusive(dest, content) {
  const fd = fs.openSync(dest, 'wx');
  try {
    fs.writeFileSync(fd, content);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

// Publish result.files + report as a brand-new out directory, or nothing.
// Returns null on success, otherwise a hold reason string.
function publish(cwd, outDir, result) {
  const resolved = resolveOut(cwd, outDir);
  if (resolved.reason) return resolved.reason;
  const { parent, outRoot } = resolved;
  let claimed = false;
  let staging = null;
  const cleanup = () => {
    if (staging !== null) {
      try {
        const st = fs.lstatSync(staging);
        if (st.isDirectory() && !st.isSymbolicLink()) fs.rmSync(staging, { recursive: true, force: true });
      } catch { /* staging already gone */ }
      staging = null;
    }
    if (claimed) {
      // Remove only our own still-empty claim; if someone else put files
      // inside it meanwhile, rmdir fails and their files stay untouched.
      try { fs.rmdirSync(outRoot); } catch { /* not empty or already gone */ }
      claimed = false;
    }
  };
  try {
    // Atomic exclusive claim of the out name for the whole run: a concurrent
    // run with the same --out fails here instead of racing the publish.
    try {
      fs.mkdirSync(outRoot);
      claimed = true;
    } catch (e) {
      return e && e.code === 'EEXIST' ? 'out-exists' : `out-claim-${errCode(e)}`;
    }
    // Private staging in the same parent (same filesystem -> atomic rename).
    for (let attempt = 0; attempt < 8 && staging === null; attempt += 1) {
      const candidate = path.join(parent, `.dark-muse-staging-${process.pid}-${crypto.randomUUID()}`);
      try { fs.mkdirSync(candidate); staging = candidate; } catch (e) {
        if (!e || e.code !== 'EEXIST') throw e;
      }
    }
    if (staging === null) throw Object.assign(new Error('staging'), { code: 'EEXIST' });
    for (const f of result.files) {
      const dest = path.join(staging, f.path);
      if (!dest.startsWith(staging + path.sep)) throw Object.assign(new Error('path'), { code: 'EINVAL' });
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      writeExclusive(dest, f.content);
    }
    writeExclusive(path.join(staging, 'dark_muse_run_report.json'), `${result.reportJson}\n`);
    // Publish: drop the empty claim, then one rename of the completed
    // staging directory onto the out name. A competitor that grabbed the
    // name in between makes rename fail rather than overwrite (rename of a
    // directory onto a non-empty directory / file / symlink fails), and we
    // then delete only our staging.
    fs.rmdirSync(outRoot);
    claimed = false;
    fs.renameSync(staging, outRoot);
    staging = null;
    return null;
  } catch (e) {
    cleanup();
    return `publish-failed-${errCode(e)}`;
  }
}

const args = parseCliArgs(process.argv.slice(2));
if (!args.ok) {
  printHold(args.reason);
} else {
  let instructionText = args.instructionText;
  if (instructionText === null) {
    try {
      instructionText = fs.readFileSync(path.resolve(process.cwd(), args.instructionFile), 'utf8');
    } catch {
      printHold('instruction-file-unreadable');
      instructionText = null;
    }
  }
  if (instructionText !== null) {
    const result = runStandalone({ instructionText });
    if (!result.ok) {
      printHold(result.reason || 'run-failed');
    } else if (args.dryRun || result.status !== 'ok') {
      // dry-run and hold are stdout-only: no files, no out directory.
      console.log(result.reportJson);
      if (result.status !== 'ok') process.exitCode = 1;
    } else {
      const reason = publish(process.cwd(), args.outDir, result);
      if (reason !== null) {
        printHold(reason);
      } else {
        console.log(result.reportJson);
      }
    }
  }
}
