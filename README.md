# Dreamer: The Gloam Coast

A desktop-first third-person browser adventure set in one streamed,
dark-gothic medieval kingdom. It is built with Three.js WebGPU/WebGL 2, TSL
post-processing, Rapier physics, React and Vinext.

## The connected kingdom

- **Vesperhold** — fortified cathedral city and starting district.
- **Dunmere** — plague-stricken river market.
- **Blackthorn** — cliff fortress and final city.
- **Greyhaven** — fishing and salt-trade port.
- **Saint Orla's Reach** — royal naval quarantine port.
- **Saint Varra's Ossuary**, **The Drowned Abbey** and **Blackthorn's Plague
  Vault** — persistent streamed interiors.

The seven-stage investigation links all eight sites across the King's Road,
Salt Road, Fen Causeway and forest trails. The world contains 24 named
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
- Third-person obstruction camera, photo mode and 90-second live world tour.
- WebGPU-first renderer with automatic WebGL 2 fallback.
- TSL bloom, GTAO and photo depth of field.
- Adaptive render scale, stream radius, shadows, population and effects.
- Versioned, validated device-local `SavedGameV2`.
- Renderer lifecycle recovery and actionable runtime fault codes.
- Original Meshopt-compressed Blender landmark pack.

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
