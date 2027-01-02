import test from 'node:test';
import assert from 'node:assert/strict';
import { createArkaWorldSim, restoreArkaWorldSim, VERSION, VERIFIED, APPLIED }
  from '../arka-world-sim-v1.js';

const DEF = {
  seed: 42,
  factions: [
    { id: 'aurelion', name: '아우렐리온', power: 90, festivalDay: 10 },
    { id: 'selene', name: '셀레네', power: 85, festivalDay: 100 },
    { id: 'karkados', name: '카르카도스', power: 60, festivalDay: 190 },
    { id: 'idra', name: '이드라', power: 40, festivalDay: 280 },
  ],
  agents: [
    { id: 'kairos', name: '카이로스', faction: 'aurelion', role: 'knight', diligence: 60, sociability: 10 },
    { id: 'serena', name: '세레나', faction: 'aurelion', role: 'bride', diligence: 30, sociability: 50 },
    { id: 'lucian', name: '루시안', faction: 'selene', role: 'knight', diligence: 20, sociability: -20 },
    { id: 'lumia', name: '루미아', faction: 'selene', role: 'bride', diligence: 40, sociability: 0 },
    { id: 'master', name: '명장', faction: 'karkados', role: 'artisan', diligence: 80, sociability: -40 },
    { id: 'archivist', name: '기록관', faction: 'idra', role: 'archivist', diligence: 50, sociability: -10 },
  ],
  relations: [
    { a: 'aurelion', b: 'selene', value: -60 },
    { a: 'karkados', b: 'idra', value: 40 },
  ],
};
const mk = () => createArkaWorldSim(structuredClone(DEF));

test('version and unverified flags', () => {
  assert.equal(VERSION, '1.0.1');
  assert.equal(VERIFIED, false);
  assert.equal(APPLIED, false);
  const v = mk().view();
  assert.equal(v.verified, false); assert.equal(v.applied, false);
});

test('deterministic: same seed same history, step==bulk', () => {
  const a = mk(), b = mk();
  a.advanceTo(720);
  for (let d = 1; d <= 720; d++) b.advanceTo(d);
  assert.deepEqual(a.view(), b.view());
});

test('bounded advance resumes exactly', () => {
  const a = mk();
  const r = a.advanceTo(1000, { maxDays: 10 });
  assert.deepEqual([r.day, r.complete, r.remaining], [10, false, 990]);
  while (!a.advanceTo(1000, { maxDays: 333 }).complete) {}
  const b = mk(); b.advanceTo(1000);
  assert.deepEqual(a.view(), b.view());
});

test('exactly once: same day no-op, regression rejected', () => {
  const a = mk(); a.advanceTo(30);
  const before = a.view();
  const r = a.advanceTo(30);
  assert.equal(r.complete, true);
  assert.deepEqual(a.view(), before);
  assert.throws(() => a.advanceTo(29), /regression/);
  assert.throws(() => a.advanceTo(-1));
  assert.throws(() => a.advanceTo(1.5));
  assert.throws(() => a.advanceTo(NaN));
});

test('AI life: activities valid, mood/energy bounded over 10 years', () => {
  const a = mk();
  for (let d = 1; d <= 3600; d += 37) {
    a.advanceTo(d);
    for (const ag of a.view().agents) {
      assert.ok(ag.mood >= -100 && ag.mood <= 100);
      assert.ok(ag.energy >= 0 && ag.energy <= 100);
      assert.ok(typeof ag.activity === 'string' && ag.activity.length > 0);
    }
  }
});

test('era flow and year records', () => {
  const a = mk();
  assert.equal(a.view().era, '초제국 붕괴 후');
  a.advanceTo(360 * 55, { maxDays: 3660 });
  while (!a.advanceTo(360 * 55, { maxDays: 3660 }).complete) {}
  const v = a.view();
  assert.equal(v.year, 55);
  assert.equal(v.era, '황혼과 새벽의 대립기');
  assert.ok(v.records.some((r) => r.kind === 'era'));
  assert.ok(v.records.some((r) => r.kind === 'year'));
});

test('festival fires yearly and lifts mood', () => {
  const a = mk();
  a.advanceTo(10); // aurelion festivalDay
  const v = a.view();
  assert.ok(v.records.some((r) => r.kind === 'festival' && r.actors[0] === 'aurelion'));
  assert.equal(v.agents.find((x) => x.id === 'kairos').activity, 'festival');
  a.advanceTo(370);
  assert.equal(a.view().records.filter((r) => r.kind === 'festival' &&
    r.actors[0] === 'aurelion').length, 2);
});

test('war starts at hostile relation and eventually ends', () => {
  const def = structuredClone(DEF);
  def.relations = [{ a: 'aurelion', b: 'selene', value: -100 }];
  const a = createArkaWorldSim(def);
  let sawWar = false, sawPeace = false;
  for (let d = 30; d <= 360 * 20; d += 30) {
    a.advanceTo(d);
    const v = a.view();
    if (v.wars.length) sawWar = true;
    if (v.records.some((r) => r.kind === 'war-end')) { sawPeace = true; break; }
  }
  assert.ok(sawWar, 'war should start');
  assert.ok(sawPeace, 'war should eventually end');
  const rel = a.view().relations.find((r) => r.a === 'aurelion' && r.b === 'selene');
  assert.equal(rel.atWar, false);
});

test('relations stay bounded, war relation pinned -100', () => {
  const a = mk();
  for (let d = 90; d <= 3600; d += 90) {
    a.advanceTo(d);
    for (const r of a.view().relations) {
      assert.ok(r.value >= -100 && r.value <= 100);
      if (r.atWar) assert.equal(r.value, -100);
    }
  }
});

test('save/restore roundtrip and continue identically', () => {
  const a = mk(); a.advanceTo(500);
  const save = JSON.parse(JSON.stringify(a.save()));
  const b = restoreArkaWorldSim(structuredClone(DEF), save);
  assert.deepEqual(b.view(), a.view());
  a.advanceTo(900); b.advanceTo(900);
  assert.deepEqual(b.view(), a.view());
});

test('restore rejects tampered chronicle, wrong definition, rollback', () => {
  const a = mk(); a.advanceTo(400);
  const save = JSON.parse(JSON.stringify(a.save()));
  const tampered = structuredClone(save);
  tampered.records[1].note = '조작된 기록';
  assert.throws(() => restoreArkaWorldSim(structuredClone(DEF), tampered), /hash/);
  const reordered = structuredClone(save);
  [reordered.records[1], reordered.records[2]] =
    [reordered.records[2], reordered.records[1]];
  assert.throws(() => restoreArkaWorldSim(structuredClone(DEF), reordered));
  const otherDef = structuredClone(DEF); otherDef.seed = 7;
  assert.throws(() => restoreArkaWorldSim(otherDef, save), /definition/);
  // rollback: newer sim refuses older save
  const newer = mk(); newer.advanceTo(800);
  assert.throws(() => newer.restoreFrom(save), /rollback/);
  // expectedRevision binding
  assert.throws(() => restoreArkaWorldSim(structuredClone(DEF), save, 999999),
    /revision mismatch/);
  const ok = restoreArkaWorldSim(structuredClone(DEF), save, save.revision);
  assert.equal(ok.day, 400);
});

test('failed restore leaves state byte-identical', () => {
  const a = mk(); a.advanceTo(200);
  const before = JSON.stringify(a.save());
  const bad = JSON.parse(before);
  bad.agentState[0].mood = 9999;
  assert.throws(() => a.restoreFrom(bad));
  assert.equal(JSON.stringify(a.save()), before);
});

test('hostile input: getters, proto keys, proxies, forged flags rejected', () => {
  const evil = structuredClone(DEF);
  Object.defineProperty(evil, 'seed', { get() { throw new Error('boom'); } });
  assert.throws(() => createArkaWorldSim(evil));
  assert.throws(() => createArkaWorldSim(
    JSON.parse('{"seed":1,"__proto__":{"x":1},"factions":[],"agents":[]}')));
  const proxy = new Proxy(structuredClone(DEF), {
    getPrototypeOf() { throw new Error('trap'); },
  });
  assert.throws(() => createArkaWorldSim(proxy));
  // forged verified/applied in definition must not leak into view
  const forged = structuredClone(DEF); forged.verified = true; forged.applied = true;
  const v = createArkaWorldSim(forged).view();
  assert.equal(v.verified, false); assert.equal(v.applied, false);
});

test('definition validation: duplicates, unknown faction/role, caps', () => {
  const dup = structuredClone(DEF); dup.agents.push({ ...dup.agents[0] });
  assert.throws(() => createArkaWorldSim(dup), /duplicate/);
  const badFaction = structuredClone(DEF); badFaction.agents[0].faction = 'nope';
  assert.throws(() => createArkaWorldSim(badFaction));
  const badRole = structuredClone(DEF); badRole.agents[0].role = 'king';
  assert.throws(() => createArkaWorldSim(badRole));
  const badRel = structuredClone(DEF);
  badRel.relations = [{ a: 'aurelion', b: 'aurelion', value: 10 }];
  assert.throws(() => createArkaWorldSim(badRel));
  const huge = structuredClone(DEF);
  huge.agents = Array.from({ length: 513 }, (_, i) => ({
    id: 'a' + i, name: 'x', faction: 'aurelion', role: 'knight' }));
  assert.throws(() => createArkaWorldSim(huge), /agents/);
});

test('view/save are deeply frozen snapshots', () => {
  const a = mk(); a.advanceTo(50);
  const v = a.view();
  assert.throws(() => { v.day = 999; });
  assert.throws(() => { v.agents[0].mood = 999; });
  assert.throws(() => { v.records[0].note = 'x'; });
  const s = a.save();
  assert.throws(() => { s.day = 999; });
  assert.equal(a.day, 50);
});

test('input mutation after create does not affect sim', () => {
  const def = structuredClone(DEF);
  const a = createArkaWorldSim(def);
  def.agents[0].name = '바뀐이름';
  def.factions[0].name = '바뀐세력';
  a.advanceTo(20);
  assert.equal(a.view().agents.find((x) => x.id === 'kairos').name, '카이로스');
});

test('long run: 100 years within caps, chronicle chain intact', () => {
  const a = mk();
  while (!a.advanceTo(36000, { maxDays: 3660 }).complete) {}
  const v = a.view();
  assert.equal(v.year, 100);
  assert.ok(v.records.length <= 20000);
  for (let i = 1; i < v.records.length; i++)
    assert.equal(v.records[i].prev, v.records[i - 1].hash);
  // save/restore at scale
  const b = restoreArkaWorldSim(structuredClone(DEF),
    JSON.parse(JSON.stringify(a.save())));
  assert.deepEqual(b.view(), v);
});

// 닷 HOLD #1040: 같은 revision으로 day=0/records=[] 복원이 성공해
// 시간 롤백 + 연대기 소실이 일어나던 반례 가족 전체를 닫는다.
test('HOLD #1040: same-revision day/records rollback rejected, state intact', () => {
  const a = mk(); a.advanceTo(720);
  const before = JSON.stringify(a.save());
  const save = JSON.parse(before);
  assert.ok(save.records.length > 0);
  const variants = {
    'exact counterexample day=0 records=[]': (s) => { s.day = 0; s.records = []; },
    'records emptied only': (s) => { s.records = []; },
    'day rewound only': (s) => { s.day = 0; },
    'records truncated': (s) => { s.records = s.records.slice(0, 2); },
    'recordSeq rewound': (s) => { s.recordSeq = 0; },
    'checkpointHash forged': (s) => { s.checkpointHash = 'deadbeef'; },
    'lastHash forged': (s) => { s.lastHash = 'deadbeef'; },
    'agent state flipped same revision': (s) => {
      s.agentState[0].mood = s.agentState[0].mood === 100 ? 99 : 100; },
    'relation flipped same revision': (s) => { s.relations[0][1] = 100; },
    'revision/day unbound': (s) => { s.revision = s.day + 1; },
    'integrity removed': (s) => { delete s.integrity; },
    'integrity forged': (s) => { s.integrity = 'deadbeefdeadbeefdeadbeefdeadbeef'; },
    'extra top-level field': (s) => { s.verified = true; },
  };
  for (const [name, mutate] of Object.entries(variants)) {
    const tampered = structuredClone(save); mutate(tampered);
    assert.throws(() => a.restoreFrom(tampered), undefined, name);
    assert.throws(() => restoreArkaWorldSim(structuredClone(DEF), tampered),
      undefined, name + ' (fresh restore)');
    assert.equal(JSON.stringify(a.save()), before, name + ': state byte-identical');
    assert.equal(a.day, 720, name);
    assert.ok(a.view().records.length > 0, name);
  }
  // 동일 revision + 동일 상태는 멱등 복원 허용, 다른 상태는 위에서 전부 거부
  const ok = a.restoreFrom(structuredClone(save));
  assert.equal(ok.restored, true);
  assert.equal(JSON.stringify(a.save()), before);
  // 더 최신 저장을 구 인스턴스에 복원하는 전진 복원은 유지
  const older = mk(); older.advanceTo(100);
  assert.equal(older.restoreFrom(structuredClone(save)).day, 720);
  assert.deepEqual(older.view(), a.view());
});

test('HOLD #1040: recomputed-integrity forgery still rejected', () => {
  // 공격자가 무결성 알고리즘을 알아 재계산해도 구조 바인딩이 막아야 한다.
  const canonical = (v) => Array.isArray(v)
    ? '[' + v.map(canonical).join(',') + ']'
    : v && typeof v === 'object'
      ? '{' + Object.keys(v).sort().map((k) =>
          JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
      : JSON.stringify(v);
  const hashWide = (str) => {
    const one = (seed) => {
      let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
           Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
           Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return (h2 >>> 0).toString(16).padStart(8, '0') +
             (h1 >>> 0).toString(16).padStart(8, '0');
    };
    return one(0) + one(1);
  };
  const reseal = (s) => { const { integrity, ...rest } = s;
    return { ...rest, integrity: hashWide(canonical(rest)) }; };
  const a = mk(); a.advanceTo(720);
  const before = JSON.stringify(a.save());
  const save = JSON.parse(before);
  // fresh=true: 새 인스턴스 복원에서도 구조 바인딩으로 거부돼야 하는 위조.
  // 상태값만 바꾼 재봉인은 무키 해시의 한계로 fresh에서는 구분 불가 —
  // 같은 revision의 살아있는 인스턴스(최신 권위)가 거부하는 것이 계약이다.
  const forgeries = [
    { fresh: true, forge: (s) => { s.records = []; } },
    { fresh: true, forge: (s) => { s.records = s.records.slice(0, 1);
        s.recordSeq = 1; s.lastHash = s.records[0].hash; } },
    { fresh: false, forge: (s) => { s.agentState[0].mood =
        s.agentState[0].mood === 100 ? 99 : 100; } },
    { fresh: true, forge: (s) => { s.day = 0; s.revision = 0;
        s.records = [s.records[0]]; s.recordSeq = 1;
        s.lastHash = s.records[0].hash; } },
  ];
  for (const { fresh, forge } of forgeries) {
    const tampered = structuredClone(save); forge(tampered);
    const sealed = reseal(tampered);
    assert.throws(() => a.restoreFrom(sealed));
    if (fresh)
      assert.throws(() => restoreArkaWorldSim(structuredClone(DEF), sealed));
    assert.equal(JSON.stringify(a.save()), before);
  }
});
