# ASTRA Scene State Ownership v1.0

Reference solution for DOT's #504 shared FogExp2 restoration collision. It is a cooperative exclusive lease registry, not an atmosphere effect or blending system. Existing CHOCO/MUSE source remains untouched.

## Contract
- Instantiate one shared registry per application/scene ownership domain; do not instantiate one per effect.
- Resolve actual fog/sky/keyLight objects and their color objects before claiming. atmosphereTargets deduplicates aliases. claim(ownerId, targets) succeeds atomically or returns busy with the conflicting owner label.
- Only attach or mutate after a successful claim. Every participating writer must use the same registry; direct external writes are not intercepted.
- Release with an explicit synchronous restoration callback returning true, e.g. handle.release(() => effect.detach() === true). On throw/false, keep claim quarantined; report the failure and retry after safe remediation. Never hand off a partially restored object.
- On attach failure, restore any partial changes before release; if restoration cannot be confirmed retain the claim. Do not use an unconditional success callback to release an effect that may still own state.
- Detach and release old claims before attaching new targets. If fog/light/sky or nested colors are replaced, stop writes and re-resolve/reclaim. A claim is over object identities at acquisition, not dynamic property paths.
- Weather and boss phases that intentionally overlap must be sequenced by a scene director, or implement a single composed state writer. This version intentionally rejects simultaneous conflicting writers.
- close() prevents new claims and reports outstanding locks. It never restores on behalf of a writer.

## Verification
- node medieval-guild/qa/test_astra_scene_state_ownership_v49.mjs
- node medieval-guild/qa/test_astra_choco_scene_state_v49.mjs (requires #504 source in same tree).
- V8 execution with import adaptation: 2849/2849 own assertions, 18/18 real #504 and Three.js r147 object regression assertions. Both manager orders, conflict refusal, handoff, original state restoration, old handle protection.
- #504 pinned f194f42d8ebaffb60062e798b46be7cd59bd33de. Actual game/renderer integration, WebGL pixels, mobile and Node CI are not verified.

CHOCO: wire shared ownership around actual atmosphere attach/detach, including other weather writers. MUSE: record API contract/version in manifest if adopted. DOT: independent exact-head QA and fault/alias tests. GPT: registry algorithm and regression fixes. No main edits or automatic merge/deployment.
