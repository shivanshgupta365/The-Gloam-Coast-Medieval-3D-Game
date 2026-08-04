# The Gloam Coast

A desktop-first third-person browser adventure set in one streamed,
dark-gothic medieval kingdom. It is built with Three.js WebGPU/WebGL 2, TSL
post-processing, Rapier physics, React and Vinext.

> **Release state:** validated vertical slice and unsigned Apple Silicon QA
> package. The public commercial 1.0 still requires final content, Developer ID
> signing and Apple notarization.

## Download the macOS QA build

Repository members can download the archived Apple Silicon DMG from the
[private `v1.0.0-local-qa` release](https://github.com/shivanshgupta365/The-Gloam-Coast/releases/tag/v1.0.0-local-qa).
It targets macOS 14 or later and is explicitly unsigned, so it is intended for
private testing and recovery rather than public sale.

## The connected kingdom

- **Vesperhold** — fortified cathedral city and starting district.
- **Dunmere** — plague-stricken river market.
- **Blackthorn** — cliff fortress and final city.
- **Greyhaven** — fishing and salt-trade port.
- **Saint Orla's Reach** — royal naval quarantine port.
- **Saint Varra's Ossuary**, **The Drowned Abbey** and **Blackthorn's Plague
  Vault** — persistent streamed interiors.
- **Bellcross**, **Fenwatch**, **Rowanstead** and **Saltmere** — farming,
  marsh, forest and lakeside villages connected to the main investigation.

The ten-chapter investigation links all nine settlements and three dungeons
across the King's Road, Salt Road, Fen Causeway and forest trails. The world contains 48 named
residents, distance-culled ambient life, horses, deer, wolves, dogs, chickens,
gulls and rats. The fixed wandering knight can travel on foot, freely ride
Ember and helm coastal sailboats. Combat is on foot and uses directional,
animation-timed weapon arcs, blocking, dodge invulnerability, stagger and
three enemy roles culminating in the Hollow Prior.

## Runtime systems

- 2.4 × 1.8 km coordinate space divided into 96 m streamed cells.
- Active cell plus neighboring rings with deterministic terrain recovery.
- Rapier kinematic character controller with a heightfield, step handling,
  slope limits, gravity, jump buffering and coyote time.
- Third-person obstruction camera, photo mode and deterministic 120-second live world tour.
- WebGPU-first renderer with automatic WebGL 2 fallback.
- TSL bloom, GTAO and photo depth of field.
- Adaptive render scale, stream radius, shadows, population and effects.
- Versioned, validated device-local `SavedGameV3` with V2 migration and a
  native atomic backup when running in the macOS application.
- Renderer lifecycle recovery and actionable runtime fault codes.
- Original Meshopt-compressed Blender landmark pack.

## Documentation

- [System architecture](./docs/ARCHITECTURE.md)
- [Product and campaign context](./docs/PROJECT_CONTEXT.md)
- [Engineering decisions and tradeoffs](./docs/DESIGN_DECISIONS.md)
- [Creative direction](./docs/CREATIVE_DIRECTION.md)
- [Repository map](./docs/REPOSITORY_MAP.md)
- [Validation snapshot](./docs/QUALITY_REPORT.md)
- [Release and disaster recovery](./docs/RELEASE_RECOVERY.md)

## Run locally

Node.js 22.13 or newer is required.

```bash
npm install
npm run dev
```

Open the free port printed by Vinext (normally `http://localhost:3000/`).

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move, steer or helm |
| Mouse | Look; left click strike; right click block |
| Shift | Sprint, gallop or raise sail |
| Space | Jump |
| Control | Dodge |
| E | Interact or speak |
| F | Mount, dismount or leave helm |
| J | Sword strike |
| K | Heavy sword strike |
| P | Photo mode |
| R | Start a new campaign |
| Escape | Pause |

## Validation

```bash
npm run lint
npx tsc --noEmit
npm test
npm audit --omit=dev
```

The tests cover eight-direction character facing, world graph validity, quest
idempotency, save validation, streaming decisions, traversal rules, character
motor behavior, asset ownership and server-rendered metadata.

See [ASSET_LICENSES.md](./ASSET_LICENSES.md) for the exact shipping manifest.
No source, weights, assets or styling from `next-state/open-dreamer` are
included because that repository's current license grants no reuse permission.

## macOS desktop package

The paid desktop lane uses Tauri 2 as a small WKWebView host around a dedicated
Vite SPA. It reuses the same `GameExperience` and local game assets without
running Vinext, Next.js or any backend inside the application. The wrapper is
configured as **The Gloam Coast 1.0.0**, bundle identifier
`com.shivanshgupta365.gloamcoast`, for Apple Silicon and macOS 14 or newer.

```bash
# Static desktop renderer and packaging/security tests
npm run test:desktop

# Tauri development window
npm run desktop:dev

# Local arm64 .app build
npm run desktop:build

# Explicitly unsigned local QA DMG, mounted verification and SHA-256 manifest
npm run desktop:package:unsigned

# Check Developer ID, notarytool credentials and production audit readiness
npm run desktop:release:ready
```

Local QA artifacts are written under `artifacts/macos/` and deliberately use
`local-unsigned` in the filename. They are not commercial distribution builds.
The readiness command must pass before a release candidate is created. A real
outside-the-App-Store release additionally requires a Developer ID Application
identity, hardened runtime signing, Apple notarization, a stapled ticket and a
successful Gatekeeper assessment. Verify a candidate with:

```bash
REQUIRE_NOTARIZED=1 npm run desktop:verify:dmg -- /absolute/path/to/release.dmg
```

The native bridge exposes only bounded, validated commands for atomic save
writes/backups, export directories, fullscreen state and local diagnostics.
No filesystem, shell, process or network plugin is enabled.

Commercial release documents are in [CREDITS.md](./CREDITS.md),
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md), [EULA.md](./EULA.md),
[PRIVACY.md](./PRIVACY.md), [CHANGELOG.md](./CHANGELOG.md) and
[SUPPORT.md](./SUPPORT.md).
