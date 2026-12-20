// YY2 — 3막 빙하 동굴·서리 요새 던전 스테이지 & 정예/보스 팩 (순수 데이터/계획 모듈)
// 기존 파일 무수정 신규 모듈. DOM/Math.random 없음. 오염 입력 fail-closed.
// 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 검증 전이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  integration: 'unverified',
  render: 'unverified',
  device: 'unverified',
});

export const ACT = 3;
export const MAIN_ACT3_BOSS_ID = 'abyss_avatar'; // 본편 BOSS_KITS act3 단일 ID
export const HABITATS = Object.freeze(['glacier_cave', 'frost_fortress']);
export const RANKS = Object.freeze(['normal', 'elite', 'miniboss', 'boss']);
export const BOSS_PHASE_PCTS = Object.freeze([70, 40, 15]);

const RANK_ORDER = { normal: 0, elite: 1, miniboss: 2, boss: 3 };
const HABITAT_SET = new Set(HABITATS);
const RANK_SET = new Set(RANKS);

export const LIMITS = Object.freeze({
  maxHp: 500000, maxAtk: 20000, maxDef: 10000, maxSpeedMps: 12,
  maxSilver: 5000, maxXp: 20000, maxLevel: 60, minLevel: 1,
  maxPackSize: 6, maxMobileTris: 60000, maxMobileVerts: 45000, maxMobileMeshes: 24,
});

// 몬스터 12종: 일반 6 · 정예 3 · 미니보스 2 · 보스 1(abyss_avatar)
export const MONSTERS = Object.freeze([
  { id: 'frost_wolf', nameKo: '서리 늑대', rank: 'normal', habitat: 'glacier_cave', hp: 4200, atk: 310, def: 90, speedMps: 5.2, lod: { desktop: { tris: 9000, verts: 7000, meshes: 6 }, mobile: { tris: 4500, verts: 3500, meshes: 4 } } },
  { id: 'ice_goblin', nameKo: '얼음 고블린', rank: 'normal', habitat: 'glacier_cave', hp: 3400, atk: 360, def: 70, speedMps: 4.6, lod: { desktop: { tris: 8000, verts: 6200, meshes: 6 }, mobile: { tris: 4000, verts: 3100, meshes: 4 } } },
  { id: 'snow_wraith', nameKo: '눈보라 망령', rank: 'normal', habitat: 'glacier_cave', hp: 3900, atk: 420, def: 60, speedMps: 4.1, lod: { desktop: { tris: 10000, verts: 7600, meshes: 7 }, mobile: { tris: 5000, verts: 3800, meshes: 5 } } },
  { id: 'frost_archer', nameKo: '서리 궁수', rank: 'normal', habitat: 'frost_fortress', hp: 4600, atk: 480, def: 110, speedMps: 3.8, lod: { desktop: { tris: 11000, verts: 8400, meshes: 8 }, mobile: { tris: 5500, verts: 4200, meshes: 5 } } },
  { id: 'ice_golem_shard', nameKo: '얼음 골렘 파편', rank: 'normal', habitat: 'frost_fortress', hp: 7200, atk: 390, def: 260, speedMps: 2.4, lod: { desktop: { tris: 13000, verts: 9800, meshes: 8 }, mobile: { tris: 6500, verts: 4900, meshes: 5 } } },
  { id: 'blizzard_imp', nameKo: '눈보라 임프', rank: 'normal', habitat: 'frost_fortress', hp: 4100, atk: 520, def: 80, speedMps: 5.6, lod: { desktop: { tris: 8500, verts: 6500, meshes: 6 }, mobile: { tris: 4200, verts: 3200, meshes: 4 } } },
  { id: 'glacier_brute', nameKo: '빙하 거한', rank: 'elite', habitat: 'glacier_cave', hp: 18500, atk: 760, def: 240, speedMps: 3.1, lod: { desktop: { tris: 20000, verts: 15000, meshes: 10 }, mobile: { tris: 10000, verts: 7500, meshes: 7 } } },
  { id: 'frost_knight', nameKo: '서리 기사', rank: 'elite', habitat: 'frost_fortress', hp: 21000, atk: 840, def: 330, speedMps: 3.6, lod: { desktop: { tris: 22000, verts: 16500, meshes: 11 }, mobile: { tris: 11000, verts: 8200, meshes: 7 } } },
  { id: 'rime_shaman', nameKo: '성에 주술사', rank: 'elite', habitat: 'frost_fortress', hp: 16800, atk: 980, def: 190, speedMps: 3.4, lod: { desktop: { tris: 19000, verts: 14200, meshes: 10 }, mobile: { tris: 9500, verts: 7100, meshes: 7 } } },
  { id: 'cave_warden', nameKo: '빙하 동굴 파수꾼', rank: 'miniboss', habitat: 'glacier_cave', hp: 46000, atk: 1180, def: 420, speedMps: 3.0, lod: { desktop: { tris: 30000, verts: 22500, meshes: 13 }, mobile: { tris: 15000, verts: 11200, meshes: 9 } } },
  { id: 'fortress_captain', nameKo: '서리 요새 대장', rank: 'miniboss', habitat: 'frost_fortress', hp: 54000, atk: 1320, def: 510, speedMps: 3.3, lod: { desktop: { tris: 32000, verts: 24000, meshes: 14 }, mobile: { tris: 16000, verts: 12000, meshes: 9 } } },
  { id: MAIN_ACT3_BOSS_ID, nameKo: '심연의 화신', rank: 'boss', habitat: 'frost_fortress', hp: 165000, atk: 1850, def: 680, speedMps: 3.2, phasePcts: [70, 40, 15], lod: { desktop: { tris: 48000, verts: 36000, meshes: 18 }, mobile: { tris: 24000, verts: 18000, meshes: 12 } } },
].map((m) => Object.freeze({ ...m, lod: Object.freeze({ desktop: Object.freeze({ ...m.lod.desktop }), mobile: Object.freeze({ ...m.lod.mobile }) }) })));

// 스테이지 7: 빙하 동굴 3 → (게이트) → 서리 요새 4. 순차 해금, 권장 레벨 단조 비감소.
export const STAGES = Object.freeze([
  { id: 'cave_1_mouth', nameKo: '빙하 동굴 입구', habitat: 'glacier_cave', order: 1, recommendedLevel: 32, packs: [{ monsterId: 'frost_wolf', count: 3 }, { monsterId: 'ice_goblin', count: 2 }], eliteId: null, bossId: null, clearReward: { silver: 420, xp: 1800 } },
  { id: 'cave_2_depths', nameKo: '빙하 동굴 심층', habitat: 'glacier_cave', order: 2, recommendedLevel: 34, packs: [{ monsterId: 'snow_wraith', count: 3 }, { monsterId: 'frost_wolf', count: 2 }], eliteId: 'glacier_brute', bossId: null, clearReward: { silver: 560, xp: 2400 } },
  { id: 'cave_3_warden', nameKo: '파수꾼의 얼음문', habitat: 'glacier_cave', order: 3, recommendedLevel: 36, packs: [{ monsterId: 'ice_goblin', count: 3 }, { monsterId: 'snow_wraith', count: 2 }], eliteId: null, bossId: 'cave_warden', clearReward: { silver: 900, xp: 3800 } },
  { id: 'fortress_1_gate', nameKo: '서리 요새 성문', habitat: 'frost_fortress', order: 4, recommendedLevel: 38, packs: [{ monsterId: 'frost_archer', count: 3 }, { monsterId: 'blizzard_imp', count: 2 }], eliteId: 'frost_knight', bossId: null, clearReward: { silver: 780, xp: 3300 } },
  { id: 'fortress_2_rampart', nameKo: '서리 요새 성벽', habitat: 'frost_fortress', order: 5, recommendedLevel: 40, packs: [{ monsterId: 'ice_golem_shard', count: 2 }, { monsterId: 'frost_archer', count: 3 }], eliteId: 'rime_shaman', bossId: null, clearReward: { silver: 950, xp: 4100 } },
  { id: 'fortress_3_captain', nameKo: '대장의 서리 홀', habitat: 'frost_fortress', order: 6, recommendedLevel: 42, packs: [{ monsterId: 'blizzard_imp', count: 3 }, { monsterId: 'ice_golem_shard', count: 2 }], eliteId: null, bossId: 'fortress_captain', clearReward: { silver: 1400, xp: 5800 } },
  { id: 'fortress_4_throne', nameKo: '심연의 서리 옥좌', habitat: 'frost_fortress', order: 7, recommendedLevel: 45, packs: [{ monsterId: 'frost_archer', count: 2 }, { monsterId: 'blizzard_imp', count: 2 }], eliteId: 'frost_knight', bossId: MAIN_ACT3_BOSS_ID, clearReward: { silver: 2600, xp: 11000 } },
].map((s) => Object.freeze({ ...s, packs: Object.freeze(s.packs.map((p) => Object.freeze({ ...p }))), clearReward: Object.freeze({ ...s.clearReward }) })));

export const CATALOG = Object.freeze({ act: ACT, monsters: MONSTERS, stages: STAGES });

// --- descriptor 스냅샷: getter를 실행하지 않고 값만 읽는다 (오염 입력 fail-closed) ---
function snapshot(value, depth = 0) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 8) throw new Error('too-deep');
  if (Array.isArray(value)) {
    const out = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d) throw new Error('sparse');
      if (!('value' in d)) throw new Error('accessor');
      out[i] = snapshot(d.value, depth + 1);
    }
    return out;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new Error('not-plain');
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) throw new Error('accessor');
    out[key] = snapshot(d.value, depth + 1);
  }
  return out;
}
function trySnapshot(value) {
  try { return { ok: true, value: snapshot(value) }; } catch { return { ok: false, value: null }; }
}
const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]*$/.test(v);
const isKo = (v) => typeof v === 'string' && v.length >= 2 && v.length <= 30 && /[가-힣]/.test(v) && !/[A-Za-z]/.test(v);
const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const exactKeys = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};

function validateMonster(m, errors) {
  const base = ['id', 'nameKo', 'rank', 'habitat', 'hp', 'atk', 'def', 'speedMps', 'lod'];
  const keys = m && m.rank === 'boss' ? [...base, 'phasePcts'] : base;
  if (!m || typeof m !== 'object' || Array.isArray(m) || !exactKeys(m, keys)) { errors.push('monster:keys'); return; }
  if (!isId(m.id)) errors.push(`monster:id:${String(m.id)}`);
  if (!isKo(m.nameKo)) errors.push(`monster:nameKo:${m.id}`);
  if (!RANK_SET.has(m.rank)) errors.push(`monster:rank:${m.id}`);
  if (!HABITAT_SET.has(m.habitat)) errors.push(`monster:habitat:${m.id}`);
  if (!isInt(m.hp, 1, LIMITS.maxHp)) errors.push(`monster:hp:${m.id}`);
  if (!isInt(m.atk, 1, LIMITS.maxAtk)) errors.push(`monster:atk:${m.id}`);
  if (!isInt(m.def, 0, LIMITS.maxDef)) errors.push(`monster:def:${m.id}`);
  if (!isNum(m.speedMps, 0.1, LIMITS.maxSpeedMps)) errors.push(`monster:speed:${m.id}`);
  const lod = m.lod;
  if (!lod || !exactKeys(lod, ['desktop', 'mobile'])) { errors.push(`monster:lod:${m.id}`); return; }
  for (const tier of ['desktop', 'mobile']) {
    const t = lod[tier];
    if (!t || !exactKeys(t, ['tris', 'verts', 'meshes'])
      || !isInt(t.tris, 1, 500000) || !isInt(t.verts, 1, 500000) || !isInt(t.meshes, 1, 200)) {
      errors.push(`monster:lod-${tier}:${m.id}`);
    }
  }
  if (errors.length) return;
  for (const axis of ['tris', 'verts', 'meshes']) {
    if (lod.mobile[axis] > lod.desktop[axis]) errors.push(`monster:mobile>desktop-${axis}:${m.id}`);
  }
  if (lod.mobile.tris > LIMITS.maxMobileTris || lod.mobile.verts > LIMITS.maxMobileVerts
    || lod.mobile.meshes > LIMITS.maxMobileMeshes) errors.push(`monster:mobile-cap:${m.id}`);
  if (m.rank === 'boss') {
    if (m.id !== MAIN_ACT3_BOSS_ID) errors.push('boss:id-not-main-act3');
    if (!Array.isArray(m.phasePcts) || m.phasePcts.length !== 3
      || m.phasePcts.some((p, i) => p !== BOSS_PHASE_PCTS[i])) errors.push('boss:phasePcts');
  }
}

function validateStage(s, byId, errors) {
  const keys = ['id', 'nameKo', 'habitat', 'order', 'recommendedLevel', 'packs', 'eliteId', 'bossId', 'clearReward'];
  if (!s || typeof s !== 'object' || Array.isArray(s) || !exactKeys(s, keys)) { errors.push('stage:keys'); return; }
  if (!isId(s.id)) errors.push(`stage:id:${String(s.id)}`);
  if (!isKo(s.nameKo)) errors.push(`stage:nameKo:${s.id}`);
  if (!HABITAT_SET.has(s.habitat)) errors.push(`stage:habitat:${s.id}`);
  if (!isInt(s.order, 1, 20)) errors.push(`stage:order:${s.id}`);
  if (!isInt(s.recommendedLevel, LIMITS.minLevel, LIMITS.maxLevel)) errors.push(`stage:level:${s.id}`);
  if (!Array.isArray(s.packs) || s.packs.length < 1 || s.packs.length > 4) errors.push(`stage:packs:${s.id}`);
  else {
    const seen = new Set();
    for (const p of s.packs) {
      if (!p || !exactKeys(p, ['monsterId', 'count']) || !isId(p.monsterId)
        || !isInt(p.count, 1, LIMITS.maxPackSize)) { errors.push(`stage:pack:${s.id}`); continue; }
      if (seen.has(p.monsterId)) errors.push(`stage:pack-dup:${s.id}`);
      seen.add(p.monsterId);
      const mon = byId.get(p.monsterId);
      if (!mon) errors.push(`stage:pack-unregistered:${s.id}:${p.monsterId}`);
      else {
        if (mon.rank !== 'normal') errors.push(`stage:pack-not-normal:${s.id}:${p.monsterId}`);
        if (mon.habitat !== s.habitat) errors.push(`stage:pack-habitat:${s.id}:${p.monsterId}`);
      }
    }
  }
  for (const [field, ranks] of [['eliteId', ['elite']], ['bossId', ['miniboss', 'boss']]]) {
    const v = s[field];
    if (v === null) continue;
    if (!isId(v)) { errors.push(`stage:${field}:${s.id}`); continue; }
    const mon = byId.get(v);
    if (!mon) errors.push(`stage:${field}-unregistered:${s.id}`);
    else {
      if (!ranks.includes(mon.rank)) errors.push(`stage:${field}-rank:${s.id}`);
      if (mon.habitat !== s.habitat) errors.push(`stage:${field}-habitat:${s.id}`);
    }
  }
  const r = s.clearReward;
  if (!r || !exactKeys(r, ['silver', 'xp']) || !isInt(r.silver, 0, LIMITS.maxSilver)
    || !isInt(r.xp, 0, LIMITS.maxXp)) errors.push(`stage:reward:${s.id}`);
}

export function validateCatalog(catalog = CATALOG) {
  const snap = trySnapshot(catalog);
  if (!snap.ok) return { ok: false, errors: ['catalog:accessor-or-sparse'] };
  const c = snap.value;
  const errors = [];
  if (!c || typeof c !== 'object' || Array.isArray(c) || !exactKeys(c, ['act', 'monsters', 'stages'])) {
    return { ok: false, errors: ['catalog:keys'] };
  }
  if (c.act !== ACT) errors.push('catalog:act');
  if (!Array.isArray(c.monsters) || c.monsters.length !== 12) errors.push('catalog:monster-count');
  if (!Array.isArray(c.stages) || c.stages.length !== 7) errors.push('catalog:stage-count');
  if (errors.length) return { ok: false, errors };

  const byId = new Map();
  const rankCounts = { normal: 0, elite: 0, miniboss: 0, boss: 0 };
  for (const m of c.monsters) {
    validateMonster(m, errors);
    if (m && isId(m.id)) {
      if (byId.has(m.id)) errors.push(`monster:dup:${m.id}`);
      byId.set(m.id, m);
      if (RANK_SET.has(m.rank)) rankCounts[m.rank]++;
    }
  }
  if (rankCounts.normal !== 6 || rankCounts.elite !== 3 || rankCounts.miniboss !== 2 || rankCounts.boss !== 1) {
    errors.push('catalog:rank-composition');
  }
  // 등급 서열: 정예/미니보스/보스 HP 하한이 일반 최대보다 커야 한다
  const hpOf = (rank) => c.monsters.filter((m) => m.rank === rank).map((m) => m.hp);
  if (Math.min(...hpOf('elite')) <= Math.max(...hpOf('normal'))) errors.push('catalog:elite-hp-order');
  if (Math.min(...hpOf('miniboss')) <= Math.max(...hpOf('elite'))) errors.push('catalog:miniboss-hp-order');
  if (Math.min(...hpOf('boss')) <= Math.max(...hpOf('miniboss'))) errors.push('catalog:boss-hp-order');

  const stageIds = new Set();
  const sorted = [...c.stages].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0));
  sorted.forEach((s, i) => {
    validateStage(s, byId, errors);
    if (s && isId(s.id)) {
      if (stageIds.has(s.id)) errors.push(`stage:dup:${s.id}`);
      stageIds.add(s.id);
    }
    if (s && s.order !== i + 1) errors.push('stage:order-sequence');
    // 동굴(1~3) 완료 후 요새(4~7) 게이트
    if (s && i < 3 && s.habitat !== 'glacier_cave') errors.push('stage:cave-first');
    if (s && i >= 3 && s.habitat !== 'frost_fortress') errors.push('stage:fortress-after-cave');
    if (i > 0 && s && sorted[i - 1] && s.recommendedLevel < sorted[i - 1].recommendedLevel) {
      errors.push('stage:level-monotonic');
    }
  });
  const last = sorted[sorted.length - 1];
  if (!last || last.bossId !== MAIN_ACT3_BOSS_ID) errors.push('stage:final-boss');
  const bossStages = c.stages.filter((s) => s && s.bossId === MAIN_ACT3_BOSS_ID);
  if (bossStages.length !== 1) errors.push('stage:boss-single-stage');
  return { ok: errors.length === 0, errors };
}

export function getMonster(id) {
  if (!isId(id)) return null;
  return MONSTERS.find((m) => m.id === id) ?? null;
}
export function getStage(id) {
  if (!isId(id)) return null;
  return STAGES.find((s) => s.id === id) ?? null;
}
export function listStages() { return [...STAGES].sort((a, b) => a.order - b.order); }

// 입장 계획: 순차 해금 — 이전 스테이지 클리어 기록이 접두사(prefix)여야 한다. 위조 기록 거부.
export function planEntry(input) {
  const snap = trySnapshot(input);
  if (!snap.ok) return { ok: false, errors: ['input:accessor-or-sparse'] };
  const v = snap.value;
  if (!v || typeof v !== 'object' || Array.isArray(v) || !exactKeys(v, ['stageId', 'clearedStageIds', 'level'])) {
    return { ok: false, errors: ['input:keys'] };
  }
  const errors = [];
  const stage = getStage(v.stageId);
  if (!stage) errors.push('stage:unregistered');
  if (!isInt(v.level, LIMITS.minLevel, LIMITS.maxLevel)) errors.push('level:range');
  if (!Array.isArray(v.clearedStageIds)) errors.push('cleared:not-array');
  if (errors.length) return { ok: false, errors };
  const ordered = listStages();
  const cleared = v.clearedStageIds;
  if (cleared.length > ordered.length) return { ok: false, errors: ['cleared:too-many'] };
  for (let i = 0; i < cleared.length; i++) {
    if (cleared[i] !== ordered[i].id) return { ok: false, errors: ['cleared:not-prefix'] };
  }
  if (stage.order > cleared.length + 1) return { ok: false, errors: ['stage:locked'] };
  const alreadyCleared = cleared.includes(stage.id);
  return {
    ok: true,
    stageId: stage.id,
    habitat: stage.habitat,
    recommendedLevel: stage.recommendedLevel,
    levelGap: v.level - stage.recommendedLevel,
    alreadyCleared,
    bossId: stage.bossId,
    eliteId: stage.eliteId,
    packTotal: stage.packs.reduce((n, p) => n + p.count, 0),
  };
}

// 클리어 보상 계획: 영수증 1회 지급, 중복/재접속 시 0. 보상+영수증 원자 저장 규격 명시.
export function planClearReward(input) {
  const snap = trySnapshot(input);
  if (!snap.ok) return { ok: false, errors: ['input:accessor-or-sparse'] };
  const v = snap.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)
    || !exactKeys(v, ['stageId', 'clearedStageIds', 'claimedReceiptIds'])) {
    return { ok: false, errors: ['input:keys'] };
  }
  const stage = getStage(v.stageId);
  if (!stage) return { ok: false, errors: ['stage:unregistered'] };
  if (!Array.isArray(v.clearedStageIds) || !Array.isArray(v.claimedReceiptIds)) {
    return { ok: false, errors: ['input:not-array'] };
  }
  const ordered = listStages();
  for (let i = 0; i < v.clearedStageIds.length; i++) {
    if (v.clearedStageIds[i] !== ordered[i]?.id) return { ok: false, errors: ['cleared:not-prefix'] };
  }
  if (!v.clearedStageIds.includes(stage.id)) return { ok: false, errors: ['stage:not-cleared'] };
  const receiptId = `act3_snow_clear:${stage.id}`;
  // claimedReceiptIds는 타 시스템(보스 처치·퀘스트 등)과 공유하는 영수증 장부다.
  // 이 모듈 네임스페이스(act3_snow_clear:) 영수증만 검증하고, 타 영수증은
  // forged로 오판하지 않고 무시한다. 단, 비문자열/빈 문자열은 장부 오염으로 거부.
  const ownReceipts = [];
  for (const r of v.claimedReceiptIds) {
    if (typeof r !== 'string' || r.length === 0) {
      return { ok: false, errors: ['receipt:forged'] };
    }
    if (!r.startsWith('act3_snow_clear:')) continue; // 타 시스템 영수증
    if (!/^act3_snow_clear:[a-z][a-z0-9_]*$/.test(r)) {
      return { ok: false, errors: ['receipt:forged'] };
    }
    if (!getStage(r.slice('act3_snow_clear:'.length))) return { ok: false, errors: ['receipt:unregistered-stage'] };
    ownReceipts.push(r);
  }
  if (new Set(ownReceipts).size !== ownReceipts.length) {
    return { ok: false, errors: ['receipt:duplicate'] };
  }
  if (v.claimedReceiptIds.includes(receiptId)) {
    return { ok: true, stageId: stage.id, receiptId, silver: 0, xp: 0, alreadyClaimed: true };
  }
  return {
    ok: true,
    stageId: stage.id,
    receiptId,
    silver: stage.clearReward.silver,
    xp: stage.clearReward.xp,
    alreadyClaimed: false,
    idempotencyKey: receiptId,
    atomicSaveWith: ['claimedReceiptIds', 'clearedStageIds', 'silver', 'xp'],
  };
}
