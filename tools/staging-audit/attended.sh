#!/usr/bin/env bash
set +x
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
(
  printf 'Synthetic staging fixture password: ' >/dev/tty
  IFS= read -rs fixture_password </dev/tty
  printf '\n' >/dev/tty
  printf '%s\n' "$fixture_password"
) | node audit.mjs --browser "$@"
