import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../modules/siege_weapons_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };
const deployTrebuchet = () => {
  let s = S.createState().state;
  s = S.deploy(s, { unitId: 't1', type: 'trebuchet', lane: 0, distance: 8, crew: 5 }).state;
  return S.loadAmmo(s, { unitId: 't1', ammoType: 'stone', qty: 3 }).state;
};

test('표: 병기5종, 사거리/승무원/탄약 정합', () => {
  assert.equal(S.listWeapons().length, 5);
  for (const w of S.listWeapons()) {
    assert.ok(w.minRange <= w.maxRange); assert.ok(w.minCrew <= w.maxCrew);
    assert.ok(w.cooldown >= 1); assert.ok(w.maxHp > 0);
  }
  assert.equal(S.getWeapon('nope'), null);
  assert.equal(S.BLOCK_META.ownsResourceLedger, false);
});
test('배치: 성공/중복 id/위치 점유/미지 타입/승무원 초과', () => {
  const s0 = S.createState().state;
  const s = S.deploy(s0, { unitId: 'r1', type: 'battering_ram', lane: 1, distance: 1, crew: 2 }).state;
  assert.equal(s.units[0].hp, 120); assert.deepEqual(s0.units, []);
  assert.equal(S.deploy(s, { unitId: 'r1', type: 'mangonel', lane: 2, distance: 5, crew: 2 }).reason, 'duplicate-unit');
  assert.equal(S.deploy(s, { unitId: 'r2', type: 'mangonel', lane: 1, distance: 1, crew: 2 }).reason, 'position-occupied');
  assert.equal(S.deploy(s, { unitId: 'r2', type: 'cannon', lane: 2, distance: 5, crew: 2 }).reason, 'unknown-weapon-type');
  assert.equal(S.deploy(s, { unitId: 'r2', type: 'mangonel', lane: 2, distance: 5, crew: 99 }).reason, 'invalid-crew');
  assert.equal(S.deploy(s, { unitId: 'r2', type: 'mangonel', lane: 8, distance: 5, crew: 2 }).reason, 'invalid-lane');
  assert.equal(S.deploy(s, { unitId: 'r2', type: 'mangonel', lane: 2, distance: 5, crew: 2, gold: 5 }).reason, 'resource-ledger-forbidden');
});
test('탄약: 종류 불일치/용량 초과/불요 병기 거부', () => {
  let s = S.deploy(S.createState().state, { unitId: 't1', type: 'trebuchet', lane: 0, distance: 8, crew: 3 }).state;
  assert.equal(S.loadAmmo(s, { unitId: 't1', ammoType: 'bolt', qty: 1 }).reason, 'ammo-type-mismatch');
  assert.equal(S.loadAmmo(s, { unitId: 't1', ammoType: 'stone', qty: 7 }).reason, 'ammo-capacity-exceeded');
  assert.equal(S.loadAmmo(s, { unitId: 't1', ammoType: 'stone', qty: 0 }).reason, 'invalid-qty');
  s = S.deploy(s, { unitId: 'r1', type: 'battering_ram', lane: 1, distance: 1, crew: 2 }).state;
  assert.equal(S.loadAmmo(s, { unitId: 'r1', ammoType: 'stone', qty: 1 }).reason, 'ammo-not-required');
});
test('발사: 트레뷰셋 성벽 피해79(승무원보정·장갑 차감), 탄약/쿨다운 반영', () => {
  const s = deployTrebuchet();
  const r = S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 5 });
  assert.equal(r.ok, true); assert.equal(r.info.damage, 79); assert.equal(r.info.rawDamage, 84);
  assert.equal(r.info.ammoRemaining, 2); assert.equal(r.state.units[0].cooldownRemaining, 5);
  assert.equal(S.fire(r.state, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).reason, 'cooldown-active');
});
test('발사: 충차 성문 피해60, 탄약 불요', () => {
  let s = S.deploy(S.createState().state, { unitId: 'r1', type: 'battering_ram', lane: 0, distance: 1, crew: 2 }).state;
  const r = S.fire(s, { unitId: 'r1', targetKind: 'gate', targetDistance: 0, armor: 0 });
  assert.equal(r.info.damage, 60);
});
test('발사 거부: 승무원 부족/탄약 없음/사거리 밖/너무 가까움/미지 목표', () => {
  let s = S.deploy(S.createState().state, { unitId: 't1', type: 'trebuchet', lane: 0, distance: 8, crew: 2 }).state;
  assert.equal(S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).reason, 'insufficient-crew');
  s = S.setCrew(s, { unitId: 't1', crew: 3 }).state;
  assert.equal(S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).reason, 'out-of-ammo');
  s = S.loadAmmo(s, { unitId: 't1', ammoType: 'stone', qty: 2 }).state;
  assert.equal(S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 7, armor: 0 }).reason, 'target-too-close');
  assert.equal(S.fire(s, { unitId: 't1', targetKind: 'keep', targetDistance: 0, armor: 0 }).reason, 'unknown-target-kind');
  assert.equal(S.fire(s, { unitId: 'zz', targetKind: 'wall', targetDistance: 0, armor: 0 }).reason, 'unknown-unit');
  const far = S.deploy(S.createState().state, { unitId: 'b1', type: 'field_ballista', lane: 0, distance: 12, crew: 1 }).state;
  const far2 = S.loadAmmo(far, { unitId: 'b1', ammoType: 'bolt', qty: 1 }).state;
  assert.equal(S.fire(far2, { unitId: 'b1', targetKind: 'troop', targetDistance: 0, armor: 0 }).reason, 'target-out-of-range');
});
test('피해 최소1: 장갑 과다에도 1', () => {
  const s = deployTrebuchet();
  assert.equal(S.fire(s, { unitId: 't1', targetKind: 'troop', targetDistance: 0, armor: 1000 }).info.damage, 1);
});
test('틱 진행: 쿨다운 감소·재발사, 잘못된 틱 거부', () => {
  let s = S.fire(deployTrebuchet(), { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).state;
  assert.equal(S.advanceTicks(s, 0).reason, 'invalid-ticks');
  assert.equal(S.advanceTicks(s, 1.5).reason, 'invalid-ticks');
  s = S.advanceTicks(s, 5).state;
  assert.equal(s.units[0].cooldownRemaining, 0);
  assert.equal(S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).ok, true);
});
test('손상/수리/파괴: 파괴 후 발사·수리 거부, 제거 가능', () => {
  let s = deployTrebuchet();
  s = S.damageUnit(s, { unitId: 't1', amount: 30 }).state;
  assert.equal(s.units[0].hp, 60);
  const rep = S.repairUnit(s, { unitId: 't1', amount: 999 });
  assert.equal(rep.info.healed, 30); assert.equal(rep.state.units[0].hp, 90);
  assert.equal(S.repairUnit(rep.state, { unitId: 't1', amount: 1 }).reason, 'already-full-hp');
  const dead = S.damageUnit(rep.state, { unitId: 't1', amount: 999 });
  assert.equal(dead.info.destroyed, true); assert.equal(dead.state.units[0].hp, 0);
  assert.equal(S.fire(dead.state, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).reason, 'unit-destroyed');
  assert.equal(S.repairUnit(dead.state, { unitId: 't1', amount: 10 }).reason, 'unit-destroyed');
  assert.equal(S.removeUnit(dead.state, { unitId: 't1' }).ok, true);
});
test('제거: 쿨다운 중 거부', () => {
  const s = S.fire(deployTrebuchet(), { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 0 }).state;
  assert.equal(S.removeUnit(s, { unitId: 't1' }).reason, 'cooldown-active');
});
test('요약: 준비 완료 판정', () => {
  const sum = S.getSummary(deployTrebuchet());
  assert.deepEqual([sum.unitCount, sum.aliveCount, sum.readyCount, sum.totalCrew], [1, 1, 1, 5]);
});
test('스냅샷 복원 + 위조 거부(hp초과/탄약초과/위치중복/파괴+쿨다운)', () => {
  const s = deployTrebuchet();
  const snap = S.snapshotState(s).snapshot;
  assert.deepEqual(S.restoreState(JSON.parse(JSON.stringify(snap))).state, s);
  for (const mutate of [
    (f) => { f.units[0].hp = 999; }, (f) => { f.units[0].ammo = 99; },
    (f) => { f.units[0].crew = 99; }, (f) => { f.units[0].hp = 0; f.units[0].cooldownRemaining = 3; },
    (f) => { f.units.push({ ...f.units[0], unitId: 't2' }); },
  ]) {
    const f = JSON.parse(JSON.stringify(snap)); mutate(f);
    assert.equal(S.restoreState(f).ok, false);
  }
});
test('fail-closed: 손상 state/getter/NaN, 입력 무변형·동결·결정론', () => {
  assert.equal(S.deploy(null, {}).state, null);
  const evil = {}; Object.defineProperty(evil, 'unitId', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(S.deploy(S.createState().state, evil).ok, false);
  const s = deployTrebuchet();
  const a = S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: NaN });
  assert.equal(a.reason, 'invalid-armor'); assert.equal(a.state, s);
  assert.deepEqual(
    S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 5 }),
    S.fire(s, { unitId: 't1', targetKind: 'wall', targetDistance: 0, armor: 5 }));
  assert.equal(Object.isFrozen(s.units), true);
});

const failed = results.filter((r) => !r.pass);
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: S.MODULE_ID, results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ' :: ' + r.error : ''}`); console.log(`${results.length - failed.length}/${results.length} passed`); }
process.exit(failed.length ? 1 : 0);
