import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const Q = createRequire(import.meta.url)('../modules/act2_mine_swamp_quests_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };
const main = (s, stepId, playerLevel) => Q.applyEvent(s, { kind: 'main', stepId, playerLevel });
const sub = (s, questId, playerLevel) => Q.applyEvent(s, { kind: 'subquest', questId, playerLevel });
function playMain(upto = Q.MAIN_STEPS.length) {
  let s = Q.createState().state;
  for (const step of Q.MAIN_STEPS.slice(0, upto)) {
    const r = main(s, step.id, step.minLevel);
    assert.equal(r.ok, true, step.id);
    s = r.state;
  }
  return s;
}

test('카탈로그: 주8(2막4+3막4)·서브4·레벨 단조·최종 Lv24', () => {
  assert.equal(Q.listMainSteps().length, 8);
  assert.equal(Q.listSubquests().length, 4);
  assert.deepEqual(Q.MAIN_STEPS.map((s) => s.act), [2, 2, 2, 2, 3, 3, 3, 3]);
  for (let i = 1; i < 8; i += 1) assert.ok(Q.MAIN_STEPS[i].minLevel > Q.MAIN_STEPS[i - 1].minLevel);
  assert.equal(Q.MAIN_STEPS[7].minLevel, 24);
  assert.equal(Q.RELIC_TIER3.requiredLevel, 24);
});
test('Lv24 유품 재료: 주 체인 지급 합계=요구량 정확히, 서브는 재료 없음', () => {
  const totals = {};
  for (const s of Q.MAIN_STEPS) for (const [m, c] of Object.entries(s.materials)) totals[m] = (totals[m] || 0) + c;
  assert.deepEqual(totals, { steel: 10, blue_gemstone: 3 });
  assert.deepEqual({ ...Q.RELIC_TIER3.materials }, { steel: 10, blue_gemstone: 3 });
  assert.equal(Q.RELIC_TIER3.gold, 600);
  assert.equal(Q.RELIC_TIER3.sourceModule, 'act1_economy_balance_v1');
  // 재료는 Lv24 단계 전에 전부 모인다(자연 지급, 반복 수집 불필요)
  const beforeFinal = playMain(7);
  assert.equal(Q.getSummary(beforeFinal).relicTier3MaterialsComplete, true);
  assert.deepEqual({ ...beforeFinal.materials }, { steel: 10, blue_gemstone: 3 });
  assert.ok(beforeFinal.goldGranted >= 600, 'Lv24 전 누적 골드 지급이 600G 비용을 덮음');
  assert.equal(Q.getSummary(beforeFinal).relicTier3GoldCost, 600);
  assert.equal(Q.getSummary(beforeFinal).relicTier3GoldCoveredByGrants, true);
});
test('찢긴 지도: 조각3(광산·늪지 오두막·침수 사당) 수집 시 해금', () => {
  let s = playMain(6);
  assert.equal(s.tornMapUnlocked, false);
  assert.equal(s.mapFragments.length, 2);
  const r = main(s, 'purify_drowned_shrine', 22);
  assert.equal(r.info.tornMapJustUnlocked, true);
  assert.equal(r.state.tornMapUnlocked, true);
  assert.deepEqual([...r.state.mapFragments].sort(), ['drowned_shrine', 'mine_office', 'swamp_hut']);
  assert.equal(Q.getSummary(r.state).tornMapId, 'torn_map_king_trace');
});
test('전체 체인 완주: 요약·보상 합계·유품 준비 완료', () => {
  const s = playMain();
  const sum = Q.getSummary(s);
  assert.equal(sum.chainComplete, true);
  assert.equal(sum.nextStepId, null);
  assert.equal(sum.progressBasisPoints, 10000);
  assert.equal(sum.xpGranted, Q.MAIN_STEPS.reduce((a, x) => a + x.xp, 0));
  assert.equal(sum.goldGranted, Q.MAIN_STEPS.reduce((a, x) => a + x.gold, 0));
  const last = main(playMain(7), 'follow_torn_map', 24);
  assert.equal(last.info.relicTier3Ready, true);
});
test('건너뛰기 거부: 상태 무변화·기대 단계 안내', () => {
  const s = Q.createState().state;
  const r = main(s, 'defeat_mine_warden', 50);
  assert.equal(r.ok, false); assert.equal(r.reason, 'out-of-order');
  assert.equal(r.info.expectedStepId, 'enter_abandoned_mine');
  assert.equal(r.state, s);
  assert.equal(main(playMain(4), 'follow_torn_map', 50).reason, 'out-of-order');
});
test('레벨 부족 거부, 경계 레벨 허용', () => {
  const s = Q.createState().state;
  assert.equal(main(s, 'enter_abandoned_mine', 15).reason, 'level-too-low');
  assert.equal(main(s, 'enter_abandoned_mine', 16).ok, true);
  assert.equal(main(playMain(7), 'follow_torn_map', 23).reason, 'level-too-low');
});
test('멱등: 완료 주/서브 재전송 무변화·보상 재지급 없음', () => {
  let s = playMain(3);
  const xp = s.xpGranted;
  const again = main(s, 'defeat_mine_warden', 18);
  assert.equal(again.ok, true); assert.equal(again.info.changed, false);
  assert.equal(again.info.idempotent, true); assert.equal(again.state, s);
  assert.equal(again.info.grants.xp, 0); assert.deepEqual(again.info.grants.materials, {});
  assert.equal(s.xpGranted, xp); assert.equal(s.materials.steel, 6);
  s = sub(s, 'lost_miners', 16).state;
  const againSub = sub(s, 'lost_miners', 16);
  assert.equal(againSub.info.changed, false); assert.equal(againSub.state, s);
});
test('서브: 해금 전 거부, 해금 후 완료, 가용 목록', () => {
  const s0 = Q.createState().state;
  assert.equal(sub(s0, 'lost_miners', 50).reason, 'quest-locked');
  assert.deepEqual(Q.getSummary(s0).availableSubquestIds, []);
  const s1 = playMain(1);
  assert.deepEqual(Q.getSummary(s1).availableSubquestIds, ['lost_miners']);
  assert.equal(sub(s1, 'lost_miners', 15).reason, 'level-too-low');
  const done = sub(s1, 'lost_miners', 16);
  assert.equal(done.ok, true); assert.equal(done.info.grants.xp, 300);
  assert.deepEqual(Q.getSummary(done.state).availableSubquestIds, []);
  // 서브 완료가 주 진행/재료/지도에 영향 없음
  assert.equal(done.state.mainStepIndex, 1);
  assert.deepEqual({ ...done.state.materials }, { steel: 0, blue_gemstone: 0 });
});
test('역행/미지 이벤트 거부', () => {
  const s = playMain(2);
  for (const ev of [{ kind: 'revert' }, { kind: 'reset' }, { kind: 'main', stepId: 'nope', playerLevel: 99 },
    { kind: 'subquest', questId: 'nope', playerLevel: 99 }, null, {}, { kind: 'main', stepId: 'clear_collapsed_gallery' }]) {
    const r = Q.applyEvent(s, ev);
    assert.equal(r.ok, false, JSON.stringify(ev));
    assert.equal(r.state, s);
  }
});
test('직렬화 복원: JSON 왕복 동일, 이후 진행 가능', () => {
  let s = sub(playMain(5), 'lost_miners', 20).state;
  const snap = Q.snapshotState(s).snapshot;
  const restored = Q.restoreState(JSON.parse(JSON.stringify(snap)));
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.state, s);
  assert.equal(main(restored.state, 'rescue_swamp_guide', 21).ok, true);
});
test('복원 위조 거부: 재료/지도/보상/서브 해금/인덱스 모순', () => {
  const snap = Q.snapshotState(playMain(3)).snapshot;
  const forge = (fn) => { const c = JSON.parse(JSON.stringify(snap)); fn(c); return Q.restoreState(c).ok; };
  assert.equal(forge((c) => { c.materials.steel = 99; }), false);
  assert.equal(forge((c) => { c.tornMapUnlocked = true; }), false);
  assert.equal(forge((c) => { c.mapFragments = ['mine_office', 'swamp_hut', 'drowned_shrine']; }), false);
  assert.equal(forge((c) => { c.xpGranted += 1; }), false);
  assert.equal(forge((c) => { c.completedSubquestIds = ['leech_harvest']; }), false);
  assert.equal(forge((c) => { c.mainStepIndex = 8; }), false);
  assert.equal(forge((c) => { c.extra = 1; }), false);
  assert.equal(Q.restoreState(null).state, null);
});
test('fail-closed·입력 무변형·동결·결정론·순수성', () => {
  assert.equal(Q.applyEvent(null, { kind: 'main', stepId: 'enter_abandoned_mine', playerLevel: 16 }).state, null);
  const evil = {}; Object.defineProperty(evil, 'kind', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(Q.applyEvent(Q.createState().state, evil).ok, false);
  const s = Q.createState().state;
  const r = main(s, 'enter_abandoned_mine', 16);
  assert.equal(s.mainStepIndex, 0);
  assert.equal(Object.isFrozen(r.state), true);
  assert.equal(Object.isFrozen(r.state.materials), true);
  assert.deepEqual(playMain(), playMain());
  const src = readFileSync(new URL('../modules/act2_mine_swamp_quests_v1.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|\bDate\b|document\.|window\./.test(src));
});

test('닷 반례: Lv 상한 50 — Lv50 허용, Lv51/99 전 단계 거부·무변화', () => {
  assert.equal(Q.MAX_LEVEL, 50);
  const s = Q.createState().state;
  assert.equal(main(s, 'enter_abandoned_mine', 50).ok, true);
  for (const lv of [51, 99]) {
    const r = main(s, 'enter_abandoned_mine', lv);
    assert.equal(r.ok, false); assert.equal(r.reason, 'invalid-level'); assert.equal(r.state, s);
    assert.equal(sub(playMain(1), 'lost_miners', lv).reason, 'invalid-level');
    // 완료 단계 재전송이어도 상한 초과 레벨은 승인되지 않는다
    assert.equal(main(playMain(1), 'enter_abandoned_mine', lv).reason, 'invalid-level');
  }
});
test('닷 반례: mutable 입력 state를 실패/멱등 반환이 동결하지 않음', () => {
  const snap = Q.snapshotState(playMain(3)).snapshot;
  const mutable = JSON.parse(JSON.stringify(snap));
  delete mutable.kind;
  assert.equal(Object.isFrozen(mutable), false);
  const failR = main(mutable, 'follow_torn_map', 50);
  assert.equal(failR.ok, false); assert.equal(failR.state, mutable);
  assert.equal(Object.isFrozen(mutable), false);
  assert.equal(Object.isFrozen(mutable.materials), false);
  const idemR = main(mutable, 'defeat_mine_warden', 18);
  assert.equal(idemR.ok, true); assert.equal(idemR.info.changed, false);
  assert.equal(Object.isFrozen(mutable), false);
  mutable.xpGranted = 12345; // 호출자 소유 객체는 여전히 수정 가능해야 한다
  assert.equal(mutable.xpGranted, 12345);
});
test('구 재료 ID 잔존 없음(정본 steel/blue_gemstone만)', () => {
  const src = readFileSync(new URL('../modules/act2_mine_swamp_quests_v1.js', import.meta.url), 'utf8');
  assert.ok(!/ancient_salt_core|mist_resin|oath_pearl/.test(src));
  assert.deepEqual([...Q.MATERIAL_IDS], ['steel', 'blue_gemstone']);
});

const failed = results.filter((r) => !r.pass);
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: Q.MODULE_ID, results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ' :: ' + r.error : ''}`); console.log(`${results.length - failed.length}/${results.length} passed`); }
process.exit(failed.length ? 1 : 0);
