// BBB2 — 1막 아르덴 성 NPC 12명 상호작용 대사/루틴 팩
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 검증을 대체하지 않는다.
// 대사 선택은 결정론(본 대사 후순위), 서비스 가용성은 시간대 루틴으로만 판정한다(실제 거래·지급은 본편 몫).
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const ROLES = Object.freeze(['blacksmith', 'alchemist', 'merchant', 'guard', 'innkeeper', 'priest', 'guild_clerk', 'stablehand', 'herbalist', 'resident']);
export const LOCATIONS = Object.freeze(['forge', 'alchemy_lab', 'market', 'gate', 'inn', 'chapel', 'guild_hall', 'stable', 'herb_garden', 'plaza', 'residence', 'wall']);
export const TIME_SLOTS = Object.freeze(['morning', 'day', 'evening', 'night']);
export const STAGES = Object.freeze(['arrival', 'wasteland', 'catacombs', 'finale']);
export const SERVICES = Object.freeze(['repair', 'enhance', 'brew', 'buy', 'sell', 'rest', 'heal', 'quest_board', 'mount', 'gather_info', 'none']);
// 역할 → 허용 서비스 (역할-서비스 불일치 거부)
export const ROLE_SERVICES = Object.freeze({
  blacksmith: Object.freeze(['repair', 'enhance', 'sell']),
  alchemist: Object.freeze(['brew', 'buy', 'sell']),
  merchant: Object.freeze(['buy', 'sell']),
  guard: Object.freeze(['gather_info', 'none']),
  innkeeper: Object.freeze(['rest', 'buy', 'gather_info']),
  priest: Object.freeze(['heal', 'gather_info']),
  guild_clerk: Object.freeze(['quest_board', 'gather_info']),
  stablehand: Object.freeze(['mount', 'gather_info']),
  herbalist: Object.freeze(['buy', 'sell', 'gather_info']),
  resident: Object.freeze(['gather_info', 'none']),
});
const ROLE_SET = new Set(ROLES), LOC_SET = new Set(LOCATIONS), SLOT_SET = new Set(TIME_SLOTS),
  STAGE_SET = new Set(STAGES), SVC_SET = new Set(SERVICES);

const N = (id, nameKo, role, home, services, routine, lines) => Object.freeze({
  id, nameKo, role, homeLocation: home,
  services: Object.freeze(services),
  routine: Object.freeze(routine.map(r => Object.freeze(r))),
  lines: Object.freeze(lines.map(l => Object.freeze(l))),
});
const R = (slot, location, available) => ({ slot, location, available });
const L = (stage, textKo) => ({ stage, textKo });
const routine = (work, workLoc, homeLoc) => [
  R('morning', workLoc, work), R('day', workLoc, work),
  R('evening', workLoc, work), R('night', homeLoc, false),
];
export const NPCS = Object.freeze([
  N('npc_bram_blacksmith', '브람', 'blacksmith', 'forge', ['repair', 'enhance', 'sell'], routine(true, 'forge', 'residence'), [
    L('arrival', '칼날이 무뎌졌으면 가져와. 황야에선 무딘 칼이 목숨을 앗아가지.'),
    L('wasteland', '피의 황무지에서 돌아왔군. 장비부터 손보자고.'),
    L('catacombs', '카타콤의 습기가 쇠를 먹어. 다녀오면 바로 점검해.'),
    L('finale', '아즈고라스와 맞설 무기라면, 내 평생의 솜씨를 다 쏟아붓지.'),
  ]),
  N('npc_mira_alchemist', '미라', 'alchemist', 'alchemy_lab', ['brew', 'buy', 'sell'], routine(true, 'alchemy_lab', 'residence'), [
    L('arrival', '물약이 필요하면 말해요. 잿빛 소금은 넣지 않으니 안심하고요.'),
    L('wasteland', '황무지의 오염된 물은 마시지 마세요. 해독제가 여기 있어요.'),
    L('catacombs', '지하 공기는 독해요. 정화 비약을 챙겨 가세요.'),
    L('finale', '마지막 싸움 전에 비약 한 병, 꼭 마시고 가요.'),
  ]),
  N('npc_tomas_merchant', '토마스', 'merchant', 'market', ['buy', 'sell'], routine(true, 'market', 'residence'), [
    L('arrival', '어서 오시오! 아르덴 최고의 물건만 골라 놨소.'),
    L('wasteland', '황무지에서 건진 물건이면 뭐든 사겠소.'),
    L('catacombs', '카타콤 유물은 값이 세게 나가오. 기대하겠소.'),
    L('finale', '성이 흔들리는 판에 장사라니, 그래도 필요한 건 챙기시오.'),
  ]),
  N('npc_sera_merchant', '세라', 'merchant', 'market', ['buy', 'sell'], routine(true, 'market', 'inn'), [
    L('arrival', '소금 한 줌의 값어치를 아는 분이군요. 반가워요.'),
    L('wasteland', '황무지 소문은 비싸게 팔리죠. 들려주실래요?'),
    L('catacombs', '어둠 속 보물은 빛나는 법이죠. 조심해서 다녀오세요.'),
    L('finale', '끝이 보이면 가격도 달라져요. 오늘은 특별히 싸게 드릴게요.'),
  ]),
  N('npc_garrick_guard', '개릭', 'guard', 'gate', ['gather_info'], routine(true, 'gate', 'wall'), [
    L('arrival', '성문에 오신 걸 환영합니다. 수상한 자를 보면 알려 주십시오.'),
    L('wasteland', '황무지 쪽 순찰이 늘었습니다. 밤길은 피하십시오.'),
    L('catacombs', '카타콤 입구를 봉인하자는 말이 돕니다. 조심하십시오.'),
    L('finale', '성벽은 우리가 지킵니다. 당신은 아즈고라스를 맡아 주십시오.'),
  ]),
  N('npc_hilda_guard', '힐다', 'guard', 'wall', ['gather_info'], routine(true, 'wall', 'residence'), [
    L('arrival', '성벽 위에서 보면 황무지가 한눈에 들어와요.'),
    L('wasteland', '어젯밤 황무지에서 붉은 빛이 보였어요.'),
    L('catacombs', '지하에서 울리는 소리가 성벽까지 전해져요.'),
    L('finale', '오늘 밤은 모두가 성벽에 섭니다. 함께 싸워요.'),
  ]),
  N('npc_rosa_innkeeper', '로사', 'innkeeper', 'inn', ['rest', 'buy', 'gather_info'], routine(true, 'inn', 'inn'), [
    L('arrival', '방이 비어 있어요. 따뜻한 수프도 준비됐고요.'),
    L('wasteland', '황무지에서 돌아온 얼굴이네요. 푹 쉬다 가요.'),
    L('catacombs', '지하 냄새가 배었네요. 목욕물을 데워 둘게요.'),
    L('finale', '마지막 밤일지도 모르니, 오늘은 공짜로 재워 드릴게요.'),
  ]),
  N('npc_anselm_priest', '안셀름', 'priest', 'chapel', ['heal', 'gather_info'], routine(true, 'chapel', 'chapel'), [
    L('arrival', '초코 여신의 축복이 함께하길. 상처가 있으면 오십시오.'),
    L('wasteland', '황무지의 저주가 깊어지고 있습니다. 기도합시다.'),
    L('catacombs', '카타콤의 망자들이 안식을 찾지 못하고 있어요.'),
    L('finale', '봉인이 풀리기 전에, 여신의 빛이 당신을 지키길.'),
  ]),
  N('npc_lina_guild_clerk', '리나', 'guild_clerk', 'guild_hall', ['quest_board', 'gather_info'], routine(true, 'guild_hall', 'residence'), [
    L('arrival', '길드 게시판에 새 의뢰가 붙었어요. 확인해 보세요.'),
    L('wasteland', '황무지 토벌 의뢰가 밀려 있어요. 도와주실래요?'),
    L('catacombs', '카타콤 조사 의뢰는 보상이 두 배예요.'),
    L('finale', '최종 의뢰가 게시됐어요. 아즈고라스 토벌입니다.'),
  ]),
  N('npc_piotr_stablehand', '표트르', 'stablehand', 'stable', ['mount', 'gather_info'], routine(true, 'stable', 'stable'), [
    L('arrival', '말이 필요하면 말해요. 황무지길에 익숙한 놈으로 골라 드릴게요.'),
    L('wasteland', '황무지 모래바람에 말들이 겁을 먹어요.'),
    L('catacombs', '지하로는 말을 못 데려가요. 여기서 기다릴게요.'),
    L('finale', '가장 빠른 말을 준비해 뒀어요. 무사히 돌아오세요.'),
  ]),
  N('npc_yuna_herbalist', '유나', 'herbalist', 'herb_garden', ['buy', 'sell', 'gather_info'], routine(true, 'herb_garden', 'residence'), [
    L('arrival', '약초 향이 좋죠? 저주받은 숲에서만 자라는 것도 있어요.'),
    L('wasteland', '황무지의 붉은 꽃은 독이니 만지지 마세요.'),
    L('catacombs', '지하 이끼로 만든 연고가 상처에 좋아요.'),
    L('finale', '싸움 전에 이 약초를 씹으세요. 정신이 맑아져요.'),
  ]),
  N('npc_old_fen_resident', '펜 할아버지', 'resident', 'plaza', ['gather_info'], routine(true, 'plaza', 'residence'), [
    L('arrival', '젊은이가 왔구먼. 이 성은 소금으로 세워졌지.'),
    L('wasteland', '황무지가 붉어지면 재앙이 온다는 옛말이 있어.'),
    L('catacombs', '카타콤 아래 잠든 건 깨우지 않는 게 좋아.'),
    L('finale', '아즈고라스라니, 내 생전에 그 이름을 다시 듣는구먼.'),
  ]),
]);
export const NPC_IDS = Object.freeze(NPCS.map(n => n.id));
const NPC_SET = new Set(NPC_IDS);

// ---- fail-closed descriptor snapshot (getter 미실행) ----
function isPlain(o) { if (!o || typeof o !== 'object' || Array.isArray(o)) return false; const p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
function snap(v, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return { ok: true, value: v };
  if (typeof v === 'number') return Number.isFinite(v) ? { ok: true, value: v } : { ok: false };
  if (Array.isArray(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    if (Object.keys(v).length !== v.length) return { ok: false };
    const out = [];
    for (let i = 0; i < v.length; i++) { const d = Object.getOwnPropertyDescriptor(v, i); if (!d || !('value' in d)) return { ok: false }; const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out.push(s.value); }
    seen.delete(v); return { ok: true, value: out };
  }
  if (isPlain(v)) {
    if (seen.has(v)) return { ok: false }; seen.add(v);
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false };
      const d = Object.getOwnPropertyDescriptor(v, k); if (!d || !('value' in d)) return { ok: false };
      const s = snap(d.value, seen); if (!s.ok) return { ok: false }; out[k] = s.value;
    }
    seen.delete(v); return { ok: true, value: out };
  }
  return { ok: false };
}
const KO = /^[가-힣][가-힣 ]*$/;
const KO_TEXT = /^[가-힣0-9 ,.!?·'"“”‘’()…~\-]+$/;
const ID_RE = /^npc_[a-z][a-z0-9_]*$/;
const exactKeys = (o, keys) => { const ks = Object.keys(o); return ks.length === keys.length && keys.every(k => ks.includes(k)); };
const fail = (errors) => ({ ok: false, errors });

export function validateNpc(input) {
  const s = snap(input); if (!s.ok) return fail(['snapshot']);
  const n = s.value, e = [];
  if (!isPlain(n) || !exactKeys(n, ['id', 'nameKo', 'role', 'homeLocation', 'services', 'routine', 'lines'])) return fail(['keys']);
  if (typeof n.id !== 'string' || !ID_RE.test(n.id)) e.push('id');
  if (typeof n.nameKo !== 'string' || !KO.test(n.nameKo) || n.nameKo.length > 12) e.push('nameKo');
  if (!ROLE_SET.has(n.role)) e.push('role');
  if (!LOC_SET.has(n.homeLocation)) e.push('homeLocation');
  if (!Array.isArray(n.services) || n.services.length < 1 || n.services.length > 3) e.push('services');
  else {
    if (new Set(n.services).size !== n.services.length) e.push('services-dup');
    for (const sv of n.services) {
      if (!SVC_SET.has(sv)) e.push('service-unregistered');
      else if (ROLE_SET.has(n.role) && !ROLE_SERVICES[n.role].includes(sv)) e.push('service-role-mismatch');
    }
    if (n.services.includes('none') && n.services.length > 1) e.push('service-none-mixed');
  }
  if (!Array.isArray(n.routine) || n.routine.length !== TIME_SLOTS.length) e.push('routine-length');
  else {
    const slots = new Set();
    for (const r of n.routine) {
      if (!isPlain(r) || !exactKeys(r, ['slot', 'location', 'available'])) { e.push('routine-keys'); continue; }
      if (!SLOT_SET.has(r.slot) || slots.has(r.slot)) e.push('routine-slot');
      slots.add(r.slot);
      if (!LOC_SET.has(r.location)) e.push('routine-location');
      if (typeof r.available !== 'boolean') e.push('routine-available');
      if (r.slot === 'night' && r.available) e.push('night-available');
    }
    if (slots.size !== TIME_SLOTS.length) e.push('routine-cover');
    const day = n.routine.find(r => r.slot === 'day');
    if (day && day.location !== n.homeLocation) e.push('day-location-home');
    if (day && !day.available) e.push('day-unavailable');
  }
  if (!Array.isArray(n.lines) || n.lines.length !== STAGES.length) e.push('lines-length');
  else {
    const stages = new Set(), texts = new Set();
    for (const l of n.lines) {
      if (!isPlain(l) || !exactKeys(l, ['stage', 'textKo'])) { e.push('line-keys'); continue; }
      if (!STAGE_SET.has(l.stage) || stages.has(l.stage)) e.push('line-stage');
      stages.add(l.stage);
      if (typeof l.textKo !== 'string' || !KO_TEXT.test(l.textKo) || l.textKo.length < 8 || l.textKo.length > 90) e.push('line-text');
      if (texts.has(l.textKo)) e.push('line-dup');
      texts.add(l.textKo);
    }
    if (stages.size !== STAGES.length) e.push('line-cover');
  }
  return e.length ? fail(e) : { ok: true };
}

export function validateCatalog(input = NPCS) {
  const s = snap(input); if (!s.ok || !Array.isArray(s.value)) return fail(['snapshot']);
  const list = s.value, e = [];
  if (list.length !== 12) e.push('count-12');
  const ids = new Set(), names = new Set(), texts = new Set();
  for (const n of list) {
    const v = validateNpc(n); if (!v.ok) e.push(...v.errors);
    if (ids.has(n.id)) e.push('dup-id'); ids.add(n.id);
    if (names.has(n.nameKo)) e.push('dup-name'); names.add(n.nameKo);
    if (Array.isArray(n.lines)) for (const l of n.lines) { if (texts.has(l.textKo)) e.push('dup-line'); texts.add(l.textKo); }
  }
  for (const role of ['blacksmith', 'alchemist', 'merchant', 'guard', 'innkeeper', 'resident'])
    if (!list.some(n => n.role === role)) e.push('role-missing:' + role);
  return e.length ? fail(e) : { ok: true, count: list.length };
}

export function getNpc(id) { return typeof id === 'string' && NPC_SET.has(id) ? NPCS.find(n => n.id === id) : null; }
export function listNpcs(filter = {}) {
  const s = snap(filter); if (!s.ok || !isPlain(s.value)) return null;
  const f = s.value;
  if (!Object.keys(f).every(k => k === 'role' || k === 'location')) return null;
  if (f.role !== undefined && !ROLE_SET.has(f.role)) return null;
  if (f.location !== undefined && !LOC_SET.has(f.location)) return null;
  return NPCS.filter(n => (f.role === undefined || n.role === f.role) && (f.location === undefined || n.homeLocation === f.location));
}

export function planRoutine(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail(['snapshot']);
  const { npcId, slot } = s.value;
  if (!exactKeys(s.value, ['npcId', 'slot'])) return fail(['keys']);
  const npc = getNpc(npcId); if (!npc) return fail(['npc-unregistered']);
  if (!SLOT_SET.has(slot)) return fail(['slot-unregistered']);
  const r = npc.routine.find(x => x.slot === slot);
  return { ok: true, npcId, slot, location: r.location, available: r.available,
    services: r.available ? [...npc.services] : [], verification: VERIFICATION_LEVELS };
}

// 상호작용 계획: 시간대 가용성 + 진행 단계 대사(본 대사 후순위 결정론). seenLineKeys = `${npcId}:${stage}` 목록.
export function planInteract(input) {
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail(['snapshot']);
  const v = s.value;
  if (!exactKeys(v, ['npcId', 'slot', 'stage', 'seenLineKeys'])) return fail(['keys']);
  const npc = getNpc(v.npcId); if (!npc) return fail(['npc-unregistered']);
  if (!SLOT_SET.has(v.slot)) return fail(['slot-unregistered']);
  if (!STAGE_SET.has(v.stage)) return fail(['stage-unregistered']);
  if (!Array.isArray(v.seenLineKeys) || v.seenLineKeys.length > 200) return fail(['seen']);
  const seen = new Set();
  for (const k of v.seenLineKeys) {
    if (typeof k !== 'string') return fail(['seen-type']);
    const [id, stage] = k.split(':');
    if (!NPC_SET.has(id) || !STAGE_SET.has(stage) || k !== `${id}:${stage}`) return fail(['seen-unregistered']);
    if (seen.has(k)) return fail(['seen-dup']);
    seen.add(k);
  }
  const r = npc.routine.find(x => x.slot === v.slot);
  if (!r.available) return { ok: true, npcId: v.npcId, available: false, location: r.location,
    services: [], line: null, reason: 'off-duty', verification: VERIFICATION_LEVELS };
  // 현재 단계 대사 우선, 이미 본 경우 이전 단계 중 안 본 대사, 전부 봤으면 현재 단계 반복
  const stageIdx = STAGES.indexOf(v.stage);
  let line = npc.lines.find(l => l.stage === v.stage);
  let repeated = seen.has(`${v.npcId}:${v.stage}`);
  if (repeated) {
    const unseenEarlier = npc.lines.filter(l => STAGES.indexOf(l.stage) < stageIdx && !seen.has(`${v.npcId}:${l.stage}`));
    if (unseenEarlier.length) { line = unseenEarlier[unseenEarlier.length - 1]; repeated = false; }
  }
  return { ok: true, npcId: v.npcId, available: true, location: r.location,
    services: [...npc.services], line: { stage: line.stage, textKo: line.textKo },
    lineKey: `${v.npcId}:${line.stage}`, repeated, verification: VERIFICATION_LEVELS };
}
