# Arca M01–M10 — ASTRA integration batch
Stacked on #1049 (A01–A10). MUSE source branches unchanged. No main merge or deployment.
This is an executable integration candidate, **not real-device or production approval**.

| Item | Adapter and tested behavior |
|---|---|
| M01 | Deterministic shortest-path tree on the #1029/A01 terrain grid, grade limit, bounded water crossing, isolated reasons, A05 ribbon geometry. |
| M02 | A02 sweep, #1030 swept-sphere TOI and static expanded AABB, canonical rigid-body auto-contact/solver host. |
| M03 | #1016 single actual launch per result, retry backoff, cancel fence, late-handle disposal; required failure never activates. |
| M04 | #1023 admission preflight/readback, atomic host scene swap, reverse cleanup, #1031 dependency retry and cleanup. |
| M05 | #1022 gate, fallback must be approved normal asset; decoded armor/cloth mesh names, float pin-weight cardinality/range and single-channel material IDs 0–4. |
| M06 | #1033 frame p95 and metrics, hysteresis, apply then readback, rollback on failed apply. |
| M07 | #1034 release plan and actual host generation/reference CAS, readback, protected resources, checkpoint verification; concrete registry. |
| M08 | #1026 stellar timeline, exact publication revision and issued-save record, ownership/crew continuity; tampered same-revision save denied. |
| M09 | #1032 repeated operations and real capture API, short session stays insufficient evidence; no fabricated ten-minute result. |
| M10 | #1035 playback state/skip/fail, reverse input/camera/audio/subtitle cleanup, HTMLMediaElement event adapter. |

## Host obligations / limitations
- M01 routes are bounded grid centerlines (not urban civil engineering); road width, terrain edge and building clearances need real site placement review. Exact A05 geometry is shared; no separate invisible collision surface. AABB expanded corners/rotated boxes are conservative. Plane collisions are handled by A01 terrain for pilot movement, rigid plane by #1030; rigid host predicts linear translation from current body velocity for explicit dt (0–1 s); dt=0 is occupancy, optional expectedTick rejects stale queries. Rotation/acceleration during the interval are not modeled by the sweep; AABB is current orientation. External colliders supply per-sweep displacement.
- M03 host load must acquire a disposable handle or reject without retaining resources, honor cancellation, and settle promptly. Scene host activate must atomically swap or return false while keeping previous scene; production loader timeout/actual GLB decode and renderer activation are not demonstrated. Decoder exceptions and invalid output release each handle before retry; request metadata is cloned before preflight. Cleanup failures are surfaced and block further scene changes; retry dispose is available.
- M04 module host init must honor timeout/signal policy and provide transactional release; timed-out results release. Host checkpoint restoration and optional dependency semantics require actual game adapter readback.
- M05 input is **decoded** metadata/pixels, not a GLB parser or PNG decoder. Real asset catalog GPU shader validation remains CHOCO/MUSE scope.
- M06 metric capture/device FPS not proven. Host tier setter/readback must reflect actual render settings; no synthetic metrics asserted to be hardware evidence.
- M07 registry release callback must actually dispose resource; CAS protects references while disposal is in-flight. Checkpoint verification checks memory registry, not GPU driver memory.
- M08 issued-save authority ledger is in-memory for this candidate; durable signed/host-authoritative storage and restart migration are a production requirement. This batch does not patch the independent #1040/#1041 Arca simulation files.
- M09 test fixture executes 30 repeated scene transactions plus 30 real A10 walk/save/restore/layer cycles and replay cancellation, and asserts no retained handles; real 10-minute and multi-device soak is **HOLD**. M10 retains failed cleanup closures, blocks a new playback until retryCleanup succeeds, and requires idempotent host cleanup callbacks. Media event fixture exercises binding/cleanup but actual encoded media, decoded subtitle rendering, mixer output and mobile autoplay require device testing.
- #1025 rollout contract and #1046 independent simulation core are not modified or claimed integrated. No real media included.

## QA
Run Node 24, checkout pinned MUSE input heads into `inputs/muse/<PR>` (workflow pins exact refs).
`node --test medieval-guild/qa/test_arca_muse_integration_v1.mjs`
Local Node 24: 31/31 integration, 81/81 including A/flight; 10/10 pinned MUSE test suites exited 0. CI is configured; DOT exact-head review and production device acceptance required.

Review correction: four reproduced defects fixed, including occupied spawn on A branch; six new regression cases cover decoded handle disposal, cleanup failure, dynamic sphere/box CCD and tick fence, occupied spawn and video cleanup recovery. Real game, device and long-duration evidence remain HOLD.
