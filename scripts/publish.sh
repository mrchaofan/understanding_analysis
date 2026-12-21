#!/bin/sh
# Publish only the checked, committed reader. No branch checkout or force push.
set -eu
cd "$(dirname "$0")/.."
python3 scripts/verify.py
git diff --quiet HEAD -- index.html chapters scripts assets || {
  echo '请先提交章稿、阅读页、脚本和资源的变更。' >&2
  exit 1
}
source=$(git rev-parse HEAD)
reader=$(git rev-parse HEAD:index.html)
empty=$(git hash-object -w --stdin </dev/null)
tree=$(printf '100644 blob %s\t.nojekyll\n100644 blob %s\tindex.html\n' "$empty" "$reader" | git mktree)
remote=$(git ls-remote --heads origin refs/heads/gh-pages)
set --
if [ -n "$remote" ]; then
  git fetch --quiet origin refs/heads/gh-pages
  parent=$(git rev-parse FETCH_HEAD)
  if [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
    echo '线上分支已是相同版本。'
    exit 0
  fi
  set -- -p "$parent"
fi
commit=$(git commit-tree "$tree" "$@" -m "Publish reader from $source")
git push origin "$commit:refs/heads/gh-pages"
