#!/usr/bin/env bash
# Builds main and commits the result to the production-build branch, the branch
# Shopify's GitHub integration tracks. CI runs it on every push to main
# (.github/workflows/ci.yml, "Production build branch" job).
#
# The branch is main plus the build output (assets/*.min.*, vite-tag and
# island-preload snippets), which main gitignores. Shopify also commits to
# it when someone edits the connected theme (theme editor JSON, or the code
# editor), so the branch is updated by merging main into it, never by
# force-pushing: those edits survive. Where main and an edit change the same
# lines, main wins; the theme-editor-sync workflow opens a PR that brings
# each edit back to main so that rarely happens.
#
# Usage: scripts/build-theme-branch.sh [<main-sha>]
# Env: THEME_BRANCH (default production-build), PUSH=0 to skip the push.
set -euo pipefail

BRANCH="${THEME_BRANCH:-production-build}"
SHA="$(git rev-parse "${1:-HEAD}")"
SHORT="${SHA:0:7}"
GENERATED=(snippets/vite-tag.liquid snippets/island-preload.liquid)

git config user.name >/dev/null || git config user.name "github-actions[bot]"
git config user.email >/dev/null ||
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

prepare_branch() {
  if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null; then
    git fetch --quiet origin "$BRANCH"
    git checkout --quiet --force -B "$BRANCH" FETCH_HEAD
    if ! git merge --quiet --no-edit -X theirs -m "Merge main ($SHORT) into $BRANCH" "$SHA"; then
      # -X theirs settles conflicting lines in main's favour, but not a file
      # one side deleted and the other changed: take main's version of it.
      for file in $(git diff --name-only --diff-filter=U); do
        if git cat-file -e "$SHA:$file" 2>/dev/null; then
          git checkout "$SHA" -- "$file"
        else
          git rm --quiet -- "$file"
        fi
      done
      git commit --quiet --no-edit
    fi
  else
    git checkout --quiet --force -B "$BRANCH" "$SHA"
  fi

  # Drop the previous build from the index and the disk. The clean plugin
  # only deletes files named in a manifest, and the branch carries none.
  git rm -r --quiet --ignore-unmatch -- 'assets/*.min.*' assets/.vite "${GENERATED[@]}"
  rm -f assets/*.min.* "${GENERATED[@]}"
}

build_and_commit() {
  npx vite build
  node scripts/check-assets-manifest.mjs
  # -f: main's .gitignore ignores these. Sourcemaps and the manifest stay out.
  git add -f -- 'assets/*.min.*' "${GENERATED[@]}"
  git reset --quiet -- 'assets/*.map'
  if git diff --cached --quiet; then
    echo "Build output unchanged."
  else
    git commit --quiet -m "Build theme from main ($SHORT)" -m "Built by CI from $SHA."
  fi
}

for attempt in 1 2 3; do
  prepare_branch
  build_and_commit
  if [ "${PUSH:-1}" = "0" ]; then
    echo "Built $BRANCH from $SHORT (not pushed)."
    exit 0
  fi
  # Shopify may have committed an edit since the fetch. Never force: start
  # again from the new tip so the edit is kept.
  if git push --quiet origin "$BRANCH"; then
    echo "Pushed $BRANCH built from main ($SHORT)."
    exit 0
  fi
  echo "Push rejected (attempt $attempt); refetching $BRANCH."
  sleep $((attempt * 5))
done

echo "::error title=Production build branch not updated::Could not push $BRANCH after 3 attempts."
exit 1
