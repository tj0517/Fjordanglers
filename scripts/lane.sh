#!/usr/bin/env bash
# FA-1.67 — one lane, one command: its own worktree, database, ports and env.
#
#   scripts/lane.sh up     <A|B|C|D|T> <branch>   create the lane, or reuse it on a new branch
#   scripts/lane.sh status <A|B|C|D|T>            directory, branch, ports, containers (paste into a report)
#   scripts/lane.sh down   <A|B|C|D|T>            stop this lane's Supabase stack, nothing else
#
# Lane table: docs/tasks/_cms-tory.md. Rules: docs/05-agent-operations.md §9 ("PC/WSL2 — tory").
#
# `up` refuses (message on stderr, exit 1) before it changes anything when: Docker does not answer;
# less than LANE_MIN_FREE_GB (default 20) is free on / or on /mnt/c; the calling shell exports a
# Supabase URL that is not local; the lane directory has `.env.local`, uncommitted changes, or an
# open PR on its current branch; the branch already exists; a lane port is taken by anything
# but this lane's own containers. After the stack is up it refuses to write the env when the
# stack's API URL is not exactly http://127.0.0.1:<port> or http://localhost:<port>.
#
# The lane env is `apps/web/.env.development.local`: `next dev` loads it by itself, `.gitignore` and the
# `.env*` deny rules cover it. Its first line, FA_LANE=<X>, is what `apps/web/src/tests/setup.ts`,
# `apps/web/playwright.config.ts` look for. This script never prints a value, only variable names.
set -eEuo pipefail
# A failing command never exits silently. BASH_COMMAND is the command's text, not expanded values.
trap 'printf "lane.sh: FAILED at line %s: %s\n" "$LINENO" "$BASH_COMMAND" >&2' ERR

ENV_FILE=".env.development.local"
EXCLUDE="studio,imgproxy,mailpit,logflare,vector,edge-runtime,realtime,postgres-meta"
MIN_FREE_GB="${LANE_MIN_FREE_GB:-20}"

die() { printf 'lane.sh: REFUSED — %s\n' "$1" >&2; exit 1; }
say() { printf 'lane.sh: %s\n' "$1"; }

usage() {
  sed -n '3,6p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 1
}

# ── lane table ────────────────────────────────────────────────────────────────
lane_conf() {
  case "${1:-}" in
    A) PFX=584; NEXT_PORT=3410 ;;
    B) PFX=594; NEXT_PORT=3420 ;;
    C) PFX=604; NEXT_PORT=3430 ;;
    D) PFX=614; NEXT_PORT=3440 ;;
    T) PFX=624; NEXT_PORT=3450 ;;
    *) die "unknown lane '${1:-}' (A, B, C, D or T)" ;;
  esac
  LANE="$1"
  lower="$(printf '%s' "$1" | tr 'A-Z' 'a-z')"
  PROJECT_ID="fa_${lower}"
  # The main checkout is read from git, never hardcoded: the parent of the common .git dir.
  local common
  common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" \
    || die "run this from inside a FjordAnglers checkout or worktree"
  MAIN_REPO="$(dirname "$common")"
  LANE_DIR="$HOME/fa-lane-${lower}"
  # The app (FA-A.01): its env files and `next dev` live here; supabase/ stays at the lane root.
  APP_DIR="$LANE_DIR/apps/web"
  API_PORT="${PFX}21"
  DB_PORT="${PFX}22"
  # Every port the lane's config.toml names after substitution (544NN → <PFX>NN, 8083 → <PFX>83).
  LANE_PORTS=("${PFX}20" "${PFX}21" "${PFX}22" "${PFX}23" "${PFX}24" "${PFX}27" "${PFX}29" "${PFX}83" "$NEXT_PORT")
}

is_lane_worktree() {
  [ -d "$LANE_DIR" ] && git -C "$MAIN_REPO" worktree list --porcelain | grep -qx "worktree $LANE_DIR"
}

# ── checks (read-only) ────────────────────────────────────────────────────────
check_docker() {
  timeout 10 docker info >/dev/null 2>&1 \
    || die "Docker is not responding (docker info, 10 s). Nothing was changed. Check Docker Desktop / the WSL integration before blaming the code."
}

free_gb() { df -BG --output=avail "$1" 2>/dev/null | tail -1 | tr -dc '0-9'; }

check_disk() {
  local fs avail
  for fs in / /mnt/c; do
    if [ "$fs" = /mnt/c ] && ! mountpoint -q /mnt/c 2>/dev/null; then continue; fi
    avail="$(free_gb "$fs")"
    [ -n "$avail" ] || die "cannot read free space on $fs"
    if [ "$avail" -lt "$MIN_FREE_GB" ]; then
      die "only ${avail} GB free on $fs, the lane needs at least ${MIN_FREE_GB} GB (a full C: restarted WSL four times in October). Nothing was changed."
    fi
  done
}

# host of an http(s) URL, without port
url_host() { printf '%s' "$1" | sed -E 's#^[a-zA-Z]+://##; s#[/?].*$##; s#:[0-9]+$##'; }

check_local_url() { # $1 = name, $2 = url
  local host
  host="$(url_host "$2")"
  case "$2" in http://*) ;; *) die "$1 is not a plain http:// URL to this machine — refusing" ;; esac
  [ "$host" = 127.0.0.1 ] || [ "$host" = localhost ] \
    || die "$1 points at host '$host', not 127.0.0.1 or localhost — refusing"
}

check_inherited_env() {
  # A variable exported in the calling shell beats .env.development.local in `next dev`.
  local v
  for v in NEXT_PUBLIC_SUPABASE_URL SUPABASE_DB_URL; do
    if [ -n "${!v:-}" ]; then check_local_url "$v (exported in this shell)" "${!v}"; fi
  done
}

check_lane_dir() {
  local f
  for f in "$LANE_DIR/.env.local" "$APP_DIR/.env.local"; do
    [ -e "$f" ] \
      && die "$f exists — it points at production and must never be in a lane. Remove it by hand; nothing was changed."
  done
  local dirty
  dirty="$(git -C "$LANE_DIR" status --porcelain 2>/dev/null | head -5)"
  [ -z "$dirty" ] || die "uncommitted changes in $LANE_DIR — commit or remove them first:
$dirty"
  local cur open
  cur="$(git -C "$LANE_DIR" branch --show-current)"
  if [ -n "$cur" ]; then
    open="$(cd "$MAIN_REPO" && gh pr list --head "$cur" --state open --json number --jq 'map(.number|tostring)|join(",")' 2>/dev/null)" \
      || die "cannot ask GitHub whether '$cur' has an open PR (gh failed) — refusing rather than guessing"
    [ -z "$open" ] || die "branch '$cur' in lane $LANE has an open PR (#$open). Finish or close it before reusing the lane."
  fi
}

check_branch_free() {
  git -C "$MAIN_REPO" show-ref --verify --quiet "refs/heads/$1" \
    && die "branch '$1' already exists — a lane always starts a new branch from origin/main"
  git check-ref-format --branch "$1" >/dev/null 2>&1 || die "'$1' is not a valid branch name"
}

own_ports() { # ports published by this lane's own containers
  docker ps --filter "label=com.supabase.cli.project=$PROJECT_ID" --format '{{.Ports}}' \
    | { grep -oE ':[0-9]+->' || true; } | tr -dc '0-9\n' | sort -u
}

check_ports() {
  local own p
  own="$(own_ports)"
  for p in "${LANE_PORTS[@]}"; do
    if [ -n "$(ss -ltnH "sport = :$p" 2>/dev/null)" ]; then
      if [ "$p" != "$NEXT_PORT" ] && printf '%s\n' "$own" | grep -qx "$p"; then continue; fi
      die "port $p of lane $LANE is in use$( [ "$p" = "$NEXT_PORT" ] && printf ' (next dev of this or another app? stop it first)' ). Nothing was changed."
    fi
  done
}

# ── actions ───────────────────────────────────────────────────────────────────
# config.toml is tracked: the lane's copy is rewritten from the committed one and hidden with
# skip-worktree, so `git status` stays clean and a commit can never carry the lane's ports.
apply_config() {
  local cfg="$LANE_DIR/supabase/config.toml"
  git -C "$LANE_DIR" show HEAD:supabase/config.toml \
    | sed -E \
        -e "s/^project_id = .*/project_id = \"$PROJECT_ID\"/" \
        -e "s/^([[:space:]]*[a-z_]*port[[:space:]]*=[[:space:]]*)544([0-9]{2})\b/\1${PFX}\2/" \
        -e "s/^([[:space:]]*inspector_port[[:space:]]*=[[:space:]]*)8083\b/\1${PFX}83/" \
        -e "s#(127\.0\.0\.1|localhost):3000#\1:${NEXT_PORT}#g" \
    > "$cfg"
  git -C "$LANE_DIR" update-index --skip-worktree supabase/config.toml
  # Verify, do not trust: any 544xx port left means a new port line the pattern missed.
  if grep -nE '=[[:space:]]*544[0-9]{2}\b|:3000\b' "$cfg" >&2; then
    die "config.toml still names a default port after substitution (lines above) — fix lane.sh"
  fi
  grep -qx "project_id = \"$PROJECT_ID\"" "$cfg" || die "project_id was not set in config.toml"
}

restore_config() {
  git -C "$LANE_DIR" update-index --no-skip-worktree supabase/config.toml
  git -C "$LANE_DIR" checkout -- supabase/config.toml
}

stack_stop() {
  # By the lane's own project id from the lane table, never by whatever config.toml says now
  # (an agent editing config.toml has the committed one there, whose project is the default stack).
  case "$PROJECT_ID" in fa_[a-z]) ;; *) die "refusing to stop project '$PROJECT_ID'" ;; esac
  (cd "$LANE_DIR" && supabase stop --project-id "$PROJECT_ID" >/dev/null)
}

write_env() {
  local status api anon service db tmp v
  status="$(cd "$LANE_DIR" && supabase status -o env 2>/dev/null)" || die "supabase status failed in $LANE_DIR"
  field() { printf '%s\n' "$status" | sed -nE "s/^$1=\"?([^\"]*)\"?$/\1/p" | head -1; }
  api="$(field API_URL)"; anon="$(field ANON_KEY)"; service="$(field SERVICE_ROLE_KEY)"; db="$(field DB_URL)"
  test -n "$api" && test -n "$anon" && test -n "$service" && test -n "$db" \
    || die "supabase status did not return API_URL, ANON_KEY, SERVICE_ROLE_KEY and DB_URL"
  check_local_url "API_URL of lane $LANE" "$api"
  [ "$api" = "http://127.0.0.1:$API_PORT" ] || [ "$api" = "http://localhost:$API_PORT" ] \
    || die "API_URL of lane $LANE is not on its own port $API_PORT — refusing to write the env"
  case "$db" in postgresql://*@127.0.0.1:"$DB_PORT"/*|postgresql://*@localhost:"$DB_PORT"/*) ;;
    *) die "DB_URL of lane $LANE is not local on port $DB_PORT — refusing to write the env" ;; esac

  [ -f "$APP_DIR/.env.test" ] || die "$APP_DIR/.env.test is missing (Stripe/Resend placeholders come from it)"
  tmp="$(umask 077; mktemp "$APP_DIR/.env.lane.XXXXXX")"
  {
    printf 'FA_LANE=%s\n' "$LANE"
    printf 'NEXT_PUBLIC_SUPABASE_URL=%s\n' "$api"
    printf 'NEXT_PUBLIC_SUPABASE_ANON_KEY=%s\n' "$anon"
    printf 'SUPABASE_SERVICE_ROLE_KEY=%s\n' "$service"
    printf 'SUPABASE_DB_URL=%s\n' "$db"
    printf 'NEXT_PUBLIC_APP_URL=http://localhost:%s\n' "$NEXT_PORT"
    for v in STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY RESEND_API_KEY; do
      grep -m1 -E "^$v=." "$APP_DIR/.env.test" || { rm -f "$tmp"; die "$v is missing in .env.test"; }
    done
    printf 'RESEND_DEV_FAKE=1\n'
    printf 'EXPERIENCE_V2_ENABLED=true\n'
  } > "$tmp"
  mv "$tmp" "$APP_DIR/$ENV_FILE"
  say "wrote $APP_DIR/$ENV_FILE with: $(cut -d= -f1 "$APP_DIR/$ENV_FILE" | tr '\n' ' ')"
}

cmd_up() {
  [ $# -eq 2 ] || usage
  lane_conf "$1"
  local branch="$2" reuse=0
  is_lane_worktree && reuse=1
  if [ -e "$LANE_DIR" ] && [ $reuse -eq 0 ]; then
    die "$LANE_DIR exists but is not a worktree of $MAIN_REPO — not touching it"
  fi

  # 1. refusals — nothing has been changed before the last of these
  check_docker
  check_disk
  check_inherited_env
  check_branch_free "$branch"
  [ $reuse -eq 1 ] && check_lane_dir
  check_ports

  # 2. worktree on a new branch from origin/main
  git -C "$MAIN_REPO" fetch --quiet origin main
  if [ $reuse -eq 1 ]; then
    say "lane $LANE exists — reusing $LANE_DIR on new branch $branch"
    if [ -n "$(own_ports)" ]; then stack_stop; fi
    restore_config
    git -C "$LANE_DIR" switch --quiet --no-track -c "$branch" origin/main
  else
    say "creating lane $LANE in $LANE_DIR on branch $branch"
    git -C "$MAIN_REPO" worktree add --quiet --no-track -b "$branch" "$LANE_DIR" origin/main
  fi
  apply_config

  # 3. dependencies (real install: Turbopack refuses a symlinked node_modules)
  (cd "$LANE_DIR" && pnpm install --frozen-lockfile --config.strict-dep-builds=false >/dev/null)

  # 4. own stack, then the database from migrations + seed
  (cd "$LANE_DIR" && supabase start -x "$EXCLUDE" >/dev/null)
  (cd "$LANE_DIR" && supabase db reset >/dev/null)

  # 5. env
  write_env

  [ -z "$(git -C "$LANE_DIR" status --porcelain)" ] || die "git status in $LANE_DIR is not clean after up — investigate"
  [ ! -e "$LANE_DIR/.env.local" ] || die "$LANE_DIR/.env.local appeared — investigate"
  [ ! -e "$APP_DIR/.env.local" ] || die "$APP_DIR/.env.local appeared — investigate"
  say "lane $LANE ready. Next: cd $APP_DIR && pnpm dev -p $NEXT_PORT"
  cmd_status "$LANE"
}

cmd_status() {
  [ $# -eq 1 ] || usage
  lane_conf "$1"
  echo "lane:        $LANE ($PROJECT_ID)"
  echo "directory:   $LANE_DIR$(is_lane_worktree || echo '  (missing — not a worktree)')"
  is_lane_worktree || return 0
  echo "branch:      $(git -C "$LANE_DIR" branch --show-current) @ $(git -C "$LANE_DIR" rev-parse --short HEAD)"
  echo "git status:  $([ -z "$(git -C "$LANE_DIR" status --porcelain)" ] && echo clean || echo DIRTY)"
  echo "ports:       api $API_PORT · db $DB_PORT · next $NEXT_PORT"
  echo "config.toml: project_id=$(sed -nE 's/^project_id = "(.*)"/\1/p' "$LANE_DIR/supabase/config.toml") · skip-worktree=$(git -C "$LANE_DIR" ls-files -v supabase/config.toml | cut -c1 | sed 's/S/yes/;s/H/NO/')"
  echo "env file:    $([ -f "$APP_DIR/$ENV_FILE" ] && echo "apps/web/$ENV_FILE ($(cut -d= -f1 "$APP_DIR/$ENV_FILE" | tr '\n' ' '))" || echo missing)"
  echo ".env.local:  $([ -e "$LANE_DIR/.env.local" ] || [ -e "$APP_DIR/.env.local" ] && echo PRESENT || echo absent)"
  echo "next dev:    $([ -n "$(ss -ltnH "sport = :$NEXT_PORT" 2>/dev/null)" ] && echo "listening on $NEXT_PORT" || echo "not running")"
  echo "containers:"
  docker ps --filter "label=com.supabase.cli.project=$PROJECT_ID" --format '  {{.Names}}  {{.Status}}' | sort
  [ -n "$(docker ps -q --filter "label=com.supabase.cli.project=$PROJECT_ID")" ] || echo "  (none running)"
}

cmd_down() {
  [ $# -eq 1 ] || usage
  lane_conf "$1"
  is_lane_worktree || die "lane $LANE has no worktree at $LANE_DIR"
  check_docker
  stack_stop
  local left
  left="$(docker ps -q --filter "label=com.supabase.cli.project=$PROJECT_ID" | wc -l)"
  [ "$left" -eq 0 ] || die "$left container(s) of $PROJECT_ID still running after supabase stop"
  say "lane $LANE stack stopped (0 containers of $PROJECT_ID left); worktree kept at $LANE_DIR"
}

case "${1:-}" in
  up)     shift; cmd_up "$@" ;;
  status) shift; cmd_status "$@" ;;
  down)   shift; cmd_down "$@" ;;
  *)      usage ;;
esac
