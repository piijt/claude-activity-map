#!/bin/sh
# Usage: sh collect-commits.sh [folder with repos] [author email]
set -eu

root="${1:-$HOME}"
author="${2:-$(git config --global user.email)}"
out="commits.csv"

echo "hash,time" > "$out"
find "$root" -maxdepth 5 -name node_modules -prune -o -name .git -type d -print 2>/dev/null |
  while read -r gitdir; do
    git -C "$(dirname "$gitdir")" log --all --author="$author" --format='%H,%aI' 2>/dev/null || true
  done | sort -u >> "$out"

echo "Wrote $(($(wc -l < "$out") - 1)) commits by $author to $out" >&2
