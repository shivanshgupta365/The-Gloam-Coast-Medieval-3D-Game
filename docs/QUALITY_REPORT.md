# Validation snapshot

This report records the evidence collected for the private `v1.0.0-local-qa`
archive. It is a snapshot, not a claim that the planned commercial campaign is
complete.

## Automated checks

| Gate | Result |
| --- | --- |
| Game/runtime unit tests | 47 passed |
| Render and metadata tests | 8 passed |
| Desktop packaging/security tests | 5 passed |
| Rust native-bridge tests | 1 passed |
| TypeScript | Passed |
| ESLint | Passed |
| Production audit | No high or critical findings |

The suites exercise movement facing, world graph integrity, idempotent quest
rewards, save validation and migration, streaming decisions, motor behavior,
asset ownership, rendered security metadata and desktop package constraints.

## Sample runtime profile

The sampled browser scene settled at approximately:

- 55–60 FPS;
- 18.7 ms P95 frame time;
- 347 draw calls;
- 61,000 visible triangles; and
- nine active streamed cells.

These numbers are evidence from the sampled development machine and scene, not
a substitute for a full 30-minute traversal soak on every supported Mac.

## Package evidence

- DMG: `The-Gloam-Coast-1.0.0-aarch64-local-unsigned.dmg`
- Size: 8,680,775 bytes
- SHA-256: `aaef3affcc8364bc93dd99e1c738dc9ae062f34b7c885cc52794590e09adb732`
- Architecture: Apple Silicon (`arm64`)
- Minimum macOS: 14
- Signing/notarization: intentionally absent for the private QA archive

## Remaining release gates

- Finish and playtest the full campaign content target.
- Replace remaining prototype-grade art and audio with retained commercial
  licenses or original production assets.
- Complete soak, memory-growth, WebGPU/WebGL 2 and clean-user compatibility
  matrices.
- Complete trademark/storefront clearance.
- Sign with Developer ID, notarize, staple and pass Gatekeeper verification.
