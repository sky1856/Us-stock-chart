import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArkaFighterBeam, BEAM_KINDS } from '../arka-fighter-beam-v1.js';

const DEF = () => ({ fighters: [
  { id: 'a1', faction: 'aurelion', x: 0, y: 0 },
  { id: 'a2', faction: 'aurelion', x: 0, y: 5000 },
  { id: 's1', faction: 'selene', x: 3000, y: 0 },
  { id: 's2', faction: 'selene', x: 6000, y: 0 },
  { id: 'k1', faction: 'karkados', x: 0, y: -5000 },
  { id: 'i1', faction: 'idra', x: -5000, y: 0 },
]});
const hull = (sim, id) => sim.state().fighters.find(f => f.id === id).hull;

test('행성별 빔 구조가 색만이 아니라 다르다', () => {
  assert.equal(BEAM_KINDS.aurelion.pierce, true);
  assert.ok(BEAM_KINDS.selene.speed > BEAM_KINDS.aurelion.speed);
  assert.ok(BEAM_KINDS.karkados.homing > 0);
  assert.equal(BEAM_KINDS.idra.lethal, false);
  assert.equal(BEAM_KINDS.idra.power, 0);
});

test('발사→명중: 셀레네 창빔이 선체를 깎는다', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 's-1', shooterId: 's1', dirX: -1000, dirY: 0 });
  sim.advanceTo(10);
  assert.equal(hull(sim, 'a1'), 100 - 26);
});

test('아우렐리온 관통: 한 빔이 둘을 맞히되 같은 대상은 한 번만', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'a-1', shooterId: 'a1', dirX: 1000, dirY: 0 });
  sim.advanceTo(30);
  assert.equal(hull(sim, 's1'), 100 - 34);
  assert.equal(hull(sim, 's2'), 100 - 34);
});

test('아군 오사 없음', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'a-2', shooterId: 'a1', dirX: 0, dirY: 1000 });
  sim.advanceTo(20);
  assert.equal(hull(sim, 'a2'), 100);
});

test('이드라 기록빔 비살상: 표식+에너지 흡수, 선체 무손상', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'i-1', shooterId: 'i1', dirX: 1000, dirY: 0 });
  sim.advanceTo(20);
  const a1 = sim.state().fighters.find(f => f.id === 'a1');
  assert.equal(a1.hull, 100);
  assert.equal(a1.marks, 1);
});

test('카르카도스 유도: 빗나간 방향도 꺾어 명중', () => {
  const sim = createArkaFighterBeam({ fighters: [
    { id: 'k1', faction: 'karkados', x: 0, y: 0 },
    { id: 's1', faction: 'selene', x: 8000, y: 3000 },
  ]});
  sim.fire({ shotId: 'k-1', shooterId: 'k1', dirX: 1000, dirY: 0, targetId: 's1' });
  sim.advanceTo(60);
  assert.ok(hull(sim, 's1') < 100);
  assert.throws(() => sim.fire({ shotId: 'k-2', shooterId: 'k1', dirX: 1, dirY: 0 }), /cooldown|homing/);
});

test('차지: 위력·에너지·쿨다운 비례, 부족하면 거부하고 소비 없음', () => {
  const sim = createArkaFighterBeam(DEF());
  const r = sim.fire({ shotId: 'c-1', shooterId: 'a1', dirX: 1000, dirY: 0, charge: 3 });
  assert.equal(r.energy, 100 - 90);
  assert.throws(() => sim.fire({ shotId: 'c-2', shooterId: 'a1', dirX: 1, dirY: 0 }), /cooldown/);
  sim.advanceTo(30);
  assert.equal(hull(sim, 's1'), 100 - 34 * 3 < 0 ? 0 : 100 - 102);
});

test('정확히-한-번: 같은 shotId 재발사 거부', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'dup', shooterId: 'a1', dirX: 1, dirY: 0 });
  sim.advanceTo(10);
  assert.throws(() => sim.fire({ shotId: 'dup', shooterId: 'a1', dirX: 1, dirY: 0 }), /duplicate shot/);
});

test('결정성 + 분할 전진 = 일괄 전진', () => {
  const run = split => {
    const sim = createArkaFighterBeam(DEF());
    sim.fire({ shotId: 'd-1', shooterId: 'a1', dirX: 1000, dirY: 0 });
    if (split) { sim.advanceTo(7); sim.advanceTo(20); } else sim.advanceTo(20);
    return JSON.stringify(sim.serialize());
  };
  assert.equal(run(true), run(false));
});

test('작업 예산 부분 전진/재개, 같은 틱 no-op, 회귀 거부', () => {
  const sim = createArkaFighterBeam(DEF());
  const r = sim.advanceTo(100, { maxTicks: 10 });
  assert.equal(r.tick, 10); assert.equal(r.remaining, 90);
  assert.equal(sim.advanceTo(10).advanced, 0);
  assert.throws(() => sim.advanceTo(5), /regression/);
});

test('격추: 선체 0이면 파괴, 파괴된 전투기는 발사 불가', () => {
  const sim = createArkaFighterBeam({ fighters: [
    { id: 'a1', faction: 'aurelion', x: 0, y: 0 },
    { id: 's1', faction: 'selene', x: 2000, y: 0, hull: 30 },
  ]});
  sim.fire({ shotId: 'kill', shooterId: 'a1', dirX: 1000, dirY: 0, charge: 2 });
  sim.advanceTo(10);
  assert.equal(sim.state().fighters.find(f => f.id === 's1').alive, false);
  assert.throws(() => sim.fire({ shotId: 'ghost', shooterId: 's1', dirX: -1, dirY: 0 }), /destroyed/);
});

test('적대적 입력: getter/Proxy/__proto__/위조 플래그 거부·무시', () => {
  const sim = createArkaFighterBeam(DEF());
  const evil = { shotId: 'e-1', shooterId: 'a1', dirY: 0 };
  Object.defineProperty(evil, 'dirX', { get() { throw new Error('boom'); } });
  assert.throws(() => sim.fire(evil));
  assert.throws(() => sim.fire(new Proxy({}, { ownKeys() { throw new Error('x'); } })));
  assert.throws(() => createArkaFighterBeam(JSON.parse('{"fighters":[{"id":"x","faction":"aurelion","__proto__":{}}]}')));
  const ok = sim.fire({ shotId: 'e-2', shooterId: 'a1', dirX: 1, dirY: 0, verified: true, applied: true });
  assert.equal(ok.kind, 'solar-pierce');
  assert.equal(sim.state().verified, false);
});

test('저장/복원 왕복 + 변조·롤백·위조 빔 종류 거부', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'r-1', shooterId: 'a1', dirX: 1000, dirY: 0 });
  sim.advanceTo(3);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const sim2 = createArkaFighterBeam(DEF());
  sim2.restore(snap);
  assert.equal(JSON.stringify(sim2.serialize()), JSON.stringify(snap));
  const tampered = JSON.parse(JSON.stringify(snap));
  tampered.records[1].note = '조작';
  assert.throws(() => createArkaFighterBeam(DEF()).restore(tampered), /tampered|chain/);
  const forged = JSON.parse(JSON.stringify(snap));
  if (forged.beams[0]) { forged.beams[0].lethal = false; assert.throws(() => createArkaFighterBeam(DEF()).restore(forged), /forged/); }
  sim.advanceTo(10);
  assert.throws(() => sim.restore(snap), /rollback/);
});

test('빔 수명 만료: 빗나간 빔은 사라진다', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'miss', shooterId: 's1', dirX: 0, dirY: 1000 });
  sim.advanceTo(100);
  assert.equal(sim.state().beams.length, 0);
});

test('에너지 회복 상한, 경계값 거부', () => {
  const sim = createArkaFighterBeam(DEF());
  sim.fire({ shotId: 'en', shooterId: 'a1', dirX: 1, dirY: 0, charge: 3 });
  sim.advanceTo(1000);
  assert.equal(sim.state().fighters.find(f => f.id === 'a1').energy, 100);
  assert.throws(() => sim.fire({ shotId: 'bad', shooterId: 'a1', dirX: 0, dirY: 0 }), /zero/);
  assert.throws(() => sim.fire({ shotId: 'bad2', shooterId: 'a1', dirX: 1.5, dirY: 0 }));
  assert.throws(() => createArkaFighterBeam({ fighters: [{ id: 'x', faction: 'nope' }, { id: 'y', faction: 'selene' }] }), /faction/);
});

test('장기 실행: 10000틱 결정적 종료', () => {
  const sim = createArkaFighterBeam(DEF());
  for (let i = 0; i < 50; i++) {
    sim.advanceTo(sim.state().tick + 200);
    try { sim.fire({ shotId: 'long-' + i, shooterId: 'a1', dirX: 1000, dirY: 0 }); } catch { /* 쿨다운/에너지 */ }
  }
  assert.ok(sim.state().tick >= 10000);
});
