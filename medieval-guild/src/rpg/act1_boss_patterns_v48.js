// BBB5 — 1막 보스 아즈고라스 & 중간 정예 4종 패턴·예고 장판·페이즈 대사 팩 (v4.8)
// 순수 ES module. DOM/Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실제 판정·실기기 검증을 대체하지 않는다.
// 보스 정본 ID는 blood_lord(완료 기록 boss_defeat:blood_lord 공유), 표시 이름만 아즈고라스다.
export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only', integration: 'not-verified', device: 'not-verified',
});
export const BOSS_ID = 'blood_lord';
export const BOSS_COMPLETION_RECORD = 'boss_defeat:blood_lord';
export const ENCOUNTER_KINDS = Object.freeze(['boss', 'elite']);
export const ZONES = Object.freeze(['blood_wasteland', 'cursed_forest', 'catacombs', 'abyss_altar']);
export const TELEGRAPH_SHAPES = Object.freeze(['circle', 'cone', 'line', 'ring', 'cross', 'targeted']);
export const ELEMENTS = Object.freeze(['physical', 'blood', 'shadow', 'flame', 'frost', 'poison', 'arcane']);
export const DIALOGUE_TRIGGERS = Object.freeze(['intro', 'phase', 'enrage', 'death', 'player_down']);
export const CAPS = Object.freeze({
  damagePctBoss: 60, damagePctElite: 40, // 최대 체력 대비 1회 피해 상한(%)
  warnSecMin: 0.6, warnSecMax: 3, radiusMMax: 14, angleDegMax: 270,
  cooldownSecMin: 4, cooldownSecMax: 60, castSecMax: 4,
  enrageSecMin: 120, enrageSecMax: 600, hpPct: 100,
});
const KIND_SET = new Set(ENCOUNTER_KINDS), ZONE_SET = new Set(ZONES),
  SHAPE_SET = new Set(TELEGRAPH_SHAPES), ELEM_SET = new Set(ELEMENTS), TRIG_SET = new Set(DIALOGUE_TRIGGERS);

const P = (id, nameKo, phase, shape, element, warnSec, radiusM, angleDeg, damagePct, cooldownSec, castSec, lineKo) =>
  Object.freeze({ id, nameKo, phase, element, damagePct, cooldownSec, castSec, lineKo,
    telegraph: Object.freeze({ shape, warnSec, radiusM, angleDeg }) });
const D = (trigger, phase, lineKo) => Object.freeze({ trigger, phase, lineKo });
const E = (id, nameKo, kind, zone, level, enrageSec, phaseThresholds, patterns, dialogues) =>
  Object.freeze({ id, nameKo, kind, zone, level, enrageSec,
    phaseThresholds: Object.freeze(phaseThresholds), patterns: Object.freeze(patterns), dialogues: Object.freeze(dialogues) });

export const ENCOUNTERS = Object.freeze([
  E(BOSS_ID, '아즈고라스', 'boss', 'abyss_altar', 18, 360, [70, 40], [
    P('blood_lord_cleave', '피의 대검 베기', 1, 'cone', 'blood', 0.9, 6, 120, 25, 8, 1.0, '피로 갚아라!'),
    P('blood_lord_blood_pool', '피 웅덩이', 1, 'circle', 'blood', 1.4, 5, 360, 18, 14, 1.2, '대지가 너를 삼키리라.'),
    P('blood_lord_charge', '심연 돌진', 1, 'line', 'physical', 1.0, 12, 30, 30, 16, 0.8, '피할 곳은 없다!'),
    P('blood_lord_blood_rain', '핏빛 비', 2, 'targeted', 'blood', 1.6, 4, 360, 22, 18, 1.5, '하늘조차 피를 흘린다!'),
    P('blood_lord_ring_of_thorns', '가시 고리', 2, 'ring', 'shadow', 1.2, 9, 360, 28, 15, 1.0, '가까이 오면 찢기리라.'),
    P('blood_lord_summon_acolytes', '신도 소환', 2, 'circle', 'arcane', 2.0, 7, 360, 0, 45, 2.5, '일어나라, 나의 신도들아!'),
    P('blood_lord_abyss_cross', '심연 십자참', 3, 'cross', 'shadow', 1.5, 11, 90, 40, 20, 1.4, '심연이 너를 가른다!'),
    P('blood_lord_blood_nova', '피의 신성', 3, 'circle', 'blood', 2.2, 10, 360, 45, 30, 2.0, '모두 피로 돌아가라!'),
    P('blood_lord_frenzy_combo', '광란의 연격', 3, 'cone', 'physical', 0.8, 6, 150, 35, 12, 1.2, '죽어라, 죽어라, 죽어라!'),
  ], [
    D('intro', 1, '소금 냄새가 나는구나… 감히 심연의 제단에 발을 들였느냐.'),
    D('phase', 2, '좋다… 그 피, 제물로 바치기에 부족함이 없다!'),
    D('phase', 3, '봉인이…! 네놈, 정체가 무엇이냐!'),
    D('enrage', 3, '시간을 끌수록 네 무덤만 깊어진다!'),
    D('player_down', 1, '역시 인간은 약하구나.'),
    D('death', 3, '심연은… 아직… 끝나지… 않았다…'),
  ]),
  E('elite_blood_brute', '피투성이 거한', 'elite', 'blood_wasteland', 8, 240, [50], [
    P('brute_overhead_smash', '내려찍기', 1, 'circle', 'physical', 1.1, 4, 360, 22, 9, 1.0, '으아아!'),
    P('brute_sweep', '휩쓸기', 1, 'cone', 'physical', 0.8, 5, 140, 18, 7, 0.7, '비켜라!'),
    P('brute_berserk_flurry', '광폭 난타', 2, 'circle', 'blood', 1.0, 5, 360, 28, 14, 1.2, '피가 끓는다!'),
  ], [
    D('intro', 1, '뼈째로 으깨주마!'), D('phase', 2, '아프잖아… 더 세게 간다!'),
    D('enrage', 2, '도망치지 마라!'), D('death', 2, '으윽… 무겁다…'),
  ]),
  E('elite_cursed_stalker', '저주받은 추적자', 'elite', 'cursed_forest', 11, 240, [50], [
    P('stalker_pounce', '덮치기', 1, 'line', 'physical', 0.7, 9, 25, 20, 10, 0.6, '…찾았다.'),
    P('stalker_poison_spit', '독액 뱉기', 1, 'targeted', 'poison', 1.0, 3, 360, 15, 8, 0.8, '썩어라.'),
    P('stalker_shadow_clone', '그림자 분신', 2, 'circle', 'shadow', 1.3, 6, 360, 0, 30, 1.5, '어느 쪽이 진짜일까.'),
  ], [
    D('intro', 1, '숲은 내 사냥터다.'), D('phase', 2, '제법이군… 그림자를 부르겠다.'),
    D('enrage', 2, '끝을 보자.'), D('death', 2, '숲이… 나를… 버리는가…'),
  ]),
  E('elite_catacomb_warden', '카타콤 파수꾼', 'elite', 'catacombs', 14, 300, [50], [
    P('warden_soul_drain', '영혼 흡수', 1, 'targeted', 'shadow', 1.5, 4, 360, 18, 15, 1.6, '영혼을 내놓아라.'),
    P('warden_bone_wall', '뼈 벽 소환', 1, 'line', 'arcane', 1.2, 8, 40, 0, 25, 1.2, '망자들이 길을 막으리라.'),
    P('warden_frost_nova', '서리 폭발', 2, 'ring', 'frost', 1.4, 8, 360, 26, 16, 1.1, '얼어붙어라!'),
  ], [
    D('intro', 1, '산 자는 이곳에 발을 들일 수 없다.'), D('phase', 2, '파수꾼의 분노를 보아라!'),
    D('enrage', 2, '영원히 잠들어라!'), D('death', 2, '문이… 다시… 닫히는구나…'),
  ]),
  E('elite_ash_acolyte', '잿빛 신도장', 'elite', 'abyss_altar', 16, 300, [50], [
    P('acolyte_flame_pillar', '화염 기둥', 1, 'circle', 'flame', 1.2, 4, 360, 24, 11, 1.0, '불타올라라!'),
    P('acolyte_curse_mark', '저주 낙인', 1, 'targeted', 'shadow', 1.0, 3, 360, 12, 13, 0.9, '낙인이 찍혔다.'),
    P('acolyte_abyss_ritual', '심연 의식', 2, 'circle', 'arcane', 2.4, 9, 360, 32, 35, 2.8, '아즈고라스 님, 힘을 주소서!'),
  ], [
    D('intro', 1, '제단에 오를 자격이 있느냐.'), D('phase', 2, '의식을 완성하겠다!'),
    D('enrage', 2, '방해하지 마라!'), D('death', 2, '아즈고라스 님… 용서를…'),
  ]),
]);
export const ENCOUNTER_IDS = Object.freeze(ENCOUNTERS.map(e => e.id));
export const ELITE_IDS = Object.freeze(ENCOUNTERS.filter(e => e.kind === 'elite').map(e => e.id));
const ENC_SET = new Set(ENCOUNTER_IDS);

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
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isKo = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && /[가-힣]/.test(v);
const isId = v => typeof v === 'string' && /^[a-z][a-z0-9_]{2,63}$/.test(v);
const fail = error => Object.freeze({ ok: false, error });

function checkPattern(p, kind, phaseCount) {
  if (!isPlain(p) || !isId(p.id) || !isKo(p.nameKo, 24) || !isKo(p.lineKo, 60)) return 'pattern-identity';
  if (!isInt(p.phase, 1, phaseCount)) return 'pattern-phase';
  if (!ELEM_SET.has(p.element)) return 'pattern-element';
  const dmgCap = kind === 'boss' ? CAPS.damagePctBoss : CAPS.damagePctElite;
  if (!isNum(p.damagePct, 0, dmgCap)) return 'pattern-damage';
  if (!isNum(p.cooldownSec, CAPS.cooldownSecMin, CAPS.cooldownSecMax)) return 'pattern-cooldown';
  if (!isNum(p.castSec, 0, CAPS.castSecMax)) return 'pattern-cast';
  const t = p.telegraph;
  if (!isPlain(t) || !SHAPE_SET.has(t.shape)) return 'telegraph-shape';
  if (!isNum(t.warnSec, CAPS.warnSecMin, CAPS.warnSecMax)) return 'telegraph-warn';
  if (!isNum(t.radiusM, 0.5, CAPS.radiusMMax)) return 'telegraph-radius';
  if (!isNum(t.angleDeg, 10, 360)) return 'telegraph-angle';
  if ((t.shape === 'cone' || t.shape === 'line' || t.shape === 'cross') && t.angleDeg > CAPS.angleDegMax) return 'telegraph-angle-cap';
  // 예고 시간은 시전 시간 이상이어야 회피 가능(장판이 시전보다 늦게 뜨면 안 됨)
  if (t.warnSec < Math.min(p.castSec, CAPS.warnSecMin)) return 'telegraph-too-late';
  return null;
}

export function validateEncounter(input) {
  const s = snap(input); if (!s.ok) return fail('snapshot');
  const e = s.value;
  if (!isPlain(e) || !isId(e.id) || !isKo(e.nameKo, 24)) return fail('identity');
  if (!KIND_SET.has(e.kind) || !ZONE_SET.has(e.zone)) return fail('kind-zone');
  if (e.kind === 'boss' && e.id !== BOSS_ID) return fail('boss-id');
  if (!isInt(e.level, 1, 60)) return fail('level');
  if (!isNum(e.enrageSec, CAPS.enrageSecMin, CAPS.enrageSecMax)) return fail('enrage');
  if (!Array.isArray(e.phaseThresholds) || e.phaseThresholds.length < 1 || e.phaseThresholds.length > 4) return fail('thresholds');
  for (let i = 0; i < e.phaseThresholds.length; i++) {
    if (!isNum(e.phaseThresholds[i], 5, 95)) return fail('threshold-value');
    if (i > 0 && !(e.phaseThresholds[i] < e.phaseThresholds[i - 1])) return fail('threshold-order');
  }
  const phaseCount = e.phaseThresholds.length + 1;
  if (e.kind === 'boss' && phaseCount !== 3) return fail('boss-phases');
  if (!Array.isArray(e.patterns) || e.patterns.length < phaseCount) return fail('patterns');
  const pids = new Set(), perPhase = new Array(phaseCount).fill(0);
  for (const p of e.patterns) {
    const err = checkPattern(p, e.kind, phaseCount); if (err) return fail(err);
    if (pids.has(p.id)) return fail('pattern-dup'); pids.add(p.id);
    perPhase[p.phase - 1]++;
  }
  if (perPhase.some(n => n < 1)) return fail('phase-pattern-coverage');
  if (!Array.isArray(e.dialogues) || e.dialogues.length < 3) return fail('dialogues');
  const seenTrig = new Set();
  for (const d of e.dialogues) {
    if (!isPlain(d) || !TRIG_SET.has(d.trigger) || !isInt(d.phase, 1, phaseCount) || !isKo(d.lineKo, 80)) return fail('dialogue');
    const key = d.trigger + ':' + d.phase;
    if (seenTrig.has(key)) return fail('dialogue-dup'); seenTrig.add(key);
  }
  for (const need of ['intro', 'enrage', 'death']) if (!e.dialogues.some(d => d.trigger === need)) return fail('dialogue-coverage');
  for (let ph = 2; ph <= phaseCount; ph++) if (!e.dialogues.some(d => d.trigger === 'phase' && d.phase === ph)) return fail('dialogue-phase-coverage');
  return Object.freeze({ ok: true, id: e.id, phaseCount, patternCount: e.patterns.length });
}

export function validateCatalog(list = ENCOUNTERS) {
  const s = snap(list); if (!s.ok || !Array.isArray(s.value)) return fail('snapshot');
  const ids = new Set(); let bosses = 0, elites = 0;
  for (const e of s.value) {
    const v = validateEncounter(e); if (!v.ok) return v;
    if (ids.has(e.id)) return fail('dup'); ids.add(e.id);
    if (e.kind === 'boss') bosses++; else elites++;
  }
  if (bosses !== 1 || elites !== 4) return fail('composition');
  return Object.freeze({ ok: true, count: s.value.length, bosses, elites });
}

export function getEncounter(id) {
  if (typeof id !== 'string' || !ENC_SET.has(id)) return null;
  return ENCOUNTERS.find(e => e.id === id) || null;
}
export function listEncounters(kind) {
  if (kind === undefined) return ENCOUNTERS;
  if (!KIND_SET.has(kind)) return Object.freeze([]);
  return Object.freeze(ENCOUNTERS.filter(e => e.kind === kind));
}

// hpPct(0~100) → 현재 페이즈(1부터). 경계값은 낮은 페이즈 쪽(70% 도달 시 2페이즈).
export function phaseForHp(id, hpPct) {
  const e = getEncounter(id);
  if (!e || !isNum(hpPct, 0, CAPS.hpPct)) return fail('input');
  let phase = 1;
  for (const th of e.phaseThresholds) if (hpPct <= th) phase++;
  return Object.freeze({ ok: true, id, hpPct, phase, phaseCount: e.phaseThresholds.length + 1 });
}

// 한 프레임에 여러 경계를 넘어도 넘은 페이즈를 순서대로 한 번씩만 반환(대사 중복 방지).
export function planPhaseTransition(id, prevHpPct, nextHpPct) {
  const a = phaseForHp(id, prevHpPct), b = phaseForHp(id, nextHpPct);
  if (!a.ok || !b.ok) return fail('input');
  if (nextHpPct > prevHpPct) return fail('hp-increased'); // 회복은 페이즈 되돌림 없음
  const e = getEncounter(id), crossed = [];
  for (let ph = a.phase + 1; ph <= b.phase; ph++) {
    const d = e.dialogues.find(x => x.trigger === 'phase' && x.phase === ph);
    crossed.push(Object.freeze({ phase: ph, lineKo: d ? d.lineKo : null }));
  }
  return Object.freeze({ ok: true, id, fromPhase: a.phase, toPhase: b.phase, crossed: Object.freeze(crossed) });
}

// 현재 페이즈 패턴을 결정론 순환으로 고른다(직전 패턴 제외, rng 주입 시 그 값으로 선택).
export function planPattern(id, input) {
  const e = getEncounter(id); if (!e) return fail('unknown');
  const s = snap(input); if (!s.ok || !isPlain(s.value)) return fail('snapshot');
  const { hpPct, lastPatternId = null, elapsedSec = 0, roll = null } = s.value;
  const ph = phaseForHp(id, hpPct); if (!ph.ok) return fail('hp');
  if (!isNum(elapsedSec, 0, 86400)) return fail('elapsed');
  if (lastPatternId !== null && !isId(lastPatternId)) return fail('last');
  if (roll !== null && !isNum(roll, 0, 1)) return fail('roll');
  const pool = e.patterns.filter(p => p.phase === ph.phase);
  const candidates = pool.length > 1 ? pool.filter(p => p.id !== lastPatternId) : pool;
  const idx = roll === null ? 0 : Math.min(candidates.length - 1, Math.floor(roll * candidates.length));
  const p = candidates[idx];
  return Object.freeze({ ok: true, id, phase: ph.phase, enraged: elapsedSec >= e.enrageSec,
    pattern: p, telegraph: p.telegraph, lineKo: p.lineKo });
}

export function planDialogue(id, trigger, phase = 1) {
  const e = getEncounter(id);
  if (!e || !TRIG_SET.has(trigger) || !isInt(phase, 1, e.phaseThresholds.length + 1)) return fail('input');
  const d = e.dialogues.find(x => x.trigger === trigger && x.phase === phase)
    || e.dialogues.find(x => x.trigger === trigger);
  if (!d) return fail('no-line');
  return Object.freeze({ ok: true, id, trigger, phase: d.phase, lineKo: d.lineKo });
}
