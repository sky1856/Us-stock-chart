// WW4 — 2막 항구 요새·해안 동굴 던전 스테이지 & 해안 몬스터 확장 팩
// 순수 데이터/검증 모듈. DOM·Math.random 없음. 숫자는 테스트 가설이며
// 본편 통합·실렌더·판정·밸런스·실기기는 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'not-verified',
  render: 'not-verified',
  device: 'not-verified',
});

export const ACT = 2;
export const MAIN_ACT2_BOSS_ID = 'fallen_archbishop';

export const DUNGEON_IDS = Object.freeze(['coastal_cave', 'harbor_fortress']);
export const STAGE_IDS = Object.freeze([
  'cc1_tide_mouth', 'cc2_barnacle_deep', 'cc3_mother_nest',
  'hf1_outer_wall', 'hf2_salt_prison', 'hf3_warden_hall', 'hf4_archbishop_chapel',
]);
export const MONSTER_IDS = Object.freeze([
  'tide_crab', 'barnacle_ghoul', 'salt_skeleton', 'reef_stalker',
  'drowned_acolyte', 'harbor_rat_swarm',
  'tidebound_brute', 'coral_witch', 'fortress_executioner',
  'deep_tide_mother', 'harbor_warden', 'fallen_archbishop',
]);
export const TIERS = Object.freeze(['normal', 'elite', 'miniboss', 'boss']);
export const SOCKETS = Object.freeze(['HeadSocket', 'ChestSocket', 'HandSocket_L', 'HandSocket_R', 'BackSocket', 'HipSocket']);
export const STD_CODES = Object.freeze(['STD_BONE', 'STD_SALT', 'STD_CORAL', 'STD_IRON', 'STD_CLOTH', 'STD_FLESH', 'STD_SHELL']);
export const SMOOTHING_TAGS = Object.freeze(['smooth_body', 'hard_shell', 'cloth_flow', 'crystal_facet']);

export const CAPS = Object.freeze({
  level: Object.freeze({ min: 10, max: 25 }),
  hp: Object.freeze({ normal: 4000, elite: 15000, miniboss: 40000, boss: 120000 }),
  atk: Object.freeze({ normal: 300, elite: 700, miniboss: 1200, boss: 2000 }),
  def: 500,
  xp: Object.freeze({ normal: 800, elite: 3000, miniboss: 8000, boss: 25000 }),
  silver: Object.freeze({ normal: 300, elite: 1200, miniboss: 4000, boss: 15000 }),
  stageSilver: 20000,
  stageXp: 30000,
  packCount: 8,
  stageMonsters: 24,
  lod: Object.freeze({
    desktop: Object.freeze({ tris: 60000, verts: 45000, meshes: 24 }),
    mobile: Object.freeze({ tris: 24000, verts: 18000, meshes: 12 }),
  }),
});

const M = (id, nameKo, tier, habitats, level, hp, atk, def, xp, silverMin, silverMax, parts, lod) =>
  ({ id, nameKo, tier, habitats, level, hp, atk, def, xp, silverMin, silverMax, parts, lod });
const P = (partId, socket, stdCode, smoothing) => ({ partId, socket, stdCode, smoothing });
const L = (dt, dv, dm, mt, mv, mm) => ({
  desktop: { tris: dt, verts: dv, meshes: dm },
  mobile: { tris: mt, verts: mv, meshes: mm },
});

export const MONSTERS = Object.freeze([
  M('tide_crab', '조수 게', 'normal', ['coastal_cave'], 12, 900, 70, 60, 180, 20, 60,
    [P('shell', 'ChestSocket', 'STD_SHELL', 'hard_shell'), P('claw_l', 'HandSocket_L', 'STD_SHELL', 'hard_shell'), P('claw_r', 'HandSocket_R', 'STD_SHELL', 'hard_shell')], L(9000, 7000, 5, 4200, 3300, 4)),
  M('barnacle_ghoul', '따개비 구울', 'normal', ['coastal_cave'], 13, 1200, 95, 40, 220, 30, 80,
    [P('torso', 'ChestSocket', 'STD_FLESH', 'smooth_body'), P('barnacle_crown', 'HeadSocket', 'STD_SHELL', 'crystal_facet')], L(11000, 8500, 6, 5200, 4000, 5)),
  M('salt_skeleton', '소금 해골병', 'normal', ['coastal_cave', 'harbor_fortress'], 14, 1100, 110, 55, 260, 40, 100,
    [P('ribs', 'ChestSocket', 'STD_BONE', 'hard_shell'), P('cutlass', 'HandSocket_R', 'STD_IRON', 'hard_shell'), P('salt_crust', 'BackSocket', 'STD_SALT', 'crystal_facet')], L(10000, 7800, 6, 4800, 3700, 5)),
  M('reef_stalker', '암초 잠복자', 'normal', ['coastal_cave'], 14, 1000, 135, 35, 300, 50, 120,
    [P('fins', 'BackSocket', 'STD_CORAL', 'smooth_body'), P('jaw', 'HeadSocket', 'STD_BONE', 'hard_shell')], L(12000, 9200, 5, 5600, 4300, 4)),
  M('drowned_acolyte', '익사한 복사', 'normal', ['harbor_fortress'], 16, 1400, 150, 45, 380, 70, 160,
    [P('robe', 'ChestSocket', 'STD_CLOTH', 'cloth_flow'), P('censer', 'HandSocket_R', 'STD_IRON', 'hard_shell')], L(13000, 10000, 7, 6200, 4800, 6)),
  M('harbor_rat_swarm', '항구 쥐 떼', 'normal', ['harbor_fortress'], 15, 800, 85, 20, 200, 25, 90,
    [P('swarm_body', 'HipSocket', 'STD_FLESH', 'smooth_body'), P('tails', 'BackSocket', 'STD_FLESH', 'smooth_body')], L(8000, 6200, 8, 4000, 3100, 6)),
  M('tidebound_brute', '조수에 묶인 거한', 'elite', ['coastal_cave'], 15, 6500, 320, 110, 1400, 300, 700,
    [P('anchor', 'HandSocket_R', 'STD_IRON', 'hard_shell'), P('chain', 'ChestSocket', 'STD_IRON', 'hard_shell'), P('coral_shoulder', 'BackSocket', 'STD_CORAL', 'crystal_facet')], L(24000, 18500, 9, 11000, 8600, 7)),
  M('coral_witch', '산호 마녀', 'elite', ['coastal_cave', 'harbor_fortress'], 17, 5200, 380, 70, 1700, 400, 900,
    [P('coral_crown', 'HeadSocket', 'STD_CORAL', 'crystal_facet'), P('staff', 'HandSocket_R', 'STD_CORAL', 'smooth_body'), P('veil', 'BackSocket', 'STD_CLOTH', 'cloth_flow')], L(22000, 17000, 8, 10500, 8100, 7)),
  M('fortress_executioner', '요새 처형인', 'elite', ['harbor_fortress'], 18, 7800, 420, 130, 2000, 500, 1100,
    [P('hood', 'HeadSocket', 'STD_CLOTH', 'cloth_flow'), P('axe', 'HandSocket_R', 'STD_IRON', 'hard_shell'), P('pauldron', 'ChestSocket', 'STD_IRON', 'hard_shell')], L(26000, 20000, 9, 12000, 9300, 7)),
  M('deep_tide_mother', '심해 조수의 어머니', 'miniboss', ['coastal_cave'], 16, 18000, 480, 120, 4500, 1200, 2600,
    [P('mantle', 'BackSocket', 'STD_FLESH', 'smooth_body'), P('pearl_core', 'ChestSocket', 'STD_CORAL', 'crystal_facet'), P('tentacle_l', 'HandSocket_L', 'STD_FLESH', 'smooth_body'), P('tentacle_r', 'HandSocket_R', 'STD_FLESH', 'smooth_body')], L(38000, 29500, 12, 17500, 13600, 9)),
  M('harbor_warden', '항구의 파수꾼', 'miniboss', ['harbor_fortress'], 19, 24000, 560, 170, 6000, 1800, 3800,
    [P('helm', 'HeadSocket', 'STD_IRON', 'hard_shell'), P('halberd', 'HandSocket_R', 'STD_IRON', 'hard_shell'), P('cape', 'BackSocket', 'STD_CLOTH', 'cloth_flow'), P('shield', 'HandSocket_L', 'STD_SALT', 'crystal_facet')], L(42000, 32500, 13, 19500, 15100, 10)),
  M('fallen_archbishop', '타락한 대주교', 'boss', ['harbor_fortress'], 20, 65000, 780, 200, 15000, 6000, 14000,
    [P('mitre', 'HeadSocket', 'STD_SALT', 'crystal_facet'), P('croizer', 'HandSocket_R', 'STD_IRON', 'hard_shell'), P('vestment', 'ChestSocket', 'STD_CLOTH', 'cloth_flow'), P('halo_shards', 'BackSocket', 'STD_CORAL', 'crystal_facet')], L(55000, 42500, 16, 23000, 17800, 12)),
]);

export const BOSS_PHASES = Object.freeze([
  Object.freeze({ bossId: 'fallen_archbishop', hpPct: 70 }),
  Object.freeze({ bossId: 'fallen_archbishop', hpPct: 40 }),
  Object.freeze({ bossId: 'fallen_archbishop', hpPct: 15 }),
]);

const S = (id, dungeonId, order, nameKo, minLevel, recLevel, packs, eliteId, bossId, silver, xp, unlockAfter) => ({
  id, dungeonId, order, nameKo, minLevel, recLevel,
  packs: packs.map(([monsterId, count]) => ({ monsterId, count })),
  eliteId, bossId,
  reward: { silver, xp, receiptId: `ww4_stage_reward:${id}` },
  unlockAfter,
  clearRecord: `stage_clear:${id}`,
});

export const STAGES = Object.freeze([
  S('cc1_tide_mouth', 'coastal_cave', 1, '조수 입구', 12, 12, [['tide_crab', 5], ['barnacle_ghoul', 3]], null, null, 400, 900, null),
  S('cc2_barnacle_deep', 'coastal_cave', 2, '따개비 심층', 13, 14, [['barnacle_ghoul', 4], ['salt_skeleton', 4], ['reef_stalker', 3]], 'tidebound_brute', null, 700, 1500, 'cc1_tide_mouth'),
  S('cc3_mother_nest', 'coastal_cave', 3, '어머니의 둥지', 15, 16, [['reef_stalker', 4], ['salt_skeleton', 3]], 'coral_witch', 'deep_tide_mother', 1500, 3200, 'cc2_barnacle_deep'),
  S('hf1_outer_wall', 'harbor_fortress', 1, '요새 외벽', 15, 16, [['salt_skeleton', 5], ['harbor_rat_swarm', 4]], null, null, 900, 2000, 'cc3_mother_nest'),
  S('hf2_salt_prison', 'harbor_fortress', 2, '소금 감옥', 16, 17, [['drowned_acolyte', 4], ['harbor_rat_swarm', 4], ['salt_skeleton', 3]], 'coral_witch', null, 1300, 2800, 'hf1_outer_wall'),
  S('hf3_warden_hall', 'harbor_fortress', 3, '파수꾼의 홀', 18, 19, [['drowned_acolyte', 4], ['salt_skeleton', 4]], 'fortress_executioner', 'harbor_warden', 2400, 5200, 'hf2_salt_prison'),
  S('hf4_archbishop_chapel', 'harbor_fortress', 4, '대주교 예배당', 19, 20, [['drowned_acolyte', 3]], 'fortress_executioner', 'fallen_archbishop', 8000, 18000, 'hf3_warden_hall'),
]);

export const DUNGEONS = Object.freeze([
  Object.freeze({ id: 'coastal_cave', nameKo: '해안 동굴', act: 2, stageIds: Object.freeze(['cc1_tide_mouth', 'cc2_barnacle_deep', 'cc3_mother_nest']) }),
  Object.freeze({ id: 'harbor_fortress', nameKo: '항구 요새', act: 2, stageIds: Object.freeze(['hf1_outer_wall', 'hf2_salt_prison', 'hf3_warden_hall', 'hf4_archbishop_chapel']) }),
]);

export const DEFAULT_CATALOG = Object.freeze({ dungeons: DUNGEONS, stages: STAGES, monsters: MONSTERS, bossPhases: BOSS_PHASES });

// ---- fail-closed snapshot: accessor(던지는 getter 포함)·sparse·순환 거부 ----
function snap(value, depth = 0, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;
  if (typeof value !== 'object' || depth > 8) throw new Error('bad-type');
  if (seen.has(value)) throw new Error('cycle');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) throw new Error('sparse-or-accessor');
        out.push(snap(d.value, depth + 1, seen));
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new Error('bad-proto');
    const out = {};
    for (const k of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (!d || !('value' in d)) throw new Error('accessor');
      out[k] = snap(d.value, depth + 1, seen);
    }
    return out;
  } finally { seen.delete(value); }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exactKeys = (o, keys) => {
  const ks = Object.keys(o);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
};
const isName = (v) => typeof v === 'string' && v.trim().length >= 1 && v.length <= 40 && !/^\d+(\.\d+)?$/.test(v.trim());
const inSet = (set, v) => typeof v === 'string' && set.includes(v);
const numIn = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function validateMonster(m, errors) {
  const tag = `monster:${typeof m?.id === 'string' ? m.id : '?'}`;
  if (!isObj(m) || !exactKeys(m, ['id', 'nameKo', 'tier', 'habitats', 'level', 'hp', 'atk', 'def', 'xp', 'silverMin', 'silverMax', 'parts', 'lod'])) {
    errors.push(`${tag}:shape`); return;
  }
  if (!inSet(MONSTER_IDS, m.id)) errors.push(`${tag}:unregistered-id`);
  if (!isName(m.nameKo)) errors.push(`${tag}:name`);
  if (!inSet(TIERS, m.tier)) { errors.push(`${tag}:tier`); return; }
  if (!Array.isArray(m.habitats) || m.habitats.length < 1 || m.habitats.length > 2 ||
      new Set(m.habitats).size !== m.habitats.length || !m.habitats.every((h) => inSet(DUNGEON_IDS, h))) {
    errors.push(`${tag}:habitats`);
  }
  if (!intIn(m.level, CAPS.level.min, CAPS.level.max)) errors.push(`${tag}:level`);
  if (!intIn(m.hp, 1, CAPS.hp[m.tier])) errors.push(`${tag}:hp`);
  if (!intIn(m.atk, 1, CAPS.atk[m.tier])) errors.push(`${tag}:atk`);
  if (!intIn(m.def, 0, CAPS.def)) errors.push(`${tag}:def`);
  if (!intIn(m.xp, 0, CAPS.xp[m.tier])) errors.push(`${tag}:xp`);
  if (!intIn(m.silverMin, 0, CAPS.silver[m.tier]) || !intIn(m.silverMax, 0, CAPS.silver[m.tier]) || m.silverMin > m.silverMax) {
    errors.push(`${tag}:silver`);
  }
  if (!Array.isArray(m.parts) || m.parts.length < 1 || m.parts.length > 8) errors.push(`${tag}:parts`);
  else {
    const seenParts = new Set(); const seenSockets = new Set();
    for (const p of m.parts) {
      if (!isObj(p) || !exactKeys(p, ['partId', 'socket', 'stdCode', 'smoothing']) ||
          !isName(p.partId) || !inSet(SOCKETS, p.socket) || !inSet(STD_CODES, p.stdCode) || !inSet(SMOOTHING_TAGS, p.smoothing)) {
        errors.push(`${tag}:part-shape`); continue;
      }
      if (seenParts.has(p.partId)) errors.push(`${tag}:part-dup`);
      if (seenSockets.has(p.socket)) errors.push(`${tag}:socket-dup`);
      seenParts.add(p.partId); seenSockets.add(p.socket);
    }
  }
  if (!isObj(m.lod) || !exactKeys(m.lod, ['desktop', 'mobile'])) errors.push(`${tag}:lod-shape`);
  else {
    for (const side of ['desktop', 'mobile']) {
      const v = m.lod[side];
      if (!isObj(v) || !exactKeys(v, ['tris', 'verts', 'meshes']) ||
          !intIn(v.tris, 1, CAPS.lod[side].tris) || !intIn(v.verts, 1, CAPS.lod[side].verts) || !intIn(v.meshes, 1, CAPS.lod[side].meshes)) {
        errors.push(`${tag}:lod-${side}`);
      }
    }
    const d = m.lod.desktop, mo = m.lod.mobile;
    if (isObj(d) && isObj(mo) && (mo.tris > d.tris || mo.verts > d.verts || mo.meshes > d.meshes)) {
      errors.push(`${tag}:mobile-gt-desktop`);
    }
  }
}

export function validateCatalog(input = DEFAULT_CATALOG) {
  let cat;
  try { cat = snap(input); } catch (e) { return { ok: false, errors: [`snapshot:${e.message}`] }; }
  const errors = [];
  if (!isObj(cat) || !exactKeys(cat, ['dungeons', 'stages', 'monsters', 'bossPhases'])) {
    return { ok: false, errors: ['catalog:shape'] };
  }
  // 필수 구성: 빈 팩·누락·여분 거부
  const checkSet = (arr, ids, label) => {
    if (!Array.isArray(arr) || arr.length !== ids.length) { errors.push(`${label}:count`); return; }
    const got = arr.map((x) => (isObj(x) ? x.id : null));
    if (new Set(got).size !== got.length) errors.push(`${label}:dup-id`);
    for (const id of ids) if (!got.includes(id)) errors.push(`${label}:missing:${id}`);
    for (const id of got) if (!ids.includes(id)) errors.push(`${label}:unregistered:${String(id)}`);
  };
  checkSet(cat.dungeons, DUNGEON_IDS, 'dungeons');
  checkSet(cat.stages, STAGE_IDS, 'stages');
  checkSet(cat.monsters, MONSTER_IDS, 'monsters');

  for (const d of Array.isArray(cat.dungeons) ? cat.dungeons : []) {
    if (!isObj(d) || !exactKeys(d, ['id', 'nameKo', 'act', 'stageIds']) || !isName(d.nameKo) || d.act !== ACT ||
        !Array.isArray(d.stageIds) || d.stageIds.length < 1 || !d.stageIds.every((s) => inSet(STAGE_IDS, s))) {
      errors.push(`dungeon:${String(d?.id)}:shape`);
    }
  }
  const monstersById = new Map();
  for (const m of Array.isArray(cat.monsters) ? cat.monsters : []) {
    validateMonster(m, errors);
    if (isObj(m) && typeof m.id === 'string') monstersById.set(m.id, m);
  }
  // 보스 단일성 + 페이즈
  const bosses = (Array.isArray(cat.monsters) ? cat.monsters : []).filter((m) => isObj(m) && m.tier === 'boss');
  if (bosses.length !== 1 || bosses[0]?.id !== MAIN_ACT2_BOSS_ID) errors.push('boss:not-single-main');
  if (!Array.isArray(cat.bossPhases) || cat.bossPhases.length !== 3 ||
      !cat.bossPhases.every((p, i) => isObj(p) && exactKeys(p, ['bossId', 'hpPct']) && p.bossId === MAIN_ACT2_BOSS_ID && p.hpPct === [70, 40, 15][i])) {
    errors.push('bossPhases:shape');
  }

  const stages = Array.isArray(cat.stages) ? cat.stages : [];
  const stageById = new Map(stages.filter(isObj).map((s) => [s.id, s]));
  const receipts = new Set();
  let bossStageCount = 0;
  for (const s of stages) {
    const tag = `stage:${typeof s?.id === 'string' ? s.id : '?'}`;
    if (!isObj(s) || !exactKeys(s, ['id', 'dungeonId', 'order', 'nameKo', 'minLevel', 'recLevel', 'packs', 'eliteId', 'bossId', 'reward', 'unlockAfter', 'clearRecord'])) {
      errors.push(`${tag}:shape`); continue;
    }
    if (!inSet(DUNGEON_IDS, s.dungeonId)) errors.push(`${tag}:dungeon`);
    if (!isName(s.nameKo)) errors.push(`${tag}:name`);
    if (!intIn(s.order, 1, 10)) errors.push(`${tag}:order`);
    if (!intIn(s.minLevel, CAPS.level.min, CAPS.level.max) || !intIn(s.recLevel, CAPS.level.min, CAPS.level.max) || s.minLevel > s.recLevel) {
      errors.push(`${tag}:level`);
    }
    if (s.clearRecord !== `stage_clear:${s.id}`) errors.push(`${tag}:clearRecord`);
    if (!isObj(s.reward) || !exactKeys(s.reward, ['silver', 'xp', 'receiptId']) ||
        !intIn(s.reward.silver, 0, CAPS.stageSilver) || !intIn(s.reward.xp, 0, CAPS.stageXp) ||
        s.reward.receiptId !== `ww4_stage_reward:${s.id}`) {
      errors.push(`${tag}:reward`);
    } else {
      if (receipts.has(s.reward.receiptId)) errors.push(`${tag}:receipt-dup`);
      receipts.add(s.reward.receiptId);
    }
    if (!Array.isArray(s.packs) || s.packs.length < 1 || s.packs.length > 6) errors.push(`${tag}:packs`);
    else {
      let total = 0; const seen = new Set();
      for (const pk of s.packs) {
        if (!isObj(pk) || !exactKeys(pk, ['monsterId', 'count']) || !intIn(pk.count, 1, CAPS.packCount)) {
          errors.push(`${tag}:pack-shape`); continue;
        }
        const mon = monstersById.get(pk.monsterId);
        if (!mon) { errors.push(`${tag}:pack-unregistered:${String(pk.monsterId)}`); continue; }
        if (mon.tier !== 'normal') errors.push(`${tag}:pack-not-normal:${pk.monsterId}`);
        if (Array.isArray(mon.habitats) && !mon.habitats.includes(s.dungeonId)) errors.push(`${tag}:pack-habitat:${pk.monsterId}`);
        if (seen.has(pk.monsterId)) errors.push(`${tag}:pack-dup`);
        seen.add(pk.monsterId); total += pk.count;
      }
      if (total > CAPS.stageMonsters) errors.push(`${tag}:too-many-monsters`);
    }
    const checkSlot = (id, tiers, label) => {
      if (id === null) return;
      const mon = monstersById.get(id);
      if (!mon || !tiers.includes(mon.tier)) { errors.push(`${tag}:${label}-invalid`); return; }
      if (Array.isArray(mon.habitats) && !mon.habitats.includes(s.dungeonId)) errors.push(`${tag}:${label}-habitat`);
    };
    checkSlot(s.eliteId, ['elite'], 'elite');
    checkSlot(s.bossId, ['miniboss', 'boss'], 'boss');
    if (s.bossId === MAIN_ACT2_BOSS_ID) {
      bossStageCount++;
      if (s.id !== 'hf4_archbishop_chapel') errors.push(`${tag}:main-boss-placement`);
    }
    if (s.unlockAfter !== null && !stageById.has(s.unlockAfter)) errors.push(`${tag}:unlockAfter-unregistered`);
    if (s.unlockAfter === s.id) errors.push(`${tag}:unlockAfter-self`);
  }
  if (bossStageCount !== 1) errors.push('stage:main-boss-count');

  // 던전별 순서·해금 체인·권장 레벨 단조, 던전 stageIds 대조
  for (const d of Array.isArray(cat.dungeons) ? cat.dungeons : []) {
    if (!isObj(d) || !Array.isArray(d.stageIds)) continue;
    const list = d.stageIds.map((id) => stageById.get(id));
    if (list.some((s) => !s || s.dungeonId !== d.id)) { errors.push(`dungeon:${d.id}:stage-mismatch`); continue; }
    list.forEach((s, i) => { if (s.order !== i + 1) errors.push(`dungeon:${d.id}:order-gap`); });
    for (let i = 1; i < list.length; i++) {
      if (list[i].unlockAfter !== list[i - 1].id) errors.push(`dungeon:${d.id}:unlock-chain`);
      if (list[i].recLevel < list[i - 1].recLevel) errors.push(`dungeon:${d.id}:recLevel-decrease`);
    }
  }
  // 막 전체 진행: 동굴 완료 후 요새 해금
  const hf1 = stageById.get('hf1_outer_wall');
  if (hf1 && hf1.unlockAfter !== 'cc3_mother_nest') errors.push('progression:fortress-gate');
  const cc1 = stageById.get('cc1_tide_mouth');
  if (cc1 && cc1.unlockAfter !== null) errors.push('progression:first-stage-locked');

  return { ok: errors.length === 0, errors };
}

export function getStage(stageId) {
  if (!inSet(STAGE_IDS, stageId)) return null;
  return STAGES.find((s) => s.id === stageId) ?? null;
}
export function getMonster(monsterId) {
  if (!inSet(MONSTER_IDS, monsterId)) return null;
  return MONSTERS.find((m) => m.id === monsterId) ?? null;
}
export function listStages(dungeonId) {
  if (!inSet(DUNGEON_IDS, dungeonId)) return null;
  return STAGES.filter((s) => s.dungeonId === dungeonId);
}

function snapInput(input) {
  try { return snap(input); } catch { return null; }
}
const idList = (v, ids) => Array.isArray(v) && v.every((x) => inSet(ids, x)) && new Set(v).size === v.length;

// 입장 계획: 위조 클리어 기록(미등록 ID)·선행 미완료·레벨 미달 거부
export function planEntry(input) {
  const inp = snapInput(input);
  if (!isObj(inp) || !exactKeys(inp, ['stageId', 'level', 'clearedStageIds'])) {
    return { ok: false, reasons: ['input:shape'] };
  }
  const stage = getStage(inp.stageId);
  if (!stage) return { ok: false, reasons: ['stage:unregistered'] };
  if (!intIn(inp.level, 1, 99)) return { ok: false, reasons: ['level:invalid'] };
  if (!idList(inp.clearedStageIds, STAGE_IDS)) return { ok: false, reasons: ['cleared:forged-or-dup'] };
  const reasons = [];
  if (inp.level < stage.minLevel) reasons.push('level:below-min');
  if (stage.unlockAfter !== null && !inp.clearedStageIds.includes(stage.unlockAfter)) {
    reasons.push(`locked:requires:${stage.unlockAfter}`);
  }
  // 건너뛰기 위조: 선행 체인의 모든 이전 스테이지가 클리어돼 있어야 함
  let cur = stage;
  while (cur.unlockAfter !== null) {
    if (!inp.clearedStageIds.includes(cur.unlockAfter)) reasons.push(`locked:chain:${cur.unlockAfter}`);
    cur = getStage(cur.unlockAfter);
    if (!cur) break;
  }
  const uniq = [...new Set(reasons)];
  return uniq.length
    ? { ok: false, reasons: uniq }
    : { ok: true, stageId: stage.id, dungeonId: stage.dungeonId, recLevel: stage.recLevel, underRecommended: inp.level < stage.recLevel };
}

// 클리어 보상 계획: 영수증 1회 지급, 재접속/재시도 중복 차단, 위조 기록 거부
export function planClearReward(input) {
  const inp = snapInput(input);
  if (!isObj(inp) || !exactKeys(inp, ['stageId', 'clearRecord', 'claimedReceiptIds'])) {
    return { ok: false, pay: null, reasons: ['input:shape'] };
  }
  const stage = getStage(inp.stageId);
  if (!stage) return { ok: false, pay: null, reasons: ['stage:unregistered'] };
  if (inp.clearRecord !== stage.clearRecord) return { ok: false, pay: null, reasons: ['clearRecord:forged'] };
  if (!Array.isArray(inp.claimedReceiptIds) ||
      !inp.claimedReceiptIds.every((r) => typeof r === 'string' && STAGE_IDS.some((id) => r === `ww4_stage_reward:${id}`)) ||
      new Set(inp.claimedReceiptIds).size !== inp.claimedReceiptIds.length) {
    return { ok: false, pay: null, reasons: ['claimed:forged-or-dup'] };
  }
  if (inp.claimedReceiptIds.includes(stage.reward.receiptId)) {
    return { ok: true, pay: null, alreadyClaimed: true, receiptId: stage.reward.receiptId };
  }
  return {
    ok: true,
    alreadyClaimed: false,
    pay: { silver: stage.reward.silver, xp: stage.reward.xp },
    receiptId: stage.reward.receiptId,
    idempotencyKey: stage.reward.receiptId,
    atomicSaveWith: ['claimedReceiptIds', 'clearedStageIds'],
  };
}
