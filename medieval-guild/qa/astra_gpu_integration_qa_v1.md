# GPU integration QA (isolated fixture runner)
Runs four exact ASTRA draft heads, not current game wiring. Before running, fetch PR heads locally (git fetch origin pull/582/head pull/583/head pull/584/head pull/585/head or equivalent) and ensure listed commit objects are present. Run:
```
node medieval-guild/qa/test_astra_gpu_integration_qa_v1.mjs
node medieval-guild/qa/astra_gpu_integration_qa_v1.mjs /path/to/checkout /path/to/chromium
```
The runner stages only SHA-checked source/QA/dependency blobs in temporary directories, uses per-case isolated profiles, requires explicit final body and exact check count/version, records error/timeout separately, and cleans up. It requests SwiftShader; report actual renderer separately. A missing browser or missing commit is ERROR, never PASS. This is an opt-in QA script, not CI or deployment. Run in an isolated trusted environment; Chromium no-sandbox flag is only for such a runner. Update the pinned manifest only after reviewing changed heads.
AO fixture now uses raw WebGL2 perspective and depth/normal edge reconstruction (63 expected checks); exact r169 integration remains separate. SSR full fragment and diagnostic trace are compiled and rendered into RGBA32F in the updated fixture (29 expected checks). Material fixture now includes actual fwidth and reflectance-clamp paths (218 expected checks). Neither count is an executed GPU result. All four still require r169 actual material/pass wiring and independent review. Even 4/4 fixture PASS is not a combined-render, resource-lifetime, device or release PASS.
Host gates owned by CHOCO: cap=0 preserved; composer owned-pass disposal 100 cycles including resize/error/context-loss; exact r169 compile and renderer diagnostics; material reflectance clamp and highest-octave minification; SSR candidate UV precision (tested float or encoded; no RGBA8 UV assumption); volume unfogged input/rollback and depth-aware upsampling; no target feedback; A/B same camera/scene across desktop/mobile; physical GPU and thermal evidence separate. Keep SSR/AO/volume default OFF and existing iOS path. No release approval implied.

## DOT HOLD remediation
The runner appends a random per-run marker only after the fixture has completed and the browser document URL matches the exact staged file. It accepts only the complete serialized HTML document grammar (empty head, one marked body containing plain result text); comments, scripts, duplicate bodies, wrong/missing marker and unmatched version/count fail. Git, generator and browser subprocess timeout, spawn error, signal and exit status are recorded separately. This is evidence from trusted pinned fixtures, not a sandbox or attestation of physical GPU hardware. Actual Chromium verification still required.

Volume fixture now includes six invalid-uniform and six non-square edge-aware upsample cases (125 expected checks, not executed GPU evidence). Depth-aware helper is not full game composition.

Volume exact integer source-pixel mapping and five generation-to-upsample regression dimensions added. Browser run still pending.

AO and volume both use exact integer center mapping and texelFetch; no actual browser result claimed.
