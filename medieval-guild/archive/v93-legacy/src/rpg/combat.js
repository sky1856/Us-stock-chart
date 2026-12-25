// RPG 턴제 전술 전투 모듈 (뮤즈) — 순수 함수만. DOM·state·무작위 직접 호출 금지.
// 입력 전투 상태를 변경하지 않고 새 상태를 반환한다. 난수는 rng 인자(결정론).
// 전리품 은화는 상한을 둬 전투 파밍이 무역을 대체하지 않게 한다(테스트 가설).

import { rngValue, rollDrop } from './gear.js';

export const COMBAT_ACTIONS = Object.freeze(['attack', 'defend', 'flee', 'bribe', 'skill']);
export const COMBAT_SKILLS = Object.freeze(['cleave', 'rally', 'hex']);
export const SKILL_COOLDOWN = 2;
export const LOOT_SILVER_CAP = 28; // 전투 1회 전리품 은화 상한(가설 — 100판 시뮬로 조정)

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const clone = (o) => JSON.parse(JSON.stringify(o));

// 적 템플릿: 도적/해적. hp/atk/def/speed, loot 은화 범위, dropSource는 gear 드롭표 키.
export const ENEMY_TEMPLATES = Object.freeze({
  bandit: Object.freeze({ kind: 'bandit', name: '도적', hp: 14, atk: 4, def: 1, speed: 3, lootMin: 2, lootMax: 10, dropSource: 'bandit' }),
  bandit_chief: Object.freeze({ kind: 'bandit_chief', name: '도적 두목', hp: 26, atk: 6, def: 2, speed: 4, lootMin: 8, lootMax: 20, dropSource: 'bandit' }),
  pirate: Object.freeze({ kind: 'pirate', name: '해적', hp: 16, atk: 5, def: 1, speed: 4, lootMin: 4, lootMax: 12, dropSource: 'pirate' }),
  pirate_captain: Object.freeze({ kind: 'pirate_captain', name: '해적 선장', hp: 30, atk: 7, def: 3, speed: 5, lootMin: 10, lootMax: 26, dropSource: 'pirate' }),
});

// party: [{ id, name, hp, maxHp, atk, def, speed }] (장비 보정은 통합 측이 합산해 전달)
// enemies: 템플릿 키 배열 또는 객체 배열. 반환 상태는 직렬화 가능(JSON)하다.
export function createCombat({ party = [], enemies = [], bribeCost = 45 } = {}) {
  const mk = (u, i, side) => ({
    id: u.id || `${side}${i}`, name: u.name || side,
    hp: Math.max(0, Math.floor(num(u.hp, u.maxHp || 10))),
    maxHp: Math.max(1, Math.floor(num(u.maxHp, u.hp || 10))),
    atk: num(u.atk), def: num(u.def), speed: num(u.speed),
    kind: u.kind || side, lootMin: num(u.lootMin), lootMax: num(u.lootMax),
    dropSource: u.dropSource || null, defending: false,
  });
  const enemyUnits = enemies.map((e, i) => mk(typeof e === 'string' ? ENEMY_TEMPLATES[e] || {} : e, i, 'enemy'));
  return {
    round: 1, status: 'ongoing', // ongoing | won | lost | fled | bribed
    party: party.map((u, i) => mk(u, i, 'party')),
    enemies: enemyUnits,
    bribeCost: Math.max(0, Math.floor(num(bribeCost, 45))),
    skillCd: 0,
    log: [],
  };
}

const alive = (units) => units.filter((u) => u.hp > 0);

function damage(attacker, defender, rng) {
  const variance = 0.85 + rngValue(rng) * 0.3; // 0.85~1.15
  const raw = Math.max(1, attacker.atk * variance - defender.def * 0.6);
  const guarded = defender.defending ? raw * 0.5 : raw;
  return Math.max(1, Math.round(guarded));
}

function settle(state) {
  if (!alive(state.enemies).length) state.status = 'won';
  else if (!alive(state.party).length) state.status = 'lost';
  return state;
}

// 행동 1회 적용: 아군 전원이 같은 지시를 따르는 단순 전술(공격은 가장 약한 적 집중).
// action: { type: 'attack'|'defend'|'flee'|'bribe', silver? } — bribe는 보유 은화 확인용.
// 반환: { state(새 객체), events[] } 입력 state는 변경하지 않는다.
export function applyAction(inputState, action = {}, rng) {
  const state = clone(inputState);
  const events = [];
  if (state.status !== 'ongoing') return { state, events: [{ type: 'already_finished', status: state.status }] };
  const type = COMBAT_ACTIONS.includes(action.type) ? action.type : 'attack';

  if (type === 'bribe') {
    if (num(action.silver) < state.bribeCost) {
      return { state, events: [{ type: 'bribe_failed', reason: 'insufficient_silver', cost: state.bribeCost }] };
    }
    state.status = 'bribed';
    events.push({ type: 'bribed', cost: state.bribeCost });
    state.log.push(...events);
    return { state, events };
  }

  if (type === 'flee') {
    const partySpeed = Math.max(...alive(state.party).map((u) => u.speed), 0);
    const enemySpeed = Math.max(...alive(state.enemies).map((u) => u.speed), 0);
    const chance = clamp(0.45 + (partySpeed - enemySpeed) * 0.08, 0.15, 0.9);
    if (rngValue(rng) < chance) {
      state.status = 'fled';
      events.push({ type: 'fled', chance });
      state.log.push(...events);
      return { state, events };
    }
    events.push({ type: 'flee_failed', chance });
    // 실패 시 적 반격만 진행
  } else if (type === 'defend') {
    for (const u of alive(state.party)) u.defending = true;
    events.push({ type: 'defend' });
  } else if (type === 'skill') {
    // 파트너 스킬 — 전술적 선택. 사용 후 2라운드 쿨다운.
    if (num(state.skillCd) > 0) {
      return { state, events: [{ type: 'skill_cooldown', cd: state.skillCd }] };
    }
    const skill = COMBAT_SKILLS.includes(action.skill) ? action.skill : 'cleave';
    const partyAlive = alive(state.party);
    if (!partyAlive.length) return { state, events: [{ type: 'already_finished', status: state.status }] };
    const actor = partyAlive.find((u) => u.id === 'korban') || partyAlive[0];
    if (skill === 'cleave') {
      for (const e of alive(state.enemies)) {
        const dmg = Math.max(1, Math.round(actor.atk * 0.9 - e.def * 0.3));
        e.hp = Math.max(0, e.hp - dmg);
        events.push({ type: 'hit', skill: 'cleave', from: actor.id, to: e.id, dmg, targetHp: e.hp });
      }
    } else if (skill === 'rally') {
      for (const u of partyAlive) {
        const heal = Math.max(3, Math.round(u.maxHp * 0.25));
        const before = u.hp;
        u.hp = Math.min(u.maxHp, u.hp + heal);
        events.push({ type: 'heal', skill: 'rally', to: u.id, heal: u.hp - before, targetHp: u.hp });
      }
    } else {
      for (const e of alive(state.enemies)) {
        e.def = Math.max(0, e.def - 2);
        e.hp = Math.max(0, e.hp - 2);
        events.push({ type: 'hex', skill: 'hex', to: e.id, targetHp: e.hp });
      }
    }
    settle(state);
    state.skillCd = SKILL_COOLDOWN;
  } else {
    for (const u of alive(state.party)) {
      const targets = alive(state.enemies).sort((a, b) => a.hp - b.hp);
      if (!targets.length) break;
      const target = targets[0];
      const dmg = damage(u, target, rng);
      target.hp = Math.max(0, target.hp - dmg);
      events.push({ type: 'hit', from: u.id, to: target.id, dmg, targetHp: target.hp });
    }
    settle(state);
  }

  if (state.status === 'ongoing') {
    for (const e of alive(state.enemies)) {
      const targets = alive(state.party).sort((a, b) => a.hp - b.hp);
      if (!targets.length) break;
      const target = targets[0];
      const dmg = damage(e, target, rng);
      target.hp = Math.max(0, target.hp - dmg);
      events.push({ type: 'hit', from: e.id, to: target.id, dmg, targetHp: target.hp });
    }
    settle(state);
  }

  for (const u of state.party) u.defending = false;
  state.skillCd = Math.max(0, num(state.skillCd) - 1);
  state.round += 1;
  state.log.push(...events);
  return { state, events };
}

// 승리 전리품: 적별 loot 범위 합산 후 상한 적용 + 드롭 1회 판정(가장 강한 적 기준).
// lootId 멱등 키를 함께 반환 — 통합 측이 지급 완료 ID와 대조해 중복 지급을 막는다.
export function combatLoot(state, rng, opts = {}) {
  if (!state || state.status !== 'won') return { ok: false, silver: 0, drop: { itemId: null, grade: null }, lootId: null };
  let silver = 0;
  for (const e of state.enemies) {
    const span = Math.max(0, e.lootMax - e.lootMin);
    silver += e.lootMin + Math.floor(rngValue(rng) * (span + 1));
  }
  silver = Math.min(LOOT_SILVER_CAP, silver);
  const source = (state.enemies.find((e) => e.dropSource) || {}).dropSource || 'bandit';
  const drop = rollDrop(rng, { source, luck: opts.luck });
  const lootId = opts.instanceId ? `combat:${opts.instanceId}` : null;
  return { ok: true, silver, drop, lootId };
}
