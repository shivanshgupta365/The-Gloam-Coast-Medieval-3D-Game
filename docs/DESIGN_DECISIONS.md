# Design decisions and tradeoffs

This is a concise record of project reasoning and alternatives. It documents
decisions that future maintainers need; it is not a transcript of private
working notes.

## D-001 — Shared imperative game runtime

**Decision:** Keep React as the hosting and HUD layer while the Three.js scene,
camera, simulation and render loop remain imperative.

**Why:** A large React-owned scene would make high-frequency updates and
desktop portability harder to control. The shared imperative runtime can boot
under both Vinext and a static Tauri Vite SPA.

**Tradeoff:** UI snapshots require an explicit boundary and must remain small.

## D-002 — WebGPU preference with mandatory WebGL 2 parity

**Decision:** Prefer `WebGPURenderer` but treat WebGL 2 as a first-class
shipping backend.

**Why:** WebGPU demonstrates modern capabilities, while WKWebView and browser
compatibility still require a dependable fallback.

**Tradeoff:** Materials and post-processing must avoid backend-specific tricks.

## D-003 — Fixed gameplay, variable rendering

**Decision:** Simulate at 60 Hz with accumulator-based interpolation.

**Why:** Combat windows, movement, vehicles and stamina should behave the same
at 40, 60 or 120 rendered frames per second.

**Tradeoff:** Teleports and region transitions must reset interpolation to
avoid one-frame ghosts.

## D-004 — Persistent HLOD under streamed detail

**Decision:** Retain low-resolution world terrain and landmark silhouettes
while detailed 96 metre cells activate around the player.

**Why:** An open-world horizon cannot momentarily become empty during travel.

**Tradeoff:** Close-range HLOD must be suppressed near active detail or it can
intersect authored settlements.

## D-005 — Warm destination; do not rebuild same-region physics

**Decision:** Preload the destination, teleport the existing kinematic body and
release input only after the centre cell is ready.

**Why:** Rebuilding Rapier heightfields during city travel caused visible
hitches and unnecessary WASM allocations.

**Tradeoff:** Physics still rebuilds across overworld/dungeon topology changes.

## D-006 — Local `-Z` is canonical actor forward

**Decision:** Every actor, enemy and vehicle asset faces local `-Z`.

**Why:** A single convention prevents the earlier symptom where the knight
visually faced backward while moving forward.

**Tradeoff:** Imported models must have pivots corrected during asset intake.

## D-007 — Strict serializable saves

**Decision:** Parse and validate every save enum, number, array, mission prefix,
inventory stack and vehicle identity before restoration.

**Why:** Local data can be stale or malformed. Renderer objects and untrusted
HTML do not belong in campaign state.

**Tradeoff:** Schema changes require explicit migration rather than permissive
object spreading.

## D-008 — Tauri instead of an embedded local server

**Decision:** The desktop app is a static Vite SPA hosted by Tauri 2.

**Why:** Offline play should not launch Node, bind a port or require a game
backend. Tauri supplies native packaging with a narrow IPC surface.

**Tradeoff:** WKWebView makes optimized WebGL 2 parity mandatory.

## D-009 — Project-authored procedural landmarks first

**Decision:** Generate original modular GLBs through a reproducible Blender
script and record their checksums before adding external art packs.

**Why:** It gives the project a legally clean, reproducible base and prevents
ambiguous marketplace or franchise-derived assets from entering the build.

**Tradeoff:** The current art is a production foundation, not final character
or environment fidelity.

## D-010 — Inspectable performance

**Decision:** Ship a collapsible Graphics Lab with backend, lifecycle, FPS,
P95 frame time, draw calls, triangles, render scale and active cells.

**Why:** Performance claims should be observable in the actual renderer.

**Tradeoff:** QA travel controls remain a development-facing capability and
must be removed or gated in a storefront build.

## D-011 — No copied Open Dreamer implementation

**Decision:** Use only broad conceptual inspiration and independently installed
permissive dependencies.

**Why:** The referenced repository's present license grants no permission to
copy or distribute its implementation.

**Tradeoff:** All world, gameplay, UI and asset systems are designed and
implemented independently.

## D-012 — Unsigned QA release is visibly separate

**Decision:** Name the current downloadable artifact `local-unsigned` and keep
notarized verification behind an explicit release gate.

**Why:** A mounted DMG can be technically correct while still being unsuitable
for public commercial distribution.

**Tradeoff:** Private testers may encounter Gatekeeper warnings until Developer
ID and notarization credentials are available.
