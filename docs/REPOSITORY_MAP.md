# Repository map

| Path | Purpose |
| --- | --- |
| `app/` | Shared React product shell, metadata, HUD and CSS |
| `game/engine.ts` | Browser/desktop renderer and orchestration boundary |
| `game/simulation.ts` | Authoritative deterministic gameplay state |
| `game/gloam-world.ts` | Terrain, HLOD, cells, landmarks, collision and environments |
| `game/world-data.ts` | Campaign and world content definitions |
| `game/save.ts` | SavedGameV3 parsing, migration and persistence |
| `game/gloam-models.ts` | Original runtime character, horse, animal and boat models |
| `game/assets/gloam/` | Meshopt-compressed project-authored landmark GLBs |
| `desktop/` | Static Vite desktop entry and TypeScript native bridge |
| `src-tauri/` | Rust commands, Tauri configuration, capabilities and icons |
| `tools/build_gloam_assets.py` | Reproducible Blender asset-generation source |
| `scripts/macos/` | Package, readiness, checksum and DMG verification scripts |
| `script/build_and_run.sh` | Codex Run action: build, launch and verify macOS app |
| `tests/` | Unit, rendered-source and desktop packaging suites |
| `videos/gloam-coast-launch/` | 120-second trailer brief and HyperFrames scaffold |
| `docs/` | Architecture, context, decisions, creativity and recovery guides |
| `ASSET_LICENSES.md` | Shipping asset provenance and checksums |
| `CREDITS.md` | Project credits |
| `THIRD_PARTY_NOTICES.md` | Primary dependency licenses |
| `EULA.md` | Draft commercial end-user license |
| `PRIVACY.md` | Offline/no-telemetry privacy statement |
| `CHANGELOG.md` | Release history and current status |

Generated directories such as `node_modules`, `.next`, `dist`,
`dist-desktop`, `src-tauri/target` and local QA artifacts are intentionally
ignored.
