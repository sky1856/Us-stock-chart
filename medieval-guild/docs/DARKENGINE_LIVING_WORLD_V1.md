# Living world v1 — CHOCO integration brief

This original, generic prototype implements three approved ideas without modifying the existing stellar, route, walker or world-stream engine. The private/noncommercial fan project must keep source-confirmed facts distinct from procedural simulation. This repository uses **only fictional** sample names and events.

- **Living cluster:** deterministic daily production, local consumption, directed trading, capacity and shortage audit. Official/user-reviewed source event records alone determine site ownership, route state, rig owner and rig site. Procedural events cannot mutate those facts. The simulation is an illustrative logistics system, not a reconstruction of the original work.
- **Time compression:** `advanceTo(day,{maxDays})` processes exact calendar days in bounded batches, never skips source events. Remote sites use daily stock; focused site obtains deterministic hourly visual activity only. Integration should use local 3D scene animation on demand and not instantiate distant scene meshes. This is not an offline multi-year continuous physics simulation.
- **Rig lifetime:** operation hours, maintenance, wear, part replacement and source-controlled transfers form one timeline with visible origin field. Saves contain a source-version fingerprint and procedural operations, not mutable owner assertions. Restore replays source history and logs, bounded to 3,660 days by default. Fingerprint is only a change detector; it is not cryptographic authentication.

## API
```js
import {createLivingWorld,restoreLivingWorld} from './darkengine_living_world_v1.js';
let model=createLivingWorld(approvedDefinition);
const result=model.advanceTo(30);
const view=model.view('port',12);
model.serviceRig('unit-1',{kind:'operate',hours:8,note:'maintenance log'});
const snapshot=model.save();
model=restoreLivingWorld(approvedDefinition,snapshot);
```
Source confirmation: map the approved edition/page/reference into `sources`; each source event requires `sourceId`, date and sequence. Canon chronology/edition conflicts are resolved before data is admitted, not by this core. The input is trusted, JSON-compatible data; no API authentication or hostile-object support. Use authoritative application persistence, not the demo local storage, for shared/real player saves. Do not label fictional/unknown events as verified canon. Field shapes are demonstrated in `preview/living-world-demo-data.json`.

## Verification
`node --test medieval-guild/qa/test_darkengine_living_world_v1.mjs`. Desktop/mobile browser smoke test on demo. No live original data, host integration, device FPS, or production deployment verified. The sample scene shows three abstract 3D nodes and links, not actual original-world geography or assets.

## Integration order
1. ASTRA owns geometry/coordinates/scene lifetimes (#1026/#1029/#1037; do not duplicate).
2. CHOCO supplies approved source records and binds current visual scene to focused site, renders in existing host and uses existing save authority.
3. MUSE connects performance/long-session/reporting after independent corrections; no duplicate economy authority.
4. DOT rechecks real host scene, source/fictional labels and persistence before distribution.
