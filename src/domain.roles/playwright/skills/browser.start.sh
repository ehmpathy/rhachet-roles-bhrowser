#!/usr/bin/env bash
######################################################################
# .what = start a persistent browser for test reuse
#
# .why  = enables browser to stay open across test crashes so that:
#         - human can inspect browser state after failure
#         - agent can take screenshots via browser.snapshot.sh
#         - tests can reconnect without cold start
#
# usage:
#   rhx browser.start --mode HEADFUL
#   rhx browser.start --mode HEADLESS
#   rhx browser.start --mode HEADFUL --session test1   # named session
#   rhx browser.start --mode HEADFUL --refresh         # kills prior browser first
#
# output:
#   writes wsEndpoint to <git tree root>/.cache/browser.$session/ws-endpoint
#
# guarantee:
#   - one browser per (git tree, session); peer worktrees never share one
#   - browser stays open until killed
#   - every skill finds the browser from its live profile holder
#   - requires explicit --mode
#   - never downloads chromium; nudges to `rhx browser.install` when absent
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.start --mode HEADLESS" \
  browser_emit_help \
    "browser.start" \
    "start a persistent browser for automation" \
    "browser.start --mode HEADFUL|HEADLESS [--session NAME] [--refresh]" \
    "--help: show this message" \
    "--mode: HEADFUL (visible) or HEADLESS (background) (required)" \
    "--session NAME: browser session name (default: default)" \
    "--refresh: kill extant browser, then start a new one" \
    "first run on a fresh box: rhx browser.install"
fi

# parse args via named function
browser_get_start_args "$@"

# require explicit mode
if [[ -z "$MODE" ]]; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: --mode required" >&2
  echo "   context: {\"valid\":[\"HEADFUL\",\"HEADLESS\"]}" >&2
  echo "   │" >&2
  echo "   └─ usage" >&2
  echo "      ├─ rhx browser.start --mode HEADFUL" >&2
  echo "      └─ rhx browser.start --mode HEADLESS" >&2
  exit 2
fi

# named transformer: check if mode is valid
is_mode_valid() {
  [[ "$MODE" == "HEADFUL" || "$MODE" == "HEADLESS" ]]
}

if ! is_mode_valid; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: invalid mode" >&2
  echo "   context: {\"given\":\"$MODE\",\"valid\":[\"HEADFUL\",\"HEADLESS\"]}" >&2
  exit 2
fi

# a HEADFUL window needs a display; with none, name the retry rather than let chromium die
if [[ "$MODE" == "HEADFUL" && "$(as_hint_start_mode)" == "HEADLESS" ]]; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: HEADFUL needs a display, and this box has none" >&2
  echo "   context: {\"DISPLAY\":\"\",\"WAYLAND_DISPLAY\":\"\"}" >&2
  echo "   hint: run headless instead:" >&2
  echo "     rhx browser.start --mode HEADLESS$(browser_get_session_flag)" >&2
  exit 2
fi

browser_init_session "$SESSION"

# chromium and the cdp port lock live under HOME; check before either is read
browser_fail_if_home_unset

# hold the namespace lock across check + launch
browser_hold_namespace_lock

# named transformer: get the start command a hint should print
as_start_command() {
  echo "rhx browser.start --mode $MODE$(browser_get_session_flag)"
}

# named orchestrator: fail if this namespace already holds a live browser
# .note = a live browser with a lost state file gets its state file back first
check_for_active_browser() {
  local owned_port="$1"
  if [[ -z "$owned_port" ]]; then
    rm -f "$WSENDPOINT_FILE"
    return 0
  fi
  get_ws_endpoint_on_port "$owned_port" > "$WSENDPOINT_FILE"
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: browser already active" >&2
  echo "   context: {\"tree\":\"$TREE_ROOT\",\"session\":\"$SESSION\",\"port\":$owned_port}" >&2
  echo "   hint: use --refresh to kill and restart, or use a different --session" >&2
  exit 2
}

# named transformer: check if any process listens on a local port
is_port_held() {
  local port="$1"
  (echo > "/dev/tcp/127.0.0.1/$port") > /dev/null 2>&1
}

# named orchestrator: kill whichever chromium holds this namespace's profile, then wait
# .why = on --refresh it is the live browser; otherwise it is an orphan whose cdp port
#        is gone, and it would block the launch below on the same profile
reap_profile_holder() {
  rm -f "$WSENDPOINT_FILE"
  local holder_pid
  holder_pid=$(browser_get_profile_holder_pid)
  if [[ -z "$holder_pid" ]]; then
    return 0
  fi
  kill_pids_and_wait "$holder_pid"
}

# named transformer: get the first free port, walked from the namespace's derived port
# .why = the derived port is a first guess; an unrelated process may hold it.
#        the walk order is fixed (derived, +1, +2, ...), and the state file records the pick
get_free_cdp_port() {
  local derived_port="$1"
  local offset port
  for offset in $(seq 0 99); do
    port=$((9222 + ((derived_port - 9222 + offset) % 778)))
    if ! is_port_held "$port"; then
      echo "$port"
      return 0
    fi
  done
  return 1
}

# fail if live (unless --refresh)
if [[ "$REFRESH" != "true" ]]; then
  check_for_active_browser "$(browser_get_owned_port)"
fi

# get the chromium binary that the role's own playwright expects
# .note = PLAYWRIGHT_BROWSERS_PATH, if set, moves the cache; executablePath() honors it
# .note = checked before the reap below, so a start that cannot launch kills no browser
CHROMIUM_BIN=$(browser_get_chromium_path) || exit $?

if ! is_chromium_installed "$CHROMIUM_BIN"; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: chromium absent" >&2
  echo "   context: {\"revision\":\"$(as_chromium_revision "$CHROMIUM_BIN")\",\"path\":\"$CHROMIUM_BIN\"}" >&2
  echo "   hint: provision chromium for this role once, then retry:" >&2
  echo "     rhx browser.install" >&2
  echo "     $(as_start_command)" >&2
  exit 2
fi

# hold this user's port lock from the port pick until the cdp port answers
# .why = two trees that pick one free port at once would both launch on it; the loser's
#        chromium never binds it, and the winner's cdp would answer for both trees
# .note = taken before the reap below, so a start that cannot take its lock kills no browser
# .note = fd 8 frees when this skill exits; chromium never inherits it
# .note = a user-owned dir, never a shared /tmp path another user could plant a symlink at;
#         opened to append (>>), so it never truncates whatever the path names
# .note = one fixed path per user, never env-derived, so every start of this user takes one lock
CDP_PORT_LOCK_DIR="$HOME/.cache/bhrowser"
mkdir -p "$CDP_PORT_LOCK_DIR"
exec 8>> "$CDP_PORT_LOCK_DIR/bhrowser.$(id -u).cdp-port.lock"
flock 8

# reap any holder of the profile: the live browser on --refresh, else an orphan
reap_profile_holder

# named transformer: get the host a profile lock names, empty when no lock is held
# .note = chromium's SingletonLock is a symlink to "<hostname>-<pid>"
get_profile_lock_host() {
  local lock_target
  lock_target=$(readlink "$PROFILE_DIR/SingletonLock" 2>/dev/null || true)
  echo "${lock_target%-*}"
}

# named orchestrator: clear a profile lock no live chromium holds
# .why = the reap above proved no chromium on this box holds the profile, so a lock left
#        behind is stale. chromium clears a stale lock of its own host, but refuses one that
#        names another host, and then never opens its cdp port.
#        a foreign lock may be a live browser on a shared disk, so only --refresh clears it
clear_stale_profile_lock() {
  local lock_host
  lock_host=$(get_profile_lock_host)
  if [[ -z "$lock_host" ]]; then
    return 0
  fi
  # .note = uname -n reads the same gethostname() chromium writes into the lock
  if [[ "$lock_host" != "$(uname -n)" && "$REFRESH" != "true" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: the profile is locked by another host" >&2
    echo "   context: {\"lock\":\"$PROFILE_DIR/SingletonLock\",\"host\":\"$lock_host\"}" >&2
    echo "   hint: if no browser on $lock_host uses this tree, clear the lock and start:" >&2
    echo "     rhx browser.start --mode $MODE$(browser_get_session_flag) --refresh" >&2
    exit 2
  fi
  rm -f "$PROFILE_DIR/SingletonLock" "$PROFILE_DIR/SingletonSocket" "$PROFILE_DIR/SingletonCookie"
}
clear_stale_profile_lock

# pick the cdp port: the derived one, or the next free one past a foreign holder
DERIVED_PORT=$(browser_cdp_port)
if ! CDP_PORT=$(get_free_cdp_port "$DERIVED_PORT"); then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: no free cdp port" >&2
  echo "   context: {\"derived\":$DERIVED_PORT,\"walked\":100}" >&2
  echo "   hint: stop idle browsers via rhx browser.stop, then retry" >&2
  exit 2
fi

# user data dir for persistent profile (retains session cookies)
mkdir -p "$PROFILE_DIR/Default"

# write preferences to disable password prompts (only if not present)
PREFS_FILE="$PROFILE_DIR/Default/Preferences"
if [[ ! -f "$PREFS_FILE" ]]; then
  cat > "$PREFS_FILE" << 'PREFS_EOF'
{
  "credentials_enable_service": false,
  "profile": {
    "password_manager_enabled": false
  },
  "session": {
    "restore_on_startup": 4,
    "startup_urls": []
  }
}
PREFS_EOF
fi

# common flags to suppress notifications and prompts
CHROME_FLAGS=(
  --remote-debugging-port=$CDP_PORT
  --no-first-run
  --no-default-browser-check
  --user-data-dir="$PROFILE_DIR"         # namespace profile; also the ownership proof
  --disable-infobars                    # suppress "Google API keys" bar
  --disable-session-crashed-bubble      # suppress "Restore pages?" prompt
  --hide-crash-restore-bubble           # another way to suppress restore prompt
  --disable-features=Translate          # suppress translate prompts
  --disable-save-password-bubble        # suppress "Save password?" prompt
  --password-store=basic                # use basic store (no prompts)
)

# extra headless flags for ci/container/root environments
# .why = chrome aborts (core dumped) under root or limited /dev/shm without these
#        - --no-sandbox: sandbox cannot init as root (ci runners)
#        - --disable-dev-shm-usage: avoid crashes from small /dev/shm in containers
HEADLESS_FLAGS=(
  --no-sandbox
  --disable-dev-shm-usage
)

# launch chromium directly (not via playwright) so it stays alive after skill exits
# .note = stderr lands in the namespace's launch log, so an early death can name its cause
# .note = 9>&- keeps the namespace lock out of chromium, so the lock frees when this skill exits
LAUNCH_LOG="$SESSION_DIR/chromium.launch.log"
# .note = one launch line per mode: the headless flags are the only difference, so the
#         launch cannot miss and leave $! to name a stale pid
MODE_FLAGS=()
if [[ "$MODE" == "HEADLESS" ]]; then
  MODE_FLAGS=(--headless "${HEADLESS_FLAGS[@]}")
fi
nohup "$CHROMIUM_BIN" "${MODE_FLAGS[@]}" "${CHROME_FLAGS[@]}" > "$LAUNCH_LOG" 2>&1 8>&- 9>&- &
CHROMIUM_PID=$!

# named transformer: check if the launched chromium process still lives
is_chromium_alive() {
  kill -0 "$CHROMIUM_PID" > /dev/null 2>&1
}

# named orchestrator: wait for cdp on the port, or for chromium to die
wait_for_cdp_ready() {
  local cdp_port="$1"
  for _ in $(seq 1 150); do
    if [[ -n "$(get_ws_endpoint_on_port "$cdp_port")" ]]; then
      return 0
    fi
    if ! is_chromium_alive; then
      return 1
    fi
    sleep 0.1
  done
  return 1
}

# named transformer: get the first shared library chromium could not load, if any
# .note = the matched phrase is the dynamic linker's own message, verbatim
get_absent_os_library() {
  grep -oP 'error while loading shared libraries: \K[^:]+' "$LAUNCH_LOG" | head -1 || true
}

# named transformer: get the last non-empty line of the launch log
# .note = grep exits 1 on an empty log; that case names itself rather than an empty tail
get_launch_log_tail() {
  local tail_line
  tail_line=$(grep -v '^\s*$' "$LAUNCH_LOG" | tail -1 | sed 's/"/\\"/g' || true)
  echo "${tail_line:-(chromium printed no output)}"
}

if ! wait_for_cdp_ready "$CDP_PORT"; then
  # leave no chromium behind
  kill "$CHROMIUM_PID" > /dev/null 2>&1 || true
  ABSENT_LIBRARY=$(get_absent_os_library)

  # os libraries absent: name the library and the root-needed cure, never run it
  if [[ -n "$ABSENT_LIBRARY" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: chromium cannot launch — os libraries absent" >&2
    echo "   context: {\"chromium\":\"$CHROMIUM_BIN\",\"absent\":\"$ABSENT_LIBRARY\"}" >&2
    echo "   hint: install chromium's os dependencies (asks for sudo), then retry:" >&2
    echo "     rhx browser.install --with-os-deps" >&2
    echo "     $(as_start_command)" >&2
    exit 2
  fi

  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: chromium did not open its cdp port" >&2
  echo "   context: {\"port\":$CDP_PORT,\"tree\":\"$TREE_ROOT\",\"session\":\"$SESSION\",\"tail\":\"$(get_launch_log_tail)\"}" >&2
  echo "   hint: read the launch log for the cause: $LAUNCH_LOG" >&2
  exit 1
fi

# record the port actually bound, via the ws endpoint, in the state file
WS_ENDPOINT=$(get_ws_endpoint_on_port "$CDP_PORT")
echo "$WS_ENDPOINT" > "$WSENDPOINT_FILE"

# the port is bound; peer trees may now pick theirs
exec 8>&-

echo "🦎 lets get some sun"
echo ""
echo "📽️ browser.start"
echo "   ├─ tree: $TREE_ROOT"
echo "   ├─ session: $SESSION"
echo "   ├─ mode: $MODE"
echo "   ├─ port: $CDP_PORT"
echo "   ├─ wsEndpoint: $WS_ENDPOINT"
echo "   ├─ state: $WSENDPOINT_FILE"
echo "   │"
echo "   ├─ every browser skill in this tree finds this window via --session"
echo "   │"
echo "   └─ to stop: rhx browser.stop --session $(as_shell_word "$SESSION")"
