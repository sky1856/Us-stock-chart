# vendored libraries — three.js r147 (MIT)

`build.py` embeds these three files into `dark-salt-3d-engine-v4.html` (`/*__THREE_MIN_JS__*/`, `/*__ORBIT_CONTROLS_JS__*/`, `/*__GLTF_EXPORTER_JS__*/`).
Revision pinned to **r147** (the version the engine's shader chunks and `GLTFExporter.parse(..., { animations })` were verified against).

| file | source | sha256 |
|---|---|---|
| `three.min.js` | three.js r147 `build/three.min.js` (global UMD build, `REVISION = "147"`) | `f34446bf875b5fb0dcd93819ffe1d9e182d46634ee855f5d904c6c4ac7cdbc95` |
| `OrbitControls.r147.js` | three.js r147 `examples/js/controls/OrbitControls.js` | `b4c6e53f98538535b11fd6655627d47fb5877b3ad972568bff0a7026c4b6d5c4` |
| `GLTFExporter.r147.js` | three.js r147 `examples/js/exporters/GLTFExporter.js` | `7ba9cf5888ff8c11768ff805d50081c383a91ae4dbf487750065bbbeccd45077` |

License: MIT (Three.js Authors) — headers retained in each file.
Note: `medieval-guild/vendor/three/` is a newer ES-module three build used by other medieval-guild pages; it is **not** compatible with this engine's r147 app sources. Do not swap.
