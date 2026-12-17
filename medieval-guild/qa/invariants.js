// qa/invariants.js — 엔진 불변식·시나리오 단언(run.html에서 실행).
import { createInitialState, clone } from '../src/state.js';
import { reduce, TRANSITIONS } from '../src/fsm.js';
import * as Econ from '../src/economy.js';
import * as Rumors from '../src/rumors.js';
import { createRng } from '../src/rng.js';
import { playTurn, playChapter } from './policy.js';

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

export function sim(ctx, runs = 100) {
  const rows = [];
  for (let i = 0; i < runs; i++) {
    const seed = 90000 + i * 137;
    const st = started(ctx, seed);
    const r = playChapter(st, ctx, 16);
    rows.push({
      seed,
      ending: r.state.ending ? r.state.ending.id : r.state.phase,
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
