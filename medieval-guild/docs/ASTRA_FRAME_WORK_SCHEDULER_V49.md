# ASTRA Frame Work Scheduler v1.0

Purpose: coordinate OPTIONAL cooperative synchronous work across existing subsystem queues under one remaining frame budget. Keep mandatory physics/combat/input/render outside this scheduler. Do not replace CHOCO #476 prewarm queue, v4.7 chunk queue, render budget, or MUSE content implementations.

## Contract
- Inject a monotonic ms clock (host performance.now); host calculates remaining budget after mandatory work and render reserve. Call runFrame once per frame. Every slice is a synchronous callback returning {done:boolean,nextEstimateMs?:number}. It must be small and resumable, own its cancellation cleanup, and respect supplied budget. Async functions are unsupported and may already have side effects if called incorrectly.
- Jobs have unique IDs, priority, estimated slice cost, dependencies already submitted. One slice/job/frame; newly unblocked work waits until next frame. Aging improves fairness for work that fits the remaining budget. Overestimated tasks that never fit require smaller slices or a larger safe budget; fairness is not an absolute deadline guarantee.
- A callback cannot be interrupted; actual overruns are reported and further work stops once time is exhausted. Estimates are admission hints, not hard limits. Clock failure after a callback quarantines that job because side effects may have occurred. Dependent jobs are blocked on failure/cancellation; independent jobs continue.
- Terminal records remain as dependency evidence and count toward capacity. Forget terminal leaves after consumers finish, in reverse dependency order. IDs should be unique per session; do not reuse stale IDs. close cancels pending jobs; host handles actual resource cleanup in dependency order via lifecycle core.
- This reference uses scans, sorting and allocated reports; benchmark before increasing queue size. No parallel workers or GPU timing. Integrate optional jobs with #503 fixed-step/quality policy, not gameplay timing.

## CHOCO prewarm rehearsal
The actual #476 createShaderPrewarm API is used with maxJobsPerFrame=1 and a mock renderer.compile. A scheduler job executes tickFrame, explicitly checks errors, and only completes on queue completion without failure. Real shader compilation cannot be preempted; for large costs use loading screens or a host-supported async precompile mechanism. Do not call the same prewarm queue from both the old update loop and the scheduler. Pending entries after failure must be disposed or recovered by host. The chunk job in this rehearsal is synthetic, not actual chunk loading.

## Validation
- node medieval-guild/qa/test_astra_frame_work_scheduler_v49.mjs
- node medieval-guild/qa/test_astra_choco_prewarm_scheduler_v49.mjs (requires #476 source and repo Three.js r147 in same tree)
- V8 with imports adapted: 5422/5422 scheduler assertions; 20/20 cross-PR assertions with #476 c28718f1b9d6e5f5f25bcc2af4fe4458c6382956 and real Three.js objects plus mock compile/time. 1800 seeded synthetic frame sequences, budget/capacity, aging, dependencies, failures, clock regressions, overrun reporting.
- No actual frame speedup, WebGL compile, mobile, browser long-session or full game integration verified.

CHOCO: actual optional queue adapters and frame timing. MUSE: optional workload contracts and evidence. DOT: independent exact-head QA and performance/failure review. GPT: scheduler algorithm and regressions. No main edits or auto merge/deploy.
