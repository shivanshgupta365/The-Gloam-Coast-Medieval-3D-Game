#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  printf 'Usage: %s /absolute/path/to/The-Gloam-Coast.dmg\n' "$0" >&2
  exit 2
fi

dmg_path="$1"
require_notarized="${REQUIRE_NOTARIZED:-0}"

if [[ ! -f "$dmg_path" ]]; then
  printf 'DMG not found: %s\n' "$dmg_path" >&2
  exit 2
fi

dmg_path="$(cd "$(dirname "$dmg_path")" && pwd)/$(basename "$dmg_path")"
mount_point="$(mktemp -d "${TMPDIR:-/tmp}/gloam-coast-dmg.XXXXXX")"
mounted=0

cleanup() {
  if [[ "$mounted" == "1" ]]; then
    hdiutil detach "$mount_point" -quiet >/dev/null 2>&1 || true
  fi
  rmdir "$mount_point" >/dev/null 2>&1 || true
}
trap cleanup EXIT

hdiutil attach "$dmg_path" -readonly -nobrowse -mountpoint "$mount_point" -quiet
mounted=1

app_path="$mount_point/The Gloam Coast.app"
if [[ ! -d "$app_path" ]]; then
  printf 'Mounted DMG does not contain The Gloam Coast.app at its root.\n' >&2
  exit 3
fi

plist="$app_path/Contents/Info.plist"
identifier="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$plist")"
version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")"
minimum_system="$(/usr/libexec/PlistBuddy -c 'Print :LSMinimumSystemVersion' "$plist")"
executable_name="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")"
executable="$app_path/Contents/MacOS/$executable_name"

[[ "$identifier" == "com.shivanshgupta365.gloamcoast" ]] || {
  printf 'Unexpected bundle identifier: %s\n' "$identifier" >&2
  exit 3
}
[[ "$version" == "1.0.0" ]] || {
  printf 'Unexpected bundle version: %s\n' "$version" >&2
  exit 3
}
[[ "$minimum_system" == "14.0" ]] || {
  printf 'Unexpected minimum macOS version: %s\n' "$minimum_system" >&2
  exit 3
}

architectures="$(lipo -archs "$executable")"
if [[ " $architectures " != *" arm64 "* ]]; then
  printf 'Packaged executable is not arm64: %s\n' "$architectures" >&2
  exit 3
fi

signature_state="unsigned"
signature_details=""
if codesign --verify --deep --strict --verbose=2 "$app_path" >/dev/null 2>&1; then
  signature_state="signed"
  signature_details="$(codesign -dvvv "$app_path" 2>&1 || true)"
fi

spctl_state="rejected"
if spctl -a -vv -t exec "$app_path" >/dev/null 2>&1; then
  spctl_state="accepted"
fi

stapler_state="missing"
if xcrun stapler validate "$dmg_path" >/dev/null 2>&1; then
  stapler_state="valid"
fi

if [[ "$require_notarized" == "1" ]]; then
  [[ "$signature_state" == "signed" ]] || {
    printf 'Distribution verification requires a valid code signature.\n' >&2
    exit 4
  }
  grep -q 'Authority=Developer ID Application:' <<<"$signature_details" || {
    printf 'Distribution verification requires a Developer ID Application signature.\n' >&2
    exit 4
  }
  [[ "$spctl_state" == "accepted" ]] || {
    printf 'Gatekeeper rejected the mounted application.\n' >&2
    exit 4
  }
  [[ "$stapler_state" == "valid" ]] || {
    printf 'The DMG does not contain a valid stapled notarization ticket.\n' >&2
    exit 4
  }
fi

digest="$(shasum -a 256 "$dmg_path" | awk '{print $1}')"
size_bytes="$(stat -f '%z' "$dmg_path")"

printf 'DMG_MOUNT_PASS app=%s\n' "$app_path"
printf 'BUNDLE_METADATA_PASS id=%s version=%s minimum_macos=%s arch=%s\n' \
  "$identifier" "$version" "$minimum_system" "$architectures"
printf 'TRUST_STATE signature=%s gatekeeper=%s stapler=%s required=%s\n' \
  "$signature_state" "$spctl_state" "$stapler_state" "$require_notarized"
printf 'DMG_SHA256 %s size_bytes=%s\n' "$digest" "$size_bytes"

if [[ "$require_notarized" == "1" ]]; then
  printf 'DISTRIBUTION_DMG_VERIFICATION_PASS\n'
else
  printf 'LOCAL_DMG_VERIFICATION_PASS\n'
fi
