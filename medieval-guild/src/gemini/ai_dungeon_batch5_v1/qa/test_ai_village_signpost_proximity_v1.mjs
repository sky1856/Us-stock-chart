import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODULE_ID,
  VERSION,
  PREVIEW_SIGNPOSTS,
  evaluateSignpostProximity,
} from '../modules/ai_village_signpost_proximity_v1.js';

// Host fixture: standard names / positions the host would inject from the
// real village LAYOUT (door coordinates are the host's responsibility;
// the module must not hardcode or guess them).
const HOST_SIGNPOSTS = [
  { id: 'inn', labelKo: '여관 「잿빛 멧돼지」', x: -8.6, z: -9.2 },
  { id: 'blacksmith', labelKo: '대장간 「브란의 화덕」', x: 9.3, z: -8.5 },
  { id: 'store', labelKo: '잡화점 「만물상」', x: 12.4, z: 4.5 },
  { id: 'chief_house', labelKo: '촌장집', x: 2.113, z: -12.068 },
];

test('v1.1.0: defaults are explicitly previewOnly / applied=false', () => {
  assert.equal(MODULE_ID, 'ai_village_signpost_proximity_v1');
  assert.equal(VERSION, '1.1.0');

  const far = evaluateSignpostProximity({ playerX: 0, playerZ: 0 });
  assert.equal(far.ok, true);
  assert.equal(far.previewOnly, true);
  assert.equal(far.applied, false);
  assert.equal(far.signpostSource, 'preview_default');
  assert.equal(far.floatingIconsCount, 0);
  assert.equal(far.displayLineCount, 0);
  assert.equal(far.activeSign, null);
  assert.deepEqual(far.tiedSignIds, []);
  assert.equal(far.signposts.length, PREVIEW_SIGNPOSTS.length);

  // Even standing on a preview sign, the result stays preview-only.
  const onPreview = evaluateSignpostProximity({ playerX: -8, playerZ: 4 });
  assert.equal(onPreview.activeSign.id, 'inn');
  assert.equal(onPreview.previewOnly, true);
  assert.equal(onPreview.applied, false);
});

test('host-injected LAYOUT signposts are used verbatim, still applied=false', () => {
  const atChiefDoor = evaluateSignpostProximity({
    playerX: 2.113,
    playerZ: -12.068,
    hostSignposts: HOST_SIGNPOSTS,
  });
  assert.equal(atChiefDoor.ok, true);
  assert.equal(atChiefDoor.previewOnly, false);
  assert.equal(atChiefDoor.applied, false); // pure calc; host applies
  assert.equal(atChiefDoor.signpostSource, 'host');
  assert.equal(atChiefDoor.activeSign.id, 'chief_house');
  assert.equal(atChiefDoor.activeSign.labelKo, '촌장집');
  assert.equal(atChiefDoor.activeSign.alpha, 1);
  assert.equal(atChiefDoor.activeSign.isFullAlpha, true);
  assert.equal(atChiefDoor.displayLineCount, 1);
  assert.deepEqual(
    atChiefDoor.signposts.map((s) => [s.id, s.labelKo, s.x, s.z]),
    HOST_SIGNPOSTS.map((s) => [s.id, s.labelKo, s.x, s.z]),
  );

  const mid = evaluateSignpostProximity({
    playerX: -8.6,
    playerZ: -5.7, // 3.5m from inn
    hostSignposts: HOST_SIGNPOSTS,
  });
  assert.equal(mid.activeSign.id, 'inn');
  assert.equal(mid.activeSign.alpha, 0.5);

  // Host objects are neither frozen nor mutated by the calculation.
  assert.equal(Object.isFrozen(HOST_SIGNPOSTS), false);
  assert.equal(Object.isFrozen(HOST_SIGNPOSTS[0]), false);
  assert.equal(Object.isFrozen(atChiefDoor), true);
  assert.equal(Object.isFrozen(atChiefDoor.signposts), true);
  assert.equal(Object.isFrozen(atChiefDoor.activeSign), true);
});

test('range / alpha / nearest decisions use raw values before rounding', () => {
  const one = [{ id: 'a', labelKo: 'A', x: 0, z: 0 }];

  // d=4.9999: rounded alpha is 0, but raw alpha > 0 so still visible.
  const edge = evaluateSignpostProximity({ playerX: 4.9999, playerZ: 0, hostSignposts: one });
  assert.equal(edge.signposts[0].alpha, 0);
  assert.ok(edge.signposts[0].rawAlpha > 0);
  assert.equal(edge.signposts[0].visible, true);
  assert.equal(edge.activeSign.id, 'a');

  // d=5.0 exactly: out of range.
  const atMax = evaluateSignpostProximity({ playerX: 5, playerZ: 0, hostSignposts: one });
  assert.equal(atMax.signposts[0].inRange, false);
  assert.equal(atMax.signposts[0].visible, false);
  assert.equal(atMax.activeSign, null);

  // d=2.0001: rounded alpha is 1, but raw alpha < 1 (not full).
  const nearFull = evaluateSignpostProximity({ playerX: 2.0001, playerZ: 0, hostSignposts: one });
  assert.equal(nearFull.signposts[0].alpha, 1);
  assert.ok(nearFull.signposts[0].rawAlpha < 1);
  assert.equal(nearFull.signposts[0].isFullAlpha, false);

  const full = evaluateSignpostProximity({ playerX: 2, playerZ: 0, hostSignposts: one });
  assert.equal(full.signposts[0].isFullAlpha, true);

  // Rounded distances/alphas are equal, raw nearest still wins (no tie).
  const roundedTie = evaluateSignpostProximity({
    playerX: 0,
    playerZ: 0,
    hostSignposts: [
      { id: 'farther', labelKo: '먼쪽', x: 3.00004, z: 0 },
      { id: 'nearer', labelKo: '가까운쪽', x: -3.00001, z: 0 },
    ],
  });
  assert.equal(roundedTie.signposts[0].distance, roundedTie.signposts[1].distance);
  assert.equal(roundedTie.signposts[0].alpha, roundedTie.signposts[1].alpha);
  assert.equal(roundedTie.activeSign.id, 'nearer');
  assert.deepEqual(roundedTie.tiedSignIds, []);
});

test('exact raw-distance tie: one-line policy, active null + tied ids', () => {
  const tie = evaluateSignpostProximity({
    playerX: 0,
    playerZ: 0,
    hostSignposts: [
      { id: 'east', labelKo: '동쪽', x: 3, z: 0 },
      { id: 'west', labelKo: '서쪽', x: -3, z: 0 },
      { id: 'far', labelKo: '먼곳', x: 0, z: 4.5 },
    ],
  });
  assert.equal(tie.ok, true);
  assert.equal(tie.activeSign, null); // never array-order arbitration
  assert.deepEqual(tie.tiedSignIds, ['east', 'west']); // host order
  assert.equal(tie.displayLineCount, 0);
  assert.equal(tie.signposts.every((s) => s.isActive === false), true);
  assert.equal(tie.floatingIconsCount, 0);

  // A tie outside the 5m range is not a display tie.
  const farTie = evaluateSignpostProximity({
    playerX: 0,
    playerZ: 0,
    hostSignposts: [
      { id: 'east', labelKo: '동쪽', x: 6, z: 0 },
      { id: 'west', labelKo: '서쪽', x: -6, z: 0 },
    ],
  });
  assert.equal(farTie.activeSign, null);
  assert.deepEqual(farTie.tiedSignIds, []);
});

test('invalid hostSignposts fail closed with no preview fallback', () => {
  const badLists = [
    null,
    'inn',
    [],
    [{ id: 'a', labelKo: 'A', x: 0 }], // missing z
    [{ id: 'a', labelKo: 'A', x: Number.NaN, z: 0 }],
    [{ id: 'a', labelKo: 'A', x: Infinity, z: 0 }],
    [{ id: '', labelKo: 'A', x: 0, z: 0 }],
    [{ id: 'a', labelKo: ' ', x: 0, z: 0 }],
    [{ id: 'a', labelKo: 'A', x: '0', z: 0 }],
    [null],
    [[{ id: 'a', labelKo: 'A', x: 0, z: 0 }]],
    [ // duplicate id
      { id: 'a', labelKo: 'A', x: 0, z: 0 },
      { id: 'a', labelKo: 'B', x: 1, z: 0 },
    ],
    Array.from({ length: 65 }, (_, i) => ({ id: `s${i}`, labelKo: 'S', x: i, z: 0 })),
  ];
  for (const hostSignposts of badLists) {
    const r = evaluateSignpostProximity({ playerX: 0, playerZ: 0, hostSignposts });
    assert.equal(r.ok, false, JSON.stringify(hostSignposts));
    assert.equal(r.applied, false);
    assert.equal(r.signpostSource, 'none');
    assert.equal(r.activeSign, null);
    assert.deepEqual(r.signposts, []); // no silent preview substitution
  }
});

test('input is snapshotted once: Proxy answers cannot change mid-calculation', () => {
  // Descriptor trap returns a different playerX on every read.
  const reads = { playerX: 0, playerZ: 0, hostSignposts: 0 };
  const shifting = new Proxy({}, {
    getOwnPropertyDescriptor(_target, key) {
      reads[key] = (reads[key] || 0) + 1;
      if (key === 'playerX') {
        return { value: reads.playerX === 1 ? 0 : 100, enumerable: true, configurable: true };
      }
      if (key === 'playerZ') return { value: 0, enumerable: true, configurable: true };
      if (key === 'hostSignposts') {
        return {
          value: [{ id: 'a', labelKo: 'A', x: 1, z: 0 }],
          enumerable: true,
          configurable: true,
        };
      }
      return undefined;
    },
  });
  const r = evaluateSignpostProximity(shifting);
  assert.equal(r.ok, true);
  assert.equal(r.activeSign.id, 'a'); // computed from first snapshot (0,0)
  assert.equal(r.activeSign.distance, 1);
  assert.deepEqual(reads, { playerX: 1, playerZ: 1, hostSignposts: 1 });

  // Mutating host objects while later entries are read cannot rewrite
  // already-snapshotted primitives.
  const first = { id: 'first', labelKo: '첫째', x: 1, z: 0 };
  const input = { playerX: 0, playerZ: 0, hostSignposts: null };
  const mutatingList = new Proxy([first, { id: 'second', labelKo: '둘째', x: 4, z: 0 }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '1') {
        first.x = 999;
        input.playerX = 999;
      }
      return Object.getOwnPropertyDescriptor(target, key);
    },
  });
  input.hostSignposts = mutatingList;
  const m = evaluateSignpostProximity(input);
  assert.equal(m.ok, true);
  assert.equal(m.activeSign.id, 'first');
  assert.equal(m.activeSign.distance, 1);
  assert.equal(m.signposts[0].x, 1);
});

test('fails closed on getters, throwing/revoked Proxy, inherited fields', () => {
  let getterCalls = 0;
  const bad = { playerZ: 0 };
  Object.defineProperty(bad, 'playerX', {
    get() { getterCalls += 1; throw new Error('boom'); },
  });
  assert.equal(evaluateSignpostProximity(bad).ok, false);
  assert.equal(getterCalls, 0);

  const throwing = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('trap'); } });
  assert.equal(evaluateSignpostProximity(throwing).ok, false);

  const revoked = Proxy.revocable({ playerX: 0, playerZ: 0 }, {});
  revoked.revoke();
  assert.equal(evaluateSignpostProximity(revoked.proxy).ok, false);

  // Getter inside a host entry: never invoked, fail closed.
  const entry = { id: 'a', labelKo: 'A', z: 0 };
  Object.defineProperty(entry, 'x', {
    get() { getterCalls += 1; return 0; },
  });
  const rEntry = evaluateSignpostProximity({ playerX: 0, playerZ: 0, hostSignposts: [entry] });
  assert.equal(rEntry.ok, false);
  assert.equal(getterCalls, 0);

  // Revoked Proxy as host list / entry.
  const revokedList = Proxy.revocable([{ id: 'a', labelKo: 'A', x: 0, z: 0 }], {});
  revokedList.revoke();
  assert.equal(
    evaluateSignpostProximity({ playerX: 0, playerZ: 0, hostSignposts: revokedList.proxy }).ok,
    false,
  );

  // Inherited coordinates / host list are ignored (own fields only).
  const inherited = Object.create({ playerX: 0, playerZ: 0, hostSignposts: HOST_SIGNPOSTS });
  assert.equal(evaluateSignpostProximity(inherited).ok, false); // no own coords

  for (const input of [null, undefined, 0, 'x', { playerX: Number.NaN, playerZ: 0 },
    { playerX: 0 }, { playerX: '0', playerZ: 0 }]) {
    const r = evaluateSignpostProximity(input);
    assert.equal(r.ok, false);
    assert.equal(r.applied, false);
    assert.equal(r.activeSign, null);
  }
});
