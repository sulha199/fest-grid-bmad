#!/usr/bin/env bash
# Vercel Ignored Build Step: exit 1 = build, exit 0 = skip.
[ "$VERCEL_ENV" = "production" ] && exit 1

cd "$(git rev-parse --show-toplevel)" || exit 1

base="$VERCEL_GIT_PREVIOUS_SHA"
if [ -z "$base" ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  # First deploy of a branch: compare with where the branch left master.
  git fetch -q --depth=200 https://github.com/sulha199/fest-grid-bmad.git \
    master "${VERCEL_GIT_COMMIT_SHA:-HEAD}" || exit 1
  base=$(git merge-base FETCH_HEAD HEAD) || exit 1
fi

# The Markdown the web renders as pages (Terms, Privacy): a change there builds, although other `.md` files never do.
git diff --quiet "$base" HEAD -- apps/web/content || exit 1

git diff --quiet "$base" HEAD -- \
  apps/web \
  apps/backend/src/schema \
  packages/ui packages/domain packages/shared-types packages/analytics \
  packages/typescript-config \
  patches package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json \
  ':(exclude)apps/web/e2e' \
  ':(exclude,glob)**/*.test.ts' \
  ':(exclude,glob)**/*.test.tsx' \
  ':(exclude,glob)**/*.md' && exit 0
exit 1
