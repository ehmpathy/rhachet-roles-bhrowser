#!/usr/bin/env bash
######################################################################
# .what = provision chromium for the role's pinned playwright
#
# .why  = the one provisioner for the browser role:
#         - browser.start never downloads; it nudges here when chromium is absent
#         - a ci image bakes chromium in via this one line
#         - runs the role's own playwright installer, so npm vs pnpm never matters
#
# usage:
#   rhx browser.install                    # provision chromium (no-op if present)
#   rhx browser.install --with-os-deps     # also install chromium's os libraries (asks for sudo)
#
# output:
#   chromium at the path the role's playwright expects
#   (~/.cache/ms-playwright/chromium-$revision/, or under PLAYWRIGHT_BROWSERS_PATH)
#
# guarantee:
#   - idempotent: a rerun with chromium present makes no download
#   - visible progress via playwright's own installer
#   - full chromium only (--no-shell); browser.start never uses the headless shell
#   - a failed download or an unwritable cache names its cause and its cure
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.install" \
  browser_emit_help \
    "browser.install" \
    "provision chromium for the role's pinned playwright" \
    "browser.install [--with-os-deps]" \
    "--help: show this message" \
    "--with-os-deps: also install chromium's os libraries (asks for sudo)" \
    "PLAYWRIGHT_BROWSERS_PATH: env var to move the chromium cache"
fi

# parse args
WITH_OS_DEPS=""
while [[ $# -gt 0 ]]; do
  case $1 in
    --with-os-deps) WITH_OS_DEPS="true"; shift ;;
    --repo|--role|--skill|--local|--global)
      shift
      if is_passthrough_value "${1:-}"; then shift; fi
      ;;
    --) shift ;;
    *) browser_fail_if_unknown_flag "$1"; shift ;;
  esac
done

# the default chromium cache lives under HOME; a moved cache needs no HOME
if [[ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ]]; then
  browser_fail_if_home_unset
fi

# get the chromium binary that the role's own playwright expects
CHROMIUM_BIN=$(browser_get_chromium_path) || exit $?
REVISION=$(as_chromium_revision "$CHROMIUM_BIN")
# .note = cut at the LAST `/chromium-$rev/`, so a cache dir whose own name holds `chromium-` survives
CACHE_DIR="${CHROMIUM_BIN%/chromium-*/*}"

# chromium present and no os deps asked: naught to do
if is_chromium_installed "$CHROMIUM_BIN" && [[ -z "$WITH_OS_DEPS" ]]; then
  echo "🦎 basked"
  echo ""
  echo "📽️ browser.install"
  echo "   ├─ chromium: present (revision $REVISION)"
  echo "   └─ path: $CHROMIUM_BIN"
  exit 0
fi

# named communicator: emit the cache-not-writable constraint and exit 2
# .why = one cure for both moments: the check before the download, and a failure within it
emit_cache_not_writable_and_exit() {
  local context="$1"
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: chromium cache not writable" >&2
  echo "   context: $context" >&2
  echo "   hint: free space or fix the cache dir's permission, or point the cache at a writable dir, then retry:" >&2
  echo "     PLAYWRIGHT_BROWSERS_PATH=/a/writable/dir rhx browser.install" >&2
  echo "     # pass the same PLAYWRIGHT_BROWSERS_PATH to each browser.start, so it finds this chromium" >&2
  exit 2
}

# named orchestrator: fail fast when the cache dir cannot take the download
fail_if_cache_not_writable() {
  if mkdir -p "$CACHE_DIR" 2> /dev/null && [[ -w "$CACHE_DIR" ]]; then
    return 0
  fi
  emit_cache_not_writable_and_exit "{\"revision\":\"$REVISION\",\"cache\":\"$CACHE_DIR\"}"
}

fail_if_cache_not_writable

# the role's own playwright installer (never the consumer's npx)
PLAYWRIGHT_PACKAGE_JSON=$(browser_require_role_module playwright/package.json) || exit $?
PLAYWRIGHT_CLI="$(dirname "$PLAYWRIGHT_PACKAGE_JSON")/cli.js"

INSTALL_ARGS=(install chromium --no-shell)
if [[ -n "$WITH_OS_DEPS" ]]; then
  INSTALL_ARGS+=(--with-deps)
fi

# named transformer: get chromium's presence word for the header
as_chromium_presence() {
  if is_chromium_installed "$CHROMIUM_BIN"; then
    echo "present"
    return 0
  fi
  echo "absent"
}

echo "🦎 lets warm up 🔥"
echo ""
echo "📽️ browser.install"
echo "   ├─ chromium: $(as_chromium_presence) (revision $REVISION)"
if [[ -n "$WITH_OS_DEPS" ]]; then
  echo "   ├─ os deps: on (asks for sudo)"
fi

# run the installer; progress streams through as it goes
INSTALL_LOG=$(mktemp)
# .note = every exit path, an early `exit $?` too, removes the log
trap 'rm -f "$INSTALL_LOG"' EXIT
INSTALL_EXIT=0
node "$PLAYWRIGHT_CLI" "${INSTALL_ARGS[@]}" 2>&1 | tee "$INSTALL_LOG" || INSTALL_EXIT=$?

# named transformer: get the last non-empty line the installer printed, past any stack frame
# .note = a failed download ends in node stack frames (`    at …`); the cause is the line above them
# .note = grep exits 1 on an empty log; that case names itself rather than an empty tail
get_install_log_tail() {
  local tail_line
  tail_line=$(grep -v -e '^\s*$' -e '^\s*at ' "$INSTALL_LOG" | tail -1 | sed 's/"/\\"/g' || true)
  echo "${tail_line:-(the installer printed no output)}"
}

# named transformer: get the last error line that names a network errno (ECONNREFUSED, ENOTFOUND, …)
# .note = playwright retries the download, prints the errno per try, then ends on a generic
#         "Download failure" line; the errno line is the one that names the cause
get_install_net_cause() {
  local cause_line
  cause_line=$(grep -E '^Error: .*\bE[A-Z_]{3,}\b' "$INSTALL_LOG" | tail -1 | sed 's/"/\\"/g' || true)
  echo "${cause_line:-(the installer named no network errno)}"
}

# named transformer: get the last error line the system package manager printed (apt `E:`, dnf `Error:`)
# .note = playwright ends on "Installation process exited with code: N"; the package manager's
#         own line above it is the one that names the cause
get_install_deps_cause() {
  local cause_line
  cause_line=$(grep -E '^(E|Error): ' "$INSTALL_LOG" | grep -v 'Installation process exited' | tail -1 | sed 's/"/\\"/g' || true)
  echo "${cause_line:-(the package manager named no error line)}"
}

# named transformer: check if the installer failed on the filesystem (not the network)
# .why = state first (is the cache still writable?), then an fs errno on a file operation only;
#        `connect EACCES host:443` is an egress block, so it must name the network cure
# .note = the pre-check made CACHE_DIR, so the writable test reads a real dir
is_install_fs_failure() {
  local cache_writable="false" kind
  [[ -w "$CACHE_DIR" ]] && cache_writable="true"
  kind=$(NO_COLOR=1 FORCE_COLOR=0 browser_run_ts "$BROWSER_SKILLS_DIR/lib/asInstallFailureKind.ts" \
    --log "$INSTALL_LOG" --cacheWritable "$cache_writable") || exit $?
  [[ "$kind" == "fs" ]]
}

# named transformer: check if the os deps step failed for lack of root
# .note = playwright's --with-deps shells out to sudo + the system package manager
is_install_root_failure() {
  grep -qiE 'sudo|password is required|are you root|permission denied|must be run as root' "$INSTALL_LOG"
}

if [[ $INSTALL_EXIT -ne 0 ]]; then
  INSTALL_TAIL=$(get_install_log_tail)

  # filesystem failure: caller must fix the cache dir
  if is_install_fs_failure; then
    emit_cache_not_writable_and_exit "{\"revision\":\"$REVISION\",\"cache\":\"$CACHE_DIR\",\"tail\":\"$INSTALL_TAIL\"}"
  fi

  # os deps failure for lack of root: caller must rerun with sudo
  if [[ -n "$WITH_OS_DEPS" ]] && is_install_root_failure; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: chromium os deps need root" >&2
    echo "   context: {\"revision\":\"$REVISION\",\"tail\":\"$INSTALL_TAIL\"}" >&2
    echo "   hint: the os libraries install via the system package manager. run as a human with sudo, then retry (a clone without sudo: hand this to your human):" >&2
    echo "     rhx browser.install --with-os-deps" >&2
    exit 2
  fi

  # os deps failure with root in hand: the package manager itself failed
  if [[ -n "$WITH_OS_DEPS" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "💥 MalfunctionError: chromium os deps install failed" >&2
    echo "   context: {\"revision\":\"$REVISION\",\"cause\":\"$(get_install_deps_cause)\",\"tail\":\"$INSTALL_TAIL\"}" >&2
    echo "   hint: the system package manager failed (see cause). fix its network / sources, then retry:" >&2
    echo "     rhx browser.install --with-os-deps" >&2
    exit 1
  fi

  # download failure: name the network first, then the retry
  INSTALL_NET_CAUSE=$(get_install_net_cause)
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: chromium download failed" >&2
  echo "   context: {\"revision\":\"$REVISION\",\"cache\":\"$CACHE_DIR\",\"cause\":\"$INSTALL_NET_CAUSE\",\"tail\":\"$INSTALL_TAIL\"}" >&2
  echo "   hint: the box could not fetch chromium. fix network / proxy access first, then retry:" >&2
  echo "     rhx browser.install" >&2
  exit 1
fi

# verify the installer left the binary the role expects
if ! is_chromium_installed "$CHROMIUM_BIN"; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: chromium absent after install" >&2
  echo "   context: {\"revision\":\"$REVISION\",\"path\":\"$CHROMIUM_BIN\",\"tail\":\"$(get_install_log_tail)\"}" >&2
  echo "   hint: the installer exited clean yet left no binary where the role's playwright reads it. list what landed, then report it to ehmpathy/rhachet-roles-bhrowser with this output:" >&2
  echo "     ls -la $(as_shell_word "$CACHE_DIR")" >&2
  exit 1
fi

echo "   └─ path: $CHROMIUM_BIN"
echo ""
echo "🦎 toasty"
