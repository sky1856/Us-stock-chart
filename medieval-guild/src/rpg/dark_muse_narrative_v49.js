// Dark Muse Engine v3.4.0 — Narrative Intelligence
// Quest branch consistency, dialogue tone/honorific rules, foreshadow payoff
// tracking, choice-consequence reflection plans. Pure logic, import 0.
export const BLOCK_META = Object.freeze({
  id: 'dark_muse_narrative_v49', version: '3.4.0', kind: 'pure', deps: Object.freeze([]),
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
export function auditQuestBranches(input) {
  const q = snap(input); if (!q || !Array.isArray(q.nodes) || !isId(q.start)) return bad('invalid-quest');
  const byId = new Map();
  for (const n of q.nodes) {
    if (!n || !isId(n.id) || byId.has(n.id) || !Array.isArray(n.choices)) return bad('invalid-node');
    byId.set(n.id, n);
  }
  if (!byId.has(q.start)) return bad('start-missing');
  const issues = [], seen = new Set([q.start]), stack = [q.start];
  const flagSets = new Map();
  while (stack.length) {
    const id = stack.pop(), n = byId.get(id);
    for (const f of (Array.isArray(n.sets) ? n.sets : [])) {
      if (!isId(f)) return bad('invalid-flag');
      if (!flagSets.has(f)) flagSets.set(f, []);
      flagSets.get(f).push(id);
    }
    if (n.choices.length === 0 && n.ending !== true) issues.push({ code: 'dead-end', node: id });
    for (const c of n.choices) {
      if (!c || !isId(c.to)) return bad('invalid-choice');
      if (!byId.has(c.to)) { issues.push({ code: 'missing-target', node: id, to: c.to }); continue; }
      for (const f of (Array.isArray(c.requires) ? c.requires : [])) {
        if (!isId(f)) return bad('invalid-flag');
        if (!flagSets.has(f) && !(Array.isArray(q.initialFlags) && q.initialFlags.includes(f)))
          issues.push({ code: 'flag-never-set', node: id, flag: f });
      }
      if (!seen.has(c.to)) { seen.add(c.to); stack.push(c.to); }
    }
  }
  for (const id of byId.keys()) if (!seen.has(id)) issues.push({ code: 'unreachable', node: id });
  const endings = [...seen].filter((id) => byId.get(id).ending === true);
  if (endings.length === 0) issues.push({ code: 'no-reachable-ending' });
  return Object.freeze({ ok: true, consistent: issues.length === 0, issues: Object.freeze(issues),
    reachable: seen.size, endings: Object.freeze(endings) });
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
