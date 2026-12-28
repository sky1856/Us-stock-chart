#!/usr/bin/env node
// Dark Muse Engine v2.9.5 — standalone CLI entry point for CHOCO.
// Usage:
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --instruction instruction.txt --out out-job1
//   node medieval-guild/tools/dark_muse_runner_v49.mjs --text "block: my_block pure" --out out-job1 [--dry-run]
// v2.9.5 (Node 20 ESM): published tree also contains scoped
// src/rpg/package.json + qa/package.json ({"type":"module"}) so the
// generated .js QA runs on Node 20 without syntax detection.
// Output policy (v2.9.4, AstraGPT item 2): --out must be a NEW per-job
// directory that does not exist yet (existing file/dir/symlink, including a
// broken symlink, is rejected and never overwritten). Its parent must
// already exist as a real directory: no symlink component in the out path
// and the resolved parent must stay inside the working directory. Files are
// written with 'wx' into a private staging directory in the same parent and
// published by a single rename only after code+QA+report are complete. A
// lock directory separate from the out directory (atomic mkdir in the same
// parent, owner-token checked on release) is held from before staging until
// after the rename, so there is no claim-release/publish window for a
// concurrent run to slip into; a pre-existing lock (concurrent or stale
// after a crash) holds fail-closed and is never stolen. Any failure
// removes only this run's staging/lock and leaves previous results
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
  // Lock separate from the out directory, held across staging AND the final
  // rename (v2.9.4): releasing an out-name claim before rename left a window
  // where a concurrent run could claim/create the name and be replaced by
  // rename onto its empty directory. The lock name is a hash of the out
  // basename so long names stay within filesystem limits.
  const lockName = `.dark-muse-lock-${crypto.createHash('sha256').update(path.basename(outRoot)).digest('hex').slice(0, 32)}`;
  const lockDir = path.join(parent, lockName);
  const token = `${process.pid}-${crypto.randomUUID()}`;
  // 'none' -> 'created' (mkdir won, owner record not yet durable) -> 'owned'.
  let lockState = 'none';
  let staging = null;
  const releaseLock = () => {
    if (lockState === 'none') return;
    const state = lockState;
    lockState = 'none';
    try {
      if (state === 'owned') {
        // Release only our own lock: if the owner token is not ours,
        // someone else replaced it and it must stay untouched.
        if (fs.readFileSync(path.join(lockDir, 'owner'), 'utf8') !== token) return;
        fs.unlinkSync(path.join(lockDir, 'owner'));
        fs.rmdirSync(lockDir);
        return;
      }
      // Owner-record write failed after our atomic mkdir (v2.9.4,
      // AstraGPT re-review item 2): the lock directory is provably ours
      // (mkdir is the claim), so clean it up instead of leaving an empty
      // lock that blocks every rerun. Only remove what we may have
      // written: nothing, or an 'owner' file whose content is a prefix
      // of our token (partial write). Anything else means another actor
      // touched it; leave it untouched and fail closed.
      const entries = fs.readdirSync(lockDir);
      if (entries.length === 0) { fs.rmdirSync(lockDir); return; }
      if (entries.length === 1 && entries[0] === 'owner') {
        const partial = fs.readFileSync(path.join(lockDir, 'owner'), 'utf8');
        if (token.startsWith(partial)) {
          fs.unlinkSync(path.join(lockDir, 'owner'));
          fs.rmdirSync(lockDir);
        }
      }
    } catch { /* lock already gone or not ours */ }
  };
  const cleanup = () => {
    if (staging !== null) {
      try {
        const st = fs.lstatSync(staging);
        if (st.isDirectory() && !st.isSymbolicLink()) fs.rmSync(staging, { recursive: true, force: true });
      } catch { /* staging already gone */ }
      staging = null;
    }
    releaseLock();
  };
  try {
    try {
      fs.mkdirSync(lockDir);
      lockState = 'created';
    } catch (e) {
      // Concurrent run or stale lock from a crashed run: hold, never steal.
      return e && e.code === 'EEXIST' ? 'out-locked' : `out-lock-${errCode(e)}`;
    }
    // If this write fails, cleanup() removes our own just-created lock
    // (see releaseLock 'created' path) so a rerun is not blocked.
    writeExclusive(path.join(lockDir, 'owner'), token);
    lockState = 'owned';
    // Re-check under the lock: a non-cooperating actor may have created the
    // out name between resolveOut and lock acquisition.
    try {
      fs.lstatSync(outRoot);
      cleanup();
      return 'out-exists';
    } catch (e) {
      if (!e || e.code !== 'ENOENT') { cleanup(); return `out-${errCode(e)}`; }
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
    // Final absence re-check immediately before the rename, still under the
    // lock, then publish in one rename. The lock is released only after the
    // rename, so cooperating concurrent runs see either the lock or the
    // finished out directory, never a gap.
    try {
      fs.lstatSync(outRoot);
      cleanup();
      return 'out-exists';
    } catch (e) {
      if (!e || e.code !== 'ENOENT') throw e;
    }
    fs.renameSync(staging, outRoot);
    staging = null;
    releaseLock();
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
