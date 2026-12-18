/* rpg_transmog_titles_test.js — node medieval-guild/qa/rpg_transmog_titles_test.js (ESM) */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from '../src/rpg/transmog_titles.js';
import GuildTransmogTitles from '../src/rpg/transmog_titles.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

check('칭호 15종·오라·문장 카탈로그 id 중복 없음, 보너스 키 유효', () => {
  assert.strictEqual(T.TITLES.length, 15);
  assert.ok(T.AURAS.length >= 5 && T.CRESTS.length >= 5);
  T.SLOTS.forEach(slot => {
    const items = T.CATALOGS[slot];
    assert.strictEqual(new Set(items.map(i => i.id)).size, items.length, slot);
    items.forEach(i => {
      assert.ok(i.threshold > 0, i.id);
      assert.ok(T.COUNTER_KEYS.includes(i.metric), i.id + ':' + i.metric);
      Object.keys(i.bonus).forEach(k => assert.ok(T.BONUS_KEYS.includes(k), i.id + ':' + k));
    });
  });
});

check('이벤트로 카운터 누적·임계 해금, 미달은 해금 안 됨', () => {
  const r = T.applyEvent(T.createState(), { id: 'e1', type: 'trade_done' });
  assert.strictEqual(r.applied, true);
  assert.deepStrictEqual(r.newlyUnlocked, [{ slot: 'title', id: 'title_novice' }]);
  const r2 = T.applyEvent(r.state, { id: 'e2', type: 'kill', amount: 9 });
  assert.deepStrictEqual(r2.newlyUnlocked, []);
  assert.strictEqual(r2.state.counters.kills, 9);
});

/* 닷 반례: 같은 이벤트 재처리 멱등 — 카운터·해금·보너스 중복 없음 */
check('같은 이벤트 id 재처리 시 duplicate, 상태·보너스 동일', () => {
  const ev = { id: 'boss-1', type: 'boss_kill', amount: 10 };
  const first = T.applyEvent(T.createState(), ev);
  assert.strictEqual(first.applied, true);
  assert.ok(first.newlyUnlocked.some(u => u.id === 'title_dragonslayer'));
  const equipped = T.equip(first.state, 'title', 'title_dragonslayer').state;
  const bonus1 = T.honorBonus(equipped);
  const second = T.applyEvent(equipped, ev);
  assert.strictEqual(second.applied, false);
  assert.strictEqual(second.duplicate, true);
  assert.deepStrictEqual(second.newlyUnlocked, []);
  assert.strictEqual(second.state.counters.bossKills, 10);
  assert.deepStrictEqual(T.honorBonus(second.state), bonus1);
  const third = T.applyEvent(second.state, ev);
  assert.deepStrictEqual(third.state, second.state);
});

check('저장 기록 중복 id·맵형 해금도 한 번만 합산', () => {
  const dup = {
    unlocked: { title: ['title_novice', 'title_novice'], aura: { aura_ember: true }, crest: [] },
    equipped: { title: 'title_novice', aura: 'aura_ember', crest: null },
    counters: {}, processedEvents: ['x', 'x']
  };
  const once = {
    unlocked: { title: ['title_novice'], aura: ['aura_ember'], crest: [] },
    equipped: { title: 'title_novice', aura: 'aura_ember', crest: null },
    counters: {}, processedEvents: ['x']
  };
  assert.deepStrictEqual(T.normalizeState(dup), T.normalizeState(once));
  assert.deepStrictEqual(T.honorBonus(dup), T.honorBonus(once));
});

/* 반례: 미해금 장착 거부, 상태 불변 */
check('미해금 칭호 장착 거부 (not_unlocked)', () => {
  const s = T.createState();
  const r = T.equip(s, 'title', 'title_abyss_merchant');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'not_unlocked');
  assert.deepStrictEqual(r.state, T.normalizeState(s));
  assert.strictEqual(T.isUnlocked(s, 'title', 'title_abyss_merchant'), false);
});

/* 반례: 미지 슬롯/아이템/이벤트 거부 */
check('미지 슬롯·아이템·이벤트 타입 거부, 기록 안 남음', () => {
  const s = T.createState();
  assert.strictEqual(T.equip(s, 'hat', 'title_novice').reason, 'unknown_slot');
  assert.strictEqual(T.equip(s, 'title', 'title_nope').reason, 'unknown_item');
  assert.strictEqual(T.unlock(s, 'title', 'title_nope').reason, 'unknown_item');
  assert.strictEqual(T.unlock(s, 'hat', 'x').reason, 'unknown_slot');
  assert.strictEqual(T.unequip(s, 'hat').reason, 'unknown_slot');
  const bad = T.applyEvent(s, { id: 'e9', type: 'dance' });
  assert.strictEqual(bad.applied, false);
  assert.strictEqual(bad.reason, 'unknown_type');
  assert.deepStrictEqual(bad.state.processedEvents, []);
  /* 고친 이벤트를 같은 id 로 다시 보내면 적용된다 */
  const fixed = T.applyEvent(bad.state, { id: 'e9', type: 'trade_done' });
  assert.strictEqual(fixed.applied, true);
  assert.strictEqual(T.applyEvent(s, { type: 'kill' }).reason, 'missing_event_id');
  assert.strictEqual(T.applyEvent(s, { id: 'e10', type: 'kill', amount: 0 }).reason, 'invalid_amount');
  assert.strictEqual(T.applyEvent(s, { id: 'e11', type: 'kill', amount: NaN }).reason, 'invalid_amount');
  assert.strictEqual(T.applyEvent(s, null).reason, 'invalid_event');
});

check('미지 해금 id 는 정규화에서 버려지고 미해금 장착은 null 로 떨어진다', () => {
  const s = T.normalizeState({
    unlocked: { title: ['title_nope', 'title_novice'], aura: [], crest: [] },
    equipped: { title: 'title_hunter', aura: 'aura_nope', crest: null },
    counters: { kills: -5, bossKills: NaN, tradesDone: 3.9 },
    processedEvents: ['a', 42, '']
  });
  assert.deepStrictEqual(s.unlocked.title, ['title_novice']);
  assert.deepStrictEqual(s.equipped, { title: null, aura: null, crest: null });
  assert.strictEqual(s.counters.kills, 0);
  assert.strictEqual(s.counters.bossKills, 0);
  assert.strictEqual(s.counters.tradesDone, 3);
  assert.deepStrictEqual(s.processedEvents, ['a']);
});

check('장착 교체·해제·재장착 멱등, 직접 해금 중복 멱등', () => {
  let s = T.createState();
  s = T.unlock(s, 'title', 'title_novice').state;
  const again = T.unlock(s, 'title', 'title_novice');
  assert.strictEqual(again.ok, true);
  assert.strictEqual(again.changed, false);
  s = T.unlock(s, 'title', 'title_haggler').state;
  const e1 = T.equip(s, 'title', 'title_novice');
  assert.strictEqual(e1.changed, true);
  const e2 = T.equip(e1.state, 'title', 'title_novice');
  assert.strictEqual(e2.ok, true);
  assert.strictEqual(e2.changed, false);
  const e3 = T.equip(e2.state, 'title', 'title_haggler');
  assert.strictEqual(e3.state.equipped.title, 'title_haggler');
  const u1 = T.unequip(e3.state, 'title');
  assert.strictEqual(u1.state.equipped.title, null);
  assert.strictEqual(T.unequip(u1.state, 'title').changed, false);
});

/* 명예 보너스 상한: 최상위 3슬롯 장착 시 raw 가 상한을 넘고 capped 에서 멈춤 */
check('명예 보너스 상한 (honorRate/prestige)', () => {
  let s = T.createState();
  s = T.unlock(s, 'title', 'title_abyss_merchant').state;
  s = T.unlock(s, 'aura', 'aura_ashen').state;
  s = T.unlock(s, 'crest', 'crest_abyss').state;
  s = T.equip(s, 'title', 'title_abyss_merchant').state;
  s = T.equip(s, 'aura', 'aura_ashen').state;
  s = T.equip(s, 'crest', 'crest_abyss').state;
  const b = T.honorBonus(s);
  assert.ok(b.raw.honorRate > T.HONOR_CAPS.honorRate, 'raw=' + b.raw.honorRate);
  assert.ok(b.raw.prestige > T.HONOR_CAPS.prestige, 'raw=' + b.raw.prestige);
  assert.strictEqual(b.honorRate, T.HONOR_CAPS.honorRate);
  assert.strictEqual(b.prestige, T.HONOR_CAPS.prestige);
  assert.strictEqual(T.applyHonor(1000, s), Math.floor(1000 * (1 + T.HONOR_CAPS.honorRate)));
  assert.strictEqual(T.applyHonor(1000, { honorRate: 99 }), Math.floor(1000 * (1 + T.HONOR_CAPS.honorRate)));
  assert.strictEqual(T.applyHonor(-50, s), 0);
  assert.strictEqual(T.applyHonor(NaN, s), 0);
  assert.strictEqual(T.applyHonor(1000, T.createState()), 1000);
});

check('evaluateUnlocks 재실행 멱등, progress 파생', () => {
  const s = T.normalizeState({ counters: { tradesDone: 300, kills: 1000 } });
  const first = T.evaluateUnlocks(s);
  assert.ok(first.newlyUnlocked.length > 0);
  const second = T.evaluateUnlocks(first.state);
  assert.deepStrictEqual(second.newlyUnlocked, []);
  assert.deepStrictEqual(second.state, first.state);
  const p = T.progress(first.state);
  assert.strictEqual(p.title.total, 15);
  assert.strictEqual(p.all.unlocked, p.title.unlocked + p.aura.unlocked + p.crest.unlocked);
  assert.strictEqual(p.all.total, T.TITLES.length + T.AURAS.length + T.CRESTS.length);
});

check('입력 state 불변 (순수 함수)', () => {
  const s = T.createState();
  const snapshot = JSON.stringify(s);
  T.applyEvent(s, { id: 'e1', type: 'kill', amount: 100 });
  T.unlock(s, 'title', 'title_novice');
  T.equip(s, 'title', 'title_novice');
  assert.strictEqual(JSON.stringify(s), snapshot);
});

/* RNG 양쪽 형식: 함수형 rng() / 엔진 { next() } */
check('RNG 양쪽 형식 pickRandomUnlocked·rollFloat', () => {
  let s = T.createState();
  s = T.unlock(s, 'title', 'title_novice').state;
  s = T.unlock(s, 'title', 'title_haggler').state;
  const list = T.normalizeState(s).unlocked.title;
  assert.strictEqual(T.pickRandomUnlocked(s, 'title', () => 0), list[0]);
  assert.strictEqual(T.pickRandomUnlocked(s, 'title', { next: () => 0.999 }), list[list.length - 1]);
  assert.strictEqual(T.pickRandomUnlocked(s, 'title', null), null);
  assert.strictEqual(T.pickRandomUnlocked(T.createState(), 'title', () => 0.5), null);
  assert.strictEqual(T.pickRandomUnlocked(s, 'hat', () => 0.5), null);
  assert.strictEqual(T.rollFloat(() => 2), 0.999999999);
  assert.strictEqual(T.rollFloat({ next: () => -1 }), 0);
  assert.strictEqual(T.rollFloat(() => NaN), null);
  assert.strictEqual(T.rollFloat(undefined), null);
});


check('ES module named import, 전역 미생성', () => {
  assert.strictEqual(typeof T.applyEvent, 'function');
  assert.strictEqual(typeof T.equip, 'function');
  assert.strictEqual(GuildTransmogTitles, T.GuildTransmogTitles);
  assert.strictEqual(T.default, GuildTransmogTitles);
  assert.ok(Object.isFrozen(GuildTransmogTitles));
  assert.strictEqual(globalThis.GuildTransmogTitles, undefined);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'rpg', 'transmog_titles.js'), 'utf8');
  assert.ok(!/module\.exports/.test(src));
  assert.ok(!/\bwindow\b/.test(src));
  assert.ok(!/\brequire\s*\(/.test(src));
});

console.log('\n' + passed + ' checks passed');
