# Asset and license manifest

Dreamer: Fractured Realms currently ships with no third-party art, models,
audio, logos, or fonts.

All visible game geometry, particles, UI graphics, camera motion, and world
layouts are generated from project source at runtime. Two original raster
materials were generated specifically for this project on 2026-07-29 and are
not sourced from an external asset library:

- `public/textures/lucid-earth-ground.jpg` — orthographic moss, soil, leaf
  litter, root, and pebble ground material.
- `public/textures/lucid-earth-bark.jpg` — orthographic mature-tree bark and
  lichen material.

The project uses the following runtime libraries under their own licenses:

- Three.js — MIT
- Rapier JavaScript — Apache-2.0
- React, Next.js, Vinext, Vite, and supporting build dependencies — see the
  package lockfile for versions and package license metadata.

Any future CC0 additions must be recorded here with the source URL, author,
download date, exact license, and transformed output path before they may ship.

## Restricted references

- `next-state/open-dreamer` — inspected on 2026-07-29. The repository states
  “All rights reserved” and grants no permission to copy, modify, publish, or
  distribute its software. Dreamer: Fractured Realms contains no code, assets,
  model weights, site styling, or derivative files from that repository. The
  Lucid Earth realism realm is an independent implementation using the
  project's existing MIT/Apache-licensed runtime dependencies.
