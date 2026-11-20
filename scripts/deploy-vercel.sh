#!/usr/bin/env bash
set -euo pipefail
repo_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$repo_dir"
if [[ -n "$(git status --porcelain)" ]]; then
  echo 'Review and commit source changes before a production deployment.' >&2
  exit 1
fi
npm ci
npm run check
# Vercel handles account authentication and project selection interactively.
# Configure production secrets in the project dashboard before live operations.
npx vercel@latest --prod
