// 소문 — 등급·정확도·신선도·파문. 소문을 사면 그 소문이 퍼져 이익이 깎인다.
import * as Prog from './rpg/progression.js';

export const GRADES = ['gossip', 'info', 'fact'];

export function gradeMeta(grade, B, state) {
  const meta = {
    gossip: { price: B.rumor.gossipPrice, accuracy: B.rumor.gossipAccuracy, error: B.rumor.gossipError, fresh: 3 },
    info: { price: B.rumor.infoPrice, accuracy: B.rumor.infoAccuracy, error: B.rumor.infoError, fresh: 4 },
    fact: { price: B.rumor.factPrice, accuracy: B.rumor.factAccuracy, error: B.rumor.factError, fresh: 2 },
  }[grade];
  if (!meta) return meta;
  // 리아 '소문망'(Lv3): 소문 구입가 −10%
  const mult = state ? Prog.rumorPriceMult(state) : 1;
  return { ...meta, price: Math.max(1, Math.round(meta.price * mult)) };
}

export function networkLevel(state) {
  if (state.upgrades.includes('network2')) return 2;
  if (state.upgrades.includes('network1')) return 1;
  return 0;
}

export function gradeLocked(state, grade, B) {
  if (grade === 'info' && state.trust < B.rumor.infoTrust) {
    return '신뢰 ' + B.rumor.infoTrust + ' 이상부터 정보 등급을 살 수 있습니다.';
  }
  if (grade === 'fact' && networkLevel(state) < B.rumor.factNetwork) {
    return '확답은 정보망 ' + B.rumor.factNetwork + '단계(전 도시 정보망)부터 열립니다.';
  }
  return null;
}

/** 턴마다 소문상 진열 — 도시당 3~4장, 매 턴 1~2장 교체 */
export function rollShop(state, ctx, rng) {
  const { B, C } = ctx;
  const size = state.upgrades.includes('network1') ? B.upgrade.network1.shop : B.rumor.shopSize;
  const pool = C.rumors.filter((r) => r.city !== state.city);
  const picked = [];
  const used = new Set();
  let guard = 0;
  while (picked.length < size && guard++ < 80) {
    const r = rng.pick(pool);
    const key = r.city + ':' + r.good;
    if (used.has(key)) continue;
    used.add(key);
    picked.push({
      ...r,
      promised: r.dir === 'up' ? B.rumor.upMult : B.rumor.downMult,
    });
  }
  return picked;
}

/**
 * 소문 구입 — 파문 적용. 실제 배율은 구입 시점에 확정되지만 화면에는 예고값만 보인다.
 * 반환: { ok, reason, rumor, price, promised }
 */
export function buyRumor(state, offerId, grade, ctx, rng) {
  const { B } = ctx;
  const meta = gradeMeta(grade, B, state);
  if (!meta) return { ok: false, reason: '알 수 없는 등급입니다.' };
  const locked = gradeLocked(state, grade, B);
  if (locked) return { ok: false, reason: locked };
  const offer = state.rumorShop.find((o) => o.id === offerId);
  if (!offer) return { ok: false, reason: '이미 사라진 소문입니다.' };
  if (state.silver < meta.price) return { ok: false, reason: '은화가 ' + (meta.price - Math.floor(state.silver)) + ' 부족합니다.' };

  const raw = offer.promised;
  // 파문 — 예고 변동폭 30% 감소
  const promised = 1 + (raw - 1) * (1 - B.rumor.ripple);
  let actual = promised;
  if (rng.next() > meta.accuracy) {
    actual = promised + rng.range(-meta.error, meta.error);
    actual = Math.max(0.55, Math.min(1.8, actual));
  }
  const warn = state.upgrades.includes('talentRia') && Math.abs(actual - promised) > 0.04 && rng.chance(B.upgrade.talentRia.fakeWarn);
  const fresh = meta.fresh + (state.upgrades.includes('network2') ? B.upgrade.network2.fresh : 0);
  const rumor = {
    uid: 'rm' + state.turn + '-' + offer.id + '-' + grade,
    claimId: offer.id,
    city: offer.city,
    good: offer.good,
    dir: offer.dir,
    grade,
    promised,
    actual,
    boughtTurn: state.turn,
    expiresTurn: state.turn + fresh - 1,
    source: offer.source,
    text: offer.text,
    warn,
  };
  return { ok: true, rumor, price: meta.price, promised, warn };
}

/** 거래 성사 예상가 — 예고값(promised)으로 계산한다. 실제 시장은 도착해야 안다. */
export function priceWithPromise(state, city, good, ctx) {
  return state.rumors
    .filter((r) => r.city === city && r.good === good && r.expiresTurn >= state.turn)
    .sort((a, b) => Math.abs(b.promised - 1) - Math.abs(a.promised - 1))
    .map((r) => r.promised)[0];
}
