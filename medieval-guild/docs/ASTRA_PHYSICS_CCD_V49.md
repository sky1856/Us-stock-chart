# ASTRA Physics CCD v1.0.0

Independent reference core for DarkChoco PR #375 (5374f8d85b927297ec605b3985dad714eaf9b794).
No runtime integration. Units metres, normalized t=[0,1].

## Host integration
- Capture capsule start endpoints a,b and the common translation delta for the frame. Use the same start/end time for projectile and target. For rotating/deforming capsules or curved projectile motion, use host substeps or a different solver. Do not substitute a varying axis into this API.
- sweepTranslatedCapsule(p0,p1,{a,b,delta,radius},projectileRadius) returns earliest contact or null; point is projectile center, normal points outward from target.
- sweepSphereOBB(p0,p1,{center,half,yaw},radius) uses a static yaw box; yaw matches the Three.js positive Y convention. sweepWorldBounds optionally restricts the sphere center to an inset AABB. Bounds normal points inward.
- traceProjectile({p0,p1,radius,targets,walls,bounds,pierce,ledger}) sorts actor contacts and stops at the first blocking wall/boundary or exhausted pierce. Wall wins a tie within 1e-9 normalized time. Targets carry slot,generation,a,b,delta,radius. No callback or ledger mutation occurs inside the query.
- Allocate generation on target spawn, validate current generation and record before committing damage, remove using exact generation. One ledger per projectile; clear when projectile is reused. Never reset target generations while old projectiles survive. If a damage callback changes world geometry/target motion, requery the remaining segment using interpolated target start positions and remaining translations; do not replay an invalidated snapshot.
- Host owns lifetime truncation, acceleration/gravity, fixed timestep, broadphase, collision layers/team filtering, projectile state/trail and rendering.

## Validation
Run node medieval-guild/qa/test_astra_physics_ccd_v49.mjs (Node with ESM .js support).
Executed actual source and QA in V8 with import adaptation: 3289/3289 assertions pass, including 1000 seeded capsule cases and 1000 seeded box cases, translation/relative-motion invariance, sampled-distance checks, tangency/endpoints, thin walls, wall tie and slot reuse. Sampling is not exhaustive proof.
Moving-crossing regression: projectile [-2,1,0] to [2,1,0], target capsule at z=-2 translating +4 in z, radius .25, projectile .1; t=0.4381281566461771 (43.8128% of frame).

## Limits
Reference implementation allocates arrays and uses bisection on hit intervals. No broadphase or measured real-time CPU/GPU performance. Extreme scale ratios and floating-point conditioning require additional stress tests. No actual #375 runtime wiring, Node CI, WebGL or mobile device testing in this review. Do not merge automatically; independent DOT review and CHOCO integration required.
