# Release and disaster recovery

## Source recovery

The private GitHub repository is the durable source of truth:

```bash
git clone https://github.com/shivanshgupta365/The-Gloam-Coast-Medieval-3D-Game.git
cd The-Gloam-Coast
npm ci
npm test
```

Node.js 22.13 or newer, Rust and the Apple Silicon macOS toolchain are required
for a desktop rebuild.

## Downloading the macOS QA application

The private GitHub Release `v1.0.0-local-qa` contains:

- `The-Gloam-Coast-1.0.0-aarch64-local-unsigned.dmg`
- `SHA256SUMS.txt`

Release URL:
`https://github.com/shivanshgupta365/The-Gloam-Coast-Medieval-3D-Game/releases/tag/v1.0.0-local-qa`

Because the repository is private, the owner and explicitly invited GitHub
collaborators can download it. A private repository cannot provide anonymous
downloads to everyone.

Verify the download before mounting:

```bash
shasum -a 256 The-Gloam-Coast-1.0.0-aarch64-local-unsigned.dmg
```

Expected checksum is recorded in the Release and its attached
`SHA256SUMS.txt`.

## Rebuilding the local QA DMG

```bash
npm ci
npm test
npm run desktop:package:unsigned
```

The script builds the static desktop frontend and arm64 Tauri bundle, mounts
the DMG, verifies bundle identifier/version/minimum macOS/architecture, records
the unsigned trust state and writes a SHA-256 manifest.

## Current trust status

The `local-unsigned` artifact is for private QA and archival recovery. It is
not a public commercial installer. It is deliberately not Developer ID signed
or notarized, so Gatekeeper and stapler verification do not pass.

Run the readiness audit before attempting a commercial build:

```bash
npm run desktop:release:ready
```

The remaining external prerequisites are:

1. an active Apple Developer membership and installed `Developer ID
   Application` identity;
2. configured `notarytool` credentials or keychain profile.

After those exist, build the exact validated revision, sign with hardened
runtime, create the final DMG, submit it through `notarytool`, staple it, run
`spctl`, mount it and perform a clean-user offline launch before replacing the
QA Release asset with a signed release.

## Save recovery

Desktop saves are written into the macOS application-data directory through
the native bridge. Each successful save is an atomic rename and preserves the
previous version as a backup. Browser saves remain in origin-local storage.
Neither save path is uploaded to GitHub.

## What GitHub protects and what it does not

GitHub preserves the committed source, authored assets, documentation, build
scripts and attached release files. It does not preserve local saves, Apple
signing certificates, notarization credentials, itch.io credentials or
uncommitted work. Those must be backed up separately using secure credential
storage.
