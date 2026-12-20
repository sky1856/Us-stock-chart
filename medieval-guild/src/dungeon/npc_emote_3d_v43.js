// LL3 — 3D NPC 상호작용·축복 오라 모션 팩 v4.3 (데이터 정의 모듈)
// 순수 ES module: DOM 없음, Math.random 없음. 모든 수치는 테스트 가설이며
// 실제 로드/렌더/판정 검증이 아니다 (VERIFICATION_LEVELS 참조).
// 대상: 대장장이·상인·여관주인·초코 여신 — 접근/대화 시 고개 돌림·손짓·
// 축복/강화 오라 모션 타이밍 규격.

export const VERIFICATION_LEVELS = Object.freeze({
  DATA_DEFINITION: 'data_definition',
  LOAD: 'load',
  RENDER: 'render',
  JUDGMENT: 'judgment',
});

export const MODULE_VERIFICATION = Object.freeze({
  level: VERIFICATION_LEVELS.DATA_DEFINITION,
  loadVerified: false,
  renderVerified: false,
  judgmentVerified: false,
  numbersAreTestHypotheses: true,
});

// 오라 발광에 허용하는 v4.3 STD 재질 코드 부분집합.
export const AURA_STD_CODES = Object.freeze(['RUNE_GLOW', 'GOLD_TRIM']);

// 상호작용 단계: 멀리서 대기 → 접근 감지 → 인사 → 대화 → 축복/강화 → 작별.
export const INTERACTION_PHASES = Object.freeze([
  'idle', 'approach', 'greet', 'talk', 'bless', 'farewell',
]);

const DISPOSE = Object.freeze({
  sharedCache: 'preserve',
  instanceOwned: 'dispose_exactly_once',
  unknownOwnership: 'fail_closed_preserve',
});

function freezeMotion(m) {
  return Object.freeze({ deterministic: true, ...m });
}

function npc(def) {
  return Object.freeze({
    originY: 0,
    dispose: DISPOSE,
    verification: MODULE_VERIFICATION,
    ...def,
    headTurn: Object.freeze({ ...def.headTurn }),
    motions: Object.freeze(def.motions.map(freezeMotion)),
    aura: def.aura ? Object.freeze({
      ...def.aura,
      budget: Object.freeze({
        desktop: Object.freeze({ ...def.aura.budget.desktop }),
        mobile: Object.freeze({ ...def.aura.budget.mobile }),
      }),
    }) : null,
  });
}

// 모션 타이밍 규격: startSec <= peakSec <= endSec, loop면 periodSec > 0.
// headYawDeg/headPitchDeg는 해당 모션에서 고개가 향하는 목표 각도(도),
// gestureAmp는 손짓 진폭(0~1 정규화), auraIntensity는 오라 세기(0~1).
export const NPC_EMOTES = Object.freeze([
  npc({
    id: 'blacksmith', nameKo: '대장장이', nameEn: 'Blacksmith',
    role: 'forge', station: 'smithy',
    description: '모루 앞 대장장이. 접근하면 망치를 내려놓고 고개를 돌려 맞이하고, 강화 시 불티 오라가 오른다.',
    approachRadiusM: 4.5, greetRadiusM: 2.2, talkRadiusM: 1.6,
    headTurn: { maxYawDeg: 55, maxPitchDeg: 18, responseSec: 0.35, ease: 'ease_out_cubic' },
    motions: [
      { id: 'idle_hammer', phase: 'idle', loop: true, startSec: 0, peakSec: 0.45, endSec: 0.9, periodSec: 0.9, headYawDeg: 0, headPitchDeg: 14, gestureAmp: 0.85, auraIntensity: 0 },
      { id: 'approach_look', phase: 'approach', loop: false, startSec: 0, peakSec: 0.35, endSec: 0.6, periodSec: 0, headYawDeg: 40, headPitchDeg: 4, gestureAmp: 0.1, auraIntensity: 0 },
      { id: 'greet_nod', phase: 'greet', loop: false, startSec: 0, peakSec: 0.3, endSec: 0.8, periodSec: 0, headYawDeg: 0, headPitchDeg: 10, gestureAmp: 0.3, auraIntensity: 0 },
      { id: 'talk_gesture', phase: 'talk', loop: true, startSec: 0, peakSec: 0.8, endSec: 1.6, periodSec: 1.6, headYawDeg: 6, headPitchDeg: 2, gestureAmp: 0.45, auraIntensity: 0 },
      { id: 'enhance_aura', phase: 'bless', loop: false, startSec: 0, peakSec: 1.1, endSec: 2.4, periodSec: 0, headYawDeg: 0, headPitchDeg: 16, gestureAmp: 1, auraIntensity: 1 },
      { id: 'farewell_wave', phase: 'farewell', loop: false, startSec: 0, peakSec: 0.4, endSec: 1.0, periodSec: 0, headYawDeg: 12, headPitchDeg: 0, gestureAmp: 0.6, auraIntensity: 0 },
    ],
    aura: {
      kind: 'enhance', stdCode: 'RUNE_GLOW', colorRole: 'forge_ember',
      radiusM: 1.4, ringCount: 2, pulseHz: 1.6, durationSec: 2.4,
      budget: { desktop: { particles: 160, meshes: 3 }, mobile: { particles: 64, meshes: 2 } },
    },
  }),
  npc({
    id: 'merchant', nameKo: '상인', nameEn: 'Merchant',
    role: 'trade', station: 'market_stall',
    description: '노점 상인. 접근하면 양손을 벌려 맞이하고 대화 중 손짓이 크다. 축복 오라는 없음.',
    approachRadiusM: 5.0, greetRadiusM: 2.6, talkRadiusM: 1.8,
    headTurn: { maxYawDeg: 65, maxPitchDeg: 14, responseSec: 0.28, ease: 'ease_out_cubic' },
    motions: [
      { id: 'idle_ledger', phase: 'idle', loop: true, startSec: 0, peakSec: 1.2, endSec: 2.4, periodSec: 2.4, headYawDeg: -18, headPitchDeg: 12, gestureAmp: 0.25, auraIntensity: 0 },
      { id: 'approach_look', phase: 'approach', loop: false, startSec: 0, peakSec: 0.28, endSec: 0.5, periodSec: 0, headYawDeg: 45, headPitchDeg: 0, gestureAmp: 0.2, auraIntensity: 0 },
      { id: 'greet_open_arms', phase: 'greet', loop: false, startSec: 0, peakSec: 0.4, endSec: 1.0, periodSec: 0, headYawDeg: 0, headPitchDeg: -4, gestureAmp: 0.95, auraIntensity: 0 },
      { id: 'talk_gesture', phase: 'talk', loop: true, startSec: 0, peakSec: 0.6, endSec: 1.2, periodSec: 1.2, headYawDeg: 8, headPitchDeg: 0, gestureAmp: 0.8, auraIntensity: 0 },
      { id: 'farewell_bow', phase: 'farewell', loop: false, startSec: 0, peakSec: 0.5, endSec: 1.1, periodSec: 0, headYawDeg: 0, headPitchDeg: 14, gestureAmp: 0.4, auraIntensity: 0 },
    ],
    aura: null,
  }),
  npc({
    id: 'innkeeper', nameKo: '여관주인', nameEn: 'Innkeeper',
    role: 'rest', station: 'tavern_counter',
    description: '여관 카운터 주인. 잔을 닦다 접근하면 고개를 들고, 휴식 축복 시 따뜻한 오라가 번진다.',
    approachRadiusM: 4.0, greetRadiusM: 2.0, talkRadiusM: 1.5,
    headTurn: { maxYawDeg: 50, maxPitchDeg: 16, responseSec: 0.4, ease: 'ease_in_out_quad' },
    motions: [
      { id: 'idle_polish', phase: 'idle', loop: true, startSec: 0, peakSec: 0.7, endSec: 1.4, periodSec: 1.4, headYawDeg: 10, headPitchDeg: 10, gestureAmp: 0.5, auraIntensity: 0 },
      { id: 'approach_look', phase: 'approach', loop: false, startSec: 0, peakSec: 0.4, endSec: 0.7, periodSec: 0, headYawDeg: 35, headPitchDeg: 2, gestureAmp: 0.15, auraIntensity: 0 },
      { id: 'greet_smile_nod', phase: 'greet', loop: false, startSec: 0, peakSec: 0.35, endSec: 0.9, periodSec: 0, headYawDeg: 0, headPitchDeg: 8, gestureAmp: 0.35, auraIntensity: 0 },
      { id: 'talk_gesture', phase: 'talk', loop: true, startSec: 0, peakSec: 0.9, endSec: 1.8, periodSec: 1.8, headYawDeg: -6, headPitchDeg: 2, gestureAmp: 0.5, auraIntensity: 0 },
      { id: 'rest_blessing', phase: 'bless', loop: false, startSec: 0, peakSec: 1.4, endSec: 3.0, periodSec: 0, headYawDeg: 0, headPitchDeg: -6, gestureAmp: 0.7, auraIntensity: 0.8 },
      { id: 'farewell_wave', phase: 'farewell', loop: false, startSec: 0, peakSec: 0.4, endSec: 1.0, periodSec: 0, headYawDeg: 10, headPitchDeg: 0, gestureAmp: 0.55, auraIntensity: 0 },
    ],
    aura: {
      kind: 'rest', stdCode: 'GOLD_TRIM', colorRole: 'warm_hearth',
      radiusM: 1.8, ringCount: 1, pulseHz: 0.8, durationSec: 3.0,
      budget: { desktop: { particles: 110, meshes: 2 }, mobile: { particles: 48, meshes: 2 } },
    },
  }),
  npc({
    id: 'choco_goddess', nameKo: '초코 여신', nameEn: 'Choco Goddess',
    role: 'blessing', station: 'shrine',
    description: '신전의 초코 여신. 느리고 우아한 고개 돌림, 축복 시 금빛 오라 링이 겹쳐 퍼진다.',
    approachRadiusM: 6.0, greetRadiusM: 3.0, talkRadiusM: 2.2,
    headTurn: { maxYawDeg: 45, maxPitchDeg: 20, responseSec: 0.7, ease: 'ease_in_out_quad' },
    motions: [
      { id: 'idle_float', phase: 'idle', loop: true, startSec: 0, peakSec: 2.0, endSec: 4.0, periodSec: 4.0, headYawDeg: 0, headPitchDeg: -8, gestureAmp: 0.15, auraIntensity: 0.25 },
      { id: 'approach_look', phase: 'approach', loop: false, startSec: 0, peakSec: 0.7, endSec: 1.2, periodSec: 0, headYawDeg: 30, headPitchDeg: 6, gestureAmp: 0.1, auraIntensity: 0.35 },
      { id: 'greet_bless_gesture', phase: 'greet', loop: false, startSec: 0, peakSec: 0.8, endSec: 1.8, periodSec: 0, headYawDeg: 0, headPitchDeg: 6, gestureAmp: 0.65, auraIntensity: 0.6 },
      { id: 'talk_gesture', phase: 'talk', loop: true, startSec: 0, peakSec: 1.5, endSec: 3.0, periodSec: 3.0, headYawDeg: 5, headPitchDeg: 4, gestureAmp: 0.4, auraIntensity: 0.4 },
      { id: 'divine_blessing', phase: 'bless', loop: false, startSec: 0, peakSec: 1.8, endSec: 4.0, periodSec: 0, headYawDeg: 0, headPitchDeg: -12, gestureAmp: 1, auraIntensity: 1 },
      { id: 'farewell_fade', phase: 'farewell', loop: false, startSec: 0, peakSec: 0.9, endSec: 2.0, periodSec: 0, headYawDeg: 0, headPitchDeg: -10, gestureAmp: 0.3, auraIntensity: 0.5 },
    ],
    aura: {
      kind: 'divine', stdCode: 'RUNE_GLOW', colorRole: 'divine_gold',
      radiusM: 2.6, ringCount: 3, pulseHz: 0.6, durationSec: 4.0,
      budget: { desktop: { particles: 240, meshes: 4 }, mobile: { particles: 96, meshes: 3 } },
    },
  }),
]);

export const NPC_IDS = Object.freeze(NPC_EMOTES.map((x) => x.id));

export function listNpcEmotes() {
  return NPC_EMOTES;
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function getNpcEmote(id) {
  if (typeof id !== 'string') return null;
  for (const x of NPC_EMOTES) if (x.id === id) return x;
  return null;
}

export function getMotion(npcId, motionId) {
  const n = getNpcEmote(npcId);
  if (!n || typeof motionId !== 'string') return null;
  for (const m of n.motions) if (m.id === motionId) return m;
  return null;
}

// 접근 거리로 현재 상호작용 단계를 정한다. 오염 입력은 null(fail-closed).
export function phaseForDistance(npcId, distanceM) {
  const n = getNpcEmote(npcId);
  if (!n || !isFiniteNumber(distanceM) || distanceM < 0) return null;
  if (distanceM <= n.talkRadiusM) return 'talk';
  if (distanceM <= n.greetRadiusM) return 'greet';
  if (distanceM <= n.approachRadiusM) return 'approach';
  return 'idle';
}

function validateMotion(n, m, errors) {
  if (!isPlainObject(m)) { errors.push('motion:not-plain-object'); return; }
  if (typeof m.id !== 'string' || m.id.length === 0) errors.push('motion:bad-id');
  if (!INTERACTION_PHASES.includes(m.phase)) errors.push(`motion:bad-phase:${String(m.phase)}`);
  if (typeof m.loop !== 'boolean') errors.push('motion:bad-loop');
  for (const k of ['startSec', 'peakSec', 'endSec', 'periodSec',
    'headYawDeg', 'headPitchDeg', 'gestureAmp', 'auraIntensity']) {
    if (!isFiniteNumber(m[k])) errors.push(`motion:non-finite:${k}`);
  }
  if (errors.length > 0) return;
  if (!(m.startSec >= 0 && m.startSec <= m.peakSec && m.peakSec <= m.endSec)) {
    errors.push('motion:timing-order');
  }
  if (m.loop && !(m.periodSec > 0)) errors.push('motion:loop-period');
  if (!m.loop && m.periodSec !== 0) errors.push('motion:oneshot-period');
  if (Math.abs(m.headYawDeg) > n.headTurn.maxYawDeg) errors.push('motion:yaw-over-max');
  if (Math.abs(m.headPitchDeg) > n.headTurn.maxPitchDeg) errors.push('motion:pitch-over-max');
  if (m.gestureAmp < 0 || m.gestureAmp > 1) errors.push('motion:gesture-range');
  if (m.auraIntensity < 0 || m.auraIntensity > 1) errors.push('motion:aura-range');
  if (m.auraIntensity > 0 && !n.aura) errors.push('motion:aura-without-aura-spec');
}

function validateNpc(n, errors) {
  if (!isPlainObject(n)) { errors.push('npc:not-plain-object'); return; }
  if (typeof n.id !== 'string' || n.id.length === 0) errors.push('npc:bad-id');
  for (const k of ['nameKo', 'nameEn', 'role', 'station', 'description']) {
    if (typeof n[k] !== 'string' || n[k].length === 0) errors.push(`npc:bad-${k}`);
  }
  for (const k of ['approachRadiusM', 'greetRadiusM', 'talkRadiusM']) {
    if (!isFiniteNumber(n[k]) || n[k] <= 0) errors.push(`npc:bad-radius:${k}`);
  }
  if (isFiniteNumber(n.approachRadiusM) && isFiniteNumber(n.greetRadiusM)
    && isFiniteNumber(n.talkRadiusM)
    && !(n.talkRadiusM < n.greetRadiusM && n.greetRadiusM < n.approachRadiusM)) {
    errors.push('npc:radius-order');
  }
  if (!isPlainObject(n.headTurn)) {
    errors.push('npc:bad-headTurn');
    return;
  }
  for (const k of ['maxYawDeg', 'maxPitchDeg', 'responseSec']) {
    if (!isFiniteNumber(n.headTurn[k]) || n.headTurn[k] <= 0) {
      errors.push(`npc:bad-headTurn:${k}`);
    }
  }
  if (n.headTurn.maxYawDeg > 90) errors.push('npc:yaw-max-over-90');
  if (!Array.isArray(n.motions) || n.motions.length === 0) {
    errors.push('npc:motions-not-array');
    return;
  }
  const motionIds = new Set();
  for (let i = 0; i < n.motions.length; i++) {
    if (!(i in n.motions)) { errors.push('motion:sparse-slot'); continue; }
    const m = n.motions[i];
    if (isPlainObject(m) && typeof m.id === 'string') {
      if (motionIds.has(m.id)) errors.push(`motion:duplicate-id:${m.id}`);
      motionIds.add(m.id);
    }
    validateMotion(n, m, errors);
  }
  // 필수 단계 모션 존재: idle/approach/greet/talk/farewell.
  const phases = new Set();
  for (let i = 0; i < n.motions.length; i++) {
    const m = n.motions[i];
    if (isPlainObject(m) && typeof m.phase === 'string') phases.add(m.phase);
  }
  for (const p of ['idle', 'approach', 'greet', 'talk', 'farewell']) {
    if (!phases.has(p)) errors.push(`npc:missing-phase:${p}`);
  }
  if (n.aura !== null && n.aura !== undefined) {
    const a = n.aura;
    if (!isPlainObject(a)) { errors.push('aura:not-plain-object'); return; }
    if (!AURA_STD_CODES.includes(a.stdCode)) errors.push('aura:bad-stdCode');
    for (const k of ['radiusM', 'pulseHz', 'durationSec']) {
      if (!isFiniteNumber(a[k]) || a[k] <= 0) errors.push(`aura:bad-${k}`);
    }
    if (!Number.isInteger(a.ringCount) || a.ringCount < 1) errors.push('aura:bad-ringCount');
    if (!isPlainObject(a.budget) || !isPlainObject(a.budget.desktop)
      || !isPlainObject(a.budget.mobile)) {
      errors.push('aura:bad-budget');
      return;
    }
    for (const tier of ['desktop', 'mobile']) {
      for (const k of ['particles', 'meshes']) {
        if (!Number.isInteger(a.budget[tier][k]) || a.budget[tier][k] < 0) {
          errors.push(`aura:bad-budget:${tier}:${k}`);
        }
      }
    }
    if (a.budget.mobile.particles > a.budget.desktop.particles) {
      errors.push('aura:mobile-over-desktop');
    }
    if (a.budget.mobile.meshes > a.budget.desktop.meshes) {
      errors.push('aura:mobile-over-desktop:meshes');
    }
    if (!phases.has('bless')) errors.push('aura:without-bless-motion');
  }
}

// 전체 목록 검증. 오염 입력(null/undefined/sparse/비배열/비유한)은
// 예외 없이 ok:false + 오류 배열로 거부한다(fail-closed).
export function validateNpcEmotes(list) {
  const errors = [];
  if (!Array.isArray(list)) return { ok: false, errors: ['list:not-array'] };
  if (list.length === 0) return { ok: false, errors: ['list:empty'] };
  const ids = new Set();
  for (let i = 0; i < list.length; i++) {
    if (!(i in list)) { errors.push('list:sparse-slot'); continue; }
    const n = list[i];
    if (isPlainObject(n) && typeof n.id === 'string') {
      if (ids.has(n.id)) errors.push(`npc:duplicate-id:${n.id}`);
      ids.add(n.id);
    }
    validateNpc(n, errors);
  }
  return { ok: errors.length === 0, errors };
}

// 결정론 모션 샘플: tSec 시점의 진행률(0~1)과 보간된 고개 각도/손짓/오라.
// 오염 입력·비유한·과대 시간은 null(fail-closed).
export function sampleMotion(npcId, motionId, tSec) {
  const m = getMotion(npcId, motionId);
  if (!m || !isFiniteNumber(tSec) || tSec < 0) return null;
  const span = m.endSec - m.startSec;
  if (!(span > 0)) return null;
  let local = tSec;
  if (m.loop) {
    if (!(m.periodSec > 0)) return null;
    local = tSec % m.periodSec;
    if (!Number.isFinite(local)) return null;
  } else if (local > m.endSec) {
    local = m.endSec;
  }
  const progress = Math.min(1, Math.max(0, (local - m.startSec) / span));
  // peak에서 최대가 되는 삼각 가중치.
  const peakProgress = (m.peakSec - m.startSec) / span;
  let weight;
  if (peakProgress <= 0 || peakProgress >= 1) {
    weight = progress;
  } else if (progress <= peakProgress) {
    weight = progress / peakProgress;
  } else {
    weight = 1 - (progress - peakProgress) / (1 - peakProgress);
  }
  const result = {
    npcId,
    motionId,
    phase: m.phase,
    progress,
    weight,
    headYawDeg: m.headYawDeg * weight,
    headPitchDeg: m.headPitchDeg * weight,
    gestureAmp: m.gestureAmp * weight,
    auraIntensity: m.auraIntensity * weight,
  };
  for (const k of ['progress', 'weight', 'headYawDeg', 'headPitchDeg',
    'gestureAmp', 'auraIntensity']) {
    if (!Number.isFinite(result[k])) return null;
  }
  return result;
}

// 오라 예산 계획. 오라 없는 NPC/오염 tier는 null.
export function planAura(npcId, tier) {
  const n = getNpcEmote(npcId);
  if (!n || !n.aura) return null;
  if (tier !== 'desktop' && tier !== 'mobile') return null;
  const b = n.aura.budget[tier];
  return {
    npcId,
    tier,
    kind: n.aura.kind,
    stdCode: n.aura.stdCode,
    radiusM: n.aura.radiusM,
    ringCount: n.aura.ringCount,
    particles: b.particles,
    meshes: b.meshes,
    durationSec: n.aura.durationSec,
  };
}

// dispose 계획: 공유 캐시는 보존, 인스턴스 소유분만 정확히 1회 해제.
// 동일 id에 shared/unknown이 하나라도 섞이면 순서와 무관하게 보존(fail-closed).
export function planDispose(resources) {
  if (!Array.isArray(resources)) return null;
  const byId = new Map();
  for (let i = 0; i < resources.length; i++) {
    if (!(i in resources)) return null;
    const r = resources[i];
    if (!isPlainObject(r) || typeof r.id !== 'string' || r.id.length === 0) return null;
    if (r.ownership !== 'instance' && r.ownership !== 'shared'
      && r.ownership !== 'unknown') return null;
    const prev = byId.get(r.id);
    if (prev === undefined) {
      byId.set(r.id, r.ownership);
    } else if (prev !== r.ownership) {
      // 충돌 시 보존 쪽(shared)으로 승격 — 순서 무관.
      byId.set(r.id, 'shared');
    }
  }
  const dispose = [];
  const preserve = [];
  for (const [id, ownership] of byId) {
    if (ownership === 'instance') dispose.push(id);
    else preserve.push(id);
  }
  return { dispose, preserve };
}
