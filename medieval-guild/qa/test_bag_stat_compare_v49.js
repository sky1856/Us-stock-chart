// PPP1 QA: bag_stat_compare_v49.js — Node 단독 실행 (node qa/test_bag_stat_compare_v49.js)
// 기대값은 모듈 가중치(테스트 가설)로 손계산한 리터럴이다. 본편 통합·실기기 미검증.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERIFICATION_LEVELS, STAT_DEFS, POWER_WEIGHTS, EQUIP_SLOTS,
  compareBagItem, compareBagItems, formatStatDelta, getStatDef, listStats,
} from '../src/rpg/bag_stat_compare_v49.js';

let passed = 0;
let total = 0;
function check(name, fn) {
  total += 1;
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
  }
}
const row = (res, stat) => res.rows.find((r) => r.stat === stat);

// --- 기본 비교: 상승/하락/동일, 단위, 소수점 정확성 ---
// 장착 전투력 = 100*10 + 50*8 + 1000*0.5 + 10.0*12 = 2020
// 후보 전투력 = 120*10 + 40*8 + 1000*0.5 + 12.3*12 = 2167.6, 델타 +147.6
const equipped = { id: 'sword_old', slot: 'weapon', name: '낡은 검', stats: { atk: 100, def: 50, hp: 1000, crit_rate: 10.1 } };
const candidate = { id: 'sword_new', slot: 'weapon', name: '새 검', stats: { atk: 120, def: 40, hp: 1000, crit_rate: 12.3, attack_speed: 1.25 } };
const base = compareBagItem({ equipped, candidate });

check('기본 비교 ok', () => assert.equal(base.ok, true));
check('atk 상승 ▲+20', () => {
  assert.equal(row(base, 'atk').text, '▲+20');
  assert.equal(row(base, 'atk').trend, 'up');
  assert.equal(row(base, 'atk').delta, 20);
});
check('def 하락 ▼-10', () => {
  assert.equal(row(base, 'def').text, '▼-10');
  assert.equal(row(base, 'def').trend, 'down');
});
check('hp 동일', () => {
  assert.equal(row(base, 'hp').text, '동일');
  assert.equal(row(base, 'hp').trend, 'same');
  assert.equal(row(base, 'hp').delta, 0);
});
check('crit_rate 12.3-10.1=2.2 정확 (float 오차 없음)', () => {
  assert.equal(row(base, 'crit_rate').delta, 2.2);
  assert.equal(row(base, 'crit_rate').text, '▲+2.2%');
});
check('후보에만 있는 attack_speed는 0 기준 ▲+1.25', () => {
  assert.equal(row(base, 'attack_speed').from, 0);
  assert.equal(row(base, 'attack_speed').text, '▲+1.25');
});
check('양쪽 다 없는 스탯은 행 없음', () => assert.equal(row(base, 'mp'), undefined));
check('행 순서는 STAT_DEFS 등록 순서', () => {
  assert.deepEqual(base.rows.map((r) => r.stat), ['atk', 'def', 'hp', 'crit_rate', 'attack_speed']);
});
check('summary 카운트와 tradeoff', () => {
  assert.deepEqual(base.summary, { upCount: 3, downCount: 1, sameCount: 1, hasTradeoff: true });
});
check('아이템 전투력/델타 리터럴', () => {
  // 장착 crit 10.1*12=121.2 -> 1000+400+500+121.2=2021.2
  // 후보 1200+320+500+147.6+1.25*400=2667.6, 델타 646.4
  assert.equal(base.itemPowerBefore, 2021.2);
  assert.equal(base.itemPowerAfter, 2667.6);
  assert.equal(base.powerDelta, 646.4);
  assert.equal(base.powerDeltaMilli, 646400);
  assert.equal(base.powerDeltaText, '▲+646.4');
});
check('baseStats 없으면 총전투력=아이템전투력', () => {
  assert.equal(base.powerBefore, base.itemPowerBefore);
  assert.equal(base.powerAfter, base.itemPowerAfter);
});
check('변화율 = 646.4/2021.2*100 = 31.98%', () => assert.equal(base.powerDeltaPercent, 31.98));
check('verdict upgrade', () => assert.equal(base.verdict, 'upgrade'));
check('행별 전투력 기여 합 = 총 델타', () => {
  assert.equal(base.rows.reduce((a, r) => a + r.powerDeltaMilli, 0), base.powerDeltaMilli);
});
check('결과 deep-frozen', () => {
  assert.equal(Object.isFrozen(base), true);
  assert.equal(Object.isFrozen(base.rows), true);
  assert.equal(Object.isFrozen(base.rows[0]), true);
});

// --- baseStats 포함 총 전투력 ---
check('baseStats 포함 총전투력·변화율', () => {
  // base hp 2000 -> +1000. 총 3021.2 -> 3667.6, 델타 646.4, 646.4/3021.2*100=21.396.. -> 21.4
  const res = compareBagItem({ equipped, candidate, baseStats: { hp: 2000 } });
  assert.equal(res.ok, true);
  assert.equal(res.powerBefore, 3021.2);
  assert.equal(res.powerAfter, 3667.6);
  assert.equal(res.powerDelta, 646.4);
  assert.equal(res.powerDeltaPercent, 21.4);
});

// --- 빈 슬롯 / 동일 아이템 스탯 / 다운그레이드 ---
check('빈 슬롯 장착: equip-empty, 전부 0 기준', () => {
  const res = compareBagItem({ equipped: null, candidate });
  assert.equal(res.ok, true);
  assert.equal(res.verdict, 'equip-empty');
  assert.equal(res.equippedId, null);
  assert.equal(res.powerBefore, 0);
  assert.equal(res.powerDeltaPercent, null); // 기준 0 -> Infinity 금지
  assert.equal(row(res, 'atk').text, '▲+120');
});
check('완전 동일 스탯: sidegrade, 전부 동일, 델타 0', () => {
  const twin = { id: 'sword_twin', slot: 'weapon', stats: { atk: 100, def: 50, hp: 1000, crit_rate: 10.1 } };
  const res = compareBagItem({ equipped, candidate: twin });
  assert.equal(res.verdict, 'sidegrade');
  assert.equal(res.powerDelta, 0);
  assert.equal(res.powerDeltaText, '동일');
  assert.equal(res.powerDeltaPercent, 0);
  assert.equal(res.summary.sameCount, 4);
  assert.ok(res.rows.every((r) => r.text === '동일'));
});
check('약한 후보: downgrade, ▼- 표시', () => {
  const weak = { id: 'sword_weak', slot: 'weapon', stats: { atk: 90 } };
  const res = compareBagItem({ equipped, candidate: weak });
  assert.equal(res.verdict, 'downgrade');
  assert.ok(res.powerDelta < 0);
  assert.ok(res.powerDeltaText.startsWith('▼-'));
  assert.equal(row(res, 'def').text, '▼-50'); // 후보에 없으면 0으로 하락
});
check('저주 아이템 음수 스탯 허용, 음수끼리 델타 정확', () => {
  const cursed = { id: 'sword_curse', slot: 'weapon', stats: { atk: -30, crit_rate: -2.5 } };
  const res = compareBagItem({ equipped: null, candidate: cursed });
  assert.equal(res.ok, true);
  assert.equal(row(res, 'atk').text, '▼-30');
  assert.equal(res.powerAfter, -330); // -30*10 + -2.5*12
  assert.equal(res.powerDeltaPercent, null);
});
check('-0은 0으로 정규화되어 동일', () => {
  const res = compareBagItem({
    equipped: { id: 'a1', slot: 'ring_left', stats: { crit_rate: -0 } },
    candidate: { id: 'a2', slot: 'ring_left', stats: { crit_rate: 0 } },
  });
  assert.equal(res.ok, true);
  assert.equal(row(res, 'crit_rate').text, '동일');
  assert.equal(Object.is(row(res, 'crit_rate').from, -0), false);
});
check('소수 경계 0.29/1.10 정확 변환', () => {
  const res = compareBagItem({
    equipped: { id: 'b1', slot: 'weapon', stats: { attack_speed: 1.10 } },
    candidate: { id: 'b2', slot: 'weapon', stats: { attack_speed: 1.39 } },
  });
  assert.equal(row(res, 'attack_speed').delta, 0.29);
  assert.equal(row(res, 'attack_speed').text, '▲+0.29');
});

// --- formatStatDelta 단독 ---
check('formatStatDelta 상승/하락/동일/단위', () => {
  assert.equal(formatStatDelta('atk', 5), '▲+5');
  assert.equal(formatStatDelta('atk', -5), '▼-5');
  assert.equal(formatStatDelta('atk', 0), '동일');
  assert.equal(formatStatDelta('crit_rate', 2.5), '▲+2.5%');
  assert.equal(formatStatDelta('attack_speed', -0.15), '▼-0.15');
});
check('formatStatDelta 잘못된 입력 null', () => {
  assert.equal(formatStatDelta('nope', 5), null);
  assert.equal(formatStatDelta('atk', NaN), null);
  assert.equal(formatStatDelta('atk', 1.5), null);
  assert.equal(formatStatDelta(null, 5), null);
});

// --- 배치 비교/정렬 ---
check('배치 정렬: 전투력 델타 내림차순 + rank/best', () => {
  const res = compareBagItems({
    equipped,
    candidates: [
      { id: 'cand_weak', slot: 'weapon', stats: { atk: 90 } },
      candidate,
      { id: 'cand_mid', slot: 'weapon', stats: { atk: 110, def: 50, hp: 1000, crit_rate: 10.1 } },
    ],
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.ranked.map((r) => r.candidateId), ['sword_new', 'cand_mid', 'cand_weak']);
  assert.deepEqual(res.ranked.map((r) => r.rank), [1, 2, 3]);
  assert.equal(res.bestCandidateId, 'sword_new');
});
check('배치 동률이면 candidateId 오름차순 결정적', () => {
  const res = compareBagItems({
    equipped: null,
    candidates: [
      { id: 'zeta', slot: 'weapon', stats: { atk: 10 } },
      { id: 'alpha', slot: 'weapon', stats: { atk: 10 } },
    ],
  });
  assert.deepEqual(res.ranked.map((r) => r.candidateId), ['alpha', 'zeta']);
});
check('배치 중복 후보 거부', () => {
  const res = compareBagItems({ equipped: null, candidates: [candidate, candidate] });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'duplicate-candidate');
});
check('배치 sparse 배열 거부', () => {
  const sparse = [];
  sparse[1] = candidate; // 0번 구멍
  const res = compareBagItems({ equipped: null, candidates: sparse });
  assert.equal(res.ok, false);
});
check('배치 빈 배열/과다 거부', () => {
  assert.equal(compareBagItems({ equipped: null, candidates: [] }).ok, false);
  const many = Array.from({ length: 201 }, (_, i) => ({ id: `c${i}`, slot: 'weapon', stats: { atk: 1 } }));
  assert.equal(compareBagItems({ equipped: null, candidates: many }).ok, false);
});

// --- fail-closed 오염 입력 ---
check('슬롯 불일치 거부', () => {
  const res = compareBagItem({ equipped, candidate: { id: 'helm1', slot: 'helmet', stats: { def: 10 } } });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'slot-mismatch');
});
check('같은 아이템 id 거부', () => {
  assert.equal(compareBagItem({ equipped, candidate: { ...candidate, id: equipped.id } }).reason, 'same-item');
});
check('미등록 스탯/키/슬롯 거부', () => {
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { luck: 5 } } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { atk: 5 }, hack: 1 } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'cape', stats: { atk: 5 } } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate, extra: 1 }).ok, false);
});
check('NaN/Infinity/문자열 숫자 거부', () => {
  for (const bad of [NaN, Infinity, -Infinity, '100', null, true, undefined]) {
    const res = compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { atk: bad } } });
    assert.equal(res.ok, false, String(bad));
  }
});
check('거대 수치 거부 (상한 초과/1e15)', () => {
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { atk: 100001 } } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { hp: 1e15 } } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { atk: 100000 } } }).ok, true);
});
check('표시 자릿수 넘는 소수 거부', () => {
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { atk: 10.5 } } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { crit_rate: 12.55 } } }).ok, false);
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: { attack_speed: 1.005 } } }).ok, false);
});
check('던지는 getter 미실행 + 거부', () => {
  let called = false;
  const evil = { id: 'x1', slot: 'weapon' };
  Object.defineProperty(evil, 'stats', {
    enumerable: true,
    get() { called = true; throw new Error('boom'); },
  });
  const res = compareBagItem({ equipped: null, candidate: evil });
  assert.equal(res.ok, false);
  assert.equal(called, false);
});
check('중첩 stats getter도 미실행 + 거부', () => {
  let called = false;
  const stats = {};
  Object.defineProperty(stats, 'atk', {
    enumerable: true,
    get() { called = true; return 9999; },
  });
  const res = compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats } });
  assert.equal(res.ok, false);
  assert.equal(called, false);
});
check('프로토타입 키 거부 (__proto__/constructor/prototype)', () => {
  const p1 = JSON.parse('{"id":"x1","slot":"weapon","stats":{"atk":5},"__proto__":{"polluted":1}}');
  assert.equal(compareBagItem({ equipped: null, candidate: p1 }).ok, false);
  const p2 = JSON.parse('{"id":"x1","slot":"weapon","stats":{"constructor":5}}');
  assert.equal(compareBagItem({ equipped: null, candidate: p2 }).ok, false);
  const p3 = { id: 'x1', slot: 'weapon', stats: { atk: 5 } };
  Object.defineProperty(p3, 'prototype', { enumerable: true, value: 1 });
  assert.equal(compareBagItem({ equipped: null, candidate: p3 }).ok, false);
  assert.equal({}.polluted, undefined);
});
check('심볼 키/비열거 키/클래스 인스턴스 거부', () => {
  const sym = { id: 'x1', slot: 'weapon', stats: { atk: 5 }, [Symbol('s')]: 1 };
  assert.equal(compareBagItem({ equipped: null, candidate: sym }).ok, false);
  const hidden = { id: 'x1', slot: 'weapon', stats: { atk: 5 } };
  Object.defineProperty(hidden, 'secret', { enumerable: false, value: 1 });
  assert.equal(compareBagItem({ equipped: null, candidate: hidden }).ok, false);
  class Item { constructor() { this.id = 'x1'; this.slot = 'weapon'; this.stats = { atk: 5 }; } }
  assert.equal(compareBagItem({ equipped: null, candidate: new Item() }).ok, false);
});
check('null-prototype 객체는 허용', () => {
  const item = Object.assign(Object.create(null), { id: 'x1', slot: 'weapon', stats: { atk: 5 } });
  assert.equal(compareBagItem({ equipped: null, candidate: item }).ok, true);
});
check('baseStats 음수/오염 거부', () => {
  assert.equal(compareBagItem({ equipped, candidate, baseStats: { hp: -1 } }).reason, 'base-stats');
  assert.equal(compareBagItem({ equipped, candidate, baseStats: { luck: 1 } }).ok, false);
});
check('빈 스탯 양쪽 거부, 한쪽만 있으면 허용', () => {
  assert.equal(compareBagItem({ equipped: null, candidate: { id: 'x1', slot: 'weapon', stats: {} } }).reason, 'empty-stats');
  const res = compareBagItem({ equipped, candidate: { id: 'x1', slot: 'weapon', stats: {} } });
  assert.equal(res.ok, true);
  assert.equal(res.verdict, 'downgrade');
});
check('입력 형태 오류 fail-closed (null/배열/누락)', () => {
  assert.equal(compareBagItem(null).ok, false);
  assert.equal(compareBagItem([]).ok, false);
  assert.equal(compareBagItem({ candidate }).ok, false);
  assert.equal(compareBagItem({ equipped: null }).ok, false);
  assert.equal(compareBagItems(null).ok, false);
});
check('원본 입력 불변 + frozen 입력 허용', () => {
  const frozenEquipped = Object.freeze({ ...equipped, stats: Object.freeze({ ...equipped.stats }) });
  const frozenCandidate = Object.freeze({ ...candidate, stats: Object.freeze({ ...candidate.stats }) });
  const before = JSON.stringify({ frozenEquipped, frozenCandidate });
  const res = compareBagItem(Object.freeze({ equipped: frozenEquipped, candidate: frozenCandidate }));
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify({ frozenEquipped, frozenCandidate }), before);
});

// --- 메타/규격 ---
check('VERIFICATION_LEVELS', () => {
  assert.deepEqual({ ...VERIFICATION_LEVELS }, {
    module: 'module-qa-only', integration: 'unverified', device: 'unverified',
  });
});
check('STAT_DEFS/POWER_WEIGHTS/EQUIP_SLOTS 정합', () => {
  assert.equal(STAT_DEFS.length, 12);
  assert.equal(EQUIP_SLOTS.length, 12);
  for (const def of STAT_DEFS) assert.equal(POWER_WEIGHTS[def.id], def.powerWeight);
  assert.equal(getStatDef('atk').label, '공격력');
  assert.equal(getStatDef('nope'), null);
  assert.equal(listStats().length, 12);
});
check('소스에 DOM/Math.random 없음', () => {
  const src = readFileSync(new URL('../src/rpg/bag_stat_compare_v49.js', import.meta.url), 'utf8');
  assert.equal(src.includes('Math.random'), false);
  assert.equal(/\bdocument\s*\./.test(src), false);
  assert.equal(/\bwindow\s*\./.test(src), false);
});

console.log(`bag_stat_compare_v49 QA: ${passed}/${total} passed`);
if (passed !== total) process.exit(1);
