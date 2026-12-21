// Dark Muse Engine v3.4.1 — Narrative Intelligence
// Quest branch consistency, dialogue tone/honorific rules, foreshadow payoff
// tracking, choice-consequence reflection plans. Pure logic, import 0.
export const BLOCK_META = Object.freeze({
  id: 'dark_muse_narrative_v49', version: '3.4.1', kind: 'pure', deps: Object.freeze([]),
});
const MAX = 500, MAXSTR = 2000;
const bad = (reason) => Object.freeze({ ok: false, reason });
function snap(v, depth = 0) {
  if (depth > 10) return undefined;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (Array.isArray(v)) {
    if (v.length > MAX) return undefined;
    const out = [];
    for (let i = 0; i < v.length; i++) {
      const d = Object.getOwnPropertyDescriptor(v, i);
      if (!d || !('value' in d)) return undefined;
      const s = snap(d.value, depth + 1); if (s === undefined) return undefined;
      out.push(s);
    }
    return out;
  }
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return undefined;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return undefined;
      const s = snap(d.value, depth + 1); if (s === undefined) return undefined;
      out[k] = s;
    }
    return out;
  }
  return undefined;
}
const isId = (s) => typeof s === 'string' && s.length > 0 && s.length <= 128 && !/[\s]/.test(s);

// Quest branch graph consistency: reachability, dead ends, flag conflicts.
// Path-sensitive (v3.4.1): a state is (node, flags held on that path), so a
// flag set on one branch never leaks into a sibling branch, and the verdict
// does not depend on choice/node order. A node is reachable only via a path
// whose choices' requires were all held along that same path. A choice that
// no arrival path can satisfy is flagged; a reachable non-ending state with
// no traversable choice is a dead end (soft-lock), while an optional gated
// choice stays legal when another choice remains traversable. Exact state
// exploration is capped fail-closed instead of returning a wrong verdict.
const MAX_QUEST_STATES = 20000;
export function auditQuestBranches(input) {
  const q = snap(input); if (!q || !Array.isArray(q.nodes) || !isId(q.start)) return bad('invalid-quest');
  const byId = new Map();
  for (const n of q.nodes) {
    if (!n || !isId(n.id) || byId.has(n.id) || !Array.isArray(n.choices)) return bad('invalid-node');
    byId.set(n.id, n);
  }
  if (!byId.has(q.start)) return bad('start-missing');
  if (q.initialFlags !== undefined && !Array.isArray(q.initialFlags)) return bad('invalid-flag');
  const initial = new Set();
  for (const f of (q.initialFlags || [])) { if (!isId(f)) return bad('invalid-flag'); initial.add(f); }
  // Validate the whole graph fail-closed, including unreachable nodes.
  // knownFlags = initial flags plus every flag set by any node; it only
  // distinguishes "never set anywhere" from "set, but not held on this path".
  const knownFlags = new Set(initial);
  for (const n of q.nodes) {
    if (n.sets !== undefined && !Array.isArray(n.sets)) return bad('invalid-flag');
    for (const f of (n.sets || [])) { if (!isId(f)) return bad('invalid-flag'); knownFlags.add(f); }
    for (const c of n.choices) {
      if (!c || !isId(c.to)) return bad('invalid-choice');
      if (c.requires !== undefined && !Array.isArray(c.requires)) return bad('invalid-flag');
      for (const f of (c.requires || [])) if (!isId(f)) return bad('invalid-flag');
    }
  }
  const holds = (held, req) => req.every((f) => held.has(f));
  // arrivals: node id -> every distinct effective flag set held on arrival
  // (initial/path flags plus the node's own sets). No dominance pruning:
  // a subset arrival can be a soft-lock even when a superset arrival is not.
  const arrivals = new Map(), seenStates = new Set(), stack = [];
  const pushState = (id, heldBefore) => {
    const held = new Set(heldBefore);
    for (const f of (byId.get(id).sets || [])) held.add(f);
    const key = JSON.stringify([id, [...held].sort()]);
    if (seenStates.has(key)) return true;
    if (seenStates.size >= MAX_QUEST_STATES) return false;
    seenStates.add(key);
    if (!arrivals.has(id)) arrivals.set(id, []);
    arrivals.get(id).push(held);
    stack.push({ id, held });
    return true;
  };
  if (!pushState(q.start, initial)) return bad('quest-state-space-too-large');
  while (stack.length) {
    const { id, held } = stack.pop();
    for (const c of byId.get(id).choices) {
      if (!byId.has(c.to)) continue;
      if (holds(held, c.requires || []) && !pushState(c.to, held))
        return bad('quest-state-space-too-large');
    }
  }
  const issues = [];
  for (const [id, heldSets] of arrivals) {
    const n = byId.get(id);
    const traversable = (held) => n.choices.some((c) => byId.has(c.to) && holds(held, c.requires || []));
    if (n.ending !== true && heldSets.some((held) => !traversable(held)))
      issues.push({ code: 'dead-end', node: id });
    const missingSeen = new Set(), neverSeen = new Set(), notHeldSeen = new Set();
    for (const c of n.choices) {
      if (!byId.has(c.to)) {
        if (!missingSeen.has(c.to)) { missingSeen.add(c.to); issues.push({ code: 'missing-target', node: id, to: c.to }); }
        continue;
      }
      const req = c.requires || [];
      for (const f of req) {
        if (!knownFlags.has(f) && !neverSeen.has(f)) {
          neverSeen.add(f); issues.push({ code: 'flag-never-set', node: id, flag: f });
        }
      }
      // Set somewhere (or initial) yet no single arrival path holds them all
      // together: e.g. the key exists only on a sibling branch.
      if (req.length > 0 && req.every((f) => knownFlags.has(f))
          && !heldSets.some((held) => holds(held, req))) {
        const requires = Object.freeze([...new Set(req)].sort());
        const key = JSON.stringify([c.to, requires]);
        if (!notHeldSeen.has(key)) {
          notHeldSeen.add(key);
          issues.push({ code: 'requires-not-held', node: id, to: c.to, requires });
        }
      }
    }
  }
  for (const id of byId.keys()) if (!arrivals.has(id)) issues.push({ code: 'unreachable', node: id });
  const endings = [...arrivals.keys()].filter((id) => byId.get(id).ending === true).sort();
  if (endings.length === 0) issues.push({ code: 'no-reachable-ending' });
  // Deterministic output: identical verdict/issues for any choice/node order.
  const issueKey = (i) => JSON.stringify([i.code, i.node || '', i.to || '', i.flag || '', i.requires || []]);
  issues.sort((a, b) => (issueKey(a) < issueKey(b) ? -1 : issueKey(a) > issueKey(b) ? 1 : 0));
  return Object.freeze({ ok: true, consistent: issues.length === 0, issues: Object.freeze(issues),
    reachable: arrivals.size, endings: Object.freeze(endings) });
}

// Dialogue tone & honorific rules per speaker relationship.
const TONES = Object.freeze(['formal', 'casual', 'archaic', 'hostile', 'warm']);
export function auditDialogue(input) {
  const d = snap(input);
  if (!d || !Array.isArray(d.lines) || !d.rules || typeof d.rules !== 'object') return bad('invalid-dialogue');
  const issues = [];
  for (const line of d.lines) {
    if (!line || !isId(line.speaker) || typeof line.text !== 'string' || line.text.length > MAXSTR)
      return bad('invalid-line');
    const rule = d.rules[line.speaker];
    if (!rule) { issues.push({ code: 'no-rule', speaker: line.speaker }); continue; }
    if (!TONES.includes(rule.tone)) return bad('invalid-tone');
    if (line.tone !== undefined && line.tone !== rule.tone)
      issues.push({ code: 'tone-mismatch', speaker: line.speaker, expected: rule.tone, got: line.tone });
    for (const banned of (Array.isArray(rule.bannedWords) ? rule.bannedWords : [])) {
      if (typeof banned !== 'string' || banned.length === 0) return bad('invalid-banned');
      if (line.text.includes(banned)) issues.push({ code: 'banned-word', speaker: line.speaker, word: banned });
    }
    if (rule.honorific === true && typeof rule.honorificMarker === 'string' && rule.honorificMarker.length > 0
        && line.addressesSuperior === true && !line.text.includes(rule.honorificMarker))
      issues.push({ code: 'honorific-missing', speaker: line.speaker });
    if (rule.maxLength !== undefined) {
      if (!Number.isSafeInteger(rule.maxLength) || rule.maxLength <= 0) return bad('invalid-max-length');
      if (line.text.length > rule.maxLength) issues.push({ code: 'too-long', speaker: line.speaker });
    }
  }
  return Object.freeze({ ok: true, consistent: issues.length === 0, issues: Object.freeze(issues), checked: d.lines.length });
}

// Foreshadow setup/payoff tracking.
export function trackForeshadowing(input) {
  const f = snap(input);
  if (!f || !Array.isArray(f.setups) || !Array.isArray(f.payoffs)) return bad('invalid-foreshadow');
  const setups = new Map();
  for (const s of f.setups) {
    if (!s || !isId(s.id) || !Number.isSafeInteger(s.act) || s.act < 1 || setups.has(s.id)) return bad('invalid-setup');
    setups.set(s.id, s);
  }
  const paid = new Set(), issues = [];
  for (const p of f.payoffs) {
    if (!p || !isId(p.id) || !Number.isSafeInteger(p.act) || p.act < 1) return bad('invalid-payoff');
    const s = setups.get(p.id);
    if (!s) { issues.push({ code: 'payoff-without-setup', id: p.id }); continue; }
    if (p.act < s.act) issues.push({ code: 'payoff-before-setup', id: p.id });
    if (paid.has(p.id)) issues.push({ code: 'duplicate-payoff', id: p.id });
    paid.add(p.id);
  }
  const open = [...setups.keys()].filter((id) => !paid.has(id));
  const currentAct = Number.isSafeInteger(f.currentAct) ? f.currentAct : null;
  const overdue = currentAct === null ? [] : open.filter((id) => setups.get(id).dueAct !== undefined
    && Number.isSafeInteger(setups.get(id).dueAct) && setups.get(id).dueAct < currentAct);
  return Object.freeze({ ok: true, open: Object.freeze(open), overdue: Object.freeze(overdue),
    paidCount: paid.size, issues: Object.freeze(issues),
    complete: open.length === 0 && issues.length === 0 });
}

// Choice consequence reflection plan: which later scenes must react.
export function planChoiceReflection(input) {
  const c = snap(input);
  if (!c || !Array.isArray(c.choices) || !Array.isArray(c.scenes)) return bad('invalid-reflection');
  const sceneIds = new Set();
  for (const s of c.scenes) { if (!s || !isId(s.id) || sceneIds.has(s.id)) return bad('invalid-scene'); sceneIds.add(s.id); }
  const plan = [], issues = [];
  for (const ch of c.choices) {
    if (!ch || !isId(ch.id) || !Array.isArray(ch.effects)) return bad('invalid-choice');
    const reflections = [];
    for (const e of ch.effects) {
      if (!e || !isId(e.flag) || !Array.isArray(e.reflectIn)) return bad('invalid-effect');
      for (const sid of e.reflectIn) {
        if (!isId(sid)) return bad('invalid-scene-ref');
        if (!sceneIds.has(sid)) { issues.push({ code: 'reflect-scene-missing', choice: ch.id, scene: sid }); continue; }
        reflections.push(Object.freeze({ flag: e.flag, scene: sid, kind: typeof e.kind === 'string' ? e.kind : 'dialogue' }));
      }
      if (e.reflectIn.length === 0) issues.push({ code: 'effect-never-reflected', choice: ch.id, flag: e.flag });
    }
    plan.push(Object.freeze({ choice: ch.id, reflections: Object.freeze(reflections),
      payout: 0, previewOnly: true }));
  }
  return Object.freeze({ ok: true, plan: Object.freeze(plan), issues: Object.freeze(issues),
    complete: issues.length === 0 });
}

export function auditNarrative(input) {
  const n = snap(input); if (!n) return bad('invalid-narrative');
  const parts = {};
  if (n.quest !== undefined) { parts.quest = auditQuestBranches(n.quest); if (!parts.quest.ok) return parts.quest; }
  if (n.dialogue !== undefined) { parts.dialogue = auditDialogue(n.dialogue); if (!parts.dialogue.ok) return parts.dialogue; }
  if (n.foreshadow !== undefined) { parts.foreshadow = trackForeshadowing(n.foreshadow); if (!parts.foreshadow.ok) return parts.foreshadow; }
  if (n.reflection !== undefined) { parts.reflection = planChoiceReflection(n.reflection); if (!parts.reflection.ok) return parts.reflection; }
  if (Object.keys(parts).length === 0) return bad('empty-narrative');
  const consistent = Object.values(parts).every((p) =>
    (p.consistent === undefined || p.consistent) && (p.complete === undefined || p.complete));
  return Object.freeze({ ok: true, consistent, parts: Object.freeze(parts) });
}
