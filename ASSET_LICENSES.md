# Asset and license manifest

The Gloam Coast ships only project-authored visual assets and
permissively licensed runtime libraries. No third-party art, models, audio,
fonts, model weights, or site styling are included.

## Original shipping assets

The following landmark meshes were authored specifically for this project with
the reproducible Blender source script at `tools/build_gloam_assets.py`, then
optimized with glTF Transform 4.2.1 and Meshopt compression. Author:
The Gloam Coast project. License: project-owned. Source URL: not applicable.
Created and verified: 2026-07-29.

| Shipping path | SHA-256 | Modification |
| --- | --- | --- |
| `game/assets/gloam/vesperhold-cathedral.glb` | `10635dd6adce7d3f02487affd174a354d1691439ef4744851f885af2249d1aca` | Blender Z-up source corrected, glTF Y-up, modular stone, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/blackthorn-keep.glb` | `27b1e230a41077c590660a427c44e7200004319efb97f291d1b34167982414c8` | Blender Z-up source corrected, fortress modules, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/port-landmarks.glb` | `3cd7fc5d932996dbae42fb28f41c325d82c3de88136fc8a79faa892b726c152e` | Blender Z-up source corrected, lighthouse/crane/chain kit, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/dungeon-arch.glb` | `1426b40fe63fdc6941d99bb8a7924a7d212ed545f72171786f08fe23d35be8cc` | Blender Z-up source corrected, crypt entrance kit, Meshopt; Vite emits a content-hashed shipping URL |
| `game/assets/gloam/village-kit.glb` | `37e5c7c2564e9319c6477a431aa5488dd79a4116eb7a42f331e46a9d26bd32a8` | Three-house village cluster, covered well and noticeboard, Meshopt |
| `game/assets/gloam/guild-hall.glb` | `463615c8b614b18b07d1178fb631bfed69e07fc9d77e83c85b0944c1fcd6dea8` | Lantern Company hall with banners, crest and entry canopy, Meshopt |
| `game/assets/gloam/market-square.glb` | `28a699d84646f12315a9f9aca1c299572a74f939f7ca104e08ffe68b7da9b6d6` | Market fountain, five stalls and street dressing, Meshopt |
| `game/assets/gloam/lake-landmarks.glb` | `2fa5b595c8fe85f4bc15a9bc22a67b239754a9d4166495274bac3b7aea52c213` | Stone bridge, watermill and authored interaction pivots, Meshopt |
| `game/assets/gloam/guild-interior.glb` | `b25aa5d2e077f3e8efd9aa049a420fae5dd07f95d223003d172b5526707c6f13` | Guild-room shell, quest board, counter, benches and lanterns, Meshopt |

The knight, articulated enemies, named resident silhouettes, animals,
horses, sailboats, terrain cells, roads, vegetation, weather, water, dungeon
chambers and UI are generated from original project source at runtime. They use
shared PBR materials, collision proxies, procedural LOD budgets and instancing.

The two original raster materials below were generated for this project with
OpenAI Image Generation on 2026-07-29. Author: The Gloam Coast project.
License: project-owned generated output. Source URL: not applicable.

| Shipping path | SHA-256 | Modification |
| --- | --- | --- |
| `public/textures/lucid-earth-ground.jpg` | `abd7d116cb54b4238c2968f76a4a29165287a17b720f2007edaf7df043f10b5f` | JPEG conversion; reused as terrain color and detail |
| `public/textures/lucid-earth-bark.jpg` | `325d6cfefd846bb844e70870c7058be5b4703cf385db76d7175af35135084a68` | JPEG conversion; reused as renderer-neutral PBR bump input |

The project-authored `public/favicon.svg` coast-and-longsword crest has SHA-256
`835bcd652106237dab41f3f5ef6555b0b0a645fb734efbcd9002bfc642bc56bb`.
Author: The Gloam Coast project. License: project-owned. Source URL: not
applicable. Created 2026-07-30.

The runtime-faithful `public/og.png` social image was captured from the
validated WebGL 2 build on 2026-07-30 and converted losslessly to PNG. SHA-256:
`86236d3d0c2d2b515edb23024a6b0dd1437ed88776cb245ebb96b0454dbca91b`.
Author: The Gloam Coast project. License: project-owned. Source URL: not
applicable.

The following seamless surface studies were generated specifically for this
project with OpenAI Image Generation, converted to JPEG, and wired into the
procedural building, roof and road materials. Author: The Gloam Coast project with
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
  publish, or distribute its software. The Gloam Coast contains no
  code, assets, model weights, site styling, or derivative files from that
  repository. Its broad world-generation concept did not supply
  implementation material.
