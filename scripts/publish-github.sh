#!/usr/bin/env bash
set -euo pipefail
repo_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$repo_dir"
repo_name="job-hunter-agent-for-nouhaila-el-mouhadeb"
command -v gh >/dev/null || { echo 'Install the GitHub CLI first.' >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo 'Authenticate your own GitHub account with gh auth login.' >&2; exit 1; }
git rev-parse --verify HEAD >/dev/null 2>&1 || { echo 'Create reviewed source commits before publishing.' >&2; exit 1; }
if [[ -n "$(git status --porcelain)" ]]; then
  echo 'Review and commit source changes before publishing. Never commit secrets or CV files.' >&2
  exit 1
fi
if git remote get-url origin >/dev/null 2>&1; then
  remote_url="$(git remote get-url origin)"
  case "$remote_url" in
    https://github.com/*/job-hunter-agent-for-nouhaila-el-mouhadeb|https://github.com/*/job-hunter-agent-for-nouhaila-el-mouhadeb.git|git@github.com:*/job-hunter-agent-for-nouhaila-el-mouhadeb.git)
      git push --set-upstream origin HEAD
      ;;
    *) echo 'The existing origin does not match the expected GitHub repository. Review it before pushing.' >&2; exit 1 ;;
  esac
else
  gh repo create "$repo_name" --private --source=. --remote=origin --push
fi
gh repo view --json url --jq .url
