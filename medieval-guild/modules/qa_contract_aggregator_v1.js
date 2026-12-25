'use strict';
/**
 * qa_contract_aggregator_v1 — 계약 해시/호환성 점검 순수 모듈.
 * 모듈 디스크립터 목록을 받아 정규형(canonical) 해시를 계산하고
 * 중복/의존성 누락/버전 불일치/QA 미완/해시 불일치를 점검한다.
 * 전부 통과해도 승인 플래그는 전부 false다: 이 모듈은 닷 검수·초코
 * 머지·본편 배선을 대신 승인하지 않는다(finalPass/mergeAllowed/
 * integrationApproved/deployAllowed = false 고정).
 * 해시는 FNV-1a 64bit(결정론, 암호학적 용도 아님). getter는 호출하지
 * 않는다(descriptor 스냅샷, getter/순환/깊이초과 = 거부).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QaContractAggregatorV1 = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MODULE_ID = 'qa_contract_aggregator_v1';
  const VERSION = '1.0.0';
  const MAX_MODULES = 256;
  const MAX_DEPS = 64;
  const MAX_DEPTH = 16;
  const MAX_CANONICAL_LENGTH = 65536;
  const APPROVAL = Object.freeze({
    finalPass: false, mergeAllowed: false,
    integrationApproved: false, deployAllowed: false,
  });
  const BLOCK_META = Object.freeze({
    id: MODULE_ID, version: VERSION, kind: 'pure-logic', deterministic: true,
    failClosed: true, dependencies: Object.freeze([]),
    hashAlgorithm: 'fnv1a-64-canonical-json', cryptographic: false,
    approvalFlagsAlwaysFalse: true, getterFailClosed: true,
  });

  const isInt = (v) => typeof v === 'number' && Number.isSafeInteger(v);
  const ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
  const HASH_RE = /^[0-9a-f]{16}$/;
  function deepFreeze(v) {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      for (const k of Object.keys(v)) deepFreeze(v[k]);
      Object.freeze(v);
    }
    return v;
  }
  function snap(v, keys) {
    try {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
      const p = Object.getPrototypeOf(v);
      if (p !== Object.prototype && p !== null) return null;
      if (Object.getOwnPropertySymbols(v).length !== 0) return null;
      const d = Object.getOwnPropertyDescriptors(v);
      if (Object.keys(d).length !== keys.length) return null;
      const out = {};
      for (const k of keys) {
        const desc = d[k];
        if (!desc || !desc.enumerable || !('value' in desc)) return null;
        out[k] = desc.value;
      }
      return out;
    } catch { return null; }
  }
  function snapArray(v, max) {
    try {
      if (!Array.isArray(v)) return null;
      if (Object.getOwnPropertySymbols(v).length !== 0) return null;
      const d = Object.getOwnPropertyDescriptors(v);
      const len = d.length;
      if (!len || !('value' in len) || !isInt(len.value) || len.value < 0 || len.value > max) return null;
      if (Object.keys(d).length !== len.value + 1) return null;
      const out = [];
      for (let i = 0; i < len.value; i += 1) {
        const desc = d[String(i)];
        if (!desc || !desc.enumerable || !('value' in desc)) return null;
        out.push(desc.value);
      }
      return out;
    } catch { return null; }
  }

  // 정규형 직렬화: 키 정렬, getter 미호출, 순환/비유한수/함수/심볼 거부.
  function canonicalize(value) {
    const seen = new Set();
    function walk(v, depth) {
      if (depth > MAX_DEPTH) return null;
      if (v === null) return 'null';
      if (typeof v === 'boolean') return v ? 'true' : 'false';
      if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
      if (typeof v === 'string') return JSON.stringify(v);
      if (typeof v !== 'object') return null;
      if (seen.has(v)) return null;
      seen.add(v);
      try {
        if (Object.getOwnPropertySymbols(v).length !== 0) return null;
        const d = Object.getOwnPropertyDescriptors(v);
        if (Array.isArray(v)) {
          const len = d.length;
          if (!len || !('value' in len) || !isInt(len.value) || len.value < 0) return null;
          if (Object.keys(d).length !== len.value + 1) return null;
          const parts = [];
          for (let i = 0; i < len.value; i += 1) {
            const desc = d[String(i)];
            if (!desc || !desc.enumerable || !('value' in desc)) return null;
            const part = walk(desc.value, depth + 1);
            if (part === null) return null;
            parts.push(part);
          }
          return `[${parts.join(',')}]`;
        }
        const p = Object.getPrototypeOf(v);
        if (p !== Object.prototype && p !== null) return null;
        const keys = Object.keys(d).sort();
        const parts = [];
        for (const k of keys) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') return null;
          const desc = d[k];
          if (!desc.enumerable || !('value' in desc)) return null;
          const part = walk(desc.value, depth + 1);
          if (part === null) return null;
          parts.push(`${JSON.stringify(k)}:${part}`);
        }
        return `{${parts.join(',')}}`;
      } catch { return null; } finally { seen.delete(v); }
    }
    const canonical = walk(value, 0);
    if (canonical === null || canonical.length > MAX_CANONICAL_LENGTH) {
      return deepFreeze({ ok: false, reason: 'uncanonicalizable', canonical: null, hash: null, applied: false });
    }
    // FNV-1a 64bit over UTF-16 code units (결정론; 암호학 아님).
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    for (let i = 0; i < canonical.length; i += 1) {
      h ^= BigInt(canonical.charCodeAt(i));
      h = (h * prime) & mask;
    }
    return deepFreeze({
      ok: true, reason: null, canonical,
      hash: h.toString(16).padStart(16, '0'), applied: false,
    });
  }
  function hashContract(contract) {
    const r = canonicalize(contract);
    return deepFreeze({ ok: r.ok, reason: r.reason, hash: r.hash, applied: false });
  }

  function parseVersion(v) {
    if (typeof v !== 'string') return null;
    const m = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(v);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  function cmpVersion(a, b) {
    for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    return 0;
  }
  // 요구 버전: '1.2.3'(정확) | '^1.2.3'(같은 major, 이상) | '>=1.2.3'
  function satisfies(actual, requirement) {
    if (typeof requirement !== 'string') return false;
    let op = 'exact';
    let body = requirement;
    if (body.startsWith('^')) { op = 'caret'; body = body.slice(1); }
    else if (body.startsWith('>=')) { op = 'gte'; body = body.slice(2); }
    const req = parseVersion(body);
    if (!req || !actual) return false;
    if (op === 'exact') return cmpVersion(actual, req) === 0;
    if (op === 'gte') return cmpVersion(actual, req) >= 0;
    return actual[0] === req[0] && cmpVersion(actual, req) >= 0;
  }

  const DESCRIPTOR_KEYS = ['moduleId', 'version', 'kind', 'contract', 'contractHash', 'dependencies', 'qa'];
  const DEP_KEYS = ['moduleId', 'requirement'];
  const QA_KEYS = ['passed', 'total'];

  /**
   * 디스크립터 목록 집계. contractHash가 null이면 계산값을 채워 보고하고,
   * 값이 있으면 재계산과 대조한다. 이슈가 하나라도 있으면 compatible:false.
   * 승인 플래그는 결과와 무관하게 전부 false.
   */
  function aggregateContracts(rawInput) {
    const input = snap(rawInput, ['modules']);
    const rawModules = input ? snapArray(input.modules, MAX_MODULES) : null;
    if (!rawModules || rawModules.length === 0) {
      return deepFreeze({
        ok: false, reason: 'invalid-input', compatible: false, applied: false,
        modules: [], issues: [{ code: 'invalid-input', moduleId: null }],
        approval: { ...APPROVAL },
      });
    }
    const issues = [];
    const parsed = [];
    const byId = new Map();
    for (const raw of rawModules) {
      const d = snap(raw, DESCRIPTOR_KEYS);
      if (!d || typeof d.moduleId !== 'string' || !ID_RE.test(d.moduleId)) {
        issues.push({ code: 'invalid-descriptor', moduleId: null });
        continue;
      }
      const id = d.moduleId;
      if (byId.has(id)) { issues.push({ code: 'duplicate-module', moduleId: id }); continue; }
      const version = parseVersion(d.version);
      if (!version) issues.push({ code: 'invalid-version', moduleId: id });
      if (d.kind !== 'pure-logic' && d.kind !== 'pure-module') issues.push({ code: 'invalid-kind', moduleId: id });
      const hashed = canonicalize(d.contract);
      if (!hashed.ok) issues.push({ code: 'uncanonicalizable-contract', moduleId: id });
      else if (d.contractHash !== null && d.contractHash !== hashed.hash) {
        issues.push({ code: 'contract-hash-mismatch', moduleId: id });
      }
      if (d.contractHash !== null && (typeof d.contractHash !== 'string' || !HASH_RE.test(d.contractHash))) {
        issues.push({ code: 'invalid-contract-hash', moduleId: id });
      }
      const depsRaw = snapArray(d.dependencies, MAX_DEPS);
      const deps = [];
      if (!depsRaw) issues.push({ code: 'invalid-dependencies', moduleId: id });
      else {
        const depSeen = new Set();
        for (const depRaw of depsRaw) {
          const dep = snap(depRaw, DEP_KEYS);
          if (!dep || typeof dep.moduleId !== 'string' || !ID_RE.test(dep.moduleId)
            || typeof dep.requirement !== 'string') {
            issues.push({ code: 'invalid-dependency', moduleId: id });
            continue;
          }
          if (dep.moduleId === id) { issues.push({ code: 'self-dependency', moduleId: id }); continue; }
          if (depSeen.has(dep.moduleId)) { issues.push({ code: 'duplicate-dependency', moduleId: id }); continue; }
          depSeen.add(dep.moduleId);
          deps.push(dep);
        }
      }
      const qa = snap(d.qa, QA_KEYS);
      if (!qa || !isInt(qa.passed) || !isInt(qa.total) || qa.total < 1
        || qa.passed < 0 || qa.passed > qa.total) {
        issues.push({ code: 'invalid-qa', moduleId: id });
      } else if (qa.passed !== qa.total) {
        issues.push({ code: 'qa-incomplete', moduleId: id });
      }
      const entry = {
        moduleId: id, version: typeof d.version === 'string' ? d.version : null,
        parsedVersion: version, kind: typeof d.kind === 'string' ? d.kind : null,
        contractHash: hashed.ok ? hashed.hash : null,
        dependencies: deps,
        qa: qa && isInt(qa.passed) && isInt(qa.total) ? { passed: qa.passed, total: qa.total } : null,
      };
      byId.set(id, entry);
      parsed.push(entry);
    }
    // 의존성 대조(2차 패스): 누락/버전 불일치.
    for (const entry of parsed) {
      for (const dep of entry.dependencies) {
        const target = byId.get(dep.moduleId);
        if (!target) issues.push({ code: 'missing-dependency', moduleId: entry.moduleId, dependency: dep.moduleId });
        else if (!satisfies(target.parsedVersion, dep.requirement)) {
          issues.push({
            code: 'dependency-version-mismatch', moduleId: entry.moduleId,
            dependency: dep.moduleId, requirement: dep.requirement, actual: target.version,
          });
        }
      }
    }
    // 의존성 순환 탐지(DFS, 결정론 순서).
    const WHITE = 0; const GRAY = 1; const BLACK = 2;
    const color = new Map(parsed.map((e) => [e.moduleId, WHITE]));
    let cycle = false;
    function visit(id) {
      color.set(id, GRAY);
      for (const dep of byId.get(id).dependencies) {
        if (!byId.has(dep.moduleId)) continue;
        const c = color.get(dep.moduleId);
        if (c === GRAY) { cycle = true; return; }
        if (c === WHITE) { visit(dep.moduleId); if (cycle) return; }
      }
      color.set(id, BLACK);
    }
    for (const e of [...parsed].sort((a, b) => (a.moduleId < b.moduleId ? -1 : 1))) {
      if (color.get(e.moduleId) === WHITE) visit(e.moduleId);
      if (cycle) break;
    }
    if (cycle) issues.push({ code: 'dependency-cycle', moduleId: null });

    const modules = [...parsed]
      .sort((a, b) => (a.moduleId < b.moduleId ? -1 : a.moduleId > b.moduleId ? 1 : 0))
      .map((e) => ({
        moduleId: e.moduleId, version: e.version, kind: e.kind,
        contractHash: e.contractHash,
        dependencies: e.dependencies.map((d) => ({ ...d })),
        qa: e.qa,
      }));
    const aggregateHash = canonicalize(modules.map((m) => ({
      moduleId: m.moduleId, version: m.version, contractHash: m.contractHash,
    })));
    const compatible = issues.length === 0;
    return deepFreeze({
      ok: compatible, reason: compatible ? null : 'incompatible',
      compatible, applied: false,
      modules, issues,
      aggregateHash: aggregateHash.ok ? aggregateHash.hash : null,
      approval: { ...APPROVAL },
      note: 'approval requires DOT review and CHOCO merge; this module never approves',
    });
  }

  return Object.freeze({
    MODULE_ID, VERSION, BLOCK_META, APPROVAL,
    canonicalize, hashContract, aggregateContracts,
  });
});
