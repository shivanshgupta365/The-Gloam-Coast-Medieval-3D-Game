# Dreamer: Fractured Realms

A desktop-first third-person browser game and real-time graphics showcase built
with Three.js WebGPU/WebGL 2, TSL post-processing, Rapier physics, React, and
Vinext.

## The campaign

- **Dreamforge Hub** — choose a portal and track campaign restoration.
- **Verdant Pulse** — explore a procedural bioluminescent wilderness and awaken
  three life beacons.
- **Ashen Crown** — fight citadel wraiths and the Crownless Warden.
- **Neon Rift** — mount the Riftstrider hovercraft and link energy gates at
  speed.
- **Convergence** — complete the three realms to trigger the cinematic finale.

The game also includes an idle director tour, photo mode, adaptive quality
profiles, live renderer diagnostics, effect controls, realm showcase jumps,
local best-score storage, a mobile cinematic mode, and a visible runtime fault
report.

## Run locally

Node.js 22.13 or newer is required.

```bash
npm install
npm run dev
```

Open `http://localhost:3000/`.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows | Move or steer |
| Mouse | Look; strike in Ashen Crown |
| Shift | Sprint or hovercraft boost |
| E | Interact |
| F | Enter or leave hovercraft |
| J | Strike |
| Q | Rift pulse |
| P | Photo mode |
| R | Restart campaign |
| Escape | Pause |

## Validation

```bash
npm test
npm run lint
```

`npm test` creates the production build, runs campaign and adaptive-quality
tests, and verifies the server-rendered game shell and metadata.

## Content policy

The current game uses runtime-generated geometry, materials, particles, UI, and
world layouts with no third-party art assets. See
[ASSET_LICENSES.md](./ASSET_LICENSES.md) for the shipping manifest.

