// 이동 이벤트 — 추첨과 효과 계산. 상태 변경은 fsm이 한다.
import { sellUnitValue } from './economy.js';

export function rollEvent(state, ctx, rng, route) {
  const { B, C } = ctx;
  if (state.eventsThisTrip >= B.event.maxPerTrip) return null;
  const cap = route[0].toUpperCase() + route.slice(1);
  const chance = B.event['chance' + cap] || 0;
  if (!rng.chance(chance)) return null;
  // 육로 위험 구간 — 굴러가면 일반 사건 대신 '전술 습격'이 먼저 온다.
  if ((route === 'road' || route === 'short') && B.event.ambushChance && rng.chance(B.event.ambushChance)) {
    const ambush = C.events.filter((e) => e.kind === 'ambush' && e.route.includes(route));
    if (ambush.length) {
      const ev = rng.pick(ambush);
      return { id: ev.id, kind: ev.kind, title: ev.title, scene: ev.scene, choices: ev.choices };
    }
  }
  const pool = C.events.filter((e) => e.route.includes(route) && e.kind !== 'ambush' && e.id !== (state.lastEventId || ''));
  if (!pool.length) return null;
  const ev = rng.pick(pool);
  return { id: ev.id, kind: ev.kind || 'road', title: ev.title, scene: ev.scene, choices: ev.choices };
}

export function escortLoss(state, ctx) {
  const { B } = ctx;
  const key = ['none', 'merc', 'cavalry', 'elite'][state.escort] || 'none';
  return B.escort[key + 'Loss'];
}

/** 선택의 효과를 실제 수치로 확정한다(난수 사용). */
export function resolveChoice(state, eventChoice, ctx, rng) {
  const { B, C } = ctx;
  const eff = { ...(eventChoice.effects || {}) };
  const plan = { silver: 0, trust: 0, awe: 0, durability: 0, delay: 0, risk: 0, rumorGrade: null, lost: {}, line: '', ledgerNote: '', verdict: null };

  if (eff.silver) plan.silver += eff.silver;
  if (eff.trust) plan.trust += eff.trust;
  if (eff.awe) plan.awe += eff.awe;
  if (eff.durability) plan.durability += eff.durability;
  if (eff.delay) plan.delay += eff.delay;
  if (eff.risk) plan.risk += eff.risk;

  if (eff.tollNow) {
    const v = sellUnitValue(state, state.city, ctx);
    plan.silver -= v * eff.tollNow;
  }

  // 전술 — 호위 돌격 / 미끼 분산 / 은화 회유. 세 갈래가 서로 다른 자원을 쓴다.
  if (eff.tactic) {
    const T = B.tactic || {};
    if (eff.tactic === 'charge') {
      const strong = state.awe >= (T.chargeAwe || 35) || state.escort >= (T.chargeEscort || 2);
      if (strong) {
        const loot = Math.round(rng.range(T.chargeLootMin || 40, T.chargeLootMax || 110) * (1 + state.awe / 260));
        plan.silver += loot;
        plan.awe += T.chargeAweGain || 3;
        plan.line = '호위 돌격 성공 · 전리품 ' + loot + ' 은화';
        plan.verdict = { kind: 'slay', text: '호위 돌격 — ' + loot + ' 은화를 거뒀다' };
      } else {
        const pct = (T.chargeFailLoss || 0.3) * escortLoss(state, ctx);
        const lost = takeShare(state, pct);
        for (const [g, q] of Object.entries(lost)) plan.lost[g] = (plan.lost[g] || 0) + q;
        plan.trust += T.chargeTrustFail || -4;
        plan.awe += 2;
        plan.line = '돌격이 무너졌다 · 화물 ' + Math.round(pct * 100) + '% 손실';
        plan.verdict = { kind: 'slay-fail', text: '호위 돌격 — 무너졌다. 화물 ' + Math.round(pct * 100) + '% 손실' };
      }
    } else if (eff.tactic === 'bait') {
      const pct = T.baitLoss || 0.12;
      const lost = takeShare(state, pct);
      for (const [g, q] of Object.entries(lost)) plan.lost[g] = (plan.lost[g] || 0) + q;
      plan.awe += T.baitAwe || 2;
      plan.line = '미끼를 버렸다 · 화물 ' + Math.round(pct * 100) + '% 손실, 무사 통과';
      plan.verdict = { kind: 'bait', text: '미끼 분산 — 화물 ' + Math.round(pct * 100) + '%를 두고 지나갔다' };
    } else if (eff.tactic === 'toll') {
      const cost = eff.tacticSilver != null ? eff.tacticSilver : (T.tollSilver || 70);
      plan.silver -= cost;
      plan.line = '은화 ' + cost + '을 건넸다 · 안전 통과';
      plan.verdict = { kind: 'toll', text: '은화 회유 — ' + cost + ' 은화로 길을 샀다' };
    }
  }

  if (eff.cargoLoss) {
    const escortFactor = escortLoss(state, ctx);
    const pct = eff.cargoLoss * escortFactor;
    for (const g of Object.keys(state.cargo)) {
      const qty = state.cargo[g];
      if (qty <= 0) continue;
      const lost = Math.min(qty, Math.max(pct > 0 ? 1 : 0, Math.round(qty * pct)));
      if (lost > 0) plan.lost[g] = lost;
    }
    plan.line = '화물 ' + Math.round(pct * 100) + '% 손실';
  }

  if (eff.goods) {
    for (const [g, q] of Object.entries(eff.goods)) {
      if (q < 0) plan.lost[g] = (plan.lost[g] || 0) + Math.min(state.cargo[g] || 0, -q);
    }
  }

  if (eff.hide) {
    if (rng.chance(0.6)) {
      plan.line = '세관을 통과했다 · 통행세 0';
      plan.ledgerNote = '숨김 성공';
    } else {
      for (const g of Object.keys(state.cargo)) {
        const qty = state.cargo[g];
        if (qty > 0) plan.lost[g] = Math.min(qty, Math.max(1, Math.round(qty * 0.4)));
      }
      plan.awe += 15;
      plan.line = '적발 · 화물 40% 압수';
      plan.ledgerNote = '숨김 적발';
    }
  }

  if (eff.rumor) plan.rumorGrade = eff.rumor;

  if (eff.ledger) plan.ledgerNote = plan.ledgerNote || eventChoice.label;

  return plan;
}

/** 화물을 비율만큼 덜어낸다(최소 1단위). 전술·재해가 같은 규칙을 쓴다. */
function takeShare(state, pct) {
  const lost = {};
  for (const g of Object.keys(state.cargo)) {
    const qty = state.cargo[g];
    if (qty <= 0) continue;
    const n = Math.min(qty, Math.max(pct > 0 ? 1 : 0, Math.round(qty * pct)));
    if (n > 0) lost[g] = n;
  }
  return lost;
}

export function grantRumor(state, grade, ctx, rng) {
  const { B, C } = ctx;
  const city = rng.pick(C.cityOrder.filter((c) => c !== state.city));
  const good = rng.pick(C.goodOrder);
  const dir = rng.chance(0.7) ? 'up' : 'down';
  const raw = dir === 'up' ? B.rumor.upMult : B.rumor.downMult;
  const promised = 1 + (raw - 1) * (1 - B.rumor.ripple);
  const fresh = grade === 'fact' ? 2 : 3;
  return {
    uid: 'rf' + state.turn + '-' + city + '-' + good + '-' + Math.floor(rng.next() * 9999),
    claimId: 'granted',
    city, good, dir, grade,
    promised,
    actual: promised,
    boughtTurn: state.turn,
    expiresTurn: state.turn + fresh - 1,
    source: '경쟁 상단',
    text: '마주 선 상단이 흘린 확답 — ' + C.cities[city].name + '의 ' + C.goods[good].name + ' 값이 움직인다.',
    warn: false,
  };
}
