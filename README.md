# Dreamer: Fractured Realms

A desktop-first third-person browser game and real-time graphics showcase built
with Three.js WebGPU/WebGL 2, TSL post-processing, Rapier physics, React, and
Vinext.

## The campaign

- **Dreamforge Hub** — choose a portal and track campaign restoration.
- **Lucid Earth** — explore the realism flagship: layered fractal terrain,
  animated physical water, atmospheric cloud banks, shoreline mist, a
  waterfall and bridge landmark, and thousands of instanced trees, grass
  blades, stones, and ground details. Synchronize three memory beacons as an
  articulated Riftblade explorer.
- **Ashen Crown** — fight animated armored wraiths and the Crownless Warden.
- **Neon Rift** — mount the Riftstrider hovercraft and link energy gates at
  speed.
- **Convergence** — complete the three realms to trigger the cinematic finale.

The game also includes an idle director tour, photo mode, adaptive quality
profiles, live renderer diagnostics, effect controls, realm showcase jumps,
local best-score storage, a mobile cinematic mode, and a visible runtime fault
report.

The post-processing graph uses cross-backend TSL bloom, ground-truth ambient
occlusion, and an opt-in photo-mode depth-of-field pass. Ultra and High retain
the dense realism world; Performance reduces terrain detail, vegetation,
shadow resolution, AO, and material reflections.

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

`next-state/open-dreamer` was reviewed only as a conceptual reference for
generated-world presentation. Its current provisional license is
all-rights-reserved, so no code, models, assets, styling, or model weights from
that repository are included here.
