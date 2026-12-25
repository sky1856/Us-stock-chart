// hidden_events_v1.qa.mjs — Node 단독 실행: node hidden_events_v1.qa.mjs
import { readFileSync } from 'node:fs';
import {
  BLOCK_META, EVENT_DEFS, TIME_SLOTS, ZONES, UNLOCK_KEYS, RECIPE_UNLOCK_KEYS,
  createHiddenEventState, listEligible, triggerHiddenEvent,
  unlockKeyForEvent, isRecipeUnlockKey,
  BLUEPRINT_TO_RECIPE_ID, HIDDEN_STATE_VERSION, MAX_TICK, REQUIRED_ITEMS_POLICY,
} from '../src/rpg/hidden_events_v1.mjs';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log('FAIL:', name); }
}
const trig = (input, state) => triggerHiddenEvent(input, state);

// 메타/정의
check('BLOCK_META 동결', Object.isFrozen(BLOCK_META));
check('EVENT_DEFS 동결', Object.isFrozen(EVENT_DEFS) && EVENT_DEFS.every((d) => Object.isFrozen(d) && Object.isFrozen(d.rewards)));
check('이벤트 8종 이상', EVENT_DEFS.length >= 8);
check('시간대 4종', JSON.stringify(TIME_SLOTS) === JSON.stringify(['dawn', 'day', 'sunset', 'night']));
check('구역 9종', ZONES.length === 9);
check('전 구역 커버', ZONES.every((z) => EVENT_DEFS.some((d) => d.zones.includes(z))));
check('전 시간대 커버', TIME_SLOTS.every((t) => EVENT_DEFS.some((d) => d.times.includes(t))));
check('필수 이벤트 존재', ['night_messenger', 'fountain_wish', 'rusted_royal_crest', 'campfire_rumor']
  .every((id) => EVENT_DEFS.some((d) => d.id === id)));
check('해금키 계약 rusted', UNLOCK_KEYS.rusted_royal_crest === 'event:rusted_royal_crest');
check('해금키 전부 event: 접두사', RECIPE_UNLOCK_KEYS.every((k) => /^event:[a-z_]+$/.test(k)));
check('unlockKeyForEvent 일치', unlockKeyForEvent('market_shadow_dealer') === 'event:market_shadow_dealer');
check('unlockKeyForEvent 없음=null', unlockKeyForEvent('fountain_wish') === null && unlockKeyForEvent('nope') === null);
check('isRecipeUnlockKey', isRecipeUnlockKey('event:bridge_toll_ghost') && !isRecipeUnlockKey('bridge_toll_ghost'));

// 밤의 전령 (1회한정)
let s0 = createHiddenEventState();
const r1 = trig({ time: 'night', zone: 'gate', tick: 10, triggerId: 't-1', eventId: 'night_messenger' }, s0);
check('밤의전령 발동', r1.ok && r1.triggered && r1.event.id === 'night_messenger');
check('밤의전령 단서/소문 보상', r1.rewards.clues.includes('night_messenger_mark') && r1.rewards.rumors.length === 1);
check('원본 state 변형0', Object.keys(s0.triggered).length === 0 && Object.keys(s0.seenTriggerIds).length === 0);
const r1dup = trig({ time: 'night', zone: 'gate', tick: 11, triggerId: 't-1', eventId: 'night_messenger' }, r1.state);
check('같은 triggerId 멱등(보상 재지급0)', r1dup.duplicate && !r1dup.triggered && r1dup.rewards.clues.length === 0);
check('멱등 후 카운트 불변', r1dup.state.triggered.night_messenger.count === 1);
const r1again = trig({ time: 'night', zone: 'gate', tick: 99, triggerId: 't-2', eventId: 'night_messenger' }, r1.state);
check('1회한정 차단', !r1again.triggered && r1again.reason === 'once_done');
check('잘못된 시간 차단', trig({ time: 'day', zone: 'gate', tick: 1, triggerId: 't-3', eventId: 'night_messenger' }, createHiddenEventState()).reason === 'time');
check('잘못된 구역 차단', trig({ time: 'night', zone: 'inn', tick: 1, triggerId: 't-4', eventId: 'night_messenger' }, createHiddenEventState()).reason === 'zone');

// 분수대 소원 (아이템 조건 + 쿨다운)
check('아이템 없으면 차단', trig({ time: 'dawn', zone: 'plaza', tick: 0, triggerId: 'f-0', eventId: 'fountain_wish', items: {} }, createHiddenEventState()).reason === 'missing_item:lucky_coin');
const f1 = trig({ time: 'sunset', zone: 'plaza', tick: 0, triggerId: 'f-1', eventId: 'fountain_wish', items: { lucky_coin: 1 } }, createHiddenEventState());
check('분수대소원 발동+재료', f1.triggered && f1.rewards.materials[0].id === 'moon_shard');
check('쿨다운 차단', trig({ time: 'dawn', zone: 'plaza', tick: 23, triggerId: 'f-2', eventId: 'fountain_wish', items: ['lucky_coin'] }, f1.state).reason === 'cooldown');
check('쿨다운 만료 후 재발동', trig({ time: 'dawn', zone: 'plaza', tick: 24, triggerId: 'f-3', eventId: 'fountain_wish', items: [{ id: 'lucky_coin', qty: 1 }] }, f1.state).triggered);

// 녹슨 왕실 문장 (단서+아이템, 전설 도면 해금키)
check('단서 없으면 차단', trig({ time: 'night', zone: 'ruins', tick: 0, triggerId: 'c-0', eventId: 'rusted_royal_crest', items: { rusted_crest: 1 } }, createHiddenEventState()).reason === 'missing_clue:crest_fragment');
const c1 = trig({ time: 'sunset', zone: 'ruins', tick: 5, triggerId: 'c-1', eventId: 'rusted_royal_crest', clues: ['crest_fragment'], items: { rusted_crest: 1 } }, createHiddenEventState());
check('왕실문장 도면+해금키', c1.triggered && c1.rewards.blueprints[0].id === 'royal_crest_blade'
  && c1.unlockKeys[0] === 'event:rusted_royal_crest' && isRecipeUnlockKey(c1.unlockKeys[0]));

// 모닥불 뒷소문 (보스 약점)
const b1 = trig({ time: 'night', zone: 'camp', tick: 3, triggerId: 'b-1', eventId: 'campfire_rumor', clues: ['boss_track'] }, createHiddenEventState());
check('모닥불 보스약점 단서', b1.triggered && b1.rewards.clues.includes('boss_weakness_fire') && b1.rewards.rumors.length === 1);

// 재방문 플래그
check('재방문 필요 차단(첫방문)', trig({ time: 'night', zone: 'inn', tick: 0, triggerId: 'i-1', eventId: 'inn_bard_verse', visitCount: 1 }, createHiddenEventState()).reason === 'revisit_required');
check('재방문 시 발동', trig({ time: 'sunset', zone: 'inn', tick: 0, triggerId: 'i-2', eventId: 'inn_bard_verse', visitCount: 2 }, createHiddenEventState()).triggered);
check('첫방문 전용 차단(재방문)', trig({ time: 'dawn', zone: 'gate', tick: 0, triggerId: 'g-1', eventId: 'gate_dawn_patrol', visitCount: 2 }, createHiddenEventState()).reason === 'first_visit_only');

// eventId 미지정 자동 선택 + listEligible
const auto = trig({ time: 'night', zone: 'river', tick: 7, triggerId: 'a-1', items: { empty_vial: 1 } }, createHiddenEventState());
check('자동 선택 발동', auto.triggered && auto.event.id === 'river_moon_mirror');
const elig = listEligible({ time: 'night', zone: 'gate', tick: 0 }, createHiddenEventState());
check('listEligible', elig.ok && elig.eligible.includes('night_messenger') && elig.blocked.length > 0);
check('listEligible 상태 불변', Object.keys(elig.state.triggered).length === 0);

// 결정론: 같은 입력/새 상태 -> 같은 결과
const dA = trig({ time: 'night', zone: 'market', tick: 1, triggerId: 'det-1', eventId: 'market_shadow_dealer', clues: ['shadow_mark'], items: { shadow_token: 1 } }, createHiddenEventState());
const dB = trig({ time: 'night', zone: 'market', tick: 1, triggerId: 'det-1', eventId: 'market_shadow_dealer', clues: ['shadow_mark'], items: { shadow_token: 1 } }, createHiddenEventState());
check('결정론 동일 결과', JSON.stringify(dA) === JSON.stringify(dB));
const src = readFileSync(new URL('../src/rpg/hidden_events_v1.mjs', import.meta.url), 'utf8');
check('무작위 API 미사용', !src.includes('Math' + '.random'));

// 입력 원본 변형0 (items/clues)
const itemsIn = { lucky_coin: 2 };
const cluesIn = ['crest_fragment'];
trig({ time: 'dawn', zone: 'plaza', tick: 0, triggerId: 'm-1', eventId: 'fountain_wish', items: itemsIn, clues: cluesIn }, createHiddenEventState());
check('input items/clues 변형0', itemsIn.lucky_coin === 2 && cluesIn.length === 1);

// fail-closed: throw 0
const badInputs = [null, undefined, 42, 'x', [], {}, { time: 'noon', zone: 'plaza', tick: 0, triggerId: 'x' },
  { time: 'dawn', zone: 'plaza', tick: -1, triggerId: 'x' },
  { time: 'dawn', zone: 'plaza', tick: 0 },
  { time: 'dawn', zone: 'plaza', tick: 0, triggerId: '__proto__' },
  { time: 'dawn', zone: 'plaza', tick: 0, triggerId: 'x', eventId: 'unknown_event' },
  { time: 'dawn', zone: 'plaza', tick: 0, triggerId: 'x', clues: 'not-array' },
  { time: 'dawn', zone: 'plaza', tick: 0, triggerId: 'x', items: { lucky_coin: -1 } }];
let threw = false;
let allClosed = true;
for (const bad of badInputs) {
  try {
    const r = trig(bad, createHiddenEventState());
    if (r.ok || r.triggered) allClosed = false;
  } catch { threw = true; }
}
check('불량 입력 fail-closed throw0', !threw && allClosed);
check('불량 state fail-closed', trig({ time: 'dawn', zone: 'plaza', tick: 0, triggerId: 's-1' }, 'junk').ok === false);

// getter 방어
const evil = { zone: 'plaza', tick: 0, triggerId: 'e-1' };
Object.defineProperty(evil, 'time', { enumerable: true, get() { throw new Error('boom'); } });
let evilResult = null;
try { evilResult = trig(evil, createHiddenEventState()); } catch { evilResult = null; }
check('던지는 getter 방어', evilResult !== null && evilResult.ok === false && !evilResult.triggered);

// 프로토타입 오염 방어
const polluted = JSON.parse('{"time":"dawn","zone":"plaza","tick":0,"triggerId":"p-1","items":{"__proto__":1}}');
const pr = trig(polluted, createHiddenEventState());
check('__proto__ 아이템 차단', pr.ok === false && ({}).polluted === undefined);
const pollutedState = JSON.parse('{"triggered":{"__proto__":{"count":9,"lastTick":0}},"seenTriggerIds":{"__proto__":{"eventId":"fountain_wish","tick":0}}}');
const ps = trig({ time: 'dawn', zone: 'plaza', tick: 0, triggerId: 'p-2', eventId: 'fountain_wish', items: { lucky_coin: 1 } }, pollutedState);
check('오염 state fail-closed (DOT)', ps.ok === false && ps.reason === 'invalid_state'
  && !ps.triggered && ps.state === null && ({}).count === undefined);

// 보상 복사본: 반환값 수정이 정의에 영향 없음
c1.rewards.materials[0].qty = 999;
check('보상 복사본 격리', EVENT_DEFS.find((d) => d.id === 'rusted_royal_crest').rewards.materials[0].qty === 2);


// --- DOT HOLD: 원장 오염 / tick overflow / blueprint 매핑 ---
check('state version 2', createHiddenEventState().version === HIDDEN_STATE_VERSION
  && HIDDEN_STATE_VERSION === 2 && BLOCK_META.version === '1.1.0');
// (1) count 를 문자열 '1' 로 오염 -> 재지급 없이 invalid_state
const countCorrupt = JSON.parse(JSON.stringify(r1.state));
countCorrupt.triggered.night_messenger.count = '1';
const cc = trig({ time: 'night', zone: 'gate', tick: 12, triggerId: 't-2b', eventId: 'night_messenger' }, countCorrupt);
check('DOT count 문자열 오염 fail-closed', cc.ok === false && cc.reason === 'invalid_state'
  && !cc.triggered && cc.rewards.clues.length === 0 && cc.state === null);
for (const [label, mutate] of [
  ['version 1', (st) => { st.version = 1; }],
  ['version 누락', (st) => { delete st.version; }],
  ['receipt 유실', (st) => { delete st.receipts['t-1']; }],
  ['seen 유실', (st) => { delete st.seenTriggerIds['t-1']; }],
  ['triggered 유실', (st) => { delete st.triggered.night_messenger; }],
  ['count 불일치', (st) => { st.triggered.night_messenger.count = 2; }],
  ['lastTick 불일치', (st) => { st.triggered.night_messenger.lastTick = 11; }],
  ['receipt 보상 위조', (st) => { st.receipts['t-1'].rewards.clues = ['forged']; }],
  ['미지 이벤트 레코드', (st) => { st.triggered.unknown_event = { count: 1, lastTick: 1 }; }],
  ['추가 필드', (st) => { st.extra = {}; }],
  ['레코드 추가 필드', (st) => { st.triggered.night_messenger.extra = 1; }],
]) {
  const corrupted = JSON.parse(JSON.stringify(r1.state));
  mutate(corrupted);
  const r = trig({ time: 'night', zone: 'gate', tick: 12, triggerId: 't-x', eventId: 'night_messenger' }, corrupted);
  check(`DOT 오염 ${label} fail-closed`, r.ok === false && r.reason === 'invalid_state' && !r.triggered);
}
// 같은 triggerId + 다른 eventId = conflict (기존 이벤트를 duplicate 로 반환하지 않음)
const conflict = trig({ time: 'night', zone: 'camp', tick: 12, triggerId: 't-1', eventId: 'campfire_rumor', clues: ['boss_track'] }, r1.state);
check('DOT triggerId conflict', conflict.ok === false && conflict.reason === 'trigger_id_conflict'
  && conflict.conflict.existingEventId === 'night_messenger'
  && conflict.conflict.requestedEventId === 'campfire_rumor'
  && conflict.rewards.clues.length === 0);
// duplicate 는 receipt 대조용 반환, rewards 는 비어 재지급 없음
check('duplicate receipt 반환+보상0', r1dup.receipt.triggerId === 't-1'
  && r1dup.receipt.grantStatus === 'spec_issued_not_applied'
  && JSON.stringify(r1dup.receipt.rewards.clues) === JSON.stringify(['night_messenger_mark']));
const reloaded = JSON.parse(JSON.stringify(r1.state));
const dupReload = trig({ time: 'night', zone: 'gate', tick: 20, triggerId: 't-1', eventId: 'night_messenger' }, reloaded);
check('JSON reload 후 duplicate 유지', dupReload.duplicate && !dupReload.triggered);
// (2) tick safe-integer / overflow / 단조성
check('DOT MAX_SAFE+128 tick 차단',
  trig({ time: 'night', zone: 'gate', tick: Number.MAX_SAFE_INTEGER + 128, triggerId: 'big-1', eventId: 'night_messenger' }, createHiddenEventState()).ok === false);
check('DOT MAX_TICK+1 차단',
  trig({ time: 'night', zone: 'gate', tick: MAX_TICK + 1, triggerId: 'big-2', eventId: 'night_messenger' }, createHiddenEventState()).ok === false);
check('MAX_TICK 발동 가능',
  trig({ time: 'night', zone: 'gate', tick: MAX_TICK, triggerId: 'big-3', eventId: 'night_messenger' }, createHiddenEventState()).triggered);
check('tick 역행 차단', (() => {
  const r = trig({ time: 'dawn', zone: 'plaza', tick: 5, triggerId: 'reg-1', eventId: 'fountain_wish', items: { lucky_coin: 1 } }, r1.state);
  return r.ok === false && r.reason === 'tick_regressed' && !r.triggered;
})());
check('listEligible 오염 state fail-closed',
  listEligible({ time: 'night', zone: 'gate', tick: 0 }, countCorrupt).reason === 'invalid_state');
// (3) blueprint -> recipeId 매핑 (forge 와 동일 표 고정) + requiredItems 정책
check('blueprint 매핑 정확', JSON.stringify({ ...BLUEPRINT_TO_RECIPE_ID }) === JSON.stringify({
  royal_crest_blade: 'bell_tower_rally_shield',
  quenched_edge: 'mist_monastery_fire_rune_staff',
  shadow_weave_cloak: 'ash_inn_assassin_dagger',
  oathbound_guard: null,
}));
check('보상 blueprint recipeId 포함', c1.rewards.blueprints[0].recipeId === 'bell_tower_rally_shield'
  && c1.receipt.rewards.blueprints[0].recipeId === 'bell_tower_rally_shield');
check('requiredItems 소유확인만 정책', REQUIRED_ITEMS_POLICY === 'check_only_not_consumed'
  && BLOCK_META.requiredItemsPolicy === REQUIRED_ITEMS_POLICY
  && f1.requiredItemsPolicy === REQUIRED_ITEMS_POLICY);

console.log(`hidden_events_v1 QA: ${pass}/${pass + fail} checks passed`);
process.exit(fail === 0 ? 0 : 1);
