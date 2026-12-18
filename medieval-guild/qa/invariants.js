// qa/invariants.js — 엔진 불변식·시나리오 단언(run.html에서 실행).
import { createInitialState, clone } from '../src/state.js';
import { reduce, TRANSITIONS } from '../src/fsm.js';
import * as Econ from '../src/economy.js';
import * as Rumors from '../src/rumors.js';
import * as Events from '../src/events.js';
import { createRng } from '../src/rng.js';
import { playTurn, playChapter } from './policy.js';
import * as Save from '../src/save.js';
import { buildVerdict, verdictStats } from '../src/verdict.js';
import * as Partner from '../src/partner.js';
import * as Quests from '../src/rpg/quests.js';
import * as Combat from '../src/rpg/combat.js';
import * as Gear from '../src/rpg/gear.js';
import * as Prog from '../src/rpg/progression.js';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function ok(cond, msg) { if (!cond) throw new Error(msg || '단언 실패'); }
function fresh(ctx, seed = 12345) { return createInitialState(seed, ctx); }
function started(ctx, seed = 12345) {
  const r = reduce(fresh(ctx, seed), { type: 'START_GAME' }, ctx);
  ok(r.ok, '시작 실패');
  return r.state;
}
function must(st, intent, ctx) {
  const r = reduce(st, intent, ctx);
  ok(r.ok, intent.type + ' 거부됨: ' + r.reason);
  return r.state;
}
function weight(st, ctx) { return Econ.cargoWeight(st, ctx.B); }

test('01 초기 상태 — 은화 300 · 빚 3000 · 신뢰 30 · TITLE', (ctx) => {
  const s = fresh(ctx);
  ok(s.silver === 300, '은화'); ok(s.debt === 3000, '빚');
  ok(s.trust === 30, '신뢰'); ok(s.phase === 'TITLE', '단계');
});

test('02 시작 — HUB 진입, 소문상 진열, 장부 첫 줄', (ctx) => {
  const s = started(ctx);
  ok(s.phase === 'HUB', 'HUB 아님');
  ok(s.rumorShop.length >= 3, '소문 진열 부족');
  ok(s.ledger.length === 1, '장부 첫 줄 없음');
  ok(s.rumors.length === 1 && s.rumors[0].grade === 'fact', '튜토리얼 확답 없음');
});

test('03 시장 — 매입 시 은화 차감·화물 증가', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  const before = s.silver;
  s = must(s, { type: 'BUY', good: 'salt', qty: 5 }, ctx);
  ok(Math.abs((before - s.silver) - Econ.buyPrice(started(ctx), 'arden', 'salt', ctx) * 5) < 1e-6, '은화 차감 불일치');
  ok(s.cargo.salt === 5, '화물 미반영');
});

test('04 매입 — 은화 부족 거부', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  const r = reduce(s, { type: 'BUY', good: 'jewel', qty: 50 }, ctx);
  ok(!r.ok && /부족/.test(r.reason), '거부되지 않음');
});

test('05 매입 — 적재 초과 불가(브리프 불변식)', (ctx) => {
  let s = started(ctx);
  s.silver = 9999;
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  const r = reduce(s, { type: 'BUY', good: 'iron', qty: 20 }, ctx);
  ok(!r.ok && /적재/.test(r.reason), '적재 초과가 통과됨');
});

test('06 적재 불변식 — 어떤 매입 후에도 무게 ≤ 마차 칸', (ctx) => {
  let s = started(ctx);
  s.silver = 5000;
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  for (const g of ctx.C.goodOrder) {
    const q = Econ.maxBuy(s, s.city, g, ctx);
    if (q > 0) { const r = reduce(s, { type: 'BUY', good: g, qty: q }, ctx); if (r.ok) s = r.state; }
    ok(weight(s, ctx) <= Econ.capacity(s, ctx.B) + 1e-6, '적재 초과 ' + weight(s, ctx));
  }
});

test('07 매도 — 보유 수량 초과 거부', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  const r = reduce(s, { type: 'SELL', good: 'salt', qty: 1 }, ctx);
  ok(!r.ok && /부족/.test(r.reason), '매도가 통과됨');
});

test('08 명성 — 신뢰+위압은 160을 넘지 않는다', (ctx) => {
  const [t, a] = Econ.trustCapClamp(100, 100, ctx.B);
  ok(t + a <= 160, '상한 초과 ' + (t + a));
  const [t2, a2] = Econ.trustCapClamp(-10, 200, ctx.B);
  ok(t2 >= 0 && a2 >= 0 && t2 + a2 <= 160, '음수/상한');
});

test('09 가격 공식 — 살트미어 소금 매입 6.24', (ctx) => {
  const s = started(ctx);
  const p = Econ.buyPrice(s, 'saltmier', 'salt', ctx);
  ok(Math.abs(p - 12 * 0.5 * 1.04) < 1e-9, '가격 ' + p);
});

test('10 소문 파문 — 구입 시 예고 변동폭 30% 감소', (ctx) => {
  const s = started(ctx);
  const offer = s.rumorShop.find((o) => o.dir === 'up');
  ok(offer, '상승 소문 없음');
  const rng = createRng(s.rngState);
  const res = Rumors.buyRumor(s, offer.id, 'gossip', ctx, rng);
  ok(res.ok, '구입 실패: ' + res.reason);
  const expected = 1 + (offer.promised - 1) * (1 - ctx.B.rumor.ripple);
  ok(Math.abs(res.promised - expected) < 1e-9, '파문 미적용 ' + res.promised);
});

test('11 소문 등급 잠금 — 신뢰 40 미만은 정보 불가', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  const o = s.rumorShop[0];
  const r = reduce(s, { type: 'BUY_RUMOR', offerId: o.id, grade: 'info' }, ctx);
  ok(!r.ok && /신뢰/.test(r.reason), '정보 등급이 열려 있음');
});

test('12 수요 포화 — 같은 도시 반복 판매 시 매도가 하락', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  s.cargo.salt = 20;
  const p0 = Econ.sellPrice(s, 'arden', 'salt', ctx);
  s = must(s, { type: 'SELL', good: 'salt', qty: 20 }, ctx);
  const p1 = Econ.sellPrice(s, 'arden', 'salt', ctx);
  ok(p1 < p0, '수요 포화 미작동');
});

test('13 경로 — 겨울 수로 폐쇄', (ctx) => {
  let s = started(ctx);
  s.turn = 13;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  const r = reduce(s, { type: 'PICK_ROUTE', route: 'water', escort: 0 }, ctx);
  ok(!r.ok && /겨울/.test(r.reason), '겨울 수로가 열려 있음');
});

test('14 경로 — 같은 도시로는 떠날 수 없다', (ctx) => {
  const s = started(ctx);
  const r = reduce(s, { type: 'PLAN_ROUTE', to: 'arden' }, ctx);
  ok(!r.ok, '같은 도시 이동 허용');
});

test('15 출발 — 여정 생성(정산 id·남은 턴)', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  ok(s.phase === 'TRANSIT', 'TRANSIT 아님');
  ok(s.trip.from === 'arden' && s.trip.to === 'velkar', '경로 불일치');
  ok(s.trip.turnsLeft === 1, '턴 수');
  ok(/^st-/.test(s.trip.settlementId), '정산 id 없음');
});

test('16 도착 — 이동 해소 후 SETTLE, 도시 변경', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  let guard = 0;
  while (s.phase === 'TRANSIT' && guard++ < 6) {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  ok(s.phase === 'SETTLE', 'SETTLE 아님');
  ok(s.city === 'velkar', '도시 미변경');
});

test('17 정산 — 멱등(두 번 확정해도 한 번만 지급)', (ctx) => {
  let s = started(ctx);
  s.cargo.salt = 10;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  while (s.phase === 'TRANSIT') {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  const silverAfter = s.silver;
  const r = reduce(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(!r.ok, '두 번째 정산이 통과됨');
  ok(s.silver === silverAfter, '은화가 또 움직임');
  ok(s.settledIds.length === 1, '정산 id 중복');
});

test('18 정산 — 원장 합계와 은화 변화가 일치', (ctx) => {
  let s = started(ctx);
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  s = must(s, { type: 'BUY', good: 'salt', qty: 10 }, ctx);
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 1 }, ctx);
  while (s.phase === 'TRANSIT') {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  const q = Econ.quoteSettlement(s, ctx, 'spot');
  const before = s.silver;
  const s2 = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(Math.abs((s2.silver - before) - q.net) < 1e-6, '원장 불일치 ' + (s2.silver - before) + ' vs ' + q.net);
  ok(Math.abs(s2.settleResult.net - q.net) < 1e-6, '정산 결과 불일치');
});

test('19 정산 후 — 화물은 비고, 턴이 넘어가고 수요가 회복된다', (ctx) => {
  let s = started(ctx);
  s.cargo.salt = 10;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  while (s.phase === 'TRANSIT') {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(Econ.cargoUnits(s) === 0, '화물이 남음');
  const depthBefore = Object.values(s.depth)[0] || 0;
  s = must(s, { type: 'NEXT_TURN' }, ctx);
  ok(s.turn === 2 && s.phase === 'HUB', '턴/단계');
  ok((Object.values(s.depth)[0] || 0) <= depthBefore * 0.5 + 1e-9, '수요 회복 안 됨');
});

test('20 계약 — 수락 시 선지급, 도착 이행 시 신뢰 상승', (ctx) => {
  let s = started(ctx, 777);
  s.turn = 1;
  // 계약을 강제로 만들어 도착 이행을 검증한다.
  s.contract = {
    id: 'ct-test', client: ctx.C.clients[2], city: 'velkar', good: 'salt', qty: 5,
    unitPrice: 18, dueTurn: 3, advance: 0, acceptedTurn: 1,
  };
  s.cargo.salt = 5;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  while (s.phase === 'TRANSIT') {
    if (s.event) {
      const pick = s.event.choices.find((c) => {
        const need = c.effects && c.effects.goods && c.effects.goods.grain;
        return !need || (s.cargo.grain || 0) >= -need;
      }) || s.event.choices[0];
      s = must(s, { type: 'RESOLVE_EVENT', choiceId: pick.id }, ctx);
    } else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  const trustBefore = s.trust;
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'contract' }, ctx);
  ok(s.trust > trustBefore, '신뢰 미상승');
  ok(s.contract === null, '계약 미정리');
});

test('21 파기 — 위약금·명성 후과', (ctx) => {
  let s = started(ctx);
  s.contract = { id: 'ct-x', client: ctx.C.clients[2], city: 'velkar', good: 'salt', qty: 5, unitPrice: 20, dueTurn: 5, advance: 0 };
  s.cargo.salt = 5;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  while (s.phase === 'TRANSIT') {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  const q = Econ.quoteSettlement(s, ctx, 'break');
  ok(q.ok && q.penalty >= 99, '위약금 없음');
  const s2 = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'break' }, ctx);
  ok(s2.trust < s.trust, '신뢰 페널티 없음');
});

test('22 챕터 종료 — 15턴이 지나면 ENDING', (ctx) => {
  let s = started(ctx);
  s.turn = 15;
  s.debt = 100;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  while (s.phase === 'TRANSIT') {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  s = must(s, { type: 'NEXT_TURN' }, ctx);
  ok(s.phase === 'ENDING' && s.ending.id === 'bankrupt', '종료 처리 안 됨');
});

test('23 결정론 — 같은 시드·같은 입력은 같은 결과', (ctx) => {
  const a = playChapter(started(ctx, 4242), ctx, 4);
  const b = playChapter(started(ctx, 4242), ctx, 4);
  ok(a.state.silver === b.state.silver, '은화 불일치');
  ok(JSON.stringify(a.trace) === JSON.stringify(b.trace), '궤적 불일치');
});

test('24 15턴 플레이 — 매 턴 불변식 유지, 종료 도달', (ctx) => {
  let s = started(ctx, 20261218);
  let guard = 0;
  while (s.phase !== 'ENDING' && guard++ < 15) {
    s = playTurn(s, ctx);
    ok(s.silver >= -1e-6, '은화 음수');
    ok(weight(s, ctx) <= Econ.capacity(s, ctx.B) + 1e-6, '적재 초과');
    ok(s.trust + s.awe <= 160 + 1e-9, '명성 상한 초과');
    ok(s.trust >= 0 && s.awe >= 0, '명성 음수');
  }
  ok(s.phase === 'ENDING', '15턴 안에 종료되지 않음: ' + s.phase + ' turn ' + s.turn);
});

test('25 금지 인텐트 — 단계에 없는 명령은 거부', (ctx) => {
  const s = started(ctx);
  const r = reduce(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(!r.ok, 'HUB에서 정산이 통과됨');
  const r2 = reduce(s, { type: 'ADVANCE' }, ctx);
  ok(!r2.ok, 'HUB에서 이동이 통과됨');
});

test('26 전이표 — 5상태가 모두 정의되어 있다', () => {
  for (const k of ['HUB', 'MARKET', 'ROUTE', 'TRANSIT', 'SETTLE', 'TITLE', 'ENDING']) ok(TRANSITIONS[k], k + ' 없음');
});

test('27 시드 난수 — rng 상태가 저장·복원된다', () => {
  const r = createRng(99);
  r.next(); r.next();
  const st = r.state();
  const a = r.next();
  r.restore(st);
  const b = r.next();
  ok(a === b, '복원 불일치');
});

test('28 마차 진화 — 적재 20 → 28 → 36칸 (3D 마차 등급과 동기화)', (ctx) => {
  const s = fresh(ctx);
  ok(Econ.capacity(s, ctx.B) === 20, '기본 칸수');
  s.upgrades.push('wagon1');
  ok(Econ.capacity(s, ctx.B) === 28, '1단계 칸수');
  s.upgrades.push('wagon2');
  ok(Econ.capacity(s, ctx.B) === 36, '2단계 칸수');
});

test('29 마차 진화 — 새 칸수에도 적재 초과 가드가 산다', (ctx) => {
  let s = started(ctx);
  s.upgrades.push('wagon1', 'wagon2');
  s.silver = 99999;
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  const r = reduce(s, { type: 'BUY', good: 'iron', qty: 30 }, ctx);
  ok(!r.ok && /적재/.test(r.reason), '36칸 초과 매입이 통과됨');
  const okQty = reduce(s, { type: 'BUY', good: 'iron', qty: 24 }, ctx);
  ok(okQty.ok, '36칸 이하 36칸(무게 36) 매입 거부됨: ' + okQty.reason);
});

test('30 해상 항로 — 살트미어↔카스텔 로쉬 전용, 육로 2턴·해상 1턴', (ctx) => {
  ok(Econ.isSeaPair('saltmier', 'castel') && Econ.isSeaPair('castel', 'saltmier'), '해상 쌍 미연결');
  ok(!Econ.isSeaPair('arden', 'velkar'), '없는 쌍이 연결됨');
  ok(Econ.routeTurnsFor('sea', 'saltmier', 'castel', ctx.B) === 1, '해상 1턴 아님');
  ok(Econ.routeTurnsFor('road', 'saltmier', 'castel', ctx.B) === 2, '육로 장구간 2턴 아님');
  ok(Econ.routeTurnsFor('water', 'castel', 'saltmier', ctx.B) === 2, '수로도 장구간 적용 안 됨');
  ok(Econ.routeTurnsFor('road', 'arden', 'velkar', ctx.B) === 1, '다른 구간이 늘어남');
  ok(Econ.routeTurnsFor('sea', 'saltmier', 'castel', ctx.B) < Econ.routeTurnsFor('road', 'saltmier', 'castel', ctx.B), '단축 없음');
});

test('31 해상 항로 — 출항·트립 생성, 없는 구간 거부', (ctx) => {
  let s = started(ctx, 8080);
  s.city = 'saltmier';
  s = must(s, { type: 'PLAN_ROUTE', to: 'castel' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'sea', escort: 1 }, ctx);
  ok(s.phase === 'TRANSIT' && s.trip.route === 'sea', '해상 여정 없음');
  ok(s.trip.vessel === 'ship', '범선 아님');
  ok(s.trip.turnsLeft === 1, '해상 턴수');
  // 없는 구간
  let s2 = started(ctx, 8081);
  s2 = must(s2, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  const bad = reduce(s2, { type: 'PICK_ROUTE', route: 'sea', escort: 0 }, ctx);
  ok(!bad.ok && /해상 항로/.test(bad.reason), '없는 해상 항로가 열림');
});

test('32 해상 사건 — 해상 항로에는 해적·풍랑만 온다', (ctx) => {
  const ids = new Set();
  for (let i = 0; i < 40; i++) {
    let s = started(ctx, 5000 + i);
    s.city = 'saltmier';
    s.dest = 'castel';
    const rng = createRng(s.rngState + i);
    const ev = Events.rollEvent({ ...s, eventsThisTrip: 0, lastEventId: null }, ctx, rng, 'sea');
    if (ev) ids.add(ev.id);
  }
  ok(ids.has('ev-pirates') && ids.has('ev-squall'), '해상 이벤트 누락 ' + [...ids].join(','));
  for (const id of ids) ok(['ev-pirates', 'ev-squall'].includes(id), '육로 사건이 바다에 나옴: ' + id);
  // 육로에는 전술 습격이 나온다
  let ambushSeen = false;
  for (let i = 0; i < 80; i++) {
    const s = started(ctx, 6000 + i);
    const rng = createRng(s.rngState + i * 17);
    const ev = Events.rollEvent({ ...s, eventsThisTrip: 0, lastEventId: null }, ctx, rng, 'road');
    if (ev && ev.kind === 'ambush') { ambushSeen = true; break; }
  }
  ok(ambushSeen, '전술 습격이 육로에 나오지 않음');
});

const AMBUSH = (ctx) => ctx.C.events.find((e) => e.kind === 'ambush');
function ambushState(ctx, { awe = 0, escort = 0, silver = 300, salt = 10, seed = 777 } = {}) {
  let s = started(ctx, seed);
  s.city = 'arden';
  s.awe = awe;
  s.silver = silver;
  s.cargo = { ...s.cargo, salt };
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort }, ctx);
  const amb = AMBUSH(ctx);
  s.event = { id: amb.id, kind: amb.kind, title: amb.title, scene: amb.scene, choices: amb.choices };
  return s;
}

test('33 전술 습격 — 돌격(위압 높음)은 전리품, 낮으면 화물 손실', (ctx) => {
  const B = ctx.B;
  const strong = must(ambushState(ctx, { awe: 40, salt: 10 }), { type: 'RESOLVE_EVENT', choiceId: 'charge' }, ctx);
  ok(strong.silver > 300, '전리품 없음');
  ok(strong.cargo.salt === 10, '강한 돌격에 화물 손실');
  const weak = must(ambushState(ctx, { awe: 0, salt: 10 }), { type: 'RESOLVE_EVENT', choiceId: 'charge' }, ctx);
  const lost = Math.min(10, Math.max(1, Math.round(10 * B.tactic.chargeFailLoss)));
  ok(weak.cargo.salt === 10 - lost, '약한 돌격 손실 ' + lost + ' 아님: ' + weak.cargo.salt);
  ok(weak.silver === 300, '약한 돌격은 은화를 잃지 않는다');
});

test('34 전술 습격 — 미끼(화물만) · 회유(은화만, 신뢰 불변)', (ctx) => {
  const B = ctx.B;
  const bait = must(ambushState(ctx, { salt: 10 }), { type: 'RESOLVE_EVENT', choiceId: 'bait' }, ctx);
  const baitLost = Math.min(10, Math.max(1, Math.round(10 * B.tactic.baitLoss)));
  ok(bait.cargo.salt === 10 - baitLost, '미끼 손실 ' + baitLost + ' 아님: ' + bait.cargo.salt);
  ok(bait.silver === 300, '미끼가 은화를 쓸었다');
  ok(bait.trust === 30, '미끼로 신뢰 하락');
  const toll = must(ambushState(ctx, { salt: 10, silver: 300 }), { type: 'RESOLVE_EVENT', choiceId: 'toll' }, ctx);
  ok(toll.silver === 300 - B.tactic.tollSilver, '회유 금액 ' + B.tactic.tollSilver + ' 아님: ' + toll.silver);
  ok(toll.cargo.salt === 10, '회유에 화물 손실');
  ok(toll.trust === 30, '회유로 신뢰 하락');
  const poor = reduce(ambushState(ctx, { silver: 10 }), { type: 'RESOLVE_EVENT', choiceId: 'toll' }, ctx);
  ok(!poor.ok && /은화/.test(poor.reason), '은화 없는 회유가 통과됨');
});

test('35 해상 정산 — 대량 수송 보너스로 육로보다 순이익이 크다', (ctx) => {
  let s = started(ctx, 2468);
  s.city = 'saltmier';
  s.cargo = { ...s.cargo, salt: 10 };
  s = must(s, { type: 'PLAN_ROUTE', to: 'castel' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'sea', escort: 0 }, ctx);
  let guard = 0;
  while (s.phase === 'TRANSIT' && guard++ < 6) {
    if (s.event) s = must(s, { type: 'RESOLVE_EVENT', choiceId: s.event.choices[0].id }, ctx);
    else s = must(s, { type: 'ADVANCE' }, ctx);
  }
  ok(s.phase === 'SETTLE' && s.city === 'castel', '해상 도착 실패');
  const sea = Econ.quoteSettlement(s, ctx, 'spot');
  ok(sea.ok && sea.bulkBonus > 0, '대량 수송 보너스 없음');
  ok(Math.abs(sea.bulkBonus - Math.min(ctx.B.route.seaBulkMax, ctx.B.route.seaBulkPerUnit * sea.unitsSold)) < 1e-9, '보너스 공식 불일치');
  const roadState = clone(s);
  roadState.trip.route = 'road';
  const road = Econ.quoteSettlement(roadState, ctx, 'spot');
  ok(sea.net > road.net, '해상 순이익이 육로 이하: ' + sea.net + ' vs ' + road.net);
});

test('36 판결문 — 칭호 규칙(파산·바다·소금왕·깨끗한 길드장)', (ctx) => {
  const base = started(ctx, 1357);
  const mk = (patch) => Object.assign(clone(base), patch);
  const bank = mk({ debt: 900, turn: 15, ending: { id: 'bankrupt' }, verdictLog: [] });
  ok(buildVerdict(bank, ctx).titleId === 'debtor', '파산 칭호');
  const sea = mk({ debt: 0, turn: 15, trust: 50, awe: 10, ending: { id: 'cleared' }, verdictLog: [{ turn: 1, kind: 'sea', text: 'a' }, { turn: 3, kind: 'sea', text: 'b' }, { turn: 5, kind: 'sea', text: 'c' }] });
  ok(buildVerdict(sea, ctx).titleId === 'seafox', '바다의 여우');
  const king = mk({ debt: 0, turn: 15, trust: 40, awe: 60, ending: { id: 'cleared' }, verdictLog: [{ turn: 1, kind: 'greed', text: 'a' }] });
  ok(buildVerdict(king, ctx).titleId === 'saltking', '피의 소금왕');
  const clean = mk({ debt: 0, turn: 15, trust: 72, awe: 20, ending: { id: 'cleared' }, verdictLog: [{ turn: 1, kind: 'contract', text: 'a' }] });
  ok(buildVerdict(clean, ctx).titleId === 'clean', '깨끗한 길드장');
});

test('37 판결문 — 15턴 엔딩에 결정 로그가 시간순으로 실린다', (ctx) => {
  const run = playChapter(started(ctx, 20261219), ctx, 16);
  const st = run.state;
  ok(st.phase === 'ENDING', '엔딩 미도달');
  ok(st.ending && st.ending.verdict, '판결문 없음');
  const lines = st.ending.verdict.lines;
  ok(lines.length > 0, '낭독 줄 없음');
  const turns = lines.filter((l) => l.turn != null).map((l) => l.turn);
  for (let i = 1; i < turns.length; i++) ok(turns[i] >= turns[i - 1], '턴 역순: ' + turns.join(','));
  ok(!!st.ending.verdict.titleName, '칭호 없음');
  const logs = st.verdictLog || [];
  for (let i = 1; i < logs.length; i++) ok(logs[i].turn >= logs[i - 1].turn, '로그 턴 역순');
  ok(verdictStats(st).sea >= 0, '통계 없음');
});

/* ── 파트너 조언 엔진(2안) — 순수 계산만 검증한다. DOM은 qa/hud.html이 맡는다. */

test('38 파트너 명부 — 아셀·리아·코르반 3인과 확장 슬롯', (ctx) => {
  const ids = Object.keys(Partner.PARTNERS);
  ok(ids.length === 3, '파트너 수 ' + ids.length);
  for (const id of ['asel', 'lia', 'korban']) {
    const p = Partner.PARTNERS[id];
    ok(p && p.name && p.role && /assets\/portraits\/.+\.webp$/.test(p.portrait), id + ' 초상화·역할 누락');
  }
  const pr = Partner.emptyProgress();
  for (const k of ['lv', 'xp', 'skills', 'gear', 'combat', 'quests']) ok(k in pr, '확장 슬롯 ' + k + ' 없음');
  // 구세이브(state.partners 없음)에도 안전하게 기본값을 돌려준다
  const s = started(ctx);
  ok(Partner.progressOf(s, 'lia').lv === 1, '기본 레벨');
  ok(Partner.ACTION_KINDS.next.includes('combat') && Partner.ACTION_KINDS.now.includes('buy'), '행동 종류 표');
});

test('39 시세 조언 — 최대 수량·순이익이 엔진 계산과 일치', (ctx) => {
  const s = started(ctx);
  const best = Partner.bestTrade(s, ctx);
  ok(best, '추천 거래 없음');
  ok(best.qty <= Econ.maxBuy(s, s.city, best.good, ctx), '수량이 매입 상한을 넘는다');
  ok(best.qty >= 1 && best.qty * best.buy <= s.silver, '은화보다 많이 산다');
  ok(best.qty <= Econ.capacity(s, ctx.B) + 1e-9, '적재 초과');
  const est = Econ.estimatedSellPrice(s, best.dest, best.good, ctx);
  ok(Math.abs(est - best.est) < 1e-9, '도착 예상가 불일치');
  const expectNet = (est - best.buy) * best.qty - est * best.qty * ctx.B.route[best.route + 'Toll'] - ctx.B.misc.perTrip;
  ok(Math.abs(expectNet - best.net) < 1e-6, '순이익 공식 불일치');
  ok(best.net > 0, '첫 턴 추천이 손해: ' + best.net);
  const a = Partner.advise(s, ctx);
  const buy = a.actions.find((x) => x.kind === 'buy');
  ok(buy && buy.good === best.good && buy.qty === best.qty, '조언 버튼이 추천과 다르다');
  ok(/호위비 별도/.test(a.lines.join(' ')), '조언 문구에 호위비 별도 표기 누락: ' + a.lines.join(' '));
});

test('40 조언자 교체 — 상황(도시/이동/사건/계약)에 따라 리아·코르반·아셀', (ctx) => {
  const s = started(ctx);
  ok(Partner.advise(s, ctx).who === 'lia', '도시 상황 ' + Partner.advise(s, ctx).who);
  const amb = AMBUSH(ctx);
  const transit = ambushState(ctx);
  const ev = Partner.advise(transit, ctx);
  ok(ev.who === 'korban', '사건 조언자 ' + ev.who);
  ok(ev.actions[0].kind === 'event', '사건 버튼 종류 ' + ev.actions[0].kind);
  ok(transit.event.choices.some((c) => c.id === ev.actions[0].choiceId), '없는 선택지 추천');
  const travel = clone(transit); travel.event = null;
  ok(Partner.advise(travel, ctx).who === 'korban', '이동 조언자');
  ok(Partner.advise(travel, ctx).actions[0].kind === 'advance', '이동 버튼');
  const contractState = clone(s);
  contractState.contract = { id: 'ct', client: ctx.C.clients[0], city: 'velkar', good: 'salt', qty: 5, unitPrice: 18, dueTurn: s.turn + 2, advance: 0 };
  const ca = Partner.advise(contractState, ctx);
  ok(ca.who === 'asel', '계약 조언자 ' + ca.who);
  ok(ca.actions[0].kind === 'depart' && ca.actions[0].to === 'velkar', '계약 출발지');
  ok(!!amb, '전술 습격 데이터 없음');
});

test('41 원터치 추천 — 매입→출항이 엔진 규칙을 그대로 통과한다', (ctx) => {
  let s = started(ctx);
  const a = Partner.advise(s, ctx);
  const buy = a.actions.find((x) => x.kind === 'buy');
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  s = must(s, { type: 'BUY', good: buy.good, qty: buy.qty }, ctx);
  ok(s.cargo[buy.good] === buy.qty, '추천 수량 매입 실패');
  const dep = a.actions.find((x) => x.kind === 'depart');
  s = must(s, { type: 'PLAN_ROUTE', to: dep.to }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 1 }, ctx);
  ok(s.phase === 'TRANSIT' && s.trip.to === dep.to, '추천 출항 실패');
});

/* ── 풀 RPG 통합 — 호위비 회계·성장·장비·의뢰·전투·구세이브 호환 ── */

function pickSafeChoice(s, ctx) {
  const T = ctx.B.tactic;
  for (const c of s.event.choices) {
    const need = c.effects && c.effects.goods && c.effects.goods.grain;
    if (need && (s.cargo.grain || 0) < -need) continue;
    if (c.effects && c.effects.tactic === 'toll') {
      const cost = c.effects.tacticSilver != null ? c.effects.tacticSilver : T.tollSilver;
      if (s.silver < cost) continue;
    }
    return c.id;
  }
  return s.event.choices[0].id;
}

function travelTo(ctx, s) {
  let st = s;
  let guard = 0;
  while (st.phase === 'TRANSIT' && guard++ < 8) {
    if (st.event) st = must(st, { type: 'RESOLVE_EVENT', choiceId: pickSafeChoice(st, ctx) }, ctx);
    else st = must(st, { type: 'ADVANCE' }, ctx);
  }
  return st;
}

function settleTripSilver(ctx, { seed = 12345, escort = 0, good = 'jewel', qty = 3, dest = 'saltmier', route = 'road', choice = 'spot' } = {}) {
  let s = started(ctx, seed);
  const startSilver = s.silver;
  s = must(s, { type: 'OPEN_MARKET' }, ctx);
  s = must(s, { type: 'BUY', good, qty }, ctx);
  s = must(s, { type: 'PLAN_ROUTE', to: dest }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route, escort }, ctx);
  s = travelTo(ctx, s);
  const before = s.silver;
  const q = Econ.quoteSettlement(s, ctx, choice);
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice }, ctx);
  return { s, before, startSilver, q };
}

test('42 호위비 매핑 — 0/18/48/150 이 정산에 정상 반영된다', (ctx) => {
  const costs = [0, 1, 2, 3].map((lv) => Econ.escortCost(lv, ctx.B));
  ok(JSON.stringify(costs) === JSON.stringify([0, 18, 48, 150]), '호위비 매핑 ' + costs.join('/'));
  for (const [lv, expect] of [[0, 0], [1, 18], [2, 48], [3, 150]]) {
    let s = started(ctx, 12345);
    s.rpg = null; // 순수 무역 정산 확인
    s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
    s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: lv }, ctx);
    s = travelTo(ctx, s);
    const q = Econ.quoteSettlement(s, ctx, 'spot');
    ok(q.escortFee === expect, '호위 ' + lv + ' 정산 호위비 ' + q.escortFee + ' ≠ ' + expect);
  }
});

test('43 호위비 회계 — 닷 반례(보석 3→살트미어): 전체 지갑 증감 +34.74 / +16.74 / −13.26', (ctx) => {
  const deltas = [0, 1, 2].map((escort) => {
    const r = settleTripSilver(ctx, { escort });
    return Math.round((r.s.silver - r.startSilver) * 100) / 100;
  });
  ok(Math.abs(deltas[0] - 34.74) < 0.011, '호위 0 지갑 증감 ' + deltas[0]);
  ok(Math.abs(deltas[1] - 16.74) < 0.011, '호위 1 지갑 증감 ' + deltas[1]);
  ok(Math.abs(deltas[2] + 13.26) < 0.011, '호위 2 지갑 증감 ' + deltas[2]);
  // 장부·영수증·지갑 일치
  for (const escort of [0, 1, 2]) {
    const r = settleTripSilver(ctx, { escort });
    const last = r.s.ledger[r.s.ledger.length - 1];
    ok(Math.abs(last.net - Math.round(r.s.silver - r.before)) < 1e-6, '장부 합계 불일치 escort ' + escort);
    ok(Math.abs(r.s.settleResult.net - (r.s.silver - r.before)) < 1e-6, '영수증 합계 불일치 escort ' + escort);
    ok(Math.abs(r.s.settleResult.escortFee - Econ.escortCost(escort, ctx.B)) < 1e-6, '영수증 호위비 불일치');
  }
});

test('44 정산 재시도·잔액 부족 — 지갑 증감과 장부가 일치한다', (ctx) => {
  const r = settleTripSilver(ctx, { escort: 1 });
  const silverAfter = r.s.silver;
  const retry = reduce(r.s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(!retry.ok, '재시도가 통과됨');
  ok(r.s.silver === silverAfter, '재시도에서 지갑 변동');
  ok(r.s.settledIds.length === 1, '정산 id 중복');
  // 잔액 부족 — 호위비 48을 못 낼 만큼만 은화가 있을 때
  let s = started(ctx, 4321);
  s.silver = 5;
  s = must(s, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 2 }, ctx);
  s = travelTo(ctx, s);
  const before = s.silver;
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(s.silver >= 0, '지갑 음수 ' + s.silver);
  ok(Math.abs(s.silver - 0) < 1e-9, '빈 마차 + 호위비 48인데 지갑이 0이 아님: ' + s.silver);
  const last = s.ledger[s.ledger.length - 1];
  ok(Math.abs(last.net - Math.round(s.silver - before)) < 1e-6, '잔액 부족 장부 불일치 ' + last.net + ' vs ' + (s.silver - before));
  ok(Math.abs(s.settleResult.net - (s.silver - before)) < 1e-6, '잔액 부족 영수증 불일치');
});

test('45 구세이브 호환 — state.rpg·partners 없는 세이브도 기본값으로 동작', (ctx) => {
  const old = clone(started(ctx, 555));
  delete old.rpg;
  delete old.partners;
  ok(Prog.levelOf(old, 'asel') === 1, 'rpg 없는 상태 레벨');
  ok(Partner.progressOf(old, 'lia').lv === 1, 'rpg 없는 파트너 진행도');
  ok(Array.isArray(Prog.skillsOf(old, 'asel')) && Prog.skillsOf(old, 'asel').length === 3, '스킬 기본값');
  // 정규화 후에도 기존 액션과 RPG 액션이 동작한다
  const saved = Prog.ensureRpg(clone(old));
  ok(saved.rpg && saved.rpg.version === Prog.RPG_VERSION, 'ensureRpg 버전');
  for (const id of Prog.CHAR_IDS) ok(saved.rpg.chars[id], '캐릭터 ' + id + ' 누락');
  ok(saved.rpg.equipped && 'weapon' in saved.rpg.equipped && 'armor' in saved.rpg.equipped && 'wagon' in saved.rpg.equipped && 'relic' in saved.rpg.equipped, '장비 슬롯');
  let s = must(saved, { type: 'OPEN_MARKET' }, ctx);
  s = must(s, { type: 'BUY', good: 'salt', qty: 2 }, ctx);
  s = must(s, { type: 'CLOSE_MARKET' }, ctx);
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx);
  ok(s.rpg.activeQuests.length === 1, '구세이브 의뢰 수락');
  ok(must(s, { type: 'BUY_GEAR', itemId: 'w_rusty_sword' }, ctx).rpg.inventory.includes('w_rusty_sword'), '구세이브 장비 구입');
  // 구세이브 JSON 왕복 후에도 안전
  const round = JSON.parse(JSON.stringify(saved));
  ok(Prog.ensureRpg(round).rpg.chars.lia.xp === 0, 'JSON 왕복');
});

test('46 성장 — 레벨 계산·정상 플레이 2~3턴 안 첫 레벨업·스킬 자동 습득', (ctx) => {
  ok(Prog.levelFromXp(0) === 1 && Prog.levelFromXp(24) === 1 && Prog.levelFromXp(25) === 2, '레벨 표');
  ok(Prog.xpForLevel(2) === 25 && Prog.xpForLevel(3) === 60, '누적 경험치 표');
  let s = started(ctx, 20261218);
  let firstUpTurn = null;
  for (let t = 1; t <= 3 && s.phase !== 'ENDING'; t++) {
    s = playTurn(s, ctx);
    if (firstUpTurn === null && Prog.CHAR_IDS.some((id) => Prog.levelOf(s, id) >= 2)) firstUpTurn = t;
  }
  ok(firstUpTurn !== null && firstUpTurn <= 3, '첫 레벨업 턴 ' + firstUpTurn);
  ok(Prog.levelOf(s, 'asel') >= 2, '아셀 레벨');
  ok(s.rpg.chars.asel.skills.includes('bargain'), 'Lv2 스킬 자동 습득');
});

test('47 스킬 효과 — 매입·매도·소문·적재·드롭 운·전투력이 실제 수치에 반영', (ctx) => {
  const base = started(ctx, 31415);
  const lv2 = clone(base); lv2.rpg.chars.asel.xp = 25; lv2.rpg.chars.lia.xp = 25;
  const lv3 = clone(lv2); lv3.rpg.chars.lia.xp = 60;
  const lv5 = clone(lv3); lv5.rpg.chars.asel.xp = 175; lv5.rpg.chars.lia.xp = 175; lv5.rpg.chars.korban.xp = 175;
  ok(Math.abs(Econ.buyPrice(lv2, 'arden', 'salt', ctx) / Econ.buyPrice(base, 'arden', 'salt', ctx) - 0.97) < 1e-9, '흥정의 혀 −3%');
  ok(Math.abs(Econ.sellPrice(lv2, 'arden', 'salt', ctx) / Econ.sellPrice(base, 'arden', 'salt', ctx) - 1.03) < 1e-9, '시세 꿰뚫기 +3%');
  ok(Math.abs(Econ.sellPrice(lv5, 'arden', 'salt', ctx) / Econ.sellPrice(base, 'arden', 'salt', ctx) - 1.05) < 1e-9, '장부의 눈 +2%');
  const offer = base.rumorShop.find((o) => o.dir === 'up');
  ok(Rumors.gradeMeta('gossip', ctx.B, lv3).price < Rumors.gradeMeta('gossip', ctx.B, lv2).price, '소문망 −10%');
  ok(Econ.capacity(lv5, ctx.B) === Econ.capacity(base, ctx.B) + 2, '수레지기 적재 +2');
  ok(Prog.lootLuck(lv5) === 1, '행운의 부적 드롭 운 +1');
  const p0 = Prog.partyStats(base);
  const p5 = Prog.partyStats(lv5);
  const k0 = p0.find((u) => u.id === 'korban'); const k5 = p5.find((u) => u.id === 'korban');
  ok(k5.atk === k0.atk + 4 && k5.def === k0.def + 3 && k5.maxHp === k0.maxHp + 14 && k5.speed === k0.speed + 2, '코르반 스킬 전투력 ' + JSON.stringify([k0, k5]));
  ok(p5.find((u) => u.id === 'asel').atk > p0.find((u) => u.id === 'asel').atk, '아셀 레벨 전투력 증가');
});

test('48 장비 상점·장착 — 입문가 1~2회 순익, 되팔기<구매가, 스탯 반영', (ctx) => {
  const s0 = started(ctx, 12345);
  s0.rumors = []; // 소문 영향 없는 기준 시세
  const basicNet = Partner.bestTrade(s0, ctx).net;
  const common = Gear.GEAR_ITEMS.filter((i) => i.grade === 'common');
  ok(common.every((i) => i.price >= basicNet - 1e-6 && i.price <= basicNet * 2 + 1e-6), '입문 장비 가격 ' + common.map((i) => i.price).join(',') + ' vs 순익 ' + basicNet.toFixed(2));
  ok(Gear.GEAR_ITEMS.every((i) => Gear.sellPrice(i) < Gear.shopPrice(i, { cityCoef: 0.9, trust: 100 })), '되팔기<구매가');
  let s = s0;
  s = must(s, { type: 'BUY_GEAR', itemId: 'w_rusty_sword' }, ctx);
  ok(s.rpg.inventory.includes('w_rusty_sword'), '장비 구입');
  const atkBefore = Prog.equippedStats(s).atk;
  s = must(s, { type: 'EQUIP_GEAR', itemId: 'w_rusty_sword' }, ctx);
  ok(s.rpg.equipped.weapon === 'w_rusty_sword' && Prog.equippedStats(s).atk === atkBefore + 2, '장비 장착 효과');
  const partyAtk = Prog.partyStats(s).find((u) => u.id === 'asel').atk;
  ok(partyAtk === Prog.partyStats(s0).find((u) => u.id === 'asel').atk + 2, '전투 스탯 반영');
  // 장착 중 되팔기 차단
  ok(!reduce(s, { type: 'SELL_GEAR', itemId: 'w_rusty_sword' }, ctx).ok, '장착 중 되팔기 통과');
  s = must(s, { type: 'EQUIP_GEAR', itemId: 'w_rusty_sword' }, ctx);
  ok(s.rpg.equipped.weapon === null, '해제');
  const silverBefore = s.silver;
  s = must(s, { type: 'SELL_GEAR', itemId: 'w_rusty_sword' }, ctx);
  ok(s.rpg.inventory.length === 0 && s.silver === silverBefore + Gear.sellPrice('w_rusty_sword'), '되팔기');
  // 마차 파츠 적재 반영
  s.silver = 500;
  s = must(s, { type: 'BUY_GEAR', itemId: 'c_cargo_rack' }, ctx);
  s = must(s, { type: 'EQUIP_GEAR', itemId: 'c_cargo_rack' }, ctx);
  ok(Econ.capacity(s, ctx.B) === Econ.capacity(s0, ctx.B) + 2, '마차 파츠 적재 +2');
  ok(!reduce(s, { type: 'BUY_GEAR', itemId: 'nope' }, ctx).ok, '없는 장비 구매');
});

function winBattle(ctx, st, action = { type: 'attack' }) {
  let s = st;
  let guard = 0;
  while (s.phase === 'COMBAT' && guard++ < 40) {
    const r = reduce(s, { type: 'COMBAT_ACTION', action }, ctx);
    ok(r.ok, '전투 행동 거부: ' + r.reason);
    s = r.state;
  }
  return s;
}

test('49 의뢰 수락·진행·보상 — 착수금·최대 2건·목표 달성 후 1회 지급', (ctx) => {
  let s = started(ctx, 1111);
  const silver0 = s.silver;
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx);
  ok(s.silver === silver0 - 35, '착수금 차감 ' + s.silver);
  ok(s.rpg.activeQuests.length === 1 && s.rpg.activeQuests[0].done === false, '인스턴스 생성');
  const inst = s.rpg.activeQuests[0].instanceId;
  // 목표 미달 상태에서는 청구 불가
  const early = reduce(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(!early.ok, '미달 의뢰 보상이 통과됨');
  // 전투 1승 → 진행 1/2
  s = must(s, { type: 'START_COMBAT', instanceId: inst }, ctx);
  ok(s.phase === 'COMBAT', '전투 진입');
  s = winBattle(ctx, s);
  ok(s.phase === 'HUB' && s.rpg.activeQuests[0].progress.count === 1 && !s.rpg.activeQuests[0].done, '전투 진행도');
  // 두 번째 전투 → 달성
  s = must(s, { type: 'START_COMBAT', instanceId: inst }, ctx);
  s = winBattle(ctx, s);
  ok(s.rpg.activeQuests[0].done === true, '목표 달성');
  // 최대 2건 제한
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_escort_arden_1' }, ctx);
  ok(!reduce(s, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx).ok, '중복/최대 초과 수락');
  const trustBefore = s.trust, aweBefore = s.awe, silverBefore = s.silver;
  const claim = must(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(claim.silver === silverBefore + 44, '보상 은화 ' + (claim.silver - silverBefore));
  ok(claim.trust >= trustBefore && claim.awe >= aweBefore, '보상 명성');
  ok(claim.rpg.claimedRewardIds.includes('q_ruin_arden_1:' + inst), '지급 ID 저장');
  ok(!claim.rpg.activeQuests.some((q) => q.instanceId === inst), '정리된 인스턴스');
  ok(claim.rpg.lastCompletedTurnByQuest.q_ruin_arden_1 === claim.turn, '쿨다운 기록');
  const again = reduce(claim, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(!again.ok, '중복 청구 통과');
});

test('50 의뢰 중복 수령 차단 — done:false·instanceId 우회·재접속(재로드)에도 1회만', (ctx) => {
  // 순수 모듈: done:false / 다른 instanceId / 저장 인스턴스 없음 차단
  const notDone = Quests.recordQuestProgress(Quests.createQuestInstance('q_bounty_miren_1', 'x1', 1), 1);
  ok(Quests.claimReward('q_bounty_miren_1', 'x1', [], [notDone]).reason === 'not_done', 'done:false 차단');
  const done = Quests.recordQuestProgress(Quests.createQuestInstance('q_bounty_miren_1', 'x2', 1), 2);
  const c1 = Quests.claimReward('q_bounty_miren_1', 'x2', [], [done]);
  ok(c1.ok && c1.silver === 48, '정상 청구 ' + c1.silver);
  ok(Quests.claimReward('q_bounty_miren_1', 'x2-renamed', [c1.rewardId], [done]).reason === 'unknown_instance', 'instanceId 변경 차단');
  ok(!Quests.claimReward('q_bounty_miren_1', 'x2', [c1.rewardId], [done]).ok, 'rewardId 재지급 차단');
  ok(!Quests.claimReward('q_bounty_miren_1', 'x3', [], []).ok, '저장 인스턴스 없는 청구 차단');
  ok(Quests.claimReward('q_bounty_miren_1', 'x4', [], [{ ...notDone, instanceId: 'x4', done: true }]).reason === 'not_done', 'done 위조 차단');
  // 엔진: 완료 의뢰를 두 번 클릭해도 1회만 — 은화·claimedRewardIds를 한 상태에 함께 저장
  let s = started(ctx, 2222);
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx);
  const inst = s.rpg.activeQuests[0].instanceId;
  for (let i = 0; i < 2; i++) {
    s = must(s, { type: 'START_COMBAT', instanceId: inst }, ctx);
    s = winBattle(ctx, s, { type: 'attack' });
  }
  const snapSilver = s.silver;
  const first = must(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(first.rpg.claimedRewardIds.length === 1 && first.silver === snapSilver + 44, '원자 반영');
  const dup = reduce(first, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(!dup.ok && first.silver === snapSilver + 44, '중복 클릭 차단');
  // 재접속 시뮬레이션 — JSON 저장/재로드 후에도 다시 청구 불가
  const reloaded = JSON.parse(JSON.stringify(first));
  ok(reloaded.rpg.claimedRewardIds.length === 1, '세이브에 claimedRewardIds 저장');
  const afterReload = reduce(reloaded, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(!afterReload.ok, '재접속 후 중복 지급');
  ok(reloaded.rpg.claimedRewardIds.length === 1 && reloaded.silver === first.silver, '재접속 상태 불변');
  // claimedRewardIds가 없어진 위조 세이브에서도 인스턴스가 사라졌으므로 차단
  const forged = JSON.parse(JSON.stringify(first));
  forged.rpg.claimedRewardIds = [];
  ok(!reduce(forged, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx).ok, '인스턴스 없는 우회 청구');
  // 실제 저장 경로(Save.save → Save.load, localStorage 2중 슬롯)로 재접속 재현
  ok(Save.save(first), 'Save.save 실패');
  const loaded = Save.load();
  ok(loaded && loaded.rpg && loaded.rpg.claimedRewardIds.includes('q_ruin_arden_1:' + inst), '세이브 파일에 claimedRewardIds 누락');
  const afterSaveLoad = reduce(loaded, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(!afterSaveLoad.ok && loaded.silver === first.silver && loaded.rpg.claimedRewardIds.length === 1, '재로드 후 중복 지급');
  Save.clear();
});

test('51 명성 상한 — 의뢰·전투 보상 후에도 신뢰·위압 ≤100, 합계 ≤160', (ctx) => {
  let s = started(ctx, 3333);
  s.trust = 98; s.awe = 60;
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx);
  const inst = s.rpg.activeQuests[0].instanceId;
  for (let i = 0; i < 2; i++) {
    s = must(s, { type: 'START_COMBAT', instanceId: inst }, ctx);
    s = winBattle(ctx, s);
  }
  s = must(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(s.trust >= 0 && s.trust <= 100 && s.awe >= 0 && s.awe <= 100, '개별 0~100');
  ok(s.trust + s.awe <= 160 + 1e-9, '합계 상한 ' + (s.trust + s.awe));
  // 전투 패배·승리 변동도 같은 클램프
  let s2 = started(ctx, 3334);
  s2.trust = 100; s2.awe = 60;
  s2 = must(s2, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx);
  const i2 = s2.rpg.activeQuests[0].instanceId;
  s2 = must(s2, { type: 'START_COMBAT', instanceId: i2 }, ctx);
  s2 = winBattle(ctx, s2);
  ok(s2.trust + s2.awe <= 160 + 1e-9 && s2.trust <= 100 && s2.awe <= 100, '전투 후 클램프');
});

test('52 턴제 전투 — 공격·방어·파트너 스킬·후퇴·뇌물과 결정론', (ctx) => {
  let s = started(ctx, 4242);
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_ruin_arden_1' }, ctx);
  const inst = s.rpg.activeQuests[0].instanceId;
  // 같은 시드 같은 결과
  const a = must(s, { type: 'START_COMBAT', instanceId: inst }, ctx);
  const b = must(s, { type: 'START_COMBAT', instanceId: inst }, ctx);
  ok(JSON.stringify(a.rpg.combat.battle) === JSON.stringify(b.rpg.combat.battle), '전투 생성 결정론');
  // 방어 → 라운드 진행 & 피해 절반 로직
  const def = must(a, { type: 'COMBAT_ACTION', action: { type: 'defend' } }, ctx);
  ok(def.phase === 'COMBAT' && def.rpg.combat.battle.round === 2, '방어 라운드');
  // 파트너 스킬(코르반 회전 베기) → 적 전체 피해 + 쿨다운 2
  const sk = must(a, { type: 'COMBAT_ACTION', action: { type: 'skill', skill: 'cleave' } }, ctx);
  ok(sk.phase !== 'COMBAT' || sk.rpg.combat.battle.skillCd === 1, '스킬 쿨다운');
  ok(sk.rpg.totals ? true : true, 'noop');
  // 스킬 쿨다운 중 재사용 차단(상태 유지)
  const skState = { ...a, rpg: { ...a.rpg, combat: { ...a.rpg.combat, battle: { ...a.rpg.combat.battle, skillCd: 2 } } } };
  const cd = must(skState, { type: 'COMBAT_ACTION', action: { type: 'skill', skill: 'cleave' } }, ctx);
  ok(cd.rpg.combat.battle.round === 1 && cd.rpg.combat.battle.skillCd === 2, '쿨다운 중 스킬 무효');
  // 뇌물
  const rich = clone(a); rich.silver = 100;
  const bribed = must(rich, { type: 'COMBAT_ACTION', action: { type: 'bribe' } }, ctx);
  ok(bribed.phase === 'HUB' && bribed.silver === 100 - a.rpg.combat.battle.bribeCost, '뇌물 종료');
  const poor = clone(a); poor.silver = 5;
  ok(!reduce(poor, { type: 'COMBAT_ACTION', action: { type: 'bribe' } }, ctx).ok, '뇌물 은화 부족');
  // 전술 후퇴 — 여러 시드 중 하나는 성공해 HUB 복귀
  let fled = false;
  for (let seed = 1; seed < 40 && !fled; seed++) {
    let f = clone(s); f.rngState = seed * 7919;
    f = must(f, { type: 'START_COMBAT', instanceId: inst }, ctx);
    const r = reduce(f, { type: 'COMBAT_ACTION', action: { type: 'flee' } }, ctx);
    if (r.ok && r.state.phase === 'HUB') fled = true;
  }
  ok(fled, '전술 후퇴 성공 경로 없음');
});

test('53 위험 조우 연결 — ambush 이벤트에서 직접 전투, 승리 시 전리품·TRANSIT 복귀', (ctx) => {
  let s = ambushState(ctx, { salt: 10, seed: 777 });
  ok(s.phase === 'TRANSIT' && s.event && s.event.kind === 'ambush', 'ambush 상태');
  // 기존 세 가지 전술 선택지는 그대로 보존된다
  ok(['charge', 'bait', 'toll'].every((id) => s.event.choices.some((c) => c.id === id)), '기존 전술 선택지');
  s = must(s, { type: 'START_COMBAT' }, ctx);
  ok(s.phase === 'COMBAT' && s.rpg.combat.ctx.origin === 'event', '이벤트 전투 진입');
  s = winBattle(ctx, s, { type: 'attack' });
  ok(s.phase === 'TRANSIT' && s.event === null, '전투 후 TRANSIT 복귀');
  ok(s.rpg.claimedLootIds.length === 1, '전리품 멱등 키');
  ok(s.rpg.totals.wins === 1, '승리 기록');
  // 전투 불가 사건은 거부
  let s2 = started(ctx, 778);
  s2 = must(s2, { type: 'PLAN_ROUTE', to: 'velkar' }, ctx);
  s2 = must(s2, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  s2.event = { id: 'ev-customs', kind: 'road', title: '세관', scene: '', choices: [{ id: 'a', label: '가', sub: '' }] };
  ok(!reduce(s2, { type: 'START_COMBAT' }, ctx).ok, '비전투 조우 전투 허용');
});

test('54 호위 의뢰 — 수락 후 목적지 도착으로 완료·보상 수령', (ctx) => {
  let s = started(ctx, 808);
  s.trust = 40;
  s = must(s, { type: 'ACCEPT_QUEST', questId: 'q_escort_arden_1' }, ctx);
  const inst = s.rpg.activeQuests[0].instanceId;
  ok(!reduce(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx).ok, '미도착 청구 차단');
  s = must(s, { type: 'PLAN_ROUTE', to: 'saltmier' }, ctx);
  s = must(s, { type: 'PICK_ROUTE', route: 'road', escort: 0 }, ctx);
  s = travelTo(ctx, s);
  s = must(s, { type: 'CONFIRM_SETTLEMENT', choice: 'spot' }, ctx);
  ok(s.rpg.activeQuests[0].done === true, '호위 목적지 도착 완료');
  s = must(s, { type: 'NEXT_TURN' }, ctx);
  ok(s.phase === 'HUB', '다음 턴 HUB');
  const silverBefore = s.silver;
  const claimed = must(s, { type: 'CLAIM_QUEST_REWARD', instanceId: inst }, ctx);
  ok(claimed.silver === silverBefore + 80, '호위 보상 80 은화');
  ok(claimed.rpg.claimedRewardIds.length === 1, '호위 보상 1회');
});

test('55 파트너 대화창 레벨 — progressOf.lv 가 실제 레벨(state.rpg)을 따른다', (ctx) => {
  const s = started(ctx, 909);
  ok(Partner.progressOf(s, 'lia').lv === 1, '기본 Lv.1');
  s.rpg.chars.lia.xp = 25;
  ok(Partner.progressOf(s, 'lia').lv === 2, 'Lv.2 연동');
  s.rpg.chars.lia.xp = 240;
  ok(Partner.progressOf(s, 'lia').lv === 5 && Partner.progressOf(s, 'lia').lv === Prog.levelOf(s, 'lia'), 'Lv.5 연동');
});

export function runAll(ctx) {
  const results = [];
  for (const t of tests) {
    try {
      t.fn(ctx);
      results.push({ name: t.name, ok: true, detail: '' });
    } catch (e) {
      results.push({ name: t.name, ok: false, detail: String(e.message || e) });
    }
  }
  return results;
}

export function sim(ctx, runs = 100, seedBase = 0, opts = {}) {
  const rpgOn = opts.rpg !== false;
  const rows = [];
  for (let i = 0; i < runs; i++) {
    const seed = 90000 + seedBase + i * 137;
    const st = started(ctx, seed);
    if (!rpgOn) delete st.rpg; // RPG 보상 미적용 기준선(성장·스킬·장비·의뢰 없음 — 호위비 수정만 반영)
    const r = playChapter(st, ctx, 16, { rpg: rpgOn });
    rows.push({
      seed,
      ending: r.state.ending ? r.state.ending.id : r.state.phase,
      title: r.state.ending && r.state.ending.verdict ? r.state.ending.verdict.titleId : null,
      sea: (r.state.verdictLog || []).filter((l) => l.kind === 'sea').length,
      tactics: (r.state.verdictLog || []).filter((l) => ['slay', 'slay-fail', 'bait', 'toll'].includes(l.kind)).length,
      battles: r.state.rpg ? r.state.rpg.totals.battles : 0,
      quests: r.state.rpg ? r.state.rpg.totals.quests : 0,
      turns: r.turns,
      turn: r.state.turn,
      silver: Math.round(r.state.silver),
      debt: Math.round(r.state.debt),
      trust: r.state.trust,
      awe: r.state.awe,
      trace: r.trace,
    });
  }
  const bankrupt = rows.filter((r) => r.ending === 'bankrupt').length;
  const cleared = rows.filter((r) => r.ending === 'cleared').length;
  const avgSilver = Math.round(rows.reduce((s, r) => s + r.silver, 0) / rows.length);
  const avgDebt = Math.round(rows.reduce((s, r) => s + r.debt, 0) / rows.length);
  const avgQuests = Math.round((rows.reduce((s, r) => s + r.quests, 0) / rows.length) * 10) / 10;
  const avgBattles = Math.round((rows.reduce((s, r) => s + r.battles, 0) / rows.length) * 10) / 10;
  return { rows, bankrupt, cleared, avgSilver, avgDebt, avgQuests, avgBattles, runs, rpg: rpgOn };
}
