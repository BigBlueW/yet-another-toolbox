#!/usr/bin/env bash
# Copies the web version (web/) into a GitHub Pages site repository, e.g. <user>.github.io/toolbox/.
#   scripts/publish-site.sh <site repo> [folder]        copy only (look at it, then commit yourself)
#   scripts/publish-site.sh <site repo> [folder] --push copy, commit and push the site repo
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
site="${1:?usage: publish-site.sh <site repo> [folder] [--push]}"
folder="${2:-toolbox}"
push="${3:-}"
[ -d "$site/.git" ] || { echo "not a git repository: $site" >&2; exit 1; }
dest="$site/$folder"
mkdir -p "$dest"
rsync -a --delete --exclude '.DS_Store' "$here/web/" "$dest/"
rev="$(git -C "$here" rev-parse --short HEAD)"
echo "copied web/ ($rev) to $dest"
if [ "$push" = "--push" ]; then
  git -C "$site" add "$folder"
  if git -C "$site" diff --cached --quiet; then echo "nothing changed"; exit 0; fi
  git -C "$site" commit -q -m "toolbox: update to yet-another-toolbox $rev"
  git -C "$site" push
fi
