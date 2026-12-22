// ZZ6: 2막 심해 유적·해적선 던전 스테이지 & 정예/보스 팩 (독립 데이터 모듈)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·밸런스·실기기 미검증.
// 오염 입력은 descriptor 스냅샷으로 fail-closed 처리한다(getter 미실행).

export const VERIFICATION_LEVELS = Object.freeze({
  module: 'module-tested',
  integration: 'unverified',
  device: 'unverified',
});

export const ACT2_BOSS_ID = 'fallen_archbishop';
export const BOSS_DEFEAT_RECORD = 'boss_defeat:fallen_archbishop';
export const RECEIPT_PREFIX = 'act2_pirate:';

export const ZONES = Object.freeze(['abyss_ruins', 'pirate_ship']);
export const GRADES = Object.freeze(['normal', 'elite', 'miniboss', 'boss']);

// 모바일 예산 상한 (테스트 가설). mobile <= desktop 전축 강제.
export const BUDGET = Object.freeze({
  vertsMobileMax: 9000,
  meshesMobileMax: 12,
  trisMobileMax: 14000,
});

const KO_NAME = /^[가-힣][가-힣 ]{0,19}$/;
const ID_RE = /^[a-z][a-z0-9_]{1,40}$/;

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

// descriptor 전용 스냅샷: accessor(getter/setter)가 하나라도 있으면 null (호출하지 않음)
function snap(obj, keys) {
  if (!isPlainObject(obj)) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (!d) { out[k] = undefined; continue; }
    if ('get' in d || 'set' in d) return null;
    out[k] = d.value;
  }
  return out;
}

// 배열 스냅샷: sparse(hole)·accessor 원소 거부
function snapArray(arr, maxLen) {
  if (!Array.isArray(arr)) return null;
  const lenDesc = Object.getOwnPropertyDescriptor(arr, 'length');
  if (!lenDesc || 'get' in lenDesc) return null;
  const len = lenDesc.value;
  if (!Number.isInteger(len) || len < 0 || len > maxLen) return null;
  const out = [];
  for (let i = 0; i < len; i++) {
    const d = Object.getOwnPropertyDescriptor(arr, String(i));
    if (!d || 'get' in d || 'set' in d) return null;
    out.push(d.value);
  }
  return out;
}

function isBoundedInt(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}

const MONSTER_KEYS = ['id', 'nameKo', 'grade', 'habitat', 'level', 'hp', 'atk',
  'vertsDesktop', 'vertsMobile', 'meshesDesktop', 'meshesMobile',
  'trisDesktop', 'trisMobile', 'phases'];

export function validateMonster(raw) {
  const m = snap(raw, MONSTER_KEYS);
  if (!m) return { ok: false, reason: 'snapshot' };
  if (typeof m.id !== 'string' || !ID_RE.test(m.id)) return { ok: false, reason: 'id' };
  if (typeof m.nameKo !== 'string' || !KO_NAME.test(m.nameKo)) return { ok: false, reason: 'nameKo' };
  if (!GRADES.includes(m.grade)) return { ok: false, reason: 'grade' };
  if (!ZONES.includes(m.habitat)) return { ok: false, reason: 'habitat' };
  if (!isBoundedInt(m.level, 1, 60)) return { ok: false, reason: 'level' };
  if (!isBoundedInt(m.hp, 1, 1000000)) return { ok: false, reason: 'hp' };
  if (!isBoundedInt(m.atk, 1, 100000)) return { ok: false, reason: 'atk' };
  for (const axis of ['verts', 'meshes', 'tris']) {
    const d = m[axis + 'Desktop'];
    const mo = m[axis + 'Mobile'];
    if (!isBoundedInt(d, 1, 1000000) || !isBoundedInt(mo, 1, 1000000)) {
      return { ok: false, reason: axis };
    }
    if (mo > d) return { ok: false, reason: axis + ':mobile>desktop' };
  }
  if (m.vertsMobile > BUDGET.vertsMobileMax) return { ok: false, reason: 'vertsMobile:cap' };
  if (m.meshesMobile > BUDGET.meshesMobileMax) return { ok: false, reason: 'meshesMobile:cap' };
  if (m.trisMobile > BUDGET.trisMobileMax) return { ok: false, reason: 'trisMobile:cap' };
  // 보스만 페이즈 보유, HP% 내림차순·(0,100) 범위
  if (m.grade === 'boss') {
    if (m.id !== ACT2_BOSS_ID) return { ok: false, reason: 'boss:id' };
    const phases = snapArray(m.phases, 6);
    if (!phases || phases.length < 2) return { ok: false, reason: 'phases' };
    let prev = 100;
    for (const p of phases) {
      if (!isBoundedInt(p, 1, 99) || p >= prev) return { ok: false, reason: 'phases:order' };
      prev = p;
    }
  } else if (m.phases !== undefined) {
    return { ok: false, reason: 'phases:nonboss' };
  }
  return { ok: true, monster: m };
}

const STAGE_KEYS = ['id', 'nameKo', 'zone', 'order', 'recommendedLevel', 'pack', 'rewardSilver', 'rewardExp'];
const PACK_KEYS = ['monsterId', 'count'];

export function validateStage(raw, monstersById) {
  const s = snap(raw, STAGE_KEYS);
  if (!s) return { ok: false, reason: 'snapshot' };
  if (typeof s.id !== 'string' || !ID_RE.test(s.id)) return { ok: false, reason: 'id' };
  if (typeof s.nameKo !== 'string' || !KO_NAME.test(s.nameKo)) return { ok: false, reason: 'nameKo' };
  if (!ZONES.includes(s.zone)) return { ok: false, reason: 'zone' };
  if (!isBoundedInt(s.order, 1, 20)) return { ok: false, reason: 'order' };
  if (!isBoundedInt(s.recommendedLevel, 1, 60)) return { ok: false, reason: 'recommendedLevel' };
  if (!isBoundedInt(s.rewardSilver, 0, 100000)) return { ok: false, reason: 'rewardSilver' };
  if (!isBoundedInt(s.rewardExp, 0, 1000000)) return { ok: false, reason: 'rewardExp' };
  const pack = snapArray(s.pack, 8);
  if (!pack || pack.length === 0) return { ok: false, reason: 'pack:empty' };
  const seen = new Set();
  let bossCount = 0;
  for (const entry of pack) {
    const e = snap(entry, PACK_KEYS);
    if (!e) return { ok: false, reason: 'pack:snapshot' };
    if (typeof e.monsterId !== 'string' || seen.has(e.monsterId)) return { ok: false, reason: 'pack:dup' };
    seen.add(e.monsterId);
    if (!isBoundedInt(e.count, 1, 12)) return { ok: false, reason: 'pack:count' };
    if (monstersById) {
      const mon = monstersById.get(e.monsterId);
      if (!mon) return { ok: false, reason: 'pack:unregistered' };
      if (mon.habitat !== s.zone) return { ok: false, reason: 'pack:habitat' };
      if (mon.grade === 'boss') {
        bossCount += e.count;
        if (e.count !== 1) return { ok: false, reason: 'pack:bossCount' };
      }
      if ((mon.grade === 'miniboss' || mon.grade === 'elite') && e.count > 3) {
        return { ok: false, reason: 'pack:eliteCount' };
      }
    }
  }
  return { ok: true, stage: s, bossCount };
}

// --- 카탈로그 (숫자는 테스트 가설) ---
function mon(id, nameKo, grade, habitat, level, hp, atk, vd, vm, md, mm, td, tm, phases) {
  const m = { id, nameKo, grade, habitat, level, hp, atk,
    vertsDesktop: vd, vertsMobile: vm, meshesDesktop: md, meshesMobile: mm,
    trisDesktop: td, trisMobile: tm };
  if (phases) m.phases = phases;
  return Object.freeze(m);
}

export const MONSTERS = Object.freeze([
  // 심해 유적
  mon('drowned_acolyte', '익사한 복사', 'normal', 'abyss_ruins', 18, 420, 34, 5200, 2600, 8, 5, 9800, 4900),
  mon('coral_golem', '산호 골렘', 'normal', 'abyss_ruins', 19, 780, 30, 8600, 4300, 11, 7, 15000, 7500),
  mon('abyss_eel', '심연 장어', 'normal', 'abyss_ruins', 20, 380, 46, 4600, 2300, 6, 4, 8200, 4100),
  mon('tide_wraith', '조류 망령', 'elite', 'abyss_ruins', 21, 1150, 58, 6400, 3200, 10, 6, 11800, 5900),
  mon('sunken_guardian', '침몰한 수호자', 'miniboss', 'abyss_ruins', 22, 2600, 72, 12000, 6000, 16, 9, 22000, 11000),
  // 해적선
  mon('deck_rat_pirate', '갑판 쥐 해적', 'normal', 'pirate_ship', 20, 400, 38, 4800, 2400, 7, 5, 8800, 4400),
  mon('powder_monkey', '화약 원숭이', 'normal', 'pirate_ship', 21, 340, 52, 4400, 2200, 6, 4, 7900, 3950),
  mon('cutlass_brute', '커틀러스 거한', 'normal', 'pirate_ship', 22, 860, 55, 7800, 3900, 10, 6, 14100, 7050),
  mon('storm_caller', '폭풍을 부르는 자', 'elite', 'pirate_ship', 23, 980, 78, 6800, 3400, 11, 7, 12400, 6200),
  mon('grapple_warden', '갈고리 간수', 'elite', 'pirate_ship', 24, 1420, 70, 8200, 4100, 12, 8, 14900, 7450),
  mon('pirate_captain_rusk', '해적 선장 러스크', 'miniboss', 'pirate_ship', 25, 3200, 92, 11000, 5500, 15, 9, 20100, 10050),
  mon(ACT2_BOSS_ID, '타락한 대주교', 'boss', 'pirate_ship', 27, 6800, 118, 15000, 7500, 20, 12, 27600, 13800, [70, 40, 15]),
]);

function stage(id, nameKo, zone, order, recommendedLevel, pack, rewardSilver, rewardExp) {
  return Object.freeze({ id, nameKo, zone, order, recommendedLevel,
    pack: Object.freeze(pack.map(([monsterId, count]) => Object.freeze({ monsterId, count }))),
    rewardSilver, rewardExp });
}

// 심해 유적 3 → 게이트(해적선 승선) → 해적선 4. 권장 레벨 단조 증가.
export const STAGES = Object.freeze([
  stage('s1_sunken_corridor', '침몰한 회랑', 'abyss_ruins', 1, 18,
    [['drowned_acolyte', 4], ['coral_golem', 2]], 120, 900),
  stage('s2_coral_crypt', '산호 묘실', 'abyss_ruins', 2, 20,
    [['abyss_eel', 4], ['coral_golem', 3], ['tide_wraith', 1]], 180, 1400),
  stage('s3_abyss_altar', '심연의 제단', 'abyss_ruins', 3, 22,
    [['drowned_acolyte', 3], ['tide_wraith', 2], ['sunken_guardian', 1]], 300, 2200),
  stage('s4_pirate_deck', '해적선 갑판', 'pirate_ship', 4, 21,
    [['deck_rat_pirate', 5], ['powder_monkey', 3]], 220, 1800),
  stage('s5_powder_hold', '화약고', 'pirate_ship', 5, 23,
    [['powder_monkey', 4], ['cutlass_brute', 3], ['storm_caller', 1]], 320, 2600),
  stage('s6_captain_cabin', '선장실', 'pirate_ship', 6, 25,
    [['cutlass_brute', 3], ['grapple_warden', 2], ['pirate_captain_rusk', 1]], 500, 3800),
  stage('s7_storm_mast', '폭풍의 돛대', 'pirate_ship', 7, 27,
    [['storm_caller', 2], ['grapple_warden', 1], [ACT2_BOSS_ID, 1]], 900, 6500),
]);

export const GATE_AFTER_ORDER = 3; // s3 클리어 후 해적선 승선 게이트

export function validateCatalog(monsters = MONSTERS, stages = STAGES) {
  const mArr = snapArray(monsters, 64);
  const sArr = snapArray(stages, 32);
  if (!mArr || !sArr) return { ok: false, reason: 'snapshot' };
  const byId = new Map();
  const counts = { normal: 0, elite: 0, miniboss: 0, boss: 0 };
  for (const raw of mArr) {
    const v = validateMonster(raw);
    if (!v.ok) return { ok: false, reason: 'monster:' + v.reason };
    if (byId.has(v.monster.id)) return { ok: false, reason: 'monster:dup' };
    byId.set(v.monster.id, v.monster);
    counts[v.monster.grade]++;
  }
  if (counts.boss !== 1) return { ok: false, reason: 'boss:count' };
  if (counts.miniboss < 1 || counts.elite < 1 || counts.normal < 1) {
    return { ok: false, reason: 'grade:coverage' };
  }
  const stageIds = new Set();
  let prevOrder = 0;
  let prevLevel = 0;
  let bossStages = 0;
  for (const raw of sArr) {
    const v = validateStage(raw, byId);
    if (!v.ok) return { ok: false, reason: 'stage:' + v.reason };
    const s = v.stage;
    if (stageIds.has(s.id)) return { ok: false, reason: 'stage:dup' };
    stageIds.add(s.id);
    if (s.order !== prevOrder + 1) return { ok: false, reason: 'stage:order' };
    // 게이트 직후(s4)는 구역 전환이라 권장 레벨 1 하락까지만 허용, 그 외 단조
    const gateDrop = s.order === GATE_AFTER_ORDER + 1 ? 1 : 0;
    if (s.recommendedLevel < prevLevel - gateDrop) return { ok: false, reason: 'stage:level' };
    if (s.order <= GATE_AFTER_ORDER && s.zone !== 'abyss_ruins') return { ok: false, reason: 'stage:zoneOrder' };
    if (s.order > GATE_AFTER_ORDER && s.zone !== 'pirate_ship') return { ok: false, reason: 'stage:zoneOrder' };
    if (v.bossCount > 0) {
      bossStages++;
      if (s.order !== sArr.length) return { ok: false, reason: 'boss:notFinal' };
    }
    prevOrder = s.order;
    prevLevel = s.recommendedLevel;
  }
  if (bossStages !== 1) return { ok: false, reason: 'boss:stageCount' };
  return { ok: true, monsters: mArr.length, stages: sArr.length, counts };
}

export function listMonsters() { return MONSTERS.slice(); }
export function listStages() { return STAGES.slice(); }
export function getMonster(id) {
  if (typeof id !== 'string') return null;
  return MONSTERS.find((m) => m.id === id) || null;
}
export function getStage(id) {
  if (typeof id !== 'string') return null;
  return STAGES.find((s) => s.id === id) || null;
}

// 클리어 기록이 선형 접두사인지 검증. 위조(건너뛴 완료)는 거부.
function checkClearedPrefix(clearedStageIds) {
  const arr = snapArray(clearedStageIds, 32);
  if (!arr) return null;
  if (arr.length > STAGES.length) return null;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] !== STAGES[i].id) return null;
  }
  return arr;
}

export function planEntry(raw) {
  const input = snap(raw, ['stageId', 'clearedStageIds', 'level']);
  if (!input) return { ok: false, reason: 'snapshot' };
  const target = getStage(input.stageId);
  if (!target) return { ok: false, reason: 'stage:unregistered' };
  const cleared = checkClearedPrefix(input.clearedStageIds);
  if (!cleared) return { ok: false, reason: 'cleared:forged' };
  if (!isBoundedInt(input.level, 1, 60)) return { ok: false, reason: 'level' };
  // 다음 스테이지까지만 입장 가능 (클리어한 스테이지 재입장 허용)
  if (target.order > cleared.length + 1) return { ok: false, reason: 'locked' };
  const gate = target.order === GATE_AFTER_ORDER + 1 && cleared.length === GATE_AFTER_ORDER;
  return {
    ok: true,
    stageId: target.id,
    zone: target.zone,
    gateCrossing: gate,
    recommendedLevel: target.recommendedLevel,
    underLevel: input.level < target.recommendedLevel,
    pack: target.pack.map((e) => ({ monsterId: e.monsterId, count: e.count })),
  };
}

// 보상 지급 계획: 클리어 기록(접두사, 해당 스테이지 포함) + 영수증 1회.
// claimedReceiptIds에 다른 유형 영수증(공통 장부)이 섞여 있어도 위조로 오판하지 않고
// 이 모듈 접두사 영수증만 대조한다. 보상+영수증은 원자 저장 규격.
export function planClearReward(raw) {
  const input = snap(raw, ['stageId', 'runId', 'clearedStageIds', 'claimedReceiptIds']);
  if (!input) return { ok: false, reason: 'snapshot' };
  const target = getStage(input.stageId);
  if (!target) return { ok: false, reason: 'stage:unregistered' };
  if (typeof input.runId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(input.runId)) {
    return { ok: false, reason: 'runId' };
  }
  const cleared = checkClearedPrefix(input.clearedStageIds);
  if (!cleared) return { ok: false, reason: 'cleared:forged' };
  if (!cleared.includes(target.id)) return { ok: false, reason: 'cleared:missing' };
  const claimed = snapArray(input.claimedReceiptIds, 4096);
  if (!claimed) return { ok: false, reason: 'claimed:snapshot' };
  for (const r of claimed) {
    if (typeof r !== 'string') return { ok: false, reason: 'claimed:type' };
  }
  const receiptId = RECEIPT_PREFIX + target.id + ':' + input.runId;
  if (claimed.includes(receiptId)) {
    return { ok: true, duplicate: true, silver: 0, exp: 0, receiptId };
  }
  const isBoss = target.order === STAGES.length;
  return {
    ok: true,
    duplicate: false,
    silver: target.rewardSilver,
    exp: target.rewardExp,
    receiptId,
    atomicSave: true,
    bossDefeatRecord: isBoss ? BOSS_DEFEAT_RECORD : null,
  };
}
