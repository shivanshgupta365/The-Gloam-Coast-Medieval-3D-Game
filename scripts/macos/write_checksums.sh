#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  printf 'Usage: %s artifact [artifact ...]\n' "$0" >&2
  exit 2
fi

output="${OUTPUT:-SHA256SUMS.txt}"
output_dir="$(dirname "$output")"
mkdir -p "$output_dir"
temporary="$(mktemp "${TMPDIR:-/tmp}/gloam-coast-checksums.XXXXXX")"
trap 'rm -f "$temporary"' EXIT

for artifact in "$@"; do
  if [[ ! -f "$artifact" ]]; then
    printf 'Artifact not found: %s\n' "$artifact" >&2
    exit 2
  fi
  digest="$(shasum -a 256 "$artifact" | awk '{print $1}')"
  printf '%s  %s\n' "$digest" "$(basename "$artifact")" >>"$temporary"
done

mv "$temporary" "$output"
trap - EXIT
printf 'SHA256_MANIFEST_PASS output=%s files=%d\n' "$output" "$#"
