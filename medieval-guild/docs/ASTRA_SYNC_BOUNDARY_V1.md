# ASTRA synchronous boundary v1 — opt-in migration

The synchronous contract is shared by Recovery #588, Resource #589, Lifecycle #591 and Frame Scheduler #592. This proposal does not edit those independent PRs or activate any consumer.

- isAsyncResult rejects callable then descriptors, accessor then descriptors and excessively deep prototype chains without invoking arbitrary thenables. A same-realm native Promise with the ordinary constructor/species path is observed by captured intrinsic then, with both handlers returning undefined. Unsupported Promise rejection observation is caller-owned.
- Promise subclasses, cross-realm promises, custom constructors/species, proxies, modified prototypes/intrinsics are outside the trusted synchronous callback contract. Do not pass them. This is not a sandbox. No cancellation, preemption, or rollback of side effects.
- describeSyncError bounds diagnostics to 240 characters, catches throwing getters/conversions; conversion itself can execute caller code. Preserve consumer-specific fallback and empty-string policy. Use constant validated fallback arguments.
- Migration: after consumer PR integration, replace only its local helper with import from './astra_sync_boundary_v1.mjs'. Preserve error classes, failed accounting, dependency isolation and all public API. Resource fallback 'unprintable disposal error'; lifecycle 'unprintable lifecycle error'; scheduler 'unprintable scheduler error', empty fallback 'scheduler error'. Recovery retains its original Error object.
- Host must run each exact consumer regression and Node --unhandled-rejections=strict medieval-guild/qa/test_astra_sync_boundary_v1.mjs plus actual bridge integration before deployment. No automatic activation or merge.
