// 자동 전투 전술 정책 모듈 (MUSE, 블록 Z3) — 순수 함수만.
// 화면 접근·전역 난수 금지. 입력은 절대 변형하지 않는다.
//
// 닷 지시(7845289673) 핵심 3가지:
// 1) 이 모듈은 전술 "제안"만 반환한다. 마나·물약·드롭을 직접 차감/획득하지
//    않으며, 실제 소비는 수동 조작과 같은 경로로 실행되도록 manual command
//    descriptor(command.via === 'manual_command')만 만들어 돌려준다.
//    즉 자동/수동이 같은 검증·차감·멱등 경로를 타므로 자동 전용 우회 차감이 없다.
// 2) 정지·수동 전환은 즉시 반영된다. mode가 'stopped'/'manual'이거나 입력에
//    stop/manualSwitch가 실려 오면 그 호출에서 바로 NONE을 반환하고
//    command는 만들지 않는다(대기 중인 제안도 새로 발급하지 않는다).
// 3) 같은 명령 재전송으로 중복 소비하지 않는다. 모든 command에는 결정론적
//    commandId(=idempotencyKey)가 붙고, 발급된 ID는 state에 기록된다.
//    같은 ID가 다시 오면 duplicate로 차단해 descriptor를 재발급하지 않으므로
//    실행 경로가 물약/마나를 두 번 차감할 수 없다. descriptor 안의
//    consumeId/castId/pickupId도 같은 ID라 수동 경로의 멱등 키와 일치한다.
//
// 결정 우선순위(결정론, 동률이면 id 사전순):
//   정지/수동/사망 > 장판 회피(DODGE_AOE) > HP 물약 > MP 물약(스킬용)
//   > 드롭 줍기(LOOT_DROP, 교전 중이 아닐 때) > 스킬(CAST_SKILL)
//   > 평타(ATTACK) > 추격(CHASE) > 없음(NONE)
//
// 입력(input) 형태:
// {
//   tick: number,                 // 명령 ID 결정론의 기준 (또는 commandId 직접 지정)
//   commandId?: string,           // 호출자가 멱등 키를 직접 줄 때
//   mode?: 'auto'|'manual'|'stopped', stop?: boolean, manualSwitch?: boolean,
//   hero: { x, y, hp, maxHp, mp, maxMp, classId?, attackRange?, skillRange? },
//   potions?: [{ potionId, kind:'hp'|'mp'|'both', count, slot? }],
//   potionCooldownTicks?: number,
//   zones?: [{ id, x, y, radius, ticksUntilHit }],        // 장판(텔레그래프)
//   drops?: [{ id, x, y, rarity? }],                      // rarity: 숫자 클수록 귀함
//   enemies?: [{ id, x, y, hp, alive? }],
//   skill?: { skillId, manaCost, cooldownTicks?, range?, minTargets? } | null,
//   inventoryFull?: boolean,
//   config?: { hpPotionThreshold?, mpPotionThreshold?, dodgeWindowTicks?,
//              dodgeMargin?, lootRadius? }
// }
// 반환: { state, proposal }
// proposal: { action, reason, command|null, commandId|null, duplicate, halt,
//             targetId?, dropId?, zoneId?, moveTo? }
// state:    { mode, issuedCommandIds: { [id]: true }, issuedOrder: [id...] }

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyString = v => typeof v === 'string' && v.length > 0;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
// 동률 결정론: 거리 오름차순 → id 사전순.
const byDistThenId = (a, b) =>
  a.d !== b.d ? a.d - b.d : String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;

export const AUTO_ACTIONS = Object.freeze([
  'DODGE_AOE', 'USE_POTION', 'LOOT_DROP', 'CAST_SKILL', 'ATTACK', 'CHASE', 'NONE',
]);
export const AUTO_MODES = Object.freeze(['auto', 'manual', 'stopped']);

// 직업별 기본 사거리. hero.attackRange/skillRange가 있으면 그쪽이 우선한다.
const classRange = (attackRange, skillRange) => Object.freeze({ attackRange, skillRange });
const WARRIOR_RANGE = classRange(1.6, 2.4);
const ROGUE_RANGE = classRange(1.8, 2.6);
const ARCHER_RANGE = classRange(8.0, 9.0);
const MAGE_RANGE = classRange(7.0, 8.0);
const PRIEST_RANGE = classRange(6.5, 7.5);
export const CLASS_RANGES = Object.freeze({
  warrior: WARRIOR_RANGE, 전사: WARRIOR_RANGE,
  rogue: ROGUE_RANGE, 도적: ROGUE_RANGE,
  archer: ARCHER_RANGE, 궁수: ARCHER_RANGE,
  mage: MAGE_RANGE, 마법사: MAGE_RANGE,
  priest: PRIEST_RANGE, 사제: PRIEST_RANGE,
});
export const DEFAULT_CLASS_RANGE = classRange(1.6, 2.4);

export const DEFAULT_CONFIG = Object.freeze({
  hpPotionThreshold: 0.35, // HP 비율이 이 이하이면 HP 물약
  mpPotionThreshold: 0.20, // MP 비율이 이 이하이고 스킬 마나가 모자라면 MP 물약
  dodgeWindowTicks: 3,     // 장판이 이 틱 안에 터지면 회피
  dodgeMargin: 0.5,        // 장판 밖으로 빠져나갈 여유 거리
  lootRadius: 6.0,         // 이 거리 안의 드롭만 주우러 간다
});

const MAX_ISSUED_IDS = 256; // 멱등 기록 상한(오래된 것부터 결정론적으로 제거)

// ── 상태 ─────────────────────────────────────────────────────────
export function createAutoBattleState(mode = 'auto') {
  return {
    mode: AUTO_MODES.includes(mode) ? mode : 'auto',
    issuedCommandIds: {},
    issuedOrder: [],
  };
}

export function normalizeAutoBattleState(state) {
  if (!isPlainObject(state)) return createAutoBattleState();
  const issuedCommandIds = {};
  const issuedOrder = [];
  if (isPlainObject(state.issuedCommandIds)) {
    for (const id of Object.keys(state.issuedCommandIds)) {
      if (state.issuedCommandIds[id] && isNonEmptyString(id)) issuedCommandIds[id] = true;
    }
  }
  if (Array.isArray(state.issuedOrder)) {
    for (const id of state.issuedOrder) {
      if (isNonEmptyString(id) && issuedCommandIds[id] && !issuedOrder.includes(id)) {
        issuedOrder.push(id);
      }
    }
  }
  // 순서 기록에 없는 ID는 사전순으로 뒤에 붙여 결정론을 유지한다.
  for (const id of Object.keys(issuedCommandIds).sort()) {
    if (!issuedOrder.includes(id)) issuedOrder.push(id);
  }
  while (issuedOrder.length > MAX_ISSUED_IDS) {
    delete issuedCommandIds[issuedOrder.shift()];
  }
  return {
    mode: AUTO_MODES.includes(state.mode) ? state.mode : 'auto',
    issuedCommandIds,
    issuedOrder,
  };
}

export function validateAutoBattleState(state) {
  if (!isPlainObject(state)) return false;
  if (!AUTO_MODES.includes(state.mode)) return false;
  if (!isPlainObject(state.issuedCommandIds) || !Array.isArray(state.issuedOrder)) return false;
  return state.issuedOrder.every(id => isNonEmptyString(id) && state.issuedCommandIds[id] === true);
}

// 정지/수동 전환/자동 재개. 즉시 반영되며 발급 기록은 유지된다
// (수동으로 바꿨다 돌아와도 옛 명령 재전송이 다시 소비되지 않는다).
export function setAutoBattleMode(state, mode) {
  const next = normalizeAutoBattleState(state);
  if (AUTO_MODES.includes(mode)) next.mode = mode;
  return next;
}

export const isDuplicateCommand = (state, commandId) =>
  isPlainObject(state) && isPlainObject(state.issuedCommandIds)
  && isNonEmptyString(commandId) && state.issuedCommandIds[commandId] === true;

// ── 내부 도우미 ──────────────────────────────────────────────────
function resolveConfig(input) {
  const c = isPlainObject(input.config) ? input.config : {};
  return {
    hpPotionThreshold: clamp(num(c.hpPotionThreshold, DEFAULT_CONFIG.hpPotionThreshold), 0, 1),
    mpPotionThreshold: clamp(num(c.mpPotionThreshold, DEFAULT_CONFIG.mpPotionThreshold), 0, 1),
    dodgeWindowTicks: Math.max(0, num(c.dodgeWindowTicks, DEFAULT_CONFIG.dodgeWindowTicks)),
    dodgeMargin: Math.max(0, num(c.dodgeMargin, DEFAULT_CONFIG.dodgeMargin)),
    lootRadius: Math.max(0, num(c.lootRadius, DEFAULT_CONFIG.lootRadius)),
  };
}

function resolveRanges(hero) {
  const base = CLASS_RANGES[hero.classId] || DEFAULT_CLASS_RANGE;
  const attackRange = num(hero.attackRange, NaN);
  const skillRange = num(hero.skillRange, NaN);
  return {
    attackRange: Number.isFinite(attackRange) && attackRange > 0 ? attackRange : base.attackRange,
    skillRange: Number.isFinite(skillRange) && skillRange > 0 ? skillRange : base.skillRange,
  };
}

// 살아 있는 적을 거리→id 순으로. 좌표/HP가 깨진 항목은 제외한다.
function livingEnemies(hero, enemies) {
  if (!Array.isArray(enemies)) return [];
  const out = [];
  for (const e of enemies) {
    if (!isPlainObject(e) || e.alive === false) continue;
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
    if (!(num(e.hp, 1) > 0)) continue;
    out.push({ id: e.id ?? null, x: e.x, y: e.y, d: dist(hero.x, hero.y, e.x, e.y) });
  }
  return out.sort(byDistThenId);
}

// 장판 안에 있고 곧 터지는 것 중 가장 임박한 것(동률이면 id순).
function imminentZone(hero, zones, cfg) {
  if (!Array.isArray(zones)) return null;
  const hits = [];
  for (const z of zones) {
    if (!isPlainObject(z) || !Number.isFinite(z.x) || !Number.isFinite(z.y)) continue;
    const radius = num(z.radius, NaN);
    if (!Number.isFinite(radius) || radius <= 0) continue;
    const ticks = num(z.ticksUntilHit, NaN);
    if (!Number.isFinite(ticks) || ticks > cfg.dodgeWindowTicks) continue;
    const d = dist(hero.x, hero.y, z.x, z.y);
    if (d > radius) continue;
    hits.push({ id: z.id ?? null, x: z.x, y: z.y, radius, ticks, d });
  }
  hits.sort((a, b) => (a.ticks !== b.ticks ? a.ticks - b.ticks : byDistThenId(a, b)));
  return hits[0] || null;
}

// 쓸 수 있는 물약 중 결정론적 선택: 슬롯 오름차순(없으면 뒤) → potionId 사전순.
function pickPotion(potions, kinds) {
  if (!Array.isArray(potions)) return null;
  const usable = potions.filter(p => isPlainObject(p) && isNonEmptyString(p.potionId)
    && kinds.includes(p.kind) && num(p.count, 0) > 0);
  usable.sort((a, b) => {
    const sa = Number.isFinite(a.slot) ? a.slot : Number.MAX_SAFE_INTEGER;
    const sb = Number.isFinite(b.slot) ? b.slot : Number.MAX_SAFE_INTEGER;
    if (sa !== sb) return sa - sb;
    return a.potionId < b.potionId ? -1 : a.potionId > b.potionId ? 1 : 0;
  });
  return usable[0] || null;
}

// 줍기 후보: 귀한 것(rarity 큰 것) 우선 → 가까운 것 → id순. 반경 밖은 제외.
function pickDrop(hero, drops, cfg) {
  if (!Array.isArray(drops)) return null;
  const inRange = [];
  for (const drop of drops) {
    if (!isPlainObject(drop) || !Number.isFinite(drop.x) || !Number.isFinite(drop.y)) continue;
    const d = dist(hero.x, hero.y, drop.x, drop.y);
    if (d > cfg.lootRadius) continue;
    inRange.push({ id: drop.id ?? null, x: drop.x, y: drop.y, rarity: num(drop.rarity, 0), d });
  }
  inRange.sort((a, b) => (a.rarity !== b.rarity ? b.rarity - a.rarity : byDistThenId(a, b)));
  return inRange[0] || null;
}

// 수동과 같은 실행 경로로 보낼 descriptor. 차감은 실행 경로의 몫이다.
function makeCommand(commandId, type, payload) {
  return {
    id: commandId,
    idempotencyKey: commandId,
    source: 'auto_battle',
    via: 'manual_command', // 수동 조작과 동일한 검증·차감·멱등 경로
    type,
    ...payload,
  };
}

const noneProposal = (reason, extra = {}) => ({
  action: 'NONE', reason, command: null, commandId: null,
  duplicate: false, halt: false, ...extra,
});

// ── 핵심 결정 ────────────────────────────────────────────────────
// state를 변형하지 않고 새 state와 제안을 반환한다.
// 잘못된 입력은 commandId를 소비하지 않고 입력 state를 같은 참조로 돌려준다.
export function decideAutoBattle(state, input) {
  if (!isPlainObject(input) || !isPlainObject(input.hero)) {
    return { state, proposal: noneProposal('invalid_input') };
  }
  const hero = input.hero;
  const maxHp = num(hero.maxHp, NaN);
  const maxMp = num(hero.maxMp, NaN);
  if (!Number.isFinite(hero.x) || !Number.isFinite(hero.y)
    || !Number.isFinite(maxHp) || maxHp <= 0
    || !Number.isFinite(maxMp) || maxMp < 0
    || !Number.isFinite(hero.hp)) {
    return { state, proposal: noneProposal('invalid_input') };
  }
  const hasTick = Number.isFinite(input.tick);
  if (!hasTick && !isNonEmptyString(input.commandId)) {
    // 멱등 키를 만들 기준이 없으면 중복 소비를 막을 수 없어 제안하지 않는다.
    return { state, proposal: noneProposal('invalid_input') };
  }

  const current = normalizeAutoBattleState(state);

  // 2) 정지·수동 전환 즉시: 입력에 실려 온 전환 신호가 state보다 우선한다.
  const requestedMode = input.stop === true ? 'stopped'
    : input.manualSwitch === true ? 'manual'
      : AUTO_MODES.includes(input.mode) ? input.mode : null;
  const mode = requestedMode || current.mode;
  if (mode !== 'auto') {
    const next = { ...current, mode };
    return {
      state: next,
      proposal: noneProposal(mode === 'stopped' ? 'stopped' : 'manual_mode', { halt: true }),
    };
  }

  const hp = clamp(hero.hp, 0, maxHp);
  if (hp <= 0) return { state: current, proposal: noneProposal('dead', { halt: true }) };
  const mp = clamp(num(hero.mp, 0), 0, maxMp);
  const hpRatio = hp / maxHp;
  const mpRatio = maxMp > 0 ? mp / maxMp : 0;
  const cfg = resolveConfig(input);
  const ranges = resolveRanges(hero);
  const enemies = livingEnemies(hero, input.enemies);
  const target = enemies[0] || null;
  const skill = isPlainObject(input.skill) && isNonEmptyString(input.skill.skillId)
    ? input.skill : null;
  const skillRange = skill && num(skill.range, NaN) > 0 ? skill.range : ranges.skillRange;
  const skillCost = skill ? Math.max(0, num(skill.manaCost, 0)) : 0;
  const skillReady = !!skill && num(skill.cooldownTicks, 0) <= 0;
  const potionReady = num(input.potionCooldownTicks, 0) <= 0;

  // 우선순위대로 후보 행동 1개를 고른다(아직 commandId 발급 전).
  let draft = null; // { action, reason, payload, extra }
  const zone = imminentZone(hero, input.zones, cfg);
  if (zone) {
    // 장판 중심에서 바깥쪽으로, 경계+여유만큼. 중심에 정확히 있으면
    // 적 반대쪽(적도 없으면 +x)으로 결정론적으로 빠진다.
    let ux = hero.x - zone.x;
    let uy = hero.y - zone.y;
    const len = Math.hypot(ux, uy);
    if (len < 1e-9) {
      if (target && dist(hero.x, hero.y, target.x, target.y) > 1e-9) {
        ux = hero.x - target.x; uy = hero.y - target.y;
        const tl = Math.hypot(ux, uy); ux /= tl; uy /= tl;
      } else { ux = 1; uy = 0; }
    } else { ux /= len; uy /= len; }
    const escape = (zone.radius - zone.d) + cfg.dodgeMargin;
    const moveTo = { x: hero.x + ux * escape, y: hero.y + uy * escape };
    draft = {
      action: 'DODGE_AOE', reason: 'inside_telegraph',
      payload: { zoneId: zone.id, moveTo },
      extra: { zoneId: zone.id, moveTo },
    };
  }

  if (!draft && potionReady && hpRatio <= cfg.hpPotionThreshold) {
    const potion = pickPotion(input.potions, ['hp', 'both']);
    if (potion) {
      draft = {
        action: 'USE_POTION', reason: 'hp_low',
        // consumeId = commandId: 수동 벨트 소비와 같은 멱등 키를 쓴다.
        payload: { potionId: potion.potionId, slot: potion.slot ?? null, kind: potion.kind },
        extra: { potionId: potion.potionId },
        consumeId: true,
      };
    }
  }

  if (!draft && potionReady && skillReady && target && target.d <= skillRange
    && mp < skillCost && mpRatio <= cfg.mpPotionThreshold) {
    const potion = pickPotion(input.potions, ['mp', 'both']);
    if (potion) {
      draft = {
        action: 'USE_POTION', reason: 'mp_low_for_skill',
        payload: { potionId: potion.potionId, slot: potion.slot ?? null, kind: potion.kind },
        extra: { potionId: potion.potionId, targetId: target.id },
        consumeId: true,
      };
    }
  }

  if (!draft && input.inventoryFull !== true) {
    const drop = pickDrop(hero, input.drops, cfg);
    // 교전 중(적이 사거리 안)이면 싸움이 먼저. 적이 없거나, 드롭이 적보다
    // 가깝고 적이 아직 사거리 밖이면 줍기를 먼저 제안한다.
    const lootFirst = drop && (!target
      || (target.d > ranges.attackRange && drop.d < target.d));
    if (lootFirst) {
      draft = {
        action: 'LOOT_DROP', reason: target ? 'drop_closer_than_target' : 'no_enemy',
        payload: { dropId: drop.id, moveTo: { x: drop.x, y: drop.y } },
        extra: { dropId: drop.id, moveTo: { x: drop.x, y: drop.y } },
        pickupId: true,
      };
    }
  }

  if (!draft && skillReady && target && target.d <= skillRange && mp >= skillCost) {
    const minTargets = Math.max(1, Math.floor(num(skill.minTargets, 1)));
    const inSkillRange = enemies.filter(e => e.d <= skillRange).length;
    if (inSkillRange >= minTargets) {
      draft = {
        action: 'CAST_SKILL', reason: 'skill_ready_in_range',
        // manaCost는 정보용. 실제 마나 차감은 수동 시전 경로가 한다.
        payload: { skillId: skill.skillId, targetId: target.id, manaCost: skillCost },
        extra: { targetId: target.id, skillId: skill.skillId },
        castId: true,
      };
    }
  }

  if (!draft && target && target.d <= ranges.attackRange) {
    draft = {
      action: 'ATTACK', reason: 'target_in_range',
      payload: { targetId: target.id },
      extra: { targetId: target.id },
    };
  }

  if (!draft && target) {
    draft = {
      action: 'CHASE', reason: 'target_out_of_range',
      payload: {
        targetId: target.id,
        moveTo: { x: target.x, y: target.y },
        stopAtRange: ranges.attackRange,
      },
      extra: { targetId: target.id, moveTo: { x: target.x, y: target.y } },
    };
  }

  if (!draft) return { state: current, proposal: noneProposal('no_target') };

  // 3) commandId 발급 + 중복 차단. 같은 tick·행동·대상 재전송은 같은 ID라
  //    descriptor를 다시 만들지 않는다(중복 소비 원천 차단).
  const subject = draft.extra.targetId ?? draft.extra.dropId ?? draft.extra.zoneId
    ?? draft.extra.potionId ?? '';
  const commandId = isNonEmptyString(input.commandId)
    ? input.commandId
    : `auto:${input.tick}:${draft.action}:${subject}`;
  if (current.issuedCommandIds[commandId]) {
    return {
      state: current,
      proposal: noneProposal('duplicate_command', {
        duplicate: true, commandId, blockedAction: draft.action, ...draft.extra,
      }),
    };
  }
  const payload = { ...draft.payload };
  if (draft.consumeId) payload.consumeId = commandId;
  if (draft.castId) payload.castId = commandId;
  if (draft.pickupId) payload.pickupId = commandId;
  const command = makeCommand(commandId, draft.action, payload);

  const next = {
    mode: 'auto',
    issuedCommandIds: { ...current.issuedCommandIds, [commandId]: true },
    issuedOrder: [...current.issuedOrder, commandId],
  };
  while (next.issuedOrder.length > MAX_ISSUED_IDS) {
    delete next.issuedCommandIds[next.issuedOrder.shift()];
  }
  return {
    state: next,
    proposal: {
      action: draft.action, reason: draft.reason, command, commandId,
      duplicate: false, halt: false, ...draft.extra,
    },
  };
}
