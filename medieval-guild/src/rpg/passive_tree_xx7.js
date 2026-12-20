// XX7 — 4직업 패시브 스킬 노드 24종(직업당 6종) 효과 데이터 & 고유 SVG 아이콘.
// 순수 ES module: DOM/Math.random 없음. 오염 입력은 fail-closed로 거부한다.
// 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 렌더는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  render: 'not-verified',
  device: 'not-verified',
});

export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
const CLASS_SET = new Set(CLASS_IDS);
// 본편 외 별칭은 명시 거부 (archer/assassin/paladin 등)
export const REJECTED_CLASS_ALIASES = Object.freeze(['archer', 'assassin', 'paladin', 'knight', 'wizard', 'hunter']);

// 효과 키별 랭크당 상한과 총합 상한
export const EFFECT_CAPS = Object.freeze({
  atkPct: { perRank: 5, total: 30 },
  defPct: { perRank: 5, total: 30 },
  hpPct: { perRank: 6, total: 36 },
  critPct: { perRank: 3, total: 15 },
  critDmgPct: { perRank: 6, total: 36 },
  movePct: { perRank: 3, total: 15 },
  cooldownPct: { perRank: 3, total: 15 },
  manaPct: { perRank: 6, total: 36 },
  lifestealPct: { perRank: 2, total: 10 },
  dodgePct: { perRank: 3, total: 15 },
});
const EFFECT_KEYS = new Set(Object.keys(EFFECT_CAPS));

export const TREE_LIMITS = Object.freeze({
  nodesPerClass: 6,
  maxTier: 3,
  maxRankCap: 5,
  pointCostCap: 3,
  totalPointBudgetCap: 30,
});

// 노드: tier 1(2종) → tier 2(2종, tier1 선행) → tier 3(2종, tier2 선행)
function node(id, classId, tier, nameKo, motif, hue, prereq, pointCost, maxRank, effects) {
  return Object.freeze({ id, classId, tier, nameKo, motif, hue, prereq: Object.freeze([...prereq]), pointCost, maxRank, effects: Object.freeze({ ...effects }) });
}

export const PASSIVE_NODES = Object.freeze([
  // 전사
  node('war_iron_skin', 'warrior', 1, '철의 피부', 'shield', 210, [], 1, 5, { defPct: 3 }),
  node('war_heavy_blow', 'warrior', 1, '묵직한 일격', 'hammer', 20, [], 1, 5, { atkPct: 3 }),
  node('war_blood_vigor', 'warrior', 2, '피의 활력', 'drop', 350, ['war_iron_skin'], 1, 3, { hpPct: 5, lifestealPct: 1 }),
  node('war_charge_mastery', 'warrior', 2, '돌진 숙련', 'horn', 35, ['war_heavy_blow'], 1, 3, { movePct: 2, atkPct: 2 }),
  node('war_undying_wall', 'warrior', 3, '불멸의 벽', 'wall', 220, ['war_blood_vigor'], 2, 2, { defPct: 5, hpPct: 6 }),
  node('war_executioner', 'warrior', 3, '처형자', 'axe', 0, ['war_charge_mastery'], 2, 2, { critPct: 3, critDmgPct: 6 }),
  // 마법사
  node('mag_arcane_well', 'mage', 1, '비전의 우물', 'orb', 265, [], 1, 5, { manaPct: 5 }),
  node('mag_ember_focus', 'mage', 1, '불씨 집중', 'flame', 25, [], 1, 5, { atkPct: 3 }),
  node('mag_frost_ward', 'mage', 2, '서리 수호', 'snow', 195, ['mag_arcane_well'], 1, 3, { defPct: 3, manaPct: 3 }),
  node('mag_storm_weaver', 'mage', 2, '폭풍 직조', 'bolt', 55, ['mag_ember_focus'], 1, 3, { cooldownPct: 2, critPct: 2 }),
  node('mag_void_scholar', 'mage', 3, '공허 학자', 'void', 285, ['mag_frost_ward'], 2, 2, { manaPct: 6, cooldownPct: 3 }),
  node('mag_cataclysm', 'mage', 3, '대재앙', 'meteor', 15, ['mag_storm_weaver'], 2, 2, { atkPct: 5, critDmgPct: 6 }),
  // 도적
  node('rog_shadow_step', 'rogue', 1, '그림자 발걸음', 'boot', 260, [], 1, 5, { movePct: 2, dodgePct: 2 }),
  node('rog_keen_edge', 'rogue', 1, '예리한 칼날', 'dagger', 200, [], 1, 5, { critPct: 2 }),
  node('rog_venom_glands', 'rogue', 2, '독샘', 'vial', 120, ['rog_keen_edge'], 1, 3, { atkPct: 3, lifestealPct: 1 }),
  node('rog_smoke_veil', 'rogue', 2, '연막 장막', 'smoke', 240, ['rog_shadow_step'], 1, 3, { dodgePct: 3, defPct: 2 }),
  node('rog_death_mark', 'rogue', 3, '죽음의 표식', 'skull', 330, ['rog_venom_glands'], 2, 2, { critPct: 3, critDmgPct: 6 }),
  node('rog_phantom', 'rogue', 3, '환영', 'ghost', 275, ['rog_smoke_veil'], 2, 2, { dodgePct: 3, movePct: 3 }),
  // 레인저
  node('ran_eagle_eye', 'ranger', 1, '매의 눈', 'eye', 45, [], 1, 5, { critPct: 2 }),
  node('ran_swift_boots', 'ranger', 1, '바람 장화', 'feather', 160, [], 1, 5, { movePct: 2 }),
  node('ran_piercing_shot', 'ranger', 2, '관통 사격', 'arrow', 30, ['ran_eagle_eye'], 1, 3, { atkPct: 3, critDmgPct: 4 }),
  node('ran_thorn_guard', 'ranger', 2, '가시 수호', 'thorn', 130, ['ran_swift_boots'], 1, 3, { defPct: 3, hpPct: 4 }),
  node('ran_storm_arrow', 'ranger', 3, '폭풍 화살', 'bow', 190, ['ran_piercing_shot'], 2, 2, { atkPct: 5, cooldownPct: 3 }),
  node('ran_forest_heart', 'ranger', 3, '숲의 심장', 'leaf', 140, ['ran_thorn_guard'], 2, 2, { hpPct: 6, lifestealPct: 2 }),
]);

const NODE_BY_ID = new Map(PASSIVE_NODES.map((n) => [n.id, n]));
const MOTIF_SET = new Set(PASSIVE_NODES.map((n) => n.motif));

// --- 오염 입력 안전 스냅샷: 접근자(getter)는 실행하지 않고 거부 ---
function snapshotPlain(value, depth = 0) {
  if (depth > 6) return { ok: false, error: 'too-deep' };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d) return { ok: false, error: 'sparse-array' };
      if (!('value' in d)) return { ok: false, error: 'accessor' };
      const s = snapshotPlain(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false, error: 'not-plain-object' };
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false, error: 'accessor' };
    const s = snapshotPlain(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const HANGUL = /[가-힣]/;

export function validateNode(raw) {
  const snap = snapshotPlain(raw);
  if (!snap.ok) return { ok: false, errors: [snap.error] };
  const n = snap.value;
  const errors = [];
  if (!n || typeof n !== 'object' || Array.isArray(n)) return { ok: false, errors: ['not-object'] };
  const allowed = ['id', 'classId', 'tier', 'nameKo', 'motif', 'hue', 'prereq', 'pointCost', 'maxRank', 'effects'];
  for (const k of Object.keys(n)) if (!allowed.includes(k)) errors.push(`unknown-key:${k}`);
  for (const k of allowed) if (!(k in n)) errors.push(`missing:${k}`);
  if (errors.length) return { ok: false, errors };

  if (typeof n.id !== 'string' || !/^[a-z][a-z0-9_]{2,40}$/.test(n.id)) errors.push('id:format');
  if (!CLASS_SET.has(n.classId)) errors.push(REJECTED_CLASS_ALIASES.includes(n.classId) ? 'classId:alias-rejected' : 'classId:unregistered');
  if (!isInt(n.tier) || n.tier < 1 || n.tier > TREE_LIMITS.maxTier) errors.push('tier:range');
  if (typeof n.nameKo !== 'string' || !HANGUL.test(n.nameKo) || n.nameKo.length > 20) errors.push('nameKo:hangul-required');
  if (!MOTIF_SET.has(n.motif)) errors.push('motif:unregistered');
  if (!isFiniteNum(n.hue) || n.hue < 0 || n.hue > 360) errors.push('hue:range');
  if (!Array.isArray(n.prereq)) errors.push('prereq:not-array');
  else {
    if (new Set(n.prereq).size !== n.prereq.length) errors.push('prereq:duplicate');
    for (const p of n.prereq) {
      const pre = NODE_BY_ID.get(p);
      if (!pre) errors.push(`prereq:unregistered:${String(p)}`);
      else {
        if (pre.classId !== n.classId) errors.push('prereq:cross-class');
        if (isInt(n.tier) && pre.tier !== n.tier - 1) errors.push('prereq:tier-step');
      }
    }
    if (n.tier === 1 && n.prereq.length !== 0) errors.push('prereq:tier1-must-be-empty');
    if (isInt(n.tier) && n.tier > 1 && n.prereq.length === 0) errors.push('prereq:required');
  }
  if (!isInt(n.pointCost) || n.pointCost < 1 || n.pointCost > TREE_LIMITS.pointCostCap) errors.push('pointCost:range');
  if (!isInt(n.maxRank) || n.maxRank < 1 || n.maxRank > TREE_LIMITS.maxRankCap) errors.push('maxRank:range');
  if (!n.effects || typeof n.effects !== 'object' || Array.isArray(n.effects)) errors.push('effects:not-object');
  else {
    const keys = Object.keys(n.effects);
    if (keys.length === 0) errors.push('effects:empty');
    for (const k of keys) {
      if (!EFFECT_KEYS.has(k)) { errors.push(`effects:unregistered:${k}`); continue; }
      const v = n.effects[k];
      if (!isFiniteNum(v) || v <= 0 || v > EFFECT_CAPS[k].perRank) errors.push(`effects:${k}:per-rank-cap`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog(raw = PASSIVE_NODES) {
  const snap = snapshotPlain(raw);
  if (!snap.ok) return { ok: false, errors: [snap.error] };
  const list = snap.value;
  if (!Array.isArray(list)) return { ok: false, errors: ['not-array'] };
  const errors = [];
  if (list.length !== CLASS_IDS.length * TREE_LIMITS.nodesPerClass) errors.push(`count:${list.length}`);
  const ids = new Set(); const motifs = new Set();
  const perClass = {}; const perClassTier = {};
  for (const n of list) {
    const v = validateNode(n);
    if (!v.ok) errors.push(...v.errors.map((e) => `${n && n.id ? n.id : '?'}:${e}`));
    if (n && typeof n === 'object') {
      if (ids.has(n.id)) errors.push(`duplicate-id:${n.id}`); ids.add(n.id);
      if (motifs.has(n.motif)) errors.push(`duplicate-motif:${n.motif}`); motifs.add(n.motif);
      perClass[n.classId] = (perClass[n.classId] || 0) + 1;
      const tk = `${n.classId}:${n.tier}`; perClassTier[tk] = (perClassTier[tk] || 0) + 1;
    }
  }
  for (const c of CLASS_IDS) {
    if (perClass[c] !== TREE_LIMITS.nodesPerClass) errors.push(`class-count:${c}:${perClass[c] || 0}`);
    for (let t = 1; t <= TREE_LIMITS.maxTier; t++) {
      if (perClassTier[`${c}:${t}`] !== 2) errors.push(`tier-count:${c}:${t}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function getNode(id) {
  if (typeof id !== 'string') return null;
  return NODE_BY_ID.get(id) || null;
}

export function listNodes(filter) {
  const snap = snapshotPlain(filter === undefined ? {} : filter);
  if (!snap.ok) return { ok: false, errors: [snap.error], nodes: [] };
  const f = snap.value;
  if (!f || typeof f !== 'object' || Array.isArray(f)) return { ok: false, errors: ['filter:not-object'], nodes: [] };
  for (const k of Object.keys(f)) if (!['classId', 'tier'].includes(k)) return { ok: false, errors: [`filter:unknown-key:${k}`], nodes: [] };
  if (f.classId !== undefined && !CLASS_SET.has(f.classId)) return { ok: false, errors: ['filter:classId:unregistered'], nodes: [] };
  if (f.tier !== undefined && (!isInt(f.tier) || f.tier < 1 || f.tier > TREE_LIMITS.maxTier)) return { ok: false, errors: ['filter:tier:range'], nodes: [] };
  const nodes = PASSIVE_NODES.filter((n) =>
    (f.classId === undefined || n.classId === f.classId) &&
    (f.tier === undefined || n.tier === f.tier));
  return { ok: true, errors: [], nodes };
}

// 배분 계획: { classId, pointBudget, ranks: {nodeId: rank} }
// 선행 노드는 최소 1랭크 필요. 총 효과는 키별 총합 상한으로 클램프하고 초과분을 표기.
export function planAllocation(raw) {
  const snap = snapshotPlain(raw);
  if (!snap.ok) return { ok: false, errors: [snap.error] };
  const input = snap.value;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['not-object'] };
  const errors = [];
  for (const k of Object.keys(input)) if (!['classId', 'pointBudget', 'ranks'].includes(k)) errors.push(`unknown-key:${k}`);
  if (!CLASS_SET.has(input.classId)) errors.push(REJECTED_CLASS_ALIASES.includes(input.classId) ? 'classId:alias-rejected' : 'classId:unregistered');
  if (!isInt(input.pointBudget) || input.pointBudget < 0 || input.pointBudget > TREE_LIMITS.totalPointBudgetCap) errors.push('pointBudget:range');
  if (!input.ranks || typeof input.ranks !== 'object' || Array.isArray(input.ranks)) errors.push('ranks:not-object');
  if (errors.length) return { ok: false, errors };

  let spent = 0;
  const totals = {}; const clamped = {};
  for (const [id, rank] of Object.entries(input.ranks)) {
    const n = NODE_BY_ID.get(id);
    if (!n) { errors.push(`ranks:unregistered:${id}`); continue; }
    if (n.classId !== input.classId) { errors.push(`ranks:cross-class:${id}`); continue; }
    if (!isInt(rank) || rank < 0 || rank > n.maxRank) { errors.push(`ranks:${id}:rank-range`); continue; }
    if (rank === 0) continue;
    for (const p of n.prereq) {
      const pr = input.ranks[p];
      if (!isInt(pr) || pr < 1) errors.push(`ranks:${id}:prereq-unmet:${p}`);
    }
    spent += n.pointCost * rank;
    for (const [k, v] of Object.entries(n.effects)) totals[k] = (totals[k] || 0) + v * rank;
  }
  if (spent > input.pointBudget) errors.push(`points:over-budget:${spent}>${input.pointBudget}`);
  if (errors.length) return { ok: false, errors };
  for (const k of Object.keys(totals)) {
    if (totals[k] > EFFECT_CAPS[k].total) { clamped[k] = totals[k] - EFFECT_CAPS[k].total; totals[k] = EFFECT_CAPS[k].total; }
  }
  return { ok: true, errors: [], classId: input.classId, spent, remaining: input.pointBudget - spent, totals, clamped };
}

// --- 고유 SVG 아이콘: 모티프별 실루엣 경로, 인라인 gradient ID 고유화 ---
const MOTIF_PATHS = Object.freeze({
  shield: 'M32 6 L54 14 V32 C54 48 44 56 32 60 C20 56 10 48 10 32 V14 Z',
  hammer: 'M14 22 L38 10 L50 24 L42 32 L34 26 L20 46 L12 40 L26 20 Z',
  drop: 'M32 6 C40 20 50 30 50 42 A18 16 0 1 1 14 42 C14 30 24 20 32 6 Z',
  horn: 'M10 50 C10 26 28 10 54 8 C44 20 38 32 38 50 Z',
  wall: 'M8 54 V20 H20 V12 H32 V20 H44 V12 H56 V54 Z',
  axe: 'M20 8 C40 12 52 26 54 44 C40 40 28 32 22 20 L16 56 L8 54 L14 18 Z',
  orb: 'M32 8 A24 24 0 1 1 31 8 Z M32 20 A12 12 0 1 1 31 20 Z',
  flame: 'M32 4 C38 18 50 24 50 40 A18 18 0 1 1 14 40 C14 28 24 20 28 12 C30 18 34 20 36 18 C34 12 32 8 32 4 Z',
  snow: 'M30 6 H34 V24 L48 12 L52 16 L38 28 H56 V32 H38 L52 44 L48 48 L34 36 V58 H30 V36 L16 48 L12 44 L26 32 H8 V28 H26 L12 16 L16 12 L30 24 Z',
  bolt: 'M36 4 L14 36 H28 L24 60 L50 26 H35 Z',
  void: 'M32 6 A26 26 0 1 1 31 6 Z M32 24 A8 8 0 1 0 33 24 Z',
  meteor: 'M50 6 L58 14 L36 38 A14 14 0 1 1 26 28 Z',
  boot: 'M20 6 H36 V34 L54 44 V56 H18 V40 L20 34 Z',
  dagger: 'M46 6 L54 14 L30 42 L36 48 L28 56 L20 48 L26 42 L14 46 L18 34 Z',
  vial: 'M26 8 H38 V18 L46 30 V52 A6 6 0 0 1 40 58 H24 A6 6 0 0 1 18 52 V30 L26 18 Z',
  smoke: 'M18 52 A14 12 0 1 1 30 30 A16 14 0 1 1 48 52 Z',
  skull: 'M32 8 A20 18 0 1 1 31 8 Z M22 44 H42 V56 H36 V48 H28 V56 H22 Z',
  ghost: 'M32 6 C46 6 54 18 54 32 V58 L44 50 L36 58 L28 50 L20 58 L10 58 V32 C10 18 18 6 32 6 Z',
  eye: 'M4 32 C16 14 48 14 60 32 C48 50 16 50 4 32 Z M32 22 A10 10 0 1 1 31 22 Z',
  feather: 'M54 6 C34 8 16 26 12 52 L8 58 L14 56 C40 52 54 32 54 6 Z',
  arrow: 'M8 56 L44 20 L38 14 L54 8 L58 24 L50 28 L46 22 L14 54 Z',
  thorn: 'M32 58 C30 40 30 24 36 8 L44 12 C36 26 34 42 36 58 Z M28 34 L12 26 L16 18 L30 26 Z',
  bow: 'M20 6 C44 16 44 48 20 58 L16 52 C36 42 36 22 16 12 Z M18 10 L50 32 L18 54 L22 48 L42 32 L22 16 Z',
  leaf: 'M54 10 C30 12 14 28 12 52 C36 50 52 34 54 10 Z M16 50 C26 36 38 24 50 14 L52 16 C40 28 28 40 18 52 Z',
});

let iconSeq = 0;
function formatSize(v) {
  // 양수 크기를 0으로 반올림하지 않는다 (0.0001, 1e-9 보존)
  if (v >= 0.001) return String(Math.round(v * 1000) / 1000);
  return v.toExponential(2).replace('e', 'e');
}

export function getPassiveIconSvg(id, options) {
  const n = getNode(id);
  if (!n) return { ok: false, errors: ['id:unregistered'] };
  const snap = snapshotPlain(options === undefined ? {} : options);
  if (!snap.ok) return { ok: false, errors: [snap.error] };
  const o = snap.value;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, errors: ['options:not-object'] };
  for (const k of Object.keys(o)) if (!['size', 'idPrefix'].includes(k)) return { ok: false, errors: [`options:unknown-key:${k}`] };
  const size = o.size === undefined ? 64 : o.size;
  if (!isFiniteNum(size) || size <= 0 || size > 512) return { ok: false, errors: ['options:size:range'] };
  let prefix;
  if (o.idPrefix !== undefined) {
    if (typeof o.idPrefix !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(o.idPrefix)) return { ok: false, errors: ['options:idPrefix:format'] };
    prefix = o.idPrefix;
  } else {
    iconSeq += 1;
    prefix = `xx7i${iconSeq}`;
  }
  const gid = `${prefix}-${n.id}`;
  const s = formatSize(size);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 64 64" role="img" aria-label="${n.nameKo}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${n.hue} 70% 62%)"/><stop offset="1" stop-color="hsl(${n.hue} 65% 30%)"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="10" fill="#14161f" stroke="hsl(${n.hue} 50% 45%)"/><path d="${MOTIF_PATHS[n.motif]}" fill="url(#${gid})"/></svg>`;
  return { ok: true, errors: [], svg };
}
