// OO3 — 2막 신규 거점(항구 요새) NPC·상점·퀘스트 데이터 초안 (순수 모듈)
// 아르덴 성 마을 다음 지역으로 연결될 2막 거점의 구역 배치·NPC 4인·
// 특산 상점·연계 퀘스트 데이터 정의. DOM/Math.random 없음.
// 수치는 테스트 가설이며 로드/렌더/판정/밸런스 검증이 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition', LOAD: 'load', RENDER: 'render', JUDGMENT: 'judgment',
});
export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false, renderVerified: false, judgmentVerified: false,
  balanceVerified: false, numbersAreTestHypotheses: true,
});

const F = (o) => Object.freeze(o);
const FA = (a) => Object.freeze(a.map((x) => (x && typeof x === 'object' ? F(x) : x)));

export const HARBOR = F({
  id: 'act2_harbor', act: 2,
  nameKo: '소금바람 항구 요새', nameEn: 'Saltwind Harbor Fortress',
  connectsFrom: 'arden_castle_town', // 아르덴 성 마을에서 연결 (본편 id 대조 필요)
  unlock: F({ requiresAct: 2, requiresQuestId: null }),
  currency: 'silver', verification: MODULE_VERIFICATION,
});

// 구역 배치: rect(x,z,w,d)는 월드 미터, 서로 겹치지 않음. connections는 양방향.
export const HARBOR_ZONES = FA([
  { id: 'dock', nameKo: '부두', nameEn: 'Dock', rect: F({ x: -30, z: 10, w: 36, d: 16 }), safe: true, connections: FA(['market', 'shipyard']) },
  { id: 'market', nameKo: '소금 시장', nameEn: 'Salt Market', rect: F({ x: -12, z: -14, w: 28, d: 20 }), safe: true, connections: FA(['dock', 'fortress_gate']) },
  { id: 'shipyard', nameKo: '조선소', nameEn: 'Shipyard', rect: F({ x: 10, z: 10, w: 26, d: 18 }), safe: true, connections: FA(['dock', 'lighthouse']) },
  { id: 'lighthouse', nameKo: '등대 언덕', nameEn: 'Lighthouse Hill', rect: F({ x: 22, z: -16, w: 18, d: 18 }), safe: true, connections: FA(['shipyard', 'fortress_gate']) },
  { id: 'fortress_gate', nameKo: '요새 성문', nameEn: 'Fortress Gate', rect: F({ x: -34, z: -16, w: 18, d: 18 }), safe: true, connections: FA(['market', 'lighthouse']) },
]);

// NPC 4인: position은 소속 구역 rect 안, schedule은 [시작시, 종료시) KST 무관 게임시.
export const HARBOR_NPCS = FA([
  { id: 'harbormaster_bren', nameKo: '항만장 브렌', nameEn: 'Harbormaster Bren', role: 'quest_giver', zoneId: 'dock', position: F({ x: -14, z: 16 }), schedule: F({ fromHour: 6, toHour: 22 }), services: FA(['quest', 'travel']), dialogue: FA(['배는 소금을 싣고, 소문은 사람을 싣지.', '등대 불이 꺼진 밤이 있었네.']) },
  { id: 'salt_merchant_ila', nameKo: '소금 상인 일라', nameEn: 'Salt Merchant Ila', role: 'shopkeeper', zoneId: 'market', position: F({ x: 0, z: -6 }), schedule: F({ fromHour: 7, toHour: 21 }), services: FA(['shop', 'quest']), dialogue: FA(['잿빛 소금은 상처도, 음식도 지켜요.', '값은 은화로만 받아요.']) },
  { id: 'shipwright_tomas', nameKo: '조선공 토마스', nameEn: 'Shipwright Tomas', role: 'shopkeeper', zoneId: 'shipyard', position: F({ x: 20, z: 16 }), schedule: F({ fromHour: 6, toHour: 20 }), services: FA(['shop', 'repair', 'quest']), dialogue: FA(['뱃전의 소금 얼룩이 항로를 말해 주지.']) },
  { id: 'lighthouse_keeper_mara', nameKo: '등대지기 마라', nameEn: 'Lighthouse Keeper Mara', role: 'quest_giver', zoneId: 'lighthouse', position: F({ x: 30, z: -8 }), schedule: F({ fromHour: 0, toHour: 24 }), services: FA(['quest', 'lore']), dialogue: FA(['불빛이 닿지 않는 곳에서 종소리가 들렸어요.']) },
]);

// 특산 상점: priceSilver는 정수 은화, stock -1은 무제한 표기(가설).
export const HARBOR_SHOPS = FA([
  { id: 'salt_exchange', nameKo: '소금 거래소', npcId: 'salt_merchant_ila', zoneId: 'market', items: FA([
    { itemId: 'gray_salt_pouch', nameKo: '잿빛 소금 주머니', priceSilver: 45, stock: -1 },
    { itemId: 'brine_tonic', nameKo: '소금물 강장제', priceSilver: 80, stock: 12 },
    { itemId: 'salted_ration', nameKo: '염장 비상식량', priceSilver: 25, stock: 30 },
  ]) },
  { id: 'ship_chandlery', nameKo: '선용품점', npcId: 'shipwright_tomas', zoneId: 'shipyard', items: FA([
    { itemId: 'tarred_rope', nameKo: '타르 먹인 밧줄', priceSilver: 60, stock: 8 },
    { itemId: 'storm_lantern', nameKo: '폭풍 등롱', priceSilver: 150, stock: 4 },
    { itemId: 'hull_patch_kit', nameKo: '선체 수리 키트', priceSilver: 110, stock: 6 },
  ]) },
]);

// 연계 퀘스트 체인: prerequisites는 선행 퀘스트 id, 순환 금지.
export const HARBOR_QUESTS = FA([
  { id: 'harbor_arrival', nameKo: '소금바람에 닿다', giverNpcId: 'harbormaster_bren', zoneId: 'dock', minLevel: 12, prerequisites: FA([]), objectives: FA([{ type: 'talk', targetId: 'salt_merchant_ila', count: 1 }]), rewards: F({ silver: 120, xp: 300, itemIds: FA(['salted_ration']) }) },
  { id: 'dim_lighthouse', nameKo: '꺼진 등대', giverNpcId: 'lighthouse_keeper_mara', zoneId: 'lighthouse', minLevel: 13, prerequisites: FA(['harbor_arrival']), objectives: FA([{ type: 'collect', targetId: 'storm_lantern_oil', count: 3 }]), rewards: F({ silver: 200, xp: 520, itemIds: FA(['storm_lantern']) }) },
  { id: 'salt_for_the_fleet', nameKo: '함대를 위한 소금', giverNpcId: 'salt_merchant_ila', zoneId: 'market', minLevel: 13, prerequisites: FA(['harbor_arrival']), objectives: FA([{ type: 'deliver', targetId: 'gray_salt_pouch', count: 5 }]), rewards: F({ silver: 260, xp: 480, itemIds: FA([]) }) },
  { id: 'bell_beyond_light', nameKo: '불빛 너머의 종', giverNpcId: 'harbormaster_bren', zoneId: 'fortress_gate', minLevel: 15, prerequisites: FA(['dim_lighthouse', 'salt_for_the_fleet']), objectives: FA([{ type: 'defeat', targetId: 'drowned_bellkeeper', count: 1 }]), rewards: F({ silver: 600, xp: 1400, itemIds: FA(['gray_salt_pouch', 'brine_tonic']) }) },
]);

export const HARBOR_DATA = F({ harbor: HARBOR, zones: HARBOR_ZONES, npcs: HARBOR_NPCS, shops: HARBOR_SHOPS, quests: HARBOR_QUESTS });

// 필수 구성·등록 목록 (명시): 빈 배열 팩이나 미등록 유형이 통과하지 않게
// 검증기는 아래 목록과 대조한다. 목록에 없는 id/유형은 fail-closed.
export const REQUIRED_ZONE_IDS = FA(['dock', 'market', 'shipyard', 'lighthouse', 'fortress_gate']);
export const REQUIRED_NPC_IDS = FA(['harbormaster_bren', 'salt_merchant_ila', 'shipwright_tomas', 'lighthouse_keeper_mara']);
export const REQUIRED_SHOP_IDS = FA(['salt_exchange', 'ship_chandlery']);
export const REQUIRED_QUEST_IDS = FA(['harbor_arrival', 'dim_lighthouse', 'salt_for_the_fleet', 'bell_beyond_light']);
export const NPC_ROLES = FA(['quest_giver', 'shopkeeper']);
export const NPC_SERVICES = FA(['quest', 'travel', 'shop', 'repair', 'lore']);
// 상점·보상·수집/전달 목표가 참조할 수 있는 아이템 등록 목록.
export const HARBOR_ITEM_IDS = FA([
  'gray_salt_pouch', 'brine_tonic', 'salted_ration',
  'tarred_rope', 'storm_lantern', 'hull_patch_kit', 'storm_lantern_oil',
]);
// 처치 목표가 참조할 수 있는 적 등록 목록.
export const HARBOR_ENEMY_IDS = FA(['drowned_bellkeeper']);
// 목표 유형 → 대상 종류: 유형별 대조 기준. 여기 없는 유형은 미등록으로 거부.
export const OBJECTIVE_TYPES = F({ talk: 'npc', collect: 'item', deliver: 'item', defeat: 'enemy' });

// ---- fail-closed 검증 ----
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]*$/.test(v);
const isFin = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isSafeInteger(v);

// 배열을 인덱스 루프로 검사: sparse 빈 슬롯·null·비객체를 모두 오류로.
function checkList(list, kind, errors) {
  if (!Array.isArray(list)) { errors.push(`${kind}:not-array`); return null; }
  const ids = new Set();
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!isObj(e)) { errors.push(`${kind}[${i}]:not-plain-object`); continue; }
    if (!isId(e.id)) { errors.push(`${kind}[${i}]:bad-id`); continue; }
    if (ids.has(e.id)) errors.push(`${kind}:duplicate-id:${e.id}`);
    ids.add(e.id);
  }
  return ids;
}
function checkIdList(list, kind, errors) {
  if (!Array.isArray(list)) { errors.push(`${kind}:not-array`); return []; }
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if (!isId(list[i])) errors.push(`${kind}[${i}]:bad-id`); else out.push(list[i]);
  }
  if (new Set(out).size !== out.length) errors.push(`${kind}:duplicate`);
  return out;
}

export function validateHarborData(data = HARBOR_DATA) {
  const errors = [];
  if (!isObj(data)) return F({ ok: false, errors: FA(['data:not-plain-object']) });
  const zoneIds = checkList(data.zones, 'zones', errors);
  const npcIds = checkList(data.npcs, 'npcs', errors);
  const shopIds = checkList(data.shops, 'shops', errors);
  const questIds = checkList(data.quests, 'quests', errors);
  if (!zoneIds || !npcIds || !shopIds || !questIds) return F({ ok: false, errors: FA(errors) });

  // 필수 구성: 빈 배열 팩·필수 항목 누락 거부 (등록 목록과 대조).
  const checkRequired = (ids, required, kind) => {
    if (ids.size === 0) errors.push(`${kind}:empty`);
    for (const id of required) if (!ids.has(id)) errors.push(`${kind}:missing-required:${id}`);
  };
  checkRequired(zoneIds, REQUIRED_ZONE_IDS, 'zones');
  checkRequired(npcIds, REQUIRED_NPC_IDS, 'npcs');
  checkRequired(shopIds, REQUIRED_SHOP_IDS, 'shops');
  checkRequired(questIds, REQUIRED_QUEST_IDS, 'quests');
  const h = data.harbor;
  if (!isObj(h) || h.id !== 'act2_harbor' || h.act !== 2 || h.currency !== 'silver' || !isId(h.connectsFrom)) {
    errors.push('harbor:bad-meta');
  }
  const itemIds = new Set(HARBOR_ITEM_IDS);
  const enemyIds = new Set(HARBOR_ENEMY_IDS);

  const zoneById = new Map();
  for (const z of data.zones) {
    if (!isObj(z) || !isId(z.id)) continue;
    zoneById.set(z.id, z);
    const r = z.rect;
    if (!isObj(r) || !isFin(r.x) || !isFin(r.z) || !isFin(r.w) || !isFin(r.d) || r.w <= 0 || r.d <= 0) errors.push(`zone:${z.id}:bad-rect`);
    if (Array.isArray(z.connections) && z.connections.length === 0) errors.push(`zone:${z.id}:no-connections`);
    for (const c of checkIdList(z.connections, `zone:${z.id}:connections`, errors)) {
      if (!zoneIds.has(c)) errors.push(`zone:${z.id}:unknown-connection:${c}`);
      if (c === z.id) errors.push(`zone:${z.id}:self-connection`);
    }
  }
  // 구역 rect 겹침 + 연결 양방향
  const zs = data.zones.filter((z) => isObj(z) && isObj(z.rect) && isFin(z.rect.x));
  for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) {
    const a = zs[i].rect, b = zs[j].rect;
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d) errors.push(`zones:overlap:${zs[i].id}:${zs[j].id}`);
  }
  for (const z of zs) if (Array.isArray(z.connections)) for (const c of z.connections) {
    const o = zoneById.get(c);
    if (o && Array.isArray(o.connections) && !o.connections.includes(z.id)) errors.push(`zone:${z.id}:connection-not-bidirectional:${c}`);
  }

  for (const n of data.npcs) {
    if (!isObj(n) || !isId(n.id)) continue;
    const z = zoneById.get(n.zoneId);
    if (!z) { errors.push(`npc:${n.id}:unknown-zone`); continue; }
    const p = n.position, r = z.rect;
    if (!isObj(p) || !isFin(p.x) || !isFin(p.z) || !isObj(r) ||
        p.x < r.x || p.x > r.x + r.w || p.z < r.z || p.z > r.z + r.d) errors.push(`npc:${n.id}:position-outside-zone`);
    const s = n.schedule;
    if (!isObj(s) || !isInt(s.fromHour) || !isInt(s.toHour) || s.fromHour < 0 || s.toHour > 24 || s.fromHour >= s.toHour) errors.push(`npc:${n.id}:bad-schedule`);
    if (!NPC_ROLES.includes(n.role)) errors.push(`npc:${n.id}:unregistered-role:${String(n.role)}`);
    if (Array.isArray(n.services) && n.services.length === 0) errors.push(`npc:${n.id}:no-services`);
    for (const s of checkIdList(n.services, `npc:${n.id}:services`, errors)) {
      if (!NPC_SERVICES.includes(s)) errors.push(`npc:${n.id}:unregistered-service:${s}`);
    }
    if (!Array.isArray(n.dialogue) || n.dialogue.length === 0) errors.push(`npc:${n.id}:no-dialogue`);
    else for (let i = 0; i < n.dialogue.length; i++) if (typeof n.dialogue[i] !== 'string' || !n.dialogue[i]) errors.push(`npc:${n.id}:bad-dialogue[${i}]`);
  }

  for (const sh of data.shops) {
    if (!isObj(sh) || !isId(sh.id)) continue;
    if (!npcIds.has(sh.npcId)) errors.push(`shop:${sh.id}:unknown-npc`);
    if (!zoneIds.has(sh.zoneId)) errors.push(`shop:${sh.id}:unknown-zone`);
    const npc = data.npcs.find((n) => isObj(n) && n.id === sh.npcId);
    if (npc && npc.zoneId !== sh.zoneId) errors.push(`shop:${sh.id}:npc-zone-mismatch`);
    if (!Array.isArray(sh.items) || sh.items.length === 0) { errors.push(`shop:${sh.id}:no-items`); continue; }
    const seen = new Set();
    for (let i = 0; i < sh.items.length; i++) {
      const it = sh.items[i];
      if (!isObj(it) || !isId(it.itemId)) { errors.push(`shop:${sh.id}:bad-item[${i}]`); continue; }
      if (!itemIds.has(it.itemId)) errors.push(`shop:${sh.id}:unregistered-item:${it.itemId}`);
      if (seen.has(it.itemId)) errors.push(`shop:${sh.id}:duplicate-item:${it.itemId}`);
      seen.add(it.itemId);
      if (!isInt(it.priceSilver) || it.priceSilver <= 0) errors.push(`shop:${sh.id}:${it.itemId}:bad-price`);
      if (!isInt(it.stock) || it.stock < -1 || it.stock === 0) errors.push(`shop:${sh.id}:${it.itemId}:bad-stock`);
    }
  }

  for (const q of data.quests) {
    if (!isObj(q) || !isId(q.id)) continue;
    if (!npcIds.has(q.giverNpcId)) errors.push(`quest:${q.id}:unknown-giver`);
    if (!zoneIds.has(q.zoneId)) errors.push(`quest:${q.id}:unknown-zone`);
    if (!isInt(q.minLevel) || q.minLevel < 1) errors.push(`quest:${q.id}:bad-min-level`);
    for (const pre of checkIdList(q.prerequisites, `quest:${q.id}:prerequisites`, errors)) {
      if (!questIds.has(pre)) errors.push(`quest:${q.id}:unknown-prerequisite:${pre}`);
      if (pre === q.id) errors.push(`quest:${q.id}:self-prerequisite`);
    }
    if (!Array.isArray(q.objectives) || q.objectives.length === 0) errors.push(`quest:${q.id}:no-objectives`);
    else for (let i = 0; i < q.objectives.length; i++) {
      const o = q.objectives[i];
      if (!isObj(o) || !isId(o.type) || !isId(o.targetId) || !isInt(o.count) || o.count <= 0) {
        errors.push(`quest:${q.id}:bad-objective[${i}]`); continue;
      }
      // 미등록 목표 유형 거부 + 유형별 대상 대조 (talk→NPC, collect/deliver→아이템, defeat→적).
      const targetKind = Object.prototype.hasOwnProperty.call(OBJECTIVE_TYPES, o.type) ? OBJECTIVE_TYPES[o.type] : null;
      if (!targetKind) { errors.push(`quest:${q.id}:unregistered-objective-type:${o.type}`); continue; }
      const known = targetKind === 'npc' ? npcIds.has(o.targetId)
        : targetKind === 'item' ? itemIds.has(o.targetId)
        : enemyIds.has(o.targetId);
      if (!known) errors.push(`quest:${q.id}:objective-target-mismatch:${o.type}:${o.targetId}`);
    }
    const rw = q.rewards;
    if (!isObj(rw) || !isInt(rw.silver) || rw.silver < 0 || !isInt(rw.xp) || rw.xp < 0) errors.push(`quest:${q.id}:bad-rewards`);
    else for (const itemId of checkIdList(rw.itemIds, `quest:${q.id}:reward-items`, errors)) {
      if (!itemIds.has(itemId)) errors.push(`quest:${q.id}:unregistered-reward-item:${itemId}`);
    }
  }
  // 퀘스트 선행 순환 탐지 (DFS)
  const byId = new Map(data.quests.filter((q) => isObj(q) && isId(q.id)).map((q) => [q.id, q]));
  const state = new Map();
  const visit = (id) => {
    if (state.get(id) === 1) { errors.push(`quest:cycle:${id}`); return; }
    if (state.get(id) === 2) return;
    state.set(id, 1);
    const q = byId.get(id);
    if (q && Array.isArray(q.prerequisites)) for (const p of q.prerequisites) if (byId.has(p)) visit(p);
    state.set(id, 2);
  };
  for (const id of byId.keys()) visit(id);

  return F({ ok: errors.length === 0, errors: FA(errors) });
}

const findById = (list, id) => (isId(id) && Array.isArray(list) ? list.find((e) => isObj(e) && e.id === id) || null : null);
export const getZone = (id) => findById(HARBOR_ZONES, id);
export const getNpc = (id) => findById(HARBOR_NPCS, id);
export const getShop = (id) => findById(HARBOR_SHOPS, id);
export const getQuest = (id) => findById(HARBOR_QUESTS, id);

// 퀘스트 시작 가능 여부: 오염 상태는 fail-closed (ok:false, 사유 명시).
export function canStartQuest(questId, player) {
  const q = getQuest(questId);
  if (!q) return F({ ok: false, reason: 'unknown-quest' });
  if (!isObj(player) || !isInt(player.level) || player.level < 1 || !Array.isArray(player.completedQuestIds)) {
    return F({ ok: false, reason: 'bad-player-state' });
  }
  const done = new Set();
  for (let i = 0; i < player.completedQuestIds.length; i++) {
    if (!isId(player.completedQuestIds[i])) return F({ ok: false, reason: 'bad-completed-list' });
    done.add(player.completedQuestIds[i]);
  }
  if (done.has(q.id)) return F({ ok: false, reason: 'already-completed' });
  if (player.level < q.minLevel) return F({ ok: false, reason: 'level-too-low' });
  for (const pre of q.prerequisites) if (!done.has(pre)) return F({ ok: false, reason: `missing-prerequisite:${pre}` });
  return F({ ok: true, reason: 'ok' });
}

// 상점 총액: 정수 은화 정확 계산, 수량·재고·오버플로 fail-closed.
export function shopTotalSilver(shopId, itemId, qty) {
  const sh = getShop(shopId);
  if (!sh || !isId(itemId) || !isInt(qty) || qty <= 0) return null;
  const it = sh.items.find((x) => x.itemId === itemId);
  if (!it) return null;
  if (it.stock !== -1 && qty > it.stock) return null;
  const total = it.priceSilver * qty;
  return Number.isSafeInteger(total) ? total : null;
}

// NPC 근무 시간 여부: [fromHour, toHour), 오염 입력 false.
export function isNpcOnDuty(npcId, hour) {
  const n = getNpc(npcId);
  if (!n || !isInt(hour) || hour < 0 || hour > 23) return false;
  return hour >= n.schedule.fromHour && hour < n.schedule.toHour;
}
