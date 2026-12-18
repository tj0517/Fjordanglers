#!/bin/zsh
# Load apps/web/.env.local into shell and launch Claude Code
# Usage: ./dev.sh

set -a
source "$(dirname "$0")/apps/web/.env.local"
set +a

exec claude "$@"
