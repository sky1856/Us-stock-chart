import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const modulesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'modules');
const files = readdirSync(modulesDir).filter((name) => name.endsWith('.js')).sort();

// Forbidden in pure modules: randomness, clock, browser globals, network,
// storage, timers, dynamic code evaluation, and host imports.
const FORBIDDEN = [
  /Math\s*\.\s*random/,
  /\bDate\b/,
  /\bdocument\b/,
  /\bwindow\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bsetTimeout\b/,
  /\bsetInterval\b/,
  /\beval\s*\(/,
  /\bnew\s+Function\b/,
  /^\s*import\s/m,
  /\brequire\s*\(/,
  /\bprocess\b/,
];

test('pure modules exist and include the known packs (no fixed count)', () => {
  // Deliberately no hardcoded module count/list equality: adding a new pure
  // module must not break this suite; every module present is purity-checked
  // below. Only the packs this batch ships are required to be present.
  assert.ok(files.length >= 1);
  for (const expected of ['act1_subquest_pack_v1.js', 'mount_stable_v1.js', 'save_envelope_v1.js']) {
    assert.ok(files.includes(expected), `missing ${expected}`);
  }
  for (const file of files) assert.match(file, /^[a-z0-9_]+\.js$/);
});

for (const file of files) {
  test(`${file}: no randomness/clock/browser/IO tokens, no imports`, () => {
    const source = readFileSync(join(modulesDir, file), 'utf8');
    for (const pattern of FORBIDDEN) {
      assert.equal(pattern.test(source), false, `${file} matches forbidden ${pattern}`);
    }
    assert.ok(source.length > 1000, 'module is substantive');
  });
}

test('all modules import cleanly and expose frozen catalogs/constants', async () => {
  const quests = await import('../modules/act1_subquest_pack_v1.js');
  const mounts = await import('../modules/mount_stable_v1.js');
  const saves = await import('../modules/save_envelope_v1.js');
  assert.ok(Object.isFrozen(quests.QUESTS));
  assert.ok(Object.isFrozen(mounts.SPECIES));
  assert.ok(Object.isFrozen(mounts.LEVEL_XP_THRESHOLDS));
  assert.ok(Object.isFrozen(saves.SUPPORTED_VERSIONS));
  for (const mod of [quests, mounts, saves]) {
    for (const [name, value] of Object.entries(mod)) {
      assert.ok(['function', 'number', 'string', 'object'].includes(typeof value), name);
    }
  }
});
