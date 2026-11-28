#!/usr/bin/env bash
# Builds the participant console (served at /) and the admin console (served at /admin/)
# into a single ./dist folder for Netlify.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Netlify installs pnpm when it sees pnpm-lock.yaml; fall back to corepack just in case.
if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable pnpm
fi

rm -rf dist
mkdir -p dist

echo "==> Building participant console"
pnpm --dir apps/participant-console install --frozen-lockfile
pnpm --dir apps/participant-console build
cp -R apps/participant-console/dist/. dist/

echo "==> Building admin console (base /admin/)"
pnpm --dir apps/admin-console install --frozen-lockfile
VITE_BASE_PATH=/admin/ pnpm --dir apps/admin-console build
mkdir -p dist/admin
cp -R apps/admin-console/dist/. dist/admin/
