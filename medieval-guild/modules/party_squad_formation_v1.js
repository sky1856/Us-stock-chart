'use strict';
/**
 * party_squad_formation_v1 — 파티/분대 진형 배치 순수 로직 (#724 확장).
 * #724 계열(4직업 중복 ZERO 파티)이 정한 직업 풀/합류 규칙은 다시 정하지 않는다.
 * 이 모듈은 주어진 로스터를 진형 슬롯에 배치하고 진형 보너스(bp)만 계산한다.
 * 미영입 멤버 거부: 영입 여부는 외부(#724 party_4class_unique_v1) 소유이며,
 * 이 모듈은 읽기 전용 투영만 보관한다. 투영에 없거나 직업이 다른 멤버는
 * assign 거부(member-not-recruited / recruited-class-mismatch), 배치 멤버가
 * 투영에 없는 state/스냅샷도 거부한다.
 * 투영 결합(v1.2.0, DOT 8063350493/초코 8063359737): 맨 배열
 * recruitedMembers는 받지 않는다. 투영은 {ownerId, sourceId, sourceVersion,
 * revision, members} 전문이어야 하고 ownerId=state.ownerId,
 * sourceId/sourceVersion=#724 실제 모듈/버전, revision은 동기화마다 단조
 * 증가해야 한다(역행/동일 revision 재동기화 거부). 투영 갱신은
 * syncRecruitedRoster로만 하며 배치 멤버와 충돌하면 무변경 거부.
 * 순수 모듈은 서명을 검증할 수 없으므로 투영 발급의 신뢰 경계는 호스트이며,
 * 이 모듈은 결합·역행·미영입 배치를 fail-closed로 막는다.
 * HP/공격력/레벨 등 스탯 원장은 소유하지 않는다(입력에 있으면 거부).
 * 결정론·fail-closed·입력 무변형·반환 동결. 실패 시 입력 state 동일 참조,
 * 손상 state면 state:null.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PartySquadFormationV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'party_squad_formation_v1';
  const VERSION = '1.2.0';
  const SOURCE_ID = 'party_4class_unique_v1';
  const SOURCE_VERSION = '1.0.0'; // #724 party_4class_unique_v1 실제 VERSION
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    extends: '#724 party/squad concept', ownsStatLedger: false,
    duplicateClassForbidden: true, unrecruitedMemberForbidden: true,
    recruitedRosterOwner: '#724 (read-only projection)',
    rosterBinding: 'ownerId+sourceId/sourceVersion+revision(monotonic)+members',
    sourceId: SOURCE_ID, sourceVersion: SOURCE_VERSION,
    bareRosterArrayForbidden: true,
  });
  const CLASSES = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
  const MAX_MEMBERS = 4;
  const MAX_RECRUITED = 16;
  // 슬롯 역할: front/mid/flank/back. 직업별 허용 역할(마법사·궁수 전열 금지).
  const CLASS_ROLES = Object.freeze({
    warrior: Object.freeze(['front', 'mid']),
    mage: Object.freeze(['mid', 'back']),
    rogue: Object.freeze(['front', 'mid', 'flank', 'back']),
    ranger: Object.freeze(['flank', 'back', 'mid']),
  });
  // 진형: 슬롯 4개 좌표+역할, 기본 보너스 bp. 좌표는 렌더 힌트 데이터일 뿐.
  const FORMATIONS = Object.freeze([
    form('line', '횡대', 200, [['front', 0, 0], ['front', 1, 0], ['back', 0, 1], ['back', 1, 1]]),
    form('wedge', '쐐기', 350, [['front', 1, 0], ['flank', 0, 1], ['flank', 2, 1], ['back', 1, 2]]),
    form('shield_wall', '방패벽', 300, [['front', 0, 0], ['front', 1, 0], ['mid', 0, 1], ['mid', 1, 1]]),
    form('skirmish', '산개', 250, [['flank', 0, 0], ['flank', 3, 0], ['mid', 1, 1], ['back', 2, 2]]),
    form('echelon', '제대', 275, [['front', 0, 0], ['flank', 1, 1], ['mid', 2, 1], ['back', 3, 2]]),
  ]);
  function form(id, labelKo, baseBonusBp, slots) {
    return Object.freeze({
      id, labelKo, baseBonusBp,
      slots: Object.freeze(slots.map(([role, x, y], i) => Object.freeze({ slotIndex: i, role, x, y }))),
    });
  }
  const FORM_BY_ID = new Map(FORMATIONS.map((f) => [f.id, f]));
  // 역할 적합 보너스 / 인접(맨해튼1) 직업쌍 시너지 bp
  const ROLE_FIT_BP = 100;
  const PAIR_BP = Object.freeze({ 'mage|warrior': 150, 'ranger|warrior': 100, 'mage|rogue': 100, 'ranger|rogue': 150, 'mage|ranger': 50, 'rogue|warrior': 100 });
  const MAX_BONUS_BP = 1500;
  const STAT_KEYS = Object.freeze(['hp', 'atk', 'def', 'level', 'exp', 'gold', 'stats']);

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function isPlain(v) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return false;
      for (const k of Object.keys(v)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return false;
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !('value' in d)) return false;
      }
      return true;
    } catch { return false; }
  }
  const exactKeys = (v, keys) => isPlain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const subsetKeys = (v, keys) => isPlain(v) && Object.keys(v).every((k) => keys.includes(k));
  const hasStatKey = (v) => isPlain(v) && Object.keys(v).some((k) => STAT_KEYS.includes(k));
  const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
  function fail(state, reason, info) { return deepFreeze({ ok: false, reason, state, ...(info ? { info } : {}) }); }
  function succeed(state, info) { return deepFreeze({ ok: true, reason: null, state, ...(info ? { info } : {}) }); }

  const STATE_KEYS = ['schema', 'version', 'ownerId', 'formationId', 'members', 'leaderId', 'recruitedMembers', 'rosterRevision', 'rosterSourceId', 'rosterSourceVersion'];
  const ROSTER_KEYS = ['ownerId', 'sourceId', 'sourceVersion', 'revision', 'members'];
  const ROSTER_CONTRACT = Object.freeze({
    sourceId: SOURCE_ID, sourceVersion: SOURCE_VERSION,
    requiredFields: Object.freeze(ROSTER_KEYS.slice()),
    binds: Object.freeze(['ownerId', 'sourceId', 'sourceVersion', 'revision', 'members']),
    revisionRule: 'safe-integer >=0, strictly greater than current rosterRevision on sync; members non-empty requires revision >=1',
    bareArrayForbidden: true,
  });
  const RECRUITED_KEYS = ['memberId', 'classId'];
  const MEMBER_KEYS = ['memberId', 'classId', 'slotIndex'];

  function roleAllowed(classId, formation, slotIndex) {
    const slot = formation.slots[slotIndex];
    return !!slot && CLASS_ROLES[classId].includes(slot.role);
  }
  // 영입 투영 파싱: [{memberId,classId}] 중복 id/getter/미지 직업 거부.
  // 반환은 memberId 오름차순 정규형 배열 또는 null.
  function parseRecruited(v) {
    try {
      if (!Array.isArray(v) || v.length > MAX_RECRUITED) return null;
      if (Object.getPrototypeOf(v) !== Array.prototype || Object.keys(v).length !== v.length) return null;
      const seen = new Set(); const out = [];
      for (let i = 0; i < v.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !('value' in d)) return null;
        const m = d.value;
        if (!exactKeys(m, RECRUITED_KEYS)) return null;
        if (typeof m.memberId !== 'string' || !ID_RE.test(m.memberId) || seen.has(m.memberId)) return null;
        if (!CLASSES.includes(m.classId)) return null;
        seen.add(m.memberId);
        out.push({ memberId: m.memberId, classId: m.classId });
      }
      out.sort((a, b) => (a.memberId < b.memberId ? -1 : 1));
      return out;
    } catch { return null; }
  }
  // 영입 투영 전문 파싱: 결합 필드 검증 후 {revision, members(정규형)} 또는
  // {error: reason}. ownerId 대조는 호출측(state 소유자)이 한다.
  function parseRosterProjection(v) {
    if (Array.isArray(v)) return { error: 'roster-projection-required' };
    if (!exactKeys(v, ROSTER_KEYS)) return { error: 'invalid-recruited-roster' };
    if (typeof v.ownerId !== 'string' || !ID_RE.test(v.ownerId)) return { error: 'invalid-recruited-roster' };
    if (v.sourceId !== SOURCE_ID || v.sourceVersion !== SOURCE_VERSION) return { error: 'roster-source-mismatch' };
    if (!isInt(v.revision) || v.revision < 0) return { error: 'invalid-recruited-roster' };
    const members = parseRecruited(v.members);
    if (!members) return { error: 'invalid-recruited-roster' };
    if (members.length > 0 && v.revision < 1) return { error: 'invalid-recruited-roster' };
    return { ownerId: v.ownerId, revision: v.revision, members };
  }
  const isCanonicalRecruited = (v) => {
    const parsed = parseRecruited(v);
    return !!parsed && parsed.length === v.length
      && parsed.every((m, i) => m.memberId === v[i].memberId && m.classId === v[i].classId);
  };
  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (typeof s.ownerId !== 'string' || !ID_RE.test(s.ownerId)) return false;
      if (s.rosterSourceId !== SOURCE_ID || s.rosterSourceVersion !== SOURCE_VERSION) return false;
      if (!isInt(s.rosterRevision) || s.rosterRevision < 0) return false;
      if (Array.isArray(s.recruitedMembers) && s.recruitedMembers.length > 0 && s.rosterRevision < 1) return false;
      const formation = FORM_BY_ID.get(s.formationId);
      if (!formation) return false;
      if (!isCanonicalRecruited(s.recruitedMembers)) return false;
      const recruitedById = new Map(s.recruitedMembers.map((m) => [m.memberId, m.classId]));
      if (!Array.isArray(s.members) || s.members.length > MAX_MEMBERS) return false;
      const ids = new Set(); const classes = new Set(); const slots = new Set();
      let prevSlot = -1;
      for (const m of s.members) {
        if (!exactKeys(m, MEMBER_KEYS)) return false;
        if (typeof m.memberId !== 'string' || !ID_RE.test(m.memberId)) return false;
        if (!CLASSES.includes(m.classId)) return false;
        if (recruitedById.get(m.memberId) !== m.classId) return false; // 미영입/직업불일치 배치 금지
        if (!isInt(m.slotIndex) || m.slotIndex < 0 || m.slotIndex >= formation.slots.length) return false;
        if (m.slotIndex <= prevSlot) return false; // slot 오름차순+중복금지
        prevSlot = m.slotIndex;
        if (ids.has(m.memberId) || classes.has(m.classId) || slots.has(m.slotIndex)) return false;
        ids.add(m.memberId); classes.add(m.classId); slots.add(m.slotIndex);
        if (!roleAllowed(m.classId, formation, m.slotIndex)) return false;
      }
      if (s.members.length === 0) return s.leaderId === null;
      return typeof s.leaderId === 'string' && ids.has(s.leaderId);
    } catch { return false; }
  }
  const guard = (s) => (isValidState(s) ? s : null);
  function clone(s) {
    return {
      schema: MODULE_ID, version: VERSION, ownerId: s.ownerId, formationId: s.formationId,
      members: s.members.map((m) => ({ ...m })), leaderId: s.leaderId,
      recruitedMembers: s.recruitedMembers.map((m) => ({ ...m })),
      rosterRevision: s.rosterRevision, rosterSourceId: s.rosterSourceId,
      rosterSourceVersion: s.rosterSourceVersion,
    };
  }
  const make = (s) => deepFreeze(clone(s));
  const sortMembers = (ms) => ms.sort((a, b) => a.slotIndex - b.slotIndex);

  function createState(input = {}) {
    if (hasStatKey(input)) return fail(null, 'stat-ledger-forbidden');
    if (isPlain(input) && Object.hasOwn(input, 'recruitedMembers')) return fail(null, 'roster-projection-required');
    if (!subsetKeys(input, ['ownerId', 'formationId', 'recruitedRoster']) || !Object.hasOwn(input, 'ownerId')) {
      return fail(null, 'invalid-input');
    }
    if (typeof input.ownerId !== 'string' || !ID_RE.test(input.ownerId)) return fail(null, 'invalid-owner-id');
    const formationId = Object.hasOwn(input, 'formationId') ? input.formationId : 'line';
    if (!FORM_BY_ID.has(formationId)) return fail(null, 'unknown-formation');
    let recruitedMembers = []; let rosterRevision = 0;
    if (Object.hasOwn(input, 'recruitedRoster')) {
      const roster = parseRosterProjection(input.recruitedRoster);
      if (roster.error) return fail(null, roster.error);
      if (roster.ownerId !== input.ownerId) return fail(null, 'roster-owner-mismatch');
      recruitedMembers = roster.members; rosterRevision = roster.revision;
    }
    return succeed(make({
      ownerId: input.ownerId, formationId, members: [], leaderId: null,
      recruitedMembers, rosterRevision,
      rosterSourceId: SOURCE_ID, rosterSourceVersion: SOURCE_VERSION,
    }));
  }
  // 외부(#724) 영입 투영 동기화. 배치 중 멤버가 새 투영에서 빠지거나 직업이
  // 바뀌면 부분 반영 없이 거부한다(먼저 unassign 해야 함).
  function syncRecruitedRoster(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasStatKey(input)) return fail(state, 'stat-ledger-forbidden');
    if (isPlain(input) && Object.hasOwn(input, 'recruitedMembers')) return fail(state, 'roster-projection-required');
    if (!exactKeys(input, ['recruitedRoster'])) return fail(state, 'invalid-input');
    const roster = parseRosterProjection(input.recruitedRoster);
    if (roster.error) return fail(state, roster.error);
    if (roster.ownerId !== state.ownerId) return fail(state, 'roster-owner-mismatch');
    if (roster.revision <= state.rosterRevision) return fail(state, 'roster-revision-stale');
    const recruitedMembers = roster.members;
    const byId = new Map(recruitedMembers.map((m) => [m.memberId, m.classId]));
    for (const m of state.members) {
      if (byId.get(m.memberId) !== m.classId) {
        return fail(state, 'recruited-roster-conflict', { memberId: m.memberId });
      }
    }
    const next = clone(state);
    next.recruitedMembers = recruitedMembers;
    next.rosterRevision = roster.revision;
    return succeed(make(next), { recruitedCount: recruitedMembers.length, rosterRevision: roster.revision });
  }
  function listFormations() {
    return deepFreeze(FORMATIONS.map((f) => ({ ...f, slots: f.slots.map((s) => ({ ...s })) })));
  }

  function assign(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (hasStatKey(input)) return fail(state, 'stat-ledger-forbidden');
    if (!exactKeys(input, MEMBER_KEYS)) return fail(state, 'invalid-input');
    if (typeof input.memberId !== 'string' || !ID_RE.test(input.memberId)) return fail(state, 'invalid-member-id');
    if (!CLASSES.includes(input.classId)) return fail(state, 'unknown-class');
    const formation = FORM_BY_ID.get(state.formationId);
    if (!isInt(input.slotIndex) || input.slotIndex < 0 || input.slotIndex >= formation.slots.length) {
      return fail(state, 'slot-out-of-range');
    }
    if (state.members.some((m) => m.memberId === input.memberId)) return fail(state, 'duplicate-member');
    // 미영입 차단은 만석/중복직업/슬롯보다 먼저: 미영입 memberId는 어떤
    // 슬롯·직업으로도 배치될 수 없다.
    const recruited = state.recruitedMembers.find((m) => m.memberId === input.memberId) || null;
    if (!recruited) return fail(state, 'member-not-recruited', { memberId: input.memberId });
    if (recruited.classId !== input.classId) {
      return fail(state, 'recruited-class-mismatch', { memberId: input.memberId, recruitedClassId: recruited.classId });
    }
    if (state.members.length >= MAX_MEMBERS) return fail(state, 'squad-full');
    if (state.members.some((m) => m.classId === input.classId)) return fail(state, 'duplicate-class');
    if (state.members.some((m) => m.slotIndex === input.slotIndex)) return fail(state, 'slot-occupied');
    if (!roleAllowed(input.classId, formation, input.slotIndex)) {
      return fail(state, 'role-mismatch', { role: formation.slots[input.slotIndex].role, classId: input.classId });
    }
    const next = clone(state);
    next.members.push({ memberId: input.memberId, classId: input.classId, slotIndex: input.slotIndex });
    sortMembers(next.members);
    if (next.leaderId === null) next.leaderId = input.memberId; // 첫 배치 = 리더(결정론)
    return succeed(make(next));
  }
  function unassign(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['memberId'])) return fail(state, 'invalid-input');
    if (!state.members.some((m) => m.memberId === input.memberId)) return fail(state, 'unknown-member');
    const next = clone(state);
    next.members = next.members.filter((m) => m.memberId !== input.memberId);
    if (next.leaderId === input.memberId) {
      next.leaderId = next.members.length ? next.members[0].memberId : null; // 최저 슬롯 승계
    }
    return succeed(make(next));
  }
  function swapSlots(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['memberIdA', 'memberIdB'])) return fail(state, 'invalid-input');
    if (input.memberIdA === input.memberIdB) return fail(state, 'invalid-input');
    const a = state.members.find((m) => m.memberId === input.memberIdA);
    const b = state.members.find((m) => m.memberId === input.memberIdB);
    if (!a || !b) return fail(state, 'unknown-member');
    const formation = FORM_BY_ID.get(state.formationId);
    if (!roleAllowed(a.classId, formation, b.slotIndex) || !roleAllowed(b.classId, formation, a.slotIndex)) {
      return fail(state, 'role-mismatch');
    }
    const next = clone(state);
    const na = next.members.find((m) => m.memberId === a.memberId);
    const nb = next.members.find((m) => m.memberId === b.memberId);
    const t = na.slotIndex; na.slotIndex = nb.slotIndex; nb.slotIndex = t;
    sortMembers(next.members);
    return succeed(make(next));
  }
  function setFormation(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['formationId'])) return fail(state, 'invalid-input');
    const formation = FORM_BY_ID.get(input.formationId);
    if (!formation) return fail(state, 'unknown-formation');
    if (input.formationId === state.formationId) return fail(state, 'same-formation');
    // 슬롯 번호 유지 전제: 전원이 새 진형 역할에 맞아야 변경 가능(부분 변경 금지)
    for (const m of state.members) {
      if (!roleAllowed(m.classId, formation, m.slotIndex)) {
        return fail(state, 'role-mismatch', { memberId: m.memberId, slotIndex: m.slotIndex, role: formation.slots[m.slotIndex].role });
      }
    }
    const next = clone(state);
    next.formationId = input.formationId;
    return succeed(make(next));
  }
  function setLeader(state, input) {
    if (!guard(state)) return fail(null, 'invalid-state');
    if (!exactKeys(input, ['memberId'])) return fail(state, 'invalid-input');
    if (!state.members.some((m) => m.memberId === input.memberId)) return fail(state, 'unknown-member');
    if (state.leaderId === input.memberId) return fail(state, 'same-leader');
    const next = clone(state);
    next.leaderId = input.memberId;
    return succeed(make(next));
  }

  function evaluate(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
    const formation = FORM_BY_ID.get(state.formationId);
    const n = state.members.length;
    if (n === 0) {
      return deepFreeze({ ok: true, formationId: formation.id, memberCount: 0, complete: false, bonusBp: 0, recruitedCount: state.recruitedMembers.length, ownerId: state.ownerId, rosterRevision: state.rosterRevision, breakdown: { baseBp: 0, roleFitBp: 0, pairBp: 0, leaderBp: 0 }, capped: false });
    }
    const baseBp = formation.baseBonusBp;
    const roleFitBp = n * ROLE_FIT_BP; // 배치 자체가 역할 적합을 보장
    let pairBp = 0;
    const pairs = [];
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const a = state.members[i]; const b = state.members[j];
        const sa = formation.slots[a.slotIndex]; const sb = formation.slots[b.slotIndex];
        if (Math.abs(sa.x - sb.x) + Math.abs(sa.y - sb.y) !== 1) continue;
        const bp = PAIR_BP[[a.classId, b.classId].sort().join('|')] || 0;
        if (bp > 0) { pairBp += bp; pairs.push({ a: a.memberId, b: b.memberId, bp }); }
      }
    }
    const leader = state.members.find((m) => m.memberId === state.leaderId);
    const leaderBp = formation.slots[leader.slotIndex].role === 'front' ? 100 : 50;
    const raw = baseBp + roleFitBp + pairBp + leaderBp;
    const bonusBp = Math.min(raw, MAX_BONUS_BP);
    return deepFreeze({
      ok: true, formationId: formation.id, memberCount: n,
      complete: n === MAX_MEMBERS, bonusBp, recruitedCount: state.recruitedMembers.length, ownerId: state.ownerId, rosterRevision: state.rosterRevision, capped: raw > MAX_BONUS_BP,
      breakdown: { baseBp, roleFitBp, pairBp, leaderBp }, pairs,
      leaderId: state.leaderId,
      frontlineCount: state.members.filter((m) => formation.slots[m.slotIndex].role === 'front').length,
    });
  }
  function snapshotState(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({ ok: true, reason: null, snapshot: { kind: 'snapshot', ...clone(state) } });
  }
  function restoreState(snapshot) {
    try {
      if (!exactKeys(snapshot, ['kind', ...STATE_KEYS]) || snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
      const candidate = {
        schema: snapshot.schema, version: snapshot.version, ownerId: snapshot.ownerId,
        formationId: snapshot.formationId,
        members: snapshot.members, leaderId: snapshot.leaderId,
        recruitedMembers: snapshot.recruitedMembers,
        rosterRevision: snapshot.rosterRevision, rosterSourceId: snapshot.rosterSourceId,
        rosterSourceVersion: snapshot.rosterSourceVersion,
      };
      if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
      return succeed(make(candidate));
    } catch { return fail(null, 'invalid-snapshot'); }
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, SOURCE_ID, SOURCE_VERSION, ROSTER_CONTRACT,
    CLASSES, CLASS_ROLES, FORMATIONS,
    MAX_MEMBERS, MAX_RECRUITED, MAX_BONUS_BP, createState, listFormations, syncRecruitedRoster,
    assign, unassign, swapSlots, setFormation, setLeader, evaluate,
    snapshotState, restoreState,
  });
});
