/* darkchoco_tactics_cmd_v93.mjs — 《다크 솔트》 실시간 전술 지휘 MVP 순수 엔진 코어 (?tactics=1 격리)
 * ════════════════════════════════════════════════════════════════════════════
 * 박지훈 님 선택 방향: 「🧠 2. 말·터치 한 번 전술 지휘 — 살아있는 동료 AI 3명과 실시간 전술」
 *   · 기존 본편(index.html · main.js · charselect · ual_hero_v49 · hitfeel v93) 무변경.
 *   · 단독 체험 엔트리 `medieval-guild/tactics.html` + 이 순수 코어 모듈만으로 동작한다(DOM/THREE 의존 0).
 *   · 무작위는 시드 PRNG(mulberry32)만 사용 — Node 테스트·재현 100%.
 *
 * 핵심 기능
 *   1) 살아있는 4인 분대 (전사·마법사·암살자·궁수) — 자율 AI 상태기계
 *      탐색(explore) → 접근(approach) → 스킬(skill) → 회피(evade) → 지원(support) → 집결(rally)
 *   2) 원터치 4전술 명령: ⚔️ 돌격 · 🎯 암살 · 🔥 화력 · 🛡️ 집결
 *      + 바닥 핑(황금 룬 마법진 + 깃발 + 진형 이동) + 적 탭(타겟 락 · 우선 집중)
 *   3) 0.2× 슬로우모션 전술 시야 — 명령 시 1.5초(실시간) 자동 슬로우, 전술 시야 토글은 지속
 *      · 동료 예상 이동 화살표 + 적 광역 공격 예고 범위(telegraph)를 getForecast() 로 제공
 *   4) 짧은 한국어 한 줄 명령 — 온오프라인 규칙 파싱(지연 0ms · 과금 0원)
 *      · 구어체("궁수 끊어", "모여!") + 중세 기사단장 어조("원거리 놈들을 끊어라", "방진을 세워라",
 *        "불을 퍼부어라", "집결!") 모두 인식 → 전술/표적/후퇴 + 동료 말풍선 응답
 *   5) 웨이브제 짧은 1판(1~2분): 제1물결(보병·궁수·주술사·사제) → 제2물결(노을의 집행관 보스)
 *      적 전멸 시 승리 · 분대 전멸 시 패배 → retry() 원클릭 재도전
 *
 * 안전 불변식
 *   · 전역 DOM · window · document · Math.random · Date.now 의존 없음.
 *   · step(dtMs) 는 실시간 ms 를 받아 timeScale(1 또는 0.2) 로 게임 시간을 진행한다.
 *   · 슬로우모션은 1.5초(실시간) 뒤 반드시 1.0×로 자동 복원된다(getTimeScale()).
 *   · 상태 객체(state)는 UI 렌더러가 그대로 읽는다(읽기 전용 관례).
 * ════════════════════════════════════════════════════════════════════════════ */

export const TACTICS_CMD_ID = 'darkchoco_tactics_cmd_v93';
export const TACTICS_CMD_VERSION = '93.1.0';

export const ARENA = Object.freeze({ w: 1000, h: 560, pad: 34 });
export const SLOWMO = Object.freeze({ scale: 0.2, durationMs: 1500 });
export const TACTIC_IDS = Object.freeze(['charge', 'assassinate', 'firepower', 'rally']);

/** 원터치 4전술 — 중세 기사단 명패(참나무·철제·황동 테두리) 문구. */
export const TACTICS = Object.freeze({
  charge: Object.freeze({
    id: 'charge', label: '돌격', emblem: '⚔️', crest: 'crossed-swords', hotkey: '1',
    title: '기사단 돌격', subtitle: '전열을 밀어붙인다', accent: '#D9A441',
    reply: { warrior: '전열을 밀어붙인다!', mage: '화염을 앞세우마!', assassin: '틈을 노린다!', archer: '뒤를 엄호한다!' },
  }),
  assassinate: Object.freeze({
    id: 'assassinate', label: '암살', emblem: '🎯', crest: 'dagger-eye', hotkey: '2',
    title: '그림자 암살', subtitle: '적 후방의 목을 끊는다', accent: '#B696E0',
    reply: { warrior: '정면을 붙잡겠다!', mage: '시선을 끌겠다!', assassin: '뒤통수를 노린다!', archer: '엄호 사격 준비!' },
  }),
  firepower: Object.freeze({
    id: 'firepower', label: '화력', emblem: '🔥', crest: 'brazier-flame', hotkey: '3',
    title: '집중 화력', subtitle: '불과 화살을 퍼붓는다', accent: '#E8662C',
    reply: { warrior: '앞을 막겠다!', mage: '불을 퍼붓는다!', assassin: '빈틈을 찌른다!', archer: '관통 사격 준비!' },
  }),
  rally: Object.freeze({
    id: 'rally', label: '집결', emblem: '🛡️', crest: 'tower-shield', hotkey: '4',
    title: '방진 집결', subtitle: '진형을 갖추고 재정비한다', accent: '#C9A44C',
    reply: { warrior: '방진을 세운다!', mage: '원진을 갖춘다!', assassin: '그늘로 물러난다!', archer: '일제 사격 대기!' },
  }),
});

/** 4인 분대 — 노을 절벽 UE5 컬러/역할 정체성. */
export const ALLY_DEFS = Object.freeze([
  Object.freeze({
    role: 'warrior', name: '가웨인', tag: '전열 기사', emblem: '🛡️', accent: '#D9A441',
    hp: 600, speed: 84, atk: 20, atkCd: 0.95, range: 58, radius: 17,
    skill: 'shieldShock', skillName: '방패 충격파', skillCd: 5.0, skillDesc: '전열 도발 + 충격파',
  }),
  Object.freeze({
    role: 'mage', name: '모르간', tag: '불꽃 술사', emblem: '🔥', accent: '#E8662C',
    hp: 235, speed: 64, atk: 26, atkCd: 1.35, range: 310, radius: 15,
    skill: 'fireball', skillName: '광역 화염구', skillCd: 4.6, skillDesc: '원거리 광역 화염 + 화상',
  }),
  Object.freeze({
    role: 'assassin', name: '실비아', tag: '그림자 자객', emblem: '🎯', accent: '#B696E0',
    hp: 265, speed: 110, atk: 30, atkCd: 0.62, range: 46, radius: 14,
    skill: 'shadowStrike', skillName: '그림자 암살', skillCd: 3.8, skillDesc: '후방 원거리·사제 뒤잡기',
  }),
  Object.freeze({
    role: 'archer', name: '로웬', tag: '성채 궁수', emblem: '🏹', accent: '#A8B96A',
    hp: 240, speed: 72, atk: 25, atkCd: 0.95, range: 360, radius: 14,
    skill: 'piercingShot', skillName: '관통 화살', skillCd: 3.4, skillDesc: '거리 유지 · 관통 사격',
  }),
]);

export const ALLY_START = Object.freeze({
  warrior: Object.freeze([238, 362]),
  mage: Object.freeze([165, 305]),
  archer: Object.freeze([162, 412]),
  assassin: Object.freeze([190, 440]),
});

/** 적 — 잡몹(보병) · 원거리(궁수) · 주술사 · 사제(힐러) · 엘리트 보스. */
export const ENEMY_DEFS = Object.freeze({
  grunt: Object.freeze({ role: 'grunt', name: '잿빛 보병', tag: '보병', hp: 215, speed: 62, atk: 12, atkCd: 1.15, range: 44, radius: 16, priority: 5 }),
  archer: Object.freeze({ role: 'archer', name: '성채 궁수', tag: '궁수', hp: 152, speed: 50, atk: 14, atkCd: 1.45, range: 300, radius: 14, priority: 2 }),
  caster: Object.freeze({ role: 'caster', name: '횃불 주술사', tag: '주술사', hp: 148, speed: 48, atk: 18, atkCd: 1.9, range: 290, radius: 14, priority: 1 }),
  healer: Object.freeze({ role: 'healer', name: '횃불 사제', tag: '사제', hp: 165, speed: 48, atk: 0, atkCd: 1.0, range: 0, radius: 14, heal: 32, healCd: 2.5, healRange: 280, priority: 0 }),
  boss: Object.freeze({
    role: 'boss', name: '노을의 집행관', tag: '집행관', hp: 2050, speed: 44, atk: 24, atkCd: 1.2, range: 68, radius: 27,
    aoeCd: 6.4, aoeWindup: 1.1, aoeRadius: 116, aoeDmg: 36, priority: 3,
  }),
});

/** 두 물결 — 제1물결 수비대 → 제2물결 집행관. */
export const WAVES = Object.freeze([
  Object.freeze({
    name: '제1물결 · 성채 수비대',
    sub: '잿빛 보병과 성채 궁수, 횃불 주술사와 사제가 진을 폈다',
    enemies: Object.freeze([
      { role: 'grunt', x: 686, y: 142 },
      { role: 'grunt', x: 730, y: 254 },
      { role: 'grunt', x: 672, y: 398 },
      { role: 'archer', x: 866, y: 120 },
      { role: 'archer', x: 886, y: 468 },
      { role: 'caster', x: 800, y: 470 },
      { role: 'healer', x: 912, y: 300 },
    ]),
  }),
  Object.freeze({
    name: '제2물결 · 노을의 집행관',
    sub: '성채의 주인이 직접 나섰다 — 방진을 지켜라',
    enemies: Object.freeze([
      { role: 'grunt', x: 664, y: 150 },
      { role: 'grunt', x: 706, y: 262 },
      { role: 'grunt', x: 664, y: 430 },
      { role: 'archer', x: 884, y: 120 },
      { role: 'archer', x: 892, y: 472 },
      { role: 'caster', x: 812, y: 486 },
      { role: 'healer', x: 922, y: 300 },
      { role: 'boss', x: 792, y: 300 },
    ]),
  }),
]);

/** 《다크 솔트: 꺼져가는 등불의 순례》 — 제1장 시네마틱 오프닝/승전 타이틀 카드 문구. */
export const CHAPTER = Object.freeze({
  game: '다크 솔트: 꺼져가는 등불의 순례',
  chapter: '제1장 · 잿빛 여관',
  opening: '왕이 사라진 밤, 영지의 등불이 하나씩 꺼져 갔다.',
  victory: '등불이 다시 켜졌다',
  victorySub: '왕이 사라진 밤, 기사단의 등불이 다시 타올랐다',
  next: '다음 여정 — 제2장 · 꺼져가는 등불의 순례',
});

/** 동료 순차 합류 — 주인공(전사) 1명으로 출발 → 암살 → 화력 → 집결 순으로 해금. */
export const JOIN_ORDER = Object.freeze([
  Object.freeze({ role: 'assassin', unlock: 'assassinate', atRealMs: 4200, line: '기사님, 뒤는 제가 맡겠습니다.' }),
  Object.freeze({ role: 'mage', unlock: 'firepower', atRealMs: 9000, line: '불을 다루는 법은… 아직 기억합니다.' }),
  Object.freeze({ role: 'archer', unlock: 'rally', atRealMs: 13800, line: '로웬, 합류합니다. 방진을 갖추시죠.' }),
]);
const JOIN_LINE = Object.freeze(Object.fromEntries(JOIN_ORDER.map((j) => [j.role, j.line])));
const JOIN_UNLOCK = Object.freeze(Object.fromEntries(JOIN_ORDER.map((j) => [j.role, j.unlock])));
const JOIN_ENTRY = Object.freeze({
  assassin: Object.freeze([ARENA.pad + 10, 452]),
  mage: Object.freeze([ARENA.pad + 10, 298]),
  archer: Object.freeze([ARENA.pad + 10, 412]),
});

/** 분대 진형 슬롯(앞 방향 기준 전방 ox · 측방 oy). */
const SLOT_OFFSETS = Object.freeze({
  warrior: Object.freeze([38, 0]),
  mage: Object.freeze([-42, -48]),
  archer: Object.freeze([-42, 48]),
  assassin: Object.freeze([8, 70]),
});

const DEFAULT_RALLY = Object.freeze({ x: 232, y: 360 });
const RETREAT_RALLY = Object.freeze({ x: 196, y: 360 });
const EXPLORE_CENTER = Object.freeze({ x: 336, y: 360 });

const TARGET_LABELS = Object.freeze({
  archer: '궁수', caster: '주술사', healer: '사제', boss: '집행관', warrior: '전사', assassin: '자객',
});

/* ────────────────────────── 한국어 한 줄 명령 파서 ────────────────────────── */

const TARGET_PATTERNS = [
  ['boss', /(보스|집행관|대장|두목|우두머리|성주)/],
  ['healer', /(힐러|치유사|사제|성직자|치유|힐\b|힐을|힐 좀)/],
  ['caster', /(마법사|주술사|술사|마법|저주|사교|술객)/],
  ['archer', /(궁수|원거리|사수|활잡이|사격수|궁병)/],
  ['assassin', /(암살자|자객|잠적|표적수)/],
  ['warrior', /(전사|근접|방패병|기사단원)/],
];

const TACTIC_PATTERNS = [
  ['assassinate', [
    /(암살|뒤잡|뒤통수|뒤를?\s*노려|뒤를?\s*잡|등을?\s*노려|등 뒤|끊어|끊으|베어|제거|처형|급소|슬쩍|잠입|암습)/,
  ]],
  ['firepower', [
    /(화력|화공|집중\s*포|포격|불(을|이|로)?\s*(질러|지펴|퍼부|뿌려|던져|내질)|불질러|불\s*퍼|퍼부|퍼붓|쏘아|쏴|광역|폭발|화염|불길|용광로|불을)/,
  ]],
  ['charge', [
    /(돌격|돌파|밀어|밀어붙|전진|쇄도|정면|맞서|들과|박살|앞으로\s*나|앞장|가르|찢어)/,
  ]],
  ['rally', [
    /(집결|모여|모이|방진|방어|수비|지켜|후퇴|물러|철수|대형|방패|막아|버텨|회군|성채로|원진|대오|정비)/,
  ]],
];

const RETREAT_RE = /(후퇴|물러|철수|회군|뒤로|퇴각)/;
const FOCUS_VERB_RE = /(잡아|잡으|쳐라|쳐\b|공격|노려|조준|표적|집중|베어|쓸어|무찔|쳐내|찍어|쏴)/;
const GENERIC_ATTACK_RE = /(공격|쳐라|가자|전투|싸워|나가)/;

const TARGET_REPLY = Object.freeze({
  archer: '적 궁수부터 끊는다!',
  caster: '주술사 뒤통수를 노린다!',
  healer: '사제의 숨을 끊는다!',
  boss: '집행관에게 표적 고정!',
  warrior: '전열의 전사를 노린다!',
  assassin: '자객을 먼저 제거한다!',
});

function buildReplyList(tactic, targetRole, retreat, flag) {
  const table = TACTICS[tactic]?.reply || {};
  const out = [];
  for (const role of ['warrior', 'mage', 'assassin', 'archer']) {
    let text = table[role] || '명을 받들겠습니다!';
    if (tactic === 'assassinate' && role === 'assassin' && targetRole) text = TARGET_REPLY[targetRole] || text;
    if (tactic === 'firepower' && (role === 'mage' || role === 'archer') && targetRole) {
      text = role === 'mage' ? `${TARGET_LABELS[targetRole]}에게 불을 퍼붓는다!` : `${TARGET_LABELS[targetRole]}를 조준한다!`;
    }
    if (tactic === 'rally' && retreat) {
      text = role === 'warrior' ? '후퇴! 방패를 세운다!' : role === 'mage' ? '뒤로 물러난다!' : role === 'assassin' ? '그늘로 빠진다!' : '엄호하며 물러난다!';
    }
    if (flag && role === 'warrior') text = '황금 깃발 자리로!';
    out.push({ role, text });
  }
  return out;
}

/**
 * 한국어 한 줄 명령 파싱(순수 · 규칙 기반 · 지연 0ms).
 * @param {string} text
 * @returns {{ok:boolean, raw:string, tactic:string|null, targetRole:string|null, retreat:boolean,
 *            confidence:number, label:string, replies:Array<{role:string,text:string}>, note:string}}
 */
export function parseKoreanCommand(text) {
  const raw = String(text == null ? '' : text).trim();
  const norm = raw.replace(/[\s!?,.;~…·"'“”‘’]+/g, ' ').trim();
  const empty = {
    ok: false, raw, tactic: null, targetRole: null, retreat: false, confidence: 0, label: '', replies: [],
    note: '명을 알아듣지 못했습니다 — "돌격" · "궁수 끊어" · "방진을 세워라"',
  };
  if (!norm) return empty;

  let targetRole = null;
  for (const [role, re] of TARGET_PATTERNS) {
    if (re.test(norm)) { targetRole = role; break; }
  }

  let tactic = null;
  let explicit = false;
  for (const [id, patterns] of TACTIC_PATTERNS) {
    if (patterns.some((re) => re.test(norm))) { tactic = id; explicit = true; break; }
  }

  const retreat = RETREAT_RE.test(norm);

  if (!explicit) {
    if (targetRole && FOCUS_VERB_RE.test(norm)) tactic = 'firepower';
    else if (targetRole) tactic = 'firepower'; // 표적만 말해도 집중 공격으로 해석
    else if (GENERIC_ATTACK_RE.test(norm)) tactic = 'charge';
  }
  if (!tactic) return empty;

  // 후퇴 계열은 방진 집결로 수렴
  let confidence = 0.95;
  if (explicit && targetRole) confidence = 0.98;
  else if (!explicit && targetRole) confidence = 0.85;
  else if (!explicit) confidence = 0.62;

  const replies = buildReplyList(tactic, targetRole, retreat, false);
  let label = TACTICS[tactic].label;
  if (targetRole) label += ` · ${TARGET_LABELS[targetRole]} 표적`;
  if (retreat) label += ' · 후퇴';

  return {
    ok: true, raw, tactic, targetRole, retreat,
    confidence, label, replies,
    note: `「${raw}」 → ${TACTICS[tactic].title}${targetRole ? ` · ${TARGET_LABELS[targetRole]} 우선` : ''}${retreat ? ' · 후퇴' : ''}`,
  };
}

/* ────────────────────────── 유틸 ────────────────────────── */

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formationSlot(unit, center, facingX = 1, facingY = 0) {
  let fx = facingX, fy = facingY;
  const fl = Math.hypot(fx, fy);
  if (fl < 0.01) { fx = 1; fy = 0; } else { fx /= fl; fy /= fl; }
  const off = SLOT_OFFSETS[unit.role] || [0, 0];
  const ox = off[0], oy = off[1];
  return {
    x: clamp(center.x + fx * ox + (-fy) * oy, ARENA.pad + 20, ARENA.w - ARENA.pad - 20),
    y: clamp(center.y + fy * ox + fx * oy, ARENA.pad + 20, ARENA.h - ARENA.pad - 20),
  };
}

/* ────────────────────────── 엔진 ────────────────────────── */

export function createTacticsEngine(options = {}) {
  const state = {
    seed: options.seed == null ? 0x51a7 : options.seed,
    rng: null,
    time: 0,
    realTime: 0,
    status: 'fighting', // fighting | victory | defeat
    waveIndex: 0,
    waveCount: WAVES.length,
    intermission: false,
    waveDelay: 0,
    units: [],
    effects: [],
    delayed: [],
    telegraphs: [],
    pings: [],
    bubbles: [],
    events: [],
    banner: null,
    tactic: 'charge',
    tacticAt: 0,
    tacticHistory: [],
    targetLock: null,
    targetRoleLock: null,
    targetLockAt: -1,
    rallyPoint: { x: DEFAULT_RALLY.x, y: DEFAULT_RALLY.y },
    formFacing: { x: 1, y: 0 },
    moveOrder: null,
    retreatFlag: false,
    pingsSeq: 1,
    fxSeq: 0,
    bubbleSeq: 1,
    unitSeq: 1,
    timeScale: 1,
    tacticsView: false,
    slowmoRemainingMs: 0,
    slowmoWasActive: false,
    sequential: false,
    unlockedTactics: TACTIC_IDS.slice(),
    pendingJoins: [],
    joinedRoles: [],
    joinsLog: [],
    stats: { kills: 0, damageDealt: 0, damageTaken: 0, commands: 0, skills: 0 },
    lastCommand: null,
    result: null,
  };
  let defaultSequential = !!options.sequential;

  const engine = { state };

  function emitEvent(type, data = {}) {
    state.events.push({ type, at: state.time, realAt: state.realTime, ...data });
    if (state.events.length > 120) state.events.splice(0, state.events.length - 120);
  }
  engine.drainEvents = () => {
    const ev = state.events.slice();
    state.events.length = 0;
    return ev;
  };

  function pushFx(fx) {
    fx.id = fx.id || ('fx' + (state.fxSeq++));
    state.effects.push(fx);
    if (state.effects.length > 140) state.effects.splice(0, state.effects.length - 140);
  }

  function setBanner(text, sub = '', ms = 2200) {
    state.banner = { text, sub, remainingMs: ms, ttlMs: ms };
  }

  function pushBubble(unitId, text, ms = 2300) {
    if (!text) return;
    state.bubbles = state.bubbles.filter((b) => b.unitId !== unitId);
    state.bubbles.push({ id: 'b' + (state.bubbleSeq++), unitId, text, remainingMs: ms, ttlMs: ms });
    if (state.bubbles.length > 6) state.bubbles.shift();
  }

  function sayReplies(replies) {
    if (!Array.isArray(replies)) return;
    for (const r of replies) {
      pushBubble('a_' + r.role, r.text, 2300);
    }
  }

  const alliesAlive = () => state.units.filter((u) => u.team === 'ally' && u.alive && u.joined !== false);
  const aliveEnemies = () => state.units.filter((u) => u.team === 'enemy' && u.alive);

  function makeAlly(def) {
    const [x, y] = ALLY_START[def.role];
    return {
      id: 'a_' + def.role, team: 'ally', role: def.role, kind: def.role, name: def.name, tag: def.tag,
      accent: def.accent, x, y, px: x, py: y, facing: 0,
      hp: def.hp, maxHp: def.hp, alive: true, radius: def.radius,
      speed: def.speed, atk: def.atk, atkCd: def.atkCd, range: def.range,
      atkTimer: 0, skillTimer: def.skillCd * 0.55, skillCd: def.skillCd, skillName: def.skillName,
      state: 'explore', stateHold: 0, targetId: null, joined: true,
      moveGoal: { x: x + 60, y }, hitFlash: 0, lunge: 0, walk: 0, deathT: 0,
      lastHurtAt: -99, shield: 0,
    };
  }

  function makeEnemy(spawn, slot) {
    const def = ENEMY_DEFS[spawn.role];
    const e = {
      id: 'e' + (state.unitSeq++), team: 'enemy', role: def.role, kind: def.role,
      name: def.name, tag: def.tag, x: spawn.x, y: spawn.y, px: spawn.x, py: spawn.y, facing: Math.PI,
      hp: def.hp, maxHp: def.hp, alive: true, radius: def.radius,
      speed: def.speed, atk: def.atk, atkCd: def.atkCd, range: def.range,
      atkTimer: 0.5 + slot * 0.22, skillTimer: 0, skillCd: 0,
      state: 'approach', stateHold: 0, targetId: null,
      tauntBy: null, tauntUntil: 0, hitFlash: 0, lunge: 0, walk: slot * 1.7, deathT: 0,
      lastHurtAt: -99, burnTime: 0, burnDps: 0, burnTick: 0, burnFrom: null,
      healAmount: def.heal || 0, healRange: def.healRange || 0, healCd: def.healCd || 0,
      boss: def.role === 'boss',
      aoeCd: def.aoeCd || 0, aoeWindup: def.aoeWindup || 0, aoeRadius: def.aoeRadius || 0, aoeDmg: def.aoeDmg || 0,
      aoeTimer: def.role === 'boss' ? 3.6 : 0, aoeCasting: null,
    };
    return e;
  }

  function spawnWave(idx) {
    const wave = WAVES[idx];
    let slot = 0;
    for (const spawn of wave.enemies) {
      state.units.push(makeEnemy(spawn, slot));
      slot += 1;
    }
    emitEvent('wave', { wave: idx, name: wave.name });
    setBanner(wave.name, wave.sub, 2800);
  }

  function reset(config = {}) {
    state.seed = config.seed == null ? (options.seed == null ? 0x51a7 : options.seed) : config.seed;
    state.rng = mulberry32(state.seed);
    state.time = 0;
    state.realTime = 0;
    state.status = 'fighting';
    state.waveIndex = 0;
    state.waveCount = WAVES.length;
    state.intermission = false;
    state.waveDelay = 0;
    state.units = [];
    state.effects = [];
    state.delayed = [];
    state.telegraphs = [];
    state.pings = [];
    state.bubbles = [];
    state.events = [];
    state.banner = null;
    state.tactic = 'charge';
    state.tacticAt = 0;
    state.tacticHistory = [];
    state.targetLock = null;
    state.targetRoleLock = null;
    state.targetLockAt = -1;
    state.rallyPoint = { x: DEFAULT_RALLY.x, y: DEFAULT_RALLY.y };
    state.formFacing = { x: 1, y: 0 };
    state.moveOrder = null;
    state.retreatFlag = false;
    state.pingsSeq = 1;
    state.fxSeq = 0;
    state.bubbleSeq = 1;
    state.unitSeq = 1;
    state.timeScale = 1;
    state.tacticsView = false;
    state.slowmoRemainingMs = 0;
    state.slowmoWasActive = false;
    state.stats = { kills: 0, damageDealt: 0, damageTaken: 0, commands: 0, skills: 0 };
    state.lastCommand = null;
    state.result = null;
    const seq = config.sequential != null ? !!config.sequential : defaultSequential;
    if (config.sequential != null) defaultSequential = seq;
    state.sequential = seq;
    state.joinsLog = [];
    for (const def of ALLY_DEFS) state.units.push(makeAlly(def));
    if (seq) {
      state.unlockedTactics = ['charge'];
      state.pendingJoins = JOIN_ORDER.map((j) => ({ ...j }));
      state.joinedRoles = ['warrior'];
      for (const u of state.units) {
        if (u.team !== 'ally') continue;
        u.joined = u.role === 'warrior';
        if (!u.joined) { u.alive = true; u.hp = u.maxHp; u.deathT = 0; u.state = 'rally'; }
      }
    } else {
      state.unlockedTactics = TACTIC_IDS.slice();
      state.pendingJoins = [];
      state.joinedRoles = ALLY_DEFS.map((d) => d.role);
    }
    spawnWave(0);
    emitEvent('reset', { seed: state.seed, sequential: seq });
    return state;
  }

  /* ───── 전술 배수 ───── */

  function getRallyPoint() { return state.rallyPoint; }

  function tacticSpeedMul(u) {
    if (state.tactic === 'charge') return 1.14;
    if (state.tactic === 'assassinate' && u.role === 'assassin') return 1.22;
    if (state.tactic === 'firepower' && (u.role === 'mage' || u.role === 'archer')) return 1.04;
    return 1;
  }
  function tacticDamageMul(u) {
    if (state.tactic === 'charge') return 1.14;
    if (state.tactic === 'firepower' && (u.role === 'mage' || u.role === 'archer')) return 1.3;
    if (state.tactic === 'assassinate' && u.role === 'assassin') return 1.35;
    if (state.tactic === 'rally') return 0.92;
    return 1;
  }
  function tacticCooldownMul(u) {
    if (state.tactic === 'firepower' && (u.role === 'mage' || u.role === 'archer')) return 0.82;
    if (state.tactic === 'charge') return 0.92;
    return 1;
  }
  function allyIncomingMul(u) {
    let mul = 1;
    if (state.tactic === 'rally' && dist(u, state.rallyPoint) <= 185) mul *= 0.7;
    return mul;
  }

  /* ───── 시간 ───── */

  function getTimeScale() {
    if (state.tacticsView) return SLOWMO.scale;
    if (state.slowmoRemainingMs > 0) return SLOWMO.scale;
    return 1;
  }
  engine.getTimeScale = getTimeScale;

  function beginSlowmo(durationMs = SLOWMO.durationMs) {
    const ms = Math.max(0, Number(durationMs) || 0);
    if (state.tacticsView) return state.slowmoRemainingMs;
    state.slowmoRemainingMs = Math.max(state.slowmoRemainingMs, ms);
    state.slowmoWasActive = true;
    state.timeScale = getTimeScale();
    emitEvent('slowmo', { remainingMs: state.slowmoRemainingMs });
    return state.slowmoRemainingMs;
  }
  engine.beginSlowmo = beginSlowmo;

  function setTacticsView(on) {
    const next = !!on;
    if (state.tacticsView === next) return state.tacticsView;
    state.tacticsView = next;
    if (next) { state.slowmoRemainingMs = 0; state.slowmoWasActive = true; }
    else { state.slowmoRemainingMs = 0; state.slowmoWasActive = false; }
    state.timeScale = getTimeScale();
    emitEvent('tactics-view', { on: next });
    return state.tacticsView;
  }
  engine.setTacticsView = setTacticsView;
  engine.toggleTacticsView = () => setTacticsView(!state.tacticsView);

  /* ───── 표적 선택 ───── */

  function nearestEnemyTo(u) {
    let best = null, bd = Infinity;
    for (const e of state.units) {
      if (e.team !== 'enemy' || !e.alive) continue;
      const d = dist(u, e);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function pickAllyTarget(u) {
    const enemies = aliveEnemies();
    if (!enemies.length) return null;
    if (state.targetLock) {
      const locked = enemies.find((e) => e.id === state.targetLock);
      if (locked) return locked;
    }
    let pool = enemies;
    if (state.targetRoleLock) {
      const rolePool = enemies.filter((e) => e.role === state.targetRoleLock);
      if (rolePool.length) pool = rolePool;
    }
    if (u.role === 'assassin') {
      const rank = { healer: 0, caster: 1, archer: 2, boss: 3, grunt: 4 };
      return pool.slice().sort((a, b) => {
        const ra = state.targetRoleLock ? 0 : (rank[a.role] ?? 9);
        const rb = state.targetRoleLock ? 0 : (rank[b.role] ?? 9);
        return (ra - rb) || (dist(u, a) - dist(u, b));
      })[0];
    }
    if (u.role === 'mage' || u.role === 'archer') {
      return pool.slice().sort((a, b) => dist(u, a) - dist(u, b))[0];
    }
    return pool.slice().sort((a, b) => dist(u, a) - dist(u, b))[0];
  }

  function pickEnemyTarget(e) {
    const allies = alliesAlive();
    if (!allies.length) return null;
    if (e.tauntUntil > state.time && e.tauntBy) {
      const w = allies.find((a) => a.id === e.tauntBy);
      if (w) return w;
    }
    let best = null, bestScore = Infinity;
    for (const a of allies) {
      let score = dist(e, a);
      if (e.role === 'archer' || e.role === 'caster') {
        if (a.role === 'mage' || a.role === 'archer') score *= 0.82;
      }
      if (e.role === 'boss' && a.role === 'warrior') score *= 0.85;
      if (a.state === 'evade') score *= 1.25;
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  /* ───── 피해/치료 ───── */

  function dealDamage(target, amount, source, opts = {}) {
    if (!target || !target.alive) return 0;
    if (target.team === 'ally') {
      if (target.state === 'evade' && state.rng() < 0.16) {
        pushFx({ kind: 'miss', x: target.x, y: target.y - 28, ttl: 0.55, max: 0.55 });
        return 0;
      }
      amount *= allyIncomingMul(target);
    }
    amount = Math.max(1, Math.round(amount * (0.92 + state.rng() * 0.16)));
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, amount);
      target.shield -= absorbed;
      amount -= absorbed;
      if (amount <= 0) { target.hitFlash = 0.6; return absorbed; }
    }
    target.hp -= amount;
    target.hitFlash = 1;
    target.lastHurtAt = state.time;
    if (target.team === 'ally') state.stats.damageTaken += amount;
    else state.stats.damageDealt += amount;
    if (!opts.quiet) {
      pushFx({
        kind: opts.crit ? 'crit' : 'dmg', x: target.x + (state.rng() - 0.5) * 36, y: target.y - 30 - state.rng() * 16,
        value: amount, ttl: 0.78, max: 0.78, team: target.team, crit: !!opts.crit,
      });
    }
    emitEvent('hit', { target: target.id, amount, crit: !!opts.crit, kind: opts.kind || 'hit' });
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.deathT = 0;
      target.state = 'dead';
      if (target.team === 'enemy') {
        state.stats.kills += 1;
        emitEvent('kill', { unit: target.id, role: target.role });
        if (state.targetLock === target.id) {
          state.targetLock = null;
          emitEvent('lock-clear', { reason: 'dead' });
        }
        state.telegraphs = state.telegraphs.filter((t) => t.ownerId !== target.id);
        if (target.aoeCasting) target.aoeCasting = null;
      } else {
        emitEvent('ally-down', { unit: target.id, role: target.role });
        pushBubble(target.id, target.role === 'warrior' ? '…부디, 승리를.' : '크윽…!', 2200);
      }
      pushFx({ kind: 'death', x: target.x, y: target.y - 18, ttl: 0.8, max: 0.8, team: target.team });
    }
    return amount;
  }

  /* ───── 동료 AI ───── */

  function updateAlly(u, dt) {
    if (u.joined === false) return;
    if (!u.alive) { u.deathT = Math.min(1, u.deathT + dt * 2.2); return; }
    u.atkTimer = Math.max(0, u.atkTimer - dt);
    u.skillTimer = Math.max(0, u.skillTimer - dt);
    u.hitFlash = Math.max(0, u.hitFlash - dt * 3.2);
    u.lunge = Math.max(0, u.lunge - dt * 5.2);
    u.stateHold = Math.max(0, u.stateHold - dt);

    // 전술 집결: 방진 안에서 전투 중에도 재정비(초당 16). 비전투 시에는 은은한 자연 회복.
    if (u.hp < u.maxHp) {
      const inRally = state.tactic === 'rally' && dist(u, state.rallyPoint) <= 185;
      if (inRally) u.hp = Math.min(u.maxHp, u.hp + 16 * dt);
      else if (state.time - u.lastHurtAt > 3.2) u.hp = Math.min(u.maxHp, u.hp + 6 * dt);
    }

    const target = pickAllyTarget(u);
    u.targetId = target ? target.id : null;
    const nearest = nearestEnemyTo(u);
    const nearestD = nearest ? dist(u, nearest) : 9999;
    const hpPct = u.hp / u.maxHp;

    const tele = state.telegraphs.find((t) => t.team === 'enemy' && Math.hypot(u.x - t.x, u.y - t.y) < t.r + u.radius + 8);
    const lowTh = u.role === 'warrior' ? 0.22 : 0.38;
    const rangedKite = (u.role === 'mage' || u.role === 'archer') && nearest && nearestD < (u.role === 'archer' ? 108 : 128) && !(state.tactic === 'rally' && dist(u, state.rallyPoint) < 155);
    const inEvade = (tele || hpPct < lowTh || rangedKite) && u.stateHold <= 0;

    let desired = null;
    let nextState = u.state;

    if (inEvade) {
      nextState = 'evade';
      let dx = 0, dy = 0;
      if (tele) {
        const td = Math.max(1, Math.hypot(u.x - tele.x, u.y - tele.y));
        dx += (u.x - tele.x) / td; dy += (u.y - tele.y) / td;
      }
      if (nearest && nearestD < 280) {
        dx += ((u.x - nearest.x) / Math.max(1, nearestD)) * 1.15;
        dy += ((u.y - nearest.y) / Math.max(1, nearestD)) * 1.15;
      }
      if (hpPct < lowTh) {
        const rp = state.rallyPoint;
        dx += (rp.x - u.x) / 320;
        dy += (rp.y - u.y) / 320;
      }
      if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) { dx = -1; dy = 0; }
      const l = Math.hypot(dx, dy) || 1;
      desired = {
        x: clamp(u.x + (dx / l) * 132, ARENA.pad + 14, ARENA.w - ARENA.pad - 14),
        y: clamp(u.y + (dy / l) * 132, ARENA.pad + 14, ARENA.h - ARENA.pad - 14),
      };
    } else if (state.moveOrder && state.time < state.moveOrder.until) {
      nextState = 'rally';
      const slot = formationSlot(u, state.moveOrder, state.formFacing.x, state.formFacing.y);
      if (Math.hypot(u.x - slot.x, u.y - slot.y) > 14) desired = slot;
    } else if (state.tactic === 'rally') {
      nextState = 'rally';
      const slot = formationSlot(u, state.rallyPoint, 1, 0);
      if (Math.hypot(u.x - slot.x, u.y - slot.y) > 12) desired = slot;
    } else if (u.stateHold > 0 && u.state === 'skill') {
      nextState = 'skill';
    } else if (!target) {
      nextState = 'explore';
      const slot = formationSlot(u, EXPLORE_CENTER, 1, 0);
      if (Math.hypot(u.x - slot.x, u.y - slot.y) > 20) desired = slot;
    } else if (u.role === 'warrior') {
      const injured = state.units.find((a) => a.team === 'ally' && a.alive && a !== u && a.hp / a.maxHp < 0.5 && dist(u, a) < 330);
      if (injured && dist(u, target) > 72) {
        nextState = 'support';
        const tx = target.x - injured.x, ty = target.y - injured.y;
        const tl = Math.max(1, Math.hypot(tx, ty));
        desired = {
          x: clamp(injured.x + (tx / tl) * 48, ARENA.pad + 14, ARENA.w - ARENA.pad - 14),
          y: clamp(injured.y + (ty / tl) * 48, ARENA.pad + 14, ARENA.h - ARENA.pad - 14),
        };
      } else if (dist(u, target) > u.range + target.radius + 4) {
        nextState = 'approach';
        desired = { x: target.x, y: target.y };
      } else {
        nextState = 'approach';
      }
    } else if (u.role === 'mage') {
      const d = dist(u, target);
      if (d > 292) { nextState = 'approach'; desired = { x: target.x, y: target.y }; }
      else if (d < 152) {
        nextState = 'evade';
        const nx = (u.x - target.x) / Math.max(1, d), ny = (u.y - target.y) / Math.max(1, d);
        desired = {
          x: clamp(u.x + nx * 128, ARENA.pad + 14, ARENA.w - ARENA.pad - 14),
          y: clamp(u.y + ny * 128, ARENA.pad + 14, ARENA.h - ARENA.pad - 14),
        };
      } else nextState = 'approach';
    } else if (u.role === 'archer') {
      const d = dist(u, target);
      if (d > 352) { nextState = 'approach'; desired = { x: target.x, y: target.y }; }
      else nextState = 'approach';
    } else if (u.role === 'assassin') {
      const d = dist(u, target);
      const chaseRange = u.skillTimer <= 0 ? 300 : u.range + 10;
      if (d > chaseRange) { nextState = 'approach'; desired = { x: target.x, y: target.y }; }
      else nextState = 'approach';
    }

    u.state = nextState;

    if (desired) {
      u.moveGoal = { x: desired.x, y: desired.y };
      const dx = desired.x - u.x, dy = desired.y - u.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5) {
        let sp = u.speed * tacticSpeedMul(u);
        if (u.state === 'evade') sp *= 1.12;
        const stepLen = Math.min(d, sp * dt);
        u.px = u.x; u.py = u.y;
        u.x = clamp(u.x + (dx / d) * stepLen, ARENA.pad + 10, ARENA.w - ARENA.pad - 10);
        u.y = clamp(u.y + (dy / d) * stepLen, ARENA.pad + 10, ARENA.h - ARENA.pad - 10);
        u.facing = Math.atan2(dy, dx);
        u.walk += dt * 8.5 * (sp / 70);
      }
    } else {
      if (target) u.facing = Math.atan2(target.y - u.y, target.x - u.x);
      u.moveGoal = { x: u.x + Math.cos(u.facing) * 46, y: u.y + Math.sin(u.facing) * 46 };
    }

    allyActions(u, target);
  }

  function allyActions(u, target) {
    if (!u.alive || u.state === 'evade' || !target || !target.alive) return;
    const d = dist(u, target);
    u.facing = Math.atan2(target.y - u.y, target.x - u.x);
    const inFormation = state.tactic === 'rally';

    if (u.role === 'warrior') {
      if (u.skillTimer <= 0) {
        const near = aliveEnemies().filter((e) => dist(u, e) <= 130 + e.radius);
        if (near.length && (near.length >= 2 || d <= 84 || inFormation)) {
          u.skillTimer = u.skillCd * tacticCooldownMul(u);
          u.state = 'skill'; u.stateHold = 0.46; u.lunge = 1;
          state.stats.skills += 1;
          const dmg = 24 * tacticDamageMul(u);
          for (const e of near) {
            dealDamage(e, dmg, u, { kind: 'shock' });
            if (e.alive) { e.tauntBy = u.id; e.tauntUntil = state.time + (inFormation ? 4.2 : 3.4); }
          }
          pushFx({ kind: 'shock', x: u.x, y: u.y, r: 132, ttl: 0.55, max: 0.55, color: '#E8B95C' });
          emitEvent('skill', { unit: u.id, skill: 'shieldShock' });
          return;
        }
      }
      if (d <= u.range + target.radius && u.atkTimer <= 0) {
        u.atkTimer = u.atkCd * tacticCooldownMul(u);
        u.lunge = 1;
        pushFx({ kind: 'slash', x1: u.x, y1: u.y - 8, x2: target.x, y2: target.y - 8, ttl: 0.22, max: 0.22, color: '#F2DCA6' });
        dealDamage(target, u.atk * tacticDamageMul(u), u, { kind: 'melee' });
      }
      return;
    }

    if (u.role === 'mage') {
      if (u.skillTimer <= 0 && d <= 334) {
        const cluster = aliveEnemies().filter((e) => dist(e, target) <= 94);
        let cx = target.x, cy = target.y;
        if (cluster.length > 1) {
          cx = cluster.reduce((s, e) => s + e.x, 0) / cluster.length;
          cy = cluster.reduce((s, e) => s + e.y, 0) / cluster.length;
        }
        u.skillTimer = u.skillCd * tacticCooldownMul(u);
        u.state = 'skill'; u.stateHold = 0.46; u.lunge = 1;
        state.stats.skills += 1;
        pushFx({ kind: 'fireball', x: u.x + Math.cos(u.facing) * 18, y: u.y - 16, tx: cx, ty: cy, r: 96, ttl: 0.36, max: 0.36, color: '#FF8A3C' });
        state.delayed.push({ at: state.time + 0.22, kind: 'fireballBoom', x: cx, y: cy, r: 96, dmg: 36 * tacticDamageMul(u), fromId: u.id });
        emitEvent('skill', { unit: u.id, skill: 'fireball' });
      } else if (d <= u.range + 12 && u.atkTimer <= 0) {
        u.atkTimer = u.atkCd * tacticCooldownMul(u);
        u.lunge = 1;
        pushFx({ kind: 'bolt', x1: u.x, y1: u.y - 16, x2: target.x, y2: target.y - 12, ttl: 0.2, max: 0.2, color: '#FFB04A' });
        dealDamage(target, u.atk * tacticDamageMul(u), u, { kind: 'magic' });
      }
      return;
    }

    if (u.role === 'assassin') {
      if (u.skillTimer <= 0 && d <= 334) {
        u.skillTimer = u.skillCd * tacticCooldownMul(u);
        u.state = 'skill'; u.stateHold = 0.4; u.lunge = 1;
        state.stats.skills += 1;
        const nx = (target.x - u.x) / Math.max(1, d), ny = (target.y - u.y) / Math.max(1, d);
        const bx = clamp(target.x + nx * 36, ARENA.pad + 12, ARENA.w - ARENA.pad - 12);
        const by = clamp(target.y + ny * 36, ARENA.pad + 12, ARENA.h - ARENA.pad - 12);
        pushFx({ kind: 'shadow', x1: u.x, y1: u.y - 10, x2: bx, y2: by - 10, ttl: 0.32, max: 0.32, color: '#B696E0' });
        u.px = u.x; u.py = u.y;
        u.x = bx; u.y = by;
        let dmg = 46 * tacticDamageMul(u);
        if (target.role === 'archer' || target.role === 'caster' || target.role === 'healer') dmg *= 1.35;
        dealDamage(target, dmg, u, { kind: 'backstab', crit: true });
        emitEvent('skill', { unit: u.id, skill: 'shadowStrike' });
      } else if (d <= u.range + target.radius && u.atkTimer <= 0) {
        u.atkTimer = u.atkCd * tacticCooldownMul(u);
        u.lunge = 1;
        pushFx({ kind: 'slash', x1: u.x, y1: u.y - 8, x2: target.x, y2: target.y - 8, ttl: 0.2, max: 0.2, color: '#E3D0FF' });
        dealDamage(target, u.atk * tacticDamageMul(u), u, { kind: 'melee' });
      }
      return;
    }

    if (u.role === 'archer') {
      if (u.skillTimer <= 0 && d <= 434) {
        u.skillTimer = u.skillCd * tacticCooldownMul(u);
        u.state = 'skill'; u.stateHold = 0.4; u.lunge = 1;
        state.stats.skills += 1;
        const nx = (target.x - u.x) / Math.max(1, d), ny = (target.y - u.y) / Math.max(1, d);
        let hit = 0;
        for (const e of aliveEnemies()) {
          const vx = e.x - u.x, vy = e.y - u.y;
          const proj = vx * nx + vy * ny;
          if (proj < 0 || proj > 462) continue;
          const perp = Math.abs(vx * ny - vy * nx);
          if (perp <= 26 + e.radius) { dealDamage(e, 32 * tacticDamageMul(u), u, { kind: 'pierce' }); hit += 1; }
        }
        pushFx({ kind: 'pierce', x1: u.x, y1: u.y - 14, x2: u.x + nx * 462, y2: u.y - 14 + ny * 462, ttl: 0.3, max: 0.3, color: '#EAD5A6' });
        emitEvent('skill', { unit: u.id, skill: 'piercingShot', hit });
      } else if (d <= u.range + 12 && u.atkTimer <= 0) {
        u.atkTimer = u.atkCd * tacticCooldownMul(u);
        u.lunge = 1;
        pushFx({ kind: 'arrow', x1: u.x, y1: u.y - 16, x2: target.x, y2: target.y - 12, ttl: 0.2, max: 0.2, color: '#EFDCA8' });
        dealDamage(target, u.atk * tacticDamageMul(u), u, { kind: 'arrow' });
      }
    }
  }

  /* ───── 적 AI ───── */

  function moveEnemy(e, tx, ty, dt) {
    const dx = tx - e.x, dy = ty - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    const stepLen = Math.min(d, e.speed * dt);
    e.px = e.x; e.py = e.y;
    e.x = clamp(e.x + (dx / d) * stepLen, ARENA.pad + 10, ARENA.w - ARENA.pad - 10);
    e.y = clamp(e.y + (dy / d) * stepLen, ARENA.pad + 10, ARENA.h - ARENA.pad - 10);
    e.facing = Math.atan2(dy, dx);
    e.walk += dt * 8;
  }

  function updateEnemy(e, dt) {
    if (!e.alive) { e.deathT = Math.min(1, e.deathT + dt * 2.2); return; }
    e.atkTimer = Math.max(0, e.atkTimer - dt);
    e.skillTimer = Math.max(0, e.skillTimer - dt);
    e.hitFlash = Math.max(0, e.hitFlash - dt * 3.2);
    e.lunge = Math.max(0, e.lunge - dt * 5.2);

    // 화상(마법사 화염구)
    if (e.burnTime > 0) {
      e.burnTime -= dt;
      e.burnTick -= dt;
      if (e.burnTick <= 0) {
        e.burnTick = 0.5;
        dealDamage(e, e.burnDps * 0.5, null, { kind: 'burn', quiet: true });
        if (e.alive) pushFx({ kind: 'burn', x: e.x, y: e.y - 24, ttl: 0.4, max: 0.4 });
      }
    }
    if (e.tauntUntil > 0 && e.tauntUntil <= state.time) { e.tauntUntil = 0; e.tauntBy = null; }

    const target = pickEnemyTarget(e);
    e.targetId = target ? target.id : null;
    if (!target) return;

    // 보스 광역 예고 -> 폭발
    if (e.boss && e.aoeCasting) {
      const t = e.aoeCasting;
      t.remaining -= dt;
      if (t.remaining <= 0) {
        for (const a of alliesAlive()) {
          if (Math.hypot(a.x - t.x, a.y - t.y) <= t.r + 8) dealDamage(a, t.dmg, e, { kind: 'aoe' });
        }
        pushFx({ kind: 'boom', x: t.x, y: t.y, r: t.r, ttl: 0.6, max: 0.6, color: '#B5402F' });
        emitEvent('skill', { unit: e.id, skill: 'bossSlam' });
        state.telegraphs = state.telegraphs.filter((x) => x !== t);
        e.aoeCasting = null;
        e.aoeTimer = e.aoeCd;
        e.lunge = 1;
      }
      return;
    }
    if (e.boss) {
      e.aoeTimer = Math.max(0, e.aoeTimer - dt);
      if (e.aoeTimer <= 0 && e.tauntUntil <= state.time) {
        const victims = alliesAlive();
        let aim = target;
        if (victims.length > 1) {
          let bestC = -1;
          for (const a of victims) {
            let c = 0;
            for (const b of victims) if (Math.hypot(a.x - b.x, a.y - b.y) <= 100) c += 1;
            if (a.role === 'mage' || a.role === 'archer') c += 0.5;
            if (c > bestC) { bestC = c; aim = a; }
          }
        }
        const t = {
          id: 'tele' + (state.fxSeq++), team: 'enemy', ownerId: e.id, kind: 'bossSlam',
          x: clamp(aim.x, ARENA.pad + 20, ARENA.w - ARENA.pad - 20),
          y: clamp(aim.y, ARENA.pad + 20, ARENA.h - ARENA.pad - 20),
          r: e.aoeRadius, dmg: e.aoeDmg, windup: e.aoeWindup, remaining: e.aoeWindup,
        };
        state.telegraphs.push(t);
        e.aoeCasting = t;
        emitEvent('telegraph', { unit: e.id, x: t.x, y: t.y, r: t.r });
        return;
      }
    }

    if (e.role === 'healer') {
      if (e.atkTimer <= 0) {
        const hurt = aliveEnemies().filter((a) => a.hp < a.maxHp - 1).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
        if (hurt && Math.hypot(hurt.x - e.x, hurt.y - e.y) <= e.healRange) {
          const heal = Math.min(e.healAmount, hurt.maxHp - hurt.hp);
          hurt.hp += heal;
          hurt.lastHurtAt = Math.min(hurt.lastHurtAt, state.time - 1);
          e.atkTimer = e.healCd;
          e.lunge = 1;
          pushFx({ kind: 'heal', x: hurt.x, y: hurt.y - 28, value: Math.round(heal), ttl: 0.8, max: 0.8 });
          emitEvent('heal', { unit: e.id, target: hurt.id });
        } else {
          e.atkTimer = 0.45;
        }
      }
      const nearA = target;
      const d = Math.hypot(nearA.x - e.x, nearA.y - e.y);
      if (d < 215) {
        const nx = (e.x - nearA.x) / Math.max(1, d), ny = (e.y - nearA.y) / Math.max(1, d);
        moveEnemy(e, e.x + nx * 110, e.y + ny * 110, dt);
      } else if (d > 300) {
        moveEnemy(e, nearA.x, nearA.y, dt);
      }
      e.facing = Math.atan2(nearA.y - e.y, nearA.x - e.x);
      return;
    }

    const d = Math.hypot(target.x - e.x, target.y - e.y);
    if (e.role === 'archer' || e.role === 'caster') {
      if (d > e.range) moveEnemy(e, target.x, target.y, dt);
      else if (d < e.range * 0.45) {
        const nx = (e.x - target.x) / Math.max(1, d), ny = (e.y - target.y) / Math.max(1, d);
        moveEnemy(e, e.x + nx * 90, e.y + ny * 90, dt);
      }
      e.facing = Math.atan2(target.y - e.y, target.x - e.x);
      if (d <= e.range + 8 && e.atkTimer <= 0) {
        e.atkTimer = e.atkCd;
        e.lunge = 1;
        pushFx({
          kind: e.role === 'caster' ? 'bolt' : 'enemyArrow',
          x1: e.x, y1: e.y - 16, x2: target.x, y2: target.y - 12,
          ttl: 0.24, max: 0.24, color: e.role === 'caster' ? '#E0563A' : '#C9BFA8',
        });
        dealDamage(target, e.atk, e, { kind: e.role === 'caster' ? 'magic' : 'arrow' });
      }
      return;
    }

    // 보병·보스 근접
    if (d > e.range + 2) moveEnemy(e, target.x, target.y, dt);
    e.facing = Math.atan2(target.y - e.y, target.x - e.x);
    if (d <= e.range + 24 && e.atkTimer <= 0) {
      e.atkTimer = e.atkCd;
      e.lunge = 1;
      pushFx({ kind: 'slash', x1: e.x, y1: e.y - 8, x2: target.x, y2: target.y - 8, ttl: 0.2, max: 0.2, color: '#C45B45' });
      dealDamage(target, e.atk, e, { kind: 'melee' });
    }
  }

  function separateUnits() {
    const alive = state.units.filter((u) => u.alive && u.joined !== false);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i], b = alive[j];
        const minD = (a.radius + b.radius) * 0.86;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < minD) {
          const push = (minD - d) * 0.5;
          const nx = dx / d, ny = dy / d;
          a.x = clamp(a.x - nx * push, ARENA.pad + 8, ARENA.w - ARENA.pad - 8);
          a.y = clamp(a.y - ny * push, ARENA.pad + 8, ARENA.h - ARENA.pad - 8);
          b.x = clamp(b.x + nx * push, ARENA.pad + 8, ARENA.w - ARENA.pad - 8);
          b.y = clamp(b.y + ny * push, ARENA.pad + 8, ARENA.h - ARENA.pad - 8);
        }
      }
    }
  }

  /* ───── 지연 효과·판정 ───── */

  function resolveDelayed() {
    if (!state.delayed.length) return;
    const due = [];
    state.delayed = state.delayed.filter((d) => {
      if (state.time >= d.at) { due.push(d); return false; }
      return true;
    });
    for (const d of due) {
      if (d.kind === 'fireballBoom') {
        const src = state.units.find((u) => u.id === d.fromId);
        for (const e of aliveEnemies()) {
          if (Math.hypot(e.x - d.x, e.y - d.y) <= d.r + e.radius) {
            dealDamage(e, d.dmg, src, { kind: 'fire' });
            if (e.alive) { e.burnTime = 3.0; e.burnDps = 8; e.burnTick = 0.5; e.burnFrom = d.fromId; }
          }
        }
        pushFx({ kind: 'boom', x: d.x, y: d.y, r: d.r, ttl: 0.55, max: 0.55, color: '#FF7A2E' });
      }
    }
  }

  function updateEffects(dt) {
    if (!state.effects.length) return;
    for (const f of state.effects) f.ttl -= dt;
    state.effects = state.effects.filter((f) => f.ttl > 0);
  }

  function finish(outcome) {
    if (state.status !== 'fighting') return;
    state.status = outcome;
    const survivors = alliesAlive();
    state.result = {
      outcome,
      wave: state.waveIndex + 1,
      waveCount: WAVES.length,
      timeSec: Math.round(state.time * 10) / 10,
      realTimeSec: Math.round(state.realTime / 100) / 10,
      kills: state.stats.kills,
      commands: state.stats.commands,
      skills: state.stats.skills,
      survivors: survivors.length,
      survivorsList: survivors.map((u) => u.role),
      stats: { ...state.stats },
    };
    emitEvent(outcome, { result: state.result });
    setBanner(
      outcome === 'victory' ? '승전 — 성채가 잠잠해졌다' : '패전 — 깃발이 쓰러졌다',
      outcome === 'victory' ? '노을이 기사단의 깃발을 붉게 물들인다' : '방진을 다시 세워라',
      12000,
    );
  }

  function checkOutcome() {
    if (state.status !== 'fighting') return;
    const allies = alliesAlive();
    if (!allies.length) { finish('defeat'); return; }
    const enemies = aliveEnemies();
    if (enemies.length === 0) {
      if (state.waveIndex < WAVES.length - 1) {
        if (!state.intermission) {
          state.intermission = true;
          state.waveDelay = 1.6;
          emitEvent('wave-clear', { wave: state.waveIndex });
          setBanner('물결을 밀어냈다', '다음 물결이 다가온다 — 숨을 고르라', 1500);
          for (const a of allies) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.12);
        }
      } else {
        finish('victory');
      }
    }
  }

  function simulate(gdt) {
    if (state.status !== 'fighting') {
      // 전투 종료 후에도 연출 타이머는 흐른다
      resolveDelayed();
      updateEffects(gdt);
      for (const u of state.units) {
        u.hitFlash = Math.max(0, u.hitFlash - gdt * 3.2);
        u.lunge = Math.max(0, u.lunge - gdt * 5.2);
        if (!u.alive) u.deathT = Math.min(1, u.deathT + gdt * 2.2);
      }
      return;
    }
    resolveDelayed();
    updateEffects(gdt);

    // 물결 사이 휴식
    if (state.intermission) {
      state.waveDelay -= gdt;
      for (const u of state.units) {
        if (u.team === 'ally') { if (u.joined !== false) updateAlly(u, gdt); }
        else updateEnemy(u, gdt);
      }
      separateUnits();
      if (state.waveDelay <= 0 && state.status === 'fighting') {
        state.intermission = false;
        state.waveIndex += 1;
        spawnWave(state.waveIndex);
      }
      return;
    }

    const snapshot = state.units.slice();
    for (const u of snapshot) {
      if (u.team === 'ally') { if (u.joined !== false) updateAlly(u, gdt); }
      else updateEnemy(u, gdt);
    }
    separateUnits();
    checkOutcome();
  }

  /**
   * 실시간 dtMs 만큼 진행. 슬로우모션 동안 게임 시간은 0.2× 로 흐른다.
   * @param {number} dtMs
   */
  function step(dtMs) {
    let remain = Math.max(0, Math.min(240, Number(dtMs) || 0));
    let guard = 0;
    while (remain > 1e-6 && guard < 32) {
      guard += 1;
      const slice = Math.min(remain, 25);
      remain -= slice;
      state.realTime += slice;

      // 동료 순차 합류(순차 모드) — 실시간 기준 4.2s / 9.0s / 13.8s
      if (state.sequential && state.status === 'fighting' && state.pendingJoins.length) {
        for (const j of state.pendingJoins.slice()) {
          if (state.realTime >= j.atRealMs) joinCompanion(j.role, { slowmoMs: 1200 });
        }
      }

      // UI 수명 타이머(실시간 ms)
      if (state.bubbles.length) {
        for (const b of state.bubbles) b.remainingMs -= slice;
        state.bubbles = state.bubbles.filter((b) => b.remainingMs > 0);
      }
      if (state.banner) {
        state.banner.remainingMs -= slice;
        if (state.banner.remainingMs <= 0) state.banner = null;
      }
      if (state.pings.length) {
        for (const p of state.pings) p.remainingMs -= slice;
        state.pings = state.pings.filter((p) => p.remainingMs > 0);
      }

      const scale = getTimeScale();
      state.timeScale = scale;
      if (state.slowmoRemainingMs > 0 && !state.tacticsView) {
        state.slowmoRemainingMs = Math.max(0, state.slowmoRemainingMs - slice);
      }

      simulate((slice / 1000) * scale);
      state.time += (slice / 1000) * scale;

      if (state.slowmoWasActive && !state.tacticsView && state.slowmoRemainingMs <= 0) {
        state.slowmoWasActive = false;
        emitEvent('slowmo-end', {});
      }
    }
    state.timeScale = getTimeScale();
    return state;
  }
  engine.step = step;

  /* ───── 명령 ───── */

  function issueTactic(tacticId, opts = {}) {
    const def = TACTICS[tacticId];
    if (!def) return { ok: false, error: 'unknown_tactic', tactic: tacticId };
    if (!state.unlockedTactics.includes(tacticId)) {
      emitEvent('tactic-locked', { tactic: tacticId });
      return { ok: false, error: 'locked', tactic: tacticId };
    }
    const prev = state.tactic;
    state.tactic = tacticId;
    state.tacticAt = state.time;
    state.tacticHistory.push({ from: prev, to: tacticId, at: Math.round(state.time * 1000) / 1000, source: opts.source || 'button' });
    if (state.tacticHistory.length > 60) state.tacticHistory.shift();

    if (opts.targetRole !== undefined) state.targetRoleLock = opts.targetRole || null;
    state.retreatFlag = !!opts.retreat;

    if (tacticId === 'rally') {
      if (opts.retreat) state.rallyPoint = { x: RETREAT_RALLY.x, y: RETREAT_RALLY.y };
      else if (state.pings.length) state.rallyPoint = { x: state.pings[state.pings.length - 1].x, y: state.pings[state.pings.length - 1].y };
      else if (!state.rallyPoint) state.rallyPoint = { x: DEFAULT_RALLY.x, y: DEFAULT_RALLY.y };
      state.moveOrder = null;
    } else if (opts.retreat) {
      state.rallyPoint = { x: RETREAT_RALLY.x, y: RETREAT_RALLY.y };
    }

    const replies = opts.replies || buildReplyList(tacticId, opts.targetRole || state.targetRoleLock, !!opts.retreat, false);
    sayReplies(replies);

    if (opts.slowmo !== false) beginSlowmo(SLOWMO.durationMs);
    emitEvent('tactic', {
      tactic: tacticId, prev, targetRole: state.targetRoleLock, retreat: !!opts.retreat,
      source: opts.source || 'button', commands: opts.incrementCommands ? state.stats.commands + 1 : state.stats.commands,
    });
    if (opts.incrementCommands) state.stats.commands += 1;
    return { ok: true, tactic: tacticId, targetRole: state.targetRoleLock, retreat: !!opts.retreat, slowmoMs: opts.slowmo === false ? 0 : SLOWMO.durationMs };
  }
  engine.issueTactic = issueTactic;

  function issueKoreanCommand(text, opts = {}) {
    const parsed = parseKoreanCommand(text);
    state.lastCommand = parsed;
    if (!parsed.ok) {
      emitEvent('command-fail', { raw: parsed.raw });
      return parsed;
    }
    if (!state.unlockedTactics.includes(parsed.tactic)) {
      emitEvent('command-fail', { raw: parsed.raw, locked: true, tactic: parsed.tactic });
      return { ...parsed, ok: false, locked: true, note: `아직 「${TACTICS[parsed.tactic].title}」 전술이 열리지 않았습니다 — 동료 합류를 기다리시오` };
    }
    issueTactic(parsed.tactic, {
      source: 'korean',
      targetRole: parsed.targetRole || undefined,
      retreat: parsed.retreat,
      replies: parsed.replies,
      slowmo: opts.slowmo,
      incrementCommands: true,
    });
    if (parsed.targetRole) {
      const cands = aliveEnemies().filter((e) => e.role === parsed.targetRole);
      cands.sort((a, b) => dist(a, { x: 230, y: 360 }) - dist(b, { x: 230, y: 360 }));
      state.targetLock = cands.length ? cands[0].id : null;
      state.targetLockAt = state.time;
      if (state.targetLock) emitEvent('lock', { unit: state.targetLock, role: parsed.targetRole });
    }
    emitEvent('command', { raw: parsed.raw, tactic: parsed.tactic, targetRole: parsed.targetRole, label: parsed.label });
    return parsed;
  }
  engine.issueKoreanCommand = issueKoreanCommand;

  /** 동료 1명 합류 — 짧은 슬로우모션 + 한 줄 명대사 + 해당 전술 해금. */
  function joinCompanion(role, opts = {}) {
    const u = state.units.find((x) => x.id === 'a_' + role);
    if (!u || u.joined !== false) return { ok: false, error: 'not_pending', role };
    u.joined = true;
    u.alive = true;
    u.deathT = 0;
    u.hp = u.maxHp;
    const entry = JOIN_ENTRY[role] || [ARENA.pad + 10, 360];
    u.x = entry[0]; u.y = entry[1]; u.px = u.x; u.py = u.y;
    u.facing = 0; u.state = 'rally'; u.stateHold = 0; u.atkTimer = 0;
    u.skillTimer = Math.min(u.skillTimer, u.skillCd * 0.35);
    u.moveGoal = { x: u.x + 120, y: u.y };
    u.lastHurtAt = state.time;
    const unlock = JOIN_UNLOCK[role] || null;
    if (unlock && !state.unlockedTactics.includes(unlock)) state.unlockedTactics.push(unlock);
    const line = JOIN_LINE[role] || '합류합니다!';
    pushBubble(u.id, line, 3200);
    if (!state.joinedRoles.includes(role)) state.joinedRoles.push(role);
    state.pendingJoins = state.pendingJoins.filter((j) => j.role !== role);
    state.joinsLog.push({ role, at: Math.round(state.time * 1000) / 1000, realAt: Math.round(state.realTime / 10) / 100, unlock, line });
    emitEvent('ally-join', { role, unitId: u.id, name: u.name, unlock, line });
    if (unlock) emitEvent('unlock', { tactic: unlock, role, name: u.name });
    setBanner(`${u.name} 합류 — ${unlock ? TACTICS[unlock].title + ' 해금' : '분대 합류'}`, line, 2400);
    if (opts.slowmo !== false) beginSlowmo(opts.slowmoMs || 1300);
    return { ok: true, role, unlock, line };
  }
  engine.joinCompanion = joinCompanion;

  /** `4인 합류` 빠른 버튼 — 남은 동료 전원 즉시 합류 + 네 전술 해금. */
  function joinAllCompanions(opts = {}) {
    const pending = state.pendingJoins.map((j) => j.role);
    if (!pending.length) return { ok: false, joined: 0 };
    let joined = 0;
    for (const role of pending) {
      const r = joinCompanion(role, { slowmo: false });
      if (r.ok) joined += 1;
    }
    for (const id of TACTIC_IDS) if (!state.unlockedTactics.includes(id)) state.unlockedTactics.push(id);
    if (opts.slowmo !== false) beginSlowmo(opts.slowmoMs || 1200);
    setBanner('네 사람이 모두 모였다', '네 가지 전술이 열렸다 — 돌격 · 암살 · 화력 · 집결', 2400);
    emitEvent('join-all', { joined });
    return { ok: true, joined };
  }
  engine.joinAllCompanions = joinAllCompanions;

  function pingGround(x, y) {
    const px = clamp(Number(x) || 0, ARENA.pad + 12, ARENA.w - ARENA.pad - 12);
    const py = clamp(Number(y) || 0, ARENA.pad + 12, ARENA.h - ARENA.pad - 12);
    const ping = { id: 'ping' + (state.pingsSeq++), x: px, y: py, remainingMs: 6200, ttlMs: 6200, at: state.time };
    state.pings.push(ping);
    if (state.pings.length > 3) state.pings.shift();

    const allies = alliesAlive();
    let cx = 0, cy = 0;
    for (const a of allies) { cx += a.x; cy += a.y; }
    cx /= Math.max(1, allies.length); cy /= Math.max(1, allies.length);
    let fx = px - cx, fy = py - cy;
    const fl = Math.hypot(fx, fy);
    if (fl < 24) { fx = 1; fy = 0; } else { fx /= fl; fy /= fl; }
    state.formFacing = { x: fx, y: fy };
    state.moveOrder = { x: px, y: py, until: state.time + 5.2, pingId: ping.id };
    state.rallyPoint = { x: px, y: py };

    emitEvent('ping', { x: px, y: py, id: ping.id });
    const w = allies.find((a) => a.role === 'warrior');
    if (w) pushBubble(w.id, '황금 깃발 자리로!', 1900);
    return ping;
  }
  engine.pingGround = pingGround;

  function tapEnemy(enemyId) {
    const e = state.units.find((u) => u.id === enemyId && u.team === 'enemy');
    if (!e || !e.alive) return { ok: false, error: 'invalid_target' };
    state.targetLock = e.id;
    state.targetLockAt = state.time;
    state.targetRoleLock = null;
    emitEvent('lock', { unit: e.id, role: e.role });
    const archer = state.units.find((u) => u.id === 'a_archer');
    if (archer && archer.alive) pushBubble(archer.id, `${e.tag} 표적 고정!`, 1700);
    return { ok: true, id: e.id, name: e.name, role: e.role };
  }
  engine.tapEnemy = tapEnemy;

  function clearTargetLock() {
    state.targetLock = null;
    state.targetRoleLock = null;
    state.targetLockAt = -1;
    emitEvent('lock-clear', { reason: 'manual' });
  }
  engine.clearTargetLock = clearTargetLock;

  function retry(config = {}) {
    return reset(config);
  }
  engine.retry = retry;
  engine.reset = reset;

  /* ───── 전술 시야 예측(화살표 · 적 예고 범위) ───── */

  function getForecast() {
    const active = state.tacticsView || state.slowmoRemainingMs > 0;
    const arrows = [];
    for (const u of state.units) {
      if (u.team !== 'ally' || !u.alive || u.joined === false) continue;
      const gx = u.moveGoal ? u.moveGoal.x : u.x + Math.cos(u.facing) * 46;
      const gy = u.moveGoal ? u.moveGoal.y : u.y + Math.sin(u.facing) * 46;
      let dx = gx - u.x, dy = gy - u.y;
      let len = Math.hypot(dx, dy);
      if (len < 4) { dx = Math.cos(u.facing); dy = Math.sin(u.facing); len = 1; }
      const nx = dx / len, ny = dy / len;
      const showLen = clamp(len, 24, 120);
      arrows.push({
        id: u.id, role: u.role, x: u.x, y: u.y, dirX: nx, dirY: ny,
        len: showLen, dx: nx * showLen, dy: ny * showLen, state: u.state,
      });
    }
    const telegraphs = state.telegraphs.map((t) => ({
      id: t.id, ownerId: t.ownerId, kind: t.kind, x: t.x, y: t.y, r: t.r,
      progress: clamp(1 - t.remaining / Math.max(0.001, t.windup), 0, 1),
      remainingMs: Math.round(t.remaining * 1000),
    }));
    return { active, timeScale: getTimeScale(), arrows, telegraphs, tactic: state.tactic, targetLock: state.targetLock };
  }
  engine.getForecast = getForecast;

  function getSnapshot() {
    const allies = alliesAlive();
    const enemies = aliveEnemies();
    return {
      status: state.status, waveIndex: state.waveIndex, waveCount: state.waveCount,
      time: state.time, timeScale: getTimeScale(), slowmoRemainingMs: state.slowmoRemainingMs,
      tacticsView: state.tacticsView, tactic: state.tactic, targetLock: state.targetLock,
      targetRoleLock: state.targetRoleLock, allies: allies.length, enemies: enemies.length,
      kills: state.stats.kills, commands: state.stats.commands, result: state.result,
      sequential: state.sequential, unlockedTactics: state.unlockedTactics.slice(),
      pendingJoins: state.pendingJoins.map((j) => j.role), joinedRoles: state.joinedRoles.slice(),
    };
  }
  engine.getSnapshot = getSnapshot;

  engine.getRallyPoint = getRallyPoint;
  engine.getTimeScale = getTimeScale;

  reset();
  return engine;
}

export default { createTacticsEngine, parseKoreanCommand, TACTICS, ALLY_DEFS, ENEMY_DEFS, WAVES, ARENA, SLOWMO, CHAPTER, JOIN_ORDER };
