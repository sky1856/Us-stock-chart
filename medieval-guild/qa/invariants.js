// qa/invariants.js — 엔진 불변식·시나리오 단언(run.html에서 실행).
import { createInitialState, clone } from '../src/state.js';
import { reduce, TRANSITIONS } from '../src/fsm.js';
import * as Econ from '../src/economy.js';
import * as Rumors from '../src/rumors.js';
import * as Events from '../src/events.js';
import { createRng } from '../src/rng.js';
import { playTurn, playChapter } from './policy.js';
import { buildVerdict, verdictStats } from '../src/verdict.js';
import * as Partner from '../src/partner.js';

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

export function sim(ctx, runs = 100, seedBase = 0) {
  const rows = [];
  for (let i = 0; i < runs; i++) {
    const seed = 90000 + seedBase + i * 137;
    const st = started(ctx, seed);
    const r = playChapter(st, ctx, 16);
    rows.push({
      seed,
      ending: r.state.ending ? r.state.ending.id : r.state.phase,
      title: r.state.ending && r.state.ending.verdict ? r.state.ending.verdict.titleId : null,
      sea: (r.state.verdictLog || []).filter((l) => l.kind === 'sea').length,
      tactics: (r.state.verdictLog || []).filter((l) => ['slay', 'slay-fail', 'bait', 'toll'].includes(l.kind)).length,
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
  return { rows, bankrupt, cleared, avgSilver, avgDebt, runs };
}
