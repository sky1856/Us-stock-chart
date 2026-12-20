// BBB4 · 1막 카타콤·피의 회랑·심연 제단 층별 비밀방/함정/기믹 데이터 (v4.8)
// 순수 ES module: DOM 없음, Math.random 없음. 숫자는 테스트 가설이며 본편 통합·실기기 미검증.
// 오염 입력은 descriptor 스냅샷으로 fail-closed 처리한다(접근자 getter 미실행).

export const VERIFICATION_LEVELS = Object.freeze({
  MODULE_QA: 'module_qa',
  MAIN_INTEGRATION: 'main_integration_unverified',
  REAL_DEVICE: 'real_device_unverified',
});

export const LAYERS = Object.freeze(['catacomb', 'blood_corridor', 'abyss_altar']);
export const KINDS = Object.freeze(['secret_room', 'trap', 'mechanism']);
export const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);

const LAYER_RULES = Object.freeze({
  catacomb: Object.freeze({ tier: 1, floors: [1, 2], dc: [8, 14], damageCap: 10, reward: [0, 80] }),
  blood_corridor: Object.freeze({ tier: 2, floors: [3, 4], dc: [12, 18], damageCap: 18, reward: [40, 160] }),
  abyss_altar: Object.freeze({ tier: 3, floors: [5, 5], dc: [16, 24], damageCap: 28, reward: [100, 320] }),
});

const TRIGGERS_BY_KIND = Object.freeze({
  secret_room: Object.freeze(['inspect', 'lever', 'torch']),
  trap: Object.freeze(['step', 'open', 'proximity']),
  mechanism: Object.freeze(['lever', 'rune', 'pressure_plate', 'altar_offering']),
});

const EFFECTS_BY_KIND = Object.freeze({
  secret_room: Object.freeze(['none', 'reveal_map', 'heal_spring']),
  trap: Object.freeze(['poison', 'bleed', 'slow', 'stun', 'curse']),
  mechanism: Object.freeze(['unlock_door', 'bridge_raise', 'spawn_elite', 'reveal_map']),
});

const ENTRY_KEYS = Object.freeze([
  'id', 'layer', 'floor', 'kind', 'nameKo', 'descKo', 'trigger', 'dc',
  'damagePct', 'effectId', 'requiredItemId', 'prerequisiteId',
  'rewardSilver', 'rewardItemId', 'once', 'telegraphMs', 'cooldownSec',
  'particlesDesktop', 'particlesMobile',
]);

// [id, layer, floor, kind, nameKo, descKo, trigger, dc, damagePct, effectId,
//  requiredItemId, prerequisiteId, rewardSilver, rewardItemId, telegraphMs, cooldownSec, particlesDesktop]
const ROWS = [
  // 카타콤 (1~2층)
  ['cat_secret_ossuary', 'catacomb', 1, 'secret_room', '납골당 뒤편 방', '해골 벽을 밀면 숨은 납골 방이 열린다.', 'inspect', 10, 0, 'reveal_map', null, null, 40, 'old_silver_coin', 0, 0, 40],
  ['cat_secret_torch', 'catacomb', 1, 'secret_room', '꺼진 횃불 통로', '횃불을 당기면 벽이 돌아가며 통로가 드러난다.', 'torch', 9, 0, 'none', null, null, 30, null, 0, 0, 30],
  ['cat_trap_darts', 'catacomb', 1, 'trap', '독침 벽', '발판을 밟으면 벽 구멍에서 독침이 쏟아진다.', 'step', 11, 8, 'poison', null, null, 0, null, 600, 20, 80],
  ['cat_trap_pit', 'catacomb', 2, 'trap', '무너지는 바닥', '갈라진 석판이 무너지며 아래층으로 떨어진다.', 'step', 12, 10, 'slow', null, null, 0, null, 800, 30, 60],
  ['cat_trap_chest', 'catacomb', 2, 'trap', '저주받은 관', '관을 열면 저주의 안개가 퍼져 나온다.', 'open', 13, 6, 'curse', null, null, 60, null, 500, 0, 90],
  ['cat_mech_gate', 'catacomb', 1, 'mechanism', '녹슨 쇠창살 레버', '레버를 당기면 쇠창살이 천천히 올라간다.', 'lever', 8, 0, 'unlock_door', null, null, 0, null, 0, 5, 20],
  ['cat_mech_rune', 'catacomb', 2, 'mechanism', '봉인 룬석', '룬석에 손을 대면 봉인문이 열린다.', 'rune', 14, 0, 'unlock_door', 'catacomb_rune_key', 'cat_mech_gate', 80, null, 0, 0, 120],
  ['cat_secret_spring', 'catacomb', 2, 'secret_room', '지하 샘물 방', '물소리를 따라가면 맑은 샘물이 있는 방이 있다.', 'inspect', 12, 0, 'heal_spring', null, null, 0, null, 0, 60, 50],
  // 피의 회랑 (3~4층)
  ['blood_secret_altar_nook', 'blood_corridor', 3, 'secret_room', '피 제단 틈새', '제단 뒤 틈새에 숨겨진 공물이 놓여 있다.', 'inspect', 15, 0, 'none', null, null, 120, 'blood_ruby_shard', 0, 0, 60],
  ['blood_secret_lever', 'blood_corridor', 4, 'secret_room', '사슬 뒤 비밀문', '사슬 뒤 레버를 당기면 비밀문이 열린다.', 'lever', 14, 0, 'reveal_map', null, null, 90, null, 0, 0, 40],
  ['blood_trap_blades', 'blood_corridor', 3, 'trap', '회전 칼날 복도', '복도를 지나면 벽에서 칼날이 튀어나온다.', 'proximity', 16, 15, 'bleed', null, null, 0, null, 700, 15, 140],
  ['blood_trap_blood_pool', 'blood_corridor', 3, 'trap', '끓는 피 웅덩이', '피 웅덩이가 끓어오르며 발을 묶는다.', 'step', 14, 12, 'slow', null, null, 0, null, 900, 25, 110],
  ['blood_trap_statue', 'blood_corridor', 4, 'trap', '울부짖는 석상', '석상의 울음소리가 정신을 흔든다.', 'proximity', 17, 10, 'stun', null, null, 0, null, 1000, 40, 100],
  ['blood_mech_bridge', 'blood_corridor', 3, 'mechanism', '피 수로 다리', '압력판을 밟으면 피 수로 위로 다리가 솟는다.', 'pressure_plate', 13, 0, 'bridge_raise', null, null, 40, null, 0, 10, 80],
  ['blood_mech_rune', 'blood_corridor', 4, 'mechanism', '혈룬 봉인', '혈룬을 순서대로 눌러야 봉인이 풀린다.', 'rune', 18, 0, 'unlock_door', 'blood_rune_key', 'blood_mech_bridge', 160, null, 0, 0, 160],
  ['blood_secret_spring', 'blood_corridor', 4, 'secret_room', '정화의 샘', '피 냄새 속에서도 맑게 솟는 정화의 샘이다.', 'torch', 16, 0, 'heal_spring', null, null, 40, null, 0, 90, 70],
  // 심연 제단 (5층)
  ['abyss_secret_vault', 'abyss_altar', 5, 'secret_room', '심연 금고', '제단 아래 숨겨진 금고에 고대 보물이 잠들어 있다.', 'inspect', 22, 0, 'none', null, null, 320, 'abyss_relic', 0, 0, 100],
  ['abyss_secret_map', 'abyss_altar', 5, 'secret_room', '별자리 지도방', '천장의 별자리가 던전 전체 지도를 비춘다.', 'torch', 20, 0, 'reveal_map', null, null, 150, null, 0, 0, 90],
  ['abyss_trap_void', 'abyss_altar', 5, 'trap', '공허 균열', '바닥 균열에서 공허의 기운이 솟구친다.', 'step', 21, 25, 'curse', null, null, 0, null, 1100, 45, 200],
  ['abyss_trap_spears', 'abyss_altar', 5, 'trap', '심연 창살', '제단 앞 창살이 사방에서 찔러 들어온다.', 'proximity', 23, 28, 'bleed', null, null, 0, null, 800, 30, 180],
  ['abyss_trap_whisper', 'abyss_altar', 5, 'trap', '심연의 속삭임', '속삭임이 이성을 마비시킨다.', 'proximity', 24, 18, 'stun', null, null, 0, null, 1200, 60, 120],
  ['abyss_mech_offering', 'abyss_altar', 5, 'mechanism', '제단 공물', '제단에 공물을 올리면 봉인문이 열린다.', 'altar_offering', 19, 0, 'unlock_door', 'abyss_offering', null, 100, null, 0, 0, 150],
  ['abyss_mech_elite_gate', 'abyss_altar', 5, 'mechanism', '정예 수호문', '문을 열면 정예 수호자가 깨어난다.', 'lever', 18, 0, 'spawn_elite', null, 'abyss_mech_offering', 200, null, 1500, 0, 160],
  ['abyss_secret_spring', 'abyss_altar', 5, 'secret_room', '여신의 눈물 샘', '어둠 속에서도 빛나는 여신의 눈물 샘이다.', 'inspect', 21, 0, 'heal_spring', null, null, 100, null, 0, 120, 80],
];

export const GIMMICKS = Object.freeze(ROWS.map((r) => Object.freeze({
  id: r[0], layer: r[1], floor: r[2], kind: r[3], nameKo: r[4], descKo: r[5],
  trigger: r[6], dc: r[7], damagePct: r[8], effectId: r[9],
  requiredItemId: r[10], prerequisiteId: r[11], rewardSilver: r[12],
  rewardItemId: r[13], once: r[3] !== 'trap' || r[0] === 'cat_trap_chest',
  telegraphMs: r[14], cooldownSec: r[15],
  particlesDesktop: r[16], particlesMobile: Math.floor(r[16] / 2),
})));

const fail = (reason) => Object.freeze({ ok: false, reason });

// descriptor 전용 스냅샷: 접근자(getter/setter)는 실행하지 않고 거부한다.
function snap(value, depth = 0) {
  if (depth > 6) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    const descs = Object.getOwnPropertyDescriptors(value);
    const out = [];
    for (let i = 0; i < value.length; i += 1) {
      const d = descs[String(i)];
      if (!d || !('value' in d)) return undefined; // sparse / accessor
      const v = snap(d.value, depth + 1);
      if (v === undefined) return undefined;
      out.push(v);
    }
    for (const k of Object.keys(descs)) {
      if (k !== 'length' && !/^(0|[1-9]\d*)$/.test(k)) return undefined;
    }
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const descs = Object.getOwnPropertyDescriptors(value);
    const out = {};
    for (const k of Object.keys(descs)) {
      const d = descs[k];
      if (!('value' in d)) return undefined; // getter 미실행
      const v = snap(d.value, depth + 1);
      if (v === undefined) return undefined;
      out[k] = v;
    }
    return out;
  }
  return undefined;
}

const isId = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{2,63}$/.test(v);
const isKo = (v, max) => typeof v === 'string' && v.length >= 2 && v.length <= max
  && /[가-힣]/.test(v) && /^[가-힣0-9 ·.,']+$/.test(v);
const isIntIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

export function validateGimmick(input) {
  const e = snap(input);
  if (!e || typeof e !== 'object' || Array.isArray(e)) return fail('invalid_entry');
  const keys = Object.keys(e).sort();
  if (keys.length !== ENTRY_KEYS.length || keys.some((k, i) => k !== [...ENTRY_KEYS].sort()[i])) {
    return fail('entry_keys');
  }
  if (!isId(e.id)) return fail('invalid_id');
  if (!LAYERS.includes(e.layer)) return fail('invalid_layer');
  if (!KINDS.includes(e.kind)) return fail('invalid_kind');
  const rule = LAYER_RULES[e.layer];
  if (!isIntIn(e.floor, rule.floors[0], rule.floors[1])) return fail('floor_layer_mismatch');
  if (!isKo(e.nameKo, 24) || !isKo(e.descKo, 90)) return fail('invalid_korean_text');
  if (!TRIGGERS_BY_KIND[e.kind].includes(e.trigger)) return fail('trigger_kind_mismatch');
  if (!EFFECTS_BY_KIND[e.kind].includes(e.effectId)) return fail('effect_kind_mismatch');
  if (!isIntIn(e.dc, rule.dc[0], rule.dc[1])) return fail('dc_out_of_band');
  if (e.kind === 'trap') {
    if (!isIntIn(e.damagePct, 1, rule.damageCap)) return fail('damage_out_of_band');
    if (!isIntIn(e.telegraphMs, 400, 2000)) return fail('telegraph_required');
  } else if (e.damagePct !== 0) return fail('non_trap_damage');
  if (e.requiredItemId !== null && !isId(e.requiredItemId)) return fail('invalid_required_item');
  if (e.prerequisiteId !== null && (!isId(e.prerequisiteId) || e.prerequisiteId === e.id)) {
    return fail('invalid_prerequisite');
  }
  if (!(e.rewardSilver === 0 && e.kind === 'trap')
    && !isIntIn(e.rewardSilver, rule.reward[0], rule.reward[1])) return fail('reward_out_of_band');
  if (e.kind === 'trap' && e.rewardSilver > 0 && e.once !== true) return fail('repeatable_trap_reward');
  if (e.rewardItemId !== null && !isId(e.rewardItemId)) return fail('invalid_reward_item');
  if (typeof e.once !== 'boolean') return fail('invalid_once');
  if (!isIntIn(e.telegraphMs, 0, 2000) || !isIntIn(e.cooldownSec, 0, 300)) return fail('invalid_timing');
  if (!isIntIn(e.particlesDesktop, 0, 240) || !isIntIn(e.particlesMobile, 0, 120)
    || e.particlesMobile > e.particlesDesktop) return fail('particle_budget');
  return Object.freeze({ ok: true, entry: Object.freeze(e) });
}

export function validateCatalog(input = GIMMICKS) {
  const list = snap(input);
  if (!Array.isArray(list) || list.length === 0 || list.length > 200) return fail('invalid_catalog');
  const ids = new Set();
  const coverage = new Map();
  for (const raw of list) {
    const v = validateGimmick(raw);
    if (!v.ok) return v;
    if (ids.has(v.entry.id)) return fail('duplicate_id');
    ids.add(v.entry.id);
    const key = `${v.entry.layer}:${v.entry.kind}`;
    coverage.set(key, (coverage.get(key) || 0) + 1);
  }
  for (const raw of list) {
    if (raw.prerequisiteId !== null) {
      const pre = list.find((x) => x.id === raw.prerequisiteId);
      if (!pre) return fail('prerequisite_missing');
      if (LAYER_RULES[pre.layer].tier > LAYER_RULES[raw.layer].tier) return fail('prerequisite_layer');
      if (pre.kind !== 'mechanism') return fail('prerequisite_kind');
    }
  }
  for (const layer of LAYERS) {
    for (const kind of KINDS) {
      if ((coverage.get(`${layer}:${kind}`) || 0) < 2) return fail('coverage_missing');
    }
  }
  return Object.freeze({ ok: true, count: list.length });
}

export function getGimmick(id) {
  if (!isId(id)) return null;
  return GIMMICKS.find((g) => g.id === id) || null;
}

export function listGimmicks(filter = {}) {
  const f = snap(filter);
  if (!f || typeof f !== 'object' || Array.isArray(f)) return Object.freeze([]);
  if (Object.keys(f).some((k) => k !== 'layer' && k !== 'kind')) return Object.freeze([]);
  if (f.layer !== undefined && !LAYERS.includes(f.layer)) return Object.freeze([]);
  if (f.kind !== undefined && !KINDS.includes(f.kind)) return Object.freeze([]);
  return Object.freeze(GIMMICKS.filter((g) =>
    (f.layer === undefined || g.layer === f.layer)
    && (f.kind === undefined || g.kind === f.kind)));
}

function planBase(input, kind) {
  const p = snap(input);
  if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('invalid_input');
  const g = getGimmick(p.gimmickId);
  if (!g) return fail('unknown_gimmick');
  if (g.kind !== kind) return fail('kind_mismatch');
  if (!isId(p.receiptId)) return fail('invalid_receipt');
  if (!Array.isArray(p.claimedReceiptIds) || p.claimedReceiptIds.length > 10000
    || p.claimedReceiptIds.some((x) => !isId(x))
    || new Set(p.claimedReceiptIds).size !== p.claimedReceiptIds.length) {
    return fail('invalid_claimed_receipts');
  }
  return { p, g, duplicate: p.claimedReceiptIds.includes(p.receiptId) };
}

const atomic = (receiptId) => Object.freeze({
  saveAtomically: Object.freeze(['gimmick_state', 'reward', 'receipt']),
  receiptId,
});

// 비밀방 발견: 지각(perception) >= dc 일 때만 공개, 보상은 영수증 1회.
export function planReveal(input) {
  const b = planBase(input, 'secret_room');
  if (!b.p) return b;
  if (!isIntIn(b.p.perception, 0, 40)) return fail('invalid_perception');
  if (b.duplicate) {
    return Object.freeze({ ok: true, revealed: true, duplicate: true, rewardSilver: 0, rewardItemId: null });
  }
  if (b.p.perception < b.g.dc) {
    return Object.freeze({ ok: true, revealed: false, reason: 'dc_not_met', rewardSilver: 0, rewardItemId: null });
  }
  return Object.freeze({
    ok: true, revealed: true, duplicate: false, effectId: b.g.effectId,
    rewardSilver: b.g.rewardSilver, rewardItemId: b.g.rewardItemId, ...atomic(b.p.receiptId),
  });
}

// 함정 발동: 피해·상태이상 1회(영수증), 반복 함정도 같은 영수증으로는 재발동 없음.
export function planTriggerTrap(input) {
  const b = planBase(input, 'trap');
  if (!b.p) return b;
  if (b.duplicate) {
    return Object.freeze({ ok: true, triggered: false, duplicate: true, damagePct: 0, effectId: 'none', rewardSilver: 0 });
  }
  return Object.freeze({
    ok: true, triggered: true, duplicate: false, damagePct: b.g.damagePct,
    effectId: b.g.effectId, telegraphMs: b.g.telegraphMs, cooldownSec: b.g.cooldownSec,
    rewardSilver: b.g.rewardSilver, rewardItemId: b.g.rewardItemId, ...atomic(b.p.receiptId),
  });
}

// 함정 해제: 결정론 판정(주사위 없음). 도적 +3. 실패 시 함정 발동으로 이어진다.
export function planDisarm(input) {
  const b = planBase(input, 'trap');
  if (!b.p) return b;
  if (!CLASSES.includes(b.p.classId)) return fail('invalid_class');
  if (!isIntIn(b.p.skillValue, 0, 40)) return fail('invalid_skill');
  if (b.duplicate) {
    return Object.freeze({ ok: true, disarmed: true, duplicate: true, damagePct: 0, rewardSilver: 0 });
  }
  const effective = b.p.skillValue + (b.p.classId === 'rogue' ? 3 : 0);
  if (effective >= b.g.dc) {
    return Object.freeze({
      ok: true, disarmed: true, duplicate: false, effective, damagePct: 0,
      rewardSilver: b.g.rewardSilver, rewardItemId: b.g.rewardItemId, ...atomic(b.p.receiptId),
    });
  }
  return Object.freeze({
    ok: true, disarmed: false, duplicate: false, effective, reason: 'dc_not_met',
    damagePct: b.g.damagePct, effectId: b.g.effectId, rewardSilver: 0, ...atomic(b.p.receiptId),
  });
}

// 기믹 작동: 선행 기믹·필요 아이템 대조 후 효과 적용, 영수증 1회.
export function planActivate(input) {
  const b = planBase(input, 'mechanism');
  if (!b.p) return b;
  if (!Array.isArray(b.p.solvedIds) || b.p.solvedIds.some((x) => !getGimmick(x))
    || new Set(b.p.solvedIds).size !== b.p.solvedIds.length) return fail('invalid_solved');
  if (!Array.isArray(b.p.itemIds) || b.p.itemIds.some((x) => !isId(x))
    || new Set(b.p.itemIds).size !== b.p.itemIds.length) return fail('invalid_items');
  if (b.duplicate) {
    return Object.freeze({ ok: true, activated: true, duplicate: true, effectId: 'none', rewardSilver: 0 });
  }
  if (b.g.prerequisiteId !== null && !b.p.solvedIds.includes(b.g.prerequisiteId)) {
    return Object.freeze({ ok: true, activated: false, reason: 'prerequisite_missing', rewardSilver: 0 });
  }
  if (b.g.requiredItemId !== null && !b.p.itemIds.includes(b.g.requiredItemId)) {
    return Object.freeze({ ok: true, activated: false, reason: 'required_item_missing', rewardSilver: 0 });
  }
  return Object.freeze({
    ok: true, activated: true, duplicate: false, effectId: b.g.effectId,
    rewardSilver: b.g.rewardSilver, rewardItemId: b.g.rewardItemId, ...atomic(b.p.receiptId),
  });
}
