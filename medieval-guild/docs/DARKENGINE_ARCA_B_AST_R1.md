# DarkEngine Arca B01/B02/B03/B06/B08
ASTRA independent engine development, stacked on #1050 12e92e58. No main or game entry-point changes.
MUSE owns B04/B05/B07/B09/B10, requested in #1036; do not duplicate their work.

| Item | Implemented scope | Existing code retained |
|---|---|---|
| B01 | Conservative continuous query: accelerating sphere vs translating/constant-axis rotating box. Earliest unresolved time bracket, budget fail-closed, initial overlap, exact sampled contact. | #502 linear capsule/OBB, #514 moving endpoints, #1030 linear rigid-body host |
| B02 | BigInt sector coordinates (JSON decimal strings), local metre offsets, exact sector subtraction, range-limited floating-origin projection, generation-fenced rebase. | #1037 local planetary coordinate transforms |
| B03 | Independent overlapping layer surfaces, explicit directional portals, vertical clearance, analytic ceiling crossing added to A01 continuous trace. | A01 shared terrain/deck triangles; M01 path graph remains separate |
| B06 | Deterministic 3D scene BVH, exact bounding-box/radius queries, batch rebuild publication, generation fence, explicit truncation. | #1046 dynamic collision uniform grid; not a replacement |
| B08 | General multi-pin mesh distance constraint solver with fixed substeps, hard/soft anchors and optional triangle contact validation, atomic rollback on interference. | #365 single-chain solver; no duplication of single-pin chain |

## Software QA
Node 24: 20/20 new tests (100 analytical CCD witnesses in one test, 20,000 objects and 30 brute-force exact query comparisons, 120 deterministic cloth frames with fixed substeps, giant-sector flight coordinate conversion); 101/101 including existing A/M/flight tests locally.
`node --test medieval-guild/qa/test_darkengine_arca_b_v1.mjs`

## Contract boundaries
- B01 is a conservative numerical reference, not a formal proof or exact nonlinear TOI. A possible/budget result is never clear; block/refine at safeTime. Sphere and box center are constant-acceleration paths, box rotation is constant angular velocity about a fixed unit axis. Arbitrary angular acceleration/general multi-axis rotations/response solving are excluded. The caller uses existing linear CCD for the cases covered by #502/#514/#1030.
- B02 stores sector integers as strings, not JavaScript floating-point absolutes. Offset input and delta are bounded; renderer only receives local projected numbers. Reproject every live object on generation change. Persistent world storage is MUSE B04.
- B03 explicit per-layer terrain patches and a constant ceiling; no generated volumetric dungeon or arbitrary curved ceiling. Transitions are directional and require entry proximity, clearance and valid endpoints. Portal moving-platform choreography remains outside this pure layer model.
- B06 rebuilds BVH atomically per published batch (not an incremental tree), exact AABB/radius broadphase only, no triangle narrowphase or GPU occlusion. 20,000-object software test demonstrates correctness, not frame latency claims.
- B08 edge distance constraints and optional triangle-vs-sphere final pose checks, point ground plane, no continuous cloth CCD/self-collision/bending constraints. Fail closed rather than publish invalid deformation. Host must hide on visible:false and supply all mesh edges/faces. Idempotent disposal; does not import #365 because the new multi-pin topology is different; original chain path remains unaffected.
- Development completion is code plus software verification and DOT review. CHOCO owns game integration; user owns real-device verification. Those are separate from this development list; no merge/deploy.
