// 심연 던전 상태 스키마 — 의존 없는 순수 모듈(state.rpg.dungeon).
// 구세이브(state.rpg.dungeon 없음)에도 기본값으로 안전하게 동작한다.
export const DUNGEON_SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']);
export const SLOT_LABEL = Object.freeze({
  weapon: '무기', helmet: '투구', armor: '갑옷', gloves: '장갑', ring: '반지', boots: '부츠',
});

export const MATERIAL_IDS = Object.freeze(['herb', 'crystal', 'bone_dust', 'iron_scrap', 'salt_shard', 'ember', 'abyss_essence']);
export const GEM_IDS = Object.freeze(['ruby', 'sapphire', 'emerald', 'topaz', 'amethyst', 'diamond']);

export function createDungeonState() {
  return {
    version: 1,
    equipped: { weapon: null, helmet: null, armor: null, gloves: null, ring: null, boots: null }, // uid
    inventory: [],          // [{ uid, itemId, lv?, ...muse(전설 접사/소켓) }] — 던전에서 주운 장비 인스턴스(최대 24칸)
    stones: 0,              // 강화석(분해 재료 · 장비 강화 소모)
    seq: 0,                 // 아이템 uid 시퀀스
    materials: { herb: 0, crystal: 0, bone_dust: 0, iron_scrap: 0, salt_shard: 0, ember: 0, abyss_essence: 0 }, // 연금술·대장간 재료(뮤즈 alchemy_craft)
    gems: { ruby: 0, sapphire: 0, emerald: 0, topaz: 0, amethyst: 0, diamond: 0 }, // 보석 인벤토리(뮤즈 items_legendary)
    gemTxSeq: 0,            // 보석 트랜잭션 id 시퀀스(makeGemTxId)
    processedGemTxIds: [],  // 처리한 보석 요청 id 원장(중복 장착/추출 차단)
    eventSeq: 0,            // 월드 이벤트 id 시퀀스(makeEventId)
    claimedEventIds: [],    // 수령 완료 월드 이벤트 id 원장(settleWorldEventReward)
    activeShrines: [],      // 활성 성소 효과 [{ shrineId, remainingTurns }] (world_events)
    bloodMoorFirstClearRewarded: false, // 피의 황야 첫 정화 일반 장비 수령 기록
    enhanceTries: 0,        // 장비 강화 시도 누적(기록용)
    elixirGuard: false,     // 수호 영약(다음 원정 방어 +15 · elixir_guard 제작)
    forgeBonus: { atk: 0, def: 0 }, // 대장간 제작 영구 보너스(숫돌·갑옷 보강재)
    bestFloor: 0,           // 도달 최고 층
    runs: 0,                // 입장 횟수
    clears: 0,              // 아즈고라스 처치 횟수
    kills: 0,               // 누적 처치
    bossKills: 0,
    // 2026-12-20 밸런스 개편 — 층별 정화 횟수(스토리 동료 지연 합류 조건) · 최초 보스 처치 전설 보장 사용 여부
    floorClears: { 1: 0, 2: 0, 3: 0 },
    bossFirstKillLegendary: false,
    legendary: 0,           // 획득한 전설 수
    salvaged: 0,            // 분해 횟수
    merc: { roster: [], active: [] }, // 용병 길드 — 영입한 일반 용병 / 동행(아셀 제외 최대 2명 = 원정대 3인)
    comp: { joined: { kaela: false, sera: false, valen: false }, active: [], xp: { kaela: { xp: 0 }, sera: { xp: 0 }, valen: { xp: 0 } }, affinity: { kaela: 0, sera: 0, valen: 0 } },
    story: { seen: [], choices: {}, unseen: [] }, // 연대기 — 해금한 서사/선택
    elixir: false,          // 전투 영약(다음 던전 시작 시 공격력 +15%)
    activeRun: null,        // 진행 중인 던전 원정(휘발성 — 귀환 시 비운다)
    // 핫픽스(Dot #185 리뷰 1) — 승리 확정 정산을 마친 원정 id 원장(멱등 키 · 최근 50개).
    settledVictoryRunIds: [],
    // 핫픽스(Dot #185 재검수 1) — 이어하기 복구가 일부 실패했을 때 남은 미수령 드롭을 원정(runId)별로 나눠
    //   재시도 가능하게 보존하는 영수증 목록. d1 은 원정마다 다시 시작하므로 대기·지급·직접 수령 대조는 모두
    //   runId + dropId 로 묶는다.
    //   [{ runId, drops: [normalizeDrop...], grantedKeys: ['runId::dropId'...], createdAtTurn }]
    //   미정산 상태이므로 건수 상한 없음(Dot #185 3차 리뷰) — 완료 이력(settledVictoryRunIds)만 상한 유지.
    pendingLootReceipts: [],
    // 핫픽스(Dot #185 재검수 2) — 승리 정산(settleBossVictory) 자체가 예외로 롤백됐을 때 재시도용으로 보존하는
    //   미정산 승리 영수증(원정별 1개). elapsedSec 은 전투가 실제로 기록한 양수 초만, 없으면 null(추정 금지).
    //   [{ runId, run: 원정 스냅샷, elapsedSec: number|null, createdAtTurn }]
    //   미정산 상태이므로 건수 상한 없음(Dot #185 3차 리뷰).
    pendingVictoryReceipts: [],
  };
}

/** 바닥에 떨어진 전리품 1개 정규화(원정 pendingDrops · pendingLootReceipt 공용). */
export function normalizeDrop(d) {
  const drop = {
    id: String(d.id), killId: String(d.killId || ''), enemyType: String(d.enemyType || 'skeleton_warrior'),
    silver: Math.max(0, Math.floor(Number(d.silver) || 0)), stones: Math.max(0, Math.floor(Number(d.stones) || 0)),
    itemId: d.itemId || null, grade: d.grade || null, floor: Math.floor(Number(d.floor) || 1),
  };
  // 뮤즈 전설 아이템(등급5·접사·세트·소켓) — 고유 uid(드롭 id)는 지급·장착·분해의 열쇠
  if (d.legend && typeof d.legend === 'object' && typeof d.legend.uid === 'string') drop.legend = d.legend;
  if (typeof d.gemId === 'string' && GEM_IDS.includes(d.gemId)) drop.gemId = d.gemId;
  return drop;
}

/** 핫픽스(Dot #185 재검수 1) — 원정별 드롭 지급 키(runId::dropId). d1 이 원정마다 다시 시작해도 충돌하지 않는다. */
export function lootGrantKey(runId, dropId) {
  return String(runId == null ? '' : runId) + '::' + String(dropId == null ? '' : dropId);
}

/** 이어하기 미수령 드롭 영수증 1건 정규화 — 남은 드롭이 없으면 null(소거).
 *  구세이브의 단일 pendingLootReceipt 와 grantedIds(dropId 만) 도 runId::dropId 키로 이관한다. */
export function normalizeLootReceipt(r) {
  if (!r || typeof r !== 'object') return null;
  const drops = Array.isArray(r.drops) ? r.drops.filter((d) => d && typeof d.id === 'string').map(normalizeDrop) : [];
  if (drops.length === 0) return null;
  const runId = typeof r.runId === 'string' ? r.runId : (r.runId != null ? String(r.runId) : '');
  const rawKeys = Array.isArray(r.grantedKeys)
    ? r.grantedKeys.map(String)
    : (Array.isArray(r.grantedIds) ? r.grantedIds.map((id) => lootGrantKey(runId, id)) : []);
  return {
    runId,
    drops,
    grantedKeys: [...new Set(rawKeys)].slice(-160),
    createdAtTurn: Math.max(0, Math.floor(Number(r.createdAtTurn) || 0)),
  };
}

/** 원정(runId)별 영수증 병합 — 같은 원정의 영수증만 합치고, 서로 다른 원정의 같은 dropId(d1 등)는 그대로 분리한다. */
export function mergeLootReceipts(list) {
  const byRun = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    const r = normalizeLootReceipt(raw);
    if (!r) continue;
    const cur = byRun.get(r.runId);
    if (!cur) { byRun.set(r.runId, r); continue; }
    const ids = new Set(cur.drops.map((d) => String(d.id)));
    for (const d of r.drops) { if (!ids.has(String(d.id))) { cur.drops.push(d); ids.add(String(d.id)); } }
    cur.grantedKeys = [...new Set([...cur.grantedKeys, ...r.grantedKeys])].slice(-160);
    if (!cur.createdAtTurn) cur.createdAtTurn = r.createdAtTurn;
  }
  // Dot #185 3차 리뷰 — 미정산 영수증은 오래된 순서로 버리지 않는다(저장→재로드 21건 경계에서도 첫 원정까지 보존).
  return [...byRun.values()];
}

/** 핫픽스(Dot #185 재검수 2) — 미정산 승리 재시도 영수증 정규화(원정별 1개 · 없으면 null). */
export function normalizeVictoryReceipt(r) {
  if (!r || typeof r !== 'object') return null;
  const runId = typeof r.runId === 'string' && r.runId ? r.runId : (r.run && r.run.id != null ? String(r.run.id) : '');
  if (!runId) return null;
  const rawRun = r.run && typeof r.run === 'object' ? r.run : { id: runId };
  const run = normalizeRun({ ...rawRun, id: runId, victory: false, defeated: false, pendingDrops: [] });
  if (!run) return null;
  const elapsedSec = typeof r.elapsedSec === 'number' && Number.isFinite(r.elapsedSec) && r.elapsedSec > 0 ? r.elapsedSec : null;
  return {
    runId,
    run,
    elapsedSec,
    createdAtTurn: Math.max(0, Math.floor(Number(r.createdAtTurn) || 0)),
  };
}

export function createRun({ id, origin = 'city', returnPhase = 'HUB', questInstanceId = null, eventId = null, startedTurn = 0 } = {}) {
  return {
    id: String(id || 'run'),
    origin,
    returnPhase,
    questInstanceId: questInstanceId == null ? null : String(questInstanceId),
    eventId: eventId == null ? null : String(eventId),
    startedTurn: Number(startedTurn) || 0,
    floor: 1,
    killed: 0,
    kills: {},
    killedIds: [],
    pendingDrops: [],       // [{ id, killId, enemyType, silver, stones, itemId, grade, floor }]
    dropSeq: 0,
    floorCleared: false,
    bossDefeated: false,
    victory: false,
    defeated: false,
    loot: { silver: 0, stones: 0, items: 0, legendary: 0 },
    field: null,            // Batch 5 — 야외 사냥 필드(0 피의 황야 · 1 저주받은 숲 · 2 지옥 성채 황무지), null이면 일반 층
    riftStage: null,        // 심연 균열 단계(아즈고라스 처치 후 해금, 1~20) — null이면 일반 던전
    riftCleared: false,     // 이번 원정에서 해당 균열 단계를 정화(보상 정산)했는지
    // Batch 3(블록 11 시즌 시련) — 전투가 직접 기록하는 영수증 지표(피격·물약·경과 초)
    hitsTaken: 0,
    potionsUsed: 0,
    elapsedSec: 0,
  };
}

export function normalizeRun(r) {
  if (!r || typeof r !== 'object') return null;
  const base = createRun({ id: r.id, origin: r.origin, returnPhase: r.returnPhase, questInstanceId: r.questInstanceId, eventId: r.eventId, startedTurn: r.startedTurn });
  const out = { ...base, ...r };
  // 0 = 거점 마을(village), 1~3 = 심연 층
  out.floor = Number.isFinite(Number(r.floor)) ? Math.min(3, Math.max(0, Math.floor(Number(r.floor)))) : 1;
  out.killed = Math.max(0, Math.floor(Number(r.killed) || 0));
  out.kills = r.kills && typeof r.kills === 'object' ? { ...r.kills } : {};
  out.killedIds = Array.isArray(r.killedIds) ? r.killedIds.map(String) : [];
  out.pendingDrops = Array.isArray(r.pendingDrops) ? r.pendingDrops.filter((d) => d && typeof d.id === 'string').map(normalizeDrop) : [];
  out.dropSeq = Math.max(0, Math.floor(Number(r.dropSeq) || 0));
  out.loot = { silver: 0, stones: 0, items: 0, legendary: 0, ...(r.loot || {}) };
  out.floorCleared = r.floorCleared === true;
  out.bossDefeated = r.bossDefeated === true;
  out.victory = r.victory === true;
  out.defeated = r.defeated === true;
  out.riftStage = Number.isInteger(Number(r.riftStage)) && Number(r.riftStage) >= 1 && Number(r.riftStage) <= 20 ? Number(r.riftStage) : null;
  // Batch 5 — 야외 사냥 필드(0 피의 황야 · 1 저주받은 숲 · 2 지옥 성채 황무지). 없으면 null(일반 층).
  out.field = (r.field === 0 || r.field === 1 || r.field === 2 || (Number.isInteger(Number(r.field)) && Number(r.field) >= 0 && Number(r.field) <= 2 && r.field !== null && r.field !== '')) ? Math.floor(Number(r.field)) : null;
  out.riftCleared = r.riftCleared === true;
  // Batch 3 시즌 시련 — 전투 직접 기록 지표(구세이브 안전 기본값 0)
  out.hitsTaken = Math.max(0, Math.floor(Number(r.hitsTaken) || 0));
  out.potionsUsed = Math.max(0, Math.floor(Number(r.potionsUsed) || 0));
  // 검증된 양수 전투 타이머만 보존한다(비숫자·0 이하·비유한 값은 0 = 기록 없음).
  out.elapsedSec = typeof r.elapsedSec === 'number' && Number.isFinite(r.elapsedSec) && r.elapsedSec > 0 ? r.elapsedSec : 0;
  // Batch 5 — 보스 정산 모달용 획득 전리품 요약(구세이브 안전 빈 배열)
  // 핫픽스 — 바닥에서 먼저 주운 전리품·보석·장비 uid 도 보존해 BOSS SLAIN 목록 누락을 막는다.
  out.victoryDrops = Array.isArray(r.victoryDrops) ? r.victoryDrops.filter((d) => d && typeof d === 'object').slice(-40).map((d) => ({
    dropId: d.dropId ? String(d.dropId) : null,
    itemId: d.itemId || null, grade: d.grade || null,
    silver: Math.max(0, Math.floor(Number(d.silver) || 0)), stones: Math.max(0, Math.floor(Number(d.stones) || 0)),
    gemId: typeof d.gemId === 'string' && GEM_IDS.includes(d.gemId) ? d.gemId : null,
    uid: d.uid ? String(d.uid) : null,
    legend: d.legend && typeof d.legend === 'object' ? { name: String(d.legend.name || '전설 장비'), rarity: String(d.legend.rarity || 'legendary') } : null,
  })) : [];
  return out;
}

export function normalizeDungeon(d) {
  const base = createDungeonState();
  if (!d || typeof d !== 'object') return base;
  const out = { ...base, ...d };
  out.version = 1;
  out.bloodMoorFirstClearRewarded = d.bloodMoorFirstClearRewarded === true;
  out.equipped = { ...base.equipped };
  for (const slot of DUNGEON_SLOTS) {
    out.equipped[slot] = d.equipped && typeof d.equipped[slot] === 'string' ? d.equipped[slot] : null;
  }
  out.inventory = Array.isArray(d.inventory)
    ? d.inventory.filter((it) => it && typeof it.uid === 'string' && typeof it.itemId === 'string').map((it) => {
      const base = { uid: it.uid, itemId: it.itemId };
      // 강화 레벨(0~10)
      if (Number.isFinite(Number(it.lv)) && Number(it.lv) > 0) base.lv = Math.min(10, Math.floor(Number(it.lv)));
      // Batch 2 #78 poe 오브 크래프팅 결과(일반/희귀 장비 인스턴스의 속성) — 구세이브(없음)와 안전 공존
      if (it.orbs && typeof it.orbs === 'object' && typeof it.orbs.rarity === 'string') {
        base.orbs = {
          rarity: it.orbs.rarity,
          mods: Array.isArray(it.orbs.mods) ? it.orbs.mods.filter((m) => m && typeof m.id === 'string' && typeof m.stat === 'string').map((m) => ({ id: m.id, stat: m.stat, value: Number.isFinite(Number(m.value)) ? Number(m.value) : 0 })) : [],
        };
      }
      // Batch 3(블록 15 룬·인챈트) — 룬 소켓(최대 2)·인챈트 레벨·룬워드. 구세이브(없음)와 안전 공존
      if (Number.isFinite(Number(it.socketCount)) || Array.isArray(it.runes) || Number.isFinite(Number(it.enchantLevel))) {
        const sc = Number.isFinite(Number(it.socketCount)) ? Math.max(0, Math.min(2, Math.floor(Number(it.socketCount)))) : 2;
        if (sc > 0) base.socketCount = sc;
        if (Array.isArray(it.runes)) base.runes = it.runes.filter((id) => typeof id === 'string' && id).slice(0, 2);
        if (typeof it.runewordId === 'string' && it.runewordId) base.runewordId = it.runewordId;
        if (Number.isFinite(Number(it.enchantLevel)) && Number(it.enchantLevel) > 0) base.enchantLevel = Math.min(10, Math.floor(Number(it.enchantLevel)));
      }
      // Batch 6 — 순서형 룬워드 소켓(#128)·초보 장비 표시(#novice) 보존
      if (Array.isArray(it.b6Socketed) && it.b6Socketed.length) base.b6Socketed = it.b6Socketed.filter((x) => typeof x === 'string' && x).slice(0, 4);
      if (it.b6RuneWord && typeof it.b6RuneWord === 'object' && typeof it.b6RuneWord.id === 'string') base.b6RuneWord = { ...it.b6RuneWord };
      if (it.novice) { base.novice = String(it.novice); base.noviceName = typeof it.noviceName === 'string' ? it.noviceName : ''; }
      // 뮤즈 items_legendary 인스턴스(등급5·접사·세트·소켓) — 구세이브(없음)와 안전 공존
      if (it.rarity && typeof it.rarity === 'string' && it.base && typeof it.base === 'object') {
        base.rarity = it.rarity;
        base.level = Math.max(1, Math.floor(Number(it.level) || 1));
        base.setId = it.setId || null;
        base.base = { ...it.base };
        base.affixes = Array.isArray(it.affixes) ? it.affixes.map((a) => ({ ...a })) : [];
        base.sockets = Array.isArray(it.sockets) ? it.sockets.map((g) => (typeof g === 'string' && g ? g : null)) : [];
        base.contentKey = typeof it.contentKey === 'string' ? it.contentKey : '';
        base.name = typeof it.name === 'string' ? it.name : '';
      }
      return base;
    })
    : [];
  for (const k of ['stones', 'seq', 'bestFloor', 'runs', 'clears', 'kills', 'bossKills', 'legendary', 'salvaged', 'gemTxSeq', 'eventSeq', 'enhanceTries']) {
    out[k] = Math.max(0, Math.floor(Number(out[k]) || 0));
  }
  const mm = d.materials && typeof d.materials === 'object' ? d.materials : {};
  const fcs = d.floorClears && typeof d.floorClears === 'object' ? d.floorClears : {};
  out.floorClears = { 1: Math.max(0, Math.floor(Number(fcs[1]) || 0)), 2: Math.max(0, Math.floor(Number(fcs[2]) || 0)), 3: Math.max(0, Math.floor(Number(fcs[3]) || 0)) };
  // Dot #199 리뷰 1 — 구세이브 이관: "세이브 최초 아즈고라스 처치 1회만 전설 보장" 기준.
  // 플래그가 없는 구세이브라도 3층 보스 처치 흔적(처치 횟수·보스 처치 수·3층 정화·엔딩 비트·보스 격파 원정)이 있으면
  // 이미 최초 보장을 받은 것으로 보고 true 로 이관한다(업데이트 후 첫 재도전에 전설을 한 번 더 확정 지급하지 않는다).
  // 새 스키마의 명시적 false(신규 세이브·구세이브 미처치)는 그대로 false 를 유지한다.
  const legacyStory = d.story && typeof d.story === 'object' ? d.story : {};
  const legacyBossDefeated = out.clears > 0 || out.bossKills > 0 || out.floorClears[3] > 0
    || (Array.isArray(legacyStory.seen) && legacyStory.seen.includes('ending_cleanse'))
    || (Array.isArray(legacyStory.unseen) && legacyStory.unseen.includes('ending_cleanse'))
    || !!(d.activeRun && typeof d.activeRun === 'object' && d.activeRun.bossDefeated === true);
  out.bossFirstKillLegendary = d.bossFirstKillLegendary === true || (d.bossFirstKillLegendary !== false && legacyBossDefeated);
  out.materials = {};
  for (const id of MATERIAL_IDS) out.materials[id] = Math.max(0, Math.floor(Number(mm[id]) || 0));
  const gg = d.gems && typeof d.gems === 'object' ? d.gems : {};
  out.gems = {};
  for (const id of GEM_IDS) out.gems[id] = Math.max(0, Math.floor(Number(gg[id]) || 0));
  out.processedGemTxIds = Array.isArray(d.processedGemTxIds) ? d.processedGemTxIds.map(String) : [];
  out.claimedEventIds = Array.isArray(d.claimedEventIds) ? d.claimedEventIds.map(String) : [];
  out.activeRun = normalizeRun(d.activeRun);
  // 핫픽스(Dot #185 리뷰 1·2 · 재검수 1·2) — 승리 정산 멱등 원장 · 원정별 미수령 드롭 영수증 · 미정산 승리 영수증(구세이브 안전 기본값)
  out.settledVictoryRunIds = Array.isArray(d.settledVictoryRunIds) ? [...new Set(d.settledVictoryRunIds.map(String))].slice(-50) : [];
  // 구세이브 단일 pendingLootReceipt 도 pendingLootReceipts 목록으로 이관한다(저장 호환).
  const rawLootReceipts = Array.isArray(d.pendingLootReceipts) ? [...d.pendingLootReceipts] : [];
  if (d.pendingLootReceipt) rawLootReceipts.push(d.pendingLootReceipt);
  out.pendingLootReceipts = mergeLootReceipts(rawLootReceipts);
  delete out.pendingLootReceipt;
  out.pendingVictoryReceipts = [];
  if (Array.isArray(d.pendingVictoryReceipts)) {
    const seenVictory = new Set();
    for (const vr of d.pendingVictoryReceipts) {
      const n = normalizeVictoryReceipt(vr);
      if (!n || seenVictory.has(n.runId)) continue;
      seenVictory.add(n.runId);
      out.pendingVictoryReceipts.push(n);
    }
    // Dot #185 3차 리뷰 — 미정산 승리 영수증도 상한으로 자르지 않는다(전부 보존).
  }
  const m = d.merc && typeof d.merc === 'object' ? d.merc : {};
  out.merc = {
    roster: Array.isArray(m.roster) ? [...new Set(m.roster.map(String))] : [],
    active: Array.isArray(m.active) ? [...new Set(m.active.map(String))].slice(0, 2) : [],
  };
  out.elixir = d.elixir === true;
  out.elixirGuard = d.elixirGuard === true;
  const fb = d.forgeBonus && typeof d.forgeBonus === 'object' ? d.forgeBonus : {};
  out.forgeBonus = { atk: Math.max(0, Math.floor(Number(fb.atk) || 0)), def: Math.max(0, Math.floor(Number(fb.def) || 0)) };
  out.activeShrines = Array.isArray(d.activeShrines)
    ? d.activeShrines.filter((e) => e && typeof e.shrineId === 'string').map((e) => ({ shrineId: e.shrineId, remainingTurns: Math.max(0, Math.floor(Number(e.remainingTurns) || 0)) })).filter((e) => e.remainingTurns > 0)
    : [];
  const c = d.comp && typeof d.comp === 'object' ? d.comp : {};
  out.comp = {
    joined: { kaela: !!(c.joined && c.joined.kaela), sera: !!(c.joined && c.joined.sera), valen: !!(c.joined && c.joined.valen) },
    active: Array.isArray(c.active) ? [...new Set(c.active.map(String))] : [],
    xp: { kaela: { xp: 0 }, sera: { xp: 0 }, valen: { xp: 0 } },
    affinity: { kaela: 0, sera: 0, valen: 0 },
  };
  for (const id of ['kaela', 'sera', 'valen']) {
    if (c.xp && c.xp[id]) out.comp.xp[id] = { xp: Math.max(0, Math.floor(Number(c.xp[id].xp) || 0)) };
    if (c.affinity && typeof c.affinity[id] === 'number') out.comp.affinity[id] = Math.max(0, Math.min(100, Math.floor(c.affinity[id])));
  }
  const st = d.story && typeof d.story === 'object' ? d.story : {};
  out.story = {
    seen: Array.isArray(st.seen) ? [...new Set(st.seen.map(String))] : [],
    choices: st.choices && typeof st.choices === 'object' ? { ...st.choices } : {},
    unseen: Array.isArray(st.unseen) ? [...new Set(st.unseen.map(String))] : [],
  };
  return out;
}
