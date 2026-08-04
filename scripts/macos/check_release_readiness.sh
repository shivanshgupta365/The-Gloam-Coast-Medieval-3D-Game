#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_root="$(cd "$script_dir/../.." && pwd)"
missing=0

pass() { printf 'PASS  %s\n' "$1"; }
block() {
  printf 'BLOCK %s\n' "$1" >&2
  missing=$((missing + 1))
}

if [[ "$(uname -s)" == "Darwin" ]]; then
  pass "macOS host"
else
  block "release packaging requires macOS"
fi

if [[ "$(uname -m)" == "arm64" ]]; then
  pass "Apple Silicon host"
else
  block "this release lane targets Apple Silicon (arm64)"
fi

for command_name in cargo rustc codesign hdiutil security shasum xcrun; do
  if command -v "$command_name" >/dev/null 2>&1; then
    pass "$command_name is available"
  else
    block "$command_name is unavailable"
  fi
done

if xcrun --find notarytool >/dev/null 2>&1; then
  pass "Apple notarytool is available"
else
  block "Apple notarytool is unavailable"
fi

identity_output="$(security find-identity -v -p codesigning 2>&1 || true)"
if grep -q 'Developer ID Application:' <<<"$identity_output"; then
  pass "Developer ID Application identity is installed"
else
  block "no Developer ID Application identity is installed"
fi

notary_mode=""
if [[ -n "${NOTARYTOOL_PROFILE:-}" ]]; then
  notary_mode="keychain profile ${NOTARYTOOL_PROFILE}"
elif [[ -n "${APPLE_API_ISSUER:-}" && -n "${APPLE_API_KEY:-}" && -n "${APPLE_API_KEY_PATH:-}" ]]; then
  notary_mode="App Store Connect API key environment"
elif [[ -n "${APPLE_ID:-}" && -n "${APPLE_PASSWORD:-}" && -n "${APPLE_TEAM_ID:-}" ]]; then
  notary_mode="Apple ID environment"
fi

if [[ -n "$notary_mode" ]]; then
  pass "notarization credential mode is configured ($notary_mode)"
else
  block "set NOTARYTOOL_PROFILE or a complete supported Apple notarization credential set"
fi

if (cd "$project_root" && npm audit --omit=dev --audit-level=high >/dev/null 2>&1); then
  pass "production dependency audit has no high or critical finding"
else
  block "production dependency audit contains a high or critical finding"
fi

if [[ "$missing" -gt 0 ]]; then
  printf 'RELEASE_READINESS_BLOCKED missing=%d\n' "$missing" >&2
  exit 2
fi

printf 'RELEASE_READINESS_PASS\n'
