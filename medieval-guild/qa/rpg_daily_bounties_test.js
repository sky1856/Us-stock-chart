'use strict';
/* rpg_daily_bounties_test.js — node medieval-guild/qa/rpg_daily_bounties_test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const B = require('../src/rpg/daily_bounties.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

/* 카탈로그/순수성 기본 불변식 */
check('템플릿 id 중복 없음, 목표·보상 범위 정상', () => {
  const all = B.DAILY_TEMPLATES.concat(B.WEEKLY_BOSSES);
  assert.strictEqual(new Set(all.map(t => t.templateId)).size, all.length);
  assert.ok(B.DAILY_TEMPLATES.length >= B.DAILY_COUNT);
  all.forEach(t => {
    assert.ok(t.target[0] > 0 && t.target[1] >= t.target[0], t.templateId);
  });
});

check('소스에 DOM/Math.random/시계 읽기가 없다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/rpg/daily_bounties.js'), 'utf8');
  assert.ok(!/Math\.random/.test(src));
  assert.ok(!/\bdocument\b|\bwindow\.document\b|localStorage/.test(src));
  assert.ok(!/Date\.now|new Date/.test(src));
});

/* 날짜 검증·경계 (닷: 날짜경계) */
check('날짜 검증: 윤년/월말/형식 오류', () => {
  assert.ok(B.parseDate('2028-02-29'));       /* 윤년 */
  assert.strictEqual(B.parseDate('2026-02-29'), null); /* 평년 2/29 없음 */
  assert.strictEqual(B.parseDate('2026-04-31'), null);
  assert.strictEqual(B.parseDate('2026-13-01'), null);
  assert.strictEqual(B.parseDate('2026-00-10'), null);
  assert.strictEqual(B.parseDate('2026-12-32'), null);
  assert.strictEqual(B.parseDate('2026/12/18'), null);
  assert.strictEqual(B.parseDate(''), null);
  assert.strictEqual(B.parseDate(null), null);
  assert.strictEqual(B.parseDate(20261218), null);
  assert.deepStrictEqual(B.generateDaily('2026-02-29'), []);
  assert.strictEqual(B.generateWeekly('garbage'), null);
});

check('날짜 연산: 월말/연말/윤년 경계', () => {
  assert.strictEqual(B.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(B.addDays('2027-01-01', -1), '2026-12-31');
  assert.strictEqual(B.addDays('2028-02-28', 1), '2028-02-29');
  assert.strictEqual(B.addDays('2026-02-28', 1), '2026-03-01');
  assert.strictEqual(B.addDays('2026-01-31', 1), '2026-02-01');
  assert.strictEqual(B.weekdayMon0('2026-12-14'), 0); /* 월 */
  assert.strictEqual(B.weekdayMon0('2026-12-18'), 4); /* 금 */
  assert.strictEqual(B.weekdayMon0('2026-12-20'), 6); /* 일 */
});

check('주 식별자: 일요일은 그 주 월요일, 연말 걸친 주도 동일', () => {
  assert.strictEqual(B.weekKeyOf('2026-12-14'), '2026-12-14'); /* 월 */
  assert.strictEqual(B.weekKeyOf('2026-12-20'), '2026-12-14'); /* 일 */
  assert.strictEqual(B.weekKeyOf('2026-12-21'), '2026-12-21'); /* 다음 월 */
  assert.strictEqual(B.weekKeyOf('2027-01-03'), '2026-12-28'); /* 연말 걸친 주 */
  assert.strictEqual(B.weekKeyOf('2027-01-04'), '2027-01-04');
});

/* 일일 생성·재현성 */
check('일일 3종: 서로 다른 템플릿/id, 목표·보상 범위 내', () => {
  const list = B.generateDaily('2026-12-18', { seed: 'player1' });
  assert.strictEqual(list.length, 3);
  assert.strictEqual(new Set(list.map(b => b.id)).size, 3);
  assert.strictEqual(new Set(list.map(b => b.templateId)).size, 3);
  list.forEach(b => {
    assert.ok(b.id.startsWith('daily:2026-12-18:'), b.id);
    const t = B.DAILY_TEMPLATES.find(x => x.templateId === b.templateId);
    assert.ok(b.target >= t.target[0] && b.target <= t.target[1], b.id);
    assert.ok(b.reward.silver > 0 && b.reward.silver <= B.REWARD_CAPS.silver);
    assert.ok(b.reward.exp > 0 && b.reward.exp <= B.REWARD_CAPS.exp);
  });
});

check('재현성: 같은 날짜+시드는 항상 동일, 이어하기 재생성도 동일 id', () => {
  const a = B.generateDaily('2026-12-18', { seed: 'player1' });
  const b = B.generateDaily('2026-12-18', { seed: 'player1' });
  assert.deepStrictEqual(a, b);
  const w1 = B.generateWeekly('2026-12-18', { seed: 'player1' });
  const w2 = B.generateWeekly('2026-12-18', { seed: 'player1' });
  assert.deepStrictEqual(w1, w2);
});

check('날짜가 바뀌면 id 가 바뀐다 (연말 경계 포함)', () => {
  const today = B.generateDaily('2026-12-31', { seed: 'p' });
  const tomorrow = B.generateDaily('2027-01-01', { seed: 'p' });
  const todayIds = new Set(today.map(b => b.id));
  tomorrow.forEach(b => assert.ok(!todayIds.has(b.id), b.id));
  /* 여러 날짜에 걸쳐 생성 결과가 실제로 달라진다 */
  const signatures = new Set();
  for (let d = 1; d <= 28; d++) {
    const date = '2026-12-' + String(d).padStart(2, '0');
    signatures.add(B.generateDaily(date, { seed: 'p' }).map(b => b.templateId + ':' + b.target).join(','));
  }
  assert.ok(signatures.size > 20, 'signatures=' + signatures.size);
});

check('주간 보스: 같은 주 월~일 동일 id, 다음 주에는 주 식별자 변경', () => {
  const mon = B.generateWeekly('2026-12-14', { seed: 'p' });
  const sun = B.generateWeekly('2026-12-20', { seed: 'p' });
  assert.strictEqual(mon.id, sun.id);
  assert.strictEqual(mon.templateId, sun.templateId);
  assert.strictEqual(mon.target, sun.target);
  assert.ok(mon.id.startsWith('weekly:2026-12-14:boss_'), mon.id);
  assert.ok(mon.reward.itemId);
  const next = B.generateWeekly('2026-12-21', { seed: 'p' });
  assert.ok(next.id.startsWith('weekly:2026-12-21:'), next.id);
  assert.notStrictEqual(next.id, mon.id);
  /* 연말 걸친 주: 2026-12-28(월)~2027-01-03(일) 동일 */
  assert.strictEqual(
    B.generateWeekly('2026-12-31', { seed: 'p' }).id,
    B.generateWeekly('2027-01-03', { seed: 'p' }).id
  );
});

/* RNG 양쪽 호환 */
check('주입 RNG: 함수형과 {next()} 가 같은 수열이면 같은 결과', () => {
  function seq() {
    const values = [0.1, 0.5, 0.9, 0.3, 0.7, 0.2, 0.8, 0.4];
    let i = 0;
    return () => values[i++ % values.length];
  }
  const byFn = B.generateDaily('2026-12-18', { rng: seq() });
  const nextFn = seq();
  const byNext = B.generateDaily('2026-12-18', { rng: { next: nextFn } });
  assert.deepStrictEqual(byFn, byNext);
  assert.strictEqual(B.rollFloat(() => -3), 0);
  assert.ok(B.rollFloat({ next: () => 7 }) < 1);
  assert.strictEqual(B.rollFloat(null), null);
  assert.strictEqual(B.rollFloat(() => NaN), null);
});

/* 진행도 반례: 초과/음수/미지 */
check('진행도: 누적, 목표 초과 클램프, 음수/NaN/0 무변화', () => {
  const bounty = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  let s = B.createState();
  s = B.recordProgress(s, bounty, 1);
  assert.strictEqual(B.bountyStatus(s, bounty).progress, 1);
  s = B.recordProgress(s, bounty, bounty.target * 100); /* 초과 */
  const st = B.bountyStatus(s, bounty);
  assert.strictEqual(st.progress, bounty.target);
  assert.strictEqual(st.remaining, 0);
  assert.strictEqual(st.rate, 1);
  assert.strictEqual(st.complete, true);

  const before = JSON.stringify(s);
  assert.strictEqual(JSON.stringify(B.recordProgress(s, bounty, -5)), before);
  assert.strictEqual(JSON.stringify(B.recordProgress(s, bounty, NaN)), before);
  assert.strictEqual(JSON.stringify(B.recordProgress(s, bounty, 0)), before);
  assert.strictEqual(JSON.stringify(B.recordProgress(s, bounty, '3')), before);
});

check('미지/위조 현상금은 진행·수령 모두 거부', () => {
  const s = B.createState();
  const unknown = { id: 'daily:2026-12-18:no_such', period: 'daily', date: '2026-12-18', templateId: 'no_such', target: 1, reward: { silver: 999 } };
  assert.strictEqual(B.bountyStatus(s, unknown), null);
  assert.deepStrictEqual(B.recordProgress(s, unknown, 10).progress, {});
  const r = B.claimReward(s, unknown);
  assert.strictEqual(r.claimed, false);
  assert.strictEqual(r.reason, 'unknown_bounty');
  assert.strictEqual(r.reward.silver, 0);

  /* 실제 id 에 날짜만 바꿔 붙인 위조 객체 */
  const real = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  const forged = Object.assign({}, real, { date: '2026-12-19' });
  assert.strictEqual(B.bountyStatus(s, forged), null);
  assert.strictEqual(B.claimReward(s, forged).reason, 'unknown_bounty');
  assert.strictEqual(B.claimReward(s, null).reason, 'unknown_bounty');
});

/* 보상 수령·중복 차단 (닷: 이어하기 중복차단) */
check('미완료 수령 차단, 완료 후 수령 시 보상 지급', () => {
  const bounty = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  let s = B.createState();
  let r = B.claimReward(s, bounty, { today: '2026-12-18' });
  assert.strictEqual(r.claimed, false);
  assert.strictEqual(r.reason, 'incomplete');
  assert.strictEqual(r.reward.silver, 0);

  s = B.recordProgress(s, bounty, bounty.target);
  r = B.claimReward(s, bounty, { today: '2026-12-18' });
  assert.strictEqual(r.claimed, true);
  assert.strictEqual(r.reward.silver, bounty.reward.silver);
  assert.strictEqual(r.reward.exp, bounty.reward.exp);
  assert.ok(r.state.claimed.includes(bounty.id));
});

check('같은 날짜 id 중복 수령 차단: 재생성·이어하기·기록 중복 모두', () => {
  const bounty = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  let s = B.recordProgress(B.createState(), bounty, bounty.target);
  const first = B.claimReward(s, bounty, { today: '2026-12-18' });
  assert.strictEqual(first.claimed, true);
  s = first.state;

  /* 같은 객체로 다시 수령 */
  let r = B.claimReward(s, bounty, { today: '2026-12-18' });
  assert.strictEqual(r.claimed, false);
  assert.strictEqual(r.reason, 'already_claimed');
  assert.strictEqual(r.reward.silver, 0);

  /* 이어하기: 저장/복원(JSON) 후 같은 날짜 재생성한 현상금으로 수령 시도 */
  const restored = JSON.parse(JSON.stringify(s));
  const regenerated = B.generateDaily('2026-12-18', { seed: 'p' })
    .find(b => b.id === bounty.id);
  assert.ok(regenerated);
  r = B.claimReward(restored, regenerated, { today: '2026-12-18' });
  assert.strictEqual(r.claimed, false);
  assert.strictEqual(r.reason, 'already_claimed');

  /* 저장 기록에 claimed 가 중복/맵 형태로 들어와도 한 번으로 정규화 */
  const dup = { progress: s.progress, claimed: [bounty.id, bounty.id, bounty.id] };
  assert.deepStrictEqual(B.normalizeState(dup).claimed, [bounty.id]);
  assert.strictEqual(B.claimReward(dup, bounty).reason, 'already_claimed');
  const mapForm = { progress: s.progress, claimed: { [bounty.id]: true } };
  assert.strictEqual(B.claimReward(mapForm, bounty).reason, 'already_claimed');

  /* 수령 후 진행도를 더 쌓아도 다시 받을 수 없다 */
  const more = B.recordProgress(s, bounty, 100);
  assert.strictEqual(B.claimReward(more, bounty).reason, 'already_claimed');
});

check('다음 날 같은 템플릿은 새 id 라 다시 받을 수 있다', () => {
  /* 같은 템플릿이 나오는 날짜를 찾아 날짜 경계 전후를 비교한다 */
  const day1 = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  let day2Bounty = null;
  for (let d = 19; d <= 31 && !day2Bounty; d++) {
    const date = '2026-12-' + d;
    day2Bounty = B.generateDaily(date, { seed: 'p' })
      .find(b => b.templateId === day1.templateId) || null;
    if (day2Bounty) day2Bounty = Object.assign({}, day2Bounty);
  }
  assert.ok(day2Bounty, '같은 템플릿이 다음 날짜들에 나와야 한다');
  assert.notStrictEqual(day2Bounty.id, day1.id);

  let s = B.recordProgress(B.createState(), day1, day1.target);
  s = B.claimReward(s, day1, { today: '2026-12-18' }).state;
  s = B.recordProgress(s, day2Bounty, day2Bounty.target);
  const r = B.claimReward(s, day2Bounty, { today: day2Bounty.date });
  assert.strictEqual(r.claimed, true);
});

check('주간 보스 중복 수령 차단: 같은 주 다른 날 재생성해도 동일 id', () => {
  const mon = B.generateWeekly('2026-12-14', { seed: 'p' });
  let s = B.recordProgress(B.createState(), mon, mon.target);
  const first = B.claimReward(s, mon, { today: '2026-12-14' });
  assert.strictEqual(first.claimed, true);
  assert.strictEqual(first.reward.itemId, mon.reward.itemId);
  const sun = B.generateWeekly('2026-12-20', { seed: 'p' });
  const r = B.claimReward(first.state, sun, { today: '2026-12-20' });
  assert.strictEqual(r.claimed, false);
  assert.strictEqual(r.reason, 'already_claimed');
});

/* 기간 경계 수령 */
check('만료/미래 현상금 수령 차단, 기간 판정', () => {
  const bounty = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  const s = B.recordProgress(B.createState(), bounty, bounty.target);
  assert.strictEqual(B.periodState(bounty, '2026-12-18'), 'active');
  assert.strictEqual(B.periodState(bounty, '2026-12-19'), 'expired');
  assert.strictEqual(B.periodState(bounty, '2026-12-17'), 'future');
  assert.strictEqual(B.claimReward(s, bounty, { today: '2026-12-19' }).reason, 'expired');
  assert.strictEqual(B.claimReward(s, bounty, { today: '2026-12-17' }).reason, 'not_yet_active');
  assert.strictEqual(B.claimReward(s, bounty, { today: 'bad' }).reason, 'invalid_date');

  const boss = B.generateWeekly('2026-12-18', { seed: 'p' });
  const bs = B.recordProgress(B.createState(), boss, boss.target);
  assert.strictEqual(B.periodState(boss, '2026-12-20'), 'active');  /* 같은 주 일요일 */
  assert.strictEqual(B.periodState(boss, '2026-12-21'), 'expired'); /* 다음 주 월요일 */
  assert.strictEqual(B.claimReward(bs, boss, { today: '2026-12-21' }).reason, 'expired');
  assert.strictEqual(B.claimReward(bs, boss, { today: '2026-12-20' }).claimed, true);
});

/* 상태 정규화 반례 */
check('normalizeState: 음수/NaN 진행도·미지 id·중복 정리', () => {
  const bounty = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  const dirty = {
    progress: {
      [bounty.id]: 2.9,
      'daily:2026-12-18:no_such': 5,
      'weekly:2026-12-14:slay_rats': 5, /* 주간 id 에 일일 템플릿 */
      'garbage': 5
    },
    claimed: ['garbage', 'daily:2026-02-29:slay_rats']
  };
  const n = B.normalizeState(dirty);
  assert.deepStrictEqual(n.progress, { [bounty.id]: 2 });
  assert.deepStrictEqual(n.claimed, []);
  assert.deepStrictEqual(B.normalizeState(null), { progress: {}, claimed: [] });
  assert.deepStrictEqual(B.normalizeState('x'), { progress: {}, claimed: [] });
  const neg = { progress: { [bounty.id]: -3 }, claimed: [] };
  assert.deepStrictEqual(B.normalizeState(neg).progress, {});
});

/* 순수성 */
check('입력 state 를 변형하지 않는다', () => {
  const bounty = B.generateDaily('2026-12-18', { seed: 'p' })[0];
  const s = { progress: { [bounty.id]: bounty.target }, claimed: [] };
  const snapshot = JSON.stringify(s);
  B.recordProgress(s, bounty, 5);
  B.claimReward(s, bounty, { today: '2026-12-18' });
  B.bountyStatus(s, bounty);
  B.normalizeState(s);
  assert.strictEqual(JSON.stringify(s), snapshot);
});

check('listWithStatus: 3종 상태 일괄 조회, 미지 항목 제외', () => {
  const list = B.generateDaily('2026-12-18', { seed: 'p' });
  let s = B.recordProgress(B.createState(), list[0], list[0].target);
  const entries = B.listWithStatus(s, list.concat([null, { id: 'x' }]));
  assert.strictEqual(entries.length, 3);
  assert.strictEqual(entries[0].status.claimable, true);
  assert.strictEqual(entries[1].status.claimable, false);
  assert.deepStrictEqual(B.listWithStatus(s, null), []);
});

console.log('\n' + passed + ' checks passed');
