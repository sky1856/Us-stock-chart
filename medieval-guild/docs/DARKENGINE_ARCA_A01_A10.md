# DarkEngine Arca A01–A10
Stacked on DOT-reviewed planetary-flight branch bf0181df. No main changes.

| Item | Implementation | Remaining host contract |
|---|---|---|
| A01 | Exact regular-grid triangle height, slope, surface and continuous segment crossing; highest deck over terrain | Single top surface; no underpass or volumetric collision |
| A02 | Bounded directional/rotation input, power/release stop, earliest terrain and host collision hit | M02 read-only sweep receives {dt}; dt=0 occupancy for spawn/restore, real movement interval for sweep. Host must cover hull volume; preview uses a synthetic gate |
| A03 | #1028 walker and #364 two-segment solver, CHOCO grounded signals, slip and penetration checks | Live model signals, rendering, yaw-to-track transform |
| A04 | 17 m ship and 1.78/1.65 m pilots, floor/clearance/return and reused cockpit camera | Host supplies hatch clearance and camera raycast; preview synthetic |
| A05 | Route ribbon mesh and identical collision triangles, conservative foundation overlap | M01 actual routes, intersection unions, terrain cut/fill and building sweep |
| A06 | Configurable 0–4 material lookup, ceramic/metal/rubber/emission/silk, low-quality fallback | M05 actual mask mapping; renderer PBR/texture/shader hookup |
| A07 | #365 pinned chain solver, host upload, armor segment interference rejection, idempotent disposal | Chain root pin only; multi-pin garment mesh, actual model/gpu buffer hookup |
| A08 | Movement snapshot v2, route revision, v1 legacy migration, deterministic replay/cancel | Local gameplay restore; host authority and persistent storage |
| A09 | Distance hysteresis, visual bone-update cadence, shadows, outline policy and exposure | M06 quality requests and actual skeleton/shadow renderer |
| A10 | #1029 world-stream stage integration, movement/boarding/save/restore/dispose, independent WebGL preview | Real game assets, MUSE host integration, real GPU/phone profiling |

Preview: serve repository root with a local HTTP server and open
`medieval-guild/preview/darkengine-arca-world-integration-v1.html`.
The preview intentionally uses a synthetic scene catalogue and bridge/obstacle;
it does not replace the full stellar renderer.

Regression: Node 24, pinned source inputs (see workflow) under `inputs/364`,
`inputs/365`, `inputs/1028`. The local test runs the real CHOCO IK, cloth and
walker cores, and seven canonical terrain seeds. Tests do not prove game or
hardware integration. Browser QA uses Chromium software rendering.

Review correction: occupied spawn now rejects before state publication. Legacy sweep providers must return null for a clear zero-duration occupancy query. Node regression 17/17 A tests locally.
