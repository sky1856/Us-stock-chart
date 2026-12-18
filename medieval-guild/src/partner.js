// partner.js — 파트너(리아·아셀·코르반) 조언 엔진.
// 상태 → 조언(순수 함수). DOM을 모른다 — UI는 이 결과만 그린다.
// 다음 단계(레벨·스킬·장비·전투·길드 의뢰)가 붙을 자리는 PROGRESS_SHAPE와 ACTION_KINDS에 비워 둔다.
import * as Econ from './economy.js';
import * as Prog from './rpg/progression.js';

/* ── 파트너 명부 ──────────────────────────────────────────────
   초상화는 확정 캐스트 시트(work/medieval-guild 주연 3인) 그대로 — 얼굴·설정 불변.
   role은 확정 설정을 따른다: 리아=소문상, 아셀=주인공 상인, 코르반=은빛 길드 대세(1막의 호위·위협 창구). */
export const PARTNERS = Object.freeze({
  lia: Object.freeze({
    id: 'lia', name: '리아', role: '소문상 · 시세 조언', kicker: '길드 상단의 소문상',
    portrait: new URL('../assets/portraits/lia.webp', import.meta.url).href, portraitJpg: new URL('../assets/portraits/lia.jpg', import.meta.url).href, tone: 'seal',
  }),
  asel: Object.freeze({
    id: 'asel', name: '아셀', role: '주인공 상인 · 장부 조언', kicker: '하르덴의 장부지기',
    portrait: new URL('../assets/portraits/asel.webp', import.meta.url).href, portraitJpg: new URL('../assets/portraits/asel.jpg', import.meta.url).href, tone: 'ink',
  }),
  korban: Object.freeze({
    id: 'korban', name: '베네딕트 코르반', role: '은빛 길드 · 호위/위협 조언', kicker: '은빛 길드의 대세',
    portrait: new URL('../assets/portraits/korban.webp', import.meta.url).href, portraitJpg: new URL('../assets/portraits/korban.jpg', import.meta.url).href, tone: 'steel',
  }),
});

/** 다음 단계 확장 지점 — 저장되는 파트너 진행도(레벨·스킬·장비·전투·의뢰). */
export const PROGRESS_SHAPE = Object.freeze({
  lv: 1, xp: 0,
  skills: [],                       // [{ id, rank }]
  gear: { wagon: null, blade: null, cloak: null },
  combat: { atk: 0, def: 0, hp: 0 },
  quests: [],                       // [{ id, state, due }]
});

/** 조언 버튼이 지금 쓰는 행동 종류와, 다음 단계에 열릴 종류. */
export const ACTION_KINDS = Object.freeze({
  now: ['buy', 'depart', 'advance', 'event', 'repay'],
  next: ['combat', 'equip', 'skill', 'quest'],
});

export function emptyProgress() {
  return JSON.parse(JSON.stringify(PROGRESS_SHAPE));
}

/** 저장된 진행도(없으면 기본값) — 구세이브에도 안전. 레벨·xp는 state.rpg 성장에서 읽는다(실제 레벨). */
export function progressOf(state, id) {
  const p = state && state.partners && state.partners[id];
  const out = p ? { ...emptyProgress(), ...p } : emptyProgress();
  out.lv = Prog.levelOf(state, id);
  out.xp = Prog.xpOf(state, id);
  out.skills = Prog.skillsOf(state, id).map((sk) => ({ id: sk.id, rank: sk.lv, unlocked: sk.unlocked }));
  out.affinity = Prog.affinityOf(state, id);
  return out;
}

/* ── 계산 ─────────────────────────────────────────────── */

/** 지금 도시에서 실어 나를 때 가장 많이 남는 (품목·도시·수량·순이익).
    opts.only를 주면 그 도시로만 본다(목적지를 이미 골랐을 때 조언이 어긋나지 않게). */
export function bestTrade(state, ctx, opts = {}) {
  const { B, C } = ctx;
  // 길 위의 통행·회유 값을 남겨 둔다 — 전 재산을 화물로 바꾸면 사건에서 손을 묶인다.
  const reserve = Math.min(B.tactic.tollSilver, state.silver * 0.2);
  let best = null;
  for (const good of C.goodOrder) {
    const buy = Econ.buyPrice(state, state.city, good, ctx);
    const cap = Econ.maxBuy(state, state.city, good, ctx);
    const affordable = buy > 0 ? Math.floor(Math.max(0, state.silver - reserve) / buy) : 0;
    const qty = Math.max(1, Math.min(cap, affordable));
    if (cap < 1 || qty < 1 || !(buy > 0)) continue;
    for (const dest of C.cityOrder) {
      if (dest === state.city) continue;
      if (opts.only && dest !== opts.only) continue;
      const est = Econ.estimatedSellPrice(state, dest, good, ctx);
      if (!(est > buy)) continue;
      const route = Econ.isSeaPair(state.city, dest) ? 'sea' : 'road';
      const tollRate = route === 'sea' ? B.route.seaToll : B.route.roadToll;
      const net = (est - buy) * qty - est * qty * tollRate - B.misc.perTrip;
      if (!best || net > best.net) {
        best = { good, dest, qty, buy, est, net, route, tollRate, marginPerUnit: est - buy };
      }
    }
  }
  return best;
}

/** 지금 당장 장사가 안 될 때 — 빈 마차로 향할 만한 도시(도착 예상 차익 기준). */
export function bestPotential(state, ctx) {
  const { C } = ctx;
  let best = null;
  for (const dest of C.cityOrder) {
    if (dest === state.city) continue;
    for (const good of C.goodOrder) {
      const buy = Econ.buyPrice(state, dest, good, ctx);
      const est = Econ.estimatedSellPrice(state, dest, good, ctx);
      const gap = est - buy;
      if (!best || gap > best.gap) best = { city: dest, good, gap };
    }
  }
  return best;
}

function fmtSigned(n) {
  const v = Math.round(Math.abs(n));
  return (n >= 0 ? '+' : '−') + v.toLocaleString('ko-KR');
}

/* ── 조언 ─────────────────────────────────────────────── */

/**
 * 상황 → 파트너·대사·원터치 행동 2개.
 * 반환: { who, partner, kicker, lines:[..], actions:[{ id, kind, label, ... }], note }
 */
export function advise(state, ctx) {
  const { B, C } = ctx;
  const phase = state.phase;
  const cityName = (id) => C.cities[id].name;
  const goodName = (id) => C.goods[id].name;

  /* 1) 길 위의 사건 — 코르반(호위·위협) */
  if (phase === 'TRANSIT' && state.event) {
    const T = B.tactic;
    const strong = state.awe >= T.chargeAwe || state.escort >= T.chargeEscort;
    const tactic = state.event.choices.map((c) => c.effects && c.effects.tactic).find(Boolean);
    const pick = state.event.choices.find((c) => c.effects && c.effects.tactic === (strong ? 'charge' : 'toll'))
      || state.event.choices[0];
    const tollCost = pick.effects && pick.effects.tactic === 'toll'
      ? (pick.effects.tacticSilver != null ? pick.effects.tacticSilver : T.tollSilver) : 0;
    const canPay = tollCost > 0 ? state.silver >= tollCost : true;
    const choice = canPay ? pick : (state.event.choices.find((c) => !(c.effects && c.effects.tactic === 'toll')) || pick);
    return {
      who: 'korban', partner: PARTNERS.korban,
      lines: [
        state.event.title + ' — 길 위에서는 값이 먼저다.',
        strong ? `위압 ${state.awe}이면 돌격해 볼 만하다. 호위는 내가 세운다.` : `싸게 지나가려면 은화 ${tollCost}을 내라. 화물보다 싸다.`,
      ],
      actions: [
        { id: 'ev', kind: 'event', choiceId: choice.id, label: choice.label },
        { id: 'hold', kind: 'hold', label: '지휘를 직접 고른다' },
      ],
      note: tactic || null,
    };
  }

  /* 2) 항해·이동 — 코르반 */
  if (phase === 'TRANSIT' && state.trip) {
    const sea = state.trip.route === 'sea';
    const left = Math.max(0, state.trip.turnsLeft);
    return {
      who: 'korban', partner: PARTNERS.korban,
      lines: [
        sea ? '바다 위다. 돛을 세게 조이면 빨리 닿지.' : '길은 조용하다. 조용할 때가 제일 비싸다.',
        sea ? '해적은 값이 아니라 목숨을 부른다. 계속 가겠나?' : `앞으로 ${left}턴. 냄새가 나면 내가 먼저 간다.`,
      ],
      actions: [
        { id: 'go', kind: 'advance', label: sea ? '돛을 펴라' : '계속 간다' },
        { id: 'hold', kind: 'hold', label: '잠시 멈춘다' },
      ],
    };
  }

  /* 3) 계약 납기 — 아셀(장부) */
  if (state.contract && phase !== 'SETTLE') {
    const k = state.contract;
    const left = k.dueTurn - state.turn;
    const held = state.cargo[k.good] || 0;
    const need = Math.max(0, k.qty - held);
    return {
      who: 'asel', partner: PARTNERS.asel,
      lines: [
        `${k.client.name}의 계약 — ${cityName(k.city)}까지 ${left}턴 남았습니다.`,
        need > 0 ? `${goodName(k.good)} ${need}단위가 아직 비어 있습니다.` : `${goodName(k.good)} ${k.qty}단위는 채웠습니다. 길만 남았습니다.`,
      ],
      actions: [
        { id: 'go', kind: 'depart', to: k.city, label: `${cityName(k.city)}로 출발` },
        need > 0 ? { id: 'fill', kind: 'buy', good: k.good, qty: Math.min(need, Econ.maxBuy(state, state.city, k.good, ctx)), label: `${goodName(k.good)} 채우기` }
          : { id: 'ledger', kind: 'ledger', label: '장부를 편다' },
      ],
    };
  }

  /* 4) 목적지를 이미 골랐으면 — 그 도시 기준으로 조언한다(이름표·화살표와 말이 맞게) */
  const chosen = state.dest && state.dest !== state.city ? state.dest : null;
  if (chosen) {
    const t = bestTrade(state, ctx, { only: chosen });
    const sailNow = phase === 'ROUTE';
    const goAction = { id: 'go', kind: sailNow ? 'sail' : 'depart', to: chosen, label: sailNow ? '지금 출발' : '출발 준비' };
    if (t && t.net > 0) {
      return {
        who: 'lia', partner: PARTNERS.lia,
        lines: [
          `${cityName(chosen)}에서 ${goodName(t.good)}이 비싸요!`,
          `${goodName(t.good)} ${t.qty}칸 실으면 ${fmtSigned(t.net)} 은화 남아요. (통행세 포함 · 호위비 별도)`,
        ],
        actions: [
          { id: 'trade', kind: 'buy', good: t.good, qty: t.qty, label: `${goodName(t.good)} ${t.qty}칸 싣기` },
          goAction,
        ],
        note: `${fmtSigned(t.net)} 은화 · 통행세 포함 · 호위비 별도`,
      };
    }
    const held = C.goodOrder
      .map((g) => ({ g, n: state.cargo[g] || 0 }))
      .sort((a, b) => b.n - a.n)[0];
    if (held && held.n > 0) {
      return {
        who: 'lia', partner: PARTNERS.lia,
        lines: [
          `${cityName(chosen)}로 갈 ${goodName(held.g)} ${held.n}칸은 이미 실었어요.`,
          `짐을 묶고 길만 나서면 돼요.`,
        ],
        actions: [goAction, { id: 'ledger', kind: 'ledger', label: '장부를 편다' }],
      };
    }
    return {
      who: 'lia', partner: PARTNERS.lia,
      lines: [
        `${cityName(chosen)}에는 지금 실어 갈 만한 값이 없어요.`,
        `빈 마차로 가면 턴만 쓰고 값은 도착해야 알죠.`,
      ],
      actions: [goAction, { id: 'ledger', kind: 'ledger', label: '장부를 편다' }],
    };
  }

  /* 5) 장사할 것 — 리아(시세) */
  const trade = bestTrade(state, ctx);
  if (trade && trade.qty >= 1 && trade.net > 0) {
    const profitable = trade.net > 0;
    return {
      who: 'lia', partner: PARTNERS.lia,
      lines: profitable
        ? [
          `${cityName(trade.dest)}에서 ${goodName(trade.good)}이 비싸요!`,
          `${goodName(trade.good)} ${trade.qty}칸 실으면 ${fmtSigned(trade.net)} 은화 남아요. (통행세 포함 · 호위비 별도)`,
        ]
        : [
          `${cityName(trade.dest)}가 ${goodName(trade.good)}을 조금 더 쳐요.`,
          `통행세 떼면 ${fmtSigned(trade.net)} 은화 — 손해는 아니에요. (호위비 별도)`,
        ],
      actions: [
        { id: 'trade', kind: 'buy', good: trade.good, qty: trade.qty, label: `${goodName(trade.good)} ${trade.qty}칸 싣기` },
        { id: 'go', kind: 'depart', to: trade.dest, label: '출발 준비' },
      ],
      note: `${fmtSigned(trade.net)} 은화 · 통행세 포함 · 호위비 별도`,
    };
  }

  /* 6) 갚을 때 — 아셀(장부) */
  if (state.debt > 0 && state.silver >= 500) {
    const pay = Math.min(1000, Math.floor(state.silver / 100) * 100, Math.ceil(state.debt));
    return {
      who: 'asel', partner: PARTNERS.asel,
      lines: [
        `빚 ${Math.round(state.debt).toLocaleString('ko-KR')} 은화가 아직 장부에 있습니다.`,
        `지금 ${Math.round(pay).toLocaleString('ko-KR')} 은화를 갚아 두면 이자 대신 숨통이 틔죠.`,
      ],
      actions: [
        { id: 'repay', kind: 'repay', amount: String(pay), label: `${Math.round(pay).toLocaleString('ko-KR')} 은화 상환` },
        { id: 'go', kind: 'depart', to: bestPotential(state, ctx)?.city, label: '출발 준비' },
      ],
    };
  }

  /* 7) 남은 경우 — 리아, 다음 도시 추천 */
  const pot = bestPotential(state, ctx);
  return {
    who: 'lia', partner: PARTNERS.lia,
    lines: [
      pot ? `${cityName(pot.city)} 쪽 ${goodName(pot.good)} 값이 썩 괜찮아요.` : '지금은 어느 도시도 값이 시원치 않아요.',
      '빈 수레로 한 번 도는 것도 장부에는 남아요.',
    ],
    actions: [
      pot ? { id: 'go', kind: 'depart', to: pot.city, label: '출발 준비' } : { id: 'go', kind: 'hold', label: '시장을 살핀다' },
      { id: 'rumor', kind: 'rumor', label: '소문상 연다' },
    ],
  };
}

/** 조언 대사의 결정론적 서명 — QA가 파트너 교체를 검사할 때 쓴다. */
export function adviceKey(a) {
  return [a.who, a.lines.join(' '), a.actions.map((x) => x.kind + ':' + (x.good || x.to || x.choiceId || x.amount || '')).join('|')].join('#');
}
