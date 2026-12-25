import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../modules/party_squad_formation_v1.js');
const results = [];
const test = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: String(e.message || e) }); } };
const ROSTER = [
  { memberId: 'a', classId: 'warrior' }, { memberId: 'b', classId: 'rogue' },
  { memberId: 'c', classId: 'mage' }, { memberId: 'd', classId: 'ranger' },
];
const mk = () => P.createState({ formationId: 'line', recruitedMembers: ROSTER }).state;
const fullLine = () => {
  let s = mk();
  for (const m of [
    { memberId: 'a', classId: 'warrior', slotIndex: 0 }, { memberId: 'b', classId: 'rogue', slotIndex: 1 },
    { memberId: 'c', classId: 'mage', slotIndex: 2 }, { memberId: 'd', classId: 'ranger', slotIndex: 3 },
  ]) s = P.assign(s, m).state;
  return s;
};

test('메타: #724 확장, 스탯 원장 미소유, 진형5종x슬롯4', () => {
  assert.match(P.BLOCK_META.extends, /#724/);
  assert.equal(P.BLOCK_META.ownsStatLedger, false);
  assert.equal(P.listFormations().length, 5);
  for (const f of P.listFormations()) assert.equal(f.slots.length, 4);
});
test('생성: 기본 line, 미지 진형 거부', () => {
  assert.equal(P.createState().state.formationId, 'line');
  assert.equal(P.createState({ formationId: 'nope' }).reason, 'unknown-formation');
  assert.equal(P.createState({ hp: 10 }).reason, 'stat-ledger-forbidden');
});
test('배치: 첫 멤버=리더, 슬롯 정렬 유지', () => {
  let s = mk();
  s = P.assign(s, { memberId: 'c', classId: 'mage', slotIndex: 2 }).state;
  assert.equal(s.leaderId, 'c');
  s = P.assign(s, { memberId: 'a', classId: 'warrior', slotIndex: 0 }).state;
  assert.deepEqual(s.members.map((m) => m.slotIndex), [0, 2]);
  assert.equal(s.leaderId, 'c');
});
test('배치 거부: 중복 멤버/직업/슬롯, 만석, 범위 밖', () => {
  const s = fullLine();
  assert.equal(P.assign(s, { memberId: 'e', classId: 'warrior', slotIndex: 0 }).reason, 'squad-full');
  const s1 = P.assign(mk(), { memberId: 'a', classId: 'warrior', slotIndex: 0 }).state;
  assert.equal(P.assign(s1, { memberId: 'a', classId: 'mage', slotIndex: 2 }).reason, 'duplicate-member');
  assert.equal(P.assign(s1, { memberId: 'b', classId: 'warrior', slotIndex: 1 }).reason, 'duplicate-class');
  assert.equal(P.assign(s1, { memberId: 'b', classId: 'rogue', slotIndex: 0 }).reason, 'slot-occupied');
  assert.equal(P.assign(s1, { memberId: 'b', classId: 'rogue', slotIndex: 4 }).reason, 'slot-out-of-range');
  assert.equal(P.assign(s1, { memberId: 'b', classId: 'paladin', slotIndex: 1 }).reason, 'unknown-class');
});
test('역할 규칙: 마법사/궁수 전열 금지, 전사 후열 금지', () => {
  const s = mk();
  assert.equal(P.assign(s, { memberId: 'c', classId: 'mage', slotIndex: 0 }).reason, 'role-mismatch');
  assert.equal(P.assign(s, { memberId: 'd', classId: 'ranger', slotIndex: 1 }).reason, 'role-mismatch');
  assert.equal(P.assign(s, { memberId: 'a', classId: 'warrior', slotIndex: 2 }).reason, 'role-mismatch');
  assert.equal(P.assign(s, { memberId: 'b', classId: 'rogue', slotIndex: 0 }).ok, true);
});
test('스탯 원장 입력 거부', () => {
  assert.equal(P.assign(P.createState().state, { memberId: 'a', classId: 'warrior', slotIndex: 0, hp: 100 }).reason, 'stat-ledger-forbidden');
});
test('평가: line 만석 보너스 1150bp 정확 분해', () => {
  const e = P.evaluate(fullLine());
  assert.equal(e.complete, true); assert.equal(e.bonusBp, 1150); assert.equal(e.capped, false);
  assert.deepEqual(e.breakdown, { baseBp: 200, roleFitBp: 400, pairBp: 450, leaderBp: 100 });
  assert.equal(e.frontlineCount, 2);
});
test('평가: 빈 분대 0bp, 부분 배치 비완성', () => {
  assert.equal(P.evaluate(P.createState().state).bonusBp, 0);
  const s = P.assign(mk(), { memberId: 'a', classId: 'warrior', slotIndex: 0 }).state;
  const e = P.evaluate(s);
  assert.equal(e.complete, false); assert.equal(e.bonusBp, 200 + 100 + 100);
});
test('교체: 역할 적합 시만, 부적합 거부·무변경', () => {
  const s = fullLine();
  const bad = P.swapSlots(s, { memberIdA: 'a', memberIdB: 'c' }); // 전사 후열/마법사 전열
  assert.equal(bad.reason, 'role-mismatch'); assert.equal(bad.state, s);
  const ok = P.swapSlots(s, { memberIdA: 'c', memberIdB: 'd' }); // 둘 다 back
  assert.equal(ok.ok, true);
  assert.equal(P.swapSlots(s, { memberIdA: 'a', memberIdB: 'a' }).ok, false);
  assert.equal(P.swapSlots(s, { memberIdA: 'a', memberIdB: 'zz' }).reason, 'unknown-member');
});
test('진형 변경: 전원 역할 적합 시만(부분 변경 금지)', () => {
  const s = fullLine(); // line: front,front,back,back -> shield_wall front,front,mid,mid: mage mid ok, ranger mid ok
  const ok = P.setFormation(s, { formationId: 'shield_wall' });
  assert.equal(ok.ok, true); assert.equal(ok.state.formationId, 'shield_wall');
  assert.equal(P.setFormation(s, { formationId: 'line' }).reason, 'same-formation');
  const bad = P.setFormation(s, { formationId: 'wedge' }); // slot2 flank에 mage 불가
  assert.equal(bad.reason, 'role-mismatch'); assert.equal(bad.state, s);
});
test('리더: 변경/해제 시 최저 슬롯 승계/빈 분대 null', () => {
  let s = fullLine();
  s = P.setLeader(s, { memberId: 'c' }).state;
  assert.equal(s.leaderId, 'c');
  assert.equal(P.setLeader(s, { memberId: 'c' }).reason, 'same-leader');
  assert.equal(P.setLeader(s, { memberId: 'zz' }).reason, 'unknown-member');
  s = P.unassign(s, { memberId: 'c' }).state;
  assert.equal(s.leaderId, 'a');
  for (const id of ['a', 'b', 'd']) s = P.unassign(s, { memberId: id }).state;
  assert.equal(s.leaderId, null); assert.deepEqual(s.members, []);
  assert.equal(P.unassign(s, { memberId: 'a' }).reason, 'unknown-member');
});
test('스냅샷 복원 + 위조 거부(중복직업/리더부재/역할위반/정렬)', () => {
  const s = fullLine();
  const snap = P.snapshotState(s).snapshot;
  assert.deepEqual(P.restoreState(JSON.parse(JSON.stringify(snap))).state, s);
  const f1 = JSON.parse(JSON.stringify(snap)); f1.members[1].classId = 'warrior';
  assert.equal(P.restoreState(f1).ok, false);
  const f2 = JSON.parse(JSON.stringify(snap)); f2.leaderId = 'zz';
  assert.equal(P.restoreState(f2).ok, false);
  const f3 = JSON.parse(JSON.stringify(snap)); f3.members[2].slotIndex = 1; f3.members[1].slotIndex = 2;
  assert.equal(P.restoreState(f3).ok, false);
  const f4 = JSON.parse(JSON.stringify(snap)); f4.members.reverse();
  assert.equal(P.restoreState(f4).ok, false);
});
test('fail-closed: 손상 state/getter throw 없음, 입력 무변형·동결', () => {
  assert.equal(P.assign(null, { memberId: 'a', classId: 'warrior', slotIndex: 0 }).state, null);
  const evil = {}; Object.defineProperty(evil, 'memberId', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(P.assign(P.createState().state, evil).ok, false);
  const s = mk();
  const r = P.assign(s, { memberId: 'a', classId: 'warrior', slotIndex: 0 });
  assert.deepEqual(s.members, []); assert.equal(Object.isFrozen(r.state.members), true);
});
test('결정론: 동일 배치 동일 평가', () => {
  assert.deepEqual(P.evaluate(fullLine()), P.evaluate(fullLine()));
});

test('미영입 멤버 거부: 로스터 없음/미포함/직업 불일치, 무변경', () => {
  const empty = P.createState().state;
  const r1 = P.assign(empty, { memberId: 'a', classId: 'warrior', slotIndex: 0 });
  assert.equal(r1.reason, 'member-not-recruited'); assert.equal(r1.state, empty);
  const s = mk();
  const r2 = P.assign(s, { memberId: 'zz', classId: 'warrior', slotIndex: 0 });
  assert.equal(r2.reason, 'member-not-recruited'); assert.equal(r2.state, s);
  const r3 = P.assign(s, { memberId: 'a', classId: 'mage', slotIndex: 2 }); // a는 warrior로 영입
  assert.equal(r3.reason, 'recruited-class-mismatch'); assert.equal(r3.info.recruitedClassId, 'warrior');
  assert.deepEqual(s.members, []);
});
test('영입 투영 동기화: 동기화 후 배치 가능, 배치 멤버 제거/직업변경 충돌 거부', () => {
  let s = P.createState().state;
  assert.equal(P.assign(s, { memberId: 'a', classId: 'warrior', slotIndex: 0 }).ok, false);
  s = P.syncRecruitedRoster(s, { recruitedMembers: ROSTER }).state;
  s = P.assign(s, { memberId: 'a', classId: 'warrior', slotIndex: 0 }).state;
  const drop = P.syncRecruitedRoster(s, { recruitedMembers: ROSTER.slice(1) });
  assert.equal(drop.reason, 'recruited-roster-conflict'); assert.equal(drop.state, s);
  const reclass = P.syncRecruitedRoster(s, { recruitedMembers: [{ memberId: 'a', classId: 'mage' }, ...ROSTER.slice(1)] });
  assert.equal(reclass.reason, 'recruited-roster-conflict');
  const grown = P.syncRecruitedRoster(s, { recruitedMembers: [...ROSTER, { memberId: 'e', classId: 'warrior' }] });
  assert.equal(grown.ok, true); assert.equal(grown.info.recruitedCount, 5);
  assert.equal(P.syncRecruitedRoster(s, { recruitedMembers: [...ROSTER, ...ROSTER] }).reason, 'invalid-recruited-roster');
  assert.equal(P.syncRecruitedRoster(s, { recruitedMembers: [{ memberId: 'x', classId: 'paladin' }] }).reason, 'invalid-recruited-roster');
  assert.equal(P.syncRecruitedRoster(s, { recruitedMembers: [{ memberId: 'x', classId: 'mage', hp: 1 }] }).reason, 'invalid-recruited-roster');
});
test('영입 투영 정규형: 입력 순서 무관 정렬, 위조 스냅샷(미영입 배치) 거부', () => {
  const s = P.createState({ recruitedMembers: [...ROSTER].reverse() }).state;
  assert.deepEqual(s.recruitedMembers.map((m) => m.memberId), ['a', 'b', 'c', 'd']);
  assert.equal(P.evaluate(fullLine()).recruitedCount, 4);
  const snap = () => JSON.parse(JSON.stringify(P.snapshotState(fullLine()).snapshot));
  const f1 = snap(); f1.recruitedMembers = f1.recruitedMembers.filter((m) => m.memberId !== 'd');
  assert.equal(P.restoreState(f1).ok, false); // d 배치됐으나 미영입
  const f2 = snap(); f2.recruitedMembers[0].classId = 'mage';
  assert.equal(P.restoreState(f2).ok, false); // 직업 불일치
  const f3 = snap(); f3.recruitedMembers.reverse();
  assert.equal(P.restoreState(f3).ok, false); // 비정규 순서
  assert.equal(P.createState({ recruitedMembers: [{ memberId: 'a', classId: 'warrior' }, { memberId: 'a', classId: 'mage' }] }).reason, 'invalid-recruited-roster');
});
const failed = results.filter((r) => !r.pass);
if (process.argv.includes('--json')) console.log(JSON.stringify({ module: P.MODULE_ID, results }));
else { for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ' :: ' + r.error : ''}`); console.log(`${results.length - failed.length}/${results.length} passed`); }
process.exit(failed.length ? 1 : 0);
