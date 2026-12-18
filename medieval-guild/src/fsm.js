// fsm.js — 코드의 유일한 흐름 정의. 표에 없는 인텐트는 어떤 상태에서도 실행 불가.
import { createRng } from './rng.js';
import { clone, pushLedger, applyRep } from './state.js';
import * as Econ from './economy.js';
import * as Rumors from './rumors.js';
import * as Events from './events.js';
import { recordVerdict, buildVerdict } from './verdict.js';
import { silver as fSilver, gradeName, choiceName } from './format.js';
import * as Gear from './rpg/gear.js';
import * as Quests from './rpg/quests.js';
import * as Combat from './rpg/combat.js';
import * as Prog from './rpg/progression.js';

export const TRANSITIONS = Object.freeze({
  TITLE: { START_GAME: 'HUB' },
  HUB: {
    OPEN_MARKET: 'MARKET', CLOSE_MARKET: 'HUB', UPGRADE: 'HUB', ACCEPT_CONTRACT: 'HUB',
    REPAY: 'HUB', REST: 'HUB', OPEN_LEDGER: 'HUB', PLAN_ROUTE: 'ROUTE',
    BUY_GEAR: 'HUB', EQUIP_GEAR: 'HUB', SELL_GEAR: 'HUB',
    ACCEPT_QUEST: 'HUB', CLAIM_QUEST_REWARD: 'HUB', START_COMBAT: 'COMBAT',
  },
  MARKET: {
    BUY: 'MARKET', SELL: 'MARKET', BUY_RUMOR: 'MARKET',
    PLAN_ROUTE: 'ROUTE', CLOSE_MARKET: 'HUB',
  },
  // 목적지 화면에서도 다시 고를 수 있고(PLAN_ROUTE), 시장을 잠깐 열 수 있다(OPEN_MARKET).
  ROUTE: { PICK_ROUTE: 'TRANSIT', BACK: 'MARKET', PLAN_ROUTE: 'ROUTE', OPEN_MARKET: 'MARKET' },
  TRANSIT: { ADVANCE: 'TRANSIT', RESOLVE_EVENT: 'TRANSIT', START_COMBAT: 'COMBAT' },
  // 위험 조우·유적 탐사 시 펼쳐지는 턴제 전술 전투. 종료되면 원래 단계(TRANSIT/HUB)로 돌아간다.
  COMBAT: { COMBAT_ACTION: 'COMBAT' },
  SETTLE: { CONFIRM_SETTLEMENT: 'SETTLE', NEXT_TURN: 'HUB' },
  ENDING: {},
});

// 길 위에서 직접 싸울 수 있는 위험 조우
const RPG_INTENTS = new Set(['BUY_GEAR', 'SELL_GEAR', 'EQUIP_GEAR', 'ACCEPT_QUEST', 'CLAIM_QUEST_REWARD', 'START_COMBAT', 'COMBAT_ACTION']);
const FIGHTABLE_EVENTS = new Set(['ev-ambush', 'ev-bandits', 'ev-pirates', 'ev-guard']);
export function canFightEvent(ev) {
  return !!(ev && (ev.kind === 'ambush' || FIGHTABLE_EVENTS.has(ev.id)));
}

export function eventEnemies(ev) {
  if (!ev) return ['bandit'];
  if (ev.id === 'ev-pirates') return ['pirate', 'pirate'];
  if (ev.id === 'ev-guard') return ['bandit', 'bandit'];
  return ['bandit', 'bandit'];
}

function questFailReason(reason) {
  return ({
    not_done: '아직 의뢰 목표를 달성하지 못했습니다.',
    already_paid: '이미 보상을 받은 의뢰입니다.',
    already_claimed: '이미 보상을 받은 의뢰입니다.',
    unknown_instance: '사라졌거나 이미 정리된 의뢰입니다.',
    instance_mismatch: '의뢰 정보가 일치하지 않습니다.',
    cooldown: '아직 반복 수락 쿨다운이 끝나지 않았습니다.',
    invalid: '의뢰 정보가 올바르지 않습니다.',
  }[reason] || '보상을 받을 수 없습니다.');
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function routeTurns(state, route, B, from, to) {
  return Econ.routeTurnsFor(route, from || state.city, to || state.dest, B);
}

export function can(state, intent, ctx) {
  const { B, C } = ctx;
  const t = TRANSITIONS[state.phase];
  if (!t) return { ok: false, reason: '지금은 행동할 수 없습니다.' };
  if (!(intent.type in t) && intent.type !== 'OPEN_LEDGER') {
    return { ok: false, reason: '지금 단계에서는 할 수 없습니다.' };
  }
  switch (intent.type) {
    case 'BUY': {
      if (!C.goodOrder.includes(intent.good)) return { ok: false, reason: '없는 교역품입니다.' };
      const qty = Number(intent.qty);
      if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) return { ok: false, reason: '수량을 확인하세요.' };
      const affordable = Econ.maxAffordable(state, state.city, intent.good, ctx);
      const loadable = Econ.maxLoadable(state, state.city, intent.good, ctx);
      if (qty > affordable) return { ok: false, reason: '은화가 ' + fSilver(Econ.buyPrice(state, state.city, intent.good, ctx) * qty - state.silver) + ' 부족합니다.' };
      if (qty > loadable) return { ok: false, reason: '적재 ' + Econ.capacity(state, B) + '칸을 넘습니다 (남은 ' + fSilver(Econ.capacity(state, B) - Econ.cargoWeight(state, B)) + '칸).' };
      return { ok: true };
    }
    case 'SELL': {
      const qty = Number(intent.qty);
      if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) return { ok: false, reason: '수량을 확인하세요.' };
      if ((state.cargo[intent.good] || 0) < qty) return { ok: false, reason: '보유 수량이 부족합니다.' };
      return { ok: true };
    }
    case 'BUY_RUMOR': {
      const lock = Rumors.gradeLocked(state, intent.grade, B);
      if (lock) return { ok: false, reason: lock };
      const meta = Rumors.gradeMeta(intent.grade, B, state);
      if (state.silver < meta.price) return { ok: false, reason: '은화가 ' + (meta.price - Math.floor(state.silver)) + ' 부족합니다.' };
      if (!state.rumorShop.some((o) => o.id === intent.offerId)) return { ok: false, reason: '이미 사라진 소문입니다.' };
      return { ok: true };
    }
    case 'PLAN_ROUTE': {
      if (!C.cityOrder.includes(intent.to)) return { ok: false, reason: '없는 도시입니다.' };
      if (intent.to === state.city) return { ok: false, reason: '지금 있는 도시입니다.' };
      return { ok: true };
    }
    case 'PICK_ROUTE': {
      if (!state.dest) return { ok: false, reason: '목적지를 먼저 정하세요.' };
      if (intent.route !== 'sea' && !C.routeOrder.includes(intent.route)) return { ok: false, reason: '없는 경로입니다.' };
      if (intent.route === 'sea' && !Econ.isSeaPair(state.city, state.dest)) return { ok: false, reason: '이 두 도시 사이에는 해상 항로가 없습니다.' };
      if (intent.route === 'water' && Econ.seasonKey(state.turn, B) === 'winter') return { ok: false, reason: '겨울에는 수로가 폐쇄됩니다.' };
      if (![0, 1, 2, 3].includes(intent.escort)) return { ok: false, reason: '호위 편성이 잘못되었습니다.' };
      const load = Econ.cargoWeight(state, B, intent.route);
      if (load > Econ.capacity(state, B) + 1e-9) return { ok: false, reason: '적재가 마차 칸을 넘습니다.' };
      return { ok: true };
    }
    case 'ADVANCE': {
      if (state.event) return { ok: false, reason: '먼저 이벤트를 처리하세요.' };
      if (!state.trip) return { ok: false, reason: '여정이 없습니다.' };
      return { ok: true };
    }
    case 'RESOLVE_EVENT': {
      if (!state.event) return { ok: false, reason: '처리할 이벤트가 없습니다.' };
      const ch = state.event.choices.find((c) => c.id === intent.choiceId);
      if (!ch) return { ok: false, reason: '없는 선택입니다.' };
      const need = ch.effects && ch.effects.goods && ch.effects.goods.grain;
      if (need && (state.cargo.grain || 0) < -need) return { ok: false, reason: '나눌 곡물이 모자랍니다.' };
      if (ch.effects && ch.effects.tactic === 'toll') {
        const cost = ch.effects.tacticSilver != null ? ch.effects.tacticSilver : ((B.tactic && B.tactic.tollSilver) || 70);
        if (state.silver < cost) return { ok: false, reason: '은화가 ' + Math.round(cost - state.silver) + ' 부족합니다.' };
      }
      return { ok: true };
    }
    case 'CONFIRM_SETTLEMENT': {
      if (state.settleResult) return { ok: false, reason: '이미 정산된 여정입니다.' };
      if (state.trip && state.trip.settled) return { ok: false, reason: '이미 정산된 여정입니다.' };
      const q = Econ.quoteSettlement(state, ctx, intent.choice);
      if (!q.ok) return { ok: false, reason: q.reason };
      return { ok: true };
    }
    case 'NEXT_TURN': {
      if (!state.settleResult) return { ok: false, reason: '정산을 먼저 확정하세요.' };
      return { ok: true };
    }
    case 'ACCEPT_CONTRACT': {
      if (state.contract) return { ok: false, reason: '이미 진행 중인 계약이 있습니다.' };
      if (!state.offers.some((o) => o.id === intent.id)) return { ok: false, reason: '이미 사라진 제안입니다.' };
      return { ok: true };
    }
    case 'REPAY': {
      if (state.debt <= 0) return { ok: false, reason: '갚을 빚이 없습니다.' };
      if (intent.amount !== 'all' && (!(Number(intent.amount) > 0))) return { ok: false, reason: '상환액을 확인하세요.' };
      const amount = intent.amount === 'all' ? Math.min(state.silver, state.debt) : Number(intent.amount);
      if (amount > state.silver) return { ok: false, reason: '은화가 부족합니다.' };
      if (amount > state.debt) return { ok: false, reason: '빚보다 많이 갚을 수 없습니다.' };
      return { ok: true };
    }
    case 'UPGRADE': {
      const u = C.upgrades.find((x) => x.id === intent.id);
      if (!u) return { ok: false, reason: '없는 설비입니다.' };
      if (state.upgrades.includes(u.id)) return { ok: false, reason: '이미 보유했습니다.' };
      if (u.need && !state.upgrades.includes(u.need)) return { ok: false, reason: '이전 단계가 필요합니다.' };
      if (state.silver < u.cost) return { ok: false, reason: '은화가 ' + fSilver(u.cost - state.silver) + ' 부족합니다.' };
      return { ok: true };
    }
    case 'BUY_GEAR': {
      const item = Gear.getGear(intent.itemId);
      if (!item) return { ok: false, reason: '없는 장비입니다.' };
      const price = Gear.shopPrice(item, { cityCoef: Prog.cityShopCoef(state.city), trust: Prog.shopTrust(state) });
      if (state.silver < price) return { ok: false, reason: '은화가 ' + fSilver(price - state.silver) + ' 부족합니다.' };
      return { ok: true };
    }
    case 'SELL_GEAR': {
      const item = Gear.getGear(intent.itemId);
      if (!item) return { ok: false, reason: '없는 장비입니다.' };
      if (!Prog.ownsGear(state, item.id)) return { ok: false, reason: '보유하지 않은 장비입니다.' };
      if (Prog.isEquipped(state, item.id)) return { ok: false, reason: '장착 중인 장비는 먼저 해제하세요.' };
      return { ok: true };
    }
    case 'EQUIP_GEAR': {
      const item = Gear.getGear(intent.itemId);
      if (!item) return { ok: false, reason: '없는 장비입니다.' };
      if (!Prog.ownsGear(state, item.id)) return { ok: false, reason: '보유하지 않은 장비입니다.' };
      return { ok: true };
    }
    case 'ACCEPT_QUEST': {
      const quest = Quests.getQuest(intent.questId);
      if (!quest) return { ok: false, reason: '없는 의뢰입니다.' };
      if (quest.city !== state.city) return { ok: false, reason: '이 도시 길드의 의뢰가 아닙니다.' };
      const rpg = Prog.rpgOf(state);
      if (rpg.activeQuests.length >= Prog.MAX_ACTIVE_QUESTS) return { ok: false, reason: '동시에 수행할 수 있는 의뢰는 ' + Prog.MAX_ACTIVE_QUESTS + '건까지입니다.' };
      const acc = Quests.canAccept(quest, Prog.questAcceptCtx(state));
      if (!acc.ok) {
        const why = { trust: '신뢰가 부족합니다.', awe: '위압이 부족합니다.', already_active: '이미 수행 중인 의뢰입니다.', cooldown: '반복 수락 대기 중입니다(턴 ' + acc.readyTurn + '부터).' }[acc.reason] || '지금은 수락할 수 없습니다.';
        return { ok: false, reason: why };
      }
      if (state.silver < (quest.cost || 0)) return { ok: false, reason: '착수금 ' + fSilver((quest.cost || 0) - state.silver) + ' 은화가 부족합니다.' };
      return { ok: true };
    }
    case 'CLAIM_QUEST_REWARD': {
      const inst = Prog.findActiveQuest(state, intent.instanceId);
      if (!inst) return { ok: false, reason: '사라졌거나 이미 정리된 의뢰입니다.' };
      const rpg = Prog.rpgOf(state);
      const claim = Quests.claimReward(inst.questId, inst.instanceId, rpg.claimedRewardIds, rpg.activeQuests);
      if (!claim.ok) return { ok: false, reason: questFailReason(claim.reason) };
      return { ok: true };
    }
    case 'START_COMBAT': {
      if (state.phase === 'HUB') {
        const inst = Prog.findActiveQuest(state, intent.instanceId);
        if (!inst) return { ok: false, reason: '출동할 의뢰가 없습니다.' };
        if (inst.done) return { ok: false, reason: '이미 달성한 의뢰입니다. 보상을 받으세요.' };
        const quest = Quests.getQuest(inst.questId);
        if (!quest) return { ok: false, reason: '없는 의뢰입니다.' };
        if (quest.type === 'escort' || !Prog.encounterFor(quest.id).length) return { ok: false, reason: '이 의뢰는 탐사 전투가 아니라 목적지 도착으로 완료됩니다.' };
        return { ok: true };
      }
      if (!state.event) return { ok: false, reason: '맞설 조우가 없습니다.' };
      if (!canFightEvent(state.event)) return { ok: false, reason: '이 조우는 전투로 풀 수 없습니다.' };
      return { ok: true };
    }
    case 'COMBAT_ACTION': {
      const c = state.rpg && state.rpg.combat;
      if (!c || !c.battle) return { ok: false, reason: '진행 중인 전투가 없습니다.' };
      if (c.battle.status !== 'ongoing') return { ok: false, reason: '이미 끝난 전투입니다.' };
      const act = intent.action || {};
      if (!Combat.COMBAT_ACTIONS.includes(act.type)) return { ok: false, reason: '알 수 없는 전투 행동입니다.' };
      if (act.type === 'bribe' && state.silver < c.battle.bribeCost) return { ok: false, reason: '은화가 ' + Math.ceil(c.battle.bribeCost - state.silver) + ' 부족합니다.' };
      if (act.type === 'skill' && act.skill && !Combat.COMBAT_SKILLS.includes(act.skill)) return { ok: false, reason: '없는 파트너 스킬입니다.' };
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}

export function reduce(state, intent, ctx) {
  const { B, C } = ctx;
  const check = can(state, intent, ctx);
  if (!check.ok) return { ok: false, reason: check.reason, state };

  const s = clone(state);
  const rng = createRng(s.rngState);
  const effects = [];
  // RPG 전용 인텐트는 구세이브(state.rpg 없음)라도 기본 스키마를 갖춘 뒤 처리한다.
  if (RPG_INTENTS.has(intent.type) && (!s.rpg || !s.rpg.chars)) Prog.ensureRpg(s);

  switch (intent.type) {
    case 'START_GAME': {
      s.phase = 'HUB';
      s.startedAt = Date.now();
      s.rumorShop = Rumors.rollShop(s, ctx, rng);
      s.offers = rollOffers(s, ctx, rng);
      s.rumors.push(Events.grantRumor(s, 'fact', ctx, rng));
      pushLedger(s, '[턴 01] 아버지의 장부 첫 장 — 확답 1건을 손에 넣었다', { kind: 'story', net: 0 });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'OPEN_MARKET':
      s.phase = 'MARKET';
      break;
    case 'CLOSE_MARKET':
      s.phase = 'HUB';
      break;
    case 'BUY': {
      const unit = Econ.buyPrice(s, s.city, intent.good, ctx);
      const total = unit * intent.qty;
      s.silver -= total;
      s.cargo[intent.good] += intent.qty;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + ' · ' + C.goods[intent.good].name + ' ' + intent.qty + '단위 매입 · ' + fSilver(total) + ' 은화', { kind: 'buy', net: -total });
      effects.push({ type: 'SFX', id: 'coin' });
      break;
    }
    case 'SELL': {
      const unit = Econ.sellPrice(s, s.city, intent.good, ctx);
      const total = unit * intent.qty;
      s.silver += total;
      s.cargo[intent.good] -= intent.qty;
      const key = s.city + ':' + intent.good;
      s.depth[key] = (s.depth[key] || 0) + intent.qty;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + ' · ' + C.goods[intent.good].name + ' ' + intent.qty + '단위 매도 · +' + fSilver(total) + ' 은화', { kind: 'sell', net: total });
      effects.push({ type: 'SFX', id: 'coin' });
      break;
    }
    case 'BUY_RUMOR': {
      const res = Rumors.buyRumor(s, intent.offerId, intent.grade, ctx, rng);
      if (!res.ok) return { ok: false, reason: res.reason, state };
      s.silver -= res.price;
      s.rumors.push(res.rumor);
      s.rumorShop = s.rumorShop.filter((o) => o.id !== intent.offerId);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 소문 구입 · ' + gradeName(intent.grade) + ' · ' + C.cities[res.rumor.city].name + ' ' + C.goods[res.rumor.good].name + (res.warn ? ' · 리아의 경고' : ''), { kind: 'rumor', net: -res.price });
      effects.push({ type: 'SFX', id: 'rumor' });
      effects.push({ type: 'RIPPLE', city: res.rumor.city, good: res.rumor.good });
      break;
    }
    case 'PLAN_ROUTE':
      s.dest = intent.to;
      s.phase = 'ROUTE';
      break;
    case 'BACK':
      s.phase = 'MARKET';
      s.dest = null;
      break;
    case 'PICK_ROUTE': {
      const turns = routeTurns(s, intent.route, B);
      s.trip = {
        id: 'trip-' + s.seed + '-' + s.turn,
        settlementId: 'st-' + s.seed + '-' + s.turn + '-' + s.city + '-' + s.dest + '-' + intent.route,
        from: s.city,
        to: s.dest,
        route: intent.route,
        vessel: intent.route === 'sea' ? 'ship' : 'wagon',
        escort: intent.escort,
        turns: turns,
        turnsTotal: turns,
        turnsLeft: turns,
        settled: false,
        riskBonus: 0,
      };
      s.escort = intent.escort;
      s.eventsThisTrip = 0;
      s.event = null;
      s.phase = 'TRANSIT';
      if (intent.route === 'sea') {
        recordVerdict(s, {
          kind: 'sea',
          text: C.cities[s.trip.from].name + ' → ' + C.cities[s.trip.to].name + ' · 해상 항로 출항(범선) · 육로 두 계절을 한 계절로',
        });
      }
      s.event = Events.rollEvent(s, ctx, rng, intent.route);
      if (s.event) s.lastEventId = s.event.id;
      effects.push({ type: 'SFX', id: 'depart' });
      break;
    }
    case 'RESOLVE_EVENT': {
      const ch = s.event.choices.find((c) => c.id === intent.choiceId);
      const title = s.event.title;
      const plan = Events.resolveChoice(s, ch, ctx, rng);
      // 화물 손실
      for (const [g, q] of Object.entries(plan.lost)) {
        const take = Math.min(s.cargo[g] || 0, q);
        s.cargo[g] -= take;
        if (take > 0) plan.line = (plan.line ? plan.line + ' · ' : '') + C.goods[g].name + ' ' + take + '단위 손실';
      }
      s.silver = Math.max(0, s.silver + plan.silver);
      applyRep(s, plan.trust, plan.awe, B);
      s.trip.turnsLeft += plan.delay;
      s.trip.riskBonus += plan.risk;
      if (plan.rumorGrade) {
        s.rumors.push(Events.grantRumor(s, plan.rumorGrade, ctx, rng));
        s.rumorShop = s.rumorShop;
      }
      s.eventsThisTrip += 1;
      s.event = null;
      // 판결문 — 전술·해상 선택은 결과까지 한 줄로 남긴다.
      if (plan.verdict) recordVerdict(s, plan.verdict);
      else if (s.trip.route === 'sea') recordVerdict(s, { kind: 'wreck', text: title + ' — ' + ch.label + (plan.line ? ' · ' + plan.line : '') });
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.trip.from].name + '→' + C.cities[s.trip.to].name + ' · ' + ch.label + (plan.ledgerNote ? ' · ' + plan.ledgerNote : ''), { kind: 'event', net: plan.silver });
      effects.push({ type: 'SFX', id: plan.ledgerNote ? 'seal' : 'paper' });
      if (plan.line) effects.push({ type: 'TOAST', text: plan.line });
      break;
    }
    case 'ADVANCE': {
      s.trip.turnsLeft -= 1;
      if (s.trip.turnsLeft > 0) {
        s.event = Events.rollEvent(s, ctx, rng, s.trip.route);
        if (s.event) s.lastEventId = s.event.id;
      } else {
        s.city = s.trip.to;
        s.phase = 'SETTLE';
        s.settleChoice = null;
        s.settleResult = null;
        effects.push({ type: 'SFX', id: 'arrive' });
      }
      break;
    }
    case 'CONFIRM_SETTLEMENT': {
      const q = Econ.quoteSettlement(s, ctx, intent.choice);
      if (!q.ok) return { ok: false, reason: q.reason, state };
      if (s.settledIds.includes(s.trip.settlementId)) return { ok: false, reason: '이미 정산된 여정입니다.', state };
      const before = s.silver;
      let net = q.net;
      for (const g of Object.keys(q.sold)) {
        s.cargo[g] = Math.max(0, s.cargo[g] - q.sold[g]);
        const key = s.city + ':' + g;
        s.depth[key] = (s.depth[key] || 0) + q.sold[g];
      }
      // 지갑이 음수가 될 상황이면 실제 반영액으로 견적을 교정 — 장부·영수증·지갑이 같은 수를 말한다.
      if (before + net < 0) { net = -before; q.net = net; }
      s.silver = Math.max(0, before + net);
      applyRep(s, q.trust, q.awe, B);
      if (q.grudge) s.grudge[s.city] = s.turn + q.grudge - 1;
      const line = Econ.ledgerLine(q, s, ctx);
      pushLedger(s, line, { kind: 'settle', net, city: s.city });
      if (q.choice !== 'spot' || q.revenue > 0) {
        recordVerdict(s, {
          kind: q.choice,
          text: C.cities[s.city].name + ' 도착 — ' + choiceName(q.choice) + ' · ' + (net >= 0 ? '순이익 ' : '손실 ') + Math.abs(Math.round(net)) + ' 은화',
        });
      }
      s.settleResult = { ...q, net, line, silverBefore: before, silverAfter: s.silver };
      s.trip.settled = true;
      s.settledIds.push(s.trip.settlementId);
      if (q.choice === 'contract' || q.choice === 'delay' || q.choice === 'break') s.contract = null;
      // RPG 성장 — 무역 한 동이를 마치면 경험치. 정상 플레이 2턴 안에 첫 레벨업(아셀 25).
      if (s.rpg) {
        const bonus = net > 0 ? 5 : 0;
        const ups = Prog.grantXp(s, { asel: 15 + bonus, lia: 10 + bonus, korban: 10 + bonus });
        Prog.addAffinity(s, 'lia', 1);
        for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
        // 호위 의뢰 — 목적지 도착으로 완료
        for (const inst of s.rpg.activeQuests) {
          if (inst.done) continue;
          const quest = Quests.getQuest(inst.questId);
          if (quest && quest.type === 'escort' && quest.dest === s.city) {
            const idx = s.rpg.activeQuests.findIndex((x) => x.instanceId === inst.instanceId);
            if (idx >= 0) s.rpg.activeQuests[idx] = Quests.recordQuestProgress(inst, quest.target);
            effects.push({ type: 'TOAST', text: '호위 의뢰 목적지 도착 — ' + quest.name + ' · 길드 의뢰판에서 보상을 받으세요' });
          }
        }
      }
      effects.push({ type: 'SFX', id: q.greedy ? 'greed' : 'seal' });
      effects.push({ type: 'TOAST', text: line });
      break;
    }
    case 'NEXT_TURN': {
      endTurn(s, ctx, rng, effects);
      break;
    }
    case 'ACCEPT_CONTRACT': {
      const o = s.offers.find((x) => x.id === intent.id);
      s.contract = { ...o, acceptedTurn: s.turn, advance: o.advance };
      s.silver += o.advance;
      s.offers = s.offers.filter((x) => x.id !== o.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 계약 · ' + o.client.name + ' · ' + C.goods[o.good].name + ' ' + o.qty + '단위 → ' + C.cities[o.city].name + ' (계약금 +' + fSilver(o.advance) + ')', { kind: 'contract', net: o.advance });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'REPAY': {
      const amount = intent.amount === 'all' ? Math.min(s.silver, s.debt) : Number(intent.amount);
      s.silver -= amount;
      s.debt -= amount;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 채권자 도렌 · 상환 ' + fSilver(amount) + ' 은화 · 남은 빚 ' + fSilver(s.debt), { kind: 'repay', net: -amount });
      effects.push({ type: 'SFX', id: 'coin' });
      if (s.debt <= 0) {
        s.phase = 'ENDING';
        s.ending = {
          id: 'cleared',
          title: '빚의 장부가 닫혔다',
          body: '15번의 계절 안에 3,000 은화가 사라졌다. 남은 것은 아버지의 장부 한 권과, 당신의 이름으로 쓰인 새 장부 한 권이다.',
          trust: s.trust,
        };
        s.ending.verdict = buildVerdict(s, ctx);
      }
      break;
    }
    case 'UPGRADE': {
      const u = C.upgrades.find((x) => x.id === intent.id);
      s.silver -= u.cost;
      s.upgrades.push(u.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 설비 · ' + u.name + ' · −' + fSilver(u.cost) + ' 은화', { kind: 'upgrade', net: -u.cost });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'BUY_GEAR': {
      const item = Gear.getGear(intent.itemId);
      const price = Gear.shopPrice(item, { cityCoef: Prog.cityShopCoef(s.city), trust: Prog.shopTrust(s) });
      s.silver -= price;
      s.rpg.inventory.push(item.id);
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 장비 구입 · ' + item.name + ' · −' + fSilver(price) + ' 은화', { kind: 'gear', net: -price });
      effects.push({ type: 'SFX', id: 'coin' });
      effects.push({ type: 'TOAST', text: item.name + ' 구입 — 장비 탭에서 장착하세요' });
      break;
    }
    case 'SELL_GEAR': {
      const item = Gear.getGear(intent.itemId);
      const price = Gear.sellPrice(item);
      const idx = s.rpg.inventory.indexOf(item.id);
      if (idx >= 0) s.rpg.inventory.splice(idx, 1);
      s.silver += price;
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 장비 되팔기 · ' + item.name + ' · +' + fSilver(price) + ' 은화', { kind: 'gear', net: price });
      effects.push({ type: 'SFX', id: 'coin' });
      break;
    }
    case 'EQUIP_GEAR': {
      const item = Gear.getGear(intent.itemId);
      const slot = item.slot;
      if (s.rpg.equipped[slot] === item.id) s.rpg.equipped[slot] = null;
      else s.rpg.equipped[slot] = item.id;
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'ACCEPT_QUEST': {
      const quest = Quests.getQuest(intent.questId);
      s.silver -= quest.cost || 0;
      s.rpg.seq = (s.rpg.seq || 0) + 1;
      const instId = 'q' + s.turn + '-' + s.rpg.seq;
      s.rpg.activeQuests.push(Quests.createQuestInstance(quest.id, instId, s.turn));
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 길드 의뢰 수락 · ' + quest.name + ' · 착수금 −' + fSilver(quest.cost || 0) + ' 은화', { kind: 'quest', net: -(quest.cost || 0) });
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'CLAIM_QUEST_REWARD': {
      const inst = s.rpg.activeQuests.find((q) => String(q.instanceId) === String(intent.instanceId));
      if (!inst) return { ok: false, reason: '사라졌거나 이미 정리된 의뢰입니다.', state };
      const claim = Quests.claimReward(inst.questId, inst.instanceId, s.rpg.claimedRewardIds, s.rpg.activeQuests);
      if (!claim.ok) return { ok: false, reason: questFailReason(claim.reason), state };
      const quest = Quests.getQuest(inst.questId);
      // 원자적 반영 — 은화·명성(상한 클램프)·지급 ID·인스턴스 정리·쿨다운을 한 복제 상태에 한꺼번에.
      s.silver += claim.silver;
      applyRep(s, claim.trust, claim.awe, B);
      s.rpg.claimedRewardIds.push(claim.rewardId);
      s.rpg.activeQuests = s.rpg.activeQuests.filter((q) => String(q.instanceId) !== String(inst.instanceId));
      s.rpg.lastCompletedTurnByQuest[inst.questId] = s.turn;
      s.rpg.totals.quests += 1;
      Prog.addAffinity(s, quest.type === 'ruin' ? 'asel' : 'korban', 5);
      const ups = Prog.grantXp(s, { asel: 15, lia: 10, korban: 15 });
      for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 길드 의뢰 완수 · ' + quest.name + ' · +' + fSilver(claim.silver) + ' 은화 · 신뢰 +' + claim.trust, { kind: 'quest', net: claim.silver });
      recordVerdict(s, { kind: 'quest', text: '길드 의뢰 완수 — ' + quest.name + ' · +' + Math.round(claim.silver) + ' 은화' });
      effects.push({ type: 'SFX', id: 'seal' });
      effects.push({ type: 'TOAST', text: '의뢰 완수 — ' + quest.name + ' · +' + claim.silver + ' 은화' });
      break;
    }
    case 'START_COMBAT': {
      const party = Prog.partyStats(s);
      let enemies, battleCtx;
      if (s.phase === 'HUB') {
        const inst = s.rpg.activeQuests.find((q) => String(q.instanceId) === String(intent.instanceId));
        const quest = Quests.getQuest(inst.questId);
        enemies = [...Prog.encounterFor(quest.id)];
        battleCtx = { origin: 'quest', returnPhase: 'HUB', questId: quest.id, instanceId: inst.instanceId, title: quest.name, enemySource: enemies[0] };
      } else {
        const ev = s.event;
        enemies = eventEnemies(ev);
        battleCtx = { origin: 'event', returnPhase: 'TRANSIT', eventId: ev.id, title: ev.title, enemySource: enemies[0] };
      }
      const battle = Combat.createCombat({ party, enemies, bribeCost: B.tactic.bribeSilver != null ? B.tactic.bribeSilver : 45 });
      s.rpg.combat = { battle, ctx: battleCtx, rounds: 0 };
      s.rpg.totals.battles += 1;
      s.phase = 'COMBAT';
      effects.push({ type: 'SFX', id: 'paper' });
      break;
    }
    case 'COMBAT_ACTION': {
      const c = s.rpg.combat;
      if (!c || !c.battle) return { ok: false, reason: '진행 중인 전투가 없습니다.', state };
      const act = { ...(intent.action || { type: 'attack' }) };
      if (act.type === 'skill' && !act.skill) act.skill = Prog.partnerSkillFor(c.battle).id;
      const res = Combat.applyAction(c.battle, { ...act, silver: s.silver }, rng);
      c.battle = res.state;
      c.rounds += 1;
      const note = combatEventNote(res.events);
      if (note) effects.push({ type: 'TOAST', text: note });
      if (c.battle.status !== 'ongoing') {
        resolveCombat(s, ctx, rng, c, effects);
      } else {
        effects.push({ type: 'SFX', id: 'tap' });
      }
      break;
    }
    case 'REST': {
      pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] ' + C.cities[s.city].name + '에서 하루를 묵었다 · 잡비 ' + fSilver(B.misc.perTrip), { kind: 'rest', net: -B.misc.perTrip });
      s.silver = Math.max(0, s.silver - B.misc.perTrip);
      endTurn(s, ctx, rng, effects, true);
      break;
    }
    default:
      return { ok: false, reason: '알 수 없는 명령입니다.', state };
  }

  s.rngState = rng.state();
  return { ok: true, state: s, effects };
}

export function rollOffers(state, ctx, rng) {
  const { B, C } = ctx;
  if (state.contract) return [];
  if (!rng.chance(B.contract.offerChance)) return [];
  const city = rng.pick(C.cityOrder.filter((c) => c !== state.city));
  const good = rng.pick(C.goodOrder);
  const qty = Math.max(3, Math.round(B.contract.baseQty + state.trust * B.contract.qtyPerTrust));
  const unit = Econ.priceOf(state, city, good, ctx) * (1 + B.contract.premium);
  const dueTurn = state.turn + 2 + rng.int(2);
  const advance = Math.round(unit * qty * B.contract.advance);
  const clientByCity = { arden: 'guild', saltmier: 'order', velkar: 'miners', miren: 'landlord', castel: 'free' };
  const client = C.clients.find((c) => c.id === clientByCity[city]) || rng.pick(C.clients);
  return [{
    id: 'ct-' + state.turn + '-' + city + '-' + good,
    client, city, good, qty,
    unitPrice: Math.round(unit * 10) / 10,
    dueTurn, advance,
  }];
}

function combatEventNote(events) {
  const list = events || [];
  const last = list[list.length - 1];
  if (!last) return '';
  if (last.type === 'skill_cooldown') return '파트너 스킬 쿨다운 ' + last.cd + '라운드';
  if (last.type === 'bribe_failed') return '뇌물로 줄 은화가 부족하다';
  if (last.type === 'flee_failed') return '후퇴 실패 — 적의 반격을 받았다';
  if (last.type === 'defend') return '방어 태세 — 이번 라운드 피해 절반';
  if (last.type === 'hit') {
    const ally = ['asel', 'lia', 'korban'].includes(last.from);
    const skillTxt = last.skill === 'cleave' ? ' · 파트너 스킬 회전 베기' : '';
    return (ally ? '아군 명중' : '적 명중') + ' — 피해 ' + last.dmg + skillTxt + ' (상대 HP ' + last.targetHp + ')';
  }
  if (last.type === 'heal') return '아군 회복 — +' + last.heal + ' (HP ' + last.targetHp + ')';
  if (last.type === 'hex') return '소문의 저주 — 적 방어 하락 (HP ' + last.targetHp + ')';
  return '';
}

/** 전투 종료 — 승리/패배/후퇴/뇌물 결과를 한 번에 정산하고 원래 단계로 돌아간다. */
function resolveCombat(s, ctx, rng, c, effects) {
  const { B, C } = ctx;
  const status = c.battle.status;
  const bctx = c.ctx || {};
  const title = bctx.title || '조우';
  const turnTag = '[턴 ' + String(s.turn).padStart(2, '0') + '] ';
  let summary = '';

  if (status === 'won') {
    const lootId = 'combat:' + s.seed + '-' + s.turn + '-' + s.rpg.totals.battles + '-' + c.rounds;
    const loot = Combat.combatLoot(c.battle, rng, { instanceId: lootId.replace(/^combat:/, ''), luck: Prog.lootLuck(s) });
    let dropTxt = '';
    let gain = 0;
    if (loot.ok && loot.lootId && !s.rpg.claimedLootIds.includes(loot.lootId)) {
      s.silver += loot.silver;
      gain = loot.silver;
      s.rpg.claimedLootIds.push(loot.lootId);
      if (s.rpg.claimedLootIds.length > 200) s.rpg.claimedLootIds.shift();
      if (loot.drop && loot.drop.itemId) {
        s.rpg.inventory.push(loot.drop.itemId);
        const g = Gear.getGear(loot.drop.itemId);
        dropTxt = g ? g.name : loot.drop.itemId;
      }
    }
    s.rpg.totals.wins += 1;
    const ups = Prog.grantXp(s, { asel: 10, lia: 10, korban: 10 });
    for (const up of ups) effects.push({ type: 'LEVEL_UP', id: up.id, lv: up.after, skills: up.newSkills });
    summary = title + ' 승리 · 전리품 +' + gain + ' 은화' + (dropTxt ? ' · ' + dropTxt + ' 획득' : '');

    if (bctx.origin === 'quest') {
      const idx = s.rpg.activeQuests.findIndex((q) => String(q.instanceId) === String(bctx.instanceId));
      if (idx >= 0) {
        const inst = s.rpg.activeQuests[idx];
        const quest = Quests.getQuest(inst.questId);
        const nextCount = Math.min(quest.target, (inst.progress ? inst.progress.count : 0) + 1);
        s.rpg.activeQuests[idx] = Quests.recordQuestProgress(inst, nextCount);
        if (s.rpg.activeQuests[idx].done) summary += ' · 목표 달성! 의뢰판에서 보상 수령';
        else summary += ' · 진행 ' + nextCount + '/' + quest.target;
      }
    }
    pushLedger(s, turnTag + '전투 승리 · ' + title + ' · +' + fSilver(gain) + ' 은화' + (dropTxt ? ' · ' + dropTxt : ''), { kind: 'battle', net: gain });
    recordVerdict(s, { kind: 'battle', text: title + ' 승리 — 전리품 ' + Math.round(gain) + ' 은화' });
  } else if (status === 'lost') {
    if (bctx.origin === 'event') {
      const lostTxt = [];
      for (const g of Object.keys(s.cargo)) {
        const q = s.cargo[g] || 0;
        if (q > 0) {
          const n = Math.min(q, Math.max(1, Math.round(q * 0.25)));
          s.cargo[g] -= n;
          lostTxt.push(C.goods[g].name + ' ' + n + '단위');
        }
      }
      applyRep(s, -2, 0, B);
      summary = title + ' 패배 · 화물 25% 상실' + (lostTxt.length ? ' (' + lostTxt.join(', ') + ')' : '') + ' · 신뢰 −2';
      pushLedger(s, turnTag + '전투 패배 · ' + title + ' · 화물 25% 상실 · 신뢰 −2', { kind: 'battle', net: 0 });
    } else {
      applyRep(s, -1, 0, B);
      summary = title + ' 패배 — 부상으로 후퇴 (신뢰 −1)';
      pushLedger(s, turnTag + '전투 패배 · ' + title + ' · 신뢰 −1', { kind: 'battle', net: 0 });
    }
    recordVerdict(s, { kind: 'battle', text: title + ' 패배 — 후퇴' });
  } else if (status === 'fled') {
    summary = title + ' · 전술 후퇴';
    pushLedger(s, turnTag + '전투 후퇴 · ' + title, { kind: 'battle', net: 0 });
    recordVerdict(s, { kind: 'battle', text: title + ' — 전술 후퇴' });
  } else if (status === 'bribed') {
    const cost = c.battle.bribeCost || 0;
    s.silver = Math.max(0, s.silver - cost);
    summary = title + ' · ' + cost + ' 은화로 통과';
    pushLedger(s, turnTag + '전투 회유 · ' + title + ' · −' + fSilver(cost) + ' 은화', { kind: 'battle', net: -cost });
    recordVerdict(s, { kind: 'battle', text: title + ' — 은화 ' + cost + '으로 통과' });
  }

  if (bctx.origin === 'event') {
    s.event = null;
    s.eventsThisTrip += 1;
  }
  s.phase = bctx.returnPhase || (bctx.origin === 'quest' ? 'HUB' : 'TRANSIT');
  s.rpg.combat = null;
  effects.push({ type: 'SFX', id: status === 'won' ? 'seal' : 'paper' });
  if (summary) effects.push({ type: 'TOAST', text: summary });
}

function endTurn(s, ctx, rng, effects, isRest) {
  const { B, C } = ctx;
  for (const k of Object.keys(s.depth)) s.depth[k] = s.depth[k] * (1 - B.demand.recover);
  s.rumors = s.rumors.filter((r) => r.expiresTurn >= s.turn);
  s.shocks = s.shocks.filter((x) => x.until >= s.turn + 1);
  for (const k of Object.keys(s.grudge)) if (s.grudge[k] < s.turn + 1) delete s.grudge[k];

  if (s.contract && s.turn >= s.contract.dueTurn) {
    s.contract = null;
    applyRep(s, -6, 0, B);
    pushLedger(s, '[턴 ' + String(s.turn).padStart(2, '0') + '] 납기 초과 · ' + C.cities[s.city].name + ' 계약이 소멸했다 · 신뢰 −6', { kind: 'contract' });
  }

  s.turn += 1;
  s.trip = null;
  s.event = null;
  s.eventsThisTrip = 0;
  s.dest = null;
  s.settleResult = null;
  s.settleChoice = null;
  s.lastEventId = null;

  if (s.turn > B.chapter.turns) {
    s.phase = 'ENDING';
    s.ending = s.debt > 0
      ? {
          id: 'bankrupt',
          title: '열다섯 번째 계절',
          body: '빚은 남았고, 채권자는 기다리지 않았다. 장부는 압수되었고 마지막 장은 여전히 찢겨 있다. 아버지가 끝난 자리에서 당신도 끝났다.',
          trust: s.trust,
        }
      : { id: 'cleared', title: '빚의 장부가 닫혔다', body: '15번의 계절 안에 빚이 사라졌다.', trust: s.trust };
    s.ending.verdict = buildVerdict(s, ctx);
    effects.push({ type: 'SFX', id: 'ending' });
    return;
  }

  s.rumorShop = Rumors.rollShop(s, ctx, rng);
  s.offers = rollOffers(s, ctx, rng);
  s.escort = 0;
  s.phase = 'HUB';
  effects.push({ type: 'TURN_END' });
  // 야간 야영 — 턴을 넘기면 모닥불 곁에서 밤을 낸다(연출).
  effects.push({ type: 'CAMP', city: s.city });
  if (!isRest) effects.push({ type: 'SFX', id: 'turn' });
}
