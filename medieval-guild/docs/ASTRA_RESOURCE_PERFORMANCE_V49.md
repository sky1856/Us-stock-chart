# ASTRA Resource v1.0.1 & Performance v1.0 / five-core integration

Status: independent reference implementation. This branch adds two common cores and tests, not game runtime wiring.

## Resource ownership

Create one registry per resource ownership domain. Pass gpuBudget and cpuBudget in bytes.
admit({id,resource,gpuBytes,cpuBytes,dispose,pinned}) transfers exclusive disposal responsibility only on success and returns an initial lease. A rejected resource remains caller-owned. Acquire another lease before sharing with each material/scene/consumer. Remove all render references before releasing each lease. Never keep a raw resource reference after releasing it. Three.js dispose() alone does not prevent re-upload of a referenced texture.

Only zero-lease non-pinned live resources are eligible for LRU eviction. Admission preflights both budgets; eviction skips idle resources that do not reduce a currently deficient CPU or GPU budget and recomputes deficits after each attempt. LRU is preserved among contributing candidates; this is not a globally minimal eviction optimizer. if disposal fails, keep the bytes charged, quarantine the record, and require explicit retry with an idempotent disposer. No acquisition from failed records. Retired objects cannot be admitted again within that registry. close() rejects new admissions and waits for leases; repeat close after releases, retry failed records explicitly. Shutdown can dispose pinned resources only when no leases remain.

resize() changes accounting, not texture storage. Host must reserve the new allocation before increasing size (including temporary overlap), roll back accounting if allocation fails, and never reduce the estimate before the old allocation is actually retired. Admission cannot prevent memory already allocated by the caller. For production use preflight/reservation before allocation, track staging buffers, render targets, geometries, compressed textures and shared backing stores separately. estimateTextureBytes supports explicit mip levels, blocks, layers/faces. These are estimates, not GPU resident-byte measurement. No async disposer or cross-registry ownership enforcement.

## Frame performance

createAdaptiveQuality receives host-measured elapsed frame ms, optionally separately measured GPU ms. It returns a quality-change decision or null; host applies changes at a safe frame boundary. Levels 0..N-1, 0 highest. P95 windows, hysteresis, cooldown, severe-frame downshift. GPU times are diagnostics, not policy inputs; discard unavailable/disjoint queries. Reset history on pause, resume or context recreation. Host chooses DPR, LOD and effects per level. Do not infer FPS from JS task duration alone. Avoid changing combat rules as a quality adjustment.

createFixedStepPlanner returns the number of physics steps, fixed dt, render interpolation alpha and explicit dropped time when overloaded. Host executes returned steps exactly once, resets after suspension, and handles gameplay timing/network authority consistently. Dropped time is not hidden simulation progress.

## Five-core integration order

1. Instantiate shared resource and shader registries. Register modules with declared dependencies in lifecycle core (#501). Modules obtain leases before binding materials.
2. At frame boundary sample elapsed time, apply quality decision, use fixed-step planner, capture target start/end states for each substep.
3. Query CCD (#502), confirm generation before damage commit, requery after mutations, then render interpolated state.
4. Shutdown dependents first: release shader handles, detach material/scene references, dispose owned objects, release leases, close resource registry. Report failures and outstanding references rather than ignoring them.

CHOCO: compare against existing #377/#378 budgets and scaler; integrate one shared implementation, actual WebGL, memory, device and frame performance evidence. MUSE: dependency manifest and common verification plan; distinguish module QA from actual integration evidence. DOT: independent review of exact head, fault injection, lease misuse, budget pressure, timing stability and device evidence. GPT: reference cores and numerical/contract fixes.

## Reproducible tests

- node medieval-guild/qa/test_astra_resource_performance_v49.mjs
- node medieval-guild/qa/test_astra_five_core_integration_v49.mjs (requires #501 and #502 source files in same tree, plus repository Three.js r147)
- Reference #501 ab478a94d9e270c6808e7d6928cf3d664c14749a; #502 fc6fdded47135cb0d9f6be23e813e8a3326a624c.
- Executed actual source with Node imports adapted to V8: 3062/3062 resource/performance assertions and 26/26 five-core rehearsal assertions. Rehearsal uses actual Three.js DataTexture and MeshStandardMaterial object contracts, normal and injected physics-failure scenarios. No GPU rendering or actual game runtime.
- No actual Node CI, GPU byte/driver timings, real mobile performance, browser context-loss or full game integration tested. No main edits, no automatic merge/deploy.
