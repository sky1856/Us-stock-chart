// TT3 — 1~2막 장편 퀘스트·환경음 트리거 데이터 (독립 모듈, 본편 미연결)
// AUDIO/ANIMATION 모듈과 연결할 구역별 환경음·보스 등장 대사·장편 퀘스트 트리거.
// 순수 ES module, DOM/Math.random 없음, 오염 입력 fail-closed. 숫자는 테스트 가설.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  audioPlayback: 'unverified',
  animationSync: 'unverified',
  mainIntegration: 'unverified',
  realDevice: 'unverified',
});

export const LIMITS = Object.freeze({
  maxGainDb: -6, minGainDb: -48, maxCrossfadeMs: 8000,
  maxLineChars: 80, maxLineDurationMs: 8000, minLineDurationMs: 800,
  maxCooldownSec: 3600, maxPriority: 100,
});

export const ZONE_IDS = Object.freeze([
  'arden_castle_town', 'blood_wasteland', 'cursed_forest', 'hell_wasteland',
  'act2_harbor', 'act2_coast', 'act2_sunken_chapel',
]);
export const BOSS_IDS = Object.freeze(['blood_lord', 'fallen_archbishop']);
export const AMBIENT_LAYER_KINDS = Object.freeze([
  'wind', 'birds', 'crowd', 'forge', 'waves', 'gulls', 'dripping', 'chant', 'embers', 'rain',
]);
export const DIALOGUE_MOMENTS = Object.freeze(['intro', 'phase70', 'phase40', 'phase15', 'defeat']);
export const TRIGGER_TYPES = Object.freeze(['zone_enter', 'boss_moment', 'quest_stage', 'npc_talk']);
export const QUEST_STAGE_IDS = Object.freeze([
  'q1_guild_board', 'q2_bran', 'q3_inn', 'q4_korvan', 'q5_goddess',
  'q6_blood_wasteland', 'q7_cursed_forest', 'q8_warlord_finale',
  'harbor_arrival', 'harbor_investigate', 'chapel_descent',
]);
export const NPC_IDS = Object.freeze(['bran', 'korvan', 'harbormaster_bren', 'captain_sela']);

// 구역별 환경음: 레이어(kind, gainDb), 크로스페이드, 낮/밤 변형 허용 여부
export const ZONE_AMBIENT = Object.freeze([
  { zoneId: 'arden_castle_town', act: 1, crossfadeMs: 2500, dayNightVariant: true,
    layers: [{ kind: 'crowd', gainDb: -18 }, { kind: 'forge', gainDb: -24 }, { kind: 'birds', gainDb: -28 }] },
  { zoneId: 'blood_wasteland', act: 1, crossfadeMs: 3000, dayNightVariant: false,
    layers: [{ kind: 'wind', gainDb: -16 }, { kind: 'embers', gainDb: -30 }] },
  { zoneId: 'cursed_forest', act: 1, crossfadeMs: 3500, dayNightVariant: true,
    layers: [{ kind: 'wind', gainDb: -20 }, { kind: 'dripping', gainDb: -26 }] },
  { zoneId: 'hell_wasteland', act: 1, crossfadeMs: 2000, dayNightVariant: false,
    layers: [{ kind: 'embers', gainDb: -18 }, { kind: 'wind', gainDb: -22 }] },
  { zoneId: 'act2_harbor', act: 2, crossfadeMs: 2500, dayNightVariant: true,
    layers: [{ kind: 'waves', gainDb: -16 }, { kind: 'gulls', gainDb: -26 }, { kind: 'crowd', gainDb: -24 }] },
  { zoneId: 'act2_coast', act: 2, crossfadeMs: 3000, dayNightVariant: true,
    layers: [{ kind: 'waves', gainDb: -14 }, { kind: 'wind', gainDb: -22 }] },
  { zoneId: 'act2_sunken_chapel', act: 2, crossfadeMs: 4000, dayNightVariant: false,
    layers: [{ kind: 'chant', gainDb: -20 }, { kind: 'dripping', gainDb: -24 }] },
]);

// 보스 대사: 모먼트별 1줄, 한 번만(once), 자막 표시 시간
export const BOSS_DIALOGUE = Object.freeze([
  { bossId: 'blood_lord', moment: 'intro', line: '소금 냄새가 나는군. 네 피로 값을 치러라.', durationMs: 3200, once: true },
  { bossId: 'blood_lord', moment: 'phase70', line: '제법이군. 하지만 황야는 내 편이다.', durationMs: 2800, once: true },
  { bossId: 'blood_lord', moment: 'phase40', line: '피가… 끓는다. 더 와라!', durationMs: 2400, once: true },
  { bossId: 'blood_lord', moment: 'phase15', line: '이럴 리가… 내 왕좌가…', durationMs: 2600, once: true },
  { bossId: 'blood_lord', moment: 'defeat', line: '소금길은… 결국 너의 것이구나.', durationMs: 3400, once: true },
  { bossId: 'fallen_archbishop', moment: 'intro', line: '침몰한 종소리가 네 장송곡이 되리라.', durationMs: 3200, once: true },
  { bossId: 'fallen_archbishop', moment: 'phase70', line: '신앙은 가라앉아도, 심판은 떠오른다.', durationMs: 3000, once: true },
  { bossId: 'fallen_archbishop', moment: 'phase40', line: '물결이여, 이 불신자를 삼켜라!', durationMs: 2600, once: true },
  { bossId: 'fallen_archbishop', moment: 'phase15', line: '종이… 울리지 않는다…', durationMs: 2400, once: true },
  { bossId: 'fallen_archbishop', moment: 'defeat', line: '마침내… 고요가 찾아오는구나.', durationMs: 3200, once: true },
]);

// 장편 퀘스트 트리거: 유형별 대상 대조, 우선순위, 쿨다운, 1회 여부
export const QUEST_TRIGGERS = Object.freeze([
  { id: 'trg_town_enter', type: 'zone_enter', targetId: 'arden_castle_town', cue: 'ambient:arden_castle_town', priority: 10, cooldownSec: 60, once: false },
  { id: 'trg_wasteland_enter', type: 'zone_enter', targetId: 'blood_wasteland', cue: 'ambient:blood_wasteland', priority: 10, cooldownSec: 60, once: false },
  { id: 'trg_harbor_arrival', type: 'quest_stage', targetId: 'harbor_arrival', cue: 'ambient:act2_harbor', priority: 50, cooldownSec: 0, once: true },
  { id: 'trg_finale_stage', type: 'quest_stage', targetId: 'q8_warlord_finale', cue: 'ambient:hell_wasteland', priority: 50, cooldownSec: 0, once: true },
  { id: 'trg_blood_lord_intro', type: 'boss_moment', targetId: 'blood_lord:intro', cue: 'dialogue:blood_lord:intro', priority: 90, cooldownSec: 0, once: true },
  { id: 'trg_archbishop_intro', type: 'boss_moment', targetId: 'fallen_archbishop:intro', cue: 'dialogue:fallen_archbishop:intro', priority: 90, cooldownSec: 0, once: true },
  { id: 'trg_bran_talk', type: 'npc_talk', targetId: 'bran', cue: 'ambient:arden_castle_town', priority: 20, cooldownSec: 300, once: false },
  { id: 'trg_sela_talk', type: 'npc_talk', targetId: 'captain_sela', cue: 'ambient:act2_harbor', priority: 20, cooldownSec: 300, once: false },
]);

const ZONE_SET = new Set(ZONE_IDS);
const BOSS_SET = new Set(BOSS_IDS);
const LAYER_SET = new Set(AMBIENT_LAYER_KINDS);
const MOMENT_SET = new Set(DIALOGUE_MOMENTS);
const TYPE_SET = new Set(TRIGGER_TYPES);
const STAGE_SET = new Set(QUEST_STAGE_IDS);
const NPC_SET = new Set(NPC_IDS);

function snap(v) { // descriptor 스냅샷: getter 실행 없이 데이터 프로퍼티만
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) return null; // sparse/accessor 거부
      out[i] = snap(d.value);
      if (out[i] === null && d.value !== null) return null;
    }
    return out;
  }
  const out = {};
  for (const k of Object.keys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !('value' in d)) return null;
    out[k] = snap(d.value);
    if (out[k] === null && d.value !== null) return null;
  }
  return out;
}
const isStr = (v) => typeof v === 'string' && v.length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
function exactKeys(o, keys) {
  const ks = Object.keys(o);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
}

export function validateCatalog(catalog = { ambient: ZONE_AMBIENT, dialogue: BOSS_DIALOGUE, triggers: QUEST_TRIGGERS }) {
  const errors = [];
  const c = snap(catalog);
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { ok: false, errors: ['catalog:not-object'] };
  if (!exactKeys(c, ['ambient', 'dialogue', 'triggers'])) errors.push('catalog:keys');
  const { ambient, dialogue, triggers } = c;
  if (!Array.isArray(ambient) || !Array.isArray(dialogue) || !Array.isArray(triggers)) {
    return { ok: false, errors: [...errors, 'catalog:not-arrays'] };
  }
  if (!ambient.length || !dialogue.length || !triggers.length) errors.push('catalog:empty-section');

  const seenZones = new Set();
  for (const a of ambient) {
    if (!a || typeof a !== 'object' || !exactKeys(a, ['zoneId', 'act', 'crossfadeMs', 'dayNightVariant', 'layers'])) { errors.push('ambient:shape'); continue; }
    if (!ZONE_SET.has(a.zoneId)) errors.push(`ambient:unregistered-zone:${String(a.zoneId)}`);
    if (seenZones.has(a.zoneId)) errors.push(`ambient:duplicate-zone:${a.zoneId}`);
    seenZones.add(a.zoneId);
    if (a.act !== 1 && a.act !== 2) errors.push('ambient:act');
    if (!isNum(a.crossfadeMs) || a.crossfadeMs < 0 || a.crossfadeMs > LIMITS.maxCrossfadeMs) errors.push('ambient:crossfade');
    if (typeof a.dayNightVariant !== 'boolean') errors.push('ambient:dayNightVariant');
    if (!Array.isArray(a.layers) || !a.layers.length) { errors.push('ambient:layers-empty'); continue; }
    const kinds = new Set();
    for (const l of a.layers) {
      if (!l || typeof l !== 'object' || !exactKeys(l, ['kind', 'gainDb'])) { errors.push('layer:shape'); continue; }
      if (!LAYER_SET.has(l.kind)) errors.push(`layer:unregistered-kind:${String(l.kind)}`);
      if (kinds.has(l.kind)) errors.push(`layer:duplicate-kind:${l.kind}`);
      kinds.add(l.kind);
      if (!isNum(l.gainDb) || l.gainDb < LIMITS.minGainDb || l.gainDb > LIMITS.maxGainDb) errors.push('layer:gainDb');
    }
  }
  for (const z of ZONE_IDS) if (!seenZones.has(z)) errors.push(`ambient:missing-zone:${z}`);

  const seenLines = new Set();
  for (const d of dialogue) {
    if (!d || typeof d !== 'object' || !exactKeys(d, ['bossId', 'moment', 'line', 'durationMs', 'once'])) { errors.push('dialogue:shape'); continue; }
    if (!BOSS_SET.has(d.bossId)) errors.push(`dialogue:unregistered-boss:${String(d.bossId)}`);
    if (!MOMENT_SET.has(d.moment)) errors.push(`dialogue:unregistered-moment:${String(d.moment)}`);
    const key = `${d.bossId}:${d.moment}`;
    if (seenLines.has(key)) errors.push(`dialogue:duplicate:${key}`);
    seenLines.add(key);
    if (!isStr(d.line) || d.line.length > LIMITS.maxLineChars) errors.push('dialogue:line');
    if (!isNum(d.durationMs) || d.durationMs < LIMITS.minLineDurationMs || d.durationMs > LIMITS.maxLineDurationMs) errors.push('dialogue:durationMs');
    if (d.once !== true) errors.push('dialogue:once-must-be-true');
  }
  for (const b of BOSS_IDS) for (const m of DIALOGUE_MOMENTS) {
    if (!seenLines.has(`${b}:${m}`)) errors.push(`dialogue:missing:${b}:${m}`);
  }

  const seenTrg = new Set();
  for (const t of triggers) {
    if (!t || typeof t !== 'object' || !exactKeys(t, ['id', 'type', 'targetId', 'cue', 'priority', 'cooldownSec', 'once'])) { errors.push('trigger:shape'); continue; }
    if (!isStr(t.id) || seenTrg.has(t.id)) errors.push(`trigger:id:${String(t.id)}`);
    seenTrg.add(t.id);
    if (!TYPE_SET.has(t.type)) { errors.push(`trigger:unregistered-type:${String(t.type)}`); continue; }
    // 유형별 대상 대조
    if (t.type === 'zone_enter' && !ZONE_SET.has(t.targetId)) errors.push('trigger:target-zone');
    if (t.type === 'quest_stage' && !STAGE_SET.has(t.targetId)) errors.push('trigger:target-stage');
    if (t.type === 'npc_talk' && !NPC_SET.has(t.targetId)) errors.push('trigger:target-npc');
    if (t.type === 'boss_moment') {
      const [b, m] = String(t.targetId).split(':');
      if (!BOSS_SET.has(b) || !MOMENT_SET.has(m)) errors.push('trigger:target-boss-moment');
    }
    // cue 대조: ambient:<등록구역> 또는 dialogue:<보스>:<모먼트>
    const cueOk = (() => {
      if (!isStr(t.cue)) return false;
      const p = t.cue.split(':');
      if (p[0] === 'ambient') return p.length === 2 && ZONE_SET.has(p[1]);
      if (p[0] === 'dialogue') return p.length === 3 && BOSS_SET.has(p[1]) && MOMENT_SET.has(p[2]);
      return false;
    })();
    if (!cueOk) errors.push(`trigger:cue:${String(t.cue)}`);
    if (!isNum(t.priority) || t.priority < 0 || t.priority > LIMITS.maxPriority) errors.push('trigger:priority');
    if (!isNum(t.cooldownSec) || t.cooldownSec < 0 || t.cooldownSec > LIMITS.maxCooldownSec) errors.push('trigger:cooldownSec');
    if (typeof t.once !== 'boolean') errors.push('trigger:once');
    if (t.once && t.cooldownSec !== 0) errors.push('trigger:once-cooldown-conflict');
  }
  return { ok: errors.length === 0, errors };
}

export function getZoneAmbient(zoneId) {
  if (!ZONE_SET.has(zoneId)) return null;
  return ZONE_AMBIENT.find((a) => a.zoneId === zoneId) || null;
}

export function getBossLine(bossId, moment) {
  if (!BOSS_SET.has(bossId) || !MOMENT_SET.has(moment)) return null;
  return BOSS_DIALOGUE.find((d) => d.bossId === bossId && d.moment === moment) || null;
}

// 순수 계획: 이벤트 1건 → 발동할 트리거(우선순위순). firedOnceIds에 있는 1회 트리거 제외.
// 무효 이벤트는 빈 계획 + 오류 (대체 발동 없음).
export function planTriggers(event, firedOnceIds = []) {
  const e = snap(event);
  const fired = snap(firedOnceIds);
  if (!e || typeof e !== 'object' || Array.isArray(e) || !exactKeys(e, ['type', 'targetId'])) {
    return { ok: false, errors: ['event:shape'], plan: [] };
  }
  if (!TYPE_SET.has(e.type)) return { ok: false, errors: [`event:unregistered-type:${String(e.type)}`], plan: [] };
  if (!Array.isArray(fired) || fired.some((x) => !isStr(x))) return { ok: false, errors: ['firedOnceIds:invalid'], plan: [] };
  const firedSet = new Set(fired);
  const plan = QUEST_TRIGGERS
    .filter((t) => t.type === e.type && t.targetId === e.targetId)
    .filter((t) => !(t.once && firedSet.has(t.id)))
    .sort((a, b) => b.priority - a.priority)
    .map((t) => ({ triggerId: t.id, cue: t.cue, priority: t.priority, once: t.once, cooldownSec: t.cooldownSec }));
  return { ok: true, errors: [], plan };
}
