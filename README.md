<p align="center">
  <img src="./docs/showcase/gloam-coast-readme-banner.svg" alt="The Gloam Coast — where bells end, the tide remembers" width="100%" />
</p>

<h1 align="center">THE GLOAM COAST</h1>

<h3 align="center">A dark medieval kingdom. One uninterrupted journey.</h3>

<p align="center">
  A connected dark-medieval adventure across cathedral cities, plague markets,<br />
  storm ports, forgotten roads and drowned sanctuaries.
</p>

<p align="center">
  <a href="https://github.com/shivanshgupta365/The-Gloam-Coast-Medieval-3D-Game/releases/tag/v1.0.0-local-qa"><img src="https://img.shields.io/badge/macOS-14%2B-11161d?style=for-the-badge&amp;logo=apple&amp;logoColor=white" alt="macOS 14 or newer" /></a>
  <a href="https://github.com/shivanshgupta365/The-Gloam-Coast-Medieval-3D-Game/releases/tag/v1.0.0-local-qa"><img src="https://img.shields.io/badge/Apple_Silicon-arm64-b99355?style=for-the-badge" alt="Apple Silicon arm64" /></a>
  <a href="./docs/ARCHITECTURE.md"><img src="https://img.shields.io/badge/Three.js-WebGPU_%2F_WebGL_2-05080b?style=for-the-badge&amp;logo=threedotjs&amp;logoColor=white" alt="Three.js WebGPU and WebGL 2" /></a>
  <a href="./src-tauri"><img src="https://img.shields.io/badge/Tauri-2-477b87?style=for-the-badge&amp;logo=tauri&amp;logoColor=white" alt="Tauri 2" /></a>
  <a href="./docs/QUALITY_REPORT.md"><img src="https://img.shields.io/badge/Automated_checks-61_passing-657a52?style=for-the-badge" alt="61 automated checks passing" /></a>
</p>

<p align="center">
  <strong><a href="https://github.com/shivanshgupta365/The-Gloam-Coast-Medieval-3D-Game/releases/tag/v1.0.0-local-qa">Download the private macOS QA build</a></strong>
  &nbsp;·&nbsp; <a href="./docs/ARCHITECTURE.md">Explore the architecture</a>
  &nbsp;·&nbsp; <a href="./docs/CREATIVE_DIRECTION.md">Read the creative direction</a>
</p>

> **Current release:** a validated connected-world vertical slice with an
> unsigned Apple Silicon QA package. Commercial 1.0 remains gated on final
> content, Developer ID signing, Apple notarization and the release checks
> documented in this repository.

## Five views from the playable world

<p align="center">
  <img src="./output/playwright/gloam-menu.png" alt="The Gloam Coast opening screen over the playable Vesperhold district" width="100%" />
</p>
<p align="center"><sub><strong>01 · OPENING EXPERIENCE</strong> — enter the real-time world or launch the deterministic 120-second tour.</sub></p>

<table>
  <tr>
    <td width="50%"><img src="./output/playwright/gloam-vesperhold-gameplay.png" alt="The wandering knight entering Vesperhold" /></td>
    <td width="50%"><img src="./output/playwright/gloam-bellcross-validated.png" alt="The knight exploring Bellcross village" /></td>
  </tr>
  <tr>
    <td align="center"><strong>02 · VESPERHOLD</strong><br /><sub>Cathedral streets, markets and the first investigation.</sub></td>
    <td align="center"><strong>03 · BELLCROSS</strong><br /><sub>A living farming village along the King's Road.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="./output/playwright/gloam-guilds.png" alt="Lantern Company and Salt Ledger guild interface" /></td>
    <td width="50%"><img src="./output/playwright/gloam-final-map.png" alt="Parchment map of the connected Gloam Coast kingdom" /></td>
  </tr>
  <tr>
    <td align="center"><strong>04 · GUILD LIFE</strong><br /><sub>Investigation contracts, merchant work, ranks and reputation.</sub></td>
    <td align="center"><strong>05 · THE KINGDOM ATLAS</strong><br /><sub>Nine settlements, three dungeons, ports, lakes and roads.</sub></td>
  </tr>
</table>

<p align="center"><sub>Every product image above is captured from the current playable build—no concept-art substitution.</sub></p>

## The game at a glance

| Explore | Investigate | Travel | Survive |
| --- | --- | --- | --- |
| Three cities, two ports, four villages and three streamed dungeons | A ten-chapter historical-horror mystery with two progression guilds | Walk the King's Road, ride Ember and helm coastal sailboats | Directional sword combat, blocking, dodge timing, stagger and hostile encounters |

You play a fixed wandering knight following a trail from Vesperhold's bells to
the Hollow Prior. Along the way, 48 named residents and distance-culled ambient
life populate plague districts, farms, markets, guild halls and shorelines.
Horses, deer, wolves, dogs, chickens, gulls and rats use distinct ambient
behavior profiles while weather, lanterns and coastal fog reshape the journey.

### The connected kingdom

- **Vesperhold** — fortified cathedral city and starting district.
- **Dunmere** — plague-stricken river market.
- **Blackthorn** — vertical cliff fortress and final city.
- **Greyhaven** — fishing and salt-trade port.
- **Saint Orla's Reach** — royal naval quarantine port.
- **Bellcross, Fenwatch, Rowanstead and Saltmere** — farming, marsh, forest
  and lakeside villages.
- **Saint Varra's Ossuary, The Drowned Abbey and Blackthorn's Plague Vault** —
  persistent streamed interiors.

## Built as a game runtime, not a scene viewer

```mermaid
flowchart LR
    A["Keyboard + mouse"] --> B["Fixed-step simulation"]
    B --> C["Rapier character and collision"]
    B --> D["Quest, actors and vehicles"]
    D --> E["96 m world-cell streamer"]
    C --> F["Three.js WebGPU / WebGL 2"]
    E --> F
    F --> G["TSL post-processing + low-chrome HUD"]
    B --> H["Validated SavedGameV3"]
```

- 2.4 × 1.8 km coordinate space divided into 96 m streamed cells.
- Permanent terrain HLOD beneath incrementally activated detailed cells.
- Rapier kinematic motor with slopes, steps, gravity, jump buffering and
  coyote time.
- Third-person obstruction camera, photo mode and deterministic live tour.
- WebGPU-first rendering with automatic WebGL 2 fallback.
- TSL bloom, GTAO, depth of field, adaptive render scale and quality-aware
  population.
- Device-local `SavedGameV3`, safe V2 migration and native atomic backups.
- Original Meshopt-compressed Blender landmark pack and shared asset registry.

## Download for macOS

Repository members can download
[`The-Gloam-Coast-1.0.0-aarch64-local-unsigned.dmg`](https://github.com/shivanshgupta365/The-Gloam-Coast-Medieval-3D-Game/releases/tag/v1.0.0-local-qa)
from the private `v1.0.0-local-qa` release.

| Requirement | Value |
| --- | --- |
| Processor | Apple Silicon (`arm64`) |
| Operating system | macOS 14 or newer |
| Package | Tauri 2 DMG, approximately 8.3 MB |
| SHA-256 | `aaef3affcc8364bc93dd99e1c738dc9ae062f34b7c885cc52794590e09adb732` |
| Trust status | Unsigned and unnotarized private QA build |

This archive is intended for private testing and disaster recovery, not public
sale. A trusted outside-the-App-Store build requires a Developer ID Application
identity, hardened-runtime signing, Apple notarization, a stapled ticket and a
successful Gatekeeper assessment. See the [release notes](./docs/releases/v1.0.0-local-qa.md)
and [recovery guide](./docs/RELEASE_RECOVERY.md).

## Run locally

Node.js 22.13 or newer is required.

```bash
npm install
npm run dev
```

Open the free port printed by Vinext, normally `http://localhost:3000/`.

### Controls

| Input | Action | Input | Action |
| --- | --- | --- | --- |
| WASD / arrows | Move, steer or helm | Mouse | Look |
| Left click / J | Light strike | Right click | Block |
| K | Heavy strike | Control | Dodge |
| Shift | Sprint, gallop or raise sail | Space | Jump |
| E | Interact or speak | F | Mount, dismount or leave helm |
| P | Photo mode | Escape | Pause |

## Validation snapshot

| Gate | Result |
| --- | --- |
| Game/runtime unit tests | 47 passed |
| Render and metadata tests | 8 passed |
| Desktop packaging/security tests | 5 passed |
| Rust native-bridge tests | 1 passed |
| TypeScript and ESLint | Passed |
| Production dependency audit | Zero vulnerabilities |

The sampled browser scene settled near 55–60 FPS, 18.7 ms P95 frame time,
347 draw calls and 61,000 visible triangles on the development Mac. These
figures describe the sampled vertical slice, not a complete hardware matrix.
Full evidence and remaining gates are recorded in the
[validation snapshot](./docs/QUALITY_REPORT.md).

```bash
npm run lint
npx tsc --noEmit
npm test
npm audit --omit=dev
cargo test --manifest-path src-tauri/Cargo.toml
```

## Project documentation

| Document | Purpose |
| --- | --- |
| [Architecture](./docs/ARCHITECTURE.md) | Runtime boundaries, streaming, physics, rendering and persistence |
| [Project context](./docs/PROJECT_CONTEXT.md) | Product promise, campaign scope and non-goals |
| [Design decisions](./docs/DESIGN_DECISIONS.md) | Engineering rationale, tradeoffs and rejected alternatives |
| [Creative direction](./docs/CREATIVE_DIRECTION.md) | Themes, settlements, guild culture, UI and cinematic language |
| [Repository map](./docs/REPOSITORY_MAP.md) | Where every major subsystem lives |
| [Validation snapshot](./docs/QUALITY_REPORT.md) | Test evidence, performance sample and open release gates |
| [Release recovery](./docs/RELEASE_RECOVERY.md) | Rebuild, download, checksum and signing recovery procedures |

## Desktop development

```bash
# Build the static desktop renderer and run packaging checks
npm run test:desktop

# Open the Tauri development application
npm run desktop:dev

# Build the local Apple Silicon application
npm run desktop:build

# Create and verify an explicitly unsigned QA DMG
npm run desktop:package:unsigned

# Inspect signing, notarization and audit readiness
npm run desktop:release:ready
```

The native bridge is intentionally narrow: validated atomic saves and backups,
export directories, fullscreen state and local diagnostics. It enables no
filesystem, shell, process or network plugin.

## Source and licensing boundary

See [ASSET_LICENSES.md](./ASSET_LICENSES.md) for the shipping asset manifest and
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for dependency notices. The
project is proprietary; [LICENSE.md](./LICENSE.md), [EULA.md](./EULA.md),
[PRIVACY.md](./PRIVACY.md), [CREDITS.md](./CREDITS.md), [CHANGELOG.md](./CHANGELOG.md)
and [SUPPORT.md](./SUPPORT.md) document the current release terms.

No source, weights, assets, naming, UI or structure from
`next-state/open-dreamer` are included because that repository's current
license grants no reuse permission. Only independently installed permissively
licensed dependencies and their public APIs are used.

---

<p align="center">
  <strong>The Gloam Coast</strong><br />
  <sub>Built as one continuous journey, from the first bell to the last tide.</sub>
</p>
