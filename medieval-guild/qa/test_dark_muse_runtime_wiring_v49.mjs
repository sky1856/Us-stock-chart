// QA — dark_muse_runtime_wiring_v49 (Dark Muse v4.2.3 wiring candidate)
// Run: node medieval-guild/qa/test_dark_muse_runtime_wiring_v49.mjs
import { readFileSync } from 'node:fs';
import {
  ENGINE_VERSION, WIRING_CONTRACT,
  evaluateCapacity, validateResourceIdentity,
  createOwnerToken, checkOwnerIdentity,
  planInstanceNeedsUpdate, applyInstanceNeedsUpdate,
  createDarkMuseRuntimeWiring,
} from '../src/rpg/dark_muse_runtime_wiring_v49.js';

let pass = 0, failCount = 0;
const check = (name, cond) => {
  if (cond) { pass++; } else { failCount++; console.log('FAIL', name); }
};
const noGrant = (r) => r && r.finalPass === false && r.mergeAllowed === false;
const UUID = '123e4567-e89b-12d3-a456-426614174000';
const UUID2 = '123e4567-e89b-12d3-a456-426614174001';

// version / contract
check('version 4.2.3', ENGINE_VERSION === '4.2.3');
check('contract base a016d47', WIRING_CONTRACT.baseMain === 'a016d47');
check('contract default disabled', WIRING_CONTRACT.defaultEnabled === false);
check('contract no grant', WIRING_CONTRACT.finalPass === false && WIRING_CONTRACT.mergeAllowed === false);

// import 0 in module source
const src = readFileSync(new URL('../src/rpg/dark_muse_runtime_wiring_v49.js', import.meta.url), 'utf8');
check('module import 0', !/^\s*import\s/m.test(src) && !/require\s*\(/.test(src));

// #671 zero-cap
check('zero-cap rejects 1', evaluateCapacity(0, 1).ok === false
  && evaluateCapacity(0, 1).reason === 'zero-cap-zero-allowance'
  && evaluateCapacity(0, 1).cap === 0 && noGrant(evaluateCapacity(0, 1)));
check('zero-cap allows 0 only', evaluateCapacity(0, 0).ok === true && evaluateCapacity(0, 0).remaining === 0);
for (const bad of [undefined, null, NaN, Infinity, -1, 1.5, '10', true]) {
  check(`cap invalid ${String(bad)}`, evaluateCapacity(bad, 1).ok === false);
}
check('cap exact fit', evaluateCapacity(3, 3).ok === true);
check('cap exceeded', evaluateCapacity(3, 4).ok === false);

// #672 full UUID + mip unknown preserved
check('full uuid + known mip complete', (() => {
  const r = validateResourceIdentity({ uuid: UUID, mipChain: 5 });
  return r.ok && r.complete === true && r.mipChain === 5 && noGrant(r);
})());
check('mip unknown preserved not complete', (() => {
  const r = validateResourceIdentity({ uuid: UUID, mipChain: 'unknown' });
  return r.ok && r.mipChain === 'unknown' && r.complete === false && noGrant(r);
})());
for (const badUuid of [UUID.slice(0, 8), UUID.slice(0, 18), UUID.replace(/-/g, ''), '', 42, null]) {
  check(`truncated/bad uuid rejects ${String(badUuid)}`,
    validateResourceIdentity({ uuid: badUuid, mipChain: 1 }).ok === false);
}
for (const badMip of [0, -1, 1.5, '5', null, undefined, NaN]) {
  check(`mip invalid ${String(badMip)}`,
    validateResourceIdentity({ uuid: UUID, mipChain: badMip }).ok === false);
}

// getter never executed (config / record / deps)
let getterRuns = 0;
const evil = {};
Object.defineProperty(evil, 'uuid', { enumerable: true, get() { getterRuns++; return UUID; } });
Object.defineProperty(evil, 'mipChain', { enumerable: true, get() { getterRuns++; return 1; } });
check('getter record rejects', validateResourceIdentity(evil).ok === false);
check('getter not executed', getterRuns === 0);
const evilDeps = {};
Object.defineProperty(evilDeps, 'markInstanceNeedsUpdate', {
  enumerable: true, get() { getterRuns++; return () => {}; },
});
const owner = createOwnerToken('dark-muse-wiring').token;
check('getter deps reject wiring', createDarkMuseRuntimeWiring(evilDeps, { enabled: true, cap: 4, owner }).ok === false);
check('getter still not executed', getterRuns === 0);

// #673 owner identity
const impostor = createOwnerToken('dark-muse-wiring').token; // same label
check('owner same token ok', checkOwnerIdentity(owner, owner).ok === true);
check('owner same-label impostor rejects', checkOwnerIdentity(owner, impostor).ok === false);
check('owner look-alike object rejects', checkOwnerIdentity(owner, { label: 'dark-muse-wiring' }).ok === false);
check('owner label string rejects', checkOwnerIdentity(owner, 'dark-muse-wiring').ok === false);
check('owner token bad label', createOwnerToken('').ok === false && createOwnerToken(1).ok === false);

// #674 needsUpdate plan
check('plan ok upload not verified', (() => {
  const p = planInstanceNeedsUpdate({ count: 10, cap: 16, dirtyStart: 2, dirtyCount: 3 });
  return p.ok && p.setNeedsUpdate === true && p.uploadVerified === false && noGrant(p);
})());
check('plan zero-cap admits nothing', planInstanceNeedsUpdate({ count: 1, cap: 0, dirtyStart: 0, dirtyCount: 1 }).ok === false);
check('plan dirty beyond count rejects', planInstanceNeedsUpdate({ count: 4, cap: 8, dirtyStart: 3, dirtyCount: 2 }).ok === false);
check('plan empty dirty rejects', planInstanceNeedsUpdate({ count: 4, cap: 8, dirtyStart: 0, dirtyCount: 0 }).ok === false);
check('plan count over cap rejects', planInstanceNeedsUpdate({ count: 9, cap: 8, dirtyStart: 0, dirtyCount: 1 }).ok === false);

// #674 apply: owner gate, single call, throw = no retry, never verified
let markCalls = 0;
const deps = { markInstanceNeedsUpdate: () => { markCalls++; } };
const plan = planInstanceNeedsUpdate({ count: 4, cap: 8, dirtyStart: 0, dirtyCount: 4 });
const handle = {};
check('apply ok requested not verified', (() => {
  const r = applyInstanceNeedsUpdate(deps, owner, owner, handle, plan);
  return r.ok && r.needsUpdateRequested === true && r.uploadVerified === false && noGrant(r) && markCalls === 1;
})());
check('apply impostor owner rejects no call',
  applyInstanceNeedsUpdate(deps, owner, impostor, handle, plan).ok === false && markCalls === 1);
check('apply forged plan rejects no call',
  applyInstanceNeedsUpdate(deps, owner, owner, handle, { ok: true, setNeedsUpdate: true, count: 99, cap: 8, dirtyStart: 0, dirtyCount: 1 }).ok === false && markCalls === 1);
check('apply missing marker fail-closed',
  applyInstanceNeedsUpdate({}, owner, owner, handle, plan).ok === false && markCalls === 1);
let throwCalls = 0;
const throwDeps = { markInstanceNeedsUpdate: () => { throwCalls++; throw new Error('gpu gone'); } };
check('apply marker throw fail-closed once', (() => {
  const r = applyInstanceNeedsUpdate(throwDeps, owner, owner, handle, plan);
  return r.ok === false && r.uploadVerified === false && throwCalls === 1 && noGrant(r);
})());

// wiring factory: disabled by default, zero dep calls
let logCalls = 0, mark2 = 0;
const deps2 = { log: () => { logCalls++; }, markInstanceNeedsUpdate: () => { mark2++; } };
for (const cfg of [{ cap: 4, owner }, { enabled: false, cap: 4, owner }, { enabled: 'true', cap: 4, owner }, { enabled: 1, cap: 4, owner }]) {
  const w = createDarkMuseRuntimeWiring(deps2, cfg);
  check('wiring disabled unless enabled===true', w.ok === false && w.state === 'disabled' && noGrant(w));
  check('disabled register fail-closed', w.registerResource(owner, { uuid: UUID, mipChain: 1 }).ok === false);
}
check('disabled zero dep calls', logCalls === 0 && mark2 === 0);
check('wiring malformed held', createDarkMuseRuntimeWiring(null, null).state === 'held');
check('wiring bad cap held', createDarkMuseRuntimeWiring(deps2, { enabled: true, cap: undefined, owner }).state === 'held');
check('wiring non-token owner held',
  createDarkMuseRuntimeWiring(deps2, { enabled: true, cap: 4, owner: { label: 'x' } }).state === 'held');
check('wiring non-function dep held',
  createDarkMuseRuntimeWiring({ log: 'x' }, { enabled: true, cap: 4, owner }).state === 'held');

// wiring ready path: register, duplicate, cap, unknown preserved, update, dispose
const w = createDarkMuseRuntimeWiring(deps2, { enabled: true, cap: 2, owner });
check('wiring ready no grant', w.ok === true && w.state === 'ready' && noGrant(w));
check('register unknown mip preserved', (() => {
  const r = w.registerResource(owner, { uuid: UUID, mipChain: 'unknown' });
  return r.ok && r.mipChain === 'unknown' && r.complete === false;
})());
check('register duplicate uuid no overwrite', w.registerResource(owner, { uuid: UUID, mipChain: 9 }).ok === false);
check('register impostor rejects', w.registerResource(impostor, { uuid: UUID2, mipChain: 1 }).ok === false);
check('register second ok', w.registerResource(owner, { uuid: UUID2, mipChain: 3 }).ok === true);
check('register over cap rejects',
  w.registerResource(owner, { uuid: '123e4567-e89b-12d3-a456-426614174002', mipChain: 1 }).ok === false);
check('snapshot unknown still unknown', (() => {
  const s = w.snapshot();
  const rec = s.resources.find((r) => r.uuid === UUID);
  return s.ok && rec.mipChain === 'unknown' && rec.complete === false && noGrant(s);
})());
check('wiring instance update ok', (() => {
  const r = w.requestInstanceUpdate(owner, handle, { count: 2, cap: 2, dirtyStart: 0, dirtyCount: 2 });
  return r.ok && r.uploadVerified === false && mark2 === 1;
})());
check('wiring cap bounds instance count',
  w.requestInstanceUpdate(owner, handle, { count: 3, cap: 99, dirtyStart: 0, dirtyCount: 1 }).ok === false && mark2 === 1);
check('dispose ok + idempotent', w.dispose().ok === true && w.dispose().ok === true);
check('after dispose fail-closed',
  w.registerResource(owner, { uuid: UUID2, mipChain: 1 }).ok === false
  && w.requestInstanceUpdate(owner, handle, { count: 1, cap: 1, dirtyStart: 0, dirtyCount: 1 }).ok === false
  && mark2 === 1);

// zero-cap wiring: ready but admits nothing (#671 end-to-end)
const wz = createDarkMuseRuntimeWiring(deps2, { enabled: true, cap: 0, owner });
check('zero-cap wiring ready', wz.ok === true && wz.state === 'ready');
check('zero-cap wiring register rejects',
  wz.registerResource(owner, { uuid: UUID, mipChain: 1 }).reason === 'zero-cap-zero-allowance');
check('zero-cap wiring update rejects',
  wz.requestInstanceUpdate(owner, handle, { count: 1, cap: 1, dirtyStart: 0, dirtyCount: 1 }).ok === false);

console.log(`dark_muse_runtime_wiring_v49 QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
