// 심연 던전 상태 스키마 — 의존 없는 순수 모듈(state.rpg.dungeon).
// 구세이브(state.rpg.dungeon 없음)에도 기본값으로 안전하게 동작한다.
export const DUNGEON_SLOTS = Object.freeze(['weapon', 'helmet', 'armor', 'gloves', 'ring', 'boots']);
export const SLOT_LABEL = Object.freeze({
  weapon: '무기', helmet: '투구', armor: '갑옷', gloves: '장갑', ring: '반지', boots: '부츠',
});

export function createDungeonState() {
  return {
    version: 1,
    equipped: { weapon: null, helmet: null, armor: null, gloves: null, ring: null, boots: null }, // uid
    inventory: [],          // [{ uid, itemId }] — 던전에서 주운 장비 인스턴스
    stones: 0,              // 강화석(분해 재료)
    seq: 0,                 // 아이템 uid 시퀀스
    bestFloor: 0,           // 도달 최고 층
    runs: 0,                // 입장 횟수
    clears: 0,              // 아즈고라스 처치 횟수
    kills: 0,               // 누적 처치
    bossKills: 0,
    legendary: 0,           // 획득한 전설 수
    salvaged: 0,            // 분해 횟수
    merc: { roster: [], active: [] }, // 용병 길드 — 영입한 일반 용병 / 동행(합계 최대 2명 추가 = 파티 5인)
    comp: { joined: { kaela: false, sera: false, valen: false }, active: [], xp: { kaela: { xp: 0 }, sera: { xp: 0 }, valen: { xp: 0 } }, affinity: { kaela: 0, sera: 0, valen: 0 } },
    story: { seen: [], choices: {}, unseen: [] }, // 연대기 — 해금한 서사/선택
    elixir: false,          // 전투 영약(다음 던전 시작 시 공격력 +15%)
    activeRun: null,        // 진행 중인 던전 원정(휘발성 — 귀환 시 비운다)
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
  out.pendingDrops = Array.isArray(r.pendingDrops) ? r.pendingDrops.filter((d) => d && typeof d.id === 'string').map((d) => ({
    id: String(d.id), killId: String(d.killId || ''), enemyType: String(d.enemyType || 'skeleton_warrior'),
    silver: Math.max(0, Math.floor(Number(d.silver) || 0)), stones: Math.max(0, Math.floor(Number(d.stones) || 0)),
    itemId: d.itemId || null, grade: d.grade || null, floor: Math.floor(Number(d.floor) || 1),
  })) : [];
  out.dropSeq = Math.max(0, Math.floor(Number(r.dropSeq) || 0));
  out.loot = { silver: 0, stones: 0, items: 0, legendary: 0, ...(r.loot || {}) };
  out.floorCleared = r.floorCleared === true;
  out.bossDefeated = r.bossDefeated === true;
  out.victory = r.victory === true;
  out.defeated = r.defeated === true;
  return out;
}

export function normalizeDungeon(d) {
  const base = createDungeonState();
  if (!d || typeof d !== 'object') return base;
  const out = { ...base, ...d };
  out.version = 1;
  out.equipped = { ...base.equipped };
  for (const slot of DUNGEON_SLOTS) {
    out.equipped[slot] = d.equipped && typeof d.equipped[slot] === 'string' ? d.equipped[slot] : null;
  }
  out.inventory = Array.isArray(d.inventory)
    ? d.inventory.filter((it) => it && typeof it.uid === 'string' && typeof it.itemId === 'string').map((it) => ({ uid: it.uid, itemId: it.itemId }))
    : [];
  for (const k of ['stones', 'seq', 'bestFloor', 'runs', 'clears', 'kills', 'bossKills', 'legendary', 'salvaged']) {
    out[k] = Math.max(0, Math.floor(Number(out[k]) || 0));
  }
  out.activeRun = normalizeRun(d.activeRun);
  const m = d.merc && typeof d.merc === 'object' ? d.merc : {};
  out.merc = {
    roster: Array.isArray(m.roster) ? [...new Set(m.roster.map(String))] : [],
    active: Array.isArray(m.active) ? [...new Set(m.active.map(String))].slice(0, 2) : [],
  };
  out.elixir = d.elixir === true;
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
