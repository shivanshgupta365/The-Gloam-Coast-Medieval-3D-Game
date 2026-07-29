# Asset and license manifest

Dreamer: The Gloam Coast ships only project-authored visual assets and
permissively licensed runtime libraries. No third-party art, models, audio,
fonts, model weights, or site styling are included.

## Original shipping assets

The following landmark meshes were authored specifically for this project with
the reproducible Blender source script at `tools/build_gloam_assets.py`, then
optimized with glTF Transform 4.2.1 and Meshopt compression. Author:
DreamerDevelopments. License: project-owned. Source URL: not applicable.
Created and verified: 2026-07-29.

| Shipping path | SHA-256 | Modification |
| --- | --- | --- |
| `game/assets/gloam/vesperhold-cathedral.glb` | `9688af5e66a88d7fef13f5a5cada316413fd834b6ec3f79c57f5ce14e7215e1c` | Blender Z-up source corrected, glTF Y-up, modular stone, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/blackthorn-keep.glb` | `bf123f17d696646a2a64a09fce6ff981e653d5955f10e3b8d47eb0115b625d07` | Blender Z-up source corrected, fortress modules, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/port-landmarks.glb` | `e2b6ba5b5623936a3bd343ae1bc5786732d678905e8ea5c7bc521e520d5ec879` | Blender Z-up source corrected, lighthouse/crane/chain kit, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/dungeon-arch.glb` | `250e0a2123964c2faea9bfe0091c87380558b46e348b819adfb548a0a19f0a12` | Blender Z-up source corrected, crypt entrance kit, Meshopt; Vite emits a content-hashed shipping URL |

The knight, articulated enemies, 24 named resident silhouettes, animals,
horses, sailboats, terrain cells, roads, vegetation, weather, water, dungeon
chambers and UI are generated from original project source at runtime. They use
shared PBR materials, collision proxies, procedural LOD budgets and instancing.

The two original raster materials below were generated for this project on
2026-07-29. The Gloam Coast reuses them as terrain color/detail and
renderer-neutral PBR bump input:

- `public/textures/lucid-earth-ground.jpg`
- `public/textures/lucid-earth-bark.jpg`

The following seamless surface studies were generated specifically for this
project with OpenAI Image Generation, converted to JPEG, and wired into the
procedural building, roof and road materials. Author: DreamerDevelopments with
OpenAI Image Generation. License: project-owned generated output. Source URL:
not applicable. Generated and verified: 2026-07-29.

| Shipping path | SHA-256 | Modification |
| --- | --- | --- |
| `public/textures/gloam/limestone-ashlar.jpg` | `6f9ab22313e1ed260c50e60821f407f8b3b42aff8b9853a66ac3e3d7661ac786` | Seamless weathered limestone study, JPEG conversion |
| `public/textures/gloam/wet-slate.jpg` | `f83fa2080412c9e00508ea2e8c7f108879fb2e9c3021f253224f2ed899af17ba` | Seamless rain-darkened slate study, JPEG conversion |
| `public/textures/gloam/king-road.jpg` | `0f58b83e9b6f0beaeadfa7d5c5e03b592ba24899581756b067230312739a2361` | Seamless muddy cobbled road study, JPEG conversion |

## Runtime libraries

- Three.js — MIT
- Rapier JavaScript — Apache-2.0
- React, Next.js, Vinext, Vite, Cloudflare tooling and transitive build
  dependencies — see `package-lock.json` for exact versions and package
  license metadata.

## Restricted references

- `next-state/open-dreamer` — inspected on 2026-07-29. Its current license
  states “All rights reserved” and grants no permission to use, copy, modify,
  publish, or distribute its software. Dreamer: The Gloam Coast contains no
  code, assets, model weights, site styling, or derivative files from that
  repository. Its broad world-generation concept did not supply
  implementation material.
