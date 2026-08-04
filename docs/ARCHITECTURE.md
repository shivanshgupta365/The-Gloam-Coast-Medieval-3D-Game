# Architecture

This document explains the shipping architecture of The Gloam Coast and the
boundaries that keep the browser demonstration and macOS application on the
same game runtime.

## System context

```mermaid
flowchart LR
  Player["Keyboard and mouse player"] --> Shell["React game shell"]
  Shell --> Engine["Imperative Three.js engine"]
  Engine --> Simulation["Fixed-step campaign simulation"]
  Engine --> World["World streamer and HLOD"]
  Engine --> Physics["Rapier collision runtime"]
  Engine --> Renderer["WebGPU or WebGL 2"]
  Simulation --> Save["Validated SavedGameV3"]
  Save --> BrowserStore["Browser localStorage"]
  Save --> Native["Tauri native bridge"]
  Native --> AtomicSave["Atomic macOS save and backup"]
  Native --> LocalExports["Screenshots, video paths and logs"]
```

The browser and desktop builds share `GameExperience`, the Three.js engine,
simulation, world data and assets. Vinext hosts the browser build. A dedicated
static Vite entry point hosts the same surface inside Tauri's WKWebView for the
macOS application.

## Runtime layers

| Layer | Responsibility | Primary files |
| --- | --- | --- |
| Product shell | Loading, menus, HUD, map, journal, guilds, inventory, merchant and accessibility-facing DOM | `app/GameExperience.tsx`, `app/globals.css` |
| Engine | Renderer lifecycle, render loop, input, camera, visual interpolation, post-processing, physics wiring and snapshots | `game/engine.ts` |
| Simulation | Authoritative campaign, combat, actors, vehicles, quests, guilds, vendors and deterministic updates | `game/simulation.ts` |
| Movement | Local `-Z` facing, acceleration, gravity, steps, slopes, coyote time and buffered jump | `game/character-motor.ts` |
| World | Terrain, roads, settlements, dungeons, authored landmarks, HLOD, collision proxies, weather and cell ownership | `game/gloam-world.ts` |
| Streaming | Active/retained cell decisions and stable streaming signatures | `game/world-streamer.ts` |
| Content | Nine settlements, lakes, roads, actors, animals, quests, guilds, inventory and vendors | `game/world-data.ts` |
| Persistence | Strict parsing, V2 migration, V3 validation and storage isolation | `game/save.ts` |
| Desktop boundary | Static SPA, safe browser fallback and narrow Tauri commands | `desktop/`, `src-tauri/` |
| Asset pipeline | Reproducible project-authored Blender generation and shipping manifest | `tools/build_gloam_assets.py`, `ASSET_LICENSES.md` |

## Frame and simulation flow

Rendering is variable-rate while gameplay uses a fixed 60 Hz accumulator.
This prevents frame-rate variation from changing combat, stamina, movement or
quest state.

```mermaid
sequenceDiagram
  participant Browser as Browser or WKWebView
  participant Engine as GloamCoastEngine
  participant Sim as GameSimulation
  participant Motor as CharacterMotor
  participant World as GloamWorldRuntime
  participant GPU as WebGPU/WebGL 2

  Browser->>Engine: requestAnimationFrame timestamp
  Engine->>Engine: collect frame-time sample
  loop fixed 1/60 second steps
    Engine->>Motor: movement intent
    Motor->>World: nearby collision resolution
    Motor-->>Engine: resolved pose and grounded state
    Engine->>Sim: apply step and update campaign
  end
  Engine->>World: stream/update using interpolated player pose
  World-->>Engine: active cells only when signature changes
  Engine->>GPU: render interpolated scene and post-processing
  Engine-->>Browser: small HUD/performance snapshot
```

React does not own scene objects and never rebuilds the Three.js world. It
receives serializable snapshots for visible UI. This protects the render loop
from React reconciliation and makes the same game surface portable to Tauri.

## Seamless-world strategy

The coordinate space is approximately 2.4 by 1.8 kilometres and is divided
into 96 metre cells.

- A low-resolution terrain mesh and four-draw-call landmark HLOD remain under
  detailed cells so travel never reveals an empty horizon.
- The active cell and quality-dependent neighbouring rings are retained.
- Destination centre cells warm synchronously; the remaining ring is prepared
  one cell per frame.
- Detailed cells own their geometry, vegetation, collision boxes and camera
  proxies. Shared geometry and materials are reference-counted.
- HLOD settlement silhouettes are hidden only when the player reaches loaded
  close-range detail.
- Collision and obstruction queries use the current cell and neighbours rather
  than scanning the entire kingdom.
- Active-cell state is emitted only when the streaming signature changes.

Same-region fast travel never reconstructs Rapier. The existing kinematic body
is teleported after the destination is warmed. A physics world rebuild occurs
only when the collision topology changes between overworld and dungeon region.

## Rendering and quality

The renderer prefers WebGPU and recreates with WebGL 2 when unavailable or
after a recoverable failure. Renderer lifecycle is explicit:
`initializing`, `ready`, `lost`, `recovering`, `destroyed`.

Adaptive quality controls render scale, cell radius, shadows, particles,
reflections, ambient depth and post-processing. Shadow maps follow the player,
limit nearby casters and refresh at a preset-specific cadence. TSL effects are
enabled selectively so both rendering backends share the same visual model.

## Physics and combat

The authoritative visible forward vector is local `-Z`. Heading conversion is
`atan2(-dx, -dz)`, and tests verify a dot product of at least `0.98` for all
eight movement directions.

Rapier resolves the character capsule against the terrain heightfield and
nearby cell collision. Combat remains simulation-owned:

- light and heavy attacks have independent stamina, wind-up and recovery;
- the player commits camera-relative facing before the attack window;
- weapon arcs check range, facing and line of sight;
- blocking, grounded dodge invulnerability, stagger and hit reactions are
  state transitions rather than visual-only effects;
- mounted or helmed attacks dismount the player before on-foot combat.

## Persistence

`SavedGameV3` stores only validated campaign data: location, checkpoint,
quests, progression, inventory, guild state, vendor stock, discoveries,
vehicles and preferences. Renderer objects and HTML never enter the save.

The browser writes validated JSON to local storage. The desktop build mirrors
each successful write through a narrow Tauri command. Rust validates slot
names, JSON and payload size, writes a temporary file, flushes it, keeps a
backup and atomically renames it into place. At boot, the newest valid native
or browser save wins.

## Desktop security boundary

The desktop wrapper has no general filesystem, shell, process or network
plugin. Its exposed commands are limited to:

- read or atomically write a bounded save slot;
- return project-owned screenshot/video export directories;
- toggle fullscreen;
- return and append to a bounded, rotating diagnostic log.

Production devtools are disabled. The CSP blocks remote content, framing,
objects and forms while allowing only the WASM, blob and IPC directives needed
by the local renderer.

## Failure recovery

- Invalid saves are discarded without evaluating or rendering their content.
- Streaming keeps HLOD visible if a detailed cell cannot activate.
- WebGL context restoration and WebGPU fallback recreate rendering while the
  simulation snapshot remains authoritative.
- Page hiding suspends animation and clears stale deltas before resuming.
- Runtime failures use stable `GLOAM-*` codes and preserve actionable overlays.
- The unsigned QA package is deliberately separate from the future signed and
  notarized release pipeline.

## Verification boundaries

`npm test` builds both frontends and exercises unit, rendered-source and
desktop-package suites. Rust tests protect native slot validation. Packaging
scripts mount the DMG, verify metadata and architecture, record trust state and
write a SHA-256 manifest. See `docs/RELEASE_RECOVERY.md` for restoration and
distribution instructions.
