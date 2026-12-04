#!/usr/bin/env bash
set +x
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

private_input() {
  local value
  printf '%s: ' "$1" >/dev/tty
  IFS= read -rs value </dev/tty
  printf '\n' >/dev/tty
  printf '%s\n' "$value"
}

collect() {
  case "$1" in
    verify)
      private_input "Sanity staging Viewer token"
      private_input "Publishable key as configured in Vercel staging"
      private_input "Canonical Publishable key from Supabase staging"
      private_input "NEXT_PUBLIC_SITE_URL as configured in Vercel staging"
      ;;
    provision)
      private_input "Supabase staging Secret key"
      private_input "Disposable fixture password (at least 20 characters)"
      ;;
    data)
      private_input "Supabase staging Publishable key"
      private_input "Disposable fixture password"
      ;;
    demote)
      private_input "Supabase staging Publishable key"
      private_input "Disposable fixture password"
      private_input "Supabase staging Secret key"
      ;;
  esac
}

case "${1:-}" in
  anonymous) node staging-security.mjs anonymous ;;
  verify|provision|data|demote) collect "$1" | node staging-security.mjs "$1" ;;
  *) printf 'Usage: bash %s {anonymous|verify|provision|data|demote}\n' "$0" >&2; exit 2 ;;
esac
