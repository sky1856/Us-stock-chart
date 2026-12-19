// 자동 전투 전술 정책 순수 모듈 테스트 — node qa/rpg_auto_battle_policy_test.js (ESM)
// 닷 지시 핵심: 제안만 반환(차감은 수동 경로 descriptor), 정지·수동전환 즉시,
// 같은 명령 재전송 시 중복 소비 차단.
import { readFileSync } from 'node:fs';
import {
  AUTO_ACTIONS, AUTO_MODES, CLASS_RANGES, DEFAULT_CONFIG,
  createAutoBattleState, normalizeAutoBattleState, validateAutoBattleState,
  setAutoBattleMode, isDuplicateCommand, decideAutoBattle,
} from '../src/rpg/auto_battle_policy.js';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL:', name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const deepFreeze = o => {
  Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); });
  return Object.freeze(o);
};

// 기본 입력: 전사, 체력/마나 가득, 적 1마리 사거리 안.
const base = (over = {}) => ({
  tick: 1,
  hero: { x: 0, y: 0, hp: 100, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  potions: [{ potionId: 'healing', kind: 'hp', count: 2, slot: 0 },
    { potionId: 'mana', kind: 'mp', count: 1, slot: 1 }],
  zones: [], drops: [],
  enemies: [{ id: 'e1', x: 1, y: 0, hp: 30 }],
  skill: null,
  ...over,
});
const decide = (input, state = createAutoBattleState()) => decideAutoBattle(state, input);

// 소스 가드: 화면 접근·전역 난수 없음
{
  const src = readFileSync(new URL('../src/rpg/auto_battle_policy.js', import.meta.url), 'utf8');
  check('no global random / screen access in source',
    !src.includes('Math' + '.random') && !src.includes('document' + '.')
    && !src.includes('window' + '.'));
}
check('actions/modes frozen lists',
  eq(AUTO_ACTIONS, ['DODGE_AOE', 'USE_POTION', 'LOOT_DROP', 'CAST_SKILL', 'ATTACK', 'CHASE', 'NONE'])
  && eq(AUTO_MODES, ['auto', 'manual', 'stopped']));
check('class ranges: melee short, ranged long, korean alias same',
  CLASS_RANGES.warrior.attackRange < CLASS_RANGES.archer.attackRange
  && CLASS_RANGES.전사 === CLASS_RANGES.warrior
  && CLASS_RANGES.mage.skillRange > CLASS_RANGES.mage.attackRange);

// ── 기본 결정: ATTACK / CHASE / 직업 사거리 ─────────────────────
{
  const { proposal } = decide(base());
  check('enemy in melee range -> ATTACK via manual descriptor',
    proposal.action === 'ATTACK' && proposal.targetId === 'e1'
    && proposal.command.type === 'ATTACK'
    && proposal.command.via === 'manual_command'
    && proposal.command.source === 'auto_battle'
    && proposal.command.id === proposal.commandId
    && proposal.command.idempotencyKey === proposal.commandId);
}
{
  const { proposal } = decide(base({ enemies: [{ id: 'e1', x: 5, y: 0, hp: 30 }] }));
  check('warrior enemy at 5 -> CHASE with stopAtRange = class range',
    proposal.action === 'CHASE' && proposal.command.stopAtRange === CLASS_RANGES.warrior.attackRange
    && eq(proposal.moveTo, { x: 5, y: 0 }));
  const archer = decide(base({
    hero: { x: 0, y: 0, hp: 100, maxHp: 100, mp: 50, maxMp: 50, classId: 'archer' },
    enemies: [{ id: 'e1', x: 5, y: 0, hp: 30 }],
  })).proposal;
  check('archer same distance -> ATTACK (class range applied)', archer.action === 'ATTACK');
  const override = decide(base({
    hero: { x: 0, y: 0, hp: 100, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior', attackRange: 6 },
    enemies: [{ id: 'e1', x: 5, y: 0, hp: 30 }],
  })).proposal;
  check('explicit attackRange overrides class range', override.action === 'ATTACK');
}
check('no enemy no drop -> NONE no_target, no command',
  (() => { const p = decide(base({ enemies: [] })).proposal;
    return p.action === 'NONE' && p.reason === 'no_target' && p.command === null; })());
check('dead enemies ignored, nearest living targeted (tie -> id order)',
  decide(base({ enemies: [
    { id: 'dead', x: 0.5, y: 0, hp: 0 },
    { id: 'b', x: 1, y: 0, hp: 10 },
    { id: 'a', x: -1, y: 0, hp: 10 },
  ] })).proposal.targetId === 'a');

// ── 장판 회피 ────────────────────────────────────────────────────
{
  const input = base({
    hero: { x: 1, y: 0, hp: 10, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
    zones: [{ id: 'z1', x: 0, y: 0, radius: 2, ticksUntilHit: 1 }],
  });
  const { proposal } = decide(input);
  check('inside imminent telegraph -> DODGE_AOE beats potion/attack',
    proposal.action === 'DODGE_AOE' && proposal.zoneId === 'z1'
    && proposal.command.type === 'DODGE_AOE');
  check('dodge destination outside zone + margin',
    Math.hypot(proposal.moveTo.x, proposal.moveTo.y) >= 2 + DEFAULT_CONFIG.dodgeMargin - 1e-9
    && proposal.moveTo.x > 1);
  const later = decide(base({
    zones: [{ id: 'z1', x: 0, y: 0, radius: 2, ticksUntilHit: 99 }],
  })).proposal;
  check('telegraph not imminent -> no dodge', later.action === 'ATTACK');
  const outside = decide(base({
    hero: { x: 5, y: 0, hp: 100, maxHp: 100, mp: 50, maxMp: 50, classId: 'archer' },
    zones: [{ id: 'z1', x: 0, y: 0, radius: 2, ticksUntilHit: 0 }],
    enemies: [{ id: 'e1', x: 6, y: 0, hp: 30 }],
  })).proposal;
  check('outside telegraph -> no dodge', outside.action === 'ATTACK');
  const center = decide(base({
    zones: [{ id: 'z1', x: 0, y: 0, radius: 2, ticksUntilHit: 0 }],
    enemies: [],
  })).proposal;
  check('exact center, no enemy -> deterministic +x escape',
    center.action === 'DODGE_AOE' && center.moveTo.x > 2 && center.moveTo.y === 0);
}

// ── 물약: 제안만, 차감 없음, consumeId = commandId ──────────────
{
  const input = base({
    hero: { x: 0, y: 0, hp: 30, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  });
  const frozen = deepFreeze(structuredClone(input));
  const { proposal } = decide(frozen);
  check('hp ratio <= threshold -> USE_POTION hp',
    proposal.action === 'USE_POTION' && proposal.reason === 'hp_low'
    && proposal.command.potionId === 'healing' && proposal.command.slot === 0);
  check('potion descriptor carries manual-path consumeId, no deduction in module',
    proposal.command.consumeId === proposal.commandId
    && proposal.command.via === 'manual_command'
    && frozen.potions[0].count === 2 && frozen.hero.hp === 30);
  const boundary = decide(base({
    hero: { x: 0, y: 0, hp: 35, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  })).proposal;
  check('hp exactly at threshold -> potion', boundary.action === 'USE_POTION');
  const above = decide(base({
    hero: { x: 0, y: 0, hp: 36, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  })).proposal;
  check('hp above threshold -> no potion', above.action === 'ATTACK');
  const noneLeft = decide(base({
    hero: { x: 0, y: 0, hp: 10, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
    potions: [{ potionId: 'healing', kind: 'hp', count: 0, slot: 0 }],
  })).proposal;
  check('no hp potion left -> falls through to ATTACK', noneLeft.action === 'ATTACK');
  const cooldown = decide(base({
    hero: { x: 0, y: 0, hp: 10, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
    potionCooldownTicks: 2,
  })).proposal;
  check('potion cooldown -> no potion proposal', cooldown.action === 'ATTACK');
  const slotOrder = decide(base({
    hero: { x: 0, y: 0, hp: 10, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
    potions: [{ potionId: 'greater_healing', kind: 'hp', count: 1, slot: 2 },
      { potionId: 'healing', kind: 'hp', count: 1, slot: 0 }],
  })).proposal;
  check('potion pick deterministic by slot', slotOrder.command.potionId === 'healing');
}

// ── 스킬 / MP 물약: 마나 차감은 descriptor 정보뿐 ───────────────
{
  const skill = { skillId: 'slash', manaCost: 20, cooldownTicks: 0 };
  const cast = decide(base({ skill })).proposal;
  check('skill ready+in range+mp enough -> CAST_SKILL, manaCost only in descriptor',
    cast.action === 'CAST_SKILL' && cast.command.skillId === 'slash'
    && cast.command.manaCost === 20 && cast.command.castId === cast.commandId
    && cast.command.via === 'manual_command');
  const lowMp = decide(base({
    hero: { x: 0, y: 0, hp: 100, maxHp: 100, mp: 5, maxMp: 50, classId: 'warrior' },
    skill,
  })).proposal;
  check('mp short for skill + mp low -> USE_POTION mp first',
    lowMp.action === 'USE_POTION' && lowMp.reason === 'mp_low_for_skill'
    && lowMp.command.potionId === 'mana');
  const noMpPotion = decide(base({
    hero: { x: 0, y: 0, hp: 100, maxHp: 100, mp: 5, maxMp: 50, classId: 'warrior' },
    potions: [{ potionId: 'healing', kind: 'hp', count: 1, slot: 0 }],
    skill,
  })).proposal;
  check('mp short, no mp potion -> ATTACK (no phantom cast)', noMpPotion.action === 'ATTACK');
  const onCooldown = decide(base({ skill: { ...skill, cooldownTicks: 3 } })).proposal;
  check('skill on cooldown -> ATTACK', onCooldown.action === 'ATTACK');
  const outOfSkillRange = decide(base({
    enemies: [{ id: 'e1', x: 5, y: 0, hp: 30 }], skill,
  })).proposal;
  check('target beyond skill range -> CHASE not cast', outOfSkillRange.action === 'CHASE');
  const minTargets = decide(base({ skill: { ...skill, minTargets: 3 } })).proposal;
  check('minTargets not met -> ATTACK', minTargets.action === 'ATTACK');
}

// ── 드롭 ─────────────────────────────────────────────────────────
{
  const loot = decide(base({
    enemies: [], drops: [{ id: 'd1', x: 2, y: 0, rarity: 1 }],
  })).proposal;
  check('no enemy + drop in radius -> LOOT_DROP with pickupId',
    loot.action === 'LOOT_DROP' && loot.dropId === 'd1'
    && loot.command.pickupId === loot.commandId
    && loot.command.via === 'manual_command');
  const fighting = decide(base({
    drops: [{ id: 'd1', x: 0.5, y: 0, rarity: 9 }],
  })).proposal;
  check('enemy in attack range -> fight before loot', fighting.action === 'ATTACK');
  const closer = decide(base({
    enemies: [{ id: 'e1', x: 5, y: 0, hp: 30 }],
    drops: [{ id: 'd1', x: 1, y: 0, rarity: 0 }],
  })).proposal;
  check('drop closer than out-of-range enemy -> LOOT first', closer.action === 'LOOT_DROP');
  const far = decide(base({
    enemies: [], drops: [{ id: 'd1', x: 99, y: 0, rarity: 9 }],
  })).proposal;
  check('drop beyond lootRadius -> NONE', far.action === 'NONE');
  const full = decide(base({
    enemies: [], inventoryFull: true, drops: [{ id: 'd1', x: 1, y: 0, rarity: 9 }],
  })).proposal;
  check('inventory full -> no loot proposal', full.action === 'NONE');
  const rarity = decide(base({
    enemies: [],
    drops: [{ id: 'common', x: 1, y: 0, rarity: 0 }, { id: 'rare', x: 3, y: 0, rarity: 5 }],
  })).proposal;
  check('rarer drop preferred over nearer common', rarity.dropId === 'rare');
}

// ── 정지·수동 전환 즉시 ──────────────────────────────────────────
{
  const stopped = decide(base({ stop: true }));
  check('stop signal -> immediate NONE halt, no command, mode recorded',
    stopped.proposal.action === 'NONE' && stopped.proposal.reason === 'stopped'
    && stopped.proposal.halt === true && stopped.proposal.command === null
    && stopped.state.mode === 'stopped');
  const after = decideAutoBattle(stopped.state, base({ tick: 2 }));
  check('stopped state stays halted next tick', after.proposal.action === 'NONE'
    && after.proposal.command === null);
  const manual = decide(base({ manualSwitch: true }));
  check('manual switch -> immediate NONE manual_mode',
    manual.proposal.reason === 'manual_mode' && manual.state.mode === 'manual'
    && manual.proposal.command === null);
  const manualState = setAutoBattleMode(createAutoBattleState(), 'manual');
  check('setAutoBattleMode manual -> decide halts',
    decideAutoBattle(manualState, base()).proposal.reason === 'manual_mode');
  const resumed = setAutoBattleMode(manualState, 'auto');
  check('resume auto -> proposals again',
    decideAutoBattle(resumed, base()).proposal.action === 'ATTACK');
  const inputMode = decide(base({ mode: 'stopped' }));
  check('input.mode stopped wins over auto state', inputMode.proposal.reason === 'stopped');
  const dead = decide(base({
    hero: { x: 0, y: 0, hp: 0, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  })).proposal;
  check('dead hero -> NONE halt', dead.action === 'NONE' && dead.reason === 'dead' && dead.halt);
}

// ── 중복 명령 차단 (중복 소비 금지) ─────────────────────────────
{
  const input = base({
    hero: { x: 0, y: 0, hp: 20, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  });
  const first = decide(input);
  check('first potion command issued + recorded',
    first.proposal.action === 'USE_POTION'
    && isDuplicateCommand(first.state, first.proposal.commandId));
  const resent = decideAutoBattle(first.state, input);
  check('same tick resend -> duplicate blocked, no descriptor reissued',
    resent.proposal.duplicate === true && resent.proposal.reason === 'duplicate_command'
    && resent.proposal.command === null && resent.proposal.action === 'NONE'
    && resent.proposal.blockedAction === 'USE_POTION'
    && resent.proposal.commandId === first.proposal.commandId);
  const nextTick = decideAutoBattle(first.state, { ...input, tick: 2 });
  check('next tick is a new command (not blocked)',
    nextTick.proposal.action === 'USE_POTION'
    && nextTick.proposal.commandId !== first.proposal.commandId);
  // 저장→복원 후 재전송도 차단
  const restored = normalizeAutoBattleState(JSON.parse(JSON.stringify(first.state)));
  check('duplicate still blocked after save/restore round-trip',
    decideAutoBattle(restored, input).proposal.duplicate === true);
  // 수동 전환했다 돌아와도 옛 명령은 다시 소비되지 않는다
  const toggled = setAutoBattleMode(setAutoBattleMode(first.state, 'manual'), 'auto');
  check('manual toggle does not reset idempotency record',
    decideAutoBattle(toggled, input).proposal.duplicate === true);
  // 호출자 지정 commandId: 내용 바뀌어도 같은 키면 차단
  const custom = decide(base({ commandId: 'cmd-1' }));
  const customResent = decideAutoBattle(custom.state, base({
    commandId: 'cmd-1', tick: 99,
    hero: { x: 0, y: 0, hp: 10, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
  }));
  check('caller commandId reuse blocked even if situation changed',
    customResent.proposal.duplicate === true && customResent.proposal.command === null);
  // 스킬 재전송도 같은 규칙(마나 이중 차감 방지)
  const castInput = base({ skill: { skillId: 'slash', manaCost: 20, cooldownTicks: 0 } });
  const cast1 = decide(castInput);
  const cast2 = decideAutoBattle(cast1.state, castInput);
  check('cast resend blocked (no double mana via reissue)',
    cast1.proposal.action === 'CAST_SKILL' && cast2.proposal.duplicate === true
    && cast2.proposal.command === null);
}

// ── 결정론·무변경·잘못된 입력 ───────────────────────────────────
{
  const input = deepFreeze(base({
    zones: [{ id: 'z2', x: 9, y: 9, radius: 1, ticksUntilHit: 0 }],
    drops: [{ id: 'd1', x: 1, y: 0, rarity: 1 }],
    skill: { skillId: 'slash', manaCost: 20, cooldownTicks: 0 },
  }));
  const a = decide(input).proposal;
  const b = decide(input).proposal;
  check('same input -> identical proposal (deterministic)', eq(a, b));
  const state = deepFreeze(createAutoBattleState());
  const out = decideAutoBattle(state, base());
  check('input state not mutated, new state returned',
    out.state !== state && eq(state.issuedOrder, []) && validateAutoBattleState(out.state));
}
{
  const state = createAutoBattleState();
  const badInputs = [null, {}, { tick: 1 }, base({ tick: undefined }),
    base({ hero: { x: 0, y: 0, hp: 10, maxHp: 0, mp: 0, maxMp: 0 } }),
    base({ hero: { x: NaN, y: 0, hp: 10, maxHp: 100, mp: 0, maxMp: 0 } })];
  check('invalid inputs -> NONE invalid_input, state same reference, no id consumed',
    badInputs.every(bad => {
      const r = decideAutoBattle(state, bad);
      return r.proposal.action === 'NONE' && r.proposal.reason === 'invalid_input'
        && r.state === state && r.proposal.command === null;
    }));
  check('normalize garbage state -> fresh auto state',
    eq(normalizeAutoBattleState(null), createAutoBattleState())
    && validateAutoBattleState(normalizeAutoBattleState({ mode: 'x', issuedCommandIds: [] })));
  check('config threshold override respected',
    decide(base({
      hero: { x: 0, y: 0, hp: 50, maxHp: 100, mp: 50, maxMp: 50, classId: 'warrior' },
      config: { hpPotionThreshold: 0.6 },
    })).proposal.action === 'USE_POTION');
}

console.log(`auto_battle_policy: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
