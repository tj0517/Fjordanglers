#!/usr/bin/env bash
# Vercel "Ignored Build Step" script.
#
# Exit code convention is the OPPOSITE of what you'd expect from a normal script:
#   exit 0  → build is SKIPPED
#   exit 1  → build PROCEEDS
# (Vercel docs: https://vercel.com/kb/guide/how-do-i-use-the-ignored-build-step-field-on-vercel)
# Do not "fix" this to the usual 0=ok/1=fail convention — it is backwards on purpose,
# per Vercel's own contract for this field.
#
# Builds only when the commit touches something the app's build reads: the app itself (apps/web or
# apps/admin, each its own Vercel project), the workspace packages it imports (packages/*, FA-A.02),
# or the files that decide what gets installed and how the build runs (lockfile, workspace file, root
# package.json, turbo.json). Markdown never counts.
# Everything else (docs, supabase, scripts, .github, .claude, another app) skips.
#
# The same command is set inline in Vercel, where it runs in the project's Root Directory —
# hence the `cd` and the `../../` paths. Change both together (docs/05-agent-operations.md §11).
#
# Usage: vercel-ignore-build.sh [ref] [app]   (defaults: HEAD, web; pass a historical ref to test)
set -euo pipefail

REF="${1:-HEAD}"
APP="${2:-web}"

# Vercel clones with --depth=10 by default. If the parent commit isn't available
# (shallow clone boundary, or REF is the repo's first commit), we cannot know what
# changed — build rather than risk skipping a real deploy.
if ! git rev-parse --verify --quiet "${REF}^" > /dev/null; then
  exit 1
fi

cd "$(git rev-parse --show-toplevel)/apps/${APP}"

if git diff --quiet "${REF}^" "${REF}" -- . ../../packages ../../package.json ../../pnpm-lock.yaml ../../pnpm-workspace.yaml ../../turbo.json ':(top,exclude)*.md'; then
  exit 0
else
  exit 1
fi
