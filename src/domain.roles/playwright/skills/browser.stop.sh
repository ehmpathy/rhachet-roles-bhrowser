#!/usr/bin/env bash
######################################################################
# .what = stop the persistent browser started via browser.start
#
# .why  = clean shutdown of browser and state file
#
# usage:
#   rhx browser.stop
#   rhx browser.stop --session test1   # specific session
#
# guarantee:
#   - kills browser process on cdp port
#   - removes state file
#   - idempotent (safe to run if browser already stopped)
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.stop" \
  browser_emit_help \
    "browser.stop" \
    "stop a persistent browser" \
    "browser.stop [--session NAME]" \
    "--help: show this message" \
    "--session NAME: browser session name (default: default)"
fi

# parse args via named function
browser_get_stop_args "$@"

browser_init_session "$SESSION"

# hold the namespace lock, so a stop never kills a chromium that a start has mid-launch
# .note = no session dir means no browser was ever started here; no lock is needed
if [[ -d "$SESSION_DIR" ]]; then
  browser_hold_namespace_lock
fi

# find this namespace's own browser via its profile (never a re-derived port)
# .why = a port may have been walked past a foreign holder; only the profile knows which
CDP_PORT=$(browser_get_owned_port)
HOLDER_PID=$(browser_get_profile_holder_pid)

# named transformer: check if this namespace's browser is active
is_browser_active() {
  [[ -n "$HOLDER_PID" || -n "$CDP_PORT" ]]
}

# named transformer: kill this namespace's browser if active, then wait for it to exit
# .why = a start right after a stop must find the profile free
kill_browser_if_active() {
  if ! is_browser_active; then
    return 1
  fi
  # .note = the profile holder is the browser: an owned port exists only while a holder
  #         does (browser_get_owned_port), so no port-based pid lookup is needed
  if [[ -n "$HOLDER_PID" ]]; then
    kill_pids_and_wait "$HOLDER_PID"
  fi
  return 0
}

# named transformer: remove state file if present
remove_state_file_if_present() {
  if [[ -f "$WSENDPOINT_FILE" ]]; then
    rm -f "$WSENDPOINT_FILE"
    return 0
  fi
  return 1
}

# determine status before action
BROWSER_ACTIVE=""
if is_browser_active; then
  BROWSER_ACTIVE="true"
fi

# kill browser and clean up state
# .note = || true because return 1 means "no browser found", not failure
kill_browser_if_active || true
STATE_FILE_REMOVED=""
if remove_state_file_if_present; then
  STATE_FILE_REMOVED="true"
fi

# named transformer: get the browser line's word for the summary
as_browser_stop_word() {
  if [[ -n "$BROWSER_ACTIVE" ]]; then
    echo "stopped"
    return 0
  fi
  echo "no browser found"
}

# named transformer: get the state line's word for the summary
as_state_stop_word() {
  if [[ -n "$STATE_FILE_REMOVED" ]]; then
    echo "removed"
    return 0
  fi
  echo "no state file"
}

# turtle shell header
echo "🦎 suns down"
echo ""
echo "📽️ browser.stop"
echo "   ├─ tree: $TREE_ROOT"
echo "   ├─ session: $SESSION"
echo "   ├─ port: ${CDP_PORT:-none}"
echo "   │"
echo "   ├─ browser: $(as_browser_stop_word)"
echo "   └─ state: $(as_state_stop_word)"
