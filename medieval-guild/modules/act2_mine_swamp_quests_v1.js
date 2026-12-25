'use strict';
/**
 * act2_mine_swamp_quests_v1 — 2~3막(폐광산·늪지) 주/서브 퀘스트 체인 순수 로직.
 * 주 퀘스트만 순서대로 밟아도 Lv24 3단계 유품 재료 전량이 자연 지급되고
 * (서브·반복 수집 불필요), 왕의 흔적 찢긴 지도 조각 3개가 모여 해금된다.
 * 멱등(완료 이벤트 재전송=무변화)·역행 금지·건너뛰기 거부·fail-closed.
 * 입력 무변형(mutable 입력도 동결하지 않음), 신규 반환값만 동결.
 * 보상 수치는 지급 명세일 뿐 외부 원장을 건드리지 않는다.
 * Lv24 재료는 #739 act1_economy_balance_v1 RELIC_STAGES[2] 정본과 동일:
 * steel 10 · blue_gemstone 3 · 600G. 전역 레벨 상한은 50이다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Act2MineSwampQuestsV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'act2_mine_swamp_quests_v1';
  const VERSION = '1.1.0';
  const MAX_LEVEL = 50;
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
  });

  // Lv24 3단계 유품 요구 재료·골드. #739 RELIC_STAGES[2] 정본과 동일하며,
  // 주 체인 재료 지급 합계·누적 골드 지급이 이를 정확히/충분히 덮는다(QA 검증).
  const RELIC_TIER3 = Object.freeze({
    stage: 3,
    requiredLevel: 24,
    gold: 600,
    materials: Object.freeze({ steel: 10, blue_gemstone: 3 }),
    sourceModule: 'act1_economy_balance_v1',
    sourceTable: 'RELIC_STAGES',
  });
  const MATERIAL_IDS = Object.freeze(Object.keys(RELIC_TIER3.materials));
  const MAP_FRAGMENT_IDS = Object.freeze(['mine_office', 'swamp_hut', 'drowned_shrine']);
  const TORN_MAP_ID = 'torn_map_king_trace';

  function step(id, act, zone, titleKo, minLevel, grants) {
    return Object.freeze({
      id, act, zone, titleKo, minLevel,
      xp: grants.xp, gold: grants.gold,
      materials: Object.freeze({ ...(grants.materials || {}) }),
      mapFragmentId: grants.mapFragmentId || null,
    });
  }
  // 주 체인: 폐광산(2막) -> 늪지(3막) -> 찢긴 지도 추적(Lv24).
  const MAIN_STEPS = Object.freeze([
    step('enter_abandoned_mine', 2, 'abandoned_mine', '폐광산 진입', 16, { xp: 400, gold: 120 }),
    step('clear_collapsed_gallery', 2, 'abandoned_mine', '붕괴 갱도 정리', 17, { xp: 550, gold: 160 }),
    step('defeat_mine_warden', 2, 'abandoned_mine', '광산 파수꾼 격파', 18,
      { xp: 800, gold: 300, materials: { steel: 6 }, mapFragmentId: 'mine_office' }),
    step('escape_flooded_shaft', 2, 'abandoned_mine', '침수 수직갱 탈출', 19,
      { xp: 650, gold: 200, materials: { steel: 4 } }),
    step('enter_mist_swamp', 3, 'mist_swamp', '안개 늪지 진입', 20, { xp: 700, gold: 220 }),
    step('rescue_swamp_guide', 3, 'mist_swamp', '늪지 길잡이 구조', 21,
      { xp: 850, gold: 280, materials: { blue_gemstone: 2 }, mapFragmentId: 'swamp_hut' }),
    step('purify_drowned_shrine', 3, 'mist_swamp', '침수 사당 정화', 22,
      { xp: 1000, gold: 360, materials: { blue_gemstone: 1 }, mapFragmentId: 'drowned_shrine' }),
    step('follow_torn_map', 3, 'king_trace', '찢긴 지도를 따라 왕의 흔적 추적', 24, { xp: 1200, gold: 500 }),
  ]);
  const MAIN_BY_ID = new Map(MAIN_STEPS.map((s, i) => [s.id, { step: s, index: i }]));

  function sub(id, zone, titleKo, minLevel, unlockAfterMainCount, xp, gold) {
    return Object.freeze({ id, zone, titleKo, minLevel, unlockAfterMainCount, xp, gold });
  }
  // 서브: 유품 재료/지도 조각을 주지 않는다(주 체인만으로 충분함을 보장).
  const SUBQUESTS = Object.freeze([
    sub('lost_miners', 'abandoned_mine', '실종 광부 수색', 16, 1, 300, 150),
    sub('salt_cart_recovery', 'abandoned_mine', '소금 수레 회수', 17, 2, 350, 220),
    sub('leech_harvest', 'mist_swamp', '약용 거머리 채집', 20, 5, 420, 260),
    sub('firefly_lanterns', 'mist_swamp', '반딧불 등불 밝히기', 21, 6, 480, 300),
  ]);
  const SUB_BY_ID = new Map(SUBQUESTS.map((q) => [q.id, q]));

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
  const exactKeys = (v, keys) => isPlain(v)
    && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  // state는 호출자 소유일 수 있으므로 절대 동결하지 않는다(mutable 입력 보호).
  // 새로 만든 info와 결과 껍데기만 동결한다. 신규 state는 buildState가 동결한다.
  function fail(state, reason, info) {
    return Object.freeze({ ok: false, reason, state, ...(info ? { info: deepFreeze(info) } : {}) });
  }
  function succeed(state, info) {
    return Object.freeze({ ok: true, reason: null, state, ...(info ? { info: deepFreeze(info) } : {}) });
  }

  // mainStepIndex로부터 파생되는 기대값(복원 위조 검사용 단일 진실).
  function derived(mainStepIndex, completedSubquestIds) {
    const materials = { steel: 0, blue_gemstone: 0 };
    const mapFragments = [];
    let xpGranted = 0; let goldGranted = 0;
    for (let i = 0; i < mainStepIndex; i += 1) {
      const s = MAIN_STEPS[i];
      xpGranted += s.xp; goldGranted += s.gold;
      for (const m of MATERIAL_IDS) materials[m] += s.materials[m] || 0;
      if (s.mapFragmentId) mapFragments.push(s.mapFragmentId);
    }
    for (const id of completedSubquestIds) {
      const q = SUB_BY_ID.get(id);
      xpGranted += q.xp; goldGranted += q.gold;
    }
    mapFragments.sort();
    return { materials, mapFragments, xpGranted, goldGranted };
  }
  const materialsComplete = (materials) => MATERIAL_IDS.every((m) => materials[m] >= RELIC_TIER3.materials[m]);

  const STATE_KEYS = ['schema', 'version', 'mainStepIndex', 'completedSubquestIds',
    'materials', 'mapFragments', 'tornMapUnlocked', 'xpGranted', 'goldGranted'];
  function isValidState(s) {
    try {
      if (!exactKeys(s, STATE_KEYS) || s.schema !== MODULE_ID || s.version !== VERSION) return false;
      if (!isInt(s.mainStepIndex) || s.mainStepIndex < 0 || s.mainStepIndex > MAIN_STEPS.length) return false;
      if (!Array.isArray(s.completedSubquestIds) || Object.getPrototypeOf(s.completedSubquestIds) !== Array.prototype) return false;
      if (Object.keys(s.completedSubquestIds).length !== s.completedSubquestIds.length) return false;
      let prev = '';
      for (const id of s.completedSubquestIds) {
        const q = SUB_BY_ID.get(id);
        if (!q || id <= prev) return false; // 정렬+중복 금지
        if (q.unlockAfterMainCount > s.mainStepIndex) return false; // 해금 전 완료 위조 금지
        prev = id;
      }
      if (!exactKeys(s.materials, MATERIAL_IDS)) return false;
      if (!Array.isArray(s.mapFragments) || Object.keys(s.mapFragments).length !== s.mapFragments.length) return false;
      const d = derived(s.mainStepIndex, s.completedSubquestIds);
      for (const m of MATERIAL_IDS) if (s.materials[m] !== d.materials[m]) return false;
      if (s.mapFragments.length !== d.mapFragments.length) return false;
      for (let i = 0; i < d.mapFragments.length; i += 1) if (s.mapFragments[i] !== d.mapFragments[i]) return false;
      if (s.tornMapUnlocked !== (d.mapFragments.length === MAP_FRAGMENT_IDS.length)) return false;
      if (s.xpGranted !== d.xpGranted || s.goldGranted !== d.goldGranted) return false;
      return true;
    } catch { return false; }
  }
  const guard = (s) => (isValidState(s) ? s : null);
  function buildState(mainStepIndex, completedSubquestIds) {
    const subs = completedSubquestIds.slice().sort();
    const d = derived(mainStepIndex, subs);
    return deepFreeze({
      schema: MODULE_ID, version: VERSION, mainStepIndex,
      completedSubquestIds: subs, materials: d.materials, mapFragments: d.mapFragments,
      tornMapUnlocked: d.mapFragments.length === MAP_FRAGMENT_IDS.length,
      xpGranted: d.xpGranted, goldGranted: d.goldGranted,
    });
  }

  function createState(input = {}) {
    if (!exactKeys(input, [])) return fail(null, 'invalid-input');
    return succeed(buildState(0, []), { changed: true });
  }
  function listMainSteps() { return deepFreeze(MAIN_STEPS.map((s) => ({ ...s, materials: { ...s.materials } }))); }
  function listSubquests() { return deepFreeze(SUBQUESTS.map((q) => ({ ...q }))); }

  function validLevel(v) { return isInt(v) && v >= 1 && v <= MAX_LEVEL; }

  function applyMain(state, event) {
    const found = MAIN_BY_ID.get(event.stepId);
    if (!found) return fail(state, 'unknown-step');
    if (!validLevel(event.playerLevel)) return fail(state, 'invalid-level');
    if (found.index < state.mainStepIndex) {
      // 멱등: 이미 완료한 단계 재전송은 무변화, 보상 재지급 없음.
      return succeed(state, { changed: false, idempotent: true, stepId: event.stepId, grants: emptyGrants() });
    }
    if (found.index > state.mainStepIndex) {
      return fail(state, 'out-of-order', { expectedStepId: MAIN_STEPS[state.mainStepIndex].id, stepId: event.stepId });
    }
    if (event.playerLevel < found.step.minLevel) {
      return fail(state, 'level-too-low', { requiredLevel: found.step.minLevel, stepId: event.stepId });
    }
    // 마지막 단계는 찢긴 지도 해금이 전제(조각 3개는 앞 단계에서 자연 수집).
    if (event.stepId === 'follow_torn_map' && !state.tornMapUnlocked) return fail(state, 'torn-map-locked');
    const next = buildState(state.mainStepIndex + 1, state.completedSubquestIds);
    return succeed(next, {
      changed: true, idempotent: false, stepId: event.stepId,
      grants: grantsOf(found.step),
      tornMapJustUnlocked: !state.tornMapUnlocked && next.tornMapUnlocked,
      relicTier3Ready: event.playerLevel >= RELIC_TIER3.requiredLevel
        && materialsComplete(next.materials) && next.goldGranted >= RELIC_TIER3.gold,
    });
  }
  function emptyGrants() { return { xp: 0, gold: 0, materials: {}, mapFragmentId: null }; }
  function grantsOf(s) { return { xp: s.xp, gold: s.gold, materials: { ...s.materials }, mapFragmentId: s.mapFragmentId }; }

  function applySubquest(state, event) {
    const q = SUB_BY_ID.get(event.questId);
    if (!q) return fail(state, 'unknown-quest');
    if (!validLevel(event.playerLevel)) return fail(state, 'invalid-level');
    if (state.completedSubquestIds.includes(event.questId)) {
      return succeed(state, { changed: false, idempotent: true, questId: event.questId, grants: emptyGrants() });
    }
    if (state.mainStepIndex < q.unlockAfterMainCount) {
      return fail(state, 'quest-locked', { questId: event.questId, unlockAfterMainCount: q.unlockAfterMainCount });
    }
    if (event.playerLevel < q.minLevel) {
      return fail(state, 'level-too-low', { requiredLevel: q.minLevel, questId: event.questId });
    }
    const next = buildState(state.mainStepIndex, [...state.completedSubquestIds, event.questId]);
    return succeed(next, {
      changed: true, idempotent: false, questId: event.questId,
      grants: { xp: q.xp, gold: q.gold, materials: {}, mapFragmentId: null },
    });
  }

  // event: {kind:'main', stepId, playerLevel} | {kind:'subquest', questId, playerLevel}
  // 역행/초기화 같은 종류는 존재하지 않으며 전부 거부된다.
  function applyEvent(state, event) {
    if (!guard(state)) return fail(null, 'invalid-state');
    try {
      if (!isPlain(event) || typeof event.kind !== 'string') return fail(state, 'invalid-event');
      if (event.kind === 'main') {
        if (!exactKeys(event, ['kind', 'stepId', 'playerLevel']) || typeof event.stepId !== 'string') return fail(state, 'invalid-event');
        return applyMain(state, event);
      }
      if (event.kind === 'subquest') {
        if (!exactKeys(event, ['kind', 'questId', 'playerLevel']) || typeof event.questId !== 'string') return fail(state, 'invalid-event');
        return applySubquest(state, event);
      }
      return fail(state, 'unknown-event-kind');
    } catch { return fail(state, 'invalid-event'); }
  }

  function getSummary(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state' });
    const done = state.mainStepIndex >= MAIN_STEPS.length;
    const next = done ? null : MAIN_STEPS[state.mainStepIndex];
    const missing = {};
    for (const m of MATERIAL_IDS) missing[m] = Math.max(0, RELIC_TIER3.materials[m] - state.materials[m]);
    return deepFreeze({
      ok: true,
      act: done ? 3 : next.act,
      chainComplete: done,
      mainStepIndex: state.mainStepIndex, mainTotal: MAIN_STEPS.length,
      nextStepId: next ? next.id : null,
      nextStepMinLevel: next ? next.minLevel : null,
      completedSubquestIds: state.completedSubquestIds.slice(),
      availableSubquestIds: SUBQUESTS
        .filter((q) => state.mainStepIndex >= q.unlockAfterMainCount
          && !state.completedSubquestIds.includes(q.id)).map((q) => q.id),
      materials: { ...state.materials }, missingMaterials: missing,
      relicTier3MaterialsComplete: materialsComplete(state.materials),
      relicTier3RequiredLevel: RELIC_TIER3.requiredLevel,
      relicTier3GoldCost: RELIC_TIER3.gold,
      relicTier3GoldCoveredByGrants: state.goldGranted >= RELIC_TIER3.gold,
      maxLevel: MAX_LEVEL,
      mapFragmentCount: state.mapFragments.length, mapFragmentTotal: MAP_FRAGMENT_IDS.length,
      tornMapId: TORN_MAP_ID, tornMapUnlocked: state.tornMapUnlocked,
      xpGranted: state.xpGranted, goldGranted: state.goldGranted,
      progressBasisPoints: Math.floor((state.mainStepIndex * 10000) / MAIN_STEPS.length),
    });
  }
  function snapshotState(state) {
    if (!guard(state)) return deepFreeze({ ok: false, reason: 'invalid-state', snapshot: null });
    return deepFreeze({
      ok: true, reason: null,
      snapshot: {
        kind: 'snapshot', schema: MODULE_ID, version: VERSION,
        mainStepIndex: state.mainStepIndex,
        completedSubquestIds: state.completedSubquestIds.slice(),
        materials: { ...state.materials }, mapFragments: state.mapFragments.slice(),
        tornMapUnlocked: state.tornMapUnlocked,
        xpGranted: state.xpGranted, goldGranted: state.goldGranted,
      },
    });
  }
  function restoreState(snapshot) {
    try {
      if (!exactKeys(snapshot, ['kind', ...STATE_KEYS]) || snapshot.kind !== 'snapshot') return fail(null, 'invalid-snapshot');
      const candidate = {
        schema: snapshot.schema, version: snapshot.version,
        mainStepIndex: snapshot.mainStepIndex,
        completedSubquestIds: snapshot.completedSubquestIds,
        materials: snapshot.materials, mapFragments: snapshot.mapFragments,
        tornMapUnlocked: snapshot.tornMapUnlocked,
        xpGranted: snapshot.xpGranted, goldGranted: snapshot.goldGranted,
      };
      if (!isValidState(candidate)) return fail(null, 'invalid-snapshot');
      return succeed(buildState(candidate.mainStepIndex, candidate.completedSubquestIds), { changed: true });
    } catch { return fail(null, 'invalid-snapshot'); }
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, MAX_LEVEL, MAIN_STEPS, SUBQUESTS,
    RELIC_TIER3, MATERIAL_IDS, MAP_FRAGMENT_IDS, TORN_MAP_ID,
    createState, listMainSteps, listSubquests, applyEvent,
    getSummary, snapshotState, restoreState,
  });
});
