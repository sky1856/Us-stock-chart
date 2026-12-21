# ASTRA Dynamic CCD Broadphase v1.0
Independent reference for #502 actor CCD; no replacement for CHOCO #262 static wall grid, #368 crowd avoidance, or actual projectile runtime.

## Integration contract
- Build one immutable target snapshot for the same physics substep, using each actor's start capsule a,b, common translation delta, radius, slot and generation. Only fixed-axis linear translation is supported, matching #502. For rotating/deforming shapes, use an appropriate conservative envelope and solver instead.
- The grid indexes the union AABB of all four capsule-axis endpoints at start/end, inflated by radius and numerical padding. It uses XZ cells then a 3D AABB overlap filter. Both query and index use inclusive bounds. This is a conservative broadphase, not a hit detector.
- Call snapshot.query(p0,p1,projectileRadius); pass result.targets to #502 traceProjectile alongside original walls, bounds, ledger and pierce. Do not remove wall/boundary tests. Preserve live slot/generation checks before damage commit.
- A target's oversized cell span or index reference capacity is handled by an explicit overflow list; oversized query scans all rows. No silent candidate truncation. Limits bound index storage, not query time. Invalid targets/duplicate slots are rejected before use.
- The result preserves original target order and deduplicates by index. Snapshot copies and freezes geometry, excludes arbitrary metadata. Resolve metadata from current live identity. Rebuild on substep or changes to geometry/world state; never use old coordinates after a damage callback mutates the scene.
- Coordinate/radius ranges match #502. Floating-point padding reduces boundary sensitivity; no exhaustive numerical proof. Reference code allocates per build/query and sorts candidates; benchmark build/query/narrowphase together on sparse and dense real scenes before adoption. High-speed broad AABB, dense cells, overflow can reduce benefit. No hard real-time guarantee.

## QA
- node medieval-guild/qa/test_astra_dynamic_ccd_broadphase_v49.mjs
- node medieval-guild/qa/test_astra_broadphase_physics_equivalence_v49.mjs (requires #502 source in same tree)
- V8 actual source with imports adapted: 6014/6014 own assertions; 2002/2002 equivalence assertions against #502 fc6fdded47135cb0d9f6be23e813e8a3326a624c.
- 100 seeded AABB scenes ×20 queries; separate 80 seeded physics scenes ×25 projectiles with 128 targets, varied index limits and fallback, walls, piercing, ledger, world boundary. Exact trace JSON equality in all 2000 comparisons; 606 actor hits in full-scan outputs.
- In the physics comparison, target list sizes before and after broadphase were 256000 and 2052 (99.1984% reduction). This counts candidates, not actual executed solver calls (ledger can skip), not total CPU time, not FPS. No device performance measurement, Node CI or actual runtime integration.
- CHOCO owns actual projectile integration/performance, DOT independent review, MUSE manifest/evidence contracts, ASTRA algorithm and QA. Draft only; no main edits, merge or deploy.
