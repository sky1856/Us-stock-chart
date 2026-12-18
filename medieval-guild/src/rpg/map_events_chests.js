// map_events_chests.js — 야외 필드 이벤트·상자 (모듈 V, MUSE)
// 피의 황야·저주받은 숲·지옥 황무지 3필드용 황금 보물상자 /
// 저주받은 궤짝(타임어택 웨이브 방어) / 돌발 웨이브 이벤트의
// 멱등 보상 판정 엔진. 순수 ES 모듈, DOM 없음, Math.random 없음.
//
// 배정 7843966164, DOT 조건 7843989788:
// - 기존 world_events.js의 저주 상자와 같은 이벤트를 이중 지급하지
//   않도록 완료 ID·정산 경로를 공유한다. 이 모듈은 별도 수령 원장을
//   만들지 않고, world_events 저장본과 같은 모양의 상태
//   { silver, claimedEventIds } 위에 이벤트 기록만 얹는다.
//   완료 시 settlement descriptor를 발급하며 descriptor.eventId ===
//   descriptor.completionId === 이벤트 ID 그 자체다. 따라서
//     (a) world_events.settleWorldEventReward(save, descriptor.eventId,
//         descriptor) 로 먼저 정산하면 같은 ID가 claimedEventIds에
//         들어가 이 모듈의 settleMapEventDescriptor는 은화·장비
//         추가 지급 0으로 거부하고,
//     (b) 이 모듈로 먼저 정산해도 같은 ID가 claimedEventIds에 들어가
//         world_events 쪽 재전송은 already_claimed로 막힌다.
//   장비는 descriptor.equipment에 실리며, 어느 경로로 정산하든
//   정산이 ok일 때만 1회 지급해야 한다(이 모듈 정산은 은화·장비·
//   claimedEventIds를 한 번에 반영한다).
// - 제한 시간 초과·필드 이탈·재접속 재전송에는 은화와 장비 둘 다
//   추가되지 않는다. 초과/이탈한 이벤트는 종료 상태(expired/
//   abandoned)로 고정되어 같은 ID로 되살릴 수 없고, 완료 후
//   재접속·재전송은 저장된 descriptor를 그대로 돌려줄 뿐
//   재굴림·재지급하지 않는다.
// - 은화 잔액은 유한 비음수 소수를 그대로 보존한다(내림·반올림·
//   0 취급 금지, plain 덧셈만). 음수/NaN/Infinity/비숫자 잔액·
//   보상·위조 상태는 원본 참조 무변경으로 거부한다.
//
// 판정 규약:
// - 시간은 호출자가 주는 단조 시계 nowMs(유한, 0 이상)만 쓴다.
//   마감 경계는 포함이다: nowMs === deadlineMs 완료 인정,
//   deadlineMs를 넘긴 첫 행동에서 만료 확정·무지급.
//   이벤트별 워터마크(lastSeenMs)보다 과거 시각이 오면 유효 시각을
//   워터마크로 고정해 시계 되돌리기로 마감을 늘릴 수 없다.
// - 보상은 스폰 시점에 결정론 RNG(함수형 rng() 또는 {next()})로
//   굴려 rolls를 기록하고, descriptor는 rolls에서 파생한다.
//   완료·재접속·재전송에서 다시 굴리지 않으며, rolls와 맞지 않는
//   위조 descriptor(은화 부풀리기 등)는 descriptor_mismatch로
//   거부한다. RNG가 없거나 NaN/범위 밖/예외면 invalid_rng로
//   거부하고 이벤트를 만들지 않는다.
// - 웨이브 처치는 killId 단위로 멱등이다. 같은 killId 재전송은
//   처치 수를 늘리지 않고, 마감 뒤 처치는 세지 않는다.
// - DOT 보완 7845274622: 같은 필드에 활성 궤짝이 2개여도 같은
//   killId를 양쪽에 적립할 수 없다. 웨이브가 시작될 때 이 모듈이
//   이벤트 ID를 박은 웨이브 몬스터 ID 명단(waveMonsterIds,
//   `${eventId}:wave:${n}`)을 발급하고, 전투는 그 ID로 몬스터를
//   스폰해 처치 시 killId로 그대로 보고해야 한다. 명단에 없는
//   임의 처치(unknown_wave_monster), 다른 이벤트 명단의 몬스터
//   (kill_event_mismatch), 이미 다른 이벤트에 적립된 killId
//   (kill_already_credited)는 상태 무변경·무지급으로 거부한다.
//   명단과 killIds는 저장본에 남아 재접속(JSON 왕복) 뒤에도
//   두 번째 적립이 카운트·보상을 바꾸지 못하고, 위조 저장본에서
//   같은 killId가 두 이벤트에 있으면 상태 검증 자체가 실패한다.
// - 같은 eventId는 종료 상태 포함해 재사용할 수 없다
//   (duplicate_event_id). 이미 claimedEventIds에 있는 ID로는
//   스폰 자체가 막힌다(already_claimed) — world_events에서 이미
//   정산한 저주 상자를 이 모듈로 다시 파밍할 수 없다.
// - 본편 연결 시 완료 판정은 실제 전투 결과에만 연결해야 한다.
//   이 모듈 원장은 입력을 중복 처리하지 않을 뿐 실제 처치를
//   검증하는 경로가 아니다. 수치는 테스트 가설이다.

export const MAP_EVENTS_STATE_KIND = 'map_events_chests';
export const MAP_EVENTS_STATE_VERSION = 1;
export const MAP_EVENT_DESCRIPTOR_VERSION = 1;

// 필드 3종. silverMultiplier는 보상 은화에, waveBonus는 웨이브
// 요구 처치 수에 더해진다.
export const MAP_EVENT_FIELDS = Object.freeze({
  blood_wastes: Object.freeze({
    id: 'blood_wastes', name: '피의 황야',
    silverMultiplier: 1, waveBonus: 0,
  }),
  cursed_forest: Object.freeze({
    id: 'cursed_forest', name: '저주받은 숲',
    silverMultiplier: 1.25, waveBonus: 2,
  }),
  hell_wasteland: Object.freeze({
    id: 'hell_wasteland', name: '지옥 황무지',
    silverMultiplier: 1.6, waveBonus: 4,
  }),
});
export const MAP_EVENT_FIELD_IDS = Object.freeze(Object.keys(MAP_EVENT_FIELDS));

// 이벤트 3종.
// - golden_chest: 열면 즉시 완료. 열지 않고 despawnMs를 넘기거나
//   필드를 떠나면 무지급 종료. 장비 확정 지급.
// - cursed_chest: 열면 저주와 함께 웨이브 방어 시작. waveMs 안에
//   waveKills 처치를 채워야 완료. 초과/이탈 시 무지급(저주는 남음).
// - sudden_wave: 스폰 즉시 웨이브 시작. waveMs 안에 waveKills 처치.
export const MAP_EVENT_KINDS = Object.freeze({
  golden_chest: Object.freeze({
    id: 'golden_chest', name: '황금 보물상자',
    despawnMs: 120000, waveMs: 0, waveKills: 0,
    silverMin: 500, silverMax: 900,
    equipment: Object.freeze({ guaranteed: true, rareBelow: 0.7, epicBelow: 0.95 }),
  }),
  cursed_chest: Object.freeze({
    id: 'cursed_chest', name: '저주받은 궤짝',
    despawnMs: 120000, waveMs: 60000, waveKills: 8,
    silverMin: 350, silverMax: 700,
    equipment: Object.freeze({ guaranteed: false, rareBelow: 0.45, epicBelow: 0.6 }),
    curse: Object.freeze({
      id: 'chest_curse', name: '궤짝의 저주', durationTurns: 3,
      debuff: Object.freeze({ maxHpPct: -0.1, atkPct: -0.1 }),
    }),
  }),
  sudden_wave: Object.freeze({
    id: 'sudden_wave', name: '돌발 웨이브',
    despawnMs: 0, waveMs: 45000, waveKills: 6,
    silverMin: 250, silverMax: 550,
    equipment: Object.freeze({ guaranteed: false, rareBelow: 0.3, epicBelow: 0.38 }),
  }),
});
export const MAP_EVENT_KIND_IDS = Object.freeze(Object.keys(MAP_EVENT_KINDS));
export const EQUIPMENT_TIERS = Object.freeze(['rare', 'epic', 'legendary']);

const STATUSES = new Set([
  'spawned', 'active', 'completed', 'settled', 'settled_external',
  'expired', 'abandoned',
]);
const TERMINAL = new Set(['settled', 'settled_external', 'expired', 'abandoned']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isValidSilver = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isValidMs = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
// world_events ID(cursed_chest_1 등)와 콜론 포함 정규 ID를 모두 받는다.
// '__proto__'/'constructor' 같은 키도 own 속성으로 안전하게 다룬다.
const isValidId = (v) => typeof v === 'string'
  && /^[A-Za-z0-9_][A-Za-z0-9:_-]{0,127}$/.test(v);
// killId는 발급 몬스터 ID(`${eventId}:wave:${n}`)라 이벤트 ID보다
// 길 수 있다. 문자 집합은 같고 길이만 더 허용한다.
const isValidKillId = (v) => typeof v === 'string'
  && /^[A-Za-z0-9_][A-Za-z0-9:_-]{0,191}$/.test(v);

function setOwn(obj, key, value) {
  Object.defineProperty(obj, key, {
    value, writable: true, enumerable: true, configurable: true,
  });
  return obj;
}
function cloneRecordMap(map) {
  const out = {};
  for (const k of Object.keys(map)) setOwn(out, k, map[k]);
  return out;
}

// RNG 1회 추첨. 유효하지 않으면 null(호출자가 거부한다).
function drawRng(rng) {
  let v;
  try {
    v = typeof rng === 'function' ? rng()
      : rng && typeof rng.next === 'function' ? rng.next() : NaN;
  } catch {
    return null;
  }
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1 ? v : null;
}

export function getMapEventField(fieldId) {
  return (typeof fieldId === 'string' && hasOwn(MAP_EVENT_FIELDS, fieldId))
    ? MAP_EVENT_FIELDS[fieldId] : null;
}
export function getMapEventKind(kindId) {
  return (typeof kindId === 'string' && hasOwn(MAP_EVENT_KINDS, kindId))
    ? MAP_EVENT_KINDS[kindId] : null;
}

// 필드별 이벤트 종류 가중 추첨(스폰 판정 보조). 유효하지 않으면 null.
const KIND_WEIGHTS = Object.freeze({
  blood_wastes: Object.freeze([['golden_chest', 3], ['cursed_chest', 3], ['sudden_wave', 4]]),
  cursed_forest: Object.freeze([['golden_chest', 2], ['cursed_chest', 5], ['sudden_wave', 3]]),
  hell_wasteland: Object.freeze([['golden_chest', 2], ['cursed_chest', 3], ['sudden_wave', 5]]),
});
export function rollMapEventKind(fieldId, rng) {
  const weights = getMapEventField(fieldId) ? KIND_WEIGHTS[fieldId] : null;
  if (!weights) return null;
  const roll = drawRng(rng);
  if (roll === null) return null;
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let acc = roll * total;
  for (const [kindId, w] of weights) {
    acc -= w;
    if (acc < 0) return kindId;
  }
  return weights[weights.length - 1][0];
}

function waveKillsFor(field, kind) {
  return kind.waveKills > 0 ? kind.waveKills + field.waveBonus : 0;
}

// 웨이브 몬스터 발급 명단. 이벤트 ID를 박아 다른 이벤트의 명단과
// 겹칠 수 없고, eventId+requiredKills에서 결정론적으로 파생되므로
// 저장본 위조(명단 교체·겹침)는 검증에서 걸린다.
function waveMonsterIdsFor(eventId, requiredKills) {
  return Array.from(
    { length: requiredKills },
    (_, i) => `${eventId}:wave:${i + 1}`,
  );
}
// 상태에 기대되는 명단. 구버전 저장본(waveMonsterIds 없음)은
// 파생값으로 정규화한다. 미개봉 궤짝/황금 상자는 빈 명단,
// 만료·이탈한 저주 궤짝은 개봉 전(빈 명단)/후(전체 명단) 둘 다
// 가능하므로 null(둘 중 하나 허용)을 돌려준다.
function expectedWaveMonsterIds(rec) {
  const kind = getMapEventKind(rec.kind);
  if (!kind || kind.waveKills === 0) return [];
  if (rec.kind === 'cursed_chest' && rec.status === 'spawned') return [];
  if (rec.kind === 'cursed_chest'
    && (rec.status === 'expired' || rec.status === 'abandoned')) return null;
  return waveMonsterIdsFor(rec.eventId, rec.requiredKills);
}
function rosterOf(rec) {
  if (Array.isArray(rec.waveMonsterIds)) return rec.waveMonsterIds;
  const expected = expectedWaveMonsterIds(rec);
  if (expected) return expected;
  // 개봉 여부 불명인 종료 궤짝: 처치 기록이 있으면 개봉했던 것.
  return isObj(rec.killIds) && Object.keys(rec.killIds).length > 0
    ? waveMonsterIdsFor(rec.eventId, rec.requiredKills) : [];
}

// rolls[0]=은화, rolls[1]=장비 등급. descriptor 보상의 단일 파생 경로.
function rewardFor(field, kind, rolls) {
  const silver = Math.round(
    (kind.silverMin + rolls[0] * (kind.silverMax - kind.silverMin))
    * field.silverMultiplier,
  );
  const eq = kind.equipment;
  const r = rolls[1];
  let tier = null;
  if (r < eq.rareBelow) tier = 'rare';
  else if (r < eq.epicBelow) tier = 'epic';
  else if (eq.guaranteed) tier = 'legendary';
  else if (r < eq.epicBelow + 0.02) tier = 'legendary';
  return { silver, equipment: tier ? { tier, count: 1 } : null };
}

function descriptorFor(record) {
  const field = MAP_EVENT_FIELDS[record.fieldId];
  const kind = MAP_EVENT_KINDS[record.kind];
  const reward = rewardFor(field, kind, record.rolls);
  return Object.freeze({
    descriptorVersion: MAP_EVENT_DESCRIPTOR_VERSION,
    eventId: record.eventId,
    completionId: record.eventId,
    kind: record.kind,
    fieldId: record.fieldId,
    silver: reward.silver,
    equipment: reward.equipment ? Object.freeze({ ...reward.equipment }) : null,
    settleVia: 'world_events.settleWorldEventReward',
  });
}

function sameEquipment(a, b) {
  if (a === null || b === null) return a === b;
  return isObj(a) && isObj(b) && a.tier === b.tier && a.count === b.count;
}
function sameDescriptor(a, b) {
  return isObj(a) && a.descriptorVersion === b.descriptorVersion
    && a.eventId === b.eventId && a.completionId === b.completionId
    && a.kind === b.kind && a.fieldId === b.fieldId
    && a.silver === b.silver && sameEquipment(a.equipment ?? null, b.equipment);
}

// ---------------------------------------------------------------- 상태
export function createMapEventState(opts = {}) {
  const silver = opts.silver === undefined ? 0 : opts.silver;
  const claimed = opts.claimedEventIds === undefined ? [] : opts.claimedEventIds;
  if (!isValidSilver(silver)) return { ok: false, reason: 'invalid_silver', state: null };
  if (!Array.isArray(claimed) || claimed.some((id) => !isValidId(id))
    || new Set(claimed).size !== claimed.length) {
    return { ok: false, reason: 'invalid_claimed_event_ids', state: null };
  }
  return {
    ok: true, reason: null,
    state: {
      kind: MAP_EVENTS_STATE_KIND,
      version: MAP_EVENTS_STATE_VERSION,
      silver,
      claimedEventIds: [...claimed],
      events: {},
      equipmentGrants: {},
      equipmentCounts: { rare: 0, epic: 0, legendary: 0 },
    },
  };
}

function validateRecord(eventId, rec, claimedSet, errors) {
  const bad = (code) => errors.push(`${eventId}:${code}`);
  if (!isObj(rec)) { bad('not_object'); return; }
  if (rec.eventId !== eventId) bad('event_id_mismatch');
  const field = getMapEventField(rec.fieldId);
  const kind = getMapEventKind(rec.kind);
  if (!field) bad('unknown_field');
  if (!kind) bad('unknown_kind');
  if (!STATUSES.has(rec.status)) bad('unknown_status');
  if (!isValidMs(rec.spawnedAtMs) || !isValidMs(rec.deadlineMs)
    || !isValidMs(rec.lastSeenMs)) bad('invalid_time');
  if (isValidMs(rec.spawnedAtMs) && isValidMs(rec.deadlineMs)
    && rec.deadlineMs < rec.spawnedAtMs) bad('deadline_before_spawn');
  if (isValidMs(rec.lastSeenMs) && isValidMs(rec.spawnedAtMs)
    && rec.lastSeenMs < rec.spawnedAtMs) bad('watermark_before_spawn');
  if (!Array.isArray(rec.rolls) || rec.rolls.length !== 2
    || rec.rolls.some((r) => typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 1)) {
    bad('invalid_rolls');
  }
  if (!isObj(rec.killIds)
    || Object.keys(rec.killIds).some((k) => !isValidKillId(k) || rec.killIds[k] !== true)) {
    bad('invalid_kill_ids');
  }
  if (rec.waveMonsterIds !== undefined) {
    const expected = expectedWaveMonsterIds(rec);
    const roster = rec.waveMonsterIds;
    const full = waveMonsterIdsFor(eventId, rec.requiredKills);
    const matches = (want) => Array.isArray(roster)
      && roster.length === want.length
      && roster.every((id, i) => id === want[i]);
    if (expected ? !matches(expected) : !(matches([]) || matches(full))) {
      bad('wave_monster_ids_mismatch');
    }
  }
  if (isObj(rec.killIds)) {
    const roster = new Set(rosterOf(rec));
    if (Object.keys(rec.killIds).some((k) => !roster.has(k))) {
      bad('kill_not_in_wave_roster');
    }
  }
  if (field && kind) {
    if (rec.requiredKills !== waveKillsFor(field, kind)) bad('required_kills_mismatch');
    const killCount = isObj(rec.killIds) ? Object.keys(rec.killIds).length : -1;
    if (rec.killCount !== killCount) bad('kill_count_mismatch');
    if (kind.waveKills === 0 && killCount > 0) bad('kills_without_wave');
    if (rec.status === 'spawned' && kind.id === 'sudden_wave') bad('wave_not_active');
    if (rec.status === 'active' && kind.waveKills === 0) bad('active_without_wave');
    if ((rec.status === 'completed' || rec.status === 'settled'
      || rec.status === 'settled_external')
      && kind.waveKills > 0 && killCount < rec.requiredKills) {
      bad('completed_without_kills');
    }
    if (rec.status === 'active' && killCount >= rec.requiredKills
      && rec.requiredKills > 0) bad('active_but_kills_met');
  }
  const claimed = claimedSet.has(eventId);
  if (rec.status === 'settled' && !claimed) bad('settled_without_claim');
  if (rec.status === 'settled_external' && !claimed) bad('external_without_claim');
  if ((rec.status === 'spawned' || rec.status === 'active'
    || rec.status === 'expired' || rec.status === 'abandoned') && claimed) {
    bad('claimed_before_completion');
  }
  if (rec.descriptor !== null && rec.descriptor !== undefined) {
    if (rec.status !== 'completed' && rec.status !== 'settled'
      && rec.status !== 'settled_external') bad('descriptor_before_completion');
    if (field && kind && Array.isArray(rec.rolls) && rec.rolls.length === 2
      && !sameDescriptor(rec.descriptor, descriptorFor(rec))) {
      bad('descriptor_mismatch');
    }
  } else if (rec.status === 'completed' || rec.status === 'settled'
    || rec.status === 'settled_external') {
    bad('missing_descriptor');
  }
}

export function validateMapEventState(state) {
  const errors = [];
  if (!isObj(state)) return { ok: false, errors: ['no_state'] };
  if (state.kind !== MAP_EVENTS_STATE_KIND) errors.push('kind_mismatch');
  if (state.version !== MAP_EVENTS_STATE_VERSION) errors.push('version_mismatch');
  if (!isValidSilver(state.silver)) errors.push('invalid_silver');
  const claimed = Array.isArray(state.claimedEventIds) ? state.claimedEventIds : null;
  if (!claimed) errors.push('missing_claimed_event_ids');
  else {
    if (claimed.some((id) => !isValidId(id))) errors.push('invalid_claimed_id');
    if (new Set(claimed).size !== claimed.length) errors.push('duplicate_claimed_id');
  }
  const claimedSet = new Set(claimed || []);
  if (!isObj(state.events)) errors.push('missing_events');
  else {
    for (const eventId of Object.keys(state.events)) {
      if (!isValidId(eventId)) errors.push(`${eventId}:invalid_event_id`);
      validateRecord(eventId, state.events[eventId], claimedSet, errors);
    }
    // 같은 killId/발급 몬스터 ID가 두 이벤트에 있으면 위조 저장본.
    const killOwner = new Map();
    const rosterOwner = new Map();
    for (const eventId of Object.keys(state.events)) {
      const rec = state.events[eventId];
      if (!isObj(rec)) continue;
      if (isObj(rec.killIds)) {
        for (const killId of Object.keys(rec.killIds)) {
          if (killOwner.has(killId) && killOwner.get(killId) !== eventId) {
            errors.push(`duplicate_kill_id_across_events:${killId}`);
          } else killOwner.set(killId, eventId);
        }
      }
      for (const monsterId of rosterOf(rec)) {
        if (rosterOwner.has(monsterId) && rosterOwner.get(monsterId) !== eventId) {
          errors.push(`duplicate_wave_monster_id_across_events:${monsterId}`);
        } else rosterOwner.set(monsterId, eventId);
      }
    }
  }
  if (!isObj(state.equipmentGrants)) errors.push('missing_equipment_grants');
  if (!isObj(state.equipmentCounts)) errors.push('missing_equipment_counts');
  if (isObj(state.equipmentGrants) && isObj(state.equipmentCounts)
    && isObj(state.events)) {
    const counts = { rare: 0, epic: 0, legendary: 0 };
    for (const eventId of Object.keys(state.equipmentGrants)) {
      const grant = state.equipmentGrants[eventId];
      const rec = hasOwn(state.events, eventId) ? state.events[eventId] : null;
      if (!rec || rec.status !== 'settled') errors.push(`${eventId}:grant_without_settle`);
      if (!isObj(grant) || !EQUIPMENT_TIERS.includes(grant.tier)
        || grant.count !== 1) {
        errors.push(`${eventId}:invalid_grant`);
      } else {
        counts[grant.tier] += 1;
        if (rec && rec.descriptor
          && !sameEquipment(grant, rec.descriptor.equipment ?? null)) {
          errors.push(`${eventId}:grant_mismatch`);
        }
      }
    }
    for (const eventId of Object.keys(state.events)) {
      const rec = state.events[eventId];
      if (isObj(rec) && rec.status === 'settled' && rec.descriptor
        && rec.descriptor.equipment && !hasOwn(state.equipmentGrants, eventId)) {
        errors.push(`${eventId}:settled_without_grant`);
      }
      if (isObj(rec) && rec.status === 'settled_external'
        && hasOwn(state.equipmentGrants, eventId)) {
        errors.push(`${eventId}:external_with_grant`);
      }
    }
    for (const tier of EQUIPMENT_TIERS) {
      if (state.equipmentCounts[tier] !== counts[tier]) {
        errors.push(`equipment_count_mismatch:${tier}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// 유효 상태면 정규화 복사본, 아니면 null. 원본은 건드리지 않는다.
function cleanState(state) {
  if (!validateMapEventState(state).ok) return null;
  const events = {};
  for (const eventId of Object.keys(state.events)) {
    const rec = state.events[eventId];
    const killIds = {};
    for (const k of Object.keys(rec.killIds)) setOwn(killIds, k, true);
    setOwn(events, eventId, {
      ...rec,
      rolls: [...rec.rolls],
      killIds,
      waveMonsterIds: [...rosterOf(rec)],
      descriptor: rec.descriptor ? descriptorFor(rec) : null,
    });
  }
  const grants = {};
  for (const eventId of Object.keys(state.equipmentGrants)) {
    setOwn(grants, eventId, { ...state.equipmentGrants[eventId] });
  }
  return {
    ...state,
    kind: MAP_EVENTS_STATE_KIND,
    version: MAP_EVENTS_STATE_VERSION,
    silver: state.silver,
    claimedEventIds: [...state.claimedEventIds],
    events,
    equipmentGrants: grants,
    equipmentCounts: { ...state.equipmentCounts },
  };
}

function fail(state, reason, extra = {}) {
  return {
    ok: false, reason, state,
    silverGranted: 0, equipmentGranted: null, descriptor: null, ...extra,
  };
}
function getRecord(state, eventId) {
  return isValidId(eventId) && hasOwn(state.events, eventId)
    ? state.events[eventId] : null;
}
// 유효 시각: 워터마크보다 과거로 되돌릴 수 없다.
function effectiveNow(record, nowMs) {
  return Math.max(nowMs, record.lastSeenMs);
}
function withRecord(state, record) {
  const events = cloneRecordMap(state.events);
  setOwn(events, record.eventId, record);
  return { ...state, events };
}
// 마감 초과면 expired로 고정한다. 전이가 일어났으면 새 상태, 아니면 null.
function expireIfLate(state, record, nowMs) {
  if (TERMINAL.has(record.status) || record.status === 'completed') return null;
  const now = effectiveNow(record, nowMs);
  if (now <= record.deadlineMs) return null;
  const next = { ...record, status: 'expired', lastSeenMs: now, descriptor: null };
  return { state: withRecord(state, next), record: next };
}
function completeRecord(state, record, nowMs) {
  const next = {
    ...record, status: 'completed', lastSeenMs: effectiveNow(record, nowMs),
  };
  next.descriptor = descriptorFor(next);
  return { state: withRecord(state, next), record: next, descriptor: next.descriptor };
}

// ---------------------------------------------------------------- 스폰
export function spawnMapEvent(state, opts = {}) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  const { eventId, fieldId, kind, nowMs, rng } = opts;
  if (!isValidId(eventId)) return fail(state, 'invalid_event_id');
  const field = getMapEventField(fieldId);
  if (!field) return fail(state, 'unknown_field');
  const kindDef = getMapEventKind(kind);
  if (!kindDef) return fail(state, 'unknown_kind');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  if (clean.claimedEventIds.includes(eventId)) return fail(state, 'already_claimed');
  if (hasOwn(clean.events, eventId)) return fail(state, 'duplicate_event_id');
  const rollSilver = drawRng(rng);
  const rollEquipment = rollSilver === null ? null : drawRng(rng);
  if (rollSilver === null || rollEquipment === null) return fail(state, 'invalid_rng');
  const isWave = kindDef.id === 'sudden_wave';
  const deadlineMs = nowMs + (isWave ? kindDef.waveMs : kindDef.despawnMs);
  if (!Number.isFinite(deadlineMs)) return fail(state, 'invalid_time');
  const record = {
    eventId, fieldId, kind,
    status: isWave ? 'active' : 'spawned',
    spawnedAtMs: nowMs,
    deadlineMs,
    lastSeenMs: nowMs,
    rolls: [rollSilver, rollEquipment],
    killIds: {},
    killCount: 0,
    requiredKills: waveKillsFor(field, kindDef),
    waveMonsterIds: isWave
      ? waveMonsterIdsFor(eventId, waveKillsFor(field, kindDef)) : [],
    descriptor: null,
  };
  return {
    ok: true, reason: null, state: withRecord(clean, record),
    event: summarizeRecord(record), descriptor: null,
    silverGranted: 0, equipmentGranted: null,
  };
}

function summarizeRecord(rec) {
  return {
    eventId: rec.eventId, fieldId: rec.fieldId, kind: rec.kind,
    status: rec.status, deadlineMs: rec.deadlineMs,
    killCount: rec.killCount, requiredKills: rec.requiredKills,
    waveMonsterIds: [...rosterOf(rec)],
    descriptor: rec.descriptor || null,
  };
}

// ---------------------------------------------------------------- 개봉
// golden_chest: 즉시 완료 + descriptor 발급.
// cursed_chest: 저주 발동 + 웨이브 방어 시작(마감 재설정).
export function openMapChest(state, eventId, nowMs) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  const record = getRecord(clean, eventId);
  if (!record) return fail(state, 'unknown_event');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  if (record.kind === 'sudden_wave') return fail(state, 'not_a_chest');
  if (record.status === 'completed') {
    return {
      ok: true, reason: null, state, duplicate: true,
      descriptor: record.descriptor, silverGranted: 0, equipmentGranted: null,
    };
  }
  if (TERMINAL.has(record.status)) return fail(state, `already_${record.status}`);
  if (record.status === 'active') return fail(state, 'already_opened');
  const expired = expireIfLate(clean, record, nowMs);
  if (expired) return fail(expired.state, 'time_expired', { event: summarizeRecord(expired.record) });
  const now = effectiveNow(record, nowMs);
  if (record.kind === 'golden_chest') {
    const done = completeRecord(clean, record, now);
    return {
      ok: true, reason: null, state: done.state, duplicate: false,
      descriptor: done.descriptor, silverGranted: 0, equipmentGranted: null,
      event: summarizeRecord(done.record),
    };
  }
  const kindDef = MAP_EVENT_KINDS[record.kind];
  const deadlineMs = now + kindDef.waveMs;
  if (!Number.isFinite(deadlineMs)) return fail(state, 'invalid_time');
  const next = {
    ...record, status: 'active', lastSeenMs: now,
    deadlineMs,
    waveMonsterIds: waveMonsterIdsFor(eventId, record.requiredKills),
  };
  return {
    ok: true, reason: null, state: withRecord(clean, next), duplicate: false,
    curse: { ...kindDef.curse, debuff: { ...kindDef.curse.debuff } },
    descriptor: null, silverGranted: 0, equipmentGranted: null,
    event: summarizeRecord(next),
  };
}

// ---------------------------------------------------------------- 웨이브 처치
export function recordMapEventKill(state, eventId, opts = {}) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  const record = getRecord(clean, eventId);
  if (!record) return fail(state, 'unknown_event');
  const { killId, nowMs } = opts;
  if (!isValidKillId(killId)) return fail(state, 'invalid_kill_id');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  if (record.status === 'completed') {
    return {
      ok: true, reason: null, state, duplicate: true,
      descriptor: record.descriptor, silverGranted: 0, equipmentGranted: null,
      event: summarizeRecord(record),
    };
  }
  if (TERMINAL.has(record.status)) return fail(state, `already_${record.status}`);
  if (record.status !== 'active') return fail(state, 'not_active');
  const expired = expireIfLate(clean, record, nowMs);
  if (expired) return fail(expired.state, 'time_expired', { event: summarizeRecord(expired.record) });
  const now = effectiveNow(record, nowMs);
  // DOT 7845274622: 실제 웨이브 몬스터 확인 + 전역 단일 적립.
  // 거부 시 원본 상태 참조 그대로(카운트·보상 불변) 돌려준다.
  if (!hasOwn(record.killIds, killId)) {
    for (const otherId of Object.keys(clean.events)) {
      if (otherId === eventId) continue;
      const other = clean.events[otherId];
      if (hasOwn(other.killIds, killId)) {
        return fail(state, 'kill_already_credited', {
          duplicate: true, event: summarizeRecord(record),
        });
      }
      if (rosterOf(other).includes(killId)) {
        return fail(state, 'kill_event_mismatch', {
          event: summarizeRecord(record),
        });
      }
    }
    if (!rosterOf(record).includes(killId)) {
      return fail(state, 'unknown_wave_monster', {
        event: summarizeRecord(record),
      });
    }
  }
  if (hasOwn(record.killIds, killId)) {
    const next = { ...record, lastSeenMs: now };
    return {
      ok: true, reason: null, state: withRecord(clean, next), duplicate: true,
      descriptor: null, silverGranted: 0, equipmentGranted: null,
      event: summarizeRecord(next),
    };
  }
  const killIds = cloneRecordMap(record.killIds);
  setOwn(killIds, killId, true);
  const next = {
    ...record, killIds, killCount: record.killCount + 1, lastSeenMs: now,
  };
  if (next.killCount >= next.requiredKills) {
    const done = completeRecord(clean, next, now);
    return {
      ok: true, reason: null, state: done.state, duplicate: false,
      descriptor: done.descriptor, silverGranted: 0, equipmentGranted: null,
      event: summarizeRecord(done.record),
    };
  }
  return {
    ok: true, reason: null, state: withRecord(clean, next), duplicate: false,
    descriptor: null, silverGranted: 0, equipmentGranted: null,
    event: summarizeRecord(next),
  };
}

// 완료 재확인/재발급. 완료 상태면 저장된 descriptor를 그대로
// 돌려준다(재굴림·재지급 없음). 미완료 웨이브는 거부한다.
export function completeMapEvent(state, eventId, nowMs) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  const record = getRecord(clean, eventId);
  if (!record) return fail(state, 'unknown_event');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  if (record.status === 'completed') {
    return {
      ok: true, reason: null, state, duplicate: true,
      descriptor: record.descriptor, silverGranted: 0, equipmentGranted: null,
      event: summarizeRecord(record),
    };
  }
  if (TERMINAL.has(record.status)) return fail(state, `already_${record.status}`);
  const expired = expireIfLate(clean, record, nowMs);
  if (expired) return fail(expired.state, 'time_expired', { event: summarizeRecord(expired.record) });
  if (record.status === 'spawned') return fail(state, 'not_opened');
  if (record.killCount < record.requiredKills) return fail(state, 'kills_incomplete');
  const done = completeRecord(clean, record, nowMs);
  return {
    ok: true, reason: null, state: done.state, duplicate: false,
    descriptor: done.descriptor, silverGranted: 0, equipmentGranted: null,
    event: summarizeRecord(done.record),
  };
}

// ---------------------------------------------------------------- 이탈·만료·재접속
// 필드 이탈: 미완료(spawned/active) 이벤트는 abandoned로 고정되어
// 재입장·재접속으로도 되살아나지 않는다. 완료 후 미정산 descriptor는
// 이미 earned 상태라 정산 1회는 그대로 허용된다(추가 지급 아님).
export function leaveMapField(state, fieldId, nowMs) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  if (!getMapEventField(fieldId)) return fail(state, 'unknown_field');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  let next = clean;
  const abandoned = [];
  for (const eventId of Object.keys(clean.events)) {
    const rec = clean.events[eventId];
    if (rec.fieldId !== fieldId) continue;
    if (rec.status !== 'spawned' && rec.status !== 'active') continue;
    const now = effectiveNow(rec, nowMs);
    const status = now > rec.deadlineMs ? 'expired' : 'abandoned';
    next = withRecord(next, { ...rec, status, lastSeenMs: now, descriptor: null });
    abandoned.push(eventId);
  }
  return {
    ok: true, reason: null, state: abandoned.length ? next : state,
    abandoned, silverGranted: 0, equipmentGranted: null, descriptor: null,
  };
}

export function expireMapEvents(state, nowMs) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  let next = clean;
  const expiredIds = [];
  for (const eventId of Object.keys(clean.events)) {
    const rec = clean.events[eventId];
    if (rec.status !== 'spawned' && rec.status !== 'active') continue;
    const now = effectiveNow(rec, nowMs);
    if (now <= rec.deadlineMs) continue;
    next = withRecord(next, { ...rec, status: 'expired', lastSeenMs: now, descriptor: null });
    expiredIds.push(eventId);
  }
  return {
    ok: true, reason: null, state: expiredIds.length ? next : state,
    expired: expiredIds, silverGranted: 0, equipmentGranted: null, descriptor: null,
  };
}

// 재접속 재전송 진입점: 지급 없이 현재 상태만 돌려준다. 마감 지난
// 미완료 이벤트는 여기서 만료 확정되고, 완료 이벤트는 저장된
// descriptor를 그대로 돌려준다(정산 재전송은 settle에서 0으로 막힘).
export function resumeMapEvent(state, eventId, nowMs) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  const record = getRecord(clean, eventId);
  if (!record) return fail(state, 'unknown_event');
  if (!isValidMs(nowMs)) return fail(state, 'invalid_time');
  const expired = expireIfLate(clean, record, nowMs);
  if (expired) {
    return {
      ok: true, reason: 'time_expired', state: expired.state,
      descriptor: null, silverGranted: 0, equipmentGranted: null,
      event: summarizeRecord(expired.record),
    };
  }
  return {
    ok: true, reason: null, state,
    descriptor: record.status === 'completed' ? record.descriptor : null,
    silverGranted: 0, equipmentGranted: null,
    event: summarizeRecord(record),
  };
}

// 전투가 스폰해야 할 발급 몬스터 ID 명단(복사본). 웨이브가 없거나
// 알 수 없는 이벤트면 빈 배열.
export function getMapEventWaveMonsterIds(state, eventId) {
  const clean = cleanState(state);
  if (!clean) return [];
  const record = getRecord(clean, eventId);
  return record ? [...rosterOf(record)] : [];
}

export function getMapEventDescriptor(state, eventId) {
  const clean = cleanState(state);
  if (!clean) return null;
  const record = getRecord(clean, eventId);
  return record && record.descriptor ? record.descriptor : null;
}

// ---------------------------------------------------------------- 정산
// descriptor 1회 정산. claimedEventIds(world_events 공유)에 같은
// 완료 ID가 이미 있으면 은화·장비 추가 지급 0. descriptor가 저장된
// rolls 파생값과 다르면 위조로 거부한다.
export function settleMapEventDescriptor(state, descriptor) {
  const clean = cleanState(state);
  if (!clean) return fail(state, 'invalid_state');
  if (!isObj(descriptor) || !isValidId(descriptor.eventId)
    || descriptor.completionId !== descriptor.eventId) {
    return fail(state, 'invalid_descriptor');
  }
  const eventId = descriptor.eventId;
  const record = getRecord(clean, eventId);
  if (clean.claimedEventIds.includes(eventId)) {
    // world_events 경로로 먼저 정산된 완료 이벤트는 외부 정산으로
    // 고정한다. 장비도 여기서 추가 지급하지 않는다.
    if (record && record.status === 'completed'
      && sameDescriptor(descriptor, record.descriptor)) {
      const next = { ...record, status: 'settled_external' };
      return fail(withRecord(clean, next), 'already_claimed', { duplicate: true });
    }
    return fail(state, 'already_claimed', { duplicate: true });
  }
  if (!record) return fail(state, 'unknown_event');
  if (record.status !== 'completed') return fail(state, 'not_completed');
  if (!sameDescriptor(descriptor, record.descriptor)) {
    return fail(state, 'descriptor_mismatch');
  }
  const silverGranted = descriptor.silver;
  const nextSilver = clean.silver + silverGranted;
  if (!isValidSilver(nextSilver)) return fail(state, 'invalid_silver');
  const equipment = descriptor.equipment ?? null;
  const equipmentGrants = cloneRecordMap(clean.equipmentGrants);
  const equipmentCounts = { ...clean.equipmentCounts };
  if (equipment) {
    setOwn(equipmentGrants, eventId, { tier: equipment.tier, count: 1 });
    equipmentCounts[equipment.tier] += 1;
  }
  const settled = { ...record, status: 'settled' };
  const nextState = {
    ...withRecord(clean, settled),
    silver: nextSilver,
    claimedEventIds: [...clean.claimedEventIds, eventId],
    equipmentGrants,
    equipmentCounts,
  };
  return {
    ok: true, reason: null, state: nextState, duplicate: false,
    silverGranted,
    equipmentGranted: equipment ? { tier: equipment.tier, count: 1 } : null,
    descriptor: record.descriptor,
    event: summarizeRecord(settled),
  };
}

export function summarizeMapEvents(state) {
  const clean = cleanState(state);
  if (!clean) return null;
  const byStatus = {};
  for (const s of STATUSES) byStatus[s] = 0;
  for (const eventId of Object.keys(clean.events)) {
    byStatus[clean.events[eventId].status] += 1;
  }
  return {
    silver: clean.silver,
    claimedEventIds: [...clean.claimedEventIds],
    equipmentCounts: { ...clean.equipmentCounts },
    eventCount: Object.keys(clean.events).length,
    byStatus,
  };
}

export default {
  MAP_EVENTS_STATE_KIND, MAP_EVENTS_STATE_VERSION, MAP_EVENT_DESCRIPTOR_VERSION,
  MAP_EVENT_FIELDS, MAP_EVENT_FIELD_IDS, MAP_EVENT_KINDS, MAP_EVENT_KIND_IDS,
  EQUIPMENT_TIERS, getMapEventField, getMapEventKind, rollMapEventKind,
  createMapEventState, validateMapEventState, spawnMapEvent, openMapChest,
  recordMapEventKill, completeMapEvent, leaveMapField, expireMapEvents,
  resumeMapEvent, getMapEventWaveMonsterIds, getMapEventDescriptor,
  settleMapEventDescriptor,
  summarizeMapEvents,
};
