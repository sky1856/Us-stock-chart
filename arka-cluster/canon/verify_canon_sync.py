#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""《아르카 성단》 정본 단일 소스(SSOT) Zero-Drift 자동 검증기.

이 스크립트는 arka-cluster/canon/*.json 이 유일한 정본이라고 가정하고,
정본끼리 그리고 정본 ↔ 병합된 코드/문서/아트 사이에 이탈(drift)이 하나라도
있으면 non-zero 로 종료한다(Fail-Closed).

검사 항목 (요약):
  1. 참조 무결성 — 고아 ID 0 (relationships.from/to, machine.pilotId/partnerId,
     bayId, combatArts[].ritualId, planetId, factionId, staffSlotId, eventId …)
  2. 중복 ID 0 · 타임라인 날짜 모순 0 (storyDate vs revealOrder 두 서사 시계)
  3. 죽은 로컬 경로 0 (repo 경로는 error, 로컬 전용/외부 경로는 경고로만 처리)
  4. 병합 모듈 1:1 대조 — #1040/#1041 세계 시뮬(ROLES·ERAS·BOND_KINDS),
     #1051 의식·공명(RITUALS 15종·임계값), #1048 Multi-View Color(3뷰 경로),
     living-world 정의(거점 5·교역로 8·기체 5), world-data(MACHINES·RELATIONS),
     staff-roster(12직위), laws/combat-arts.md(15기술)
  5. sync_manifest.json — 커밋 참조·소스 검증 플래그·정본 JSON SHA-256 해시

사용법:
    python3 arka-cluster/canon/verify_canon_sync.py            # 전체 검증 + 음성 셀프테스트
    python3 arka-cluster/canon/verify_canon_sync.py --no-self-test
종료 코드: 0 = PASS(오류 0 + 셀프테스트 PASS), 1 = FAIL, 2 = 사용법 오류
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

CANON_DIR = Path(__file__).resolve().parent
REPO_ROOT = CANON_DIR.parents[1]
CANON_REL = "arka-cluster/canon"
CANON_FILES = {
    "world_timeline": "world_timeline.json",
    "characters": "characters.json",
    "relationships": "relationships.json",
    "machines": "machines.json",
    "manifest": "sync_manifest.json",
}
EXPECTED_MACHINE_IDS = ["golden-shadow", "silver-dawn", "crimson-guard", "karkados-craft", "idra-scribe"]
EXPECTED_CHARACTER_IDS = [
    "kairos", "serena", "lucian", "lumia",
    "aurelion-captain", "selene-scribe", "karkados-master", "idra-archivist",
]
REQUIRED_PRS = {1040, 1041, 1048, 1051}
ALLOWED_VERIFIED = (True, False, "draft")
RELATION_TYPES = {"oath", "resonance", "rivalry", "conflict", "ownership", "membership", "command", "assignment", "lineage"}
CONTRACT_KINDS = {"voluntary-oath", "two-seat-resonance", "relic-custody", "service", "assignment", "lineage", "membership", "none"}
CONTRACT_STATES = {"active", "draft", "broken-trust", "awakened", "dormant"}
LINK_KINDS = {"pilot", "resonance-partner", "assignment"}
EDITION_TAGS = {"GTM", "MH"}
SCOPES = {"repo", "workspace-local", "external"}
HEX_RE = re.compile(r"^[0-9a-f]{7,40}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


# --------------------------------------------------------------------------- #
# Report
# --------------------------------------------------------------------------- #
class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []
        self.checks = 0
        self.stats: dict[str, int] = {}

    def bump(self, key: str, n: int = 1) -> None:
        self.stats[key] = self.stats.get(key, 0) + n

    def check(self, cond: bool, code: str, msg: str) -> bool:
        self.checks += 1
        if not cond:
            self.error(code, msg)
        return bool(cond)

    def error(self, code: str, msg: str) -> None:
        self.errors.append(f"[{code}] {msg}")

    def warn(self, code: str, msg: str) -> None:
        self.warnings.append(f"[{code}] {msg}")


# --------------------------------------------------------------------------- #
# Loading
# --------------------------------------------------------------------------- #
def load_docs(canon_dir: Path = CANON_DIR) -> tuple[dict, dict]:
    docs: dict = {}
    raw: dict = {}
    for key, fn in CANON_FILES.items():
        p = canon_dir / fn
        b = p.read_bytes()
        raw[key] = b
        docs[key] = json.loads(b.decode("utf-8"))
    return docs, raw


def resolve_local_root(repo_root: Path) -> Path | None:
    env = os.environ.get("ARKA_LOCAL_ROOT")
    if env and Path(env).is_dir():
        return Path(env)
    cand = repo_root.parent.parent
    if (cand / "arka-cluster").is_dir():
        return cand
    return None


# --------------------------------------------------------------------------- #
# Module parsers (merged code in repo)
# --------------------------------------------------------------------------- #
def _read(repo_root: Path, rel: str) -> str | None:
    p = repo_root / rel
    if not p.is_file():
        return None
    return p.read_text(encoding="utf-8")


def load_modules(repo_root: Path, rep: Report) -> dict:
    mods: dict = {"ok": True}

    def need(rel: str) -> str | None:
        t = _read(repo_root, rel)
        if t is None:
            rep.error("E-MODULE", f"병합 모듈이 없습니다: {rel}")
            mods["ok"] = False
        return t

    # #1051 의식·공명
    r = need("arka-cluster/ritual/arka-ritual-sequence-v1.js")
    res = need("arka-cluster/ritual/arka-resonance-sync-v1.js")
    if r and res:
        can = re.findall(
            r'\[\s*"(machine\d+)"\s*,\s*"([^"]+)"\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\]',
            r,
        )
        mods["rituals"] = {}
        for i, m in enumerate(can):
            rid = f"ritual-{i + 1}"
            mods["rituals"][rid] = {
                "id": rid,
                "machine": m[0],
                "name": m[1],
                "windup": int(m[2]),
                "active": int(m[3]),
                "recovery": int(m[4]),
                "energy": int(m[5]),
                "heat": int(m[6]),
                "haloStage": int(m[7]),
                "tier": int(m[8]),
            }
        if len(mods["rituals"]) != 15:
            rep.error("E-RITUAL", f"#1051 RITUALS 파싱 결과가 15종이 아닙니다: {len(mods['rituals'])}")
        m = re.search(r"RESONANCE_TIER_THRESHOLDS\s*=\s*Object\.freeze\(\{\s*1:\s*(\d+),\s*2:\s*(\d+),\s*3:\s*(\d+)\s*\}\)", res)
        if not m:
            rep.error("E-RESONANCE", "#1051 RESONANCE_TIER_THRESHOLDS 상수를 찾지 못했습니다")
        else:
            mods["tierThresholds"] = {"1": int(m.group(1)), "2": int(m.group(2)), "3": int(m.group(3))}
        for key, name in [
            ("awakeningThreshold", "AWAKENING_THRESHOLD"),
            ("overloadEnter", "OVERLOAD_ENTER"),
            ("overloadExit", "OVERLOAD_EXIT"),
            ("restCeiling", "REST_CEILING"),
        ]:
            mm = re.search(name + r"\s*=\s*(\d+)", res)
            if not mm:
                rep.error("E-RESONANCE", f"#1051 {name} 상수를 찾지 못했습니다")
            else:
                mods[key] = int(mm.group(1))

    # #1040 세계 시뮬 v1
    v1 = need("arka-cluster/sim/arka-world-sim-v1.js")
    if v1:
        m = re.search(r"const ROLES = new Set\(\[([^\]]+)\]\);", v1)
        mods["roles"] = [s.strip().strip("'\"") for s in m.group(1).split(",")] if m else []
        if not mods["roles"]:
            rep.error("E-MODULE", "#1040 ROLES 파싱 실패")
        em = re.search(r"const ERAS = \[(.*?)\];", v1, re.S)
        mods["eras"] = re.findall(r"\{\s*fromYear:\s*(\d+),\s*name:\s*'([^']+)'\s*\}", em.group(1)) if em else []
        if len(mods["eras"]) == 0:
            rep.error("E-MODULE", "#1040 ERAS 파싱 실패")
        dm = re.search(r"const DAYS_PER_YEAR = (\d+);", v1)
        mods["daysPerYear"] = int(dm.group(1)) if dm else None

    # #1041 세계 시뮬 v2
    v2 = need("arka-cluster/sim/arka-world-sim-v2.js")
    if v2:
        m = re.search(r"const BOND_KINDS = new Set\(\[([^\]]+)\]\);", v2)
        mods["bondKinds"] = [s.strip().strip("'\"") for s in m.group(1).split(",")] if m else []
        if not mods["bondKinds"]:
            rep.error("E-MODULE", "#1041 BOND_KINDS 파싱 실패")

    # #1048 Multi-View Color
    for rel in ["tools/multiview-color-proj/multiview-color.js", "tools/multiview-color-proj/multiview_color.py"]:
        need(rel)
    mv_readme = _read(repo_root, "tools/multiview-color-proj/README.md") or ""
    mods["multiviewExports"] = ("front" in mv_readme and "side" in mv_readme and "back" in mv_readme)

    # combat-arts.md (merged doc)
    ca = need("arka-cluster/laws/combat-arts.md")
    mods["combatArts"] = {}
    if ca:
        cur = None
        for ln in ca.splitlines():
            m = re.match(r"^## (\d)호기", ln)
            if m:
                cur = int(m.group(1))
                mods["combatArts"][cur] = []
                continue
            if ln.startswith("## "):
                cur = None
            if cur:
                m = re.match(r"^(\d+)\. \*\*〈([^〉]+)〉\*\*", ln)
                if m:
                    mods["combatArts"][cur].append(m.group(2))
        if any(len(v) != 3 for v in mods["combatArts"].values()) or len(mods["combatArts"]) != 5:
            rep.error("E-COMBAT-ART", f"laws/combat-arts.md 15기술 파싱 실패: {mods['combatArts']}")

    # living-world 정의
    ld = need("arka-cluster/living-world/arka-living-definition.js")
    if ld:
        fm = re.search(r"var FACTIONS = \[([\s\S]*?)\];", ld)
        mods["livingFactions"] = dict(
            re.findall(r"id:\s*'([^']+)',\s*name:\s*'([^']+)'", fm.group(1)) if fm else []
        )
        sm = re.search(r"var SITES = \[([\s\S]*?)\];", ld)
        mods["livingSites"] = {
            m[0]: {"name": m[1], "owner": m[2]}
            for m in re.findall(r"id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*owner:\s*'([^']+)'", sm.group(1) if sm else "")
        }
        lm = re.search(r"var LINKS = \[([\s\S]*?)\];", ld)
        mods["livingLinks"] = re.findall(r"id:\s*'([^']+)',\s*from:\s*'([^']+)',\s*to:\s*'([^']+)'", lm.group(1) if lm else "")
        rm = re.search(r"var RIGS = \[([\s\S]*?)\];", ld)
        mods["livingRigs"] = {}
        for m in re.findall(
            r"id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*owner:\s*'([^']+)',\s*site:\s*'([^']+)',\s*parts:\s*\[([^\]]*)\]",
            rm.group(1) if rm else "",
        ):
            mods["livingRigs"][m[0]] = {
                "name": m[1],
                "owner": m[2],
                "site": m[3],
                "parts": re.findall(r"'([^']+)'", m[4]),
            }
        if len(mods["livingSites"]) != 5 or len(mods["livingLinks"]) != 8 or len(mods["livingRigs"]) != 5:
            rep.error(
                "E-MODULE",
                f"living-world 정의 파싱 결과 이상: sites={len(mods['livingSites'])} links={len(mods['livingLinks'])} rigs={len(mods['livingRigs'])}",
            )

    # world-data.js (라이브)
    wd = need("arka-cluster/data/world-data.js")
    if wd:
        mb = re.search(r"var MACHINES = \[([\s\S]*?)\n  \];", wd)
        mods["wdMachines"] = {
            m[0]: {"unit": int(m[1]), "nameKo": m[2]}
            for m in re.findall(r'"id":\s*"([a-z0-9-]+)",\s*\n\s*"unit":\s*(\d+),[\s\S]*?"nameKo":\s*"([^"]+)"', mb.group(1) if mb else "")
        }
        rb = re.search(r"var RELATIONS = \{([\s\S]*?)\n  \};", wd)
        rbt = rb.group(1) if rb else ""
        mods["wdNodes"] = {
            m[0]: m[1]
            for m in re.findall(r"\{\s*id:\s*'([^']+)',\s*label:\s*'([^']*)',\s*sub:\s*'[^']*',\s*kind:\s*'([^']+)'", rbt)
        }
        mods["wdEdges"] = [
            {"a": m[0], "b": m[1], "kind": m[2]}
            for m in re.findall(r"\{\s*a:\s*'([^']+)',\s*b:\s*'([^']+)',\s*label:\s*'[^']*',\s*kind:\s*'([^']+)'", rbt)
        ]
        if len(mods["wdMachines"]) != 5 or len(mods["wdEdges"]) < 9:
            rep.error("E-MODULE", f"world-data.js 파싱 이상: machines={len(mods['wdMachines'])} edges={len(mods['wdEdges'])}")

    # staff-roster.js
    sr = need("arka-cluster/data/staff-roster.js")
    if sr:
        mods["staffSlots"] = {}
        for b in re.findall(r"Object\.freeze\(\{([\s\S]*?)\}\)", sr):
            if "roleSlot:" not in b:
                continue
            sid_m = re.search(r"id:\s*'([^']+)'", b)
            if not sid_m:
                continue
            link_m = re.search(r"linkMachineId:\s*(?:'([^']+)'|null)", b)
            char_m = re.search(r"\bcharId:\s*(?:'([^']+)'|null)", b)
            mods["staffSlots"][sid_m.group(1)] = {
                "systemId": (re.search(r"systemId:\s*'([^']+)'", b) or [None, None])[1] if re.search(r"systemId:\s*'([^']+)'", b) else None,
                "roleSlot": (re.search(r"roleSlot:\s*'([^']+)'", b) or [None, None])[1],
                "linkMachineId": link_m.group(1) if link_m else None,
                "charId": char_m.group(1) if char_m else None,
            }
        if len(mods["staffSlots"]) != 12:
            rep.error("E-MODULE", f"staff-roster.js 12직위 파싱 이상: {len(mods['staffSlots'])}")
    return mods


# --------------------------------------------------------------------------- #
# Verification
# --------------------------------------------------------------------------- #
def verify(
    docs: dict,
    repo_root: Path,
    local_root: Path | None = None,
    *,
    check_git: bool = True,
    check_manifest_hashes: bool = True,
    raw_bytes: dict | None = None,
) -> Report:
    rep = Report()
    wl = docs.get("world_timeline", {})
    ch = docs.get("characters", {})
    rel = docs.get("relationships", {})
    mc = docs.get("machines", {})
    mf = docs.get("manifest", {})

    # ---- basic schema -----------------------------------------------------
    for key, doc, schema in [
        ("world_timeline", wl, "arka-canon.world_timeline"),
        ("characters", ch, "arka-canon.characters"),
        ("relationships", rel, "arka-canon.relationships"),
        ("machines", mc, "arka-canon.machines"),
        ("manifest", mf, "arka-canon.sync_manifest"),
    ]:
        rep.check(isinstance(doc, dict) and doc.get("schema") == schema, "E-SCHEMA", f"{key}: schema != {schema}")
        rep.check(isinstance(doc.get("schemaVersion"), str) and re.match(r"^\d+\.\d+\.\d+$", doc.get("schemaVersion", "") or ""), "E-SCHEMA", f"{key}: schemaVersion 형식 오류")

    # ---- collect registries ------------------------------------------------
    chars = {c["id"]: c for c in ch.get("characters", []) if isinstance(c, dict) and "id" in c}
    machines = {m["id"]: m for m in mc.get("machines", []) if isinstance(m, dict) and "id" in m}
    bays = {b["id"]: b for b in mc.get("bays", []) if isinstance(b, dict) and "id" in b}
    planets = {p["id"]: p for p in wl.get("planets", []) if isinstance(p, dict) and "id" in p}
    gateways = {g["id"]: g for g in wl.get("gateways", []) if isinstance(g, dict) and "id" in g}
    factions = {f["id"]: f for f in wl.get("factions", []) if isinstance(f, dict) and "id" in f}
    houses = {h["id"]: h for h in wl.get("houses", []) if isinstance(h, dict) and "id" in h}
    eras = {e["id"]: e for e in wl.get("eras", []) if isinstance(e, dict) and "id" in e}
    events = {e["id"]: e for e in wl.get("events", []) if isinstance(e, dict) and "id" in e}
    relations = [r for r in rel.get("relations", []) if isinstance(r, dict)]

    # ---- duplicate IDs -----------------------------------------------------
    def check_dups(seq, label: str) -> None:
        seen = set()
        for x in seq:
            rep.bump("ids_checked")
            if x in seen:
                rep.error("E-DUP-ID", f"중복 ID ({label}): {x}")
            seen.add(x)

    for label, seq in [
        ("characters", [c["id"] for c in ch.get("characters", [])]),
        ("machines", [m["id"] for m in mc.get("machines", [])]),
        ("bays", [b["id"] for b in mc.get("bays", [])]),
        ("planets", [p["id"] for p in wl.get("planets", [])]),
        ("gateways", [g["id"] for g in wl.get("gateways", [])]),
        ("factions", [f["id"] for f in wl.get("factions", [])]),
        ("houses", [h["id"] for h in wl.get("houses", [])]),
        ("eras", [e["id"] for e in wl.get("eras", [])]),
        ("events", [e["id"] for e in wl.get("events", [])]),
        ("relations", [r.get("id") for r in rel.get("relations", [])]),
    ]:
        check_dups(seq, label)

    # canonical ID collisions across namespaces (characters / machines / world)
    all_canonical = {}
    for ns, reg in [
        ("characters", chars), ("machines", machines), ("bays", bays), ("planets", planets),
        ("gateways", gateways), ("factions", factions), ("houses", houses), ("eras", eras), ("events", events),
    ]:
        for cid in reg:
            if cid in all_canonical:
                rep.error("E-ID-COLLISION", f"정본 ID 네임스페이스 충돌: {cid} ({all_canonical[cid]} ↔ {ns})")
            all_canonical[cid] = ns

    universe = set(all_canonical) | {r.get("id") for r in relations}
    rep.bump("canonical_ids", len(all_canonical))

    # machine live ID lookup
    live_to_machine: dict[str, str] = {}
    for mid, m in machines.items():
        lv = m.get("liveIds", {})
        for k in ("livingWorldRigId", "worldDataId"):
            if isinstance(lv.get(k), str):
                live_to_machine.setdefault(lv[k], mid)

    # ---- manifest ----------------------------------------------------------
    def is_iso(ts) -> bool:
        try:
            datetime.fromisoformat(str(ts))
            return True
        except Exception:
            return False

    rep.check(is_iso(mf.get("syncedAt")), "E-MANIFEST", f"syncedAt ISO 오류: {mf.get('syncedAt')}")
    repo = mf.get("repository", {})
    rep.check(bool(re.match(r"^[0-9a-f]{7,40}$", str(repo.get("baseCommit", "")))), "E-MANIFEST", "repository.baseCommit 형식 오류")
    rep.check(repo.get("branch") == "main", "E-MANIFEST", "repository.branch != main")

    cf = mf.get("canonFiles", [])
    cf_by_name = {Path(c.get("path", "")).name: c for c in cf}
    for key in ("world_timeline", "characters", "relationships", "machines"):
        fn = CANON_FILES[key]
        entry = cf_by_name.get(fn)
        if not rep.check(entry is not None, "E-MANIFEST", f"canonFiles 에 {fn} 누락"):
            continue
        rep.check(entry.get("path") == f"{CANON_REL}/{fn}", "E-MANIFEST", f"canonFiles.path 불일치: {entry.get('path')}")
        rep.check(entry.get("schema") == docs[key].get("schema"), "E-MANIFEST", f"{fn}: manifest schema 불일치")
        rep.check(entry.get("version") == docs[key].get("schemaVersion"), "E-MANIFEST", f"{fn}: manifest version 불일치")
        if check_manifest_hashes and raw_bytes and key in raw_bytes:
            actual = hashlib.sha256(raw_bytes[key]).hexdigest()
            rep.checks += 1
            if entry.get("sha256") != actual:
                rep.error("E-MANIFEST-HASH", f"{fn}: SHA-256 불일치 (manifest={str(entry.get('sha256'))[:12]}… actual={actual[:12]}…) — 정본 수정 시 sync_manifest.json 도 갱신하세요")

    prs = {p.get("number"): p for p in mf.get("mergedPullRequests", [])}
    for n in sorted(REQUIRED_PRS):
        p = prs.get(n)
        if not rep.check(p is not None, "E-MANIFEST", f"mergedPullRequests 에 #{n} 누락"):
            continue
        rep.check(bool(re.match(r"^[0-9a-f]{40}$", str(p.get("mergeCommit", "")))), "E-COMMIT", f"#{n} mergeCommit 형식 오류")
        rep.check(bool(re.match(r"^[0-9a-f]{40}$", str(p.get("headCommit", "")))), "E-COMMIT", f"#{n} headCommit 형식 오류")
        rep.check(p.get("verified") in ALLOWED_VERIFIED, "E-MANIFEST", f"#{n} verified 플래그 오류: {p.get('verified')!r}")
        for mp in p.get("modulePaths", []):
            rep.checks += 1
            if not (repo_root / mp).is_file():
                rep.error("E-PATH-DEAD", f"#{n} modulePath 없음: {mp}")
        if check_git and (repo_root / ".git").exists():
            sha = p.get("mergeCommit", "")
            r1 = subprocess.run(["git", "-C", str(repo_root), "cat-file", "-e", f"{sha}^{{commit}}"], capture_output=True)
            r2 = subprocess.run(["git", "-C", str(repo_root), "merge-base", "--is-ancestor", sha, "HEAD"], capture_output=True)
            if r1.returncode != 0 or r2.returncode != 0:
                rep.error("E-GIT", f"#{n} mergeCommit {sha[:10]} 이 HEAD 계보에 없습니다")
            else:
                rep.bump("git_commits_verified")

    for tm in mf.get("inTreeModules", []):
        rep.checks += 1
        if not (repo_root / tm.get("module", "")).is_file():
            rep.error("E-PATH-DEAD", f"inTreeModules 없음: {tm.get('module')}")
    adapter_ids = {a.get("id") for a in mf.get("adapters", [])}
    for need_id in ("world-sim-v1", "world-sim-v2", "ritual-v1", "multiview-color-v1", "living-world-v1"):
        rep.check(need_id in adapter_ids, "E-MANIFEST", f"adapters 에 {need_id} 누락")

    # sources
    for src in mf.get("sources", []):
        sid = src.get("id", "?")
        rep.check(src.get("scope") in SCOPES, "E-MANIFEST", f"source {sid}: scope 오류 {src.get('scope')!r}")
        rep.check(src.get("verified") in ALLOWED_VERIFIED, "E-MANIFEST", f"source {sid}: verified 오류 {src.get('verified')!r}")
        p = src.get("path")
        rep.check(isinstance(p, str) and len(p) > 0, "E-MANIFEST", f"source {sid}: path 누락")
        if src.get("scope") == "repo" and isinstance(p, str):
            rep.checks += 1
            if not (repo_root / p).is_file():
                rep.error("E-PATH-DEAD", f"source {sid} repo 경로 없음: {p}")
            elif src.get("hashGate") is True and check_manifest_hashes and src.get("sha256"):
                actual = hashlib.sha256((repo_root / p).read_bytes()).hexdigest()
                rep.checks += 1
                if actual != src.get("sha256"):
                    rep.error("E-MANIFEST-HASH", f"source {sid} 해시 불일치: {p} — 문서/매니페스트 동기화 필요")
    for ext in mf.get("externalSources", []):
        rep.check(ext.get("verified") in ALLOWED_VERIFIED, "E-MANIFEST", f"external {ext.get('id')}: verified 플래그 오류")
        rep.check(ext.get("reviewStatus") == "external-unreviewed", "E-MANIFEST", f"external {ext.get('id')}: 출처 상태 표기 누락")
    rep.bump("sources_checked", len(mf.get("sources", [])) + len(mf.get("externalSources", [])))

    # ---- world_timeline ----------------------------------------------------
    calendars = {c["id"]: c for c in wl.get("narrativeClocks", {}).get("storyDate", {}).get("calendars", [])}
    rep.check(set(calendars) == {"imperial", "sin"}, "E-TIMELINE", f"달력은 imperial·sin 2종이어야 합니다: {sorted(calendars)}")
    for p in wl.get("planets", []):
        rep.check(p.get("factionId") in factions, "E-ORPHAN", f"planet {p.get('id')}: factionId {p.get('factionId')} 미존재")
        rep.check(p.get("livingSite") is True, "E-SCHEMA", f"planet {p.get('id')}: livingSite != true")
    for g in wl.get("gateways", []):
        rep.check(g.get("ownerFactionId") in factions, "E-ORPHAN", f"gateway {g.get('id')}: ownerFactionId {g.get('ownerFactionId')} 미존재")
    for f in wl.get("factions", []):
        rep.check(f.get("planetId") in planets, "E-ORPHAN", f"faction {f.get('id')}: planetId {f.get('planetId')} 미존재")
        rep.check(f.get("worldSimFactionId") == f.get("id"), "E-LINK", f"faction {f.get('id')}: worldSimFactionId != id")
        for a in f.get("aliases", []):
            rep.checks += 1
    for h in wl.get("houses", []):
        rep.check(h.get("factionId") in factions, "E-ORPHAN", f"house {h.get('id')}: factionId {h.get('factionId')} 미존재")
        rep.check(h.get("planetId") in planets, "E-ORPHAN", f"house {h.get('id')}: planetId {h.get('planetId')} 미존재")

    # eras ↔ #1040 sim v1
    wl_eras = sorted(wl.get("eras", []), key=lambda e: e.get("order", 0))
    rep.check(len(wl_eras) == 5, "E-TIMELINE", f"eras 는 5개여야 합니다: {len(wl_eras)}")
    from_years = [e.get("fromYear") for e in wl_eras]
    rep.check(from_years == sorted(from_years) and len(set(from_years)) == len(from_years), "E-TIMELINE", f"eras.fromYear 가 오름차순 고유값이 아닙니다: {from_years}")

    # events — two narrative clocks
    ev_list = wl.get("events", [])
    chro = sorted(ev_list, key=lambda e: e.get("chronologyIndex", -1))
    rep.check([e.get("chronologyIndex") for e in chro] == list(range(1, len(ev_list) + 1)), "E-TIMELINE", "events.chronologyIndex 가 1..N 연속이 아닙니다")
    reveal = [e.get("revealOrder") for e in ev_list]
    rep.check(sorted(reveal) == list(range(1, len(ev_list) + 1)), "E-REVEAL", f"revealOrder 가 1..N 유일 정수가 아닙니다: {reveal}")
    prev_key = None
    for e in chro:
        sd = e.get("storyDate", {})
        cal = calendars.get(sd.get("calendarId"))
        rep.check(cal is not None, "E-TIMELINE", f"event {e.get('id')}: calendarId {sd.get('calendarId')} 미존재")
        rep.check(isinstance(sd.get("year"), int) and sd.get("year") >= 0, "E-TIMELINE", f"event {e.get('id')}: year 오류 {sd.get('year')}")
        rep.check(sd.get("label") and isinstance(sd.get("label"), str), "E-TIMELINE", f"event {e.get('id')}: storyDate.label 누락")
        if cal:
            expected_key = [cal.get("order"), sd.get("year")]
            rep.check(sd.get("sortKey") == expected_key, "E-TIMELINE", f"event {e.get('id')}: sortKey {sd.get('sortKey')} != {expected_key}")
            if prev_key is not None:
                rep.check(expected_key > prev_key, "E-TIMELINE", f"event {e.get('id')}: storyDate 가 이전 사건보다 빠릅니다 {prev_key} → {expected_key}")
            prev_key = expected_key
        for cid in e.get("characterIds", []):
            rep.check(cid in chars, "E-ORPHAN", f"event {e.get('id')}: characterId {cid} 미존재")
        for mid in e.get("machineIds", []):
            rep.check(mid in machines, "E-ORPHAN", f"event {e.get('id')}: machineId {mid} 미존재")
        for fid in e.get("factionIds", []):
            rep.check(fid in factions, "E-ORPHAN", f"event {e.get('id')}: factionId {fid} 미존재")
        for cause in e.get("causes", []):
            rep.check(cause in events, "E-ORPHAN", f"event {e.get('id')}: cause {cause} 미존재")
            if cause in events and cause != e.get("id"):
                c_key = events[cause].get("storyDate", {}).get("sortKey")
                rep.check(c_key is not None and sd.get("sortKey") is not None and c_key <= sd.get("sortKey"), "E-TIMELINE", f"event {e.get('id')}: 원인 {cause} 가 결과보다 늦은 날짜입니다")
    # duplicate date+title contradictions
    seen_dt = {}
    for e in ev_list:
        sd = e.get("storyDate", {})
        k = (sd.get("calendarId"), sd.get("year"), sd.get("label"))
        if k in seen_dt:
            rep.error("E-TIMELINE", f"같은 날짜에 서로 다른 사건이 충돌: {k} ({seen_dt[k]} ↔ {e.get('id')})")
        seen_dt[k] = e.get("id")

    for inv in wl.get("dateInvariants", []):
        t = inv.get("type")
        a = events.get(inv.get("eventIdA"))
        b = events.get(inv.get("eventIdB"))
        if t == "before":
            if rep.check(a is not None and b is not None, "E-INVARIANT", f"{inv.get('id')}: 사건 미존재"):
                rep.checks += 1
                if not (a["storyDate"]["sortKey"] < b["storyDate"]["sortKey"]):
                    rep.error("E-INVARIANT", f"{inv.get('id')}: {a['id']} 가 {b['id']} 보다 먼저여야 합니다")
        elif t == "yearDelta":
            if rep.check(a is not None and b is not None, "E-INVARIANT", f"{inv.get('id')}: 사건 미존재"):
                rep.checks += 1
                if a["storyDate"]["calendarId"] != b["storyDate"]["calendarId"]:
                    rep.error("E-INVARIANT", f"{inv.get('id')}: 서로 다른 달력")
                elif b["storyDate"]["year"] - a["storyDate"]["year"] != inv.get("delta"):
                    rep.error("E-INVARIANT", f"{inv.get('id')}: {b['id']} − {a['id']} = {b['storyDate']['year'] - a['storyDate']['year']}년 (기대 {inv.get('delta')}년)")
        elif t == "yearEquals":
            ev = events.get(inv.get("eventId"))
            if rep.check(ev is not None, "E-INVARIANT", f"{inv.get('id')}: 사건 미존재"):
                rep.checks += 1
                if ev["storyDate"]["year"] != inv.get("year"):
                    rep.error("E-INVARIANT", f"{inv.get('id')}: {ev['id']} year={ev['storyDate']['year']} (기대 {inv.get('year')})")
        else:
            rep.error("E-INVARIANT", f"{inv.get('id')}: 알 수 없는 type {t!r}")

    # production log (real-world clock, separate from storyDate)
    plog = wl.get("productionLog", [])
    prev_d = None
    for p in plog:
        rep.check(bool(DATE_RE.match(str(p.get("realWorldDate", "")))), "E-TIMELINE", f"productionLog {p.get('id')}: realWorldDate 형식 오류")
        if prev_d and str(p.get("realWorldDate")) < prev_d:
            rep.error("E-TIMELINE", f"productionLog {p.get('id')}: realWorldDate 역행")
        prev_d = str(p.get("realWorldDate"))
    rep.bump("events_checked", len(ev_list))

    # ---- characters --------------------------------------------------------
    for cid in EXPECTED_CHARACTER_IDS:
        rep.check(cid in chars, "E-CHAR", f"정본 인물 필수 ID 누락: {cid}")
    for m in mods_roles_check(ch, chars, wl, factions, planets, houses, events, machines):
        rep.error(*m)
    mods = load_modules(repo_root, rep)
    roles = set(mods.get("roles", []))
    for c in ch.get("characters", []):
        cid = c.get("id")
        rep.check(c.get("status") in ("canon", "draft"), "E-CHAR", f"{cid}: status 오류 {c.get('status')!r}")
        rep.check(c.get("worldSimRole") in roles, "E-CHAR", f"{cid}: worldSimRole {c.get('worldSimRole')!r} 이 #1040 ROLES 에 없습니다")
        rep.check(c.get("planetId") in planets, "E-ORPHAN", f"{cid}: planetId {c.get('planetId')} 미존재")
        rep.check(c.get("factionId") in factions, "E-ORPHAN", f"{cid}: factionId {c.get('factionId')} 미존재")
        if c.get("houseId") is not None:
            rep.check(c.get("houseId") in houses, "E-ORPHAN", f"{cid}: houseId {c.get('houseId')} 미존재")
        for aff in c.get("affiliations", []):
            rep.check(aff.get("factionId") in factions, "E-ORPHAN", f"{cid}: affiliation factionId {aff.get('factionId')} 미존재")
            if aff.get("houseId") is not None:
                rep.check(aff.get("houseId") in houses, "E-ORPHAN", f"{cid}: affiliation houseId {aff.get('houseId')} 미존재")
        for ml in c.get("machineLinks", []):
            rep.check(ml.get("machineId") in machines, "E-ORPHAN", f"{cid}: machineLink {ml.get('machineId')} 미존재")
            rep.check(ml.get("linkKind") in LINK_KINDS, "E-CHAR", f"{cid}: linkKind 오류 {ml.get('linkKind')!r}")
            ef = ml.get("effectiveFrom")
            if ef is not None:
                rep.check(ef.get("eventId") in events, "E-ORPHAN", f"{cid}: machineLink effectiveFrom event {ef.get('eventId')} 미존재")
                if ef.get("eventId") in events:
                    rep.checks += 1
                    if ef.get("storyDate") != events[ef["eventId"]]["storyDate"].get("label"):
                        rep.error("E-ORPHAN", f"{cid}: machineLink effectiveFrom.storyDate 가 사건 날짜와 다릅니다")
        for ev in c.get("events", []):
            rep.check(ev.get("eventId") in events, "E-ORPHAN", f"{cid}: events[].eventId {ev.get('eventId')} 미존재")
        # staff slot cross-check
        slot_id = c.get("staffSlotId")
        if slot_id is not None:
            slots = mods.get("staffSlots", {})
            slot = slots.get(slot_id)
            if rep.check(slot is not None, "E-STAFF", f"{cid}: staffSlotId {slot_id} 가 staff-roster.js 에 없습니다"):
                rep.check(slot.get("systemId") == c.get("planetId"), "E-STAFF", f"{cid}: slot.systemId {slot.get('systemId')} != planetId {c.get('planetId')}")
                if slot.get("linkMachineId"):
                    linked = live_to_machine.get(slot["linkMachineId"])
                    rep.check(linked is not None, "E-STAFF", f"{cid}: slot.linkMachineId {slot['linkMachineId']} 를 liveIds 로 가진 기체가 없습니다")
                    char_m = {ml.get("machineId") for ml in c.get("machineLinks", [])}
                    rep.check(linked in char_m, "E-STAFF", f"{cid}: slot.linkMachineId({slot['linkMachineId']}→{linked}) 가 machineLinks {sorted(char_m)} 와 불일치")
                if slot.get("charId"):
                    rep.check(slot["charId"] in c.get("aliases", []) or slot["charId"] == cid, "E-STAFF", f"{cid}: slot.charId {slot['charId']} 가 aliases 에 없습니다")
        # canon views
        cv = c.get("canonViews", {})
        for v in cv.get("repo", []):
            rep.check(v.get("scope") == "repo", "E-VIEW", f"{cid}: canonViews.repo[{v.get('key')}] scope != repo")
            rep.checks += 1
            if not (repo_root / v.get("path", "")).is_file():
                rep.error("E-PATH-DEAD", f"{cid}: canonViews.repo 경로 없음 {v.get('path')}")
        cc = cv.get("canonComplete", {})
        keys = {f.get("key") for f in cc.get("files", [])}
        rep.check({"front", "side", "back", "sheet"} <= keys, "E-VIEW", f"{cid}: canonComplete 필수 뷰 누락 {sorted(keys)}")
        if c.get("status") == "canon":
            rkeys = {v.get("key") for v in cv.get("repo", [])}
            rep.check({"front", "side", "back", "sheet"} <= rkeys, "E-VIEW", f"{cid}: canon 인물은 repo 정본 4뷰(front/side/back/sheet)가 필요합니다")
    rep.bump("characters_checked", len(chars))

    # ---- machines ----------------------------------------------------------
    for mid in EXPECTED_MACHINE_IDS:
        rep.check(mid in machines, "E-MACHINE", f"정본 기체 필수 ID 누락: {mid}")
    units = sorted(m.get("unit") for m in mc.get("machines", []))
    rep.check(units == [1, 2, 3, 4, 5], "E-MACHINE", f"기체 unit 이 1..5 가 아닙니다: {units}")

    # bays
    for b in mc.get("bays", []):
        bid = b.get("id")
        rep.check(b.get("planetId") in planets, "E-ORPHAN", f"bay {bid}: planetId {b.get('planetId')} 미존재")
        rep.check(b.get("factionId") in factions, "E-ORPHAN", f"bay {bid}: factionId {b.get('factionId')} 미존재")
        rep.check(b.get("status") in ("canon", "placeholder"), "E-BAY", f"bay {bid}: status 오류 {b.get('status')!r}")
        if b.get("status") == "canon":
            rep.check(isinstance(b.get("hostsUnit"), int), "E-BAY", f"bay {bid}: canon 베이는 hostsUnit 이 필요합니다")
            rep.check(b.get("placeholderForUnit") is None, "E-BAY", f"bay {bid}: canon 베이에 placeholderForUnit 이 있습니다")
        else:
            rep.check(isinstance(b.get("placeholderForUnit"), int) and b.get("hostsUnit") is None, "E-BAY", f"bay {bid}: placeholder 베이는 placeholderForUnit 만 가져야 합니다")

    # resonance thresholds ↔ #1051
    res = mc.get("resonance", {})
    for key in ("tierThresholds", "awakeningThreshold", "overloadEnter", "overloadExit", "restCeiling"):
        if key in mods:
            rep.checks += 1
            if res.get(key) != mods[key]:
                rep.error("E-RESONANCE", f"machines.resonance.{key}={res.get(key)!r} != #1051 모듈 {mods[key]!r}")
    rep.check(res.get("pr") == 1051, "E-RESONANCE", "machines.resonance.pr != 1051")

    # nameAliases table
    alias_table = {a.get("ritualId"): a for a in mc.get("nameAliases", [])}
    seen_ritual_ids: set[str] = set()
    arts_total = 0
    for m in mc.get("machines", []):
        mid = m.get("id")
        unit = m.get("unit")
        rep.check(m.get("status") in ("canon", "draft"), "E-MACHINE", f"{mid}: status 오류")
        rep.check(m.get("editionTag") in EDITION_TAGS, "E-MACHINE", f"{mid}: editionTag 오류 {m.get('editionTag')!r}")
        editions = m.get("editions", [])
        rep.check({e.get("tag") for e in editions} >= {"GTM", "MH"}, "E-MACHINE", f"{mid}: editions GTM/MH 태그 누락")
        rep.check(sum(1 for e in editions if e.get("tag") == "GTM" and e.get("current") is True) == 1, "E-MACHINE", f"{mid}: current GTM 판본이 정확히 1개여야 합니다")
        for e in editions:
            rep.check(e.get("tag") in EDITION_TAGS, "E-MACHINE", f"{mid}: edition tag 오류 {e.get('tag')!r}")
            for a in e.get("art", []):
                rep.checks += 1
                if not (repo_root / a).is_file():
                    rep.error("E-PATH-DEAD", f"{mid}: editions.art 경로 없음 {a}")
        rep.check(m.get("planetId") in planets, "E-ORPHAN", f"{mid}: planetId {m.get('planetId')} 미존재")
        rep.check(m.get("factionId") in factions, "E-ORPHAN", f"{mid}: factionId {m.get('factionId')} 미존재")
        bay = bays.get(m.get("bayId"))
        if rep.check(bay is not None, "E-ORPHAN", f"{mid}: bayId {m.get('bayId')} 미존재"):
            rep.check(bay.get("planetId") == m.get("planetId"), "E-BAY", f"{mid}: bay.planetId {bay.get('planetId')} != machine.planetId {m.get('planetId')}")
            rep.check(bay.get("factionId") == m.get("factionId"), "E-BAY", f"{mid}: bay.factionId {bay.get('factionId')} != machine.factionId {m.get('factionId')}")
            if bay.get("status") == "canon":
                rep.check(bay.get("hostsUnit") == unit, "E-BAY", f"{mid}: canon bay hostsUnit {bay.get('hostsUnit')} != unit {unit}")
            else:
                rep.check(bay.get("placeholderForUnit") == unit, "E-BAY", f"{mid}: placeholder bay placeholderForUnit {bay.get('placeholderForUnit')} != unit {unit}")
        for key in ("pilotId", "partnerId"):
            v = m.get(key)
            if v is not None:
                rep.check(v in chars, "E-ORPHAN", f"{mid}: {key} {v} 미존재")
        if m.get("partnerId") is not None:
            rep.check(m.get("pilotId") is not None, "E-MACHINE", f"{mid}: partnerId 가 있는데 pilotId 가 없습니다")

        # handSocket
        hs = m.get("handSocket", {})
        rep.check(hs.get("R") == "wrist_socket_R" and hs.get("L") == "wrist_socket_L", "E-HAND-SOCKET", f"{mid}: handSocket 이름이 wrist_socket_R/L 이 아닙니다")
        rep.check(hs.get("scope") in SCOPES, "E-HAND-SOCKET", f"{mid}: handSocket.scope 오류")

        # combat arts ↔ combat-arts.md ↔ #1051 rituals
        arts = m.get("combatArts", [])
        arts_total += len(arts)
        rep.check(len(arts) == 3, "E-COMBAT-ART", f"{mid}: combatArts 는 기체당 3개여야 합니다 ({len(arts)})")
        doc_names = mods.get("combatArts", {}).get(unit, [])
        rep.check([a.get("order") for a in arts] == [1, 2, 3], "E-COMBAT-ART", f"{mid}: combatArts.order 가 1,2,3 이 아닙니다")
        rep.check([a.get("name") for a in arts] == doc_names, "E-COMBAT-ART", f"{mid}: combatArts 이름 {[a.get('name') for a in arts]} != combat-arts.md {doc_names}")
        for a in arts:
            aid = a.get("id")
            rep.check(a.get("tier") == a.get("order"), "E-COMBAT-ART", f"{aid}: tier {a.get('tier')} != order {a.get('order')}")
            if a.get("brideId") is not None:
                rep.check(a.get("brideId") in chars, "E-ORPHAN", f"{aid}: brideId {a.get('brideId')} 미존재")
            rid = a.get("ritualId")
            if rep.check(rid not in seen_ritual_ids, "E-RITUAL", f"{aid}: ritualId 중복 {rid}"):
                seen_ritual_ids.add(rid)
            ritual = mods.get("rituals", {}).get(rid)
            if rep.check(ritual is not None, "E-RITUAL", f"{aid}: ritualId {rid} 가 #1051 RITUALS 에 없습니다"):
                rep.check(ritual["machine"] == a.get("ritualMachine") == f"machine{unit}", "E-RITUAL", f"{aid}: ritualMachine {a.get('ritualMachine')} != #1051 {ritual['machine']} (unit {unit})")
                rep.check(ritual["tier"] == a.get("tier"), "E-RITUAL", f"{aid}: ritual tier {ritual['tier']} != combatArt tier {a.get('tier')}")
                rep.check(ritual["haloStage"] == a.get("haloStage"), "E-RITUAL", f"{aid}: haloStage {a.get('haloStage')} != #1051 {ritual['haloStage']}")
                rep.check(a.get("ritualName") == ritual["name"], "E-RITUAL", f"{aid}: ritualName {a.get('ritualName')!r} != #1051 {ritual['name']!r}")
                if a.get("name") == ritual["name"]:
                    rep.check(a.get("nameStatus") == "aligned", "E-NAME-ALIAS", f"{aid}: 동일 명칭인데 nameStatus={a.get('nameStatus')!r}")
                else:
                    rep.check(a.get("nameStatus") == "alias", "E-NAME-ALIAS", f"{aid}: 이명({a.get('name')!r} ↔ {ritual['name']!r})인데 nameStatus != alias")
                    al = alias_table.get(rid)
                    if rep.check(al is not None, "E-NAME-ALIAS", f"{aid}: 미선언 명칭 불일치 {a.get('name')!r} ↔ #1051 {ritual['name']!r} — machines.nameAliases 에 선언 필요"):
                        rep.check(al.get("machineId") == mid and al.get("combatArtName") == a.get("name") and al.get("ritualName") == ritual["name"], "E-NAME-ALIAS", f"{aid}: nameAliases[{rid}] 내용이 실제와 다릅니다")
        # canonViews
        cv = m.get("canonViews", {})
        rkeys = {v.get("key") for v in cv.get("repo", [])}
        rep.check({"front", "side", "back", "weapon", "halo", "sheet"} <= rkeys, "E-VIEW", f"{mid}: repo canon 뷰 부족 {sorted(rkeys)}")
        cloth = m.get("clothPart")
        rep.check(cloth in (None, "veil", "cloak"), "E-VIEW", f"{mid}: clothPart 오류 {cloth!r}")
        for v in cv.get("repo", []):
            rep.check(v.get("scope") == "repo", "E-VIEW", f"{mid}: canonViews.repo scope 오류")
            rep.checks += 1
            if not (repo_root / v.get("path", "")).is_file():
                rep.error("E-PATH-DEAD", f"{mid}: canonViews.repo 경로 없음 {v.get('path')}")
        cc = cv.get("canonComplete", {})
        ckeys = {f.get("key") for f in cc.get("files", [])}
        rep.check({"front", "side", "back", "weapon", "halo", "sheet", "halo-transparent"} <= ckeys, "E-VIEW", f"{mid}: canonComplete 뷰 부족 {sorted(ckeys)}")
        # 망토/베일 뷰: clothPart 가 있는 기체만 repo·canonComplete 모두 그 뷰를 가져야 하고, 없는 기체(2호기)는 양쪽 다 없어야 한다.
        if cloth is None:
            rep.check(not (rkeys & {"veil", "cloak"}), "E-VIEW", f"{mid}: clothPart 가 null 인데 repo 뷰에 veil/cloak 이 있습니다")
        else:
            rep.check(cloth in rkeys, "E-VIEW", f"{mid}: repo canon 뷰에 {cloth} 이 없습니다")
            rep.check(cloth in ckeys and f"{cloth}-transparent" in ckeys, "E-VIEW", f"{mid}: canonComplete 뷰에 {cloth}/{cloth}-transparent 가 없습니다")
        mvi = cv.get("multiviewInput", {})
        cmap = {f.get("key"): f.get("path") for f in cc.get("files", [])}
        for vk in ("front", "side", "back"):
            rep.check(mvi.get(vk) == cmap.get(vk), "E-VIEW", f"{mid}: #1048 multiviewInput.{vk} 가 canonComplete.{vk} 와 다릅니다")
        rep.check(mvi.get("scope") in SCOPES, "E-VIEW", f"{mid}: multiviewInput.scope 오류")
        # glb
        glb = m.get("glb", [])
        for g in glb:
            rep.check(g.get("scope") in SCOPES, "E-GLB", f"{mid}: glb scope 오류 {g.get('scope')!r}")
            rep.check(isinstance(g.get("version"), str) and re.match(r"^v\d", g["version"]), "E-GLB", f"{mid}: glb version 형식 오류 {g.get('version')!r}")
            if g.get("scope") == "repo":
                rep.checks += 1
                if not (repo_root / g.get("path", "")).is_file():
                    rep.error("E-PATH-DEAD", f"{mid}: glb repo 경로 없음 {g.get('path')}")
                else:
                    rep.bump("repo_glb_verified")
        if m.get("status") == "canon":
            rep.check(any(g.get("scope") == "repo" and g.get("role") == "body" for g in glb) or m.get("glbExempt") is True, "E-GLB", f"{mid}: canon 기체인데 repo body glb 가 없습니다")
        for sf in m.get("supportFiles", []):
            rep.check(sf.get("scope") in SCOPES, "E-GLB", f"{mid}: supportFile scope 오류")
            if sf.get("scope") == "repo":
                rep.checks += 1
                if not (repo_root / sf.get("path", "")).is_file():
                    rep.error("E-PATH-DEAD", f"{mid}: supportFile 경로 없음 {sf.get('path')}")
        rep.bump("machines_checked")
    rep.check(arts_total == 15, "E-COMBAT-ART", f"전체 combatArts 가 15종이 아닙니다: {arts_total}")
    rep.check(seen_ritual_ids == {f"ritual-{i}" for i in range(1, 16)}, "E-RITUAL", f"ritualId 15종 1:1 매핑이 아닙니다: {sorted(seen_ritual_ids)}")
    for rid, al in alias_table.items():
        if rid not in seen_ritual_ids:
            rep.error("E-NAME-ALIAS", f"nameAliases[{rid}] 가 어떤 combatArt 에도 매핑되지 않았습니다")
        ritual = mods.get("rituals", {}).get(rid)
        if ritual and ritual["name"] == al.get("combatArtName"):
            rep.error("E-NAME-ALIAS", f"nameAliases[{rid}] 는 더 이상 불일치가 아닙니다 — 별칭 제거 필요")
    rep.bump("name_aliases_declared", len(alias_table))

    # handKit
    hk = mc.get("handKit", {})
    rep.check(hk.get("socketNames", {}).get("R") == "wrist_socket_R" and hk.get("socketNames", {}).get("L") == "wrist_socket_L", "E-HAND-SOCKET", "handKit.socketNames 오류")
    rep.check(hk.get("appliesToUnits") == [1, 2, 3, 4, 5], "E-HAND-SOCKET", "handKit.appliesToUnits != 1..5")
    for pose in hk.get("poses", []):
        rep.check(pose.get("scope") in SCOPES, "E-HAND-SOCKET", f"handKit pose {pose.get('id')}: scope 오류")
    # wrist socket names in local source JSON (only if readable)
    src = hk.get("socketSource", {})
    if src.get("scope") == "workspace-local" and local_root is not None:
        wp = local_root / src.get("path", "")
        if wp.is_file():
            try:
                wj = json.loads(wp.read_text(encoding="utf-8"))
                nodes = wj.get("nodes", {})
                rep.checks += 1
                if nodes.get("R", {}).get("name") != "wrist_socket_R" or nodes.get("L", {}).get("name") != "wrist_socket_L":
                    rep.error("E-HAND-SOCKET", f"wrist_socket.json 노드 이름 불일치: { {k: v.get('name') for k, v in nodes.items()} }")
                else:
                    rep.bump("wrist_socket_verified")
            except Exception as exc:  # noqa: BLE001
                rep.warn("W-HAND-SOCKET", f"wrist_socket.json 파싱 실패: {exc}")

    # ---- relationships -----------------------------------------------------
    rep.check(len(relations) > 0, "E-REL", "relationships 가 비어 있습니다")
    for r in relations:
        rid = r.get("id")
        f, t = r.get("from"), r.get("to")
        rep.check(f in universe, "E-ORPHAN", f"{rid}: from 고아 ID {f!r}")
        rep.check(t in universe, "E-ORPHAN", f"{rid}: to 고아 ID {t!r}")
        rep.check(f != t, "E-REL", f"{rid}: self-loop ({f})")
        rep.check(r.get("type") in RELATION_TYPES, "E-REL", f"{rid}: type 오류 {r.get('type')!r}")
        rep.check(r.get("status") in ("canon", "draft"), "E-REL", f"{rid}: status 오류")
        for k, hi, lo in [("trust", 100, -100), ("bond", 100, 0), ("rivalry", 100, 0)]:
            v = r.get(k)
            rep.check(isinstance(v, (int, float)) and lo <= v <= hi, "E-REL", f"{rid}: {k}={v!r} 범위 {lo}..{hi} 이탈")
        bk = r.get("bondKind")
        if bk is not None:
            rep.check(bk in mods.get("bondKinds", []), "E-REL", f"{rid}: bondKind {bk!r} 이 #1041 BOND_KINDS 에 없습니다")
        ct = r.get("contract")
        if rep.check(isinstance(ct, dict), "E-REL", f"{rid}: contract 누락"):
            rep.check(ct.get("kind") in CONTRACT_KINDS, "E-REL", f"{rid}: contract.kind 오류 {ct.get('kind')!r}")
            rep.check(ct.get("state") in CONTRACT_STATES, "E-REL", f"{rid}: contract.state 오류 {ct.get('state')!r}")
        for key in ("effectiveFrom", "effectiveTo"):
            eff = r.get(key)
            if eff is not None:
                if rep.check(isinstance(eff, dict) and eff.get("eventId") in events, "E-ORPHAN", f"{rid}: {key} event {eff.get('eventId') if isinstance(eff, dict) else eff!r} 미존재"):
                    rep.checks += 1
                    if eff.get("storyDate") != events[eff["eventId"]]["storyDate"].get("label"):
                        rep.error("E-ORPHAN", f"{rid}: {key}.storyDate {eff.get('storyDate')!r} 가 사건 날짜와 다릅니다")
        for h in r.get("history", []):
            if rep.check(h.get("eventId") in events, "E-ORPHAN", f"{rid}: history event {h.get('eventId')} 미존재"):
                if not rep.check(isinstance(h.get("change"), str) and h["change"], "E-REL", f"{rid}: history.change 누락"):
                    pass
                ef = r.get("effectiveFrom")
                if isinstance(ef, dict) and ef.get("eventId") in events:
                    rep.check(events[h["eventId"]]["storyDate"]["sortKey"] >= events[ef["eventId"]]["storyDate"]["sortKey"], "E-REL", f"{rid}: history {h['eventId']} 가 effectiveFrom 보다 이전입니다")
        # resonance seat ↔ machine pilot/partner
        if r.get("type") == "resonance" and isinstance(ct, dict) and ct.get("seat") in ("pilot", "resonance-partner"):
            mach = machines.get(t) if t in machines else (machines.get(f) if f in machines else None)
            if mach:
                if ct["seat"] == "pilot":
                    rep.check(mach.get("pilotId") == f, "E-REL", f"{rid}: pilot 공명인데 {mach['id']}.pilotId={mach.get('pilotId')!r} ≠ {f!r}")
                else:
                    rep.check(mach.get("partnerId") == f, "E-REL", f"{rid}: resonance-partner 공명인데 {mach['id']}.partnerId={mach.get('partnerId')!r} ≠ {f!r}")
    rep.bump("relations_checked", len(relations))

    # relationships ↔ world-data RELATIONS
    def wd_candidates(entity_id: str) -> set[str]:
        out = {entity_id}
        if entity_id in chars:
            out.update(chars[entity_id].get("aliases", []))
        if entity_id in machines:
            out.update(v for v in machines[entity_id].get("liveIds", {}).values() if isinstance(v, str))
            out.update(machines[entity_id].get("aliases", []))
        if entity_id in factions:
            out.update(factions[entity_id].get("aliases", []))
        if entity_id in houses:
            out.update(houses[entity_id].get("aliases", []))
        return out

    wd_edges = mods.get("wdEdges", [])
    wd_edge_keys = {frozenset((e["a"], e["b"])) | {e["kind"]}: e for e in wd_edges}
    wd_kinds = {}
    for e in wd_edges:
        wd_kinds.setdefault(e["kind"], []).append(e)
    covered: set[tuple[str, str, str]] = set()
    for r in relations:
        wd = r.get("worldData")
        if not wd:
            continue
        rid = r.get("id")
        rep.check(wd.get("kind") in ("oath", "resonance", "conflict", "rival"), "E-WORLDDATA", f"{rid}: worldData.kind {wd.get('kind')!r} 이 world-data RELATIONS kind(oath/resonance/conflict/rival) 이 아닙니다")
        ca = wd_candidates(r.get("from"))
        cb = wd_candidates(r.get("to"))
        match = None
        for e in wd_kinds.get(wd.get("kind"), []):
            if (e["a"] == wd.get("a") and e["b"] == wd.get("b")) or (e["a"] == wd.get("b") and e["b"] == wd.get("a")):
                match = e
                break
        if rep.check(match is not None, "E-WORLDDATA", f"{rid}: world-data RELATIONS 에 {wd.get('a')}↔{wd.get('b')} ({wd.get('kind')}) 엣지가 없습니다"):
            rep.check(wd.get("a") in ca and wd.get("b") in cb or (wd.get("a") in cb and wd.get("b") in ca), "E-WORLDDATA", f"{rid}: worldData ({wd.get('a')},{wd.get('b')}) 가 정본 from/to({r.get('from')},{r.get('to')}) 의 라이브 ID 후보가 아닙니다")
            covered.add((wd["a"], wd["b"], wd["kind"]))
            rep.bump("worlddata_edges_covered")
    structural = {"own", "creator"}
    for e in wd_edges:
        if e["kind"] in structural:
            continue
        key = (e["a"], e["b"], e["kind"])
        rkey = (e["b"], e["a"], e["kind"])
        if key not in covered and rkey not in covered:
            rep.error("E-WORLDDATA", f"world-data RELATIONS 엣지 {e['a']}↔{e['b']} ({e['kind']}) 가 relationships.json 어느 관계에도 매핑되지 않았습니다")

    # ---- living-world 정의 ↔ canon -----------------------------------------
    life = {"sites": {}, "factions": {}, "links": {}, "rigs": {}}
    lf = mods.get("livingFactions", {})
    ls = mods.get("livingSites", {})
    ll = mods.get("livingLinks", [])
    lr = mods.get("livingRigs", {})
    if lf or ls or ll or lr:
        canon_sites = set(planets) | set(gateways)
        rep.check(set(ls) == canon_sites, "E-LIVING", f"living-world SITES {sorted(ls)} != 정본 planets+gateways {sorted(canon_sites)}")
        rep.check(set(lf) == set(factions), "E-LIVING", f"living-world FACTIONS {sorted(lf)} != 정본 factions {sorted(factions)}")
        for sid, s in ls.items():
            if sid in gateways:
                rep.check(s.get("owner") == gateways[sid].get("ownerFactionId"), "E-LIVING", f"living site {sid}: owner {s.get('owner')} != gateway ownerFactionId {gateways[sid].get('ownerFactionId')}")
            if sid in planets:
                rep.check(s.get("owner") == planets[sid].get("factionId"), "E-LIVING", f"living site {sid}: owner {s.get('owner')} != planet factionId {planets[sid].get('factionId')}")
        canon_link_pairs = {
            ("aurelion", "selene"), ("selene", "carcados"), ("carcados", "idra"), ("idra", "aurelion"),
            ("arka-gate", "aurelion"), ("arka-gate", "selene"), ("arka-gate", "carcados"), ("arka-gate", "idra"),
        }
        rep.check({(f, t) for _, f, t in ll} == canon_link_pairs, "E-LIVING", f"living-world LINKS 8쌍이 정본 교역로와 불일치: {[(f, t) for _, f, t in ll]}")
        for _, f, t in ll:
            rep.check(f in canon_sites and t in canon_sites, "E-LIVING", f"living link {f}→{t}: 미존재 site")
        # rigs ↔ machines
        reps_ids = set(lr)
        expected_live = {m.get("livingWorld", {}).get("rigId") for m in machines.values()}
        rep.check(reps_ids == expected_live, "E-LIVING", f"living-world RIGS {sorted(reps_ids)} != machines.livingWorld.rigId {sorted(x for x in expected_live if x)}")
        for m in machines.values():
            mid = m.get("id")
            lw = m.get("livingWorld", {})
            rig = lr.get(lw.get("rigId"))
            if not rep.check(rig is not None, "E-LIVING", f"{mid}: livingWorld.rigId {lw.get('rigId')} 가 living-world RIGS 에 없습니다"):
                continue
            rep.check(lw.get("rigId") in m.get("liveIds", {}).values(), "E-LIVING", f"{mid}: livingWorld.rigId 가 liveIds 와 불일치")
            rep.check(rig["owner"] == lw.get("ownerFactionId") == m.get("factionId"), "E-LIVING", f"{mid}: living rig owner {rig['owner']} / livingWorld {lw.get('ownerFactionId')} / machine.factionId {m.get('factionId')} 불일치")
            rep.check(rig["site"] == lw.get("sitePlanetId") == m.get("planetId"), "E-LIVING", f"{mid}: living rig site {rig['site']} / livingWorld {lw.get('sitePlanetId')} / machine.planetId {m.get('planetId')} 불일치")
            rep.check(rig["parts"] == lw.get("parts"), "E-LIVING", f"{mid}: living rig parts {rig['parts']} != 정본 parts {lw.get('parts')}")
            rep.check(rig["name"] == m.get("nameKo"), "E-LIVING", f"{mid}: living rig name {rig['name']!r} != machine.nameKo {m.get('nameKo')!r}")
            rep.bump("living_rigs_verified")

    # machines ↔ world-data MACHINES
    wdm = mods.get("wdMachines", {})
    if wdm:
        expected_wd = {m.get("liveIds", {}).get("worldDataId") for m in machines.values()}
        rep.check(set(wdm) == expected_wd, "E-WORLDDATA", f"world-data MACHINES {sorted(wdm)} != machines liveIds.worldDataId {sorted(x for x in expected_wd if x)}")
        for m in machines.values():
            wid = m.get("liveIds", {}).get("worldDataId")
            w = wdm.get(wid)
            if rep.check(w is not None, "E-WORLDDATA", f"{m.get('id')}: world-data MACHINES 에 {wid} 없음"):
                rep.check(w["unit"] == m.get("unit"), "E-WORLDDATA", f"{m.get('id')}: world-data unit {w['unit']} != canon unit {m.get('unit')}")
                rep.check(w["nameKo"] == m.get("nameKo"), "E-WORLDDATA", f"{m.get('id')}: world-data nameKo {w['nameKo']!r} != canon {m.get('nameKo')!r}")
                rep.bump("worlddata_machines_verified")

    # world-data SYSTEMS ↔ planets, PERSONS ↔ heroes
    wdp = _read(repo_root, "arka-cluster/data/world-data.js") or ""
    sys_ids = set(re.findall(r"id:\s*'([a-z]+)',\s*glyph:\s*'[①②③④]',\s*nameKo:\s*'([^']+)'", wdp)) if wdp else set()
    sys_ids_set = {s[0] for s in sys_ids}
    if sys_ids_set:
        rep.check(sys_ids_set == set(planets), "E-WORLDDATA", f"world-data SYSTEMS {sorted(sys_ids_set)} != 정본 planets {sorted(planets)}")
    for hero in ("kairos", "serena", "lucian", "lumia"):
        rep.check(hero in chars, "E-CHAR", f"주역 {hero} 누락")

    # ---- eras ↔ sim v1 ERAS ------------------------------------------------
    sim_eras = mods.get("eras", [])
    if sim_eras:
        canon_eras = [(str(e.get("fromYear")), e.get("name")) for e in wl_eras]
        rep.check([tuple(x) for x in canon_eras] == [tuple(x) for x in sim_eras], "E-LINK", f"world_timeline.eras {canon_eras} != #1040 ERAS {sim_eras}")
    if mods.get("daysPerYear") is not None:
        rep.check(wl.get("calendar", {}).get("daysPerYear") == mods["daysPerYear"], "E-LINK", f"calendar.daysPerYear {wl.get('calendar', {}).get('daysPerYear')} != #1040 DAYS_PER_YEAR {mods['daysPerYear']}")

    # #1048 multiview README contract
    rep.check(mods.get("multiviewExports") is True, "E-VIEW", "#1048 README 에서 front/side/back 뷰 계약을 확인하지 못했습니다")

    # ---- paths (repo = error, local/external = warning only) ---------------
    local_ok = 0
    local_missing: list[str] = []
    local_skipped = 0
    repo_paths = 0

    def visit(o, trail: str) -> None:
        nonlocal local_ok, local_skipped, repo_paths
        if isinstance(o, dict):
            if "path" in o and "scope" in o and isinstance(o["path"], str):
                sc = o["scope"]
                relp = o["path"]
                if sc == "repo":
                    repo_paths += 1
                    rep.checks += 1
                    if Path(relp).is_absolute() or ".." in Path(relp).parts:
                        rep.error("E-PATH-DEAD", f"{trail}: repo 경로가 상대경로 규칙 위반 ({relp})")
                    elif not (repo_root / relp).is_file():
                        rep.error("E-PATH-DEAD", f"{trail}: repo 경로 없음 ({relp})")
                elif sc == "workspace-local":
                    if local_root is None:
                        local_skipped += 1
                    elif (local_root / relp).is_file():
                        local_ok += 1
                    else:
                        local_missing.append(f"{trail}:{relp}")
                elif sc == "external":
                    local_skipped += 1
                else:
                    rep.error("E-SCHEMA", f"{trail}: 알 수 없는 scope {sc!r}")
            if "dir" in o and "scope" in o and isinstance(o["dir"], str) and o["scope"] == "workspace-local":
                d = o["dir"].rstrip("/")
                if local_root is None:
                    local_skipped += 1
                elif (local_root / d).is_dir():
                    local_ok += 1
                else:
                    local_missing.append(f"{trail}:{d}/")
            for k, v in o.items():
                if k == "sources":
                    continue
                visit(v, f"{trail}.{k}" if trail else k)
        elif isinstance(o, list):
            for i, v in enumerate(o):
                visit(v, f"{trail}[{i}]")

    for key in ("world_timeline", "characters", "relationships", "machines"):
        visit(docs[key], key)
    rep.bump("repo_paths_verified", repo_paths)
    rep.bump("local_paths_verified", local_ok)
    rep.bump("local_paths_skipped", local_skipped)
    for lm in local_missing[:10]:
        rep.warn("W-LOCAL-MISSING", f"로컬 전용 경로 미발견(무시 가능): {lm}")
    if len(local_missing) > 10:
        rep.warn("W-LOCAL-MISSING", f"… 외 {len(local_missing) - 10}건 로컬 전용 경로 미발견")

    return rep


def mods_roles_check(ch, chars, wl, factions, planets, houses, events, machines):
    """characters.json 의 구조적 참조를 모듈 파싱 전에 미리 점검(작은 보조)."""
    errs = []
    for cid in EXPECTED_CHARACTER_IDS:
        c = chars.get(cid)
        if not c:
            continue
        if c.get("planetId") not in planets:
            errs.append(("E-ORPHAN", f"{cid}: planetId {c.get('planetId')} 미존재"))
        if c.get("factionId") not in factions:
            errs.append(("E-ORPHAN", f"{cid}: factionId {c.get('factionId')} 미존재"))
    return errs


# --------------------------------------------------------------------------- #
# Self-test (negative cases — all in memory)
# --------------------------------------------------------------------------- #
def run_self_tests(docs: dict, raw: dict, repo_root: Path, local_root: Path | None) -> tuple[int, int]:
    base = verify(copy.deepcopy(docs), repo_root, local_root, check_git=False, check_manifest_hashes=False, raw_bytes=raw)
    cases: list[tuple[str, callable, str]] = []

    def c_orphan(d):
        d["relationships"]["relations"][0]["from"] = "ghost-character"

    def c_dup_machine(d):
        d["machines"]["machines"][1]["id"] = d["machines"]["machines"][0]["id"]

    def c_date_contradiction(d):
        for e in d["world_timeline"]["events"]:
            if e["id"] == "ev-golden-shadow-awakening":
                e["storyDate"]["year"] = 440

    def c_dead_repo_path(d):
        d["machines"]["machines"][0]["glb"][0]["path"] = "arka-cluster/models/does-not-exist.glb"

    def c_ritual_drift(d):
        d["machines"]["machines"][0]["combatArts"][0]["ritualName"] = "없는 의식 이름"

    def c_undeclared_alias(d):
        d["machines"]["nameAliases"] = []

    def c_living_owner(d):
        d["machines"]["machines"][0]["livingWorld"]["ownerFactionId"] = "dawn"

    def c_reveal_dup(d):
        d["world_timeline"]["events"][0]["revealOrder"] = d["world_timeline"]["events"][1]["revealOrder"]

    cases = [
        ("orphan relationship.from", c_orphan, "E-ORPHAN"),
        ("duplicate machine id", c_dup_machine, "E-DUP-ID"),
        ("timeline date contradiction (40년 침묵)", c_date_contradiction, "E-INVARIANT"),
        ("dead repo path", c_dead_repo_path, "E-PATH-DEAD"),
        ("undeclared ritual name drift", c_ritual_drift, "E-RITUAL"),
        ("undeclared combat-art alias", c_undeclared_alias, "E-NAME-ALIAS"),
        ("living-world owner mismatch", c_living_owner, "E-LIVING"),
        ("duplicate revealOrder", c_reveal_dup, "E-REVEAL"),
    ]

    passed = 0
    total = len(cases) + 1
    print("--- negative self-test (in-memory injection) ---")
    if base.errors:
        print(f"  [FAIL] base docs are not clean ({len(base.errors)} errors) — self-test inconclusive")
        for e in base.errors[:5]:
            print("        ", e)
    else:
        print("  [PASS] base docs clean (0 errors)")
        passed += 1

    for name, mutate, expect_code in cases:
        d = copy.deepcopy(docs)
        mutate(d)
        r = verify(d, repo_root, local_root, check_git=False, check_manifest_hashes=False, raw_bytes=raw)
        hit = any(e.startswith(f"[{expect_code}]") for e in r.errors)
        if r.errors and hit:
            print(f"  [PASS] {name} → FAIL as expected ({len(r.errors)} errors, {expect_code})")
            passed += 1
        else:
            print(f"  [FAIL] {name} → verifier did NOT reject as expected (errors={len(r.errors)}, want {expect_code})")
            for e in r.errors[:3]:
                print("        ", e)

    # manifest hash mismatch (hash gate on): stale sha256 for world_timeline.json
    d = copy.deepcopy(docs)
    for c in d["manifest"]["canonFiles"]:
        if c.get("path", "").endswith("world_timeline.json"):
            c["sha256"] = "0" * 64
    r = verify(d, repo_root, local_root, check_git=False, check_manifest_hashes=True, raw_bytes=raw)
    hit = any(e.startswith("[E-MANIFEST-HASH]") for e in r.errors)
    if hit:
        print("  [PASS] stale sync_manifest sha256 → FAIL as expected (E-MANIFEST-HASH)")
        passed += 1
    else:
        print("  [FAIL] stale sync_manifest sha256 was not rejected")
    total += 1
    print(f"self-test: {passed}/{total} PASS")
    return passed, total


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="《아르카 성단》 정본 Zero-Drift 자동 검증기")
    ap.add_argument("--no-self-test", action="store_true", help="음성 셀프테스트 생략")
    ap.add_argument("--no-git", action="store_true", help="git 커밋 계보 검사 생략")
    ap.add_argument("--no-hash", action="store_true", help="sync_manifest SHA-256 검사 생략")
    ap.add_argument("--canon-dir", default=str(CANON_DIR), help="canon 디렉터리 경로")
    args = ap.parse_args(argv)

    canon_dir = Path(args.canon_dir).resolve()
    repo_root = canon_dir.parents[1]
    local_root = resolve_local_root(repo_root)

    try:
        docs, raw = load_docs(canon_dir)
    except Exception as exc:  # noqa: BLE001
        print(f"RESULT: FAIL — 정본 JSON 로드 실패: {exc}")
        return 1

    rep = verify(docs, repo_root, local_root, check_git=not args.no_git, check_manifest_hashes=not args.no_hash, raw_bytes=raw)

    print("=== 《아르카 성단》 Canon Zero-Drift Gate ===")
    print(f"repo_root : {repo_root}")
    print(f"canon_dir : {canon_dir}")
    print(f"local_root: {local_root if local_root else '(없음 — 로컬 전용 경로는 경고만)'}")
    print(f"checks={rep.checks} · errors={len(rep.errors)} · warnings={len(rep.warnings)}")
    print("stats: " + " · ".join(f"{k}={v}" for k, v in sorted(rep.stats.items())))
    for w in rep.warnings:
        print("[WARN]", w)
    for e in rep.errors:
        print("[ERROR]", e)

    if rep.errors:
        print(f"\nGATE: FAIL — {len(rep.errors)} errors")
        rc = 1
    else:
        print("\nGATE: PASS — 0 errors")
        rc = 0

    if not args.no_self_test:
        passed, total = run_self_tests(docs, raw, repo_root, local_root)
        if passed != total:
            rc = 1
    print("\nRESULT:", "PASS" if rc == 0 else "FAIL")
    return rc


if __name__ == "__main__":
    sys.exit(main())
