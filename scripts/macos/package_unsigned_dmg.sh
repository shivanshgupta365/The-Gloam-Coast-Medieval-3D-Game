#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_root="$(cd "$script_dir/../.." && pwd)"
bundle_root="$project_root/src-tauri/target/aarch64-apple-darwin/release/bundle"
artifact_dir="$project_root/artifacts/macos"
artifact_path="$artifact_dir/The-Gloam-Coast-1.0.0-aarch64-local-unsigned.dmg"

if [[ "$(uname -s)" != "Darwin" || "$(uname -m)" != "arm64" ]]; then
  printf 'This local package script requires an Apple Silicon Mac.\n' >&2
  exit 2
fi

mkdir -p "$artifact_dir"

cd "$project_root"
npm exec tauri -- build \
  --target aarch64-apple-darwin \
  --bundles app,dmg \
  --no-sign \
  --ci

dmg_count="$(find "$bundle_root/dmg" -maxdepth 1 -type f -name '*.dmg' | wc -l | tr -d ' ')"
if [[ "$dmg_count" != "1" ]]; then
  printf 'Expected exactly one Tauri DMG, found %s in %s\n' "$dmg_count" "$bundle_root/dmg" >&2
  exit 3
fi

dmg_path="$(find "$bundle_root/dmg" -maxdepth 1 -type f -name '*.dmg' -print | head -n 1)"
cp "$dmg_path" "$artifact_path"

REQUIRE_NOTARIZED=0 "$script_dir/verify_dmg.sh" "$artifact_path"
OUTPUT="$artifact_dir/SHA256SUMS.txt" "$script_dir/write_checksums.sh" "$artifact_path"

printf 'LOCAL_UNSIGNED_DMG_PASS artifact=%s\n' "$artifact_path"
printf 'This artifact is for local QA only; it is not Developer ID signed or notarized.\n'
